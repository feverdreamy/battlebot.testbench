// Balance for a machine on legs, whatever its build. It is told where the body should go; it answers with joint torques.
//
//   capture point   x = c + v / w, w = sqrt(g / h): where the machine would have to put its weight to come to a stop. While it is over
//                   the soles they can hold the machine, by pressing nearer to one edge or the other. When it has left them,
//                   only a step helps
//   footholds       in a walk each step is put at (capture point when the foot comes down) - (what it has to be ahead for the pace
//                   that is wanted). A push therefore changes the next steps by itself; there is no special way of being shoved
//   whole.js        makes torques of it: friction, soles, motors and gravity come first
//
// It never touches a body. Everything goes through the motors, and what they cannot give does not happen.

import { GRAVITY, add, sub, mul, dot, cross, length, normalize, matVec, matTVec, clamp } from '../world.js';
import { Model, choleskySolve } from './model.js';
import { Whole } from './whole.js';
import { anatomy, pose, place, reachFor } from './anatomy.js';
import { startRise, riseTick } from './rise.js';
import { fell, record, drop } from './why.js';
import { Steps } from './steps.js';
import { Ground } from './ground.js';                                                          // ground:

const { PI, abs, min, max, sqrt, exp, hypot, cos, sin, atan2, log } = Math;
const EVERY = 2;                                    // engine steps between two solutions: 240 a second
/** Does this corner of a foot stand on something? */
const bears = (f, i) => f.corners[i][2] < TOUCH + 0.004 || (f.props?.[i] ?? 0) > 0.03;
const TIP = 0.35;                                   // rad the trunk may swing over to catch a push
const REST = 0.0025;                                // m: this near a sole really stands
const DIP = 0.012;                                  // m: so far under the floor the way of a foot of two legs ends, so that it does not hang above it at last
const TOUCH = 0.006;                                // m: a corner nearer to the floor than this may push on it
const THROWN = 0.6;                                 // and while a fist is in the air, a tenth of a second and a little: trunk and feet have to hold against it, not hold it back
const ARMS = 0.2;                                   // what an arm's way weighs beside balance, trunk and feet: a blow takes what they leave
const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const rot2 = ([x, y], a) => [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)];
const ease = (s) => { s = clamp(s, 0, 1); return s * s * s * (10 + s * (6 * s - 15)); };
const easeRate = (s) => { s = clamp(s, 0, 1); return 30 * s * s * (1 - s) ** 2; };
/**
 * Something that is moved from where it is to `goal` as the feet can bear it: a: how fast it may speed up and brake, most: how fast it goes at most. s: { x, v, a }.
 * An order can jump, a trunk that does the same takes the floor away from under itself.
 */
const glide = (s, goal, a, most, dt) => {
  const e = goal - s.x, v = Math.sign(e) * min(most, sqrt(1.7 * a * abs(e)), abs(e) / (2.5 * dt)), was = s.v;
  s.v += clamp(v - s.v, -a * dt, a * dt); s.x += s.v * dt; s.a = (s.v - was) / dt;
  return s;
};
const easeRate2 = (s) => { s = clamp(s, 0, 1); return 60 * s * (1 - s) * (1 - 2 * s); };

/** s the slowest leg takes for the stride of a crawl (top() and cycle() below), by the joint that moves its foot forward the fastest and what its drive turns: a small servo needs longer than the pendulum above it. rate: rad/s of the joint of piece i. */
export function swiftOf(model, legs, rate, reach) {
  return max(0, ...legs.filter((l) => !l.wheel && !l.stump).map((l) => {
    const fast = max(...l.chain.map((i) => { const { axis: a, at: p } = model.links[i]; return abs(a[1] * (l.home[2] - p[2]) - a[2] * (l.home[1] - p[1])) * 0.9 * rate(i); }));
    return fast > 0.01 ? (1.6 * 0.75 * reach) / fast + 0.05 : 0;                         // it starts and stops: in between it is 1.6 times as fast as on average
  }));
}

/**
 * What a leg reaches with its sole flat, from the lengths and stops of hip, knee and ankle: rows[k] = [how far behind, how far before the ankle] the hip can be when it is k * step over it.
 * A build decides that, not the balance: legs drawn straight reach nowhere without ducking, an ankle near its stop lets nobody duck.
 */
export function foldsOf(model, leg) {
  if (leg.fold !== undefined) return leg.fold;
  const js = leg.chain.filter((i) => abs(model.links[i].axis[1]) > 0.7);
  if (leg.stump || leg.wheel || leg.corners.length < 3 || js.length !== 3) return (leg.fold = null);
  const [H, K, A] = js.map((i) => model.links[i]), lim = [H, K, A].map(({ axis, link }) => { const [a, b] = link.def.limits ?? [-PI, PI]; return axis[1] > 0 ? [a + 0.05, b - 0.05] : [0.05 - b, -0.05 - a]; }), n = 90;
  const T = [K.at[0] - H.at[0], K.at[2] - H.at[2]], S = [A.at[0] - K.at[0], A.at[2] - K.at[2]], long = hypot(...T) + hypot(...S), rows = Array.from({ length: n + 1 }, () => null);
  for (let b = -lim[2][1]; b <= -lim[2][0]; b += 0.012) for (let a = max(lim[0][0], b - lim[1][1]); a <= min(lim[0][1], b - lim[1][0]); a += 0.012) {
    const x = -(cos(a) * T[0] + sin(a) * T[1] + cos(b) * S[0] + sin(b) * S[1]), z = sin(a) * T[0] - cos(a) * T[1] + sin(b) * S[0] - cos(b) * S[1], k = Math.round((n * z) / long);
    if (k < 0 || k > n) continue;
    const r = rows[k] ??= [x, x]; r[0] = min(r[0], x); r[1] = max(r[1], x);
  }
  return (leg.fold = { rows, step: long / n, hip: H.at, ankle: A.at });
}

/** m: how far the foot of this leg can go to the side from its place under the body, until the joint that spreads the legs is at its stop: [inwards, outwards]. */
export const sidesOf = (model, leg) => {
  const i = leg.chain.find((k) => abs(model.links[k].axis[0]) > 0.7), l = model.links[i];
  if (!i || !l.link.def.limits) return [Infinity, Infinity];
  const [lo, hi] = l.link.def.limits, ways = (l.axis[0] > 0) === (leg.home[1] > 0) ? [-lo, hi] : [hi, -lo];
  return ways.map((x) => max(0, l.at[2] - leg.home[2]) * sin(clamp(x - 0.03, 0, 1)));
};

/**
 * What two legs allow: stride: m of one step ahead; down: how far the body comes down for it; low: how low its weight gets with both soles flat; back: how far behind the middle of its soles it carries its weight; aside: m of one step to the side.
 * Ahead: in a step the hip goes from half a stride behind the point it stands on to half a stride before it, and the sole has to stay flat all the way. Where the drawing does not allow
 * 0.62 of the leg, it goes lower and nearer to the heels as far as that helps, and what is still missing is taken off the stride. To the side: the foot that closes up comes down beside the
 * other one, so there is no more room for it than lies between the feet as they stand. Three quarters of what is there is used, the rest is for what a step has to put right.
 */
export function pacesOf(model, legs) {
  const reach = min(...legs.map((l) => l.reach), 9), com = mul(model.links.reduce((c, { body }) => add(c, mul(body.comLocal, body.mass)), [0, 0, 0]), 1 / model.mass);
  const tall = com[2] - min(...legs.map((l) => l.home[2]), com[2]), all = { stride: 0.62 * reach, down: 0.02 * tall, low: 0, back: 0, aside: (0.62 / 1.6) * reach };
  if (legs.length !== 2 || legs.some((l) => l.wheel || l.stump || l.corners.length < 3)) return all;
  all.aside = max(0.02 * reach, min(all.aside, 0.75 * min(abs(legs[0].home[1] - legs[1].home[1]) - 0.5 * (widthOf(legs[0]) + widthOf(legs[1])) - 0.012, ...legs.map((l) => 2 * sidesOf(model, l)[0]))));
  const mid = 0.5 * (legs[0].home[0] + legs[1].home[0]);
  for (const leg of legs) {
    const fold = foldsOf(model, leg); if (!fold) continue;
    const { rows, step, hip, ankle } = fold, stand = min(hip[2] - ankle[2], 0.965 * leg.reach), o = hip[0] - ankle[0] - (com[0] - mid), long = longOf(leg), heel = leg.home[0] - min(...leg.corners.map((c) => c[0])), want = 0.62 * reach / 0.75;
    let best = null;
    for (let k = Math.floor(stand / step); k * step > 0.75 * stand; k--) for (let e = 0; e <= max(0, heel - 0.33 * long); e += 0.04 * long) {
      // a body goes down a little in every walk: the range has to be there three hundredths lower as well
      const low = max(1, k - Math.round(0.03 * stand / step)); let r = rows[k]; for (let j = k; r && j >= low; j--) r = rows[j] && [max(r[0], rows[j][0]), min(r[1], rows[j][1])]; if (!r) continue;
      const free = 2 * min(o - e - r[0], r[1] - o + e), down = stand - k * step, good = min(free, want) / want - (1.5 * down) / stand - (0.25 * e) / long;
      if (!best || good > best.good) best = { good, free, down, e };
    }
    if (!best) continue;
    let k = Math.floor(stand / step); const at = o - best.e, flat = (r) => r && r[0] < at - 0.03 * reach && r[1] > at + 0.03 * reach;
    while (k > 0 && !flat(rows[k])) k--; while (k > 0 && flat(rows[k - 1])) k--;
    all.low = max(all.low, tall - max(0, stand - k * step));
    all.stride = min(all.stride, max(0.06 * reach, 0.75 * best.free)); all.down = max(all.down, best.down); all.back = max(all.back, best.e);
  }
  return all;
}

export class Mech {
  constructor(machine, { power = null } = {}) {
    this.machine = machine;
    this.power = power;
    this.want = null;
    this.time = 0;
    this.count = 0;
    this.steps = 0;
    this.said = [];
    this.joints = {};
    this.solved = null;
    this.mode = 'stand';
    this.lost = [];
    this.throttles = new Map();                    // for the wheels at the end of its legs
    this.look(true);
  }

  /** Set down somewhere else: it stands there as if it had always stood there. */
  putDown() {
    this.takeOver(); this.way = null; this.tall = undefined;                               // nor does it go on getting up
    this.look();
    if (this.under?.rules) this.under.fresh();
  }

  say(text) { if (this.said.at(-1)?.text !== text) this.said.push({ t: this.time, text }); if (this.said.length > 12) this.said.shift(); }

  /** No motor answers any more. That is no fall and no fault of the balance: whoever watches and whoever built it is told what is missing, once. */
  dark() {
    this.out ??= this.time;                                                      // a lead that is sawn through pulls the volts down for a moment: that is not the end
    if (this.dim || this.time - this.out < 0.3) return;
    const p = this.power, { items } = this.machine.robot, id = (k) => items[k].id;
    this.dim = true; this.dimUp = this.up;                                  // still up when it went dark, or on its way down already?
    const gone = [...(p?.batteries ?? []), ...(p?.contacts ?? []), ...(p?.receivers ?? [])].find((x) => x.item >= 0 && (p.off[x.item] || p.dead[x.item])), lead = p?.wires?.find((w) => w.ok === false && w.why && w.conductors?.length), s = p?.servos?.[0];
    const why = gone ? `${id(gone.item)} ${p.off[gone.item] ? 'came off' : 'is dead'}` : lead ? `the lead ${lead.id} is ${lead.why}` : s ? p.whyNot(s) : null;
    this.say(`none of its drives has power any more${why ? `: ${why}` : ''}`);
  }

  // ---- what am I made of -----------------------------------------------------------------------

