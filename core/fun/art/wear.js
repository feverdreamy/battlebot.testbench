// More that somebody paints on to look used: chips, mud, bullet holes. Nothing of it is real damage.
import { lump } from './covers.js';
import { mix } from './marks.js';
import { Pen, joined, strokeOf } from './pen.js';

const { PI, abs, cos, hypot, max, min, round, sin } = Math, TAU = 2 * PI;
const ragged = (p, x, y, r, rnd, { n = 9, wild = 0.7, long = 1, turn = 0 } = {}) => [Array.from({ length: n }, (_, k) => {
  const a = (TAU * (k + 0.5 * rnd())) / n, q = r * (1 - wild / 2 + wild * rnd()), u = q * cos(a) * long, v = q * sin(a);
  return [x + u * cos(turn) - v * sin(turn), y + u * sin(turn) + v * cos(turn)];
})];


/** Chips: the paint broken off in flat scales. A grey rim of primer stays round the bare metal */
function chips({ size: w, takes, colours, rnd }) {
  const much = max(0.05, min(1, takes.much)), h = w * { edge: 0.16, 'all over': 0.55, scratches: 0.34 }[takes.kind],
    p = new Pen(w, h), [metal, primer] = colours, bare = [], rims = [], area = p.rect(w, h);
  // paint breaks in straight little lines; under it the primer lets go a little later, here more, there less
  const chip = (x, y, r, long = 1.4) => {
    const n = 7 + round(6 * rnd()), turn = (rnd() - 0.5) * 0.9, way = rnd() * TAU,
      [shape] = ragged(p, 0, 0, r, rnd, { n, long, turn });
    bare.push(shape.map(([a, b]) => [a + x, b + y]));
    rims.push(shape.map(([a, b]) => {
      const l = hypot(a, b) || 1, out = max(0.1, r * 0.1) * (0.4 + 1.5 * max(0, cos(Math.atan2(b, a) - way)) + 0.7 * rnd());
      return [a + x + (a / l) * out, b + y + (b / l) * out];
    }));
  };
  if (takes.kind === 'edge') {
    // most where knuckles and doors go: at the edge itself, in groups
    const groups = Array.from({ length: 4 }, () => rnd());
    for (let k = 0; k < round(26 + 110 * much); k++) {
      const near = groups[Math.floor(rnd() * 4)] + (rnd() - 0.5) * 0.24, x = ((rnd() < 0.7 ? near : rnd()) - 0.5) * w * 0.98,
        deep = rnd() ** 3.2;
      if (abs(x) > w * 0.49) continue;
      chip(x, h / 2 - h * 0.92 * deep, w * (0.013 * (1 - deep) ** 1.5 + 0.0025) * (0.4 + rnd()) * (0.7 + much), 1.9);
    }
  } else if (takes.kind === 'all over') for (let k = 0; k < round(24 + 120 * much); k++) chip(
    (rnd() - 0.5) * w * 0.96, (rnd() - 0.5) * h * 0.92, w * (0.003 + 0.022 * rnd() ** 4) * (0.7 + 0.7 * much)
  );
  if (takes.kind === 'scratches' || takes.kind === 'all over')
    for (let k = 0; k < round((takes.kind === 'scratches' ? 30 : 7) * (0.25 + much)); k++) {
    const x = (rnd() - 0.5) * w * 0.8, y = (rnd() - 0.5) * h * 0.86, a = -0.22 + (rnd() - 0.5) * 0.35,
      l = w * (0.06 + 0.3 * rnd() ** 2), t = w * (0.0028 + 0.007 * rnd() ** 2.5), side = rnd() < 0.25 ? 3 : 1;
    for (let i = 0; i < side; i++) {
      const y1 = y + i * t * 2.8, line = Array.from({ length: 9 }, (_, j) => {
        const u = j / 8 - 0.5;
        return [x + cos(a) * l * u, y1 + sin(a) * l * u + l * 0.05 * u * u + (rnd() - 0.5) * t * 0.5];
      });
      bare.push(...strokeOf(line, (q) => t * sin(PI * min(1, q * 0.9 + 0.08)) ** 0.6));
      rims.push(...strokeOf(line, (q) => t * 1.3 * sin(PI * min(1, q * 0.94 + 0.04)) ** 0.6));
    }
  }
  p.within(area, () => {
    p.fill(primer, joined(rims), { finish: 'matte' });
    p.fill(metal, joined(bare), { finish: 'matte' });
    p.fill(metal, joined(bare), { finish: 'metal', alpha: 0.72 });
  });
  return p.done();
}

