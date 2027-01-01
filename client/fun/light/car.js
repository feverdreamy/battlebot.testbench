// Lamps off cars, lorries and tractors. Drawn with y up and z to whoever they look at (bits.js: ahead).
import { blend, circle, clamp, hash } from '../maker.js';
import {
  ahead, allen, arc, beam, bolt, bowl, eyelid, glass, glow, grown, heart, hoop, lead, lens, onLid, pool, rounded, screw, skin
} from './bits.js';

const { PI, abs, cos, hypot, max, min, round, sin, sqrt } = Math;

const casing = (how, colour) => (
  how === 'chrome' ? 'chrome' : how === 'body' ? ['gloss', colour ?? '#8a8d92'] : ['gloss', '#131418']
);

// A bent strip of steel that carries a lamp on a lid: foot, screw, upright. y = 0 is the middle of the lamp
function stand(k, { low, wide, deep = wide }) {
  k.block(
    [-wide / 2, -low, -deep / 2], [wide / 2, -low + 1.6, deep / 2], 'black-oxide', { bevel: 0.4, corner: wide * 0.2, axis: 'y' }
  );
  k.block([-wide * 0.3, -low + 1.4, -0.9 - deep * 0.1], [wide * 0.3, 0, 0.9 - deep * 0.1], 'black-oxide', { bevel: 0.3 });
  for (const x of [-1, 1])
    k.on({ at: [x * wide * 0.32, -low + 1.6, deep * 0.22], out: [0, 1, 0] }, () => screw(k, min(2.4, wide * 0.12)));
}
// The cable out of the back, down to the plate
const tail = (k, { back, low, r = 1.1 }) => lead(
  k, [[0, 0, -back], [0, -low * 0.12, -back * 1.3 - 2], [0.6, -low * 0.7, -back * 1.25 - 3], [1.2, -low + 0.6, -back * 1.1 - 6]], r
);

/** Glass with ribs pressed into its inside: a wavy skin over an outline that is w wide and h high */
function ribbed(k, w, h, z, stuff, { ribs = 12, deep = 0.5, dome = 0, lying = false } = {}) {
  const nx = ribs * k.fine(6, 3), ny = k.fine(8, 4), flip = (x, y) => (lying ? [y, x] : [x, y]), [a, b] = lying ? [h, w] : [w, h],
    rows = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => {
      const u = i / nx - 0.5, v = j / ny - 0.5, [x, y] = flip(u * a, v * b);
      return [x, y, z + deep * abs(sin(PI * ribs * (u + 0.5))) + dome * (1 - 4 * u * u) * (1 - 4 * v * v)];
    }));
  skin(k, lying ? rows.reverse() : rows, stuff);
}

// Two racers' strips of cloth tape, torn off by hand
function tape(k, w, h, z, how) {
  const cloth = { stuff: 'cloth', colour: '#eceae2' }, wide = h * 0.15;
  const strip = (long, turn, y, lift) => k.turned('z', turn, () => k.move(0, y, z + lift, () => {
    const torn = [-1, 1].map(
      (side) => Array.from(
        { length: 6 }, (_, j) => [side * (long / 2 + (hash(j * 3 + side + turn) - 0.5) * 2), side * (j / 5 - 0.5) * wide]
      )
    );
    k.prism([torn[0].concat(torn[1])], 0, 0.35, cloth, { bevel: 0 });
  }));
  if (how === 'cross') {
    const a = (Math.atan2(h, w) * 180) / PI, d = hypot(w, h) * 0.98;
    strip(d, a, 0, 0);
    strip(d, -a, 0, 0.36);
  }
  if (how === 'stripes') for (const y of [-0.26, 0, 0.26]) strip(w * 1.02, (hash(y * 9) - 0.5) * 3, y * h, 0);
}

