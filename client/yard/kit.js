// What the yard is made of: a few ways to make a shape with soft edges, and one surface for everything.
//
//   const s = new Shape();
//   s.block('paint', [0, 0, 1], [2, 1, 0.5]);            // surface, middle, size. Edges are rounded
//   s.slab('steel', [[0,0], [1,0], [1,1]], 0.02);        // an outline with a thickness
//   s.turn('steel', [[0.1, 0], [0.1, 0.4]]);             // a profile [radius, height] turned round Z
//   s.rod('dark', [0,0,0], [0,0,1], 0.05);
//   s.pipe('rubber', points, 0.02);
//   s.place([1, 0, 0], [0, 0, 90], (s) => …);            // everything inside is moved and turned
//   const mesh = new Mesh(s.geometry(), plain);
//
// Metres, Z up. A finish is put over it by exchanging SURFACES (what a name looks like) and `plain` (how it takes the light).
import {
  BufferAttribute, BufferGeometry, Color, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, ShapeUtils, Vector2, Vector3
} from 'three';
import { inHall } from './light.js';

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// colour, roughness, metalness, glow, 1 where the paint of the single object goes.
// The colours are those of the little workshop (look-lab/palette.js): the hall is its big brother
export const SURFACES = {
  paint: ['#ffffff', 0.38, 0, 0, 1],
  faded: ['#f0ece4', 0.55, 0, 0, 1],         // paint that has stood outside
  shell: ['#2c3a3b', 0.30, 0.25, 0, 0],      // the dark enamel of the steel hands
  duck: ['#79ad9d', 0.42, 0, 0, 0],          // machines
  linen: ['#e2ddd0', 0.42, 0, 0, 0],
  steel: ['#a9adb0', 0.32, 0.9, 0, 0],
  chrome: ['#dcdee0', 0.12, 1, 0, 0],
  mill: ['#70767a', 0.44, 0.6, 0, 0],
  dark: ['#33383c', 0.46, 0.2, 0, 0],
  frame: ['#2a5249', 0.5, 0, 0, 0],          // bottle green: columns, trusses, rails
  roof: ['#46544f', 0.85, 0, 0, 0],
  rust: ['#8a5a3c', 0.7, 0, 0, 0],
  rubber: ['#1b1c1e', 0.8, 0, 0, 0],
  hose: ['#1f2125', 0.45, 0, 0, 0],
  pad: ['#3a3d42', 0.88, 0, 0, 0],
  glass: ['#17262a', 0.07, 0.1, 0, 0],
  concrete: ['#a8aca2', 0.85, 0, 0, 0],
  yellow: ['#e09c22', 0.42, 0, 0, 0],
  red: ['#c8402a', 0.42, 0, 0, 0],
  orange: ['#c8402a', 0.42, 0, 0, 0],
  blue: ['#22586b', 0.38, 0, 0, 0],          // petrol
  brass: ['#c09a50', 0.30, 0.85, 0, 0],
  copper: ['#b0623f', 0.30, 0.9, 0, 0],
  wood: ['#c9a070', 0.66, 0, 0, 0],
  maple: ['#dcb886', 0.55, 0, 0, 0],
  wall: ['#cfc3ad', 0.9, 0, 0, 0],
  white: ['#ece6da', 0.55, 0, 0, 0],
  lamp: ['#fff2dc', 0.5, 0, 1, 0],
  tail: ['#8a1a12', 0.25, 0, 0, 0],
  head: ['#dfe6e8', 0.12, 0.3, 0, 0],
};

// --- making shapes -------------------------------------------------------------------------------------------------

const rgb = new Map();                       // surface name → [r, g, b] linear
const colourOf = (name) => {
  if (!rgb.has(name)) { const c = new Color(SURFACES[name][0]); rgb.set(name, [c.r, c.g, c.b]); }
  return rgb.get(name);
};
// X, then Y, then Z about fixed axes, as in the designs
const turnOf = ([x, y, z]) => new Quaternion().setFromEuler(new Euler(x * TAU / 360, y * TAU / 360, z * TAU / 360, 'ZYX'));
const ONE = new Vector3(1, 1, 1);

