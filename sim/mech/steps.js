// Where and when the next foot of two legs comes down, thought through before it is lifted and again 240 times a second while it is in the air.
//
//   The weight of a body on one foot runs away from the point it presses on, e^(w t) times as far as it was: after a third of a second four times. So a small error is
//   put right by pressing nearer to an edge of the sole, a larger one by the place where the next foot comes down, and one that no foot of this body gets to (its stops, the
//   other leg in the way, the time a leg needs) only by a step that comes sooner, or by two. Which of it helps is not a rule but reckoned: every foot, some times
//   for its step, and what is left of the error after that for the step behind it. The way that ends with the weight over a foot is gone.
//
// Nothing of one design is in here: soles, stops, reach and the strength of a leg are the body's own (index.js). It orders nothing: it says { k, T, to }.

import { clamp } from '../world.js';
import { foldsOf, hull2, nearest, sidesOf, widthOf, longOf } from './index.js';

const { min, max, abs, hypot, exp, sinh, cos, sin } = Math;
const DEEP = 3;                                     // steps it looks ahead when one does not do
const QUICK = 0.5;                                  // of its beat: a step quicker than that gets the foot nowhere
const WALL = 2.5;                                   // s it goes on believing that something stands where a foot was stopped
const LAND = 0.05;                                  // s both feet are down between two steps

export class Steps {
  constructor(mech) { this.mech = mech; this.model = null; this.walls = []; }

  /** The foot is told to be at `goal` by now and stands at `at` instead, hardly moving: something is in its way there, and nobody has told the balance. It remembers that for a while. */
  meets(goal, at, vel, dt) {
    const d = [goal[0] - at[0], goal[1] - at[1]], l = hypot(...d), n = [d[0] / (l || 1), d[1] / (l || 1)];
    this.stuck = l > 0.09 * this.mech.reach && n[0] * vel[0] + n[1] * vel[1] < 0.15 ? (this.stuck ?? 0) + dt : 0;
    if (this.stuck < 0.012) return false;
    return this.finds(n, at, -0.01);
  }
  /** Something is in the way of a foot at `at` in the direction n: from now on none goes further than `less` before it. */
  finds(n, at, less) {
    const old = this.walls.find((q) => q.n[0] * n[0] + q.n[1] * n[1] > 0.8), was = { n, d: n[0] * at[0] + n[1] * at[1] - less, t: this.mech.time };
    if (!old) this.walls.push(was); else if (was.d < old.d || was.t - old.t > 0.4) Object.assign(old, was); else old.t = was.t;
    return !old;
  }
  near() { return (this.walls = this.walls.filter((q) => this.mech.time - q.t < WALL)); }
  /** m from the middle of a foot to its foremost point that way (world). */
  tip(n) { const yaw = this.mech.home.yaw, c = cos(yaw), s = sin(yaw), x = c * n[0] + s * n[1], y = c * n[1] - s * n[0]; return max(...this.legs.map((l) => max(...l.sole.map((q) => (x * q[0] + y * q[1]) / 0.9)))); }

  /** What of the body does not change while it is whole. */
  body() {
    const { mech } = this, { model, groups, reach } = mech;
    if (this.model === model) return;
    this.model = model;
    this.legs = groups.map(([l]) => {
      const sole = hull2(l.corners.map((c) => [c[0] - l.home[0], c[1] - l.home[1]])), Nm = max(...l.chain.map((i) => { const s = mech.motors[i - 1]; return s ? (s.kt * s.maxA) / (1 + (s.node.phi ?? 0.09)) : 0; })), kg = l.chain.reduce((s, i) => s + model.links[i].body.mass, 0);
      return { name: l.name, range: this.rangeOf(l), spot: l.spot, side: Math.sign(l.spot[1]) || 1, sides: sidesOf(model, l), wide: widthOf(l), long: longOf(l), sole: sole.map((p) => [0.9 * p[0], 0.9 * p[1]]), most: 0.62 * reach, push: clamp((1.6 * Nm) / (kg * reach), 12, 50) };
    });
    const [a, b] = this.legs;
    this.clear = 0.5 * (a.wide + b.wide) + 0.012; this.long = max(a.long, b.long);
    this.half = min(...this.legs.map((l) => 0.5 * l.wide));
    const xs = this.legs.flatMap((l) => l.sole.map((q) => q[0] / 0.9)); this.mid = 0.5 * (min(...xs) + max(...xs));               // m the middle of a sole lies before the place under its hip
  }

