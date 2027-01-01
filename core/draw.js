// Pictures without a graphics card, for agents. They judge their own work by these.
//
//   draw(target, options) → Buffer (PNG)
//     target    a Robot, a Model (what the client reads), or [{ mesh, colour, look, id, name }]
//     view      'iso' | 'front' | 'back' | 'left' | 'right' | 'top' | 'under' | [azimuth, elevation] in
//               degrees: where you stand, 0 = in front of the robot (+X), 90 = on its left (+Y)
//     w, h      size in pixels (900 x 640)
//     explode   0…1: things move apart so that what is inside shows
//     xray      fabricated parts turn to glass; components, wires and bolts stay solid
//     only      ids of items, links or wires: nothing else is drawn
//     labels    ids with leader lines (true for robots, false for lists), or a list of the ids to name
//     mark      ids to outline in magenta, a thin line where something hides them
//     ring      { min, max } in mm: a dashed magenta ring round a place where there is nothing to outline
//     focus     { ids or box, grow, least }: come near: only this place fills the picture, whatever is round it is cut off at
//               the edge. grow: how much room round it (1.35), least: mm that are shown at least (40)
//     overview  with focus: the whole of it small in a corner, from the same side, with what is marked (false)
//     grid      floor, measuring marks and scale bar (true)
//     section   cut open: 'x' | 'y' | 'z' (through the middle), 'y=20', or { axis, at, side: 1 | -1 }.
//               The half towards the viewer goes; `side` picks another half
//     poses     where every link is: an array by link index, or an object or Map by link id, of
//               [x, y, z, qx, qy, qz, qw] in metres (a body's pose, as on the tape), a number (the
//               angle of a spin link in rad) or { pose, angle }. A link without one follows its parent.
//               Belts, cables, ropes, springs and rams go along with both things they run between
//     against   { target, poses }: a second robot in the same picture
//     fit       { min, max } in mm: what to frame. Use the same for all pictures of a film strip
//     title     text at the top left; t: a time in seconds to print next to it
//   A thing may have a picture on it instead of a colour: photo: { w, h, px, uv }. px: red, green, blue, how solid, a byte each; uv: 0…1 from the top left
//   for each corner of its mesh. Where it is less than half solid nothing is drawn
//   sheet(pngs, cols, { captions }) → Buffer     several pictures in one
//   sight(target, options) → what shows from somewhere and how much of it, as numbers (for words instead of pictures)
//   lookColour(look)                '#hex' that stands for a material here
//   piecesByTint(item)              an item of a Robot or a Model, or what fabricate() gives, as [{ look, colour, mesh }]:
//                                   one for each material or colour on it, or null when it is all one. Reads item.tints
//   pngOf(w, h, rgb), pixelsOf(png)  plain PNG in and out
//
// How it works: every triangle goes into a depth buffer at twice the size, together with its item
// number and its normal. Light, contact shadows and lines are worked out from those afterwards.

import zlib from 'node:zlib';
import { boundsOf, bandMesh, tubeMesh, unpackMesh, vector, flatten, fontOf } from './geometry.js';
import { ropesOf, ropePath, coilPath } from './ropes.js';

const { plus, minus, times, dot, cross, unit, length } = vector;
const S = 2;                                  // samples per pixel, each way

// ------------------------------------------------------------------------------------ appearance

const LOOKS = {
  'steel-scale': '#6d727b', 'steel-ground': '#a9b0b8', 'steel-stainless': '#c2c9cf', aluminium: '#cfd4d8',
  titanium: '#b0a390', magnesium: '#b9bbb2', carbon: '#4a4e55', fibreglass: '#bfc98a', uhmw: '#f4f2ea',
  polycarbonate: '#b9dfea', delrin: '#55565b', abs: '#e6dcc4', tpu: '#5d7186', nylon: '#e8e2d0', pla: '#ddd2b8',
  rubber: '#46474c', foam: '#5c5d63', ply: '#d3ac74', vinyl: '#ffffff', brass: '#d1a64c', tungsten: '#868a92',
  copper: '#c9794a',
};
const SHINY = /steel|aluminium|titanium|magnesium|brass|tungsten|copper/;
const PAPER = [242, 243, 241];
const INK = [38, 42, 50];
const AXES = [[196, 52, 40], [34, 128, 62], [38, 84, 190]];

export const lookColour = (look) => LOOKS[look] ?? LOOKS.aluminium;

function rgbOf(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((k) => parseInt(s.slice(k, k + 2), 16));
}

const LINEAR = Float32Array.from({ length: 256 }, (_, k) => (k / 255) ** 2.2);
const SCREEN = Uint8Array.from({ length: 4097 }, (_, k) => Math.round(255 * (k / 4096) ** (1 / 2.2)));
const toScreen = (v) => SCREEN[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096) | 0];

// ------------------------------------------------------------------------------- what is in a scene

// One thing to draw: { mesh, rgb, look, alpha, id, kind, link, name, item }
function sceneOf(target, { only, xray, wires: withWires = true, extra = null } = {}) {
  const wanted = only?.length ? new Set(only.map(String)) : null;
  if (Array.isArray(target)) {
    return target.flatMap((it, k) => (piecesByTint(it) ?? [it]).map((t) => thing({
      mesh: unpackMesh(t.mesh), colour: t.colour, look: t.look ?? it.look, id: it.id ?? it.name ?? null, name: it.name,
      kind: it.kind ?? 'part', itemKind: it.kind ?? 'spring', link: 0, item: k, xray, m: it.m ?? null,
    }))).filter((t) => t.mesh.i.length && (!wanted || wanted.has(String(t.id))));
  }
  const robot = target;
  const links = robot.links ?? [];
  const show = (it) => !wanted || wanted.has(it.id) || wanted.has(links[it.link]?.id);
  const paint = robot.paint ?? robot.design?.paint ?? {};
  const things = [];
  robot.items.forEach((it, k) => {
    if (!show(it) || !it.mesh) return;
    const mesh = meshFrom(it.mesh);
    if (!mesh.i.length) return;
    const look = it.look ?? robot.materials?.[it.material]?.look ?? guessLook(it.material);
    const own = { id: it.id, name: it.name, kind: it.kind, itemKind: it.kind, link: it.link, item: k, xray };
    const pieces = piecesByTint(it);
    const coat = extra?.coats?.[it.id];              // painted or wrapped all over
    if (coat) things.push(thing({ mesh, colour: coat, look: 'abs', ...own }));
    else if (!pieces) things.push(thing({ mesh, colour: paint[it.colour] ?? it.colour, look, ...own }));
    else for (const t of pieces) things.push(thing({ mesh: t.mesh, colour: t.colour, look: t.look ?? look, slides: t.slides, ...own }));
  });
  if (withWires) things.push(...fittings(robot, wanted));
  // what it wears (client/fun/paper.js), in the colour of its paint or bulb. It goes where the item goes that it sits on
  for (const e of extra?.pieces ?? []) if (!wanted || wanted.has(String(e.id)) || show(robot.items[e.item])) things.push(thing({ ...e, kind: 'look', itemKind: 'look', xray }));
  return things;
}

// Reading base64 again for every picture of a strip would be wasteful
const unpacked = new WeakMap();
function meshFrom(mesh) {
  if (typeof mesh.v !== 'string') return mesh;
  if (!unpacked.has(mesh)) unpacked.set(mesh, unpackMesh(mesh));
  return unpacked.get(mesh);
}

// Many things are of several materials at once: copper windings, a steel shaft, a coloured can, a painted plate with
// bare holes and a steel tooth. item.tints says which triangle is what (tints.js). One mesh for each, the largest
// first; null when it is all one.
const tinted = new WeakMap();

export function piecesByTint({ mesh, tints }) {
  if (!mesh || !tints?.length) return null;
  const known = tinted.get(tints);
  if (known) return known;
  const groups = new Map();
  for (const run of tints) {
    const slides = run.moves === 'slide';                  // the rod of a ram goes its own way
    const key = `${run.look}|${run.colour}|${slides}`;
    if (!groups.has(key)) groups.set(key, { look: run.look, colour: run.colour, slides, runs: [], size: 0 });
    const group = groups.get(key);
    group.runs.push(run);
    group.size += run.to - run.from;
  }
  const whole = meshFrom(mesh);
  const out = [...groups.values()].sort((a, b) => b.size - a.size).map((g) => ({ ...g, mesh: cutOut(whole, g) }));
  tinted.set(tints, out);
  return out;
}

function cutOut(whole, { runs, size }) {
  const i = new Uint32Array(size * 3);
  const v = [];
  const at = new Map();
  let n = 0;
  for (const { from, to } of runs) {
    for (let k = from * 3; k < to * 3; k++) {
      const old = whole.i[k];
      if (!at.has(old)) {
        at.set(old, v.length / 3);
        v.push(whole.v[old * 3], whole.v[old * 3 + 1], whole.v[old * 3 + 2]);
      }
      i[n++] = at.get(old);
    }
  }
  return { v: Float32Array.from(v), i };
}

function guessLook(material = '') {
  const rules = [[/^al|alu/, 'aluminium'], [/^ti/, 'titanium'], [/ar\d|mild|1018/, 'steel-scale'], [/uhmw|hdpe/, 'uhmw'],
    [/cfrp|carbon/, 'carbon'], [/g10|gfrp/, 'fibreglass'], [/^pc|polycarb/, 'polycarbonate'], [/tpu/, 'tpu'], [/nylon|pa/, 'nylon'],
    [/rubber/, 'rubber'], [/foam/, 'foam'], [/ply|wood/, 'ply'], [/vinyl/, 'vinyl'], [/brass/, 'brass'], [/steel|s7|4\d\d\d/, 'steel-ground']];
  return rules.find(([r]) => r.test(String(material).toLowerCase()))?.[1] ?? 'aluminium';
}

function thing({ mesh, colour, look = 'aluminium', kind, xray, ...rest }) {
  const rgb = rgbOf(colour) ?? rgbOf(lookColour(look));
  const clear = look === 'polycarbonate' && !rgbOf(colour);
  const glass = (xray && kind === 'part') || clear;
  return { mesh, rgb, look, kind, shiny: SHINY.test(look) && !rgbOf(colour), alpha: glass ? (clear ? 0.08 : 0.12) : 1, ...rest };
}

// ---- wires, joints, belts, bolts and welds

function fittings(robot, wanted) {
  const out = [];
  const links = robot.links ?? [];
  const ids = robot.items.map((it) => it.id);
  const shown = (index) => {
    const it = robot.items[index];
    return !wanted || (it && (wanted.has(it.id) || wanted.has(links[it.link]?.id)));
  };
  const at = (id) => (typeof id === 'number' ? id : ids.indexOf(id));

  for (const w of robot.circuit?.wires ?? robot.wires ?? []) {
    const ends = [w.from?.item, w.to?.item].map((k) => (k === undefined ? undefined : at(k)));
    if (wanted && !wanted.has(w.id) && !(ends.every((k) => k !== undefined) && ends.every(shown))) continue;
    out.push(...wireThings(w, ends));
  }
  const bolts = robot.joints
    ? robot.joints.flatMap((j) => (j.bolts ?? []).map((b) => ({ ...b, size: b.size ?? j.size, item: b.head ?? j.a, to: b.thread ?? j.b })))
    : robot.bolts ?? [];
  for (const b of bolts) {
    if (shown(at(b.item)) || shown(at(b.to))) out.push(...boltThings(b, at(b.item), robot.items[at(b.item)]?.link ?? 0));
  }
  const loops = robot.drives?.filter?.((d) => d.plane && (d.type === 'belt' || d.type === 'chain'))
    .map((d) => ({ ...d.plane, type: d.type, id: d.id, driver: d.driver, driven: d.driven })) ?? robot.loops ?? [];
  for (const l of loops) {
    if (shown(at(l.driver)) && shown(at(l.driven))) out.push(...loopThings(l, robot, [at(l.driver), at(l.driven)]));
  }
  const welds = robot.joints ? robot.joints.filter((j) => j.type === 'weld' && j.path).map((j) => ({ item: j.a, path: j.path })) : robot.welds ?? [];
  for (const weld of welds) {
    const item = at(weld.item);
    if (!shown(item) || !(weld.path?.length > 1)) continue;
    const link = robot.items[item]?.link ?? 0;
    out.push({ mesh: tubeMesh(weld.path, 1.6, { sides: 6 }), rgb: [150, 146, 140], shiny: true, alpha: 1, kind: 'weld', link, item, id: null });
  }
  return out;
}

const PLUGS = {
  xt30: [[236, 190, 40], 10, 8], xt60: [[236, 190, 40], 16, 8], xt90: [[236, 190, 40], 21, 11], xt150: [[236, 190, 40], 24, 14],
  jst: [[240, 238, 230], 7, 5], servo: [[36, 36, 40], 7.6, 2.6], bullet35: [[212, 172, 74], 4.5, 4.5], bullet4: [[212, 172, 74], 5, 5],
  bullet55: [[212, 172, 74], 7, 7], screw: [[168, 174, 180], 7, 5], crimp: [[196, 120, 70], 6, 4],
};

