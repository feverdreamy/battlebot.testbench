// Single lamps. They stand on z = 0 and shine along z.
import { circle } from '../maker.js';
import { beam, glow, lens, pool } from './bits.js';

const { PI, cos, max, min, sin } = Math;

/** A reflector with a bulb behind ribbed glass: everything round that shines forward */
export function headlight(
  k, { r, deep = r * 0.8, bucket = 'chrome', colour = '#fff1cf', name = 'main', power = 1.6, body = '#8a8d92' }
) {
  const shell = bucket === 'chrome' ? 'chrome' : bucket === 'black' ? ['gloss', '#141518'] : ['gloss', body];
  k.lathe(
    [[0, 0], [r * 0.42, 0], [r * 0.7, deep * 0.22], [r * 0.95, deep * 0.62], [r, deep], [r * 0.9, deep]], shell,
    { crease: 30, bevel: 0.3 }
  );
  k.lathe(
    [[r * 0.9, deep * 0.98], [r * 0.8, deep * 0.62], [r * 0.5, deep * 0.36], [r * 0.16, deep * 0.28], [0, deep * 0.27]], 'chrome',
    { crease: 80, bevel: 0 }
  );
  k.lathe(
    [[r * 0.88, deep * 0.94], [r * 1.02, deep * 0.9], [r * 1.05, deep * 1.02], [r * 0.99, deep * 1.12], [r * 0.88, deep * 1.05]],
    'chrome', { crease: 40, closed: true }
  );
  k.ball(r * 0.17, [0, 0, deep * 0.5], k.lit(colour, name));
  pool(k, r * 0.1, r * 0.72, (q) => deep * (0.3 + 0.34 * (q / (r * 0.78)) ** 2), colour, 0.2, name);
  k.lathe(
    [[r * 0.9, deep * 1.02], [r * 0.6, deep * 1.13], [r * 0.3, deep * 1.18], [0, deep * 1.2]], lens('#f4f6f8', 0.16),
    { crease: 80, bevel: 0 }
  );
  if (k.near) for (let x = -0.72; x < 0.75; x += 0.18) {
    const h = Math.sqrt(0.78 - x * x) * r;
    k.pipe(
      [[x * r, -h, deep * 1.03], [x * r, 0, deep * (1.19 - 0.17 * x * x)], [x * r, h, deep * 1.03]], r * 0.014,
      { stuff: 'clear', colour: '#e8edf0' }, { sides: 5 }
    );
  }
  beam(k, { at: [0, 0, deep * 1.2], colour, power, halo: 0.3, size: r * 1.5, name, spread: 110 });
}

// A clear dome with ribs over something that shines or turns
function dome(k, r, high, colour, ribs = 18) {
  k.lathe(
    [[r, 0], [r, high * 0.55], [r * 0.93, high * 0.8], [r * 0.6, high * 0.97], [0, high]], { stuff: 'clear', colour, param: 0.42 },
    { crease: 60, bevel: 0 }
  );
  if (k.near)
    k.around(
      ribs,
      () => k.pipe(
        [[r * 0.99, 0, high * 0.04], [r * 0.99, 0, high * 0.55], [r * 0.9, 0, high * 0.82]], r * 0.022,
        { stuff: 'clear', colour, param: 0.6 }, { sides: 5 }
      )
    );
}
const socket = (k, r, high = 3) => {
  k.lathe([[0, 0], [r, 0], [r, high], [r * 0.92, high]], ['plastic', '#1a1b1f'], { bevel: 0.4 });
};

