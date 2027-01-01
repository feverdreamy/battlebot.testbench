// Fur, scales, spikes. What lies along the surface is drawn flat, x and y from the middle; index.js bends it afterwards.
import { blend, hash } from '../maker.js';

const { PI, abs, cos, floor, max, min, pow, round, sin, sqrt } = Math;

export const hides = {
  fur(k, s) {
    const [w, h] = s.foot, deep = s.takes.deep * s.scale, [root, tip] = s.colours,
      edge = (x, y) => max(0, 1 - pow(pow(abs(2 * x / w), 3.4) + pow(abs(2 * y / h), 3.4), 1 / 3.4)),
      grid = [k.fine(26, 14), k.fine(20, 10)];
    const back = k.way.back, comb = [back[0] * deep * 0.55, back[1] * deep * 0.55 - deep * 0.12, 0];
    // a rounded cut-out: the square is drawn into it, so no corner is left over
    const round_ = (u, v) => {
      const a = 2 * u - 1, b = 2 * v - 1, m = max(abs(a), abs(b)), l = pow(pow(abs(a), 3.4) + pow(abs(b), 3.4), 1 / 3.4) || 1;
      return [(a * m * w) / 2 / l, (b * m * h) / 2 / l];
    };
    k.pelt((u, v) => {
      const [x, y] = round_(u, v), e = min(1, edge(x, y) * 7);
      return { p: [x, y, 0.3], n: [(2 * x / w) * (1 - e) * 1.2, (2 * y / h) * (1 - e) * 1.2, 1] };
    }, { deep, colour: root, tip, hair: 1.15 * sqrt(s.scale), grid, lay: comb, size: [w, h], layers: k.fine(18, 8) });
    const n = k.fine(round(min(900, (w * h) / 26)), 90), spots = s.takes.spots;
    for (let i = 0; i < n; i++) {
      const u = hash(i * 1.7), v = hash(i * 3.3), [x, y] = round_(u, v), a = hash(i * 7) * 0.8 - 0.4,
        l = deep * (0.9 + 0.5 * hash(i * 5)), dark = spots && hash(floor(x / 22) * 7 + floor(y / 18) * 31) < spots;
      k.lock(
        [
          [x, y, deep * 0.2], [x + comb[0] * 0.4 + a * l * 0.2, y + comb[1] * 0.4, l * 0.62],
          [x + comb[0] * 1.2 + a * l * 0.6, y + comb[1] * 1.2, l * 0.86]
        ],
        deep * 0.17, {
          stuff: 'hair', pattern: 'strands', pitch: deep * 0.035,
          colour: dark ? '#221610' : blend(root, tip, 0.35 + 0.65 * hash(i * 11))
        },
        { flat: 0.5, step: l * 0.4 }
      );
    }
  },
  scales(k, s) {
    const [w, h] = s.foot, each = s.takes.each * s.scale, rows = max(2, round(h / (each * 0.62))), [a, b] = s.colours,
      away = k.way.back, along = abs(away[0]) > 0.4 ? Math.sign(away[0]) : 0;
    const tile =
      (r, c, x, y) => k.stamp(`scale|${round(each * 10)}|${blend(a, b, round(4 * (r / rows + 0.25 * hash(r * 17 + c))) / 5)}`, (q) => {
        const e = each * 0.56;
        q.sheet(Array.from({ length: 22 }, (_, i) => {
          const t = (2 * PI * i) / 22, d = sin(t);
          return [e * cos(t) * (d > 0 ? 0.92 : 1 - 0.32 * d * d), d > 0 ? e * 0.72 * d : e * 1.18 * d];
        }), { stuff: 'candy', colour: blend(a, b, round(4 * (r / rows + 0.25 * hash(r * 17 + c))) / 5) }, {
          thick: 0.9, fine: each * 0.22, bend: (u, v) => each * 0.12 * (1 - (u / e) ** 2) - (v / e) * each * 0.085 + each * 0.02
        });
      });
    for (let r = 0; r < rows; r++) {
      const y = -h / 2 + (r + 0.5) * (h / rows), wide = w * sqrt(max(0.1, 1 - pow(abs(2 * y / h), 4))),
        n = max(1, round(wide / each));
      for (let c = 0; c < n; c++) {
        const x = (c - (n - 1) / 2 + (r % 2 ? 0.25 : -0.25)) * each;
        k.within(
          [cos(along * 0.35), sin(along * 0.35), 0, -sin(along * 0.35), cos(along * 0.35), 0, 0, 0, 1, x, y, 0.4],
          () => k.turned('x', 9, () => tile(r, c, x, y)), 'z'
        );
      }
    }
  },
  spikes(k, s) {
    const h = s.size, { kind, wide, worn } = s.takes, r = h * 0.3 * wide, stuff = { stuff: 'rubbery', colour: s.colours[0] },
      [, tip = blend(s.colours[0], '#ffffff', 0.35)] = s.colours;
    k.lathe([[0, 0], [r * 1.35, 0], [r * 1.3, h * 0.04], [r, h * 0.09]], stuff, { crease: 60 });
    if (kind === 'stud')
      k.lathe([[r, h * 0.08], [r * 0.98, h * 0.4], [r * 0.7, h * 0.62], [0, h * 0.7]], { stuff: 'chrome' }, { crease: 60 });
    else if (kind === 'thorn') {
      const b = k.way.back;
      k.sweep(
        [[0, 0, 0], [b[0] * h * 0.06, b[1] * h * 0.06, h * 0.4], [b[0] * h * 0.4, b[1] * h * 0.4, h * 0.95]],
        Array.from({ length: 14 }, (_, i) => [r * cos((PI * i) / 7), r * sin((PI * i) / 7)]), stuff,
        { size: (t) => max(0.04, 1 - t ** 0.9), ends: 'round', crease: 80, step: h * 0.08 }
      );
    } else if (kind === 'crystal') {
      for (const [a, l, q] of [[0, 1, 0.62], [70, 0.62, 0.4], [190, 0.7, 0.42], [300, 0.48, 0.36]])
        k.turned(
          'z', a,
          () => k.on(
            { at: [l === 1 ? 0 : r * 0.5, 0, 0], out: [l === 1 ? 0.05 : 0.45, 0, 1] },
            () => k.lathe(
              [[r * q, 0], [r * q * 1.08, h * l * 0.7], [0, h * l]], { stuff: 'candy', colour: s.colours[0] },
              { n: 6, crease: 10, bevel: 0.2 }
            )
          )
        );
    } else {
      // worn: the point has been rubbed off, and the pale inside shows
      const cut = 1 - 0.3 * worn, q = (t) => r * (0.93 - 0.81 * (t - 0.14) / 0.81);
      k.lathe([[r, h * 0.08], [r * 0.93, h * 0.14], [q(0.95 * cut), h * 0.95 * cut]], stuff, { crease: 60 });
      k.lathe(
        [[q(0.95 * cut), h * 0.95 * cut], [q(0.95 * cut) * 0.7, h * cut * 0.985], [0, h * cut]],
        { stuff: 'rubbery', colour: worn > 0.05 ? tip : s.colours[0], gloss: -0.4 * worn }, { crease: 60 }
      );
    }
  },
  studs(k, s) {
    const gap = max(4, s.takes.gap * s.scale), { kind, high } = s.takes, n = max(1, min(400, floor(s.long / gap))),
      r = min(s.wide * 0.42, gap * 0.48),
      chrome = s.colours[0] === '#c9ccd2' ? { stuff: 'chrome' } : { stuff: 'candy', colour: s.colours[0] },
      form = {
        pyramid: [[0, 0], [r, 0], [r, 0.5], [r * 0.2, r * 1.15 * high], [0, r * 1.25 * high]],
        cone: [[0, 0], [r * 0.9, 0], [r * 0.9, 0.5], [r * 0.1, r * 2.1 * high], [0, r * 2.2 * high]],
        dome: Array.from({ length: 8 }, (_, i) => [r * 0.95 * cos((PI * i) / 14), r * 0.8 * high * sin((PI * i) / 14)])
      }[kind];
    k.prism(
      [
        [[0, -s.wide / 2], [s.long, -s.wide / 2], [s.long, s.wide / 2], [0, s.wide / 2]]
      ], 0, 1.4, ['rubber', s.colours[1] ?? '#17171a'],
      { bevel: 0.4 }
    );
    for (let i = 0; i < n; i++)
      k.move(
        (i + 0.5) * (s.long / n), 0, 1.4,
        () => k.lathe(
          form, chrome,
          {
            crease: kind === 'dome' ? 80
              : 30, ...(kind === 'pyramid' ? { n: 4 } : { n: k.fine(16, 8) }), ...(kind === 'dome' ? { bevel: 0 } : {})
          }
        )
      );
  },
};
