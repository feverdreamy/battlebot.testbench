// Measures a recording against the rules of SOUND PROMPT.md. Nobody listens here: these are numbers, and they find mistakes, not taste.
import { Filter, TAU, decibels } from '../client/sound/dsp.js';
import { average, loudness, peak, rms, spectrum } from '../client/sound/measure.js';

const db = (x) => 10 * Math.log10(Math.max(1e-20, x));
const HIT = /^(crack|bite|big_crack)/;

/** The part of the energy between two frequencies, in dB. p from average(), n its length of window */
const share = (p, sr, lo, hi) => {
  let part = 0, all = 0;
  p.forEach((v, k) => { const f = (k * sr) / (p.length * 2); all += v; if (f >= lo && f < hi) part += v; });
  return db(part / all);
};

// how far a frequency stands above what lies beside it, in dB. p has bins of `bin` Hz
function stands(p, bin, hz, wide = 9) {
  const at = Math.round(hz / bin), near = Math.max(1, Math.round(0.6 / bin)); let top = 0; const beside = [];
  for (let k = at - near; k <= at + near; k++) top = Math.max(top, p[k] ?? 0);
  for (let k = Math.max(1, at - Math.round(wide / bin)); k <= at + Math.round(wide / bin); k++)
    if (Math.abs(k - at) > near * 3) beside.push(p[k] ?? 0);
  beside.sort((a, b) => a - b);
  return db(top / (beside[beside.length >> 1] || 1e-20));
}

// fine enough to tell 33 Hz from 34. Worked out once for each recording
const known = new WeakMap(), slowly = (x) => { if (!known.has(x)) known.set(x, average(x, 65536)); return known.get(x); };
const TURNS = /^(rotor|flywheel|engine)/;                       // what turns without a gearbox: its notes are multiples of its speed

/** How fast the thing on the recording really turns: the speed near the one that is claimed whose first eight multiples are there */
export function turns(x, sr, claimed) {
  if (!claimed || x.length < 70000) return null;
  const p = slowly(x), bin = sr / 65536, want = claimed / 60; let best = [0, -1];
  const there = (f) => {
    let sum = 0; for (let k = 1; k <= 8; k++) sum += Math.min(24, Math.max(0, stands(p, bin, f * k) - 8)); return sum;
  };
  for (let f = want * 0.84; f <= want * 1.16; f += Math.max(0.08, want * 0.0016)) {
    const sum = there(f); if (sum > best[1] * 1.02) best = [f, sum];
  }
  // the list is believed unless another speed explains far more
  return best[1] > 30 && there(want) < best[1] * 0.6 ? best[0] * 60 : claimed;
}

/** A strong steady tone under 300 Hz that is no multiple of half a turn -> { hz, share } or null */
export function foreign(x, sr, claimed) {
  const p = slowly(x), bin = sr / 65536, rpm = turns(x, sr, claimed); if (!rpm) return null;
  let at = Math.round(20 / bin); for (let k = at; k < 300 / bin; k++) if (p[k] > p[at]) at = k;
  const [a, b, c] = [p[at - 1], p[at], p[at + 1]].map((v) => Math.log(v + 1e-20)), hz = (at + (0.5 * (a - c)) / (a - 2 * b + c)) * bin,
    half = rpm / 120;
  let part = 0, all = 0; p.forEach((v, k) => { all += v; if (Math.abs(k - at) < 3) part += v; });
  const off = Math.abs(hz / half - Math.round(hz / half)) * half;
  return part / all > 0.2 && off > Math.max(0.7, hz * 0.02) ? { hz, share: part / all } : null;
}

/** Takes a steady tone out of a loop. What is taken fits into the loop a whole number of times, so the join stays as it was */
export function without(x, sr, hz, wide = 0.45) {
  const n = x.length, out = Float32Array.from(x);
  for (let m = Math.ceil((hz - wide) * n / sr); m <= (hz + wide) * n / sr; m++) {
    const c = Math.cos((TAU * m) / n), s = Math.sin((TAU * m) / n); let re = 1, im = 0, a = 0, b = 0;
    for (let k = 0; k < n; k++) { a += x[k] * re; b += x[k] * im; const t = re * c - im * s; im = re * s + im * c; re = t; }
    re = 1; im = 0; a *= 2 / n; b *= 2 / n;
    for (let k = 0; k < n; k++) { out[k] -= a * re + b * im; const t = re * c - im * s; im = re * s + im * c; re = t; }
  }
  return out;
}

