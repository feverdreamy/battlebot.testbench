// Badges, prizes and signs: stamped, enamelled, pleated and printed. Words come from the print shop (core/fun/art/signs.js),
// either as a drawing that is laid on the tin or as outlines that are cast in metal.
import { BADGES, SIGNS, TINS, frameOf, holesOf, markOf } from '../../../core/fun/art/marks.js';
import { flatPrint } from '../decal.js';
import { blend, clamp, hash } from '../maker.js';
import { PI, cos, evenly, fixing, lies, limb, screw, sin, skin } from './bits.js';

const { max, min, round, hypot } = Math, TAU = 2 * PI;
const scaled = (line, q) => line.map(([x, y]) => [x * q, y * q]), hole = (line) => line.slice().reverse();
const box = (w, h, r) => [[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]];
/** The words as solid metal, `high` tall */
const cast = (k, art, high, stuff, bevel = high * 0.3) => {
  for (const layer of art?.outlines ?? []) for (const island of layer) k.prism(island, 0, high, stuff, { bevel, crease: 30 });
};

// ---- printed tin -------------------------------------------------------------------------------------------------------

/*
 * A bent sheet is made of flat facets: squares of `mm`, each halved along its diagonal. The drawing is cut along the same
 * lines, so that all of its coats lie in the same facets and none comes through another
 */
const faceted = (bend, mm) => (x, y) => {
  const i = Math.floor(x / mm), j = Math.floor(y / mm), u = x / mm - i, v = y / mm - j,
    z = (a, b) => bend((i + a) * mm, (j + b) * mm);
  return u > v ? z(0, 0) + (z(1, 0) - z(0, 0)) * u + (z(1, 1) - z(1, 0)) * v
    : z(0, 0) + (z(1, 1) - z(0, 1)) * u + (z(0, 1) - z(0, 0)) * v;
};
function cutUp(art, mm) {
  // the pieces of a convex shape between the lines f(p) = whole number
  const slices = (shape, f) => {
    const at = shape.map(f), lo = Math.floor(min(...at) + 1e-6), hi = Math.ceil(max(...at) - 1e-6); if (hi - lo < 2) return [shape];
    const out = []; let rest = shape;
    for (let line = lo + 1; line < hi; line++) {
      const below = [], above = [];
      rest.forEach((p, k) => {
        const q = rest[(k + 1) % rest.length], a = f(p) - line, b = f(q) - line;
        if (a <= 0) below.push(p);
        if (a >= 0) above.push(p);
        if (a * b < 0) { const t = a / (a - b), m = p.map((x, i) => x + (q[i] - x) * t); below.push(m); above.push(m); }
      });
      if (below.length > 2) out.push(below); rest = above; if (rest.length < 3) break;
    }
    if (rest.length > 2) out.push(rest); return out;
  };
  const ways = [(p) => p[0] / mm, (p) => p[1] / mm, (p) => (p[0] - p[1]) / mm];
  return { ...art, layers: art.layers.map((l) => {
    const t = l.tris, out = [];
    for (let i = 0; i < t.length; i += 9) {
      let shapes = [[0, 3, 6].map((k) => [t[i + k], t[i + k + 1], t[i + k + 2]])];
      for (const f of ways) shapes = shapes.flatMap((q) => slices(q, f));
      for (const q of shapes) for (let k = 1; k + 1 < q.length; k++) out.push(...q[0], ...q[k], ...q[k + 1]);
    }
    return { ...l, tris: out };
  }) };
}
/** Somebody reversed into it: one corner comes forward, the rest bows, and there is a dent */
const dented = (w, h, b, seed = 0) => (x, y) => {
  if (!b) return 0;
  const u = x / w, v = y / h, corner = max(0, u - v - 0.42), dent = hypot(u + 0.22 - 0.2 * hash(seed + 1), v - 0.1);
  return b * w * (
    0.85 * corner ** 1.5 + 0.05 * (1 - 4 * u * u) - 0.035 * Math.exp(-dent * dent * 40) + 0.03 * sin(u * 7 + v * 4) * hash(seed + 3)
  );
};
function sheetOf(k, s, line, { thick, bend, back = 'alu', edge = 0 }) {
  const far = max(...line.map(([x, y]) => hypot(x, y))) * 2, mm = far / k.fine(10, 5), bent = s.takes.bent > 0,
    on = bent ? faceted(bend, mm) : bend;
  k.sheet(line, back, { thick, bend: bent ? (x, y) => on(x, y) - 0.25 : bend, fine: bent ? mm * 0.6 : far, back });
  if (s.art) flatPrint(k, bent ? cutUp(s.art, mm) : s.art, { on: (x, y) => on(x, y) + thick / 2, lift: 0.04 });
  if (edge)
    k.pipe(
      evenly(line, bent ? mm / 2 : far, true).map(([x, y]) => [x, y, on(x, y)]), edge, back,
      { closed: true, smooth: false, sides: k.fine(8, 5) }
    );
}

