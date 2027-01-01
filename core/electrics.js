// Wires and hoses: where they run, what they weigh and resist, and what the circuit they make can do.
//
// Two passes. layWires() finds a route for every wire along the machine (before the parts are drilled, because a wire
// that has to go through a plate gets a hole). readCircuit() then traces the netlist from the cells to every
// consumer and works out volts and amps at full load.

import { WIRE, ENDS } from './catalog.js';
import { splitEnd, didYouMean, padsSay } from './edit.js';
import { smoothPath, pathLength, Bvh } from './geometry.js';
import { add, sub, mul, dot, len, unit, lerp, tidy, spot } from './mechanics.js';

// Pads count from the left. Power: plus, minus. A servo lead: ground, 5 V, signal. A motor: a, b, c.
const PAD_NAMES = { '+': 0, '-': 1, a: 0, b: 1, c: 2, gnd: 1, '5v': 0 };
const SIGNAL_PADS = { '-': 0, gnd: 0, '+': 1, '5v': 1, s: 2, a: 0, b: 1, c: 2 };
const POWER = new Set(['battery', 'dc']);
// What flows in a hose, and what one gets that names no hose or a wrong one: [hose, its ends, its colour]
const FLUIDS = { gas: ['hose', 'pushfit', '#2a63b5'], oil: ['oil-12', 'jic', '#1c1d1f'], fuel: ['fuel-8', 'clip', '#3a3431'], water: ['water-20', 'clip', '#232629'] };
export const isFluid = (type) => type in FLUIDS;

// ---------------------------------------------------------------- reading the list of wires

function endOf(b, design, key) {
  const end = splitEnd(design[key]);
  if (!end) return { error: `${key} should be 'item.port', such as 'pack.out'. It is ${JSON.stringify(design[key] ?? null)}.` };
  const item = b.items.find((i) => i.id === end.item);
  if (!item) {
    return b.missing.has(end.item) ? { silent: true } : { error: `there is no item "${end.item}".${didYouMean(end.item, b.items.map((i) => i.id))}` };
  }
  const names = Object.keys(item.ports);
  const port = item.ports[end.port];
  if (!port) {
    return { error: names.length
      ? `${item.id} (${item.use}) has no port "${end.port}". It has ${names.join(', ')}.`
      : `${item.id} (${item.use}) has nothing to connect a wire to.` };
  }
  const pads = port.pads ?? 1;
  let pad = null;
  if (end.pad !== null && end.pad !== undefined) {
    pad = /^\d+$/.test(end.pad) ? Number(end.pad) - 1 : (port.type === 'signal' ? SIGNAL_PADS : PAD_NAMES)[end.pad];
    if (!(pad >= 0 && pad < pads)) return { error: `there is no pad ${design[key]}. ${padsSay(item, end.port, port)}` };
  }
  return { item, name: end.port, port, pad, pads };
}

const kindOf = (from, to) => {
  const types = [from.port.type, to.port.type];
  if (types.some(isFluid)) return 'hose';
  if (types.includes('phase')) return 'phase';
  if (types.includes('signal') && types.every((t) => t === 'signal')) return 'signal';
  return 'power';
};

function readWire(b, design, index) {
  const wire = { index, id: design.id ?? `wire_${index + 1}`, design, ok: true, mass: 0, price: 0, path: [], links: [] };
  const from = endOf(b, design, 'from');
  const to = endOf(b, design, 'to');
  const bad = from.error ?? to.error;
  if (bad) {
    b.report.warn(wire.id, `wire ${wire.id}: ${bad}`, { rank: 22, dead: true });
    return null;
  }
  if (from.silent || to.silent) return null;
  Object.assign(wire, { a: from, z: to, kind: kindOf(from, to), of: [from, to].map((e) => e.port.type).find(isFluid) ?? null });
  wire.awg = gaugeOf(b, wire);
  wire.spec = WIRE[wire.awg];
  const single = from.pad !== null || to.pad !== null;
  wire.conductors = wire.kind === 'hose' ? 1 : single ? 1 : Math.min(from.pads, to.pads);
  checkEnds(b, wire);
  wire.endTypes = [0, 1].map((k) => jointOf(b, wire, k));
  return wire;
}

const USUAL = { signal: 26, hose: 'hose', phase: 14, power: 12 };

function gaugeOf(b, wire) {
  const asked = wire.design.awg;
  const usual = USUAL[wire.kind];
  if (wire.of) return WIRE[asked] && (WIRE[asked].of ?? 'gas') === wire.of ? asked : WIRE[FLUIDS[wire.of][0]] ? FLUIDS[wire.of][0] : 'hose';
  if (asked === undefined || asked === null) {
    b.report.warn(wire.id, `wire ${wire.id}: no gauge given, ${usual} AWG is used. Set awg to settle it.`, { rank: 72 });
    return usual;
  }
  if (asked === 'hose' || WIRE[asked]?.of) {
    b.report.warn(wire.id, `wire ${wire.id}: a hose carries ${WIRE[asked]?.of ?? 'gas'}, and ${wire.a.item.id}.${wire.a.name} is electrical. ${usual} AWG is used.`, { rank: 52 });
    return usual;
  }
  if (WIRE[asked]) return Number(asked) || asked;
  const copper = parseFloat(/^([\d.]+)mm2$/.exec(asked)?.[1]);
  if (copper > 0) {                                            // asked for by its copper: the next one that is at least as thick
    const all = Object.getOwnPropertyNames(WIRE).filter((k) => WIRE[k].area && !WIRE[k].of && k !== 'hose').sort((p, q) => WIRE[p].area - WIRE[q].area), next = all.find((k) => WIRE[k].area >= copper) ?? all.at(-1);
    b.report.warn(wire.id, `wire ${wire.id}: there is no cable of ${copper} mm2 here. ${Number(next) ? `${next} AWG (${WIRE[next].area.toFixed(1)} mm2)` : next} is used.`, { rank: 72 });
    return Number(next) || next;
  }
  const sizes = Object.keys(WIRE).map(Number).filter(Boolean);
  const near = sizes.reduce((p, q) => (Math.abs(q - asked) < Math.abs(p - asked) ? q : p));
  b.report.warn(wire.id, `wire ${wire.id}: there is no ${asked} AWG wire here. ${near} is used. Sizes: ${sizes.join(', ')}.`, { rank: 72 });
  return near;
}

// Ports that do not go together. Gas or oil in a wire is nonsense; a motor straight on a battery is a decision.
function checkEnds(b, wire) {
  const { a, z } = wire;
  const names = `${a.item.id}.${a.name} (${a.port.type})`;
  const other = `${z.item.id}.${z.name} (${z.port.type})`;
  const types = [a.port.type, z.port.type];
  if (types.some(isFluid) && types[0] !== types[1]) {
    wire.ok = false;
    b.report.warn(wire.id, `wire ${wire.id}: joins ${names} to ${other}. ${types.every((t) => t === 'gas' || !isFluid(t)) ? 'Gas goes to gas and current to current.' : `${wire.of[0].toUpperCase()}${wire.of.slice(1)} goes to ${wire.of}, and current to current.`}`, { rank: 41, dead: true });
    return;
  }
  if (a.pad === null && z.pad === null && a.pads !== z.pads && types[0] === types[1]) {
    b.report.warn(wire.id, `wire ${wire.id}: ${a.item.id}.${a.name} has ${a.pads} conductors and ${z.item.id}.${z.name} has ${z.pads}. ${types[0] === 'phase' ? 'A brushless motor needs a three-phase controller, a brushed one a two-wire controller.' : `Only ${wire.conductors} are connected.`}`, { rank: 41, dead: types[0] === 'phase' });
  }
}

function jointOf(b, wire, k) {
  const asked = wire.design.ends?.[k];
  const usual = wire.of ? FLUIDS[wire.of][1] : WIRE[wire.awg].end ?? 'solder';
  if (!asked) return ENDS[usual] ? usual : 'screw';
  if (wire.of) return ENDS[asked]?.bar && ENDS[asked].awg?.includes(wire.awg) ? asked : ENDS[usual] ? usual : 'pushfit';
  if (!ENDS[asked]) {
    b.report.warn(wire.id, `wire ${wire.id}: there is no joint "${asked}". Soldered instead. Joints: ${Object.keys(ENDS).join(', ')}.`, { rank: 72 });
    return 'solder';
  }
  const pads = ENDS[asked].pads ?? 3;
  if (pads < wire.conductors) {
    b.report.warn(wire.id, `wire ${wire.id}: a ${ENDS[asked].name} plug has ${pads} contacts and this cable ${wire.conductors} conductors. ${wire.conductors === 3 ? 'Use bullets or solder.' : 'Use another plug.'}`, { rank: 53 });
  }
  const range = ENDS[asked].awg;
  if (range && typeof wire.awg === 'number' && typeof range[0] === 'number' && (wire.awg < range[0] || wire.awg > range[1])) {
    b.report.warn(wire.id, `wire ${wire.id}: ${wire.awg} AWG ${wire.awg < range[0] ? 'is too thick for' : 'is too thin to hold in'} a ${ENDS[asked].name} (${range[0]} to ${range[1]} AWG).`, { rank: 71 });
  }
  return asked;
}

// ---------------------------------------------------------------- laying them

const LAY = { air: 1.9, skin: 1, part: 30, thing: 130, moving: 500, outside: 1.8, belly: 5 };

