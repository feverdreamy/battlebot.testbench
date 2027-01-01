// What the shapes of the yard share: smooth curves, box sections with rounded corners, plates with bosses, nuts, hoses.
// Every shape of the yard says besides the things in index.js
//   mounts(s)  faces that bolt or slide together: [{ id, type, key, at, dir }], see KEYS in core/adapters.js
//   split(s)   blocks [lo, hi] a solid is taken apart in before each piece gets its hull; one hull round all of it without
// Boxes and hulls are not worked out by hand: test/yardstock.mjs --measure takes them from the solids (yard-measured.js).
import { circle, plate, boxHull } from '../kit.js';
import { MEASURED } from './yard-measured.js';

const { PI, cos, sin, min, max, hypot } = Math;

export const IRON = { look: 'steel-scale', colour: '#5b5f63' };
export const PRESSED = { look: 'steel-scale', colour: '#34373b' };
export const paint = (colour) => ({ look: 'steel-scale', colour });
export const RUBBER = { look: 'rubber', colour: '#232427' };
export const BRIGHT = { look: 'steel-stainless', colour: '#c4c9cd' };
export const ZINC = { look: 'steel-ground', colour: '#b9b38f' };

/** Smooth curve through [x, y] points without overshoot (Fritsch and Carlson); a third entry 'line' keeps the stretch before it straight. */
export function curve(pts) {
  const n = pts.length;
  const d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2]
    : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < n; i++) {
      if (x > pts[i][0]) continue;
      const h = pts[i][0] - pts[i - 1][0];
      const t = (x - pts[i - 1][0]) / h;
      const [p, q] = [pts[i - 1][1], pts[i][1]];
      if (pts[i][2] === 'line') return p + (q - p) * t;
      return (1 + 2 * t) * (1 - t) ** 2 * p + t * (1 - t) ** 2 * h * m[i - 1] + t * t * (3 - 2 * t) * q
        + t * t * (t - 1) * h * m[i];
    }
    return pts[n - 1][1];
  };
}

/** An outline with every corner rounded. r may be a list, one for each corner. */
export function rounded(points, r, steps = 4) {
  const n = points.length;
  return points.flatMap((p, i) => {
    const rr = Array.isArray(r) ? r[i % r.length] : r;
    const [a, b] = [points[(i + n - 1) % n], points[(i + 1) % n]];
    const [u, v] = [a, b].map((q) => { const l = hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l, l]; });
    const c = max(-0.999, min(0.999, u[0] * v[0] + u[1] * v[1]));
    const half = Math.acos(c) / 2;
    const cut = min(rr / Math.tan(half), u[2] * 0.49, v[2] * 0.49);
    if (rr <= 0 || cut < 0.05) return [p];
    const s = [p[0] + u[0] * cut, p[1] + u[1] * cut];
    const e = [p[0] + v[0] * cut, p[1] + v[1] * cut];
    return Array.from({ length: steps + 1 }, (_, k) => {
      const t = k / steps;
      return [0, 1].map((j) => (1 - t) ** 2 * s[j] + 2 * t * (1 - t) * p[j] + t * t * e[j]);
    });
  });
}

export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const round = (x0, y0, x1, y1, r, steps = 4) => rounded(rect(x0, y0, x1, y1), r, steps);

/** The outline moved in (g > 0) or out by g. */
export function inset(k, outline, g, join = 'Miter') {
  const flat = k.keep(k.C.evenOdd([outline]));
  const polys = k.keep(flat.offset(-g, join, 3, 16)).toPolygons();
  return polys.sort((a, b) => b.length - a.length)[0].map((p) => [p[0], p[1]]);
}

/** Closed box of sheet: an outline pushed along an axis, hollow, with walls t. ends: false leaves it open like a tube. */
export function can(k, outline, a, b, t, { axis = 'y', ends = true } = {}) {
  const inner = inset(k, outline, t);
  return k.cut(k.prism(outline, a, b, { axis }), k.prism(inner, ends ? a + t : a - 9, ends ? b - t : b + 9, { axis }));
}

/** Hexagon heads with a washer, standing on the plane at `from`, pointing along `way` (+1 or -1). */
export function heads(k, spots, d, from, { axis = 'y', way = 1 } = {}) {
  return spots.flatMap(([u, v]) => {
    const [w0, w1] = [from - way * 0.4, from + way * d * 0.16];
    const h1 = from + way * d * 0.8;
    return [k.rod(d * 1.02, min(w0, w1), max(w0, w1), { axis, u, v, n: 10 }), k.rod(d * 0.9, min(from, h1), max(from, h1), { axis, u, v, n: 6 })];
  });
}

export const ring = (n, r, phase = 0, u = 0, v = 0) => circle(r, n, u, v, phase);
export const both = (list) => [...list, ...list.map(([x, y, ...z]) => [x, -y, ...z])];

/** Two arms and a pin hole: what a ram, a boom or a wishbone hangs in. Drawn in the plane u, v of the axis. */
export function lug(k, { at, to, r, d, a, b, axis = 'y', n = 20 }) {
  const [dx, dy] = [to[0] - at[0], to[1] - at[1]];
  const l = hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / l, dx / l];
  const body = [...Array.from({ length: 9 }, (_, i) => {
    const t = Math.atan2(ny, nx) + (PI * i) / 8;
    return [at[0] + r * cos(t), at[1] + r * sin(t)];
  }), [to[0] - nx * r, to[1] - ny * r], [to[0] + nx * r, to[1] + ny * r]];
  return k.prism(d ? [body, circle(d / 2, n, ...at)] : body, a, b, { axis });
}

/** Two spigots of a hose or cable: a nut and a ribbed tail */
export function union(k, at, dir, d) {
  const p = (t) => at.map((x, i) => x + dir[i] * t);
  return [k.pipe([p(-d * 1.1), p(-d * 0.35)], d * 0.78, 6), k.pipe([p(-d * 0.4), p(0)], d * 0.5, 10)];
}

const UNKNOWN = { box: [[-50, -50, -50], [50, 50, 50]], hulls: [boxHull([-50, -50, -50], [50, 50, 50])], missing: true };
export const measured = (s) => MEASURED[keyOf(s)] ?? unknown(s);       // test/yardstock.mjs stops when one is missing
// A shape nobody has measured is a brick of 10 cm to the physics, and goes through everything. That must not go by in silence
const told = new Set();
function unknown(s) {
  if (!told.has(s.form)) { told.add(s.form); console.error(`The shape "${s.form}" has not been measured, so in a fight it is a small brick: node test/yardstock.mjs --measure`); }
  return UNKNOWN;
}
export const keyOf = (s) => {
  const { colour, ...rest } = s;
  return JSON.stringify(rest);
};
/** Box and hulls as the solid has them; `form` keeps whatever else it says. */
export const shaped = (form) => ({
  tint: () => ({ main: IRON }),
  ...form,
  yard: true,
  box: form.box ?? ((s) => measured(s).box),
  hulls: form.hulls ?? ((s) => measured(s).hulls),
});
export { circle, plate };
