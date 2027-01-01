// `measure`: calipers for the bench. Sizes and positions of one thing, or the gap, overlap and distance between two.
// Works on what core.compile() returns: solids in mm in the robot frame.

const FAR = 2000;         // mm, how far a gap is searched
const SPIN_STEPS = 36;    // poses tried for the clearance of something that turns
const SNUG = 0.15;        // cm3, two things that share less than this are a fit, not a clash

const FACES = {
  front: [0, 1], back: [0, -1], left: [1, 1], right: [1, -1], top: [2, 1], bottom: [2, -1],
  '+x': [0, 1], '-x': [0, -1], '+y': [1, 1], '-y': [1, -1], '+z': [2, 1], '-z': [2, -1],
};

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const size = (v) => Math.hypot(...v);
const r1 = (v) => Math.round(v * 10) / 10 + 0;
const r2 = (v) => Math.round(v * 100) / 100 + 0;
const at = (p) => `[${p.map(r1).join(', ')}]`;

// → { text, numbers }
export function measure(robot, a, b, core) {
  if (a === undefined || a === null || a === '') {
    throw new Error(`Say what to measure: an item, link or drive id, a port such as "pack.out", a face such as "blade.top", a point [x, y, z], "floor" or "com". Items here: ${ids(robot).join(', ') || 'none yet'}.`);
  }
  const first = find(robot, a, core);
  if (b === undefined || b === null || b === '') return first.solids ? alone(robot, first, core) : { text: `${first.name} is at ${at(first.point)}.`, numbers: { at: first.point } };
  return between(first, find(robot, b, core));
}

const ids = (robot) => robot.items.map((i) => i.id);

// What a word or a point refers to: { name, point, solids?, plane?, axis? }
function find(robot, what, core) {
  const point = asPoint(what);
  if (point) return { name: at(point), point };
  const word = String(what).trim();
  if (/^floor$/i.test(word)) return { name: 'the floor', point: [0, 0, robot.min?.[2] ?? 0], plane: [2, 1] };
  if (/^com$|^centre of mass$/i.test(word)) return { name: 'the centre of mass', point: robot.com };

  const item = robot.items.find((i) => i.id === word);
  if (item) return solidThing(`${item.id}`, [item], { item });
  const link = robot.links.find((l) => l.id === word);
  if (link) {
    const own = link.items.map((i) => robot.items[i]).filter(Boolean);
    if (!own.length) return { name: `the link ${link.id}`, point: link.at.map((v) => v * 1000) };
    return solidThing(link.type === 'frame' ? 'the frame' : `the link ${link.id}`, own, { link, spin: link.type === 'spin' ? turn(link) : null });
  }
  if (/^(robot|all|everything|me)$/i.test(word)) return solidThing('the whole robot', robot.items.filter((i) => !i.sticker), {});

  const dotAt = word.lastIndexOf('.');
  if (dotAt > 0) {
    const owner = find(robot, word.slice(0, dotAt), core), detail = word.slice(dotAt + 1);
    const face = FACES[detail.toLowerCase()];
    if (face) return faceOf(owner, detail, face);
    const port = portOf(robot, owner.item, detail, core);
    if (port) return { name: word, point: port };
    throw new Error(`${owner.name} has no port or face called "${detail}". Faces are front, back, left, right, top and bottom${owner.item ? `; ports: ${portNames(owner.item, core)}` : ''}.`);
  }
  if (Object.hasOwn(robot.design.parts ?? {}, word)) return loosePart(robot, word, core);
  const parts = Object.keys(robot.design.parts ?? {});
  throw new Error(`There is nothing called "${word}" on this robot. Items: ${ids(robot).join(', ') || 'none yet'}. Links: ${robot.links.map((l) => l.id).join(', ')}.${parts.length ? ` Parts: ${parts.join(', ')}.` : ''}`);
}

