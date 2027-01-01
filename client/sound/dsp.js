// The building blocks of every sound: dice, filters, ringing modes, bursts of noise. Plain arrays of samples, no browser needed,
// so the same code runs in the page, on the audio thread, in a worker and in the tests.

export const TAU = Math.PI * 2;
export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
export const gain = (db) => 10 ** (db / 20);
export const decibels = (x) => 20 * Math.log10(Math.max(1e-9, x));

/** Random numbers from a seed, so that a sound can be made twice for a test and never twice for an ear. */
export function dice(seed = Math.random() * 2 ** 32) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.between = (lo, hi) => lo + (hi - lo) * r();
  r.vary = (x, part = 0.1) => x * (1 + part * (2 * r() - 1));
  r.pick = (list) => list[Math.floor(r() * list.length)];
  r.side = () => (r() < 0.5 ? -1 : 1);
  r.wait = (rate) => -Math.log(1 - r() * 0.999999) / rate;      // seconds until the next of things that happen `rate` times a second
  return r;
}

/** A filter that stays calm while its frequency moves. low, band and high of the same input. */
export class Filter {
  constructor(sr, f = 1000, q = 0.7) { this.sr = sr; this.a = 0; this.b = 0; this.set(f, q); }

  set(f, q = 1 / this.k) {
    const g = Math.tan((Math.PI * clamp(f, 5, this.sr * 0.45)) / this.sr);
    this.k = 1 / q; this.c1 = 1 / (1 + g * (g + this.k)); this.c2 = g * this.c1; this.c3 = g * this.c2;
  }

  run(x) {
    const d = x - this.b, mid = this.c1 * this.a + this.c2 * d;
    this.lo = this.b + this.c2 * this.a + this.c3 * d;
    this.a = 2 * mid - this.a; this.b = 2 * this.lo - this.b;
    return mid;
  }

  low(x) { this.run(x); return this.lo; }
  band(x) { return this.run(x) * this.k; }                       // as loud at its middle whatever the q
  high(x) { const mid = this.run(x); return x - this.k * mid - this.lo; }
}

/**
 * Several resonances side by side that something keeps shaking: a housing, a sheet, a pipe. modes: [hertz, seconds to die, gain].
 * It is set for noise and knocks: they come out as loud whatever the ring. A steady note would run away with a long ring, so what
 * hums is sent through a shell made for: 'tones'.
 */
export class Shell {
  constructor(sr, modes, made = 'noise') {
    const ok = modes.filter(([f]) => f < sr * 0.45), n = ok.length;
    this.n = n; this.y1 = new Float64Array(n); this.y2 = new Float64Array(n);
    this.c = new Float64Array(n); this.d = new Float64Array(n); this.g = new Float64Array(n);
    ok.forEach(([f, last, g], k) => {
      const r = Math.exp(-6.9 / (last * sr));
      this.c[k] = 2 * r * Math.cos((TAU * f) / sr); this.d[k] = -r * r;
      this.g[k] = g * Math.sin((TAU * f) / sr) * (made === 'tones' ? 2 * (1 - r) : Math.sqrt(2 * (1 - r * r)));
    });
  }

  run(x) {
    let sum = 0;
    for (let k = 0; k < this.n; k++) {
      const y = x * this.g[k] + this.c[k] * this.y1[k] + this.d[k] * this.y2[k];
      this.y2[k] = this.y1[k]; this.y1[k] = y; sum += y;
    }
    return sum;
  }
}

/** One turn of something that turns, as a table: orders = [[times a turn, gain], …]. uneven: no two teeth are quite alike. */
export class Wheel {
  constructor(sr, r, orders, { top = 100, uneven = 0.1 } = {}) {
    const n = 4096, table = new Float32Array(n + 1);
    for (const [order, g] of orders) {
      if (order * top > sr * 0.42) continue;                     // it would fold back as a wrong note
      const phase = r() * TAU;
      for (let i = 0; i < n; i++) table[i] += g * Math.sin((TAU * order * i) / n + phase);
    }
    const lumps = [1, 2, 3].map((k) => [k, uneven * r() / k, r() * TAU]);
    for (let i = 0; i < n; i++) table[i] *= 1 + lumps.reduce((sum, [k, g, p]) => sum + g * Math.sin((TAU * k * i) / n + p), 0);
    table[n] = table[0];
    this.table = table; this.sr = sr; this.at = r();
  }

