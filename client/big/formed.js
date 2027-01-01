// Bent, crushed and torn machines on the page. The meshes stay as they were built; one texture for each machine holds what its cells,
// folds, dents and tears are now, and the graphics card puts every corner where bend.js says it is.
//
//   const formed = new Formed(built, model)        built: from look.js buildModel, model: from the head of the tape (with items[].cells)
//   formed.learn(events)                           `form` and `soft` events of this machine, as soon as the tape has them (any order, any number)
//   formed.show(t)                                 the machine as it is at time t. Depends on t alone, so a jump gives what playing through gives
//   formed.work(ms)                                gets ready what comes in the next seconds; call it every picture
//   formed.changed(itemId)                         after updateMesh or split: that part has a new solid
//   formed.rewire(built)                           the machine was built anew, as the arena does when somebody goes back in time
//   formed.pointOf(itemId, [x, y, z] mm) → mm      where a point of a part has gone, now
//   formed.bodyAt(t, pose) → true                  puts [x, y, z, quaternion] of the machine's body into `pose` (which has it as the tape says)
//                                                  while the metal is soft and in the one picture in which it goes stiff again. Then the body is
//                                                  laid on another cell, and half way between two frames of the tape would be nowhere
//   formed.settle(renderer)                        after show(): the card works out where all corners are now, if anything has changed
//   formed.told → { form: ms, soft: ms, cells, … }  what it cost
import { DataTexture, DoubleSide, FloatType, NearestFilter, RGBAFormat } from 'three';
import { SHEET, place, tableOf } from './bend.js';
import { MOST_DENTS, WIDE, sizeOf, write } from './bendgl.js';
import { bendable, bendableDepth } from './metal.js';
import { refine } from './refine.js';
import { Cutter } from './cutter.js';
import { Skins } from './skins.js';
import { pick, softCells, unpackSoft } from './soft.js';

export const AHEAD = 7;
const EVEN = 1e-9, SETS = 3, AT_ONCE = 2;                    // AT_ONCE: so many wait at the thread, so that what is needed soonest is never far back
const bytes = (text) => { const raw = atob(text), out = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k); return out.buffer; };
const REST = [0, 0, 0, 1, 0, 0, 0];

// The same folds can have different angles but exactly the same cut. Only the
// table changes then. Refined meshes are non-indexed and immutable. Check all
// attributes bit for bit (including side of tear) before sharing one.
const originals = new WeakMap();
function sameCut(a, b) {
  if (a.index || b.index || a.attributes.position.count !== b.attributes.position.count) return false;
  const names = Object.keys(a.attributes);
  if (names.length !== Object.keys(b.attributes).length) return false;
  for (const name of names) {
    const x = a.attributes[name], y = b.attributes[name];
    if (!y || x.itemSize !== y.itemSize || x.normalized !== y.normalized || x.array.constructor !== y.array.constructor || x.array.length !== y.array.length) return false;
    const xa = x.array, yb = y.array, n = xa.byteLength;
    let i = 0;
    if ((xa.byteOffset | yb.byteOffset) % 4 === 0) {
      const left = new Uint32Array(xa.buffer, xa.byteOffset, n >>> 2), right = new Uint32Array(yb.buffer, yb.byteOffset, n >>> 2);
      for (; i < left.length; i++) if (left[i] !== right[i]) return false;
      i *= 4;
    }
    if (i < n) {
      const left = new Uint8Array(xa.buffer, xa.byteOffset, n), right = new Uint8Array(yb.buffer, yb.byteOffset, n);
      for (; i < n; i++) if (left[i] !== right[i]) return false;
    }
  }
  return true;
}