// Eight corners, three points each: flat faces that bend into each other over the edge, so a cheap box looks as if it were rounded
const BOX = (() => {
  const points = [], tris = [], at = (x, y, z, a) => (((x + 1) / 2) * 4 + (y + 1) + (z + 1) / 2) * 3 + a;
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let a = 0; a < 3; a++) points.push([x, y, z, a]);
  const out = (i, j, k) => {
    const n = [0, 0, 0];
    for (const q of [i, j, k]) n[points[q][3]] += points[q][points[q][3]];
    const p = [i, j, k].map((q) => points[q].slice(0, 3).map((s, a) => s * (a === points[q][3] ? 1 : 0.8)));
    const u = p[1].map((v, a) => v - p[0][a]), w = p[2].map((v, a) => v - p[0][a]);
    const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    tris.push(...(c[0] * n[0] + c[1] * n[1] + c[2] * n[2] > 0 ? [i, j, k] : [i, k, j]));
  };
  const quad = (a, b, c, d) => { out(a, b, c); out(a, c, d); };
  const corner = (axis, s, t, u, face) => {
    const v = [0, 0, 0];
    v[axis] = s;
    v[(axis + 1) % 3] = t;
    v[(axis + 2) % 3] = u;
    return at(...v, face);
  };
  for (let a = 0; a < 3; a++) {
    for (const s of [-1, 1]) quad(corner(a, s, -1, -1, a), corner(a, s, 1, -1, a), corner(a, s, 1, 1, a), corner(a, s, -1, 1, a));
    const b = (a + 1) % 3, c = (a + 2) % 3;
    for (const t of [-1, 1]) for (const u of [-1, 1]) quad(
      corner(a, -1, t, u, b), corner(a, 1, t, u, b), corner(a, 1, t, u, c), corner(a, -1, t, u, c)
    );
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) out(at(x, y, z, 0), at(x, y, z, 1), at(x, y, z, 2));
  return { points, tris };
})();

// Points on a smooth line through the given ones
export function along(points, n = 24) {
  const out = [], p = (i) => points[clamp(i, 0, points.length - 1)], last = points.length - 1;
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * last, i = Math.min(last - 1, Math.floor(t)), u = t - i, [a, b, c, d] = [
      p(i - 1), p(i), p(i + 1), p(i + 2)
    ];
    out.push(
      b.map(
        (_, x) => 0.5 * (
          2 * b[x] + (c[x] - a[x]) * u + (
            2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]
          ) * u * u + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * u ** 3
        )
      )
    );
  }
  return out;
}

export const circle = (r, n = 24, [x, y] = [0, 0], from = 0, to = TAU) => Array.from(
  { length: n },
  (_, k) => {
    const a = from + ((to - from) * k) / (to - from >= TAU - 1e-6 ? n : n - 1);
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  }
);
export const rect = (w, h, [x, y] = [0, 0]) => [
  [x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]
];

// An outline with its corners rounded: r for all, or a third number at a point for its own
export function rounded(points, r = 0.05, n = 4) {
  const out = [];
  points.forEach((p, i) => {
    const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length], own = p[2] ?? r;
    const u = [
      a[0] - p[0], a[1] - p[1]
    ], w = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lw = Math.hypot(...w), d = Math.min(
      own, lu * 0.48, lw * 0.48
    );
    if (d < 1e-5) { out.push([p[0], p[1]]); return; }
    const A = [p[0] + (u[0] / lu) * d, p[1] + (u[1] / lu) * d], B = [p[0] + (w[0] / lw) * d, p[1] + (w[1] / lw) * d];
    for (let k = 0; k <= n; k++) {
      const t = k / n, q = 1 - t;
      out.push([0, 1].map((x) => q * q * A[x] + 2 * q * t * p[x] + t * t * B[x]));
    }
  });
  return out;
}

