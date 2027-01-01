// The real surface of a robot, for things that have to sit on it. No three, no wasm: the same code runs in the workshop and in the
// page.
//
//   new Skin({ v, i, fresh })     the triangles of one item, millimetres in the robot's frame at rest
//     .ray(o, d, far)             → { d, tri, p, n } the first triangle that faces the ray, or null
//     .touching(lo, hi)           numbers of the triangles whose boxes touch this box
//     .normal(tri)                [x, y, z]
//     .corners(tri)               the three smooth normals at its corners (smooth where it bends less than 33 degrees)
//   sight(items, target, way)     what somebody sees who looks at it from that side, as a map of cells: see Sight
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const { abs, max, min, floor, ceil, hypot } = Math;
const SMOOTH = Math.cos((33 * Math.PI) / 180), LEAF = 6;

export class Skin {
  constructor({ v, i, fresh = null }) {
    this.v = v; this.i = i; this.fresh = fresh; this.count = i.length / 3;
    this.normals = new Float32Array(this.count * 3); this.areas = new Float32Array(this.count);
    for (let t = 0; t < this.count; t++) {
      const a = i[t * 3] * 3, b = i[t * 3 + 1] * 3, c = i[t * 3 + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1],
        uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.sqrt(x * x + y * y + z * z);
      this.areas[t] = l / 2;
      if (l > 1e-9) { this.normals[t * 3] = x / l; this.normals[t * 3 + 1] = y / l; this.normals[t * 3 + 2] = z / l; }
    }
  }

  // most items are only looked at, never touched: their tree of boxes is planted when a ray asks for it
  get boxes() { if (!this.tree) this.plant(); return this.tree; }

  /** All of its surface, mm2: what paint is bought by */
  get area() { return this.whole ??= this.areas.reduce((sum, a) => sum + a, 0); }

  point(k) { return [this.v[k * 3], this.v[k * 3 + 1], this.v[k * 3 + 2]]; }
  points(t) { return [0, 1, 2].map((c) => this.point(this.i[t * 3 + c])); }
  normal(t) { return [this.normals[t * 3], this.normals[t * 3 + 1], this.normals[t * 3 + 2]]; }

  // A tree of boxes. nodes: first triangle and how many, or the number of its left child and -1
  plant() {
    const { count, v, i } = this, middle = new Float32Array(count * 3);
    for (let t = 0; t < count; t++)
      for (let j = 0; j < 3; j++) middle[t * 3 + j] = (v[i[t * 3] * 3 + j] + v[i[t * 3 + 1] * 3 + j] + v[i[t * 3 + 2] * 3 + j]) / 3;
    this.order = Uint32Array.from({ length: count }, (_, t) => t);
    this.tree = new Float32Array(max(1, 4 * count) * 6); this.nodes = new Int32Array(max(1, 4 * count) * 2); this.used = 1;
    this.divide(0, 0, count, middle);
  }

