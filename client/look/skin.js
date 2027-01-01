// Turns the plain triangles that come over the wire into geometry that can look machined:
// smooth where the surface is round and crisp where it is not, with the distance to the nearest real edge known at every pixel
// (worn paint, bright corners, small bevels), and a frame of its own so that grain, weave and layers follow the part and not the world.
import { BufferAttribute, BufferGeometry, Matrix3, Vector3 } from 'three';

const CREASE = Math.cos((33 * Math.PI) / 180);
const FAR = 1000;

export function decode(text, Type) {
  if (!text) return new Type(0);
  if (typeof text !== 'string') return text instanceof Type ? text : new Type(text);
  const raw = atob(text), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Type(bytes.buffer, 0, Math.floor(bytes.length / Type.BYTES_PER_ELEMENT));
}

export function decodeMesh(mesh) {
  if (mesh.raw) return mesh.raw;                            // decoded already, and perhaps its skin is there too (fight/shapes.js)
  return { v: decode(mesh.v, Float32Array), i: decode(mesh.i, Uint32Array), fresh: mesh.fresh ? decode(mesh.fresh, Uint8Array) : null };
}

// ---------------------------------------------------------------------------------------------------------------
// The part's own frame

function eigen(m) {                                    // symmetric 3×3, Jacobi
  const a = m.map((r) => [...r]), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 12; sweep++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(a[p][q]) < 1e-12) continue;
    const t0 = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.hypot(t0, 1)), c = 1 / Math.hypot(t, 1), s = t * c;
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  return [0, 1, 2].map((k) => ({ value: a[k][k], axis: new Vector3(v[0][k], v[1][k], v[2][k]).normalize() }));
}

// { x, y, z: Vector3, origin: Vector3 (mm), round: bool, radius, half } with z along the plate's thickness or the axis of a turned part.
export function frameOf({ v, i }, turned = false) {
  const planes = [], mean = new Vector3(), lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], n = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), ab = new Vector3(), ac = new Vector3();
  let total = 0;
  const step = Math.max(1, Math.floor(i.length / 3 / 4000)) * 3;
  for (let t = 0; t < i.length; t += step) {
    a.fromArray(v, i[t] * 3); b.fromArray(v, i[t + 1] * 3); c.fromArray(v, i[t + 2] * 3);
    lo.min(a).min(b).min(c); hi.max(a).max(b).max(c);
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    const area = n.length() / 2;
    if (area < 1e-9) continue;
    n.divideScalar(area * 2);
    total += area;
    const m = [(a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3];
    mean.x += m[0] * area; mean.y += m[1] * area; mean.z += m[2] * area;
    for (const p of [a, b, c]) { const q = p.toArray(); for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) cov[r][s] += (q[r] * q[s] * area) / 3; }
    const plane = planes.find((p) => Math.abs(p.n.dot(n)) > 0.995);
    if (plane) plane.area += area; else if (planes.length < 90) planes.push({ n: n.clone(), area });
  }
  mean.divideScalar(total || 1);
  const mm = mean.toArray();
  for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) cov[r][s] = cov[r][s] / (total || 1) - mm[r] * mm[s];
  planes.sort((p, q) => q.area - p.area);
  const [e0, e1, e2] = eigen(cov).sort((p, q) => p.value - q.value);
  const near = (p, q) => Math.abs(p - q) < 0.09 * Math.max(p, q);
  const z = new Vector3(), x = new Vector3(), y = new Vector3();
  let round = false;
  if (near(e1.value, e2.value) && !near(e0.value, e1.value)) { z.copy(e0.axis); round = true; }                    // flat and round
  else if (near(e0.value, e1.value)) { z.copy(e2.axis); round = true; }                                           // long and round
  const main = planes[0]?.n ?? new Vector3(0, 0, 1);
  if (!round || (!turned && Math.abs(main.dot(z)) < 0.9 && planes[0].area > total * 0.2)) { z.copy(main); round = false; }
  if (Math.abs(z.x) > 0.9 ? z.x < 0 : Math.abs(z.y) > 0.9 ? z.y < 0 : z.z < 0) z.negate();
  const side = planes.find((p) => Math.abs(p.n.dot(z)) < 0.05);
  if (side && !round) y.copy(side.n); else y.crossVectors(z, Math.abs(z.x) < 0.7 ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1)).normalize();
  x.crossVectors(y, z).normalize(); y.crossVectors(z, x).normalize();
  const origin = lo.clone().add(hi).multiplyScalar(0.5);
  if (round) { const along = z.dot(origin) - z.dot(mean); origin.copy(mean).addScaledVector(z, along); }
  let radius = 0, half = 0;
  for (let k = 0; k < v.length; k += 3) {
    a.fromArray(v, k).sub(origin);
    half = Math.max(half, Math.abs(a.dot(z)));
    radius = Math.max(radius, Math.hypot(a.dot(x), a.dot(y)));
  }
  return { x, y, z, origin, round, radius, half, min: lo, max: hi, matrix: new Matrix3().set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z) };
}

