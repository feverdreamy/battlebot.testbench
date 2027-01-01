// More patterns that cover a field or a whole side (s.field, up to a few metres). Whatever is counted out over a field is
// made larger when it would become too many pieces: `spread` says how many are allowed.
import { MARKS, markOf, mix } from './marks.js';
import { Pen, joined, strokeOf } from './pen.js';
import { mark } from './signs.js';

const { PI, abs, ceil, cos, floor, hypot, max, min, round, sin, sqrt } = Math, TAU = 2 * PI;
const sheet = ({ size, field, takes }, high = 0.6) => new Pen(field?.w ?? size, field?.h ?? size * (takes.high ?? high));
const all = (p) => p.rect(p.w, p.h);
const spread = (p, each, most) => max(each, sqrt((p.w * p.h) / most));
const shifted = (shape, x, y) => shape.map((l) => l.map(([a, b]) => [a + x, b + y]));
/** A soft round thing, never twice the same */
export const lump = (p, x, y, r, rnd, { n = 9, wild = 0.4, long = 1, turn = 0 } = {}) => p.blob(Array.from({ length: n }, (_, k) => {
  const a = (TAU * k) / n, q = r * (1 - wild / 2 + wild * rnd()), u = q * cos(a) * long, v = q * sin(a);
  return [x + u * cos(turn) - v * sin(turn), y + u * sin(turn) + v * cos(turn)];
}), 4);
/** Places about e apart that never line up: a grid, every place shaken */
function scattered(p, e, rnd, shake = 0.55) {
  const out = [], ny = ceil(p.h / e / 1.7) + 1, nx = ceil(p.w / e / 2) + 1;
  for (let y = -ny; y <= ny; y++) for (let x = -nx; x <= nx; x++)
    out.push([(x + (y & 1 ? 0.5 : 0) + (rnd() - 0.5) * shake) * e, (y * 0.86 + (rnd() - 0.5) * shake) * e]);
  return out.filter(([x, y]) => abs(x) < p.w / 2 + e && abs(y) < p.h / 2 + e);
}

// ---- hides ---------------------------------------------------------------------------------------------------------

