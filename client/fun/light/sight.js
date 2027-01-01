// More to look with: shutters, round screens, road studs, stalks, a monocle, goggles, lashes and a light that runs from side to
// side.
import { blend, circle, clamp, hash } from '../maker.js';
import { pupilOf } from './eyes.js';
import { ahead, allen, beam, bowl, eyeball, glass, glow, hoop, lens, lid, onLid, rounded, screw } from './bits.js';

const { PI, abs, cos, exp, floor, hypot, max, min, round, sin } = Math;
const linear = (hex) => [1, 3, 5].map((k) => (parseInt(hex.slice(k, k + 2), 16) / 255) ** 2.2);

export const sight = {
  // Seven thin blades, each on its own pin, over a lamp. They close as in a camera
  'shutter-eye'(k, s) {
    const R = s.size / 2, [metal, light] = s.colours, { ring, open, core } = s.takes, n = min(12, max(4, round(s.takes.blades))),
      d = R * 0.46,
      shell = { stuff: 'anodised', colour: metal }, mid = R * 0.66, half = R * 0.18;
    k.lathe(
      [
        [0, 0], [R * 0.96, 0], [R, R * 0.05], [R, d * 0.8], [R * 0.95, d * 0.92], [R * 0.9, d * 0.92], [R * 0.88, d * 0.5],
        [0, d * 0.5]
      ],
      shell, { bevel: R * 0.015, crease: 30 }
    );
    if (ring === 'ribbed')
      k.around(
        k.fine(48, 24),
        () => k.on(
          { at: [R, 0, d * 0.42], out: [1, 0, 0] },
          () => k.block([-d * 0.25, -R * 0.028, -0.1], [d * 0.25, R * 0.028, R * 0.035], shell, { bevel: 0.15 })
        )
      );
    // what looks out of it
    const well = d * 0.5;
    if (core === 'lens') {
      for (const [r, z] of [[0.6, 0.02], [0.5, 0.05], [0.4, 0.08]])
        k.tube(R * r, R * (r - 0.09), well, well + R * z, ['anodised', '#0d0e11']);
      k.rod(R * 0.34, well, well + 0.1, glow(light, 0.12), { bevel: 0 });
      k.rod(R * 0.12, well, well + R * 0.05, glow(light, 0.9), { bevel: 0 });
      k.lathe(bowl(R * 0.4, R * 0.13, well + R * 0.04, 8), lens('#e8e4ff'), { crease: 80, bevel: 0 });
    } else {
      k.sheet(
        circle(R * 0.6, 44),
        { ...glow(light, core === 'iris' ? 0.24 : 0.09), pattern: core === 'iris' ? 'iris' : 'none', pitch: R * 0.6 },
        { thick: 0.05, fine: R / 8, bend: () => well + 0.1 }
      );
      if (core === 'iris') k.rod(R * 0.17, well, well + R * 0.05, 'black', { bevel: 0 });
      else for (const r of [0.14, 0.3, 0.46]) hoop(k, R * r, R * 0.022, well + R * 0.03, glow(light, 0.45), 6);
    }
    beam(k, { at: [0, 0, well + R * 0.1], colour: light, power: 0.6, halo: 0.05, size: R * 0.4, spread: 130 });
    const steel = { stuff: 'steel', colour: [0.24, 0.245, 0.26] }, z0 = d * 0.66;
    k.around(n, (i) => k.joint('blade', {
      kind: 'servo', at: [mid, 0, 0], axis: [0, 0, 1], range: [0, 43], rest: 1 - clamp(open), quick: 6.5, startle: 0.16,
      blink: 5.2,
      words: { open: 0, closed: 1, sleepy: 0.7, angry: 0.52, dizzy: 0.35, calm: 1 - clamp(open), left: 0.4, right: 0.4, x: 1 }
    }, () => {
      const line = (r, back) => {
        const m = k.fine(16, 8);
        return Array.from({ length: m + 1 }, (_, j) => {
          const a = -0.16 + (2.3 * (back ? m - j : j)) / m;
          return [r * cos(a), r * sin(a)];
        });
      };
      const z = z0 + (i / n) * d * 0.1;
      k.prism([[...line(mid + half), ...line(mid - half, true)]], z, z + 0.22, steel, { bevel: 0 });
      k.move(mid, 0, z, () => k.rod(half * 0.3, 0, d * 0.08, 'brass'));
    }));
    // the ring in front hides the pins
    const front = grownRing(ring, R);
    k.prism([front, circle(R * 0.58, k.round(R * 0.6)).reverse()], d * 0.84, d, shell, { bevel: R * 0.02, crease: 30 });
    hoop(k, R * 0.585, R * 0.018, d * 0.99, ['anodised', light], 6);
    if (ring === 'bolts') k.around(n, () => k.move(R * 0.8, 0, d, () => allen(k, R * 0.055, 'steel', R * 0.05)));
    if (ring === 'marks' || ring === 'ribbed')
      k.around(
        36,
        (i) => k.move(
          R * 0.76, 0, d,
          () => k.block(
            [-R * (i % 3 ? 0.03 : 0.06), -R * 0.006, 0], [R * 0.05, R * 0.006, 0.1], ['ink', i % 9 ? '#d9dce0' : light],
            { bevel: 0 }
          )
        )
      );
  },

  // A round field of lamps with an eye drawn on it, so it can do what no eye of glass can
  'screen-eye'(k, s) {
    const R = s.size / 2, { pupil, mood, rim } = s.takes, d = max(3.4, R * 0.42),
      metal = { chrome: 'chrome', brass: 'brass', black: ['anodised', '#16171b'] }[rim] ?? { stuff: 'paint', colour: rim }, n = 32;
    k.lathe(
      [
        [0, 0], [R * 0.95, 0], [R, R * 0.06], [R, d], [R * 0.94, d + R * 0.05], [R * 0.86, d + R * 0.02], [R * 0.84, d * 0.72],
        [0, d * 0.72]
      ],
      metal, { bevel: R * 0.02, crease: 30 }
    );
    if (k.near) for (let i = 0; i < 4; i++) k.tube(R * 1.012, R * 0.99, d * (0.16 + i * 0.16), d * (0.23 + i * 0.16), 'black');
    const faces = moods(s.colours, pupil);
    k.move(
      0, 0, d * 0.74,
      () => k.screen({ w: R * 1.68, h: R * 1.68, cols: n, rows: n, disc: true, faces, bright: 0.34 }, faces[mood] ? mood : 'calm')
    );
    k.lathe(bowl(R * 0.86, R * 0.2, d * 0.98, 9), glass('#e6eef6', 0.06), { crease: 80, bevel: 0 });
    beam(k, { at: [0, 0, d], colour: s.colours[0], power: 0.25, halo: 0.03, size: R * 0.9, spread: 150 });
  },

  // Out of the road: a cast frame, a rubber block, beads of glass with a mirror at their back
  'cat-eyes'(k, s) {
    const W = s.size, { beads, housing } = s.takes, n = min(4, max(1, round(beads))), [light, colour] = s.colours, L = W * 0.62,
      H = W * 0.32,
      cast = housing === 'iron' ? ['cast-iron'] : housing === 'brass' ? ['brass']
        : [{ stuff: 'plastic', colour: colour ?? '#e9e6dc' }], r = min((W * 0.66) / n / 2, H * 0.38);
    ahead(k, 'front', () => {
      const sunk = onLid(k) ? 0 : -H * 0.62;
      k.on({ at: [0, sunk, onLid(k) ? 0 : L * 0.3], out: [0, 1, 0], up: [0, 0, 1] }, () => {
        k.prism(
          [rounded(W, L, W * 0.09), rounded(W * 0.76, L * 0.7, W * 0.05)], 0, H * 0.42, cast[0], { bevel: W * 0.02, crease: 30 }
        );
        for (const x of [-1, 1])
          for (const y of [-1, 1]) k.move(x * W * 0.44, y * L * 0.4, H * 0.42, () => screw(k, W * 0.028, 'steel', x * 40 + y * 20));
        k.prism([rounded(W * 0.78, L * 0.72, W * 0.05)], 0, H, ['rubber', '#16171a'], { bevel: W * 0.03, taper: 0.88, crease: 30 });
        if (k.near)
          for (let i = -2; i <= 2; i++)
            k.block(
              [i * W * 0.12 - W * 0.015, -L * 0.14, H], [i * W * 0.12 + W * 0.015, L * 0.14, H + W * 0.012], ['rubber', '#16171a'],
              { bevel: 0.1 }
            );
      });
      for (const side of [1, -1])
        for (let i = 0; i < n; i++)
          k.on({ at: [(i - (n - 1) / 2) * W * 0.66 / n, sunk + H * 0.56, (onLid(k) ? 0 : L * 0.3) + side * L * 0.31],
            out: [0, 0.12, side], up: [0, 1, 0] }, () => {
        k.lathe(
          [[r * 0.98, -r * 0.5], [r * 1.22, -r * 0.5], [r * 1.22, r * 0.16], [r * 1.08, r * 0.24], [r * 0.98, r * 0.16]], 'chrome',
          { bevel: 0.1 }
        );
        k.lathe(
          [[r * 0.98, r * 0.02], [r * 0.6, -r * 0.24], [0, -r * 0.34]], { ...glow(light, 0.2), pattern: 'iris', pitch: r },
          { bevel: 0, crease: 80, inside: true }
        );
        k.lathe(bowl(r * 0.99, r * 0.72, r * 0.05, 9), lens(light, 0.3), { crease: 80, bevel: 0 });
        k.lamp({ at: [0, 0, r], colour: light, power: 0.12, size: r * 1.6, spread: 90 });
      });
    });
  },

  // A snail's eye: it bobs when the robot stops
  'stalk-eyes'(k, s) {
    const L = s.size, { neck, pupil, sleepy } = s.takes, [white, colour, iris = '#2a6b3a'] = s.colours, R = L * 0.2, up = onLid(k),
      body = { stuff: 'rubbery', colour }, tall = L - R * 1.7,
      out = up ? [0, 0, 1] : [0, 0.6, 0.8], look = up ? [0, 1, 0] : [0, -0.6, 0.8];
    k.facing(up ? { z: 'off', y: 'front' } : { z: 'off', y: 'up' }, () => k.on({ out, up: [0, 1, 0] }, () => {
      const steel = neck === 'spring';
      k.on({ out: up ? [0, 0, 1] : [0, -0.6, 0.8], up: [0, 1, 0] }, () => {
        k.lathe(
          [[0, 0], [R * 0.8, 0], [R * 0.76, R * 0.16], [R * 0.5, R * 0.3], [0, R * 0.32]], steel ? 'black' : body, { crease: 50 }
        );
        for (const x of [-1, 1]) k.move(x * R * 0.6, 0, R * 0.1, () => screw(k, R * 0.1));
      });
      k.joint('neck', { kind: 'spring', stiff: neck === 'goose' ? 900 : 170, damp: neck === 'spring' ? 2.2 : 4.5, gain: 1, most: 34 }, () => {
        const r = R * 0.3, n = 34, bow = (t) => [0.0, L * 0.05 * sin(t * PI * 1.6) * (up ? 1 : -1.4), tall * t];
        if (neck === 'spring')
          k.helix(r, r * 0.17, 0.4, tall - R * 0.4, max(6, round(tall / (r * 0.8))), 'spring-steel', { sides: 7 });
        else if (neck === 'bellows') k.lathe(
          Array.from({ length: 27 }, (_, i) => [r * (i % 2 ? 1.15 : 0.72) * (1.15 - 0.3 * (i / 26)), (tall * i) / 26]), body,
          { bevel: 0, crease: 45 }
        );
        else if (neck === 'goose') {
          k.helix(r * 0.62, r * 0.27, 0, tall, round(tall / (r * 0.52)), 'stainless', { sides: 6 });
          k.rod(r * 0.6, 0, tall, 'black');
        }
        else {
          // a tentacle with spots, thick at its root
          const path = Array.from({ length: n + 1 }, (_, i) => bow(i / n));
          k.pipe(path, r, body, { sides: k.fine(18, 9), size: (t) => 1.35 - 0.6 * t + 0.05 * sin(t * 46), smooth: false });
          for (let i = 0; i < 9; i++) {
            const t = 0.12 + 0.08 * i, [x, y, z] = bow(t), a = i * 2.3, q = r * (1.34 - 0.6 * t);
            k.on(
              { at: [x + q * cos(a), y + q * sin(a), z], out: [cos(a), sin(a), 0.1] },
              () => k.lathe(
                [[0, r * 0.05], [r * 0.24, 0.01], [r * 0.26, -0.1]].reverse(),
                { stuff: 'rubbery', colour: blend(colour, '#ffffff', 0.45) }, { bevel: 0, crease: 70 }
              )
            );
          }
        }
        k.on({ at: [0, neck === 'tentacle' ? bow(1)[1] : 0, tall + R * 0.55], out: look, up: up ? [0, 0, 1] : [0, 0.8, 0.6] }, () => {
          eyeball(k, { R, white, iris, pupil: pupilOf(pupil, R * 0.55), veins: k.near ? 7 : 0 });
          // a cup of the neck's skin holds it from behind
          k.lathe(Array.from({ length: 11 }, (_, i) => {
            const a = PI - (i / 10) * 1.12;
            return [R * 1.07 * sin(a), R * 1.07 * cos(a)];
          }), steel ? 'black' : body, { crease: 70, bevel: 0 });
          if (sleepy > 0)
            for (const side of [1, -1]) lid(k, R * 1.02, { side, rest: clamp(sleepy), stuff: steel ? ['paint', colour] : body });
        });
      });
    }));
  },

  // It has read all the books about fighting
  'monocle-eye'(k, s) {
    const R = s.size * 0.4, { pupil, sleepy, chain } = s.takes, [white, gold, iris = '#3a6f9c', skin_ = '#6a4a3a'] = s.colours,
      metal = { stuff: 'gilt', colour: gold }, side = Math.sign(k.way.outside?.[0] || 1);
    k.lathe(
      [[0, 0], [R * 1.12, 0], [R * 1.1, R * 0.12], [R * 0.94, R * 0.3], [R * 0.8, R * 0.26]], { stuff: 'hide', colour: skin_ },
      { crease: 60 }
    );
    k.move(0, 0, R * 0.12, () => {
      eyeball(k, { R: R * 0.94, white, iris, pupil: pupilOf(pupil, R * 0.94 * 0.55), veins: k.near ? 8 : 0, round: 92 });
      for (const w of [1, -1])
        lid(k, R * 0.96, { side: w, rest: clamp(sleepy), stuff: { stuff: 'hide', colour: skin_ }, span: 64 });
    });
    const z = R * 1.16, r = R * 1.05;
    k.lathe(
      [
        [r * 0.95, z - R * 0.07], [r * 1.05, z - R * 0.07], [r * 1.09, z], [r * 1.05, z + R * 0.07], [r * 0.95, z + R * 0.07],
        [r * 0.93, z]
      ],
      metal, { closed: true, crease: 50 }
    );
    if (k.near)
      k.around(
        72,
        () => k.on(
          { at: [r * 1.08, 0, z], out: [1, 0, 0] },
          () => k.block([-R * 0.045, -R * 0.012, -0.05], [R * 0.045, R * 0.012, R * 0.016], metal, { bevel: 0 })
        )
      );
    k.lathe([...bowl(r * 0.95, R * 0.12, z, 8)], glass('#eef6fa', 0.05), { crease: 80, bevel: 0 });
    for (const a of [200, 340, 90]) {
      const c = cos((a * PI) / 180), q = sin((a * PI) / 180);
      k.pipe(
        [[r * 0.98 * c, r * 0.98 * q, R * 0.05], [r * 1.02 * c, r * 1.02 * q, z * 0.6], [r * c, r * q, z - R * 0.05]], R * 0.03,
        metal, { sides: 6 }
      );
    }
    // a fine chain from its ear down to a pin
    const n = round(chain), from = [side * r * 0.78, -r * 0.78, z];
    k.on({ at: from, out: [side, -1, 0] }, () => hoop(k, R * 0.075, R * 0.022, 0, metal, 6));
    if (n > 0)
      k.joint('chain', { kind: 'hang', at: from, axis: [0, 0, 1], damp: 1.1, long: n * R * 0.12, range: [-75, 75] }, () => {
      const step = R * 0.115;
      for (let i = 0; i < n; i++)
        k.on(
          {
            at: [
              from[0] + side * R * 0.05 * sin(i * 0.4), from[1] - R * 0.08 - i * step, z - min(z * 0.82, i * step * 0.55)
            ], out: i % 2 ? [1, 0, 0] : [0, 0, 1], up: [0, 1, 0]
          },
          () => k.scaled(0.62, 1, 1, () => hoop(k, step * 0.6, step * 0.13, 0, metal, 5))
        );
      k.move(
        from[0] + side * R * 0.05 * sin(n * 0.4), from[1] - R * 0.08 - n * step, z - min(z * 0.82, n * step * 0.55),
        () => k.ball(R * 0.085, [0, 0, 0], metal)
      );
    });
  },

  // Two cups with a strap. For welding, for driving, for looking as if one did either
  goggles(k, s) {
    const W = s.size, { rims, strap, loupe } = s.takes, [leather, metal, tint] = s.colours, R = W * 0.19, gap = W * 0.215,
      d = W * 0.13, hide = { stuff: 'hide', colour: leather }, brass = { stuff: 'gilt', colour: metal },
      side6 = rims === 'square', line = (q) => (
        side6 ? rounded(R * 2 * q, R * 1.7 * q, R * 0.42 * q) : rims === 'octagon' ? circle(R * 1.05 * q, 8, 0, 0, PI / 8)
          : circle(R * q, k.round(R))
      );
    for (const x of [-1, 1]) {
      // the strap, sewn at both edges, pulled tight to the sides
      const a = gap + R * 0.7, b = W * 0.5, h = R * 0.42,
        path = [[x * a, 0, d * 0.45], [x * (a + (b - a) * 0.55), 0, d * 0.2], [x * b, 0, 0.6]],
        flat = [[-h, -0.6], [h, -0.6], [h, 0.6], [-h, 0.6]];
      k.sweep(
        path, flat, strap === 'elastic' ? { stuff: 'cloth', colour: '#2b2c30', pattern: 'knit', pitch: 1.2 } : hide,
        { up: [0, 0, 1], step: 3, ends: 'flat' }
      );
      if (strap === 'leather' && k.near) for (const y of [-1, 1]) for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6, px = x * (a + R * 0.3 + (b - a - R * 0.35) * t), pz = d * 0.42 * (1 - t) ** 1.2 + 1;
        k.pipe([[px - 1, y * h * 0.8, pz], [px + 1, y * h * 0.8, pz]], 0.32, ['silk', '#e0cfa4'], { sides: 5, ends: 'round' });
      }
      k.move(x * (W * 0.5 - 3), 0, 0.4, () => {
        k.block([-3, -h * 1.12, 0], [3, h * 1.12, 1.5], brass, { bevel: 0.4, corner: 1.4 });
        for (const y of [-0.6, 0.6]) k.move(0, y * h, 1.5, () => screw(k, max(1, h * 0.14), 'brass'));
      });
      k.move(x * gap, 0, 0, () => {
        k.prism([line(1.12), line(0.8)], 0, d * 0.4, hide, { bevel: d * 0.12, crease: 40 });
        if (k.near) for (let i = 0; i < 22; i++) {
          const a = (2 * PI * i) / 22, q = side6 ? min(1.06 / max(abs(cos(a)), 1e-3), 0.9 / max(abs(sin(a)), 1e-3), 1.24) : 1.1;
          k.on(
            { at: [R * q * cos(a), R * q * sin(a), d * 0.26], out: [cos(a), sin(a), 0] },
            () => k.pipe([[0, -0.9, 0], [0, 0.9, 0]], 0.3, ['silk', '#e0cfa4'], { sides: 4, ends: 'round' })
          );
        }
        k.prism([line(0.98), line(0.78)], d * 0.36, d * 0.8, brass, { bevel: 0.4, crease: 40 });
        if (!side6)
          for (let i = 0; i < 3; i++)
            k.tube(R * 1.015, R * 0.95, d * (0.45 + i * 0.1), d * (0.5 + i * 0.1), brass, { bevel: 0, n: k.fine(40, 20) });
        k.prism([line(1.05), line(0.8)], d * 0.78, d, brass, { bevel: d * 0.06, crease: 40 });
        if (rims === 'riveted' || side6)
          k.around(
            8, () => k.move(R * 0.925 * (side6 ? 0.94 : 1), 0, d, () => k.ball(R * 0.05, [0, 0, 0], 'steel', { n: 8 })),
            { from: 22.5 }
          );
        k.prism(line(0.79), d * 0.42, d * 0.46, ['paint', '#14100d'], { bevel: 0 });
        k.prism(line(0.81), d * 0.8, d * 0.86, { stuff: 'gloss', colour: blend(tint, '#07080a', 0.72) }, { bevel: 0, crease: 40 });
        if (rims === 'round' || rims === 'riveted')
          k.lathe([[R * 0.8, d * 0.84], ...bowl(R * 0.79, d * 0.26, d * 0.86, 9)], glass(tint, 0.42), { crease: 80, bevel: 0 });
        else k.prism(line(0.81), d * 0.88, d * 1.0, glass(tint, 0.42), { bevel: 0.6, crease: 40 });
      });
    }
    // the bridge over the nose
    k.pipe(
      [[-gap + R * 0.92, R * 0.1, d * 0.62], [0, R * 0.26, d * 0.9], [gap - R * 0.92, R * 0.1, d * 0.62]], W * 0.018, brass,
      { sides: 10 }
    );
    k.move(0, R * 0.21, d * 0.9, () => k.rod(W * 0.024, -W * 0.02, W * 0.016, brass));
    if (loupe) {
      // two little lenses on an arm, one swung in, one swung out
      const at = [gap + R * 0.98, R * 0.62, d * 0.8];
      k.move(...at, () => k.lathe([[0, 0], [W * 0.022, 0], [W * 0.022, d * 0.34], [0, d * 0.38]], brass));
      for (const [turn, r, z] of [[208, 0.44, 0.24], [78, 0.34, 0.33]])
        k.move(at[0], at[1], at[2] + d * z, () => k.turned('z', turn, () => {
        const l = R * 0.72;
        k.block([0, -R * 0.05, 0], [l - R * r * 0.9, R * 0.05, d * 0.05], brass, { bevel: 0.2 });
        k.move(l, 0, d * 0.03, () => {
          hoop(k, R * r, R * 0.05, 0, brass, 8);
          k.lathe(
            [[0, -d * 0.03], ...bowl(R * r * 0.97, d * 0.09, 0, 6)].slice(1), lens(blend(tint, '#ffffff', 0.6), 0.2),
            { crease: 80, bevel: 0 }
          );
        });
      }));
    }
  },

  // Rubber, curled round a warm rod, on a strip that is glued on
  eyelashes(k, s) {
    const W = s.size, n = min(24, max(3, round(s.takes.count_of))), { curl, long, lower } = s.takes,
      [black, shadow = black] = s.colours, rubber = { stuff: 'rubbery', colour: black }, rise = W * 0.2;
    const row = (way, share) => {
      const base = (t) => { const x = (t - 0.5) * W; return [x, way * rise * (1 - 4 * (t - 0.5) ** 2), 0.7]; };
      k.pipe(Array.from({ length: 19 }, (_, i) => base(i / 18)), W * 0.018, rubber, { smooth: false, sides: 7, ends: 'round' });
      const m = max(2, round(n * share));
      for (let i = 0; i < m; i++) {
        const t = (i + 0.5) / m, [x, y, z] = base(t), a = (t - 0.5) * 1.5,
          l = W * 0.36 * long * share * (0.72 + 0.28 * sin(PI * t)) * (0.92 + 0.16 * hash(i)), out = [sin(a), way * cos(a)],
          c = clamp(curl, 0, 1.6);
        const path = Array.from({ length: 8 }, (_, j) => {
          const q = j / 7, w = q * c * 1.25;
          return [
            x + out[0] * l * (c > 0.05 ? sin(w) / (c * 1.25) : q), y + out[1] * l * (c > 0.05 ? sin(w) / (c * 1.25) : q),
            z + l * (0.16 * q + (c > 0.05 ? (1 - cos(w)) / (c * 1.25) : 0))
          ];
        });
        k.pipe(path, W * 0.0175, rubber, { smooth: false, sides: k.fine(7, 4), size: (q) => 1.15 - 0.98 * q });
      }
    };
    row(1, 1);
    if (lower) k.move(0, -W * 0.04, 0, () => row(-1, 0.55));
    if (s.colours[1]) {
      // eye shadow: a curved patch of colour above the lashes
      const line = [...Array.from({ length: 21 }, (_, i) => {
        const t = i / 20;
        return [(t - 0.5) * W * 0.98, rise * (1 - 4 * (t - 0.5) ** 2)];
      }), ...Array.from({ length: 21 }, (_, i) => {
        const t = 1 - i / 20;
        return [(t - 0.5) * W * 0.98, rise * (1 - 4 * (t - 0.5) ** 2) - W * 0.17 * sin(PI * t) ** 0.7];
      })];
      k.prism([line.reverse()], 0, 0.35, { stuff: 'silk', colour: shadow, pattern: 'glitter', pitch: 0.3 }, { bevel: 0 });
    }
  },

  // Behind dark glass something goes from side to side, and slows before it turns back
  'scanner-eye'(k, s) {
    const W = s.size, { shape, high } = s.takes, n = min(40, max(5, round(s.takes.lamps))), [red, shell] = s.colours,
      H = W * clamp(high, 0.08, 0.5), d = max(5, H * 0.55),
      bend = { vee: (x) => (abs(x) / W) * H * 1.5 - H * 0.35, visor: (x) => H * (0.1 - 1.4 * (x / W) ** 2) }[shape] ?? (() => 0),
      m = 28, half = (x) => (H / 2) * (1 - (shape === 'bar' ? 0 : 0.42) * abs((2 * x) / W) ** 1.6),
      // the outline, `inn` mm further in
      line = (inn) => [-1, 1].flatMap((up) => Array.from({ length: m + 1 }, (_, i) => {
        const x = up * (0.5 - i / m) * (W - 2 * inn);
        return [x, bend(x) + up * (half(x) - inn)];
      })),
      pen = { stuff: 'gloss', colour: shell };
    const draw = () => {
      k.prism(shape === 'bar' ? rounded(W, H, H * 0.24) : line(0), 0, d * 0.86, pen, { bevel: 0.6, crease: 40 });
      k.prism(
        shape === 'bar' ? [rounded(W, H, H * 0.24), rounded(W - H * 0.34, H * 0.66, H * 0.12)] : [line(0), line(H * 0.17)], d * 0.8,
        d * 1.1, pen, { bevel: min(1, H * 0.06), crease: 40 }
      );
      const room = W - H * 0.62, r = min((room / n) * 0.4, H * 0.24);
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0.5, x = (t - 0.5) * room, q = min(7, floor(t * 7.999));
        k.move(x, bend(x), d * 0.86, () => {
          k.lathe([[r * 1.12, r * 0.5], [r * 0.5, 0.05]], 'chrome', { bevel: 0, n: 14, inside: true });
          k.lathe(
            [[0, 0], [r * 0.6, 0], [r * 0.6, r * 0.25], [0, r * 0.7]], glow(red, 0.85, `run${q}!scan`),
            { bevel: 0, crease: 80, n: 12 }
          );
        });
      }
      for (let q = 0; q < 8; q++) {
        const x = ((q + 0.5) / 8 - 0.5) * room;
        k.lamp({ at: [x, bend(x), d * 1.2], colour: red, power: 0.5, size: H * 0.95, name: `run${q}!scan`, spread: 150 });
      }
      const pane = shape === 'bar' ? rounded(W - H * 0.36, H * 0.64, H * 0.12) : line(H * 0.18);
      k.prism(pane, d * 0.98, d * 1.03, glass(blend(red, '#000000', 0.62), 0.28), { bevel: 0, crease: 40 });
      if (shape !== 'visor')
        for (const x of [-1, 1])
          k.move(x * (W / 2 - H * 0.085), bend((x * W) / 2), d * 1.1, () => screw(k, H * 0.045, 'black-oxide'));
    };
    if (!onLid(k)) draw();
    else ahead(k, 'front', () => {
      k.move(0, H * (shape === 'vee' ? 0.95 : 0.62), 0, draw);
      for (const x of [-1, 1]) k.block([x * W * 0.3 - 4, 0, -7], [x * W * 0.3 + 4, 1.5, d * 0.5], 'black-oxide', { bevel: 0.3 });
    });
  },
};