/** Mud. Wet it runs down and dries paler at the rim; thrown it is drops with tails, all from one place */
function mud({ size: w, takes, colours, rnd }) {
  const much = max(0.05, min(1, takes.much)), h = w * 0.62, p = new Pen(w, h),
    [earth, light = mix(earth, '#c9b48a', 0.5)] = colours, own = { finish: 'rust' }, area = p.rect(w, h),
    dark = mix(earth, '#1a120a', 0.45), base = -h / 2;
  const splash = [];
  const drop = (x, y, r) => (r < w * 0.006 ? ragged(p, x, y, r, rnd, { n: 7, wild: 0.5 }) : lump(p, x, y, r, rnd, { n: 9, wild: 0.5 })),
    runs = [];
  if (takes.kind === 'splash') {
    // a wave along the lower edge, higher in some places, its top made of lumps, and drops thrown above it
    const up = Array.from({ length: 5 }, () => [rnd(), 0.35 + rnd()]),
      wave = (x) => h * much * (0.24 + up.reduce((s, [c, a]) => s + a * 0.27 * Math.exp(-(((x - c) / 0.09) ** 2)), 0)),
      top = Array.from({ length: 60 }, (_, k) => {
      const x = k / 59;
      return [(x - 0.5) * w * 1.02, base + min(h * 0.84, wave(x))];
    });
    splash.push([[-w * 0.52, base - 2], [w * 0.52, base - 2], ...top.slice().reverse()]);
    for (const [x, y] of top)
      if (rnd() < 0.85)
        splash.push(...lump(p, x + (rnd() - 0.5) * w * 0.02, y - w * 0.004, w * (0.006 + 0.014 * rnd() ** 2), rnd, { n: 9, wild: 0.5 }));
    for (let k = 0; k < round(40 + 130 * much); k++) {
      const x = rnd(), y = min(h * 0.95, wave(x) + h * 0.7 * rnd() ** 2 * (0.35 + much)),
        r = w * (0.002 + 0.015 * rnd() ** 3.2) * (1.1 - 0.6 * (y / h));
      splash.push(...drop((x - 0.5) * w, base + y, r));
      if (r > w * 0.006 && rnd() < 0.6) runs.push([(x - 0.5) * w, base + y, r]);
    }
  } else if (takes.kind === 'spatter') {
    const from = [-w * 0.42, base + h * 0.06];
    for (let k = 0; k < round(50 + 170 * much); k++) {
      const a = (0.08 + 1.05 * rnd()), d = w * (0.05 + 0.95 * rnd() ** 0.8),
        r = w * (0.0025 + 0.02 * rnd() ** 4) * (0.7 + much * 0.6), x = from[0] + cos(a) * d, y = from[1] + sin(a) * d * 0.9;
      splash.push(
        ...strokeOf([[x, y], [x - cos(a) * r * (2 + 5 * rnd()), y - sin(a) * r * (2 + 5 * rnd())]], (t) => r * 1.7 * (1 - t * 0.85)),
        ...drop(x, y, r)
      );
    }
    splash.push(...lump(p, ...from, w * 0.09 * (0.5 + much), rnd, { n: 16, wild: 0.7 }));
  } else {
    // where a tyre went over it: lugs of its tread, with pieces missing
    const tread = h * 0.5, lug = w * 0.052, n = Math.ceil(w / lug / 1.5) + 1;
    for (let k = -n / 2; k <= n / 2; k++) for (const q of [-1, 1]) {
      if (rnd() > 0.45 + much * 0.6) continue;
      const x = k * lug * 1.5 + (q > 0 ? lug * 0.75 : 0);
      const block = [
        [x - lug * 0.5, q * tread * 0.06], [x + lug * 0.5, q * tread * 0.06], [x + lug * 0.5 + tread * 0.2, q * tread * 0.5],
        [x - lug * 0.5 + tread * 0.2, q * tread * 0.5]
      ].map(([a, b]) => [a + (rnd() - 0.5) * lug * 0.28, b + (rnd() - 0.5) * lug * 0.28]);
      splash.push(q > 0 ? block : block.reverse());
    }
    for (let k = 0; k < round(60 * much); k++)
      splash.push(...drop((rnd() - 0.5) * w, (rnd() - 0.5) * h * 0.9, w * (0.002 + 0.008 * rnd() ** 3)));
  }
  p.within(area, () => {
    const body = joined(splash);
    p.fill(light, p.grow(body, w * 0.0035), { ...own, alpha: 0.55, soft: w * 0.006 });
    p.fill(earth, body, own);
    p.fill(dark, p.grow(body, -w * 0.009), { ...own, alpha: 0.5, soft: w * 0.008 });
    // the largest drops ran down before they dried
    if (runs.length)
      p.fill(
        earth,
        joined(
          ...runs.map(([x, y, r]) => strokeOf([[x, y], [x + r * 0.1, y - r * (3 + 7 * rnd())]], (t) => r * 1.1 * (1 - 0.45 * t)))
        ),
        { ...own, alpha: 0.9 }
      );
  });
  return p.done();
}

