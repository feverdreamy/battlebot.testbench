// What one thing leaves in another when it is pushed in: worked out from its real shape, whatever that is. A spike, a knife,
// the teeth of a bucket and the flat of a jaw all go through the same sum.
//
//   wayIn(p, dir)                  a frame at a place in the world (m) with z along dir, into whatever gives way
//   seenBy(place, way)             the same frame as an item sees it, mm. place: Damage.frameOf(item)
//   tipOf(item, f, L)              how the tool widens behind the place where it touches: sections at rising depth, or null when
//                                  there is nothing of it there. L: scaleOf(…).L
//   resist(tip, material, thick)   → { x, F, W }: N that it takes to hold it so deep, J to get it there. thick: mm of wall in its way
//   depthAt(table, { N } | { J })  → mm
//   printOf(tool, tip, f, g, x, L) the solid that is pushed out, in the frame of the wall: the tool itself, x mm in. f, g: tool and wall
//   thickAt(item, g)               mm of the wall that is in its way
//
// Pressure on whatever stands across the way: 9.81 H for a flat face, less for a face that slants (core/edge.js wedge), and
// friction on the sides. A wall gives way as a whole once the ring round the tool is sheared (metal) or torn (rubber).

import * as geometry from '../core/geometry.js';
import * as Edge from '../core/edge.js';
import { sub, mul, dot, addScaled, cross, normalize, perpendicular } from './world.js';

const DEPTHS = [0.15, 0.4, 0.8, 1.5, 2.5, 4, 6, 9, 13, 19, 28, 40, 60];           // mm, times L
const ROUND = 14;                 // mm to either side that belong to the place where it touches, times L
const SHEAR = 0.58;               // of the strength of a metal, across

export function wayIn(p, dir) {
  const z = normalize(dir), x = perpendicular(z);
  return { x, y: cross(z, x), z, o: p };
}
export const seenBy = (place, { x, y, z, o }) => ({ x: place.dir(x), y: place.dir(y), z: place.dir(z), o: mul(place.point(o), 1000) });

// Manifold wants a frame column by column.
const into = ({ x, y, z, o }) => [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, o), -dot(y, o), -dot(z, o), 1];
const outOf = ({ x, y, z, o }) => [...x, 0, ...y, 0, ...z, 0, ...o, 1];

/** The part of a solid round the place where it touches, seen along the way in: z = 0 at the place, + is further in. */
function lump(solid, f, back, L, ahead = 1) {
  const r = ROUND * L, { Manifold } = geometry.wasm();
  const cube = Manifold.cube([2 * r, 2 * r, back + ahead * L], false), box = cube.translate([-r, -r, -back]);
  const turned = solid.transform(into(f)), out = turned.intersect(box);
  cube.delete(); box.delete(); turned.delete();
  return out;
}

const areaOf = (loops) => Math.abs(loops.reduce((s, l) => s + l.reduce((a, [x, y], k) => { const [u, v] = l[(k + 1) % l.length]; return a + x * v - u * y; }, 0) / 2, 0));
const roundOf = (loops) => loops.reduce((s, l) => s + l.reduce((a, [x, y], k) => { const [u, v] = l[(k + 1) % l.length]; return a + Math.hypot(u - x, v - y); }, 0), 0);

export function tipOf(item, f, L = 1) {
  if (!item?.solid || item.solid.isEmpty()) return null;
  const piece = lump(item.solid, f, DEPTHS.at(-1) * L, L);
  if (piece.isEmpty()) { piece.delete(); return null; }
  const top = piece.boundingBox().max[2];
  if (top < -3 * L) { piece.delete(); return null; }                               // the engine meant another place
  const at = [{ x: 0, A: 0, P: 0 }];
  for (const deep of DEPTHS) {
    const cut = piece.slice(top - deep * L), loops = cut.toPolygons();
    cut.delete();
    const last = at.at(-1);
    at.push({ x: deep * L, A: Math.max(last.A, areaOf(loops)), P: Math.max(last.P, roundOf(loops)) });      // the hole stays as wide as the widest part so far
  }
  piece.delete();
  // How long the line is on which it touches first: none at a point, all of it along an edge.
  at[0].P = Math.min(at[1].P, Math.max(0, at[1].P - (at[2].P - at[1].P) * at[1].x / (at[2].x - at[1].x)));
  return { at, top, edge: sharpAt(item, addScaled(f.o, f.z, top), L) };
}

