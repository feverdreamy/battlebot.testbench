// Geometry shared by every module. Millimetres in, unless a name or comment says metres.
//
// ONE Manifold instance. Solids from different instances cannot be mixed, so everybody takes it
// from wasm() here (or from core/cad.js, which exports the same one).
//
// Setting up
//   initGeometry()                   loads Manifold and Rapier. Safe to call many times
//   wasm()                           the Manifold module: { Manifold, CrossSection, … }
//   rapier()                         the Rapier module
//
// Meshes: { v: Float32Array [x, y, z, …], i: Uint32Array [a, b, c, …] }
//   meshOf(solid)                    mesh of a Manifold
//   solidOfMesh(mesh)                Manifold from a closed mesh. The caller deletes it
//   packMesh(mesh) / unpackMesh(m)   to and from the base64 MESH that the client reads. Keeps `fresh`
//   boundsOf(mesh)                   { min, max, size }
//   joinMeshes([mesh, …])            one mesh of several
//   place(solid, { at, rot, mirror })   a new Manifold, placed as an item is: turned, moved, and only
//                                    then mirrored (mirror 'y' reflects the finished item)
//   placePoint(p, { at, rot, mirror }), placeVector(v, { rot, mirror })   the same for points and directions
//   rotation([rx, ry, rz])           3x3 matrix (rows), degrees, X then Y then Z about fixed axes
//
// Mass
//   measure(mesh)                    { volume mm3, area mm2, com mm, moment 3x3 mm5 } exact for the
//                                    mesh. moment is the inertia about com at density 1
//   massOf(mesh, density g/cm3, { infill, wall })   { mass kg, com mm, inertia 3x3 kg·m2 about com, volume cm3 }
//                                    infill (10…100 %) with solid walls of `wall` mm (1.2)
//   solidShare(m, infill, wall)      how much of a printed part is plastic, 0…1. m is from measure()
//   combine([{ mass, com, inertia }])   the same for the lot (com in mm)
//   aboutAxis(body, at, axis)        kg·m2 of a { mass, com mm, inertia } about a line (at in mm)
//   turnInertia(inertia, R)          inertia of the same body turned by R
//
// Shape
//   convexPieces(solid, { most, points })   [Float32Array xyz… in METRES]: the convex pieces everything touches
//                                    it by (convex.js). Slots, forks and frames stay open
//   planOf(solid, most)              outline seen from above, [[x, y], …], fewer than `most` (40) points
//   wallsOf(solid)                   { min, p5, typical, at }: wall thickness by rays through the material
//   sweepOf(items, { at mm, axis })  what a spinning link looks like to whatever stands in its way:
//                                    { slabs, hulls, radius } in METRES, exactly as robot.links[].sweep.
//                                    items: [{ mesh, material, item }]. Slabs also have `angles` (rad of
//                                    each tooth tip, right-handed about the axis from the frame that
//                                    axisFrame(axis) gives) and `floor` (m, radius between the teeth)
//   axisFrame(axis)                  { a, p, q }: unit vectors, angle 0 is along p, positive towards q
//   featureEdges(mesh, degrees)      sharp edges: [{ a, b, n1, n2, convex, angle }]
//   class Bvh(mesh)                  .closest(p) → { d, point, tri }, .ray(o, d, max) → distance or null
//
// Lines, wires, belts
//   smoothPath(points, radius, { step })   rounds the corners of a route with a real bend radius
//   pathLength(path)
//   tubeMesh(path, r, { sides })     a round wire along a path
//   loopPath(wheels, axis)           outline of a belt or chain: wheels [{ at, r, outside }], closed path
//   bandMesh(path, axis, width, thickness, { pitch })   the belt itself, with teeth when given a pitch
//
// Outlines
//   segments(r)                      how many sides a circle of radius r gets here
//   gearOutline(teeth, module, { pressure, backlash, inside })   involute teeth, [[x, y], …]
//   letterOutlines(text, height, { weight, spacing, align })     contours in National Park, height = capitals
//   fontOf(weight)                   the opentype.js font itself, 200…800
//   flatten(commands, off)           contours of an opentype path, curves turned into lines
//
// Small tools
//   vector                           { dot, cross, minus, plus, times, length, unit } for [x, y, z]
//   framesAlong(path)                directions square to a path at every point, without twist
//   wasmBytes()                      memory Manifold holds, for leak tests

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ManifoldModule from 'manifold-3d';
import RAPIER from '@dimforge/rapier3d-simd-compat';
import opentype from 'opentype.js';

export { convexPieces, slabPieces } from './convex.js';

let kernel = null;
let loading = null;
let memory = null;

export function initGeometry() {
  loading ??= load();
  return loading;
}

async function load() {
  // The memory is caught on the way in, so that tests can watch it for leaks.
  const instantiateWasm = (imports, done) => {
    const file = createRequire(import.meta.url).resolve('manifold-3d/manifold.wasm');
    WebAssembly.instantiate(readFileSync(file), imports).then(({ instance, module }) => {
      memory = Object.values(instance.exports).find((e) => e instanceof WebAssembly.Memory)
        ?? Object.values(imports).flatMap((group) => Object.values(group))
          .find((e) => e instanceof WebAssembly.Memory) ?? null;
      done(instance, module);
    });
    return {};
  };
  const [w] = await Promise.all([ManifoldModule({ instantiateWasm }), RAPIER.init()]);
  w.setup();
  kernel = w;
}

export function wasm() {
  if (!kernel) throw new Error('geometry is not loaded yet: await initGeometry() (or initCad(), initCore()) first');
  return kernel;
}

export function rapier() {
  wasm();
  return RAPIER;
}

// Bytes of WebAssembly memory Manifold holds. For leak tests.
export const wasmBytes = () => memory?.buffer.byteLength ?? 0;

// ------------------------------------------------------------------------------- small vectors

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const lengthOf = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
  const l = lengthOf(a);
  return l > 1e-12 ? times(a, 1 / l) : [0, 0, 1];
};
export const vector = { dot, cross, minus, plus, times, length: lengthOf, unit };

const RAD = Math.PI / 180;

export function rotation([rx = 0, ry = 0, rz = 0] = []) {
  const turn = (deg) => {
    // exact at the quarter turns
    const q = ((deg % 360) + 360) % 360;
    if (q % 90 === 0) return [[1, 0, -1, 0][q / 90], [0, 1, 0, -1][q / 90]];
    return [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  };
  const [cx, sx] = turn(rx);
  const [cy, sy] = turn(ry);
  const [cz, sz] = turn(rz);
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
}

const apply = (R, v) => [dot(R[0], v), dot(R[1], v), dot(R[2], v)];

export function placeVector(v, { rot, mirror } = {}) {
  const out = rot ? apply(rotation(rot), v) : [...v];
  if (mirror) out['xyz'.indexOf(mirror)] *= -1;
  return out;
}

export function placePoint(p, { at = [0, 0, 0], rot, mirror } = {}) {
  const out = plus(rot ? apply(rotation(rot), p) : p, at);
  if (mirror) out['xyz'.indexOf(mirror)] *= -1;
  return out;
}

export function place(solid, { at = [0, 0, 0], rot, mirror } = {}) {
  const turned = rot && rot.some((a) => a) ? solid.rotate(rot) : null;
  const moved = (turned ?? solid).translate(at);
  turned?.delete();
  if (!mirror) return moved;
  const flipped = moved.mirror([+(mirror === 'x'), +(mirror === 'y'), +(mirror === 'z')]);
  moved.delete();
  return flipped;
}

// -------------------------------------------------------------------------------------- meshes

// sheet: solid.getMesh(), for somebody who has it already
export function meshOf(solid, sheet = null) {
  const m = sheet ?? solid.getMesh();
  if (m.numProp === 3) return { v: m.vertProperties, i: m.triVerts };          // its own copies, not a view into the kernel's memory
  const count = m.vertProperties.length / m.numProp;
  const v = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) {
    for (let j = 0; j < 3; j++) v[k * 3 + j] = m.vertProperties[k * m.numProp + j];
  }
  return { v, i: m.triVerts };
}