const HIDES = {
  // a broken ring of three to five blots round a darker middle
  leopard(p, s, e) {
    const [dark, tan] = s.colours, { rnd } = s, rings = [], middles = [];
    for (const [x, y] of scattered(p, e * 1.18, rnd, 0.42)) {
      const r = e * (0.33 + 0.1 * rnd()), a0 = rnd() * TAU, long = 1 + 0.4 * rnd(), n = 3 + floor(rnd() * 2.4);
      middles.push(...lump(p, x, y, r * 0.8, rnd, { long, wild: 0.5 }));
      let a = a0;
      for (let k = 0; k < n; k++) {
        const wide = (TAU / n) * (0.62 + 0.3 * rnd()), thick = r * (0.2 + 0.3 * rnd() ** 1.5), q = r * (0.9 + 0.14 * rnd());
        if (k === 0 && rnd() < 0.55) { a += TAU / n; continue; }
        rings.push(...strokeOf(Array.from({ length: 5 }, (_, i) => {
          const b = a + (wide * i) / 4; return [x + q * long * cos(b), y + q * sin(b)];
        }), (t) => thick * (0.55 + 0.7 * sin(PI * t))));
        a += TAU / n;
      }
      if (rnd() < 0.6) rings.push(...lump(p, x + e * 0.58, y + e * 0.34 * (rnd() - 0.5), e * 0.075, rnd, { n: 6 }));
    }
    p.fill(tan, middles); p.fill(dark, joined(rings));
  },
  cheetah(p, s, e) {
    p.fill(
      s.colours[0],
      joined(
        scattered(p, e * 0.86, s.rnd).flatMap(([x, y]) => lump(p, x, y, e * (0.15 + 0.13 * s.rnd()), s.rnd, { n: 7, long: 1.2 }))
      )
    );
  },
  giraffe: (p, s, e) => { p.fill(s.colours[1] ?? s.colours[0], cells(p, e * 1.5, s.rnd, e * 0.1).flat(), { finish: 'matte' }); },
};
/** Everything that is nearer to one place than to the others, a little smaller and round at its corners */
function cells(p, e, rnd, gap) {
  const at = scattered(p, e, rnd, 0.6);
  return at.map(([x, y]) => {
    let cell = [[-e, -e], [e, -e], [e, e], [-e, e]].map(([a, b]) => [x + a * 1.2, y + b * 1.2]);
    for (const [u, v] of at) {
      const d = hypot(u - x, v - y); if (!d || d > e * 2.6) continue;
      const nx = (u - x) / d, ny = (v - y) / d, lim = d / 2 - gap, over = (q) => (q[0] - x) * nx + (q[1] - y) * ny - lim, out = [];
      cell.forEach((a, k) => {
        const b = cell[(k + 1) % cell.length], i = over(a), j = over(b);
        if (i <= 0) out.push(a);
        if (i * j < 0) { const t = i / (i - j); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      });
      cell = out; if (cell.length < 3) return null;
    }
    return cell;
  }).filter(Boolean).map((c) => {                             // corners cut twice are as good as round
    let q = c;
    for (let i = 0; i < 2; i++) q = q.flatMap((a, k) => {
      const b = q[(k + 1) % q.length];
      return [[a[0] * 0.8 + b[0] * 0.2, a[1] * 0.8 + b[1] * 0.2], [a[0] * 0.2 + b[0] * 0.8, a[1] * 0.2 + b[1] * 0.8]];
    });
    return [q];
  });
}

function cow(s) {
  const p = sheet(s), e = spread(p, s.takes.each, 260), hidden = s.takes.hidden, [dark, pink] = s.colours, spots = [], rnd = s.rnd,
    at = scattered(p, e * 1.25, rnd, 0.7);
  // one of the patches near the middle is not by chance
  const best = hidden === 'none' ? -1 : at.reduce(
    (b, q, k) => (abs(hypot(q[0] / p.w, q[1] / p.h) - 0.14) < abs(hypot(at[b][0] / p.w, at[b][1] / p.h) - 0.14) ? k : b), 0
  );
  at.forEach(([x, y], k) => {
    if (k === best) return; if (best >= 0 && hypot(x - at[best][0], y - at[best][1]) < e * 0.95) return; if (rnd() < 0.16) return;
    const r = e * (0.26 + 0.24 * rnd()), a = rnd() * PI;
    spots.push(...lump(p, x, y, r, rnd, { n: 11, wild: 0.6, long: 1.35, turn: a }));
    if (rnd() < 0.7) spots.push(...lump(p, x + r * cos(a * 3), y + r * sin(a * 3), r * 0.55, rnd, { wild: 0.5 }));
    if (rnd() < 0.4) spots.push(...lump(p, x + e * 0.62, y - e * 0.1, e * 0.06, rnd));
  });
  p.within(all(p), () => { p.fill(dark, joined(spots)); if (best >= 0) mark(p, hidden, e * 1.05, ...at[best], pink ?? dark); });
  return p.done();
}

// ---- printed --------------------------------------------------------------------------------------------------------

const DOTS = {
  dots: (p, r) => [Array.from({ length: 12 }, (_, k) => [r * cos((TAU * k) / 12), r * sin((TAU * k) / 12)])],
  squares: (p, r) => p.ngon(4, r * 1.18), star: (p, r) => p.star(5, r * 1.3, r * 0.56),
  ...Object.fromEntries(MARKS.filter((m) => m !== 'star').map((m) => [m, (p, r) => markOf(m, r * 2.1).flat()]))
};
const TOWARDS = {
  top: (u, v) => 0.5 - v, bottom: (u, v) => 0.5 + v, back: (u) => 0.5 - u, front: (u) => 0.5 + u,
  middle: (u, v) => min(1, hypot(u, v) * 1.7), edge: (u, v) => 1 - min(1, hypot(u, v) * 1.7), corner: (u, v) => 0.5 - (u + v) / 2
};
function halfTone(s) {
  const p = sheet(s), { shape, towards } = s.takes,
    e = spread(p, s.takes.each, DOTS[shape] && !['dots', 'squares'].includes(shape) ? 700 : 1600),
    deep = (x, y) => max(0, min(1, TOWARDS[towards](x / p.w, y / p.h))), out = [];
  p.within(all(p), () => {
    if (shape === 'lines') {
      const n = ceil(hypot(p.w, p.h) / e / 2), long = hypot(p.w, p.h) / 2;
      for (let k = -n; k <= n; k++) {
        const line = Array.from({ length: 41 }, (_, i) => {
          const q = (i / 20 - 1) * long, o = k * e;
          return [(q - o) * Math.SQRT1_2, (q + o) * Math.SQRT1_2];
        }), at = (t) => line[round(t * 40)];
        out.push(...strokeOf(line, (t) => e * 1.02 * deep(...at(t)) + 0.02, { round: false }));
      }
      p.fill(s.colours[0], joined(out)); return;
    }
    const h = e * 0.5, nx = ceil(p.w / e / 2) + 1, ny = ceil(p.h / h / 2) + 1, big = [],
      round_ = ['dots', 'squares'].includes(shape);
    for (let y = -ny; y <= ny; y++) for (let x = -nx; x <= nx; x++) {
      const u = (x + (y & 1 ? 0.5 : 0)) * e, v = y * h, r = e * 0.53 * sqrt(deep(u, v));
      if (r < e * 0.07) continue;
      (r > e * 0.34 && round_ ? big : out).push(...shifted(DOTS[shape](p, round_ ? r : r * 0.76), u, v));
    }
    if (out.length) p.fill(s.colours[0], out, { clean: true }); if (big.length) p.fill(s.colours[0], joined(big));
  });
  return { ...p.done(), heads: ['front', 'back'].includes(towards) };
}

const bands = (p, e, list, { alpha = 0.55, finish = 'print' } = {}) => {
  // [where in the repeat, how wide, colour]; both ways, half through, so that crossings come out full
  const nx = ceil(p.w / e / 2) + 1, ny = ceil(p.h / e / 2) + 1; for (const [at, wide, colour, a = alpha] of list) {
    p.fill(
      colour, Array.from({ length: nx * 2 + 1 }, (_, k) => p.rect(wide * e, p.h, { x: (k - nx + at) * e })[0]), { alpha: a, finish }
    );
    p.fill(
      colour, Array.from({ length: ny * 2 + 1 }, (_, k) => p.rect(p.w, wide * e, { y: (k - ny + at) * e })[0]), { alpha: a, finish }
    );
  }
};
const PLAIDS = {
  tartan(p, e, [ground, dark, light]) {
    p.fill(ground, all(p));
    bands(
      p, e,
      [
        [0, 0.42, dark], [0, 0.1, dark, 0.7], [0.32, 0.035, dark, 0.8], [0.4, 0.035, dark, 0.8], [0.6, 0.035, dark, 0.8],
        [0.68, 0.035, dark, 0.8], [0.5, 0.028, light, 0.95], [0.02, 0.018, light, 0.5]
      ]
    );
  },
  gingham(p, e, [ground]) { p.fill('#f6f2e8', all(p)); bands(p, e, [[0, 0.5, ground, 0.5]]); },
  windowpane(p, e, [ground, dark, light]) {
    p.fill(dark, all(p));
    bands(p, e, [[0, 0.04, light, 0.95], [0.1, 0.018, ground, 0.95]]);
  },
  // diamonds that touch at their corners, and a fine broken line through every row of them
  argyle(p, e, [ground, dark, light]) {
    const w = e / 2, h = e * 0.72, l = hypot(w, h), nx = ceil(p.w / e) + 1, ny = ceil(p.h / h / 2) + 1, gems = [], dashes = [];
    // one stitch of the line, about (x, y), along the way up (q 1) or down (q -1)
    const stitch = (x, y, q) => {
      const a = [(w / l) * 0.055 * e, ((q * h) / l) * 0.055 * e], b = [-a[1] * 0.2, a[0] * 0.2];
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * a[0] + j * b[0], y + i * a[1] + j * b[1]]);
    };
    for (let y = -ny; y <= ny; y++) for (let x = -nx; x <= nx; x++) {
      const [u, v] = [x * w, y * h]; if ((x + y) & 1) continue;
      // the ground shows between them: they touch at their corners only
      if (!(x & 1)) gems.push([[u, v - h * 0.998], [u + w * 0.998, v], [u, v + h * 0.998], [u - w * 0.998, v]]);
      for (const q of [-1, 1])
        for (let i = 0; i < 5; i++)
          dashes.push(stitch(u + (w * (i + 0.5)) / 5 + w * 0.5, v + (q * h * (i + 0.5)) / 5 + h * 0.5 * q, q));
    }
    p.fill(ground, all(p)); p.fill(dark, gems, { clean: true }); p.fill(light, dashes, { clean: true });
  },
};
function plaid(s) {
  const p = sheet(s), e = spread(p, s.takes.each, 1200);
  p.within(all(p), () => PLAIDS[s.takes.kind](p, e, [...s.colours, '#143a2a', '#f2d24a']));
  return p.done();
}

