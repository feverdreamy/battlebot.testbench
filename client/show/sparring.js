// FOR TRYING OUT ONLY. Two mechs that are not there yet: a small player for poses in Testbench's own words, thirty seconds of a fight
// between two of them, and a plain jointed figure for each that does what motors, weight and blows let it do, a moment later.
//
//   const spar = new Sparring({ k: 0.72, onEvent(side, event) })
//   spar.step(dt)      spar.a.pose, spar.b.pose: what is commanded (client/show/pilot.js, POSE)      spar.a.doll: where its body really is
import { Quaternion, Vector3 } from 'three';

const { PI, sin, cos, min, max, hypot, exp, abs } = Math, RAD = PI / 180;
const clamp = (x, a = 0, b = 1) => max(a, min(b, x)), lerp = (a, b, k) => a + (b - a) * k, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const near = (rate, dt) => 1 - exp(-rate * dt), V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const EASE = {
  smooth: (s) => s * s * s * (s * (s * 6 - 15) + 10), linear: (s) => s, in: (s) => s ** 3, strike: (s) => s ** 2.1, out: (s) => 1 - (1 - s) ** 3,
  snap: (s) => 1 - (1 - s) ** 5, spring: (s) => { const c = 1.45, u = s - 1; return 1 + (c + 1) * u * u * u + c * u * u; },
};

// Testbench's body, in metres of its own (1.7 tall)
export const MAN = { hipH: 0.905, hip: 0.092, thigh: 0.395, shin: 0.385, ankle: 0.08, waist: 0.075, chest: 0.2, shoulderUp: 0.405, shoulder: 0.193, upper: 0.275, fore: 0.34, neck: 0.462, head: 0.67 };

// a number (or three) on its way to where it is told to be
class Channel {
  constructor(auto) { this.auto = auto; this.goal = null; this.x = auto(); this.t = 1; this.T = 1; this.from = this.x; this.ease = EASE.smooth; }
  to(goal, T, ease = 'smooth') { this.from = this.x; this.goal = typeof goal === 'function' ? goal : goal === null ? null : () => goal; this.T = max(T, 1e-3); this.t = 0; this.ease = EASE[ease]; }
  tick(dt) {
    const g = (this.goal ?? this.auto)(); this.t = min(this.T, this.t + dt); const k = this.ease(this.t / this.T);
    this.x = Array.isArray(g) ? g.map((v, i) => lerp(this.from[i], v, k)) : lerp(this.from, g, k);
    return this.x;
  }
}

const GUARD = { height: -0.075, turn: -30, bend: 7, handL: [0.37, 0.10, 1.40], handR: [0.25, -0.13, 1.40], footL: [0.15, 0.135], footR: [-0.19, -0.135] };

// What a program says to its mech
export class Command {
  constructor(k, { x, y, yaw }) {
    Object.assign(this, { k, base: { x, y, yaw }, v: [0, 0], w: 0, goal: null, foe: null, doll: null, limp: false, away: {} });
    const num = (auto) => new Channel(auto);
    this.trunk = GUARD.turn * 1.12; this.elbow = { L: 20, R: 20 }; this.grip = { L: 0, R: 0 };
    const foot = (s) => { const f = { at: this.hall(GUARD[`foot${s}`]), from: null, t: 1, now: () => { const [fx, fy] = this.own(f.at), up = f.t < 1 ? 0.075 * sin(PI * f.t) : 0; return [fx, fy, up]; } }; return f; };
    this.plant = { L: foot('L'), R: foot('R') };
    this.c = {
      hips: { forward: num(() => 0), left: num(() => 0), height: num(() => GUARD.height), bend: num(() => GUARD.bend * 0.5), lean: num(() => 0), turn: num(() => GUARD.turn) },
      spine: { bend: num(() => GUARD.bend * 0.5), lean: num(() => 0), twist: num(() => GUARD.turn * 0.12) },
      head: { nod: num(() => 4), tilt: num(() => 0), turn: num(() => clamp(-this.trunk, -80, 80)) },
    };
    // hands and feet ask where hips and trunk are, so they come after them
    Object.assign(this.c, { handL: num(() => this.carried(GUARD.handL)), handR: num(() => this.carried(GUARD.handR)), footL: num(() => this.plant.L.now()), footR: num(() => this.plant.R.now()) });
    this.pose = this.read();
  }