export function solidOfMesh(mesh) {
  const { Mesh, Manifold } = wasm();
  const m = new Mesh({ numProp: 3, vertProperties: new Float32Array(mesh.v), triVerts: new Uint32Array(mesh.i) });
  return new Manifold(m.merge());
}

export function boundsOf(mesh) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const { v } = mesh;
  for (let k = 0; k < v.length; k += 3) {
    for (let j = 0; j < 3; j++) {
      if (v[k + j] < min[j]) min[j] = v[k + j];
      if (v[k + j] > max[j]) max[j] = v[k + j];
    }
  }
  if (!v.length) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  return { min, max, size: minus(max, min) };
}

export function joinMeshes(meshes) {
  const v = new Float32Array(meshes.reduce((n, m) => n + m.v.length, 0));
  const i = new Uint32Array(meshes.reduce((n, m) => n + m.i.length, 0));
  let atV = 0;
  let atI = 0;
  for (const m of meshes) {
    v.set(m.v, atV);
    for (let k = 0; k < m.i.length; k++) i[atI + k] = m.i[k] + atV / 3;
    atV += m.v.length;
    atI += m.i.length;
  }
  return { v, i };
}

const to64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

function from64(text, Type) {
  const bytes = Buffer.from(text, 'base64');
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return new Type(copy.buffer);
}

export function packMesh(mesh) {
  const v = mesh.v instanceof Float32Array ? mesh.v : new Float32Array(mesh.v);
  const i = mesh.i instanceof Uint32Array ? mesh.i : new Uint32Array(mesh.i);
  const out = { v: to64(v), i: to64(i) };
  if (mesh.fresh) out.fresh = to64(mesh.fresh);
  return out;
}

export function unpackMesh(packed) {
  if (typeof packed.v !== 'string') return packed;
  const out = { v: from64(packed.v, Float32Array), i: from64(packed.i, Uint32Array) };
  if (packed.fresh) out.fresh = from64(packed.fresh, Uint8Array);
  return out;
}

// ---------------------------------------------------------------------------------------- mass

// Every triangle and a reference point make a tetrahedron; the integrals over those add up to
// the exact ones over the solid. The reference sits in the middle to keep the sums small.
export function measure(mesh) {
  const { v, i } = mesh;
  const box = boundsOf(mesh);
  const o = times(plus(box.min, box.max), 0.5);
  let vol = 0;
  let area = 0;
  let mx = 0, my = 0, mz = 0;
  let xx = 0, yy = 0, zz = 0, xy = 0, yz = 0, zx = 0;
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
    const ax = v[a] - o[0], ay = v[a + 1] - o[1], az = v[a + 2] - o[2];
    const bx = v[b] - o[0], by = v[b + 1] - o[1], bz = v[b + 2] - o[2];
    const cx = v[c] - o[0], cy = v[c + 1] - o[1], cz = v[c + 2] - o[2];
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    area += Math.hypot(nx, ny, nz);
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    vol += det;
    const sx = ax + bx + cx, sy = ay + by + cy, sz = az + bz + cz;
    mx += det * sx;
    my += det * sy;
    mz += det * sz;
    xx += det * (sx * sx + ax * ax + bx * bx + cx * cx);
    yy += det * (sy * sy + ay * ay + by * by + cy * cy);
    zz += det * (sz * sz + az * az + bz * bz + cz * cz);
    xy += det * (sx * sy + ax * ay + bx * by + cx * cy);
    yz += det * (sy * sz + ay * az + by * bz + cy * cz);
    zx += det * (sz * sx + az * ax + bz * bx + cz * cx);
  }
  const volume = vol / 6;
  if (Math.abs(volume) < 1e-12) {
    return { volume: 0, area: area / 2, com: o, moment: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], size: box.size };
  }
  const c = [mx / 24 / volume, my / 24 / volume, mz / 24 / volume];
  const k = 1 / 120;
  const ixx = xx * k - volume * c[0] * c[0];
  const iyy = yy * k - volume * c[1] * c[1];
  const izz = zz * k - volume * c[2] * c[2];
  const ixy = xy * k - volume * c[0] * c[1];
  const iyz = yz * k - volume * c[1] * c[2];
  const izx = zx * k - volume * c[2] * c[0];
  return {
    volume, area: area / 2, com: plus(c, o), size: box.size,
    moment: [[iyy + izz, -ixy, -izx], [-ixy, ixx + izz, -iyz], [-izx, -iyz, ixx + iyy]],
  };
}

// Printed parts have solid walls and a lattice inside. How much of the volume lies within
// `wall` of the surface depends on the shape: all round for a cube, two sides for a sheet.
export function solidShare(m, infill = 100, wall = 1.2) {
  const fill = Math.min(100, Math.max(0, infill ?? 100)) / 100;
  if (fill >= 1 || !m.volume) return 1;
  const [c, b, a] = [...m.size].sort((x, y) => x - y);
  const ways = 1 + c / Math.max(b, 1e-6) + c / Math.max(a, 1e-6);
  const skin = (m.area * wall) / m.volume;
  const core = Math.max(0, 1 - skin / ways) ** ways;
  return 1 - core * (1 - fill);
}

export function massOf(mesh, density, { infill = 100, wall = 1.2 } = {}) {
  const m = mesh.moment ? mesh : measure(mesh);
  const share = solidShare(m, infill, wall);
  const perMm3 = density * 1e-6 * share;      // kg
  return {
    mass: m.volume * perMm3, com: m.com, volume: m.volume / 1000,
    inertia: m.moment.map((row) => row.map((n) => n * perMm3 * 1e-6)),
  };
}

export function combine(bodies) {
  const mass = bodies.reduce((n, b) => n + b.mass, 0);
  const inertia = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  if (!mass) return { mass: 0, com: [0, 0, 0], inertia };
  const com = [0, 1, 2].map((j) => bodies.reduce((n, b) => n + b.mass * b.com[j], 0) / mass);
  for (const b of bodies) {
    const d = times(minus(b.com, com), 1e-3);
    const dd = dot(d, d);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        inertia[r][c] += (b.inertia?.[r]?.[c] ?? 0) + b.mass * ((r === c ? dd : 0) - d[r] * d[c]);
      }
    }
  }
  return { mass, com, inertia };
}

