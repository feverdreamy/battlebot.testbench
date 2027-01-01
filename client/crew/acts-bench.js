// More acts, for a robot that is being built: drilling holes in it, turning it over, undoing its screws, fetching parts on a tray.
// They are written like those in acts.js and join them in ACTS. Metres in the scene, Z up.
import { Quaternion } from 'three';
import { ACTS, carrying, gripsFor, letPart, partFor, pickUp } from './acts.js';
import { between, clamp, lerp, smooth, Thing, V, vec } from './motion.js';
import { rests } from './acts-near.js';
import { screw } from './tools.js';

const UP = V(0, 0, 1), DOWN = V(0, 0, -1), X = V(1, 0, 0);
const quat = (q) => (q == null ? new Quaternion() : q.isQuaternion ? q.clone() : new Quaternion(...q));
const dirOf = (one) => (vec(one.dir) ?? DOWN.clone()).normalize();

// The other hand lies flat on the work, a little to the side, and holds it down. For the next hole close by it stays where it is
const NEXT = 0.045;
function steady(l, at, side = 'L', away = 0.10) {
  const { w } = l, f = w.figure, { space } = w.crew, s = side === 'R' ? 1 : -1, before = l.steadied;
  if (before && before.act === l.gestureKey && before.side === side && before.at.distanceTo(at) < NEXT) return before.hand;
  const p = V().copy(at).addScaledVector(f.right, s * away).addScaledVector(f.forward, -0.015);
  p.z = (space ? Math.max(at.z, topOf(space, p)) : at.z) + 0.006;
  const up = V().copy(f.forward).addScaledVector(f.right, -s * 0.25).addScaledVector(DOWN, 0.15), n = (before?.n ?? 0) + 1;
  const hand = { [side]: { ph: `steady ${n}`, at: p, flat: 0, up, palm: DOWN, pose: 'flat', stiff: true, touch: 1 } };
  l.steadied = { act: l.gestureKey, side, at: V().copy(at), hand, n };
  return hand;
}

// The height of whatever lies uppermost at this place, seen from above
function topOf(space, p) {
  const q = V().copy(p);
  for (q.z = p.z + 0.25; q.z > p.z - 0.1; q.z -= 0.005) if (space.at(q)) return q.z + 0.005;
  return p.z;
}

// { points: [{ at, dir, d }] }     'drilled' { index }
function* drill(l, act, job) {
  const { w } = l, list = act.points, f = w.figure;
  if (l.part) yield* l.setDown();
  if (l.grasp.L) yield* l.putAway('L');
  yield* l.near(vec(list[0].at), { dir: vec(list[0].dir), wait: false });
  const tool = yield* l.take('R', 'driver');
  for (let i; (i = job.take()) !== undefined;) {
    const one = list[i], at = vec(one.at), dir = dirOf(one), pose = l.stand(at, dir, {}), left = steady(l, at);
    let deep = -0.028, shake = 0;
    l.turnTo(at);
    tool.to((p, q) => { const j = 0.0007 * Math.sin(shake * 80); p.copy(pose.p).addScaledVector(dir, deep); p.x += j; p.y -= j; q.copy(pose.q); });
    while (tool.u < 0.95) yield left;
    tool.turning = 46; l.grasp.R.trigger = 1;
    w.sound('whirr', at, 0.9);
    const chips = V().copy(dir).negate();
    for (let t = 0, T = 0.62; t < T;) {
      const dt = yield left, u = t / T;
      t += dt; shake += dt;
      deep = u < 0.25 ? lerp(-0.028, 0, smooth(0, 0.25, u)) : u < 0.8 ? 0.004 * smooth(0.25, 0.8, u) : lerp(0.004, -0.026, smooth(0.8, 1, u));
      if (u > 0.25 && u < 0.8 && Math.random() < dt * 34) w.fx.sparks(at, chips, 1, { speed: 0.5, wide: 0.9, colour: '#d9dce0', size: 0.0011, floor: act.floor });
      f.squint = 0.3;
    }
    tool.turning = 0; l.grasp.R.trigger = 0.35;
    job.give('drilled', { index: i });
  }
}

