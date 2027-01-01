// A small buffer into which the shapes of machines are drawn, as a lens sees them: for each pixel how near and which item.
//
//   picture = new Picture(w, h, degrees across)
//   picture.begin({ eye, rot })          rot: from the picture (right, down, ahead) to the world, 3 x 3
//   picture.draw(machine, items, skip)   by the convex pieces they collide with, which fill every hole under 30 mm
//   picture.outline(mesh)                → { at, near }: which pixels a shape (mm) covers by itself, exactly, and how near it is there.
//   picture.lay(item, outline)           For what never moves against the lens: worked out once, laid into every picture
//   picture.keepWhole()                  remembers what is in it now: what of that stays visible is asked by groups() and behind()
//   picture.groups(kindOf)               → [{ key, what, px, whole, x0, y0, x1, y1, m, stands, link }]
//   picture.behind(machine)              → { total, hidden, by }: how many pixels of it are covered, and mostly by which item

import { add, matMul, matVec, quatFromAxis, quatToMat, sub } from './world.js';

const NEAR = 0.0002;               // m: what is nearer than this lies behind the glass. A plate of 3 mm right in front of it has to be seen

export class Picture {
  constructor(w, h, fov) {
    Object.assign(this, { w, h, f: w / 2 / Math.tan(fov * Math.PI / 360) });
    this.near = new Float32Array(w * h);                     // 1 / distance ahead: larger is nearer, 0 is nothing
    this.id = new Int32Array(w * h);                         // number in this.list, -1 for floor, walls and air
    this.before = new Int32Array(w * h);
    this.list = [];
    this.corners = new Float64Array(3 * 256);
  }

  begin({ eye, rot }) {
    Object.assign(this, { eye, rot });
    this.near.fill(0);
    this.id.fill(-1);
    this.before.fill(-1);
    this.list.length = 0;
  }

  keepWhole() { this.before.set(this.id); }

  draw(machine, items, skip = null) {
    for (const item of items) {
      if (item !== skip && item.body && !item.body.gone && !item.def.sticker && item.hulls.length) this.drawItem(machine, item);
    }
  }

  /** Whether an item that has not moved from where it was built can be in the picture at all. */
  reaches(item) {
    const { rot: C, eye } = this;
    return item.hulls.some((hull) => {
      const d = sub(hull.centre, eye);
      return !this.beside([0, 1, 2].map((k) => C[k] * d[0] + C[3 + k] * d[1] + C[6 + k] * d[2]), hull.reach);
    });
  }

  // A ball that lies beside the picture or behind the lens
  beside([x, y, z], q) {
    const kx = this.w / 2 / this.f, ky = this.h / 2 / this.f;
    return z < NEAR - q || Math.abs(x) - q * Math.hypot(1, kx) > kx * z || Math.abs(y) - q * Math.hypot(1, ky) > ky * z;
  }

