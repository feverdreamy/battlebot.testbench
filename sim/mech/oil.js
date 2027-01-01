// Legs on oil under the same commands: the face of Mech (index.js), for a body whose joints are turned by rams.
//
// A motor is told a torque. A valve is told how far to open, and what comes out is a speed: flow through area through lever. So here
// everything is the other way round:
//
//   standing      closed valves hold it. Oil and hoses are stiff springs, and a mech with everything shut costs nothing
//   carrying      the gauges at a ram say what it carries. Is that less than it should, oil is let in, is it more, oil is let out:
//                 rate = rate of the movement + QUICK x (torque it should carry - torque it carries) / stiffness of its oil
//   balance       where the floor should push follows from how the weight moves (capture point); what every ram of a standing leg has to
//                 carry for that follows from levers and weights alone
//   steps         slow ones. The weight lies over the feet that stay before another one leaves the floor, so that a step can wait in the
//                 middle: for the oil, for the engine. Only a step that saves it from falling is quick
//   props         whatever else of it stands on the floor, a tail, a stabiliser, a fist: a corner that touches is floor, and as long as its valve is
//                 shut the machine stands on it as on a foot. With one down everything shuts: three points and oil that is locked in. Up before a step
//   a push        is felt: what the gauges of the feet show beside what the weight does is somebody pushing. It leans against that
//   one pump      for all. When it does not give enough, the clock of the whole movement goes slower, never one joint alone
//
// It never touches a body. Everything goes through the valves, and what they cannot give does not happen.

import { GRAVITY, add, sub, mul, dot, cross, length, normalize, matVec, matTVec, matMul, clamp } from '../world.js';
import { Strut } from '../drivetrain.js';
import { Model } from './model.js';
import { anatomy, pointsOf } from './anatomy.js';
import { Reach } from './reach.js';
import { fell, record, drop } from './why.js';

const { PI, abs, min, max, sqrt, exp, hypot, cos, sin, atan2, sign } = Math;
const EVERY = 4;                    // engine steps between two looks at the gauges: 120 a second
const BAR = 1e5;
const DROP = 7 * BAR;               // what a fully open section takes at its rated flow
const T = { astray: 0.16, real: 0.03, quick: 8, pose: 0.3, late: 0.05, lead: 0.04, soft: 0.02, learn: 25, light: 0.09, room: 0.125, back: 1, calm: 0.6, slide: 0.02, firm: 0.1, blow: 0.3, pass: 0.09, past: 0.06, four: 0.28, shy: 2, oil: 0.55, tight: 0.09, spread: 1.3, revs: 0.7, air: 1, deep: 0, grab: 2.4, hold: 2.5, push: 0 };
const CRACK = 0.021;                // a spool that is open less than this wakes no pump
const EDGE = 0.035;                 // m of a sole that are not leaned on
const EYE = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const turned = ([x, y], a) => [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)];
const yawed = (a) => [cos(a), -sin(a), 0, sin(a), cos(a), 0, 0, 0, 1];
const mix = (a, b, s) => a.map((x, k) => x + (b[k] - x) * s);
const words = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

// ---------------------------------------------------------------------------------------------- one joint

/** A hinge that a ram or an oil motor turns: from a speed to an order for its valve, and back from its gauges to what it carries. */
export class Ram {
  constructor(power, drive, link, i) {
    const { oil } = power, m = oil.movers.find((x) => x.item === drive.from);
    Object.assign(this, { power, oil, m, drive, link, i, id: drive.id, limits: link.def.limits ?? [-1e3, 1e3] });
    if (m.motor) { const r = abs(m.coupling?.r ?? drive.ratio ?? 1); this.front = this.back = m.D * r; } else { this.front = m.front; this.back = m.back; this.strut = new Strut({ base: drive.base, tip: drive.tip }, link); }
    this.rated = this.top = (power.robot.items[m.section?.bank.item]?.spec?.lMin || 60) / 6e4;
    this.bar = m.section?.bank.bar ?? 200 * BAR;
    this.y = 0;
  }

  get bank() { return this.m.section?.bank ?? null; }
  /** Why it cannot be moved, in words, or null. */
  get why() { return this.m.coupling?.gone ? `${this.id} has come apart` : this.oil.whyNot(this.m); }
  /** m its ram gets longer for a radian of the hinge; an oil motor counts its oil by the radian already. */
  lever(q) { return this.m.motor ? sign(this.m.node?.s || 1) : this.strut.at(q).lever; }
  port(x) { return x ? this.oil.net.p[x] : 0; }
  /** N m it turns its link with, by both gauges. */
  load(q) { const { m } = this; return (max(this.port(m.a), -0.9 * BAR) * this.front - max(this.port(m.b), -0.9 * BAR) * this.back) * this.lever(q); }

  /** N m for a radian that something else turns it by, with its valve shut: oil and hoses give that much. A side without pressure holds nothing. */
  stiff(q) {
    const { m, oil: { net } } = this, l = this.lever(q), side = (x, area) => (x ? (area * area / net.C[x]) * clamp((net.p[x] + 0.2 * BAR) / (4 * BAR), 0, 1) : 0);
    return l * l * max(side(m.a, this.front) + side(m.b, this.back), 0.5 * min(...[[m.a, this.front], [m.b, this.back]].map(([x, area]) => (x ? area * area / net.C[x] : Infinity))));
  }

  /** How far the valve has to open for `rate` rad/s, -1..1 and beyond. */
  order(q, rate) {
    const v = this.lever(q) * rate, { m, front, back, rated } = this, F = this.port(m.a) * front - this.port(m.b) * back;
    let y;
    // Out: the pump fills the front. A load that pulls goes ahead of the pump, and then the way out of the back decides
    if (v >= 0) y = v / (rated * max(1 / front, F < 0 ? min(1, sqrt(-F / back / DROP)) / back : 0));
    // In: what leaves the front goes through a slot that lets no more through than a full one takes in, so that a load cannot run away
    else y = (v * front) / (rated * max(0.35, min(1, sqrt(max(this.port(m.a), F / front, 0) / DROP))));
    return y * (m.way ?? 1);
  }

  /** m3/s from the pump for it. */
  uses(q, rate) { const v = this.lever(q) * rate; return v > 0 ? v * this.front : -v * this.back; }
  /** The hinge from end to end: its own stops, or where its ram is fully in or out before that. 5 mm of the ram are left. */
  ends(from = 0) {
    const [lo, hi] = this.limits, { m, strut } = this;
    if (!strut || !m.stroke) return [lo, hi];
    const free = (q) => { const x = strut.at(q).length - strut.rest - (m.starts ?? 0); return x > 0.005 && x < m.stroke - 0.005; };
    const go = (end) => { if (!free(from)) return end; let a = from, b = end; for (let k = 1; k <= 40; k++) { const q = from + ((end - from) * k) / 40; if (free(q)) a = q; else { b = q; for (let i = 0; i < 10; i++) { const c = (a + b) / 2; if (free(c)) a = c; else b = c; } return a; } } return end; };
    return [go(max(lo, from - 3)), go(min(hi, from + 3))].map((q, k) => (k ? min(q, hi) : max(q, lo)));
  }

  /** rad/s with the valve wide open, and N m at the pressure of its bank, in both directions of the hinge. */
  rate(q) { return this.rated / (this.front * max(1e-3, abs(this.lever(q)))); }
  most(q, way) { const l = this.lever(q); return abs(l) * this.bar * (way * l > 0 ? this.front : this.back); }
}

// ---------------------------------------------------------------------------------------------- the body

const twisting = (own, links) => own.some((i) => abs(links[i].axis[2]) > 0.7);
const wide = (l, k) => max(...l.corners.map((c) => c[k])) - min(...l.corners.map((c) => c[k]));
/** A sole that can be kept flat, or a point. */
const flatSole = (l, own) => own.length >= 5 && wide(l, 0) > 0.1 && wide(l, 1) > 0.05;

/** What legs on oil promise by their design alone: { top m/s, stride m, beat s, turns: can they turn the pelvis over the floor }. legs: out of anatomy(). */
export function oilPace(legs, links) {
  const slow = Object.assign(Object.create(OilMech.prototype), { legs, pace: 1, hipHigh: legs.reduce((s, l) => s + l.hip[2], 0) / legs.length - min(...legs.map((l) => l.home[2])) });
  const own = (l) => l.chain.filter((i) => legs.length < 2 || !legs.every((x) => x.chain.includes(i)));
// `ask` is what has to be ordered for it: the longest step in the shortest time. In the engine of the game Overtime (2.3 t, two legs) got 0.6 of that over 3 m, the body on four legs (2.1 t) 0.2
  // over 45 s: the weight waits for the oil at every step, and on four legs only one of four goes at a time
  return { top: (legs.length > 2 ? 0.2 : 0.6) * slow.top(), ask: slow.top(), stride: slow.stride(), beat: slow.beat(), turns: !!links && legs.every((l) => twisting(own(l), links) || !flatSole(l, own(l))) };
}

export class OilMech {
  constructor(machine, { power, pace = 1 } = {}) {
    Object.assign(this, { machine, power, pace, time: 0, count: 0, steps: 0, said: [], levers: {}, joints: {}, gyros: [], want: null, mode: 'stand', clock: 1, shut: false });
    this.look(true);
  }

  say(text) { if (!this.said.slice(-3).some((s) => s.text === text && this.time - s.t < 4)) this.said.push({ t: this.time, text }); if (this.said.length > 12) this.said.shift(); }

  /** Set down somewhere else by the referee: it stands there anew. */
  putDown() {
    this.mode = 'stand'; this.hard = this.sways = null; this.gaveUp = this.shut = false; this.swayed = this.twist = this.stoop = 0; this.pause = this.time + 0.4;
    for (const f of this.feet.values()) { f.swing = f.stand = null; f.may = 1; delete f.spot; delete f.meant; }
    this.look();
    this.home.yaw = meanYaw(this.legs.map((l) => this.feet.get(l.name).yaw), this.yaw);
  }

  // ---- what am I made of -------------------------------------------------------------------------

  look(first = false) {
    const { machine, power } = this, model = this.model = new Model(machine).read();
    this.loose = machine.links.reduce((k, l) => k + (l.loose ? 1 : 0), 0);
    if (first) {
      const { legs, hands } = anatomy(model);
      this.legs = legs; this.hands = hands;
      for (const l of [...legs, ...hands]) l.ids = l.chain.map((i) => model.links[i].link.id);
    } else {
      const at = new Map(model.links.map(({ link }, i) => [link.id, i])), still = (list) => list.map((l) => { const chain = l.ids.map((id) => at.get(id)); return chain.includes(undefined) ? (this.say(`${l.name} is gone`), null) : { ...l, chain, piece: chain.at(-1) }; }).filter(Boolean);
      this.legs = still(this.legs); this.hands = still(this.hands);
    }
    const { links } = model, { legs } = this;
    // the pelvis: the last piece that all legs hang on
    let root = 0;
    while (legs.length && legs[0].chain.indexOf(root) + 1 < legs[0].chain.length) { const next = legs[0].chain[root ? legs[0].chain.indexOf(root) + 1 : 0]; if (!legs.every((l) => l.chain.includes(next)) || legs.length < 2) break; root = next; }
    this.root = root;
    this.up2root = [...model.paths[root]].reverse();                                                 // joints between the trunk and the pelvis: a waist
    const drives = machine.robot.drives;
    this.rams = links.map(({ link }, i) => { const d = i ? drives.find((x) => x.to === link.index && power.oil?.movers.some((m) => m.item === x.from)) : null; return d ? new Ram(power, d, link, i) : null; });
    this.motors = links.map(({ link }) => power.servos?.find((s) => s.link === link.index && s.torque) ?? null);
    this.limits = links.slice(1).map(({ link }, j) => this.rams[j + 1]?.ends(model.q[j]) ?? link.def.limits ?? [-1e3, 1e3]);
    this.reach = new Reach(model, this.limits);
    this.legOf = new Map();
    for (const l of legs) {
      l.own = l.chain.slice(root ? l.chain.indexOf(root) + 1 : 0);
      l.below = l.own.map((_, k) => l.own.slice(k));
      const xs = l.corners.map((c) => c[0]), ys = l.corners.map((c) => c[1]);
      l.long = max(...xs) - min(...xs); l.wide = max(...ys) - min(...ys);
      l.round = l.tip ? max(...l.tip.map((p) => hypot(p[0] - l.corners[0][0], p[1] - l.corners[0][1]))) : 0;
      l.flat = flatSole(l, l.own); l.twists = twisting(l.own, links);
      for (const i of l.own) this.legOf.set(i, l);
    }
    this.turns = legs.length > 0 && legs.every((l) => l.twists || !l.flat);                           // can the legs turn the pelvis over the floor
    this.waist = this.up2root.find((i) => abs(links[i].axis[2]) > 0.7) ?? null;
    if (first) this.feet = new Map(legs.map((l) => [l.name, { on: true, N: 0, share: 1 / legs.length, may: 1 }]));
    for (const n of [...this.feet.keys()]) if (!legs.some((l) => l.name === n)) this.feet.delete(n);
    this.floor0 ??= legs.length ? min(...legs.map((l) => l.home[2])) : 0;
    const hip = legs.length ? mul(legs.reduce((s, l) => add(s, l.hip), [0, 0, 0]), 1 / legs.length) : [0, 0, 0];
    this.hipAt = [hip[0], hip[1], hip[2]];                                                           // the point the pelvis is turned about, of the drawing
    this.hipHigh = hip[2] - this.floor0;
    this.mid = legs.length ? mul(legs.reduce((s, l) => add(s, l.home), [0, 0, 0]), 1 / legs.length) : [0, 0, 0];
    for (const l of legs) l.spot = [l.home[0] - this.mid[0], l.home[1] - this.mid[1]];
    this.sense();
    this.q0 = new Float64Array(model.n);
    this.plan = null;
    this.q = Float64Array.from(model.q);                                                             // the pose it means to have
    this.hold = Float64Array.from(model.q);
    if (first) {
      this.h0 = model.com[2] - this.ground;
      this.w0 = sqrt(GRAVITY / max(this.h0, 0.05));
      this.home = { yaw: meanYaw(legs.map((l) => this.feet.get(l.name).yaw), this.yaw) };
      this.facts = this.factsOf();
    }
    this.lay = { p: links[root].body.pos, r: links[root].body.rot };
    this.dead = new Map();
    this.ref ??= { c: [model.com[0], model.com[1]], v: [0, 0], a: [0, 0], path: null };
    if (!first) { this.ref = { c: [model.com[0], model.com[1]], v: [0, 0], a: [0, 0], path: null }; if (this.mode === 'walk' || this.mode === 'catch') this.mode = 'stand'; }
    this.low = this.lowAsked = this.sink = 0;
    this.trim = [0, 0];
    this.trail = null;
  }

