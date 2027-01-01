// Mouths, tusks, snouts and beaks: what makes a front into a face.
import { add, blend, clamp, hash, mix, unit } from '../maker.js';
import { cut, egg, join, limb, torus } from './blob.js';
import {
  curve, faced, facing, frames, glue, hundred, lerp, lies, list, loft, ring, screw, sculpt, shaded, smooth, surface, wobble
} from './form.js';

const { PI, abs, cos, floor, hypot, max, min, pow, round, sign, sin, sqrt } = Math, TAU = 2 * PI;

// The line of a mouth, seen from the front: grin −1 (sad) to 1 (pleased with itself), open 0 to 1. t from 0 (left corner) to 1
const lipLine = (W, { grin, open }) => {
  const bend = grin * W * 0.17, high = W * (0.055 + 0.27 * open), y0 = (t) => bend * ((2 * t - 1) ** 2 - 0.45),
    belly = (t) => sin(PI * t) ** 0.75;
  return {
    upper: (t) => [(t - 0.5) * W, y0(t) + high * 0.56 * belly(t)], lower: (t) => [(t - 0.5) * W, y0(t) - high * 0.5 * belly(t)]
  };
};
/** A closed line with its corners rubbed round */
const rounded = (loop, times) => {
  for (let j = 0; j < times; j++) loop = loop.map((p, i) => lerp(p, lerp(loop[(i + 1) % loop.length], loop.at(i - 1), 0.5), 0.5));
  return loop;
};
const fold = (line, n) => [...list(n, (i, t) => line.upper(t)), ...list(n, (i, t) => line.lower(1 - t)).slice(1, -1)];

// One cast tooth: root at 0, tip at −long y. Flat in front, sharp at its sides, a little hollow behind
function fang(k, w, long, stuff, { lean = 0, saw = false, flat = 0.42 } = {}) {
  const n = k.fine(12, 6), m = k.fine(saw ? 12 : 7, 4);
  surface(k, n, m, (u, v) => {
    const a = TAU * u, t = v ** 0.85,
      half = (w / 2) * (1 - t ** 1.35) * (saw && abs(cos(a)) > 0.7 ? 1 - 0.13 * (abs(sin(v * m * PI * 0.5)) < 0.5 ? 1 : 0) : 1);
    return [
      half * sign(cos(a)) * abs(cos(a)) ** 0.8 + lean * t * t * long, -long * t,
      (sin(a) > 0 ? 1 : 0.55) * w * flat * sin(a) * (1 - t ** 1.2) + w * 0.16 * sin(PI * t)
    ];
  }, stuff, { closed: true });
}

