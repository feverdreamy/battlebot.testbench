// What a tyre is: how stiff, how much it grips, how long the air stays in it. Numbers only, nothing of the simulation in here,
// so the store, the inspector and the texts for agents read the same as the fight.
//
//   tyreOf(item, design?) → Tyre | null       from a row of the catalogue, an item of a compiled robot, or one of `make: 'wheel'`
//     Tyre { kind: 'air' | 'solid' | 'foam', r, w (m), bar (air, over the outside), high (m of rubber from tread to rim seat),
//            stop (m it can be squashed before the rim is through), volume (m3), carry (N it is made for), grip, soft (m of
//            rolling until it holds sideways), stiff (how steeply grip comes with slip), damp (share of critical) }
//   squash(t, x, bar) → { N, k }             force and slope at x m
//   sinkOf(t, N, bar) → m                    how far it goes down under a load
//   gripAt(t, N) → friction                  less for every newton the harder it is pressed on
//   slipCurve(s, B) → 0..1                   share of that friction at a slip s
//   leak(p, area, volume) → Pa/s             p: Pa, the whole of it and not the part over the outside
//
// A row says it with  spec.tyre = { kind: 'air', bar: 2.2, w: 185, h: 120, carry: 5000, bead?: mm }   (w, h in mm, carry in N)
// beside radius, width and grip. Without it the kind is read from what older rows have: `bar`, the look of the tyre, its core.

import { COMPONENTS } from './catalog.js';

const { PI, sqrt, max, min, atan, sin, abs } = Math;
export const ATM = 101325;                 // Pa
const G = 9.81;
const FLANGE = 0.03;                       // m of rim edge and squashed rubber that stay between seat and ground
const SIDE = 10e3;                         // N/m of the side walls of a tyre without air (Rhyne's 3.45 kgf/mm is with it standing up)
const RIM = 3e6;                           // N/m of a steel rim 185 mm wide with its hub and bearing behind it

// Pressure under a round or flat rubber body: E* of what it is made of, Pa. Foam from its hardness, solid rubber of 60 Shore A.
const E_STAR = { foam: 1.0e6, rubber: 4.0e6, silicone: 1.8e6, tpu: 14e6, nylon: 200e6 };
const DAMP = { air: 0.05, solid: 0.1, foam: 0.2 };
const SLOPE = { air: 9, solid: 9, foam: 14 };                     // Pacejka's B: slip at which rubber lets go
const ROLL_IN = { air: 1.1, solid: 0.4, foam: 0.27 };             // of the radius, until a sideways push has built up

const cache = new WeakMap();

export function tyreOf(item, design = null) {
  const key = item?.def ?? item;
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);
  const t = read(key, design);
  cache.set(key, t);
  return t;
}

function read(item, design) {
  const spec = item.spec ?? {};
  if ((item.kind && item.kind !== 'wheel') || (spec.type ?? 'plain') !== 'plain') return null;
  const shape = item.shape ?? COMPONENTS[item.use]?.shape ?? {};
  const own = design?.parts?.[item.use]?.make === 'wheel' ? design.parts[item.use] : null;
  const given = spec.tyre && typeof spec.tyre === 'object' ? spec.tyre : null;
  const across = item.min && item.max ? [item.max[2] - item.min[2], item.max[1] - item.min[1]] : null;
  const r = (spec.radius ?? shape.r ?? (across ? max(...across) / 2 : 0)) / 1000;
  const w = (given?.w ?? spec.width ?? shape.w ?? (across ? min(...across) : 0)) / 1000;
  if (!(r > 0.005) || !(w > 0.002)) return null;
  const rim = given?.h ? r - given.h / 1000 : (shape.rim ?? own?.rim ?? 330 * 2 * r) / 1000;
  const bar = given?.bar ?? spec.bar ?? 0;
  const kind = given?.kind ?? (bar > 0 ? 'air' : /foam|neoprene|sponge/.test(`${shape.tyre ?? own?.tyre ?? item.material}`) ? 'foam' : 'solid');
  const high = max(r - rim, 0.004);
  const stuff = /tpu/.test(shape.tyre ?? own?.tyre ?? '') ? 'tpu' : /nylon|hard/.test(shape.tyre ?? '') ? 'nylon' : /silicone/.test(own?.tyre ?? '') ? 'silicone' : 'rubber';
  const E = given?.E ? given.E * 1e6 : E_STAR[kind === 'foam' ? 'foam' : stuff];
  const t = {
    kind, r, w, rim, high, bar,
    stop: kind === 'air' ? max(high - min(FLANGE, 0.4 * high), 0.004) : 0.95 * high,
    volume: kind === 'air' ? 0.92 * 2 * PI * (rim + high / 2) * w * high : 0,
    grip: spec.grip ?? 0.8, stiff: given?.lugs ? 6 : SLOPE[kind], soft: ROLL_IN[kind] * r, damp: given?.damp ?? DAMP[kind],
    E, plain: E * sqrt(2 * r * w) / 2, rimK: RIM * max(w / 0.185, 0.2),
  };
  t.bead = given?.bead ? given.bead / 1000 : 0;
  t.carry = given?.carry ?? spec.carryN ?? squash(t, 0.17 * high, bar).N;
  return t;
}

