// Every sound that is made once and is over, by name, and the one function that makes them. Works in a worker, in the page and in Node.
//
//   db      loudness of an ordinary one, LUFS over 0.2 s, heard from `reach` metres away
// usual seconds it takes in life · urgent: somebody waits for it (blows) · slow: takes a while to work out, so it gets a worker of its own
import { Take, clamp, dice, gain, tidy } from './dsp.js';
import { ONLY, recorded } from './files.js';
import { loudness, peak } from './measure.js';
import { RUNS, machine } from './runs.js';
import { HANDS } from './shots/hands.js';
import { SHOP } from './shots/shop.js';
import { CREW } from './shots/crew.js';
import { FIGHT } from './shots/fight.js';
import { YARD } from './shots/yard.js';
import { MECH } from './shots/mech.js';
import { EVENING } from './shots/evening.js';

const group = (list, name, reach) => Object.fromEntries(Object.entries(list).map(([key, shot]) => [key, { group: name, reach, ...shot }]));

export const SHOTS = {
  ...group(HANDS, 'work', 2), ...group(SHOP, 'work', 2.5), ...group(CREW, 'work', 2), ...group(FIGHT, 'fight', 4.5),
    ...group(YARD, 'work', 8), ...group(MECH, 'fight', 4.5), ...group(EVENING, 'fight', 4.5),
};
SHOTS.voice.group = 'voices';
Object.assign(SHOTS.walls, { group: 'room', flat: true });                                    // it is everywhere already
for (const name of ['horn', 'hornEnd', 'beat']) SHOTS[name].flat = true;
SHOTS.crash.reach = 8;

const CEILING = 0.95;

/**
 * Makes one. name of a shot, or of a machine for a short piece of its work; told: what is known about it (see README); shelf: the recordings
 * that are there, see files.js.
 * -> { sr, channels: [Float32Array] or two of them, db, loud: how loud it is 60 times a second, 0..1, still: slow motion is in it already },
 *    or null when only a recording could do it and there is none
 */
export function make(name, told = {}, rate = 48000, seed, shelf = null) {
  const r = dice(seed), shot = SHOTS[name] ?? ONLY[name] ?? worked(name),
    take = (shelf && recorded(name, told, rate, r, shelf, SHOTS[name])) ?? shot.make?.(told, rate, r, shelf);
  if (!take) return null;
  const sr = take.sr ?? rate, channels = take.right ? [take.out, take.right] : [take.out];
  const long = quietAfter(channels, sr), out = channels.map((x) => tidy(x.length > long ? x.slice(0, long) : x, sr));
  const db = shot.db + (take.louder ?? 0) + (told.louder ?? 0), g = gain(db - loudness(out, sr)), top = peak(out) * g;
  // the sharp tip of a blow is pressed a little rather than the whole blow made softer
  if (top > CEILING) for (const x of out) for (let k = 0; k < x.length; k++) x[k] = press(x[k] * g);
  else for (const x of out) for (let k = 0; k < x.length; k++) x[k] *= g;
  return { sr, channels: out, db, loud: outline(out[0], sr), still: take.still };
}

const press = (x) => { const a = Math.abs(x); return a < 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); };

// a machine at work for a few seconds
function worked(name) {
  const run = RUNS[name]; if (!run) throw new Error(`No sound called ${name}.`);
  return { db: run.db, make(o, sr, r) {
    const seconds = clamp(o.seconds ?? (name === 'engine' ? 7 : 3), 0.3, 60), t = new Take(sr, seconds + 3, r),
      fixed = Object.fromEntries(Object.entries(o).filter(([k]) => !['seconds', 'louder'].includes(k)));
    return t.machine(machine(name, sr, r, fixed),
      (s) => ({ ...(s < seconds ? run.work(s / seconds, seconds) : { on: 0 }), ...fixed, ...(s >= seconds ? { on: 0 } : {}) }));
  } };
}

// where nothing is left to hear
function quietAfter(channels, sr) {
  const limit = peak(channels) * 0.0006; let last = 0;
  for (const x of channels) for (let k = x.length - 1; k > last; k--) if (Math.abs(x[k]) > limit) { last = k; break; }
  return Math.min(channels[0].length, last + Math.round(0.02 * sr));
}

// for whoever wants to move a mouth or light a wall with it
function outline(x, sr) {
  const step = Math.round(sr / 60), out = new Float32Array(Math.ceil(x.length / step)); let top = 1e-6;
  for (let k = 0; k < x.length; k++) {
    const i = (k / step) | 0; out[i] = Math.max(out[i], Math.abs(x[k])); if (out[i] > top) top = out[i];
  }
  return out.map((v) => Math.sqrt(v / top));
}
