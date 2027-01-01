// What several models of this shelf share: where they stand, and a few shapes the kit does not have. Millimetres.
//
//   seat(k, draw)              x to the robot's front, z off the surface, y up on a wall and away from the middle on a lid. On the front and
//                              the back itself x is up. A pair comes out mirrored, and `turn` in a design still turns the thing
//   standing(k, draw)          x to the front, z up on a lid; on a wall z is off it and x is up: for figures
//   skin(k, P, stuff, …)       a smooth skin over a grid of places P[row][column]
//   limb(k, list, stuff)       a smooth body along a line: [{ at: [x, y, z], r: [across, up] }, …]
//   ribbon(k, line, wide, …)   thread laid across a line, as an embroidering machine does it
//   screw, rivet, nut          small fixings of radius r, standing on z = 0
import { add, clamp, cross, dot, hash, sub, unit } from '../maker.js';

const { PI, abs, cos, hypot, max, min, sign, sin } = Math;
export const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;

// Directions as they would be if nobody had turned the thing. Its own y shows how far it was turned: on a wall it would point up,
// on a lid ahead
function unturned(k) {
  const d = lies(k) ? k.way.front : k.way.up, l = hypot(d?.[0] ?? 0, d?.[1] ?? 0);
  if (l < 0.1) return k.way;
  const s = d[0] / l, c = d[1] / l;
  return Object.fromEntries(Object.entries(k.way).map(([name, [x, y, z]]) => [name, [c * x - s * y, s * x + c * y, z]]));
}
const flat = ([x, y]) => { const l = hypot(x, y); return l > 0.6 ? [x / l, y / l, 0] : null; };

export function seat(k, draw) {
  const way = unturned(k), x = flat(way.front) ?? [0, 1, 0], side = lies(k) ? way.outside : way.up;
  let y = [-x[1], x[0], 0];
  if (dot(y, side) < -0.01) y = y.map((q) => -q);
  return k.within([...x, ...y, 0, 0, 1, 0, 0, 0], draw, 'z');
}
/** Is x of seat() up? Then nothing there goes to the front */
export const facesAhead = (k) => !flat(unturned(k).front);

// ---------------------------------------------------------------------------------------------------------------

/** A smooth line through a few places, `n` pieces */
export function curve(points, n = 24) {
  const out = [], P = (i) => points[clamp(i, 0, points.length - 1)], size = points[0].length;
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * (points.length - 1), i = min(points.length - 2, Math.floor(t)), f = t - i,
      [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    out.push(Array.from({ length: size }, (_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f
      + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f)));
  }
  return out;
}
/** Points at even distances along a line of [x, y] or [x, y, z] */
export function evenly(line, step, closed = false) {
  const p = closed ? [...line, line[0]] : line, at = [0];
  for (let k = 1; k < p.length; k++) at.push(at[k - 1] + hypot(...p[k].map((x, j) => x - p[k - 1][j])));
  const long = at.at(-1), n = max(2, Math.round(long / step)), out = [];
  let k = 0;
  for (let i = 0; i < n + (closed ? 0 : 1); i++) {
    const s = (long * i) / n;
    while (k < p.length - 2 && at[k + 1] < s) k++;
    const t = (s - at[k]) / (at[k + 1] - at[k] || 1); out.push(p[k].map((x, j) => x + (p[k + 1][j] - x) * t));
  }
  return out;
}

/*
 * P[row][column]. The side that shows is the one where columns run to the right and rows run up.
 * round: every row closes. thick: a second skin that far behind the first, and the edge between them. flip: the other side shows
 */
