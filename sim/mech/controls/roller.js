// For machines whose arms hang on servos, rams or bare motors, with the face of the balance (../index.js), which reckons in torques: want in, orders out.
// There is nothing to balance: it drives, and holds its arms where they were asked to be. Every joint is told what its kind of drive understands:
// a joint drive a torque, a servo an angle, a valve how far to open, a bare motor how hard to pull.
//
//   const r = new Roller(machine, power, body)       body: controls(robot)
//   r.want = { go, hands, joints, motors, limp }
//   r.step(dt) → { [link]: { tau, q, w, kp, kd } }   480 times a second
//   r.orders() → { drive, set }                      60 times a second
//
// It pushes on nothing but motors and valves. What the machine cannot do it does not do.

import { add, sub, mul, length, clamp } from '../../world.js';
import { Model } from '../model.js';
import { reachFor } from '../anatomy.js';

const { PI, abs, min, max, sqrt, exp, atan2, hypot } = Math, EVERY = 2;

/** The number a drive that takes no torque is told, so that its joint goes to `next` with speed v: an angle for a servo, how far to open for a valve, how hard to pull for a motor. share: by hand */
export function orderFor(m, { q, w = 0, next = q, v = 0, hold = 0, share, lo = -1e3, hi = 1e3 }) {
  const rate = m.rate || 1;
  if (m.by === 'angle') return (180 / PI) * (share === undefined ? next : clamp(q + share * rate * 0.1, lo, hi));
  if (share !== undefined) return share;
  if (m.by === 'oil') return valve(m, q, v + clamp(6 * (next - q), -rate, rate));
  return clamp((v + 14 * (next - q)) / rate + 0.9 * (hold / (m.Nm || 1)) - (0.02 * w) / rate, -1, 1);
}

/** How far a valve opens for that many rad/s: the oil the ram or motor swallows at this angle against what a full opening lets through. */
function valve(m, q, w) {
  if (m.D) return tight(clamp((w * m.D) / m.flow, -1, 1));
  const out = w * m.lever(q);                                             // m/s the rod goes out
  return tight(clamp((out * (out > 0 ? m.front : m.back)) / m.flow, -1, 1));
}

export class Roller {
  constructor(machine, power, body) {
    this.machine = machine; this.power = power; this.body = body;
    this.want = null; this.time = 0; this.count = 0; this.steps = 0; this.said = []; this.joints = {}; this.set = {}; this.gyros = []; this.legs = [];
    this.mode = 'stand'; this.rest = new Map(); this.goals = new Map();
    this.look();
    this.facts = { mass: this.model.mass, height: this.model.com[2], hip: body.names.parts.hips.at[2] - body.floor, k: body.person, joints: {}, legs: [], hands: Object.fromEntries(this.hands.map((h) => [h.name, { shoulder: h.shoulder, reach: h.reach, chain: h.ids }])) };
  }

  say(text) { if (this.said.at(-1)?.text !== text) this.said.push({ t: this.time, text }); if (this.said.length > 12) this.said.shift(); }

  look() {
    const { machine, body } = this, model = this.model = new Model(machine).read(), at = new Map(model.links.map((l, i) => [l.link.id, i]));
    this.loose = machine.links.reduce((k, l) => k + (l.loose ? 1 : 0), 0);
    const chain = (ids) => ids.map((id) => at.get(id));
    this.hands = body.ends.hands.map((h) => ({ name: h.name, ids: body.chains[h.name], chain: chain(body.chains[h.name]), at: h.at, shoulder: h.shoulder, reach: h.reach })).filter((h) => !h.chain.includes(undefined)).map((h) => ({ ...h, piece: h.chain.at(-1) }));
    this.js = Object.values(body.names.byId).map((j) => ({ id: j.id, i: at.get(j.id), m: j.mover, link: j.link })).filter((j) => j.i !== undefined);
    this.limits = model.links.slice(1).map(({ link }) => link.def.limits ?? [-1e3, 1e3]);
    this.q0 = Float64Array.from(this.limits, ([lo, hi]) => clamp(0, lo + 0.01, max(lo + 0.01, hi - 0.01)));
    this.goal = Float64Array.from(model.q);
    this.rate = new Float64Array(model.n);
    this.home = { yaw: this.yaw };
  }

  get yaw() { const { rot } = this.model.links[0].body; return atan2(rot[3], rot[0]); }
  top() { return this.body.ground.top; }

  step(dt) {
    this.time += dt;
    if (this.machine.build !== this.model.build || this.machine.links.reduce((k, l) => k + (l.loose ? 1 : 0), 0) !== this.loose) this.look();
    if (this.count++ % EVERY === 0) this.think(dt * EVERY);
    return this.joints;
  }

