// Whoever drives a machine sits here: orders of the language in, wishes for the balance and numbers for the motors out, on any body.
//
//   const helm = new Helm(machine, power, { mech, body })        mech: the balance (../index.js), on motors or on oil; without one: helmOf(…)
//   helm.obey(order)            { op: 'pose' | 'walk' | 'run' … } as it comes out of the sandbox. true: done. What this body cannot do is told once in helm.said
//   helm.follow(live)           the places that move: { walk: [id, x, y, z], handR: … }
//   helm.step(dt)               480 times a second, in place of mech.step: { [link]: { tau, … } } for the joint drives
//   helm.orders()               60 times a second: { drive, set, fire, retract } for everything else
//   helm.sense()                the body as the language shows it: { p, x, y, facing, joints, load, … }
//   helm.shown()                what was commanded, for the tape: pose, the levers of a cab, and in mode what the balance is at (fall, down, rise: nobody commands anything)
//   helm.figure()               once, for the one at the ring: weight, height of the hips, shoulders and reaches in the frame of pose.hands
//
// Four levels (S/r3/mechs/controls.md, part 3): words, places, joints, motors. The lower one wins for exactly what it names, until it is given back.

import { controls } from './body.js';
import { linkState } from '../../pulse.js';
import { sheet } from './sheet.js';
import { and, n2 } from './words.js';
import { leversAt } from './cab.js';
import { Mech } from '../index.js';
import { OilMech } from '../oil.js';
import { Roller, orderFor } from './roller.js';
import { BodyMotor } from './motor.js';
import { Fists } from './fists.js';
import { EASE, POSTURES } from '../command/motor.js';
import { fromJoint } from '../command/names.js';
import { D2R, R2D, clamp, mix } from '../command/turns.js';

const { abs, min, max, hypot, round, PI } = Math, EVERY = 2;
const num = (v, l, h, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, l, h) : d);
const ok3 = (a) => Array.isArray(a) && a.length >= 2 && a.slice(0, 3).every((x) => typeof x === 'number' && Number.isFinite(x));
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k), r3 = (x) => round(x * 1000) / 1000, V = (a) => a.slice(0, 3).map(r3);
const NONE = new Map(), BROKEN = 'its drive is broken';                      // as pulse.js says it
const PERSON = { hip: 0.905, reach: 0.62, shoulder: [0, 0.2, 1.3] };         // the body of frame: 'person'

const COMES = 0.4;                                                          // s: the glass is 0.2 s behind, and a body that walks needs as long again to stand

const STEP = 0.15;                                                          // of the reach: as much of the way to the other one is left to the step that goes with a blow

export class Helm {
  constructor(machine, power, { mech = null, body = null } = {}) {
    this.machine = machine; this.power = power;
    this.body = body ?? controls(machine.robot);
    this.names = this.body.names;
    this.mech = mech ? fit(mech, this.body) : new Roller(machine, power, this.body);
    this.motor = new BodyMotor(this.mech, this.body);
    this.motor.tell = (d, near) => this.no(`walk: it pushes and gets no further, ${n2(d)} m from there (near was ${n2(near)}). Something is in its way; its own front is ${n2(this.body.front)} m before its middle, count that and theirs into near.`);
    this.live = {}; this.said = []; this.told = new Set(); this.time = 0; this.count = 0; this.sub = 0;
    this.runs = new Map(); this.tools = {}; this.gas = null; this.fires = new Set(); this.lets = new Set(); this.grips = new Map(); this.saying = '';
    this.late = new Map(); this.clock = 0;                                  // hands that got less time for a blow than they need: { until, goal, next }
    this.out = {};
    for (const p of Object.values(this.names.parts)) p.link = this.mech.model.links[p.piece].link.index;
    this.fists = new Fists(this);                                          // blows at somebody, one after the other
    this.motor.held = () => this.fists.busy && !!(this.motor.go ? this.motor.go.after : this.motor.vel && this.after0);
    this.motor.steps = () => this.fists.step();
    this.foe = null;                                                       // the last place it was aimed at or faced: { at, t }
    this.other = new Map();                                                // every word for a limb → its name
    for (const l of Object.values(this.body.limbs)) for (const a of [l.name, ...l.also]) if (!this.other.has(a)) this.other.set(a, l.name);
  }

  // what the engine asks of a balance, passed on
  get state() { return this.mech.state; }
  get facts() { return this.mech.facts; }
  /** Why it went down the last time, and what kept it there: { t, whose, text, stays }. null: it never did (../why.js). */
  get why() { const { why, said } = this.mech; return why ? { ...why, stays: said.findLast((s) => s.t >= why.t && /did not get up|knows no way|power any more/.test(s.text) && !s.text.includes(why.text))?.text ?? null } : null; }
  get fallen() { return !!this.mech.fallen; }
  get gyros() { return this.mech.gyros ?? []; }
  get throttles() { return this.mech.throttles ?? NONE; }
  /** What legs on oil tell their valves and their engine with every step. What the pilot gives with throttle is the least it turns (want.throttle): held at nine tenths the pumps would stall it, and the machine stands on them. */
  get levers() { return this.mech.levers; }
  /** Metal has bent: weights and joints are read anew. */
  renew(link) { this.mech.renew?.(link); }
  get mode() { return this.mech.mode; }

  /** What the language has to know of this body before a program starts: words.js of sim/drive, language(helm.words()). */
  words() {
    const { body } = this, all = Object.values(body.limbs), usual = ['handL', 'handR', 'footL', 'footR'], extra = [...new Set(all.flatMap((l) => [l.name, ...l.also]))].filter((n) => !usual.includes(n));
    // me.reach(place) is true where a blow gets there: that is up to the skin, and a little more is made good by the step that goes with it
    const { lead } = this.stance(), first = lead && body.limbs[lead], far = first ? this.striking() - (first.root[0] - this.names.parts.hips.at[0]) + (body.ground.driven && !body.oil ? 0.3 : 0.12) * first.reach : max(0, ...all.filter((l) => l.kind === 'hand').map((l) => l.reach));
    const shoulders = Object.fromEntries(all.filter((l) => l.kind === 'hand').flatMap((l) => [l.name, ...l.also].map((n) => [n, l.name.replace('hand', 'shoulder')])));
    return { names: extra, limbs: extra, reach: r3(far), shoulders };
  }
  sheet() { return sheet(this.body); }