/**
 * A loop that clicks where it goes round, joined anew: up to a quarter of a second shorter, so that what comes before its end is as like its
 * beginning as it can be, and the two are faded into each other over 40 ms. -> its channels
 */
export function rejoin(channels, sr) {
  const [x] = channels, n = x.length, w = Math.round(0.04 * sr), most = Math.round(0.25 * sr); let best = -2, m = n - w;
  let own = 0; for (let k = 0; k < w; k += 2) own += x[k] * x[k];
  for (let at = n - w; at >= n - w - most && at > n / 2; at--) {
    let both = 0, there = 0; for (let k = 0; k < w; k += 2) { both += x[k] * x[at + k]; there += x[at + k] * x[at + k]; }
    const like = both / Math.sqrt(own * there + 1e-12); if (like > best + 1e-4) { best = like; m = at; }
  }
  return channels.map((c) => {
    const out = c.slice(0, m); for (let k = 0; k < w; k++) { const u = k / w; out[k] = c[k] * u + c[m + k] * (1 - u); } return out;
  });
}

/**
 * Everything about one recording. says gets a line for every rule it breaks.
 * -> { above, rpm, tone, look, broken: why it is worse than no recording at all, if it is }
 */
export function check({ sr, bits, channels }, line, entry, says) {
  const x = channels[0], n = x.length, seconds = n / sr, top = peak(channels);
  if (!(top > 0.001)) return { broken: 'is silent' };
  const p = average(x, 8192), say = (bad, text) => { if (bad) says.push(text); };
  // from 28 kHz on: what a converter lets through just over 24 kHz is not detail
  const above = sr > 48000 ? share(p, sr, 28000, sr / 2) : -99;
  say(bits !== 24, `has ${bits} bit instead of 24`);
  say(![48000, 96000].includes(sr), `is recorded at ${sr} Hz: converted for the game, 48000 or 96000 were ordered`);
  say(sr > 48000 && above <= -55, `is at ${sr / 1000} kHz with nothing above 24 kHz: only converted up`);
  say(line.fine && share(p, sr, 15000, sr / 2) < -38,
    `has next to nothing above 15 kHz (${share(p, sr, 15000, sr / 2).toFixed(0)} dB): dull in slow motion`);
  say(line.stereo && channels.length < 2, 'should be stereo');
  say(line.stereo && channels.length > 1 && channels[1].every((v, k) => Math.abs(v - x[k]) < 1e-4),
    'is stereo with the same on both sides');
  say(seconds < line.least * 0.85 || seconds > line.most * 1.25,
    `lasts ${seconds.toFixed(2)} s, ordered are ${line.least} to ${line.most}`);
  const dc = x.reduce((a, v) => a + v, 0) / n; say(Math.abs(dc) > 0.002, `stands ${dc.toFixed(4)} beside the middle`);
  let flat = 0;
  for (const c of channels) for (let k = 1; k < n; k++) if (Math.abs(c[k]) >= top * 0.9995 && Math.abs(c[k - 1]) >= top * 0.9995) flat++;
  say(flat > 6, `is cut flat at its peak (${flat} samples): limited too hard`);
  const low = share(p, sr, 0, 100);
  say(!line.bass && low > -14,
    `has ${Math.round(100 * 10 ** (low / 10))} % of its energy under 100 Hz, where only weight and big engines belong`);
  if (/^[abc]-/.test(line.folder) && !line.bass) {
    const high = share(p, sr, 250, sr / 2); say(high < -7, `loses ${(-high).toFixed(0)} dB on a laptop, which has nothing under 250 Hz`);
  }
  const words = { strength: entry.strength, size: entry.size, speed: entry.speed };
  for (const [k, v] of Object.entries(words))
    if (v && !line.is.includes(v) && !line.name.includes(v) && !line.words.flat().includes(v))
      say(true, `is called ${line.is || 'nothing special'} in its name and ${k} "${v}" in the list`);
  const facts = { above, look: look(x, sr) };
  if (line.loop) loopRules(x, sr, line, entry, say, facts, seconds, channels); else onceRules(x, sr, line, say, top);
  return facts;
}

