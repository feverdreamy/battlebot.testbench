// What many lamps need: how bright something glows, screws, wires, glass, and which way a thing stands.
import { circle, cross, sub, unit } from '../maker.js';

const { PI, abs, cos, max, min, round, sin } = Math;

/** Is it on a lid (or under the belly)? Then what looks ahead has to stand up */
export const onLid = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/**
 * On a wall it looks off the wall. On a lid it stands upright on it, `low` mm up, and looks to `side`. x right, y up, z to who looks
 * at it
 */
export function ahead(k, side, draw, low = 0) {
  return onLid(k) ? k.facing({ z: side, y: 'off', at: [0, 0, low] }, draw) : draw(k);
}
/** Stands off the surface wherever it is put. x runs to the front on a lid, to the right on a wall */
export const upright = (k, draw) => (onLid(k) ? k.facing({ z: 'off', x: 'front' }, draw) : k.facing({ z: 'off', y: 'up' }, draw));

const linear = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
/** Something that shines, as brightly as wanted: 1 blinds, 0.25 is a clear colour, 0.05 a faint light behind glass */
export const glow = (colour, strength = 0.25, name = 'main', more = {}) => (
  { stuff: 'lit', colour: linear(colour).map((x) => Number(min(1, x * strength).toFixed(4))), lamp: name, ...more }
);
/** The front of an eye or a lamp: clearer than `lens` is by itself */
export const lens = (colour = '#ffffff', param = 0.12) => ({ stuff: 'lens', colour, param });
/**
 * What a lamp does to its surroundings (power, watts) and what one sees of that at the lamp itself (halo): when both are one number, a
 * strong lamp hides what is drawn inside it
 */
export function beam(k, { power, halo = 0.12, size, ...more }) {
  k.lamp({ ...more, size, power, card: false });
  if (halo) k.lamp({ ...more, size, power: halo });
}
/** Light that lies in a mirror round a lamp: rings from r0 to r1 that fade outwards. z(r) is how high the mirror is there */
export function pool(k, r0, r1, z, colour, strength, name = 'main', n = k.fine(9, 4)) {
  for (let i = 0; i < n; i++) {
    const [a, b] = [i, i + 1].map((q) => r0 + ((r1 - r0) * q) / n);
    k.lathe(
      [[a, z(a)], [b, z(b)]], glow(colour, strength * (0.12 + 0.88 * (1 - i / n) ** 2.2), name),
      { bevel: 0, crease: 80, inside: true, n: min(36, k.round(b)) }
    );
  }
}
export const glass = (colour = '#eaf4f8', param = 0.12) => ({ stuff: 'clear', colour, param });

export const arc = (r, from, to, n = 24, z = 0) => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((from + ((to - from) * i) / n) * PI) / 180;
  return [r * cos(a), r * sin(a), z];
});
/** A ring of round wire or tube about z */
export const hoop = (k, R, r, z, stuff, n = r < 1.2 ? 7 : k.fine(12, 7)) => k.lathe(
  circle(r, n).map(([x, y]) => [R + x, z + y]), stuff, { closed: true, crease: 80, bevel: 0 }
);
/** Profile of a dome for lathe: from the rim up to the middle */
export const bowl = (r, high, z = 0, n = 10, power = 1) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (PI / 2) * (i / n);
  return [r * cos(a), z + high * sin(a) ** power];
});

/** Pan head with a cross in it, on the plane of the frame */
export function screw(k, r, stuff = 'steel', turn = 20) {
  k.lathe([[0, 0], [r, 0], [r, r * 0.22], [r * 0.72, r * 0.56], [0, r * 0.66]], stuff, { crease: 50, bevel: r * 0.08 });
  if (!k.near) return;
  for (const t of [turn, turn + 90])
    k.turned('z', t, () => k.block([-r * 0.56, -r * 0.11, r * 0.5], [r * 0.56, r * 0.11, r * 0.68], 'black', { bevel: 0 }));
}
/** Cap screw with a hexagon in it */
export function allen(k, r, stuff = 'black-oxide', high = r * 1.1) {
  k.rod(r, 0, high, stuff, { bevel: r * 0.12 });
  if (k.near) k.prism(circle(r * 0.56, 6), high - 0.02, high + 0.04, 'black', { bevel: 0 });
}
export function bolt(k, r, stuff = 'zinc') {
  k.lathe([[0, 0], [r * 1.25, 0], [r * 1.25, r * 0.16], [0, r * 0.16]], stuff, { bevel: r * 0.05 });
  k.prism(circle(r, 6), r * 0.16, r * 0.85, stuff, { bevel: r * 0.1 });
}
export const lead = (k, path, r, colour = '#141518') => k.pipe(path, r, ['rubber', colour], { sides: k.fine(8, 5) });

