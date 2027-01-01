// More hats. They stand on z = 0 with their opening down, x to the front. size is across the brim or the band.
import { add, blend, clamp, cross, hash, mix, unit } from '../maker.js';
import { curve, faced, frames, lies, list, loft, ring, shaded, smooth, stitches, surface, wobble } from './form.js';
import { horn } from './heads.js';
import { ballOfWool } from './tails.js';

const { PI, abs, atan2, cos, exp, floor, hypot, max, min, round, sin } = Math, TAU = 2 * PI;
/** lean: to the side · up: how far a brim or a guard hangs below the opening, so that it does not go through the lid the hat lies on */
const worn = (k, draw, lean = 0, up = 0) => faced(k, lies(k) ? { z: 'up', x: 'front' } : { z: 'up', x: 'off' }, () => (
  k.turned('x', lean, () => k.move(0, 0, lies(k) ? up : 0, draw))
));
const cotton = (colour, pitch = 0.9) => ({ stuff: 'silk', colour, pattern: 'twill', pitch, gloss: -1 });
const ribbon = (k, path, w, stuff) => k.sweep(
  path, [[-w / 2, -0.3], [w / 2, -0.3], [w / 2, 0.7], [-w / 2, 0.7]], stuff, { closed: true, up: [0, 0, 1], step: 5 }
);
const star5 = (r, inner = 0.42) => Array.from({ length: 10 }, (_, i) => {
  const a = PI / 2 + (PI * i) / 5, q = i % 2 ? r * inner : r;
  return [q * cos(a), q * sin(a)];
});
/** Fur along a ring: at(a, b) → the middle of the roll at angle a, r its thickness */
function furRoll(k, at, r, colour, { n = 40, hair = 1 } = {}) {
  k.pelt((u, v) => {
    const a = TAU * u, c = at(a), e = at(a + 0.02), t = unit(add(e, c, -1)), x = unit(cross(t, [0, 0, 1])), b = TAU * v,
      d = [x[0] * cos(b), x[1] * cos(b), sin(b)], w = 1 + 0.08 * sin(a * 9);
    return { p: add(c, d, r * 0.62 * w), n: d };
  }, {
    deep: r * 0.55, stuff: 'pile', colour: shaded(colour, -0.22), tip: colour, hair, layers: k.fine(8, 4),
    grid: [k.fine(n, n * 0.7), k.fine(12, 8)], size: [TAU * hypot(...at(0)), TAU * r]
  });
}

