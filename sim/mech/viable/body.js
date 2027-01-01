// Reads a compiled robot as a mechanic would: which pieces hang on which joints, what they weigh, which points of them can touch the
// floor and with what grip, and what every motor, gear, ram, spring and latch can really give at every angle.
//
// Nothing here asks what a limb is meant for. SI units, radians, everything in the frame the machine was drawn in.

import { motorsOf } from '../../../core/mechanics.js';
import { groupOf, plumbed, follow, linesOf } from '../../../core/plumbing.js';
import { labelsOf } from '../../../core/words.js';

const { abs, max, min, sqrt, cos, sin, hypot, PI } = Math;
export const G = 9.81;
const BAR = 1e5, RPM = PI / 30;
export const above = (x, other) => (x > 0 ? x : other);
export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a) => hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 1]; };

// Directions spread evenly over the ball: the furthest point in each of them stands for a shape
const BALL = Array.from({ length: 220 }, (_, k) => { const z = 1 - (2 * k + 1) / 220, a = k * 2.399963, r = sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; })
  .concat([-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z]))).filter((v) => v.some(Boolean)).map(unit));

const FEW = Array.from({ length: 32 }, (_, k) => { const z = 1 - (2 * k + 1) / 32, a = k * 2.399963, r = sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; });

// Volts of a cell at nine tenths of its charge over the volts on its label
const FRESH = { lihv: 1.1, liion: 1.13, lipo: 1.11, life: 1.04, nimh: 1.13, lead: 1.07 };

export class Body {
  constructor(robot) {
    this.robot = robot;
    this.items = robot.items;
    const { links } = robot;
    this.n = links.length;
    this.links = links;
    this.parent = links.map((l) => l.parent);
    // A second machine in the same entry goes its own way
    this.mine = links.map((l) => { for (let k = l.index; k > 0; k = links[k].parent) if (links[k].type === 'free') return false; return true; });
    this.type = links.map((l) => (l.index === 0 ? 'frame' : l.type));
    this.at = links.map((l) => l.at);
    this.axis = links.map((l) => unit(l.axis));
    this.lo = links.map((l) => (l.limits ? l.limits[0] : -Infinity));
    this.hi = links.map((l) => (l.limits ? l.limits[1] : Infinity));
    this.up = links.map((l) => { const out = []; for (let k = l.index; k > 0; k = links[k].parent) out.push(k); return out; });
    this.on = new Uint8Array(this.n * this.n);                                           // [k, top]: k hangs on top, or is it
    links.forEach((l) => { this.on[l.index * this.n + l.index] = 1; for (const t of this.up[l.index]) this.on[l.index * this.n + t] = 1; });
    this.kids = links.map((l) => links.filter((o) => o.parent === l.index).map((o) => o.index));
    this.pins = (robot.pins ?? []).filter((p) => this.mine[p.a] && this.mine[p.b]);
    // What is tied into a loop by a pin moves only together with the rest of it. A wheel in such a loop is a crank: it bends the machine
    this.loop = new Set();
    for (const p of this.pins) if (p.type !== 'rope') { const [a, b] = [p.a, p.b].map((k) => this.up[k]); for (const k of a) if (!b.includes(k)) this.loop.add(k); for (const k of b) if (!a.includes(k)) this.loop.add(k); }
    for (const k of this.loop) if (this.type[k] === 'spin') this.type[k] = 'hinge';
    this.joints = links.filter((l) => l.index > 0 && this.mine[l.index] && ['hinge', 'slide', 'spin'].includes(this.type[l.index])).map((l) => l.index);
    this.bend = this.joints.filter((k) => this.type[k] !== 'spin');                     // what changes the shape of the machine
    this.weigh();
    this.outline();
    this.names = this.nameLinks();
    this.current();
    this.pushers();
  }

  under(k, top) { return this.on[k * this.n + top] === 1; }

  // ---------------------------------------------------------------- weight

