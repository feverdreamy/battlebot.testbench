// More cloth: a pennant on a whip, a tie, a fringe, rags. What waves is a net (../cloth.js), what hangs in threads swings with the
// robot.
import { add, blend, clamp, cross, dot, hash, mix, unit } from '../maker.js';
import { tintBytes } from '../../parts/stuff.js';
import { wave } from '../print.js';
import { net, top } from './cloth.js';
import { faced, facing, fibre, lies, list, loft, ring, shaded, stitches, wayIn, wobble } from './form.js';

const { PI, abs, cos, floor, max, min, round, sign, sin } = Math, TAU = 2 * PI;
const silk = (colour) => ({ stuff: 'silk', colour }), dyes = (...colours) => colours.map((c) => tintBytes(c));

export const rags = {
  // A glass-fibre whip in a spring foot, as on a beach buggy, so that somebody sees it coming
  pennant(k, s) {
    const W = s.size, { high, print, end } = s.takes, [one, two = '#f4f1ea'] = s.colours, pole = W * high, H = W * 0.52, nx = 18,
      ny = 6, r = max(0.9, W * 0.011);
    faced(k, { z: 'up', x: lies(k) ? 'back' : '-off' }, () => {
      k.lathe(
        [[0, 0], [r * 5.5, 0], [r * 5.5, r * 1.2], [r * 3, r * 2.2], [r * 2.4, r * 4], [0, r * 4]], 'black-oxide', { crease: 40 }
      );
      k.helix(r * 1.7, r * 0.5, r * 3.6, r * 13, 7, 'spring-steel', { axis: 'z', closedEnds: 1 });
      k.joint('whip', { kind: 'spring', at: [0, 0, r * 4], axis: [0, 0, 1], stiff: 150, damp: 1.7, gain: 1.2, most: 30 }, () => {
        k.lathe([[0, r * 12], [r * 1.6, r * 12], [r * 1.5, r * 17], [r, r * 18], [0, r * 18]], 'black-oxide', { crease: 40 });
        const rod = list(12, (i, t) => [W * 0.05 * t ** 2.4, 0, mix(r * 16, pole, t)]);
        k.pipe(rod, r, { stuff: 'uhmw', colour: '#e8e4d8' }, { sides: 8, size: (t) => 1.05 - 0.45 * t });
        k.ball(r * 1.9, [W * 0.05, 0, pole + r], { stuff: 'rubbery', colour: one });
        const at = (u, v) => {
          const taper = end === 'square' ? 1 : end === 'swallow' ? 1 - 0.45 * u : 1 - 0.93 * u,
            notch = end === 'swallow' ? W * 0.3 * u ** 3 * (1 - abs(2 * v - 1)) : 0;
          return [W * 0.05 + r + u * W - notch, W * 0.012 * sin(u * 9 + v), pole - W * 0.015 - (0.5 + (v - 0.5) * taper) * H];
        };
        const says = {
          halves: (u, v) => v - 0.5, stripes: (u) => wave(u * 3 + 0.25),
          checker: (u, v) => wave(u * 3 + 0.25) * wave(v * 1.5 + 0.5), border: (u, v) => max(0.14 - v, v - 0.86, 0.06 - u),
          chevrons: (u, v) => wave(u * 3 + 0.9 * abs(v - 0.5))
        }[print];
        net(
          k,
          {
            nx, ny, at, held: Array.from({ length: ny + 1 }, (_, j) => [0, j]), stuff: silk(one), back: silk(one), print: says
              && { at: says, colours: dyes(one, two), fine: k.fine(2, 1) }, size: [W, H], heavy: 0.06, stiff: 0.4, rests: false
          }
        );
        for (const v of [0.06, 0.5, 0.94])
          k.pipe(
            ring(8, (a) => [W * 0.048 + r * 1.5 * cos(a), r * 1.5 * sin(a), pole - W * 0.015 - v * H]), r * 0.32,
            { stuff: 'nylon', colour: '#17181b' }, { closed: true, sides: 5 }
          );
      });
    });
  },

  // Cut on the bias, so the stripes run down to the right. The clip is on the back, for people who can't tie one either
  necktie(k, s) {
    const L = s.size, { print, wide, collar } = s.takes, bands = clamp(round(s.takes.stripes), 0, 30),
      [navy, gold, shirt = '#f4f2ec'] = s.colours, W = L * 0.26 * wide, nx = 8, ny = 32;
    facing(k, () => {
      const knot = L * 0.085, width = (v) => W * (v < 0.86 ? 0.4 + 0.6 * (v / 0.86) ** 0.9 : 1), low = (v) => {
        const t = clamp((v - 0.8) / 0.2);
        return t * t * (3 - 2 * t);
      };
      const at = (u, v) => {
        const w = width(v), x = (u - 0.5) * w, b = low(v), row = v * L * 0.88;
        return [
          x, -knot * 0.55 - row - (1 - b) * x * 0.85 * min(1, v * 8) + b * (abs(x) * 1.05 - W * 0.45),
          4 + 0.05 * W * cos(PI * (u - 0.5)) + L * 0.02 * sin(v * 3)
        ];
      };
      const rows = 15, says = {
        stripes: bands
          && ((u, v) => wave(v * bands) + 0.12), half: (u, v) => v - 0.72,
          check: (u, v) => max(0.055 - abs(u - 0.32), 0.055 - abs(u - 0.7), 0.014 - abs(v * 8 - floor(v * 8) - 0.5) / 8),
        dots: (u, v) => {
          const row = floor(v * rows), x = (u - 0.5) * 3 + (row % 2) / 2;
          return 0.24 - Math.hypot(x - round(x), (v * rows - row - 0.5) * 0.9);
        }
      }[print];
      net(
        k,
        {
          nx, ny, at, held: top(nx), stuff: { ...silk(navy), pattern: 'twill', pitch: 0.8 }, back: silk(shaded(navy, -0.35)), print: says
            ? { at: says, colours: dyes(navy, gold), fine: k.fine(print === 'check' ? 3 : 2, 1) }
            : undefined, size: [W, L], heavy: 0.55, stiff: 0.6
        }
      );
      // the knot, a little crooked, with the dimple below it
      loft(k, [
        [0, knot * 0.35, knot * 0.55], [0, knot * 0.2, knot * 0.62], [0, -knot * 0.35, knot * 0.62], [0, -knot * 0.95, knot * 0.5],
        [0, -knot * 1.12, knot * 0.42]
      ], (a, t) => {
        const w = [0.72, 0.86, 0.74, 0.52, 0.4][round(t * 4)] * knot * (0.75 + 0.25 * wide),
          h = knot * [0.3, 0.42, 0.42, 0.3, 0.16][round(t * 4)], c = cos(a), d = sin(a);
        return [
          w * sign(c) * abs(c) ** 0.7,
          h * sign(d) * abs(d) ** 0.8 - (t > 0.6 && d > 0 ? h * 0.35 * Math.exp(-((c / 0.25) ** 2)) : 0)
        ];
      },
        {
          stuff: 'silk', colour: print === 'half' ? gold : navy, pattern: 'twill', pitch: 0.8
        }, { n: k.fine(24, 12), up: [0, 0, 1] });
      if (collar) for (const x of [-1, 1]) k.scaled(x, 1, 1, () => {
        const q = L * 0.13,
          flap = [
            [knot * 0.1, knot * 0.7], [q * 1.5, knot * 1.2], [q * 1.62, knot * 0.6], [q * 1.32, -q * 0.62],
            [knot * 0.45, knot * 0.1]
          ];
        k.sheet(
          flap, { stuff: 'silk', colour: shirt, pattern: 'twill', pitch: 0.7, gloss: -1 },
          { thick: 1.2, bend: (u, v) => knot * 0.28 + knot * 0.4 * Math.exp(-(((u - q * 0.7) / q) ** 2)), fine: q * 0.3 }
        );
        stitches(
          k,
          [flap[1], flap[2], flap[3], flap[4]].map(
            ([u, v], i) => [
              u * 0.95 + (i === 3 ? 2 : 0), v + (i < 2 ? -1.2 : 1.6),
              knot * 0.28 + knot * 0.4 * Math.exp(-(((u * 0.95 - q * 0.7) / q) ** 2)) + 0.8
            ]
          ),
          { stuff: 'wool', colour: shaded(shirt, -0.16) }, { long: 2, gap: 1.4, r: 0.22 }
        );
      });
    });
  },

  // By the metre from the curtain shop, ironed on. x runs along the edge; the threads fall from there, wherever down is
  skirt(k, s) {
    const h = s.takes.high * s.scale, { kind, full } = s.takes, [c, second = shaded(c, -0.35)] = s.colours, L = s.long,
      down = wayIn(k, 'down'), wall = abs(down[2]) < 0.7;
    // on a lid it hangs over the edge that is nearer: outwards first, then down
    const out = s.closed ? -1 : sign(
      abs(s.at?.[1] ?? 0) > abs(s.at?.[0] ?? 0) ? wayIn(k, 'outside')[1] : wayIn(k, (s.at?.[0] ?? 1) > 0 ? 'front' : 'back')[1]
    ) || 1,
      place = wall ? (x, off, fall) => [x + down[0] * fall, down[1] * fall, 1 + off]
        : (x, off, fall) => [x, out * (2 + off), 1 - fall];
    const count = min(
      900,
      max(
        4, round((L / (h * { threads: 0.05, grass: 0.075, tassels: 0.3, beads: 0.13, feathers: 0.2 }[kind])) * (0.5 + 0.7 * full))
      )
    ),
      slabs = Math.ceil(L / 120);
    for (let slab = 0; slab < slabs; slab++) k.limp(() => {
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.5) / count) * L, a = hash(i * 3.1), b = hash(i * 7.7), l = h * (0.9 + 0.14 * a);
        if (floor(x / 120) !== slab) continue;
        const colour = b > 0.62 ? blend(c, second, 0.55) : shaded(c, 0.2 * (a - 0.5)), drift = (b - 0.5) * h * 0.14,
          line = [
            place(x, 0, 0), place(x + drift * 0.3, h * (0.05 + 0.05 * b), l * 0.35), place(x + drift, h * (0.03 + 0.05 * a), l)
          ];
        if (kind === 'threads') k.lock(line, h * 0.034, { stuff: 'wool', colour }, { flat: 0.9, step: h * 0.24 });
        else if (kind === 'grass') k.lock(
          [line[0], add(line[1], [0, 0, 0]), line[2]], (t) => h * 0.085 * (1 - 0.8 * t ** 2),
          { ...fibre(colour, h * 0.012, 'silk'), gloss: -0.8 }, { flat: 0.2, step: h * 0.2 }
        );
        else if (kind === 'tassels') {
          k.lock([line[0], place(x, h * 0.05, h * 0.3)], h * 0.05, { stuff: 'silk', colour: second }, { flat: 1, step: h * 0.15 });
          k.ball(h * 0.075, place(x, h * 0.055, h * 0.34), { stuff: 'silk', colour: second });
          for (let j = 0; j < k.fine(9, 5); j++) {
            const g = j * 2.4, q = h * 0.055;
            k.lock(
              [
                place(x, h * 0.055, h * 0.36), place(x + q * cos(g), h * 0.055 + q * sin(g) * 0.7, h * 0.52),
                place(x + q * 1.35 * cos(g), h * 0.055 + q * sin(g), l)
              ],
              h * 0.036, { stuff: 'silk', colour: j % 3 ? c : colour }, { flat: 0.9, step: h * 0.25 }
            );
          }
        } else if (kind === 'feathers') {
          const p = line[0], d = unit(add(line[2], p, -1)), off = wall ? [0, 0, 1] : [0, out, 0], z = cross(d, [1, 0, 0]),
            way = dot(z, off) < 0 ? -1 : 1;
          k.within(
            [...d, way, 0, 0, ...z.map((v) => v * way), ...add(p, off, i % 2 ? 1.6 : 0.2)],
            () => k.feather(l, h * 0.32, { stuff: 'feather', colour }, { curl: h * 0.16 }), 'z'
          );
        } else {                                               // beads on a thread, the same row for everybody, more or less
          k.lock([line[0], line[2]], h * 0.012, { stuff: 'nylon', colour: '#e8e6de' }, { flat: 1, step: h });
          for (let j = 0; j < 8; j++) {
            const t = (j + 0.6) / 8, big = j === 7 ? 1.5 : j % 3 === 2 ? 1.2 : 0.8;
            k.on(
              { at: place(x, h * 0.05, l * t), out: wall ? down : [0, 0, 1] },
              () => k.scaled(
                h * 0.045 * big, h * 0.045 * big, h * 0.045 * big,
                () => k.stamp(
                  `bead|${j % 3 === 2 ? second : c}`,
                  (q) => q.lathe(
                    [[0, -0.8], [0.62, -0.62], [1, 0], [0.62, 0.62], [0, 0.8]],
                    { stuff: 'lacquer', colour: j % 3 === 2 ? second : c }, { n: 8, crease: 80, bevel: 0 }
                  )
                )
              )
            );
          }
        }
      }
    }, { from: place(min(L, slab * 120 + 60), 0, 0), long: h * 1.4, most: h * 0.42 });
    // the braid it is sewn to
    const w = max(3, h * 0.09),
      band = wall ? [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.05], [0, h * 0.07], [-w / 2, h * 0.05]]
        : [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.05], [-w / 2, h * 0.05]];
    k.sweep(
      list(max(2, round(L / 14)) + 1, (i, t) => [t * L, 0, 0.5]), band,
      { stuff: 'wool', colour: second, pattern: 'braid', pitch: h * 0.045 }, { up: [0, 0, 1], step: 14 }
    );
  },

  // A shirt that has seen the inside of a gearbox, torn into strips and tied on with string
  rags(k, s) {
    const L = s.size, W = L * s.takes.wide, { dirt, patch } = s.takes, strips = clamp(round(s.takes.strips), 1, 8),
      [c, second = '#a34a32'] = s.colours;
    facing(k, () => {
      for (let i = 0; i < strips; i++) {
        const t = strips > 1 ? i / (strips - 1) : 0.5, w = (W / strips) * (1.25 + 0.5 * hash(i * 3)), x = (t - 0.5) * (W - w * 0.7),
          l = L * (0.62 + 0.42 * hash(i * 7 + 1)), nx = 7, ny = 18,
          own = i % 3 === 1 && patch ? blend(c, second, 0.75) : shaded(c, 0.24 * (hash(i * 5) - 0.5)),
          spot = [
            1 + floor(hash(i * 11) * 2), 3 + floor(hash(i * 13) * 4)
          ], tone = Array.from({ length: (nx + 1) * (ny + 1) }, (_, q) => {
            const a = q % (nx + 1), b = floor(q / (nx + 1)),
              dark = dirt * clamp(0.2 + 0.8 * (b / ny) + 0.35 * wobble(a * 1.35 + i, b * 0.9));
            const sewn = patch && i % 2 === 0 && a >= spot[0] && a < spot[0] + 3 && b >= spot[1] && b < spot[1] + 5;
            return tintBytes(blend(sewn ? second : own, '#1c1712', 0.72 * dark));
          });
        net(k, {
          nx, ny, at: (u, v) => {
            const torn = v > 0.99 ? L * 0.13 * (hash(i * 17 + round(u * nx)) - 0.5) : 0;
            return [
              x + (u - 0.5) * w * (1 - 0.35 * v * hash(i) + 0.05 * sin(v * 17 + i)), -v * l + torn,
              3 + i % 2 * 3 + 2.5 * sin(u * 5 + i) + 5 * v
            ];
          }, held: top(nx, 2), stuff: {
            stuff: 'wool', colour: own, pattern: 'twill', pitch: 1.4
          }, size: [w, l], heavy: 0.42, stiff: 0.2, dye: (a, b) => tone[b * (nx + 1) + a], soft: true
        });
      }
      const rope = { stuff: 'wool', colour: '#b39a68', pattern: 'strands', pitch: 0.9 }, r = max(1.2, L * 0.014),
        line = list(k.fine(26, 12), (i, t) => [(t - 0.5) * W * 1.12, L * 0.012 * wobble(t * 9, 1), r * 2.4 + r * 0.8 * sin(t * 9)]);
      k.pipe(line, r, rope, { sides: 8, ends: 'round' });
      for (const x of [-0.5, 0.5]) k.move(x * W * 1.04, 0, r, () => {
        k.pipe(
          ring(14, (a) => [r * 1.5 * cos(a), r * 2.6 * sin(a), r * (1.2 + sin(a * 2) * 0.5)]), r * 0.95, rope,
          { closed: true, sides: 7 }
        );
        for (const d of [-1, 1])
          k.pipe(
            [[0, 0, r * 1.6], [d * r * 3 + x * r * 3, -r * 5, r * 1.4], [d * r * 4 + x * r * 4, -r * (9 + d * 2), r]], r * 0.85,
            rope, { sides: 7, ends: 'round', size: (t) => 1 + 0.35 * (t > 0.9 ? 1 : 0) }
          );
      });
    });
  },
};
