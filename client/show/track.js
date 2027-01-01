// What the tape says about the machines, for somebody who has read it already: where their outlines are at any second, what hits what,
// what stands in front of what, and when it is quiet. No graphics card and no page in here, so that test/camera.mjs runs it in Node.
//
//   const track = new Track(tape, { scale, half, lid })      tape: client/box/tape.js, also while it is still being read
//   track.read()               takes in the events that have come since. Before every use
//   track.known                up to here (s) everything is known         track.kind   'bot' | 'mech'
//   track.sample(side, k)      the machine at k * STEP: { p: corners (m), n, lo, hi, mid, r } of what still belongs to it then
//   track.at(side, t)          the same at any second
//   track.blows                [{ t, J, at, on, by, how, e }] in order. solid: from this energy on a blow is a solid one in this fight
//   track.heat(t)              0 quiet … 1 and more: nobody cuts here. Blows from 0.9 s before to 0.8 s after, and machines in the air
//   track.seen(from, to, t)    share of the point `to` that one sees from there, 0 … 1: other parts may stand in the way
//   track.falls                something tall goes over: [{ side, t0, t, t1 }]
//   track.rises                … and gets up again, or tries to: [{ side, t0, t, t1, stood }]. t0: it begins to lift itself, t1: it stands, or lies again. put: the referee
//                              has stood it up, from one picture to the next (sim/judge.js, standUp)
//   track.count(t)             { side, n } of whoever is being counted, or null
//   track.fires                [{ t, side, item }]      track.where(side, item, t, out)   where a part is, on its machine or off it

import { blowOf } from '../../sim/scale.js';

const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const STEP = 0.05;                                   // s between two samples
export const LIGHT = { bot: 14 };                            // J at 13.6 kg: below that no blow is a solid one, however little else happens. For mechs it is the referee's own number
export const BEFORE = 0.9, AFTER = 0.8;                     // s round a solid blow in which nobody cuts
const FAR_OFF = 1e9;

// the smallest box round a mesh of the tape (mm)
function boundsOf(mesh, lo, hi) {
  if (!mesh?.v) return false;
  const raw = atob(mesh.v), bytes = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) bytes[k] = raw.charCodeAt(k);
  const v = new Float32Array(bytes.buffer, 0, bytes.length >> 2);
  for (let k = 0; k < v.length; k++) { const c = k % 3; if (v[k] < lo[c]) lo[c] = v[k]; if (v[k] > hi[c]) hi[c] = v[k]; }
  return v.length > 2;
}

// One machine, as boxes on the bodies that carry them. What spins is as wide as its circle and rides on what it is mounted on
class Machine {
  constructor(tape, side, model) {
    Object.assign(this, { tape, side, model, links: model.links ?? [], out: new Float64Array(7), samples: [], eras: [] });
    this.name = (k) => `${side}:${this.links[k]?.id ?? 'frame'}`; this.first = this.name(0); this.mass = model.mass ?? 13;
    this.pinned = this.pinnedLinks(); this.items = []; this.byId = new Map();
    for (const item of model.items ?? []) this.take(item);
    this.units = this.unitsOf(); this.size = Math.max(0.12, Math.hypot(...[0, 1].map((k) => ((model.max?.[k] ?? 150) - (model.min?.[k] ?? -150)) / 1000)) / 2); this.tall = Math.max(0.05, ((model.max?.[2] ?? 100) - (model.min?.[2] ?? 0)) / 1000);
    if (this.units.length > 1) this.size *= 0.6;
  }

  pinnedLinks() {                                           // cranks and legs go round without being a weapon
    const set = new Set(); for (const p of this.model.pins ?? []) if (p.type !== 'rope') for (let k of [p.a, p.b]) for (let n = 0; n < 9 && k > 0; n++) { set.add(k); k = this.links[k]?.parent ?? 0; }
    return set;
  }

  rootOf(k) { const { links } = this; while (links[k] && links[k].type !== 'free' && links[k].parent >= 0) k = links[k].parent; return k; }

