// Machinery that moves for the fun of it: a wind-up key, a train of gears, a blower.
import { clamp } from '../maker.js';
import { PI, cos, curve, fixing, nut, screw, seat, sin } from './bits.js';

const { atan2, hypot, max, min, round } = Math, TAU = 2 * PI;
const paint = (colour) => ({ stuff: 'gloss', colour });

// ---- a key in its back ---------------------------------------------------------------------------------------------

const loop = (f, n = 40) => Array.from({ length: n }, (_, i) => f((TAU * i) / n));
// Bows, 1 high, standing on 0. Each a list of closed lines
const BOWS = {
  clover: () => [[0, 0.68], [-0.27, 0.3], [0.27, 0.3]].map(([x, z]) => loop((a) => [x + 0.21 * cos(a), z + 0.21 * sin(a)], 28)),
  butterfly: () => [-1, 1].map((q) => loop((a) => {
    const r = 0.27 + 0.05 * cos(2 * a) + 0.07 * sin(a) + 0.03 * cos(a);
    return [q * (0.31 + r * cos(a) * 1.1), 0.4 + r * sin(a) * 1.02 + 0.05 * cos(a)];
  })),
  heart: () => [
    loop((a) => [0.5 * sin(a) ** 3 * 1.05, 0.5 + 0.034 * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a))], 56)
  ],
};
const flatBar = (w, t) => [
  [-w, -t * 0.55], [-w * 0.55, -t], [w * 0.55, -t], [w, -t * 0.55], [w, t * 0.55], [w * 0.55, t], [-w * 0.55, t], [-w, t * 0.55]
];

const key = (k, s) => {
  const S = s.size * 0.8, [gold, dark = '#2a2c31'] = s.colours, metal = { stuff: 'gilt', colour: gold }, kind = s.takes.kind,
    neck = S * s.takes.stem;
  // the plate it goes into, with a real square hole
  k.lathe([[S * 0.075, 0], [S * 0.27, 0], [S * 0.27, S * 0.018], [S * 0.235, S * 0.034], [S * 0.15, S * 0.04], [S * 0.13, S * 0.075], [S * 0.1, S * 0.085], [S * 0.075, S * 0.07]],
    metal, { closed: true, crease: 24, bevel: 0.2 });
  k.rod(S * 0.08, 0, S * 0.03, 'black');
  k.around(3, () => k.move(S * 0.2, 0, S * 0.034, () => screw(k, fixing(S) * 0.85, 'steel', { slot: 'slot' })), { from: 30 });
  k.joint('key', { kind: 'spin', speed: s.takes.speed, always: true, words: { on: true, off: false }, axis: [0, 0, 1] }, () => {
    k.prism(
      [[[-S * 0.042, -S * 0.042, 0.4], [S * 0.042, -S * 0.042, 0.4], [S * 0.042, S * 0.042, 0.4], [-S * 0.042, S * 0.042, 0.4]]],
      S * 0.02, S * 0.13, 'steel', { bevel: 0.2 }
    );
    k.lathe(
      [
        [0, S * 0.12], [S * 0.06, S * 0.12], [S * 0.075, S * 0.14], [S * 0.06, S * 0.17], [S * 0.05, S * 0.18], [S * 0.045, neck],
        [S * 0.07, neck + S * 0.02], [S * 0.06, neck + S * 0.05], [0, neck + S * 0.05]
      ],
      metal, { crease: 40 }
    );
    if (kind === 'crank') {
      const arm = S * 0.42; k.on({ at: [0, 0, neck + S * 0.03], out: [0, 0, 1] }, () => {
        k.prism(
          [
            [
              [-S * 0.09, -S * 0.065, S * 0.06], [arm + S * 0.05, -S * 0.045, S * 0.045], [arm + S * 0.05, S * 0.045, S * 0.045],
              [-S * 0.09, S * 0.065, S * 0.06]
            ]
          ],
          0, S * 0.045, metal, { bevel: 0.6 }
        );
        k.move(0, 0, S * 0.045, () => nut(k, S * 0.1, S * 0.05, 'steel'));
        k.move(arm, 0, S * 0.045, () => { k.rod(S * 0.028, 0, S * 0.33, 'steel');
          k.lathe(
            [
              [0, S * 0.03], [S * 0.05, S * 0.03], [S * 0.075, S * 0.09], [S * 0.07, S * 0.19], [S * 0.052, S * 0.26],
              [S * 0.03, S * 0.3], [0, S * 0.3]
            ],
            { stuff: 'wood', colour: dark === '#2a2c31' ? '#7a4422' : dark }, { crease: 60 }
          );
          });
      });
      return;
    }
    k.on({ at: [0, 0, neck + S * 0.02], out: [0, 1, 0], up: [0, 0, 1] }, () => {
      const H = S * (kind === 'butterfly' ? 0.86 : 0.9);
      for (const line of BOWS[kind]())
        k.sweep(
          line.map(([x, z]) => [x * H, z * H, 0]), flatBar(S * 0.052, S * 0.03), metal,
          { closed: true, smooth: false, up: [0, 0, 1], crease: 40 }
        );
      // where the loops meet, and a stiffening rib
      if (kind === 'clover')
        k.on(
          { at: [0, 0.4 * H, 0] },
          () => k.lathe([[0, -S * 0.034], [S * 0.075, -S * 0.034], [S * 0.075, S * 0.034], [0, S * 0.034]], metal, { bevel: 0.6 })
        );
      if (kind === 'butterfly')
        k.lathe([[0, -S * 0.03], [S * 0.1, -S * 0.03], [S * 0.1, S * 0.03], [0, S * 0.03]], metal, { bevel: 0.6, v: 0.4 * H });
      k.block([-S * 0.05, 0, -S * 0.03], [S * 0.05, H * (kind === 'heart' ? 0.12 : 0.42), S * 0.03], metal, { bevel: 0.5 });
      if (kind === 'heart') k.block([-S * 0.022, H * 0.05, -S * 0.018], [S * 0.022, H * 0.72, S * 0.018], metal, { bevel: 0.4 });
    });
  });
};

