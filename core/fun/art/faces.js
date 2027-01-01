// Typefaces of the print shop. All of them are outlines in the end.
//   writeText('NO 7', { face, size, align, space }) → { loops, width }       size: height of a capital, mm; middle of the capitals at 0
//   FACES                                           name → (text, size, space) → { loops, width }
//   strokeText(text, size)                          the same words as single lines: for neon tube and thread
import { letterOutlines } from '../../geometry.js';
import { grown, joined, solve, strokeOf } from './pen.js';
import { columnsOf, writeStrokes } from './strokes.js';

const { abs, atan2, cos, sin, PI, hypot, min } = Math;
const sign = (weight) => (text, size, space) => {
  const { contours, width } = letterOutlines(text, size, { weight, spacing: space * size });
  return { loops: solve([contours], (s) => s), width };
};
const sheared = (loops, k) => loops.map((l) => l.map(([x, y]) => [x + y * k, y]));

// Bars of card hold the middles of the letters: cut upright through every hole
function stencil(text, size, space) {
  const { loops, width } = sign(800)(text, size, space + 0.06), bars = [], area = (p) => p.reduce((s, a, k) => {
    const b = p[(k + 1) % p.length];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
  for (const hole of loops) {
    if (area(hole) >= 0) continue;
    const xs = hole.map((p) => p[0]), x = (min(...xs) + Math.max(...xs)) / 2, w = size * 0.075;
    bars.push([[x - w / 2, -size], [x + w / 2, -size], [x + w / 2, size], [x - w / 2, size]]);
  }
  return { loops: bars.length ? solve([loops, bars], (a, b) => a.subtract(b)) : loops, width };
}

// A brush is fat in the middle of a stroke and runs dry at its end. No two strokes are the same
function brush(text, size, space) {
  const { lines, width } = writeStrokes(text, size, { space: 1.9 + space * 6 }), parts = lines.map((line, n) => {
    const wild = line.map(([x, y], k) => [x + size * 0.02 * sin(n * 7 + k * 1.3), y + size * 0.025 * cos(n * 5 + k)]),
      press = (t) => size * (0.09 + 0.15 * sin(PI * min(1, 0.22 + t * 0.95)) ** 0.8);
    return strokeOf(wild, press);
  });
  const dry = lines.flatMap((line, n) => {
    const [a, b] = line.slice(-2), l = hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    return [-1, 0, 1].map((k) => {
      const s = size * (0.05 + 0.03 * abs(sin(n * 3 + k))), o = k * size * 0.045;
      const p = [b[0] - u[1] * o, b[1] + u[0] * o];
      return strokeOf(
        [[p[0] - u[0] * s, p[1] - u[1] * s], [p[0] + u[0] * s * 2.2, p[1] + u[1] * s * 2.2]], (t) => size * 0.035 * (1 - t * 0.8)
      );
    });
  });
  return { loops: joined(...parts, ...dry), width };
}

// A broad nib held at 35 degrees: thick one way, thin the other
function chisel(text, size, space) {
  const { lines, width } = writeStrokes(text, size, { space: 2.1 + space * 6 }), a = (35 * PI) / 180, w = size * 0.17,
    nib = [cos(a) * w / 2, sin(a) * w / 2], thin = size * 0.03;
  const parts = lines.flatMap((line) => line.slice(1).map((b, k) => {
    const p = line[k];
    return solve(
      [
        [
          [p[0] - nib[0], p[1] - nib[1]], [p[0] + nib[0], p[1] + nib[1]], [b[0] + nib[0], b[1] + nib[1]],
          [b[0] - nib[0], b[1] - nib[1]]
        ].map((q) => q)
      ].map((q) => [atan2(...turnOf(q)) < 0 ? [...q].reverse() : q]),
      (s) => s.offset(thin, 'Round', 2, 12)
    );
  }));
  return { loops: joined(...parts), width };
}
const turnOf = ([a, b, c]) => [(b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), 1];

const drawnWith = (thick, more = {}) => (text, size, space) => {
  const { lines, width } = writeStrokes(text, size, { space: 1.5 + (more.space ?? 0) + space * 6 }),
    loops = joined(...lines.map((line) => strokeOf(line, size * thick, more)));
  return { loops: more.fat ? grown(loops, size * more.fat) : loops, width };
};

function pixels(text, size) {
  const c = size / 7, cols = columnsOf(text), loops = [];
  cols.forEach((bits, x) => {
    for (let y = 0; y < 8; y++) if (bits & (1 << y)) {
      const [u, v] = [(x - cols.length / 2) * c, (3.5 - y) * c];
      loops.push([[u, v - c], [u + c, v - c], [u + c, v], [u, v]]);
    }
  });
  return { loops: solve([loops], (s) => s), width: cols.length * c };
}

const SEGMENTS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
  A: 'abcefg', B: 'cdefg', C: 'adef', D: 'bcdeg', E: 'adefg', F: 'aefg', H: 'bcefg', I: 'ef', J: 'bcd', L: 'def', N: 'ceg',
  O: 'cdeg', P: 'abefg', R: 'eg', S: 'afgcd', T: 'defg', U: 'bcdef', Y: 'bcdfg', '-': 'g', ' ': ''
};
function seven(text, size, space) {
  const w = size * 0.5, t = size * 0.105, g = t * 0.12, step = w + size * (0.2 + space), loops = [], h = size / 2;
  const bar = (x0, y0, x1, y1) => {
    const l = hypot(x1 - x0, y1 - y0), [u, v] = [(x1 - x0) / l, (y1 - y0) / l],
      at = (s, o) => [x0 + u * s - v * o, y0 + v * s + u * o];
    loops.push(
      [at(g, 0), at(g + t / 2, -t / 2), at(l - g - t / 2, -t / 2), at(l - g, 0), at(l - g - t / 2, t / 2), at(g + t / 2, t / 2)]
    );
  };
  const chars = [...text.toUpperCase()], width = chars.length * step - size * (0.2 + space);
  chars.forEach((ch, k) => {
    const x = k * step - width / 2, on = SEGMENTS[ch] ?? 'g', y = h - t / 2, r = x + w;
    for (const s of on)
      bar(
        ...{
          a: [x, y, r, y], g: [x, 0, r, 0], d: [x, -y, r, -y], f: [x, 0, x, y], b: [r, 0, r, y], e: [x, -y, x, 0], c: [r, -y, r, 0]
        }[s]
      );
  });
  return { loops: sheared(loops, 0.12), width };
}

// Racing letters lean forward, and the air has cut lines into them
function racer(text, size, space) {
  const { loops, width } = sign(800)(text, size, space + 0.02), cuts = [0.14, -0.12].map((y, k) => {
    const t = size * (0.05 - k * 0.012), from = -width / 2 - size, to = -width / 2 + width * (0.55 - k * 0.2);
    return [[from, y * size], [to, y * size + t * 0.45], [from, y * size + t]];
  });
  return { loops: sheared(solve([loops, cuts], (a, b) => a.subtract(b)), 0.3), width };
}

// Their descriptions are in ../faces-said.js: the page needs those, and cannot load this file
export const FACES = {
  park: sign(700), black: sign(800), thin: sign(300), racer, stencil, brush, chisel, bubble: drawnWith(0.34, { space: 1.6 }), tube: drawnWith(0.075), pixel: pixels, seven,
  marker: (text, size, space) => { const r = drawnWith(0.13)(text, size, space); return { ...r, loops: sheared(r.loops, 0.1) }; },
};

export function writeText(text, { face = 'park', size = 20, align = 'centre', space = 0 } = {}) {
  const one = FACES[face]; if (!one) throw new Error(`There is no typeface "${face}". There is ${Object.keys(FACES).join(', ')}.`);
  const { loops, width } = one(text, size, space), dx = align === 'left' ? width / 2 : align === 'right' ? -width / 2 : 0;
  return { loops: dx ? loops.map((l) => l.map(([x, y]) => [x + dx, y])) : loops, width };
}
export const strokeText = (text, size, more) => writeStrokes(text, size, more);
