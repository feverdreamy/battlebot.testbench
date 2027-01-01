// Parts made of more than one thing: a steel tooth welded to an aluminium body, a tread glued round a hub, a name
// sprayed on through a mask.
//
// The part stays one solid. What its surface looks like is kept triangle by triangle, the way bought components do it
// (tints, catalog/kit.js): Manifold carries the tag of a triangle through every cut, move and union. What it weighs
// and what it is made of is kept as `joined`: a solid of its own for every piece that was joined on, each with its
// material and with the seams that hold it.
//
//   stamp(solid, { pieces, before, change })   the same solid, its triangles sorted by tag and tidied up
//   sprayed(solid, column, way, pieces, colour)   paint on whatever can be seen through a mask
//   follow(pieces, solid, …)                    the pieces after a step: cut with the whole, moved with it, bent with it
//   piecesIn(solid, row, pieces)                the pieces in the end: weight, and what holds each to the others
//   lasting(solid)                              a solid that is given back when nobody holds it any more

import { wasm, meshOf, measure, wallsOf, Bvh, vector } from './geometry.js';
import { tagFor, tintAt } from './catalog/kit.js';

const { plus, minus, times, dot, cross, unit, length } = vector;

// Solids live in WebAssembly memory, which the garbage collector knows nothing about
const released = new FinalizationRegistry((twin) => {
  try { twin.delete(); } catch { /* somebody deleted it by hand */ }
});

export function lasting(solid) {
  const twin = Object.create(Object.getPrototypeOf(solid), { $$: { value: solid.$$ } });
  released.register(solid, twin);
  return solid;
}

// ---------------------------------------------------------------- tags

/** look null: that of whatever the part itself is made of. piece: number of the joined piece, 0 for the part. */
export const BARE = { look: null, colour: null, piece: 0 };
export const bareOf = (piece) => (piece ? { look: piece.row.look ?? 'aluminium', colour: null, piece: piece.n } : BARE);

/**
 * The same solid with its triangles sorted by tag, so that what belongs together can be merged again.
 * change(tint, face) may answer another tint; face(t) gives { middle, normal } of the triangle.
 * Faces without a tag are fresh: they take that of the piece they lie on, or of the old surface (before) they are part of.
 */
export function stamp(solid, { pieces = [], before = null, change = null, off = 0.004 } = {}) {
  const { Manifold, Mesh } = wasm();
  const mesh = solid.getMesh();
  const { vertProperties: v, triVerts, numProp } = mesh;
  const count = triVerts.length / 3;
  const corner = (k) => { const j = triVerts[k] * numProp; return [v[j], v[j + 1], v[j + 2]]; };
  const face = (t) => {
    const [a, b, c] = [corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)];
    return { middle: times(plus(plus(a, b), c), 1 / 3), normal: unit(cross(minus(b, a), minus(c, a))), corners: [a, b, c] };
  };
  const owner = ownerOf(pieces);
  const old = before && surfaceOf(before);
  const groups = new Map();
  mesh.runOriginalID.forEach((id, r) => {
    const known = tintAt(wasm(), id);
    for (let t = mesh.runIndex[r] / 3; t < mesh.runIndex[r + 1] / 3; t++) {
      let tint = known ?? null;
      const seen = tint && !change ? null : face(t);
      tint ??= old?.(seen) ?? bareOf(owner(seen.middle));
      if (change) tint = change(tint, seen) ?? tint;
      const key = tagFor(wasm(), tint);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
  });
  const order = [...groups.keys()].sort((a, b) => a - b);
  const tris = new Uint32Array(count * 3);
  const runIndex = [0];
  let n = 0;
  for (const key of order) {
    for (const t of groups.get(key)) for (let c = 0; c < 3; c++) tris[n++] = triVerts[t * 3 + c];
    runIndex.push(n);
  }
  const sorted = new Manifold(new Mesh({
    numProp, vertProperties: v, triVerts: tris, mergeFromVert: mesh.mergeFromVert, mergeToVert: mesh.mergeToVert,
    runIndex: Uint32Array.from(runIndex), runOriginalID: Uint32Array.from(order),
  }));
  const out = sorted.simplify(off);
  sorted.delete();
  return out;
}

// Which joined piece a point of the surface belongs to
function ownerOf(pieces) {
  if (!pieces.length) return () => null;
  const list = pieces.map((piece) => ({ piece, box: piece.solid.boundingBox(), tree: null }));
  return (p) => {
    let best = null;
    for (const one of list) {
      if (p.some((x, k) => x < one.box.min[k] - 0.02 || x > one.box.max[k] + 0.02)) continue;
      one.tree ??= new Bvh(meshOf(one.piece.solid));
      const hit = one.tree.closest(p, best?.d ?? 0.02);
      if (hit) best = { d: hit.d, piece: one.piece };
    }
    return best?.piece ?? null;
  };
}