  /** One sentence, once for each program. as: what counts as the same sentence when its numbers change. */
  no(text, as = text) { if (!this.told.has(as)) { this.told.add(as); this.said.push(text); } return false; }
  refuse(word) { const w = this.body.words[word]; return w?.not ? this.no(`${word}: ${w.not}`) || true : false; }
  /** A new program: what was said is said again, what the last one held is given back, a walk goes on. */
  fresh() { this.told.clear(); this.fists.clear(); this.late.clear(); this.live = {}; this.relax([], 0.3); }

  // ---- 1. orders ----------------------------------------------------------------------------------

  obey(q) {
    if (!q || typeof q !== 'object') return false;
    const m = this.motor, W = this.body.words;
    switch (q.op) {
      case 'pose': return this.pose(q);
      case 'relax': this.relax(q.parts, q.T); return true;
      case 'walk': return this.walk(q);
      case 'drive': {
        if (this.refuse('drive')) return false;
        const v = [].concat(q.v ?? []), { ground: g } = this.body, f = num(v[0], -9, 9, 0), l = num(v[1], -9, 9, 0), t = num(v[2], -999, 999, 0) * D2R;
        if (l && !g.side) this.no(`drive: ${W.drive.does}.`);
        if (abs(f) > 1.05 * g.top) this.no(`drive: ${n2(g.top)} m/s is the most this body does, asked were ${n2(abs(f))}.`);
        m.drive([f * this.gain(), g.side ? l * this.gain() : 0, t]); this.after0 = this.fists.busy;
        return true;
      }
      case 'stop': m.stop(); return true;
      case 'jump': case 'grab': case 'drop': case 'fall': case 'stayDown':
        if (this.refuse(q.op)) return false;
        if (q.op === 'grab' || q.op === 'drop') return this.grab(q.side, q.op === 'grab');
        if (q.op === 'fall') { m.limp = true; this.fell = this.clock; }
        if (q.op === 'stayDown') m.stayDown = !!q.on;
        return q.op !== 'jump';
      case 'posture': return this.posture(q);
      case 'run': return this.run(q.name, q.v);
      case 'fire': case 'retract': return this.shoot(q.name, q.op);
      case 'throttle': if (this.refuse('throttle')) return false; this.gas = q.v == null ? null : num(q.v, 0, 1, 0); return true;
      case 'say': this.saying = String(q.text ?? '').slice(0, 160); return true;
      case 'gait': case 'face': case 'ink': case 'sound': case 'sky': case 'conjure': case 'vanish': return true;
      default: return false;
    }
  }

  walk(q) {
    const m = this.motor, turnOnly = ok3(q.to) && !q.live && hypot(q.to[0] - m.stood[0], q.to[1] - m.stood[1]) <= (q.near ?? 0.035) + 0.02;
    if (!ok3(q.to)) return this.no('walk: it needs a place like [forward, left] or \'foe\'.');
    if (this.refuse(turnOnly ? 'turn' : 'walk')) { m.walkDone = q.id; return false; }      // nobody waits for what will not happen
    const { top, steady = top } = this.body.ground, f = num(q.face, -1e6, 1e6), tr = num(q.turnRate, 20, 900), far = (p) => p.map((v) => clamp(v, -1e4, 1e4));
    if (q.speed > 1.05 * steady && !turnOnly) this.no(`walk: ${n2(steady)} m/s is the most this body ${steady < top ? `keeps up, asked were ${n2(q.speed)}. drive goes up to ${n2(top)}` : `does, asked were ${n2(q.speed)}`}.`);
    let at = far(q.to);
    // To somebody without a word how near: as near as its blow wants it (fists.js). In his middle there is no place to stand
    const own = q.live && q.near == null && !q.hold && this.arms().length > 0, near = own ? this.striking() : num(q.near, 0, 50);
    if (q.liveFace || own) this.meets = { t: this.clock, face: !!q.liveFace };
    m.walk({
      after: this.fists.busy,
      id: q.id, to: q.live ? () => { const p = this.liveAt('walk', q.id); if (p) at = far(this.meeting(p, this.live.walk.v)); return at; } : at,
      speed: q.speed ? min(num(q.speed, 0.03, 30), max(0.03, steady)) * this.gain() : undefined,
      face: q.liveFace ? () => { const p = this.live.face?.b; return (p ? p[0] : f || 0) * D2R; } : f != null ? f * D2R : undefined,
      near, hold: !!q.hold, turnRate: tr ? tr * D2R : undefined,
    });
    return true;
  }

  /** Where somebody who comes this way will be when it has stopped: he is seen late and stops late, and two who come would stand chest to chest. */
  meeting(p, v) {
    if (!v) return p;
    const [x, y] = this.motor.stood, dx = x - p[0], dy = y - p[1], d = hypot(dx, dy) || 1, come = clamp((v[0] * dx + v[1] * dy) / d, 0, 2) * COMES;
    return come > 0.02 ? [p[0] + (dx / d) * min(come, 0.5 * d), p[1] + (dy / d) * min(come, 0.5 * d), ...p.slice(2)] : p;
  }

  posture(q) {
    if (this.refuse('posture')) return false;
    if (q.name != null && !has(POSTURES, q.name)) return this.no(`posture: there is no "${String(q.name).slice(0, 30)}". There are ${Object.keys(POSTURES).join(', ')}.`);
    const over = {}, LO = { width: 0.08, stagger: -0.8, height: -0.4, turn: -80, bend: -20, toeOut: -30, crouch: 0 }, HI = { width: 0.9, stagger: 0.8, height: 0.03, turn: 80, bend: 50, toeOut: 60, crouch: 1 };
    for (const k in LO) if (typeof q.over?.[k] === 'number') over[k] = clamp(q.over[k], LO[k], HI[k]);
    if (q.over?.hands === 'guard' || q.over?.hands === 'hang') over.hands = q.over.hands;
    if (!this.body.ground.carried) for (const k of ['turn', 'bend', 'height']) over[k] = 0;          // what stands on wheels has no stance; its arms do
    this.motor.posture(q.name, over);
    if (q.name != null) { this.motor.named = q.name !== 'guard' && q.name !== 'southpaw'; this.stanced = null; }
    return true;
  }

  // ---- 2. and 3.: places and joints -----------------------------------------------------------------

