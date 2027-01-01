// Bright things from the car trade: figures for the nose, and trims that clip on a wheel.
import { markOf } from '../../../core/fun/art/marks.js';
import { clamp } from '../maker.js';
import { PI, cos, fixing, limb, nut, screw, seat, sin, skin } from './bits.js';

const { hypot, max, min, round } = Math, TAU = 2 * PI;
const gloss = (colour) => ({ stuff: 'gloss', colour });
/** A mark, standing `high` off the plane one is in */
export const raised = (k, name, size, high, stuff, bevel = high * 0.35) => {
  for (const island of markOf(name, size)) k.prism(island, 0, high, stuff, { bevel, crease: 30 });
};

// ---- figures -----------------------------------------------------------------------------------------------------------

/*
 * Each stands on z = 0, is about 1 high (S) and looks along x. Cast zinc, chromed: soft edges, everything grown together
 */
const both = (draw) => { for (const y of [-1, 1]) draw(y); };
const at = (S, x, y, z, a, b = a) => ({ at: [x * S, y * S, z * S], r: [a * S, b * S] });

/** Feathers that fan out from one place, as stamped into a wing. from, to: angle over the horizon */
function plumes(k, S, metal, { root, n, long, from, to, fat, y, back = 1, spread = 0.5 }) {
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0, a = ((from + (to - from) * t) * PI) / 180, l = long * (1 - 0.42 * t) * S,
      r = fat * S * (1 - 0.25 * t);
    const o = [root[0] * S - i * r * 0.42, y * (root[1] + 0.012 * i) * S, root[2] * S - i * r * 0.35],
      p = (u, lift) => [
        o[0] - back * cos(a) * l * u, o[1] + y * l * u * spread * (0.5 + 0.5 * u), o[2] + sin(a) * l * u + lift * S
      ];
    limb(
      k,
      [
        { at: p(0, 0), r: [0.02 * S, r * 0.75] }, { at: p(0.35, 0.02), r: [0.026 * S, r * 1.05] },
        { at: p(0.75, 0.018), r: [0.017 * S, r * 0.9] }, { at: p(1, 0), r: [0.004 * S, r * 0.16] }
      ],
      metal, { n: k.fine(14, 7), each: k.fine(5, 3) }
    );
  }
}
const FIGURES = {
  bird(k, S, m) {
    limb(
      k,
      [
        at(S, -0.62, 0, 0.36, 0.09, 0.012), at(S, -0.36, 0, 0.42, 0.07, 0.03), at(S, -0.05, 0, 0.5, 0.105, 0.115),
        at(S, 0.2, 0, 0.63, 0.085, 0.09), at(S, 0.33, 0, 0.74, 0.062, 0.062), at(S, 0.45, 0, 0.79, 0.055, 0.052),
        at(S, 0.54, 0, 0.775, 0.018, 0.02), at(S, 0.6, 0, 0.735, 0.004)
      ],
      m
    );
    limb(
      k, [at(S, -0.08, 0, 0, 0.12, 0.17), at(S, -0.06, 0, 0.2, 0.05, 0.1), at(S, -0.04, 0, 0.45, 0.07, 0.12)], m, { up: [1, 0, 0] }
    );
    both((y) => {
      plumes(k, S, m, { root: [0.16, 0.07, 0.62], n: 5, long: 0.95, from: 52, to: 8, fat: 0.062, y, spread: 0.5 });
      k.ball(S * 0.012, [S * 0.47, y * S * 0.048, S * 0.805], 'black');
    });
  },
  rocket(k, S, m, second) {
    limb(
      k, [at(S, -0.34, 0, 0, 0.1, 0.13), at(S, -0.3, 0, 0.1, 0.045, 0.07), at(S, -0.2, 0, 0.26, 0.06, 0.06)], m, { up: [1, 0, 0] }
    );
    k.on({ at: [-0.26 * S, 0, 0.2 * S], out: [0.72, 0, 0.69], up: [0, 0, 1] }, () => {
      k.lathe(
        [
          [0, 0.02], [0.07, 0.02], [0.085, 0.06], [0.06, 0.09], [0.115, 0.16], [0.145, 0.34], [0.145, 0.52], [0.11, 0.72],
          [0.055, 0.88], [0, 0.98]
        ].map(([r, z]) => [r * S, z * S]),
        m, { crease: 40 }
      );
      for (const z of [0.3, 0.6])
        k.lathe(
          [[0.135, z - 0.012], [0.158, z - 0.006], [0.158, z + 0.006], [0.12, z + 0.02]].map(([r, q]) => [r * S, q * S]), second,
          { crease: 40 }
        );
      k.around(
        3,
        () => k.on(
          { at: [0, 0, 0], out: [0, 1, 0], up: [0, 0, 1] },
          () => k.prism(
            [
              [
                [0.09, 0.1], [0.27, -0.06, 0.012], [0.29, 0.13, 0.03], [0.12, 0.36]
              ].map(([x, y, r]) => [x * S, y * S, ...(r ? [r * S] : [])])
            ],
            -0.014 * S, 0.014 * S, second, { bevel: 0.008 * S }
          )
        ),
        { from: 90 }
      );
      for (const q of [0.42, 0.52])
        k.on(
          { at: [0, 0.138 * S, q * S], out: [0, 1, 0] },
          () => k.lathe([[0, 0.02], [0.03, 0.02], [0.034, 0], [0.034, 0.014]].map(([r, z]) => [r * S, z * S]), second)
        );
    });
  },
  hare(k, S, m) {
    limb(
      k,
      [
        at(S, -0.46, 0, 0.36, 0.07, 0.08), at(S, -0.34, 0, 0.42, 0.12, 0.145), at(S, -0.06, 0, 0.53, 0.09, 0.1),
        at(S, 0.2, 0, 0.56, 0.1, 0.115), at(S, 0.36, 0, 0.66, 0.06, 0.07), at(S, 0.47, 0, 0.75, 0.062, 0.066),
        at(S, 0.59, 0, 0.72, 0.034, 0.036), at(S, 0.63, 0, 0.705, 0.008)
      ],
      m
    );
    limb(
      k, [at(S, -0.12, 0, 0, 0.12, 0.18), at(S, -0.1, 0, 0.16, 0.04, 0.09), at(S, -0.06, 0, 0.46, 0.06, 0.12)], m, { up: [1, 0, 0] }
    );
    k.ball(S * 0.062, [-S * 0.52, 0, S * 0.45], m);
    both((y) => {
      limb(
        k,
        [
          at(S, 0.45, y * 0.03, 0.78, 0.018, 0.022), at(S, 0.34, y * 0.05, 0.85, 0.014, 0.04),
          at(S, 0.2, y * 0.062, 0.87, 0.012, 0.045), at(S, 0.07, y * 0.06, 0.84, 0.01, 0.026), at(S, 0.01, y * 0.055, 0.82, 0.004)
        ],
        m, { n: 12 }
      );
      limb(
        k,
        [
          at(S, 0.2, y * 0.06, 0.52, 0.055, 0.07), at(S, 0.34, y * 0.07, 0.47, 0.04), at(S, 0.48, y * 0.065, 0.45, 0.03),
          at(S, 0.6, y * 0.06, 0.4, 0.032, 0.026), at(S, 0.65, y * 0.06, 0.385, 0.01)
        ],
        m, { n: 12 }
      );
      limb(
        k,
        [
          at(S, -0.3, y * 0.09, 0.42, 0.06, 0.12), at(S, -0.4, y * 0.12, 0.28, 0.045, 0.06),
          at(S, -0.62, y * 0.11, 0.26, 0.024, 0.028), at(S, -0.82, y * 0.1, 0.2, 0.024, 0.018), at(S, -0.88, y * 0.1, 0.19, 0.006)
        ],
        m, { n: 14 }
      );
      k.ball(S * 0.013, [S * 0.5, y * S * 0.05, S * 0.765], 'black');
    });
  },
  spanner(k, S, m, second) {
    k.on({ at: [0, 0, 0.54 * S], out: [1, 0, 0], up: [0, 0, 1] }, () => k.move(0, 0, -0.045 * S, () => {
      for (const island of markOf('spanner', S * 1.02)) k.prism(island, 0, 0.09 * S, m, { bevel: 0.022 * S, crease: 34 });
    }));
    limb(k, [at(S, 0, 0, 0, 0.13), at(S, 0, 0, 0.08, 0.05), at(S, 0, 0, 0.16, 0.06)], m, { up: [1, 0, 0] });
    both(
      (y) => plumes(
        k, S, second, { root: [0.0, 0.07, 0.62], n: 4, long: 0.62, from: 42, to: 2, fat: 0.055, y, spread: 1.1, back: 0.75 }
      )
    );
  },
  snail(k, S, m, second) {
    limb(
      k,
      [
        at(S, -0.66, 0, 0.02, 0.02, 0.012), at(S, -0.4, 0, 0.05, 0.1, 0.045), at(S, 0, 0, 0.09, 0.12, 0.085),
        at(S, 0.3, 0, 0.15, 0.1, 0.1), at(S, 0.46, 0, 0.32, 0.075, 0.08), at(S, 0.54, 0, 0.46, 0.075, 0.075),
        at(S, 0.6, 0, 0.52, 0.03)
      ],
      m
    );
    both((y) => {
      limb(
        k, [at(S, 0.54, y * 0.035, 0.5, 0.02), at(S, 0.5, y * 0.09, 0.66, 0.015), at(S, 0.42, y * 0.13, 0.82, 0.014)], m, { n: 10 }
      );
      k.ball(S * 0.034, [S * 0.415, y * S * 0.132, S * 0.84], m);
      limb(k, [at(S, 0.6, y * 0.03, 0.44, 0.014), at(S, 0.7, y * 0.06, 0.43, 0.01)], m, { n: 8 });
    });
    // the shell: a horn rolled up, two and a half turns
    const n = k.fine(90, 36), C = [-0.12, 0.5];
    k.pipe(Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, a = -PI * 0.42 - t * TAU * 2.4, r = 0.31 * 0.42 ** (t * 2.1);
      return [(C[0] + r * cos(a)) * S, 0, (C[1] + r * sin(a)) * S];
    }), 0.155 * S, second, { smooth: false, sides: k.fine(18, 9), size: (t) => 0.42 ** (t * 2.1), ends: 'round' });
    limb(k, [at(S, -0.3, 0, 0.24, 0.13, 0.1), at(S, 0.02, 0, 0.16, 0.12, 0.1)], second);
  },
  pig(k, S, m) {
    limb(
      k,
      [
        at(S, -0.44, 0, 0.5, 0.04), at(S, -0.38, 0, 0.5, 0.15, 0.17), at(S, -0.1, 0, 0.5, 0.185, 0.205),
        at(S, 0.18, 0, 0.54, 0.16, 0.18), at(S, 0.33, 0, 0.6, 0.12, 0.13), at(S, 0.45, 0, 0.59, 0.065, 0.065),
        at(S, 0.53, 0, 0.59, 0.062, 0.062), at(S, 0.535, 0, 0.59, 0.05)
      ],
      m
    );
    both((y) => {
      k.ball(S * 0.014, [S * 0.54, y * S * 0.024, S * 0.595], 'black');
      k.ball(S * 0.016, [S * 0.41, y * S * 0.075, S * 0.665], 'black');
      limb(
        k, [at(S, 0.31, y * 0.07, 0.7, 0.05, 0.02), at(S, 0.34, y * 0.11, 0.78, 0.045, 0.014), at(S, 0.42, y * 0.13, 0.8, 0.008)],
        m, { n: 10, up: [1, 0, 0] }
      );
      for (const [x, q] of [[0.17, 0.62], [-0.3, -0.75]])
        limb(
          k,
          [
            at(S, x, y * 0.1, 0.42, 0.06), at(S, x + q * 0.1, y * 0.11, 0.29, 0.043), at(S, x + q * 0.2, y * 0.11, 0.22, 0.036),
            at(S, x + q * 0.24, y * 0.11, 0.2, 0.02)
          ],
          m, { n: 12 }
        );
      plumes(k, S, m, { root: [0.04, 0.14, 0.66], n: 4, long: 0.6, from: 62, to: 12, fat: 0.055, y, spread: 0.7 });
    });
    k.pipe(Array.from({ length: 26 }, (_, i) => {
      const t = i / 25;
      return [(-0.46 - 0.16 * t) * S, 0.05 * sin(t * TAU * 1.7) * S, (0.54 + 0.05 * cos(t * TAU * 1.7)) * S];
    }), S * 0.014, m, { ends: 'round', sides: 7 });
    limb(
      k, [at(S, -0.06, 0, 0, 0.12, 0.16), at(S, -0.05, 0, 0.13, 0.04, 0.06), at(S, -0.04, 0, 0.36, 0.06, 0.09)], m,
      { up: [1, 0, 0] }
    );
  },
};
/** → how high it is */
const BASES = {
  cap(k, S, m) {
    const r = S * 0.27; k.lathe([[0, 0], [r * 1.12, 0], [r * 1.12, S * 0.02], [r * 0.98, S * 0.03]], m, { bevel: 0.2 });
    k.lathe(
      [[r * 0.98, S * 0.03], [r, S * 0.04], [r, S * 0.1], [r * 0.92, S * 0.115]],
      { ...(typeof m === 'object' ? m : { stuff: m }), pattern: 'knurl', pitch: max(0.8, S * 0.02) }, { crease: 40 }
    );
    k.lathe([[r * 0.94, S * 0.112], [r * 0.7, S * 0.14], [r * 0.4, S * 0.15], [0, S * 0.15]], m, { crease: 60 }); return S * 0.14;
  },
  step(k, S, m) {
    const oval = (a, b) => Array.from(
      { length: k.fine(48, 20) }, (_, i, n = k.fine(48, 20)) => [S * a * cos((TAU * i) / n), S * b * sin((TAU * i) / n)]
    );
    [[0.44, 0.24, 0, 0.045], [0.36, 0.19, 0.045, 0.085], [0.28, 0.145, 0.085, 0.12]].forEach(
      ([a, b, lo, hi]) => k.prism([oval(a, b)], S * lo, S * hi, m, { bevel: S * 0.012, crease: 40 })
    );
    return S * 0.115;
  },
  plinth(k, S, m, metal) {
    const w = S * 0.34, d = S * 0.21, h = S * 0.17;
    k.prism([[[-w, -d], [w, -d], [w, d], [-w, d]]], 0, h, m, { bevel: S * 0.018, taper: 0.9 });
    k.on({ at: [w * 0.94, 0, h * 0.52], out: [1, 0, 0.1], up: [0, 0, 1] }, () => {
      k.block([-d * 0.6, -h * 0.24, 0], [d * 0.6, h * 0.24, 0.6], metal, { bevel: 0.15 });
      k.move(0, 0, 0.62, () => k.text('1ST IN CLASS', { stuff: 'ink', colour: '#2a2010' }, { size: h * 0.17, bold: true }));
    });
    return h;
  },
};

