// What stands on the ground: a tyre on its rim (Wheel), how it lies against a plane (press), the push that comes of it (Row), and
// what carries the axle (heldBy).
// tread.js decides who stands where and what becomes of it; tracks.js has a Wheel of its own for the band under a roller.

import {
  GROUND, GRAVITY, add, sub, mul, addScaled, dot, cross, length, clamp, normalize, reject, perpendicular,
} from './world.js';
import { squash, gripAt, slipCurve, ATM } from '../core/tyre.js';

const LOSS = 0.01;                       // s, how sluggishly rubber winds up: a tenth of critical for a car that rocks on its brakes
const ALONG = 0.5;                       // it winds up half as far along the wheel as across it
const WOUND = 0.11, SKIDS = 1.5;         // slip up to which standing rubber stretches before it lets go; m/s from where a skid is a skid
export const FLAT = 0.35;                // bar, below it the walls carry nothing worth the name
const TIRED = { air: 0.013, solid: 0.025, foam: 0.03 };         // rolling resistance, share of load times radius
const FLAT_DRAG = 0.09;
const RIM_GRIP = 0.35;                   // steel on concrete
const G3 = Math.sqrt(0.6), THREE = [[-G3, 5 / 18], [0, 8 / 18], [G3, 5 / 18]];        // Gauss: three strips stand for the whole width

let made = 0;

/** A tyre on its rim, whatever becomes of the axle it is on. */
export class Wheel {
  constructor(item, link, machine, t) {
    Object.assign(this, { item, link, machine, t, spin: null, shapes: null, count: 0, key: ++made });
    this.p = ATM + 1e5 * t.bar;
    this.hole = 0;                       // m2
    this.off = false;
    this.walked = 0;
    this.greasy = 1;
    this.touches = new Map();
    this.load = this.side = this.squash = this.carried = this.pressed = 0;
    this.still = machine.robot.mass * GRAVITY / Math.max(3, machine.links.filter((l) => l.def.wheel).length);
    this.c = 2 * Math.sqrt(squash(t, 1e-4).k * this.still / GRAVITY);
  }

  get bar() { return Math.max(0, (this.p - ATM) / 1e5); }
  get kind() { return this.off ? 'rim' : this.t.kind; }
  get r() { return this.off ? this.t.rim + 0.017 : this.t.r; }
  get w() { return this.off ? 0.9 * this.t.w : this.t.w; }
  get stop() { return this.off ? 0 : this.t.stop; }
  get soft() { return this.off ? 0.02 : this.t.soft; }

  law(x) { return this.off ? { N: this.t.rimK * x, k: this.t.rimK } : squash(this.t, x, this.bar); }

  /** N s/m. A tyre without air has no spring left worth damping, but its walls knead. */
  get damping() { return this.off ? 0.1 * this.c : this.c * this.t.damp * (this.t.kind === 'air' && this.bar < FLAT ? 3 : 1); }

  grip(N) {
    const worn = this.spin?.worn ?? 1;
    if (this.off) return RIM_GRIP;
    const flat = this.t.kind === 'air' ? clamp(this.bar / FLAT, 0, 1) : 1;
    return gripAt(this.t, N) * worn * (0.5 + 0.5 * flat);
  }

  /** N m that rolling costs at the load it had. */
  drag() {
    const { kind } = this.t;
    const share = this.off ? 0.02 : kind === 'air' ? (this.bar < FLAT ? FLAT_DRAG : TIRED.air * Math.sqrt(2.2 / Math.max(this.bar, 0.4))) : TIRED[kind];
    return share * this.carried * this.r;
  }
}

/** The engine still finds what the wheel meets, but no longer pushes it. `ghost` tells form.js to leave it at that. */
export function ghost(wheel, spin) {
  const owners = wheel.machine.box?.owners;
  wheel.shapes = spin.colliders;
  wheel.count = spin.colliders.length;
  for (const c of spin.colliders) {
    if (!c.isValid()) continue;
    c.setSolverGroups(0);
    const owner = owners?.get(c.handle);
    if (owner) owner.ghost = true;
  }
}

