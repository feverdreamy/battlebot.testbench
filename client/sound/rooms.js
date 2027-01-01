// The places: how each answers a sound, and what can be heard in it when nobody does anything.
import { Filter, dice } from './dsp.js';

/**
 * size: metres · dies: seconds until an echo has gone (60 dB), for the bottom, the middle and the top · wet: how much of it is heard (dB) ·
 * bed: machines that are always on, with what they are told and how much louder or softer (dB) · far: things now and then, a long way off ·
 * rain: whether it can be heard here · low: dB for what of it lies under 260 Hz, runs: dB for the echo of what goes on and on. In the yard two engines
 * filled the hall until their echo was 10 dB louder than they were, and a blow of 111 kJ stood only 10 dB over it
 */
export const ROOMS = {
  hall: {
    size: [22, 14, 5.5], dies: [1.15, 0.95, 0.5], wall: 0.72, wet: -13,
    bed: { lamps: [{ many: 6 }, 0], air: [{ size: 0.45, fan: 0.6 }, 0] }, far: true, rain: 1
  },
  store: {
    size: [6.5, 4.2, 3], dies: [0.42, 0.34, 0.2], wall: 0.5, wet: -15,
    bed: { lamps: [{ many: 3 }, 2], air: [{ size: 0.15, fan: 0.3 }, -3] }, far: false, rain: 0.35
  },
  box: {
    size: [9, 9, 4.2], dies: [1.25, 1.05, 0.55], wall: 0.8, wet: -13, bed: { air: [{ size: 0.8, fan: 0.3 }, -3] }, far: false, rain: 0
  },
  yard: {
    size: [64, 38, 17], dies: [4.6, 3.6, 1.5], wall: 0.8, wet: -9.5, low: -10, runs: -3,
    bed: { air: [{ size: 1, fan: 0.6, wind: 0.5 }, 3], lamps: [{ many: 12 }, -3] }, far: true, rain: 1.2
  },
};
ROOMS.shop = ROOMS.hall;

// what is going on somewhere behind: [sound, what it is told, dB against its usual level]
export const FAR = {
  hall: [['grinder', { seconds: 2.2 }, -4], ['hammer', { blows: 3, on: 'anvil' }, -6], ['compressor', { seconds: 9 }, 0],
    ['bandsaw', { seconds: 5, material: 'steel' }, -4], ['ratchet', {}, 0], ['put', { mass: 4, on: 'steel', size: 0.3 }, 0],
    ['door', { open: false }, -4], ['mill', { seconds: 6 }, -4]],
  yard: [['beam', {}, -6], ['chain', { links: 34 }, -4], ['hoist', { seconds: 5 }, -2], ['grinder', { seconds: 3 }, 0],
    ['hammer', { blows: 4, on: 'anvil', size: 0.5 }, 2], ['groan', {}, -4], ['mig', { seconds: 4 }, 0], ['gantry', { seconds: 6 }, -4],
    ['valve', {}, 0]],
};

/**
 * What a room does to one sharp clap: [left, right]. The first echoes come off the real walls, the rest is noise that dies as fast as the
 * room lets it
 */
export function echo(name, sr, seed) {
  const { size, dies, wall } = ROOMS[name] ?? ROOMS.hall, r = dice(seed), long = Math.ceil(sr * Math.max(...dies) * 1.05),
    out = [new Float32Array(long), new Float32Array(long)], C = 343;
  const me = size.map((s, k) => s * [0.46, 0.57, 0.36][k]), it = size.map((s, k) => s * [0.62, 0.4, 0.2][k]),
    straight = Math.hypot(...me.map((x, k) => x - it[k]));
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (let k = -2; k <= 2; k++) {
    const bounces = Math.abs(i) + Math.abs(j) + Math.abs(k); if (!bounces || bounces > 4) continue;
    const at = [i, j, k].map((n, a) => (n % 2 ? size[a] * (n + 1) - it[a] : size[a] * n + it[a]) - me[a]), far = Math.hypot(...at),
      when = Math.round(((far - straight) / C) * sr), g = (wall ** bounces * straight) / far;
    if (when >= long - 40) continue;
    const side = at[0] / far;
    [Math.sqrt(0.5 - side * 0.45), Math.sqrt(0.5 + side * 0.45)]
      .forEach((e,
        c) => { const from = when + (c ? 1 : 0) * Math.round(side * 14 + 14);
        let y = 0;
        for (let n = 0; n < 24 + 14 * bounces; n++) {
          y += ((n < 2 ? 1 : 0) - y) * (0.8 / bounces ** 0.5); if (from + n < long) out[c][from + n] += y * g * e * r.side();
        } });
  }
  // five bands of noise, each with a life of its own; it builds up while the first echoes thin out
  const mean = (4 * size[0] * size[1] * size[2]) / (2 * (size[0] * size[1] + size[1] * size[2] + size[0] * size[2])),
    build = (mean / C) * 1.6,
    bands = [[110, dies[0]], [330, (dies[0] + dies[1]) / 2], [1000, dies[1]], [3000, (dies[1] + dies[2]) / 2], [8000, dies[2]]];
  for (let c = 0; c < 2; c++) for (const [f, last] of bands) {
    const filter = new Filter(sr, f, 0.75), n = Math.min(long, Math.ceil(last * 1.05 * sr)), q = Math.exp(-6.9 / (last * sr)),
      g0 = 0.11 / Math.sqrt(f / 1000) ** 0.55;
    let e = g0;
    for (let k = 0; k < n; k++) {
      const t = k / sr, u = t < build ? (t / build) ** 2 : 1; out[c][k] += filter.band(r() * 2 - 1) * e * u; e *= q;
    }
  }
  const power = Math.sqrt((out[0].reduce((a, x) => a + x * x, 0) + out[1].reduce((a, x) => a + x * x, 0)) / 2);
  for (const x of out) {
    for (let k = 0; k < long; k++) x[k] /= power;
    const end = Math.min(long, Math.round(0.03 * sr));
    for (let k = 0; k < end; k++) x[long - 1 - k] *= k / end;
  }
  return out;
}