export function layWires(b) {
  b.wires = [];
  for (const [index, design] of b.design.wires.entries()) {
    if (!design || typeof design !== 'object') continue;
    const wire = readWire(b, design, index);
    if (wire) {
      wire.index = b.wires.length;
      b.wires.push(wire);
    }
  }
  if (!b.wires.length) return;
  const place = surroundings(b);
  for (const wire of b.wires) route(b, wire, place);
  keepApart(b.wires);
  for (const wire of b.wires) liftOff(b, wire, place.solid);
  for (const wire of b.wires) keepClear(b, wire, place);
  for (const wire of b.wires) {
    finishPath(b, wire);
    drillFor(b, wire);
  }
}

function surroundings(b) {
  const solid = b.items.filter((i) => !i.sticker);
  const box = {
    min: [0, 1, 2].map((k) => Math.min(...solid.map((i) => i.box.min[k]))),
    max: [0, 1, 2].map((k) => Math.max(...solid.map((i) => i.box.max[k]))),
  };
  const frame = solid.filter((i) => b.links[i.link].type !== 'spin');
  const body = {
    min: [0, 1, 2].map((k) => Math.min(...frame.map((i) => i.box.min[k]))),
    max: [0, 1, 2].map((k) => Math.max(...frame.map((i) => i.box.max[k]))),
  };
  const size = Math.max(...sub(box.max, box.min));
  const moving = b.links.filter((l) => l.type === 'spin' && !l.wheel && l.sweep && l.items.length);
  // Leads and via points may stick out of the machine: the grid has to reach them.
  const loose = b.wires.flatMap((w) => [...(w.design.via ?? []), ...[w.a, w.z].map((e) => e.item.toWorld(e.port.at ?? [0, 0, 0]))])
    .filter((p) => p.length === 3 && p.every((x) => Number.isFinite(x) && Math.abs(x) < 3000));
  for (const p of loose) {
    box.min = box.min.map((x, k) => Math.min(x, p[k] - 15));
    box.max = box.max.map((x, k) => Math.max(x, p[k] + 15));
  }
  return { solid, box, body, moving, grid: null, cell: Math.min(18, Math.max(4, Math.round(size / 58))) };
}

function route(b, wire, place) {
  const { a, z, spec, design } = wire;
  const outA = leadOut(b, a, wire);
  const outZ = leadOut(b, z, wire);
  wire.ends = [outA, outZ];
  const stops = [outA.out];
  const crossing = hingesBetween(b, a.item.link, z.item.link);
  wire.links = [...new Set([a.item.link, z.item.link])];
  wire.crossing = crossing;
  const via = (design.via ?? []).filter((p) => Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x) && Math.abs(x) < 3000));
  if (via.length) stops.push(...via);
  else for (const link of crossing) stops.push(besideAxis(b, link, outA.out, outZ.out));
  stops.push(outZ.out);

  const margin = Math.max(70, 9 * place.cell);
  const near = {
    min: [0, 1, 2].map((k) => Math.min(...stops.map((p) => p[k])) - margin),
    max: [0, 1, 2].map((k) => Math.max(...stops.map((p) => p[k])) + margin),
  };
  const items = place.solid.filter((i) => meets(i.box, near));
  const key = JSON.stringify([
    place.cell, stops.map((p) => p.map((x) => tidy(x, 2))), spec.od, wire.conductors,
    place.body.min.map((x) => tidy(x, 1)), place.body.max.map((x) => tidy(x, 1)),
    items.map((i) => i.placedKey), place.moving.map((l) => l.sweepKey),
  ]);
  const middle = b.cached('route', key, () => {
    const grid = gridOf(b, place);
    const doors = [...stops];
    doors[0] = doorway(grid, items, stops[0]);
    doors[doors.length - 1] = doorway(grid, items, stops[stops.length - 1]);
    const legs = doors[0] === stops[0] ? [stops[0]] : [stops[0], doors[0]];
    for (let k = 1; k < doors.length; k++) legs.push(...search(grid, doors[k - 1], doors[k], near).slice(1));
    if (legs[legs.length - 1] !== stops[stops.length - 1]) legs.push(stops[stops.length - 1]);
    return settle(legs, items, stops, bundle(wire) / 2 + 0.4);
  });
  wire.rough = [outA.at, ...middle, outZ.at];
}

const meets = (a, b) => [0, 1, 2].every((k) => a.min[k] <= b.max[k] && a.max[k] >= b.min[k]);

// Thickness of the cable as a whole.
export const bundle = (wire) => wire.spec.od * ({ 1: 1, 2: 2, 3: 2.15 }[wire.conductors] ?? 2.5);

// A wire leaves its pad the way the pad points before it goes anywhere, unless a wall is right there.
function leadOut(b, end, wire) {
  const { item, port } = end;
  const own = end.pad !== null && port.padsAt?.[end.pad] ? port.padsAt[end.pad] : port.at ?? [0, 0, 0];
  const at = item.toWorld(own);
  const dir = unit(item.dirWorld(port.dir ?? [1, 0, 0]));
  const wanted = Math.max(6, 2.2 * wire.spec.od);
  const room = bundle(wire) / 2 + 1;
  const near = b.items.filter((i) => i !== item && !i.sticker && nearBox(i.box, at, wanted + room));
  const free = (d) => near.every((i) => !nearBox(i.box, add(at, mul(dir, d)), 0) || i.solid0.windingNumber([add(at, mul(dir, d))])[0] === 0);
  let reach = 0;
  while (reach < wanted && free(reach + room)) reach += 1.5;
  reach = Math.max(2, Math.min(wanted, reach));
  return { at, dir, out: add(at, mul(dir, reach)), reach };
}

// The joints of the machine a wire has to cross, in order.
function hingesBetween(b, p, q) {
  const up = (k) => { const out = []; for (let i = k; i > 0; i = b.links[i].parent) out.push(i); return out; };
  const a = up(p);
  const c = up(q);
  return [...a.filter((k) => !c.includes(k)), ...c.filter((k) => !a.includes(k)).reverse()].map((k) => b.links[k]);
}

// Crossing a hinge close to its axis keeps the wire from being pulled. Picks a spot along the axis that is free.
function besideAxis(b, link, from, to) {
  if (link.type === 'slide' || link.type === 'free') return lerp(from, to, 0.5);
  const middle = lerp(from, to, 0.5);
  const at = dot(sub(middle, link.at), link.axis);
  const spots = [0, 12, -12, 25, -25, 40, -40, 60, -60, 90, -90].map((d) => add(link.at, mul(link.axis, at + d)));
  const free = spots.find((p) => b.items.every((i) => i.sticker || !inside(i, p, 3)));
  return free ?? spots[0];
}

function inside(item, p, by) {
  for (let k = 0; k < 3; k++) if (p[k] < item.box.min[k] - by || p[k] > item.box.max[k] + by) return false;
  return item.solid0.windingNumber([p])[0] > 0;
}

// ---- the space round the machine as little cubes

function cellsOf(b, item, size) {
  return b.cached('voxels', `${item.placedKey}/${size}`, () => {
    const mesh = b.geometry.meshOf(item.solid0);
    const found = new Set();
    const put = (x, y, z) => found.add(`${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`);
    const { v, i } = mesh;
    for (let t = 0; t < i.length; t += 3) {
      const [p, q, r] = [i[t], i[t + 1], i[t + 2]].map((k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]]);
      const n = Math.max(1, Math.ceil(Math.max(len(sub(q, p)), len(sub(r, p)), len(sub(r, q))) / (0.7 * size)));
      for (let j = 0; j <= n; j++) {
        for (let k = 0; k <= n - j; k++) {
          const s = j / n;
          const u = k / n;
          const w = 1 - s - u;
          put(p[0] * w + q[0] * s + r[0] * u, p[1] * w + q[1] * s + r[1] * u, p[2] * w + q[2] * s + r[2] * u);
        }
      }
    }
    fillInside(item, size, found);
    const out = new Int32Array(found.size * 3);
    let k = 0;
    for (const key of found) for (const x of key.split(',')) out[k++] = Number(x);
    return out;
  });
}

