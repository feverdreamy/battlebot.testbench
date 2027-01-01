// Every sound of a fight, worked out from scratch as plain arrays of samples. Nothing in here knows about the browser, so
// test/faketape.mjs --sounds can listen to it too. sound.js plays them.
//
// Struck things are modal: a short blow sets a handful of resonances ringing, and what they are and how long they last is what
// makes steel sound like steel. The crowd is a few dozen simple throats.

const { PI, sin, cos, exp, random, max, min, abs, round, floor } = Math, TAU = 2 * PI;
const rnd = (a, b) => a + (b - a) * random();

// how a material rings: lowest mode (Hz), the others as multiples, how long the lowest lasts (s), how fast higher ones die, how hard the blow is (ms), noise in it
const PLATE = [1, 1.73, 2.33, 3.05, 4.11, 5.27, 6.43, 7.9, 9.6, 11.8, 14.3, 17.1], BAR = [1, 2.76, 5.4, 8.93, 13.3];
export const RINGS = {
  steel: { f: 410, of: PLATE, last: 1.15, die: 0.50, blow: 0.35, hiss: 0.16, bright: 0.9 },
  hard: { f: 620, of: PLATE, last: 1.5, die: 0.45, blow: 0.25, hiss: 0.12, bright: 1 },
  aluminium: { f: 560, of: PLATE, last: 0.40, die: 0.62, blow: 0.6, hiss: 0.18, bright: 0.55 },
  titanium: { f: 720, of: PLATE, last: 0.95, die: 0.45, blow: 0.35, hiss: 0.18, bright: 0.8 },
  plastic: { f: 190, of: [1, 1.9, 2.8, 4.1, 5.6], last: 0.10, die: 0.6, blow: 2.2, hiss: 0.2, bright: 0.25 },
  clear: { f: 430, of: [1, 1.6, 2.5, 3.7, 5.2, 7.1], last: 0.12, die: 0.5, blow: 0.9, hiss: 0.3, bright: 0.5 },
  brittle: { f: 640, of: [1, 1.7, 2.9, 4.4, 6.3, 8.8], last: 0.045, die: 0.4, blow: 0.4, hiss: 0.7, bright: 0.8, crackle: 26 },
  wood: { f: 260, of: [1, 1.8, 2.9, 4.3, 6.1], last: 0.11, die: 0.6, blow: 1.0, hiss: 0.4, bright: 0.45, crackle: 14 },
  soft: { f: 95, of: [1, 1.6, 2.4], last: 0.07, die: 0.8, blow: 5, hiss: 0.25, bright: 0.08 },
  floor: { f: 58, of: [1, 1.44, 1.9, 2.6, 3.3, 4.3, 5.6, 7.1, 9.4, 12.2, 16, 21], last: 1.9, die: 0.58, blow: 1.6, hiss: 0.10, bright: 0.4 },
  bolt: { f: 3300, of: BAR, last: 0.30, die: 0.5, blow: 0.12, hiss: 0.06, bright: 1 },
};
const OF_LOOK = [[/titan/, 'titanium'], [/tungsten|black-oxide|ground/, 'hard'], [/^steel|copper|brass/, 'steel'], [/alum|magn/, 'aluminium'], [/poly/, 'clear'], [/carbon|fibre/, 'brittle'], [/ply/, 'wood'], [/rubber|foam|tpu|vinyl/, 'soft']];
export const ringOf = (look) => OF_LOOK.find(([r]) => r.test(look ?? ''))?.[1] ?? 'plastic';

const level = (out, top = 0.9) => { let m = 1e-6; for (const x of out) m = max(m, abs(x)); for (let k = 0; k < out.length; k++) out[k] *= top / m; return out; };

// adds a decaying sine from sample `at` on
function ring(out, sr, at, f, amp, last, phase = 0) {
  if (f > sr * 0.46) return;
  const r = exp(-6.9 / (last * sr) / 1), w = (TAU * f) / sr, n = min(out.length, at + round(last * sr * 1.05)), c = 2 * r * cos(w), rr = r * r;
  let a = sin(phase) * amp, b = sin(phase - w) * amp / r;
  for (let k = at; k < n; k++) { out[k] += a; const next = c * a - rr * b; b = a; a = next; }
}