function wireThings(w, ends) {
  const path = w.path ?? [];
  if (path.length < 2) return [];
  const od = w.od ?? 3;
  const common = { alpha: 1, kind: 'wire', link: 0, id: w.id, wire: true, between: ends, shiny: false };
  const many = Math.max(1, Math.min(6, w.conductors ?? 1));
  const colours = w.colours?.length ? w.colours : ['#c8281e', '#1f1f22', '#d8a11c'];
  const out = [];
  if (w.sleeve) {
    const rgb = { braid: [58, 60, 66], spiral: [205, 205, 200], silicone: [176, 78, 40] }[w.sleeve] ?? [58, 60, 66];
    out.push({ ...common, rgb, mesh: tubeMesh(path, od * (many > 1 ? 1.15 : 0.65), { sides: 8 }) });
  } else {
    const frames = sideways(path);
    for (let k = 0; k < many; k++) {
      const off = (k - (many - 1) / 2) * od;
      const line = off ? path.map((p, n) => plus(p, times(frames[n], off))) : path;
      out.push({ ...common, rgb: rgbOf(colours[k % colours.length]) ?? [200, 40, 30], mesh: tubeMesh(line, od / 2, { sides: od < 2 ? 5 : 7 }) });
    }
  }
  (w.ends ?? []).forEach((end, k) => {
    const [tip, next] = k ? [path[path.length - 1], path[path.length - 2]] : [path[0], path[1]];
    const way = unit(minus(next, tip));
    const wide = od * Math.max(1, many * 0.9);
    const base = { ...common, nearEnd: k };
    const side = sideways([tip, next])[0];
    const plug = PLUGS[end?.type];
    if (plug) {
      const [rgb, x, y] = plug;
      const size = end.type.startsWith('bullet') ? [x * many, y] : [x, y];
      out.push({ ...base, rgb, mesh: slab(tip, way, side, Math.max(size[0], wide), Math.max(size[1], od), Math.max(8, x)) });
    } else {
      // solder: a bright cone on each pad
      for (let c = 0; c < many; c++) {
        const p = plus(tip, times(side, (c - (many - 1) / 2) * od));
        out.push({ ...base, rgb: [206, 210, 214], shiny: true, mesh: cone(p, way, od * 0.85, od * 0.45, od * 1.1) });
      }
    }
    if (end?.strain) out.push({ ...base, rgb: [30, 30, 34], mesh: slab(plus(tip, times(way, od * 0.9)), way, side, wide + 0.8, od + 0.8, od * 4) });
  });
  for (const t of Array.isArray(w.ties) ? w.ties : []) {
    if (!Array.isArray(t)) continue;
    const near = path.reduce((b, p, k) => (length(minus(p, t)) < length(minus(path[b], t)) ? k : b), 0);
    const way = unit(minus(path[Math.min(near + 1, path.length - 1)], path[Math.max(near - 1, 0)]));
    const side = sideways([path[near], plus(path[near], way)])[0];
    const band = slab(minus(path[near], times(way, 1.3)), way, side, od * many + 1.6, od + 1.6, 2.6);
    out.push({ ...common, nearEnd: near / path.length, rgb: [235, 235, 230], mesh: band });
  }
  return out;
}

// A direction square to the path at every point, lying as flat as it can
function sideways(path) {
  let last = null;
  return path.map((p, k) => {
    const way = unit(minus(path[Math.min(k + 1, path.length - 1)], path[Math.max(k - 1, 0)]));
    let s = cross(way, [0, 0, 1]);
    if (length(s) < 0.2) s = last ? minus(last, times(way, dot(last, way))) : cross(way, [0, 1, 0]);
    s = unit(s);
    if (last && dot(s, last) < 0) s = times(s, -1);
    last = s;
    return s;
  });
}

function slab(at, way, side, wide, tall, long) {
  const up = cross(way, side);
  const v = [];
  for (const l of [0, long]) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.push(...plus(at, plus(times(way, l), plus(times(side, (a * wide) / 2), times(up, (b * tall) / 2)))));
    }
  }
  const i = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}

function cone(at, way, r1, r2, long, sides = 8) {
  const x = unit(Math.abs(way[2]) < 0.9 ? cross(way, [0, 0, 1]) : cross(way, [1, 0, 0]));
  const y = cross(way, x);
  const v = [];
  const i = [];
  for (const [l, r] of [[0, r1], [long, r2]]) {
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * 2 * Math.PI;
      v.push(...plus(at, plus(times(way, l), plus(times(x, r * Math.cos(a)), times(y, r * Math.sin(a))))));
    }
  }
  for (let k = 0; k < sides; k++) {
    const n = (k + 1) % sides;
    i.push(k, n, sides + n, k, sides + n, sides + k);
    if (k > 0 && k < sides - 1) i.push(0, k + 1, k, sides, sides + k, sides + k + 1);
  }
  return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}

// Cap screw: head with a hex socket, and the shank behind it. `at` is under the head, dir goes in.
function boltThings(b, item, link) {
  const d = Number(/(\d+(\.\d+)?)/.exec(b.size ?? 'M4')?.[1] ?? 4);
  const way = unit(b.dir ?? [0, 0, -1]);
  const base = { alpha: 1, kind: 'bolt', link, item, id: null, look: 'steel-ground', shiny: true, bolt: { way, length: b.length ?? 10 } };
  const out = [
    { ...base, rgb: [92, 96, 104], mesh: cone(b.at, times(way, -1), d * 0.8, d * 0.75, d * 0.95, 14) },
    { ...base, rgb: [26, 27, 30], mesh: cone(plus(b.at, times(way, -d * 0.955)), times(way, -1), d * 0.42, d * 0.42, 0.05, 6) },
    { ...base, rgb: [150, 154, 160], mesh: cone(b.at, way, d / 2, d / 2, b.length ?? 10, 10) },
  ];
  if (b.nut) out.push({ ...base, rgb: [150, 154, 160], mesh: cone(plus(b.at, times(way, (b.length ?? 10) - d * 0.9)), way, d * 0.88, d * 0.88, d * 0.8, 6) });
  return out;
}

function loopThings(l, robot, wheels) {
  if (!(l.path?.length > 2)) return [];
  const spin = robot.links[robot.items[wheels[1]]?.link];
  let axis = spin?.axis;
  if (!axis) {
    const c = times(l.path.reduce((n, p) => plus(n, p), [0, 0, 0]), 1 / l.path.length);
    axis = unit(cross(minus(l.path[0], c), minus(l.path[Math.floor(l.path.length / 4)], c)));
  }
  const chain = l.type === 'chain';
  const total = l.path.reduce((n, p, k) => n + length(minus(p, l.path[(k + 1) % l.path.length])), 0);
  const pitch = chain ? 6.35 : Math.max(3, Math.min(8, total / 60));
  const mesh = bandMesh(l.path, axis, l.width ?? 10, chain ? 4.5 : 1.6, { pitch });
  const rgb = chain ? [128, 130, 134] : [44, 45, 50];
  const middles = wheels.map((k) => middleOf(robot.items[k]));
  const radii = middles.map((c) => Math.min(...l.path.map((p) => length(minus(p, c)))));
  return [{ mesh, rgb, shiny: chain, alpha: 1, kind: 'loop', link: 0, item: wheels[0], id: l.id ?? l.drive ?? null, between: wheels, axis, radii }];
}

// ------------------------------------------------------------------------- meshes ready for drawing

// Corner normals (smooth over gentle edges, sharp over real ones) and the list of sharp edges
const prepared = new WeakMap();

function prepare(mesh) {
  if (prepared.has(mesh.i)) return prepared.get(mesh.i);
  const { v, i } = mesh;
  const tris = i.length / 3;
  const weld = weldFast(v);
  const face = new Float32Array(tris * 3);
  for (let t = 0; t < tris; t++) {
    const a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    face[t * 3] = uy * wz - uz * wy;
    face[t * 3 + 1] = uz * wx - ux * wz;
    face[t * 3 + 2] = ux * wy - uy * wx;
  }
  const size = Float32Array.from({ length: tris }, (_, t) => Math.hypot(face[t * 3], face[t * 3 + 1], face[t * 3 + 2]) || 1e-12);
  // triangles round every corner, as chained lists
  const head = new Int32Array(v.length / 3).fill(-1);
  const chain = new Int32Array(i.length);
  for (let k = 0; k < i.length; k++) { const p = weld[i[k]]; chain[k] = head[p]; head[p] = k; }
  const normals = new Float32Array(i.length * 3);
  const flat = new Uint8Array(tris);
  for (let t = 0; t < tris; t++) {
    const nx = face[t * 3] / size[t], ny = face[t * 3 + 1] / size[t], nz = face[t * 3 + 2] / size[t];
    let bent = false;
    for (let c = 0; c < 3; c++) {
      let x = 0, y = 0, z = 0;
      for (let k = head[weld[i[t * 3 + c]]]; k >= 0; k = chain[k]) {
        const o = (k / 3) | 0;
        const turn = (face[o * 3] * nx + face[o * 3 + 1] * ny + face[o * 3 + 2] * nz) / size[o];
        if (turn < 0.8) continue;
        // the square of the area: flat faces stay flat next to a rounded edge
        x += face[o * 3] * size[o];
        y += face[o * 3 + 1] * size[o];
        z += face[o * 3 + 2] * size[o];
      }
      const l = Math.hypot(x, y, z) || 1;
      const at = (t * 3 + c) * 3;
      normals[at] = x / l;
      normals[at + 1] = y / l;
      normals[at + 2] = z / l;
      if (Math.abs(x / l - nx) + Math.abs(y / l - ny) + Math.abs(z / l - nz) > 0.002) bent = true;
    }
    if (!bent) flat[t] = 1;
  }
  const out = { normals, flat, face, size, weld, head, chain, edges: null };
  prepared.set(mesh.i, out);
  return out;
}

function weldFast(v) {
  const n = v.length / 3;
  const bits = Math.max(4, Math.ceil(Math.log2(n * 2 + 2)));
  const table = new Int32Array(1 << bits).fill(-1);
  const mask = table.length - 1;
  const out = new Uint32Array(n);
  for (let k = 0; k < n; k++) {
    const x = Math.round(v[k * 3] * 1000), y = Math.round(v[k * 3 + 1] * 1000), z = Math.round(v[k * 3 + 2] * 1000);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & mask;
    for (;;) {
      const o = table[h];
      if (o < 0) { table[h] = k; out[k] = k; break; }
      if (Math.round(v[o * 3] * 1000) === x && Math.round(v[o * 3 + 1] * 1000) === y && Math.round(v[o * 3 + 2] * 1000) === z) { out[k] = o; break; }
      h = (h + 1) & mask;
    }
  }
  return out;
}

// Every edge once, with the triangles on both sides (-1 for none)
function edgesOf(mesh) {
  const p = prepare(mesh);
  if (p.edges) return p.edges;
  const { i } = mesh;
  const n = mesh.v.length / 3;
  const seen = new Map();
  const list = [];
  for (let k = 0; k < i.length; k++) {
    const t = (k / 3) | 0;
    const a = p.weld[i[k]];
    const b = p.weld[i[t * 3 + ((k + 1) % 3)]];
    if (a === b) continue;
    const key = a < b ? a * n + b : b * n + a;
    const at = seen.get(key);
    if (at === undefined) { seen.set(key, list.length); list.push([a, b, t, -1]); } else if (list[at][3] < 0) list[at][3] = t;
  }
  const { face, size } = p;
  p.edges = list.map(([a, b, s, o]) => {
    const turn = o < 0 ? -1 : (face[s * 3] * face[o * 3] + face[s * 3 + 1] * face[o * 3 + 1] + face[s * 3 + 2] * face[o * 3 + 2]) / size[s] / size[o];
    return { a, b, s, o, sharp: turn < 0.86 };
  });
  return p.edges;
}

// --------------------------------------------------------------------------------------- the camera

const VIEWS = { front: [0, 0], left: [90, 0], back: [180, 0], right: [-90, 0], top: [-90, 90], under: [-90, -90], iso: [-52, 28] };
const SAID = {
  front: 'front, looking at it from +X', back: 'back, from -X', left: 'left side, from +Y', right: 'right side, from -Y',
  top: 'from above, front to the right', under: 'from below, front to the right', iso: 'from the front right, above',
};

function cameraOf(view = 'iso') {
  const given = Array.isArray(view) ? view.map(Number) : VIEWS[view];
  if (!given || given.length !== 2 || !given.every(Number.isFinite)) {
    throw new Error(`there is no view ${JSON.stringify(view)}. Use ${Object.keys(VIEWS).join(', ')} or [azimuth, elevation] in degrees`);
  }
  const [az, el] = [given[0], Math.max(-90, Math.min(90, given[1]))].map((d) => (d * Math.PI) / 180);
  const clean = (p) => p.map((n) => (Math.abs(n) < 1e-9 ? 0 : n));
  const right = clean([-Math.sin(az), Math.cos(az), 0]);
  const back = clean([Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)]);
  const up = clean(cross(back, right));
  const square = [right, up, back].every((a) => a.filter((n) => Math.abs(n) > 1e-6).length === 1);
  const name = Array.isArray(view) ? `from ${Math.round(given[0])}° round, ${Math.abs(Math.round(given[1]))}° ${given[1] < 0 ? 'below' : 'above'}` : SAID[view];
  return { right, up, back, square, name };
}

// ---------------------------------------------------------------------------------------- posing

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];      // 3x3 by rows, then the move

const through = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[9], m[3] * p[0] + m[4] * p[1] + m[5] * p[2] + m[10],
  m[6] * p[0] + m[7] * p[1] + m[8] * p[2] + m[11],
];

function chainOf(a, b) {
  const out = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  }
  return [...out.slice(0, 9), ...through(a, b.slice(9))];
}

function fromPose([x, y, z, qx, qy, qz, qw]) {
  const l = Math.hypot(qx, qy, qz, qw) || 1;
  const [a, b, c, w] = [qx / l, qy / l, qz / l, qw / l];
  return [
    1 - 2 * (b * b + c * c), 2 * (a * b - c * w), 2 * (a * c + b * w), 2 * (a * b + c * w), 1 - 2 * (a * a + c * c), 2 * (b * c - a * w),
    2 * (a * c - b * w), 2 * (b * c + a * w), 1 - 2 * (a * a + b * b), x * 1000, y * 1000, z * 1000,
  ];
}

function turnAbout(at, axis, angle) {
  const [x, y, z] = unit(axis);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const t = 1 - c;
  const m = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0, 0, 0];
  const moved = through(m, at);
  return [...m.slice(0, 9), at[0] - moved[0], at[1] - moved[1], at[2] - moved[2]];
}

