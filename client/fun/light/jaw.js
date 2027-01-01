// A jaw on a servo that snaps, chews and talks, and a ring of light over whoever deserves it.
import { blend, clamp, hash, mix } from '../maker.js';
import { ahead, allen, bolt, glow, hoop, onLid, rounded, screw, skin, star } from './bits.js';

const { PI, abs, cos, max, min, round, sign, sin, sqrt } = Math;

// Plan of a mouth from above: a in −90° … 90° → [x, z]. deep: how far it sticks out, in widths
const PLAN = {
  human: { deep: 0.62, high: 0.3, at: (a) => [0.5 * sign(a) * abs(sin(a)) ** 0.75, abs(cos(a)) ** 0.8] },
  crocodile: { deep: 1.15, high: 0.2, at: (a) => {
    const z = abs(cos(a)) ** 0.62;
    return [sign(a) * (0.5 - 0.24 * z) * abs(sin(a)) ** 0.42 * (1 + 0.16 * Math.exp(-(((z - 0.86) / 0.12) ** 2))), z];
  } },
  robot: { deep: 0.62, high: 0.26, at: (a) => {
    const c = cos(a), s = sin(a), q = max(abs(s) / 0.5, abs(c), (0.28 * abs(s) + 0.16 * abs(c)) / 0.2552);
    return [s / q, c / q];
  } },
  bones: { deep: 0.66, high: 0.17, at: (a) => [0.48 * sign(a) * abs(sin(a)) ** 0.9, abs(cos(a)) ** 0.75] },
};