// ---------------------------------------------------------------------------------------------------------------
// The geometry

function weld(v) {                                          // the same place to 2 microns is the same corner
  const n = v.length / 3, id = new Uint32Array(n), size = 2 ** Math.ceil(Math.log2(n * 2 + 2)), slots = new Int32Array(size).fill(-1), r = new Int32Array(n * 3);
  for (let k = 0; k < n * 3; k++) r[k] = Math.round(v[k] * 500);
  for (let k = 0; k < n; k++) {
    const x = r[k * 3], y = r[k * 3 + 1], z = r[k * 3 + 2]; let at = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); at = (at ^ (at >>> 15)) & (size - 1);
    for (; ; at = (at + 1) & (size - 1)) { const f = slots[at]; if (f < 0) { slots[at] = id[k] = k; break; } if (r[f * 3] === x && r[f * 3 + 1] === y && r[f * 3 + 2] === z) { id[k] = f; break; } }
  }
  return id;
}

const pack8 = (x) => Math.max(-127, Math.min(127, Math.round(x * 127)));

// Vertex layout shared by every solid thing on a robot. `look` and `paint` are written per vertex, so different things can share one mesh.
//   aEdge   distance (mm) to the three sides of the triangle, only counting sides that are real, outward edges
//   aCut    x: distance (mm) to the nearest place where an old surface meets a freshly cut one, y: to the nearest edge of any kind (only for `rim`), −1 to use the bevel directly
//   aE0..2  the bevel's normal at each side
//   aFlags  look, fresh, paint mode (0 raw, 1 painted, 2 anodised), 0
export function skin({ v, i, fresh, ready }, { look = 0, colour = null, paint = 0, scale = 0.001, rim = false, bevel = true, tints = null } = {}) {
  if (ready?.fits({ look, colour, paint, scale, rim, tints })) return ready.skin;        // made ahead of time by fight/shaper.js
  const id = weld(v), count = i.length / 3;
  const normals = new Float32Array(count * 3), areas = new Float32Array(count), good = [];
  for (let t = 0; t < count; t++) {
    const a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-7) continue;
    if (l / Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz), Math.hypot(ux - wx, uy - wy, uz - wz)) < 0.004) continue;      // a sliver thinner than 4 microns: nobody sees it, but its direction is noise
    areas[t] = l / 2;
    normals[t * 3] = nx / l; normals[t * 3 + 1] = ny / l; normals[t * 3 + 2] = nz / l;
    good.push(t);
  }
  const edges = new Map(), around = new Map(), M = v.length / 3 + 1;
  for (const t of good) for (let k = 0; k < 3; k++) {
    const p = id[i[t * 3 + k]], q = id[i[t * 3 + ((k + 1) % 3)]], key = p < q ? p * M + q : q * M + p, slot = edges.get(key);
    if (slot === undefined) edges.set(key, t); else if (typeof slot === 'number') edges.set(key, [slot, t]); else slot.push(t);
    const list = around.get(p);
    if (list) list.push(t); else around.set(p, [t]);
  }
  const n = good.length * 3;
  const position = new Float32Array(n * 3), normal = new Int8Array(n * 4), edge = new Float32Array(n * 3), cut = new Float32Array(n * 2).fill(FAR), flags = new Uint8Array(n * 4), tint = new Uint8Array(n * 4);
  const bevels = [new Int8Array(n * 4), new Int8Array(n * 4), new Int8Array(n * 4)], ids = new Uint32Array(n);
  const [cr, cg, cb] = colour ?? [255, 255, 255], seams = [[], []];
  let o = 0;
  for (const t of good) {
    const nx = normals[t * 3], ny = normals[t * 3 + 1], nz = normals[t * 3 + 2], isFresh = fresh?.[t] ?? 0, own = tints ? tints.list[tints.of[t]] : null, tone = own?.colour;
    for (let k = 0; k < 3; k++) {
      const at = i[t * 3 + k], p = ids[o] = id[at];
      position[o * 3] = v[at * 3] * scale; position[o * 3 + 1] = v[at * 3 + 1] * scale; position[o * 3 + 2] = v[at * 3 + 2] * scale;
      let sx = 0, sy = 0, sz = 0;
      for (const u of around.get(p)) {
        const ux = normals[u * 3], uy = normals[u * 3 + 1], uz = normals[u * 3 + 2];
        if (ux * nx + uy * ny + uz * nz < CREASE || (fresh && (fresh[u] ?? 0) !== isFresh) || (own && tints.of[u] !== tints.of[t])) continue;
        sx += ux * areas[u]; sy += uy * areas[u]; sz += uz * areas[u];
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      normal[o * 4] = pack8(sx / l); normal[o * 4 + 1] = pack8(sy / l); normal[o * 4 + 2] = pack8(sz / l);
      if (rim === 'bevel') cut[o * 2 + 1] = -1;
      flags[o * 4] = own ? own.look : look; flags[o * 4 + 1] = isFresh ? 255 : 0; flags[o * 4 + 2] = own ? own.paint : paint;
      tint[o * 4] = tone ? tone[0] : cr; tint[o * 4 + 1] = tone ? tone[1] : cg; tint[o * 4 + 2] = tone ? tone[2] : cb; tint[o * 4 + 3] = 255;
      o++;
    }
    // side k runs opposite corner k
    for (let k = 0; k < 3; k++) {
      const p = i[t * 3 + ((k + 1) % 3)], q = i[t * 3 + ((k + 2) % 3)], a = id[p], b = id[q], mates = edges.get(a < b ? a * M + b : b * M + a), base = o - 3;
      const length = Math.hypot(v[p * 3] - v[q * 3], v[p * 3 + 1] - v[q * 3 + 1], v[p * 3 + 2] - v[q * 3 + 2]) || 1e-6, height = (2 * areas[t]) / length;
      const mate = Array.isArray(mates) ? (mates[0] === t ? mates[1] : mates[0]) : -1;
      let sharp = false, bx = nx, by = ny, bz = nz;
      if (mate >= 0) {
        const mx = normals[mate * 3], my = normals[mate * 3 + 1], mz = normals[mate * 3 + 2];
        if (mx * nx + my * ny + mz * nz < CREASE) {
          const far = i[mate * 3] !== undefined ? farCorner(i, id, mate, a, b) : -1;
          const out = far < 0 ? 0 : (v[far * 3] - v[p * 3]) * nx + (v[far * 3 + 1] - v[p * 3 + 1]) * ny + (v[far * 3 + 2] - v[p * 3 + 2]) * nz;
          if (out < 0 && bevel) { sharp = true; bx += mx; by += my; bz += mz; }
        }
        if (fresh && !isFresh && fresh[mate]) seams[0].push([p, q]);
        if (rim === true && sharp) seams[1].push([p, q]);
      }
      const l = Math.hypot(bx, by, bz) || 1;
      for (let c = 0; c < 3; c++) {
        edge[(base + c) * 3 + k] = sharp ? (c === k ? height : 0) : FAR;
        bevels[k][(base + c) * 4] = pack8(bx / l); bevels[k][(base + c) * 4 + 1] = pack8(by / l); bevels[k][(base + c) * 4 + 2] = pack8(bz / l);
      }
    }
  }
  const made = { position, normal, edge, cut, flags, tint, bevels, count: n };
  if (!seams[0].length && !seams[1].length) return made;
  return measureSeams(made, seams.map((list) => list.map(([p, q]) => [p, q].map((k) => [v[k * 3], v[k * 3 + 1], v[k * 3 + 2]]))), scale, ids);
}