  pose({ set = {}, T, ease }) {
    const m = this.motor, W = this.body.words, legs = this.body.ground.carried;
    let all = true;
    T = num(T, 0, 60, 0);
    if (!has(EASE, ease)) ease = 'smooth';
    const put = (c, f, w = 34) => (T > 0 ? c.to(f, T, ease) : c.track(f, w));
    for (const key of Object.keys(set).sort((x, y) => (y === 'hips') - (x === 'hips'))) {                // hips first: a blow counts on them
      const v = set[key];
      if (v == null) continue;
      if (v === 'auto') { this.relax([key], T || 0.4); continue; }
      const limb = this.other.get(key);
      if (key === 'hips') {
        if (this.refuse('hips')) { all = false; continue; }
        const hip = this.mech.facts.hip || 0.4, top = { forward: 0.88 * hip, left: 0.88 * hip, height: 0.13 * hip, bend: 80, lean: 40, turn: 110 }, low = { height: -0.86 * hip, bend: -40 };
        for (const f in top) {
          const x = num(v[f], -1e4, 1e4);
          if (x == null) continue;
          if (!legs && ['forward', 'left', 'height'].includes(f)) { if (x) { this.no(`hips: ${W.hips.does}.`); all = false; } continue; }
          const y = clamp(x, low[f] ?? -top[f], top[f]);
          put(m.hips[f], () => [y], 26);
        }
      } else if (key === 'spine') {
        if (this.refuse('spine')) { all = false; continue; }
        for (const f in m.spine) { const x = num(v[f], -95, 95); if (x != null) put(m.spine[f], () => [x], 30); }
      } else if (key === 'head') { if (this.refuse('head')) all = false; else this.head(v, put, T, ease); }
      else if (key === 'joints') all = this.angles(v, T, ease) && all;
      else if (key === 'kneeL' || key === 'kneeR') all = this.angles({ [key]: v }, T, ease) && all;
      else if (/^fingers/.test(key)) { if (this.refuse('fingers')) all = false; }
      else if (limb || /^(hand|foot)/.test(key)) all = this.place(key, limb, v, put, ['strike', 'snap'].includes(ease) ? T : 0) && all;
    }
    return all;
  }

  /** blow: s given for one, 0 when it is none. */
  place(key, name, v, put, blow = 0) {
    const m = this.motor, l = this.body.limbs[name], hand = l ? l.kind === 'hand' : key.startsWith('hand'), c = l && (m.hand[name] ?? m.foot[name]);
    if (this.refuse(hand ? 'hand' : 'foot')) return false;
    if (!c) return this.no(`${key}: this body has none. It has ${and(Object.values(this.body.limbs).map((x) => x.name))}.`);
    if (l.lost) return this.no(`${name}: gone, ${l.lost} came off.`);
    if (typeof v === 'object' && v.grip !== undefined && l.closes.length) this.squeeze(l, num(v.grip, 0, 1, 0) > 0.5 ? 1 : -1);
    if (typeof v !== 'object' || !v.at) return true;
    const f = this.target(v, key, l);
    if (!f) return this.no(`${key}: it needs a place like [forward, left, up] or 'foe.head'.`);
    this.after(name, () => { if (hand && blow && this.strike(name, c, f, blow, !!v.live, v, key)) return 0; const need = hand && this.late.has(name) ? this.motor.needs(name, f()) : 0; put(c, f, hand ? 40 : 34); return need; }, blow || 0.1, f);
    return true;
  }

  /**
   * A blow that gets less time than its arm needs. The curve of the language speeds up towards the end, so an arm that has no time to spare goes for the
   * place at once, with all it has. Got it too little, then what is asked of this hand next waits until the blow is there: called back half way it would
   * never have hit anything. The rest of the body goes on with the program. A fist on its way back is no blow.
   */
  strike(name, c, f, T, aimed = true, v = null, key = name) {
    const l = this.body.limbs[name], own = this.names.parts[name], b = this.bodyOf(own), o = this.names.parts.hips.at, root = [l.root[0] - o[0], l.root[1] - o[1], l.root[2] - this.body.floor];
    const from = (p) => hypot(p[0] - root[0], p[1] - root[1], p[2] - root[2]), to = f();
    // balance: nor is a fist that is taken into the guard one: a blow is aimed at the other, or goes out
    c.back = !b || from(to) - from(this.motor.toMe(b.toWorld(own.at))) < (aimed ? -0.1 : 0.1) * l.reach;
    if (c.back) return false;
    if (aimed) {
      const at = this.liveAt(name, v.live) ? name : key, id = v.live; let last = null;
      const world = () => { const p = this.liveAt(at, id), l = this.live[at]; if (p) last = { at: p, vel: l.v ?? [0, 0, 0] }; return last ?? { at: this.motor.toWorld(f()), vel: [0, 0, 0] }; };
      const l0 = { until: Infinity, goal: null, next: [] }, was = this.late.get(name);
      if (T < 0.95 * (l.blow && !l.blow.swing ? l.blow.seconds : this.motor.needs(name, to) / 1.5)) this.no(`${name}: that blow takes ${n2(this.motor.needs(name, to))} s and got ${n2(T)}. It takes its time, and what comes next for this hand waits until it is there. The sheet names the least a blow takes.`, 'late');
      this.late.set(name, was ?? l0);
      this.meets = { t: this.clock, face: true };
      this.fists.order({ name, c, world, T, free: c.isAuto || !c.x, done: () => { const x = this.late.get(name); if (x) x.until = this.clock; } });
      return true;
    }
    const { miss, turned } = this.motor.short(name, to);
    if (miss > 0.15 * l.reach && abs(turned) > 12 && from(to) < 1.05 * l.reach) this.no(`${name}: that blow ends ${round(100 * miss)} cm short. The trunk is turned ${round(abs(turned))} deg to the ${turned < 0 ? 'right' : 'left'} in this posture and the arm does not come across that far. Turn the hips into it in the same order, hips: { turn: ${turned < 0 ? 14 : -14} }.`, `across ${name}`);
    const need = this.motor.needs(name, to);
    if (T > 1.5 * need) return false;
    c.to(f, 0.02, 'strike');
    if (T > 0.95 * need) return true;
    this.late.set(name, { until: this.clock + need, goal: f, next: [] });
    // Who gave it what the sheet names hears nothing: from the side or the far end of its way a blow takes longer than that, and it is made up for without a word
    const least = l.blow && !l.blow.swing ? l.blow.seconds : need / 1.5;
    if (T < 0.95 * least) this.no(`${name}: that blow takes ${n2(need)} s and got ${n2(T)}. It takes its time, and what comes next for this hand waits until it is there. The sheet names the least a blow takes.`, 'late');
    return true;
  }
  arms() { return Object.values(this.body.limbs).filter((l) => l.kind === 'hand' && !l.lost && l.speed > 0 && !l.shot); }

