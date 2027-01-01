// Ears, horns and feelers that are sewn, cast or bent from wire.
import { add, blend, clamp, cross, hash, mix, sub, unit } from '../maker.js';
import {
  curve, faced, fibre, frames, glue, lies, list, loft, ring, shaded, smooth, stitches, strandOf, surface, upright, wayIn, wobble
} from './form.js';
import { bowOf } from './ribbon.js';

const { PI, abs, cos, floor, max, min, pow, round, sign, sin, sqrt } = Math, TAU = 2 * PI;

/*
 * A sewn ear: two skins on a wire. edge(u) → [x, y] round the outline from the left root over the top to the right root;
 * bow(x, y) → how far it bends to its back. The inner skin is smaller and sewn on. fold: [height it folds at, over how much, angle]
 */
function sewnEar(k, { edge, bow, outer, inner, share = 0.74, thick = 2, fold = null }) {
  const n = k.fine(34, 14), m = k.fine(9, 4), root = (u) => {
    const a = edge(0), b = edge(1);
    return [mix(a[0], b[0], u), mix(a[1], b[1], u)];
  },
    skin = (x, y) => rolled([x, y, bow(x, y)], fold),
    // lift: off the outer skin, at right angles to it, or the two would come through each other where the ear is hollow
    at = (grow, lift) => (u, v) => {
      const e = edge(u), r = root(u), x = mix(r[0], e[0], v) * grow, y = mix(r[1], e[1], v) * (lift ? grow + 0.06 : 1),
        p = skin(x, y);
      if (!lift) return p;
      const d = thick * 0.4;
      return add(p, unit(cross(sub(skin(x + d, y), skin(x - d, y)), sub(skin(x, y + d), skin(x, y - d)))), lift);
    };
  surface(k, n, m, at(1, 0), { stuff: 'pile', colour: outer }, { thick });
  surface(
    k, n, m, at(share, thick * 0.55 + 0.9),
    (u, v) => ({ stuff: 'felt', colour: blend(shaded(inner, -0.3), inner, smooth(0, 0.7, v)) })
  );
  const line = list(k.fine(40, 12), (i, t) => at(share * 0.95, thick * 0.55 + 1.1)(t, 0.97));
  stitches(k, line, { stuff: 'wool', colour: shaded(inner, 0.35) }, { long: 2.4, gap: 1.7, r: 0.32 });
  // the wire in its hem
  k.pipe(
    list(k.fine(30, 12), (i, t) => at(1, 0)(t, 0.985)), thick * 0.72, { stuff: 'pile', colour: shaded(outer, -0.08) },
    { sides: 7, ends: 'round' }
  );
}
function rolled([x, y, z], fold) {
  if (!fold || !fold[2] || y <= fold[0]) return [x, y, z];
  const [from, over, angle] = fold, R = over / angle, a = min(angle, (y - from) / R), rest = y - from - a * R;
  return [x, from + R * sin(a) + rest * cos(a) - z * sin(a), R * (1 - cos(a)) + rest * sin(a) + z * cos(a)];
}
/** Pale hair that grows out of the inside of an ear: x from −w to w at its root, h high */
function innerHair(k, w, h, colour, n, bow = () => 0) {
  for (let i = 0; i < (k.near ? n : 0); i++) {
    const x = (hash(i * 3) * 2 - 1) * w * 0.5, l = h * (0.22 + 0.26 * hash(i * 5)), fan = 1.3 + 0.5 * hash(i),
      at = (t, up) => [x * mix(1, fan, t), h * 0.03 + l * t, bow(x * mix(1, fan, t), l * t) + 2.4 + up];
    k.lock(
      [at(0, 0), at(0.5, h * 0.07 * hash(i * 7)), at(1, h * 0.03)], h * 0.026, fibre(strandOf(colour, i, 0.08), h * 0.005),
      { flat: 0.4, step: l * 0.3 }
    );
  }
}
const spring = (k, name, more, draw) => k.joint(name, { kind: 'spring', axis: [0, 1, 0], damp: 3.2, ...more }, draw);

