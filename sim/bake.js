// A machine that has been soft goes stiff again: what its cells did becomes its shape.
//
//   bake(forming, skeleton) → null when it only sprang back, or { t, machine, items, spent, off }
//   writeForm(forming, machine, items, { spent })      the event `form`, and new solids for what is dented only
//
// In this order: the frame of the body is laid on its heaviest cell again (so what did not bend does not move), torn seams
// are cut, bent parts get new solids, hulls and middles, joints, bearings, axles and wires move along, and whatever no
// longer hangs on anything leaves with the speed it had.
//
// Events (all of them against the shape as it was drawn, so that a picture can be made from the last ones alone):
//
//   { e: 'form', side, ms, spent, rang,           how long it took, the joules that went into the metal, and about how many rang out in it
//     items:  [{ i, body, cells }]                i: place in model.items, cells: base64 Float32, 7 a cell (core/bend.js). The
//                                                 whole story, not a change. An item in pieces has a line for each of its bodies
//     dents:  [{ i, body, at, n, a, R, deep }]    only new ones. Several on one spot add up
//     torn:   [{ i, body, seam }]                 only new ones
//     links:  [{ i, at, axis }]                   i: place in model.links. mm. Every wheel or rotor whose seat has moved
//     wires:  [{ i, path }] }                     i: place in robot.wires. mm. Only those that something took along
//   { e: 'soft', side, from, step: 1/240, frames, poses }
//                                                 frames: base64 Int16, 7 × cells × frames, all cells of the machine's own body in
//                                                 the order of model.items and of their grid: quaternion / 32767, and how far
//                                                 the middle of the cell has gone, in 0.1 mm. poses: base64 Float32, 7 a frame: the
//                                                 body (quaternion, m). from: when it began. It is told when it is over

import * as geometry from '../core/geometry.js';
import { tableOf, place, jag, middleOf } from '../core/bend.js';
import { AT, W, OWN, JOINT } from './seams.js';
import { putAt, chain, inverse, matrixFor, movedPoints, piecesOf, formOf, vec3, boxOf, STILL } from './skeleton.js';
import { hullsWithin } from './shapes.js';
import { Hull, STEP, add, sub, mul, dot, cross, length, normalize, addScaled, matVec, matMul, matT, matInverse, pointInertia, quatFromMat, quatFromAxis, quatToMat, clamp } from './world.js';

const SAME = 0.0004;       // m. What has moved less than this has not moved
const SPRING = 1e-3;       // J a kilo: less than this in the metal, and it sprang back to where it was
const SEEN = 0.001;        // m. Nor is it another shape when no place has gone further than this. What the seams have borne is kept
const SLIT = 0.6;          // mm taken out where a seam has torn
const MOST = 2400;         // corners of a bent solid. It is cut and run into, the page draws its own (client/big)

export function bake(forming, s) {
  const { damage, box } = forming, { machine, body } = s, film = forming.films.get(s);
  forming.films.delete(s);
  forming.soften(s, false);
  if (body.gone) return null;
  const changed = s.builds !== machine.build * 4096 + body.items.size;
  const dents = [...s.byItem.keys()].some((i) => i.form?.dents.some((d) => d.fresh));
  if (!changed && !dents && !s.gone.length && (s.spent < SPRING * body.mass || unseen(s))) {
    // Nothing gave: it springs back to where it was, and nobody has to be told. How it moves as a whole is in the body.
    for (const [item, own] of s.byItem) if (own.split) backToShape(damage, item, own);
    s.load();
    const speeds = speedsOf(s);
    backOnPins(s);
    giveSpeeds(machine, speeds, s, body, false);
    forming.rang += s.rang;
    keepWear(s);
    s.atRest();
    return null;
  }
  s.load();
  const speeds = speedsOf(s);
  const back = ontoHeaviest(s), since = s.cells.map((c) => s.transformOf(c.index));
  const report = { t: box.time, machine, items: [], links: [], spent: s.spent, off: [], ms: Math.round(1000 * (box.time - s.since)) };
  // Something that has come off meanwhile kept the frame it had.
  const moved = (item, c) => (item.body === body ? chain(back, since[c]) : since[c]);
  const torn = keepWear(s);
  const bodies = new Set([body]), low = Math.min(0, lowestOf(machine));
  for (const [item, own] of s.byItem) {
    const { form } = item;
    if (!form || item.shredded || !item.solid) continue;
    let far = 0;
    const before = form.T.map((T) => T);
    form.T = form.T.map((T, k) => {
      const cell = own.rotor ? own.list[0] : own.list[k];
      if (!cell) return T;
      const go = moved(item, cell.index), next = chain(go, T);
      if (form.parts[k].share) far = Math.max(far, furthest(go, cell.points));
      return next;
    });
    settleEmpty(form);
    if (far > SAME || torn.has(item) || form.dents.some((d) => d.fresh)) {
      reshape(damage, item, torn.get(item), before);
      if (own.rotor) (report.refit ??= new Set()).add(own.list[0].spin.link);
      bodies.add(item.body);
      report.items.push(item);
    } else {
      form.T = before;
      if (own.split) backToShape(damage, item, own);
    }
  }
  const go = (item, p) => { const c = s.byItem.has(item) ? s.nearestCell(item, p) : null; return c ? moved(item, c.index) : null; };
  moveJoints(s, go);
  moveSpins(s, machine, moved, report, forming);
  carryLinks(s, machine, body, moved, back, damage, report, bodies);
  report.wires = moveWires(damage.power?.(machine), s, moved);
  const loose = letGo(s, damage, torn, body);
  for (const b of [...bodies, body]) if (!b.gone && b.items.size) machine.weigh(b);
  if (report.refit) for (const link of machine.links) if (report.refit.has(link) && !link.loose && !link.body.gone) machine.refit(link);
  giveSpeeds(machine, speeds, s, body, loose || changed);
  forming.rang += report.rang = s.rang;
  offFloor(machine, low);
  report.off = loose ? machine.items.filter((i) => i.off).map((i) => i.id) : [];
  // Another body of this machine that is soft just now is no other structure by that. Taken for one it would be baked next, then this one
  // again, in every step and without end (a mech that fell on its bent leg: shank and foot, 100 processor seconds for each one of the fight)
  const others = forming.awake.filter((o) => o !== s && o.machine === machine && !o.stale);
  machine.build++;
  for (const o of others) o.builds += 4096;
  // A leg that has bent carries its weight elsewhere, and its joint is elsewhere: whoever balances has to know (sim/mech).
  if (machine.mech?.renew) for (const link of machine.links) if (bodies.has(link.body) || report.links.includes(link)) machine.mech.renew(link);
  forming.skeletons.delete(body);
  writeSoft(forming, s, film);
  writeForm(forming, machine, report.items, report);
  return report;
}

