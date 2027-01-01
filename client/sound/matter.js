// What a struck thing sounds like, from what it is: material, shape and size give the notes it can ring at, the way it is held says
// how long they last, and the weight and hardness of what hits it say which of them are woken.
//
//   plates   Warburton's formula for a free rectangular plate (1954), sheets have so many modes that only a sample is played
//   bars     the free-free beam, 1 : 2.76 : 5.40 : 8.93 …
//   discs    the free circular plate, each mode as a close pair because no real disc is perfectly even
//   blow     Hertz: a light hard thing touches for a tenth of a millisecond and wakes everything, a heavy one for ten and wakes the bottom
//   air      something small cannot push the low notes into the air, so a bolt has no bass whatever hits it
import { TAU, clamp } from './dsp.js';

// E: stiffness (Pa), rho: density, loss: how much of a swing is lost inside the material, soft: how much longer a blow lasts than on steel
export const STUFF = {
  steel: { E: 205e9, rho: 7850, nu: 0.29, loss: 0.0011, soft: 1, hue: 1 },
  hard: { E: 208e9, rho: 7850, nu: 0.29, loss: 0.0005, soft: 0.8, hue: 1.1 },                 // armour plate, tool steel, a saw blade
  spring: { E: 207e9, rho: 7850, nu: 0.29, loss: 0.0004, soft: 0.9, hue: 1 },
  // cast: a machine bed swallows its own ringing
  iron: { E: 115e9, rho: 7200, nu: 0.26, loss: 0.012, soft: 1.1, hue: 0.8 },
  aluminium: { E: 70e9, rho: 2750, nu: 0.33, loss: 0.0022, soft: 1.45, hue: 0.8 },
  titanium: { E: 113e9, rho: 4430, nu: 0.34, loss: 0.0012, soft: 1.1, hue: 0.95 },
  brass: { E: 100e9, rho: 8500, nu: 0.34, loss: 0.0014, soft: 1.3, hue: 0.9 },
  copper: { E: 117e9, rho: 8940, nu: 0.34, loss: 0.004, soft: 1.7, hue: 0.7 },
  glass: { E: 70e9, rho: 2500, nu: 0.23, loss: 0.0015, soft: 0.8, hue: 1.1 },
  concrete: { E: 30e9, rho: 2400, nu: 0.2, loss: 0.03, soft: 1.3, hue: 0.7 },
  wood: { E: 10e9, rho: 640, nu: 0.35, loss: 0.022, soft: 3, hue: 0.5 },
  plastic: { E: 1.1e9, rho: 960, nu: 0.4, loss: 0.07, soft: 7, hue: 0.35 },                   // UHMW, nylon, TPU at its hardest
  clear: { E: 2.4e9, rho: 1200, nu: 0.37, loss: 0.018, soft: 4, hue: 0.5 },                   // polycarbonate
  carbon: { E: 60e9, rho: 1550, nu: 0.1, loss: 0.009, soft: 1.6, hue: 0.9 },
  board: { E: 22e9, rho: 1850, nu: 0.14, loss: 0.02, soft: 2.2, hue: 0.8 },                   // circuit boards
  rubber: { E: 0.02e9, rho: 1150, nu: 0.48, loss: 0.25, soft: 30, hue: 0.12 },
  card: { E: 2e9, rho: 300, nu: 0.2, loss: 0.06, soft: 14, hue: 0.4 },
};

const WORDS = [
  [/spring|music wire/, 'spring'], [/titan/, 'titanium'],
    [/ar ?-?[45]\d\d|armou?r|hardox|tungsten|carbide|tool|hard|black-oxide|ground|hss/, 'hard'], [/cast|iron/, 'iron'],
    [/stainless|steel|chrome|4130|mild|bolt/, 'steel'],
  [/alum|alu|magn|6061|7075|6082|5083/, 'aluminium'], [/brass|bronze/, 'brass'], [/copper/, 'copper'], [/glass|windscreen/, 'glass'],
    [/concrete|stone/, 'concrete'], [/poly ?carb|polyc|lexan|clear|acryl/, 'clear'],
  [/carbon|fib(re|er)/, 'carbon'], [/board|pcb|esc|circuit|garolite|g10/, 'board'], [/ply|wood|maple|oak|mdf/, 'wood'],
    [/rubber|foam|tpu|vinyl|silicone|tyre|soft/, 'rubber'], [/card|paper/, 'card'], [/brittle/, 'carbon'],
];
/** A name out of the catalogue, a look, or a plain word -> one of STUFF. What nobody knows is taken for plastic, or for `other` */
export function stuffOf(name, other = 'plastic') {
  if (STUFF[name]) return name;
  const word = String(name ?? '').toLowerCase();
  return WORDS.find(([re]) => re.test(word))?.[1] ?? other;
}

