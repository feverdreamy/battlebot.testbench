// Recorded sounds. What has been recorded is used, what has not stays computed: file by file, layer by layer. Nothing waits for a file.
//
//   tools/sounds.mjs   makes public/sounds out of the recordings: Opus files, and sounds.json that says what each is
//   Files              the page's side: loads what is wanted, plays the loops, hands everything else to the threads that work sounds out
//   Shelf              what one thread has of them, and which one comes next: never the same variation twice running
//   recorded()         one-off sounds: which file stands for which name of shots.js
//   layered()          blows: crack, ring, weight, bite, floor, debris, each from a file or computed, never both
//   steady.js          loops: which one is heard at which speed, and what the computed machine still does
import { Take, clamp, gain } from './dsp.js';
import { loudness, peak } from './measure.js';
import { blowLoud, hardness, stuffOf, wreckLoud } from './matter.js';
import { Beside, MACHINES, engineLike, engineName, engineOf } from './steady.js';

export { MACHINES };

const key = (name, is) => (is ? `${name} ${is}` : name);
const HEAVY = 150;                                               // kg: from here on it is one of the big ones

export class Shelf {
  constructor() { this.rows = new Map(); this.last = new Map(); }

  /** one: a line of sounds.json with its `channels` */
  put(one) {
    const k = key(one.name, one.is), row = (this.rows.get(k) ?? []).filter((o) => o.file !== one.file);
    this.rows.set(k, [...row, one]);
  }

  /** Everything goes but these files */
  keep(files) {
    for (const [k, row] of this.rows) {
      const left = row.filter((o) => files.has(o.file)); if (left.length) this.rows.set(k, left); else this.rows.delete(k);
    }
  }

  has(name, is = '') { return this.rows.has(key(name, is)); }

  /**
   * seldom: while there is only one variation, every other time none: twenty little knocks in a row would be heard as twenty copies.
   * Neither of the last two comes again: a blow is worked out ahead and may be taken back, then the one before it and the one after it follow each other
   */
  pick(name, is = '', r = Math.random, seldom = false) {
    const k = key(name, is), row = this.rows.get(k); if (!row) return null;
    const was = this.last.get(k) ?? [], not = was.slice(0, row.length > 2 ? 2 : 1);
    if (seldom && row.length === 1 && was[0] === row[0].file) { this.last.delete(k); return null; }
    const free = row.length > 1 ? row.filter((o) => !not.includes(o.file)) : row, one = free[Math.floor(r() * free.length)];
    this.last.set(k, [one.file, was[0]]);
    return one;
  }
}

// --- one-off sounds ----------------------------------------------------------------------------------------------------------------------