// Has it bent by so little that nobody could tell? A new shape costs as much as fifty steps of the engine.
function unseen(s) {
  const { cells } = s, still = s.main.filter((c) => !cells[c].spin), heavy = still.reduce((a, b) => (cells[b].mass > cells[a].mass ? b : a), still[0]);
  if (heavy === undefined) return false;
  const back = inverse(s.transformOf(heavy));
  return cells.every((c) => c.spin || furthest(chain(back, s.transformOf(c.index)), c.points) < SEEN);
}

/** Out of its sums: whoever it belongs to goes on as it was before this step, whole and stiff. */
export function drop(forming, s) {
  forming.films.delete(s);
  forming.soften(s, false);
  for (const [item, own] of s.byItem) if (own.split) backToShape(forming.damage, item, own);
  forming.skeletons.delete(s.body);
  s.awake = false;
}

const speedsOf = (s) => Array.from({ length: s.n }, (_, c) => ({ x: vec3(s.x, c), v: vec3(s.v, c), w: vec3(s.w, c), m: s.m[c], i: s.i[c] }));

// The heaviest cell bends least: its frame becomes the frame of the body. Returns the way from the old one into it.
// What hangs on a joint has its pin at one place in its own frame and in that of what it hangs on. When it has bent between
// there and its heaviest cell, the frame goes with the pin and stays as it was turned: the engine puts a joint that is off
// together again within one step, and throws whatever hangs on it (forks bent by 22 mm: 14 kJ out of nothing).
function ontoHeaviest(s) {
  const { body, machine } = s;
  const still = s.main.filter((c) => !s.cells[c].spin), list = still.length ? still : s.main;
  const c = list.reduce((a, b) => (s.cells[b].mass > s.cells[a].mass ? b : a));
  let T = s.transformOf(c);
  const link = machine.links.find((l) => !l.virtual && l.joint && l.body === body), pin = link && s.pinOf(link);
  if (pin && length(sub(putAt(T, link.at), pin)) + 0.3 * Math.sqrt(Math.max(0, 3 - T.R[0] - T.R[4] - T.R[8])) > SAME / 2) T = { R: STILL().R, t: sub(pin, link.at) };
  const pos = body.toWorld(T.t), rot = matMul(body.rot, T.R), { vel, ang } = body;
  body.place(pos, quatFromMat(rot), vel, ang);
  return inverse(T);
}

function furthest({ R, t }, P) {
  let most = 0;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    most = Math.max(most, (R[0] * x + R[1] * y + R[2] * z + t[0] - x) ** 2 + (R[3] * x + R[4] * y + R[5] * z + t[1] - y) ** 2 + (R[6] * x + R[7] * y + R[8] * z + t[2] - z) ** 2);
  }
  return Math.sqrt(most);
}

// Places of the raster that are empty go with a neighbour, so that nothing is bent towards where they were.
function settleEmpty(form) {
  const { grid } = form.cells;
  form.parts.forEach((part, k) => {
    if (part.share) return;
    let best = -1, least = Infinity;
    form.parts.forEach((p, j) => { const d = Math.abs(grid[j][0] - grid[k][0]) + Math.abs(grid[j][1] - grid[k][1]); if (p.share && d < least) { least = d; best = j; } });
    if (best >= 0) form.T[k] = form.T[best];
  });
}

// What each seam has been through stays with its item. Returns the seams that tore, by item.
function keepWear(s) {
  const { K } = s, torn = new Map();
  s.ties.forEach((t, e) => {
    if (t.kind !== OWN) return;
    const { list } = s.byItem.get(t.item);
    for (const [item, own] of s.byItem) {
      if (own.list !== list || !item.form) continue;
      const state = item.form.seams[t.seam];
      state.work = K[e * W + AT.work];
      state.pressed = K[e * W + AT.pressed];
      if (s.live[e] || !state.live) continue;
      state.live = false;
      if (!torn.has(item)) torn.set(item, []);
      torn.get(item).push(t.seam);
    }
  });
  return torn;
}

// ------------------------------------------------------------------------------------------------------- new solids

const flat = ({ R, t }) => [...quatFromMat(R), ...t];
export const transformsOf = (form) => form.T.flatMap(flat);
const tornOf = (form) => form.seams.flatMap((s, k) => (s.live ? [] : [k]));

// A spot (mm) that was on the item before this blow: where it is now.
function nowAt(form, before, p) {
  const q = mul(p, 0.001);
  let best = 0, least = Infinity;
  form.parts.forEach((part, k) => { const d = part.share ? length(sub(putAt(before[k], part.com), q)) : Infinity; if (d < least) { least = d; best = k; } });
  return mul(putAt(chain(form.T[best], inverse(before[best])), q), 1000);
}

// Has every cell gone the same way? Then an item was carried along and is not bent.
function asOne(form, cells = null) {
  const list = cells ?? form.T.map((_, k) => k), first = list.find((k) => form.parts[k].share) ?? list[0], back = inverse(form.T[first]);
  for (const k of list) if (form.parts[k].share && furthest(chain(back, form.T[k]), form.parts[k].points) > SAME / 2) return null;
  return form.T[first];
}