  // metres of the language in the own frame ↔ metres of the box
  hall([f, l]) { const { x, y, yaw } = this.base, k = this.k; return [x + (cos(yaw) * f - sin(yaw) * l) * k, y + (sin(yaw) * f + cos(yaw) * l) * k]; }
  own([x, y]) { const { base: b, k } = this, dx = (x - b.x) / k, dy = (y - b.y) / k; return [cos(b.yaw) * dx + sin(b.yaw) * dy, -sin(b.yaw) * dx + cos(b.yaw) * dy]; }
  place(name, dx = 0) { const p = this.foe.doll.part(name), [f, l] = this.own([p.x, p.y]), d = hypot(f, l) || 1; return [f + (f / d) * dx, l + (l / d) * dx, p.z / this.k]; }

  // hands that nobody moves go with the chest
  carried([f, l, u]) {
    const c = this.c, a = (this.trunk - GUARD.turn * 1.12) * RAD * 0.75, h = c.hips, bend = (h.bend.x + c.spine.bend.x - GUARD.bend) * RAD, lean = (h.lean.x + c.spine.lean.x) * RAD, up = u - 1.0;
    return [cos(a) * f - sin(a) * l + h.forward.x + up * sin(bend), sin(a) * f + cos(a) * l + h.left.x + up * sin(lean), u + (h.height.x - GUARD.height) - f * sin(bend) * 0.5];
  }

  to(sec, pose, ease) {
    const one = (ch, v) => { if (v === undefined) return; if (typeof v === 'string') { const at = this.place(v.split('.')[1], 0.05); ch.to(at, sec, ease); }       // where it is now: who ducks in time is missed
      else ch.to(v, sec, ease); };
    for (const g of ['hips', 'spine', 'head']) for (const [n, v] of Object.entries(pose[g] ?? {})) one(this.c[g][n], v);
    for (const s of ['L', 'R']) {
      const h = pose[`hand${s}`];
      if (h !== undefined) { const o = typeof h === 'object' && !Array.isArray(h) ? h : { at: h }; one(this.c[`hand${s}`], o.at); this.elbow[s] = o.elbow ?? 20; this.grip[s] = o.grip ?? (typeof o.at === 'string' ? 1 : 0); }
      if (pose[`foot${s}`] !== undefined) one(this.c[`foot${s}`], pose[`foot${s}`]);
    }
  }
  relax(sec = 0.35, ...parts) {
    const all = !parts.length, off = (ch) => { if (ch.goal) ch.to(null, sec); };
    for (const g of ['hips', 'spine', 'head']) if (all || parts.includes(g)) Object.values(this.c[g]).forEach(off);
    for (const n of ['handL', 'handR', 'footL', 'footR']) if (all || parts.includes(n)) { off(this.c[n]); if (n.startsWith('hand')) { this.elbow[n[4]] = 20; this.grip[n[4]] = 0; } }
  }
  walk(near_, { speed = 1.2, side = 0 } = {}) { this.goal = { near: near_, speed, side }; }

  read() {
    const get = (g) => Object.fromEntries(Object.entries(g).map(([n, c]) => [n, c.x])), { k, c } = this, m = (p) => p.map((x) => x * k), h = get(c.hips);
    return {
      at: [this.base.x, this.base.y], yaw: this.base.yaw, hips: { ...h, forward: h.forward * k, left: h.left * k, height: h.height * k }, spine: get(c.spine), head: get(c.head),
      hands: { handL: { at: m(c.handL.x), elbow: this.elbow.L, grip: this.grip.L }, handR: { at: m(c.handR.x), elbow: this.elbow.R, grip: this.grip.R } }, feet: { footL: m(c.footL.x), footR: m(c.footR.x) },
    };
  }

