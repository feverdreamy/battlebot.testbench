// One member of the crew at work. do(act) puts something on the list; the acts themselves are scripts in acts.js. This file has what
// they are played on: a body that finds a good place to stand, and lanes. A lane is one pair of hands with what it holds. Up to a bit more
// than double speed there is one; faster than that a second, third and fourth pair of hands joins in, each at a pace that can still be followed.
import { Group, Matrix4, Quaternion } from 'three';
import { ACTS } from './acts.js';
import { Figure } from './figure.js';
import { GESTURES } from './gestures.js';
import { BOIL, Pair } from './hands.js';
import { least } from './clear.js';
import { any, between, clamp, haste, near, Play, smooth, Thing, V, vec } from './motion.js';
import { GLOVES, TEMPO } from './sizes.js';
import { ToolBox } from './toolbox.js';

const PACE = 2.2, HANDS = 4;                    // the quickest one pair of hands goes, and how many pairs there can be
const LINGER = 0.35;                            // seconds an empty hand stays where it has let go before it goes to lie down
const REACH = 0.52;                             // how far from the work somebody stands (m)
const AHEAD = 6;                                // how many acts further on a free pair of hands looks for something to do
const HIP = new Set(['driver', 'hexkey', 'longkey', 'spanner', 'file', 'glue', 'tweezers', 'prybar']);      // what can hang on a hip for a while
const PLEASED = new Set(['weld', 'solder', 'press', 'belt', 'plug']);             // what one is glad about when it has worked
const _a = V(), _b = V(), _c = V(), _m = new Matrix4();
const TURNS = [0, 0.35, -0.35, 0.7, -0.7, 0.9, -0.9, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3.1];      // how far a tool may be turned to find room for the hand
// Where something may be held instead of straight before the chest: [m to their right, m higher]
const INVIEW = [0, -0.07, 0.07, -0.14, 0.14, -0.20, 0.20].flatMap((aside) => [0, 0.05, 0.10].map((high) => [aside, high]));
const UP = V(0, 0, 1), _s = V(), _t = V(), SIGHT = { way: V(), down: V(), side: V() };
let serial = 0;
// is this place at that bench, or no further from its edge than so much?
const atBench = (b, p, more = 0.12) => Math.abs(p.x - b.at[0]) < b.size[0] / 2 + more && Math.abs(p.y - b.at[1]) < b.size[1] / 2 + more;

// ---- something to be done

class Job {
  constructor(worker, act) {
    Object.assign(this, { worker, act, id: act.id ?? `act ${++serial}`, kind: act.act, item: act.item, on: act.on, clock: 0, lanes: new Set(), given: new Set(), ears: [], taken: 0, state: 'waiting' });
    this.def = ACTS[act.act];
    this.owes = this.def.owes?.(act) ?? [];
    this.limit = (this.def.seconds?.(act) ?? 4) * 2.6 + 7;
    this.done = new Promise((ok) => { this.ok = ok; });
  }

  // job.when('fixed', ({ index }) => …), any name when it is '*'
  when(name, ear) { this.ears.push([name, ear]); return this; }

  give(name, detail = {}) {
    const key = `${name} ${detail.index ?? ''}`;
    if (name !== 'progress') { if (this.given.has(key)) return; this.given.add(key); }
    const event = { ...detail, name, act: this.act, worker: this.worker };
    for (const [wanted, ear] of this.ears) if (wanted === name || wanted === '*') guard(() => ear(event));
    if (this.act[`on${name[0].toUpperCase()}${name.slice(1)}`]) guard(() => this.act[`on${name[0].toUpperCase()}${name.slice(1)}`](event));
    guard(() => this.worker.crew.on?.(event));
  }

  // the next of several like it (screws, joints), or undefined
  take() { const n = this.def.many?.(this.act) ?? 0; return this.taken < n ? this.taken++ : undefined; }
  get open() { return this.taken < (this.def.many?.(this.act) ?? 0); }

  end(why) {
    if (this.state === 'over') return;
    this.state = 'over';
    this.ok({ why, ok: why === 'done', act: this.act });
  }
}
function guard(call) { try { call(); } catch (error) { console.error('crew: somebody who listens to an act threw', error); } }

// ---- a pair of hands and what is in them

// How much of a flat tool that lies on an edge at `at`, along y, would be in metal, or of the hand that guides it: 0 … 1. A little above the edge it lies on
const _blade = V();
export function bladeIn(space, at, z, y, [from, to]) {
  let n = 0, all = 0;
  for (let k = from; k <= to + 1e-6; k += 0.015) { all++; if (Math.abs(k) > 0.012 && space.at(_blade.copy(at).addScaledVector(y, k).addScaledVector(z, 0.007))) n++; }
  // and the other hand, which has its fingers on the blade
  return Math.min(1, (4 * n) / all + space.crowded(_blade.copy(at).addScaledVector(y, from * 0.4).addScaledVector(z, 0.05), 0.028));
}

export class Lane {
  constructor(worker, spare) {
    Object.assign(this, { worker, spare, w: worker, pair: new Pair(worker.crew, { spare }), grasp: { R: null, L: null }, free: { R: null, L: null }, empty4: { R: 0, L: 0 }, focus: null, job: null, play: null, idleT: 0, gesture: 0, part: null });
    this.pair.sight = (p) => worker.sight(p);
    if (worker.figure.look) this.pair.dress(worker.figure.look.gloves);
  }

  get fx() { return this.w.fx; }
  // with several pairs of hands at work the body goes where the first of them is
  get leads() { return this.w.lanes.find((l) => l.job && !l.job.quiet) === this; }
  hand(side) { return this.pair[side]; }

  // ---- taking and letting go

  // a hand goes to a thing and closes round it
  *grab(side, thing, hold, { quick = false } = {}) {
    yield* this.clear(side, thing);
    const hand = this.hand(side), g = this.grasp[side] = { thing, hold, firm: false, key: `hold ${++serial}` };
    this.free[side] = null;
    yield;
    const close = () => hand.there && hand.p.distanceTo(hand.g) < 0.014 + hand.aside.length() + hand.pushed + hand.veered.length();
    close.patience = 2.6;
    yield close;
    g.firm = true;
    yield quick ? 0.03 : 0.07;
  }