  factsOf() {
    const { model, legs, hands, rams } = this, joints = {};
    model.links.forEach(({ link }, i) => {
      if (!i) return;
      const r = rams[i], [lo, hi] = this.limits[i - 1], some = [0, 1, 2, 3, 4].map((k) => (link.def.limits ? lo + ((hi - lo) * k) / 4 : 0));
      joints[link.id] = r ? { lo, hi, oil: true, drive: r.id, Nm: min(...some.map((q) => min(r.most(q, 1), r.most(q, -1)))), rate: min(...some.map((q) => r.rate(q))) } : { lo, hi, Nm: 0, rate: 0 };
    });
    return {
      mass: model.mass, height: this.h0, hip: this.hipHigh, k: this.hipHigh / 0.905, joints, oil: { most: this.pumps().reduce((s, p) => s + (p.D * (3000 * PI)) / 30 * 1000, 0) },
      legs: legs.map((l) => ({ name: l.name, chain: l.ids, sole: l.corners, home: l.home, flat: l.flat })), turns: this.turns ? 'legs' : this.waist ? 'waist' : null,
      hands: Object.fromEntries(hands.map((h) => [h.name, { shoulder: h.shoulder, reach: h.reach, chain: h.ids }])),
    };
  }

  pumps() { return this.power.oil?.pumps ?? []; }

  // ---- one step of the engine --------------------------------------------------------------------

  /** Before every step of the engine. Gives torques for electric joints, as Mech does; what goes to valves and engine is in `levers`. */
  step(dt) {
    this.time += dt;
    if (this.machine.build !== this.model.build || this.machine.links.reduce((k, l) => k + (l.loose ? 1 : 0), 0) !== this.loose) this.look();
    if (this.count++ % EVERY === 0) this.think(dt * EVERY);
    return this.joints;
  }

  think(dt) {
    const want = this.want ?? {};
    this.model.read();
    this.sense(dt);
    record(this, dt);
    this.levers0 = this.levers;
    this.levers = {};
    this.joints = {};
    this.engines(dt, want);
    if (!this.legs.length || want.limp) { this.mode = 'off'; drop(this, dt); return; }
    this.judge(dt, want);
    this.findDead();
    if (this.mode !== 'fall' && this.mode !== 'down') { this.lead(dt, want); this.carry(dt, want); }
    this.arms(dt, want);
    // A joint in the pilot's own hands: no order from here, and it is held afterwards where he left it
    for (const id in want.motors ?? {}) { const i = this.model.links.findIndex((l) => l.link.id === id); if (i > 0) { this.hold[i - 1] = this.model.q[i - 1]; if (this.rams[i]) delete this.levers[this.rams[i].id]; else delete this.joints[this.model.links[i].link.index]; } }
  }

  /** What its own gyro, gauges and encoders tell it. */
  sense(dt = 0) {
    const { model } = this, frame = model.links[0].body, hip = model.links[this.root].body;
    this.yaw = atan2(frame.rot[3], frame.rot[0]);
    this.up = frame.rot[8];
    let ground = 0, n = 0;
    for (const leg of this.legs) {
      const { body } = model.links[leg.piece], f = this.feet.get(leg.name);
      f.at = body.toWorld(leg.home);
      f.vel = body.velocityAt(f.at);
      f.yaw = leg.flat ? atan2(body.rot[3], body.rot[0]) : atan2(hip.rot[3], hip.rot[0]);
      f.corners = leg.corners.map((c) => body.toWorld(c));
      f.low = min(...f.corners.map((c) => c[2]));
      if (!f.swing) { ground += f.low; n++; }
    }
    this.ground = n ? ground / n : this.ground ?? 0;
    this.props = this.standsOn();
    this.w = sqrt(GRAVITY / max(0.4 * (this.h0 ?? 1), model.com[2] - this.ground));
    const v = [model.vel[0], model.vel[1]];
    if (dt) this.acc = mix(this.acc ?? [0, 0], [(v[0] - this.was[0]) / dt, (v[1] - this.was[1]) / dt], 1 - exp(-dt / T.soft));
    this.was = v;
    // where the weight will be when an order given now does something
    const a = this.acc ?? [0, 0];
    this.soon = { c: [0, 1].map((k) => model.com[k] + v[k] * T.late + 0.5 * a[k] * T.late * T.late), v: [0, 1].map((k) => v[k] + a[k] * T.late) };
    this.capture = [0, 1].map((k) => model.com[k] + v[k] / this.w);
  }

  /**
   * What else of it touches the floor, outlines and all: [{ h, corners }]. Anything that is no leg can be one: a tail let down behind it, a stabiliser, a bucket it
   * leans on. h.clear: m between its lowest corner and the floor.
   */
  standsOn() {
    const { model } = this, out = [];
    for (const h of this.hands ?? []) {
      const l = model.links[h.piece];
      if (!l) continue;
      h.tips ??= spread(pointsOf(l.link));
      const at = h.tips.map((p) => l.body.toWorld(p)), low = min(...at.map((p) => p[2]));
      h.clear = low - this.ground;
      h.touch = h.clear < 0.02 ? (h.touch ?? 0) + 1 : 0;
      if (h.touch > 2) out.push({ h, corners: at.filter((p) => p[2] < low + 0.012) });
    }
    if (out.length) this.leant = this.time;
    return out;
  }

  /** N with which something from outside pushes the whole machine sideways: what its weight does, less what the floor does to its feet by the gauges of its rams. */
  pushed(dt, floor) {
    for (const x of this.props) { const f = this.leans3(x, this.model.mass * GRAVITY - floor[2]); if (f) { floor[0] += f[0]; floor[1] += f[1]; } }
    const p = this.push ??= [0, 0], sure = floor && !this.plan && this.mode !== 'fall' && this.mode !== 'down', k = 1 - exp(-dt / 0.15);
    for (const e of [0, 1]) p[e] += ((sure ? this.model.mass * (this.acc?.[e] ?? 0) - floor[e] : 0) - p[e]) * k;
    const N = hypot(...p), much = N / (this.model.mass * GRAVITY);
    // How much of what its stance can hold against it that is: N times the height of the hands, against its weight times the way to the edge on the far side. Whoever leans on somebody with an
    // arm or strikes and goes on pressing is pushed just as hard himself; past half of it arms and waist let go
    const c = this.model.com, u = [p[0] / max(N, 1), p[1] / max(N, 1)], z = max(c[2], ...this.hands.map((h) => (h.touch ? 0 : h.now?.[2] ?? 0))) - this.ground;
    const room = max(0.05, ...[...this.legs.filter((l) => !this.feet.get(l.name).swing).flatMap((l) => this.feet.get(l.name).corners), ...this.props.flatMap((x) => x.corners)].map((q) => (q[0] - c[0]) * u[0] + (q[1] - c[1]) * u[1]));
    const tips = (N * z) / (this.model.mass * GRAVITY * room); this.eases = sure && tips > (this.eases ? 0.3 : 0.5);
    if (much > 0.12) { this.pressed = { t: this.time, since: this.pressed && this.time - this.pressed.t < 0.3 ? this.pressed.since : this.time, N: max(N, this.pressed && this.time - this.pressed.t < 0.3 ? this.pressed.N : 0) }; }
  }

  /** N sideways that the floor gives a prop: up it gives what the feet do not carry, and the gauge of its ram says how the two go together. */
  leans3({ h, corners }, up) {
    const { model } = this, i = h.chain.findLast((k) => this.rams[k] && !this.up2root.includes(k)), l = model.links[h.piece];
    if (i === undefined || !l) return null;
    const a = [model.ax[3 * i], model.ax[3 * i + 1], model.ax[3 * i + 2]], o = [model.p[3 * i], model.p[3 * i + 1], model.p[3 * i + 2]], c = mul(corners.reduce(add, [0, 0, 0]), 1 / corners.length), x = sub(c, o), v = cross(a, x), d = hypot(x[0], x[1]);
    if (d < 0.1) return null;
    const u = [x[0] / d, x[1] / d], along = v[0] * u[0] + v[1] * u[1], own = cross(a, sub(l.body.com ?? c, o))[2] * l.body.mass * GRAVITY;
    if (abs(along) < 0.2) return null;
    const N = max(0, up), S = clamp((-(this.rams[i].load(model.q[i - 1]) - own) - v[2] * N) / along, -N, N);
    return [S * u[0], S * u[1]];
  }

  judge(dt, want) {
    const floor = [0, 0, 0];
    for (const l of this.legs) { const f = this.feet.get(l.name), felt = this.feel(l); f.felt = (f.felt ?? 0) + (felt[2] - (f.felt ?? 0)) * (1 - exp(-dt / 0.03)); floor[0] += felt[0]; floor[1] += felt[1]; floor[2] += felt[2]; }
    this.pushed(dt, floor);
    const high = this.model.com[2] - this.ground, lying = this.up < 0.77 || high < 0.55 * this.h0;
    this.tilted = lying ? (this.tilted ?? 0) + dt : 0;
    if (this.tilted > 0.1 && this.mode !== 'fall' && this.mode !== 'down') { this.mode = 'fall'; this.since = this.time; this.plan = null; for (const f of this.feet.values()) f.swing = null; if (this.sits) this.say('it sits, everything is shut'); else this.lies(); }
    if (this.mode === 'fall' && this.time - this.since > 0.6 && length(this.model.vel) < 0.15) this.mode = 'down';
    if (this.mode === 'down' && this.up > 0.9 && high > 0.7 * this.h0) { this.mode = 'stand'; this.look(); }
    if (this.mode === 'down' && want.up) this.say(`it weighs ${Math.round(this.model.mass)} kg and knows no way to get up with these arms and legs`);
  }

  /** It goes down. Whoever was pushed over says so, with how hard: a push that lasts is no blow, and nobody would find a cause. */
  lies() {
    const { pressed } = this;
    fell(this);
    if (pressed && this.time - pressed.t < 1.5 && this.why && !['blow', 'recoil'].includes(this.why.whose) && !/engine had stopped/.test(this.why.text)) {
      this.why = { ...this.why, whose: 'blow', text: `it was pushed or pulled over: ${Math.round(pressed.N / 100) / 10} kN against ${Math.round(this.model.mass)} kg, for ${Math.max(0.1, Math.round((pressed.t - pressed.since) * 10) / 10)} s` };
      this.say(`fell: ${this.why.text}`);
    }
  }

  // ---- engine and pumps --------------------------------------------------------------------------

  /** Runs the engine as fast as the oil is needed: slowly while it stands and holds nothing up, so that an arm that is told something has oil at once. The pedal follows the needle. */
  engines(dt, want) {
    // Arms and waist need oil too: on two legs that stand with everything shut a blow came out of a pump at idle, with a third of the speed. An order for them counts, and what still moves
    if (this.rams.some((r) => r && !this.legOf.has(r.i) && abs(this.levers0?.[r.id] ?? 0) > 0.05)) this.reached = this.time;
    const list = this.power.engines?.units ?? [], busy = (!this.shut || want.hands || want.joints || this.time - (this.reached ?? -9) < 1.5) && this.mode !== 'down' && this.mode !== 'fall';
    let runs = !list.length;
    for (const u of list) {
      const { engine } = u, fast = T.revs * (engine.top ?? 5000), aim = max(want.throttle !== undefined ? want.throttle * fast : 0, busy ? fast : 1300);
      u.gas = clamp((u.gas ?? 0.2) + dt * 0.0012 * (aim - engine.rpm), 0, 1);
      this.levers[u.id] = engine.diesel ? clamp(aim / engine.top, 0, 1) : clamp(u.gas + 0.0011 * (aim - engine.rpm), 0.02, 1);
      if (engine.on) runs = true;
      // Full gas and still not half of the speed asked for: what hangs on it is too much for it. That is the build, and the builder should know
      u.lugs = busy && engine.on && u.gas > 0.95 && engine.rpm < 0.55 * fast ? (u.lugs ?? 0) + dt : 0;
      if (u.lugs > 1 && !u.lugTold) { u.lugTold = true; this.say(`${u.id} is at full gas and only makes ${Math.round(engine.rpm)} of ${Math.round(fast)} rpm: its pumps take more than it has. Turned more slowly, or smaller, they would let it breathe`); }
      if (engine.on !== u.told) { if (u.told !== undefined) this.say(engine.on ? `${u.id} runs` : `${u.id} has stopped: everything is shut, it stands as it stood and waits`); u.told = engine.on; }
    }
    this.runs = runs;
    // m3/s that every pump gives at the speed it has now
    this.gives = new Map(this.pumps().map((p) => [p, p.piston ? p.D * max(0, p.piston.v) * 0.95 : 0]));
    if (!this.runs && !this.off) this.off = { at: this.model.com.slice(0, 2), t: this.time, told: false }; else if (this.runs) this.off = null;
    if (this.off && !this.off.told && this.mode !== 'down' && this.mode !== 'fall') this.leans();
  }

  findDead() {
    if (this.count % 40 > EVERY) return;
    for (const r of this.rams) {
      if (!r) continue;
      const why = r.why, stopped = why && /^nothing turns|^there is no oil|sucks air/.test(why);
      if (why && !stopped && !this.dead.has(r.id)) { this.dead.set(r.id, why); r.dry = 0; r.q0 = this.model.q[r.i - 1]; this.say(`${r.id} does not answer: ${why}`); }
      if (!why && this.dead.has(r.id)) this.dead.delete(r.id);
      // The pump at its limit and the ram does not go: the pilot hears why
      const { bank } = r, y = this.levers0?.[r.id] ?? 0, w = abs(this.model.w[r.i - 1]);
      r.held = bank && abs(y) > 0.25 && this.oil(bank.P) > 0.95 * bank.bar && w < 0.15 * abs(y) * r.rate(this.model.q[r.i - 1]) ? (r.held ?? 0) + 1 : 0;
      if (r.held === 3) this.say(`${r.id} gets no further: ${Math.round(bank.bar / BAR)} bar is all the relief valve lets through, and the load is bigger than that`);
      // What does not answer may still hold: its oil is locked in, and a ram that happens to carry nothing shows nothing either. Lame is a leg whose ram
      // shows nothing and has lost its own hose, or gives way
      if (this.legOf.has(r.i) && this.dead.has(r.id)) { r.dry = max(r.port(r.m.a), r.port(r.m.b)) < 3 * BAR && (/from a valve to/.test(why ?? '') || abs(this.model.q[r.i - 1] - r.q0) > 0.03) ? (r.dry ?? 0) + 1 : 0; if (r.dry > 1 || /come apart|is gone/.test(why ?? '')) this.lame = this.legOf.get(r.i); }
    }
    if (this.lame && !this.lame.own.some((i) => this.rams[i] && this.dead.has(this.rams[i].id))) this.lame = null;
  }

  oil(x) { return x === undefined ? 0 : this.power.oil.net.p[x]; }

  // ---- where the weight and the feet should go: a plan that has a clock of its own -----------------

  /** The outline of the soles that may carry, `less` metres smaller all round. */
  outline(legs, less = 0) {
    if (less === EDGE && !legs.some((l) => l.flat)) less *= 0.4;
    const corners = legs.flatMap((l) => { const f = this.feet.get(l.name); return l.flat ? f.corners.map((c) => [c[0], c[1]]) : [[f.at[0], f.at[1]]]; });
    return shrink(hull2([...corners, ...(this.props ?? []).flatMap((p) => p.corners.map((c) => [c[0], c[1]]))]), less);
  }

