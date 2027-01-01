// What rams, bottles, regulators and valves have in common: hose fittings, gauges, plugs, silencers, weld beads. All of them stand along the z of
// the frame they are drawn in (k.on), with their foot at 0. Millimetres.
import { circle, clamp, hash, hex } from './kit.js';

const { PI, ceil, cos, max, min, round, sin, sqrt } = Math;

/** Outside radius of the one hose there is (core/catalog/wiring.js): it has to go into every fitting */
export const HOSE = 3.5;
/** Bronze balls sintered together, so that gas comes out without a bang */
export const SINTER = ['cast-iron', [0.50, 0.31, 0.13]];
export const DARK = ['dark', '#08080a'];
/** Aluminium that has been etched and anodised without a dye: even and soft, with no trace of a tool */
export const SATIN = { stuff: 'chrome', colour: [0.70, 0.71, 0.72], gloss: -1 };
/** Drawn and ground bar */
export const BAR = { stuff: 'chrome', colour: [0.50, 0.50, 0.51], gloss: -0.8 };
const BLUE = ['nylon', '#1f57b8'];

/*
 * How far a label stands off a cylinder of radius r. Neither of them is quite round, and their corners are not in the same places, so that
 * the one would come through the other. A tenth of a millimetre when near, as thick as a label is
 */
export const standOff = (k, r) => r * k.fine(0.003, 0.022);

/*
 * A push-in fitting: its mouth at `high`, where the hose ends. Plastic with a blue ring for shop air, all metal for more.
 *   flats: of the hexagon at its foot · metal: brass plated with nickel, metal ring
 */
export function pushIn(k, high, { flats = 11, metal = false, foot = 'nickel' } = {}) {
  const n = k.fine(26, 10), nutTop = high * 0.34, ringAt = high - 2.7, R = min(5.7, max(4.9, flats * 0.52)),
    body = metal ? 'nickel' : { stuff: 'abs', colour: '#1b1c1f', gloss: -0.2 };
  if (k.near) k.rod(flats * 0.44, -0.1, 0.55, ['nylon', '#d9d5c6'], { bevel: 0.2, n });
  k.prism(hex(flats), k.near ? 0.5 : 0, nutTop, foot, { bevel: flats * 0.05, corner: flats * 0.02 });
  k.lathe([[HOSE + 0.12, nutTop - 0.2], [R - 0.7, nutTop - 0.2], [R - 0.7, nutTop + 0.8], [R, nutTop + 0.8, 0.4],
    ...(metal && k.near ? [[R, nutTop + 2], [R - 0.35, nutTop + 2.3], [R - 0.35, nutTop + 2.9], [R, nutTop + 3.2]] : []),
    [R, ringAt, 0.6], [HOSE + 0.12, ringAt]], body, { closed: true, bevel: 0.15, n });
  // the ring one presses to pull the hose out again, with a gap under its lip
  k.lathe([[HOSE + 0.05, high - 5], [HOSE + 0.75, high - 5], [HOSE + 0.75, high - 1.5], [R - 0.35, high - 1.5, 0.3], [R - 0.35, high, 0.45],
    [HOSE + 0.05, high, 0.4]], metal ? 'stainless' : BLUE, { closed: true, bevel: 0.15, n });
  // the nipple that keeps the braided hose round from inside, deep in the dark
  k.shade(0.55, () => k.lathe([[1.2, high - 6.8], [1.95, high - 6.8], [1.95, high - 1.6], [1.6, high - 0.9], [1.2, high - 0.9]],
    foot === 'nickel' ? 'brass' : foot,
    { closed: true, bevel: 0.12, n: k.fine(16, 6) }));
  k.shade(0.3, () => k.rod(HOSE + 0.2, high - 7, high - 6.6, 'dark', { bevel: 0, n }));
}

/** A plug screwed in with a hexagon key, its collar on the surface */
export function plug(k, d, { stuff = 'zinc', out = d * 0.16 } = {}) {
  const r = d / 2, key = d * 0.42;
  k.prism([circle(r, k.round(r)), hex(key)], 0, out, stuff, { bevel: min(0.35, out * 0.4), caps: [false, true], crease: 40 });
  k.shade(0.35, () => k.prism(hex(key * 1.05), -0.3, 0.05, stuff, { bevel: 0, caps: [false, true] }));
}

/** The end of a stud, from a to b: thread on its side, a plain face */
export function stud(k, r, a, b, stuff = 'steel') {
  const n = k.fine(16, 6), c = r * 0.22;
  k.lathe([[r, a], [r, b - c], [r - c, b]], { stuff, pattern: 'thread', pitch: max(0.5, r * 0.3) }, { bevel: 0, n });
  k.prism(circle(r - c, n), b - 0.05, b, stuff, { bevel: 0, caps: [false, true] });
}

