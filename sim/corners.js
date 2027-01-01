// Convex pieces the way the engine can stand them on something.
//
// For a contact the engine takes the face that points at the other thing, and of that face four corners: the first four
// in its list, next to each other. A box has no more. Of a disc of 48 sides they are a sliver of the rim, and the disc
// sinks into the floor on the other side, and into whatever it lies on. So no face may have more: four corners far apart
// stay where they are, and what lies outside them is bevelled by two degrees, as a face of its own with four corners,
// and so on. A disc of 100 mm loses 0.6 mm at its rim by that. Where it would take too much off a thin plate, the piece
// is cut in two instead.
//
//   standing(hull)    a Hull (world.js) → [points, …] for the engine, flat, m. Give a changed piece new points, not new
//                     numbers in the old ones: what was worked out for them is kept

import * as geometry from '../core/geometry.js';
import { sub, dot, cross, length, mul, add } from './world.js';

const FLAT = 0.9995;        // two triangles whose normals are closer than this (1.8 degrees) are one face to the engine
const BEVEL = 2.2 * Math.PI / 180;
const THIN = 0.4;           // of its thickness a face may step back that much
const NEVER = 0.0006;       // m that are nothing in any case: things rest half a millimetre inside each other anyway
const PLAIN = 0.0003;       // m a corner has to stand out, or half a percent of the piece if that is less. One nearly in line with its neighbours
                            // cannot be bevelled, there is nothing to turn it about: a face with six corners stays, and sinks

const MANY = 9, room = new Float64Array(3 * MANY);          // neighbours a corner has at most for every three of them to be asked in turn

const known = new WeakMap();

export function standing({ points }) {
  if (!known.has(points)) {
    const less = plain(points);
    known.set(points, bevelled(less.length >= 12 ? less : points));                  // of a sliver without a volume nothing is taken off
  }
  return known.get(points);
}

/** What standing() gives for these points is known already (made.js). */
export const settled = (points, list) => { known.set(points, list); };

/** The points without corners that hardly stand out of what the others span. */
function plain(points) {
  let left = rows(points);
  const least = Math.min(PLAIN, 0.005 * Math.max(...[0, 1, 2].map((k) => Math.max(...left.map((p) => p[k])) - Math.min(...left.map((p) => p[k])))));
  const before = left.length;
  for (let go = 0; go < 6; go++) {
    const solid = geometry.wasm().Manifold.hull(left.map((p) => mul(p, 1000)));
    const { v, i } = geometry.meshOf(solid), corners = rows(v).map((p) => mul(p, 0.001));
    solid.delete();
    const near = corners.map(() => new Set());
    for (let t = 0; t < i.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { near[i[t + a]].add(i[t + b]); near[i[t + b]].add(i[t + a]); }
    const low = corners.map((p, k) => [standsOut(p, [...near[k]].map((j) => corners[j]), least), k]).filter(([out]) => out < least).sort((x, y) => x[0] - y[0]);
    const gone = new Set(), kept = new Set();
    for (const [, k] of low) if (!kept.has(k)) { gone.add(k); for (const j of near[k]) kept.add(j); }
    if (!gone.size || corners.length - gone.size < 4) return corners.length < before ? Float32Array.from(corners.flat()) : points;
    left = corners.filter((_, k) => !gone.has(k));
  }
  return Float32Array.from(left.flat());
}

/** How far p stands out of what its neighbours span, m. Infinity if that is clearly more than `least`: which of two is the first to go is
 *  decided by the last digit, so those that may go are measured exactly. */
function standsOut(p, near, least) { return near.length <= MANY && outOfFew(p, near) > 1.05 * least + 1e-6 ? Infinity : outOfSolid(p, near); }

/**
 * Of a few neighbours every three are asked whether all the others lie on one side of them: then they are a face, and p stands
 * that far out of it. 0 when it takes a closer look: they lie in one plane, or three of them nearly in one line.
 */
function outOfFew(p, near) {
  const n = near.length, q = room;
  if (n < 4) return 0;
  let size = 0;
  for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) size = Math.max(size, Math.abs(q[3 * k + a] = (near[k][a] - p[a]) * 1000));
  const eps = 1e-6 * size;
  let far = 0, faces = 0, solid = false;
  for (let i = 0; i < n - 2; i++) for (let j = i + 1; j < n - 1; j++) {
    const ax = q[3 * i], ay = q[3 * i + 1], az = q[3 * i + 2], bx = q[3 * j] - ax, by = q[3 * j + 1] - ay, bz = q[3 * j + 2] - az;
    for (let k = j + 1; k < n; k++) {
      const cx = q[3 * k] - ax, cy = q[3 * k + 1] - ay, cz = q[3 * k + 2] - az;
      const x = by * cz - bz * cy, y = bz * cx - bx * cz, z = bx * cy - by * cx, l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-3 * size * size) return 0;
      let above = false, below = false;
      for (let m = 0; m < n && !(above && below); m++) {
        const s = ((q[3 * m] - ax) * x + (q[3 * m + 1] - ay) * y + (q[3 * m + 2] - az) * z) / l;
        if (s > eps) above = true; else if (s < -eps) below = true;
      }
      if (above || below) solid = true;
      if (above === below) continue;
      faces++;
      const out = -(ax * x + ay * y + az * z) / l * (above ? -1 : 1);
      if (out > far) far = out;
    }
  }
  return solid && faces >= 4 ? far / 1000 : 0;
}

