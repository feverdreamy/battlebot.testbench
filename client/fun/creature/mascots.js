// Company for the ride: small figures. One is here as an example.
import { faced } from './form.js';
import { curve } from './heads.js';

const { PI, abs, cos, max, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;

/** A smooth body from a pile of rings: each { at: [x, z], r: [along, across] } */
export function rings(k, list, stuff, { n = k.fine(32, 14), each = k.fine(5, 2), level = false } = {}) {
  const xs = curve(list.map((q) => [q.at[0], 0, q.at[1]]), (list.length - 1) * each),
    rs = curve(list.map((q) => [...q.r, 0]), (list.length - 1) * each), rows = xs.length,
    P = xs.map((c, j) => Array.from({ length: n + 1 }, (_, i) => {
      const a = (2 * PI * i) / n, d = xs[Math.min(rows - 1, j + 1)].map((x, q) => x - xs[max(0, j - 1)][q]),
        l = Math.hypot(...d) || 1, t = level ? [0, 0, 1] : d.map((x) => x / l);
      return [c[0] + rs[j][0] * cos(a) * t[2], rs[j][1] * sin(a), c[2] - rs[j][0] * cos(a) * t[0]];
    }));
  k.start(k.pen(stuff), rows * (n + 1), (rows - 1) * n * 2);
  const first = k.pile.n;
  for (let j = 0; j < rows; j++) for (let i = 0; i <= n; i++) {
    const e = sub(P[j][(i + 1) % n], P[j][(i + n - 1) % n]), g = sub(P[Math.min(rows - 1, j + 1)][i], P[max(0, j - 1)][i]),
      q = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...q) || 1;
    k.corner(...P[j][i], q[0] / l, q[1] / l, q[2] / l, i, j, 0, 0, 1);
  }
  for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < n; i++) {
    const a = first + j * (n + 1) + i, b = a + n + 1;
    k.tri(a, a + 1, b);
    k.tri(a + 1, b + 1, b);
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export const mascots = {
  'rubber-duck'(k, s) {
    const L = s.size, { wears, mood } = s.takes, [yellow, orange, third = '#17181b'] = s.colours,
      skin = { stuff: 'rubbery', colour: yellow };
    faced(k, lies(k) ? { z: 'up', x: 'front' } : { z: 'up', x: 'off' }, () => k.scaled(L, L, L, () => {
      rings(
        k,
        [
          { at: [0, 0], r: [0.02, 0.02] }, { at: [0, 0.01], r: [0.3, 0.24] }, { at: [0.01, 0.12], r: [0.42, 0.33] },
          { at: [-0.01, 0.27], r: [0.4, 0.31] }, { at: [0.06, 0.4], r: [0.25, 0.22] }, { at: [0.13, 0.48], r: [0.15, 0.15] },
          { at: [0.15, 0.55], r: [0.17, 0.17] }, { at: [0.16, 0.66], r: [0.215, 0.205] }, { at: [0.15, 0.78], r: [0.17, 0.165] },
          { at: [0.14, 0.85], r: [0.02, 0.02] }
        ],
        skin, { level: true }
      );
      rings(
        k, [{ at: [-0.26, 0.2], r: [0.12, 0.2] }, { at: [-0.4, 0.3], r: [0.09, 0.13] }, { at: [-0.5, 0.42], r: [0.012, 0.02] }],
        skin
      );
      for (const y of [-1, 1]) {
        k.on(
          { at: [-0.06, y * 0.3, 0.27], out: [0, y, 0.25], up: [-0.4, 0, 1] },
          () => k.scaled(0.62, 1, 0.3, () => k.ball(0.17, [0, 0, 0], skin))
        );
        k.on({ at: [0.327, y * 0.092, 0.735], out: [0.86, y * 0.5, 0.12] }, () => k.scaled(1, 1.25, 0.4, () => {
          k.ball(0.036, [0, 0, 0], ['plastic', '#0b0a0c']);
          k.ball(0.011, [0.012, 0.012, 0.03], ['plastic', '#ffffff']);
        }));
      }
      if (mood !== 'calm')
        for (const y of [-1, 1])
          k.pipe(
            [
              [0.345, y * 0.035, mood === 'cross' ? 0.755 : 0.825], [0.33, y * 0.09, mood === 'cross' ? 0.79 : 0.81],
              [0.28, y * 0.145, mood === 'cross' ? 0.82 : 0.775]
            ],
            0.011, ['plastic', '#0b0a0c'], { ends: 'round' }
          );
      if (wears === 'shades') {
        for (const y of [-1, 1])
          k.on(
            { at: [0.352, y * 0.085, 0.735], out: [1, y * 0.32, 0.05], up: [0, 0, 1] },
            () => k.prism(
              [[[-0.075, 0.045, 0.012], [0.075, 0.045, 0.012], [0.06, -0.04, 0.03], [-0.06, -0.04, 0.03]]], -0.01, 0.008,
              { stuff: 'lacquer', colour: third }, { bevel: 0.004 }
            )
          );
        for (const y of [-1, 1])
          k.pipe(
            [[0.32, y * 0.16, 0.76], [0.2, y * 0.212, 0.765], [0.1, y * 0.205, 0.75]], 0.012, { stuff: 'lacquer', colour: third }
          );
      }
      if (wears === 'helmet') k.move(0.15, 0, 0.76, () => {
        k.lathe(
          Array.from({ length: 9 }, (_, i) => [0.215 * cos((PI * i) / 16), 0.04 + 0.14 * sin((PI * i) / 16)]),
          { stuff: 'tin', colour: third === '#17181b' ? '#8a939c' : third }, { crease: 80, bevel: 0 }
        );
        k.lathe([[0.2, 0.02], [0.235, 0.02], [0.235, 0.05], [0.2, 0.05]], { stuff: 'gilt' }, { bevel: 0.008 });
        k.lathe([[0.03, 0.175], [0.018, 0.23], [0, 0.29]], { stuff: 'gilt' });
      });
      if (wears === 'horns')
        for (const y of [-1, 1])
          k.pipe(
            curve([[0.13, y * 0.12, 0.82], [0.13, y * 0.2, 0.9], [0.14, y * 0.19, 1.0]], 10), 0.04, ['rubbery', '#c8141f'],
            { size: (t) => 1.02 - t, ends: 'round' }
          );
      k.on({ at: [0.35, 0, 0.645], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        k.scaled(1, 0.36, 1, () => k.ball(0.1, [0, 0.03, 0.02], { stuff: 'rubbery', colour: orange }));
        k.scaled(0.82, 0.26, 0.8, () => k.ball(0.1, [0, -0.12, 0.01], { stuff: 'rubbery', colour: orange }));
      });
    }));
  },
};
