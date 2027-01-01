// Cloth. What hangs and flies is a net (../cloth.js); its points are drawn here, held where it is sewn or tied on.
import { tintBytes } from '../../parts/stuff.js';
import { figure, wave } from '../print.js';
import { faced, facing, screw, seam, shaded, surface } from './form.js';
import { curve } from './heads.js';

const { PI, abs, cos, floor, max, min, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/** at(u, v) → place in the frame, u and v from 0 to 1. held: pairs [column, row] that stay where they are */
export function net(k, { nx, ny, at, held, stuff, back, size, heavy, stiff, rests, dye, soft, print }) {
  const points = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) points.push(at(i / nx, j / ny));
  // On a lid it may lie on the robot. On a wall it hangs in front of that wall, and has to be kept out of it
  const [column, row] = held[0], first = points[row * (nx + 1) + column], m = k.m,
    off = m[2] * first[0] + m[5] * first[1] + m[8] * first[2] + m[11], hangs = !lies(k) && rests !== false;
  k.cloth(
    {
      nx, ny, held, stuff, back, size, heavy, stiff, rests: hangs ? false : rests, dye, soft, print, ...(hangs ? { wall: off } : {})
    },
    { points, at: first }
  );
}
export const top = (nx, every = 1) => Array.from({ length: nx + 1 }, (_, i) => i).filter(
  (i) => i % every === 0 || i === nx
).map((i) => [i, 0]);

/** What is sewn into capes and flags of W by H, mm: → a print for `net` in two colours, or nothing. See ../print.js */
function sewn(k, print, colours, W, H, high = 0.52) {
  const at = figure(print, W, H, min(W, H) * 0.84, [0.5, high]) ?? {
    stripes: (u) => wave(u * W / 26), bars: (u, v) => wave(v * 3.5 + 0.5), checker: (u, v) => wave(u * 4 + 0.25)
      * wave((v * 4 * H) / W + 0.25),
    cross: (u, v) => max(0.17 * H - 2 * abs(u * W - 0.33 * W), 0.17 * H - 2 * abs(v * H - 0.5 * H)),
    hem: (u, v) => max(12 - (1 - v) * H, 7 - u * W, 7 - (1 - u) * W),
    ragged: (u, v) => 15 + 7 * abs(wave(u * W / 21)) + 5 * wave(u * W / 34) - (1 - v) * H
  }[print];
  return at && { at, colours: colours.map((c) => tintBytes(c)), fine: k.fine(figure(print, 1, 1, 1) ? 3 : 2, 1) };
}

