// Everything between an intention and the wishes a mech is balanced with. From Testbench (sim/motor.js).
//
// An agent sets targets on channels: hips, spine, head, hands, feet, single joints. What it leaves alone stays as the design was drawn.
// Channels, eases and orders are Testbench's. What is gone is what knew that one body: its two-bone limbs, shoulder blades, fingers and
// toes, the steps, the shifting of weight and the getting up. Those are made by the balance (../index.js) from the body it finds.
//
// Out comes `want` (S/r3/mechs/interface.md): m, m/s, radian. In come degrees and metres in the body's own frame.
import { D2R, R2D, clamp, lerp, smoother, wrapPi, add, sub, mul, mad, dot, len, norm } from './turns.js';
import { toJoint } from './names.js';
import { Arm } from './arm.js';

export const EASE = {
  smooth: smoother,
  linear: (s) => s,
  in: (s) => s * s * s,
  strike: (s) => Math.pow(s, 2.1),
  out: (s) => 1 - Math.pow(1 - s, 3),
  spring: (s) => { const c = 1.45, u = s - 1; return 1 + (c + 1) * u * u * u + c * u * u; },
  snap: (s) => 1 - Math.pow(1 - s, 5),
};

/** A value that is always chasing a live target. Told something else on the way, it keeps its momentum. */
export class Chan {
  constructor(n, auto) {
    this.n = n; this.auto = auto; this.target = auto; this.isAuto = true;
    this.x = null; this.v = new Array(n).fill(0); this.T = 0; this.t = 0; this.x0 = null; this.v0 = null; this.ease = EASE.smooth; this.follow = 0;
  }

  to(target, T = 0.3, ease = 'smooth') {
    this.x0 = this.x ? this.x.slice() : null; this.v0 = this.v.slice(); this.target = target; this.isAuto = target === this.auto;
    this.T = Math.max(T, 1e-3); this.t = 0; this.easeName = ease; this.ease = EASE[ease] || EASE.smooth; this.follow = 0;
  }

  track(target, w = 30) { this.target = target; this.isAuto = false; this.follow = w; this.T = 0; this.easeName = null; }
  release(T = 0.45) { if (!this.isAuto) this.to(this.auto, T); }
  /** At rest where the body would be anyway. */
  get idle() { return this.isAuto && this.t >= this.T && !this.follow; }

  tick(dt) {
    const g = this.target();
    if (!this.x) { this.x = (this.isAuto ? g : this.auto()).slice(); if (this.isAuto) return this.x; }
    this.x0 ||= this.x.slice(); this.v0 ||= this.v.slice();               // told to move before it ever stood still
    const p = this.x;
    let x;
    if (this.follow) {                                                    // critically damped pursuit
      const w = this.follow, e = Math.exp(-w * dt);
      x = new Array(this.n);
      for (let i = 0; i < this.n; i++) { const d = p[i] - g[i], c = (this.v[i] + w * d) * dt; x[i] = g[i] + (d + c) * e; this.v[i] = (this.v[i] - w * c) * e; }
      this.x = x;
      return x;
    }
    if (this.t < this.T) {
      this.t += dt;
      const s = clamp(this.t / this.T, 0, 1), e = this.ease(s), tau = Math.min(0.09, this.T / 3), c = tau * (1 - Math.exp(-this.t / tau));
      x = g.map((v, i) => lerp(this.x0[i] + this.v0[i] * c, v, e));
    } else x = g.slice();
    for (let i = 0; i < this.n; i++) this.v[i] = clamp((x[i] - p[i]) / dt, -400, 400);
    this.x = x;
    return x;
  }
}

export const pushOut = (p, a, b, r) => {                                          // keep p at least r away from the line a b
  const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1), c = mad(a, ab, t), d = sub(p, c), l = len(d);
  return l >= r ? p : mad(c, l > 1e-4 ? mul(d, 1 / l) : [1, 0, 0], r);
};