// One matrix per link, from whatever `poses` holds
function linkMatrices(target, poses) {
  const links = Array.isArray(target) ? [] : target.links ?? [];
  if (!poses) return links.map(() => null);
  const inMetres = !!target.joints;                     // a Robot keeps `at` in metres, a Model in mm
  const given = (l, k) => {
    if (poses instanceof Map) return poses.get(l.id) ?? poses.get(k);
    return poses[k] ?? poses[l.id];
  };
  const out = [];
  links.forEach((l, k) => {
    const g = given(l, k);
    const parent = l.parent >= 0 && l.parent !== k ? out[l.parent] ?? IDENTITY : IDENTITY;
    const pose = Array.isArray(g) || ArrayBuffer.isView(g) ? g : g?.pose;
    const angle = typeof g === 'number' ? g : g?.angle;
    let m = parent;
    if (pose?.length === 7) m = fromPose(pose);
    else if (pose?.length === 12) m = [...pose];
    if (Number.isFinite(angle)) m = chainOf(m, turnAbout(times(l.at, inMetres ? 1000 : 1), l.axis, angle));
    out.push(m);
  });
  return out;
}

// ------------------------------------------------------------------------------------- exploding

// Everything moves away from the middle; what still overlaps is pushed on along its shortest way out.
function explode(things, amount) {
  const boxes = new Map();
  for (const t of things) {
    if (t.item === undefined || t.wire || t.kind === 'bolt' || t.kind === 'loop' || t.kind === 'weld') continue;
    const { min, max } = boundsOf(t.mesh);
    const mid = times(plus(min, max), 0.5);
    boxes.set(t.item, { mid, half: times(minus(max, min), 0.5), shift: [0, 0, 0] });
  }
  const list = [...boxes.values()];
  if (!list.length) return () => [0, 0, 0];
  const heavy = list.reduce((n, b) => n + b.half[0] * b.half[1] * b.half[2] + 1, 0);
  const centre = times(list.reduce((n, b) => plus(n, times(b.mid, b.half[0] * b.half[1] * b.half[2] + 1)), [0, 0, 0]), 1 / heavy);
  // robots are flat: things need to be lifted further apart than they are moved sideways
  list.forEach((b) => { b.shift = minus(b.mid, centre).map((n, j) => n * amount * [0.6, 0.7, 1.9][j]); });
  const gap = 10 * amount;
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const [p, q] = [list[a], list[b]];
        const d = [0, 1, 2].map((j) => q.mid[j] + q.shift[j] - p.mid[j] - p.shift[j]);
        const over = d.map((n, j) => p.half[j] + q.half[j] + gap - Math.abs(n));
        if (over.some((n) => n <= 0)) continue;
        // prefer the direction in which they already lie apart
        const cost = over.map((n, j) => n / (0.15 + Math.abs(q.mid[j] - p.mid[j]) / (p.half[j] + q.half[j] + 1)));
        const j = cost.indexOf(Math.min(...cost));
        const step = (over[j] / 2) * (d[j] < 0 ? -1 : 1) * amount;
        p.shift[j] -= step;
        q.shift[j] += step;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return (item) => boxes.get(item)?.shift ?? [0, 0, 0];
}

function moveApart(things, amount) {
  const shiftOf = explode(things, amount);
  const nearest = (p) => {
    let best = null;
    for (const t of things) {
      if (t.wire || t.kind === 'bolt' || t.item === undefined) continue;
      t.box ??= boundsOf(t.mesh);
      const d = Math.hypot(...p.map((n, j) => Math.max(t.box.min[j] - n, 0, n - t.box.max[j])));
      if (!best || d < best.d) best = { d, item: t.item };
    }
    return best ? shiftOf(best.item) : [0, 0, 0];
  };
  return things.map((t) => {
    if (t.between) {
      const { v } = t.mesh;
      const first = [v[0], v[1], v[2]];
      const last = [v[v.length - 3], v[v.length - 2], v[v.length - 1]];
      const [a, b] = t.between.map((k, n) => (k === undefined || k < 0 ? nearest(n ? last : first) : shiftOf(k)));
      if (t.kind === 'loop') return { ...t, shift: times(plus(a, b), 0.5) };
      const out = new Float32Array(v.length);
      for (let k = 0; k < v.length; k += 3) {
        const p = [v[k], v[k + 1], v[k + 2]];
        const f = t.nearEnd ?? k / v.length;             // plugs and joints stay with their own end
        const s = f * f * (3 - 2 * f);
        for (let j = 0; j < 3; j++) out[k + j] = p[j] + a[j] * (1 - s) + b[j] * s;
      }
      return { ...t, mesh: { v: out, i: t.mesh.i } };
    }
    const shift = shiftOf(t.item);
    if (t.kind === 'bolt') return { ...t, shift: plus(shift, times(t.bolt.way, -(t.bolt.length * 1.25 + 4) * amount)) };
    return { ...t, shift };
  });
}

// --------------------------------------------------------------------------------- the depth buffer

const store = { size: 0 };

/** Lets go of the buffers: 25 to 90 MB that nobody needs until the next picture. → whether there was anything */
export function putAwayPaper() {
  if (!store.size) return false;
  Object.assign(store, { size: 0, z: null, id: null, n: null, glass: null, ink: null });
  return true;
}

function buffers(W, H, glass, photos) {
  const n = W * H;
  if (store.size < n) {
    Object.assign(store, { size: n, z: new Float32Array(n), id: new Uint16Array(n), n: new Int8Array(n * 3), glass: null, ink: null });
  }
  if (photos) store.ink ??= new Uint32Array(store.size);                    // the colour of a sample that lies on a picture
  store.z.fill(-Infinity, 0, n);
  store.id.fill(0, 0, n);
  if (glass) {
    if (!store.glass || store.glass.w.length < n) {
      store.glass = { r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), w: new Float32Array(n), t: new Float32Array(n) };
    }
    for (const k of ['r', 'g', 'b', 'w']) store.glass[k].fill(0, 0, n);
    store.glass.t.fill(1, 0, n);
  }
  return store;
}

// Puts one thing into the buffers. mode: 'solid', 'glass' or 'cut' (solid with a plane through it)
function raster(buf, W, H, t, id, cam, mode, plane) {
  const { mesh } = t;
  const { v, i } = mesh;
  const p = prepare(mesh);
  const n = v.length / 3;
  const m = t.m ?? IDENTITY;
  const shift = t.shift ?? [0, 0, 0];
  const sx = new Float32Array(n), sy = new Float32Array(n), sz = new Float32Array(n);
  const cut = plane ? new Float32Array(n) : null;
  const { right, up, back, scale, cx, cy } = cam;
  for (let k = 0; k < n; k++) {
    const x0 = v[k * 3], y0 = v[k * 3 + 1], z0 = v[k * 3 + 2];
    const x = m[0] * x0 + m[1] * y0 + m[2] * z0 + m[9] + shift[0];
    const y = m[3] * x0 + m[4] * y0 + m[5] * z0 + m[10] + shift[1];
    const z = m[6] * x0 + m[7] * y0 + m[8] * z0 + m[11] + shift[2];
    sx[k] = (x * right[0] + y * right[1] + z * right[2]) * scale + cx;
    sy[k] = cy - (x * up[0] + y * up[1] + z * up[2]) * scale;
    sz[k] = x * back[0] + y * back[1] + z * back[2];
    if (cut) cut[k] = x * plane.n[0] + y * plane.n[1] + z * plane.n[2] - plane.at;
  }
  // normals go straight to view space
  const r = [right, up, back].map((a) => [
    a[0] * m[0] + a[1] * m[3] + a[2] * m[6], a[0] * m[1] + a[1] * m[4] + a[2] * m[7], a[0] * m[2] + a[1] * m[5] + a[2] * m[8],
  ]);
  const N = new Float32Array(9);
  const tone = mode === 'glass' ? t.linear : null;
  const { photo } = t;
  // Which dot of its picture lies there, or null where the picture is see-through
  const dotAt = (a, b, c, wb, wc) => {
    const { w: pw, h: ph, px, uv } = photo, wa = 1 - wb - wc, x = (uv[a * 2] * wa + uv[b * 2] * wb + uv[c * 2] * wc) * pw, y = (uv[a * 2 + 1] * wa + uv[b * 2 + 1] * wb + uv[c * 2 + 1] * wc) * ph;
    const at = (Math.max(0, Math.min(ph - 1, y | 0)) * pw + Math.max(0, Math.min(pw - 1, x | 0))) * 4;
    return px[at + 3] < 128 ? null : px[at] | (px[at + 1] << 8) | (px[at + 2] << 16);
  };
  const { z: zs, id: ids, n: ns, glass } = buf;
  for (let q = 0; q < i.length; q += 3) {
    const a = i[q], b = i[q + 1], c = i[q + 2];
    const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], qx = sx[c], qy = sy[c];
    // y grows downwards on screen, so faces turned to us come out negative
    const area = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
    if (area === 0 || (area > 0 && mode === 'solid')) continue;
    const behind = area > 0;
    const top = Math.max(0, Math.ceil(Math.min(ay, by, qy) - 0.5));
    const low = Math.min(H - 1, Math.floor(Math.max(ay, by, qy) - 0.5));
    if (top > low) continue;
    const tri = q / 3;
    for (let k = 0; k < 3; k++) {
      const o = (q + k) * 3;
      const nx = p.normals[o], ny = p.normals[o + 1], nz = p.normals[o + 2];
      for (let j = 0; j < 3; j++) N[k * 3 + j] = r[j][0] * nx + r[j][1] * ny + r[j][2] * nz;
    }
    const isFlat = p.flat[tri];
    const inv = 1 / area;
    // weights of b and c as straight lines in x and y
    const wbx = (qy - ay) * inv, wby = -(qx - ax) * inv;
    const wcx = -(by - ay) * inv, wcy = (bx - ax) * inv;
    const za = sz[a], dzb = sz[b] - za, dzc = sz[c] - za;
    const zx = wbx * dzb + wcx * dzc;
    const fx = N[0] * 127, fy = N[1] * 127, fz = N[2] * 127;
    for (let y = top; y <= low; y++) {
      const py = y + 0.5;
      // the stretch of this row inside the triangle
      let x0 = 0;
      let x1 = W - 1;
      const cb = wby * (py - ay) - wbx * ax;           // weight of b at x = 0
      const cc = wcy * (py - ay) - wcx * ax;
      const ca = 1 - cb - cc;
      const wax = -wbx - wcx;
      if (wbx > 0) x0 = Math.max(x0, -cb / wbx); else if (wbx < 0) x1 = Math.min(x1, -cb / wbx); else if (cb < 0) continue;
      if (wcx > 0) x0 = Math.max(x0, -cc / wcx); else if (wcx < 0) x1 = Math.min(x1, -cc / wcx); else if (cc < 0) continue;
      if (wax > 0) x0 = Math.max(x0, -ca / wax); else if (wax < 0) x1 = Math.min(x1, -ca / wax); else if (ca < 0) continue;
      const from = Math.max(0, Math.ceil(x0 - 0.5));
      const to = Math.min(W - 1, Math.floor(x1 - 0.5));
      if (from > to) continue;
      const row = y * W;
      let z = za + (wbx * (from + 0.5) + cb) * dzb + (wcx * (from + 0.5) + cc) * dzc;
      if (mode === 'solid') {
        for (let x = from, o = row + from; x <= to; x++, o++, z += zx) {
          if (z <= zs[o]) continue;
          if (photo) { const dot = dotAt(a, b, c, wbx * (x + 0.5) + cb, wcx * (x + 0.5) + cc); if (dot === null) continue; buf.ink[o] = dot; }
          zs[o] = z;
          ids[o] = id;
          const w = o * 3;
          if (isFlat) { ns[w] = fx; ns[w + 1] = fy; ns[w + 2] = fz; continue; }
          const wb = wbx * (x + 0.5) + cb;
          const wc = wcx * (x + 0.5) + cc;
          const wa = 1 - wb - wc;
          ns[w] = (N[0] * wa + N[3] * wb + N[6] * wc) * 127;
          ns[w + 1] = (N[1] * wa + N[4] * wb + N[7] * wc) * 127;
          ns[w + 2] = (N[2] * wa + N[5] * wb + N[8] * wc) * 127;
        }
      } else if (mode === 'glass') {
        for (let x = from, o = row + from; x <= to; x++, o++, z += zx) {
          if (z <= zs[o]) continue;
          const wb = wbx * (x + 0.5) + cb;
          const wc = wcx * (x + 0.5) + cc;
          if (cut && cut[a] * (1 - wb - wc) + cut[b] * wb + cut[c] * wc > 0) continue;
          const nz = Math.abs(N[2] * (1 - wb - wc) + N[5] * wb + N[8] * wc);
          // clearer face on, denser at a glancing angle, as real sheet is
          const alpha = t.alpha + (1 - t.alpha) * (t.rim ?? 0.55) * (1 - nz) ** 2;
          const light = 0.62 + 0.5 * nz;
          glass.r[o] += tone[0] * light * alpha;
          glass.g[o] += tone[1] * light * alpha;
          glass.b[o] += tone[2] * light * alpha;
          glass.w[o] += alpha;
          glass.t[o] *= 1 - alpha;
        }
      } else {
        for (let x = from, o = row + from; x <= to; x++, o++, z += zx) {
          if (z <= zs[o]) continue;
          const wb = wbx * (x + 0.5) + cb;
          const wc = wcx * (x + 0.5) + cc;
          const wa = 1 - wb - wc;
          if (cut[a] * wa + cut[b] * wb + cut[c] * wc > 0) continue;
          if (photo) { const dot = dotAt(a, b, c, wb, wc); if (dot === null) continue; buf.ink[o] = dot; }
          zs[o] = z;
          const w = o * 3;
          // Looking at the inside of a face means looking through the cut: paint the cut itself
          if (behind) { ids[o] = id | 0x8000; ns[w] = 0; ns[w + 1] = 0; ns[w + 2] = 127; continue; }
          ids[o] = id;
          ns[w] = (N[0] * wa + N[3] * wb + N[6] * wc) * 127;
          ns[w + 1] = (N[1] * wa + N[4] * wb + N[7] * wc) * 127;
          ns[w + 2] = (N[2] * wa + N[5] * wb + N[8] * wc) * 127;
        }
      }
    }
  }
  return { sx, sy, sz, cut };
}