  /** m from middle to middle at which the hand that leads strikes best. The last bit is the step that comes with the blow (fists.js): who walks up to there stands leg to leg with somebody who comes as well. */
  striking() { const { lead } = this.stance(); return lead ? this.fists.best(lead).at + STEP * this.body.limbs[lead].reach : 0; }

  /**
   * How it stands before somebody: { lead, yaw }. The hand that leads is the lighter one (the tool strikes from behind, with the way and the hips), of two alike the left one, unless
   * the pilot says southpaw. The feet stand so that this hand gets there with half of what the trunk can turn over them, and one shoulder is a little forward in any case.
   */
  stance() {
    if (this.stanced) return this.stanced;
    const { body, fists } = this, hands = this.arms(), l = hands.find((x) => x.name === 'handL'), r = hands.find((x) => x.name === 'handR'), end = (h) => h.end?.kg ?? 0;
    const lead = !l || !r ? l ?? r ?? hands[0] ?? null : this.motor.postName === 'southpaw' ? r : this.motor.postName === 'guard' ? l : end(l) > 1.25 * end(r) ? r : l;
    const turns = body.ground.on === 'legs' && body.ground.legs === 2 && body.ground.spin > 0 && this.mech.turns !== false, look = lead ? fists.best(lead.name).look : 0, side = l && r ? (lead === l ? -1 : 1) : Math.sign(look);
    const out = { lead: lead?.name ?? null, yaw: turns ? clamp(look - side * 0.5 * fists.can, side < 0 ? -30 : side && 10, side > 0 ? 30 : side && -10) * D2R : 0 };
    if (['stand', 'walk'].includes(this.mode) || body.ground.on !== 'legs') this.stanced = out;
    return out;
  }

  /** Somebody is before it when it was told to face or to strike him not long ago, and he is near: then one shoulder comes forward and the hands go up. */
  fightsNow() {
    const { motor: m, foe } = this, reach = max(0, ...this.arms().map((l) => l.reach));
    if (!reach || !this.body.ground.driven || !this.meets || m.limp) { m.stand(false); return; }
    const news = this.clock - this.meets.t < 3 || (m.go?.hold && m.go.face != null) || this.fists.busy, d = foe && this.clock - foe.t < 3 ? hypot(foe.at[0] - m.stood[0], foe.at[1] - m.stood[1]) : null, most = (m.fighting ? 3 : 2.5) * reach + this.body.front;
    if (news && (d === null ? m.fighting : d < most)) m.stand(true, this.stance().yaw); else m.stand(false);
  }

  /** What is asked of a limb: at once, or when the blow it is on has arrived. Three orders are kept, hold: s each has before the next, or what the arm needs for it. */
  after(name, go, hold, goal = null) {
    const l = this.late.get(name);
    if (!l) { go(); return; }
    l.next.push({ go, hold, goal });
    if (l.next.length > 3) l.next.shift();
  }
  /** The blow is there, or its time is over: now comes what has waited for it. */
  landed() {
    for (const [name, l] of [...this.late]) {
      const p = this.names.parts[name], b = this.bodyOf(p);
      if (b && this.clock < l.until) { const at = l.goal && this.motor.toMe(b.toWorld(p.at)), to = l.goal?.(); if (!to || hypot(at[0] - to[0], at[1] - to[1], at[2] - to[2]) > 0.03 * this.body.limbs[name].reach) continue; }
      const n = b && l.next.shift();
      if (!n) { this.late.delete(name); continue; }
      // the way back has its time as well, or the next blow would begin where this one ended
      const need = n.go() ?? 0, again = this.late.get(name);
      if (again !== l) again.next = l.next; else if (need || l.next.length) Object.assign(l, { until: this.clock + max(n.hold, need), goal: n.goal }); else this.late.delete(name);
    }
  }

  /** The point in the body's own frame, asked 240 times a second. */
  target(h, key, limb) {
    const m = this.motor, at = h.at;
    if (h.live) { let last = at; return () => { const p = this.liveAt(key, h.live); if (p) last = p; return m.toMe(last); }; }
    if (!ok3(at)) return null;
    let p = [at[0], at[1], at[2] || 0].map((x) => clamp(x, -60, 60));
    if (h.frame === 'person') p = this.fromPerson(p, limb);
    if (['chest', 'hips', 'head'].includes(h.frame)) { const own = this.names.parts[h.frame]; return () => { const b = this.bodyOf(own); return b ? m.toMe(b.toWorld([own.at[0] + p[0], own.at[1] + p[1], own.at[2] + p[2]])) : p; }; }
    if (limb.kind === 'hand' && h.frame !== 'world' && h.frame !== 'person') {
      const o = this.names.parts.hips.at, d = hypot(p[0] - limb.root[0] + o[0], p[1] - limb.root[1] + o[1], p[2] - limb.root[2] + this.body.floor);
      if (d > 1.25 * limb.reach) this.no(`${limb.name}: [${p.map(n2).join(', ')}] is ${n2(d)} m from its shoulder and the arm reaches ${n2(limb.reach)} m. It goes that way as far as it gets; frame: 'person' brings such places to this body.`);
    }
    return h.frame === 'world' ? () => m.toMe(p) : () => p;
  }

  /** A place as somebody of 1.7 m would mean it: seen from the shoulder in lengths of an arm, or from the floor in lengths of a leg. */
  fromPerson(p, limb) {
    const o = this.names.parts.hips.at;
    if (limb.kind === 'foot') { const k = this.body.person; return p.map((x) => x * k); }
    const k = limb.reach / PERSON.reach, side = limb.root[1] > 0.02 ? 1 : limb.root[1] < -0.02 ? -1 : 0, s = PERSON.shoulder;
    return [limb.root[0] - o[0] + k * (p[0] - s[0]), limb.root[1] - o[1] + k * (p[1] - side * s[1]), max(0.02, limb.root[2] - this.body.floor + k * (p[2] - s[2]))];
  }

  head(v, put, T, ease) {
    const m = this.motor;
    if ('look' in v) {
      if (!ok3(v.look)) m.lookAway(T || 0.3);
      else {
        let last = v.look;
        m.look = () => { const p = this.liveAt('look', v.live); if (p) last = p; return last; };
        for (const c of Object.values(m.headC)) if (!c.isAuto) c.release(T || 0.3); else c.to(c.auto, T || 0.3, ease);
      }
    }
    for (const f of ['nod', 'tilt', 'turn']) { const x = num(v[f], -90, 90); if (x != null) put(m.headC[f], () => [x], 30); }
  }