  // What this hand holds otherwise goes back first: no tool is left in the air because the hand takes something else
  *clear(side, but = null) { const held = this.grasp[side]?.thing; if (held && held !== but && held.home) yield* this.putAway(side); }

  letGo(side) {
    const g = this.grasp[side];
    if (!g) return;
    this.grasp[side] = null;
    if (g.thing.user === this && !Object.values(this.grasp).some((x) => x?.thing === g.thing)) g.thing.user = null;
  }

  // Has this tool in that hand. What the hand held before goes back first
  *take(side, name) {
    const held = this.grasp[side]?.thing;
    if (held?.name === name && held.user === this) return held;
    if (held) yield* this.putAway(side);
    const thing = this.w.box.get(name, this.spare);
    const { hung, handy } = thing, was = this.focus?.clone();
    thing.before = { hung, handy };
    thing.user = this; thing.side = side; thing.laid = false; thing.hung = thing.handy = null; thing.forKind = this.job?.kind; thing.forAct = this.w.plays;
    if (thing.stands || hung) this.turnTo(thing.p);              // what comes from behind the back is found without looking
    if (!thing.group.visible) thing.home(thing.p, thing.q), thing.put(thing.p, thing.q);
    yield* this.grab(side, thing, thing.hold);
    if (!thing.group.visible) { thing.group.visible = true; thing.group.scale.setScalar(0.4); thing.grows = true; }
    if (thing.stands && !hung) { thing.to({ p: _a.copy(thing.p).add(_b.set(0, 0, 0.13)), q: thing.q }, { time: 0.2, straight: true }); yield 0.13; }
    if (handy) { thing.to({ p: _a.copy(thing.p).add(_b.set(0, 0, 0.05)), q: thing.q }, { time: 0.12, straight: true }); yield 0.06; }
    if (was) this.turnTo(was);                                                          // it is in the hand: back to the work
    return thing;
  }

  *putAway(side) {
    const thing = this.grasp[side]?.thing;
    if (!thing) return;
    if (!thing.home) { this.letGo(side); return; }
    thing.turning = 0;
    const other = side === 'R' ? 'L' : 'R';
    // the hand was only on its way to it: it stays where it is
    if (!this.grasp[side].firm && !this.grasp[other]?.firm && thing.before && thing.u >= 1) {
      Object.assign(thing, thing.before);
      for (const k of [side, other]) if (this.grasp[k]?.thing === thing) this.letGo(k);
      this.free[side] = null;
      return;
    }
    if (this.grasp[other]?.thing === thing) this.letGo(other);
    thing.user = this;
    const place = this.w.handy?.place(thing, side);
    if (place) {                                                    // wanted again in a moment: it lies beside the work until then
      thing.hung = side; thing.handy = true;
      thing.to({ p: _a.copy(place.p).add(_b.set(0, 0, 0.045)), q: place.q });
      yield () => thing.u > 0.93;
      thing.to(place, { time: 0.12, straight: true });
      yield () => thing.there;
      this.w.sound('clack', thing.p, 0.25);
    } else if (thing.stands && !this.w.handy && this.w.hangs(thing, side)) {               // it stays on the hip
      thing.hung = side;
      thing.to((p, q) => this.w.hip(side, p, q));
      yield () => thing.there;
      this.w.sound('clack', thing.p, 0.25);
    } else if (thing.stands) {
      thing.home(_a, thing.gq);
      thing.to({ p: _a.setZ(_a.z + 0.12), q: thing.gq.clone() });
      yield () => thing.u > 0.93;
      thing.to(thing.home, { time: 0.17, straight: true });
      yield () => thing.there;
      this.w.sound('clack', thing.p, 0.4);
    } else {
      thing.to(thing.home);
      yield () => thing.there;
      thing.group.visible = false;
    }
    this.letGo(side);
    this.free[side] = null;
  }

  *empty() {
    if (this.part) yield* this.setDown();
    yield* this.clearAway();
    const hip = !this.spare && !this.w.queue.length && this.w.box.things.find((t) => t.hung && !t.handy && !t.user);
    if (hip) {                                                      // the work is over: what hangs on the hip goes back into the box
      yield* this.take(hip.hung, hip.name);
      yield* this.putAway(hip.side);
    }
    const held = ['R', 'L'].filter((side) => this.grasp[side]);
    if (held.length === 2 && this.grasp.R.thing === this.grasp.L.thing) held.pop();
    if (held.length) yield held.map((side) => this.putAway(side));
  }

  // Tools that lie beside the work and that nobody will want again go back into the box, one in each hand
  *clearAway() {
    const { handy, box } = this.w;
    if (!handy || this.spare) return;
    const old = box.things.filter((t) => t.handy && !t.user && !handy.wanted(t)).slice(0, 2);
    if (!old.length) return;
    const [first, second] = old, side = first.hung;
    yield [this.take(side, first.name), ...(second ? [this.take(side === 'R' ? 'L' : 'R', second.name)] : [])];
  }

  // a part that was picked up and never placed is put back on the bench
  *setDown() {
    const part = this.part;
    this.part = null;
    for (const side of ['R', 'L']) if (this.grasp[side]?.thing === part) this.letGo(side);
    part.leave?.();
  }

  // what the act was holding is dropped where it is wanted; tools go home by themselves
  tidy() {
    this.w.figure.turnTo = null;
    for (const side of ['R', 'L']) {
      this.free[side] = null;
      const thing = this.grasp[side]?.thing;
      if (thing) thing.turning = 0;
    }
    this.forsake();
  }

  // a tool that counts as in use by these hands but is in neither of them (cut short at an awkward moment) is free again
  forsake() { for (const t of this.w.box.things) if (t.user === this && this.grasp.R?.thing !== t && this.grasp.L?.thing !== t) t.user = null; }

  // ---- where things go