  take(item) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; if (item.sticker || !boundsOf(item.mesh, lo, hi)) return;
    for (let c = 0; c < 3; c++) { lo[c] /= 1000; hi[c] /= 1000; } let k = item.link ?? 0;
    for (let n = k; n > 0; n = this.links[n]?.parent ?? 0) {
      const l = this.links[n]; if (l?.type !== 'spin' || this.pinned.has(n)) continue;
      k = Math.max(0, l.parent); const axis = l.axis ?? [0, 1, 0], at = l.at.map((x) => x / 1000);
      const r = Math.hypot(...[0, 1, 2].map((c) => (Math.abs(axis[c]) > 0.7 ? 0 : Math.abs((lo[c] + hi[c]) / 2 - at[c]) + (hi[c] - lo[c]) * 0.4)));
      for (let c = 0; c < 3; c++) if (Math.abs(axis[c]) <= 0.7) { lo[c] = at[c] - r; hi[c] = at[c] + r; }
    }
    const i = { id: item.id, link: item.link ?? 0, body: k, root: this.rootOf(k), lo, hi, lost: FAR_OFF, off: null, mass: item.mass ?? 0 }; this.items.push(i); this.byId.set(i.id, i);
  }

  // An entry can be several machines that drive about by themselves
  unitsOf() {
    const n = new Map(); for (const i of this.items) n.set(i.root, (n.get(i.root) ?? 0) + 1);
    const list = [...n].filter(([k, many]) => k === 0 || many > 4).map(([k]) => k).sort((a, b) => a - b); return list.length ? list : [0];
  }

  // items that came off (their own body from then on), or a whole link that came off its joint and keeps its name
  lose(e) {
    const own = this.links.findIndex((l, k) => k > 0 && this.name(k) === e.body), gone = (i) => { if (i.lost > e.t) { i.lost = e.t; i.off = e.body ?? null; } };
    for (const id of e.items ?? []) { const i = this.byId.get(id); if (i) gone(i); } if (own > 0) for (const i of this.items) if (i.link === own) gone(i);
    this.eras.length = 0; this.scenes = null; const from = Math.floor(e.t / STEP); for (let k = from; k < this.samples.length; k++) this.samples[k] = undefined;
  }

  // what is still on at t: for every body the box round everything it carries
  era(t) {
    let e = this.eras.find((x) => t >= x.from && t < x.to); if (e) return e;
    e = { from: 0, to: FAR_OFF, hulls: [], parts: [] }; for (const i of this.items) if (i.lost <= t) e.from = Math.max(e.from, i.lost); else e.to = Math.min(e.to, i.lost);
    for (const unit of this.units) {
      const boxes = new Map(); for (const i of this.items) { if (i.lost <= t || i.root !== unit) continue; let b = boxes.get(i.body); if (!b) boxes.set(i.body, b = { name: this.name(i.body), lo: [...i.lo], hi: [...i.hi], items: [] }); b.items.push(i); for (let c = 0; c < 3; c++) { b.lo[c] = Math.min(b.lo[c], i.lo[c]); b.hi[c] = Math.max(b.hi[c], i.hi[c]); } }
      e.hulls.push([...boxes.values()]);
    }
    this.eras.push(e); return e;
  }

  // corners of all boxes in the world at t. With several units: the one given
  outline(t, unit = 0) {
    const { tape, out } = this, hulls = this.era(t).hulls[unit] ?? [], p = new Float32Array(Math.max(1, hulls.length) * 24), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let n = 0;
    for (const h of hulls) {
      if (!tape.pose(h.name, t, out)) continue;
      for (let c = 0; c < 8; c++) { place(out, c & 1 ? h.hi[0] : h.lo[0], c & 2 ? h.hi[1] : h.lo[1], c & 4 ? h.hi[2] : h.lo[2], _p); for (let a = 0; a < 3; a++) { p[n * 3 + a] = _p[a]; if (_p[a] < lo[a]) lo[a] = _p[a]; if (_p[a] > hi[a]) hi[a] = _p[a]; } n++; }
    }
    if (!n) { const [x, y, z] = tape.pose(this.first, t, out) ? out : [0, 0, 0.1]; for (let a = 0; a < 3; a++) { const c = [x, y, z][a]; lo[a] = c - 0.1; hi[a] = c + 0.1; } p.set([x, y, z]); n = 1; }
    const mid = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2); return { t, p, n, lo, hi, mid, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 };
  }
}