// ------------------------------------------------------------------------------------------- light

const KEY = unit([-0.45, 0.72, 0.62]);
const HALF = unit(plus(KEY, [0, 0, 1]));

// How much of the light is blocked by things close by, one value per pixel
function shade(buf, w, h, W, scale) {
  const out = new Float32Array(w * h).fill(1);
  const { z, id } = buf;
  const spots = [];
  for (const [r, n, off] of [[5, 6, 0], [13, 8, 0.4]]) {
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * 2 * Math.PI;
      spots.push([Math.round(Math.cos(a) * r) * S, Math.round(Math.sin(a) * r) * S, r / scale]);
    }
  }
  const H = h * S;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * S * W + x * S;
      if (!id[o]) continue;
      const here = z[o];
      const nx = buf.n[o * 3], ny = buf.n[o * 3 + 1], nz = Math.max(20, buf.n[o * 3 + 2]);
      let blocked = 0;
      for (const [dx, dy, reach] of spots) {
        const px = x * S + dx, py = y * S + dy;
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const there = z[py * W + px];
        if (there === -Infinity) continue;
        // height of the neighbour above this surface's own plane
        const rise = there - here + ((nx * dx - ny * dy) / nz) / scale / S;
        if (rise > reach * 0.12) blocked += Math.min(1, rise / reach) * (rise < reach * 5 ? 1 : (reach * 5) / rise);
      }
      out[y * w + x] = 1 - 0.55 * Math.min(1, blocked / spots.length * 1.5);
    }
  }
  return smoothed(out, id, w, h, W);
}

// The few samples above leave steps. Averages them, within one and the same thing only.
function smoothed(lit, id, w, h, W) {
  const pass = (from, dx, dy) => {
    const to = new Float32Array(from.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const own = id[y * S * W + x * S];
        const o = y * w + x;
        if (!own) { to[o] = 1; continue; }
        let sum = from[o];
        let n = 1;
        for (let k = -2; k <= 2; k++) {
          const px = x + k * dx, py = y + k * dy;
          if (!k || px < 0 || py < 0 || px >= w || py >= h || id[py * S * W + px * S] !== own) continue;
          sum += from[py * w + px];
          n++;
        }
        to[o] = sum / n;
      }
    }
    return to;
  };
  return pass(pass(lit, 1, 0), 0, 1);
}

// Soft shadow on the floor: which places have something close above them
function floorShadow(things, floor, min, max) {
  const n = 160;
  const pad = 60;
  const x0 = min[0] - pad, y0 = min[1] - pad;
  const step = Math.max(max[0] - min[0], max[1] - min[1], 1) / (n - 2) + (2 * pad) / n;
  // The lowest thing above every place, solid and see-through apart. How dark that makes it is worked out once, at the end.
  const solid = new Float64Array(n * n).fill(Infinity), clear = new Float64Array(n * n).fill(Infinity);
  for (const t of things) lowestOf(t, t.alpha < 1 ? clear : solid, x0, y0, step, n);
  let map = new Float32Array(n * n);
  const dark = (z) => (z === Infinity ? 0 : Math.exp(-Math.max(0, z - floor) / 90));
  for (let k = 0; k < map.length; k++) map[k] = Math.max(dark(solid[k]), dark(clear[k]) * 0.5);
  for (let round = 0; round < 3; round++) map = blur(blur(map, n, 1), n, n);
  return (x, y) => {
    const a = (x - x0) / step;
    const b = (y - y0) / step;
    const [i, j] = [Math.floor(a), Math.floor(b)];
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0;
    const [f, g] = [a - i, b - j];
    const o = j * n + i;
    return (map[o] * (1 - f) + map[o + 1] * f) * (1 - g) + (map[o + n] * (1 - f) + map[o + n + 1] * f) * g;
  };
}

function lowestOf({ mesh: { v, i }, m, shift }, low, x0, y0, step, n) {
  const t = m ?? IDENTITY, [sx, sy, sz] = shift ?? [0, 0, 0];
  const at = new Float64Array(9);
  const skip = i.length > 24000 ? 6 : 3;
  for (let q = 0; q < i.length; q += skip) {
    for (let k = 0; k < 3; k++) {
      const o = i[q + k] * 3, x = v[o], y = v[o + 1], z = v[o + 2];
      at[k * 3] = t[0] * x + t[1] * y + t[2] * z + t[9] + sx;
      at[k * 3 + 1] = t[3] * x + t[4] * y + t[5] * z + t[10] + sy;
      at[k * 3 + 2] = t[6] * x + t[7] * y + t[8] * z + t[11] + sz;
    }
    const ax = at[0], ay = at[1], az = at[2], bx = at[3], by = at[4], cx = at[6], cy = at[7];
    const bz = at[5], cz = at[8];
    const wide = Math.max(Math.abs(bx - ax), Math.abs(by - ay), Math.abs(cx - ax), Math.abs(cy - ay), Math.abs(cx - bx), Math.abs(cy - by));
    const k = Math.min(60, Math.max(1, Math.ceil(wide / step)));
    for (let g = 0; g <= k; g++) {
      const f = g / k;
      for (let h = 0; h <= k - g; h++) {
        const e = h / k;
        const a = Math.round((ax + f * (bx - ax) + e * (cx - ax) - x0) / step), b = Math.round((ay + f * (by - ay) + e * (cy - ay) - y0) / step);
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const z = az + f * (bz - az) + e * (cz - az), o = b * n + a;
        if (z < low[o]) low[o] = z;
      }
    }
  }
}

function blur(map, n, stride) {
  const out = new Float32Array(map.length);
  const other = stride === 1 ? n : 1;
  const r = 3;
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) if (b + k >= 0 && b + k < n) sum += map[a * other + (b + k) * stride];
      out[a * other + b * stride] = sum / (2 * r + 1);
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------ drawing

export function draw(target, options = {}) {
  const { view = 'iso', w = 900, h = 640, explode: apart = 0, xray = false, only, grid = true, poses, against, title, t, mark, focus, ring } = options;
  const labels = options.labels ?? !Array.isArray(target);
  const camera = cameraOf(view);
  let things = collect(target, { only, xray, poses, apart, extra: options.extra });
  if (against) things.push(...collect(against.target ?? against, { xray, poses: against.poses, apart: 0 }).map((o) => ({ ...o, other: true })));
  const image = { w, h, px: new Uint8Array(w * h * 3) };
  if (!things.length) return emptyPicture(image, only);

  const box = options.fit ?? (focus && focusBox(things, focus)) ?? sceneBox(things);
  const plane = sectionPlane(options.section, box, camera);
  const names = !labels ? [] : Array.isArray(labels) ? namesOf(target, things, { only: labels }).filter((n) => labels.includes(n.id)) : namesOf(target, things, options);
  const cam = frame(camera, box, w, h, names, { grid, labels });
  things = things.slice(0, 32000);
  things.forEach((o) => { o.linear = o.rgb.map((c) => LINEAR[c]); });

  const [W, H] = [w * S, h * S];
  const glassy = things.some((o) => o.alpha < 1);
  const buf = buffers(W, H, glassy, things.some((o) => o.photo));
  const big = { ...cam, scale: cam.scale * S, cx: cam.cx * S, cy: cam.cy * S };
  things.forEach((o, k) => { if (o.alpha >= 1) raster(buf, W, H, o, k + 1, big, plane ? 'cut' : 'solid', plane); });
  if (plane) fillCut(buf, W, H, big, plane);
  const seen = glassy ? things.map((o, k) => (o.alpha < 1 ? [k, raster(buf, W, H, o, k + 1, big, 'glass', plane)] : null)).filter(Boolean) : [];

  const floor = floorOf(things, box, cam, grid && !apart && !(focus && !cam.square));
  resolve(image, buf, things, cam, floor, glassy, !!plane);
  for (const [k, spots] of seen) glassEdges(image, buf, W, things[k], spots, plane);
  const marks = mark?.length ? markMask(things, new Set(mark.map(String)), cam, w, h) : null;
  if (marks) outline(image, buf, W, things, marks);
  if (ring) dashedRing(image, cam, ring);
  if (names.length) writeNames(image, buf, W, things, names, cam, seen, marks?.spots);
  furnish(image, target, things, cam, box, { grid, title, t, camera, plane, apart, xray, only, posed: !!poses, near: !!focus, corner: !!options.overview });
  if (options.overview && focus) paste(image, pixelsOf(draw(target, { view, w: 250, h: 180, labels: false, grid: false, poses, against, mark, ring, xray, title: 'whole' })));
  const png = pngOf(w, h, image.px);
  pixels.set(png, image);
  return png;
}

// A small picture in the lower right corner, with a frame round it
function paste(image, small) {
  const left = image.w - small.w - 10, top = image.h - small.h - 10, edge = [150, 154, 160];
  for (let y = 0; y < small.h; y++) image.px.set(small.px.subarray(y * small.w * 3, (y + 1) * small.w * 3), ((top + y) * image.w + left) * 3);
  const right = left + small.w, bottom = top + small.h;
  for (const [a, b] of [[[left, top], [right, top]], [[right, top], [right, bottom]], [[right, bottom], [left, bottom]], [[left, bottom], [left, top]]]) drawLine(image, a, b, edge, 1.5);
}

// The place somebody wants to see from near, with some room round it
function focusBox(things, { ids, box, grow = 1.35, least = 40 }) {
  const wanted = ids && new Set(ids.map(String)), own = wanted ? things.filter((o) => o.id !== null && wanted.has(String(o.id))) : [];
  const at = box ?? (own.length ? sceneBox(own) : null);
  if (!at) return null;
  const out = { min: [], max: [] };
  const most = Math.max(...at.max.map((n, j) => n - at.min[j]));
  at.min.forEach((low, j) => {
    const middle = (low + at.max[j]) / 2, half = Math.max(((at.max[j] - low) + most * (grow - 1)) / 2, least / 2);
    out.min.push(middle - half);
    out.max.push(middle + half);
  });
  return out;
}

const MARK = [214, 0, 120];

// Round the place as it lies in the picture, with some room, and never so small that it is a dot
function dashedRing(image, cam, { min, max }) {
  const spots = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => project(cam, [0, 1, 2].map((k) => (n >> k & 1 ? max : min)[k])));
  const [x, y] = [0, 1].map((k) => (Math.min(...spots.map((s) => s[k])) + Math.max(...spots.map((s) => s[k]))) / 2);
  const r = Math.max(7, ...spots.map((s) => Math.hypot(s[0] - x, s[1] - y))) * 0.9, dashes = Math.max(10, Math.round(r / 7)) * 2;
  const at = (n) => [x + r * Math.cos((n / dashes) * Math.PI), y + r * Math.sin((n / dashes) * Math.PI)];
  for (const [wide, rgb] of [[5, [255, 255, 255]], [2.4, MARK]]) for (let n = 0; n < dashes * 2; n += 2) drawLine(image, at(n), at(n + 1), rgb, wide);
}

// Where the marked things would be in the picture if nothing stood in front of them: one number per pixel, and a spot for each name
function markMask(things, wanted, cam, w, h) {
  const own = things.map((o, k) => [o, k + 1]).filter(([o]) => o.id !== null && o.id !== undefined && wanted.has(String(o.id)) && o.kind !== 'bolt');
  const buf = { z: new Float32Array(w * h).fill(-Infinity), id: new Uint16Array(w * h), n: new Int8Array(w * h * 3) };
  for (const [o, k] of own) raster(buf, w, h, o, k, cam, 'solid');
  const spots = new Map();
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const raw = buf.id[y * w + x];
      if (!raw) continue;
      const { id } = things[raw - 1], s = spots.get(id) ?? { sx: 0, sy: 0, count: 0 };
      s.sx += x;
      s.sy += y;
      s.count++;
      spots.set(id, s);
    }
  }
  for (const s of spots.values()) Object.assign(s, { x: s.sx / s.count, y: s.sy / s.count });
  return { mask: buf.id, spots };
}

// Draws round what is marked: a strong line where it can be seen, dots where something is in front of it
function outline(image, buf, W, things, { mask }) {
  const { w, h } = image;
  const idAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h || !mask[y * w + x] ? null : things[mask[y * w + x] - 1].id);
  const shows = (x, y, id) => things[(buf.id[y * S * W + x * S] & 0x7fff) - 1]?.id === id;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const id = idAt(x, y);
      if (id === null || [idAt(x + 1, y), idAt(x - 1, y), idAt(x, y + 1), idAt(x, y - 1)].every((other) => other === id)) continue;
      if (shows(x, y, id)) for (const [a, b, ink] of [[0, 0, 1], [1, 0, 0.75], [0, 1, 0.75], [-1, 0, 0.75], [0, -1, 0.75]]) mix(image, x + a, y + b, MARK, ink);
      else if ((x + y) % 5 < 2) mix(image, x, y, MARK, 0.7);
    }
  }
}