// The screws come out one after the other: the driver runs backwards and the other hand waits beside it and takes them.
// { points: [{ at, dir, size, length }] }     'unscrewed' { index } when one comes loose
function* undo(l, act, job) {
  const { w } = l, list = act.points;
  if (l.part) yield* l.setDown();
  if (l.grasp.L) yield* l.putAway('L');
  yield* l.near(vec(list[0].at), { dir: vec(list[0].dir), wait: false });
  const tool = yield* l.take('R', 'driver'), palm = V();
  const { forward, right } = w.figure;
  let screwNo = 0;                                               // the hand goes to the next screw, it does not jump there
  const cup = (at) => {
    const up = V().copy(forward).addScaledVector(right, 0.5), palm = V(0, 0, 1).addScaledVector(right, 0.55);
    return { L: { ph: `cup ${screwNo}`, at, flat: 0.05, up, palm, pose: 'cup', stiff: true, touch: 1 } };
  };
  let had = 0;
  try {
    for (let i; (i = job.take()) !== undefined;) {
      const one = list[i], at = vec(one.at), dir = dirOf(one), long = (one.length ?? 12) / 1000, down = l.stand(at, dir, {}), turn = new Quaternion().setFromUnitVectors(V(0, 0, -1), dir);
      screwNo = i;
      palm.copy(at).addScaledVector(dir, -long - 0.055).addScaledVector(w.figure.right, -0.075);
      l.turnTo(at);
      tool.to(l.stand(at, dir, { back: 0.03 }));
      while (tool.u < 0.93) yield cup(palm);
      tool.to(down, { time: 0.1, straight: true });
      while (!tool.there) yield cup(palm);
      const thing = w.loose(l, 'screw', screw(one.size ?? 4, one.length ?? 12)), spin = new Quaternion();
      job.give('unscrewed', { index: i });
      tool.turning = -34; l.grasp.R.trigger = 1;
      w.sound('whirr', at, 0.7);
      for (let u = 0; u < 1;) {
        u = Math.min(1, u + (yield cup(palm)) / 0.34);
        const rise = V().copy(at).addScaledVector(dir, -(long + 0.012) * u);
        thing.put(rise, turn.clone().multiply(spin.setFromAxisAngle(UP, -u * 18)));
        tool.put(V().copy(down.p).addScaledVector(dir, -(long + 0.012) * u), down.q);
      }
      tool.turning = 0; l.grasp.R.trigger = 0.35;
      // it hangs on the tip and is dropped into the palm
      const over = V().copy(palm).addScaledVector(UP, 0.03), from = tool.p.clone();
      for (let t = 0; t < 0.16;) {
        t += yield cup(palm);
        const p = V().lerpVectors(from, over, smooth(0, 0.16, t));
        tool.put(p, down.q);
        thing.put(p.addScaledVector(dir, 0.004), thing.q);
      }
      w.forget(l, thing);
      w.sound('rattle', palm, 0.25);
      had++;
    }
    if (had) {
      const tin = w.box.screws(V()).addScaledVector(UP, 0.07);
      for (let t = 0; t < 0.55;) t += yield { L: { ph: 'tin', at: tin, flat: 0.05, up: V().copy(w.figure.forward), palm: V(0, 0, -1).addScaledVector(w.figure.right, 0.4), pose: 'cup', touch: 1 } };
      w.sound('rattle', tin, 0.6);
    }
  } finally { for (const x of [...(l.loose ?? [])]) w.forget(l, x); }
}