export function skin(k, P, stuff, { round = false, thick = 0, inside = stuff, flip = false } = {}) {
  const rows = P.length, n = P[0].length, side = flip ? -1 : 1;
  const N = P.map((row, j) => row.map((_, i) => {
    const a = P[j][round ? (i + 1) % n : min(n - 1, i + 1)], b = P[j][round ? (i + n - 1) % n : max(0, i - 1)],
      c = P[min(rows - 1, j + 1)][i], d = P[max(0, j - 1)][i], q = cross(sub(a, b), sub(c, d)), l = hypot(...q);
    return l > 1e-9 ? q.map((x) => (x / l) * side) : null;
  }));
  // where a row shrinks to a point its neighbour knows which way is out
  N.forEach((row, j) => row.forEach((q, i) => { row[i] = q ?? N[j ? j - 1 : min(1, rows - 1)][i] ?? [0, 0, 1]; }));
  const long = P[0].map(() => 0), lay = (pen, shift, way) => {
    k.start(k.pen(pen), rows * (n + 1), rows * n * 2);
    const first = k.pile.n, across = n + (round ? 1 : 0);
    long.fill(0);
    for (let j = 0; j < rows; j++) {
      let s = 0;
      for (let q = 0; q < across; q++) {
        const i = q % n, p = P[j][i], m = N[j][i];
        if (q) s += hypot(...sub(p, P[j][(i + n - 1) % n]));
        if (j && q < n) long[i] += hypot(...sub(p, P[j - 1][i]));
        const t = unit(sub(P[min(rows - 1, j + 1)][i], P[max(0, j - 1)][i]));
        k.corner(...add(p, m, -shift), ...m.map((x) => x * way), s, long[i], ...t);
      }
    }
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i + 1 < across; i++) {
      const a = first + j * across + i, b = a + across;
      if (way * side > 0) { k.tri(a, a + 1, b + 1); k.tri(a, b + 1, b); } else { k.tri(a, b + 1, a + 1); k.tri(a, b, b + 1); }
    }
  };
  lay(stuff, 0, 1);
  if (!thick) return;
  lay(inside, thick, -1);
  // the edge: along both ends of the rows and of the columns
  const walk = (line, out, turned) => {
    k.start(k.pen(stuff), line.length * 2, line.length * 2);
    const first = k.pile.n;
    line.forEach(([j, i], q) => {
      const p = P[j][i], back = out(j, i), m = N[j][i];
      k.corner(...p, ...back, q, 0, 0, 0, 0, 0.5); k.corner(...add(p, m, -thick), ...back, q, thick, 0, 0, 0, 0.5);
    });
    for (let q = 0; q + 1 < line.length; q++) {
      const a = first + q * 2;
      if (turned !== flip) {
        k.tri(a, a + 3, a + 1);
        k.tri(a, a + 2, a + 3);
      } else { k.tri(a, a + 1, a + 3); k.tri(a, a + 3, a + 2); }
    }
  };
  const all = Array.from({ length: n + (round ? 1 : 0) }, (_, i) => i % n);
  walk(all.map((i) => [0, i]), (j, i) => unit(sub(P[0][i], P[1][i])), false);
  walk(all.map((i) => [rows - 1, i]), (j, i) => unit(sub(P[rows - 1][i], P[rows - 2][i])), true);
  if (!round)
    for (const [i, next] of [[0, 1], [n - 1, n - 2]]) walk(P.map((_, j) => [j, i]), (j) => unit(sub(P[j][i], P[j][next])), i === 0);
}

/** list: places along a body and how thick it is there, [across, up]. The ends close to a point when their r is small */
export function limb(k, list, stuff, { n = k.fine(20, 10), each = k.fine(6, 3), up = [0, 0, 1], ripple = null } = {}) {
  const line = curve(list.map((q) => [...q.at, ...q.r]), (list.length - 1) * each), rows = line.length;
  const P = line.map((q, j) => {
    const a = line[max(0, j - 1)], b = line[min(rows - 1, j + 1)], t = unit(sub(b.slice(0, 3), a.slice(0, 3))),
      x = unit(cross(up, t)), y = cross(t, x), more = ripple ? ripple(j / (rows - 1)) : 1;
    return Array.from({ length: n }, (_, i) => {
      const w = (2 * PI * i) / n, u = max(0.001, q[3]) * cos(w) * more, v = max(0.001, q[4]) * sin(w) * more;
      return [0, 1, 2].map((c) => q[c] + x[c] * u + y[c] * v);
    });
  });
  skin(k, P, stuff, { round: true });
  for (const [row, way] of [[P[0], -1], [P.at(-1), 1]]) lid(k, row, stuff, way);
}
// Closes the end of a body with a fan
function lid(k, row, stuff, way) {
  const mid = row.reduce((s, p) => add(s, p, 1 / row.length), [0, 0, 0]), n = row.length,
    out = unit(cross(sub(row[1], mid), sub(row[0], mid)).map((x) => -x * way));
  if (hypot(...sub(row[0], mid)) < 0.02) return;
  k.start(k.pen(stuff), n + 1, n); const first = k.pile.n;
  k.corner(...mid, ...out, 0, 0, 1, 0, 0);
  for (const p of row) k.corner(...p, ...out, 0, 1, 1, 0, 0);
  for (let i = 0; i < n; i++) {
    const a = first + 1 + i, b = first + 1 + ((i + 1) % n);
    if (way > 0) k.tri(first, a, b); else k.tri(first, b, a);
  }
}

