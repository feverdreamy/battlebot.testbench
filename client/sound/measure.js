// How loud, how sharp, how clean: numbers about a stretch of samples. Used to set every sound to its level when it is made, by the
// tests, and by the lab page that draws them.
import { clamp, decibels } from './dsp.js';

// The two filters of ITU-R BS.1770 ("K"): an ear in front of a head, deaf to the very low
function weigher(sr) {
  const section = (b, a) => {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (x) => { const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  };
  let K = Math.tan((Math.PI * 1681.974450955533) / sr), Q = 0.7071752369554196;
  const top = 10 ** (3.999843853973347 / 20), mid = top ** 0.4996667741545416, n = 1 + K / Q + K * K;
  const shelf =
    section([(top + (mid * K) / Q + K * K) / n, (2 * (K * K - top)) / n, (top - (mid * K) / Q + K * K) / n],
      [(2 * (K * K - 1)) / n, (1 - K / Q + K * K) / n]);
  K = Math.tan((Math.PI * 38.13547087602444) / sr); Q = 0.5003270373238773;
  const m = 1 + K / Q + K * K, low = section([1, -2, 1], [(2 * (K * K - 1)) / m, (1 - K / Q + K * K) / m]);
  return (x) => low(shelf(x));
}

/** Loudness in LUFS of the loudest `window` seconds. 0.2 s is about what an ear adds up, 3 s is what a meter calls short-term. */
export function loudness(channels, sr, window = 0.2) {
  const list = Array.isArray(channels) ? channels : [channels], step = Math.max(1, Math.round(sr * 0.01)), length = list[0].length;
  const steps = Math.ceil(length / step), power = new Float64Array(steps);
  for (const x of list) { const w = weigher(sr); for (let k = 0; k < length; k++) { const y = w(x[k]); power[(k / step) | 0] += y * y; } }
  const wide = Math.max(1, Math.round(window / 0.01)); let sum = 0, best = 0;
  for (let k = 0; k < steps; k++) { sum += power[k]; if (k >= wide) sum -= power[k - wide]; if (sum > best) best = sum; }
  return -0.691 + 10 * Math.log10(best / (wide * step) + 1e-14);
}

export function peak(channels) {
  let top = 0;
  for (const x of Array.isArray(channels) ? channels : [channels])
    for (let k = 0; k < x.length; k++) { const a = Math.abs(x[k]); if (a > top) top = a; }
  return top;
}

export function rms(x, from = 0, to = x.length) {
  let sum = 0; for (let k = from; k < to; k++) sum += x[k] * x[k]; return Math.sqrt(sum / Math.max(1, to - from));
}

const circles = new Map();
function circle(n) {
  if (!circles.has(n)) {
    const turn = (f) => Float64Array.from({ length: n >> 1 }, (_, k) => f((-2 * Math.PI * k) / n));
    circles.set(n, { cos: turn(Math.cos), sin: turn(Math.sin) });
  }
  return circles.get(n);
}

/** Magnitudes of n/2 bins, Hann window. n is a power of two */
export function spectrum(x, from = 0, n = 2048) {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let k = 0; k < n; k++) re[k] = (x[from + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / n));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  const { cos, sin } = circle(n);
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let from = 0; from < n; from += size) {
      for (let i = from, w = 0; i < from + half; i++, w += step) {
        const k = i + half, c = cos[w], s = sin[w], tr = re[k] * c - im[k] * s, ti = re[k] * s + im[k] * c;
        re[k] = re[i] - tr;
        im[k] = im[i] - ti;
        re[i] += tr;
        im[i] += ti;
      }
    }
  }
  const out = new Float64Array(n >> 1);
  for (let k = 0; k < out.length; k++) out[k] = (Math.hypot(re[k], im[k]) * 4) / n;
  return out;
}

/** Average spectrum of the whole stretch, as power per bin */
export function average(x, n = 4096) {
  const sum = new Float64Array(n >> 1), hop = Math.max(n >> 1, Math.ceil(x.length / 60)); let count = 0;
  for (let at = 0; at === 0 || at + n <= x.length; at += hop) { spectrum(x, at, n).forEach((v, k) => { sum[k] += v * v; }); count++; }
  return sum.map((v) => v / count);
}

/** Where the middle of the sound lies, in Hz: half of the power is above it (the ear's weighting left out) */
export function middle(x, sr) {
  const p = average(x), all = p.reduce((a, v) => a + v, 0); let sum = 0;
  for (let k = 0; k < p.length; k++) { sum += p[k]; if (sum > all / 2) return (k * sr) / (p.length * 2); }
  return 0;
}

/** The strongest separate notes, [Hz, dB under the strongest] */
export function notes(x, sr, count = 6, n = 16384) {
  const p = average(x, x.length > n ? n : 4096), found = [];
  for (let k = 3; k < p.length - 3; k++)
    if (p[k] > p[k - 1] && p[k] >= p[k + 1] && p[k] > 4 * (p[k - 3] + p[k + 3])) found.push([(k * sr) / (p.length * 2), p[k]]);
  found.sort((a, b) => b[1] - a[1]);
  const top = found[0]?.[1] ?? 1;
  return found.slice(0, count).map(([f, v]) => [Math.round(f), Math.round(5 * Math.log10(v / top) * 2)]);
}

/** Time in seconds until the envelope has come down by `db` from its top */
export function falls(x, sr, db = 20) {
  const step = Math.round(sr * 0.004), env = [];
  for (let k = 0; k + step <= x.length; k += step) env.push(rms(x, k, k + step));
  const top = env.reduce((best, v, k) => (v > env[best] ? k : best), 0), under = env[top] * 10 ** (-db / 20);
  let last = top; for (let k = top; k < env.length; k++) if (env[k] > under) last = k;
  return ((last - top) * step) / sr;
}

/** Everything at once. edges: how far from silence it begins and ends, as a part of its peak */
export function measure(channels, sr) {
  const list = Array.isArray(channels) ? channels : [channels], one = list[0], top = peak(list),
    bad = list.some((x) => x.some((v) => !Number.isFinite(v)));
  const lufs = loudness(list, sr), long = loudness(list, sr, Math.min(3, one.length / sr)),
    dc = Math.abs(one.reduce((a, v) => a + v, 0) / one.length);
  return {
    seconds: one.length / sr, bad, peak: decibels(top), lufs, long, crest: decibels(top) - decibels(rms(one)), middle: middle(one, sr),
    falls: falls(one, sr),
    edges: [Math.abs(one[0]) / (top || 1), Math.abs(one.at(-1)) / (top || 1)], dc, clamped: clamp(top, 0, 1) !== top,
  };
}