// Cubes wholly inside thick things are found by slicing at the height of every layer.
function fillInside(item, size, found) {
  const { min, max } = item.box;
  if (Math.min(...sub(max, min)) < 2 * size) return;
  for (let kz = Math.floor(min[2] / size); kz <= Math.floor(max[2] / size); kz++) {
    const z = (kz + 0.5) * size;
    if (z <= min[2] || z >= max[2]) continue;
    const cut = item.solid0.slice(z);
    const loops = cut.toPolygons();
    cut.delete();
    for (let ky = Math.floor(min[1] / size); ky <= Math.floor(max[1] / size); ky++) {
      const y = (ky + 0.5) * size;
      const hits = [];
      for (const loop of loops) {
        for (let k = 0; k < loop.length; k++) {
          const p = loop[k];
          const q = loop[(k + 1) % loop.length];
          if ((p[1] > y) !== (q[1] > y)) hits.push(p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
        }
      }
      hits.sort((p, q) => p - q);
      for (let h = 0; h + 1 < hits.length; h += 2) {
        for (let kx = Math.ceil(hits[h] / size - 0.5); (kx + 0.5) * size < hits[h + 1]; kx++) found.add(`${kx},${ky},${kz}`);
      }
    }
  }
}

// A lead may end in a cube that is part wall. The way then starts from the nearest open cube on the same side of it,
// or the wire would come out on the far side.
function doorway(grid, items, p) {
  const { cost, index, n } = grid;
  const c = cellAt(grid, p);
  if (cost[index(...c)] < LAY.part) return p;
  const open = [];
  for (let x = -3; x <= 3; x++) {
    for (let y = -3; y <= 3; y++) {
      for (let z = -3; z <= 3; z++) {
        const at = [c[0] + x, c[1] + y, c[2] + z];
        if (at.some((v, k) => v < 0 || v >= n[k]) || cost[index(...at)] >= LAY.part) continue;
        const q = centreOf(grid, ...at);
        open.push({ q, d: len(sub(q, p)) });
      }
    }
  }
  open.sort((a, b) => a.d - b.d);
  const near = items.filter((i) => nearBox(i.box, p, 4 * grid.cell));
  const clear = ({ q, d }) => near.every((i) => treeOf(i).ray(i.toOwn(p), i.dirOwn(unit(sub(q, p))), d) === null);
  return open.find(clear)?.q ?? p;
}

// One grid for the whole machine. It is only made when some wire has to find a new way.
function gridOf(b, place) {
  if (place.grid) return place.grid;
  const { cell, body, box, solid } = place;
  const o = box.min.map((x) => Math.floor(x / cell) - 5);
  const n = box.max.map((x, k) => Math.floor(x / cell) + 6 - o[k]);
  const cost = new Float32Array(n[0] * n[1] * n[2]).fill(LAY.air);
  const grid = { o, n, cell, cost, index: (x, y, z) => (z * n[1] + y) * n[0] + x };
  for (const item of solid) markItem(b, grid, item);
  const [dx, dy, dz] = [1, n[0], n[0] * n[1]];
  for (let k = dz; k < cost.length - dz; k++) {
    if (cost[k] < LAY.part) continue;
    for (const next of [k - dx, k + dx, k - dy, k + dy, k - dz, k + dz]) if (cost[next] === LAY.air) cost[next] = LAY.skin;
  }
  let at = 0;
  for (let z = 0; z < n[2]; z++) {
    for (let y = 0; y < n[1]; y++) {
      const [, py, pz] = centreOf(grid, 0, y, z);
      const below = pz < body.min[2], beside = py < body.min[1] || py > body.max[1] || pz > body.max[2];
      for (let x = 0; x < n[0]; x++, at++) {
        const px = (o[0] + x + 0.5) * cell;
        if (below) cost[at] *= LAY.belly;
        else if (beside || px < body.min[0] || px > body.max[0]) cost[at] *= LAY.outside;
      }
    }
  }
  for (const link of place.moving) for (const k of sweptCells(b, grid, link)) cost[k] = LAY.moving;
  place.grid = grid;
  return grid;
}

function markItem(b, { o, n, cost, index, cell }, item) {
  const cells = cellsOf(b, item, cell);
  const price = item.isPart ? LAY.part : LAY.thing;
  for (let k = 0; k < cells.length; k += 3) {
    const at = index(cells[k] - o[0], cells[k + 1] - o[1], cells[k + 2] - o[2]);
    if (cost[at] < price) cost[at] = price;
  }
}

const centreOf = ({ o, cell }, x, y, z) => [(o[0] + x + 0.5) * cell, (o[1] + y + 0.5) * cell, (o[2] + z + 0.5) * cell];
const cellAt = ({ o, n, cell }, p) => p.map((x, k) => Math.max(0, Math.min(n[k] - 1, Math.floor(x / cell) - o[k])));

// Cubes that a turning link passes through.
function sweptCells(b, grid, link) {
  const { n, o, cell, index } = grid;
  return b.cached('voxels', `${link.sweepKey}/${o}/${n}/${cell}`, () => {
    const spots = [];
    const at = [];
    const r = link.radius * 1000 + 6;
    const lo = Math.min(...link.sweep.slabs.map((s) => s.from)) * 1000 - 6;
    const hi = Math.max(...link.sweep.slabs.map((s) => s.to)) * 1000 + 6;
    const [ax, ay, az] = link.axis;
    for (let z = 0; z < n[2]; z++) {
      for (let y = 0; y < n[1]; y++) {
        for (let x = 0; x < n[0]; x++) {
          const u = (o[0] + x + 0.5) * cell - link.at[0];
          const v = (o[1] + y + 0.5) * cell - link.at[1];
          const w = (o[2] + z + 0.5) * cell - link.at[2];
          const along = u * ax + v * ay + w * az;
          if (along < lo || along > hi) continue;
          const out = Math.sqrt(Math.max(0, u * u + v * v + w * w - along * along));
          if (out > r) continue;
          spots.push([out, along]);
          at.push(index(x, y, z));
        }
      }
    }
    if (!spots.length) return new Int32Array(0);
    const inside = sweptProfile(b, link).wide.windingNumber(spots);
    return Int32Array.from(at.filter((_, k) => inside[k] > 0));
  });
}

// Bearings, pulleys and the like look the same from every side of their own shaft.
const ROUND = new Set(['bearing', 'shaft', 'collar', 'pulley', 'sprocket', 'gear', 'hub', 'wheel']);

function turnsTrue(item, link) {
  if (!ROUND.has(item.kind) || !item.line || Math.abs(dot(item.line.dir, link.axis)) < 0.9999) return false;
  const q = sub(item.line.p, link.at);
  return len(sub(q, mul(link.axis, dot(q, link.axis)))) < 0.1;
}

/**
 * Everything a spinning link passes through, as a flat shape of radius and height along its axis.
 * `wide` is the same with 5 mm of room round it.
 */
export function sweptProfile(b, link) {
  return b.cached('profile', link.sweepKey, () => {
    const { CrossSection } = b.wasm;
    const { a, p, q } = b.geometry.axisFrame(link.axis);
    const angles = Array.from({ length: 16 }, (_, k) => (Math.PI * k) / 16);
    // The teeth stand furthest out: cut through those as well.
    for (const slab of [...link.sweep.slabs].sort((x, y) => y.r - x.r)) {
      for (const t of slab.angles ?? []) {
        const half = ((t % Math.PI) + Math.PI) % Math.PI;
        if (angles.length < 28 && angles.every((x) => Math.abs(x - half) > 0.03)) angles.push(half);
      }
    }
    const cuts = [];
    for (const k of link.items) {
      const item = b.items[k];
      if (item.sticker) continue;
      for (const t of turnsTrue(item, link) ? angles.slice(0, 1) : angles) {
        // Turn the machine so that this half-plane through the axis lies in XY: x = radius, y = along the axis.
        const out = add(mul(p, Math.cos(t)), mul(q, Math.sin(t)));
        const up = [out[1] * a[2] - out[2] * a[1], out[2] * a[0] - out[0] * a[2], out[0] * a[1] - out[1] * a[0]];
        const m = [
          out[0], a[0], up[0], 0, out[1], a[1], up[1], 0, out[2], a[2], up[2], 0,
          -dot(out, link.at), -dot(a, link.at), -dot(up, link.at), 1,
        ];
        const turned = item.solid0.transform(m);
        const cut = turned.slice(0);
        turned.delete();
        if (cut.isEmpty()) cut.delete();
        else cuts.push(cut);
      }
    }
    if (!cuts.length) return { shape: b.keep(CrossSection.square([0.01, 0.01])), wide: b.keep(CrossSection.square([0.01, 0.01])) };
    const both = CrossSection.union(cuts);
    const mirrored = both.mirror([1, 0]);
    const all = both.add(mirrored);
    const box = all.bounds();
    const half = CrossSection.square([box.max[0] + 10, box.max[1] - box.min[1] + 20]).translate([0, box.min[1] - 10]);
    const rough = all.intersect(half);
    const shape = rough.simplify(0.15);
    rough.delete();
    const wide = shape.offset(5, 'Round', 2, 12);
    [both, mirrored, all, half, ...cuts].forEach((s) => s.delete());
    return { shape: b.keep(shape), wide: b.keep(wide) };
  });
}

// ---- cheapest way through the cubes (A*)

const STEPS = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) STEPS.push([x, y, z, Math.hypot(x, y, z)]);

const [STEP_X, STEP_Y, STEP_Z] = [0, 1, 2].map((k) => Int32Array.from(STEPS, (step) => step[k]));
const STEP_LONG = Float64Array.from(STEPS, (step) => step[3]);

// Pulls the search towards the goal. Above 1 the way found may be a little longer than the best, and is found sooner.
const EAGER = 1.35;

// Work space shared by all searches. A stamp says which search a cell was last touched by.
let desk = { best: new Float32Array(0), came: new Int32Array(0), seen: new Int32Array(0), stamp: 0 };

function deskFor(size) {
  if (desk.best.length < size) desk = { best: new Float32Array(size), came: new Int32Array(size), seen: new Int32Array(size), stamp: 0 };
  desk.stamp += 2;                                  // stamp: open, stamp + 1: done with
  return desk;
}

class Heap {
  constructor() {
    this.keys = [];
    this.values = [];
  }

  push(key, value) {
    const { keys, values } = this;
    let k = keys.length;
    keys.push(key);
    values.push(value);
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (keys[up] <= key) break;
      keys[k] = keys[up];
      values[k] = values[up];
      k = up;
    }
    keys[k] = key;
    values[k] = value;
  }

  pop() {
    const { keys, values } = this;
    const top = values[0];
    const key = keys.pop();
    const value = values.pop();
    const n = keys.length;
    if (!n) return top;
    let k = 0;
    for (;;) {
      let next = 2 * k + 1;
      if (next >= n) break;
      if (next + 1 < n && keys[next + 1] < keys[next]) next++;
      if (keys[next] >= key) break;
      keys[k] = keys[next];
      values[k] = values[next];
      k = next;
    }
    keys[k] = key;
    values[k] = value;
    return top;
  }
}