// A part that is made but not fitted, or fitted under another name: measured by itself, in its own frame
function loosePart(robot, id, core) {
  const { design } = robot;
  const made = core.fabricate({ ...design.parts[id], id, materials: design.materials, parts: design.parts });
  if (!made.ok) throw new Error(`${id} can't be measured, it was not made: ${made.error}`);
  return solidThing(`${id}, by itself in its own frame`, [{ id, ...made }], {});
}

function asPoint(what) {
  let list = what;
  if (typeof list === 'string') {
    if (!/^\s*\[?\s*[-+.\d][^a-z]*$/i.test(list)) return null;
    list = list.replace(/[[\]]/g, '').split(/[\s,]+/).filter(Boolean).map(Number);
  }
  if (list && typeof list === 'object' && !Array.isArray(list)) list = [list.x ?? 0, list.y ?? 0, list.z ?? 0];
  if (!Array.isArray(list) || list.length < 2 || !list.every((v) => Number.isFinite(Number(v)))) return null;
  return [Number(list[0]), Number(list[1]), Number(list[2] ?? 0)];
}

function solidThing(name, items, more) {
  const boxes = items.map((i) => boxOf(i));
  const min = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k])));
  const max = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k])));
  return { name, items, solids: items.map((i) => i.solid), min, max, point: min.map((v, k) => (v + max[k]) / 2), ...more };
}

function boxOf(item) {
  if (item.solid?.boundingBox) return item.solid.boundingBox();
  const v = item.mesh.v, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) {
    min[i % 3] = Math.min(min[i % 3], v[i]);
    max[i % 3] = Math.max(max[i % 3], v[i]);
  }
  return { min, max };
}

function faceOf(owner, detail, [axis, side]) {
  if (!owner.min) throw new Error(`${owner.name} is a point, it has no faces.`);
  const point = [...owner.point];
  point[axis] = side > 0 ? owner.max[axis] : owner.min[axis];
  return { name: `the ${detail} of ${owner.name}`, point, plane: [axis, side] };
}

const portNames = (item, core) => Object.keys(item.ports ?? core?.COMPONENTS?.[item.use]?.ports ?? {}).join(', ') || 'none';

// Ports are given in the component's own frame; core says where the component ended up
function portOf(robot, item, name, core) {
  const port = (item?.ports ?? core?.COMPONENTS?.[item?.use]?.ports)?.[name.replace(/[+-]$/, '')];
  if (!port?.at || !item.place) return null;
  return item.place.t.map((v, k) => v + dot(item.place.r[k], port.at));
}

// ---- one thing

function alone(robot, thing, core) {
  const mass = thing.items.reduce((sum, i) => sum + i.mass, 0);
  const extent = sub(thing.max, thing.min);
  const numbers = { size: extent, min: thing.min, max: thing.max, centre: thing.point, mass };
  const out = [
    `${thing.name}: ${extent.map(r1).join(' x ')} mm, ${(mass * 1000).toFixed(0)} g`,
    `  reaches from x ${r1(thing.min[0])} to ${r1(thing.max[0])}, y ${r1(thing.min[1])} to ${r1(thing.max[1])}, z ${r1(thing.min[2])} to ${r1(thing.max[2])}`,
  ];
  if (thing.item) {
    const { item } = thing;
    numbers.com = item.com;
    numbers.volume = item.solid?.volume ? item.solid.volume() / 1000 : null;
    out.push(`  centre of mass ${at(item.com)}, ${item.material}${item.process ? `, ${item.process}` : ''}${numbers.volume ? `, ${r1(numbers.volume)} cm3` : ''}, on the link ${robot.links[item.link]?.id}`);
    out.push(...ends(robot, item, core, numbers), ...neighbours(robot, item, numbers));
  }
  if (thing.link) {
    const { link } = thing;
    if (link.type !== 'frame') {
      numbers.axis = link.axis;
      numbers.at = link.at.map((v) => v * 1000);
      out.push(`  ${link.type} about ${at(link.axis)} through ${at(numbers.at)}, furthest point ${r1((link.radius ?? 0) * 1000)} mm from the axis`);
    }
    out.push(`  made of ${thing.items.map((i) => i.id).join(', ')}`);
  }
  return { text: out.join('\n'), numbers };
}