  /** Reads the machine. first: as built; later: after something has come off. */
  look(first = false) {
    const { machine } = this, old = this.model, model = this.model = new Model(machine).read();
    this.loose = machine.links.reduce((k, l) => k + (l.loose ? 1 : 0), 0);
    const before = this.legs;
    if (first) {
      const { legs, hands } = anatomy(model);
      this.legs = legs; this.hands = hands;
      for (const l of legs) { l.ids = l.chain.map((i) => model.links[i].link.id); l.footId = l.ids.at(-1); }
      for (const h of hands) { h.ids = h.chain.map((i) => model.links[i].link.id); h.handId = h.ids.at(-1); }
      this.paces = pacesOf(model, legs);
      if (this.paces.back) for (const l of legs) l.home = [l.home[0] - this.paces.back, l.home[1], l.home[2]];
    } else {
      const at = new Map(model.links.map(({ link }, i) => [link.id, i]));
      this.legs = before.map((leg) => {
        const chain = leg.ids.map((id) => at.get(id)).filter((i) => i !== undefined);
        if (chain.length === leg.ids.length) return { ...leg, chain, piece: chain.at(-1) };
        if (!leg.stump) this.say(`${leg.name} is gone${chain.length > 2 ? ', what is left of that leg is a stump' : ''}`);
        const piece = chain.at(-1);
        if (chain.length < 3) return null;
        const pts = model.links[piece].link.items.filter((it) => !it.off).flatMap((it) => it.hulls.flatMap((h) => { const o = []; for (let k = 0; k < h.points.length; k += 3) o.push([h.points[k], h.points[k + 1], h.points[k + 2]]); return o; }));
        if (!pts.length) return null;
        const low = pts.reduce((a, b) => (b[2] < a[2] ? b : a));
        return { ...leg, ids: chain.map((i) => model.links[i].link.id), chain, piece, stump: true, corners: [low], tip: pts, home: low, ankle: model.links[piece].at };
      }).filter(Boolean);
      this.hands = this.hands.map((h) => { const chain = h.ids.map((id) => at.get(id)); return chain.includes(undefined) ? null : { ...h, chain, piece: chain.at(-1) }; }).filter(Boolean);
    }
    this.whole = new Whole(model);
    this.motors = model.links.slice(1).map(({ link }) => this.power?.servos?.find((s) => s.link === link.index) ?? null);
    const { drives } = machine.robot;
    this.angled = this.motors.flatMap((s, i) => { const d = s && !s.torque && !s.linear ? drives.find((x) => x.from === s.item) : null; return d ? [{ s, link: model.links[i + 1].link, id: d.id }] : []; });
    this.levers = this.angled.length ? this.levers ?? {} : undefined;
    // the rotor of such a servo is no part of the pieces: seen through its gears it is heavier than the leg it moves
    if (this.angled.length) { model.rotors = new Float64Array(model.n); for (const { s, link } of this.angled) model.rotors[model.of.get(link.index) - 1] = s.node.M * (this.power.train.couplings.find((c) => c.a === s.node)?.r ?? 1) ** 2; }
    const n = model.n;
    this.lo = new Float64Array(n); this.hi = new Float64Array(n);
    this.limits = model.links.slice(1).map(({ link }) => link.def.limits ?? [-1e3, 1e3]);
    this.neutral();
    if (first || !this.feet) this.feet = new Map();
    for (const leg of this.legs) if (!this.feet.has(leg.name)) this.feet.set(leg.name, { on: true, N: 0, down: true });
    for (const n2 of [...this.feet.keys()]) if (!this.legs.some((l) => l.name === n2)) this.feet.delete(n2);
    this.groups = groupsOf(this.legs);
    // do the legs that stay down span an area, or only a line? On a line nothing but the next step stops a fall to the side of it
    this.path = null;
    this.thin = this.groups.length > 1 && this.groups.some((g) => { const hull = hull2(this.legs.filter((l) => !g.includes(l)).flatMap((l) => l.corners.map((c) => [c[0], c[1]]))); return hull.length < 3 || inside(hull, middle(hull)) < 0.03 * this.reach; });
    // flywheels in gimbals that the design names: { tilt: the hinge, wheel: the spinning link on it }
    this.gyros = (machine.robot.design?.mech?.gyros ?? []).map(({ tilt, wheel, throttle = 0.6 }) => {
      const i = model.links.findIndex((l) => l.link.id === tilt), spin = i > 0 ? model.links[i].body.spins.find((x) => x.link.id === wheel) : null;
      return spin ? { i, spin, throttle, link: spin.link.index } : null;
    }).filter(Boolean);
    this.crawls = this.legs.length >= 4 && !this.thin && !this.legs.some((l) => l.wheel);           // enough feet to have the weight over standing ones all the time
    this.swift = swiftOf(model, this.legs, (i) => (this.motors[i - 1] ? this.motors[i - 1].rated / this.motors[i - 1].ke : 0), this.reach);
    if (first) this.facts = this.factsOf();
    (this.under ??= new Ground(this)).look(first);                                              // ground: wheels, tracks, the belly, hands on the floor
    this.facts.ground = this.under.facts;                                                       // ground:
    // Something that is no leg came off in the middle of a step: the step goes on. It used to be forgotten while the foot was still in the air, the other one was lifted as well, and it fell with sound legs
    if (first || this.kick || before.length !== this.legs.length || this.legs.some((l, i) => l.name !== before[i].name || !l.stump !== !before[i].stump)) { this.gait = null; for (const f of this.feet.values()) f.swing = null; }
    if (this.goal && old) { const was = new Map(old.links.slice(1).map(({ link }, i) => [link.id, this.goal[i]])); this.goal = Float64Array.from(model.links.slice(1), ({ link }, i) => was.get(link.id) ?? model.q[i]); }
    this.hold = null;
    this.kick = null;
  }

  /** The stance it comes back to: soles flat under the centre of mass, the legs a little bent. */
  neutral() {
    const { model, legs, limits } = this;
    let q = new Float64Array(model.n);
    if (!legs.length) { this.q0 = q; this.h0 = 0.1; this.w0 = 10; return; }
    // how far the trunk has to come down so that no leg is stretched out
    let drop = 0, shift = [0, 0], com = [0, 0, 0];
    for (const leg of legs) {
      const flat = hypot(leg.hip[0] - leg.ankle[0], leg.hip[1] - leg.ankle[1]), stand = leg.hip[2] - leg.ankle[2] + (leg.stump ? leg.home[2] - this.floorOf() : 0), most = 0.965 * leg.reach;
      if (hypot(flat, stand) > most) drop = max(drop, stand - sqrt(max(most * most - flat * flat, 0.01 * most * most)));
    }
    const floor = this.floorOf();
    for (let k = 0; k < 3; k++) {
      const goals = legs.map((leg) => ({ piece: leg.piece, p: leg.home, to: [leg.home[0] + shift[0], leg.home[1] + shift[1], floor + drop], flat: !leg.stump }));
      ({ q } = reachFor(model, k ? q : new Float64Array(model.n), goals, { limits }));
      const P = pose(model, q);
      let m = 0;
      com = [0, 0, 0];
      model.links.forEach(({ body }, i) => { m += body.mass; com = add(com, mul(place(P[i], body.comLocal), body.mass)); });
      com = mul(com, 1 / m);
      const middle = mul(legs.reduce((s, l) => add(s, l.home), [0, 0, 0]), 1 / legs.length);
      shift = [com[0] - middle[0], legs.length > 1 ? com[1] - middle[1] : 0];
    }
    this.q0 = q;
    this.drop = drop;
    this.shift = shift;
    this.h0 = max(0.03, com[2] - floor - drop);                 // of the centre of mass over the soles
    this.w0 = sqrt(GRAVITY / this.h0);
    // where each foot belongs, seen from the middle of the stance
    for (const leg of legs) leg.spot = [leg.home[0] + shift[0] - com[0], leg.home[1] + shift[1] - com[1]];
    this.reach = min(...legs.map((l) => l.reach));
  }

  floorOf() { return this.floor0 ??= min(...this.legs.map((l) => l.home[2])); }

  factsOf() {
    const { model, legs, hands } = this, hip = max(...legs.map((l) => l.hip[2] - this.floorOf()), 0);
    const joints = {};
    model.links.slice(1).forEach(({ link }, i) => { const s = this.motors[i]; joints[link.id] = { lo: this.limits[i][0], hi: this.limits[i][1], Nm: s ? (s.kt * s.maxA) / (1 + (s.node.phi ?? 0.09)) : 0, rate: s ? s.rated / s.ke : 0 }; });
    return {
      mass: model.mass, height: this.h0, hip, k: hip / 0.905, joints,
      legs: legs.map((l) => ({ name: l.name, chain: l.ids, sole: l.corners, home: l.home })),
      hands: Object.fromEntries(hands.map((h) => [h.name, { shoulder: h.shoulder, reach: h.reach, chain: h.ids }])),
    };
  }

  // ---- one step of the engine ------------------------------------------------------------------

  step(dt) {
    this.time += dt;
    if (this.machine.build !== this.model.build || this.machine.links.reduce((k, l) => k + (l.loose ? 1 : 0), 0) !== this.loose) this.look();
    if (this.count++ % EVERY === 0) this.think(dt * EVERY);
    if (this.angled.length) this.angles(dt);
    return this.joints;
  }

  /**
   * A servo is told an angle and nothing else. But it pulls the harder the further off that angle is, and brakes the faster it turns: whoever knows its
   * constants, as its data sheet tells them, asks for the angle at which it gives the torque that is wanted. What it cannot give it does not give.
   */
  angles(dt) {
    const { q, w } = this.machine;
    this.levers = {};
    for (const { s, link, id } of this.angled) {
      const a = this.joints[link.index], { node } = s, V = s.volts || s.rated;
      if (!a || !s.ok || !(V > 0)) continue;
      const here = q[link.index], fast = w[link.index], ask = a.tau + a.kp * (a.q - here) + a.kd * (a.w - fast), way = node.s < 0 ? -1 : 1;
      let I = ask / s.kt;
      I += (0.9 * (node.baseCoul + node.phi * abs(ask)) * clamp(fast / 0.15, -1, 1)) / s.kt;
      const stiff = V * s.gain, brake = s.ke + stiff * (dt + s.settle(node, V)), move = node.s * node.s * node.g.gain * s.kt;
      // nobody pushes a servo further off than it takes to give all it has
      const most = (s.maxA * (s.R + brake * move)) / stiff + (brake * abs(fast)) / stiff;
      this.levers[id] = ((here + clamp((clamp(I, -s.maxA, s.maxA) * (s.R + brake * move) + brake * fast) / stiff, -most, most)) * 180) / PI;
      void way;
    }
  }

  think(dt) {
    const { model } = this, want = this.want ?? {};
    model.read();
    record(this, dt);
    if (this.under.rules) { this.under.think(dt, want); return; }                               // ground: anything but feet alone
    this.sense();
    if (this.motors.length && !this.alive()) this.dark(); else { this.dim = false; this.out = null; }
    if (want.limp || !this.legs.length || !this.alive()) { this.mode = want.limp ? 'off' : this.legs.length && this.alive() ? this.mode : 'down'; drop(this, dt); this.slack(); return; }
    this.judge(dt, want);
    if (this.mode === 'fall' || this.mode === 'down') { this.brace(); return; }
    if (this.mode === 'rise') {
      if (!riseTick(this, dt)) return;
      this.takeOver(); this.say('is up again');
    }
    model.dynamics();
    this.can = null;
    this.feel(dt);
    this.nudged(dt);
    this.swings(want);
    this.plan(dt, want);
    this.solve(dt, want);
  }

  /** From here the balance has it, however it came to stand there. */
  takeOver() {
    this.mode = 'stand'; this.rose = this.time; this.rise = null; this.tilted = 0; this.gait = null; this.home = undefined; this.hold = null; this.aim = null; this.high = undefined; this.goal = null; this.kick = null; this.pose = this.pacing = this.tall = null; this.was = this.due = null; this.load = [0, 0]; this.sum = null; this.pace = undefined; this.goes = 0; this.vain = 0;
    // What its feet bore on and ran into while it lay there and got up is over: with that still in its mind it leant on edges that no longer touched anything, and fell again (9 of 16 stayed up, now 16)
    this.paths = undefined; this.wall = this.saw = this.tipped = this.tipping = null; this.hurried = -9; this.short = 0;
    for (const f of this.feet.values()) { f.swing = null; f.stood = undefined; f.props = null; f.askew = 0; }
    if (this.under.rules) this.under.fresh();
  }

  /**
   * What pushes it, felt by what became of the last plan: the centre of mass was to speed up so and so, and did otherwise. As m that the pressure under the feet has to
   * lie further to the side the push goes to. It is the same whether a fist presses, a wall, or a motor that gives less than it promised.
   */
  nudged(dt) {
    const v = [...this.model.vel], was = this.was; this.was = v; this.load ??= [0, 0];
    if (!was || !this.due || this.legs.some((l) => l.wheel)) { this.load = [0, 0]; return; }
    const w2 = this.w * this.w, k = 1 - exp(-dt / 0.05), most = 0.25 * this.h0;
    for (const a of [0, 1]) this.load[a] += k * (clamp(((v[a] - was[a]) / dt - this.due[a]) / w2, -most, most) - this.load[a]);
  }

  alive() { return this.motors.some((s) => s && s.ok && (s.radio?.alive ?? true)); }

  sense() {
    const { model, legs } = this, frame = model.links[0].body;
    const w = this.w = sqrt(GRAVITY / max(0.5 * this.h0, model.com[2] - this.ground()));
    this.capture = [model.com[0] + model.vel[0] / w, model.com[1] + model.vel[1] / w];
    this.yaw = atan2(frame.rot[3], frame.rot[0]);
    this.up = frame.rot[8];
    // on wheels the floor under it is what the wheels do: standing still means moving with them
    const rolls = legs.filter((l) => l.wheel);
    if (rolls.length && rolls.length === legs.length) {
      const v = [0, 1].map((a) => rolls.reduce((s, l) => s + model.links[l.piece].body.velocityAt(this.feet.get(l.name).at ?? l.home)[a], 0) / rolls.length);
      this.capture = [this.capture[0] - v[0] / w, this.capture[1] - v[1] / w];
    }
    for (const leg of legs) {
      const { body } = model.links[leg.piece], f = this.feet.get(leg.name);
      if (leg.tip) { const R = body.rot; let z = Infinity, p = leg.tip[0]; for (const c of leg.tip) { const h = R[6] * c[0] + R[7] * c[1] + R[8] * c[2]; if (h < z) { z = h; p = c; } } f.corners = [body.toWorld(p)]; } else
      f.corners = leg.corners.map((c) => body.toWorld(c));
      if (leg.wheel) f.corners = f.corners.map((c, i) => { const p = body.toWorld(add(leg.corners[i], [0, 0, leg.wheel.at[2] - leg.corners[i][2]])); return [p[0], p[1], p[2] - (leg.wheel.at[2] - leg.corners[i][2])]; });
      f.at = leg.wheel || leg.tip || leg.stump ? mul(f.corners.reduce(add, [0, 0, 0]), 1 / f.corners.length) : body.toWorld(leg.home);
      f.vel = body.velocityAt(f.at);
      f.low = min(...f.corners.map((c) => c[2]));
      f.yaw = atan2(body.rot[3], body.rot[0]);
      f.touch = f.low < TOUCH;
      if (this.strides) this.props(leg, f);
    }
  }

  /**
   * A sole that stands with one edge off the floor turns flat within a tenth of a second. Where it does not, though its ankle could, it has come down on something: the other one's foot, the
   * edge of his chassis. That edge bears as well as the floor does, and whoever does not know it stands on its heels only and walks out over its toes.
   */
  props(leg, f) {
    const { body } = this.model.links[leg.piece], { model, limits } = this, free = !f.swing && (f.load ?? 1) >= 1 && f.touch && leg.chain.slice(-2).every((i) => { const q = model.q[i - 1], [lo, hi] = limits[i - 1]; return q > lo + 0.03 && q < hi - 0.03; });
    f.props = free ? f.corners.map((c, i) => (c[2] < TOUCH + 0.004 ? 0 : abs(body.velocityAt(c)[2]) < 0.08 ? min(0.1, (f.props?.[i] ?? 0) + EVERY / 480) : max(0, (f.props?.[i] ?? 0) - 0.004))) : null;
    // and it remembers the place: the next foot is set down before it
    f.askew = free && f.props.some((x) => x > 0) ? (f.askew ?? 0) + EVERY / 480 : 0;
    if (f.askew > 0.08 && this.paths?.legs) { const m = mul(f.corners.filter((c) => c[2] >= TOUCH + 0.004).reduce(add, [0, 0, 0]), 1 / f.corners.filter((c) => c[2] >= TOUCH + 0.004).length || 1), d = [m[0] - f.at[0], m[1] - f.at[1]], l = hypot(...d); if (l > 0.01) this.paths.finds([d[0] / l, d[1] / l], f.at, 0.12 * this.reach); }
  }

