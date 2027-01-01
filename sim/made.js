// What has to be worked out about a compiled machine before it can stand in the box: the faces of its thousand pieces, how
// the engine can stand them on something (corners.js), and what stands in the way of what (contactsOf in core/fastening.js).
// Of a large mech that is half a minute on a busy computer, and it comes out the same for every fight. So it is kept for as
// long as the compiled machine is, and goes along when that is sent to another thread.
//
//   hullOf(points)          a Hull of its own from the points of a compiled piece
//   stopsOf(items, find)    what find() gives, once for the items of a compiled robot
//   giveAlong(robot)        → the robot with what is known of it in `known`, plain data
//   takeOver(robot)         on the other side: from now on it is known here too

import { Hull } from './world.js';
import { standing, settled } from './corners.js';

const hulls = new WeakMap();                  // points of a compiled piece → the Hull made of them. Nobody gets this one, it would be bent
const stops = new WeakMap();                  // items of a compiled robot → what stands in the way of what

export function hullOf(source) {
  let kept = hulls.get(source);
  if (!kept) { kept = new Hull(source); delete kept.desc; hulls.set(source, kept); }
  return Object.assign(Object.create(Hull.prototype), kept, kept.ok && { planes: kept.planes.slice() });      // the faces move with the metal, in place (form.js)
}

export function stopsOf(items, find) {
  if (!stops.has(items)) stops.set(items, find());
  return stops.get(items);
}

const sources = (robot) => [...robot.items.flatMap((i) => i.hulls ?? []), ...robot.links.flatMap((l) => l.sweep?.hulls ?? [])];

export function giveAlong(robot) {
  const pieces = [];
  for (const source of new Set(sources(robot))) {
    const h = hulls.get(source);
    if (h) pieces.push(h.ok ? { source, points: h.points, planes: h.planes, stands: standing(h) } : { source });
  }
  return { ...robot, known: { stops: stops.get(robot.items) ?? null, pieces } };
}

export function takeOver(robot) {
  const { known } = robot;
  if (!known) return robot;
  delete robot.known;
  if (known.stops) stops.set(robot.items, known.stops);
  for (const { source, points, planes, stands } of known.pieces) {
    const h = Object.assign(Object.create(Hull.prototype), { ok: !!points });
    if (points) { Object.assign(h, { points, planes }).measure(); settled(points, stands); }
    hulls.set(source, h);
  }
  return robot;
}