  /** m from a place that are near enough for it: nobody makes two tonnes step on the spot for the last hand's breadth. */
  get near() { return 0.04 * this.hipHigh; }
  /** m/s it can go at best: one step of its reach in the time a step takes. */
  top() { return (this.stride() / this.beat()) * 0.9; }
  /** What it goes when nobody says how fast: all it has. On oil a short step takes as long as a long one (the weight has to go over first), so less only means less way: 0.20 m in 9 s at 0.6 of it, 0.44 at all of it. */
  cruise() { return this.top(); }
  stride() { return (this.legs.length > 2 ? T.four : 0.3) * this.long; }
  /** m from the hips to the feet: down for legs that stand under it, out for legs that sprawl. */
  get long() { return max(this.hipHigh, ...this.legs.map((l) => hypot(l.home[0] - l.hip[0], l.home[1] - l.hip[1]))); }
  beat() { return (this.legs.length > 2 ? 1.5 : 2.1) / this.pace; }

  /** Moves the reference of the weight to c1 in T seconds of the clock, from what it does now, without a jerk. */
  send(c1, T, v1 = [0, 0]) {
    const { c, v, a } = this.ref;
    this.ref.path = { t: 0, T, parts: [{ t: 0, T, k: [0, 1].map((i) => quintic(c[i], v[i], a[i], c1[i], v1[i], 0, T)) }], to: c1 };
  }

  /** The same for a whole shift, on the times swiftest() found: it sets off hard, goes along evenly, and stops as softly as the sole it comes to rest on asks. */
  goes3(c1, how) {
    if (!how.V) { this.send(c1, how.T); return; }
    const { c, v, a } = this.ref, { u, V, T1, T2 } = how, l = hypot(c1[0] - c[0], c1[1] - c[1]), at = (s) => [c[0] + u[0] * s, c[1] + u[1] * s], v1 = mul2(u, V), s1 = 0.5 * V * T1, s2 = l - 0.5 * V * T2, Tc = max(0, (s2 - s1) / V);
    const leg = (t, T, x0, w0, a0, x1, w1) => ({ t, T, k: [0, 1].map((i) => quintic(x0[i], w0[i], a0[i], x1[i], w1[i], 0, T)) });
    this.ref.path = { t: 0, T: T1 + Tc + T2, to: c1, parts: [leg(0, T1, c, v, a, at(s1), v1), ...(Tc > 1e-3 ? [leg(T1, Tc, at(s1), v1, [0, 0], at(s2), v1)] : []), leg(T1 + Tc, T2, at(s2), v1, [0, 0], c1, [0, 0])] };
  }

  /** m/s at which the weight may go along u: what the pumps give at working speed, shared among the rams that have to move for it, with some to spare. */
  oilSpeed(u) {
    if (!this.unit) return 0.4;
    const need = new Map(), engine = this.power.engines?.units[0]?.engine, faster = engine ? (T.revs * (engine.top ?? 5000)) / max(600, engine.rpm) : 1;
    for (const l of this.legs) for (const i of l.own) { const r = this.rams[i], q = this.model.q[i - 1]; if (r?.bank) for (const p of r.bank.pumps) need.set(p, (need.get(p) ?? 0) + r.uses(q, u[0] * this.unit[0][i - 1] + u[1] * this.unit[1][i - 1]) / r.bank.pumps.length); }
    let v = 0.6;
    for (const [p, much] of need) v = min(v, (T.oil * (this.gives.get(p) || 0) * faster) / max(1e-9, much));
    return max(0.05, v);
  }

  /** s that a shift of the weight takes, so that the floor can push it that way from inside the soles and the oil is enough for it. */
  timeFor(from, to, legs, end) {
    const d = [to[0] - from[0], to[1] - from[1]], l = hypot(...d);
    if (l < 0.005) return 0.3;
    const u = mul2(d, 1 / l), back = ray(this.outline(legs, EDGE), from, [-u[0], -u[1]]), ahead = ray(this.outline(end, 0.5 * EDGE), to, u), room = max(0.04, min(back, ahead));
    return max(0.5, sqrt((5.8 * l) / (0.6 * this.w * this.w * room)), (1.875 * l) / this.oilSpeed(u)) / min(1, this.pace);
  }

  /**
   * The same shift, set off and stopped each with the room there is for it: between two feet the floor pushes it off from the far sole, a whole stance away, and only
   * the stop has to come out of the one sole it ends on. Alike at both ends it would set off as gingerly as it has to stop. → { T, V m/s in between, T1, T2 s, u }
   */
  swiftest(from, to, legs, end) {
    const even = { T: this.timeFor(from, to, legs, end) }, d = [to[0] - from[0], to[1] - from[1]], l = hypot(...d);
    if (l < 0.05 || !T.push) return even;
    const u = mul2(d, 1 / l), firm = 0.6 * this.w * this.w, back = clamp(ray(this.outline(legs, EDGE), from, [-u[0], -u[1]]), 0.04, 0.25), ahead = clamp(ray(this.outline(end, 0.5 * EDGE), to, u), 0.04, 0.25), a1 = firm * back, a2 = firm * ahead, slow = 0.75 * (1 / a1 + 1 / a2);
    const V = min(this.oilSpeed(u), sqrt(l / slow)) * min(1, this.pace), T1 = (1.5 * V) / a1, T2 = (1.5 * V) / a2, long = T1 + T2 + max(0, l - slow * V * V) / V;
    return long < even.T - 0.05 ? { T: max(0.5, long), V, T1, T2, u } : even;
  }

  lead(dt, want) {
    const { legs, feet, ref, home } = this, hips = want.hips ?? {}, on = legs.filter((l) => !feet.get(l.name).swing);
    this.margin = inside(this.outline(on), this.capture);
    // the pace that is asked for, in the heading of the pelvis
    let v = [0, 0], spin = 0;
    const heading = this.waist !== null ? wrap(this.yaw - home.yaw) : 0;                              // the trunk looks elsewhere than the legs
    if (want.go) { v = turned(want.go.v ?? [0, 0], heading); spin = want.go.w ?? 0; }
    else if (want.at) { const m = this.centre(), e = turned([want.at[0] - m[0], want.at[1] - m[1]], -home.yaw), d = hypot(...e); if (d > 0.12) v = mul2(e, min(1, 1.2 * this.top() / d)); }
    if (!want.go && want.yaw !== undefined) spin = clamp(2 * wrap(want.yaw - (this.turns ? home.yaw : this.yaw)), -0.5, 0.5) * (abs(wrap(want.yaw - (this.turns ? home.yaw : this.yaw))) > 0.05);
    if (abs(spin) > 0.02 && !this.turns) { if (this.waist === null) this.say('it cannot turn: no joint of its legs turns about the upright, and it has no waist'); else this.twist = this.ends(this.waist, -spin * sign(this.model.links[this.waist].axis[2])) ? 0 : clamp(spin, -0.7, 0.7); spin = 0; } else this.twist = 0;
    this.pull = { v, spin, far: want.go?.far };
    const fast = hypot(...v) + abs(spin) * 0.5, rises = fast > (this.fast ?? 0) + 1e-3, wants = hypot(...v) > 0.03 || abs(spin) > 0.03;
    this.fast = fast;
    this.lowWish = clamp(hips.height ?? 0, -0.35 * this.hipHigh, 0.01 * this.hipHigh);
    if (!this.plan && !wants) { this.stoop = 0; if (this.lifts && this.time - this.lifts > 0.5) this.lifts = 0; } else if (this.lifts) this.lifts = this.time;
    this.lowAsked = min(this.lowWish, this.stoop ?? 0);
    if (this.lame && !this.sits) { this.sits = true; this.say(`${this.lame.name} is lame. It locks what is left, puts its weight on the other side and goes down`); this.plan = null; }
    const stuck = !this.lame && !this.sits && legs.some((l) => l.own.some((i) => this.rams[i] && this.dead.has(this.rams[i].id)));
    if (stuck && !this.stuck && legs.every((l) => !feet.get(l.name).swing)) { this.stuck = true; this.plan = null; ref.path = null; ref.c = [this.model.com[0], this.model.com[1]]; ref.v = [0, 0]; ref.a = [0, 0]; for (const l of legs) feet.get(l.name).may = 1; this.say('it cannot walk like that. What does not answer still holds: it stands with everything shut'); }
    if (!stuck) this.stuck = false;
    if (this.stuck) { this.mode = 'stand'; this.shut = true; this.advance(dt, 0); return; }
    if (!this.runs) { this.advance(dt, 0); return; }                                                  // no oil: the clock stands still

    this.settle(dt);
    this.slide(dt);
    if (this.struck(dt, want)) { this.advance(dt, 0); return; }
    if (this.sits) this.sit(dt);
    else if (!this.plan) {
      this.mode = 'stand';
      const square = this.square();                                                                    // on a prop it stands as it stands: nobody takes that up to put a foot straight
      if (this.margin < -0.01 && this.rescue(want)) { /* a step to save itself */ }
      else if ((wants || (square > 0.06 && this.time - (this.leant ?? -9) > 2)) && legs.length > 1 && this.ready() && this.time > (this.pause ?? 0)) { if (!this.steady()) this.stay(want); else if (this.freed() && !(wants && rises)) this.nextStep(wants); }
      else this.stay(want);
    } else this.goOn(dt, want);
    this.advance(dt, this.clock);
  }

  /**
   * Does it stand as it means to? After a save, a blow or a hard landing its knees are bent further than that and it sways: whoever takes a foot off the floor then puts it all on a bent knee, which no
   * ram holds. So it stretches first, and then goes on. After three seconds it goes as it stands: perhaps that is all its rams give.
   */
  steady() {
    if (this.astray < T.astray && hypot(this.model.vel[0], this.model.vel[1]) < 0.15) { this.sways = null; return true; }
    return this.time - (this.sways ??= this.time) > 3;
  }

  /** Is joint i at its stop on that side? Nobody goes on pushing there. */
  ends(i, way) { const q = this.model.q[i - 1], [lo, hi] = this.limits[i - 1]; return way > 0 ? q > hi - 0.03 : q < lo + 0.03; }

  /** Nobody walks away from a prop that stands on the floor: it goes up first, and stays up as long as the walk lasts (arms() does it). */
  freed() {
    if (!this.props.length && !(this.lifts && this.hands.some((h) => h.lifted && h.clear < 0.06))) return true;
    this.lifts = this.time;
    for (const { h } of this.props) if (!h.lifted) { h.lifted = true; this.say(`${h.name} stands on the floor: it goes up before the first step`); }
    return false;
  }

  centre() { const s = this.legs.map((l) => this.feet.get(l.name)); return [0, 1].map((k) => s.reduce((a, f) => a + f.at[k], 0) / s.length); }
  /** Where the middle of the stance would be if this foot stood in its place. */
  virtual(l) { const f = this.feet.get(l.name), o = turned(f.spot ?? l.spot, this.legs.length > 2 || !l.twists ? this.home.yaw : f.yaw); return [f.at[0] - o[0], f.at[1] - o[1]]; }
  /** How far the feet are from the stance they were drawn in. */
  square() { const m = this.legs.map((l) => this.virtual(l)); return max(...m.map((a) => max(...m.map((b) => hypot(a[0] - b[0], a[1] - b[1]))))); }
  ready() { return this.legs.every((l) => !l.own.some((i) => this.rams[i] && this.dead.has(this.rams[i].id))); }

  /** Standing: the weight over the middle of the feet, or where the pilot leans it. */
  stay(want) {
    const { ref, legs } = this, hips = want.hips ?? {}, m = this.centre(), lean = turned([hips.forward ?? 0, hips.left ?? 0], this.home.yaw), brace = this.brace(want);
    // Somebody pushes: the weight goes to meet it, as far as brings the floor's answer back into the middle of the feet
    const g = this.model.mass * GRAVITY, much = hypot(...this.push), k = much > 0.05 * g && !this.props.length ? (0.8 * (this.model.com[2] - this.ground) * (1 - (0.05 * g) / much)) / g : 0, against = [-k * this.push[0], -k * this.push[1]];
    const to = nearest(this.outline(legs, 0.1), [m[0] + lean[0] + brace[0] + this.lie[0] + against[0], m[1] + lean[1] + brace[1] + this.lie[1] + against[1]]), now = ref.path?.to ?? ref.c;
    if (hypot(to[0] - now[0], to[1] - now[1]) > (hypot(...lean) + hypot(...brace) > 0 ? 0.01 : 0.04)) this.send(to, max(brace.quick || k ? 0.35 : 0.8, this.timeFor(ref.c, to, legs, legs)));
    if (!ref.path && hypot(to[0] - ref.c[0], to[1] - ref.c[1]) > 0.05) this.send(to, 1.2);
  }

  /** The weight as it was drawn over the feet: a machine is rarely heavy just in the middle. */
  get lie() { return [0, 0]; }

  /** It leans into a blow: whoever strikes is pushed back, and a ram pushes harder than it weighs. */
  brace(want) {
    let b = [0, 0];
    const hard = this.hands.filter((h) => (want.hands?.[h.name]?.hard ?? 0) >= 0.8 && want.hands[h.name].at);
    for (const h of hard) { const from = this.model.links[0].body.toWorld(h.shoulder), d = sub(want.hands[h.name].at, from), l = hypot(d[0], d[1]); if (l > 0.05) b = [b[0] + d[0] / l, b[1] + d[1] / l]; }
    const l = hypot(...b), out = l > 0 ? mul2(b, 0.09 * this.h0 / l) : [0, 0];
    if (hard.length) out.quick = true;
    return out;
  }

  /**
   * How far the pelvis leans over the foot the weight goes to, radians about its own length, for a weight over c and feet at these places. On one leg the hip carries all the rest by the way that
   * hangs beside it. Where its ram has not got that much the pelvis sinks to the side of the foot in the air, which then comes down too early and too far in. So it leans the other way before that,
   * as far as that hip was seen to give way: the way gets shorter, and the foot in the air has room below it
   */
  sway(c, places) {
    if (this.legs.length !== 2 || !this.gives2) return 0;
    const out = dot2(sub2(c, mean2(places)), turned([0, 1], this.home.yaw)), l = this.legs.find((x) => sign(x.spot[1]) === sign(out));
    return -clamp((this.gives2.get(l?.name) ?? 0) * out, -0.12, 0.12);
  }

  /** On one foot, late in the swing: how far the hip that carries has given way, radians. What it leans the next time grows with that, and goes back when it is not needed. */
  sinks(rot) {
    const p = this.plan, l = p?.others[0], x = [rot[0], rot[3], rot[6]];
    if (this.legs.length !== 2 || p?.phase !== 'swing' || p.quick || p.seen || p.t < 0.6 * p.T) return;
    p.seen = true;
    const sag = sign(l.spot[1]) * dot(twist3(this.model.links[this.root].body.rot, rot), x), all = this.gives2 ??= new Map(), was = all.get(l.name) ?? 0;
    all.set(l.name, clamp(was + (sag > 0.03 ? 3 * (sag - 0.03) : -0.03), 0, 0.45));
  }