const area = (o) => o.reduce((s, p, i) => { const q = o[(i + 1) % o.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

export class Shape {
  constructor() { this.v = []; this.n = []; this.c = []; this.s = []; this.i = []; this.frame = new Matrix4(); }

  place(at, rot, make, scale = 1) {
    const was = this.frame, size = Array.isArray(scale) ? new Vector3(...scale) : ONE.clone().multiplyScalar(scale);
    this.frame = was.clone().multiply(new Matrix4().compose(new Vector3(...at), turnOf(rot ?? [0, 0, 0]), size));
    make(this);
    this.frame = was;
    return this;
  }

  // Points and normals as flat lists, triangles that run counterclockwise seen from outside
  raw(surface, v, n, tris, matrix = null) {
    const m = matrix ? this.frame.clone().multiply(matrix) : this.frame, e = m.elements, base = this.v.length / 3, [
      , rough, metal, glow, paint
    ] = SURFACES[surface], c = colourOf(surface);
    const flipped = m.determinant() < 0, inv = m.clone().invert().transpose().elements;
    for (let k = 0; k < v.length; k += 3) {
      const [x, y, z] = [v[k], v[k + 1], v[k + 2]], [a, b, d] = [n[k], n[k + 1], n[k + 2]];
      this.v.push(
        e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]
      );
      const N = [
        inv[0] * a + inv[4] * b + inv[8] * d, inv[1] * a + inv[5] * b + inv[9] * d, inv[2] * a + inv[6] * b + inv[10] * d
      ], l = Math.hypot(...N) || 1;
      this.n.push(N[0] / l, N[1] / l, N[2] / l);
      this.c.push(...c);
      this.s.push(rough, metal, glow, paint);
    }
    for (let k = 0; k < tris.length; k += 3) this.i.push(
      base + tris[k], base + tris[k + (flipped ? 2 : 1)], base + tris[k + (flipped ? 1 : 2)]
    );
    return this;
  }

  block(surface, at, size, { bevel = 0.02, rot = null } = {}) {
    const h = size.map((s) => s / 2), b = Math.min(bevel, ...h.map((s) => s * 0.9)), v = [], n = [];
    for (const [x, y, z, a] of BOX.points) {
      const p = [x * (h[0] - b), y * (h[1] - b), z * (h[2] - b)], m = [0, 0, 0];
      p[a] = [x, y, z][a] * h[a];
      m[a] = [x, y, z][a];
      v.push(...p);
      n.push(...m);
    }
    return this.raw(surface, v, n, BOX.tris, new Matrix4().compose(new Vector3(...at), turnOf(rot ?? [0, 0, 0]), ONE));
  }

  // An outline (any corner may be sharp or round) from z 0 up to `thick`. Edges closer to straight than `crease` run smoothly into each other
  slab(surface, outline, thick, { at = [0, 0, 0], rot = null, bevel = 0.008, holes = [], crease = 0.7 } = {}) {
    const o = area(outline) < 0 ? [...outline].reverse() : outline, count = o.length, v = [], n = [], t = [], b = Math.min(bevel, thick * 0.45);
    const put = (p, z, m) => { v.push(p[0], p[1], z); n.push(...m); return v.length / 3 - 1; };
    const away = (p, q) => { const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d) || 1; return [d[1] / l, -d[0] / l, 0]; };
    const wall = (ring, side) => ring.map((p, i) => {
      const a = away(
        ring[(i + ring.length - 1) % ring.length], p
      ), c = away(
        p, ring[(i + 1) % ring.length]
      ), sum = [a[0] + c[0], a[1] + c[1]], l = Math.hypot(...sum) || 1, m = [
        sum[0] / l, sum[1] / l, 0
      ], dot = a[0] * c[0] + a[1] * c[1];
      const soft = dot > Math.cos(crease), long = Math.min(2.5, 1 / Math.max(0.3, Math.sqrt((1 + dot) / 2)));
      return { p, in: [p[0] - m[0] * b * long * side, p[1] - m[1] * b * long * side], before: soft ? m : a, after: soft ? m : c };
    });
    const ring = wall(o, 1), inner = ring.map((r) => r.in), caps = holes.map((h) => (area(h) > 0 ? [...h].reverse() : h));
    const all = [...inner, ...caps.flat()], faces = ShapeUtils.triangulateShape(
      inner.map((p) => new Vector2(...p)), caps.map((h) => h.map((p) => new Vector2(...p)))
    );
    const top = all.map((p) => put(p, thick, [0, 0, 1])), low = all.map((p) => put(p, 0, [0, 0, -1]));
    for (const [a, c, d] of faces) { t.push(top[a], top[c], top[d]); t.push(low[a], low[d], low[c]); }
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count, A = ring[i], B = ring[j], q = [
        put(A.p, b, A.after), put(B.p, b, B.before), put(B.p, thick - b, B.before), put(A.p, thick - b, A.after)
      ];
      t.push(
        q[0], q[1], q[2], q[0], q[2], q[3], q[3], q[2], top[j], q[3], top[j], top[i], low[i], low[j], q[1], low[i], q[1], q[0]
      );
    }
    for (const hole of caps) {
      const r = wall(hole, 1);
      r.forEach(
        (A, i) => {
          const B = r[(i + 1) % r.length], q = [
            put(A.p, 0, A.after), put(B.p, 0, B.before), put(B.p, thick, B.before), put(A.p, thick, A.after)
          ];
          t.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      );
    }
    return this.raw(surface, v, n, t, new Matrix4().compose(new Vector3(...at), turnOf(rot ?? [0, 0, 0]), ONE));
  }

  // [radius, height] from bottom to top, turned round Z. Where it bends more than 40° it keeps its edge
  turn(surface, profile, { at = [0, 0, 0], rot = null, seg = 24, matrix = null } = {}) {
    const v = [], n = [], t = [], N = [];
    for (let k = 0; k < profile.length - 1; k++) {
      const [a, b] = [profile[k], profile[k + 1]], d = [b[1] - a[1], a[0] - b[0]], l = Math.hypot(...d) || 1;
      N.push([d[0] / l, d[1] / l]);
    }
    const meet = (a, b) => {
      if (!a || !b || a[0] * b[0] + a[1] * b[1] < 0.77) return null;
      const s = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...s);
      return [s[0] / l, s[1] / l];
    };
    for (let k = 0; k < profile.length - 1; k++) {
      const base = v.length / 3, ends = [
        [profile[k], meet(N[k - 1], N[k]) ?? N[k]], [profile[k + 1], meet(N[k], N[k + 1]) ?? N[k]]
      ];
      for (const [[r, z], m] of ends) for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU, c = Math.cos(a), d = Math.sin(a);
        v.push(c * r, d * r, z);
        n.push(c * m[0], d * m[0], m[1]);
      }
      for (let s = 0; s < seg; s++) {
        const a = base + s, b = a + 1, c = a + seg + 1, d = c + 1;
        if (profile[k][0] > 1e-6) t.push(a, b, d);
        if (profile[k + 1][0] > 1e-6) t.push(a, d, c);
      }
    }
    return this.raw(surface, v, n, t, matrix ?? new Matrix4().compose(new Vector3(...at), turnOf(rot ?? [0, 0, 0]), ONE));
  }

  rod(surface, from, to, r, { r2 = r, seg = 12, bevel = 0.12, turn = 0 } = {}) {
    const a = new Vector3(...from), d = new Vector3(...to).sub(a), long = d.length(), b = Math.min(r * bevel, long * 0.3), q = new Quaternion().setFromUnitVectors(
      new Vector3(0, 0, 1), d.normalize()
    );
    if (turn) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turn));
    const profile = b > 1e-6 ? [
      [0, 0], [r - b, 0], [r, b], [r2, long - b], [r2 - b, long], [0, long]
    ] : [[0, 0], [r, 0], [r2, long], [0, long]];
    return this.turn(surface, profile, { seg, matrix: new Matrix4().compose(a, q, ONE) });
  }

  // round or square things bent along a line. `square`: half width of the other side
  pipe(surface, points, r, { seg = 8, ends = true } = {}) {
    const v = [], n = [], t = [], frames = framesAlong(points);
    frames.forEach(({ p, x, y }, k) => {
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU, m = [0, 1, 2].map((q) => x[q] * Math.cos(a) + y[q] * Math.sin(a));
        v.push(...p.map((q, i) => q + m[i] * r));
        n.push(...m);
      }
      if (k) for (let s = 0; s < seg; s++) {
        const a = (k - 1) * (seg + 1) + s, b = a + 1, c = a + seg + 1, d = c + 1;
        t.push(a, b, d, a, d, c);
      }
    });
    if (ends) for (const [k, s] of [[0, -1], [frames.length - 1, 1]]) {
      const f = frames[k], base = v.length / 3;
      for (let q = 0; q < seg; q++) {
        const a = (q / seg) * TAU;
        v.push(...f.p.map((c, i) => c + (f.x[i] * Math.cos(a) + f.y[i] * Math.sin(a)) * r));
        n.push(...f.z.map((c) => c * s));
      }
      for (let q = 1; q < seg - 1; q++) t.push(base, base + (s > 0 ? q : q + 1), base + (s > 0 ? q + 1 : q));
    }
    return this.raw(surface, v, n, t);
  }

  // A skin over rings of points, all with the same count: car bodies, cabs, finger shells. Edges sharper than `crease` stay
  skin(surface, rings, { crease = 0.55, caps = true, closed = true } = {}) {
    const m = rings[0].length, tris = [], p = rings.flat(), wide = closed ? m : m - 1;
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < wide; k++) {
      const a = r * m + k, b = r * m + ((k + 1) % m), c = a + m, d = b + m;
      tris.push([a, b, d], [a, d, c]);
    }
    if (caps) for (const [r, back] of [[0, true], [rings.length - 1, false]]) for (let k = 1; k < m - 1; k++) {
      const a = r * m, b = a + k, c = b + 1;
      tris.push(back ? [a, c, b] : [a, b, c]);
    }
    return this.facets(surface, p, tris, crease);
  }

  facets(surface, points, tris, crease = 0.55) {
    const normals = [], at = points.map(() => []), v = [], n = [], t = [], limit = Math.cos(crease);
    const key = new Map(), same = points.map(
      (p, i) => { const k = p.map((q) => Math.round(q * 2000)).join(); if (!key.has(k)) key.set(k, i); return key.get(k); }
    );
    tris.forEach((f, k) => {
      const [a, b, c] = f.map((i) => points[i]), u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]);
      const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...x);
      normals.push({ x, unit: x.map((q) => q / (l || 1)), l });
      for (const i of f) at[same[i]].push(k);
    });
    tris.forEach((f, k) => {
      const own = normals[k];
      if (own.l < 1e-10) return;
      for (const i of f) {
        const sum = [0, 0, 0];
        for (const q of at[same[i]]) {
          const o = normals[q];
          if (
            o.unit[0] * own.unit[0] + o.unit[1] * own.unit[1] + o.unit[2] * own.unit[2] > limit
          ) for (let a = 0; a < 3; a++) sum[a] += o.x[a];
        }
        const l = Math.hypot(...sum) || 1;
        v.push(...points[i]);
        n.push(...sum.map((q) => q / l));
        t.push(t.length);
      }
    });
    return this.raw(surface, v, n, t);
  }

  add(other) {
    const base = this.v.length / 3, e = this.frame, p = new Vector3();
    for (let k = 0; k < other.v.length; k += 3) {
      p.set(other.v[k], other.v[k + 1], other.v[k + 2]).applyMatrix4(e); this.v.push(p.x, p.y, p.z);
      p.set(other.n[k], other.n[k + 1], other.n[k + 2]).transformDirection(e); this.n.push(p.x, p.y, p.z);
    }
    for (const q of other.c) this.c.push(q);
    for (const q of other.s) this.s.push(q);
    for (const q of other.i) this.i.push(q + base);
    return this;
  }

  geometry() {
    const g = new BufferGeometry(), set = (name, list, size) => g.setAttribute(
      name, new BufferAttribute(new Float32Array(list), size)
    );
    set('position', this.v, 3); set('normal', this.n, 3); set('color', this.c, 3); set('surf', this.s, 4);
    g.setIndex(new BufferAttribute(this.v.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    return g;
  }

  mesh(material = plain, { cast = true, receive = true } = {}) {
    return Object.assign(new Mesh(this.geometry(), material), { castShadow: cast, receiveShadow: receive });
  }
}

export function framesAlong(points) {
  const minus = (a, b) => a.map((q, i) => q - b[i]), unit = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((q) => q / l);
  }, cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
  ];
  let x = null;
  return points.map((p, k) => {
    const z = unit(minus(points[Math.min(k + 1, points.length - 1)], points[Math.max(k - 1, 0)]));
    if (!x) x = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z));
    const y = unit(cross(z, x));
    x = unit(cross(y, z));
    return { p, x, y, z };
  });
}

