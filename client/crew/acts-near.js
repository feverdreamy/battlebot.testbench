// What hands do between two pieces of work: they stay at the robot. They lie on it, go along an edge, knock on a plate, hold the next
// part against its place. And what somebody reads, writes and draws while they do so. Every one of these has a hand on metal, or on
// something that hand holds, and nothing of it comes before the face. Metres in the scene, Z up. They join the others in ACTS.
import { Quaternion } from 'three';
import { ACTS, letPart, pickUp, useRests } from './acts.js';
import { between, clamp, lerp, smooth, V, vec } from './motion.js';
import { cover, inside, note, noteCover, outline, pencilAt, program } from './pages.js';
import { TOOLFIT } from './sizes.js';

const UP = V(0, 0, 1), DOWN = V(0, 0, -1), QUARTER = Math.PI / 2;
const quat = (q) => (q == null ? new Quaternion() : q.isQuaternion ? q.clone() : new Quaternion(...q));
const wave = (t, long) => Math.sin((t / long) * 2 * Math.PI);

// A palm that lies flat at a place of the robot
export function palmOn(f, at, side, { lift = 0, name = '' } = {}) {
  const s = side === 'R' ? 1 : -1, p = vec(at);
  p.z += 0.006 + lift;
  return { ph: `on ${name}`, at: p, flat: 0, up: V().copy(f.forward).setZ(0).normalize().addScaledVector(f.right, -s * 0.35).addScaledVector(DOWN, 0.12), palm: DOWN, pose: 'flat', stiff: true, touch: 1 };
}
// A fingertip that touches a place from above
function fingerOn(f, at, side, { lift = 0, name = '', pose = 'point' } = {}) {
  const s = side === 'R' ? 1 : -1, p = vec(at).addScaledVector(UP, 0.001 + lift);
  return { ph: `tip ${name}`, at: p, tip: 1, up: V().copy(DOWN).addScaledVector(f.forward, 0.75).addScaledVector(f.right, -s * 0.2), palm: V().copy(DOWN).addScaledVector(f.right, -s * 0.5), pose, stiff: true, touch: 1 };
}
// The hand that is not needed rests on the robot for as long as the act lasts
let count = 0;
export function rests(l, at, side = 'L') { if (at) { l.free[side] = palmOn(l.w.figure, at, side, { name: 'rest' }); l.free[side].key = `rest ${side} ${++count}`; } }

useRests(rests);

// The body bends down to what it looks at, and comes up again. k: 0 to 1, how near
function bow(w, at, k) {
  const { home } = w, p = vec(at);
  w.travel = V(home.x + clamp((p.x - home.x) * 0.45, -0.14, 0.16) * k, home.y - 0.075 * k, home.z + 0.012 * k);
}

// ---- with the hands on the robot

// Both palms on it. { R: [places], L: [places], looks: [points], seconds }     now and then one of them goes to its next place
function* handsOn(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 6, R = act.R.map((p) => vec(p)), L = act.L.map((p) => vec(p)), looks = (act.looks ?? []).map((p) => vec(p));
  yield* l.empty();
  yield* l.near(R[0].clone().add(L[0]).multiplyScalar(0.5));
  let look = 0, i = 0;
  for (let t = 0; t < T;) {
    const r = Math.min(R.length - 1, Math.floor((t / T) * R.length)), q = Math.min(L.length - 1, Math.floor(((t + T * 0.22) / (T * 1.22)) * L.length));
    if (t >= look && looks.length) { l.turnTo(looks[i++ % looks.length]); look = t + between(1.3, 2.2); f.tilt = between(-0.08, 0.08); }
    t += yield { R: palmOn(f, R[r], 'R', { name: r }), L: palmOn(f, L[q], 'L', { name: q }) };
  }
  f.tilt = 0;
  job.give('felt');
}

