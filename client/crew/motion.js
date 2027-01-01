// How things that hands hold get about, and how a piece of choreography is played.
import { Group, Quaternion, Vector3 } from 'three';
import { CALM } from './sizes.js';

export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const vec = (p, out = V()) => (p == null ? null : p.isVector3 ? out.copy(p) : Array.isArray(p) ? out.set(p[0], p[1], p[2] ?? 0) : out.set(p.x, p.y, p.z ?? 0));
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
export const near = (rate, dt) => 1 - Math.exp(-rate * dt);
export const between = (a, b) => a + Math.random() * (b - a);
export const any = (list) => list[Math.floor(Math.random() * list.length)];
export const ease = (u) => u * u * u * (u * (u * 6 - 15) + 10);

const STILL = new Quaternion(), q = new Quaternion();

// Something in somebody's hands: a tool, a part, a crate. It slides from where it is to where it is wanted along an arc, keeping the
// speed it has when the goal changes. heft: seconds that something heavy takes longer to get going and to stop. A goal is { p, q } or a function that fills in (p, q) every frame
const FASTEST = 3.0, LARGE = 1.7;        // m/s of a thing in somebody's hands, and of one as big as a tray
// How much quicker than usual the clock of whoever moves now is going (worker.js sets it before every step). In a hurry everything is
// done in less time, but nothing goes more than a third faster through the picture than otherwise: the eye could not follow
export const haste = { k: 1, over: () => Math.max(1, haste.k / 1.3) };
const ASTRAY = 0.05, aside = new Vector3();

export class Thing {
  constructor(parent, name, object = null) {
    Object.assign(this, { name, u: 1, time: 1, goal: null, heft: 0 });
    this.group = new Group();
    this.group.name = `held ${name}`;
    if (object) this.group.add(object);
    this.object = object;
    parent.add(this.group);
    this.p = V(); this.q = new Quaternion(); this.v = V();
    this.gp = V(); this.gq = new Quaternion();
    this.off = V(); this.offV = V(); this.offQ = new Quaternion(); this.arc = V();
  }

  get there() { return this.u >= 1; }

  put(p, turn = null) {
    this.p.copy(p);
    if (turn) this.q.copy(turn);
    this.goal = { p: this.p.clone(), q: this.q.clone() };
    this.u = 1; this.v.set(0, 0, 0);
    this.veer = this.raise = 0; this.veered?.set(0, 0, 0);
    this.show();
    return this;
  }

  want(p, turn) {
    const { goal } = this;
    if (typeof goal === 'function') goal(p, turn);
    else { p.copy(goal.p); turn.copy(goal.q ?? this.q); }
  }

  // time: seconds, or left out for one that suits the distance. lift: how high the arc goes (m)
  to(goal, { time = null, lift = null, straight = false } = {}) {
    this.goal = typeof goal === 'function' ? goal : { p: goal.p.clone(), q: (goal.q ?? this.q).clone() };
    this.gq.copy(this.q);
    this.want(this.gp, this.gq);
    this.off.copy(this.p).sub(this.gp);
    if (this.veered) this.off.sub(this.veered);                 // what it gives way by is added again in every step
    this.offV.copy(this.v).clampLength(0, 3);
    this.offQ.copy(this.q).multiply(q.copy(this.gq).invert());
    if (this.offQ.w < 0) this.offQ.set(-this.offQ.x, -this.offQ.y, -this.offQ.z, -this.offQ.w);
    const far = this.off.length(), turn = 2 * Math.acos(clamp(this.offQ.w, -1, 1));
    this.time = Math.max(time ?? clamp(0.2 + far * 0.72 + turn * 0.09 + this.heft * 2, 0.18, 1.8), far * CALM);
    this.arc.set(0, 0, straight ? 0 : lift ?? Math.min(this.size ? 0.12 : 0.08, far * (this.size ? 0.24 : 0.2)));      // a part goes over what lies there
    this.calm();
    this.u = 0;
    return this;
  }

  // It goes on the way it was going, but only towards where it shall go. What is left of any other movement takes it no further
  // than ASTRAY off its way: a tool that has just been pulled out of the box does not fly up over a head
  calm() {
    const far = this.off.length(), way = far > 1e-4 ? Math.max(0, -this.offV.dot(this.off) / far) : 0;
    aside.copy(this.off).multiplyScalar(far > 1e-4 ? -way / far : 0);
    this.offV.sub(aside).clampLength(0, ASTRAY / (0.165 * this.time)).add(aside);
  }

