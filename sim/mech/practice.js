// Learning to get up, at the bench, for one body. The mech lies on the floor of a box of its own (the game's bodies, joints, floor and motors) and tries: it moves
// its limbs, looks where that has brought it, and goes on from the best places it has been to. What leads to its feet is kept as a row of moves; then it falls over
// a few times more, gets up by what it knows, and wherever that fails it looks for a way on from there. Nothing here knows a certain build: limbs, reach, stops
// and motors are read off the machine, and what is tried is what any limb can do: put a foot flat on the floor near its weight, a hand on the floor and press, swing.
//
//   const { ways, sides, up, of } = practise(robot, { seconds, tries, seed, box })
//
// ways: see ways.js. box: robot → a box with { box, machines, mechs, step() }; without one the light one (light.js), where nothing drives a wheel.
import { STEP, add, clamp, cross, dot, length, makeRandom, matMul, matTVec, matVec, mul, normalize, quatFromAxis, quatMul, quatToMat, sub } from '../world.js';
import { hull2, inside } from './ground.js';
import { about, pose, place } from './anatomy.js';
import { PRESETS } from '../../core/limits.js';
import { Bout } from '../index.js';
import { LONG, Lead, REST, Way, calm } from './ways.js';

const { PI, abs, cos, exp, floor, hypot, log, max, min, round, sin, sqrt } = Math;
export const TURN = { back: [[0, 1, 0], -PI / 2], front: [[0, 1, 0], PI / 2], left: [[1, 0, 0], -PI / 2], right: [[1, 0, 0], PI / 2], over: [[1, 0, 0], PI] };
const apart = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const WAYS26 = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].filter((z) => x || y || z).map((z) => [x, y, z])));
const UP = [0, 0, 1], UPRIGHT = ['stand', 'walk', 'roll', 'catch', 'balance', 'crawl', 'kneel'];

/** The body alone in its box: laid down, led, set back to where it was. */
export class Rig {
  /** lost: ids of links that have come off, with all that hangs on them. */
  constructor(robot, box = null, lost = []) {
    // the whole game, without damage: what it learns must hold there to the last volt, and a move that needs all of a drive goes otherwise when the pack gives way
    box ??= (r) => new Bout({ robots: [r], places: [{ x: 0, y: 0, heading: 0 }], brains: [null], limits: PRESETS['mech-small'], referee: false, tape: false, loose: false, hurtless: true, seconds: 1e6 });
    // a robot of its own to try on: a builder's own poses are not what it learns from, and what it learns is not told to anybody before it is over
    this.b = box({ ...robot, design: { ...robot.design, mech: { ...robot.design.mech, rise: undefined } }, ways: null, learned: null });
    this.machine = this.b.machines[0];
    const m = this.m = this.b.mechs[0].mech ?? this.b.mechs[0];
    // a machine that drives and holds no joint by itself has nothing to push itself up with: nothing to practise
    if (!m.limitsNow) { this.free(); throw Object.assign(new Error('no joint of it is held by a motor'), { nothing: true }); }
    if (lost.length) {
      const gone = new Set(lost), below = (l) => { for (let p = l; p; p = p.parent) if (gone.has(p.id)) return true; return false; };
      for (const l of this.machine.links) if (below(l) && !l.virtual) { if (gone.has(l.id)) this.machine.freeLink(l); l.body.rb.setEnabled(false); }
      m.look();
    }
    const { model } = m;
    this.b.mechs[0] = this;                                                    // the box asks this for orders, and this asks the balance or leads by itself
    m.limitsNow({});
    this.n = model.n;
    this.ids = model.links.slice(1).map((l) => l.link.id);
    this.lo = m.limits.map(([a]) => max(a, -PI) + 0.03); this.hi = m.limits.map(([, b]) => min(b, PI) - 0.03);
    this.has = m.motors.map(Boolean);
    this.rate = this.ids.map((id) => m.facts.joints[id]?.rate || 6);
    this.legs = m.legs.filter((l) => !l.wheel && !l.stump);
    this.rolls = m.under.rules ? m.under.rolls : [];
    // what it stands on: for each its lowest points in the room at this moment
    const on = (body, pts) => () => pts.map((p) => body.toWorld(p)), feet = this.rolls.length ? m.under.feet : this.legs;
    this.under = [...this.rolls.map((r) => () => { r.now(); return r.spots; }), ...feet.map((l) => on(model.links[l.piece].body, l.corners))];
    if (!this.under.length) this.under.push(on(model.links[0].body, m.under.skins.filter((s) => s.piece === 0).flatMap((s) => s.points.filter((p) => p[2] < m.under.low + 0.01))));
    this.limbs = [...m.legs.filter((l) => !l.stump).map((l) => ({ foot: true, sole: !l.wheel && l.corners.length > 2, chain: l.chain, piece: l.piece, at: l.home, reach: l.reach, wheel: !!l.wheel })), ...m.hands.map((h) => ({ foot: false, chain: h.chain, piece: h.piece, at: h.at, reach: h.reach }))];
    const used = new Set(this.limbs.flatMap((l) => l.chain));
    this.rest = model.links.map((_, i) => i).filter((i) => i > 0 && !used.has(i) && this.has[i - 1]);
    // the trunk with all that is no limb: a dozen of its outermost points, to see whether it still lies on the floor
    this.trunk = model.links.map((_, i) => i).filter((i) => !i || (!used.has(i) && !this.limbs.some((l) => { for (let k = i; k > 0; k = model.links[k].parent) if (l.chain.includes(k)) return true; return false; }))).map((i) => {
      const pts = [...model.links[i].body.items].flatMap((it) => it.hulls.flatMap((h) => { const out = []; for (let k = 0; k < h.points.length; k += 3) out.push([h.points[k], h.points[k + 1], h.points[k + 2]]); return out; }));
      return { body: model.links[i].body, pts: pts.length ? [...new Set(WAYS26.map((d) => pts.reduce((b, p) => (dot(p, d) > dot(b, d) ? p : b))))] : [] };
    });
    // the joint on the other side, and which way round it turns there
    const at = model.links.map((l) => l.at), ax = model.links.map((l) => l.axis), size = max(0.1, m.h0);
    this.twin = this.ids.map((_, i) => {
      const a = ax[i + 1], p = at[i + 1], d = [-a[0], a[1], -a[2]];
      if (abs(p[1]) < 0.01 * size && abs(a[1]) > 0.9) return null;
      for (let j = 0; j < this.n; j++) { const q = at[j + 1], c = dot(d, ax[j + 1]); if (j !== i && abs(p[0] - q[0]) < 0.04 * size && abs(p[1] + q[1]) < 0.04 * size && abs(p[2] - q[2]) < 0.04 * size && abs(c) > 0.95) return [j, Math.sign(c)]; }
      return null;
    });
    this.mates = this.limbs.map((l) => this.limbs.find((o) => o !== l && o.foot === l.foot && o.chain.length === l.chain.length && l.chain.every((i) => this.twin[i - 1] && o.chain.includes(this.twin[i - 1][0] + 1))) ?? null);
    this.lead = new Lead(m);
    this.led = false;
    this.count = 0;
    this.spent = 0;                                                            // s of the box
    this.last = Infinity;                                                      // when it stops looking, in s of the box
  }

  // ---- what the box asks of whoever drives
  get gyros() { return this.m.gyros; }
  get throttles() { return this.m.throttles; }
  get levers() { return this.m.levers; }
  get mode() { return this.m.mode; }
  shown() { return {}; }
  step(dt) {
    if (!this.led) return this.m.step(dt);
    if (this.count++ % 2 === 0) { const { machine, m } = this; m.model.links.forEach(({ link }, i) => { if (i) { m.model.q[i - 1] = machine.q[link.index]; m.model.w[i - 1] = machine.w[link.index]; } }); this.joints = this.lead.tick(2 * dt); }
    if (this.m.angled.length) { this.m.joints = this.joints; this.m.angles(dt); }               // servos that are told an angle
    return this.joints;
  }

  run(seconds) { const k = max(1, round(seconds / STEP)); this.spent += k * STEP; for (let i = 0; i < k; i++) this.b.step(); }
  free() { this.b.free?.(); }

