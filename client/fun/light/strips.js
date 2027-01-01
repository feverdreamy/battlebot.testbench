// Lamps in a row: strips, tubes, strings of bulbs. They run along x from 0 to s.long; y is across, z off the surface.
import { writeStrokes } from '../../../core/fun/art/strokes.js';
import { clamp, hash } from '../maker.js';
import { glow } from './bits.js';

const { floor, max, min, PI, round, sin } = Math;
// so many groups of lamps are switched apart: enough for a light that runs
const PHASES = 6;
const group = (k) => `run${k % PHASES}`;

// White board, a lamp every `gap` mm, solder pads between, under clear silicone
function strip(
  k, s, { gap = s.takes.gap ?? 8.3, board = '#eef0f2', wide = min(s.wide, 10), power = 0.09, along = 1, hues = s.colours } = {}
) {
  const n = max(1, floor(s.long / gap)), from = (s.long - (n - 1) * gap) / 2, half = wide / 2;
  k.prism(
    [[[0, -half], [s.long, -half], [s.long, half], [0, half]]], 0.15, 0.55, { stuff: 'plastic', colour: board }, { bevel: 0.1 }
  );
  for (let i = 0; i < n; i++) {
    const x = from + i * gap, name = along ? group(i) : 'main', colour = hues[i % hues.length];
    k.move(x, 0, 0.55, () => {
      k.block([-2.5, -2.5, 0], [2.5, 2.5, 1.3], 'white', { bevel: 0.2 });
      k.move(0, 0, 1.31, () => k.rod(1.9, 0, 0.12, glow(colour, 0.45, name)));
      if (k.near && gap > 7)
        for (const y of [-1.6, 1.6]) k.block([gap / 2 - 1.1, y - 0.8, 0], [gap / 2 + 1.1, y + 0.8, 0.15], 'copper', { bevel: 0 });
    });
    // one glow for every few lamps: the eye cannot tell, and there are only so many cards
    const every = max(1, round(24 / gap));
    if (i % every === (every >> 1) || n < every)
      k.lamp({ at: [x, 0, 2.2], out: [0, 0, 1], colour, power: power * every, size: 9, name, spread: 150 });
  }
  if (!s.closed) k.pipe([[0.5, 0, 0.7], [-5, 0.6, 1], [-11, 0.9, 0.6]], 0.8, ['rubber', '#c4161c'], { sides: 6 });
}

/** A glowing tube along a line, for this file and for words of neon */
export function glowTube(
  k, path, r, colour, { name = 'main', every = 34, power = 0.32, closed = false, out = [0, 0, 1], strength = 1 } = {}
) {
  k.pipe(path, r, glow(colour, strength, name, { pattern: 'tube' }), { closed, ends: 'round', sides: k.fine(12, 8) });
  let left = every / 2;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i], path[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    while (left < l) {
      const t = left / l;
      k.lamp({ at: a.map((x, j) => x + (b[j] - x) * t), out, colour, power, size: r * 3.4, name, spread: 'all' });
      left += every;
    }
    left -= l;
  }
}
const straight = (long, z, y = 0) => Array.from(
  { length: max(2, round(long / 9)) }, (_, k, n = max(2, round(long / 9))) => [(long * k) / (n - 1), y, z]
);

// Profiles of coloured bulbs, from the socket up
const BULB = {
  pear: [[0, 6], [2.6, 6], [4.4, 9], [4.9, 12], [4, 15.5], [2, 19], [0, 20.5]],
  globe: [[0, 6], [2.6, 6], [3.2, 7.2], [6.2, 9.6], [7.4, 13.4], [6.4, 17.4], [3.6, 20], [0, 20.8]],
  candle: [[0, 6], [2.6, 6], [3.4, 10], [3.2, 15], [2.1, 20], [1, 23.6], [0.4, 26], [0, 26.6]],
};