const TAPS = 14, FINE = 256;                                     // the curve that reads between two samples: zeros on each side, steps
const SINC = Float32Array.from({ length: TAPS * FINE + 2 }, (_, k) => {
  const x = k / FINE; return x >= TAPS ? 0 : (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * Math.cos((Math.PI * x) / (2 * TAPS)) ** 2;
});

/** Samples read at another speed, from `first` on. step: samples of x for one of the result. What would lie too high for it is left out */
export function bend(x, step, most = Infinity, first = 0) {
  const n = Math.min(Math.floor((x.length - 1 - first) / step) + 1, most), out = new Float32Array(Math.max(0, n)),
    narrow = Math.min(1, 0.96 / step),
    wide = TAPS / narrow;
  if (step === 1) return x.slice(first, first + out.length);
  for (let k = 0; k < n; k++) {
    const at = first + k * step, from = Math.max(0, Math.ceil(at - wide)), to = Math.min(x.length - 1, Math.floor(at + wide)); let sum = 0;
    for (let j = from; j <= to; j++) {
      const u = Math.abs(j - at) * narrow * FINE, i = u | 0; sum += x[j] * (SINC[i] + (SINC[i + 1] - SINC[i]) * (u - i));
    }
    out[k] = sum * narrow;
  }
  return out;
}

// What lies between two samples of a take made for slow motion, half way, from 12 of them on each side
const BETWEEN = Float32Array.from({ length: 12 }, (_, k) => {
  const x = k + 0.5; return (Math.sin(Math.PI * x) / (Math.PI * x)) * Math.cos((Math.PI * x) / 24) ** 2;
});

/**
 * Twice as many samples. The browser draws a straight line from one sample to the next: slowed down four times, everything in a blow would
 * have a twin above 12 kHz, nearly as loud as itself. With the samples twice as close the twins are too high to be heard. What was recorded
 * for slow motion is played as it is and needs none of this
 */
export function smooth(made) {
  if (!made || made.still) return made;
  made.channels = made.channels.map((x) => {
    const out = new Float32Array(2 * x.length);
    for (let k = 0; k < x.length; k++) {
      let sum = 0; for (let j = 0; j < 12; j++) sum += BETWEEN[j] * ((x[k - j] ?? 0) + (x[k + 1 + j] ?? 0));
      out[2 * k] = x[k]; out[2 * k + 1] = sum;
    }
    return out;
  });
  made.sr *= 2;
  return made;
}

// a recording as it is needed on a take of `sr`, a little faster or slower. They are kept as 16 bit, `unit` is what one step of those means
function ready(one, sr, speed = 1, channel = 0) {
  const x = bend(one.channels[channel] ?? one.channels[0], ((one.rate ?? 48000) * speed) / sr); if (!one.unit) return x;
  const out = x instanceof Float32Array ? x : Float32Array.from(x); for (let k = 0; k < out.length; k++) out[k] *= one.unit;
  return out;
}

/** For a recipe of its own that wants a recording as one of its layers: x at `at` seconds, `db` against the others, whatever it came out as */
export function layer(t, x, at = 0, db = 0) { const loud = loudness([x], t.sr); if (loud > -90) t.add(x, at, gain(db - loud)); return t; }
/** The same with a recording -> whether there is one. top: Hz above which little of it is left */
export function mixed(t, shelf, name, is = '', { at = 0, db = 0, speed = 1, top = 0 } = {}) {
  const one = shelf?.pick(name, is, t.r); if (!one) return false;
  const x = ready(one, t.sr, speed); if (top) { const k = 1 - Math.exp((-2 * Math.PI * top) / t.sr); let a = 0, b = 0; for (let n = 0; n < x.length; n++) { a += (x[n] - a) * k; b += (a - b) * k; x[n] = b; } }
  layer(t, x, at, db); return true;
}

const savage = (o) => strengthOf(o.energy ?? 120, o.whole ?? 13) === 'savage';
const RUNS_DOWN = 9200;                                           // rpm: how fast it turns at the beginning of the two recordings
const heavy = (o) => (o.mass ?? 0) > 0.6 || (o.size ?? 0) > 0.16;
const thing = (o) =>
  (o.of === 'screws' ? 'screws' : /plastic|clear|rubber/.test(stuffOf(o.material ?? 'steel', 'steel')) ? 'plastic'
    : heavy(o) ? 'metal heavy' : 'metal small');

// name in shots.js -> [file, kind, { speed, many (one after the other), every (s), long: takes as long as the movement on screen }]
const size = (kg) => kg > HEAVY ? 'big' : 'small';
function limb(o) {
  const whole = o.whole ?? 13, k = hardness(o.energy, whole), weight = size(whole);
  return [o.limb, o.limb === 'mech_block' ? weight : weight + ' ' + strengthOf(o.energy, whole),
    { louder: whole > HEAVY ? wreckLoud(k) : blowLoud(k, whole) }];
}

const ONCE = {
  foot: (o) => ['mech_step', size(o.mass) + (o.v > (o.mass > HEAVY ? 1.4 : 0.8) ? ' hard' : ' light'), { louder: o.mass > HEAVY ? 3 : -1 }],
  stop: (o) => ['mech_stop', size(o.whole ?? 12.5 * o.mass)],
  topple: (o) => ['mech_fall', size(o.mass)],
  headset: (o) => ['vr_headset', o.how ?? 'down'],
  controllers: () => ['vr_controllers'],
  jolt: (o) => ['vr_controllers', '', { speed: 1.25, louder: Math.min(3, (o.dv ?? 1) - 2) }],
  buckle: () => ['cab_belt'], lever: () => ['cab_lever'], shaken: () => ['cab_hit'],
  clap: (o) => ['hands_clap', '', { many: o.claps ?? 5, every: 0.21 }],
  gasp: () => ['crowd_hush', '', { louder: 9 }],
  // the fight. A blow made for slow motion takes the place of the whole blow there, at the speed it was made in
  hit: (o) => o.limb ? limb(o) : (o.slow <= 0.5 && savage(o) ? ['replay_hit', '', { still: true, louder: blowLoud(hardness(o.energy, o.whole ?? 13), o.whole ?? 13) }] : null),
  crash: (o) => o.limb ? limb(o) : (o.slow <= 0.5 && savage(o) ? ['big_replay_hit', '', { still: true, louder: wreckLoud(hardness(o.energy, o.whole ?? 1800)) }] : null),
  snap: (o) => [o.weld ? 'weld_crack' : 'bolt_shear', '', { speed: (o.mm ?? 6) > 10 ? 0.8 : 1 }], gears: () => ['gearbox_strip'],
  whip: (o) => (o.chain && (o.whole ?? 0) > HEAVY ? ['chain_heavy', 'whip'] : [o.chain ? 'chain_break' : 'belt_snap']), zap: (o) => [o.big ? 'short_big' : 'short_small'],
  vent: (o) => [o.fire ? 'battery_jet' : 'battery_vent'], gas: (o) => ['flipper_fire', o.strong ? 'strong' : 'small'],
  servo_move: () => ['servo'], scrape: (o) => (o.skid ? ['skid'] : null), groan: () => ['metal_bend'], horn: () => ['start_go'],
    hornEnd: () => ['end_horn'],
  beat: (o) => [o.light ? 'start_light' : 'count_beat'],
  drop: (o) => (o.torn ? ['part_off'] : null),
  screws: (o) => (o.torn ? ['debris_screws'] : (o.many ?? 6) > 3 && o.tray !== 'steel' ? ['put_down', 'screws'] : null),
  rotor_rundown: (o) => ['rotor_rundown', '', { speed: clamp((o.rpm ?? RUNS_DOWN) / RUNS_DOWN, 0.6, 1.3) }],
  clamp_close: (o) => ['clamp_close', '', { speed: (o.whole ?? 0) > HEAVY ? 0.75 : 1 }],
  dent: (o) => ['dent', '', { speed: clamp(1.15 - 0.5 * (o.size ?? 0.2), 0.8, 1.1) }],
  crumple: (o) => ((o.whole ?? 0) > HEAVY ? ['big_crumple'] : ['dent']), glass: () => ['big_glass'], hose: () => ['hose_burst'],
  chain: (o) => ((o.link ?? 0.05) > 0.03 ? ['chain_heavy', 'drag'] : null), walls: () => ['walls_drop', '', { long: true }],
  grip: () => ['giant_hand', 'close'],
  engine_v8: (o) => ['engine_v8', o.is, { speed: o.speed }], engine_diesel: (o) => ['engine_diesel', o.is, { speed: o.speed }], engine_small: (o) => ['engine_small', o.is, { speed: o.speed }], engine_dies: (o) => ['engine_dies', '', { speed: o.speed }],
  ram_move: (o) => ['ram_move', '', { speed: o.speed }], squeal: (o) => ['jam', '', { speed: (o.whole ?? 0) > HEAVY ? 0.6 : 1 }],
  // hands at work
  driver: (o) => [o.clicks === 0 ? 'screwdriver' : 'power_driver', '', { long: true }], hexkey: () => ['hexkey', '', { long: true }],
  ratchet: () => ['ratchet', '', { long: true }], solder: () => ['solder', '', { long: true }],
    press: () => ['press_fit', '', { long: true }],
  hammer: (o) => (o.kind === 'soft' ? null : ['hammer_tap', '', { many: o.blows, every: 0.52 }]),
  file: (o) => ['file', '', { many: o.strokes, every: 0.55 }], saw: (o) => ['hacksaw', '', { many: o.strokes, every: 0.6 }],
  sand: (o) => ['sandpaper', '', { many: o.strokes, every: 0.45 }], lift: (o) => ['pick_up', thing(o)], put: (o) => ['put_down', thing(o)],
  drawer: () => ['drawer'], crate: () => ['crate'], rattle: () => ['spray_can', 'shake', { long: true }], snip: () => ['wire_cut'],
  strip: () => ['wire_strip'], crimp: () => ['crimp'], plug: () => ['plug_in'], ziptie: () => ['ziptie'],
  spray: () => ['spray_can', 'spray', { long: true }],
};
export const STANDS = Object.keys(ONCE);
/** Which recording a one-off sound uses -> { name, is }, or null. For whoever wants to have it loaded in time */
export function fileOf(name, o = {}) {
  const [file, is = ''] = (ONCE[name] ? ONCE[name](o) : ONLY[name] ? [name, o.is] : null) ?? []; return file ? { name: file, is } : null;
}

/** The big wrecks take long to put together. They have a thread of their own, and only that one has their recordings (wreck: by their name) */
export const wreck = (file) => /^(big_|walls_|beam_snap|mech_fall|cab_hit)/.test(file ?? '');
/** Small ones that the big recipes use as well: both threads have them */
export const both = (file) => /^(foot_steel|metal_bend|mech_step|mech_punch|mech_block|mech_stop)$/.test(file ?? '');
export const slowly = (name, o = {}) => (/^(foot|stop|topple|shaken|gate|forming)$/.test(name) ? /^(shaken|gate|forming)$/.test(name) || (o.mass ?? 0) > (name === 'stop' ? 40 : HEAVY) : /^(hit|crash)$/.test(name) ? (o.whole ?? 0) > HEAVY || name === 'crash' : wreck(fileOf(name, o)?.name));

// what nobody can work out: heard once there is a recording of it, and until then not at all
const only = (group, db, more = {}) => ({ group, reach: 4.5, flat: group !== 'fight' || undefined, db, usual: 1, ...more });
export const ONLY = {
  mech_rise: only('fight', -26), mech_strain: only('fight', -32),
  cab_climb: only('work', -30, { reach: 4 }), cab_hatch: only('work', -25, { reach: 4 }),
  crowd_clap: only('crowd', -37, { flat: true }),
  repair_pry: only('work', -29), repair_unbolt: only('work', -29), repair_seat: only('work', -27),
  knockout: only('fight', -16, { flat: true }), power_dies: only('fight', -22), motor_burnout: only('fight', -20),
  tank_burst: only('fight', -12), metal_tear: only('fight', -20), poly_crack: only('fight', -20), carbon_break: only('fight', -20),
  dent: only('fight', -22), clamp_close: only('fight', -23), latch: only('fight', -27), hammer_swing: only('fight', -27),
  servo_move: only('fight', -31), foot_steel: only('fight', -30), tyre_squeal: only('fight', -31), flipper_reset: only('fight', -29),
  rotor_rundown: only('fight', -27), debris_shards: only('fight', -28),
  arena_door: only('fight', -24, { flat: true }), arena_lock: only('fight', -25, { flat: true }),
  // the big ones
  engine_v8: only('fight', -24, { reach: 8 }), engine_diesel: only('fight', -24, { reach: 8 }),
  engine_small: only('fight', -26, { reach: 8 }), engine_dies: only('fight', -20, { reach: 8 }),
  ram_move: only('fight', -27, { reach: 8 }), beam_snap: only('fight', -14, { reach: 8 }), big_tear: only('fight', -17, { reach: 8 }),
  fuel_fire: only('fight', -16, { reach: 8 }), giant_hand: only('work', -24, { reach: 8, flat: undefined }),
  crowd_cheer: only('crowd', -36), crowd_ooh: only('crowd', -38), crowd_groan: only('crowd', -38),
  // the menus: what the pointer only brushes is hardly there, what wants to be noticed stands ten decibels over it
  ...Object.fromEntries(Object.entries({ touch: -43, press: -37, back: -39, open: -37, close: -38, draw: -37, done: -34, refused: -35, arrives: -34, time: -33 })
    .map(([k, loud]) => [`ui_${k}`, only('room', loud)])),
};

/**
 * A one-off sound from a recording -> a Take, or null when there is none for it. name: of shots.js, or of a recording (then `is` says which
 * kind). shot: its recipe, if it has one
 */
export function recorded(name, o, sr, r, shelf, shot) {
  const [file, is = '', how = {}] = (ONCE[name] ? ONCE[name](o) : [name, o.is]) ?? []; if (!file || !shelf.has(file, is)) return null;
  const one = shelf.pick(file, is, r), long = one.samples / (one.rate ?? 48000);
  // a movement on screen that takes much longer or shorter: only arithmetic can follow it without changing its pitch
  if (how.long) { const want = (o.seconds ?? (shot?.usual ?? long) / (o.speed ?? 1)) / long; if (want < 0.72 || want > 1.4) return null; }
  if (how.still) sr = 48000;
  const many = Math.max(1, Math.round(how.many ?? 1)), gap = o.seconds && many > 1 ? o.seconds / many : (how.every ?? 0) / (o.speed ?? 1),
    t = new Take(sr, long * 1.1 + gap * (many - 1), r), wide = one.channels.length > 1;
  if (wide) t.right = new Float32Array(t.out.length);
  t.still = how.still; t.louder = how.louder ?? 0;
  for (let k = 0; k < many; k++) {
    const now = k ? shelf.pick(file, is, r) : one, speed = (how.speed ?? 1) * r.vary(1, wide ? 0.01 : 0.035);
    t.add(ready(now, sr, speed), k * gap * r.vary(1, 0.06), k ? r.between(0.75, 1) : 1);
    if (wide) { const x = ready(now, sr, speed, 1); for (let i = 0; i < x.length && i < t.right.length; i++) t.right[i] += x[i]; }
  }
  return t;
}

// --- blows -------------------------------------------------------------------------------------------------------------------------------

/** 'light' under 30 J, 'hard' to 500, 'savage' above, for 13 kg. What weighs more needs more. A blow near the line may go either way */
export function strengthOf(energy, whole, r = () => 0.5) {
  const e = ((energy * 13) / whole) * (0.85 + 0.3 * r()); if (whole > HEAVY) return e > 150 ? 'savage' : e > 12 ? 'hard' : 'light';
  return e > 500 ? 'savage' : e > 30 ? 'hard' : 'light';
}

const KIN = { hard: 'steel', spring: 'steel', iron: 'steel', brass: 'steel', copper: 'steel', clear: 'plastic', board: 'carbon' };
const METAL = /^(steel|aluminium|titanium)$/,
  kin = (material) => { const of = stuffOf(material ?? 'steel', 'steel'); return KIN[of] ?? of; };

/**
 * Which recording carries which layer of a blow -> [{ layer, one: a recording or null, db: against the crack, at: seconds, speed }].
 * For what falls down afterwards db is its loudest instant against the blow as a whole, see layered().
 * One layer has one job: a bite brings its own crack, a fall on the floor and a wall bring theirs
 */
export function plan(o, r, shelf) {
  const whole = o.whole ?? 13, big = whole > HEAVY, s = strengthOf(o.energy ?? 120, whole, r), of = kin(o.material),
    tool = o.by && o.by !== 'floor' ? kin(o.by) : null;
  const large = (o.size ?? 0.2 * (whole / 13) ** 0.33) > 0.16 ? 'large' : 'small', falls = o.how === 'floor' || o.how === 'wall', out = [];
  const lay = (layer, name, is, db, at = 0, speed = 1, vary = 0.05) => {
    out.push({ layer, one: name ? shelf.pick(name, is, r, s === 'light') : null, db: db + r.between(-1.5, 1.5), at, speed: r.vary(speed, vary) });
  };
  if (big) {
    // until a fall, or a blow that is not a wreck yet, is on record, its floor and its crack are all thud: folding metal gives them an edge
    const own = falls ? (o.how === 'wall' ? ['big_wall'] : ['big_land']) : ['big_crack', s], dull = !shelf.has(...own);
    if (falls) lay('floor', ...own, '', 0); else lay('crack', s === 'light' ? null : 'big_crack', s, s === 'savage' ? 2 : 0);
    if (s !== 'light') { lay('weight', 'big_weight', '', dull && falls ? -4 : 0, 0.001, 1, 0.08); lay('ring', 'big_ring', '', -7, 0.004); }
    if (dull && falls && s !== 'light') lay('crumple', 'big_crumple', '', 0, 0.002, 1.1, 0.07);
    else if (dull && s === 'hard') lay(o.how === 'ram' ? 'crumple' : 'tear', null, '', -2);
    if (s === 'savage' && !falls) lay('crumple', 'big_crumple', '', -1 + 3 * ((o.sheet ?? 0.6) - 0.6), 0.004, 1, 0.07);
    if ((o.glass ?? 0) > 0.3) lay('glass', 'big_glass', '', -5, 0.08);
    if (s === 'savage') lay('debris', 'big_debris', '', -9, r.between(0.3, 0.55));
    return out;
  }
  // a tooth that takes a chip out of metal. Nothing is torn that way out of rubber or plastic: there it is a crack
  const bites = /^bite/.test(o.touch ?? '') && s !== 'light' && METAL.test(of) && METAL.test(tool ?? ''),
    rings = METAL.test(of) ? of : METAL.test(tool ?? '') ? tool : null;
  const hitsFloor = falls && s !== 'light' ? (o.how === 'wall' ? ['wall', s] : ['land', s === 'savage' ? 'high' : 'low']) : null;
  if (bites) lay('bite', 'bite', s, 0);
  else if (o.how === 'ram' || (o.touch === 'slam' && s !== 'light')) lay('crack', 'clash', '', 0);
  else if (!hitsFloor || !shelf.has(...hitsFloor) || s === 'savage')
    lay('crack', `crack_${of}`, s, hitsFloor && shelf.has(...hitsFloor) ? -4 : 0);
  if (rings && (s !== 'light' || of === rings))
    lay('ring', `ring_${rings}`, large, (s === 'savage' ? -4 : -5) - 10 * (o.short ?? 0), r.between(0.0005, 0.002), 1, 0.06);
  if (s !== 'light') lay('weight', 'weight_small', '', (s === 'savage' ? -1 : -5) - 12 * (o.short ?? 0), 0.0005, 1, 0.08);
  if (falls) lay('floor', hitsFloor?.[0], hitsFloor?.[1], hitsFloor && shelf.has(...hitsFloor) ? 0 : -4);
  if (s === 'savage' && !bites && tool) lay('tear', null, '', -7);
  if (s === 'savage' && !(o.short > 0.2)) {
    lay('debris', /plastic|carbon|rubber/.test(of) && r() < 0.7 ? 'debris_shards' : 'debris_screws', '', -13, r.between(0.14, 0.3), 1,
      0.08);
    if (r() < 0.35) lay('debris', r() < 0.5 ? 'debris_plate' : 'debris_chunk', '', -13, r.between(0.3, 0.6), 1, 0.08);
  }
  return out;
}

const LONG = { crack: 1.6, tear: 0.6, debris: 2.4, glass: 1.2, ring: 1.8 };                // seconds a computed layer may take
const INSTANT = 0.03;                                            // seconds

// The moment of the blow is the loudest there is. What folds, rings and rolls on after it stands 5 dB lower, or the blow has no beginning
function lean(x, sr) {
  const rest = gain(-5), step = Math.exp(-1 / (0.07 * sr)); let more = 1 - rest;
  for (let k = Math.round(0.03 * sr); k < x.length; k++) { x[k] *= rest + more; more *= step; }
}

/**
 * Puts a blow together. rest: how the arithmetic makes a layer that has no recording, { crack: (take) => …, … }.
 * -> Take, or null when nothing of it is recorded: then the blow is computed as one piece
 */
export function layered(o, sr, r, shelf, rest) {
  if (!shelf.rows.size) return null;
  const list = plan(o, r, shelf); if (!list.some((l) => l.one)) return null;
  const slow = o.slow ?? 1, parts = [], after = [];
  for (const { layer, one, db, at, speed } of list) {
    // slow motion would push the weight under what anybody can hear: it goes only part of the way
    const fast = speed * (layer === 'weight' && slow < 0.8 ? slow ** -0.55 : 1); let x, loud;
    if (one) { x = ready(one, sr, fast); loud = one.lufs; } else {
      // a computed crack rings by itself, unless a recording does it. Then its ring is not needed either
      const rings = list.some((l) => l.layer === 'ring' && l.one), cracks = list.some((l) => l.layer === 'crack' && !l.one);
      if (!rest[layer] || (layer === 'ring' && cracks)) continue;
      const own = new Take(sr, LONG[layer] ?? 1.3, r); rest[layer](own, { ring: !rings }); x = own.out; loud = loudness([x], sr);
    }
    if (loud < -90) continue;
    if (layer === 'debris') { after.push([x, at, db]); continue; }
    if (layer !== 'glass') lean(x, sr);
    parts.push([x, at, gain(db - loud)]);
  }
  const t = new Take(sr, Math.max(...[...parts, ...after].map(([x, at]) => at + x.length / sr)) + 0.01, r);
  for (const part of parts) t.add(...part);
  // One screw is a very short, sharp sound: measured like a blow it would come out as loud as the blow. So its loudest instant is held
  // against the blow as a whole, at the speed they will be heard at
  if (after.length) {
    const blow = loudness([t.out], sr * slow);
    for (const [x, at, db] of after) t.add(x, at, gain(blow + db - loudness([x], sr * slow, INSTANT)));
  }
  return t;
}

// --- the page's side ---------------------------------------------------------------------------------------------------------------------

/**
 * At how many samples a second a recording is kept. hold: the tool has found nothing above that. What goes round for a whole fight is kept as four bytes a
 * sample, and up to 15 kHz, the crowd far behind it up to 8: a motor has nothing over that which anybody hears beside a fight, and more than a third of the room is saved
 */
export const heldAt = (one) => Math.min(one.hold ?? 48000, !one.loop || one.rate > 48000 ? 48000 : /^crowd_/.test(one.name) ? 16000 : 30000);
/** Bytes it takes in memory */
export const takes = (one) => Math.round((one.samples * heldAt(one)) / 48000) * (one.wide ? 2 : 1) * (one.loop ? 4 : 2);

// other names for what stands under two names in the list
const ALIAS = { 'fire small': ['fire_small', ''], 'fire big': ['fire_big', ''] };
const loaded = (o) => /load/.test(o.is ?? '');

/**
 * Which lines of the list somebody means. wish: a name, or { name, is, many, from, top }:
 *   is          only this kind
 *   many        so many variations of each kind. turn: which ones. If it is not said, another choice each time the page is opened
 *   from, top   of what turns: the speeds that are needed between these two, and the next one on either side
 */
export function meant(index, wish, usual = 0) {
  const { name, is, many = Infinity, from = 0, top = Infinity, turn = usual } = typeof wish === 'string' ? { name: wish } : wish;
  const all = index.filter((o) => o.name === name && (is === undefined || (o.is ?? '') === is)), out = [];
  for (const kind of new Set(all.map((o) => (o.rpm ? `turns ${loaded(o)}` : o.is ?? '')))) {
    const row = all.filter((o) => (o.rpm ? `turns ${loaded(o)}` : o.is ?? '') === kind);
    if (!kind.startsWith('turns')) { out.push(...row.filter((_, k) => (k + turn) % row.length < many)); continue; }
    row.sort((a, b) => a.rpm - b.rpm);
    const low = Math.max(0, row.findLastIndex((o) => o.rpm <= from)), high = row.findIndex((o) => o.rpm >= top);
    out.push(...row.slice(low, high < 0 ? row.length : high + 1));
  }
  return out;
}

export class Files {
  /** makers: takes the one-off sounds, see makers.js. base: where the sounds lie */
  constructor(makers, { base = '/sounds/' } = {}) {
    Object.assign(this, { makers, base, loops: new Map(), have: new Map(), wanted: new Map(), coming: new Map(), off: false, turn: Math.floor(Math.random() * 60) });
    makers.lost = () => this.again();
  }

  /** The list, asked for once. Without one everything stays computed; one that cannot be read is asked for again the next time */
  open() {
    this.index ??= fetch(`${this.base}sounds.json`).then((a) => (a.ok ? a.json() : [])).then((list) => {
      if (!Array.isArray(list)) throw new Error('is no list'); return list.filter((o) => o?.file && o.name && o.samples > 0);
    }).catch((error) => { this.index = null; console.warn('sound: sounds.json', error?.message); return []; });
    return this.index;
  }

  /** Whether there is any recording of that name, loaded or not */
  async knows(name) { return !this.off && (await this.open()).some((o) => o.name === name); }

  loop(name, is = '') {
    const [n, i] = ALIAS[key(name, is)] ?? [name, is]; return this.loops.get(n)?.find((o) => (o.is ?? '') === i) ?? null;
  }
  all(name) { return this.loops.get(name) ?? []; }
  /** Which kinds of a name are there: ['good', 'huge'], [''] for one without kinds, [] for none */
  kinds(name) { return [...new Set([...this.have.values()].filter((o) => o.name === name && (o.here || o.buffer)).map((o) => o.is ?? ''))]; }
  /** Bytes the recordings take in memory at this moment */
  size() { let all = 0; for (const o of this.have.values()) all += o.takes ?? 0; return all; }

  /**
   * who ('fight', 'shop', …) wants these from now on, instead of what it wanted before: names, or see meant(). What nobody wants any more is
   * given back. Loads four at a time, in the order they are named. -> how many there are, once all of them are there, also those that
   * somebody else has asked for a moment before
   */
  async want(who, names) {
    if (this.off) return 0;
    this.wanted.set(who, [...names]);
    const index = await this.open(), keep = new Map();
    for (const list of this.wanted.values()) for (const wish of list) for (const o of meant(index, wish, this.turn)) keep.set(o.file, o);
    for (const [file, one] of this.have) if (!keep.has(file)) { this.have.delete(file); if (one.loop) this.shelve(one.name); }
    const left = [...keep.keys()].sort().join();
    if (left !== this.left) { this.left = left; this.makers.keep(new Set(keep.keys())); }
    const todo = [...keep.values()].filter((o) => !this.have.has(o.file));
    for (const o of todo) { let done; const there = new Promise((go) => { done = go; }); this.have.set(o.file, o); this.coming.set(o.file, { there, done }); }
    const own = names.flatMap((wish) => meant(index, wish, this.turn)).map((o) => this.coming.get(o.file)?.there);
    await Promise.all([0, 1, 2, 3].map(async () => {
      for (let o = todo.shift(); o; o = todo.shift()) {
        const one = this.coming.get(o.file);
        // or nobody wants it any more
        if (this.have.has(o.file)) try { await this.load(o); } catch (error) { this.have.delete(o.file); console.warn('sound:', o.file, error?.message); }
        one?.done(); if (this.coming.get(o.file) === one) this.coming.delete(o.file);
      }
    }));
    await Promise.all(own);
    return keep.size;
  }

  async load(one) {
    const answer = await fetch(this.base + one.file); if (!answer.ok) throw new Error(`could not be read (${answer.status})`);
    const hold = heldAt(one), part = hold / 48000, wide = one.wide ? 2 : 1, roll = Math.round((one.loop ?? 0) * part),
      samples = Math.round(one.samples * part), whole = samples + 2 * roll, rate = Math.round((one.rate ?? 48000) * part);
    const heard = await new OfflineAudioContext(wide, 1, hold).decodeAudioData(await answer.arrayBuffer());
    if (!this.have.has(one.file)) return;
    if (heard.length < whole - 480) throw new Error(`is cut off: ${heard.length} samples of ${whole}`);
    const early = Math.max(0, heard.length - whole);             // a browser that leaves the encoder's run-up in
    const cut = (c) => heard.getChannelData(c).slice(early + roll, early + roll + samples), channels = Array.from({ length: wide }, (_, c) => cut(c));
    if (!roll) {
      // 16 bit are enough for what is over after a moment, and take half the room
      const unit = Math.max(1e-6, peak(channels)) / 32767, small = channels.map((x) => Int16Array.from(x, (v) => Math.round(v / unit)));
      this.makers.put({ ...one, rate, samples, unit, channels: small });
      this.have.set(one.file, { ...one, here: true, takes: samples * wide * 2 }); return;
    }
    // the end of a loop goes over into what came before its beginning: the join is then a place like any other
    const buffer = new AudioBuffer({ length: samples, numberOfChannels: wide, sampleRate: rate }), fade = Math.round(rate / 50);
    channels.forEach((x, c) => {
      const all = heard.getChannelData(c);
      for (let k = 0; k < fade; k++) {
        const u = (k + 1) / fade, i = samples - fade + k; x[i] += (all[early + roll - fade + k] - x[i]) * u;
      }
      buffer.copyToChannel(x, c);
    });
    this.have.set(one.file, { ...one, buffer, takes: samples * wide * 4 }); this.shelve(one.name);
  }

  shelve(name) {
    this.loops.set(name, [...this.have.values()].filter((o) => o.name === name && o.buffer).sort((a, b) => (a.rpm ?? 0) - (b.rpm ?? 0)));
  }

  /** Everything once more: the threads were lost */
  again() {
    for (const [file, one] of this.have) if (!one.loop) this.have.delete(file);
    this.left = null; for (const [who, names] of this.wanted) this.want(who, names);
  }

  /** Nothing is loaded from now on, and nothing kept */
  close() { this.off = true; this.wanted.clear(); this.have.clear(); this.loops.clear(); for (const { done } of this.coming.values()) done(); this.coming.clear(); }

  /** The recorded part of a machine next to what computes it, or only the latter */
  beside(at, loop, made, run) { return this.off || !MACHINES[loop.name] ? made : new Beside(this, at, loop, made, run); }

  /** Who has to be named -> { short, long: [lines] } or null */
  credits() { return fetch(`${this.base}credits.json`).then((a) => (a.ok ? a.json() : null), () => null); }
}

// What hands do in a room, and its air. The machines in it ask for their own recordings when loop() is called, see desk.js
const HANDS = 'screwdriver hexkey ratchet power_driver hacksaw file sandpaper hammer_tap solder wire_cut wire_strip crimp ziptie plug_in '
  + 'hands_clap spray_can pick_up put_down drawer crate press_fit';
export const PLACES = {
  hall: `${HANDS} room_workshop`.split(' '), store: `${HANDS} room_store`.split(' '), yard: 'hands_clap giant_hand chain_heavy walls_drop room_yard'.split(' '),
  box: [], menus: 'ui_touch ui_press ui_back ui_open ui_close ui_draw ui_done ui_refused ui_arrives ui_time'.split(' '),
};

/**
 * What two machines can need at any moment of a fight -> what want() takes. models: from the head of the tape. rotors: their kinds
 * ('bar', 'disc', …), or { kind, top: rpm, motor: rpm of what drives it }. wheels: rpm of the fastest gearmotor.
 * What is only needed now and then, and what is long, comes when the tape says so: see soon()
 */
export function needs(models, rotors = [], wheels = Infinity) {
  const list = new Map(), add = (text, more = {}) => text.split(' ').forEach((name) => list.set(name + (more.is ?? ''), { name, ...more })),
    items = models.flatMap((m) => m.items ?? []), words = items.map((i) => `${i.kind} ${i.name} ${i.look}`).join(' ').toLowerCase(),
    of = new Set(items.filter((i) => (i.mass ?? 0) > 0.05).map((i) => kin(i.look))), any = (re) => re.test(words);
  const kinds = rotors.map((r) => (typeof r === 'string' ? { kind: r } : r)), most = (f) => Math.max(0, ...kinds.map((r) => f(r) ?? Infinity));
  add('start_light start_go end_horn count_beat knockout crowd_wait crowd_tense crowd_ooh crowd_groan bolt_shear short_small');
  add('crowd_cheer', { is: 'good' });
  // what watch.js hears of every arm that is driven, and nothing on the tape announces: a swing, the motor in it, a jaw that closes. And legs
  const arms = models.flatMap((m) => (m.drives ?? []).filter((d) => m.links?.some((l) => l.id === d.to && /hinge|slide/.test(l.type)))), big = Math.max(0, ...models.map((m) => m.mass ?? 0)) > HEAVY;
  for (const is of new Set(models.filter((m) => m.mech).map((m) => size(m.mass)))) {
    add('mech_fall mech_rise mech_strain', { is, many: 1 });
    add('mech_block mech_stop', { is, many: 2 });
    for (const force of ['light', 'hard', 'savage']) add(force === 'savage' ? 'mech_punch' : 'mech_punch mech_step', { is: is + ' ' + force, many: 3 });
    for (const speed of ['slow', 'fast']) for (const load of ['free', 'load']) add('mech_joint', { is: [is, speed, load].join(' ') });
    if (is === 'small') add('vr_headset vr_controllers');
  }
  if (models.some((m) => m.cab)) add('cab_climb cab_hatch cab_room cab_lever cab_belt cab_hit', { many: 2 });
  if (arms.length && big) { add('ram_move'); add('mech_stop', { is: 'big', many: 2 }); }
  if (arms.some((d) => !/ram|cylinder|valve|spring/.test(d.type)) && !big) add('hammer_swing servo clamp_close metal_bend');
  if (models.some((m) => m.pins?.length) && !big) add('foot_steel');
  if (models.some((m) => m.mech)) { add('foot_steel weight_small'); if (big) add('big_land big_weight big_ring big_crumple'); else add('land', { is: 'high' }); }
  if (big) {
    add('big_crack big_weight big_ring big_crumple big_land big_wall');
    if (kinds.length) add('flywheel', { top: most((r) => r.top) });
    if (any(/hydraulic|pump/)) add('hydraulic_pump relief_valve ram_move');
    if (any(/track/)) add('tracks'); else if (any(/tyre|wheel|tractor/)) add('big_tyres');
    // of an engine the speeds between its idle and its most, counted by its beat: see engineLike(). One that nobody has recorded only starts and stops from a recording
    const engines = items.filter((i) => /engine/i.test(`${i.kind} ${i.name}`)).map(engineOf);
    for (const e of engines) { const name = engineName(e), x = engineLike(e); if (x) add(name, { from: e.idle * x, top: e.most * x }); else for (const is of ['start', 'stop']) add(name, { is }); }
    if (engines.length) add('engine_dies');
    return inOrder(list);
  }
  add('weight_small bite skid land clash tyres_steel scrape_floor crack_steel ring_steel');
  // walls are long, and three of each are enough. The same for a tyre that slips
  add('wall tyre_squeal', { many: 3 });
  for (const m of of) { if (/steel|alumin|titan|plastic|carbon|rubber/.test(m)) add(`crack_${m}`); if (METAL.test(m) && m !== 'steel') add(`ring_${m}`, { many: 2 }); }
  // a motor is computed below a quarter of its top speed: there it is hardly heard
  if (any(/gear ?motor|gearbox/)) { add('motor_geared', { from: wheels / 4 || 0, top: wheels }); add('motor_stall', { many: 1 }); }
  if (kinds.length) { const top = most((r) => r.motor); add('motor_brushless', { from: top < Infinity ? top / 4 : 0, top }); }
  for (const r of kinds) add(`rotor_${r.kind}`, { top: Math.max(...kinds.filter((x) => x.kind === r.kind).map((x) => x.top ?? Infinity)) });
  if (!kinds.length) add('rotor_disc', { is: 'mid' });
  if (any(/\bram\b|valve|co2|gas/)) add('flipper_fire flipper_reset');
  return inOrder(list);
}

// They come four at a time. On a slow computer that takes a while, and what is heard first has to be there first: the start and whatever turns,
// then the beginning of a blow, then its body, and the people last
const FIRST = [/^start|^rotor|^flywheel|^engine/, /^motor|^crack|^bite|^weight|^big_(crack|weight)/, /^ring|^land|^wall|^clash|^skid|^big_|^flipper|^hammer|^servo/];
const rank = ({ name }) => { const k = FIRST.findIndex((r) => r.test(name)); return k < 0 ? FIRST.length : k; };
const inOrder = (list) => [...list.values()].sort((a, b) => rank(a) - rank(b));

/** What one blow can need beyond that: what falls down afterwards, and the ones that were recorded for slow motion. Long, so only just in time */
export function soon({ whole = 13, energy = 0, material, slow = 1, glass = 0 }) {
  if (strengthOf(energy, whole, () => 1) !== 'savage') return []; const of = kin(material);
  if (whole > HEAVY) return [...(slow <= 0.5 ? ['big_replay_hit'] : []), 'big_debris', ...(glass > 0.3 ? ['big_glass'] : [])];
  return [...(slow <= 0.5 ? ['replay_hit'] : []), { name: 'debris_screws', many: 3 }, { name: 'debris_plate', many: 2 }, { name: 'debris_chunk', many: 2 },
    ...(/plastic|carbon|rubber/.test(of) ? [{ name: 'debris_shards', many: 3 }] : [])];
}