/** N/m of a tyre with air in it (Rhyne 2005; kPa, mm and kgf in the original). Without air only its walls are left. */
export function airStiffness({ w, high, rim }, bar) {
  const mm = 1000 * w, a = 100 * high / w, p = max(bar, 0) * 100;
  const full = 0.00028 * p * sqrt(max(1.03 - 0.004 * a, 0.1) * mm * (mm * a / 50 + 2000 * rim)) + 3.45;
  const none = SIDE * min(1, w / 0.185);
  const up = min(1, max(bar, 0) / 0.5);                                     // half a bar holds the walls straight
  return none + (G * 1000 * full - none) * up;
}

/** Force and slope at a squash of x m. */
export function squash(t, x, bar = t.bar) {
  if (t.kind === 'air') {
    const k = airStiffness(t, bar), over = x - t.stop;
    if (over <= 0) return { N: k * x, k };
    return { N: k * x + t.rimK * over, k: k + t.rimK };
  }
  // Rubber cannot get out of the way for ever: beyond 0.4 of its height it packs.
  const s = min(x / t.high, 0.93);
  if (s <= 0.4) return { N: t.plain * x, k: t.plain };
  const q = (s - 0.4) / 0.6, d = 1 - q * q;
  const N = t.plain * s * t.high / d, k = min(t.plain * (1 / d + s * 2 * q / 0.6 / (d * d)), t.rimK);
  return { N: N + k * max(0, x - 0.93 * t.high), k };
}

export function sinkOf(t, N, bar = t.bar) {
  let lo = 0, hi = t.high * 2;
  for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (squash(t, x, bar).N < N) lo = x; else hi = x; }
  return (lo + hi) / 2;
}

export const gripAt = (t, N) => t.grip * min(1.25, max(0.7, (max(N, 1) / t.carry) ** -0.12));

/** Pacejka's form with two numbers: rises to 1 at a slip of 1.5 / B and falls to 0.7 when everything slides. */
export const slipCurve = (s, B) => sin(1.6 * atan(B * abs(s)));

/** How fast air goes out through a hole. Over 1.9 times the pressure outside it leaves at the speed of sound. */
export function leak(p, area, volume) {
  if (!(p > ATM) || !(area > 0) || !(volume > 0)) return 0;
  const q = ATM / p, choked = 0.5283;
  const psi = q <= choked ? 1 : sqrt(max(0, q ** 1.4286 - q ** 1.7143)) / 0.2588;
  return -p * area * 0.685 * sqrt(287 * 293) / volume * psi;
}

/** What to say about a tyre under a machine: for the store, the inspector and the texts. m: kg on this wheel. */
export function rideOf(t, m) {
  const N = m * G, sink = sinkOf(t, N), { k } = squash(t, sink);
  const drop = (h) => { const v2 = 2 * G * h; let lo = 0, hi = 3 * t.high; for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (storedIn(t, x) < m * (v2 / 2 + G * x)) lo = x; else hi = x; } return lo; };
  const limit = (() => { let lo = 0, hi = 5; for (let i = 0; i < 40; i++) { const h = (lo + hi) / 2; if (drop(h) < t.stop) lo = h; else hi = h; } return lo; })();
  return { sinks: sink, hz: sqrt(k / m) / 2 / PI, k, throughFrom: limit, loaded: N / t.carry };
}

/** J that it takes to press it x m flat. */
function storedIn(t, x) {
  let J = 0;
  const n = 40;
  for (let i = 0; i < n; i++) J += squash(t, (i + 0.5) / n * x).N * x / n;
  return J;
}
