// Horns, ears, bills, teeth, whiskers.
import { add, blend, clamp, hash, mix } from '../maker.js';
import { faced, loft } from './form.js';

const { PI, abs, cos, max, min, pow, round, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;           // on something level, so it stands up from there
/** Forward and up, wherever it was put: x forward, y to its left, z up */
export const standing = (k, draw, at) => faced(k, { z: 'up', x: 'front', at }, draw);
/** Off a front: x to the outside, y up, z away from the robot */
export const curve = (points, n = 24) => {                   // a smooth line through a few places
  const out = [], P = (i) => points[clamp(i, 0, points.length - 1)];
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * (points.length - 1), i = min(points.length - 2, Math.floor(t)), f = t - i,
      [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    out.push(
      [0, 1, 2].map(
        (j) => 0.5 * (
          2 * b[j] + (c[j] - a[j]) * f + (
            2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]
          ) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f
        )
      )
    );
  }
  return out;
};

/** A horn along a path, ringed at its root. rings: how many, deep: how proud they stand, tip: stuff of its last third */
export function horn(k, path, r, stuff, { rings = 0, deep = 0.09, tip = null, flat = 1, sharp = 0.05, power = 0.85 } = {}) {
  const thick = (t) => r * max(sharp, pow(1 - t, power)) * (
    1 + (rings && t < 0.72 ? deep * pow(abs(sin(PI * t * rings / 0.72)), 0.6) * (1 - t) : 0)
  ),
    base = Array.isArray(stuff) ? { stuff: stuff[0], colour: stuff[1] }
      : stuff, line = curve(path, max(k.fine(26, 12), round(rings * k.fine(8, 3)))),
    ring = (a, t) => [thick(t) * cos(a), thick(t) * flat * sin(a)], same = tip && tip.stuff === base.stuff;
  // the colour runs out to the tip, as it does where a horn is worn; only a cap of another stuff has an edge
  loft(
    k, line, ring, same ? (u, t) => ({ ...base, colour: blend(base.colour, tip.colour, clamp((t - 0.5) / 0.4)) }) : base,
    { n: k.fine(20, 10) }
  );
  if (!tip || same) return;
  const from = round(line.length * 0.68), part = line.slice(from), whole = line.length - 1;
  loft(
    k, part, (a, t) => ring(a, (from + t * (whole - from)) / whole).map((x) => x * 1.08 + 0.3 * Math.sign(x)), tip,
    { n: k.fine(20, 10) }
  );
}
const collar = (k, r) => {
  k.lathe(
    [[0, 0], [r * 1.45, 0], [r * 1.4, r * 0.18], [r * 1.12, r * 0.42], [r * 0.9, r * 0.45]], { stuff: 'resin', colour: '#2a1a14' },
    { crease: 40 }
  );
};