  /** Can the legs do that: the weight over c with the feet there? As its joints and lengths are, two degrees short of their ends. */
  fits(c, feet, low = this.low, yaw = this.pelvisYaw()) {
    const q = this.tried ??= new Float64Array(this.model.n), lay = {}, was = this.miss, high = this.ground + this.hipHigh + low;
    q.set(this.model.q);
    const goals = this.legs.map((l) => { const f = this.feet.get(l.name), o = feet[l.name]; return { leg: l, p: o?.p ?? (f.stand?.p ?? f.at), yaw: o?.yaw ?? f.yaw }; });
    const rot = matMul(yawed(yaw), tilt(0, this.sway(c, goals.map((g) => g.p))));
    for (let k = 0; k < 4; k++) this.solvePose(goals, rot, high, c, q, lay, this.spare ?? 0.08);
    const ok = this.miss < 0.012;
    if (this.debug) console.log('fits', c.map((x) => x.toFixed(2)).join(), goals.map((g) => g.p.map((x) => x.toFixed(2)).join()).join(' | '), 'low', low.toFixed(2), 'miss', this.miss.toFixed(4), [...q].map((x) => (57.3 * x).toFixed(0)).join(' '));
    this.miss = was;
    return ok;
  }

  /** Is there room for this foot on its way to a place and at that place? Soles are wide, and a machine that steps on its own foot falls. */
  clears(l, to, yaw, others) {
    const f = this.feet.get(l.name), at = [f.at[0], f.at[1]], shape = f.corners.map((c) => [c[0] - at[0], c[1] - at[1]]), turn = wrap(yaw - f.yaw), gap = clamp(0.1 * l.wide, 0.015, 0.05);
    const sole = (k) => shape.map((c) => { const x = turned(c, turn * k); return [at[0] + (to[0] - at[0]) * k + x[0], at[1] + (to[1] - at[1]) * k + x[1]]; });
    return others.every((o) => {
      const there = this.feet.get(o.name).corners, now = apart(sole(0), there);
      const both = l.round + o.round;                                                                  // feet that stand on a tip have one corner, and stand around it
      return apart(sole(1), there) - both > gap && [0.25, 0.5, 0.75].every((k) => apart(sole(k), there) - both > min(gap, now - both) - 1e-3);
    });
  }

  /**
   * How far two feet come in under it for a walk, m each: as close as their soles pass each other with a hand's breadth between them. The weight has less far to go from one to the other, and
   * lies well inside the sole when it gets there. Standing they are as they were drawn.
   */
  narrow() {
    if (this.closer !== undefined) return this.closer;
    const [a, b] = this.legs, gap = a.flat && b.flat ? apart(a.corners, b.corners) : 0;
    return this.closer = clamp(0.5 * (gap - T.pass), 0, 0.25 * abs(a.spot[1] - b.spot[1]));
  }

  /**
   * One step on two feet. It begins with the weight at rest anywhere between them and ends the same way, so that it can stop after each:
   *   shift   the weight goes over the sole that stays, no further to that side than it is safe there, and lengthways near the middle of the sole: a little behind it, because in the
   *           swing it goes on to a little before it. Never to the front edge: from there nothing pushes it back, and the leg behind would have to be longer than it is
   *   swing   the other foot goes past and comes down one step ahead
   * The step is as long as the legs reach at three moments, each with the weight a hand's breadth further than meant: when the foot behind leaves the floor, when it comes down
   * in front, and when the next one leaves.
   */
  pair(wants) {
    const { legs, feet, home } = this, mids = legs.map((l) => this.virtual(l)), dir = turned(this.pull.v, home.yaw), pace = hypot(...dir), goes = wants && pace > 1e-3, u = goes ? mul2(dir, 1 / pace) : [0, 0], c = [this.model.com[0], this.model.com[1]];
    const spin = wants ? clamp(this.pull.spin * this.beat(), -0.22, 0.22) : 0, yaw0 = home.yaw, now = this.pelvisYaw();
    // The foot behind goes. Side by side: the one on the side it goes to, else the one the weight is further away from, and never the same one twice when there is nothing to choose
    const ahead = goes ? dot2(sub2(mids[0], mids[1]), u) : 0, side = goes ? dot2(turned(sub2(legs[0].spot, legs[1].spot), home.yaw), u) : 0, off = legs.map((l) => { const f = feet.get(l.name); return hypot(c[0] - f.at[0], c[1] - f.at[1]); });
    // Soles that lie on each other: the one that came last lies on top, and goes first, out to its side
    const caught = legs.every((l) => l.flat) && apart(feet.get(legs[0].name).corners, feet.get(legs[1].name).corners) < 0.01 ? legs.reduce((b, l, i) => ((feet.get(l.name).last ?? -9) > (feet.get(legs[b].name).last ?? -9) ? i : b), 0) : -1;
    const first = caught >= 0 ? caught : abs(ahead) > 0.05 ? (ahead > 0 ? 1 : 0) : abs(side) > 0.35 * hypot(...sub2(legs[0].spot, legs[1].spot)) ? (side > 0 ? 0 : 1) : abs(off[0] - off[1]) > 0.06 ? (off[0] > off[1] ? 0 : 1) : legs[0].name === this.lastFoot ? 1 : 0;
    const mean = mean2(mids), left = this.pull.far, why = [], turn = wrap(yaw0 + spin);
    // Legs reach far ahead and little to the side: a step askew gives up some of the way to the side rather than all of the way ahead, and the rest is made good from the next one on
    const e0 = [cos(yaw0), sin(yaw0)], n0 = [-e0[1], e0[0]], fore = mul2(e0, dot2(u, e0)), aside = mul2(n0, dot2(u, n0)), askew = min(hypot(...fore), hypot(...aside)) > 0.2;
    const ways = [1, 0.85, 0.7, 0.55, 0.4, 0.25, 0.15, 0].flatMap((part) => (askew && part ? [1, 0.6, 0.3, 0] : [1]).map((k) => { const way = mul2([fore[0] + k * aside[0], fore[1] + k * aside[1]], part); const on = dot2(way, u); return { way, on: on - 0.3 * hypot(way[0] - u[0] * on, way[1] - u[1] * on), whole: k === 1 }; })).sort((a, b) => b.on - a.on);
    let best = null;
    // As far inside the sole as its hips let the weight go: from the wide stance it was drawn in that is less than from the narrow one it walks in
    for (const [less, past0] of [[0.08, T.past], [0.06, 0.03], [0.05, 0.01]]) {
      for (const k of [first, 1 - first]) {
        if (caught >= 0 && k !== caught) continue;
        const l = legs[k], s = legs[1 - k], f = feet.get(l.name), g = feet.get(s.name), front = mids[1 - k], floor = this.ground + (l.home[2] - min(...l.corners.map((x) => x[2])));
        // what is left to go, from the foot that stays; the last two steps end side by side in the stance it was drawn in
        const rest = !goes ? 0 : left === undefined ? Infinity : max(0, dot2(sub2(mean, front), u) + left), most = goes ? min(this.stride(), pace * this.beat(), rest) : 0, own = dot2(sub2(front, mids[k]), u);
        // Where the weight lies over a sole: lengthways within `d` of its middle, where it is in that already, and to the side no further than it must
        const under = this.outline([s]), in1 = clamp(0.5 * deep(under), 0.04, less), lies = (sole, yaw, p, d, to) => { const e = [cos(yaw), sin(yaw)], mid = dot2(mean2(sole), e), x = dot2(p, e), at = to === undefined ? clamp(x, mid - d, mid + d) : mid + to * d; return nearest(shrink(sole, in1), [p[0] + e[0] * (at - x), p[1] + e[1] * (at - x)]); };
        for (const down of [0.02, 0.04, 0.06, 0.09, 0.12]) {                                         // it bends its knees for a longer step, but only when that gains more than it costs
          const low = min(this.lowWish, -down * this.hipHigh), worth = (L) => L - 1.5 * max(0, -low - 0.045);
          const lifted = new Map();
          for (const { way, on: part, whole } of ways) {
            const L = most * part;
            if ((goes && !spin && caught < 0 && own + L < 0.04) || (best && worth(L) <= best.worth)) break;
            const last = !goes || (whole && L >= rest - 1e-6), y = l.spot[1], spot = last ? l.spot : [l.spot[0], sign(y) * max(0, abs(y) - this.narrow())], o = turned(spot, turn), to = [front[0] + way[0] * most, front[1] + way[1] * most], foot = [to[0] + o[0], to[1] + o[1]];
            home.yaw = turn;
            const free = this.clears(l, foot, turn, [s]), e = [cos(g.yaw), sin(g.yaw)], d = max(0.04, 0.25 * L * abs(dot2(u, e))), over = lies(under, g.yaw, c, d), on = goes ? lies(under, g.yaw, over, d, clamp(3 * dot2(u, e), -1, 1)) : over;
            // the sole it comes down with, and where the weight goes for the step after this one
            const yaw1 = l.twists ? turn : now, there = hull2(l.corners.map((p) => { const x = turned([p[0] - l.home[0], p[1] - l.home[1]], yaw1); return [foot[0] + x[0], foot[1] + x[1]]; })), next = goes && !last ? lies(there, yaw1, on, d) : null;
            const past = (a, b) => { const x = sub2(b, a), n = hypot(...x); return n < 0.03 ? b : [b[0] + (x[0] * past0) / n, b[1] + (x[1] * past0) / n]; };
            const lands = { [l.name]: { p: [foot[0], foot[1], floor], yaw: turn } }, lifts = { [l.name]: { p: [f.at[0], f.at[1], f.at[2] + 0.03], yaw: f.yaw } }, leaves = { ...lands, [s.name]: { p: [g.at[0], g.at[1], g.at[2] + 0.03], yaw: g.yaw } };
            this.spare = less > 0.05 ? 0.05 : 0.03;
            const key = over.map((x) => x.toFixed(3)).join(), lifts1 = () => { if (!lifted.has(key)) lifted.set(key, this.fits(past(c, over), lifts, low, now) && this.fits(over, lifts, low, now)); return lifted.get(key); };
            const gets = !free ? 'room' : !lifts1() ? 'over' : !this.fits([on[0] + 0.03 * u[0], on[1] + 0.03 * u[1]], lands, low) || (next && !this.fits(past(on, next), leaves, low)) ? 'step' : null;
            home.yaw = yaw0;
            if (gets) { why.push({ l, s, gets, over, at: gets === 'room' ? [] : this.stops() }); continue; }
            best = { l, s, L, low, over, on, foot, to, spot, worth: worth(L) };
            break;
          }
        }
        if (best) break;
      }
      if (best) break;
    }
    // From where they really came down there may be no step: then from where they were sent to
    if (!best && legs.some((l) => { const f = feet.get(l.name); return f.spot && f.spot !== f.meant; })) { for (const l of legs) { const f = feet.get(l.name); if (f.spot) f.spot = f.meant; } this.pair(wants); return; }
    if (!best) { if (why.length) this.say(this.whyNot(why)); this.pause = this.time + 0.5; return; }
    const { l, s, over, on, to, foot, spot, L } = best, f = feet.get(l.name), how = this.swiftest(this.ref.c, over, legs, [s]);
    home.yaw = turn; this.stoop = best.low; this.asked = to;
    this.plan = { l, others: [s], phase: 'shift', t: 0, T: how.T, from: [...f.at], to: foot, mid: to, spot, yaw0: f.yaw, yaw1: turn, over, on, L, quick: false };
    this.goes3(over, how);
    this.mode = 'walk'; this.lastFoot = l.name;
    if (goes && !this.turns && abs(dot2(u, n0)) > 0.8 && (left ?? 1) > 0.5 && !this.sidles) { this.sidles = true; this.say(`it goes sideways, a hand's breadth a step: no joint of its legs turns them the way it is to go, and ${this.hipsOut()}`); }
  }

  /** How far the legs swing out to the side, in words. */
  hipsOut() { const out = this.legs.map((l) => { const i = l.own.find((j) => abs(this.model.links[j].axis[0]) > 0.7), [lo, hi] = i ? this.limits[i - 1] : [0, 0]; return i ? `${this.model.links[i].link.id} swings out ${Math.round(57.3 * min(-lo, hi))} degrees at most` : `${l.name} has no joint that swings out`; }); return out.join(', '); }

  /** The joints of the legs that stood at their ends in the last pose that was tried. */
  stops() { return this.legs.flatMap((l) => l.own).filter((i) => { const q = this.tried[i - 1], [lo, hi] = this.limits[i - 1], s = this.spare + 0.01; return q < lo + s || q > hi - s; }).map((i) => { const [lo, hi] = this.limits[i - 1], q = this.tried[i - 1]; return `${this.model.links[i].link.id} at ${Math.round(57.3 * (q < lo + this.spare + 0.01 ? lo : hi))} degrees`; }); }

  /** Why no step can be found, by the measure of the build that is in the way. */
  whyNot(why) {
    const w = why.findLast((x) => x.gets === 'step') ?? why.findLast((x) => x.gets === 'over') ?? why.at(-1), stops = words([...new Set(w.at ?? [])]);
    if (w.gets === 'room') return `${w.l.name} has no room that way: it would step on its own feet`;
    if (w.gets === 'over') return `${w.l.name} cannot leave the floor: for that the weight has to go ${Math.round(100 * hypot(...sub2(w.over, this.model.com)))} cm over ${w.s?.name ?? 'the feet that stay'}, and ${stops ? `${stops} ${w.at.length > 1 ? 'are' : 'is'} at the end of the way` : 'the legs are too short for it'}. Joints that go further, or feet closer together`;
    return `${w.l.name} does not reach any further that way: ${stops ? `${stops} ${w.at.length > 1 ? 'are' : 'is'} at the end of the way` : 'the legs are too short for it'}`;
  }