  // ---- places
  save() {
    const { machine, lead } = this;
    return { bodies: machine.bodies.map((b) => [b.pos, b.quat, b.vel, b.ang]), spins: machine.bodies.flatMap((b) => b.spins.map((s) => [s.angle, s.w])), q: Float64Array.from(machine.q), goal: Float64Array.from(lead.goal), more: Float64Array.from(lead.more), inner: this.inner() };
  }
  /**
   * What its electrics and gears carry along from one step to the next (power.js, drivetrain.js): charge, warmth, current, the pull that is still in a gear. Without
   * it the same move from the same place goes otherwise after a tenth of a second already. power: that of another machine of the same build
   */
  inner(power = this.b.power?.[0]) {
    if (!power?.train) return new Float64Array(0);
    if (!this.keys || power !== this.keys.power) {
      const all = new Set(), numbers = (o) => Object.keys(o).filter((k) => typeof o[k] === 'number' || typeof o[k] === 'boolean'), add = (o, deep = 1) => { if (!o || typeof o !== 'object' || all.has(o)) return; all.add(o); if (deep) for (const k of ['node', 'heat', 'lump', 'via', 'b', 'g', 'part', 'branch', 'load', 'bridge', 'radio']) if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) add(o[k], deep + (k === 'node' || k === 'via' || k === 'b' ? 0 : -0.5)); };
      for (const x of power.train.rotors) x.cracked ??= 0;                                     // counted from the first crack on
      for (const list of [power.servos, power.motors, power.batteries, power.contacts, power.drivers, power.supplies, power.train.links, power.train.rotors, power.train.couplings]) for (const o of list ?? []) add(o);
      const keys = { power, list: [...all].map((o) => [o, numbers(o)]) };
      if (power !== this.b.power[0]) return Float64Array.from(keys.list.flatMap(([o, ks]) => ks.map((k) => o[k])));
      this.keys = keys;
    }
    return Float64Array.from(this.keys.list.flatMap(([o, ks]) => ks.map((k) => o[k])));
  }

  /** As it was. Without inner: as it was when it began, for a thousand tries must not empty the pack or cook the drives. */
within(inner = this.first) {
    if (this.first && inner?.length !== this.first.length) inner = this.first;
    if (!inner?.length) return;
    if (!this.keys) this.inner();
    const { train } = this.keys.power, was = this.gone;
    let n = 0;
    for (const [o, ks] of this.keys.list) for (const k of ks) { const x = inner[n++]; o[k] = typeof o[k] === 'boolean' ? !!x : x; }
    if (this.gone !== was) { train.sort(); train.dirty = false; }
  }
  /** How many of its drives are torn. Laid down anew with its limbs in one another a body tears them, and then nothing it tries tells anything: that must never stay. */
  get gone() { let n = 0; for (const c of this.b.power?.[0]?.train?.couplings ?? []) if (c.gone) n++; return n; }

  /** It has just been put somewhere: no step that it was in the middle of goes on. */
  still() { const { m } = this; m.gait = null; m.aim = null; for (const f of m.feet.values()) f.swing = null; }

  /**
   * Puts it where it was. The engine begins every step with the forces that the last one ended with, in joints and on the floor: after a jump they are those of another
   * place, and the first tenth of a second would go otherwise each time. So it takes a few steps there first, and is put back again after each.
   */
  load(s) {
    const { led } = this;
    this.put(s); this.led = true;
    for (let k = 0; k < 4; k++) { this.count = 0; this.lead.toward(Float64Array.from(s.goal), 1); this.b.step(); this.put(s); }
    this.led = led; this.count = 0;
  }

  put(s) {
    const { machine, lead } = this; this.still(); this.within(s.inner);
    machine.bodies.forEach((b, i) => b.place(...s.bodies[i]));
    let k = 0;
    for (const b of machine.bodies) for (const x of b.spins) [x.angle, x.w] = s.spins[k++];
    machine.q.set(s.q); machine.readMotion();
    if (this.b.contacts) this.b.contacts.held = new Map();
    lead.goal = Float64Array.from(s.goal); lead.more = Float64Array.from(s.more);
    this.m.model.read();
  }

  /** Set down with its trunk turned like that, just over the floor, joints at q, and left alone until it lies: joints held softly as a mech holds them that has fallen. */
  lay(turn, { q = null, drop = 0.004, spin = [0, 0, 0], wait = 0.9 } = {}) {
    const { machine, m, lead } = this, { model } = m, P = pose(model, q ?? new Float64Array(this.n)), R = quatToMat(turn);
    let low = Infinity;
    model.links.forEach(({ body }, i) => { for (const it of body.items) for (const h of it.hulls) for (let k = 0; k < h.points.length; k += 3) low = min(low, matVec(R, place(P[i], [h.points[k], h.points[k + 1], h.points[k + 2]]))[2]); });
    machine.q.fill(0);
    model.links.forEach(({ link, body }, i) => { let t = turn; const path = []; for (let k = i; k > 0; k = model.links[k].parent) path.unshift(k); for (const k of path) t = quatMul(t, quatFromAxis(model.links[k].axis, q ? q[k - 1] : 0)); body.place(add(matVec(R, P[i].d), [0, 0, drop - low]), t, [0, 0, 0], spin); if (i && q) machine.q[link.index] = q[i - 1]; });
    if (this.b.contacts) this.b.contacts.held = new Map();
    machine.readMotion(); model.read();
    m.mode = 'down'; m.rise = null; m.want = {}; m.goal = null; m.tilted = 1; if (m.under.rules) m.under.rising = null;
    this.led = false; this.still(); this.first ??= this.inner(); this.within();
    this.run(wait);
    if (this.gone) { this.within(); model.read(); }                                            // torn by how it was put there, not by what it did
    lead.goal = Float64Array.from(model.q); lead.more = new Float64Array(this.n);
  }

  /** Puts it as that other machine of the same build lies at this moment, in the middle of its own box. */
  like(other, power = null) {
    const { machine, m, lead } = this, [x, y] = other.frame.pos;
    machine.links.forEach((l, i) => { const b = other.links[i].body; if (!l.virtual) l.body.place([b.pos[0] - x, b.pos[1] - y, b.pos[2]], b.quat, b.vel, b.ang); });
    machine.q.set(other.q); machine.readMotion(); m.model.read();
    if (this.b.contacts) this.b.contacts.held = new Map();
    this.led = false; this.still(); this.inner(); const theirs = power?.train ? this.inner(power) : null; if (theirs?.length === this.inner().length) this.within(theirs); lead.fresh();
    this.load(this.save());
  }

  /** How it lies, and how far that is from standing. */
  see() {
    const { m } = this, { model } = m;
    model.read();
    const f = model.links[0].body, up = [f.rot[6], f.rot[7], f.rot[8]], { com } = model;
    let mid = [0, 0], down = 0, flat = 0, n = 0;
    const pts = [];
    for (const u of this.under) {
      const w = u(), low = min(...w.map((p) => p[2])), high = max(...w.map((p) => p[2]));
      const c = [0, 1].map((a) => w.reduce((s, p) => s + p[a], 0) / w.length);
      mid = [mid[0] + c[0], mid[1] + c[1]]; n++;
      down += exp(-max(0, low) / (0.12 * m.h0)); flat += exp(-(high + low) / (0.12 * m.h0));
      if (high < 0.02) pts.push(...w);
    }
    mid = [mid[0] / n, mid[1] / n]; down /= n; flat /= n;
    const off = hypot(com[0] - mid[0], com[1] - mid[1]) / m.h0, high = com[2] / m.h0, still = hypot(...f.ang) + length(model.vel) / m.h0;
    const a = (1 + up[2]) / 2, near = exp(-((off / 0.55) ** 2)), hull = hull2(pts.map((p) => [p[0], p[1]])), w = sqrt(9.81 / max(0.05, com[2])), over = hull.length > 2 ? inside(hull, [com[0] + model.vel[0] / w, com[1] + model.vel[1] / w]) : -1;
    const clear = max(0, min(...this.trunk.flatMap((t) => t.pts.map((p) => t.body.toWorld(p)[2])))) / m.h0;
    // on its feet with its seat up and its head still down it is well on the way, though its trunk stands the wrong way round
    const b = max(a, min(0.75, high));
    const worth = this.rolls.length || !this.legs.length ? 2 * a + a * down + 0.3 * min(1, high) : 0.7 * a + 0.2 * b + 0.5 * b * down + 1.6 * b * flat * near + 0.4 * near * b + 0.5 * min(1, high) + min(0.8, 3 * clear) * (0.3 + 0.7 * b);
    return { up, high, off, down, flat, near, clear, over, still, worth: worth - 0.03 * min(4, still), cell: [round(2.5 * up[0]), round(2.5 * up[1]), round(2.5 * up[2]), min(8, round(high / 0.14)), min(5, round(off / 0.22)), round(1.5 * flat)].join() };
  }

  /** Can the balance do the rest from here? Lets it try. → s it took, or 0 */
  stands(see) {
    const { m } = this, feet = this.legs.length && !this.rolls.length;
    // it may stand on its toes or its heels and still tip: the balance is good at that
    if (feet ? see.up[2] < 0.55 || see.high < 0.55 || see.off > 0.35 || see.flat < 0.2 || (see.over < -0.02 && see.high < 0.7) : see.up[2] < (this.legs.length || this.rolls.length ? 0.86 : 0.7)) return 0;
    m.takeOver();
    this.led = false;
    for (let t = 0, calm = 0; t < 1.5; t += 0.05) {
      this.run(0.05);
      if (!UPRIGHT.includes(m.mode) || m.up < 0.4) return 0;
      calm = m.up > 0.97 && m.mode === 'stand' && hypot(...m.model.links[0].body.ang) < 0.3 ? calm + 1 : 0;
      if (calm > 8) break;
    }
    return m.up > 0.92 && hypot(...m.model.links[0].body.ang) < 1 ? 1.5 : 0;
  }

  /**
   * One move. drive: -1 … 1 for what rolls on the left and on the right. After it the body is given a moment to lie still: what rolls and slides comes to rest in
   * the same place however it began, so the next move begins as it did at the bench. on: no such moment, the next move uses the swing.
   * → how fast the body went at most: 1 is what it has when it has fallen half its height
   */
  move(to, T, drive = null, on = false, over = false) {
    const { machine: { frame }, m: { h0 } } = this, w = sqrt(9.81 * h0);
    let fast = 0;
    const { gone } = this;
    this.lead.toward(to, T, drive, over); this.led = true; this.count = 0;
    for (let t = T; t > 1e-6; t -= 0.05) { this.run(min(t, 0.05)); fast = max(fast, length(frame.vel) / w, (0.5 * length(frame.ang) * h0) / w); }
    if (!on) this.settle();
    this.led = false;
    return this.gone > gone ? Infinity : fast;                                                 // it has torn a drive: no way for anybody
  }

  /** The joints hold where they were sent until the body lies still, or REST is over. */
  settle() { this.led = true; for (let t = 0; t < (this.lead.over ? LONG : REST) - 1e-6; t += 0.05) { this.m.model.read(); if (calm(this.m) && this.lead.there()) break; this.run(0.05); } this.led = false; }

  // ---- what could be tried

  /** Joint angles that bring the end of a limb to a place in the room, flat on the floor if it is a foot, with the trunk at f: where it is, or where it is to go. */
  reach(limb, q, to, flat, f = this.m.model.links[0].body) {
    const { model } = this.m, goal = f.toLocal(to), n = f.dirToLocal(UP), { chain } = limb, k = chain.length, x = Float64Array.from(q);
    for (let round = 0; round < 12; round++) {
      let R = [1, 0, 0, 0, 1, 0, 0, 0, 1], d = [0, 0, 0];
      const ax = [], o = [];
      // whatever lies between the trunk and the first joint of the limb (a waist) stays as it is
      const path = []; for (let i = limb.piece; i > 0; i = model.links[i].parent) path.unshift(i);
      for (const i of path) { const l = model.links[i], a = matVec(R, l.axis), p = add(matVec(R, l.at), d); if (chain.includes(i)) { ax.push(a); o.push(p); } R = matMul(R, about(l.axis, x[i - 1])); d = sub(p, matVec(R, l.at)); }
      const at = add(matVec(R, limb.at), d), e = sub(goal, at), tilt = flat ? cross(matVec(R, UP), n) : null;
      const A = new Float64Array(k * k), b = new Float64Array(k), rows = (J, err, w) => { for (let i = 0; i < k; i++) { b[i] += w * J[i] * err; for (let j = 0; j < k; j++) A[i * k + j] += w * J[i] * J[j]; } };
      const J = ax.map((a, i) => cross(a, sub(at, o[i])));
      for (let a = 0; a < 3; a++) rows(J.map((v) => v[a]), e[a], 1);
      if (tilt) for (let a = 0; a < 3; a++) rows(ax.map((v) => v[a]), tilt[a], 0.03 * limb.reach);
      for (let i = 0; i < k; i++) A[i * k + i] += 2e-3 * limb.reach ** 2;
      solve(A, b, k);
      chain.forEach((i, j) => { x[i - 1] = clamp(x[i - 1] + clamp(b[j], -0.5, 0.5), this.lo[i - 1], this.hi[i - 1]); });
      if (length(e) < 0.004 && round > 3) break;
    }
    return x;
  }

  /**
   * Joint angles with the feet on the floor, the weight `high` over it and `ahead` of the middle of the feet, the trunk leaning forward by `lean` (all in parts of
   * its height, and radians), hands stretched out to balance. null: its joints do not go there.
   */
  posture({ high, lean, ahead = 0, wide = 1 }) {
    const { m } = this, { model } = m, { h0 } = m, feet = this.limbs.filter((l) => l.foot && !l.wheel), arms = this.limbs.filter((l) => !l.foot), low = min(...feet.map((l) => l.at[2]));
    if (feet.length < 2) return null;
    const mid = [0, 1].map((k) => feet.reduce((s, l) => s + l.at[k], 0) / feet.length), R = about([0, 1, 0], lean), spots = feet.map((l) => [l.at[0], wide * l.at[1], 0]), goal = [mid[0] + ahead * h0, 0, high * h0], q = Float64Array.from(m.q0);
    const put = (l, at, sole, f) => { const x = this.reach(l, q, at, sole, f); for (const j of l.chain) q[j - 1] = x[j - 1]; };
    let P = [0, 0, high * h0 - low];
    for (let k = 0; k < 8; k++) {
      const f = { toLocal: (x) => matTVec(R, sub(x, P)), dirToLocal: (d) => matTVec(R, d) };
      if (k === 0) for (const l of arms) { const s = add(matVec(R, model.links[l.chain[0]].at), P); put(l, [s[0] + 0.8 * l.reach, s[1], s[2] - 0.2 * l.reach], false, f); }
      feet.forEach((l, i) => put(l, spots[i], l.sole, f));
      const all = pose(model, q), room = (i, p) => add(matVec(R, place(all[i], p)), P), c = add(matVec(R, mul(all.reduce((s, A, i) => add(s, mul(place(A, model.links[i].body.comLocal), model.links[i].body.mass)), [0, 0, 0]), 1 / model.mass)), P);
      const miss = max(...feet.map((l, i) => length(sub(room(l.piece, l.at), spots[i])) / h0 + (l.sole ? 0.5 * (1 - matVec(R, matVec(all[l.piece].R, UP))[2]) : 0)));
      if (k > 4 && miss < 0.03 && hypot(c[0] - goal[0], c[1] - goal[1], c[2] - goal[2]) < 0.04 * h0) return { q, high: c[2] / h0, lean, ahead };
      P = add(P, mul(sub(goal, c), 0.9));
    }
    return null;
  }

  /** Crouches in which it can stay, with nothing but its feet on the floor. From one of these the balance stands up, so this is where a body with feet wants to get to. */
  crouches() {
    if (this.deep) return this.deep;
    this.deep = [];
    for (const high of [0.9, 0.8, 0.7, 0.6, 0.5, 0.42]) for (const lean of this.limbs.filter((l) => l.foot).length > 2 ? [0] : [0, 0.3, 0.6, 0.9, 1.2, 1.5]) for (const wide of [1, 1.6]) { const p = this.posture({ high, lean, wide }); if (p) this.deep.push(p); }
    return this.deep;
  }

  /** Put into such a posture, and held there. */
  into({ q, lean }) { this.lay(quatFromAxis([0, 1, 0], lean), { q, wait: STEP }); this.lead.goal = Float64Array.from(q); this.move(q, 0.35); if (this.gone) this.within(); }
}