// Tries whether screws are tight: the key goes on each of them for a short pull. No new screws
function* check(l, act, job) {
  const { w } = l, list = act.points;
  if (l.part) yield* l.setDown();
  if (l.grasp.L) yield* l.putAway('L');
  yield* l.near(vec(list[0].at), { wait: false });
  const tool = yield* l.take('R', 'hexkey'), spin = new Quaternion();
  for (let i; (i = job.take()) !== undefined;) {
    const one = list[i], at = vec(one.at), dir = dirOf(one), z = V().copy(dir).negate(), base = l.stand(at, dir, {}), left = steady(l, at);
    let a = 0, up = 0.03;
    l.turnTo(at);
    tool.to((p, q) => { p.copy(base.p).addScaledVector(z, up); q.copy(spin.setFromAxisAngle(z, a)).multiply(base.q); });
    while (tool.u < 0.95) yield left;
    for (let t = 0; t < 0.62;) {
      t += yield left;
      up = 0.03 * (1 - smooth(0, 0.14, t));
      a = -0.5 * smooth(0.16, 0.4, t) + 0.2 * smooth(0.42, 0.6, t);
    }
    w.sound('click', at, 0.5);
    w.figure.bump(0.3);
    job.give('checked', { index: i });
    for (let t = 0; t < 0.14;) { t += yield left; up = 0.03 * smooth(0, 0.14, t); }
  }
}

// Turns something large over, or tips it up: both hands at its sides, lifted, round, and down again.
// { object, at: the middle it turns about, wide: how far apart the hands are, path(u) → { p, a } where the middle is and how far it has turned }
function* turnOver(l, act, job) {
  const { w } = l, f = w.figure, path = (u) => { const { p, a } = act.path(u); return { p: vec(p), a }; };
  const start = path(0), T = act.seconds ?? 1.7, q = new Quaternion(), back = new Quaternion();
  yield* l.empty();
  yield* l.near(start.p);
  const part = new Thing(w.crew.group, 'the robot'), home = act.object.parent, side = f.right.x > 0 ? 1 : -1;
  part.put(start.p, q.identity());
  part.size = V(act.wide, 0.1, 0.1);
  part.object = act.object;
  const put = (u) => { const { p, a } = path(u); part.put(p, q.setFromAxisAngle(X, a)); return a; };
  // the hands sit on the axis, so they need not go round with it: they only bend at the wrist
  const hold = (s) => ({ how: 'flat', at: V(s * act.wide / 2, 0, 0), up: V(0, -0.85, -0.5), palm: V(-s, 0, 0), along: 0.12, pose: 'cup' });
  const bend = (u, a) => {
    for (const [k, s] of [['R', side], ['L', -side]]) {
      const up = V(0, -0.85, lerp(-0.5, 0.35, Math.sin(Math.PI * u))).applyQuaternion(back.setFromAxisAngle(X, -a));
      if (l.grasp[k]) l.grasp[k].hold = { ...hold(s), up };
    }
  };
  // it stands by itself again before anybody is told: whoever hears of it puts it where it belongs, to the hair
  let over = false;
  const standing = (cut) => {
    if (over) return;
    over = true;
    if (!cut) put(1);
    part.group.updateMatrixWorld(true);
    home.attach(act.object);
    job.give('turned');
  };
  try {
    l.turnTo(start.p);
    yield [l.grab('R', part, hold(side)), l.grab('L', part, hold(-side))];
    part.group.updateMatrixWorld(true);
    part.group.attach(act.object);
    job.give('lifted');
    f.bump(-0.6);
    for (let t = 0; t < T;) {
      t += yield;
      const u = smooth(0, 1, clamp(t / T, 0, 1));
      bend(u, put(u));
      l.turnTo(part.p);
    }
    standing(false);
    w.sound('clack', part.p, 0.9);
    f.bump(0.9);
    yield 0.14;
  } finally {
    standing(true);                                        // stopped half way: it is left as it is
    l.letGo('R'); l.letGo('L');
    part.remove();
  }
  yield 0.08;
}