  think(dt) {
    const { model } = this, want = this.want ?? {}, n = model.n;
    model.read(); model.dynamics();
    const go = want.go;
    this.mode = go && (hypot(...(go.v ?? [0, 0])) > 0.02 || abs(go.w ?? 0) > 0.05) ? 'walk' : 'stand';
    this.joints = {}; this.set = {};
    if (want.limp) { this.mode = 'off'; for (const j of this.js) if (j.m?.by === 'torque') this.joints[j.link] = { tau: 0, q: 0, w: 0, kp: 0, kd: 0 }; return; }
    const target = this.aimFor(want), frame = model.links[0].body;
    void frame;
    for (const j of this.js) {
      const k = j.i - 1, { m } = j, q = model.q[k], w = model.w[k], share = want.motors?.[j.id];
      if (!m || m.by === 'shot') continue;
      // the goal goes no faster than the drive can, and is met with that speed
      const most = 0.9 * (m.rate || 1) * dt, was = this.goal[k], [lo, hi] = this.limits[k];
      const next = this.goal[k] = share !== undefined ? q : was + clamp(clamp(target[k], lo, hi) - was, -most, most), v = this.rate[k] = share !== undefined ? 0 : (next - was) / dt;
      const hold = model.h[6 + k], I = max(1e-5, model.M[(6 + k) * model.nv + 6 + k] + m.inertia);
      if (m.by === 'torque') {
        if (share !== undefined) { this.joints[j.link] = { tau: share * m.Nm, q, w, kp: 0, kd: 0 }; continue; }
        const kp = min(I * 900, m.Nm / 0.06), kd = 1.6 * sqrt(kp * I);
        this.joints[j.link] = { tau: hold, q: next, w: v, kp, kd };
      } else this.set[j.id] = orderFor(m, { q, w, next, v, hold, share, lo, hi });
    }
    this.engines(dt);
    if (this.gasps) for (const j of this.js) if (j.m?.by === 'oil') this.set[j.id] = 0;
  }

  /** An engine turns fast while oil or a clutch is asked for and slowly else; the pedal follows the needle (as mech-oil does it). A throttle told by hand wins over it. */
  engines(dt) {
    const go = this.want?.go, busy = Object.values(this.set).some((x) => abs(x) > 0.02) || (go && (hypot(...(go.v ?? [0, 0])) > 0.02 || abs(go.w ?? 0) > 0.02));
    this.busy = busy ? 1 : max(0, (this.busy ?? 0) - dt / 0.8);
    for (const u of this.power?.engines?.units ?? []) {
      const { engine } = u, top = engine.top ?? 5000, aim = this.busy ? 0.62 * top : 1.4 * (engine.idle ?? 900);
      u.gas = clamp((u.gas ?? 0.2) + 0.0012 * dt * (aim - engine.rpm), 0, 1);
      this.set[u.id] = engine.diesel ? clamp(aim / top, 0, 1) : clamp(u.gas + 0.0011 * (aim - engine.rpm), 0.02, 1);
    }
    // A pump takes its torque by the pressure, however slowly it turns, and an engine has the less of it the slower it goes: pressed against something that does not
    // give way it is dragged down until it stops. So the sticks go back before it dies, as anybody at the levers of a digger does: the arms shut (what is shut holds),
    // the tracks slower, until it has its breath again
    const pumped = this.power?.engines?.units.find(({ engine }) => engine.on && this.js.some((j) => j.m?.by === 'oil')), idle = pumped?.engine.idle ?? 900, rpm = pumped?.engine.rpm ?? 1e4;
    if (rpm < 1.2 * idle) this.gasps = true; else if (rpm > 1.9 * idle) this.gasps = false;
    this.breath = !pumped ? 1 : this.gasps ? 0 : clamp((rpm - 1.2 * idle) / (0.7 * idle), 0, 1);
  }