export const jaws = {
  'moving-jaw'(k, s) {
    const W = s.size, { kind, tongue, under, open } = s.takes, n = min(40, max(3, round(s.takes.teeth))),
      [ivory, throat, colour] = s.colours, plan = PLAN[kind], D = W * plan.deep, H = W * plan.high,
      skin_ = kind === 'robot' ? { stuff: 'powder', colour } : kind === 'bones'
        ? { stuff: 'tooth', colour: blend(ivory, '#b08a4a', 0.25) }
        : { stuff: 'rubbery', colour, gloss: kind === 'human' ? -0.1 : -0.35 };
    const half = (up, long) => {
      const m = k.fine(40, 20), rows = k.fine(9, 5), D2 = D * long, h = H * (up ? 0.9 : 1), P = (t, q = 1) => {
        const [x, z] = plan.at((t - 0.5) * PI * 0.999);
        return [x * W * q, z * D2];
      };
      const line = (y, inn = 0) => Array.from({ length: m + 1 }, (_, i) => {
        const [x, z] = P(i / m);
        return [x * (1 - inn * 2), y, z * (1 - inn * (W / D2) * 1.1)];
      });
      if (kind === 'robot') {
        // bent sheet with bolts, open at the back
        const out = [[-W / 2, 0], [-W / 2, D2 * 0.72], [-W * 0.34, D2], [W * 0.34, D2], [W / 2, D2 * 0.72], [W / 2, 0]].reverse(),
          inner = out.map(([x, z]) => [x * 0.9, z * 0.93]);
        k.on({ at: [0, 0, 0], out: [0, -1, 0], up: [0, 0, 1] }, () => {
          k.prism(out.map(([x, z]) => [-x, z]), h * 0.8, h * 0.86, skin_, { bevel: 0.4 });
          k.prism([out.map(([x, z]) => [-x, z]), inner.map(([x, z]) => [-x, z])], 0, h * 0.82, skin_, { bevel: 0.6 });
          k.prism(inner.map(([x, z]) => [-x, z]), h * 0.5, h * 0.55, { stuff: 'paint', colour: throat }, { bevel: 0 });
          for (const x of [-1, 1])
            for (const q of [0.2, 0.55])
              k.on({ at: [x * W / 2, D2 * q, h * 0.42], out: [x, 0, 0] }, () => bolt(k, W * 0.02, 'zinc'));
          for (const x of [-0.24, 0, 0.24]) k.on({ at: [x * W, D2, h * 0.52], out: [0, 1, 0] }, () => bolt(k, W * 0.018, 'zinc'));
        });
      } else {
        // outside: from the lip round under the chin
        const bowl = (inn, deep, back) => Array.from({ length: rows + 1 }, (_, j) => {
          const v = (back ? rows - j : j) / rows, q = cos((v * PI) / 2) ** 0.55;
          return Array.from({ length: m + 1 }, (_, i) => {
            const [x, z] = P(i / m);
            return [
              x * (1 - inn) * q, -deep * sin((v * PI) / 2) * (kind === 'bones' ? 1 : 0.8 + 0.2 * (z / D2)),
              z * (1 - inn * 0.8) * (0.62 + 0.38 * q)
            ];
          });
        });
        const warts = kind === 'crocodile' && k.near;
        if (kind === 'bones') {
          // a thin arch of bone, not a bowl
          const arch = (y) => line(y).map(([x, a, z]) => [x * 0.93, a, z * 0.95]);
          k.sweep(
            arch(-h * 0.5),
            [
              [-W * 0.045, -h * 0.5], [W * 0.05, -h * 0.4], [W * 0.055, h * 0.1], [W * 0.035, h * 0.45], [-W * 0.03, h * 0.45],
              [-W * 0.05, 0]
            ],
            skin_, { up: [0, 1, 0], smooth: false, corner: W * 0.02, crease: 70, ends: 'round' }
          );
        } else {
          skin(k, bowl(0, h, true), skin_);
          skin(k, bowl(0.1, h * 0.5, false), { stuff: 'gum', colour: throat });
          k.pipe(
            line(0, 0.012), W * (kind === 'human' ? 0.036 : 0.026),
            kind === 'human' ? { stuff: 'gum', colour: blend(throat, '#ff8a80', 0.45) } : skin_,
            { smooth: false, sides: k.fine(10, 6), ends: 'round' }
          );
          if (warts) for (let i = 0; i < 46; i++) {
            const t = 0.06 + 0.88 * hash(i * 3), v = 0.16 + 0.55 * hash(i * 7), q = cos((v * PI) / 2) ** 0.55, [x, z] = P(t),
              at = [x * q, -h * sin((v * PI) / 2) * (0.8 + 0.2 * z / D2), z * (0.62 + 0.38 * q)], l = Math.hypot(...at) || 1;
            k.on(
              { at, out: [at[0] / l, at[1] / l - 0.4, 0.3 * (z / D2)] },
              () => k.lathe(
                [[0, W * 0.012], [W * 0.013, W * 0.004], [W * 0.018, -W * 0.004]].reverse(),
                { stuff: 'rubbery', colour: blend(colour, i % 2 ? '#10240c' : '#e2f0b0', 0.16), gloss: -0.3 },
                { crease: 80, bevel: 0, n: 8 }
              )
            );
          }
          k.pipe(
            line(-h * 0.03, 0.055), W * 0.03, { stuff: 'gum', colour: blend(throat, '#e88a92', 0.35) },
            { smooth: false, sides: 8, ends: 'round' }
          );
        }
        if (up && kind === 'crocodile')
          for (const x of [-1, 1]) k.on({ at: [x * W * 0.09, -h * 0.98, D2 * 0.8], out: [0, -1, 0.25] }, () => {
          k.scaled(
            1, 1.3, 1,
            () => k.lathe(
              [[0, 0], [W * 0.022, W * 0.004], [W * 0.034, W * 0.022], [W * 0.05, W * 0.01], [W * 0.06, -W * 0.02]].reverse(),
              skin_, { crease: 80, bevel: 0 }
            )
          );
          k.rod(W * 0.02, 0, W * 0.006, 'black', { bevel: 0 });
        });
      }
      // the teeth, one by one, no two quite alike
      const count = up ? n : max(2, n - 1), inn = kind === 'robot' ? 0.94 : 0.89,
        lip = Array.from({ length: 121 }, (_, i) => P(i / 120)), far = [0];
      for (let i = 1; i < lip.length; i++) far.push(far[i - 1] + Math.hypot(lip[i][0] - lip[i - 1][0], lip[i][1] - lip[i - 1][1]));
      const whole = far.at(-1), w = (whole * 0.84) / count;
      for (let i = 0; i < count; i++) {
        const want = whole * (0.08 + (0.84 * (i + 0.5)) / count), q = max(1, min(119, far.findIndex((f) => f >= want))),
          [x, z] = lip[q], [ax, az] = lip[q - 1], [bx, bz] = lip[q + 1],
          front = clamp(z / D2) ** 0.5, near = (g) => lip[max(0, min(120, far.findIndex((f) => f >= want + g)))], straight = kind !== 'robot'
            || Math.hypot(near(w / 2)[0] - near(-w / 2)[0], near(w / 2)[1] - near(-w / 2)[1]) > w * 0.93,
            r = hash(i * 5 + (up ? 1 : 0)), shade = blend(ivory, '#c9a25e', 0.1 + 0.2 * r);
        if (straight)
          k.on({ at: [x * inn, -W * 0.006, z * inn * (kind === 'robot' ? 1 : 0.99)], out: [0, 1, 0], up: [az - bz, 0, bx - ax] },
            () => k.turned('z', (r - 0.5) * 8, () => {
          if (kind === 'human' || kind === 'bones') {
            const tall = min(W * 0.1, w * 1.25) * (0.85 + 0.2 * front) * (kind === 'bones' ? 1.35 : 1),
              tw = w * (kind === 'bones' ? 0.78 : 0.94) * (0.86 + 0.14 * front), th = min(w * 0.6, W * 0.05);
            k.prism(
              [rounded(tw, th, th * 0.45), ], -W * 0.02, tall, { stuff: 'tooth', colour: shade },
              { bevel: min(tw, th) * 0.26, taper: kind === 'bones' ? 1.12 : 1.06, crease: 50 }
            );
          } else if (kind === 'robot') k.prism(
            [[-w * 0.46, -W * 0.008], [w * 0.46, -W * 0.008], [w * 0.46, W * 0.008], [-w * 0.46, W * 0.008]], -h * 0.1,
            min(W * 0.11, w * 1.1), 'steel', { bevel: 0.3, taper: 0.3 }
          );
          else {
            const big = [0.55, 1, 0.7, 0.9, 0.6][i % 5] * (0.7 + 0.4 * front), tall = W * 0.15 * big,
              q = min(w * 0.42, W * 0.034) * (0.7 + 0.4 * big);
            k.lathe(Array.from({ length: 7 }, (_, j) => {
              const u = j / 6;
              return [q * sqrt(max(0, 1 - u ** 1.6)), -W * 0.01 + (tall + W * 0.01) * u];
            }), { stuff: 'tooth', colour: shade }, { crease: 80, bevel: 0, n: k.fine(11, 7) });
          }
        }));
      }
    };
    ahead(k, 'front', () => {
      const lid = onLid(k), y0 = lid ? H * 1.6 + W * 0.06 : 0, z0 = lid ? -D * 0.4 : W * 0.05;
      if (!lid) k.prism(rounded(W * 1.02, H * 1.5, H * 0.3), 0, W * 0.05, kind === 'robot' ? skin_ : 'black', { bevel: 0.8 });
      else {
        for (const x of [-1, 1])
          k.block(
            [x * W * 0.42 - W * 0.03, 0, z0 - W * 0.05], [x * W * 0.42 + W * 0.03, y0 + H * 0.2, z0 + W * 0.02], 'black-oxide',
            { bevel: 0.6 }
          );
        k.block(
          [-W * 0.5, 0, z0 - W * 0.16], [W * 0.5, W * 0.025, z0 + W * 0.18], 'black-oxide', { bevel: 0.6, axis: 'y', corner: 3 }
        );
        for (const x of [-1, 1])
          for (const q of [-0.1, 0.12])
            k.on({ at: [x * W * 0.3, W * 0.025, z0 + q * W], out: [0, 1, 0] }, () => screw(k, W * 0.02));
      }
      k.move(0, y0, z0, () => {
        k.within([1, 0, 0, 0, -1, 0, 0, 0, 1, 0, W * 0.012, 0], () => half(true, 1));
        for (const x of [-1, 1]) k.on({ at: [x * W * 0.5, 0, W * 0.02], out: [x, 0, 0] }, () => {
          k.lathe([[0, -W * 0.03], [W * 0.05, -W * 0.03], [W * 0.05, W * 0.02], [0, W * 0.02]], 'aluminium', { bevel: 0.5 });
          allen(k, W * 0.02, 'black-oxide', W * 0.03);
        });
        // the servo at one side, with its horn and rod
        k.block([-W * 0.44, -H * 0.1, -W * 0.02], [-W * 0.3, H * 0.4, W * 0.14], ['plastic', '#16171b'], { bevel: 0.6 });
        k.joint('jaw', {
          kind: 'jaw', at: [0, 0, W * 0.02], axis: [1, 0, 0], range: [0, kind === 'crocodile' ? 34 : 40], rest: clamp(open),
          startle: 0.5, words: { open: 1, closed: 0, calm: clamp(open), on: clamp(open), off: 0 }
        }, () => k.move(0, -W * 0.012, 0, () => {
          half(false, 1 + clamp(under, -0.3, 0.5) * 0.3);
          if (tongue !== 'none' && kind !== 'robot' && kind !== 'bones') {
            const red = { stuff: 'gum', colour: blend(throat, '#f0808a', 0.6) }, L = D * (tongue === 'long' ? 1.2 : 0.8);
            k.lock(
              [
                [0, -H * 0.28, D * 0.1], [0, -H * 0.12, L * 0.4], [0, -H * 0.04, L * 0.75],
                [0, -H * (tongue === 'long' ? 0.35 : 0.1), L]
              ],
              (t) => W * 0.36 * (1 - 0.35 * t) * sqrt(max(0.02, 1 - t ** 6)), red, { flat: 0.24, up: [0, 1, 0] }
            );
          }
        }));
      });
    });
  },

  // The wire is meant to be seen
  halo(k, s) {
    const S = s.size, R = S / 2, { style, high, slant } = s.takes, [light, wire = '#c9ccd2'] = s.colours, lid = onLid(k),
      r = S * 0.034, tall = S * high, steel = { stuff: 'brass', colour: wire };
    k.facing(lid ? { z: 'up', y: 'back' } : { z: 'up', y: 'off' }, () => {
      const root = lid ? [0, R * 0.55, 0] : [0, 0, 0], mid = lid ? [0, 0] : [0, R * 1.02];
      k.on({ at: root, out: lid ? [0, 0, 1] : [0, 1, 0] }, () => {
        k.lathe([[0, 0], [S * 0.075, 0], [S * 0.07, S * 0.02], [S * 0.03, S * 0.035], [0, S * 0.05]], steel, { crease: 40 });
        for (const x of [-1, 1]) k.move(x * S * 0.052, 0, S * 0.02, () => screw(k, S * 0.011));
      });
      k.joint('sway', { kind: 'spring', at: root, axis: [0, 0, 1], stiff: 120, damp: 1.6, most: 24, gain: 1.1 }, () => {
        const end = [0, mid[1] + R, tall];
        k.pipe(
          lid ? [root, [0, root[1] + R * 0.02, tall * 0.4], [0, R * 1.15, tall * 0.75], end]
            : [root, [0, R * 0.12, tall * 0.1], [0, R * 0.05, tall * 0.7], [0, mid[1] - R, tall]],
          S * 0.011, steel, { sides: 8, step: 2 }
        );
        k.move(0, mid[1], tall, () => k.turned('x', slant, () => ring(k, style, R, r, light, steel)));
      });
    });
  },
};

