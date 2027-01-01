// A body in the hall: somebody who floats, leans into where they go, squashes and stretches, looks, blinks and talks.
// The shape and the shaders are port/body.js; this file gives it somewhere to be and something to feel. Metres, Z up.
import { Group, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import { plan, createBody, CORE } from './port/body.js';
import { normalise } from './looks.js';
import { UNIT } from './sizes.js';
import { threadAt } from '../threads.js';

export const RADIUS = CORE * UNIT;             // half of that: how far to keep clear of the middle of a body
const PLAIN = 1.5;                             // the skins for weak computers have triangles this much bigger
const TAU = Math.PI * 2;

// how each manner moves: speed, how high and how often it bobs, how springy it is, how much it looks about
const WAYS = {
  easy: { v: 1, bob: 0.014, hz: 1.15, spring: 1, look: 1 }, bouncy: { v: 1.1, bob: 0.024, hz: 2.3, spring: 1.7, look: 1.2, hop: 1 },
  dreamy: { v: 0.75, bob: 0.026, hz: 0.62, spring: 0.7, look: 0.6 }, lively: { v: 1.3, bob: 0.013, hz: 1.9, spring: 1.25, look: 1.9 },
  grand: { v: 0.8, bob: 0.010, hz: 0.8, spring: 0.55, look: 0.55 },
};

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const near = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrap = (a) => a - TAU * Math.round(a / TAU);
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// ---- making skins, on a thread of their own. The same shape is only made once

let thread = null, asked = 0;
const waiting = new Map(), skins = new Map();

function tailor() {
  if (thread) return thread;
  thread = new Worker(threadAt('crew/port/tailor.js'), { type: 'module' });
  thread.onmessage = ({ data }) => {
    const job = waiting.get(data.n);
    waiting.delete(data.n);
    if (data.error) job?.no(new Error(data.error));
    else job?.ok(data.r);
  };
  thread.onerror = (e) => {
    for (const job of waiting.values()) job.no(new Error(e.message || 'the thread that makes bodies stopped'));
    waiting.clear();
    thread = null;
  };
  return thread;
}

// what the tailor needs to know for a look, and a name for the shape: { key, message, made }
export function order(look, plain = false) {
  const clean = normalise(look).look, made = plan(clean), { gloves, manner, picked, ...shape } = clean;
  void [gloves, manner, picked];
  const h = made.h * (plain ? PLAIN : 1), apart = made.joints.flatMap((j, i) => (j.kind === 'visor' ? [i] : []));
  return { key: `${plain ? 'plain' : 'fine'} ${JSON.stringify(shape)}`, message: { nodes: made.nodes, h, apart }, made };
}

// a skin that was made beforehand (tools/bodies.mjs), or the promise of it
export function bringSkin(key, skin) { skins.set(key, Promise.resolve(skin)); }

function skinFor({ key, message }) {
  if (!skins.has(key)) {
    skins.set(key, new Promise((ok, no) => { waiting.set(++asked, { ok, no }); tailor().postMessage({ n: asked, ...message }); }));
    skins.get(key).catch(() => skins.delete(key));
  }
  return skins.get(key);
}

const _a = V(), _b = V(), _c = V(), _m = new Matrix4(), _t = new Matrix3(), _q = new Quaternion(), _lean = new Quaternion();

export class Figure {
  constructor(stage, parent, { look, at = [0, 0, 1], plain = false } = {}) {
    Object.assign(this, { stage, plain, body: null, look: null, way: WAYS.easy, seed: Math.random() * 50, time: 0 });
    this.group = new Group();
    this.group.name = 'figure';
    parent.add(this.group);
    this.pos = V(...at);
    this.goal = this.pos.clone();
    this.vel = V();
    this.eyesOn = V(at[0], at[1] - 1, at[2]);      // what it looks at
    this.turnTo = null;                              // what it turns to, if that is something else
    this.brisk = 1;
    Object.assign(this, { yaw: -Math.PI / 2, yawV: 0, pitch: 0, sq: 0, sqv: 0, form: 0, grow: 1, tilt: 0 });
    Object.assign(this, { talk: 0, mouth: 0, glad: 0, wide: 0, sad: 0, shut: 0, sleep: false, visor: 0, visorTo: 0, blink: 2, blinkT: 0, brows: 0, doze: 0, mind: 0 });
    this.gaze = [0, 0];
    this.glance = { x: 0, y: 0, t: 1 };
    this.acc = V(); this.lean = V(); this.lag = V(); this.lagV = V(); this.spin = V();
    this.rot = new Matrix3();
    this.forward = V(0, -1, 0); this.right = V(-1, 0, 0); this.up = V(0, 0, 1);
    this.ready = look ? this.wear(look) : Promise.resolve();
  }

  // Puts it into a look. The one before stays until the new one is made
  async wear(look) {
    const clean = normalise(look).look, turn = this.turn = (this.turn ?? 0) + 1;
    this.look = clean;
    this.way = WAYS[clean.manner] ?? WAYS.easy;
    if (!this.stage.renderer) return;                // nobody is going to look: a mind without a skin, for tests
    const wanted = order(look, this.plain), { made } = wanted, skin = await skinFor(wanted);
    if (turn !== this.turn || this.gone) return;
    const body = createBody(this.stage, made, skin);
    body.move(0, this.state());
    await body.ready;
    if (turn !== this.turn || this.gone) return body.dispose();
    this.body?.dispose();
    this.body = body;
    this.group.add(body.group, body.shade);
    this.masked = clean.wear.some((w) => w.kind === 'weldmask');
    if (!this.form) this.pop();
  }

  get radius() { return RADIUS * (this.look?.size ?? 1); }
  get head() { return _c.copy(this.pos).addScaledVector(this.up, (this.body?.plan.top ?? CORE) * UNIT * (this.look?.size ?? 1)); }

  pop() { this.arriving = true; this.sqv += 1.6; this.glad = 1; }
  bump(k = 1) { this.sqv += k; }
  // jumps there without the way in between
  put(at, face = null) {
    this.pos.copy(at); this.goal.copy(at); this.vel.set(0, 0, 0); this.acc.set(0, 0, 0);
    if (face) { this.eyesOn.copy(face); this.yaw = Math.atan2(face.y - at.y, face.x - at.x); this.yawV = 0; }
  }

  update(dt) {
    this.time += dt;
    this.travel(dt);
    this.turnRound(dt);
    this.springs(dt);
    this.feel(dt);
    this.look_(dt);
    this.body?.move(dt, this.state());
  }

  // gentle: gloves without a body get going and stop more slowly, or a tray shoots away with them
  travel(dt) {
    const { way, time, vel, acc } = this, bob = this.sleep ? 0.006 * Math.sin(time + this.seed) : way.hop
      ? way.bob * (Math.abs(Math.sin(time * way.hz * 1.35 + this.seed)) * 1.5 - 0.5) : way.bob * Math.sin(time * way.hz * 1.2 + this.seed);
    const pull = 3.4 * Math.sqrt(this.brisk), { gentle } = this, top = (gentle ? 1.25 : 1.7) * this.brisk * way.v;
    _a.copy(this.goal).sub(this.pos);
    _a.z += bob;
    _a.multiplyScalar(pull).clampLength(0, top);
    _b.copy(vel);
    const steps = Math.max(1, Math.ceil(dt / 0.017)), grip = 4.6 + 3.2 * this.brisk;
    for (let i = 0; i < steps; i++) vel.addScaledVector(_c.copy(_a).sub(vel).multiplyScalar(grip).clampLength(0, (gentle ? 6 : 11) * this.brisk), dt / steps);
    this.pos.addScaledVector(vel, dt);
    if (dt > 0) acc.lerp(_c.copy(vel).sub(_b).divideScalar(dt), near(14, dt));
  }

  // the eyes go first, then the rest of it comes round
  turnRound(dt) {
    const to = this.turnTo ?? this.eyesOn, dx = to.x - this.pos.x, dy = to.y - this.pos.y, flat = Math.hypot(dx, dy), sure = smooth(0.05, 0.25, flat);
    // within: { yaw, most } somebody who is watched does not turn away further than that, the eyes go the rest of the way
    const { within } = this, there = Math.atan2(dy, dx), aim = within ? within.yaw + clamp(wrap(there - within.yaw), -within.most, within.most) : there;
    const off = wrap(aim - this.yaw) * sure, rate = 5.2 * (0.7 + 0.3 * this.way.v) * Math.sqrt(this.brisk) * (this.sleep ? 0.3 : 1);
    const push = rate * rate * clamp(off, -1.1, 1.1) - 2 * rate * this.yawV;
    this.yawV = clamp(this.yawV + clamp(push, -40, 40) * dt, -5, 5);
    this.yaw = wrap(this.yaw + this.yawV * dt);
    const down = this.sleep ? -0.2 : clamp(Math.atan2(this.eyesOn.z - this.pos.z, Math.max(flat, 0.2)) * 0.5, -0.5, 0.42);
    this.pitch += (down - this.pitch) * near(4.2, dt);
    this.spin.set(0, this.yawV, 0);
    _a.set(this.vel.x, this.vel.y, 0).multiplyScalar(0.10).addScaledVector(this.acc, 0.014).setZ(0).clampLength(0, 0.4);
    this.lean.lerp(_a, near(7, dt));
    this.frame();
  }

  // right, up and forward as they are now, and the matrix that takes a body into the hall
  frame() {
    const { yaw, pitch, lean, time } = this, tip = lean.length();
    const roll = this.yawV * 0.045 + this.tilt + (this.sleep ? 0.1 * Math.sin(time * 0.4 + this.seed) + 0.08 : 0.025 * Math.sin(time * 0.73 + this.seed));
    const f = this.forward.set(Math.cos(yaw), Math.sin(yaw), 0), r = this.right.set(Math.sin(yaw), -Math.cos(yaw), 0), u = this.up.set(0, 0, 1);
    f.multiplyScalar(Math.cos(pitch)).addScaledVector(u, Math.sin(pitch));
    u.crossVectors(r, f);
    _q.setFromAxisAngle(_a.copy(f), roll);
    if (tip > 1e-4) _q.premultiply(_lean.setFromAxisAngle(_b.set(-lean.y, lean.x, 0).divideScalar(tip), tip));
    f.applyQuaternion(_q); r.applyQuaternion(_q); u.applyQuaternion(_q);
    // a body has x to its left: x = up × forward
    _m.makeBasis(_a.copy(r).negate(), u, f);
    this.rot.setFromMatrix4(_m);
  }

  springs(dt) {
    const steps = Math.max(1, Math.ceil(dt / 0.012)), e = dt / steps, { spring } = this.way, rate = 15 * (0.75 + 0.25 * spring), damp = 0.3 / Math.sqrt(spring);
    _a.copy(this.vel).multiplyScalar(-0.44).applyMatrix3(_t.copy(this.rot).transpose());
    for (let i = 0; i < steps; i++) {
      this.sqv += (-rate * rate * this.sq - 2 * damp * rate * this.sqv + this.acc.z * 0.8 * spring) * e;
      this.sq += this.sqv * e;
      this.lagV.addScaledVector(_b.copy(_a).sub(this.lag).multiplyScalar(121).addScaledVector(this.lagV, -7), e);
      this.lag.addScaledVector(this.lagV, e);
    }
    this.sq = clamp(this.sq, -0.24, 0.24);
  }

  feel(dt) {
    const t = this.time, fade = (k, rate) => { this[k] = Math.max(0, this[k] - dt * rate); };
    this.mind += ((this.busy ? 1 : 0) - this.mind) * near(this.busy ? 4 : 1.5, dt);          // how much it is taken up by what it does
    fade('glad', 0.35); fade('wide', 0.9); fade('sad', 0.3); fade('talk', 0.55);
    const speech = this.talk > 0.02 ? Math.min(1, this.talk * 1.4) : 0;
    const syllable = Math.max(0, 0.42 + 0.5 * Math.sin(t * 15.7 + this.seed) * Math.sin(t * 6.1 + 1) + 0.3 * Math.sin(t * 23 + this.seed));
    this.mouth += (speech * syllable - this.mouth) * near(26, dt);
    this.visor += (this.visorTo - this.visor) * near(9, dt);
    if (this.arriving || this.form < 1) this.form = Math.min(1, this.form + (this.body ? dt / 0.7 : 0));
    if (this.leaving) this.grow = Math.max(0, this.grow - dt / 0.35);
  }

  look_(dt) {
    const { glance, way } = this;
    glance.t -= dt * way.look;
    if (glance.t <= 0) {
      const far = Math.random() < (this.busy ? 0.07 : 0.24);
      Object.assign(glance, { x: (Math.random() - 0.5) * (far ? 1.7 : 0.3), y: (Math.random() - 0.5) * (far ? 0.8 : 0.18), t: far ? 0.4 + Math.random() * 0.7 : 0.7 + Math.random() * 2.2 });
      if (far && Math.random() < 0.5) this.blink = Math.min(this.blink, 0.05);
    }
    _a.copy(this.eyesOn).sub(this.pos).applyMatrix3(_t.copy(this.rot).transpose());
    const far = _a.length() || 1, x = clamp(Math.atan2(_a.x, Math.max(0.01, _a.z)) * 1.25, -1, 1), y = clamp((_a.y / far) * 1.3, -0.8, 0.8), k = near(17, dt);
    const calm = 1 - 0.7 * this.mind;                               // eyes on the hands, not past them
    this.gaze[0] += (clamp(x + glance.x * calm, -1, 1) - this.gaze[0]) * k;
    this.gaze[1] += (clamp(y * (1 + 0.5 * this.mind) + glance.y * calm - 0.9 * this.sad, -0.85, 0.85) - this.gaze[1]) * k;
    this.blink -= dt;
    if (this.blink < 0) { this.blink = Math.random() < 0.16 ? 0.24 : (1.7 + Math.random() * 4.2) / Math.sqrt(way.look); this.blinkT = 0.19; }
    this.blinkT = Math.max(0, this.blinkT - dt);
    const lid = this.blinkT > 0.13 ? 1 - (this.blinkT - 0.13) / 0.06 : this.blinkT / 0.13;
    this.doze += ((this.sleep ? 1 : 0) - this.doze) * near(this.sleep ? 1.6 : 7, dt);
    this.squint = Math.max(0, (this.squint ?? 0) - dt * 2.5);
    this.shut = Math.max(lid, this.doze, this.squint, 0.42 * this.sad, 0.09 * this.mind * (1 - Math.min(1, this.glad)));
    this.brows += (this.wide * 0.8 + (this.talk > 0.3 ? 0.25 * Math.sin(this.time * 3.1) : 0) - this.sad * 0.2 - this.brows) * near(9, dt);
  }

  state() {
    const t = this.time, { stage } = this, breath = 1 + (this.sleep ? 0.03 : 0.013) * Math.sin(t * (this.sleep ? 1.15 : 2.1) + this.seed);
    return {
      pos: this.pos, rot: this.rot, vel: this.vel, spin: this.spin, t, unit: UNIT, talk: this.mouth, sleep: this.sleep, glad: this.glad, smile: 1 - 0.35 * this.mind * (1 - Math.min(1, this.glad)) + this.glad * 0.35, gaze: this.gaze, shut: this.shut,
      wide: this.wide, browUp: this.brows, browTilt: this.sleep ? -0.3 : -0.7 * this.sad, grow: this.grow, form: this.form, key: stage.lamp, expo: 0.9, visor: this.visor,
      squash: clamp((1 + this.sq) * breath * (1 - 0.09 * this.sad), 0.74, 1.28), lag: this.lag, wobble: clamp(Math.abs(this.sqv) * 0.05, 0, 0.28), pixels: stage.pixels(this.pos, this.height ?? 0.5), plain: this.plain,
    };
  }

  dispose() { this.gone = true; this.body?.dispose(); this.group.removeFromParent(); }
}
