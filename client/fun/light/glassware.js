// Blown glass with something shining in it: portholes, valves, a plasma ball, a lava lamp, number tubes, a glowing core.
import { blend, circle, clamp, hash, mix } from '../maker.js';
import { strokesOf } from '../../../core/fun/art/strokes.js';
import {
  ahead, allen, arc, beam, bolt, bowl, glass, glow, hoop, lens, onLid, pool, rounded, screw, star, upright
} from './bits.js';

const { PI, abs, cos, floor, max, min, round, sin, sqrt } = Math;

export const glassware = {
  // Cast brass, a joint of rubber, 6 mm of glass, and whatever lives behind it
  porthole(k, s) {
    const R = s.size / 2, { bolts, inside, bars } = s.takes, [light, metal] = s.colours, cast = { stuff: 'gilt', colour: metal },
      d = R * 0.3;
    k.lathe(
      [
        [R * 0.7, 0], [R, 0], [R, R * 0.07], [R * 0.97, R * 0.1], [R * 0.93, R * 0.1], [R * 0.9, R * 0.17], [R * 0.74, d],
        [R * 0.68, d], [R * 0.66, R * 0.12], [R * 0.66, 0]
      ],
      cast, { closed: true, bevel: R * 0.012, crease: 26 }
    );
    k.tube(R * 0.685, R * 0.655, d * 0.55, d * 0.82, 'rubber');
    const n = min(24, max(3, round(bolts)));
    k.around(
      n,
      (i) => k.move(
        R * 0.855, 0, R * 0.155, () => k.turned('y', 14, () => k.turned('z', hash(i) * 60, () => bolt(k, R * 0.055, 'brass')))
      ),
      { from: 90 }
    );
    // the well behind the glass
    k.lathe(
      [[R * 0.67, d * 0.5], [R * 0.665, 0.6], [0, 0.5]], ['paint', inside === 'fish' ? '#0a4a5e' : '#1d120a'],
      { bevel: 0, crease: 40, inside: true }
    );
    k.shade(0.85, () => behind[inside in behind ? inside : 'lamp'](k, R * 0.65, d, light, s));
    k.lathe(bowl(R * 0.665, d * 0.16, d * 0.72, 8), glass('#e2f0ee', 0.1), { crease: 80, bevel: 0 });
    for (let i = 0; i < min(5, bars); i++) {
      const x = (i - (min(5, bars) - 1) / 2) * R * 0.34, h = sqrt(max(0.02, 0.5 - (x / R) ** 2)) * R;
      k.pipe(
        [[x, -h - R * 0.02, d * 0.85], [x, -h * 0.8, d * 1.25], [x, h * 0.8, d * 1.25], [x, h + R * 0.02, d * 0.85]], R * 0.032,
        'brass', { sides: 10, step: 1.4 }
      );
    }
    // hinge and wing nut, as if one could open it
    k.move(-R * 1.0, 0, 0, () => {
      k.block([-R * 0.1, -R * 0.2, 0], [R * 0.09, R * 0.2, R * 0.07], cast, { bevel: 0.5 });
      k.on({ at: [-R * 0.02, 0, R * 0.12], out: [0, 1, 0] }, () => {
        k.rod(R * 0.05, -R * 0.19, R * 0.19, 'brass');
        for (const y of [-0.12, 0, 0.12]) k.tube(R * 0.066, R * 0.05, (y - 0.045) * R, (y + 0.045) * R, cast);
      });
    });
    k.move(R * 0.99, 0, R * 0.02, () => {
      k.rod(R * 0.045, 0, R * 0.26, 'brass');
      k.lathe([[0, R * 0.12], [R * 0.09, R * 0.12], [R * 0.06, R * 0.22], [0, R * 0.22]], 'brass');
      for (const t of [40, 220])
        k.turned(
          'z', t,
          () => k.sheet(
            [
              [R * 0.03, -R * 0.05], [R * 0.2, -R * 0.02], [R * 0.23, R * 0.05], [R * 0.17, R * 0.1], [R * 0.03, R * 0.06]
            ].map(([x, y]) => [x, y]),
            'brass', { thick: R * 0.03, bend: (x) => R * 0.16 + x * 0.35, fine: R * 0.08 }
          )
        );
    });
  },

  // What a radio had for a transistor. The thread glows, the silver on top is what ate the last air
  'vacuum-tube'(k, s) {
    const { tubes, shape, base } = s.takes, n = min(5, max(1, round(tubes))), H = s.size,
      r = H * (shape === 'globe' ? 0.24 : shape === 'slim' ? 0.13 : 0.18), [hot] = s.colours, step = r * 2.5;
    const metal = base === 'brass' ? 'brass' : base === 'ceramic' ? ['ceramic', '#ece6d6'] : ['phenolic', '#2a1710'];
    upright(k, () => {
      if (n > 1) {
        k.block([(-step * n) / 2, -r * 1.35, 0], [(step * n) / 2, r * 1.35, H * 0.05], 'aluminium', { bevel: 0.6, corner: 2 });
        for (const x of [-1, 1])
          for (const y of [-1, 1]) k.move(x * ((step * n) / 2 - 3), y * (r * 1.35 - 3), H * 0.05, () => screw(k, 1.7));
      }
      for (let i = 0; i < n; i++)
        k.move(
          (i - (n - 1) / 2) * step, 0, n > 1 ? H * 0.05 : 0,
          () => valve(k, { H: n > 1 ? H * 0.95 : H, r, shape, metal, hot, name: `run${i}!candle`, seed: i })
        );
    });
  },

  // Thin gas, a high voltage, and a finger that would like to touch it
  'plasma-ball'(k, s) {
    const { arcs, core, base } = s.takes, R = s.size / 2, [violet, pink] = s.colours, foot = R * 0.52, z0 = foot + R * 0.86,
      n = min(16, max(2, round(arcs)));
    const shell = base === 'brass' ? 'brass' : base === 'wood' ? { stuff: 'lacquer', colour: '#5a2f18' } : ['gloss', '#141519'];
    upright(k, () => {
      k.lathe(
        [
          [0, 0], [R * 0.74, 0], [R * 0.76, R * 0.05], [R * 0.68, R * 0.16], [R * 0.5, foot * 0.62], [R * 0.52, foot * 0.98],
          [R * 0.44, foot * 1.05], [0, foot * 1.05]
        ],
        shell, { bevel: R * 0.02, crease: 30 }
      );
      if (shell !== 'brass') hoop(k, R * 0.505, R * 0.025, foot * 0.8, 'brass');
      k.on({ at: [R * 0.66, 0, R * 0.14], out: [0.9, 0, 0.6] }, () => {
        k.rod(R * 0.06, 0, R * 0.05, 'black');
        k.rod(R * 0.025, R * 0.05, R * 0.06, glow('#ff3a20', 0.5, 'main'));
      });
      for (let i = 0; i < 3; i++)
        k.turned('z', 120 * i + 60, () => k.move(R * 0.6, 0, 0, () => k.rod(R * 0.07, -0.01, 0.2, 'rubber')));
      k.move(0, 0, z0, () => {
        k.lathe(
          [[R * 0.07, -R * 0.85], [R * 0.06, -R * 0.3], [R * 0.09, -R * 0.16]], glass('#dfe6f0', 0.3), { bevel: 0, crease: 70 }
        );
        k.rod(R * 0.022, -R * 0.85, -R * 0.1, 'steel');
        const middle = glow(blend(violet, pink, 0.55), 0.55, 'core!breathe');
        if (core === 'star') k.prism(star(6, R * 0.27, R * 0.13), -R * 0.07, R * 0.07, middle, { bevel: R * 0.03, axis: 'y' });
        else if (core === 'coil') k.helix(R * 0.13, R * 0.026, -R * 0.2, R * 0.2, 6, 'copper');
        else k.ball(R * 0.17, [0, 0, 0], middle);
        k.lamp({ at: [0, 0, 0], colour: violet, power: 0.8, size: R * 1.1, name: 'core!breathe', spread: 'all' });
        // three handfuls of arcs that wander round, each at its own pace
        for (const [q, speed, axis] of [[0, 0.045, [0, 0, 1]], [1, -0.07, [0.3, 0.2, 1]], [2, 0.1, [-0.35, 0.3, 1]]])
          k.joint(`arcs${q}`, { kind: 'spin', speed, always: true, axis }, () => {
            for (let i = q; i < n; i += 3) bolt3(k, R, i, n, violet, pink, `arc${i % 5}!arc`);
          });
        k.lathe(Array.from({ length: 25 }, (_, i) => {
          const a = -PI / 2 + 0.52 + ((PI - 0.52) * i) / 24;
          return [max(0, R * 0.985 * cos(a)), R * 0.985 * sin(a)];
        }), glass('#e9e4ff', 0.05), { crease: 80, bevel: 0 });
      });
    });
  },

  // Wax and water. A 25 W bulb in the foot, two hours of patience
  'lava-lamp'(k, s) {
    const { blobs, shape, glitter } = s.takes, H = s.size, [wax, water, metal = '#c9ccd2'] = s.colours,
      shell = { stuff: 'chrome', colour: metal }, R = H * 0.16, z0 = H * 0.3, z1 = H * 0.86,
      wide = {
        rocket: (t) => 0.98 - 0.42 * t - 0.12 * t * t, bottle: (t) => 0.66 + 0.4 * sin(PI * (0.12 + t * 0.8)) - 0.12 * t,
        tube: () => 0.8
      }[shape];
    upright(k, () => {
      k.lathe(
        [
          [0, 0], [R * 1.12, 0], [R * 1.14, H * 0.012], [R * 0.64, H * 0.15], [R * 0.66, H * 0.165], [R * (wide(0) + 0.08), z0],
          [R * wide(0.02), z0 + H * 0.004], [0, z0]
        ],
        shell, { bevel: 0.6, crease: 24 }
      );
      if (k.near)
        k.around(20, () => k.on({ at: [R * 0.93, 0, H * 0.055], out: [1, 0, 0.3] }, () => k.rod(R * 0.045, 0, 0.25, 'black')));
      k.lathe(
        [[R * wide(1), z1 - H * 0.004], [R * (wide(1) + 0.07), z1], [R * 0.34, H * 0.985], [R * 0.2, H], [0, H]], shell,
        { bevel: 0.6, crease: 24 }
      );
      const line = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [R * wide(t), mix(z0, z1, t)]; });
      // light from below fades on its way up
      for (const [t, power, size] of [[0.1, 0.2, 1.2], [0.34, 0.11, 1.15], [0.6, 0.06, 1], [0.84, 0.03, 0.8]])
        k.lamp({ at: [0, 0, mix(z0, z1, t)], colour: blend(water, wax, 0.35 * (1 - t)), power, size: R * size, spread: 'all' });
      k.lathe(
        [[R * wide(0) * 0.96, z0], [R * wide(0.06) * 0.86, z0 + H * 0.02], [R * 0.3, z0 + H * 0.045], [0, z0 + H * 0.05]],
        glow(wax, 0.5), { crease: 80, bevel: 0 }
      );
      const n = min(9, max(1, round(blobs)));
      for (let i = 0; i < n; i++) {
        const r = R * (0.17 + 0.27 * hash(i * 3 + 2)), a = i * 2.4, q = R * 0.36 * hash(i + 5),
          room = (z1 - z0) * (0.68 + 0.2 * hash(i * 7)), start = z0 + r * 0.9;
        k.joint(`blob${i}`, {
          kind: 'bob', at: [q * cos(a), q * sin(a), start], axis: [0, 0, 1], travel: room - r,
          rate: 0.028 + 0.03 * hash(i * 5), phase: hash(i * 11), swell: 0.35, always: true, lazy: 0.4
        }, () => k.move(q * cos(a), q * sin(a), start, () => {
          const long = 1 + 0.5 * hash(i * 13);
          k.lathe(Array.from({ length: 13 }, (_, j) => {
            const w = (PI * j) / 12;
            return [r * sin(w) * (1 - 0.14 * cos(w)), -r * long * cos(w)];
          }), glow(blend(wax, water, 0.2 * hash(i)), 0.4), { crease: 80, bevel: 0, n: k.fine(18, 9) });
        }));
      }
      if (glitter) for (let i = 0; i < k.fine(90, 30); i++) {
        const t = hash(i * 3), a = hash(i * 7) * 6.28, q = R * wide(t) * 0.85 * sqrt(hash(i * 11));
        k.on(
          { at: [q * cos(a), q * sin(a), mix(z0, z1, t)], out: [hash(i) - 0.5, hash(i + 40) - 0.5, hash(i + 80) - 0.5] },
          () => k.prism(circle(R * 0.035, 6), 0, 0.1, glow('#ffe9b0', i % 3 ? 0.1 : 0.5), { bevel: 0 })
        );
      }
      k.lathe(line, glass(blend(water, '#ffffff', 0.12), 0.34), { crease: 80, bevel: 0 });
      beam(k, { at: [0, 0, mix(z0, z1, 0.3)], colour: wax, power: 0.9, halo: 0, size: R * 1.3, spread: 'all' });
    });
  },

  // Coils round a ring, a clear lid with screws, light from below
  reactor(k, s) {
    const R = s.size / 2, { spokes, shape, core, turns } = s.takes, [light, metal] = s.colours,
      frame = { stuff: 'anodised', colour: metal }, d = R * 0.34, n = min(18, max(3, round(spokes))),
      side = { round: 0, hexagon: 6, octagon: 8 }[shape]
        ?? 0, line = (r) => (side ? circle(r / cos(PI / side), side, 0, 0, PI / side + (side === 6 ? PI / 6 : 0)) : circle(r, k.round(r)));
    k.prism([line(R * 0.97), line(R * 0.84)], 0, d * 0.8, frame, { bevel: R * 0.03, crease: 24 });
    k.prism(line(R * 0.9), 0, d * 0.14, 'black-oxide', { bevel: 0, crease: 24 });
    if (k.near)
      k.around(
        24,
        (i) => k.move(
          R * 0.905, 0, d * 0.8,
          () => k.block([-0.25, -R * 0.02, 0], [R * (i % 3 ? 0.02 : 0.04), R * 0.004, 0.12], ['ink', '#e8ebee'], { bevel: 0 })
        )
      );
    k.around(min(8, n), () => k.move(R * 0.905, 0, d * 0.8, () => allen(k, R * 0.032, 'black-oxide', R * 0.03)), { from: 180 / n });
    // the ring that glows under the coils
    k.lathe(
      [[R * 0.52, d * 0.15], [R * 0.8, d * 0.15], [R * 0.8, d * 0.2], [R * 0.52, d * 0.2]], glow(light, 0.3, 'ring!breathe'),
      { bevel: 0, closed: true }
    );
    const coils = () => k.around(n, (i) => {
      const wide = min(R * 0.24, (2 * PI * R * 0.66) / n * 0.62);
      k.on({ at: [R * 0.66, 0, d * 0.52], out: [0, 1, 0], up: [0, 0, 1] }, () => {
        k.prism(
          rounded(R * 0.3, d * 0.44, d * 0.1), -wide * 0.44, wide * 0.44,
          { stuff: 'enamel', colour: '#c0672c', pattern: 'strands', pitch: 0.7 }, { bevel: 0.2 }
        );
        for (const e of [-1, 1])
          k.prism(
            rounded(R * 0.35, d * 0.56, d * 0.1), min(e * wide * 0.44, e * wide * 0.54), max(e * wide * 0.44, e * wide * 0.54),
            'black', { bevel: 0.15 }
          );
      });
      if (i % 2 === 0)
        k.lamp({ at: [R * 0.66, 0, d], colour: light, power: 0.16, size: R * 0.3, name: 'ring!breathe', spread: 150 });
    });
    if (turns) k.joint('coils', { kind: 'spin', speed: 0.12, always: true, axis: [0, 0, 1] }, coils); else coils();
    k.lathe(
      [[R * 0.44, d * 0.1], [R * 0.5, d * 0.1], [R * 0.5, d * 0.9], [R * 0.44, d * 0.9]], 'chrome', { closed: true, bevel: 0.4 }
    );
    const pen = glow(light, 0.3, 'main'), white = glow(blend(light, '#ffffff', 0.45), 0.6, 'main');
    if (core === 'star') {
      k.rod(R * 0.44, d * 0.1, d * 0.3, glow(light, 0.14, 'main'), { bevel: 0 });
      k.prism(star(6, R * 0.38, R * 0.17), d * 0.3, d * 0.7, white, { bevel: d * 0.12 });
    }
    else if (core === 'eye') {
      k.rod(R * 0.44, d * 0.1, d * 0.62, glow(light, 0.36, 'main'), { bevel: 0 });
      k.prism(circle(R * 0.36, 30).map(([x, y]) => [x * 0.24, y]), d * 0.62, d * 0.75, 'black', { bevel: 0.2 });
    }
    else if (core === 'grid') {
      k.rod(R * 0.44, d * 0.1, d * 0.4, white, { bevel: 0 });
      for (let i = -4; i <= 4; i++) {
        const x = i * R * 0.09, h = sqrt(max(0, 0.18 - (x / R) ** 2)) * R;
        for (const t of [0, 90])
          k.turned('z', t, () => k.block([x - R * 0.012, -h, d * 0.5], [x + R * 0.012, h, d * 0.66], 'black-oxide', { bevel: 0 }));
      }
    }
    else for (const [q, r] of [[0, 0.4], [1, 0.27], [2, 0.12]]) {
      k.lathe(
        q === 2 ? [[0, d * 0.7], [R * r, d * 0.66], [R * r, d * 0.4]]
          : [[R * (r - 0.055), d * (0.42 + q * 0.12)], [R * r, d * (0.42 + q * 0.12)]],
        q === 2 ? white : pen, { bevel: 0, crease: 60 }
      );
      k.tube(R * (r + 0.02), R * r, d * 0.1, d * (0.48 + q * 0.12), 'aluminium');
    }
    beam(k, { at: [0, 0, d * 1.2], colour: light, power: 1.5, halo: 0.3, size: R * 0.6, spread: 150 });
    k.prism(line(R * 0.845), d * 0.93, d * 1.0, glass('#eaf6fa', 0.07), { bevel: 0.4, crease: 24 });
  },

  // Ten numbers of bent wire one behind the other in every tube. One of them glows
  nixie(k, s) {
    const text = String(s.text || '13').replace(/[^0-9.:]/g, '').slice(0, 6) || '0', n = max(1, text.length), W = s.size,
      step = W / (n + 0.25), r = min(step * 0.42, W * 0.2), H = r * 3.6, { base, tint } = s.takes,
      wood = base === 'wood' ? { stuff: 'lacquer', colour: s.colours[1] ?? '#5a2f18' } : base === 'brass' ? 'brass'
        : ['anodised', '#17181c'];
    const id = k.screen({ w: W, h: H, cols: n, rows: 11, bare: true, bright: 1, name: 'main!candle', cells: (word) => {
      const said = String(word).replace(/[^0-9.:]/g, '').padStart(n, ' ').slice(-n);
      return (x, y) => Number(y < 10 ? said[x] === String(y) : /[.:]/.test(said[x]));
    } }, text);
    const set = () => {
      k.on({ out: [0, 1, 0], up: [0, 0, 1] }, () => {
        k.prism(rounded(W, r * 2.9, r * 0.35), 0, r * 0.95, wood, { bevel: r * 0.12 });
        for (const x of [-1, 1])
          for (const y of [-1, 1]) k.move(x * (W / 2 - r * 0.34), y * r * 1.12, r * 0.95, () => screw(k, r * 0.14, 'brass'));
      });
      k.on({ at: [0, r * 0.46, r * 1.45], out: [0, 0, 1] }, () => {
        k.block([-r * 0.9, -r * 0.22, 0], [r * 0.9, r * 0.22, 0.5], 'brass', { bevel: 0.15 });
        k.move(0, 0, 0.5, () => k.text('IN-HOUSE', ['ink', '#2a1a0a'], { size: r * 0.2, fit: r * 1.5, bold: true }));
      });
      for (let i = 0; i < n; i++)
        k.move((i - (n - 1) / 2) * step, r * 0.95, 0, () => numberTube(k, { r, H, col: i, id, colour: s.colours[0], tint }));
    };
    ahead(k, 'front', () => k.move(0, onLid(k) ? 0 : -H * 0.62, onLid(k) ? 0 : r * 1.45, set));
  },
};