function solve(A, b, n) {
  for (let j = 0; j < n; j++) {
    let d = A[j * n + j];
    for (let k = 0; k < j; k++) d -= A[j * n + k] ** 2;
    d = sqrt(max(d, 1e-12)); A[j * n + j] = d;
    for (let i = j + 1; i < n; i++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; A[i * n + j] = s / d; }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; }
}

/** Looks for a way up from where the body lies now. */
export class Search {
  /** toward: places as a way has them. Then it does not look for a way up but for one of these: over onto the side from which it does get up */
  constructor(rig, random, { ways = [], practice = null, toward = null } = {}) {
    this.rig = rig; this.random = random; this.practice = practice; this.toward = toward;
    this.cells = new Map(); this.tries = 0; this.best = null;
    this.learn(ways);
    this.keep({ s: rig.save(), see: rig.see(), to: null, T: 0, from: null, t: 0, n: 0, fast: 0, wild: 0 });
  }

  /** What was found in an earlier hour. */
  goOn({ cells, tries }) { this.cells = cells; this.tries = tries; this.best = [...cells.values()].reduce((a, b) => (b.worth > a.worth ? b : a)); this.learn(this.ways); this.ask = [...cells.values()].filter((x) => x.see.high > 0.55 && x.see.off < 0.35 && x.n).sort((a, b) => a.worth - b.worth); }

  /** Places from which a way is known already: getting there is enough. */
  learn(ways) {
    this.ways = ways;
    const { ids } = this.rig;
    // the beginning of a way that did not get it up from here is worth nothing yet, its end nearly all
    this.known = ways.flatMap((w) => w.row.slice(0, -1).map((p, k) => ({ row: w.row, p, k, w: w.sure ? 1 : k / (w.row.length - 1), q: ids.map((id) => p.q[id] ?? null) })));
    this.best = null;
    for (const x of this.cells?.values() ?? []) { x.worth = this.value(x); if (!this.best || x.worth > this.best.worth) this.best = x; }
  }

