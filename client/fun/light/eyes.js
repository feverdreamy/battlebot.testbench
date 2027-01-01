// Eyes. The one thing everybody looks at first, so they get more corners than anything else. Middle at 0, size is their width.
import { circle, clamp } from '../maker.js';
import { eyelid, glow, lens, screw, skin } from './bits.js';

const { PI, acos, cos, hypot, max, min, round, sin, sqrt } = Math;

// A pupil on a ball: the outline is flat, the ball gives it depth. kind: round, slit (upright), goat (lying)
export function pupilOf(kind, r) {
  const n = 40,
    at = (a) => (
      kind === 'round' ? [cos(a) * r * 0.5, sin(a) * r * 0.5] : kind === 'goat'
        ? [Math.sign(cos(a)) * r * 0.62 * Math.abs(cos(a)) ** 0.7, sin(a) * r * 0.24]
        : [cos(a) * r * 0.2 * (1 - 0.35 * Math.abs(sin(a))), sin(a) * r * 0.86]
    );
  return Array.from({ length: n }, (_, k) => at((2 * PI * k) / n));
}

/** A doll's glass eye: a bowl of colour behind a clear dome. lit: the iris glows. r: of the iris */
function glass(k, { r, iris, rim, pupil, lit = false, white = null }) {
  const R = r * (white ? 1.55 : 1.16), dome = (o, high) => Array.from({ length: 12 }, (_, i) => {
    const a = (PI / 2) * (i / 11);
    return [o * cos(a), high * sin(a)];
  });
  if (white)
    k.lathe([[R, 0], ...dome(R, R * 0.8).filter(([x]) => x > r * 1.02), [r * 1.02, R * 0.55]], 'eyeball', { crease: 80, bevel: 0 });
  const z = white ? R * 0.52 : r * 0.12,
    bowl = lit ? glow(iris, 0.3, 'main', { pattern: 'iris', pitch: r })
      : { stuff: 'enamel', colour: iris, pattern: 'iris', pitch: r };
  k.move(0, 0, z, () => {
    k.sheet(
      Array.from({ length: 48 }, (_, i) => [r * cos((2 * PI * i) / 48), r * sin((2 * PI * i) / 48)]), bowl,
      { thick: 0.05, fine: r / 6, bend: (x, y) => (0.22 * (x * x + y * y)) / r }
    );
    k.tube(r * 1.1, r * 0.95, -0.2, r * 0.26, lit ? glow(rim, 0.3) : { stuff: 'enamel', colour: rim });
    k.move(
      0, 0, r * 0.04,
      () => k.sheet(
        pupilOf(pupil, r), { stuff: 'black', colour: '#040303' },
        { thick: 0.1, fine: r / 4, bend: (x, y) => (0.24 * (x * x + y * y)) / r + 0.05 }
      )
    );
    k.lathe([[r * 1.1, 0], ...dome(r * 1.1, r * 0.72)], lens('#ffffff', 0.08), { crease: 80, bevel: 0 });
  });
}
const SEAT = { black: ['resin', '#1d0f0c'], brass: 'brass', bone: ['tooth', '#e9dcc0'] };
const seat = (k, r, stuff) => k.lathe(
  [[0, -0.2], [r * 1.12, -0.2], [r * 1.22, r * 0.1], [r * 1.18, r * 0.24], [r * 1.02, r * 0.26], [r * 0.98, r * 0.1]], stuff,
  { crease: 50 }
);