/**
 * How a wheel lies against a plane: three strips across its width where it is lowest, and when it lies on its side three more
 * places round the wall that is down. x: m it is squashed at the deepest, N and k: force and slope of all, p: where they act.
 */
export function press(wheel, c, axis, n, off) {
  const { r, w } = wheel, tilt = dot(n, axis), flat = Math.sqrt(Math.max(0, 1 - tilt * tilt));
  const down = flat > 0.02 ? mul(addScaled(mul(n, -1), axis, tilt), 1 / flat) : perpendicular(axis), high = dot(n, c) - off;
  let x = -Infinity, low = null, N = 0, k = 0, p = [0, 0, 0];
  const feel = (out, share) => {
    const deep = -(high + dot(n, out));
    if (deep > x) { x = deep; low = out; }
    if (deep <= 0) return;
    const law = wheel.law(deep);
    N += share * law.N;
    k += share * law.k;
    p = addScaled(p, out, share * law.N);
  };
  for (const [z, share] of THREE) feel(addScaled(mul(down, r), axis, z * w / 2), share);
  if (Math.abs(tilt) > 0.5) {
    const lie = mul(axis, -Math.sign(tilt) * w / 2), across = cross(axis, down);
    for (const [a, b] of [[0, 1], [0, -1], [-1, 0]]) feel(add(lie, add(mul(down, 0.9 * r * a), mul(across, 0.9 * r * b))), 0.3);
  }
  if (x <= -0.05) return null;
  const at = add(c, N > 0 ? mul(p, 1 / N) : low);
  if (!(N > 0)) { k = wheel.law(1e-4).k; N = k * Math.min(x, 0); }
  return { x, N, k, p: addScaled(at, n, off - dot(n, at)) };                  // on the ground itself
}

// --- a hub on a hinge or a slide --------------------------------------------------------------------------------------

/**
 * The wheel as a row has to see it. When its axle sits in a hub that hangs on the machine by a joint, a push on the tyre moves
 * that hub only the one way the joint leaves free, and all the rest goes into what carries it. A row that knows the hub alone
 * takes it for something light that floats: the brake would then turn the hub and not hold the machine.
 */
export function heldBy(spin) {
  const base = carrier(spin.body);
  return base === spin.body ? spin : new Held(spin, base);
}

function carrier(body, deep = 0) {
  const { machine } = body, link = machine && body !== machine.frame && deep < 4
    ? machine.links.find((l) => l.body === body && l.joint && !l.loose && l.parentBody && (l.type === 'hinge' || l.type === 'slide')) : null;
  return link ? new Strut(link, carrier(link.parentBody, deep + 1)) : body;
}

const NONE = [0, 0, 0];
const speedIn = (motion, p) => add(motion.v, cross(motion.w, sub(p, motion.at)));

/** What a push j at p and a twist c do to a body or a strut: { at, v, w }, how fast it is there and how fast it turns after it. */
function answer(body, j, p, c) {
  if (body.motion) return body.motion(j, p, c);
  return { at: body.com, v: mul(j, 1 / body.mass), w: body.invI(add(cross(sub(p, body.com), j), c)) };
}

/** A hub and what carries it, taken for one body with one way to move of its own. */
class Strut {
  constructor(link, base) {
    const hub = link.body, axis = link.parentBody.dirToWorld(link.axis);
    Object.assign(this, { hub, base, axis, machine: hub.machine, slides: link.type === 'slide', pivot: hub.toWorld(link.at) });
    this.arm = sub(hub.com, this.pivot);
    this.heft = this.slides ? hub.mass : dot(axis, hub.spun(axis)) + hub.mass * length(reject(this.arm, axis)) ** 2;
  }