  outline({ v, i }) {
    const { rot: C, eye: e } = this, q = new Float64Array(v.length);
    for (let k = 0; k < v.length; k += 3) {
      const x = v[k] / 1000 - e[0], y = v[k + 1] / 1000 - e[1], z = v[k + 2] / 1000 - e[2];
      for (let j = 0; j < 3; j++) q[k + j] = C[j] * x + C[3 + j] * y + C[6 + j] * z;
    }
    const [a, b, c] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], put = (p, k) => { p[0] = q[3 * k]; p[1] = q[3 * k + 1]; p[2] = q[3 * k + 2]; };
    this.near.fill(0);
    this.id.fill(-1);
    for (let t = 0; t < i.length; t += 3) {
      put(a, i[t]); put(b, i[t + 1]); put(c, i[t + 2]);
      if (a[2] < NEAR && b[2] < NEAR && c[2] < NEAR) continue;
      // Faces that turn their back to the lens count too: whoever sees one stands inside the part, and there it is dark
      this.fan(a[2] < NEAR || b[2] < NEAR || c[2] < NEAR ? clipped([a, b, c]) : [a, b, c], 0);
    }
    const at = [];
    for (let k = 0; k < this.id.length; k++) if (this.id[k] === 0) at.push(k);
    return { at: Int32Array.from(at), near: Float32Array.from(at, (k) => this.near[k]) };
  }

  lay(item, { at, near }) {
    if (!at.length) return;
    const number = this.list.push(item) - 1;
    for (let k = 0; k < at.length; k++) if (near[k] > this.near[at[k]]) { this.near[at[k]] = near[k]; this.id[at[k]] = number; }
  }

  drawItem(machine, item) {
    const { body } = item, spin = machine.spinOf(item, body);
    let { rot, pos } = body;
    if (spin) {
      const turn = quatToMat(quatFromAxis(spin.axis, spin.angle));
      pos = add(pos, matVec(rot, sub(spin.at, matVec(turn, spin.at))));
      rot = matMul(rot, turn);
    }
    // From the frame the hulls are in to the picture's own: right, down, ahead
    const C = this.rot, d = sub(pos, this.eye), back = [C[0], C[3], C[6], C[1], C[4], C[7], C[2], C[5], C[8]];
    const R = matMul(back, rot), T = matVec(back, d);
    let number = -1;
    for (const hull of item.hulls) {
      if (this.beside(add(matVec(R, hull.centre), T), hull.reach)) continue;
      if (number < 0) number = this.list.push(item) - 1;
      this.drawHull(hull, R, T, number);
    }
  }

  drawHull(hull, R, T, number) {
    const p = hull.points, n = p.length / 3;
    if (this.corners.length < 3 * n) this.corners = new Float64Array(3 * n);
    const v = this.corners;
    let behind = 0;
    for (let i = 0; i < n; i++) {
      const X = p[3 * i], Y = p[3 * i + 1], Z = p[3 * i + 2];
      for (let k = 0; k < 3; k++) v[3 * i + k] = R[3 * k] * X + R[3 * k + 1] * Y + R[3 * k + 2] * Z + T[k];
      if (v[3 * i + 2] < NEAR) behind++;
    }
    if (behind === n) return;
    // The lens in the frame of the hull: only faces that look at it are drawn
    const e = [0, 1, 2].map((k) => -(R[k] * T[0] + R[3 + k] * T[1] + R[6 + k] * T[2]));
    for (const { plane, round } of facesOf(hull)) {
      if (plane[0] * e[0] + plane[1] * e[1] + plane[2] * e[2] <= plane[3]) continue;
      if (behind && round.some((i) => v[3 * i + 2] < NEAR)) this.fan(clipped(round.map((i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]])), number);
      else this.fan(round.map((i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]]), number);
    }
  }

  // A flat face with its corners in order round it: triangles from the first corner.
  fan(face, number) {
    const { w, h, f } = this, s = face.map(([x, y, z]) => [w / 2 + f * x / z, h / 2 + f * y / z, 1 / z]);
    for (let i = 2; i < s.length; i++) this.fill(s[0], s[i - 1], s[i], number);
  }

  fill([ax, ay, az], [bx, by, bz], [cx, cy, cz], number) {
    const { w, h, near, id } = this;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (x0 > x1 || y0 > y1 || Math.abs(area) < 1e-9) return;
    // Shares of the corners a and b at a pixel, and how they and 1 / distance change along a row
    const ux = (by - cy) / area, uy = (cx - bx) / area, vx = (cy - ay) / area, vy = (ax - cx) / area;
    const zx = ux * (az - cz) + vx * (bz - cz);
    for (let y = y0; y <= y1; y++) {
      const dx = x0 + 0.5 - cx, dy = y + 0.5 - cy;
      let u = ux * dx + uy * dy, v = vx * dx + vy * dy, z = cz + u * (az - cz) + v * (bz - cz), i = y * w + x0;
      for (let x = x0; x <= x1; x++, i++, u += ux, v += vx, z += zx) {
        if (u < 0 || v < 0 || u + v > 1 || z <= near[i]) continue;
        near[i] = z;
        id[i] = number;
      }
    }
  }

  /** A cracked lens: one half shows nothing any more. */
  halve(left) {
    const { w, h, id, near } = this;
    for (let y = 0; y < h; y++) for (let x = left ? 0 : w >> 1, to = left ? w >> 1 : w; x < to; x++) { id[y * w + x] = -1; near[y * w + x] = 0; }
  }

  /** kindOf(item) → [key, what, key, what …] or null: one pixel can belong to a robot and to its rotor. */
  groups(kindOf) {
    const { w, h, id, before, near, list } = this, found = new Map(), kinds = list.map(kindOf);
    const group = (key, what, item) => {
      let g = found.get(key);
      if (!g) found.set(key, g = { key, what, link: item.link, px: 0, whole: 0, x0: w, y0: h, x1: 0, y1: 0, foot: -1, depths: [] });
      return g;
    };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const was = before[i] < 0 ? null : kinds[before[i]], is = id[i] < 0 ? null : kinds[id[i]];
      for (let k = 0; was && k < was.length; k += 2) group(was[k], was[k + 1], list[before[i]]).whole++;
      for (let k = 0; is && k < is.length; k += 2) {
        const g = group(is[k], is[k + 1], list[id[i]]);
        g.px++;
        g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x + 1); g.y0 = Math.min(g.y0, y);
        if (y + 1 > g.y1) { g.y1 = y + 1; g.foot = i; }
        g.depths.push(near[i]);
      }
    }
    return [...found.values()].filter((g) => g.px).map(({ foot, depths, ...g }) => {
      depths.sort((a, b) => b - a);
      // Floor below its lowest pixel: that is where it stands. Something in front of it there, and nobody knows.
      return { ...g, m: 1 / depths[Math.floor(depths.length / 5)], stands: foot + w < w * h && id[foot + w] < 0 };
    });
  }

  behind(machine) {
    const tally = new Map();
    let total = 0, hidden = 0;
    for (let i = 0; i < this.id.length; i++) {
      if (this.before[i] < 0 || this.list[this.before[i]].machine !== machine) continue;
      total++;
      const now = this.id[i] < 0 ? null : this.list[this.id[i]];
      if (!now || (now.machine === machine && !now.off)) continue;
      hidden++;
      tally.set(now, (tally.get(now) ?? 0) + 1);
    }
    return { total, hidden, by: [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null };
  }
}

