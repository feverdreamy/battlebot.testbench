// One-off sounds of hands at work. Every recipe gets what is known about the moment and returns a take:
// material, size (m), mass (kg) of the piece · on: what it lies on · force 0..1 · speed: 1 as in life, 3 three times as quick. Quicker
// means
//   fewer and closer strokes, never higher ones · seconds, when the movement on screen has a length of its own
import { Take, clamp, ease } from '../dsp.js';
import { STUFF, bodyOf, massOf, struck, stuffOf, thud, touch } from '../matter.js';
import { machine } from '../runs.js';

/** How long it takes: what was asked for, or what it takes in life, made quicker by `speed` */
export const lasts = (o, usual) => clamp(o.seconds ?? usual / (o.speed ?? 1), 0.05, 40);
/** How many: fewer when it has to go quickly */
export const fewer = (n, o) => Math.max(1, Math.round(n / Math.max(1, o.speed ?? 1) ** 0.55));

/** One thing set down on another: it lands on an edge, rocks and comes to rest, each contact closer to the last */
export function land(t, at, { body, on = 'wood', force = 0.4, mass = massOf(body), held = 'rests', g = 1, contacts = 3 }) {
  const { r, sr } = t, v = 0.12 + 1.1 * force,
    soft = on === 'rubber' || on === 'card' ? 0.004 : on === 'wood' ? 0.0011 : on === 'crate' ? 0.0016 : 0;
  const blow = Math.max(soft, touch({ mass: clamp(mass, 0.004, 40), radius: 0.006, v, a: body.of, b: stuffOf(on, 'steel') }));
  let when = at, loud = g, gap = r.between(0.035, 0.075) * clamp((mass / 0.5) ** 0.12, 0.6, 1.8);
  for (let k = 0; k < contacts; k++) {
    t.add(struck(sr, r, body, { held, blow, count: 26, seconds: 1.4, click: 0.3 }), when, loud * 0.62);
    thud(t, when, on, Math.max(0.0012, blow * 2), loud * clamp((mass / 0.9) ** 0.3, 0.12, 1.5));
    when += gap; gap *= r.between(0.45, 0.72); loud *= r.between(0.3, 0.55);
  }
  return when;
}

/** Many small things moving against each other: screws in a drawer, parts in a crate. shape(u): how lively over its length */
export function jumble(t, at, seconds, { many = 14, of = 'steel', size = 0.02, g = 0.3, shape = (u) => 1 - u, held = 'hand' }) {
  const { r, sr } = t;
  const kinds =
    Array.from({ length: 4 },
      () => bodyOf({ material: of, size: size * r.between(0.6, 1.9), shape: r.pick(['bar', 'bar', 'disc', 'plate']) }));
  for (let k = 0; k < many; k++) {
    const u = r(), e = shape(u);
    if (r() < e)
      t.add(struck(sr, r, r.pick(kinds), { held, blow: r.between(0.00005, 0.0002), count: 8, seconds: 0.25, click: 0.15 }),
        at + u * seconds, g * e * r.between(0.15, 1) ** 1.5);
  }
}

/** A row of clicks: ratchets, chucks, a clutch. when: list of moments */
export function clicks(t, when, { f = 2800, g = 0.4, last = 0.006, low = 700, lowGain = 0.4 }) {
  const { r } = t, notes = [1, 1.62, 2.44].map((k) => f * r.vary(k, 0.06));
  for (const at of when) {
    const a = g * r.between(0.6, 1);
    notes.forEach((n, k) => t.ring(at, r.vary(n, 0.02), a / (1 + k * 0.5), last * r.vary(1, 0.3)));
    t.ring(at, r.vary(low, 0.05), a * lowGain, last * 2.2);
    t.puff({ at, seconds: 0.0025, f: f * 1.6, q: 0.6, gain: a * 0.5, attack: 0.0002 });
  }
}

const metal = (o) => stuffOf(o.material ?? 'steel', 'steel');

