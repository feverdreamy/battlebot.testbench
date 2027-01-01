// What a machine is while something hits it hard: a few dozen stiff cells, held together by seams that spring, give, fold
// and tear, and by the joints of the design. Built from what every item remembers, thrown away when it has gone stiff.
//
//   formOf(item)                 what an item was and has been through, kept with it for the whole fight:
//     cells     how it was cut up when it was compiled (core/sections.js), never changed
//     rest      its solid as it was drawn, with every cut and tear since taken out, but not bent (mm)
//     parts     its cells at rest [{ com, share, points }] (m)
//     T         where each cell is now against that: q = R p + t (m, frame of the body)
//     seams     [{ live, work, pressed, k }]     what each seam has been through and what it stands now
//     dents     [{ at, n, a, R, deep, t }] at rest, mm          hulls   its convex pieces at rest
//   new Skeleton(machine, body)  the cells and ties of one body as it is at this moment
//   transform helpers            putAt, chain, inverse, matrixFor, movedPoints, rotationVector
//
// SI units in here, millimetres only where a solid is touched.

import * as geometry from '../core/geometry.js';
import { cellsFor, cellsOf, cutInto, seamOf, rateFactor } from '../core/sections.js';
import { AT, W, OWN, JOINT, AXLE, pullSeams } from './seams.js';
import { STEP, Hull, add, sub, mul, addScaled, dot, cross, length, normalize, clamp, matVec, matTVec, quatToMat, quatFromMat, matMul, matT, matInverse, pointInertia } from './world.js';

// How far a joint gives before it carries all it can (m), and how much further before it is through.
const GIVE = { bolts: 0.0006, weld: 0.0004, glue: 0.0003, print: 0.0003, press: 0.0003, clamp: 0.0004, strap: 0.003, rubber: 0.005 };
const STRAIN_OUT = { bolts: 2.5, weld: 4, glue: 1.2, print: 1.3, press: 30, clamp: 20, strap: 4, rubber: 2 };
const LIGHT = 0.0015;        // share of the machine's mass under which a cell counts for a bit more than it weighs
const STIFF = 0.7;           // most of k h² / m that all ties of a cell may have together: beyond 1 the arithmetic explodes
const REACH = 0.4;           // m that parts of one machine may move towards each other in one crash before they are missed

export const STILL = () => ({ R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] });
const { hypot, sqrt, abs, max, min } = Math;

// ------------------------------------------------------------------------------------------------- what an item remembers

const known = new WeakMap();       // robots made without cells (tests, benches): cut up when they are first needed

export function formOf(item, tidy = true) {
  if (item.form) return tidy ? tidyForm(item, item.form) : item.form;
  const cells = cellsOfItem(item);
  if (!cells) return null;
  const changed = item.ownsSolid;
  item.form = {
    cells, rest: item.solid.translate(0, 0, 0), T: cells.grid.map(STILL),
    parts: cells.parts, seams: cells.seams.map((s) => ({ live: true, work: 0, pressed: 0, k: s.k })),
    dents: [], hulls: item.hulls.map((h) => ({ points: Float64Array.from(h.points), min: h.min, max: h.max })), notches: [], stale: changed, told: new Set(),
  };
  return tidy ? tidyForm(item, item.form) : item.form;
}

function cellsOfItem(item) {
  if (!item.solid || item.shredded || item.def.sticker) return null;
  const { robot } = item.machine;
  let all = robot.cells;
  if (!all) { if (!known.has(robot)) known.set(robot, cellsFor(robot, { least: 0 }) ?? new Map()); all = known.get(robot); }
  return all.get(item.id) ?? cellsOf({ ...item.def, solid: item.solid, mesh: geometry.meshOf(item.solid) }, robot.materials, robot.mass);
}

/** After a cut: its cells, and the seams near the cut, from what is left. */
function tidyForm(item, form) {
  if (!form.stale) return form;
  form.stale = false;
  form.pieces = null;
  const { cells, rest } = form, parts = cutInto(rest, cells);
  form.parts = parts.map((p, k) => p ?? { ...form.parts[k], share: 0, points: new Float64Array(0) });
  cells.seams.forEach((s, e) => {
    const mine = form.seams[e];
    if (!mine.live || !(form.parts[s.i].share && form.parts[s.j].share)) { mine.live &&= false; return; }
    const along = abs(dot(s.n, cells.axes[0])) > 0.9, places = form.notches.map((p) => dot(p, along ? cells.axes[0] : cells.axes[1]));
    if (!places.some((x) => abs(x - s.line) < 0.6 * s.gap)) return;
    const now = seamOf(rest, cells, s, cells.stuff, places);
    if (now) mine.k = now.k; else mine.live = false;
  });
  form.notches = [];
  return form;
}

/**
 * The hull pieces of an item, cell by cell, at rest: [[Float64Array points, …], …] (m). A cut or a tear makes other hulls, and they
 * have other numbers then: by the old ones the hull of a whole floor went with the one corner of it that had folded, reached 0.75 m
 * into the ground, and the machine was lifted out by as much.
 */
export function piecesOf(form) {
  const { cells, hulls } = form, { axes: [p, q], at, bt, grid } = cells;
  if (form.pieces && form.piecedOf === hulls) return form.pieces;
  form.piecedOf = hulls;
  if (grid.length < 2) return form.pieces = [hulls.map((h) => h.points)];
  const { Manifold } = geometry.wasm();
  form.pieces = grid.map(() => []);
  form.pieceOf = grid.map(() => []);           // which of the hulls each of them was cut from
  hulls.forEach(({ points }, n) => {
    const list = [];
    for (let i = 0; i < points.length; i += 3) list.push([points[i] * 1000, points[i + 1] * 1000, points[i + 2] * 1000]);
    const whole = Manifold.hull(list);
    grid.forEach(([a, b], k) => {
      let one = whole;
      const trim = (n, x) => { const next = one.trimByPlane(n, x); if (one !== whole) one.delete(); one = next; };
      if (a > 0) trim(p, at[a]);
      if (a < at.length - 2) trim(p.map((x) => -x), -at[a + 1]);
      if (b > 0) trim(q, bt[b]);
      if (b < bt.length - 2) trim(q.map((x) => -x), -bt[b + 1]);
      if (one.volume() > 20) { form.pieces[k].push(Float64Array.from(geometry.meshOf(one).v, (x) => x / 1000)); form.pieceOf[k].push(n); }
      if (one !== whole) one.delete();
    });
    whole.delete();
  });
  return form.pieces;
}