  // How a tool stands when its tip is at `at` and it works along dir: its handle turns toward the hand that holds it
  stand(at, dir, { side = 'R', lean = 0, back = 0, toward = null, turns = !toward, blade = null } = {}) {
    const f = this.w.figure, s = side === 'R' ? 1 : -1, z = vec(dir).negate().normalize(), y = toward ? vec(toward) : V().copy(f.pos).addScaledVector(f.right, s * 1.15 * f.radius).addScaledVector(f.up, -0.2 * f.radius).sub(at);
    if (lean) z.addScaledVector(y.clone().normalize(), lean).normalize();
    y.addScaledVector(z, -y.dot(z));
    if (y.lengthSq() < 1e-6) y.set(z.y, z.z, z.x).addScaledVector(z, -(z.x * z.y + z.y * z.z + z.z * z.x));
    y.normalize();
    if (turns) this.roomFor(side, at, z, y, blade);
    return { p: vec(at).addScaledVector(z, back), q: new Quaternion().setFromRotationMatrix(_m.makeBasis(_c.crossVectors(y, z), y, z)) };
  }

  // Is there no room for something as long as a driver behind a screw that goes in along dir?
  cramped(at, dir) {
    const { space } = this.w.crew;
    return Boolean(space) && [0.045, 0.08, 0.115, 0.15].some((far) => space.crowded(_a.copy(at).addScaledVector(dir, -far), 0.016) > 0.2);
  }

  // Has the hand room that holds its tool when the tool stands at `at` along z, its handle towards y?
  roomAt(side, at, z, y) {
    const { space } = this.w.crew, hold = this.grasp[side]?.thing?.hold?.at;
    if (!hold || hold.isVector3) return true;
    const p = _a.crossVectors(y, z).multiplyScalar(hold[0]).addScaledVector(y, hold[1]).addScaledVector(z, hold[2]).add(at);
    return this.inWood(p) < 0.02 && (!space || (space.crowded(p, 0.034) < 0.12 && space.crowded(_b.copy(p).addScaledVector(y, 0.035), 0.02) < 0.2));
  }

  // How deep a hand at p would be in the wood of the bench
  inWood(p) {
    const b = this.w.crew.benches.find(({ at, size }) => Math.abs(p.x - at[0]) < size[0] / 2 + 0.03 && Math.abs(p.y - at[1]) < size[1] / 2 + 0.03);
    return b && p.z > b.z - 0.4 ? Math.max(0, b.z + 0.04 - p.z) : 0;
  }

  // How far below the top of the bench it is
  under(p) { const b = this.w.crew.benches[0]; return b && p.z > b.z - 0.4 ? Math.max(0, b.z + 0.009 - p.z) : 0; }

  // Turns y about z until the hand that holds the tool there has room between the parts of the robot. blade: [from, to] along y (m), and
  // the tool itself, too
  roomFor(side, at, z, y, blade = null) {
    const { space } = this.w.crew, hold = this.grasp[side]?.thing?.hold?.at;
    if (!space || !hold || hold.isVector3 || Math.hypot(hold[0], hold[1]) < 0.02) return;
    const y0 = y.clone(), hand = (turn) => {
      y.copy(y0).applyAxisAngle(z, turn);
      return _a.crossVectors(y, z).multiplyScalar(hold[0]).addScaledVector(y, hold[1] * 1.25).addScaledVector(z, hold[2]).add(at);
    };
    const best = least(TURNS.map((turn) => ({ turn, cost: space.crowded(hand(turn), 0.034) * 2 + 30 * this.inWood(_a) + space.crowded(_b.copy(_a).addScaledVector(y, 0.035), 0.02) + Math.abs(turn) * 0.13 + (blade ? 4 * bladeIn(space, at, z, y, blade) + 25 * this.under(_b.copy(at).addScaledVector(y, blade[0])) + 25 * this.under(_b.copy(at).addScaledVector(y, blade[1])) : 0) })));
    hand(best.turn);
  }

  // The direction the tail of a pencil-like tool points when it works at a place whose surface looks along `out`
  // apart: where the other glove will be. This one keeps clear of it
  slant(at, out, side, { up = 0.75, toMe = 0.5, across = 0.55, apart = null } = {}) {
    const f = this.w.figure, s = side === 'R' ? 1 : -1;
    const usual = V().copy(out).multiplyScalar(up).add(_a.copy(f.pos).sub(at).normalize().multiplyScalar(toMe)).addScaledVector(f.right, s * across).normalize(), { space, eye } = this.w.crew;
    if (!space && !apart) return usual;
    // between the parts of a robot: steeper, or from another side, wherever tool and hand have room. The other hand's side stays free
    const far = this.grasp[side]?.thing?.hold?.at?.[2] ?? 0.09, list = [];
    for (const steep of [0, 0.45, 0.8]) for (const turn of TURNS) {
      const d = V().copy(usual).applyAxisAngle(out, turn).lerp(UP, steep).normalize();
      const taken = space ? space.crowded(_a.copy(at).addScaledVector(d, far), 0.036) * 2 + space.crowded(_a.copy(at).addScaledVector(d, far * 0.55), 0.006) * 1.5 + space.crowded(_a.copy(at).addScaledVector(d, far + 0.045), 0.03) : 0;
      const unseen = eye && space?.covers ? 0.9 * space.covers(eye, _a.copy(at).addScaledVector(d, far), 0.025) : 0;             // of two ways the one in which somebody sees the hand
      const close = apart ? Math.max(0, GLOVES - _a.copy(at).addScaledVector(d, far).distanceTo(apart)) * 40 : 0;
      list.push({ d, cost: taken + unseen + close + Math.abs(turn) * 0.16 + steep * 0.2 + 30 * this.inWood(_a.copy(at).addScaledVector(d, far)) + Math.max(0, -s * d.dot(f.right)) * 0.8 });
    }
    return least(list).d;
  }

  turnTo(p) { (this.focus ??= V()).copy(p); }