export const car = {
  // Pressed glass in a frame with four screws, one or two side by side
  'headlamp-square'(k, s) {
    const { lamps: count, tape: how, lid, wiper, bucket } = s.takes, many = count >= 2 ? 2 : 1, [light, frame] = s.colours,
      W = s.size / many,
      w = W * 0.98, h = W * 0.72, d = W * 0.42, shell = bucket === 'chrome' ? ['chrome']
        : [casing(bucket, s.colours[2] ?? frame)], low = h * 0.5 + 3.4;
    ahead(k, 'front', () => {
      if (onLid(k)) { stand(k, { low, wide: s.size * 0.42, deep: d * 0.9 }); tail(k, { back: 0, low }); }
      for (let q = 0; q < many; q++) k.move((q - (many - 1) / 2) * W, 0, 0, () => {
        const out = rounded(w, h, h * 0.16), inn = rounded(w * 0.86, h * 0.82, h * 0.1), name = q ? 'far' : 'main';
        k.prism(rounded(w * 0.8, h * 0.76, h * 0.12), 0, d * 0.5, 'plastic', { bevel: 1 });
        k.prism(
          [rounded(w * 0.9, h * 0.88, h * 0.12), rounded(w * 0.8, h * 0.76, h * 0.12)], d * 0.42, d * 0.72, shell[0], { bevel: 0.4 }
        );
        k.prism(
          [out, inn], d * 0.6, d, frame === undefined ? 'chrome' : { stuff: 'chrome', colour: frame }, { bevel: min(1.6, w * 0.03) }
        );
        // the mirror is a bowl with a round lamp in it
        const a = w * 0.45, b = h * 0.43, n = k.fine(14, 7);
        skin(k, Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => {
          const x = (i / n) * 2 - 1, y = (j / n) * 2 - 1, r = min(1, hypot(x * 0.9, y * 0.72));
          return [x * a, y * b, d * (0.52 + 0.4 * r * r)];
        })), 'chrome');
        k.ball(h * 0.09, [0, 0, d * 0.66], glow(light, 0.9, name));
        k.rod(h * 0.1, d * 0.5, d * 0.62, 'brass');
        k.lathe([[0, d * 0.69], [h * 0.09, d * 0.68], [h * 0.105, d * 0.6]], ['chrome'], { bevel: 0 });
        pool(k, h * 0.11, h * 0.4, (r) => d * (0.56 + 1.2 * (r / h) ** 2), light, 0.12, name);
        ribbed(k, w * 0.865, h * 0.825, d * 0.9, glass('#f3f6f4', 0.17), { ribs: 11, deep: 0.55, dome: h * 0.035 });
        for (const y of [-0.21, 0.21])
          k.pipe(
            [[-w * 0.43, y * h, d * 0.97], [0, y * h, d * 0.98 + h * 0.02], [w * 0.43, y * h, d * 0.97]], 0.4,
            glass('#eef2f2', 0.4), { sides: 5 }
          );
        beam(k, { at: [0, 0, d * 1.1], colour: light, power: 1.5, halo: 0.45, size: h * 0.42, name, spread: 110 });
        for (const x of [-1, 1])
          for (const y of [-1, 1]) k.move(x * w * 0.455, y * h * 0.445, d, () => screw(k, h * 0.035, 'chrome', x * y * 30));
        k.move(0, 0, d * 1.03, () => tape(k, w * 0.86, h * 0.82, h * 0.035, how));
        eyelid(k, grown(rounded(w, h, h * 0.16), 0.96), d + 0.6, lid, { stuff: casing('body', s.colours[2] ?? '#c33b22') });
        if (wiper)
          k.joint('wiper', {
            kind: 'tick', at: [0, -h * 0.47, d + 1.4], axis: [0, 0, 1], range: [-52, 52], rate: 0.7, rest: 0.04,
            words: { wipe: true, calm: false, on: false, off: false }
          }, () => {
          k.move(0, -h * 0.47, d + 1.4, () => {
            k.lathe([[0, -0.8], [2, -0.8], [1.8, 1.2], [0, 1.4]], 'chrome');
            k.pipe([[0, 0, 0.6], [0, h * 0.2, 1.8], [0, h * 0.5, 1.4]], 0.6, 'stainless', { sides: 6 });
            k.block([-0.5, h * 0.16, 0], [0.5, h * 0.8, 1.2], 'rubber', { bevel: 0.2 });
            k.block([-0.9, h * 0.16, 1], [0.9, h * 0.8, 1.6], 'stainless', { bevel: 0.2 });
          });
        });
      });
    }, low);
  },

  // A lens like a fish's eye, black all round, and the ring of light that everybody looks at
  'angel-eyes'(k, s) {
    const R = s.size / 2, { rings, ring, brow } = s.takes, [light, dark, white = '#fff6e4'] = s.colours, d = R * 0.85,
      low = R + 3.2, black = { stuff: 'gloss', colour: dark };
    ahead(k, 'front', () => {
      if (onLid(k)) { stand(k, { low, wide: R * 0.95, deep: d * 0.8 }); tail(k, { back: 0, low }); }
      k.lathe(
        [
          [0, 0], [R * 0.5, 0], [R * 0.56, d * 0.1], [R * 0.86, d * 0.42], [R, d * 0.66], [R, d], [R * 0.93, d],
          [R * 0.9, d * 0.72], [R * 0.4, d * 0.3], [0, d * 0.3]
        ],
        black, { bevel: 0.4, crease: 34 }
      );
      if (k.near)
        for (let i = 0; i < 3; i++)
          k.tube(
            R * (0.61 + i * 0.09), R * 0.5, d * (0.12 + i * 0.1), d * (0.15 + i * 0.1), ['anodised', '#1c1d22'], { bevel: 0, n: 40 }
          );
      // a turbine of thin blades between lens and ring
      const blades = k.fine(24, 12);
      k.around(
        blades,
        () => k.prism(
          [[R * 0.44, -0.35], [R * 0.86, -0.5], [R * 0.86, 0.5], [R * 0.44, 0.35]], d * 0.36, d * 0.62,
          ['anodised-matt', '#2b2d33'], { bevel: 0 }
        )
      );
      k.tube(R * 0.47, R * 0.4, d * 0.3, d * 0.86, 'chrome', { bevel: 0.6 });
      k.lathe(bowl(R * 0.41, R * 0.3, d * 0.66, 12), lens('#dfeaf5', 0.16), { crease: 80, bevel: 0 });
      k.rod(R * 0.4, d * 0.4, d * 0.46, ['paint', '#0b0c10'], { bevel: 0 });
      pool(k, R * 0.13, R * 0.38, (r) => d * (0.47 + 0.6 * (r / R) ** 2), white, 0.2);
      k.ball(R * 0.12, [0, -R * 0.03, d * 0.62], glow(white, 0.8, 'main'));
      const each = min(3, max(1, round(rings)));
      for (let q = 0; q < each; q++) {
        const r = R * (0.8 - q * 0.17), pen = glow(light, 0.42, 'ring', { pattern: 'tube' }), z = d * 0.8 - q * d * 0.06,
          t = R * 0.052;
        if (ring === 'dots')
          for (let i = 0, n = round(26 - q * 6); i < n; i++)
            k.turned('z', (360 * i) / n, () => k.move(r, 0, z, () => k.rod(t * 0.85, -0.5, 0.7, glow(light, 0.6, 'ring'))));
        else if (ring === 'open') k.pipe(arc(r, -232, 52, 40, z), t, pen, { smooth: false, ends: 'round', sides: 8 });
        else if (ring === 'hexagon') k.pipe(
          [...circle(r * 1.04, 6, 0, 0, PI / 6)].map(([x, y]) => [x, y, z]), t, pen, { smooth: false, closed: true, sides: 8 }
        );
        else hoop(k, r, t, z, pen, 8);
      }
      k.around(8, () => k.lamp({ at: [R * 0.8, 0, d], colour: light, power: 0.06, size: R * 0.24, name: 'ring', spread: 150 }));
      beam(k, { at: [0, 0, d * 1.1], colour: white, power: 0.9, halo: 0.16, size: R * 0.34, name: 'main', spread: 80 });
      k.lathe([[R * 0.95, d * 0.96], ...bowl(R * 0.93, R * 0.14, d, 8)], glass('#f2f7fb', 0.07), { crease: 80, bevel: 0 });
      hoop(k, R * 0.97, R * 0.045, d, 'chrome', 10);
      if (brow > 0)
        eyelid(
          k, circle(R * 1.0, 40), d + R * 0.15, clamp(brow) * 0.62,
          { slant: -(k.way.inside?.[0] ?? 0) * clamp(brow) * 0.55, stuff: black }
        );
    }, low);
  },

  // For a roof: tube, clamps, a harness taped to it, and as many lamps as fit
  'spot-bar'(k, s) {
    const { lamps: want, shape, cover } = s.takes, n = min(9, max(1, round(want))), W = s.size, r = min((W / n) * 0.44, W * 0.13),
      [light, metal] = s.colours,
      d = r * 0.95, bar = max(1.8, r * 0.2), y0 = 0, low = r + bar * 2.6 + 1.5, step = n > 1 ? (W - r * 2.1) / (n - 1) : 0;
    ahead(k, 'front', () => k.move(0, 0, onLid(k) ? 0 : d * 0.62 + bar, () => {
      const lift = 0, wall = d * 0.62 + bar;
      k.pipe([[-W / 2, y0 - r - bar, lift], [W / 2, y0 - r - bar, lift]], bar, ['powder', metal], { smooth: false, sides: 16 });
      for (const x of [-1, 1]) {
        k.on(
          { at: [(x * W) / 2, y0 - r - bar, 0], out: [x, 0, 0] },
          () => k.lathe([[0, 0], [bar * 1.06, 0], [bar, 1.4], [0, 1.8]], 'rubber')
        );
        // the legs: on a lid under the bar, on a wall behind it
        k.move(x * W * 0.36, y0 - r - bar, 0, () => {
          k.on({ out: [1, 0, 0] }, () => k.tube(bar * 1.35, bar, -bar * 0.9, bar * 0.9, 'black-oxide'));
          if (onLid(k)) {
            k.block([-bar * 0.9, -low + r + bar, -bar * 0.4], [bar * 0.9, -bar, bar * 0.4], 'black-oxide', { bevel: 0.3 });
            k.block(
              [-bar * 1.8, -low + r + bar, -bar * 1.9], [bar * 1.8, -low + r + bar + 1.3, bar * 1.9], 'black-oxide',
              { bevel: 0.3, axis: 'y', corner: bar * 0.6 }
            );
            for (const z of [-1, 1])
              k.on({ at: [0, -low + r + bar + 1.3, z * bar * 1.25], out: [0, 1, 0] }, () => allen(k, bar * 0.45));
          } else {
            k.block(
              [-bar * 1.9, -bar * 1.9, -wall], [bar * 1.9, bar * 1.9, 1.6 - wall], 'aluminium', { bevel: 0.3, corner: bar * 0.6 }
            );
            k.rod(bar * 0.8, 1.4 - wall, -bar * 0.8, 'aluminium');
            for (const y of [-1, 1]) k.move(0, y * bar * 1.35, 1.6 - wall, () => screw(k, bar * 0.36));
          }
        });
      }
      const loom = [];
      for (let i = 0; i <= n * 4; i++)
        loom.push([-W * 0.47 + (W * 0.94 * i) / (n * 4), y0 - r - bar - 0.8 * sin(i * 1.7), -bar - 1.1]);
      lead(k, loom, 0.9);
      for (let i = 0; i < n; i++) k.move((i - (n - 1) / 2) * step, y0, 0, () => {
        spot(k, { r, d, shape, cover, light, metal, name: `run${i % 6}`, seed: i });
        k.block([-bar * 0.7, -r - bar, -bar * 0.5], [bar * 0.7, -r * 0.6, bar * 0.5], 'black-oxide', { bevel: 0.3 });
        lead(k, [[0, -r * 0.2, -d * 0.45], [r * 0.12, -r * 0.5, -d * 0.75], [r * 0.1, -r - bar, -bar - 1.4]], 0.75);
        if (i + 1 < n)
          k.on({ at: [step / 2, -r - bar, 0], out: [1, 0, 0] }, () => k.tube(bar * 1.25, bar, -0.9, 0.9, ['nylon', '#1b1c1f']));
      });
    }), low);
  },

  // Red glass with ribs, a chrome frame, lamps behind it that one can count
  'tail-light'(k, s) {
    const W = s.size, { shape, share, frame } = s.takes, [red, second] = s.colours, metal = casing(frame, s.colours[2]),
      look = tailShape(shape, W), d = W * (shape === 'long' ? 0.16 : 0.26),
      [ox, oy] = [0, 1].map((c) => max(...look.map((p) => abs(p[c])))), low = oy + 2.6;
    ahead(k, 'back', () => {
      if (onLid(k)) stand(k, { low, wide: min(ox * 1.1, 22), deep: 12 });
      const inner = grown(look, 0.9);
      k.prism(grown(look, 0.97), 0, d * 0.62, 'plastic', { bevel: 0.5, crease: 40 });
      k.prism([look, inner], 0, d, metal, { bevel: min(1, W * 0.016), crease: 40 });
      k.prism(grown(look, 0.89), d * 0.62, d * 0.66, 'chrome', { bevel: 0, crease: 40 });
      const inside = (x, y, room = 0) => within(inner, x, y, room), step = max(3.2, min(min(ox, oy) * 0.42, W * 0.11)), dots = [];
      for (let y = -Math.floor(oy / step) * step; y <= oy; y += step)
        for (let x = -Math.floor(ox / step) * step; x <= ox; x += step)
        if (inside(x, y, step * 0.42)) dots.push([x, y]);
      const split = -ox + 2 * ox * (1 - clamp(share)), side = Math.sign(k.way.outside?.[0] || 1);
      const isSecond = (x) => share > 0 && x * side > split;
      for (const [x, y] of dots) {
        const turn = isSecond(x);
        k.move(x, y, d * 0.66, () => {
          if (k.near) k.lathe([[step * 0.42, step * 0.3], [step * 0.16, 0]], 'chrome', { bevel: 0, n: 10, inside: true });
          k.lathe(
            [[0, 0], [step * 0.17, 0], [step * 0.17, step * 0.12], [0, step * 0.32]],
            glow(turn ? second : red, 0.45, turn ? 'turn' : 'main'), { crease: 80, bevel: 0, n: 10 }
          );
        });
      }
      // the glass, moulded in one piece of two colours, ribs outside
      const lens = (colour, keep) => {
        const n = k.fine(34, 16), rows = [];
        for (let j = 0; j <= n; j++) {
          const y = -oy + (2 * oy * j) / n, [a, b] = span(inner, y, keep);
          if (!(b - a > 0.2)) continue;
          rows.push(Array.from({ length: 21 }, (_, i) => {
            const x = a + ((b - a) * i) / 20;
            return [
              x, y, d * 0.98 + d * 0.32 * (1 - (x / ox) ** 2) * (1 - (y / oy) ** 2) + W * 0.012 * abs(sin((y / oy) * PI * 5))
            ];
          }));
        }
        if (rows.length > 1) skin(k, rows, glass(colour, 0.36));
      };
      const halves = shape === 'heart' ? [(x) => x <= 0, (x) => x >= 0] : [() => true];
      for (const half of halves) if (share > 0) {
        lens(red, (x) => half(x) && x * side <= split);
        lens(second, (x) => half(x) && x * side > split);
      } else lens(red, half);
      beam(k, { at: [0, 0, d * 1.3], colour: red, power: 0.5, halo: 0.07, size: min(ox, oy) * 1.2, spread: 150 });
      if (share > 0)
        k.lamp({ at: [side * ox * 0.7, 0, d * 1.3], colour: second, power: 0.06, size: min(ox, oy), name: 'turn', spread: 150 });
      if (shape !== 'heart' && shape !== 'round')
        for (const x of [-1, 1])
          k.move(x * ox * (shape === 'wedge' ? 0.78 : 0.97) * 0.97, 0, d, () => screw(k, W * 0.014, 'chrome'));
    }, low);
  },

  // On a rubber stalk that gives when somebody runs into it
  indicator(k, s) {
    const L = s.size, { shape, stalk, body } = s.takes, [amber, colour] = s.colours, neck = L * clamp(stalk, 0.1, 0.85),
      h = L - neck, metal = casing(body, colour), r = h * 0.5;
    k.lathe([[0, 0], [L * 0.19, 0], [L * 0.19, 1.4], [L * 0.13, 2.6], [0, 2.6]], metal === 'chrome' ? 'chrome' : 'plastic');
    k.facing({ z: 'off', y: onLid(k) ? 'front' : 'up' }, () => {
      const n = max(3, round(neck / 3.2)), line = [];
      for (let i = 0; i <= n * 2; i++)
        line.push([L * (0.085 - 0.02 * (i / n / 2)) * (i % 2 ? 1.14 : 0.94), 2 + ((neck - 2) * i) / (n * 2)]);
      k.joint('stalk', { kind: 'spring', stiff: 900, damp: 7, most: 16, gain: 0.8 }, () => {
        k.lathe(line, 'rubber', { bevel: 0, crease: 70 });
        // the lamp looks to the front and to the back alike; on a wall up and down is all one
        const face = onLid(k) ? [0, 1, 0] : [0, 0, 1], along = onLid(k) ? [0, 0, 1] : [0, 1, 0];
        k.on(
          { at: onLid(k) ? [0, 0, neck + r * 0.86] : [0, 0, neck], out: face, up: along },
          () => blinker(k, { shape, r, amber, metal, both: onLid(k) })
        );
      });
    });
  },
};