export class Formed {
  constructor(built, model) {
    this.built = built; this.model = model; this.told = { form: 0, soft: 0, ready: 0, triangles: 0, late: 0 }; this.cutter = new Cutter();
    // The band of a track has triangles of its own that run round its wheels (bands.js). It is one stiff cell: it asks where that is, and nothing here touches it
    const bands = new Set((model.drives ?? []).map((d) => d.band?.item).filter(Boolean)); let at = 0;
    this.parts = model.items.map((spec, i) => {
      const grid = spec.cells ?? null, size = sizeOf(grid), n = grid ? grid.grid.length : 1, rest = new Float32Array(7 * n); for (let k = 0; k < n; k++) rest.set(REST, 7 * k);
      const part = { i, id: spec.id, band: bands.has(spec.id), grid, n, at, size, rest, own: { value: at }, torn: { value: 0 }, loose: { value: 0 }, on: false, base: null, sets: new Map() }; at += size; return part;
    });
    this.end = at; this.shared = { uBig: { value: null } }; this.skins = new Skins(this.shared); this.room();
    this.pieces = new Map();                                  // body on the tape → part record of a piece that has come off a part
    this.seats = (model.links ?? []).map((l) => ({ at: l.at, axis: l.axis }));
    this.soft = softCells(this.parts);                        // the parts whose cells the soft frames carry, in their order
    this.forms = []; this.softs = []; this.seen = new Set(); this.now = undefined; this.jobs = new Map();
    for (const p of this.parts) { p.whole = new Float32Array(4 * p.size); write(tableOf(p.grid, p.rest), p.whole, 0); this.data.set(p.whole, 4 * p.at); }
    this.texture.needsUpdate = true; this.ready();
  }

  // Every part that can bend has the material for it from the beginning: programs for the graphics card are made before the fight, not in the crash
  ready() { for (const p of this.parts) if (!p.from && !p.band && (p.grid || !this.model.links?.[this.model.items[p.i].link]?.wheel)) { const item = this.itemOf(p); if (item) this.able(p, item); } }

  // One texture for the machine; it grows when pieces come off
  room() {
    const high = Math.max(1, Math.ceil(this.end / WIDE)); if (this.texture && this.high >= high) return;
    const was = this.data; this.high = high; this.data = new Float32Array(high * WIDE * 4); if (was) this.data.set(was);
    this.texture?.dispose(); this.texture = new DataTexture(this.data, WIDE, high, RGBAFormat, FloatType); this.texture.minFilter = this.texture.magFilter = NearestFilter; this.texture.generateMipmaps = false; this.texture.needsUpdate = true; this.shared.uBig.value = this.texture;
  }

  // A piece has the cells of the part it came from, as they were when it broke off, and from then on its own
  cut(e) {
    const of = this.parts.find((p) => p.id === e.item && !p.from); if (!of || !e.body || this.pieces.has(e.body)) return false;
    const p = { ...of, i: this.parts.length, id: null, from: of, body: e.body, born: e.t, at: this.end, own: { value: this.end }, torn: { value: 0 }, loose: { value: 0 }, on: false, base: null, sets: new Map(), slots: null, able: null, now: null }; this.end += of.size;
    this.parts.push(p); this.pieces.set(e.body, p); this.room(); this.data.set(p.whole, 4 * p.at); this.now = undefined; return true;
  }
  /** What the page shows of a part or a piece, or nothing while the piece is still in the whole. */
  itemOf(p) {
    if (!p.from) return this.built.byId.get(p.id) ?? null;
    if (!p.id || !this.built.byId.has(p.id)) p.id = this.built.states?.find((s) => s.node.parent?.name === p.body && s.id.startsWith(`${p.from.id} (piece`))?.id ?? null;
    return p.id ? this.built.byId.get(p.id) : null;
  }

  learn(events) {
    let news = false, since = Infinity;
    for (const e of events) if (e.e === 'split' && this.cut(e)) since = Math.min(since, e.t);
    for (const e of events) {
      if (this.seen.has(e) || (e.e !== 'form' && e.e !== 'soft')) continue;
      this.seen.add(e); news = true;
      if (e.e === 'soft') { this.softs.push({ t: e.from ?? e.t, e, step: e.step, frames: null, n: 0 }); continue; }
      this.forms.push({ t: e.t, e, state: null }); since = Math.min(since, e.t);
    }
    // what was before the news stays as it is, with the triangles that were cut for it
    for (const f of this.forms) if (f.t >= since - 1e-6) f.state = null;
    if (!news) return;
    this.forms.sort((a, b) => a.t - b.t); this.softs.sort((a, b) => a.t - b.t);
    this.softs.forEach((s, k) => { s.n ||= Math.floor((s.e.frames.length * 3) / 4 / 14 / this.soft.cells); s.end = s.t + s.n * s.step; s.first = k && s.t - this.softs[k - 1].end < 2.5 * s.step ? this.softs[k - 1].first : s; });
    for (const s of this.softs) s.first.last = s;
    this.now = undefined;
  }