// Behind the glass of a porthole. r: of the well, d: how high the glass is
const behind = {
  lamp(k, r, d, light) {
    pool(k, 0, r * 0.98, (q) => d * (0.05 + 0.16 * (q / r) ** 2), light, 0.16);
    // a fat old bulb with a thread one can see
    k.on({ at: [0, r * 0.72, d * 0.36], out: [0, -1, 0], up: [0, 0, 1] }, () => {
      k.rod(r * 0.2, -r * 0.16, r * 0.22, { stuff: 'brass', pattern: 'thread', pitch: 1.2 });
      k.scaled(
        1, 0.34, 1,
        () => k.lathe(
          [
            [r * 0.17, r * 0.22], [r * 0.24, r * 0.42], [r * 0.46, r * 0.78], [r * 0.46, r * 1.0], [r * 0.3, r * 1.24],
            [0, r * 1.32]
          ],
          glass('#fff0d0', 0.14), { crease: 80, bevel: 0 }
        )
      );
      const loop = Array.from({ length: 49 }, (_, i) => {
        const t = i / 48;
        return [r * 0.27 * cos(t * PI * 5 + PI / 2) * (0.6 + 0.4 * sin(t * PI)), 0, r * (0.42 + 0.66 * sin(t * PI))];
      });
      k.pipe(loop, r * 0.022, glow(light, 1), { sides: 6, step: 0.8 });
    });
    k.lamp({ at: [0, 0, d], colour: light, power: 0.7, size: r * 1.2, spread: 150 });
  },
  fish(k, r, d, light) {
    k.lathe([[r * 0.98, d * 0.12], [0, d * 0.08]], glow('#1fb6c9', 0.1), { bevel: 0 });
    k.lathe(
      [[r * 0.98, d * 0.14], [r * 0.9, d * 0.2], [r * 0.6, d * 0.13], [r * 0.6, d * 0.11]], { stuff: 'chalk', colour: '#d8b87c' },
      { from: 200, to: 340, bevel: 0 }
    );
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * r * 0.22 + (hash(i) - 0.5) * r * 0.1, y0 = -sqrt(max(0.02, 0.86 - (x / r) ** 2)) * r,
        h = r * (0.5 + 0.7 * hash(i * 3));
      k.lock(
        [
          [x, y0, d * 0.16], [x + r * 0.07, y0 + h * 0.35, d * 0.24], [x - r * 0.06, y0 + h * 0.7, d * 0.2],
          [x + r * 0.05, y0 + h, d * 0.24]
        ],
        r * 0.09, { stuff: 'silk', colour: i % 2 ? '#2f8f4a' : '#7fb93a' }, { flat: 0.25 }
      );
    }
    k.joint('fish', { kind: 'spin', speed: 0.09, always: true, axis: [0, 0, 1] }, () => {
      for (const [turn, size, far] of [[0, 0.3, 0.5], [165, 0.2, 0.34]])
        k.turned(
          'z', turn, () => k.move(r * far, 0, d * (0.44 + size * 0.2), () => goldfish(k, r * size, turn ? light : '#ff7a1a'))
        );
    });
    for (let i = 0; i < 8; i++)
      k.ball(
        r * (0.02 + 0.03 * hash(i)), [r * (0.5 + 0.1 * sin(i * 2)), r * (-0.4 + i * 0.13), d * 0.4], glass('#ffffff', 0.4), { n: 8 }
      );
    k.lamp({ at: [0, 0, d], colour: '#35c9dc', power: 0.6, size: r * 1.2, spread: 150 });
  },
  eye(k, r, d, light) {
    const white = { stuff: 'eyeball', colour: '#f3efe2' };
    k.joint('look', {
      kind: 'servo', at: [0, 0, d * 0.35 - r * 1.3], axis: [0.25, 1, 0], range: [-11, 11], rest: 0.5, quick: 0.8,
      words: { left: 0, right: 1, calm: 0.5 }
    }, () => k.move(0, 0, d * 0.35 - r * 1.3, () => {
      k.lathe(Array.from({ length: 13 }, (_, i) => {
        const a = 0.36 + (i / 12) * 0.62;
        return [r * 1.32 * sin(a), r * 1.32 * cos(a)];
      }).reverse(), white, { crease: 80, bevel: 0 });
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + 0.2, line = [0.95, 0.8, 0.68, 0.56].map((q, j) => {
          const w = a + (hash(i * 5 + j) - 0.5) * 0.4;
          return [r * 1.325 * sin(q) * cos(w), r * 1.325 * sin(q) * sin(w), r * 1.325 * cos(q)];
        });
        k.pipe(line, r * 0.012, ['gum', '#c2352e'], { sides: 4, size: (t) => 1 - 0.8 * t });
      }
      const R = r * 0.48;
      k.move(0, 0, r * 1.25, () => {
        k.sheet(
          circle(R, 44), { ...glow(light, 0.1), pattern: 'iris', pitch: R },
          { thick: 0.05, fine: R / 6, bend: (x, y) => (0.14 * (x * x + y * y)) / R + r * 0.02 }
        );
        k.sheet(
          circle(R * 0.44, 28), 'black', { thick: 0.08, fine: R / 4, bend: (x, y) => (0.14 * (x * x + y * y)) / R + r * 0.045 }
        );
        k.lathe([[R * 1.05, 0], ...bowl(R * 1.04, r * 0.09, r * 0.03, 8)], lens('#ffffff', 0.08), { crease: 80, bevel: 0 });
      });
    }));
    k.lamp({ at: [0, 0, d], colour: light, power: 0.08, size: r * 0.8, spread: 140 });
  },
  gears(k, r, d, light) {
    k.lathe([[r * 0.98, d * 0.08], [0, d * 0.06]], glow(light, 0.2), { bevel: 0 });
    for (
      const [x, y, R, teeth, way, z] of [
        [-0.3, 0.12, 0.5, 20, 1, 0.2], [0.36, -0.3, 0.34, 14, -1.43, 0.24], [0.34, 0.42, 0.24, 10, 2, 0.34]
      ]
    )
      k.joint('wheel', {
        kind: 'spin', speed: 0.12 * way, always: true, at: [x * r, y * r, 0], axis: [0, 0, 1]
      }, () => k.move(x * r, y * r, z * d, () => {
        const line = Array.from({ length: teeth * 4 }, (_, i) => {
          const a = (2 * PI * (i + 0.5)) / (teeth * 4), q = i % 4 < 2 ? 1.08 : 0.92;
          return [R * r * q * cos(a), R * r * q * sin(a)];
        }),
          holes = Array.from(
            { length: 5 }, (_, i) => circle(R * r * 0.17, 16, R * r * 0.52 * cos(i * 1.2566), R * r * 0.52 * sin(i * 1.2566))
          );
        k.prism([line, ...holes], 0, d * 0.12, 'brass', { bevel: 0.15 });
        k.rod(R * r * 0.16, 0, d * 0.26, 'steel');
      }));
    k.lamp({ at: [0, 0, d], colour: light, power: 0.6, size: r, spread: 150 });
  },
};