// What shows from somewhere, without a picture: one sample per pixel, no light and no lines, so it is quick.
// options: view, or views for several at once; focus, fit, only, xray, poses, against as in draw; mark: ids to look at closely;
// w, h: how finely to look; map: the id at every pixel comes too, as an array of w * h
// → { map, mm: size of a pixel, ids: Map of id → { n: pixels that show, x, y: their middle, 0 to 1 from the left and from the top, z: mm towards the eye },
//     marked: Map of id → { n, whole: pixels if nothing were in front, over the edge included, by: Map of id in front → pixels }, pixels }
export function sight(target, { view = 'iso', views = null, w = 240, h = 180, only, xray, poses, against, mark = [], focus, fit, map = false } = {}) {
  const things = collect(target, { only, xray, poses, apart: 0 });
  if (against) things.push(...collect(against.target ?? against, { xray, poses: against.poses, apart: 0 }).map((o) => ({ ...o, id: `the other one's ${o.id}`, other: true })));
  const box = fit ?? (focus && focusBox(things, focus)) ?? (things.length ? sceneBox(things) : null), wanted = new Set(mark.map(String));
  const looks = (views ?? [view]).map((one) => {
    const camera = cameraOf(one), out = { view: one, name: camera.name, ids: new Map(), marked: new Map(), pixels: w * h };
    if (!box) return out;
    const cam = frame(camera, box, w, h, [], { grid: false, labels: false }), buf = buffers(w, h, false);
    things.forEach((o, k) => { if (o.alpha >= 1) raster(buf, w, h, o, k + 1, cam, 'solid'); });
    const shown = buf.id.slice(0, w * h), depth = buf.z.slice(0, w * h);
    out.mm = 1 / cam.scale;
    if (map) out.map = Array.from(shown, (n) => things[n - 1]?.id ?? null);
    for (let k = 0; k < shown.length; k++) {
      const id = things[shown[k] - 1]?.id;
      if (id === null || id === undefined) continue;
      const s = out.ids.get(id) ?? { n: 0, x: 0, y: 0, z: 0 };
      s.n++;
      s.x += (k % w) / w;
      s.y += Math.floor(k / w) / h;
      s.z += depth[k];
      out.ids.set(id, s);
    }
    for (const s of out.ids.values()) for (const key of ['x', 'y', 'z']) s[key] /= s.n;
    if (!wanted.size) return out;
    const { mask } = markMask(things, wanted, cam, w, h);
    for (let k = 0; k < mask.length; k++) {
      if (!mask[k]) continue;
      const { id } = things[mask[k] - 1], s = out.marked.get(id) ?? { n: 0, whole: 0, by: new Map() }, there = things[shown[k] - 1]?.id;
      s.whole++;
      if (there === id) s.n++;
      else if (there !== null && there !== undefined) s.by.set(there, (s.by.get(there) ?? 0) + 1);
      out.marked.set(id, s);
    }
    return out;
  });
  return views ? looks : looks[0];
}

function collect(target, { only, xray, poses, apart, extra }) {
  let things = sceneOf(target, { only, xray, extra });
  const links = linkMatrices(target, poses);
  if (poses && !Array.isArray(target)) things = things.map((o) => follow(o, target, links));
  things.forEach((o) => { if (o.itemKind === 'spring') o.mesh = asRoundWire(o.mesh); });
  things.forEach((o) => { if (o.m === undefined) o.m = links[o.link] ?? null; });
  if (!Array.isArray(target)) things.push(...ropeThings(target, links, only));
  if (apart > 0) things = moveApart(things, apart);
  return things;
}

// What runs between two links goes along with both: a belt with the axles it lies on, a cable with its two ends, a spring
// or a ram with its two pins. Everything else simply moves with its own link.
function follow(o, robot, moved) {
  const linkOf = (item) => robot.items[item]?.link ?? 0;
  if (o.kind === 'loop') {
    const [a, b] = o.between.map((item) => middleOf(robot.items[item]));
    const [p, q] = o.between.map((item, n) => through(carrier(robot, moved, linkOf(item), n ? b : a), n ? b : a));
    const turn = chainOf(frameOf(p, q, along(carrier(robot, moved, linkOf(o.between[1]), b), o.axis)), backwards(frameOf(a, b, o.axis)));
    const [onA, onB] = [[a, p], [b, q]].map(([from, to]) => { const was = through(turn, from); return [...turn.slice(0, 9), ...[0, 1, 2].map((j) => turn[9 + j] + to[j] - was[j])]; });
    return { ...o, m: null, mesh: bent(o.mesh, (v) => (length(minus(v, a)) - o.radii[0] < length(minus(v, b)) - o.radii[1] ? onA : onB)) };
  }
  if (o.wire && o.between) {
    const n = o.mesh.v.length / 3;
    const [a, b] = o.between.map((item, k) => (item >= 0 ? carrier(robot, moved, linkOf(item), pointAt(o.mesh, k ? n - 1 : 0)) : IDENTITY));
    if (a.every((x, k) => Math.abs(x - b[k]) < 1e-6)) return { ...o, m: a };
    return { ...o, m: null, mesh: bent(o.mesh, (v, k) => { const f = o.nearEnd ?? k / n; return mixed(a, b, f * f * (3 - 2 * f)); }) };
  }
  const strut = (o.itemKind === 'ram' || o.itemKind === 'spring') && strutOf(robot, o.item);
  return strut ? stretched(o, robot, moved, strut) : o;
}

// Where a link stands without the turning of its own wheel: a belt does not spin with the pulley, only its place moves.
function carrier(robot, moved, link, at) {
  const own = moved[link] ?? IDENTITY;
  const { type, parent } = robot.links[link] ?? {};
  if (type !== 'spin') return own;
  const base = moved[parent] ?? IDENTITY;
  const [here, there] = [through(base, at), through(own, at)];
  return [...base.slice(0, 9), ...[0, 1, 2].map((j) => base[9 + j] + there[j] - here[j])];
}

const middleOf = (item) => { const { min, max } = boundsOf(meshFrom(item.mesh)); return times(plus(min, max), 0.5); };
const pointAt = ({ v }, k) => [v[k * 3], v[k * 3 + 1], v[k * 3 + 2]];
const along = (m, d) => minus(through(m, d), m.slice(9));
const mixed = (a, b, f) => a.map((x, k) => x * (1 - f) + b[k] * f);

// Axes in a: from one middle to the other, across, and along the axle
function frameOf(a, b, axis) {
  const z = unit(axis);
  const line = minus(b, a);
  const x = unit(minus(line, times(z, dot(line, z))));
  const y = cross(z, x);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2], ...a];
}

function backwards(m) {
  const t = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8], 0, 0, 0];
  return [...t.slice(0, 9), ...times(through(t, m.slice(9)), -1)];
}

function bent({ v, i }, matrixOf) {
  const out = new Float32Array(v.length);
  for (let k = 0; k < v.length; k += 3) {
    const p = [v[k], v[k + 1], v[k + 2]];
    out.set(through(matrixOf(p, k / 3), p), k);
  }
  return { v: out, i: i.slice() };
}

// The two pins of a ram or a spring, and the links they are on
function strutOf(robot, item) {
  const id = robot.items[item]?.id;
  const d = robot.drives?.find?.((x) => (x.type === 'ram' || x.type === 'spring') && x.base && x.tip && (x.from === item || x.from === id));
  if (!d) return null;
  const mm = robot.joints ? 1000 : 1;                    // a Robot keeps them in metres, a Model in mm
  const linkOf = (k) => (typeof k === 'number' ? k : robot.links.findIndex((l) => l.id === k));
  const to = linkOf(d.to);
  return { base: times(d.base, mm), tip: times(d.tip, mm), on: [Math.max(0, robot.links[to]?.parent ?? 0), to] };
}

// A coil gets longer or shorter between its pins, a ram pushes its rod out
function stretched(o, robot, moved, { base, tip, on }) {
  const [p, q] = [base, tip].map((at, n) => through(moved[on[n]] ?? IDENTITY, at));
  const [rest, way] = [minus(tip, base), minus(q, p)];
  const [was, now] = [length(rest), length(way)];
  if (was < 1 || now < 1) return o;
  const square = (d, to) => unit(minus(d, times(unit(to), dot(d, unit(to)))));
  const across = square(Math.abs(rest[2]) < 0.9 * was ? [0, 0, 1] : [1, 0, 0], rest);
  const turn = chainOf(frameOf(p, q, square(along(moved[on[0]] ?? IDENTITY, across), way)), backwards(frameOf(base, tip, across)));
  const pushed = (by) => [...turn.slice(0, 9), ...[0, 1, 2].map((j) => turn[9 + j] + (way[j] / now) * by)];
  const rods = (piecesByTint(robot.items[o.item]) ?? []).filter((x) => x.slides).map((x) => innerEnd(x.mesh, base, times(rest, 1 / was)));
  if (rods.length) {
    const rod = rods.reduce((a, b) => (a.from < b.from ? a : b));
    const coil = o.slides ? null : wireOf(o.mesh);         // the one round a damper
    if (coil) {
      const at = (v) => dot(minus(v, base), rest) / was;
      const [lo, hi] = [at(coil.line[0]), at(coil.line[coil.line.length - 1])].sort((a, b) => a - b);
      return { ...o, m: null, mesh: roundWire(coil.line.map((v) => through(pushed(((now - was) * (at(v) - lo)) / (hi - lo)), v)), coil.r) };
    }
    const hidden = o.slides && now > was && innerEnd(o.mesh, base, times(rest, 1 / was)).from === rod.from ? now - was : 0;
    return { ...o, m: pushed(o.slides ? now - was : 0), mesh: hidden ? longerRod(o.mesh, rod, base, times(rest, 1 / was), hidden + 2) : o.mesh };
  }
  const spec = robot.items[o.item].spec ?? {};
  const long = spec.type === 'compression' ? Math.min(now, Math.max(was, spec.free ?? spec.length ?? now)) : now;       // it only pushes, and stops at its free length
  const wire = wireOf(o.mesh);
  const onto = (v) => pushed((long / was - 1) * (dot(minus(v, base), rest) / was));
  return { ...o, m: null, mesh: wire ? roundWire(wire.line.map((v) => through(onto(v), v)), wire.r) : bent(o.mesh, onto) };
}

// Where the sliding part of a ram begins inside the barrel, along the line of its pins, and how thick it is there
function innerEnd({ v }, base, way) {
  const at = [];
  for (let k = 0; k < v.length; k += 3) {
    const d = minus([v[k], v[k + 1], v[k + 2]], base);
    const s = dot(d, way);
    at.push([s, Math.sqrt(Math.max(0, dot(d, d) - s * s))]);
  }
  const from = at.reduce((least, [s]) => Math.min(least, s), Infinity);
  return { from, r: at.reduce((r, [s, out]) => (s < from + 0.3 ? Math.max(r, out) : r), 0) };
}

// At rest only a stub of the rod is drawn. Pushed out, the length that was hidden in the barrel shows.
function longerRod({ v, i }, { from, r }, base, way, more) {
  const end = plus(base, times(way, from + 0.5));
  const rod = tubeMesh([end, minus(end, times(way, more))], r, { sides: 16 });
  const n = v.length / 3;
  return { v: Float32Array.from([...v, ...rod.v]), i: Uint32Array.from([...i, ...rod.i.map((k) => k + n)]) };
}

// Ropes run between two links that move, so they are drawn where those are in the pose, not where they were at rest.
function ropeThings(robot, moved, only) {
  const wanted = only?.length ? new Set(only.map(String)) : null;
  const linkOf = (k) => (typeof k === 'number' ? k : robot.links.findIndex((l) => l.id === k));
  const itemOf = (k) => (typeof k === 'string' ? robot.items.findIndex((i) => i.id === k) : k ?? undefined);
  const ropes = robot.joints && Array.isArray(robot.drives) ? ropesOf(robot) : robot.ropes ?? [];
  return ropes.filter((r) => !wanted || wanted.has(r.id)).flatMap((r) => {
    const [base, tip] = [r.base, r.tip].map((p, n) => { const m = moved[linkOf(r.on[n])]; return m ? through(m, p) : p; });
    const common = { rgb: [206, 196, 168], shiny: false, alpha: 1, kind: 'rope', wire: true, id: r.id, m: null };
    const drum = itemOf(r.drum?.item);
    const out = [{ ...common, link: 0, between: [drum, undefined], mesh: tubeMesh(finely(ropePath(r, base, tip)), Math.max(r.od, 1.6) / 2, { sides: 7 }) }];
    if (r.drum) {
      const link = robot.items[drum]?.link ?? linkOf(r.on[0]);
      out.push({ ...common, wire: false, link, item: drum, m: moved[link] ?? null, mesh: tubeMesh(coilPath(r.drum, r.od), r.od / 2, { sides: 6 }) });
    }
    return out;
  });
}

// The catalogue gives a spring as a coarse pipe: rings of four or five corners along the wire. Read back from ring to ring
// that is the line of the wire, and along it a round one can be drawn. One of its two ends may be stuck in something. Null
// when it is something else, or has been cut.
const wires = new WeakMap();

function wireOf(mesh) {
  if (!wires.has(mesh.i)) wires.set(mesh.i, readWire(mesh));
  return wires.get(mesh.i);
}

function readWire({ v, i }) {
  const known = new Map();
  const at = [];
  const of = Array.from({ length: v.length / 3 }, (_, k) => {
    const p = [v[k * 3], v[k * 3 + 1], v[k * 3 + 2]];
    const key = p.map((x) => Math.round(x * 200)).join();
    if (!known.has(key)) { known.set(key, at.length); at.push(p); }
    return known.get(key);
  });
  const next = at.map(() => new Set());
  for (let t = 0; t < i.length; t += 3) {
    for (let c = 0; c < 3; c++) {
      const [a, b] = [of[i[t + c]], of[i[t + ((c + 1) % 3)]]];
      if (a !== b) { next[a].add(b); next[b].add(a); }
    }
  }
  for (const sides of [4, 5]) {
    if (at.length < sides * 12) continue;
    for (let first = 0; first < at.length; first++) {
      if (next[first].size > sides + 1) continue;           // the ends are flat caps: a few corners that all know each other
      for (const ring of ringsFrom([first], next, sides)) {
        const line = ringByRing(ring, next, at, sides);
        if (line) return { line, r: length(minus(at[ring[0]], line[0])) / (sides === 4 ? 1.2 : 1.1) };
      }
    }
  }
  return null;
}