function ring(k, style, R, r, light, steel) {
  const tube = (R1, r1, z, name = 'main', power = 0.62) => {
    hoop(k, R1, r1, z, glow(light, power * 0.5, name, { pattern: 'tube' }), 10);
  };
  if (style === 'broken') {
    // it has had a hard life: a crack, tape, one half that flickers
    for (const [a, b, name] of [[8, 172, 'main'], [186, 352, 'bad!flicker']]) {
      const m = 40, arc_ = Array.from({ length: m + 1 }, (_, i) => {
        const w = (mix(a, b, i / m) * PI) / 180;
        return [R * cos(w), R * sin(w), (name === 'main' ? 0 : -r * 0.9 * sin(w) * -1)];
      });
      k.pipe(arc_, r, glow(light, 0.3, name, { pattern: 'tube' }), { smooth: false, sides: 10, ends: 'round' });
    }
    for (const w of [0, 179])
      k.turned(
        'z', w,
        () => k.on(
          { at: [R, 0, 0], out: [0, 1, 0] },
          () => k.lathe(
            [[0, -r * 3], [r * 1.2, -r * 3], [r * 1.25, 0], [r * 1.18, r * 3], [0, r * 3]],
            { stuff: 'cloth', colour: '#e9e6dc', pattern: 'weave', pitch: 0.8 }, { bevel: 0, crease: 60 }
          )
        )
      );
  } else if (style === 'stars') {
    hoop(k, R, r * 0.34, 0, steel, 7);
    k.around(
      12,
      (i) => k.move(
        R, 0, 0,
        () => k.on(
          { out: [1, 0, 0], up: [0, 0, 1] },
          () => k.prism(
            star(5, r * (i % 2 ? 2.3 : 3.1), r * (i % 2 ? 1 : 1.35)), -r * 0.45, r * 0.45, glow(light, 0.34, `run${i % 4}!twinkle`),
            { bevel: r * 0.25 }
          )
        )
      )
    );
  } else {
    tube(R, r, 0);
    if (style === 'double') {
      tube(R * 0.74, r * 0.62, -r * 1.2, 'main', 0.4);
      k.around(3, () => k.pipe([[R * 0.76, 0, -r * 1.2], [R * 0.95, 0, -r * 0.2]], r * 0.22, steel, { sides: 6 }), { from: 30 });
    }
    if (style === 'rays')
      k.around(
        24,
        (i) => k.pipe(
          [[R * 1.06, 0, 0], [R * (i % 2 ? 1.2 : 1.36), 0, 0]], r * 0.36, { stuff: 'gilt', colour: '#d8a83a' },
          { sides: 6, size: (t) => 1.1 - 0.9 * t }
        )
      );
    // the collar where the wire holds it
    k.on({ at: [0, R, 0], out: [1, 0, 0] }, () => k.tube(r * 1.25, r * 0.98, -r * 1.3, r * 1.3, steel));
  }
  k.around(
    6,
    (i) => k.lamp(
      {
        at: [R, 0, 0], colour: light, power: 0.07, size: R * 0.42, name: style === 'broken' && i > 2 ? 'bad!flicker'
          : 'main', spread: 'all'
      }
    )
  );
}