  ground() { return 0; }

  /** Still up, or not? */
  judge(dt, want) {
    const { model, feet } = this, high = model.com[2] - this.ground();
    // whoever has only just got its feet under itself comes up out of a deep crouch
    const lying = this.up < 0.35 || high < (this.time - (this.rose ?? -9) < 1 ? 0.28 : 0.45) * this.h0;
    this.tilted = lying ? (this.tilted ?? 0) + dt : 0;
    if (this.mode === 'rise') return;
    if (this.tilted > 0.12 && this.mode !== 'fall' && this.mode !== 'down') { this.mode = 'fall'; this.since = this.time; this.gait = null; fell(this); }
    if (this.mode === 'fall' && this.time - this.since > 0.5 && length(model.vel) < 0.15) this.mode = 'down';
    if (this.mode === 'down' && this.up > 0.8 && high > 0.6 * this.h0 && [...feet.values()].every((f) => f.touch)) { this.mode = 'stand'; this.hold = null; }
    if (this.mode === 'down' && want.up) startRise(this);
  }

  // ---- where to put the weight and the feet ----------------------------------------------------

  /** Corners of the soles that carry, as a convex outline [[x, y] …] against the clock. */
  outline(legs, shrink = 0, whole = false) {
    // who stands on the toes has no heel to press on: only corners that touch count
    const all = legs.flatMap((l) => this.feet.get(l.name).corners), down = whole ? all : legs.flatMap((l) => { const f = this.feet.get(l.name); return f.corners.filter((_, i) => bears(f, i)); }), pts = (down.length ? down : all).map((c) => [c[0], c[1]]);
    const hull = hull2(pts);
    if (!shrink || hull.length < 3) return hull;
    const m = middle(hull);
    return hull.map((p) => { const d = [p[0] - m[0], p[1] - m[1]], l = hypot(...d) || 1, k = max(0, 1 - shrink / l); return [m[0] + d[0] * k, m[1] + d[1] * k]; });
  }

  plan(dt, want) {
    const { model, legs, feet, capture, w } = this;
    const go = want.go ?? null;
    let v = go ? [...(go.v ?? [0, 0])] : [0, 0], turn = go?.w ?? 0;
    this.home ??= { yaw: meanYaw(legs.map((l) => feet.get(l.name).yaw), this.yaw), at: null };
    if (!go && want.yaw !== undefined) { const e = wrap(want.yaw - this.home.yaw); if (abs(e) > (this.gait ? 0.06 : 0.12)) turn = clamp(3 * e, -1.6, 1.6); }              // what is left of it is not worth a step
    if (!go && want.at) {
      const c = this.support(legs), e = rot2([want.at[0] - c[0], want.at[1] - c[1]], -this.home.yaw), d = hypot(...e);
      if (d > (this.gait ? 0.015 : 0.05)) v = mul2(e, min(1.6, this.top() / d));
    }
    const most = this.top(), aside = this.aside();
    if (!aside) v[1] = 0;
    const speed = most * hypot(v[0] / most, aside ? v[1] / aside : 0), asks = speed > 0.02 || abs(turn) > 0.05;
    if (speed > most) v = mul2(v, most / speed);
    // A wall, a post, the other one: whoever goes on walking against it pushes himself over. It marks time there and says so.
    const asked = hypot(...v), made = asked > 0.08 ? (model.vel[0] * cos(this.yaw) + model.vel[1] * sin(this.yaw)) * (v[0] / asked) + (model.vel[1] * cos(this.yaw) - model.vel[0] * sin(this.yaw)) * (v[1] / asked) : asked;
    this.pace = asked > 0.08 ? (this.pace ?? asked) + (1 - exp(-dt / (this.crawls || this.stool ? 1.5 : 0.35))) * (made - (this.pace ?? asked)) : undefined;
    if (this.gait?.taken > 3 && this.pace !== undefined && this.pace < 0.3 * asked && !this.held) { this.held = this.time; this.say('something is in the way'); }
    if (this.held && (asked <= 0.08 || this.time - this.held > 1.2)) { this.held = 0; this.pace = undefined; if (this.gait) this.gait.taken = 0; }
    if (this.held) v = mul2(v, -0.15);
    if (this.crawls || this.stool) turn = clamp(turn, -0.6 / this.cycle(), 0.6 / this.cycle());                 // no leg is dragged round further than it reaches
    // Nobody is at full speed from one step to the next: what the next footholds have to answer for grows no faster than they can be placed
    if (!this.held && this.canStep()) {
      const p = this.pacing ??= { v: [0, 0], w: 0 }, d = [v[0] - p.v[0], v[1] - p.v[1]], l = hypot(...d), step = (0.5 * most / this.beat()) * dt * (hypot(...v) < hypot(...p.v) ? 2 : 1), k = l > step ? step / l : 1;
      if (this.gait || asks) { v = [p.v[0] + k * d[0], p.v[1] + k * d[1]]; turn = p.w + clamp(turn - p.w, (-1.2 / this.beat()) * dt, (1.2 / this.beat()) * dt); } else { v = [0, 0]; turn = 0; }
      p.v = v; p.w = turn;
    }
    // Its balance is short: it goes nowhere until that is put right, whoever asks for it, and sets off again from standing
    if (this.saves && this.pacing) { v = [0, 0]; turn = 0; this.pacing.v = v; this.pacing.w = 0; }
    const into = this.lunge(want, asks);
    if (into) { v = into; turn = 0; }
    v = this.before(v, want.them, dt);
    if (this.wall?.tight && hypot(...v) < 0.02 && abs(turn) < 0.3) turn = 0;
    this.v = v; this.turn = turn;
    // Decide on the pace that will actually fit. A request clipped to zero is not a
    // reason to lift a foot. Recovery steps are still available below.
    const moving = this.wall ? hypot(...v) > 0.02 || abs(turn) > 0.05 : asks || !!into || hypot(...v) > 0.02;
    const on = legs.filter((l) => !feet.get(l.name).swing);
    const hull = this.outline(on);
    this.margin = inside(hull, capture);
    const sent = !moving && !this.gait ? Object.keys(want.feet ?? {}).find((n) => this.lifts(n)) : null;
    if (this.kick || sent) { this.kickOn(dt, sent); return; }
    if (!this.gait) {
      this.stance = legs;
      const wide = legs.length > 1 || !legs[0].stump;
      if (this.canStep() && (moving || (this.margin < this.stepAt() && wide))) this.startGait(moving && this.margin > this.stepAt());
      else { this.standStill(dt, want, hull); return; }
    }
    if (this.crawls && this.mode !== 'catch') this.crawl(dt, hull);
    else if (this.stool && this.mode !== 'catch' && (this.gait.phase === 'swing' ? this.gait.stool : this.margin > -0.02 * this.reach)) this.round(dt);
    else if (this.strides) this.stride(dt, hull);
    else this.walk(dt, hull);
  }

  /**
   * Where the other one's body begins (them: { at, yaw, round }, as he is seen): no foot can stand there, and a shin that is sent there carries the whole body over it. The steps keep before it
   * (steps.js), and nobody walks towards it faster than the floor that is left bears the next step.
   */
  before(v, them, dt) {
    this.wall = null;
    if (!them || !this.strides) { this.saw = null; return v; }
    // He is seen a little beside the truth, now here, now there: what counts is the nearer one of where he seems to be and of where he was seen on the average of the last second
    const { feet, legs, home: { yaw } } = this, me = this.support(legs), saw = this.saw ??= { at: [...them.at], yaw: them.yaw }, k = 1 - exp(-dt / (hypot(them.at[0] - saw.at[0], them.at[1] - saw.at[1]) > 0.28 * this.reach ? 0.3 : 1.2));
    for (const a of [0, 1]) saw.at[a] += k * (them.at[a] - saw.at[a]); saw.yaw += k * wrap(them.yaw - saw.yaw);
    const [at, d, far] = [them, saw].map((o) => { const p = nearest(them.round.map((c) => { const q = rot2(c, o.yaw); return [q[0] + o.at[0], q[1] + o.at[1]]; }), me), e = [p[0] - me[0], p[1] - me[1]]; return [p, e, hypot(...e)]; }).sort((a, b) => a[2] - b[2])[0];
    if (far < 1e-4 || far > 3 * this.reach) return v;
    const n = [d[0] / far, d[1] / far], to = rot2(n, -yaw);
    this.wall = { n, d: n[0] * at[0] + n[1] * at[1] - 0.06 * this.reach };
    // what a foot has met there it believes more than its eyes, until they say that he is clearly gone from there
    for (const q of this.paths?.near() ?? []) if (q.n[0] * n[0] + q.n[1] * n[1] > 0.7) { const met = q.d + this.paths.tip(n); if (this.wall.d - met > 0.3 * this.reach) q.t = -9; else { q.t = max(q.t, this.time - 1); this.wall.d = min(this.wall.d, met); } }
    // the foot that stands foremost, its tip, and what is left of the floor before it
    const room = this.wall.d - max(...legs.flatMap((l) => feet.get(l.name).corners.map((c) => n[0] * c[0] + n[1] * c[1]))), goes = v[0] * to[0] + v[1] * to[1], may = max(0, room - 0.08 * this.reach) / (1.5 * this.beat());
    this.wall.tight = room < 0.14 * this.reach;
    if (this.wall.tight && goes >= 0 && abs(v[0] * to[1] - v[1] * to[0]) < 0.08) return [0, 0];
    return goes > may ? [v[0] - (goes - may) * to[0], v[1] - (goes - may) * to[1]] : v;
  }

  /** Three legs: with one up the other two are a line, and it falls towards the third. */
  get stool() { return this.legs.length === 3 && this.groups.length === 3 && this.thin && !this.legs.some((l) => l.stump || l.wheel); }

