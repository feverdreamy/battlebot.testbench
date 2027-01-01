// The act of going to the store: up with empty hands, looking for what the agent has taken, into the crate with it, back down, the
// crate onto the bench. One act for a worker of the crew, like the others in crew/acts.js:
//   worker.do({ act: 'errand', trip, stock, basket, list, body, place, open })
//   list: [{ id, n }] what is wanted; more may be pushed as long as they are up there   stock: store.js   basket: crate.js
//   body(id): one of these as a thing of the bench: { node, piece: { size } } or null     place(): { p, q } where the crate goes on the bench
// act.hurry: the agent has gone on in the meantime. What is still missing goes into the crate at once, and they come back.
// While it runs, act.scene says where they are with it, for the camera (operator.js): leaving, shelves, part, crate, out, coming, putting
import { Quaternion, Vector3 } from 'three';
import { ACTS, carrying, gripsFor, letPart, partFor } from '../crew/acts.js';
import { crateThing } from './crate.js';
import { WAY } from './trip.js';

const UP = new Vector3(0, 0, 1), V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const AT_SHELF = 3.46, QUARTER = Math.PI / 2;                // y of somebody who stands in front of the shelves
const AROUND = [1.36, 1.24];                                 // before the right end of the bench
const PACE = { calm: 0.8, brisk: 1.25 };
const clock = (l) => l.job?.clock ?? 0, pace = (act) => (act.hurry ? PACE.brisk : PACE.calm);

function* errand(l, act, job) {
  const { trip, list } = act, { w } = l;
  try {
    yield* l.empty();
    yield Object.assign(() => act.stock, { patience: 60 });  // the page may still be loading the store
    yield* trip.free();
    act.scene = 'leaving';
    yield* trip.toStore(l, () => { act.scene = 'shelves'; });
    act.crate = act.stock.crateFor(trip.aisle);
    for (let k = 0; k < list.length; k++) yield* fetch(l, act, list[k]);
    act.closed = true;                                       // what is wanted from now on is another way up
    job.give('picked');
    yield* takeCrate(l, act);
    act.scene = 'out';
    yield* trip.toBench(l, () => { act.scene = 'coming'; });
    act.scene = 'putting';
    yield* putDown(l, act);
    job.give('fetched');
  } finally {
    if (!job.given.has('fetched ')) atOnce(l, act);
    act.scene = null; w.travel = null; w.figure.turnTo = null;
  }
}

// ---- in the store

// One kind of part: to its shelf, a look along the shelf, out with it, into the crate. If several are wanted, they come together
function* fetch(l, act, wanted) {
  const { trip, stock, crate } = act, { w } = l, recs = bodies(act, wanted), [rec] = recs;
  if (!rec) return;
  if (act.hurry) { for (const one of recs) into(act, one); return; }
  const { p, q, taken } = stock.find(trip.aisle, wanted.id);
  act.scene = 'shelves';
  // beside the part and half turned to the front, so that one sees who takes it, the hand and what it takes
  const side = act.side = p.x < -0.6 ? -1 : 1, stand = [p.x - side * 0.40, AT_SHELF, Math.min(1.42, Math.max(trip.low, p.z + 0.04))];
  yield* trip.walk(l, [[stand[0], AT_SHELF - 0.25], stand], { pace: pace(act), face: V(p.x + 0.35, p.y, p.z + 0.05) });
  act.scene = 'part'; act.at = p.clone();
  w.figure.turnTo = V(p.x + side * 0.7, AT_SHELF - 0.35, stand[2]);
  if (!act.hurry) { l.turnTo(V(p.x - side * 0.2, p.y, p.z + 0.02)); yield 0.7; }
  l.turnTo(p); yield 0.45;
  const { size } = rec.piece, held = partFor(l, { item: wanted.id, object: rec.node, from: p, fromTurn: q, size }), back = q.clone().invert();
  const grips = gripsFor(size, V(0, 0, -1).applyQuaternion(back), V().copy(w.figure.right).applyQuaternion(back));
  yield grips.L ? [l.grab('R', held, grips.R), l.grab('L', held, grips.L)] : [l.grab('R', held, grips.R)];
  taken(); held.hold(); l.part = held;
  held.to({ p: V(p.x, p.y - 0.30, p.z + 0.03), q }, { time: 0.6 + held.heft, straight: true });
  yield () => held.u > 0.85;
  if (!act.hurry) {                                          // turned over once in the hands: is it the right one?
    held.to((at, turn) => { carrying(l, held)(at, turn); turn.copy(q).premultiply(new Quaternion().setFromAxisAngle(UP, 0.5 * Math.sin(clock(l) * 2.2))); at.z += 0.05; }, { time: 0.4 });
    yield 1.1;
  }
  w.figure.turnTo = null;
  held.to(carrying(l, held), { time: 0.4 });
  const at = crate.p, there = act.basket.lay(rec), mine = V(at.x + there.p.x * 0.4, at.y + 0.44, at.z + 0.42);
  act.scene = 'crate';
  yield* trip.walk(l, [mine.toArray()], { pace: pace(act), face: at.clone() });
  const down = V().copy(there.p).add(at);
  l.turnTo(down);
  held.to({ p: V().copy(down).addScaledVector(UP, 0.16), q: there.q }); yield () => held.u > 0.92;
  held.to({ p: down, q: there.q }, { time: 0.35, straight: true }); yield () => held.u > 0.97;
  w.sound('clack', down, 0.5); w.figure.bump(0.6);
  letPart(l, held, crate.group);
  wanted.done = true;
  for (const one of recs.slice(1)) into(act, one);
  yield 0.2;
}