function spot(k, { r, d, shape, cover, light, metal, name, seed }) {
  const shell = ['powder', metal], square = shape === 'square', covered = cover === 'smile' || cover === 'cross',
    face = square ? rounded(r * 1.9, r * 1.7, r * 0.22) : circle(r, k.round(r));
  if (square) k.prism(grown(face, 0.9), -d * 0.45, d * 0.4, shell, { bevel: 1 });
  else
    k.lathe(
      [[0, -d * 0.55], [r * 0.4, -d * 0.55], [r * 0.72, -d * 0.34], [r * 0.94, d * 0.05], [r, d * 0.4], [r * 0.9, d * 0.42]], shell,
      { crease: 30, bevel: 0 }
    );
  if (square && k.near)
    for (let i = -3; i <= 3; i++)
      k.block([i * r * 0.24 - 0.4, -r * 0.7, -d * 0.62], [i * r * 0.24 + 0.4, r * 0.7, -d * 0.4], shell, { bevel: 0.1 });
  if (square) k.prism([face, grown(face, 0.88)], d * 0.36, d * 0.62, shell, { bevel: r * 0.05, crease: 40 });
  else k.tube(r, r * 0.88, d * 0.36, d * 0.62, 'chrome', { n: k.fine(40, 18) });
  if (square) for (let i = -1; i <= 1; i++) for (const y of [-0.38, 0.38]) k.move(i * r * 0.54, y * r, d * 0.4, () => {
    k.lathe([[r * 0.25, r * 0.16], [r * 0.14, r * 0.02], [0, 0.02]], 'chrome', { bevel: 0, crease: 70, inside: true });
    k.lathe([[0, 0.1], [r * 0.09, 0.1], [0, r * 0.1]], glow(light, 1, name), { bevel: 0, n: 8 });
  });
  else {
    k.lathe(
      [[r * 0.88, d * 0.42], [r * 0.7, d * 0.12], [r * 0.4, 0], [0, -d * 0.03]], 'chrome', { bevel: 0, crease: 80, inside: true }
    );
    k.ball(r * 0.12, [0, 0, d * 0.18], glow(light, 1, name));
    pool(k, r * 0.14, r * 0.62, (q) => d * (0.02 + 0.2 * (q / r) ** 2), light, 0.22, name);
    // the bridge that keeps the lamp from blinding whoever looks straight in
    k.lathe([[0, d * 0.37], [r * 0.15, d * 0.35], [r * 0.16, d * 0.27]], 'chrome', { bevel: 0 });
    for (const t of [0, 180])
      k.turned('z', t, () => k.block([r * 0.1, -0.35, d * 0.32], [r * 0.9, 0.35, d * 0.38], 'chrome', { bevel: 0 }));
  }
  k.prism(grown(face, 0.885), d * 0.5, d * 0.54, glass('#eef5f7', 0.1), { bevel: 0, crease: 40 });
  beam(
    k,
    {
      at: [0, 0, d * 0.75], colour: light, power: covered ? 0.05 : 0.8, halo: covered ? 0 : 0.13, size: r * 0.55, name, spread: 100
    }
  );
  if (cover === 'grille') {
    for (let i = -3; i <= 3; i++) {
      const x = i * r * 0.27, h = square ? r * 0.8 : sqrt(max(0.05, 0.95 - (x / r) ** 2)) * r;
      k.pipe([[x, -h, d * 0.62], [x, 0, d * 0.78], [x, h, d * 0.62]], r * 0.028, 'stainless', { sides: 6, step: 2 });
    }
    k.pipe([[-r * 0.92, 0, d * 0.64], [0, 0, d * 0.82], [r * 0.92, 0, d * 0.64]], r * 0.028, 'stainless', { sides: 6, step: 2 });
  } else if (cover !== 'none') {
    // a vinyl cover with elastic, as on every rally car waiting for the night
    const vinyl = { stuff: 'gloss', colour: cover === 'smile' ? '#ffd21a' : '#f1efe8' },
      ink = cover === 'smile' ? '#141414' : '#c3160e', z = d * 0.66 + r * 0.1;
    k.lathe(
      square ? [[0, 0], [0.1, 0]] : [
        [r * 1.03, d * 0.3], [r * 1.05, d * 0.42], [r * 1.05, d * 0.62], ...bowl(r * 1.0, r * 0.1, d * 0.66, 6)
      ],
      vinyl, { crease: 40, bevel: 0 }
    );
    if (square) k.prism(grown(face, 1.05), d * 0.3, z, vinyl, { bevel: r * 0.08, crease: 40 });
    k.move(0, 0, z + 0.12, () => {
      const print = { stuff: 'vinyl', colour: ink };
      if (cover === 'smile') {
        for (const x of [-0.3, 0.3])
          k.move(x * r, r * 0.24, 0, () => k.scaled(0.62, 1, 1, () => k.rod(r * 0.16, -0.05, 0.12, print, { bevel: 0 })));
        k.pipe(arc(r * 0.6, 205, 335, 16, 0.02), r * 0.055, print, { smooth: false, ends: 'round', sides: 6 });
      } else for (const t of [45, -45]) k.turned(
        'z', t + (hash(seed) - 0.5) * 8,
        () => k.block([-r * 0.72, -r * 0.09, -0.05], [r * 0.72, r * 0.09, 0.14 + (t > 0 ? 0.05 : 0)], print, { bevel: 0 })
      );
    });
  }
}