// a band-pass (call it) and a low-pass (.low) that stay calm at any pitch, one sample at a time
export function band(sr, f, q = 1) {
  let a = 0, b = 0; const g = Math.tan((PI * min(f, sr * 0.45)) / sr), k = 1 / q, c1 = 1 / (1 + g * (g + k)), c2 = g * c1, c3 = g * c2;
  const run = (x) => { const d = x - b, mid = c1 * a + c2 * d, lo = b + c2 * a + c3 * d; a = 2 * mid - a; b = 2 * lo - b; return [mid * k, lo]; };
  return Object.assign((x) => run(x)[0], { low: (x) => run(x)[1] });
}

// Something struck once
export function struck(sr, name, { size = 1 } = {}) {
  const m = RINGS[name], out = new Float32Array(round(sr * (m.last * 1.15 + 0.12))), blow = max(2, round((m.blow / 1000) * sr)), pitch = rnd(0.92, 1.09) / size;
  m.of.forEach((k, n) => { const f = m.f * k * pitch * rnd(0.97, 1.03), soft = 1 / (1 + (f * m.blow * 0.0016) ** 2); for (const s of n < 5 ? [1, rnd(1.004, 1.012)] : [1]) ring(out, sr, 0, f * s, (0.9 * soft * rnd(0.5, 1)) / (1 + n * (1.1 - m.bright)), m.last * k ** -m.die * rnd(0.7, 1.2), rnd(0, 0.6)); });
  const noise = band(sr, 700 + 5200 * m.bright, 0.6), long = round(sr * (0.006 + m.blow * 0.004)); for (let k = 0; k < long * 5 && k < out.length; k++) out[k] += noise(rnd(-1, 1)) * m.hiss * exp(-k / long) * 3;
  for (let c = 0; c < (m.crackle ?? 0); c++) { const at = floor(random() ** 1.8 * sr * 0.16), g = rnd(0.15, 0.8) * (1 - at / (sr * 0.2)); ring(out, sr, at, rnd(900, 5200), g, rnd(0.003, 0.014)); }
  for (let k = 0; k < blow; k++) out[k] *= sin((PI / 2) * (k / blow));
  return level(out);
}

// The weight behind a big hit: a drop in pitch, felt more than heard
export function thump(sr) { const out = new Float32Array(round(sr * 0.5)); let p = 0; for (let k = 0; k < out.length; k++) { const t = k / sr; p += (TAU * (38 + 92 * exp(-t * 26))) / sr; out[k] = Math.tanh(2.4 * sin(p) * exp(-t * 8.5)) * min(1, t * 900); } return level(out); }

// Metal tearing: a crowd of small blows close together
export function crunch(sr, seconds = 0.34, top = 4200) { const out = new Float32Array(round(sr * seconds)); for (let n = 0; n < 230; n++) { const u = random() ** 1.7, at = floor(u * out.length * 0.92); ring(out, sr, at, rnd(260, top) * (1 - u * 0.35), rnd(0.2, 1) * (1 - u) ** 1.3, rnd(0.004, 0.045)); } return level(out); }

// Sliding, grinding: noise through the resonances of a plate, rough in time. Loops.
export function scrape(sr, seconds = 1.6, hz = 1500) {
  const n = round(sr * seconds), out = new Float32Array(n), f = [0.5, 0.83, 1.31, 1.9, 2.7].map((k) => band(sr, hz * k * rnd(0.95, 1.05), 9)); let rough = 0.5, aim = 0.5;
  for (let k = 0; k < n; k++) { if (k % 90 === 0) aim = random() ** 2.2; rough += (aim - rough) * 0.03; const x = rnd(-1, 1) * rough; let y = 0; for (const b of f) y += b(x); out[k] = y; }
  return level(seam(out, round(sr * 0.05)));
}

function seam(out, fade) { const n = out.length - fade; for (let k = 0; k < fade; k++) { const u = k / fade; out[k] = out[k] * Math.sqrt(u) + out[n + k] * Math.sqrt(1 - u); } return out.slice(0, n); }