const bodies = (act, { id, n = 1 }) => Array.from({ length: n }, () => act.body(id)).filter(Boolean);

// It lies in the crate
function into({ basket, crate }, rec, { p, q } = basket.lay(rec)) {
  crate.group.add(rec.node); rec.node.position.copy(p); rec.node.quaternion.copy(q);
}

// ---- with the crate

const inFront = (figure) => (p, q) => {
  p.copy(figure.pos).addScaledVector(figure.forward, figure.radius + 0.15); p.z = figure.pos.z - figure.radius * 1.15;
  q.setFromAxisAngle(UP, figure.yaw - QUARTER);
};

function* takeCrate(l, act) {
  const { trip, crate } = act, { w } = l, { p } = crate;
  yield* trip.walk(l, [[p.x, p.y + 0.44, p.z + 0.36]], { pace: pace(act), face: p.clone() });
  trip.aisle.crate = null;                                   // the next one who comes finds a new one
  crate.group.removeFromParent(); w.crew.group.add(crate.group);
  l.loose = [...(l.loose ?? []), crate];
  const right = V(1, 0, 0).applyQuaternion(crate.q).dot(w.figure.right) > 0, [a, b] = right ? [crate.hold, crate.second] : [crate.second, crate.hold];
  yield [l.grab('R', crate, a), l.grab('L', crate, b)];
  w.sound('tap', p, 0.5);
  crate.to({ p: V(p.x, p.y, p.z + 0.13), q: crate.q }, { time: 0.45, straight: true });
  w.figure.bump(-0.7);
  yield () => crate.there;
  const front = inFront(w.figure), flip = new Quaternion().setFromAxisAngle(UP, right ? 0 : Math.PI);
  crate.to((at, q) => { front(at, q); q.multiply(flip); at.z += 0.006 * Math.sin(clock(l) * 8); }, { time: 0.6 });
  yield 0.4;
}

function* putDown(l, act) {
  const { trip, crate } = act, { w } = l;
  // Round the right end of the bench: there nothing is in the way, no wire, no mug and no lamp, and one sees them do it
  const { p: at, q } = act.place(), turn = q.clone();
  yield* trip.walk(l, [AROUND, [AROUND[0], at.y + 0.05, w.home.z + 0.10]], { pace: pace(act), face: at });
  yield Object.assign(() => w.figure.forward.x < -0.9, { patience: 1.5 });
  if (Math.abs(crate.q.dot(turn)) < 0.7) turn.multiply(new Quaternion().setFromAxisAngle(UP, Math.PI));
  if (crate.q.dot(turn) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
  l.turnTo(at);
  crate.to({ p: V(at.x, at.y, at.z + 0.09), q: turn }); yield () => crate.u > 0.95;
  crate.to({ p: at, q: turn }, { time: 0.3, straight: true }); yield () => crate.there;
  w.sound('clack', at, 1); w.figure.bump(0.9);
  l.letGo('R'); l.letGo('L');
  l.loose = (l.loose ?? []).filter((x) => x !== crate);
  act.landed(crate);
  yield 0.4;
  yield* trip.walk(l, [AROUND, [0.1, AROUND[1]], w.home.toArray()], { pace: pace(act), face: w.facing.clone() });
}

// Cut short: everything is where it would have been in the end, and they are at their bench
function atOnce(l, act) {
  const { trip, list, basket } = act, { w } = l;
  if (act.over) return;
  const old = act.crate, crate = old ?? crateThing(w.crew.group);
  if (old && trip.aisle.crate === old) trip.aisle.crate = null;
  l.letGo('R'); l.letGo('L');
  l.part?.leave(false); l.part = null;
  l.loose = (l.loose ?? []).filter((x) => x !== crate);
  Object.assign(act, { crate, over: true });
  // whatever was wanted and has no place in the crate yet
  const have = new Map();
  for (const rec of basket.slots.keys()) { have.set(rec.id, (have.get(rec.id) ?? 0) + 1); if (!rec.node.parent || rec.node.parent !== crate.group) into(act, rec, placeOf(basket, rec)); }
  for (const { id, n = 1 } of list) for (let k = have.get(id) ?? 0; k < n; k++) { const rec = act.body(id); if (rec) into(act, rec); }
  const { p, q } = act.place();
  crate.put(p, q);
  act.landed(crate);
  trip.home();
  w.figure.put(w.home, w.facing);
}
const placeOf = (basket, rec) => { const { at, q } = basket.slots.get(rec); return { p: V(at.x, at.y, at.z + basket.high / 2), q }; };

ACTS.errand = {
  run: errand, seconds: ({ list }) => 45 + list.length * 12, owes: () => [['picked'], ['fetched']],
  skip: (w, act) => atOnce(w.lanes[0], act),
};

// ---- coming and going

// Cut short: they are at their bench, the gate is shut, and the lift is free for the room above or below
function inAtOnce(w, act) { act.trip.home(); w.figure.put(w.home, w.facing); }

// Somebody moves in: down with the lift, through their gate, to their bench.  worker.do({ act: 'arrive', trip })
ACTS.arrive = {
  *run(l, act) {
    let there = false;
    act.scene = 'coming';
    try { yield* act.trip.moveIn(l, act.begun); there = true; } finally { act.scene = null; l.w.travel = null; if (!there) inAtOnce(l.w, act); }
  },
  seconds: () => 14, owes: () => [], skip: (w, act) => inAtOnce(w, act),
};

// … or leaves for good: through the gate and up with the lift
ACTS.depart = {
  *run(l, act) {
    yield* l.empty();
    act.scene = 'leaving';
    yield* act.trip.moveOut(l);
  },
  seconds: () => 14, owes: () => [], skip: () => {},
};