/**
 * A cell with a lip, a tooth or a gap that something fits into: its pieces instead of its hull, which would fill that up
 * and turn a hook into a wedge. null when the hull does. What is inside a tube is nobody's way in.
 */
export function openings(form, k) {
  const { cells, hulls, parts } = form;
  if (hulls.length < 2 || cells.seams.some((s) => s.hollow && (s.i === k || s.j === k))) return null;
  const list = piecesOf(form)[k].filter((P) => P.length >= 12);
  if (list.length < 2 || list.length > 15) return null;
  const { Manifold } = geometry.wasm();
  let sum = 0;
  for (const P of list) {
    const one = Manifold.hull(Array.from({ length: P.length / 3 }, (_, i) => [P[3 * i] * 1000, P[3 * i + 1] * 1000, P[3 * i + 2] * 1000]));
    sum += one.volume();
    one.delete();
  }
  return sum < 0.9 * parts[k].bulk ? list : null;
}

// ----------------------------------------------------------------------------------------------------- the skeleton

let names = 0;

export class Skeleton {
  constructor(machine, body, { substeps = 0 } = {}) {
    Object.assign(this, { machine, body, name: ++names, spent: 0, rang: 0, touched: -1, yielded: -1, awake: false, soft: false, islands: [] });
    this.cells = [];
    this.byItem = new Map();
    this.ties = [];
    this.gather();
    this.tieUp();
    this.substeps = substeps || stepsFor(this.ties);
    this.h = STEP / this.substeps;
    this.pack();
    this.stamp = stampOf(machine, body);
  }

  // --- building ------------------------------------------------------------------------------------------------------

  gather() {
    const { machine, body } = this, rotors = new Map();
    for (const item of body.items) {
      if (item.def.sticker || item.shredded || !item.solid) continue;
      const spin = machine.spinOf(item, body);
      if (spin) { if (!rotors.has(spin)) rotors.set(spin, []); rotors.get(spin).push(item); continue; }
      this.takeUp(item);
    }
    for (const [spin, items] of rotors) this.rotorCell(spin, items);
  }

  // The cells of an item where they are now, and the seams between them with what they have been through.
  takeUp(item) {
    const form = formOf(item);
    if (!form) return;
    const list = form.parts.map((part, k) => {
      if (!part.share) return null;
      const T = form.T[k];
      return this.addCell({ item, k, com: putAt(T, part.com), mass: item.mass * part.share, points: movedPoints(T, part.points) });
    });
    this.byItem.set(item, { form, list, T0: form.T });
    form.cells.seams.forEach((s, e) => {
      const state = form.seams[e], a = list[s.i], b = list[s.j];
      if (!state.live || !a || !b) return;
      const [A, B] = [form.T[s.i], form.T[s.j]], o = mul(s.o, 0.001), k = inMetres(state.k);
      const at = putAt(A, o), there = putAt(B, o), g = sub(there, at), n = matVec(A.R, s.n), u = matVec(A.R, s.u), v = matVec(A.R, s.v);
      const turn = matTVec(A.R, rotationVector(matMul(B.R, matT(A.R))));
      this.ties.push({
        kind: OWN, i: a.index, j: b.index, at, there, n, u, v, item, seam: e, ...k, gap: s.gap / 1000, tear: state.k.work,
        moved: [dot(g, n), dot(g, u), dot(g, v)], kink: [dot(turn, s.u), dot(turn, s.v)], work: state.work, pressed: state.pressed, stuff: form.cells.stuff,
      });
    });
  }

  addCell(c) {
    const box = boxOf(c.points), wide = max(box[3] - box[0], box[4] - box[1], box[5] - box[2], 1e-3);
    const cell = { index: this.cells.length, wide, reach: farthest(c.points, c.com), ...c, inertia: c.mass * wide * wide / 10, box };
    this.cells.push(cell);
    return cell;
  }

  rotorCell(spin, items) {
    const mass = items.reduce((s, i) => s + i.mass, 0), middle = mul(items.reduce((s, i) => add(s, mul(i.com, i.mass)), [0, 0, 0]), 1 / mass);
    const com = addScaled(spin.at, spin.axis, dot(sub(middle, spin.at), spin.axis)), points = [];
    for (const c of spin.colliders) { const o = this.machine.box.owners.get(c.handle); if (o?.hull && o.kind === 'round') points.push(...o.hull.points); }
    const cell = this.addCell({ item: items[0], k: 0, spin, com, mass, points: new Float64Array(points) });
    for (const i of items) { const form = formOf(i); if (form) this.byItem.set(i, { form, list: [cell], T0: form.T, rotor: true }); }
  }

  /** held: only of what the body still is, not of what has torn off it. */
  nearestCell(item, p, held = false) {
    let best = null, least = Infinity;
    for (const c of this.byItem.get(item)?.list ?? []) {
      const d = c && !(held && !this.inMain[c.index]) ? outside(c.box, p) : Infinity;
      if (d < least) { least = d; best = c; }
    }
    return best;
  }

