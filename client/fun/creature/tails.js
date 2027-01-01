// Tails, manes, hair. Locks and tufts: a few hundred tapered ribbons look like more hair than a million lines, and burn better.
import { add, blend, cross, hash, unit } from '../maker.js';
import { faced, fibre, frames, loft, shaded, strandOf, surface, wobble } from './form.js';
import { curve } from './heads.js';

const { PI, abs, cos, floor, max, min, round, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/** z away from what it is on, x up (or to the back of the robot, on a lid) */
const tailFrame = (k, draw) => faced(k, lies(k) ? { z: 'up', x: 'back' } : { z: 'off', x: 'up' }, draw);

/** A flame of felt: a bundle of curled locks round a point. way: where it points */
export function flameTuft(k, at, way, long, colours, { n = 11, seed = 1, fan = 0.5 } = {}) {
  const [red, orange, yellow] = colours, side = Math.hypot(way[0], way[1]) > 0.2 ? [-way[1], way[0], 0] : [1, 0, 0],
    l = Math.hypot(...side), a = side.map((x) => x / l),
    b = [way[1] * a[2] - way[2] * a[1], way[2] * a[0] - way[0] * a[2], way[0] * a[1] - way[1] * a[0]];
  for (let i = 0; i < n; i++) {
    const t = i / n, r = hash(seed * 13 + i), turn = i * 2.399, out = fan * (0.35 + 0.65 * r), L = long * (1 - 0.55 * t * r),
      off = (d, s) => add(a.map((x) => x * d * cos(turn)), b, s * sin(turn)), curl = (hash(i + seed) - 0.5) * L * 0.5;
    k.lock(
      curve(
        [
          at, add(add(at, way, L * 0.34), off(L * out * 0.62, L * out * 0.62)),
          add(add(add(at, way, L * 0.7), off(L * out * 0.55, L * out * 0.55)), a, curl * 0.4),
          add(add(add(at, way, L), off(L * out * 0.3, L * out * 0.3)), a, curl)
        ],
        14
      ),
      L * 0.2, { stuff: 'felt', colour: i % 5 === 4 ? yellow : i % 2 ? orange : red }, { flat: 0.42 }
    );
  }
}

// Locks along x that stand up, lean and curl. rows: from the lowest, longest one to the brightest
function flames(k, s) {
  const { wild } = s.takes, H = s.takes.high * s.scale, L = s.long, colours = s.colours, back = k.wayBack ?? 1;
  k.sweep(
    [[0, 0, H * 0.03], [L, 0, H * 0.03]],
    [[-H * 0.12, -H * 0.03], [H * 0.12, -H * 0.03], [H * 0.12, H * 0.04], [-H * 0.12, H * 0.04]],
    { stuff: 'felt', colour: colours[0] }
  );
  for (let slab = 0; slab < Math.ceil(L / 120); slab++) k.limp(() => {
    [[1, 0.19, 0, 0], [0.8, 0.2, 1, 0.33], [0.55, 0.2, 2, 0.66]].forEach(([tall, every, c, phase], r) => {
      // round a whole robot the locks stand further apart: nobody counts them, and each is drawn in every frame
      const gap = max(H * every, L / k.fine(130, 60)), n = max(2, round(L / gap));
      for (let i = 0; i < n; i++) {
        const x = (i + phase * 0.8) * (L / n);
        if (Math.floor(x / 120) !== slab) continue;
        const w = hash(i * 7.3 + r * 31), v = hash(i * 3.1 + r * 57), edge = min(1, 0.45 + 2.6 * min(x, L - x) / L),
          h = H * tall * edge * (0.72 + 0.5 * w), side = (i % 2 ? 1 : -1) * H * (0.05 + 0.09 * v) * (r === 2 ? 0.7 : 1),
          lean = back * h * (0.4 + 0.3 * v) * (0.4 + 1.2 * wild) + h * wild * 0.35 * (hash(i * 9.1 + r) - 0.5);
        k.lock(
          curve(
            [
              [x, side * 0.3, 0], [x + lean * 0.12, side, h * 0.36], [x + lean * 0.7, side * 1.25, h * 0.66],
              [x + lean * 0.95, side * 0.9, h * 0.9], [x + lean * (0.62 + 0.3 * w), side * 0.5, h * 1.08]
            ],
            k.fine(9, 6)
          ),
          H * (0.2 + 0.07 * v) * (0.75 + 0.25 * tall), { stuff: 'felt', colour: blend(colours[c], colours[max(0, c - 1)], v * 0.35) },
          { flat: 0.42, up: [0, 1, 0], step: H * 0.3 }
        );
      } });
  }, { from: [min(L, slab * 120 + 60), 0, 0], long: H * 1.6, most: H * 0.42 });
}

function hairs(k, s, { high, side: over = 'both', wave = 0, full = 1, stiff = false, thick = 1, ends = null, bands = [s.colours[0]] }) {
  const H = high * s.scale, L = s.long, wants = round((L / H) * k.fine(stiff ? 46 : 64, 20) * full), n = min(wants, k.fine(700, 260)),
    fat = thick * min(1.8, (wants / n) ** 0.6),        // fewer locks along a very long line, and thicker ones
    // several colours lie one after the other, and mix a little where they meet
    dyed = (u, i) => bands[max(0, min(bands.length - 1, Math.floor(u * bands.length + (hash(i * 3.1) - 0.5) * 0.3)))],
    all = over === 'both' ? 0 : over === 'left' ? 1 : -1;
  // under the locks lies a curtain of the same hair, or one would look through them
  if (!stiff) k.limp(() => { for (const side of all ? [all] : [-1, 1]) {
    const nx = max(4, round((L / H) * k.fine(16, 6)));
    surface(k, nx, k.fine(7, 4), (u, v) => {
      const a = v * PI * 0.62, ripple = 1 + 0.05 * sin(u * L / H * 23) + 0.05 * sin(u * L / H * 9.7 + 2),
        low = H * (0.03 + 0.05 * hash(round(u * nx) * 3.7));
      return [
        u * L, side * H * (0.02 + 0.98 * sin(min(a, PI / 2)) * 0.78 + 0.2 * v ** 2) * ripple,
        max(low, H * (0.52 * cos(a * 1.05) + 0.1 * sin(PI * v)) * ripple)
      ];
    }, bands.length > 1 ? (u) => fibre(shaded(dyed(u, 1), -0.22), H * 0.0085) : fibre(shaded(bands[0], -0.22), H * 0.0085), { uv: (u, v) => [v * H * 1.4, u * L], thick: 0.4, flip: side < 0 });
  }
  // and behind the roots, where all of it falls to one side
  if (all)
    surface(
      k, k.fine(16, 6), 3, (u, v) => [u * L, -all * H * 0.07 * (1 - v), H * (0.53 + 0.05 * wobble(u * L / H * 9)) * v],
      bands.length > 1 ? (u) => fibre(shaded(dyed(u, 1), -0.15), H * 0.0085) : fibre(shaded(bands[0], -0.15), H * 0.0085), { uv: (u, v) => [v * H, u * L], thick: 0.4 }
    );
  }, { from: [L / 2, 0, 0], long: max(H * 1.6, L * 0.6), most: H * 0.2 });
  k.limp(() => {
    for (let i = 0; i < n; i++) {
      const x = ((i + hash(i)) / n) * L, v = hash(i * 1.7), w = hash(i * 5.9), stray = all && i % 5 === 0,
        side = stray ? -all : all || (v < 0.5 ? -1 : 1), lean = (w - 0.5) * H * 0.4,
        // a few never fall with the rest, and are shorter
        y = side * H * (stiff ? 0.05 * w : stray ? 0.1 + 0.18 * w : 0.1 + 0.55 * w), roll = (p, j) => add(
          p, [H * 0.07 * wave * sin(j * 1.15 + i) * min(1, j / 6), 0, H * 0.04 * wave * cos(j * 1.15 + i) * min(1, j / 6)]
        );
      k.lock(
        stiff ? curve([[x, y * 0.6, 0], [x + lean * 0.12, y, H * 0.5], [x + lean * 0.3, y * 1.4, H * (0.88 + 0.16 * w)]], 6)
          : curve(
            [
              [x, -side * H * 0.05, 0], [x + lean * 0.06, -side * H * 0.02, H * 0.38], [
                x + lean * 0.3, y * 0.4, H * (0.56 + 0.14 * v)
              ], [x + lean * 0.8, y * 1.2, H * (0.42 + 0.14 * v)],
              [x + lean, y * 1.75, H * (stray ? 0.12 + 0.24 * v : 0.03 + 0.07 * w)]
            ],
            k.fine(10, 7)
          ).map(roll),
        H * (stiff ? 0.085 : 0.07) * fat, fibre(strandOf(dyed(x / L, i), i, 0.15), H * 0.006), { flat: 0.5, step: H * (stiff ? 0.24 : 0.3) }
      );
      // a mohawk is dipped into its second colour when it is dry
      if (ends)
        k.lock(
          [[x + lean * 0.2, y * 1.0, H * 0.62], [x + lean * 0.3, y * 1.4, H * (0.9 + 0.16 * w)]], H * 0.074 * fat,
          fibre(strandOf(ends, i, 0.1), H * 0.006), { flat: 0.6, step: H * 0.12 }
        );
    }
  }, { from: [L / 2, 0, 0], long: L, most: stiff ? H * 0.06 : H * 0.3 });
}

export const tails = {
  'flame-mane': flames,
  mane: (k, s) => hairs(k, s, { high: s.takes.high, side: s.takes.falls, wave: s.takes.wave, bands: s.colours }),
  mohawk(k, s) {
    if (!s.takes.spiked)
      return void hairs(k, s, { high: s.takes.high, full: s.takes.full, stiff: true, thick: 0.8, ends: s.colours[1] });
    // with sugar water: single points, each a bundle
    const H = s.takes.high * s.scale, n = max(2, round(s.long / (H * 0.42))), [c, tip = c] = s.colours;
    for (let i = 0; i < n; i++) for (let j = 0; j < k.fine(9, 5); j++) {
      const x = (i + 0.5) * s.long / n, a = j * 2.4, q = H * 0.17 * (j ? 1 : 0),
        top = [x + (k.wayBack ?? 1) * H * 0.1, 0, H * (1 + 0.08 * hash(i))], from = [x + q * cos(a), q * 0.5 * sin(a), 0],
        mid = add(from.map((v) => v * 0.45), top, 0.55);
      k.lock(
        [from, mid], (t) => H * 0.17 * (1 - 0.45 * t), fibre(blend(c, '#000000', 0.2 * hash(i * 9 + j)), H * 0.007),
        { flat: 0.7, step: H * 0.2 }
      );
      k.lock(
        [mid, top], (t) => H * 0.094 * (1 - 0.96 * t), fibre(blend(tip, '#000000', 0.15 * hash(i * 5 + j)), H * 0.007),
        { flat: 0.7, step: H * 0.2 }
      );
    }
  },
  'feather-crest'(k, s) {
    const { full, lean } = s.takes, H = s.takes.high * s.scale, n = max(2, min(200, round((s.long / (H * 0.13)) * full)));
    k.limp(() => {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), x = s.long * t, h = H * (0.6 + 0.4 * sin(PI * (0.15 + t * 0.7))) * (0.9 + 0.2 * hash(i));
        k.on(
          {
            at: [x, 0, 0], out: [0, (i % 2 ? 1 : -1) * 1, 0.05], up: [0, 0, 1], turn: 90 + (k.wayBack ?? 1) * -(18 + 26 * t) * 2
              * lean
          },
          () => k.feather(h, H * 0.24, { stuff: 'feather', colour: s.colours[i % 3 === 2 ? 1 : 0] }, { curl: h * 0.16, tip: 0.4 })
        );
      }
    }, { from: [s.long / 2, 0, 0], long: s.long, most: H * 0.3 });
    k.pipe([[0, 0, 1], [s.long, 0, 1]], 2.2, { stuff: 'silk', colour: s.colours[0] }, { sides: 8, ends: 'round' });
  },
  'tail-tuft'(k, s) {
    const L = s.size, { fan, curl } = s.takes, n = max(1, min(24, round(s.takes.feathers))),
      [bright, second = blend(s.colours[0], '#ffffff', 0.25)] = s.colours;
    faced(k, lies(k) ? { y: 'up', x: 'outside' } : { y: 'up', x: 'x' }, () => {
      k.limp(() => {
        for (const [row, z, l] of [[n, 0, 1], [max(1, n - 2), 2.4, 0.74], [max(1, n - 4), 4.6, 0.5]])
          for (let i = 0; i < row; i++) {
            const a = PI / 2 + (row > 1 ? i / (row - 1) - 0.5 : 0) * 1.9 * fan;
            k.within(
              [cos(a), sin(a), 0, -sin(a), cos(a), 0, 0, 0, 1, 0, 0, z + (i % 2) * 0.6],
              () => k.feather(
                L * l * (1 - 0.12 * abs(i / max(1, row - 1) - 0.5)), L * 0.24 * (0.7 + 0.3 * l),
                { stuff: 'feather', colour: blend(bright, second, 1 - l) }, { curl: L * 0.4 * curl * l, tip: 0.5 }
              ),
              'z'
            );
          }
      }, { long: L, most: L * 0.16 });
      k.ball(L * 0.07, [0, 0, L * 0.05], { stuff: 'pile', colour: s.colours[0] });
    });
  },
  // Fake fur sewn into a tube over a wire. bushy: how thick, tip: how much of it is in the second colour, rings: a racoon's
  'fox-tail'(k, s) {
    const L = s.size, { bushy, curl } = s.takes, rings = max(0, min(12, round(s.takes.rings))), [fur, pale] = s.colours, m = 34,
      path = curve(
        [
          [0, 0, 0], [L * 0.04, 0, L * 0.22], [L * 0.2, L * 0.04, L * 0.5], [L * (0.4 + 0.12 * curl), 0, L * 0.72], [
            L * (0.42 + 0.4 * curl), -L * 0.03, L * (1.06 - 0.24 * curl)
          ]
        ],
        m
      ),
      f = frames(path, [0, 1, 0]), thick = (t) => L * 0.175 * bushy * sin(PI * min(1, 0.1 + t * 0.82)) ** 0.8,
      dyed = (t, i) => (
        rings ? floor(t * (rings * 2 + 1) + 0.16 * (hash(i * 9) - 0.5)) % 2 === 1 : t > 1 - s.takes.tip + 0.07 * (hash(i * 9) - 0.5)
      );
    tailFrame(k, () => k.limp(() => {
      loft(
        k, path, (a, t) => [max(L * 0.008, thick(t) * 0.62) * cos(a), max(L * 0.008, thick(t) * 0.62) * sin(a)],
        (u, t) => ({ stuff: 'pile', colour: blend(dyed(t, 5) ? pale : fur, '#000000', 0.3) }), { n: k.fine(14, 8) }
      );
      const n = round(k.fine(500, 150) * (0.55 + 0.45 * bushy));
      for (let i = 0; i < n; i++) {
        const t = ((i + hash(i)) / n) * 0.97, q = f[min(m, floor(t * m))], a = i * 2.39996,
          out = add(q.x.map((v) => v * cos(a)), q.y, sin(a)), r = thick(t),
          l = L * (0.14 + 0.08 * hash(i * 3)) * (0.7 + 0.3 * bushy),
          side = add(q.x.map((v) => v * -sin(a)), q.y, cos(a)), w = (hash(i * 7) - 0.5) * l * 0.35;
        k.lock(
          [
            add(q.p, out, r * 0.5), add(add(add(q.p, out, r * 0.9), q.t, l * 0.5), side, w * 0.4),
            add(add(add(q.p, out, r * (0.94 + 0.1 * hash(i))), q.t, l * 1.15), side, w)
          ],
          (v) => L * 0.036 * (1 - v ** 1.5 * 0.98), fibre(
            strandOf(dyed(t, i) ? pale : fur, i, 0.12), L * 0.0026
          ), { flat: 0.34, step: L * 0.09, up: out }
        );
      }
    }, { long: L, most: L * 0.3 }));
  },
  'lizard-tail'(k, s) {
    const L = s.size, { end } = s.takes, n = max(2, min(24, round(s.takes.joints))), [red, gold] = s.colours, r0 = L * 0.075,
      piece = L * 0.82 / n, onTop = lies(k);
    faced(k, onTop ? { z: 'back', x: 'up' } : { z: 'off', x: 'up' }, () => {
      const link = (i, z) => {
        if (i >= n && end === 'blade')
          return void k.on(
            { at: [0, 0, z], out: [0, 1, 0], up: [0, 0, 1] },
            () => k.prism(
              [
                [
                  [-r0 * 0.28, -L * 0.02], [r0 * 0.28, -L * 0.02], [r0 * 0.9, L * 0.05], [r0 * 0.4, L * 0.1], [0, L * 0.2],
                  [-r0 * 0.4, L * 0.1], [-r0 * 0.9, L * 0.05]
                ]
              ],
              -r0 * 0.12, r0 * 0.12, { stuff: 'gilt', colour: gold }, { bevel: r0 * 0.1 }
            )
          );
        if (i >= n && end === 'club') {
          k.ball(r0 * 0.95, [0, 0, z + r0 * 0.7], { stuff: 'lacquer', colour: red });
          for (let j = 0; j < 14; j++) {
            const q = 1 - (j + 0.5) / 7, a = j * 2.4, o = [Math.sqrt(1 - q * q) * cos(a), Math.sqrt(1 - q * q) * sin(a), q];
            k.on(
              { at: add([0, 0, z + r0 * 0.7], o, r0 * 0.85), out: o },
              () => k.cone(r0 * 0.26, 0.2, 0, r0 * 0.62, { stuff: 'gilt', colour: gold })
            );
          }
          return;
        }
        if (i >= n && end === 'rattle') {
          for (let j = 0; j < 6; j++) {
            const r = r0 * (0.42 - 0.04 * j);
            k.lathe(
              [
                [0, z + j * r0 * 0.36], [r, z + (j + 0.12) * r0 * 0.36], [r * 1.12, z + (j + 0.55) * r0 * 0.36],
                [r * 0.7, z + (j + 0.98) * r0 * 0.36], [0, z + (j + 1) * r0 * 0.36]
              ],
              { stuff: 'horn', colour: gold }, { crease: 60 }
            );
          }
          return;
        }
        if (i >= n) {
          k.limp(
            () => flameTuft(
              k, [0, 0, z], [0.35, 0, 0.94], L * 0.26, ['#c3160e', '#ff7a12', '#ffd23a'], { n: k.fine(15, 8), fan: 0.42 }
            ),
            { from: [0, 0, z], long: L * 0.26, most: L * 0.08 }
          );
          return;
        }
        const t = i / n, r = r0 * (1 - 0.72 * t), body = () => {
          k.scaled(
            1, 0.86, 1,
            () => k.lathe(
              [
                [0, z - piece * 0.12], [r * 0.7, z - piece * 0.12], [r * 1.05, z + piece * 0.12], [r * 1.0, z + piece * 0.6],
                [r * 0.62, z + piece * 1.02], [0, z + piece * 1.02]
              ],
              { stuff: 'lacquer', colour: red }, { crease: 40, bevel: 0.4 }
            )
          );
          k.scaled(1, 0.86, 1, () => k.tube(r * 1.1, r * 0.98, z + piece * 0.06, z + piece * 0.2, { stuff: 'gilt', colour: gold }));
          k.on(
            { at: [r * 0.9, 0, z + piece * 0.42], out: [0, 1, 0], up: [1, 0, 0] },
            () => k.prism(
              [[[-piece * 0.42, 0], [piece * 0.02, r * 1.05], [piece * 0.38, 0]].map(([a, b]) => [-a, b])], -0.9, 0.9,
              { stuff: 'gilt', colour: gold }, { bevel: 0.5 }
            )
          );
          if (k.near)
            for (const y of [-1, 1])
              k.on(
                { at: [r * 0.1, y * r * 0.84, z + piece * 0.42], out: [0, y, 0] },
                () => k.scaled(1, 1, 0.5, () => k.ball(r * 0.17, [0, 0, 0], { stuff: 'gilt', colour: gold }))
              );
        };
        k.joint(
          `t${i}`, { kind: 'spring', at: [0, 0, z], axis: [0, 0, 1], stiff: 210 - 90 * t, damp: 3.4, gain: 0.55, most: 15 },
          body
        );
      };
      // how steeply it rises at t, radians
      const rise = (t) => (onTop ? 1.3 - 2.5 * t + 2.2 * t * t : 0.05 - 1.5 * t + 2 * t * t);
      let [up, off] = [0, 0];
      for (let i = 0; i <= n; i++) {
        const a = rise(min(1, i / n)), place = [cos(a), 0, -sin(a), 0, 1, 0, sin(a), 0, cos(a), up, 0, off];
        chain(k, i, n, () => k.within(place, () => link(i, 0), 'z'));
        up += piece * sin(a); off += piece * cos(a);
      }
    });
  },
  'devil-tail'(k, s) {
    const L = s.size, { end, curl, thick } = s.takes, r = L * 0.025 * thick, c = ['rubbery', s.colours[0]],
      tip = s.colours[1] ? ['rubbery', s.colours[1]] : c,
      shape_ = {
        arrow: [
          [0, L * 0.17], [L * 0.085, L * 0.02], [L * 0.03, L * 0.035], [L * 0.018, -L * 0.02], [-L * 0.018, -L * 0.02],
          [-L * 0.03, L * 0.035], [-L * 0.085, L * 0.02]
        ],
        heart: Array.from({ length: 30 }, (_, i) => {
          const a = (2 * PI * i) / 30;
          return [L * 0.1 * sin(a) ** 3, L * (0.065 + 0.08 * cos(a) - 0.03 * cos(2 * a) - 0.012 * cos(3 * a))];
        }),
        fork: [
          [-L * 0.018, -L * 0.02], [L * 0.018, -L * 0.02], [L * 0.018, L * 0.03], [L * 0.05, L * 0.04], [L * 0.055, L * 0.1],
          [L * 0.075, L * 0.1], [L * 0.06, L * 0.15], [L * 0.03, L * 0.1], [L * 0.035, L * 0.06], [L * 0.012, L * 0.055],
          [L * 0.012, L * 0.11], [0, L * 0.17], [-L * 0.012, L * 0.11], [-L * 0.012, L * 0.055], [-L * 0.035, L * 0.06],
          [-L * 0.03, L * 0.1], [-L * 0.06, L * 0.15], [-L * 0.075, L * 0.1], [-L * 0.055, L * 0.1], [-L * 0.05, L * 0.04],
          [-L * 0.018, L * 0.03]
        ],
        plug: [
          [-L * 0.02, -L * 0.03], [L * 0.02, -L * 0.03], [L * 0.05, L * 0.01], [L * 0.05, L * 0.07], [L * 0.036, L * 0.07],
          [L * 0.036, L * 0.13], [L * 0.02, L * 0.13], [L * 0.02, L * 0.07], [-L * 0.02, L * 0.07], [-L * 0.02, L * 0.13],
          [-L * 0.036, L * 0.13], [-L * 0.036, L * 0.07], [-L * 0.05, L * 0.07], [-L * 0.05, L * 0.01]
        ]
      }[end];
    tailFrame(k, () => k.joint('tail', { kind: 'spring', axis: [0, 0, 1], stiff: 120, damp: 1.8, gain: 1.1, most: 34 }, () => {
      const path = curve(
        [
          [0, 0, 0], [-L * 0.12 * curl, 0, L * 0.2], [L * (0.02 + 0.16 * curl), 0, L * 0.42],
          [L * (0.12 + 0.48 * curl), 0, L * (0.62 - 0.24 * curl)], [L * (0.2 + 0.64 * curl), 0, L * (0.86 - 0.28 * curl)]
        ], 26
      );
      k.pipe(path, r, c, { size: (t) => 1.3 - 0.6 * t, ends: 'round' });
      k.on(
        { at: path.at(-1), out: [0, 1, 0], up: [0.6, 0, 0.8] },
        () => k.prism([shape_], -r * 0.7, r * 0.7, tip, { bevel: min(r * 0.4, L * 0.012) }
        )
      );
    }));
  },
  pompom(k, s) {
    const r = s.size / 2, { kind } = s.takes, second = max(0, min(1, s.takes.second)), loose = max(0, min(1, s.takes.loose)),
      [a, b = a] = s.colours, mid = [0, 0, r * 0.84];
    if (kind === 'wool') return void ballOfWool(k, r, a, mid, { second: b, share: second, loose });
    // strands: cut threads that hang out of a knot; tinsel is the same out of film
    const n = k.fine(kind === 'tinsel' ? 340 : 440, 110), wide = r * (kind === 'tinsel' ? 0.075 : 0.042);
    k.ball(r * 0.45, mid, { stuff: 'wool', colour: blend(a, '#000000', 0.35) });
    k.limp(() => {
      for (let i = 0; i < n; i++) {
        const o = around(i, n), l = r * (0.95 + 0.1 * hash(i) + 0.45 * loose * hash(i * 3)),
          sag = r * (0.12 + 0.55 * loose) * (0.5 + 0.5 * hash(i * 7)), side = [hash(i * 2) - 0.5, hash(i * 5) - 0.5, 0],
          end = add(add(add(mid, o, l), side, r * 0.3 * loose), [0, 0, -sag]);
        if (end[2] < 0.5) end[2] = 0.5 + hash(i);
        const colour = hash(i * 13) < second ? b : a;
        k.lock(
          [add(mid, o, r * 0.38), add(add(mid, o, l * 0.72), side, r * 0.12), end], (t) => wide * (1 - 0.35 * t),
          kind === 'tinsel' ? { stuff: 'foil', colour } : { stuff: 'wool', colour: strandOf(colour, i, 0.1) },
          { flat: kind === 'tinsel' ? 0.12 : 0.8, step: r * 0.42 }
        );
      }
    }, { from: mid, long: r * 1.5, most: r * 0.12 });
  },
};
// The links of a chain: each a joint inside the one before it, so a swing runs down the tail
function chain(k, i, n, draw) {
  if (i === n) return void k.moves(`t${n - 1}`, draw);
  const was = k.moving;
  k.moving = i ? `t${i - 1}` : null;
  draw();
  k.moving = was;
}