  weigh() {
    this.mass = new Float64Array(this.n);
    this.com = this.links.map((l) => [...l.at]);
    this.inertia = this.links.map(() => [0, 0, 0, 0, 0, 0, 0, 0, 0]);
    let known = 0;
    for (const l of this.links) {
      if (!this.mine[l.index]) continue;
      const mine = l.items.map((k) => this.items[k]).filter((i) => i.mass > 0);
      const m = mine.reduce((s, i) => s + i.mass, 0);
      this.mass[l.index] = m;
      known += m;
      if (m > 0) this.com[l.index] = [0, 1, 2].map((c) => mine.reduce((s, i) => s + (i.mass * i.com[c]) / 1000, 0) / m);
      const I = this.inertia[l.index];
      for (const i of mine) {
        const r = sub(mul(i.com, 0.001), this.com[l.index]), rr = dot(r, r), own = (i.inertia ?? []).flat();
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) I[3 * a + b] += (own[3 * a + b] ?? 0) + i.mass * ((a === b ? rr : 0) - r[a] * r[b]);
      }
    }
    // Wires, bolts and solder: the engine puts them on the frame, and so does this
    const others = this.links.reduce((s, l) => s + (this.mine[l.index] ? 0 : l.mass), 0);
    const loose = max(0, (this.robot.mass ?? known) - others - known), k = this.mass[0] > 0 ? 1 + loose / this.mass[0] : 1;
    this.mass[0] = this.mass[0] > 0 ? this.mass[0] * k : loose;
    this.inertia[0] = this.inertia[0].map((x) => x * k);
    this.M = this.mass.reduce((s, m) => s + m, 0);
    this.middle = [0, 1, 2].map((c) => this.com.reduce((s, p, i) => s + this.mass[i] * p[c], 0) / this.M);
    this.below = this.links.map((l) => this.links.filter((o) => this.mine[o.index] && this.under(o.index, l.index)).map((o) => o.index));       // the link and all it carries
  }

  // ---------------------------------------------------------------- shape

  /** pts[k]: [{ p, mu }] that can touch something; rings[k]: [{ u, r, mu }] round the axis of what spins (m along it, m out). */
  outline() {
    const grip = (i) => i.spec?.grip ?? this.robot.materials?.[i.material]?.grip ?? 0.4;
    this.pts = this.links.map(() => []);
    this.rings = this.links.map(() => null);
    for (const l of this.links) {
      if (!this.mine[l.index]) continue;
      // A band is bolted to nothing: it lies round its sprocket, wherever the design has put it
      const bands = new Set(this.links.map((o) => o.track?.item).filter((k) => k !== undefined));
      const solid = [...l.items.filter((k) => !bands.has(k)), ...(l.track ? [l.track.item] : [])].map((k) => this.items[k]).filter((i) => i && !i.sticker);
      if (this.type[l.index] === 'spin' && l.sweep?.slabs?.length && !l.track) {
        this.rings[l.index] = ringsOf(l, solid, this.items, grip);
        if (this.rings[l.index].length) continue;
        this.rings[l.index] = null;
      }
      const list = [];
      for (const item of solid) {
        const mu = grip(item);
        const add1 = (p) => list.push({ p, mu, item: item.index });
        const hulls = item.hulls?.length ? item.hulls : [boxOf(item)];
        for (const h of hulls) for (let k = 0; k + 2 < h.length; k += 3) add1([h[k], h[k + 1], h[k + 2]]);
      }
      const kept = new Set();
      for (const d of BALL) {
        let best = -Infinity, who = null;
        for (const q of list) { const x = dot(q.p, d); if (x > best + 1e-7) { best = x; who = q; } }
        if (who) kept.add(who);
      }
      // Flat soles: every corner that lies as low as the lowest, as drawn
      const low = min(...list.map((q) => q.p[2])), flat = list.filter((q) => q.p[2] < low + 2e-4);
      for (let a = 0; a < 16 && flat.length; a++) {
        const d = [cos(a * PI / 8), sin(a * PI / 8), 0];
        kept.add(flat.reduce((x, y) => (dot(y.p, d) > dot(x.p, d) + 1e-7 ? y : x)));
      }
      this.pts[l.index] = [...kept];
    }
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const l of this.links) for (const p of this.shell(l.index)) for (let c = 0; c < 3; c++) { box[c] = min(box[c], p[c]); box[c + 3] = max(box[c + 3], p[c]); }
    this.box = box;
    this.size = max(...[0, 1, 2].map((c) => box[c + 3] - box[c]));
  }

  /** Few corners of a link, for what is asked thousands of times: 32 directions are enough to see how something lies. */
  rough(k) {
    this.few ??= [];
    return (this.few[k] ??= (() => {
      const all = this.shell(k), kept = new Set();
      for (const d of FEW) { let best = -Infinity, who = null; for (const p of all) { const x = dot(p, d); if (x > best + 1e-7) { best = x; who = p; } } if (who) kept.add(who); }
      return [...kept];
    })());
  }

  /** All corners of a link as drawn; what spins as rings of 24. */
  shell(k) {
    this.shells ??= [];
    return (this.shells[k] ??= this.corners(k));
  }

  corners(k) {
    if (!this.rings[k]) return this.pts[k].map((q) => q.p);
    const [x, y] = aside(this.axis[k]);
    return this.rings[k].flatMap(({ u, r }) => Array.from({ length: 24 }, (_, i) => {
      const a = (i * PI) / 12;
      return add(add(this.at[k], mul(this.axis[k], u)), add(mul(x, r * cos(a)), mul(y, r * sin(a))));
    }));
  }

  // ---------------------------------------------------------------- names

  nameLinks() {
    let labels = null;
    try { labels = labelsOf(this.robot).links; } catch { /* a robot made by hand for a test */ }
    return this.links.map((l, k) => labels?.[k] ?? String(l.id).replace(/_/g, ' '));
  }

  // ---------------------------------------------------------------- what gives the current

  current() {
    const { circuit } = this.robot, packs = this.items.filter((i) => i.kind === 'battery' && this.mine[i.link]);
    this.feeds = circuit?.feeds ?? {};
    // The label says 3.7 V a cell; charged it has 4.2, and over the first minute of a fight about 4.1
    const fresh = packs.map((i) => FRESH[Object.keys(FRESH).find((k) => String(i.spec.chemistry ?? 'lipo').toLowerCase().replace(/[^a-z]/g, '').includes(k)) ?? 'lipo']);
    this.label = circuit?.volts ?? 0;
    this.volts = this.label * (fresh.length ? min(...fresh) : 1);
    this.packR = circuit?.R ?? 0;
    this.packA = above(circuit?.maxA, Infinity);
    this.Wh = above(circuit?.Wh, packs.reduce((s, i) => s + (i.spec.Ah ?? 0) * (i.spec.volts ?? 0), 0));
    this.wired = !!circuit;
  }

  /** volts left at a motor that draws so many amps, everything else at rest. */
  /** What is left of the pack's volts when all drives together take so many watts from it. More than V^2 / 4R it can't give: then half of them. */
  loaded(watt) { const V = this.volts, d = V * V - 4 * this.packR * watt; return d > 0 ? (V + sqrt(d)) / 2 : V / 2; }

  supply(item, amps) { return max(0, this.volts - amps * ((this.feeds[item.index]?.ohm ?? 0.01) + this.packR)); }

  // ---------------------------------------------------------------- what turns and pushes

  /**
   * acts: [{ joints: [{ k, r }], sources: [ … ] }]. A source gives for an angle q its least and most (N m, or N for a slide):
   *   move(q)  while it moves the load      hold(q)  when it only has to stand: gears rub, a closed valve shuts the oil in
   *   rate(q)  rad/s without load           back     dead time and time to come up, s
   * passive: springs, [{ k, at(q) }].
   */
  pushers() {
    const { robot } = this;
    this.passive = [];
    this.lacks = [];                                                                     // drives that do nothing, and why
    this.oil = oilOf(this);
    const sources = new Map(), groups = [];
    const give = (k, s) => { if (!sources.has(k)) sources.set(k, []); sources.get(k).push(s); };
    const spring = (d) => { const s = springOf(this, d); if (s) this.passive.push(s); };
    for (const d of robot.drives ?? []) {
      if (!(d.to > 0) || !this.mine[d.to] || d.toItem !== undefined) continue;
      const item = this.items[d.from] ?? null;
      if (d.type === 'spring') { spring(d); continue; }
      if (d.type === 'latch') { if (item) give(d.to, latchOf(this, d, item)); continue; }
      if (d.type === 'brake' || d.type === 'track') continue;
      if (d.works === false) { this.lacks.push({ k: d.to, why: 'its drive cannot work as it is built' }); continue; }
      if (d.type === 'servo' && item) { const s = servoOf(this, d, item); if (s.dead) this.lacks.push({ k: d.to, why: s.dead }); else give(d.to, s); continue; }
      if (d.type === 'ram' && item) { const s = ramOf(this, d, item); if (s.dead) this.lacks.push({ k: d.to, why: s.dead }); else give(d.to, s); }
    }
    // Motors through any gearing. One motor that turns several links gives its torque to all of them together
    const users = new Map();
    for (const k of this.joints) {
      const found = motorsOf(robot, k).filter((m) => m.motor.kind !== 'servo' && m.motor.kind !== 'ram');
      for (const m of found) {
        const s = motorOf(this, k, m);
        if (s.dead) { this.lacks.push({ k, why: s.dead }); continue; }
        const list = users.get(m.motor.index) ?? [];
        list.push({ k, m, s });
        users.set(m.motor.index, list);
      }
    }
    for (const list of users.values()) {
      if (list.length === 1 || list[0].m.half) for (const { k, s } of list) give(k, s);
      else groups.push(list);
    }
    this.acts = [];
    const inGroup = new Set();
    for (const list of groups) {
      const alone = list.every(({ k }) => !sources.has(k) && !inGroup.has(k));
      if (!alone) { for (const { k, s } of list) give(k, { ...s, move: (q) => s.move(q).map((x) => x / list.length), hold: (q) => s.hold(q).map((x) => x / list.length) }); continue; }
      const first = list[0];
      for (const { k } of list) inGroup.add(k);
      this.acts.push({ joints: list.map(({ k, m }) => ({ k, r: (first.m.ratio * first.m.eff) / (m.ratio * m.eff) })), sources: [first.s] });
    }
    for (const [k, list] of sources) if (!inGroup.has(k)) this.acts.push({ joints: [{ k, r: 1 }], sources: list });
    this.acts.sort((a, b) => a.joints[0].k - b.joints[0].k);
    this.actOf = new Map(this.acts.flatMap((a) => a.joints.map(({ k }) => [k, a])));
    for (const a of this.acts) a.item = a.sources.find((s) => s.item)?.item ?? null;
    this.lacks = this.lacks.filter(({ k }) => !this.actOf.has(k));
  }

  /** [least, most] of one act at the joint angles q; how: 'move' | 'hold' */
  cap(act, q, how) {
    const at = q[act.joints[0].k];
    let lo = 0, hi = 0;
    for (const s of act.sources) { const [a, b] = s[how](at); lo += a; hi += b; }
    return [lo, hi];
  }

  rate(act, q) { return act.sources.reduce((r, s) => (s.rate ? min(r, s.rate(q[act.joints[0].k])) : r), Infinity); }

  /** What it draws (A, W lost) for a torque that is `share` of its most. */
  back(act) { return max(0, ...act.sources.map((s) => s.back ?? 0)); }
}