  angles(v, T, ease) {
    const { joints } = this.names;
    let all = true;
    if (this.refuse('joints')) return false;
    for (const key in v) {
      const j = this.jointWord(key), x = v[key];
      if (!j) { all = this.no(`joints: there is no "${String(key).slice(0, 30)}". This body has ${and(Object.keys(joints))}.`); continue; }
      const list = joints[j.name], dead = list.filter((y) => !y.by || y.why || y.i < 0);
      if (dead.length === list.length) { all = this.no(`joints: ${j.name} has ${list[0].i < 0 ? 'come off' : list[0].why ?? 'no drive'}.`); continue; }
      if (list.every((y) => y.by === 'shot')) { all = this.no(`joints: ${j.name} is only shot, fire('${list[0].drive}'), it holds no angle.`); continue; }
      if (x === 'auto' || x == null) { this.motor.relaxJoint(j.name, T || 0.3); for (const y of list) this.runs.delete(y.id); continue; }
      if (this.stands(list)) this.no(`joints: ${j.name} is in a leg it stands on, and there the balance comes first. hips: { height, bend, lean, turn } moves its legs, run('${list[0].drive}', …) pulls at one of them past the balance.`, 'leg');
      const kinds = { bend: 0, out: 1, twist: 2 }, deg = [].concat(x).slice(0, 3).map((y) => num(y, -360, 360, undefined));
      if (j.one) { const d = []; d[kinds[j.one.kind]] = deg[0]; this.motor.joint(j.name, d, T || 0.06, ease); } else this.motor.joint(j.name, deg, T || 0.06, ease);
      for (const y of j.one ? [j.one] : list) { const d = j.one ? deg[0] : deg[kinds[y.kind]] ?? (list.length === 1 ? deg[0] : undefined); if (d !== undefined && (d < y.lo - 1 || d > y.hi + 1)) this.no(`joints: ${j.name}${list.length > 1 ? ` (${{ bend: 'forward', out: 'out', twist: 'twist' }[y.kind]})` : ''} goes from ${round(y.lo)} to ${round(y.hi)}, asked were ${round(d)}.`); }
    }
    return all;
  }

  /** What has to be ordered for a metre a second that is really gone: more than one only on legs on oil (oilPace). */
  gain() { const { ask, top } = this.body.ground; return ask && top ? ask / top : 1; }
  stands(list) { return this.body.ground.on === 'legs' && !this.motor.limp && Object.values(this.body.limbs).some((l) => l.kind === 'foot' && !l.lost && list.some((j) => l.links.includes(j.id))); }

  /** elbowR, or the maker's word for a joint: the id of its link or of its drive. */
  jointWord(key) {
    const { joints } = this.names;
    if (has(joints, key)) return { name: key };
    for (const [name, list] of Object.entries(joints)) { const one = list.find((j) => j.id === key || j.drive === key); if (one) return { name, one }; }
    return null;
  }

  // ---- 4. motors ------------------------------------------------------------------------------------

  run(name, v) {
    if (this.refuse('run')) return false;
    const { motors } = this.body, m = motors[name] ?? Object.values(motors).find((x) => x.joint === name || x.link === name || x.drive === name), j = m?.does === 'joint' ? this.names.byId[m.joint] : m ? null : this.oneOf(name);
    if (m?.why || j?.why) return this.no(`run: ${name} ${m?.why ?? j.why}.`);
    if (m && ['shoots', 'lets go'].includes(m.does)) return this.no(`run: ${name} ${m.does} and nothing between: fire('${m.id}'), retract('${m.id}').`);
    if (j) { if (j.i < 0) return this.no(`run: ${name} has come off.`); if (v == null) this.runs.delete(j.id); else { this.runs.set(j.id, num(v, -1, 1, 0)); if (this.stands([j])) this.no(`run: ${name} is in a leg it stands on and is pulled past the balance now, it can fall over that. relax(0.3, '${name}') gives it back.`, 'legrun'); } return true; }
    if (m?.does === 'engine') { this.gas = v == null ? null : num(v, 0, 1, 0); return true; }
    if (m) { if (v == null) delete this.tools[m.id]; else this.tools[m.id] = num(v, -1, 1, 0); return true; }
    const own = Object.values(motors).sort((a, b) => (a.does === 'joint') - (b.does === 'joint'));
    return this.no(`run: nothing here is called "${String(name).slice(0, 30)}". There ${own.length === 1 ? 'is' : 'are'} ${and(own.slice(0, 16).map((x) => x.id))}.`);
  }
  oneOf(name) { const l = this.names.joints[name]; return l?.length === 1 && l[0].by ? l[0] : null; }

  shoot(name, op) {
    if (this.refuse(op)) return false;
    const list = Object.values(this.body.motors).filter((m) => ['shoots', 'lets go', 'engine'].includes(m.does)), hit = list.find((m) => m.id === name || m.link === name || m.drive === name || this.body.limbs[this.other.get(name)]?.links.includes(m.link));
    if (!hit) return this.no(`${op}: "${String(name).slice(0, 30)}" does not shoot here. ${and(list.map((m) => m.id))} ${list.length > 1 ? 'do' : 'does'}.`);
    (op === 'fire' ? this.fires : this.lets).add(hit.id);
    return true;
  }

  grab(side, on) {
    const limbs = Object.values(this.body.limbs).filter((l) => l.closes.some((c) => c.drive) && !l.lost), want = limbs.find((l) => l.name === `hand${side}` || l.name === side) ?? (this.body.limbs[`hand${side}`] ? null : limbs[0]);
    if (!want) return this.no(`grab: hand${String(side).slice(0, 12)} does not close, ${and(limbs.map((l) => l.name))} ${limbs.length > 1 ? 'do' : 'does'}.`);
    this.squeeze(want, on ? 1 : -1);
    return true;
  }
  squeeze(limb, way) { for (const c of limb.closes) if (c.drive) this.grips.set(c.id, way * c.sign); }