  tick(dt) {
    const { base: b, k, foe } = this;
    // it goes to a distance from the other, facing them all the while
    let v = [0, 0], w = 0;
    if (this.pace) { v = this.pace.slice(0, 2); w = this.pace[2]; } else if (foe && !this.limp) {                    // pace: told to go, wherever the other one is
      const dx = foe.base.x - b.x, dy = foe.base.y - b.y, d = hypot(dx, dy) / k, face = Math.atan2(dy, dx);
      w = clamp(wrap(face - b.yaw) * 5, -2.6, 2.6);
      if (this.goal) { const e = d - this.goal.near, f = clamp(e * 4, -this.goal.speed, this.goal.speed); v = [abs(e) < 0.02 ? 0 : f, this.goal.side]; }
      // and both keep the fight in the middle of the box
      const mx = (foe.base.x + b.x) / 2, my = (foe.base.y + b.y) / 2, pull = clamp(hypot(mx, my) - 0.12, 0, 0.6) * 1.1 / (hypot(mx, my) || 1); v = [v[0] - (cos(b.yaw) * mx + sin(b.yaw) * my) * pull / k, v[1] - (-sin(b.yaw) * mx + cos(b.yaw) * my) * pull / k];
    }
    for (const i of [0, 1]) this.v[i] += clamp(v[i] - this.v[i], -7 * dt, 7 * dt);
    this.w += clamp(w - this.w, -20 * dt, 20 * dt);
    const [vx, vy] = [cos(b.yaw) * this.v[0] - sin(b.yaw) * this.v[1], sin(b.yaw) * this.v[0] + cos(b.yaw) * this.v[1]];
    b.x += vx * k * dt; b.y += vy * k * dt; b.yaw += this.w * dt;
    // feet: whichever is further from where it belongs goes there, one at a time
    const { L, R } = this.plant, off = (s) => { const p = this.plant[s], [f, l] = this.own(p.at), home = GUARD[`foot${s}`]; return hypot(f - home[0] - this.v[0] * 0.10, l - home[1] - this.v[1] * 0.10); };
    for (const s of ['L', 'R']) { const p = this.plant[s]; if (p.t < 1) { p.t = min(1, p.t + dt / 0.20); const goal = this.hall([GUARD[`foot${s}`][0] + this.v[0] * 0.13, GUARD[`foot${s}`][1] + this.v[1] * 0.13]), e = EASE.smooth(p.t); p.at = [lerp(p.from[0], goal[0], e), lerp(p.from[1], goal[1], e)]; } }
    if (L.t >= 1 && R.t >= 1) { const a = off('L'), c = off('R'), s = a > c ? 'L' : 'R'; if (max(a, c) > 0.11) Object.assign(this.plant[s], { t: 0, from: this.plant[s].at.slice() }); }
    const { c } = this;
    for (const g of [c.hips, c.spine]) for (const ch of Object.values(g)) ch.tick(dt);
    this.trunk = c.hips.turn.x + c.spine.twist.x;
    for (const ch of Object.values(c.head)) ch.tick(dt);
    for (const n of ['handL', 'handR', 'footL', 'footR']) c[n].tick(dt);
    this.pose = this.read();
  }
}

// ---- the body that follows ------------------------------------------------------------------------------

const _q = new Quaternion(), _r = new Quaternion(), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);

export class Doll {
  constructor(command, { mass = 24 } = {}) {
    Object.assign(this, { command, k: command.k, mass, missing: {}, pieces: [], fallen: null, late: [], t: 0 });
    const k = this.k;
    this.s = {}; this.p = {}; this.follow(command.pose, 0, true); this.solve();
    this.top = 7.5 * k ** 0.5;
  }

  part(name) { return name === 'chest' ? this.p.chest : name === 'hips' ? this.p.pelvis : name === 'head' ? this.p.head : this.p[name]; }

  // a goal is reached like by something heavy: with so much stiffness, never faster than its motors turn
  spring(name, goal, w, z, dt, top = 9) {
    const s = (this.s[name] ??= { x: goal.slice(), v: goal.map(() => 0) }), steps = max(1, Math.ceil(dt / 0.004)), e = dt / steps;
    for (let n = 0; n < steps; n++) for (let i = 0; i < goal.length; i++) { s.v[i] = clamp(s.v[i] + ((goal[i] - s.x[i]) * w * w - 2 * z * w * s.v[i]) * e, -top, top); s.x[i] += s.v[i] * e; }
    return s.x;
  }

