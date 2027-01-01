// The acts: what a member of the crew can do. Each one is a script for a pair of hands (a Lane, see worker.js) that is played by motion.js.
//   seconds(act)   about how long it takes at normal speed. Two and a half times that (and seven seconds) and the watchdog ends it
//   owes(act)      what it promises to give: [name, index]. If it is cut short, these are given anyway
//   many(act)      how many like things there are to do (screws, joints); several pairs of hands take them one by one if shared is true
//   apart          may be done while another part of the robot is being worked on
// Points are Vector3s, arrays or { x, y, z }, in metres in the scene, Z up.
import { Box3, Quaternion } from 'three';
import { Strand } from './fx.js';
import { GESTURES } from './gestures.js';
import { TOOLFIT } from './sizes.js';
import { between, clamp, ease, lerp, smooth, Thing, V, vec } from './motion.js';
import { plugModel, screw, spool } from './tools.js';

const UP = V(0, 0, 1), DOWN = V(0, 0, -1);
const sideOf = (side) => (side === 'R' ? 1 : -1);
const quat = (q) => (q == null ? new Quaternion() : q.isQuaternion ? q.clone() : Array.isArray(q) ? new Quaternion(...q) : new Quaternion(q.x, q.y, q.z, q.w));
const points = (act) => act.points ?? [];
const pathLength = (path) => { let d = 0; for (let i = 1; i < path.length; i++) d += path[i].distanceTo(path[i - 1]); return d; };
function along(path, d, out = V()) {
  for (let i = 1; i < path.length; i++) { const l = path[i].distanceTo(path[i - 1]); if (d <= l || i === path.length - 1) return out.lerpVectors(path[i - 1], path[i], l ? clamp(d / l, 0, 1) : 0); d -= l; }
  return out.copy(path[0]);
}
const heading = (path, d) => { const L = pathLength(path), a = along(path, Math.max(0, d - 0.006)), b = along(path, Math.min(L, d + 0.006)); b.sub(a); return b.lengthSq() > 1e-10 ? b.normalize() : V(1, 0, 0); };

// ---- holding a part

const AXES = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
// Where hands go on something of this size (m) that will be pushed in along `dir` (in the part's own frame); right: where the right hand is
export function gripsFor(size, dir, right) {
  const s = [size.x, size.y, size.z], d = [Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z)], in_ = d.indexOf(Math.max(...d)), back = V().copy(AXES[in_]).multiplyScalar(-Math.sign(dir.getComponent(in_)) || 1), others = [0, 1, 2].filter((i) => i !== in_);
  const wide = [...others].sort((a, b) => s[a] - s[b]), across = wide[0], long = s.indexOf(Math.max(...s)), thinTwo = [0, 1, 2].filter((i) => i !== long).every((i) => s[i] < 0.05);
  const inward = V().copy(back).negate();
  if (Math.max(...s) < 0.085) {                                    // small: finger and thumb, from the side it is pushed from
    const palm = V().copy(AXES[across]).multiplyScalar(-(Math.sign(right.getComponent(across)) || 1));
    return { R: { how: 'pinch', at: V().copy(back).multiplyScalar(s[in_] * 0.12), up: inward, palm } };
  }
  if (thinTwo && long !== in_) {                                   // long and thin: a fist round it, two when it is really long
    const thick = clamp(Math.max(...[0, 1, 2].filter((i) => i !== long).map((i) => s[i])) / 2, 0.004, 0.024), rod = V().copy(AXES[long]), way = Math.sign(right.getComponent(long)) || 1;
    if (s[long] < 0.2) return { R: { how: 'bar', at: V(), rod, thick } };
    return { R: { how: 'bar', at: V().copy(rod).multiplyScalar(way * s[long] * 0.3), rod: V().copy(rod).multiplyScalar(-way), thick }, L: { how: 'bar', at: V().copy(rod).multiplyScalar(-way * s[long] * 0.3), rod: V().copy(rod).multiplyScalar(way), thick } };
  }
  // otherwise two hands on opposite sides. A thin plate is held by its edges
  // (a strip or a hoop that stands on its edge is taken by its two ends, as far as one reaches)
  const pick = s[wide[1]] < (s[across] < 0.02 ? 0.6 : 0.34) && Math.abs(right.getComponent(wide[1])) > Math.abs(right.getComponent(across)) * 1.3 ? wide[1] : across, way = Math.sign(right.getComponent(pick)) || 1, plate = s[in_] < 0.024;
  const one = (k) => {
    const side = V().copy(AXES[pick]).multiplyScalar(way * k), at = V().copy(side).multiplyScalar(s[pick] / 2);
    if (plate) return { how: 'edge', at: at.addScaledVector(side, -0.008), up: V().copy(side).negate().addScaledVector(inward, 0.35), palm: V().copy(inward).addScaledVector(side, 0.3) };
    // something with low walls and a hoop over it has nothing to hold half way up: sides says how high there is metal on that side
    const high = size.sides?.(pick, way * k, in_, back.getComponent(in_)) ?? Math.min(0.03, s[in_] * 0.2);
    return { how: 'flat', at: at.addScaledVector(back, high), up: V().copy(inward).addScaledVector(side, 0.12), palm: V().copy(side).negate(), along: 0.18, pose: 'cup' };
  };
  return { R: one(1), L: one(-1) };
}

// A plate goes home under two flat hands where fingers round its edge would go into whatever is behind it. dir, ahead, right: in the frame of the
// plate. ahead: where the fingers point. null: towards each other
function palmsFor(size, dir, right, ahead) {
  const s = [size.x, size.y, size.z], d = [Math.abs(dir.x), Math.abs(dir.y), Math.abs(dir.z)], in_ = d.indexOf(Math.max(...d)), inward = V().copy(AXES[in_]).multiplyScalar(Math.sign(dir.getComponent(in_)) || 1);
  const pick = [0, 1, 2].filter((i) => i !== in_).sort((a, b) => Math.abs(right.getComponent(b)) - Math.abs(right.getComponent(a)))[0], way = Math.sign(right.getComponent(pick)) || 1;
  const one = (k) => {
    const side = V().copy(AXES[pick]).multiplyScalar(way * k), up = ahead ? V().copy(ahead).addScaledVector(inward, -ahead.dot(inward)).normalize() : V().copy(side).negate();
    // far enough behind it for the thumb
    return { how: 'flat', up, palm: inward, along: 0.12, most: 0.3, inward, at: V().copy(side).multiplyScalar(Math.max(0.045, s[pick] / 2 - (ahead ? 0.055 : 0.02))).addScaledVector(inward, -s[in_] / 2 - 0.03) };
  };
  return { R: one(1), L: one(-1) };
}

// A Thing for a part: its frame sits in the middle of the part. act.object, if there is one, is taken along
export function partFor(l, act) {
  const part = new Thing(l.w.crew.group, act.item ?? 'part'), object = act.object ?? null;
  let from = vec(act.from), turn = quat(act.fromTurn), size = vec(act.size);
  if (object) {
    object.updateWorldMatrix(true, true);
    if (!from || !size) { const box = new Box3().setFromObject(object); from ??= box.getCenter(V()); size ??= box.getSize(V()); }
  }
  part.put(from ?? vec(act.at), turn);
  part.group.updateMatrixWorld(true);
  part.size = size ?? V(0.06, 0.06, 0.04);
  part.size.sides = act.sides;
  part.item = act.item;
  part.heft = clamp((part.size.length() - 0.08) * 0.9, 0, 0.3);
  part.object = object;
  const parent = object?.parent;
  // What is in the hands now goes there, even if its mesh has been changed for another one meanwhile (a plate with new holes)
  part.leave = (to) => {
    if (part.gone) return;
    part.remove();
    const held = [...part.group.children], all = held.length || !object?.parent ? held : [object];
    part.group.updateMatrixWorld(true);
    for (const node of all) if (to === false) node.removeFromParent(); else (to ?? parent)?.attach(node);
  };
  part.hold = () => {
    if (!object) return;
    // something that was nowhere yet: its zero is its middle, and that is where the hands are
    if (!object.parent && object.position.lengthSq() === 0) { object.position.copy(part.p); object.quaternion.copy(part.q); }
    part.group.attach(object);
  };
  return part;
}

// What a grip costs when the part stands at p, turned by q: how much of the hands would be in metal or in the bench
function gripCost(l, grips, p, q) {
  const there = (v) => V().copy(v).applyQuaternion(q);
  return ['R', 'L'].filter((side) => grips[side]).reduce((sum, side) => {
    const { how, at, up, palm, along, rod } = grips[side], hand = l.pair[side], where = there(at).add(p);
    if (how === 'bar') return sum + 40 * l.inWood(where) * 0.25;
    const want = { at: where, up: there(up), palm: there(palm), flat: how === 'flat' ? along : undefined, tip: how === 'flat' ? undefined : 2, rod };
    return sum + l.pair.taken(hand, want) + l.pair.sunk(hand, want);
  }, 0);
}

// All ways to hold this part: as it will go in, as it lies there now, and flat hands on its back
function gripsAt(l, size, dir, turn) {
  const back = turn.clone().invert(), f = l.w.figure;
  return gripsFor(size, V().copy(dir).applyQuaternion(back), V().copy(f.right).applyQuaternion(back));
}

export function* pickUp(l, act, job, dir, turnTo) {
  const part = partFor(l, act), { w } = l, f = w.figure;
  yield* l.near(part.p);
  // the way it will go in later decides how it is taken, unless a hand would have to come through the bench or the tray for that
  let grips = gripsAt(l, part.size, dir, turnTo);
  const lies = gripsAt(l, part.size, DOWN, part.q), sides = (g) => (g.L ? 2 : 1);
  if (sides(lies) === sides(grips) && gripCost(l, grips, part.p, part.q) > gripCost(l, lies, part.p, part.q) + 0.5) grips = lies;
  // a small thing only needs one hand; the other may go on holding its tool
  const small = !grips.L, side = !small || !l.grasp.R ? 'R' : !l.grasp.L ? 'L' : 'R';
  if (small) { if (l.grasp[side]) yield* l.putAway(side); } else yield* l.empty();
  l.turnTo(part.p);
  yield small ? [l.grab(side, part, grips.R)] : [l.grab('R', part, grips.R), l.grab('L', part, grips.L)];
  part.hold();
  l.part = part;
  job.give('picked', { held: part.group });
  w.sound('tap', part.p, 0.4);
  f.bump(-0.4);
  part.to({ p: V().copy(part.p).addScaledVector(UP, 0.07 + part.size.z * 0.2), q: part.q }, { time: 0.28 + part.heft, straight: true });
  yield 0.2 + part.heft * 0.7;
  return part;
}

// in front of the body, for as long as it is on its way
export function carrying(l, part) {
  const f = l.w.figure, q0 = part.q.clone(), yaw0 = f.yaw, spin = new Quaternion(), top = l.w.crew.benches[0]?.z ?? -Infinity;
  return (p, q) => {
    p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.25 + Math.min(0.16, part.size.y * 0.5)).addScaledVector(f.up, -f.radius * 0.7);
    q.copy(spin.setFromAxisAngle(UP, f.yaw - yaw0)).multiply(q0);
    p.z = Math.max(p.z, top + 0.03 + part.halfHigh());                       // over the bench, not through it
  };
}