export function aboutAxis({ mass, com, inertia }, at, axis) {
  const a = unit(axis);
  const own = dot(a, apply(inertia, a));
  const d = times(minus(com, at), 1e-3);
  const along = dot(d, a);
  return own + mass * Math.max(0, dot(d, d) - along * along);
}

export function turnInertia(inertia, R) {
  const half = R.map((row) => [0, 1, 2].map((c) => dot(row, [inertia[0][c], inertia[1][c], inertia[2][c]])));
  return half.map((row) => R.map((other) => dot(row, other)));
}

// ------------------------------------------------------------------------------ seen from above

export function planOf(solid, most = 40) {
  const shadow = solid.project();
  const contours = shadow.toPolygons();
  shadow.delete();
  const areaOf = (c) => Math.abs(c.reduce((n, [x, y], k) => {
    const [u, w] = c[(k + 1) % c.length];
    return n + x * w - u * y;
  }, 0)) / 2;
  const outer = contours.sort((a, b) => areaOf(b) - areaOf(a))[0];
  if (!outer) return [];
  let tolerance = Math.sqrt(areaOf(outer)) / 400;
  let out = outer;
  while (out.length >= most) {
    out = simplifyRing(outer, tolerance);
    tolerance *= 1.5;
  }
  return out.map(([x, y]) => [round(x, 1), round(y, 1)]);
}

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;

function simplifyRing(ring, tolerance) {
  // Douglas-Peucker, split at the two points furthest apart
  let far = 0;
  let best = 0;
  ring.forEach((p, k) => {
    const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]);
    if (d > best) { best = d; far = k; }
  });
  const run = (list) => {
    if (list.length < 3) return list;
    const [a, b] = [list[0], list[list.length - 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let worst = 0;
    let at = 0;
    for (let k = 1; k < list.length - 1; k++) {
      const p = list[k];
      const d = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
      if (d > worst) { worst = d; at = k; }
    }
    if (worst <= tolerance) return [a, b];
    return [...run(list.slice(0, at + 1)).slice(0, -1), ...run(list.slice(at))];
  };
  const one = run(ring.slice(0, far + 1));
  const two = run([...ring.slice(far), ring[0]]);
  return [...one.slice(0, -1), ...two.slice(0, -1)];
}

// ------------------------------------------------------------------------------ wall thickness

export function wallsOf(solid, { rays = 240 } = {}) {
  const mesh = meshOf(solid);
  const { v, i } = mesh;
  const tris = [];
  let total = 0;
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [v[i[t + k] * 3], v[i[t + k] * 3 + 1], v[i[t + k] * 3 + 2]]);
    const n = cross(minus(b, a), minus(c, a));
    const area = lengthOf(n) / 2;
    if (area < 1e-9) continue;
    total += area;
    tris.push({ a, b, c, n: unit(n), upTo: total });
  }
  if (!tris.length) return { min: 0, p5: 0, typical: 0, at: null };
  const reach = lengthOf(boundsOf(mesh).size) + 1;
  const found = [];
  let t = 0;
  for (let k = 0; k < rays; k++) {
    const want = ((k + 0.5) / rays) * total;
    while (tris[t].upTo < want && t < tris.length - 1) t++;
    const { a, b, c, n } = tris[t];
    // low-discrepancy points, folded into the triangle
    let u = (k * 0.7548776662) % 1;
    let w = (k * 0.5698402909) % 1;
    if (u + w > 1) { u = 1 - u; w = 1 - w; }
    const p = [0, 1, 2].map((j) => a[j] + u * (b[j] - a[j]) + w * (c[j] - a[j]));
    const start = minus(p, times(n, 1e-3));
    const hit = solid.rayCast(start, minus(p, times(n, reach))).find((h) => h.crossing < 0);
    if (!hit) continue;
    // A wall has two faces that look away from each other. A sharp edge is not a thin wall.
    if (dot(hit.normal, n) > -0.85) continue;
    found.push({ d: lengthOf(minus(hit.position, p)), at: p });
  }
  if (!found.length) return { min: 0, p5: 0, typical: 0, at: null };
  found.sort((x, y) => x.d - y.d);
  const pick = (share) => found[Math.min(found.length - 1, Math.floor(share * found.length))];
  return { min: found[0].d, p5: pick(0.05).d, typical: pick(0.5).d, at: found[0].at };
}

// --------------------------------------------------------------------------- what a spin sweeps

export function axisFrame(axis) {
  const a = unit(axis);
  const from = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  const p = unit(minus(from, times(a, dot(from, a))));
  return { a, p, q: cross(a, p) };
}

const BINS = 720;
const SLABS = 14;

export function sweepOf(items, { at = [0, 0, 0], axis = [0, 1, 0] } = {}) {
  const frame = axisFrame(axis);
  const bodies = items.filter((it) => it.mesh?.i.length).map((it) => ({ ...it, ...inFrame(it.mesh, at, frame) }));
  if (!bodies.length) return { slabs: [], hulls: [], radius: 0 };
  const layers = layersOf(bodies);
  let slabs = layers.map(([from, to]) => slabAt(bodies, from, to)).filter(Boolean);
  for (let slack = 0.02; slack < 1; slack *= 1.6) {
    slabs = mergeSlabs(slabs, slack);
    if (slabs.length <= SLABS) break;
  }
  // An axle with a lot on it: hub, wheel, coupling and collars never become alike, whatever the slack
  while (slabs.length > SLABS) joinClosest(slabs);
  const radius = Math.max(0, ...bodies.map((b) => b.radius));
  return {
    slabs: slabs.map((s) => ({
      from: s.from / 1000, to: s.to / 1000, r: s.r / 1000, teeth: s.teeth, toothH: s.toothH / 1000,
      toothW: s.toothW / 1000, floor: s.floor / 1000, angles: s.angles, material: s.material, item: s.item,
    })),
    hulls: ringHulls(slabs, at, frame),
    radius: radius / 1000,
  };
}

// Corners as (along the axis, p, q) and the furthest one from the axis
function inFrame(mesh, at, { a, p, q }) {
  const { v } = mesh;
  const n = v.length / 3;
  const u = new Float64Array(n);
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  let radius = 0;
  let from = Infinity;
  let to = -Infinity;
  for (let k = 0; k < n; k++) {
    const d = [v[k * 3] - at[0], v[k * 3 + 1] - at[1], v[k * 3 + 2] - at[2]];
    u[k] = dot(d, a);
    x[k] = dot(d, p);
    y[k] = dot(d, q);
    radius = Math.max(radius, Math.hypot(x[k], y[k]));
    from = Math.min(from, u[k]);
    to = Math.max(to, u[k]);
  }
  return { u, x, y, radius, from, to, i: mesh.i, ...heightsOf(mesh.i, u) };
}

// How far down and up every triangle reaches: most of them miss most of the cuts
function heightsOf(i, u) {
  const low = new Float64Array(i.length / 3), high = new Float64Array(i.length / 3);
  for (let t = 0; t < low.length; t++) {
    const a = u[i[3 * t]], b = u[i[3 * t + 1]], c = u[i[3 * t + 2]];
    low[t] = Math.min(a, b, c);
    high[t] = Math.max(a, b, c);
  }
  return { low, high };
}