function onceRules(x, sr, line, say, top) {
  const reach = (d) => x.findIndex((v) => Math.abs(v) > top * 10 ** (-d / 20)) / sr * 1000;
  say(Math.abs(decibels(top) + 3) > 0.7, `peaks at ${decibels(top).toFixed(1)} dB instead of -3`);
  say(/^a-|^c-/.test(line.folder) && reach(30) > 2, `begins ${reach(30).toFixed(1)} ms after the start of the file`);
  say(HIT.test(line.name) && reach(12) > 1.5, `takes ${reach(12).toFixed(1)} ms to come up: not a crack`);
  const end = decibels(rms(x, x.length - Math.round(0.02 * sr))) - decibels(top);
  say(end > -50, `is cut off while it still sounds (${end.toFixed(0)} dB under its peak)`);
}

// 10 ms of silence at a time: a hole that comes round again and again is worse than a computed machine -> [where it begins, how long], s
function hole(channels, sr) {
  const step = Math.round(0.01 * sr), n = Math.floor(channels[0].length / step),
    level = Array.from({ length: n }, (_, k) => Math.max(...channels.map((x) => rms(x, k * step, (k + 1) * step)))),
    low = [...level].sort((a, b) => a - b)[n >> 1] * 0.01;
  let best = [0, 0], from = 0;
  for (let k = 0; k <= n; k++) { if (k < n && level[k] < low) continue; if (k - from > best[1]) best = [from, k - from]; from = k + 1; }
  return best[1] >= 2 ? best.map((v) => v * 0.01) : null;
}

function loopRules(x, sr, line, entry, say, facts, seconds, channels) {
  const stop = (bad, text) => { if (bad) facts.broken ??= text; }, gap = hole(channels, sr);
  stop(gap, gap && `has a hole of ${Math.round(gap[1] * 1000)} ms at ${gap[0].toFixed(2)} s, every time it goes round`);
  const n = x.length, lufs = loudness(channels, sr, seconds), wide = Math.round(0.06 * sr), y = (k) => x[k >= n ? k - n : k];
  say(Math.abs(lufs + 20) > 1.2, `has ${lufs.toFixed(1)} LUFS instead of -20`);
  // the join, beside eighty other places of the same loop: a jump, a step in loudness, another colour
  const at = (c) => {
    const a = new Float32Array(wide), b = new Float32Array(wide);
    for (let k = 0; k < wide; k++) { a[k] = y(c - wide + k); b[k] = y(c + k); }
    const A = spectrum(a, 0, 1024), B = spectrum(b, 0, 1024);
    let far = 0; for (let k = 4; k < 260; k++) far += Math.abs(Math.log((A[k] + 1e-7) / (B[k] + 1e-7)));
    return [Math.abs(y(c) - 2 * y(c - 1) + y(c - 2)), Math.abs(decibels(rms(a)) - decibels(rms(b))), far];
  };
  const join = at(n), others = Array.from({ length: 80 }, (_, k) => at(Math.round(((k + 0.5) / 80) * (n - 2 * wide)) + wide)),
    worse = join.map((v, k) => others.filter((o) => o[k] < v).length / 80), most = (k) => Math.max(...others.map((o) => o[k]));
  stop(worse[0] === 1 && join[0] > 2.5 * most(0), 'clicks where it goes round');
  const jump = worse[1] === 1 && join[1] > most(1) + 0.7, says = `steps by ${join[1].toFixed(1)} dB where it goes round`;
  stop(jump && join[1] > 3, says); say(jump, says);
  say(worse[2] === 1 && join[2] > most(2) * 1.25, 'changes its colour where it goes round');
  const step = Math.round(0.1 * sr),
    level = Array.from({ length: Math.floor(n / step) }, (_, k) => decibels(rms(x, k * step, (k + 1) * step)));
  const spread = Math.max(...level) - Math.min(...level);
  say(spread > 4.5 && !line.stereo, `swells by ${spread.toFixed(1)} dB: not steady`);
  // one event that stands out will be heard coming round again
  const band = new Filter(sr, 3700, 0.6), env = []; let e = 0;
  for (let k = 0; k < n; k++) { e += Math.abs(band.band(x[k])); if (k % 480 === 479) { env.push(e); e = 0; } }
  const mean = env.reduce((a, v) => a + v, 0) / env.length, sigma = Math.sqrt(env.reduce((a, v) => a + (v - mean) ** 2, 0) / env.length),
    top = env.reduce((a, v, k) => (v > env[a] ? k : a), 0);
  say((env[top] - mean) / sigma > 6.5,
    `has one event that stands out, at ${(top / (sr / 480)).toFixed(1)} s: it will be heard coming round`);
  if (!entry.rpm) {
    stop(/^(rotor_(bar|disc|drum|shell)|motor_(brush|gear)|flywheel|engine)/.test(line.name) && line.is !== 'hurt',
      'has no rpm in the list, so nobody can bend it to a speed'); return;
  }
  const rpm = TURNS.test(line.name) ? turns(x, sr, entry.rpm) : null;
  if (rpm && Math.abs(rpm / entry.rpm - 1) > 0.02) {
    say(true, `turns at about ${Math.round(rpm / 10) * 10} a minute by its notes, the list says ${entry.rpm}: the game goes by its notes`);
    facts.rpm = Math.round(rpm);
  }
  // its strongest single note: the page takes it back when it has been there for long
  const p = slowly(x), bin = sr / 65536;
  let best = 0;
  for (let k = Math.round(150 / bin); k < 6000 / bin; k++) if (p[k] > (p[best] || 0)) best = k;
  if (best && stands(p, bin, best * bin, 30) > 14) facts.tone = best * bin;
}