// Takes a tray (or the first thing) off a shelf and puts things on it. { object, at: the place on the shelf, size, more: how many more times a hand goes there }
// 'picked' when it is in the hands, 'added' { index } for every other time
function* gather(l, act, job) {
  const { w } = l, f = w.figure, shelf = vec(act.at);
  l.turnTo(shelf);
  let { part } = l;
  if (!part || (act.object && part.object !== act.object)) {
    if (part && act.instead === part.object) letPart(l, part, false);          // an empty tray goes back on the shelf
    yield* l.empty();
    act.object.visible = false;
    part = partFor(l, { ...act, from: shelf });
    const to = V().copy(shelf).sub(f.pos).setZ(0).normalize(), local = V().copy(DOWN).applyQuaternion(part.q.clone().invert());
    const grips = gripsFor(part.size, local, V().copy(f.right).applyQuaternion(part.q.clone().invert()));
    yield grips.L ? [l.grab('R', part, grips.R), l.grab('L', part, grips.L)] : [l.grab('R', part, grips.R)];
    act.object.visible = true;
    part.hold();
    l.part = part;
    job.give('picked', { held: part.group });
    w.sound('tap', shelf, 0.5);
    part.to({ p: V().copy(shelf).addScaledVector(to, -0.12).addScaledVector(UP, 0.03), q: part.q }, { time: 0.25, straight: true });
    yield 0.2;
  } else job.give('picked', { held: part.group });
  part.to(carrying(l, part), { time: 0.45 });
  yield 0.3;
  const grip = l.grasp.R;
  for (let i = 0; i < (act.more ?? 0); i++) {
    const there = V().copy(shelf).add(V(between(-0.1, 0.1), 0, between(-0.05, 0.16))), over = () => part.point([between(-0.02, 0.02), 0, 0.05]);
    l.letGo('R');
    for (let t = 0; t < 0.36;) {
      l.turnTo(there);
      t += yield { R: { ph: `reach ${i}`, at: there, tip: 2, up: V().copy(there).sub(f.pos).normalize(), palm: DOWN, pose: 'pinch' } };
    }
    const drop = over();
    for (let t = 0; t < 0.34;) {
      l.turnTo(drop);
      const up = V(0, 0, -1).addScaledVector(f.forward, 0.6), palm = V().copy(f.right).negate();
      t += yield { R: { ph: `drop ${i}`, at: drop, tip: 2, up, palm, pose: 'pinch' } };
    }
    job.give('added', { index: i });
    w.sound('tap', drop, 0.5);
  }
  if (act.more && grip && l.part === part) { l.grasp.R = null; yield* l.grab('R', part, grip.hold); }
}

// Has a good look at something: lifts it before the eyes, turns it there, and lays it back. { object, from, fromTurn, size, seconds }
function* examine(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 2.4, from = vec(act.from), home = quat(act.fromTurn);
  if (l.part) yield* l.setDown();
  const part = yield* pickUp(l, act, job, DOWN, home), spin = new Quaternion(), lean = new Quaternion(), parent = act.leave ?? undefined;
  let k = 0;
  try {
    const wide = Math.min(0.12, part.size.length() * 0.35), chest = (p) => p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.35 + wide).addScaledVector(f.up, -f.radius * 0.62 - wide * 0.4), by = V().copy(w.inView(chest(V())));
    part.to((p, q) => {
      chest(p).add(by);
      q.copy(spin.setFromAxisAngle(UP, 0.75 * Math.sin(k * 5.2))).multiply(lean.setFromAxisAngle(f.right, 0.95 + 0.35 * Math.sin(k * 3.1))).multiply(home);
    }, { time: 0.55 });
    for (let t = 0; t < T && !act.hurry;) { t += yield; k = t / T; l.turnTo(part.p); }        // hurry: they are wanted elsewhere, it goes back at once
    job.give('seen');
    if (act.keep) return;
    part.to({ p: V().copy(from).addScaledVector(UP, 0.05), q: home });
    yield () => part.u > 0.93;
    part.to({ p: from, q: home }, { time: 0.2, straight: true });
    yield () => part.there;
    w.sound('tap', from, 0.4);
  } finally {
    if (!act.keep) { if (!act.own) part.put(from, home); letPart(l, part, parent); }
  }
}