// Things cut from plate have faces at a few heights only: slice between those. Otherwise evenly.
function layersOf(bodies) {
  const from = Math.min(...bodies.map((b) => b.from));
  const to = Math.max(...bodies.map((b) => b.to));
  const heights = [];
  for (const b of bodies) {
    for (const u of b.u) heights.push(u);
  }
  heights.sort((p, q) => p - q);
  const steps = [from];
  for (const h of heights) if (h - steps[steps.length - 1] > 0.2) steps.push(h);
  if (to - steps[steps.length - 1] > 0.05) steps.push(to);
  let cuts = steps;
  if (steps.length > 60) {
    const n = Math.min(60, Math.max(12, Math.ceil((to - from) / 1.5)));
    cuts = Array.from({ length: n + 1 }, (_, k) => from + ((to - from) * k) / n);
  }
  const widest = Math.max(2, (to - from) / 40);
  const out = [];
  for (let k = 1; k < cuts.length; k++) {
    const parts = Math.max(1, Math.ceil((cuts[k] - cuts[k - 1]) / widest / 4));
    const step = (cuts[k] - cuts[k - 1]) / parts;
    for (let m = 0; m < parts; m++) out.push([cuts[k - 1] + m * step, cuts[k - 1] + (m + 1) * step]);
  }
  return out;
}

// The outline r(angle) where the slab's middle plane cuts the bodies
function slabAt(bodies, from, to) {
  const cut = (from + to) / 2;
  const reach = new Float64Array(BINS);
  const owner = new Int16Array(BINS).fill(-1);
  bodies.forEach((body, index) => {
    if (cut < body.from || cut > body.to) return;
    const { u, x, y, i, low, high } = body;
    for (let t = 0; t < low.length; t++) {
      if (low[t] > cut || !(high[t] > cut)) continue;
      const [a, b, c] = [i[3 * t], i[3 * t + 1], i[3 * t + 2]];
      const [sa, sb, sc] = [u[a] > cut, u[b] > cut, u[c] > cut];
      const ends = [];
      const meet = (m, n) => {
        const f = (cut - u[m]) / (u[n] - u[m]);
        ends.push([x[m] + f * (x[n] - x[m]), y[m] + f * (y[n] - y[m])]);
      };
      if (sa !== sb) meet(a, b);
      if (sb !== sc) meet(b, c);
      if (sc !== sa) meet(c, a);
      markSegment(ends[0], ends[1], reach, owner, index);
    }
  });
  const teeth = readTeeth(reach);
  if (!teeth) return null;
  const winner = bodies[owner[teeth.topBin]];
  return { from, to, ...teeth, material: winner?.material ?? null, item: winner?.item ?? null };
}

function markSegment([x1, y1], [x2, y2], reach, owner, index) {
  const step = (2 * Math.PI) / BINS;
  const mark = (bin, r) => {
    const k = ((bin % BINS) + BINS) % BINS;
    if (r > reach[k]) { reach[k] = r; owner[k] = index; }
  };
  const a1 = Math.atan2(y1, x1);
  const a2 = Math.atan2(y2, x2);
  mark(Math.round(a1 / step), Math.hypot(x1, y1));
  mark(Math.round(a2 / step), Math.hypot(x2, y2));
  let turn = a2 - a1;
  if (turn > Math.PI) turn -= 2 * Math.PI;
  if (turn < -Math.PI) turn += 2 * Math.PI;
  const away = x1 * y2 - x2 * y1;             // twice the area with the centre: 0 means radial
  if (Math.abs(away) < 1e-9) return;
  const [lo, hi] = turn > 0 ? [a1, a1 + turn] : [a1 + turn, a1];
  for (let k = Math.ceil(lo / step); k <= Math.floor(hi / step); k++) {
    const angle = k * step;
    const under = Math.cos(angle) * (y2 - y1) - Math.sin(angle) * (x2 - x1);
    if (Math.abs(under) > 1e-9) mark(k, away / under);
  }
}

// Teeth are peaks that reach (nearly) as far as the furthest one, with a real dip on both sides.
function readTeeth(reach) {
  let r = 0;
  let low = Infinity;
  let topBin = 0;
  for (let k = 0; k < BINS; k++) {
    if (reach[k] > r) { r = reach[k]; topBin = k; }
    low = Math.min(low, reach[k]);
  }
  if (r < 0.05) return null;
  const smooth = { r, topBin, teeth: 0, toothH: 0, toothW: 0, floor: r, angles: [] };
  // The tenth percentile, so that a narrow slot in a saw blade doesn't count as its body
  const body = [...reach].sort((a, b) => a - b)[BINS / 10];
  const dip = Math.max(0.8, 0.008 * r, 0.3 * (r - body));
  if (r - low < dip) return smooth;

  // Walk round from the top; a tooth ends when the outline has fallen by `dip` below its peak,
  // and the next begins when it has risen by `dip` from the valley.
  const teeth = [];
  let peak = { bin: 0, r: -1 };
  let valley = Infinity;
  let climbing = true;
  for (let n = 0; n <= BINS; n++) {
    const k = (topBin + n) % BINS;
    const h = reach[k];
    if (climbing) {
      if (h > peak.r) peak = { bin: k, r: h };
      if (h < peak.r - dip) { teeth.push(peak); climbing = false; valley = h; }
    } else {
      valley = Math.min(valley, h);
      if (h > valley + dip) { climbing = true; peak = { bin: k, r: h }; }
    }
  }
  const tall = teeth.filter((t) => r - t.r <= Math.max(1, 0.25 * (r - low)));
  if (!tall.length) return smooth;

  const half = r - 0.5 * (r - low);
  const between = [...reach].filter((h) => h < half).sort((a, b) => a - b);
  const floor = between.length ? between[Math.floor(between.length * 0.8)] : low;
  const toothH = r - floor;
  if (toothH < 0.7) return smooth;
  const skin = Math.min(2, 0.3 * toothH);
  let tip = 0;
  for (let n = -BINS / 2; n < BINS / 2 && n < BINS; n++) {
    const k = (topBin + n + BINS) % BINS;
    if (reach[k] > r - skin && sameTooth(reach, topBin, n, r - skin)) tip++;
  }
  const angles = tall.map((t) => (t.bin * 2 * Math.PI) / BINS).sort((a, b) => a - b);
  return { r, topBin, teeth: tall.length, toothH, toothW: Math.max(0.2, (tip / BINS) * 2 * Math.PI * r), floor, angles };
}

function sameTooth(reach, top, n, level) {
  const step = Math.sign(n);
  for (let k = 0; k !== n; k += step) {
    if (reach[(top + k + BINS) % BINS] <= level) return false;
  }
  return true;
}

function mergeSlabs(slabs, slack) {
  const out = [];
  for (const s of slabs) {
    const last = out[out.length - 1];
    const near = (a, b) => Math.abs(a - b) <= Math.max(0.4, slack * Math.max(a, b));
    const same = last && Math.abs(last.to - s.from) < 0.05 && last.teeth === s.teeth && last.item === s.item
      && near(last.r, s.r) && near(last.toothH, s.toothH);
    if (!same) { out.push({ ...s, wide: s.to - s.from }); continue; }
    const wide = s.to - s.from;
    if (wide > last.wide) Object.assign(last, { toothW: s.toothW, angles: s.angles, floor: s.floor, wide });
    last.r = Math.max(last.r, s.r);
    last.toothH = Math.max(last.toothH, s.toothH);
    last.to = s.to;
  }
  return out;
}