// A sheet that is folded through itself has places that count twice or less than nothing. No body has such a middle or such an
// inertia, and a loose piece with an inertia below zero ends the whole fight (found by Stock).
const isBody = ({ com, volume, moment: [[a, d, e], [, b, f], [, , c]] }, was) => com.every(Number.isFinite) && volume > 0.7 * was && volume < 1.3 * was
  && a > 0 && b > 0 && c > 0 && a + b >= c && b + c >= a && a + c >= b && a * b > d * d && a * c > e * e && b * c > f * f && a * (b * c - f * f) - d * (d * c - f * e) + e * (d * f - b * e) > 0;

// Squares of the three sides of a cell, added up (m²).
const sizeOf = (P) => { const b = boxOf(P); return [0, 1, 2].reduce((s, k) => s + (b[k + 3] - b[k]) ** 2, 0); };

// Then from its cells, each where it is now: they have not changed their shape.
function ofCells(item, form) {
  const list = form.parts.flatMap((p, k) => (p.share ? [{ m: item.mass * p.share, x: putAt(form.T[k], p.com), size: sizeOf(p.points) }] : [])), all = list.reduce((s, q) => s + q.m, 0);
  item.com = mul(list.reduce((s, q) => addScaled(s, q.x, q.m), [0, 0, 0]), 1 / all);
  item.inertia = list.reduce((I, q) => { const own = pointInertia(q.m, sub(q.x, item.com)); return I.map((x, k) => x + own[k] + (k % 4 ? 0 : q.m * q.size / 18)); }, [0, 0, 0, 0, 0, 0, 0, 0, 0]);
}

function reshape(damage, item, torn, before) {
  const { form } = item, fresh = form.dents.length > 0;
  if (torn?.length) tear(form, torn);
  const one = !fresh && asOne(form);
  const solid = one ? form.rest.transform(matrixFor(one)) : bentSolid(form);
  const old = item.volume ?? item.def.volume;
  damage.setSolid(item, solid);
  if (item.crumbs?.length) item.crumbs = item.crumbs.map((p) => nowAt(form, before, p));
  if (torn?.length || !old) { const v = form.rest.volume(); if (old && v < old) { const k = v / old; item.mass *= k; item.inertia = item.inertia.map((x) => x * k); } item.volume = v; }
  if (one) {
    // Carried along: a motor or a battery is not the same stuff all through, so it keeps its own middle and inertia.
    const go = chain(one, inverse(before[form.parts.findIndex((p) => p.share)] ?? before[0]));
    item.com = putAt(go, item.com);
    item.inertia = matMul(matMul(go.R, item.inertia), matT(go.R));
  } else {
    const m = geometry.measure(geometry.meshOf(solid));
    if (isBody(m, form.rest.volume())) {
      item.com = mul(m.com, 0.001);
      const k = item.mass / m.volume * 1e-6;
      item.inertia = m.moment.flat().map((x) => x * k);
    } else ofCells(item, form);
  }
  for (const d of form.dents) d.fresh = false;
  backToShape(damage, item, null);
}
// How low a body reaches (m), without its wheels: those have tyres.
function lowest(body) {
  const h = body.pos[2], a = body.rot[6], b = body.rot[7], c = body.rot[8];
  let low = Infinity;
  for (const { hulls } of body.items) for (const { points: P } of hulls ?? []) for (let i = 0; i < P.length; i += 3) {
    const z = h + a * P[i] + b * P[i + 1] + c * P[i + 2];
    if (z < low) low = z;                                        // a corner that is no number is no corner
  }
  return low;
}
const lowestOf = (machine) => machine.bodies.reduce((low, b) => (b.gone || b.loose ? low : Math.min(low, lowest(b))), Infinity);

// (A height that is none is none of anything: it went to every body of the machine from here, and the round was void.)
// Whatever still is lower in the floor than something of it was before: the whole machine is lifted by that, by place and not by
// speed. A foot under a bent leg cannot be turned out of the floor.
function offFloor(machine, least) {
  const up = least - lowestOf(machine);
  if (!(up >= SAME && up < 1)) return;                              // also when it is no number: that once set every body of a machine down by itself, and the engine tore it apart (31 MJ in one step)
  for (const b of machine.bodies) if (!b.gone && !b.loose) b.place(add(b.pos, [0, 0, up]), b.quat, b.vel, b.ang);
}

/**
 * What hangs on a hinge and has been taken into the floor with it lies on the floor instead: it is turned back until it is as
 * low as it was. Returns the way it was turned, in the world.
 */
function onFloor(link, T, least) {
  const { body } = link;
  if (link.type !== 'hinge' || lowest(body) > least - SAME) return null;
  const { rot, pos, vel, ang } = body, at = body.toWorld(putAt(T, link.at)), axis = normalize(matVec(rot, matVec(T.R, link.axis)));
  const swing = (by) => { const R = quatToMat(quatFromAxis(axis, by)); return { R, t: sub(at, matVec(R, at)) }; };
  const turned = (by) => { const { R, t } = chain(swing(by), { R: rot, t: pos }); body.place(t, quatFromMat(R), vel, ang); return lowest(body) - least; };
  let by = 0, off = turned(0), step = 0.002;
  if (turned(step) < off) step = -step;
  for (let n = 0; n < 20 && off < -1e-5; n++) {
    const more = turned(by + step) - off;
    if (!(more > 0)) break;                                       // turning does not help: it lies flat under its hinge
    const next = by + step * Math.min(-off / more, 20), then = turned(next);
    if (then < off) break;
    by = next; off = then;
  }
  if (Math.abs(by) > 0.2) by = 0;
  turned(by);
  return by ? swing(by) : null;
}

/** What the engine collides with, see hullsNow(). */
function backToShape(damage, item, own) {
  const { form } = item;
  if (own?.rotor) { own.split = false; const spin = own.list[0].spin, one = [...spin.colliders]; for (const c of one) if (c.isValid()) { c.setTranslationWrtParent({ x: 0, y: 0, z: 0 }); c.setRotationWrtParent({ x: 0, y: 0, z: 0, w: 1 }); } return; }
  const was = own?.was;
  item.hulls = was && was.of === form.hulls ? was.hulls : hullsNow(form);          // it sprang back: nothing has to be made anew
  if (own) { own.split = false; own.was = null; }
  if (item.colliders.length) damage.refreshColliders(item);
}