// Holds what it has in its hands before its eyes, turns it to and fro, and keeps it. { seconds }
function* lookOver(l, act, job) {
  const { w, part } = l, f = w.figure, T = act.seconds ?? 0.9;
  if (!part) { yield T; return; }
  const q0 = part.q.clone(), spin = new Quaternion(), lean = new Quaternion(), wide = Math.min(0.14, part.size.length() * 0.35), turn = part.size.length() < 0.25 ? 0.9 : 0.3;
  let k = 0;
  part.to((p, q) => {
    p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.3 + wide).addScaledVector(f.up, -f.radius * 0.66 - wide * 0.4);
    q.copy(spin.setFromAxisAngle(UP, turn * Math.sin(k * 4.4))).multiply(lean.setFromAxisAngle(f.right, 0.5 * Math.sin(k * Math.PI))).multiply(q0);
  }, { time: 0.4 });
  for (let t = 0; t < T;) { t += yield; k = Math.min(1, t / T); l.turnTo(part.p); }
  job.give('seen');
}

// Both palms go over something from the middle outwards: a strap is pulled tight, tape or a sticker rubbed on, wires laid flat. { at, wide }     'smoothed'
function* smoothOver(l, act, job) {
  const { w } = l, f = w.figure, at = vec(act.at), wide = act.wide ?? 0.07, T = act.seconds ?? 1.1, { space } = w.crew;
  yield* l.empty();
  yield* l.near(at);
  const high = {}, STEP = 0.012;                                          // over an edge it goes softly, so much in a picture
  const palm = (s, x, up) => {
    const p = V().copy(at).addScaledVector(f.right, s * x), top = Math.max(at.z, space ? topOf(space, p) : at.z);
    high[s] ??= top;
    high[s] += clamp(0.35 * (top - high[s]), -STEP, STEP);
    p.z = high[s] + 0.004 + up;
    return { ph: 'over', at: p, flat: 0, up: V().copy(f.forward).addScaledVector(f.right, -s * 0.45).addScaledVector(DOWN, 0.1), palm: DOWN, pose: 'flat', stiff: true, touch: 1 };
  };
  for (let t = 0; t < 0.4;) t += yield { R: palm(1, 0.028, 0.03 * (1 - smooth(0.2, 0.4, t))), L: palm(-1, 0.028, 0.03 * (1 - smooth(0.2, 0.4, t))) };
  for (let t = 0, hit = false; t < T;) {
    // outwards on it, and back above it if there is another time
    const n = T > 0.9 ? 2 : 1, u = (t / T) * n % 1, back = t < (T * (n - 1)) / n ? smooth(0.62, 1, u) : 0;
    const x = lerp(0.028, 0.028 + wide, smooth(0, 0.6, u) * (1 - back)), up = 0.02 * Math.sin(Math.PI * back);
    if (!hit && t > T * 0.6) { hit = true; job.give('smoothed'); w.sound(act.sound ?? 'tap', at, 0.5); f.bump(0.4); }
    job.give('progress', { k: Math.min(1, t / T) });
    t += yield { R: palm(1, x, up), L: palm(-1, x, up) };
  }
}