function search(grid, from, to, near) {
  const { n, cost, index } = grid;
  const first = cellAt(grid, from);
  const last = cellAt(grid, to);
  const start = index(...first);
  const goal = index(...last);
  if (start === goal) return [from, to];
  const lo = cellAt(grid, near.min);
  const hi = cellAt(grid, near.max);
  const { best, came, seen, stamp } = deskFor(cost.length);
  // This is where most of the time of laying wires goes, so it does without small arrays in the loop
  const startPrice = Math.min(cost[start], LAY.air), goalPrice = Math.min(cost[goal], LAY.air);
  const plane = n[0] * n[1];
  const jump = STEP_X.map((x, k) => x + STEP_Y[k] * n[0] + STEP_Z[k] * plane);
  const [lo0, lo1, lo2] = lo, [hi0, hi1, hi2] = hi, [end0, end1, end2] = last;
  const heap = new Heap();
  best[start] = 0;
  came[start] = -1;
  seen[start] = stamp;
  heap.push(0, start);
  while (heap.keys.length) {
    const at = heap.pop();
    if (at === goal) break;
    if (seen[at] === stamp + 1) continue;
    seen[at] = stamp + 1;
    const x = at % n[0];
    const y = Math.floor(at / n[0]) % n[1];
    const z = Math.floor(at / plane);
    const here = best[at];
    const mine = at === start ? startPrice : cost[at];
    for (let k = 0; k < jump.length; k++) {
      const u = x + STEP_X[k];
      const v = y + STEP_Y[k];
      const w = z + STEP_Z[k];
      if (u < lo0 || v < lo1 || w < lo2 || u > hi0 || v > hi1 || w > hi2) continue;
      const next = at + jump[k];
      if (seen[next] === stamp + 1) continue;
      const theirs = next === goal ? goalPrice : next === start ? startPrice : cost[next];
      const g = here + (STEP_LONG[k] * (mine + theirs)) / 2;
      if (seen[next] === stamp && g >= best[next] - 1e-6) continue;
      best[next] = g;
      came[next] = at;
      seen[next] = stamp;
      const p = u - end0, q = v - end1, r = w - end2;
      heap.push(g + EAGER * Math.sqrt(p * p + q * q + r * r), next);
    }
  }
  const cells = [];
  for (let at = goal; at !== -1; at = came[at]) cells.push([at % n[0], Math.floor(at / n[0]) % n[1], Math.floor(at / plane)]);
  cells.reverse();
  return pullTight(grid, cells, from, to);
}

// Takes out the corners a taut wire would not have, without leaving the surface it lies on.
function pullTight(grid, cells, from, to) {
  const { cost, index } = grid;
  const price = cells.map((c) => cost[index(...c)]);
  const sums = [0];
  for (let k = 1; k < cells.length; k++) sums.push(sums[k - 1] + (len(sub(cells[k], cells[k - 1])) * (price[k] + price[k - 1])) / 2);
  const direct = (i, j) => {
    const steps = Math.ceil(2 * len(sub(cells[j], cells[i])));
    let sum = 0;
    for (let s = 0; s <= steps; s++) {
      const c = lerp(cells[i], cells[j], s / steps).map(Math.round);
      sum += cost[index(...c)];
    }
    return (sum / (steps + 1)) * len(sub(cells[j], cells[i]));
  };
  const kept = [0];
  let i = 0;
  while (i < cells.length - 1) {
    let j = Math.min(cells.length - 1, i + 60);
    while (j > i + 1 && direct(i, j) > 1.04 * (sums[j] - sums[i]) + 0.05) j--;
    kept.push(j);
    i = j;
  }
  const points = kept.map((k) => centreOf(grid, ...cells[k]));
  points[0] = from;
  points[points.length - 1] = to;
  return points;
}

// Corners of the route go from the middle of their cube down onto what the wire lies on.
function settle(points, items, stops, lift) {
  return points.map((p) => {
    if (stops.some((s) => s === p)) return p;
    let best = null;
    for (const item of items) {
      if (!nearBox(item.box, p, 14)) continue;
      const tree = treeOf(item);
      const hit = tree.closest(item.toOwn(p));
      if (hit && hit.d < 14 && (!best || hit.d < best.d)) best = { d: hit.d, point: item.toWorld(hit.point), item };
    }
    if (!best) return p;
    const out = sub(p, best.point);
    if (len(out) < 1e-3) return p;
    const within = best.item.solid0.windingNumber([p])[0] > 0;
    return within ? p : add(best.point, mul(unit(out), Math.min(Math.max(lift, 0.5), Math.max(len(out), lift))));
  });
}

const nearBox = (box, p, by) => p.every((x, k) => x > box.min[k] - by && x < box.max[k] + by);

function treeOf(item) {
  item.raw.tree ??= new Bvh(item.raw.mesh);
  return item.raw.tree;
}

// ---- side by side, not through each other

// Wires that share a route are pushed apart until they lie next to each other, as in a harness.
function keepApart(wires) {
  const size = 14;
  const grid = new Map();
  const cell = (p) => `${Math.floor(p[0] / size)},${Math.floor(p[1] / size)},${Math.floor(p[2] / size)}`;
  for (const wire of wires) {
    const r = bundle(wire) / 2;
    const points = evenly(smoothPath(wire.rough, 2.5 * wire.spec.bend), 7);
    for (let round = 0; round < 3; round++) {
      for (let k = 2; k < points.length - 2; k++) {
        const p = points[k];
        let push = [0, 0, 0];
        for (const other of around(grid, p, size)) {
          const gap = sub(p, other.p);
          const d = len(gap);
          const want = r + other.r + 0.3;
          if (d >= want) continue;
          const way = d > 0.05 ? mul(gap, 1 / d) : unit([Math.sin(wire.index * 7 + 1), Math.cos(wire.index * 5), 0.2]);
          push = add(push, mul(way, want - d));
        }
        const size2 = len(push);
        if (size2 > 0) points[k] = add(p, mul(push, Math.min(1, (2 * r) / size2)));
      }
      ease(points);
    }
    wire.points = points;
    for (const p of points) {
      const key = cell(p);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push({ p, r });
    }
  }
}

function around(grid, p, size) {
  const c = p.map((x) => Math.floor(x / size));
  const out = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) out.push(...(grid.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []));
  return out;
}

// Bends and neighbours push a wire a little way into what it lies on. Out again, unless it means to go through.
function liftOff(b, wire, solid) {
  const { points } = wire;
  const r = bundle(wire) / 2;
  const near = solid.filter((i) => points.some((p) => nearBox(i.box, p, r)));
  if (!near.length) return;
  for (let k = 2; k < points.length - 2; k++) {
    const along = unit(sub(points[k + 1], points[k - 1]));
    for (const item of near) {
      const p = points[k];
      if (!nearBox(item.box, p, r)) continue;
      const hit = treeOf(item).closest(item.toOwn(p));
      if (!hit || hit.d > 14) continue;
      const surface = item.toWorld(hit.point);
      const within = item.solid0.windingNumber([p])[0] > 0;
      if (!within && hit.d >= r - 0.2) continue;
      const way = mul(unit(sub(p, surface)), within ? -1 : 1);
      if (hit.d < 0.05 || Math.abs(dot(way, along)) > 0.6) continue;
      points[k] = add(surface, mul(way, r));
    }
  }
}

const CLEAR = 3;                   // mm of air between a wire and what turns beside it

// The way was found for the middle of the wire, and rounding its corners brings it closer. Where its thickness would
// reach into what turns, it is moved away from that. Not when it was sent there with via: then it goes there, and the
// inspector says what happens.
function keepClear(b, wire, place) {
  const { points } = wire;
  const r = bundle(wire) / 2;
  for (const link of place.moving) {
    if (wire.crossing.includes(link)) continue;
    const close = (p) => len(sub(p, link.at)) < 1200 && besideAxle(link, p).out < link.radius * 1000 + r + CLEAR;
    if (!points.some((p, k) => k > 1 && k < points.length - 2 && close(p))) continue;
    const { shape } = sweptProfile(b, link);
    const loops = shape.toPolygons();
    const reaches = (p, by) => {
      const { out, along } = besideAxle(link, p);
      const near = nearestOn(loops, [out, along]);
      return shape.windingNumber([[out, along]])[0] > 0 || near.d < by;
    };
    if ((wire.design.via ?? []).some((p) => p?.length === 3 && p.every(Number.isFinite) && close(p) && reaches(p, r))) continue;
    for (let k = 2; k < points.length - 2; k++) {
      if (!close(points[k])) continue;
      const { out, along, away } = besideAxle(link, points[k]);
      if (shape.windingNumber([[out, along]])[0] > 0) continue;
      const near = nearestOn(loops, [out, along]);
      if (near.d >= r + CLEAR || near.d < 1e-3) continue;
      const by = (r + CLEAR - near.d) / near.d;
      const moved = add(points[k], add(mul(away, (out - near.p[0]) * by), mul(link.axis, (along - near.p[1]) * by)));
      if (!place.solid.some((i) => inside(i, moved, 0))) points[k] = moved;
    }
  }
}

// Where a point is as seen from the axis of a link: how far out, how far along, and which way out is.
function besideAxle(link, p) {
  const q = sub(p, link.at);
  const along = dot(q, link.axis);
  const off = sub(q, mul(link.axis, along));
  const out = len(off);
  return { out, along, away: out > 1e-6 ? mul(off, 1 / out) : [0, 0, 0] };
}