export const HANDS = {
  /**
   * A screw or bolt driven home: the bit finds the head, the motor runs it in, and the clutch lets go a few times. size: mm of the thread
   */
  driver: { db: -26, usual: 1.15, make(o, sr, r) {
    const long = lasts(o, 1.15), mm = clamp(o.mm ?? 5, 2, 16), turns = o.clicks ?? fewer(6, o), slip = Math.min(long * 0.3, turns / 24),
      run = long - slip - 0.07, t = new Take(sr, long + 0.12, r), rpm = r.vary(1500, 0.1) * (5 / mm) ** 0.3, force = o.force ?? 0.6;
    clicks(t, [0.004, 0.022 + r() * 0.02], { f: 3900, g: 0.12, last: 0.004 });
    t.machine(machine('driving', sr, r, { rpm, material: metal(o), whine: 0.9 }),
      (s) =>
        ({ on: s < run + slip ? 1 : 0, touch: 0.15 + (0.5 + 0.4 * force) * ease((s / run) * 1.25 - 0.2),
          slip: s > run && s < run + slip ? 0.7 + 0.3 * force : 0, rpm: rpm * (s < 0.12 ? 0.6 : 1) }),
      { at: 0.045, gain: 9 });
    if (o.on) thud(t, 0.05 + run, o.on, 0.002, 0.07);
    return t;
  } },

  /** An Allen key: it drops into the socket, swings, creaks when the screw comes tight */
  hexkey: { db: -36, usual: 1.6, make(o, sr, r) {
    const long = lasts(o, 1.6), n = o.turns ?? fewer(4, o), step = long / n, t = new Take(sr, long + 0.1, r), tight = o.force ?? 0.5;
    for (let k = 0; k < n; k++) {
      const at = k * step;
      clicks(t, [at + 0.01, at + 0.01 + r.between(0.012, 0.03)], { f: r.between(4200, 5600), g: 0.35, last: 0.012, low: 1500 });
      const bite = tight * ((k + 1) / n) ** 2;
      if (bite > 0.12) creak(t, at + step * 0.45, Math.min(0.3, step * 0.4), { f: 1350, g: bite * 0.7, rate: 55 });
      t.puff({ at: at + 0.05, seconds: step * 0.6, f: 2400, q: 0.8, gain: 0.02, attack: 0.05 });
    }
    return t;
  } },

  /** A ratchet spanner: click click click going back, quiet and heavy going round, a creak when the nut comes tight */
  ratchet: { db: -30, usual: 1.8, make(o, sr, r) {
    const long = lasts(o, 1.8), n = o.turns ?? fewer(4, o), step = long / n, t = new Take(sr, long + 0.1, r), tight = o.force ?? 0.6,
      teeth = o.teeth ?? 9, handle = struckBar(sr, r, 'steel', 0.2, 0.014, 'hand');
    for (let k = 0; k < n; k++) {
      const at = k * step, back = Math.min(0.34, step * 0.55), c = Math.max(3, Math.round(teeth * clamp(back / 0.26, 0.4, 1.2)));
      clicks(t, Array.from({ length: c }, (_, j) => at + back * (0.5 - 0.5 * Math.cos((Math.PI * (j + 0.5 + r() * 0.2)) / c))),
        { f: 2650, g: 0.42, last: 0.007, low: 860 });
      t.add(handle, at + back + 0.02, 0.10);
      const bite = tight * ((k + 1) / n) ** 2;
      if (bite > 0.1) creak(t, at + back + step * 0.2, Math.min(0.35, step * 0.35), { f: 720, g: bite * 0.55, rate: 42 });
    }
    return t;
  } },

  /** One blow of a hammer, or several. on: 'anvil', 'vise', 'bench', 'wood', 'steel'. kind 'steel'|'soft' (a dead-blow mallet) */
  hammer: { db: -19, usual: 0.5, make(o, sr, r) {
    const n = o.blows ?? 1, gap = lasts({ ...o, seconds: o.seconds && n > 1 ? o.seconds / n : null }, 0.52), force = o.force ?? 0.7,
      of = metal(o), body = bodyOf({ material: of, size: o.size ?? 0.16, mass: o.mass, shape: o.shape ?? 'plate' }),
      soft = o.kind === 'soft';
    const on = o.on ?? 'vise', held = on === 'vise' ? 32 : on === 'anvil' ? 20 : 16, t = new Take(sr, gap * (n - 1) + 1.5, r),
      mass = soft ? 0.7 : 0.5, v = 1.2 + 4 * force;
    const blow = soft ? 0.0016 : touch({ mass, radius: 0.02, v, a: of, b: 'steel' }) * STUFF[of].soft;
    for (let k = 0; k < n; k++) {
      const at = 0.002 + k * gap * r.vary(1, k ? 0.05 : 0), g = r.between(0.8, 1),
        under = on === 'vise' ? 'steel' : on === 'bench' ? 'wood' : on;
      t.add(struck(sr, r, body, { held, blow, count: 40, seconds: 1.3, click: soft ? 0.15 : 0.5, sing: on === 'anvil' ? 1.6 : 1 }), at, g);
      if (!soft) t.add(struckBar(sr, r, 'hard', 0.085, 0.028, 'hand', blow), at, 0.16 * g);
      if (on === 'anvil')
        for (const [f, last, a] of [[1840, 0.5, 0.24], [2960, 0.7, 0.2], [4610, 0.5, 0.12]]) t.ring(at, r.vary(f, 0.01), a * g, last);
      thud(t, at, under, 0.0016, 0.4 * g * (0.5 + 0.5 * force)); t.ring(at, r.vary(410, 0.05), 0.1 * g, 0.03);
    }
    return t;
  } },

  /** One stroke of a file, a saw, sandpaper or a cloth. seconds: of the stroke; strokes: more of them */
  file: { db: -31, usual: 0.55, make: (o, sr, r) => stroke(o, sr, r, 'file', 0.55, 0.62) },
  saw: { db: -30, usual: 0.6, make: (o, sr, r) => stroke(o, sr, r, 'hacksaw', 0.6, 0.85) },
  sand: { db: -36, usual: 0.45, make: (o, sr, r) => stroke(o, sr, r, 'sand', 0.45, 0.7) },
  cloth: { db: -42, usual: 0.6, make: (o, sr, r) => stroke(o, sr, r, 'cloth', 0.6, 0.55) },

  /** A part taken off the bench or a peg: a short slide, and it rings a little until the hand has it */
  lift: { db: -40, usual: 0.25, make(o, sr, r) {
    const body = bodyOf({ material: o.material, size: o.size ?? 0.09, mass: o.mass, shape: o.shape ?? 'plate' }), t = new Take(sr, 0.45, r);
    t.puff({ at: 0, seconds: 0.11, f: 1100 + 1500 * STUFF[body.of].hue, q: 0.8, gain: 0.13, attack: 0.03, rough: 0.7 });
    t.add(struck(sr, r, body, { held: 'hand', blow: 0.0006, count: 18, seconds: 0.3, click: 0.2 }), r.between(0.05, 0.09), 0.35);
    if (r() < 0.6) t.add(struck(sr, r, body, { held: 'hand', blow: 0.0004, count: 12, seconds: 0.2 }), r.between(0.0, 0.03), 0.18);
    return t;
  } },

  /** A part put down. on 'wood'|'steel'|'concrete'|'crate'|'rubber' */
  put: { db: -30, usual: 0.3, make(o, sr, r) {
    const body = bodyOf({ material: o.material, size: o.size ?? 0.09, mass: o.mass, shape: o.shape ?? 'plate' }), force = o.force ?? 0.4,
      t = new Take(sr, 1.2, r), on = o.on ?? 'wood';
    land(t, 0.002, { body, on, force, mass: o.mass ?? massOf(body), contacts: STUFF[body.of].hue < 0.4 ? 2 : force > 0.6 ? 4 : 3 });
    return level(t, (force - 0.4) * 12 + 3.2 * Math.log2(clamp((o.mass ?? massOf(body)) / 0.5, 0.05, 16)) * 0.6);
  } },

  /** Something dropped by mistake: it bounces and rolls out */
  drop: { db: -27, usual: 0.8, make(o, sr, r) {
    const body = bodyOf({ material: o.material, size: o.size ?? 0.05, mass: o.mass, shape: o.shape ?? 'bar' }), t = new Take(sr, 2, r),
      hue = STUFF[body.of].hue;
    let at = 0.002, hop = 0.3 * (0.4 + 0.6 * hue), g = 1;
    while (g > 0.03) {
      land(t, at, { body, on: o.on ?? 'concrete', force: 0.8 * g, g, contacts: 1, held: 14 }); at += hop; hop *= 0.56; g *= 0.52;
    }
    return t;
  } },

  /** A handful of screws into a tray, or one */
  screws: { db: -32, usual: 0.4, make(o, sr, r) {
    const n = o.many ?? 8, t = new Take(sr, 1.4, r), tin = bodyOf({ material: o.tray ?? 'steel', size: 0.13, shape: 'panel' });
    for (let k = 0; k < n; k++) {
      let at = 0.004 + r() ** 0.7 * 0.24 * Math.min(1, n / 6), hop = r.between(0.05, 0.12), g = r.between(0.4, 1);
      const screw = bodyOf({ material: 'steel', size: r.between(0.012, 0.03), shape: 'bar' });
      while (g > 0.07) {
        t.add(struck(sr, r, screw, { held: 'free', blow: 0.00006, count: 8, seconds: 0.12 }), at, g * 0.5);
        t.add(struck(sr, r, tin, { held: 40, blow: 0.00012, count: 16, seconds: 0.2 }), at, g * 0.4);
        at += hop;
        hop *= 0.55;
        g *= 0.45;
      }
    }
    return t;
  } },

  /** Tape measure. out: true pulls it, false lets it run back into its case */
  tape: { db: -33, usual: 0.8, make(o, sr, r) {
    const out = o.out !== false, long = lasts(o, out ? 0.9 : 0.55), t = new Take(sr, long + 0.3, r);
    const blade = [410, 980, 1740, 2900, 4600].map((f) => [r.vary(f, 0.08), 0.02]);
    let at = 0.02;
    const v = (u) => (out ? 0.5 + 0.5 * Math.sin(Math.PI * u) : 0.35 + 1.3 * u * u);
    if (out) clicks(t, [0.003], { f: 3000, g: 0.4, last: 0.01, low: 900 });
    while (at < long) {
      const u = at / long, s = v(u);
      for (const [f, last] of blade) if (r() < 0.6) t.ring(at, r.vary(f, 0.03), 0.12 * s * r(), last);
      at += r.vary(1 / (70 + 95 * s), 0.4);
    }
    t.puff({ at: 0.015, seconds: long, f: out ? 2500 : 2200, to: out ? 2600 : 4400, q: 0.7, attack: 0.05, hold: long * 0.8, gain: 0.26,
      rough: 0.4, shape: (_, u) => v(u) });
    if (!out) {
      t.add(struck(sr, r, bodyOf({ material: 'plastic', size: 0.07 }), { held: 'hand', blow: 0.0006 }), long, 0.9);
      clicks(t, [long + 0.002, long + 0.026], { f: 2300, g: 0.7, last: 0.018, low: 620 });
    }
    return t;
  } },

  /** A drawer on ball bearings with things in it. open: true or false; load 0..1: how much there is to rattle; of: what */
  drawer: { db: -30, usual: 0.6, make(o, sr, r) {
    const open = o.open !== false, long = lasts(o, open ? 0.6 : 0.5), load = o.load ?? 0.6, t = new Take(sr, long + 0.7, r),
      front = bodyOf({ material: 'steel', size: 0.42, shape: 'panel' });
    const speed = (u) => Math.sin(Math.PI * clamp(u) ** (open ? 0.8 : 1.25));
    t.puff({ at: 0, seconds: long, kind: 'low', f: 520, q: 0.8, attack: 0.04, hold: long * 0.9, gain: 0.5, rough: 0.5,
      shape: (_, u) => speed(u) });
    t.puff({ at: 0, seconds: long, f: 3100, q: 1.2, attack: 0.04, hold: long * 0.9, gain: 0.09, rough: 0.8, shape: (_, u) => speed(u) });
    if (open) clicks(t, [0.004], { f: 1500, g: 0.4, last: 0.014, low: 420 });
    jumble(t, 0.02, long, { many: 26 * load, of: o.of ?? 'steel', g: 0.2, shape: (u) => 0.3 + 0.7 * Math.abs(u - 0.4) });
    const end = long, hard = open ? 0.55 : 1;
    t.add(struck(sr, r, front, { held: 44, blow: 0.0014, count: 30, seconds: 0.4 }), end, 0.7 * hard);
    thud(t, end, 'steel', 0.003, 0.9 * hard);
    jumble(t, end, 0.22, { many: 24 * load, of: o.of ?? 'steel', g: 0.42 * hard });
    if (!open) clicks(t, [end + 0.03], { f: 1700, g: 0.2, last: 0.012, low: 500 });
    return t;
  } },

  /** A crate of parts set down. mass (kg), of: what is in it, on */
  crate: { db: -26, usual: 0.5, make(o, sr, r) {
    const mass = o.mass ?? 8, t = new Take(sr, 1.3, r), on = o.on ?? 'wood', box = bodyOf({ material: 'plastic', size: 0.42 }),
      of = o.of ?? o.material ?? 'steel', edge = r.between(0.05, 0.09);
    for (const [at, g] of [[0.002, 0.7], [edge, 1], [edge * 1.5, 0.3]]) {
      t.add(struck(sr, r, box, { held: 60, blow: 0.002, count: 20, seconds: 0.2 }), at, 0.4 * g);
      thud(t, at, on, 0.004, g * clamp((mass / 8) ** 0.3, 0.5, 1.6));
      thud(t, at, 'crate', 0.0025, 0.7 * g);
    }
    jumble(t, 0.004, 0.36, { many: clamp(16 + mass * 4, 16, 70), of, size: 0.04, g: 0.6, shape: (u) => (1 - u) ** 1.6 });
    return level(t, 4 * Math.log10(mass / 8));
  } },
  /** The same crate picked up: the handle, and everything in it moving over */
  heave: { db: -34, usual: 0.5, make(o, sr, r) {
    const t = new Take(sr, 0.9, r), of = o.of ?? o.material ?? 'steel';
    t.add(struck(sr, r, bodyOf({ material: 'plastic', size: 0.12 }), { held: 'hand', blow: 0.002 }), 0.004, 0.4);
    t.puff({ at: 0.03, seconds: 0.25, f: 700, q: 0.7, gain: 0.2, attack: 0.05, rough: 0.6 });
    jumble(t, 0.05, 0.42, { many: 40, of, size: 0.04, g: 0.5, shape: (u) => Math.sin(Math.PI * u) }); return t;
  } },

  /** Solder: the iron touches, flux boils, a wipe on the brass wool now and then */
  solder: { db: -37, usual: 1.4, make(o, sr, r) {
    const long = lasts(o, 1.4), t = new Take(sr, long + 0.5, r); clicks(t, [0.004], { f: 5200, g: 0.05, last: 0.005, low: 1900 });
    t.machine(machine('sizzle', sr, r, { wet: 1 }), (s) => ({ on: s < long - 0.1 ? 1 : 0, wet: 1 }), { at: 0.02, gain: 24.0 });
    if (o.wipe)
      for (let k = 0; k < 3; k++)
        t.puff({ at: long + 0.05 + k * 0.1, seconds: 0.09, f: 5200, q: 0.7, gain: 0.05, attack: 0.02, rough: 0.8 });
    return t;
  } },

  /** The steel pea in a spray can. shakes: how many */
  rattle: { db: -30, usual: 1.2, make(o, sr, r) {
    const long = lasts(o, 1.2), t = new Take(sr, long + 0.15, r), pace = 5.6,
      can = [2150, 3280, 4720, 6900, 8800].map((f) => r.vary(f, 0.05));
    for (let at = 0.01, side = 0; at < long; side ^= 1) {        // the pea flies from end to end, and rattles where it lands
      let hop = r.between(0.012, 0.022), g = r.between(0.6, 1) * (side ? 1 : 0.75), a = at;
      while (g > 0.08) {
        can.forEach((f, k) =>
          t.ring(a, f * (side ? 1 : 1.07) * r.vary(1, 0.012), (g * r.between(0.3, 1)) / (1 + 0.35 * k), 0.022 * r.vary(1, 0.3)));
        t.ring(a, r.vary(690, 0.05), g * 0.35, 0.012);
        a += hop;
        hop *= 0.62;
        g *= 0.46;
      }
      at += (0.5 / pace) * r.vary(1, 0.16);
    }
    return t;
  } },

  /** A mouthful of something hot, and then the cup */
  sip: { db: -41, usual: 0.7, make(o, sr, r) {
    const long = lasts(o, 0.55), t = new Take(sr, long + 0.55, r);
    t.puff({ at: 0, seconds: long, f: 1500, to: 2900, q: 2.2, attack: long * 0.35, hold: long * 0.3, gain: 0.8, rough: 0.55 });
    t.puff({ at: 0, seconds: long, f: 700, to: 1000, q: 3, attack: long * 0.4, hold: long * 0.25, gain: 0.35, rough: 0.8 });
    for (let k = 0; k < 9; k++) t.ring(r.between(0.1, 0.95) * long, r.between(600, 1500), 0.12 * r(), 0.02, { bend: 1.4, soft: 0.002 });
    for (const [at, f] of [[long + 0.17, 210], [long + 0.24, 340]]) {
      t.ring(at, f, 0.5, 0.06, { bend: 1.7, soft: 0.006 }); t.puff({ at, seconds: 0.03, f: 900, q: 1.4, gain: 0.12, attack: 0.008 });
    }
    return t;
  } },
  cup: {
    db: -37, usual: 0.2,
    make(o, sr, r) {
      const t = new Take(sr, 0.5, r), body = { shape: 'disc', of: 'glass', size: [0.075, 0.0055] };
      land(t, 0.002, { body, on: o.on ?? 'wood', force: 0.25, mass: 0.35, contacts: 2, held: 44 });
      return t;
    }
  },

  // --- wires and small things -----------------------------------------------------------------------------------------------------------
  /** Side cutters through a wire. mm2: how thick */
  snip: {
    db: -33, usual: 0.2,
    make(o, sr, r) {
      const t = new Take(sr, 0.25, r), thick = clamp((o.mm2 ?? 2.5) ** 0.3, 0.6, 2.4);
      creak(t, 0.004, 0.03 * thick, { f: 1900, g: 0.2, rate: 220 });
      const at = 0.012 + 0.03 * thick;
      clicks(t, [at], { f: 3200 / thick ** 0.4, g: 0.8, last: 0.012, low: 900 });
      t.add(struckBar(sr, r, 'hard', 0.12, 0.012, 'hand'), at + 0.003, 0.3);
      if (r() < 0.6) t.add(struckBar(sr, r, 'copper', 0.02, 0.002, 'free'), at + 0.12, 0.08);
      return t;
    }
  },
  /** Insulation pulled off the end of a wire */
  strip: {
    db: -38, usual: 0.35,
    make(o, sr, r) {
      const t = new Take(sr, 0.4, r);
      clicks(t, [0.004], { f: 2600, g: 0.4, last: 0.007 });
      t.puff({ at: 0.09, seconds: 0.16, f: 1900, to: 3100, q: 1.1, gain: 0.5, attack: 0.02, rough: 0.8, curve: 0.6 });
      clicks(t, [0.26], { f: 1500, g: 0.25, last: 0.008 });
      return t;
    }
  },
  /** Crimping pliers: teeth, teeth, teeth, let go */
  crimp: {
    db: -34, usual: 0.6,
    make(o, sr, r) {
      const long = lasts(o, 0.55), t = new Take(sr, long + 0.12, r);
      clicks(t, Array.from({ length: fewer(9, o) }, (_, k, n = fewer(9, o)) => 0.01 + long * 0.75 * (k / n) ** 0.85),
        { f: 2300, g: 0.35, last: 0.006, low: 760 });
      creak(t, long * 0.5, long * 0.25, { f: 1000, g: 0.16, rate: 90 });
      clicks(t, [long * 0.86, long * 0.9], { f: 1700, g: 0.8, last: 0.014, low: 500 });
      return t;
    }
  },
  /** A plug going home. big: an XT90 needs a push and gives a deep click */
  plug: {
    db: -35, usual: 0.2,
    make(o, sr, r) {
      const t = new Take(sr, 0.25, r), k = o.big ? 0.62 : 1;
      t.puff({ at: 0, seconds: 0.07, f: 2100 * k, q: 0.9, gain: 0.2, attack: 0.015, rough: 0.6 });
      clicks(t, [0.075], { f: 2500 * k, g: 0.8, last: 0.009, low: 640 * k, lowGain: 0.9 });
      t.add(struck(sr, r, bodyOf({ material: 'plastic', size: 0.03 }), { held: 'hand', blow: 0.0004 }), 0.077, 0.5);
      return t;
    }
  },
  switch: {
    db: -38, usual: 0.1,
    make(o, sr, r) {
      const t = new Take(sr, 0.14, r);
      clicks(t, [0.003], { f: 2900, g: 0.5, last: 0.005, low: 1100 });
      clicks(t, [0.011], { f: 2100, g: 0.9, last: 0.007, low: 720, lowGain: 0.8 });
      return t;
    }
  },
  /** A cable tie: a zip, and the end snipped off */
  ziptie: {
    db: -36, usual: 0.5,
    make(o, sr, r) {
      const long = lasts(o, 0.32), t = new Take(sr, long + 0.3, r), n = fewer(22, o);
      clicks(t, Array.from({ length: n }, (_, k) => 0.005 + long * (k / n) ** 0.8), { f: 3600, g: 0.3, last: 0.0025, low: 1250 });
      if (o.cut !== false) clicks(t, [long + 0.16], { f: 2700, g: 0.8, last: 0.007, low: 900 });
      return t;
    }
  },
  /** A drill chuck closed by hand: the sleeve ticks round and bites */
  chuck: {
    db: -33, usual: 0.7,
    make(o, sr, r) {
      const long = lasts(o, 0.65), t = new Take(sr, long + 0.12, r), n = fewer(13, o);
      clicks(t, Array.from({ length: n }, (_, k) => 0.006 + long * ((k + r() * 0.12) / n) ** 1.25),
        { f: 2050, g: 0.4, last: 0.008, low: 600, lowGain: 0.7 });
      creak(t, long * 0.86, 0.1, { f: 900, g: 0.35, rate: 70 });
      return t;
    }
  },
  /** The jaws of a vise coming together on something */
  vise: {
    db: -32, usual: 0.9,
    make(o, sr, r) {
      const long = lasts(o, 0.8), t = new Take(sr, long + 0.4, r);
      for (let at = 0; at < long - 0.2; at += 0.24) t.puff({ at, seconds: 0.2, f: 1100, q: 0.9, gain: 0.1, attack: 0.06, rough: 0.7 });
      thud(t, long - 0.16, 'anvil', 0.001, 0.7);
      creak(t, long - 0.12, 0.2, { f: 520, g: 0.6, rate: 34 });
      t.add(struckBar(sr, r, 'steel', 0.2, 0.012, 'hand'), long + 0.1, 0.35);
      return t;
    }
  },
  /** A belt snapping over the rim of its pulley */
  belt: {
    db: -31, usual: 0.5,
    make(o, sr, r) {
      const t = new Take(sr, 0.6, r);
      creak(t, 0.01, 0.22, { f: 640, g: 0.2, rate: 60 });
      t.puff({ at: 0.24, seconds: 0.03, f: 1500, q: 0.7, gain: 0.9, attack: 0.001 });
      t.ring(0.24, r.vary(128, 0.1), 0.9, 0.14, { bend: 0.8 });
      t.ring(0.24, r.vary(262, 0.1), 0.5, 0.08);
      thud(t, 0.243, 'steel', 0.002, 0.3);
      return t;
    }
  },
  /** A bearing or a pin pressed into its hole */
  press: {
    db: -31, usual: 0.8,
    make(o, sr, r) {
      const long = lasts(o, 0.7), t = new Take(sr, long + 0.3, r);
      creak(t, 0.06, long * 0.8, { f: 780, g: 0.55, rate: 30, rise: 1.8 });
      thud(t, long, 'anvil', 0.0008, 1);
      clicks(t, [long], { f: 1700, g: 0.4, last: 0.02, low: 420 });
      return t;
    }
  },
  /** A big sheet of drawing paper, turned or rolled out */
  paper: {
    db: -41, usual: 0.6,
    make(o, sr, r) {
      const long = lasts(o, 0.6), t = new Take(sr, long + 0.1, r);
      t.puff({ at: 0, seconds: long, f: 3200, to: 2200, q: 0.5, gain: 0.3, attack: long * 0.3, hold: long * 0.2, rough: 0.9 });
      for (let k = 0; k < 40 * long; k++) {
        const at = r() ** 0.9 * long;
        t.puff({ at, seconds: r.between(0.002, 0.007), f: r.between(1400, 6500), q: 1.5,
          gain: 0.8 * r() ** 2 * Math.sin((Math.PI * at) / long), attack: 0.0004 });
      }
      return t;
    }
  },
  /** A pencil: a few strokes on paper */
  pencil: {
    db: -46, usual: 0.9,
    make(o, sr, r) {
      const long = lasts(o, 0.9), t = new Take(sr, long + 0.05, r);
      for (let at = 0; at < long - 0.08;) {
        const s = r.between(0.06, 0.2);
        t.puff({ at, seconds: Math.min(s, long - at), f: r.between(2600, 4300), q: 0.8, gain: r.between(0.4, 1), attack: 0.012,
          hold: s * 0.6, curve: 1, rough: 0.6 });
        at += s + r.between(0.02, 0.09);
        if (r() < 0.4) t.ring(at, 900, 0.12, 0.006);
      }
      return t;
    }
  },
  /** The tool put back on its hook or the bench: a rubber grip and some steel */
  tool: {
    db: -32, usual: 0.3,
    make(o, sr, r) {
      const t = new Take(sr, 0.6, r);
      land(t, 0.002, { body: bodyOf({ material: 'plastic', size: 0.18 }), on: o.on ?? 'wood', force: 0.45, mass: 0.9, contacts: 2 });
      t.add(struckBar(sr, r, 'steel', 0.09, 0.012, 'rests'), 0.012, 0.35);
      return t;
    }
  },
};