const bonnetFigure = (k, s) => {
  const S = s.size * 0.86, [metal, base] = s.colours, chrome = { stuff: 'chrome', colour: metal },
    foot = base ? gloss(base) : s.takes.base === 'plinth' ? gloss('#1a1614') : chrome;
  seat(k, () => {
    const h = BASES[s.takes.base](k, S, foot, chrome);
    k.move(
      0, 0, h,
      () => k.turned(
        'y', clamp(s.takes.lean, -20, 45),
        () => FIGURES[s.takes.kind](k, S * 0.9, chrome, base && s.takes.base !== 'plinth' ? gloss(base) : chrome)
      )
    );
  });
};

// ---- wheel trims ---------------------------------------------------------------------------------------------------------

/** A spoke with a ridge: from the hub to the rim. w(t), z(t) in mm; twist: how far its end is ahead; pitch leans it like a blade */
function spoke(k, r0, r1, { w, z, stuff, twist = 0, pitch = 0, high = 0.5, rows = k.fine(9, 5) }) {
  const m = 6, P = Array.from({ length: rows + 1 }, (_, j) => {
    const t = j / rows, r = r0 + (r1 - r0) * t, a = twist * t, half = w(t) / 2;
    return Array.from({ length: m + 1 }, (_, i) => {
      const u = (i / m) * 2 - 1, v = u * half;
      return [r * cos(a) - v * sin(a), r * sin(a) + v * cos(a), z(t) + half * high * (1 - u * u) + u * pitch * half];
    });
  });
  skin(k, P.map((row) => row.slice().reverse()).reverse(), stuff, { flip: false });
}
const wheelTrims = (k, s) => {
  const R = s.size / 2, [metal, dark] = s.colours, n = clamp(round(s.takes.count_of), 2, 24),
    D = s.size * clamp(s.takes.dish, 0, 0.5), chrome = { stuff: 'chrome', colour: metal }, body = gloss(dark), kind = s.takes.kind,
    hub = R * 0.22, inner = R * 0.82, dome = (r) => 1.6 + D * (1 - (r / R) ** 2) * 0.8;
  k.rod(R * 0.9, 0, 1, body, { bevel: 0.2 });
  // the ring that hides the rim, and the wire that clips it on
  k.lathe(
    [[inner, 1], [inner, 2.2], [R * 0.86, R * 0.075], [R * 0.93, R * 0.09], [R * 0.985, R * 0.06], [R, 1.2], [R, 0], [R * 0.95, 0]],
    kind === 'flower' ? body : chrome, { crease: 34, n: k.fine(72, 28) }
  );
  const cap = (r, z, stuff = chrome) => k.lathe(
    [[0, z], [r, z], [r, z + r * 0.3], [r * 0.86, z + r * 0.52], [r * 0.5, z + r * 0.66], [0, z + r * 0.7]], stuff, { crease: 40 }
  );
  const line = { w: (t) => R * (0.2 - 0.03 * t), z: (t) => dome(hub + (inner - hub) * t), stuff: chrome };
  KINDS[kind](k, { R, n, D, hub, inner, dome, chrome, body, cap, line, dark, metal });
  if (s.takes.badge !== 'none') {
    // weighted below its bearing: it stays upright while the wheel turns
    const z = dome(0) + hub * 0.7;
    k.joint('badge', { at: [0, 0, z], axis: [0, 0, 1], kind: 'hang', long: 60, damp: 0.5 }, () => k.move(0, 0, z, () => {
      const r = R * 0.3;
      k.lathe(
        [[0, 0], [r, 0], [r * 1.04, r * 0.07], [r, r * 0.16], [r * 0.93, r * 0.16], [r * 0.9, r * 0.1], [0, r * 0.1]], chrome,
        { crease: 34 }
      );
      k.move(0, 0, r * 0.1, () => {
        k.rod(r * 0.9, 0, r * 0.03, body);
        k.move(0, 0, r * 0.03, () => raised(k, s.takes.badge, r * 1.3, r * 0.06, chrome));
      });
    }));
  }
};
const bolts = (k, { R, hub, n, dome }, stuff = 'steel') => k.around(
  clamp(n, 4, 8), () => k.move(hub * 0.74, 0, dome(hub) + 0.6, () => k.scaled(1, 1, 1, () => nut(k, R * 0.075, R * 0.05, stuff)))
);
const KINDS = {
  spokes(k, o) {
    const { hub, inner, R, dome, n, chrome, line } = o;
    k.around(
      n,
      () => spoke(
        k, hub * 0.8, inner * 1.02,
        { ...line, w: (t) => min(R * 0.24, (TAU * hub) / n * 0.9) * (1.05 - 0.25 * sin(t * PI) + 0.35 * t ** 4), high: 0.35 }
      )
    );
    k.lathe(
      [
        [hub * 1.02, 1], [hub * 1.02, dome(hub)], [hub * 0.92, dome(hub) + R * 0.03], [hub * 0.5, dome(hub) + R * 0.03],
        [0, dome(hub) + R * 0.03]
      ],
      chrome, { crease: 40 }
    );
    k.move(0, 0, R * 0.03, () => bolts(k, o));
    o.cap(hub * 0.42, dome(hub) + R * 0.03);
  },
  turbine(k, o) {
    const { hub, inner, R, dome, n, line } = o, many = clamp(n * 4, 8, 48);
    k.around(
      many,
      () => spoke(
        k, hub * 0.9, inner * 1.02,
        { ...line, w: (t) => (TAU * (hub + (inner - hub) * t) / many) * 0.78, twist: 0.42, high: 0.18, pitch: 0.75 }
      )
    );
    o.cap(hub * 1.15, 1.2);
  },
  moon(k, { inner, R, D, chrome, n, dome }) {
    k.lathe(Array.from({ length: 14 }, (_, i) => {
      const t = 1 - i / 13;
      return [inner * 1.01 * t, 2 + max(D, 1.5) * Math.sqrt(1 - (t * 0.985) ** 2)];
    }), chrome, { crease: 80, n: k.fine(72, 28) });
    k.around(clamp(n, 3, 8), () => k.move(R * 0.93, 0, R * 0.088, () => screw(k, fixing(R * 2) * 0.8)));
  },
  star(k, o) {
    const { inner, R, n, D, chrome } = o, z0 = 2, top = z0 + D * 0.9 + R * 0.1, m = max(3, n), r = inner * 0.42;
    k.around(m, () => {
      for (const q of [-1, 1])
        facet(
          k, [0, 0, top], [inner * 1.0, 0, z0], [r * cos((q * PI) / m), r * sin((q * PI) / m), z0],
          { stuff: 'aluminium', colour: o.metal }, q < 0
        );
    });
    o.cap(o.hub * 0.6, top - R * 0.05);
  },
  wire(k, o) {
    const { inner, R, n, chrome, dome, hub } = o, many = clamp(n * 4, 12, 40),
      more = { smooth: false, sides: k.fine(6, 4), ends: 'none' };
    k.lathe(
      [
        [hub * 0.8, 1], [hub * 0.8, dome(0) * 0.45], [hub * 0.98, dome(0) * 0.5], [hub * 0.7, dome(0) * 0.62], [hub * 0.7, dome(0)],
        [hub * 0.92, dome(0) * 1.02], [hub * 0.6, dome(0) * 1.12], [0, dome(0) * 1.14]
      ],
      chrome, { crease: 30 }
    );
    for (const [layer, z, r] of [[0, dome(0) * 0.97, hub * 0.88], [1, dome(0) * 0.48, hub * 0.95]]) for (let i = 0; i < many; i++) {
      const a = (TAU * (i + layer * 0.5)) / many, b = a + (i % 2 ? 1 : -1) * 0.5;
      k.pipe([[r * cos(a), r * sin(a), z], [inner * cos(b), inner * sin(b), 2.4]], R * 0.0125, chrome, more);
      if (k.near && !layer)
        k.on(
          {
            at: [inner * 0.985 * cos(b), inner * 0.985 * sin(b), 2.6], out: [
              cos(a) * r - inner * cos(b), sin(a) * r - inner * sin(b), z - 2.4
            ]
          },
          () => k.rod(R * 0.021, 0, R * 0.075, 'brass', { n: 6 })
        );
    }
    // a knock-off nut with three wings
    k.move(0, 0, dome(0) * 1.08, () => {
      k.around(
        3,
        () => k.prism(
          [[[0, -hub * 0.3], [hub * 1.25, -hub * 0.16, hub * 0.12], [hub * 1.25, hub * 0.24, hub * 0.12], [0, hub * 0.3]]], 0,
          hub * 0.24, chrome, { bevel: hub * 0.05 }
        )
      );
      k.lathe([[0, 0], [hub * 0.55, 0], [hub * 0.42, hub * 0.4], [0, hub * 0.44]], chrome, { crease: 40 });
    });
  },
  flower(k, o) {
    const { inner, R, n, chrome, dark, metal, dome } = o, m = clamp(n, 4, 12),
      petal = gloss(metal === '#d2d5da' ? '#f4f1ea' : metal);
    k.around(
      m,
      () => spoke(
        k, R * 0.1, inner * 0.97,
        {
          w: (t) => ((TAU * inner * 0.62) / m) * sin(
            clamp(t * 0.93 + 0.05) ** 0.75 * PI
          ) ** 0.62 * 1.02, z: (t) => 1.4 + dome(0) * 0.4 * (1 - t) + R * 0.03
            * sin(t * PI), stuff: petal, high: 0.16, rows: k.fine(18, 8)
        }
      )
    );
    k.lathe(
      [[0, 1], [R * 0.24, 1], [R * 0.24, dome(0) * 0.55], [R * 0.17, dome(0) * 0.55 + R * 0.1], [0, dome(0) * 0.55 + R * 0.13]],
      { stuff: 'gloss', colour: '#f2b21c' }, { crease: 60 }
    );
  },
  saw(k, o) {
    const { R, n, chrome, dome, hub } = o, m = clamp(n * 5, 12, 60), z = dome(0) * 0.6, line = Array.from({ length: m }, (_, i) => {
      const a = (TAU * i) / m, p = TAU / m;
      return [
        [0.8, 0.0], [0.97, 0.06], [0.95, 0.2], [0.86, 0.34], [0.8, 0.5], [0.795, 0.75]
      ].map(([r, w]) => [r * R * cos(a + w * p), r * R * sin(a + w * p)]);
    }).flat();
    k.rod(R * 0.5, 0.8, z, 'black');
    k.prism([line, ...Array.from({ length: 5 }, (_, i) => Array.from({ length: 14 }, (_, q) => {
      const a = (TAU * i) / 5, b = (-TAU * q) / 14;
      return [R * 0.5 * cos(a) + R * 0.075 * cos(b), R * 0.5 * sin(a) + R * 0.075 * sin(b)];
    }))], z, z + max(0.9, R * 0.035), { stuff: 'steel' }, { bevel: 0.2, crease: 20, face: 'turned' });
    k.move(0, 0, z + max(0.9, R * 0.035), () => {
      k.lathe([[0, 0], [hub, 0], [hub, R * 0.03], [0, R * 0.03]], o.body);
      k.move(0, 0, R * 0.03, () => nut(k, hub * 0.9, hub * 0.4, chrome));
    });
  },
};
/** One flat triangle with its own normal, seen from +z */
function facet(k, a, b, c, stuff, turned) {
  const [B, C] = turned ? [c, b] : [b, c], u = B.map((x, i) => x - a[i]), v = C.map((x, i) => x - a[i]),
    q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...q);
  k.start(k.pen(stuff), 3, 1);
  const first = k.pile.n;
  for (const p of [a, B, C]) k.corner(...p, ...q.map((x) => x / l), p[0], p[1], 1, 0, 0);
  k.tri(first, first + 1, first + 2);
}

export const chromeware = { 'bonnet-figure': bonnetFigure, 'wheel-trims': wheelTrims };