// ---------------------------------------------------------------- shapes

function aside(axis) {
  const x = unit(abs(axis[2]) > 0.95 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 0, 1]));
  return [x, cross(axis, x)];
}

const boxOf = (item) => [item.min, item.max].flatMap((a) => [item.min, item.max].flatMap((b) => [item.min, item.max].flatMap((c) => [a[0] / 1000, b[1] / 1000, c[2] / 1000])));

// Of the outline of something round, only what sticks out can touch a floor: its hull, walked along the axis
function ringsOf(link, solid, items, grip) {
  const all = link.sweep.slabs.flatMap((s) => [{ u: s.from, r: s.r, item: s.item }, { u: s.to, r: s.r, item: s.item }]).filter((s) => s.r > 0).sort((a, b) => a.u - b.u || b.r - a.r);
  const out = [];
  for (const p of all) {
    if (out.length && abs(out.at(-1).u - p.u) < 1e-6) continue;
    while (out.length > 1) {
      const [a, b] = out.slice(-2);
      if ((b.r - a.r) * (p.u - a.u) <= (p.r - a.r) * (b.u - a.u) + 1e-12) out.pop(); else break;
    }
    out.push(p);
  }
  const tyre = solid.find((i) => i.spec?.grip)?.spec.grip;
  return out.map(({ u, r, item }) => ({ u, r, mu: tyre ?? (items[item] ? grip(items[item]) : 0.4), item }));
}