// ---- gears that drive nothing ----------------------------------------------------------------------------------------

const TEETH = [28, 13, 21, 10, 17, 11, 24, 9];

/** Gears of module 1 that mesh: [{ x, y, z: teeth, of: whom it meshes with, phase: angle of its first tooth }] */
export function train(count, rnd) {
  const set = [{ x: 0, y: 0, z: TEETH[0], of: -1, phase: 0, way: 1 }];
  for (let n = 1; n < count; n++) {
    const z = TEETH[n % TEETH.length] + round(rnd() * 3); let best = null;
    for (let of = 0; of < set.length; of++) for (let q = 0; q < 40; q++) {
      const p = set[of], a = (TAU * (q + rnd())) / 40, d = (p.z + z) / 2 + 0.06, x = p.x + d * cos(a), y = p.y + d * sin(a);
      if (set.some((o, i) => i !== of && hypot(o.x - x, o.y - y) < (o.z + z) / 2 + 2.6)) continue;
      const all = [...set, { x, y, z }], w = max(...all.map((o) => o.x + o.z / 2)) - min(...all.map((o) => o.x - o.z / 2)),
        h = max(
          ...all.map((o) => o.y + o.z / 2)
        ) - min(...all.map((o) => o.y - o.z / 2)), score = max(w, h * 1.5) + (of < n - 1 ? 1.5 : 0) + rnd() * 2;
      if (!best || score < best.score) best = { score, x, y, z, of, a };
    }
    if (!best) break;
    // a tooth of the one stands where the other has a gap
    const p = set[best.of], pa = TAU / p.z, pb = TAU / z, frac = (best.a - p.phase) / pa, b = 0.5 - frac;
    set.push({ x: best.x, y: best.y, z, of: best.of, phase: best.a + PI - b * pb, way: -p.way });
  }
  return set;
}
const gearLine = (z, phase, m) => Array.from({ length: z }, (_, i) => {
  const c = phase + (TAU * i) / z, p = PI / z, r = (z / 2) * m;
  return [
    [r - 1.15 * m, -0.68], [r, -0.47], [r + 0.9 * m, -0.22], [r + 0.9 * m, 0.22], [r, 0.47], [r - 1.15 * m, 0.68]
  ].map(([q, w]) => [q * cos(c + w * p), q * sin(c + w * p)]);
}).flat();
const ringOf = (r, n) => Array.from({ length: n }, (_, i) => [r * cos((-TAU * i) / n), r * sin((-TAU * i) / n)]);
function windows(kind, r, hub) {
  if (r < hub * 2.1) return [];
  if (kind === 'solid') {
    const q = (r + hub) / 2, h = min((r - hub) * 0.32, q * 0.42), n = max(3, Math.floor((PI * q) / (h * 1.45)));
    return Array.from(
      { length: n }, (_, i) => ringOf(h, 18).map(([x, y]) => [x + q * cos((TAU * i) / n), y + q * sin((TAU * i) / n)])
    );
  }
  const n = kind === 'clock' ? 5 : 4, bar = r * (kind === 'clock' ? 0.075 : 0.15);
  return Array.from({ length: n }, (_, i) => {
    const a = (TAU * i) / n, b = a + TAU / n, out = [], g = bar / r, h = bar / hub / 1.35;
    for (let q = 0; q <= 9; q++) { const w = b - g - ((b - a - 2 * g) * q) / 9; out.push([r * cos(w), r * sin(w)]); }
    for (let q = 0; q <= 4; q++) {
      const w = a + h + ((b - a - 2 * h) * q) / 4;
      out.push([hub * 1.35 * cos(w), hub * 1.35 * sin(w)]);
    }
    return out;
  });
}
const bar = ([x, y], [u, v], r) => {                         // a bar with round ends from one place to another
  const a = atan2(v - y, u - x), n = 10;
  return [[u, v, a - PI / 2], [x, y, a + PI / 2]].flatMap(
    ([p, q, from]) => Array.from({ length: n + 1 }, (_, i) => [p + r * cos(from + (PI * i) / n), q + r * sin(from + (PI * i) / n)])
  );
};