function tailShape(shape, W) {
  if (shape === 'long') return rounded(W, W * 0.26, W * 0.08);
  if (shape === 'heart') return heart(W * 0.5, 44);
  if (shape === 'bars') return rounded(W, W * 0.56, W * 0.03);
  if (shape === 'wedge')
    return [
      [-0.5, -0.13], [-0.46, -0.17], [0.34, -0.17], [0.5, 0.1], [0.48, 0.15], [0.42, 0.17], [-0.3, 0.1], [-0.46, 0]
    ].map(([x, y]) => [x * W, y * W]);
  return circle(W / 2, 48);
}
// Between which x an outline lies at a height, of what `keep` lets through
function span(line, y, keep) {
  const hits = [];
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    if (p[1] > y !== q[1] > y) hits.push(p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]));
  });
  if (hits.length < 2) return [0, 0];
  let [a, b] = [min(...hits), max(...hits)];
  const n = 60;
  let first = null, last = null;
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    if (keep(x) && (i === 0 || i === n || within(line, x, y, -1))) { first ??= x; last = x; }
  }
  return first === null ? [0, 0] : [first, last];
}
function within(line, x, y, room) {
  let inn = false, near = Infinity;
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length], dx = q[0] - p[0], dy = q[1] - p[1],
      t = clamp(((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1));
    near = min(near, hypot(p[0] + dx * t - x, p[1] + dy * t - y));
    if (p[1] > y !== q[1] > y && x < p[0] + (dx * (y - p[1])) / dy) inn = !inn;
  });
  return inn && near > room;
}

