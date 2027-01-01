// Light along a line, the finer kinds: a scratched rod, fairy lights, glow wire, light from under a seam.
// They run along x from 0 to s.long; y is across, z off the surface.
import { blend, circle, hash, rect } from '../maker.js';
import { along, bolt, glass, glow, grown, heart, hoop, lead, screw, skin, star } from './bits.js';

const { PI, abs, ceil, cos, exp, floor, max, min, round, sin, sqrt } = Math;
const up = (k) => (abs(k.wayUp ?? 0) > 0.4 ? Math.sign(k.wayUp) : 0);

// A clip of clear plastic over something round, with its screw beside it
function saddle(k, x, r, z) {
  const w = max(1.2, r * 0.55), foot = r * 1.1;
  k.pipe([[x, -r - foot, 0.5], [x, -r - 0.3, 0.6], [x, -r - 0.2, z], [x, 0, z + r + 0.25], [x, r + 0.2, z], [x, r + 0.3, 0.6]],
    w * 0.5, { stuff: 'clear', colour: '#f2f6f8', param: 0.4 }, { sides: 6, step: 1.5, ends: 'round' });
  k.move(x, -r - foot, 0, () => {
    k.rod(foot * 0.8, 0, 1, { stuff: 'clear', colour: '#f2f6f8', param: 0.5 });
    k.move(0, 0, 1, () => screw(k, foot * 0.5));
  });
}
const cap = (k, x, way, r, z, colour, name) => k.on({ at: [x, 0, z], out: [way, 0, 0], up: [0, 0, 1] }, () => {
  k.lathe(
    [[0, 0], [r * 1.28, 0], [r * 1.28, r * 2.3], [r * 1.05, r * 2.6], [0, r * 2.6]], ['anodised', '#17181c'], { bevel: r * 0.15 }
  );
  for (let i = 0; i < 3; i++) k.tube(r * 1.31, r * 1.2, r * (0.9 + i * 0.4), r * (1.05 + i * 0.4), 'black');
  k.rod(r * 0.98, -0.25, 0.02, glow(colour, 0.6, name));
});