  /** How far a place is from one it knows the way from: turned, high, joints. */
  gap(g, x) { let d = 0, n = 0; x.q ??= this.rig.m.model.links.slice(1).map(({ link }) => x.s.q[link.index]); x.q.forEach((q, i) => { if (g.q[i] !== null) { d += min(1.2, abs(g.q[i] - q)); n++; } }); return apart(g.p.up, x.see.up) + 0.8 * abs(g.p.high - x.see.high) + (0.45 * d) / max(1, n); }

  away(x) { return min(...this.toward.map((p) => apart(p.up, x.see.up) + 0.3 * abs(p.high - x.see.high))); }

  // A better pose can replace the fall in the same cell. Every path still begins at that fall,
  // including the paths restored by goOn after a break in practice.
  get origin() {
    let x = this.best;
    while (x.from) x = x.from;
    return x;
  }

  /** A way that does not quite do from here shows the direction all the same: gone through move by move, each with its rest, and every place on it is kept. */
  follow(row, swing = false) {
    const { rig, practice } = this;
    let x = this.origin;
    if (!x || apart(row[0].up, x.see.up) > 0.7) return null;
    rig.load(x.s);
    for (const p of row.slice(1)) {
      const on = swing && !!p.on, to = practice.goal(p.to), fast = rig.move(to, p.T, p.drive ?? null, on, !!p.over), see = rig.see();
      this.tries++;
      if (fast > 1.6 || apart(p.up, see.up) > 0.9) return null;
      x = { s: rig.save(), see, to, T: p.T, drive: p.drive ?? null, on, over: !!p.over, fast, wild: x.wild + max(0, fast - 0.6), from: x, t: x.t + p.T, n: x.n + 1 };
      if (rig.stands(see)) return x;
      this.keep(x);
    }
    return null;
  }

  /** What a place is worth: how far up it is, how near to a place from which the way is known, and how it came there. */
  value(x) {
    if (this.toward) return 3 - 2 * this.away(x) - 0.06 * x.t - 0.04 * x.n - 0.2 * x.wild;
    let near = 0; for (const g of this.known) near = max(near, g.w * exp(-this.gap(g, x) / 0.4));
    return x.see.worth + 1.5 * near - 0.06 * x.t - 0.04 * x.n - 0.2 * x.wild;
  }

  gauss() { const { random } = this; return sqrt(-2 * log(random() + 1e-12)) * cos(2 * PI * random()); }

  keep(x) {
    const old = this.cells.get(x.see.cell);
    x.worth = this.value(x);
    x.seen = old?.seen ?? 0; x.asked = old?.asked ?? 0;
    if (old && old.worth >= x.worth) return old;
    this.cells.set(x.see.cell, x);
    if (!this.best || x.worth > this.best.worth) this.best = x;
    return x;
  }