export const strips = {
  'led-strip': (k, s) => strip(k, s),
  'led-strip-pixels': (k, s) => strip(k, s, { board: '#17181c' }),
  underglow: (k, s) => strip(k, s, { board: '#17181c', power: 0.16 }),
  'neon-tube'(k, s) {
    const n = clamp(round(s.takes.lines), 1, 4), r = (s.wide / 2) * (n > 1 ? 0.8 : 1);
    for (let q = 0; q < n; q++) {
      const y = (q - (n - 1) / 2) * r * 2.3;
      k.sweep(
        straight(s.long, r * 0.55, y), [[-r, -r * 0.5], [r, -r * 0.5], [r, r * 0.2], [-r, r * 0.2]],
        { stuff: 'rubbery', colour: '#e9e9ec' }, { closed: s.closed }
      );
      glowTube(
        k, straight(s.long, r * 1.05, y), r * 0.82, s.colours[q % s.colours.length],
        { closed: s.closed, name: `run${q}`, power: 0.32 / n, strength: 0.4 }
      );
    }
  },
  // Bent by a glass blower: one tube to a stroke, held off a clear plate by little glass feet
  'neon-word'(k, s) {
    const text = (s.text || 'OPEN').slice(0, 16), once = writeStrokes(text, 10),
      size = min((10 * s.size * 0.86) / once.width, s.size * 0.5);
    const { lines, width } = writeStrokes(text, size), r = max(1.1, size * 0.05), z = max(5, size * 0.2),
      lid = Math.abs(k.way.up?.[2] ?? 0) > 0.7;
    const wide = width + size * 0.7, high = size * 1.7, back = s.takes.plate, bare = back === 'none',
      plate = {
        clear: { stuff: 'clear', colour: '#dfe8ee' }, black: ['gloss', '#101114'], wood: { stuff: 'lacquer', colour: '#6b3a1c' },
        mirror: 'chrome'
      }[back];
    (lid ? (draw) => draw(k) : (draw) => k.facing({ z: 'off', y: 'up' }, draw))(() => {
      const [a, b] = [wide / 2, high / 2];
      if (!bare) k.prism([[[-a, -b], [a, -b], [a, b], [-a, b]]], 0, 1.6, plate, { bevel: 0.3 });
      if (!bare) for (const x of [-1, 1])
        for (const y of [-1, 1])
          k.move(x * (a - size * 0.12), y * (b - size * 0.12), 0, () => k.rod(max(1.4, size * 0.05), 0, 3, 'chrome'));
      for (const line of lines) {
        const path = line.map(([x, y]) => [x, y, z]);
        glowTube(k, path, r, s.colours[0], { every: size * 0.7, power: 0.16, strength: 0.5 });
        // where a tube ends it goes back through the plate, painted black
        for (const [x, y] of [line[0], line.at(-1)])
          k.pipe([[x, y, z], [x, y, bare ? 0.2 : 1.4]], r * 1.12, ['rubber', '#141518'], { sides: 8 });
      }
      k.pipe(
        [[a * 0.6, -b * 0.7, 1.8], [a * 0.8, -b * 0.95, 3], [a * 0.95, -b * 1.2, 1.5]], 1, ['rubber', '#141518'], { sides: 6 }
      );
    });
  },
  'christmas-lights'(k, s) {
    const gap = s.takes.gap, n = max(2, round(s.long / gap)), wire = [];
    for (let i = 0; i <= n * 6; i++) {
      const x = (s.long * i) / (n * 6), t = (i % 6) / 6;
      wire.push([x, 1.5 * sin(x * 0.4), 2.4 + 4 * hash(floor(i / 6)) * sin(PI * t)]);
    }
    k.pipe(wire, 1.1, ['rubber', '#1f4a2a'], { sides: 6 });
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * (s.long / n), colour = s.colours[i % s.colours.length], name = `bulb${i % 4}`,
        lean = (hash(i * 3.1) - 0.5) * 50;
      k.on({ at: [x, 0, 3], out: [sin(lean / 57), (hash(i) - 0.5) * 1.1, 1] }, () => {
        k.rod(2.6, 0, 6, ['plastic', '#1f4a2a']);
        k.lathe(BULB[s.takes.shape], glow(colour, 0.3, name), { crease: 60 });
        k.lamp({ at: [0, 0, 12], out: [0, 0, 1], colour, power: 0.24, size: 9, name, spread: 'all' });
      });
    }
  },
};