const tinSign = (k, s) => {
  const [frame, ratio] = TINS[s.takes.shape], w = s.size, h = w * ratio, line = frameOf(frame, w, h),
    bent = clamp(s.takes.bent, 0, 1), bow = dented(w, h, bent * 0.6), rusty = s.takes.rust > 0.5, r = fixing(w) * 1.15,
    holes = holesOf(s.takes.shape, w, h), reach = w * 0.12, stand = 1.2 + bent * w * 0.02,
    // the screws hold it down where they are
    bend = (x, y) => {
      let near = 1;
      for (const [a, b] of holes) near = min(near, hypot(x - a, y - b) / reach);
      return bow(x, y) * clamp(near) ** 2;
    };
  k.move(0, 0, stand, () => {
    sheetOf(k, s, scaled(line, 0.994), { thick: 0.7, bend, back: 'tin', edge: max(0.5, w * 0.007) });
    holes.forEach(([x, y]) => k.move(x, y, 0.4 + bend(x, y), () => {
      k.lathe([[r * 0.9, 0], [r * 1.7, 0], [r * 1.6, 0.35], [r * 0.9, 0.35]], 'zinc', { closed: true, bevel: 0.1 });
      k.move(0, 0, 0.35, () => screw(k, r, rusty ? { stuff: 'rust', colour: '#8a5a38' } : 'steel', { slot: 'slot' }));
    }));
  });
};

const roadSign = (k, s) => {
  const [frame, ratio] = SIGNS[s.takes.kind], w = s.size, h = w * ratio, line = frameOf(frame, w, h),
    bent = clamp(s.takes.bent, 0, 1), bend = dented(w, h, bent, 4), T = max(0.9, w * 0.014), zincy = { stuff: 'zinc' };
  const board = () => {
    sheetOf(k, s, line, { thick: T, bend, back: 'alu' });
    const r = fixing(w) * 0.9, y = s.takes.kind === 'arrow' ? 0.3 : 0.33;
    for (const q of [-1, 1]) {
      const at = [
        s.takes.kind === 'triangle' && q > 0 ? 0 : 0, q * h * (s.takes.kind === 'triangle' ? (q > 0 ? 0.24 : 0.41) : y * 1.32)
      ];
      k.move(...at, T / 2 + bend(...at), () => screw(k, r * 0.8));
    }
  };
  if (!s.takes.post || !lies(k)) {                            // flat on a wall, on two washers
    for (const q of [-1, 1]) k.rod(w * 0.05, 0, 1.6, zincy, { v: q * h * 0.3 });
    k.move(0, 0, 1.6 + T / 2 + bent * w * 0.04, board); return;
  }
  const r = w * 0.032, tall = h * (s.takes.kind === 'arrow' ? 1.6 : 1.32) + w * 0.12, mid = tall - h * 0.56, tilt = bent * 9;
  k.lathe([[0, 0], [r * 3, 0], [r * 3, T * 1.2], [r * 1.5, T * 1.6], [r * 1.25, r * 1.6], [r, r * 2]], zincy, { bevel: 0.2 });
  k.around(4, () => k.move(r * 2.25, 0, T * 1.3, () => screw(k, r * 0.42)), { from: 45 });
  k.turned('x', tilt * 0.6, () => k.turned('y', tilt, () => {
    k.rod(r, r * 0.5, tall, zincy, { bevel: 0.2 });
    k.lathe(
      [[0, 0], [r * 1.12, 0], [r * 1.12, r * 0.5], [r * 0.7, r * 0.9], [0, r]], { stuff: 'plastic', colour: '#26272c' },
      { w: tall, crease: 40 }
    );
    // it looks where the feet of letters would point: words on a lid are turned to be read from in front of the robot (dress.js)
    k.on({ at: [0, -r - T * 1.6, mid], out: [0, -1, 0], up: [0, 0, 1] }, () => {
      board();
      // two bands round the post, each with its bolt
      for (const q of [-1, 1]) k.move(0, q * h * 0.3, -T * 1.6 - r, () => {
        k.on(
          { out: [0, 1, 0], up: [0, 0, 1] },
          () => k.lathe(
            [[r * 1.02, -r * 0.7], [r * 1.22, -r * 0.7], [r * 1.22, r * 0.7], [r * 1.02, r * 0.7]], 'stainless',
            { closed: true, n: k.fine(24, 12) }
          )
        );
        k.block([-w * 0.11, -r * 0.55, r * 0.9], [w * 0.11, r * 0.55, r + T * 1.05], 'alu', { bevel: 0.2 });
      });
    });
  }));
};