// Makes one of the two neighbours whose outline changes least by it. What reaches furthest is what others meet.
function joinClosest(slabs) {
  const cost = (k) => {
    const [small, big] = [slabs[k - 1], slabs[k]].sort((m, n) => m.r - n.r);
    return (big.r - small.r) * (small.to - small.from) + Math.max(0, slabs[k].from - slabs[k - 1].to) * big.r;
  };
  let best = 1;
  for (let k = 2; k < slabs.length; k++) if (cost(k) < cost(best)) best = k;
  const [one, two] = [slabs[best - 1], slabs[best]];
  slabs.splice(best - 1, 2, { ...(one.r >= two.r ? one : two), from: one.from, to: two.to });
}

// Convex solids of revolution round the slabs, at most four, in metres
function ringHulls(slabs, at, { a, p, q }) {
  const groups = slabs.map((s) => ({ rings: [[s.from, s.r], [s.to, s.r]] }));
  const area = (rings) => {
    // cross-section area of the convex outline over the rings: enough to compare merges
    const pts = rings.flatMap(([u, r]) => [[u, r], [u, 0]]).sort((m, n) => m[0] - n[0] || m[1] - n[1]);
    const side = (list) => list.reduce((h, c) => {
      while (h.length > 1) {
        const [m, n] = h.slice(-2);
        if ((n[0] - m[0]) * (c[1] - m[1]) - (n[1] - m[1]) * (c[0] - m[0]) > 0) break;
        h.pop();
      }
      return [...h, c];
    }, []);
    const ring = [...side(pts).slice(0, -1), ...side([...pts].reverse()).slice(0, -1)];
    return ring.reduce((n, m, k) => n + m[0] * ring[(k + 1) % ring.length][1] - m[1] * ring[(k + 1) % ring.length][0], 0) / 2;
  };
  groups.forEach((g) => { g.area = area(g.rings); });
  const total = groups.reduce((n, g) => n + g.area, 0);
  while (groups.length > 1) {
    let best = null;
    for (let k = 1; k < groups.length; k++) {
      const rings = [...groups[k - 1].rings, ...groups[k].rings];
      const extra = area(rings) - groups[k - 1].area - groups[k].area;
      if (!best || extra < best.extra) best = { k, rings, extra };
    }
    if (groups.length <= 4 && best.extra > 0.05 * total) break;
    groups.splice(best.k - 1, 2, { rings: best.rings, area: area(best.rings) });
  }
  return groups.map(({ rings }) => {
    const kept = outerRings(rings);
    // The flats lie on the true radius. With the corners there a wheel stood up to a millimetre too
    // low, and a machine with a wheel each side and skids rested on its skids.
    const sides = 24;
    const grow = 1 / Math.cos(Math.PI / sides);
    const out = [];
    for (const [u, r] of kept) {
      for (let k = 0; k < sides; k++) {
        const t = (k / sides) * 2 * Math.PI;
        for (let j = 0; j < 3; j++) {
          out.push((at[j] + a[j] * u + r * grow * (p[j] * Math.cos(t) + q[j] * Math.sin(t))) / 1000);
        }
      }
    }
    return Float32Array.from(out);
  });
}

// Rings that matter for the hull: both ends, and the widest ones in between
function outerRings(rings) {
  const sorted = [...rings].sort((m, n) => m[0] - n[0] || n[1] - m[1]);
  const first = sorted[0];
  const last = [...sorted].reverse().sort((m, n) => n[0] - m[0] || n[1] - m[1])[0];
  const widest = Math.max(...rings.map((r) => r[1]));
  const wide = sorted.filter((r) => r[1] >= widest - 0.3);
  const keep = [first, wide[0], wide[wide.length - 1], last];
  return keep.filter((r, k) => !keep.slice(0, k).some((o) => Math.abs(o[0] - r[0]) < 0.01 && Math.abs(o[1] - r[1]) < 0.01));
}

// ----------------------------------------------------------------------------------- sharp edges

export function featureEdges(mesh, degrees = 25) {
  const { v, i } = mesh;
  const weld = weldCorners(v);
  const limit = Math.cos(degrees * RAD);
  const normals = [];
  const open = new Map();
  const edges = [];
  const corner = (k) => [v[k * 3], v[k * 3 + 1], v[k * 3 + 2]];
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [corner(i[t]), corner(i[t + 1]), corner(i[t + 2])];
    normals.push(unit(cross(minus(b, a), minus(c, a))));
  }
  const n = v.length / 3;
  for (let t = 0; t < i.length; t++) {
    const tri = Math.floor(t / 3);
    const p = weld[i[t]];
    const q = weld[i[tri * 3 + ((t + 1) % 3)]];
    if (p === q) continue;
    const back = open.get(q * n + p);
    if (back === undefined) { open.set(p * n + q, t); continue; }
    open.delete(q * n + p);
    const other = Math.floor(back / 3);
    const turn = dot(normals[tri], normals[other]);
    if (turn > limit) continue;
    // Convex when the far corner of the other face lies below this one
    const far = corner(i[other * 3 + ((back + 2) % 3)]);
    const a = corner(p);
    edges.push({
      a, b: corner(q), n1: normals[tri], n2: normals[other], from: p, to: q,
      convex: dot(minus(far, a), normals[tri]) < 0, angle: Math.acos(Math.max(-1, Math.min(1, turn))) / RAD,
    });
  }
  return edges;
}

// Index of the first corner at the same place, for every corner
function weldCorners(v) {
  const first = new Map();
  const out = new Uint32Array(v.length / 3);
  for (let k = 0; k < out.length; k++) {
    const key = `${Math.round(v[k * 3] * 2e3)},${Math.round(v[k * 3 + 1] * 2e3)},${Math.round(v[k * 3 + 2] * 2e3)}`;
    if (!first.has(key)) first.set(key, k);
    out[k] = first.get(key);
  }
  return out;
}

// ----------------------------------------------------------------------- nearest point and rays

// A tree of boxes over the triangles of a mesh.
export class Bvh {
  constructor(mesh, leaf = 6) {
    const { v, i } = mesh;
    const count = i.length / 3;
    this.v = v;
    this.i = i;
    this.order = Uint32Array.from({ length: count }, (_, t) => t);
    this.box = new Float32Array(Math.max(1, 4 * count) * 6);
    this.node = new Int32Array(Math.max(1, 4 * count) * 2);   // first triangle and count, or -left child
    this.size = 1;
    const middle = new Float32Array(count * 3);
    for (let t = 0; t < count; t++) {
      for (let j = 0; j < 3; j++) middle[t * 3 + j] = (v[i[t * 3] * 3 + j] + v[i[t * 3 + 1] * 3 + j] + v[i[t * 3 + 2] * 3 + j]) / 3;
    }
    this.build(0, 0, count, middle, leaf);
  }

