// Hats. They stand on z = 0 with their opening down; size is across the brim or the band.
import { add, blend, clamp, mix } from '../maker.js';
import { faced, surface } from './form.js';
import { ballOfWool } from './tails.js';

const { PI, abs, cos, max, min, round, sin } = Math, TAU = 2 * PI;
/** Upright, facing where the robot goes. On a wall a hat hangs on it like on a hook, turned to stand up */
const worn = (k, draw, lean = 0) => {
  const lid = abs(k.way.up?.[2] ?? 0) > 0.7;
  faced(k, lid ? { z: 'up', x: 'front' } : { z: 'up', x: 'off' }, () => k.turned('x', lean, draw));
};

export const hats = {
  'top-hat'(k, s) {
    const R = s.size / 2, r = R * 0.62, H = s.size * s.takes.high * 0.86, [black, band] = s.colours,
      silk = { stuff: 'felt', colour: black }, lean = s.takes.bent * 40;
    worn(k, () => k.move(0, 0, r * sin(abs(lean) * PI / 180), () => { // so high that the lower side of the brim is still on the lid
      const wave = (a) => 0.15 * R * abs(sin(a)) ** 2.2; // the brim curls up at the sides
      const n = k.fine(56, 24), pen = k.pen(silk);
      for (const side of [1, -1]) {
        const rings = 5;
        k.start(pen, (n + 1) * (rings + 1), n * rings * 2);
        const first = k.pile.n;
        for (let j = 0; j <= rings; j++) for (let i = 0; i <= n; i++) {
          const a = (TAU * i) / n, q = r * 0.96 + (R - r * 0.96) * (j / rings),
            up = wave(a) * (j / rings) ** 1.7 + (side > 0 ? 1.5 : 0);
          k.corner(
            q * cos(a) * 1.04, q * sin(a), up, -cos(a) * 0.22 * side, -sin(a) * 0.1 * side, side, q * cos(a), q * sin(a), 1, 0, 0
          );
        }
        for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) {
          const a = first + j * (n + 1) + i, b = a + n + 1;
          if (side > 0) { k.tri(a, b, a + 1); k.tri(a + 1, b, b + 1); } else { k.tri(a, a + 1, b); k.tri(a + 1, b + 1, b); }
        }
      }
      k.pipe(Array.from({ length: n + 1 }, (_, i) => {
        const a = (TAU * i) / n;
        return [R * 1.04 * cos(a), R * sin(a), wave(a) + 0.8];
      }), R * 0.026, { stuff: 'silk', colour: black }, { sides: 7 });
      const z = (t) => 0.8 + t * H,
        crown = [
          [r * 0.97, z(0)], [r * 0.93, z(0.25)], [r * 0.92, z(0.5)], [r * 0.97, z(0.8)], [r * 1.05, z(0.97)], [r * 1.02, z(1)],
          [r * 0.9, z(1.0)], [0, z(0.985)]
        ];
      k.lathe(crown, silk, { crease: 40, bevel: 0.6 });
      k.lathe(
        [[r * 0.985, z(0.01)], [r * 0.965, z(0.12)], [r * 0.95, z(0.24)], [r * 0.93, z(0.245)]],
        { stuff: 'silk', colour: band, pattern: 'twill', pitch: 1 }, { crease: 60 }
      );
      k.on({ at: [0, r * 0.985, z(0.12)], out: [0, 1, 0], up: [0, 0, 1] }, () => {
        for (const x of [-1, 1])
          k.sheet(
            [[0, -H * 0.03], [x * r * 0.3, -H * 0.1], [x * r * 0.34, 0], [x * r * 0.3, H * 0.1], [0, H * 0.03]],
            { stuff: 'silk', colour: band }, { thick: 1, bend: () => 1.5 }
          );
        k.block([-r * 0.05, -H * 0.05, 0], [r * 0.05, H * 0.05, 3], { stuff: 'silk', colour: band }, { bevel: 0.6 });
      });
    }), lean);
  },
  'bobble-hat'(k, s) {
    const R = s.size * 0.47, { slouch, bobble } = s.takes, [blue, white] = s.colours,
      stripes = max(0, min(12, round(s.takes.stripes))), pitch = max(1.6, s.size * 0.034),
      knit = (colour) => ({ stuff: 'wool', colour, pattern: 'knit', pitch });
    worn(k, () => {
      // the body in bands, so the stripes are knitted in and not printed on. A long one falls over to the back
      const high = R * (1.02 + 0.55 * slouch), body = (u, t) => {
        const g = TAU * u, r = R * 0.95 * cos((PI / 2) * min(1, t) ** 1.25) * (1 + 0.05 * sin(PI * t));
        return [r * cos(g) - R * 0.75 * slouch * t ** 2.4, r * sin(g), R * 0.2 + high * (t - 0.3 * slouch * t ** 4)];
      }, bands = stripes * 2 + 1, n = k.fine(44, 22);
      for (let b = 0; b < bands; b++) {
        const from = b / bands, wide = 1 / bands;
        surface(
          k, n, max(2, round(k.fine(20, 9) / bands)), (u, v) => body(u, from + wide * v), knit(b % 2 ? white : blue),
          { closed: true, uv: (u, v) => [u * TAU * R, (from + wide * v) * high * 1.3] }
        );
      }
      // the rolled brim, ribbed
      const brim = Array.from({ length: 13 }, (_, i) => {
        const a = -PI / 2 + (PI * i) / 12;
        return [R * (0.98 + 0.075 * cos(a)), R * (0.19 + 0.2 * sin(a))];
      });
      k.lathe(brim, knit(blend(blue, '#000000', 0.08)), { crease: 85, bevel: 0 });
      const ribs = k.fine(46, 20);
      for (let i = 0; i < ribs; i++) {
        const a = (TAU * i) / ribs;
        k.pipe(
          brim.filter((_, j) => j % 2 === 0).map(([r, z]) => [r * cos(a), r * sin(a), z]), R * 0.03,
          { stuff: 'wool', colour: blue }, { sides: 5 }
        );
      }
      k.joint(
        'bobble', { kind: 'spring', at: body(0, 1), axis: [0, 0, 1], stiff: 330, damp: 4.5, gain: 1.6, most: 38 },
        () => {
          if (bobble > 0) ballOfWool(k, R * 0.36 * bobble, white, add(body(0, 1), [-0.12 * R * slouch, 0, R * 0.26 * bobble]));
        }
      );
    }, -6);
  },
  crown(k, s) {
    const R = s.size / 2, { gems, cap } = s.takes, H = s.size * s.takes.high, n = max(3, min(24, round(s.takes.points))),
      [gold, red, blue] = s.colours,
      metal = { stuff: 'gilt', colour: gold };
    worn(k, () => {
      const wall = [], m = n * 8;
      for (let i = 0; i <= m; i++) {
        const t = (i / 8) % 1, d = abs(t - 0.5) * 2;
        wall.push([(TAU * R * i) / m, H * (0.46 + 0.54 * (1 - d) ** 1.35)]);
      }
      const pen = k.pen(metal);
      for (const side of [1, -1]) {
        k.start(pen, (m + 1) * 2, m * 2);
        const first = k.pile.n;
        wall.forEach(([x, z], i) => {
          const a = x / R;
          for (const [q, h] of [[R, 0], [R * (1 + 0.14 * z / H), z]])
            k.corner(
              (q + side * 0.45) * cos(a), (q + side * 0.45) * sin(a), h, side * cos(a), side * sin(a), -0.13 * side, x, h, 0, 0, 1,
              h > 0 ? 0.6 : 0
            );
        });
        for (let i = 0; i < m; i++) {
          const a = first + i * 2;
          if (side > 0) {
            k.tri(a, a + 2, a + 1);
            k.tri(a + 1, a + 2, a + 3);
          } else { k.tri(a, a + 1, a + 2); k.tri(a + 1, a + 3, a + 2); }
        }
      }
      for (const [z, r] of [[H * 0.035, 1.012], [H * 0.3, 1.05]])
        k.pipe(
          Array.from({ length: 49 }, (_, i) => [R * r * cos((TAU * i) / 48), R * r * sin((TAU * i) / 48), z]), H * 0.032, metal,
          { sides: 8 }
        );
      for (let i = 0; i < n; i++) {
        const a = (TAU * (i + 0.5)) / n, gem = i % 2 ? blue : red;
        k.ball(H * 0.062, [R * 1.15 * cos(a), R * 1.15 * sin(a), H * 1.03], { stuff: 'eyeball' });
        if (gems) k.on({ at: [R * 1.035 * cos(a), R * 1.035 * sin(a), H * 0.17], out: [cos(a), sin(a), 0], up: [0, 0, 1] }, () => {
          k.scaled(1, 1.35, 1, () => {
            k.tube(H * 0.085, H * 0.062, 0, H * 0.035, metal);
            k.lathe(
              [[H * 0.066, 0], [H * 0.066, H * 0.02], [H * 0.036, H * 0.055], [0, H * 0.055]], { stuff: 'lens', colour: gem },
              { n: 8, crease: 10, bevel: 0 }
            );
            k.rod(H * 0.064, 0, H * 0.012, { stuff: 'enamel', colour: gem });
          });
        });
      }
      const velvet = { stuff: 'felt', colour: blend(red, '#000000', 0.25) };
      if (cap) k.lathe(Array.from({ length: 9 }, (_, i) => {
        const a = (PI / 2) * (i / 8);
        return [R * 0.97 * cos(a), H * (0.2 + 0.55 * sin(a))];
      }), velvet, { crease: 85, bevel: 0 });
    }, 0);
  },
  // Printed card, stapled into a cone, a rubber band that is already too tight
  'party-hat'(k, s) {
    const R = s.size / 2, { print, frill } = s.takes, H = s.size * s.takes.high, [a, b, c] = s.colours,
      card = (colour) => ({ stuff: 'card', colour }), side = Math.hypot(R, H),
      on = (t, g, out = 0) => (
        {
          at: [
            (R * (1 - t) + out * H / side) * cos(g), (R * (1 - t) + out * H / side) * sin(g), H * t + out * R / side
          ], out: [H * cos(g), H * sin(g), R]
        }
      );
    worn(k, () => {
      const cone = (u, t) => [R * (1 - t) * cos(TAU * u), R * (1 - t) * sin(TAU * u), H * t],
        // where a band ends, w bands up: level, climbing round the cone, or up and down
        edge = { spiral: (u, w) => (w - 3 * u) / 4, zigzag: (u, w) => (w - 0.8 * abs(((u * 9) % 1) - 0.5) * 2) / 7 }[print]
          ?? ((u, w) => (print === 'stripes' ? w / 7 : w ? 1 : 0)),
        bands = { spiral: 7, zigzag: 8, stripes: 7 }[print] ?? 1;
      for (let i = 0; i < bands; i++)
        surface(
          k, k.fine(72, 36), k.fine(4, 2), (u, v) => cone(u, clamp(mix(edge(u, i), edge(u, i + 1), v))), card([a, b, c][i % 3])
        );
      if (print === 'dots' || print === 'stars') for (let i = 0; i < 34; i++) {
        const t = 0.86 * (1 - Math.sqrt(1 - (i + 0.5) / 34)) + 0.04, r = R * (0.075 + 0.05 * ((i * 7) % 3) / 2),
          p = on(t, i * 2.39996, 0.05);
        const star = Array.from({ length: 10 }, (_, j) => {
          const g = PI / 2 + (PI * j) / 5, q = j % 2 ? r * 0.55 : r * 1.35;
          return [q * cos(g), q * sin(g)];
        });
        k.on(
          { ...p, up: [0, 0, 1] },
          () => k.sheet(
            print === 'stars' ? star : Array.from({ length: 16 }, (_, j) => [r * cos((TAU * j) / 16), r * sin((TAU * j) / 16)]),
            { stuff: 'foil', colour: i % 2 ? b : c },
            { thick: 0.15, bend: (x) => -(x * x) / (2 * max(r, R * (1 - t))), fine: r * 0.6 }
          )
        );
      }
      // frill: crepe paper round the edge
      if (frill) surface(k, k.fine(120, 48), 2, (u, v) => {
        const g = TAU * u, w = R * (0.96 + 0.24 * v);
        return [w * cos(g), w * sin(g), R * 0.03 + R * 0.05 * v * sin(g * 24)];
      }, (u, v) => card(blend(c, '#ffffff', 0.25 * v)), { closed: true, thick: 0.3 });
      ballOfWool(k, R * 0.2, c, [0, 0, H]);
      k.on(on(0.03, PI), () => k.block([-0.5, -R * 0.06, 0], [0.5, R * 0.06, 0.7], 'steel', { bevel: 0.2 }));
      k.pipe(
        Array.from({ length: 33 }, (_, i) => [R * cos((TAU * i) / 32), R * sin((TAU * i) / 32), 0.6]), 0.7, card(a), { sides: 5 }
      );
    }, 5);
  },
};