  /** m a foot can stand behind and before its place under the body with its sole flat, for a weight at a height of z over the soles: hip, knee and ankle have stops. */
  rangeOf(l) {
    const { mech } = this, { model, h0, drop, shift, reach } = mech, fold = foldsOf(model, l), all = [-0.62 * reach, 0.62 * reach];
    if (!fold) return () => all;
    const o = fold.hip[0] - fold.ankle[0] - shift[0], high = fold.hip[2] - fold.ankle[2] - h0 - drop, { rows, step } = fold;
    return (z) => { let k = clamp(Math.round((high + z) / step), 0, rows.length - 1); while (k > 0 && !rows[k]) k--; const r = rows[k]; return r ? [min(o - r[1], -0.03 * reach), max(o - r[0], 0.03 * reach)] : all; };
  }

  /** The state as it is now, in the heading of the walk. */
  read() {
    this.body();
    const { mech, legs } = this, { model: { com }, feet, home: { yaw }, capture } = mech, c = cos(yaw), s = sin(yaw), into = (p) => [c * p[0] + s * p[1], c * p[1] - s * p[0]];
    this.into = into; this.back = (p) => [c * p[0] - s * p[1], s * p[0] + c * p[1]];
    this.w = mech.w; this.T0 = mech.beat(); this.air = mech.inAir();
    this.x = into(capture); this.c = into(com);
    this.p = legs.map((l) => into(feet.get(l.name).at)); this.v = legs.map((l) => into(feet.get(l.name).vel));
    this.load = into(mech.load ?? [0, 0]); this.over = mech.over;
    // where a foot stands there is nothing in the way: the next one may come as far as a little before it
    const stand = this.p.filter((_, k) => !feet.get(legs[k].name).swing);
    this.stops = this.near().map((q) => { const n = into(q.n); return { n, d: max(q.d, ...stand.map((p) => n[0] * p[0] + n[1] * p[1] - 0.13 * mech.reach)) }; });
    // and where the other one is seen to stand no foot goes either, its tip counted; one that stands there already stays
    if (mech.wall) { const n = into(mech.wall.n), tip = max(...legs.map((l) => max(...l.sole.map((q) => (n[0] * q[0] + n[1] * q[1]) / 0.9)))); this.stops.push({ n, d: max(mech.wall.d - tip, ...stand.map((p) => n[0] * p[0] + n[1] * p[1])) }); }
    this.can = legs.map((l) => l.range(min(mech.model.com[2] - mech.ground(), mech.h0)));
    this.free = this.plans([0, 0], 0);                                              // the walk it would like to go on with, and one that only comes to a stop
    this.gone = hypot(...mech.v) > 0.01 || abs(mech.turn) > 0.02 ? this.plans(mech.v, mech.turn) : [...this.free];
  }

  /** For the step of each foot: way: from the other foot to its place, b: where the weight should be then, seen from it. */
  plans(v, turn) {
    const { mech, legs, T0, over } = this;
    return legs.map((l, k) => { const o = legs[1 - k], b = mech.lead(k + 1, T0, v, turn); return { way: [l.spot[0] - o.spot[0] + v[0] * T0, l.spot[1] - o.spot[1] + v[1] * T0], b: [b[0] + over[0], b[1] + over[1]] }; });
  }