  /**
   * Which of its pieces the body is, as damage.mainIsland() will have it when it goes stiff: the one that still hangs in the joint, of
   * the frame the one with the receiver, else the heaviest. Forks that tear in two would otherwise go with the half that has just left
   * the shaft, and the engine would pull the machine after it.
   */
  mainLot(lots, weight) {
    const { machine, body } = this, has = (c) => c && lots.find((lot) => lot.includes(c.index));
    if (body.loose) return lots[0];
    if (body === machine.frame) {
      const brain = [...this.byItem].find(([i]) => i.def.kind === 'receiver' && !i.dead)?.[1].list.map(has).find(Boolean);
      return brain && weight(brain) > 0.12 * lots.reduce((s, lot) => s + weight(lot), 0) ? brain : lots[0];
    }
    const link = machine.links.find((l) => !l.virtual && l.joint && l.body === body);
    const held = (link?.mounts ?? []).map(([own]) => has(this.nearestCell(own, link.at))).find(Boolean);
    // Until it is baked the whole body weighs what all its lots weigh. When only the pin is left on the shaft (0.9 of 81 kg on Backfill's
    // stick) all of that would whirl as the pin does: 1.8 MJ out of nothing, and the machine flew 4 m high.
    return held && weight(held) > 0.12 * lots.reduce((s, lot) => s + weight(lot), 0) ? held : lots[0];
  }

  /** The cell of this body in which the pin of a joint sits that something else hangs on. */
  carrierOf(link, held = true) {
    for (const [, item] of link.mounts ?? []) { const c = item.body === this.body ? this.nearestCell(item, link.at, held) : null; if (c) return c; }
    return null;
  }

  /** Where the pin of the joint this body hangs on is now, in the frame of the body (m): in the middle of what holds it. */
  pinOf(link) {
    let at = [0, 0, 0], n = 0;
    for (const item of new Set((link.mounts ?? []).map(([own]) => own))) {
      const c = this.nearestCell(item, link.at, true);
      if (!c || c.spin) continue;
      at = add(at, putAt(this.transformOf(c.index), link.at));
      n++;
    }
    return n ? mul(at, 1 / n) : null;
  }

  tieUp() {
    const { body } = this;
    for (const joint of new Set([...body.items].flatMap((i) => [...i.joints]))) if (!joint.broken) this.tieJoint(joint);
    for (const spin of body.spins) {
      for (const [mine, carrier] of spin.link.mounts ?? []) {
        const wheel = this.byItem.get(mine)?.list[0];
        if (!wheel || !this.byItem.has(carrier)) continue;
        const at = addScaled(spin.at, spin.axis, dot(sub(carrier.com, spin.at), spin.axis)), other = this.nearestCell(carrier, at);
        if (other) this.ties.push({ kind: AXLE, i: wheel.index, j: other.index, at, ...frameOf(spin.axis), ...even(2e8, 1e12, 1e5, 1e12), spin });
      }
    }
  }

  // Bolts and beads hold where they are: a floor welded along its whole length is held along its whole length.
  tieJoint(joint) {
    const { def, a, b } = joint;
    // Of a row of bolts some may have gone already (bolts.js).
    const spots = joint.pins ?? (def?.bolts?.length ? def.bolts.map((x) => mul(x.at, 0.001)) : def?.path?.length ? thin(def.path, 24).map((p) => mul(p, 0.001)) : [joint.at]);
    const pairs = new Map();
    for (const p of spots) {
      const [ca, cb] = [this.nearestCell(a, p), this.nearestCell(b, p)];
      if (!ca || !cb || ca === cb) return;
      const key = ca.index * 4096 + cb.index;
      if (!pairs.has(key)) pairs.set(key, { ca, cb, list: [] });
      pairs.get(key).list.push(p);
    }
    const give = GIVE[joint.type] ?? 0.0005;
    // What holds over a face or along a bore resists turning by how wide that is.
    const seat = max(sqrt(max(def?.area ?? 100, 30)) / 2000, (def?.seat ?? 0) * 0.0003, slideSeat(joint));
    for (const { ca, cb, list } of pairs.values()) {
      const share = list.length / spots.length, mid = mul(list.reduce(add, [0, 0, 0]), 1 / list.length);
      const spread = max(sqrt(list.reduce((s, p) => s + dot(sub(p, mid), sub(p, mid)), 0) / list.length), seat * sqrt(share));
      const pull = joint.tensileN * share * (1 - 0.5 * joint.tired), shear = joint.shearN * share * (1 - 0.5 * joint.tired);
      const across = def?.seat ? shear : pull;
      this.ties.push({
        kind: JOINT, i: ca.index, j: cb.index, at: mid, spots: list, share, ...frameOf(dot(joint.dir, sub(cb.com, ca.com)) < 0 ? mul(joint.dir, -1) : joint.dir), joint,
        gap: max(0.5 * min(ca.wide, cb.wide, 0.1), 0.01),             // slid further than this, faces no longer meet
        kn: pull / give, ks: shear / give, kt: shear * spread * spread / give, k1: across * spread * spread / give, k2: across * spread * spread / give,
        // Faces that lie on each other carry any push, unless what holds them is a friction seat.
        // A shaft in a bore is held across by the bore, not by what keeps it from sliding out.
        pull, push: def?.seat ? pull : Infinity, shear, T: (def?.seat ? pull : shear) * spread, fold: def?.seat ? max(def.seat / 1000 - (joint.out ?? 0), 1e-3) : 0, M1: across * spread, M2: across * spread,
        tear: give * (STRAIN_OUT[joint.type] ?? 2) * max(pull, shear), keeps: 1,
      });
    }
  }

