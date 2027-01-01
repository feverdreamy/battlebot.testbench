// More of what makes a noise: loudspeakers, trumpets, bells, a gong, a siren, a music box. The sound is in client/sound.js.
import { blend, circle, clamp, hash, mix } from '../maker.js';
import { ahead, allen, bolt, bowl, glass, hoop, onLid, rounded, screw, skin, upright } from './bits.js';

const { PI, abs, cos, floor, max, min, round, sin, sqrt } = Math;

export const loud = {
  // Paper cone, rubber edge, a cap in the middle. In a box, or bare with its magnet behind
  speaker(k, s) {
    const W = s.size, { cones, grille, box } = s.takes, [shell, cone] = s.colours, n = min(3, max(1, round(cones))),
      wide = box === 'round' ? W : W, R = min(W / 2, wide / n / 2) * 0.86,
      two = n === 2 && box === 'case', H = two ? W * 1.5 : n > 1 ? R * 2.5
        : W, d = R * 0.5, black = { stuff: 'powder', colour: shell }, spots = n === 1 ? [[0, 0, 1]] : two
        ? [[0, -W * 0.27, 1.12], [0, W * 0.42, 0.5]] : Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * (W / n), 0, 1]);
    ahead(k, 'front', () => k.move(0, onLid(k) ? H / 2 : 0, 0, () => {
      const z0 = onLid(k) ? -d * 0.4 : 0, front = z0 + d;
      const face = box === 'round' && n === 1 ? circle(W / 2, 48) : rounded(W, H, W * 0.07);
      const holes = spots.map(([x, y, q]) => circle((two ? W * 0.42 : R) * q * 0.98, 40, x, y));
      k.prism([face], z0, front - R * 0.36, black, { bevel: 0.6, crease: 30 });
      k.prism([face, ...holes], front - R * 0.4, front, black, { bevel: R * 0.04, crease: 30 });
      if (box === 'case')
        for (const x of [-1, 1])
          for (const y of [-1, 1]) k.move(x * (W / 2 - W * 0.045), y * (H / 2 - W * 0.045), front - R * 0.06, () => {
        // corners of nickelled steel, as on something that travels
        k.lathe([[0, 0], [W * 0.075, 0], [W * 0.07, W * 0.02], [0, W * 0.035]], 'nickel', { crease: 60, n: 20 });
        screw(k, W * 0.016, 'nickel');
      });
      else if (n === 1) k.around(
        box === 'round' ? 8 : 4, () => k.move(box === 'round' ? W * 0.465 : W * 0.6, 0, front, () => allen(k, W * 0.022)),
        { from: 45 }
      );
      spots.forEach(([x, y, q], i) => k.move(x, y, front, () => chassis(k, (two ? W * 0.42 : R) * q, cone, i, grille, shell)));
      if (box === 'case') {
        k.move(
          0, two ? W * 0.085 : -H * 0.45, front,
          () => k.block([-W * 0.09, -W * 0.02, 0], [W * 0.09, W * 0.02, 0.5], 'brass', { bevel: 0.1 })
        );
        if (onLid(k))
          for (const x of [-1, 1])
            k.move(
              x * W * 0.32, -H / 2, z0 + d * 0.5,
              () => k.block([-W * 0.05, -1.2, -d * 0.2], [W * 0.05, 0.4, d * 0.2], 'rubber', { bevel: 0.3 })
            );
      }
      k.sound({ what: s.takes.sound }, { at: [0, 0, front] });
    }));
  },

  // Chromed trumpets on a small compressor. Two are never in tune
  'air-horn'(k, s) {
    const L = s.size, { horns, shape, pump } = s.takes, [chrome, red] = s.colours, n = min(5, max(1, round(horns))),
      metal = { stuff: 'chrome', colour: chrome }, r = L * 0.028, wide = L * (n > 3 ? 0.17 : 0.2);
    k.facing(onLid(k) ? { z: 'up', x: 'front' } : { z: 'off', x: 'back' }, () => {
      const y0 = (i) => (i - (n - 1) / 2) * wide * 0.92, lift = wide * 0.5 + 2;
      for (let i = 0; i < n; i++) k.move(0, y0(i), lift, () => {
        const long = L * (0.78 - (n > 1 ? 0.34 / n * i * (n > 2 ? 1 : 1) : 0)), x0 = -L * 0.34, m = k.fine(13, 7),
          bell = wide * 0.46;
        k.on({ at: [x0, 0, 0], out: [1, 0, 0], up: [0, 0, 1] }, () => {
          const line = (o) => Array.from({ length: m + 1 }, (_, j) => {
            const t = 1 - (1 - j / m) ** 1.7;
            return [
              (shape === 'cone' ? mix(r * 0.7, bell, t) : r * 0.7 + (bell - r * 0.7) * (0.16 * t + 0.84 * t ** 7)) - o, long * t
            ];
          }), out = line(0), inn = line(r * 0.24);
          if (shape === 'curled') {
            // one turn round itself before it opens
            const c = wide * 0.27, path = Array.from({ length: 41 }, (_, j) => {
              const t = j / 40, a = t * 2 * PI;
              return [-c * sin(a) * 0.12 * L / L, c * (1 - cos(a)) * 0.9, long * (0.12 + 0.3 * t) + c * 1.2 * sin(a)];
            });
            k.pipe([[0, 0, 0], [0, 0, long * 0.1], ...path, [0, 0, long * 0.56]], r * 0.62, metal, { sides: 12 });
            k.move(0, 0, long * 0.44, () => {
              const q = (l) => l.filter((_, j) => j > 1).map(([a, z]) => [a, (z - long * 0.09) * 0.62]);
              k.lathe([...q(out), ...q(inn).reverse()], metal, { crease: 60, bevel: 0 });
            });
          } else k.lathe([...out, ...inn.reverse()], metal, { crease: 60, bevel: 0, n: k.fine(36, 18) });
          const mouth = shape === 'curled' ? long * 0.44 + long * 0.91 * 0.62 : long;
          hoop(k, bell, r * 0.2, mouth, metal, 8);
          // the capsule with the diaphragm: a cap with a nut
          k.lathe(
            [
              [0, -r * 1.9], [r * 0.5, -r * 1.9], [r * 0.6, -r * 1.5], [r * 1.7, -r * 1.2], [r * 1.75, -r * 0.2], [r * 0.8, 0],
              [0, 0]
            ],
            metal, { bevel: 0.3, crease: 30 }
          );
          k.around(6, () => k.move(r * 1.35, 0, -r * 1.16, () => k.turned('x', 180, () => allen(k, r * 0.2, 'steel', r * 0.16))));
        });
        for (const x of [-0.18, 0.12]) k.move(x * L, 0, -lift, () => {
          const post = lift - r * (x > 0 && shape !== 'curled' ? 1.1 : 0.6);
          k.block([-r * 0.5, -r * 0.28, 0], [r * 0.5, r * 0.28, post], 'black-oxide', { bevel: 0.2 });
          k.block([-r * 0.9, -r * 1.7, 0], [r * 0.9, r * 1.7, 1.4], 'black-oxide', { bevel: 0.3, corner: 1.4 });
          for (const y of [-1, 1]) k.move(0, y * r * 1.1, 1.4, () => screw(k, r * 0.34));
        });
      });
      // a red pot that has far too much to do, and a hose to every horn
      const px = -L * 0.42, py = pump ? y0(n - 1) + wide * 0.78 : 0;
      if (pump) k.move(px + L * 0.16, py, 0, () => {
        const q = L * 0.075;
        k.lathe([[0, 0], [q, 0], [q, q * 2.2], [q * 0.9, q * 2.5], [0, q * 2.5]], ['gloss', red], { bevel: 0.8 });
        for (let i = 0; i < 4; i++) hoop(k, q, q * 0.05, q * (0.45 + i * 0.4), ['gloss', red], 6);
        k.lathe([[0, q * 2.4], [q * 0.4, q * 2.4], [q * 0.36, q * 2.9], [0, q * 2.9]], 'brass');
      });
      for (let i = 0; i < n; i++) {
        const from = pump ? [px + L * 0.16, py, L * 0.075 * 2.8] : [px - L * 0.06, 0, 1], to = [-L * 0.34 - r * 1.9, y0(i), lift];
        k.pipe(
          [
            from, [from[0] - L * 0.05, from[1], from[2] + (pump ? L * 0.06 : lift * 0.4)],
            [to[0] - L * 0.07, mix(from[1], to[1], 0.6), lift + L * 0.02], [to[0] - L * 0.03, to[1], lift], to
          ],
          r * 0.42, { stuff: 'rubbery', colour: pump ? red : '#17181b' }, { sides: 9 }
        );
      }
      k.sound({ what: 'horn' });
    });
  },

  // Rings by itself: every one hangs or stands on something that gives
  bell(k, s) {
    const H = s.size, { kind, count_of: many } = s.takes, [metal, cord = '#6a1410'] = s.colours,
      brass = { stuff: 'gilt', colour: metal }, n = min(7, max(1, round(many)));
    if (kind === 'desk' || kind === 'bicycle')
      return k.sound({ what: 'bell' }), upright(k, () => counterBell(k, H, brass, kind, cord));
    if (kind === 'jingle') return k.sound({ what: 'jingle' }), jingles(k, H, brass, n, cord);
    ahead(k, 'front', () => {
      const lid = onLid(k), h = H * (n > 1 ? 0.5 : 0.62), step = h * 1.12, W = step * n, top = lid ? H * 0.93 : H * 0.36,
        z = lid ? 0 : h * 0.62, bar = { stuff: 'brass' };
      if (lid) {
        const w = W / 2 + H * 0.05, r = H * 0.028;
        k.pipe(
          [[-w, 0, 0], [-w, top - H * 0.12, 0], [-w + H * 0.12, top, 0], [w - H * 0.12, top, 0], [w, top - H * 0.12, 0], [w, 0, 0]],
          r, bar, { sides: 12, step: 2 }
        );
        for (const x of [-1, 1]) k.on({ at: [x * w, 0, 0], out: [0, 1, 0] }, () => {
          k.lathe([[0, 0], [r * 3.2, 0], [r * 3, r * 0.7], [r * 1.3, r * 1.3], [0, r * 1.3]], bar.stuff);
          for (const y of [-1, 1]) k.move(0, y * r * 2.2, r * 0.8, () => screw(k, r * 0.5, 'brass'));
        });
      } else for (const x of n > 1 ? [-W * 0.42, W * 0.42] : [0]) {
        k.pipe([[x, top - h * 0.35, 0.6], [x, top - h * 0.1, h * 0.25], [x, top, z]], H * 0.022, bar, { sides: 10, ends: 'round' });
        k.pipe([[x, top, 0.6], [x, top, z]], H * 0.026, bar, { sides: 10, ends: 'round' });
        k.block([x - H * 0.05, top - h * 0.5, 0], [x + H * 0.05, top + h * 0.12, 1.6], 'brass', { bevel: 0.4, corner: 2 });
        for (const y of [-0.4, 0.05]) k.move(x, top + y * h, 1.6, () => screw(k, H * 0.018, 'brass'));
      }
      if (!lid && n > 1) k.pipe([[-W / 2, top, z], [W / 2, top, z]], H * 0.026, bar, { sides: 10, ends: 'round' });
      for (let i = 0; i < n; i++)
        k.move(
          (i - (n - 1) / 2) * step, 0, 0,
          () => k.joint(
            'bell', { kind: 'hang', at: [0, top, z], axis: [0, 0, 1], damp: 0.9, long: h * (1 + 0.13 * i), range: [-48, 48] },
            () => k.on({ at: [0, top, z], out: [0, -1, 0], up: [0, 0, 1] }, () => hanging(k, h, kind, brass, cord))
          )
        );
      k.sound({ what: kind === 'cow' ? 'cowbell' : 'bell' });
    });
  },

  // Hammered until it hummed. The mark of every blow is still there
  gong(k, s) {
    const S = s.size, { frame, boss, mallet } = s.takes, [bronze, wood] = s.colours, R = S * (frame === 'none' ? 0.45 : 0.35),
      metal = { stuff: 'bronze', colour: bronze }, lacquer = { stuff: 'lacquer', colour: wood }, t = S * 0.028;
    ahead(k, 'front', () => {
      const lid = onLid(k), y0 = lid ? 0 : -S * 0.5, z = lid ? 0 : S * 0.13, top = y0 + S * 0.93, mid = top - S * 0.09 - R;
      if (frame === 'tube') {
        k.pipe(
          [
            [-S * 0.42, y0, z], [-S * 0.42, top - S * 0.1, z], [-S * 0.32, top, z], [S * 0.32, top, z],
            [S * 0.42, top - S * 0.1, z], [S * 0.42, y0, z]
          ],
          t * 0.7, 'steel', { sides: 14, step: 3 }
        );
        for (const x of [-1, 1])
          k.on(
            { at: [x * S * 0.42, y0, z], out: [0, 1, 0] },
            () => k.lathe([[0, 0], [t * 2, 0], [t * 1.7, t * 0.5], [0, t * 0.6]], 'rubber')
          );
      } else if (frame === 'wood') {
        for (const x of [-1, 1]) {
          k.block([x * S * 0.41 - t, y0, z - t], [x * S * 0.41 + t, top + S * 0.01, z + t], lacquer, { bevel: 0.6 });
          k.block(
            [x * S * 0.41 - t * 1.5, y0, z - S * 0.12], [x * S * 0.41 + t * 1.5, y0 + t * 1.2, z + S * 0.12], lacquer,
            { bevel: 0.8 }
          );
        }
        // the upper beam lifts its ends, as a gate does
        const beam = Array.from({ length: 15 }, (_, i) => {
          const u = i / 7 - 1;
          return [u * S * 0.52, top + S * 0.03 * abs(u) ** 2.4, z];
        });
        k.sweep(
          beam, [[-t * 1.1, -t], [t * 1.1, -t], [t * 1.2, t], [-t * 1.2, t]], lacquer,
          { up: [0, 1, 0], step: 4, ends: 'flat', corner: 0.8 }
        );
        k.block([-S * 0.41, y0 + S * 0.09, z - t * 0.6], [S * 0.41, y0 + S * 0.09 + t * 1.3, z + t * 0.6], lacquer, { bevel: 0.4 });
      } else for (const x of [-1, 1]) k.move(
        x * R * 0.5, 0, 0,
        () => k.pipe([[0, top, 0.5], [0, top, z + t], [0, top + t, z + t * 1.6]], t * 0.4, 'steel', { sides: 8, ends: 'round' })
      );
      if (!lid)
        for (const x of [-1, 1])
          if (frame !== 'none')
            for (const y of [0.12, 0.8])
              k.pipe(
                [[x * S * 0.41, y0 + S * y, 0], [x * S * 0.41, y0 + S * y, z]], t * 0.7, frame === 'wood' ? lacquer : 'steel',
                { sides: 10 }
              );
      k.joint('gong', { kind: 'hang', at: [0, top, z], axis: [1, 0, 0], damp: 0.7, long: R * 1.6, range: [-34, 34] }, () => {
        for (const x of [-1, 1])
          for (const w of [-0.5, 0.5])
            k.pipe(
              [[x * R * 0.5, top - t * 0.2, z + w * t], [x * R * 0.52, mid + R * 0.86, z + w * t * 1.2]], t * 0.3,
              { stuff: 'silk', colour: frame === 'wood' ? '#e2c26a' : wood, pattern: 'braid', pitch: t }, { sides: 7 }
            );
        k.move(0, mid, z, () => {
          const b = clamp(boss, 0, 1),
            line = [
              [R, -t * 0.9], [R * 1.0, t * 0.1], [R * 0.95, t * 0.55], [R * 0.8, t * 0.5], [R * 0.5, t * 0.42],
              [R * 0.3, t * (0.42 + 0.1 * b)], [R * 0.27, t * (0.45 + 0.7 * b)], [R * 0.16, t * (0.5 + 1.3 * b)],
              [0, t * (0.5 + 1.5 * b)]
            ];
          k.lathe(line, metal, { crease: 50, bevel: 0, n: k.fine(64, 32) });
          k.lathe(
            [[R * 0.98, -t * 0.9], [0, -t * 0.2]].reverse(), { stuff: 'bronze', colour: blend(bronze, '#1a1008', 0.55) },
            { crease: 50 }
          );
          // blows in rings round the middle
          if (k.near) for (let r = 0; r < 4; r++) {
            const q = 0.38 + r * 0.13, m = round(16 + r * 9);
            k.around(
              m,
              (i) => k.move(
                R * q, 0, t * (0.47 - 0.04 * hash(i + r * 40)),
                () => k.lathe(
                  [[R * 0.042, 0.02], [R * 0.03, 0.09], [0, -0.05]],
                  { stuff: 'bronze', colour: blend(bronze, i % 3 ? '#fff0c0' : '#6b4414', 0.16) }, { bevel: 0, n: 9, crease: 80 }
                )
              ),
              { from: r * 11 }
            );
          }
          hoop(k, R * 0.78, t * 0.1, t * 0.5, { stuff: 'bronze', colour: blend(bronze, '#2a1606', 0.6) }, 5);
        });
      });
      if (mallet)
        k.joint('mallet', {
          kind: 'hang', at: [S * 0.41, top - S * 0.12, z + t * 1.6], axis: [0, 0, 1], damp: 1, long: S * 0.4, range: [-20, 30]
        }, () => k.on({ at: [S * 0.41, top - S * 0.12, z + t * 1.6], out: [0, -1, 0] }, () => {
        k.rod(t * 0.3, 0, S * 0.3, 'wood');
        hoop(k, t * 0.5, t * 0.1, -t * 0.4, { stuff: 'silk', colour: '#e2c26a' }, 5);
        k.lathe(
          [[0, S * 0.27], [t * 1.3, S * 0.28], [t * 1.7, S * 0.33], [t * 1.3, S * 0.38], [0, S * 0.39]],
          { stuff: 'felt', colour: '#e9e2d0' }, { crease: 80 }
        );
        k.rod(t * 1.42, S * 0.352, S * 0.36, { stuff: 'silk', colour: '#a03020' });
      }));
      k.sound({ what: 'gong' });
    });
  },

  // A rotor full of holes in a drum full of holes. Somebody has to turn it
  siren(k, s) {
    const S = s.size, { slots, crank, heads } = s.takes, [red, chrome] = s.colours, R = S * 0.36,
      paint = { stuff: 'gloss', colour: red }, metal = { stuff: 'chrome', colour: chrome }, n = min(16, max(4, round(slots))),
      two = heads >= 2, deep = S * (two ? 0.17 : 0.26);
    ahead(k, 'front', () => {
      const lid = onLid(k), y = lid ? S * 0.5 : 0, z0 = lid ? -S * 0.12 : S * 0.1;
      if (lid) {
        k.prism(
          [[-S * 0.26, 0], [S * 0.26, 0], [S * 0.13, S * 0.34], [-S * 0.13, S * 0.34]], z0 + S * 0.02, z0 + S * 0.07, paint,
          { bevel: 0.6 }
        );
        k.block([-S * 0.3, 0, z0 - S * 0.08], [S * 0.3, S * 0.03, z0 + S * 0.24], paint, { bevel: 0.6, axis: 'y', corner: 3 });
        for (const x of [-1, 1])
          for (const q of [-0.03, 0.19])
            k.on({ at: [x * S * 0.25, S * 0.03, z0 + S * q], out: [0, 1, 0] }, () => bolt(k, S * 0.02));
      }
      else
        k.lathe(
          [[0, 0], [R * 0.9, 0], [R * 0.86, S * 0.03], [R * 0.4, S * 0.05], [R * 0.4, S * 0.12], [0, S * 0.12]], paint,
          { bevel: 0.5 }
        );
      k.move(0, y, z0, () => {
        k.lathe([[0, 0], [R * 0.45, 0], [R * 0.52, S * 0.03], [R * 0.52, S * 0.09], [0, S * 0.09]], paint, { bevel: 0.6 });
        for (let h = 0; h < (two ? 2 : 1); h++) k.move(0, 0, S * 0.09 + h * (deep + S * 0.02), () => {
          const slot = (2 * PI) / n;
          k.lathe([[0, 0], [R, 0], [R, deep * 0.16], [R * 0.94, deep * 0.16], [0, deep * 0.14]], paint, { bevel: 0.5 });
          k.lathe([[0, deep * 0.86], [R * 0.94, deep * 0.84], [R, deep * 0.84], [R, deep], [0, deep]], paint, { bevel: 0.5 });
          k.around(
            n,
            () => k.prism(
              [sectorOf(R * 0.93, R, -slot * 0.27, slot * 0.27)], deep * 0.1, deep * 0.9, paint, { bevel: 0.2, crease: 40 }
            )
          );
          k.joint('rotor', { kind: 'spin', speed: 1.6, on: true, lazy: 0.9, words: { on: true, off: false }, axis: [0, 0, 1] }, () => {
            k.rod(R * 0.3, deep * 0.12, deep * 0.88, metal);
            k.around(
              n, () => k.prism([sectorOf(R * 0.3, R * 0.9, -0.05, 0.05)], deep * 0.16, deep * 0.84, metal, { bevel: 0, crease: 30 })
            );
          });
        });
        const end = S * 0.09 + (two ? 2 * deep + S * 0.02 : deep);
        // the nose: a wire grille over the hole that breathes in
        k.lathe(
          [[R * 0.62, end - 0.2], [R * 0.7, end], [R * 0.66, end + S * 0.02], [R * 0.58, end + S * 0.02]], metal, { bevel: 0.3 }
        );
        k.rod(R * 0.6, end, end + 0.1, 'black', { bevel: 0 });
        for (const q of [0.2, 0.38, 0.52]) hoop(k, R * q, R * 0.02, end + S * (0.05 - 0.05 * q), metal, 5);
        k.around(
          4,
          () => k.pipe(
            [[0, 0, end + S * 0.05], [R * 0.4, 0, end + S * 0.032], [R * 0.6, 0, end + S * 0.012]], R * 0.022, metal, { sides: 6 }
          )
        );
        if (crank)
          k.joint('crank', {
            kind: 'spin', speed: 0.55, on: true, lazy: 0.9, words: { on: true, off: false }, at: [R * 0.72, 0, S * 0.05],
            axis: [1, 0, 0]
          }, () => k.on({ at: [R * 0.5, 0, S * 0.05], out: [1, 0, 0], up: [0, 1, 0] }, () => {
          k.rod(R * 0.1, 0, S * 0.24, 'steel');
          k.on({ at: [0, 0, S * 0.225] }, () => {
            k.block([-R * 0.08, -R * 0.12, -R * 0.06], [R * 0.08, S * 0.18, R * 0.06], 'steel', { bevel: 0.4, corner: 1 });
            k.move(
              0, S * 0.155, R * 0.06,
              () => k.lathe(
                [[0, 0], [R * 0.09, 0], [R * 0.13, S * 0.03], [R * 0.11, S * 0.09], [R * 0.13, S * 0.13], [0, S * 0.14]],
                { stuff: 'lacquer', colour: '#1c1310' }, { crease: 50 }
              )
            );
          });
        }));
        k.sound({ what: 'siren' });
      });
    });
  },

  // Eighteen teeth of steel and a drum full of pins. It knows one tune
  'music-box'(k, s) {
    const W = s.size, { top, pins, body } = s.takes, [brass, wood] = s.colours, H = W * 0.42, D = W * 0.7,
      metal = { stuff: 'gilt', colour: brass }, w = W * 0.045,
      shell = body === 'tin' ? { stuff: 'tin', colour: wood } : body === 'velvet' ? { stuff: 'felt', colour: wood }
        : { stuff: 'lacquer', colour: wood };
    k.facing(onLid(k) ? { z: 'off', y: 'back' } : { z: 'off', y: 'up' }, () => {
      k.block([-W / 2, -D / 2, 0], [W / 2, D / 2, w], shell, { bevel: 0.6, corner: 2 });
      for (const y of [-1, 1])
        k.block([-W / 2, min(y * D / 2, y * (D / 2 - w)), w], [W / 2, max(y * D / 2, y * (D / 2 - w)), H], shell, { bevel: 0.6 });
      for (const x of [-1, 1])
        k.block(
          [min(x * W / 2, x * (W / 2 - w)), -D / 2 + w, w], [max(x * W / 2, x * (W / 2 - w)), D / 2 - w, H], shell, { bevel: 0.6 }
        );
      if (k.near)
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            k.move(
              x * (W / 2 - w * 0.5), y * (D / 2 - w * 0.5), H,
              () => k.lathe([[0, 0], [w * 0.45, 0], [w * 0.4, w * 0.2], [0, w * 0.3]], metal, { n: 12 })
            );
      k.move(0, 0, w, () => {
        k.block([-W * 0.4, -D * 0.38, 0], [W * 0.4, D * 0.38, W * 0.02], metal, { bevel: 0.3 });
        const r = W * 0.1, long = W * 0.44, cy = -D * 0.13, cz = W * 0.17;
        for (const x of [-1, 1])
          k.block(
            [x * (long / 2 + W * 0.03) - W * 0.012, cy - W * 0.05, 0],
            [x * (long / 2 + W * 0.03) + W * 0.012, cy + W * 0.05, cz + W * 0.03], metal, { bevel: 0.2, corner: 1 }
          );
        k.joint('drum', {
          kind: 'spin', speed: 0.07, on: true, always: false, words: { on: true, off: false }, at: [0, cy, cz], axis: [1, 0, 0]
        }, () => k.on({ at: [0, cy, cz], out: [1, 0, 0], up: [0, 0, 1] }, () => {
          k.lathe([[0, -long / 2], [r, -long / 2], [r, long / 2], [0, long / 2]], metal, { bevel: 0.4, n: k.fine(40, 20) });
          k.rod(r * 0.14, -long / 2 - W * 0.05, long / 2 + W * 0.05, 'steel');
          const m = min(220, round(pins * k.fine(1, 0.4)));
          for (let i = 0; i < m; i++) {
            const a = hash(i * 3 + 1) * 2 * PI, z = (floor(hash(i * 5) * 18) + 0.5) / 18 - 0.5;
            k.on(
              { at: [r * cos(a), r * sin(a), z * long * 0.94], out: [cos(a), sin(a), 0] },
              () => k.rod(W * 0.0045, -0.1, W * 0.014, 'steel', { n: 5, bevel: 0 })
            );
          }
          k.move(
            0, 0, -long / 2 - W * 0.02,
            () => k.around(
              16, () => k.block([r * 0.8, -r * 0.07, -W * 0.008], [r * 1.02, r * 0.07, W * 0.008], metal, { bevel: 0 })
            )
          );
        }));
        // the comb: short teeth for the high notes
        k.block(
          [-long / 2, cy + r * 1.05 + W * 0.14, W * 0.02], [long / 2, cy + r * 1.05 + W * 0.26, cz + W * 0.005], 'steel',
          { bevel: 0.3 }
        );
        for (let i = 0; i < 18; i++) {
          const x = ((i + 0.5) / 18 - 0.5) * long * 0.94, back = W * (0.05 + 0.1 * (i / 18));
          k.block(
            [x - long * 0.021, cy + r * 1.03, cz - W * 0.004],
            [x + long * 0.021, cy + r * 1.05 + W * 0.15 + back * 0, cz + W * 0.006], 'spring-steel', { bevel: 0 }
          );
        }
        for (const x of [-0.3, 0, 0.3])
          k.move(x * long, cy + r * 1.05 + W * 0.2, cz + W * 0.005, () => screw(k, W * 0.022, 'steel'));
        k.move(W * 0.31, D * 0.1, W * 0.02, () => {
          k.lathe([[0, 0], [W * 0.07, 0], [W * 0.07, W * 0.09], [0, W * 0.09]], metal);
          k.lathe([[0, W * 0.09], [W * 0.05, W * 0.09], [0, W * 0.1]], 'steel', { n: 20 });
        });
      });
      // the key at its side
      k.joint('key', {
        kind: 'spin', speed: -0.035, on: true, words: { on: true, off: false }, at: [W / 2, D * 0.1, H * 0.5], axis: [1, 0, 0]
      }, () => k.on({ at: [W / 2, D * 0.1, H * 0.5], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        k.rod(W * 0.018, 0, W * 0.09, metal);
        for (const x of [-1, 1])
          k.on(
            { at: [x * W * 0.045, 0, W * 0.125], out: [0, 1, 0], up: [0, 0, 1] },
            () => k.scaled(1, 0.8, 1, () => hoop(k, W * 0.04, W * 0.014, 0, metal, 7))
          );
        k.block([-W * 0.03, -W * 0.012, W * 0.08], [W * 0.03, W * 0.012, W * 0.1], metal, { bevel: 0.3 });
      }));
      if (top === 'glass') {
        k.block(
          [-W / 2 + w * 0.6, -D / 2 + w * 0.6, H - 1.2], [W / 2 - w * 0.6, D / 2 - w * 0.6, H - 0.4], glass('#eef4f4', 0.07),
          { bevel: 0 }
        );
      }
      else if (top === 'dancer') {
        k.block([-W / 2, -D / 2, H], [W / 2, D / 2, H + w * 0.7], shell, { bevel: 0.6, corner: 2 });
        k.joint(
          'dancer', { kind: 'spin', speed: 0.16, on: true, words: { on: true, off: false }, axis: [0, 0, 1] },
          () => k.move(0, 0, H + w * 0.7, () => dancer(k, W * 0.6))
        );
      } else {
        // the lid stands open, a mirror in it
        k.move(0, D / 2, H, () => k.turned('x', -14, () => {
          k.block([-W / 2, 0, 0], [W / 2, w, D * 0.96], shell, { bevel: 0.6 });
          k.block([-W * 0.4, -0.3, D * 0.1], [W * 0.4, 0, D * 0.86], { stuff: 'chrome', colour: '#cfd8e0' }, { bevel: 0 });
          for (const x of [-1, 1])
            k.on({ at: [x * W * 0.3, 0, 0.4], out: [1, 0, 0] }, () => k.rod(W * 0.018, -W * 0.04, W * 0.04, metal));
        }));
      }
      k.sound({ what: 'music' });
    });
  },
};

