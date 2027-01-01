// What stands between a rotor and the thing its tooth would take.
//
// The engine moves in steps of 2 ms, so the tip of a tooth can be five millimetres under a plate before the plate has
// thrown it back. Whatever lies just under the plate is not touched by that. A tooth is held by the disc behind it: if
// metal stands on the straight line from the axle of the rotor to a wire, the tooth can't have been at that wire.
// Holes count as holes, because the line is tried against the real solids.
//
//   coverOf(machine, body, from, to, { spare, last }) → the item in between, or null
//     from, to   m, frame of the body
//     spare      an item that doesn't count: the one that carries what is looked for
//     last       the item that was in between the last time: it is tried first
//   nearestOn(path, p) → the point of a line of points that is nearest to p

import { sub, mul, length, dot, clamp } from './world.js';

const SHORT = 0.0015;             // m before its aim at which the line ends: a wire lies on what carries it

const solidOf = (item) => item.solid && !item.def.sticker && !item.shredded;

export function coverOf(machine, body, from, to, { spare = null, last = null } = {}) {
  const way = sub(to, from), far = length(way);
  if (far < 2 * SHORT) return null;
  const a = mul(from, 1000), b = mul(sub(to, mul(way, SHORT / far)), 1000);
  const blocks = (item) => item !== spare && item.body === body && solidOf(item) && !missesBox(item.def, a, b)
    && !machine.spinOf(item, body) && item.solid.rayCast(a, b).length > 0;
  if (last && blocks(last)) return last;
  for (const item of body.items) if (item !== last && blocks(item)) return item;
  return null;
}

/** The line a…b passes outside the box of the item, for certain. */
function missesBox({ min, max }, a, b) {
  if (!min || !max) return false;
  return [0, 1, 2].some((k) => (a[k] < min[k] && b[k] < min[k]) || (a[k] > max[k] && b[k] > max[k]));
}

export function nearestOn(path, p) {
  let best = path[0], least = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i], along = sub(path[Math.min(i + 1, path.length - 1)], a);
    const f = clamp(dot(sub(p, a), along) / Math.max(dot(along, along), 1e-9), 0, 1);
    const q = a.map((x, k) => x + f * along[k]), d = length(sub(q, p));
    if (d < least) { least = d; best = q; }
  }
  return best;
}
