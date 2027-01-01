// Parts as convex pieces, for everything that has to touch them.
//
//   convexPieces(solid, { most, points })   [Float32Array xyz… in METRES]
//   slabPieces(solid, axis, { most })       the same for something that is the same all along an axis, however small what
//                                           is missing: a layer with a groove in it (sim/shapes.js)
//
// The engine only knows convex shapes. What is hollow, forked or hooked has to stay so in pieces: a fork that is one hull
// lifts nothing, and a frame that is one hull can't be hooked. Most parts are plates: their outline is cut into convex
// areas in the plane, exactly, with a say in millimetres on how far a piece may stand over an edge. Everything else is
// sawn along its own faces until the pieces fill what the part fills.
//
// Holes and gaps that nothing in a box can get into (bolts, wires) are filled on purpose.

import { wasm, meshOf } from './geometry.js';

const STANDS = 1.2;        // mm a piece may stand over the true edge
const ARC = 0.16;          // on a round edge: share of the width of the gap (an arc in steps of about 70 degrees)
const ARC_MOST = 3.5;      // mm, and never more than this
const CROWD = 160;          // corners an outline may have before it is taken coarser
const GAP = 3;             // mm. Narrower slots are closed
const HOLE = 30;           // mm. Smaller holes are filled: most have a bearing or a shaft in them anyway
const PLATE = 0.004;       // how exactly a part has to be its outline times its thickness to need no second look
const NEARLY = 0.8;        // from this share on it is a plate with something taken off its edges and faces

export function convexPieces(solid, { most = 12, points = 40 } = {}) {
  const volume = solid.volume();
  if (!(volume > 0)) return [];
  const whole = solid.hull(), round = whole.volume();
  const one = [cornersOf(whole)];
  whole.delete();
  if (round - volume < 0.01 * volume) return ready(one, points);
  const pieces = asPlate(solid, volume, most) ?? sawn(solid, volume, most);
  return ready(pieces.length ? pieces : one, points);
}

const ready = (list, points) => list.map((p) => Float32Array.from(thinOut(p, points), (x) => x / 1000));

// ----------------------------------------------------------------------------------------------- plates

// The three ways a part can lie: which of its axes becomes z. Each is a turn, so nothing is mirrored.
const LIES = [
  { m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], back: ([x, y, z]) => [x, y, z] },
  { m: [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1], back: ([x, y, z]) => [y, z, x] },
  { m: [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1], back: ([x, y, z]) => [z, x, y] },
];

function asPlate(solid, volume, most) {
  let best = null;
  for (const lie of LIES) {
    const flat = solid.transform(lie.m), box = flat.boundingBox(), shadow = flat.project();
    const share = volume / (shadow.area() * (box.max[2] - box.min[2]));
    if (share < NEARLY || (best && share <= best.share)) { flat.delete(); shadow.delete(); continue; }
    best?.flat.delete();
    best?.shadow.delete();
    best = { lie, flat, box, shadow, share };
  }
  if (!best) return null;
  const out = layer(best, most).map((corners) => Float64Array.from(corners.flatMap(best.lie.back)));
  best.flat.delete();
  best.shadow.delete();
  return out;
}

/** Pieces of a plate that lies flat: [[x, y, z]…] each. */
function layer({ flat, box, shadow, share }, most) {
  const prisms = areasOf(shadow, most).map((area) => area.flatMap(([x, y]) => [[x, y, box.min[2]], [x, y, box.max[2]]]));
  // Chamfers, pockets and slopes: only as much of it as there is.
  return share > 1 - PLATE ? prisms : prisms.map((prism) => tight(prism, flat)).filter(Boolean);
}

export const slabPieces = (solid, axis, { most = 4, points = 24 } = {}) => ready(slab(solid, axis, most), points);

function slab(solid, axis, most) {
  const flat = upright(solid, axis), shadow = flat.project(), box = flat.boundingBox(), [x, y, z] = framed(axis);
  const out = layer({ flat, box, shadow, share: 0 }, most);
  flat.delete();
  shadow.delete();
  const back = (p) => [0, 1, 2].map((k) => p[0] * x[k] + p[1] * y[k] + p[2] * z[k]);
  return out.map((corners) => Float64Array.from(corners.flatMap(back)));
}

