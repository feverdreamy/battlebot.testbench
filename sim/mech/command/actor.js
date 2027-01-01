// One mech under command: its program, and the translation between the program's words and the motor layer. From Testbench (sim/actor.js).
//
// Kept: every order, how a place is meant (own frame, a part, the world), live places 60 times a second, the limit on how many orders
// a body takes. Changed: places come from the parts this design has, joints from names.js, damage and energy from the machine.
// Gone, because a machine has none: fingers, wrists that turn a palm, faces, ink, music, conjuring.
import { Brain } from './sandbox.js';
import { EASE, Motor, POSTURES } from './motor.js';
import { namesOf, sortHands } from './names.js';
import { D2R, R2D, clamp, mix } from './turns.js';

const r3 = (x) => Math.round(x * 1000) / 1000;
const V = (a) => [r3(a[0]), r3(a[1]), r3(a[2])];
const ok3 = (a) => Array.isArray(a) && a.length >= 2 && a.slice(0, 3).every((x) => typeof x === 'number' && Number.isFinite(x));
// Orders come out of code somebody else wrote: what is not a sensible number must stop here, or it ends up in the physics.
const num = (v, l, h, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, l, h) : d);
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
/** Words on one line, without the invisible characters that could make them look like something else. */
export const tidy = (t, n) => String(t ?? '').slice(0, 5000).replace(/[\s\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069]+/g, ' ').trim().slice(0, n).replace(/[\ud800-\udbff]$/, '').trim();

const LIMB = /^(hand|foot)([LR]|\d)$/;

export class Actor {
  /** machine: sim/machine.js, mech: the balance. emit: what the others should hear or see of it. */
  constructor(machine, mech, { name = null, emit = () => {}, props = [] } = {}) {
    this.machine = machine;
    this.mech = mech;
    this.name = name ?? machine.robot.name;
    this.emit = emit;
    this.props = props;
    sortHands(mech);
    this.names = namesOf(mech.model, mech.legs, mech.hands);
    for (const p of Object.values(this.names.parts)) p.link = mech.model.links[p.piece].link;       // the link itself: its number changes when something comes off
    this.motor = new Motor(mech, this.names);
    this.brain = new Brain();
    this.foes = [];
    this.live = {};
    this.tools = {};
    this.saying = '';
    this.purse = 300; this.breath = 6; this.breathT = 0; this.lastWalk = 0; this.t0 = 0;
    this.now = () => 0;
  }

  dispose() { this.brain.dispose(); }

  // ---- senses -------------------------------------------------------------------------------------

  /** Where a part of the body is, and how fast, or null when it has come off. */
  part(name) {
    const p = this.names.parts[name], body = p && this.pieceOf(p);
    if (!body) return null;
    const at = body.toWorld(p.at);
    return { at, vel: body.velocityAt(at) };
  }

  /** The body a part belongs to, or null when that has come off, or what it hung on. */
  pieceOf(p) {
    for (let l = p.link; l; l = l.parent) if (l.loose) return null;
    return p.link.body ?? null;
  }

  body() {
    const { motor, mech, machine } = this, p = {}, hips = this.part('hips')?.at ?? machine.frame.com;
    for (const n in this.names.parts) { const s = this.part(n); if (s) p[n] = [...V(s.at), ...V(s.vel)]; }
    const state = mech.state, lying = mech.mode === 'down' || mech.mode === 'fall' || mech.mode === 'rise';
    const pack = this.power?.batteries?.[0];
    return {
      p, x: r3(hips[0]), y: r3(hips[1]), facing: r3((mech.yaw ?? 0) * R2D), health: Math.round(100 * (1 - (this.hurt?.() ?? 0))),
      energy: Math.round(100 * (pack?.charge ?? 1)), stagger: r3(Math.max(0, -(state.margin ?? 0))), down: lying, moving: mech.mode === 'walk' || mech.mode === 'catch', airborne: false,
      name: this.name, stance: motor.postName, holdingL: null, holdingR: null, saying: this.saying,
    };
  }