  build(at, from, to, middle, leaf) {
    const { v, i, order, box } = this;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let k = from; k < to; k++) {
      for (let c = 0; c < 3; c++) {
        const p = i[order[k] * 3 + c] * 3;
        for (let j = 0; j < 3; j++) {
          if (v[p + j] < lo[j]) lo[j] = v[p + j];
          if (v[p + j] > hi[j]) hi[j] = v[p + j];
        }
      }
    }
    box.set([...lo, ...hi], at * 6);
    if (to - from <= leaf) {
      this.node[at * 2] = from;
      this.node[at * 2 + 1] = to - from;
      return;
    }
    const size = minus(hi, lo);
    const axis = size.indexOf(Math.max(...size));
    const part = order.subarray(from, to);
    part.sort((a, b) => middle[a * 3 + axis] - middle[b * 3 + axis]);
    const mid = (from + to) >> 1;
    const left = this.size;
    this.size += 2;
    this.node[at * 2] = left;
    this.node[at * 2 + 1] = -1;
    this.build(left, from, mid, middle, leaf);
    this.build(left + 1, mid, to, middle, leaf);
  }

  boxDistance2(at, x, y, z) {
    const b = this.box;
    const k = at * 6;
    const dx = x < b[k] ? b[k] - x : x > b[k + 3] ? x - b[k + 3] : 0;
    const dy = y < b[k + 1] ? b[k + 1] - y : y > b[k + 4] ? y - b[k + 4] : 0;
    const dz = z < b[k + 2] ? b[k + 2] - z : z > b[k + 5] ? z - b[k + 5] : 0;
    return dx * dx + dy * dy + dz * dz;
  }

  closest([x, y, z], within = Infinity) {
    let best = within * within;
    let found = null;
    const stack = [0];
    while (stack.length) {
      const at = stack.pop();
      if (this.boxDistance2(at, x, y, z) >= best) continue;
      const count = this.node[at * 2 + 1];
      const first = this.node[at * 2];
      if (count >= 0) {
        for (let k = first; k < first + count; k++) {
          const p = this.nearestOn(this.order[k], x, y, z);
          const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2;
          if (d < best) { best = d; found = { point: p, tri: this.order[k] }; }
        }
        continue;
      }
      const l = this.boxDistance2(first, x, y, z);
      const r = this.boxDistance2(first + 1, x, y, z);
      if (l < r) stack.push(first + 1, first);
      else stack.push(first, first + 1);
    }
    return found ? { d: Math.sqrt(best), ...found } : null;
  }

  // Closest point on a triangle (Ericson, Real-Time Collision Detection 5.1.5)
  nearestOn(t, x, y, z) {
    const { v, i } = this;
    const [a, b, c] = [i[t * 3] * 3, i[t * 3 + 1] * 3, i[t * 3 + 2] * 3];
    const ax = v[a], ay = v[a + 1], az = v[a + 2];
    const abx = v[b] - ax, aby = v[b + 1] - ay, abz = v[b + 2] - az;
    const acx = v[c] - ax, acy = v[c + 1] - ay, acz = v[c + 2] - az;
    const apx = x - ax, apy = y - ay, apz = z - az;
    const d1 = abx * apx + aby * apy + abz * apz;
    const d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return [ax, ay, az];
    const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return [ax + abx, ay + aby, az + abz];
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const s = d1 / (d1 - d3);
      return [ax + s * abx, ay + s * aby, az + s * abz];
    }
    const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return [ax + acx, ay + acy, az + acz];
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const s = d2 / (d2 - d6);
      return [ax + s * acx, ay + s * acy, az + s * acz];
    }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const s = (d4 - d3) / (d4 - d3 + (d5 - d6));
      return [ax + abx + s * (acx - abx), ay + aby + s * (acy - aby), az + abz + s * (acz - abz)];
    }
    const k = 1 / (va + vb + vc);
    const s = vb * k;
    const w = vc * k;
    return [ax + abx * s + acx * w, ay + aby * s + acy * w, az + abz * s + acz * w];
  }

  // Distance along the unit vector d to the first triangle hit, or null
  ray(o, d, max = Infinity) {
    let best = max;
    let hit = false;
    const { v, i, box } = this;
    const inv = d.map((n) => 1 / (n || 1e-30));
    const stack = [0];
    while (stack.length) {
      const at = stack.pop();
      let near = 0;
      let far = best;
      for (let j = 0; j < 3; j++) {
        const t1 = (box[at * 6 + j] - o[j]) * inv[j];
        const t2 = (box[at * 6 + 3 + j] - o[j]) * inv[j];
        near = Math.max(near, Math.min(t1, t2));
        far = Math.min(far, Math.max(t1, t2));
      }
      if (near > far) continue;
      const first = this.node[at * 2];
      const count = this.node[at * 2 + 1];
      if (count < 0) { stack.push(first, first + 1); continue; }
      for (let k = first; k < first + count; k++) {
        const t = this.order[k] * 3;
        const a = [v[i[t] * 3], v[i[t] * 3 + 1], v[i[t] * 3 + 2]];
        const e1 = minus([v[i[t + 1] * 3], v[i[t + 1] * 3 + 1], v[i[t + 1] * 3 + 2]], a);
        const e2 = minus([v[i[t + 2] * 3], v[i[t + 2] * 3 + 1], v[i[t + 2] * 3 + 2]], a);
        const h = cross(d, e2);
        const det = dot(e1, h);
        if (Math.abs(det) < 1e-12) continue;
        const s = minus(o, a);
        const u = dot(s, h) / det;
        if (u < 0 || u > 1) continue;
        const qv = cross(s, e1);
        const w = dot(d, qv) / det;
        if (w < 0 || u + w > 1) continue;
        const dist = dot(e2, qv) / det;
        if (dist > 1e-6 && dist < best) { best = dist; hit = true; }
      }
    }
    return hit ? best : null;
  }
}

// -------------------------------------------------------------------------------- wires and belts

export function pathLength(points) {
  let n = 0;
  for (let k = 1; k < points.length; k++) n += lengthOf(minus(points[k], points[k - 1]));
  return n;
}

// Corners become arcs of `radius`, or of the largest that fits between their neighbours. Where the path doubles
// back it goes round in a loop two radii wide, whose far end is the point itself.
export function smoothPath(points, radius = 10, { step = 0 } = {}) {
  const apart = (list) => list.filter((p, k) => !k || lengthOf(minus(p, list[k - 1])) > 1e-6);
  const clean = widenHairpins(apart(points), radius);
  if (clean.length < 3) return spaced(clean, step);
  const out = [clean[0]];
  for (let k = 1; k < clean.length - 1; k++) {
    const p = clean[k];
    const back = minus(clean[k - 1], p);
    const on = minus(clean[k + 1], p);
    const u = unit(back);
    const w = unit(on);
    const open = Math.acos(Math.max(-1, Math.min(1, dot(u, w))));    // angle between the two legs
    const bend = Math.PI - open;
    if (bend < 0.03) { out.push(p); continue; }
    // A middle leg is shared by two corners, an end leg belongs to one
    const room = Math.min(lengthOf(back) * (k > 1 ? 0.5 : 0.95), lengthOf(on) * (k < clean.length - 2 ? 0.5 : 0.95));
    const setback = Math.min(room, radius * Math.tan(bend / 2));
    const r = setback / Math.tan(bend / 2);
    const middle = unit(plus(u, w));
    const centre = plus(p, times(middle, r / Math.sin(open / 2)));
    const start = minus(plus(p, times(u, setback)), centre);
    const side = times(u, -1);
    const steps = Math.max(2, Math.ceil(bend / 0.22));
    for (let s = 0; s <= steps; s++) {
      const t = (bend * s) / steps;
      out.push(plus(centre, plus(times(unit(start), r * Math.cos(t)), times(side, r * Math.sin(t)))));
    }
  }
  out.push(clean[clean.length - 1]);
  return spaced(out.filter((p, k) => !k || lengthOf(minus(p, out[k - 1])) > 1e-4), step);
}