/** A silencer: brass hexagon, sintered bronze cone */
export function silencer(k, r, high) {
  k.prism(hex(r * 2.1), 0, high * 0.32, 'brass', { bevel: r * 0.12, corner: 0.2 });
  k.lathe([[r * 0.86, high * 0.3], [r * 0.86, high * 0.72, r * 0.3], [r * 0.45, high, r * 0.3], [0, high]], SINTER, { bevel: 0.4 });
}

// How a gauge is divided: up to, how far from number to number
const SCALES = [[6, 2], [10, 2], [16, 4], [25, 5], [40, 10], [60, 20], [100, 20], [160, 40], [250, 50], [400, 100], [600, 200]];

/*
 * A pressure gauge of radius r, its back at 0 and its glass at `deep`.
 *   work: the pressure it is there for (bar). The scale is the next usual one above 1.5 times that, so that the needle works in the middle
 *   at: where the needle stands. 0 for what lies on a shelf, full for a bottle that is · limit: where the red begins
 */
export function gauge(k, r, deep, { work = 10, at = 0, rim = ['abs', '#141518'], face = '#f3f1ea', limit = null } = {}) {
  const [most, step] = SCALES.find(([m]) => m >= work * 1.5) ?? SCALES.at(-1), n = k.fine(clamp(k.round(r), 28, 44), 12), inner = r * 0.87,
    floor = deep - max(0.9, r * 0.16), angle = (bar) => 225 - (270 * bar) / most, black = ['ink', '#15161a'];
  k.lathe(k.near ? [[0, 0], [r * 0.9, 0], [r * 0.95, deep * 0.1, 0.4], [r * 0.95, deep * 0.45], [r, deep * 0.5, 0.2], [r, deep, r * 0.06],
    [inner, deep, r * 0.03], [inner, floor - 0.1]] : [[r * 0.95, 0], [r, deep * 0.5], [r, deep], [inner, deep], [inner, floor - 0.1]], rim,
  { bevel: k.fine(0.15, 0), n });
  k.prism(circle(inner + 0.1, n), floor - 0.3, floor, ['ink', face], { bevel: 0, caps: [false, true] });
  k.move(0, 0, floor, () => {
    if (k.near) {
      const minor = most / step <= 3 ? 4 : 5, count = round(most / step) * minor;
      for (let i = 0; i <= count; i++) {
        const big = i % minor === 0, long = r * (big ? 0.13 : 0.07);
        k.on({ turn: angle((i * step) / minor) - 90 }, () => k.panel(0, r * 0.74 - long / 2, r * (big ? 0.028 : 0.014), long, black,
          { layer: 3 }));
      }
      if (limit) arc(limit, most, r * 0.78, r * 0.045, ['ink', '#c8281a']);
      for (let bar = 0; bar <= most; bar += step) {
        const a = (angle(bar) * PI) / 180, far = r * (most >= 100 ? 0.45 : 0.49);
        k.text(`${bar}`, black, { x: far * cos(a), y: far * sin(a), size: r * 0.135, bold: true });
      }
      k.text('bar', black, { y: -r * 0.62, size: r * 0.13 });
    } else if (limit) arc(limit, most, r * 0.76, r * 0.09, ['ink', '#c8281a']);
    // needle, its counterweight and its hub stand clear of the face
    const lift = min(0.7, (deep - floor) * 0.4);
    k.on({ at: [0, 0, lift], turn: angle(at) - 90 }, () => {
      k.flat([[-r * 0.035, -r * 0.2], [r * 0.035, -r * 0.2], [r * 0.03, r * 0.2], [r * 0.008, r * 0.66], [-r * 0.008, r * 0.66],
        [-r * 0.03, r * 0.2]], k.near ? black : ['ink', '#c8281a'], { layer: 6 });
      if (k.near) k.rod(r * 0.085, -0.1, 0.25, 'brass', { bevel: 0.08, n: 14 });
    });
    if (k.near) k.rod(inner, deep - floor - 0.55, deep - floor - 0.25, { stuff: 'clear', param: 0.05 }, { bevel: 0, n });
  });

  function arc(from, to, radius, wide, stuff) {
    const list = [], parts = 10;
    for (let i = 0; i <= parts; i++) {
      const a = (angle(from + ((to - from) * i) / parts) * PI) / 180; list.push([radius * cos(a), radius * sin(a)]);
    }
    k.line(list, wide, stuff, { layer: 2 });
  }
}

/*
 * A weld bead round the local axis at `along`, on radius R: a row of puddles, each frozen over the one before.
 *   wide: of the bead · high: how far it stands up
 */