  /** Where this foot really gets to in t s when it is sent to `to`, with the weight at c then and the other foot at o. */
  cut(k, to, c, o, from, vel, t) {
    const l = this.legs[k];
    let x = to[0] - c[0] - l.spot[0], y = to[1] - c[1] - l.spot[1];
    const far = hypot(x, y);
    if (far > l.most) { x *= l.most / far; y *= l.most / far; }
    x = clamp(x, this.can[k][0], this.can[k][1]); y = l.side * clamp(l.side * y, -l.sides[0], l.sides[1]);
    x += c[0] + l.spot[0]; y += c[1] + l.spot[1];
    if (abs(x - o[0]) < this.long && l.side * (y - o[1]) < this.clear) y = o[1] + l.side * this.clear;
    // where a foot has met something no foot goes any further
    for (const { n, d } of this.stops) { const over = n[0] * x + n[1] * y - d; if (over > 0) { x -= over * n[0]; y -= over * n[1]; } }
    const px = from[0] + 0.5 * vel[0] * t, py = from[1] + 0.5 * vel[1] * t, d = hypot(x - px, y - py), can = (l.push * t * t) / 5.8;
    return d > can ? [px + ((x - px) * can) / d, py + ((y - py) * can) / d] : [x, y];
  }

  /**
   * One step: foot k is down in t s. s: { x: where the weight runs to, c: where it is, p: both feet, v: of the feet, hull: what it stands on, load }.
   * Returns what it costs, in m that are missing: { J, to, T: its beat, miss }.
   */
  step(s, k, t, deep, plans) {
    const { w, legs, over } = this, o = 1 - k, ps = s.p[o], ux = ps[0] + over[0], uy = ps[1] + over[1], { way, b } = plans[k], g = exp(w * t), nx = ps[0] + way[0], ny = ps[1] + way[1], ex = nx + b[0], ey = ny + b[1];
    // as walk() presses on the way: towards the place from which it runs to where the plan wants it
    const rx = ux + (ex - ux) / g, ry = uy + (ey - uy) / g, goal = [ux + 1.7 * (s.x[0] - rx) + (s.load?.[0] ?? 0), uy + 1.7 * (s.x[1] - ry) + (s.load?.[1] ?? 0)];
    const at = nearest(s.hull ?? legs[o].sole.map((q) => [q[0] + ps[0], q[1] + ps[1]]), goal), px = at[0] - (s.load?.[0] ?? 0), py = at[1] - (s.load?.[1] ?? 0), sh = sinh(w * t);
    const x = [px + (s.x[0] - px) * g, py + (s.x[1] - py) * g], c = [px + (s.x[0] - px) * sh + (s.c[0] - px) / g, py + (s.x[1] - py) * sh + (s.c[1] - py) / g];
    const to = this.cut(k, [x[0] - b[0], x[1] - b[1]], c, ps, s.p[k], s.v?.[k] ?? NONE, t), miss = hypot(x[0] - b[0] - to[0], x[1] - b[1] - to[1]), tol = 0.6 * this.half;
    // a little beside its place costs little; half a leg further than that is a leap, and a leap is not over when the foot is down
    const off = hypot(to[0] - nx, to[1] - ny);
    let J = 0.012 + 0.12 * off + (1.2 / this.mech.reach) * off * off + (plans === this.gone ? 0.06 * abs(this.T0 * this.air - t) : 0.08 * t) + 0.3 * min(miss, tol);
    if (miss > tol) {
      if (deep <= 1) J += 3 * (miss - tol);
      else {
        const p = [ps, ps]; p[k] = to; p[o] = ps;
        J += min(3 * (miss - tol), this.best({ x, c, p }, deep - 1, this.free, LAND).J);
      }
    }
    return { J, to, miss, off, x };
  }