  divide(at, from, to, middle) {
    const { v, i, order } = this, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let k = from; k < to; k++) for (let c = 0; c < 3; c++) {
      const p = i[order[k] * 3 + c] * 3;
      for (let j = 0; j < 3; j++) { const x = v[p + j]; if (x < lo[j]) lo[j] = x; if (x > hi[j]) hi[j] = x; }
    }
    this.tree.set([...lo, ...hi], at * 6);
    if (to - from <= LEAF) { this.nodes[at * 2] = from; this.nodes[at * 2 + 1] = to - from; return; }
    const size = sub(hi, lo), axis = size.indexOf(max(...size)), half = (from + to) >> 1, left = this.used;
    order.subarray(from, to).sort((a, b) => middle[a * 3 + axis] - middle[b * 3 + axis]);
    this.used += 2; this.nodes[at * 2] = left; this.nodes[at * 2 + 1] = -1;
    this.divide(left, from, half, middle); this.divide(left + 1, half, to, middle);
  }

  touching(lo, hi) {
    const out = [], stack = [0], b = this.boxes;
    while (stack.length) {
      const at = stack.pop(), k = at * 6;
      if (b[k] > hi[0] || b[k + 1] > hi[1] || b[k + 2] > hi[2] || b[k + 3] < lo[0] || b[k + 4] < lo[1] || b[k + 5] < lo[2])
        continue;
      const first = this.nodes[at * 2], n = this.nodes[at * 2 + 1];
      if (n < 0) stack.push(first, first + 1); else for (let q = first; q < first + n; q++) out.push(this.order[q]);
    }
    return out;
  }

  ray(o, d, far = Infinity) {
    const stack = [0], b = this.boxes, inv = d.map((x) => 1 / (abs(x) < 1e-12 ? 1e-12 : x)); let best = far, tri = -1;
    while (stack.length) {
      const at = stack.pop(), k = at * 6; let near = 0, last = best;
      for (let j = 0; j < 3; j++) {
        const p = (b[k + j] - o[j]) * inv[j], q = (b[k + 3 + j] - o[j]) * inv[j];
        near = max(near, min(p, q));
        last = min(last, max(p, q));
      }
      if (near > last) continue;
      const first = this.nodes[at * 2], n = this.nodes[at * 2 + 1];
      if (n < 0) { stack.push(first, first + 1); continue; }
      for (let q = first; q < first + n; q++) {
        const t = this.order[q], hit = this.meets(t, o, d);
        if (hit > 1e-6 && hit < best) { best = hit; tri = t; }
      }
    }
    return tri < 0 ? null : { d: best, tri, p: add(o, d, best), n: this.normal(tri) };
  }

  meets(t, o, d) {                                            // Möller and Trumbore, only from outside
    const [a, b, c] = this.points(t), e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
    if (det < 1e-9) return -1;
    const s = sub(o, a), u = dot(s, h) / det; if (u < -1e-6 || u > 1.000001) return -1;
    const q = cross(s, e1), w = dot(d, q) / det; if (w < -1e-6 || u + w > 1.000001) return -1;
    return dot(e2, q) / det;
  }

  /** Smooth where the surface is round, crisp where it is not */
  corners(t) {
    this.around ??= this.neighbours();
    const n = this.normal(t);
    return [0, 1, 2].map((c) => {
      let sum = [0, 0, 0];
      for (const u of this.around.get(this.same[this.i[t * 3 + c]])) {
        const m = this.normal(u);
        if (dot(m, n) > SMOOTH) sum = add(sum, m, this.areas[u]);
      }
      return unit(sum);
    });
  }

  neighbours() {
    const { v, i, count } = this, places = new Map(), around = new Map(); this.same = new Uint32Array(v.length / 3);
    for (let k = 0; k < this.same.length; k++) {
      const key = `${Math.round(v[k * 3] * 200)},${Math.round(v[k * 3 + 1] * 200)},${Math.round(v[k * 3 + 2] * 200)}`;
      if (!places.has(key)) places.set(key, k);
      this.same[k] = places.get(key);
    }
    for (let t = 0; t < count; t++) for (let c = 0; c < 3; c++) {
      const p = this.same[i[t * 3 + c]]; if (around.has(p)) around.get(p).push(t); else around.set(p, [t]);
    }
    return around;
  }

  box() {
    if (this.room) return this.room;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], { v } = this;
    for (let k = 0; k < v.length; k += 3) for (let j = 0; j < 3; j++) {
      if (v[k + j] < lo[j]) lo[j] = v[k + j];
      if (v[k + j] > hi[j]) hi[j] = v[k + j];
    }
    return (this.room = { min: lo, max: hi });
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** For somebody who looks at that side of the robot: x to their right, y up. On top, up is towards the front of the robot */
export function axesOf(way) {
  const n = unit(way), up = abs(n[2]) > 0.75 ? [1, 0, 0] : [0, 0, 1], x = unit(cross(up, n));
  return { n, x, y: cross(n, x) };
}