// Closed rounds of so many neighbours
function* ringsFrom(path, next, sides) {
  const last = path[path.length - 1];
  if (path.length === sides) {
    if (next[last].has(path[0])) yield path;
    return;
  }
  for (const n of next[last]) if (!path.includes(n)) yield* ringsFrom([...path, n], next, sides);
}

function ringByRing(ring, next, at, sides) {
  const seen = new Set(ring);
  const line = [];
  for (let now = ring; now.length === sides;) {
    line.push(times(now.reduce((sum, k) => plus(sum, at[k]), [0, 0, 0]), 1 / sides));
    now = [...new Set(now.flatMap((k) => [...next[k]].filter((n) => !seen.has(n))))];
    now.forEach((k) => seen.add(k));
  }
  return line.length * sides > 0.9 * at.length ? line : null;
}

// Four pieces between every two points, on a curve through all of them
function roundWire(line, r) {
  const fine = line.slice(0, 1);
  for (let k = 1; k < line.length; k++) {
    const [a, b, c, d] = [line[k - 2] ?? line[k - 1], line[k - 1], line[k], line[k + 1] ?? line[k]];
    for (let n = 1; n <= 4; n++) {
      const t = n / 4;
      fine.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
    }
  }
  return tubeMesh(fine, r, { sides: 10 });
}

const rounded = new WeakMap();

function asRoundWire(mesh) {
  if (!rounded.has(mesh.i)) {
    const wire = mesh.i.length < 3600 ? wireOf(mesh) : null;
    rounded.set(mesh.i, wire ? roundWire(wire.line, wire.r) : mesh);
  }
  return rounded.get(mesh.i);
}

// A straight line in many steps, so that it stays one when its ends are pulled apart
const finely = (path) => (path.length > 2 ? path : Array.from({ length: 25 }, (_, k) => plus(times(path[0], 1 - k / 24), times(path[1], k / 24))));

function sceneBox(things) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const o of things) {
    const b = boundsOf(o.mesh);
    for (let k = 0; k < 8; k++) {
      let p = [k & 1 ? b.max[0] : b.min[0], k & 2 ? b.max[1] : b.min[1], k & 4 ? b.max[2] : b.min[2]];
      if (o.m) p = through(o.m, p);
      if (o.shift) p = plus(p, o.shift);
      for (let j = 0; j < 3; j++) { min[j] = Math.min(min[j], p[j]); max[j] = Math.max(max[j], p[j]); }
    }
  }
  return { min, max };
}

function sectionPlane(section, box, camera) {
  if (!section) return null;
  const given = typeof section === 'string' ? /^([xyz])(?:\s*=\s*(-?[\d.]+))?$/.exec(section.trim())?.slice(1) : [section.axis, section.at];
  if (!given?.[0]) throw new Error(`There is no section ${JSON.stringify(section)}. Use 'x', 'y' or 'z', with a place if you want: 'y=20'.`);
  const j = 'xyz'.indexOf(given[0]);
  const at = given[1] === undefined ? (box.min[j] + box.max[j]) / 2 : Number(given[1]);
  // remove the half that is towards the viewer, unless told otherwise
  const side = section.side ?? (camera.back[j] >= 0 ? 1 : -1);
  const n = [0, 0, 0];
  n[j] = side;
  return { n, at: at * side, axis: given[0], place: at };
}

// The depth of cut faces is that of the plane, so that lines and shadows come out right
function fillCut(buf, W, H, cam, plane) {
  const facing = dot(plane.n, cam.back);
  if (Math.abs(facing) < 1e-6) return;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      if (!(buf.id[o] & 0x8000)) continue;
      const a = (x + 0.5 - cam.cx) / cam.scale;
      const b = (cam.cy - y - 0.5) / cam.scale;
      const base = plus(times(cam.right, a), times(cam.up, b));
      buf.z[o] = (plane.at - dot(base, plane.n)) / facing;
    }
  }
}

// Scale and place, leaving room for the labels and marks round the edge
function frame(camera, box, w, h, names, { grid, labels }) {
  const { right, up } = camera;
  const span = (axis) => {
    if (box.points?.length) { const on = box.points.map((p) => dot(p, axis)); return [Math.min(...on), Math.max(...on)]; }
    const ends = [0, 1, 2].map((j) => [box.min[j] * axis[j], box.max[j] * axis[j]].sort((a, b) => a - b));
    return [ends.reduce((n, e) => n + e[0], 0), ends.reduce((n, e) => n + e[1], 0)];
  };
  const [x0, x1] = span(right);
  const [y0, y1] = span(up);
  const small = w < 600;
  const longest = Math.max(0, ...names.map((n) => textWidth(n.text, LABEL)));
  const marks = camera.square && grid ? 36 : 0;                // the numbers of the ruler need room as well
  const side = labels && names.length ? Math.min(w * 0.26, longest + 34 + marks) : small ? 26 : 46;
  const top = (small ? 30 : 44) + (marks ? 12 : 0);
  const bottom = grid ? (small ? 40 : 58) : 20;
  const scale = Math.min((w - 2 * side) / Math.max(1, x1 - x0), (h - top - bottom) / Math.max(1, y1 - y0), 40);
  return {
    ...camera, scale, side, small, named: names.length > 0, spanX: [x0, x1], spanY: [y0, y1],
    cx: w / 2 - ((x0 + x1) / 2) * scale, cy: top + (h - top - bottom) / 2 + ((y0 + y1) / 2) * scale,
  };
}

const project = (cam, p) => [dot(p, cam.right) * cam.scale + cam.cx, cam.cy - dot(p, cam.up) * cam.scale];

const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const niceStep = (mm) => NICE.find((n) => n >= mm) ?? 1000;

function floorOf(things, box, cam, on) {
  if (!on) return null;
  const step = niceStep(26 / cam.scale);
  if (cam.square) return { square: true, step };
  if (cam.back[2] < 0.06) return null;
  const level = box.min[2];
  return { level, step, shadow: floorShadow(things, level, box.min, box.max), box };
}

// Colour of an empty pixel: paper, floor lines, shadow. → paint(x, y, out)
function groundOf(cam, floor) {
  const paper = (_, __, out) => { [out[0], out[1], out[2]] = PAPER; };
  if (!floor) return paper;
  const { step } = floor;
  const line = (value, mmPerPx) => {
    const near = Math.round(value / step);
    const away = Math.abs(value - near * step) / mmPerPx;
    return away < 1 ? (1 - away) * (near % 5 === 0 ? 0.26 : 0.11) : 0;
  };
  const tone = (ink, out) => { for (let j = 0; j < 3; j++) out[j] = PAPER[j] + (INK[j] + 30 - PAPER[j]) * ink; };
  if (floor.square) {
    return (x, y, out) => tone(Math.max(line((x + 0.5 - cam.cx) / cam.scale, 1 / cam.scale), line((cam.cy - y - 0.5) / cam.scale, 1 / cam.scale)), out);
  }
  const { right: r, up: u, back: d } = cam, { min, max } = floor.box;
  const reach = Math.max(max[0] - min[0], max[1] - min[1]) * 0.45 + 40;
  const flat = Math.min(1, Math.abs(d[2]) * 2.5);
  const sx = Math.hypot(r[0] - (r[2] * d[0]) / d[2], u[0] - (u[2] * d[0]) / d[2]) / cam.scale;
  const sy = Math.hypot(r[1] - (r[2] * d[1]) / d[2], u[1] - (u[2] * d[1]) / d[2]) / cam.scale;
  return (x, y, out) => {
    const a = (x + 0.5 - cam.cx) / cam.scale;
    const b = (cam.cy - y - 0.5) / cam.scale;
    // where the line of sight through this pixel meets the floor
    const depth = (floor.level - a * r[2] - b * u[2]) / d[2];
    const px = a * r[0] + b * u[0] + depth * d[0];
    const py = a * r[1] + b * u[1] + depth * d[1];
    const away = Math.max(min[0] - px, px - max[0], min[1] - py, py - max[1], 0);
    const fade = Math.max(0, 1 - away / reach);
    const ink = fade ? Math.max(line(px, sx), line(py, sy)) * fade * flat : 0;
    tone(Math.max(ink, floor.shadow(px, py) * 0.42), out);
  };
}

function resolve(image, buf, things, cam, floor, glassy, cut) {
  const { w, h, px } = image;
  const W = w * S;
  const { z, id, n } = buf;
  const lit = shade(buf, w, h, W, cam.scale);
  const upInView = [cam.right[2], cam.up[2], cam.back[2]];
  const ground = [0, 0, 0], groundColour = groundOf(cam, floor);
  const jump = 1.2 / cam.scale / S;                  // mm per sample, for telling steps from slopes
  const kin = kinOf(things);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      let empty = 0;
      if (y > 0 && y < h - 1 && isBare(buf, (y * W + x) * S, W, glassy)) {      // most of a picture is floor
        groundColour(x, y, ground);
        const o = (y * w + x) * 3;
        for (let j = 0; j < 3; j++) {
          const c = LINEAR[ground[j] | 0];
          px[o + j] = toScreen((c + c + c + c) / (S * S));
        }
        continue;
      }
      const soft = lit[y * w + x];
      for (let s = 0; s < S * S; s++) {
        const o = (y * S + (s >> 1)) * W + x * S + (s & 1);
        const raw = id[o];
        let cr, cg, cb;
        if (!raw) {
          if (!empty) groundColour(x, y, ground);
          empty++;
          cr = LINEAR[ground[0] | 0];
          cg = LINEAR[ground[1] | 0];
          cb = LINEAR[ground[2] | 0];
          // the outline of a thing also darkens the paper right next to it
          if (id[o + 1] || id[o + W] || (o > W && (id[o - 1] || id[o - W]))) { cr *= 0.32; cg *= 0.32; cb *= 0.34; }
        } else {
          const one = things[(raw & 0x7fff) - 1];
          const nx = n[o * 3] / 127, ny = n[o * 3 + 1] / 127, nz = n[o * 3 + 2] / 127;
          let light;
          let shine = 0;
          if (raw & 0x8000) {
            // cut face: bright, with hatching
            const stripe = (x + (one.item % 2 ? y : -y) + 4096) % 7;
            light = stripe < 1 ? 0.55 : 1.12;
          } else {
            const key = Math.max(0, nx * KEY[0] + ny * KEY[1] + nz * KEY[2]);
            const sky = 0.5 + 0.5 * (nx * upInView[0] + ny * upInView[1] + nz * upInView[2]);
            light = (0.2 + 0.24 * sky + 0.72 * key) * soft;
            if (one.shiny) {
              const half = Math.max(0, nx * HALF[0] + ny * HALF[1] + nz * HALF[2]);
              shine = half ** 22 * 0.3 * soft;
            }
            if (one.glow) light = 1.1;                      // a lamp has no dark side
          }
          const line = lineAt(o, raw, W, z, id, n, jump, kin);
          let [tr, tg, tb] = one.linear;
          if (one.photo) { const dot = buf.ink[o]; tr = LINEAR[dot & 255]; tg = LINEAR[(dot >> 8) & 255]; tb = LINEAR[dot >> 16]; }
          cr = tr * light + shine;
          cg = tg * light + shine;
          cb = tb * light + shine;
          if (line) {
            // dark lines on light things, light lines on dark ones
            const dark = tr + tg + tb < 0.42;
            const keep = 1 - line * (dark ? 0.55 : 0.8);
            const add = dark && line < 0.7 ? 0.1 * line : 0;
            cr = cr * keep + add;
            cg = cg * keep + add;
            cb = cb * keep + add;
          }
        }
        if (glassy) {
          const { glass } = buf;
          if (glass.w[o] > 0) {
            const t = glass.t[o];
            const f = (1 - t) / glass.w[o];
            cr = cr * t + glass.r[o] * f;
            cg = cg * t + glass.g[o] * f;
            cb = cb * t + glass.b[o] * f;
          }
        }
        r += cr;
        g += cg;
        b += cb;
      }
      const o = (y * w + x) * 3;
      px[o] = toScreen(r / (S * S));
      px[o + 1] = toScreen(g / (S * S));
      px[o + 2] = toScreen(b / (S * S));
    }
  }
}

// Nothing in this pixel and nothing right beside it. o: its first sample (S = 2 each way)
function isBare({ id, glass }, o, W, glassy) {
  const p = o + W;
  if (id[o] | id[o + 1] | id[p] | id[p + 1] | id[o - 1] | id[p - 1] | id[o + 2] | id[p + 2]) return false;
  if (id[o - W] | id[o - W + 1] | id[p + W] | id[p + W + 1]) return false;
  return !glassy || !(glass.w[o] > 0 || glass.w[o + 1] > 0 || glass.w[p] > 0 || glass.w[p + 1] > 0);
}

// Things on a robot come in one piece for every shade of colour (client/fun/paper.js). Where one shade meets the next there is no
// edge to draw: things with the same number here run into each other
function kinOf(things) {
  const kin = Uint16Array.from({ length: things.length + 1 }, (_, k) => k), worn = Map.groupBy(things.map((one, k) => [one, k + 1]).filter(([one]) => one.kind === 'look'), ([one]) => one.id);
  for (const all of worn.values()) all.forEach(([one, k], n) => {
    const like = all.slice(0, n).find(([other]) => other.rgb.every((c, j) => Math.abs(c - one.rgb[j]) < 48));
    if (like) kin[k] = kin[like[1]];
  });
  // a picture that is cut to shape brings its own outline, or wants none
  things.forEach((one, k) => { if (one.photo) kin[k + 1] = things.findIndex((o) => o.item === one.item && o.kind !== 'look') + 1; });
  return kin;
}