// ---------------------------------------------------------------- levers

/** Length between two pins and how much it grows for every radian (or metre) of the joint. */
export function strut(link, base, tip) {
  const rel = sub(tip, link.at), axis = unit(link.axis), along = dot(rel, axis), arm = sub(rel, mul(axis, along)), side = cross(axis, arm), still = add(link.at, mul(axis, along));
  return (q) => {
    const c = cos(q), s = sin(q), slide = link.type === 'slide';
    const p = slide ? add(tip, mul(axis, q)) : add(still, add(mul(arm, c), mul(side, s))), d = sub(p, base), length = len(d) || 1e-9;
    return { length, lever: dot(d, slide ? axis : sub(mul(side, c), mul(arm, s))) / length };
  };
}

function springOf(body, d) {
  const spec = body.items[d.from]?.spec ?? {}, link = body.links[d.to];
  if (d.works === false) return null;
  if (d.torsion ?? (spec.type === 'torsion' || !d.base || !d.tip)) {
    const rate = above(spec.rate, 0), most = above(spec.maxNm, Infinity), wound = d.preload || 0;
    return { k: d.to, item: d.from, at: (q) => clamp(rate * (wound - q), -most, most) };
  }
  const reach = strut(link, d.base, d.tip), rate = above(spec.rate, 0) * 1000, free = above(d.free, above(spec.free, reach(0).length * 1000) / 1000), most = above(spec.maxN, Infinity) * 1.5, pulls = !!d.pulls;
  const more = (d.preload || 0) / 1000;
  return { k: d.to, item: d.from, at: (q) => {
    const { length, lever } = reach(q), x = free + more - length;
    return (pulls ? x < 0 : x > 0) ? clamp(rate * x, -most, most) * lever : 0;
  } };
}

