// STAND-IN. NOT FOR FIGHTS. Testbench's own way of keeping a body up, on our engine: a hidden force and torque hold the trunk where the
// motor layer wants it, and the joints follow by computed torque (world.js control() there: M * acceleration + bias, cut to what the
// motors give). With it any shape stands, which is why it may never decide anything. It is here for two things:
//   - to try the language, the senses and the sandbox while the real balance (../index.js) is being made
//   - to measure what the same control is worth without the hidden force: new Puppet(machine, { power, hidden: false })
// It has the same face as Mech, so that everything above it can't tell the difference.
import { Mech } from '../index.js';
import { pose, place, about } from '../anatomy.js';
import { choleskySolve } from '../model.js';
import { add, sub, mul, cross, length, matVec, matMul, matTVec, clamp } from '../../world.js';

const { PI, cos, sin, hypot, atan2, exp, abs, min, max, sqrt } = Math;
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const smooth = (s) => { s = clamp(s, 0, 1); return s * s * (3 - 2 * s); };
const turned = (yaw) => [cos(yaw), -sin(yaw), 0, sin(yaw), cos(yaw), 0, 0, 0, 1];
const transpose = (R) => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];

/** Turning that brings the axes of R to those of G, as one vector. */
function turnTo(R, G) {
  const e = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const x = cross([R[c], R[3 + c], R[6 + c]], [G[c], G[3 + c], G[6 + c]]);
    for (let a = 0; a < 3; a++) e[a] += 0.5 * x[a];
  }
  return e;
}

/** Joint angles that bring points where they should be, seen from the trunk. goals: [{ piece, p, to, R? }]. Damped least squares from q. */
export function follow(model, q, goals, limits, tries = 4) {
  const n = q.length;
  for (let k = 0; k < tries; k++) {
    const P = pose(model, q), A = new Float64Array(n * n), b = new Float64Array(n);
    for (const g of goals) {
      const here = P[g.piece], at = place(here, g.p), e = sub(g.to, at), tilt = g.R ? turnTo(here.R, g.R) : null;
      const path = model.paths[g.piece].map((i) => {
        const up = P[model.links[i].parent], axis = matVec(up.R, model.links[i].axis), o = place(up, model.links[i].at);
        return { j: i - 1, move: cross(axis, sub(at, o)), axis };
      });
      for (const x of path) {
        for (let a = 0; a < 3; a++) b[x.j] += x.move[a] * e[a] + (tilt ? 0.04 * x.axis[a] * tilt[a] : 0);
        for (const y of path) for (let a = 0; a < 3; a++) A[x.j * n + y.j] += x.move[a] * y.move[a] + (tilt ? 0.04 * x.axis[a] * y.axis[a] : 0);
      }
    }
    for (let i = 0; i < n; i++) A[i * n + i] += 2e-5;
    if (!choleskySolve(A, b, n)) break;
    let most = 0;
    for (let i = 0; i < n; i++) { const d = clamp(b[i], -0.35, 0.35); most = max(most, abs(d)); q[i] = clamp(q[i] + d, limits[i][0], limits[i][1]); }
    if (most < 1e-4) break;
  }
  return q;
}

export class Puppet extends Mech {
  constructor(machine, { power = null, hidden = true } = {}) {
    super(machine, { power });
    this.hidden = hidden;
    this.push = null;                                                     // the hidden force, N and N m
    this.hiddenJ = 0;                                                     // J it has put in
    this.walkOn = { phase: 0, weight: 0, speed: 0 };
    this.qr = null;
  }

  step(dt) {
    super.step(dt);
    const frame = this.model.links[0].body;
    if (this.push && this.hidden) {
      const [f, t] = this.push;
      frame.impulse(mul(f, dt), frame.com);
      frame.twist(mul(t, dt));
      for (let a = 0; a < 3; a++) this.hiddenJ += dt * abs(f[a] * frame.vel[a] + t[a] * frame.ang[a]);
    }
    return this.joints;
  }

  think(dt) {
    const { model } = this, want = this.want ?? {};
    model.read();
    this.sense();
    if (want.limp || !this.legs.length || !this.alive()) { this.push = null; this.mode = want.limp ? 'off' : 'down'; this.slack(); return; }
    if (this.hidden) this.mode = 'stand'; else this.judge(dt, want);
    if (this.mode === 'fall' || this.mode === 'down') { this.push = null; this.brace(); return; }
    this.margin = 0.05;
    this.steer(dt, want);
    model.dynamics();
    this.drive(dt, want);
  }