  relax(parts, T = 0.4) {
    const m = this.motor, list = [].concat(parts ?? []).slice(0, 40).map(String), free = (o) => Object.keys(o).forEach(let1), all = (o) => Object.values(o).forEach((c) => c.release(T));
    const let1 = (name) => { const c = m.hand[name] ?? m.foot[name], t = T; this.after(name, () => c?.release(t), t); };
    T = num(T, 0.05, 5, 0.4);
    if (!list.length || list.includes('all')) { m.releaseAll(T, this.late); for (const name of [...this.late.keys()]) let1(name); this.runs.clear(); this.tools = {}; this.grips.clear(); this.gas = null; return; }
    for (const p of list) {
      const limb = this.other.get(p), j = this.jointWord(p);
      if (p === 'hips') all(m.hips);
      else if (p === 'spine') all(m.spine);
      else if (p === 'head') { all(m.headC); m.lookAway(T); }
      else if (p === 'arms') free(m.hand);
      else if (p === 'legs' || p === 'feet') free(m.foot);
      else if (p === 'joints') { m.relaxJoints(T); this.runs.clear(); }
      else if (limb) { let1(limb); for (const c of this.body.limbs[limb].closes) this.grips.delete(c.id); }
      if (j) { m.relaxJoint(j.name, T); for (const y of this.names.joints[j.name]) if (!j.one || j.one === y) this.runs.delete(y.id); }
      if (has(this.tools, p)) delete this.tools[p];
      if (this.body.motors[p]?.does === 'joint') this.runs.delete(this.body.motors[p].joint);
    }
  }

  // ---- the ticks ----------------------------------------------------------------------------------

  /** The live places, 60 times a second. */
  follow(live = {}) {
    this.sub = -1;
    for (const k in live) {
      const l = live[k], cur = this.live[k], p = Array.isArray(l) ? [l[1], l[2], l[3]] : null;
      if (!p || !ok3(p)) continue;
      if (!cur || cur.id !== l[0]) this.live[k] = { id: l[0], a: p, b: p, v: [0, 0, 0] }; else {
        // how fast it goes, m/s: seen through a glass, so only what lasts for a quarter of a second counts; a jump is another place and no pace
        const d = p.map((x, i) => (x - cur.b[i]) * 60);
        cur.v = hypot(...d) > 12 ? cur.v : cur.v.map((x, i) => x + (d[i] - x) * 0.065);
        cur.a = cur.b; cur.b = p;
      }
      if (this.body.limbs[this.other.get(k)]?.kind === 'hand' || (k === 'walk' && this.motor.go && !this.motor.go.hold)) this.foe = { at: p, t: this.clock };
    }
    for (const k in this.live) if (!live[k]) { const c = this.live[k]; c.a = c.b; }
  }
  liveAt(k, id) { const c = this.live[k]; return c && c.id === id ? mix(c.a, c.b, clamp((this.sub + 1) / 4, 0, 1)) : null; }

  /** What the balance should do now. */
  wish(dt) {
    this.sub = min(this.sub + 1, 3);
    this.clock += dt;
    this.look();
    this.fightsNow();
    this.fists.tick(dt);
    if (this.late.size) this.landed();
    // Letting go is not the end: as in Testbench it gets up by itself once it lies there quietly, unless it was told to stay down
    const { motor } = this, lies = this.clock - (this.fell ?? 0);
    if (motor.limp && !motor.stayDown && lies > 1.1 && (lies > 3.5 || hypot(...this.machine.frame.vel) < 0.3)) motor.limp = false;
    const want = motor.tick(dt) ?? {}, motors = {};
    for (const [id, way] of this.grips) motors[id] = 0.6 * way;
    for (const [id, x] of this.runs) motors[id] = x;
    for (const id in motors) if (want.joints) delete want.joints[id];
    for (const l of Object.values(this.body.limbs)) if (l.lost) { delete want.hands?.[l.name]; delete want.feet?.[l.name]; }
    if (Object.keys(motors).length) want.motors = motors;
    if (this.grips.size) want.held = new Set(this.grips.keys());               // fingers that close press on what they hold or on each other, not on the body
    if (this.gas !== null && this.mech.levers) want.throttle = this.gas;
    this.mech.want = Object.keys(want).length ? want : null;
    return this.mech.want;
  }

  step(dt) {
    this.time += dt;
    if (this.count++ % EVERY === 0) this.wish(dt * EVERY);
    const joints = this.mech.step(dt), run = this.mech.want?.motors;
    if (run && this.mech.limitsNow) for (const id in run) {                  // the balance counts on it (limitsNow), here it is pulled
      const j = this.names.byId[id], l = j && this.machine.links.find((x) => x.id === id);
      if (l && j.by === 'torque' && !l.loose) joints[l.index] = { tau: run[id] * j.Nm, q: 0, w: 0, kp: 0, kd: 0 };
    }
    return joints;
  }

  /** The referee has carried it to another place and set it down: there it stands anew. */
  putDown() { this.mech.putDown?.(); }

  orders() {
    // legs on oil bring their own valve orders (mech.levers, S/r3/mechs/oil.md); what is run by hand goes over them
    const { mech } = this, roll = mech.orders?.() ?? { set: { ...this.others(), ...mech.levers } }, by = this.names.byId, run = mech.levers ? mech.want?.motors ?? {} : {};
    for (const id in run) if (by[id]?.by === 'oil') roll.set[by[id].drive] = run[id]; else if (by[id]?.by === 'angle') { const i = this.machine.links.findIndex((l) => l.id === id); roll.set[by[id].drive] = orderFor(by[id].mover, { q: this.machine.q[i], share: run[id], lo: -1e3, hi: 1e3 }); }
    const out = { set: { ...roll.set, ...this.tools }, fire: new Set(this.fires), retract: new Set(this.lets) };
    if (roll.drive) out.drive = roll.drive;
    for (const m of Object.values(this.body.motors)) if (m.does === 'engine' && this.gas !== null && !mech.levers) out.set[m.id] = this.gas;
    this.fires.clear(); this.lets.clear();
    this.out = out;
    return out;
  }
  /** Joints beside the balance: a jaw on a servo, a lid on a ram. They go where they are told, else where they were drawn. */
  others() {
    const set = {}, want = this.mech.want ?? {}, { q, w } = this.machine;
    for (const j of Object.values(this.names.byId)) {
      if (j.i < 0 || !j.mover || ['torque', 'shot'].includes(j.by) || this.body.ground.ids?.includes(j.id) || j.drive in (this.mech.levers ?? {})) continue;
      const i = this.machine.links.findIndex((l) => l.id === j.id), [lo, hi] = this.machine.links[i].def.limits ?? [-1e3, 1e3], most = 0.9 * (j.mover.rate || 1) / 60, to = want.joints?.[j.id], goal = clamp((typeof to === 'object' ? to?.q : to) ?? 0, lo, hi), was = (this.goals ??= new Map()).get(j.id) ?? q[i];
      const next = was + clamp(goal - was, -most, most);
      this.goals.set(j.id, next);
      set[j.id] = orderFor(j.mover, { q: q[i], w: w[i], next, v: (next - was) * 60, share: want.motors?.[j.id], lo, hi });
    }
    return set;
  }
  /** Both at once, for whoever calls 60 times a second and lets the engine call the balance itself. */
  tick(dt) { this.wish(dt); return this.orders(); }