/** A sticker with a hole on it. Cut out along the torn metal, so that at two metres it nearly works */
const HOLES = {
  metal(p, r, [bright, dark], rnd) {
    const n = 9, a0 = rnd() * TAU, spin = (k) => a0 + (TAU * k) / n, petals = Array.from({ length: n }, (_, k) => {
      const a = spin(k), b = spin(k + 0.94), m = (a + b) / 2 + (rnd() - 0.5) * 0.2, q = r * (0.72 + 0.28 * rnd());
      return [
        [r * 0.4 * cos(a), r * 0.4 * sin(a)], [r * 0.52 * cos(a), r * 0.52 * sin(a)], [q * cos(m), q * sin(m)],
        [r * 0.52 * cos(b), r * 0.52 * sin(b)], [r * 0.4 * cos(b), r * 0.4 * sin(b)]
      ];
    });
    p.fill(dark, p.circle(r * 1.02), { finish: 'matte', alpha: 0.24, soft: r * 0.3 });
    p.fill(mix(bright, '#000000', 0.45), joined(...petals.map((q) => p.grow([q], r * 0.035))), { finish: 'metal' });
    p.fill(bright, petals, { finish: 'metal' });
    // each petal is bent out: light on one side of it, shade on the other
    petals.forEach((q) => {
      const [a, b, c] = [q[1], q[2], q[0]];
      p.fill('#ffffff', [[a, b, c]], { finish: 'metal', alpha: 0.55 });
    });
    p.fill('#0a0a0c', ragged(p, 0, 0, r * 0.43, rnd, { n: 12, wild: 0.22 }), { finish: 'matte' });
    p.fill(mix(bright, '#000000', 0.7), p.cut(p.circle(r * 0.4), p.circle(r * 0.4, r * 0.05, -r * 0.07)), { finish: 'metal' });
  },
  glass(p, r, [bright], rnd) {
    const n = 11, a0 = rnd() * TAU, ways = Array.from({ length: n }, (_, k) => a0 + (TAU * (k + 0.5 * (rnd() - 0.5))) / n),
      reach = ways.map(() => r * (0.7 + 0.5 * rnd())), own = { finish: 'gloss' },
      cracks = ways.map((a, k) => strokeOf(Array.from({ length: 6 }, (_, i) => {
      const t = i / 5, q = r * 0.14 + (reach[k] - r * 0.14) * t;
      return [q * cos(a) + (rnd() - 0.5) * r * 0.05 * t, q * sin(a) + (rnd() - 0.5) * r * 0.05 * t];
    }), (t) => r * 0.03 * (1.2 - t)));
    p.fill(bright, p.circle(r * 0.5), { ...own, alpha: 0.24, soft: r * 0.35 });
    const webs = [0.3, 0.5, 0.74].flatMap((q) => ways.flatMap((a, k) => {
      const b = ways[(k + 1) % n] + (k === n - 1 ? TAU : 0);
      if (rnd() < 0.3) return [];
      const u = r * q * (0.9 + 0.2 * rnd()), v = r * q * (0.9 + 0.2 * rnd());
      return strokeOf(
        [
          [u * cos(a), u * sin(a)], [((u + v) / 2) * 0.95 * cos((a + b) / 2), ((u + v) / 2) * 0.95 * sin((a + b) / 2)],
          [v * cos(b), v * sin(b)]
        ],
        r * 0.018
      );
    }));
    p.fill('#ffffff', joined(...cracks, webs), own);
    p.fill('#0a0a0c', ragged(p, 0, 0, r * 0.13, rnd, { n: 9, wild: 0.4 }), { finish: 'matte' });
    p.fill('#ffffff', p.cut(p.circle(r * 0.19), p.circle(r * 0.135)), { ...own, alpha: 0.75 });
  },
  cartoon(p, r, [bright, dark], rnd) {
    const own = { finish: 'gloss' }, star = p.star(9, r, r * 0.6, { turn: rnd() * 40 });
    p.fill(dark, p.grow(star, r * 0.07), own);
    p.fill(bright, star, own);
    p.fill(dark, p.circle(r * 0.42), own);
    p.fill('#ffffff', p.cut(p.circle(r * 0.34), p.circle(r * 0.36, r * 0.09, -r * 0.09)), own);
    for (const a of [0.7, 2.4, 4.1])
      p.fill(
        dark, strokeOf([[r * 0.62 * cos(a), r * 0.62 * sin(a)], [r * 0.84 * cos(a + 0.12), r * 0.84 * sin(a + 0.12)]], r * 0.05),
        own
      );
  },
};
function bulletHoles({ size: w, takes, colours, rnd }) {
  const n = max(1, min(40, round(takes.count_of))), h = n === 1 ? w : w * 0.62, p = new Pen(w, h),
    r = n === 1 ? w * 0.46 : min(w * 0.13, w * 0.3 / n ** 0.5) * (takes.kind === 'glass' ? 1.4 : 1), at = [];
  // a row, as from a burst: evenly apart, climbing, never quite in line
  for (let k = 0, tries = 0; k < n && tries < 400; tries++) {
    const t = n > 1 ? k / (n - 1) - 0.5 : 0, wild = 0.03 + tries * 0.0012,
      spot = takes.row ? [t * (w - r * 2.2), t * h * 0.42 + (rnd() - 0.5) * h * 0.14]
        : [(rnd() - 0.5) * (w - r * 2.1), (rnd() - 0.5) * (h - r * 2.1)];
    if (!takes.row && at.some((q) => hypot(q[0] - spot[0], q[1] - spot[1]) < r * (1.7 - wild))) continue;
    at.push(spot);
    k++;
  }
  for (const [x, y] of at)
    p.in(n === 1 ? 0 : x, n === 1 ? 0 : y, rnd() * 360, 0.85 + 0.25 * rnd(), () => HOLES[takes.kind](p, r, colours, rnd));
  return p.done();
}

export const wear = { chips, mud, 'bullet-holes': bulletHoles };