export const mouths = {
  // A bowl of red foam in a frame, with teeth of cast resin glued into its gum
  'shark-mouth'(k, s) {
    const W = s.size, { teeth, open, grin } = s.takes, rows = clamp(round(s.takes.rows), 1, 3), [ivory, red, skin] = s.colours,
      line = lipLine(W * 0.86, { grin, open: 0.25 + 0.75 * open }), n = k.fine(30, 12), rim = fold(line, n), deep = W * 0.13;
    facing(k, () => {
      const mid = rim.reduce((c, p) => add(c, [p[0] / rim.length, p[1] / rim.length, 0]), [0, 0, 0]),
        at = (u, v) => {
          const p = rim[round(u * rim.length) % rim.length];
          return [
            mix(p[0], mid[0] + (p[0] - mid[0]) * 0.42, v), mix(p[1], mid[1] + (p[1] - mid[1]) * 0.3, v),
            deep * (0.8 - 0.75 * v ** 0.5)
          ];
        };
      surface(
        k, rim.length, 6, at, (u, v) => ({ stuff: 'gum', colour: blend(red, '#150204', 0.12 + 0.8 * v) }),
        { closed: true, flip: true }
      );
      k.prism(
        [rim.map(([x, y]) => [mid[0] + (x - mid[0]) * 0.46, mid[1] + (y - mid[1]) * 0.34])], 0, deep * 0.07, { stuff: 'black' },
        { bevel: 0 }
      );
      // the tongue lies at the bottom of it
      if (open > 0.3)
        k.within(
          [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, line.lower(0.5)[1] * 0.62, deep * 0.36],
          () => k.scaled(
            1, 0.34 + 0.2 * open, 0.5, () => k.ball(W * 0.17, [0, 0, 0], { stuff: 'gum', colour: blend(red, '#e88a92', 0.6) })
          )
        );
      // the frame: a soft roll of skin with a few wrinkles at the corners of the mouth
      const roll = W * 0.052, body = { stuff: 'rubbery', colour: skin, gloss: -0.35 },
        path = rounded(rim.map(([x, y]) => [x * 1.05, y + sign(y - mid[1]) * roll * 0.5, deep * 0.55]), k.fine(5, 2));
      surface(k, path.length, k.fine(11, 6), (u, v) => {
        const i = round(u * path.length) % path.length, p = path[i], q = path[(i + 1) % path.length],
          o = path[(i + path.length - 1) % path.length], t = unit([q[0] - o[0], q[1] - o[1], 0]),
          a = PI * v, corner = smooth(0.62, 0.98, abs(p[0]) / (W * 0.45)), r = roll * (
            1 + 0.2 * corner * sin(i * 2.1) + 0.05 * wobble(i, 2)
          ),
          inn = cos(a) > 0 ? 1.25 * cos(a) : 1.9 * cos(a);
        return [
          p[0] + t[1] * r * inn, p[1] - t[0] * r * inn,
          a < PI / 2 ? deep * 0.5 + (r + deep * 0.3) * sin(a) : (r + deep * 0.8) * sin(a)
        ];
      }, body, { closed: true });
      // rows of teeth, the back ones smaller, each leaning its own way
      for (let r = rows - 1; r >= 0; r--) for (const [jaw, way] of [[line.upper, 1], [line.lower, -1]]) {
        const count = max(3, round(teeth * (way > 0 ? 1 : 0.86))), gum = { stuff: 'gum', colour: shaded(red, 0.25) };
        k.pipe(list(k.fine(26, 10), (i, t) => {
          const p = jaw(0.03 + 0.94 * t);
          return [p[0], p[1] - way * W * 0.004 - way * r * W * 0.012, deep * (0.86 - 0.24 * r)];
        }), W * 0.016, gum, { sides: 7, ends: 'round' });
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5 + (r % 2) * 0.5) / count;
          if (t > 0.985) continue;
          const p = jaw(0.02 + 0.96 * t), big = sin(PI * (0.12 + 0.76 * t)) ** 0.6, w = (W * 0.9) / count * (0.86 + 0.2 * big),
            room = W * (0.05 + 0.2 * open),
            long = min(w * 1.55, room * 1.05) * big * (0.85 + 0.3 * hash(i * 3 + r + way)) * (1 - 0.22 * r);
          k.within(
            [1, 0, 0, 0, way, 0, 0, 0, 1, p[0], p[1], deep * (0.9 - 0.24 * r)],
            () => k.turned(
              'x', 14 + 9 * r,
              () => k.turned(
                'z', (hash(i * 7 + r) - 0.5) * 9,
                () => fang(
                  k, w, long, { stuff: 'tooth', colour: shaded(ivory, -0.05 * r - 0.06 * hash(i)) },
                  { lean: (0.5 - t) * -0.1, saw: k.near && W / count > 9 }
                )
              )
            )
          );
        }
      }
      if (k.near)
        for (const x of [-1, 1])
          k.move(
            x * W * 0.475, line.upper(0)[1] * 0.98, 0,
            () => glue(k, ring(12, (a) => [W * 0.03 * cos(a), W * 0.045 * sin(a), 0.4]), W * 0.006, { seed: x + 2 })
          );
    });
  },

  // From the joke shop, only larger: two long teeth and what is left of the others, in a gum that has grown round them
  fangs(k, s) {
    const W = s.size, { long, from, gap } = s.takes, L = W * 0.5 * long, u = 0.3 * clamp(gap, 0.3, 1.4),
      [ivory, red = '#b5484a'] = s.colours, teeth = [-1, 1].map((x) => [x * W * u, W * 0.1, L, x]);
    const small = max(2, round(4 * u / 0.3));
    for (let i = 0; i < small; i++)
      teeth.push([((i + 0.5) / small - 0.5) * W * (u * 2 - 0.13), W * 0.046 * (u / 0.3) ** 0.5, W * 0.13, 0]);
    for (const x of [-1, 1]) if (u < 0.36) teeth.push([x * W * (u + 0.12), W * 0.055, W * 0.12, 0]);
    const bow = (x) => W * (0.075 - 0.16 * (x / W) ** 2),
      swell = (x) => teeth.reduce(
        (most, [at, w, l]) => max(most, (l > W * 0.2 ? 1 : 0.22) * Math.exp(-(((x - at) / (w * 0.6)) ** 2))), 0
      );
    facing(k, () => k.turned('z', from === 'above' ? 0 : 180, () => {
      surface(k, k.fine(64, 24), k.fine(14, 8), (t, v) => {
        const x = (t - 0.5) * W, end = sqrt(max(0, 1 - abs(2 * t - 1) ** 6)), a = PI * (v * 1.1 - 0.05), b = swell(x),
          r = W * 0.062 * (1 + 0.32 * b) * end;
        return [
          x, W * 0.03 + r * 1.35 * cos(a) - W * 0.012 * b * (cos(a) < 0 ? 1 : 0), max(0, (bow(x) + W * 0.012 * b) * end * sin(a))
        ];
      }, (t, v) => ({ stuff: 'gum', colour: blend(red, '#e08a86', 0.3 * swell((t - 0.5) * W) * v) }));
      for (const [x, w, l, side] of teeth)
        k.within([1, 0, 0, 0, 1, 0, 0, 0, 1, x, -W * 0.01, bow(x) * 0.5], () => k.turned('x', side ? -9 : -4, () => {
          const path = side ? curve(
            [
              [0, 0, 0], [side * w * 0.16, -l * 0.35, w * 0.2], [side * w * 0.02, -l * 0.72, w * 0.16],
              [-side * w * 0.34, -l, -w * 0.12]
            ],
            k.fine(18, 9)
          ) : null;
          if (!side) return void fang(k, w * 1.5, l, { stuff: 'tooth', colour: shaded(ivory, -0.05) }, { flat: 0.5 });
          loft(k, path, (a, t) => {
            const q = w * 0.62 * max(0.03, 1 - t ** 1.7) * (1 + 0.1 * sin(PI * min(1, t * 2)));
            return [q * cos(a), q * 0.84 * sin(a)];
          }, (a, t) => (
            { stuff: 'tooth', colour: blend(blend(ivory, '#b98c4a', 0.4 * (1 - t) ** 5), '#ffffff', 0.25 * t) }
          ), { n: k.fine(18, 9), up: [0, 0, 1] });
        }));
    }));
  },

  // Cast in resin from a hollow mould: brass rings are pressed on, the plate behind holds with two screws
  tusks(k, s) {
    const W = s.size, [ivory, brass] = s.colours, { kind, apart, rings, worn } = s.takes, r = W * 0.052, gap = W * 0.31 * apart,
      way = { boar: [[0, 0, 0], [0.05, -0.03, 0.12], [0.13, 0.09, 0.2], [0.15, 0.27, 0.17], [0.11, 0.42, 0.1]],
        elephant: [[0, 0, 0], [0.02, -0.12, 0.16], [0.06, -0.2, 0.36], [0.08, -0.16, 0.58], [0.05, -0.02, 0.74]],
        walrus: [[0, 0, 0], [0.01, -0.06, 0.12], [0.03, -0.3, 0.17], [0.03, -0.58, 0.13], [0, -0.82, 0.06]],
        mammoth: [
          [0, 0, 0], [0.12, -0.14, 0.16], [0.3, -0.12, 0.4], [0.34, 0.12, 0.62], [0.16, 0.34, 0.7], [-0.02, 0.4, 0.6]
        ] }[kind];
    facing(k, () => {
      k.prism([list(24, (i, t) => {
        const a = TAU * i / 24, c = cos(a), d = sin(a);
        return [(gap + r * 2.3) * sign(c) * abs(c) ** 0.36, r * 2.0 * sign(d) * abs(d) ** 0.6];
      })], 0, r * 0.7, { stuff: 'resin', colour: '#33261f' }, { bevel: r * 0.2 });
      for (const side of [-1, 1]) {
        k.move(side * gap * 0.42, 0, r * 0.7, () => screw(k, max(1.2, r * 0.32), 'brass'));
        k.within([side, 0, 0, 0, 1, 0, 0, 0, 1, side * gap, 0, r * 0.5], () => {
          const path = curve(way.map((p) => p.map((x) => x * W)), 34), cutAt = 1 - 0.34 * worn * (side > 0 ? 1 : 0.35),
            used = path.slice(0, max(6, round(35 * cutAt))),
            thick = (t) => pow(max(0, 1 - t * cutAt), 0.62) * (1 + 0.05 * sin(t * 40) * (1 - t));
          loft(k, used, (a, t) => {
            const q = r * thick(t) * (1 + 0.02 * wobble(a * 3, t * 9));
            return [q * cos(a) * 1.06, q * sin(a)];
          },
            (u, v) => (
              {
                stuff: 'horn', colour: blend(
                  blend(ivory, '#8c6a3c', 0.55 * (1 - v) ** 3), '#fffaf0', 0.35 * v
                ), ...(worn > 0.45 ? { pattern: 'veins', pitch: r * 7 } : {})
              }
            ), { n: k.fine(20, 10), caps: [false, true] });
          k.lathe(
            [[r * 0.8, 0], [r * 1.6, 0], [r * 1.55, r * 0.5], [r * 1.15, r * 0.95], [r * 0.9, r * 1]],
            { stuff: 'gum', colour: '#6d3834' }, { crease: 70 }
          );
          const f = frames(path);
          for (let i = 0; i < round(rings); i++) {
            const at = f[min(33, 5 + i * 5)], q = r * thick((5 + i * 5) / 34) * 1.09;
            k.within([...at.x, ...at.y, ...at.t, ...at.p], () => {
              k.lathe(
                [
                  [q * 0.94, -r * 0.3], [q * 1.05, -r * 0.34], [q * 1.16, -r * 0.24], [q * 1.1, 0], [q * 1.16, r * 0.24],
                  [q * 1.05, r * 0.34], [q * 0.94, r * 0.3]
                ],
                { stuff: 'gilt', colour: brass }, { crease: 40 }
              );
              if (k.near)
                for (let j = 0; j < 9; j++)
                  k.turned('z', j * 40, () => k.ball(r * 0.075, [q * 1.13, 0, 0], { stuff: 'gilt', colour: brass }));
            }, 'z');
          }
        }, 'z');
      }
    });
  },

  // Die-cast, chromed and stolen from something with a big engine
  'grille-mouth'(k, s) {
    const W = s.size, [chrome, dark] = s.colours, { grin, kind, high } = s.takes, bars = clamp(round(s.takes.bars), 2, 40),
      H = W * high,
      top = (x) => H * (0.5 + 0.1 * cos((PI * x) / W)) + grin * W * 0.1 * ((2 * x / W) ** 2 - 0.5), low = (x) => -H * (
        0.5 - 0.12 * (1 - (2 * x / W) ** 2) * -1
      ) + grin * W * 0.16 * ((2 * x / W) ** 2 - 0.5),
      n = k.fine(22, 10), half = W * 0.47, metal = { stuff: 'chrome', colour: chrome }, inner = (x, up) => (
        up ? top(x) - W * 0.03 : low(x) + W * 0.03
      );
    facing(k, () => {
      const rim = [...list(n, (i, t) => {
        const x = mix(-half, half, t);
        return [x, top(x)];
      }), ...list(n, (i, t) => { const x = mix(half, -half, t); return [x, low(x)]; })];
      k.prism([rim], 0, W * 0.012, { stuff: 'plastic', colour: dark }, { bevel: 0.4, corner: W * 0.05 });
      const path = roundedLoop(rim, W * 0.055, k.fine(5, 2)).map(([x, y]) => [x, y, W * 0.035]);
      k.sweep(
        path,
        [
          [-W * 0.03, -W * 0.034], [W * 0.016, -W * 0.034], [W * 0.024, W * 0.004], [W * 0.012, W * 0.022], [-W * 0.012, W * 0.022],
          [-W * 0.026, W * 0.006]
        ],
        metal, { closed: true, up: [0, 0, 1], step: k.fine(W * 0.02, W * 0.06), corner: W * 0.008, crease: 50 }
      );
      const bar = (draw) => { for (let i = 0; i < bars; i++) draw(((i + 0.5) / bars - 0.5) * 2 * half * 0.94, i); }, z = W * 0.035;
      if (kind === 'bars') bar((x) => {
        const d = W * min(0.03, 0.3 / bars), pts = list(5, (i, t) => {
          const y = mix(inner(x, false), inner(x, true), t);
          return [x, y, z * 0.55 + sin(PI * t) * W * 0.03];
        });
        k.sweep(
          pts, [[-d, -d * 0.6], [d, -d * 0.6], [d * 0.7, d * 0.8], [0, d * 1.25], [-d * 0.7, d * 0.8]], metal,
          { up: [0, 0, 1], corner: d * 0.2, crease: 30 }
        );
      });
      else if (kind === 'teeth') bar((x, i) => {
        const w = (half * 1.88) / bars * 0.46, a = inner(x, true), b = inner(x, false), mid = mix(a, b, 0.5 + 0.06 * sin(i * 2));
        for (const [from, to] of [[a, mid + w * 0.1], [b, mid - w * 0.1]])
          k.move(x, from, z * 0.45, () => k.within([1, 0, 0, 0, from > to ? 1 : -1, 0, 0, 0, 1, 0, 0, 0], () =>
            k.scaled(1, 1, 0.8, () => surface(k, k.fine(14, 7), 6, (u, v) => {
              const ang = TAU * u, t = v;
              return [
                w * cos(ang) * (1 - 0.72 * t ** 2.2) * abs(cos(ang)) ** 0.12, -abs(from - to) * (t < 1 ? t : 1),
                w * 0.9 * sin(ang) * (1 - t ** 3) + w * 0.4
              ];
            }, metal, { closed: true }))));
      });
      else {                                                   // mesh or slots
        const rows = kind === 'mesh' ? max(3, round((bars * H) / W / 0.8)) : max(2, round(bars * 0.7)), d = W * 0.007;
        if (kind === 'mesh') for (const way of [-1, 1]) for (let i = -rows * 2; i < bars * 2; i++) {
          const pts = [];
          for (let t = 0; t <= 24; t++) {
            const y = mix(-H * 0.75, H * 0.75, t / 24), x = way * ((i / bars - 0.25) * W * 0.94 + y * 0.6);
            if (abs(x) < half * 0.97 && y < inner(x, true) && y > inner(x, false))
              pts.push([x, y, z * 0.5 + d * way * (((t + i) % 2) ? 1 : -1) * 0.4 + W * 0.02 * (1 - (x / half) ** 2)]);
          }
          if (pts.length > 1) k.pipe([pts[0], pts.at(-1)], d, metal, { sides: 6 });
        } else for (let j = 0; j < rows; j++) {
          const t = (j + 0.5) / rows, pts = list(9, (i, u) => {
            const x = mix(-half * 0.95, half * 0.95, u);
            return [x, mix(inner(x, false), inner(x, true), t), z * 0.6 + W * 0.025 * sin(PI * u)];
          }), h = H / rows * 0.24;
          k.sweep(
            pts, [[-h, -h * 0.5], [h, -h * 0.5], [h * 0.8, h * 0.5], [-h * 0.2, h * 0.9]], metal,
            { up: [0, 0, 1], corner: h * 0.2, crease: 30 }
          );
        }
      }
      // a badge without a name on it: whatever it was, it is a mouth now
      k.on({ at: [0, top(0) + W * 0.004, W * 0.055], out: [0, 0.25, 1], up: [0, 1, 0] }, () => k.scaled(1, 0.66, 1, () => {
        k.lathe(
          [[0, 0], [W * 0.05, 0], [W * 0.05, W * 0.01], [W * 0.042, W * 0.014], [W * 0.04, W * 0.009], [0, W * 0.012]], metal,
          { crease: 30 }
        );
        k.rod(W * 0.038, W * 0.004, W * 0.0125, { stuff: 'enamel', colour: '#8a1a1c' });
      }));
      for (const x of [-1, 1]) k.move(x * half * 0.965, (top(half) + low(half)) / 2, W * 0.05, () => screw(k, W * 0.011));
    });
  },

  // Slush-moulded: hollow, glossy, with the fine upright creases real ones have
  lips(k, s) {
    const W = s.size, { full, open, smile } = s.takes, n = k.fine(64, 24), m = k.fine(12, 6), gap = W * 0.16 * open,
      c = s.colours[0];
    facing(k, () => {
      for (const upper of [true, false]) {
        const thick = (x) => W * (upper ? 0.15 : 0.19) * (0.45 + 0.75 * full) * (1 - abs(x) ** (upper ? 1.9 : 2.3)) * (
          upper ? 1 - 0.3 * Math.exp(-((x / 0.13) ** 2)) + 0.09 * Math.exp(-(((abs(x) - 0.24) / 0.13) ** 2)) : 1
        ),
          y0 = (x) => smile * W * 0.11 * (x * x - 0.35) + (upper ? 1 : -1) * gap * 0.5 * (1 - x * x) - (
            upper ? W * 0.018 * Math.exp(-((x / 0.16) ** 2)) : 0
          );
        surface(k, n, m, (u, v) => {
          const x = 2 * u - 1, a = PI * (v * 1.16 - 0.16), t = thick(x),
            crease = 1 - 0.055 * max(0, sin(x * 46 + 3 * wobble(x * 5, 2))) * sin(PI * v) * (0.4 + 0.6 * hash(floor(x * 7.3) + 9)),
            out = t * (0.62 + 0.3 * full) * sin(max(0, a)) ** 0.8 * crease + (a < 0 ? a * t * 0.6 : 0) + W * 0.035 * (1 - x * x);
          return [x * W * 0.5 * (1 - 0.02 * sin(a)), y0(x) + (upper ? 1 : -1) * (t * (1 - cos(a)) * 0.5), max(0, out)];
        }, (u, v) => (
          { stuff: 'rubbery', colour: shaded(c, -0.3 * (1 - v) ** 3 - 0.05 * (v > 0.94 ? 1 : 0)), gloss: 0.9 }
        ), { flip: !upper });
      }
      k.prism([list(30, (i) => {
        const a = TAU * i / 30;
        return [W * 0.485 * cos(a), smile * W * 0.11 * (cos(a) ** 2 - 0.35) + (gap * 0.5 + W * 0.05) * sin(a)];
      })], 0, W * 0.02, { stuff: 'gum', colour: '#3a0a10' }, { bevel: 0 });
      if (open > 0.25)
        for (let i = -3; i <= 3; i++)
          k.block(
            [i * W * 0.075 - W * 0.034, gap * 0.5 * (1 - (i / 7) ** 2) - W * 0.075, W * 0.02],
            [i * W * 0.075 + W * 0.034, gap * 0.5 + W * 0.02, W * 0.055], { stuff: 'tooth' }, { bevel: W * 0.012 }
          );
    });
  },

  // Soft foam in a glossy skin. It hangs out, and goes on hanging out while the robot turns
  tongue(k, s) {
    const L = s.size, { wide, curl, fork } = s.takes, w = L * 0.5 * wide, c = s.colours[0], tip = s.colours[1] ?? shaded(c, 0.12);
    facing(k, () => {
      k.limp(() => {
        const path = curve(
          [
            [0, 0, 0], [0, -L * 0.02, L * 0.16], [0, -L * 0.3, L * (0.26 + 0.04 * curl)], [0, -L * 0.66, L * 0.2],
            [0, -L * (0.95 - 0.1 * curl), L * (0.14 + 0.3 * curl)], [0, -L * (0.98 - 0.32 * curl), L * (0.12 + 0.52 * curl)]
          ].slice(0, curl > 0.35 ? 6 : 5),
          k.fine(34, 14)
        ),
          split = 1 - 0.32 * fork, half = (t) => (w / 2) * (0.72 + 0.4 * sin(PI * min(1, t * 1.05)) ** 0.8) * (
            t > 0.8 ? sqrt(max(0.0001, 1 - ((t - 0.8) / 0.2) ** 2.4)) : 1
          );
        const blade = (side) => loft(k, path, (a, t) => {
          const cut_ = side && t > split ? (t - split) / (1 - split) : 0, h = half(t) * (side ? 1 - 0.5 * cut_ ** 0.7 : 1),
            x0 = side * (cut_ ** 0.8 * w * 0.27), q = cos(a), up = sin(a),
            thick = L * 0.055 * (1 - 0.5 * t ** 2) * (side && cut_ > 0.9 ? 1 - (cut_ - 0.9) * 6 : 1),
            groove = up > 0 ? 0.55 * Math.exp(-((q / 0.16) ** 2)) * (1 - t ** 3) : 0, grain = up > 0.2
              ? 0.05 * sin(t * 190 + 9 * q) * sin(q * 31) : 0;
          return [
            x0 + h * sign(q) * abs(q) ** 0.85,
            thick * (up > 0 ? 1 - groove + grain : 0.8) * sign(up) * abs(up) ** 0.7 + abs(q) ** 2 * h * 0.12
          ];
        }, (u, t) => (
          { stuff: 'jelly', colour: blend(shaded(c, -0.22 * (1 - t) ** 2 - (u > 0.5 ? 0.2 : 0)), tip, 0.75 * t ** 3) }
        ), { n: k.fine(30, 14), up: [0, 0, 1], caps: [false, true] });
        if (fork > 0.05) { blade(-1); blade(1); } else blade(0);
      }, { from: [0, 0, 0], long: L, most: L * 0.34 });
      k.scaled(
        1, 0.42, 1, () => k.tube(w * 0.66, w * 0.4, 0, L * 0.09, { stuff: 'rubbery', colour: '#3b1518' }, { bevel: L * 0.02 })
      );
      if (k.near) glue(k, ring(20, (a) => [w * 0.68 * cos(a), w * 0.3 * sin(a), 0.3]), L * 0.012);
    });
  },

  // Two shells pulled over a wooden form. The lower one hangs on a rubber band, so it clacks
  beak(k, s) {
    const L = s.size, { kind, hook, open } = s.takes, [horny, dark, face] = s.colours,
      r = L * { eagle: 0.3, parrot: 0.4, toucan: 0.27, raven: 0.23, shoebill: 0.42 }[kind];
    const long = { eagle: 1, parrot: 0.72, toucan: 1.5, raven: 1.1, shoebill: 1.2 }[kind] * L * 0.86;
    faced(k, lies(k) ? { z: 'front', y: 'up' } : { z: 'off', y: 'up' }, () => {
      const spine = curve(
        [
          [0, 0, 0], [0, long * 0.04, long * 0.36], [0, -long * (0.02 + 0.06 * hook), long * 0.74],
          [0, -long * (0.1 + 0.3 * hook), long * (0.99 - 0.06 * hook)]
        ],
        k.fine(30, 14)
      ),
        fall = {
          eagle: 0.72, parrot: 0.55, toucan: 0.45, raven: 0.95, shoebill: 0.5
        }[kind], thick = (t) => r * max(0.02, (1 - t ** 1.7) ** fall),
        tone = (v, u) => (
          kind === 'toucan' ? blend(horny, dark, smooth(0.78, 0.84, v) + (1 - smooth(0.02, 0.05, v)))
            : blend(horny, dark, smooth(0.55, 1, v) * 0.9)
        );
      const shell =
        (upper) => loft(k, spine.map((p) => (upper ? p : [p[0], p[1] * 0.4 - r * 0.02, p[2] * (0.8 - 0.12 * hook)])), (a, t) => {
          const q = thick(t), c = cos(a), d = sin(a), top = upper ? d > -0.05 : d < 0.05,
            edge = upper ? -0.1 * q - (kind === 'shoebill' ? 0.05 : 0.02) * r * sin(t * 26) : 0;
          return [
            q * 0.82 * c * (1 - 0.25 * max(0, upper ? d : -d) ** 2),
            top ? q * (upper ? 1 : 0.62) * d * (1 + 0.12 * (kind === 'parrot' ? sin(PI * t) : 0)) + (abs(d) < 0.2 ? edge : 0)
              : edge + q * 0.04 * d
          ];
        }, (u, v) => ({ stuff: 'horn', colour: tone(v, u), gloss: 0.35 }), { n: k.fine(30, 14), up: [0, 1, 0], caps: [false, true] });
      shell(true);
      k.joint(
        'jaw', { kind: 'spring', at: [0, -r * 0.05, 0], axis: [0, 0, 1], stiff: 520, damp: 6, gain: 0.8, most: 9 },
        () => k.turned('x', 5 + 26 * open, () => shell(false))
      );
      // the bare skin at its root, and the holes it breathes through
      loft(k, spine.slice(0, 9), (a, t) => {
        const q = thick(t * 8 / 30) * 1.05 + r * 0.05 * sin(PI * t), lift = 0.03 * r * sin(a * 7 + t * 5);
        return [(q + lift) * 0.84 * cos(a), (q + lift) * (sin(a) > 0 ? 1 : 0.2) * sin(a)];
      }, {
        stuff: 'rubbery', colour: face ?? blend(horny, '#ffe08a', 0.5), gloss: -0.2
      }, { n: k.fine(28, 14), up: [0, 1, 0], caps: [false, false] });
      for (const x of [-1, 1])
        k.on({ at: [x * r * 0.56, r * 0.6, long * 0.17], out: [x, 0.75, 0.15], up: [0, 0, 1] }, () => k.scaled(0.5, 1.1, 1, () => {
          k.tube(r * 0.13, r * 0.08, -r * 0.1, r * 0.05, { stuff: 'rubbery', colour: shaded(face ?? horny, -0.15) });
          k.rod(r * 0.085, -r * 0.09, r * 0.0, 'black');
        }));
    });
  },

  // Poured foam rubber, soft enough to press flat. You can see where the pouring hole was cut off behind
  'pig-snout'(k, s) {
    const W = s.size, c = s.colours[0], { wrinkles, turned, holes } = s.takes, folds = clamp(round(wrinkles), 0, 6);
    facing(k, () => hundred(k, W, () => k.turned('x', -turned * 22, () => {
      const hole = { round: [13, 15], slit: [6.5, 19], heart: [12, 12] }[holes],
        disc = egg([0, 0, 47], [49, 41, 13]), neck = limb([0, 4, 0], [0, 1, 40], 45, 38),
        body =
          cut(5, join(9, (x, y, z) => max(neck(x, y, z), -z, z - 46), disc,
            ...list(folds, (i) => torus([0, 5 - i, 11 + i * 8], [0, 0, 1], 43 - i * 1.6, 3.6))),
          mirroredX(egg([18.5, 1, 60], [hole[0], hole[1], 23], [0, 0])), ...(
            holes === 'heart' ? [mirroredX(egg([13, -10, 60], [8, 11, 20]))] : []
          ));
      sculpt(
        k, body,
        (p) => (
          {
            stuff: 'rubbery', colour: blend(
              c, shaded(c, -0.42),
              smooth(54, 40, p[2]) * 0.25 + (hypot(abs(p[0]) - 18.5, p[1] - 1) < 15 ? smooth(52, 38, p[2]) * 0.9 : 0)
            ), gloss: -0.5
          }
        ),
        { box: [[-54, -48, 0], [54, 50, 66]], cell: 4, name: `snout|${holes}|${folds}|${c}` }
      );
      if (k.near) for (let i = 0; i < 14; i++) {
        const a = -PI * (0.08 + 0.84 * hash(i)), q = [44 * cos(a), 36 * sin(a), 48];
        k.pipe(
          [q, add(q, [cos(a) * 7, sin(a) * 7, 9]), add(q, [cos(a) * 13, sin(a) * 15 - 4, 12 + 7 * hash(i * 3)])], 0.42,
          { stuff: 'hair', colour: '#f3dcd2' }, { sides: 4, size: (t) => 1 - 0.8 * t }
        );
      }
      glue(k, ring(26, (a) => [47 * cos(a), 47 * sin(a) + 4, 0.5]), 1.5);
    })));
  },
};
const mirroredX = (a) => (x, y, z) => a(abs(x), y, z);
// An outline with its corners cut round, so that a bent bar can follow it
function roundedLoop(p, r, n) {
  const out = [], N = p.length;
  p.forEach((b, i) => {
    const a = p[(i + N - 1) % N], c = p[(i + 1) % N], u = unit([a[0] - b[0], a[1] - b[1], 0]),
      v = unit([c[0] - b[0], c[1] - b[1], 0]);
    if (u[0] * v[0] + u[1] * v[1] < -0.8) { out.push(b); return; }
    const A = [b[0] + u[0] * r, b[1] + u[1] * r], C = [b[0] + v[0] * r, b[1] + v[1] * r];
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      out.push([0, 1].map((q) => A[q] * (1 - t) ** 2 + 2 * b[q] * t * (1 - t) + C[q] * t * t));
    }
  });
  return out;
}