/*
 * A picture of numbers: for every small square, how near the first surface is and whose it is.
 *   u, v     mm along the axes x and y, from the middle of the world
 *   depth    along n, the highest one wins; item: whose number; tri: which triangle
 */
export class Sight {
  /** items: [{ skin }], target: a Set of their numbers. margin: mm round it */
  constructor(items, target, way, { cells = 170, margin = 0 } = {}) {
    Object.assign(this, axesOf(way)); this.items = items; this.target = target;
    let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const k of target) for (const p of cornersOf(items[k].skin.box())) {
      const u = dot(p, this.x), v = dot(p, this.y);
      u0 = min(u0, u);
      v0 = min(v0, v);
      u1 = max(u1, u);
      v1 = max(v1, v);
    }
    this.cell = max(0.4, max(u1 - u0, v1 - v0) / cells); this.u0 = u0 - margin; this.v0 = v0 - margin;
    this.w = max(1, ceil((u1 - u0 + 2 * margin) / this.cell)); this.h = max(1, ceil((v1 - v0 + 2 * margin) / this.cell));
    const n = this.w * this.h;
    this.depth = new Float32Array(n).fill(-Infinity);
    this.item = new Int16Array(n).fill(-1);
    this.tri = new Int32Array(n).fill(-1);
    items.forEach((it, k) => { if (!it.hidden) this.paint(it.skin, k); });
    this.own = new Uint8Array(n);
    for (let k = 0; k < n; k++) if (target.has(this.item[k]) && this.facing(k) > 0.35) this.own[k] = 1;
  }

  paint(skin, item) {
    const { x, y, n, u0, v0, cell, w, h } = this, { v, i } = skin,
      box = cornersOf(skin.box()).map((p) => [(dot(p, x) - u0) / cell, (dot(p, y) - v0) / cell]);
    if (
      max(...box.map((p) => p[0])) < 0 || min(...box.map((p) => p[0])) > w || max(...box.map((p) => p[1])) < 0
        || min(...box.map((p) => p[1])) > h
    )
      return;
    const q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let t = 0; t < skin.count; t++) {
      if (skin.normals[t * 3] * n[0] + skin.normals[t * 3 + 1] * n[1] + skin.normals[t * 3 + 2] * n[2] < 0.01) continue;
      for (let c = 0; c < 3; c++) {
        const k = i[t * 3 + c] * 3, a = v[k], b = v[k + 1], d = v[k + 2], to = q[c];
        to[0] = (a * x[0] + b * x[1] + d * x[2] - u0) / cell;
        to[1] = (a * y[0] + b * y[1] + d * y[2] - v0) / cell;
        to[2] = a * n[0] + b * n[1] + d * n[2];
      }
      this.fill(q, item, t, w, h);
    }
  }

  fill([a, b, c], item, t, w, h) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (area < 1e-9) return;
    const x0 = max(0, floor(min(a[0], b[0], c[0]) - 0.5)), x1 = min(w - 1, ceil(max(a[0], b[0], c[0]) - 0.5));
    const y0 = max(0, floor(min(a[1], b[1], c[1]) - 0.5)), y1 = min(h - 1, ceil(max(a[1], b[1], c[1]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const f = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area,
        g = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area, e = 1 - f - g;
      if (f < -1e-6 || g < -1e-6 || e < -1e-6) continue;
      const d = f * a[2] + g * b[2] + e * c[2], k = y * w + x;
      if (d > this.depth[k]) { this.depth[k] = d; this.item[k] = item; this.tri[k] = t; }
    }
  }

  facing(k) { return this.item[k] < 0 ? 0 : dot(this.items[this.item[k]].skin.normal(this.tri[k]), this.n); }
  normal(k) { return this.items[this.item[k]].skin.normal(this.tri[k]); }
  uv(k) { return [this.u0 + ((k % this.w) + 0.5) * this.cell, this.v0 + (floor(k / this.w) + 0.5) * this.cell]; }
  at(u, v) {
    const x = floor((u - this.u0) / this.cell), y = floor((v - this.v0) / this.cell);
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : y * this.w + x;
  }
  point(k) { const [u, v] = this.uv(k); return this.world(u, v, this.depth[k]); }
  world(u, v, d) { return [0, 1, 2].map((j) => this.x[j] * u + this.y[j] * v + this.n[j] * d); }

  /**
   * What a foot can stand on when it stands on the target: the target, and whatever sits flush with it, like the end of an axle in its
   * nut. 1 for each such cell
   */
  flush() {
    if (this.level) return this.level;
    const { w, h, own, depth, item, items } = this, out = Uint8Array.from(own), R = 4;
    for (let k = 0; k < out.length; k++) {
      if (own[k] || item[k] < 0) continue;
      const x = k % w, y = floor(k / w), link = items[item[k]].link;
      near: for (let r = 1; r <= R; r++) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
        const a = x + dx, b = y + dy, q = b * w + a;
        if (a < 0 || b < 0 || a >= w || b >= h || !own[q]) continue;
        if (items[item[q]].link === link && Math.abs(depth[q] - depth[k]) < 2.5) out[k] = 1;
        break near;
      }
    }
    return (this.level = out);
  }

  /** How uneven it is under a foot w × h on a cell, mm: the furthest anything there stands out of the plane of its middle */
  bumps(k, wide, high) {
    const { w, h, x, y, n, cell, depth } = this, on = this.flush(), m = this.normal(k), up = max(0.2, dot(m, n)),
      sx = -dot(m, x) / up, sy = -dot(m, y) / up, cx = k % w, cy = floor(k / w), N = 7;
    let lo = 0, hi = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const du = wide * (i / (N - 1) - 0.5), dv = high * (j / (N - 1) - 0.5), a = Math.round(cx + du / cell), b = Math.round(cy + dv / cell), q = b * w + a;
      if (a < 0 || b < 0 || a >= w || b >= h || !(on[q] || depth[q] > depth[k])) continue;
      const d = depth[q] - depth[k] - sx * du - sy * dv;
      lo = min(lo, d); hi = max(hi, d);
    }
    return hi - lo;
  }

  /** How much of a field w × h (mm) round each cell lies on the target: 0..1, for all cells at once */
  support(wide, high) {
    const { w, h } = this, own = this.flush(), sum = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) { row += own[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = row + sum[y * (w + 1) + x + 1]; }
    }
    const rx = max(0, Math.round(wide / 2 / this.cell - 0.5)), ry = max(0, Math.round(high / 2 / this.cell - 0.5)),
      full = (2 * rx + 1) * (2 * ry + 1);
    return (k) => {
      const x = k % w, y = floor(k / w), x0 = max(0, x - rx), x1 = min(w, x + rx + 1), y0 = max(0, y - ry), y1 = min(h, y + ry + 1);
      return (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / full;
    };
  }

  /** mm² of the target that can be seen from here */
  area() { let n = 0; for (const x of this.own) n += x; return n * this.cell * this.cell; }

  /** The box round what can be seen of it: { u0, v0, u1, v1 } */
  extent() {
    if (this.seen) return this.seen;
    const { w, h, own } = this; let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (own[y * w + x]) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 < 0) return (this.seen = null);
    return (
      this.seen = {
        u0: this.u0 + x0 * this.cell, v0: this.v0 + y0 * this.cell, u1: this.u0 + (x1 + 1) * this.cell,
        v1: this.v0 + (y1 + 1) * this.cell
      }
    );
  }
}

const cornersOf = ({ min: a, max: b }) => [0, 1, 2, 3, 4, 5, 6, 7].map(
  (k) => [k & 1 ? b[0] : a[0], k & 2 ? b[1] : a[1], k & 4 ? b[2] : a[2]]
);