  // Everything the inner loop needs, in flat arrays.
  pack() {
    const { cells, ties, body } = this, n = this.n = cells.length;
    // place, speeds, force, torque, of these what only takes; own speeds and place on the body; speeds before the last engine step
    for (const k of ['x', 'v', 'w', 'f', 't', 'fd', 'td', 'u', 'p', 'uw', 'v0']) this[k] = new Float64Array(3 * n);
    this.r = new Float64Array(9 * n);
    this.own = new Float64Array(9 * n);                              // how each has turned on the body
    this.atRest();
    // The lightest count for a bit more, the others for so much less that the machine weighs what it weighs.
    const least = LIGHT * body.mass, all = cells.reduce((s, c) => s + c.mass, 0), m = cells.map((c) => c.mass * body.mass / all);
    let lift = 0, rest = 0;
    for (const x of m) if (x < least) lift += least - x; else rest += x;
    this.m = Float64Array.from(m, (x) => (x < least ? least : max(least, x * (1 - lift / rest))));
    this.i = Float64Array.from(cells, (c, k) => max(this.m[k] * c.wide * c.wide / 10, 1e-9));
    // All together should turn as hard as the stiff body does. Never lighter than this, though: the small steps would not bear it.
    const apart = cells.reduce((s, c, k) => { const r = sub(c.com, body.comLocal); return s + 2 * this.m[k] * dot(r, r); }, 0), mine = 3 * this.i.reduce((s, x) => s + x, 0);
    const k = clamp((body.inertia[0] + body.inertia[4] + body.inertia[8] - apart) / mine, 1, 4);
    for (let c = 0; c < n; c++) this.i[c] *= k;
    this.live = new Uint8Array(ties.length).fill(1);
    this.open = new Uint8Array(ties.length);           // torn, but still pushing: 2 when it did in this step
    this.gone = [];
    this.felt = new Float64Array(n).fill(-1);          // when each cell last touched anything
    this.hits = new Uint16Array(n); this.had = new Uint16Array(n);     // places that touch, in this small step and in the last
    this.sortIslands();
    this.ends = Int32Array.from(ties.flatMap((t) => [t.i, t.j]));
    this.K = new Float64Array(W * ties.length);
    const { K, h } = this, caps = this.caps(STIFF / (h * h));
    ties.forEach((t, e) => {
      const a = sub(t.at, cells[t.i].com), b = sub(t.there ?? t.at, cells[t.j].com), most = caps[e], o = e * W;
      const row = {
        kn: min(t.kn, most.kn), ks: min(t.ks, most.ks), kt: min(t.kt, most.turn), k1: min(t.k1, most.turn), k2: min(t.k2, most.turn),
        pull: t.pull, push: min(t.push, 1e15), fold: t.fold ?? 0, shear: t.shear, T: t.T, M1: t.M1, M2: t.M2,
        gap: t.gap ?? 1, keeps: t.keeps, kind: t.kind, rate: 1, tear: min(t.tear, 1e300), work: t.work ?? 0, pressed: t.pressed ?? 0, kinkU: t.kink?.[0] ?? 0, kinkV: t.kink?.[1] ?? 0,
      };
      for (const [name, value] of Object.entries(row)) K[o + AT[name]] = value;
      for (let k = 0; k < 3; k++) {
        K[o + AT.a + k] = a[k]; K[o + AT.b + k] = b[k]; K[o + AT.moved + k] = t.moved?.[k] ?? 0;
        K[o + AT.B + 3 * k] = t.n[k]; K[o + AT.B + 3 * k + 1] = t.u[k]; K[o + AT.B + 3 * k + 2] = t.v[k];
      }
      t.known = row.work;
    });
  }

  /**
   * How stiff each tie may be. The small steps are only stable while the springs on a cell together stay under
   * most × its mass, and a push at the end of an arm turns the cell as well, which counts too. A cell that asks for more
   * gets a ceiling for its stiffest ties; the softer ones keep what they have.
   */
  caps(most) {
    const { ties, cells, m, i: I, n } = this;
    const ends = ties.map((t) => [t.i, t.j].map((c) => {
      const arm = sub(t.at, cells[c].com), along = dot(arm, t.n), all = dot(arm, arm), k = m[c] / I[c];
      return { c, kn: 1 + (all - along * along) * k, ks: 1 + all * k, turn: k };
    }));
    const asks = ties.map((t, e) => ends[e].map((x) => max(t.kn * x.kn, t.ks * x.ks, max(t.kt, t.k1, t.k2) * x.turn)));
    const mine = Array.from({ length: n }, () => []);
    ties.forEach((t, e) => { mine[t.i].push(asks[e][0]); mine[t.j].push(asks[e][1]); });
    const ceiling = mine.map((list, c) => ceilingFor(list, most * m[c]));
    return ends.map((two) => {
      const least = (key) => min(...two.map((x) => ceiling[x.c] / x[key]));
      return { kn: least('kn'), ks: least('ks'), turn: least('turn') };
    });
  }

  /** What a seam has been through: how far it has moved (m) and bent (rad) along its n, u, v, and the joules it took. */
  told(e) {
    const { K } = this, o = e * W;
    return { moved: [K[o + 30], K[o + 31], K[o + 32]], bent: [K[o + 33], K[o + 34] + K[o + 42], K[o + 35] + K[o + 43]], work: K[o + AT.work], tear: K[o + AT.tear], load: K[o + AT.load], rate: K[o + AT.rate], live: !!this.live[e] };
  }

  // Hit fast it holds more. Once a step is often enough for that.
  hurry(dt) {
    const { K, ties } = this;
    for (let e = 0; e < ties.length; e++) {
      const t = ties[e], o = e * W;
      if (!this.live[e]) continue;
      this.ease(t, o);
      if (t.kind !== OWN) continue;
      const work = K[o + AT.work], fresh = work - t.known;
      t.known = work;
      if (!(fresh > 0)) continue;
      const strain = fresh / max(t.tear, 1e-6) * t.stretch / dt;           // per second, over the part that flows
      K[o + AT.rate] += 0.5 * (rateFactor(t.stuff, strain) - K[o + AT.rate]);
    }
  }