// ---------------------------------------------------------------- sources

const fixed = (lo, hi) => () => [lo, hi];

/** Why a part gets no current or no signal, as a builder would say it, or null. */
function unfed(body, item) {
  if (!body.wired) return null;
  const f = body.feeds[item.index];
  if (!f) return null;
  const board = body.robot.circuit.receiver, radio = board && board.item === f.from ? board : null;
  if (f.ok && radio && (radio.source === null || radio.dead)) return 'the board that tells it what to do gets no current';
  if (f.ok) return null;
  return { signal: 'nothing tells it what to do: no signal lead', power: 'it gets no current', return: 'one of its two leads is missing', supply: 'it gets no current', controller: 'no controller feeds it', phase: 'one of its leads is missing', reversed: 'its plus and minus are swapped' }[f.missing] ?? 'it is not wired up';
}

function servoOf(body, d, item) {
  const { spec } = item, dead = unfed(body, item);
  if (dead) return { dead };
  const joint = !!spec.torque, eff = above(spec.eff, 0.7), Nm = min(above(spec.Nm, 1), above(d.slipNm, Infinity), above(d.breakNm, Infinity));
  const rated = above(spec.volts, 6), fed = item.ports?.power && body.volts > 0, has = fed ? body.volts : rated;
  if (fed && body.label < 0.55 * rated) return { dead: `it is made for ${rated} V and gets ${Math.round(body.label)}` };
  // The gears rub: to push a load it loses a share, and by the same share a load has a harder time pushing it back
  const fast = (above(spec.degPerSec, 400) * PI) / 180, hold = min(Nm / (eff * eff), above(d.slipNm, Infinity), above(spec.breakNm, Infinity));
  const stall = above(spec.stallA, Nm / (((0.94 * rated) / fast) * eff)), R = above(spec.R, rated / stall), heatJ = above(spec.heatJ, stall * rated * 25);
  return {
    kind: 'servo', item, what: 'drive', move: fixed(-Nm, Nm), hold: fixed(-hold, hold), rate: () => fast * min(1.15, has / rated), back: joint ? 0.01 : 0.03,
    inertia: above(spec.inertia, ((Nm / eff) * 0.03) / fast), amps: stall, R, volts: has, heatJ, cools: above(spec.coolW > 0 ? heatJ / spec.coolW : 0, 120), most: Nm, eff,
  };
}