const gears = (k, s) => {
  const set = train(clamp(round(s.takes.count_of), 1, 8), s.rnd), left = min(...set.map((g) => g.x - g.z / 2)),
    right = max(...set.map((g) => g.x + g.z / 2)),
    low = min(
      ...set.map((g) => g.y - g.z / 2)
    ), high = max(
      ...set.map((g) => g.y + g.z / 2)
    ), m = s.size / (right - left + 2), S = s.size, thick = max(1, S * 0.022), z0 = S * 0.05, hub = max(1.5, S * 0.03);
  const at = set.map((g) => [(g.x - (left + right) / 2) * m, (g.y - (low + high) / 2) * m]), kinds = s.takes.kind, metal = (i) => {
    const c = s.colours[i % s.colours.length];
    return { stuff: /^#[89a-f][0-9a-f][89a-f][0-9a-f][89a-f]/i.test(c) ? 'steel' : 'brass', colour: c };
  };
  set.forEach((g, i) => {
    if (g.of >= 0)
      k.prism(
        [bar(at[g.of], at[i], hub * 1.9)], 0, z0 * 0.55, { stuff: 'black-oxide', colour: '#34373e' }, { bevel: 0.4, crease: 40 }
      );
  });
  if (set.length === 1)
    k.lathe(
      [[0, 0], [hub * 2.6, 0], [hub * 2.6, z0 * 0.55], [0, z0 * 0.55]], { stuff: 'black-oxide', colour: '#34373e' }, { bevel: 0.4 }
    );
  set.forEach((g, i) => {
    const [x, y] = at[i], r = (g.z / 2) * m, big = r > hub * 3.4,
      kind = kinds === 'mixed' ? ['clock', 'solid', 'crossed'][i % 3] : kinds;
    k.move(x, y, 0, () => {
      k.rod(hub * 0.6, 0, z0 + thick * 2.6, 'steel');
      k.rod(hub * 1.25, z0 * 0.5, z0 * 0.86, 'brass', { bevel: 0.2 });
    });
    k.joint(`gear ${i}`, { at: [x, y, z0], axis: [0, 0, 1], kind: 'spin', speed: (s.takes.speed * g.way * set[0].z) / g.z, always: true, words: { on: true, off: false } }, () => k.move(x, y, z0, () => {
      k.prism(
        [gearLine(g.z, g.phase, m), ringOf(hub * 0.62, 12), ...(big ? windows(kind, r - 2.9 * m, hub * 1.25) : [])], 0, thick,
        metal(i), { bevel: min(0.22, m * 0.18), crease: 24, face: 'turned' }
      );
      k.lathe(
        [[hub * 0.62, thick], [hub * 1.3, thick], [hub * 1.2, thick * 2.2], [hub * 0.62, thick * 2.2]], metal(i + 1),
        { closed: true, bevel: 0.2 }
      );
      if (big && kind === 'solid')
        k.lathe(
          [[r - 3 * m, thick], [r - 2.4 * m, thick], [r - 2.4 * m, thick + 0.3], [r - 3 * m, thick + 0.3]], metal(i),
          { closed: true, bevel: 0.1 }
        );
    }));
    // the end of its axle runs in a ruby, as in a good watch
    k.move(
      x, y, z0 + thick * 2.6,
      () => k.lathe(
        [[0, 0], [hub * 0.6, 0], [hub * 0.5, hub * 0.3], [0, hub * 0.42]], { stuff: 'lacquer', colour: '#a3122e' }, { crease: 60 }
      )
    );
  });
};

// ---- blower ------------------------------------------------------------------------------------------------------------

function pulley(k, r, wide, teeth) {
  const line = Array.from({ length: teeth }, (_, i) => {
    const c = (TAU * i) / teeth, p = PI / teeth;
    return [[r * 0.92, -0.6], [r, -0.42], [r, 0.42], [r * 0.92, 0.6]].map(([q, w]) => [q * cos(c + w * p), q * sin(c + w * p)]);
  }).flat();
  k.prism([line], -wide / 2, wide / 2, 'aluminium', { bevel: 0.15, crease: 20 });
  for (const z of [-1, 1]) k.rod(r * 1.05, z * wide * 0.5 - 0.35, z * wide * 0.5 + 0.35, 'steel');
  k.move(0, 0, wide / 2 + 0.36, () => {
    k.around(5, () => k.rod(r * 0.17, 0, 0.12, 'black', { u: r * 0.6 }));
    nut(k, r * 0.5, r * 0.22, 'steel');
  });
}
function beltRound(a, b, ra, rb) {                            // two circles and the lines that touch both
  const d = [b[0] - a[0], b[1] - a[1]], l = hypot(...d), w = atan2(d[1], d[0]), h = Math.acos(clamp((ra - rb) / l, -1, 1)), n = 14,
    out = [];
  for (let i = 0; i <= n; i++) { const t = w + h + ((TAU - 2 * h) * i) / n; out.push([a[0] + ra * cos(t), a[1] + ra * sin(t)]); }
  for (let i = 0; i <= n; i++) { const t = w - h + (2 * h * i) / n; out.push([b[0] + rb * cos(t), b[1] + rb * sin(t)]); }
  return out;
}

const blower = (k, s) => {
  const L = s.size, [metal, red] = s.colours, chrome = { stuff: 'chrome', colour: metal }, cast = 'aluminium-cast',
    kind = s.takes.kind, throats = clamp(round(s.takes.throats), 1, 5), top = L * 0.38;
  seat(k, () => {
    k.block([-L * 0.36, -L * 0.23, 0], [L * 0.3, L * 0.23, L * 0.025], 'aluminium', { bevel: 0.4, corner: L * 0.03 });
    for (const x of [-0.33, -0.03, 0.27])
      for (const y of [-1, 1]) k.move(x * L, y * L * 0.205, L * 0.025, () => screw(k, fixing(L) * 0.8));
    k.prism(
      [[[-L * 0.31, -L * 0.175, 2], [L * 0.25, -L * 0.175, 2], [L * 0.25, L * 0.175, 2], [-L * 0.31, L * 0.175, 2]]], L * 0.025,
      L * 0.12, cast, { bevel: 0.8, taper: 0.96 }
    );
    k.block(
      [-L * 0.315, -L * 0.18, L * 0.12], [L * 0.255, L * 0.18, L * 0.128], { stuff: 'gasket', colour: '#b5482e' }, { bevel: 0 }
    );
    // the case with its cooling ribs
    const line = [
      [-0.17, 0.128, 0.01], [0.17, 0.128, 0.01], [0.2, 0.18, 0.06], [0.2, 0.3, 0.07], [0.14, 0.375, 0.04], [-0.14, 0.375, 0.04],
      [-0.2, 0.3, 0.07], [-0.2, 0.18, 0.06]
    ].map((p) => p.map((q) => q * L)),
      fat = (q) => line.map(([y, z, r]) => [y * q, (z - L * 0.25) * q + L * 0.25, r]);
    k.on({ out: [1, 0, 0], up: [0, 0, 1] }, () => {
      k.prism([line], -L * 0.29, L * 0.23, chrome, { bevel: 0.6 });
      const ribs = clamp(round(s.takes.ribs), 0, 14);
      for (let i = 0; i < ribs; i++) {
        const x = -0.265 + (0.47 * (i + 0.5)) / ribs;
        k.prism([fat(1.07)], x * L - L * 0.007, x * L + L * 0.007, chrome, { bevel: 0.4 });
      }
      for (const [x, w] of [[-0.29, -1], [0.23, 1]]) {
        k.prism([fat(1.02)], x * L - L * 0.012, x * L + L * 0.012, 'aluminium', { bevel: 0.3 });
        for (const [y, z] of [[-0.16, 0.17], [0.16, 0.17], [-0.165, 0.3], [0.165, 0.3], [0, 0.15], [-0.08, 0.35], [0.08, 0.35]])
          k.on({ at: [y * L, z * L, (x + w * 0.012) * L], out: [0, 0, w] }, () => screw(k, fixing(L) * 0.75));
      }
    });
    // snout, two pulleys, a toothed belt
    const up = [0, L * 0.275], down = [L * 0.03, L * 0.085], wide = L * 0.075, x = L * 0.335;
    k.on({ out: [1, 0, 0], up: [0, 0, 1] }, () => {
      k.lathe(
        [[0, L * 0.23], [L * 0.09, L * 0.23], [L * 0.075, L * 0.27], [L * 0.05, L * 0.3], [0, L * 0.3]], chrome,
        { u: up[0], v: up[1], crease: 40 }
      );
      k.rod(L * 0.045, L * 0.25, L * 0.3, cast, { u: down[0], v: down[1] });
      for (const [name, [y, z], r, speed] of [['top', up, 0.093, -1.6], ['low', down, 0.068, -2.2]])
        k.joint(
          `pulley ${name}`,
          {
            at: [y, z, x], axis: [0, 0, 1], kind: 'spin', speed: speed
              * s.takes.speed, always: true, words: { on: true, off: false }
          },
          () => k.move(y, z, x, () => pulley(k, r * L, wide, round(r * 210)))
        );
      const belt = beltRound(up, down, L * 0.1, L * 0.075).map(([a, b]) => [a, b, x]);
      k.sweep(
        belt, [[-L * 0.006, -wide * 0.46], [L * 0.006, -wide * 0.46], [L * 0.006, wide * 0.46], [-L * 0.006, wide * 0.46]],
        { stuff: 'rubber', colour: '#1a1a1c' }, { closed: true, smooth: false, up: [0, 0, 1], crease: 20 }
      );
    });
    k.block([-L * 0.3, -L * 0.185, L * 0.372], [L * 0.24, L * 0.185, L * 0.388], 'aluminium', { bevel: 0.3, corner: L * 0.02 });
    HATS[kind](k, { L, top: top + L * 0.006, throats, chrome, red, metal });
  });
};

const hose = (k, L, colour, points) => {
  const line = curve(points, 20);
  k.pipe(line, L * 0.014, { stuff: 'stainless', pattern: 'braid', pitch: 0.9 }, { sides: 9, ends: 'none' });
  for (const [a, b] of [[line[0], line[1]], [line.at(-1), line.at(-2)]]) k.on({ at: a, out: b.map((x, i) => x - a[i]) }, () => {
    nut(k, L * 0.045, L * 0.028, ['anodised', colour]);
    k.rod(L * 0.018, 0, L * 0.05, ['anodised', '#1e4fb8']);
  });
};
const HATS = {
  butterflies(k, { L, top, throats, red }) {
    const W = L * 0.46, face = [[0.23, 0.02], [0.3, 0.07], [0.255, 0.27], [0.18, 0.3]],
      side = [
        [-0.27, 0, 0.01], [0.21, 0, 0.01], ...face.slice(1, 3).map(([x, z]) => [x, z, 0.018]), [0.1, 0.285, 0.05],
        [-0.22, 0.13, 0.06]
      ].map(([x, z, r]) => [x * L, z * L, r * L]);
    k.move(0, 0, top, () => {
      k.on({ out: [0, -1, 0], up: [0, 0, 1] }, () => k.prism([side], -W / 2, W / 2, paint(red), { bevel: L * 0.014 }));
      for (const y of [-1, 1])
        for (const x of [-0.2, 0, 0.17])
          k.on({ at: [x * L, (y * W) / 2, L * 0.03], out: [0, y, 0] }, () => screw(k, fixing(L) * 0.7));
      const r = min(L * 0.082, (W * 0.44) / throats), mid = [(0.3 + 0.255) / 2 * L, 0, 0.17 * L], out = [0.975, 0, 0.22],
        each = (W * 0.94) / throats;
      k.on({ at: mid, out, up: [0, 0, 1] }, () => {
        for (let i = 0; i < throats; i++) k.move((i - (throats - 1) / 2) * each, 0, 0, () => {
          k.lathe(
            [[r * 0.95, -0.2], [r * 1.13, -0.2], [r * 1.16, r * 0.14], [r * 1.05, r * 0.24], [r * 0.95, r * 0.1]], 'chrome',
            { closed: true, crease: 50 }
          );
          k.lathe([[r * 0.96, r * 0.08], [r * 0.9, 0.1], [0, 0.08]], { stuff: 'black' }, { bevel: 0, inside: true });
        });
        k.joint('butterflies', { at: [0, 0, r * 0.1], axis: [1, 0, 0], kind: 'servo', range: [0, 78], rest: 0.12, quick: 9, words: { open: 1, close: 0, blip: 0.6, calm: 0.12 } }, () => k.move(0, 0, r * 0.1, () => {
          k.rod(r * 0.07, -W * 0.53, W * 0.53, 'steel', { axis: 'x' });
          for (let i = 0; i < throats; i++) k.move((i - (throats - 1) / 2) * each, 0, 0, () => {
            k.rod(r * 0.9, -r * 0.035, r * 0.035, 'brass');
            for (const q of [-0.4, 0.4]) k.move(q * r, 0, r * 0.035, () => screw(k, r * 0.1, 'steel', { slot: 'slot' }));
          });
          k.on(
            { at: [W * 0.53, 0, 0], out: [1, 0, 0] },
            () => k.prism(
              [
                [
                  [-r * 0.16, -r * 0.16, r * 0.1], [r * 0.16, -r * 0.16, r * 0.1], [r * 0.12, r * 0.9, r * 0.1],
                  [-r * 0.12, r * 0.9, r * 0.1]
                ]
              ],
              0, r * 0.14, 'steel', { bevel: 0.15 }
            )
          );
        }));
      });
      for (const y of [-1, 1])
        hose(
          k, L, red,
          [
            [-L * 0.12, y * W * 0.5, L * 0.08], [-L * 0.13, y * W * 0.66, L * 0.06], [-L * 0.15, y * W * 0.64, -L * 0.12],
            [-L * 0.16, y * L * 0.17, -L * 0.31]
          ]
        );
    });
  },
  stacks(k, { L, top, throats, chrome, red }) {
    const each = (L * 0.48) / throats, r = min(L * 0.062, each * 0.34);
    k.move(0, 0, top, () => {
      k.block([-L * 0.28, -L * 0.17, 0], [L * 0.22, L * 0.17, L * 0.035], paint(red), { bevel: 0.6, corner: L * 0.02 });
      for (let i = 0; i < throats; i++)
        for (const y of [-1, 1])
          k.on({ at: [-L * 0.03 + (i - (throats - 1) / 2) * each, y * L * 0.092, L * 0.035], out: [0, y * 0.14, 1] }, () => {
        const h = L * (0.24 + 0.05 * (i % 2));
        k.lathe(
          [
            [r * 0.95, 0], [r * 0.95, h * 0.5], [r * 1.0, h * 0.72], [r * 1.2, h * 0.9], [r * 1.55, h], [r * 1.6, h * 1.01],
            [r * 1.52, h * 1.025], [r * 1.08, h * 0.9], [r * 0.86, h * 0.7], [r * 0.82, h * 0.2]
          ],
          chrome, { crease: 60, closed: true, bevel: 0 }
        );
        k.rod(r * 0.84, 0, h * 0.24, 'black'); k.tube(r * 1.14, r * 0.9, 0, L * 0.012, 'steel');
        k.on({ at: [0, -y * r * 0.95, h * 0.3], out: [0, -y, 0.8] }, () => { k.rod(r * 0.3, 0, r * 0.7, 'brass'); });
      });
      k.on({ at: [0, 0, L * 0.115], out: [1, 0, 0] }, () => k.rod(L * 0.014, -L * 0.29, L * 0.23, ['anodised', '#1e4fb8']));
    });
  },
  cleaner(k, { L, top, throats, chrome, red }) {
    const R = L * 0.3, n = 60;
    k.move(-L * 0.03, 0, top, () => {
      k.rod(L * 0.1, 0, L * 0.05, 'aluminium-cast');
      k.lathe([[0, L * 0.04], [R, L * 0.04], [R * 1.03, L * 0.055], [R, L * 0.068], [0, L * 0.068]], chrome, { crease: 40 });
      k.prism([Array.from({ length: n * 2 }, (_, i) => {
        const q = i % 2 ? R * 0.955 : R * 0.875, a = (PI * i) / n;
        return [q * cos(a), q * sin(a)];
      })], L * 0.066, L * 0.155, { stuff: 'gasket', colour: red }, { bevel: 0, crease: 10, caps: [false, false] });
      k.lathe(
        [
          [0, L * 0.15], [R, L * 0.15], [R * 1.035, L * 0.165], [R, L * 0.184], [R * 0.8, L * 0.2], [R * 0.3, L * 0.206],
          [0, L * 0.206]
        ],
        chrome, { crease: 40 }
      );
      for (let i = 0; i < throats * 2 + 1; i++) {
        const y = (i - throats) * R * 0.2 * (3 / max(3, throats));
        if (Math.abs(y) > R * 0.7) continue;
        const h = Math.sqrt(R * R * 0.6 - y * y);
        k.block([-h, y - L * 0.004, L * 0.198], [h, y + L * 0.004, L * 0.216], chrome, { bevel: 0.3 });
      }
      k.lathe([[0, L * 0.2], [L * 0.03, L * 0.2], [L * 0.022, L * 0.225], [0, L * 0.23]], 'steel');
      for (const q of [-1, 1])
        k.on(
          { at: [q * L * 0.036, 0, L * 0.24], out: [0, 1, 0] },
          () => k.lathe([[0, -L * 0.006], [L * 0.024, -L * 0.006], [L * 0.024, L * 0.006], [0, L * 0.006]], 'steel', { bevel: 0.4 })
        );
    });
  },
};

export const works = { key, 'gears-deco': gears, blower };