  /** The next foot, and where it goes: the feet follow each other round a stance that moves on. */
  nextStep(wants) {
    if (this.legs.length === 2) { this.pair(wants); return; }
    const { legs, feet, home } = this, beat = this.beat(), n = legs.length;
    const mids = legs.map((l) => this.virtual(l)), dir = turned(this.pull.v, home.yaw), pace = hypot(...dir), stride = min(this.stride(), pace * beat);
    const u = pace > 1e-3 ? mul2(dir, 1 / pace) : [0, 0];
    // the one that is furthest behind goes first; among equals the one that has waited longest
    const lead = legs.reduce((b, l, i) => { const x = dot2(mids[i], u) + 1e-3 * (feet.get(l.name).last ?? -9); return !b || x > b.x ? { x, i } : b; }, null);
    const mean = [0, 1].map((k) => mids.reduce((s, m) => s + m[k], 0) / n), front = wants && pace > 1e-3 ? mids[lead.i] : mean;
    const spin = wants ? clamp(this.pull.spin * beat, -0.22, 0.22) : 0;
    const key = (l, m, to) => (wants ? dot2(sub2(to, m), u) : hypot(...sub2(to, m))) * 4 + (this.time - (feet.get(l.name).last ?? -5 + 0.01 * legs.indexOf(l))) * 0.05 - (this.lastFoot === l.name ? 5 : 0) + (wants ? 0.02 * dot2(l.spot, turned(u, -home.yaw)) : 0);
    const c = this.model.com, sway = (l) => { const under = this.outline(legs.filter((x) => x !== l)), p = nearest(shrink(under, clamp(0.65 * deep(under), 0.06, l.flat ? T.room : 0.2)), [c[0], c[1]]); return hypot(p[0] - c[0], p[1] - c[1]); };
    const queue = legs.map((l, i) => ({ l, i, key: key(l, mids[i], front) - (wants ? T.shy * sway(l) : 0) })).sort((a, b) => b.key - a.key).slice(0, n > 2 ? n : 1);
    let l, others, to, foot, over, on, free4 = false, short = false;
    const why = [];
    this.asked = null;
    const yaw0 = home.yaw;
    // joints keep 4.6 degrees to their ends for the corrections on the way; a body whose joints do not have that much is asked again with 1.7
    seek: for (const spare of [0.08, 0.03]) for (const turn of queue) {                                                             // with more than two legs another one may go when the first in line cannot
    this.spare = spare;
    l = turn.l;
    others = legs.filter((x) => x !== l);
    const f = feet.get(l.name), floor = this.ground + (l.home[2] - min(...l.corners.map((c) => c[2])));
    // the weight goes over what stays: as little sideways as it needs, and half way along to where it is heading. The step is as long as the legs reach
    const under = this.outline(others), rooms = (l.flat ? [T.room, 0.085] : [0.2, T.tight]).map((x) => shrink(under, clamp(0.65 * deep(under), 0.06, x)));
    // the feet stay together: no step goes further ahead of the last one than the legs reach well
    const own = mids[turn.i], far = n > 2 && pace > 1e-3 ? min(...others.map((x) => dot2(sub2(mids[legs.indexOf(x)], front), u))) + T.spread * stride : Infinity;
    const ways = [1, 0.8, 0.62, 0.45, 0.3, 0.15, 0].map((s) => ({ s, to: [front[0] + u[0] * min(stride * s, far), front[1] + u[1] * min(stride * s, far)], spin: spin * s })).filter((w) => n === 2 || abs(w.spin) > 0.02 || dot2(sub2(w.to, own), u) > 0.05 || !wants);
    const all = [...(wants ? ways : [{ to: front, spin: 0 }]), { to: mix(own, front, 0.7), spin: 0, free: true }, { to: mix(own, front, 0.4), spin: 0, free: true }];
    // rather a shorter step with the weight well inside the sole than a long one with the weight near its edge
    for (const [room, way] of rooms.flatMap((room, r) => all.filter((x) => !T.deep || r || rooms.length < 2 || !(x.s < 0.45)).map((x) => [room, x])).sort(T.deep ? () => 0 : (a, b) => all.indexOf(a[1]) - all.indexOf(b[1]))) {
      to = way.to;
      home.yaw = wrap(yaw0 + way.spin);
      const o = turned(l.spot, home.yaw);
      foot = [to[0] + o[0], to[1] + o[1]];
      if (!this.clears(l, foot, home.yaw, others)) continue;
      free4 = true;
      const lands = { [l.name]: { p: [foot[0], foot[1], floor], yaw: home.yaw } }, half = [0.5 * (front[0] + to[0]), 0.5 * (front[1] + to[1])];
      // after this step another foot has to be able to leave the floor, or it stands there with its legs apart and is stuck
      const then = others.reduce((b, x) => { const k = key(x, this.virtual(x), to); return !b || k > b.k ? { x, k } : b; }, null)?.x, g = then && feet.get(then.name);
      const base = then && hull2([...others.filter((x) => x !== then), l].flatMap((x) => { const e = feet.get(x.name); return e.corners.map((c) => (x === l ? [c[0] - e.at[0] + foot[0], c[1] - e.at[1] + foot[1]] : [c[0], c[1]])); }));
      const onto = base && shrink(base, clamp(0.65 * deep(base), 0.04, l.flat ? 0.085 : T.tight));
      for (const near of [1, 0.4, 0]) {                                                         // where the weight goes for it: as far on as it can, else just over the feet that stay
        over = nearest(room, mix([this.model.com[0], this.model.com[1]], half, near));
        on = over;
        for (let k = 1; k <= 8; k++) { const p = mix(over, to, k / 8); if (inside(under, p) < min(0.17, inside(under, over))) break; on = p; }
        const next = onto && nearest(onto, on);
        for (const down of [0.02, 0.04, 0.06, 0.09]) {                                          // it bends its knees for a longer step, as far as it has to
          const low = min(this.lowWish, -down * this.hipHigh, max(this.low, -0.09 * this.hipHigh));   // and stays there: a walk that goes up and down costs oil and reach
          const lifts = this.fits([over[0] + 0.03 * u[0], over[1] + 0.03 * u[1]], { [l.name]: { p: [f.at[0], f.at[1], f.at[2] + 0.03] } }, low);
          if (lifts && this.fits([on[0] + 0.03 * u[0], on[1] + 0.03 * u[1]], lands, low) && (!next || way.free || this.fits(next, { ...lands, [then.name]: { p: [g.at[0], g.at[1], g.at[2] + 0.03] } }, low))) { this.asked = to; this.stoop = low; short = way.free; break seek; }
          if (!way.free) why.push({ l, gets: lifts ? 'step' : 'over', over, at: this.stops() });
        }
      }
    }
    }
    if (!this.asked) { home.yaw = yaw0; l = queue[0].l; this.say(free4 && why.length ? this.whyNot(why) : `${l.name} has no room that way: it would step on its own feet`); this.lastFoot = l.name; this.pause = this.time + 0.5; return; }
    if (short && wants && pace > 0.03 && why.length) this.say(this.whyNot(why));                                      // it only gathers its feet, and gets nowhere by that
    const how = this.swiftest(this.ref.c, over, legs, others);
    this.plan = { l, others, phase: 'shift', t: 0, T: how.T, from: [...feet.get(l.name).at], to: foot, mid: to, yaw0: feet.get(l.name).yaw, yaw1: home.yaw, over, on, L: dot2(sub2(to, mids[legs.indexOf(l)]), u), quick: false };
    this.goes3(over, how);
    this.mode = 'walk';
    this.lastFoot = l.name;
  }

  /** The capture point has left the soles: a quick step to where it will be. */
  rescue() {
    const { legs, feet, capture, w } = this;
    if (legs.length < 2 || this.plan?.quick || !this.ready()) return false;
    // only soles that are down count: a foot in the air holds nothing, and the weight may be on its way to it
    const down = legs.filter((l) => !feet.get(l.name).swing), all = this.outline(down.length ? down : legs, EDGE), edge = nearest(all, capture), out = sub2(capture, edge), d = hypot(...out);
    if (d < 1e-3) return false;
    const u = mul2(out, 1 / d), lateral = [-u[1], u[0]];
    // the foot that is easier to spare, and whose place is on that side. One that is in the air already is there sooner, and comes down where it is when that is far enough
    let best = null;
    for (const l of legs) {
      const f = feet.get(l.name), air = !!f.swing && down.length > 0, time = air ? 0.4 : 0.55, o = turned(l.spot, this.home.yaw), rest = legs.filter((x) => x !== l), side = dot2(o, u);
      const ahead = [0, 1].map((k) => edge[k] + out[k] * exp(w * (time + 0.05)) + 0.12 * u[k]), more = air ? max(0, dot2(sub2([f.at[0], f.at[1]], ahead), u)) : 0;
      const keep = dot2(sub2([f.at[0], f.at[1]], ahead), lateral), foot = [0, 1].map((k) => ahead[k] + more * u[k] + lateral[k] * keep), far = hypot(foot[0] - f.at[0], foot[1] - f.at[1]);
      const cost = 2 * f.share + 0.6 * far - 0.5 * side + (far > 0.75 * this.hipHigh ? 5 : 0) + (this.clears(l, foot, this.home.yaw, rest) ? 0 : 3) + 3 * max(0, -inside(this.outline(rest), nearest(this.outline(rest), edge)) + hypot(...sub2(nearest(this.outline(rest), edge), edge)) - 0.1);
      if (!best || cost < best.cost) best = { l, cost, foot, rest, air, time: more ? 0.3 : time };
    }
    if (best.cost > 4) { if (!this.gaveUp) this.say('pushed too hard: no foot of it gets there in time'); this.gaveUp = true; return false; }
    const { l, foot, rest, air, time } = best, f = feet.get(l.name);
    for (const x of rest) { const r = feet.get(x.name); if (r.swing) { r.swing = null; r.may = 1; r.fresh = this.time; } }                     // the one on its way comes down where it is
    this.plan = { l, others: rest, phase: 'swing', t: 0, T: time, from: [...f.at], to: foot, mid: foot, yaw0: f.yaw, yaw1: this.home.yaw, over: null, on: null, quick: true, lift: air ? 0.01 : 0.05, air };
    f.swing = true;
    this.mode = 'catch';
    this.say('pushed: it takes a step to save itself');
    return true;
  }

  /**
   * A blow on a machine that stands on all its feet: oil that is locked in is the stiffest leg there is, so everything shuts and it rocks on the edges of its
   * soles, as long as it cannot tip over them (what it is moving with is less than what it takes to lift its weight over the edge). Else it steps at once.
   */
  struck(dt, want) {
    const { model, legs, feet, ref } = this, v = [model.vel[0], model.vel[1]], slow = this.slow ??= [...v];
    for (const k of [0, 1]) slow[k] += ((v[k] - slow[k]) * dt) / 0.12;
    if (!this.hard) {
      if (this.sits || this.gaveUp || legs.some((l) => feet.get(l.name).swing) || hypot(v[0] - slow[0], v[1] - slow[1]) < T.blow) return false;
      this.hard = { t: 0, still: 0 }; this.plan = null; ref.path = null;
      for (const l of legs) feet.get(l.name).may = 1;
    }
    const h = this.hard, speed = hypot(...v), high = max(0.1, model.com[2] - this.ground), out = ray(this.outline(legs, 0), [model.com[0], model.com[1]], speed > 0.02 ? mul2(v, 1 / speed) : [1, 0]);
    h.t += dt; h.still = speed < 0.05 ? h.still + dt : 0;
    const holds = speed * speed < 2 * GRAVITY * (hypot(high, max(0, out)) - high) || speed < 0.05;
    ref.c = [model.com[0], model.com[1]]; ref.v = [0, 0]; ref.a = [0, 0];
    this.shut = true; this.goes = [...v];
    if (h.still > 0.12 || h.t > 2.5) { this.hard = null; this.pause = this.time + 0.4; return false; }
    if (!holds && !h.tried) { h.tried = true; if (this.rescue(want)) { this.hard = null; this.shut = false; return false; } }
    return true;
  }

  /** A sole that slid stands where it is now. Pulled back to where it was it would only push against the other feet. */
  slide(dt) {
    for (const l of this.legs) {
      const f = this.feet.get(l.name);
      if (!f.stand || f.swing) continue;
      const e = sub2(f.at, f.stand.p), d = hypot(...e);
      if (d > T.slide) for (const k of [0, 1]) f.stand.p[k] += e[k] * (1 - T.slide / d);
      if (f.felt > 0.04 * this.model.mass * GRAVITY || f.low < this.ground + 0.002) f.stand.p[2] += (f.at[2] - f.stand.p[2]) * min(1, dt / 0.15);
      else f.stand.p[2] = max(f.stand.p[2] - 0.12 * dt, f.at[2] - (f.low - this.ground) - 0.012);     // meant to stand, but it hangs: down with it
    }
  }

  /** A foot that has just come down takes its share step by step. */
  settle(dt) { for (const l of this.legs) { const f = this.feet.get(l.name); if (!f.swing && f.may < 1 && (this.plan?.l !== l || this.plan.phase === 'land')) f.may = min(1, f.may + 3 * dt); } }

  insideOf(p) { return inside(this.outline(p.others), this.capture) / inside(this.outline(p.others), p.over); }

  goOn(dt, want) {
    const p = this.plan, { feet, legs, ref } = this, f = feet.get(p.l.name);
    if (!p.quick && this.margin < -0.02 && this.rescue(want)) return;
    if (p.phase === 'shift') {
      // The foot is let go only when the weight really is over the others, not when it should be
      const lies = inside(this.outline(p.others), this.capture), good = 0.72 * inside(this.outline(p.others), p.over), still = hypot(this.model.vel[0], this.model.vel[1]) < 0.03 && lies > 0.85 * inside(this.outline(p.others), p.over),
        light = (f.share < 0.06 && f.felt < T.light * this.model.mass * GRAVITY) || (p.t > p.T + 0.3 && still && f.may === 0 && f.felt < T.light * this.model.mass * GRAVITY);                          // the last of it a spool does not feel: it goes when the foot is lifted
      f.may = clamp(f.may + dt * (p.t > 0.8 * p.T && lies > good ? -4 : lies < 0.6 * good ? 4 : 0), 0, 1);
      if (p.t >= p.T && lies > good && light && (hypot(this.capture[0] - this.ref.c[0], this.capture[1] - this.ref.c[1]) < 0.04 || (still && p.t > p.T + 0.3))) {
        p.phase = 'swing'; p.t = 0; p.T = this.swingTime(p); p.from = [...f.at]; p.yaw0 = f.yaw; f.swing = true; f.may = 0;
        if (p.on) this.send(p.on, max(p.T, this.timeFor(ref.c, p.on, p.others, p.others)));
      } else if (p.t > p.T + 1.5) { this.plan = null; f.may = 1; this.say(`${p.l.name} stays where it is: its weight does not come off it`); }
      return;
    }
    // in the air
    if (p.quick && p.t < 0.6 * p.T) {                                                                 // it may still have to go further than thought
      const others = this.outline(p.others, EDGE), edge = nearest(others, this.capture), left = max(0, p.T - p.t), out = sub2(this.capture, edge), d = hypot(...out);
      if (d > 0.01) { const u = mul2(out, 1 / d), a = [0, 1].map((k) => edge[k] + out[k] * exp(this.w * left) + 0.1 * u[k]), near = p.air && dot2(sub2(a, p.to), u) < 0, lateral = [-u[1], u[0]], keep = dot2(sub2(p.to, a), lateral); if (!near) p.to = mix(p.to, [a[0] + lateral[0] * keep, a[1] + lateral[1] * keep], min(1, 12 * dt)); }
    }
    // It stands when its gauges say so, not when it should have got there. At the first touch it stops pressing down (else 1.7 t hop), and the walk goes on
    // when it has carried for a moment; a foot that only bounced is lowered again
    const mg = this.model.mass * GRAVITY;
    if (p.phase === 'swing') {
      f.firm = f.felt > 0.08 * mg && f.low < this.ground + 0.03 ? (f.firm ?? 0) + dt : 0;
      if (!(f.firm > 0.015 && p.t > (f.felt > 0.2 * mg ? 0.35 : 0.75) * p.T)) return;
      f.firm = 0; f.swing = null; if (p.spot) { f.spot = this.cameTo(f, p); f.meant = p.spot; } else delete f.spot; f.may = p.quick ? 1 : 0.15; f.last = this.time; f.fresh = this.time;
      p.phase = 'land'; p.t = 0; p.carried = 0;
      if (!p.quick) return;
    }
    p.carried += f.felt > 0.05 * mg ? dt : 0;
    if (!p.quick && p.carried < T.firm && p.t < 1) return;
    this.steps++;
    this.plan = null;
    if (!this.turns) this.home.yaw = this.pelvisYaw();                                                 // a sole that turned on the floor takes the pelvis with it: no joint can turn it back
    if (p.quick) { this.mode = 'catch'; ref.path = null; const c = this.centre(), hull = this.outline(legs, 0.1), stop = nearest(hull, this.capture); ref.c = [this.model.com[0], this.model.com[1]]; ref.v = [this.model.vel[0], this.model.vel[1]]; ref.a = [0, 0]; this.send(mix(stop, c, 0.3), 0.9); }
  }