// One finger goes slowly along an edge and back, the other hand holds the robot. { a, b, rest, seconds }
function* trace(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 6, a = vec(act.a), b = vec(act.b), at = V();
  yield* l.empty();
  yield* l.near(V().lerpVectors(a, b, 0.5));
  rests(l, act.rest);
  for (let t = 0; t < T;) {
    const u = 0.5 - 0.5 * Math.cos((t / T) * 2 * Math.PI * (act.times ?? 1));
    at.lerpVectors(a, b, u);
    l.turnTo(at);
    t += yield { R: fingerOn(f, at, 'R', { name: 'edge' }), L: l.free.L };
  }
  job.give('felt');
}

// Pushes a wheel or a weapon round with the flat hand, stroke after stroke, and it runs on under it.
// { at: its middle, axis, r, side: where on its rim the hand is (from the middle), strokes, rest }     'progress' { angle }
function* roll(l, act, job) {
  const { w } = l, f = w.figure, at = vec(act.at), out = vec(act.side).normalize(), on = V().crossVectors(vec(act.axis), out).normalize(), n = act.strokes ?? 4, p = V(), T = 1.5;
  yield* l.empty();
  yield* l.near(at);
  rests(l, act.rest);
  let turned = 0;
  const palm = (a, lift) => {
    const away = V().copy(out).multiplyScalar(Math.cos(a)).addScaledVector(on, Math.sin(a));
    p.copy(at).addScaledVector(away, act.r + 0.004 + lift);
    return { ph: 'roll', at: p.clone(), flat: 0, up: V().copy(f.forward).addScaledVector(away, -f.forward.dot(away)).normalize(), palm: away.negate(), pose: 'flat', stiff: true, touch: 1 };
  };
  for (let i = 0; i < n; i++) for (let t = 0; t < T;) {
    const u = t / T, push = smooth(0.12, 0.6, u), back = smooth(0.66, 1, u), a = lerp(-0.45, 0.45, push - back);
    l.turnTo(p);
    job.give('progress', { angle: turned + 0.9 * push });
    t += yield { R: palm(a, 0.022 * Math.sin(Math.PI * back)), L: l.free.L };
    if (t >= T) turned += 0.9;
  }
  job.give('worked');
}

// Knocks on it here and there and listens. { at: [places], rest, seconds }
function* knock(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 5, list = act.at.map((p) => vec(p));
  yield* l.empty();
  yield* l.near(list[0]);
  rests(l, act.rest);
  for (let i = 0; i < list.length; i++) {
    l.turnTo(list[i]);
    for (let t = 0, last = 0; t < T / list.length;) {
      const beat = t < 0.5 ? 1 : t < 1.5 ? Math.abs(Math.cos((t - 0.5) * Math.PI * 3)) : 0.35;       // three knocks, then the finger waits just above it
      if (beat < 0.15 && last >= 0.15) { w.sound('tap', list[i], 0.7); f.bump(0.2); }
      last = beat;
      f.tilt = t > 1.5 ? 0.11 : 0;
      t += yield { R: fingerOn(f, list[i], 'R', { lift: 0.016 * beat, name: i }), L: l.free.L };
    }
  }
  f.tilt = 0;
  job.give('felt');
}

// Bends down to it and looks at it from near, both hands on it. { at, R, L, seconds }
function* peer(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 5, at = vec(act.at), on = (side, p) => (p ? palmOn(f, p, side, { name: 'peer' }) : null);
  yield* l.empty();
  l.turnTo(at);
  try {
    for (let t = 0; t < T;) {
      bow(w, at, smooth(0, 0.8, t) * (1 - smooth(T - 0.8, T, t)));
      f.tilt = 0.10 * wave(t, 5.5);
      l.turnTo(V().copy(at).add(V(0.05 * wave(t, 3.7), 0, 0.02 * wave(t, 2.6))));
      t += yield { R: on('R', act.R), L: on('L', act.L) };
    }
  } finally { w.travel = null; f.tilt = 0; }
  job.give('looked');
}