function motorOf(body, k, m) {
  const { motor: item, ratio, eff } = m, { spec } = item;
  if (spec.group === 'oilmotor') {
    const o = body.oil.of(item);
    if (o.dead) return { dead: o.dead };
    const D = ((above(spec.ccm, 80) * 1e-6) / (2 * PI)) * above(spec.gear, 1), Nm = D * o.bar * BAR * 0.9 * ratio * eff, hold = (D * 1.2 * o.bar * BAR * ratio) / 0.9;
    return { kind: 'oil', item, what: 'oil motor', move: fixed(-Nm, Nm), hold: fixed(-hold, hold), rate: () => o.flow / D / ratio, back: 0.1, most: Nm, area: () => D * ratio, inertia: 0, litres: (a, b) => 1000 * D * ratio * abs(b - a) };
  }
  if (spec.group === 'engine') {
    const curve = spec.curve ?? [[1000, 80]], best = max(...(m.gears ?? [ratio]).map((r) => max(...curve.map(([, T]) => T)) * r)) * eff * (m.half ? 0.5 : 1);
    const top = ((spec.maxRpm ?? curve.at(-1)[0]) * RPM) / min(...(m.gears ?? [ratio]));
    return { kind: 'engine', item, what: 'engine', move: fixed(-0.6 * best, best), hold: fixed(-0.3 * best, 0.3 * best), rate: () => top, back: 0.3, most: best, inertia: 0 };
  }
  const dead = unfed(body, item);
  if (dead) return { dead };
  const f = body.feeds[item.index], esc = f?.esc !== null && f?.esc !== undefined ? body.items[f.esc].spec : null;
  const kt = 1 / (above(spec.rpmV, above(spec.kv, 500) / above(spec.ratio, 1)) * RPM), limit = min(above(spec.maxA, 50), esc ? above(esc.burst, above(esc.amps, 60) * 1.2) : Infinity);
  let amps = limit;
  for (let i = 0; i < 6; i++) amps = 0.5 * (amps + min(limit, body.supply(item, amps) / above(spec.R, 0.05)));
  const own = above(spec.eff, above(spec.ratio, 1) > 1 ? 0.8 : 1), all = own * eff, breaks = min(...m.path.map((i) => above(body.robot.drives[i].slipNm, Infinity)), ...m.path.map((i) => above(body.robot.drives[i].breakNm, Infinity)), Infinity);
  const Nm = min(max(0, amps - above(spec.I0, 0)) * kt * all * ratio, breaks), hold = all < 0.5 ? breaks : min(Nm / (all * all), breaks);
  const heatJ = above(spec.heatJ, 1500);
  return {
    kind: 'motor', item, what: 'motor', move: fixed(-Nm, Nm), hold: fixed(-hold, hold), rate: () => max(0, body.volts - 2 * above(spec.I0, 0.3) * above(spec.R, 0.05)) / kt / ratio, back: 0.02,
    inertia: above(spec.inertia, 1e-6) * ratio * ratio, amps, R: above(spec.R, 0.05), volts: body.volts, heatJ, cools: above(spec.coolW > 0 ? heatJ / spec.coolW : 0, 150), most: Nm, eff: all,
  };
}