// Swims along y, seen from z
function goldfish(k, L, colour) {
  const skin_ = { stuff: 'lacquer', colour }, fin = { stuff: 'film', colour: blend(colour, '#ffffff', 0.35) };
  k.on({ out: [0, 1, 0], up: [0, 0, 1] }, () => k.scaled(0.62, 0.5, 1, () => k.lathe(Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return [L * 0.62 * sin(PI * t ** 0.8) * (1 - 0.25 * t), L * (t - 0.5) * 1.7];
  }).reverse().map(([a, b]) => [max(0, a), -b]), skin_, { crease: 80, bevel: 0, n: 16 })));
  k.sheet(
    [[0, -L * 0.75], [L * 0.42, -L * 1.5], [L * 0.1, -L * 1.25], [-L * 0.1, -L * 1.25], [-L * 0.42, -L * 1.5]], fin,
    { thick: 0.15, fine: L * 0.3, bend: (x, y) => 0.1 * x + 0.05 * y }
  );
  for (const x of [-1, 1]) {
    k.ball(L * 0.1, [x * L * 0.24, L * 0.45, L * 0.16], 'eyeball', { n: 8 });
    k.ball(L * 0.055, [x * L * 0.27, L * 0.49, L * 0.21], 'black', { n: 6 });
    k.sheet([[x * L * 0.3, L * 0.15], [x * L * 0.7, -L * 0.15], [x * L * 0.3, -L * 0.1]], fin, { thick: 0.15, fine: L });
  }
}