// Tags of the surface as it was: for steps that build the solid anew and lose them
function surfaceOf(solid) {
  const mesh = solid.getMesh();
  const tree = new Bvh(meshOf(solid));
  const tags = mesh.runOriginalID.map((id) => tintAt(wasm(), id));
  const runAt = (t) => { let r = 0; while (mesh.runIndex[r + 1] / 3 <= t) r++; return r; };
  return ({ middle, normal }) => {
    const hit = tree.closest(middle, 0.01);
    if (!hit) return null;
    const [a, b, c] = [0, 1, 2].map((k) => { const j = tree.i[hit.tri * 3 + k] * 3; return [tree.v[j], tree.v[j + 1], tree.v[j + 2]]; });
    return dot(unit(cross(minus(b, a), minus(c, a))), normal) > 0.99 ? tags[runAt(hit.tri)] ?? null : null;
  };
}

// ---------------------------------------------------------------- paint

const inColour = (tint, colour, look) => ({ ...tint, look: tint.look ?? look, colour });

/** A full coat. Whatever is cut or added afterwards is bare again. */
export const coated = (solid, pieces, colour, look) => stamp(solid, { pieces, change: (tint) => inColour(tint, colour, look) });

/** The heat of a furnace takes all paint off. */
export const burnt = (solid, pieces) => stamp(solid, { pieces, change: (tint) => (tint.colour === null ? tint : bareOf(pieces.find((p) => p.n === tint.piece))) });

/**
 * Sprayed along `way` through a mask. column: the mask as a long solid. Only what the spray gets to: faces that look
 * towards it with nothing in between. Null when nothing was in its way.
 */
export function sprayed(solid, column, way, pieces, colour, look) {
  const inside = solid.intersect(column);
  const outside = solid.subtract(column);
  const tree = new Bvh(meshOf(solid));
  let area = 0;
  const wet = ({ middle, normal, corners: [a, b, c] }) => {
    if (dot(normal, way) > -0.08 || tree.closest(middle, 0.01) === null) return false;      // the cut of the mask itself is not a face
    if (tree.ray(plus(middle, times(normal, 0.02)), times(way, -1)) !== null) return false;
    area += length(cross(minus(b, a), minus(c, a))) / 2;
    return true;
  };
  const painted = inside.isEmpty() ? null : stamp(inside, { pieces, before: solid, change: (tint, face) => (wet(face) ? inColour(tint, colour, look) : tint), off: 0.0005 });
  const whole = painted && area > 0.01 ? wasm().Manifold.union([outside, painted]) : null;
  const out = whole && stamp(whole, { pieces });
  for (const s of [inside, outside, painted, whole]) s?.delete();
  return out && { solid: out, area };
}

// ---------------------------------------------------------------- pieces that were joined on

const meets = (a, b, by = 0.01) => a.min.every((x, k) => x <= b.max[k] + by) && a.max.every((x, k) => x >= b.min[k] - by);

/**
 * The joined pieces after a step. Without more to go by, each keeps what it shares with the piece as it is now.
 *   carry(solid)   what a fold, a roll or a press does to a solid that lies in the piece
 *   byTag          code may have moved or copied the piece: the tags on its surface tell where to
 */
export function follow(pieces, was, now, { carry = null, byTag = false } = {}) {
  if (!pieces.length) return pieces;
  const gone = !carry && !byTag && was ? was.subtract(now) : null;
  const box = gone && !gone.isEmpty() ? gone.boundingBox() : null;
  const steps = byTag ? movesOf(now) : null;
  const out = pieces.map((piece) => {
    if (gone && (!box || !meets(box, piece.solid.boundingBox()))) return piece;
    const places = steps?.get(piece.n) ?? [null];
    const moved = carry ? [carry(piece.solid)] : places.map((m) => (m ? piece.solid.transform(m) : piece.solid));
    const whole = moved.length > 1 ? wasm().Manifold.union(moved) : moved[0];
    const solid = lasting(whole.intersect(now));
    return { ...piece, solid };
  });
  gone?.delete();
  return out.filter((p) => !p.solid.isEmpty() && p.solid.volume() > 0.01);
}

// Where the tagged faces of every piece went, since the piece was last stamped: a list of matrices by piece number
function movesOf(solid) {
  const mesh = solid.getMesh();
  const out = new Map();
  mesh.runOriginalID.forEach((id, r) => {
    const tint = tintAt(wasm(), id);
    if (!tint?.piece || mesh.runIndex[r + 1] <= mesh.runIndex[r]) return;
    const m = Array.from(mesh.runTransform?.slice(r * 12, r * 12 + 12) ?? []);
    const full = m.length === 12 ? [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, m[9], m[10], m[11], 1] : null;
    const list = out.get(tint.piece) ?? [];
    if (!list.some((o) => (o === null || full === null ? o === full : o.every((x, k) => Math.abs(x - full[k]) < 1e-4)))) list.push(full);
    out.set(tint.piece, list);
  });
  return out;
}