// One hand on the robot, the chin in the other: thinking about it. { rest, looks, seconds }
function* ponder(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 6, looks = act.looks.map((p) => vec(p));
  yield* l.empty();
  yield* l.near(vec(act.rest));
  let look = 0, i = 0;
  for (let t = 0; t < T;) {
    if (t >= look) { l.turnTo(looks[i++ % looks.length]); look = t + between(1.4, 2.4); f.tilt = between(-0.10, 0.10); }
    // the finger taps on it while they think
    const tap = 0.004 * Math.max(0, Math.sin(t * 7)) * smooth(0.2, 0.8, Math.sin(t * 0.9));
    t += yield { L: palmOn(f, act.rest, 'L', { name: 'rest', lift: tap }), R: { ph: 'chin', rel: [0.24, -0.92, 1.10], up: [-0.35, 1, -0.15], palm: [-0.55, 0, -0.8], pose: 'loose' } };
  }
  f.tilt = 0;
  job.give('thought');
}

// The small movements of somebody who works at their robot for hours: a key on a screw, a short turn, a look, the next screw. The other
// hand stays on the robot. { points: [{ at, dir }], rest, looks, seconds }
function* tinker(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 20, list = act.points, looks = act.looks.map((p) => vec(p)), spin = new Quaternion();
  yield* l.near(vec(list[0].at), { wait: false });
  rests(l, act.rest);
  const tool = yield* l.take('R', 'hexkey'), each = T / list.length;
  for (const one of list) {
    const at = vec(one.at), dir = vec(one.dir), z = V().copy(dir).negate(), base = l.stand(at, dir, {});
    let a = 0, up = 0.03;
    tool.to((p, q) => { p.copy(base.p).addScaledVector(z, up); q.copy(spin.setFromAxisAngle(z, a)).multiply(base.q); }, { time: 0.9 });
    for (let t = 0; t < each;) {
      const u = (t % 2.6) / 2.6, on = smooth(0.6, 1.2, t) * (1 - smooth(each - 0.8, each - 0.3, t));
      up = 0.03 * (1 - on);
      a = -0.45 * on * smooth(0.1, 0.45, u) * (1 - smooth(0.6, 0.95, u));
      l.turnTo(t % 7 > 5.2 ? looks[Math.floor(t / 7) % looks.length] : at);
      f.tilt = 0.05 * wave(t, 9);
      t += yield { L: l.free.L };
    }
  }
  f.tilt = 0;
  job.give('checked');
}

// Holds a part against the place where it goes, tries it this way and that, and lays it back where it was.
// { object, from, fromTurn, size, at, turn, out: away from the robot, seconds, leave }
function* offer(l, act, job) {
  const { w } = l, T = act.seconds ?? 6, from = vec(act.from), home = quat(act.fromTurn), turn = quat(act.turn), at = vec(act.at), out = vec(act.out ?? [0, 0, 1]), spin = new Quaternion();
  if (l.part) yield* l.setDown();
  const part = yield* pickUp(l, act, job, DOWN, home), beside = V().copy(l.w.figure.right);
  let t = 0;
  try {
    part.to((p, q) => {
      // comes near, stands off, comes near again
      const off = 0.028 + 0.016 * wave(t, 3.4);
      p.copy(at).addScaledVector(out, off).addScaledVector(beside, 0.006 * wave(t, 2.3));
      q.copy(spin.setFromAxisAngle(UP, 0.07 * wave(t, 4.1))).multiply(turn);
    }, { lift: 0.10 });
    while (t < T && !act.hurry) { t += yield; l.turnTo(part.p); }
    job.give('seen');
    part.to({ p: V().copy(from).addScaledVector(UP, 0.05), q: home }, { lift: 0.08 });
    yield () => part.u > 0.93;
    part.to({ p: from, q: home }, { time: 0.22, straight: true });
    yield () => part.there;
    w.sound('tap', from, 0.4);
  } finally { if (!act.own) part.put(from, home); letPart(l, part, act.leave ?? undefined); }
}

// ---- pages