// Heat and chipped paint run back from a cut over a few millimetres, but the triangles beside it may be as big as the part.
// So triangles near a seam are divided until the distance to it can be stored at their corners.
const REACH = [15, 6], FINE = [4.5, 3.2];
function measureSeams(s, seams, scale, ids) {
  const size = [3, 4, 3, 2, 4, 4, 4, 4, 4], from = [s.position, s.normal, s.edge, s.cut, s.flags, s.tint, ...s.bevels], cell = 16, key = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  // every piece of seam with its box, and which of them lie in which cell of 16 mm
  const boxes = seams.map((list) => list.map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[2], b[2])]));
  const grids = seams.map((list) => {
    const grid = new Map();
    for (const seg of list) {
      const [a, b] = seg, n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / cell)); let last = null;
      for (let k = 0; k <= n; k++) { const at = key(...[0, 1, 2].map((c) => Math.floor((a[c] + ((b[c] - a[c]) * k) / n) / cell))); if (at === last) continue; last = at; if (grid.has(at)) grid.get(at).push(seg); else grid.set(at, [seg]); }
    }
    return grid;
  });
  const near = (p, g) => {
    const grid = grids[g]; if (!grid.size) return FAR;
    const X = Math.floor(p[0] / cell), Y = Math.floor(p[1] / cell), Z = Math.floor(p[2] / cell); let best = FAR * FAR;
    for (let x = X - 1; x <= X + 1; x++) for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - 1; z <= Z + 1; z++) {
      const list = grid.get(key(x, y, z)); if (!list) continue;
      for (let n = 0; n < list.length; n++) {
        const a = list[n][0], b = list[n][1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], ex = p[0] - a[0], ey = p[1] - a[1], ez = p[2] - a[2];
        const k = Math.max(0, Math.min(1, (dx * ex + dy * ey + dz * ez) / (dx * dx + dy * dy + dz * dz || 1))), u = ex - dx * k, v = ey - dy * k, w = ez - dz * k, d = u * u + v * v + w * w; if (d < best) best = d;
      }
    }
    return Math.sqrt(best);
  };
  const nearBox = (x, y, z, long, g) => {
    const r = long * 0.67 + REACH[g], list = boxes[g];
    for (let n = 0; n < list.length; n++) { const b = list[n]; if (b[0] < x + r && b[1] > x - r && b[2] < y + r && b[3] > y - r && b[4] < z + r && b[5] > z - r) return true; }
    return false;
  };
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), added = [], known = new Map(), pos = s.position;
  const corner = (k) => { const c = from.map((arr, f) => Array.from(arr.subarray(k * size[f], (k + 1) * size[f]))); c.p = c[0].map((x) => x / scale); return c; };
  const middle = (a, b) => { const c = a.map((f, n) => (n > 3 ? f : f.map((x, k) => (x + b[n][k]) / 2))); c.p = c[0].map((x) => x / scale); return c; };
  const put = (c) => { c.d ??= [near(c.p, 0), near(c.p, 1)]; added.push(c); };
  const divide = (a, b, c, depth) => {
    const ab = apart(a.p, b.p), bc = apart(b.p, c.p), ca = apart(c.p, a.p), long = Math.max(ab, bc, ca), x = (a.p[0] + b.p[0] + c.p[0]) / 3, y = (a.p[1] + b.p[1] + c.p[1]) / 3, z = (a.p[2] + b.p[2] + c.p[2]) / 3;
    if (depth > 7 || added.length > 300000 || !((long > FINE[0] && nearBox(x, y, z, long, 0)) || (long > FINE[1] && nearBox(x, y, z, long, 1)))) { put(a); put(b); put(c); return; }
    // cut the longest side only, so that slivers turn into sensible triangles
    const [p, q, r] = ab >= long ? [a, b, c] : bc >= long ? [b, c, a] : [c, a, b], m = middle(p, q);
    divide(p, m, r, depth + 1); divide(m, q, r, depth + 1);
  };
  // Most of a part is nowhere near a seam or fine enough already: those triangles go over as they are, and a corner that many of them share is measured once
  const plain = [], P = [0, 1, 2].map(() => [0, 0, 0]);
  for (let t = 0; t < s.count; t += 3) {
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) P[k][c] = pos[(t + k) * 3 + c] / scale;
    const long = Math.max(apart(P[0], P[1]), apart(P[1], P[2]), apart(P[2], P[0])), x = (P[0][0] + P[1][0] + P[2][0]) / 3, y = (P[0][1] + P[1][1] + P[2][1]) / 3, z = (P[0][2] + P[1][2] + P[2][2]) / 3, close = [0, 1].map((g) => nearBox(x, y, z, long, g));
    if ((close[0] && long > FINE[0]) || (close[1] && long > FINE[1])) { divide(corner(t), corner(t + 1), corner(t + 2), 0); continue; }
    plain.push(t);
    if (close[0] || close[1]) for (let k = 0; k < 3; k++) { const id = ids[t + k]; let d = known.get(id); if (!d) known.set(id, d = [near(P[k], 0), near(P[k], 1)]); s.cut[(t + k) * 2] = d[0]; s.cut[(t + k) * 2 + 1] = d[1]; }
  }
  const count = plain.length * 3 + added.length;
  const [position, normal, edge, cut, flags, tint, ...bevels] = from.map((arr, f) => {
    const n = size[f], out = new arr.constructor(count * n); let o = 0;
    for (const t of plain) { for (let k = t * n; k < (t + 3) * n; k++) out[o++] = arr[k]; }
    for (const c of added) { const list = f === 3 ? c.d : c[f]; for (let k = 0; k < n; k++) out[o++] = list[k]; }
    return out;
  });
  return { position, normal, edge, cut, flags, tint, bevels, count };
}

