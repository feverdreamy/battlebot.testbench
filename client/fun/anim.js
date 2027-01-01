// What moves on a look: servos, springs, loose pupils, things that turn. All of it is for the eye. Nothing here touches the
// simulation.
//
//   new Mover(joint, node)     joint: as maker.js wrote it down, in the robot's frame · node: a Group that stands at joint.at
//     .word(value)             a program or an event said something: a word the joint knows, or a number 0..1
//     .update(dt, feel)        feel: { pull: Vector3 what gravity and the last knocks feel like (m/s², robot's frame), speed: 0..1, time, power: 0..1 }
//
// kinds   servo   { range: [a, b] degrees, rest: 0..1, quick, blink: s, words: { open: 1, … } }  goes to a place and stays
//         flap    { range, rate, words: { flap, still, … } }                                beats while it is told to, or for `long` seconds after a knock
//         spring  { stiff, damp, gain, most: degrees }                                      stands along `axis`, sways and nods
//         hang    { damp }                                                                  a pendulum about `axis`: bells, medals, jaws
//         spin    { speed: turns a second, of: 'weapon' }                                   turns while there is current
//         googly  { room: mm }                                                              a disc that slides about in the plane across `axis`
//         tick    { range, rate, words }                                                    from side to side, evenly: beacons, tails
//         bob     { travel: mm, rate, phase, swell, always, lazy }                          to and fro along `axis`: cones, plungers, blobs of wax
//         needle  { range, rest, of: 'speed' | 'volts' | a drive }                          a pointer that swings past the place it goes to
//         jaw     { range, rest, words: { open: 1, closed: 0 } }                            a servo that can also 'talk' and 'snap'
import { Quaternion, Vector3 } from 'three';

const { PI, abs, cos, exp, max, min, sign, sin } = Math, RAD = PI / 180;
const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
const q = new Quaternion(), r = new Quaternion();

export class Mover {
  constructor(joint, node) {
    this.joint = joint;
    this.node = node;
    this.axis = new Vector3(...joint.axis).normalize();
    this.up = new Vector3(...(joint.up ?? [0, 0, 1]));
    this.up.addScaledVector(this.axis, -this.up.dot(this.axis));
    if (this.up.lengthSq() < 1e-4) this.up.set(abs(this.axis.x) < 0.8 ? 1 : 0, abs(this.axis.x) < 0.8 ? 0 : 1, 0).cross(this.axis);
    this.up.normalize();
    this.side = new Vector3().crossVectors(this.up, this.axis); this.home = node.position.clone();
    this.a = 0;
    this.b = 0;
    this.va = 0;
    this.vb = 0;
    this.t = joint.phase ?? 0;
    this.goal = joint.rest ?? 0;
    this.pos = this.goal;
    this.busy = 0;
    this.on = !!joint.on;
    this.place();
  }

  word(value) {
    const { words = {}, kind, long = 1.2 } = this.joint, given = typeof value === 'number' ? clamp(value) : words[value];
    if (kind === 'needle') return this.point(value);
    if (kind === 'jaw') { this.mode = value === 'talk' || value === 'snap' ? value : null; if (this.mode) return true; }
    if (given === undefined) return false;
    if (kind === 'flap' || kind === 'tick') {
      if (given === true || given === 1) {
        this.on = true;
        this.busy = 0;
      } else if (given === false || given === 0) this.on = false;
      else this.busy = given === 'once' ? long : 0;
    } else if (kind === 'servo' || kind === 'jaw') this.goal = given;
    else this.on = !!given;
    return true;
  }
  /** Something knocked the robot: beats its wings, blinks */
  knock(strength) {
    if (this.joint.startle) this.busy = max(this.busy, this.joint.startle * clamp(strength, 0.4, 1.5));
    if (this.joint.kind === 'spring') {
      this.va += (Math.random() - 0.5) * strength * 14;
      this.vb += (Math.random() - 0.5) * strength * 14;
    }
  }