  pick() {
    const all = [...this.cells.values()], top = this.best.worth, w = all.map((x) => (exp(3.5 * (x.worth - top)) + 0.02) / sqrt(1 + x.seen));
    let r = this.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < all.length; i++) if ((r -= w[i]) <= 0) return all[i];
    return all.at(-1);
  }

  /** Something to try from there. */
  idea(x) {
    const { rig, random } = this, { m, lo, hi } = rig, g = Float64Array.from(x.s.goal), r = random(), deep = rig.crouches(), near = x.see.flat > 0.5 && x.see.up[2] > 0.4;
    let to = null;
    if (this.known.length && random() < 0.3) { let most = 0; for (const k of this.known) { const w = -log(random() + 1e-12) / exp(-5 * this.gap(k, x)); if (!to || w < most) { to = k; most = w; } } }
    if (to && apart(to.p.up, x.see.up) < 1.1) rig.ids.forEach((id, i) => { if (id in to.p.q) g[i] = clamp(to.p.q[id], lo[i], hi[i]); });                        // as it was at a place from which it knows the way
    else if (r < 0.03) g.set(m.q0); else if (r < (near ? 0.25 : 0.06) && deep.length) this.crouch(g, deep, x);
    else if (r < (near ? 0.32 : 0.15) && x.from) for (let i = 0; i < g.length; i++) g[i] = clamp(g[i] + (g[i] - x.from.s.goal[i]) * (0.3 + random()), lo[i], hi[i]);      // on in the same direction: a swing
    else if (r < 0.55 && rig.legs.length) this.push(g); else this.limbs(g);
    if (this.near && random() < 0.4) rig.ids.forEach((id, i) => { g[i] = clamp(this.near[id] + 0.25 * this.gauss() * (random() < 0.4), lo[i], hi[i]); });
    let T = 0.12;
    for (let i = 0; i < g.length; i++) if (rig.has[i]) T = max(T, (1.5 * abs(g[i] - x.s.goal[i])) / (0.85 * rig.rate[i]));
    T = clamp(T * (1.1 + 1.6 * random() ** 1.5) + 0.3 * random() ** 2, 0.45 * sqrt(rig.m.h0), 1.4);
    const drive = rig.rolls.length && random() < 0.4 ? (random() < 0.7 ? Array(2).fill(random() < 0.5 ? 1 : -1) : [random() < 0.5 ? 1 : -1, random() < 0.5 ? 1 : -1]) : null;
    return tuned({ to: g, T, drive });
  }

  /** Into one of the crouches it can stay in, rather one about as deep as it is now. What its arms do meanwhile: along, or they go on pressing. */
  crouch(g, deep, x) {
    const { rig, random } = this, off = deep.map((d) => exp(-(((d.high - x.see.high) / 0.15) ** 2)) + 0.05);
    let r = random() * off.reduce((a, b) => a + b, 0), k = 0;
    while (k < deep.length - 1 && (r -= off[k]) > 0) k++;
    const old = random() < 0.5 ? Float64Array.from(g) : null;
    g.set(deep[k].q);
    if (old) for (const l of rig.limbs) if (!l.foot) for (const j of l.chain) g[j - 1] = old[j - 1];
  }

  /**
   * The trunk is to go somewhere, turned further up, over the feet, higher, or over on its side, and the limbs take it there: each foot stays flat where it stands, or
   * goes to the floor below its hip; hands press on the floor below their shoulders or go along.
   */
  push(g, down = false) {
    const { rig, random } = this, { m, limbs, rest, lo, hi } = rig, { model } = m, f = model.links[0].body, R = f.rot, c = model.com, h0 = m.h0, own = [R[2], R[5], R[8]];
    const noise = (s) => s * this.gauss(), rolls = random() < 0.2, feet = limbs.filter((x) => x.foot && !x.wheel), at = feet.map((x) => model.links[x.piece].body.toWorld(x.at)), keep = at.map((p) => p[2] < 0.12 * h0 && random() < 0.75);
    const spots = keep.some(Boolean) ? at.filter((_, i) => keep[i]) : at, mid = [0, 1].map((k) => (keep.some(Boolean) ? spots.reduce((s, p) => s + p[k], 0) / spots.length : c[k])), share = random();
    // turned up by some of what is missing, leaning over to where the feet are if the weight is not there yet; or rolled about the way its head points
    const lean = random() < 0.5 ? 0.9 * random() : 0, to = [mid[0] - c[0], mid[1] - c[1]], d = hypot(...to), aim = d > 0.05 * h0 ? [(to[0] / d) * sin(lean), (to[1] / d) * sin(lean), cos(lean)] : UP, over = cross(own, aim), l = length(over);
    let Q = rolls ? about(normalize([own[0], own[1], own[2] + 1e-6]), (random() < 0.5 ? -1 : 1) * (0.5 + 1.3 * random())) : about(l > 1e-3 ? mul(over, 1 / l) : [0, 1, 0], Math.acos(clamp(dot(own, aim), -1, 1)) * 1.1 * random());
    if (down) Q = about(normalize([this.gauss(), 1.6 * this.gauss(), 0.3 * this.gauss()]), 0.9 * random());                // lets itself down: leaning any way
    Q = matMul(about([1, 0, 0], noise(0.12)), matMul(about([0, 1, 0], noise(0.12)), Q));
    const turned = matMul(Q, R);
    const com = down ? [c[0] + noise(0.2 * h0), c[1] + noise(0.1 * h0), c[2] * (1 - 0.5 * random())] : [c[0] + share * (mid[0] - c[0]) + noise(0.08 * h0), c[1] + share * (mid[1] - c[1]) + noise(0.08 * h0), c[2] + (h0 - c[2]) * (random() < 0.3 ? 1 : random() * 0.8)], pos = sub(com, matVec(Q, sub(c, f.pos)));
    const frame = { toLocal: (p) => matTVec(turned, sub(p, pos)), dirToLocal: (d) => matTVec(turned, d) }, room = (p) => add(matVec(turned, p), pos), press = random() < (down ? 0.85 : 0.6);
    for (const limb of limbs) {
      const k = feet.indexOf(limb), root = room(model.links[limb.chain[0]].at), here = model.links[limb.piece].body.toWorld(limb.at);
      if (!limb.foot && !press) { if (random() < 0.5) for (const j of limb.chain) g[j - 1] = clamp(g[j - 1] + noise(0.7), lo[j - 1], hi[j - 1]); continue; }
      const stays = k >= 0 ? keep[k] : here[2] < 0.1 * h0 && random() < 0.6, to = stays ? [here[0], here[1], 0] : [root[0] + noise(0.12 * h0), root[1] + noise(0.12 * h0), 0], q = rig.reach(limb, g, to, limb.sole && !(down && random() < 0.4), frame);
      for (const j of limb.chain) g[j - 1] = q[j - 1];
    }
    for (const j of rest) if (random() < 0.3) g[j - 1] = clamp(random() < 0.5 ? 0 : g[j - 1] + noise(0.5), lo[j - 1], hi[j - 1]);
  }

  /** One limb, a pair or all of them: to the floor near its weight, through the floor so that it presses, or anywhere. */
  limbs(g) {
    const { rig, random } = this, { m, limbs, mates, twin, lo, hi } = rig, { model } = m, f = model.links[0].body, c = model.com, both = random() < 0.65, all = random() < 0.45, one = floor(random() * limbs.length), done = new Set();
    limbs.forEach((limb, i) => {
      if (done.has(limb) || (!all && i !== one && !(both && mates[i] === limbs[one]))) return;
      const mate = both ? mates[i] : null, u = random();
      done.add(limb);
      if (u < 0.2 && all) return;
      if (u < 0.55) {
        const a = 2 * PI * random(), d = (limb.foot ? 0.7 : 1.1) * limb.reach * sqrt(random()), z = random() < 0.35 ? 0.01 : -random() * (limb.foot ? 0.8 : 0.6) * limb.reach;
        const spot = limb.foot ? c : f.toWorld(model.links[limb.chain[0]].at), q = rig.reach(limb, g, [spot[0] + d * cos(a), spot[1] + d * sin(a), z], limb.sole);
        for (const j of limb.chain) g[j - 1] = q[j - 1];
      } else for (const j of limb.chain) {
        const k = j - 1, v = random();
        if (v < 0.2) continue;
        g[k] = clamp(v < 0.65 ? g[k] + 0.6 * this.gauss() : v < 0.8 ? (random() < 0.5 ? lo[k] : hi[k]) : lo[k] + random() * (hi[k] - lo[k]), lo[k], hi[k]);
      }
      if (mate) { done.add(mate); for (const j of limb.chain) { const [k, s] = twin[j - 1]; g[k] = clamp(s * g[j - 1], lo[k], hi[k]); } }
    });
    for (const j of rig.rest) if (random() < 0.35) g[j - 1] = clamp(random() < 0.4 ? 0 : g[j - 1] + 0.7 * this.gauss(), lo[j - 1], hi[j - 1]);
  }

  /** The move that led to a good place once more, a little different: harder, softer, one joint further. Both sides alike more often than not. */
  vary(y) {
    const { rig, random } = this, { lo, hi, twin, has } = rig, g = Float64Array.from(y.to), s = [0.08, 0.2, 0.45][floor(3 * random())], both = random() < 0.7, start = y.from.s.goal;
    for (let i = 0; i < g.length; i++) {
      if (!has[i] || random() > 0.35) continue;
      const d = s * this.gauss();
      g[i] = clamp(g[i] + d, lo[i], hi[i]);
      if (both && twin[i]) { const [k, way] = twin[i]; g[k] = clamp(g[k] + way * d, lo[k], hi[k]); }
    }
    let T = 0.12;
    for (let i = 0; i < g.length; i++) if (has[i]) T = max(T, (1.5 * abs(g[i] - start[i])) / (0.85 * rig.rate[i]));
    return tuned({ to: g, T: clamp(max(T, y.T * (0.65 + 0.8 * random())), 0.45 * sqrt(rig.m.h0), 1.4), drive: y.drive ?? null });
  }

  /** So many tries. → the last place of a way that ends on its feet, or null */
  look(tries, until = Infinity) {
    const { rig } = this;
    while (this.ask?.length && performance.now() < until) { const x = this.ask.pop(); rig.load(x.s); this.tries++; if (rig.stands(rig.see())) return x; }
    while (this.hints?.length && performance.now() < until && rig.spent < rig.last) { const row = this.hints.shift(), end = (row.some((p) => p.on) && this.follow(row, true)) || this.follow(row); if (end) return end; }
    for (const end = this.tries + tries; this.tries < end && performance.now() < until && rig.spent < rig.last;) {
      const good = this.pick(), again = good.from && this.random() < 0.4, x = again ? good.from : good;
      good.seen++; this.tries++;
      rig.load(x.s);
      const { to, T, drive } = again ? this.vary(good) : this.idea(x), fast = rig.move(to, T, drive, true);
      if (fast > 1.6) continue;                                                                // it threw itself about: nobody gets up like that, and it never lands twice the same
      const node = (on) => ({ s: rig.save(), see: rig.see(), to, T, drive, on, fast, wild: x.wild + max(0, fast - 0.6), from: x, t: x.t + T, n: x.n + 1 }), swung = node(true);
      if (swung.see.high > 0.6 && !rig.m.crawls && rig.stands(swung.see) && this.same(swung)) return swung;        // the balance takes it as it comes up
      // Every second move is a swing: what comes next begins while the body still goes. The others give it a moment to lie still, and go the same way every time
      let made = swung;
      if (this.random() < 0.5 || (this.toward && this.away(swung) < 0.6)) { rig.load(swung.s); rig.settle(); made = node(false); }
      const y = this.keep(made);
      if (y !== made) continue;                                                                // it has been there already, and came by a better way
      if (y.asked >= 3) continue;
      y.asked++;
      // What looks good must go like that once more, from lying a hair otherwise. A way of moves that do holds, one that hangs on luck does not
      if (!this.toward && !y.on && y.worth > this.best.worth - 0.6 && !this.same(y)) { y.wild += 3; y.asked = 3; y.worth = this.value(y); if (this.best === y) for (const x of this.cells.values()) if (x.worth > this.best.worth) this.best = x; continue; }
      if (this.toward ? !y.on && this.away(y) < 0.3 : rig.stands(y.see)) return y;
      if (this.toward) continue;
      const end = this.joins(y);
      if (end) return end;
    }
    return null;
  }

  /** Does it come to the same place once more, from the last place in which it lay still? */
  same(y) {
    const { rig } = this, list = [y];
    while (list[0].from?.from && list[0].from.on) list.unshift(list[0].from);
    const from = list[0].from;
    if (!from) return true;
    rig.load(from.s); rig.lead.toward(Float64Array.from(from.s.goal), 0.1); rig.led = true; rig.run(0.1);
    for (const x of list) rig.move(x.to, x.T, x.drive ?? null, x.on, !!x.over);
    this.tries += list.length;
    const see = rig.see();
    return rig.stands(y.see) ? rig.stands(see) : apart(see.up, y.see.up) < 0.3 && abs(see.high - y.see.high) < 0.1;
  }

  /** Is it near a place from which it knows the way? Then on along that one. */
  joins(y) {
    const { rig, practice } = this, near = this.known.map((g) => ({ g, off: this.gap(g, y) })).filter((x) => x.off < 0.35).sort((a, b) => a.off - b.off);
    for (const { g } of near.filter((x, i) => near.findIndex((o) => o.g.row === x.g.row) === i).slice(0, 2)) {
      rig.load(y.s); this.tries += (g.row.length - g.k) >> 1;
      const end = practice.replay(g.row.slice(g.k), y, true);
      if (end) return end;
    }
    return null;
  }

  static row(end) { const out = []; for (let x = end; x; x = x.from) out.unshift(x); return out; }
}

/**
 * From above: it lets itself down from standing, bit by bit, and finds the way back up from every place it comes to. What goes slowly goes back the same way, so
 * most of them cost a try or two; and whoever comes up from the floor then only has to reach one of these places.
 */
export class Descent {
  constructor(practice, old = null) {
    const { rig, random } = this.practice = practice, begin = [...rig.crouches(), { q: rig.m.q0, lean: 0 }];
    this.hand = new Search(rig, random); this.cells = old?.cells ?? new Map(); this.tries = old?.tries ?? 0;
    if (old) return;
    for (const p of begin) { rig.into(p); const s = rig.save(), see = rig.see(); if (!this.cells.has(see.cell) && rig.stands(see)) this.cells.set(see.cell, { s, see, seen: 0, row: null }); }
  }