  // Walks (floats) up to a point if it is far, and turns to it in any case
  *near(p, { dir = null, wait = true } = {}) {
    this.turnTo(p);
    if (!this.leads) return;
    this.w.stand(p, dir);
    if (!wait) return;
    const f = this.w.figure, there = () => f.pos.distanceTo(f.goal) < 0.3;
    there.patience = 6;
    if (!there()) yield there;
  }

  // Reads or drives while the body goes on facing where it did, whatever the eyes do
  *face(at = null) {
    const f = this.w.figure, to = at ? vec(at) : V().copy(f.pos).lerp(this.w.facing, 1);
    f.turnTo = V().copy(f.pos).add(to.sub(f.pos).setZ(0).normalize());
    this.turnTo(_a.copy(f.turnTo).setZ(f.pos.z - 0.2));
    const round = () => f.forward.dot(_b.copy(f.turnTo).sub(f.pos).setZ(0).normalize()) > 0.92;
    round.patience = 1.2;
    yield round;
  }

  // ---- every frame

  start(job) {
    this.job = job;
    job.lanes.add(this);
    job.state = 'going';
    this.idleT = 0;
    this.play = new Play(this.script(job), (want) => this.set(want));
  }

  *script(job) {
    try { yield* job.def.run(this, job.act, job); } catch (error) { console.error(`crew: the act ${job.kind} went wrong and was cut short`, error); }
  }

  set(want) { this.gestureKey ??= `g${++serial}`; this.free.R = want.R ?? null; this.free.L = want.L ?? null; }

  halt() {
    this.play?.stop();
    this.play = null;
    this.tidy();
    this.job?.lanes.delete(this);
    this.job = null;
    this.gestureKey = null;
  }

  step(dt, boil) {
    if (this.play?.step(dt)) this.over();
    if (!this.job) this.rest(dt);
    const { pair } = this;
    pair.shown = !this.spare || this.job != null || this.grasp.R != null || this.grasp.L != null || this.leaving > 0;
    this.leaving = Math.max(0, (this.leaving ?? 0) - dt);
    pair.follow(this.w.figure, this.w.crew.benchFor(this.w)?.z);
    pair.step(dt);
    for (const side of ['R', 'L']) {
      const hand = pair[side], g = this.grasp[side], free = this.free[side] ?? (g ? null : this.resting(side));
      if ((g || this.free[side]) && this.rested) this.rested[side] = null;
      this.empty4[side] = g || this.free[side] ? 0 : this.empty4[side] + dt;
      hand.on = pair.shown;
      if (g) {
        if (g.thing.grows) this.grow(g.thing, dt);
        const want = this.wantFor(g, side);
        pair.drive(hand, { ...want, on: g.thing }, g.key, dt, g.firm);
        hand.last4 = g.firm && this.w.restOn ? { ...want, key: `stay ${g.key}` } : null;
      } else if (free) {
        const key = free.key ?? `${this.gestureKey}${free.ph ?? ''}`;
        pair.drive(hand, free, key, dt, false);
        if (this.free[side]) hand.last4 = free.touch && this.w.restOn ? { ...free, key } : null;
      }
      else pair.drive(hand, null, `idle ${pair.rest}`, dt, false);
    }
    pair.settle(dt, boil);
  }

  // Hands do not hover: one with nothing to do lies on the robot or on the bench, beside the one that works, and steadies it.
  // w.restOn(side, beside) → what the hand does there, or null: whoever knows the bench says where. beside: the place where the other hand
  // works, null when that one is on its way or has nothing to do either. For a moment it stays where it has just let go: mostly the next
  // thing comes at once, and nobody pulls a hand back for half a second
  resting(side) {
    const far1 = side === 'R' ? 'L' : 'R', other = this.pair[far1], { restOn } = this.w, now = this.rested?.[side], idle = !this.job || this.job.quiet;
    if (!restOn || (idle && this.w.helps)) return null;
    if (!now && this.empty4[side] < LINGER && this.pair[side].last4) return this.pair[side].last4;
    // it stays where it lies until the other one works somewhere else, and does not run after a hand that only fetches something
    const works = this.grasp[far1] || this.free[far1], still = works && other.stick > 0.9 && other.v.length() < 0.25, far = now ? now.at.distanceTo(other.p) : 0, news = this.w.restNews?.() ?? 0;
    if (now && now.news === news && (!works || !still || (far > 0.085 && far < 0.30))) return now.want;
    const want = restOn(side, still ? other.p : null) ?? null;
    if (now && want && vec(want.at).distanceTo(now.at) < 0.03) { now.news = news; return now.want; }
    this.rested = { ...this.rested, [side]: want ? { want, at: vec(want.at), news } : null };
    if (want) want.key = `rest ${side} ${++serial}`;
    return want;
  }

  grow(thing, dt) { const s = thing.group.scale.x + (1 - thing.group.scale.x) * near(16, dt); thing.group.scale.setScalar(s > 0.995 ? 1 : s); if (s > 0.995) thing.grows = false; }

  over() {
    const { job } = this;
    this.w.figure.turnTo = null;
    this.play = null; this.job = null; this.gestureKey = null;
    this.free.R = this.free.L = null;
    this.focus = null;
    this.forsake();
    job.lanes.delete(this);
    if (!job.open && !job.lanes.size) {
      this.w.settle(job, 'done');
      if (PLEASED.has(job.kind)) this.w.figure.glad = Math.max(this.w.figure.glad, 0.95);          // something has worked: a short smile
    }
    this.leaving = 0.25;
  }

  // Nothing to do: the tools go back after a while, extra hands put theirs back at once
  rest(dt) {
    this.idleT += dt;
    if (!this.grasp.R && !this.grasp.L && !this.part && !(!this.spare && !this.w.queue.length && this.w.box.things.some((t) => t.hung && !t.user && !(t.handy && this.w.handy.wanted(t))))) return;
    if (this.idleT < (this.spare ? 0.25 : this.w.queue.length ? 0.8 : 1.6)) return;
    const lane = this, job = { kind: 'tidy', act: { act: 'tidy' }, lanes: new Set(), owes: [], given: new Set(), end: () => {}, def: { run: function* () { yield* lane.empty(); } }, open: false, state: 'going', quiet: true };
    this.start(job);
  }