  // Everything that has happened up to the k-th form: cells, dents and tears of every part that is not as it was built
  state(k) {
    if (k < 0) return NOTHING;
    const f = this.forms[k]; if (f.state) return f.state;
    const before = this.state(k - 1), parts = new Map(before), touched = new Map();
    const of = (i) => { if (!touched.has(i)) { const old = parts.get(i) ?? { cells: this.parts[i].rest, dents: [], torn: [] }, now = { cells: old.cells, dents: old.dents, torn: old.torn }; touched.set(i, now); parts.set(i, now); } return touched.get(i); };
    // which part a line is about: the piece in that body, or the part itself. A piece starts with what the whole had been through
    const to = (i, body) => { const p = body ? this.pieces.get(body) : null; if (p?.from.i !== i) return i; if (!parts.has(p.i)) { const s = this.state(lastBefore(this.forms, Math.min(p.born, f.t - 1e-5))).get(i); if (s) parts.set(p.i, s); } return p.i; };
    for (const { i: whole, body, cells } of f.e.items ?? []) { const i = to(whole, body); if (this.parts[i]) { const c = typeof cells === 'string' ? new Float32Array(bytes(cells)) : Float32Array.from(cells); if (c.length === 7 * this.parts[i].n) of(i).cells = c; } }
    for (const { i: whole, body, ...d } of f.e.dents ?? []) { const i = to(whole, body); if (this.parts[i]) { const s = of(i); s.dents = [...s.dents, d].slice(-MOST_DENTS); } }
    for (const { i: whole, body, seam } of f.e.torn ?? []) { const i = to(whole, body); if (this.parts[i]) { const s = of(i); s.torn = [...s.torn, seam]; } }
    if (f.e.links?.length) { parts.seats = new Map(before.seats ?? []); for (const { i, ...l } of f.e.links) parts.seats.set(i, l); } else parts.seats = before.seats;
    if (f.e.wires?.length) { parts.wires = new Map(before.wires ?? []); for (const { i, path } of f.e.wires) parts.wires.set(i, path); } else parts.wires = before.wires;
    for (const p of this.pieces.values()) if (!parts.has(p.i) && p.born <= f.t) { const s = this.state(lastBefore(this.forms, Math.min(p.born, f.t - 1e-5))).get(p.from.i); if (s) parts.set(p.i, s); }
    for (const [i, s] of touched) { const p = this.parts[i], table = tableOf(p.grid, s.cells, s.dents, s.torn, true); s.table = table; s.block = new Float32Array(4 * p.size); write(table, s.block, 0); }
    parts.fresh = touched; return (f.state = parts);
  }

  show(t) {
    const start = performance.now(), k = lastBefore(this.forms, t), s = this.softAt(t), was = this.now; this.clock = t;
    if (was && was.k === k && !was.s && !s) return false;
    const state = this.state(k), changed = new Set();
    if (!was || was.k !== k) {                                // one form after the other or a jump: the parts that differ
      const old = was ? this.state(was.k) : NOTHING, all = new Set([...old.keys(), ...state.keys()]);
      for (const i of all) { const p = this.parts[i], now = state.get(i), before = was && old.get(i); if (was && now === before) continue; if (now) this.data.set(now.block, 4 * p.at); else this.data.set(p.whole, 4 * p.at); p.now = now ?? null; p.torn.value = now?.torn.length ? 1 : 0; changed.add(i); }
    }
    if (was?.s && !s) for (const i of was.s.parts) { const p = this.parts[i], now = state.get(i); if (now) this.data.set(now.block, 4 * p.at); else this.data.set(p.whole, 4 * p.at); p.torn.value = now?.torn.length ? 1 : 0; changed.add(i); }
    if (!was || was.k !== k) this.seat(state);
    let parts = null;
    if (s) { parts = this.between(s, t, k); for (const i of parts) changed.add(i); }
    this.now = { k, s: s && { parts } };
    if (changed.size) { this.texture.needsUpdate = true; for (const i of changed) this.wear(this.parts[i], state.has(i) || !!parts?.includes(i)); this.count(); }
    const took = performance.now() - start; if (s) this.told.soft = Math.max(this.told.soft, took); else if (changed.size) this.told.form = Math.max(this.told.form, took);
    return changed.size > 0;
  }