export function hiss(sr, seconds = 2.4) { const out = new Float32Array(round(sr * seconds)); for (let k = 0; k < out.length; k++) out[k] = rnd(-1, 1) * 0.7; return out; }

// Fire: a low rush with snaps in it. Loops.
export function fire(sr, seconds = 4) {
  const n = round(sr * seconds), out = new Float32Array(n), low = band(sr, 230, 0.7), mid = band(sr, 900, 0.8); let puff = 0.5, aim = 0.5;
  for (let k = 0; k < n; k++) { if (k % 2400 === 0) aim = rnd(0.25, 1); puff += (aim - puff) * 0.0006; const x = rnd(-1, 1); out[k] = low.low(x) * puff * 1.0 + mid(x) * puff * 0.7; }
  for (let c = 0; c < seconds * 16; c++) ring(out, sr, floor(random() * n * 0.94), rnd(700, 4600), rnd(0.05, 0.55) ** 1.6, rnd(0.002, 0.012));
  return level(seam(out, round(sr * 0.1)), 0.8);
}

// A short circuit: crackle at twice mains-like roughness, with a hum under it
export function zap(sr, seconds = 0.3) { const out = new Float32Array(round(sr * seconds)), b = band(sr, 3400, 0.7); let on = 0; for (let k = 0; k < out.length; k++) { const t = k / sr; if (random() < 0.004) on = random() < 0.62 ? rnd(0.4, 1) : 0; const buzz = sin(TAU * 118 * t) > 0.2 ? 1 : 0.25; out[k] = (b(rnd(-1, 1)) * 1.5 * on * buzz + 0.12 * Math.sign(sin(TAU * 118 * t)) * on) * exp(-t * 7); } return level(out); }

// Gas let go: a valve, a rush, and the ram arriving at its stop
export function gas(sr) { const out = new Float32Array(round(sr * 0.55)), b = band(sr, 2300, 0.5), l = band(sr, 420, 0.8); for (let k = 0; k < out.length; k++) { const t = k / sr, x = rnd(-1, 1), g = min(1, t * 350) * exp(-t * 9); out[k] = (b(x) * 0.9 + l.low(x) * 0.8) * g; } ring(out, sr, 0, 1900, 0.35, 0.03); ring(out, sr, round(sr * 0.05), 190, 0.9, 0.09); ring(out, sr, round(sr * 0.05), 640, 0.5, 0.07); return level(out); }

// A cell letting go: hiss that rises, then thins out. A few seconds.
export function vent(sr) { const out = new Float32Array(round(sr * 2.6)), a = band(sr, 3200, 0.8), b = band(sr, 5200, 1.4); for (let k = 0; k < out.length; k++) { const t = k / sr, x = rnd(-1, 1); out[k] = (a(x) + b(x) * 0.7) * min(1, t * 7) * exp(-t * 1.5) * (0.85 + 0.15 * sin(t * 47 + 3 * sin(t * 13))); } return level(out, 0.8); }

// A belt letting go, a chain on the floor
export function whip(sr) { const out = new Float32Array(round(sr * 0.32)), b = band(sr, 2600, 0.9); for (let k = 0; k < out.length; k++) { const t = k / sr; out[k] = b(rnd(-1, 1)) * (exp(-t * 130) * 2 + 0.7 * exp(-((t - 0.085) ** 2) * 9000)); } ring(out, sr, 0, 240, 0.9, 0.05); ring(out, sr, round(sr * 0.085), 150, 0.8, 0.07); return level(out); }
export function rattle(sr) { const out = new Float32Array(round(sr * 0.9)); for (let n = 0; n < 46; n++) { const u = random() ** 1.6, at = floor(u * sr * 0.75); ring(out, sr, at, rnd(1500, 5200), (1 - u) * rnd(0.2, 0.9), rnd(0.008, 0.04)); ring(out, sr, at, rnd(420, 900), (1 - u) * 0.4, 0.02); } return level(out); }
// Gears skipping over each other
export function strip(sr) { const out = new Float32Array(round(sr * 0.62)); for (let at = 0, n = 0; at < out.length - 900; at += round(sr * (0.011 + n * 0.00045) * rnd(0.85, 1.2)), n++) for (const [f, a] of [[820, 1], [1510, 0.7], [2750, 0.5]]) ring(out, sr, at, f * rnd(0.94, 1.06), a * (1 - at / out.length) * rnd(0.4, 1), 0.016); return level(out); }
export function squeal(sr) { const out = new Float32Array(round(sr * 0.75)); let p = 0; for (let k = 0; k < out.length; k++) { const t = k / sr, f = 2350 - 900 * t + 60 * sin(t * 210); p += (TAU * f) / sr; out[k] = (sin(p) + 0.5 * sin(2 * p + 1) + 0.35 * sin(3.01 * p) + rnd(-0.35, 0.35)) * min(1, t * 40) * exp(-t * 4.5); } return level(out, 0.7); }