/** The solid turned so that an axis points up. */
function upright(solid, axis) {
  const [x, y, z] = framed(axis);
  return solid.transform([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1]);
}

function framed(z) {
  const k = z.map(Math.abs).indexOf(Math.min(...z.map(Math.abs))), e = [0, 1, 2].map((n) => (n === k ? 1 : 0));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const x = cross(e, z), l = Math.hypot(...x), u = x.map((c) => c / l);
  return [u, cross(z, u), z];
}

function tight(prism, solid) {
  const { Manifold } = wasm();
  const block = Manifold.hull(prism), mine = block.intersect(solid);
  block.delete();
  const out = mine.volume() > 1 ? trios(cornersOf(mine)) : null;
  mine.delete();
  return out;
}

/**
 * The outline of a shadow without what is too fine to matter: narrow gaps are closed, tiny steps are gone. What still has
 * very many corners, a saw blade of 120 teeth or a fine gear, is taken coarser: its valleys are filled, its tips stay. Joining
 * the areas below takes the square of the corners.
 */
function outline(shadow) {
  const box = shadow.bounds();
  const size = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]), narrow = Math.min(GAP, 0.05 * size) / 2, step = Math.min(0.2, size / 500);
  for (let go = 0; ; go++) {
    const by = Math.max(narrow, go && 0.005 * size * 2 ** go);
    const join = go ? 'Square' : 'Miter';                    // a mitre gives every valley back as it was
    const wide = shadow.offset(by, join, 2), closed = wide.offset(-by, join, 2), plain = closed.simplify(step * 2 ** go);
    const rings = plain.toPolygons().filter((r) => ringArea(r) > 0 || -4 * ringArea(r) / around(r) > HOLE);
    for (const x of [wide, closed, plain]) x.delete();
    if (go === 3 || rings.reduce((sum, r) => sum + r.length, 0) <= CROWD) return rings;
  }
}

/** Convex areas that together cover a shadow: polygons [[x, y]…], against the clock. */
function areasOf(shadow, most) {
  const rings = outline(shadow);
  const corners = rings.flat(), edges = rings.flatMap((r) => r.map((p, k) => [p, r[(k + 1) % r.length]]));
  const list = wasm().triangulate(rings).map((t) => against(t.map((i) => corners[i]))).filter((t) => ringArea(t) > 1e-3);
  return merged(list, edges, most, STANDS);
}

/** Joins neighbours for as long as the two together stand over no edge by more than they may, and until there are few enough. */
function merged(areas, edges, most, stands) {
  const list = areas.map((area) => ({ area, near: new Map() }));
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (neighbours(list[i].area, list[j].area)) meet(list[i], list[j]);

  function meet(a, b) {
    const both = hull2([...a.area, ...b.area]);
    const it = { a, b, both, ...overhang(both, edges) };
    // Of joints that cost nothing the one that makes the fullest shape goes first.
    it.cost = it.over + 1e-3 * (1 - (ringArea(a.area) + ringArea(b.area)) / ringArea(both));
    a.near.set(b, it);
    b.near.set(a, it);
  }

  for (;;) {
    let best = null;
    for (const a of list) for (const it of a.near.values()) if (!best || it.cost < best.cost) best = it;
    if (!best || (list.length <= most && best.over > stands)) break;
    const { a, b, both } = best, one = { area: both, near: new Map() };
    const around = new Set([...a.near.keys(), ...b.near.keys()].filter((x) => x !== a && x !== b));
    for (const x of around) { x.near.delete(a); x.near.delete(b); meet(one, x); }
    list.splice(list.indexOf(a), 1);
    list.splice(list.indexOf(b), 1, one);
  }
  return list.map((x) => x.area);
}

const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-6;
const neighbours = (a, b) => a.filter((p) => b.some((q) => same(p, q))).length > 1;