// One arc in a hairpin would touch both legs long before it got to the corner: at 10 mm and 10 degrees 115 mm
// short of it. Two corners side by side let it get there.
function widenHairpins(points, radius) {
  return points.flatMap((p, k) => {
    if (!k || k === points.length - 1) return [p];
    const back = minus(points[k - 1], p);
    const on = minus(points[k + 1], p);
    if (dot(unit(back), unit(on)) < 0.5) return [p];
    const across = minus(unit(on), unit(back));
    const side = lengthOf(across) > 0.02 ? unit(across) : anySquareTo(unit(back));
    const half = Math.min(radius, lengthOf(back) / 3, lengthOf(on) / 3);
    return [minus(p, times(side, half)), plus(p, times(side, half))];
  });
}

const anySquareTo = (way) => unit(cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));

function spaced(points, step) {
  if (!step) return points;
  const out = [];
  points.forEach((p, k) => {
    if (k) {
      const from = points[k - 1];
      const n = Math.ceil(lengthOf(minus(p, from)) / step);
      for (let s = 1; s < n; s++) out.push(plus(from, times(minus(p, from), s / n)));
    }
    out.push(p);
  });
  return out;
}

// Two directions square to the path at every point, turning as little as possible along it
export function framesAlong(points, closed = false) {
  const n = points.length;
  const tangents = points.map((p, k) => {
    const before = points[k - 1] ?? (closed ? points[n - 1] : p);
    const after = points[k + 1] ?? (closed ? points[0] : p);
    const a = lengthOf(minus(p, before)) > 1e-9 ? unit(minus(p, before)) : [0, 0, 0];
    const b = lengthOf(minus(after, p)) > 1e-9 ? unit(minus(after, p)) : [0, 0, 0];
    const sum = plus(a, b);
    return lengthOf(sum) > 1e-6 ? unit(sum) : (lengthOf(a) ? a : b);
  });
  const t0 = tangents[0];
  const pick = Math.abs(t0[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let x = unit(cross(pick, t0));
  return tangents.map((t) => {
    x = unit(minus(x, times(t, dot(x, t))));
    return { t, x, y: cross(t, x) };
  });
}

export function tubeMesh(points, r, { sides = 8 } = {}) {
  const clean = points.filter((p, k) => !k || lengthOf(minus(p, points[k - 1])) > 1e-6);
  if (clean.length < 2) return { v: new Float32Array(0), i: new Uint32Array(0) };
  const frames = framesAlong(clean);
  const v = [];
  const i = [];
  clean.forEach((p, k) => {
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 2 * Math.PI;
      const { x, y } = frames[k];
      for (let j = 0; j < 3; j++) v.push(p[j] + r * (Math.cos(a) * x[j] + Math.sin(a) * y[j]));
    }
  });
  const ring = (k, s) => k * sides + (s % sides);
  for (let k = 0; k < clean.length - 1; k++) {
    for (let s = 0; s < sides; s++) {
      i.push(ring(k, s), ring(k, s + 1), ring(k + 1, s + 1), ring(k, s), ring(k + 1, s + 1), ring(k + 1, s));
    }
  }
  const last = clean.length - 1;
  for (let s = 1; s < sides - 1; s++) {
    i.push(ring(0, 0), ring(0, s + 1), ring(0, s), ring(last, 0), ring(last, s), ring(last, s + 1));
  }
  return { v: Float32Array.from(v), i: Uint32Array.from(i) };
}

// A belt or chain round wheels in one plane. `outside: true` is an idler that presses from outside.
// Wheels are taken in the order they lie round the middle; the path runs right-handed about the axis.
export function loopPath(wheels, axis, { step = 0.2 } = {}) {
  const { a, p, q } = axisFrame(axis);
  const depth = wheels.reduce((n, w) => n + dot(w.at, a), 0) / wheels.length;
  const flat = wheels.map((w) => ({ x: dot(w.at, p), y: dot(w.at, q), r: w.r, s: w.outside ? -1 : 1 }));
  const cx = flat.reduce((n, w) => n + w.x, 0) / flat.length;
  const cy = flat.reduce((n, w) => n + w.y, 0) / flat.length;
  flat.sort((m, n) => Math.atan2(m.y - cy, m.x - cx) - Math.atan2(n.y - cy, n.x - cx));
  const n = flat.length;
  const joins = flat.map((w, k) => {
    const next = flat[(k + 1) % n];
    const dx = next.x - w.x;
    const dy = next.y - w.y;
    const d = Math.hypot(dx, dy) || 1e-9;
    const lean = Math.max(-1, Math.min(1, (w.s * w.r - next.s * next.r) / d));
    const rise = Math.sqrt(1 - lean * lean);
    const nx = (dx * lean + dy * rise) / d;
    const ny = (dy * lean - dx * rise) / d;
    return { leave: Math.atan2(ny * w.s, nx * w.s), arrive: Math.atan2(ny * next.s, nx * next.s) };
  });
  const out = [];
  flat.forEach((w, k) => {
    const from = joins[(k + n - 1) % n].arrive;
    let turn = joins[k].leave - from;
    if (w.s > 0) while (turn < 0) turn += 2 * Math.PI;
    else while (turn > 0) turn -= 2 * Math.PI;
    if (Math.abs(turn) >= 2 * Math.PI - 1e-9) turn = 0;
    const steps = Math.max(1, Math.ceil(Math.abs(turn) / step));
    for (let s = 0; s <= steps; s++) {
      const t = from + (turn * s) / steps;
      const [x, y] = [w.x + w.r * Math.cos(t), w.y + w.r * Math.sin(t)];
      out.push([0, 1, 2].map((j) => a[j] * depth + p[j] * x + q[j] * y));
    }
  });
  return out;
}

export function bandMesh(points, axis, width, thickness, { pitch = 0 } = {}) {
  const { a } = axisFrame(axis);
  let path = points.filter((p, k) => lengthOf(minus(p, points[(k + 1) % points.length])) > 1e-6);
  let deep = () => 0;
  if (pitch) {
    // teeth on the inside: every other step stands proud
    const total = pathLength([...path, path[0]]);
    const count = Math.max(4, Math.round(total / pitch)) * 4;
    path = evenly(path, count);
    deep = (k) => (k % 4 < 2 ? pitch * 0.32 : 0);
  }
  const n = path.length;
  const v = [];
  const i = [];
  path.forEach((p, k) => {
    const along = unit(minus(path[(k + 1) % n], path[(k + n - 1) % n]));
    const out = unit(cross(along, a));
    const inner = -thickness / 2 - deep(k);
    for (const [side, w] of [[thickness / 2, -width / 2], [thickness / 2, width / 2], [inner, width / 2], [inner, -width / 2]]) {
      for (let j = 0; j < 3; j++) v.push(p[j] + out[j] * side + a[j] * w);
    }
  });
  for (let k = 0; k < n; k++) {
    const m = (k + 1) % n;
    for (let s = 0; s < 4; s++) {
      const t = (s + 1) % 4;
      i.push(k * 4 + s, m * 4 + s, m * 4 + t, k * 4 + s, m * 4 + t, k * 4 + t);
    }
  }
  const mesh = { v: Float32Array.from(v), i: Uint32Array.from(i) };
  if (measure(mesh).volume < 0) for (let t = 0; t < i.length; t += 3) mesh.i.subarray(t, t + 3).reverse();
  return mesh;
}

// `count` points at equal distances round a closed path
function evenly(ring, count) {
  const closed = [...ring, ring[0]];
  const total = pathLength(closed);
  const out = [];
  let k = 1;
  let done = 0;
  for (let n = 0; n < count; n++) {
    const want = (n / count) * total;
    while (k < closed.length - 1 && done + lengthOf(minus(closed[k], closed[k - 1])) < want) {
      done += lengthOf(minus(closed[k], closed[k - 1]));
      k++;
    }
    const leg = minus(closed[k], closed[k - 1]);
    out.push(plus(closed[k - 1], times(leg, (want - done) / (lengthOf(leg) || 1))));
  }
  return out;
}

// -------------------------------------------------------------------------------------- outlines

// Sides stay within 0.03 mm of the true circle, up to 96 of them.
export function segments(r, off = 0.03) {
  if (!(r > off * 2)) return 12;
  const n = Math.PI / Math.acos(1 - off / r);
  return Math.min(96, Math.max(12, Math.ceil(n / 4) * 4));
}

export function gearOutline(teeth, module, { pressure = 20, backlash = 0.04, inside = false } = {}) {
  const alpha = pressure * RAD;
  const pitchR = (teeth * module) / 2;
  const baseR = pitchR * Math.cos(alpha);
  const [tip, root] = inside ? [pitchR + 1.25 * module, pitchR - module] : [pitchR + module, pitchR - 1.25 * module];
  const inv = (r) => {
    const a = Math.acos(Math.min(1, baseR / r));
    return Math.tan(a) - a;
  };
  // half the angle a tooth takes up at radius r. Backlash (in modules) thins it, or widens the gap of a ring gear
  const thin = ((inside ? -1 : 1) * backlash * module) / 2 / pitchR;
  const half = (r) => Math.PI / (2 * teeth) - thin + inv(pitchR) - inv(r);
  let top = tip;
  while (half(top) < 0.004 && top > pitchR) top -= module * 0.02;
  const start = Math.max(root, baseR);
  const flank = Array.from({ length: 7 }, (_, k) => {
    const r = start + (top - start) * (k / 6) ** 0.9;
    return [r, Math.max(half(r), 0)];
  });
  const rootHalf = Math.min(Math.PI / teeth, half(start) + (start > root ? 0.12 * (start - root) / start : 0));
  const out = [];
  const put = (r, t) => out.push([r * Math.cos(t), r * Math.sin(t)]);
  for (let k = 0; k < teeth; k++) {
    const middle = (k * 2 * Math.PI) / teeth;
    if (start > root + 1e-6) put(root, middle - rootHalf);
    flank.forEach(([r, h]) => put(r, middle - h));
    [...flank].reverse().forEach(([r, h]) => put(r, middle + h));
    if (start > root + 1e-6) put(root, middle + rootHalf);
  }
  return out;
}

const fonts = new Map();

export function fontOf(weight = 700) {
  if (!fonts.has(weight)) {
    const base = path.dirname(createRequire(import.meta.url).resolve('@fontsource/national-park/package.json'));
    const file = readFileSync(path.join(base, 'files', `national-park-latin-${weight}-normal.woff`));
    fonts.set(weight, opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)));
  }
  return fonts.get(weight);
}