// Finger and thumb take hold of a plug or the end of a wire, wiggle it and pull it off. { points: [{ at, dir }] }     'pulled' { index }
function* pullOut(l, act, job) {
  const { w } = l, list = act.points, f = w.figure;
  yield* l.empty();
  yield* l.near(vec(list[0].at), { dir: vec(list[0].dir), wait: false });
  for (let i; (i = job.take()) !== undefined;) {
    const at = vec(list[i].at), dir = dirOf(list[i]), left = steady(l, at, 'L', 0.085);
    let back = 0.02;
    const grip = (p) => {
      const up = V().copy(dir).addScaledVector(f.forward, 0.35), palm = V().copy(f.right).negate().addScaledVector(DOWN, 0.4);
      return { ph: `pull ${i}`, at: p, tip: 2, up, palm, pose: 'pinch', stiff: true, touch: 1 };
    };
    const hand = () => ({ R: grip(V().copy(at).addScaledVector(dir, -back)), ...left });
    l.turnTo(at);
    for (let t = 0; t < 0.32;) { back = 0.02 * (1 - smooth(0.1, 0.32, t)); t += yield hand(); }
    for (let t = 0; t < 0.24;) { back = 0.0015 * Math.sin(t * 60); t += yield hand(); }
    job.give('pulled', { index: i });
    w.sound('snap', at, 0.4);
    for (let t = 0; t < 0.22;) { back = 0.05 * smooth(0, 0.22, t); t += yield hand(); }
  }
}

// ---- when there is nothing to do

// Leans on the edge of the bench with both hands and looks at one thing after the other. { edge: [x, y, z] where the edge is, looks: [points] }
function* leanOn(l, act) {
  const { w } = l, f = w.figure, edge = vec(act.edge), T = act.seconds ?? 6, looks = (act.looks ?? []).map((p) => vec(p));
  yield* l.empty();
  w.stance = { for: V().copy(edge), at: V(edge.x, w.home.y - 0.035, w.home.z - 0.03) };
  const palm = (s) => {
    const at = V(edge.x, edge.y, edge.z + 0.006).addScaledVector(f.right, s * 0.17);
    const up = V().copy(f.forward).setZ(0).normalize().addScaledVector(f.right, s * 0.35);
    return { ph: 'lean', at, flat: 0, up, palm: DOWN, pose: 'flat', stiff: true, touch: 1 };
  };
  let next = 0, i = 0;
  for (let t = 0; t < T;) {
    if (t >= next && looks.length) { l.turnTo(looks[i++ % looks.length]); next = t + between(1.1, 2.1); f.tilt = between(-0.09, 0.09); }
    t += yield { R: palm(1), L: palm(-1) };
  }
  f.tilt = 0;
}

// Goes along the bench to see it from the other end, and comes back. { to: x, looks: [points] }
function* stroll(l, act) {
  const { w } = l, f = w.figure, T = act.seconds ?? 5, looks = act.looks.map((p) => vec(p)), there = V(act.to, w.home.y + 0.02, w.home.z + 0.03);
  yield* l.empty();
  l.turnTo(looks[0]);
  w.travel = there;
  try {
    const come = () => f.pos.distanceTo(there) < 0.08;
    come.patience = 3;
    yield come;
    let next = 0, i = 0;
    for (let t = 0; t < T;) {
      if (t >= next) {
        l.turnTo(looks[i++ % looks.length]);
        next = t + between(1, 1.8);
        f.tilt = between(-0.12, 0.12);
        w.travel = V(there.x + between(-0.03, 0.03), there.y, there.z + between(-0.07, 0.03));
      }
      t += yield GRAVE();
    }
  } finally { w.travel = null; f.tilt = 0; w.stance = null; }
  yield 0.5;
}
// chin in one hand, the other arm across: somebody who has a good look
const GRAVE = () => ({
  R: { ph: 'chin', rel: [0.5, -1.0, 1.12], up: [-0.3, 1, -0.2], palm: [-0.5, 0, -0.85], pose: 'loose' },
  L: { ph: 'across', rel: [0.35, -1.6, 1.02], up: [1, 0.15, 0.25], palm: [0, 0.7, -0.7], pose: 'loose', touch: 1 }
});