// 0 no line, up to 1: a full outline. From the item numbers, depths and normals next door.
function lineAt(o, raw, W, z, id, n, jump, kin) {
  let line = 0;
  const own = kin[raw & 0x7fff];
  const nx = n[o * 3], ny = n[o * 3 + 1], nz = Math.max(12, n[o * 3 + 2]);
  const here = z[o];
  for (let k = 0; k < 4; k++) {
    const q = k === 0 ? o + 1 : k === 1 ? o + W : k === 2 ? o - 1 : o - W;
    if (q < 0 || q >= id.length) continue;
    const other = id[q];
    if (other !== raw && (!other || (raw | other) & 0x8000 || kin[other & 0x7fff] !== own)) {
      if (!other) { line = 1; break; }
      // the nearer one of two things draws the line, or both would and it would be twice as wide
      if (z[q] <= here + jump) line = Math.max(line, k < 2 || z[q] < here - jump ? 0.92 : 0);
      continue;
    }
    const bend = (nx * n[q * 3] + ny * n[q * 3 + 1] + n[o * 3 + 2] * n[q * 3 + 2]) / 16129;
    if (k < 2 && bend < 0.88) line = Math.max(line, bend < 0.6 ? 0.72 : 0.5);
    const slope = (k === 0 ? -nx : k === 1 ? ny : k === 2 ? nx : -ny) / nz;
    const step = here - z[q] + slope * jump;
    if (step > jump * 3 + 0.25 && step > Math.abs(slope) * jump * 2.5) line = Math.max(line, 0.85);
  }
  return line;
}

// Glass shows all its edges, the hidden ones too
function glassEdges(image, buf, W, one, { sx, sy, sz, cut }, plane) {
  const { i } = one.mesh;
  const turned = (t) => {
    const [a, b, c] = [i[t * 3], i[t * 3 + 1], i[t * 3 + 2]];
    return (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sy[b] - sy[a]) * (sx[c] - sx[a]) < 0;
  };
  for (const e of edgesOf(one.mesh)) {
    const rim = e.o >= 0 && turned(e.s) !== turned(e.o);
    if (!e.sharp && !rim) continue;
    if (plane && cut && (cut[e.a] > 0.01 || cut[e.b] > 0.01)) continue;
    const ink = rim ? 0.62 : 0.4;
    stroke3(image, buf, W, [sx[e.a], sy[e.a], sz[e.a]], [sx[e.b], sy[e.b], sz[e.b]], ink);
  }
}

// A thin line in space, hidden where something solid is in front
function stroke3(image, buf, W, a, b, ink) {
  const [x0, y0, x1, y1] = [a[0] / S, a[1] / S, b[0] / S, b[1] / S];
  const n = Math.min(4000, Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))));
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    const x = x0 + f * (x1 - x0);
    const y = y0 + f * (y1 - y0);
    const [sx, sy] = [Math.floor(x * S), Math.floor(y * S)];
    if (sx < 0 || sy < 0 || sx >= W || sy >= image.h * S) continue;
    if (buf.z[sy * W + sx] > a[2] + f * (b[2] - a[2]) + 0.4) continue;
    dab(image, x, y, INK, ink);
  }
}

function dab(image, x, y, rgb, ink) {
  const [fx, fy] = [x - 0.5, y - 0.5];
  const [i, j] = [Math.floor(fx), Math.floor(fy)];
  const [u, v] = [fx - i, fy - j];
  mix(image, i, j, rgb, ink * (1 - u) * (1 - v));
  mix(image, i + 1, j, rgb, ink * u * (1 - v));
  mix(image, i, j + 1, rgb, ink * (1 - u) * v);
  mix(image, i + 1, j + 1, rgb, ink * u * v);
}

function mix({ w, h, px }, x, y, rgb, a) {
  if (x < 0 || y < 0 || x >= w || y >= h || a <= 0) return;
  const o = (y * w + x) * 3;
  const k = Math.min(1, a);
  for (let j = 0; j < 3; j++) px[o + j] += (rgb[j] - px[o + j]) * k;
}

function drawLine(image, [x0, y0], [x1, y1], rgb, wide = 1, ink = 1) {
  const l = Math.hypot(x1 - x0, y1 - y0);
  const r = wide / 2;
  const [lx, hx] = [Math.floor(Math.min(x0, x1) - r - 1), Math.ceil(Math.max(x0, x1) + r + 1)];
  const [ly, hy] = [Math.floor(Math.min(y0, y1) - r - 1), Math.ceil(Math.max(y0, y1) + r + 1)];
  // Of a row only the pixels as close to the line as it is wide can get ink
  const steep = y1 - y0, wideRow = steep ? ((r + 0.5) * l) / Math.abs(steep) + 1 : Infinity;
  for (let y = Math.max(0, ly); y <= Math.min(image.h - 1, hy); y++) {
    const py = y + 0.5 - y0, middle = steep ? x0 - 0.5 + (py * (x1 - x0)) / steep : 0;
    const from = Math.max(0, lx, steep ? Math.floor(middle - wideRow) : 0), to = Math.min(image.w - 1, hx, steep ? Math.ceil(middle + wideRow) : Infinity);
    for (let x = from; x <= to; x++) {
      const px = x + 0.5 - x0;
      const f = l ? Math.max(0, Math.min(1, (px * (x1 - x0) + py * (y1 - y0)) / (l * l))) : 0;
      const d = Math.hypot(px - f * (x1 - x0), py - f * (y1 - y0));
      if (d < r + 0.5) mix(image, x, y, rgb, ink * Math.min(1, r + 0.5 - d));
    }
  }
}

function drawDot(image, [x, y], r, rgb) {
  drawLine(image, [x, y], [x, y], rgb, r * 2);
}

// -------------------------------------------------------------------------------------------- text

const LABEL = { size: 14, weight: 600 };
const SMALL = { size: 12, weight: 500 };
const HEAD = { size: 17, weight: 700 };
const glyphs = new Map();

function glyphOf(font, glyph, size, weight, part) {
  const key = `${weight}|${size}|${glyph.index}|${part}`;
  if (!glyphs.has(key)) {
    const rings = flatten(glyph.getPath(part / 4, 0, size).commands, 0.1).map((c) => c.map(([x, y]) => [x, -y]));
    glyphs.set(key, cover(rings));
  }
  return glyphs.get(key);
}

// Coverage of an outline (non-zero rule), 5 lines per pixel and exact along each
function cover(rings) {
  const all = rings.flat();
  if (!all.length) return null;
  const x0 = Math.floor(Math.min(...all.map((p) => p[0]))) - 1;
  const y0 = Math.floor(Math.min(...all.map((p) => p[1]))) - 1;
  const w = Math.ceil(Math.max(...all.map((p) => p[0]))) + 2 - x0;
  const h = Math.ceil(Math.max(...all.map((p) => p[1]))) + 2 - y0;
  const a = new Float32Array(w * h);
  const lines = 5;
  for (let row = 0; row < h * lines; row++) {
    const y = y0 + (row + 0.5) / lines;
    const hits = [];
    for (const c of rings) {
      c.forEach((p, k) => {
        const q = c[(k + 1) % c.length];
        if ((p[1] <= y) === (q[1] <= y)) return;
        hits.push([p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]), q[1] > p[1] ? 1 : -1]);
      });
    }
    hits.sort((m, n) => m[0] - n[0]);
    let wind = 0;
    for (let k = 0; k < hits.length - 1; k++) {
      wind += hits[k][1];
      if (!wind) continue;
      const [from, to] = [hits[k][0] - x0, hits[k + 1][0] - x0];
      for (let x = Math.floor(from); x <= Math.floor(to) && x < w; x++) {
        a[((row / lines) | 0) * w + x] += Math.max(0, Math.min(to, x + 1) - Math.max(from, x)) / lines;
      }
    }
  }
  return { x0, y0, w, h, a };
}

// The same names and numbers come back in every picture, and looking for ligatures takes longer than anything else here
const lines = new Map();
const LINES_KEPT = 3000;

function layOut(text, style) {
  const key = `${style.weight}|${style.size}|${text}`;
  let line = lines.get(key);
  if (!line) {
    if (lines.size >= LINES_KEPT) lines.clear();
    lines.set(key, line = laidOut(text, style));
  }
  return line;
}

function laidOut(text, { size, weight }) {
  const font = fontOf(weight);
  const scale = size / font.unitsPerEm;
  let x = 0;
  let last = null;
  const out = [];
  for (const g of font.stringToGlyphs(String(text))) {
    if (last) x += (font.getKerningValue(last, g) || 0) * scale;
    out.push([g, x]);
    x += g.advanceWidth * scale;
    last = g;
  }
  return { font, out, width: x };
}

const textWidth = (text, style) => layOut(text, style).width;

// Writes with the baseline at y. A halo of paper keeps it readable on top of anything.
function write(image, text, x, y, style, rgb = INK, { align = 'left', halo = 0.85 } = {}) {
  const { font, out, width } = layOut(text, style);
  const start = align === 'right' ? x - width : align === 'centre' ? x - width / 2 : x;
  const placed = out.map(([g, dx]) => {
    const at = start + dx;
    const whole = Math.floor(at);
    return [glyphOf(font, g, style.size, style.weight, Math.round((at - whole) * 4) % 4), whole + (Math.round((at - whole) * 4) === 4 ? 1 : 0)];
  }).filter(([c]) => c);
  const stamp = (c, gx, dx, dy, ink, k) => {
    for (let j = 0; j < c.h; j++) {
      for (let i = 0; i < c.w; i++) {
        const a = c.a[j * c.w + i];
        if (a > 0.02) mix(image, gx + c.x0 + i + dx, Math.round(y) + c.y0 + j + dy, ink, a * k);
      }
    }
  };
  if (halo) {
    const round = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (const [c, gx] of placed) for (const [dx, dy] of round) stamp(c, gx, dx, dy, PAPER, halo);
  }
  for (const [c, gx] of placed) stamp(c, gx, 0, 0, rgb, 1);
  return width;
}

// ------------------------------------------------------------------------- title, marks, scale, axes

function furnish(image, target, things, cam, box, { grid, title, t, camera, plane, apart, xray, only, posed, near, corner }) {
  const { w, h } = image;
  const small = cam.small;
  const head = small ? { size: 14, weight: 700 } : HEAD;
  const name = title ?? (Array.isArray(target) ? null : target.name);
  const said = [camera.name];
  if (plane) said.push(`cut open at ${plane.axis} = ${Math.round(plane.place * 10) / 10}`);
  if (apart) said.push('pulled apart');
  if (xray) said.push('parts see-through');
  if (only?.length) said.push(only.length > 3 ? `${only.length} things only` : `only ${only.join(', ')}`);
  let x = small ? 10 : 16;
  const y = small ? 20 : 26;
  if (name) x += write(image, name, x, y, head) + 10;
  if (t !== undefined) x += write(image, `${Number(t).toFixed(2)} s`, x, y, head) + 10;
  write(image, said.join(', '), x, y, small ? { size: 11, weight: 500 } : { size: 13, weight: 500 }, [92, 97, 106]);
  if (!grid) return;
  if (cam.square) ruler(image, cam, box);
  else if (!near) floorMarks(image, cam, box, apart);
  scaleBar(image, cam);
  if (!corner) triad(image, cam);                          // its place is taken
  const size = box.max.map((n, j) => Math.round(n - box.min[j]));
  const fits = size.map((n, j) => (box.max[j] - box.min[j] < 20 ? (box.max[j] - box.min[j]).toFixed(1) : n));
  if (!apart && !posed && !near) write(image, `${fits.join(' x ')} mm`, w - (small ? 10 : 16), y, small ? { size: 12, weight: 600 } : { size: 14, weight: 600 }, INK, { align: 'right' });
}

// Straight views get numbers along two sides, so that positions can be read off
function ruler(image, cam, box) {
  const { w, h } = image;
  const step = niceStep((cam.small ? 46 : 56) / cam.scale);
  const style = cam.small ? { size: 11, weight: 500 } : SMALL;
  const letter = (axis) => 'XYZ'[axis.findIndex((n) => Math.abs(n) > 0.5)];
  const sign = (axis) => Math.sign(axis.find((n) => Math.abs(n) > 0.5));
  const grey = [104, 109, 118];
  const base = Math.min(h - 26, cam.cy - cam.spanY[0] * cam.scale + 8);
  const left = Math.max(4, cam.cx + cam.spanX[0] * cam.scale - 10);
  drawLine(image, [cam.cx + cam.spanX[0] * cam.scale, base], [cam.cx + cam.spanX[1] * cam.scale, base], grey, 1, 0.8);
  drawLine(image, [left, cam.cy - cam.spanY[0] * cam.scale], [left, cam.cy - cam.spanY[1] * cam.scale], grey, 1, 0.8);
  for (let k = Math.ceil(cam.spanX[0] / step - 0.001); k * step <= cam.spanX[1] + 0.001 * step; k++) {
    const x = cam.cx + k * step * cam.scale;
    drawLine(image, [x, base], [x, base + 5], grey, 1);
    write(image, k * step * sign(cam.right), x, base + 17, style, grey, { align: 'centre' });
  }
  for (let k = Math.ceil(cam.spanY[0] / step - 0.001); k * step <= cam.spanY[1] + 0.001 * step; k++) {
    const y = cam.cy - k * step * cam.scale;
    drawLine(image, [left - 5, y], [left, y], grey, 1);
    write(image, k * step * sign(cam.up), left - 8, y + 4, style, grey, { align: 'right' });
  }
  write(image, letter(cam.right), cam.cx + cam.spanX[0] * cam.scale - 16, base + 5, { size: style.size + 2, weight: 700 }, AXES['XYZ'.indexOf(letter(cam.right))]);
  write(image, letter(cam.up), left - 4, cam.cy - cam.spanY[1] * cam.scale - 8, { size: style.size + 2, weight: 700 }, AXES['XYZ'.indexOf(letter(cam.up))]);
  return box;
}