// ---- night sky -------------------------------------------------------------------------------------------------------

function galaxy(s) {
  const { takes, rnd } = s, p = sheet(s), [sky, cloud, star] = s.colours, W = p.w, H = p.h, S = min(W, H * 1.6),
    n = max(0, min(600, round(takes.stars * max(1, sqrt((W * H) / 30000))))), kind = takes.kind;
  p.fill(sky, all(p), { finish: 'gloss' });
  // An airbrush: the same cloud again and again, each time a little smaller, thin paint every time
  const mist = (colour, puffs, alpha, { deep = 0.75, coats = 7, finish = 'gloss' } = {}) => {
    const thin = 1 - (1 - alpha) ** (1.7 / coats);
    for (let k = 0; k < coats; k++) p.fill(colour, joined(...puffs.map(([x, y, r, long = 1.7, turn = 0, wobble]) => {
      const q = 1.35 - (deep + 0.35) * (k / (coats - 1)); let i = 0;
      return q <= 0.03 ? [] : lump(p, x, y, r * q, () => wobble[i++ % wobble.length], { n: 14, wild: 0.55, long, turn });
    // the pictures agents get leave out the thinnest paint: one coat of every cloud is thick enough to be in them
    })), { finish, alpha: k === coats >> 1 ? max(0.36, thin) : thin });
  }, wobble = () => Array.from({ length: 14 }, rnd);
  p.within(all(p), () => {
    const warm = mix(cloud, star, 0.4);
    if (kind === 'spiral') {
      const R = S * 0.42, tilt = 0.5, turn = -0.35, at = (r, a) => {
        const [x, y] = [r * cos(a), r * sin(a) * tilt];
        return [x * cos(turn) - y * sin(turn), x * sin(turn) + y * cos(turn)];
      }, arms = [], inner = [];
      for (const arm of [0, PI]) for (let k = 0; k < 15; k++) {
        const t = k / 14, [x, y] = at(R * (0.16 + 0.84 * t), arm + t * 4.4),
          [u, v] = at(R * (0.16 + 0.84 * t) * 1.02, arm + t * 4.4 + 0.1);
        (t < 0.45 ? inner : arms).push([x, y, R * (0.12 - 0.05 * t), 2.1, Math.atan2(v - y, u - x), wobble()]);
        arms.push([x, y, R * (0.17 - 0.07 * t), 2.1, Math.atan2(v - y, u - x), wobble()]);
      }
      mist(cloud, arms, 0.75);
      mist(warm, inner, 0.6, { coats: 5 });
      mist(star, [[0, 0, R * 0.24, 1.5, turn, wobble()]], 0.97, { deep: 0.95, coats: 6 });
      const dust = [];
      for (let k = 0; k < min(420, n * 2); k++) {
        const t = rnd() ** 0.8, [x, y] = at(R * (0.1 + t), (rnd() < 0.5 ? 0 : PI) + t * 4.4 + (rnd() - 0.5) * 0.9);
        dust.push(...p.ngon(6, S * (0.0012 + 0.002 * rnd()), { x, y }));
      }
      p.fill(star, dust, { finish: 'gloss', clean: true });
    } else {
      const lean = (rnd() - 0.5) * 0.8, wide = [], bright = [], gaps = [], along = (k, m, off) => {
        const t = (k + rnd() * 0.6) / m - 0.5;
        return [t * W * 1.15, t * W * lean + (rnd() - 0.5) * H * off];
      }, m = max(6, min(26, round((9 * W) / H / 1.6)));
      for (let k = 0; k < m; k++) {
        wide.push([...along(k, m, 0.42), H * (0.13 + 0.13 * rnd()), 1.8, lean + rnd() - 0.5, wobble()]);
        if (k % 2) bright.push([...along(k, m, 0.2), H * (0.06 + 0.08 * rnd()), 2.2, lean + rnd() * 0.8 - 0.4, wobble()]);
        if (k % 3 === 1) gaps.push([...along(k, m, 0.26), H * (0.04 + 0.05 * rnd()), 2.8, lean + rnd() * 0.6 - 0.3, wobble()]);
      }
      mist(cloud, wide, 0.8, { deep: 0.95 });
      mist(warm, bright, 0.65, { coats: 6, deep: 0.95 });
      mist(sky, gaps, 0.7, { coats: 5 });
    }
    const small = [], large = [], places = [];
    for (let k = 0; k < n; k++) {
      const x = (rnd() - 0.5) * W, y = (rnd() - 0.5) * H, r = S * (0.0016 + 0.0035 * rnd() ** 4);
      (r > S * 0.0036 ? large : small).push(...p.ngon(r > S * 0.0036 ? 10 : 6, r, { x, y }));
    }
    if (small.length) p.fill(star, small, { finish: 'gloss', clean: true, alpha: 0.85 });
    if (large.length) p.fill('#ffffff', large, { finish: 'gloss', clean: true });
    for (let k = 0; k < min(9, 2 + n / 40); k++) {
      const x = (rnd() - 0.5) * W * 0.92, y = (rnd() - 0.5) * H * 0.88, r = S * (0.018 + 0.03 * rnd());
      for (const q of [0.62, 0.4, 0.22]) p.fill(star, p.circle(r * q, x, y), { finish: 'gloss', alpha: 0.18 });
      p.fill('#ffffff', p.star(4, r, r * 0.085, { x, y }), { finish: 'gloss' });
    }
    if (kind === 'constellation')
      for (const name of ['spanner', 'duck', 'kettle'].slice(0, max(1, min(3, round(W / H))))) places.push(name);
    places.forEach((name, i) => {
      const [line] = markOf(name, H * 0.62)[0], cx = ((i + 0.5) / places.length - 0.5) * W,
        pick = Array.from({ length: 11 }, (_, k) => line[floor((k * line.length) / 11)]).map(([x, y]) => [x + cx, y]);
      p.fill(star, p.stroke([...pick, pick[0]], S * 0.0028), { finish: 'gloss', alpha: 0.6 });
      pick.forEach(([x, y], k) => {
        p.fill('#ffffff', p.star(4, S * (k % 3 ? 0.012 : 0.022), S * 0.0035, { x, y }), { finish: 'gloss' });
      });
    });
    for (let k = 0; k < max(0, min(6, round(takes.planets))); k++)
      planet(
        p, (((k + 0.5) / max(1, round(takes.planets))) - 0.5 + (rnd() - 0.5) * 0.2) * W * 0.8, (rnd() - 0.5) * H * 0.5,
        H * (0.09 + 0.09 * rnd()), [cloud, warm, star, '#d98a3a', '#3f8fb0'][floor(rnd() * 5)], rnd, sky, star
      );
  });
  return p.done();
}
function planet(p, x, y, r, colour, rnd, sky, star) {
  const own = { finish: 'gloss' }, disc = p.circle(r, x, y), ringed = rnd() < 0.55, tilt = -18 - 14 * rnd(),
    ring = (half) => p.in(x, y, tilt, 1, () => {
    const loop = p.cut(p.ellipse(r * 1.85, r * 0.42), p.ellipse(r * 1.35, r * 0.28)), side = p.rect(r * 5, r * 2, { y: half * r });
    p.fill(star, p.both(loop, side), { ...own, alpha: 0.85 });
  });
  if (ringed) ring(1);
  p.fill(colour, disc, own);
  p.within(disc, () => {
    for (let k = 0; k < 4; k++)
      p.fill(
        k % 2 ? '#ffffff' : mix(colour, '#000000', 0.5),
        p.ellipse(r * 1.4, r * (0.06 + 0.1 * rnd()), x, y + r * (0.7 - k * 0.42), tilt), { ...own, alpha: 0.28 }
      );
    p.fill(
      sky, p.cut(p.circle(r * 1.6, x, y), p.circle(r * 1.15, x - r * 0.35, y + r * 0.35)), { ...own, alpha: 0.6, soft: r * 0.3 }
    );
  });
  if (ringed) ring(-1);
}