// The box's horn: a reed, two notes a fourth apart, driven hard
export function horn(sr, seconds = 1, f = 196) {
  const out = new Float32Array(round(sr * (seconds + 0.12))), p = [0, 0, 0, 0], notes = [1, 1.006, 1.335, 1.342], b = band(sr, 760, 0.8), c = band(sr, 1900, 1.2);
  for (let k = 0; k < out.length; k++) { const t = k / sr, bend = 1 - 0.05 * exp(-t * 34); let x = 0; notes.forEach((n, i) => { p[i] = (p[i] + (f * n * bend) / sr) % 1; x += (p[i] * 2 - 1) * (0.7 + 0.3 * sin(TAU * p[i])); }); const g = min(1, t * 55) * (t > seconds ? max(0, 1 - (t - seconds) * 11) : 1); out[k] = Math.tanh(b(x) * 0.95 + c(x) * 0.35 + b.low(x) * 0) * g; }
  return level(out, 0.85);
}
// The three beats before it: a dry knock with a note in it
export function beat(sr) { const out = new Float32Array(round(sr * 0.26)); ring(out, sr, 0, 392, 1, 0.2); ring(out, sr, 0, 784, 0.35, 0.11); ring(out, sr, 0, 1960, 0.18, 0.02); ring(out, sr, 0, 98, 0.8, 0.09); for (let k = 0; k < 40; k++) out[k] *= k / 40; return level(out, 0.8); }

// --- people ------------------------------------------------------------------------------------------------------

const VOWELS = { ah: [730, 1180, 2500], eh: [560, 1750, 2500], oh: [480, 860, 2400], oo: [330, 720, 2300], ee: [300, 2200, 2950] };
const MOUTHS = Object.values(VOWELS);

// One throat: a buzz at `pitch(t)` through three resonances that wander, loud as `loud(t)`
function throat(out, sr, from, seconds, pitch, loud, mouth, breath) {
  const n = round(seconds * sr), f = [0, 1, 2].map(() => ({ a: 0, b: 0, g: 0, c: 0 })), amp = [1, 0.55, 0.22], tight = 0.13; let p = random(), m = mouth(0), g = 0, hz = 150;
  for (let k = 0; k < n; k++) {
    if (k % 64 === 0) { const t = k / sr; m = mouth(t); g = loud(t); hz = pitch(t); f.forEach((r, i) => { r.g = Math.tan((PI * m[i]) / sr); r.c = 1 / (1 + r.g * (r.g + tight)); }); }
    p += hz / sr; if (p >= 1) p -= 1;
    const x = ((1 - p) ** 3 * 2 - 0.5) * (1 - breath) + rnd(-0.5, 0.5) * breath; let y = 0;
    for (let i = 0; i < 3; i++) { const r = f[i], d = x - r.b, c2 = r.g * r.c, mid = r.c * r.a + c2 * d, lo = r.b + c2 * r.a + r.g * c2 * d; r.a = 2 * mid - r.a; r.b = 2 * lo - r.b; y += mid * tight * amp[i]; }
    out[(from + k) % out.length] += y * g;
  }
}

