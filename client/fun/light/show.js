// What puts on a show: confetti, cold sparks, steam, ribbons in the wind, a laser that turns its head, a jaw, a halo.
import { tintBytes } from '../../parts/stuff.js';
import { blend, circle, clamp, hash, mix } from '../maker.js';
import { allen, beam, bowl, glow, hoop, lens, onLid, rounded, screw, star, upright } from './bits.js';

const { PI, abs, cos, max, min, round, sin, sqrt } = Math;

// Down the length of something that points off a wall or up and forward from a lid
const aimed = (k, tilt, draw) => k.facing(
  onLid(k) ? { z: 'up', y: 'front' } : { z: 'off', y: 'up' }, () => k.turned('x', -tilt, draw)
);

export const show = {
  // Card, foil, a spring that is under tension until somebody says "fire"
  'confetti-cannon'(k, s) {
    const L = s.size, { tubes, pattern, aim } = s.takes, n = min(5, max(1, round(tubes))), R = min(L * 0.13, (L * 0.6) / n),
      [a, b, c = a] = s.colours, step = R * 2.24, d = R * 1.2;
    k.block(
      [-(step * n) / 2 - R * 0.2, -R * 1.25, 0], [(step * n) / 2 + R * 0.2, R * 1.25, 2], 'aluminium', { bevel: 0.4, corner: 3 }
    );
    for (const x of [-1, 1])
      for (const y of [-1, 1]) k.move(x * ((step * n) / 2 - R * 0.05), y * R * 0.95, 2, () => screw(k, min(2.6, R * 0.16)));
    for (let i = 0; i < n; i++) k.move((i - (n - 1) / 2) * step, 0, 1.6, () => {
      k.block([-R * 0.5, -R * 0.24, 0], [R * 0.5, R * 0.24, d * 0.7], 'black-oxide', { bevel: 0.3 });
      k.move(0, 0, R * 0.55, () => aimed(k, aim, () => {
        const long = L * (1 - 0.13 * (n > 1 ? abs(i - (n - 1) / 2) / n : 0)) - R,
          card = pattern === 'plain' ? { stuff: 'card', colour: a, gloss: 0.5 } : { stuff: 'card', colour: a, gloss: 0.5 },
          wall = R * 0.93;
        k.lathe(
          [[0, 0], [R * 1.02, 0], [R * 1.05, R * 0.1], [R * 1.05, R * 0.7], [R * 0.98, R * 0.8], [0, R * 0.8]], 'black',
          { bevel: 0.4 }
        );
        k.around(12, () => k.block([R * 1.0, -R * 0.05, R * 0.14], [R * 1.09, R * 0.05, R * 0.66], 'black', { bevel: 0.2 }));
        k.lathe([[wall, R * 0.7], [R, R * 0.7], [R, long], [wall, long]], card, { closed: true, bevel: 0.3 });
        wrap(k, pattern, R, R * 0.8, long, b, c, i);
        // foil over the mouth, with a cross cut into it so that it tears where it should
        k.lathe(
          [
            [R * 1.03, long - R * 0.32], [R * 1.035, long + 0.2], [R * 0.95, long + 0.45], [R * 0.5, long + R * 0.03],
            [0, long + R * 0.05]
          ],
          { stuff: 'foil', colour: c }, { crease: 60, bevel: 0 }
        );
        if (k.near)
          for (let q = 0; q < 26; q++)
            k.turned(
              'z', (360 * q) / 26,
              () => k.pipe(
                [[R * 1.045, 0, long - R * 0.33], [R * 1.05, 0, long]], R * 0.025, { stuff: 'foil', colour: c }, { sides: 4 }
              )
            );
        for (const t of [45, 135])
          k.turned('z', t, () => k.block([-R * 0.62, -0.18, long], [R * 0.62, 0.18, long + R * 0.075], 'black', { bevel: 0 }));
        k.tube(R * 1.07, R, long - R * 0.42, long - R * 0.3, { stuff: 'silk', colour: b });
        k.puff(
          { what: 'confetti', colour: s.colours, size: max(2.6, R * 0.16), speed: 2.6, life: 5, fire: round(90 / n), once: true },
          { at: [0, 0, long + 2], out: [0, 0, 1] }
        );
      }));
    });
  },

  // Fine metal dust, warmed to 400 °C and blown out. One can hold a hand in it
  'cold-spark'(k, s) {
    const S = s.size, { nozzles, high, case: how } = s.takes, n = min(5, max(1, round(nozzles))),
      [spark, shell = '#1b1c20'] = s.colours, W = n > 1 ? S : S * 0.62, D = S * 0.52, H = S * 0.5,
      pen = how === 'chrome' ? 'chrome' : how === 'wood' ? { stuff: 'lacquer', colour: '#5a2f18' }
        : { stuff: 'powder', colour: shell },
      r = min(S * 0.1, (W / n) * 0.36);
    k.facing(onLid(k) ? { z: 'up', y: 'back' } : { z: 'off', y: 'up' }, () => {
      k.block([-W / 2, -D / 2, 1.2], [W / 2, D / 2, H], pen, { bevel: S * 0.02, corner: S * 0.04 });
      for (const x of [-1, 1])
        for (const y of [-1, 1]) k.move(x * W * 0.38, y * D * 0.36, 0, () => k.rod(S * 0.045, 0, 1.4, 'rubber'));
      // slots at its sides, a small display and a button in front
      if (k.near)
        for (const y of [-1, 1])
          for (let i = 0; i < 6; i++)
            k.move(
              (i - 2.5) * W * 0.11, (y * D) / 2, H * 0.5,
              () => k.block([-W * 0.025, -0.15, -H * 0.24], [W * 0.025, 0.15, H * 0.2], 'black', { bevel: 0 })
            );
      k.on({ at: [0, -D / 2, H * 0.84], out: [0, -1, 0], up: [0, 0, 1] }, () => {
        k.block([-W * 0.13, -H * 0.06, 0], [W * 0.13, H * 0.06, 0.4], 'black', { bevel: 0.1 });
        k.text('COLD', { ...glow(spark, 0.5) }, { size: H * 0.075, z: 0.42 });
      });
      for (let i = 0; i < n; i++) k.move((i - (n - 1) / 2) * (W / n), 0, H, () => {
        k.lathe(
          [
            [r * 1.6, 0], [r * 1.5, r * 0.3], [r * 1.05, r * 0.5], [r * 1.0, r * 1.0], [r * 0.72, r * 1.0], [r * 0.66, -r * 0.1],
            [0, -r * 0.1]
          ],
          'stainless', { crease: 40, bevel: 0.2 }
        );
        k.rod(r * 0.66, -r * 0.05, r * 0.1, glow('#ff7a2a', 0.3, `run${i}!flicker`), { bevel: 0 });
        k.around(6, () => k.move(r * 1.28, 0, r * 0.4, () => allen(k, r * 0.14, 'black-oxide', r * 0.1)));
        const fan = n > 1 ? (i - (n - 1) / 2) * 0.22 : 0;
        k.puff(
          {
            what: 'sparks', colour: [spark, '#ffffff', spark], rate: round(260 / n), size: 2.6, speed: 1.05 + 0.95
              * clamp(high), life: 0.3 + 0.2 * clamp(high)
          },
          { at: [0, 0, r], out: [fan, 0, 1] }
        );
        beam(
          k,
          { at: [0, 0, r * 2.6], colour: spark, power: 0.7 / n, halo: 0.12, size: r * 2.4, name: `run${i}!flicker`, spread: 'all' }
        );
      });
    });
  },

  // Boiler makers' brass. The gap under the bell makes the note
  'steam-whistle'(k, s) {
    const H = s.size, { pipes, valve, dome } = s.takes, n = min(5, max(1, round(pipes))), [brass, grip = '#6a1410'] = s.colours,
      metal = { stuff: 'gilt', colour: brass }, r = H * (n > 1 ? 0.075 : 0.12);
    upright(k, () => {
      const base = H * 0.36;
      k.lathe(
        [[0, 0], [H * 0.17, 0], [H * 0.17, H * 0.03], [H * 0.1, H * 0.06], [H * 0.07, H * 0.1], [H * 0.07, H * 0.15], [0, H * 0.15]],
        metal, { bevel: 0.4, crease: 40 }
      );
      k.around(6, () => k.move(H * 0.137, 0, H * 0.034, () => allen(k, H * 0.014, 'steel', H * 0.016)));
      k.prism(circle(H * 0.095, 6), H * 0.15, H * 0.2, metal, { bevel: H * 0.008 });
      k.rod(H * 0.055, H * 0.18, base, metal);
      // the cock with its lever
      k.on({ at: [0, 0, H * 0.27], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        k.lathe(
          [[0, -H * 0.1], [H * 0.045, -H * 0.1], [H * 0.05, -H * 0.05], [H * 0.05, H * 0.06], [H * 0.035, H * 0.09], [0, H * 0.09]],
          metal, { bevel: 0.3 }
        );
        const turn = valve === 'pull' ? 8 : 62;
        if (valve === 'wheel') k.move(0, 0, H * 0.13, () => {
          hoop(k, H * 0.085, H * 0.013, 0, { stuff: 'enamel', colour: grip }, 8);
          k.rod(H * 0.016, -H * 0.05, H * 0.02, 'steel');
          k.around(
            4,
            () => k.block(
              [0, -H * 0.009, -H * 0.007], [H * 0.08, H * 0.009, H * 0.007], { stuff: 'enamel', colour: grip }, { bevel: 0.2 }
            )
          );
        });
        else k.move(0, 0, H * 0.1, () => k.turned('z', turn, () => {
          k.block([-H * 0.02, -H * 0.025, -H * 0.012], [H * 0.018, H * 0.2, H * 0.012], metal, { bevel: 0.3, corner: H * 0.012 });
          k.on(
            { at: [0, H * 0.19, 0], out: [0, 1, 0] },
            () => k.lathe(
              [[0, 0], [H * 0.02, 0], [H * 0.03, H * 0.04], [H * 0.024, H * 0.1], [0, H * 0.11]],
              { stuff: 'lacquer', colour: grip }, { crease: 60 }
            )
          );
          if (valve === 'pull') {
            k.pipe(
              [[0, H * 0.17, H * 0.02], [H * 0.02, H * 0.02, H * 0.05], [H * 0.01, -H * 0.18, H * 0.04]], H * 0.007,
              { stuff: 'cloth', colour: '#e0d2ae', pattern: 'braid', pitch: 1 }, { sides: 6 }
            );
            k.on(
              { at: [H * 0.01, -H * 0.18, H * 0.04], out: [0, -1, 0] },
              () => k.lathe(
                [[0, 0], [H * 0.022, H * 0.01], [H * 0.022, H * 0.05], [0, H * 0.06]], { stuff: 'lacquer', colour: grip },
                { crease: 60 }
              )
            );
          }
        }));
      });
      const spots = n === 1 ? [[0, 0]] : Array.from(
        { length: n }, (_, i) => [H * 0.115 * cos((2 * PI * i) / n + 0.5), H * 0.115 * sin((2 * PI * i) / n + 0.5)]
      );
      if (n > 1)
        k.lathe(
          [[0, base - H * 0.03], [H * 0.13, base - H * 0.02], [H * 0.195, base], [H * 0.195, base + H * 0.03], [0, base + H * 0.03]],
          metal, { bevel: 0.4, crease: 40 }
        );
      spots.forEach(([x, y], i) => k.move(x, y, base + (n > 1 ? H * 0.03 : 0), () => {
        const long = (H - base - (n > 1 ? H * 0.03 : 0)) * (n > 1 ? 1 - 0.14 * i : 1), cup = r * 1.02;
        k.lathe(
          [[0, 0], [cup, 0], [cup, r * 0.62], [cup * 0.93, r * 0.62], [cup * 0.9, r * 0.5], [0, r * 0.5]], metal, { bevel: 0.2 }
        );
        k.rod(r * 0.13, r * 0.4, long, 'steel');
        const b0 = r * 1.15, b1 = long - r * (dome === 'ball' ? 1.0 : 0.7),
          top = dome === 'flat' ? [[r, b1], [r * 0.96, b1 + r * 0.1], [0, b1 + r * 0.12]] : dome === 'ball'
            ? [
              [r, b1], [r * 1.06, b1 + r * 0.06], [r * 0.5, b1 + r * 0.3], [r * 0.24, b1 + r * 0.4], [r * 0.4, b1 + r * 0.62],
              [r * 0.2, b1 + r * 0.9], [0, b1 + r * 0.98]
            ]
            : [[r, b1], ...bowl(r, r * 0.6, b1, 8).slice(1)];
        k.lathe([[r * 0.88, b0 + r * 0.3], [r * 0.9, b0], [r * 0.985, b0 + r * 0.12], ...top], metal, { crease: 40, bevel: 0 });
        for (const q of [0.12, 0.88]) hoop(k, r * 1.0, r * 0.05, mix(b0, b1, q), metal, 6);
        if (dome !== 'ball')
          k.lathe(
            [[0, long - r * 0.1], [r * 0.22, long - r * 0.12], [r * 0.2, long + r * 0.14], [0, long + r * 0.2]], 'steel',
            { n: 6, crease: 20 }
          );
        k.puff(
          { what: 'smoke', colour: '#eef1f3', rate: 16 / sqrt(n), size: r * 1.5, speed: 0.55, life: 1.1, every: 3.2 },
          { at: [0, 0, r * 0.9], out: [i % 2 ? 0.7 : -0.7, 0.35, 0.7] }
        );
      }));
      k.sound({ what: 'whistle' });
    });
  },

  // A fan, five warm lamps, and silk that has no idea it is not fire
  'fan-streamers'(k, s) {
    const S = s.size, { ribbons, cut, base, long } = s.takes, n = min(14, max(2, round(ribbons))), [hot, warm] = s.colours,
      R = S * 0.42, high = S * long,
      pot = base === 'brazier' ? ['cast-iron'] : base === 'copper' ? ['copper'] : [{ stuff: 'powder', colour: '#1b1c20' }];
    upright(k, () => {
      if (base === 'brazier') {
        k.lathe(
          [
            [0, S * 0.08], [R * 0.6, S * 0.1], [R * 1.02, S * 0.26], [R * 1.08, S * 0.3], [R * 0.98, S * 0.3], [R * 0.9, S * 0.24],
            [0, S * 0.13]
          ],
          pot[0], { crease: 40 }
        );
        k.around(3, () => {
          k.pipe(
            [[R * 0.62, 0, S * 0.14], [R * 0.9, 0, S * 0.04], [R * 0.84, 0, 0.8]], S * 0.022, pot[0], { sides: 8, ends: 'round' }
          );
        }, { from: 30 });
        if (k.near) k.around(12, () => k.ball(S * 0.016, [R * 1.05, 0, S * 0.28], pot[0], { n: 8 }));
      } else {
        k.lathe(
          [
            [0, 0], [R * 0.96, 0], [R, S * 0.02], [R, S * 0.22], [R * 1.05, S * 0.24], [R * 1.05, S * 0.29], [R * 0.92, S * 0.29],
            [R * 0.9, S * 0.2], [0, S * 0.16]
          ],
          pot[0], { crease: 40, bevel: 0.4 }
        );
        if (k.near)
          k.around(
            14,
            () => k.on(
              { at: [R, 0, S * 0.11], out: [1, 0, 0], up: [0, 0, 1] },
              () => k.prism(rounded(S * 0.022, S * 0.11, S * 0.01), -0.1, 0.12, 'black', { bevel: 0 })
            )
          );
      }
      // the fan under a grille
      k.joint('fan', { kind: 'spin', speed: 3.2, on: true, words: { on: true, off: false }, axis: [0, 0, 1] }, () => {
        k.rod(R * 0.16, S * 0.15, S * 0.21, 'black');
        k.around(
          5,
          () => k.turned(
            'x', 26,
            () => k.block(
              [R * 0.12, -R * 0.13, S * 0.17], [R * 0.78, R * 0.13, S * 0.18], ['plastic', '#2a2c31'], { bevel: 0, corner: 3 }
            )
          )
        );
      });
      for (const q of [0.25, 0.5, 0.75]) hoop(k, R * q, S * 0.007, S * 0.25, 'steel', 5);
      k.around(6, () => k.pipe([[R * 0.1, 0, S * 0.25], [R * 0.9, 0, S * 0.25]], S * 0.007, 'steel', { sides: 5 }));
      k.around(5, (i) => k.move(R * 0.62, 0, S * 0.235, () => {
        k.lathe(
          [[0, 0], [R * 0.13, 0], [R * 0.13, S * 0.02], [0, S * 0.035]], glow(i % 2 ? hot : warm, 0.5, `run${i}!flicker`),
          { crease: 70, bevel: 0 }
        );
        beam(
          k,
          {
            at: [0, 0, S * 0.12], colour: i % 2 ? hot
              : warm, power: 0.4, halo: 0.05, size: S * 0.26, name: `run${i}!flicker`, spread: 'all'
          }
        );
      }));
      // all the ribbons are one cloth with gaps, wound round the hole twice
      const each = cut === 'streamer' ? 2 : 3, nx = n * (each + 1) - 1, ny = k.fine(12, 7),
        [h, w] = [tintBytes(hot), tintBytes(warm)];
      const held = Array.from({ length: nx + 1 }, (_, i) => [i, 0]), points = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const q = Math.floor(i / (each + 1)), u = (i % (each + 1)) / each - 0.5, t = j / ny, a = (q * 2.39996) % (2 * PI),
          r0 = R * (0.18 + 0.6 * sqrt((q + 0.5) / n)), tall = high * (0.62 + 0.38 * hash(q * 7)),
          wide = R * {
            flame: 0.62 * (1 - t ** 1.6) + 0.02, streamer: 0.17, tongue: 0.5 * (1 - 0.45 * t)
          }[cut], sway = R * 0.22 * sin(q * 2 + t * 5) * t, rr = r0 * (1 - 0.35 * t);
        points.push(
          [rr * cos(a) - sin(a) * u * wide + cos(a) * sway, rr * sin(a) + cos(a) * u * wide + sin(a) * sway, S * 0.26 + tall * t]
        );
      }
      k.cloth({
        nx, ny, held, strips: each + 1, fan: 14, heavy: 0.12, stiff: 0.55, size: [40, high], rests: false,
        stuff: { stuff: 'silk', colour: hot, gloss: 0.3 },
        dye: (i, j) => {
          const t = clamp((j + 0.5) / ny * 1.15 - 0.05 + 0.1 * (hash(i) - 0.5));
          return w.map((x, c) => round(mix(x, h[c], t)));
        }
      }, { points, way: [0, 0, 1] });
    });
  },

  // Two axes and a tube. It never gets bored of the other robot
  'laser-turret'(k, s) {
    const S = s.size, { beams, shape, sweep, base } = s.takes, n = min(4, max(1, round(beams))),
      [colour, shell = '#1c1d22'] = s.colours, body = { stuff: 'anodised', colour: shell }, r = S * 0.2;
    k.facing(onLid(k) ? { z: 'off', y: 'front' } : { z: 'off', y: 'up' }, () => {
      const R = S * 0.32;
      if (base === 'tripod') {
        k.around(3, () => {
          k.pipe([[R * 0.3, 0, S * 0.3], [R * 1.1, 0, S * 0.02]], S * 0.022, body, { sides: 8 });
          k.move(R * 1.1, 0, 0, () => k.lathe([[0, 0], [S * 0.05, 0], [S * 0.045, S * 0.02], [0, S * 0.03]], 'rubber'));
        }, { from: 90 });
        k.lathe([[0, S * 0.22], [R * 0.42, S * 0.22], [R * 0.46, S * 0.32], [0, S * 0.32]], body);
      }
      else {
        k.lathe(
          [[0, 0], [R, 0], [R, S * 0.04], [R * 0.9, S * 0.06], [R * 0.86, S * 0.26], [R * 0.78, S * 0.3], [0, S * 0.3]], body,
          { bevel: 0.4 }
        );
        k.around(6, () => k.move(R * 0.94, 0, S * 0.035, () => allen(k, S * 0.016)));
        if (base === 'tower')
          for (let i = 0; i < 4; i++)
            k.tube(R * 0.92, R * 0.84, S * (0.09 + i * 0.04), S * (0.11 + i * 0.04), ['anodised', colour]);
      }
      k.joint('head', {
        kind: 'tick', axis: [0, 0, 1], range: [-sweep / 2, sweep / 2], rate: 14 / max(20, sweep), rest: 0.5, on: true,
        words: { sweep: true, on: true, calm: true, off: false }
      }, () => {
        k.rod(R * 0.62, S * 0.3, S * 0.345, 'steel');
        const cz = S * 0.62, cy = 0, w = r * (n > 1 ? 1.5 : 1.05);
        for (const x of [-1, 1]) {
          k.on(
            { at: [x * w, 0, S * 0.52], out: [1, 0, 0], up: [0, 0, 1] },
            () => k.prism(rounded(S * 0.15, S * 0.4, S * 0.06), -S * 0.02, S * 0.02, body, { bevel: 0.3 })
          );
          k.on({ at: [x * (w + S * 0.02), cy, cz], out: [x, 0, 0] }, () => {
            k.rod(S * 0.05, 0, S * 0.03, 'aluminium');
            k.move(0, 0, S * 0.03, () => screw(k, S * 0.032));
          });
        }
        k.block([-w, -S * 0.075, S * 0.34], [w, S * 0.075, S * 0.38], body, { bevel: 0.3 });
        k.joint('nod', {
          kind: 'tick', at: [0, cy, cz], axis: [1, 0, 0], range: [5, -11], rate: 9.3 / max(20, sweep), rest: 0.4, on: true,
          words: { sweep: true, on: true, calm: true, off: false }
        }, () => k.on({ at: [0, cy, cz], out: [0, 1, 0], up: [0, 0, 1] }, () => {
          const long = S * 0.36, many = n > 1, bore = many ? r * 0.36 : r * 0.5;
          k.lathe(
            [
              [0, -long * 0.9], [r * 0.7, -long * 0.9], [r, -long * 0.72], [r, long * 0.72], [r * 0.9, long * 0.84],
              [0, long * 0.84]
            ],
            body, { bevel: 0.4 }
          );
          for (let i = 0; i < 6; i++)
            k.tube(
              r * 1.06, r * 0.98, -long * (0.62 - i * 0.09), -long * (0.57 - i * 0.09), body, { bevel: 0.15, n: k.fine(32, 16) }
            );
          k.pipe(
            [[0, -r * 0.4, -long * 0.88], [0, -r * 0.8, -long * 1.12], [w * 0.4, -r * 1.3, -long * 0.8]], S * 0.018,
            ['rubbery', '#121316'], { sides: 7 }
          );
          for (let i = 0; i < n; i++) {
            const a = (2 * PI * i) / n + PI / 2, q = many ? r * 0.55 : 0;
            k.move(q * cos(a), q * sin(a), long * 0.84, () => {
            k.lathe(
              [
                [bore * 0.7, 0], [bore, 0], [bore, long * 0.2], [bore * 0.72, long * 0.2], [bore * 0.6, long * 0.05],
                [0, long * 0.05]
              ],
              'brass', { bevel: 0.2, crease: 40 }
            );
            k.lathe(
              bowl(bore * 0.7, bore * 0.3, long * 0.09, 6), lens(blend(colour, '#ffffff', 0.4), 0.3), { crease: 80, bevel: 0 }
            );
            k.rod(bore * 0.3, long * 0.05, long * 0.07, glow(colour, 0.9), { bevel: 0 });
            k.laser(
              { shape, colour, spread: shape === 'dot' ? 0 : 34, dots: 26 },
              { at: [0, 0, long * 0.22], out: [many ? 0.05 * cos(a) : 0, many ? 0.05 * sin(a) : 0, 1], up: [0, 1, 0] }
            );
          }); }
          k.lamp({ at: [0, 0, long * 1.2], colour, power: 0.16, size: r, spread: 70 });
        }));
      });
    });
  },
};