  update(dt, feel) { this[this.joint.kind]?.(dt, feel); this.place(); }

  servo(dt, { power }) {
    // `blink`: every so many seconds it shuts for a moment, never quite evenly; and it shuts when something hits the robot
    const { quick = 7, blink = 0, words = {} } = this.joint, shut = words.closed ?? this.goal, turn = blink ? Math.floor(this.t / blink) : 0,
      since = blink ? this.t % blink - blink * (0.45 + 0.4 * sin(turn * 12.9)) : -1;
    this.t += dt;
    this.busy = max(0, this.busy - dt);
    const step = quick * dt * max(0.15, power), want = (this.busy > 0 || (since > 0 && since < 0.12) ? shut : this.goal) - this.pos;
    this.pos += abs(want) < step ? want : sign(want) * step;
  }
  flap(dt, { power }) {
    this.busy = max(0, this.busy - dt);
    const going = (this.on || this.busy > 0) && power > 0.05;
    this.t += going ? dt * (this.joint.rate ?? 3) * power : 0;
    const goal = going ? 0.5 - 0.5 * cos(this.t * 2 * PI) : this.goal;
    this.pos += (goal - this.pos) * (1 - exp(-dt * 22));
  }
  tick(dt, feel) { this.flap(dt, feel); }
  spin(dt, { power, speed }) {
    const j = this.joint, want = (j.of ? (speed(j.of) ?? 0) : 1) * (this.on || j.always || j.of ? power : 0);
    this.va += (want - this.va) * (1 - exp(-dt * (j.lazy ?? 4)));
    this.pos = (this.pos + this.va * (j.speed ?? 1) * dt) % 1;
  }

  bob(dt, { power }) {
    const j = this.joint, going = this.on || j.always || this.busy > 0;
    this.busy = max(0, this.busy - dt);
    this.much = (this.much ?? 0) + ((going ? power : 0) - (this.much ?? 0)) * (1 - exp(-dt * (j.lazy ?? 6)));
    this.t += dt * (j.rate ?? 1);
    this.pos = this.much * (0.5 - 0.5 * cos(this.t * 2 * PI));
  }

  point(value) {
    const known = value === 'speed' || value === 'volts';
    if (typeof value !== 'number' && !known && value !== 'off' && value !== 'calm') return false;
    this.told = typeof value === 'number' ? clamp(value) : value === 'off' ? 0 : null;
    this.of = known ? value : value === 'calm' ? null : this.of;
    return true;
  }
  needle(dt, { power, speed }) {
    const of = this.of ?? this.joint.of, want = this.told
      ?? (of === 'volts' ? power : of ? clamp(speed(of) ?? 0) : (this.joint.rest ?? 0.5) * power), n = max(1, Math.ceil(dt / 0.01));
    for (let k = 0, h = dt / n; k < n; k++) {
      this.va += ((want - this.pos) * 130 - this.va * 9) * h;
      this.pos = clamp(this.pos + this.va * h, -0.04, 1.04);
    }
  }

  jaw(dt, { power }) {
    this.t += dt;
    this.busy = max(0, this.busy - dt);
    const snap = this.mode === 'snap' || this.busy > 0,
      want = snap ? Number((this.t * 2.6) % 1 < 0.5) : this.mode === 'talk'
        ? 0.75 * abs(sin(this.t * 8.7) * sin(this.t * 5.1 + 1)) : this.goal;
    this.pos += clamp(want - this.pos, -1, 1) * min(1, dt * (snap && want < 0.5 ? 34 : 14)) * max(0.1, power);
  }