  // ---- what has come off ----------------------------------------------------------------------------

  look() {
    const { machine } = this, off = machine.links.filter((l) => { for (let k = l; k; k = k.parent) if (k.loose) return true; return false; }).map((l) => l.id), dead = {};
    for (const s of this.power?.servos ?? []) if (s.ok === false) { const d = machine.robot.drives.find((x) => x.from === s.item); if (d) dead[d.id] = 'its drive is dead'; }
    // rams and motors for oil are no servos: a rod that is bent, a ram torn off its pin
    if (this.power?.oil) for (const d of machine.robot.drives) { const l = machine.links[d.to]; if (l && !dead[d.id] && !l.loose && linkState(machine, this.power, l) === BROKEN) dead[d.id] = BROKEN; }
    const key = `${off.join()}|${Object.keys(dead).join()}`;
    if (key === this.seen || (this.seen === undefined && key === '|')) { this.seen = key; return; }
    this.seen = key;
    const before = this.body, names = this.names;
    this.body = Object.assign(controls(machine.robot, { gone: off, dead }), { names });
    if (this.mech.body) this.mech.body = this.body;
    this.motor.body = this.body;
    const at = new Map(this.mech.model.links.map((l, i) => [l.link.id, i]));
    for (const j of Object.values(names.byId)) { j.i = off.includes(j.id) ? -1 : at.get(j.id) ?? -1; j.why = j.drive && dead[j.drive] ? dead[j.drive] : null; }
    for (const [id, c] of this.motor.single) if (c.j.i < 0) this.motor.single.delete(id);
    for (const id of off) { this.runs.delete(id); this.grips.delete(id); delete this.tools[id]; }
    for (const l of Object.values(this.body.limbs)) if (l.lost && !before.limbs[l.name]?.lost) this.no(`${l.name} is gone, ${l.lost} came off.`);
    // told once each, and nothing of what hangs on a limb that is off: that the limb is gone says it all
    for (const j of Object.values(names.byId)) if (j.drive && dead[j.drive] && j.i >= 0 && !(this.told ??= new Set()).has(j.drive)) { this.told.add(j.drive); this.no(`${j.drive}: ${dead[j.drive]}.`); }
    for (const [w, x] of Object.entries(this.body.words)) if (x.not && !before.words[w]?.not) this.no(`${w}: ${x.not}`);
  }

  // ---- senses -----------------------------------------------------------------------------------

  bodyOf(p) { const l = this.machine.links[p.link]; for (let k = l; k; k = k.parent) if (k.loose) return null; return l?.body ?? null; }

  /** The body as the language shows it to its own program, and to the other one the part of it that can be seen (without what is only felt). */
  sense() {
    const p = {}, { mech, motor, body, power } = this, o = {};
    for (const [n, x] of Object.entries(this.names.parts)) { const b = this.bodyOf(x); if (!b) continue; const at = b.toWorld(x.at); p[n] = [...V(at), ...V(b.velocityAt(at))]; }
    for (const [a, n] of this.other) if (a !== n && p[n]) p[a] = p[n];
    const hips = p.hips ?? this.machine.frame.com, lying = motor.limp || ['down', 'fall', 'rise'].includes(mech.mode) || this.machine.up() < 0.3;
    // The own frame stands where the feet stand and looks where they look: places are meant in it and the walk goes along it. In a guard the trunk is
    // turned 32 degrees out of it. Who lies there has only his trunk
    const [x, y, yaw] = lying ? [hips[0], hips[1], mech.yaw ?? this.machine.heading()] : body.ground.carried ? [motor.base.x, motor.base.y, motor.stood[2]] : motor.stood;
    Object.assign(o, {
      p, x: r3(x), y: r3(y), facing: r3(yaw * R2D), energy: round(100 * (power?.batteries?.[0]?.charge ?? 1)), stagger: r3(max(0, -(mech.state.margin ?? 0))), down: lying,
      moving: ['walk', 'catch', 'roll', 'crawl'].includes(mech.mode), airborne: false, stance: motor.postName, holdingL: null, holdingR: null, saying: this.saying, walkDone: motor.walkDone, walkId: motor.go?.id,
    });
    return Object.assign(o, this.feel(), { stood: body.ground.on });
  }

  /** What only the machine itself can tell, each from the part that measures it. */
  feel() {
    const { mech, body, power } = this, out = {}, { full, feet } = mech.state, one = (list) => (list.length === 1 ? list[0] : list), senses = new Set(body.senses.map((s) => s.what));
    if (senses.has('joints')) { out.joints = {}; out.load = {}; for (const [n, list] of Object.entries(this.names.joints)) { const seen = list.filter((j) => j.tells && !j.why && j.i > 0); if (!seen.length) continue; const put = (f) => { if (list.length === 1) return f(list[0]); const a = [null, null, null]; for (const j of seen) a[{ bend: 0, out: 1, twist: 2 }[j.kind]] = f(j); return a; }; out.joints[n] = put((j) => round(fromJoint(j, mech.model.q[j.i - 1]) * 10) / 10); out.load[n] = put((j) => round((full[j.id] ?? 0) * 100) / 100); } }
    if (senses.has('soles')) out.soles = Object.fromEntries(Object.entries(feet).map(([n, f]) => [n, round(f.N ?? 0)]));
    if (senses.has('lean')) { const { rot } = this.machine.frame; out.lean = [round(Math.asin(clamp(-rot[6], -1, 1)) * R2D), round(Math.atan2(-rot[7], rot[8]) * R2D)]; }        // forwards, to the left
    if (senses.has('heat')) { out.heat = {}; for (const s of power?.servos ?? []) { const d = this.machine.robot.drives.find((x) => x.from === s.item), n = d && Object.keys(this.names.joints).find((w) => this.names.joints[w].some((j) => j.drive === d.id)); if (n) out.heat[n] = max(out.heat[n] ?? 0, round((s.temp ?? 0) * 100) / 100); } }
    if (senses.has('bar')) out.bar = power?.oil?.senses?.() ?? null;
    out.tools = Object.fromEntries(Object.values(body.motors).filter((m) => m.does === 'turns').map((m) => { const l = this.machine.links.find((x) => x.id === m.id); return [m.id, { rpm: round(((this.machine.w[l.index] ?? 0) * 30) / PI), ok: !l.loose && !m.why }]; }));
    out.broken = [...body.gone, ...Object.values(body.motors).filter((m) => m.why).map((m) => m.id)];
    void one;
    return out;
  }