  follow(pose, dt, first = false) {
    // sixty milliseconds pass before anything turns
    this.late.push({ t: this.t, pose }); while (this.late.length > 1 && this.late[1].t <= this.t - 0.05) this.late.shift();
    const p = first ? pose : this.late[0].pose, { hips: h, spine: sp } = p, soft = this.fallen ? 0.25 : 1;
    this.spring('base', [p.at[0], p.at[1], p.yaw], 11, 0.8, dt, 3);
    this.spring('hips', [h.forward, h.left, h.height], 15 * soft + 1, 0.75, dt, 2.2);
    this.spring('trunk', [h.bend + (sp.bend ?? 0), h.lean + (sp.lean ?? 0), h.turn + (sp.twist ?? 0)], 15 * soft + 1, 0.72, dt, 620);
    this.spring('head', [p.head?.nod ?? 0, p.head?.tilt ?? 0, p.head?.turn ?? 0], 18, 0.8, dt, 700);
    for (const n of ['handL', 'handR']) this.spring(n, p.hands[n].at, this.fallen ? 7 : 20, 0.78, dt, this.top);
    for (const n of ['footL', 'footR']) this.spring(n, p.feet[n], this.fallen ? 6 : 24, 0.85, dt, 5);
  }

  hit(dv, [f, l, u = 0], at) {
    const n = hypot(f, l, u) || 1, a = clamp(dv / 1.5, 0, 1.4), { s } = this, hall = [f / n, l / n], yaw = s.base.x[2];
    s.base.v[0] += (cos(yaw) * hall[0] - sin(yaw) * hall[1]) * a * 1.7; s.base.v[1] += (sin(yaw) * hall[0] + cos(yaw) * hall[1]) * a * 1.7;
    s.trunk.v[0] += (f / n) * a * 260; s.trunk.v[1] += (l / n) * a * 260; s.trunk.v[2] += (l / n) * a * 200;
    if (at === 'head') { s.head.v[0] += (f / n) * a * 520; s.head.v[2] += (l / n) * a * 700; }
  }

  lose(part, away) {                                               // the forearm goes its own way
    const e = this.p[part === 'handR' ? 'elbowR' : 'elbowL'].clone(), h = this.p[part].clone();
    this.missing[part] = true;
    this.pieces.push({ part, p: e.add(h).multiplyScalar(0.5), q: new Quaternion().setFromUnitVectors(Z.clone().negate(), h.clone().sub(this.p[part === 'handR' ? 'elbowR' : 'elbowL']).normalize()), v: away.clone(), w: V(3, 9, 5) });
  }

  drop(f, l) { this.fallen = { a: 0.06, v: 1.3, f, l, rise: null }; }
  getUp(seconds) { if (this.fallen) this.fallen.rise = { t: 0, long: seconds, a: this.fallen.a }; }

  step(dt) {
    this.t += dt; this.follow(this.command.pose, dt);
    const d = this.fallen;
    if (d) {
      if (d.rise) { d.rise.t += dt; const t = clamp(d.rise.t / d.rise.long); d.a = d.rise.a * (1 - EASE.smooth(clamp(t * 1.05))); if (t >= 1) this.fallen = null; } else {
        d.v += 9.81 / (1.0 * this.k) * sin(d.a) * dt; d.a += d.v * dt;
        if (d.a > 1.48) { d.a = 1.48; d.v *= -0.22; if (abs(d.v) < 0.4) d.v = 0; }
      }
    }
    for (const o of this.pieces) {
      o.v.z -= 9.81 * dt; o.p.addScaledVector(o.v, dt);
      if (o.p.z < 0.05) { o.p.z = 0.05; o.v.z *= -0.35; o.v.x *= 0.75; o.v.y *= 0.75; o.w.multiplyScalar(0.6); }
      const a = o.w.length() * dt; if (a > 1e-4) o.q.premultiply(_q.setFromAxisAngle(o.w.clone().normalize(), a));
      if (o.p.z < 0.06 && o.v.length() < 0.6) { o.w.multiplyScalar(0.8); const down = V(0, 0, -1).applyQuaternion(o.q), lie = down.clone().setZ(0).normalize(); o.q.premultiply(_q.setFromUnitVectors(down, lie.lengthSq() > 0.1 ? lie : X)); }
    }
    this.solve();
  }