// Lengths are those of Testbench's body (hips at 0.905 m) and are scaled to this one.
export const POSTURES = {
  relaxed: { hands: 'hang', width: 0.2, stagger: 0, height: 0, turn: 0, bend: 0, toeOut: 0, crouch: 0 },
  guard: { hands: 'guard', width: 0.27, stagger: 0.34, height: -0.075, turn: -32, bend: 7, toeOut: 6, crouch: 0.2 },
  southpaw: { hands: 'guard', width: 0.27, stagger: -0.34, height: -0.075, turn: 32, bend: 7, toeOut: 6, crouch: 0.2 },
  ready: { hands: 'hang', width: 0.3, stagger: 0.06, height: -0.07, turn: 0, bend: 6, toeOut: 10, crouch: 0.2 },
};

export class Motor {
  /** mech: the balance, or its stand-in: { facts, legs, hands }. names: names.js. */
  constructor(mech, names) {
    this.mech = mech;
    this.names = names;
    this.k = clamp(mech.facts.k || 0.4, 0.05, 20);                         // this body to Testbench's
    this.base = { x: 0, y: 0, yaw: 0, z: 0, vx: 0, vy: 0, w: 0 };
    this.go = null; this.vel = null;
    this.post = { ...POSTURES.relaxed }; this.postTo = this.post; this.postName = 'relaxed';
    this.look = null; this.walkDone = undefined;
    this.said = [];
    const one = (auto = 0) => new Chan(1, () => [typeof auto === 'function' ? auto() : auto]);
    const P = () => this.post;
    this.hips = { forward: one(), left: one(), height: one(() => P().height * this.k), bend: one(() => P().bend), lean: one(), turn: one(() => P().turn) };
    this.spine = { bend: one(), lean: one(), twist: one() };
    this.headC = { nod: one(), tilt: one(), turn: one(() => this.gaze().turn) };
    this.hand = {}; this.foot = {};
    this.homes = {};
    for (const h of mech.hands) { this.homes[h.name] = h.at; this.hand[h.name] = new Chan(3, () => this.homeOf(h.name)); }
    for (const l of mech.legs) { this.homes[l.name] = l.home; this.foot[l.name] = new Chan(3, () => this.homeOf(l.name)); }
    this.gone = new Set();                                                // hands, feet and joints that have come off
    this.take();
    this.single = new Map();                                              // joints that were given an angle of their own
    this.place();
    this.base.x = this.stood[0]; this.base.y = this.stood[1]; this.base.yaw = this.stood[2];
  }

  /** The balance has read the machine anew, because something came off: the numbers of the links are others now, and some are missing. */
  take() {
    const { mech, names } = this, at = new Map(mech.model.links.map((l, i) => [l.link.id, i])), left = new Set([...mech.hands, ...mech.legs].map((l) => l.name));
    this.model = mech.model;
    for (const [name, list] of Object.entries(names.joints)) {
      const still = list.filter((j) => at.has(j.id));
      for (const j of still) j.i = at.get(j.id);
      if (still.length) names.joints[name] = still; else { delete names.joints[name]; this.gone.add(name); }
    }
    for (const [id, c] of this.single ?? []) if (!at.has(id)) this.single.delete(id); else c.j.i = at.get(id);
    for (const group of [this.hand, this.foot]) for (const name in group) if (!left.has(name)) { delete group[name]; this.gone.add(name); }
    this.arms = new Map(mech.hands.map((h) => [h.name, new Arm(mech, h)]));
    for (const c of Object.values(this.hand)) c.sent = c.pace = undefined;
  }

  // ---- frames: the own frame stands under the hips, x forwards, y left, z up from the floor ------------------

  toWorld(p) { const b = this.base, c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [b.x + c * p[0] - s * p[1], b.y + s * p[0] + c * p[1], p[2] + b.z]; }
  toMe(p) { const b = this.base, c = Math.cos(b.yaw), s = Math.sin(b.yaw), x = p[0] - b.x, y = p[1] - b.y; return [c * x + s * y, -s * x + c * y, p[2] - b.z]; }
  /** Where a hand or a foot is when nobody asks for anything: as drawn, seen from the hips. */
  homeOf(name) { const p = this.homes[name], o = this.names.parts.hips.at; return [p[0] - o[0], p[1] - o[1], p[2] - this.floor()]; }
  floor() { return this.floor0 ??= Math.min(...this.mech.legs.map((l) => l.home[2]), 1e3); }