// Slanted views get the same numbers on the floor, along the two near sides
function floorMarks(image, cam, box, apart) {
  if (cam.back[2] < 0.12 || apart) return;
  const step = niceStep((cam.small ? 60 : 72) / cam.scale);
  const grey = [112, 117, 126];
  const style = cam.small ? { size: 10, weight: 500 } : { size: 11, weight: 500 };
  const z = box.min[2];
  const out = 16 / cam.scale;
  const room = cam.named ? cam.side - 14 : 14;           // the names stand at both sides
  const near = (j) => (cam.back[j] >= 0 ? box.max[j] + out : box.min[j] - out);
  const fromTo = (j) => [Math.ceil(box.min[j] / step - 0.2), Math.floor(box.max[j] / step + 0.2)];
  for (const [j, other] of [[0, 1], [1, 0]]) {
    const edge = near(other);
    const [a, b] = fromTo(j);
    for (let k = a; k <= b; k++) {
      const p = [0, 0, z];
      p[j] = k * step;
      p[other] = edge;
      const q = [...p];
      q[other] += (6 / cam.scale) * Math.sign(cam.back[other] || 1);
      const [s, e] = [project(cam, p), project(cam, q)];
      const [x, y] = [e[0] + (e[0] - s[0]) * 1.6, e[1] + (e[1] - s[1]) * 1.6 + 8];
      if (x < room || x > image.w - room) continue;
      drawLine(image, s, e, grey, 1, 0.7);
      write(image, k * step, x, y, style, grey, { align: 'centre' });
    }
  }
}

function scaleBar(image, cam) {
  const { h } = image;
  const mm = [...NICE].reverse().find((n) => n * cam.scale <= (cam.small ? 90 : 150)) ?? 1;
  const [x, y] = [cam.small ? 10 : 16, h - (cam.small ? 10 : 16)];
  const long = mm * cam.scale;
  drawLine(image, [x, y], [x + long, y], INK, 2);
  drawLine(image, [x, y - 4], [x, y + 1], INK, 2);
  drawLine(image, [x + long, y - 4], [x + long, y + 1], INK, 2);
  write(image, `${mm} mm`, x + long + 8, y + 3, cam.small ? { size: 11, weight: 600 } : { size: 13, weight: 600 });
}

function triad(image, cam) {
  const { w, h } = image;
  const l = cam.small ? 20 : 30;
  const o = [w - (cam.small ? 48 : 80), h - (cam.small ? 26 : 38)];
  const said = cam.small ? ['X', 'Y', 'Z'] : ['X front', 'Y left', 'Z up'];
  const order = [0, 1, 2].sort((a, b) => cam.back[a] - cam.back[b]);
  for (const j of order) {
    const d = [cam.right[j] * l, -cam.up[j] * l];
    if (Math.hypot(...d) < l * 0.12) {
      drawDot(image, o, 3, AXES[j]);
      continue;
    }
    const tip = [o[0] + d[0], o[1] + d[1]];
    drawLine(image, o, tip, AXES[j], 2);
    const [ux, uy] = [d[0] / Math.hypot(...d), d[1] / Math.hypot(...d)];
    for (const s of [1, -1]) drawLine(image, tip, [tip[0] - ux * 6 + s * uy * 3.4, tip[1] - uy * 6 - s * ux * 3.4], AXES[j], 1.6);
    const align = ux > 0.35 ? 'left' : ux < -0.35 ? 'right' : 'centre';
    write(image, said[j], tip[0] + ux * 6, tip[1] + uy * 9 + 4, cam.small ? { size: 11, weight: 600 } : { size: 12, weight: 600 }, AXES[j], { align });
  }
}

// ---------------------------------------------------------------------------------- names with lines

// What gets a name: every item once; wires too as long as there are few names
function namesOf(target, things, { only }) {
  const names = new Map();
  things.forEach((o) => {
    if (o.id === null || o.id === undefined || o.kind === 'bolt' || o.other || names.has(o.id)) return;
    names.set(o.id, { id: o.id, text: String(o.id), wire: !!o.wire || o.kind === 'loop' });
  });
  const all = [...names.values()];
  const items = all.filter((n) => !n.wire);
  const extra = all.filter((n) => n.wire);
  return items.length + extra.length <= 26 || only?.length ? [...items, ...extra] : items;
}

function writeNames(image, buf, W, things, names, cam, seen, hiddenAt = new Map()) {
  const spots = findSpots(image, buf, W, things, seen);
  for (const [id, at] of hiddenAt) if (!spots.has(id)) spots.set(id, at);
  const shown = [];
  const hidden = [];
  for (const n of names) {
    const at = spots.get(n.id);
    if (at) shown.push({ ...n, x: at.x, y: at.y, size: at.count });
    else if (!n.wire) hidden.push(n.text);
  }
  const pitch = 17;
  const top = cam.small ? 34 : 46;
  const bottom = image.h - 62;
  const room = Math.max(1, Math.floor((bottom - top) / pitch));
  shown.sort((a, b) => b.size - a.size);
  const dropped = shown.splice(room * 2).filter((n) => !n.wire);
  // half on each side, by where they are
  shown.sort((a, b) => a.x - b.x);
  let middle = shown.findIndex((n) => n.x > image.w / 2);
  if (middle < 0) middle = shown.length;
  middle = Math.max(shown.length - room, Math.min(room, Math.round(middle * 0.5 + shown.length * 0.25)));
  for (const [list, left] of [[shown.slice(0, middle), true], [shown.slice(middle), false]]) {
    column(image, list, left, { top, bottom, pitch });
  }
  const rest = [];
  if (hidden.length) rest.push(`not visible from here: ${hidden.join(', ')}`);
  if (dropped.length) rest.push(`no room to name: ${dropped.map((n) => n.text).join(', ')}`);
  if (!rest.length) return;
  const style = { size: 12, weight: 500 };
  let line = rest.join('.  ');
  const from = Math.min(230, image.w * 0.24), to = image.w - 110, most = to - from;        // between the scale bar and the axes
  if (textWidth(line, style) > most) {
    while (line.length > 10 && textWidth(`${line}…`, style) > most) line = line.slice(0, -4);
    line += '…';
  }
  write(image, line, (from + to) / 2, image.h - 13, style, [110, 115, 124], { align: 'centre' });
}

function column(image, list, left, { top, bottom, pitch }) {
  list.sort((a, b) => a.y - b.y);
  const x = left ? 12 : image.w - 12;
  const ys = list.map((n) => Math.max(top, Math.min(bottom, n.y)));
  for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + pitch);
  const over = ys.length ? ys[ys.length - 1] - bottom : 0;
  if (over > 0) {
    ys[ys.length - 1] = bottom;
    for (let k = ys.length - 2; k >= 0; k--) ys[k] = Math.min(ys[k], ys[k + 1] - pitch);
  }
  const wide = list.map((n) => textWidth(n.text, n.wire ? SMALL : LABEL));
  // lines run level out of the label to the edge of the column, then straight to the thing
  const kneeOf = (k) => (left ? x + wide[k] + 6 : x - wide[k] - 6);
  untangle(list, ys, kneeOf);
  list.forEach((n, k) => {
    const knee = [kneeOf(k), ys[k]];
    const ink = n.wire ? [120, 100, 60] : INK;
    drawLine(image, knee, [n.x, n.y], PAPER, 3, 0.6);
    drawLine(image, knee, [n.x, n.y], ink, 1, 0.8);
    drawDot(image, [n.x, n.y], 3.2, PAPER);
    drawDot(image, [n.x, n.y], 2.2, ink);
  });
  list.forEach((n, k) => write(image, n.text, x, ys[k] + 4.5, n.wire ? SMALL : LABEL, n.wire ? [120, 100, 60] : INK, { align: left ? 'left' : 'right' }));
}

// Swap places while two leader lines cross
function untangle(list, ys, kneeOf) {
  const cross2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let round = 0; round < 12; round++) {
    let changed = false;
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const [p, q] = [[kneeOf(a), ys[a]], [list[a].x, list[a].y]];
        const [r, s] = [[kneeOf(b), ys[b]], [list[b].x, list[b].y]];
        if (cross2(p, q, r) * cross2(p, q, s) < 0 && cross2(r, s, p) * cross2(r, s, q) < 0) {
          [list[a], list[b]] = [list[b], list[a]];
          changed = true;
        }
      }
    }
    if (!changed) return;
  }
}

// For every id: a point that is really visible, near the middle of what shows of it
function findSpots(image, buf, W, things, seen) {
  const sums = new Map();
  const step = 2;
  const each = (visit) => {
    for (let y = 1; y < image.h; y += step) {
      for (let x = 1; x < image.w; x += step) {
        const raw = buf.id[y * S * W + x * S] & 0x7fff;
        if (raw) visit(things[raw - 1], x, y);
      }
    }
  };
  each((o, x, y) => {
    if (o.id === null || o.id === undefined || o.other) return;
    const s = sums.get(o.id) ?? { sx: 0, sy: 0, count: 0, best: Infinity };
    s.sx += x;
    s.sy += y;
    s.count++;
    sums.set(o.id, s);
  });
  each((o, x, y) => {
    const s = sums.get(o.id);
    if (!s) return;
    const d = Math.hypot(x - s.sx / s.count, y - s.sy / s.count);
    if (d < s.best) { s.best = d; s.x = x; s.y = y; }
  });
  // glass is not in the depth buffer: use the middle of a corner that shows
  for (const [k, { sx, sy }] of seen) {
    const o = things[k];
    if (o.id === null || o.id === undefined || sums.has(o.id)) continue;
    let [x, y] = [0, 0];
    for (let n = 0; n < sx.length; n++) { x += sx[n]; y += sy[n]; }
    x /= sx.length * S;
    y /= sy.length * S;
    const near = sx.reduce((b, _, n) => (Math.hypot(sx[n] / S - x, sy[n] / S - y) < Math.hypot(sx[b] / S - x, sy[b] / S - y) ? n : b), 0);
    sums.set(o.id, { x: sx[near] / S, y: sy[near] / S, count: 400 });
  }
  return sums;
}

function emptyPicture(image, only) {
  for (let k = 0; k < image.px.length; k++) image.px[k] = PAPER[k % 3];
  const say = only?.length ? `there is nothing called ${only.join(', ')} here` : 'nothing here yet';
  write(image, say, image.w / 2, image.h / 2, { size: 16, weight: 600 }, INK, { align: 'centre' });
  const png = pngOf(image.w, image.h, image.px);
  pixels.set(png, image);
  return png;
}

// --------------------------------------------------------------------------------- PNG and contact sheets

const pixels = new WeakMap();                 // pictures just made need no decoding

export function sheet(images, cols = 2, { captions = [], gap = 6 } = {}) {
  const parts = images.filter(Boolean).map(pixelsOf);
  if (!parts.length) throw new Error('sheet: there are no pictures to put together');
  const n = Math.max(1, Math.min(cols, parts.length));
  const rows = Math.ceil(parts.length / n);
  // every column as wide and every row as tall as what is in it
  const wide = Array.from({ length: n }, (_, c) => Math.max(...parts.filter((p, k) => k % n === c).map((p) => p.w)));
  const tall = Array.from({ length: rows }, (_, r) => Math.max(...parts.slice(r * n, (r + 1) * n).map((p) => p.h)));
  const before = (list, k) => list.slice(0, k).reduce((s, x) => s + x + gap, 0);
  const w = before(wide, n) - gap;
  const h = before(tall, rows) - gap;
  const image = { w, h, px: new Uint8Array(w * h * 3).fill(188) };
  parts.forEach((p, k) => {
    const x = before(wide, k % n);
    const y = before(tall, Math.floor(k / n));
    for (let row = 0; row < p.h; row++) image.px.set(p.px.subarray(row * p.w * 3, (row + 1) * p.w * 3), ((y + row) * w + x) * 3);
    if (captions[k]) write(image, captions[k], x + 12, y + tall[Math.floor(k / n)] - 34, { size: 14, weight: 600 });
  });
  const png = pngOf(w, h, image.px);
  pixels.set(png, image);
  return png;
}

export function pngOf(w, h, rgb) {
  const row = w * 3;
  const raw = Buffer.allocUnsafe((row + 1) * h);
  for (let y = 0; y < h; y++) {
    const at = y * (row + 1);
    const from = y * row;
    // "up" suits flat backgrounds and level edges, which is most of these pictures
    raw[at] = y ? 2 : 0;
    for (let x = 0; x < row; x++) raw[at + 1 + x] = y ? rgb[from + x] - rgb[from + x - row] : rgb[from + x];
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 5 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(name, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(name, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, data.length + 8)) >>> 0, data.length + 8);
  return out;
}

// Reads 8 bit PNGs without interlacing: ours, and most others
export function pixelsOf(png) {
  if (pixels.has(png)) return pixels.get(png);
  const data = [];
  let [w, h, kind] = [0, 0, 2];
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at);
    const name = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + size);
    if (name === 'IHDR') {
      [w, h, kind] = [body.readUInt32BE(0), body.readUInt32BE(4), body[9]];
      if (body[8] !== 8 || body[12]) throw new Error('only plain 8 bit PNGs can be read');
    } else if (name === 'IDAT') data.push(body);
    at += size + 12;
  }
  const per = { 0: 1, 2: 3, 4: 2, 6: 4 }[kind];
  if (!per) throw new Error('PNGs with a palette cannot be read');
  const raw = zlib.inflateSync(Buffer.concat(data));
  const row = w * per;
  const all = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= per ? all[y * row + x - per] : 0;
      const b = y ? all[(y - 1) * row + x] : 0;
      const c = x >= per && y ? all[(y - 1) * row + x - per] : 0;
      const guess = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      all[y * row + x] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  const px = new Uint8Array(w * h * 3);
  for (let k = 0; k < w * h; k++) {
    for (let j = 0; j < 3; j++) px[k * 3 + j] = all[k * per + (per > 2 ? j : 0)];
  }
  return { w, h, px };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