export const ears = {
  // tuft: hair at the tip, as a lynx has it. notch: from a disagreement
  'cat-ears'(k, s) {
    const h = s.size, w = h * 0.96, { tuft, notch, fold } = s.takes, [outer, inner] = s.colours,
      line = curve(
        [[-0.5, 0, 0], [-0.42, 0.34, 0], [-0.2, 0.76, 0], [0.02, 1, 0], [0.18, 0.84, 0], [0.4, 0.42, 0], [0.5, 0, 0]], 60
      );
    upright(k, () => spring(k, 'ear', { stiff: 700, most: 12, gain: 0.6 }, () => {
      const over = [h * 0.5, h * 0.22, fold * 2.7], edge = (u) => {
        const [x, y] = line[round(u * 60)], bite = notch ? h * 0.2 * max(0, 1 - abs(u - 0.7) / 0.045) : 0;
        return [x * w - bite, y * h - bite * 0.35];
      };
      const bow = (x, y) => h * (0.27 * (2 * x / w) ** 2 * (1 - 0.35 * y / h) - 0.07 * sin((PI * y) / h));
      sewnEar(k, { edge, bow, outer, inner, share: 0.74, thick: max(1.3, h * 0.036), fold: over });
      innerHair(k, w * 0.62, h, shaded(inner, 0.7), 44, bow);
      for (let i = 0; i < round(tuft * k.fine(34, 9)); i++) {
        const a = (hash(i) - 0.5) * 0.9, l = h * (0.16 + 0.24 * hash(i * 3)) * (0.5 + tuft * 0.7),
          p = (y) => rolled([w * 0.02 + a * (y - h * 0.94) * 1.1, y, h * 0.02 * (hash(i * 7) - 0.5)], over);
        k.lock(
          [p(h * 0.92), p(h * 0.94 + l * 0.5), p(h * 0.94 + l)], h * 0.034,
          fibre(shaded(outer, 0.16 * (hash(i * 11) - 0.5)), h * 0.006)
        );
      }
      k.move(
        0, h * 0.02, 0,
        () => k.on(
          { out: [0, 1, 0], up: [0, 0, 1] },
          () => k.scaled(
            1, 0.5, 1,
            () => k.lathe(
              [[0, 0], [w * 0.5, 0], [w * 0.47, h * 0.03], [w * 0.36, h * 0.06], [0, h * 0.065]], { stuff: 'pile', colour: outer },
              { crease: 70 }
            )
          )
        )
      );
    }));
  },
  // Plush over a strip of foam. The wire ends where it folds, so bent stays bent
  'rabbit-ears'(k, s) {
    const h = s.size, { bent, wide, bow: tied } = s.takes, w = h * 0.3 * wide, [outer, inner, ribbon = '#c8141f'] = s.colours,
      line = curve(
        [
          [-0.24, 0, 0], [-0.4, 0.2, 0], [-0.5, 0.5, 0], [-0.36, 0.84, 0], [0, 1, 0], [0.36, 0.84, 0], [0.5, 0.5, 0], [0.4, 0.2, 0],
          [0.24, 0, 0]
        ],
        64
      );
    const bow = (x, y) => w * (0.42 * (2 * x / w) ** 2 * (1 - 0.35 * y / h) - 0.3 * sin(PI * min(1, y / (h * 0.9))));
    upright(k, () => spring(k, 'ear', { stiff: 90, damp: 3, gain: 1.4, most: 40 }, () => {
      sewnEar(k, {
        edge: (u) => { const [x, y] = line[round(u * 64)]; return [x * w, y * h]; },
        bow, outer, inner, share: 0.68, thick: max(1.6, h * 0.02), fold: [h * 0.46, h * 0.13, bent * 2.7]
      });
      innerHair(k, w * 0.5, h * 0.6, shaded(inner, 0.7), 26, bow);
      k.on(
        { out: [0, 1, 0], up: [0, 0, 1] },
        () => k.scaled(
          1, 0.6, 1,
          () => k.lathe(
            [[0, 0], [w * 0.5, 0], [w * 0.46, h * 0.02], [w * 0.3, h * 0.07], [0, h * 0.08]], { stuff: 'pile', colour: outer },
            { crease: 70 }
          )
        )
      );
      if (tied) k.move(0, h * 0.1, w * 0.25, () => bowOf(k, w * 1.6, ribbon));
    }));
  },
  // Cast in light foam from a stag that shed them, then rubbed with coffee. points: on one side, as the hunters count
  antlers(k, s) {
    const L = s.size, { spread, velvet } = s.takes, n = clamp(round(s.takes.points), 1, 12), [bone, pale = '#efe3c6'] = s.colours,
      out = L * spread, r = L * (velvet ? 0.05 : 0.04);
    faced(k, lies(k) ? { z: 'up', x: 'outside' } : { z: 'off', x: 'outside' }, () => {
      const ahead = sign(wayIn(k, lies(k) ? 'front' : 'up')[1]) || 1,
        beam = curve(
          [
            [0, 0, 0], [out * 0.2, -L * 0.1 * ahead, L * 0.17], [out * 0.43, -L * 0.16 * ahead, L * 0.4],
            [out * 0.5, -L * 0.1 * ahead, L * 0.66], [out * 0.42, L * 0.04 * ahead, L * 0.9]
          ],
          40
        );
      // rough and dark below, polished pale where he rubbed it on the trees
      const branch = (path, w, end, seed, burr) => loft(k, path, (a, t) => {
        const q = w * mix(1, end, t ** 0.8) * (t > 0.86 ? sqrt(max(0, 1 - ((t - 0.86) / 0.142) ** 2)) : 1) * (
          1 + (velvet ? 0.03 : 0.07) * wobble(a * 2 + seed, t * 6) + burr * 0.5 * Math.exp(-t * 16)
        );
        return [q * cos(a), q * 0.86 * sin(a)];
      }, (u, t) => (
        velvet ? { stuff: 'pile', colour: shaded(bone, 0.16 * wobble(u * 9 + seed, t * 5)) }
          : {
            stuff: 'horn', colour: blend(shaded(bone, -0.3 + 0.2 * wobble(u * 14 + seed, t * 3)), pale, smooth(0.45, 1, t)),
            gloss: -0.3
          }
      ), { n: k.fine(12, 7) });
      k.lathe(
        [[0, 0], [r * 1.7, 0], [r * 2.05, r * 0.4], [r * 1.8, r * 0.85], [r * 1.1, r * 1.1], [0, r * 1.1]],
        { stuff: velvet ? 'pile' : 'horn', colour: shaded(bone, -0.3) }, { crease: 70 }
      );
      if (!velvet && k.near) for (let i = 0; i < 15; i++) {
        const a = i * TAU / 15;
        k.ball(
          r * (0.34 + 0.16 * hash(i)), [r * 1.75 * cos(a), r * 1.75 * sin(a), r * 0.6],
          { stuff: 'horn', colour: shaded(bone, -0.35) }, { n: 7 }
        );
      }
      branch(beam, r, n > 1 ? 0.62 : 0.3, 1, 1);
      // the first ones point ahead, over the eyes; the last ones make the crown
      const crown = min(n - 1, n > 4 ? 2 : 1);
      for (let i = 0; i < n - 1; i++) {
        const top = i >= n - 1 - crown, j = i - (n - 1 - crown),
          t = top ? 0.84 - 0.06 * j : mix(0.1, 0.7, n - 1 - crown > 1 ? i / (n - 1 - crown) : 0), at = beam[round(t * 40)],
          l = L * (top ? 0.27 : 0.36 - 0.12 * t) * (0.85 + 0.3 * hash(i * 5)),
          go = top ? [out * (j % 2 ? -0.5 : 0.35), (j % 2 ? 0.5 : -0.75) * L * ahead, L]
            : [out * (0.25 - 0.4 * t), L * ahead * 1.05, L * 0.42], way = unit(go), bent = unit([way[0] * 0.3, way[1] * 0.35, 1]);
        branch(
          curve([at, add(at, way, l * 0.5), add(add(at, way, l * 0.78), bent, l * 0.42)], k.fine(12, 7)), r * (0.82 - 0.24 * t),
          0.4, i * 3 + 2, 0.4
        );
      }
    });
  },
  'mouse-ears'(k, s) {
    const h = s.size, { cup, wide, torn } = s.takes, [outer, inner] = s.colours, w = h * wide;
    upright(k, () => {
      spring(k, 'ear', { stiff: 620, most: 14, gain: 0.7 }, () => sewnEar(k, {
        edge: (u) => {
          const a = PI * (-0.32 + 1.64 * (1 - u)),
            nick = torn > 0 ? Math.exp(-(((u - 0.68) / (0.045 + 0.05 * torn)) ** 2)) * h * 0.26 * torn : 0;
          return [(w / 2 - nick) * cos(a), h * 0.5 + (h * 0.5 - nick * 0.6) * sin(a)];
        },
        bow: (x, y) => cup * h * (
          0.3 * (2 * x / w) ** 2 * (0.35 + 0.65 * min(1, max(0, y) / (h * 0.45))) + 0.2 * (max(0, y) / h) ** 2
        )
          - h * 0.09 * Math.exp(-((x / (h * 0.09)) ** 2)) * max(0, 1 - y / (h * 0.55)),
        outer, inner, thick: max(1.4, h * 0.035)
      }));
      k.move(
        0, h * 0.025, 0,
        () => k.scaled(
          1, 0.55, 1,
          () => k.on(
            { at: [0, 0, 0], out: [0, 1, 0], up: [0, 0, 1] },
            () => k.lathe(
              [[0, 0], [w * 0.34, 0], [w * 0.31, h * 0.06], [w * 0.2, h * 0.16], [0, h * 0.17]], { stuff: 'pile', colour: outer },
              { crease: 70 }
            )
          )
        )
      );
      innerHair(k, w * 0.34, h, shaded(inner, 0.6), 16);
    });
  },

  // Cut from soft leather-cloth. Veins are pressed in from behind, the lower edge is left raw
  'elephant-ears'(k, s) {
    const H = s.size, { kind, torn, folds } = s.takes, [skin, inside] = s.colours, wide = kind === 'african' ? 0.92 : 0.66;
    faced(k, lies(k) ? { y: 'up', x: 'outside' } : { y: 'up', x: 'outside' }, () => {
      const out =
        curve(kind === 'african' ? [
          [0, 0.14, 0], [0.12, 0.42, 0], [0.42, 0.5, 0], [0.78, 0.44, 0], [0.96, 0.2, 0],
          [0.84, -0.1, 0], [0.56, -0.38, 0], [0.34, -0.52, 0], [0.14, -0.3, 0], [0, -0.16, 0]
        ]
        : [
          [0, 0.14, 0], [0.1, 0.34, 0], [0.4, 0.42, 0], [0.76, 0.34, 0], [0.82, 0.12, 0], [0.62, -0.12, 0], [0.5, -0.4, 0],
          [0.32, -0.6, 0], [0.12, -0.3, 0], [0, -0.16, 0]
        ], 60),
        n = k.fine(60, 20), m = k.fine(16, 6), at = (u, v) => {
          const e = out[round(u * 60)], r = [0, mix(0.14, -0.16, u)],
            tear = torn > 0
              ? torn * 0.2 * Math.exp(-(((u - 0.62) / 0.022) ** 2)) + torn * 0.13 * Math.exp(-(((u - 0.45) / 0.016) ** 2)) : 0,
            t = v * (1 - tear * (v > 0.5 ? 1 : 0)),
            x = mix(r[0], e[0], t) * H * wide, y = mix(r[1], e[1], t) * H + H * 0.52, wave = folds * H * 0.05 * sin(u * 15 + v * 2)
              * t ** 2, vein = 0.006 * H * abs(
                sin(u * 23 + 1.6 * wobble(v * 3, u * 5))
              ) ** 6 * sin(PI * v);
          return [x, y, H * 0.16 * sin(PI * 0.8 * t) + wave - H * 0.12 * t * t + vein];
        };
      spring(k, 'ear', { stiff: 90, damp: 2.2, gain: 1.5, most: 26 }, () => {
        k.limp(() => {
          surface(
            k, n, m, at,
            (u, v) => (
              {
                stuff: 'skin', colour: blend(
                  inside, skin, smooth(0.35, 0.95, v + 0.12 * wobble(u * 20, v * 4))
                ), pattern: 'veins', pitch: H * 0.3
              }
            ),
            {
              thick: max(1.2, H * 0.014), back: {
                stuff: 'skin', colour: skin, pattern: 'veins', pitch: H * 0.22
              }, rim: { stuff: 'skin', colour: shaded(skin, 0.18) }
            }
          );
        }, { from: [0, H * 0.5, 0], long: H, most: H * 0.1 });
      });
      k.pipe(
        [[0, H * 0.34, 0], [H * 0.02, H * 0.52, H * 0.015], [0, H * 0.68, 0]], H * 0.055, { stuff: 'skin', colour: skin },
        { ends: 'round' }
      );
      for (const y of [0.4, 0.52, 0.64]) k.on({ at: [H * 0.03, H * y, H * 0.05], out: [0.3, 0, 1] }, () => {
        k.lathe([[0, 0], [H * 0.02, 0], [H * 0.016, H * 0.008], [0, H * 0.012]], 'brass', { crease: 60 });
      });
    });
  },

  // Wound out of modelling foam on a steel wire, then sealed. Every ring was pressed in with a thumb
  'ram-horns'(k, s) {
    const D = s.size, { turns, rings, flare } = s.takes, [c, tip = '#3a2c20'] = s.colours, R = D * 0.36, r0 = D * 0.15,
      n = k.fine(96, 36);
    faced(k, lies(k) ? { z: 'up', x: 'outside' } : { z: 'off', x: 'outside' }, () => {
      const back = wayIn(k, 'back'), path = list(n + 1, (i, t) => {
        const a = t * turns * TAU, q = R * (1 - 0.68 * t ** 0.9), b = R - q * cos(a) * 1, up = q * sin(a) + D * 0.05;
        return add(add([0, 0, 0], back, b), [D * flare * (0.12 * t + 0.34 * t * t), 0, up]);
      }).map((p, i) => (i < 6 ? [p[0], p[1], p[2] - D * 0.05 * (1 - i / 6)] : p));
      const rows = max(0, rings);
      loft(k, path, (a, t) => {
        const ridge = rows ? pow(abs(sin(PI * t * rows)), 0.55) : 1,
          q = r0 * pow(1 - t, 0.72) * (0.86 + 0.16 * ridge * (1 - 0.6 * t)) + D * 0.004,
          sq = 1 / max(abs(cos(a)), abs(sin(a))) ** 0.35;
        return [q * cos(a) * sq * 0.9, q * sin(a) * sq * (1 + 0.03 * wobble(t * 40, a))];
      }, (u, t) => (
        {
          stuff: 'horn', colour: blend(
            shaded(c, -0.24 * (1 - pow(abs(sin(PI * t * rows)), 0.4)) * (rows ? 1 : 0)), tip, smooth(0.6, 1, t)
          ), gloss: -0.1
        }
      ), { n: k.fine(18, 9) });
      k.lathe(
        [[0, 0], [r0 * 1.5, 0], [r0 * 1.42, r0 * 0.2], [r0 * 1.1, r0 * 0.5], [r0 * 0.9, r0 * 0.55]],
        { stuff: 'resin', colour: '#2d2019' }, { crease: 60 }
      );
      glue(k, ring(20, (a) => [r0 * 1.5 * cos(a), r0 * 1.5 * sin(a), 0.4]), D * 0.012);
    });
  },

  // A twisted cone out of a mould, with a gold cord laid into its groove by hand
  'unicorn-horn'(k, s) {
    const H = s.size, { twist, base, bend } = s.takes, [pearl, gold] = s.colours, r = H * 0.12;
    faced(k, { z: lies(k) ? 'up' : 'off', x: lies(k) ? 'front' : 'up' }, () => {
      const n = k.fine(96, 30),
        path = curve(
          [[0, 0, 0], [H * 0.01, 0, H * 0.33], [H * 0.05 * (1 - bend * 3), 0, H * 0.7], [H * (0.04 - 0.34 * bend), 0, H]], n
        ),
        lobes = 2,
        q = (t) => r * (0.06 + 0.94 * (1 - t) ** 0.94), at = (a, t) => a - twist * TAU * t;
      loft(k, path, (a, t) => {
        const g = q(t) * (0.8 + 0.26 * abs(cos((at(a, t) * lobes) / 2)) ** 0.75);
        return [g * cos(a), g * sin(a)];
      },
        (u, t) => ({ stuff: 'horn', colour: blend(pearl, '#ffffff', 0.3 * t), gloss: 0.8 }), { n: k.fine(26, 12) });
      const f = frames(path), cord = (phase) => list(k.fine(130, 36), (i, t) => {
        const j = min(n - 1, floor(t * 0.97 * n)), fr = f[j], g = q(t * 0.97) * 0.86,
          a = PI / lobes + phase + twist * TAU * t * 0.97;
        return add(add(fr.p, fr.x, g * cos(a)), fr.y, g * sin(a));
      });
      for (let i = 0; i < lobes; i++)
        k.pipe(
          cord(i * PI), H * 0.0085, { stuff: 'gilt', colour: gold },
          { sides: 6, smooth: false, size: (t) => 1 - 0.55 * t, ends: 'round' }
        );
      if (base === 'band' || base === 'jewels') {
        k.lathe(
          [
            [r * 0.9, 0], [r * 1.22, 0], [r * 1.24, r * 0.12], [r * 1.12, r * 0.2], [r * 1.12, r * 0.5], [r * 1.22, r * 0.58],
            [r * 1.18, r * 0.7], [r * 0.9, r * 0.72]
          ],
          { stuff: 'gilt', colour: gold }, { crease: 40 }
        );
        const stones = ['#d02a4e', '#2a9fc0', '#7a3fd0'];
        for (let i = 0; i < 9; i++) {
          const a = TAU * i / 9;
          k.on({ at: [r * 1.12 * cos(a), r * 1.12 * sin(a), r * 0.35], out: [cos(a), sin(a), 0], up: [0, 0, 1] }, () => {
            if (base === 'jewels') {
              k.lathe(
                [[r * 0.15, 0], [r * 0.15, r * 0.05], [r * 0.08, r * 0.12], [0, r * 0.12]], { stuff: 'candy', colour: stones[i % 3] },
                { n: 8, crease: 10, bevel: 0 }
              );
            } else k.ball(r * 0.07, [0, 0, 0], { stuff: 'gilt', colour: gold });
          }); }
      } else if (base === 'flowers') {
        for (let i = 0; i < k.fine(11, 6); i++) {
          const a = i * 2.4, R = r * (1.35 + 0.5 * hash(i)), big = r * (0.62 + 0.3 * hash(i * 3)),
            colour = [gold, pearl, '#e88ab0', '#8fc4e8'][i % 4];
          k.on(
            { at: [R * cos(a), R * sin(a), r * (0.16 + 0.24 * hash(i * 5))], out: [cos(a) * 0.7, sin(a) * 0.7, 0.8] },
            () => blossom(k, big, colour, i)
          );
        }
        for (let i = 0; i < 9; i++) {
          const a = i * 0.7 + 0.3;
          k.lock(
            [
              [r * cos(a), r * sin(a), 1], [r * 1.8 * cos(a), r * 1.8 * sin(a), r * 0.3],
              [r * 2.5 * cos(a + 0.15), r * 2.5 * sin(a + 0.15), r * 0.12]
            ],
            r * 0.6, { stuff: 'felt', colour: i % 2 ? '#5f8a3e' : '#7ba552' }, { flat: 0.2 }
          );
        }
      } else k.lathe(
        [[0, 0], [r * 1.35, 0], [r * 1.25, r * 0.2], [r * 1.0, r * 0.4]], { stuff: 'horn', colour: shaded(pearl, -0.1) },
        { crease: 70 }
      );
    });
  },

  // Piano wire wound round a screwdriver at the root, bent by hand above. It cannot stand still
  antennae(k, s) {
    const H = s.size, { knob, coils, bend } = s.takes, [wire, bright] = s.colours, r = max(0.55, H * 0.0085);
    faced(k, lies(k) ? { z: 'up', x: 'outside' } : { z: 'off', x: 'outside' }, () => {
      const front = wayIn(k, 'front'), R = H * 0.045, foot = H * 0.02, high = H * 0.016 * coils;
      k.lathe(
        [[0, 0], [R * 1.9, 0], [R * 1.8, foot * 0.5], [R * 1.2, foot], [0, foot]], { stuff: 'rubbery', colour: wire },
        { crease: 50 }
      );
      spring(k, 'feeler', { axis: [0, 0, 1], at: [0, 0, foot], stiff: 70, damp: 1.3, gain: 1.7, most: 42 }, () => {
        if (coils > 0) k.helix(R, r, foot * 0.8, foot + high, coils, { stuff: 'spring-steel' }, { axis: 'z' });
        const reach = add([H * 0.12, 0, 0], front, H * 0.16 * bend),
          path = curve(
            [
              [R * (coils > 0 ? 1 : 0), 0, foot + high * 0.98], add([0, 0, H * 0.34], reach, 0.1),
              add([H * 0.04, 0, H * 0.72], reach, 0.7), add([H * 0.08, 0, H * (0.97 - 0.12 * bend)], reach, 1.5 + bend)
            ],
            k.fine(26, 10)
          ),
          tip = path.at(-1);
        k.pipe(path, r, { stuff: 'enamel', colour: wire }, { sides: 7, size: (t) => 1 - 0.3 * t, ends: 'round' });
        const way = unit(add(tip, path.at(-4), -1));
        k.on({ at: tip, out: way, up: front }, () => tipOf(k, knob, H * 0.075, bright, wire));
      });
    });
  },
};
function tipOf(k, knob, r, bright, dark) {
  if (knob === 'none') return;
  if (knob === 'club')
    return void k.lathe(
      [[0, -r * 1.6], [r * 0.3, -r * 1.5], [r * 0.62, -r * 0.4], [r * 0.7, r * 0.5], [r * 0.45, r * 1.3], [0, r * 1.5]],
      { stuff: 'rubbery', colour: bright }, { crease: 85 }
    );
  if (knob === 'feather')
    return void k.within(
      [0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, -r * 2], () => k.feather(r * 6, r * 2.6, { stuff: 'feather', colour: bright }, { curl: r }),
      'z'
    );
  if (knob === 'star' || knob === 'heart') {
    const star = Array.from({ length: 10 }, (_, i) => {
      const a = PI / 2 + (PI * i) / 5, q = i % 2 ? r * 0.62 : r * 1.45;
      return [q * cos(a), q * sin(a) + r * 0.8];
    }),
      heart = Array.from({ length: 34 }, (_, i) => {
        const a = (TAU * i) / 34;
        return [r * 1.25 * sin(a) ** 3, r * (0.98 * cos(a) - 0.38 * cos(2 * a) - 0.15 * cos(3 * a) - 0.05 * cos(4 * a)) + r * 1.0];
      });
    return void k.on({ at: [0, 0, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
      k.prism(
        [knob === 'star' ? star : heart], -r * 0.34, r * 0.34, { stuff: 'rubbery', colour: bright },
        { bevel: r * 0.24, corner: r * 0.16 }
      );
    });
  }
  k.ball(r, [0, 0, r * 0.7], { stuff: 'lacquer', colour: bright });
  k.lathe(
    [[0, -r * 0.5], [r * 0.3, -r * 0.5], [r * 0.42, -r * 0.1], [0, -r * 0.1]], { stuff: 'plastic', colour: dark }, { crease: 60 }
  );
}
/** A flower of cloth petals with a bead in the middle. r: mm */
export function blossom(k, r, colour, seed = 0, petals = 5 + (seed % 2)) {
  for (let i = 0; i < petals; i++) k.turned('z', (360 * i) / petals + seed * 31, () => k.move(0, 0, i % 2 ? 0.25 : 0, () => {
    surface(k, 6, 4, (u, v) => {
      const x = (u - 0.5) * 2, w = r * 0.42 * sin(PI * (0.14 + 0.8 * v)) ** 0.7;
      return [r * (0.12 + 0.88 * v - 0.1 * x * x * v), x * w, r * (0.12 + 0.3 * v ** 1.6 - 0.12 * (1 - x * x) * v)];
    }, (u, v) => ({ stuff: 'silk', colour: blend(shaded(colour, -0.25), colour, smooth(0, 0.55, v)) }), { thick: 0.3 });
  }));
  k.ball(r * 0.17, [0, 0, r * 0.16], { stuff: 'pile', colour: '#f2c12a' });
}