// --- the one surface ---------------------------------------------------------------------------------------------

const MOTTLE = /* glsl */`
float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cloud(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

// Puts the numbers of each point and the light of the hall into three's own standard surface. A little unevenness, no dirt.
// colour, rough, head: more GLSL for a surface of its own
export function dress(material, { colour = '', rough = '', head = '', uniforms = {} } = {}) {
  material.userData.paint ??= { value: new Color('#ffffff') };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uPaint: material.userData.paint }, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 surf; varying vec4 vSurf; varying vec3 vOwn; uniform vec3 uPaint;
#ifdef USE_INSTANCING
attribute vec3 paint;
#endif`)
      .replace('#include <color_vertex>', `#include <color_vertex>
vSurf = surf; vOwn = position;
#ifdef USE_INSTANCING
vec3 own = paint;
vOwn += instanceMatrix[3].xyz * 0.37;
#else
vec3 own = uPaint;
#endif
vColor.rgb *= mix(vec3(1.0), own, surf.w);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vSurf; varying vec3 vOwn;\n${MOTTLE}\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float broad = cloud(vOwn * 1.7), fine = cloud(vOwn * 9.0), uneven = broad * 0.6 + fine * 0.4;
diffuseColor.rgb *= 1.0 + 0.09 * (uneven - 0.5) * (1.0 - vSurf.z);
${colour}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vSurf.x + (uneven - 0.5) * 0.12, 0.05, 1.0);\n${rough}`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;');
  };
  material.customProgramCacheKey = () => `yard|${head}|${colour}|${rough}`;
  return inHall(material);
}