  run(hz) {                                                      // hz: turns a second. .new says that a turn has just begun
    this.at += hz / this.sr; this.new = this.at >= 1; if (this.new) this.at -= Math.floor(this.at);
    const x = this.at * 4096, i = x | 0;
    return this.table[i] + (this.table[i + 1] - this.table[i]) * (x - i);
  }
}

/** Something that wanders between two values about `rate` times a second. */
export class Wander {
  constructor(sr, r, lo, hi, rate) {
    Object.assign(this, { r, lo, hi, step: rate / sr, k: 1, from: r.between(lo, hi), to: r.between(lo, hi) });
  }

  run(n = 1) {
    this.k += this.step * n;
    if (this.k >= 1) { this.k -= Math.floor(this.k); this.from = this.to; this.to = this.r.between(this.lo, this.hi); }
    return this.from + (this.to - this.from) * ease(this.k);
  }
}

/** Short grains that arrive at random: crackle, chips, sparks, small stones. */
export class Crackle {
  constructor(sr, r, { lo = 2000, hi = 6000, last = 0.004, spread = 3 } = {}) {
    Object.assign(this, { sr, r, lo, hi, last, spread, k: 0, n: 6 });
    this.y1 = new Float64Array(6); this.y2 = new Float64Array(6); this.c = new Float64Array(6); this.d = new Float64Array(6);
  }

  run(rate, loud = 1) {                                          // rate: grains a second
    const { r, sr } = this;
    if (rate > 0 && r() < rate / sr) {
      const k = (this.k = (this.k + 1) % this.n), f = Math.min(sr * 0.43, this.lo * (this.hi / this.lo) ** r());
      const q = Math.exp(-6.9 / (this.last * (0.4 + 1.2 * r()) * sr));
      this.c[k] = 2 * q * Math.cos((TAU * f) / sr); this.d[k] = -q * q;
      this.y1[k] += loud * r() ** this.spread * r.side() * Math.sin((TAU * f) / sr);
    }
    let sum = 0;
    for (let k = 0; k < this.n; k++) {
      const y = this.c[k] * this.y1[k] + this.d[k] * this.y2[k];
      this.y2[k] = this.y1[k]; this.y1[k] = y; sum += y;
    }
    return sum;
  }
}

/** Noise with as much in every octave: what air and distance sound like. */
export class Pink {
  constructor(r) { this.r = r; this.a = 0; this.b = 0; this.c = 0; }

  run() {
    const w = this.r() * 2 - 1;
    this.a = 0.99765 * this.a + w * 0.099; this.b = 0.963 * this.b + w * 0.2965; this.c = 0.57 * this.c + w * 1.0527;
    return (this.a + this.b + this.c + w * 0.1848) * 0.25;
  }
}

/** A sheet of samples that a sound is put together on. Times in seconds, gains as plain factors. */
export class Take {
  constructor(sr, seconds, r) { this.sr = sr; this.r = r; this.out = new Float32Array(Math.max(8, Math.ceil(seconds * sr))); }

  get seconds() { return this.out.length / this.sr; }

  add(samples, at = 0, g = 1) {
    const { out } = this, from = Math.max(0, Math.round(at * this.sr)), n = Math.min(samples.length, out.length - from);
    for (let k = 0; k < n; k++) out[from + k] += samples[k] * g;
    return this;
  }

  /** One mode ringing. soft: seconds it takes to start. bend: what its pitch is multiplied with by the end */
  ring(at, f, g, last, { soft = 0, bend = 1, phase = 0 } = {}) {
    const { sr, out } = this, from = Math.round(at * sr);
    if (f > sr * 0.45 || from >= out.length || from < 0) return this;
    const n = Math.min(out.length - from, Math.round(last * 1.1 * sr)), q = Math.exp(-6.9 / (last * sr)), rise = soft * sr;
    const slide = bend === 1 ? 1 : bend ** (1 / n);
    let w = (TAU * f) / sr, p = phase, e = g;
    if (slide === 1) {                                           // the cheap way: two multiplications a sample
      const c = 2 * q * Math.cos(w), d = -q * q;
      let y1 = Math.sin(phase) * g, y2 = (Math.sin(phase - w) * g) / q;
      for (let k = 0; k < n; k++) {
        out[from + k] += k < rise ? y1 * Math.sin((Math.PI / 2) * (k / rise)) : y1; const y = c * y1 + d * y2; y2 = y1; y1 = y;
      }
      return this;
    }
    for (let k = 0; k < n; k++) { out[from + k] += Math.sin(p) * e * (k < rise ? k / rise : 1); p += w; w *= slide; e *= q; }
    return this;
  }

