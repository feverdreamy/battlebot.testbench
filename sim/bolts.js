// Bolts give one after another.
//
// loads.js works out what a joint as a whole carries. Its bolts don't share that evenly: a blow beside the middle of
// the row twists the plate about it, and the bolt on that side gets the most. It goes first, the others carry what it
// carried, and either the blow is over by then or they follow. So a plate that has been hit hangs by three screws, then
// by two at one corner, and then it is off.
//
//   giveWay(joint, edge, arm, share)   a joint that got `share` times what it holds. Returns how many bolts went,
//                                      or null when all of them did (the caller breaks the joint)
//   boltsLeft(joint)

import { add, sub, mul, dot, cross, length } from './world.js';

const AT_ONCE = 1.6;              // so far beyond what it holds nothing goes one by one
const HALF = 0.5;                 // of the twist is taken by whatever else holds the plate

export const boltsLeft = (joint) => (joint.pins ? joint.pins.length : joint.n);

/** arm: from the joint to where the blow landed, m, or null when it landed on another part. edge: loads.js, this joint's. */
export function giveWay(joint, edge, arm, share) {
  if (joint.type !== 'bolts' || !(joint.def?.bolts?.length > 1) || share > AT_ONCE) return null;
  joint.pins ??= joint.def.bolts.filter((b) => b.at).map((b) => mul(b.at, 0.001));
  const { pins } = joint, n = pins.length;
  if (n < 2) return null;
  const gone = Math.max(1, Math.ceil(n * (1 - 1 / share)));
  if (gone >= n) return null;
  const load = loadsOn(joint, edge, arm);
  const order = pins.map((at, i) => ({ at, i, load: load[i] })).sort((a, b) => b.load - a.load || a.i - b.i);
  joint.lost = [...(joint.lost ?? []), ...order.slice(0, gone).map((o) => o.at)];
  joint.pins = order.slice(gone).sort((a, b) => a.i - b.i).map((o) => o.at);
  joint.shearN *= (n - gone) / n;
  joint.tensileN *= (n - gone) / n;
  joint.at = middle(joint.pins);
  // What is left was stretched by the same blow.
  joint.tired = Math.min(1, joint.tired * 0.7 + 0.1);
  joint.a.machine.build++;
  return { gone, left: n - gone, at: order[0].at };
}

/** Share of its strength each bolt carries: the plain pull and shear, and what a blow beside the middle adds. */
export function loadsOn({ pins, shearN, tensileN }, { force, n }, arm) {
  const count = pins.length, c = middle(pins);
  const F = force, M = arm ? mul(cross(arm, F), HALF) : [0, 0, 0];
  const rows = pins.map((at) => sub(at, c));
  const sum = rows.reduce((s, r) => s + dot(r, r), 0) || 1e-9;
  const pull = dot(F, n), across = sub(F, mul(n, pull)), twist = dot(M, n), bend = sub(M, mul(n, twist));
  return rows.map((r) => {
    const shear = length(add(mul(across, 1 / count), mul(cross(n, r), twist / sum)));
    const tension = Math.max(0, Math.abs(pull) / count + dot(cross(bend, r), n) / sum);
    return Math.hypot(shear * count / shearN, tension * count / tensileN);
  });
}

const middle = (list) => mul(list.reduce(add, [0, 0, 0]), 1 / list.length);