export function* carryTo(l, part, p, dir) {
  const { w } = l;
  if (l.leads) w.stand(p, dir);
  if (w.helps) { l.turnTo(p); return; }                          // gloves without a body need not wait for it
  if (w.stance && w.figure.pos.distanceTo(w.stance.at) > 0.6) {
    part.to(carrying(l, part), { time: 0.5 });
    const there = () => w.figure.pos.distanceTo(w.figure.goal) < 0.4;
    there.patience = 7;
    l.turnTo(p);
    yield 0.3;
    yield there;
  }
  l.turnTo(p);
}

export function letPart(l, part, to) { for (const side of ['R', 'L']) if (l.grasp[side]?.thing === part) l.letGo(side); l.part = l.part === part ? null : l.part; part.leave(to); }

// is what it has in its hands (from a "pick") the thing that is to be placed now?
const isMeant = (part, act) => (act.object ? part.object === act.object : act.item != null ? part.item === act.item : !act.from);

function* place(l, act, job) {
  const dir = (vec(act.dir) ?? DOWN.clone()).normalize(), end = { p: vec(act.at), q: quat(act.turn) }, { w } = l;
  let part = l.part && isMeant(l.part, act) ? l.part : null, placed = false;
  try {
    if (!part) { if (l.part) yield* l.setDown(); part = yield* pickUp(l, act, job, dir, end.q); } else job.give('picked');
    yield* carryTo(l, part, end.p, dir);
    if (act.via) { part.to({ p: vec(act.via), q: part.q.clone() }, { straight: true }); yield () => part.u > 0.8; }      // round something, not through it
    const off = act.hover ?? 0.045 + Math.min(0.05, part.size.length() * 0.15);
    const [b] = w.crew.benches, down = b && end.p.z < b.z - 0.25 && part.p.z > b.z - 0.05;                       // onto the floor: over the edge, not through it
    part.to({ p: V().copy(end.p).addScaledVector(dir, -off), q: end.q }, { lift: down ? 0.36 : act.lift });
    yield () => part.u > 0.9;
    const mine = () => w.inOrder(job);
    mine.patience = 6;
    yield mine;
    // a look, then in: slowly at first, then it is home
    yield 0.1 + part.heft * 0.5;
    if (act.item != null && ['R', 'L'].every((side) => l.grasp[side]?.thing === part)) {
      // as they have it, round its edge, or flat hands on its back: whichever has room where it goes
      const own = end.q.clone().invert(), f = w.figure, flat = Math.abs(dir.dot(f.forward)) < 0.6, local = (v) => V().copy(v).applyQuaternion(own);
      const as = { R: l.grasp.R.hold, L: l.grasp.L.hold }, plate = as.R.how === 'edge', to = gripsAt(l, part.size, dir, end.q);
      const ways = [as, ...(to.L ? [to] : []), ...(plate || to.R.how === 'edge' ? [flat ? f.forward : UP, null].map((v) => palmsFor(part.size, local(dir), local(f.right), v && local(v))) : [])];
      const costs = ways.map((g, i) => gripCost(l, g, end.p, end.q) + (i ? 0.02 : 0)), best = ways[costs.indexOf(Math.min(...costs))];
      if (best !== as && Math.min(...costs) < costs[0] - 0.1) { const after = function* () { yield 0.12; yield* l.grab('L', part, best.L, { quick: true }); }; yield [l.grab('R', part, best.R, { quick: true }), after()]; }
    } else if (act.item != null && l.grasp.R?.thing === part && l.grasp.R.hold.how === 'pinch') {
      const to = gripsAt(l, part.size, dir, end.q), as = { R: l.grasp.R.hold };
      if (!to.L && gripCost(l, to, end.p, end.q) < gripCost(l, as, end.p, end.q) - 0.5) yield* l.grab('R', part, to.R, { quick: true });
    }
    part.to(end, { time: (act.press ? 0.46 : 0.32) + part.heft * 0.4 + 2.4 * Math.max(0, off - 0.08), straight: true });
    yield () => part.u > 0.97;
    part.put(end.p, end.q);
    placed = true;
    job.give('placed');
    w.sound(act.sound ?? 'clack', end.p, 0.6);
    w.figure.bump(0.7);
    for (const side of ['R', 'L']) { const { thing, hold } = l.grasp[side] ?? {}; if (thing === part && hold.inward) hold.at.addScaledVector(hold.inward, -0.05); }      // off its back again, the way they came
    yield 0.16;                                                // the hands stay a moment: is it in?
  } finally {
    if (part && !placed && !act.own) { part.put(end.p, end.q); job.give('placed'); }          // own: whoever asked brings it to its place themselves
    if (part) letPart(l, part, act.leave ?? (act.keep ? undefined : false));
  }
  yield 0.06;
}

// placed without anybody having carried it: the stand-in goes where it would have gone
function placeAtOnce(w, act) {
  if (!act.object) return;
  const part = partFor({ w }, act);
  part.hold();
  part.put(vec(act.at ?? act.to), quat(act.turn ?? act.toTurn));
  part.leave(act.leave ?? (act.keep || act.act === 'remove' ? undefined : false));
}

// dir, turn: the way it will go in later and how it will stand then, so that it is taken hold of the right way at once
function* pick(l, act, job) { yield* pickUp(l, act, job, (vec(act.dir) ?? DOWN.clone()).normalize(), quat(act.turn ?? act.fromTurn)); }

// goes somewhere with whatever it holds
function* goTo(l, act, job) {
  const { w } = l, at = vec(act.at), f = w.figure;
  const top = w.crew.benches[0]?.z ?? 0.97;                  // nobody goes along below the bench
  if (act.bench !== false && at.z < top - 0.07) at.z = top + 0.18;
  w.stance = null;
  if (l.part) l.part.to(carrying(l, l.part), { time: 0.5 });
  w.travel = at;
  l.focus = vec(act.face) ?? V().copy(at).addScaledVector(V().copy(at).sub(f.pos).setZ(0).normalize(), 0.8);
  const there = () => f.pos.distanceTo(at) < 0.1;
  there.patience = clamp(f.pos.distanceTo(at) * 2, 2, 20);
  try { yield there; } finally { w.travel = null; if (act.stay !== false) { w.home.copy(at); if (act.face) w.facing.copy(vec(act.face)); } }
  job.give('arrived');
}

// ---- screws

function* bolt(l, act, job) {
  const { w } = l, list = points(act), ready = [];
  let over = false;
  if (l.part) yield* l.setDown();
  const first = list[Math.min(job.taken, list.length - 1)];
  if (!first) return;
  yield* l.near(vec(first.at), { dir: vec(first.dir), wait: false });
  // from below: a hex key. Where neither driver nor hand has room: a long one, and the screw goes in on its tip
  const tight = !act.tool && list.some((one) => l.cramped(vec(one.at), vec(one.dir ?? DOWN).normalize())), name = act.tool ?? (tight ? 'longkey' : vec(first.dir).z > 0.35 ? 'hexkey' : 'driver');
  const bring = function* () {
    if (l.grasp.L) yield* l.putAway('L');
    for (let i, n = 0; (i = job.take()) !== undefined; n++) {
      const one = list[i], at = vec(one.at), dir = vec(one.dir ?? DOWN).normalize(), long = (one.length ?? 12) / 1000;
      const thing = w.loose(l, 'screw', screw(one.size ?? 4, one.length ?? 12)), turn = new Quaternion().setFromUnitVectors(V(0, 0, -1), dir);
      const hold = { how: 'pen', at: V(0, 0, 0.007), way: [0, 0, 1], dip: 0.72 };                  // by its head, the hand well away from the work
      if (n % 6 === 0) {                                          // a handful at a time from the tin
        const tin = w.box.screws(V());
        thing.put(tin, turn);
        thing.group.visible = false;
        yield* l.grab('L', thing, { free: { up: V(0, 0, -1).addScaledVector(w.figure.forward, 0.3), palm: V().copy(w.figure.right) }, at: V(0, 0, 0.004) }, { quick: true });
        w.sound('rattle', tin, 0.4);
      } else {
        thing.put(l.hand('L').tip(V()), turn);
        yield* l.grab('L', thing, hold, { quick: !tight });
      }
      l.grasp.L.hold = hold;
      // one sees it when the fingers have it, not while they still change their grip
      const seen = () => { if (!thing.group.visible && (thing.u >= 1 || l.hand('L').tip(V()).distanceTo(thing.p) < 0.025)) thing.group.visible = true; return true; };
      thing.group.visible = false;
      seen();
      if (tight || (name === 'driver' && !roomForFingers(l, at, dir, long))) {
        const s = { i, one, at, dir, long, thing, turn, meet: meeting(l, at, dir) };
        thing.to({ p: s.meet, q: turn });
        yield () => seen() && thing.u > 0.9 && ready.length < 1;
        thing.group.visible = true;
        ready.push(s);
        const taken = () => s.taken;
        taken.patience = 6;
        yield taken;
        l.letGo('L');
        yield 0.05;
        continue;
      }
      thing.to({ p: V().copy(at).addScaledVector(dir, -long - 0.03), q: turn });
      yield () => seen() && thing.u > 0.9 && ready.length < 2;
      thing.group.visible = true;
      thing.to({ p: V().copy(at).addScaledVector(dir, -long * 0.82), q: turn }, { time: 0.13, straight: true });
      yield () => thing.there;
      l.letGo('L');
      ready.push({ i, one, at, dir, long, thing, turn });
      yield 0.05;
    }
    over = true;
  };
  const drive = function* () {
    const tool = yield* l.take('R', name);
    for (;;) {
      const next = () => ready.length > 0 || over;
      next.patience = 5;
      yield next;
      const s = ready.shift();
      if (!s) { if (over) break; continue; }
      l.turnTo(s.at);
      if (name !== 'driver') yield* crank(l, tool, s); else yield* spinIn(l, tool, s);
      // act.leave: a group that keeps the screw until whoever draws the robot shows its own
      if (act.leave) act.leave.attach(s.thing.object);
      job.give('fixed', { index: s.i, bolt: s.one, screw: act.leave ? s.thing.object : null });
      w.forget(l, s.thing);
      w.figure.bump(0.3);
    }
  };
  try { yield [bring(), drive()]; } finally { for (const x of [...(l.loose ?? [])]) w.forget(l, x); }
}

// Has the hand that holds the screw room where it goes in, or is there metal all round? Then the screw goes in on the tip of the driver
function roomForFingers(l, at, dir, long) {
  const { w: { crew: { space }, figure: f } } = l;
  if (!space) return true;
  const p = V().copy(at).addScaledVector(dir, -long - 0.02), to = V().copy(f.pos).sub(p).addScaledVector(f.right, -0.3);
  to.addScaledVector(dir, -to.dot(dir)).normalize();
  return space.crowded(V().copy(p).addScaledVector(to, 0.045), 0.026) < 0.12 && space.crowded(V().copy(p).addScaledVector(to, 0.085), 0.022) < 0.2;
}