  /** The places it knows a way up from, those that lie lowest last. */
  get rows() { return [...this.cells.values()].filter((x) => x.row).sort((a, b) => b.see.worth - a.see.worth); }

  look(tries, until) {
    const { practice, practice: { rig, random }, hand } = this;
    for (const end = this.tries + tries; this.cells.size && this.tries < end && performance.now() < until;) {
      const all = [...this.cells.values()], w = all.map((x) => exp(-1.2 * x.see.worth) / (1 + x.seen));
      let r = random() * w.reduce((a, b) => a + b, 0), x = all.at(-1);
      for (let i = 0; i < all.length; i++) if ((r -= w[i]) <= 0) { x = all[i]; break; }
      x.seen++; this.tries++;
      rig.load(x.s);
      const g = Float64Array.from(x.s.goal);
      if (random() < 0.7 && rig.legs.length) hand.push(g, true); else hand.limbs(g);
      let T = 0.3;
      for (let i = 0; i < g.length; i++) if (rig.has[i]) T = max(T, (2.5 * abs(g[i] - x.s.goal[i])) / (0.85 * rig.rate[i]));
      const fast = rig.move(g, min(1.6, T));
      if (fast > 0.7) continue;                                                                // that was a fall, there is no way back from it
      const see = rig.see(), old = this.cells.get(see.cell);
      if (old || see.still > 1 || see.worth > x.see.worth + 0.15) continue;
      const s = rig.save(), here = { s, see, to: null, T: 0, from: null, t: 0, n: 0, fast: 0, wild: 0 };
      let up = null;
      if (rig.stands(see)) { this.cells.set(see.cell, { s, see, seen: 0, row: null }); continue; }
      const on = x.row ? practice.plain(x.row).slice(1) : [], back = practice.name(x.s.goal);
      for (const t of [T, 0.55 * T, 1.5 * T]) { rig.load(s); this.tries++; up = practice.replay([null, { to: back, T: clamp(t, 0.15, 1.6) }, ...on], here); if (up) break; }
      if (!up) { rig.load(s); const search = new Search(rig, random, { ways: [], practice }); if (x.row) search.learn([{ row: x.row.map((y) => practice.place(y)) }]); search.near = back; up = search.look(12, until); this.tries += search.tries; }
      if (up) this.cells.set(see.cell, { s, see, seen: 0, row: Search.row(up) });
    }
  }
}

const r3 = (x) => round(x * 1000) / 1000;
/** A move as it is written down (learn.js): angles to a hundredth, its time in steps of a twentieth of a second. What is tried is then to the tick what is played. */
const tuned = (y) => ({ ...y, to: y.to.map((x) => round(100 * x) / 100), T: max(0.15, round(20 * y.T) / 20) });

/** What a body has learned, and the practising of it. */
export class Practice {
  /** note(line): told what it is at. */
  constructor(robot, { seed = 1, box, lost, until = Infinity, note = () => {} } = {}) {
    this.robot = robot; this.random = makeRandom(seed); this.rig = new Rig(robot, box, lost); this.until = until; this.note = note;
    this.ways = []; this.sides = {}; this.tries = 0;
  }

  /** On that side as it was drawn, or as a fall leaves it: a little askew, limbs anywhere, still turning. */
  lay(side, wild = 0) {
    const { rig, random } = this, r = () => 2 * random() - 1, tip = normalize([r(), r(), 0.3 * r()]);
    const turn = quatMul(quatFromAxis(UP, wild ? PI * r() : 0), quatMul(quatFromAxis(tip, 0.35 * wild * r()), quatFromAxis(...TURN[side])));
    const q = wild ? Float64Array.from(rig.m.q0, (x, i) => (rig.has[i] ? clamp(x + 0.6 * wild * r(), rig.lo[i], rig.hi[i]) : 0)) : null;
    rig.lay(turn, { q, drop: 0.004 + 0.06 * wild * random(), spin: wild ? [1.5 * wild * r(), 1.5 * wild * r(), 0] : undefined });
  }

  /** The floor is never the same twice: how often does this way get it up when it is led blindly, from lying there a little otherwise each time? Sets w.holds, 0…1 */
  prove(w, tries = 4) {
    const { rig, ways } = this, { up } = w.row[0];
    this.lies ??= Object.fromEntries(Object.keys(TURN).map((side) => { this.lay(side); return [side, rig.see().up]; }));
    const side = Object.keys(this.lies).reduce((a, b) => (apart(this.lies[b], up) < apart(this.lies[a], up) - 0.05 ? b : a));
    let good = 0, of = 0;
    this.ways = [w];
    for (let k = 0; k < 2 * tries && of < tries && performance.now() < this.until && !(of > 1 && !good); k++) { this.lay(side, k ? 0.5 : 0); if (apart(rig.see().up, up) > 0.7) continue; of++; if (this.goes({ n: 0, k: 0 })) good++; }
    this.ways = ways;
    if (of > 1) w.holds = good / of;
    return w.holds ?? 0;
  }

  place(x) {
    const { rig } = this, q = (g, n = 1000) => Object.fromEntries(rig.ids.map((id, i) => [id, round(n * g[i]) / n]).filter((_, i) => rig.has[i])), m = rig.m, at = (s) => Float64Array.from(m.model.links.slice(1), ({ link }) => s.q[link.index]);
    return { up: x.see.up.map(r3), high: r3(x.see.high), q: q(at(x.s)), ...(x.to ? { to: q(x.to, 100), T: max(0.15, round(20 * x.T) / 20), ...(x.drive ? { drive: x.drive } : {}), ...(x.on ? { on: true } : {}), ...(x.over ? { over: true } : {}) } : {}) };
  }

  /** The same way for the other side of a body that is the same on both. */
  mirrored(row) {
    const { rig } = this, { ids, twin, has } = rig, ax = rig.m.model.links.map((l) => l.axis), k = ids.map((_, i) => twin[i] ?? [i, abs(ax[i + 1][1]) > 0.9 ? 1 : -1]);
    if (ids.some((_, i) => has[i] && !twin[i] && abs(rig.m.model.links[i + 1].at[1]) > 0.03 * rig.m.h0)) return null;
    const flip = (q) => q && Object.fromEntries(ids.map((id, i) => [id, i]).filter(([id]) => id in q).map(([id, i]) => [id, r3(k[i][1] * q[ids[k[i][0]]])]));
    return row.map((p) => ({ ...p, up: [p.up[0], -p.up[1], p.up[2]], q: flip(p.q), ...(p.to ? { to: flip(p.to) } : {}), ...(p.drive ? { drive: [p.drive[1], p.drive[0]] } : {}) }));
  }

  name(q) { return Object.fromEntries(this.rig.ids.map((id, i) => [id, q[i]])); }
  plain(list) { return list.map((x) => ({ to: x.to && this.name(x.to), T: x.T, drive: x.drive, on: x.on, over: x.over })); }

  goal(way) { const { rig } = this; return Float64Array.from(rig.ids, (id, i) => way[id] ?? rig.lead.goal[i]); }

  /** Goes through a row from where the body lies. strict: only as long as it goes as it did then. → its last place (as Search has them) when it stands at the end, or null */
  replay(row, from = null, strict = false) {
    const { rig } = this;
    let x = from ?? { s: rig.save(), see: rig.see(), to: null, T: 0, from: null, t: 0, n: 0, fast: 0, wild: 0 };
    for (const p of row.slice(1)) { const to = this.goal(p.to); const fast = rig.move(to, p.T, p.drive ?? null, !!p.on, !!p.over); if (fast === Infinity) return null; x = { on: !!p.on, over: !!p.over, s: rig.save(), see: rig.see(), to, fast, T: p.T, drive: p.drive ?? null, from: x, t: x.t + p.T, n: x.n + 1, wild: x.wild }; if (strict && apart(p.up, x.see.up) + 0.8 * abs(p.high - x.see.high) > 0.45) return null; }
    return rig.stands(x.see) ? x : null;
  }