// Contours of a line of text: y up, standing on y = 0 unless centred. Fill them by the non-zero rule.
export function letterOutlines(text, height, { weight = 700, spacing = 0, align = 'centre', flat = 0.02 } = {}) {
  const font = fontOf(weight);
  const size = (height * font.unitsPerEm) / capHeight(font);
  const scale = size / font.unitsPerEm;
  const contours = [];
  let x = 0;
  let last = null;
  const missing = [...new Set([...text].filter((c) => c.trim() && !font.charToGlyph(c)?.index))];
  for (const glyph of font.stringToGlyphs(text)) {
    if (last) x += (font.getKerningValue(last, glyph) || 0) * scale;
    contours.push(...flatten(glyph.getPath(x, 0, size).commands, height * flat));
    x += glyph.advanceWidth * scale + spacing;
    last = glyph;
  }
  const width = x - spacing;
  const [dx, dy] = align === 'centre' ? [-width / 2, -height / 2] : [align === 'right' ? -width : 0, -height / 2];
  return { contours: contours.map((c) => c.map(([a, b]) => [a + dx, b + dy])), width, missing };
}

function capHeight(font) {
  const box = font.charToGlyph('H').getPath(0, 0, font.unitsPerEm).getBoundingBox();
  return box.y2 - box.y1;
}

// Font curves to straight pieces. Font files count y downwards on screen; here it goes up.
export function flatten(commands, off) {
  const out = [];
  let c = [];
  let [x, y] = [0, 0];
  const curve = (at, reach) => {
    const n = Math.min(24, Math.max(2, Math.ceil(Math.sqrt(reach / (8 * off)) * 1.5)));
    for (let k = 1; k <= n; k++) c.push(at(k / n));
  };
  for (const m of commands) {
    if (m.type === 'M') {
      if (c.length > 2) out.push(c);
      c = [[m.x, -m.y]];
    } else if (m.type === 'L') c.push([m.x, -m.y]);
    else if (m.type === 'Q') {
      const [x0, y0] = [x, y];
      const reach = Math.hypot(x0 - 2 * m.x1 + m.x, y0 - 2 * m.y1 + m.y) * 2;
      curve((t) => {
        const s = 1 - t;
        return [s * s * x0 + 2 * s * t * m.x1 + t * t * m.x, -(s * s * y0 + 2 * s * t * m.y1 + t * t * m.y)];
      }, reach);
    } else if (m.type === 'C') {
      const [x0, y0] = [x, y];
      const reach = 6 * Math.max(Math.hypot(x0 - 2 * m.x1 + m.x2, y0 - 2 * m.y1 + m.y2), Math.hypot(m.x1 - 2 * m.x2 + m.x, m.y1 - 2 * m.y2 + m.y));
      curve((t) => {
        const s = 1 - t;
        const f = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
        return [f[0] * x0 + f[1] * m.x1 + f[2] * m.x2 + f[3] * m.x, -(f[0] * y0 + f[1] * m.y1 + f[2] * m.y2 + f[3] * m.y)];
      }, reach);
    } else if (m.type === 'Z') {
      if (c.length > 2) out.push(c);
      c = [];
    }
    if (m.type !== 'Z') [x, y] = [m.x, m.y];
  }
  if (c.length > 2) out.push(c);
  return out.map((ring) => ring.filter((p, k) => {
    const q = ring[(k + 1) % ring.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9;
  }));
}