  /**
   * The place in the stance a foot has after its step: the one it was sent to, or where it really is when it came down short of that (the pelvis hangs lower on that side than it should when the hip that
   * carries has nothing left to give). Sent there again and again it would come down in the same place every time; so the other foot goes next, from there.
   */
  cameTo(f, p) { const at = turned(sub2(f.at, p.mid), -p.yaw1); return hypot(...sub2(at, p.spot)) > 0.05 ? at : p.spot; }

  /** s for a foot in the air: what the oil of its rams allows, not faster than is good for the floor. */
  swingTime(p) { return max(0.9, 0.7 + 0.6 * hypot(p.to[0] - p.from[0], p.to[1] - p.from[1])) / this.pace; }

  /** Runs the clock on by s x dt: the reference of the weight and the foot in the air. */
  advance(dt, s) {
    const { ref, plan } = this, go = plan?.quick ? 1 : s, m = s && !this.gasps ? 1 : 0;                  // a weight on its way cannot wait: only the foot does
    if (plan) plan.t += (plan.phase === 'shift' ? m : go) * dt;
    if (ref.path) {
      const p = ref.path;
      p.t = min(p.T, p.t + m * dt);
      const part = p.parts.findLast((x) => x.t <= p.t) ?? p.parts[0];
      for (const k of [0, 1]) { const [x, v, a] = at5(part.k[k], min(part.T, p.t - part.t)); ref.c[k] = x; ref.v[k] = v * m; ref.a[k] = a * m; }
      if (p.t >= p.T) { ref.path = null; ref.v = [0, 0]; ref.a = [0, 0]; }
    }
    // up and down softly: 0.12 m/s at most, 0.4 m/s2
    const left = this.lowAsked - this.low, v = m * sign(left) * min(0.12, sqrt(2 * 0.3 * abs(left)));
    this.sink = clamp(v, this.sink - 0.4 * dt, this.sink + 0.4 * dt);
    // It is lower than that: up from where it is, with the pumps it has, and not from where it should be
    if (T.real && plan?.phase !== 'swing') this.low = min(this.low, this.model.links[this.root].body.toWorld(this.hipAt)[2] - this.ground - this.hipHigh + T.real);
    if (abs(left) < 1e-3 && abs(this.sink) < 0.01) this.sink = 0;
    this.low += this.sink * dt;
  }

  /** One leg is lame: weight to the other side, then down as far as the good one bends. */
  sit(dt) {
    const good = this.legs.filter((l) => l !== this.lame);
    this.mode = 'kneel';
    if (!this.sat) { this.sat = { t: 0 }; if (good.length) { const to = nearest(this.outline(good.length > 2 ? good : this.legs, 0.09), good.length ? mean2(good.map((l) => this.feet.get(l.name).at)) : this.ref.c); this.send(to, 1.6); } }
    this.sat.t += dt;
    if (this.sat.t > 1.2) this.lowAsked = -0.35 * this.hipHigh;
  }

  // ---- wishes -> valves ---------------------------------------------------------------------------

  /** Where the feet are meant to be, and how fast they get there: { p, v, yaw }. */
  goalOf(leg) {
    const f = this.feet.get(leg.name), p = this.plan;
    if (!f.swing || !p || p.l !== leg) { if (!f.stand || f.fresh) { f.stand = { p: [f.at[0], f.at[1], f.at[2]], yaw: f.yaw }; f.fresh = 0; } return { p: f.stand.p, v: [0, 0, 0], yaw: f.stand.yaw }; }
    f.stand = null;
    const x = clamp(p.t / p.T, 0, 2), k = 1 / p.T, [s, s1] = ease((x - 0.18) / 0.64), rise = p.lift ?? 0.085, [u, u1] = ease(x / 0.45), [d, d1] = ease((x - 0.55) / 0.45), floor = this.ground;
    const late = x > 1 ? (x - 1) * p.T * 0.12 : 0, z = floor + (p.from[2] - floor) * (1 - s) + rise * u * (1 - d) - 0.004 * d - late;
    // Past the foot that stands: out to its own side at once, and in again only when it is past. If it comes down early it then does not stand on the other one or against it
    const way = [p.to[0] - p.from[0], p.to[1] - p.from[1]], n = turned([0, 1], this.home.yaw), out = this.legs.length === 2 && !p.quick ? dot2(way, n) : 0, outward = out * leg.spot[1] > 0, [o, o1] = outward ? ease((x - 0.08) / 0.4) : ease((x - 0.45) / 0.4);
    const at = (e) => (way[e] - out * n[e]) * s + out * n[e] * o, rate = (e) => ((way[e] - out * n[e]) * s1 / 0.64 + (out * n[e] * o1) / 0.4) * k;
    return { p: [...this.beside(leg, [p.from[0] + at(0), p.from[1] + at(1)]), z], v: [rate(0), rate(1), rise * (u1 * (1 - d) / 0.45 - u * d1 / 0.45) * k], yaw: p.yaw0 + wrap(p.yaw1 - p.yaw0) * s };
  }

  /** That place for a foot on two legs, moved out to its own side as far as it would lie on the sole that stands: a save knows only where the weight falls, and whoever stands on his own foot cannot lift it. */
  beside(leg, at) {
    const other = this.legs.length === 2 && leg.flat ? this.legs.find((l) => l !== leg && l.flat) : null;
    if (!other) return at;
    const e = turned([1, 0], this.home.yaw), n = turned([0, 1], this.home.yaw), side = sign(leg.spot[1]), f = this.feet.get(leg.name), g = this.feet.get(other.name), reach = (cs, c, u, s) => max(...cs.map((x) => s * dot2(sub2(x, c), u)));
    const d = sub2(at, g.at), along = dot2(d, e);
    if (along > reach(g.corners, g.at, e, 1) + reach(f.corners, f.at, e, -1) || -along > reach(g.corners, g.at, e, -1) + reach(f.corners, f.at, e, 1)) return at;
    const lacks = clamp(reach(g.corners, g.at, n, side) + reach(f.corners, f.at, n, -side) + 0.03 - side * dot2(d, n), 0, 0.2);
    return [at[0] + side * lacks * n[0], at[1] + side * lacks * n[1]];
  }

  /**
   * A place on the floor for a foot in the air, as the pose sees it, which thinks its pelvis level. The floor gives under a sole that carries two tonnes alone, and two degrees up there
   * are 5 cm down here: so a foot came down that much too far in, on the other one.
   */
  seen(p, rot, high) {
    const { body } = this.model.links[this.root], hip = body.toWorld(this.hipAt), { lay } = this, to = add([lay.x ?? hip[0], lay.y ?? hip[1], high], matVec(rot, matTVec(body.rot, sub(p, hip)))), off = sub(to, p), much = length(off);
    return much > 0.15 ? add(p, mul(off, 0.15 / much)) : to;
  }