/** The i-th of n places spread evenly over a ball */
const around = (i, n) => {
  const z = 1 - (2 * i + 1) / n, q = Math.sqrt(1 - z * z), g = i * 2.39996;
  return [q * cos(g), q * sin(g), z];
};
/**
 * A pompom: yarn wound round two rings of card, cut open and trimmed with nail scissors. One sees the cut ends, close together.
 * share: how many of them are of the second colour. loose: not trimmed very well
 */
export function ballOfWool(k, r, colour, at = [0, 0, 0], { second = colour, share = 0, loose = 0.1 } = {}) {
  const n = min(k.fine(620, 190), max(120, round(r * 26))), wide = (r * 3.5) / Math.sqrt(n), sides = k.fine(6, 4);
  k.ball(r * 0.86, at, { stuff: 'wool', colour: blend(colour, '#000000', 0.3) }, { n: k.fine(20, 10) });
  k.limp(() => {
    for (let i = 0; i < n; i++) {
      const o = around(i, n), out = r * (0.95 + 0.05 * hash(i * 3) + 0.4 * loose * hash(i * 11) ** 4),
        lean = [hash(i) - 0.5, hash(i * 5) - 0.5, hash(i * 9) - 0.5], tip = add(add(at, o, out), lean, r * 0.09),
        foot = add(at, o, r * 0.78),
        x = perp(o), y = cross(o, x), own = strandOf(hash(i * 13) < share ? second : colour, i, 0.1);
      // normals look outwards from the ball rather than sideways from the thread: so light falls on it as on something round
      const ringOf = (p, w, dark) => {
        k.now = k.pen({ stuff: 'wool', colour: dark ? shaded(own, -0.3) : own });
        const first = k.pile.n;
        for (let j = 0; j < sides; j++) {
          const g = (2 * PI * j) / sides, d = add(x.map((v) => v * cos(g)), y, sin(g));
          k.corner(...add(p, d, w), ...unit(add(o, d, 0.55)), 0, 0, ...o);
        }
        return first;
      };
      k.start({ stuff: 'wool', colour: own }, sides * 3 + 1, sides * 4 + sides);
      const a = ringOf(foot, wide * 0.4, true), b = ringOf(tip, wide * 0.56, false),
        top = k.corner(...add(tip, o, wide * 0.16), ...o, 0, 0, ...x);
      for (let j = 0; j < sides; j++) {
        const l = (j + 1) % sides;
        k.tri(a + j, a + l, b + l);
        k.tri(a + j, b + l, b + j);
        k.tri(b + j, b + l, top);
      }
    }
  }, { from: at, long: r * 1.4, most: r * 0.05 });
}
const perp = (o) => unit(cross(abs(o[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], o));
