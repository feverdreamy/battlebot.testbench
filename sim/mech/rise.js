// Getting up. Poses for the joints, one after the other, found on the bench (search.js) for that one build and written into its
// design (design.mech.rise). Played with the motors it has: a mech that is too weak for them stays down. As soon as its
// weight is over its soles the balance takes over.
//
// A body whose builder gave no poses gets up by what it has learned at the bench (practice.js, ways.js), if it has found a way there.
//
//   rise: { back: [[seconds, { hip_l: rad, … }], …], front: […] }       joints that are not named go to their place in the neutral stance

import { clamp, lerp } from '../world.js';
import { onTheSpot } from './practice.js';
import { Way } from './ways.js';

const { max, min, abs, hypot } = Math;
const smooth = (s) => { s = clamp(s, 0, 1); return s * s * (3 - 2 * s); };

/** Lying on its back, its front or a side? */
export function lying(rot) {
  const nose = rot[6], left = rot[7];                                    // how far the front and the left side look up
  return abs(left) > 0.75 ? (left > 0 ? 'right' : 'left') : nose > 0 ? 'back' : 'front';
}

/** What its design knows about getting up from there. */
export function rowFor(mech) {
  const plan = mech.machine.robot.design?.mech?.rise, how = lying(mech.model.links[0].body.rot);
  return { how, keys: plan?.[how] ?? (how === 'left' || how === 'right' ? plan?.front ?? plan?.back : null) };
}

/** s that a mech may go through in its head in one fight, and at one time. */
const THOUGHT = { all: 40, once: 12 };                       // 160 and 24 made a hall wait two minutes for a mech that did not get up all the same
const holds = (ways) => ways.some((w) => w.holds >= 0.5);    // who knows ways that hold (practice.js, prove) may think twice as long: there it pays

/**
 * It thinks before it moves (practice.js, onTheSpot): which of the ways it has learned gets it up from how it lies now, with what is left of it? If none does it
 * looks for one, as long as THOUGHT lasts. first: { n, k }, the way it is on and how far.
 * other: it can press itself up over an edge as well (ground.js), so it does not look long. → { ways, pick, marks }, or null
 */
function think(mech, first = null, other = false) {
  const { machine, machine: { robot } } = mech, left = machine.links.some((l) => l.loose), known = mech.ways ?? robot.ways ?? [], more = holds(known) ? 2 : 1, seconds = min(more * THOUGHT.once, more * THOUGHT.all - (mech.thought ?? 0));
  if (!mech.alive() || seconds <= 0 || (!known.length && mech.thought)) return null;
  let plan = null;
  try { plan = onTheSpot(mech, known, { seed: 1 + Math.round(mech.thought ?? 0), seconds, first, tries: first || other ? 0 : 150 }); } catch (error) { console.error('getting up, on the spot:', error); }
  mech.thought = (mech.thought ?? 0) + (plan?.spent ?? seconds);
  if (plan?.pick) { mech.ways = plan.ways; return plan; }                 // what it has found is for this fight: the next one begins with what the design knows
  if (first || other) return null;
  const no = left ? 'with what is left of it we found no way to get up' : 'we found no way to get up from how it lies';
  if (mech.why) mech.why.stays = no;
  if (mech.toldNo !== no) mech.say(no);
  mech.toldNo = no;
  return null;
}

/** s of its box that one more thought may take at most: for whoever has to know how long that can hold up the fight (server/duelworker.js). */
export function mayThink(mech) {
  const known = mech.ways ?? mech.machine.robot.ways ?? [], more = holds(known) ? 2 : 1;
  return !mech.machine.robot.learned || !mech.alive() || (!known.length && mech.thought) ? 0 : max(0, min(more * THOUGHT.once, more * THOUGHT.all - (mech.thought ?? 0)));
}

/** Takes up what it has learned, from how it lies now. true: it is on its way (mech.way). Used by the balance on wheels and tracks (ground.js) as well. */
export function takeUp(mech, other = false) {
  const { robot } = mech.machine, plan = mech.chosen ? { ways: robot.ways, pick: mech.chosen } : robot.learned ? think(mech, null, other) : null, ways = mech.ways ?? robot.ways;
  mech.chosen = null;
  if (plan) return (mech.way = new Way(mech, plan.ways, plan.marks)).begin(plan.pick);
  if (!ways?.length || (other && robot.learned)) return false;
  if (mech.way?.ways !== ways) mech.way = new Way(mech, ways);
  return mech.way.begin();                                               // without a plan as well as it can: then it lies otherwise, and thinks again
}

