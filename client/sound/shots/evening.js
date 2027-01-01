// An evening from the first lamp to the drawing in the wreck: contactors, bolts, chalk, and a hall that draws its breath.
import { Take, clamp, ease } from '../dsp.js';
import { bodyOf, struck, thud } from '../matter.js';
import { layer, mixed } from '../files.js';
import { clicks, jumble, lasts, level } from './hands.js';

export const EVENING = {
  /**
   * A group of lamps goes on. A contactor for 5 to 20 kW: the coil pulls the bridge down on three contacts, they bounce once, the steel box on
   * the truss it is screwed to answers, and the hall gives it back. size: m of that box
   */
  contactor: { flat: true, db: -25, usual: 0.5, make(o, sr, r) {
    const size = o.size ?? 0.3, t = new Take(sr, 1.3, r), low = 0.3 / size, box = { shape: 'panel', of: 'steel', size: [size * 1.5, size, 0.0015] };
    for (const [at, g] of [[0.002, 1], [0.002 + r.between(0.011, 0.017), 0.55], [0.034 + 0.006 * r(), 0.16]]) {
      clicks(t, [at], { f: r.vary(1150, 0.08) * low ** 0.4, g: 0.8 * g, last: 0.02, low: 260 * low ** 0.4, lowGain: 1.5 });
      t.add(struck(sr, r, box, { held: 26, blow: 0.0011, count: 26, seconds: 0.5, click: 0.25 }), at, 0.7 * g);
    }
    // the truss: a long tube that hangs in chains, and the far wall
    t.add(struck(sr, r, { shape: 'bar', of: 'steel', size: [3.4, 0.05, 0.003] }, { held: 5, blow: 0.002, count: 22, seconds: 1.1, click: 0 }), 0.004, 0.16);
    t.puff({ at: 0.085, seconds: 0.3, f: 420, to: 300, q: 0.6, gain: 0.12, attack: 0.02, curve: 2.4 });
    // the ballasts wake: a hum of a tenth of a second
    t.ring(0.01, 100, 0.12, 0.16, { soft: 0.02 }); t.ring(0.01, 200, 0.07, 0.12, { soft: 0.02 });
    return level(t, 8 * Math.log10(size / 0.3));
  } },

  /** The plate of the lift is home: two bolts as thick as a wrist go into the frame, one after the other. mass: kg on it */
  hoist_lock: { flat: true, db: -26, usual: 0.6, make(o, sr, r) {
    const t = new Take(sr, 1.4, r), mass = o.mass ?? 110, second = r.between(0.08, 0.13), bolt = { shape: 'bar', of: 'steel', size: [0.24, 0.045] };
    thud(t, 0.002, 'floor', 0.006, 0.9);                         // the plate sets down
    for (const [at, g] of [[0.12, 0.85], [0.12 + second, 1]]) {
      t.puff({ at: at - 0.05, seconds: 0.05, f: 900, to: 1500, q: 1.2, gain: 0.1, attack: 0.03, rough: 0.5 });
      t.add(struck(sr, r, bolt, { held: 46, blow: 0.0009, count: 16, seconds: 0.4, click: 0.3 }), at, 0.8 * g); thud(t, at, 'steel', 0.0014, 0.55 * g);
    }
    jumble(t, 0.02, 0.25, { many: 6, size: 0.04, g: 0.16, held: 20 });
    return level(t, 4 * Math.log10(mass / 110));
  } },

  /**
   * The drawing of the machine is drawn over the wreck, in chalk that nobody holds: strokes, and between them the short lift to the next one.
   * seconds: as long as the lines take to come
   */
  drawing: { flat: true, db: -37, usual: 1.5, make(o, sr, r) {
    const long = lasts(o, 1.5), t = new Take(sr, long + 0.12, r), tick = bodyOf({ material: 'wood', size: 0.06, mass: 0.02 }); let at = 0.01;
    while (at < long - 0.03) {
      const stroke = Math.min(long - at, r.between(0.07, 0.34)), v = r.between(0.6, 1), up = r() < 0.5 ? 1.25 : 0.8;
      t.add(struck(sr, r, tick, { held: 60, blow: 0.0002, count: 8, seconds: 0.03, click: 0.6 }), at, 0.22 * v);
      t.puff({ at, seconds: stroke, f: 2700 * v, to: 2700 * v * up, q: 0.8, gain: 0.5 * v, attack: 0.012, hold: stroke * 0.7, curve: 1, rough: 0.7 });
      t.puff({ at, seconds: stroke, f: 5600 * v, to: 5000 * v * up, q: 0.9, gain: 0.26 * v, attack: 0.01, hold: stroke * 0.7, curve: 1, rough: 0.9 });
      at += stroke + r.between(0.015, 0.06);
    }
    return t;
  } },

  /** Some hundreds of people breathe in and hold it. seconds: until the last of them has. Stereo */
  gasp: { group: 'crowd', flat: true, db: -45, usual: 0.9, make(o, sr, r) {
    const long = lasts(o, 0.9), t = new Take(sr, long + 0.35, r), right = new Take(sr, long + 0.35, r);
    for (let k = 0; k < 34; k++) {
      const side = r(), at = r.between(0, 0.3) * long, last = r.between(0.4, 0.95) * (long - at) + 0.15, f = r.between(620, 1500), g = r.between(0.2, 1) ** 1.6;
      const one = new Take(sr, last + 0.02, r);
      // the throat opens: two broad bands that climb, and stop short
      for (const [x, q, a] of [[f, 1.6, 1], [f * 2.6, 2.2, 0.5], [f * 5, 1.4, 0.16]]) one.puff({ at: 0, seconds: last, f: x * 0.8, to: x * 1.25, q, gain: a, attack: last * 0.55, hold: last * 0.2, curve: 0.8, rough: 0.25 });
      t.add(one.out, at, g * Math.sqrt(1 - side)); right.add(one.out, at, g * Math.sqrt(side));
    }
    t.right = right.out; return t;
  } },

  /** The gate of the yard: three metres of steel plate on rollers. seconds, open. The last hand's width is a stop */
  gate: { db: -21, reach: 9, usual: 2.6, slow: true, make(o, sr, r, shelf) {
    const long = lasts(o, 2.6), t = new Take(sr, long + 1.6, r);
    clicks(t, [0.004, 0.03], { f: 900, g: 0.7, last: 0.03, low: 210, lowGain: 1.4 });
    // rollers over the joints of their rail, and the plate that shivers with it
    const plate = [[3.1, 0.9], [2.2, 1], [1.3, 0.7]].map(([l, g]) => [{ shape: 'panel', of: 'steel', size: [l, 1.4, 0.004] }, g]);
    let when = 0.12, x = 0; const v = (s) => ease((s - 0.05) / 0.5) * ease((long - s) / 0.35);
    for (; when < long; when += 0.02) { x += v(when) * 0.02; if (x > 0.11) { x = 0; const [body, g] = r.pick(plate); t.add(struck(sr, r, body, { held: 34, blow: 0.002, count: 18, seconds: 0.25, click: 0.12 }), when, 0.25 * g * r.between(0.5, 1)); } }
    t.puff({ at: 0.08, seconds: long, f: 330, to: 380, q: 0.6, gain: 0.32, attack: 0.3, hold: long * 0.6, curve: 1, rough: 0.7, shape: (s) => v(s) }); t.puff({ at: 0.08, seconds: long, f: 1500, q: 0.7, gain: 0.07, attack: 0.3, hold: long * 0.6, curve: 1, rough: 0.9, shape: (s) => v(s) });
    if (!mixed(t, shelf, 'big_weight', '', { db: -9, at: long, speed: 1.15 })) thud(t, long, 'steel', 0.004, 0.8);
    t.add(struck(sr, r, plate[0][0], { held: 12, blow: 0.003, count: 28, seconds: 1.3, click: 0.1 }), long, 1.1); return t;
  } },

  /** A press closes on hot plate: the ram arrives, the oil builds up, the form gives. mass kg of the ram */
  forming: { group: 'work', db: -21, reach: 9, usual: 1.6, slow: true, make(o, sr, r, shelf) {
    const mass = o.mass ?? 1500, t = new Take(sr, 2, r);
    if (!mixed(t, shelf, 'big_weight', '', { db: 0, speed: 0.9 })) thud(t, 0.002, 'yard', 0.005, 1.3);
    t.add(struck(sr, r, { shape: 'bar', of: 'steel', size: [1.1, 0.3, 0.05] }, { held: 60, blow: 0.003, count: 20, seconds: 0.5, click: 0.15 }), 0.002, 0.7);
    if (!mixed(t, shelf, 'metal_bend', '', { db: -5, at: 0.09, speed: 0.6 })) t.puff({ at: 0.1, seconds: 0.5, f: 700, to: 420, q: 0.7, gain: 0.3, attack: 0.05, rough: 0.9 });
    t.puff({ at: 0.75, seconds: 0.6, f: 3000, to: 1700, q: 0.6, gain: 0.1, attack: 0.02, curve: 2 });
    return level(t, 4 * Math.log10(clamp(mass, 100, 9000) / 1500));
  } },
};