// Where a page is held: low in front of the chest, to the side of the hand that works, never before the face. tilt: 0 lies flat
function pageAt(w, { tilt, forward, down, right = 0.085, turn = -0.2 }) {
  const { figure: f, home } = w, yaw = new Quaternion(), lean = new Quaternion(), x = V(1, 0, 0);
  const chest = (p) => {
    p.copy(f.pos).addScaledVector(f.forward, forward).addScaledVector(f.right, right);
    p.z = Math.max(f.pos.z, home.z - 0.005) - down;               // whoever bows over it does not press it into the bench
    return p;
  }, by = V().copy(w.inView(chest(V())));
  return (p, q) => {
    chest(p).add(by);
    q.copy(yaw.setFromAxisAngle(UP, f.yaw - QUARTER + turn)).multiply(lean.setFromAxisAngle(x, tilt));
  };
}
const READING = { tilt: 1.28, forward: 0.262, down: 0.102 }, WRITING = { tilt: -0.36, forward: 0.292, down: 0.112 };

// Reads what is on it. { what: 'drawing' | 'slate' | 'manual', paint: (g, w, h) => …, behind, look: what it is about, rest: where the
// other hand lies on the robot, seconds, typing: lines of a program }
function* page(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 6, eye = V(), away = vec(act.look);
  yield* l.empty();
  yield* l.face();
  w.box.get(act.what, l.spare).tool.paint(act.paint, act.behind);
  const it = yield* l.take('R', act.what);
  it.to(pageAt(w, READING));
  // one hand holds it and the other stays on the robot, or both hold it
  if (!act.rest) yield* l.clear('L', it);
  if (act.rest) rests(l, act.rest); else l.grasp.L = { thing: it, hold: it.second, firm: false, key: `page ${job.id}` };
  const both = () => it.u > 0.9 && (act.rest || l.hand('L').there);
  both.patience = 1.4;
  yield both;
  if (l.grasp.L) l.grasp.L.firm = true;
  const hold = l.grasp.R.hold, half = it.hold.at[0];
  if (act.typing) l.letGo('R');
  let shown = -1;
  for (let t = 0; t < T;) {
    const line = (t * 0.8) % 1, u = clamp((t - 0.4) / (T * 0.72), 0, 1);
    // along the lines, one after the other, and now and then at what it is about
    if (away && Math.sin(t * 1.1) > 0.75) l.turnTo(away); else l.turnTo(it.point([lerp(-0.07, 0.07, line), 0.04 - ((t * 0.02) % 0.08), 0], eye));
    if (!act.typing) { t += yield; continue; }
    if (Math.floor(u * 40) !== shown) { shown = Math.floor(u * 40); it.tool.paint(program(act.typing, u)); if (u > 0 && u < 1) w.sound('key', it.p, 0.2); }
    // the finger is at the end of the slate that is nearer to it
    const key = it.point([half * (0.72 + 0.1 * Math.sin(t * 5)), -0.035 + 0.012 * Math.sin(t * 3.3), 0.007 + 0.006 * Math.max(0, Math.sin(t * 17)) * (u < 1 ? 1 : 0.6)]);
    t += yield { R: { ph: 'type', at: key, tip: 1, up: it.way([-0.85, 0.15, -0.4]), palm: it.way([0.2, 0.2, -1]), pose: 'point', stiff: true, touch: 1 } };
  }
  if (act.typing) { l.free.R = null; yield* l.grab('R', it, hold, { quick: true }); }
  if (l.grasp.L) l.letGo('L');
  job.give('read');
}

// Where the pencil is on a line of writing, from -0.42 to 0.42 of the page: along it, and then back to where the next one begins
const LINES = 5;
function lineAt(k) {
  const u = k % 1, over = k >= LINES;
  return -0.42 + 0.84 * (over ? 1 : Math.min(1, u / 0.78) - (k > LINES - 1 ? 0 : smooth(0.78, 1, u)));
}