function valve(k, { H, r, shape, metal, hot, name, seed }) {
  const zb = H * 0.24, top = H, g = r * 0.94;
  k.lathe(
    [[0, H * 0.05], [r * 0.86, H * 0.05], [r * 0.9, zb], [r * 0.8, zb + H * 0.012], [0, zb]], metal, { bevel: 0.5, crease: 30, n: k.fine(32, 14) }
  );
  k.lathe(
    [[0, 0], [r * 1.12, 0], [r * 1.12, H * 0.035], [r * 0.95, H * 0.06], [0, H * 0.06]], ['phenolic', '#17100c'], { bevel: 0.4, n: k.fine(32, 14) }
  );
  if (k.near) {
    k.tube(r * 0.905, r * 0.87, H * 0.2, H * 0.215, 'black');
    k.on(
      { at: [0, -r * 0.89, H * 0.14], out: [0, -1, 0], up: [0, 0, 1] },
      () => k.text(['6K7', 'EL-3', '12X', 'V 9', 'KT-1'][seed % 5], ['ink', '#e6dcc0'], { size: H * 0.045, wrap: r * 0.89 })
    );
  }
  // the works: mica, plate, grid, thread
  const p0 = zb + H * 0.13, p1 = zb + H * 0.42, disc = (z) => {
    k.scaled(1, 0.7, 1, () => k.rod(g * 0.66, z, z + 0.5, { stuff: 'clear', colour: '#e9e4d2', param: 0.55 }, { bevel: 0 }));
  };
  disc(p0 - 0.6); disc(p1 + 0.1);
  for (const x of [-1, 1]) {
    k.block(
      [x * g * 0.36 - g * 0.1, -g * 0.3, p0], [x * g * 0.36 + g * 0.1, g * 0.3, p1], ['spring-steel', '#54565c'], { bevel: 0.3 }
    );
    if (k.near)
      for (let i = 1; i < 5; i++)
        k.block(
          [x * g * 0.47 - 0.25, -g * 0.31, p0 + ((p1 - p0) * i) / 5],
          [x * g * 0.47 + 0.25, g * 0.31, p0 + ((p1 - p0) * i) / 5 + 0.5], 'spring-steel', { bevel: 0 }
        );
    k.rod(g * 0.035, zb, p1 + H * 0.05, 'nickel', { u: x * g * 0.22, bevel: 0 });
    k.rod(g * 0.03, zb, p0, 'nickel', { u: x * g * 0.42, bevel: 0 });
  }
  if (k.near) k.helix(g * 0.17, g * 0.012, p0, p1, 12, 'nickel', { per: 8, sides: 3 });
  k.pipe(
    [[-g * 0.08, 0, p0], [-g * 0.08, 0, p1 + H * 0.03], [g * 0.08, 0, p1 + H * 0.03], [g * 0.08, 0, p0]], g * 0.035,
    glow(hot, 0.95, name), { smooth: false, sides: 6 }
  );
  k.rod(g * 0.12, p0 + 0.5, p1 - 0.5, glow(hot, 0.1, name), { bevel: 0, n: 10 });
  // a ring on a post: it held the silver before it was burnt off
  k.pipe([[g * 0.3, 0, p1], [g * 0.32, 0, p1 + H * 0.09]], g * 0.02, 'nickel', { sides: 5 });
  k.move(0, 0, p1 + H * 0.1, () => hoop(k, g * 0.3, g * 0.03, 0, 'nickel', 6));
  const dome = H * 0.13,
    body = {
      pear: [[0.72, 0.02], [0.78, 0.06], [1, 0.3], [1, 0.5], [0.78, 0.66], [0.6, 0.74], [0.6, 1]],
      slim: [[0.94, 0.01], [0.96, 0.05], [0.96, 1]],
      globe: [[0.6, 0.02], [0.66, 0.1], [0.95, 0.34], [1, 0.55], [0.95, 0.8], [0.8, 1]]
    }[shape] ?? [[0.94, 0.01], [0.96, 1]],
    line = body.map(([w, t]) => [w * r, mix(zb, top - dome - H * 0.03, t)]), end = line.at(-1);
  line.push(...bowl(end[0], dome, end[1], 6).slice(1));
  const smooth = shape === 'slim' ? line : rounder(line), sides = k.fine(32, 14);
  k.lathe(smooth, glass('#e8f0f0', 0.1), { crease: 80, bevel: 0, n: sides });
  k.lathe(
    [[0, top - H * 0.045], [end[0] * 0.05, top - H * 0.04], [end[0] * 0.09, top - H * 0.03], [0, top]], glass('#e8f0f0', 0.35),
    { crease: 80, bevel: 0, n: 10 }
  );
  k.lathe(bowl(end[0], dome, end[1], 9).slice(3).map(([x, z]) => [x * 0.975, z - 0.25]), 'chrome', { crease: 80, bevel: 0, n: sides });
  k.lamp({ at: [0, 0, (p0 + p1) / 2], colour: hot, power: 0.4, size: r * 1.9, name, spread: 'all' });
}
// A profile with its corners cut off
function rounder(line) {
  return line.flatMap(
    (p, i) => (
      i === 0 || i === line.length - 1 ? [p]
        : [[0.25, line[i - 1]], [0.25, line[i + 1]]].map(([t, o]) => [mix(p[0], o[0], t), mix(p[1], o[1], t)])
    )
  );
}

