// The big hall: steel by the hundredweight, chains, hoses, tyres, and the walls of the little shop going down.
import { Take, clamp, ease } from '../dsp.js';
import { bodyOf, struck, thud } from '../matter.js';
import { machine } from '../runs.js';
import { clicks, creak, jumble, lasts, level } from './hands.js';
import { weight } from './fight.js';

export const YARD = {
  /** A steel beam or a heavy part laid down. long (m), mass (kg), on */
  beam: { db: -20, usual: 1.6, make(o, sr, r) {
    const long = o.long ?? 3, mass = o.mass ?? 90, t = new Take(sr, 2.6, r),
      body = { shape: 'bar', of: 'steel', size: [long, clamp(0.04 * long, 0.05, 0.2), 0.007] }, second = r.between(0.09, 0.2);
    for (const [at, g] of [[0.002, 0.75], [second, 1], [second * 1.45, 0.3]]) {
      t.add(struck(sr, r, body, { held: 6, blow: 0.0007, count: 30, seconds: 2.2, click: 0.25 }), at, g * 0.8);
      thud(t, at, o.on ?? 'yard', 0.003, g);
      weight(t, at, 40 + mass * 2, g * 0.35);
    }
    return level(t, 5 * Math.log10(mass / 90));
  } },

  /** Heavy chain let go in a heap. links: how many, link: m */
  chain: { db: -25, usual: 1.2, make(o, sr, r) {
    const n = o.links ?? 26, link = o.link ?? 0.07, long = lasts(o, 0.03 * n + 0.15), t = new Take(sr, long + 0.7, r),
      kinds = [1, 1.13, 0.9, 1.27, 0.82, 1.05, 0.95].map((k) => ({ shape: 'bar', of: 'steel', size: [link * 2.4 * k, link * 0.24] }));
    for (let k = 0; k < n; k++) {
      const u = k / n, at = 0.004 + long * (1 - (1 - u) ** 0.7) * r.vary(1, 0.22), g = r.between(0.35, 1) * (0.5 + 0.5 * u);
      t.add(struck(sr, r, r.pick(kinds), { held: 34, blow: 0.00016, count: 10, seconds: 0.35, click: 0.3 }), at, g * 0.7);
      if (k % 2) thud(t, at, o.on ?? 'concrete', 0.0015, g * 0.35);
    }
    return t;
  } },

  /** A frame that carries too much and moves. force */
  groan: { db: -26, usual: 1.6, make(o, sr, r) {
    const long = lasts(o, 1.6), t = new Take(sr, long + 0.3, r), f = o.f ?? r.between(120, 210);
    creak(t, 0.02, long, { f, g: 0.8, rate: 21, rise: r.between(0.8, 1.35) });
    creak(t, long * 0.3, long * 0.5, { f: f * 3.4, g: 0.2, rate: 31, rise: 1.2 });
    if (r() < 0.6)
      t.add(struck(sr, r, { shape: 'bar', of: 'steel', size: [2.2, 0.08, 0.005] }, { held: 14, blow: 0.001, seconds: 0.8 }),
        long * r.between(0.6, 0.9), 0.5);
    return t;
  } },

  /** A tyre goes: a bang, then what is left of the air */
  burst: { db: -13, usual: 0.9, urgent: true, make(o, sr, r) {
    const size = clamp(o.size ?? 0.65, 0.15, 1.8), t = new Take(sr, 1.3, r);
    t.puff({ at: 0, seconds: 0.05, f: 900 / size, q: 0.35, gain: 4, attack: 0.0004, curve: 4 });
    t.thump({ at: 0, from: 170 / size, to: 52, fall: 40, seconds: 0.3, gain: 1.2, drive: 3, attack: 0.0006 });
    t.puff({ at: 0.02, seconds: 0.75, f: 1900, to: 500, q: 0.5, gain: 1.1, attack: 0.01, curve: 2.4, rough: 0.5 });
    for (let k = 0, at = 0.09; k < 6; k++, at += r.between(0.05, 0.09))
      t.ring(at, r.vary(120, 0.1), 0.35 * 0.7 ** k, 0.05, { soft: 0.003 });
    return level(t, 5 * Math.log2(size / 0.65));
  } },

  /** A hydraulic hose bursts: a crack, a jet that loses its force, oil on the floor */
  hose: { db: -20, usual: 2.4, urgent: true, make(o, sr, r) {
    const long = lasts(o, 2.4), t = new Take(sr, long + 0.1, r);
    t.puff({ at: 0, seconds: 0.012, f: 2600, q: 0.4, gain: 1.2, attack: 0.0003 });
    t.ring(0, 150, 0.6, 0.12);
    t.puff({ at: 0.004, seconds: long, f: 5200, to: 1500, q: 0.6, gain: 0.8, attack: 0.012, hold: long * 0.15, curve: 1.9, rough: 0.3 });
    t.puff({ at: 0.03, seconds: long, f: 900, to: 420, q: 0.8, gain: 0.35, attack: 0.05, rough: 0.8 });
    for (let k = 0; k < 60 * long; k++) {
      const at = 0.2 + r() * (long - 0.25);
      t.ring(at, r.between(400, 1900), 0.16 * r() * (1 - at / long), 0.012, { bend: 1.5, soft: 0.001 });
    }
    return t;
  } },

  /** Compressed air let out: a brake, a valve */
  valve: {
    db: -25, usual: 0.5,
    make(o, sr, r) {
      const long = lasts(o, 0.5), t = new Take(sr, long + 0.05, r);
      t.puff({ at: 0, seconds: long, f: 4200, to: 2300, q: 0.5, gain: 0.9, attack: 0.003, curve: 2.2 });
      t.puff({ at: 0, seconds: long * 0.6, f: 900, q: 0.8, gain: 0.3, attack: 0.003 });
      clicks(t, [0.002], { f: 1700, g: 0.4, last: 0.01, low: 420 });
      return t;
    }
  },

  /** Concrete breaks under a blow. force */
  concrete: { db: -19, usual: 0.8, make(o, sr, r) {
    const t = new Take(sr, 1.6, r), g = 0.6 + 0.6 * (o.force ?? 0.6);
    t.puff({ at: 0, seconds: 0.02, f: 1500, q: 0.4, gain: 1.1, attack: 0.0004 });
    thud(t, 0, 'yard', 0.0015, 1.2 * g);
    for (let k = 0; k < 46; k++) {
      const at = r() ** 2 * 0.3; t.ring(at, r.between(500, 3200), 0.4 * r() * (1 - at * 2.5), r.between(0.003, 0.012));
    }
    const stone = () => bodyOf({ material: 'concrete', size: r.between(0.02, 0.09), mass: r.between(0.05, 0.4) });
    for (let k = 0; k < 14; k++) {
      let at = 0.18 + r() * 0.5, a = 0.5 * r(), hop = 0.12;
      while (a > 0.04) {
        t.add(struck(sr, r, stone(), { held: 90, blow: 0.0004, count: 8, seconds: 0.06, click: 0.8 }), at, a);
        at += hop;
        hop *= 0.6;
        a *= 0.45;
      }
    }
    return t;
  } },

  /** A foot or a load of so many kilos comes down on the slab. mass kg, force */
  stomp: { db: -20, usual: 0.9, make(o, sr, r) {
    const mass = o.mass ?? 900, t = new Take(sr, 1.5, r), g = 0.6 + 0.5 * (o.force ?? 0.5);
    weight(t, 0.001, mass, g);
    thud(t, 0.001, 'yard', 0.004, 1.1 * g);
    t.add(struck(sr, r, bodyOf({ material: 'steel', size: clamp(0.35 * (mass / 900) ** 0.3, 0.1, 0.9), mass: mass * 0.04 }),
      { held: 40, blow: 0.0016, count: 24, seconds: 0.6, click: 0.4 }),
      0.001, 1.6);
    jumble(t, 0.02, 0.3, { many: 10, size: 0.09, g: 0.16, held: 40 });
    t.puff({ at: 0, seconds: 0.09, f: 620, q: 0.4, gain: 2.4, attack: 0.002, rough: 0.6 });
    t.puff({ at: 0.01, seconds: 0.4, f: 900, q: 0.5, gain: 0.35, attack: 0.04, rough: 0.6 });
    return level(t, 4 * Math.log10(mass / 900));
  } },

  /** The big steel hands close on something. mass kg of the hand, material and size of what they hold */
  grip: { db: -23, usual: 0.7, make(o, sr, r) {
    const t = new Take(sr, 1.4, r), finger = { shape: 'bar', of: 'steel', size: [0.7, 0.12, 0.012] },
      piece = bodyOf({ material: o.material ?? 'steel', size: o.size ?? 0.8 });
    for (const [at, g] of [[0.004, 0.8], [0.03 + r() * 0.05, 1], [0.11 + r() * 0.05, 0.4]]) {
      t.add(struck(sr, r, finger, { held: 22, blow: 0.0012, count: 24, seconds: 0.8, click: 0.3 }), at, g * 0.7);
      t.add(struck(sr, r, piece, { held: 34, blow: 0.0009, count: 24, seconds: 0.6 }), at, g * 0.5);
      t.thump({ at, from: 150, to: 62, fall: 20, seconds: 0.25, gain: 0.7 * g });
    }
    t.puff({ at: 0.14, seconds: 0.3, f: 2400, to: 1400, q: 0.7, gain: 0.12, attack: 0.02 });
    creak(t, 0.16, 0.3, { f: 260, g: 0.18, rate: 24 });
    return t;
  } },

  /**
   * The walls sink into the floor. seconds: from the first relay to the last wall on the ground (the sound goes on a little longer), many:
   * walls, warn: a
   * short buzzer first. Stereo: they stand round the listener. marks says when each wall lands, so that the picture can follow: see
   * wallMarks()
   */
  walls: { db: -17, usual: 9, slow: true, make(o, sr, r) {
    const long = lasts(o, 9), many = o.many ?? 4, all = new Take(sr, long + 4.2, r), right = new Take(sr, long + 4.2, r),
      marks = wallMarks(long, many);
    const place = (part, at, pan, g) => {
      all.add(part.out, at, g * Math.cos(((pan + 1) * Math.PI) / 4)); right.add(part.out, at, g * Math.sin(((pan + 1) * Math.PI) / 4));
    };
    if (o.warn !== false) {
      const b = new Take(sr, 0.9, r);
      for (const at of [0, 0.42])
        b.puff({ at, seconds: 0.24, f: 620, q: 9, gain: 2.6, attack: 0.01, hold: 0.18, curve: 1,
          shape: (s) => 0.6 + 0.4 * Math.sign(Math.sin(6.283 * 100 * s)) });
      place(b, 0, 0, 0.16);
    }
    marks.forEach(({ start, land }, k) => {
      const pan = many > 1 ? -0.85 + (1.7 * ((k * 2 + (k * 2 >= many ? 1 - (many % 2) : 0)) % many)) / (many - 1) : 0, way = land - start,
        part = new Take(sr, way + 3.6, r), relay = new Take(sr, 0.4, r);
      clicks(relay, [0.004, 0.016], { f: 1500, g: 1, last: 0.02, low: 360, lowGain: 1.3 });
      part.add(relay.out, 0, 0.5);
      thud(part, 0.09, 'steel', 0.004, 0.45);
      // slow over the last hand's width
      const crawl = (s) => ease((s - 0.2) / 0.9) * (0.42 + 0.58 * ease((way - 0.35 - s) / (way * 0.22)));
      part.machine(machine('winch', sr, r, { mass: 4200, link: 0.09, grind: 0 }),
        (s) => ({ on: s < way + 0.05 ? 1 : 0, v: s < way ? 0.55 * crawl(s) : 0, load: 0.7, grind: s < way ? clamp((s - 0.35) * 3) : 0 }),
        { at: 0.1, seconds: way + 0.4, gain: 1.7 });
      weight(part, way, 5200, 2.4);
      thud(part, way, 'yard', 0.004, 2.6);
      part.puff({ at: way, seconds: 0.12, f: 480, q: 0.4, gain: 3.4, attack: 0.002, rough: 0.7 });
      part.add(struck(sr, r, { shape: 'bar', of: 'steel', size: [3.2, 0.12, 0.006] },
        { held: 7, blow: 0.0024, count: 26, seconds: 2.4, click: 0.1 }),
        way, 1.7);
      // air and dust pressed out from under it
      part.puff({ at: way + 0.01, seconds: 1.2, kind: 'low', f: 900, to: 300, q: 0.6, gain: 1, attack: 0.04, curve: 2.4 });
      jumble(part, way + 0.05, 0.9, { many: 26, size: 0.13, g: 0.8, held: 30 });
      creak(part, way + 0.5, 0.8, { f: r.between(130, 230), g: 0.2, rate: 15, rise: 0.8 });
      for (let j = 0; j < 4; j++) clicks(part, [way + 0.9 + r() * 2], { f: r.between(900, 2400), g: 0.2 * r(), last: 0.03, low: 300 });
      place(part, start, pan, 0.5);
    });
    all.right = right.out; return all;
  } },
};

/** When each wall begins to move and when it is down, in seconds. The same numbers for the sound and for whoever moves the walls */
export function wallMarks(seconds = 9, many = 4, warn = 0.9) {
  const step = Math.min(0.45, (seconds - warn) * 0.08);
  return Array.from({ length: many }, (_, k) => ({ start: warn + k * step, land: seconds - (many - 1 - k) * step * 0.9 }));
}