export const lines = {
  // Acrylic carries the light of one lamp along; it only comes out where somebody scratched it
  'light-pipe'(k, s) {
    const r = s.wide / 2, z = r + 1, { cut, every, ends } = s.takes, [a, b = a] = s.colours, L = s.long, both = ends > 1,
      hue = (t) => blend(a, b, t), n = min(28, max(3, ceil(L / 24))), reach = max(120, L * 0.7),
      bright = (t) => max(exp(-(t * L) / reach), both ? exp(-((1 - t) * L) / reach) : 0), frost = cut === 'frosted';
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = [(L * i) / n, (L * (i + 1)) / n];
      if (frost)
        k.pipe(
          along(...x, z), r, glow(hue(t), 0.1 + 0.3 * bright(t), 'main', { pattern: 'tube' }), { smooth: false, ends: 'none' }
        );
      else k.pipe(along(...x, z), r * 0.5, glow(hue(t), 0.02 + 0.07 * bright(t)), { smooth: false, ends: 'none', sides: 6 });
    }
    if (!frost) k.pipe(along(0, L, z), r, glass('#e4f2fa', 0.14), { smooth: false });
    const gap = max(every, L / 90, r * 0.6), marks = floor(L / gap);
    for (let i = 0; i < marks && !frost; i++) {
      const x = (i + 0.5) * gap, t = x / L, pen = glow(hue(t), 0.16 + 0.5 * bright(t));
      if (cut === 'rings') k.on({ at: [x, 0, z], out: [1, 0, 0] }, () => hoop(k, r * 0.98, r * 0.09, 0, pen, 5));
      else if (cut === 'dots') k.on({ at: [x, 0, z + r * 0.72], out: [0, 0, 1] }, () => k.rod(r * 0.24, -r * 0.6, r * 0.27, pen));
      else {
        const turns = k.fine(12, 8);
        k.pipe(Array.from({ length: turns + 1 }, (_, j) => {
          const w = (2 * PI * j) / turns;
          return [x + (gap * j) / turns - gap / 2, r * 0.99 * cos(w), z + r * 0.99 * sin(w)];
        }), r * 0.085, pen, { smooth: false, sides: 4, ends: 'none' });
      }
    }
    if (!s.closed) {
      cap(k, 0, -1, r, z, a, 'main');
      if (both) cap(k, L, 1, r, z, b, 'main');
      else
        k.on(
          { at: [L, 0, z], out: [1, 0, 0] },
          () => k.lathe([[0, 0], [r, 0], [r * 0.7, r * 0.5], [0, r * 0.6]], glow(b, 0.5), { crease: 70 })
        );
      for (const y of [-0.8, 0.8])
        lead(k, [[-r * 2.6, y, z], [-r * 3.6, y * 1.3, z * 0.7], [-r * 5, y * 1.2, 0.8]], 0.7, y < 0 ? '#141518' : '#c4161c');
    }
    const clips = max(2, round(L / 95));
    for (let i = 0; i < clips; i++) saddle(k, (L * (i + 0.5)) / clips, r, z);
    for (let i = 0; i < n; i += 2)
      k.lamp(
        {
          at: [(L * (i + 0.5)) / n, 0, z + r], colour: hue((i + 0.5) / n), power: 0.1 + 0.16 * bright(i / n), size: r
            * 4, spread: 'all'
        }
      );
  },

  // Two enamelled wires, twisted, and a tiny lamp in a drop of resin every few centimetres
  'fairy-lights'(k, s) {
    const { gap, shape, sag } = s.takes, L = s.long, n = max(2, round(L / gap)), down = -up(k), step = L / n,
      bow = n / max(1, round(n / 3)),
      drop = sag * step * 0.55 * down, r = min(4.4, gap * 0.13),
      at = (x) => {
        const t = (x / (bow * step)) % 1.000001;
        return [x, drop ? 4 * t * (1 - t) * drop : sag * 7 * sin((x / step) * 1.9 + 0.6), 1.6 + (drop ? 0 : 0.8 * sin(x * 0.21))];
      }, dense = min(5, step / 8), m = ceil(L / dense);
    for (const q of [0, 1]) k.pipe(Array.from({ length: m + 1 }, (_, i) => {
      const x = (L * i) / m, [px, y, z] = at(x), a = x * 0.55 + q * PI;
      return [px, y + 0.45 * cos(a), z + 0.45 * sin(a)];
    }), 0.34, ['enamel', q ? '#b06a2c' : '#c98a3c'], { smooth: false, sides: 5 });
    if (drop) for (let x = 0; x <= L + 1; x += bow * step) hook(k, min(L, x));
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step, colour = s.colours[i % s.colours.length], name = `run${i % 5}!twinkle`, [px, y, z] = at(x);
      k.move(px, y, z, () => {
        const hang = () => bulb(k, shape, r, colour, name, i);
        if (drop) k.on({ out: [0.08 * (hash(i) - 0.5), down, 0.22], up: [0, 0, 1] }, hang);
        else k.on({ out: [(hash(i) - 0.5) * 1.6, (hash(i + 9) - 0.5) * 2.2, 1] }, hang);
      });
    }
  },

  // A copper thread in glowing powder, in a coloured sleeve, held with drops of hot glue
  'el-wire'(k, s) {
    const { shape, swing, lines: many } = s.takes, L = s.long, r = s.wide / 2, runs = max(1, min(5, round(many))),
      step = max(2.2, L / 420);
    for (let q = 0; q < runs; q++) {
      const colour = s.colours[q % s.colours.length], off = (q - (runs - 1) / 2) * (r * 2 + 1.4),
        path = trace(shape, L, swing, step)
        .map(([x, y, z = 0]) => [x, y + off, z + r + 0.35]);
      const name = `run${q}`;
      k.pipe(path, r * 0.6, glow(colour, 0.42, name, { pattern: 'tube' }), { smooth: false, sides: k.fine(7, 5) });
      k.pipe(path, r, glass(blend(colour, '#ffffff', 0.35), 0.3), { smooth: false, sides: k.fine(8, 5) });
      const every = max(22, L / 30);
      let far = every / 2;
      path.forEach(([x, y, z], i) => {
        if (!i) return;
        far += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]);
        if (far < every) return;
        far = 0;
        k.lamp({ at: [x, y, z + r], colour, power: 0.05 / runs, size: r * 5, name, spread: 'all' });
      });
      const [ex, ey, ez] = path.at(-1);
      k.on(
        { at: [ex, ey, ez], out: [1, 0, 0] },
        () => k.lathe([[0, 0], [r * 1.25, 0], [r * 1.2, 5], [r * 0.6, 6.5], [0, 6.6]], ['shrink', '#101113'])
      );
      for (let i = round(26 / step); i < path.length - 4; i += round(52 / step)) k.move(path[i][0], path[i][1], 0, () => k.lathe(
        [
          [0, 0], [r * 1.5, 0], [r * 1.3, r * 0.5], [r * 0.8, r * 0.9], [0, r]
        ], { stuff: 'clear', colour: '#f6efdc', param: 0.16 }, { crease: 80, bevel: 0 }
      ));
    }
    // the small driver every glow wire hums with
    const w = r * 2 * runs + 5;
    k.block([-19, -w / 2, 0], [-5, w / 2, 5.4], ['abs', '#1b1c20'], { bevel: 0.8 });
    k.move(-12, 0, 5.4, () => k.text('INVERTER', ['ink', '#d8d8d2'], { size: 1.4, fit: 11 }));
    for (let q = 0; q < runs; q++) {
      const y = (q - (runs - 1) / 2) * (r * 2 + 1.4), [, y1, z1 = 0] = trace(shape, L, swing, step)[0];
      lead(k, [[-5.4, y, 2.6], [-2, y + y1 * 0.4, r + 0.4], [0.6, y + y1, z1 + r + 0.35]], r * 1.12, '#101113');
    }
  },

  // Whatever is in there, it is hot. The lips are bent sheet in the colour of the robot
  'seam-light'(k, s) {
    const { edge, open, heat } = s.takes, L = s.long, [hot, body] = s.colours, w = max(3.4, s.wide * 1.3), half = open / 2,
      n = max(8, min(260, round(L / k.fine(3, 8)))), noise = (i, a) => hash(i * 1.7 + a * 31) - 0.5,
      ragged = edge === 'torn' || edge === 'cracked', spots = [0.23, 0.61, 0.9];
    const warm = (t) => heat * max(...spots.map((q, i) => exp(-(((t - q - 0.04 * i) * L) ** 2) / 1800))),
      hue = (t) => blend(hot, '#ffe9b0', min(0.85, warm(t)));
    const parts = max(4, min(90, round(L / k.fine(7, 18)))),
      end = (t) => (s.closed ? 1 : min(1, sqrt(max(0, min(t, 1 - t) * L / 16)))),
      lean = (t) => (edge === 'cracked' ? 5 * sin(t * L * 0.031) + 3 * sin(t * L * 0.083 + 1) : 0);
    for (let i = 0; i < parts; i++) {
      const t0 = i / parts, t1 = (i + 1) / parts, t = (t0 + t1) / 2, m = 2,
        rows = [-1, 1].map((side) => Array.from({ length: m + 1 }, (_, j) => {
        const q = t0 + ((t1 - t0) * j) / m;
        return [q * L, lean(q) + side * (half * end(q) + 1.1 * end(q)), 0.18];
      }));
      skin(k, rows, glow(hue(t), 0.13 + 0.3 * warm(t), 'main!breathe'));
      }
    for (let i = 0, n = min(12, max(1, round(L / 45))); i < n; i++) {
      const t = (i + 0.5) / n;
      k.lamp(
        {
          at: [t * L, lean(t), 1.2], colour: hue(t), power: 0.05 + 0.1 * warm(t), size: 9 + open, name: 'main!breathe', spread: 160
        }
      );
    }
    const lip = edge === 'cracked' ? { stuff: 'rust', colour: '#14100e' } : { stuff: 'paint', colour: body ?? '#8a8d92' };
    for (const side of [-1, 1]) {
      const rows = [0, 1, 2, 3, 4].map((j) => Array.from({ length: n + 1 }, (_, i) => {
        const x = (L * i) / n, jag = ragged ? noise(i, side) * (edge === 'torn' ? 2.6 : 1.8) * (j < 3 ? 1 : 0.2) : 0,
          burnt = 1.2 + 3.4 * abs(noise(floor(i / 2), side + 9)) + 1.6 * abs(noise(i, side + 3)),
          y = [half, half + 0.35, half + 1, half + (edge === 'cracked' ? 1 + burnt * 0.4 : 2), half + (edge === 'cracked' ? 1 + burnt : w)][j],
          curl = edge === 'torn'
            ? 1.4 + 1.6 * abs(noise(i, side + 5)) : edge === 'cracked' ? 0.9 : 1.5,
          z = [0.25, curl, curl * 0.92, curl * 0.55, 0.05][j];
        return [x, lean(i / n) + side * (half * end(i / n) + (y - half + jag * (j ? 1 : 0.8)) * (0.3 + 0.7 * end(i / n))), z];
      }));
      skin(k, side > 0 ? rows : [...rows].reverse(), lip);
    }
    if (edge === 'bolted') for (let x = 8; x < L - 4; x += max(22, L / 40))
      for (const side of [-1, 1]) k.move(x, side * (half + w * 0.62), 0.4, () => bolt(k, 1.7));
    if (edge === 'stitched') for (let x = 6; x < L - 4; x += max(9, L / 70)) for (const side of [-1, 1]) {
      const y = half + 2.4, a = [x - 2.6 * side, -y, 0.9], b = [x + 2.6 * side, y, 0.9];
      k.pipe(
        [[a[0], a[1], 0.1], a, [x, 0, 2.3 + 0.35 * side], b, [b[0], b[1], 0.1]], 0.55,
        { stuff: 'cloth', colour: '#e6dcc4', pattern: 'braid', pitch: 0.8 }, { sides: 6, step: 0.9 }
      );
    }
    if (edge === 'cracked') branches(k, L, lean, half, hot);
  },
};