const sectorOf = (a, b, from, to, n = 5) => [...Array.from({ length: n + 1 }, (_, i) => {
  const w = from + ((to - from) * i) / n;
  return [b * cos(w), b * sin(w)];
}), ...Array.from({ length: n + 1 }, (_, i) => { const w = to - ((to - from) * i) / n; return [a * cos(w), a * sin(w)]; })];

// Edge at z = 0, everything else behind it
function chassis(k, R, colour, i, grille, shell) {
  k.lathe(
    [[R * 0.86, -R * 0.06], [R * 0.9, R * 0.02], [R * 0.99, R * 0.02], [R * 1.02, -R * 0.02], [R * 1.0, -R * 0.1]].reverse(),
    'steel', { crease: 40, bevel: 0 }
  );
  k.joint('cone', { kind: 'bob', axis: [0, 0, 1], travel: R * 0.07, rate: 11 + i * 3, phase: i * 0.3, on: false, always: true, lazy: 5 }, () => {
    const half = Array.from({ length: 9 }, (_, j) => {
      const a = (PI * j) / 8;
      return [R * (0.8 + 0.075 * cos(a)), -R * 0.04 + R * 0.07 * sin(a)];
    });
    k.lathe(half, 'rubber', { crease: 80, bevel: 0 });
    k.lathe(Array.from({ length: 19 }, (_, j) => {
      const t = j / 18;
      return [R * mix(0.73, 0.27, t), -R * 0.05 - R * 0.3 * t ** 0.8 + (j % 3 === 1 ? R * 0.006 : 0)];
    }), { stuff: 'card', colour }, { crease: 70, bevel: 0, inside: true });
    k.lathe(bowl(R * 0.285, R * 0.13, -R * 0.34, 8), { stuff: 'gloss', colour: '#15161a' }, { crease: 80, bevel: 0 });
  });
  k.around(4, () => k.move(R * 0.945, 0, R * 0.02, () => allen(k, R * 0.03, 'black-oxide', R * 0.02)), { from: 45 });
  const wire = { stuff: grille === 'bars' ? 'chrome' : 'powder', colour: grille === 'bars' ? '#d5d8dd' : shell },
    z = (r) => R * 0.05 + R * 0.12 * sqrt(max(0, 1 - (r / (R * 0.97)) ** 2));
  if (grille === 'mesh') {
    for (const q of [0.97, 0.8, 0.62, 0.44, 0.26, 0.1]) hoop(k, R * q, R * 0.014, z(R * q), wire, 5);
    k.around(
      12, () => k.pipe([[R * 0.08, 0, z(0)], [R * 0.5, 0, z(R * 0.5)], [R * 0.97, 0, z(R * 0.97)]], R * 0.014, wire, { sides: 5 })
    );
  }
  if (grille === 'bars') {
    hoop(k, R * 0.97, R * 0.03, z(R * 0.97), wire, 8);
    for (let q = -3; q <= 3; q++) {
      const x = q * R * 0.24, h = sqrt(max(0, 0.94 - (x / R) ** 2)) * R;
      k.pipe([[x, -h, z(R)], [x, 0, z(x) + R * 0.03], [x, h, z(R)]], R * 0.022, wire, { sides: 7 });
    }
  }
  if (grille === 'cross') {
    hoop(k, R * 0.97, R * 0.035, z(R * 0.97), wire, 8);
    hoop(k, R * 0.34, R * 0.025, z(R * 0.34), wire, 8);
    k.around(
      4,
      () => k.pipe([[R * 0.34, 0, z(R * 0.34)], [R * 0.7, 0, z(R * 0.7)], [R * 0.97, 0, z(R * 0.97)]], R * 0.03, wire, { sides: 7 }),
      { from: 45 }
    );
  }
}