/** How round its corner is where it touches: of the nearest edge or tip that somebody has measured, or as the saw left it. */
export function sharpAt(item, q, L = 1) {
  let best = null, least = 4 * L;
  const look = (e, d) => { if (d < least) { least = d; best = e; } };
  for (const e of item.def.edges ?? []) {
    const path = e.path ?? [e.a, e.b];
    for (let k = 1; k < path.length; k++) look(e, toLine(q, path[k - 1], path[k]));
  }
  for (const e of item.def.points ?? []) look(e, Math.hypot(...sub(q, e.at)) - 1);
  const known = best && item.blunt?.get(best);
  return { radius: Edge.MADE.cut, angle: 90, how: 'as cut', of: best, ...best, ...(known ? { radius: known.radius } : null) };
}

const toLine = (p, a, b) => {
  const d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / Math.max(1e-9, dot(d, d))));
  return Math.hypot(...sub(p, addScaled(a, d, t)));
};

export function resist({ at, edge }, m, thick = Infinity) {
  const p = Edge.PRESSURE * m.hardness, r = edge.radius, half = Math.cos(Math.min(edge.angle ?? 90, 170) / 2 * Math.PI / 180);
  const out = [{ x: 0, F: 0, W: 0 }];
  let face = 0, sides = 0;
  for (let k = 1; k < at.length; k++) {
    const { x, A, P } = at[k], dx = x - at[k - 1].x, dA = A - at[k - 1].A, round = (P + at[k - 1].P) / 2;
    const c = Edge.wedge(2 * Math.atan(dA / Math.max(round * dx, 1e-6)) * 180 / Math.PI);                 // how its faces slant here. A blunt end: 180
    face += c * dA;
    sides += c * Edge.MU * round * dx;
    // The blunt nose runs along whatever is long and thin about it. A round point has it in its section already
    const line = Math.sqrt(Math.max(0, P * P - 4 * Math.PI * A));
    let F = p * (face + sides + r * half * line + Math.PI * r * r);
    const ring = Edge.soft(m) ? Edge.slice({ radius: r, angle: edge.angle ?? 90 }, m).push * P / 2 : SHEAR * (m.uts ?? 100) * Math.min(thick, 1e4) * P;
    F = Math.min(F, ring);
    const last = out.at(-1);
    out.push({ x, F: Math.max(F, last.F), W: last.W + (F + last.F) / 2 * dx / 1000 });
  }
  return out;
}

/** Between the depths it was worked out for, both grow like a power of the depth. */
export function depthAt(table, { N = null, J = null }) {
  const key = N === null ? 'W' : 'F', want = N ?? J;
  if (!(want > 0)) return 0;
  for (let k = 1; k < table.length; k++) {
    const a = table[k - 1], b = table[k];
    if (b[key] < want) continue;
    if (!(a[key] > 0)) return b.x * (want / b[key]) ** (key === 'W' ? 0.6 : 1);
    if (b[key] <= a[key]) return b.x;
    return a.x * (b.x / a.x) ** (Math.log(want / a[key]) / Math.log(b[key] / a[key]));
  }
  return table.at(-1).x;
}
export function workAt(table, x) {
  for (let k = 1; k < table.length; k++) {
    const a = table[k - 1], b = table[k];
    if (b.x >= x) return a.W + (b.W - a.W) * ((x - a.x) / (b.x - a.x));
  }
  return table.at(-1).W;
}

export function printOf(tool, tip, f, g, x, L = 1) {
  const piece = lump(tool.solid, f, x + 3 * L, L);
  const pushed = piece.translate([0, 0, x - tip.top]), out = pushed.transform(outOf(g));                    // its foremost point stands x behind the face
  piece.delete();
  pushed.delete();
  return out;
}

export function thickAt(item, { o, z }) {
  if (!item?.solid) return Infinity;
  const from = addScaled(o, z, -2), hits = item.solid.rayCast(from, addScaled(o, z, 400));
  const far = (h) => dot(sub([...h.position], from), z), first = hits.find((h) => h.crossing > 0), last = hits.find((h) => h.crossing < 0 && (!first || far(h) > far(first) + 0.05));
  return last ? far(last) - (first ? far(first) : 2) : Infinity;
}