  // Wheels and rotors whose bearings have moved turn where they sit now
  seat(state) { this.seats.forEach((own, i) => { const link = this.model.links[i], now = state.seats?.get(i) ?? own; if (link.at !== now.at) { link.at = now.at; link.axis = now.axis ?? own.axis; } }); }

  bodyAt(t, out, frame = null, fps = 60) {
    if (this.forms.length) this.seat(this.state(lastBefore(this.forms, t)));                                // the wheels are turned after this and before show(): on the hubs of now
    const s = this.softAt(t);
    if (s?.e.poses) {
      const run = (s.poses ??= new Float32Array(bytes(s.e.poses))), x = Math.max(0, Math.min(s.n - 1, (t - s.t) / s.step)), k = Math.floor(x), n = Math.min(s.n - 1, k + 1), u = x - k; if (t < s.first.t) return false;
      let l = 0; const way = [0, 1, 2, 3].reduce((d, c) => d + run[7 * k + c] * run[7 * n + c], 0) < 0 ? -1 : 1;
      for (let c = 0; c < 4; c++) { out[3 + c] = run[7 * k + c] * (1 - u) + way * run[7 * n + c] * u; l += out[3 + c] ** 2; } l = Math.sqrt(l); for (let c = 0; c < 4; c++) out[3 + c] /= l;
      for (let c = 0; c < 3; c++) out[c] = run[7 * k + 4 + c] * (1 - u) + run[7 * n + 4 + c] * u; return true;
    }
    if (!frame) return false; const from = Math.floor(t * fps + 1e-6) / fps, f = this.forms.find((x) => x.t > from + 1e-6 && x.t < from + 1 / fps && x.e.items?.length);
    return f ? frame(t < f.t ? from : from + 1 / fps, out) : false;
  }

  softAt(t) { for (const s of this.softs) if (t >= s.first.t - s.step && t < s.end) return s; return null; }

  // Between two frames of a skeleton that is awake: the blocks are ready, only their numbers are mixed
  between(s, t, k) {
    const x = (t - s.t) / s.step, a = pick(this, s, Math.floor(x), k), b = pick(this, s, Math.floor(x) + 1, k), u = Math.min(1, Math.max(0, x - Math.floor(x))), { data } = this, out = [];
    for (const [i, B] of b.blocks) {
      const p = this.parts[i], A = a.blocks.get(i) ?? B, at = 4 * p.at; out.push(i);
      if (A === B || u > 1 - EVEN) data.set(B, at); else for (let n = 0; n < B.length; n++) data[at + n] = A[n] + (B[n] - A[n]) * u;
      p.torn.value = b.torn.has(i) ? 1 : 0;
    }
    return out;
  }

  // A part that is bent gets the triangles that were cut along the creases it has now; one that is whole again gets its own back
  wear(p, bent = true) {
    if (p.band) return; const item = this.itemOf(p); if (!item) return; if (!bent) { if (p.on) { p.on = false; if (this.base(p, item)) item.node.geometry = p.base; this.want(p); } return; }
    this.able(p, item); p.on = true; const table = this.tablesOf(p, true)[0]; p.loose.value = looseness(p.now?.table ?? table);
    if (table && (p.grid || table.dents?.length) && this.base(p, item)) {
      // Not ready: it bends with the triangles it has, for the few pictures until the thread is done. A picture that stands still is worse
      if (!p.sets.has(table)) { if (this.cutter.alive) { if (!this.cutter.asks(table)) this.told.late++; this.cutter.ask(p.i, p.base, table); } else this.cutNow(p, table); }
      if (p.sets.has(table)) item.node.geometry = p.sets.get(table);
    }
    this.want(p);
  }