  // What has been pulled or pushed far out of its place pulls with a longer arm, and that turns a light cell as a stiffer spring
  // would: more than the small steps bear. It gets softer by as much, never harder again.
  ease(t, o) {
    const { K, m, i: I } = this, far = Math.hypot(K[o + 30], K[o + 31], K[o + 32]);
    if (far < 0.005 || t.kind === AXLE) return;
    const c = [0, 1, 2].map((a) => K[o + a] + K[o + 6 + 3 * a] * K[o + 30] + K[o + 7 + 3 * a] * K[o + 31] + (t.v[a]) * K[o + 32]), k = m[t.i] / I[t.i];
    const was = 1 + k * (K[o] ** 2 + K[o + 1] ** 2 + K[o + 2] ** 2), share = was / (1 + k * dot(c, c));
    t.hard ??= [K[o + 15], K[o + 16]];
    for (const a of [0, 1]) K[o + 15 + a] = min(K[o + 15 + a], t.hard[a] * share);
  }

  // --- from the body to the cells and back ----------------------------------------------------------------------------

  /**
   * Every cell in its place and quiet, as it was made: what it did against the others is over and does not come back at the next
   * blow. Nor does what the seams gave, which was too little to see: else they would pull at the cells from the first step on.
   */
  atRest() {
    const { cells, n, p, own, u, uw, K } = this;
    if (K) this.ties.forEach((t, e) => {
      const o = e * W;
      if (t.kind === JOINT) t.joint.tired = max(t.joint.tired ?? 0, min(0.9, K[o + AT.work] / K[o + AT.tear]));
      if (t.kind === JOINT && t.fold > 0) {
        const out = abs(K[o + AT.moved]);
        t.joint.out = (t.joint.out ?? 0) + out;
        K[o + AT.fold] = max(K[o + AT.fold] - out, 1e-3);
      }
      for (let k = 0; k < 3; k++) { K[o + AT.moved + k] = t.moved?.[k] ?? 0; K[o + AT.bent + k] = 0; }
    });
    this.spent = this.counted = 0;
    for (let i = 0; i < n; i++) { own.fill(0, 9 * i, 9 * i + 9); own[9 * i] = own[9 * i + 4] = own[9 * i + 8] = 1; p.set(cells[i].com, 3 * i); }
    u.fill(0);
    uw.fill(0);
    this.rang = 0;
    this.moved = false;
  }

  wake(time) {
    if (!this.awake) { this.awake = true; this.since = time; this.builds = this.machine.build * 4096 + this.body.items.size; }
    this.touched = time;
  }

  /**
   * The whole body has just been given an impulse j at a world point that in truth goes in at one place and takes a while:
   * takes it off the cells again. The blow (Forming.strike) then puts it in where it belongs.
   */
  takeBack(j, at, time, spin = null) {
    const { body } = this;
    this.load();
    // On a rotor the body only ever got what the bearings pass on; the turning went into the rotor and stays there.
    const l = spin ? spin.split(j, at).onBody : cross(sub(at, body.com), j);
    const dv = mul(j, -1 / body.mass), dw = mul(body.invI(l), -1);
    for (let i = 0; i < this.n; i++) {
      const extra = add(dv, cross(dw, sub(vec3(this.x, i), body.com)));
      for (let k = 0; k < 3; k++) { this.u[3 * i + k] += extra[k]; this.uw[3 * i + k] += dw[k]; }
    }
    this.wake(time);
  }

  /** Has something been cut off or broken by others since it woke? */
  get stale() { return this.awake && this.builds !== this.machine.build * 4096 + this.body.items.size; }

  /** Where each cell is in the box and how it moves. */
  load() {
    const { body, n, p, own, x, v, w, r, u, uw } = this, { rot: B, pos, vel, ang, com } = body;
    for (let i = 0; i < n; i++) {
      const k = 3 * i, q = 9 * i;
      for (let a = 0; a < 3; a++) x[k + a] = pos[a] + B[3 * a] * p[k] + B[3 * a + 1] * p[k + 1] + B[3 * a + 2] * p[k + 2];
      const dx = x[k] - com[0], dy = x[k + 1] - com[1], dz = x[k + 2] - com[2];
      v[k] = vel[0] + ang[1] * dz - ang[2] * dy + u[k]; v[k + 1] = vel[1] + ang[2] * dx - ang[0] * dz + u[k + 1]; v[k + 2] = vel[2] + ang[0] * dy - ang[1] * dx + u[k + 2];
      for (let a = 0; a < 3; a++) {
        w[k + a] = ang[a] + uw[k + a];
        for (let b = 0; b < 3; b++) r[q + 3 * a + b] = B[3 * a] * own[q + b] + B[3 * a + 1] * own[q + 3 + b] + B[3 * a + 2] * own[q + 6 + b];
      }
    }
  }

  /** Taken for so many cells the machine turns a bit harder than as one lump. It may not wake with more energy for that. */
  settleDown() {
    const { body } = this, had = body.energy(), { ang } = body;
    if (this.trembling() > 0) return;                                 // struck: it moves on as it did before that
    for (let k = 0; k < 4 && length(body.ang) > 0; k++) {
      const has = this.moving();
      if (has <= had) return;
      const turning = dot(ang, matVec(body.rot, matVec(body.inertia, matTVec(body.rot, ang)))) / 2;
      if (has - had > 0.2 * turning + 1e-9) break;
      body.ang = mul(body.ang, 1 - 0.6 * (has - had) / turning);
      body.dirty = true;
      this.load();
    }
  }