  sense() {
    const { motor } = this, me = this.body();
    me.walkDone = motor.walkDone; me.walkId = motor.go?.id; me.walkT0 = this.lastWalk;
    me.reach = Object.fromEntries(this.mech.hands.map((h) => [h.name, r3(h.reach)]));
    const far = (o) => Math.hypot(o.x - me.x, o.y - me.y);
    return {
      t: r3(this.now() - this.t0), me, others: this.foes.map((f) => f.body()).sort((a, b) => far(a) - far(b)),
      things: this.props.map((m, id) => ({ id, name: m.robot.name, kind: m.robot.name, at: V(m.frame.com) })),
      music: null, light: [0.4, 0.6, 0.7], spots: this.spots ?? null, left: this.left?.() ?? null,
    };
  }

  // ---- the program --------------------------------------------------------------------------------

  run(code, o = {}) { this.t0 = this.now(); this.live = {}; return this.brain.run(code, this.sense(), o); }
  stop() { this.brain.stop(); this.live = {}; }

  /** 60 times a second. */
  tick() {
    const { brain, motor } = this, lying = this.mech.mode === 'down' || this.mech.mode === 'fall';
    if (lying && !this.heldDown) {
      this.heldDown = true;
      if (brain.busy || brain.reflexes) { this.interrupted = 'You were knocked off your feet, so your program stopped.'; this.stop(); }
      motor.stop(); motor.releaseAll(0.2);
    }
    if (!lying) this.heldDown = false;
    this.sub = -1;
    if (!brain.busy && !brain.reflexes) return;
    const o = brain.tick(this.sense());
    for (const k in o.live) {
      const l = o.live[k], cur = this.live[k];
      if (!Array.isArray(l)) continue;
      const p = [l[1], l[2], l[3]];
      if (!ok3(p)) continue;
      if (!cur || cur.id !== l[0]) this.live[k] = { id: l[0], a: p, b: p }; else { cur.a = cur.b; cur.b = p; }
    }
    for (const k in this.live) if (!o.live[k]) { const c = this.live[k]; c.a = c.b; }
    this.purse = Math.min(300, this.purse + 30);
    if (o.q.length > this.purse) brain.logs.push('(you are giving orders faster than a body can follow, so some were left out)');
    for (const q of o.q) {
      if (--this.purse < 0) { this.purse = 0; break; }
      try { this.order(q, true); } catch (e) { brain.error ||= String(e.message || e); }
    }
    if (brain.error && !brain.busy) brain.reflexes = 0;
  }

  /** 240 times a second: what the balance should do now. */
  wish(dt) { this.sub = Math.min((this.sub ?? -1) + 1, 3); return this.motor.tick(dt); }

  liveAt(k, id) { const c = this.live[k]; return c && c.id === id ? mix(c.a, c.b, clamp((this.sub + 1) / 4, 0, 1)) : null; }

  // ---- orders -------------------------------------------------------------------------------------

  order(q, own = false) {                                                 // own: it came from the program rather than from a tool
    if (!q || typeof q !== 'object') return undefined;
    const m = this.motor, lying = this.mech.mode === 'down' || this.mech.mode === 'fall';
    if (lying && !['say', 'stayDown', 'tool'].includes(q.op)) return undefined;
    switch (q.op) {
      case 'pose': return this.pose(q);
      case 'relax': return this.relax(q.parts, q.T);
      case 'walk': return this.walk(q);
      case 'drive': { const v = [].concat(q.v ?? []); return m.drive([num(v[0], -4, 4.5, 0), num(v[1], -3, 3, 0), num(v[2], -500, 500, 0) * D2R]); }
      case 'stop': return m.stop();
      case 'jump': throw new Error('this body can not jump: nobody has made a mech do it yet. To duck use hips: { height: -0.1 }');
      case 'posture': return this.posture(q);
      case 'gait': case 'face': case 'ink': case 'sound': case 'sky': case 'conjure': case 'vanish': return undefined;
      case 'say': return this.say(q.text, own);
      case 'grab': case 'drop': throw new Error('this body has no hand that closes');
      case 'fall': m.limp = true; return undefined;
      case 'stayDown': m.stayDown = !!q.on; return undefined;
      case 'tool': return this.tool(q);
      default: return undefined;
    }
  }