/** The closest point of an outline (loops of [x, y]) and how far away it is. */
export function nearestOn(loops, [x, y]) {
  let best = { d: Infinity, p: [0, 0] };
  let enough = Infinity;                 // no need to look closer at what is further away than this, squared
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[i + 1 < loop.length ? i + 1 : 0];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const px = a[0] + t * dx, py = a[1] + t * dy;
      if ((x - px) * (x - px) + (y - py) * (y - py) > enough) continue;
      const d = Math.hypot(x - px, y - py);
      if (d >= best.d) continue;
      best = { d, p: [px, py] };
      enough = d * d * (1 + 1e-9);
    }
  }
  return best;
}

function ease(points) {
  const old = points.slice();
  for (let k = 2; k < points.length - 2; k++) points[k] = add(mul(old[k], 0.5), mul(add(old[k - 1], old[k + 1]), 0.25));
}

function evenly(points, step) {
  const total = pathLength(points);
  const n = Math.max(4, Math.round(total / step));
  const out = [points[0]];
  let k = 1;
  let done = 0;
  for (let i = 1; i < n; i++) {
    const want = (total * i) / n;
    while (k < points.length - 1 && done + len(sub(points[k], points[k - 1])) < want) done += len(sub(points[k], points[k++ - 1]));
    const leg = len(sub(points[k], points[k - 1])) || 1;
    out.push(lerp(points[k - 1], points[k], Math.min(1, (want - done) / leg)));
  }
  out.push(points[points.length - 1]);
  return out;
}

// ---- length, weight, holes

function finishPath(b, wire) {
  const { spec, design, conductors } = wire;
  wire.path = wire.points.map((p) => p.map((x) => tidy(x, 2)));
  const straight = pathLength(wire.points);
  wire.slack = slackOf(b, wire, straight);
  wire.length = straight + wire.slack;
  const joints = wire.endTypes.map((t) => ENDS[t]);
  wire.ohm = ((spec.ohmPerM ?? 0) * wire.length) / 1000 + joints.reduce((s, e) => s + (e.ohm ?? 0), 0);
  const ends = joints.reduce((s, e) => s + (e.mass ?? 0) * (e.pads && e.pads < 4 && /bullet|servo|jst|xt/.test(e.id ?? '') ? (/bullet/.test(e.id) ? conductors : 1) : conductors), 0);
  const sleeve = { braid: 0.006, spiral: 0.012, silicone: 0.016 }[design.sleeve] ?? 0;
  const shrink = design.strain ? 0.0012 * conductors : 0;
  wire.mass = (spec.kgPerM * conductors * wire.length) / 1000 + ends + (sleeve * wire.length * (bundle(wire) / 8)) / 1000 + shrink;
  wire.price = ((spec.pricePerM ?? 2) * conductors * wire.length) / 1000 + joints.reduce((s, e) => s + (e.price ?? 0.2), 0)
    + (design.sleeve ? 1 : 0) + (design.strain ? 0.4 : 0) + (design.ties ? 0.5 : 0);
  wire.ties = design.ties ? tiesOf(wire) : [];
  wire.colours = coloursOf(wire);
}

function slackOf(b, wire, straight) {
  if (Number.isFinite(wire.design.slack)) return Math.max(0, wire.design.slack);
  let extra = 6 + 0.03 * straight;
  for (const link of wire.crossing) {
    if (link.type === 'hinge') {
      const swing = Math.abs((link.limits?.[1] ?? 120) - (link.limits?.[0] ?? -10)) * (Math.PI / 180);
      extra += swing * (wire.spec.od * 3 + 10);
    } else if (link.type === 'slide') extra += Math.abs((link.limits?.[1] ?? 60) - (link.limits?.[0] ?? 0));
  }
  return extra;
}

function tiesOf(wire) {
  const total = pathLength(wire.points);
  const n = Math.max(1, Math.round(total / 70));
  return Array.from({ length: n }, (_, k) => {
    const at = Math.round(((k + 0.5) / n) * (wire.points.length - 1));
    return wire.points[at].map((x) => tidy(x, 1));
  });
}

const RED = '#c8281e';
const BLACK = '#1b1b1d';
const PHASE_COLOURS = [BLACK, RED, '#e2b21b'];