/**
 * The convex pieces of an item as it is bent now, as few as will do: the engine and the teeth look at every one of them in every
 * step, and a car that has crashed once must not cost three times as much for the rest of the fight. A piece that is nowhere
 * more than LOOSE from where its metal is goes along whole. Of the others the cells that are still in line grow together.
 */
export function hullsNow(form) {
  const { hulls, T } = form, { grid } = form.cells, all = grid.map((_, k) => k), one = asOne(form) ?? stiffest(form, all);
  const whole = (h, go) => new Hull(Float32Array.from(movedPoints(go, h.points)));
  if (one) return hulls.map((h) => whole(h, one)).filter((h) => h.ok);
  const pieces = piecesOf(form), out = [];
  hulls.forEach((hull, n) => {
    const mine = new Map();
    form.pieceOf.forEach((from, k) => { const i = from.indexOf(n); if (i >= 0) mine.set(k, pieces[k][i]); });
    const go = stiffest(form, [...mine.keys()], mine);
    if (go) { out.push(whole(hull, go)); return; }
    for (const lot of inLine(form, [...mine.keys()])) out.push(new Hull(Float32Array.from(lot.flatMap((k) => Array.from(movedPoints(T[k], mine.get(k)))))));
  });
  return out.filter((h) => h.ok);
}

const LOOSE = 0.003;         // m

// The cell that all of them can go with as if nothing had bent, or nothing.
function stiffest(form, list, points = null) {
  const { T, parts } = form;
  let best = null, least = LOOSE;
  for (const i of list) {
    if (list.length > 1 && !parts[i].share) continue;
    const back = inverse(T[i]);
    let worst = 0;
    for (const k of list) if (k !== i && (worst = Math.max(worst, furthest(chain(back, T[k]), points?.get(k) ?? parts[k].points))) >= least) break;
    if (worst < least) { least = worst; best = T[i]; }
  }
  return best;
}

// Blocks of the raster, a by b cells, that are bent by less than 3 degrees and 6 mm in themselves.
function inLine(form, list) {
  const { T, parts, cells: { grid } } = form, at = new Map(list.map((k) => [grid[k][0] * 64 + grid[k][1], k])), left = new Set(list), lots = [];
  const near = (i, k) => { const { R } = chain(inverse(T[i]), T[k]), { com } = parts[k]; return R[0] + R[4] + R[8] > 1 + 2 * Math.cos(0.052) && length(sub(putAt(T[k], com), putAt(T[i], com))) < 0.006; };
  for (const k of [...list].sort((x, y) => grid[x][1] - grid[y][1] || grid[x][0] - grid[y][0])) {
    if (!left.has(k)) continue;
    const [a, b] = grid[k], row = [k], fits = (q) => q !== undefined && left.has(q) && near(k, q);
    for (let x = a + 1, q; fits(q = at.get(x * 64 + b)); x++) row.push(q);
    const lot = [...row];
    for (let y = b + 1; ; y++) { const next = row.map((_, x) => at.get((a + x) * 64 + y)); if (!next.every(fits)) break; lot.push(...next); }
    for (const q of lot) left.delete(q);
    lots.push(lot);
  }
  return lots;
}

/** The solid of an item as its cells stand now. */
export function bentSolid(form) {
  const table = tableOf(form.cells, transformsOf(form), form.dents, tornOf(form), true), mesh = geometry.meshOf(form.rest);
  const long = form.cells.hi[0] - form.cells.lo[0], bent = finely(mesh, table, form.dents, clamp(long / 900, 0.2, 2.5));
  let solid = null;
  try { solid = geometry.solidOfMesh(bent); } catch { solid = null; }
  if (solid && !solid.isEmpty() && solid.volume() > 0) return solid;
  solid?.delete();
  const out = [0, 0, 0];
  return form.rest.warp((v) => { place(table, v, out); v[0] = out[0]; v[1] = out[1]; v[2] = out[2]; });
}

/**
 * A mesh in its new shape with as many corners as that takes: an edge is halved where the bent surface leaves the
 * straight line between its ends by more than `miss` (mm). Neighbours share their edges, so nothing opens.
 */
