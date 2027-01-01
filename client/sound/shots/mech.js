// Mechs and the people who drive them: a foot that comes down, a body that falls, a joint that runs into its stop, and what the pilot has on
// and in hand. From 18 kg that stand on rubber soles to 1.8 tonnes of steel tube on a slab: the weight says how low, the speed how loud.
import { Take, clamp } from '../dsp.js';
import { bodyOf, stuffOf, struck, thud } from '../matter.js';
import { layer, mixed } from '../files.js';
import { clicks, creak, jumble, lasts, level } from './hands.js';
import { weight } from './fight.js';

const HEAVY = 150;                                                // kg
const soft = (sole) => /rubber|plastic|card/.test(stuffOf(sole ?? 'steel', 'steel'));

export const MECH = {
  /**
   * A foot comes down. mass: kg of the whole machine, v: m/s at which it meets the floor, sole: what is under it, on 'floor' | 'yard'.
   * What rings is the foot, what thumps is the leg behind it and the floor
   */
  foot: { db: -29, usual: 0.5, make(o, sr, r, shelf) {
    const mass = o.mass ?? 18, big = mass > HEAVY, v = clamp(o.v ?? 0.5, 0.05, 4), t = new Take(sr, big ? 1.5 : 0.6, r), on = o.on ?? (big ? 'yard' : 'floor'), rubber = soft(o.sole);
    if (big) {
      if (!mixed(t, shelf, 'big_weight', '', { db: 0, speed: r.vary(1.08, 0.06) })) weight(t, 0.001, mass, 1);
      const floor = new Take(sr, 1, r); thud(floor, 0.001, on, 0.005, 1.2); layer(t, floor.out, 0, -4);
      // the plate under the foot, and the pins of the ankle that are pushed to one side a moment later
      if (!mixed(t, shelf, 'foot_steel', '', { db: rubber ? -16 : -8, speed: r.vary(0.46, 0.08) })) {
        const plate = new Take(sr, 0.8, r); plate.add(struck(sr, r, bodyOf({ material: 'steel', size: 0.45, mass: 28 }), { held: 40, blow: 0.0018, count: 22, seconds: 0.6, click: 0.3 })); layer(t, plate.out, 0, rubber ? -16 : -8);
      }
      const pins = new Take(sr, 0.5, r); jumble(pins, 0, 0.22, { many: 5, size: 0.1, g: 1, held: 44 }); layer(t, pins.out, 0.03 + 0.03 * r(), -17);
    } else {
      if (!mixed(t, shelf, 'foot_steel', '', { db: rubber ? -7 : 0, speed: r.vary(0.86, 0.07), top: rubber ? 1500 : 0 }))
        layer(t, struck(sr, r, bodyOf({ material: rubber ? 'plastic' : 'aluminium', size: 0.12, mass: 0.4 }), { held: 60, blow: rubber ? 0.0011 : 0.0003, count: 14, seconds: 0.3, click: 0.3 }), 0, rubber ? -7 : 0);
      const floor = new Take(sr, 0.5, r); thud(floor, 0.001, on, rubber ? 0.004 : 0.0015, 1); weight(floor, 0.001, mass, 0.7); layer(t, floor.out, 0, rubber ? 0 : -3);
    }
    // twice as fast is 3 dB, a hundred times the mass 14. However gently a tonne puts its foot down: the weight comes after it
    return level(t, clamp(9 * Math.log10(Math.max(v, big ? 0.3 : 0) / 0.5) + 7 * Math.log10(mass / 18) * (big ? 0.72 : 1), -12, 14));
  } },

  /** A mech goes down. mass kg, v: m/s at which it meets the floor, on. Not a blow but a body: many parts, one after the other, the biggest first */
  topple: { db: -21, usual: 1.6, slow: true, make(o, sr, r, shelf) {
    const mass = o.mass ?? 18, big = mass > HEAVY, v = clamp(o.v ?? 2, 0.2, 8), t = new Take(sr, big ? 3 : 1.5, r), on = o.on ?? (big ? 'yard' : 'floor'), k = clamp(v / (big ? 5 : 2.6));
    if (big) {
      if (!mixed(t, shelf, 'big_land', '', { db: 1, speed: r.vary(0.96, 0.05) })) { const f = new Take(sr, 1.4, r); thud(f, 0.001, on, 0.005, 1.2); weight(f, 0.001, mass, 1); layer(t, f.out, 0, 1); }
      mixed(t, shelf, 'big_weight', '', { db: 0, speed: r.vary(0.94, 0.05) }); mixed(t, shelf, 'big_ring', '', { db: -8, at: 0.01 });
      if (k > 0.45) mixed(t, shelf, 'big_crumple', '', { db: -12 + 8 * k, at: 0.02, speed: 0.92 });
      // an arm, then the other: the parts of it come down after the body
      for (const [at, g] of [[r.between(0.16, 0.26), -8], [r.between(0.36, 0.52), -13]]) if (!mixed(t, shelf, 'big_weight', '', { db: g, at, speed: r.vary(1.3, 0.08) })) weight(t, at, mass * 0.1, 0.3);
      const rest = new Take(sr, 1.4, r); jumble(rest, 0, 0.8, { many: 16, size: 0.15, g: 1, held: 28 }); creak(rest, 0.45, 0.6, { f: 190, g: 0.35, rate: 15, rise: 0.75 }); layer(t, rest.out, 0.12, -14);
    } else {
      if (!mixed(t, shelf, 'land', 'high', { db: 0, speed: r.vary(0.96, 0.05) })) { const f = new Take(sr, 0.8, r), then = r.between(0.012, 0.045), g = r.between(0.45, 1); thud(f, 0.001, on, 0.002, 1.2 * g); weight(f, then, mass, 1); thud(f, then, on, 0.002, 1.3 - g); layer(t, f.out, 0, 0); }       // hip and back, never quite together
      mixed(t, shelf, 'weight_small', '', { db: -2, speed: r.vary(0.92, 0.05) });
      for (const [at, g] of [[r.between(0.07, 0.12), -7], [r.between(0.17, 0.26), -11], [r.between(0.32, 0.44), -16]])
        if (!mixed(t, shelf, 'foot_steel', '', { db: g, at, speed: r.between(0.85, 1.35) })) thud(t, at, on, 0.0015, 0.3);
      const rest = new Take(sr, 0.8, r); jumble(rest, 0, 0.45, { many: 12, of: 'aluminium', size: 0.06, g: 1, held: 30 }); layer(t, rest.out, 0.05, -13);
    }
    return level(t, clamp(14 * Math.log10(v / 2) + 5.5 * Math.log10(mass / 18), -10, 15));
  } },

  /** A joint, or a ram, runs into its stop. mass: kg it moves, v 0..1 of its own top speed */
  stop: { db: -33, usual: 0.3, make(o, sr, r, shelf) {
    const mass = o.mass ?? 2, big = mass > 40, t = new Take(sr, big ? 0.9 : 0.35, r), v = clamp(o.v ?? 0.6, 0.1, 1.2);
    layer(t, struck(sr, r, bodyOf({ material: 'steel', size: big ? 0.3 : 0.05, mass: big ? 18 : 0.2 }), { held: big ? 40 : 34, blow: big ? 0.0016 : 0.0009, count: 18, seconds: big ? 0.6 : 0.25, click: 0.2 }), 0, 0);
    const seat = new Take(sr, 0.3, r); thud(seat, 0.001, 'steel', big ? 0.003 : 0.0012, 1); layer(t, seat.out, 0, -4);
    if (big) { mixed(t, shelf, 'big_weight', '', { db: -5, speed: r.vary(1.5, 0.1) }); t.puff({ at: 0.02, seconds: 0.25, f: 2600, to: 1500, q: 0.7, gain: 0.04, attack: 0.02 }); } else clicks(t, [0.002], { f: 1500, g: 0.2, last: 0.008, low: 420 });
    return level(t, 12 * Math.log10(v / 0.6) + 5 * Math.log10(mass / 2));
  } },

  // --- the pilot. Plastic, foam and a strap, close by ---

  /** The headset: 'down' over the eyes, 'up' on the forehead, 'off' and into the hand. The hand reaches it after `reach` s, `seconds` is when it sits */
  headset: { group: 'work', reach: 2, db: -34, usual: 0.6, make(o, sr, r) {
    const how = o.how ?? 'down', long = clamp(lasts(o, 0.54), 0.2, 2), t = new Take(sr, long + 0.45, r), shell = bodyOf({ material: 'plastic', size: 0.17, mass: 0.35 }), take = long * 0.42;
    const tap = (at, g, held = 60) => t.add(struck(sr, r, shell, { held, blow: 0.0009, count: 16, seconds: 0.12, click: 0.35 }), at, g);
    tap(take, 0.5, 90);                                          // two fingers on the shell
    // foam that slides over a brow, a strap that gives
    t.puff({ at: take + 0.02, seconds: long - take, f: how === 'down' ? 1900 : 1300, to: how === 'down' ? 1100 : 2100, q: 0.8, gain: 0.16, attack: 0.05, hold: 0.05, rough: 0.6 });
    creak(t, take + 0.03, Math.max(0.08, long - take - 0.05), { f: r.between(520, 700), g: 0.05, rate: 60, rise: how === 'down' ? 0.8 : 1.3 });
    if (how === 'off') { tap(long + 0.04, 0.35); clicks(t, [take + 0.05, take + 0.09], { f: 3100, g: 0.35, last: 0.005, low: 900 }); }
    else { tap(long, how === 'down' ? 0.75 : 0.5, 130); clicks(t, [long + 0.012], { f: 2400, g: how === 'down' ? 0.3 : 0.4, last: 0.006, low: 640 }); }
    return t;
  } },

  /** Both controllers taken up, or let go so that they hang from their cords. up */
  controllers: { group: 'work', reach: 2, db: -36, usual: 0.4, make(o, sr, r) {
    const t = new Take(sr, 0.6, r), shell = bodyOf({ material: 'plastic', size: 0.12, mass: 0.14 });
    for (const at of [0.01, r.between(0.11, 0.17)]) {
      t.add(struck(sr, r, shell, { held: o.up === false ? 20 : 90, blow: 0.0006, count: 14, seconds: 0.15, click: 0.4 }), at, r.between(0.6, 0.9));
      if (o.up === false) t.add(struck(sr, r, shell, { held: 30, blow: 0.0006, count: 12, seconds: 0.12, click: 0.3 }), at + r.between(0.12, 0.2), 0.3);
      else clicks(t, [at + 0.03], { f: 2700, g: 0.3, last: 0.004, low: 800 });
    }
    return t;
  } },

  /** What a blow on the mech does to the one who drives it from the ring: the two motors in the controllers buzz, the shells knock in the gloves. dv m/s */
  jolt: { group: 'work', reach: 2, db: -35, usual: 0.4, make(o, sr, r) {
    const k = clamp((o.dv ?? 0.8) / 1.6, 0.1, 1.2), long = 0.16 + 0.24 * k, t = new Take(sr, long + 0.3, r), shell = bodyOf({ material: 'plastic', size: 0.12, mass: 0.14 });
    for (let at = 0, n = 0; at < long; at += r.vary(1 / 148, 0.04), n++) t.ring(at, r.vary(296, 0.03), 0.34 * (1 - at / long) ** 0.6, 0.02, { soft: 0.001 });
    for (const [at, g] of [[0.004, 0.8], [0.05 + 0.03 * r(), 0.4], [0.12 + 0.05 * r(), 0.2]]) t.add(struck(sr, r, shell, { held: 70, blow: 0.0007, count: 14, seconds: 0.12, click: 0.3 }), at, g * k);
    return level(t, 10 * Math.log10(k / 0.5));
  } },

  // --- in the cab ---

  /** A lever is pushed out of its rest or through it: a spring-loaded ball that drops into a notch, a rod that has some play. g 0..1 */
  lever: { group: 'work', reach: 1.4, db: -38, usual: 0.12, make(o, sr, r) {
    const t = new Take(sr, 0.22, r), g = 0.5 + 0.5 * (o.g ?? 0.5); clicks(t, o.ends ? [0.002, 0.021] : [0.002], { f: r.vary(1500, 0.12), g: 0.7 * g, last: 0.012, low: 330, lowGain: 0.9 });
    t.add(struck(sr, r, bodyOf({ material: 'steel', size: 0.22, mass: 0.5, shape: 'bar' }), { held: 60, blow: 0.0006, count: 10, seconds: 0.14, click: 0.2 }), 0.004, 0.4 * g); return level(t, 6 * ((o.g ?? 0.5) - 0.5));
  } },

  /** The belt: webbing pulled out, the tongue goes in. open: the button, and it runs back */
  buckle: { group: 'work', reach: 2, db: -34, usual: 0.9, make(o, sr, r) {
    const pull = lasts(o, 0.55), home = o.open ? 0.004 : pull, t = new Take(sr, pull + 0.55, r);
    if (!o.open) t.puff({ at: 0, seconds: pull * 0.9, f: 1500, to: 2300, q: 0.9, gain: 0.16, attack: 0.15 * pull, hold: 0.36 * pull, rough: 0.8 });
    clicks(t, [home, home + 0.025], { f: 1900, g: 0.8, last: 0.012, low: 520, lowGain: 0.8 });
    t.add(struck(sr, r, bodyOf({ material: 'steel', size: 0.07, mass: 0.12 }), { held: 50, blow: 0.0004, count: 14, seconds: 0.2 }), home + 0.025, 0.5);
    if (o.open) t.puff({ at: 0.06, seconds: 0.45, f: 1700, to: 1000, q: 0.9, gain: 0.14, attack: 0.03, rough: 0.8 });
    return t;
  } },

  /** The same blow from inside: the frame, the seat and the belt take it, nothing of its top gets through. dv m/s of the whole machine */
  shaken: { group: 'work', reach: 2, db: -24, usual: 0.8, make(o, sr, r, shelf) {
    const k = clamp((o.dv ?? 0.6) / 1.5, 0.08, 1.2), t = new Take(sr, 1.2, r);
    if (!mixed(t, shelf, 'big_weight', '', { db: 0, speed: 0.85, top: 420 })) weight(t, 0.001, 1500, 1);
    const seat = new Take(sr, 0.9, r); jumble(seat, 0.01, 0.35, { many: 9, size: 0.07, g: 1, held: 46 }); creak(seat, 0.08, 0.3, { f: 340, g: 0.3, rate: 26, rise: 0.85 }); layer(t, seat.out, 0.01, -15);
    return level(t, 10 * Math.log10(k / 0.5));
  } },
};