  carry(dt, want) {
    const { model, legs, feet, rams, ref, soon, w } = this, m = model.mass, hips = want.hips ?? {};
    // ---- how fast the weight is to go
    // Shut valves stand by themselves, so the weight is led by its place and not by a force. It goes along the plan; what is missing on
    // the place is made up for, and where the floor pushes compared with where it should takes the swaying out of the oil
    const stand = legs.filter((l) => !feet.get(l.name).swing), able = stand.filter((l) => feet.get(l.name).may > 0.02), hull = this.outline(able.length ? able : stand, EDGE), ww = w * w;
    const real = [0, 1].map((k) => model.com[k] - this.acc[k] / ww), meant = nearest(hull, [0, 1].map((k) => ref.c[k] - ref.a[k] / ww)), v0 = this.goes ??= [model.vel[0], model.vel[1]];
    const want2 = [0, 1].map((k) => clamp(ref.v[k] + (w + (this.plan?.phase === 'swing' ? T.air : T.back)) * (ref.c[k] - model.com[k]) - T.calm * (meant[k] - real[k]), -0.8, 0.8));
    // No faster change than the floor can give from inside the soles
    const p = [0, 1].map((k) => model.com[k] - (want2[k] - v0[k]) / (0.06 * ww)), press = nearest(hull, p), a2 = [0, 1].map((k) => ww * (model.com[k] - press[k]));
    this.goes = this.shut || !this.runs || this.gasps ? [model.vel[0], model.vel[1]] : [0, 1].map((k) => v0[k] + a2[k] * dt);
    this.press = press;
    this.over = this.shut ? 0 : hypot(p[0] - press[0], p[1] - press[1]);
    // On one foot the oil of the ankle and the floor under the sole give nearly as much as the weight tips: closed is not firm there. So the more one foot
    // carries alone, the more the place where it pushes is led too, by the pressures: to where the weight comes back to its plan from what it does now
    const most = stand.reduce((b, l) => (feet.get(l.name).share > b.s ? { l, s: feet.get(l.name).share } : b), { s: 0 }), alone = most.l?.flat && !this.shut ? T.grab * clamp((most.s - 0.7) / 0.25, 0, 1) : 0;
    const wish = [0, 1].map((k) => ref.c[k] - ref.a[k] / ww + (1 + T.hold / w) * (model.com[k] + model.vel[k] / w - ref.c[k] - ref.v[k] / w));
    this.alone = alone;
    const gz = GRAVITY, push = nearest(this.outline(stand, alone ? 0.02 : 0), mix(real, wish, min(1, alone))), side = [0, 1].map((k) => ww * (model.com[k] - push[k]));
    // ---- shared among the feet that stand
    this.shareOut(stand, push);
    // ---- the pose that goes with it: feet where they are meant to be, weight where it is, pelvis level and high enough
    const goals = legs.map((l) => ({ leg: l, ...this.goalOf(l) })), bend = clamp(hips.bend ?? 0, -0.25, 0.35), lean = clamp(hips.lean ?? 0, -0.2, 0.2);
    const sways = this.shut ? 0 : clamp(5 * (this.sway(ref.c, goals.map((g) => (g.v[0] || g.v[1] ? feet.get(g.leg.name).at : g.p))) - (this.swayed ??= 0)), -0.25, 0.25); this.swayed += sways * dt;
    const rot = matMul(yawed(this.pelvisYaw()), tilt(bend, lean + this.swayed)), high = this.ground + this.hipHigh + this.low;
    for (const g of goals) if (feet.get(g.leg.name).swing) g.p = this.seen(g.p, rot, high);
    this.sinks(rot);
    const goal = this.solvePose(goals, rot, high, [model.com[0], model.com[1]]);
    this.short = this.miss > 0.02;
    this.astray = max(0, ...stand.flatMap((l) => l.own.filter((i) => rams[i] && abs(model.links[i].axis[1]) > 0.7)).map((i) => abs(goal[i - 1] - model.q[i - 1])));
    // ---- valves
    const settles = this.plan?.phase === 'shift' && this.plan.t > this.plan.T - 0.2 && hypot(model.vel[0], model.vel[1]) < 0.08;     // it waits for a foot to get light: small orders do nothing, so they add up
    const air = goals.filter((g) => feet.get(g.leg.name).swing), foot = air.length ? this.speeds(air, [0, 0]) : null, need = new Map(), orders = [];
    // The weight is not the pelvis: legs that stay behind and a leg on its way have their share in it. So how fast the pelvis has to go for that
    const rest = goals.map((g) => ({ ...g, v: [0, 0, 0] })), unit = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => this.speeds(rest, v, 1e3)), swings = foot ? this.weightRate(foot) : [0, 0, 0];
    // and a pelvis that leans takes the trunk along
    const tips = sways ? mul([rot[0], rot[3], rot[6]], sways) : null, leans = tips ? this.speeds(rest, [0, 0, 0], 1e3, tips) : null, along = tips ? add(cross(tips, sub(model.com, model.links[this.root].body.toWorld(this.hipAt))), this.weightRate(leans)) : [0, 0, 0];
    const aims = [0, 1].map((k) => this.goes[k] + a2[k] * T.lead), go = [0, 1].map((k) => (aims[k] - swings[k] * this.clock - along[k]) / clamp(1 + this.weightRate(unit[k])[k], 0.5, 1.2)), body = new Float64Array(model.n);
    for (let j = 0; j < model.n; j++) body[j] = clamp(go[0] * unit[0][j] + go[1] * unit[1][j] + this.sink * unit[2][j] + (leans ? leans[j] : 0), -3, 3);
    this.bodyRate = body; this.unit = unit;
    const asks = (r, much, map = need) => { for (const pump of r.bank?.pumps ?? []) map.set(pump, (map.get(pump) ?? 0) + much / r.bank.pumps.length); };
    let still = !this.plan && !ref.path && this.over < 0.01 && abs(sways) < 0.01;
    for (const leg of legs) {
      const f = feet.get(leg.name), inAir = !!f.swing, tau = this.torques(leg, inAir ? null : [f.force[0] + side[0] * m * f.share, f.force[1] + side[1] * m * f.share, f.share * m * gz], f.point);
      leg.own.forEach((i, k) => {
        const r = rams[i], j = i - 1, q = model.q[j];
        if (!r) return;
        const K = max(r.stiff(q), 2e4), load = r.load(q), off = goal[j] - q, gap = (tau[k] - load) / K;
        r.load0 = load; r.tau = tau[k];
        let rate = body[j], own = 0;
        if (inAir) { own = foot[j]; rate += 7 * clamp(off, -0.15, 0.15) + 3 * clamp(gap, -0.02, 0.02); }
        else {
          // Far from its pose the pose comes first, whatever the gauges say: after a shove they are full of what the legs still push against each other, and by them alone it bent further and further over
          const far = this.plan ? 0 : clamp(off - clamp(off, -0.06, 0.06), -0.2, 0.2), miss = T.pose * clamp(off, -0.06, 0.06) + 0.35 * far + clamp(gap * max(1, alone), -0.05, 0.05) * (1 - min(0.8, 8 * abs(far)));
          r.more = settles ? clamp((r.more ?? 0) + dt * T.learn * clamp(gap, -0.02, 0.02), -0.12, 0.12) : 0;                          // what the valve gives too little or too much at this speed
          rate += T.quick * miss + r.more;
          if (abs(miss) > 0.004) still = false;
        }
        if (inAir || this.shut || this.gasps) { r.more = 0; }
        orders.push({ r, q, rate, own });
        asks(r, r.uses(q, max(abs(rate) * 0.7, abs(body[j])) * sign(rate || 1)));
      });
    }
    // ---- shut everything as soon as nothing is left to do
    this.quiet = still && hypot(model.vel[0], model.vel[1]) < 0.02 ? (this.quiet ?? 0) + dt : 0;
    // On a prop: three points and shut valves. Only what is far from the pose it means to have is put right
    let off = 0; for (const { r, q } of orders) off = max(off, abs(goal[r.i - 1] - q));
    const propped = this.props.length > 0 && !this.plan && !this.lifts && abs(this.low - this.lowAsked) < 0.01;
    this.propped = propped && off < (this.propped ? 0.12 : 0.06);
    if (this.hard || this.stuck || this.propped) this.shut = true;
    else if (this.shut && (hypot(this.capture[0] - ref.c[0], this.capture[1] - ref.c[1]) > 0.035 || this.plan || ref.path || this.over > 0.02 || abs(this.low - this.lowAsked) > 0.004)) this.shut = false;
    else if (!this.shut && this.quiet > 0.25) this.shut = true;
    // ---- one clock: how fast may the foot in the air and the weight go with what the pumps give now, and with what the engine can turn
    const extra = new Map(), rpm = this.power.engines?.units[0]?.engine.rpm ?? 3000, breath = clamp((rpm - 1500) / 700, 0, 1);
    if (rpm < 1250) this.gasps = true; else if (rpm > 1900) this.gasps = false;                      // everything shut for a moment, before the engine dies
    let may = 1;
    for (const { r, q, own } of orders) if (own) { asks(r, r.uses(q, own), extra); may = min(may, max(0, 0.75 * r.rate(q) - abs(body[r.i - 1])) / abs(own)); }
    for (const [pump, much] of extra) may = min(may, max(0, 0.85 * (this.gives.get(pump) || 0) - 0.7 * (need.get(pump) ?? 0)) / much);
    if (!foot) for (const [pump, much] of need) may = min(may, (max(this.clock, 0.15) * 0.92 * (this.gives.get(pump) || 0)) / much);
    const aim = this.shut ? 1 : max(0.05, may) * (this.gasps ? 0 : max(0.05, breath)), quick = this.plan?.quick ? 1 : aim;
    this.clock = min(quick, this.clock + 3 * dt);
    this.need = [...need.values(), ...extra.values()].reduce((s, x) => s + x, 0); this.legsNeed = need;
    for (const { r, q, rate, own } of orders) {
      const [lo, hi] = this.limits[r.i - 1];
      let v = rate + own * this.clock;
      if (own || feet.get(this.legOf.get(r.i).name).swing) v *= breath;
      if (q + v * 0.12 > hi - 0.01) v = min(v, (hi - 0.01 - q) / 0.12);                              // the ends of its way
      if (q + v * 0.12 < lo + 0.01) v = max(v, (lo + 0.01 - q) / 0.12);
      this.levers[r.id] = this.shut || this.gasps || !this.runs || this.dead.has(r.id) ? 0 : spool(r.order(q, v), r);
    }
    this.goal = goal;
    // ---- the waist
    for (const i of this.up2root) {
      const r = rams[i], j = i - 1, told = want.joints?.[model.links[i].link.id], asked = told?.q ?? told, way = sign(model.links[i].axis[2]);
      if (!r) continue;
      if (this.twist && i === this.waist) { this.hold[j] = this.seat = model.q[j]; this.levers[r.id] = spool(r.order(model.q[j], -this.twist * way), r); continue; }
      // Feet that stand cannot turn the hips: the trunk above them turns instead, by hips: { turn } as by the waist itself
      if (asked !== undefined) this.seat = asked;
      if (i === this.waist && (asked !== undefined || want.hips?.turn || this.turned)) { this.turned = !!want.hips?.turn; this.hold[j] = clamp((this.seat ?? model.q[j]) - (want.hips?.turn ?? 0) * way, this.limits[j][0] + 0.01, this.limits[j][1] - 0.01); } else if (asked !== undefined) this.hold[j] = asked;
      // The trunk goes round as fast as its motor lets it: its weight is most of what strikes. Gently only while a foot is in the air
      const e = this.hold[j] - model.q[j], most = this.plan ? 0.7 : 0.95 * r.rate(model.q[j]), load = r.load(model.q[j]);
      // It is about to push itself over: the waist gives way to what it presses on
      if (this.eases && abs(load) > 0.2 * r.most(model.q[j], sign(load))) { this.levers[r.id] = spool(r.order(model.q[j], -sign(load) * most * 0.5), r); continue; }
      this.levers[r.id] = abs(e) > 0.01 ? spool(r.order(model.q[j], clamp(4 * e + (told?.w ?? 0), -most, most)), r) : 0;
    }
  }

  /** Without oil the valves are shut, but spools let a little through and it leans on: how long that goes well, told while there is time to do something about it. */
  leans() {
    if (this.time < this.off.t + 2) { this.off.at = this.model.com.slice(0, 2); return; }                 // what it was doing when the engine stopped has to come to rest first
    const e = sub2(this.model.com, this.off.at), d = hypot(...e), v = dot2(this.model.vel, e) / max(d, 1e-6);
    if (d < 0.04 || v < 0.004) return;
    const u = mul2(e, 1 / d), left = (d / v) * Math.log(1 + max(0, ray(this.outline(this.legs), this.model.com, u)) / d), [x, y] = turned(u, -this.home.yaw);
    this.off.told = true;
    this.say(`without oil it leans further and further ${abs(x) > abs(y) ? (x > 0 ? 'forwards' : 'back') : y > 0 ? 'to the left' : 'to the right'}: it falls in about ${Math.round(left)} s if the engine does not come back`);
  }

  pelvisYaw() { const f = this.legs.filter((l) => l.flat && !l.twists && !this.feet.get(l.name).swing).map((l) => this.feet.get(l.name).yaw); return f.length ? meanYaw(f, this.home.yaw) : this.home.yaw; }

  /** Which foot carries how much, and where in its sole. Feet that are to be lifted get less and less, as far as the others can hold the weight. */
  shareOut(stand, p) {
    const { feet, model } = this, g = model.mass * GRAVITY;
    let list = stand.map((l) => ({ l, f: feet.get(l.name), at: feet.get(l.name).at })), done = null;
    for (let tries = 0; tries < 5 && list.length; tries++) {
      // w = may x (a + b x + c y) with sum w = 1 and sum w at = p
      const mx = list.reduce((s, x) => s + x.at[0], 0) / list.length, my = list.reduce((s, x) => s + x.at[1], 0) / list.length, A = [[1e-9, 0, 0, 1], [0, 1e-3, 0, p[0] - mx], [0, 0, 1e-3, p[1] - my]];
      for (const x of list) { const e = [1, x.at[0] - mx, x.at[1] - my], k = max(x.f.may, 1e-3); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) A[r][c] += k * e[r] * e[c]; }
      const s = gauss(A, 3);
      for (const x of list) x.w = max(x.f.may, 1e-3) * (s[0] + s[1] * (x.at[0] - mx) + s[2] * (x.at[1] - my));
      done = list;
      if (list.every((x) => x.w >= -1e-6) || list.length < 2) break;
      list = list.filter((x) => x.w > 0);
    }
    // A sole reaches further than its middle: a foot that is to leave gives up what the soles of the others can carry alone
    for (const x of done ?? []) if (x.f.may < 1 && done.length > 1) { const h = this.outline(done.filter((y) => y !== x).map((y) => y.l), 0.03), q = nearest(h, p); x.w *= x.f.may + (1 - x.f.may) * clamp(hypot(q[0] - p[0], q[1] - p[1]) / 0.06, 0, 1); }
    const sum = (done ?? []).reduce((s, x) => s + max(0, x.w), 0) || 1;
    for (const l of stand) { const f = feet.get(l.name), x = done?.find((y) => y.l === l), w = x ? max(0, x.w) / sum : 0; f.share += clamp(w - f.share, -0.05, 0.05); f.N = f.share * g; f.force = [0, 0]; }
    const total = stand.reduce((s, l) => s + feet.get(l.name).share, 0) || 1;
    for (const l of stand) feet.get(l.name).share /= total;
    const here = [0, 1].map((k) => stand.reduce((s, l) => s + feet.get(l.name).share * feet.get(l.name).at[k], 0)), rest = [p[0] - here[0], p[1] - here[1]];
    for (const l of stand) { const f = feet.get(l.name); f.point = [f.at[0], f.at[1], f.low]; if (l.flat) { const q = nearest(shrink(hull2(f.corners.map((c) => [c[0], c[1]])), 0.8 * EDGE), [f.at[0] + rest[0], f.at[1] + rest[1]]); f.point = [q[0], q[1], f.low]; } }
    for (const l of this.legs) if (!stand.includes(l)) { const f = feet.get(l.name); f.share = 0; f.N = 0; f.point = null; f.force = null; }
  }

  /** N m that every ram of a leg has to give, when the floor pushes with F at `at` and the leg has its own weight. */
  torques(leg, F, at) {
    const { model } = this, { ax, p, c, links } = model;
    return leg.below.map((below, k) => {
      const i = leg.own[k], o = [p[3 * i], p[3 * i + 1], p[3 * i + 2]], a = [ax[3 * i], ax[3 * i + 1], ax[3 * i + 2]];
      let t = [0, 0, 0];
      for (const b of below) { const g = links[b].body.mass * GRAVITY, x = c[3 * b] - o[0], y = c[3 * b + 1] - o[1]; t[0] -= y * g; t[1] += x * g; }
      if (F) t = add(t, cross(sub(at, o), F));
      return -dot(a, t);
    });
  }

  /** m/s of the whole weight that come from joint speeds alone, the pelvis standing still. */
  weightRate(rates) {
    const { model } = this, { ax, p, c, links } = model, out = [0, 0, 0];
    for (const leg of this.legs) leg.own.forEach((i, k) => {
      const w = rates[i - 1];
      if (!w) return;
      const a = [ax[3 * i], ax[3 * i + 1], ax[3 * i + 2]];
      for (const b of leg.below[k]) { const v = cross(a, [c[3 * b] - p[3 * i], c[3 * b + 1] - p[3 * i + 1], c[3 * b + 2] - p[3 * i + 2]]), m = (links[b].body.mass * w) / model.mass; for (let e = 0; e < 3; e++) out[e] += v[e] * m; }
    });
    return out;
  }

  /** N that the floor pushes a foot with, [forwards, left, up, …] in the room, out of the gauges of its rams alone and the weight of the leg. */
  feel(leg) {
    const { model, rams } = this, { ax, p } = model, n = leg.own.length, own = this.torques(leg, null), at = model.links[leg.piece].body.toWorld(leg.home), rows = min(n, leg.flat ? 5 : 3);
    const J = leg.own.map((i) => { const a = [ax[3 * i], ax[3 * i + 1], ax[3 * i + 2]], v = cross(a, sub(at, [p[3 * i], p[3 * i + 1], p[3 * i + 2]])); return [...v, a[0], a[1]]; });
    const A = Array.from({ length: rows }, (_, r) => { const row = Array.from({ length: rows }, (_, c) => J.reduce((s, j) => s + j[r] * j[c], r === c ? 1e-4 : 0)); row.push(leg.own.reduce((s, i, k) => s - J[k][r] * ((rams[i]?.load(model.q[i - 1]) ?? own[k]) - own[k]), 0)); return row; });
    return gauss(A, rows);
  }

  /** Joint speeds that go with the speed of the weight and of the feet; tips: rad/s with which the pelvis tips meanwhile, about its own middle. */
  speeds(goals, v, most = 3, tips = null) {
    const { model } = this, out = new Float64Array(model.n), J = this.J3 ??= new Float64Array(6 * 64);
    for (const { leg, v: u } of goals) {
      const n = leg.own.length, { body } = model.links[leg.piece], at = body.toWorld(leg.home), rows = leg.flat ? 5 : 3, A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
      const by = tips ? cross(tips, sub(at, model.links[this.root].body.toWorld(this.hipAt))) : [0, 0, 0], want = [u[0] - v[0] - by[0], u[1] - v[1] - by[1], u[2] - (v[2] ?? 0) - by[2], tips ? -0.4 * tips[0] : 0, tips ? -0.4 * tips[1] : 0];
      leg.own.forEach((i, k) => { const a = [model.ax[3 * i], model.ax[3 * i + 1], model.ax[3 * i + 2]], x = cross(a, sub(at, [model.p[3 * i], model.p[3 * i + 1], model.p[3 * i + 2]])); J[5 * k] = x[0]; J[5 * k + 1] = x[1]; J[5 * k + 2] = x[2]; J[5 * k + 3] = 0.4 * a[0]; J[5 * k + 4] = 0.4 * a[1]; });
      for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) for (let e = 0; e < rows; e++) A[r][c] += J[5 * r + e] * J[5 * c + e]; A[r][r] += 1e-4; for (let e = 0; e < rows; e++) A[r][n] += J[5 * r + e] * want[e]; }
      const x = gauss(A, n);
      leg.own.forEach((i, k) => { out[i - 1] = clamp(x[k], -most, most); });
    }
    return out;
  }

  /** Angles of the legs that bring the feet to their goals, with the pelvis turned like rot, at a height, and the weight over c. */
  solvePose(goals, rot, high, c, q = this.q, lay = this.lay, spare = 0.005) {
    const { model } = this, { links } = model;
    for (let j = 0; j < model.n; j++) if (!this.legOf.has(j + 1)) q[j] = model.q[j];
    const hip = matVec(rot, this.hipAt), now = lay.x == null ? links[this.root].body.toWorld(this.hipAt) : null;
    let at = [lay.x ?? now[0], lay.y ?? now[1]];
    this.miss = 0;
    for (let tries = 0; tries < 3; tries++) {
      const base = { R: rot, d: sub([at[0], at[1], high], hip) };
      this.miss = 0;
      for (const g of goals) this.miss = max(this.miss, this.reach.foot(g, base, q, spare));
      const m = this.reach.middle(base, q, this.up2root);
      at = [at[0] + (c[0] - m[0]), at[1] + (c[1] - m[1])];
    }
    lay.x = at[0]; lay.y = at[1];
    return q;
  }

  // ---- arms ---------------------------------------------------------------------------------------

  /** m its end goes up for a radian of joint i. */
  lifting(h, i) { const { model } = this, { ax, p } = model, at = model.links[h.piece].body.toWorld(h.at); return cross([ax[3 * i], ax[3 * i + 1], ax[3 * i + 2]], sub(at, [p[3 * i], p[3 * i + 1], p[3 * i + 2]]))[2]; }

  arms(dt, want) {
    if (!this.lifts) for (const h of this.hands) h.lifted = false;
    const { model, hands, rams } = this, { links } = model, busy = new Set([...this.legOf.keys(), ...this.up2root]), frame = links[0].body, lying = this.mode === 'fall' || this.mode === 'down';
    const goal = new Map();
    // it may not push itself over: when the weight comes near the edge, the arm that pushes stops
    const push = (this.eases || (this.margin < 0.05 && this.over > 0.02)) && !this.plan && !lying;
    for (const h of hands) {
      const { body } = links[h.piece], at = body.toWorld(h.at), vel = body.velocityAt(at), g = want.hands?.[h.name];
      h.now = at; h.vel = vel; h.miss = 0;
      if (!g?.at || lying) continue;
      if (push) this.say(`${h.name} stops pushing: any more and it would push itself over`);
      if (h.chain.some((i) => typeof want.joints?.[links[i].link.id] === 'object')) continue;        // its joints are led one by one, see below
      const shoulder = frame.toWorld(h.shoulder), far = sub(g.at, shoulder), l = length(far), most = 0.97 * h.reach, to = l > most ? add(shoulder, mul(far, most / l)) : g.at;
      h.miss = max(0, l - most);
      const base = { R: frame.rot, d: frame.pos }, q = h.q ??= Float64Array.from(model.q);
      for (const i of h.chain) if (abs(q[i - 1] - model.q[i - 1]) > 0.8) q[i - 1] = model.q[i - 1];
      this.reach.foot({ leg: { own: h.chain, home: h.at, flat: false }, p: to, yaw: 0 }, base, q);
      const v = g.vel ? matTVec(frame.rot, g.vel) : null;
      void v;
      for (const i of h.chain) goal.set(i, { q: q[i - 1], hard: g.hard ?? 0.5 });
    }
    // An angle, or an arm on its way (command/arm.js): the angle each joint should have by now, and how fast it goes there
    for (const [id, to] of Object.entries(want.joints ?? {})) { const i = links.findIndex((l) => l.link.id === id), led = typeof to === 'object' && to ? to : null; if (i > 0 && !busy.has(i) && Number.isFinite(led ? led.q : to)) goal.set(i, led ? { q: led.q, w: led.w || 0, hard: led.hard } : { q: to, hard: 0.6 }); }
    const asked = [], takes = new Map(), { M, h, nv } = model;
    // How hard a led arm has to be speeded up right now, so that the gauges can be read without it
    for (let i = 1; i < links.length; i++) { const r = rams[i], w = goal.get(i)?.w ?? 0; if (!r || busy.has(i)) continue; r.up = (r.up ?? 0) + ((w - (r.w0 ?? 0)) / dt - (r.up ?? 0)) * min(1, dt / 0.03); r.w0 = w; }
    const leads = [...goal].some(([, g]) => g.w !== undefined);
    if (leads || this.eases) model.dynamics();
    for (let i = 1; i < links.length; i++) {
      if (busy.has(i)) continue;
      const r = rams[i], s = this.motors[i], j = i - 1, g = goal.get(i);
      if (g) this.hold[j] = clamp(g.q, this.limits[j][0] + 0.01, this.limits[j][1] - 0.01);
      const h0 = hands.find((h) => (h.touch || (this.lifts && h.lifted)) && h.chain.includes(i)), up = h0 ? this.lifting(h0, i) : 0;
      if (h0 && this.lifts && h0.lifted && !lying) { if (abs(up) < 0.3) continue; this.hold[j] = clamp(model.q[j] + sign(up) * clamp(2 * (0.25 - h0.clear), 0, 0.4), this.limits[j][0] + 0.01, this.limits[j][1] - 0.01); }
      const e = this.hold[j] - model.q[j];
      // It stands on the floor and is told to go further down: a moment to press itself firm, then the oil in it is shut in. Pressed on it would lift the machine off its own feet
      if (r && h0 && h0.touch > 12 && up * e < 0 && !this.lifts) { this.levers[r.id] = 0; r.rests = undefined; continue; }
      if (r) {
        const q = model.q[j], led = g?.w !== undefined, w = g?.w ?? 0;
        let load = r.load(q);
        // It is about to be pushed or pulled over by what this arm leans on or hangs in: the arm gives way, as the waist does
        if (this.eases && !lying && !h0?.touch && !this.lifts && this.runs && !this.dead.has(r.id)) { const out = load - h[5 + i]; if (abs(out) > 0.2 * r.most(q, sign(out))) { this.hold[j] = q; r.rests = undefined; this.levers[r.id] = spool(r.order(q, -sign(out) * 0.5 * r.rate(q)), r); continue; } }
        // less what its own weight and speeding up ask of it
        if (leads) { load -= h[5 + i]; for (let k = 1; k < links.length; k++) if (rams[k]?.up) load -= M[(5 + i) * nv + 5 + k] * rams[k].up; }
        if (r.leads !== leads) { r.leads = leads; r.mean = load; }
        r.mean = r.mean === undefined ? load : r.mean + (load - r.mean) * min(1, dt / 0.25);
        // There, or as far as it gets, at a stop or against something, and nothing moves on: the valve shuts and its oil holds it, until it is off by more
        // than the play of a spool. Pressed on it would take the whole engine to push oil through the relief valve
        r.still = abs(w) < 0.02 && abs(e) < 0.12 && abs(model.w[j]) < 0.03 ? (r.still ?? 0) + dt : 0;
        if (r.rests !== undefined) { if (abs(w) > 0.02 || abs(e) > r.rests) r.rests = undefined; } else if (abs(w) < 0.02 && (abs(e) < (g ? 0.008 : 0.03) || r.still > 0.25)) r.rests = max(0.03, abs(e) + 0.02);
        if (lying || !this.runs || this.dead.has(r.id) || (push && g) || r.rests !== undefined) { this.levers[r.id] = 0; continue; }
        if (!led) { this.levers[r.id] = spool(r.order(q, clamp((g?.hard >= 0.8 ? 14 : 7) * e, -4, 4)), r); continue; }   // a place or an angle alone: open as far as it is off, the rams share the oil by themselves
        // Oil and hoses are a spring with a heavy arm on it. What the gauges show beside that and beside the mean of the last moment is the arm swinging, and the valve gives way to it
        const swing = clamp((T.quick * (r.mean - load)) / max(r.stiff(q), 2e4), -0.6, 0.6), [lo, hi] = this.limits[j];
        let v = clamp(5 * e + w + 0.04 * r.up + swing, -4, 4);                                        // a spool and its oil are 40 ms behind
        // no faster than the valve lets it, and into the end of its way only as slowly as the valve can still shut
        v = clamp(v, -r.rate(q), r.rate(q));
        if (q + v * 0.05 > hi - 0.005) v = min(v, (hi - 0.005 - q) / 0.05);
        if (q + v * 0.05 < lo + 0.005) v = max(v, (lo + 0.005 - q) / 0.05);
        asked.push({ r, q, v });
        for (const pump of r.bank?.pumps ?? []) takes.set(pump, (takes.get(pump) ?? 0) + abs(r.uses(q, v)) / r.bank.pumps.length);
      }
      else if (s) { const most = 0.9 * s.kt * s.maxA; this.joints[links[i].link.index] = { tau: 0, q: this.hold[j], w: 0, kp: 3 * most, kd: 0.2 * most }; }
    }
    // The arms get what the legs leave: all of them slower together, or a blow would take the oil from the leg it stands on
    let may = 1;
    for (const [pump, much] of takes) may = min(may, max(0.15 * much, 0.95 * (this.gives.get(pump) || 0) - 0.7 * (this.shut ? 0 : this.legsNeed?.get(pump) ?? 0)) / max(much, 1e-9));
    // But a blow on feet that all stand takes all there is, and each joint what it gets: the lightest goes first, and the arm whips. Legs that only stand hold by the
    // oil that is in them; a share for them, whenever they were just levelling the trunk, left a blow a quarter of its valve and 1.5 m/s
    if ((this.shut || !this.plan) && [...goal].some(([, g]) => g.hard >= 0.8)) may = 1;
    for (const { r, q, v } of asked) this.levers[r.id] = spool(r.order(q, may * v), r);
  }

  // ---- what became of it ----------------------------------------------------------------------------

  get state() {
    const { model, feet, hands, rams } = this, full = {}, load = {};
    model.links.forEach(({ link }, i) => { const r = rams[i]; if (!r) return; const q = model.q[i - 1], l = r.load(q); load[link.id] = l; full[link.id] = abs(l) / max(1, r.most(q, sign(l))); });
    return {
      mode: this.mode, com: model.com, vel: model.vel, capture: this.capture, margin: this.margin, steps: this.steps, full, load, said: this.said.map((s) => s.text),
      feet: Object.fromEntries([...feet].map(([n, f]) => [n, { on: !f.swing, N: f.N, at: f.at }])), hands: Object.fromEntries(hands.map((h) => [h.name, { at: h.now, vel: h.vel, miss: h.miss }])),
      oil: { clock: this.clock, shut: this.shut, need: this.need ?? 0, gives: [...(this.gives?.values() ?? [])].reduce((s, x) => s + x, 0) }, levers: this.levers,
    };
  }
}