function outOfSolid(p, near) {
  const solid = geometry.wasm().Manifold.hull(near.map((q) => mul(sub(q, p), 1000)));
  const { v, i } = geometry.meshOf(solid), at = rows(v);
  solid.delete();
  if (!i.length) {                                           // they lie in one plane
    const [a, b] = [sub(near[1], near[0]), near.slice(2).map((q) => sub(q, near[0])).sort((x, y) => length(y) - length(x))[0]];
    const n = cross(a, b), l = length(n);
    return l > 0 ? Math.abs(dot(sub(p, near[0]), n)) / l : 0;
  }
  let far = 0;
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [at[i[t]], at[i[t + 1]], at[i[t + 2]]], n = cross(sub(b, a), sub(c, a)), l = length(n);
    if (l > 1e-9) far = Math.max(far, -dot(a, n) / l / 1000);
  }
  return far;
}

function bevelled(points, depth = 0) {
  const solid = geometry.wasm().Manifold.hull(rows(points).map((p) => mul(p, 1000)));
  const { v, i } = geometry.meshOf(solid), corners = rows(v).map((p) => mul(p, 0.001));
  const back = corners.map(() => [0, 0, 0]);
  let changed = false, cut = null;
  for (const { n, ring } of faces(corners, i)) {
    if (ring.length <= 4) continue;
    changed = true;
    const four = spread(ring, corners), steps = stepsOf(ring, four, corners, n);
    for (const [k, step] of steps) back[k] = add(back[k], mul(n, -step));
    const tooMuch = Math.max(...steps.values()) > Math.max(NEVER, THIN * thickness(corners, n));
    if (tooMuch) cut ??= { n, a: corners[ring[four[0]]], b: corners[ring[four[2] ?? 1]] };
  }
  const halves = cut && depth < 2 ? inTwo(solid, cut) : null;
  solid.delete();
  if (halves) return halves.flatMap((half) => bevelled(half, depth + 1));
  return [changed ? Float32Array.from(corners.flatMap((p, k) => add(p, back[k]))) : points];
}

function inTwo(solid, { n, a, b }) {
  const across = cross(n, sub(b, a)), dir = mul(across, 1 / length(across));
  const halves = solid.splitByPlane(dir, dot(dir, a) * 1000);
  const out = halves.filter((h) => h.volume() > 1).map((h) => Float32Array.from(geometry.meshOf(h).v, (x) => x / 1000));
  for (const h of halves) h.delete();
  return out;
}