function* spinIn(l, tool, s) {
  const head = (s.one.size ?? 4) / 1000 * 0.55, stand = (rise, back = 0) => l.stand(V().copy(s.at).addScaledVector(s.dir, -rise - head), s.dir, { back });
  if (s.meet) yield* onTip(tool, stand(0).q, s, head);
  tool.to(stand(s.long * 0.82, 0.035));
  if (s.meet) while (tool.u < 0.94) { yield; rideOn(tool, s, head); }
  else {
    const free = () => tool.u > 0.94 && (l.grasp.L || l.hand('L').p.distanceTo(s.at) > 0.1);
    free.patience = 0.8;
    yield free;
  }
  tool.to(stand(s.long * 0.82), { time: 0.1, straight: true });
  if (s.meet) while (!tool.there) { yield; rideOn(tool, s, head); } else yield () => tool.there;
  const T = clamp(0.2 + s.long * 9, 0.26, 0.6), grip = l.grasp.R;
  grip.trigger = 1; tool.turning = 38;
  l.w.sound('whirr', s.at, 0.8);
  const pose = stand(0), q0 = s.turn.clone(), spin = new Quaternion();
  let u = 0;
  // the driver follows the screw down
  tool.to((p, q) => { const j = 0.0006 * Math.sin(u * 90); p.copy(pose.p).addScaledVector(s.dir, -(1 - u) * s.long * 0.82).add(_j.set(j, -j, 0)); q.copy(pose.q); }, { time: 0.02, straight: true });
  while (u < 1) {
    u = Math.min(1, u + (yield) / T);
    s.thing.put(V().copy(s.at).addScaledVector(s.dir, -(1 - u) * s.long * 0.82), q0.clone().multiply(spin.setFromAxisAngle(UP, u * 20)));
  }
  tool.turning = 6; grip.trigger = 0.35;
  l.w.sound('click', s.at, 0.7);
  yield 0.05;
  tool.turning = 0;
  tool.to(stand(0, 0.05), { time: 0.15, straight: true });
  yield 0.09;
}
const _j = V();

// A key that is turned by hand: quick rounds, the hand goes round with it
// where a screw is put on the tip of the long key: above everything, a little toward the maker
function meeting(l, at, dir) {
  const { space } = l.w.crew, p = V().copy(at).addScaledVector(dir, -0.05);
  p.z = Math.max(p.z, space.above(at)) + 0.01;
  return p.addScaledVector(V().copy(l.w.figure.pos).sub(p).setZ(0).normalize(), 0.05);
}

const ROUND = Array.from({ length: 11 }, (_, k) => ((k + 1) * Math.PI) / 6);
function* crank(l, tool, s) {
  const f = l.w.figure, head = (s.one.size ?? 4) / 1000 * 0.4, z = V().copy(s.dir).negate(), y0 = V().copy(f.pos).addScaledVector(f.right, f.radius).sub(s.at);
  y0.addScaledVector(z, -y0.dot(z)).normalize();
  l.roomFor('R', s.at, z, y0);
  const spin = new Quaternion(), turns = clamp(s.long * 130, 1.4, 2.4), hold = l.grasp.R, usual = hold.hold;
  const base = l.stand(V().copy(s.at).addScaledVector(s.dir, -head), s.dir, { toward: y0 });
  // no room to go round: to and fro, as with a ratchet, as far as there is room
  const free = (angle) => l.roomAt('R', base.p, z, V().copy(y0).applyAxisAngle(z, angle)), tight = l.cramped(s.at, s.dir) || !ROUND.every(free);
  const swing = [0.42, 0.28, 0.16].find((far) => free(far) && free(-far)) ?? 0.12;
  let u = 0;
  if (s.meet) yield* onTip(tool, base.q, s, head);
  hold.hold = { ...usual, free: { up: V().copy(y0).multiplyScalar(-0.8).addScaledVector(s.dir, 0.7), palm: V().copy(s.dir).addScaledVector(y0, 0.4) } };
  tool.to({ p: V().copy(base.p).addScaledVector(s.dir, -s.long * 0.82 - 0.03), q: base.q });
  if (s.meet) while (tool.u < 0.92) { yield; rideOn(tool, s, head); } else yield () => tool.u > 0.92;
  tool.to((p, q) => { p.copy(base.p).addScaledVector(s.dir, -(1 - u) * s.long * 0.82); q.copy(spin.setFromAxisAngle(z, tight ? swing * Math.sin(u * turns * 9) : -u * turns * Math.PI * 2)).multiply(base.q); }, { time: 0.12, straight: true });
  if (s.meet) while (!tool.there) { yield; rideOn(tool, s, head); } else yield () => tool.there;
  for (const T = 0.34 * turns + 0.12; u < 1;) {
    u = Math.min(1, u + (yield) / T);
    s.thing.put(V().copy(s.at).addScaledVector(s.dir, -(1 - u) * s.long * 0.82), s.turn.clone().multiply(new Quaternion().setFromAxisAngle(UP, u * turns * 6.28)));
  }
  l.w.sound('click', s.at, 0.5);
  hold.hold = usual;
  tool.to({ p: V().copy(tool.p).addScaledVector(s.dir, -0.05), q: tool.q }, { time: 0.16, straight: true });
  yield 0.1;
}

// The key comes to the screw that the other hand holds up, and takes it along
function* onTip(tool, q, s, head) {
  const at = V().copy(s.meet).addScaledVector(s.dir, -head);
  tool.to({ p: V().copy(at).addScaledVector(s.dir, -0.03), q });
  yield () => tool.u > 0.92;
  tool.to({ p: at, q }, { time: 0.14, straight: true });
  yield () => tool.there;
  s.taken = true;
  yield 0.1;
}
const rideOn = (tool, s, head) => s.thing.put(V().copy(tool.p).addScaledVector(s.dir, head), s.turn);

// Unscrews it, lifts it off, puts it aside. What `object` is goes along
function* remove(l, act, job) {
  const { w } = l, bolts = act.bolts ?? [], from = vec(act.at ?? act.from), to = vec(act.to), dir = (vec(act.dir) ?? DOWN.clone()).normalize();
  let part = null, lifted = false;
  try {
    yield* l.near(from, { dir });
    if (bolts.length) {
      const tool = yield* l.take('R', 'driver');
      for (let i = 0; i < bolts.length; i++) {
        const one = bolts[i], at = vec(one.at), d = vec(one.dir ?? DOWN).normalize(), long = (one.length ?? 12) / 1000, thing = w.loose(l, 'screw', screw(one.size ?? 4, one.length ?? 12)), turn = new Quaternion().setFromUnitVectors(V(0, 0, -1), d);
        thing.group.visible = false; thing.put(at, turn);
        const down = l.stand(at, d, {});
        l.turnTo(at);
        tool.to(l.stand(at, d, { back: 0.03 })); yield () => tool.u > 0.93;
        tool.to(down, { time: 0.1, straight: true }); yield () => tool.there;
        job.give('unscrewed', { index: i });
        thing.group.visible = true;
        tool.turning = -34; w.sound('whirr', at, 0.7);
        for (let u = 0; u < 1;) { u = Math.min(1, u + (yield) / 0.3); const rise = V().copy(at).addScaledVector(d, -long * u); thing.put(rise, turn.clone().multiply(new Quaternion().setFromAxisAngle(UP, -u * 18))); tool.put(V().copy(down.p).addScaledVector(d, -long * u), down.q); }
        tool.turning = 0;
        const tin = w.box.screws(V());
        yield* l.grab('L', thing, { free: { up: V().copy(d).addScaledVector(w.figure.forward, 0.5), palm: V().copy(w.figure.right) }, at: V() }, { quick: true });
        thing.to({ p: tin, q: turn }); yield () => thing.u > 0.9;
        l.letGo('L'); w.forget(l, thing);
        w.sound('rattle', tin, 0.3);
      }
    }
    const own = { ...act, from, size: act.size, fromTurn: act.turn };
    part = yield* pickUp(l, own, { give: () => {} }, dir, quat(act.turn));
    job.give('lifted', { held: part.group });
    lifted = true;
    part.to({ p: V().copy(from).addScaledVector(dir, -0.1), q: part.q }); yield () => part.u > 0.85;
    if (to) {
      yield* carryTo(l, part, to, DOWN);
      part.to({ p: V().copy(to).addScaledVector(UP, 0.05), q: quat(act.toTurn ?? act.turn) }); yield () => part.u > 0.92;
      part.to({ p: to, q: quat(act.toTurn ?? act.turn) }, { time: 0.2, straight: true }); yield () => part.there;
      w.sound('clack', to, 0.5);
    }
    job.give('removed');
  } finally {
    if (part) { if (to) part.put(to, quat(act.toTurn ?? act.turn)); if (!lifted) job.give('lifted'); letPart(l, part, act.leave); }
    for (const x of [...(l.loose ?? [])]) w.forget(l, x);
  }
}

// ---- heat

const outOf = (one, act) => (vec(one.out ?? one.normal ?? act.out) ?? V(0, 0, 1)).normalize();
// palm: where the glove will be that holds it
const tipGoal = (l, at, out, side, how, back = 0) => {
  const z = l.slant(at, out, side, how), s = l.stand(at, V().copy(z).negate(), { side });
  s.p.addScaledVector(z, back);
  s.palm = V().copy(at).addScaledVector(z, l.grasp[side]?.thing?.hold?.at?.[2] ?? 0.09);
  return s;
};
const CLOSE = 0.07;                                                // two gloves nearer than this look like one

function* solder(l, act, job) {
  const { w } = l, list = points(act).map((one) => (one.at ? one : { at: one }));
  if (l.part) yield* l.setDown();
  if (!list.length) return;
  yield* l.near(vec(list[Math.min(job.taken, list.length - 1)].at), { wait: false });
  let iron, wire;
  yield [(function* () { iron = yield* l.take('R', 'iron'); })(), (function* () { wire = yield* l.take('L', 'solder'); })()];
  for (let i; (i = job.take()) !== undefined;) {
    const one = list[i], at = vec(one.at), out = outOf(one, act);
    l.turnTo(at);
    const hot = tipGoal(l, at, out, 'R', { up: 0.8, toMe: 0.3, across: 0.95 }), cold = tipGoal(l, at, out, 'L', { up: 0.8, toMe: 0.2, across: 1.05, apart: hot.palm });
    // no room for two gloves, or only under the top of the bench: the one with the solder waits beside it
    if (cold.palm.distanceTo(hot.palm) < CLOSE || l.inWood(cold.palm) > 0.03) {
      const by = V().copy(out).multiplyScalar(0.05).addScaledVector(w.figure.right, -0.07);
      by.z += l.inWood(cold.palm.add(by));
      cold.p.add(by);
    }
    iron.to({ p: V().copy(hot.p).addScaledVector(out, 0.03), q: hot.q }); wire.to({ p: V().copy(cold.p).addScaledVector(out, 0.045), q: cold.q });
    yield () => iron.u > 0.92;
    iron.to(hot, { time: 0.12, straight: true });
    yield 0.16;
    const feed = V().copy(cold.p).addScaledVector(out, 0.0015);
    wire.to((p, q) => { p.copy(feed).addScaledVector(out, 0.0008 * Math.sin(job.clock * 30)); q.copy(cold.q); }, { time: 0.14, straight: true });
    yield 0.12;
    w.sound('sizzle', at, 0.5);
    const r = (one.size ?? 2.4) / 1000, drop = w.fx.beads.add(at, r * 0.3, { normal: out, flat: 0.75, colour: '#c3c7cc', heat: 0, stays: act.keep ? 1e9 : 6 }), T = 1.15 + between(0, 0.3);
    let puff = 0;
    for (let t = 0; t < T;) { const dt = yield; t += dt; puff -= dt; drop.r = r * lerp(0.3, 1, smooth(0, 0.8, t / T)); if (puff < 0) { puff = 0.07; w.fx.smoke(V().copy(at).addScaledVector(out, 0.004), { size: 0.0035, up: 0.16, life: 1.1, alpha: 0.9 }); } }
    job.give('soldered', { index: i });
    wire.to({ p: V().copy(cold.p).addScaledVector(out, 0.05), q: cold.q }, { time: 0.18, straight: true });
    yield 0.3;                                                    // the iron stays a moment longer than the solder
    iron.to({ p: V().copy(hot.p).addScaledVector(out, 0.04), q: hot.q }, { time: 0.3, straight: true });
    w.fx.smoke(at, { size: 0.004, up: 0.14, alpha: 0.7 });
    yield 0.1;
  }
}

