// The shapes that things touch by, once the fight has changed them.
//
// The engine collides convex pieces. A cut that is only drawn, and not in them, can hold nothing: with the pieces cut
// too, a tooth can stand in the slot it made, and a plate can hook into a torn edge.
//
//   cutHulls(item, tool)     takes a shape (Manifold, mm, the item's frame) off its pieces. true when they changed
//   hullsWithin(item, from)  the pieces of what is left of an item, out of the pieces it was made of
//
// Whoever changes item.hulls calls damage.refreshColliders(item) afterwards. item.body.shaped counts the changes: a
// tooth forgets the groove it remembers when the groove is in the shape.

import * as geometry from '../core/geometry.js';
import { Hull, sub, mul, dot, cross, length } from './world.js';

// The same for every size of machine: a big one costs a few pieces more, and MOST holds that down.
const NOTCH = 120;          // mm³. A notch smaller than this stays filled: nothing would hold in it
const CHIP = 40;            // mm³. A piece with less than this left is nothing to run into
const PIECES = 4;           // one piece of an item with a notch in it becomes this many at most
const MOST = 20;            // pieces of an item. With more its shape is taken from the solid again
const AGAIN = 14;           // and becomes this many

export function cutHulls(item, tool) {
  const box = tool.boundingBox(), bar = lengthways(tool);
  const next = [];
  let changed = false;
  for (const hull of item.hulls) {
    const near = [0, 1, 2].every((k) => hull.min[k] * 1000 < box.max[k] && hull.max[k] * 1000 > box.min[k]);
    const left = near ? without(hull, tool, bar) : null;
    if (!left) next.push(hull);
    else { next.push(...left); changed = true; }
  }
  if (!changed) return false;
  if (next.length) item.hulls = next.length > MOST ? made(geometry.convexPieces(item.solid, { most: AGAIN, points: 24 })) : next;
  item.body.shaped = (item.body.shaped ?? 0) + 1;
  return true;
}

/**
 * What is left of a convex piece: null when it is as good as whole. A tooth takes a slice of a ring, the same all along
 * its width. So what stands on either side of it stays convex, and between them there is a layer with a bay in it.
 */
function without(hull, tool, bar) {
  const whole = solidOf(hull), rest = whole.subtract(tool);
  const lost = whole.volume() - rest.volume();
  let out = null;
  if (lost >= CHIP / 2) {
    const round = rest.hull();
    if (round.volume() - rest.volume() < NOTCH || !bar) out = piecesOf(rest);
    else {
      const { axis, from, to } = bar, back = axis.map((x) => -x);
      const beside = [whole.trimByPlane(back, -from), whole.trimByPlane(axis, to)];
      const upper = rest.trimByPlane(axis, from), layer = upper.trimByPlane(back, -to);
      out = beside.filter((x) => x.volume() > CHIP).flatMap((x) => made([metres(x)]));
      if (layer.volume() > CHIP) out.push(...made(geometry.slabPieces(layer, axis, { most: PIECES })));
      for (const x of [...beside, upper, layer]) x.delete();
    }
    round.delete();
  }
  whole.delete();
  rest.delete();
  return out;
}

/** The axis along which a shape is the same all the way, and where it begins and ends on it. The shortest if there are several. */
function lengthways(tool) {
  const { v, i } = geometry.meshOf(tool), faces = [];
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [i[t], i[t + 1], i[t + 2]].map((k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]]);
    const n = cross(sub(b, a), sub(c, a)), l = length(n);
    if (l > 1e-3) faces.push(mul(n, 1 / l));
  }
  let best = null;
  const tried = [];
  for (const axis of faces) {
    if (tried.some((t) => Math.abs(dot(t, axis)) > 0.999)) continue;
    tried.push(axis);
    if (tried.length > 12) break;
    if (faces.some((n) => { const x = Math.abs(dot(n, axis)); return x > 0.02 && x < 0.98; })) continue;
    let from = Infinity, to = -Infinity;
    for (let k = 0; k < v.length; k += 3) {
      const x = v[k] * axis[0] + v[k + 1] * axis[1] + v[k + 2] * axis[2];
      from = Math.min(from, x);
      to = Math.max(to, x);
    }
    if (!best || to - from < best.to - best.from) best = { axis, from, to };
  }
  return best;
}

export function hullsWithin(item, from) {
  const out = [];
  for (const hull of from) {
    const whole = solidOf(hull), mine = whole.intersect(item.solid);
    out.push(...piecesOf(mine));
    whole.delete();
    mine.delete();
  }
  return out.length > MOST ? made(geometry.convexPieces(item.solid, { most: AGAIN, points: 24 })) : out;
}

function piecesOf(solid) {
  if (solid.volume() < CHIP) return [];
  const round = solid.hull(), filled = round.volume() - solid.volume();
  const list = filled < NOTCH ? [metres(round)] : geometry.convexPieces(solid, { most: PIECES, points: 24 });
  round.delete();
  return made(list);
}

const made = (list) => list.map((p) => new Hull(p)).filter((h) => h.ok);

function solidOf({ points }) {
  const out = [];
  for (let i = 0; i < points.length; i += 3) out.push([points[i] * 1000, points[i + 1] * 1000, points[i + 2] * 1000]);
  return geometry.wasm().Manifold.hull(out);
}

const metres = (solid) => Float32Array.from(geometry.meshOf(solid).v, (x) => x / 1000);