export function bead(k, R, along, wide, high, stuff = 'steel', { share = 0.8 } = {}) {
  if (!k.near) { k.lathe([[R - 0.3, along - wide / 2], [R + high * 0.8, along], [R - 0.3, along + wide / 2]], stuff, { crease: 80 }); return; }
  const rows = clamp(ceil((2 * PI * R) / (wide * 0.36 * share)), 24, 84), steps = 3, across = 5, total = rows * steps;
  k.start(stuff, (total + 1) * (across + 1), total * across * 2);
  const first = k.pile.n, place = k.axis === 'y' ? (x, z, y) => [x, y, z] : (x, y, z) => [x, y, z];
  for (let i = 0; i <= total; i++) for (let j = 0; j <= across; j++) {
    // the front of a puddle is a bow, so the ripples are too
    const q = (j / across) * 2 - 1, i_ = i % total, t = i / steps + 0.45 * q * q, f = t - Math.floor(t), a = (2 * PI * i_) / total,
      dome = sqrt(max(0, 1 - q * q)), w = 1 + 0.05 * (hash(Math.floor(i_ / steps)) - 0.5), r = R - 0.25 + (high + 0.25) * dome * (0.86 + 0.14 * f),
      lean = (f > 0.72 ? -0.5 : 0.22) * dome, out = 0.35 + dome, c = cos(a), s = sin(a), l = Math.hypot(out, q * 1.1, lean);
    const p = place(r * c, r * s, along + (q * wide * w) / 2), nrm = place((out * c - lean * s) / l, (out * s + lean * c) / l, (q * 1.1) / l),
      g = place(-s, c, 0);
    k.corner(...p, ...nrm, a * R, q, ...g, 0);
  }
  for (let i = 0; i < total; i++) for (let j = 0; j < across; j++) {
    const a = first + i * (across + 1) + j, b = a + across + 1;
    if (k.axis === 'y') { k.tri(a, a + 1, b + 1); k.tri(a, b + 1, b); } else { k.tri(a, b + 1, a + 1); k.tri(a, b, b + 1); }
  }
}

/** Outline round two circles that a belt would lie on: (0, z0) with r0 above (0, z1) with r1. For gear housings */
export function hullOf(r0, z0, r1, z1, n = 14) {
  const lean = Math.asin(clamp((r1 - r0) / (z0 - z1), -0.98, 0.98)), out = [];
  for (let i = 0; i <= n; i++) { const a = lean + ((PI - 2 * lean) * i) / n; out.push([r0 * cos(a), z0 + r0 * sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = PI - lean + ((PI + 2 * lean) * i) / n; out.push([r1 * cos(a), z1 + r1 * sin(a)]); }
  return out;
}

/** A square with round corners whose sides are cut back between them, as caps are cast. dips: how deep, for +x, +y, −x, −y */
export function cutBack(half, corner, boss, dips) {
  const out = [];
  for (let q = 0; q < 4; q++) {
    const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q], d = dips[q], m = half - boss;
    const list = [[half, -half, corner], ...(d > 0 ? [[half, -m, d * 0.8], [half - d, -m + d, d], [half - d, m - d, d], [half, m, d * 0.8]] : [])];
    for (const [x, y, r] of list) out.push([x * c - y * s, x * s + y * c, r]);
  }
  return out;
}

/** The sign for a cylinder that gas pushes one way, as on every data plate. w: its length. On a tube: roll */
export function cylinderSign(k, x, y, w, stuff, { roll = 0, layer = 4 } = {}) {
  const h = w * 0.42, t = w * 0.05, bar = (cx, cy, a, b) => k.panel(x + cx, y + cy, a, b, stuff, { roll, layer });
  bar(0, h / 2, w, t); bar(0, -h / 2, w, t); bar(-w / 2, 0, t, h); bar(w / 2, 0, t, h);
  bar(-w * 0.18, 0, t * 2, h * 0.86); bar(w * 0.25, 0, w * 0.86, t);
}

/** Grip for fingers: an outline with n hollows */
export const scallops = (n, R, deep, steps = 3) => Array.from({ length: n * steps }, (_, i) => {
  const a = (2 * PI * i) / (n * steps), r = R - deep * (0.5 - 0.5 * cos(n * a)); return [r * cos(a), r * sin(a)];
});

/** A rectangle that is only an outline: panels, so that it can lie on a cylinder */
export function frame(k, x, y, w, h, t, stuff, opt = {}) {
  k.panel(x, y + h / 2, w, t, stuff, opt); k.panel(x, y - h / 2, w, t, stuff, opt);
  k.panel(x - w / 2, y, t, h, stuff, opt); k.panel(x + w / 2, y, t, h, stuff, opt);
}