  able(p, item) {
    if (p.able === item) return; p.able = item;
    // a sheet has two skins a millimetre apart: its back never shows. A bar that has torn is closed by its own far side, in the colour of the break.
    // From the start, because another program in the middle of a crash would stop the picture
    if (p.grid && tableOf(p.grid, p.rest).kind !== SHEET) { item.node.material.side = DoubleSide; item.node.material.forceSinglePass = true; item.node.material.needsUpdate = true; }      // one pass: a wheel that is blurred is transparent, and two passes would be two more programs
    const old = p.slots ?? [];
    for (const s of old) this.skins.drop(s);
    p.slots = [item.node, item.mover?.node, item.screws].filter(Boolean).map((m, k) => { const s = this.skins.slot(m, p.own, old[k]); bendable(m.material, this.shared, p.own, s.u, p.torn, p.loose); m.customDepthMaterial = bendableDepth(s.u); m.frustumCulled = false; return s; });
  }

  /** For whoever draws the parts of this machine together (look/bundle.js): the numbers and textures of them all, and every mesh that can bend with its slot and its part. */
  slots() {
    const { skins } = this, out = this.out ??= { numbers: this.shared, u: skins.u, meshes: new Map() }; out.meshes.clear();
    for (const p of this.parts) for (const s of p.slots ?? []) if (skins.slots.has(s)) out.meshes.set(s.mesh, { u: s.u, p }); return out;
  }