  // every joint from the few places on springs
  solve() {
    const { s, k, p } = this, M = MAN, [bx, by, yaw] = s.base.x, d = this.fallen, root = new Quaternion().setFromAxisAngle(Z, yaw), [bend, lean, turn] = s.trunk.x;
    // the whole of it goes over about its feet
    const tip = d ? new Quaternion().setFromAxisAngle(V(-d.l, d.f, 0).normalize(), d.a) : null, base = V(bx, by, 0), slack = d ? clamp(d.a / 1.2) : 0;
    const put = (f, l, u) => { const v = V(f, l, u); if (tip) { v.applyQuaternion(tip); v.z = max(v.z, 0.06 * k) + 0.09 * k * slack; } return v.applyQuaternion(root).add(base); };
    const [hf, hl, hh] = s.hips.x, turnQ = (part) => { const q = new Quaternion(); if (tip) q.copy(tip); q.multiply(_q.setFromAxisAngle(Z, turn * part * RAD)); q.multiply(_q.setFromAxisAngle(Y, bend * part * RAD)); q.multiply(_q.setFromAxisAngle(X, -lean * part * RAD)); return q.premultiply(root); };
    p.base = base; p.pelvis = put(hf, hl, (M.hipH + 0) * k + hh); p.pelvisQ = turnQ(0.55); p.trunkQ = turnQ(1);
    const from = (o, q, x, y, z) => V(x, y, z).multiplyScalar(k).applyQuaternion(q).add(o);
    p.waist = from(p.pelvis, p.pelvisQ, 0, 0, M.waist); p.chest = from(p.waist, p.trunkQ, 0, 0, 0.24); p.neck = from(p.waist, p.trunkQ, 0, 0, M.neck - M.waist);
    const [nod, tilt, ht] = s.head.x; p.headQ = p.trunkQ.clone().multiply(_q.setFromAxisAngle(Z, ht * RAD)).multiply(_r.setFromAxisAngle(Y, (nod - bend * 0.8) * RAD)).multiply(_q.setFromAxisAngle(X, -(tilt - lean * 0.6) * RAD));
    p.head = from(p.neck, p.headQ, 0.012, 0, 0.165);
    for (const [n, side] of [['L', 1], ['R', -1]]) {
      const sh = p[`shoulder${n}`] = from(p.waist, p.trunkQ, 0, side * M.shoulder, M.shoulderUp - M.waist), [f, l, u] = s[`hand${n}`].x;
      let hand = put(f, l, u);
      if (d) hand.lerp(sh.clone().add(V(0.12, side * 0.42, -0.10).multiplyScalar(k).applyQuaternion(p.trunkQ)), slack * 0.6);
      const elbowOut = (this.command.elbow[n] ?? 20) * RAD, pole = V(-0.3, side * sin(elbowOut), -cos(elbowOut)).applyQuaternion(p.trunkQ);
      hand.z = max(hand.z, 0.06 * k);
      const [e, h] = this.two(sh, hand, M.upper * k, M.fore * k, pole); p[`elbow${n}`] = e; p[`hand${n}`] = h;
      const hip = p[`hip${n}`] = from(p.pelvis, p.pelvisQ, 0, side * M.hip, -0.045), [ff, fl, fu] = s[`foot${n}`].x, foot = put(ff, fl, fu); if (d) foot.z = max(foot.z, 0);
      p[`foot${n}`] = foot; const ankle = put(ff - 0.0, fl, fu + M.ankle * k), knees = V(1, side * 0.16, 0).applyQuaternion(p.pelvisQ);
      const [kn, an] = this.two(hip, ankle, M.thigh * k, M.shin * k, knees); p[`knee${n}`] = kn; p[`ankle${n}`] = an;
      const flatQ = root.clone().multiply(_q.setFromAxisAngle(Z, turn * 0.35 * RAD - side * -0.10)); if (tip) flatQ.premultiply(root.clone().invert()).premultiply(tip).premultiply(root); p[`foot${n}Q`] = flatQ;
    }
  }

  // two bones between two places
  two(a, b, la, lb, pole) {
    const way = b.clone().sub(a), far = clamp(way.length(), abs(la - lb) + 0.01, la + lb - 0.002); way.normalize();
    const side = pole.clone().addScaledVector(way, -pole.dot(way)); if (side.lengthSq() < 1e-6) side.set(0, 0, -1); side.normalize();
    const x = (far * far + la * la - lb * lb) / (2 * far), y = Math.sqrt(max(0, la * la - x * x));
    return [a.clone().addScaledVector(way, x).addScaledVector(side, y), a.clone().addScaledVector(way, far)];
  }
}

// ---- thirty seconds ----------------------------------------------------------------------------------------