  /**
   * Shorter, calmer and surer: a move left out, in less time or in more, a limb that stays where it was. It is tried from where it lay and from nearly
   * there, limbs a few degrees elsewhere: a row that only goes well once is none, no fall ends twice in the same place.
   */
  tidy(end, rounds) {
    const { rig, random } = this, first = Search.row(end)[0].s, starts = [first];
    { rig.load(first); rig.move(Float64Array.from(first.goal, (x, i) => (rig.has[i] ? clamp(x + 0.12 * (random() - 0.5), rig.lo[i], rig.hi[i]) : x)), 0.25); rig.lead.fresh(); starts.push(rig.save()); }
    const as = (list) => this.plain(list), cost = (list) => list.reduce((s, x, i) => (i ? s + x.T + 0.12 + 3 * max(0, x.fast - 0.35) ** 2 + 0.02 * rig.ids.reduce((a, _, j) => a + (rig.has[j] ? abs(x.to[j] - (list[i - 1].to ?? list[0].s.goal)[j]) : 0), 0) : s), 0);
    const judge = (row, most) => {
      let sum = 0, list = null;
      rig.load(first); this.tries += 2;
      const got = this.replay(row);
      if (!got || (sum = cost(list = Search.row(got))) >= most) return null;
      const { ways } = this;                                                                   // and led as in a fight, from where it lay and from nearly there: that is what counts
      this.ways = [{ from: '', row: list.map((x) => this.place(x)) }];
      for (const s of starts) { rig.load(s); rig.led = false; if (!this.goes({ n: 0, k: 0 })) sum += 4; if (sum >= most) break; }
      this.ways = ways;
      return sum >= most ? null : { sum, list };
    };
    let best = Search.row(end), c = Infinity;
    const was = judge(as(best), Infinity); if (was?.list) c = was.sum;
    // the last move into the stance it was drawn in, all its feet under it, if that holds as well: from there the balance has it easy
    const more = judge([...as(best), { to: Object.fromEntries(rig.ids.map((id, i) => [id, round(100 * rig.m.q0[i]) / 100])), T: 0.5, drive: null, on: false }], c + 1.5); if (more) { best = more.list; c = more.sum; }
    for (let k = 0; k < (c < 4 ? rounds : 4 * rounds) && performance.now() < this.until; k++) {           // it does not hold yet when it is led: longer
      const row = as(best), n = row.length - 1, u = random(), i = 1 + floor(random() * n);
      if (u < 0.35 && n > 1) row.splice(i, 1); else if (u < 0.65) row[i] = { ...row[i], T: round(20 * clamp(row[i].T * (0.6 + 1.1 * random()), 0.15, 1.5)) / 20 };
      else if (u < 0.8) { const to = { ...row[i].to }; rig.ids.forEach((id, j) => { if (rig.has[j] && random() < 0.3) to[id] = round(100 * clamp(to[id] + 0.3 * (random() - 0.5), rig.lo[j], rig.hi[j])) / 100; }); row[i] = { ...row[i], to }; }
      else { const limb = random() < 0.75 ? rig.limbs[floor(random() * rig.limbs.length)].chain : rig.rest, before = i > 1 ? row[i - 1].to : null; if (!limb.length) continue; const to = { ...row[i].to }; for (const j of limb) to[rig.ids[j - 1]] = before ? before[rig.ids[j - 1]] : first.goal[j - 1]; row[i] = { ...row[i], to }; }
      const got = judge(row, c);
      if (got?.list) { best = got.list; c = got.sum; }
    }
    this.sure = c;
    return best;
  }

  add(from, list) { const row = list.map((x) => this.place(x)); this.ways.push({ from, row }); const other = this.mirrored(row); if (other && (abs(row[0].up[1]) > 0.2 || row.some((p) => abs(p.up[1]) > 0.35))) this.ways.push({ from: `${from}, mirrored`, row: other }); }

  /** From how it lies, by the row and from the place that pick = { n, k } says, led as in a fight. → s until it stood, or 0 */
  goes(pick, most = min(14, max(9, 4 + 2 * (this.ways[pick.n]?.row ?? []).slice(pick.k + 1).reduce((t, y) => t + y.T, 0))), stay = 2) {                                    // it can stand for a moment and go down again, for want of balance or on its elbows
    const { rig } = this, { m } = rig;
    m.machine.robot.ways = this.ways;
    Object.assign(m, { way: null, ways: null, chosen: pick, mode: 'down', rise: null, breath: 0, said: [], want: { up: true } }); rig.led = false; m.count = 0; if (m.under.rules) { m.under.rising = null; m.under.rose = 0; }
    let since = null, began = false, up = 0;
    for (let t = 0; t < most && !up; t += 0.05) {
      rig.run(0.05);
      const good = UPRIGHT.includes(m.mode) && m.up > 0.9;
      since = good ? since ?? t : null;
      if (since !== null && t - since > stay) up = max(0.05, since);
      else if (m.mode === 'rise') began = true; else if (began && m.mode !== 'fall' && (!UPRIGHT.includes(m.mode) || m.up < 0.4)) break;       // the balance often takes it over while it still bends forward
    }
    m.want = {}; m.mode = 'down'; m.rise = null; rig.still(); if (m.under.rules) m.under.rising = null;
    return up;
  }

  /**
   * It thinks before it moves: goes in its head through the ways it knows that begin most like it lies (first: the one that it is on already), and if none of them ends on its feet looks for one from
   * here, so many tries. → { pick, up: s it will take, marks: where it will be after each move }, or null
   */
  plan({ most = 6, tries = 0, until = Infinity, but = null, first = null } = {}) {
    const { rig } = this, s = rig.save(), near = new Way(rig.m, this.ways).nearest(but ? Infinity : most).filter(({ n, k }) => !but?.has(n) && !(first?.n === n && first.k === k));
    for (const pick of [...(first ? [first] : []), ...near].slice(0, most)) { if (rig.spent > rig.last) break; rig.load(s); rig.led = false; const up = this.goes(pick); if (up) return { pick, up, marks: rig.m.way?.seen ?? [] }; }
    rig.load(s); rig.led = false;
    if (!tries) return null;
    const search = new Search(rig, this.random, { ways: this.ways, practice: this }), end = search.look(tries, until);
    this.tries += search.tries;
    rig.load(s);
    if (!end) return null;
    this.add('how it lay there', Search.row(end));
    return { pick: { n: this.ways.length - (this.ways.at(-1).from.endsWith(', mirrored') ? 2 : 1), k: 0 }, up: end.t };
  }
}

/**
 * tries: moves tried for one side at most; falls: how often it falls over at the end, to see whether it gets up; ways: what is known already, of the same body or
 * of one like it. Whatever does not get up in a fall is looked for from where it lies then.
 * hints: rows of another body or another time; they show a direction and are not ways of this one.
 * kept: what an earlier practice of this body gave back, { open, down }: the sides it had not come to an end with, and what it knew from above.
 * → { ways, open, down, untried: [side, …], sides: { back: 'up' | 'by itself' | null, … }, up, of (of the falls), tries, s }
 * Stops for a moment again and again (yield): whoever runs it in the background does something else meanwhile. next(true) ends it where it is.
 */