  /**
   * Three legs, one at a time. With all three down the weight goes close to the line through the two that stay, a little to the side of the third; then that one
   * goes up, the body falls slowly towards where it was, and it is down again before that has become much. Meanwhile the weight moves along the line, to be near the next one.
   */
  round(dt) {
    const g = this.gait, { groups, legs, feet, capture, w, reach, model: { com, vel } } = this, swing = groups[g.k % 3], [c] = swing, stay = legs.filter((l) => l !== c), next = groups[(g.k + 1) % 3][0], keep = stay.find((l) => l !== next);
    this.mode = 'walk'; g.t += dt;
    this.home.yaw = wrap(this.yaw + clamp(wrap(this.home.yaw + this.turn * dt - this.yaw), -0.25, 0.25));
    const yaw = this.home.yaw, go = rot2(this.v, yaw), a = feet.get(next.name).at, b = feet.get(keep.name).at, L = hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], f = feet.get(c.name);
    let n = [-d[1], d[0]]; if ((com[0] + rot2(c.spot, yaw)[0] - a[0]) * n[0] + (com[1] + rot2(c.spot, yaw)[1] - a[1]) * n[1] < 0) n = [-n[0], -n[1]];
    const deep = (p) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1], along = (p) => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1], at = (u, s) => [a[0] + u * d[0] + s * n[0], a[1] + u * d[1] + s * n[1]];
    const near = 0.12 * reach / exp(w * this.beat()), end = 0.68 * L;
    if (g.phase !== 'swing') {
      g.phase = 'shift';                                                          // the third pushes the weight over until it goes up
      const goal = at(clamp(along(capture), 0.42 * L, 0.75 * L), near), e = [capture[0] - goal[0], capture[1] - goal[1]];
      this.press(this.outline(legs), [capture[0] + 3 * e[0], capture[1] + 3 * e[1]]);
      if ((deep(capture) < 1.8 * near && g.t > 0.03) || g.t > 0.6) { this.lift(swing); g.stool = true; }
      return;
    }
    const left = max(g.T - g.t, 0), grow = exp(w * max(left, 0.04)), u = along(capture);
    this.press([[a[0], a[1]], [b[0], b[1]]], at((end - u * grow) / (1 - grow), 0));
    if (left > 0.03) {
      const on = 0.5 * this.cycle(), o = rot2(c.spot, yaw + this.turn * (left + on)), k = 0.5 / w;
      f.swing.to = this.within(c, [com[0] + vel[0] * left + go[0] * on + k * (vel[0] - go[0]) + o[0], com[1] + vel[1] * left + go[1] * on + k * (vel[1] - go[1]) + o[1]], stay, yaw + this.turn * left, left);
    }
    if ((f.low < REST && g.t > 0.6 * g.T) || g.t > g.T + 0.12) { this.land(swing); if (this.gait) this.gait.stool = false; }
  }

  /** May this foot be sent to a place? Only when the others carry the body without it: on two legs, or three, the rest is a point or a line. */
  lifts(name) {
    const leg = this.legs.find((l) => l.name === name);
    return !!leg && this.crawls && !leg.stump && !leg.wheel && inside(this.outline(this.legs.filter((l) => l !== leg)), this.support(this.legs)) > -0.25 * this.reach;
  }

  /** A foot that was sent somewhere: first the weight over the others, then it goes where it is told. When nobody sends it any more it comes back to its spot. */
  kickOn(dt, sent) {
    const { legs, feet, capture } = this, k = this.kick ??= { leg: legs.find((l) => l.name === sent), phase: 'shift', t: 0 }, { leg } = k, f = feet.get(leg.name), rest = legs.filter((l) => l !== leg);
    this.mode = 'stand';
    k.t += dt;
    const area = this.outline(rest), m = middle(area), room0 = inside(area, m), room = inside(area, capture), safe = area.map((p) => [m[0] + 0.4 * (p[0] - m[0]), m[1] + 0.4 * (p[1] - m[1])]), goal = nearest(safe, capture), e = [capture[0] - goal[0], capture[1] - goal[1]];
    this.press(f.swing ? area : this.outline(legs), [goal[0] + 1.9 * e[0], goal[1] + 1.9 * e[1]]);
    const done = () => { f.swing = null; this.kick = null; this.aim = null; this.sum = null; };
    if (k.phase === 'shift') {
      if (sent !== leg.name) done(); else if (room > min(0.3 * room0, 0.02)) { k.phase = 'off'; k.t = 0; } else if (k.t > 1.5) { this.say(`${leg.name} stays on the floor: its weight does not get over the other legs`); k.t = 0; }
    } else if (k.phase === 'off') {
      if (k.t > 0.04) { k.phase = 'away'; k.t = 0; f.swing = { from: [...f.at], to: [f.at[0], f.at[1]], yaw0: f.yaw, high: 0, led: true }; }
    } else if (k.phase === 'away') {
      if (sent === leg.name && room > -0.02) return;
      const c = this.support(rest), mid = [0, 1].map((a) => rest.reduce((x, l) => x + l.spot[a], 0) / rest.length), o = rot2([leg.spot[0] - mid[0], leg.spot[1] - mid[1]], this.home.yaw), to = [c[0] + o[0], c[1] + o[1]];
      k.phase = 'back'; k.t = 0;
      f.swing = { from: [...f.at], to, yaw0: f.yaw, high: 0.02, own: { t: 0, T: clamp(hypot(to[0] - f.at[0], to[1] - f.at[1], f.at[2]) / (1.2 * sqrt(this.reach)), 0.25, 1.2) } };
    } else {
      const { own } = f.swing;
      own.t += dt;
      if ((f.low < REST && own.t > 0.6 * own.T) || own.t > own.T + 0.4) done();
    }
  }

  /** Four legs and more: first the weight over the legs that stay, then the step. Slow, but it never falls into its next step as two legs have to. */
  crawl(dt, hull) {
    const g = this.gait, { groups, legs, feet, capture, model: { com } } = this, swing = groups[g.k % groups.length], stay = legs.filter((l) => !swing.includes(l));
    this.mode = 'walk';
    g.t += dt;
    this.head(dt, 0.25);
    const yaw = this.home.yaw, go = rot2(this.v, yaw), P = this.path ??= [...capture], far = 0.22 * this.reach;
    P[0] += go[0] * dt; P[1] += go[1] * dt;
    const d = [P[0] - com[0], P[1] - com[1]], l = hypot(...d);
    if (l > far) { P[0] = com[0] + (d[0] * far) / l; P[1] = com[1] + (d[1] * far) / l; }
    const area = this.outline(stay), m = middle(area), room0 = inside(area, m), safe = area.map((p) => [m[0] + 0.5 * (p[0] - m[0]), m[1] + 0.5 * (p[1] - m[1])]), goal = nearest(safe, P), e = [capture[0] - goal[0], capture[1] - goal[1]];
    this.press(g.phase === 'swing' ? hull : this.outline(legs), [goal[0] + 1.9 * e[0], goal[1] + 1.9 * e[1]]);
    if (g.phase === 'shift') {
      const room = inside(area, capture);
      if (room > min(0.3 * room0, 0.02) || (hypot(...e) < 0.015 && room > 0.004) || g.t > 0.8) { g.phase = 'both'; g.t = g.off = 0; }
      return;
    }
    if (g.phase === 'both') { if (g.t > 0.04) this.lift(swing); return; }
    const left = max(g.T - g.t, 0), on = left + 0.5 * (this.cycle() - g.T), turn = this.turn * on;
    for (const leg of swing) { const o = rot2(leg.spot, yaw + turn); feet.get(leg.name).swing.to = this.within(leg, [P[0] + go[0] * on + o[0], P[1] + go[1] * on + o[1]], stay, yaw + turn, 0); }
    if (swing.every((leg) => feet.get(leg.name).low < REST && g.t > 0.6 * g.T) || g.t > g.T + 0.15) { this.land(swing); if (this.gait) this.gait.phase = 'shift'; }
  }

  /**
   * A blow whose mark lies further away than the arm: the body goes with it. The front foot steps out as the fist leaves, the weight falls in behind it off the back
   * foot, and both arrive together; the back foot follows. Returns the pace of that step in the own heading, or null.
   */
  lunge(want, moves) {
    const { model, legs, feet, hands, gait } = this;
    if (gait?.into) { if (gait.taken === 0) return gait.into; gait.into = null; return null; }
    if (gait || moves || legs.length !== 2 || !this.canStep() || this.mode !== 'stand' || this.time < (this.rested ?? 0)) return null;
    const trunk = model.links[0].body, yaw = this.home.yaw;
    let best = null;
    for (const h of hands) {
      const g = want.hands?.[h.name];
      if (!g?.goal) continue;
      const d = sub(g.goal, trunk.toWorld(h.shoulder)), flat = hypot(d[0], d[1]), far = flat - sqrt(max((0.88 * h.reach) ** 2 - d[2] * d[2], (0.3 * h.reach) ** 2)), way = rot2([d[0] / (flat || 1), d[1] / (flat || 1)], -yaw);
      if (far > 0.03 * this.reach && way[0] > 0.6 && (!best || far > best.far)) best = { far, way, side: Math.sign(h.shoulder[1]) };
    }
    if (!best || best.far > 1.2 * this.reach) return null;                                          // out of reach with a step as well: that is a walk
    const at = (l) => { const f = feet.get(l.name).at, r = rot2(f, -yaw); return r[0] * best.way[0] + r[1] * best.way[1]; }, a = at(legs[0]), b = at(legs[1]);
    const lead = abs(a - b) > 0.04 * this.reach ? (a > b ? legs[0] : legs[1]) : legs.find((l) => l.spot[1] * best.side < 0) ?? legs[0], T = max(0.17, 0.62 * this.beat()), v = min(best.far, 0.4 * this.reach) / T;
    const into = [best.way[0] * v, best.way[1] * v], k = this.groups.findIndex((g) => g.includes(lead)), was = this.v;
    // not while the weight is on its way to the very foot that should go: what is wrong when it leaves the floor has grown by exp(w T) when it comes down
    this.v = into; const p = this.support(legs.filter((l) => l !== lead)), over = rot2(this.lead(k, T), yaw); this.v = was;
    if (hypot(this.capture[0] - p[0] - over[0], this.capture[1] - p[1] - over[1]) * exp(this.w * T * this.inAir()) > 0.35 * this.reach) return null;
    this.mode = 'catch';
    this.gait = { k, phase: 'shift', t: 0, T, taken: 0, into };
    this.path = null; this.sum = [0, 0]; this.aim = null; this.rested = this.time + 0.7;
    return into;
  }

  insideSoles() { return inside(this.outline(this.legs), this.capture); }

  canStep() { return this.legs.length > 1 && !this.legs.every((l) => l.wheel); }
  /** How far inside its soles the capture point may come before it takes a step. */
  stepAt() { return 0; }
  /** m/s it dares to walk. */
  top() { return this.legs.every((l) => l.wheel) ? 0.7 * min(...this.legs.map(({ wheel: { link: { def } } }) => ((def.topRpm || 600) * 2 * PI * (def.radius || 0.05)) / 60)) : this.crawls ? (0.75 * this.reach * min(1, (this.beat() - 0.05) / max(0.01, (this.swift ?? 0) - 0.05))) / this.cycle() : this.stool ? 0.45 * this.reach / this.cycle() : (this.legs.length === 2 ? this.paces?.stride ?? 0.62 * this.reach : 0.62 * this.reach) / (this.beat() * max(1, this.groups.length - 1)); }
  // The crawl rate already prices in a full transfer of weight between lifts.
  cruise() { return (this.crawls ? 1 : 0.6) * this.top(); }
  /** m/s it dares to go to the side. */
  aside() {
    if (this.legs.length === 2 && this.paces) return this.paces.aside / this.beat();
    const pace = this.top() / 1.6;
    if (!this.crawls) return pace;
    // Each foot lands half a stride ahead and leaves half a stride behind.
    // Both sides must fit the tighter hip stop. Keep a quarter for shifting
    // weight over the planted legs, as for a step on two legs.
    const half = min(...this.legs.map((l) => min(...(l.sides ??= sidesOf(this.model, l)))));
    return min(pace, 0.75 * 2 * half / this.cycle());
  }
  /** s until every leg of a crawl has stepped once. */
  cycle() { const n = this.groups.length; return n * (this.beat() + (n > 2 ? 0.2 : 0.06)); }
  /** s for the next step: quick when it catches a fall, for the fall grows two and a half times in every beat. */
  pick() { return this.mode === 'catch' && (this.gait?.taken ?? 0) < 3 ? max(this.thin ? 0.12 : 0.17, (this.thin ? 0.85 : 0.62) * this.beat()) : this.beat(); }
  /** m: how high a foot is lifted. */
  liftBy() { return clamp(0.13 * this.reach, 0.018, 0.09); }
  /** Which part of the time of a step the foot is in the air: its path (drive()) comes down to REST before its end. Whoever takes the whole time for it puts every foot too far out, for the weight has not come that far yet. The curve is the first guess, its own steps teach it the rest (land()). */
  inAir() { return this.airs ??= 0.94 * (0.5 + sqrt(0.25 - Math.cbrt(REST / (64 * this.liftBy())))); }
  /** s for one step. */
  beat() { return this.thin ? clamp(1 / this.w0, 0.13, 0.4) : clamp(max(1.55 / this.w0, this.swift ?? 0), 0.22, 0.6); }
  support(legs) { const s = legs.map((l) => this.feet.get(l.name).at); return [s.reduce((a, p) => a + p[0], 0) / s.length, s.reduce((a, p) => a + p[1], 0) / s.length]; }

  standStill(dt, want, hull) {
    const { capture, w, legs } = this;
    if (this.mode !== 'fall') this.mode = legs.some((l) => l.stump) && legs.length < 3 ? 'kneel' : 'stand';
    const c = this.support(legs), m = legs.length > 1 && !legs.some((l) => l.stump) ? c : middle(this.outline(legs));
    const over = this.strides ? this.over : [0, 0], lean = rot2([(want.hips?.forward ?? 0) + over[0], (want.hips?.left ?? 0) + over[1]], this.home.yaw);
    // who throws his arms needs room under his weight to both sides: a third of the sole stays free
    const { sole } = this.footing(), half = min(max(...sole.map((p) => p[0] * cos(this.home.yaw) + p[1] * sin(this.home.yaw)), 0.01), max(...sole.map((p) => p[1] * cos(this.home.yaw) - p[0] * sin(this.home.yaw)), 0.01));
    const goal = nearest(this.outline(legs, max(0.012, 0.35 * half)), [m[0] + lean[0], m[1] + lean[1]]);
    this.aim ??= [...capture];
    const k = 1 - exp(-dt / 0.12);
    this.aim = [this.aim[0] + k * (goal[0] - this.aim[0]), this.aim[1] + k * (goal[1] - this.aim[1])];
    const e = [capture[0] - this.aim[0], capture[1] - this.aim[1]];
    this.sum ??= [0, 0];
    if (hypot(...e) < 0.03) this.sum = [clamp(this.sum[0] + 0.6 * dt * e[0], -0.02, 0.02), clamp(this.sum[1] + 0.6 * dt * e[1], -0.02, 0.02)];
    this.press(hull, [this.aim[0] + 1.9 * e[0] + 3 * this.sum[0] + this.load[0], this.aim[1] + 1.9 * e[1] + 3 * this.sum[1] + this.load[1]]);
  }

  /** Where the floor should push, kept on the soles. What is beyond their edge is left to swinging trunk and arms, within reason. */
  press(hull, p) {
    const at = nearest(hull, p), over = [p[0] - at[0], p[1] - at[1]], d = hypot(...over), most = (this.thin ? 0 : 0.12) * this.h0 * (1 - this.wound(over, d)), more = min(d, most) / (d || 1);
    this.cop = at;
    const push = [at[0] + over[0] * more, at[1] + over[1] * more], { com } = this.model, w2 = this.w * this.w;
    this.sway = [w2 * (com[0] - push[0]), w2 * (com[1] - push[1])];
    this.strain = d;
    // what a gyro should hold: the moment that the floor can't give, and a little before that
    if (this.gyros.length) {
      const m = middle(hull), half = [m[0] + 0.55 * (p[0] - m[0]), m[1] + 0.55 * (p[1] - m[1])], in2 = nearest(hull.map((c) => [m[0] + 0.55 * (c[0] - m[0]), m[1] + 0.55 * (c[1] - m[1])]), p), g = this.model.mass * GRAVITY;
      void half;
      this.moment = [g * (p[1] - in2[1]), -g * (p[0] - in2[0]), 0];
    }
  }

  /**
   * What the floor can't give the trunk gives by swinging over, and only once: it can't go on turning. 0: it hangs as it should, 1: it is over as far as it may that way, and what is
   * still missing has to come from a step. Without this it was asked again and again until the trunk lay on its side, with the weight right over the feet.
   */
  wound(way, d) {
    if (!this.strides || !this.tipped || d < 1e-6) return 0;
    const [x, y] = this.tipped, [p, q] = this.tipping;
    return clamp((((x + 0.15 * p) * way[0] + (y + 0.15 * q) * way[1]) / d) / TIP, 0, 1);
  }

  /** A gyro pushes the trunk only while it is being tilted: torque = momentum x rate of tilting. At the end of its way it is spent and has to come back slowly. */
  tilt(dt) {
    const { model, whole } = this;
    for (const g of this.gyros) {
      const j = g.i - 1, a = model.links[model.links[g.i].parent].body.dirToWorld(model.links[g.i].axis), H = mul(g.spin.worldAxis, g.spin.own * g.spin.w), d = cross(H, a), k = dot(d, d);
      let rate = k > 0.02 ? dot(this.moment ?? [0, 0, 0], d) / k : 0;
      g.busy = abs(rate) > 0.15;
      rate = g.busy ? clamp(rate, -14, 14) : -0.5 * model.q[j];
      whole.joint(j, clamp(70 * (rate - model.w[j]), -900, 900), 0.25);
      g.momentum = sqrt(dot(H, H));
    }
    void dt;
  }

  // ---- walking: every step catches the fall of the one before

  startGait(moving) {
    const { groups, legs, capture } = this;
    this.mode = moving ? 'walk' : 'catch';
    this.path = null;
    this.sum = [0, 0]; this.aim = null;
    let k = 0;
    if (groups.length > 1) {
      // begin with the leg that is easier to lift: the one the weight is moving away from, or the inner one of a turn
      let best = Infinity;
      groups.forEach((g, i) => {
        const stay = legs.filter((l) => !g.includes(l)), hull = this.outline(stay);
        // walking off: the one that the weight is already leaving. Catching a fall: the one whose next foothold comes nearest to where it is needed
        const cost = moving ? -inside(hull, capture) + 0.004 * (this.v[1] * g[0].spot[1] > 0 || this.turn * g[0].spot[1] > 0 ? -1 : 1) : this.costOf(i);
        if (cost < best) { best = cost; k = i; }
      });
    }
    this.gait = { k, phase: 'shift', t: 0, T: this.pick(), taken: 0 };
  }

  /** With whole soles, for a foot that has just come down touches with one edge first and would look too small to stand on. What it costs to lift group k now, m: how far its foothold would fall short, and how far the weight lies outside the feet that stay, for that grows until it is down again. */
  costOf(k) { const { groups, legs, capture } = this; return this.shortBy(k) + max(0, -inside(this.outline(legs.filter((l) => !groups[k].includes(l)), 0, true), capture)); }

  /** The group to lift next: the one that costs least. turn: whose turn it is; the same foot steps twice only where that is clearly better. */
  nextFoot(turn = null) {
    let k = 0, best = Infinity;
    this.groups.forEach((g, i) => { const c = this.costOf(i) - (turn !== null && i === turn % this.groups.length ? 0.08 * this.reach : 0); if (c < best) { best = c; k = i; } });
    return k;
  }

  /** m: how far the next foothold of group k would miss the place where it can stop the fall. */
  shortBy(k) {
    const { groups, legs, capture, w } = this, T = this.pick(), swing = groups[k], stay = legs.filter((l) => !swing.includes(l)), yaw = this.home.yaw;
    const p = this.support(stay), c = nearest(this.outline(stay, 0, true), [capture[0] + 0.7 * (capture[0] - p[0]), capture[1] + 0.7 * (capture[1] - p[1])]), grow = exp(w * T * this.inAir()), b = rot2(this.lead(k + 1, T), yaw);
    const end = [c[0] + (capture[0] - c[0]) * grow - b[0], c[1] + (capture[1] - c[1]) * grow - b[1]], after = legs.filter((l) => !groups[(k + 1) % groups.length].includes(l)), there = [0, 1].map((a) => after.reduce((x, l) => x + l.spot[a], 0) / after.length);
    return max(...swing.map((l) => { const o = rot2([l.spot[0] - there[0], l.spot[1] - there[1]], yaw), to = [end[0] + o[0], end[1] + o[1]], cut = this.within(l, to, stay, yaw, T); return hypot(cut[0] - to[0], cut[1] - to[1]); }));
  }

  /** Offsets the capture point has from the middle of each stance when its step begins, in a walk that goes on like this for ever. */
  lead(k, T, v = this.v, turn = this.turn) {
    const { groups, legs } = this, n = groups.length, r = exp(-this.w0 * T * this.inAir()), mids = groups.map((g) => { const s = legs.filter((l) => !g.includes(l)); return [0, 1].map((a) => s.reduce((x, l) => x + l.spot[a], 0) / s.length); });
    let b = [0, 0];
    for (let j = k + 9 * n - 1; j >= k; j--) {
      const from = mids[j % n], to = mids[(j + 1) % n], d = [to[0] - from[0] + v[0] * T, to[1] - from[1] + v[1] * T];
      const a = rot2(b, turn * T);
      b = [r * (d[0] + a[0]), r * (d[1] + a[1])];
    }
    return b;                                                    // in the heading of that step
  }

  /** Two legs with soles. */
  get strides() { return this.legs.length === 2 && this.groups.length === 2 && !this.thin && !this.legs.some((l) => l.wheel || l.stump); }
  /**
   * m, in its heading: where over a foot its weight belongs. Over the middle of the sole, not under the hip, for a heel gives half as much hold as toes do. And with somebody before it a little nearer to
   * him: what a blow gives back always comes from there, whoever strikes it.
   */
  get over() {
    const S = this.paths ??= new Steps(this); S.body();
    const n = this.wall ? rot2(this.wall.n, -this.home.yaw) : [0, 0], much = 0.03 * this.reach;
    return [S.mid + much * n[0], much * n[1]];
  }

  /** A step had to be put somewhere else or sooner than the walk wanted it, a moment ago. */
  get saves() { return this.time - (this.hurried ?? -9) < 0.2; }

  /** Two legs with soles walk: where each foot comes down and when is thought through before it is lifted and while it is in the air (steps.js). */
  stride(dt, hull) {
    const g = this.gait, { groups, legs, feet, capture, w } = this, S = this.paths ??= new Steps(this), T0 = this.beat();
    g.t += dt;
    this.head(dt, 0.35);
    S.read();
    if (g.phase === 'shift' && this.margin < 0 && g.t > 0.01) Object.assign(g, { phase: 'both', t: 0, off: undefined, both: 0.025, taken: 0 });      // the weight has left the soles before the first foot is up
    if (g.phase === 'shift') {
      const stay = legs.filter((l) => !groups[g.k].includes(l)), p = this.support(stay), b = rot2(add(this.lead(g.k, T0), S.over), this.home.yaw), goal = [p[0] + b[0], p[1] + b[1]], e = [capture[0] - goal[0], capture[1] - goal[1]];
      this.press(this.outline(legs), [capture[0] + 2.2 * e[0] + this.load[0], capture[1] + 2.2 * e[1] + this.load[1]]);
      if (hypot(...e) < 0.012 * this.reach / 0.3 + 0.004 || inside(this.outline(stay), capture) > 0.004 || g.t > 0.5) this.lift(groups[g.k]);
      return;
    }
    if (g.phase === 'both') {
      const both = this.outline(legs);
      if (g.off === undefined) {
        const n = S.next(g.k, both);
        if (n.hurry) this.hurried = this.time;
        g.k = n.k; g.next = n.T; g.hurry = n.hurry;
        if (!n.wait || g.t > 0.35 * T0) { g.off = g.t; g.both = n.hurry ? 0.025 : 0.04; }
      }
      const o = 1 - g.k, p = S.p[o], { b } = (g.hurry ? S.free : S.gone)[o], e = [S.x[0] - p[0] - b[0], S.x[1] - p[1] - b[1]];
      this.press(both, S.back([p[0] + S.over[0] + 1.8 * e[0] + S.load[0], p[1] + S.over[1] + 1.8 * e[1] + S.load[1]]));
      if (g.off !== undefined && g.t - g.off >= g.both) { const { next } = g; this.lift(groups[g.k]); g.T = next; }
      return;
    }
    const swing = groups[g.k], f = feet.get(swing[0].name), air = this.inAir();
    let left = max(g.T * air - g.t, 0);
    if (left > 0.035) {
      const soon = max(0.035, 0.5 * T0 * air - g.t), r = S.fly(g.k, soon, max(soon, T0 * air - g.t), left, hull);
      f.swing.to = r.to; this.short = r.miss; g.hurry = r.hurry;
      if (r.hurry) this.hurried = this.time;
      if (r.t !== left) { left = r.t; g.T = (g.t + left) / air; }
    }
    // where the weight should be now if it is to be where the next step begins when this one ends
    const at = S.p[1 - g.k], { way, b } = (g.hurry ? S.free : S.gone)[g.k], grow = exp(w * left), p = [0, 1].map((a) => at[a] + S.over[a]), ref = p.map((x, a) => x + (at[a] + way[a] + b[a] - x) / grow);
    this.press(hull, S.back([p[0] + 1.7 * (S.x[0] - ref[0]) + S.load[0], p[1] + 1.7 * (S.x[1] - ref[1]) + S.load[1]]));
    if (f.swing.way && S.meets(f.swing.way.p, f.at, f.vel, dt)) f.swing.way = { ...f.swing.way, p: [f.at[0], f.at[1]], v: [f.vel[0], f.vel[1]], a: [0, 0] };          // from where it is, not from where it should be
    this.swingOn(f.swing, left, dt);
    if ((f.low < REST && g.t > 0.6 * g.T) || g.t > g.T + 0.12) this.land(swing);
  }

  /** The way of a foot through the air, thought anew in every moment from where it should be now and how fast: place and time of its landing may change under way without a jerk. */
  swingOn(s, left, dt) {
    const g = this.gait, r = s.way ??= { p: [s.from[0], s.from[1]], v: [0, 0], a: [0, 0], s: 0, rate: 0 }, t = max(left, 0.04);
    for (const i of [0, 1]) {
      const j = (60 * (s.to[i] - r.p[i]) - 36 * r.v[i] * t - 9 * r.a[i] * t * t) / (t * t * t);
      r.p[i] += r.v[i] * dt + 0.5 * r.a[i] * dt * dt; r.v[i] += r.a[i] * dt + 0.5 * j * dt * dt; r.a[i] += j * dt;
    }
    r.rate = (1 - r.s) / max(0.94 * g.T - g.t, dt); r.s = min(1, r.s + r.rate * dt);
  }

  walk(dt, hull) {
    const g = this.gait, { groups, legs, feet, capture, w } = this, swing = groups[g.k % groups.length], stay = legs.filter((l) => !swing.includes(l));
    g.t += dt;
    this.head(dt, 0.35);
    const T = g.T, yaw = this.home.yaw;
    // the weight has left the soles before the first foot is up: no time to bring it over the other one first
    if (g.phase === 'shift' && this.margin < 0 && g.t > 0.01) { g.k = this.nextFoot(); this.mode = 'catch'; g.taken = 0; this.lift(groups[g.k % groups.length]); return; }
    if (g.phase === 'shift') {
      const p = this.support(stay), b = rot2(this.lead(g.k, T), yaw), goal = [p[0] + b[0], p[1] + b[1]], e = [capture[0] - goal[0], capture[1] - goal[1]];
      this.press(this.outline(legs), [capture[0] + 2.2 * e[0], capture[1] + 2.2 * e[1]]);
      const room = inside(this.outline(stay), capture);
      if (hypot(...e) < 0.012 * this.reach / 0.3 + 0.004 || room > 0.004 || g.t > (this.mode === 'catch' ? 0.015 : 0.5)) this.lift(swing);
      return;
    }
    if (g.phase === 'both') {
      const p = this.support(stay), b = rot2(this.lead(g.k, T), yaw), e = [capture[0] - p[0] - b[0], capture[1] - p[1] - b[1]];
      this.press(this.outline(legs), [p[0] + 1.8 * e[0], p[1] + 1.8 * e[1]]);
      // An error to the side grows by exp(w T) in every step, and only with both feet down can it be put right: the next foot gives up its load when the weight is where its step begins, or after a third of a beat
      if (g.off === undefined && !(legs.length === 2 && this.mode !== 'catch' && abs(e[1] * cos(yaw) - e[0] * sin(yaw)) * exp(w * T * this.inAir()) > 0.25 * this.reach && g.t < 0.35 * T)) { if (legs.length === 2) g.k = this.nextFoot(g.k); g.off = g.t; }
      if (g.t - g.off > g.both) this.lift(groups[g.k % groups.length]);
      return;
    }
    // one group is in the air
    const p = this.support(stay), left = max(T * this.inAir() - g.t, 0), next = this.lead(g.k + 1, T), turnT = this.turn * left, bn = rot2(next, yaw + turnT);
    const grow = exp(w * left);
    const mids = (ls) => [0, 1].map((a) => ls.reduce((x, l) => x + l.spot[a], 0) / ls.length);
    const after = legs.filter((l) => !groups[(g.k + 1) % groups.length].includes(l));                  // what it stands on in the step after this one
    const here = mids(stay), there = mids(after), way = rot2([there[0] - here[0] + this.v[0] * T, there[1] - here[1] + this.v[1] * T], yaw);
    const plan = [p[0] + way[0] + bn[0], p[1] + way[1] + bn[1]];
    const ref = [p[0] + (plan[0] - p[0]) / grow, p[1] + (plan[1] - p[1]) / grow], e = [capture[0] - ref[0], capture[1] - ref[1]];
    this.press(hull, [p[0] + 1.7 * e[0] + this.load[0], p[1] + 1.7 * e[1] + this.load[1]]);
    // the capture point when the feet come down, pressing as it can until then
    const at0 = this.stands ?? this.cop, c = [at0[0] - this.load[0], at0[1] - this.load[1]], ahead = [c[0] + (capture[0] - c[0]) * grow, c[1] + (capture[1] - c[1]) * grow], soft = this.mode === 'catch' ? 1 : 0.8;
    const end = [plan[0] + soft * (ahead[0] - plan[0]) + (1 - soft) * 0, plan[1] + soft * (ahead[1] - plan[1])];
    const u = [end[0] - bn[0], end[1] - bn[1]], fresh = after.filter((l) => swing.includes(l)).length || 1, many = after.length / fresh;
    let miss = 0;
    if (left > 0.03) for (const l of swing) {
      const off = rot2([l.spot[0] - there[0], l.spot[1] - there[1]], yaw + turnT), nominal = [p[0] + way[0], p[1] + way[1]];
      let to = [nominal[0] + off[0] + (u[0] - nominal[0]) * many, nominal[1] + off[1] + (u[1] - nominal[1]) * many];
      const cut = this.within(l, to, stay, yaw + turnT, left);
      miss = max(miss, hypot(cut[0] - to[0], cut[1] - to[1]));
      feet.get(l.name).swing.to = cut;
    }
    this.short = miss;
    if (miss > 0.03 && left > 0.09 && w * g.t > 0.35) g.T = max(g.t + 0.09, g.T - 1.2 * dt);            // cannot reach that far: come down sooner
    const down = swing.every((l) => { const f = feet.get(l.name); return f.low < REST && g.t > 0.6 * T; });
    if (down || g.t > T + 0.12) this.land(swing);
  }

  /**
   * The heading of the walk turns on, but never far ahead of the body. What the trunk is turned by because somebody asked for it (hips.turn, a blow with the hips behind it)
   * is not the body's heading: the feet go where the walk goes, or the plan would run after the trunk and the trunk after the plan.
   */
  head(dt, far) {
    const asked = clamp(wrap(this.yaw - this.home.yaw), min(0, this.pose?.turn.x ?? 0), max(0, this.pose?.turn.x ?? 0)), body = this.yaw - asked;
    this.home.yaw = wrap(body + clamp(wrap(this.home.yaw + this.turn * dt - body), -far, far));
  }

  /** Keeps a foothold where the leg reaches and the feet do not stand on each other. */
  within(leg, to, stay, yaw, left = 0) {
    const { model, reach } = this, { com: now, vel } = model, com = [now[0] + 0.7 * left * vel[0], now[1] + 0.7 * left * vel[1]];   // the body goes on moving until the foot is down
    const most = 0.62 * reach, r = rot2([to[0] - com[0], to[1] - com[1]], -yaw), s = leg.spot;
    let d = [r[0] - s[0], r[1] - s[1]];
    const l = hypot(...d);
    if (l > most) d = mul2(d, most / l);
    let x = s[0] + d[0], y = s[1] + d[1];
    if (this.legs.length === 2 || this.crawls) { const [inn, out] = leg.sides ??= sidesOf(model, leg), side = Math.sign(s[1]) || 1; y = s[1] + side * clamp(side * (y - s[1]), -inn, out); }
    for (const o of stay) {
      const f = this.feet.get(o.name), q = rot2([f.at[0] - com[0], f.at[1] - com[1]], -yaw), side = Math.sign(s[1] - o.spot[1]) || 1, clear = 0.5 * (leg.width ??= widthOf(leg)) + 0.5 * (o.width ??= widthOf(o)) + 0.012;
      if (abs(x - q[0]) < (leg.long ??= longOf(leg)) && abs(s[1] - o.spot[1]) > 0.4 * clear && side * (y - q[1]) < clear) y = q[1] + side * clear;
    }
    const out = rot2([x, y], yaw);
    return [com[0] + out[0], com[1] + out[1]];
  }

  lift(swing) {
    const g = this.gait;
    g.phase = 'swing'; g.t = 0; g.T = this.pick();
    for (const l of swing) { const f = this.feet.get(l.name); f.swing = { from: [...f.at], to: [f.at[0], f.at[1]], yaw0: f.yaw, high: this.liftBy() }; }
  }

  land(swing) {
    const g = this.gait, { legs, feet } = this;
    if (g.t > 0.75 * g.T) this.airs = this.inAir() + 0.3 * (min(g.t / g.T, 1) - this.inAir());
    for (const l of swing) feet.get(l.name).swing = null;
    this.steps++; g.taken++; g.k = (g.k + 1) % this.groups.length;
    g.phase = 'both'; g.t = 0; g.both = 0.04; g.off = undefined;
    const quiet = hypot(...this.v) < 0.02 && abs(this.turn) < 0.05;
    this.mode = quiet && g.taken < 3 && this.mode === 'catch' ? 'catch' : 'walk';
    if (!quiet) return;
    // all feet where they belong, and the capture point well inside: stand
    const c = this.support(legs), mid = [0, 1].map((a) => legs.reduce((x, l) => x + l.spot[a], 0) / legs.length);
    const off = max(...legs.map((l) => { const f = feet.get(l.name), r = rot2([f.at[0] - c[0], f.at[1] - c[1]], -this.home.yaw); return hypot(r[0] - l.spot[0] + mid[0], r[1] - l.spot[1] + mid[1]) + 0.3 * abs(wrap(f.yaw - this.home.yaw)); }));
    // Stop on two sound contacts when boxed in, even with staggered feet. Trying
    // to square them up against the obstruction can strand the weight on one leg.
    const planted = this.wall?.tight && legs.every((l) => feet.get(l.name).touch) && inside(this.outline(legs), this.capture) > 0.12 * this.reach;
    if (planted || (off < 0.12 * this.reach && inside(this.outline(legs), this.capture) > 0.012)) { this.gait = null; this.aim = null; this.home.yaw = meanYaw(legs.map((l) => feet.get(l.name).yaw), this.yaw); }
  }

  // ---- what the hands touch ----------------------------------------------------------------------

  /**
   * What pushes back at a hand, N, world. Nothing measures it; it is what is missing: the arm was told to speed up by so much with the torques it was given, and it did not. Only the
   * encoders of its joints and the gyro are asked. It counts from then on as a load like gravity: the balance leans against it before the weight has moved.
   */
  feel(dt) {
    const { model, hands, last } = this, { nv, n, M, h } = model, v = new Float64Array(nv), b = model.links[0].body;
    for (let a = 0; a < 3; a++) { v[a] = b.vel[a]; v[3 + a] = b.ang[a]; }
    for (let i = 0; i < n; i++) v[6 + i] = model.w[i];
    this.now = v;
    if (!last || last.model !== model || !hands.length) { for (const hand of hands) hand.f = null; return; }
    const miss = v.map((x, i) => (x - last.v[i]) / dt - last.acc[i]), J = this.Jh ??= new Float64Array(6 * nv), k = 1 - exp(-dt / 0.008);
    for (const hand of hands) {
      const at = model.links[hand.piece].body.toWorld(hand.at), rows = hand.chain.map((i) => 5 + i), t = rows.map((r) => { let s = 0; for (let c = 0; c < nv; c++) s += M[r * nv + c] * miss[c]; return s; });
      model.point(hand.piece, at, J, 0);
      // least squares: the push at the hand that explains the torques that are missing
      const A = new Float64Array(9), y = new Float64Array(3);
      for (let p = 0; p < 3; p++) { rows.forEach((r, q) => { y[p] += J[p * nv + r] * t[q]; }); for (let q = 0; q < 3; q++) { for (const r of rows) A[p * 3 + q] += J[p * nv + r] * J[q * nv + r]; } }
      const soft = 0.02 * (A[0] + A[4] + A[8]) + 1e-6;
      A[0] += soft; A[4] += soft; A[8] += soft;
      hand.f ??= [0, 0, 0];
      if (choleskySolve(A, y, 3)) hand.f = hand.f.map((x, a) => x + k * (clamp(y[a], -3 * model.mass * GRAVITY, 3 * model.mass * GRAVITY) - x));
      // what the model does not know of its own arm (play, a motor that lags) looks like a push as well, the more the harder the arm works
      const much = length(hand.f), work = this.effort?.length === n ? max(...hand.chain.map((i) => abs(this.effort[i - 1]))) : 0, least = 0.06 * model.mass * GRAVITY + (0.2 * work) / hand.reach;
      hand.push = much > least ? mul(hand.f, 1 - least / much) : null;
    }
    this.spy = hands.map((x) => x.f?.map((y) => Math.round(y)));
  }

  /**
   * What the arms carry and are about to be given. A body in one piece falls the way its weight moves. One that throws an arm does not: what the arm has now the trunk gets back when
   * the arm stops, and the floor has no part in it. What only the floor can change is the swing about the soles: weight times height times speed, and the swing about the centre
   * of mass on top. So the place where the fall can be stopped is reckoned from that, and a blow alone does not move it. (Legs that swing are left to the steps.)
   * And what the arms are to be given in this moment, and what pushes at the hands, the body answers by giving way as a whole, not by asking the soles for more than they have.
   */
  swings(want) {
    const { model, legs, capture, w } = this, { M, nv, mass: m, com, o } = model, z = max(0.5 * this.h0, com[2] - this.ground());
    const about0 = (part) => { const F = [0, 0, 0], L = [0, 0, 0]; part.forEach(([i, x]) => { for (let a = 0; a < 3; a++) { F[a] += M[a * nv + 5 + i] * x; L[a] += M[(3 + a) * nv + 5 + i] * x; } }); const c = cross(sub(o, com), F); return L.map((x, a) => x + c[a]); };
    this.give = [0, 0];
    if (!this.hands.length) return;
    const L = model.spin(), put = [];
    this.capture = [capture[0] + L[1] / (m * z * w), capture[1] - L[0] / (m * z * w)];
    model.links.forEach((l, i) => { const a = i && want.joints?.[l.link.id]?.a; if (a) put.push([i, a]); });
    const D = about0(put);
    this.give = [clamp(-D[1] / (m * z), -5, 5), clamp(D[0] / (m * z), -5, 5)];
  }

  // ---- wishes -> torques -----------------------------------------------------------------------

  solve(dt, want) {
    const { model, whole, legs, feet, hands } = this, { nv, n } = model;
    // what the motors can give at this moment
    this.limitsNow(want);
    const corners = [], gait = this.gait, off = gait?.phase === 'both' && gait.off !== undefined ? this.groups[gait.k % this.groups.length] : this.kick?.phase === 'off' ? [this.kick.leg] : null;
    for (const leg of legs) {
      const f = feet.get(leg.name);
      if (f.swing) { f.load = 0; continue; }
      // a foot takes over weight only when it has come to stand, and gives it up before it leaves
      if (off?.includes(leg)) f.load = max(0, (f.load ?? 1) - dt / 0.04);
      else if (f.low < REST || leg.wheel) f.load = min(1, (f.load ?? 1) + dt / 0.03);
      const along = leg.wheel ? this.rolling(leg) : [cos(this.yaw), sin(this.yaw)];
      f.corners.forEach((at, i) => { if (bears(f, i)) corners.push({ piece: leg.piece, at, key: `${leg.name}${i}`, grip: leg.wheel ? 0.45 : 0.55, ...(leg.wheel ? { rolls: 0.05 } : null), along, shy: (50 / model.mass ** 2) * (1 / max(f.load ?? 1, 0.04) - 1) }); });
    }
    const J = this.Jt ??= new Float64Array(6 * nv);
    whole.begin(corners);
    // the centre of mass
    const row = this.Jc ??= new Float64Array(3 * nv);
    row.fill(0);
    const M = model.M, m = model.mass;
    for (let a = 0; a < 3; a++) for (let c = 0; c < nv; c++) row[a * nv + c] = M[a * nv + c] / m;
    const drift = [model.h[0] / m, model.h[1] / m, model.h[2] / m - GRAVITY];
    const hips = want.hips ?? {}, stood = legs.filter((l) => !feet.get(l.name).swing), base = stood.length ? min(...stood.map((l) => feet.get(l.name).at[2])) : 0;
    // the body goes down and up no faster than the feet keep their hold of the floor, and slower still while it steps
    // A leg with a joint that hears nobody any more is as long as it was built and no shorter: bent, it would stand on its toes
    const stiff = !!this.deaf && legs.some((l) => l.chain.some((i) => this.deaf.has(i - 1)));
    const tall = glide(this.tall ??= { x: 0, v: 0, a: 0 }, stiff ? 0 : clamp(hips.height ?? 0, -0.5 * this.h0, 0.03 * this.h0) - (this.gait ? this.paces.down : 0), 0.15 * GRAVITY, (this.gait ? 0.13 : 0.17) * sqrt(GRAVITY * this.h0), dt).x;
    const high = base + min(max(this.h0 + tall, this.paces.low), this.gait ? this.legroom() : Infinity);
    this.high = this.high === undefined ? model.com[2] : this.high + clamp(high - this.high, (this.gait ? -1.6 : -0.6) * dt, 0.6 * dt);
    // and never lets itself fall: with little weight on the soles there is little to stand and to turn on
    const rise = clamp(90 * (this.high - model.com[2]) - 17 * model.vel[2], -3.5, 9);
    whole.wish(row, 0, this.sway[0] + this.give[0] - drift[0], 120);
    whole.wish(row, 1, this.sway[1] + this.give[1] - drift[1], 120);
    whole.wish(row, 2, rise - drift[2], 400);                         // the most of all: who jumps to brake has no floor to brake on
    // the trunk upright
    const lean = this.lean(want, dt), frame = model.links[0].body, d0 = model.turn(0, J, 0), e = turnTo(frame.rot, lean), tight = 140, go = this.leanRate, ga = this.leanAcc;
    let ease2 = clamp(1 - this.strain / (0.3 * this.h0), 0.15, 1);
    this.tipped = [-e[1], e[0]]; this.tipping = [frame.ang[1] - go[1], go[0] - frame.ang[0]];                // how far its top is over, and how fast it goes there
    if (this.strides) ease2 = max(ease2, 3 * clamp(hypot(...this.tipped) / TIP - 0.4, 0, 1));                // the further over, the more it matters to come back
    for (let a = 0; a < 3; a++) {
      whole.wish(J, a, clamp(ga[a] + tight * e[a] + 2 * sqrt(tight) * (go[a] - frame.ang[a]), -18, 18) - d0[a], (a === 2 ? 0.4 : 0.8) * ease2);
    }
    // soles that stand stay, soles in the air go
    for (const leg of legs) this.sole(leg, feet.get(leg.name), J, dt);
    for (const hand of hands) this.reachOut(hand, want.hands?.[hand.name], J, 1, ARMS);
    // the rest of the pose
    const tone = want.tone ?? 0.8, legJoint = this.legJoint ??= new Set(legs.flatMap((l) => l.chain.map((i) => i - 1)));
    this.tilt(dt);
    const flies = new Set(this.strides ? legs.filter((l) => feet.get(l.name).swing).flatMap((l) => l.chain.map((i) => i - 1)) : []);
    // Somebody pushes, or it pushes itself away from somebody with an arm that is held fast: on two legs the arms give way then, as anybody's do, before the feet have to
    const yields = this.strides ? clamp((hypot(...this.load) / this.reach - 0.04) / 0.08, 0, 1) : 0, loose = 2 * PI * (1 - yields) + 0.08 * yields;
    const busy = new Set(hands.filter((h) => want.hands?.[h.name]?.at && !want.hands[h.name].thrown).flatMap((h) => h.chain.map((i) => i - 1)));             // an arm with a goal lets go of its pose
    for (let i = 0; i < n; i++) {
      if (this.gyros.some((g) => g.i === i + 1)) continue;
      const holds = this.deaf?.get(i);
      if (holds !== undefined) { whole.joint(i, clamp(900 * (holds - model.q[i]) - 60 * model.w[i], -400, 400), 40); continue; }
      const id = model.links[i + 1].link.id, given = want.joints?.[id], led = typeof given === 'object' && given ? given : null;
      // mech-a: an arm on its way comes as { q, w, hard }: angle and speed of each joint, already within stops and motor speed
      if (led && !legJoint.has(i)) {
        const k = led.thrown ? 250 + 650 * (led.hard ?? 0.4) : 900 + 3200 * (led.hard ?? 0.4), at = 6 + i, can = (0.9 * min(this.hi[i], -this.lo[i])) / max(model.M[at * model.nv + at], 1e-4), much = clamp(can, 20, 600) * (1 - 0.85 * yields), late = clamp(led.q - model.q[i], -loose, loose);
        (this.goal ??= Float64Array.from(model.q))[i] = led.q;
        whole.joint(i, clamp((led.a ?? 0) + k * late + 2 * sqrt(k) * (led.w - model.w[i]), -much, much), 0.02 * (led.thrown ? THROWN : ARMS));
        continue;
      }
      const asked = led ? led.q : given, inLeg = legJoint.has(i), k = asked !== undefined ? 260 : inLeg ? 40 : 60 + 120 * tone;
      let goal = clamp(asked ?? this.q0[i], this.limits[i][0] + 0.02, this.limits[i][1] - 0.02);
      this.goal ??= Float64Array.from(model.q);
      const most = 9 * dt;
      goal = this.goal[i] += clamp(goal - this.goal[i], -most, most);
      const acc = k * (goal - model.q[i]) - 2 * sqrt(k) * model.w[i], [a0, b0] = this.limits[i], q = model.q[i], w = model.w[i];
      // the end of its way: brake before it. A foot in the air whose ankle rests at its stop is not held there: it could not be turned flat any more and came down on its toes
      const rests = flies.has(i) && abs(w) < 0.3, edge = rests ? 0.004 : 0.015;
      if (q + (rests ? 0 : 0.05 * w) > b0 - edge) whole.joint(i, clamp(500 * (b0 - 0.015 - q) - 45 * w, -400, 60), 0.4);
      else if (q + (rests ? 0 : 0.05 * w) < a0 + edge) whole.joint(i, clamp(500 * (a0 + 0.015 - q) - 45 * w, -60, 400), 0.4);
      whole.joint(i, clamp(acc, -400, 400), inLeg ? (asked !== undefined ? 0.02 : 0.0012) : asked !== undefined ? 4 : busy.has(i) ? 0.0006 : 0.03);
    }
    whole.thrift(2e-7 * (400 / model.mass) ** 2 * 1e0);
    const out = whole.solve({ lo: this.lo, hi: this.hi });
    this.solved = out;
    if (!out) { this.bad = (this.bad ?? 0) + 1; return; }
    let c = 0, N = 0;
    const on = [0, 0];
    for (const leg of legs) { const f = feet.get(leg.name); f.N = 0; if (!f.swing) for (const [i, at] of f.corners.entries()) if (bears(f, i)) { const p = out.push[c++]; f.N += p; N += p; on[0] += p * at[0]; on[1] += p * at[1]; } }
    // where the soles really push, as near as they get to where they should
    this.stands = N > 0.1 * m * GRAVITY && legs.length === 2 ? on.map((x) => x / N) : null;
    const joints = {};
    for (let i = 0; i < n; i++) {
      const { link } = model.links[i + 1];
      joints[link.index] = { tau: out.tau[i], q: model.q[i], w: model.w[i] + 0.5 * dt * clamp(out.acc[i], -500, 500), kp: 0, kd: 0.004 * (this.hi[i] || 0) };
    }
    this.joints = joints;
    this.effort = out.tau;
    // how everything should speed up now: what does not come has met something
    const acc = new Float64Array(nv), { b0, Bq, nx } = whole;
    for (let r = 0; r < 6; r++) { let s = b0[r]; for (let k = 0; k < nx; k++) s += Bq[r * nx + k] * out.acc[k]; acc[r] = s; }
    for (let i = 0; i < n; i++) acc[6 + i] = out.acc[i];
    this.last = { model, v: this.now, acc };
    this.due = [0, 1].map((a) => { let x = drift[a]; for (let k = 0; k < nv; k++) x += row[a * nv + k] * acc[k]; return x; });          // what the centre of mass does now, if nobody else pushes
    this.roll();
  }

  /** How high the centre of mass may be so that every leg that has to stand, now or at the end of its step, is long enough for it. */
  legroom() {
    const { model, legs, feet, gait: g } = this, { com, vel } = model, trunk = model.links[0].body, off = g.phase === 'both' || (this.crawls && g.phase === 'shift') ? this.groups[g.k % this.groups.length] : [];
    let top = Infinity;
    for (const leg of legs) {
      const f = feet.get(leg.name);
      if (off.includes(leg) || leg.stump || leg.wheel) continue;
      const hip = trunk.toWorld(leg.hip), left = max(g.T - g.t, 0), later = f.swing ? 0.8 * left : min(0.08, left), at = f.swing ? f.swing.to : f.at, o = rot2([leg.ankle[0] - leg.home[0], leg.ankle[1] - leg.home[1]], f.yaw);
      const d = hypot(at[0] + o[0] - hip[0] - later * vel[0], at[1] + o[1] - hip[1] - later * vel[1]), most = 0.965 * leg.reach;
      top = min(top, leg.ankle[2] - leg.home[2] + sqrt(max(most * most - d * d, 0.3 * most * most)) - hip[2] + com[2]);
    }
    return top;
  }

  /** The way a wheel rolls: across its axle, along the floor. */
  rolling(leg) { const a = this.model.links[leg.piece].body.dirToWorld(leg.wheel.axis), d = [a[1], -a[0]], l = hypot(...d) || 1, s = d[0] * cos(this.yaw) + d[1] * sin(this.yaw) < 0 ? -1 : 1; return [(s * d[0]) / l, (s * d[1]) / l]; }

  /** Throttle for wheels at the end of legs: the speed that the ground should pass under each of them. */
  roll() {
    this.throttles.clear();
    for (const leg of this.legs) {
      if (!leg.wheel) continue;
      const { def } = leg.wheel.link, f = this.feet.get(leg.name), u = this.rolling(leg), c = this.model.com, go = rot2(this.v ?? [0, 0], this.yaw), t = this.turn ?? 0;
      const ground = [go[0] - t * (f.at[1] - c[1]), go[1] + t * (f.at[0] - c[0])], fast = ((def.topRpm || 600) * 2 * PI) / 60, r = def.radius || 0.05;
      const way = this.model.links[leg.piece].body.dirToWorld(leg.wheel.axis), sign = way[1] * u[0] - way[0] * u[1] >= 0 ? 1 : -1, w = (sign * (ground[0] * u[0] + ground[1] * u[1])) / r;
      this.throttles.set(leg.wheel.link.index, clamp(w / fast + 0.6 * (w - leg.wheel.w) / fast, -1, 1));
    }
  }

  /** The trunk as it should stand. dt: on the way there, no faster than the feet can answer for; without it at once. */
  lean(want, dt = 0) {
    const h = want.hips ?? {}, told = h.turn ?? 0;
    let yaw = this.home.yaw + told, a = clamp(h.bend ?? 0, -0.6, 1.2), b = clamp(h.lean ?? 0, -0.6, 0.6);
    if (dt) {
      const P = this.pose ??= { turn: { x: wrap(this.yaw - this.home.yaw), v: 0, a: 0 }, bend: { x: 0, v: 0, a: 0 }, lean: { x: 0, v: 0, a: 0 } }, can = this.can ??= this.bearing(), hard = 0.5;
      glide(P.turn, this.canTurn(this.home.yaw + told) - this.home.yaw, hard * can.turn, 6, dt); glide(P.bend, a, hard * can.tip, 4, dt); glide(P.lean, b, hard * can.tip, 4, dt);
      yaw = this.home.yaw + P.turn.x; a = P.bend.x; b = P.lean.x;
      const c = cos(this.home.yaw), n = sin(this.home.yaw);
      this.leanRate = [c * P.lean.v - n * P.bend.v, n * P.lean.v + c * P.bend.v, P.turn.v];
      this.leanAcc = [c * P.lean.a - n * P.bend.a, n * P.lean.a + c * P.bend.a, P.turn.a];
    }
    const [cy, sy, cp, sp, cr, sr] = [cos(yaw), sin(yaw), cos(a), sin(a), cos(b), sin(b)];
    return [cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr, sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr, -sp, cp * sr, cp * cr];
  }

  sole(leg, f, J, dt) {
    const { model, whole } = this, { body } = model.links[leg.piece];
    if (!f.swing) {
      f.stood = f.stood ?? { yaw: f.yaw };
      const near = f.corners.map((c, i) => [c, i]).filter(([, i]) => bears(f, i));
      // A sole that came down askew turns flat about the edge it stands on. Held by its middle it could not: its toes would have to go up through the weight that stands on them.
      const flat = near.length < 3 && !leg.stump && !leg.wheel, edge = flat && near.length && leg.corners.length > 2, at = edge ? mul(near.reduce((q, [c]) => add(q, c), [0, 0, 0]), 1 / near.length) : f.at;
      const a0 = model.point(leg.piece, at, J, 0), v = body.velocityAt(at);
      const sink = f.low > REST ? 25 * min(0.2, 0.05 + 40 * (f.low - REST)) : 0;
      if (leg.wheel) {                                               // may roll on, but not slide sideways or sink
        const u = this.rolling(leg), nv = model.nv;
        for (let c = 0; c < nv; c++) J[c] = -u[1] * J[c] + u[0] * J[nv + c];
        const c = this.model.com, scrub = (this.turn ?? 0) * (u[0] * (at[0] - c[0]) + u[1] * (at[1] - c[1]));            // wheels that cannot steer have to scrub round
        whole.wish(J, 0, 25 * (scrub - u[0] * v[1] + u[1] * v[0]) - (u[0] * a0[1] - u[1] * a0[0]), 400);
        whole.wish(J, 2, -sink - 25 * v[2] - a0[2], 400);
        return;
      }
      for (let a = 0; a < 3; a++) whole.wish(J, a, (a === 2 ? -sink : 0) - 25 * v[a] - a0[a], 400);
      if (leg.stump || leg.corners.length < 3) return;
      const b0 = model.turn(leg.piece, J, 3), e = turnTo(body.rot, flatAt(f.yaw)), [firm, calm] = this.strides ? [700, 50] : [160, 25];               // two legs have no other foot to stand on meanwhile
      for (let a = 0; a < 3; a++) whole.wish(J, 3 + a, (flat ? firm * e[a] : 0) - calm * body.ang[a] - b0[a], 8);
      return;
    }
    f.stood = null;
    if (f.swing.led) {
      // sent to a place by whoever drives: as hard as its joints can, and no harder, or the body would have to make up for it
      const o = this.want?.feet?.[leg.name]; if (!o?.at) return;
      const a0 = model.point(leg.piece, f.at, J, 0), kp = 700, kd = 1.6 * sqrt(kp), v = o.vel ?? [0, 0, 0], pull = [0, 1, 2].map((a) => kp * (o.at[a] - f.at[a]) + kd * (v[a] - f.vel[a])), much = length(pull), can = leg.quick ??= this.quickness({ chain: leg.chain, reach: leg.reach }), cut = much > can ? can / much : 1;
      for (let a = 0; a < 3; a++) whole.wish(J, a, pull[a] * cut - a0[a], 1.5);
      return;
    }
    const s = f.swing, g = s.own ?? this.gait, T = g.T, r = s.way, t = r ? r.s : clamp(g.t / (0.94 * T), 0, 1), k = r ? r.rate : 1 / (0.94 * T);
    s.t0 ??= [...s.from];
    const c = ease(t), c1 = easeRate(t) * k, c2 = easeRate2(t) * k * k, to = s.to;
    s.now ??= [...to];
    const quick = 1 - exp(-dt / 0.02);
    s.now = [s.now[0] + quick * (to[0] - s.now[0]), s.now[1] + quick * (to[1] - s.now[1])];
    const bump = 64 * (t * (1 - t)) ** 3, bump1 = 192 * (t * (1 - t)) ** 2 * (1 - 2 * t) * k, late = g.t > T ? -0.25 * (g.t - T) : 0;
    const goal = [s.from[0] + c * (s.now[0] - s.from[0]), s.from[1] + c * (s.now[1] - s.from[1]), s.from[2] * (1 - c) + s.high * bump + late];
    const rate = [c1 * (s.now[0] - s.from[0]), c1 * (s.now[1] - s.from[1]), -s.from[2] * c1 + s.high * bump1 + (late ? -0.25 : 0)];
    const extra = [c2 * (s.now[0] - s.from[0]), c2 * (s.now[1] - s.from[1]), 0];
    if (r) { for (const i of [0, 1]) { goal[i] = r.p[i]; rate[i] = r.v[i]; extra[i] = r.a[i]; } extra[2] = s.high * k * k * 384 * t * (1 - t) * (1 - 5 * t * (1 - t)); goal[2] -= DIP * c; rate[2] -= DIP * c1; }          // its way ends a little under the floor: one that ends on it lets the foot hang above it for a fifteenth of a second while the weight runs on
    const a0 = model.point(leg.piece, f.at, J, 0), kp = 420, kd = 38;
    for (let a = 0; a < 3; a++) whole.wish(J, a, clamp(extra[a] + kp * (goal[a] - f.at[a]) + kd * (rate[a] - f.vel[a]), -60, 60) - a0[a], 12);
    if (leg.stump || leg.corners.length < 3) return;
    const yaw = this.home.yaw + (s.own ? 0 : this.turn) * max(0, T - g.t) + 0, b0 = model.turn(leg.piece, J, 3), e = turnTo(body.rot, flatAt(s.yaw0 + c * wrap(yaw - s.yaw0)));
    for (let a = 0; a < 3; a++) whole.wish(J, 3 + a, clamp(300 * e[a] - 32 * body.ang[a], -300, 300) - b0[a], 0.25);
  }

  /**
   * How hard an arm may be thrown and stopped. Whatever speeds up an arm pushes the body the other way at the shoulder. The trunk may give way to that along the floor; what
   * is left is a moment about the centre of mass, and against that there is only the floor: soles that can move the point of pressure to their edge, grip against turning,
   * and weight against being pulled up. Feet cannot pull. joints: numbers of the pieces, way: how fast each speeds up, compared with the others. Returns by how much that may
   * be multiplied: rad/s². Everything in it is weight, soles and height of this body as it stands at this moment.
   */
  bears(joints, way, share = 1) {
    if (!this.legs.length || !this.model.M?.[0] || !this.model.o || this.under?.rules) return Infinity;
    const v = this.costs(joints, way), one = dot4(v, v) || 1e-12;
    // what the feet bear is shared: what the other arms are doing at this moment is gone already. An arm on its way back has time: it takes half
    const B = share > 0.6 ? 0.8 : 0.4, alone = B / sqrt(one);
    if (share > 0.6) return alone;                                   // a blow goes first
    const o = [0, 0, 0, 0];
    for (const [k, s] of this.spent ?? []) if (k !== joints[0] && this.time - s.t < 0.02) for (let a = 0; a < 4; a++) o[a] += s.v[a];
    const ov = dot4(o, v), c = max(B * B, dot4(o, o)) - dot4(o, o);
    return clamp((-ov + sqrt(ov * ov + one * c)) / one, 0.3 * alone, 1.5 * alone);
  }
  /** Wheels and a belly have no point under the body to keep: nothing is counted there (bears). */
  spends(joints, a) { if (this.legs.length && this.capture && this.model.M?.[0] && this.model.o && !this.under?.rules) (this.spent ??= new Map()).set(joints[0], { t: this.time, v: this.costs(joints, a) }); }
  /** What speeding up these pieces takes from the feet, in shares of what they have: the point of pressure to its edge forwards and sideways, grip against turning, weight. */
  costs(joints, way) {
    const { model } = this, { M, nv, mass: m, com, o } = model, F = [0, 0, 0], L = [0, 0, 0], g = m * GRAVITY;
    joints.forEach((i, n) => { for (let a = 0; a < 3; a++) { F[a] += M[a * nv + 5 + i] * way[n]; L[a] += M[(3 + a) * nv + 5 + i] * way[n]; } });
    const c = cross(sub(o, com), F);
    for (let a = 0; a < 3; a++) L[a] += c[a];
    const { sole, turn, middle0 } = this.footing(), flat = hypot(L[0], L[1]) || 1e-9, d = [-L[1] / flat, L[0] / flat];
    // to both sides, for what is thrown has to be stopped
    const at = [this.capture[0] - middle0[0], this.capture[1] - middle0[1]], here = at[0] * d[0] + at[1] * d[1];
    const room = min(...[1, -1].map((s) => { const all = max(...sole.map((p) => s * (p[0] * d[0] + p[1] * d[1])), 0.01); return clamp(all - s * here, 0.35 * all, all); })), k = 1 / (g * (0.8 * room + 0.12 * this.h0));
    return [L[0] * k, L[1] * k, L[2] / (g * turn), F[2] / (0.6 * g)];
  }

  /** The heading nearest to this one that the trunk can have over the feet as they stand: past the stops of its hips it would drag them round, or wind itself up on one leg. */
  canTurn(yaw) {
    if (this.under?.rules || !this.legs.length || this.legs.length > 2) return yaw;
    let lo = -Infinity, hi = Infinity;
    for (const l of this.legs) {
      const f = this.feet.get(l.name);
      if (l.wheel || l.stump) continue;
      const j = l.chain.find((i) => abs(this.model.links[i].axis[2]) > 0.7), up = j && this.model.links[j].axis[2] > 0, [a, b] = j ? (up ? this.limits[j - 1] : [-this.limits[j - 1][1], -this.limits[j - 1][0]]) : [-0.15, 0.15], at = wrap((f.swing ? this.home.yaw : f.yaw) - yaw);
      lo = max(lo, at - b + 0.1); hi = min(hi, at - a - 0.1);
    }
    return lo > hi ? yaw + clamp(0.5 * (lo + hi), -PI, PI) : yaw + clamp(0, lo, hi);
  }

  /** The soles that stand, seen from their middle, and how long a lever their grip has against being turned, m. */
  footing() {
    if (this.foot0?.count === this.count) return this.foot0;
    const on = this.legs.filter((l) => !this.feet.get(l.name).swing), hull = this.outline(on.length ? on : this.legs), m = middle(hull), sole = hull.map((p) => [p[0] - m[0], p[1] - m[1]]);
    return (this.foot0 = { count: this.count, sole, middle0: m, turn: 0.4 * (sole.reduce((s, p) => s + hypot(...p), 0) / max(1, sole.length)) + 0.02 });
  }

  /** m/s²: how fast the strongest joint of an arm can speed up its hand. */
  quickness(hand) {
    const { model } = this, m = hand.chain.reduce((s, i) => s + model.links[i].body.mass, 0), Nm = max(...hand.chain.map((i) => { const s = this.motors[i - 1]; return s ? (s.kt * s.maxA) / (1 + (s.node.phi ?? 0.09)) : 0; }));
    return clamp((2.4 * Nm) / (m * hand.reach), 15, 200);
  }

  /** rad/s²: how fast the whole body can be tipped and turned by what the floor holds against as it stands now. */
  bearing() {
    const { model } = this, { M, nv, mass, com, o } = model, hull = this.outline(this.legs.filter((l) => !this.feet.get(l.name).swing)), m = hull.length ? middle(hull) : com, N = mass * GRAVITY;
    const room = hull.length > 2 ? max(0.01, inside(hull, m)) : 0.01, wide = hull.length ? hull.reduce((x, p) => x + hypot(p[0] - m[0], p[1] - m[1]), 0) / hull.length : 0.02, d = sub(com, o), k = mass * dot(d, d);
    const I = [0, 1, 2].map((a) => max(1e-4, M[(3 + a) * nv + 3 + a] - k + mass * d[a] * d[a]));
    return { tip: (N * room) / (0.5 * (I[0] + I[1])), turn: (0.45 * N * wide) / I[2] };
  }

  /** A hand on its way to a point. */
  reachOut(hand, goal, J, firm = 1, share = 1) {                                                          // ground: firm: who stands by himself has nothing to weigh a hand against
    const { model, whole } = this, { body } = model.links[hand.piece], at = body.toWorld(hand.at), vel = body.velocityAt(at);
    hand.now = at; hand.vel = vel; hand.miss = 0;
    if (!goal?.at || goal.thrown) return;
    const hard = clamp(goal.hard ?? 0.5, 0, 1), shoulder = model.links[0].body.toWorld(hand.shoulder);
    let to = goal.at;
    const far = sub(to, shoulder), l = length(far), most = 0.97 * hand.reach;
    hand.miss = max(0, l - most);
    if (l > most) to = add(shoulder, mul(far, most / l));
    const kp = 120 + 3000 * hard, kd = 1.7 * sqrt(kp), v = goal.vel ?? [0, 0, 0], a0 = model.point(hand.piece, at, J, 0);
    // no more than the arm can do by itself: what it can't, the body would try to make up by jumping. And balance weighs much more than any hand
    const pull = [0, 1, 2].map((a) => kp * (to[a] - at[a]) + kd * (v[a] - vel[a])), much = length(pull), can = (hand.quick ??= this.quickness(hand)) * min(firm, 2.5), cut = much > can ? can / much : 1;
    for (let a = 0; a < 3; a++) whole.wish(J, a, pull[a] * cut - a0[a], (0.05 + 0.2 * hard) * firm * share);
    if (goal.aim) {
      const dir = normalize(sub(hand.at, model.links[hand.piece].at)), now = body.dirToWorld(dir), e = cross(now, normalize(goal.aim)), b0 = model.turn(hand.piece, J, 0);
      for (let a = 0; a < 3; a++) whole.wish(J, a, 200 * e[a] - 28 * body.ang[a] - b0[a], 0.005);
    }
  }

  limitsNow(want) {
    const { motors, model, lo, hi, limits } = this;
    this.deaf = null;
    motors.forEach((s, i) => {
      // its signal lead is cut: it hears nobody and holds the angle it was last sent to, with all it has
      if (s?.ok && !s.radio && s.torque) (this.deaf ??= new Map()).set(i, s.order);
      if (!s || !s.ok || s.radio?.alive === false) { lo[i] = -1e-3; hi[i] = 1e-3; return; }
      const w = model.w[i], eff = 1 / (1 + (s.node.phi ?? 0.09)), volts = max(0, (s.volts || s.rated) * 0.96), tired = clamp((0.95 - s.temp) / 0.25, 0.3, 1);
      const amps = (way) => clamp((volts - s.ke * w * way) / s.R, 0, s.maxA * tired);
      hi[i] = 0.96 * s.kt * eff * amps(1); lo[i] = -0.96 * s.kt * eff * amps(-1);
    });
    // controls: a motor its driver runs by hand gives what he asked and nothing else, and everything here counts on just that. Not so where it presses against the
    // end of its way, or closes on something (want.held): there what it presses with stays inside the joint, and the body feels nothing of it
    for (const id in want?.motors ?? {}) {
      const i = model.links.findIndex((l) => l.link.id === id) - 1, x = i < 0 ? 0 : want.motors[id] * (want.motors[id] > 0 ? hi[i] : -lo[i]);
      if (i < 0 || want.held?.has(id) || (x > 0 ? model.q[i] > limits[i][1] - 0.03 : model.q[i] < limits[i][0] + 0.03)) continue;
      lo[i] = x - 1e-3; hi[i] = x + 1e-3;
    }
  }

  slack() { this.joints = {}; for (const { link } of this.model.links.slice(1)) this.joints[link.index] = { tau: 0, q: 0, w: 0, kp: 0, kd: 0 }; }

  /** Falling and lying: soft, arms and legs in, head off the floor. */
  brace() {
    const joints = {};
    this.limitsNow({});
    this.model.links.slice(1).forEach(({ link }, i) => { const most = this.hi[i]; joints[link.index] = { tau: 0, q: this.q0[i], w: 0, kp: 0.7 * most, kd: 0.05 * most }; });
    this.joints = joints;
    this.goal = null; this.high = undefined; this.pose = this.pacing = this.tall = null; this.hold = null; this.home = undefined; this.aim = null; this.kick = null;
    for (const f of this.feet.values()) f.swing = null;
  }

  get state() {
    const { model, feet, hands } = this, full = {};
    model.links.slice(1).forEach(({ link }, i) => { full[link.id] = this.effort ? abs(this.effort[i]) / max(1e-6, this.effort[i] > 0 ? this.hi[i] : -this.lo[i]) : 0; });
    return {
      ground: this.under.state, tips: this.under.tips,                                          // ground:
      mode: this.mode, com: model.com, vel: model.vel, capture: this.capture, margin: this.margin, steps: this.steps, full, said: this.said.map((s) => s.text),
      feet: Object.fromEntries([...feet].map(([n, f]) => [n, { on: !f.swing && f.touch, N: f.N, at: f.at }])),
      hands: Object.fromEntries(hands.map((h) => [h.name, { at: h.now, vel: h.vel, miss: h.miss }])),
    };
  }
}

