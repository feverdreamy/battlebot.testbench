// Where an arm really gets to, and how fast. A place is given in the trunk's frame; back comes the angle and the speed of every joint
// of that arm, within its stops, no faster than its motors turn and no harder than they pull. The balance must never be asked for
// anything else: it cannot see that a shoulder is at its stop or that a blow would need three times the torque, keeps pulling, and as
// the arm does not give, the trunk does.
//
// Works for any chain of hinges, however many. Two steps: the angles for that place (damped least squares over this one chain, from
// the angles of the tick before), then every joint on its way there, speeding up and braking as its motor can.
import { about } from '../anatomy.js';
import { add, sub, mul, dot, cross, length, matVec, matMul, clamp } from '../../world.js';

const REST = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const THROUGH = 0.35, FLIES = 2.5;                    // rad a hand may be too fast to stop at its goal: one that strikes, and one that is thrown and does not mean to stop there (controls/fists.js)
const GIVES = 0.8;                                    // of the torque on its sheet an arm that is thrown gets out of a motor: gravity, the gear and the balance of the body take the rest
const { abs, max, min, sqrt } = Math;

/** a x = b for a symmetric 3 x 3 matrix, as [xx, xy, xz, yy, yz, zz]. */
function solve3([a, b, c, d, e, f], v) {
  const A = d * f - e * e, B = c * e - b * f, C = b * e - c * d, det = a * A + b * B + c * C || 1e-12;
  return [
    (A * v[0] + B * v[1] + C * v[2]) / det,
    (B * v[0] + (a * f - c * c) * v[1] + (b * c - a * e) * v[2]) / det,
    (C * v[0] + (b * c - a * e) * v[1] + (a * d - b * b) * v[2]) / det,
  ];
}

/** a x = b for a few unknowns, by elimination: a symmetric, all on its diagonal above nought. */
function solveN(a, b) {
  const n = b.length, A = a.map((r, i) => [...r, b[i]]);
  for (let k = 0; k < n; k++) for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; for (let j = k; j <= n; j++) A[i][j] -= f * A[k][j]; }
  const x = new Array(n);
  for (let k = n - 1; k >= 0; k--) { x[k] = A[k][n]; for (let j = k + 1; j < n; j++) x[k] -= A[k][j] * x[j]; x[k] /= A[k][k]; }
  return x;
}

export class Arm {
  /** mech: the balance; hand: one of mech.hands. */
  constructor(mech, hand) {
    this.mech = mech;
    this.root = Math.max(0, mech.model.links.findIndex((l) => l.link.id === hand.rootId));                  // the trunk, or what sits on a waist
    this.joints = hand.chain.filter((i) => !hand.own || hand.own.includes(mech.model.links[i].link.id)).map((i) => {
      const { at, axis, link } = mech.model.links[i], f = mech.facts.joints[link.id] ?? {};
      return { id: link.id, i, at, axis, lo: f.lo ?? -3, hi: f.hi ?? 3, rate: 0.8 * (f.rate || 10), Nm: f.Nm || 10, home: mech.q0[i - 1] };
    });
    this.end = hand.at;
    this.oil = this.joints.some((j) => mech.rams?.[j.i]);                     // tonnes on oil: see toward() and go()
    this.long = hand.reach;
    this.reset();
  }

  /** Starts from how the arm is held now. */
  reset() {
    const { q, w } = this.mech.model;
    this.q = this.joints.map((j) => clamp(q[j.i - 1], j.lo, j.hi));
    this.w = this.joints.map((j) => clamp(w[j.i - 1] || 0, -j.rate, j.rate));
    this.aim = [...this.q];
    this.pace = this.q.map(() => 0);
    this.round = null;
    this.near = false;
    this.tried = 0;
    this.swing = null;
    this.at = this.pose(this.q).at;
    return this.at;
  }

  /** Something is in the way of the hand: the plan stays with the arm as it is held and moves. */
  meets(dt, soon = 0.01) {
    const { q, w } = this.mech.model, k = min(1, dt / soon);
    this.joints.forEach((j, n) => { this.q[n] += k * (clamp(q[j.i - 1], j.lo, j.hi) - this.q[n]); this.w[n] += k * (clamp(w[j.i - 1] || 0, -j.rate, j.rate) - this.w[n]); });
    this.at = this.pose(this.q).at;
  }

