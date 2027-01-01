// The modelling kit for display models. Everything in millimetres, in the component's own frame (core/catalog.js says which that is).
// The words are those of core/catalog/kit.js where they mean the same: prism, rod, tube, block, lathe, pipe, all along local Y unless told otherwise.
//
//   const k = new Kit({ level: 'near' | 'middle' });     k.near is true for the first
//   k.rod(5, 0, 20, 'steel');                            radius, from, to, what it is made of (stuff.js)
//   k.moves('spin', () => k.rod(…))                      what turns with the output shaft; 'slide' for a ram's rod, 'follow' for the driven half of a clutch
//   k.on({ at: [0, 9, 0], out: [0, 1, 0] }, () => …)     a frame on a surface: x right, y up, z out of it. Inside, things stand along z
//   const { groups, triangles } = k.finish();            index.js does this
//
// Stuff is a name, or [name, colour], or { stuff, colour, gloss, pattern, pitch, shade, edge }.
import { BufferAttribute, BufferGeometry } from 'three';
import { Earcut } from 'three/src/extras/Earcut.js';
import { INK } from './ink.js';
import { PATTERN, stuffOf } from './stuff.js';

const { PI, abs, atan2, ceil, cos, floor, hypot, max, min, round, sin, sqrt, tan } = Math;
const TAU = 2 * PI, RAD = PI / 180;
export const clamp = (x, lo = 0, hi = 1) => max(lo, min(hi, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The same numbers every time, for things nobody makes twice alike: hash(3) → 0..1 */
export const hash = (n) => { const x = sin(n * 127.1 + 311.7) * 43758.5453; return x - floor(x); };

// ---------------------------------------------------------------------------------------------------------------
// Outlines: lists of [x, y] that close by themselves

export const circle = (r, n = 32, cx = 0, cy = 0, phase = 0) => Array.from({ length: n },
  (_, i) => [cx + r * cos(phase + (TAU * i) / n), cy + r * sin(phase + (TAU * i) / n)]);
export const rect = (w, h, cx = 0, cy = 0) => [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2]];
export const hex = (acrossFlats, cx = 0, cy = 0, phase = 0) => circle(acrossFlats / sqrt(3), 6, cx, cy, phase);
/** A slot with round ends, `long` from end to end */
export const slot = (long, wide, cx = 0, cy = 0, turn = 0, n = 8) => {
  const r = wide / 2, d = max(0, long / 2 - r), [c, s] = [cos(turn), sin(turn)], out = [];
  for (const side of [1, -1]) for (let i = 0; i <= n; i++) {
    const a = -PI / 2 + (PI * i) / n, x = side * (d + r * cos(a)), y = side * r * sin(a);
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
};
/** A slice of a ring, between two angles (radians) and two radii: openings between spokes */
export const sector = (ro, ri, from, to, n = 10) => {
  const out = []; for (let i = 0; i <= n; i++) { const a = mix(from, to, i / n); out.push([ro * cos(a), ro * sin(a)]); }
  for (let i = n; i >= 0; i--) { const a = mix(from, to, i / n); out.push([ri * cos(a), ri * sin(a)]); }
  return out;
};
/** Openings that leave `count` straight spokes of an even width between two radii */
export const openings = (count, ro, ri, spoke, n = 10, phase = 0) => Array.from({ length: count }, (_, i) => {
  const mid = phase + (TAU * (i + 0.5)) / count, half = PI / count, go = half - Math.asin(min(0.95, spoke / 2 / ro)),
    gi = half - Math.asin(min(0.95, spoke / 2 / ri)), out = [];
  for (let j = 0; j <= n; j++) { const a = mid - go + (2 * go * j) / n; out.push([ro * cos(a), ro * sin(a)]); }
  for (let j = n; j >= 0; j--) { const a = mid - gi + (2 * gi * j) / n; out.push([ri * cos(a), ri * sin(a)]); }
  return out;
});
/** Places on a circle: [[x, y, angle], …] */
export const spread = (n, r, phase = 0) => Array.from({ length: n }, (_, i) => {
  const a = phase + (TAU * i) / n; return [r * cos(a), r * sin(a), a];
});
/** A shaft with one flat ground on it, on the +v side */
export const dShape = (r, flat = 0.8, n = 32) => {
  const a = Math.asin(flat), out = [];
  for (let i = 0; i <= n; i++) { const t = PI - a + ((PI + 2 * a) * i) / n; out.push([r * cos(t), r * sin(t)]); } return out;
};
/** Internal or external splines or serrations: n teeth between two radii */
export const splines = (n, ro, ri, share = 0.5) => Array.from({ length: n }, (_, i) => {
  const a = (TAU * i) / n, h = (PI / n) * share, g = (PI / n) * (share + 0.18);
  return [[ri, a - g], [ro, a - h], [ro, a + h], [ri, a + g]].map(([r, t]) => [r * cos(t), r * sin(t)]);
}).flat();

/** The middle of an outline that is a circle, or null */
function roundOf(p) {
  if (p.length < 12) return null; let x = 0, y = 0; for (const q of p) { x += q[0] / p.length; y += q[1] / p.length; }
  const r = hypot(p[0][0] - x, p[0][1] - y); return p.every((q) => abs(hypot(q[0] - x, q[1] - y) - r) < r * 0.02) ? [x, y] : null;
}
const areaOf = (p) => {
  let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2;
};

/*
 * Walks an outline and says where its corners of the model go and which way they face: smooth where it bends gently, with a small
 * round or a crisp edge where it does not. A point may carry its own radius as a third number.
 * One step of a round is enough for a bevel: its two ends take the directions of the faces beside it, so light runs round it.
 */
function rimOf(points, { corner = 0, crease = 32, open = false, wear = false, fine = 1 }) {
  const p = []; for (const q of points) if (!p.length || hypot(q[0] - p.at(-1)[0], q[1] - p.at(-1)[1]) > 1e-5) p.push(q);
  if (!open && p.length > 2 && hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < 1e-5) p.pop();
  const n = p.length, out = { x: [], y: [], nx: [], ny: [], s: [], edge: [], count: 0 }, limit = cos(crease * RAD);
  let s = 0, px = 0, py = 0;
  const put = (x, y, nx, ny, edge = 0) => {
    if (out.count) s += hypot(x - px, y - py);
    px = x; py = y; out.x.push(x); out.y.push(y); out.nx.push(nx); out.ny.push(ny); out.s.push(s); out.edge.push(edge); out.count++;
  };
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n]; let [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const l0 = hypot(ux, uy) || 1, l1 = hypot(vx, vy) || 1; ux /= l0; uy /= l0; vx /= l1; vy /= l1;
    if (open && i === 0) { put(b[0], b[1], vy, -vx); continue; }
    if (open && i === n - 1) { put(b[0], b[1], uy, -ux); continue; }
    const straight = ux * vx + uy * vy, r = b[2] ?? corner;
    if (straight > limit && b[2] === undefined) {
      const nx = uy + vy, ny = -ux - vx, l = hypot(nx, ny) || 1; put(b[0], b[1], nx / l, ny / l); continue;
    }
    if (!(r > 0)) { put(b[0], b[1], uy, -ux); put(b[0], b[1], vy, -vx); continue; }
    const turn = atan2(ux * vy - uy * vx, straight), half = tan(abs(turn) / 2), back = min(r * half, 0.46 * l0, 0.46 * l1),
      R = back / (half || 1), out_ = turn > 0 ? 1 : -1;
    const steps = max(wear && out_ > 0 ? 2 : 1, R > 0.5 ? min(9, ceil((abs(turn) / 0.36) * fine * min(1.6, 0.7 + R / 10))) : 1),
      cx = b[0] - ux * back - uy * R * out_, cy = b[1] - uy * back + ux * R * out_, from = atan2(-ux, uy);
    for (let j = 0; j <= steps; j++) {
      const t = from + (turn * j) / steps, nx = cos(t), ny = sin(t);
      // a wide round is not an edge that anything rubs
      put(cx + nx * R * out_, cy + ny * R * out_, nx, ny, wear && out_ > 0 && j > 0 && j < steps ? min(1, 0.55 / R) : 0);
    }
  }
  if (!open) { s += hypot(out.x[0] - px, out.y[0] - py); out.total = s; }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Corners and triangles

class Pile {
  constructor(room = 512) {
    this.n = 0; this.t = 0; this.room = room; this.roomT = room * 3;
    this.pos = new Float32Array(room * 3); this.nrm = new Float32Array(room * 3); this.uv = new Float32Array(room * 2);
    this.grain = new Int8Array(room * 4);
    this.kind = new Uint8Array(room * 4);
    this.tint = new Uint8Array(room * 4);
    this.idx = new Uint32Array(this.roomT);
  }

  need(n, t) {
    if (this.n + n > this.room) {
      while (this.n + n > this.room) this.room *= 2;
      for (const [name, size] of [['pos', 3], ['nrm', 3], ['uv', 2], ['grain', 4], ['kind', 4], ['tint', 4]]) {
        const more = new this[name].constructor(this.room * size); more.set(this[name]); this[name] = more;
      }
    }
    if (this.t + t * 3 > this.roomT) {
      while (this.t + t * 3 > this.roomT) this.roomT *= 2; const more = new Uint32Array(this.roomT); more.set(this.idx); this.idx = more;
    }
  }
}

const spare = [];                                            // piles to be used again: making them larger costs more than filling them
// Columns X, Y, Z and the origin
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const times = (a, b) => {                                    // a after b
  const o = new Array(12);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]
    + (c === 3 ? a[9 + r] : 0);
  return o;
};
// (u, v, along) → x, y, z
const AXES = { y: [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0], x: [0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0], z: IDENTITY };
const flips = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[3] * (m[1] * m[8] - m[2] * m[7]) + m[6] * (m[1] * m[5] - m[2] * m[4]) < 0;

const stamps = new Map();

export class Kit {
  /** colour: what the owner of the robot had it painted, or null. mirrored: the part stands in a mirrored machine, so print is turned to be read */
  constructor({ level = 'near', colour = null, mirrored = false } = {}) {
    this.level = level; this.near = level === 'near'; this.colour = colour; this.mirrored = mirrored;
    this.m = IDENTITY; this.flip = false; this.axis = 'y'; this.moving = null; this.dark = 1;
    this.piles = new Map(); this.pens = new Map();
  }

  // ---- where, and which piece

  /** A frame of its own: `at`, `out` (its z) and `up` (its y, as nearly as can be), turned by `turn` degrees about z */
  on({ at = [0, 0, 0], out = [0, 0, 1], up = null, turn = 0 }, draw) {
    const z = unit(out), hint = up ?? (abs(z[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]); let x = unit(cross(hint, z)), y = cross(z, x);
    if (turn) {
      const [c, s] = [cos(turn * RAD), sin(turn * RAD)]; [x, y] = [add(x.map((v) => v * c), y, s), add(y.map((v) => v * c), x, -s)];
    }
    return this.within([...x, ...y, ...z, ...at], draw, 'z');
  }

  move(x, y, z, draw) { return this.within([1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z], draw); }

  /** Turned by degrees about x, y or z */
  turned(axis, degrees, draw) {
    const c = cos(degrees * RAD), s = sin(degrees * RAD);
    return this.within({ x: [1, 0, 0, 0, c, s, 0, -s, c, 0, 0, 0], y: [c, 0, -s, 0, 1, 0, s, 0, c, 0, 0, 0],
      z: [c, s, 0, -s, c, 0, 0, 0, 1, 0, 0, 0] }[axis], draw);
  }

  scaled(x, y, z, draw) { return this.within([x, 0, 0, 0, y, 0, 0, 0, z, 0, 0, 0], draw); }

  /** draw(i) `count` times round the local axis (y, or z inside on()). The angle runs from u to v as in circle() */
  around(count, draw, { from = 0, axis = this.axis } = {}) {
    for (let i = 0; i < count; i++) { const a = (from + (360 * i) / count) * (axis === 'y' ? -1 : 1); this.turned(axis, a, () => draw(i)); }
  }

  within(matrix, draw, axis = this.axis) {
    const was = [this.m, this.flip, this.axis];
    this.m = times(this.m, matrix); this.flip = flips(this.m); this.axis = axis;
    try { return draw(this); } finally { [this.m, this.flip, this.axis] = was; }
  }

  moves(kind, draw) { const was = this.moving; this.moving = kind; try { return draw(this); } finally { this.moving = was; } }

  /** Everything drawn inside is darker by this factor: deep places the kit cannot see are deep */
  shade(factor, draw) { const was = this.dark; this.dark *= factor; try { return draw(this); } finally { this.dark = was; } }

  /** near: this many, otherwise that many */
  fine(near, middle) { return this.near ? near : middle; }

  /** How many sides a round of this radius needs */
  round(r) {
    const error = this.near ? 0.014 + r * 0.0004 : 0.16 + r * 0.004;
    return clamp(2 * ceil((PI / Math.acos(max(0.2, 1 - error / max(r, 0.05)))) / 2), this.near ? 10 : 6, this.near ? 96 : 32);
  }

  // ---- corners

  pen(stuff) {
    if (typeof stuff === 'object' && !Array.isArray(stuff) && stuff.made) return stuff;
    const key = typeof stuff === 'string' ? stuff : JSON.stringify(stuff);
    if (!this.pens.has(key)) {
      const o = typeof stuff === 'string' ? { stuff } : Array.isArray(stuff) ? { stuff: stuff[0], colour: stuff[1] } : stuff,
        { id, tint, row } = stuffOf(o.stuff, o.colour);
      this.pens.set(key, { made: true, id, tint, pattern: PATTERN[o.pattern ?? 'none'], pitch: o.pitch ?? 1,
        gloss: round(clamp(o.gloss ?? 0, -1, 1) * 127), shade: o.shade ?? 1, edge: o.edge ?? 0,
        param: round(clamp(o.param ?? (o.stuff === 'clear' ? 0.16 : 0.5)) * 255),
        wears: !!row.worn, metal: row.metal > 0.5 && row.aniso >= 0.25, clear: o.stuff === 'clear' || o.stuff === 'lens' });
    }
    return this.pens.get(key);
  }

  start(stuff, n, t) {
    const pen = this.pen(stuff), key = `${this.moving ?? ''}|${pen.clear ? 'clear' : ''}`;
    let pile = this.piles.get(key); if (!pile) this.piles.set(key, (pile = spare.pop() ?? new Pile()));
    pile.need(n, t); this.pile = pile; this.now = pen; return pen;
  }

  // position, normal, uv (mm), grain, how much of an edge it is. Everything in the frame that is in force
  corner(x, y, z, nx, ny, nz, u, v, gx, gy, gz, edge = 0) {
    const { pile: p, m, now } = this, n = p.n++, a = n * 3, b = n * 4;
    p.pos[a] = m[0] * x + m[3] * y + m[6] * z + m[9];
    p.pos[a + 1] = m[1] * x + m[4] * y + m[7] * z + m[10];
    p.pos[a + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
    p.nrm[a] = m[0] * nx + m[3] * ny + m[6] * nz;
    p.nrm[a + 1] = m[1] * nx + m[4] * ny + m[7] * nz;
    p.nrm[a + 2] = m[2] * nx + m[5] * ny + m[8] * nz;
    p.uv[n * 2] = u; p.uv[n * 2 + 1] = v;
    p.grain[b] = (m[0] * gx + m[3] * gy + m[6] * gz) * 127;
    p.grain[b + 1] = (m[1] * gx + m[4] * gy + m[7] * gz) * 127;
    p.grain[b + 2] = (m[2] * gx + m[5] * gy + m[8] * gz) * 127;
    p.grain[b + 3] = now.gloss;
    p.kind[b] = now.id; p.kind[b + 1] = now.pattern; p.kind[b + 2] = 255 * now.shade * this.dark; p.kind[b + 3] = 255 * max(edge, now.edge);
    p.tint[b] = now.tint[0]; p.tint[b + 1] = now.tint[1]; p.tint[b + 2] = now.tint[2]; p.tint[b + 3] = now.param;
    return n;
  }

  tri(a, b, c) {
    const { pile: p } = this;
    p.idx[p.t++] = a;
    if (this.flip) { p.idx[p.t++] = c; p.idx[p.t++] = b; } else { p.idx[p.t++] = b; p.idx[p.t++] = c; }
  }

  /** uv of a surface whose grain runs one way and which is `long` round, in the units its pattern wants */
  scales(pen, around = 0) {
    const { pattern, pitch } = pen;
    if (pattern === PATTERN.knurl || pattern === PATTERN.braid) {
      const n = around ? max(4, round(around / pitch)) : 0; return [n ? n / around : 1 / pitch, 1 / pitch];
    }
    if (pattern === PATTERN.strands || pattern === PATTERN.thread || pattern === PATTERN.sheets || pattern === PATTERN.layers) return [1,
      1 / pitch];
    return [1, 1];
  }

  // ---- shapes

  /*
   * Turned: profile = [[radius, along, fillet?], …] from one end of the axis to the other, or closed: true for a ring.
   *   bevel: round on every corner that has no fillet of its own · u, v: where the axis stands · from, to: degrees, for part of a turn
   *   inside: the material is outside the line, as for a bore
   */
  lathe(profile, stuff, { axis = this.axis, u = 0, v = 0, bevel, n, closed = false, from = 0, to = 360, crease, caps = true,
    inside = false } = {}) {
    const pen = this.pen(stuff), full = to - from >= 359.99, most = max(...profile.map((p) => p[0])),
      sides = max(3, round((n ?? this.round(most)) * (full ? 1 : (to - from) / 360)) + (full ? 0 : 1));
    const line = closed ? profile : [[0, profile[0][1]], ...profile, [0, profile.at(-1)[1]]],
      way = (areaOf(line) < 0) !== inside ? [...profile].reverse() : profile;
    const rim = rimOf(way, { corner: this.small(bevel ?? 0.2), open: !closed, wear: this.near && pen.wears, crease,
      fine: this.near ? 1 : 0.5 }), rows = rim.count + (closed ? 1 : 0);
    this.start(pen, (sides + 1) * rows + (full ? 0 : rows * 2), sides * rows * 2 + rows * 2);
    const place = (m) => this.within(times([1, 0, 0, 0, 1, 0, 0, 0, 1, ...{ y: [u, 0, v], x: [0, u, v], z: [u, v, 0] }[axis]],
      AXES[axis]), m);
    place(() => {
      const [su, sv] = this.scales(pen, TAU * most), ring = [];
      for (let j = 0; j < rows; j++) {
        const q = j % rim.count, r = rim.x[q], h = rim.y[q], along = (j === rim.count ? rim.total : rim.s[q]) * sv, first = this.pile.n;
        for (let i = 0; i <= sides; i++) {
          const a = (from + ((to - from) * i) / sides) * RAD, c = full && i === sides ? 1 : cos(a), s = full && i === sides ? 0 : sin(a);
          this.corner(r * c, r * s, h, rim.nx[q] * c, rim.nx[q] * s, rim.ny[q], a * most * su, along, -s, c, 0, rim.edge[q]);
        }
        ring.push(first);
      }
      for (let j = 0; j + 1 < rows; j++) {
        const q = j % rim.count, w = (j + 1) % rim.count, low = rim.x[q] < 1e-6, high = rim.x[w] < 1e-6;
        if ((low && high) || hypot(rim.x[q] - rim.x[w], rim.y[q] - rim.y[w]) < 1e-6) continue;
        for (let i = 0; i < sides; i++) {
          const a = ring[j] + i, b = ring[j + 1] + i;
          if (!low) this.tri(a, a + 1, b + (high ? 0 : 1)); if (!high) this.tri(a, b + 1, b);
        }
      }
      if (!full && caps) for (const [angle, way_] of [[from, -1], [to, 1]]) {
        const [c, s] = [cos(angle * RAD), sin(angle * RAD)], first = this.pile.n, flat = [];
        for (let q = 0; q < rim.count; q++) {
          flat.push(rim.x[q], rim.y[q]);
          this.corner(rim.x[q] * c, rim.x[q] * s, rim.y[q], -s * way_, c * way_, 0, rim.x[q], rim.y[q], c, s, 0);
        }
        const t = Earcut.triangulate(flat); this.pile.need(0, t.length / 3);
        for (let k = 0; k < t.length; k += 3) if (way_ < 0) this.tri(first + t[k], first + t[k + 1], first + t[k + 2]);
        else this.tri(first + t[k], first + t[k + 2], first + t[k + 1]);
      }
    });
  }

  rod(r, a, b, stuff, { ends = [true, true], ...more } = {}) {
    this.lathe([...(ends[0] ? [[0, a]] : []), [r, a, ...(ends[0] ? [] : [0])], [r, b, ...(ends[1] ? [] : [0])],
      ...(ends[1] ? [[0, b]] : [])], stuff, more);
  }
  cone(ra, rb, a, b, stuff, more) { this.lathe([[0, a], [ra, a], [rb, b], [0, b]], stuff, more); }
  tube(ro, ri, a, b, stuff, more) { this.lathe([[ri, a], [ro, a], [ro, b], [ri, b]], stuff, { closed: true, ...more }); }
  ball(r, at, stuff, { n } = {}) {
    const rows = n ? ceil(n / 2) : this.near ? clamp(round(4 + r * 1.2), 5, 16) : 4;
    this.move(...at, () => this.lathe(Array.from({ length: rows + 1 }, (_, i) => [r * sin((PI * i) / rows), -r * cos((PI * i) / rows)]),
      stuff, { crease: 80, n: n ?? (this.near ? rows * 2 : 8) }));
  }

  small(bevel) { return this.near ? bevel : bevel >= 0.8 ? bevel : 0; }       // from further off nobody sees a bevel of 0.2 mm

  /*
   * An outline pushed along an axis. outlines: one, or [outside, hole, hole, …]
   *   bevel: on the two rims, or [at a, at b] · corner: round on the outline's own corners (0: as sharp as the bevel is wide) · caps: [at a, at b]
   *   grain: 'around' (milled, turned, stacked) or 'along' (drawn, extruded) · face: 'turned' (tool marks round the middle; a round outline gets
   *   them by itself), 'milled' · twist: degrees over the length, in `steps`
   */
  prism(outlines, a, b, stuff, { axis = this.axis, bevel = 0.2, corner, crease, caps = [true, true], grain = 'around', face = 'auto',
    twist = 0, steps = twist ? 12 : 1, taper = 1 } = {}) {
    const pen = this.pen(stuff), loops = typeof outlines[0][0] === 'number' ? [outlines] : outlines,
      [wa, wb] = [bevel].flat().concat(bevel).map((w, i) => (caps[i] ? min(this.small(w), (b - a) * 0.42) : 0)), wide = max(wa, wb);
    const rims = loops.map((loop, i) => rimOf(areaOf(loop) * (i ? -1 : 1) < 0 ? [...loop].reverse() : loop,
      { corner: max(wide, this.small(corner ?? wide)), crease, wear: this.near && pen.wears, fine: this.near ? 1 : 0.5 }));
    // rows up the wall: [in from the wall, along, how much it faces along the axis, edge]
    const bevelled = wide > 0, middle = this.near && pen.wears, wall = [];
    if (wa) wall.push([wa, a, -1, 0], ...(middle ? [[wa * 0.3, a + wa * 0.3, -0.707, min(1, 0.5 / wa)]] : []));
    for (let j = 0; j <= steps; j++) wall.push([0, mix(a + wa, b - wb, j / steps), 0, 0]);
    if (wb) wall.push(...(middle ? [[wb * 0.3, b - wb * 0.3, 0.707, min(1, 0.5 / wb)]] : []), [wb, b, 1, 0]);
    const total = rims.reduce((sum, r) => sum + r.count + 1, 0);
    this.start(pen, total * (wall.length + 2), total * (wall.length - 1) * 2 + total * 2 + loops.length * 8);
    this.within(AXES[axis], () => {
      const at = (h) => {
        const t = (h - a) / (b - a || 1), k = 1 + (taper - 1) * t, w = twist * RAD * t; return [k * cos(w), k * sin(w)];
      };
      for (const rim of rims) {
        const [su, sv] = this.scales(pen, rim.total), first = this.pile.n, across = rim.count + 1;
        for (const [inn, h, way, edge] of wall) {
          const [c, s] = at(h), flat = sqrt(1 - way * way);
          for (let i = 0; i < across; i++) {
            const q = i % rim.count, nx = rim.nx[q], ny = rim.ny[q], x = rim.x[q] - nx * inn, y = rim.y[q] - ny * inn,
              along = i === rim.count ? rim.total : rim.s[q], X = nx * flat, Y = ny * flat;
            const uv = grain === 'along' ? [h * su, along * sv, 0, 0, 1] : [along * su, h * sv, -(ny * c + nx * s), nx * c - ny * s, 0];
            this.corner(x * c - y * s, x * s + y * c, h, X * c - Y * s, X * s + Y * c, way, ...uv, max(edge, rim.edge[q] * (way ? 0 : 1)));
          }
        }
        for (let j = 0; j + 1 < wall.length; j++) for (let i = 0; i < rim.count; i++) {
          const k = first + j * across + i, w = (i + 1) % rim.count;
          if (!bevelled && abs(rim.x[i] - rim.x[w]) + abs(rim.y[i] - rim.y[w]) < 1e-6) continue;
          this.tri(k, k + 1, k + across + 1); this.tri(k, k + across + 1, k + across);
        }
      }
      if (!caps[0] && !caps[1]) return;
      const holes = [], faceOf = (w) => {
        const flat = [];
        holes.length = 0;
        rims.forEach((rim, n) => {
          if (n) holes.push(flat.length / 2);
          for (let q = 0; q < rim.count; q++) flat.push(rim.x[q] - rim.nx[q] * w, rim.y[q] - rim.ny[q] * w);
        });
        return [flat, Earcut.triangulate(flat, holes)];
      };
      const faces = [caps[0] ? faceOf(wa) : null, null]; faces[1] = caps[1] ? (caps[0] && wa === wb ? faces[0] : faceOf(wb)) : null;
      const middle_ = face === 'auto' ? roundOf(loops[0]) : face === 'turned' ? [0, 0] : null, turned = middle_ && !pen.pattern && pen.metal,
        [ox, oy] = turned ? middle_ : [0, 0];
      if (turned) this.now = { ...pen, pattern: PATTERN.turned };
      for (const side of [0, 1]) {
        if (!caps[side]) continue;
        const [flat, t] = faces[side], h = side ? b : a, [c, s] = at(h), first = this.pile.n; this.pile.need(flat.length / 2, t.length / 3);
        for (let q = 0; q < flat.length; q += 2) {
          const x = flat[q] * c - flat[q + 1] * s, y = flat[q] * s + flat[q + 1] * c;
          this.corner(x, y, h, 0, 0, side ? 1 : -1, x - ox, y - oy, 1, 0, 0);
        }
        for (let q = 0; q < t.length; q += 3) if (side) this.tri(first + t[q], first + t[q + 1], first + t[q + 2]);
        else this.tri(first + t[q], first + t[q + 2], first + t[q + 1]);
      }
    });
  }

  /** A box from corner to corner. corner: radius of the four edges along `axis`; bevel: of the other eight */
  block(lo, hi, stuff, { axis = 'z', bevel = 0.25, corner = bevel, ...more } = {}) {
    const [i, j, k] = { x: [1, 2, 0], y: [0, 2, 1], z: [0, 1, 2] }[axis], tight = min(hi[i] - lo[i], hi[j] - lo[j]) * 0.49;
    this.prism(rect(hi[i] - lo[i], hi[j] - lo[j], (hi[i] + lo[i]) / 2, (hi[j] + lo[j]) / 2), lo[k], hi[k], stuff,
      { axis, bevel: min(bevel, tight), corner: max(this.small(min(bevel, tight)), min(corner, tight)), ...more });
  }

  /*
   * Something with an even section along a path of [x, y, z]. section: an outline seen along the path, its y towards `up`.
   *   up: one direction, or a list with one for every point (then smooth: false)
   *   smooth: draw a curve through the points · step: mm between its corners · ends: 'flat' | 'round' | 'none', or one for each end
   *   size(t): thickness along the way, 0..1 → 1 · strands: with that pattern, how many lie side by side round the section
   */
  sweep(path, section, stuff, { smooth = true, step, ends = 'flat', closed = false, up = null, size = null, crease, corner = 0,
    strands = 0 } = {}) {
    const pen = this.pen(stuff), line = smooth && path.length > 2 ? curve(path, step ?? this.fine(1.2, 5), closed) : path, n = line.length,
      rim = rimOf(areaOf(section) < 0 ? [...section].reverse() : section,
      { corner: this.small(corner), crease, fine: this.near ? 1 : 0.5 });
    const across = rim.count + 1, count = n + (closed ? 1 : 0), cap = [ends].flat(), capOf = (k) => (closed ? 'none' : cap[k] ?? cap[0]),
      round_ = this.fine(3, 2);
    this.start(pen, across * (count + 2 * round_ + 4), rim.count * 2 * (count + 2 * round_ + 4));
    const [su, sv] = this.scales(pen), around = strands ? strands / rim.total : sv;
    const each = Array.isArray(up?.[0]) ? up : null;
    let side = each ? each[0] : up, s = 0;
    const frames = [];
    for (let i = 0; i < n; i++) {
      const t = unit(sub(line[closed ? (i + 1) % n : min(n - 1, i + 1)], line[closed ? (i + n - 1) % n : max(0, i - 1)]));
      side ??= abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      side = unit(add(side, t, -dot(side, t))); frames.push({ at: line[i], t, y: side, x: cross(side, t) });
      if (each) side = each[(i + 1) % n]; else if (up && !closed) side = up;
    }
    // what the frame has turned by when it comes round
    let slip = 0;
    if (closed && !up) {
      const last = frames.at(-1).y, f = frames[0], y = unit(add(last, f.t, -dot(last, f.t))); slip = atan2(dot(y, f.x), dot(y, f.y));
    }
    const ring = (f, scale, push, tilt, long) => {
      const first = this.pile.n;
      for (let i = 0; i < across; i++) {
        const q = i % rim.count, x = rim.x[q] * scale, y = rim.y[q] * scale, nx = rim.nx[q] * sqrt(1 - tilt * tilt),
          ny = rim.ny[q] * sqrt(1 - tilt * tilt);
        this.corner(f.at[0] + f.x[0] * x + f.y[0] * y + f.t[0] * push, f.at[1] + f.x[1] * x + f.y[1] * y + f.t[1] * push,
          f.at[2] + f.x[2] * x + f.y[2] * y + f.t[2] * push,
          f.x[0] * nx + f.y[0] * ny + f.t[0] * tilt, f.x[1] * nx + f.y[1] * ny + f.t[1] * tilt, f.x[2] * nx + f.y[2] * ny + f.t[2] * tilt,
            long * su, (i === rim.count ? rim.total : rim.s[q]) * around, ...f.t);
      }
      return first;
    };
    const join = (p, q) => {
      for (let i = 0; i < rim.count; i++) {
        if (rim.s[i] === rim.s[i + 1] && i + 1 < rim.count) continue;
        this.tri(p + i, p + i + 1, q + i + 1);
        this.tri(p + i, q + i + 1, q + i);
      }
    };
    const R = max(...rim.x.map((x, k) => hypot(x, rim.y[k]))), end = (k, f, scale) => {
      const kind = capOf(k), way = k ? 1 : -1, rows = []; if (kind === 'none') return rows;
      if (pen.pattern && kind === 'flat') {
        this.now = { ...pen, pattern: 0 };
        const flat = [[1, 0, 0.999], [0, 0, 1]].map(([shrink, push, tilt]) => ring(f, scale * shrink, push, way * tilt, s));
        this.now = pen;
        if (k) join(flat[0], flat[1]);
        else join(flat[1], flat[0]);
        return [];
      }
      const b = min(0.18, R * 0.25), list = kind === 'round' ? Array.from({ length: round_ }, (_, j) => {
        const a = ((j + 1) / round_) * (PI / 2); return [cos(a), sin(a) * R * scale, sin(a) * 0.999];
      }) : [[1 - b / R, b * 0.0, 0.999], [0, 0, 1]];
      return list.map(([shrink, push, tilt]) => ring(f, scale * shrink, way * push, way * tilt, s));
    };
    const scaleAt = (i) => (size ? size(i / (count - 1)) : 1); let last = null;
    const head = end(0, frames[0], scaleAt(0)).reverse(); for (const r of head) { if (last !== null) join(last, r); last = r; }
    for (let i = 0; i < count; i++) {
      const f = frames[i % n]; if (i) s += hypot(...sub(line[i % n], line[i - 1]));
      let use = f;
      if (slip) {
        const a = (slip * i) / n, c = cos(a), d = sin(a);
        use = { ...f, y: add(f.y.map((q) => q * c), f.x, d === 0 ? 0 : -d), x: add(f.x.map((q) => q * c), f.y, d) };
      }
      const r = ring(use, scaleAt(i), 0, 0, s); if (last !== null) join(last, r); last = r;
    }
    for (const r of end(1, frames.at(-1), scaleAt(count - 1))) { join(last, r); last = r; }
  }

  /** Round bar, wire or hose along a path */
  pipe(path, r, stuff, { sides = clamp(round(this.round(r) * 0.66), this.fine(8, 5), 30), ...more } = {}) {
    this.sweep(path, circle(r, sides), stuff, { crease: 80, ...more });
  }

  /** Wire wound round the local axis: springs, inductors. turns, radius to the middle of the wire, from, to along the axis */
  helix(radius, r, from, to, turns, stuff, { start = 0, per = this.fine(26, 12), closedEnds = 0, axis = this.axis, ...more } = {}) {
    const n = max(8, round(turns * per)), open = to - from, path = Array.from({ length: n + 1 }, (_, i) => {
      const w = (i / n) * turns, a = start * RAD + w * TAU, tight = closedEnds ? min(w, turns - w) / closedEnds : 1;
      let h;
      if (closedEnds) {
        const shut = 2 * r * 1.02 * closedEnds, k = turns - 2 * closedEnds;
        h = tight < 1 ? (w < turns / 2 ? w * 2.04 * r : open - (turns - w) * 2.04 * r) : shut + ((w - closedEnds) / k) * (open - 2 * shut);
      } else h = (w / turns) * open;
      const [u, v] = [radius * cos(a), radius * sin(a)]; return { y: [u, from + h, v], x: [from + h, u, v], z: [u, v, from + h] }[axis];
    });
    this.pipe(path, r, stuff, { smooth: false, ...more });
  }

  /*
   * A screw thread that can be seen as one: a real helix while it is short, a drawn one on a plain rod when it is long or far.
   * d: outside diameter. Ends are chamfered
   */
  thread(d, pitch, a, b, stuff, { axis = this.axis, u = 0, v = 0 } = {}) {
    const R = d / 2, deep = pitch * 0.58, turns = (b - a) / pitch, n = clamp(this.round(R), 12, 28), c = min(deep, (b - a) * 0.2);
    if (!this.near || turns * n * 4 > 2600) {
      const pen = { ...this.pen(stuff), pattern: PATTERN.thread, pitch };
      this.lathe([[0, a], [R - deep, a], [R, a + c], [R, b - c], [R - deep, b], [0, b]], pen, { axis, u, v, bevel: 0 });
      return;
    }
    this.rod(R - deep, a, b, stuff, { axis, u, v, bevel: c * 0.5 });
    this.start(stuff, (ceil(turns) + 2) * n * 6 + 12, (ceil(turns) + 2) * n * 6);
    this.within(times([1, 0, 0, 0, 1, 0, 0, 0, 1, ...{ y: [u, 0, v], x: [0, u, v], z: [u, v, 0] }[axis]], AXES[axis]), () => {
      const steps = ceil(turns * n), rows = [[-0.5, -deep, -1], [-0.06, 0, -1], [-0.06, 0, 0], [0.06, 0, 0], [0.06, 0, 1], [0.5, -deep, 1]];
      let last = -1;
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * (b - a - pitch) + a + pitch / 2, w = (i / n) * TAU, cw = cos(w), sw = sin(w), first = this.pile.n,
          in_ = max(0, c - (t - a - pitch / 2), c - (b - pitch / 2 - t));
        for (const [h, inn, way] of rows) {
          const r = R + inn - (inn === 0 ? min(in_, deep) : 0), f = way ? 0.5 : 1, g = way * 0.866;
          this.corner(r * cw, r * sw, t + h * pitch, f * cw, f * sw, g, w * R, h * pitch, -sw, cw, 0, way ? 0 : 0.8);
        }
        if (last >= 0) for (const k of [0, 2, 4]) {
          this.tri(last + k, first + k, first + k + 1); this.tri(last + k, first + k + 1, last + k + 1);
        }
        last = first;
      }
    });
  }

  // ---- print, engraving and moulded letters. In the plane of the frame, x right and y up: use inside on()

  // a rectangle on the surface: x0, y0, x1, y1. wrap: bent round a cylinder of this radius whose axis runs along y; roll: along x
  patch(x0, y0, x1, y1, uv, { wrap = 0, roll = 0, lift = 0.02 } = {}) {
    const bend = wrap || roll, long = wrap ? x1 - x0 : roll ? y1 - y0 : 0, n = bend ? clamp(ceil(abs(long) / bend / this.fine(0.16, 0.5)), 1,
      60) : 1;
    this.pile.need(n * 2 + 2, n * 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      for (const k of [0, 1]) {
        const x = roll ? (k ? x1 : x0) : mix(x0, x1, t), y = roll ? mix(y0, y1, t) : (k ? y1 : y0),
          U = mix(uv[0], uv[2], (x - x0) / (x1 - x0)), V = mix(uv[1], uv[3], (y - y0) / (y1 - y0));
        if (wrap) {
          const a = x / wrap, c = cos(a), s = sin(a); this.corner(s * (wrap + lift), y, c * (wrap + lift) - wrap, s, 0, c, U, V, c, 0, -s);
        }
        else if (roll) {
          const a = y / roll, c = cos(a), s = sin(a); this.corner(x, s * (roll + lift), c * (roll + lift) - roll, 0, s, c, U, V, 1, 0, 0);
        }
        else this.corner(x, y, lift, 0, 0, 1, U, V, 1, 0, 0);
      }
    }
    const first = this.pile.n - 2 * (n + 1);
    for (let i = 0; i < n; i++) {
      const a = first + i * 2;
      if (roll) { this.tri(a, a + 1, a + 3); this.tri(a, a + 3, a + 2); } else { this.tri(a, a + 2, a + 3); this.tri(a, a + 3, a + 1); }
    }
  }

  letterPen(stuff, how, layer) {
    const pen = this.pen(stuff);
    return { ...pen, pattern: PATTERN[how], param: round((clamp(layer, 0, 8) / 8) * 255), edge: 0, wears: false };
  }

  /*
   * text: what it says. size: height of a capital in mm. x, y: where; align 'left' | 'centre' | 'right'; y is the middle of the capitals
   *   how: 'ink' | 'engraved' | 'raised' · bold · fit: no wider than this (mm) · space: extra between letters · layer: 0..8, what lies over what
   */
  text(text, stuff = 'ink', { x = 0, y = 0, size = 3, align = 'centre', how = 'ink', bold = false, fit = 0, space = 0, layer = 5, wrap = 0,
    roll = 0, lift, turn = 0 } = {}) {
    if (!this.near && size < 1.6) return 0;                    // nobody can read it from there
    if (turn) return this.turnedText(turn, x, y, () => this.text(text, stuff, { size, align, how, bold, fit, space, layer, lift }));
    const face = INK.faces[bold ? 'bold' : 'text'], signs = INK.signs; let k = size / face.cap;
    const wide = (k_) => measure(text, face) * k_ + space * max(0, text.length - 1), w0 = wide(k); if (fit && w0 > fit) k *= fit / w0;
    const w = wide(k), high = face.cap * k, left = x - (align === 'centre' ? w / 2 : align === 'right' ? w : 0);
    let pen = left, before = '';
    this.start(this.letterPen(stuff, how, layer), 0, 0);
    for (const ch of text) {
      const g = face.glyphs[ch] ?? face.glyphs[' ']; pen += (face.kern[before + ch] ?? 0) * k; before = ch;
      // on a mirrored machine the line runs the other way over the same place, and every letter is turned over
      if (g[2]) this.glyph(g, this.mirrored ? 2 * left + w - pen - (2 * g[4] + g[2]) * k : pen, y - high / 2, k, { wrap, roll, lift });
      pen += g[6] * k + space;
    }
    return w;
  }

  /*
   * Letters round a circle: r is the radius of their middle, angle where the middle of the text stands (degrees, 90 = up). They stand with their
   * feet to the centre and read clockwise; inside: with their heads to it, as at the lower edge of a coin
   */
  arcText(text, stuff = 'ink', { r, size = 1.5, angle = 90, inside = false, how = 'ink', bold = false, space = 0, layer = 5,
    fit = 330 } = {}) {
    if (!this.near && size < 1.6) return;
    const face = INK.faces[bold ? 'bold' : 'text'], way = inside ? 1 : -1;
    let k = size / face.cap;
    const long = () => measure(text, face) * k + space * (text.length - 1), most = (fit * RAD) * r;
    if (long() > most) k *= most / long();
    this.start(this.letterPen(stuff, how, layer), 0, 0); let s = -long() / 2, before = '';
    for (const ch of text) {
      const g = face.glyphs[ch] ?? face.glyphs[' '];
      s += (face.kern[before + ch] ?? 0) * k;
      before = ch;
      const mid = s + (g[6] * k) / 2, a = angle + way * ((this.mirrored ? -mid : mid) / r) / RAD;
      if (g[2]) this.turned('z', a - 90,
        () => this.move(0, r, 0, () => this.turned('z', inside ? 180 : 0, () => this.glyph(g, (-g[6] * k) / 2, (-face.cap * k) / 2, k,
        {}))));
      s += g[6] * k + space;
    }
  }

  turnedText(turn, x, y, draw) { this.move(x, y, 0, () => this.turned('z', turn, draw)); }

  glyph(g, x, y, k, opt) {
    const [W, H] = INK.size, x0 = x + g[4] * k, y0 = y + g[5] * k; let uv = [g[0] / W, (g[1] + g[3]) / H, (g[0] + g[2]) / W, g[1] / H];
    if (this.mirrored) uv = [uv[2], uv[1], uv[0], uv[3]];
    this.patch(x0, y0, x0 + g[2] * k, y0 + g[3] * k, uv, opt);
  }

  /** A sign by name (ink.js): warning, shock, bolt, fire, plus, minus, earth, arrow, turn, bin, recycle, dot, ring, block, sun, ip */
  sign(name, stuff = 'ink', { x = 0, y = 0, size = 5, how = 'ink', layer = 5, turn = 0, wrap = 0, roll = 0, lift } = {}) {
    if (!INK.signs[name]) throw new Error(`There is no sign called "${name}". There is ${Object.keys(INK.signs).join(', ')}.`);
    if (turn) return this.turnedText(turn, x, y, () => this.sign(name, stuff, { size, how, layer, lift }));
    this.start(this.letterPen(stuff, how, layer), 0, 0);
    this.glyph(INK.signs[name], x - size / 2, y - size / 2, size / INK.em, { wrap, roll, lift });
  }

  /** A printed or glued field: middle x, y and size. stuff 'ink' for print, 'paper' for a label, 'gold' or 'solder' for a pad */
  panel(x, y, w, h, stuff = 'paper', { layer = 1, round: r = 0, wrap = 0, roll = 0, lift = 0.015 } = {}) {
    const pen = { ...this.pen(stuff), pattern: PATTERN.decal, param: round((clamp(layer, 0, 8) / 8) * 255) };
    if (!r || !this.near) {
      this.start(pen, 0, 0);
      this.patch(x - w / 2, y - h / 2, x + w / 2, y + h / 2, [x - w / 2, y - h / 2, x + w / 2, y + h / 2], { wrap, roll, lift });
      return;
    }
    this.flat(rect(w, h, x, y), pen, { corner: min(r, w / 2, h / 2), lift, made: true });
  }

  /*
   * A ring (r0 = 0: a disc) lying on the surface, for the rims of holes and whatever sits in them. lean0, lean1: how far its normal leans outward at the
   * two edges, so that a flat ring looks like a chamfer (> 0) or a dish (< 0); shade0, shade1: how dark
   */
  ring(r0, r1, stuff, { layer = 1, lean0 = 0, lean1 = lean0, shade0 = 1, shade1 = shade0, wrap = 0, n = this.round(r1), edge = 0 } = {}) {
    const pen = { ...this.pen(stuff), pattern: PATTERN.decal, param: round((clamp(layer, 0, 8) / 8) * 255), edge }, was = this.dark;
    this.start(pen, (n + 1) * 2, n * 2);
    const first = this.pile.n;
    for (let i = 0; i <= n; i++) for (const [r, lean, shade] of [[r1, lean1, shade1], [r0, lean0, shade0]]) {
      const a = (TAU * i) / n, c = cos(a), s = sin(a), x = r * c, z = 0.015 + (wrap ? sqrt(max(0, wrap * wrap - x * x)) - wrap : 0),
        nx = lean * c + (wrap ? x / wrap : 0), ny = lean * s, l = hypot(nx, ny, 1);
      this.dark = was * shade;
      this.corner(x, r * s, z, nx / l, ny / l, 1 / l, a * r1, r, -s, c, 0);
    }
    this.dark = was; for (let i = 0; i < n; i++) { const a = first + i * 2; this.tri(a, a + 2, a + 3); this.tri(a, a + 3, a + 1); }
  }

  /** Any flat outline (with holes) as print, film or a copper pad */
  flat(outlines, stuff, { layer = 1, corner = 0, lift = 0.015, made = false } = {}) {
    const pen = made ? stuff : { ...this.pen(stuff), pattern: PATTERN.decal, param: round((clamp(layer, 0, 8) / 8) * 255) },
      loops = typeof outlines[0][0] === 'number' ? [outlines] : outlines;
    const rims = loops.map((loop, i) => rimOf(areaOf(loop) * (i ? -1 : 1) < 0 ? [...loop].reverse() : loop,
      { corner, crease: 80, fine: this.near ? 1 : 0.5 })), xy = [], holes = [];
    rims.forEach((rim, n) => { if (n) holes.push(xy.length / 2); for (let q = 0; q < rim.count; q++) xy.push(rim.x[q], rim.y[q]); });
    const t = Earcut.triangulate(xy, holes); this.start(pen, xy.length / 2, t.length / 3); const first = this.pile.n;
    for (let q = 0; q < xy.length; q += 2) this.corner(xy[q], xy[q + 1], lift, 0, 0, 1, xy[q], xy[q + 1], 1, 0, 0);
    for (let q = 0; q < t.length; q += 3) this.tri(first + t[q], first + t[q + 1], first + t[q + 2]);
  }

  /** A line of an even width through points [x, y]: circuit traces, rules, arrows' stems */
  line(points, width, stuff, { layer = 1, closed = false, lift = 0.015 } = {}) {
    const n = points.length, l = [], r = [];
    for (let i = 0; i < n; i++) {
      const a = points[closed ? (i + n - 1) % n : max(0, i - 1)], b = points[i], c = points[closed ? (i + 1) % n : min(n - 1, i + 1)],
        u = norm2(b[0] - a[0], b[1] - a[1]), v = norm2(c[0] - b[0], c[1] - b[1]);
      const d = i === 0 && !closed ? v : i === n - 1 && !closed ? u : norm2(u[0] + v[0], u[1] + v[1]),
        long = (width / 2) / max(0.4, abs(d[0] * (v[0] || u[0]) + d[1] * (v[1] || u[1])) || 1);
      l.push([b[0] - d[1] * long, b[1] + d[0] * long]); r.push([b[0] + d[1] * long, b[1] - d[0] * long]);
    }
    const pen = { ...this.pen(stuff), pattern: PATTERN.decal, param: round((clamp(layer, 0, 8) / 8) * 255) }, count = closed ? n + 1 : n;
    this.start(pen, count * 2, count * 2);
    const first = this.pile.n;
    for (let i = 0; i < count; i++) for (const p of [r[i % n], l[i % n]]) this.corner(p[0], p[1], lift, 0, 0, 1, p[0], p[1], 1, 0, 0);
    for (let i = 0; i + 1 < count; i++) { const a = first + i * 2; this.tri(a, a + 2, a + 3); this.tri(a, a + 3, a + 1); }
  }

  /** Bars of a bar code that says nothing */
  bars(x, y, w, h, stuff = ['ink', '#131418'], { layer = 5, seed = 1 } = {}) {
    if (!this.near) { this.panel(x, y, w, h, [Array.isArray(stuff) ? stuff[0] : stuff, '#6d6e72'], { layer }); return; }
    const unit_ = w / 58;
    let at = x - w / 2, n = seed;
    while (at < x + w / 2 - unit_) {
      const b = 1 + floor(hash(n++) * 3), gap = 1 + floor(hash(n++) * 3);
      this.panel(min(at + (b * unit_) / 2, x + w / 2), y, b * unit_, h, stuff, { layer });
      at += (b + gap) * unit_;
    }
  }

  // ---- things made once and set down many times

  /** draw(k) is done once for the page and copied after that. key has to say everything that makes it different */
  stamp(key, draw) {
    const name = `${this.level}|${this.mirrored ? 'm' : ''}|${key}`; let list = stamps.get(name);
    if (!list) {
      const own = new Kit({ level: this.level, mirrored: this.mirrored });
      own.axis = 'z';
      draw(own);
      stamps.set(name, (list = [...own.piles].map(([kind, pile]) => [kind.split('|')[1], pile])));
    }
    const { m, flip, dark } = this;
    for (const [clear, from] of list) {
      const id = `${this.moving ?? ''}|${clear}`; let to = this.piles.get(id); if (!to) this.piles.set(id, (to = new Pile()));
      to.need(from.n, from.t / 3); const base = to.n;
      for (let k = 0; k < from.n; k++) {
        const a = k * 3, o = (base + k) * 3, x = from.pos[a], y = from.pos[a + 1], z = from.pos[a + 2], nx = from.nrm[a],
          ny = from.nrm[a + 1], nz = from.nrm[a + 2];
        to.pos[o] = m[0] * x + m[3] * y + m[6] * z + m[9];
        to.pos[o + 1] = m[1] * x + m[4] * y + m[7] * z + m[10];
        to.pos[o + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
        to.nrm[o] = m[0] * nx + m[3] * ny + m[6] * nz;
        to.nrm[o + 1] = m[1] * nx + m[4] * ny + m[7] * nz;
        to.nrm[o + 2] = m[2] * nx + m[5] * ny + m[8] * nz;
        const g = k * 4, h = (base + k) * 4, gx = from.grain[g], gy = from.grain[g + 1], gz = from.grain[g + 2];
        to.grain[h] = m[0] * gx + m[3] * gy + m[6] * gz;
        to.grain[h + 1] = m[1] * gx + m[4] * gy + m[7] * gz;
        to.grain[h + 2] = m[2] * gx + m[5] * gy + m[8] * gz;
        to.grain[h + 3] = from.grain[g + 3];
        to.kind[h + 2] = from.kind[g + 2] * dark;
      }
      to.uv.set(from.uv.subarray(0, from.n * 2), base * 2); to.tint.set(from.tint.subarray(0, from.n * 4), base * 4);
      for (let k = 0; k < from.n; k++) {
        const g = k * 4, h = (base + k) * 4;
        to.kind[h] = from.kind[g];
        to.kind[h + 1] = from.kind[g + 1];
        to.kind[h + 3] = from.kind[g + 3];
      }
      to.n += from.n;
      for (let k = 0; k < from.t; k += 3) {
        to.idx[to.t++] = base + from.idx[k];
        to.idx[to.t++] = base + from.idx[flip ? k + 2 : k + 1];
        to.idx[to.t++] = base + from.idx[flip ? k + 1 : k + 2];
      }
    }
  }

  // ---- done

  /** → { groups: [{ moves, clear, geometry }], triangles }. dark: how strongly corners are darkened, 0..1. keep: somebody still reads the piles */
  finish({ dark = 1, keep = false } = {}) {
    const piles = [...this.piles].filter(([, p]) => p.t), solid = piles.filter(([key]) => !key.endsWith('clear')).map(([, p]) => p);
    if (dark > 0 && solid.length) darken(solid, dark);
    let triangles = 0;
    const groups = piles.map(([key, p]) => {
      const [moves, clear] = key.split('|'); triangles += p.t / 3; return { moves: moves || null, clear: !!clear, geometry: geometryOf(p) };
    });
    if (keep) return { groups, triangles };
    for (const p of this.piles.values()) if (spare.length < 4 && p.room < 70_000) { p.n = p.t = 0; spare.push(p); }     // geometryOf() has copied it
    this.piles.clear();
    return { groups, triangles };
  }
}

const norm2 = (x, y) => { const l = hypot(x, y) || 1; return [x / l, y / l]; };

export function measure(text, face = INK.faces.text) {
  let w = 0, before = '';
  for (const ch of text) { w += (face.glyphs[ch] ?? face.glyphs[' '])[6] + (face.kern[before + ch] ?? 0); before = ch; } return w;
}
/** Width in mm of a text whose capitals are `size` high */
export const widthOf = (text, size, bold = false) => {
  const face = INK.faces[bold ? 'bold' : 'text']; return (measure(text, face) * size) / face.cap;
};

function geometryOf(p) {
  const n = p.n, g = new BufferGeometry(), pos = new Float32Array(n * 3), nrm = new Int16Array(n * 4);
  for (let k = 0; k < n; k++) {
    const a = k * 3, x = p.nrm[a], y = p.nrm[a + 1], z = p.nrm[a + 2], l = 32767 / (sqrt(x * x + y * y + z * z) || 1);
    pos[a] = p.pos[a] / 1000;
    pos[a + 1] = p.pos[a + 1] / 1000;
    pos[a + 2] = p.pos[a + 2] / 1000;
    nrm[k * 4] = x * l;
    nrm[k * 4 + 1] = y * l;
    nrm[k * 4 + 2] = z * l;
  }
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 4, true));
  g.setAttribute('aUv', new BufferAttribute(p.uv.slice(0, n * 2), 2));
  g.setAttribute('aGrain', new BufferAttribute(p.grain.slice(0, n * 4), 4, true));
  g.setAttribute('aKind', new BufferAttribute(p.kind.slice(0, n * 4), 4, false));
  g.setAttribute('aTint', new BufferAttribute(p.tint.slice(0, n * 4), 4, true));
  g.setIndex(new BufferAttribute(n > 65535 ? p.idx.slice(0, p.t) : Uint16Array.from(p.idx.subarray(0, p.t)), 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

/*
 * How much of the hall a corner of the model can see. The model is laid into a coarse grid, and for every corner the boxes in front of it are
 * asked how full they are, near, further and far. Quick enough to do for every part, and it is what makes a winding sit inside a can.
 */
const CELLS = 30;
let full = new Uint8Array(0), sum = new Int32Array(0);      // the grid, and in every cell how many full ones lie below it in all three directions
function darken(piles, strength) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of piles) for (let k = 0; k < p.n * 3; k += 3) for (let c = 0; c < 3; c++) {
    const x = p.pos[k + c]; if (x < lo[c]) lo[c] = x; if (x > hi[c]) hi[c] = x;
  }
  const cell = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / CELLS || 1, pad = 5,
    [X, Y, Z] = [0, 1, 2].map((c) => ceil((hi[c] - lo[c]) / cell) + 2 * pad + 1), W = X + 1, V = Y + 1, need = W * V * (Z + 1);
  if (full.length < need) { full = new Uint8Array(need); sum = new Int32Array(need); } else full.fill(0, 0, need);
  const [ox, oy, oz] = lo.map((x) => x - pad * cell), put = (x, y, z) => {
    full[(floor((z - oz) / cell) * Y + floor((y - oy) / cell)) * X + floor((x - ox) / cell)] = 1;
  };
  for (const { pos, idx, t, kind } of piles) for (let k = 0; k < t; k += 3) {
    const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3, pattern = kind[idx[k] * 4 + 1];
    if (pattern >= 1 && pattern <= 4) continue;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    if (abs(ux) + abs(uy) + abs(uz) < cell && abs(vx) + abs(vy) + abs(vz) < cell) {
      put(pos[a] + (ux + vx) / 3, pos[a + 1] + (uy + vy) / 3, pos[a + 2] + (uz + vz) / 3); continue;
    }
    const n = min(40, ceil(max(abs(ux), abs(uy), abs(uz)) / cell)), m = min(40, ceil(max(abs(vx), abs(vy), abs(vz)) / cell));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      let p = (i + 0.33) / (n + 1), q = (j + 0.33) / (m + 1);
      if (p + q > 1) {
        p = 1 - p; q = 1 - q; if (i < n && j < m) continue;
      } put(pos[a] + ux * p + vx * q, pos[a + 1] + uy * p + vy * q, pos[a + 2] + uz * p + vz * q);
    }
  }
  // sums over everything below, so that any box can be counted with eight looks
  sum.fill(0, 0, W * V);                                    // the faces x = 0, y = 0 and z = 0 stay empty
  for (let z = 0; z < Z; z++) { sum.fill(0, (z + 1) * V * W, (z + 1) * V * W + W); for (let y = 0; y < Y; y++) {
    let row = 0; sum[((z + 1) * V + y + 1) * W] = 0;
    for (let x = 0; x < X; x++) {
      row += full[(z * Y + y) * X + x];
      sum[((z + 1) * V + y + 1) * W + x + 1] = row + sum[(z * V + y + 1) * W + x + 1]
        + sum[((z + 1) * V + y) * W + x + 1] - sum[(z * V + y) * W + x + 1];
    }
  } }
  const sheet = V * W;
  for (const { pos, nrm, kind, n } of piles) for (let k = 0; k < n; k++) {
    const a = k * 3, x = (pos[a] - ox) / cell, y = (pos[a + 1] - oy) / cell, z = (pos[a + 2] - oz) / cell, nx = nrm[a], ny = nrm[a + 1],
      nz = nrm[a + 2]; let open = 1;
    for (let s = 0; s < 12; s += 4) {
      const r = SCALES[s], far = SCALES[s + 1], cx = floor(x + nx * far), cy = floor(y + ny * far), cz = floor(z + nz * far);
      const x0 = cx > r ? cx - r : 0, x1 = cx + r < X ? cx + r + 1 : X, y0 = (cy > r ? cy - r : 0) * W, y1 = (cy + r < Y ? cy + r + 1 : Y) * W,
        z0 = (cz > r ? cz - r : 0) * sheet, z1 = (cz + r < Z ? cz + r + 1 : Z) * sheet;
      if (x0 >= x1 || y0 >= y1 || z0 >= z1) continue;
      const c = sum[z1 + y1 + x1] - sum[z1 + y1 + x0] - sum[z1 + y0 + x1] - sum[z0 + y1 + x1] + sum[z1 + y0 + x0] + sum[z0 + y1 + x0]
        + sum[z0 + y0 + x1] - sum[z0 + y0 + x0], much = c * SCALES[s + 2];
      open *= 1 - SCALES[s + 3] * (much < 1 ? much : 1) * strength;
    }
    kind[k * 4 + 2] *= open > 0.06 ? open : 0.06;
  }
}
// for each of three sizes: half its width in cells, how far in front, 1 / how many full cells close it, weight
const SCALES = new Float64Array([1, 2.4, 0.055, 0.5, 2, 3.9, 0.022, 0.55, 4, 6.5, 0.0075, 0.55]);

/** A curve through points, as points no further apart than `step` mm */
export function curve(points, step = 1.5, closed = false) {
  const n = points.length, out = [], at = (i) => points[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], long = hypot(...sub(c, b)),
      bend = 1 - dot(unit(sub(c, b)), unit(sub(d, a))) + 1 - dot(unit(sub(b, a)), unit(sub(c, b))),
      count = max(1, ceil((long / step) * clamp(bend * 4, 0.12, 1)));
    for (let k = 0; k < count; k++) {
      const t = k / count, t2 = t * t, t3 = t2 * t;
      out.push(b.map((p, j) => 0.5 * (2 * p + (c[j] - a[j]) * t + (2 * a[j] - 5 * p + 4 * c[j] - d[j]) * t2
        + (3 * p - a[j] - 3 * c[j] + d[j]) * t3)));
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}