  // hold (tools.js) -> what the hand does (hands.js)
  wantFor({ thing, hold, trigger }, side) {
    const at = thing.point(hold.at), way = (d) => thing.way(d);
    if (hold.free) return { at, tip: 2, up: hold.free.up, palm: hold.free.palm, pose: 'pen', stiff: true };
    switch (hold.how) {
      case 'pen': return { at, pen: way(hold.way), dip: hold.dip, pose: 'pen', stiff: true, touch: 1 };
      case 'pistol': return { at, grip: true, up: way(hold.up), th: way(hold.th), pose: 'grip', thick: hold.thick, trigger: trigger ?? 0.35, stiff: true };
      case 'bar': return { at, rod: way(hold.rod).normalize(), pose: hold.pose ?? 'grip', thick: hold.thick, stiff: true };
      case 'flat': return { at, flat: hold.along ?? true, up: way(hold.up), palm: way(hold.palm), pose: hold.pose ?? 'flat', stiff: true, most: hold.most };
      case 'thumb': return { at, flat: true, up: way(hold.up), palm: way(hold.palm), pose: 'drive', stiff: true, wig: hold.wig };
      default: return { at, tip: 2, up: way(hold.up), palm: way(hold.palm), pose: hold.pose ?? (hold.how === 'edge' ? 'pinch' : 'pen'), stiff: true, touch: 1, most: hold.how === 'edge' ? 0.45 : undefined };
    }
  }

  dispose() { this.halt(); this.pair.dispose(); }
}

// ---- the worker

export class Worker {
  constructor(crew, { name = 'somebody', look = null, home = [0, 0, 1.2], face = null, box = null, floor = null } = {}) {
    Object.assign(this, { crew, name, queue: [], speed: 1, lanes: [], boilT: Math.random(), boil: 0, stance: null, idleT: 0, still: 0, workAt: null, gone: false });
    this.home = vec(home);
    this.facing = face ? vec(face) : V(home[0] ?? 0, (home[1] ?? 0) - 1, home[2] ?? 1);
    this.floorAt = floor;
    this.figure = new Figure(crew.stage, crew.group, { look, at: this.home.toArray(), plain: crew.plain });
    this.figure.put(this.home, this.facing);
    this.held = new Group();                       // for somebody else's mesh: it goes where the main pair of hands goes, or where the part is that it carries
    this.held.name = `in the hands of ${name}`;
    crew.group.add(this.held);
    this.box = new ToolBox(this, { at: box?.at ?? null, turn: box?.turn ?? 0, colour: box?.colour ?? look?.color ?? 'red' });
    this.lanes.push(new Lane(this, false));
    this.dress();
  }