// A sip from the mug: { object, from, size }
function* sip(l, act, job) {
  const { w } = l, f = w.figure, from = vec(act.from), T = act.seconds ?? 3.5;
  yield* l.empty();
  rests(l, act.rest);
  const part = partFor(l, { ...act, fromTurn: act.fromTurn }), q0 = part.q.clone(), tip = new Quaternion(), into = q0.clone().invert();
  // by its side, the fingers forward: in a fist one would not see it any more
  const side = V().copy(f.right).setZ(0).normalize().applyQuaternion(into), hold = { how: 'flat', at: V().copy(side).multiplyScalar(vec(act.size).x / 2), up: V().copy(f.forward).setZ(0).normalize().applyQuaternion(into).addScaledVector(side, -0.2), palm: V().copy(side).negate(), along: 0.18, pose: 'cup' };
  let a = 0;
  part.near = true;                                                  // a mug may come up to the face
  try {
    yield* l.near(from);
    yield* l.grab('R', part, hold);
    part.hold();
    l.part = part;
    part.to((p, q) => {
      p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.2).addScaledVector(f.up, -f.radius * (0.55 - 0.2 * a));
      p.addScaledVector(f.right, f.radius * 0.18 * (1 - a));
      q.copy(tip.setFromAxisAngle(f.right, 0.85 * a)).multiply(q0);
    }, { time: 0.6 });
    yield 0.6;
    const at = vec(act.look);
    for (let t = 0; t < T;) {
      t += yield;
      if (at) l.turnTo(at);
      a = smooth(0.2, 0.7, t) * (1 - smooth(1.5, 2.1, t)) + smooth(T - 1.6, T - 1.2, t) * (1 - smooth(T - 0.6, T - 0.2, t));
      f.shut = Math.max(f.shut, a * 0.6);
    }
    job.give('sipped');
    part.to({ p: from, q: q0 });
    yield () => part.there;
    w.sound('tap', from, 0.4);
  } finally { part.put(from, q0); letPart(l, part, act.leave); }
}

// Wipes the bench with a cloth, to and fro. { object, from, size, path: [points] }
function* wipe(l, act, job) {
  const { w } = l, from = vec(act.from), path = act.path.map((p) => vec(p)), T = act.seconds ?? 3, high = V(0, 0, vec(act.size).z / 2);
  yield* l.empty();
  rests(l, act.rest);
  const part = partFor(l, act), q0 = part.q.clone(), hold = { how: 'flat', at: high.clone(), up: V(0, -1, 0).applyQuaternion(q0.clone().invert()), palm: V(0, 0, -1), along: 0.05 };
  let d = 0;
  try {
    yield* l.near(from, { wait: false });
    yield* l.grab('R', part, hold);
    part.hold();
    l.part = part;
    part.flat = true;
    const at = (k, out) => { const x = clamp(k, 0, 0.9999) * (path.length - 1), i = Math.floor(x); return out.lerpVectors(path[i], path[i + 1], smooth(0, 1, x - i)).add(high); };
    part.to((p, q) => { at(d, p); q.copy(q0); }, { time: 0.45 });
    yield () => part.there;
    for (let t = 0; t < T;) {
      t += yield;
      d = t / T;
      l.turnTo(part.p);
      if (Math.random() < 0.12) w.fx.dust(part.p, V(between(-1, 1), between(-1, 1), 0.2), '#d8d2c2', 1, { size: 0.001 });
    }
    job.give('wiped');
    part.to({ p: from, q: q0 });
    yield () => part.there;
  } finally { part.put(from, q0); letPart(l, part, act.leave); }
}