export const plain = dress(new MeshStandardMaterial({ vertexColors: true }));

// For what stands in the house and not behind it: it is there at once (light.js, VEIL)
export const solid = dress(new MeshStandardMaterial({ vertexColors: true }));
solid.defines = { ...solid.defines, SOLID: 1 };

// The same surface with a paint colour of its own
export function painted(colour) {
  const m = dress(new MeshStandardMaterial({ vertexColors: true }));
  m.userData.paint = { value: new Color(colour) };
  return m;
}

// Many of the same: places = [{ at, rot (degrees), scale, paint }]
export function many(shape, places, { material = plain, cast = true, receive = true } = {}) {
  const geometry = shape.geometry ? shape.geometry() : shape, mesh = new InstancedMesh(
    geometry, material, places.length
  ), m = new Matrix4(), paint = new Float32Array(places.length * 3), c = new Color();
  places.forEach((p, k) => {
    const s = p.scale ?? 1;
    m.compose(new Vector3(...p.at), turnOf(p.rot ?? [0, 0, 0]), Array.isArray(s) ? new Vector3(...s) : new Vector3(s, s, s));
    mesh.setMatrixAt(k, m);
    c.set(p.paint ?? '#ffffff').toArray(paint, k * 3);
  });
  geometry.setAttribute('paint', new InstancedBufferAttribute(paint, 3));
  Object.assign(mesh, { castShadow: cast, receiveShadow: receive });
  mesh.computeBoundingSphere();
  return mesh;
}

export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