/** A take and how much louder or softer than usual it is meant to be, in dB */
export function level(take, db) { take.louder = (take.louder ?? 0) + db; return take; }

export function struckBar(sr, r, of, long, thick, held, blow = 0.0002) {
  return struck(sr, r, { shape: 'bar', of, size: [long, thick] }, { held, blow, count: 12, seconds: 0.6, click: 0.2 });
}

/** Something that sticks and slips under force: a thread, a nut, a sheet that is folded. f: where it sings, rate: slips a second */
export function creak(t, at, seconds, { f = 900, g = 0.4, rate = 45, rise = 1.25 }) {
  const { r } = t, notes = [1, 1.47, 2.2, 3.3].map((k) => f * r.vary(k, 0.06)); let when = at, k = 0;
  while (when < at + seconds) {
    const u = (when - at) / seconds, e = g * Math.sin(Math.PI * u) ** 0.6 * r.between(0.4, 1);
    notes.forEach((n, j) => t.ring(when, n * (1 + (rise - 1) * u) * r.vary(1, 0.01), e / (1 + 0.6 * j), 0.011 * r.vary(1, 0.3)));
    when += r.vary(1 / (rate * (1 + 0.5 * u)), 0.5);
    if (++k > 400) break;
  }
}

// back and forth with a rubbing tool. The way back is lighter; more speed is more speed of the hand, not of the tape
function stroke(o, sr, r, name, usual, fast) {
  const n = o.strokes ?? 1, one = o.seconds ? o.seconds / n : usual / clamp(o.speed ?? 1, 0.5, 2.2), t = new Take(sr, one * n + 0.06, r),
    force = o.force ?? 0.7;
  t.machine(machine(name, sr, r, { material: o.material ?? 'steel', size: o.size ?? 0.15, press: 0.45 + 0.6 * force }), (s) => {
    const u = (s / one) % 1; if (s > one * n - 0.01) return { stroke: 0 };
    const v = u < 0.62 ? Math.sin((Math.PI * u) / 0.62) ** 0.7 : 0.4 * Math.sin((Math.PI * (u - 0.62)) / 0.38);
    return { stroke: v * fast * Math.min(1.7, usual / one), press: (u < 0.62 ? 1 : 0.35) * (0.45 + 0.6 * force) };
  }, { gain: 6 });
  return t;
}