// --- the notes of a shape. Each: { f (Hz), a (how strong), at(x, y): how well it is woken from a place, 0..1 each way } --------------

const BAR = [4.73, 7.8532, 10.9956, 14.1372, 17.2788, 20.4204, 23.5619, 26.7035];
const DISC =
  [[5.36, 2], [9, 0], [12.44, 1], [20.47, 2], [21.84, 2], [33.5, 2], [35.3, 2], [38.4, 0], [47.4, 2], [53, 2], [59.9, 1], [71, 2], [84, 2],
    [88.4, 0], [110, 2], [125, 2]];
const speedOf = (m) => Math.sqrt(m.E / m.rho);

function plateNotes(m, [a, b, h], top) {
  const c = (Math.PI / 2) * h * Math.sqrt(m.E / (12 * m.rho * (1 - m.nu ** 2))), out = [];
  const G = (n) => (n < 2 ? 0 : n === 2 ? 1.506 : n - 0.5),
    H = (n) => (n < 2 ? 0 : n === 2 ? 1.248 : (n - 0.5) ** 2 * (1 - 2 / ((n - 0.5) * Math.PI)));
  const J = (n) => (n === 0 ? 0 : n === 1 ? 1.2159 : n === 2 ? 5.017 : (n - 0.5) ** 2 * (1 + 6 / ((n - 0.5) * Math.PI)));
  const most = (side) => Math.min(70, Math.ceil(side * Math.sqrt(top / c)) + 2);
  for (let i = 0; i <= most(a); i++) for (let j = 0; j <= most(b); j++) {
    if (i + j < 2) continue;
    const f = c * Math.sqrt((G(i) / a) ** 4 + (G(j) / b) ** 4 + (2 / (a * b) ** 2) * (m.nu * H(i) * H(j) + (1 - m.nu) * J(i) * J(j)));
    if (f < top) out.push({ f, a: 1, at: (x, y) => Math.cos(i * Math.PI * x) * Math.cos(j * Math.PI * y) });
  }
  return out;
}

// d: thickness; wall: of a tube, or 0 for solid
function barNotes(m, [long, d, wall = 0], top) {
  const turn = wall ? Math.sqrt(d ** 2 + (d - 2 * wall) ** 2) / 4 : d / 4, out = [];
  for (const [k, b] of BAR.entries()) {
    // short thick bars are flatter than the formula
    const f = ((b * b) / (TAU * long * long)) * speedOf(m) * turn / Math.sqrt(1 + (b * turn / long) ** 2 * 3.5);
    if (f < top)
      for (const pair of [1, 1.004]) out.push({ f: f * pair, a: pair === 1 ? 1 : 0.5, at: (x) => Math.cos((k + 2) * Math.PI * x) });
  }
  for (let k = 1; k < 5; k++) { const f = (k * speedOf(m)) / (2 * long); if (f < top) out.push({ f, a: 0.15, at: () => 1 }); }
  if (wall) for (const n of [2, 3, 4]) {                          // a tube also rings like a bell, round its section
    const R = (d - wall) / 2, f = (n * (n * n - 1) / Math.sqrt(n * n + 1)) * (wall / (Math.sqrt(12) * R * R)) * speedOf(m) / TAU;
    if (f < top) out.push({ f, a: 0.5, at: (x) => Math.sin(Math.PI * x) }, { f: f * 1.013, a: 0.4, at: () => 0.8 });
  }
  return out;
}