export function startRise(mech) {
  if (mech.time < (mech.breath ?? 0)) return;
  const { how, keys } = rowFor(mech);
  if (keys && !(mech.machine.robot.ways && mech.vain)) {                 // its builder's poses first; after a try in vain what it has learned itself
    mech.rise = { keys, how, t: 0, k: 0, from: Float64Array.from(mech.model.q), tries: (mech.rise?.tries ?? 0) + 1 };
    mech.mode = 'rise';
    return;
  }
  if (takeUp(mech)) { mech.rise = { way: mech.way, how, t: 0 }; mech.mode = 'rise'; return; }
  if (mech.toldRise !== how) mech.say(`it lies on its ${how} and knows no way to get up from there`);
  mech.toldRise = how;
  mech.breath = mech.time + 0.5;
}

/** One tick of it. Returns true when the balance may take over. */
export function riseTick(mech, dt) {
  const soles = [...mech.feet.values()], on = soles.filter((f) => f.corners.filter((c) => c[2] < 0.012).length >= min(3, f.corners.length)).length, stands = mech.up > 0.6 && on === soles.length && mech.insideSoles() > 0.008;
  if (mech.rise.way) return byWay(mech, mech.rise, dt);
  const r = mech.rise, { model, motors, hi, lo } = mech, key = r.keys[r.k];
  mech.limitsNow({});
  r.t += dt;
  const joints = {}, s = key ? smooth(r.t / key[0]) : 1;
  model.links.slice(1).forEach(({ link }, i) => {
    const goal = key ? key[1][link.id] ?? mech.q0[i] : mech.q0[i], q = lerp(r.from[i], goal, s), most = max(hi[i], -lo[i]);
    if (motors[i]) joints[link.index] = { tau: 0, q, w: 0, kp: min(9 * most, 420), kd: min(0.28 * most, 14) };
  });
  mech.joints = joints;
  if (key && r.t >= key[0]) { r.k++; r.t = 0; r.from = Float64Array.from(model.q); if (key[1]) model.links.slice(1).forEach(({ link }, i) => { r.from[i] = key[1][link.id] ?? mech.q0[i]; }); }
  if (r.k >= 1 && (soles.length ? stands || balances(mech, soles) : mech.up > 0.9)) return true;                    // on tracks and wheels it only has to be upright
  if (r.k > r.keys.length || (r.k === r.keys.length && r.t > 0.6)) { mech.mode = 'down'; mech.tilted = 0; mech.vain = (mech.vain ?? 0) + 1; mech.say('did not get up'); }
  return false;
}

/**
 * On its feet, if only in a deep crouch: the trunk up, the weight over its soles and nearly still: from here the balance does better than any row of poses, which knows nothing of a body that
 * tips. A row often gets there two poses before its end and then falls over in the last one. A sole may still be tilted, and a foot in the air: it takes a step.
 */
function balances(mech, soles) {
  if (soles.length < 2 || mech.up < 0.7 || mech.model.com[2] < 0.55 * mech.facts.height || hypot(...mech.model.links[0].body.ang) > 1) return false;
  return soles.some((f) => f.corners.some((c) => c[2] < 0.012)) && mech.insideSoles() > 0.004;
}

/** The same by a way out of ways.js. true: it stands, or as good as that: at the end of its row the balance takes over. r: { way, how }. Used by the balance on wheels and tracks (ground.js) as well. */
export function byWay(mech, r, dt) {
  const { way } = r;
  let is = way.tick(dt);
  if (is === 'look') {                                                    // it came to lie otherwise than it thought: does it still go from here, or better another way?
    const plan = think(mech, { n: way.n0, k: way.k });
    if (plan) (r.way = mech.way = new Way(mech, plan.ways, plan.marks)).begin(plan.pick); else { way.marks = []; way.next(); }                               // on as it was, and another look after the next move
    is = r.way.tick(dt);
  }
  r.t = (r.t ?? 0) + dt;
  // what stands by itself on wheels, bands or its belly has made it as soon as it is upright, wherever its arms are
  if (is === 'up' || (mech.under.rules && mech.under.stands && mech.up > 0.94 && hypot(...mech.model.links[0].body.ang) < 1.5)) return true;
  if (is === 'on') return false;
  r.stuck = way.stuck();
  if (!way.sure && way.tries % 4 && way.again()) return false;
  mech.mode = 'down'; mech.tilted = 0; way.tries++;
  mech.breath = mech.time + (way.sure ? 0.1 : 0.4);                                          // limbs in, and still, before it tries again
  if (mech.why) mech.why.stays = `it did not get up from its ${r.how}${r.stuck ? `: ${r.stuck}` : ''}`;
  mech.say(`did not get up from its ${r.how}${r.stuck ? `: ${r.stuck}` : ''}`);
  return false;
}