export const eyes = {
  'googly-eyes'(k, s) {
    const R = s.size / 2, r = R * s.takes.pupil, [white, black] = s.colours, deep = max(2.4, R * 0.42), room = R * 0.93 - r;
    k.lathe([[0, 0], [R, 0], [R, 0.7], [R * 0.985, 0.7], [0, 0.72]], { stuff: 'card', colour: white, gloss: 0.6 }, { bevel: 0.15 });
    k.joint(
      'pupil', { kind: 'googly', room, at: [0, 0, 1], axis: [0, 0, 1] },
      () => k.lathe([[0, 0.8], [r, 0.8], [r, 1.9], [0, 1.9]], { stuff: 'card', colour: black, gloss: 0.7 }, { bevel: 0.25 })
    );
    const dome = Array.from({ length: 11 }, (_, i) => {
      const a = (PI / 2) * (i / 10);
      return [R * 0.985 * cos(a), 0.7 + deep * sin(a) ** 0.8];
    });
    k.lathe(
      [[R * 1.02, 0.35], [R * 1.02, 0.7], ...dome], { stuff: 'clear', colour: '#ffffff', param: 0.05 }, { crease: 80, bevel: 0 }
    );
    // a lid of coloured plastic stuck on the dome: how awake it looks is a matter of 5 mm
    const share = clamp(s.takes.lid, 0, 0.9);
    if (share > 0.03) {
      const paint = { stuff: 'plastic', colour: s.colours[2] ?? '#e8703a' }, low = R * (1 - 2 * share), over = R * 1.035,
        z = (x, y) => { const a = acos(min(1, hypot(x, y) / over)); return 0.75 + deep * 1.09 * sin(a) ** 0.8; },
        rows = Array.from({ length: k.fine(9, 5) + 1 }, (_, j, all = k.fine(9, 5)) => {
          const y = low + (over * 0.999 - low) * sin((PI / 2) * (j / all)), half = sqrt(max(0, over * over - y * y));
          return Array.from({ length: k.fine(20, 10) + 1 }, (_, i, n = k.fine(20, 10)) => {
            const x = half * -cos((PI * i) / n);
            return [x, y, z(x, y)];
          });
        });
      skin(k, rows, paint);
      k.pipe(rows[0], R * 0.035, paint, { smooth: false, sides: 7, ends: 'round' });
      if (s.takes.lashes) for (let i = 0; i < 7; i++) {
        const p = rows[0][round((rows[0].length - 1) * (0.16 + 0.68 * (i / 6)))], a = (i / 6 - 0.5) * 1.5;
        k.pipe(
          [
            p, [p[0] + R * 0.2 * sin(a), p[1] - R * 0.1, p[2] + R * 0.16],
            [p[0] + R * 0.42 * sin(a), p[1] - R * 0.06, p[2] + R * 0.34]
          ],
          R * 0.03, 'black', { sides: 5, size: (t) => 1.1 - 0.9 * t }
        );
      }
    }
  },
  'glass-eye'(k, s) {
    const r = s.size * 0.32;
    k.lathe([[0, 0], [s.size / 2, 0], [s.size / 2, 1.5]], 'eyeball', { bevel: 0.4 });
    if (s.takes.setting === 'claws') {
      // set as a jeweller would: a ring and eight claws over its edge
      k.lathe(
        [[r * 1.5, 0], [r * 1.72, 0], [r * 1.72, r * 0.3], [r * 1.62, r * 0.42], [r * 1.5, r * 0.3]], 'brass',
        { closed: true, bevel: 0.1 }
      );
      k.around(
        8,
        () => k.pipe(
          [[r * 1.64, 0, r * 0.25], [r * 1.6, 0, r * 0.62], [r * 1.36, 0, r * 0.86]], r * 0.09, 'brass',
          { sides: 8, ends: 'round', size: (t) => 1.1 - 0.35 * t }
        )
      );
    } else if (s.takes.setting === 'plate') {
      k.prism([circle(r * 2.0, 8, 0, 0, PI / 8), circle(r * 1.5, 40)], 0, r * 0.26, 'steel', { bevel: 0.3 });
      k.around(8, () => k.move(r * 1.72, 0, r * 0.26, () => screw(k, r * 0.1)));
    }
    glass(k, { r, iris: s.colours[0], rim: s.colours[1], pupil: s.takes.pupil, white: true });
  },
  'glow-eye'(k, s) {
    const r = s.size * 0.41;
    seat(k, r, SEAT[s.takes.seat]);
    if (s.takes.brow > 0)
      eyelid(
        k, circle(r * 1.2, 40), r * 0.9, clamp(s.takes.brow) * 0.62,
        { slant: -(k.way.inside?.[0] ?? 0) * clamp(s.takes.brow) * 0.55, stuff: SEAT[s.takes.seat] }
      );
    glass(k, { r, iris: s.colours[0], rim: s.colours[1], pupil: s.takes.pupil, lit: true });
    k.lamp({ at: [0, 0, r], colour: s.colours[0], power: 0.8, size: r * 1.7, spread: 150 });
  },
  'lidded-eye'(k, s) {
    const R = s.size / 2, [white, iris, lid] = s.colours, r = R * 0.44;
    k.lathe([[0, 0], [R * 1.06, 0], [R * 1.06, R * 0.18], [0, R * 0.18]], 'steel', { bevel: 0.4 });
    k.move(0, 0, R * 0.2, () => {
      k.joint('look', {
        kind: 'servo', axis: [0, 1, 0], range: [-24, 24], rest: 0.5, quick: 9, words: { left: 0, right: 1, open: 0.5, calm: 0.5 }
      }, () => {
        k.ball(R * 0.92, [0, 0, 0], ['eyeball', white]);
        k.on({ at: [0, 0, R * 0.8] }, () => {
          k.lathe(
            [[0, 0.02], [r, -R * 0.12]].reverse(), { stuff: 'enamel', colour: iris, pattern: 'iris', pitch: r }, { bevel: 0 }
          );
          k.prism(pupilOf(s.takes.pupil, r * 0.92), -0.5, 0.35, 'black', { bevel: 0.1 });
          k.lathe([[r, -R * 0.12], [r * 0.7, R * 0.1], [0, R * 0.17]], lens('#ffffff', 0.08), { crease: 80, bevel: 0 });
        });
      });
      for (const side of [1, -1])
        k.joint(side > 0 ? 'upper' : 'lower', {
          kind: 'servo', axis: [side, 0, 0], range: [0, side > 0 ? 62 : 44],
          rest: max(0.12, clamp(s.takes.sleepy) * (side > 0 ? 0.8 : 0.5)), blink: 5.5, quick: 11, startle: 0.2,
          words: { open: 0, closed: 1, sleepy: side > 0 ? 0.66 : 0.4, angry: side > 0 ? 0.48 : 0.42, calm: 0.12, dizzy: 0.8, x: 1 }
        }, () => {
        // a quarter of a ball that folds back over it. Drawn wide open
        const n = 12, m = 14, shell = (o) => Array.from({ length: n + 1 }, (_, j) => Array.from({ length: m + 1 }, (_, i) => {
          const a = PI * (i / m), b = (side * PI * (0.17 + 0.42 * (j / n)));
          return [o * cos(a), o * sin(a) * sin(b), o * sin(a) * cos(b)];
        }));
        const [out, inn] = [shell(R), shell(R * 0.94)], pen = k.pen(['paint', lid]);
        for (const [grid, way] of [[out, 1], [inn, -1]]) {
          k.start(pen, (n + 1) * (m + 1), n * m * 2);
          const at = k.pile.n;
          for (const row of grid) for (const p of row) {
            const l = R * way;
            k.corner(...p, p[0] / l, p[1] / l, p[2] / l, p[0], p[1], 1, 0, 0);
          }
          for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
            const a = at + j * (m + 1) + i, b = a + m + 1;
            if (side * way > 0) { k.tri(a, b, a + 1); k.tri(a + 1, b, b + 1); } else { k.tri(a, a + 1, b); k.tri(a + 1, b + 1, b); }
          }
        }
        const rim = out[0].map((p, i) => p.map((x, c) => (x + inn[0][i][c]) / 2));
        k.pipe(rim, R * 0.045, ['paint', lid], { sides: 8, ends: 'round' });
      });
      for (const x of [-1, 1])
        k.on({ at: [x * R * 1.02, 0, 0], out: [x, 0, 0] }, () => k.rod(R * 0.1, -R * 0.04, R * 0.08, 'brass'));
    });
  },
  eyebrows(k, s) {
    const w = s.size, h = w * 0.2, [c] = s.colours, bushy = s.takes.bushy,
      hinge = k.way.inside ? Math.sign(k.way.inside[0] || 1) : 1;
    k.joint('brow', {
      kind: 'servo', at: [hinge * w * 0.3, 0, 0], axis: [0, 0, hinge], range: [-14, 30], rest: 0.75, quick: 6,
      words: { angry: 1, calm: 0.32, surprised: 0 }
    }, () => {
      const spine = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8 - 0.5;
        return [-hinge * t * w, h * (0.5 - 2.2 * t * t), h * 0.28];
      });
      k.lock(
        spine, (t) => h * (0.85 + 0.3 * sin(PI * min(1, t * 1.1))) * (1 - 0.55 * t ** 3), { stuff: 'felt', colour: c },
        { flat: 0.55 }
      );
      const n = Math.round(k.fine(60, 24) * bushy);
      for (let i = 0; i < n; i++) {
        const t = s.rnd(), x = hinge * (0.5 - t) * w, y = h * (0.5 - 2.2 * (t - 0.5) ** 2) + (s.rnd() - 0.4) * h * 0.7;
        k.lock(
          [
            [x, y, h * 0.3], [x - hinge * h * 0.35, y + h * 0.28, h * 0.62],
            [x - hinge * h * 0.85, y + h * (0.4 + 0.3 * s.rnd()), h * 0.6]
          ],
          h * 0.13, { stuff: 'hair', colour: c }, { flat: 0.8 }
        );
      }
    });
  },
  'spider-eyes'(k, s) {
    const w = s.size, [shell, glow] = s.colours,
      spots = [
        [-0.12, 0, 0.13], [0.12, 0, 0.13], [-0.33, 0.05, 0.085], [0.33, 0.05, 0.085], [-0.19, 0.2, 0.06], [0.19, 0.2, 0.06],
        [-0.43, 0.17, 0.05], [0.43, 0.17, 0.05]
      ];
    k.scaled(
      1, 0.5, 0.3,
      () => k.lathe(
        [[0, 0], [w * 0.5, 0], [w * 0.49, w * 0.12], [w * 0.36, w * 0.3], [0, w * 0.38]], ['hide', shell], { crease: 80 }
      )
    );
    for (const [x, y, r] of spots.slice(0, s.takes.count_of)) {
      const z = w * 0.11 * sqrt(max(0.05, 1 - (x / 0.5) ** 2 - ((y - 0.02) / 0.34) ** 2));
      k.on({ at: [x * w, y * w - w * 0.03, z], out: [x * 0.9, y * 0.9, 1] }, () => {
        k.lathe(
          [[r * w * 1.2, -r * w * 0.4], [r * w * 1.18, r * w * 0.1], [r * w * 0.9, r * w * 0.2]], ['resin', shell],
          { crease: 80, bevel: 0 }
        );
        k.lathe(
          [[r * w, 0], [r * w * 0.8, r * w * 0.55], [r * w * 0.45, r * w * 0.85], [0, r * w * 0.98]],
          { ...k.lit(glow), shade: 0.2 }, { crease: 80 }
        );
        k.lamp({ at: [0, 0, r * w], colour: glow, power: 0.12, size: r * w * 1.8, spread: 160 });
      });
    }
  },
};