  want(p) { for (const s of p.slots ?? []) this.skins.want(s, p.on); }
  /** Wires that bent parts took along up to time t. */
  wiresAt(t) { const k = lastBefore(this.forms, t); return k < 0 ? null : this.state(k).wires ?? null; }
  settle(renderer) { return this.skins.run(renderer); }
  /** The program that works out the corners, made beside the picture: asked for in the first settle() it stops the page for a second or two. */
  async program(renderer, target) {
    const [slot] = this.skins.slots; if (!slot) return;
    const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); const made = renderer.compileAsync(slot.dots, this.skins.camera, this.skins.scene); renderer.setRenderTarget(was); await made;      // for a picture that is not the screen, or it would be another program
  }
  /** Before the fight: the program that bends is made as well, with a part that is still whole. */
  warm() { const p = this.parts.find((x) => x.slots?.length); if (p) for (const s of p.slots) this.skins.asked.add(s); this.blurred(true); }
  /** The picture of the preparation also has the wheels as they look when they turn fast: transparent, and that is another program. */
  blurred(on) {
    if (on) this.clear = this.parts.filter((p) => p.able?.u?.uBlur && this.model.links?.[this.model.items[p.i]?.link]?.type === 'spin').map((p) => p.able); if (!this.clear) return;
    for (const s of this.clear) if (on || !s.u.uBlur.value) s.node.material.transparent = on; if (!on) this.clear = null;
  }

  // Every form has triangles of its own, cut along its creases: those of the next crash lie wrong for the creases of the last one, and one sees it as teeth in the light.
  // The tables a part goes through from now on: the one it has or folds into at this moment, then the coming ones
  tablesOf(p, now = false) {
    const t = this.clock ?? 0, soft = this.softAt(t), from = soft ? Math.max(lastBefore(this.forms, soft.first.last.end + soft.step), lastBefore(this.forms, t)) : lastBefore(this.forms, t), out = [], add = (k) => { const table = this.state(k).get(p.i)?.table; if (table && !out.includes(table)) out.push(table); };
    add(from); if (soft && !out.length) add(lastBefore(this.forms, t)); if (now) return out;
    for (let k = from + 1; k < this.forms.length && this.forms[k].t < t + AHEAD && out.length < SETS; k++) add(k); return out;
  }
  // The triangles as they were built. Something cut out of the part, or the machine built again: then the old sets are worth nothing
  base(p, item) {
    const { geometry } = item.node; p.sets ??= new Map(); if (geometry === p.base || geometry.userData.fine) return p.base; if (p.base) { p.base.dispose(); this.forget(p); } p.base = geometry; return geometry;
  }
  forget(p) { for (const g of new Set(p.sets?.values())) { this.skins.gone(g); g.dispose(); } p.sets = new Map(); this.jobs.delete(p.i); this.cutter.forget(p.i); }
  cutNow(p, table) { const start = performance.now(), job = this.jobs.get(p.i), run = job?.table === table ? job.run : refine(p.base, table); let r; do r = run.next(); while (!r.done); this.take(p, table, r.value); this.told.ready = Math.max(this.told.ready, performance.now() - start); }
  take(p, table, mesh) {
    this.jobs.delete(p.i);
    const before = new Set(p.sets.values()), keep = this.tablesOf(p), shown = this.itemOf(p)?.node.geometry;
    const match = [...before].find((g) => sameCut(mesh, g));
    if (match) mesh.dispose();
    else {
      mesh.userData.fine = true;
      originals.set(mesh, p.base);
      if (p.slots) this.skins.ahead(p.slots[0], mesh);
    }
    p.sets.set(table, match ?? mesh);
    // Keep one reference to a previous cut while it is still on screen.
    let last;
    for (const [old, g] of p.sets) if (old !== table && !keep.includes(old)) {
      if (g === shown) last = old;
      p.sets.delete(old);
    }
    for (const g of p.sets.values()) before.delete(g);
    if (last && before.delete(shown)) p.sets.set(last, shown);
    for (const g of before) { this.skins.gone(g); g.dispose(); }
  }
  // What the thread has done since the last picture
  arrive() {
    for (const { key, base, table, mesh } of this.cutter.take()) {
      const p = this.parts[key], item = p && this.itemOf(p); if (!mesh) { if (item && p.base === base) { this.cutNow(p, table); this.wearNow(p, table); } continue; }
      if (!item || p.base !== base || !this.tablesOf(p).includes(table)) { mesh.dispose(); continue; }         // cut meanwhile, or long past
      this.take(p, table, mesh); this.wearNow(p, table);
    }
  }
  // Triangles that came late, for the shape a part has at this moment
  wearNow(p, table) { const item = this.itemOf(p); if (p.on && item && this.tablesOf(p, true)[0] === table && item.node.geometry !== p.sets.get(table)) { item.node.geometry = p.sets.get(table); this.want(p); this.count(); } }
  /** Is a part still bent with the triangles of before? */
  get behind() { return this.parts.some((p) => { const table = p.on && !p.band && this.tablesOf(p, true)[0]; return table && (p.grid || table.dents?.length) && !p.sets.has(table); }); }
  count() { this.told.triangles = this.parts.reduce((n, q) => n + (q.on && this.itemOf(q)?.node.geometry.userData.fine ? this.itemOf(q).node.geometry.attributes.position.count / 3 : 0), 0); }

  work(ms = 2, t = this.clock ?? 0) {
    this.clock = t; const until = performance.now() + ms; this.arrive();
    for (let k = 0; k < this.forms.length && this.forms[k].t < t + AHEAD; k++) if (!this.forms[k].state) { this.state(k); if (performance.now() > until) return true; }
    // soft frames of a crash that is near go before triangles of a later one
    const frames = (reach) => { for (const s of this.softs) if (s.end > t && s.t < t + reach) for (let f = 0; f < s.n; f++) { if (s.frames?.[f]) continue; pick(this, s, f, lastBefore(this.forms, s.first.t)); if (performance.now() > until) return true; } return false; };
    if (frames(2.5)) return true;
    const thread = this.cutter.alive;
    // Most triangles arrive from the cutter, which queues them for the card.
    // Screws, moving parts and any panels still waiting just before impact use
    // their original corners instead. Give those the same head start.
    const next = this.forms.find((x) => x.t > t && x.t < t + 1.25);
    if (next?.state && this.queued !== next.state) {
      this.queued = next.state;
      for (const [i, s] of next.state.fresh) {
        const p = this.parts[i];
        for (const slot of p.slots ?? []) if (slot !== p.slots[0] || !p.sets.has(s.table)) this.skins.ahead(slot, slot.mesh.geometry);
      }
    }
    if (!thread || this.cutter.waiting < AT_ONCE) for (let n = 0; n < SETS; n++) for (const p of this.parts) {          // what comes first is cut first
      if (p.band) continue; const table = this.tablesOf(p)[n], item = table && (p.grid || table.dents?.length) && this.itemOf(p); if (!item || !this.base(p, item) || p.sets.has(table)) continue;
      if (thread) { if (this.cutter.waiting < AT_ONCE) this.cutter.ask(p.i, p.base, table); continue; }
      let job = this.jobs.get(p.i); if (job?.table !== table) this.jobs.set(p.i, (job = { table, run: refine(p.base, table) }));
      for (;;) { const r = job.run.next(); if (r.done) { this.take(p, table, r.value); this.wearNow(p, table); break; } if (performance.now() > until) return true; }
      if (performance.now() > until) return true;
    }
    if (frames(AHEAD)) return true;
    for (const s of this.softs) if (s.frames && (s.end < t - 2 || s.t > t + 2 * AHEAD)) s.frames = null;
    return false;
  }
  unpack(s) { return (s.numbers ??= unpackSoft(bytes(s.e.frames))); }

  changed(id) {
    const p = this.parts.find((x) => x.id === id); if (p?.on) this.wear(p);                                 // base() sees that its triangles are new
    const state = this.now ? this.state(this.now.k) : NOTHING; for (const q of this.pieces.values()) if (q.from.id === id && !q.on && state.has(q.i)) this.wear(q);
  }

  /** The same machine, built again: its parts are whole and at rest, what was made ready for the graphics card still fits. */
  rewire(built) {
    this.built = built; this.now = undefined; this.jobs.clear(); this.ready();
    for (const p of this.parts) {
      // Coming back from the replay, a mesh can still wear its last fine
      // cut. That cut is never the stock to be cut again.
      const node = this.itemOf(p)?.node;
      if (node && originals.has(node.geometry)) node.geometry = originals.get(node.geometry);
      p.on = false; p.now = null; if (p.from) { this.forget(p); p.base?.dispose(); p.id = null; p.base = null; continue; }
      const mesh = p.base && built.byId.get(p.id)?.node.geometry, a = mesh?.attributes.position, b = p.base?.attributes.position;
      if (a && a.count === b.count && [0, a.count >> 1, a.count - 1].every((k) => a.getX(k) === b.getX(k) && a.getY(k) === b.getY(k) && a.getZ(k) === b.getZ(k))) p.base = mesh; else { this.forget(p); p.base = null; }
    }
  }

  /** Where the one cell of a stiff part is now: [quaternion, mm] → put into two vectors of four numbers. */
  cellNow(id, q, at) { const p = this.parts.find((x) => x.id === id); if (!p || p.n !== 1) return; const k = 4 * (p.at + 9); for (let c = 0; c < 4; c++) { q[c] = this.data[k + c]; at[c] = c < 3 ? this.data[k + 4 + c] : 0; } }

  tableNow(p) { const s = this.now ? this.state(this.now.k).get(p.i) : null; return s?.table ?? null; }
  pointOf(id, at) { const p = this.parts.find((x) => x.id === id), t = p && this.tableNow(p); return t ? place(t, at) : [...at]; }

  /** The same after the k-th form, or at any time t, for whoever has to know where something was: flakes, jets. Part by its number. */
  at(k, i, p) { const s = this.state(k).get(i); return s ? place(s.table, p) : [...p]; }
  pointAt(t, i, p) { return this.at(lastBefore(this.forms, t), i, p); }

  dispose() { this.cutter.dispose(); this.skins.dispose(); this.seat(NOTHING); this.texture.dispose(); for (const p of this.parts) { const shown = this.itemOf(p)?.node.geometry; this.forget(p); if (shown !== p.base) p.base?.dispose(); } }
}

const NOTHING = new Map();
// How much a sheet has lost its shape between the folds as well: nothing at first, a tenth of a slope when it is a wreck
function looseness(t) { if (!t || t.kind !== SHEET) return 0; let sum = 0, n = 0; for (const s of [...t.seamA, ...t.seamB]) { sum += Math.min(0.5, Math.hypot(s.bentU, s.bentV)); n++; } return Math.min(0.17, (0.9 * sum) / Math.max(1, n) + t.dents.length * 0.01); }
function lastBefore(list, t) { let k = -1; for (let i = 0; i < list.length; i++) if (list[i].t <= t + 1e-6) k = i; else break; return k; }