export function finely({ v, i }, table, dents, miss) {
  const P = Array.from(v), Q = [], p = [0, 0, 0], q = [0, 0, 0];
  const put = (k) => { p[0] = P[3 * k]; p[1] = P[3 * k + 1]; p[2] = P[3 * k + 2]; place(table, p, q); Q[3 * k] = q[0]; Q[3 * k + 1] = q[1]; Q[3 * k + 2] = q[2]; };
  for (let k = 0; k < P.length / 3; k++) put(k);
  let T = Array.from(i);
  const fine = new Set(), BIG = 2 ** 26;
  const long = (a, b) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
  const bends = (a, b) => {
    const L = long(a, b);
    if (L < Math.max(4, 8 * miss)) return false;
    const n = clamp(Math.round(L / 9), 1, 40) | 1;
    for (let s = 1; s <= n; s++) {
      const f = s / (n + 1);
      for (let c = 0; c < 3; c++) p[c] = P[3 * a + c] + f * (P[3 * b + c] - P[3 * a + c]);
      place(table, p, q);
      let d = 0;
      for (let c = 0; c < 3; c++) d += (q[c] - Q[3 * a + c] - f * (Q[3 * b + c] - Q[3 * a + c])) ** 2;
      if (d > miss * miss) return true;
    }
    return false;
  };
  for (let round = 0; round < 14 && P.length < 3 * MOST; round++) {
    const middle = new Map(), split = (a, b) => {
      const key = a < b ? a * BIG + b : b * BIG + a;
      if (middle.has(key)) return;
      const k = P.length / 3;
      for (let c = 0; c < 3; c++) P.push((P[3 * a + c] + P[3 * b + c]) / 2);
      put(k);
      middle.set(key, k);
    };
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [T[t], T[t + 1], T[t + 2]];
      for (const [x, y] of [[a, b], [b, c], [c, a]]) {
        const key = x < y ? x * BIG + y : y * BIG + x;
        if (fine.has(key) || middle.has(key)) continue;
        if (bends(x, y)) split(x, y); else fine.add(key);
      }
      // A dent in the middle of a large face touches none of its edges.
      for (const d of dents) {
        const far = distanceTo(d.at, P, a, b, c);
        if (far > d.R) continue;
        const L = [long(a, b), long(b, c), long(c, a)], k = L.indexOf(Math.max(...L));
        if (L[k] > Math.max(3, 0.7 * d.a, 0.45 * far)) { const e = [[a, b], [b, c], [c, a]][k]; split(...e); }
      }
    }
    if (!middle.size) break;
    const next = [], at = (a, b) => middle.get(a < b ? a * BIG + b : b * BIG + a);
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [T[t], T[t + 1], T[t + 2]], x = at(a, b), y = at(b, c), z = at(c, a), n = (x !== undefined) + (y !== undefined) + (z !== undefined);
      if (!n) next.push(a, b, c);
      else if (n === 3) next.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (n === 1) { if (x !== undefined) next.push(a, x, c, x, b, c); else if (y !== undefined) next.push(a, b, y, a, y, c); else next.push(a, b, z, z, b, c); }
      else {
        // Two sides are halved: the corner between them, and what is left cut along its shorter diagonal.
        const [o, r, s, m, l] = x === undefined ? [c, a, b, z, y] : y === undefined ? [a, b, c, x, z] : [b, c, a, y, x];    // corner, then on, then back; middles beside it
        next.push(o, m, l);
        if (long(m, s) < long(l, r)) next.push(m, r, s, m, s, l); else next.push(m, r, l, r, s, l);
      }
    }
    T = next;
  }
  return { v: Float32Array.from(Q), i: Uint32Array.from(T) };
}

// From a point to a triangle, mm (good enough: to the plane and the box round it).
function distanceTo(p, P, a, b, c) {
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const x = P[3 * a + k], y = P[3 * b + k], z = P[3 * c + k];
    sum += Math.max(Math.min(x, y, z) - p[k], 0, p[k] - Math.max(x, y, z)) ** 2;
  }
  return Math.sqrt(sum);
}

// --------------------------------------------------------------------------------------------------------- tears

/** Cuts the seams that have torn out of the shape at rest, along the line on which core/bend.js parts them. */
function tear(form, seams) {
  const table = tableOf(form.cells, transformsOf(form), [], tornOf(form), true);
  for (const e of seams) {
    const tool = slitAt(form, form.cells.seams[e], table), next = form.rest.subtract(tool);
    if (next.volume() > 1) {
      const hulls = hullsWithin({ solid: next }, form.hulls);
      form.rest.delete();
      form.rest = next;
      if (hulls.length) form.hulls = hulls;
      form.stale = true;
    } else next.delete();
    tool.delete();
  }
}

function slitAt({ cells }, s, table) {
  const { CrossSection } = geometry.wasm(), { axes: [p, q, t], at, bt, lo, hi, grid } = cells;
  const along = Math.abs(dot(s.n, p)) > 0.9, [a, b] = grid[s.i];
  const [n, o] = along ? [p, q] : [q, p], line = along ? at[a + 1] : bt[b + 1], from = along ? bt[b] : at[a], to = along ? bt[b + 1] : at[a + 1];
  const first = along ? b === 0 : a === 0, last = along ? b === bt.length - 2 : a === at.length - 2;
  // Drawn in x = place along the seam + place through the metal, y = across it; a slanted prism, as the teeth of a tear run.
  const deep0 = lo[2] - 1, deep = hi[2] - lo[2] + 2, x0 = from - (first ? 4 : 0) + deep0, x1 = to + (last ? 4 : 0) + deep0 + deep, one = [], two = [];
  for (let x = x0; ; x = Math.min(x + 1.1, x1)) { const y = line - jag(x); one.push([x, y - SLIT / 2]); two.push([x, y + SLIT / 2]); if (x >= x1) break; }
  const outline = new CrossSection([[...one, ...two.reverse()]], 'NonZero'), band = outline.extrude(deep);
  const cut = (solid, side, x) => { const out = solid.trimByPlane(side, x); solid.delete(); return out; };
  // x → o, y → n, z → through the metal and back along the seam.
  const z = t.map((x, k) => x - o[k]);
  let tool = band.transform([...o, 0, ...n, 0, ...z, 0, ...t.map((x, k) => x * deep0 - o[k] * deep0), 1]);
  outline.delete();
  band.delete();
  if (!first) tool = cut(tool, o, from - 0.4);
  if (!last) tool = cut(tool, o.map((x) => -x), -to - 0.4);
  if (table.kind !== 1) return tool;
  // In a sheet the creases, and tears with them, run between points off the raster: from there back to where it is drawn.
  const out = tool.warp((v) => {
    const c = dot(v, t), a1 = dot(v, p), b1 = dot(v, q);
    let x = a1, y = b1;
    for (let k = 0; k < 12; k++) { const [da, db] = offRaster(table, x, y); x = a1 - da; y = b1 - db; }
    for (let k = 0; k < 3; k++) v[k] = p[k] * x + q[k] * y + t[k] * c;
  });
  tool.delete();
  return out;
}

// As in place() of core/bend.js.
function offRaster({ at, bt, na, nb, nodes }, a, b) {
  const sa = clamp((a - at[0]) / (at[na] - at[0]), 0, 1) * na, sb = clamp((b - bt[0]) / (bt[nb] - bt[0]), 0, 1) * nb, i = Math.min(na - 1, Math.floor(sa)), j = Math.min(nb - 1, Math.floor(sb)), u = sa - i, v = sb - j;
  const n = [nodes[i * (nb + 1) + j], nodes[(i + 1) * (nb + 1) + j], nodes[i * (nb + 1) + j + 1], nodes[(i + 1) * (nb + 1) + j + 1]];
  return [0, 1].map((k) => (n[0][k] * (1 - u) + n[1][k] * u) * (1 - v) + (n[2][k] * (1 - u) + n[3][k] * u) * v);
}