export const W = {                                                // what programs say, as they would be written for Testbench
  jab: (m, at = 'foe.head') => [[0, () => m.to(0.10, { hips: { turn: -14, forward: 0.07 }, spine: { twist: -8 }, handL: { at, grip: 1 } }, 'strike')], [0.17, () => m.relax(0.22)]],
  cross: (m, at = 'foe.head') => [[0, () => m.to(0.11, { hips: { turn: -42 }, handR: { at: [0.12, -0.20, 1.32], grip: 1 } })], [0.11, () => m.to(0.14, { hips: { turn: 32, forward: 0.10 }, spine: { twist: 25 }, handR: { at, grip: 1 } }, 'strike')], [0.31, () => m.relax(0.30)]],
  hook: (m, at = 'foe.head') => [[0, () => m.to(0.13, { hips: { turn: 18, height: -0.12 }, handL: { at: [0.22, 0.34, 1.26], elbow: 70, grip: 1 } })], [0.13, () => m.to(0.15, { hips: { turn: -48, forward: 0.08 }, spine: { twist: -26, lean: -8 }, handL: { at, elbow: 78, grip: 1 } }, 'strike')], [0.34, () => m.relax(0.32)]],
  rightHook: (m, at = 'foe.head') => [[0, () => m.to(0.16, { hips: { turn: -58, height: -0.12 }, spine: { twist: -14 }, handR: { at: [0.10, -0.46, 1.28], elbow: 70, grip: 1 } })], [0.16, () => m.to(0.17, { hips: { turn: 40, forward: 0.12 }, spine: { twist: 34, lean: 9 }, handR: { at, elbow: 80, grip: 1 } }, 'strike')], [0.38, () => m.relax(0.36)]],
  uppercut: (m, s = 'R') => [[0, () => m.to(0.18, { hips: { turn: s === 'R' ? -36 : 6, height: -0.25, lean: s === 'R' ? -10 : 10 }, spine: { bend: 16 }, [`hand${s}`]: { at: [0.18, s === 'R' ? -0.16 : 0.16, 0.92], grip: 1 } })], [0.18, () => m.to(0.17, { hips: { turn: s === 'R' ? 26 : -44, height: 0.03, forward: 0.12 }, spine: { bend: -12 }, [`hand${s}`]: { at: 'foe.head', grip: 1 } }, 'strike')], [0.42, () => m.relax(0.36)]],
  block: (m, sec = 0.55) => [[0, () => m.to(0.10, { hips: { height: -0.12 }, spine: { bend: 14 }, head: { nod: 14 }, handL: [0.24, 0.085, 1.52], handR: [0.22, -0.085, 1.52] }, 'out')], [sec, () => m.relax(0.25)]],
  slip: (m, s = 1) => [[0, () => m.to(0.11, { hips: { left: 0.15 * s, height: -0.10 }, spine: { lean: 25 * s, bend: 14 } }, 'out')], [0.30, () => m.relax(0.25)]],
  duck: (m, sec = 0.34) => [[0, () => m.to(0.14, { hips: { height: -0.36, bend: 16 }, spine: { bend: 20 } }, 'out')], [sec, () => m.relax(0.24)]],
  kick: (m) => [[0, () => m.to(0.18, { hips: { turn: 15, height: -0.10 }, footR: [0.10, -0.30, 0.50] })], [0.18, () => m.to(0.17, { hips: { turn: 82, lean: 24, height: -0.02 }, footR: 'foe.chest', handR: [0.05, -0.42, 1.15], handL: [0.30, 0.16, 1.45] }, 'strike')], [0.40, () => m.relax(0.42)]],
  hopIn: (m) => [[0, () => m.to(0.16, { hips: { height: -0.24, bend: 12 } })], [0.16, () => m.to(0.16, { hips: { height: 0.12, forward: 0.12, turn: -10 }, footL: [0.22, 0.13, 0.24], footR: [-0.06, -0.13, 0.20], handL: { at: [0.30, 0.18, 1.50], grip: 1 } }, 'out')], [0.32, () => m.to(0.15, { hips: { turn: -40, height: -0.03 }, handL: { at: 'foe.head', grip: 1 }, footL: [0.24, 0.13, 0.06], footR: [-0.10, -0.13, 0.05] }, 'strike')], [0.50, () => m.relax(0.34)]],
  clinch: (m, sec = 1.5) => [[0, () => m.to(0.26, { hips: { forward: 0.14, bend: 12, height: -0.14 }, spine: { bend: 10 }, handL: { at: () => { const [f, l, u] = m.place('chest'); return [f * 0.92, l + 0.20, u + 0.10]; }, grip: 1 }, handR: { at: () => { const [f, l, u] = m.place('chest'); return [f * 0.92, l - 0.20, u + 0.02]; }, grip: 1 } })], [0.4, () => m.to(0.5, { hips: { lean: 9, turn: 6 } })], [0.95, () => m.to(0.5, { hips: { lean: -9, turn: -34 } })], [sec, () => m.to(0.12, { hips: { forward: 0.20 }, handL: [0.66, 0.16, 1.30], handR: [0.66, -0.16, 1.30] }, 'strike')], [sec + 0.18, () => m.relax(0.4)]],
};