  /** How the main piece moves as a whole: mass, middle, speed, turning. */
  asOne(list = this.main) {
    const { m, i: I, x, v, w } = this, C = [0, 0, 0], V = [0, 0, 0], L = [0, 0, 0], J = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    let M = 0;
    for (const c of list) { M += m[c]; for (let k = 0; k < 3; k++) { C[k] += m[c] * x[3 * c + k]; V[k] += m[c] * v[3 * c + k]; } }
    for (let k = 0; k < 3; k++) { C[k] /= M; V[k] /= M; }
    for (const c of list) {
      const k = 3 * c, a = x[k] - C[0], b = x[k + 1] - C[1], d = x[k + 2] - C[2], vx = m[c] * (v[k] - V[0]), vy = m[c] * (v[k + 1] - V[1]), vz = m[c] * (v[k + 2] - V[2]);
      L[0] += b * vz - d * vy + I[c] * w[k]; L[1] += d * vx - a * vz + I[c] * w[k + 1]; L[2] += a * vy - b * vx + I[c] * w[k + 2];
      const s = a * a + b * b + d * d;
      J[0] += m[c] * (s - a * a) + I[c]; J[4] += m[c] * (s - b * b) + I[c]; J[8] += m[c] * (s - d * d) + I[c];
      J[1] -= m[c] * a * b; J[2] -= m[c] * a * d; J[5] -= m[c] * b * d;
    }
    J[3] = J[1]; J[6] = J[2]; J[7] = J[5];
    return { M, C, V, W: matVec(matInverse(J), L) };
  }

  /**
   * And back: the body moves as its largest connected piece does, the cells keep what they do beyond that. A plate that
   * has come off flies its own way without turning the machine it came from.
   */
  store(dt) {
    const { body, n } = this, { C, V, W: turn } = this.asOne();
    // Where the engine will have put the body at the end of this step, and how fast that place has to be then.
    // Its middle is somewhere else than that of the cells that still hold together once something has torn off, and gets there
    // with that very speed: there = (com - C) + (V + turn x there) dt.
    const there = matVec(matInverse([1, turn[2] * dt, -turn[1] * dt, -turn[2] * dt, 1, turn[0] * dt, turn[1] * dt, -turn[0] * dt, 1]), addScaled(sub(body.com, C), V, dt)), atCom = add(V, cross(turn, there));
    // A free body that is not a ball tumbles: its axis of turning wanders by itself. The cells have done that already, and the
    // engine will do it once more, so it gets the speed from which it arrives at theirs.
    const parts = this.machine.substeps ?? 4;
    let ang = turn, end = tumble(body, ang, dt, parts);
    for (let n = 0; n < 6 && length(sub(turn, end.ang)) > 1e-4; n++) {
      const next = add(ang, sub(turn, end.ang)), then = tumble(body, next, dt, parts);
      // A splinter that whirls has no such speed: the engine slows it, whatever it gets.
      if (!(length(sub(turn, then.ang)) < length(sub(turn, end.ang))) || length(sub(turn, next)) > 0.2 * length(turn)) break;
      ang = next; end = then;
    }
    const { rot } = end, origin = sub(addScaled(body.com, atCom, dt), matVec(rot, body.comLocal));
    this.settleIn(rot, origin, C, V, turn, n);
    body.vel = atCom;
    body.ang = ang;
    body.dirty = true;
  }

  // Places and speeds of the cells against a body that is at rot, origin and moves as C, V, turn say.
  settleIn(rot, origin, C, V, turn, n) {
    const { p, u, uw, x, v, w, r, own } = this;
    for (let i = 0; i < n; i++) {
      const k = 3 * i, q = 9 * i, a = x[k] - origin[0], b = x[k + 1] - origin[1], c = x[k + 2] - origin[2], dx = x[k] - C[0], dy = x[k + 1] - C[1], dz = x[k + 2] - C[2];
      u[k] = v[k] - V[0] - turn[1] * dz + turn[2] * dy; u[k + 1] = v[k + 1] - V[1] - turn[2] * dx + turn[0] * dz; u[k + 2] = v[k + 2] - V[2] - turn[0] * dy + turn[1] * dx;
      for (let e = 0; e < 3; e++) {
        p[k + e] = rot[e] * a + rot[3 + e] * b + rot[6 + e] * c;
        uw[k + e] = w[k + e] - turn[e];
        for (let f = 0; f < 3; f++) own[q + 3 * e + f] = rot[e] * r[q + f] + rot[3 + e] * r[q + 3 + f] + rot[6 + e] * r[q + 6 + f];
      }
    }
  }

  /** Are places and speeds still numbers? */
  sound() {
    let sum = 0;
    for (const list of [this.x, this.v, this.w, this.r]) for (const x of list) sum += x;
    return Number.isFinite(sum) && Number.isFinite(this.spent);
  }

  /** Which cells still hang together. The first lot is what the body follows. */
  sortIslands() {
    if (this.sorted === this.gone.length) return;
    this.sorted = this.gone.length;
    const top = Int32Array.from({ length: this.n }, (_, i) => i);
    const find = (i) => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
    this.ties.forEach((t, e) => { if (this.live[e]) top[find(t.i)] = find(t.j); });
    const lots = new Map();
    for (let i = 0; i < this.n; i++) { const k = find(i); if (!lots.has(k)) lots.set(k, []); lots.get(k).push(i); }
    const weight = (list) => list.reduce((s, i) => s + this.m[i], 0);
    this.islands = [...lots.values()].sort((a, b) => weight(b) - weight(a));
    const main = this.islands.length > 1 ? this.islands.indexOf(this.mainLot(this.islands, weight)) : 0;
    if (main > 0) this.islands.unshift(...this.islands.splice(main, 1));
    this.main = this.islands[0] ?? [];
    this.inMain = new Uint8Array(this.n);
    for (const c of this.main) this.inMain[c] = 1;
  }

  // --- one small step -------------------------------------------------------------------------------------------------

  forces(h) {
    this.f.fill(0);
    this.t.fill(0);
    this.had.set(this.hits);
    this.hits.fill(0);
    this.spent += pullSeams(this, h);
  }

  /** One small step. Returns what rubbing took in it (J): forces that only take, over the way that was really gone. */
  move(h) {
    const { n, x, v, w, f, t, r, m, i: I, fd, td } = this;
    let took = 0;
    for (let c = 0; c < n; c++) {
      const k = 3 * c, a = h / m[c], b = h / I[c];
      if (this.hits[c]) for (let e = k; e < k + 3; e++) { took -= fd[e] * (v[e] + 0.5 * a * f[e]) + td[e] * (w[e] + 0.5 * b * t[e]); fd[e] = td[e] = 0; }
      v[k] += f[k] * a; v[k + 1] += f[k + 1] * a; v[k + 2] += f[k + 2] * a;
      w[k] += t[k] * b; w[k + 1] += t[k + 1] * b; w[k + 2] += t[k + 2] * b;
      x[k] += v[k] * h; x[k + 1] += v[k + 1] * h; x[k + 2] += v[k + 2] * h;
      spinOn(r, 9 * c, w[k] * h, w[k + 1] * h, w[k + 2] * h);
    }
    return h * took;
  }