function* weld(l, act, job) {
  const { w } = l, f = w.figure, path = act.path.map((p) => vec(p)), L = pathLength(path), out = outOf({}, act), T = act.seconds ?? clamp(L * 22, 1.1, 6), r = (act.width ?? 5) / 2000;
  if (l.part) yield* l.setDown();
  yield* l.near(along(path, L / 2));
  let torch, rod;
  yield [(function* () { torch = yield* l.take('R', 'torch'); })(), (function* () { rod = yield* l.take('L', 'fillerrod'); })()];
  // the arc walks from the left hand to the right hand, as it is done
  if (path[0].clone().sub(path.at(-1)).dot(f.right) > 0) path.reverse();
  const go = heading(path, L / 2);
  let d = 0, weave = 0;
  const hold = tipGoal(l, path[0], out, 'R', { up: 0.95, toMe: 0.35, across: 0.6 }), feed = tipGoal(l, path[0], out, 'L', { up: 0.62, toMe: 0.2, across: 0.95, apart: hold.palm });
  const heart = V(), side = V().crossVectors(out, go);
  const at = () => along(path, d, heart).addScaledVector(side, Math.sin(weave) * r * 0.5);
  try {
    torch.to((p, q) => { p.copy(at()).addScaledVector(out, 0.006); q.copy(hold.q); });
    let dab = 0;
    rod.to((p, q) => { p.copy(at()).addScaledVector(out, 0.003 + 0.007 * dab).addScaledVector(go, 0.004); q.copy(feed.q); });
    yield () => torch.there;
    w.figure.visorTo = 1;
    if (f.masked) { const down = () => f.visor > 0.97; down.patience = 0.9; yield down; yield 0.12; } else yield 0.08;
    w.sound('arc', at(), 1);
    let last = -1, spark = 0;
    for (let t = 0; t < T;) {
      const dt = yield;
      t += dt; weave += dt * 26; dab = Math.max(0, Math.sin(t * 13)); d = L * Math.min(1, t / T);
      const p = at();
      l.turnTo(p);
      w.fx.arc(V().copy(p).addScaledVector(out, 0.002), 1, '#a9c8ff');
      if (!f.masked) f.squint = 0.8;                                 // no mask: eyes shut to a slit
      const n = Math.floor(d / (r * 0.62));
      if (n !== last) { last = n; w.fx.beads.add(V().copy(along(path, d)).addScaledVector(out, r * 0.1), r, { normal: out, flat: 0.5, heat: 1, stays: act.keep ? 1e9 : 7 }); }
      spark -= dt;
      if (spark < 0) { spark = 0.05; w.fx.sparks(p, V().copy(out).addScaledVector(go, 0.3), 1 + Math.floor(Math.random() * 3), { speed: 1.2, wide: 0.9, colour: '#ffb060', size: 0.0011, floor: act.floor }); if (Math.random() < 0.3) w.fx.smoke(p, { size: 0.006, up: 0.2, alpha: 0.8 }); }
      job.give('progress', { k: t / T });
    }
    job.give('welded');
    torch.to({ p: V().copy(torch.p).addScaledVector(out, 0.06), q: torch.q });
    yield 0.25;
    f.visorTo = 0;
    yield 0.35;                                                     // looks at the seam while it cools
  } finally { f.visorTo = 0; }
}

// ---- hand work

function* glue(l, act, job) {
  const { w } = l, list = points(act).map((one) => (one.at ? one : { at: one }));
  if (l.part) yield* l.setDown();
  if (!list.length) return;
  yield* l.near(vec(list[Math.min(job.taken, list.length - 1)].at), { wait: false });
  const bottle = yield* l.take('R', 'glue'), f = w.figure;
  for (let i; (i = job.take()) !== undefined;) {
    const one = list[i], at = vec(one.at), out = outOf(one, act), pose = tipGoal(l, at, out, 'R', { up: 1, toMe: 0.35, across: 0.3 });
    l.turnTo(at);
    bottle.to({ p: V().copy(pose.p).addScaledVector(out, 0.012), q: pose.q });
    yield () => bottle.u > 0.95;
    bottle.to(pose, { time: 0.1, straight: true });
    yield 0.1;
    const r = (one.size ?? 4) / 2000, drop = w.fx.beads.add(at, r * 0.2, { normal: out, flat: 0.45, colour: act.colour ?? '#f2e9cf', heat: 0, metal: 0, stays: act.keep ? 1e9 : 8 });
    l.grasp.R.trigger = 1;
    for (let t = 0; t < 0.24;) { t += yield; drop.r = r * smooth(0, 0.24, t); }
    job.give('glued', { index: i });
    f.bump(0.15);
    bottle.to({ p: V().copy(pose.p).addScaledVector(out, 0.03), q: pose.q }, { time: 0.13, straight: true });
    yield 0.07;
  }
}

// leans on something with both palms until it goes home
function* press(l, act, job) {
  const { w } = l, at = vec(act.at), dir = (vec(act.dir) ?? DOWN.clone()).normalize(), f = w.figure, wide = act.wide ?? 0.05, side = V();
  yield* l.empty();
  yield* l.near(at, { dir });
  if (act.light) { yield* pushIn(l, act, job, at, dir); return; }
  side.copy(f.right).addScaledVector(dir, -f.right.dot(dir)).normalize();
  let depth = -0.05;
  const T = act.seconds ?? 0.75, fingers = V().copy(f.forward).addScaledVector(dir, -f.forward.dot(dir) - 0.35);
  if (fingers.lengthSq() < 0.05) fingers.copy(UP);
  const palm = (s) => ({ ph: 'press', at: V().copy(at).addScaledVector(side, s * wide).addScaledVector(dir, depth), flat: -0.1, up: V().copy(fingers).addScaledVector(side, -s * 0.35), palm: dir, pose: 'flat', stiff: true, touch: 1, k: 1.4 });
  for (let t = 0; t < 0.42;) { depth = -0.04; t += yield { R: palm(1), L: palm(-1) }; }
  for (let t = 0, hit = false; t < T;) {
    const u = t / T;
    depth = u < 0.3 ? -0.04 - 0.02 * Math.sin((u / 0.3) * Math.PI) : -0.04 * (1 - smooth(0.3, 0.42, u)) + 0.0012 * Math.sin(t * 60) * (u < 0.7 ? 1 : 0);
    if (!hit && u > 0.42) { hit = true; f.bump(1.4); }
    t += yield { R: palm(1), L: palm(-1) };
  }
  job.give('pressed');
  w.sound('clack', at, 0.9);
  w.fx.mark('burst', V().copy(at).addScaledVector(dir, -0.02), { size: 0.06, life: 0.25, rise: 0, tint: w.tint });
}

// a small plug goes home under one finger
function* pushIn(l, act, job, at, dir) {
  const { w } = l, f = w.figure, T = act.seconds ?? 0.8, up = V().copy(dir).addScaledVector(f.forward, 0.45).normalize();
  const finger = (off) => ({ ph: 'push', at: V().copy(at).addScaledVector(dir, off), tip: 1, up, palm: V().copy(f.right).multiplyScalar(-0.5).addScaledVector(dir, 0.6), pose: 'point', stiff: true, k: 1.2 });
  for (let t = 0; t < 0.45;) t += yield { R: finger(-0.012) };
  for (let t = 0, hit = false; t < T;) {
    const u = t / T, off = u < 0.35 ? -0.012 - 0.008 * smooth(0, 0.35, u) : -0.02 * (1 - smooth(0.35, 0.5, u));
    if (!hit && u > 0.5) { hit = true; f.bump(0.4); job.give('pressed'); w.sound('tap', at, 0.6); }
    t += yield { R: finger(off) };
  }
}

// taps with a hammer
function* hammer(l, act, job) {
  const { w } = l, at = vec(act.at), dir = (vec(act.dir) ?? DOWN.clone()).normalize(), times = act.times ?? 3, f = w.figure;
  if (l.part) yield* l.setDown();
  yield* l.near(at, { dir });
  const tool = yield* l.take('R', 'hammer'), home = l.stand(at, dir, { side: 'R' }), x = V(1, 0, 0).applyQuaternion(home.q), grip = vec(tool.hold.at).applyQuaternion(home.q).add(home.p), swing = new Quaternion();
  let a = 0.75;
  // it swings about the fist
  tool.to((p, q) => { swing.setFromAxisAngle(x, -a); p.copy(home.p).sub(grip).applyQuaternion(swing).add(grip); q.copy(swing).multiply(home.q); });
  yield () => tool.u > 0.95;
  for (let i = 0; i < times; i++) {
    const T = between(0.32, 0.4), high = between(0.75, 1.05);
    for (let t = 0, hit = false; t < T;) {
      const u = t / T;
      a = u < 0.62 ? high * smooth(0, 0.62, u) : high * (1 - ((u - 0.62) / 0.3) ** 2.2);
      if (a <= 0 || u > 0.92) { a = 0.1 * smooth(0.92, 1, u); if (!hit) { hit = true; w.sound('hammer', at, 0.9); w.fx.sparks(at, V().copy(dir).negate(), 3, { speed: 1, wide: 1, size: 0.001 }); f.bump(0.6); job.give('hit', { index: i }); } }
      t += yield;
    }
  }
  job.give('tapped');
  a = 0.9;
  yield 0.12;
}

// Two pulleys and something that goes round both: { a: { at, r }, b: { at, r }, axis, width, chain }
function hull(a, ra, b, rb, u, v, out, n) {
  const d = V().copy(b).sub(a), x = d.dot(u), y = d.dot(v), far = Math.hypot(x, y) || 1e-6, mid = Math.atan2(y, x), open = Math.acos(clamp((ra - rb) / far, -1, 1)), h = Math.floor(n / 2);
  const put = (i, c, r, w) => out[i].copy(c).addScaledVector(u, Math.cos(w) * r).addScaledVector(v, Math.sin(w) * r);
  for (let i = 0; i < h; i++) put(i, b, rb, mid - open + (2 * open * i) / (h - 1));
  for (let i = h; i < n - 1; i++) put(i, a, ra, mid + open + ((2 * Math.PI - 2 * open) * (i - h)) / (n - h - 2));
  out[n - 1].copy(out[0]);
}