// One arc of a plasma ball: from the middle to the glass, wavering, with roots where it touches
function bolt3(k, R, i, n, violet, pink, name) {
  const z = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, q = sqrt(max(0, 1 - z * z)), dir = [q * cos(a), q * sin(a), z * 0.92],
    side = [-sin(a), cos(a), 0], up = [-z * cos(a), -z * sin(a), q],
    at = (t, wild = 1) => {
      const w = sin(t * PI) * R * 0.17 * wild, u = w * sin(t * 7 + i * 3), v = w * sin(t * 5.3 + i * 5) + R * 0.12 * t * (1 - t);
      return [0, 1, 2].map((c) => dir[c] * R * (0.17 + 0.8 * t) + side[c] * u + up[c] * v + (c === 2 ? R * 0.1 * t * (1 - t) : 0));
    },
    path = Array.from({ length: 13 }, (_, j) => at(j / 12));
  k.pipe(path, R * 0.011, glow(blend(violet, '#ffffff', 0.35), 0.8, name), { sides: 5, size: (t) => 1.3 - 0.75 * t });
  k.pipe(path, R * 0.034, { stuff: 'clear', colour: violet, param: 0.1 }, { sides: 6, size: (t) => 1.5 - t });
  const end = path.at(-1);
  for (let j = 0; j < 4; j++) {
    const w = j * 1.7 + i, from = at(0.8), to = [0, 1, 2].map((c) => end[c] + (side[c] * cos(w) + up[c] * sin(w)) * R * 0.17),
      l = Math.hypot(...to);
    k.pipe(
      [from, end.map((x, c) => (x + from[c]) / 2 + (to[c] - end[c]) * 0.35), to.map((x) => (x / l) * R * 0.965)], R * 0.0065,
      glow(pink, 0.5, name), { sides: 4, size: (t) => 1.1 - 0.8 * t, step: 2 }
    );
  }
  k.lamp({ at: end, out: dir, colour: pink, power: 0.07, size: R * 0.16, name, spread: 'all' });
}