  get own() { const { hub, base, axis } = this; return dot(axis, this.slides ? sub(hub.vel, base.velocityAt(hub.com)) : sub(hub.ang, base.ang)); }
  get ang() { return this.slides ? this.base.ang : addScaled(this.base.ang, this.axis, this.own); }

  velocityAt(p) {
    return addScaled(this.base.velocityAt(p), this.slides ? this.axis : cross(this.axis, sub(p, this.pivot)), this.own);
  }

  // What the hub takes for itself (v of its middle, w), and what is left for the base: a push at its middle and a twist.
  split(j, p, c) {
    const { hub, axis, arm, heft } = this, x = dot(axis, this.slides ? j : add(cross(sub(p, this.pivot), j), c)) / heft;
    const w = this.slides ? NONE : mul(axis, x), v = this.slides ? mul(axis, x) : cross(w, arm);
    const turn = add(cross(sub(p, hub.com), j), c);
    return { v, w, j: addScaled(j, v, -hub.mass), c: this.slides ? turn : sub(turn, hub.spun(w)) };
  }

  push(j, p, c) {
    const { hub, base } = this, part = this.split(j, p, c);
    hub.vel = add(hub.vel, part.v);
    hub.ang = add(hub.ang, part.w);
    hub.dirty = true;
    if (base.push) base.push(part.j, hub.com, part.c);
    else { base.impulse(part.j, hub.com); base.twist(part.c); }
  }

  motion(j, p, c) {
    const { hub, axis, arm } = this, part = this.split(j, p, c), base = answer(this.base, part.j, hub.com, part.c), there = speedIn(base, hub.com);
    if (this.slides) return { at: hub.com, v: addScaled(there, axis, dot(axis, sub(part.v, there))), w: base.w };
    const turn = mul(axis, dot(axis, sub(part.w, base.w)));
    return { at: hub.com, v: add(there, cross(turn, arm)), w: add(base.w, turn) };
  }

  impulse(j, p) { this.push(j, p, NONE); }
  twist(c) { this.push(NONE, this.hub.com, c); }
  give(j, p) { return speedIn(this.motion(j, p, NONE), p); }
  invI(c) { return this.motion(NONE, this.hub.com, c).w; }
}

/** Spin of machine.js, on a strut. */
class Held {
  constructor(spin, body) { this.seat = spin; this.body = body; }

  get link() { return this.seat.link; }
  get inertia() { return this.seat.inertia; }
  get centre() { return this.seat.centre; }
  get worldAxis() { return this.seat.worldAxis; }
  get w() { return this.seat.w; }
  set w(x) { this.seat.w = x; }
  get rate() { return this.seat.w - dot(this.body.ang, this.seat.worldAxis); }

  velocityAt(p) { return addScaled(this.body.velocityAt(p), cross(this.worldAxis, sub(p, this.centre)), this.rate); }

  impulse(j, p) {
    const axis = this.worldAxis, along = dot(cross(sub(p, this.centre), j), axis);
    this.w += along / this.inertia;
    this.body.push(j, p, mul(axis, -along));
  }

  give(j, p) {
    const axis = this.worldAxis, out = sub(p, this.centre), along = dot(cross(out, j), axis), motion = this.body.motion(j, p, mul(axis, -along));
    return addScaled(speedIn(motion, p), cross(axis, out), along / this.inertia - dot(motion.w, axis));
  }
}

// --- the row ------------------------------------------------------------------------------------------------------------

export function brakeOnly(hold) {
  const { spin, cap, K } = hold;
  twist(hold, clamp(-spin.rate / K, -cap, cap));
}

/** N m s about the axle, between the wheel and what carries it. */
function twist(hold, b) {
  const { spin } = hold;
  hold.b += b;
  spin.w += b / spin.inertia;
  spin.body.twist(mul(spin.worldAxis, -b));
}