// ------------------------------------------------------------------------------------------- what hangs on the shape

function moveJoints(s, go) {
  const share = new Map();
  s.ties.forEach((t, e) => {
    if (t.kind !== JOINT) return;
    if (!share.has(t.joint)) share.set(t.joint, { all: 0, left: 0, work: 0, gone: [] });
    const it = share.get(t.joint);
    it.all += t.share;
    if (s.live[e]) it.left += t.share; else it.gone.push(...t.spots);
    if (s.live[e] && t.fold > 0) t.joint.out = (t.joint.out ?? 0) + Math.abs(s.K[e * W + AT.moved]);
    it.work = Math.max(it.work, s.K[e * W + AT.work] / s.K[e * W + AT.tear]);
  });
  for (const [joint, { all, left, work, gone }] of share) {
    if (joint.broken) continue;
    joint.tired = Math.max(joint.tired, Math.min(0.9, work));
    if (gone.length && left > 0) {
      joint.shearN *= left / all;
      joint.tensileN *= left / all;
      if (joint.type === 'bolts' && joint.def?.bolts?.length) {
        joint.pins ??= joint.def.bolts.map((b) => mul(b.at, 0.001));
        const stays = joint.pins.filter((p) => !gone.some((g) => length(sub(g, p)) < 1e-6));
        joint.lost = [...(joint.lost ?? []), ...joint.pins.filter((p) => !stays.includes(p))];
        if (stays.length) { joint.pins = stays; joint.at = mul(stays.reduce(add, [0, 0, 0]), 1 / stays.length); }
      }
    }
    const main = go(joint.a, joint.at);
    if (!main || length(sub(putAt(main, joint.at), joint.at)) < SAME) continue;
    const at = (p) => putAt(go(joint.a, p) ?? main, p), mm = (p) => mul(at(mul(p, 0.001)), 1000), turned = (p, d) => matVec((go(joint.a, p) ?? main).R, d);
    const { def } = joint, was = joint.at;
    joint.at = at(was);
    joint.dir = matVec(main.R, joint.dir);
    joint.pins = joint.pins?.map(at);
    joint.lost = Array.isArray(joint.lost) ? joint.lost.map(at) : joint.lost;
    if (def) joint.def = { ...def, at: def.at && mm(def.at), normal: def.normal && matVec(main.R, def.normal), bolts: def.bolts?.map((b) => (b.at ? { ...b, at: mm(b.at), dir: b.dir && turned(mul(b.at, 0.001), b.dir) } : b)), path: def.path?.map(mm) };
  }
}

// Wheels and rotors point where their bearings point now.
function moveSpins(s, machine, moved, report, forming) {
  for (const cell of s.cells) {
    const { spin } = cell;
    if (!spin || spin.link.spin !== spin) continue;
    const { R, t } = moved(cell.item, cell.index), at = putAt({ R, t }, spin.at), axis = normalize(matVec(R, spin.axis)), { link } = spin;
    if (length(sub(at, spin.at)) < SAME && length(sub(axis, spin.axis)) < 0.002) continue;
    // Off against the metal it sits in, not against where it once pointed: a rail that has turned takes its wheel along.
    link.skew = Math.max(link.skew ?? 0, 0) + seatOff(s, cell);
    Object.assign(spin, { at, axis, spot: null });
    Object.assign(link, { at, axis });
    (report.refit ??= new Set()).add(link);
    report.links.push(link);
  }
  for (const link of report.links) forming.tell('axle', link);
}

/**
 * An arm or a wheel carrier on a real joint goes with the metal its pivot sits in. Its body gets the frame that this
 * metal has now, so everything in it is where it was in the world and the pivot is one place for both again.
 */
function carryLinks(s, machine, body, moved, back, damage, report, bodies) {
  const here = { R: body.rot, t: body.pos }, home = inverse(chain(here, back));
  for (const link of machine.links) {
    if (link.virtual || !link.joint || link.parentBody !== body) continue;
    // What holds it has torn off altogether: then it goes along with that (damage.detach).
    const cell = s.carrierOf(link) ?? s.carrierOf(link, false), T = cell && moved(cell.item, cell.index);
    if (T && Math.max(length(sub(putAt(T, link.at), link.at)), 0.3 * length(sub(matVec(T.R, link.axis), link.axis))) > SAME) carry(machine, link, T, chain(chain(here, T), home), damage, report, bodies);
  }
}

// T: how the metal its joint sits in has gone, in the frame of that body. go: the same in the world. It is taken there by
// place: left where it was, the joint would pull it over with a jerk. What hangs on a hinge need not turn with the metal: it
// goes to where its pin is now, and turns as far as the pin leans, no further.
function carry(machine, link, T, go, damage, report, bodies) {
  const { body, parentBody } = link, { vel, ang } = body, low = lowest(body);
  if (link.type !== 'slide') {
    const at = body.toWorld(link.at), was = normalize(matVec(body.rot, link.axis)), axis = normalize(matVec(parentBody.rot, matVec(T.R, link.axis)));
    const over = cross(was, axis), sin = length(over), R = quatToMat(quatFromAxis(sin > 1e-9 ? mul(over, 1 / sin) : was, Math.atan2(sin, dot(was, axis))));
    go = { R, t: sub(parentBody.toWorld(putAt(T, link.at)), matVec(R, at)) };
  }
  const { R, t } = chain(chain(go, { R: body.rot, t: body.pos }), inverse(T));
  body.place(t, quatFromMat(R), vel, ang);
  for (const item of body.items) {
    const form = formOf(item, false);
    if (!form) { item.com = putAt(T, item.com); continue; }
    const before = form.T;
    form.T = before.map((x) => chain(T, x));
    reshape(damage, item, null, before);
    report.items.push(item);
  }
  const turn = (l, spin) => { const at = putAt(T, l.at), axis = normalize(matVec(T.R, l.axis)); Object.assign(l, { at, axis }); if (spin) Object.assign(spin, { at, axis, spot: null }); report.links.push(l); };
  for (const spin of body.spins) { turn(spin.link, spin); (report.refit ??= new Set()).add(spin.link); }
  const swung = onFloor(link, T, Math.min(low, 0));
  for (const l of machine.links) if (!l.virtual && l.joint && l.parentBody === body) carry(machine, l, T, swung ? chain(swung, go) : go, damage, report, bodies);
  turn(link, null);
  if (link.rotor) { Object.assign(link.rotor, { at: link.at, axis: link.axis }); (report.refit ??= new Set()).add(link); }
  machine.box.world.removeImpulseJoint(link.joint, true);
  link.joint = link.led = null;
  machine.joinLink(link, link.parentBody);
  bodies.add(body);
}