/**
 * How far a convex area stands over the edge of the plate, mm: the deepest bit of edge inside it. What bridges a round
 * edge counts for less, or every hole would need a dozen pieces round it.
 */
function overhang(area, edges) {
  const lines = area.map((p, k) => {
    const q = area[(k + 1) % area.length], x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y) || 1;
    return { nx: -y / l, ny: x / l, d: (-y * p[0] + x * p[1]) / l, l };                    // n·p > d inside
  });
  let over = 0;
  for (const [p, q] of edges) {
    let from = 0, to = 1;
    for (const { nx, ny, d } of lines) {
      const a = nx * p[0] + ny * p[1] - d - 1e-6, b = nx * q[0] + ny * q[1] - d - 1e-6;
      if (a < 0 && b < 0) { to = -1; break; }
      if (a < 0) from = Math.max(from, a / (a - b));
      else if (b < 0) to = Math.min(to, a / (a - b));
    }
    if (to <= from) continue;
    for (const s of [from, to]) {
      const x = p[0] + (q[0] - p[0]) * s, y = p[1] + (q[1] - p[1]) * s;
      let deep = Infinity, bridge = 0;
      for (const { nx, ny, d, l } of lines) { const e = nx * x + ny * y - d; if (e < deep) { deep = e; bridge = l; } }
      over = Math.max(over, deep <= Math.min(ARC * bridge, ARC_MOST) ? 0.3 * deep : deep);
    }
  }
  return { over };
}

const ringArea = (r) => r.reduce((s, [x, y], k) => { const [u, v] = r[(k + 1) % r.length]; return s + x * v - u * y; }, 0) / 2;
const around = (r) => r.reduce((s, [x, y], k) => { const [u, v] = r[(k + 1) % r.length]; return s + Math.hypot(u - x, v - y); }, 0);
const against = (r) => (ringArea(r) < 0 ? [...r].reverse() : r);

function hull2(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && turn(out.at(-2), out.at(-1), q) <= 1e-9) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

// ----------------------------------------------------------------------------------------------- everything else

const CUTS = 14;            // planes tried for one cut
const FULL = 0.03;          // share of the part that its pieces may fill too much

/**
 * Saws a solid along its own faces: always the piece that fills most of what is empty, there where that shrinks most.
 * What comes off as a layer, the same all along the way it was sawn (the four walls of a tub without its floor), needs
 * no more sawing: its outline is cut up like that of a plate.
 */
function sawn(solid, volume, most) {
  const pieceOf = (part, own, n = null) => {
    const hull = part.hull(), full = hull.volume(), extra = full - part.volume();
    const flat = !!n && extra > 0.004 * volume && fills(part, n) > 0.97;
    const out = { part, own, corners: cornersOf(hull), extra, left: flat ? 0.1 * extra : extra, along: flat ? n : null };
    hull.delete();
    return out;
  };
  const drop = (x) => { if (x.own) x.part.delete(); };
  const list = [pieceOf(solid, false)], done = [];
  const over = () => list.reduce((s, x) => s + x.left, 0) + done.reduce((s, x) => s + x.left, 0);
  while (list.length && list.length + done.reduce((s, x) => s + (x.along ? 4 : 1), 0) < most) {
    list.sort((p, q) => p.left - q.left);
    const worst = list.at(-1);
    if (over() < FULL * volume || worst.left < 0.004 * volume) break;
    list.pop();
    let best = null;
    for (const { n, d } of planesFor(worst)) {
      const [one, two] = worst.part.splitByPlane(n, d);
      const halves = [one, two].map((x) => (x.volume() > 1e-3 * volume ? pieceOf(x, true, n) : (x.delete(), null)));
      const gain = halves[0] && halves[1] ? worst.left - halves[0].left - halves[1].left : 0;
      if (gain > (best?.gain ?? 0.05 * worst.left)) { best?.halves.forEach(drop); best = { gain, halves }; }
      else halves.forEach((x) => x && drop(x));
    }
    if (!best) { done.push(worst); continue; }
    drop(worst);
    for (const x of best.halves) (x.along ? done : list).push(x);
  }
  const all = [...list, ...done], layers = all.filter((x) => x.along).length;
  const each = Math.max(4, Math.floor((most - all.length) / Math.max(layers, 1)) + 1);
  const out = all.flatMap((x) => (x.along ? slab(x.part, x.along, each) : [x.corners]));
  all.forEach(drop);
  return out;
}