  /** Where the feet say the body stands. It must not follow the sway of the trunk, or a hand held still would chase itself. */
  place() {
    const { mech } = this, legs = mech.legs, feet = mech.state.feet, yaw = mech.home?.yaw ?? mech.yaw ?? 0, o = this.names.parts.hips.at;
    let x = 0, y = 0, n = 0;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const l of legs) {
      const f = feet[l.name];
      if (!f?.at) continue;
      const w = f.on ? 1 : 0.02, hx = l.home[0] - o[0], hy = l.home[1] - o[1];
      x += w * (f.at[0] - c * hx + s * hy); y += w * (f.at[1] - s * hx - c * hy); n += w;
    }
    this.stood = n > 0 ? [x / n, y / n, yaw] : [mech.model.com[0], mech.model.com[1], yaw];
  }

  // ---- orders ---------------------------------------------------------------------------------

  posture(name, over = {}) {
    const P = typeof name === 'string' && Object.hasOwn(POSTURES, name) && POSTURES[name];
    this.postTo = { ...(P || this.postTo), ...over };
    if (P) this.postName = name;
  }

  walk(o) { this.go = { ...o, t: 0 }; this.vel = null; }
  drive(v) { this.vel = v.some((x) => x) ? v : null; this.go = null; }
  stop() { this.go = null; this.vel = null; }
  lookAway(T = 0.4) { if (this.look) for (const c of Object.values(this.headC)) if (c.isAuto && c.x) c.to(c.auto, T); this.look = null; }

  // ---- the tick ---------------------------------------------------------------------------------

  /** dt s. Returns what to give the balance, or null when nobody wants anything. */
  tick(dt) {
    const { mech, base, post, postTo } = this, k = 1 - Math.exp(-dt * 6);
    if (mech.model !== this.model) this.take();
    this.place();
    const quick = 1 - Math.exp(-dt / 0.06);
    base.x += quick * (this.stood[0] - base.x); base.y += quick * (this.stood[1] - base.y); base.yaw = wrapPi(base.yaw + quick * wrapPi(this.stood[2] - base.yaw));
    for (const f of ['width', 'stagger', 'height', 'turn', 'bend', 'toeOut', 'crouch']) post[f] += (postTo[f] - post[f]) * k;
    if (post !== postTo) post.hands = postTo.hands;
    const want = {}, go = this.locomote(dt);
    if (go) want.go = go;
    this.trunk(dt, want);
    this.limbs(dt, want);
    this.singles(dt, want);
    if (Math.abs(post.width - 0.2) > 0.004 || Math.abs(post.stagger) > 0.004 || Math.abs(post.toeOut) > 0.5) {
      const spread = this.span() / 0.2;                                   // Testbench's hips are 0.2 m apart
      want.stance = { width: post.width * spread, stagger: post.stagger * this.k, toeOut: post.toeOut * D2R };
    }
    if (mech.mode === 'down' && !this.stayDown) want.up = true;
    if (this.limp) want.limp = true;
    this.want = Object.keys(want).length ? want : null;
    return this.want;
  }

  span() {
    const y = this.mech.legs.map((l) => l.hip[1]);
    return y.length > 1 ? Math.max(Math.max(...y) - Math.min(...y), 0.05) : 0.2 * this.k;
  }

  /** Where to go, as a pace in the own frame. */
  locomote(dt) {
    const { base: b, go: gz, k } = this, brisk = Math.sqrt(k), here = this.stood;
    let v = null, w = 0, far;
    if (gz) {
      gz.t += dt;
      const to = typeof gz.to === 'function' ? gz.to() : gz.to, dx = to[0] - here[0], dy = to[1] - here[1], d = Math.hypot(dx, dy);
      const top = this.mech.top?.() ?? 9, speed = Math.min(gz.speed || (this.mech.cruise?.() ?? 0.6 * top), top), near = gz.near ?? this.mech.near ?? 0.035;
      let face = gz.face == null ? null : typeof gz.face === 'function' ? gz.face() : gz.face, done = true;
      if (d > (gz.there ? near + 0.025 : near)) {
        const dir = Math.atan2(dy, dx);
        let pace = Math.min(speed, Math.sqrt(2 * 0.8 * brisk * Math.max(d - near * 0.5, 0)) * 0.9 + 0.03);
        // A machine whose legs cannot turn walks as its feet stand: waiting for them to come round it would stand for ever. Its waist looks there only when that is
        // about ahead of its feet. What lies beside or behind them it walks to looking where it looked: a trunk that is turned across puts its arms on one hip, and that is what it has least to spare for
        if (face == null && d > 0.3 * k + 0.1) {
          if (this.mech.turns !== false) { face = dir; pace *= clamp(1.15 - Math.abs(wrapPi(dir - here[2])) / 1.2, 0.05, 1); } else if (Math.abs(wrapPi(dir - (this.mech.home?.yaw ?? here[2]))) < 0.8) face = dir;
        }
        v = [Math.cos(dir - here[2]) * pace, Math.sin(dir - here[2]) * pace];
        done = false;
        gz.moved = true; far = d - (gz.near ?? 0);
        gz.there = false;
      } else gz.there = true;
      if (face != null) {
        const e = wrapPi(face - here[2]), most = Math.min(gz.turnRate || 3.6, 2.2);
        // while it walks it turns gently: every step sways the body, and answering each sway twists the leg it stands on
        const quick = v ? 1.2 : 2.6, limit = v ? Math.min(most, 1) : most;
        // On the spot it turns right up to where it should look. When it stands again its feet end a few degrees short of that, and that is good enough: asked for the
        // rest it took one step after the other for 2.6 s without getting any nearer
        const enough = v ? 0.04 : gz.turned ? 0.15 : 0.02;
        if (Math.abs(e) > enough) { w = v ? clamp(e * quick, -limit, limit) : Math.sign(e) * Math.min(limit, Math.max(Math.abs(e) * quick, 0.3)); done = false; gz.turned = false; } else gz.turned = !v;
      }
      // there is only who stands: the feet end a turn one or two steps after the trunk, and may end it short
      if (done && this.mech.gait && (gz.wait = (gz.wait ?? 0) + dt) < (face != null && !gz.moved ? 1.5 : 0.6)) gz.still = 0;
      else if (done) {
        gz.still = (gz.still ?? 0) + dt;
        if (!gz.hold && gz.still > 0.05) { this.go = null; this.walkDone = gz.id; }
      } else gz.still = 0;
    } else if (this.vel) { v = [this.vel[0], this.vel[1]]; w = this.vel[2] || 0; }
    // a body can't change its pace in no time
    const A = 3.2 * brisk, [vx, vy] = v ?? [0, 0];
    b.vx += clamp(vx - b.vx, -A * dt, A * dt); b.vy += clamp(vy - b.vy, -A * dt, A * dt); b.w += clamp(w - b.w, -9 * dt, 9 * dt);
    if (Math.hypot(b.vx, b.vy) < 0.02 && !v) b.vx = b.vy = 0;
    if (Math.abs(b.w) < 0.03 && !w) b.w = 0;
    return b.vx || b.vy || b.w ? { v: [b.vx, b.vy], w: b.w, far } : null;
  }

  trunk(dt, want) {
    const H = this.hips, S = this.spine, val = (c) => c.tick(dt)[0], h = {};
    const forward = val(H.forward), left = val(H.left), height = val(H.height), bend = val(H.bend), lean = val(H.lean), turn = val(H.turn);
    const sb = clamp(val(S.bend), -40, 95), sl = clamp(val(S.lean), -42, 42), st = clamp(val(S.twist), -62, 62);
    if (forward) h.forward = forward;
    if (left) h.left = left;
    if (height) h.height = height;
    // a body without a waist bends and twists at the hips
    const waist = this.names.joints.waist;
    if (waist) for (const j of waist) this.set(want, j, j.kind === 'twist' ? st + this.ahead(j) : j.kind === 'out' ? sl : sb);
    const b = bend + (waist ? 0 : sb), l = lean + (waist ? 0 : sl), t = turn + (waist ? 0 : st);
    if (b) h.bend = b * D2R;
    if (l) h.lean = -l * D2R;                                             // the language leans left with plus, a turn about x leans right
    if (t) h.turn = t * D2R;
    if (Object.keys(h).length) want.hips = h;
    const C = this.headC, turnHead = val(C.turn), nod = val(C.nod), tilt = val(C.tilt);
    for (const j of this.names.joints.neck ?? []) {
      const deg = j.kind === 'twist' ? turnHead : j.kind === 'out' ? tilt : nod;
      if (deg) this.set(want, j, deg);
    }
  }

  /** Degrees by which the waist is turned already, because it is the only joint that turns this body over its feet: a turn leaves it there, and a twist comes on top. */
  ahead(j) {
    if (this.mech.turns !== false) return 0;
    if (this.base.w) this.front = this.nowOf(j);
    return this.front ?? 0;
  }

  gaze() {
    const at = typeof this.look === 'function' ? this.look() : this.look;
    if (!at) return { turn: 0 };
    const { mech } = this, trunk = mech.model.links[0].body, from = trunk.toWorld(this.names.parts.head.at);
    const yaw = Math.atan2(trunk.rot[3], trunk.rot[0]);
    return { turn: clamp(wrapPi(Math.atan2(at[1] - from[1], at[0] - from[0]) - yaw) * R2D, -82, 82) };
  }

  limbs(dt, want) {
    const { mech } = this, guard = this.post.hands === 'guard', caps = this.trunkCaps();
    for (const [name, c] of Object.entries(this.hand)) {
      if (guard && c.isAuto && !this.guards?.has(name)) { (this.guards ??= new Set()).add(name); c.target = c.auto = () => this.guardOf(name); c.isAuto = true; c.to(c.auto, 0.35); }
      if (!guard && this.guards?.has(name)) { this.guards.delete(name); const auto = () => this.homeOf(name), was = c.isAuto; c.auto = auto; if (was) { c.to(auto, 0.35); } }
      const p = c.tick(dt);
      if (c.idle && !guard) { c.sent = c.pace = undefined; continue; }
      let at = this.toWorld(p);
      for (const [a, b, r] of caps) at = pushOut(at, a, b, r);
      // balance: a fist on its way back is no blow and needs no haste
      const hard = (c.easeName === 'strike' || c.easeName === 'snap') && c.t < c.T + 0.2 && !c.back ? 1 : 0.4, arm = this.arms.get(name);
      if (!c.sent) arm?.reset();
      // balance: a hand that has met something is not led on by its plan, which would go on without it and pull ever harder. It goes on from where it is
      if (arm && !arm.swing?.hit && mech.hands.find((h) => h.name === name)?.push) arm.meets(dt);         // (one that is thrown finds out for itself when it has met something: controls/fists.js)
      at = this.within(name, at, dt, hard);
      // the speed of what is really asked for: a point beyond the arm's end moves on, the hand can not
      const was = c.sent ?? at, quick = clamp(dt / 0.012, 0, 1);
      c.pace = add(c.pace ?? [0, 0, 0], mul(sub(mul(sub(at, was), 1 / dt), c.pace ?? [0, 0, 0]), quick));
      c.sent = at;
      // one that is thrown goes by its joints alone (arm.swings): a place for the hand beside them, as far as one knows how fast a hand can be sent to a place, held back half of its shoulder
      const flies = arm?.swing?.hit && !arm.oil;
      (want.hands ??= {})[name] = { at, ...(flies ? { thrown: true } : null), vel: c.pace, hard, ...(hard >= 1 ? { goal: this.toWorld(c.target()) } : null) };          // balance: goal: where a blow is meant to go, out of reach or not
      // and the joints of that arm with their speeds: a place alone loses against the wish of every joint to hang as it was drawn
      arm?.joints.forEach((j, n) => { (want.joints ??= {})[j.id] = { q: arm.q[n], w: arm.w[n], a: arm.a?.[n], hard, ...(flies ? { thrown: true } : null) }; });
    }
    for (const [name, c] of Object.entries(this.foot)) {
      const p = c.tick(dt);
      if (c.idle) continue;
      const yaw = this.base.yaw, [vx, vy, vz] = c.v;
      (want.feet ??= {})[name] = { at: this.toWorld(p), vel: [Math.cos(yaw) * vx - Math.sin(yaw) * vy, Math.sin(yaw) * vx + Math.cos(yaw) * vy, vz] };
    }
  }

  /** The nearest point that this arm, with its stops and its motors, gets to by the next tick. */
  within(name, at, dt, hard) {
    const { mech } = this, h = mech.hands.find((x) => x.name === name), arm = this.arms.get(name);
    if (!h || !arm) return at;
    const trunk = mech.model.links[arm.root].body, d = sub(at, trunk.pos), [a, b, c, e, f, g, i, j, k] = trunk.rot;
    return trunk.toWorld(arm.toward([a * d[0] + e * d[1] + i * d[2], b * d[0] + f * d[1] + j * d[2], c * d[0] + g * d[1] + k * d[2]], dt, hard));
  }

  /** A blow straight ahead with this hand, from beside the chest to nearly full reach: { seconds, speed }. */
  blow(name) {
    const { mech } = this, h = mech.hands.find((x) => x.name === name), arm = this.arms.get(name);
    if (!h || !arm) return null;
    const from = this.homeSpot(h, 0.25), to = this.homeSpot(h, 0.9);
    return { ...arm.blow(from, to), draw: arm.blow(arm.pose(arm.joints.map((j) => j.home)).at, from, 0.4).seconds };        // draw: s until the hand is back for it
  }

  homeSpot(h, far) { return [h.shoulder[0] + far * h.reach, h.shoulder[1], h.shoulder[2]]; }

  /** Fists up before the head: the lead hand further out. Only the two uppermost hands. */
  guardOf(name) {
    const { hands } = this.mech, h = hands.find((x) => x.name === name), o = this.names.parts.hips.at, side = h.shoulder[1] < 0 ? -1 : 1;
    const lead = (this.post.stagger >= 0) === (side > 0), r = h.reach, up = h.shoulder[2] - this.floor();
    return [h.shoulder[0] - o[0] + r * (lead ? 0.62 : 0.45), h.shoulder[1] - o[1] - side * r * 0.12, up + r * 0.1];
  }

  /** The trunk as a thick line, so that a hand that is sent through it goes round. */
  trunkCaps() {
    const { links } = this.mech.model, { hips, chest } = this.names.parts, body = links[0].body, upper = links[chest.piece]?.body ?? body;
    return [[body.toWorld(hips.at), upper.toWorld(chest.at), this.thick ??= this.depth()]];
  }

  depth() {
    const ys = this.mech.hands.map((h) => Math.abs(h.shoulder[1]));
    return 0.5 * Math.min(...(ys.length ? ys : [0.1]));
  }

  // ---- single joints ----------------------------------------------------------------------------

  /** name: a word of names.js. value: degrees, or [forwards, outwards, twist] where there are several. */
  joint(name, value, T, ease) {
    const list = this.names.joints[name], v = [].concat(value), kinds = { bend: 0, out: 1, twist: 2 };
    list.forEach((j) => {
      const deg = v[kinds[j.kind]] ?? (list.length === 1 ? v[0] : undefined);
      if (deg === undefined) return;
      let c = this.single.get(j.id);
      if (!c) { c = new Chan(1, () => [this.nowOf(j)]); c.j = j; c.x = [this.nowOf(j)]; this.single.set(j.id, c); }
      c.off = false;
      if (T > 0) c.to(() => [deg], T, ease); else c.track(() => [deg], 34);
    });
  }

  relaxJoint(name, T) {
    for (const j of this.names.joints[name] ?? []) { const c = this.single.get(j.id); if (c) { const deg = this.drawn(j); c.to(() => [deg], T); c.off = true; } }
  }

  relaxJoints(T) { for (const name of Object.keys(this.names.joints)) this.relaxJoint(name, T); }
  drawn(j) { return j.way * ((this.mech.q0?.[j.i - 1] ?? 0) + j.zero) * R2D; }
  nowOf(j) { return j.way * (this.mech.model.q[j.i - 1] + j.zero) * R2D; }

  singles(dt, want) {
    for (const [id, c] of this.single) {
      const deg = c.tick(dt)[0];
      if (c.off && c.t >= c.T) { this.single.delete(id); continue; }
      this.set(want, c.j, deg);
    }
  }

  set(want, j, deg) { (want.joints ??= {})[j.id] = toJoint(j, deg); }

  /** but: names of hands that are left as they are. */
  releaseAll(T = 0.45, but = null) {
    for (const g of [this.hips, this.spine, this.headC, this.hand, this.foot]) for (const [name, c] of Object.entries(g)) if (!but?.has(name)) c.release(T);
    this.relaxJoints(T);
    this.lookAway(T);
  }
}
export { add, norm };