/*
 * Satin stitch: threads side by side across a line, so close that they make a rounded cord. line: [[x, y], …] · high: how proud it stands
 * on(x, y) → z of the ground
 */
export function ribbon(
  k, line, wide, colour, { high = wide * 0.22, thread = 0.42, closed = false, on = () => 0, stuff = 'silk' } = {}
) {
  const p = line, n = p.length, rows = n + (closed ? 1 : 0), m = k.fine(6, 3); if (n < 2) return;
  k.start(k.pen({ stuff, colour, pattern: 'strands' }), rows * (m + 1), rows * m * 2);
  const first = k.pile.n;
  let s = 0;
  for (let q = 0; q < rows; q++) {
    const i = q % n, a = p[closed ? (i + n - 1) % n : max(0, i - 1)], b = p[closed ? (i + 1) % n : min(n - 1, i + 1)],
      l = hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    if (q) s += hypot(p[i][0] - p[(i + n - 1) % n][0], p[i][1] - p[(i + n - 1) % n][1]);
    for (let j = 0; j <= m; j++) {
      const u = (j / m) * 2 - 1, h = high * Math.sqrt(max(0, 1 - u * u * 0.94)), x = p[i][0] + t[1] * u * wide * 0.5,
        y = p[i][1] - t[0] * u * wide * 0.5, lean = u * high * 1.7 / (wide * 0.5), e = hypot(lean, 1);
      k.corner(x, y, on(x, y) + h, (t[1] * lean) / e, (-t[0] * lean) / e, 1 / e, u * wide * 0.5, s / thread, t[1], -t[0], 0);
    }
  }
  for (let q = 0; q + 1 < rows; q++) for (let j = 0; j < m; j++) {
    const a = first + q * (m + 1) + j, b = a + m + 1;
    k.tri(a, a + 1, b + 1); k.tri(a, b + 1, b);
  }
}

// ---------------------------------------------------------------------------------------------------------------

const CROSS = [[-0.13, -0.5], [0.13, -0.5], [0.13, -0.13], [0.5, -0.13], [0.5, 0.13], [0.13, 0.13], [0.13, 0.5], [-0.13, 0.5],
  [-0.13, 0.13], [-0.5, 0.13], [-0.5, -0.13], [-0.13, -0.13]];
/** A pan head screw. No two stop at the same angle */
export function screw(k, r, stuff = 'steel', { slot = 'cross' } = {}) {
  const name = typeof stuff === 'string' ? stuff : JSON.stringify(stuff), turn = hash(k.m[9] * 3.1 + k.m[10] * 7.7 + k.m[11]) * 180;
  k.turned('z', turn, () => k.scaled(r, r, r, () => k.stamp(`${slot} screw ${name}`, (q) => {
    q.lathe([[0, 0], [1, 0], [1, 0.26], [0.84, 0.56], [0.6, 0.66], [0, 0.66]], stuff, { bevel: 0.05, crease: 24 });
    if (!q.near) return;
    if (slot === 'cross') q.flat(CROSS, { stuff: 'black' }, { lift: 0.67 });
    else q.flat([[-0.82, -0.1], [0.82, -0.1], [0.82, 0.1], [-0.82, 0.1]], { stuff: 'black' }, { lift: 0.67 });
  })));
}
export const rivet =
  (k, r, stuff = 'alu') => k.lathe([[0, 0], [r, 0], [r * 0.9, r * 0.34], [r * 0.55, r * 0.58], [0, r * 0.66]], stuff,
  { crease: 80, bevel: 0.05, n: k.fine(14, 6) });
/** Hexagon nut on a pipe or a stud, `high` tall from z = 0 */
export function nut(k, across, high, stuff = 'steel', hole = 0) {
  const r = across / Math.sqrt(3), six = Array.from({ length: 6 }, (_, i) => [r * cos((PI * i) / 3), r * sin((PI * i) / 3)]);
  k.prism(hole ? [six, Array.from({ length: 16 }, (_, i) => [hole * cos((-PI * i) / 8), hole * sin((-PI * i) / 8)])] : [six], 0, high, stuff,
    { bevel: min(0.5, across * 0.07), corner: 0.2 });
}
/** Size of the fixings on a thing that is `size` large: from watchmaker's screws to M5 */
export const fixing = (size) => clamp(size * 0.021, 0.8, 4.5);
export { abs, cos, sign, sin, PI };