  get fx() { return this.crew.fx; }
  get ready() { return this.figure.ready; }
  get busy() { return this.queue.length > 0; }
  get focus() { return this.lanes[0].focus; }
  get tint() { return this.figure.look?.gloves?.cuff ?? '#ff7a59'; }
  get tintDark() { const c = parseInt((this.figure.look?.gloves?.cuff ?? '#ff7a59').slice(1), 16); return ((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) < 120; }

  dress() { const gloves = this.figure.look?.gloves; if (gloves) for (const lane of this.lanes) lane.pair.dress(gloves); }
  // a new look; the old one stays until the new one is made
  async wear(look) { await this.figure.wear(look); this.dress(); }

  // Puts an act (or several) at the end of the list -> a job: { done: Promise, when(name, fn) }
  do(act) {
    if (Array.isArray(act)) return act.map((one) => this.do(one));
    const plain = typeof act === 'string' ? { act } : act;
    if (!ACTS[plain.act]) throw new Error(`Nobody knows how to "${plain.act}". They know ${Object.keys(ACTS).join(', ')}.`);
    for (const idle of this.queue.filter((q) => q.act.idle)) this.settle(idle, 'stopped');     // work goes before fidgeting
    const job = new Job(this, plain);
    this.queue.push(job);
    return job;
  }

  // everything on the list counts as done from now on: what was promised is given at once
  finish() { for (const job of [...this.queue]) this.settle(job, 'hurried'); }
  // drops everything; nothing more is given
  stop() { for (const job of [...this.queue]) { this.release(job); job.end('stopped'); } this.queue.length = 0; }
  skip() { if (this.queue[0]) this.settle(this.queue[0], 'hurried'); }

  say(text, options) { const t = this.crew.bubbles.say(this, text, options); this.figure.talk = Math.min(2.5, 0.4 + String(text).length * 0.03); return t; }
  look(at) { this.watch = at; }                   // what the eyes go to when there is no work: a point, a worker, or 'camera'. null: as they please
  sound(name, at = this.figure.pos, strength = 1) { this.crew.sound?.(name, { at, strength, worker: this }); }
  at(rel) { return this.lanes[0].pair.point(rel.map((x) => x / 0.068)); }
  mark(name, { size = 0.05, life = 0.8, rise = 0.07, spread = 0.12, side = 0 } = {}) {
    const f = this.figure, x = between(-spread, spread) + side * f.radius;
    this.fx.mark(name, V(), { size, life, rise, tint: this.tint, follow: () => _a.copy(f.head).addScaledVector(f.right, x).add(_b.set(0, 0, 0.055)) });
  }

  release(job) { for (const lane of [...job.lanes]) lane.halt(); }

  settle(job, why) {
    if (job.state === 'waiting') guard(() => job.def.skip?.(this, job.act));
    this.release(job);
    for (const [name, index] of job.owes) job.give(name, index == null ? {} : { index });
    job.end(why);
    const i = this.queue.indexOf(job);
    if (i >= 0) this.queue.splice(i, 1);
  }

  // ---- every frame

  update(dt) {
    const want = clamp(Math.ceil(this.speed / PACE), 1, HANDS), pace = Math.min(this.speed / want, PACE), step = dt * pace * TEMPO;
    this.figure.brisk = clamp(this.speed, 0.6, 2.6);
    this.figure.busy = this.busy;
    this.hire(want);
    for (const job of this.queue) if (job.state === 'going') job.clock += step;
    const late = this.queue.find((job) => job.state === 'going' && job.clock > job.limit * (job.act.patience ?? 1));
    if (late) { console.warn(`crew: ${this.name} took too long over "${late.kind}", so it was finished for them`); this.settle(late, 'late'); }
    this.share(want);
    this.boilT += dt;
    if (this.boilT > BOIL) { this.boilT = 0; this.boil++; }
    // >>> at the ring somebody who drives a mech is moved by client/show/pilot.js: body, gloves, headset
    if (this.pilot) return this.pilot.step(dt);
    // <<<
    this.pose(dt);
    this.figure.update(dt);
    haste.k = pace;
    this.box.step(step);
    for (const lane of this.lanes) { lane.part?.step(step); for (const x of lane.loose ?? []) x.step(step); lane.step(step, this.boil); }
    this.handGroup();
  }

  // ---- a face that can be seen

  // The line from the eyes of whoever has a face to whoever watches: at a point p → how far along it (m), how far below it, and how far to the side
  sight(p) {
    const { eye } = this.crew, f = this.crew.workers.find((w) => !w.helps)?.figure;
    if (!eye || !f) return null;
    const from = _s.copy(f.pos).addScaledVector(f.forward, 0.12).addScaledVector(f.up, 0.04), way = SIGHT.way.copy(eye).sub(from), long = way.length();
    way.divideScalar(long);
    SIGHT.down.set(0, 0, -1).addScaledVector(way, way.z).normalize();
    SIGHT.side.crossVectors(way, SIGHT.down);
    const v = from.negate().add(p);
    return { far: v.dot(way), long, below: v.dot(SIGHT.down), beside: v.dot(SIGHT.side), down: SIGHT.down };
  }

  // What somebody holds before them should be seen, and not be behind the robot: how far to move it from p so that the line to whoever
  // watches is free. Rather a little than a lot, and not before the face
  inView(p, r = 0.045) {
    const { eye, space } = this.crew, { right, up } = this.figure, best = { cost: Infinity, by: V() };
    if (!eye || !space || this.helps) return best.by;
    const way = V(), q = V(), by = V();
    for (const [aside, high] of INVIEW) {
      q.copy(p).add(by.copy(right).multiplyScalar(aside).addScaledVector(up, high));
      way.copy(eye).sub(q).normalize();
      const face = this.sight(q), before = face && face.far > 0.08 && Math.abs(face.beside) < 0.13 && face.below < 0.13;
      let cost = Math.abs(aside) * 1.5 + high * 3 + (before && high ? 2 : 0) + space.crowded(q, r) * 2;
      for (let far = 0.06; far < 0.62; far += 0.045) cost += Math.min(0.5, space.crowded(_a.copy(q).addScaledVector(way, far), r * 0.6));
      if (cost < best.cost - 1e-6) { best.cost = cost; best.by.copy(by); }
    }
    return best.by;
  }

  // What is carried goes round below the face, not across it. For Thing.step
  giveWay(thing, dt) {
    const tool = Boolean(thing.hold?.at), r = 0.115 + (tool ? 0 : Math.min(0.06, (thing.size?.length() ?? 0.08) * 0.32)), held = !tool && typeof thing.goal === 'function';
    let want = 0;
    if (!tool || thing.u < 1 || thing.veer > 1e-4) for (const p of tool ? [thing.p, thing.point(thing.hold.at, _t)] : [thing.p]) {
      const at = this.sight(p);
      if (!at || at.far < -0.05 || at.far > 0.8 || Math.abs(at.below) > r) continue;
      const close = 1 - smooth(r, r + 0.18, Math.abs(at.beside));                       // it begins to go lower well before it gets there
      want = Math.max(want, (r - at.below) * close * (1 - smooth(0.6, 0.8, at.far)));
    }
    thing.veer = (thing.veer ?? 0) + (want - (thing.veer ?? 0)) * near(want > (thing.veer ?? 0) ? 14 : 6, dt);
    // the nearer it comes to where it goes, the less of a detour is left; it is put down exactly there
    if (!held) thing.veer = Math.min(thing.veer, 0.25 * (1 - clamp((thing.u - 0.4) / 0.56, 0, 1)));
    const { veered = thing.veered = V() } = thing;
    veered.copy(SIGHT.down).multiplyScalar(thing.veer > 1e-4 ? thing.veer : 0);
    this.overBench(thing, tool, dt);
    thing.p.add(veered);
  }

  // Nothing goes through the wood: neither to get out of a face, nor before a chest that is lower than the bench. What is put away under it may
  overBench(thing, tool, dt) {
    const [b] = this.crew.benches, { p, veered, size } = thing, held = typeof thing.goal === 'function';
    let need = 0;
    if (b && Math.abs(p.x - b.at[0]) < b.size[0] / 2 + 0.05 && Math.abs(p.y - b.at[1]) < b.size[1] / 2 + 0.05) {
      const half = size ? thing.halfHigh() : 0, below = tool ? Math.max(0, p.z - thing.point(thing.hold.at, _t).z) : half + (held && !thing.flat ? 0.045 : 0);          // flat: a cloth, with the hand on it and not round it
      if (tool) veered.z = Math.min(0, Math.max(veered.z, b.z - (p.z - below)));
      else if (held || thing.gp.z - half > b.z - 0.015) need = Math.max(0, b.z - (p.z - below) - veered.z);
    }
    if (tool) return;
    thing.raise = (thing.raise ?? 0) + (need - (thing.raise ?? 0)) * near(need > (thing.raise ?? 0) ? 24 : 8, dt);
    if (!held) thing.raise = Math.min(thing.raise, 0.25 * (1 - clamp((thing.u - 0.4) / 0.56, 0, 1)));
    veered.z += thing.raise > 1e-4 ? thing.raise : 0;
  }

  // Where hands and tools have to be in that line, the head goes a little to the side, as anybody does who wants to see what they are doing
  peek(dt) {
    if (this.helps || !this.crew.eye) return;
    let push = 0, calm = true;
    for (const w of this.crew.workers) for (const { pair, grasp } of w.lanes) for (const side of ['R', 'L']) {
      const hand = pair[side], tool = grasp[side]?.thing;
      if (!hand.on) continue;
      for (const p of tool ? [hand.p, tool.point([0, 0, 0.05], _t)] : [hand.p]) {
        const at = this.sight(p);
        if (!at || at.far < 0.14 || at.far > at.long || Math.abs(at.below) > 0.10) continue;
        if (Math.abs(at.beside) < 0.15) calm = false;
        const need = 0.115 - Math.abs(at.beside);
        if (need > Math.abs(push)) push = -Math.sign(at.beside || 1) * need;
      }
    }
    const x = SIGHT.side.x || 1;                                       // to that side of the line is this way along the bench
    this.aside = clamp((this.aside ?? 0) + (push ? clamp(push * x * 6, -0.32, 0.32) * dt : calm ? -clamp(this.aside ?? 0, -0.06 * dt, 0.06 * dt) : 0), -0.16, 0.16);
    this.figure.goal.x += this.aside;
  }

  // the extra pairs come with a little ink burst and leave the same way
  hire(want) {
    while (this.lanes.length < want) this.lanes.push(new Lane(this, true));
    while (this.lanes.length > want) {
      const last = this.lanes.at(-1);
      if (last.job || last.grasp.R || last.grasp.L || last.leaving > 0) { if (!last.job) last.idleT = 9; break; }
      this.lanes.pop().dispose();
    }
  }

  share(want) {
    for (let i = 0; i < want && i < this.lanes.length; i++) {
      const lane = this.lanes[i];
      if (lane.job && !lane.job.quiet) continue;
      const job = this.next(lane, i);
      if (!job) continue;
      if (lane.job) { if (lane.play && !lane.play.done) continue; lane.halt(); }
      if (lane.spare && !lane.pair.shown) this.fx.mark('burst', lane.pair.point([i % 2 ? 1.7 : -1.7, 0, 0.8]), { size: 0.09, life: 0.25, rise: 0, tint: this.tint });
      lane.start(job);
    }
  }

  // What a free pair of hands can do: go on with the first thing on the list, help with it, or begin something further down that does not have to wait
  next(lane, index) {
    for (let i = 0; i < Math.min(AHEAD, this.queue.length); i++) {
      const job = this.queue[i];
      if (job.state === 'waiting') { if (this.may(job, i, index)) return job; if (!index) return null; } else if (job.open && job.def.shared) return job;
    }
    return null;
  }

  may(job, i, index) {
    if (!i) return true;
    if (!index && !this.lanes.some((l) => l.job && !l.job.quiet)) return this.queue.slice(0, i).every((e) => e.state === 'going' && !e.open);
    if (!job.def.apart) return false;
    const before = this.queue.slice(0, i);
    if (before.some((e) => !e.def.apart)) return false;
    const on = job.on ?? (job.kind === 'place' ? [] : before.some((e) => e.item != null && e.item === job.item) ? [job.item] : null);
    if (!on) return false;
    return !before.some((e) => on.includes(e.item) || on.includes(e.id) || (job.kind !== 'place' && e.item === job.item));
  }

  // whether everything that was to be placed before this is in its place, so that things are put on in the order they were asked for
  inOrder(job) { for (const e of this.queue) { if (e === job) return true; if (e.kind === job.kind && ![...e.given].some((k) => k.startsWith('placed'))) return false; } return true; }

  // Is this tool wanted again in the next few acts, and is there room on that hip?
  hangs(thing, side) {
    const next = this.queue.slice(0, 9).some((j) => j.kind === thing.forKind && j.state === 'waiting');
    return next && HIP.has(thing.name) && !this.box.things.some((t) => t !== thing && t.hung === side);
  }
  // where a tool hangs: behind the back, tip down, where it can be fetched quickly and does not hover beside the body
  hip(side, p, q) {
    const f = this.figure, s = side === 'R' ? 1 : -1;
    _b.copy(f.forward).negate().setZ(0).normalize();
    p.copy(f.pos).addScaledVector(f.right, s * 0.42 * f.radius).addScaledVector(f.forward, -1.05 * f.radius); p.z -= f.radius * 0.25;
    q.setFromRotationMatrix(_m.makeBasis(_c.crossVectors(_b, _a.set(0, 0, 1)), _b, _a));
  }

  // ---- the body

  // Finds a place to stand for working at p: near where it is and where it belongs, not inside the robot, not in the line of sight
  stand(p, dir = null) {
    const old = this.stance, f = this.figure, beside = Math.hypot(p.x - this.home.x, p.y - this.home.y) < 0.9;             // under the bench, or behind it
    const own = this.crew.benches.find((b) => b.side && (beside || atBench(b, p)) && atBench(b, this.home, 0.8));
    if (own) { this.stance = { for: V().copy(p), at: this.behind(own, p) }; return; }
    if (old && old.for.distanceTo(p) < 0.12) return;
    const { eye, clear } = this.crew, bench = this.crew.benchFor(this), score = (x, y) => {
      const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1;
      let cost = 1.3 * Math.hypot(x - f.goal.x, y - f.goal.y) + 0.8 * Math.hypot(x - this.home.x, y - this.home.y);
      if (eye) { const ex = eye.x - p.x, ey = eye.y - p.y, e = Math.hypot(ex, ey) || 1; cost += 2.4 * Math.max(0, (dx * ex + dy * ey) / d / e + 0.15); }
      if (dir) cost += 0.35 * ((dx * dir.x + dy * dir.y) / d);
      for (const c of clear) cost += 3 * Math.max(0, 1 - Math.hypot(x - c.x, y - c.y) / (c.r + f.radius * 1.15));
      for (const w of this.crew.workers) if (w !== this) cost += 2.5 * Math.max(0, 1 - Math.hypot(x - w.figure.goal.x, y - w.figure.goal.y) / (f.radius * 2.6));
      return cost;
    };
    let best = null;
    const keep = Math.hypot(f.goal.x - p.x, f.goal.y - p.y);
    // hands reach far: as long as the work is in front of it, it stays where it is
    if (old && keep > 0.3 && keep < 0.95) best = { x: f.goal.x, y: f.goal.y, cost: score(f.goal.x, f.goal.y) - 0.75 };
    for (let i = 0; i < 56; i++) {
      const a = (i / 28) * Math.PI * 2, r = i < 28 ? REACH : REACH * 1.35, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, cost = score(x, y) + (i < 28 ? 0 : 0.08);
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    this.stance = { for: V().copy(p), at: V(best.x, best.y, clamp(p.z + 0.23, bench ? bench.z + 0.3 : 1.02, 1.75)) };
  }

  // At a bench that says on which side one stands, somebody stays behind it: they sway a little toward the work, along the bench
  // and over it, and leave the reaching to the hands. Whoever watches from the front then always sees a face and never a back
  behind(bench, p) {
    const [sx, sy] = bench.side, [bx, by] = bench.at, { home } = this, out = (home.x - bx) * sx + (home.y - by) * sy, deep = (p.x - bx) * sx + (p.y - by) * sy;
    const wish = (p.x - home.x) * -sy + (p.y - home.y) * sx, along = clamp(wish * 0.3, -0.16, 0.16), over = clamp((out - deep - 0.45) * 0.16, 0, 0.07);
    return V(home.x - sy * along - sx * over, home.y + sx * along - sy * over, home.z + clamp((p.z - bench.z - 0.1) * 0.3, -0.02, 0.06));
  }

  // is somebody else right beside where it last worked?
  crowded() {
    const at = this.stance.at, r = this.figure.radius;
    return this.crew.workers.some((w) => w !== this && Math.hypot(at.x - w.figure.pos.x, at.y - w.figure.pos.y) < 1.5 * (r + w.figure.radius));
  }

  // whoever has nothing to do steps out of the way of whoever comes by
  makeWay() {
    const f = this.figure;
    for (const w of this.crew.workers) {
      if (w === this) continue;
      for (const p of [w.figure.goal, w.figure.pos]) {
        const dx = f.goal.x - p.x, dy = f.goal.y - p.y, d = Math.hypot(dx, dy) || 1e-3, room = 1.12 * (f.radius + w.figure.radius);
        if (d < room) { f.goal.x += dx / d * (room - d); f.goal.y += dy / d * (room - d) + 0.3 * (room - d) * Math.sign(this.home.y - this.facing.y || 1); }
      }
    }
  }

  pose(dt) {
    const f = this.figure, lane = this.lanes.find((l) => l.job && l.focus) ?? this.lanes[0], working = this.lanes.some((l) => l.job && !l.job.quiet);
    if (working) this.still = 0; else this.still += dt;
    const free = !this.lanes.some((l) => l.job && !l.job.quiet && !l.job.def.anywhere);
    // home again after a while, when somebody stands beside it, or for a last wave or cheer
    if (this.stance && (this.still > 3.5 || (free && (this.queue.length === 1 || this.crowded())))) this.stance = null;
    if (this.travel) f.goal.copy(this.travel); else if (this.stance) f.goal.copy(this.stance.at); else f.goal.copy(this.home);
    if (free) this.makeWay();
    this.peek(dt);
    let to = null;
    // a tool on the own hip is found without looking: nobody turns round for it
    const blind = lane.focus && Math.hypot(lane.focus.x - f.pos.x, lane.focus.y - f.pos.y) < 0.3;
    if (lane.focus) to = blind ? this.facing : lane.focus;
    else if (this.watch === 'camera') to = this.crew.eye;
    else if (this.watch) to = this.watch.figure ? this.watch.figure.pos : vec(this.watch, _c);
    else to = this.glances(dt);
    if (to) f.eyesOn.lerp(to, near(working ? 9 : 5, dt));
    if (this.idleT > 9 && !this.busy && !f.sleep) this.fidget();
    this.idleT = working ? 0 : this.idleT + dt;
  }

  // with nothing to do it looks at the bench, at whoever else is there, now and then at the camera
  glances(dt) {
    this.glanceT = (this.glanceT ?? 0) - dt;
    if (this.glanceT < 0) {
      const others = this.crew.workers.filter((w) => w !== this);
      this.glanceT = between(2, 5);
      this.glanceAt = Math.random() < 0.3 && this.crew.eye ? 'camera' : Math.random() < 0.35 && others.length ? any(others) : null;
    }
    return this.glanceAt === 'camera' ? this.crew.eye : this.glanceAt ? this.glanceAt.figure.pos : this.facing;
  }

  fidget() { this.idleT = between(0, 4); if (this.crew.fidgets) this.do({ act: 'gesture', idle: true, name: any(['stretch', 'twiddle', 'dust', 'shade', 'think']) }); }

  handGroup() {
    const lane = this.lanes[0], part = lane.part;
    for (const { part: one, grasp } of this.lanes) for (const thing of [one, grasp.R?.thing, grasp.L?.thing]) if (thing && !thing.near) thing.guard ??= (x, dt) => this.giveWay(x, dt);
    if (part) { this.held.position.copy(part.p); this.held.quaternion.copy(part.q); return; }
    const { R, L } = lane.pair;
    this.held.position.copy(R.p).lerp(L.p, 0.5); this.held.quaternion.copy(R.q);
  }

  // a thing of its own that only lives for one act (a screw, a plug), moved along with the lane
  loose(lane, name, object) { const thing = new Thing(this.crew.group, name, object); (lane.loose ??= []).push(thing); return thing; }
  forget(lane, thing) { thing.remove(); lane.loose = (lane.loose ?? []).filter((x) => x !== thing); }

  dispose() {
    this.stop();
    this.gone = true;
    for (const lane of this.lanes) { for (const x of lane.loose ?? []) x.remove(); lane.part?.leave?.(); lane.dispose(); }
    this.box.dispose(); this.figure.dispose(); this.held.removeFromParent();
    this.crew.bubbles.hush(this);
  }
}
export { GESTURES };
