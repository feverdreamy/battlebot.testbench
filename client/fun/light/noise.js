// What makes a sound, and what makes air visible. The sound itself is played by client/sound.js; here is what one sees.
import { clamp } from '../maker.js';

const { PI, cos, max, round, sin } = Math;

export const noise = {
  'clown-horn'(k, s) {
    const L = s.size, turns = clamp(round(s.takes.coils), 0, 3), wide = clamp(s.takes.mouth, 0.6, 1.6), [brass, bulb] = s.colours,
      gold = { stuff: 'gilt', colour: brass };
    k.facing(Math.abs(k.way.up?.[2] ?? 0) > 0.7 ? { z: 'up', x: 'front' } : { z: 'off', x: 'back' }, () => {
      const y = L * 0.17;
      for (const x of [-0.12, 0.1]) {
        k.rod(L * 0.022, 0, y, 'brass');
        k.on({ at: [x * L, 0, 0] }, () => {
          k.lathe([[0, 0], [L * 0.05, 0], [L * 0.04, 1.4], [0, 1.4]], 'brass');
          k.rod(L * 0.018, 0, y, 'brass');
        });
      }
      const a = [], coil = L * 0.085;
      const steps = max(8, 26 * turns);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, turn = 2 * PI * t * turns;
        a.push([-0.16 * L + 0.24 * L * t + coil * 0.5 * sin(turn), L * 0.03 * sin(turn * 0.5), y + coil * (1 - cos(turn))]);
      }
      k.pipe([[-0.3 * L, 0, y], [-0.2 * L, 0, y], ...a, [0.12 * L, 0, y], [0.2 * L, 0, y]], L * 0.026, gold);
      k.on({ at: [0.2 * L, 0, y], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        const bell = [
          [L * 0.026, 0], [L * 0.034, L * 0.08], [L * 0.055, L * 0.15], [L * 0.1, L * 0.21], [L * 0.165, L * 0.245],
          [L * 0.17, L * 0.25], [L * 0.162, L * 0.252], [L * 0.09, L * 0.222], [L * 0.045, L * 0.15], [L * 0.02, L * 0.06],
          [0, L * 0.05]
        ];
        k.lathe(bell.map(([x, z]) => [x * (1 + (wide - 1) * (x / (L * 0.17)) ** 0.6), z]), gold, { crease: 60, bevel: 0 });
      });
      k.on({ at: [-0.3 * L, 0, y], out: [-1, 0, 0], up: [0, 0, 1] }, () => {
        k.tube(L * 0.036, L * 0.02, -L * 0.03, L * 0.015, 'brass');
        k.lathe(
          [
            [0, 0], [L * 0.032, 0.5], [L * 0.036, L * 0.02], [L * 0.08, L * 0.07], [L * 0.098, L * 0.125], [L * 0.085, L * 0.18],
            [L * 0.045, L * 0.215], [0, L * 0.222]
          ],
          { stuff: 'rubbery', colour: bulb }, { crease: 80 }
        );
      });
      k.sound({ what: 'honk' });
    });
  },
  'smoke-tube'(k, s) {
    const L = s.size, r = L * 0.13, [smoke, shell] = s.colours, n = clamp(round(s.takes.tubes), 1, 4);
    k.facing(Math.abs(k.way.up?.[2] ?? 0) > 0.7 ? { z: 'up', x: 'front' } : { z: 'off', x: 'front' }, () => {
      for (let q = 0; q < n; q++) k.move(0, (q - (n - 1) / 2) * r * 2.6, 0, () => {
      for (const x of [-0.25, 0.2]) k.move(x * L, 0, 0, () => {
        k.block([-L * 0.03, -r * 1.25, 0], [L * 0.03, r * 1.25, 1.6], 'steel', { bevel: 0.3 });
        k.on({ at: [0, 0, r + 1.6], out: [1, 0, 0] }, () => k.tube(r * 1.14, r * 1.0, -L * 0.03, L * 0.03, 'steel'));
      });
      k.on({ at: [0, 0, r + 1.6], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        k.lathe(
          [
            [0, -L * 0.45], [r * 0.7, -L * 0.45], [r, -L * 0.4], [r, L * 0.28], [r * 0.62, L * 0.38], [r * 0.62, L * 0.5],
            [r * 0.48, L * 0.5], [r * 0.46, L * 0.42], [0, L * 0.42]
          ],
          ['anodised', shell], { crease: 30 }
        );
        k.rod(r * 0.4, L * 0.421, L * 0.425, { ...k.lit('#ff5a1a'), shade: 0.4 });
        k.puff(
          { what: 'smoke', colour: smoke, rate: 15 / n, size: L * 0.16, speed: 0.42, life: 2, every: s.takes.every },
          { at: [0, 0, L * 0.52], out: [0, 0, 1] }
        );
      });
    }); });
  },
  'bubble-machine'(k, s) {
    const w = s.size, h = w * 0.72, d = w * 0.5, [shell, trim] = s.colours;
    k.facing(Math.abs(k.way.up?.[2] ?? 0) > 0.7 ? { y: 'up', z: 'front' } : { y: 'up', z: 'off' }, () => {
      k.block([-w / 2, 0, -d / 2], [w / 2, h * 0.52, d / 2], ['gloss', shell], { bevel: w * 0.05 });
      k.on({ at: [0, h * 0.62, -d * 0.1], out: [0, 0, 1] }, () => k.tube(h * 0.36, h * 0.3, -d * 0.22, d * 0.2, ['gloss', shell]));
      k.joint('wheel', {
        kind: 'spin', speed: 0.35, always: true, at: [0, h * 0.62, d * 0.18], axis: [0, 0, 1]
      }, () => k.on({ at: [0, h * 0.62, d * 0.18], out: [0, 0, 1] }, () => {
        k.rod(h * 0.05, -2, 3, ['plastic', trim]);
        k.around(8, () => {
          k.move(h * 0.23, 0, 0, () => k.tube(h * 0.075, h * 0.055, -1, 1, ['plastic', trim], { n: k.fine(18, 10) }));
          k.block([h * 0.04, -1, -0.8], [h * 0.16, 1, 0.8], ['plastic', trim]);
        });
      }));
      k.puff(
        {
          what: 'bubbles', rate: clamp(s.takes.many, 1, 40), size: w * 0.11
            * clamp(s.takes.big, 0.4, 2.5), speed: 0.5, life: 5, name: 'main'
        },
        { at: [0, h * 0.75, d * 0.3], out: [0, 0.5, 1] }
      );
      k.rod(0.01, 0, 0.01, k.lit('#000000'));
    });
  },
};