// ---------------------------------------------------------------- seams

const SHEAR = 0.6;             // shear strength as a share of the tensile strength, as in fastening.js
const EPOXY = 18;              // MPa
const SOLDER = 150;            // MPa, silver solder in a close joint
// What is left of the strength of the metal beside a weld
const WELDS = { steel: 0.8, titanium: 0.85, aluminium: 0.55, magnesium: 0.55, copper: 0.6, brass: 0.5, tungsten: 0.3 };
const STICKS = { rubber: 0.35, foam: 0.5, wood: 0.6, plastic: 0.35, print: 0.6, composite: 1, vinyl: 0.05 };
const METAL = new Set(Object.keys(WELDS));
const wild = /7075|2024/;

/** Share of the weaker metal's strength that a weld between two materials keeps, and why it is so little if it is. */
export function weldKeeps(a, b, { treated = false } = {}) {
  if (!METAL.has(a.family) || !METAL.has(b.family)) return { keeps: a.family === b.family ? 0.6 : 0.1, why: a.family === b.family ? null : `${a.name} and ${b.name} do not melt into each other` };
  if (a.family !== b.family) return { keeps: 0.05, why: `${a.name} and ${b.name} do not weld to each other: the seam is brittle as glass and holds next to nothing. Glue, solder or bolts hold them` };
  if (wild.test(`${a.id ?? ''} ${a.name} ${b.id ?? ''} ${b.name}`)) return { keeps: 0.27, why: '7075 and 2024 crack beside a weld and keep about a quarter of their strength there. 6061 or 5052 weld well' };
  if (treated) return { keeps: 0.95, why: null };
  if (a.family === 'steel' && Math.max(a.hrc ?? 0, b.hrc ?? 0) >= 45) {
    return { keeps: 0.5, why: `hard steel goes soft beside a weld and keeps about half its strength there${a.heat && b.heat ? '. Weld first and harden afterwards' : ''}` };
  }
  return { keeps: WELDS[a.family], why: null };
}

/**
 * Finds every place where two pieces of a part meet and works out what it holds.
 * main: { solid, row }; pieces: [{ n, id, material, row, solid, seam }]. Gives each piece its seams:
 *   { to: number of the other piece or 0 for the part, how, area (mm2), length (mm), at, dir, shearN, tensileN, weakest }
 */
export function seamsOf(main, pieces) {
  const all = [{ n: 0, id: 'the part', ...main }, ...pieces];
  return pieces.map((piece, k) => {
    const seams = [];
    for (const other of all.slice(0, k + 1)) {
      const touch = contactOf(piece.solid, other.solid);
      if (touch) seams.push({ to: other.n, how: piece.seam.how, ...touch, ...holds(piece, other, touch) });
    }
    return { ...piece, seams };
  });
}

function holds(piece, other, { area, length: around }) {
  const { seam } = piece;
  const [a, b] = [piece.row, other.row];
  const weak = Math.min(a.uts ?? 50, b.uts ?? 50);
  const name = piece.id;
  switch (seam.how) {
    case 'weld': {
      const { keeps } = weldKeeps(a, b, { treated: seam.treated });
      const thin = Math.min(wallOf(piece), wallOf(other));
      const throat = 0.7 * (seam.bead || Math.min(8, Math.max(1.5, thin)));
      const section = Math.min(throat * around, area || Infinity);          // welded right through is as good as it gets
      return { shearN: SHEAR * weak * keeps * section, tensileN: 1.2 * SHEAR * weak * keeps * section, weakest: `the weld of ${name} tears (${Math.round(around)} mm long)` };
    }
    case 'braze': {
      const grip = Math.min(SOLDER, 0.5 * weak);
      return { shearN: SHEAR * grip * area, tensileN: grip * area, weakest: `the solder lets go of ${name}` };
    }
    case 'glue': {
      const grip = Math.min(...[a, b].map((m) => Math.min(/uhmw|hdpe|ptfe|tpu/i.test(`${m.name} ${m.look}`) ? 0.8 : EPOXY * (STICKS[m.family] ?? 1), 0.35 * (m.uts ?? 50))));
      const left = seam.treated ? 0.02 : 1;                                 // glue does not survive a furnace
      return { shearN: left * SHEAR * grip * area, tensileN: left * 0.36 * grip * area, weakest: `the glue lets go of ${name}` };
    }
    case 'snapped': return { shearN: 0, tensileN: 0, weakest: 'the bend has snapped' };
    default: {                                                              // a bend that has cracked: what is left of the section
      const section = Math.min(area, seam.section ?? area);
      const run = Math.max(0.15, 0.7 - 0.5 * (a.brittle ?? 0));             // a crack runs on from its tip, sooner in hard metal
      return { shearN: SHEAR * weak * run * section, tensileN: weak * run * section, weakest: 'the cracked bend breaks through' };
    }
  }
}