/** Renders many throats, a few at a time, so that the picture keeps running. kind: 'murmur' (talk, loops), 'cheer' (loops), 'ooh' (once) */
export async function people(sr, kind, breathe = () => null) {
  const seconds = { murmur: 7, cheer: 5, ooh: 2.4 }[kind], count = { murmur: 30, cheer: 40, ooh: 34 }[kind], out = [new Float32Array(round(seconds * sr)), new Float32Array(round(seconds * sr))];
  for (let v = 0; v < count; v++) {
    const one = new Float32Array(out[0].length), high = random() < 0.42, low = high ? rnd(180, 250) : rnd(95, 145), far = rnd(0.3, 1), side = rnd(0.12, 0.88);
    if (kind === 'murmur') {
      const rate = rnd(3.2, 5.4), seed = rnd(0, 99), syl = [], talk = []; for (let k = 0; k < 60; k++) { syl.push(MOUTHS[floor(random() * 5)]); talk.push(random() < 0.62 ? rnd(0.3, 1) : 0); }
      throat(one, sr, 0, seconds, (t) => low * (1 + 0.10 * sin(t * 1.7 + seed) + 0.05 * sin(t * 6.1 + seed)), (t) => { const x = t * rate, k = floor(x) % 60; return talk[k] * sin(PI * (x % 1)) ** 0.8; }, (t) => syl[floor(t * rate) % 60], 0.12);
    } else if (kind === 'cheer') {
      const top = low * rnd(1.7, 2.6), start = random() * seconds; let t0 = 0;
      while (t0 < seconds - 0.8) { const long = rnd(0.7, 1.9), a = [VOWELS.ah, VOWELS.eh, VOWELS.oh][floor(random() * 3)], wob = rnd(4, 7); throat(one, sr, floor((start + t0) * sr), min(long, seconds), (t) => top * (0.82 + 0.24 * sin((PI * t) / long)) * (1 + 0.015 * sin(t * TAU * wob)), (t) => min(1, t * 9) * max(0, 1 - (t / long) ** 3), () => a, 0.3); t0 += long * rnd(0.7, 1.3); }
      const claps = rnd(3.6, 5.2), b = band(sr, rnd(1000, 1900), 1.1); for (let t = random(); t < seconds; t += 1 / claps * rnd(0.88, 1.12)) { const at = floor(t * sr); for (let k = 0; k < sr * 0.02; k++) one[(at + k) % one.length] += b(rnd(-1, 1)) * exp(-k / (sr * 0.0035)) * 0.9; }
    } else {
      const top = low * rnd(1.25, 1.7), late = rnd(0, 0.16); throat(one, sr, floor(late * sr), seconds - late - 0.02, (t) => top * (0.86 + 0.26 * exp(-((t - 0.28) ** 2) * 14) - 0.10 * t), (t) => min(1, t * 8) * exp(-max(0, t - 0.5) * 2.3), (t) => VOWELS.oh.map((x, i) => x + (VOWELS.oo[i] - x) * min(1, t * 1.6)), 0.24);
    }
    const damp = band(sr, 900 + 3600 * far, 0.7); for (let k = 0; k < one.length; k++) { const y = damp.low(one[k]) * far; out[0][k] += y * cos(side * PI / 2); out[1][k] += y * sin(side * PI / 2); }
    await breathe();
  }
  const m = max(...out.map((o) => { let x = 1e-6; for (const y of o) x = max(x, abs(y)); return x; })); for (const o of out) for (let k = 0; k < o.length; k++) o[k] *= 0.9 / m;
  return out;
}

// A big hall with a steel box in it
export function hall(sr, seconds = 1.7) {
  return [0, 1].map(() => {
    const out = new Float32Array(round(sr * seconds)); let y = 0;
    for (let k = 0; k < out.length; k++) { const t = k / sr, dark = exp(-t * 2.6); y += (rnd(-1, 1) - y) * (0.10 + 0.75 * dark); out[k] = y * exp(-t * 4.1) * min(1, t * 60) * 0.5; }
    for (let e = 0; e < 14; e++) { const at = floor(sr * (0.006 + 0.075 * random() ** 1.5)); out[at] += rnd(-1, 1) * 0.9 * exp(-e * 0.09); }
    return out;
  });
}