  /** The end point and, for every joint, how the end moves when it turns. */
  pose(q) {
    let R = REST, d = [0, 0, 0];
    const seen = this.joints.map((j, k) => {
      const o = add(matVec(R, j.at), d), axis = matVec(R, j.axis);
      R = matMul(R, about(j.axis, q[k]));
      d = sub(o, matVec(R, j.at));
      return { o, axis };
    });
    const at = add(matVec(R, this.end), d);
    return { at, moves: seen.map(({ o, axis }) => cross(axis, sub(at, o))) };
  }

  /** The angles that bring the end nearest to a point, beginning with q0. */
  angles(goal, q0) {
    const { joints } = this, q = [...q0];
    let best = null;
    for (let k = 0; k < 6; k++) {
      const { at, moves } = this.pose(q), e = sub(goal, at), miss = length(e);
      if (!best || miss < best.miss - 1e-6) best = { miss, q: [...q] }; else if (k > 1) break;
      if (miss < 2e-4) break;
      // joints that are at a stop and would be driven further into it take no part
      const free = joints.map((j, n) => { const way = dot(moves[n], e); return !((q[n] <= j.lo + 1e-4 && way < 0) || (q[n] >= j.hi - 1e-4 && way > 0)); });
      const m = [4e-4, 0, 0, 4e-4, 0, 4e-4];
      moves.forEach((v, n) => { if (free[n]) { m[0] += v[0] * v[0]; m[1] += v[0] * v[1]; m[2] += v[0] * v[2]; m[3] += v[1] * v[1]; m[4] += v[1] * v[2]; m[5] += v[2] * v[2]; } });
      const y = solve3(m, e), step = moves.map((v, n) => (free[n] ? dot(v, y) + 0.004 * (joints[n].home - q[n]) : 0)), cut = min(1, 0.5 / (max(...step.map(abs)) || 1));
      joints.forEach((j, n) => { q[n] = clamp(q[n] + cut * step[n], j.lo, j.hi); });
    }
    return length(sub(goal, this.pose(q).at)) < best.miss ? q : best.q;
  }

  /**
   * The same from anywhere: a straight arm that hangs down finds no way of its own to a place before the chest, as no small turn of
   * any joint brings it nearer. So it is tried from the middle of its way as well.
   */
  reachFor(goal, near = this.q) {
    const { joints } = this, miss = (q) => length(sub(goal, this.pose(q).at)), first = this.angles(goal, this.angles(goal, near));
    if (miss(first) < 0.03 * this.long) return first;
    const middle = joints.map((j) => 0.5 * (max(j.lo, -2.4) + min(j.hi, 2.4))), bent = joints.map((j, n) => (n === joints.length - 1 ? middle[n] : near[n]));
    return [middle, bent].map((q) => { for (let k = 0; k < 4; k++) q = this.angles(goal, q); return q; }).reduce((a, q) => (miss(q) < miss(a) - 0.03 * this.long ? q : a), first);
  }

  /** rad/s²: what the motor of joint n gives the arm as it is held now. share: how much of its torque. */
  pull(n, share) {
    const { M, nv } = this.mech.model, at = 5 + this.joints[n].i;
    return clamp((share * this.joints[n].Nm) / max(M?.[at * nv + at] || 0.05, 1e-3), 15, 250);
  }