/**
 * It springs back, and the pins that went along with the metal (form.js, tow) go back to where they are at rest. So the body is set
 * down on its own pin and what hangs on it on its own, by place like in carry(): the engine puts a joint that is apart together within
 * one step, however far that is (the arm of a loader pressed 51 mm sideways, nothing bent: 73 kJ out of nothing, and the round was void).
 */
function backOnPins(s) {
  const { machine, body } = s, joints = machine.links.filter((l) => !l.virtual && l.joint), own = joints.find((l) => l.body === body), kids = joints.filter((l) => l.parentBody === body && l.body !== body);
  if (!own?.led && !kids.some((l) => l.towed)) return;
  const low = Math.min(0, lowestOf(machine));
  // from the pin of what hangs there to where the other one holds it. Along a slide it may be anywhere
  const way = (l, holds, hangs) => { const d = sub(holds, hangs); if (l.type !== 'slide') return d; const a = normalize(l.parentBody.dirToWorld(l.axis)); return addScaled(d, a, -dot(d, a)); };
  const shift = (b, by) => { b.place(add(b.pos, by), b.quat, b.vel, b.ang); for (const l of joints) if (l.parentBody === b && l.body !== b) shift(l.body, by); };
  if (own) body.place(add(body.pos, way(own, own.parentBody.toWorld(own.towed ?? own.at), body.toWorld(own.at))), body.quat, body.vel, body.ang);
  for (const l of kids) shift(l.body, way(l, body.toWorld(l.at), l.body.toWorld(l.led ?? l.at)));
  offFloor(machine, low);
}

// How far (rad) a shaft has turned against what carries it, or its two carriers against each other.
function seatOff(s, cell) {
  let most = 0;
  const seats = [];
  s.ties.forEach((t) => { if (t.kind !== JOINT && t.i === cell.index && t.spin) seats.push(t); });
  const axis = (c, a) => matVec(s.transformOf(c).R, a);
  for (const t of seats) for (const o of seats) if (t.j < o.j) most = Math.max(most, Math.acos(Math.min(1, Math.abs(dot(axis(t.j, t.n), axis(o.j, o.n))))));
  return most;
}

/** Wires and hoses lie on what they were tied to. */
function moveWires(power, s, moved) {
  const { body } = s, out = [];
  (power?.wires ?? []).forEach((w, i) => {
    const path = w.wire?.path;
    if (!path?.length || (w.wire.links?.length && !w.wire.links.includes(body.link?.index ?? 0))) return;
    let any = false;
    const next = path.map((p) => {
      const q = mul(p, 0.001);
      let best = null, least = 0.06;
      for (const c of s.cells) {
        const { box } = c, d = c.spin ? 1 : Math.hypot(Math.max(box[0] - q[0], 0, q[0] - box[3]), Math.max(box[1] - q[1], 0, q[1] - box[4]), Math.max(box[2] - q[2], 0, q[2] - box[5]));
        if (d < least) { least = d; best = c; }
      }
      if (!best) return p;
      const to = putAt(moved(best.item, best.index), q);
      if (length(sub(to, q)) < 0.002) return p;
      any = true;
      return mul(to, 1000);
    });
    // The compiled wire is shared with other fights.
    if (any) { w.wire = { ...w.wire, path: next }; w.box = null; out.push({ i: w.index ?? i, path: next }); }
  });
  return out;
}

function letGo(s, damage, torn, body) {
  const { machine } = s, before = machine.bodies.length, broken = [], all = new Map();
  s.ties.forEach((t, e) => { if (t.kind === JOINT) all.set(t.joint, (all.get(t.joint) ?? false) || !!s.live[e]); });
  const cause = { by: null, J: s.spent }, out = new Set(s.ties.filter((t, e) => t.fold > 0 && t.kind === JOINT && Math.abs(s.K[e * W + AT.moved]) > 0.9 * t.fold).map((t) => t.joint));
  for (const [joint, holds] of all) {
    if (holds || joint.broken) continue;
    damage.breakJoint(joint);
    const slid = out.has(joint), most = slid ? joint.tensileN : joint.shearN, o = { joint, load: most, holds: most, slid, cause };
    broken.push(o);
    damage.noteJoint(machine, joint.a, o);
  }
  for (const [item, list] of torn) {
    if (item.shredded || !item.solid || item.body.gone) continue;
    const { o, i } = item.form.cells.seams[list[0]];
    damage.freshMeshes.set(item, damage.freshMeshes.get(item) ?? 0);
    damage.fallApart(machine, item, item.body.toWorld(putAt(item.form.T[i], mul(o, 0.001))), 'broke');
  }
  if (!body.gone && (broken.length || torn.size || s.gone.length)) damage.regroup(machine, body, { why: null, broken, cause });
  return machine.bodies.length > before || broken.length > 0;
}

/**
 * Pieces that parted flew at their own speeds already. Each body gets the momentum of the cells that are in it, and what
 * the cells of one body still did against each other is over.
 */