function discNotes(m, [d, h], top) {
  const c = (4 / (TAU * d * d)) * h * Math.sqrt(m.E / (12 * m.rho * (1 - m.nu ** 2))), out = [];
  for (const [k, pairs] of DISC)
    for (let n = 0; n < Math.max(1, pairs); n++)
      if (k * c < top)
        out.push({ f: k * c * (1 + n * 0.0035), a: n ? 0.7 : 1, at: (x, y) => Math.cos(TAU * x + n * 1.57) * (0.4 + 0.6 * y) });
  return out;
}

// A pressed panel: held at its edges, stiffened by its curve, so its lowest notes are higher than a flat sheet's
function panelNotes(m, [a, b, h], top) {
  const c = (Math.PI / 2) * h * Math.sqrt(m.E / (12 * m.rho * (1 - m.nu ** 2))), curve = 70, out = [];
  const reach = Math.sqrt(top / c);
  for (let i = 1; i < Math.min(90, a * reach); i++) for (let j = 1; j < Math.min(90, b * reach); j++) {
    const f = Math.hypot(c * ((i / a) ** 2 + (j / b) ** 2), curve / (1 + 0.1 * (i + j)));
    if (f < top) out.push({ f, a: 1, at: (x, y) => Math.sin(i * Math.PI * x) * Math.sin(j * Math.PI * y) });
  }
  return out;
}

const SHAPES = { plate: plateNotes, bar: barNotes, disc: discNotes, panel: panelNotes };
const known = new Map();

/** { shape: 'plate'|'bar'|'disc'|'panel', of: material, size: [metres …] } -> its notes, low to high */
export function notesOf(body, top = 17000) {
  const key = `${body.shape} ${body.of} ${body.size.map((x) => x.toPrecision(3))}`;
  if (!known.has(key)) {
    if (known.size > 300) known.clear(); known.set(key, SHAPES[body.shape](STUFF[body.of], body.size, top).sort((p, q) => p.f - q.f));
  }
  return known.get(key);
}

/** A body from what is known about a part: how big it is, how heavy, or both */
export function bodyOf({ material = 'steel', size = null, mass = null, shape = 'plate' }) {
  const of = stuffOf(material), rho = STUFF[of].rho;
  const long = size ?? clamp((14 * (mass ?? 0.3) / rho) ** (1 / 3), 0.012, 4);
  if (shape === 'bar') {
    const d = mass ? clamp(Math.sqrt((4 * mass) / (Math.PI * rho * long)), long / 90, long / 4) : clamp(long / 18, 0.003, 0.12);
    return { shape, of, size: [long, d] };
  }
  if (shape === 'tube') { const d = clamp(long / 14, 0.008, 0.14); return { shape: 'bar', of, size: [long, d, d * 0.09] }; }
  if (shape === 'disc') {
    const h = mass ? clamp((4 * mass) / (Math.PI * rho * long * long), long / 90, long / 6) : clamp(long / 22, 0.0015, 0.06);
    return { shape, of, size: [long, h] };
  }
  if (shape === 'panel') return { shape, of, size: [long, long * 0.68, 0.0009] };
  const h = mass ? clamp(mass / (rho * long * long * 0.62), long / 260, long / 5) : clamp(long / 30, 0.0012, 0.05);
  return { shape: 'plate', of, size: [long, long * 0.62, h] };
}

export function massOf({ shape, of, size: [a, b, c = 0] }) {
  const { rho } = STUFF[of];
  if (shape === 'bar') return rho * a * (Math.PI / 4) * (c ? b * b - (b - 2 * c) ** 2 : b * b);
  return shape === 'disc' ? (rho * b * Math.PI * a * a) / 4 : rho * a * b * c;
}

// how fast what holds it takes the ringing away, in 1/s at 1 kHz
export const HELD = { free: 0.8, hung: 1.5, rests: 26, bolted: 38, bench: 30, hand: 80, vise: 130, dead: 260 };

/** How long two things touch, in seconds (Hertz). mass: of the lighter one, radius: how round the place is, v: m/s */
export function touch({ mass, radius = 0.015, v = 1.5, a = 'steel', b = 'steel' }) {
  const E = 1 / ((1 - STUFF[a].nu ** 2) / STUFF[a].E + (1 - STUFF[b].nu ** 2) / STUFF[b].E);
  return clamp(2.87 * ((mass * mass) / (radius * E * E * Math.max(0.05, v))) ** 0.2, 0.00004, 0.08);
}