function* belt(l, act, job) {
  const { w } = l, f = w.figure, a = { at: vec(act.a.at), r: act.a.r }, b = { at: vec(act.b.at), r: act.b.r }, axis = vec(act.axis).normalize(), mid = V().lerpVectors(a.at, b.at, 0.5), N = 57;
  const front = f.radius * 1.25, rest = (s) => V().copy(f.pos).addScaledVector(f.forward, front).addScaledVector(f.up, -0.3 * f.radius).addScaledVector(f.right, s * 0.42 * f.radius), brought = l.part;
  // it comes along as it lay there; in front of the body it is pulled open
  if (brought) { l.turnTo(mid); brought.to((p, q) => { p.copy(rest(0)); q.copy(brought.q); }, { time: 0.4 }); yield () => brought.u > 0.9; }
  yield* l.empty();
  if (axis.dot(V().copy(f.pos).sub(mid)) < 0) axis.negate();             // it goes on from the side somebody stands on
  yield* l.near(mid, { dir: V().copy(axis).negate() });
  const u = V(1, 0, 0).addScaledVector(axis, -axis.x);
  if (u.lengthSq() < 0.05) u.set(0, 1, 0).addScaledVector(axis, -axis.y);
  u.normalize();
  const v = V().crossVectors(axis, u), away = V().copy(b.at).sub(a.at);
  away.addScaledVector(axis, -away.dot(axis)).normalize();
  // the hand on the right takes the end that is on the right
  const swap = away.dot(f.right) < 0, sa = swap ? 'R' : 'L', sb = swap ? 'L' : 'R';
  const strand = new Strand(w.crew.group, { most: N, sides: 8, closed: true, colour: act.colour ?? (act.chain ? '#8e929a' : '#1b1c20'), metalness: act.chain ? 1 : 0, roughness: act.chain ? 0.35 : 0.75 }), ring = Array.from({ length: N }, () => V());
  const wide = (act.width ?? 8) / 1000, A = V(), B = V();
  // k: 0 in front of the body … 1 round the pulley
  let ka = 0, kb = 0, pull = 0;
  const way = (from, to, k, out) => { const e = ease(clamp(k, 0, 1)), hover = smooth(0.55, 1, k); return out.lerpVectors(from, to, Math.min(1, e * 1.15)).addScaledVector(axis, 0.045 * (k > 0 ? 1 - hover : 1)); };
  const draw = () => {
    way(rest(sideOf(sa)), a.at, ka, A); way(rest(sideOf(sb)), b.at, kb, B);
    B.addScaledVector(away, pull * 0.02);
    const ra = lerp(0.014, a.r, smooth(0.3, 0.9, ka)), rb = lerp(0.014, b.r, smooth(0.6, 1, kb));
    hull(A, ra, B, rb, u, v, ring, N);
    strand.set(ring, 0.0012 + (act.chain ? 0.002 : 0), { axis, wide });
    const hook = (c, r, s) => { const d = V().copy(away).multiplyScalar(s); return { ph: 'belt', at: V().copy(c).addScaledVector(d, r).addScaledVector(axis, wide / 2), up: V().copy(axis).multiplyScalar(-0.95).addScaledVector(d, -0.25), palm: V().copy(d).multiplyScalar(-1).addScaledVector(axis, -0.2), pose: 'pen', tip: 2, stiff: true, k: 1.3 }; };
    return { [sa]: hook(A, ra, -1), [sb]: hook(B, rb, 1) };
  };
  try {
    strand.visible = Boolean(brought);
    job.give('drawn');                                                       // from here on it is this one that is seen
    for (let t = 0; t < (brought ? 0.15 : 0.3);) t += yield draw();
    strand.visible = true;
    w.sound('snap', A, 0.3);
    for (let t = 0; t < 0.2;) { pull = 0.8 * Math.sin((t / 0.2) * Math.PI); t += yield draw(); }        // a tug: is it sound?
    l.turnTo(a.at);
    for (let t = 0; ka < 1;) { t += yield draw(); ka = Math.min(1, t / 0.5); }
    w.figure.bump(0.4);
    l.turnTo(b.at);
    for (let t = 0; kb < 1;) { t += yield draw(); kb = Math.min(1, t / 0.65); pull = 1.3 * Math.sin(kb * Math.PI) ** 0.7; }
    job.give('belted');
    strand.visible = false;
    w.sound('snap', b.at, 0.9);
    f.bump(1);
    w.fx.mark('burst', V().copy(b.at).addScaledVector(axis, 0.02), { size: 0.05, life: 0.22, rise: 0, tint: w.tint });
    // a thumb turns it to see that it runs
    const push = V().crossVectors(axis, away).normalize();
    if (push.z < 0) push.negate();
    for (let t = 0; t < 0.45;) { const s = Math.sin(t * 14) * 0.012; t += yield { [sb]: { ph: 'try', at: V().lerpVectors(a.at, b.at, 0.6).addScaledVector(push, Math.max(a.r, b.r)).addScaledVector(away, s), tip: 1, up: V().copy(push).negate().addScaledVector(axis, -0.4), palm: V().copy(axis).negate(), pose: 'point', k: 1.4 } }; }
  } finally { strand.dispose(); }
}

// Lays a wire along a path. Who draws the wire follows the 'progress' event (k: 0..1): its end is always under the fingers
function* wire(l, act, job) {
  const { w } = l, f = w.figure, path = act.path.map((p) => vec(p)), L = pathLength(path), T = act.seconds ?? clamp(0.7 + L * 4.5, 1, 4.5), out = outOf({}, act), colour = act.colour ?? 'red';
  yield* l.empty();
  yield* l.near(along(path, L / 2), { wait: false });
  const model = spool(colour), reel = w.loose(l, 'spool', model), strand = new Strand(w.crew.group, { most: 22, sides: 6, colour: act.hex ?? undefined, roughness: 0.45 }), end = V(), from = V();
  if (!act.hex) strand.mesh.material.color.set({ red: '#d3332b', black: '#1d1e22', yellow: '#f2b01e', blue: '#2560bd', green: '#2f8f4e', white: '#eeece6', orange: '#ee6b1c' }[colour] ?? colour);
  model.scale.setScalar(TOOLFIT);
  let d = 0;
  // deep between the parts fingers do not fit: there it is laid with tweezers
  const { space } = w.crew, deep = Boolean(space) && [0.15, 0.35, 0.5, 0.65, 0.85].filter((k) => space.crowded(V().copy(along(path, L * k)).addScaledVector(UP, 0.045), 0.022) > 0.25).length > 1;
  let pliers = null;
  const tip = () => along(path, d, end), press = (p, more = 0) => ({ ph: 'lay', at: V().copy(p).addScaledVector(out, 0.004 + more), tip: 2, up: V().copy(out).multiplyScalar(-0.8).addScaledVector(f.forward, 0.55), palm: V().copy(f.right).multiplyScalar(-0.7).addScaledVector(out, -0.4), pose: 'pen', stiff: true, k: 1.3 });
  try {
    reel.put(V().copy(f.pos).addScaledVector(f.right, -f.radius).addScaledVector(f.forward, 0.6 * f.radius), quat());
    reel.group.visible = false;
    yield* l.clear('L');
    l.grasp.L = { thing: reel, hold: { how: 'bar', at: [0, 0, 0], rod: [1, 0, 0], thick: 0.019 * TOOLFIT }, firm: true, key: `reel ${job.id}` };
    reel.to((p, q) => { p.copy(tip()).addScaledVector(UP, 0.165).addScaledVector(f.right, -0.10).addScaledVector(f.forward, -0.06); q.setFromUnitVectors(V(1, 0, 0), f.right); }, { time: 0.5 });
    strand.visible = false;
    l.turnTo(path[0]);
    if (deep) {
      pliers = yield* l.take('R', 'tweezers');
      const { q: turn } = tipGoal(l, along(path, L / 2), UP, 'R', { up: 1.1, toMe: 0.25, across: 0.35 });
      pliers.to((p, q) => { p.copy(tip()).addScaledVector(out, 0.0015); q.copy(turn); }, { time: 0.4 });
      yield 0.25;
    }
    const lay = (p, more) => (pliers ? {} : { R: press(p, more) });
    // one sees the reel when the hand has it, not while the hand is still on its way: it would hang in the air alone
    const seen = () => { reel.group.visible ||= l.hand('L').grip(V()).distanceTo(reel.p) < 0.055; };
    for (let t = 0; t < 0.5;) { t += yield lay(path[0], 0.02 * (1 - smooth(0.2, 0.5, t))); if (t > 0.14) seen(); if (t > 0.3 && reel.group.visible) { strand.visible = true; reel.point([0, 0, -0.018 * TOOLFIT], from); strand.hang(from, tip(), 0.0012, { slack: 0.12, n: 20 }); } }
    for (let t = 0; t < T;) {
      const u = Math.min(1, t / T);
      d = L * (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2) * 0.35 + L * u * 0.65;
      job.give('progress', { k: d / L });
      l.turnTo(tip());
      reel.point([0, 0, -0.018 * TOOLFIT], from);
      seen();
      strand.visible = reel.group.visible;
      strand.hang(from, end, 0.0012, { slack: 0.12, n: 20 });
      reel.object.rotation.x += 0.12;
      t += yield lay(end, 0.003 * Math.max(0, Math.sin(t * 16)));
    }
    d = L;
    job.give('progress', { k: 1 });
    job.give('laid');
    w.sound('tap', path.at(-1), 0.4);
    strand.visible = false;
    for (let t = 0; t < 0.22;) t += yield lay(path.at(-1), -0.003 * Math.sin((t / 0.22) * Math.PI));
  } finally { strand.dispose(); l.letGo('L'); w.forget(l, reel); }
}

// Which way round a small thing is pushed in, so that the fingers and the hand above them have room between the walls: → the way its back looks
function roomRound(l, at, dir, first) {
  const { space } = l.w.crew, z = V().copy(dir).negate(), y0 = V().copy(first).addScaledVector(z, -first.dot(z)).normalize(), p = V(), x = V();
  if (!space) return y0;
  let best = null;
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.1, -2.1, 2.7, -2.7]) {
    const y = y0.clone().applyAxisAngle(z, turn);
    x.crossVectors(y, z);
    const there = (up, back, side, r) => space.crowded(p.copy(at).addScaledVector(z, up).addScaledVector(y, back).addScaledVector(x, side), r);
    const cost = there(0.03, 0, 0.03, 0.01) + there(0.03, 0, -0.03, 0.01) + 1.5 * there(0.055, 0.02, 0, 0.026) + 2 * there(0.09, 0.035, 0, 0.034) + Math.abs(turn) * 0.05;
    if (!best || cost < best.cost - 1e-6) best = { y, cost };
  }
  return best.y;
}

function* plug(l, act, job) {
  const { w } = l, at = vec(act.at), dir = (vec(act.dir) ?? DOWN.clone()).normalize(), f = w.figure;
  if (l.part) yield* l.setDown();
  if (l.grasp.R) yield* l.putAway('R');
  yield* l.near(at, { dir, wait: false });
  const thing = w.loose(l, 'plug', act.object ?? plugModel(act.colour ?? 'yellow')), q = l.stand(at, dir, { toward: roomRound(l, at, dir, V(0.01, 0.02, 1)) }).q;
  try {
    thing.put(vec(act.from) ?? V().copy(l.hand('R').p), q);
    const hold = { how: 'pinch', at: [0, 0, 0.011], up: [0, -0.35, -0.94], palm: [0, -0.94, 0.35] };
    if (act.from) yield* l.grab('R', thing, hold); else l.grasp.R = { thing, hold, firm: true, key: `plug ${job.id}` };
    thing.to({ p: V().copy(at).addScaledVector(dir, -0.03), q }); yield () => thing.u > 0.95;
    // it needs a wiggle before it gives in
    for (let t = 0; t < 0.3;) { t += yield; thing.put(V().copy(at).addScaledVector(dir, -0.03 * (1 - smooth(0, 0.18, t)) - 0.006 + 0.0012 * Math.sin(t * 50)), q); }
    thing.to({ p: at, q }, { time: 0.07, straight: true }); yield () => thing.there;
    job.give('plugged');
    w.sound('click', at, 0.9);
    f.bump(0.7);
    yield 0.12;
  } finally { l.letGo('R'); w.forget(l, thing); }
}