function ramOf(body, d, item) {
  const { spec } = item, link = body.links[d.to];
  if (!d.base || !d.tip) return { dead: 'its two pins are not given' };
  const reach = strut(link, d.base, d.tip), breaks = above(spec.breakN, 6 * above(spec.N, 500));
  // A force along the ram, out (F > 0) or in, as a torque: least and most
  const turn = (out, back) => (q) => { const { lever } = reach(q), a = min(out, breaks) * lever, b = -min(back, breaks) * lever; return a > b ? [b, a] : [a, b]; };
  const speed = (v) => (q) => v / max(abs(reach(q).lever), 1e-4);
  const lever = (q) => reach(q).lever;
  if (groupOf(item) === 'ram') {
    const o = body.oil.of(item);
    if (o.dead) return { dead: o.dead };
    const front = (PI / 4) * (above(spec.bore, 50) / 1000) ** 2, rear = front - (PI / 4) * (above(spec.rod, 0.55 * above(spec.bore, 50)) / 1000) ** 2, rub = 0.012 * front * o.bar * BAR;
    const push = front * o.bar * BAR - rub, pull = rear * o.bar * BAR - rub, area = (q) => { const l = abs(lever(q)); return 0.5 * (front + rear) * l; };
    return { kind: 'oil', item, what: 'ram', move: turn(push, pull), hold: turn(1.2 * front * o.bar * BAR + rub, 1.2 * rear * o.bar * BAR + rub), rate: speed(o.flow / front), back: 0.1, lever, most: push, area, inertia: 0,
      litres: (a, b) => { const d = reach(b).length - reach(a).length; return 1000 * (d > 0 ? front * d : -rear * d); } };
  }
  if (spec.kind === 'electric' || item.ports?.leads || item.ports?.power) {
    const dead = unfed(body, item);
    if (dead) return { dead };
    const N = above(spec.N, 300), v = above(spec.speed, 20) / 1000, volts = above(spec.volts, 12), amps = above(spec.maxA, (N * v) / volts / 0.4);
    // The screw holds what stands on it by itself
    return { kind: 'screw', item, what: 'electric ram', move: turn(N, N), hold: turn(breaks, breaks), rate: speed(v * min(1.2, body.volts / volts || 1)), back: 0.03, lever, most: N, inertia: 0, amps, R: volts / amps, volts, heatJ: above(spec.heatJ, amps * volts * 14), cools: 200, eff: 0.4, self: true };
  }
  const N = above(spec.N, 300), front = above(spec.bore, 25) ** 2, back = item.ports?.B ? N * (1 - above(spec.rod, 0.3 * above(spec.bore, 25)) ** 2 / front) : 0;
  return { kind: 'gas', item, what: 'gas ram', move: turn(N, back), hold: turn(N, back), rate: speed(2), back: 0.05, lever, most: N, inertia: 0, rough: true };
}

function latchOf(body, d, item) {
  const { spec } = item, link = body.links[d.to], N = above(d.holdN, above(spec.holdN, 1500)), Nm = link.type === 'slide' ? N : above(spec.holdNm, N * above(link.radius, 0.1));
  return { kind: 'latch', item, what: 'latch', move: fixed(0, 0), hold: (q) => (abs(q) < 0.02 ? [-Nm, Nm] : [0, 0]), back: 0, most: Nm, inertia: 0 };
}