function farCorner(i, id, t, a, b) {
  for (let k = 0; k < 3; k++) { const p = i[t * 3 + k]; if (id[p] !== a && id[p] !== b) return p; }
  return -1;
}

const LAYOUT = [['position', 3, Float32Array, false], ['normal', 4, Int8Array, true], ['aEdge', 3, Float32Array, false], ['aCut', 2, Float32Array, false], ['aFlags', 4, Uint8Array, false], ['aTint', 4, Uint8Array, true], ['aE0', 4, Int8Array, true], ['aE1', 4, Int8Array, true], ['aE2', 4, Int8Array, true]];
const fieldsOf = (s) => ({ position: s.position, normal: s.normal, aEdge: s.edge, aCut: s.cut, aFlags: s.flags, aTint: s.tint, aE0: s.bevels[0], aE1: s.bevels[1], aE2: s.bevels[2] });

export function geometryOf(skins) {
  const list = (Array.isArray(skins) ? skins : [skins]).filter((s) => s && s.count), geometry = new BufferGeometry(), total = list.reduce((sum, s) => sum + s.count, 0);
  for (const [name, size, Type, unit] of LAYOUT) {
    const all = list.length === 1 ? fieldsOf(list[0])[name] : new Type(total * size);
    if (list.length !== 1) { let at = 0; for (const s of list) { all.set(fieldsOf(s)[name], at); at += s.count * size; } }
    geometry.setAttribute(name, new BufferAttribute(all, size, unit));
  }
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

// A copy of a skin moved by a Matrix4 (bolts, connectors and other small standard things).
export function moved(s, matrix) {
  const e = matrix.elements, position = new Float32Array(s.position.length);
  for (let k = 0; k < position.length; k += 3) {
    const x = s.position[k], y = s.position[k + 1], z = s.position[k + 2];
    position[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
    position[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    position[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  const l = [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])];
  const spin = (from) => {
    const to = new Int8Array(from.length);
    for (let k = 0; k < to.length; k += 4) {
      const x = from[k] / l[0], y = from[k + 1] / l[1], z = from[k + 2] / l[2];
      to[k] = e[0] * x + e[4] * y + e[8] * z; to[k + 1] = e[1] * x + e[5] * y + e[9] * z; to[k + 2] = e[2] * x + e[6] * y + e[10] * z;
    }
    return to;
  };
  return { ...s, position, normal: spin(s.normal), bevels: s.bevels.map(spin) };
}

// Skin from any three.js geometry, for the small standard shapes made in the client.
export function skinOf(geometry, options) {
  const g = geometry.index ? geometry : null, position = geometry.attributes.position, v = new Float32Array(position.array);
  const i = g ? new Uint32Array(g.index.array) : new Uint32Array(position.count).map((_, k) => k);
  return skin({ v, i, fresh: null }, { scale: 0.001, ...options });
}