/** How much of its shadow times its height a part fills, seen along an axis. */
function fills(part, axis) {
  const flat = upright(part, axis), shadow = flat.project(), box = flat.boundingBox();
  const share = part.volume() / (shadow.area() * (box.max[2] - box.min[2]));
  flat.delete();
  shadow.delete();
  return share;
}

/** Where a piece could be sawn: along flat faces that have more of it in front of them, and through its middle. */
function planesFor({ part, corners }) {
  const { v, i } = meshOf(part), found = new Map();
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3];
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z);
    if (l < 1e-6) continue;
    const n = [x / l, y / l, z / l], d = n[0] * v[a] + n[1] * v[a + 1] + n[2] * v[a + 2];
    const key = `${n.map((s) => Math.round(s * 40)).join()}|${Math.round(d * 2)}`;
    const it = found.get(key);
    if (it) it.area += l / 2; else found.set(key, { n, d, area: l / 2 });
  }
  const front = [...found.values()].filter(({ n, d }) => {
    for (let k = 0; k < corners.length; k += 3) if (n[0] * corners[k] + n[1] * corners[k + 1] + n[2] * corners[k + 2] > d + 0.5) return true;
    return false;
  }).sort((p, q) => q.area - p.area).slice(0, CUTS - 6);
  const box = part.boundingBox();
  for (let k = 0; k < 3; k++) {
    const n = [0, 1, 2].map((a) => (a === k ? 1 : 0));
    for (const s of [1 / 2, 1 / 3]) front.push({ n, d: box.min[k] + (box.max[k] - box.min[k]) * s });
  }
  return front;
}

// ----------------------------------------------------------------------------------------------- corners

const cornersOf = (solid) => meshOf(solid).v;
const trios = (flat) => Array.from({ length: flat.length / 3 }, (_, k) => [flat[3 * k], flat[3 * k + 1], flat[3 * k + 2]]);

/**
 * At most `most` corners of a convex shape. Starts with the ones that reach furthest and adds, a few at a time, those
 * that stand out most from the hull of the ones it has. Rounded edges have hundreds and lose next to nothing.
 */
function thinOut(corners, most) {
  if (corners.length / 3 <= most) return corners;
  const all = trios(corners), chosen = new Set();
  for (const d of FIRST) {
    let best = null, reach = -Infinity;
    for (const p of all) { const r = dot(p, d); if (r > reach + 1e-6) { reach = r; best = p; } }
    chosen.add(best);
  }
  while (chosen.size < most) {
    const out = facesOf([...chosen]).map(({ n, d }) => {
      let best = null, over = 0.02;
      for (const p of all) { const r = dot(p, n) - d; if (r > over) { over = r; best = p; } }
      return { best, over };
    }).filter((x) => x.best).sort((a, b) => b.over - a.over);
    if (!out.length) break;
    const before = chosen.size;
    for (const { best } of out.slice(0, 16)) if (chosen.size < Math.min(most, before + 7)) chosen.add(best);
    if (chosen.size === before) break;
  }
  return Float64Array.from([...chosen].flat());
}

const FIRST = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z])))
  .filter(([x, y, z]) => (x + y + z) % 2 !== 0);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The planes of the hull of some points: outward normal and distance. */
function facesOf(points) {
  const hull = wasm().Manifold.hull(points), { v, i } = meshOf(hull), out = [];
  hull.delete();
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [i[t], i[t + 1], i[t + 2]].map((k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    if (l > 1e-9) out.push({ n: n.map((x) => x / l), d: dot(n, a) / l });
  }
  return out;
}