// what tells two performances apart: which notes stand out (24 to the octave, from 400 Hz) and how it dies away
function look(x, sr) {
  const n = 8192, p = spectrum(x, 0, n), notes = Array.from({ length: 128 }, (_, j) => {
    const f = 400 * 2 ** (j / 24), a = Math.floor((f * n) / sr), b = Math.max(a + 1, Math.ceil((f * 2 ** (1 / 24) * n) / sr));
    let v = 1e-9;
    for (let k = a; k < b; k++) v = Math.max(v, p[k] ?? 0);
    return Math.log(v);
  });
  const flat =
    notes.map((v, j) => { let s = 0,
      c = 0; for (let k = Math.max(0, j - 8); k <= Math.min(127, j + 8); k++) { s += notes[k]; c++; } return v - s / c; });
  return flat.map((v) => Math.round(v * 100) / 100);
}

function alike(a, b) {                                           // -> [how alike, by how many 24ths of an octave shifted]
  let best = [0, 0];
  for (let s = -14; s <= 14; s++) {
    let ab = 0, aa = 0, bb = 0;
    for (let j = Math.max(0, -s); j < Math.min(128, 128 - s); j++) { ab += a[j] * b[j + s]; aa += a[j] ** 2; bb += b[j + s] ** 2; }
    const r = ab / Math.sqrt(aa * bb + 1e-9); if (r > best[0]) best = [r, s];
  }
  return best;
}

/** What only shows when several are put beside each other -> lines */
export function compare(files) {
  const out = [], groups = Map.groupBy(files, (m) => m.line);
  for (const [line, list] of groups) {
    const name = line.replace('|', ' ').trim(); if (list.length < 2) continue;
    const loud = list.map((m) => m.page.lufs), wide = Math.max(...loud) - Math.min(...loud);
    if (wide > 4) out.push(`${name}: the variations differ by ${wide.toFixed(1)} dB in loudness (evened out in the game)`);
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const [r, s] = alike(list[a].look, list[b].look);
      if (r > 0.93)
        out.push(`${list[a].file} and ${list[b].file} are ${s ? `the same sound, ${Math.abs(s / 2).toFixed(1)} semitones apart` : 'the same sound twice'}`);
    }
  }
  // the same machine at several speeds
  for (const [name, list] of Map.groupBy(files.filter((m) => m.page.loop && m.page.rpm),
    (m) => `${m.page.name}${/load/.test(m.page.is) ? ' load' : ''}`)) {
    const order = ['idle', 'low', 'mid', 'high', 'full'],
      row = list.map((m) => [order.indexOf(m.page.is?.split(' ')[0]), m]).filter(([k]) => k >= 0).sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < row.length; k++) {
      const [a, b] = [row[k - 1][1].page, row[k][1].page];
      if (b.rpm <= a.rpm) out.push(`${name}: ${b.is} turns no faster than ${a.is}`);
      else if (b.rpm / a.rpm > 2.2)
        out.push(`${name}: from ${a.is} to ${b.is} is ${(b.rpm / a.rpm).toFixed(1)} times the speed: too far to bend without hearing it`);
    }
  }
  return out;
}