/** Points along x for something that has to follow the line it is laid on */
export const along = (from, to, z, y = 0, step = 8) => {
  const n = max(1, round((to - from) / step));
  return Array.from({ length: n + 1 }, (_, i) => [from + ((to - from) * i) / n, typeof y === 'function' ? y(i / n) : y, z]);
};

/** A skin over a net of points: rows of [x, y, z]. Seen from the side to which (along a row) × (from row to row) points */
export function skin(k, rows, stuff, { uv = (x, y) => [x, y], grain = [1, 0, 0], closed = false } = {}) {
  const pen = k.pen(stuff), m = rows.length, n = rows[0].length,
    wrap = (i) => (closed ? (i + n - 1) % (n - 1) : max(0, min(n - 1, i)));
  k.start(pen, m * n, m * n * 2);
  const first = k.pile.n;
  rows.forEach((row, j) => row.forEach((p, i) => {
    const a = sub(row[wrap(i + 1)], row[wrap(i - 1)]), b = sub(rows[min(m - 1, j + 1)][i], rows[max(0, j - 1)][i]),
      N = unit(cross(a, b)), [u, v] = uv(...p);
    k.corner(...p, ...N, u, v, ...grain);
  }));
  for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < n; i++) {
    const a = first + j * n + i, b = a + n;
    k.tri(a, a + 1, b + 1);
    k.tri(a, b + 1, b);
  }
}
/** The outline made smaller or larger about its middle */
export const grown = (outline, k) => outline.map(([x, y]) => [x * k, y * k]);
export const star = (n, R, r, turn = PI / 2) => Array.from({ length: n * 2 }, (_, i) => {
  const a = turn + (PI * i) / n, q = i % 2 ? r : R;
  return [q * cos(a), q * sin(a)];
});
export const heart = (r, n = 40) => Array.from({ length: n }, (_, i) => {
  const t = (2 * PI * i) / n;
  return [(r * 16 * sin(t) ** 3) / 16.5, (r * (13 * cos(t) - 5 * cos(2 * t) - 2 * cos(3 * t) - cos(4 * t) + 2.5)) / 16.5];
});
/** A box with round corners as an outline */
export const rounded = (w, h, r, n = 5) => {
  const out = [], q = min(r, w / 2, h / 2);
  for (const [x, y, from] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]])
    for (let i = 0; i <= n; i++) {
      const a = ((from + (90 * i) / n) * PI) / 180;
      out.push([x * (w / 2 - q) + q * cos(a), y * (h / 2 - q) + q * sin(a)]);
    }
  return out;
};