// Where the shaft of a placed component runs and where its ports are, in the robot frame
function ends(robot, item, core, numbers) {
  const out = [], line = item.line;
  if (line) {
    const [from, to] = [line.from, line.to].map((s) => line.p.map((v, k) => v + s * line.dir[k]));
    numbers.shaft = { from, to, dir: line.dir, d: line.d };
    out.push(`  its ${/motor|servo|shaft/.test(item.kind) ? 'shaft' : 'axis'}, ${r1(line.d)} mm, runs from ${at(from)} to ${at(to)}`);
  }
  const ports = Object.keys(item.ports ?? {}).map((name) => [name, portOf(robot, item, name, core)]).filter(([, p]) => p);
  if (ports.length) {
    numbers.ports = Object.fromEntries(ports);
    out.push(`  ports: ${ports.map(([name, p]) => `${name} ${at(p)}`).join(', ')}`);
  }
  return out;
}

// What the item touches and what is near it, on any link
function neighbours(robot, item, numbers) {
  if (!item.solid?.minGap) return [];
  const near = [];
  const own = boxOf(item);
  for (const other of robot.items) {
    if (other === item || other.sticker || boxGap(own, boxOf(other)) > 25) continue;
    const gap = item.solid.minGap(other.solid, 25);
    if (gap < 25) near.push({ id: other.id, gap: r2(gap) });
  }
  near.sort((a, b) => a.gap - b.gap);
  numbers.near = near;
  const touching = near.filter((n) => n.gap <= 0.05).map((n) => n.id), close = near.filter((n) => n.gap > 0.05).slice(0, 8);
  return [
    `  touches ${touching.join(', ') || 'nothing'}`,
    ...(close.length ? [`  close by: ${close.map((n) => `${n.id} (${n.gap} mm)`).join(', ')}`] : []),
  ];
}

const boxGap = (a, b) => size([0, 1, 2].map((k) => Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k])));

// ---- two things

function between(a, b) {
  const apart = sub(b.point, a.point);
  const numbers = { from: a.point, to: b.point, vector: apart, distance: size(apart) };
  const out = [`${a.name} to ${b.name}:`];
  if (a.plane && b.plane && a.plane[0] === b.plane[0]) {
    numbers.gap = b.point[a.plane[0]] - a.point[a.plane[0]];
    out.push(`  ${r2(Math.abs(numbers.gap))} mm along ${'xyz'[a.plane[0]]}`);
  } else if (a.solids && b.solids) {
    solids(a, b, numbers, out);
  } else if (a.solids || b.solids) {
    const [thing, spot] = a.solids ? [a, b] : [b, a];
    toSpot(thing, spot, numbers, out);
  }
  out.push(`  middle to middle ${r1(numbers.distance)} mm: ${apart.map((v, k) => `${'xyz'[k]} ${v >= 0 ? '+' : ''}${r1(v)}`).join(', ')}`);
  for (const thing of [a, b]) {
    if (!thing.spin) continue;
    const other = thing === a ? b : a;
    const d = fromAxis(thing.spin, other.point);
    numbers.fromAxis = d;
    out.push(`  the middle of ${other.name} is ${r1(d)} mm from the axis of ${thing.name}`);
  }
  return { text: out.join('\n'), numbers };
}