  /** The place under the body, moved by what is wanted, and the feet that follow it. After Testbench's locomote() and stepFeet(). */
  steer(dt, want) {
    const { legs, model, facts } = this, frame = model.links[0].body, k = facts.k, g = this.walkOn;
    if (!this.at) {
      const yaw = this.yaw, mid = legs.reduce((s, l) => add(s, this.feet.get(l.name).at), [0, 0, 0]).map((x) => x / legs.length), h = legs.reduce((s, l) => add(s, l.home), [0, 0, 0]).map((x) => x / legs.length);
      this.at = [mid[0] - cos(yaw) * h[0] + sin(yaw) * h[1], mid[1] - sin(yaw) * h[0] - cos(yaw) * h[1], yaw];
      for (const l of legs) { const f = this.feet.get(l.name); f.set = { p: [f.at[0], f.at[1], 0], yaw: f.yaw, swing: null }; }
      void frame;
    }
    const go = want.go ?? { v: [0, 0], w: 0 }, top = this.top(), pace = hypot(...go.v), v = pace > top ? go.v.map((x) => (x * top) / pace) : go.v;
    const c = cos(this.at[2]), s = sin(this.at[2]), vel = this.vel = [c * v[0] - s * v[1], s * v[0] + c * v[1]];
    this.at = [this.at[0] + vel[0] * dt, this.at[1] + vel[1] * dt, wrap(this.at[2] + go.w * dt)];
    this.home = { yaw: this.at[2] };
    const speed = hypot(...vel) + abs(go.w) * 0.12, moving = speed > 0.03, duty = 0.62, cycle = 2 * this.beat() / 0.76;
    const homeOf = (l, at) => [at[0] + cos(at[2]) * l.home[0] - sin(at[2]) * l.home[1], at[1] + sin(at[2]) * l.home[0] + cos(at[2]) * l.home[1], at[2]];
    if (moving && !g.moving) g.phase = duty;
    g.moving = moving || (g.moving && legs.some((l) => this.feet.get(l.name).set.swing));
    if (g.moving) g.phase = (g.phase + dt / cycle) % 1;
    legs.forEach((l, i) => {
      const f = this.feet.get(l.name).set, ph = (g.phase + (i % 2) * 0.5) % 1;
      if (g.moving && ph >= duty) {
        f.swing ??= { from: [...f.p], yaw: f.yaw };
        const u = (ph - duty) / (1 - duty), left = (1 - u) * (1 - duty) * cycle, ahead = left + duty * cycle * 0.42, e = smooth(u);
        const to = homeOf(l, [this.at[0] + vel[0] * ahead, this.at[1] + vel[1] * ahead, this.at[2] + go.w * (left + duty * cycle * 0.4)]);
        f.p = [f.swing.from[0] + e * (to[0] - f.swing.from[0]), f.swing.from[1] + e * (to[1] - f.swing.from[1]), 0.1 * k * sin(PI * u)];
        f.yaw = f.swing.yaw + e * wrap(to[2] - f.swing.yaw);
      } else if (f.swing) { f.swing = null; f.p[2] = 0; this.steps++; }
    });
    // over the foot that stands
    let shift = [0, 0], weight = 0;
    for (const l of legs) { const f = this.feet.get(l.name).set, w = f.swing ? 0.02 : 1, h = homeOf(l, this.at); shift = [shift[0] + w * (f.p[0] - h[0] + (h[0] - this.at[0]) * (g.moving ? 1 : 0)), shift[1] + w * (f.p[1] - h[1] + (h[1] - this.at[1]) * (g.moving ? 1 : 0))]; weight += w; }
    const goal = g.moving ? shift.map((x) => 0.45 * x / weight) : [0, 0], q = 1 - exp(-dt * 9);
    this.sway ??= [0, 0];
    if (!Array.isArray(this.lean2)) this.lean2 = [0, 0];
    this.lean2 = [this.lean2[0] + q * (goal[0] - this.lean2[0]), this.lean2[1] + q * (goal[1] - this.lean2[1])];
  }

