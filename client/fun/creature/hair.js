// Beards and wigs: locks of real fibre, tied into a net, combed, waxed, curled round a pencil.
import { add, blend, clamp, hash, mix, unit } from '../maker.js';

import { curve, facing, fibre, frames, lies, list, loft, ring, shaded, smooth, standing, strandOf, surface } from './form.js';
import { bowOf } from './ribbon.js';

const { PI, abs, cos, max, min, round, sin, sqrt } = Math, TAU = 2 * PI;
/** Three locks round each other */
export function braid(k, path, r, colour, { turns = 5, ends = 0.35 } = {}) {
  const n = path.length;
  for (let j = 0; j < 3; j++) {
    const line = path.map((p, i) => {
      const t = i / (n - 1), a = TAU * (t * turns + j / 3), q = r * (1 - (1 - ends) * t),
        way = unit(add(path[min(n - 1, i + 1)], path[max(0, i - 1)], -1)),
        x = unit([way[1], -way[0], 0.0001]), z = [0, 0, 1];
      return add(add(p, x, q * 0.72 * sin(a)), z, q * 0.42 * sin(2 * a));
    });
    k.lock(
      line, (t) => r * 1.12 * (1 - (1 - ends) * t), fibre(strandOf(colour, j * 5 + 1), r * 0.09),
      { flat: 0.72, step: k.fine(r * 0.55, r * 1.4) }
    );
  }
}
/** A ring that holds a braid together */
const bead = (k, at, way, r, colour) => k.on({ at, out: way }, () => {
  k.lathe(
    [
      [r * 0.72, -r * 0.6], [r * 1.0, -r * 0.62], [r * 1.1, -r * 0.4], [r * 1.0, -r * 0.1], [r * 1.0, r * 0.1], [r * 1.1, r * 0.4],
      [r * 1.0, r * 0.62], [r * 0.72, r * 0.6]
    ],
    { stuff: 'gilt', colour }, { crease: 35 }
  );
});