// ---- cast and enamelled ------------------------------------------------------------------------------------------------

const badge = (k, s) => {
  const w = s.size, h = w * BADGES[s.takes.shape][0], [glass, metal] = s.colours, brass = { stuff: 'gilt', colour: metal },
    line = frameOf(s.takes.shape, w, h), T = max(1.2, w * 0.045), rim = max(0.7, w * 0.028),
    inner = scaled(line, 1 - rim * 2.3 / min(w, h * 1.3));
  k.prism([line], 0, T, brass, { bevel: T * 0.25, crease: 34 }); k.move(0, 0, T, () => {
    k.prism([scaled(line, 0.985), hole(inner)], -0.1, rim * 0.8, brass, { bevel: rim * 0.22, crease: 34 });
    k.prism([inner], -0.1, rim * 0.34, { stuff: 'lacquer', colour: glass }, { bevel: 0, crease: 30 });
    if (s.takes.rays) {
      const n = 32, c = [0, s.takes.shape === 'shield' ? -h * 0.1 : 0],
        pale = { stuff: 'lacquer', colour: blend(glass, '#ffffff', 0.17) };
      for (let i = 0; i < n; i += 2)
        k.flat(
          clip(
            [
              c, [c[0] + w * 2 * cos((TAU * i) / n), c[1] + w * 2 * sin((TAU * i) / n)],
              [c[0] + w * 2 * cos((TAU * (i + 1)) / n), c[1] + w * 2 * sin((TAU * (i + 1)) / n)]
            ],
            scaled(line, 1 - rim * 2.4 / min(w, h * 1.3)), c
          ),
          pale, { lift: rim * 0.35 }
        );
    }
    k.move(0, 0, rim * 0.3, () => cast(k, s.art, rim * 0.5, brass, rim * 0.14));
  });
};
/** A thin wedge from c, ended where it meets the edge (of a shape that c can see all of) */
function clip([c, a, b], line, from) {
  const hit = (to) => {
    let best = 1e9;
    const d = [to[0] - from[0], to[1] - from[1]];
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length], e = [q[0] - p[0], q[1] - p[1]], det = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(det) < 1e-9) return;
      const t = ((p[0] - from[0]) * e[1] - (p[1] - from[1]) * e[0]) / det,
        u = ((p[0] - from[0]) * d[1] - (p[1] - from[1]) * d[0]) / det;
      if (t > 0 && u >= 0 && u <= 1) best = min(best, t);
    });
    return [from[0] + d[0] * best, from[1] + d[1] * best];
  };
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [c, hit(a), hit(m), hit(b)];
}