export const headgear = {
  // Blocked over a wooden head, the dents pressed in by hand and never quite even
  'cowboy-hat'(k, s) {
    const R = s.size / 2, { high, curl, crease } = s.takes, [felt, leather] = s.colours, a0 = R * 0.56, b0 = R * 0.47,
      H = s.size * high;
    worn(k, () => {
      const n = k.fine(64, 28), m = k.fine(26, 11), crown = (u, v) => {
        const a = TAU * u, t = v < 0.6 ? v / 0.6 : 1,
          q = v < 0.6 ? 1 - 0.14 * t ** 1.5 : 0.86 * cos(((v - 0.6) / 0.4) * PI / 2) ** 0.8,
          pinch = crease === 'pinch' ? 0.24 * exp(-(((abs(((a + PI) % TAU) - PI) - 0.62) / 0.34) ** 2)) * smooth(0.15, 0.85, v)
            : 0.05 * exp(-(((abs(((a + PI) % TAU) - PI) - 0.7) / 0.3) ** 2)) * smooth(0.3, 0.8, v),
          x = q * cos(a) * (1 - pinch), y = q * sin(a) * (1 - pinch), up = v < 0.6 ? sin(t * PI / 2 * 0.98) ** 0.72 * 0.93
            : 0.93 + 0.07 * sin(((v - 0.6) / 0.4) * PI / 2);
        const long = exp(-((y / 0.2) ** 2)) * smooth(-0.85, -0.45, x) * (1 - 0.35 * x),
          side = exp(-(((abs(y) - 0.5) / 0.17) ** 2)) * exp(-(((x - 0.22) / 0.42) ** 2)),
          dent = smooth(0.52, 0.72, v) * (
            crease === 'cattleman' ? 0.26 * long + 0.2 * side : crease === 'pinch'
              ? 0.34 * exp(-((y / 0.3) ** 2)) * smooth(-0.95, -0.2, x) : 0
          );
        return [x * a0 * (1 + 0.012 * wobble(a * 3, 2)), y * b0, H * (up * (1 - 0.06 * x) - dent)];
      };
      surface(
        k, n, m, crown,
        (u, v) => ({ stuff: 'felt', colour: shaded(felt, -0.1 * smooth(0.55, 0.75, v) + 0.05 * wobble(u * 14, v * 5)) }),
        { closed: true }
      );
      const brim = (u, v) => {
        const a = TAU * u, side = abs(sin(a)), rx = mix(a0 * 0.99, R * 1.06, v),
          ry = mix(b0 * 0.99, R * (0.97 - 0.36 * curl * v), v);
        return [
          rx * cos(a), ry * sin(a),
          R * (
            0.62 * curl * side ** 2.6 * v ** 1.7 - 0.13 * (1 - side) ** 1.4 * v ** 1.5 * (cos(a) > 0 ? 1 : 0.6) + 0.012
              * wobble(a * 3, v)
          ) + R * 0.13
        ];
      };
      k.move(0, 0, -R * 0.11, () => {
        surface(k, n, k.fine(9, 5), brim, { stuff: 'felt', colour: felt }, { closed: true, thick: max(1.6, R * 0.035) });
        const edge = ring(n + 1, (a) => brim(a / TAU, 0.955));
        stitches(
          k, [...edge, edge[0]].map((p) => add(p, [0, 0, R * 0.02])), { stuff: 'wool', colour: shaded(felt, 0.4) },
          { long: R * 0.045, gap: R * 0.028, r: R * 0.0055, normal: [0, 0, 1] }
        );
      });
      // the band: a strap with a buckle on the left, punched for a head that grew
      surface(k, n, 2, (u, v) => {
        const p = crown(u, mix(0.03, 0.13, v));
        return [p[0] * 1.03, p[1] * 1.03, p[2]];
      }, { stuff: 'hide', colour: leather, gloss: 0.5 }, { closed: true, thick: 0.9 });
      const at = crown(0.25, 0.08);
      k.on({ at: [at[0], at[1] * 1.03 + 0.8, at[2]], out: [0, 1, 0.1], up: [0, 0, 1] }, () => {
        const h = R * 0.1;
        k.prism(
          [
            [[-h, -h * 1.25, h * 0.4], [h, -h * 1.25, h * 0.4], [h, h * 1.25, h * 0.4], [-h, h * 1.25, h * 0.4]],
            [[-h * 0.62, -h * 0.85], [h * 0.62, -h * 0.85], [h * 0.62, h * 0.85], [-h * 0.62, h * 0.85]]
          ],
          0, h * 0.24, { stuff: 'gilt' }, { bevel: h * 0.08 }
        );
        k.rod(h * 0.1, 0, h * 1.3, { stuff: 'gilt' }, { axis: 'x' });
        for (let i = 1; i < 4; i++) k.move(-h * (1.1 + i * 0.8), 0, 0.3, () => k.rod(h * 0.12, 0, 0.3, 'black'));
      });
    }, 3, R * 0.12);
  },

  // Wool felt, steamed and turned up, with a braid sewn round by somebody at sea
  'pirate-hat'(k, s) {
    const R = s.size / 2, { kind, badge, feather } = s.takes, [felt, gold, plume = '#c8141f'] = s.colours, c0 = R * 0.5,
      points = kind === 'tricorn' ? [0, TAU / 3, -TAU / 3] : [PI / 2, -PI / 2];
    worn(k, () => {
      const n = k.fine(90, 36), wide = kind === 'tricorn' ? 1 : 1.12;
      k.lathe(
        [[c0, 0], [c0 * 0.98, R * 0.24], [c0 * 0.86, R * 0.44], [c0 * 0.55, R * 0.55], [0, R * 0.58]],
        { stuff: 'felt', colour: felt }, { crease: 70, bevel: 0 }
      );
      const brim = (u, v) => {
        const a = TAU * u, near = min(...points.map((p) => abs(atan2(sin(a - p), cos(a - p))))), half = PI / points.length,
          f = smooth(0, 1, min(1, near / (half * 0.86))), lift = mix(0.06, 1.45, f ** 0.8),
          w = R * mix(0.62 * wide, kind === 'tricorn' ? 0.52 : cos(a) > 0 ? 0.72 : 0.62, f ** 0.5), l = w * v,
          bend = lift * min(1, v * 2.2);
        return [
          cos(a) * (c0 + l * cos(bend)), sin(a) * (c0 + l * cos(bend)),
          R * 0.03 + l * sin(bend) + R * 0.012 * wobble(a * 5, v * 3) * v
        ];
      };
      surface(k, n, k.fine(10, 5), brim, { stuff: 'felt', colour: felt }, { closed: true, thick: max(1.5, R * 0.032) });
      for (const [v, r] of [[0.99, 0.024], [0.9, 0.0085]])
        k.pipe(
          ring(n, (a) => brim(a / TAU, v)), R * r, { stuff: 'wool', colour: gold, pattern: 'braid', pitch: R * 0.03 },
          { closed: true, sides: 8, smooth: false }
        );
      const front = kind === 'tricorn' ? PI / 3 : 0, p = brim(front / TAU, 0.6), q = brim(front / TAU, 0.75),
        low = brim(front / TAU, 0.5), up = unit(add(q, low, -1)), out = unit(cross(cross(up, [cos(front), sin(front), 0]), up)),
        r = R * 0.2;
      k.on({ at: add(p, out, R * 0.03), out, up }, () => {
        if (badge === 'skull') bones(k, r, '#efe8d4');
        else if (badge === 'star') k.prism([star5(r * 1.1)], 0, r * 0.16, { stuff: 'gilt', colour: gold }, { bevel: r * 0.07 });
        else if (badge === 'spanner') {
          for (const t of [45, -45])
            k.turned(
              'z', t,
              () => k.prism(
                [
                  [
                    [-r * 1.2, -r * 0.13], [r * 0.7, -r * 0.13], [r * 0.9, -r * 0.36], [r * 1.35, -r * 0.3], [r * 1.1, -r * 0.1],
                    [r * 1.1, r * 0.1], [r * 1.35, r * 0.3], [r * 0.9, r * 0.36], [r * 0.7, r * 0.13], [-r * 1.2, r * 0.13]
                  ]
                ],
                t > 0 ? 0 : r * 0.1, t > 0 ? r * 0.1 : r * 0.2, { stuff: 'silk', colour: '#efe8d4' }, { bevel: 0.2 }
              )
            );
        }
      });
      if (feather) {
        const b = brim((front + (kind === 'tricorn' ? 1.1 : 0.75)) / TAU, 0.45), F = R * 1.35;
        k.within(
          [-0.55, 0.25, 0.78, 0.1, 0.95, -0.24, -0.8, -0.05, -0.55, ...b],
          () => k.feather(F, F * 0.28, { stuff: 'feather', colour: plume }, { curl: F * 0.42, tip: 0.55, hollow: 0.3 }), 'z'
        );
      }
    }, 0);
  },

  // Starched cotton on a stiff band, pleat by pleat. Tomato is optional
  'chef-hat'(k, s) {
    const R = s.size / 2, { puff, lean, splash } = s.takes, pleats = clamp(round(s.takes.pleats), 5, 60),
      [white, sauce] = s.colours, r = R * 0.72, band = R * 0.62, up = R * (0.95 + 0.75 * puff), out = R * (0.98 + 0.36 * puff);
    worn(k, () => {
      surface(
        k, k.fine(48, 22), 4, (u, v) => [r * 1.03 * cos(TAU * u), r * sin(TAU * u), band * v], cotton(shaded(white, -0.02)),
        { closed: true, thick: 1.4 }
      );
      for (const z of [0.06, 0.94])
        stitches(
          k, ring(41, (a) => [r * 1.045 * cos(a), r * 1.015 * sin(a), band * z]), { stuff: 'wool', colour: shaded(white, -0.1) },
          { long: R * 0.05, gap: R * 0.03, r: R * 0.006, normal: (p) => unit([p[0], p[1], 0]) }
        );
      k.limp(() => {
        const n = k.fine(pleats * 6, pleats * 2),
          profile = curve(
            [
              [r * 0.99, 0, 0], [r * 1.06, 0.1, 0], [out * 0.98, 0.36, 0], [out, 0.62, 0], [out * 0.86, 0.87, 0],
              [out * 0.5, 1.0, 0], [out * 0.1, 0.94, 0], [0.01, 0.93, 0]
            ],
            k.fine(26, 12)
          ),
          m = profile.length - 1;
        surface(k, n, m, (u, v) => {
          const a = TAU * u, [q, h] = profile[round(v * m)],
            deep = 0.085 * smooth(0, 0.12, v) * (1 - 0.35 * v) * (v < 0.93 ? 1 : (1 - v) / 0.07),
            fold = abs(sin((a * pleats) / 2 + 0.7 * v * sin(a * 3))) ** 0.6,
            w = 1 - deep * (1 - fold) * 1.5 + 0.035 * wobble(a * 2.3, v * 4) * v, tip = lean * R * (0.75 * h ** 1.6);
          return [
            q * w * cos(a), q * w * sin(a) + tip, band + up * h * (1 - 0.13 * lean * sin(a) * h) + R * 0.02 * wobble(a * 3, 5) * h
          ];
        }, (u, v) => {
          const fold = abs(sin(PI * u * pleats + 0.7 * v * sin(TAU * u * 3))) ** 0.6;
          return cotton(shaded(white, -0.16 * (1 - fold) * smooth(0, 0.1, v) * (1 - v)));
        }, { closed: true });
      }, { from: [0, 0, band], long: up, most: R * 0.13 });
      if (splash > 0) for (let i = 0; i < round(splash * 14); i++) {
        const a = -0.9 + 1.8 * hash(i * 3), z = band * (0.12 + 0.76 * hash(i * 5)), q = R * (0.02 + 0.055 * hash(i * 7) ** 2);
        k.on({ at: [r * 1.05 * cos(a), r * 1.02 * sin(a), z], out: [cos(a), sin(a), 0], up: [0, 0, 1] }, () => k.prism([ring(14, (g, j) => {
          const w = q * (1 + 0.3 * hash(i * 17 + j) + (sin(g) < -0.8 ? 0.9 * hash(i) : 0));
          return [w * cos(g), w * sin(g)];
        })], 0, 0.5, { stuff: 'jelly', colour: sauce }, { bevel: 0.2 }));
      }
    }, 3);
  },

  // Felt over buckram; the wire in the tip was left out, which is why it hangs
  'wizard-hat'(k, s) {
    const R = s.size / 2, { bent, crumple } = s.takes, stars = clamp(round(s.takes.stars), 0, 40), [felt, gold] = s.colours,
      r = R * 0.6, H = s.size * 1.08;
    worn(k, () => {
      const n = k.fine(46, 20), m = k.fine(44, 18),
        path = curve(
          [
            [0, 0, 0], [0, 0, H * 0.34], [-H * 0.05 * bent, H * 0.05 * bent, H * 0.6],
            [-H * 0.22 * bent, H * 0.17 * bent, H * (0.84 - 0.1 * bent)], [-H * 0.42 * bent, H * 0.32 * bent, H * (1 - 0.42 * bent)]
          ],
          m
        ),
        fold = (t) => crumple * (
          0.1 * exp(-(((t - 0.36) / 0.045) ** 2)) + 0.12 * exp(-(((t - 0.6) / 0.04) ** 2)) + 0.1 * exp(-(((t - 0.78) / 0.035) ** 2))
        ), thick = (a, t) => r * (0.045 + 0.955 * (1 - t) ** 1.06) * (
          1 - fold(t) * (0.6 + 0.5 * cos(a * 2 + t * 9)) + 0.03 * wobble(a * 2, t * 14)
        ), f = frames(path, [1, 0, 0]);
      const on = (a, t, h = 0) => {
        const j = min(m, round(t * m)), q = f[j], w = thick(a, j / m) + h;
        return add(add(q.p, q.x, w * cos(a)), q.y, w * sin(a));
      };
      k.limp(() => {
        loft(k, path, (a, t) => {
          const w = thick(a, t);
          return [w * cos(a), w * sin(a)];
        }, (u, t) => (
          { stuff: 'felt', colour: shaded(felt, 0.1 * t - 0.14 * clamp(fold(t) * 7)) }
        ), { n, up: [1, 0, 0], caps: [false, true] });
        for (let i = 0; i < stars; i++) {
          const t = 0.13 + 0.68 * ((i + 0.5) / stars) ** 1.12, a = i * 2.39996 + 0.7, c = on(a, t), e = on(a + 0.1, t),
            g = on(a, min(1, t + 0.05)), out = unit(cross(unit(add(e, c, -1)), unit(add(g, c, -1)))),
            q = R * (0.055 + 0.05 * hash(i * 3)) * (1 - 0.5 * t);
          k.on({ at: add(c, out, 0.3), out, turn: hash(i) * 70 }, () => {
            const gilded = { stuff: 'silk', colour: gold, gloss: 0.5 };
            if (i % 4 === 2) k.prism([[...list(12, (j, x) => {
              const w = mix(-2.2, 2.2, x);
              return [q * 1.15 * cos(w), q * 1.15 * sin(w)];
            }), ...list(10, (j, x) => {
              const w = mix(1.85, -1.85, x);
              return [q * 0.3 + q * 0.86 * cos(w), q * 0.86 * sin(w)];
            })]], -q * 0.3, q * 0.12, gilded, { bevel: q * 0.05 });
            else k.prism([star5(q * 1.2)], -q * 0.3, q * 0.12, gilded, { bevel: q * 0.05 });
          });
        }
      }, { from: [0, 0, H * 0.3], long: H * 0.9, most: H * 0.2 });
      const brim = (u, v) => {
        const a = TAU * u, q = mix(r * 0.98, R * (1 + 0.04 * sin(a * 3)), v);
        return [q * cos(a), q * sin(a), R * (0.02 + v ** 1.6 * (0.1 * sin(a * 2 + 0.6) + 0.07 * sin(a * 3 + 2)) * (0.4 + crumple))];
      };
      surface(k, n, k.fine(8, 4), brim, { stuff: 'felt', colour: felt }, { closed: true, thick: max(1.4, R * 0.03) });
      const hem = ring(n + 1, (a) => add(brim(a / TAU, 0.95), [0, 0, R * 0.018]));
      stitches(k, hem, { stuff: 'wool', colour: gold }, { long: R * 0.055, gap: R * 0.035, r: R * 0.007 });
      surface(k, n, 2, (u, v) => {
        const p = on(TAU * u, 0.015 + 0.085 * v, R * 0.012);
        return p;
      }, { stuff: 'hide', colour: shaded(felt, -0.6), gloss: 0.3 }, { closed: true, thick: 1 });
      k.on({ at: [r * 0.98, 0, H * 0.058], out: [1, 0, 0.16], up: [0, 0, 1] }, () => {
        const q = R * 0.12;
        k.prism(
          [
            [[-q, -q * 0.9, 1], [q, -q * 0.9, 1], [q, q * 0.9, 1], [-q, q * 0.9, 1]],
            [[-q * 0.6, -q * 0.52], [q * 0.6, -q * 0.52], [q * 0.6, q * 0.52], [-q * 0.6, q * 0.52]]
          ],
          0, q * 0.26, { stuff: 'gilt', colour: gold }, { bevel: q * 0.1 }
        );
        k.rod(q * 0.09, -q * 0.1, q * 0.9, { stuff: 'gilt', colour: gold }, { axis: 'x' });
      });
    }, 0, R * (0.12 + 0.12 * crumple));
  },

  // Four plates hammered on a sandbag, held by brass straps. The horns are from the opera
  'viking-helmet'(k, s) {
    const R = s.size * 0.36, { horns, guard, dents } = s.takes, [steel, ivory, brass = '#c79a3e'] = s.colours, H = R * 1.12,
      metal = { stuff: 'tin', colour: steel };
    // on a lid it rests on its guard and on the back of its rim
    worn(k, () => k.move(-R * 1.12, 0, 0, () => k.turned('y', guard !== 'none' && lies(k) ? -13 : 0, () => k.move(R * 1.12, 0, 0, () => {
      const hit = (a, b) => {
        let d = 0;
        for (let i = 0; i < 9; i++) {
          const p = hash(i * 3 + 5) * TAU, q = 0.25 + 0.85 * hash(i * 7), l = hypot(atan2(sin(a - p), cos(a - p)) * cos(b), b - q);
          d += exp(-((l / 0.15) ** 2));
        }
        return d;
      },
        dome = (a, b, more = 0) => {
          const q = 1 + more / R + 0.007 * wobble(a * 7, b * 11) - dents * 0.06 * hit(a, b);
          return [R * 1.12 * q * cos(a) * cos(b) ** 0.92, R * q * sin(a) * cos(b) ** 0.92, H * (0.12 + 0.93 * sin(b) * q)];
        };
      surface(k, k.fine(64, 26), k.fine(20, 9), (u, v) => dome(TAU * u, (PI / 2) * v * 0.999), metal, { closed: true });
      surface(k, k.fine(48, 22), 3, (u, v) => {
        const a = TAU * u, q = 1.035 + 0.02 * sin(PI * v);
        return [R * 1.12 * q * cos(a), R * q * sin(a), H * mix(0, 0.2, v)];
      }, { stuff: 'gilt', colour: brass }, { closed: true, thick: R * 0.04 });
      const strap = (a) => k.sweep(
        list(k.fine(14, 7), (i, t) => dome(a, mix(0.05, PI / 2, t), R * 0.012)),
        [[-R * 0.085, 0], [R * 0.085, 0], [R * 0.07, R * 0.03], [-R * 0.07, R * 0.03]], { stuff: 'gilt', colour: brass },
        { up: [cos(a), sin(a), 0.4], corner: R * 0.012 }
      );
      for (let i = 0; i < 4; i++) strap(i * PI / 2);
      k.move(
        0, 0, H * 1.045,
        () => k.lathe(
          [[0, 0], [R * 0.19, 0], [R * 0.17, R * 0.04], [R * 0.06, R * 0.1], [R * 0.055, R * 0.15], [0, R * 0.2]],
          { stuff: 'gilt', colour: brass }, { crease: 40 }
        )
      );
      const studs = k.fine(20, 10), size = R * 0.011;
      const small = (at, out) => k.on(
        { at, out },
        () => k.scaled(
          size, size, size,
          () => k.stamp(
            `rivet|${brass}`,
            (q) => q.lathe(
              [[3, 0], [2.7, 1.1], [1.6, 2], [0, 2.3]], { stuff: 'gilt', colour: brass }, { n: 10, crease: 70, bevel: 0 }
            )
          )
        )
      );
      for (let i = 0; i < studs; i++) {
        const a = TAU * (i + 0.5) / studs;
        small([R * 1.12 * 1.06 * cos(a), R * 1.06 * sin(a), H * 0.1], [cos(a), sin(a), 0]);
      }
      if (k.near) for (let i = 0; i < 4; i++) for (const b of [0.35, 0.62, 0.9, 1.17]) {
        const a = i * PI / 2;
        small(dome(a, b, R * 0.04), [cos(a) * cos(b), sin(a) * cos(b), sin(b)]);
      }
      if (guard !== 'none') k.on({ at: [R * 1.2, 0, H * 0.13], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        k.sheet(
          [
            [-R * 0.13, R * 0.14], [R * 0.13, R * 0.14], [R * 0.1, -R * 0.42], [R * 0.15, -R * 0.62], [0, -R * 0.68],
            [-R * 0.15, -R * 0.62], [-R * 0.1, -R * 0.42]
          ],
          { stuff: 'gilt', colour: brass }, { thick: R * 0.045, bend: (x) => -x * x / R * 1.6, fine: R * 0.12 }
        );
        if (guard === 'spectacle') for (const y of [-1, 1]) k.sweep(list(22, (i, t) => {
          const a = mix(PI * 1.02, -PI * 0.02, 0) + t * PI * 1.02;
          return [
            y * R * 0.4 + R * 0.3 * cos(a), -R * 0.1 + R * 0.34 * sin(a),
            -((abs(y * R * 0.4 + R * 0.3 * cos(a)) / R) ** 2) * R * 0.42
          ];
        }), [
          [-R * 0.05, -R * 0.02], [R * 0.05, -R * 0.02], [R * 0.05, R * 0.03], [-R * 0.05, R * 0.03]
        ], metal, { up: [0, 0, 1], corner: R * 0.01 });
      });
      if (horns !== 'none') for (const y of [-1, 1]) k.within([1, 0, 0, 0, y, 0, 0, 0, 1, 0, y * R * 0.93, H * 0.36], () => {
        const L = s.size * 0.42, q = R * 0.21,
          way = {
            bull: [[0, 0, 0], [0, L * 0.32, L * 0.1], [0, L * 0.62, L * 0.34], [L * 0.06, L * 0.66, L * 0.78]],
            up: [[0, 0, 0], [0, L * 0.2, L * 0.16], [0, L * 0.3, L * 0.55], [L * 0.05, L * 0.16, L * 1.05]],
            ram: [
              [0, 0, 0], [-L * 0.2, L * 0.2, L * 0.26], [-L * 0.55, L * 0.32, L * 0.08], [-L * 0.46, L * 0.42, -L * 0.34],
              [-L * 0.08, L * 0.5, -L * 0.36], [L * 0.02, L * 0.56, -L * 0.1]
            ]
          }[horns];
        horn(
          k, curve(way, 34), q, { stuff: 'horn', colour: ivory },
          { rings: horns === 'ram' ? 11 : 4, deep: horns === 'ram' ? 0.12 : 0.03, power: 0.75 }
        );
        k.on({ at: [0, 0, 0], out: [0, 1, 0.3] }, () => {
          k.lathe(
            [[q * 0.9, 0], [q * 1.45, 0], [q * 1.4, q * 0.18], [q * 1.12, q * 0.34], [q * 1.1, q * 0.72], [q * 0.94, q * 0.76]],
            { stuff: 'gilt', colour: brass }, { crease: 40 }
          );
        });
      }, 'z');
    }))), 0);
  },

  // Injection-moulded, so there is a gate mark on top, and somebody left the sticker on
  'hard-hat'(k, s) {
    const R = s.size * 0.42, { brim, tape, scuffs } = s.takes, ribs = clamp(round(s.takes.ribs), 0, 6),
      [yellow, strip = '#d8dde0'] = s.colours, H = R * 1.0;
    worn(k, () => {
      const plastic = { stuff: 'plastic', colour: yellow, gloss: 0.45 }, dome = (a, b, more = 0) => {
        const y = sin(a) * cos(b),
          rib = ribs
            ? list(
              ribs, (i) => (ribs > 1 ? (i / (ribs - 1) - 0.5) * 0.62 : 0)
            ).reduce((m, c) => max(m, 1 - smooth(0.05, 0.095, abs(y - c))), 0) * smooth(0.16, 0.42, b)
            : 0,
          q = 1 + 0.05 * rib + more / R;
        return [R * 1.16 * q * cos(a) * cos(b) ** 0.8, R * q * sin(a) * cos(b) ** 0.8, H * (0.1 + 0.95 * q * sin(b) ** 1.02)];
      };
      surface(k, k.fine(96, 34), k.fine(24, 10), (u, v) => dome(TAU * u, (PI / 2) * v * 0.999), (u, v) => {
        const scrape = scuffs * smooth(0.35, 0.8, wobble(u * 30 + 3, v * 40)) * smooth(0.5, 0.9, v);
        return { ...plastic, colour: blend(yellow, '#8f8a78', scrape * 0.5) };
      }, { closed: true });
      const round_ = brim === 'round', lip = (u, v) => {
        const a = TAU * u, w = R * (round_ ? 0.3 : 0.075 + 0.36 * smooth(0.25, 0.95, cos(a))) * v;
        return [
          (R * 1.16 + w) * cos(a), (R + w * (round_ ? 1 : 0.7)) * sin(a),
          H * 0.105 - R * (round_ ? 0.09 : 0.07 + 0.05 * smooth(0.2, 1, cos(a))) * v ** 1.3
        ];
      };
      surface(k, k.fine(72, 30), 4, lip, plastic, { closed: true, thick: R * 0.03 });
      k.pipe(ring(48, (a) => lip(a / TAU, 1)), R * 0.026, plastic, { closed: true, sides: 7 });
      if (tape)
        surface(
          k, k.fine(64, 26), 2, (u, v) => dome(TAU * u, mix(0.13, 0.27, v), R * 0.012),
          (u) => ({ stuff: 'foil', colour: floor(u * 32) % 2 ? strip : shaded(strip, -0.12), gloss: 0.4 }),
          { closed: true, uv: (u, v) => [u * TAU * R, v * 10] }
        );
      k.move(0, 0, H * 1.05 + (ribs % 2 ? R * 0.05 : 0), () => {
        k.lathe([[0, 0], [R * 0.05, 0], [R * 0.045, R * 0.012], [0, R * 0.014]], plastic);
      });
      const b = tape ? 0.55 : 0.34, a = 0, at = dome(a, b, R * 0.075 * (ribs ? 1 : 0.2)), g = R * 0.34;
      k.on({ at, out: [cos(b), 0, sin(b)], up: [0, 0, 1] }, () => {
        const bow = (x, y) => -(x * x) / (R * 2.1) - (y * y) / (R * 2.4);
        k.sheet(
          [[-g, -g * 0.52, 0], [g, -g * 0.52], [g, g * 0.52], [-g, g * 0.52]].map(([x, y]) => [x, y]),
          { stuff: 'vinyl', colour: '#f6f4ec' }, { thick: 0.4, bend: bow, fine: g * 0.25 }
        );
        k.move(0, 0, 0.42, () => {
          const ink = { stuff: 'ink', colour: '#1a1a1c' }, wrap = R * 1.05;
          k.text('DAYS SINCE LAST', ink, { y: g * 0.3, size: g * 0.15, bold: true, wrap });
          k.text('ACCIDENT', ink, { y: g * 0.08, size: g * 0.15, bold: true, wrap });
          k.text('0', { stuff: 'ink', colour: '#c8141f' }, { y: -g * 0.25, size: g * 0.32, bold: true, wrap });
        });
      });
      for (const y of [-1, 1])
        k.on(
          { at: [0, y * R * 1.0, H * 0.2], out: [0, y, 0], up: [0, 0, 1] },
          () => k.block([-R * 0.12, -R * 0.07, -R * 0.02], [R * 0.12, R * 0.06, R * 0.035], plastic, { bevel: R * 0.015 })
        );
    }, 2);
  },

  // Eight slices of cotton, a button, a bent wire. The faster it drives, the faster it turns
  'propeller-cap'(k, s) {
    const R = s.size * 0.46, gores = clamp(round(s.takes.gores), 3, 24), blades = clamp(round(s.takes.blades), 1, 6),
      { peak } = s.takes, [red, yellow, blue] = s.colours, dress = [red, yellow, blue], H = R * 0.86;
    worn(k, () => {
      const dome = (a, t, more = 0) => {
        const g = abs(sin((a * gores) / 2)) ** 0.45, q = (1 + 0.035 * g) * (R + more);
        return [q * cos(a) * cos(t * PI / 2) ** 0.72, q * sin(a) * cos(t * PI / 2) ** 0.72, H * sin(t * PI / 2) * (1 + 0.02 * g)];
      };
      for (let i = 0; i < gores; i++)
        surface(
          k, k.fine(8, 4), k.fine(12, 6), (u, v) => dome(TAU * (i + u) / gores, v * 0.998),
          {
            ...cotton(
              dress[gores % 3 === 1 && i === gores - 1 ? 1 : i % (gores % 2 && gores % 3 ? 3 : gores % 3 ? 2 : 3)]
            ), pitch: 1.1
          }
        );
      for (let i = 0; i < gores; i++)
        for (const side of [-0.035, 0.035])
          stitches(
            k, list(12, (j, t) => dome(TAU * i / gores + side * 1, 0.04 + t * 0.8, 0.4)), { stuff: 'wool', colour: '#f6f2e6' },
            { long: R * 0.045, gap: R * 0.035, r: R * 0.006, normal: (p) => unit([p[0], p[1], p[2] * 1.2]) }
          );
      k.pipe(
        ring(48, (a) => [R * 1.01 * cos(a), R * 1.01 * sin(a), R * 0.03]), R * 0.035, cotton(blue), { closed: true, sides: 7 }
      );
      if (peak) surface(k, k.fine(22, 10), 5, (u, v) => {
        const a = (u - 0.5) * 1.9, w = R * 0.56 * cos((u - 0.5) * PI) ** 0.55 * v;
        return [
          R * 0.99 * cos(a) + w, R * 0.99 * sin(a) * (1 - 0.08 * v), R * 0.05 - w * 0.22 - R * 0.13 * (abs(u - 0.5) * 2) ** 2 * v
        ];
      }, cotton(red), { thick: R * 0.045 });
      k.move(0, 0, H * 1.0, () => {
        k.lathe([[0, 0], [R * 0.16, 0], [R * 0.14, R * 0.05], [0, R * 0.08]], cotton(blue), { crease: 80 });
        k.rod(R * 0.016, 0, R * 0.42, 'spring-steel');
        k.joint('propeller', {
          kind: 'spin', at: [0, 0, R * 0.36], axis: [0, 0, 1], speed: 7, of: 'drive', lazy: 2.5
        }, () => k.move(0, 0, R * 0.36, () => {
          for (let b = 0; b < blades; b++) k.turned('z', (360 * b) / blades, () => {
            const L = R * 0.86;
            surface(k, 5, k.fine(14, 7), (u, v) => {
              const t = v, w = L * 0.17 * sin(PI * (0.1 + 0.87 * t)) ** 0.6, a = mix(0.75, 0.28, t), x = (u - 0.5) * 2 * w;
              return [L * (0.04 + 0.96 * t), x * cos(a), x * sin(a)];
            }, { stuff: 'plastic', colour: dress[b % 3], gloss: 0.6 }, { thick: R * 0.022 });
          });
          k.lathe(
            [[0, -R * 0.05], [R * 0.06, -R * 0.05], [R * 0.07, R * 0.02], [R * 0.05, R * 0.07], [0, R * 0.09]],
            { stuff: 'plastic', colour: yellow, gloss: 0.6 }, { crease: 70 }
          );
        }));
      });
    }, 5);
  },

  // Acrylic felt, a strip of fur, one size. The seam runs down the back
  'santa-hat'(k, s) {
    const R = s.size * 0.42, { long, flop, bell } = s.takes, [red, white, second] = s.colours, L = s.size * (0.75 + 0.55 * long),
      stripes = clamp(round(s.takes.stripes), 0, 14);
    worn(k, () => {
      const m = k.fine(stripes ? stripes * 6 : 40, 18),
        path = curve(
          [
            [0, 0, R * 0.1], [0, 0, L * 0.3], [0, L * 0.09 * flop, L * (0.55 - 0.02 * flop)],
            [-L * 0.03, L * 0.38 * flop, L * (0.84 - 0.24 * flop)], [-L * 0.04, L * 0.62 * flop, L * (1.05 - 0.75 * flop)]
          ],
          m
        ),
        tip = path.at(-1);
      k.limp(() => {
        loft(k, path, (a, t) => {
          const w = R * 0.97 * (0.09 + 0.91 * (1 - t) ** 0.9) * (
            1 + 0.05 * wobble(a * 2, t * 9) - 0.09 * exp(-(((t - 0.52) / 0.05) ** 2)) * (0.6 + 0.6 * sin(a)) * flop
          );
          return [w * cos(a), w * sin(a)];
        }, (u, t) => (
          { stuff: 'felt', colour: stripes && floor(t * stripes) % 2 ? second ?? white : shaded(red, 0.06 * wobble(u * 12, t * 9)) }
        ), { n: k.fine(40, 18), up: [1, 0, 0], caps: [false, true] });
      }, { from: [0, 0, R * 0.2], long: L, most: L * 0.17 });
      furRoll(k, (a) => [R * 1.0 * cos(a), R * 1.0 * sin(a), R * 0.17], R * 0.24, white, { hair: max(0.8, R * 0.022) });
      k.joint('bobble', {
        kind: 'spring', at: path[round(m * 0.75)], axis: unit(add(tip, path[round(m * 0.75)], -1)), stiff: 190, damp: 3, gain: 1.3, most: 30
      }, () => {
        if (!bell) return void ballOfWool(k, R * 0.29, white, tip);
        k.on({ at: add(tip, [0, 0, -R * 0.16]), out: [0, 0, 1] }, () => {
          k.ball(R * 0.17, [0, 0, 0], { stuff: 'gilt' });
          k.lathe([[R * 0.17, -R * 0.02], [R * 0.185, -R * 0.02], [R * 0.185, R * 0.02], [R * 0.17, R * 0.02]], { stuff: 'gilt' });
          k.block([-R * 0.13, -R * 0.014, -R * 0.18], [R * 0.13, R * 0.014, -R * 0.1], 'black', { bevel: 0 });
        });
      });
    }, 0);
  },
};
// A skull and two bones, cut from felt, for hats of a certain kind
function bones(k, r, colour) {
  const felt = { stuff: 'felt', colour },
    bone = [
      [-r * 1.35, r * 0.1], [-r * 1.62, r * 0.24], [-r * 1.66, 0.02 * r], [-r * 1.62, -r * 0.24], [-r * 1.35, -r * 0.1],
      [r * 1.35, -r * 0.1], [r * 1.62, -r * 0.24], [r * 1.66, 0], [r * 1.62, r * 0.24], [r * 1.35, r * 0.1]
    ];
  for (const t of [28, -28])
    k.move(
      0, -r * 0.25, 0,
      () => k.turned(
        'z', t,
        () => k.prism(
          [bone.map((p) => p.map((x) => x * 0.86))], t > 0 ? 0 : r * 0.04, t > 0 ? r * 0.08 : r * 0.12, felt,
          { bevel: r * 0.03, corner: r * 0.1 }
        )
      )
    );
  const skull = [...list(18, (i, t) => {
    const a = mix(-0.35, PI + 0.35, t);
    return [r * 0.72 * cos(a), r * 0.32 + r * 0.66 * sin(a)];
  }), [-r * 0.4, -r * 0.2], [-r * 0.38, -r * 0.5], [r * 0.38, -r * 0.5], [r * 0.4, -r * 0.2]], hole = (x, y, a, b) => ring(
    14, (g) => [x + a * cos(g), y + b * sin(g)]
  );
  k.prism(
    [
      skull, hole(-r * 0.3, r * 0.26, r * 0.19, r * 0.22), hole(r * 0.3, r * 0.26, r * 0.19, r * 0.22),
      [[0, r * 0.06], [-r * 0.09, -r * 0.1], [r * 0.09, -r * 0.1]]
    ],
    r * 0.06, r * 0.22, felt, { bevel: r * 0.04 }
  );
  if (k.near)
    for (const x of [-0.13, 0, 0.13])
      k.block([x * r - r * 0.012, -r * 0.5, r * 0.2], [x * r + r * 0.012, -r * 0.27, r * 0.235], 'dark', { bevel: 0 });
}