export class Sparring {
  constructor({ k = 0.72, gap = 1.5, onEvent = () => {} } = {}) {
    this.k = k; this.t = 0; this.onEvent = onEvent; this.queue = [];
    this.a = new Command(k, { x: -gap / 2, y: 0, yaw: 0 }); this.b = new Command(k, { x: gap / 2, y: 0, yaw: PI });
    this.a.foe = this.b; this.b.foe = this.a; this.a.doll = new Doll(this.a); this.b.doll = new Doll(this.b);
    this.a.rest = {}; this.b.rest = {};
    this.facts = { hip: MAN.hipH * k, k, mass: 24, hands: Object.fromEntries([['handL', 1], ['handR', -1]].map(([n, s]) => [n, { shoulder: [0, s * MAN.shoulder * k, 1.31 * k], reach: 0.62 * k }])), legs: ['footL', 'footR'] };
    this.script();
  }

  at(t, fn) { this.queue.push([t, fn]); }
  does(t, who, moves) { for (const [dt, fn] of moves) this.at(t + dt, () => { if (!who.limp) fn(); }); }

  // Seconds count from the first picture. The bell is at 2.0
  script() {
    const { a, b } = this, on = (t, fn) => this.at(t, fn), say = (side, e) => this.onEvent(side, e);
    on(1.0, () => say('both', { e: 'mood', name: 'fight' }));
    on(2.0, () => { a.walk(1.02, { speed: 1.1, side: 0.25 }); b.walk(1.02, { speed: 1.1, side: 0.25 }); });
    this.does(3.4, a, W.jab(a)); this.does(3.42, b, W.slip(b, 1)); this.does(3.85, a, W.jab(a)); this.does(3.86, b, W.block(b, 0.5));
    this.does(4.75, b, W.cross(b));
    on(5.5, () => { a.walk(1.35, { speed: 1.2, side: 0.5 }); b.walk(1.1, { speed: 0.9, side: 0.4 }); });
    on(6.9, () => { a.walk(0.98, { speed: 1.4 }); b.walk(0.98, { speed: 0.8 }); });
    this.does(7.5, a, W.jab(a)); this.does(7.52, b, W.block(b, 0.85)); this.does(7.78, a, W.cross(a)); this.does(8.22, a, W.hook(a, 'foe.chest'));
    this.does(9.6, a, W.rightHook(a)); this.does(9.66, b, W.duck(b, 0.36)); this.does(10.05, b, W.uppercut(b, 'R'));
    on(10.9, () => { a.walk(1.5, { speed: 1.4, side: -0.3 }); b.walk(1.35, { speed: 1.0 }); });
    this.does(12.1, a, W.duck(a, 0.2)); on(12.4, () => a.walk(1.12, { speed: 1.5 }));
    this.does(12.9, a, W.kick(a));
    on(14.0, () => { a.walk(0.80, { speed: 1.2 }); b.walk(0.80, { speed: 1.2 }); });
    this.does(14.5, a, W.clinch(a, 1.7)); this.does(14.6, b, W.clinch(b, 1.6));
    on(16.6, () => { a.walk(1.02, { speed: 1.2 }); b.walk(1.02, { speed: 1.2 }); });
    this.does(17.0, a, W.block(a, 0.3)); on(17.05, () => { this.tears = 'handR'; }); this.does(17.0, b, W.rightHook(b, 'foe.handR'));
    on(18.2, () => a.walk(1.2, { speed: 1.0, side: 0.4 }));
    this.does(18.9, a, W.cross(a)); this.does(19.45, a, W.cross(a)); on(19.9, () => { a.walk(1.4, { speed: 1.2 }); });
    on(21.2, () => { a.walk(1.05, { speed: 1.6 }); b.walk(1.05, { speed: 0.8 }); });
    this.does(21.5, a, W.hopIn(a));
    this.does(22.6, b, W.jab(b)); this.does(22.9, b, W.cross(b)); on(23.12, () => { this.fells = a; });
    on(23.7, () => b.walk(1.7, { speed: 1.0, side: 0.3 }));
    on(26.3, () => { a.doll.getUp(1.1); say('a', { e: 'up', seconds: 1.1 }); }); on(27.4, () => { a.limp = false; a.walk(1.02, { speed: 1.5 }); b.walk(1.02, { speed: 1.2 }); });
    this.does(28.1, b, W.hook(b)); this.does(28.12, a, W.slip(a, -1)); this.does(28.5, a, W.uppercut(a, 'L')); on(28.7, () => { this.fells = b; });
    on(30.4, () => { say('a', { e: 'mood', name: 'won' }); say('b', { e: 'mood', name: 'lost' }); });
    this.queue.sort((p, q) => p[0] - q[0]);
  }