const RIBBONS = { stripes: [1, 0.55, 0.55, 0.55, 1], edged: [0.35, 0.3, 3, 0.3, 0.35], split: [1, 1], plain: [1] };
const medal = (k, s) => {
  const H = s.size, [gold, one, two] = s.colours, metal = { stuff: 'gilt', colour: gold }, d = H * 0.42, W = H * 0.27,
    top = H * 0.46, mid = -H * 0.26, T = H * 0.03;
  const draw = () => {
    // the bar with its pin
    k.prism([box(W * 1.16, H * 0.06, H * 0.012).map(([x, y, r]) => [x, y + top, r])], 0, T, metal, { bevel: T * 0.25 });
    for (const q of [-1, 1]) k.ball(H * 0.02, [q * W * 0.64, top, T * 0.5], metal);
    k.joint('medal', { at: [0, top, T * 0.5], axis: [0, 0, 1], kind: 'hang', long: H * 0.7, damp: 1.4, range: [-75, 75] }, () => {
      const low = mid + d * 0.62, parts = RIBBONS[s.takes.ribbon], all = parts.reduce((a, b) => a + b, 0),
        wave = (y) => T * 0.55 + H * 0.012 * sin(((y - low) / (top - low)) * PI * 1.6);
      let x = -W / 2;
      parts.forEach((p, i) => {
        const e = (W * p) / all;
        k.sheet(
          [[x, low], [x + e, low], [x + e, top], [x, top]],
          { stuff: 'silk', colour: i % 2 ? two : one, pattern: 'twill', pitch: 0.7 },
          { thick: 0.5, bend: (_, y) => wave(y), fine: H / 14 }
        );
        x += e;
      });
      const ring = (r, y, z, tube, turn = 0) => k.move(
        0, y, z,
        () => k.turned(
          'y', turn,
          () => k.pipe(
            Array.from({ length: 22 }, (_, i) => [r * cos((TAU * i) / 22), r * sin((TAU * i) / 22), 0]), tube, metal,
            { closed: true, smooth: false, sides: 7 }
          )
        )
      );
      k.pipe([[-W * 0.56, low, T * 0.5], [W * 0.56, low, T * 0.5]], H * 0.013, metal, { smooth: false, ends: 'round' });
      k.pipe(
        [[-W * 0.56, low, T * 0.5], [0, low - H * 0.032, T * 0.5], [W * 0.56, low, T * 0.5]], H * 0.011, metal, { smooth: false }
      );
      ring(H * 0.026, mid + d * 0.535, T * 0.5, H * 0.008, 60);
      k.move(0, mid, 0, () => {
        MEDALS[s.takes.shape](k, d, T, metal, s);
        k.move(0, 0, T * 0.95, () => cast(k, s.art, T * 0.38, metal));
      });
    });
  };
  if (!lies(k)) return draw();
  // on a lid: a small stand of black wood and bent wire. The medal looks ahead
  const h = H * 1.06;
  k.prism([box(H * 0.5, H * 0.3, H * 0.03)], 0, H * 0.05, { stuff: 'gloss', colour: '#1a1614' }, { bevel: H * 0.01 });
  k.pipe(
    [[0, H * 0.09, H * 0.04], [0, H * 0.09, h * 0.6], [0, H * 0.085, h * 0.98], [0, H * 0.05, h * 1.04], [0, 0, h]], H * 0.014,
    'brass', { ends: 'round', step: 1.2 }
  );
  return k.on({ at: [0, 0, h - top], out: [0, -1, 0], up: [0, 0, 1] }, draw);
};
const MEDALS = {
  round(k, d, T, metal) {
    const r = d / 2;
    k.lathe(
      [[0, 0], [r, 0], [r, T], [r * 0.93, T * 1.15], [r * 0.9, T * 0.85], [0, T * 0.85]], metal, { crease: 30, bevel: T * 0.1 }
    );
    // laurel, two branches that meet at the foot
    if (k.near) for (const q of [-1, 1]) for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
      const a = -PI / 2 + q * (0.2 + i * 0.27), R = r * (0.76 + side * 0.055);
      k.on(
        { at: [R * cos(a), R * sin(a), T * 0.86], out: [0, 0, 1], turn: ((a * 180) / PI) + 90 * q + side * q * -24 },
        () => k.stamp(
          `leaf ${d.toFixed(1)} ${JSON.stringify(metal)}`,
          (l) => limb(
            l,
            [
              { at: [-r * 0.09, 0, 0], r: [r * 0.005, r * 0.01] }, { at: [0, 0, r * 0.012], r: [r * 0.036, r * 0.022] },
              { at: [r * 0.1, 0, 0], r: [r * 0.004, r * 0.01] }
            ],
            metal, { n: 8, each: 3 }
          )
        )
      );
    }
  },
  star(k, d, T, metal) {
    const r = d * 0.56;
    for (let i = 0; i < 10; i++) {
      const a = PI / 2 + (i * PI) / 5, b = a + PI / 5, A = i % 2 ? r * 0.42 : r, B = i % 2 ? r : r * 0.42;
      ridge(k, [A * cos(a), A * sin(a)], [B * cos(b), B * sin(b)], T * 0.5, T * 1.4, metal);
    }
    k.lathe(
      [[0, 0], [d * 0.29, 0], [d * 0.29, T * 1.1], [d * 0.26, T * 1.25], [d * 0.245, T * 0.9], [0, T * 0.9]], metal, { crease: 30 }
    );
  },
  cross(k, d, T, metal, s) {
    const r = d / 2;
    k.around(
      4,
      () => k.prism(
        [[[r * 0.1, -r * 0.1], [r * 0.95, -r * 0.42], [r * 0.82, 0], [r * 0.95, r * 0.42], [r * 0.1, r * 0.1]]], 0, T, metal,
        { bevel: T * 0.3 }
      ),
      { from: 0 }
    );
    k.around(
      4,
      () => k.flat(
        [[r * 0.24, -r * 0.09], [r * 0.85, -r * 0.31], [r * 0.75, 0], [r * 0.85, r * 0.31], [r * 0.24, r * 0.09]],
        { stuff: 'lacquer', colour: s.colours[1] }, { lift: T + 0.03 }
      )
    );
    k.lathe(
      [[0, 0], [r * 0.54, 0], [r * 0.54, T * 1.2], [r * 0.48, T * 1.3], [r * 0.46, T * 0.92], [0, T * 0.92]], metal, { crease: 30 }
    );
  },
  cog(k, d, T, metal) {
    const [out] = markOf('cog', d * 1.02)[0];
    k.prism([out], 0, T, metal, { bevel: T * 0.2 });
    k.lathe([[d * 0.33, T * 0.9], [d * 0.36, T * 0.9], [d * 0.35, T * 1.2], [d * 0.335, T * 1.2]], metal, { closed: true });
  },
};
/** A facet from the middle to an edge of a star, with the wall below it */
function ridge(k, a, b, low, high, stuff) {
  skin(
    k, [[[...a, low], [...b, low]], [[0, 0, high], [0, 0, high]].map((p, i) => [a, b][i].map((x) => x * 0.02).concat(p[2]))], stuff
  );
  skin(k, [[[...a, 0], [...b, 0]], [[...a, low], [...b, low]]], stuff);
}