const walls = new WeakMap();
function wallOf({ solid }) {
  if (!walls.has(solid)) walls.set(solid, wallsOf(solid, { rays: 80 }).typical || 3);
  return walls.get(solid);
}

/** Where two solids touch: { area, length of the way round, at, dir from the first into the second }, or null. */
function contactOf(a, b) {
  if (!meets(a.boundingBox(), b.boundingBox(), 0.05)) return null;
  const both = a.add(b);
  const area = Math.max(0, (a.surfaceArea() + b.surfaceArea() - both.surfaceArea()) / 2);
  both.delete();
  if (area < 0.3) return null;
  // The smaller of the two faces lies in the other one whole: its outline is the way round
  const [mine, theirs] = [patchOf(a, b), patchOf(b, a)];
  const best = [mine, theirs && { ...theirs, dir: times(theirs.dir, -1) }].filter(Boolean).sort((p, q) => Math.abs(p.area - area) - Math.abs(q.area - area))[0];
  const guess = 3.8 * Math.sqrt(area);
  if (!best) return { area, length: guess, at: middleOf(a, b), dir: [0, 0, 1] };
  const fits = best.area > 0.7 * area && best.area < 1.4 * area;
  return { area, length: fits ? best.length : Math.max(guess, Math.min(best.length, area / 0.5)), at: best.at, dir: best.dir };
}

const middleOf = (a, b) => {
  const [p, q] = [a.boundingBox(), b.boundingBox()];
  return p.min.map((x, k) => (Math.max(x, q.min[k]) + Math.min(p.max[k], q.max[k])) / 2);
};

function patchOf(solid, other) {
  const mesh = meshOf(solid);
  const tree = new Bvh(meshOf(other));
  const box = other.boundingBox();
  const { v, i } = mesh;
  let area = 0;
  let at = [0, 0, 0];
  let dir = [0, 0, 0];
  const edges = new Map();
  const key = (p) => p.map((x) => Math.round(x * 500)).join(',');
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const j = i[t + k] * 3; return [v[j], v[j + 1], v[j + 2]]; });
    const p = times(plus(plus(a, b), c), 1 / 3);
    if (p.some((x, k) => x < box.min[k] - 0.05 || x > box.max[k] + 0.05) || !tree.closest(p, 0.03)) continue;
    const n = times(cross(minus(b, a), minus(c, a)), 0.5);
    const size = length(n);
    if (size < 1e-6) continue;
    area += size;
    at = plus(at, times(p, size));
    dir = plus(dir, n);
    for (const [p0, p1] of [[a, b], [b, c], [c, a]]) {
      const name = [key(p0), key(p1)].sort().join('|');
      const seen = edges.get(name);
      if (seen) seen.count++; else edges.set(name, { count: 1, long: length(minus(p1, p0)) });
    }
  }
  if (!area) return null;
  const around = [...edges.values()].reduce((s, e) => s + (e.count === 1 ? e.long : 0), 0);
  return { area, length: around, at: times(at, 1 / area), dir: length(dir) > 0.2 * area ? unit(dir) : [0, 0, 1] };
}

/**
 * The pieces of a part as it is in the end: { rest: { solid, measured }, joined }, or null when it is all one.
 * Code can make three teeth out of one: those are three pieces. measured is what geometry.measure() gives.
 */
export function piecesIn(solid, row, pieces) {
  const all = pieces.flatMap(lumpsOf);
  if (!all.length) return null;
  const rest = lasting(solid.subtract(all.length > 1 ? wasm().Manifold.union(all.map((p) => p.solid)) : all[0].solid));
  if (rest.isEmpty()) return null;
  const weighed = (s) => measure(meshOf(s));
  return {
    rest: { solid: rest, measured: weighed(rest) },
    joined: seamsOf({ solid: rest, row }, all.map((p, k) => ({ ...p, n: k + 1, measured: weighed(p.solid) }))),
  };
}

function lumpsOf(piece) {
  const lumps = piece.solid.decompose();
  if (lumps.length < 2) {
    lumps.forEach((l) => l.delete());
    return [piece];
  }
  const sized = lumps.map((l) => ({ l, volume: l.volume() })).sort((a, b) => b.volume - a.volume);
  const crumbs = sized.filter((s) => s.volume < 0.02 * sized[0].volume);
  crumbs.forEach((s) => s.l.delete());
  return sized.slice(0, sized.length - crumbs.length).map(({ l }, k) => ({ ...piece, id: k ? `${piece.id} ${k + 1}` : piece.id, solid: lasting(l) }));
}