// Draws an outline or writes a note. { what: 'pad' | 'notebook', points: [[x, y]] mm, say, words, seconds, look }
function* draw(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 7, writes = Boolean(act.words), away = vec(act.look), name = writes ? 'notebook' : 'pad';
  yield* l.empty();
  yield* l.face();
  const paint = (k) => (writes ? note(act, k) : outline(act, k)), blank = w.box.get(name, l.spare).tool;
  blank.paint(paint(0), writes ? noteCover() : null);
  const it = yield* l.take('R', name);
  // the left hand takes it over, the right one takes the pencil
  it.to(pageAt(w, WRITING));
  yield* l.grab('L', it, it.second);
  l.letGo('R');
  it.user = l;
  const tip = V(), lean = new Quaternion(), z = V(), { w: wide, h: high, y: low, z: up } = blank.w ? blank : { w: 0.13, h: 0.10, y: 0, z: 0.0068 };
  // the pencil comes with the page and goes with it: it is stuck to its upper edge
  const mine = w.box.get('pencil', l.spare), usual = mine.home;
  mine.home = (p, q) => { it.point([-0.045 * TOOLFIT, (high * 0.5 + low) * TOOLFIT, (up + 0.004) * TOOLFIT], p); q.copy(it.q).multiply(lean.setFromUnitVectors(UP, z.set(1, 0, 0))); };
  mine.home(mine.p, mine.q);
  mine.put(mine.p, mine.q);
  try {
    const pen = yield* l.take('R', 'pencil');
    let k = 0, off = 0.02;
    pen.to((p, q) => {
      const [x, y] = writes ? [wide * lineAt(k * LINES), high * (0.33 - 0.60 * Math.min(1, k)) + 0.0025 * Math.sin(k * 260)] : pencilAt(act, k, wide, high);
      it.point([x * TOOLFIT, (y + low) * TOOLFIT, up * TOOLFIT], tip);
      z.copy(UP).multiplyScalar(0.8).addScaledVector(f.right, 0.5).addScaledVector(f.forward, -0.35).normalize();
      p.copy(tip).addScaledVector(z, off);
      q.copy(lean.setFromUnitVectors(UP, z));
    });
    yield () => pen.u > 0.95;
    let shown = -1;
    for (let t = 0; t < T;) {
      const u = clamp((t - 0.25) / (T - 1.3), 0, 1);
      off = u > 0 && u < 1 ? 0 : 0.012;
      k = u;
      if (Math.floor(u * 70) !== shown) { shown = Math.floor(u * 70); it.tool.paint(paint(u), writes ? noteCover() : null); }
      if (away && u >= 1) l.turnTo(away); else l.turnTo(tip);
      t += yield;
    }
    job.give('drawn');
    yield* l.putAway('R');
  } finally { mine.home = usual; }
  l.letGo('L');
}

// What a manual looks like at that heading
export const manualAt = (heading) => ({ what: 'manual', paint: inside(), behind: cover({ heading }) });

const some = (seconds, more = 1.5) => (a) => more + (a.seconds ?? seconds);
Object.assign(ACTS, {
  handsOn: { run: handsOn, seconds: some(6, 0.4), owes: () => [['felt']] }, trace: { run: trace, seconds: some(6, 0.4), owes: () => [['felt']] },
  knock: { run: knock, seconds: some(5, 0.4), owes: () => [['felt']] }, peer: { run: peer, seconds: some(5, 0.2), owes: () => [['looked']] },
  ponder: { run: ponder, seconds: some(6, 0.4), owes: () => [['thought']] }, offer: { run: offer, seconds: some(6, 2.2), owes: () => [['seen']] },
  roll: { run: roll, seconds: (a) => 1 + (a.strokes ?? 4) * 1.5, owes: () => [['worked']] },
  tinker: { run: tinker, seconds: some(20, 1), owes: () => [['checked']] },
  page: { run: page, seconds: some(6, 1.6), owes: () => [['read']] }, draw: { run: draw, seconds: some(7, 2.6), owes: () => [['drawn']] },
});