/** How much of a frequency a blow of that length still carries */
export const wakes = (f, seconds) => 1 / (1 + (2.1 * f * seconds) ** 2);
/** How much of a frequency something of that size gets into the air */
export const airs = (f, size) => { const k = (f * size) / 110; return (k * k) / (1 + k * k); };
// A plate also cancels itself out below the note at which the waves in it run as fast as sound does: thin steel is all hiss and shimmer
function lifts({ shape, of, size }) {
  const m = STUFF[of], thick = shape === 'bar' ? size[1] : size.at(-1),
    from = shape === 'bar' ? 110 / thick : (343 * 343) / (1.8 * speedOf(m) * thick);
  return (f) => Math.max(0.03, Math.min(1, f / from) ** 0.65);
}

/**
 * Something struck once. body from bodyOf(); held: a word of HELD or a rate; blow: how long the touch lasts (see touch()).
 * count: at most so many notes. Peak 1.
 */
export function struck(sr, r, body, { held = 'rests', blow = 0.0002, count = 40, seconds = 4, click = 0.25, top = 16500, sing = 1 } = {}) {
  const m = STUFF[body.of], notes = sample(notesOf(body), r, count), size = body.size[0], damp = HELD[held] ?? held, lift = lifts(body);
  const x = r.between(0.04, 0.96), y = r.between(0.04, 0.96), list = [];
  for (const n of notes) {
    if (n.f > top) continue;
    const last = 6.9 / (m.loss * Math.PI * n.f * 3 / sing + damp * (0.35 + (n.f / 1000) ** 0.6) + 0.3);
    const g = n.a * n.many * (0.15 + Math.abs(n.at(x, y))) * wakes(n.f, blow) * airs(n.f, size) * lift(n.f) * r.between(0.6, 1);
    if (g > 1e-5) list.push([n.f * r.vary(1, 0.003), g, Math.min(seconds, last)]);
  }
  const loud = Math.max(1e-9, ...list.map(([, g]) => g)), heard = list.filter(([, g]) => g > loud * 0.004);
  const long = Math.max(0.02, ...heard.map(([, , last]) => last)),
    out = new Float32Array(Math.ceil((Math.min(seconds, long * 1.05) + 0.01) * sr));
  for (const [f, g, last] of heard) mode(out, sr, f, g / loud, last, blow);
  if (click) tick(out, sr, r, blow, click * m.hue);
  return peakOne(out);
}

// only so many notes are played; where a sheet has thousands, some of every octave stand for the rest
function sample(all, r, count) {
  if (all.length <= count) return all.map((n) => ({ ...n, many: 1 }));
  const lo = Math.log(all[0].f), hi = Math.log(all.at(-1).f), bands = Math.max(4, Math.round(count / 3)),
    boxes = Array.from({ length: bands }, () => []);
  for (const n of all) boxes[Math.min(bands - 1, Math.floor(((Math.log(n.f) - lo) / (hi - lo + 1e-9)) * bands))].push(n);
  const out = [];
  for (const box of boxes) {
    const some = Math.min(3, box.length), many = Math.sqrt(box.length / Math.max(1, some));
    for (let k = 0; k < some; k++) out.push({ ...box.splice(Math.floor(r() * box.length), 1)[0], many: Math.min(6, many) });
  }
  return out;
}

function mode(out, sr, f, g, last, blow) {
  if (f > sr * 0.44) return;
  const n = Math.min(out.length, Math.round(last * 1.05 * sr)), q = Math.exp(-6.9 / (last * sr)), w = (TAU * f) / sr,
    c = 2 * q * Math.cos(w), d = -q * q;
  const rise = Math.max(3, blow * sr); let y1 = 0, y2 = (-Math.sin(w) * g) / q;
  for (let k = 0; k < n; k++) {
    out[k] += k < rise ? y1 * Math.sin((Math.PI / 2) * (k / rise)) : y1; const y = c * y1 + d * y2; y2 = y1; y1 = y;
  }
}

