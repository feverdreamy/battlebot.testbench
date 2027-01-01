// The drawing board of the print shop. Millimetres, middle at 0, x right, y up. Layers are laid one over the other like vinyl.
// Only in the workshop (it needs the solid modeller for clean outlines, and the font); the page gets the finished outlines.
//
//   const p = new Pen(200, 80);
//   p.fill('#ffcc00', p.circle(20));                         a shape: one outline, a list of them, or an SVG path. clean: true for many that do not touch
//   p.fill('#111111', p.cut(p.circle(20), p.star(5, 12, 5)), { finish: 'gloss', alpha: 1, fade: [[0, 0], [40, 0]], soft: 3 });
//   p.line('#111111', [[0, 0], [10, 4]], 2, { taper, round });
//   p.text('NO 7', { face, size, x, y, align, colour, outline: [w, colour], shadow: [dx, dy, colour], curve, slant, space, fit })
//   p.in(x, y, turn, scale, () => …)                         everything drawn inside is moved, turned (degrees) and scaled
//   p.within(shape, () => …)                                 everything drawn inside is cut to this shape
//   p.done()                                                 → the art, see ../flat.js
// Shapes: circle ellipse rect(w, h, { r }) star ngon path blob stroke · and with them: join cut both grow
import { wasm } from '../../geometry.js';
import { outlinesOf } from './path.js';
import { writeText } from './faces.js';

const { PI, abs, cos, hypot, max, min, sin } = Math;

/** Clean outlines out of a sum of shapes: work(CrossSection of the first, …) → CrossSection */
export function solve(shapes, work) {
  const { CrossSection } = wasm(),
    made = shapes.map((loops) => CrossSection.nonZero(loops.length ? loops : [[[0, 0], [1e-6, 0], [0, 1e-6]]]));
  let out = null;
  try {
    out = work(...made);
    return out.toPolygons().map((p) => p.map(([x, y]) => [x, y])).filter((p) => p.length > 2);
  } finally { for (const s of made) s.delete(); if (out && !made.includes(out)) out.delete(); }
}
export const joined = (...shapes) => solve(shapes.map(loopsOf), (...s) => {
  const { CrossSection } = wasm();
  return CrossSection.union(s);
});
export const cutBy = (a, ...rest) => (rest.length ? solve([loopsOf(a), joined(...rest)], (x, y) => x.subtract(y)) : loopsOf(a));
export const sharedBy = (a, b) => solve([loopsOf(a), loopsOf(b)], (x, y) => x.intersect(y));
export const grown = (a, mm, sharp = false) => solve([loopsOf(a)], (x) => {
  const o = x.offset(mm, sharp ? 'Miter' : 'Round', 2, sharp ? 0 : 20), out = o.simplify(0.012);
  o.delete();
  return out;
});
const loopsOf = (shape) => (
  typeof shape === 'string' ? outlinesOf(shape) : !shape.length ? [] : typeof shape[0][0] === 'number' ? [shape] : shape
);
/** Holes stay holes only when their outlines run the other way; a list from an SVG or a hand says it with even and odd */
export const evenOdd = (loops) => {
  const { CrossSection } = wasm(), s = CrossSection.evenOdd(loops);
  try { return s.toPolygons().map((p) => p.map(([x, y]) => [x, y])); } finally { s.delete(); }
};