export class Track {
  constructor(tape, { scale = 1, half = 3.5, lid = 3 } = {}) {
    Object.assign(this, { tape, scale, half, lid, done: 0, blows: [], fires: [], flips: [], losses: [], falls: [], rises: [], upTo: [0, 0], solid: 110, top: 0 });
    this.machines = (tape.head?.robots ?? []).map((m, side) => new Machine(tape, side, m)); this.pair = this.machines.length > 1;
    const { head } = tape; this.kind = head?.arena?.kind ?? head?.kind ?? (head?.robots?.some((r) => r.mech) ? 'mech' : 'bot');
    // how much a joule means here: the weight decides, as in sim/scale.js
    this.unit = Math.max(0.02, this.machines.reduce((a, m) => a + m.mass, 0) / Math.max(1, this.machines.length) / 13.6);
    this.read();
  }

  get known() { const { tape } = this; return tape.ended ? Math.max(tape.length, tape.until) : tape.until; }

  // Replacement pictures may already have arrived in the same read as 'back'. Only the old events
  // before the cut are still in the lists. Leave the new ones for read(), even on a complete recording.
  cut(to) {
    const before = (e) => e.t < to - 1e-6;
    for (const name of ['blows', 'losses', 'fires', 'flips']) this[name] = this[name].filter((x) => before(x.e ?? x));
    this.done = Math.min(this.done, this.tape.events.findLastIndex(before) + 1);
    this.top = Math.max(0, ...this.blows.map((b) => (this.kind === 'mech' && b.by == null ? 0 : b.J)));
    for (const m of this.machines) { m.samples.length = Math.min(m.samples.length, Math.floor(to / STEP)); m.eras.length = 0; for (const i of m.items) if (i.lost >= to) { i.lost = FAR_OFF; i.off = null; } } this.scenes = null;
    this.falls = this.falls.filter((f) => f.t < to); this.rises = this.rises.filter((f) => f.t < to); for (const f of [...this.falls, ...this.rises]) if (f.up >= to || f.shut >= to) { f.over = f.stood = false; f.up = f.shut = undefined; } this.upTo = this.upTo.map((n) => Math.min(n, Math.floor(to / 0.1)));      // `tips` looks at the new pictures again
  }

  read() {
    const { events } = this.tape; if (this.done > events.length) { this.done = 0; this.blows = []; this.falls = []; this.rises = []; this.upTo = [0, 0]; }
    for (; this.done < events.length; this.done++) {
      const e = events[this.done], side = e.side ?? e.on, m = this.machines[side];
      if (e.e === 'hit' && e.at) { this.blows.push({ t: e.t, J: e.J ?? 0, at: e.at, on: e.on, by: e.by, how: e.how, e }); this.top = Math.max(this.top, this.kind === 'mech' && e.by == null ? 0 : e.J ?? 0); }          // two tonnes that come down on the floor make no blow of the other one small
      // metal that bends takes the energy that a small machine puts into sparks: for a large one that is the blow
      else if (e.e === 'form' && e.spent > 0 && m) { const s = this.at(side, e.t); this.blows.push({ t: Math.max(0, e.t - (e.ms ?? 100) / 1000), J: e.spent, at: this.nearest(side, e.t) ?? s.mid, on: side, by: 1 - side, how: 'bend', e }); this.top = Math.max(this.top, e.spent); this.unsorted = true; }
      else if (e.e === 'off' && m) { m.lose(e); this.losses.push({ t: e.t, side, items: e.items ?? [], body: e.body }); }
      else if (e.e === 'fire' && m) this.fires.push({ t: e.t, side, item: e.item }); else if (e.e === 'flip') this.flips.push({ t: e.t, side });
      else if (e.e === 'ref' && e.stood && m) { const t = Math.ceil(e.t * this.tape.fps - 0.01) / this.tape.fps; this.rises.push({ side, put: true, t0: t, t, t1: t + 1.5, over: true, stood: true, shut: t }); }
    }
    if (this.unsorted) { this.blows.sort((a, b) => a.t - b.t); this.unsorted = false; }
    this.tips();
    this.solid = Math.max(this.kind === 'mech' ? blowOf(Math.min(...this.machines.map((m) => m.mass || 13.6))) : LIGHT.bot * this.unit, Math.min(110 * this.unit, this.top * 0.16));
  }