function giveSpeeds(machine, speeds, s, body, apart) {
  const by = new Map();
  s.cells.forEach((cell, c) => {
    const owner = apart ? ownerOf(machine, cell, speeds[c].x) : body;
    if (!owner || owner.gone) return;
    if (!by.has(owner)) by.set(owner, []);
    by.get(owner).push(speeds[c]);
  });
  for (const [b, list] of by) {
    const M = list.reduce((m, q) => m + q.m, 0), V = mul(list.reduce((v, q) => addScaled(v, q.v, q.m), [0, 0, 0]), 1 / M), C = mul(list.reduce((v, q) => addScaled(v, q.x, q.m), [0, 0, 0]), 1 / M);
    let L = [0, 0, 0], I = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const q of list) {
      const r = sub(q.x, C), own = pointInertia(q.m, r);
      L = add(L, add(cross(r, mul(sub(q.v, V), q.m)), mul(q.w, q.i)));
      I = I.map((x, k) => x + own[k] + (k % 4 ? 0 : q.i));
    }
    b.ang = matVec(matInverse(I), L);
    b.vel = add(V, cross(b.ang, sub(b.com, C)));
    b.dirty = true;
    // The stiff body turns a bit easier or harder than the cells did, in one direction or the other. It never gets more for that.
    const had = list.reduce((e, q) => e + q.m * dot(q.v, q.v) + q.i * dot(q.w, q.w), 0) / 2, has = b.energy();
    if (has <= had) { s.rang += had - has; continue; }
    const goes = 0.5 * b.mass * dot(b.vel, b.vel), k = has > goes ? Math.sqrt(Math.max(0, had - goes) / (has - goes)) : 1;
    b.ang = mul(b.ang, Math.min(1, k));
  }
}

// The piece of its item that a cell went with: the one whose box is nearest to where the cell is.
function ownerOf(machine, cell, x) {
  let best = cell.item.body, least = Infinity;
  for (const i of machine.items) {
    if ((i !== cell.item && i.parent !== cell.item) || !i.solid || i.solid.isEmpty() || i.body.gone) continue;
    const { min, max } = i.solid.boundingBox(), p = i.body.toLocal(x);
    const d = Math.hypot(...[0, 1, 2].map((k) => Math.max(min[k] / 1000 - p[k], p[k] - max[k] / 1000, 0)));
    if (d < least) { least = d; best = i.body; }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------------- for the tape

const base64 = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
const mm = (p) => p.map((x) => Math.round(x * 100) / 100), unit = (p) => p.map((x) => Math.round(x * 1e4) / 1e4);

export function writeForm(forming, machine, items, { spent = 0, rang = 0, ms = 0, links = [], wires = [], dentsOnly = false } = {}) {
  const out = { e: 'form', side: machine.side, ms, spent: Math.round(spent), rang: Math.round(rang), items: [], dents: [], torn: [], links: [] };
  const all = new Set(items);
  for (const item of items) for (const x of machine.items) if (x.parent === item && x.form && x.solid && !x.shredded) all.add(x);
  for (const item of all) {
    const { form } = item;
    if (!form || item.shredded || !item.solid) continue;
    if (dentsOnly) reshape(forming.damage, item, null, form.T);
    const i = item.index, body = item.body.name;
    if (!dentsOnly) out.items.push({ i, body, cells: base64(Float32Array.from(transformsOf(form))) });
    for (const d of form.dents) { if (!d.told) out.dents.push({ i, body, at: mm(d.at), n: unit(d.n), a: mm([d.a])[0], R: mm([d.R])[0], deep: mm([d.deep])[0] }); d.told = true; }
    form.seams.forEach((s, seam) => { if (!s.live && !form.told.has(seam)) { form.told.add(seam); out.torn.push({ i, body, seam }); } });
  }
  if (wires.length) out.wires = wires.map(({ i, path }) => ({ i, path: path.map(mm) }));
  for (const l of links) out.links.push({ i: l.index, at: mm(mul(l.at, 1000)), axis: unit(l.axis) });
  if (out.items.length || out.dents.length || out.torn.length || out.links.length || out.wires) forming.damage.emit(out);
}

function writeSoft(forming, s, film) {
  if (!film?.frames.length || s.spent < 0.3 * s.body.mass || !s.machine.robot.items) return;
  const { machine } = s, cells = [];
  for (const def of machine.robot.items) {
    const item = machine.byIndex.get(def.index), known = machine.robot.cells?.get(def.id) ?? (item && formOf(item, false)?.cells);
    if (!known) continue;
    const mine = s.byItem.get(item), list = mine?.list;
    known.grid.forEach((_, k) => cells.push({ c: (list?.[k] ?? (list?.length === 1 ? list[0] : null))?.index ?? -1, mid: mul(middleOf(known, k), 0.001), T: mine?.T0[k] ?? item?.form?.T[k] ?? STILL() }));
  }
  const n = cells.length, frames = new Int16Array(7 * n * film.frames.length), poses = new Float32Array(7 * film.frames.length);
  film.frames.forEach((f, t) => {
    poses.set([...quatFromMat(f.rot), ...f.pos], 7 * t);
    cells.forEach(({ c, mid, T }, k) => {
      let now = T;
      if (c >= 0) { const R = Array.from(f.own.subarray(9 * c, 9 * c + 9)); now = chain({ R, t: sub(vec3(f.p, c), matVec(R, s.cells[c].com)) }, T); }
      const q = quatFromMat(now.R), d = sub(putAt(now, mid), mid), o = 7 * (n * t + k);
      for (let a = 0; a < 4; a++) frames[o + a] = Math.round(32767 * q[a]);
      for (let a = 0; a < 3; a++) frames[o + 4 + a] = clamp(Math.round(10000 * d[a]), -32767, 32767);
    });
  });
  forming.damage.emit({ e: 'soft', side: machine.side, from: Number(film.from.toFixed(4)), step: 2 * STEP, frames: base64(frames), poses: base64(poses) });
}