  say(words, own) {
    const text = tidy(words, 160);
    if (!text) return;
    if (own) {                                                            // six in a row, then one a second
      const t = this.now();
      this.breath = Math.min(6, this.breath + Math.max(0, t - this.breathT)); this.breathT = t;
      if (this.breath < 1) return;
      this.breath--;
    }
    this.saying = text;
    this.emit({ e: 'say', text });
  }

  tool({ name, share }) {
    const links = this.machine.robot.links, usable = links.filter((l) => l.type === 'spin' && l.drives?.length).map((l) => l.id);
    if (!usable.includes(name)) throw new Error(`nothing called "${name}" turns on this body. ${usable.length ? `It has: ${usable.join(', ')}` : 'It has nothing that turns by itself.'}`);
    this.tools[name] = num(share, -1, 1, 0);
  }

  walk(q) {
    const m = this.motor;
    if (!ok3(q.to)) throw new Error('walk needs a place like [forward, left]');
    this.lastWalk = this.now() - this.t0;
    const f = num(q.face, -1e6, 1e6), tr = num(q.turnRate, 20, 900), far = (p) => p.map((v) => clamp(v, -1e4, 1e4));
    let at = far(q.to);
    m.walk({
      id: q.id, to: q.live ? () => { const p = this.liveAt('walk', q.id); if (p) at = far(p); return at; } : at,
      speed: q.speed ? num(q.speed, 0.1, 5) : undefined,
      face: q.liveFace ? () => { const p = this.live.face?.b; return (p ? p[0] : f || 0) * D2R; } : f != null ? f * D2R : undefined,
      near: num(q.near, 0, 50), hold: !!q.hold, turnRate: tr ? tr * D2R : undefined,
    });
  }

  posture(q) {
    const over = {}, LO = { width: 0.08, stagger: -0.8, height: -0.4, turn: -80, bend: -20, toeOut: -30, crouch: 0 }, HI = { width: 0.9, stagger: 0.8, height: 0.03, turn: 80, bend: 50, toeOut: 60, crouch: 1 };
    if (q.name != null && !has(POSTURES, q.name)) throw new Error(`no posture "${String(q.name).slice(0, 30)}". Postures: ${Object.keys(POSTURES).join(', ')}`);
    for (const k in LO) if (typeof q.over?.[k] === 'number') over[k] = clamp(q.over[k], LO[k], HI[k]);
    if (q.over?.hands === 'guard' || q.over?.hands === 'hang') over.hands = q.over.hands;
    this.motor.posture(q.name, over);
  }

  /** A function that gives the point in the body's own frame, asked 240 times a second. */
  target(h, key) {
    const m = this.motor, at = h.at;
    if (h.live) { let last = at; return () => { const p = this.liveAt(key, h.live); if (p) last = p; return m.toMe(last); }; }
    if (!ok3(at)) throw new Error(`${key} needs a place like [forward, left, up]`);
    const p = [at[0], at[1], at[2] || 0].map((v) => clamp(v, -60, 60));
    if (['chest', 'hips', 'head'].includes(h.frame)) {
      const own = this.names.parts[h.frame];
      return () => { const b = this.pieceOf(own); return b ? m.toMe(b.toWorld([own.at[0] + p[0], own.at[1] + p[1], own.at[2] + p[2]])) : p; };
    }
    return h.frame === 'world' ? () => m.toMe(p) : () => p;
  }