// What is printed on a card tube
function wrap(k, pattern, R, from, to, b, c, seed) {
  const ink = { stuff: 'gloss', colour: b }, r = R * 1.004, m = k.fine(30, 14);
  if (pattern === 'spiral') for (let q = 0; q < 3; q++) k.sweep(Array.from({ length: m + 1 }, (_, i) => {
    const t = i / m, a = t * 2 * PI * ((to - from) / (R * 6)) + (q * 2 * PI) / 3;
    return [r * cos(a), r * sin(a), mix(from + R * 0.35, to - R * 0.7, t)];
  }), [[-0.12, -R * 0.24], [0.12, -R * 0.24], [0.12, R * 0.24], [-0.12, R * 0.24]], q % 2 ? { stuff: 'gloss', colour: c }
    : ink, { up: [0, 0, 1], smooth: false, ends: 'none' });
  else if (pattern === 'stripes') for (let i = 0; i < 9; i++) k.lathe(
    [[r, 0], [r, 1]].map(([x, t]) => [x, from + ((to - R * 0.4 - from) * (i + 0.25 + t * 0.5)) / 9]),
    i % 2 ? { stuff: 'gloss', colour: c } : ink, { bevel: 0 }
  );
  else if (pattern === 'dots' || pattern === 'stars') for (let i = 0; i < 26; i++) {
    const a = i * 2.39996 + seed, z = mix(from + R * 0.3, to - R * 0.7, (i + 0.5) / 26), q = R * 0.17;
    k.on(
      { at: [r * cos(a), r * sin(a), z], out: [cos(a), sin(a), 0], up: [0, 0, 1] },
      () => k.sheet(
        pattern === 'dots' ? circle(q, 16) : star(5, q * 1.4, q * 0.6, 18), i % 2 ? { stuff: 'gloss', colour: c } : ink,
        { thick: 0.12, fine: R * 0.12, bend: (x) => sqrt(max(0, r * r - x * x)) - r }
      )
    );
  }
}