// What strikes a bell from inside. Everything about a bell is drawn downwards along z, but a pendulum has to know where up is
const clapper = (k, z, long, most, draw) => k.on({ at: [0, 0, z], out: [0, 1, 0], up: [0, 0, -1] }, () => k.joint(
  'clapper', {
    kind: 'hang', axis: [0, 0, 1], damp: 1.2, long, range: [-most, most]
  }, () => k.on({ out: [0, -1, 0], up: [0, 0, 1] }, draw)
));

// Along z, from the hook down. h: how long
function hanging(k, h, kind, brass, cord) {
  hoop(k, h * 0.05, h * 0.018, h * 0.0, brass, 6);
  if (kind === 'cow') {
    // folded from sheet, riveted at its seams, dipped in brass
    const w = h * 0.36, line = (q) => rounded(w * 2 * q, w * 1.25 * q, w * 0.32 * q),
      wall = { stuff: 'gilt', colour: blend('#b07a3a', brass.colour, 0.6) };
    k.block([-w * 0.7, -w * 0.1, h * 0.02], [w * 0.7, w * 0.1, h * 0.09], { stuff: 'hide', colour: cord }, { bevel: 0.4 });
    k.pipe(
      [[-w * 0.42, 0, h * 0.26], [-w * 0.42, 0, h * 0.1], [w * 0.42, 0, h * 0.1], [w * 0.42, 0, h * 0.26]], h * 0.024, 'steel',
      { sides: 8 }
    );
    const rows = Array.from({ length: 9 }, (_, j) => {
      const t = j / 8, q = 0.66 + 0.34 * t + 0.04 * sin(t * PI), l = line(q);
      return [...l, l[0]].map(([x, y]) => [x, y, h * (0.24 + 0.7 * t)]);
    });
    skin(k, rows, wall, { closed: true });
    skin(
      k, [...rows].reverse().map((r) => r.map(([x, y, z]) => [x * 0.94, y * 0.93, z])), { stuff: 'gilt', colour: '#3a2412' },
      { closed: true }
    );
    k.prism(line(0.67), h * 0.235, h * 0.26, wall, { bevel: 0.3 });
    k.pipe(rows.at(-1), h * 0.016, wall, { smooth: false, closed: true, sides: 6 });
    if (k.near)
      for (const x of [-1, 1])
        for (let i = 0; i < 4; i++)
          k.on(
            { at: [x * w * (0.71 + 0.3 * ((i + 0.5) / 4)), 0, h * (0.32 + 0.16 * i)], out: [x, 0, -0.2] },
            () => k.ball(h * 0.02, [0, 0, 0], brass, { n: 8 })
          );
    clapper(k, h * 0.4, h * 0.3, 20, () => {
      k.rod(h * 0.02, 0, h * 0.55, 'steel');
      k.ball(h * 0.075, [0, 0, h * 0.57], 'steel');
    });
    return;
  }
  const hand = kind === 'hand', a = hand ? 0.46 : 0.12;
  if (hand)
    k.lathe(
      [
        [0, h * 0.04], [h * 0.05, h * 0.05], [h * 0.075, h * 0.12], [h * 0.05, h * 0.22], [h * 0.06, h * 0.33],
        [h * 0.045, h * 0.4], [h * 0.06, h * 0.43], [h * 0.06, h * 0.46], [0, h * 0.46]
      ],
      { stuff: 'lacquer', colour: cord }, { crease: 50 }
    );
  else
    k.lathe([[0, h * 0.04], [h * 0.05, h * 0.05], [h * 0.06, h * 0.1], [h * 0.04, h * 0.13], [0, h * 0.13]], brass, { crease: 50 });
  const R = h * (hand ? 0.29 : 0.42), top = h * a, long = h * (1 - a) * 0.94,
    shape = [[0, 0], [0.32, 0.0], [0.46, 0.06], [0.54, 0.2], [0.58, 0.42], [0.65, 0.65], [0.8, 0.86], [1, 1]],
    inner = shape.map(([x, t]) => [x * R * 0.93, top + long * (t * 0.99 + 0.025)]);
  k.lathe(
    [...shape.map(([x, t]) => [x * R, top + t * long]), ...inner.reverse().slice(0, -1), [0, top + long * 0.03]], brass,
    { crease: 50, bevel: 0, n: k.fine(48, 24) }
  );
  for (const t of hand ? [0.2, 0.9] : [0.16, 0.24, 0.8, 0.87]) {
    const i = shape.findIndex(([, q]) => q >= t), [x1, t1] = shape[i - 1], [x2, t2] = shape[i],
      x = mix(x1, x2, (t - t1) / (t2 - t1));
    hoop(k, x * R * 1.005, h * 0.008, top + t * long, brass, 5);
  }
  clapper(k, top + long * 0.1, long * 0.7, 26, () => {
    k.rod(h * 0.014, 0, long * 0.86, 'steel');
    k.ball(h * 0.05, [0, 0, long * 0.88], brass);
  });
  if (kind === 'ship') {
    // a rope for the clapper, with a fancy knot
    const z0 = top + long, rope = { stuff: 'cloth', colour: '#e6dcc2', pattern: 'braid', pitch: h * 0.03 };
    k.rod(h * 0.022, z0 - h * 0.02, z0 + h * 0.26, rope);
    for (const [z, r] of [[0.05, 0.045], [0.11, 0.035], [0.26, 0.05]]) k.ball(h * r, [0, 0, z0 + h * z], rope, { n: 12 });
    k.lathe(
      [[0, z0 + h * 0.27], [h * 0.03, z0 + h * 0.28], [h * 0.055, z0 + h * 0.4], [0, z0 + h * 0.4]],
      { stuff: 'cloth', colour: '#e6dcc2', pattern: 'twill', pitch: 0.8 }, { crease: 60 }
    );
  }
}
function counterBell(k, H, brass, kind, cord) {
  const R = H * 0.56;
  if (kind === 'desk') {
    k.lathe(
      [[0, 0], [R, 0], [R, H * 0.06], [R * 0.92, H * 0.16], [R * 0.3, H * 0.2], [0, H * 0.2]], { stuff: 'gloss', colour: cord },
      { crease: 40, bevel: 0.5 }
    );
    k.rod(R * 0.1, H * 0.18, H * 0.4, 'steel');
  } else {
    k.lathe([[0, 0], [R * 0.4, 0], [R * 0.34, H * 0.2], [0, H * 0.2]], 'steel');
    k.lathe([[0, H * 0.16], [R * 0.95, H * 0.16], [R * 0.95, H * 0.25], [0, H * 0.25]], 'chrome');
    k.pipe([[R * 0.7, 0, H * 0.2], [R * 1.1, 0, H * 0.2], [R * 1.3, R * 0.05, H * 0.24]], H * 0.03, 'chrome', { sides: 8 });
    k.on(
      { at: [R * 1.3, R * 0.05, H * 0.24], out: [0.2, 0, 1] },
      () => k.lathe([[0, -H * 0.03], [H * 0.09, -H * 0.02], [H * 0.09, H * 0.02], [0, H * 0.035]], 'black', { crease: 50 })
    );
  }
  k.joint('dome', { kind: 'spring', at: [0, 0, H * 0.3], stiff: 900, damp: 3, most: 7, gain: 1 }, () => {
    const z = H * (kind === 'desk' ? 0.26 : 0.28), r = R * (kind === 'desk' ? 0.86 : 0.98),
      high = H * (kind === 'desk' ? 0.5 : 0.52);
    k.lathe([[r * 0.94, z], [r, z], [r * 1.0, z + H * 0.03], ...Array.from({ length: 11 }, (_, i) => {
      const a = (PI / 2) * (i / 10);
      return [r * cos(a) ** 0.8, z + H * 0.03 + high * sin(a)];
    })], brass, { crease: 60, bevel: 0, n: k.fine(52, 26) });
    hoop(k, r * 0.99, H * 0.012, z + H * 0.05, brass, 6);
    const top = z + H * 0.03 + high;
    k.lathe(
      kind === 'desk'
        ? [
          [0, top], [H * 0.035, top - 0.2], [H * 0.035, top + H * 0.08], [H * 0.08, top + H * 0.09], [H * 0.08, top + H * 0.13],
          [0, top + H * 0.15]
        ]
        : [[0, top + H * 0.05], [H * 0.06, top + H * 0.03], [H * 0.065, top - H * 0.01]].reverse(),
      kind === 'desk' ? 'brass' : 'chrome', { crease: 50 }
    );
  });
}
// Little balls of brass with a cross cut into them, on a strap when there are more than one
function jingles(k, H, brass, n, cord) {
  const r = n > 1 ? H * 0.3 : H * 0.42, step = r * 2.25;
  k.facing(onLid(k) ? { z: 'off', x: 'front' } : { z: 'off', y: 'up' }, () => {
    if (n > 1) {
      k.prism(rounded(step * n + r * 0.5, r * 1.3, r * 0.4), 0, H * 0.05, { stuff: 'hide', colour: cord }, { bevel: 0.4 });
      if (k.near) k.move(0, 0, H * 0.05, () => {
        for (const y of [-1, 1])
          k.line([[-step * n / 2, y * r * 0.52], [step * n / 2, y * r * 0.52]], 0.4, { stuff: 'silk', colour: '#e8d8a8' });
      });
    }
    for (let i = 0; i < n; i++) k.move((i - (n - 1) / 2) * step, 0, n > 1 ? H * 0.05 : 0, () => {
      k.lathe([[0, 0], [r * 0.42, 0], [r * 0.36, r * 0.1], [0, r * 0.12]], brass);
      k.joint('jingle', { kind: 'spring', stiff: 420, damp: 2.4, most: 30, gain: 1.2 }, () => {
        hoop(k, r * 0.18, r * 0.05, r * 0.16, brass, 6);
        k.move(0, 0, r * 1.22, () => {
          const line = (up) => Array.from({ length: 7 }, (_, j) => {
            const a = (PI / 2) * (up ? j / 6 : -1 + j / 6);
            return [r * cos(a), r * sin(a) + (up ? r * 0.03 : -r * 0.03)];
          });
          k.lathe(line(true), brass, { crease: 80, bevel: 0, n: k.fine(26, 14) });
          k.lathe(line(false), brass, { crease: 80, bevel: 0, n: k.fine(26, 14) });
          hoop(k, r * 1.01, r * 0.05, 0, brass, 6);
          // the cross, with a round hole at each end
          for (const t of [0, 90]) k.turned('z', t + 20, () => {
            k.pipe(Array.from({ length: 13 }, (_, j) => {
              const a = -0.95 + (1.9 * j) / 12;
              return [r * 0.968 * sin(a), 0, r * 0.03 + r * 0.968 * cos(a)];
            }), r * 0.045, 'black', { smooth: false, sides: 6, ends: 'none' });
            for (const x of [-1, 1])
              k.on(
                { at: [x * r * sin(0.95), 0, r * 0.03 + r * cos(0.95)], out: [x * sin(0.95), 0, cos(0.95)] },
                () => k.lathe(
                  [[0, r * 0.012], [r * 0.11, r * 0.004], [r * 0.12, -r * 0.03]].reverse(), 'black', { bevel: 0, n: 14 }
                )
              );
          });
        });
      });
    });
  });
}
// A figure on one leg, cast in two halves and painted by somebody in a hurry
function dancer(k, H) {
  const cream = { stuff: 'enamel', colour: '#f3e4d2' }, pink = { stuff: 'silk', colour: '#f2a7bd' };
  k.lathe([[0, 0], [H * 0.12, 0], [H * 0.11, H * 0.02], [0, H * 0.02]], 'brass');
  k.pipe([[0, 0, H * 0.02], [0, 0, H * 0.24], [0, 0, H * 0.45]], H * 0.024, cream, { sides: 8, size: (t) => 0.7 + 0.7 * t });
  k.pipe(
    [[0, 0, H * 0.44], [H * 0.1, 0, H * 0.35], [H * 0.02, 0, H * 0.24]], H * 0.026, cream,
    { sides: 8, size: (t) => 1.25 - 0.55 * t }
  );
  k.lathe(
    [
      [H * 0.03, H * 0.52], [H * 0.09, H * 0.47], [H * 0.2, H * 0.43], [H * 0.21, H * 0.42], [H * 0.1, H * 0.44],
      [H * 0.03, H * 0.43]
    ],
    pink, { crease: 60, bevel: 0 }
  );
  k.lathe(
    [
      [0, H * 0.43], [H * 0.045, H * 0.46], [H * 0.036, H * 0.53], [H * 0.055, H * 0.62], [H * 0.045, H * 0.66],
      [H * 0.016, H * 0.68], [H * 0.016, H * 0.72], [0, H * 0.72]
    ],
    pink, { crease: 70 }
  );
  k.ball(H * 0.05, [0, 0, H * 0.76], cream, { n: 14 });
  k.ball(H * 0.052, [0, -H * 0.008, H * 0.772], { stuff: 'lacquer', colour: '#3a2014' }, { n: 14 });
  k.ball(H * 0.026, [0, -H * 0.02, H * 0.83], { stuff: 'lacquer', colour: '#3a2014' }, { n: 10 });
  for (const x of [-1, 1])
    k.pipe(
      [
        [x * H * 0.045, 0, H * 0.64], [x * H * 0.15, H * 0.02, H * 0.74], [x * H * 0.09, H * 0.03, H * 0.9],
        [x * H * 0.02, H * 0.03, H * 0.94]
      ],
      H * 0.016, cream, { sides: 7, size: (t) => 1.2 - 0.5 * t }
    );
}