  push(c, F, at) {
    const k = 3 * c, { f, t, x } = this, a = at[0] - x[k], b = at[1] - x[k + 1], d = at[2] - x[k + 2];
    f[k] += F[0]; f[k + 1] += F[1]; f[k + 2] += F[2];
    t[k] += b * F[2] - d * F[1]; t[k + 1] += d * F[0] - a * F[2]; t[k + 2] += a * F[1] - b * F[0];
  }

  /** A force and a twist on one cell, and how much that gives (W) as it moves now. */
  shove(c, F, T) { for (let k = 0; k < 3; k++) { this.f[3 * c + k] += F[k]; this.t[3 * c + k] += T[k]; } }
  shoved(c, F, T) { const k = 3 * c, { v, w } = this; return F[0] * v[k] + F[1] * v[k + 1] + F[2] * v[k + 2] + T[0] * w[k] + T[1] * w[k + 1] + T[2] * w[k + 2]; }

  /** The whole body had been given an impulse j and a twist l: takes them off its cells again. After load(). */
  unpush(j, l) {
    const { body, n, x, v, w, u, uw } = this, { com } = body, dv = mul(j, -1 / body.mass), dw = mul(body.invI(l), -1);
    for (let i = 0; i < n; i++) {
      const k = 3 * i, a = x[k] - com[0], b = x[k + 1] - com[1], c = x[k + 2] - com[2];
      const d = [dv[0] + dw[1] * c - dw[2] * b, dv[1] + dw[2] * a - dw[0] * c, dv[2] + dw[0] * b - dw[1] * a];
      for (let e = 0; e < 3; e++) { v[k + e] += d[e]; u[k + e] += d[e]; w[k + e] += dw[e]; uw[k + e] += dw[e]; }
    }
  }

  // --- how far things have gone ---------------------------------------------------------------------------------------

  /** How far two cells have come nearer or slid past each other since they were built, at most, with one step to come (m). */
  strayedBy(i, j) {
    const { p, u, uw, own, cells } = this, a = cells[i], b = cells[j], k = 3 * i, l = 3 * j;
    let d = 0, v = 0;
    for (let e = 0; e < 3; e++) { d += (p[k + e] - p[l + e] - a.com[e] + b.com[e]) ** 2; v += (u[k + e] - u[l + e]) ** 2; }
    const turned = (c) => sqrt(max(0, 3 - own[9 * c] - own[9 * c + 4] - own[9 * c + 8])), spin = (c) => abs(uw[3 * c]) + abs(uw[3 * c + 1]) + abs(uw[3 * c + 2]);
    return sqrt(d) + turned(i) * a.reach + turned(j) * b.reach + 1.5 * STEP * (sqrt(v) + spin(i) * a.reach + spin(j) * b.reach);
  }

  /** How far a cell has gone at its rim since it was built (m). */
  wentBy(c) {
    const { p, own } = this, { com, reach } = this.cells[c], k = 3 * c, q = 9 * c;
    return hypot(p[k] - com[0], p[k + 1] - com[1], p[k + 2] - com[2]) + sqrt(max(0, 3 - own[q] - own[q + 4] - own[q + 8])) * reach;
  }

  /** Energy of the cells against each other: when it is gone the machine may go stiff again. */
  trembling() {
    const { u, uw, m, i: I } = this;
    let e = 0;
    for (const c of this.main) { const k = 3 * c; e += m[c] * (u[k] ** 2 + u[k + 1] ** 2 + u[k + 2] ** 2) + I[c] * (uw[k] ** 2 + uw[k + 1] ** 2 + uw[k + 2] ** 2); }
    return e / 2;
  }

  /** All that moves (J): for the audit. */
  moving() {
    const { v, w, m, i: I, n } = this;
    let e = 0;
    for (let c = 0; c < n; c++) { const k = 3 * c; e += m[c] * (v[k] ** 2 + v[k + 1] ** 2 + v[k + 2] ** 2) + I[c] * (w[k] ** 2 + w[k + 1] ** 2 + w[k + 2] ** 2); }
    return e / 2;
  }

  /** Where a cell is against where it was when this skeleton was built: q = R p + t (m, frame of the body). */
  transformOf(c) { const R = Array.from(this.own.subarray(9 * c, 9 * c + 9)); return { R, t: sub(vec3(this.p, c), matVec(R, this.cells[c].com)) }; }
}

// What a skeleton was made for: another one is due when something has been cut, broken, bent or lost.
export const stampOf = (machine, body) => { let sum = machine.build * 1e6 + body.items.size; for (const i of body.items) sum += i.gouges * 1000; return sum; };

// Fast enough for sound to cross a cell in one step; beyond 192 the small machines cost more than it shows.
function stepsFor(ties) {
  const gaps = ties.filter((t) => t.kind === OWN).map((t) => t.gap).sort((a, b) => a - b), gap = gaps[Math.floor(gaps.length / 4)] ?? 0.1;
  return clamp(Math.round(0.9 * STEP * 5000 / gap / 16) * 16, 16, 96);
}

// --- helpers -------------------------------------------------------------------------------------------------------------

export const vec3 = (a, i) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
export const putAt = ({ R, t }, p) => add(matVec(R, p), t);
/** First B, then A. */
export const chain = (A, B) => ({ R: matMul(A.R, B.R), t: add(matVec(A.R, B.t), A.t) });
export const inverse = ({ R, t }) => { const B = matT(R); return { R: B, t: mul(matVec(B, t), -1) }; };
/** For Manifold: columns, mm. */
export const matrixFor = ({ R, t }) => [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, 1000 * t[0], 1000 * t[1], 1000 * t[2], 1];