// A small brass hook that carries the wire
function hook(k, x) {
  k.move(x, 0, 0, () => {
    k.lathe([[0, 0], [2.3, 0], [2, 0.8], [0, 0.9]], 'brass');
    k.pipe(
      [[0, 0, 0.6], [0, 0, 3.2], [0, up(k) * 1.6, 3.7], [0, up(k) * 1.9, 2.2]], 0.42, 'brass',
      { sides: 6, step: 0.7, ends: 'round' }
    );
  });
}

// Along z, away from the wire
function bulb(k, shape, r, colour, name, n) {
  const stem = r * 0.5, frost = glow(colour, 0.3, name), core = glow(colour, 0.9, name);
  k.lathe([[0, 0], [r * 0.34, 0], [r * 0.3, stem], [0, stem]], 'copper', { bevel: 0.05 });
  const flat = (outline, thick = r * 0.62) => k.on({ at: [0, 0, stem + r * 1.05], out: [0, 1, 0], up: [0, 0, 1] }, () => {
    k.prism(outline, -thick / 2, thick / 2, frost, { bevel: thick * 0.36, crease: 40 });
    k.prism(grown(outline, 0.45), thick / 2 - 0.1, thick / 2 + 0.12, core, { bevel: 0 });
  });
  if (shape === 'star') flat(star(5, r * 1.25, r * 0.58));
  else if (shape === 'heart') flat(heart(r * 1.15, k.fine(26, 14)));
  else if (shape === 'ball') {
    k.ball(r, [0, 0, stem + r * 0.9], frost, { n: k.fine(16, 8) });
    k.ball(r * 0.4, [0, 0, stem + r * 1.55], core, { n: 8 });
  } else if (shape === 'lantern') {
    // paper on six hoops
    const line = Array.from(
      { length: 13 }, (_, i) => [r * (0.55 + 0.95 * sin((PI * i) / 12)) * (i % 2 ? 1.05 : 0.97), stem + (r * 2.4 * i) / 12]
    );
    k.lathe(line, { ...frost, pattern: 'none' }, { n: k.fine(18, 9), crease: 30, bevel: 0 });
    for (const z of [0, 2.4]) k.tube(r * 0.62, r * 0.4, stem + r * z - 0.3, stem + r * z + 0.4, ['paper', '#1a1410']);
    k.pipe([[0, 0, stem + r * 2.4], [0.3, 0, stem + r * 3.1]], r * 0.12, ['silk', colour], { sides: 5 });
  } else {
    const long = shape === 'icicle' ? 3.6 + 2.2 * hash(n * 7) : 1.9;
    k.lathe(
      [[0, stem], [r * 0.42, stem], [r * 0.7, stem + r * long * 0.4], [r * 0.55, stem + r * long * 0.75], [0, stem + r * long]],
      glass('#fff4dc', 0.3), { crease: 80, bevel: 0, n: k.fine(12, 7) }
    );
    k.lathe(
      [
        [0, stem], [r * 0.26, stem + 0.1], [r * 0.34, stem + r * long * 0.45],
        [0, stem + r * long * (shape === 'icicle' ? 0.94 : 0.72)]
      ],
      core, { crease: 80, bevel: 0, n: 7 }
    );
  }
  k.lamp({ at: [0, 0, stem + r * 1.1], colour, power: 0.1, size: r * 2.6, name, spread: 'all' });
}