  /**
   * kg m²: what every joint of the arm has to turn when it is held like this, rotors and all: rows as many as joints. The trunk is taken as something that stays.
   * Whatever hangs on the same joint (fingers, knuckles, a blade) is one lump: { m, com, I } in the drawing, I about its own middle.
   */
  inertia(q) {
    const { model } = this.mech, { joints } = this, N = joints.length;
    if (this.lumps?.model !== model) {
      const own = joints.map((j) => j.i), lumps = joints.map(() => ({ m: 0, com: [0, 0, 0], I: new Array(9).fill(0) })), all = model.links.flatMap((l, i) => { const on = own.findLastIndex((k) => model.paths[i].includes(k)); return on < 0 ? [] : [{ to: lumps[on], m: l.body.mass, com: l.body.comLocal, I: l.body.inertia }]; });
      for (const { to, m, com } of all) { to.m += m; to.com = to.com.map((x, a) => x + m * com[a]); }
      for (const l of lumps) l.com = l.com.map((x) => x / (l.m || 1));
      for (const { to, m, com, I } of all) { const d = sub(com, to.com), dd = dot(d, d); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) to.I[3 * a + b] += I[3 * a + b] + m * ((a === b ? dd : 0) - d[a] * d[b]); }
      this.lumps = Object.assign(lumps, { model, rotor: own.map((i) => model.rotors?.[i - 1] ?? 0) });
    }
    let R = REST, d = [0, 0, 0];
    const M = joints.map((_, a) => joints.map((_, b) => (a === b ? this.lumps.rotor[a] : 0))), at = [], ax = [];
    for (let on = 0; on < N; on++) {
      const j = joints[on], o = add(matVec(R, j.at), d), { m, com, I } = this.lumps[on];
      at.push(o); ax.push(matVec(R, j.axis)); R = matMul(R, about(j.axis, q[on])); d = sub(o, matVec(R, j.at));
      if (!m) continue;
      const c = add(matVec(R, com), d), moves = [], turns = [];
      for (let k = 0; k <= on; k++) { const x = ax[k]; moves.push(cross(x, sub(c, at[k]))); turns.push([R[0] * x[0] + R[3] * x[1] + R[6] * x[2], R[1] * x[0] + R[4] * x[1] + R[7] * x[2], R[2] * x[0] + R[5] * x[1] + R[8] * x[2]]); }
      for (let b = 0; b <= on; b++) { const t = matVec(I, turns[b]); for (let a = 0; a <= b; a++) { const x = m * dot(moves[a], moves[b]) + dot(turns[a], t); M[a][b] += x; if (a !== b) M[b][a] += x; } }
    }
    return M;
  }

  /** kg that stand behind the end when it meets something in the direction n, the arm held like this and its motors giving way: a fist on a bent arm has little more than itself behind it, a straight one the whole arm. */
  behind(q, n) {
    const M = this.inertia(q), c = this.pose(q).moves.map((m) => dot(m, n)), x = solveN(M, c);
    return 1 / (max(0, x.reduce((s, v, k) => s + v * c[k], 0)) + 2 / (this.mech.model.mass || 20));
  }

  /** rad/s² at which all joints together can speed up along e, the largest of which is 1: what each motor gives against what this arm weighs for it, M: inertia() of how it is held. The faster it turns already, the less. */
  bearsAt(M, e, share, w = null) {
    let a = Infinity;
    this.joints.forEach((j, n) => { const t = abs(M[n].reduce((s, m, k) => s + m * e[k], 0)); const left = w && w[n] * e[n] > 0 ? clamp(1.4 * (1 - abs(w[n]) / (1.25 * j.rate || 1)), 0.1, 1) : 1; if (t > 1e-6) a = min(a, (left * share * j.Nm) / t); });
    return clamp(a, 15, 400);
  }

  /** The next point on the straight way from where the end is to where it shall be: joint by joint the fist would swing over the head. */
  ahead(goal) {
    const way = sub(goal, this.at), far = length(way), most = 0.3 * this.long;
    return far > most ? add(this.at, mul(way, most / far)) : goal;
  }

  /** The angles to go for next: along the straight line, or, where the arm can not follow that, joint by joint until it can. */
  way(goal, was) {
    const { round, long } = this, next = this.ahead(goal), far = length(sub(goal, this.at)), step = length(sub(next, this.at));
    if (round) {
      if (length(sub(goal, round.goal)) < 0.3 * long && length(sub(round.at, this.at)) > 0.1 * long && round.ticks++ < 180) return round.q;
      this.round = null;
      return this.angles(next, round.q);
    }
    const q = this.angles(next, was), at = this.pose(q).at, left = length(sub(next, at));
    this.tried--;
    if (this.tried <= 0 && (far > 0.45 * long ? left > 0.7 * step : left > 0.04 * long)) {
      const other = this.reachFor(goal), end = this.pose(other).at, now = far > 0.45 * long ? far - 0.1 * long : length(sub(goal, at)) - 0.03 * long;
      this.tried = 15;                                                                      // ticks until it is worth asking again
      if (length(sub(goal, end)) < now) { this.round = { goal, at: end, q: other, ticks: 0 }; return other; }
    }
    return q;
  }

  /** goal: in the frame of what the arm sits on, m. hard 0 … 1: how much of the motors it may use. Returns the point the end is to be at after dt; q and w are the joints. */
  toward(goal, dt, hard = 0.4) {
    if (this.swing) return this.swings(goal, dt);
    // A place that is told in the room moves in the trunk's frame whenever the trunk trembles. An arm on oil that ran after that shook the trunk itself, and went on for ever
    const was = this.aim, quick = min(1, dt / (this.oil ? 0.12 : 0.015));
    const aim = this.aim = this.way(goal, was);
    // How fast the goal itself moves goes straight into the joints. Not while the arm is still on its way: then the aim moves because the arm does
    const near = !this.round && length(sub(goal, this.at)) <= 0.3 * this.long, moves = near && this.near;
    this.near = near;
    this.joints.forEach((j, n) => { this.pace[n] += quick * ((moves ? clamp((aim[n] - was[n]) / dt, -j.rate, j.rate) : 0) - this.pace[n]); });
    this.go(aim, this.pace, 0.25 + 0.45 * hard, dt, hard >= 1 ? this.flies && !this.oil ? FLIES : THROUGH : 0);
    this.at = this.pose(this.q).at;
    return this.at;
  }

  /**
   * A blow that is thrown goes joint by joint and not along a line: a fist is fast across the arm, hardly along it (controls/fists.js finds from where).
   * swing: { from, hit: null } winds up: goes to these angles and waits. { from, hit } is thrown from there through the angles of the hit, which follow the mark, and on.
   */
  swings(goal, dt) {
    const { joints, swing: s } = this, still = joints.map(() => 0);
    if (!s.hit) { this.aim = [...s.from]; this.go(s.from, still, 0.6, dt); return (this.at = this.pose(this.q).at); }
    if (goal) s.hit = this.angles(goal, s.hit);
    this.aim = this.beyond(s.from, s.hit);
    this.go(this.aim, still, 1, dt, this.oil ? THROUGH : FLIES);
    return (this.at = this.pose(this.q).at);
  }
  /** Angles past the hit, in the same turn: nothing brakes before it is there. */
  beyond(from, hit) { const d = hit.map((x, n) => x - from[n]), far = max(...d.map(abs), 0.2); return hit.map((x, n) => clamp(x + (0.6 * d[n]) / far, this.joints[n].lo, this.joints[n].hi)); }

  /** What comes of a blow that is thrown from these angles through those. there(at): is it at what it is meant for, and then square to its skin. { seconds, square: m/s, at } or null. */
  thrown(from, hit, there) {
    const keep = { q: this.q, w: this.w, aim: this.aim, pace: this.pace, at: this.at, round: this.round, tried: this.tried, swing: this.swing, dreams: false }, dt = 1 / 120;
    Object.assign(this, { dreams: true, q: [...from], w: from.map(() => 0), swing: { from, hit: [...hit] }, round: null });
    let t = 0, last = this.pose(from).at, got = null;
    while (t < 0.45 && !got) {
      const at = this.swings(null, dt), v = mul(sub(at, last), 1 / dt), n = there(at);
      t += dt; last = at;
      if (n) got = { seconds: t, square: -dot(v, n), speed: length(v), at, q: [...this.q] };
    }
    Object.assign(this, keep);
    return got;
  }

  /**
   * One step of all joints together: as fast as the slowest of them allows, so that they arrive at the same moment and can still stop
   * there. Each for itself would open the elbow long before the shoulder is up, and the fist would go over the head.
   */
  go(aim, pace, share, dt, through = 0) {
    // A hand that is thrown has everything its motors give
    const thrown = through === FLIES; if (thrown) share = 1;                                      // (what it is reckoned with is what a motor still gives while it turns: GIVES)
    const { joints, q, w } = this, e = aim.map((x, n) => x - q[n]), far = max(...e.map(abs), 1e-5);
    let top = Infinity, pull = Infinity, much = 1;
    joints.forEach((j, n) => { const part = abs(e[n]) / far; if (part < 0.02) return; top = min(top, j.rate / part); pull = min(pull, this.pull(n, share) / part); });
    // balance: no harder than the body under it bears, neither thrown nor stopped
    const { mech } = this, on = joints.map((j) => j.i), bears = (way) => mech.bears?.(on, way, share) ?? Infinity;
    const most0 = bears(e.map((x) => x / far)), feet = most0 < Infinity;
    // balance: what is thrown is stopped again, by the other one or at the end of the arm, before a body that stands has begun to fall. So it is not how hard that counts for the feet but
    // how much: the swing they bear is what they hold for as long as a pendulum of this height takes, and no faster is the hand
    const falls = Math.sqrt((mech.h0 ?? 0.5) / 9.81);
    // what is thrown is thrown with everything, so it is reckoned with what the arm weighs as it is held, not with what each joint would have to turn if the others stood still
    const M = thrown && !this.oil ? this.inertia(q) : null;
    if (M) pull = this.bearsAt(M, e.map((x) => x / far), GIVES);
    else if (!thrown) pull = min(pull, most0);
    // through: rad it may be too fast to stop at the goal. A blow goes through, a hand that is put somewhere stops there
    // On oil a blow opens the valves all the way; whatever is only put somewhere keeps a fifth of its speed back, for the valve to steer with
    const all = through && this.oil ? 1.25 : 1;
    const speed = min(all * top, thrown ? falls * most0 : Infinity, sqrt(1.6 * pull * (far + through)), (through ? 120 : this.oil ? 12 : 50) * far), want = joints.map((j, n) => clamp(pace[n] + (speed * e[n]) / far, -all * j.rate, all * j.rate));
    // a stop is met slowly: whoever runs into it at full speed pulls the whole body along, and there are only feet to hold it
    if (feet && !thrown) joints.forEach((j, n) => { const left = max(0, (want[n] > 0 ? j.hi - q[n] : q[n] - j.lo) - 0.01), most = sqrt(1.6 * this.pull(n, share) * left) + 0.2; want[n] = clamp(want[n], -most, most); });
    if (M) { const d = want.map((x, n) => x - w[n]), most = max(...d.map(abs), 1e-6); much = min(1, (this.bearsAt(M, d.map((x) => x / most), GIVES, w) * dt) / most); } else joints.forEach((j, n) => { much = min(much, (this.pull(n, share) * dt) / max(abs(want[n] - w[n]), 1e-6)); });
    if (!thrown) much = min(much, bears(want.map((x, n) => x - w[n])) * dt);
    this.a = joints.map((j, n) => (much * (want[n] - w[n])) / dt);
    if (!this.dreams) mech.spends?.(on, this.a);
    joints.forEach((j, n) => {
      w[n] += much * (want[n] - w[n]);
      const to = q[n] + w[n] * dt;
      q[n] = clamp(to, j.lo, j.hi);
      if (q[n] !== to) w[n] = 0;
    });
  }

  /** s from one place to another, and the fastest the end is on the way, m/s. Trunk frame. A blow has everything the motors give and goes through; without it the hand stops there. */
  blow(from, to, hard = 1) {
    return this.tries(() => { this.q = this.reachFor(from, this.joints.map((j) => j.home)); this.w = this.q.map(() => 0); }, to, hard);
  }

  /** The same from how the arm is held and moves now. */
  takes(to, hard = 1) { return this.tries(() => { this.q = [...this.q]; this.w = [...this.w]; }, to, hard); }

  tries(set, to, hard) {
    const keep = { q: this.q, w: this.w, aim: this.aim, pace: this.pace, at: this.at, round: this.round, tried: this.tried, dreams: false }, dt = 1 / 120, still = this.q.map(() => 0);
    this.dreams = true;
    set();
    const end = this.pose(this.reachFor(to)).at;
    this.round = null;
    this.tried = 0;
    let t = 0, top = 0, last = this.at = this.pose(this.q).at;
    this.aim = this.q;
    while (t < 2) {
      this.go(this.aim = this.way(to, this.aim), still, 0.25 + 0.45 * hard, dt, hard >= 1 ? 0.35 : 0);
      const at = this.at = this.pose(this.q).at;
      const v = length(sub(at, last)) / dt;
      t += dt;
      top = max(top, v);
      last = at;
      if (length(sub(end, at)) < 0.015 || (t > 0.06 && v < 0.05 * this.long)) break;                // there, or as far as it gets
    }
    Object.assign(this, keep);
    return { seconds: t + 0.05, speed: top };                            // the arm is that much behind its order
  }
}