// What of a face lies in front of the lens.
function clipped(face) {
  const out = [];
  face.forEach((p, i) => {
    const q = face[(i + 1) % face.length];
    if (p[2] >= NEAR) out.push(p);
    if ((p[2] >= NEAR) === (q[2] >= NEAR)) return;
    const t = (NEAR - p[2]) / (q[2] - p[2]);
    out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]), NEAR]);
  });
  return out;
}

// The faces of a hull: its planes, and which of its points lie in each, in order round it. Planes that differ by less than a
// tenth of a degree have been put together (world.js), so a point may lie a little beside its plane.
const known = new WeakMap();
export function facesOf(hull) {
  if (known.has(hull)) return known.get(hull);
  const { points: p, planes, reach } = hull, faces = [], close = 1e-6 + 1.5e-3 * reach;
  for (let k = 0; k < planes.length; k += 4) {
    const plane = [planes[k], planes[k + 1], planes[k + 2], planes[k + 3]], [a, b, c, d] = plane, on = [];
    for (let i = 0; i < p.length / 3; i++) if (Math.abs(a * p[3 * i] + b * p[3 * i + 1] + c * p[3 * i + 2] - d) < close) on.push(i);
    if (on.length > 2) faces.push({ plane, round: around(on, p, [a, b, c]) });
  }
  known.set(hull, faces);
  return faces;
}

// The corners in order. A face may hold points that are none, from a round bite out of the part it belongs to: they are left out.
function around(on, p, n) {
  const x = [0, 1, 2].reduce((best, k) => (Math.abs(n[k]) < Math.abs(n[best]) ? k : best), 0);
  const across = (v) => { const s = v.reduce((sum, q, k) => sum + q * n[k], 0); return v.map((q, k) => q - s * n[k]); };
  const u = across([0, 1, 2].map((k) => (k === x ? 1 : 0))), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const flat = on.map((i) => [p[3 * i] * u[0] + p[3 * i + 1] * u[1] + p[3 * i + 2] * u[2], p[3 * i] * v[0] + p[3 * i + 1] * v[1] + p[3 * i + 2] * v[2], i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const left = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const half = (list) => { const out = []; for (const q of list) { while (out.length > 1 && left(out.at(-2), out.at(-1), q) <= 0) out.pop(); out.push(q); } out.pop(); return out; };
  return [...half(flat), ...half([...flat].reverse())].map(([, , i]) => i);
}