export const lamps = {
  'led-dot'(k, s) {
    const r = s.size / 2, [c] = s.colours, { bezel, shape } = s.takes,
      ring = { chrome: 'chrome', black: ['anodised', '#16171b'], brass: 'brass' }[bezel];
    if (shape === 'square') {
      const box = (q) => [[-q, -q], [q, -q], [q, q], [-q, q]];
      if (ring) k.prism([box(r * 1.25), box(r * 0.95)], 0, r * 0.5, ring);
      k.prism(box(r * 0.94), 0, r * 0.7, glow(c, 0.35), { bevel: r * 0.2 });
    } else {
      if (ring) k.tube(r * 1.25, r * 0.95, 0, r * 0.5, ring);
      k.lathe(
        shape === 'flat' ? [[r, 0], [r, r * 0.5], [r * 0.9, r * 0.62], [0, r * 0.62]]
          : [[r, 0], [r, r * 0.5], [r * 0.7, r * 1.15], [0, r * 1.45]],
        glow(c, 0.35), { crease: 70 }
      );
    }
    k.lamp({ at: [0, 0, r * 1.5], colour: c, power: 0.4, size: r * 2.2, spread: 170 });
  },
  'led-ring'(k, s) {
    const r = s.size / 2, wide = max(4, r * 0.22), n = s.takes.lamps, [c] = s.colours;
    k.tube(r, r - wide * 1.25, 0, 1.4, ['plastic', '#15161a']);
    for (let i = 0; i < n; i++) {
      const a = (2 * PI * i) / n, name = `run${Math.floor((i * 8) / n)}`;
      k.on({ at: [(r - wide * 0.62) * cos(a), (r - wide * 0.62) * sin(a), 1.4], out: [0, 0, 1], turn: (a * 180) / PI }, () => {
        const h = min(2.5, (PI * r) / n * 0.8);
        k.block([-h, -h, 0], [h, h, 1.2], 'white', { bevel: 0.15 });
        k.rod(h * 0.8, 1.2, 1.35, k.lit(c, name));
      });
      if (i % 2 === 0)
        k.lamp(
          { at: [(r - wide * 0.62) * cos(a), (r - wide * 0.62) * sin(a), 3], colour: c, power: 0.16, size: 8, name, spread: 160 }
        );
    }
  },
  headlamp(k, s) {
    const r = s.size / 2, onTop = Math.abs(k.way.up?.[2] ?? 0) > 0.7, body = s.colours[2];
    const lamp = () => headlight(k, { r, bucket: s.takes.bucket, colour: s.colours[0], body, power: 2.2 });
    // on the lid it stands on a bracket and looks ahead
    if (!onTop) { lamp(); return; }
    k.rod(r * 0.16, 0, r * 0.7, 'chrome');
    k.lathe([[0, 0], [r * 0.4, 0], [r * 0.34, 2], [0, 2]], 'chrome');
    k.facing({ z: 'front', y: 'up', at: [0, 0, r * 1.45] }, () => k.move(0, 0, -r * 0.4, lamp));
  },
  beacon(k, s) {
    const r = s.size / 2, { shape, cage } = s.takes, h = s.size * { dome: 0.92, tall: 1.4, low: 0.62 }[shape], [c] = s.colours;
    socket(k, r * 1.12, r * 0.3);
    // four wires that have already met a door frame
    if (cage) {
      k.around(
        4,
        () => k.pipe(
          [[r * 1.2, 0, 0.6], [r * 1.2, 0, r * 0.3 + h * 0.6], [r * 0.8, 0, r * 0.3 + h * 1.02], [0, 0, r * 0.3 + h * 1.12]],
          r * 0.05, 'chrome', { sides: 8, step: r * 0.2 }
        ),
        { from: 45 }
      );
      k.move(
        0, 0, r * 0.3 + h * 0.45,
        () => k.lathe(circle(r * 0.045, 7).map(([x, y]) => [r * 1.2 + x, y]), 'chrome', { closed: true, bevel: 0, crease: 80 })
      );
    }
    k.move(0, 0, r * 0.3, () => {
      k.joint('turn', { kind: 'spin', speed: 1.7, always: true, axis: [0, 0, 1] }, () => {
        k.rod(r * 0.6, 0, 2, 'dark');
        k.on({ at: [0, 0, h * 0.42], out: [1, 0, 0], up: [0, 0, 1] }, () => {
          k.lathe([[r * 0.62, r * 0.3], [r * 0.4, -r * 0.05], [0, -r * 0.16]], 'chrome', { crease: 80, bevel: 0 });
          k.ball(r * 0.18, [0, 0, r * 0.12], k.lit('#fff0d0'));
          k.lamp({ at: [0, 0, r * 0.4], colour: c, power: 2, size: r * 1.7, spread: 70 });
        });
      });
      k.rod(r * 0.93, 0.5, 1.2, glow(c, 0.14, 'steady'));
      dome(k, r, h, c);
      k.lamp({ at: [0, 0, h * 0.5], colour: c, power: 0.5, size: r * 1.6, spread: 'all', name: 'steady' });
    });
  },
  'siren-bar'(k, s) {
    const w = s.size, d = w * 0.2, h = w * 0.17, domes = s.takes.shape === 'domes';
    k.block([-w / 2, -d / 2, 0], [w / 2, d / 2, h * 0.2], ['plastic', '#17181c'], { bevel: 1 });
    [-1, 1].forEach((side, n) => {
      const c = s.colours[n];
      k.move(side * w * 0.26, 0, h * 0.2, () => {
        for (const x of [-0.14, 0, 0.14]) {
          k.move(x * w, 0, h * 0.35, () => {
            k.on(
              { out: [0, 0, 1] },
              () => k.lathe([[w * 0.055, h * 0.1], [w * 0.03, -h * 0.1], [0, -h * 0.15]], 'chrome', { bevel: 0, crease: 80 })
            );
            k.ball(w * 0.02, [0, 0, 0], k.lit(c, n ? 'b' : 'a'));
          });
        }
        k.lamp({ at: [0, 0, h * 0.6], colour: c, power: 2.2, size: w * 0.16, spread: 'all', name: n ? 'b' : 'a' });
        if (domes) for (const x of [-0.14, 0, 0.14]) k.move(x * w, 0, 0, () => dome(k, w * 0.066, h * 0.95, c, 8));
        else k.block(
          [-w * 0.22, -d * 0.46, 0], [w * 0.22, d * 0.46, h * 0.8], { stuff: 'clear', colour: c, param: 0.4 }, { bevel: h * 0.12 }
        );
      });
    });
    k.block([-w * 0.035, -d * 0.5, 0], [w * 0.035, d * 0.5, h * 1.02], 'chrome', { bevel: 0.6 });
  },
  'speed-lamp'(k, s) {
    const r = s.size / 2, [a, b] = s.colours;
    k.lathe([[0, 0], [r * 1.25, 0], [r * 1.25, r * 0.35], [r, r * 0.6], [r * 0.9, r * 0.45]], 'chrome');
    k.lathe([[r * 0.92, r * 0.4], [r * 0.8, r * 0.95], [r * 0.45, r * 1.3], [0, r * 1.42]], glow(b, 0.4), { crease: 80 });
    k.lamp({ at: [0, 0, r * 1.4], colour: b, power: 0.9, size: r * 2.4, spread: 170 });
    k.tube(r * 1.12, r, r * 0.55, r * 0.7, glow(a, 0.3, 'steady'));
  },
};