/** The outline of a thick line. width: mm, or f(t) along it. ends round or cut */
export function strokeOf(points, width, { closed = false, round = true } = {}) {
  const p = points.filter((q, k) => !k || hypot(q[0] - points[k - 1][0], q[1] - points[k - 1][1]) > 1e-4), n = p.length;
  if (n < 2) return [disc(p[0], (typeof width === 'function' ? width(0) : width) / 2)];
  const half = (t) => (typeof width === 'function' ? width(t) : width) / 2, way = (k) => {
    const a = p[(k + n) % n], b = p[(k + 1 + n) % n], l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const left = [], right = [], extra = [], last = closed ? n : n - 1;
  for (let k = 0; k <= last; k++) {
    const q = p[k % n], u = way(!closed && k === 0 ? 0 : k - 1), v = way(!closed && k === n - 1 ? n - 2 : k),
      r = max(0.01, half(k / last)), turn = u[0] * v[0] + u[1] * v[1];
    // a corner: round it off with a disc
    if (turn < 0.8) {
      extra.push(disc(q, r));
      for (const d of [u, v]) { left.push([q[0] - d[1] * r, q[1] + d[0] * r]); right.push([q[0] + d[1] * r, q[1] - d[0] * r]); }
      continue;
    }
    const m = [u[0] + v[0], u[1] + v[1]], l = hypot(...m) || 1, s = r / max(0.7, (m[0] * u[0] + m[1] * u[1]) / l);
    left.push([q[0] - (m[1] / l) * s, q[1] + (m[0] / l) * s]);
    right.push([q[0] + (m[1] / l) * s, q[1] - (m[0] / l) * s]);
  }
  if (closed) return solve([[right, ...extra], [left]], (a, b) => a.subtract(b));
  if (round) for (const [q, r] of [[p[0], half(0)], [p[n - 1], half(1)]]) if (r > 0.05) extra.push(disc(q, r));
  return solve([[[...right, ...left.reverse()], ...extra]], (s) => s.simplify(0.01));
}
const disc = ([x, y], r) => {
  const n = max(8, min(28, Math.round(6 + r * 2)));
  return Array.from({ length: n }, (_, k) => [x + r * cos((2 * PI * k) / n), y + r * sin((2 * PI * k) / n)]);
};

export class Pen {
  constructor(w, h, colours = {}) {
    this.w = w;
    this.h = h;
    this.colours = colours;
    this.layers = [];
    this.m = [1, 0, 0, 1, 0, 0];
    this.clip = null;
    this.written = false;
  }

  // ---- shapes
  circle(r, x = 0, y = 0) { return this.ellipse(r, r, x, y); }
  ellipse(a, b, x = 0, y = 0, turn = 0) {
    const n = max(20, min(96, Math.round(12 + max(a, b) * 1.5))), t = (turn * PI) / 180;
    return [Array.from({ length: n }, (_, k) => {
      const q = (2 * PI * k) / n, u = a * cos(q), v = b * sin(q);
      return [x + u * cos(t) - v * sin(t), y + u * sin(t) + v * cos(t)];
    })];
  }
  rect(w, h, { x = 0, y = 0, r = 0 } = {}) {
    if (!r) return [[[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]];
    const q = min(r, w / 2, h / 2), out = [];
    for (const [sx, sy, a] of [[1, -1, -PI / 2], [1, 1, 0], [-1, 1, PI / 2], [-1, -1, PI]])
      for (let k = 0; k <= 7; k++)
        out.push([x + sx * (w / 2 - q) + q * cos(a + (k * PI) / 14), y + sy * (h / 2 - q) + q * sin(a + (k * PI) / 14)]);
    return [out];
  }
  ngon(n, r, { x = 0, y = 0, turn = 0 } = {}) {
    return [Array.from({ length: n }, (_, k) => {
      const a = PI / 2 + (turn * PI) / 180 + (2 * PI * k) / n;
      return [x + r * cos(a), y + r * sin(a)];
    })];
  }
  star(n, r, inner = r * 0.45, { x = 0, y = 0, turn = 0 } = {}) {
    return [Array.from({ length: n * 2 }, (_, k) => {
      const a = PI / 2 + (turn * PI) / 180 + (PI * k) / n, q = k % 2 ? inner : r;
      return [x + q * cos(a), y + q * sin(a)];
    })];
  }
  poly(...points) { return [points]; }
  /** A closed curve through these points */
  blob(points, steps = 6) {
    const n = points.length, out = []; for (let k = 0; k < n; k++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((j) => points[(k + j + n) % n]);
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        out.push(
          [0, 1].map(
            (j) => 0.5 * (
              2 * b[j] + (c[j] - a[j]) * t + (
                2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]
              ) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3
            )
          )
        );
      }
    }
    return [out];
  }
  /** An open curve through these points */
  curve(points, steps = 8) {
    const n = points.length, out = [], at = (k) => points[max(0, min(n - 1, k))]; for (let k = 0; k + 1 < n; k++) {
      const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        out.push(
          [0, 1].map(
            (j) => 0.5 * (
              2 * b[j] + (c[j] - a[j]) * t + (
                2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]
              ) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3
            )
          )
        );
      }
    }
    out.push(points[n - 1]); return out;
  }
  /** An SVG path; box: [w, h] fits it into that size round the middle */
  path(d, { box, evenodd = true } = {}) {
    let loops = outlinesOf(d); if (box) loops = fitted(loops, ...box);
    return evenodd ? evenOdd(loops) : loops;
  }
  stroke(points, width, options) { return strokeOf(points, width, options); }
  join(...s) { return joined(...s); }
  cut(a, ...s) { return cutBy(a, ...s); }
  both(a, b) { return sharedBy(a, b); }
  grow(a, mm, sharp) { return grown(a, mm, sharp); }

  // ---- laying it down
  move(p) { const [a, b, c, d, e, f] = this.m; return [a * p[0] + c * p[1] + e, b * p[0] + d * p[1] + f]; }
  placed(shape) {
    const loops = loopsOf(shape).map((l) => l.map((p) => this.move(p))), over = this.m[0] * this.m[3] - this.m[1] * this.m[2] < 0;
    return over ? loops.map((l) => l.reverse()) : loops;
  }
  fill(colour, shape, { finish = 'print', alpha = 1, fade = null, soft = 0, clean = false } = {}) {
    let loops = clean ? this.placed(shape) : solve([this.placed(shape)], (s) => s.simplify(0.004));
    if (this.clip) loops = sharedBy(loops, this.clip);
    if (!loops.length) return this;
    const layer = {
      colour: this.colours[colour] ?? colour, finish, alpha, ...(fade ? { fade: fade.map((p) => this.move(p)) } : {})
    };
    if (!soft) { this.layers.push({ ...layer, loops }); return this; }
    // sprayed: five thin coats, each a little smaller
    for (let k = 0; k < 5; k++) {
      const size = soft * (0.5 - k / 4), coat = abs(size) < 0.01 ? loops : grown(loops, size);
      if (coat.length) this.layers.push({ ...layer, alpha: alpha * [0.22, 0.32, 0.45, 0.62, 1][k], loops: coat });
    }
    return this;
  }
  line(colour, points, width, options = {}) { return this.fill(colour, strokeOf(points, width, options), options); }
  in(x, y, turn, scale, draw) {
    const was = this.m, t = (turn * PI) / 180, [sx, sy] = [scale].flat().length > 1 ? scale : [scale, scale],
      [a, b, c, d, e, f] = was, q = [cos(t) * sx, sin(t) * sx, -sin(t) * sy, cos(t) * sy, x, y];
    this.m = [
      a * q[0] + c * q[1], b * q[0] + d * q[1], a * q[2] + c * q[3], b * q[2] + d * q[3], a * q[4] + c * q[5] + e,
      b * q[4] + d * q[5] + f
    ];
    try { draw(this); } finally { this.m = was; } return this;
  }
  within(shape, draw) {
    const was = this.clip, own = this.placed(shape);
    this.clip = was ? sharedBy(was, own) : own;
    try { draw(this); } finally { this.clip = was; }
    return this;
  }

  /** Lettering. Returns how wide it came out, mm */
  text(
    text,
    {
      face = 'park', size = 20, x = 0, y = 0, align = 'centre', colour = '#111111', outline, shadow, curve = 0, slant = 0,
        space = 0, fit = 0, finish, turn = 0, weight, alpha
    } = {}
  ) {
    this.written = true;
    let { loops, width } = writeText(String(text), { face, size, align, space, weight });
    const k = fit && width > fit ? fit / width : 1;
    if (k !== 1 || slant) loops = loops.map((l) => l.map(([a, b]) => [a * k + b * k * Math.tan((slant * PI) / 180), b * k]));
    width *= k;
    if (curve) loops = bent(loops, curve);
    this.in(x, y, turn, 1, () => {
      if (shadow) {
        const [dx, dy, dark] = shadow, own = outline ? grown(loops, outline[0]) : loops;
        this.fill(dark, drawnOut(own, dx, dy), { finish });
      }
      if (outline) this.fill(outline[1], grown(loops, outline[0]), { finish });
      this.fill(colour, loops, { finish, alpha });
    });
    return width;
  }

  done({ mirrors = !this.written } = {}) { return { w: this.w, h: this.h, mirrors, layers: this.layers }; }
}