// the other hand holds down what is measured (acts-near.js puts this in: it knows how a palm lies on a robot)
let rests = () => {};
export const useRests = (fn) => { rests = fn; };

function* measure(l, act, job) {
  const { w } = l, f = w.figure, a = vec(act.a), b = vec(act.b), d = a.distanceTo(b), mid = V().lerpVectors(a, b, 0.5), out = outOf({}, act), mm = Math.round(d * 10000) / 10;
  if (l.part) yield* l.setDown();
  if (V().copy(b).sub(a).dot(f.right) < 0) { const t = a.clone(); a.copy(b); b.copy(t); }
  yield* l.near(mid);
  if (act.rest) { if (l.grasp.L) yield* l.putAway('L'); rests(l, act.rest); }
  if (d < 0.11) {
    if (l.grasp.L) yield* l.putAway('L');
    const tool = yield* l.take('R', 'caliper'), x = V().copy(b).sub(a).normalize(), z = V().copy(out).addScaledVector(x, -out.dot(x)).normalize(), q = new Quaternion().setFromRotationMatrix(l.pair.basis(x, V().crossVectors(z, x), z));
    let open = d + 0.02;
    tool.tool.open(open);
    tool.to({ p: V().copy(a).addScaledVector(z, 0.03), q }); yield () => tool.u > 0.94;
    tool.to({ p: a, q }, { time: 0.14, straight: true }); yield () => tool.there;
    for (let t = 0; t < 0.34;) { t += yield; open = d + 0.02 * (1 - smooth(0, 0.3, t)); tool.tool.open(open); }
    w.sound('click', mid, 0.4);
    job.give('measured', { mm });
    yield act.hold ?? 0.45;                              // reads it
    tool.to({ p: V().copy(a).addScaledVector(z, 0.05), q }, { time: 0.2, straight: true }); yield 0.15;
    tool.tool.open(0.012);
  } else {
    const tool = yield* l.take('R', 'tape'), dir = V().copy(a).sub(b).normalize(), pose = l.stand(b, dir, { toward: out });
    if (l.grasp.L) yield* l.putAway('L');
    const hook = () => ({ L: { ph: 'hook', at: V().copy(a).addScaledVector(out, 0.004), tip: 1, up: V().copy(out).multiplyScalar(-0.8).addScaledVector(dir, -0.35), palm: V().copy(f.forward).negate(), pose: 'point', stiff: true } });
    // starts closed at a, then the case runs along to b
    let k = 0;
    tool.to((p, q) => { p.lerpVectors(a, b, k); q.copy(pose.q); });
    for (let t = 0; t < 0.6 || !tool.there;) { t += yield hook(); if (t > 2) break; }
    for (let t = 0; k < 1;) { t += yield hook(); k = smooth(0, 0.55, t); tool.tool.stretch(d * k); }
    w.sound('click', b, 0.4);
    job.give('measured', { mm });
    for (let t = 0; t < 0.5;) t += yield hook();
    for (let t = 0; t < 0.16;) { t += yield; tool.tool.stretch(d * (1 - t / 0.16)); }
    tool.tool.stretch(0.01);
    w.sound('clack', b, 0.5);
  }
}

export const FILE = [-0.115, 0.215];                                // m: how far the file reaches to both sides of the edge it works on, with its strokes
function* file(l, act, job) {
  const { w } = l, a = vec(act.edge[0]), b = vec(act.edge[1]), out = outOf({}, act), n = act.strokes ?? 6, mid = V().lerpVectors(a, b, 0.5), f = w.figure;
  if (l.part) yield* l.setDown();
  if (l.grasp.L) yield* l.putAway('L');
  yield* l.near(mid);
  const tool = yield* l.take('R', 'file'), go = V().copy(b).sub(a).normalize();
  if (go.dot(f.right) < 0) go.negate();
  // the file runs away from the hand, a little across the edge
  const back = V().copy(go).multiplyScalar(0.8).addScaledVector(f.forward, -0.7), pose = l.stand(mid, V().copy(out).negate(), { toward: back, turns: true, blade: FILE }), y = V(0, 1, 0).applyQuaternion(pose.q), half = Math.min(0.5, a.distanceTo(b) / 0.2) * 0.5;
  // the other hand guides its tip, unless there is a wall where that hand would be
  const { space } = w.crew, tip = tool.second?.at && vec(tool.second.at).applyQuaternion(pose.q), guided = !(space && tip) || ![-half, 0, half].some((k) => space.crowded(V().copy(mid).addScaledVector(go, k * a.distanceTo(b)).add(tip).addScaledVector(out, 0.02), 0.034) > 0.12);
  if (guided) {
    yield* l.clear('L', tool);
    l.grasp.L = { thing: tool, hold: tool.second, firm: false, key: `file ${job.id}` };
  }
  let s = 0.04, up = 0.02, at = n > 1 ? -half : 0, last = at;
  tool.to((p, q) => { p.copy(mid).addScaledVector(go, at * a.distanceTo(b)).addScaledVector(y, s).addScaledVector(out, up); q.copy(pose.q); });
  const both = () => tool.u > 0.95 && (!guided || l.hand('L').there);
  both.patience = 1.4;
  yield both;
  if (guided) l.grasp.L.firm = true;
  for (let i = 0; i < n; i++) {
    const T = between(0.36, 0.44);
    const next = lerp(-half, half, n > 1 ? Math.min(1, (i + 1) / (n - 1)) : 0.5);
    last = at;
    w.sound('file', mid, 0.5);
    for (let t = 0; t < T;) {
      const u = t / T;
      if (u < 0.55) { s = lerp(0.04, -0.035, smooth(0, 0.55, u)); up = 0; if (Math.random() < 0.6) w.fx.dust(V().copy(mid).addScaledVector(go, at * a.distanceTo(b)), y.clone().negate(), act.colour ?? '#c6c9ce', 1, act.floor); } else { s = lerp(-0.035, 0.04, smooth(0.55, 1, u)); up = 0.008 * Math.sin(((u - 0.55) / 0.45) * Math.PI); at = lerp(last, next, smooth(0.55, 1, u)); }
      t += yield;
    }
    job.give('stroke', { index: i });
  }
  job.give('filed');
  if (guided) l.letGo('L');
  up = 0.05;
  yield 0.12;
}

function* grind(l, act, job) {
  const { w } = l, a = vec(act.edge[0]), b = vec(act.edge[1]), out = outOf({}, act), f = w.figure, T = act.seconds ?? clamp(a.distanceTo(b) * 14, 1.6, 5), mid = V().lerpVectors(a, b, 0.5);
  yield* l.empty();
  yield* l.near(mid);
  if (V().copy(b).sub(a).dot(f.right) < 0) { const t = a.clone(); a.copy(b); b.copy(t); }
  const go = V().copy(b).sub(a).normalize(), tool = yield* l.take('R', 'grinder'), pose = l.stand(mid, V().copy(out).negate(), { toward: V().copy(go).addScaledVector(f.forward, -0.25) });
  let k = 0, up = 0.05, shake = 0;
  yield* l.clear('L', tool);
  l.grasp.L = { thing: tool, hold: tool.second, firm: false, key: `grind ${job.id}` };
  tool.to((p, q) => { shake++; p.lerpVectors(a, b, k).addScaledVector(out, up + 0.0004 * Math.sin(shake * 2.1)); q.copy(pose.q); });
  yield () => tool.there;
  l.grasp.L.firm = true;
  tool.turning = 60; f.visorTo = 1;
  w.sound('grinder', mid, 1);
  try {
    yield 0.25;
    for (let t = 0; t < T;) {
      const dt = yield, u = t / T;
      t += dt; k = smooth(0, 1, u); up = 0.05 * (1 - smooth(0, 0.06, u)) + 0.05 * smooth(0.95, 1, u);
      const p = V().lerpVectors(a, b, k);
      l.turnTo(p);
      if (up < 0.004) { w.fx.sparks(p, V().copy(go).negate().addScaledVector(out, 0.35), 5, { speed: 3.6, wide: 0.22, floor: act.floor }); w.fx.arc(p, 0.12, '#ffb060'); f.squint = f.masked ? 0 : 0.35; }
      job.give('progress', { k: u });
    }
    job.give('ground');
  } finally { tool.turning = 0; f.visorTo = 0; l.letGo('L'); }
  yield 0.15;
}

function* paint(l, act, job) {
  const { w } = l, at = vec(act.at), out = outOf({}, act), [wide, high] = act.size ?? [0.16, 0.12], colour = act.colour ?? '#d3332b', T = act.seconds ?? clamp(1.2 + wide * high * 60, 1.4, 5), f = w.figure;
  if (l.part) yield* l.setDown();
  yield* l.near(at, { dir: V().copy(out).negate() });
  const can = yield* l.take('R', 'spraycan'), u = V().copy(f.right).addScaledVector(out, -f.right.dot(out)).normalize(), v = V().crossVectors(out, u), pose = l.stand(at, V().copy(out).negate(), { toward: V(0, 0, -1).addScaledVector(f.forward, -0.2) });
  can.tool.paint?.(colour);
  if (act.shake !== false) {                                           // rattle it first
    const p0 = can.p.clone(), q0 = can.q.clone();
    w.sound('shake', p0, 0.6);
    for (let t = 0; t < 0.45;) { t += yield; can.put(V().copy(p0).addScaledVector(UP, 0.03 * Math.sin(t * 42)), q0); }
  }
  const spot = V(), nozzle = V();
  let k = 0;
  const rows = Math.max(2, Math.round(high / 0.045));
  can.to((p, q) => { const s = k * rows, i = Math.min(rows - 1, Math.floor(s)), x = (i % 2 ? 1 : -1) * Math.cos((s - i) * Math.PI) * 0.55; spot.copy(at).addScaledVector(u, -x * wide).addScaledVector(v, (0.5 - (s / rows)) * high); p.copy(spot).addScaledVector(out, act.away ?? 0.12); q.copy(pose.q); });
  yield () => can.there;
  l.grasp.R.trigger = 1;
  w.sound('spray', at, 0.7);
  for (let t = 0; t < T;) {
    t += yield; k = Math.min(1, t / T);
    can.point([0, 0, -0.002], nozzle);
    for (let i = 0; i < 4; i++) w.fx.mist(nozzle, V().copy(out).negate(), colour);
    l.turnTo(spot);
    job.give('progress', { k });
  }
  job.give('painted');
  yield 0.1;
}