  step(dt) {
    if (!this.goal) return;
    const x = this.p.x, y = this.p.y, z = this.p.z;
    this.gq.copy(this.q);
    this.want(this.gp, this.gq);
    if (!Number.isFinite(this.gp.x + this.gp.y + this.gp.z + this.gq.w)) return;
    if (this.u < 1) {
      // however far it is, nothing shoots across the picture: then its way takes longer
      const from = this.u, was = aside.set(x, y, z);
      if (this.veered) was.sub(this.veered);                                   // by how much it gives way to a face is not part of its own way
      const most = this.size ? lerp(FASTEST, LARGE, smooth(0.12, 0.34, this.size.length())) : FASTEST;
      let part = 1;
      do { this.wayAt(Math.min(1, from + part * dt / this.time)); part *= 0.6; } while (part > 0.08 && this.p.distanceTo(was) > (most * dt) / haste.over());
    } else { this.p.copy(this.gp); this.q.copy(this.gq); }
    this.guard?.(this, dt);                       // it may have to give way to a face
    if (dt > 0) this.v.set(this.p.x - x, this.p.y - y, this.p.z - z).divideScalar(dt);
    this.show();
  }

  // where it is when that part of its way is done
  wayAt(u) {
    const w = 1 - u, carried = this.time * (u - 6 * u ** 3 + 8 * u ** 4 - 3 * u ** 5);
    this.u = u;
    this.p.copy(this.gp).addScaledVector(this.off, 1 - ease(u)).addScaledVector(this.offV, carried).addScaledVector(this.arc, 16 * u * u * w * w);
    this.q.slerpQuaternions(STILL, this.offQ, 1 - ease(Math.min(1, u * 1.15))).multiply(this.gq);
  }

  show() { this.group.position.copy(this.p); this.group.quaternion.copy(this.q); }
  // half of how high it is, the way it is turned (size: along its own axes)
  halfHigh() { const { x, y, z, w } = this.q, { size } = this; return size ? Math.abs(x * z - w * y) * size.x + Math.abs(y * z + w * x) * size.y + Math.abs(0.5 - x * x - y * y) * size.z : 0; }
  // a point or a direction of the thing, in the hall
  point(at, out = V()) { return vec(at, out).applyQuaternion(this.q).add(this.p); }
  way(d, out = V()) { return vec(d, out).applyQuaternion(this.q); }
  remove() { this.group.removeFromParent(); this.gone = true; }
}

// Plays a generator. What it can yield:
//   a number       wait that many seconds
//   nothing        the next frame (what comes back is how long the last one took)
//   a function     wait until it says true, but never longer than a few seconds: nothing in the workshop can hang
//   [a, b, …]      play these at the same time, go on when all are done
//   { R, L }       what the hands do in this frame (see hands.js), like nothing otherwise
const PATIENCE = 4;

export class Play {
  constructor(script, set = () => {}) { Object.assign(this, { script, set, wait: 0, until: null, waited: 0, side: null, done: false, first: true }); }

  step(dt) {
    if (this.done) return true;
    let left = dt;
    for (let guard = 0; guard < 60; guard++) {
      if (this.side) {
        let busy = false;
        for (const one of this.side) if (!one.step(left)) busy = true;
        if (busy) return false;
        this.side = null;
      } else if (this.until) {
        this.waited += left;
        if (!this.until() && this.waited < (this.until.patience ?? PATIENCE)) return false;
        this.until = null;
      } else if (this.wait > 0) {
        this.wait -= left;
        if (this.wait > 0) return false;
        left = -this.wait; this.wait = 0;
      } else if (this.frame) { this.frame = false; }
      const { value, done } = this.script.next(left);
      if (done) { this.done = true; return true; }
      if (typeof value === 'number') this.wait = value;
      else if (typeof value === 'function') { this.until = value; this.waited = 0; left = 0; }
      else if (Array.isArray(value)) { this.side = value.map((one) => new Play(one, this.set)); left = 0; }
      else { if (value) this.set(value); return false; }
    }
    return false;
  }

  // ends it where it is. The finally blocks of the script put things in order
  stop() {
    if (this.done) return;
    this.done = true;
    for (const one of this.side ?? []) one.stop();
    try { this.script.return(); } catch (error) { console.warn('crew: while stopping:', error); }
  }
}