  /** Both feet are down: the foot and the time that cost least. late: s until it is off the floor. */
  best(s, deep, plans, late = 0, turn = null) {
    const { T0, air } = this; let out = null;
    for (const k of [0, 1]) for (const q of [1, 0.75, QUICK]) {
      const r = this.step(s, k, late + q * T0 * air, deep, plans);
      if (turn !== null && k !== turn) r.J += 0.05 * this.mech.reach;                  // the same foot twice only where that is clearly better
      if (!out || r.J < out.J) out = { ...r, k, T: q * T0 };
    }
    return out;
  }

  get here() { return { x: this.x, c: this.c, p: this.p, v: this.v, load: this.load }; }

  /** Both feet are down. Which one goes now, and how quickly; or not yet, because what is wrong can still be put right by pressing with both. { k, T, wait, hurry } */
  next(turn, hull) {
    const { w } = this, s = this.here, tol = 0.6 * this.half, late = 0.04;
    // the step the walk has in mind, or the same one sooner; only when no such step does it is a matter of not falling
    let now = null, well = false;
    for (const q of [1, 0.85, 0.7]) { const r = { ...this.step(s, turn, late + q * this.T0 * this.air, 1, this.gone), k: turn, T: q * this.T0 }; if (r.miss < tol && r.off < 0.3 * this.mech.reach && (!well || r.J < now.J - 0.006 * this.mech.reach)) { now = r; well = true; } }
    if (!well) now = this.best(s, DEEP, this.free, late, turn);
    // a little later: until then it presses with both, as near to the place that turns it back as they get
    const flat = hull.map(this.into), t = 0.05, g = exp(w * t), p = [0, 1].map((k) => this.p[1 - k]), aim = p[turn], b = (well ? this.gone : this.free)[1 - turn].b, goal = [this.x[0] + 2.2 * (this.x[0] - aim[0] - b[0]), this.x[1] + 2.2 * (this.x[1] - aim[1] - b[1])], at = nearest(flat, goal);
    const x = [0, 1].map((a) => at[a] + (this.x[a] - at[a]) * g), c = [0, 1].map((a) => at[a] + (this.x[a] - at[a]) * sinh(w * t) + (this.c[a] - at[a]) / g);
    const later = { ...s, x, c }, then = well ? this.step(later, turn, late + now.T * this.air, 1, this.gone) : this.best(later, DEEP, this.free, late, turn);
    return { k: now.k, T: now.T, J: now.J, wait: then.J < now.J - 0.004 * this.mech.reach, hurry: !well };
  }

  /** Foot k is in the air, `left` s at the soonest and `most` s at the latest: where it comes down and when. */
  fly(k, soon, most, now, hull) {
    const s = this.here, tol = 0.6 * this.half; { const h = hull.map(this.into), m = [0, 1].map((a) => h.reduce((q, p) => q + p[a], 0) / h.length); s.hull = h.map((p) => [m[0] + 0.85 * (p[0] - m[0]), m[1] + 0.85 * (p[1] - m[1])]); }                    // its very edge holds nobody
    const all = [most, soon + 0.66 * (most - soon), soon + 0.33 * (most - soon), soon].filter((t, i, a) => i === 0 || t < a[i - 1] - 0.004);
    let out = null;
    // the step of the walk while it is one: no leap, and sooner where that puts the foot clearly nearer to its place
    for (const t of now > most - 0.02 ? [now, ...all.slice(1)] : [now, ...all]) { const r = this.step(s, k, t, 1, this.gone); if (r.miss < tol && r.off < 0.3 * this.mech.reach && (!out || r.J < out.J - 0.01 * this.mech.reach)) out = { ...r, t, hurry: false }; }
    if (out) return this.said(out);
    for (const t of [now, ...all]) { const q = this.step(s, k, t, DEEP, this.free); q.J += t === now ? 0 : 0.004 * this.mech.reach; if (!out || q.J < out.J) out = { ...q, t, hurry: true }; }
    return this.said(out);
  }
  said(r) { return { ...r, to: this.back(r.to) }; }
}

const NONE = [0, 0];