// What a glow wire draws: → [[x, y, z], …]
function trace(shape, L, swing, step) {
  const out = [];
  if (shape === 'heartbeat') {
    const beat = max(46, swing * 5),
      one = [
        [0, 0], [0.3, 0], [0.36, 0.16], [0.42, 0], [0.47, -0.14], [0.52, 1], [0.58, -0.45], [0.63, 0], [0.72, 0.22], [0.8, 0],
        [1, 0]
      ],
      n = max(1, round(L / beat));
    for (let i = 0; i < n; i++) one.forEach(([t, y], j) => {
      if (i && !j) return;
      const last = out.at(-1), p = [((i + t) * L) / n, y * swing];
      // enough points between for the line to follow a bend
      const more = last ? max(1, ceil(Math.hypot(p[0] - last[0], p[1] - last[1]) / 7)) : 1;
      for (let q = 1; q <= more && last; q++)
        out.push([last[0] + ((p[0] - last[0]) * q) / more, last[1] + ((p[1] - last[1]) * q) / more]);
      if (!last) out.push(p);
    });
    return out;
  }
  const long = max(18, swing * 2.6), n = max(2, round(L / step)), turns = max(1, round(L / long));
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = t * turns * 2 * PI, x = t * L;
    if (shape === 'wave') out.push([x, swing * 0.5 * sin(a)]);
    else if (shape === 'zigzag') out.push([x, swing * (1 / PI) * Math.asin(sin(a) * 0.995)]);
    else if (shape === 'loops') out.push(
      [
        x + swing * 0.72 * sin(a) * min(1, 4 * min(t, 1 - t) * turns), swing * 0.5 * (1 - cos(a)) - swing * 0.5,
        0.9 * (1 + sin(a - 0.6))
      ]
    );
    else out.push([x, 0]);
  }
  return out;
}