export const heads = {
  'dragon-horns'(k, s) {
    const L = s.size, r = L * 0.085, { rings, back, tuft } = s.takes, [gold, root, pale = '#f3e2b0'] = s.colours,
      z = (h) => L * h * (1.35 - 0.7 * back), make = () => {
        const path = curve(
          [
            [0, 0, 0], [
              -L * 0.2 * back, L * 0.05, z(0.24)
            ], [-L * 0.68 * back, L * 0.14, z(0.4)], [-L * 1.28 * back, L * 0.2, z(0.46)],
            [-L * 1.72 * back, L * 0.17, z(0.62)]
          ],
          40
        );
        k.shade(
          0.95,
          () => horn(
            k, path, r, { stuff: 'horn', colour: gold },
            { rings, deep: 0.16, tip: { stuff: 'horn', colour: pale } }
          )
        );
        const at = path[13];
        horn(
          k, curve([at, add(at, [-L * 0.02, L * 0.1, L * 0.08]), add(at, [-L * 0.13, L * 0.17, L * 0.13])], 14), r * 0.5,
          { stuff: 'horn', colour: gold }, { sharp: 0.08 }
        );
        k.lathe(
          [[0, 0], [r * 1.7, 0], [r * 1.6, r * 0.25], [r * 1.25, r * 0.6], [r * 1.0, r * 0.62]], { stuff: 'resin', colour: root },
          { crease: 40 }
        );
        if (tuft) for (let i = 0; i < 9; i++) {
          const a = (2 * PI * i) / 9;
          k.lock(
            [
              [r * 1.1 * cos(a), r * 1.1 * sin(a), r * 0.3], [r * 1.7 * cos(a) - r * 0.4, r * 1.7 * sin(a), r * 0.7],
              [r * 1.9 * cos(a) - r * 1.7, r * 1.9 * sin(a), r * 1.1]
            ],
            r * 0.6, { stuff: 'felt', colour: root }
          );
        }
      };
    // y runs to the outside
    faced(k, { z: lies(k) ? 'up' : 'off', y: lies(k) ? 'outside' : 'up' }, () => {
      if (lies(k) && outwardY(k) < 0) k.scaled(-1, 1, 1, make);
      else make();
    });
  },
  'bull-horns'(k, s) {
    const L = s.size, r = L * 0.13, { curl, rings, capped } = s.takes, [pale, dark, brass = '#c79a3e'] = s.colours;
    faced(k, lies(k) ? { z: 'up', x: 'outside' } : { z: 'off', x: 'outside' }, () => {
      // curl: 0 is straight out, 1 a lyre, more and it looks at itself
      const path = curve(
        [
          [-L * 0.03, 0, -L * 0.07], [L * 0.05, 0, L * 0.05], [L * 0.22, 0, L * 0.13], [L * 0.52, 0, L * (0.1 + 0.1 * curl)],
          [L * (0.92 - 0.18 * curl), 0, L * (0.2 + 0.26 * curl)], [L * (1.12 - 0.4 * curl), 0, L * (0.26 + 0.52 * curl)]
        ],
        30
      );
      collar(k, r);
      horn(
        k, path, r, { stuff: 'horn', colour: pale },
        {
          rings, deep: 0.03 + 0.012 * min(5, rings), tip: capped ? { stuff: 'gilt', colour: brass }
            : { stuff: 'horn', colour: dark }
        }
      );
      if (capped)
        k.on(
          { at: path.at(-1), out: add(path.at(-1), path.at(-3), -1) },
          () => k.ball(r * 0.3, [0, 0, 0], { stuff: 'gilt', colour: brass })
        );
    });
  },
  'devil-horns'(k, s) {
    const L = s.size, { curl, rings } = s.takes, r = L * 0.2, b = curl * 2;
    faced(k, lies(k) ? { z: 'up', x: 'outside' } : { z: 'off', x: 'outside' }, () => {
      k.lathe([[0, 0], [r * 1.4, 0], [r * 1.1, r * 0.25], [r, r * 0.3]], ['rubbery', s.colours[0]], { crease: 60 });
      horn(
        k, curve(
          [[0, 0, 0], [L * 0.16 * b, 0, L * 0.36], [L * 0.2 * b, 0, L * 0.68], [L * 0.05 * b - L * 0.2 * max(0, b - 1), 0, L]], 22
        ), r, ['rubbery', s.colours[0]],
        { rings, deep: 0.12 }
      );
    });
  },
  'duck-bill'(k, s) {
    const W = s.size, { long, open, freckles } = s.takes, L = W * long, [orange, dark, brown = '#3a2414'] = s.colours,
      foam = { stuff: 'rubbery', colour: orange, gloss: -0.1 };
    const blade = (grow) => Array.from({ length: 40 }, (_, i) => {
      const a = PI * (i / 39), c = cos(a), d = sin(a),
        wide = W * 0.5 * grow * (0.74 + 0.26 * d ** 0.7 * (1 + 0.15 * sin(a * 2 - PI / 2)));
      return [wide * Math.sign(c) * abs(c) ** 0.62, -L * grow * d ** 0.72 ];
    });
    faced(k, lies(k) ? { z: 'up', y: 'back' } : { z: 'up', y: '-off' }, () => {
      const roof = (x, y) => {
        const t = clamp(-y / L);
        return W * (0.16 * (1 - t) ** 1.6 + 0.035 * t * t) * (1 - (2 * x / W) ** 2 * 0.8) + W * 0.05 * (1 - t);
      };
      k.sheet([...blade(1), [-W * 0.37, 1], [W * 0.37, 1]], foam, { thick: 3.2, bend: roof, fine: k.fine(5, 10) });
      k.move(
        0, 0, -W * 0.06,
        () => k.turned('x', open * 17, () => k.joint(
          'jaw', { kind: 'spring', axis: [0, -1, 0], stiff: 420, damp: 5, most: 7 },
          () => k.sheet(
            [...blade(0.86), [-W * 0.32, 1], [W * 0.32, 1]], { ...foam, colour: dark },
            { thick: 3, bend: (x, y) => -W * 0.02 + (y / L) ** 2 * W * 0.03 + (2 * x / W) ** 2 * W * 0.05, fine: k.fine(6, 12) }
          )
        ))
      );
      for (let i = 0; i < freckles * 40; i++) {
        const x = (hash(i * 3) - 0.5) * W * 0.72, y = -L * (0.06 + 0.8 * hash(i * 7)), e = 1.5,
          slope = (roof(x + e, y) - roof(x - e, y)) / (2 * e);
        k.on(
          { at: [x, y, roof(x, y) + 1.62], out: [-slope, 0, 1] },
          () => k.scaled(
            1, 1.3, 0.1,
            () => k.ball(W * (0.006 + 0.012 * hash(i * 5) ** 2), [0, 0, 0], { stuff: 'enamel', colour: brown }, { n: 7 })
          )
        );
      }
      for (const x of [-1, 1]) {
        const at = [x * W * 0.11, -L * 0.2];
        k.on({ at: [...at, roof(...at) + 1.4], out: [x * 0.25, -0.25, 1], up: [0, 1, 0] }, () => k.scaled(1, 2.1, 1, () => {
          k.tube(W * 0.028, W * 0.018, -0.4, 0.7, foam);
          k.rod(W * 0.02, -0.2, 0.25, 'black');
        }));
      }
    });
  },
  'row-of-teeth'(k, s) {
    const h = s.takes.high * s.scale, kind = s.takes.kind,
      w = h * ({ human: 0.62, crocodile: 0.9, saw: 0.7, piranha: 0.6 }[kind] ?? 0.72), n = max(1, Math.round(s.long / w)),
      step = s.long / n, tooth = { stuff: 'tooth', colour: s.colours[0] }, gum = { stuff: 'gum', colour: s.colours[1] };
    k.pipe(
      Array.from({ length: n * 2 + 1 }, (_, i) => [(i * step) / 2, h * 0.1, h * (0.16 + (i % 2 ? 0.1 : 0))]), h * 0.24, gum,
      { sides: 9 }
    );
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step,
        tall = h * (kind === 'crocodile' ? (i % 2 ? 1 : 0.62) : kind === 'human' ? 0.72 : 0.86 + 0.2 * hash(i));
      if (kind === 'human') {
        k.block([x - step * 0.45, -tall, h * 0.06], [x + step * 0.45, 0, h * 0.34], tooth, { bevel: h * 0.12 });
        continue;
      }
      const p = [[x - step * 0.42, h * 0.08], [x + step * 0.1 * (kind === 'saw' ? 3 : 0), -tall], [x + step * 0.42, h * 0.08]];
      k.move(
        0, 0, h * 0.2,
        () => k.sheet(
          [p[0], [mix(p[0][0], p[1][0], 0.35), -tall * 0.42], p[1], [mix(p[2][0], p[1][0], 0.35), -tall * 0.42], p[2]], tooth,
          { thick: h * 0.12, bend: (u, v) => h * 0.14 * (1 - ((u - x) / step * 2) ** 2) * (1 + v / tall), fine: h * 0.2 }
        )
      );
    }
  },
  'dragon-whiskers'(k, s) {
    const L = s.size, { wave, tuft: big } = s.takes, r = max(0.9, L * 0.0085), [gold, tuft] = s.colours,
      rolls = (p, i, all) => add(p, [0, 0, L * 0.06 * wave * sin(i * 0.42) * (i / all.length)]);
    faced(k, lies(k) ? { z: 'up', x: 'front' } : { x: 'outside', y: 'up' }, () => {
      const side = lies(k) ? Math.sign(k.way.outside ? outwardY(k) : 1) : 1; k.limp(() => {
        const path = lies(k)
          ? curve(
            [
              [0, 0, 0], [L * 0.1, side * L * 0.04, L * 0.1], [L * 0.16, side * L * 0.17, L * 0.16], [0, side * L * 0.36, L * 0.17],
              [-L * 0.28, side * L * 0.46, L * 0.12], [-L * 0.56, side * L * 0.4, L * 0.22]
            ],
            44
          ).map(rolls)
          : curve(
            [
              [0, 0, 0], [L * 0.06, L * 0.02, L * 0.12], [L * 0.24, L * 0.1, L * 0.2], [L * 0.42, L * 0.2, L * 0.08],
              [L * 0.56, L * 0.16, -L * 0.14], [L * 0.62, L * 0.3, -L * 0.36]
            ],
            44
          ).map(rolls);
        k.sweep(
          path, Array.from({ length: 8 }, (_, i) => [r * cos((PI * i) / 4), r * sin((PI * i) / 4)]),
          { stuff: 'felt', colour: gold }, { size: (t) => 1 - 0.7 * t, ends: 'round', crease: 80 }
        );
        const end = path.at(-1), way = add(end, path.at(-5), -1);
        for (let i = 0; i < (big > 0 ? 7 : 0); i++) {
          const a = (i / 7) * 2 * PI, o = r * 2.6 * big;
          k.lock(
            [
              end, add(add(end, way, 1.1 * big), [o * cos(a) * 0.6, o * sin(a), o * 0.4]),
              add(add(end, way, (2.6 + hash(i)) * big), [o * cos(a) * 1.4, o * sin(a) * 1.6, o])
            ],
            r * 1.9, { stuff: 'felt', colour: tuft }
          );
        }
      }, { long: L, most: L * 0.34 });
      k.lathe([[0, 0], [r * 2.4, 0], [r * 1.8, r * 1.4], [r, r * 1.8]], { stuff: 'gilt', colour: gold });
    });
  },
  whiskers(k, s) {
    const L = s.size, { droop, curl } = s.takes, n = max(1, min(12, round(s.takes.count_of)));
    faced(k, { x: 'outside', y: 'up' }, () => k.limp(() => {
      for (let i = 0; i < n; i++) {
        const a = (n > 1 ? i / (n - 1) - 0.5 : 0) * 0.8 - droop * 0.5, y = (i - (n - 1) / 2) * 3;
        k.pipe(
          curve(
            [[0, y, 0], [L * 0.4 * cos(a), y + L * 0.4 * sin(a), L * 0.16], [L * 0.76 * cos(a), y + L * 0.76 * sin(a) - L * 0.03, L * 0.16],
              [L * (1 - 0.2 * curl) * cos(a), y + L * sin(a) - L * (0.06 - 0.3 * curl), L * 0.1]], 18
          ),
          0.55, { stuff: 'hair', colour: s.colours[0] }, { sides: 5, size: (t) => 1 - 0.7 * t }
        );
      }
      k.lathe([[0, 0], [n * 2.4, 0], [n * 1.8, n], [0, n * 1.4]], { stuff: 'felt', colour: '#e9ded6' }, { crease: 80 });
    }, { long: L, most: L * 0.2 }));
  },
  // foam from a joke shop, a glass ball off a tree, or somebody's grandmother
  'clown-nose'(k, s) {
    const r = s.size / 2, { kind, long } = s.takes, c = s.colours[0],
      stuff = {
        foam: { stuff: 'felt', colour: c }, glass: { stuff: 'candy', colour: c },
        knitted: { stuff: 'wool', colour: c, pattern: 'knit', pitch: max(1.1, r * 0.1) }
      }[kind];
    // long: a carrot, or somebody who said that the arena is in good order
    k.scaled(1 - 0.12 * min(1, long), 1 - 0.12 * min(1, long), 1, () => k.lathe(Array.from({ length: k.fine(20, 9) + 1 }, (_, i) => {
      const n = k.fine(20, 9), a = -PI * 0.36 + (PI * 0.86 * i) / n, out = max(0, sin(a));
      return [i === n ? 0 : r * cos(a) * (1 - 0.35 * min(1, long) * out), r * (0.9 + sin(a) + 3.2 * long * out ** 1.4)];
    }), stuff, { crease: 80, bevel: 0 }));
    if (kind === 'glass') k.move(0, 0, r * (1.86 + 3.2 * long), () => {
      k.lathe([[0, 0], [r * 0.2, 0], [r * 0.2, r * 0.16], [r * 0.1, r * 0.2], [0, r * 0.2]], { stuff: 'gilt' }, { crease: 40 });
    });
    if (kind === 'foam' && k.near)
      k.lathe([[r * 0.97, r * 0.86], [r * 1.005, r * 0.9], [r * 0.97, r * 0.94]], stuff, { closed: true });
  },
};
// Which side "outside" lies on in the frame one is drawing in
const outwardY = (k) => {
  const { outside, front, up } = k.way,
    left = [up[1] * front[2] - up[2] * front[1], up[2] * front[0] - up[0] * front[2], up[0] * front[1] - up[1] * front[0]];
  return outside[0] * left[0] + outside[1] * left[1] + outside[2] * left[2];
};