// ---- circuit board ----------------------------------------------------------------------------------------------------

/** Tracks that never cross: each wanders over a grid, straight on or half to the side, and stops where another has been */
function circuit(s) {
  const { takes, rnd } = s, p = sheet(s), [colour, copper = '#e8c26a', board] = s.colours, e = spread(p, takes.each, 2600),
    nx = floor(p.w / e), ny = floor(p.h / e), used = new Set(), key = (x, y) => x * 10000 + y,
    at = (x, y) => [(x + 0.5) * e - (nx * e) / 2, (y + 0.5) * e - (ny * e) / 2], own = { finish: 'gloss' },
    WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], tracks = [], pads = [], holes = [], chips = [];
  if (board) p.fill(board, all(p), own);
  const free = (x, y) => x >= 0 && y >= 0 && x < nx && y < ny && !used.has(key(x, y));
  // chips first: a black body, and a row of legs where tracks begin
  const starts = []; for (let k = 0, tries = 0; chips.length < round(takes.chips) && tries < 40; k++, tries++) {
    const w = 4 + floor(rnd() * 5), h = 3 + floor(rnd() * 3), x = round((nx - w) * (takes.chips === 1 ? 0.5 : 0.08 + 0.84 * rnd())),
      y = round((ny - h) * (takes.chips === 1 ? 0.5 : 0.08 + 0.84 * rnd()));
    let ok = x > 0 && y > 0 && x + w < nx && y + h < ny;
    for (let i = -2; i <= w + 1 && ok; i++) for (let j = -2; j <= h + 1; j++) if (used.has(key(x + i, y + j))) ok = false;
    if (!ok) continue;
    for (let i = -1; i <= w; i++) for (let j = 0; j < h; j++) used.add(key(x + i, y + j));
    chips.push([x, y, w, h]);
    for (let i = 0; i < w; i++) for (const [j, d] of [[-1, 6], [h, 2]]) starts.push([x + i, y + j, d]);
  }
  const many = takes.kind === 'bus' ? 0 : round((nx * ny) / 14);
  for (let k = 0; k < many; k++) starts.push([floor(rnd() * nx), floor(rnd() * ny), floor(rnd() * 4) * 2]);
  if (takes.kind === 'bus') for (let k = ny - 1; k >= 0; k--) if (k % 9 < 6) starts.push([0, k, 0], [nx - 1, k, 4]);
  for (const [x0, y0, d0] of starts) {
    if (!free(x0, y0)) continue;
    let [x, y, d] = [x0, y0, d0];
    const path = [at(x, y)], bus = takes.kind === 'bus' && !(d0 & 2),
      long = bus ? nx : takes.kind === 'bus' ? 2 + (x0 % 3) : 5 + rnd() * 16, main = d0;
    used.add(key(x, y));
    for (let i = 0; i < long; i++) {
      const wander = bus ? (i % 11 === 6 && floor(i / 11) % 2 === 0 ? 1 : i % 11 === 8 && floor(i / 11) % 2 === 0 ? -1 : 0)
        : takes.kind === 'bus' ? 0 : rnd() < 0.2 ? (rnd() < 0.5 ? 1 : -1) : 0;
      let next = bus ? (d + wander + 8) % 8 : abs(((d + wander - main + 12) % 8) - 4) <= 1 || wander === 0 ? (d + wander + 8) % 8
        : d,
        step = WAYS[next];
      // not between two tracks that pass each other at a corner either
      const open = ([a, b]) => free(x + a, y + b) && !(a && b && used.has(key(x + a, y)) && used.has(key(x, y + b)));
      if (!open(step)) {
        next = [1, 7].map((q) => (d + q) % 8).find((q) => open(WAYS[q]));
        if (next === undefined) break;
        step = WAYS[next];
      }
      [x, y, d] = [x + step[0], y + step[1], next]; used.add(key(x, y)); path.push(at(x, y));
    }
    if (path.length < 3) continue;
    const thin = path.filter(
      (q, i) => !i || i === path.length - 1 || abs(
        (q[0] - path[i - 1][0]) * (path[i + 1][1] - q[1]) - (q[1] - path[i - 1][1]) * (path[i + 1][0] - q[0])
      ) > e * e * 0.01
    ),
      wide = e * (rnd() < 0.12 && takes.kind !== 'bus' ? 0.42 : 0.24);
    tracks.push(...strokeOf(thin, wide));
    for (const q of [path[0], path.at(-1)]) { pads.push(...p.circle(e * 0.36, ...q)); holes.push(...p.circle(e * 0.15, ...q)); }
  }
  p.fill(colour, joined(tracks), own); if (pads.length) p.fill(copper, p.cut(joined(pads), holes), { finish: 'metal' });
  for (const [x, y, w, h] of chips) {
    const [a, b] = at(x, y), W = (w - 1) * e, H = (h - 1) * e, cx = a + W / 2, cy = b + H / 2;
    p.fill(
      '#c9ccd2', Array.from({ length: w }, (_, i) => p.rect(e * 0.3, H + e * 2.5, { x: a + i * e, y: cy })[0]), { finish: 'metal' }
    );
    const body = p.rect(W + e * 0.9, H + e * 1.1, { x: cx, y: cy, r: e * 0.12 });
    p.fill('#17181b', body, { finish: 'matte' });
    p.fill('#34363b', p.circle(e * 0.2, cx - W / 2, cy - H / 2 + e * 0.05), { finish: 'matte' });
    p.text(
      ['IDEA', 'SORRY', 'NO 4', 'MAYBE', 'ASK', 'TEA'][floor(rnd() * 6)],
      { face: 'thin', size: e * 0.7, fit: W * 0.9, x: cx, y: cy + e * 0.1, colour: '#a9acb2', finish: 'matte' }
    );
  }
  return p.done({ mirrors: false });
}

const hide = (s) => {
  const p = sheet(s), e = spread(p, s.takes.each, 420);
  p.within(all(p), () => HIDES[s.takes.kind](p, s, e));
  return p.done();
};
export const covers = { leopard: hide, cow, 'half-tone': halfTone, plaid, galaxy, circuit };