  // ---- for the tape ---------------------------------------------------------------------------------

  /** What was commanded at this moment, not what became of it: pose in the frame of the body, metres and degrees; levers when somebody sits in it. */
  shown() {
    const m = this.motor, r2 = (x) => round(x * 100) / 100, val = (c) => r2(c.x?.[0] ?? 0), some = (o) => { const e = Object.entries(o).map(([k, c]) => [k, val(c)]).filter(([, x]) => x); return e.length ? Object.fromEntries(e) : undefined; };
    const places = (o) => Object.fromEntries(Object.entries(o).filter(([n]) => !this.body.limbs[n]?.lost).map(([n, c]) => [n, (c.x ?? m.homeOf(n)).map(r2)])), go = this.mech.want?.go, tools = Object.fromEntries(Object.entries(this.tools).filter(([, x]) => x));
    const pose = { at: [r2(m.base.x), r2(m.base.y)], yaw: r2(m.base.yaw), hips: some(m.hips), spine: some(m.spine), head: some(m.headC), hands: places(m.hand), feet: places(m.foot), go: go ? [r2(go.v?.[0] ?? 0), r2(go.v?.[1] ?? 0), r2(go.w ?? 0)] : undefined, tools: Object.keys(tools).length ? tools : undefined };
    for (const k in pose) if (pose[k] === undefined) delete pose[k];
    const { mode } = this.mech;                                             // stand, walk, catch, roll, crawl, balance, kneel, fall, down, rise, off
    if (!this.body.cab) return { pose, mode };
    return { pose, mode, cab: leversAt(this.body.cab, (id) => this.openNow(id), (this.mech.levers ? null : this.gas) ?? this.out.set?.[Object.values(this.body.motors).find((x) => x.does === 'engine')?.id] ?? 0) };
  }
  figure() {
    const { body, names } = this, o = names.parts.hips.at, all = Object.values(body.limbs), { links } = this.mech.model, end = (l) => ({ links: l.links, at: V(l.at) });       // at: where the hand or the sole is, m in the frame of the machine at rest
    return {
      mass: r3(body.kg), k: r3(body.person), trunk: links[names.parts.chest?.piece ?? 0]?.link.id, legs: all.filter((l) => l.kind === 'foot').map((l) => l.name), feet: Object.fromEntries(all.filter((l) => l.kind === 'foot').map((l) => [l.name, end(l)])),
      hands: Object.fromEntries(all.filter((l) => l.kind === 'hand').map((l) => [l.name, { shoulder: V([l.root[0] - o[0], l.root[1] - o[1], l.root[2] - body.floor]), reach: r3(l.reach), ...end(l) }])),
    };
  }
  /** −1..1: how far what moves this link is open, or pulls, as ordered now. */
  openNow(id) {
    const by = this.names.byId[id], v = this.mech.levers?.[by?.drive] ?? this.out.set?.[id];
    if (typeof v === 'number') return by?.by === 'angle' ? clamp((v * D2R - this.machine.q[this.machine.links.findIndex((x) => x.id === id)]) * 4, -1, 1) : clamp(v, -1, 1);
    const l = this.machine.links.find((x) => x.id === id);
    if (!l) return 0;
    const drive = this.out.drive;
    if (this.body.ground.ids?.includes(id) && (drive || this.throttles.has(l.index))) return this.throttles.get(l.index) ?? this.machine.wheelOrders?.[l.index] ?? 0;
    const a = this.mech.joints?.[l.index], Nm = this.names.byId[id]?.Nm;
    return a && Nm ? clamp(a.tau / Nm, -1, 1) : 0;
  }
}

/**
 * A machine and its pilot's seat, with the balance its build needs: legs on rams or oil motors `OilMech`, joint drives that take a torque `Mech`
 * (wheels, tracks and crawling too), everything else none (`Roller`). Never a field of the design. made: a seat that is there already, or a balance.
 */
export function helmOf(machine, power, made = null) {
  if (made instanceof Helm) return made;
  const body = controls(machine.robot), { byId } = body.names, js = Object.values(byId).filter((j) => j.by && j.by !== 'shot'), torques = js.filter((j) => j.by === 'torque' || (j.by === 'angle' && !j.mover.linear && body.ground.carried)).length;     // a servo is told an angle that makes the torque (Mech.angles)
  const oil = !!power?.oil?.movers?.length && body.ground.carried && body.ends.legs.some((l) => body.chains[l.name].some((id) => byId[id]?.by === 'oil'));
  return new Helm(machine, power, { body, mech: made ?? (oil ? new OilMech(machine, { power }) : torques >= js.length / 2 ? new Mech(machine, { power }) : null) });
}

/** Gives the balance the limbs under the names the pilot uses, and those it does not look for itself: an arm on one hinge, a hand behind a jaw. */
export function fit(mech, body) {
  mech.body = body;
  const at = new Map(mech.model.links.map((l, i) => [l.link.id, i]));
  mech.hands = body.ends.hands.map((h) => { const ids = body.chains[h.name], chain = ids.map((id) => at.get(id)); return chain.includes(undefined) ? null : { name: h.name, piece: chain.at(-1), chain, ids, handId: ids.at(-1), at: h.at, shoulder: h.shoulder, reach: h.reach, home: h.at }; }).filter(Boolean);
  const feet = new Map(mech.feet);
  mech.feet.clear();
  for (const l of mech.legs) { const id = l.ids?.at(-1) ?? mech.model.links[l.piece].link.id, mine = body.ends.legs.find((x) => body.chains[x.name].at(-1) === id), f = feet.get(l.name); if (mine) l.name = mine.name; mech.feet.set(l.name, f); }
  // what hangs down to the floor beside wheels that hold the machine by themselves is an arm
  mech.legs = mech.legs.filter((l) => body.ends.legs.some((x) => x.name === l.name) || !mech.hands.some((h) => h.ids.at(-1) === (l.ids?.at(-1))));
  if (mech.under?.rules) { mech.under = null; mech.look(false); Object.assign(mech.facts, mech.factsOf(), { ground: mech.under.facts }); }
  return mech;
}