function* probe(l, act, job) {
  const { w } = l, a = vec(act.a), b = vec(act.b), out = outOf({}, act), mid = V().lerpVectors(a, b, 0.5);
  if (l.part) yield* l.setDown();
  yield* l.near(mid);
  let red, black;
  yield [(function* () { red = yield* l.take('R', 'probered'); })(), (function* () { black = yield* l.take('L', 'probeblack'); })()];
  const [r, k] = V().copy(b).sub(a).dot(w.figure.right) > 0 ? [b, a] : [a, b];
  for (const [tool, p, side] of [[red, r, 'R'], [black, k, 'L']]) { const g = tipGoal(l, p, out, side, { up: 0.9, toMe: 0.4, across: 0.6 }); tool.to({ p: V().copy(g.p).addScaledVector(out, 0.02), q: g.q }); tool.next_ = g; }
  yield () => red.u > 0.95 && black.u > 0.95;
  red.to(red.next_, { time: 0.12, straight: true }); black.to(black.next_, { time: 0.16, straight: true });
  yield 0.3;
  w.sound('beep', mid, 0.5);
  job.give('probed');
  // one look at the meter, and back
  const long = act.seconds ?? 0.6;
  yield long * 0.35;
  if (w.box.at) l.turnTo(w.box.at);
  yield Math.min(0.7, long * 0.3);
  l.turnTo(mid);
  yield long * 0.35;
  red.to({ p: V().copy(red.p).addScaledVector(out, 0.05), q: red.q }, { time: 0.2 }); black.to({ p: V().copy(black.p).addScaledVector(out, 0.05), q: black.q }, { time: 0.2 });
  yield 0.15;
}

// levers something out or apart
function* pry(l, act, job) {
  const { w } = l, at = vec(act.at), dir = (vec(act.dir) ?? DOWN.clone()).normalize();
  if (l.part) yield* l.setDown();
  yield* l.near(at, { dir });
  const tool = yield* l.take('R', 'prybar'), pose = l.stand(at, dir, {}), x = V(1, 0, 0).applyQuaternion(pose.q), turn = new Quaternion();
  let a = 0;
  tool.to((p, q) => { p.copy(pose.p); q.copy(turn.setFromAxisAngle(x, -a)).multiply(pose.q); });
  yield () => tool.there;
  for (const [to, T] of [[0.16, 0.22], [0.05, 0.14], [0.3, 0.28], [0.18, 0.12], [0.62, 0.2]]) { const from = a; for (let t = 0; t < T;) { t += yield; a = lerp(from, to, smooth(0, T, t)); } }
  w.sound('snap', at, 0.8);
  w.figure.bump(1.3);
  w.fx.mark('burst', at, { size: 0.07, life: 0.25, tint: w.tint });
  job.give('loose');
  yield 0.2;
}

// ---- carrying, machines, testing

function* crate(l, act, job) {
  const { w } = l, from = vec(act.from), to = vec(act.to), f = w.figure;
  yield* l.empty();
  yield* l.near(from);
  const box = w.crate ??= (() => { const t = w.box.make('crate'); t.home = null; w.box.things.pop(); return t; })();
  const turn = (p) => new Quaternion().setFromAxisAngle(UP, Math.atan2(p.y - f.pos.y, p.x - f.pos.x) - Math.PI / 2);
  l.loose = [...(l.loose ?? []).filter((x) => x !== box), box];
  box.group.visible = true;
  if (!w.crateStands) box.put(from, quat(act.fromTurn ?? turn(from)));
  w.crateStands = true;
  if (act.load) box.group.add(act.load);
  const right = V(1, 0, 0).applyQuaternion(box.q).dot(f.right) > 0, hold = [box.hold, box.second];
  if (!right) hold.reverse();
  yield [l.grab('R', box, hold[0]), l.grab('L', box, hold[1])];
  job.give('picked', { held: box.group });
  box.to({ p: V().copy(from).addScaledVector(UP, 0.12), q: box.q }, { time: 0.35, straight: true });
  f.bump(-0.8);
  yield 0.3;
  if (to) {
    const flip = right ? 0 : Math.PI, target = V(), face = quat(act.toTurn);
    box.to((p, q) => { p.copy(f.pos).addScaledVector(f.forward, f.radius + 0.17).addScaledVector(f.up, -f.radius * 0.95); p.z += 0.008 * Math.sin(job.clock * 9); q.setFromAxisAngle(UP, f.yaw - Math.PI / 2 + flip); }, { time: 0.6 });
    w.stand(to);
    target.copy(w.stance.at);
    l.turnTo(to);
    const there = () => f.pos.distanceTo(target) < 0.22;
    there.patience = 14;
    yield 0.4;
    yield there;
    const q = act.toTurn ? face : box.q.clone();
    box.to({ p: V().copy(to).addScaledVector(UP, 0.06), q }); yield () => box.u > 0.95;
    box.to({ p: to, q }, { time: 0.2, straight: true }); yield () => box.there;
    w.sound('clack', to, 1);
    f.bump(0.9);
    w.crateLeft = true;
  }
  job.give('delivered');
  l.letGo('R'); l.letGo('L');
  yield 0.12;
}

// At a machine: { what: 'push' | 'wheel' | 'lever' | 'catch' | 'button', … }. Who draws the machine follows 'progress'
const MACHINES = {
  // both palms push stock from one place to another
  *push(l, act, job) {
    const from = vec(act.from), to = vec(act.to), f = l.w.figure, T = act.seconds ?? 2.4, dir = V().copy(to).sub(from).normalize(), side = V().crossVectors(UP, dir).normalize(), p = V(), wide = act.wide ?? 0.055;
    if (side.dot(f.right) < 0) side.negate();
    const palm = (s) => ({ ph: 'push', at: V().copy(p).addScaledVector(side, s * wide), flat: -0.05, up: V().copy(UP).addScaledVector(dir, 0.35), palm: dir, pose: 'flat', stiff: true, touch: 1 });
    p.copy(from).addScaledVector(dir, -0.03);
    for (let t = 0; t < 0.5;) t += yield { R: palm(1), L: palm(-1) };
    for (let t = 0; t < T;) { const k = Math.min(1, t / T); p.lerpVectors(from, to, k).addScaledVector(dir, 0.0008 * Math.sin(t * 40)); l.turnTo(p); job.give('progress', { k }); t += yield { R: palm(1), L: palm(-1) }; }
  },
  // a hand wheel: one hand on the crank goes round, the other rests
  *wheel(l, act, job) {
    const at = vec(act.at), axis = (vec(act.axis) ?? V(0, -1, 0)).normalize(), r = act.r ?? 0.07, turns = act.turns ?? 3, T = act.seconds ?? Math.abs(turns) * 0.62, u = V().copy(UP).addScaledVector(axis, -axis.z), a0 = 0;
    if (u.lengthSq() < 0.05) u.set(1, 0, 0);
    u.normalize();
    const v = V().crossVectors(axis, u), knob = (a) => V().copy(at).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).addScaledVector(axis, act.knob ?? 0.03), hold = (a) => ({ R: { ph: 'wheel', at: knob(a), rod: axis, pose: 'grip', thick: act.thick ?? 0.009, stiff: true } });
    for (let t = 0; t < 0.45;) t += yield hold(a0);
    for (let t = 0; t < T;) { const k = Math.min(1, t / T), a = a0 + turns * Math.PI * 2 * (k - 0.04 * Math.sin(k * turns * Math.PI * 2)); job.give('progress', { k, angle: a }); t += yield hold(a); }
  },
  // { pivot, at: where the knob is, axis, angle }
  *lever(l, act, job) {
    const at = vec(act.at), pivot = vec(act.pivot) ?? V().copy(at).addScaledVector(UP, -0.2), axis = (vec(act.axis) ?? V(1, 0, 0)).normalize(), angle = act.angle ?? 0.9, T = act.seconds ?? 0.7, arm = V().copy(at).sub(pivot), turn = new Quaternion(), p = V();
    const hold = (a) => { p.copy(arm).applyQuaternion(turn.setFromAxisAngle(axis, a)).add(pivot); return { R: { ph: 'lever', at: V().copy(p), rod: V().copy(p).sub(pivot).normalize(), pose: 'grip', thick: act.thick ?? 0.012, stiff: true } }; };
    for (let t = 0; t < 0.45;) t += yield hold(0);
    for (let t = 0; t < T;) { const k = smooth(0.12, 1, t / T), a = angle * (k - 0.06 * Math.sin(Math.min(1, t / T / 0.3) * Math.PI)); job.give('progress', { k, angle: a }); t += yield hold(a); }
    l.w.sound('clack', p, 0.9); l.w.figure.bump(0.8);
    for (let t = 0; t < 0.15;) t += yield hold(angle);
  },
  *button(l, act, job) {
    const at = vec(act.at), dir = (vec(act.dir) ?? DOWN.clone()).normalize(), f = l.w.figure, hold = (back) => ({ R: { ph: 'button', at: V().copy(at).addScaledVector(dir, -back), tip: 1, up: dir, palm: Math.abs(dir.z) > 0.7 ? V().copy(f.forward).negate() : DOWN, pose: 'point', k: 1.4 } });
    for (let t = 0; t < 0.45;) t += yield hold(0.035);
    for (let t = 0; t < 0.3;) t += yield hold(0.035 * (1 - smooth(0, 0.09, t)));
    job.give('progress', { k: 1 }); l.w.sound('click', at, 0.8); f.bump(0.5);
    for (let t = 0; t < 0.15;) t += yield hold(0.03);
  },
  // two cupped hands wait under it; after the piece came ('catch' given) they hold it. act.object goes along
  *catch(l, act, job) {
    const at = vec(act.at), f = l.w.figure, T = act.seconds ?? 1, p = V().copy(at);
    const cup = (s) => ({ ph: 'cup', at: V().copy(p).addScaledVector(f.right, s * 0.05).addScaledVector(UP, -0.012), flat: 0.05, up: V().copy(f.forward).addScaledVector(f.right, -s * 0.5), palm: V().copy(UP).addScaledVector(f.right, -s * 0.45), pose: 'lift', touch: 1, stiff: true });
    for (let t = 0; t < T;) { p.copy(at).addScaledVector(UP, 0.006 * Math.sin(t * 9)); t += yield { R: cup(1), L: cup(-1) }; }
    job.give('caught');
    f.bump(0.9);
    for (let t = 0; t < 0.35;) { p.copy(at).addScaledVector(UP, -0.03 * Math.sin(Math.min(1, t / 0.35) * Math.PI)); job.give('progress', { k: 1, at: p.clone() }); t += yield { R: cup(1), L: cup(-1) }; }
  },
};
function* machine(l, act, job) {
  const kind = MACHINES[act.what];
  if (!kind) throw new Error(`no machine work called ${act.what}`);
  yield* l.empty();
  yield* l.near(vec(act.at ?? act.from));
  yield* kind(l, act, job);
  job.give('worked');
}