// Cracks that run off to both sides, thinner and thinner
function branches(k, L, lean, half, hot) {
  const n = min(26, max(2, round(L / 24)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.3 + 0.5 * hash(i)) / n, side = i % 2 ? 1 : -1, long = 7 + 13 * hash(i * 3), way = (hash(i * 5) - 0.5) * 1.6,
      m = 6,
      line = Array.from({ length: m + 1 }, (_, j) => {
        const q = j / m;
        return [
          t * L + way * long * q + (hash(i * 11 + j) - 0.5) * 3.4 * min(1, j),
          lean(t) + side * (half + long * q) + (hash(i * 13 + j) - 0.5) * 2, 0.5 * (1 - q) + 0.12
        ];
      });
    for (const [wide, z, pen] of [[2.6, 0, { stuff: 'rust', colour: '#14100e' }], [0.85, 0.14, glow(hot, 0.3, 'main!breathe')]])
      skin(k, [-1, 1].map((e) => line.map((p, j) => {
      const a = line[max(0, j - 1)], b = line[min(m, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        w = (wide / 2) * sqrt(1 - j / m) + 0.05;
      return [p[0] - (e * w * (b[1] - a[1])) / l, p[1] + (e * w * (b[0] - a[0])) / l, max(0.06, p[2]) + z];
    })), pen);
  }
}