/** How far each corner of a face steps back: Map(corner → m). four: places in the ring that stay. */
function stepsOf(ring, four, corners, n) {
  const steps = new Map(ring.map((k) => [k, 0]));
  // Between two that are settled: the two in the middle make a face with them, and what is left lies outside that.
  const settle = (from, to, level) => {
    const between = to - from - 1;
    if (between < 1) return;
    const at = (k) => ring[k % ring.length], a = at(from), b = at(to), p = corners[a];
    const edge = sub(corners[b], p), long = length(edge), out = mul(cross(edge, n), 1 / long);
    const two = between <= 2 ? null : [from + 1 + Math.floor((between - 1) / 3), to - 1 - Math.floor((between - 1) / 3)];
    for (const k of two ?? [from + 1, to - 1]) {
      const d = sub(corners[at(k)], p), along = dot(d, edge) / long ** 2;
      steps.set(at(k), steps.get(a) * (1 - along) + steps.get(b) * along + dot(d, out) * Math.tan(level * BEVEL));
    }
    if (!two) return;
    settle(from, two[0], level + 1);
    settle(two[0], two[1], level + 1);
    settle(two[1], to, level + 1);
  };
  four.forEach((k, j) => settle(k, j + 1 < four.length ? four[j + 1] : four[0] + ring.length, 1));
  return steps;
}

const rows = (flat) => Array.from({ length: flat.length / 3 }, (_, k) => [flat[3 * k], flat[3 * k + 1], flat[3 * k + 2]]);

/** The flat faces of a convex mesh: { n, ring: its corners in order, against the clock seen from outside }. */
function faces(corners, index) {
  const list = [];
  for (let t = 0; t < index.length; t += 3) {
    const at = [index[t], index[t + 1], index[t + 2]], [a, b, c] = at.map((k) => corners[k]);
    const n = cross(sub(b, a), sub(c, a)), twice = length(n);
    if (twice > 1e-12) list.push({ n: mul(n, 1 / twice), twice, at });
  }
  list.sort((x, y) => y.twice - x.twice);
  const out = [];
  for (const { n, at } of list) {
    const same = out.find((f) => dot(f.n, n) > FLAT);
    if (same) for (const k of at) same.set.add(k);
    else out.push({ n, set: new Set(at) });
  }
  return out.map(({ n, set }) => ({ n, ring: around([...set], corners, n) }));
}

function around(ring, corners, n) {
  const mid = mul(ring.reduce((s, k) => add(s, corners[k]), [0, 0, 0]), 1 / ring.length);
  const first = sub(corners[ring[0]], mid), x = mul(first, 1 / length(first)), y = cross(n, x);
  const angle = (k) => { const d = sub(corners[k], mid); return Math.atan2(dot(d, y), dot(d, x)); };
  return ring.map((k) => [angle(k), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
}

/** Four places in a ring that lie far apart: the longest way across and the furthest from it on each side. */
function spread(ring, corners) {
  let a = 0, b = 0, far = -1;
  for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) {
    const d = length(sub(corners[ring[i]], corners[ring[j]]));
    if (d > far) [far, a, b] = [d, i, j];
  }
  const p = corners[ring[a]], along = sub(corners[ring[b]], p);
  const off = (k) => length(cross(along, sub(corners[ring[k]], p)));
  const furthest = (list) => list.reduce((s, k) => (s === null || off(k) > off(s) ? k : s), null);
  const places = ring.map((_, k) => k);
  return [a, furthest(places.slice(a + 1, b)), b, furthest([...places.slice(b + 1), ...places.slice(0, a)])]
    .filter((k) => k !== null).sort((x, y) => x - y);
}

function thickness(corners, n) {
  let lo = Infinity, hi = -Infinity;
  for (const p of corners) { const d = dot(p, n); lo = Math.min(lo, d); hi = Math.max(hi, d); }
  return hi - lo;
}