  // Something tall that goes over takes a second or two for it, and that is as much to look at as any blow: from the moment it leans too far until it lies there.
  // { side, t0: it begins to lean, t: it is past saving, t1: it lies }
  tips() {
    const DT = 0.1, end = this.tape.until - 0.05; for (const m of this.machines) {
      if (m.tall < Math.max(0.3, m.size)) continue; const { side } = m, up = (t) => (this.tape.pose(m.first, t, m.out) ? 1 - 2 * (m.out[3] ** 2 + m.out[4] ** 2) : 1);
      for (let n = this.upTo[side]; n * DT < end; n = this.upTo[side] = n + 1) {
        const t = n * DT, last = this.falls.findLast?.((f) => f.side === side); if (last && !last.over) this.lifts(side, t, up, last); if (up(t) > 0.55 || (last && !last.over)) { if (last && !last.over && up(t) > 0.85) { last.over = true; last.up = t; } continue; }
        let t0 = t; while (t0 > (last?.up ?? 0) && t - t0 < 2.5 && up(t0) < 0.93) t0 -= DT; this.falls.push({ side, t0: Math.max(0, t0), t, t1: t + 1.1, over: false });
      }
    }
  }

  // It lies there and lifts itself. Half way up it is known, and then it is looked for where that began. Shut when it stands or is down again
  lifts(side, t, up, fall) {
    const was = this.rises.findLast?.((r) => r.side === side && !(r.put && r.t > t)), u = up(t); if (was?.put && was.t > fall.t) return;
    if (!was || was.over) { if (u < 0.45 || t < fall.t + 0.8) return; let t0 = t; while (t - t0 < 2 && t0 > fall.t + 0.5 && up(t0) > 0.25) t0 -= 0.1; this.rises.push({ side, t0: t0 - 0.3, t, t1: t + 1.4, over: false, stood: false }); return; }
    if (u > 0.85) Object.assign(was, { over: true, stood: true, shut: t, t1: t + 0.7 }); else if (u < 0.2 && up(t - 0.2) < 0.2) Object.assign(was, { over: true, shut: t, t1: t }); else was.t1 = Math.max(was.t1, t + 1.0);
  }

  fallAt(t, before = 0, after = 0) { return this.falls.find((f) => t >= f.t0 - before && t <= f.t1 + after) ?? null; }

  // the place between the two where they touch, for blows that say only how much metal gave way
  nearest(side, t) { const hit = this.blows.findLast?.((b) => Math.abs(b.t - t) < 0.4); if (hit) return hit.at; if (!this.pair) return null; const a = this.at(side, t).mid, b = this.at(1 - side, t).mid; return a.map((x, c) => (x + b[c]) / 2); }

  // of an entry made of several machines, the one that matters: the nearest to the other side
  unitAt(side, t) {
    const m = this.machines[side]; if (m.units.length < 2 || !this.pair) return 0; const { tape } = this, o = m.out, other = this.machines[1 - side]; if (!tape.pose(other.first, t, o)) return 0; const [x, y] = o; let best = 0, least = FAR_OFF;
    m.units.forEach((k, n) => { if (!tape.pose(m.name(k), t, o)) return; const d = Math.hypot(o[0] - x, o[1] - y) * (n ? 1 : 0.7); if (d < least) { least = d; best = n; } }); return best;
  }