export const hair = {
  beard(k, s) {
    const W = s.size, { kind, wave } = s.takes,
      L = W * s.takes.long * { full: 1, goatee: 1.0, wizard: 1.75, braids: 1.35, chops: 0.62 }[kind],
      [c, gold = '#c79a3e'] = s.colours,
      half = W * { full: 0.46, goatee: 0.17, wizard: 0.4, braids: 0.44, chops: 0.5 }[kind];
    facing(k, () => {
      // the net it is knotted into; only its upper edge is seen
      const chin = (u) => [
        half * sin((u - 0.5) * PI) * (1 - 0.06 * cos((u - 0.5) * TAU)),
        -W * 0.12 * cos((u - 0.5) * PI) ** (kind === 'chops' ? 0.3 : 0.8) + (kind === 'chops' ? W * 0.05 : 0), W * 0.012
      ];
      surface(k, k.fine(30, 14), 2, (u, v) => {
        const p = chin(u), high = min(1, 7 * min(u, 1 - u));
        return [p[0] * (1 - 0.06 * (1 - v)), p[1] + W * (0.038 * high * (1 - v) - 0.03 * v), W * (0.006 + 0.02 * v)];
      }, { stuff: 'felt', colour: shaded(c, -0.5) }, { flip: true, thick: 0.6 });
      const rows = k.fine(5, 2), each = k.fine(kind === 'goatee' ? 14 : 28, 9);
      k.limp(() => {
        for (let r = 0; r < rows; r++) for (let i = 0; i < each; i++) {
          const u = clamp((i + 0.5 + 0.5 * (r % 2) + 0.3 * (hash(i * 5 + r) - 0.5)) / each, 0.01, 0.99), id = r * 40 + i,
            a = chin(u), side = 2 * u - 1, bare = kind === 'chops' && abs(side) < 0.34, up = 1 - r / rows;
          if (bare || (kind === 'braids' && r < 2 && abs(side) < 0.72)) continue;
          // the first ones are the lowest and longest; each row above lies on the one below it and is shorter
          const out = W * (0.02 + 0.13 * (1 - up)),
            curtain = kind === 'wizard' ? 1 - 0.62 * abs(side) ** 0.9 : kind === 'full' ? 1 - 0.42 * side * side : kind === 'chops'
              ? 0.55 + 0.45 * abs(side) : 1 - 0.3 * abs(side),
            l = L * curtain * (0.7 + 0.34 * hash(id)) * (0.62 + 0.38 * up), tipX = kind === 'wizard' || kind === 'goatee'
              ? a[0] * 0.24 : kind === 'chops' ? a[0] * 1.14 : a[0] * (0.8 + 0.12 * (1 - up)),
            bend = (0.12 + wave) * W * 0.085, w = (t) => W * (kind === 'goatee' ? 0.036 : 0.044) * (0.75 + 0.5 * hash(id * 3)) * (
              0.55 + 0.7 * sin(PI * min(1, 0.12 + t * 0.8))
            ) * (1 - 0.95 * t ** 2.6);
          const steps = k.fine(7, 4),
            path = list(
              steps + 1,
              (j, t) => [
                mix(a[0], tipX, t ** 0.8) + bend * sin(t * 7 + id * 1.9) * t, a[1] + W * 0.026 - l * t ** 1.1,
                W * 0.014 + out * sin(PI * min(1, 0.12 + t * 0.66)) + bend * 0.7 * cos(t * 8 + id) * t
              ]
            );
          k.lock(path, w, fibre(strandOf(c, id, 0.15), W * 0.0052), { flat: 0.55, step: l / (wave > 0.4 ? 11 : 8) });
        }
      }, { from: [0, 0, 0], long: L * 1.05, most: L * 0.14 });
      if (kind === 'braids') for (const [x, long] of [[-0.2, 0.86], [0.2, 0.92], [0, 1]]) {
        const top = [x * W, -W * 0.13, W * 0.13], end = [x * W * 0.86, -W * 0.13 - L * long * 0.78, W * 0.1],
          line = curve([top, add(top, [0, -L * 0.25, W * 0.05]), end], k.fine(26, 12));
        k.limp(() => {
          braid(k, line, W * 0.062, c, { turns: 4.2 * long, ends: 0.62 });
          for (let i = 0; i < k.fine(9, 5); i++) {
            const a = i * 2.4;
            k.lock(
              [
                end, add(end, [W * 0.03 * cos(a), -W * 0.07, W * 0.024 * sin(a)]),
                add(end, [W * 0.04 * cos(a), -W * (0.13 + 0.05 * hash(i)), W * 0.03 * sin(a)])
              ],
              W * 0.03, fibre(strandOf(c, i), W * 0.0052)
            );
          }
        }, { from: top, long: L, most: L * 0.13 });
        k.move(0, 0, 0, () => bead(k, add(end, [0, W * 0.012, 0]), [0, 1, 0.05], W * 0.046, gold));
      }
    });
  },

  // Knotted on a strip of lace, glued to the lip. Each half is a bundle of hair round one line, waxed together where that line ends
  moustache(k, s) {
    const W = s.size, { kind, full, grey } = s.takes, c = s.colours[0],
      tone = (i) => strandOf(hash(i * 7.3) < grey ? blend(c, '#d6d1c8', 0.35 + 0.5 * hash(i * 3.3)) : c, i, 0.13),
      fat = 0.55 + 0.45 * full,
      [line, r, end] = {
        handlebar: [
          [
            [0.012, 0.03, 0.04], [0.13, -0.012, 0.066], [0.29, -0.05, 0.056], [0.41, -0.015, 0.036], [0.47, 0.07, 0.03],
            [0.425, 0.135, 0.032], [0.38, 0.1, 0.034]
          ],
          0.058, 0.12
        ],
        walrus: [
          [[0.012, 0.05, 0.05], [0.12, 0.012, 0.085], [0.25, -0.07, 0.08], [0.33, -0.18, 0.06], [0.355, -0.3, 0.045]], 0.105, 0.5
        ],
        pencil: [[[0.022, 0.0, 0.014], [0.17, -0.012, 0.02], [0.33, -0.045, 0.018], [0.47, -0.085, 0.01]], 0.021, 0.2],
        brush: [[[0.0, 0.0, 0.04], [0.08, 0, 0.045], [0.17, -0.01, 0.035]], 0.05, 0.8]
      }[kind];
    facing(k, () => {
      if (kind === 'brush') {
        const n = round(k.fine(150, 40) * fat);
        for (let i = 0; i < n; i++) {
          const x = (hash(i * 3) - 0.5) * W * 0.36, l = W * (0.13 + 0.05 * hash(i * 5)) * (1 - 1.2 * (x / W) ** 2),
            z = W * (0.012 + 0.07 * hash(i * 9) * fat);
          k.lock(
            [[x, W * 0.05, W * 0.006], [x * 1.05, W * 0.02, z], [x * 1.16, W * 0.055 - l, z * 0.8]], W * 0.02,
            fibre(tone(i), W * 0.004), { flat: 0.7, step: W * 0.05 }
          );
        }
        return;
      }
      for (const side of [-1, 1]) k.scaled(side, 1, 1, () => {
        const path = curve(line.map((p) => p.map((x) => x * W)), k.fine(22, 12)), f = frames(path, [0, 0, 1]), m = path.length - 1,
          thick = (t) => W * r * fat * mix(sin(PI * min(1, 0.2 + t * 0.62)) ** 0.7, end, smooth(0.45, 1, t));
        loft(
          k, path, (a, t) => [thick(t) * 0.8 * cos(a), thick(t) * 0.62 * sin(a)], fibre(shaded(c, -0.25), W * 0.004),
          { n: k.fine(14, 7), uv: (u, v) => [v * W * 0.6, u * W * r * 5] }
        );
        const n = round(k.fine(64, 16) * (0.5 + 0.5 * full));
        for (let i = 0; i < n; i++) {
          // sunflower: each hair keeps its place in the bundle; the outer ones start and end where they like
          const q = sqrt((i + 0.5) / n), a = i * 2.39996, t0 = 0.4 * hash(i * 3) * (1 - 0.4 * q),
            t1 = min(1, 0.72 + 0.4 * hash(i * 5)), steps = k.fine(9, 5),
            way = list(steps, (j, s_) => {
              const t = mix(t0, t1, s_), g = f[round(t * m)], o = thick(t) * q * (s_ < 0.12 ? 0.6 : 1.04);
              return add(add(g.p, g.x, o * cos(a)), g.y, o * 0.8 * sin(a));
            });
          k.lock(
            way, W * (kind === 'pencil' ? 0.014 : 0.026), fibre(tone(i + (side > 0 ? 100 : 0)), W * 0.004),
            { flat: 0.6, step: W * 0.05 }
          );
        }
      });
    });
  },

  // Sewn on a cap with an elastic band. It fits any head, also one that is a gearbox
  wig(k, s) {
    const D = s.size, { kind, big, fringe } = s.takes, [c, ribbon = '#1b1b20'] = s.colours, R = D * 0.36, H = R * 1.02;
    standing(k, () => {
      const skull = (a, b, grow = 1) => [R * 1.12 * grow * cos(b) * cos(a), R * grow * cos(b) * sin(a), H * grow * sin(b)],
        base = { stuff: 'hair', colour: shaded(c, -0.35), pattern: 'tress', pitch: D * 0.005 };
      surface(
        k, k.fine(36, 18), k.fine(10, 6), (u, v) => skull(TAU * u, PI / 2 * v, 0.97), base,
        { closed: true, uv: (u, v) => [v * H * 1.5, u * TAU * R] }
      );
      k.pipe(
        ring(40, (a) => [R * 1.12 * 0.98 * cos(a), R * 0.98 * sin(a), D * 0.008]), D * 0.012,
        { stuff: 'felt', colour: shaded(c, -0.5) }, { closed: true, sides: 6 }
      );
      ({ curls, judge, long: flowing, bob: flowing, beehive, punk: spikes })[kind]();

      function curls() {
        const n = k.fine(66, 34), r = D * (0.055 + 0.05 * big);
        k.limp(() => { for (let i = 0; i < n; i++) {
          const z = 1 - (i + 0.5) / n * 1.06, a = i * 2.39996, b = Math.asin(clamp(z, -0.06, 1)), p = skull(a, b, 1),
            out = unit([p[0], p[1], p[2] + R * 0.12]), v = hash(i * 7), turns = 2.3 + v;
          if (z < 0.1 && cos(a) > 0.72) continue;
          k.on({ at: p, out, turn: v * 360 }, () => {
            const m = k.fine(31, 12), line = list(m, (j, t) => {
              const w = t * turns * TAU, q = r * (0.72 - 0.28 * t);
              return [q * cos(w), q * sin(w), r * (0.1 + (0.9 + 1.5 * big) * t)];
            });
            k.sweep(
              line, ring(k.fine(6, 4), (g) => [r * 0.36 * cos(g), r * 0.3 * sin(g)]), fibre(strandOf(c, i, 0.15), r * 0.07),
              { smooth: false, crease: 80, ends: 'round', size: (t) => 1 - 0.55 * t }
            );
          });
        } }, { from: [0, 0, 0], long: D, most: D * 0.1 });
      }

      function judge() {
        // stiff horsehair: a toupee in waves on top, rows of buckles below, two tails with a bow behind
        surface(k, k.fine(44, 20), k.fine(16, 8), (u, v) => {
          const a = TAU * u, b = mix(0.62, PI / 2, v), q = 1.04 + 0.1 * big + 0.018 * sin(v * 44);
          return skull(a, b, q);
        }, fibre(c, D * 0.0045), { closed: true, uv: (u, v) => [v * H, u * TAU * R * 0.9] });
        const roll = (at, axis, r, long, i) => k.on({ at, out: axis }, () => {
          k.lathe(
            [
              [r * 0.3, -long / 2 + r * 0.25], [r * 0.82, -long / 2], [r, -long / 2 + r * 0.16], [r * 1.02, 0],
              [r, long / 2 - r * 0.16], [r * 0.82, long / 2], [r * 0.3, long / 2 - r * 0.25]
            ],
            { ...fibre(strandOf(c, i, 0.07), D * 0.0045), pitch: D * 0.0045 }, { crease: 70, bevel: 0 }
          );
          k.rod(r * 0.42, -long / 2 + r * 0.24, long / 2 - r * 0.24, { stuff: 'hair', colour: shaded(c, -0.55) }, { bevel: 0 });
        });
        for (let row = 0; row < 3; row++) for (let i = 0; i < 9; i++) {
          const a = PI + ((i + (row % 2) * 0.5) / 8.5 - 0.5) * PI * 1.36, r = D * (0.052 + 0.014 * big),
            p = skull(a, 0.5 - row * 0.27, 1.06);
          roll([p[0], p[1], max(r, p[2])], [-sin(a), cos(a), 0], r, D * 0.115, row * 9 + i);
        }
        const x = -R * 1.24;
        for (const y of [-0.07, 0.07])
          k.lock(
            list(8, (i, t) => [x - D * 0.05 * sin(t * PI), y * D * (1 + 0.8 * t), D * 0.13 - D * 0.24 * t * 0.45]), D * 0.05,
            fibre(c, D * 0.0045), { flat: 0.8 }
          );
        k.on({ at: [x - D * 0.05, 0, D * 0.1], out: [-1, 0, 0.2], up: [0, 0, 1] }, () => bowOf(k, D * 0.16, ribbon));
      }

      function flowing() {
        const straight = kind === 'bob', drop = straight ? D * 0.13 : D * (0.42 + 0.4 * big), n = k.fine(27, 14), layers = 2,
          lid = lies(k);
        k.limp(() => { for (let l = 0; l < layers; l++) for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
          const t0 = (i + 0.5 * (l % 2) + 0.5) / n, id = l * 200 + i * 2 + side, x0 = mix(R * 0.86, -R * 1.02, t0),
            a = side * mix(0.42, PI * 0.98, t0 ** 0.85), grow = 1.05 + 0.055 * l + 0.1 * big * (straight ? 0.6 : 1);
          if (abs(a) < 0.62 && !fringe) continue;
          const from = [x0, side * D * 0.006, H * sqrt(max(0, 1 - (x0 / (R * 1.12)) ** 2)) * grow], low = skull(a, 0.05, grow),
            mid = skull(a * 0.9, 0.75, grow * 1.03), wave_ = straight ? 0 : D * 0.028,
            end = straight ? [low[0] * 0.95, low[1] * 0.95, D * 0.015] : lid
              ? [low[0] * 1.25 - drop * 0.35 * abs(cos(a / 2)) - drop * 0.2, low[1] * (1.2 + 0.3 * big), D * 0.02]
              : [low[0] * 1.02, low[1] * 1.06, -drop],
            path = curve(
              [
                from, mid, low,
                ...(
                  straight ? [[low[0] * 1.05, low[1] * 1.06, D * 0.05]] : [
                    lid ? add(low, [-D * 0.03, side * D * 0.05, -D * 0.0]) : [low[0] * 1.06, low[1] * 1.1, -drop * 0.45]
                  ]
                ),
                end
              ],
              k.fine(14, 8)
            ).map(
              (p, j, all) => add(
                p, [0, wave_ * sin(j * 1.1 + id) * (j / all.length), wave_ * 0.5 * cos(j * 1.3 + id) * (j / all.length)]
              )
            ).map((p) => (lid ? [p[0], p[1], max(p[2], D * 0.012)] : p));
          k.lock(
            path, (t) => D * 0.086 * (0.7 + 0.5 * sin(PI * min(1, t * 1.1))) * (straight ? 1 - 0.3 * t : 1 - 0.85 * t ** 3),
            fibre(strandOf(c, id, 0.13), D * 0.0045), { flat: 0.34, step: D * 0.085, up: [0, 0, 1] }
          );
        } }, { from: [0, 0, H * 0.4], long: D, most: straight ? D * 0.05 : D * 0.16 });
        if (fringe) for (let i = 0; i < k.fine(17, 9); i++) {
          const a = mix(-0.66, 0.66, i / (k.fine(17, 9) - 1)), top = skull(a, 1.12, 1.12), mid = skull(a, 0.62, 1.17),
            end = skull(a, 0.24 + 0.04 * hash(i), 1.14);
          k.lock(
            [top, mid, end], (t) => D * 0.062 * (1 - 0.3 * t), fibre(strandOf(c, i * 9, 0.12), D * 0.0045),
            { flat: 0.34, step: D * 0.05 }
          );
        }
        // the parting: a pale line of cotton where the locks are sewn on
        k.sweep(list(9, (i, t) => {
          const a = mix(0.55, PI - 0.5, t);
          return [R * 1.12 * 1.07 * cos(a), 0, H * 1.075 * sin(a)];
        }), [
          [-D * 0.008, 0], [D * 0.008, 0], [0, D * 0.006]
        ], { stuff: 'felt', colour: '#d9c6ac' }, { up: [0, 0, 1], step: D * 0.05 });
        k.on({ at: skull(2.2, 0.55, 1.12), out: skull(2.2, 0.55, 1), up: [0, 0, 1] }, () => {
          if (kind === 'long') k.move(0, 0, D * 0.012, () => bowOf(k, D * 0.26, ribbon));
        });
      }

      function beehive() {
        const tall = D * (0.62 + 0.55 * big), rows = 9, n = k.fine(40, 18);
        const form = (v) => R * 1.12 * (1 - 0.1 * v) * sqrt(
          max(0, 1 - max(0, (v - 0.42) / 0.58) ** 2.3)
        ) * (1 + 0.09 * sin(PI * v));
        surface(k, n, k.fine(54, 18), (u, v) => {
          const a = TAU * u + v * 1.2, roll = 1 + 0.045 * abs(sin(PI * v * rows + a * 0.5)) ** 0.7, q = form(v) * roll;
          return [q * 1.06 * cos(a), q * sin(a), tall * v];
        }, (u, v) => fibre(
          shaded(c, -0.2 * (1 - abs(sin(PI * v * rows + (TAU * u + v * 1.2) * 0.5)) ** 0.5)), D * 0.0045
        ), { closed: true, uv: (u, v) => [u * TAU * R, v * tall * 1.4] });
        for (const side of [-1, 1]) k.sweep(list(16, (i, t) => {
          const a = t * 3.2 * PI, q = D * 0.05 * (1 - 0.62 * t);
          return [R * 0.95 - q * cos(a) + D * 0.05, side * (R * 0.72), R * 0.42 + q * sin(a)];
        }), ring(6, (g) => [D * 0.011 * cos(g), D * 0.02 * sin(g)]), fibre(c, D * 0.0045), {
          ends: 'round', size: (t) => 1 - 0.5 * t, crease: 80
        });
        k.sweep(
          ring(33, (a) => [form(0.3) * 1.08 * 1.05 * cos(a), form(0.3) * 1.05 * sin(a), tall * 0.3 + D * 0.03 * cos(a)]),
          [[-D * 0.026, 0], [D * 0.026, 0], [D * 0.026, 1], [-D * 0.026, 1]],
          { stuff: 'silk', colour: ribbon, pattern: 'twill', pitch: 1 }, { closed: true, up: [0, 0, 1] }
        );
        k.on({ at: [form(0.3) * 1.18, 0, tall * 0.33], out: [1, 0, 0], up: [0, 0, 1] }, () => bowOf(k, D * 0.2, ribbon));
      }

      function spikes() {
        const n = k.fine(38, 22);
        for (let i = 0; i < n; i++) {
          const z = 1 - (i + 0.5) / n * 0.96, a = i * 2.39996, p = skull(a, Math.asin(z), 0.94),
            out = unit([p[0] - R * 0.1, p[1], p[2] + R * 0.2]), l = D * (0.17 + 0.22 * big) * (0.7 + 0.5 * hash(i)),
            side = unit([out[1], -out[0], 0.2]);
          k.lock(
            [p, add(p, out, l * 0.5), add(add(p, out, l), side, l * 0.16 * (hash(i * 5) - 0.5))],
            (t) => D * 0.125 * (1 - t ** 0.9 * 0.97), { ...fibre(strandOf(c, i, 0.1), D * 0.0045), gloss: 0.6 },
            { flat: 0.55, step: l * 0.2 }
          );
        }
      }
    });
  },
};