// A cloud of dust with gloves in it: { at, wide, seconds, helper }. 'progress' { k } while it lasts
const HIDDEN = 0.4;                      // seconds until the dust is thick
function* cloud(l, act, job) {
  const { w } = l, at = vec(act.at), R = act.wide ?? 0.16, T = act.seconds ?? 3, turn = between(0, 6), fast = between(7, 9);
  if (l.part) yield* l.setDown();
  yield* l.empty();
  l.turnTo(at);
  const where = (a, up) => V(at.x + Math.cos(a) * R * 1.05, at.y + Math.sin(a) * R * 0.85, at.z + 0.02 + up);
  const hand = (a, s) => {
    const up = V(-Math.sin(a), Math.cos(a), 0.3), palm = V(-Math.cos(a), -Math.sin(a), -0.5);
    return { ph: 'cloud', at: where(a, 0.05 * Math.sin(a * 2.3 + s)), tip: 1, up, palm, pose: Math.sin(a * 1.7) > 0 ? 'point' : 'open', stiff: true };
  };
  for (let t = 0, puff = 0, bump = 0; t < T;) {
    const dt = yield { R: hand(turn + t * fast, 0), L: hand(turn + Math.PI + t * fast, 1) }, k = Math.min(1, t / T);
    t += dt; puff -= dt; bump -= dt;
    const thick = smooth(0, 0.1, k) * (1 - smooth(0.82, 1, k));
    for (; puff < 0 && !act.helper; puff += 0.012) {
      if (Math.random() > thick) continue;
      const a = between(0, 2 * Math.PI), r = R * Math.sqrt(Math.random());
      w.fx.smoke(V(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r * 0.85, at.z + between(-0.07, 0.05)), { size: 0.045, colour: '#eadfc8', up: 0.05, life: 0.75, alpha: 0.95 });
    }
    if (bump < 0 && !act.helper) { bump = 0.3; w.sound('clack', at, 0.6); if (w.leads !== false) w.figure.bump(0.5); }
    // nothing changes before one cannot see it for dust any more
    if (t > HIDDEN) job.give('progress', { k: Math.min(1, (t - HIDDEN) / (T - HIDDEN)) });
  }
  job.give('progress', { k: 1 });
}

// Picks up what is not wanted there any more and takes it along on the way somewhere: { object, from, fromTurn, size, at, face }
function* leaveWith(l, act, job) {
  if (act.object) yield* pickUp(l, act, { give() {} }, DOWN, quat(act.fromTurn));
  yield* ACTS.goTo.run(l, act, job);
}

const n = (act) => act.points?.length ?? 0, each = (name) => (act) => act.points.map((_, i) => [name, i]), some = (seconds) => (act) => act.seconds ?? seconds;
Object.assign(ACTS, {
  drill: { run: drill, seconds: (a) => 1.2 + n(a) * 1.0, owes: each('drilled'), many: n, apart: true },
  undo: { run: undo, seconds: (a) => 1.8 + n(a) * 0.95, owes: each('unscrewed'), many: n, apart: true },
  check: { run: check, seconds: (a) => 1.2 + n(a) * 1.1, owes: each('checked'), many: n, apart: true },
  pullOut: { run: pullOut, seconds: (a) => 0.8 + n(a) * 0.8, owes: each('pulled'), many: n, apart: true },
  turnOver: { run: turnOver, seconds: (a) => 0.9 + (a.seconds ?? 1.7), owes: () => [['turned']] },
  gather: { run: gather, seconds: (a) => 1.4 + (a.more ?? 0) * 0.8, owes: (a) => [['picked'], ...Array.from({ length: a.more ?? 0 }, (_, i) => ['added', i])] },
  examine: { run: examine, seconds: (a) => 2 + (a.seconds ?? 2.4), owes: () => [['seen']] },
  lookOver: { run: lookOver, seconds: (a) => a.seconds ?? 0.9, owes: () => [['seen']] },
  smoothOver: { run: smoothOver, seconds: (a) => 0.6 + (a.seconds ?? 1.1), owes: () => [['smoothed']], apart: true },
  leanOn: { run: leanOn, seconds: some(6) }, stroll: { run: stroll, seconds: (a) => 2 + (a.seconds ?? 5) }, sip: { run: sip, seconds: (a) => 1.5 + (a.seconds ?? 3.5) },
  cloud: { run: cloud, seconds: (a) => a.seconds ?? 3 },
  wipe: { run: wipe, seconds: (a) => 1.6 + (a.seconds ?? 3) }, leaveWith: { run: leaveWith, seconds: () => 7, owes: () => [['arrived']] },
});