/** A glass eye of radius R that looks along z, middle at 0. How far it goes round behind: `round`, in degrees from where it looks */
export function eyeball(k, { R, white = '#f5f2ea', iris = '#3f7fb5', pupil, veins = 0, round: far = 180, wide = 0.55 }) {
  const a0 = Math.asin(wide), end = (far * PI) / 180, n = k.fine(16, 8), r = R * wide;
  k.lathe(Array.from({ length: n + 1 }, (_, i) => {
    const a = end + ((a0 - end) * i) / n;
    return [max(0, R * sin(a)), R * cos(a)];
  }), { stuff: 'eyeball', colour: white }, { crease: 80, bevel: 0, n: k.fine(32, 16) });
  for (let i = 0; i < veins; i++) {
    const a = i * 2.4 + 0.3, line = [1.15, 1.0, 0.86, 0.74].map((q, j) => {
      const w = a + 0.16 * sin(i * 5.1 + j * 2.3), s = R * 1.004;
      return [s * sin(q) * cos(w), s * sin(q) * sin(w), s * cos(q)];
    });
    k.pipe(line, R * 0.013, ['gum', '#c2352e'], { sides: 4, step: R * 0.05, size: (t) => 1 - 0.8 * t });
  }
  k.move(0, 0, R * cos(a0), () => {
    k.sheet(
      circle(r, 44), { stuff: 'enamel', colour: iris, pattern: 'iris', pitch: r },
      { thick: 0.05, fine: r / 5, bend: (x, y) => (0.2 * (x * x + y * y)) / r - r * 0.16 }
    );
    k.tube(r * 1.03, r * 0.94, -r * 0.03, r * 0.05, { stuff: 'enamel', colour: '#14100d' });
    k.sheet(pupil, 'black', { thick: 0.08, fine: r / 4, bend: (x, y) => (0.2 * (x * x + y * y)) / r - r * 0.12 });
    k.lathe([[r * 1.04, -r * 0.01], ...bowl(r * 1.02, r * 0.42, 0, 9)], lens(), { crease: 80, bevel: 0 });
  });
}
/** A lid of a ball of radius R: a piece of shell that folds over it. side: 1 the upper, -1 the lower. rest: 0 open … 1 shut */
export function lid(k, R, { side = 1, rest = 0.1, stuff, lashes = 0, blink = 4.3, span = 92 }) {
  const open = side > 0 ? 58 : 48, turn = side > 0 ? 62 : 46;
  const words = side > 0 ? { open: 0, closed: 1, sleepy: 0.62, angry: 0.44, calm: rest, dizzy: 0.5 }
    : { open: 0, closed: 1, sleepy: 0.35, angry: 0.5, calm: rest * 0.6, dizzy: 0.3 };
  k.joint(side > 0 ? 'upper' : 'lower', {
    kind: 'servo', axis: [side, 0, 0], range: [0, turn], rest: side > 0 ? rest : rest * 0.6, quick: 11, startle: 0.2, blink, words
  }, () => {
    const n = k.fine(9, 5), m = k.fine(18, 9),
      shell = (o, back) => Array.from({ length: n + 1 }, (_, j) => Array.from({ length: m + 1 }, (_, i) => {
      const a = PI * (i / m), b = (side * (open + (span * (back ? n - j : j)) / n) * PI) / 180;
      return [-side * o * cos(a), o * sin(a) * sin(b), o * sin(a) * cos(b)];
    }));
    skin(k, shell(R * 1.05), stuff);
    skin(k, shell(R * 1.005, true), stuff);
    const edge = shell(R * 1.03)[0];
    k.pipe(edge, R * 0.05, stuff, { sides: 8, ends: 'round' });
    for (let i = 0; i < lashes; i++) {
      const [x, y, z] = edge[round(m * (0.18 + (0.64 * i) / max(1, lashes - 1)))], l = Math.hypot(x, y, z),
        at = (q, h) => [(x / l) * R * q, (y / l) * R * q + h * R, (z / l) * R * q];
      k.pipe(
        [at(1.04, 0), at(1.25, side * 0.04), at(1.42, side * 0.16)], R * 0.035, 'black', { sides: 5, size: (t) => 1 - 0.85 * t }
      );
    }
  });
}
/** A lid of sheet metal over the upper part of a lamp: 0 open, 1 shut. It is what makes a lamp look tired or cross */
export function eyelid(k, outline, z, share, { slant = 0, stuff, name = 'lid' }) {
  if (!(share > 0.02)) return;
  const ys = outline.map((p) => p[1]), top = max(...ys), low = min(...ys), at = top - (top - low) * share,
    cutAt = (x) => at + slant * x, cut = [];
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length], a = p[1] - cutAt(p[0]), b = q[1] - cutAt(q[0]);
    if (a >= 0) cut.push(p);
    if (a * b < 0) { const t = a / (a - b); cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  if (cut.length < 3) return;
  k.joint(name, {
    kind: 'servo', at: [0, top, z], axis: [1, 0, 0], range: [0, -72], rest: 0, quick: 5, startle: 0.1,
    words: { open: 1, calm: 0, closed: 0 }
  }, () => {
    k.prism(cut, z, z + 1.1, stuff, { bevel: 0.35 });
    const edge = cut.filter((p) => abs(p[1] - cutAt(p[0])) < 0.01).sort((a, b) => a[0] - b[0]);
    if (edge.length > 1) k.pipe([edge[0], edge.at(-1)].map(([x, y]) => [x, y, z + 0.9]), 0.8, stuff, { sides: 6, ends: 'round' });
  });
}