export function movedPoints({ R, t }, P) {
  const out = new Float64Array(P.length);
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = R[3 * k] * P[i] + R[3 * k + 1] * P[i + 1] + R[3 * k + 2] * P[i + 2] + t[k];
  return out;
}

export function rotationVector(m) {
  const v = [m[7] - m[5], m[2] - m[6], m[3] - m[1]], s = length(v) / 2;
  return mul(v, s < 1e-7 ? 0.5 : Math.atan2(s, (m[0] + m[4] + m[8] - 1) / 2) / (2 * s));
}

// How the engine turns a body that nothing touches in one step: in a few parts, each with the gyroscopic turning first
// (one step of Newton, as in Bullet) and then the turn itself.
function tumble({ rot, inertia }, w, dt, parts) {
  const h = dt / parts;
  for (let n = 0; n < parts; n++) {
    const I = matMul(matMul(rot, inertia), matT(rot)), L = matVec(I, w), f = mul(cross(w, L), h), wI = matMul(skew(w), I), S = skew(L);
    w = sub(w, matVec(matInverse(I.map((x, k) => x + h * (wI[k] - S[k]))), f));
    rot = matMul(turnedBy(w, h), rot);
  }
  return { ang: w, rot };
}
const skew = ([x, y, z]) => [0, -z, y, z, 0, -x, -y, x, 0];

function turnedBy(w, dt) {
  const a = length(w) * dt;
  if (a < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const n = normalize(w), s = Math.sin(a / 2);
  return quatToMat([n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]);
}

// Turns a rotation matrix on by a small angle, exactly to the third order, and keeps it a rotation.
function spinOn(r, o, x, y, z) {
  const s = x * x + y * y + z * z, p = 1 - s / 6, q = 0.5 - s / 24;
  for (let c = 0; c < 3; c++) {
    const a = r[o + c], b = r[o + 3 + c], d = r[o + 6 + c], e = y * d - z * b, f = z * a - x * d, g = x * b - y * a;
    r[o + c] = a + p * e + q * (y * g - z * f); r[o + 3 + c] = b + p * f + q * (z * e - x * g); r[o + 6 + c] = d + p * g + q * (x * f - y * e);
  }
  let l = 1 / sqrt(r[o] ** 2 + r[o + 3] ** 2 + r[o + 6] ** 2);
  r[o] *= l; r[o + 3] *= l; r[o + 6] *= l;
  const d = r[o] * r[o + 1] + r[o + 3] * r[o + 4] + r[o + 6] * r[o + 7];
  r[o + 1] -= d * r[o]; r[o + 4] -= d * r[o + 3]; r[o + 7] -= d * r[o + 6];
  l = 1 / sqrt(r[o + 1] ** 2 + r[o + 4] ** 2 + r[o + 7] ** 2);
  r[o + 1] *= l; r[o + 4] *= l; r[o + 7] *= l;
  r[o + 2] = r[o + 3] * r[o + 7] - r[o + 6] * r[o + 4]; r[o + 5] = r[o + 6] * r[o + 1] - r[o] * r[o + 7]; r[o + 8] = r[o] * r[o + 4] - r[o + 3] * r[o + 1];
}

// A shaft in a hole of a wall or a tube is held over all of that wall's depth, even when only one spot is written down.
function slideSeat({ type, a, b, dir }) {
  if (type !== 'clamp' && type !== 'press') return 0;
  const along = (item) => { let lo = Infinity, hi = -Infinity; for (const h of item.hulls) for (let i = 0; i < h.points.length; i += 3) { const x = dot(vec3(h.points, i / 3), dir); lo = min(lo, x); hi = max(hi, x); } return [lo, hi]; };
  const [p, q] = [along(a), along(b)];
  return 0.29 * max(0, min(p[1], q[1]) - max(p[0], q[0]));
}

// The height c at which the sum of min(x, c) over the list is just `room`.
function ceilingFor(list, room) {
  const sorted = [...list].sort((a, b) => a - b);
  let left = room;
  for (let k = 0; k < sorted.length; k++) {
    const each = left / (sorted.length - k);
    if (sorted[k] > each) return each;
    left -= sorted[k];
  }
  return Infinity;
}

const thin = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, k) => list[Math.floor((k + 0.5) * list.length / most)]));
const even = (k, F, kr, M) => ({ kn: k, ks: k, kt: kr, k1: kr, k2: kr, pull: F, push: F, shear: F, T: M, M1: M, M2: M, tear: Infinity, keeps: 1 });
const inMetres = (k) => ({
  kn: k.kn * 1000, ks: k.ks * 1000, kt: k.kt / 1000, k1: k.k1 / 1000, k2: k.k2 / 1000, pull: k.pull, push: k.push, fold: min(k.fold, k.push), shear: k.shear,
  T: k.T / 1000, M1: k.M1 / 1000, M2: k.M2 / 1000, keeps: k.keeps, stretch: k.stretch,
});

function frameOf(n) {
  const u = normalize(cross(n, abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0]));
  return { n, u, v: cross(n, u) };
}

const farthest = (p, c) => { let r = 0; for (let i = 0; i < p.length; i += 3) r = max(r, hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2])); return r; };

export function boxOf(p) {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { if (p[i + k] < out[k]) out[k] = p[i + k]; if (p[i + k] > out[k + 3]) out[k + 3] = p[i + k]; }
  return out;
}
const outside = (b, p) => hypot(max(b[0] - p[0], 0, p[0] - b[3]), max(b[1] - p[1], 0, p[1] - b[4]), max(b[2] - p[2], 0, p[2] - b[5]));
export const NEAR = REACH;
export { quatFromMat, pointInertia, Hull };