// Drives a robot: the radio in both hands, thumbs on the sticks. act.watch: a point, or a function that gives one. act.sticks: [lx, ly, rx, ry] or a function
function* test(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 5;
  yield* l.empty();
  const radio = yield* l.take('R', 'radio'), [a, b] = radio.tool.sticks, s = [0, 0, 0, 0], to = [0, 0, 0, 0], tilt = new Quaternion(), look = V();
  radio.to((p, q) => { p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.3).addScaledVector(f.up, -f.radius * 0.62); q.setFromAxisAngle(UP, f.yaw - Math.PI / 2).multiply(tilt.setFromAxisAngle(_j.set(1, 0, 0), 0.85)); });
  yield* l.clear('L', radio);
  l.grasp.L = { thing: radio, hold: radio.second, firm: false, key: `radio ${job.id}` };
  yield () => radio.there;
  l.grasp.L.firm = true;
  job.give('started');
  let change = 0;
  for (let t = 0; t < T;) {
    const dt = yield;
    t += dt; change -= dt;
    const given = typeof act.sticks === 'function' ? act.sticks() : act.sticks, target = typeof act.watch === 'function' ? act.watch() : act.watch;
    if (given) given.forEach((x, i) => { to[i] = clamp(x, -1, 1); }); else if (change < 0) { change = between(0.18, 0.7); for (let i = 0; i < 4; i++) to[i] = Math.random() < 0.35 ? 0 : between(-1, 1); }
    for (let i = 0; i < 4; i++) s[i] += (to[i] - s[i]) * Math.min(1, dt * 16);
    a.rotation.set(-s[1] * 0.42, s[0] * 0.42, 0); b.rotation.set(-s[3] * 0.42, s[2] * 0.42, 0);
    f.tilt = 0.1 * s[2]; radio.goal && (l.grasp.R.hold = { ...radio.hold, wig: 0.05 }, l.grasp.L.hold = { ...radio.second, wig: 0.05 });
    if (target) l.turnTo(vec(target, look)); else l.turnTo(V().copy(f.pos).addScaledVector(f.forward, 1).addScaledVector(UP, -0.5));
  }
  f.tilt = 0;
  l.letGo('L');
  job.give('tested');
}

// ---- reading, thinking, talking

function* read(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 3, eye = V();
  yield* l.empty();
  yield* l.face(act.at);
  const page = yield* l.take('R', act.what === 'sheet' ? 'sheet' : 'tablet'), tilt = new Quaternion();
  let nod = 0;
  page.to((p, q) => { p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.42).addScaledVector(f.up, -f.radius * 0.5); q.setFromAxisAngle(UP, f.yaw - Math.PI / 2).multiply(tilt.setFromAxisAngle(_j.set(1, 0, 0), 0.8 + nod)); });
  yield* l.clear('L', page);
  l.grasp.L = { thing: page, hold: page.second, firm: false, key: `page ${job.id}` };
  yield () => page.there;
  l.grasp.L.firm = true;
  const away = vec(act.at);
  for (let t = 0; t < T;) {
    t += yield;
    nod = 0.05 * Math.sin(t * 1.3);
    // along the lines, line after line; now and then at the robot itself
    const line = (t * 0.9) % 1, up = away && Math.sin(t * 0.8) > 0.72;
    if (up) l.turnTo(away); else l.turnTo(page.point([lerp(-0.09, 0.09, line), 0.06 - ((t * 0.12) % 0.12), 0], eye));
  }
  l.letGo('L');
  job.give('read');
}

function* type(l, act, job) {
  const { w } = l, f = w.figure, T = act.seconds ?? 3, at = vec(act.at);
  yield* l.empty();
  if (at) yield* l.near(at, { wait: false }); else yield* l.face();
  const box = yield* l.take('L', 'laptop'), yaw = new Quaternion();
  const usual = box.second;
  if (at) {
    const back = V().copy(f.pos).sub(at), q = new Quaternion().setFromAxisAngle(UP, Math.atan2(back.y, back.x) + Math.PI / 2);
    box.to({ p: V().copy(at).addScaledVector(UP, 0.03), q }); yield () => box.u > 0.95;
    box.to({ p: at, q }, { time: 0.15, straight: true }); yield () => box.there;
    l.letGo('L'); box.user = l;
  } else {
    l.grasp.L.hold = { how: 'flat', at: [-0.02, -0.02, 0], up: [0.55, 0.8, 0], palm: [0, 0, 1], along: 0.1, pose: 'open' };
    box.to((p, q) => { p.copy(f.pos).addScaledVector(f.forward, f.radius * 1.55).addScaledVector(f.up, -f.radius * 0.95); q.copy(yaw.setFromAxisAngle(UP, f.yaw - Math.PI / 2)); });
    yield () => box.there;
  }
  const keys = { R: V(0.06, 0.02, 0.012), L: V(-0.07, 0.02, 0.012) }, hop = { R: 0, L: 0 }, screen = V();
  for (let t = 0, ph = 0; t < T;) {
    const out = {};
    for (const side of at ? ['R', 'L'] : ['R']) {
      const s = sideOf(side), k = keys[side];
      if (t > hop[side]) { hop[side] = t + between(0.16, 0.5); k.set(s * between(0.02, 0.1), between(-0.005, 0.05), 0.012); ph++; }
      const p = box.point(V().copy(k).multiplyScalar(TOOLFIT)), y = box.way([0, 1, 0]), z = box.way([0, 0, 1]);
      out[side] = { ph: 'type', at: p.addScaledVector(z, 0.004 + 0.004 * Math.max(0, Math.sin(t * 21 + s))), tip: 1, up: V().copy(y).multiplyScalar(0.8).addScaledVector(z, -0.45), palm: V().copy(z).negate().addScaledVector(y, -0.4), pose: 'typing', wig: 0.28, wf: 19, k: 1.5, touch: 1 };
    }
    l.turnTo(box.point([0.05 * Math.sin(t * 1.7), 0.14, 0.1], screen));
    if (Math.random() < 0.05) w.sound('key', box.p, 0.2);
    t += yield out;
  }
  l.free.R = l.free.L = null;
  job.give('typed');
  if (at) { yield* l.grab('L', box, usual); }
  yield* l.putAway('L');
  l.letGo('L');
}

const gesture = (name) => function* (l, act, job) {
  const script = GESTURES[name ?? act.name];
  if (!script) throw new Error(`no gesture called ${act.name}`);
  yield* l.empty();
  if (act.at) l.turnTo(vec(act.at)); else if (['wave', 'cheer', 'shrug', 'thumbs', 'clap'].includes(name ?? act.name) && l.w.crew.eye) l.turnTo(l.w.crew.eye);
  yield* script(l.w, act);
  job.give('done');
};

function* talk(l, act, job) {
  const { w } = l, T = w.say(act.text ?? '', { seconds: act.seconds, named: act.named });
  if (act.at) l.turnTo(vec(act.at.figure ? act.at.figure.pos : act.at)); else if (w.crew.eye) l.turnTo(w.crew.eye);
  if (!l.grasp.R && !l.grasp.L) yield* GESTURES.talk(w, { seconds: T });
  const quiet = () => w.figure.talk <= 0.02;
  yield quiet;
  job.give('said');
}

function* sleep(l, act) {
  const f = l.w.figure;
  yield* l.empty();
  f.sleep = true;
  try { yield* GESTURES.sleep(l.w, { seconds: act.seconds ?? 1e9 }); } finally { f.sleep = false; }
}

function* look(l, act, job) { l.turnTo(vec(act.at)); yield act.seconds ?? 0.8; job.give('looked'); }
function* wait(l, act) { yield act.seconds ?? 1; }

const n = (act) => points(act).length, each = (name) => (act) => points(act).map((_, i) => [name, i]);
const some = (seconds) => (act) => act.seconds ?? seconds;
export const ACTS = {
  goTo: { run: goTo, seconds: () => 6, owes: () => [['arrived']] },
  look: { run: look, seconds: some(0.8), owes: () => [['looked']] },
  think: { run: gesture('think'), seconds: some(4) }, read: { run: read, seconds: some(3), owes: () => [['read']] }, type: { run: type, seconds: some(3), owes: () => [['typed']] },
  pick: { run: pick, seconds: () => 1.4, owes: () => [['picked']] }, place: { run: place, seconds: () => 3, owes: () => [['picked'], ['placed']], apart: true, skip: placeAtOnce },
  bolt: { run: bolt, seconds: (a) => 1.5 + n(a) * 1.3, owes: each('fixed'), many: n, shared: true, apart: true },
  solder: { run: solder, seconds: (a) => 1.8 + n(a) * 2.8, owes: each('soldered'), many: n, shared: true, apart: true },
  glue: { run: glue, seconds: (a) => 1.2 + n(a) * 0.8, owes: each('glued'), many: n, shared: true, apart: true },
  weld: { run: weld, seconds: (a) => 3 + (a.seconds ?? 6), owes: () => [['welded']], apart: true },
  press: { run: press, seconds: () => 1.6, owes: () => [['pressed']], apart: true }, hammer: { run: hammer, seconds: (a) => 1.6 + (a.times ?? 3) * 0.4, owes: () => [['tapped']] },
  belt: { run: belt, seconds: () => 3, owes: () => [['belted']], apart: true }, wire: { run: wire, seconds: (a) => 1 + (a.seconds ?? 4.5), owes: () => [['laid']], apart: true }, plug: { run: plug, seconds: () => 1.6, owes: () => [['plugged']], apart: true },
  measure: { run: measure, seconds: (a) => 2.2 + (a.hold ?? 0.45), owes: () => [['measured']] }, file: { run: file, seconds: (a) => 1.6 + (a.strokes ?? 6) * 0.45, owes: () => [['filed']] },
  grind: { run: grind, seconds: (a) => 2 + (a.seconds ?? 5), owes: () => [['ground']] }, paint: { run: paint, seconds: (a) => 2 + (a.seconds ?? 5), owes: () => [['painted']] },
  probe: { run: probe, seconds: some(2.6), owes: () => [['probed']] }, pry: { run: pry, seconds: () => 2.6, owes: () => [['loose']] },
  remove: { run: remove, seconds: (a) => 3 + (a.bolts?.length ?? 0) * 1.5, owes: (a) => [...(a.bolts ?? []).map((_, i) => ['unscrewed', i]), ['lifted'], ['removed']], skip: (w, act) => act.to && placeAtOnce(w, act) },
  crate: { run: crate, seconds: () => 9, owes: () => [['picked'], ['delivered']] }, machine: { run: machine, seconds: (a) => 2 + (a.seconds ?? (a.turns ?? 4) * 0.7), owes: () => [['worked']] },
  test: { run: test, seconds: (a) => 2 + (a.seconds ?? 5), owes: () => [['started'], ['tested']] },
  wave: { run: gesture('wave'), seconds: some(2) }, cheer: { run: gesture('cheer'), seconds: some(2.3) }, sulk: { run: gesture('sulk'), seconds: some(3) }, shrug: { run: gesture('shrug'), seconds: some(1.5) },
  clap: { run: gesture('clap'), seconds: some(3) }, thumbs: { run: gesture('thumbs'), seconds: some(1.5) }, point: { run: gesture('point'), seconds: some(1.8) }, gesture: { run: gesture(null), seconds: some(4) },
  talk: { run: talk, seconds: (a) => a.seconds ?? 6, owes: () => [['said']] }, sleep: { run: sleep, seconds: (a) => a.seconds ?? 1e9 }, wait: { run: wait, seconds: some(1) },
};
// These need no particular place, so whoever does them steps aside for somebody else
for (const name of ['wave', 'cheer', 'sulk', 'shrug', 'clap', 'thumbs', 'point', 'gesture', 'talk', 'sleep', 'wait']) ACTS[name].anywhere = true;