  /**
   * A breath of noise. f..to: where it lies, q: how narrow; attack, then it holds and falls away with `curve`. shape(t, u) for anything
   * else
   */
  puff({ at = 0, seconds = 0.1, f = 2000, to = f, q = 0.7, kind = 'band', attack = 0.003, hold = 0, curve = 2, gain: g = 1, rough = 0,
    shape = null }) {
    const { sr, out, r } = this, from = Math.round(at * sr), n = Math.min(out.length - from, Math.round(seconds * sr)),
      filter = new Filter(sr, f, q);
    const wobble = rough ? new Wander(sr, r, 1 - rough, 1, 60) : null, start = attack / seconds, held = start + hold / seconds;
    let e = 0;
    for (let k = 0; k < n; k++) {
      if (k % 16 === 0) {
        const u = k / n;
        e = u < start ? ease(u / start) : u < held ? 1 : (1 - (u - held) / (1 - held)) ** curve;
        if (shape) e *= shape(k / sr, u);
        if (wobble) e *= wobble.run(16);
        if (to !== f) filter.set(f * (to / f) ** u);
      }
      const x = r() * 2 - 1;
      out[from + k] += filter[kind](x) * e * g * (k < 16 ? k / 16 : 1) * (n - k < 32 ? (n - k) / 32 : 1);
    }
    return this;
  }

  /** The weight behind a blow: a low note that falls, with enough above it to be heard on a small speaker */
  thump({ at = 0, from = 120, to = 45, fall = 26, seconds = 0.4, gain: g = 1, drive = 1.6, attack = 0.0015 }) {
    const { sr, out } = this, start = Math.round(at * sr), n = Math.min(out.length - start, Math.round(seconds * sr));
    let p = 0;
    for (let k = 0; k < n; k++) {
      const t = k / sr, u = k / n;
      p += (TAU * (to + (from - to) * Math.exp(-t * fall))) / sr;
      out[start + k] += (Math.tanh(drive * Math.sin(p) * (1 - u) ** 2) / Math.tanh(drive)) * Math.min(1, t / attack) * (1 - u) ** 1.2 * g;
    }
    return this;
  }

  /** Plays a machine (one of the runs) into the take. moves(t) gives what it is told at that moment */
  machine(run, moves, { at = 0, seconds = this.seconds - at, gain: g = 1, left = null } = {}) {
    const { sr, out } = this, block = new Float32Array(128), from = Math.round(at * sr),
      end = Math.min(out.length, from + Math.round(seconds * sr));
    for (let k = from; k < end; k += 128) {
      run.set(moves((k - from) / sr)); block.fill(0); run.fill(block, 128);
      const n = Math.min(128, end - k);
      for (let j = 0; j < n; j++) out[k + j] += block[j] * g;
    }
    left?.(run);
    return this;
  }
}

/** Smooth ends, nothing under what a speaker can do. */
export function tidy(out, sr, { fadeIn = 0.0004, fadeOut = 0.012, floor = 16 } = {}) {
  const cut = (TAU * floor) / sr; let lo = 0;
  if (floor) for (let k = 0; k < out.length; k++) { lo += (out[k] - lo) * cut; out[k] -= lo; }
  const a = Math.min(out.length >> 1, Math.round(fadeIn * sr)), b = Math.min(out.length >> 1, Math.round(fadeOut * sr));
  for (let k = 0; k < a; k++) out[k] *= k / a;
  for (let k = 0; k < b; k++) out[out.length - 1 - k] *= ease(k / b);
  return out;
}

/** Joins the end of a stretch of noise to its beginning, so that it can go round. */
export function loopable(out, fade) {
  const n = out.length - fade;
  for (let k = 0; k < fade; k++) { const u = k / fade; out[k] = out[k] * Math.sqrt(u) + out[n + k] * Math.sqrt(1 - u); }
  return out.slice(0, n);
}