export const cloth = {
  cape(k, s) {
    const L = s.size, { print, collar } = s.takes, W = L * s.takes.wide, [out, lining, badge = '#e2b23a'] = s.colours, nx = 16,
      ny = 18;
    facing(k, () => {
      const y = lies(k) ? (u, v) => [(u - 0.5) * W * (0.72 + 0.28 * v), -v * L, 4 + 3 * sin(u * 19)]
        : (u, v) => [(u - 0.5) * W * (0.7 + 0.3 * v), -v * L, 3 + 14 * v + 4 * sin(u * 16) * (0.4 + v)];
      net(
        k,
        {
          nx, ny, at: y, held: top(nx), stuff: { stuff: 'silk', colour: out }, back: { stuff: 'silk', colour: lining },
          size: [W, L], heavy: 0.35, print: sewn(
            k, print, [out, badge], W, L, 0.44
          )
        }
      );
      k.pipe([[-W * 0.36, 0, 4], [W * 0.36, 0, 4]], 2.4, { stuff: 'silk', colour: out }, { sides: 8, ends: 'round' });
      // a stiff collar that stands up behind the head it does not have
      if (collar) surface(k, k.fine(30, 14), k.fine(6, 3), (u, v) => {
        const g = PI * (1.12 - 1.24 * u), q = W * (0.36 + 0.12 * v), back_ = q * 0.42 * sin(g),
          high = W * (0.02 + 0.27 * v * (1 - 0.3 * abs(cos(g)) ** 3) + 0.05 * v * abs(cos(g)) ** 6);
        return lies(k) ? [q * cos(g), W * 0.05 * v - back_ * 0.8, 4 + high] : [q * cos(g), high, 3 + max(0, back_) + W * 0.05 * v];
      }, { stuff: 'silk', colour: lining }, { thick: 1.4, back: { stuff: 'silk', colour: out } });
      for (const x of [-1, 1]) k.move(x * W * 0.36, 0, 0, () => {
        k.lathe([[0, 0], [5, 0], [5, 4], [3, 7], [0, 8]], { stuff: 'gilt' });
      });
    });
  },
  flag(k, s) {
    const W = s.size, H = W * 0.64, pole = W * s.takes.high, [pale, red] = s.colours, kind = s.takes.print, nx = 20, ny = 13;
    faced(k, lies(k) ? { z: 'up', x: 'back' } : { z: 'up', x: '-off' }, () => {
      k.lathe([[0, 0], [5, 0], [5, 2], [2.4, 4], [2.2, 14], [0, 14]], 'brass');
      k.joint('pole', { kind: 'spring', axis: [0, 0, 1], stiff: 420, damp: 3, gain: 0.8, most: 22 }, () => {
        k.rod(1.3, 2, pole, ['plastic', '#e9e6dc']);
        k.ball(3, [0, 0, pole + 1], { stuff: 'gilt' });
        const base = { stuff: 'silk', colour: kind === 'plain' ? red : pale };
        net(
          k,
          {
            nx, ny, at: (u, v) => [
              1.5 + u * W, 1.5 * sin(u * 9), pole - 2 - v * H
            ], held: Array.from({ length: ny + 1 }, (_, j) => [0, j]), stuff: base, back: base, print: sewn(
              k, kind === 'stripes' ? 'bars' : kind, [pale, red], W, H
            ), size: [W, H], heavy: 0.12, rests: false
          }
        );
        });
    });
  },
  streamers(k, s) {
    const L = s.size, { wide, curl } = s.takes, n = max(1, min(14, Math.round(s.takes.count_of))), W = 8 * wide;
    faced(k, lies(k) ? { z: 'up', x: 'back' } : { z: 'off', x: 'down' }, () => {
      for (let i = 0; i < n; i++) {
        const y = (i - (n - 1) / 2) * 5, l = L * (0.72 + 0.28 * abs(sin(i * 5.3 + 1))),
          silk = { stuff: 'silk', colour: s.colours[i % s.colours.length] };
        // curl: drawn over the back of a knife, as on a present
        const at = (u, v) => {
          const a = u * curl * 22, q = l * 0.055 * min(1, curl * 2);
          return [
            u * l * (1 - 0.35 * min(1, curl)) + q * sin(a), y * (1 + 1.6 * u) + (v - 0.5) * W,
            6 + 4 * sin(u * 8 + i) + q * (1 - cos(a))
          ];
        };
        net(
          k,
          {
            nx: curl > 0.05 ? 26
              : 14, ny: 1, at, held: [[0, 0], [0, 1]], stuff: silk, back: silk, size: [l, W], heavy: 0.05, stiff: 0.2 + 0.7 * min(1, curl)
          }
        );
      }
      const half = (n * 5) / 2 + 3;
      k.pipe([[0, -half, 4], [0, half, 4]], 3.6, { stuff: 'silk', colour: s.colours[0] }, { ends: 'round' });
      for (const y of [-1, 1]) k.move(0, y * half * 0.72, 6.6, () => screw(k, 1.5));
    });
  },
  // full: how generously it was cut. Tied by somebody who learned it from a drawing
  'bow-tie'(k, s) {
    const w = s.size, { full, print } = s.takes, h = w * 0.5 * full, [red, white] = s.colours,
      silk = (colour) => ({ stuff: 'silk', colour, pattern: 'twill', pitch: 0.8 });
    facing(k, () => {
      for (const side of [-1, 1]) for (const [grow, z] of [[1.04, 0.8], [0.88, h * 0.16]]) k.scaled(side, 1, 1, () => {
        // gathered at the knot, open at its end. u from the knot outwards, v from below to above
        const at = (u, v, up = 0) => {
          const y = 2 * v - 1, half = h * (0.13 + 0.37 * min(1, 1.25 * u) ** 0.8 - 0.05 * max(0, u - 0.8)),
            end = 1 - 0.07 * (1 - y * y) * u ** 6, pleat = h * 0.05 * cos(y * 9) * max(0, 1 - u / 0.6);
          return [
            w * 0.5 * grow * u * end, y * half * grow, z + h * 0.2 * sin(PI * min(1, u * 1.02)) * (1 - 0.35 * y * y) + pleat + up
          ];
        };
        const cut = print === 'stripes' ? [0, 0.16, 0.24, 0.36, 0.44, 0.56, 0.64, 0.76, 0.84, 1] : [0, 1],
          slant = (u, v) => u + 0.1 * (v - 0.5) * min(1, 6 * u * (1 - u));
        cut.slice(1).forEach(
          (end, i) => surface(
            k, print === 'stripes' ? k.fine(5, 2) : k.fine(22, 10), k.fine(20, 8),
            (u, v) => at(slant(cut[i] + (end - cut[i]) * u, v), v), silk(i % 2 ? white : red), { thick: 1.1 }
          )
        );
        if (print === 'dots') for (let i = 0; i < 16; i++) {
          // printed on: each lies on the folds
          const u = 0.36 + 0.17 * (i % 4), v = 0.14 + 0.24 * floor(i / 4) + (i % 2 ? 0.06 : -0.02), r = h * 0.052,
            tall = h * (0.26 + 0.74 * min(1, 1.25 * u) ** 0.8);
          surface(
            k, k.fine(14, 7), 2, (a, q) => at(u + (2 * r * q * cos(2 * PI * a)) / w, v + (r * q * sin(2 * PI * a)) / tall, 0.75),
            silk(white), { closed: true, flip: true }
          );
        }
      });
      k.scaled(
        0.86, 1, 0.8,
        () => k.lathe(
          [[0, 0], [h * 0.16, 0], [h * 0.2, h * 0.14], [h * 0.18, h * 0.32], [h * 0.1, h * 0.42], [0, h * 0.44]],
          silk(shaded(red, -0.12)), { crease: 80 }
        )
      );
      for (const x of [-0.05, 0.03])
        seam(
          k, [-0.16, -0.08, 0, 0.08, 0.16].map((y) => [h * (x + y * 0.1), h * y, h * (0.345 - 1.4 * y * y)]), h * 0.012,
          silk(shaded(red, -0.35))
        );
    });
  },
  // Knitted by somebody's grandmother, who asked what a robot needs it for and then made it a little longer
  scarf(k, s) {
    const L = s.size, { wide, ends } = s.takes, bands = max(0, min(14, Math.round(s.takes.stripes))), w = L * 0.17 * wide,
      [a, b] = s.colours, pitch = max(1.6, L * 0.014), knit = (c) => ({ stuff: 'wool', colour: c, pattern: 'knit', pitch }),
      ny = max(14, bands * 4 + 2), [one, two] = [tintBytes(a), tintBytes(b)], striped = (j) => bands
        && Math.floor((j * (bands * 2 + 1)) / ny) % 2 === 1;
    facing(k, () => {
      // two turns and a knot, ribbed
      const sides = k.fine(28, 14), ribbed = Array.from({ length: sides }, (_, i) => {
        const g = (2 * PI * i) / sides, q = 1 + 0.06 * cos(g * 7);
        return [q * 1.25 * cos(g), q * 0.72 * sin(g)];
      }),
        roll = (path, r) => k.sweep(
          path, ribbed.map((p) => p.map((x) => x * r)), knit(a), { up: [0, 0, 1], ends: 'round', crease: 80 }
        );
      roll(
        curve(
          [
            [-w * 1.15, w * 0.34, w * 0.2], [-w * 0.4, w * 0.16, w * 0.34], [w * 0.4, w * 0.2, w * 0.34],
            [w * 1.15, w * 0.42, w * 0.2]
          ],
          20
        ),
        w * 0.27
      );
      roll(
        curve(
          [
            [-w * 0.95, w * 0.02, w * 0.2], [-w * 0.3, -w * 0.12, w * 0.42], [w * 0.5, w * 0.0, w * 0.36],
            [w * 1.05, w * 0.12, w * 0.2]
          ],
          20
        ),
        w * 0.24
      );
      roll(curve([[w * 0.16, w * 0.36, w * 0.3], [w * 0.06, w * 0.1, w * 0.68], [-w * 0.08, -w * 0.3, w * 0.5]], 14), w * 0.3);
      for (const side of [0, 1]) {
        const long = L * (side ? 0.72 : 0.92);
        net(k, {
          nx: 5, ny, at: (u, v) => [
            (u - 0.5) * w * (0.8 + 0.2 * min(1, v * 6)) + (side ? 0.42 : -0.3) * w * v * 1.4, -w * 0.25 - v * long,
            w * (0.42 - 0.3 * min(1, v * 3)) + side * 3 + 1.5 * sin(u * 7 + v * 5)
          ],
          held: top(5), stuff: knit(a), dye: (i, j) => (
            striped(j) ? two : ends && j >= ny - 3 ? two : one
          ), size: [w, long], heavy: 0.5
        });
      }
    });
  },
};