  step(dt) {
    this.t += dt;
    while (this.queue.length && this.queue[0][0] <= this.t) this.queue.shift()[1]();
    for (const m of [this.a, this.b]) m.tick(dt);
    for (const m of [this.a, this.b]) m.doll.step(dt);
    this.touch(this.a, this.b, 'a', 'b', dt); this.touch(this.b, this.a, 'b', 'a', dt);
  }

  // fists and feet that meet the other's body, as hard as they really arrive
  touch(me, foe, mine, theirs, dt) {
    const { k } = this;
    for (const n of ['handL', 'handR', 'footR']) {
      const p = me.doll.p[n], was = (me.rest[n] ??= { p: p.clone(), wait: 0, near: 9 }), v = p.clone().sub(was.p).divideScalar(dt); was.p.copy(p); was.wait -= dt;
      if (was.wait > 0 || me.doll.missing[n] || me.limp || v.length() < 1.7) continue;
      const spots = [['head', 0.24], ['chest', 0.27], ['handL', 0.12], ['handR', 0.12]].map(([m, r]) => [m, r, foe.doll.missing[m] ? 9 : foe.doll.part(m).distanceTo(p) / k]).filter(([, r, d]) => d < r + 0.05);
      if (!spots.length || foe.doll.fallen) continue;
      const guard = spots.find(([m]) => m.startsWith('hand')), body = spots.find(([m]) => !m.startsWith('hand')), torn = this.tears && foe === this.a, at = torn ? this.tears : body && !guard ? body[0] : guard[0];
      const J = v.length() * (n === 'footR' ? 4.6 : 2.7) * (at.startsWith('hand') ? 0.55 : 1), dv = J / this.facts.mass * 1.35;
      was.wait = 0.3;
      const own = (w, yaw) => [cos(yaw) * w.x + sin(yaw) * w.y, -sin(yaw) * w.x + cos(yaw) * w.y, w.z], dir = own(v.clone().normalize(), foe.base.yaw);
      foe.doll.hit(dv, dir, at); this.onEvent(theirs, { e: 'hit', dv, dir, at }); this.onEvent(mine, { e: 'land', dv });
      (this.log ??= []).push(`${this.t.toFixed(2)} ${mine} ${n} ${at} ${v.length().toFixed(1)} m/s dv ${dv.toFixed(2)}`);
      if (torn) { const part = this.tears; this.tears = null; foe.doll.lose(part, v.clone().multiplyScalar(0.35).add(V(0, 0, 2.4))); this.onEvent(theirs, { e: 'lost', part }); }
      if (this.fells === foe && body) { this.fells = null; this.down(foe, theirs, dir); }
    }
    if (this.fells === foe && this.t > 23.3 && foe === this.a) { this.fells = null; this.down(foe, theirs, [-1, 0, 0]); }
    if (this.fells === foe && this.t > 28.95 && foe === this.b) { this.fells = null; this.down(foe, theirs, [-1, 0.2, 0]); }
  }

  down(m, side, [f, l]) { m.limp = true; m.goal = null; m.relax(0.2); const n = hypot(f, l) || 1; m.doll.drop(f / n, l / n); this.onEvent(side, { e: 'down', dir: [f / n, l / n] }); }
}