// the touch itself: a short breath of noise, as bright as the blow is quick
function tick(out, sr, r, blow, g) {
  const n = Math.min(out.length, Math.round((blow * 5 + 0.0012) * sr)), soft = Math.min(1, TAU * 0.5 / (blow * sr));
  let l = 0, was = 0, top = 1e-9;
  const part = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    l += ((r() * 2 - 1) - l) * soft;
    const u = k / n;
    part[k] = (l - was * 0.6) * Math.sin(Math.PI * Math.min(1, u * 4) / 2) * (1 - u) ** 2;
    was = l;
    top = Math.max(top, Math.abs(part[k]));
  }
  for (let k = 0; k < n; k++) out[k] += (part[k] / top) * g;
}

export function peakOne(out) {
  let top = 1e-9; for (let k = 0; k < out.length; k++) top = Math.max(top, Math.abs(out[k]));
  for (let k = 0; k < out.length; k++) out[k] /= top;
  return out;
}

// --- what things stand on ---------------------------------------------------------------------------------------------------------------

// how a surface answers a weight that is put on it: [Hz, seconds, gain]. Low and short, it is what tells the ear "a bench" or "a floor"
export const UNDER = {
  wood: [[92, 0.11, 1], [148, 0.09, 0.8], [233, 0.07, 0.6], [391, 0.05, 0.4], [640, 0.03, 0.2]],
  steel: [[74, 0.26, 0.8], [131, 0.3, 1], [212, 0.24, 0.7], [347, 0.2, 0.5], [561, 0.16, 0.34], [905, 0.1, 0.2], [1430, 0.07, 0.1]],
  concrete: [[52, 0.06, 1], [96, 0.05, 0.8], [170, 0.03, 0.4], [420, 0.015, 0.15]],
  crate: [[138, 0.05, 1], [221, 0.05, 0.8], [402, 0.04, 0.6], [713, 0.03, 0.3], [1190, 0.02, 0.15]],
  rubber: [[64, 0.05, 1], [118, 0.04, 0.5]],
  anvil: [[318, 0.05, 0.7], [860, 0.12, 0.4], [1720, 0.16, 0.25]],
  // the steel floor of the box
  floor: [[41, 0.5, 0.9], [67, 0.7, 1], [103, 0.6, 0.8], [149, 0.5, 0.6], [222, 0.42, 0.45], [331, 0.34, 0.3], [486, 0.26, 0.2],
    [742, 0.18, 0.12]],
  // a thick slab
  yard: [[27, 0.3, 1], [44, 0.24, 1], [71, 0.16, 0.7], [118, 0.09, 0.35], [205, 0.05, 0.15]],
};

/** The answer of what is underneath. blow as in struck(). Adds to a take */
export function thud(take, at, on, blow, g) {
  const list = UNDER[on] ?? UNDER.wood, all = list.reduce((sum, [f, , a]) => sum + a * wakes(f, blow), 0);
  for (const [f, last, a] of list)
    take.ring(at, take.r.vary(f, 0.05), (0.42 * g * a * wakes(f, blow)) / all, take.r.vary(last, 0.2), { soft: Math.max(0.0008, blow) });
}

/** 0 for a tap, 1 for the hardest blow there is, whatever the machine weighs: it is the speed of the blow that counts */
export const hardness = (energy, whole) => clamp((Math.log10((energy * 13) / whole + 1) - 0.4) / 2.9);

/**
 * How loud a blow is, dB against the middle one, by its hardness k. Ten times the energy is 10 dB more, as if every blow gave the same part of
 * itself to the air. The little knocks under 30 J fall off half as fast, or what is seen would not be heard over the machines. A tonne that
 * comes down (falls) has the building sounding with it. Under two tonnes ten times the energy is only 7 dB: a real fight of the big ones is made of
 * blows of one to four kJ, and nobody would hear those over their engines and the count
 */
export function blowLoud(k, whole, falls = false) {
  const big = clamp(Math.log2(whole / 13) / 7);
  return whole > 200 ? Math.min(9, 21 * (k - 0.62) + 3 * big + 1.8 + (falls ? 5 : 0))
    : 29 * (Math.max(k, 0.38) - 0.738) + 14 * Math.min(0, k - 0.38) + 3 * big;
}
/** The same for a wreck of two big ones */
export const wreckLoud = (k) => Math.min(3, 24 * (k - 0.78));