// ---------------------------------------------------------------- oil

/** What the pumps give, and for every ram and oil motor whether the oil gets there: { bar, flow (m3/s) } or { dead: why }. */
function oilOf(body) {
  const { items, robot } = body, all = (g) => items.filter((i) => groupOf(i) === g);
  const pumps = all('pump'), banks = all('valve'), tanks = all('oiltank'), users = [...all('ram'), ...all('oilmotor')];
  const none = { pumps: [], litres: 0, flow: 0, bar: 0, W: 0, of: () => ({ dead: 'there is no oil pump' }) };
  if (!users.length && !pumps.length) return none;
  let stops = [];
  // What a part itself is told, not its hoses: a hose that is too short at the end of the way still brings oil, and is among the notes
  try { stops = plumbed(robot).filter((f) => f.level === 'stop'); } catch { /* a robot made by hand for a test */ }
  const lines = linesOf(robot.circuit?.wires ?? []);
  const turned = pumps.map((p) => {
    const d = (robot.drives ?? []).find((x) => x.toItem === p.index && x.works !== false), by = d ? items[d.from] : null;
    if (!by) return null;
    const ratio = above(d.ratio, 1), wear = clamp(p.spec.wear ?? 0, 0, 1), ccm = above(p.spec.ccm, 16);
    let rpm, W;
    if (groupOf(by) === 'engine') {
      const curve = by.spec.curve ?? [[1000, 80]], good = 1 - 0.25 * clamp(by.spec.wear ?? 0, 0, 1);
      [W, rpm] = curve.map(([n, T]) => [n * RPM * T * good, n]).reduce((a, b) => (b[0] > a[0] ? b : a));
    } else { W = 0.5 * body.volts * above(by.spec.maxA, 50) * 0.5; rpm = 0.5 * above(by.spec.rpmV, 60) * body.volts; }
    return { p, by, W: W * 0.92, flow: ((ccm * 1e-6 * rpm) / ratio / 60) * (0.98 - 0.25 * wear * wear) };
  }).filter(Boolean);
  const litres = tanks.reduce((s, t) => s + above(t.spec.filled, above(t.spec.litres, 20)), 0);
  const flow = turned.reduce((s, t) => s + t.flow, 0), W = [...new Map(turned.map((t) => [t.by.index, t.W])).values()].reduce((s, x) => s + x, 0);
  const bankOf = (item) => {
    for (const port of Object.keys(item.ports ?? {})) {
      const e = follow(items, lines, { item: item.index, port }).find((x) => groupOf(items[x.item]) === 'valve');
      if (e) return items[e.item];
    }
    return null;
  };
  // The engine sets a second limit: at working pressure it can push no more oil than its power allows
  const press = max(1, ...banks.map((b) => above(b.spec.bar, 200))) * BAR;
  return {
    gives: 1000 * min(flow, W > 0 ? W / press : Infinity),                                // l/s of all pumps, at full pressure
    pumps: turned, litres, flow, W, bar: max(0, ...banks.map((b) => above(b.spec.bar, 200))),
    of(item) {
      if (!turned.length) return { dead: pumps.length ? 'nothing turns the oil pump' : 'there is no oil pump' };
      const why = stops.find((f) => f.where === item.id);                                 // in the words of the plumbing: "the oil that creeps past its gears has no way back"
      if (why) return { dead: why.say.replace(`${item.id}: `, '').split(/\. /)[0].replace(/\.$/, '') };
      const bank = bankOf(item);
      if (!bank) return { dead: 'no hose leads from a valve to it' };
      // The relief valve sets the pressure; a pump also slips. One section lets through what it is rated for
      const bar = min(above(bank.spec.bar, 200), 1.05 * above(turned[0].p.spec.bar, 210)) - 8;
      return { bar, flow: min(flow, above(bank.spec.lMin, 60) / 6e4), bank };
    },
  };
}