/** Bent round a circle of this radius: positive arches up, negative hangs down */
const bent = (loops, R) => loops.map((l) => finerLine(l, abs(R) / 12).map(([x, y]) => {
  const r = R + y, a = x / R;
  return [r * sin(a), r * cos(a) - R];
}));
const finerLine = (l, step) => l.flatMap((a, k) => {
  const b = l[(k + 1) % l.length], n = max(1, Math.ceil(abs(b[0] - a[0]) / step));
  return Array.from({ length: n }, (_, j) => [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
});
/** A block shadow: everything the outline sweeps on its way */
function drawnOut(loops, dx, dy) {
  const n = 8;
  return joined(
    ...Array.from({ length: n + 1 }, (_, k) => loops.map((l) => l.map(([x, y]) => [x + (dx * k) / n, y + (dy * k) / n])))
  );
}
export function fitted(loops, w, h) {
  const all = loops.flat(), [x0, x1] = [min(...all.map((p) => p[0])), max(...all.map((p) => p[0]))],
    [y0, y1] = [min(...all.map((p) => p[1])), max(...all.map((p) => p[1]))], k = min(w / (x1 - x0 || 1), h / (y1 - y0 || 1));
  return loops.map((l) => l.map(([x, y]) => [(x - (x0 + x1) / 2) * k, (y - (y0 + y1) / 2) * k]));
}