  // Two pendulums at once: how far it leans to its side and to its front
  spring(dt, { pull }) {
    const { stiff = 260, damp = 5, gain = 1, most = 40 } = this.joint, n = max(1, Math.ceil(dt / 0.006)), h = dt / n,
      ga = pull.dot(this.side), gb = pull.dot(this.up);
    for (let k = 0; k < n; k++) {
      this.va += (ga * gain * 9 - stiff * this.a - damp * this.va) * h;
      this.vb += (gb * gain * 9 - stiff * this.b - damp * this.vb) * h;
      this.a += this.va * h;
      this.b += this.vb * h;
      const l = Math.hypot(this.a, this.b), top = most * RAD;
      if (l > top) { this.a *= top / l; this.b *= top / l; this.va *= -0.3; this.vb *= -0.3; }
    }
  }
  hang(dt, { pull }) {
    // it hangs along -up when it was drawn hanging: the angle is measured from there
    const { damp = 1.6, long = 40, range } = this.joint, n = max(1, Math.ceil(dt / 0.006)), h = dt / n, k = 1000 / long;
    if (this.free === undefined) this.free = 0;
    for (let i = 0; i < n; i++) {
      const down = -pull.dot(this.up), out = pull.dot(this.side), a = this.free;
      this.va += (k * (out * cos(a) - down * sin(a)) - damp * this.va) * h;
      this.va = clamp(this.va, -40, 40);
      this.free += this.va * h;
      if (range) {
        const [lo, hi] = range.map((x) => x * RAD);
        if (this.free < lo || this.free > hi) { this.free = clamp(this.free, lo, hi); this.va *= -0.35; }
      }
    }
  }
  googly(dt, { pull }) {
    const { room = 4, slip = 0.35 } = this.joint, n = max(1, Math.ceil(dt / 0.004)), h = dt / n, ax = pull.dot(this.side) * 1000,
      ay = pull.dot(this.up) * 1000;
    for (let k = 0; k < n; k++) {
      // a card disc on card: it sticks until the pull is strong enough, and it bumps against its rim
      const l = Math.hypot(ax, ay), moving = Math.hypot(this.va, this.vb) > 3;
      if (!moving && l < 9810 * slip * 0.6) { this.va = this.vb = 0; break; }
      const drag = 9810 * slip * 0.5, s = Math.hypot(this.va, this.vb) || 1;
      this.va += (ax - (drag * this.va) / s) * h;
      this.vb += (ay - (drag * this.vb) / s) * h;
      this.a += this.va * h;
      this.b += this.vb * h;
      const d = Math.hypot(this.a, this.b);
      if (d > room) {
        const nx = this.a / d, ny = this.b / d, into = this.va * nx + this.vb * ny;
        this.a = nx * room;
        this.b = ny * room;
        if (into > 0) { this.va -= 1.45 * into * nx; this.vb -= 1.45 * into * ny; }
      }
    }
  }

  place() {
    const { kind, range = [0, 0] } = this.joint, { node } = this;
    if (kind === 'googly') {
      node.position.copy(this.home).addScaledVector(this.side, this.a / 1000).addScaledVector(this.up, this.b / 1000);
      return;
    }
    if (kind === 'spring') {
      node.quaternion.copy(q.setFromAxisAngle(this.up, this.a)).multiply(r.setFromAxisAngle(this.side, -this.b));
      return;
    }
    if (kind === 'bob') {
      const { travel = 1, swell = 0 } = this.joint;
      node.position.copy(this.home).addScaledVector(this.axis, (this.pos * travel) / 1000);
      if (swell) node.scale.setScalar(1 + swell * (0.5 - abs(this.pos - 0.5)));
      return;
    }
    if (kind === 'hang') { node.quaternion.setFromAxisAngle(this.axis, this.free ?? 0); return; }
    node.quaternion.setFromAxisAngle(
      this.axis, kind === 'spin' ? this.pos * 2 * PI : (range[0] + (range[1] - range[0]) * this.pos) * RAD
    );
  }
  calm() {
    this.a = this.b = this.va = this.vb = 0;
    this.busy = 0;
    this.free = 0;
    this.pos = this.goal = this.joint.rest ?? 0;
    this.on = !!this.joint.on;
    if (this.joint.kind === 'googly') this.b = -(this.joint.room ?? 4) * 0.75;
    this.place();
  }
}