// ---- small geometry -------------------------------------------------------------------------------

/** The corners of a cloud of points that can be the lowest one, however it is turned. */
function spread(points) {
  const out = new Set();
  for (const k of [0, 1, 2]) for (let a = 0; a < 16; a++) for (const s of [-0.5, 0, 0.5]) {
    const d = [0, 0, 0]; d[k] = s; d[(k + 1) % 3] = cos((a * PI) / 8); d[(k + 2) % 3] = sin((a * PI) / 8);
    out.add(points.reduce((b, p) => { const x = dot(p, d); return x > b.x ? { x, p } : b; }, { x: -Infinity, p: points[0] }).p);
  }
  return [...out];
}

/** The small turn, as a vector in the room, that leads from the attitude `to` to the attitude `is`. */
function twist3(is, to) {
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++) { const c = cross([to[k], to[k + 3], to[k + 6]], [is[k], is[k + 3], is[k + 6]]); for (let e = 0; e < 3; e++) o[e] += 0.5 * c[e]; }
  return o;
}
const mul2 = ([x, y], s) => [x * s, y * s];
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1];
const mean2 = (l) => [0, 1].map((k) => l.reduce((s, p) => s + p[k], 0) / l.length);
const meanYaw = (list, usual) => (list.length ? atan2(list.reduce((s, a) => s + sin(a), 0), list.reduce((s, a) => s + cos(a), 0)) : usual);
const ease = (x) => { x = clamp(x, 0, 1); return [x ** 3 * (10 - 15 * x + 6 * x * x), 30 * x * x * (1 - x) ** 2]; };
const tilt = (b, l) => { const [cp, sp, cr, sr] = [cos(b), sin(b), cos(l), sin(l)]; return [cp, sp * sr, sp * cr, 0, cr, -sr, -sp, cp * sr, cp * cr]; };

/** An order a spool makes something of: below a crack it does nothing, so it is given in short sips. */
function spool(u, r) {
  if (abs(u) >= CRACK) { r.y = 0; return clamp(u, -1, 1); }
  r.y += u;
  if (abs(r.y) < CRACK) return 0;
  const out = sign(r.y) * CRACK;
  r.y -= out;
  return out;
}

/** Position, speed and acceleration of a path from (x0, v0, a0) to (x1, v1, a1) in T. */
function quintic(x0, v0, a0, x1, v1, a1, T) {
  const h = x1 - x0, T2 = T * T, T3 = T2 * T;
  return [x0, v0, a0 / 2, (20 * h - (8 * v1 + 12 * v0) * T - (3 * a0 - a1) * T2) / (2 * T3), (-30 * h + (14 * v1 + 16 * v0) * T + (3 * a0 - 2 * a1) * T2) / (2 * T3 * T), (12 * h - 6 * (v1 + v0) * T - (a0 - a1) * T2) / (2 * T3 * T2)];
}
const at5 = (k, t) => [k[0] + t * (k[1] + t * (k[2] + t * (k[3] + t * (k[4] + t * k[5])))), k[1] + t * (2 * k[2] + t * (3 * k[3] + t * (4 * k[4] + t * 5 * k[5]))), 2 * k[2] + t * (6 * k[3] + t * (12 * k[4] + t * 20 * k[5]))];

function gauss(A, n) {
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let i = k + 1; i < n; i++) if (abs(A[i][k]) > abs(A[best][k])) best = i;
    [A[k], A[best]] = [A[best], A[k]];
    for (let i = 0; i < n; i++) { if (i === k) continue; const f = A[i][k] / (A[k][k] || 1e-12); if (f) for (let j = k; j <= n; j++) A[i][j] -= f * A[k][j]; }
  }
  return A.slice(0, n).map((r, k) => r[n] / (r[k] || 1e-12));
}

function hull2(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

/** An outline drawn in by d on every side, as far as that goes. */
function shrink(h, d) {
  if (!d || h.length < 3) return h;
  let out = h;
  h.forEach((a, i) => {
    const b = h[(i + 1) % h.length], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], side = (p) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] - d, next = [];
    out.forEach((p, k) => { const q = out[(k + 1) % out.length], x = side(p), y = side(q); if (x >= 0) next.push(p); if ((x > 0 && y < 0) || (x < 0 && y > 0)) next.push(mix(p, q, x / (x - y))); });
    out = next;
  });
  return out.length ? out : [mean2(h)];
}

/** How far its middle is from its edges. */
function deep(h) { let lo = 0, hi = 2; if (h.length < 3) return 0; for (let k = 0; k < 12; k++) { const d = (lo + hi) / 2, s = shrink(h, d); if (s.length > 2) lo = d; else hi = d; } return lo; }

/** m inside the outline, below zero: outside. */
function inside(h, p) {
  if (h.length > 2) {
    let least = Infinity;
    h.forEach((a, i) => { const b = h[(i + 1) % h.length], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; least = min(least, ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l); });
    if (least >= 0) return least;
  }
  const n = nearest(h, p);
  return -hypot(p[0] - n[0], p[1] - n[1]);
}

/** The point of the outline or its inside nearest to p. */
function nearest(h, p) {
  if (!h.length) return [...p];
  if (h.length === 1) return [...h[0]];
  if (h.length > 2 && h.every((a, i) => { const b = h[(i + 1) % h.length]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0; })) return [p[0], p[1]];
  let best = null, least = Infinity;
  h.forEach((a, i) => { const b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), q = [a[0] + t * dx, a[1] + t * dy], d = hypot(q[0] - p[0], q[1] - p[1]); if (d < least) { least = d; best = q; } });
  return best;
}

/** m between two flat shapes, below nought when they lie on each other (corners in any order). */
function apart(p, q) {
  let best = -Infinity;
  for (const h of [hull2(p), hull2(q)]) h.forEach((a, i) => {
    const b = h[(i + 1) % h.length], l = hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-9) return;
    const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], reach = (s) => s.map((c) => c[0] * n[0] + c[1] * n[1]), x = reach(p), y = reach(q);
    best = max(best, min(...x) - max(...y), min(...y) - max(...x));
  });
  return best > -Infinity ? best : hypot(p[0][0] - q[0][0], p[0][1] - q[0][1]);                       // two points have no side to look along
}

/** m from p to the outline along u. */
function ray(h, p, u) {
  let far = 0;
  h.forEach((a, i) => { const b = h[(i + 1) % h.length], e = sub2(b, a), d = u[0] * e[1] - u[1] * e[0]; if (abs(d) < 1e-9) return; const r = sub2(a, p), t = (r[0] * e[1] - r[1] * e[0]) / d, s = (r[0] * u[1] - r[1] * u[0]) / d; if (t >= 0 && s >= 0 && s <= 1) far = max(far, t); });
  return far;
}
export { T as tune, words, hull2, inside, nearest, normalize };