/**
 * One place where a wheel stands on something. Up and down a spring with a damper, along the ground rubber that winds up over
 * `soft` metres of slip and slides at the load times its grip. The brake is solved in the same breath: held fast, the wheel
 * and the machine are one piece, and only when that asks for more than the brake has does the wheel turn.
 */
export class Row {
  constructor({ wheel, spin, hold, n, spot, key, b, touch, dt, face, owner, slick }) {
    Object.assign(this, { kind: 'tyre', key, a: spin.seat ?? spin, by: spin, b, n, p: spot.p, x: spot.x, wheel, spin: spin.seat ?? spin, hold, touch, face, owner, dt });
    this.F = dt * spot.N;                                                      // N s at the squash of now
    this.D = dt * (dt * spot.k + (spot.x > 0 ? wheel.damping : 0));            // N s for every m/s closer
    this.j0 = this.j1 = this.j2 = this.load = 0;
    this.mu1 = this.mu2 = wheel.grip(Math.max(spot.N, 0)) * slick;
    this.soft = [ALONG * wheel.soft, wheel.soft];
    this.arm = sub(spot.p, spin.centre);
    this.stiff = wheel.off ? 9 : wheel.t.stiff;
  }

  // Contacts asks how it slips when all rows agree, and again later. The first answer is the one that counts here.
  set after(v) { this.solved ??= this.slip(); this.later = v; }
  get after() { return this.later; }

  prepare() {
    const { by: a, b, n, p, hold, touch, dt } = this;
    const axis = a.worldAxis, hub = reject(sub(a.body.velocityAt(a.centre), b.velocityAt(p)), n);
    this.t1 = normalize(reject(cross(axis, sub(p, a.centre)), n), perpendicular(n));
    this.t2 = cross(n, this.t1);
    const rolls = Math.abs(a.rate) * Math.abs(dot(n, sub(a.centre, p)));       // fresh rubber comes in only as it rolls, not when the machine rocks
    this.V = Math.max(length(hub), rolls);
    this.most = clamp(this.V / SKIDS, WOUND, 1);
    this.fade = this.soft.map((l) => 1 + dt * rolls / l);
    this.steps = this.soft.map((l, k) => dt / l / this.fade[k]);                   // slip for every m/s
    this.worth = this.soft.map((l, k) => this.steps[k] + LOSS / l / (1 + this.V));     // and what it is worth, with the loss
    this.s1 = dot(touch.slip, this.t1) / this.fade[0];
    this.s2 = dot(touch.slip, this.t2) / this.fade[1];
    // What the engine will do to it in this step: what it did in the last one, or else weight.
    const ahead = touch.ahead ?? (b === GROUND ? [0, 0, -GRAVITY * dt] : [0, 0, 0]);
    this.gn = dot(ahead, n);
    this.g1 = dot(ahead, this.t1);
    this.g2 = dot(ahead, this.t2);
    const turned = { body: a.body };
    const push = (d, free) => add(free ? a.give(d, p) : turned.body.give(d, p), b.give(d, p));
    this.kn = Math.max(dot(n, push(n, true)), 1e-12);
    const both = (free) => { const x = push(this.t1, free), y = push(this.t2, free); return [dot(this.t1, x), dot(this.t1, y), dot(this.t2, y)]; };
    this.free = both(true);
    this.held = hold.cap > 0 ? both(false) : null;
  }

  give(d1, d2) {
    const j = add(mul(this.t1, d1), mul(this.t2, d2));
    this.by.impulse(j, this.p);
    this.b.impulse(mul(j, -1), this.p);
  }

  slip() { return sub(this.by.velocityAt(this.p), this.b.velocityAt(this.p)); }