export function* practising(robot, { seed = 1, box, tries = 5000, falls = 12, seconds = Infinity, ways = null, hints = [], kept = null, note = () => {} } = {}) {
  const from = performance.now(), p = new Practice(robot, { seed, box, until: from + 1000 * seconds, note }), { rig } = p;
  if (ways) p.ways.push(...ways);
  let stop = false;
  const over = () => stop || performance.now() > p.until;
  const found = (end, name, search) => {
    note(`${name}: ${end.n} moves, ${end.t.toFixed(1)} s, after ${search.tries} tries, ${((performance.now() - from) / 1000).toFixed(0)} s`);
    const list = p.tidy(end, 10);
    note(`  in ${list.length - 1} moves, ${list.at(-1).t.toFixed(1)} s, at most ${max(...list.slice(1).map((x) => x.fast)).toFixed(2)} fast`);
    const n = p.ways.length;
    p.add(name, list);
    p.ways.slice(n).forEach((w, i) => { if (i) w.holds = p.ways[n].holds; else note(`  holds ${p.prove(w).toFixed(2)}, ${((performance.now() - from) / 1000).toFixed(0)} s`); });
  };
  const lost = (search) => { const { best } = search; return `nothing in ${search.tries} tries, best ${best.worth.toFixed(2)} (up ${best.see.up[2].toFixed(2)}, high ${best.see.high.toFixed(2)}, off ${best.see.off.toFixed(2)}, flat ${best.see.flat.toFixed(2)}), ${search.cells.size} places`; };
  // What a body like it does it tries before anything else: a way for each side it may lie on until one holds, and with the time that is left the others where it holds only half
  const lent = p.ways.filter((w) => w.kin), good = (up, half = 0.5) => p.ways.some((w) => w.holds >= half && apart(w.row[0].up, up) < 0.4);
  for (const half of [0.5, 0.75]) for (const w of lent) {
    if (w.holds !== undefined || good(w.row[0].up, half) || performance.now() - from > 700 * seconds) continue;
    p.prove(w, 2); note(`  as a body like it does it: ${w.from} holds ${(w.holds ?? 0).toFixed(2)}, ${((performance.now() - from) / 1000).toFixed(0)} s`);
    stop = !!(yield);
  }
  if (lent.some((w) => w.holds)) p.ways = p.ways.filter((w) => !w.kin || w.holds !== 0);           // what another body knew and this one cannot use it forgets
  // Four sides in turn, a little of each: from where it is easy the others often learn the end of the way
  let open = [];
  for (const side of ['front', 'back', 'left', 'right']) {
    if (kept?.sides?.[side]) { p.sides[side] = kept.sides[side]; continue; }
    p.sides[side] = null;
    p.lay(side);
    const see = rig.see(), s = rig.save();
    if (see.up[2] > 0.86 && rig.stands(see)) { p.sides[side] = 'by itself'; continue; }
    // On its side it only has to put its limbs as they are when it lies on its back or its front: that turns it over, and from there it knows how
    const know = lent.find((w) => w.holds >= 0.5);
    if (know && !good(see.up)) rig.move(p.goal(know.row[0].q), 0.5);
    if (know && good(rig.see().up)) { p.sides[side] = 'up'; continue; }
    rig.load(s);
    const search = new Search(rig, p.random, { ways: p.ways, practice: p }), was = kept?.open?.find((o) => o.side === side);
    if (was) search.goOn(was); else search.hints = [...hints];
    open.push({ side, search, vain: was?.vain, up: see.up });
  }
  // From above meanwhile, so that the two meet
  const down = open.length && !over() && rig.legs.length && !rig.rolls.length ? new Descent(p, kept?.down) : null, all = () => [...p.ways, ...(down?.rows.map((x) => ({ sure: true, row: x.row.map((y) => p.place(y)) })) ?? [])];
  // A side is done when it gets up from there by what it has learned, led as in a fight
  const mark = (w) => { let h = 7; for (const c of JSON.stringify(w.row)) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h; };
  const does = (o) => {
    const vain = o.vain ??= new Set(), marks = p.ways.map(mark);
    if (marks.every((h) => vain.has(h))) return false;                                         // nothing new since it tried last
    p.lay(o.side);
    const lies = p.place({ s: rig.save(), see: rig.see() }), got = p.plan({ most: 3, but: new Set(marks.flatMap((h, n) => (vain.has(h) ? [n] : []))) });
    const holds = max(0, ...p.ways.filter((w) => apart(w.row[0].up, lies.up) < 0.5).map((w) => w.holds ?? 0));
    if (got && holds >= 0.5) { p.sides[o.side] = 'up'; proven.push(lies); return true; }          // once is not enough
    o.search.hints = [...(o.search.hints ?? []), ...p.ways.filter((w, n) => !vain.has(marks[n])).map((w) => w.row)];
    marks.forEach((h) => vain.add(h)); o.search.learn(all());
    return false;
  };
  const knows = () => { open = open.filter((o) => { if (!does(o)) return true; note(`${o.side}: it knows a way`); return false; }); };
  // Where it gets up from one side already, turning over onto that side is half of the way from the others
  const proven = [], turn = (o) => {
    if (o.turn?.of !== proven.length) { rig.load(o.search.origin.s); o.turn = Object.assign(new Search(rig, p.random, { practice: p, toward: proven }), { of: proven.length }); }
    const end = o.turn.look(40, p.until); p.tries += 40;
    if (!end) return;
    rig.load(end.s);
    const got = p.plan({ most: 4 });
    if (!got) return;
    note(`${o.side}: over in ${end.n} moves, ${end.t.toFixed(1)} s, after ${o.turn.tries} tries, and up from there, ${((performance.now() - from) / 1000).toFixed(0)} s`);
    const row = [...Search.row(end).map((x) => p.place(x)), ...p.ways[got.pick.n].row.slice(got.pick.k + 1)], other = p.mirrored(row);
    const w = { from: `${o.side}, over`, row }; note(`  holds ${p.prove(w).toFixed(2)}`);
    p.ways.push(w); if (other) p.ways.push({ from: `${o.side}, over, mirrored`, row: other, holds: w.holds });
    knows();
  };
  if (open.length) for (const side of Object.keys(p.sides).filter((x) => p.sides[x] === 'up')) { p.lay(side); proven.push(p.place({ s: rig.save(), see: rig.see() })); }
  for (const [n, w] of p.ways.entries()) if (open.length && w.holds === undefined && !w.kin && !over()) {
    if (w.from.endsWith(', mirrored') && p.ways[n - 1]?.holds !== undefined) { w.holds = p.ways[n - 1].holds; continue; }
    p.prove(w); note(`  ${w.from} holds ${(w.holds ?? 0).toFixed(2)}`); stop = !!(yield);
  }
  if (p.ways.length) knows();
  for (let k = 0; open.length && !over(); k++) {
    if (proven.length && k % 2 && open.length) { turn(open[(k >> 1) % open.length]); if ((stop = !!(yield))) break; continue; }
    if (down && k % (down.cells.size < 30 ? 4 : 8) === 3) { const n = down.cells.size, t = down.tries; down.look(12, p.until); p.tries += down.tries - t; if (down.cells.size > n) for (const o of open) o.search.learn(all()); stop = !!(yield); }
    // in turn from where it has come furthest, for the last bit is the hardest and the same from all sides, and from where it has tried least
    const o = open.reduce((a, b) => (k % 2 ? b.search.best.worth > a.search.best.worth : b.search.tries < a.search.tries) ? b : a), { side, search } = o, end = search.look(min(50, tries - search.tries), p.until);
    if (end) { found(end, side, search); knows(); }
    else if (search.tries >= tries) { open = open.filter((o) => o.search !== search); note(`${side}: ${lost(search)}`); }
    p.tries += 50;
    stop = !!(yield);
  }
  for (const { side, search, turn: over } of open) note(`${side}: ${lost(search)}${over ? `; turning over ${over.tries} tries, ${over.away(over.best).toFixed(2)} off` : ''}, the time is over`);
  if (down) { const { rows } = down, x = rows.at(-1)?.see; note(`from above: ${down.cells.size} places in ${down.tries} tries, a way up from ${rows.length} of them${x ? `, the lowest up ${x.up[2].toFixed(2)} high ${x.high.toFixed(2)} off ${x.off.toFixed(2)} flat ${x.flat.toFixed(2)}` : ''}`); }
  const last = [];
  for (let k = 0; k < falls && p.ways.length && !over(); k++) {
    const side = ['front', 'back', 'left', 'right', 'over'][k % 5], fall = side === 'over' ? 'upside down' : `on its ${side}`;
    p.lay(side, 1);
    const s = rig.save(), got = p.plan();
    last.push(got ? got.up : 0);
    note(`fall ${k + 1} ${fall}: ${got ? `up in ${got.up.toFixed(1)} s by ${p.ways[got.pick.n].from}` : `not up, lies ${rig.see().up.map((x) => x.toFixed(1)).join(' ')}`}`);
    if (!got) {
      rig.load(s);
      const search = new Search(rig, p.random, { ways: p.ways, practice: p });
      let end = null;
      while (!end && search.tries < tries / 4 && !over()) { end = search.look(50, p.until); stop = !!(yield); }
      if (end) found(end, `after a fall ${fall}`, search); else note(`  ${lost(search)}`);
    }
    stop ||= !!(yield);
  }
  const untried = open.filter((o) => p.ways.some((w) => w.kin && w.holds === undefined && (o.side === 'left' || o.side === 'right' || apart(w.row[0].up, o.up) < 0.4))).map((o) => o.side);           // it knows how a body like it does it, and there was no time to try
  const out = { ways: p.ways.length ? p.ways : null, sides: p.sides, untried, up: last.filter(Boolean).length, of: last.length, tries: p.tries, s: (performance.now() - from) / 1000, box: rig.spent, down: down && { cells: down.cells, tries: down.tries }, open: open.map(({ side, vain, search: { cells, tries: n } }) => ({ side, vain, cells, tries: n })) };
  rig.free();
  return out;
}

/** All of it at once. */
export function practise(robot, options) { const all = practising(robot, options); for (;;) { const { done, value } = all.next(); if (done) return value; } }

/**
 * In a fight: a way up from how this mech lies at this moment, with what is left of it. It goes through it in a box of its own before it moves a limb: no force
 * and no time of the fight goes into that, only our processor. ways: what it knows. seconds: in its box, at most; not of the clock, or the same fight would not
 * go the same way twice. → { ways, pick: { n, k } if it found one, marks, spent }
 */
export function onTheSpot(mech, ways, { most = 6, tries = 150, seed = 1, seconds = 20, first = null } = {}) {
  const { machine } = mech, lost = machine.links.filter((l) => l.loose).map((l) => l.id), key = lost.join();
  if (mech.dream && mech.dream.key !== key) { mech.dream.rig.free(); mech.dream = null; }          // something has come off: another body
  const p = mech.dream ??= Object.assign(new Practice(machine.robot, { seed, lost }), { key }), { rig } = p, from = rig.spent;       // kept for the fight, freed with it (Bout.free)
  p.random = makeRandom(seed);
  p.ways.splice(0, Infinity, ...ways);
  rig.like(machine, mech.power); rig.last = from + seconds;
  const got = p.plan({ most, tries, first });
  return { ways: [...p.ways], ...got, spent: rig.spent - from };
}