// ---- small geometry ----------------------------------------------------------------------------

const mul2 = ([x, y], s) => [x * s, y * s];
const flatAt = (yaw) => [cos(yaw), -sin(yaw), 0, sin(yaw), cos(yaw), 0, 0, 0, 1];
const meanYaw = (list, usual) => (list.length ? atan2(list.reduce((s, a) => s + sin(a), 0), list.reduce((s, a) => s + cos(a), 0)) : usual);
const middle = (h) => { const s = h.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]); return [s[0] / h.length, s[1] / h.length]; };
export const widthOf = (l) => max(...l.corners.map((c) => c[1])) - min(...l.corners.map((c) => c[1]));
export const longOf = (l) => max(...l.corners.map((c) => c[0])) - min(...l.corners.map((c) => c[0]));

/** Turning (world) that brings the axes R to those of G. */
function turnTo(R, G) {
  const e = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const a = [R[c], R[3 + c], R[6 + c]], b = [G[c], G[3 + c], G[6 + c]], x = cross(a, b);
    e[0] += 0.5 * x[0]; e[1] += 0.5 * x[1]; e[2] += 0.5 * x[2];
  }
  return e;
}

export function hull2(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

/** m inside the outline (below zero: outside). */
function inside(h, [x, y]) {
  if (h.length < 3) { const n = nearest(h, [x, y]); return -hypot(x - n[0], y - n[1]); }
  let least = Infinity;
  h.forEach((a, i) => { const b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy) || 1; least = min(least, (dx * (y - a[1]) - dy * (x - a[0])) / l); });
  if (least >= 0) return least;
  const n = nearest(h, [x, y]);
  return -hypot(x - n[0], y - n[1]);
}