  /** Reference pose, computed torque, and what the trunk still lacks: that is the hidden force. */
  drive(dt, want) {
    const { model, legs, hands, limits } = this, { n, nv, M, h } = model, hips = want.hips ?? {}, frame = model.links[0].body;
    const yaw = this.at[2], R = this.lean(want), floor = this.floorOf();
    const along = (x, y) => [cos(yaw) * x - sin(yaw) * y, sin(yaw) * x + cos(yaw) * y];
    const off = along(hips.forward ?? 0, hips.left ?? 0), hipAt = this.hipAt ??= [0, 0, legs.reduce((s, l) => s + l.hip[2], 0) / legs.length];
    const up = hipAt[2] - floor - this.drop + clamp(hips.height ?? 0, -0.5 * hipAt[2], 0) - (this.walkOn.moving ? 0.03 * hipAt[2] : 0);
    const middle = [this.at[0] + off[0] + this.lean2[0], this.at[1] + off[1] + this.lean2[1], up];
    const origin = sub(middle, matVec(R, hipAt)), T = transpose(R), seen = (p) => matVec(T, sub(p, origin));
    // angles of all joints for that pose
    const goals = legs.map((l) => { const { p, yaw: a } = this.feet.get(l.name).set; return { piece: l.piece, p: l.home, to: seen(p), R: matMul(T, turned(a)) }; });
    const q = this.qr ??= Float64Array.from(this.q0), free = new Set();
    for (const hand of hands) {
      const goal = want.hands?.[hand.name];
      const now = model.links[hand.piece].body.toWorld(hand.at);
      hand.miss = goal ? length(sub(goal.at, now)) : 0; hand.now = now; hand.vel = model.links[hand.piece].body.velocityAt(now);
      if (goal) { goals.push({ piece: hand.piece, p: hand.at, to: seen(goal.at) }); hand.chain.forEach((i) => free.add(i - 1)); }
    }
    const legJoint = this.legJoint ??= new Set(legs.flatMap((l) => l.chain.map((i) => i - 1))), before = this.last ?? Float64Array.from(q), slow = 1 - exp(-dt * 14);
    for (let i = 0; i < n; i++) if (!legJoint.has(i) && !free.has(i)) q[i] += slow * (this.q0[i] - q[i]);
    follow(model, q, goals, limits);
    for (let i = 0; i < n; i++) { const given = want.joints?.[model.links[i + 1].link.id], asked = given?.q ?? given; if (asked !== undefined) q[i] = clamp(asked, limits[i][0], limits[i][1]); }
    // accelerations that lead there
    const acc = this.acc ??= new Float64Array(nv), kp = 900, kd = 60, rate = this.rate ??= new Float64Array(n);
    for (let i = 0; i < n; i++) {
      rate[i] += 0.5 * (clamp((q[i] - before[i]) / dt, -30, 30) - rate[i]);
      acc[6 + i] = clamp(kp * (q[i] - model.q[i]) + kd * (rate[i] - model.w[i]), -900, 900);
    }
    this.last = Float64Array.from(q);
    const goal = add(origin, matVec(R, frame.comLocal)), e = turnTo(frame.rot, R);
    const was = this.goalWas ?? goal, vel = mul(sub(goal, was), 1 / dt);
    this.goalWas = goal;
    this.goalVel = (this.goalVel ?? [0, 0, 0]).map((v, a) => v + 0.3 * (vel[a] - v));
    for (let a = 0; a < 3; a++) {
      acc[a] = clamp(200 * (goal[a] - frame.com[a]) + 28 * (this.goalVel[a] - frame.vel[a]), -40, 40);
      acc[3 + a] = clamp(300 * e[a] - 34 * frame.ang[a], -200, 200);
    }
    // joint torques, cut to what the motors have, and what is missing at the trunk
    this.limitsNow(want);
    const tau = new Float64Array(nv);
    for (let r = 0; r < nv; r++) { let s = h[r]; for (let c = 0; c < nv; c++) s += M[r * nv + c] * acc[c]; tau[r] = s; }
    const joints = {}, effort = this.effort = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const t = effort[i] = clamp(tau[6 + i], this.lo[i], this.hi[i]);
      joints[model.links[i + 1].link.index] = { tau: t, q: q[i], w: 0, kp: 0, kd: 0 };
    }
    this.joints = joints;
    this.push = [[tau[0], tau[1], tau[2]], [tau[3], tau[4], tau[5]]];
    this.most = max(this.most ?? 0, hypot(tau[0], tau[1], tau[2]));
    for (const leg of legs) this.feet.get(leg.name).swing = null;
    void about; void matTVec; void min; void sqrt; void atan2;
  }
}