// The glowing head of an indicator. Middle at 0, looks along z, and along -z too when both
function blinker(k, { shape, r, amber, metal, both }) {
  const pen = glass(amber, 0.5), lamp = (z) => {
    k.lathe([[r * 0.3, z - r * 0.1], [r * 0.16, z - r * 0.02], [0, z]], 'chrome', { bevel: 0 });
    k.ball(r * 0.17, [0, 0, z + r * 0.1], glow(amber, 0.95));
  };
  const flat =
    {
      arrow: [
        [-0.95, 0.34], [0.05, 0.34], [0.05, 0.8], [1, 0], [0.05, -0.8], [0.05, -0.34], [-0.95, -0.34]
      ], drop: Array.from({ length: 30 }, (_, i) => {
    const a = (2 * PI * i) / 30;
    return [0.72 * sin(a) * (0.55 + 0.45 * cos(a / 2) ** 2), -cos(a) * 0.95 + 0.05];
  }) }[shape];
  if (flat) {
    const out = flat.map(([x, y]) => [x * r, y * r]).reverse(), thick = r * 0.34;
    k.prism(out, -thick, thick * 0.1, metal, { bevel: 0.6 });
    k.prism([out, grown(out, 0.8)], 0, thick * 0.55, metal, { bevel: 0.4 });
    k.prism(grown(out, 0.8), thick * 0.12, thick * 0.2, glow(amber, 0.16), { bevel: 0 });
    for (const x of shape === 'arrow' ? [-0.62, -0.2, 0.22, 0.58] : [-0.1])
      k.move(x * r * (shape === 'arrow' ? 1 : 0), 0, thick * 0.2, () => k.ball(r * 0.1, [0, 0, 0.4], glow(amber, 1)));
    k.prism(grown(out, 0.8), thick * 0.42, thick * 0.72, pen, { bevel: thick * 0.2 });
  } else {
    const bullet = shape === 'bullet';
    k.lathe(
      bullet ? [[0, -r * 1.05], [r * 0.4, -r * 0.92], [r * 0.7, -r * 0.5], [r * 0.8, 0], [r * 0.8, r * 0.25]]
        : [[0, -r * 0.35], [r * 0.7, -r * 0.35], [r * 0.95, -r * 0.05], [r * 0.95, r * 0.12]],
      metal, { crease: 60 }
    );
    const R = bullet ? r * 0.8 : r * 0.95, z = bullet ? r * 0.25 : r * 0.12;
    k.lathe(
      [[R, z - 0.8], [R * 1.04, z - 0.8], [R * 1.04, z + 0.6], [R * 0.9, z + 0.6]], metal === 'chrome' ? 'chrome' : 'black-oxide',
      { bevel: 0.2 }
    );
    lamp(z);
    const rings = 5;
    k.lathe(Array.from({ length: rings * 4 + 1 }, (_, i) => {
      const t = i / (rings * 4), a = (PI / 2) * t;
      return [R * 0.92 * cos(a), z + R * 0.5 * sin(a) + (i % 4 === 2 ? r * 0.02 : 0)];
    }), pen, { crease: 80, bevel: 0 });
  }
  k.lamp({ at: [0, 0, r * 0.7], colour: amber, power: 0.5, size: r * 1.5, spread: both ? 'all' : 160 });
}