  at(side, t) { return this.machines[side].outline(clamp(t, 0, Math.max(0, this.known - 1e-3)), this.unitAt(side, t)); }

  sample(side, k) { const s = this.machines[side].samples; k = Math.max(0, k); return (s[k] ??= this.at(side, k * STEP)); }

  // a solid blow so near that nobody cuts
  busy(t, before = BEFORE, after = AFTER) { if (this.falls.length && this.fallAt(t, 0.3)) return true; for (let k = this.from(t - after); k < this.blows.length && this.blows[k].t <= t + before; k++) if (this.blows[k].J >= this.solid) return true; return false; }

  forget() { for (const m of this.machines) m.samples.length = 0; }        // the tape was put aside for another one

  // --- when it is quiet ---------------------------------------------------------------------------------------------

  // index of the first blow at or after t
  from(t) { const { blows } = this; let a = 0, b = blows.length; while (a < b) { const m = (a + b) >> 1; if (blows[m].t < t) a = m + 1; else b = m; } return a; }

  heat(t) {
    let hot = 0; for (let k = this.from(t - AFTER); k < this.blows.length && this.blows[k].t <= t + BEFORE; k++) { const b = this.blows[k], d = b.t - t, near = d > 0 ? 1 - Math.max(0, d - 0.35) / BEFORE : 1 + Math.max(-0.7, d + 0.1); hot += Math.min(2.5, b.J / this.solid) * (b.J >= this.solid ? 1 : 0.35) * near; }
    for (let side = 0; side < this.machines.length; side++) { const v = this.speed(side, t), s = this.sample(side, Math.round(t / STEP)), floor = 0.12 * this.scale; hot += clamp((Math.abs(v[2]) - 1.2) / 2) + (s.lo[2] > floor ? 0.6 : 0); }
    return hot;
  }

  // Is it on its feet, and was it just now? When a mech goes over, whoever drives it goes over with it (client/show/pilot.js, leans)
  stands(side, t) { const m = this.machines[side], o = m.out; return [t, t - 0.3, t - 0.6].every((x) => x < 0 || !this.tape.pose(m.first, x, o) || 1 - 2 * (o[3] ** 2 + o[4] ** 2) > 0.7); }

  speed(side, t) { const k = Math.round(t / STEP), a = this.sample(side, k - 1).mid, b = this.sample(side, k + 1).mid; return [0, 1, 2].map((c) => (b[c] - a[c]) / (2 * STEP)); }

  // energy of the solid blows between two seconds, in solid ones
  work(a, b) { let sum = 0; for (let k = this.from(a); k < this.blows.length && this.blows[k].t < b; k++) if (this.blows[k].J >= this.solid * 0.5) sum += this.blows[k].J / this.solid; return sum; }

  gap(t) { if (!this.pair) return 0; const k = Math.round(t / STEP), a = this.sample(0, k), b = this.sample(1, k); return Math.max(0, Math.hypot(a.mid[0] - b.mid[0], a.mid[1] - b.mid[1]) - (a.r + b.r) * 0.75); }

  count(t) { const g = this.tape.gauge(t); if (!g) return null; let side = -1, n = 0; g.forEach((x, k) => { if ((x.count ?? 0) > n) { n = x.count; side = k; } }); return side < 0 ? null : { side, n }; }

  // --- what stands in front of what -----------------------------------------------------------------------------------

  where(side, id, t, out = [0, 0, 0]) {
    const m = this.machines[side], i = m?.byId.get(id), o = m?.out; if (!i) return this.at(side, t).mid; const on = t < i.lost || !i.off;
    if (!this.tape.pose(on ? m.name(i.body) : i.off, t, o)) { out[0] = out[1] = 0; out[2] = 0.1; return out; } return place(o, (i.lo[0] + i.hi[0]) / 2, (i.lo[1] + i.hi[1]) / 2, (i.lo[2] + i.hi[2]) / 2, out);
  }