/** The point of the outline's inside nearest to p. */
export function nearest(h, [x, y]) {
  if (!h.length) return [x, y];
  if (h.length === 1) return [...h[0]];
  if (h.length > 2 && h.every((a, i) => { const b = h[(i + 1) % h.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; })) return [x, y];
  let best = null, least = Infinity;
  h.forEach((a, i) => {
    const b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), q = [a[0] + t * dx, a[1] + t * dy], d = hypot(q[0] - x, q[1] - y);
    if (d < least) { least = d; best = q; }
  });
  return best;
}

/** Which legs go through the air together. Two: one after the other. Four: across. Six: in threes. Odd ones: one at a time. */
export function groupsOf(legs) {
  const n = legs.length;
  if (n < 2) return [legs];
  if (n === 4) {                                       // one at a time, so that three always stand: hind, then front on the same side
    const side = (s) => legs.filter((l) => (l.home[1] > 0) === s).sort((a, b) => a.home[0] - b.home[0]), l = side(true), r = side(false);
    if (l.length === 2) return [l[0], l[1], r[0], r[1]].map((x) => [x]);
  }
  if (n === 6 || n === 8) {
    const left = legs.filter((l) => l.home[1] > 0), right = legs.filter((l) => l.home[1] <= 0);
    if (left.length === right.length) {
      const by = (a, b) => b.home[0] - a.home[0];
      left.sort(by); right.sort(by);
      return [0, 1].map((k) => [...left.filter((_, i) => i % 2 === k), ...right.filter((_, i) => i % 2 !== k)]);
    }
  }
  return [...legs].sort((a, b) => atan2(a.home[1], a.home[0]) - atan2(b.home[1], b.home[0])).map((l) => [l]);
}

export { log, matVec, matTVec, dot };