// A tube for one place of the number. Stands along y, looks along z
function numberTube(k, { r, H, col, id, colour, tint }) {
  const size = r * 1.75, y0 = H * 0.17;
  k.on({ out: [0, 1, 0], up: [0, 0, -1] }, () => {
    k.lathe(
      [[0, 0], [r * 1.14, 0], [r * 1.14, H * 0.05], [r * 1.0, H * 0.075], [0, H * 0.075]], ['phenolic', '#1a100b'], { bevel: 0.3 }
    );
    k.lathe(
      [[r * 0.96, H * 0.06], [r * 0.98, H * 0.1], [r * 0.98, H * 0.66], ...bowl(r * 0.98, r * 0.62, H * 0.66, 9).slice(1)],
      glass(tint ? blend(colour, '#ffffff', 0.35) : '#eef2f2', tint ? 0.16 : 0.07), { crease: 80, bevel: 0 }
    );
    k.lathe(
      [[0, H * 0.66 + r * 0.5], [r * 0.1, H * 0.66 + r * 0.6], [r * 0.05, H * 0.66 + r * 0.8], [0, H * 0.66 + r * 0.9]],
      glass('#eef2f2', 0.35), { crease: 80, bevel: 0, n: 10 }
    );
    for (const z of [y0 - r * 0.12, y0 + size + r * 0.26]) k.rod(r * 0.72, z, z + 0.4, ['ceramic', '#b9b2a4'], { bevel: 0 });
    for (const t of [55, 125, 235, 305])
      k.rod(
        r * 0.03, H * 0.07, y0 + size + r * 0.3, 'nickel',
        { u: r * 0.62 * cos((t * PI) / 180), v: r * 0.62 * sin((t * PI) / 180), bevel: 0, n: 6 }
      );
  });
  // the net in front, finer than one can see from a metre
  if (k.near) {
    const net = { stuff: 'steel', colour: [0.22, 0.2, 0.18] }, w = r * 0.66;
    for (let i = 0; i <= 8; i++) {
      const a = -1.05 + (2.1 * i) / 8;
      k.pipe(
        [[w * 1.06 * sin(a), y0 - r * 0.1, w * 1.06 * cos(a)], [w * 1.06 * sin(a), y0 + size + r * 0.24, w * 1.06 * cos(a)]],
        r * 0.007, net, { sides: 3, smooth: false, ends: 'none' }
      );
    }
    for (let i = 0; i <= 9; i++)
      k.pipe(
        arc(w * 1.06, 30, 150, 8).map(([x, z]) => [x, y0 - r * 0.1 + ((size + r * 0.34) * i) / 9, z]), r * 0.007, net,
        { sides: 3, smooth: false, ends: 'none' }
      );
  }
  const order = [6, 7, 5, 8, 4, 3, 9, 2, 0, 1];
  order.forEach((digit, depth) => {
    const { w, strokes } = strokesOf(String(digit)), q = size / 6, z = r * (0.44 - depth * 0.095);
    k.cell(id, col, digit, (pen) => {
      for (const line of strokes)
        k.pipe(
          line.map(([x, y]) => [(x - w / 2) * q, y0 + r * 0.14 + y * q, z]), r * 0.055, pen,
          { smooth: false, ends: 'round', sides: k.fine(6, 4) }
        );
    }, { ghost: true });
  });
  k.cell(id, col, 10, (pen) => {
    for (const y of [0.3, 0.65]) k.ball(r * 0.07, [0, y0 + size * y, r * 0.42], pen, { n: 8 });
  }, { ghost: true });
  k.lamp({ at: [0, y0 + size * 0.55, r * 0.5], colour, power: 0.1, size: r * 1.3, name: 'main!candle', spread: 'all' });
}