  pose({ set, T, ease }) {
    const m = this.motor;
    T = num(T, 0, 60, 0);
    if (!has(EASE, ease)) ease = 'smooth';
    const put = (c, f, w = 34) => (T > 0 ? c.to(f, T, ease) : c.track(f, w)), lim = clamp;
    for (const k in set) {
      const v = set[k];
      if (v === 'auto') { this.relax([k], T || 0.4); continue; }
      if (v == null) continue;
      const limb = LIMB.exec(k);
      if (k === 'hips') {
        const hip = this.mech.facts.hip || 0.4;                           // Testbench lets 0.8 m of 0.905: the same share of this body
        const g = {
          forward: (x) => lim(x, -0.88 * hip, 0.88 * hip), left: (x) => lim(x, -0.88 * hip, 0.88 * hip), height: (x) => lim(x, -0.86 * hip, 0.13 * hip),
          bend: (x) => lim(x, -40, 80), lean: (x) => lim(x, -40, 40), turn: (x) => lim(x, -110, 110),
        };
        for (const f in g) if (num(v[f], -1e4, 1e4) != null) { const x = g[f](v[f]); put(m.hips[f], () => [x], 26); }
      } else if (k === 'spine') {
        for (const f in m.spine) { const x = num(v[f], -95, 95); if (x != null) put(m.spine[f], () => [x], 30); }
      } else if (k === 'head') this.head(v, put, T, ease);
      else if (limb) {
        const c = limb[1] === 'hand' ? m.hand[k] : m.foot[k];
        if (!c && m.gone.has(k)) { this.miss(k); continue; }
        if (!c) throw new Error(`this body has no ${k}. It has: ${[...Object.keys(m.hand), ...Object.keys(m.foot)].join(', ')}`);
        if (limb[1] === 'foot' && !this.mech.kicks) { this.once('feet', 'feet go where the balance puts them: it can not kick yet, so orders for a foot are left out'); continue; }
        if (typeof v === 'object' && v.at) put(c, this.target(v, k), limb[1] === 'hand' ? 40 : 34);
      } else if (k === 'kneeL' || k === 'kneeR') { const x = num(v, -45, 150); if (x != null && this.names.joints[k]) m.joint(k, x, T || 0.06, ease); }
      else if (k === 'joints') this.angles(v, T, ease);
      else if (/^fingers/.test(k)) throw new Error('this body has no fingers');
    }
  }

  /** A program goes on when an arm is off. It is told once. */
  miss(what) { this.once(what, `${what} has come off, orders for it are left out`); }

  once(what, text) {
    this.told ??= new Set();
    if (this.told.has(what)) return;
    this.told.add(what);
    this.brain.logs.push(`(${text})`);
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
    const m = this.motor, { joints } = this.names, list = () => Object.entries(joints).map(([n, js]) => `${n} ${js.map((j) => `${{ bend: 'forward', out: 'out', twist: 'twist' }[j.kind]} ${Math.round(j.lo)} to ${Math.round(j.hi)}`).join(', ')}`).join('; ');
    for (const j in v) {
      if (m.gone.has(j)) { this.miss(j); continue; }
      if (!has(joints, j)) throw new Error(`no joint "${String(j).slice(0, 40)}". This body has: ${list()}`);
      const x = v[j];
      if (x === 'auto' || x == null) { this.motor.relaxJoint(j, T || 0.3); continue; }
      const deg = [].concat(x).slice(0, 3).map((q) => num(q, -360, 360, undefined));
      this.motor.joint(j, deg, T || 0.06, ease);
    }
  }

  relax(parts, T = 0.4) {
    const m = this.motor;
    T = num(T, 0.05, 5, 0.4);
    parts = [].concat(parts ?? []).slice(0, 40).map(String);
    if (!parts.length || parts.includes('all')) { m.releaseAll(T); return; }
    const free = (o) => Object.values(o).forEach((c) => c.release(T));
    for (const p of parts) {
      if (p === 'hips') free(m.hips);
      else if (p === 'spine') free(m.spine);
      else if (p === 'head') { free(m.headC); m.lookAway(T); }
      else if (m.hand[p]) m.hand[p].release(T);
      else if (m.foot[p]) m.foot[p].release(T);
      else if (p === 'joints') m.relaxJoints(T);
      else if (p === 'arms') free(m.hand);
      else if (p === 'legs' || p === 'feet') free(m.foot);
      else if (this.names.joints[p]) m.relaxJoint(p, T);
    }
  }
}