  /** Joint angles for what is wanted: hands that go to a place, joints with an angle of their own, the rest as drawn. */
  aimFor(want) {
    const { model } = this, frame = model.links[0].body, out = Float64Array.from(this.q0), held = new Map();
    for (const [id, x] of Object.entries(want.joints ?? {})) { const j = this.js.find((y) => y.id === id); if (j) { const to = typeof x === 'object' ? x.q : x; out[j.i - 1] = to; held.set(j.i - 1, to); } }
    for (const id of Object.keys(want.motors ?? {})) { const j = this.js.find((y) => y.id === id); if (j) held.set(j.i - 1, model.q[j.i - 1]); }
    const asked = this.hands.filter((h) => want.hands?.[h.name]?.at), goals = [], free = new Set();
    for (const h of this.hands) {
      const body = model.links[h.piece].body;
      h.now = body.toWorld(h.at); h.vel = body.velocityAt(h.now); h.miss = 0;
    }
    if (!asked.length) { this.seek = null; return out; }
    for (const h of asked) {
      // seen from the trunk, and no further away than the arm is long
      const w = want.hands[h.name], ahead = w.vel ? mul(w.vel, 0.02) : [0, 0, 0], up = model.links[model.links[h.chain[0]].parent].body, root = up.toWorld(h.shoulder), far = sub(add(w.at, ahead), root), l = length(far), most = 0.985 * h.reach;
      h.miss = max(0, l - most);
      goals.push({ piece: h.piece, p: h.at, to: frame.toLocal(l > most ? add(root, mul(far, most / l)) : w.at) });
      for (const i of model.paths[h.piece]) free.add(i - 1);
    }
    if (asked.every((h) => h.chain.every((i) => held.has(i - 1)))) { this.seek = null; return out; }      // the arms themselves know their angles (command/arm.js)
    // the waist helps only when it is not told where to be; what is held stays
    const limits = this.limits.map(([lo, hi], k) => (held.has(k) ? [held.get(k), held.get(k)] : free.has(k) ? [lo + 0.01, max(lo + 0.01, hi - 0.01)] : [out[k], out[k]]));
    const start = this.seek ?? Float64Array.from(model.q);
    limits.forEach(([lo, hi], k) => { start[k] = clamp(start[k], lo, hi); });
    let best = reachFor(model, start, goals, { limits, tries: this.seek ? 4 : 30, keep: 3e-3 });
    // stuck in a corner: once more from the middle of every joint, but not at every tick
    if (best.miss > 0.15 * max(...asked.map((h) => h.reach)) && this.count - (this.again ?? -999) > 60) {
      this.again = this.count;
      const other = reachFor(model, Float64Array.from(limits, ([lo, hi]) => clamp((lo + hi) / 2, lo, hi)), goals, { limits, tries: 40, keep: 3e-3 });
      if (other.miss < 0.7 * best.miss) best = other;
    }
    this.seek = best.q;
    for (const k of free) if (!held.has(k)) out[k] = best.q[k];
    return out;
  }

  /** For power: the wheels as throttle, turn and strafe, and what is told by a number of its own. */
  orders() {
    const { ground } = this.body, go = this.want?.go, out = { set: { ...this.set } };
    if (!go || !ground.driven) { this.trim = this.twist = 0; return out; }
    const [f, l] = go.v ?? [0, 0], all = ground.full || ground.top / 0.85, { body } = this.model.links[0], turnMost = this.turnMost ??= this.fullTurn();
    const slip = (go.w ?? 0) - this.turned(body);
    // a valve lets through more or less with the load, a motor sags: the rims tell how fast they really go, and the stick follows that
    const on = (ground.rims ?? []).filter((r) => !this.machine.links[r.index]?.loose), rim = on.length ? on.reduce((q, r) => q + (this.machine.links[r.index].spin?.rate ?? 0) * r.r, 0) / on.length : f;
    this.trim = Math.abs(f) < 0.01 ? 0 : clamp((this.trim ?? 0) + (1.5 / 60) * (f - rim) / (all || 1), -0.5, 0.5);
    // the same for turning: bands scrub sideways, and by how much nobody knows before
    this.twist = Math.abs(go.w ?? 0) < 0.02 ? 0 : clamp((this.twist ?? 0) + (1.5 / 60) * slip / turnMost, -0.25, 0.25);
    out.drive = [clamp(f / (all || 1) + this.trim, -1, 1), clamp((go.w ?? 0) / turnMost + 0.5 * slip / turnMost + this.twist, -1, 1), ground.side ? clamp(l / (all || 1), -1, 1) : 0];
    if (this.breath < 1 && (ground.rims ?? []).length) out.drive = out.drive.map((x) => x * this.breath);
    return out;
  }
  /** rad/s about its own upright, as a gyro would tell. */
  turned(body) { const { rot, ang } = body; return ang[0] * rot[2] + ang[1] * rot[5] + ang[2] * rot[8]; }
  /** rad/s when the wheels of one side run full ahead and the others full back, without slipping. */
  fullTurn() {
    const { robot } = this.machine, ws = robot.links.filter((l) => this.body.ground.ids.includes(l.id)), ys = ws.map((l) => l.at[1]), wide = max(...ys) - min(...ys);
    return max(0.2, (2 * (this.body.ground.full || this.body.ground.top / 0.85)) / max(0.02, wide));
  }

  get state() {
    const { model } = this, full = {};
    for (const j of this.js) { const s = this.power?.servos?.find((x) => x.link === j.link), a = this.joints[j.link]; full[j.id] = s?.maxA ? min(1, abs(s.amps ?? 0) / s.maxA) : a ? min(1, abs(a.tau) / (j.m?.Nm || 1)) : abs(this.set[j.id] ?? 0); }
    return { mode: this.mode, com: model.com, vel: model.vel, capture: [model.com[0], model.com[1]], margin: 0, steps: 0, full, said: this.said.map((s) => s.text), feet: {}, hands: Object.fromEntries(this.hands.map((h) => [h.name, { at: h.now, vel: h.vel, miss: h.miss }])) };
  }
}
const tight = (u) => (abs(u) < 0.02 ? 0 : u);
void exp;