function coloursOf(wire) {
  const { a, z, kind, conductors, design } = wire;
  if (design.colour && /^#/.test(design.colour)) return Array(conductors).fill(design.colour);
  if (kind === 'hose') return [FLUIDS[wire.of][2]];
  const pad = a.pad ?? z.pad;
  const set = kind === 'power' ? [RED, BLACK, '#e9e6dd'] : kind === 'phase' ? (conductors === 2 ? [RED, BLACK] : PHASE_COLOURS) : ['#4a2f1d', RED, '#e58a1f'];
  return pad !== null ? [set[pad % set.length]] : Array.from({ length: conductors }, (_, k) => set[k % set.length]);
}

// Where a wire goes through a plate, a hole with a grommet is drilled for it.
function drillFor(b, wire) {
  const r = bundle(wire) / 2;
  for (const part of b.items) {
    if (!part.isPart || part.sticker) continue;
    if (!wire.points.some((p) => nearBox(part.box, p, 0))) continue;
    const fine = evenly(wire.points, 1.5);
    const within = part.solid0.windingNumber(fine).map((w) => w > 0);
    for (let k = 0; k < fine.length; k++) {
      if (!within[k]) continue;
      const from = k;
      while (k + 1 < fine.length && within[k + 1]) k++;
      const [p, q] = [fine[Math.max(0, from - 1)], fine[Math.min(fine.length - 1, k + 1)]];
      const through = len(sub(q, p));
      if (through > 45) continue;                    // it runs along inside a thick block, not through a wall
      const d = Math.ceil(2 * r + 2);
      const dir = unit(sub(q, p));
      const middle = lerp(p, q, 0.5);
      if (part.cutters.some((c) => c.why !== 'wire' && len(sub(c.at, middle)) < c.d / 2)) continue;
      b.cut(part, { at: middle, dir, length: through + 2, d, why: 'wire' });
      part.holes.push({ at: middle, dir, length: through + 2, d });
      if (!b.bores.some((x) => x.part === part.id && x.for === wire.id)) b.bores.push({ part: part.id, for: wire.id, d, fit: 'grommet' });
    }
  }
}

// ---------------------------------------------------------------- the netlist

// What current can pass straight through, from any of its power pads to the same pad of its other ports.
const PASSES = new Set(['switch', 'fuse', 'pdb']);
const passes = (item) => PASSES.has(item.kind) || item.spec.passes === true;

const nodeOf = (item, port, pad) => `${item.index}.${port}.${pad}`;

function connect(b) {
  const net = new Map();
  const join = (p, q, wire) => {
    if (!net.has(p)) net.set(p, []);
    if (!net.has(q)) net.set(q, []);
    net.get(p).push({ to: q, wire });
    net.get(q).push({ to: p, wire });
  };
  for (const wire of b.wires) {
    if (!wire.ok) continue;
    const { a, z } = wire;
    // Plus and minus sit the other way round on a servo lead. The colours tell, so nobody mixes them up.
    const mixed = [a, z].filter((end) => end.port.type === 'signal').length === 1;
    for (let k = 0; k < wire.conductors; k++) {
      const p = a.pad ?? k;
      let q = z.pad ?? k;
      if (wire.conductors > 1 && k < 2 && (mixed || wire.design.swap)) q = 1 - k;
      join(nodeOf(a.item, a.name, p), nodeOf(z.item, z.name, q), wire.index);
    }
  }
  return net;
}

// Everything that can be reached from some pads, over wires and through items that let current pass.
function reach(b, net, starts, through) {
  const seen = new Map(starts.map((s) => [s, null]));
  const queue = [...starts];
  while (queue.length) {
    const at = queue.shift();
    for (const { to, wire } of net.get(at) ?? []) {
      if (seen.has(to)) continue;
      seen.set(to, { from: at, wire });
      queue.push(to);
    }
    const [index, port, pad] = split(at);
    const item = b.items[index];
    if (!through(item, item.ports[port])) continue;
    for (const [name, def] of Object.entries(item.ports)) {
      if (name === port || !through(item, def)) continue;
      const other = nodeOf(item, name, Math.min(pad, (def.pads ?? 1) - 1));
      if (seen.has(other)) continue;
      seen.set(other, { from: at, wire: null });
      queue.push(other);
    }
  }
  return seen;
}

const split = (node) => {
  const [index, port, pad] = node.split('.');
  return [Number(index), port, Number(pad)];
};

function pathTo(seen, node) {
  const wires = [];
  const nodes = [];
  for (let at = node; at; at = seen.get(at)?.from) {
    nodes.push(at);
    const step = seen.get(at);
    if (step?.wire !== null && step?.wire !== undefined) wires.push(step.wire);
  }
  return { wires, items: [...new Set(nodes.map((n) => split(n)[0]))] };
}

const powerPorts = (item, port) => passes(item) && POWER.has(port.type);
const openPorts = (item, port) => passes(item) && port.type !== 'signal' && !isFluid(port.type);

export function readCircuit(b) {
  burnt(b);
  const net = connect(b);
  b.net = net;
  const batteries = b.items.filter((i) => i.kind === 'battery');
  const feeds = {};
  b.packs = packGroups(b, net, batteries);
  const circuit = {
    wires: [], feeds, receiver: null, batteries: batteries.map((i) => i.index),
    ...mainPack(b.packs),
  };
  b.circuit = circuit;
  const receivers = b.items.filter((i) => i.kind === 'receiver');
  b.radios = receivers.map((r) => receiverPower(b, net, r));
  circuit.receiver = b.radios.find((r) => r.source !== null && !r.dead) ?? b.radios[0] ?? null;
  for (const item of b.items) {
    if (['motor', 'gearmotor'].includes(item.kind) || (item.kind === 'ram' && item.ports.leads)) feeds[item.index] = motorFeed(b, net, item);
    else if (item.kind === 'servo' || item.kind === 'valve' || isLatch(item) || isCoil(item)) feeds[item.index] = signalFeed(b, net, item);
    if (item.kind === 'servo') tooFewVolts(b, net, item, feeds[item.index]);
  }
  gasLines(b, net);
  loads(b, circuit);
  circuit.wires = b.wires.map((w) => wireOut(b, w));
}

// A drive with half the volts it is made for stays limp (sim/power.js, 0.55), and one with a few less is slow. That is said before the fight.
function tooFewVolts(b, net, item, feed) {
  const port = Object.keys(item.ports).find((p) => POWER.has(item.ports[p].type)), made = item.spec.volts;
  if (!port || !made || feed.missing) return;
  const { volts, regulated } = voltsAt(b, net, b.packs, { item, name: port });
  const has = regulated ? volts : volts * 0.88;           // cells hold about 3.7 of their 4.2 V under load
  if (!(has > 0) || has >= 0.6 * made) return;
  b.report.warn(item.id, `${item.id}: is made for ${tidy(made)} V and gets ${tidy(has)} V, so it stays limp and moves nothing. Give it a supply of ${tidy(made)} V${made > 40 && made < 52 ? ', a pack of twelve cells (12s)' : ''}, or take a drive for ${tidy(has)} V.`, { rank: 40, dead: true });
}

// Current into a servo lead: 5 V from a regulator is how a receiver is fed, a big pack is the end of it. What the volts
// are is read from the wires: a small pack of its own for a servo has nothing to do with the main one.
function burnt(b) {
  const suspect = b.wires.filter(({ ok, a, z }) => ok && [a, z].some((e) => POWER.has(e.port.type)) && [a, z].some((e) => e.port.type === 'signal'));
  if (!suspect.length) return;
  for (const wire of suspect) wire.ok = false;
  const net = connect(b);
  const packs = packGroups(b, net, b.items.filter((i) => i.kind === 'battery'));
  for (const wire of suspect) wire.ok = true;
  for (const wire of suspect) wire.ok = !burnsLogic(b, wire, net, packs);
}

function burnsLogic(b, wire, net, packs) {
  const [source, sink] = POWER.has(wire.a.port.type) ? [wire.a, wire.z] : [wire.z, wire.a];
  if (sink.pad !== null && sink.pad !== 1) return false;
  const { volts, regulated } = voltsAt(b, net, packs, source);
  const { item } = sink;
  const made = ['servo', 'valve', 'ram'].includes(item.kind) || isLatch(item) ? item.spec.volts ?? 5 : 5;
  const stands = item.kind === 'receiver' ? item.spec.maxV ?? 8.6 : Math.max(6.2, 1.25 * made);
  if (volts <= stands) return false;
  b.report.warn(wire.id, `wire ${wire.id}: puts the ${tidy(volts)} V of ${source.item.id}.${source.name} on ${item.id}.${sink.name}, which stands ${tidy(stands)} V, and burns it. `
    + `${regulated ? 'Take a regulator for fewer volts.' : 'Take 5 V from a regulator (kind bec), or connect the right port.'}`, { rank: 41, dead: true });
  return true;
}

// What stands on a power port when the cells are full: from a regulator, or from the cells it is wired to. 0 when nothing feeds it.
function voltsAt(b, net, packs, { item, name }) {
  const seen = reach(b, net, [nodeOf(item, name, 0)], powerPorts);
  for (const node of seen.keys()) {
    const [index, port] = split(node);
    const other = b.items[index];
    if (other.kind === 'bec' && !/^in/.test(port)) return { volts: other.spec.out ?? other.spec.volts, regulated: true };
    const pack = other.kind === 'battery' && packs.find((p) => p.items.includes(other));
    if (!pack) continue;
    const low = Math.min(...pack.heights.values());
    const height = (pack.heights.get(node) ?? low + pack.volts) - low;
    return { volts: height * (pack.fullVolts / (pack.volts || 1)), regulated: false };
  }
  return { volts: 0, regulated: false };
}

/**
 * Batteries that are wired together, as one supply: side by side they add up in ampere, in a row in volts.
 * Every pole gets a height in volts; walking the wires from pole to pole finds the others.
 */
function packGroups(b, net, batteries) {
  const groups = [];
  const outOf = (i) => Object.keys(i.ports).find((p) => i.ports[p].type === 'battery') ?? Object.keys(i.ports)[0];
  const rated = (i) => i.spec.volts ?? 0;
  for (const first of batteries) {
    if (groups.some((g) => g.items.includes(first))) continue;
    const group = { items: [], heights: new Map(), clash: null, short: null, machine: machineOf(b, first) };
    const queue = [[first, 0]];
    while (queue.length) {
      const [pack, low] = queue.shift();
      if (group.items.includes(pack)) continue;
      group.items.push(pack);
      for (const [pad, height] of [[1, low], [0, low + rated(pack)]]) {
        const node = nodeOf(pack, outOf(pack), pad);
        for (const other of reach(b, net, [node], powerPorts).keys()) {
          const [index, , at] = split(other);
          const next = b.items[index];
          if (next === pack && at !== pad) group.short ??= pack;
          if (next.kind !== 'battery') continue;
          const known = group.heights.get(other);
          if (known === undefined) group.heights.set(other, height);
          else if (Math.abs(known - height) > 0.6 && next !== pack) group.clash ??= [pack, next];
          if (next !== pack) queue.push([next, at === 1 ? height : height - rated(next)]);
        }
      }
    }
    groups.push(Object.assign(group, packNumbers(group.items, group.heights)));
  }
  return groups;
}

// A string of s, p of them side by side. Good enough for a sum on paper; the fight solves the real circuit.
function packNumbers(items, heights) {
  const sum = (f) => items.reduce((s, i) => s + f(i), 0);
  const all = [...heights.values()];
  const volts = tidy(Math.max(...all) - Math.min(...all), 2);
  const each = sum((i) => i.spec.volts ?? 0) / items.length || 1;
  const inRow = Math.max(1, volts / each);
  return {
    volts,
    fullVolts: volts * (sum(fullVolts) / Math.max(sum((i) => i.spec.volts ?? 0), 0.1)),
    Ah: sum((i) => i.spec.Ah ?? 0) / inRow,
    Wh: sum((i) => (i.spec.volts ?? 0) * (i.spec.Ah ?? 0)),
    R: ((sum((i) => i.spec.R || 0.02) / items.length) * inRow * inRow) / items.length,
    maxA: sum((i) => i.spec.amps ?? (i.spec.Ah ?? 1) * (i.spec.C ?? 30)) / inRow,
  };
}

// The numbers on the first line are those of the supply with the most in it, on the main machine if that has one.
function mainPack(packs) {
  const best = [...packs].sort((p, q) => (p.machine > 0) - (q.machine > 0) || q.Wh - p.Wh)[0];
  const { volts = 0, fullVolts: full = 0, Ah = 0, Wh = 0, R = 0, maxA = 0 } = best ?? {};
  return { volts, fullVolts: full, Ah, Wh, R, maxA };
}

/** The supply behind a motor: the one it is wired to, else the one it will most likely get. */
export function packOf(b, item) {
  const { battery } = b.circuit.feeds[item.index] ?? {};
  const wired = battery !== null && battery !== undefined ? b.packs.find((p) => p.items.includes(b.items[battery])) : null;
  return wired ?? b.packs.find((p) => p.machine === machineOf(b, item)) ?? null;
}

const FULL = { lipo: 4.2, lihv: 4.35, liion: 4.2, life: 3.6, nimh: 1.45, lead: 2.3 };
export const fullVolts = (item) => item.spec.full ?? item.spec.fullVolts ?? item.spec.maxV
  ?? (item.spec.cells ?? 0) * (FULL[String(item.spec.chemistry ?? 'lipo').toLowerCase()] ?? 4.2);

// From a power port back to the cells, both poles.
function supplyOf(b, net, item, port) {
  const pads = item.ports[port].pads ?? 2;
  const out = { plus: null, minus: null, wires: [], items: [], battery: null, reversed: false };
  for (let pad = 0; pad < Math.min(2, pads); pad++) {
    const seen = reach(b, net, [nodeOf(item, port, pad)], powerPorts);
    let cell = null;
    for (const node of seen.keys()) {
      const [index, , at] = split(node);
      if (b.items[index].kind === 'battery') {
        cell = { node, at, index };
        if (at === pad) break;
      }
    }
    if (!cell) continue;
    if (cell.at !== pad) out.reversed = true;
    const path = pathTo(seen, cell.node);
    out.wires.push(...path.wires);
    out.items.push(...path.items);
    out.battery = cell.index;
    if (pad === 0) out.plus = cell; else out.minus = cell;
  }
  out.wires = [...new Set(out.wires)];
  out.items = [...new Set(out.items)];
  out.ok = !!out.plus && (pads < 2 || !!out.minus) && !out.reversed;
  return out;
}

function motorFeed(b, net, motor) {
  const port = motor.ports.leads ? 'leads' : Object.keys(motor.ports).find((p) => ['phase', 'dc'].includes(motor.ports[p].type));
  const feed = { esc: null, escPort: null, power: [], phase: [], signal: [], channel: null, reversed: false, bus: [motor.index], ok: false, battery: null, missing: null };
  if (!port) return feed;
  const pads = motor.ports[port].pads ?? 2;
  const reached = [];
  for (let pad = 0; pad < pads; pad++) {
    const seen = reach(b, net, [nodeOf(motor, port, pad)], openPorts);
    for (const node of seen.keys()) {
      const [index, name] = split(node);
      const item = b.items[index];
      if (item.kind === 'esc' && item.ports[name].type === 'phase') {
        const path = pathTo(seen, node);
        reached.push({ pad, esc: item, port: name, ...path });
        break;
      }
    }
  }
  const esc = reached[0]?.esc ?? null;
  if (!esc) return straightFeed(b, net, motor, port, feed);
  feed.esc = esc.index;
  feed.escPort = reached[0].port;
  feed.phase = [...new Set(reached.flatMap((r) => r.wires))];
  const through = reached.flatMap((r) => r.items);
  feed.phases = new Set(reached.map((r) => r.pad)).size;
  feed.needs = pads;
  if (feed.phases < pads) feed.missing = 'phase';
  feed.reversed = feed.phase.filter((w) => b.wires[w].design.swap).length % 2 === 1;
  const inPort = esc.ports.in ? 'in' : Object.keys(esc.ports).find((p) => POWER.has(esc.ports[p].type));
  const supply = inPort ? supplyOf(b, net, esc, inPort) : { ok: false, wires: [], items: [] };
  Object.assign(feed, { power: supply.wires, battery: supply.battery ?? null, polarity: supply.reversed });
  feed.bus = [...new Set([...supply.items.reverse(), esc.index, ...through, motor.index])];
  const signal = signalOf(b, net, esc, signalPort(esc, reached[0].port));
  Object.assign(feed, { signal: signal.wires, channel: signal.channel, from: signal.source });
  if (!feed.missing) feed.missing = !supply.ok ? (supply.reversed ? 'reversed' : supply.plus || supply.minus ? 'return' : 'power') : signal.source === null ? 'signal' : null;
  feed.unheard = signal.source === null;
  feed.ok = !feed.missing;
  return feed;
}

// Controllers for several motors have a signal port for each: motor2 goes with signal2.
export function signalPort(esc, motorPort) {
  const n = /(\d+)$/.exec(motorPort)?.[1];
  const names = Object.keys(esc.ports).filter((p) => esc.ports[p].type === 'signal');
  return names.find((p) => n && p.endsWith(n)) ?? names[0] ?? null;
}

// No controller: fine for a brushed motor on a relay, or straight on the pack.
function straightFeed(b, net, motor, port, feed) {
  const supply = supplyOf(b, net, motor, port);
  if (!supply.battery && supply.battery !== 0) {
    feed.missing = 'controller';
    return feed;
  }
  const relay = supply.items.map((k) => b.items[k]).find((i) => Object.values(i.ports).some((p) => p.type === 'signal'));
  const signal = relay ? signalOf(b, net, relay, Object.keys(relay.ports).find((p) => relay.ports[p].type === 'signal')) : null;
  Object.assign(feed, {
    power: supply.wires, battery: supply.battery, bus: [...supply.items].reverse(), direct: true, relay: relay?.index ?? null,
    signal: signal?.wires ?? [], channel: signal?.channel ?? null, reversed: supply.reversed,
  });
  if ((motor.ports[port].pads ?? 2) === 3) feed.missing = 'controller';
  else if (!supply.plus || !supply.minus) feed.missing = 'return';
  else if (relay && signal.source === null) feed.missing = 'signal';
  feed.ok = !feed.missing;
  return feed;
}

/** Which machine an item belongs to: 0, or the index of the free link it is on (cluster bots). */
export function machineOf(b, item) {
  for (let k = item.link; k > 0; k = b.links[k].parent) if (b.links[k].type === 'free') return k;
  return 0;
}

export const isLatch = (item) => item.kind === 'latch' || item.spec.type === 'latch';
/** A clutch or brake that a coil works: two wires for its current, a lead that says when. */
export const isCoil = (item) => ['clutch', 'brake'].includes(item.spec?.group) && item.spec.watts > 0;
// A small computer that can give orders of its own.
const isBrain = (item) => item.kind === 'mcu' || item.spec.type === 'microcontroller';
const logical = (item) => isBrain(item) || item.kind === 'extra';

function signalOf(b, net, item, port) {
  const none = { wires: [], channel: null, source: null };
  if (!port) return none;
  const pads = item.ports[port].pads ?? 3;
  const wanted = Array.from({ length: pads }, (_, k) => nodeOf(item, port, k));
  const seen = reach(b, net, wanted, (i, p) => i !== item && logical(i) && p.type === 'signal');
  let found = null;
  for (const node of seen.keys()) {
    const [index, name, pad] = split(node);
    const other = b.items[index];
    if (other.kind !== 'receiver' || other.ports[name].type !== 'signal') continue;
    if (pad !== (other.ports[name].pads ?? 3) - 1 && pads > 1) { found ??= null; continue; }
    found = { node, index, name };
    break;
  }
  if (!found) {
    // A small computer on board may give the orders by itself.
    for (const node of seen.keys()) {
      const [index, name] = split(node);
      if (b.items[index] !== item && isBrain(b.items[index])) {
        return { wires: pathTo(seen, node).wires, channel: name, source: index };
      }
    }
    return none;
  }
  const also = new Set();
  for (const node of seen.keys()) {
    const [index, name, pad] = split(node), other = b.items[index];
    if (index === found.index && name !== found.name && other.ports[name].type === 'signal' && pad === (other.ports[name].pads ?? 3) - 1) also.add(name);
  }
  return { wires: pathTo(seen, found.node).wires, channel: found.name, source: found.index, also: [...also] };
}

function signalFeed(b, net, item) {
  const port = item.ports.signal ? 'signal' : Object.keys(item.ports).find((p) => item.ports[p].type === 'signal');
  const signal = signalOf(b, net, item, port);
  const feed = {
    esc: null, power: [], phase: [], signal: signal.wires, channel: signal.channel, from: signal.source, reversed: false,
    bus: [item.index], missing: signal.source === null ? 'signal' : null, battery: null, ...(signal.also?.length ? { also: signal.also } : {}),
  };
  // Servos and valves live on the 5 V that comes down their signal lead, unless they have a power port of their own.
  const own = Object.keys(item.ports).find((p) => POWER.has(item.ports[p].type));
  // A strong servo may get its plus and minus from a regulator and only the signal from the receiver.
  const split = own ? null : lowVolts(b, net, item, port);
  if (split?.source !== null && split?.ok) {
    feed.power = split.wires;
    feed.source = split.source;
    feed.bus = [...new Set([...split.items, item.index])];
  } else if (own) {
    const supply = lowVolts(b, net, item, own);
    feed.power = supply.wires;
    feed.bus = [...new Set([...supply.items, item.index])];
    if (!supply.ok) { feed.missing ??= 'power'; feed.unfed = own; }
  } else if (signal.source !== null && b.items[signal.source].kind === 'receiver') {
    const radio = b.radios.find((r) => r.item === signal.source);
    feed.power = radio.power;
    feed.source = radio.source;
    if (radio.source === null) feed.missing ??= 'supply';
  }
  feed.ok = !feed.missing;
  return feed;
}

// Something that wants 5 V: from a regulator, or straight from cells low enough.
function lowVolts(b, net, item, port) {
  const plus = item.ports[port].type === 'signal' ? 1 : 0;
  const seen = reach(b, net, [nodeOf(item, port, plus)], powerPorts);
  for (const node of seen.keys()) {
    const [index, name] = split(node);
    const other = b.items[index];
    if (other === item) continue;
    const isOut = /^out|^bec|5v|servo/.test(name);
    if (other.kind === 'bec' && isOut) {
      const path = pathTo(seen, node);
      const inPort = Object.keys(other.ports).find((p) => p !== name && POWER.has(other.ports[p].type)) ?? 'in';
      const supply = other.ports[inPort] ? supplyOf(b, net, other, inPort) : { ok: false, wires: [], items: [] };
      return { ok: supply.ok, source: index, wires: [...path.wires, ...supply.wires], items: [...path.items, ...supply.items], dead: !supply.ok };
    }
    if (other.kind === 'battery') {
      const path = pathTo(seen, node);
      return { ok: true, source: index, wires: path.wires, items: path.items, raw: fullVolts(other) };
    }
    if ((other.kind === 'esc' || other.kind === 'pdb') && other.spec.bec && isOut) {
      const path = pathTo(seen, node);
      const supply = supplyOf(b, net, other, other.ports.in ? 'in' : Object.keys(other.ports)[0]);
      return { ok: supply.ok, source: index, wires: [...path.wires, ...supply.wires], items: [...path.items, ...supply.items], dead: !supply.ok };
    }
  }
  return { ok: false, source: null, wires: [], items: [] };
}

function receiverPower(b, net, receiver) {
  const out = { item: receiver.index, power: [], source: null, dead: false };
  const port = receiver.ports.power ? 'power' : Object.keys(receiver.ports).find((p) => POWER.has(receiver.ports[p].type));
  if (port) {
    const supply = lowVolts(b, net, receiver, port);
    if (supply.source !== null) {
      return { ...out, power: supply.wires, source: supply.source, dead: !supply.ok, rawVolts: supply.raw ?? null };
    }
  }
  // Backwards down a signal lead from a controller with a built-in 5 V supply, or from a regulator on a spare channel.
  for (const name of Object.keys(receiver.ports)) {
    if (receiver.ports[name].type !== 'signal') continue;
    const seen = reach(b, net, [nodeOf(receiver, name, 1), nodeOf(receiver, name, 0)], () => false);
    for (const node of seen.keys()) {
      const [index] = split(node);
      const other = b.items[index];
      if (other === receiver || !(other.spec.bec || other.kind === 'bec')) continue;
      const inPort = other.ports.in ? 'in' : Object.keys(other.ports).find((p) => POWER.has(other.ports[p].type));
      const supply = inPort ? supplyOf(b, net, other, inPort) : { ok: false, wires: [] };
      const found = { ...out, power: [...pathTo(seen, node).wires, ...supply.wires], source: index, dead: !supply.ok };
      if (supply.ok) return found;
      out.source ??= null;
      out.almost ??= index;
    }
  }
  return out;
}

// ---- gas: tank, regulator, valve, ram

function gasLines(b, net) {
  const { feeds } = b.circuit;
  const gas = (item, port) => port.type === 'gas' && item.kind !== 'tank' && item.kind !== 'ram';
  for (const ram of b.items.filter((i) => i.kind === 'ram' && Object.values(i.ports).some((p) => p.type === 'gas'))) {
    const port = Object.keys(ram.ports).find((p) => ram.ports[p].type === 'gas');
    const seen = reach(b, net, [nodeOf(ram, port, 0)], gas);
    const tankNode = [...seen.keys()].find((n) => b.items[split(n)[0]].kind === 'tank');
    const feed = { esc: null, power: [], phase: [], signal: [], channel: null, reversed: false, gas: [], valve: null, regulator: null, tank: null, bus: [ram.index], missing: null, ok: false };
    feeds[ram.index] = feed;
    const items = [...seen.keys()].map((n) => b.items[split(n)[0]]);
    const valve = items.find((i) => i.kind === 'valve');
    const regulator = items.find((i) => i.kind === 'regulator');
    feed.valve = valve?.index ?? null;
    if (!tankNode) {
      feed.missing = 'tank';
      feed.reaches = [...new Set(items.map((i) => i.index))];
      continue;
    }
    const path = pathTo(seen, tankNode);
    feed.gas = path.wires;
    feed.tank = split(tankNode)[0];
    feed.bus = path.items;
    feed.regulator = regulator && path.items.includes(regulator.index) ? regulator.index : null;
    if (!valve || !path.items.includes(valve.index)) feed.missing = 'valve';
    else {
      const signal = feeds[valve.index];
      feed.signal = signal?.signal ?? [];
      feed.channel = signal?.channel ?? null;
      if (!signal?.ok) feed.missing = 'valve-signal';
    }
    feed.ok = !feed.missing;
  }
}

// ---------------------------------------------------------------- how much current goes where

// What a motor draws when it is working as hard as motor, controller and cells allow.
export function fullAmps(b, motor, feed) {
  const s = motor.spec;
  const esc = feed?.esc !== null && feed?.esc !== undefined ? b.items[feed.esc] : null;
  const volts = packOf(b, motor)?.volts ?? 0;
  const free = s.R ? volts / s.R : Infinity;
  return Math.min(s.maxA ?? 30, esc ? (esc.spec.burst ?? esc.spec.burstA ?? 1.2 * (esc.spec.amps ?? 60)) : Infinity, free);
}

function loads(b, circuit) {
  const amps = new Float64Array(b.wires.length);
  const lowAmps = new Float64Array(b.wires.length);
  const drawn = new Map();
  for (const [key, feed] of Object.entries(circuit.feeds)) {
    const motor = b.items[Number(key)];
    if (isCoil(motor)) for (const w of feed.power) lowAmps[w] += motor.spec.watts / Math.max(motor.spec.minV, circuit.volts ?? 0);
    if (!['motor', 'gearmotor', 'ram', 'servo'].includes(motor.kind)) continue;
    if (motor.kind === 'ram' && !motor.spec.maxA) continue;          // runs on gas
    const wheel = b.drives.some((d) => d.from === motor.index && b.links[d.to]?.wheel);
    const full = motor.kind === 'servo' ? motor.spec.stallA ?? 3 : fullAmps(b, motor, feed);
    // Wheels lose grip long before their motors stall, so half of it is what a pushing match takes.
    const share = wheel ? 0.5 : 1;
    feed.amps = full;
    feed.busAmps = full * share * 0.9;
    if (motor.kind === 'servo' && motor.component.ports.power) {
      // A joint drive has a controller of its own: it eats from its own lead, and its signal lead only says what to do.
      // A machine has a dozen or two of them, and never more than a third work as hard as they can.
      feed.busAmps = full * 0.3;
      for (const w of feed.power) amps[w] += feed.busAmps;
      for (const w of feed.signal) lowAmps[w] += 0.05;
      const pack = packOf(b, motor);
      if (pack) pack.expectedA = (pack.expectedA ?? 0) + feed.busAmps;
      continue;
    }
    if (motor.kind === 'servo') {
      for (const w of [...feed.power, ...feed.signal]) lowAmps[w] += full * 0.6;
      continue;
    }
    for (const w of feed.phase) amps[w] = Math.max(amps[w], full * (wheel ? 0.8 : 1));
    for (const w of feed.power) amps[w] += feed.busAmps;
    for (const k of feed.bus) drawn.set(k, (drawn.get(k) ?? 0) + feed.busAmps);
    const pack = feed.battery !== null && feed.battery !== undefined ? packOf(b, motor) : null;
    if (pack) pack.expectedA = (pack.expectedA ?? 0) + feed.busAmps;
  }
  for (const radio of b.radios) for (const w of radio.power) lowAmps[w] += 0.3;
  b.wires.forEach((w, k) => {
    // Return current of a pair shares nothing, but a pole made of several single wires carries it all in each.
    w.expected = amps[k] + lowAmps[k];
  });
  for (const pack of b.packs) {
    pack.expectedA ??= 0;
    pack.sagV = pack.expectedA * pack.R;
  }
  const main = b.packs.find((p) => p.volts === circuit.volts && p.Wh === circuit.Wh);
  circuit.expectedA = main?.expectedA ?? 0;
  circuit.sagV = main?.sagV ?? 0;
  b.drawn = drawn;
  // Volts that reach every motor with everything running.
  for (const [key, feed] of Object.entries(circuit.feeds)) {
    if (feed.battery === null || feed.battery === undefined) continue;
    const pack = packOf(b, b.items[Number(key)]);
    // The leads between controller and motor count as well: long thin ones eat as much as a thin battery wire.
    const lost = [...feed.power, ...feed.phase].reduce((s, w) => s + b.wires[w].expected * b.wires[w].ohm * (b.wires[w].conductors >= 2 ? 2 : 1), 0);
    const inline = feed.bus.reduce((s, k) => s + (drawn.get(k) ?? 0) * (b.items[k].spec.R && passes(b.items[k]) ? b.items[k].spec.R : b.items[k].spec.ohm ?? 0), 0);
    feed.lostV = lost + inline;
    feed.volts = Math.max(0, pack.volts - pack.sagV - feed.lostV);
    feed.ohm = feed.power.reduce((s, w) => s + b.wires[w].ohm * (b.wires[w].conductors >= 2 ? 2 : 1), 0)
      + feed.phase.reduce((s, w) => s + b.wires[w].ohm * (b.wires[w].conductors >= 2 ? 2 : 1), 0)
      + feed.bus.reduce((s, k) => s + (passes(b.items[k]) ? b.items[k].spec.R ?? b.items[k].spec.ohm ?? 0 : 0), 0);
  }
  circuit.weakest = weakestOf(b);
}

// The place that runs hottest: how much it carries against what it can stand for some seconds.
function weakestOf(b) {
  let worst = null;
  const look = (share, say, wire, amps, limit) => {
    if (!worst || share > worst.share) worst = { share, say, wire, amps, limit };
  };
  for (const w of b.wires) {
    if (w.kind === 'hose' || !w.expected) continue;
    look(w.expected / w.spec.burst, `${w.awg} AWG of ${w.id}`, w.index, w.expected, w.spec.burst);
    w.endTypes.forEach((t, k) => {
      const limit = ENDS[t].burst ?? ENDS[t].amps * 2;
      if (limit) look(w.expected / limit, `${ENDS[t].name} of ${w.id} at ${(k ? w.z : w.a).item.id}`, w.index, w.expected, limit);
    });
  }
  return worst;
}

function wireOut(b, w) {
  const { a, z, spec } = w;
  const joints = w.endTypes.map((t, k) => {
    const def = ENDS[t];
    const end = w.ends[k];
    return {
      type: t, ohm: def.ohm ?? 0, amps: def.amps ?? 0, burst: def.burst ?? (def.amps ?? 0) * 2, holdN: def.holdN ?? 200,
      strain: !!w.design.strain, at: end.at.map((x) => tidy(x, 2)), dir: end.dir.map((x) => tidy(x, 4)),
    };
  });
  return {
    index: w.index, id: w.id,
    from: { item: a.item.index, port: a.name, pad: a.pad }, to: { item: z.item.index, port: z.name, pad: z.pad },
    awg: w.awg, conductors: w.conductors, length: w.length / 1000, ohm: w.ohm, amps: spec.amps, burst: spec.burst, mass: w.mass,
    ends: joints, path: w.path, links: w.links, colours: w.colours, kind: w.kind, of: w.of ?? undefined, ok: w.ok, od: spec.od, bundle: bundle(w),
    sleeve: w.design.sleeve ?? null, ties: w.ties, tied: !!w.design.ties, slack: w.slack, strain: !!w.design.strain, swap: !!w.design.swap,
    expected: w.expected ?? 0, price: w.price,
  };
}

export { passes, spot as spotOf };