  // everything that stands there at t, kept for the last few seconds asked for: many lines are drawn through one moment
  scene(t) {
    const kept = this.scenes ??= []; for (const x of kept) if (x.t === t) return x; const list = [];
    for (const m of this.machines) for (const hulls of m.era(t).hulls) for (const h of hulls) if (this.tape.pose(h.name, t, m.out)) list.push({ side: m.side, h, o: Float64Array.from(m.out) });
    const made = { t, list }; kept.unshift(made); if (kept.length > 6) kept.pop(); return made;
  }

  // Does a part of a machine cross the line between two points? What begins closer than `near` to the end does not count: it is the thing one looks at.
  crossed(from, to, t, near, only = null) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) || 1, last = 1 - near / long; if (last <= 0) return false;
    for (const { side, h, o } of this.scene(t).list) {
      if (only != null && side !== only) continue; back(o, from, _a); back(o, to, _b); if (!meets(_a, _b, h.lo, h.hi, last)) continue;
      if (h.items.length === 1) return true; for (const i of h.items) if (meets(_a, _b, i.lo, i.hi, last)) return true;
    }
    return false;
  }

  seen(from, at, t) {
    const near = 0.09 * Math.cbrt(this.unit), d = 0.055 * Math.cbrt(this.unit), dx = at[0] - from[0], dy = at[1] - from[1], l = Math.hypot(dx, dy) || 1; let free = 0;
    for (const [side, up] of [[0, 0], [1, 0.6], [-1, 0.6], [0, 1.4]]) { _c[0] = at[0] - (dy / l) * d * side; _c[1] = at[1] + (dx / l) * d * side; _c[2] = Math.max(0.01, at[2] + d * up); if (!this.crossed(from, _c, t, near)) free += 0.25; }
    return free;
  }

  // share of a machine that the other one covers, seen from there
  covered(from, side, t) {
    if (!this.pair) return 0; const m = this.machines[side], list = m.era(t).hulls[this.unitAt(side, t)] ?? []; let all = 0, hid = 0;
    for (const h of list) { if (!this.tape.pose(h.name, t, m.out)) continue; const pose = Float64Array.from(m.out); for (const i of h.items) { place(pose, (i.lo[0] + i.hi[0]) / 2, (i.lo[1] + i.hi[1]) / 2, (i.lo[2] + i.hi[2]) / 2, _c); const w = Math.sqrt((i.hi[0] - i.lo[0]) * (i.hi[1] - i.lo[1]) + (i.hi[2] - i.lo[2]) * 0.1) + 0.01; all += w; if (this.crossed(from, _c, t, 0.02, 1 - side)) hid += w; } }
    return all ? hid / all : 0;
  }
}

// a point given in the frame of a body at rest, out in the world. o: x y z and a quaternion
export function place(o, x, y, z, out) {
  const [px, py, pz, a, b, c, w] = o, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[0] = px + x + w * tx + b * tz - c * ty; out[1] = py + y + w * ty + c * tx - a * tz; out[2] = pz + z + w * tz + a * ty - b * tx; return out;
}
function back(o, p, out) {                                  // and the other way round
  const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2], a = -o[3], b = -o[4], c = -o[5], w = o[6], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[0] = x + w * tx + b * tz - c * ty; out[1] = y + w * ty + c * tx - a * tz; out[2] = z + w * tz + a * ty - b * tx; return out;
}
function meets(a, b, lo, hi, last) {                        // the line a → b enters the box before `last` (share of its length)
  let in0 = 0, out1 = 1;
  for (let c = 0; c < 3; c++) {
    const d = b[c] - a[c]; if (Math.abs(d) < 1e-9) { if (a[c] < lo[c] || a[c] > hi[c]) return false; continue; }
    let p = (lo[c] - a[c]) / d, q = (hi[c] - a[c]) / d; if (p > q) [p, q] = [q, p]; if (p > in0) in0 = p; if (q < out1) out1 = q; if (in0 > out1) return false;
  }
  return in0 < last;
}
const _p = [0, 0, 0], _a = [0, 0, 0], _b = [0, 0, 0], _c = [0, 0, 0];
export { TAU, clamp };