  /** One round. Returns how much changed, as a share of what there is. */
  turn() {
    const { n, p, D, kn } = this;
    const closing = -dot(this.slip(), n) - this.gn;
    const next = Math.max(0, (this.F + D * closing + D * kn * this.j0) / (1 + D * kn)), d = next - this.j0;
    if (d) {
      this.by.impulse(mul(n, d), p);
      this.b.impulse(mul(n, -d), p);
      this.j0 = this.load = next;
    }
    const moved = Math.abs(d) / (next + 1e-3);
    return Math.max(moved, this.slide());
  }

  slide() {
    const { hold } = this, was1 = this.j1, was2 = this.j2, before = hold.b;
    if (hold.cap > 0) {
      const { spin, K, cap } = hold;
      twist(hold, -spin.rate / K);
      this.drag(this.held);
      twist(hold, -spin.rate / K);
      if (Math.abs(hold.b) > cap) {                                            // it is dragged round
        twist(hold, Math.sign(hold.b) * cap - hold.b);
        this.drag(this.free);
      }
    } else this.drag(this.free);
    const change = Math.abs(this.j1 - was1) + Math.abs(this.j2 - was2);
    return Math.max(change / (this.mu1 * this.j0 + 1e-6), hold.cap > 0 ? 0.2 * Math.abs(hold.b - before) / hold.cap : 0);
  }

  /** The push along the ground that belongs to the slip it leaves behind, with K how the wheel gives way. */
  drag(k) {
    const { s1, s2, mu1: mu, j0, stiff, steps, worth } = this, k11 = k[0], k12 = k[1], k22 = k[2], a1 = steps[0], a2 = steps[1], c1 = worth[0], c2 = worth[1], v = this.slip();
    const v1 = dot(v, this.t1) + this.g1 - k11 * this.j1 - k12 * this.j2, v2 = dot(v, this.t2) + this.g2 - k12 * this.j1 - k22 * this.j2;
    let x1 = this.j1, x2 = this.j2;
    if (!(j0 > 0) || !(mu > 0)) x1 = x2 = 0;
    else {
      const e1 = s1 + c1 * v1, e2 = s2 + c2 * v2;
      for (let i = 0; i < 4; i++) {
        const w1 = v1 + k11 * x1 + k12 * x2, w2 = v2 + k12 * x1 + k22 * x2, s = Math.hypot(s1 + a1 * w1, s2 + a2 * w2);
        const g = j0 * mu * (s > 1e-6 ? slipCurve(Math.min(s, this.most), stiff) / s : 1.6 * stiff);
        const m11 = 1 + g * c1 * k11, m12 = g * c1 * k12, m21 = g * c2 * k12, m22 = 1 + g * c2 * k22, det = m11 * m22 - m12 * m21;
        const y1 = g * (e2 * m12 - e1 * m22) / det, y2 = g * (e1 * m21 - e2 * m11) / det;
        const done = Math.abs(y1 - x1) + Math.abs(y2 - x2) < 1e-3 * mu * j0;
        x1 = y1;
        x2 = y2;
        if (done) break;
      }
      const size = Math.hypot(x1, x2), most = mu * j0;
      if (size > most) { x1 *= most / size; x2 *= most / size; }
    }
    const d1 = x1 - this.j1, d2 = x2 - this.j2;
    this.j1 = x1;
    this.j2 = x2;
    if (d1 || d2) this.give(d1, d2);
  }

  /** Winds the rubber on by what really slipped (world, m/s) and lets it go by what rolled on. */
  wind(v) {
    const { touch, dt, soft, fade, most } = this;
    let s1 = this.s1 + dt * dot(v, this.t1) / soft[0] / fade[0], s2 = this.s2 + dt * dot(v, this.t2) / soft[1] / fade[1];
    const s = Math.hypot(s1, s2);
    if (s > most) { s1 *= most / s; s2 *= most / s; }
    touch.slip = add(mul(this.t1, s1), mul(this.t2, s2));
  }

  /** N s on the wheel in this step (world). */
  pushed() { return add(mul(this.n, this.j0), add(mul(this.t1, this.j1), mul(this.t2, this.j2))); }
}