function solids(a, b, numbers, out) {
  let gap = FAR, overlap = 0, where = null;
  const snug = []; // pairs that fit into each other at rest, such as an axle in its bearing
  for (const p of a.items) for (const q of b.items) {
    if (p === q || !p.solid || !q.solid) continue;
    const here = p.solid.minGap(q.solid, gap || 0.001);
    if (here < gap || here === 0) where = [p.id, q.id];
    gap = Math.min(gap, here);
    if (here > 0) continue;
    const shared = p.solid.intersect(q.solid).volume() / 1000;
    overlap += shared;
    if (shared < SNUG) snug.push([p.id, q.id]);
  }
  numbers.gap = gap;
  numbers.overlap = overlap;
  const pair = where && a.items.length + b.items.length > 2 ? ` (${where.join(' and ')})` : '';
  const fits = overlap > 0.001 && snug.length && overlap < SNUG * snug.length;
  if (gap > 0) out.push(`  ${r2(gap)} mm of air between them at the nearest place${pair}`);
  else if (fits) out.push(`  they fit into each other: ${snug.map(([p, q]) => `${p} on ${q}`).join(', ')}`);
  else out.push(overlap > 0.001 ? `  they overlap by ${r2(overlap)} cm3${pair}` : `  they touch${pair}`);

  const turning = a.spin ? [a, b] : b.spin ? [b, a] : null;
  if (!turning || turning[1].spin) return;
  const { least, pair: near } = clearance(...turning, new Set(snug.flatMap(([p, q]) => [`${p} ${q}`, `${q} ${p}`])));
  numbers.clearance = least;
  if (!near) return;
  out.push(`  over a whole turn of ${turning[0].name}${snug.length ? ', leaving out what fits together' : ''}: ${least > 0 ? `${r2(least)} mm to spare, at` : 'it hits,'} ${near.join(' and ')}`);
}

function toSpot(thing, spot, numbers, out) {
  if (spot.plane) {
    const k = spot.plane[0];
    const gap = thing.min[k] > spot.point[k] ? thing.min[k] - spot.point[k] : spot.point[k] > thing.max[k] ? spot.point[k] - thing.max[k] : 0;
    numbers.gap = gap;
    out.push(gap ? `  ${r2(gap)} mm along ${'xyz'[k]}` : `  ${spot.name} lies between its ends (${'xyz'[k]} ${r1(thing.min[k])} to ${r1(thing.max[k])})`);
    return;
  }
  const outside = [0, 1, 2].map((k) => Math.max(0, thing.min[k] - spot.point[k], spot.point[k] - thing.max[k]));
  numbers.gap = size(outside);
  out.push(numbers.gap ? `  the point is ${r2(numbers.gap)} mm outside its bounding box` : '  the point is inside its bounding box');
}

const turn = (link) => ({ at: link.at.map((v) => v * 1000), axis: link.axis });

function fromAxis({ at: origin, axis }, point) {
  const d = sub(point, origin);
  const along = dot(d, axis);
  return Math.sqrt(Math.max(0, dot(d, d) - along * along));
}

// The least gap while one of them goes round once, and which two items that is between
function clearance(turning, still, leaveOut) {
  let least = FAR, pair = null;
  for (let i = 0; i < SPIN_STEPS && least > 0; i++) {
    const pose = about(turning.spin, (i * 2 * Math.PI) / SPIN_STEPS);
    for (const item of turning.items) {
      const posed = item.solid?.transform(pose);
      if (!posed) continue;
      for (const other of still.items) {
        if (!other.solid || leaveOut.has(`${item.id} ${other.id}`)) continue;
        const gap = posed.minGap(other.solid, least || 0.001);
        if (gap < least) [least, pair] = [gap, [item.id, other.id]];
      }
      posed.delete?.();
    }
  }
  return { least, pair };
}

// 4 x 4 matrix, column by column, for a turn about an axis that doesn't pass through the origin
function about({ at: o, axis: [x, y, z] }, angle) {
  const c = Math.cos(angle), s = Math.sin(angle), k = 1 - c;
  const m = [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
  const shift = o.map((v, i) => v - dot(m[i], o));
  return [m[0][0], m[1][0], m[2][0], 0, m[0][1], m[1][1], m[2][1], 0, m[0][2], m[1][2], m[2][2], 0, ...shift, 1];
}