// ---- pleated ribbon ------------------------------------------------------------------------------------------------------

const rosette = (k, s) => {
  const D = s.size, R = D / 2, [one, two] = s.colours, tiers = clamp(round(s.takes.tiers), 1, 4),
    tails = clamp(round(s.takes.tails), 0, 5), silk = (colour) => ({ stuff: 'silk', colour, pattern: 'twill', pitch: 0.8 }),
    high = D * 0.035;
  for (let i = 0; i < tails; i++) {
    const t = tails > 1 ? i / (tails - 1) - 0.5 : 0, w = D * 0.17, l = D * (0.95 - 0.12 * (i % 2));
    k.limp(() => k.move(0, -R * 0.35, high * (0.35 + 0.18 * (i % 2)), () => k.turned('z', t * 46 + (tails === 1 ? 5 : 0), () => k.sheet([[-w / 2, 0], [-w * 0.56, -l], [0, -l + w * 0.42], [w * 0.56, -l], [w / 2, 0]],
      silk(i % 2 ? two : one), {
        thick: 0.45, fine: D / k.fine(16, 8), bend: (x, y) => D * 0.014 * sin((y / l) * 7 + i * 2) + x * 0.06 * sin((y / l) * 4 + i)
      }))), { from: [0, -R * 0.4, high], long: l, most: D * 0.3 });
  }
  for (let i = 0; i < tiers; i++) {
    const r0 = R * 0.38, r1 = R * (1 - i * (0.5 / max(2, tiers + 0.4))), n = 26 - i * 2, m = n * 4, rows = k.fine(5, 3),
      z = high * (0.5 + i * 0.75), deep = D * 0.022;
    const P = Array.from({ length: rows + 1 }, (_, j) => { const t = j / rows; return Array.from({ length: m }, (_, q) => {
      // a fold lies over its neighbour: up slowly, down at once
      const f = (q % 4) / 4, a = (TAU * (Math.floor(q / 4) + [0, 0.5, 0.98, 0.72][q % 4])) / n, up = [0, 0.55, 1, 0.4][q % 4],
        r = r0 + (r1 - r0) * t;
      void f;
      return [r * cos(a), r * sin(a), z + deep * up * (0.35 + 0.9 * t) - deep * 0.5 * t + deep * 0.5 * sin(a * 3 + i) * t];
    }); });
    skin(k, P.map((row) => row.slice().reverse()).reverse(), silk(i % 2 ? two : one), { round: true, thick: 0.4 });
  }
  k.move(0, 0, high * (0.5 + tiers * 0.75) + D * 0.012, () => {
    k.lathe(
      [[0, -high * 1.6], [R * 0.44, -high * 1.6], [R * 0.49, 0], [R * 0.475, D * 0.012], [0, D * 0.012]],
      { stuff: 'card', colour: '#f7f3e6' }, { crease: 40 }
    );
    k.pipe(
      Array.from({ length: 40 }, (_, i) => [R * 0.48 * cos((TAU * i) / 40), R * 0.48 * sin((TAU * i) / 40), D * 0.008]), D * 0.0075,
      { stuff: 'gilt', colour: '#d8a83a', pattern: 'braid' }, { closed: true, smooth: false, sides: 6 }
    );
    k.move(0, 0, D * 0.012, () => s.print({ lift: 0.05 }));
  });
};

export const signs = { 'name-badge': badge, medal, 'road-sign': roadSign, rosette, 'keep-out': tinSign };