const grownRing = (ring, R) => (ring === 'teeth'
  ? Array.from({ length: 96 }, (_, i) => {
    const a = (2 * PI * (i + 0.5)) / 96, q = i % 4 < 2 ? 0.98 : 0.9;
    return [R * q * cos(a), R * q * sin(a)];
  }) : circle(R * 0.93, 48));

// ---- the moods of a round screen: (cols, rows, time) → (x, y) → [r, g, b]

function moods([irisHex, whiteHex, lidHex = '#0a0a0c'], pupil) {
  const iris = linear(irisHex), white = linear(whiteHex), lidded = linear(lidHex), red = [1, 0.02, 0.06],
    deep = iris.map((x) => x * 0.18), black = [0, 0, 0];
  const mask = {
    round: (x, y) => hypot(x, y) - 0.2, slit: (x, y) => hypot(x / 0.4, y) - 0.36
      + 0.0, star: (x, y) => starry(x, y, 0.32, 0.14), heart: (x, y) => (inHeart(x, y, 0.29) ? -1 : 1), target: (x, y) => abs(hypot(x, y) - 0.17)
      - 0.06, square: (x, y) => max(abs(x), abs(y)) - 0.17,
  }[pupil] ?? ((x, y) => hypot(x, y) - 0.2);
  // u to the right, v up, both −1 … 1. low, high: where the lids stand. tilt: they lean
  const eye = ({ look = () => [0, 0], high = 1.2, low = -1.2, tilt = 0, big = 1, blink = true }) => (c, r, t) => {
    const [dx, dy] = look(t), shut = blink && (t + 0.7 * sin(floor(t / 3.4) * 7)) % 3.4 < 0.15 ? 0.94 : 0,
      up = high + (-0.05 - high) * shut, down = low + (0.05 - low) * shut;
    return (px, py) => {
      const u = (px / c) * 2 - 1, v = 1 - (py / r) * 2, x = (u - dx) / big, y = (v - dy) / big, d = hypot(x, y);
      if (v > up + tilt * u || v < down)
        return abs(v - up - tilt * u) < 0.09 || abs(v - down) < 0.09 ? white.map((q) => q * 0.35) : lidded.map((q) => q * 0.25);
      if (hypot(x + 0.2, y - 0.22) < 0.1) return white;
      if (mask(x, y) < 0) return black;
      if (d < 0.6) {
        const rim = d > 0.5, ray = 0.72 + 0.28 * sin(Math.atan2(y, x) * 14);
        return rim ? deep : iris.map((q) => q * ray * (0.55 + 0.75 * d));
      }
      return white.map((q) => q * 0.62 * (1 - 0.55 * max(0, hypot(u, v) - 0.5)));
    };
  };
  const wander = (t) => {
    const n = floor(t / 1.7), k = min(1, ((t / 1.7) % 1) * 9), at = (i) => [0.34 * sin(i * 12.3), 0.18 * sin(i * 7.7 + 1)],
      a = at(n - 1), b = at(n);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const flat = (draw) => (c, r, t) => (px, py) => draw((px / c) * 2 - 1, 1 - (py / r) * 2, t) ?? black;
  const all = {
    calm: eye({ look: wander }), left: eye({ look: () => [-0.38, 0] }), right: eye({ look: () => [0.38, 0] }), sleepy: eye(
      { look: (t) => [0.1 * sin(t * 0.6), -0.18], high: 0.0, low: -0.75 }
    ), angry: eye(
      { look: (t) => [0.05 * sin(t * 11), -0.05], high: 0.22, tilt: 0.55, big: 0.92 }
    ),
    surprised: eye({ big: 1.16, blink: false }), happy: flat((u, v) => {
      const d = hypot(u, v + 0.34);
      return abs(d - 0.62) < 0.13 && v > -0.24 ? iris : null;
    }), closed: flat((u, v) => { const d = hypot(u, v - 0.42); return abs(d - 0.66) < 0.09 && v < 0.12 ? white : null; }),
    heart: flat(
      (u, v, t) => (inHeart(u, v, 0.62 * (1 + 0.1 * exp(-6 * ((t * 1.2) % 1)))) ? red : null)
    ), x: flat((u, v) => (abs(abs(u) - abs(v)) < 0.17 && max(abs(u), abs(v)) < 0.56 ? iris : null)),
    dizzy: flat((u, v, t) => {
      const d = hypot(u, v), a = Math.atan2(v, u) / (2 * PI), w = (((d * 3.1 - a - t * 1.4) % 1) + 1) % 1;
      return d < 0.92 && w < 0.42 ? iris : null;
    }), star: flat((u, v, t) => (starry(...turned(u, v, t * 0.8), 0.78, 0.34) < 0 ? iris : null)), off: null,
  };
  delete all.off;
  return { ...all, look: all.calm, open: all.calm, on: all.calm, eyes: all.calm };
}
const turned = (x, y, a) => [x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)];
const inHeart = (x, y, r) => { const u = x / r, v = y / r + 0.12; return (u * u + v * v - 0.62) ** 3 - 1.7 * u * u * v ** 3 < 0; };
function starry(x, y, R, r) {
  const a = ((Math.atan2(x, y) / (2 * PI)) * 5 + 10) % 1, t = abs(a - 0.5) * 2, d = hypot(x, y), at = (t * PI) / 5;
  // the straight edge from a point (t = 1) to a notch (t = 0)
  const p = [r * cos(0), 0], q = [R * cos(PI / 5), R * sin(PI / 5)], n = [q[1] - p[1], -(q[0] - p[0])], l = hypot(...n);
  return ((d * cos(at) - p[0]) * n[0] + (d * sin(at) - p[1]) * n[1]) / l;
}
