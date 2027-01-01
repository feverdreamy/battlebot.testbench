// One-off sounds of the big tools and of the shop: the press brake, doors, trays, a relay, a job that is done.
import { Take, clamp, ease } from '../dsp.js';
import { bodyOf, struck, stuffOf, thud } from '../matter.js';
import { machine } from '../runs.js';
import { clicks, creak, fewer, land, lasts, level, struckBar } from './hands.js';

export const SHOP = {
  /**
   * One fold in the press brake: pedal, pump, the ram comes down, the sheet gives way with small creaks, the pressure goes, the ram goes
   * up.
   * thick: metres of sheet, wide: metres of fold
   */
  bend: { db: -27, usual: 3, make(o, sr, r) {
    const long = lasts(o, 3), t = new Take(sr, long + 0.4, r), thick = clamp((o.thick ?? 0.003) / 0.003, 0.3, 4),
      of = stuffOf(o.material, 'aluminium');
    const down = long * 0.3, press = long * 0.32, up = down + press + long * 0.05, sheet = bodyOf({ material: of, size: o.size ?? 0.3 });
    clicks(t, [0.004, 0.03], { f: 1500, g: 0.35, last: 0.012, low: 330, lowGain: 1 });
    t.machine(machine('pump', sr, r, { size: 1.6 }), (s) => ({
      on: s < long ? 1 : 0, flow: s < down ? 0.9 * ease(s / 0.15) : s < up ? 0.3 : s < long - 0.15 ? 0.8 : 0,
      push: s < down ? 0.15 : s < down + press ? 0.35 + 0.6 * ((s - down) / press) : 0.1,
    }), { at: 0.04, gain: 8 });
    thud(t, down, 'steel', 0.004, 0.55); t.add(struck(sr, r, sheet, { held: 'vise', blow: 0.0009, count: 20, seconds: 0.3 }), down, 0.35);
    creak(t, down + 0.05, press * 0.95, { f: 430 / thick ** 0.35, g: 0.42 * thick ** 0.3, rate: 24, rise: 1.4 });
    if (/hard|titan|carbon/.test(of)) clicks(t, [down + press * 0.8], { f: 1900, g: 0.8, last: 0.02, low: 380 });
    t.puff({ at: up, seconds: 0.3, f: 2600, to: 1200, q: 0.6, gain: 0.28, attack: 0.004 });
    thud(t, long - 0.12, 'steel', 0.003, 0.7); clicks(t, [long - 0.12], { f: 1300, g: 0.25, last: 0.02, low: 350 });
    return level(t, 3 * Math.log2(thick) * 0.6);
  } },

  /** The cut-off end falls on the table and on the floor */
  offcut: { db: -28, usual: 0.6, make(o, sr, r) {
    const t = new Take(sr, 1.6, r), body = bodyOf({ material: o.material, size: o.size ?? 0.08, mass: o.mass });
    land(t, 0.002, { body, on: 'steel', force: 0.35, contacts: 2 });
    land(t, 0.36, { body, on: 'concrete', force: 0.9, contacts: 4, held: 12, g: 0.8 });
    return t;
  } },

  /** A big switch: the relay in the box on the wall pulls in and its spring rings */
  relay: { db: -33, usual: 0.2, make(o, sr, r) {
    const t = new Take(sr, 0.35, r); clicks(t, [0.003, 0.012], { f: 1750, g: 0.9, last: 0.016, low: 410, lowGain: 1.2 });
    t.add(struck(sr, r, bodyOf({ material: 'steel', size: 0.32, shape: 'panel' }), { held: 50, blow: 0.0008, count: 20, seconds: 0.2 }),
      0.004, 0.5);
    return t;
  } },

  /** A clamp or a guard snapped shut */
  clamp: { db: -30, usual: 0.2, make(o, sr, r) {
    const t = new Take(sr, 0.5, r); clicks(t, [0.004, 0.055], { f: 1900, g: 0.7, last: 0.018, low: 520, lowGain: 0.8 });
    t.add(struckBar(sr, r, 'steel', 0.14, 0.012, 'rests'), 0.055, 0.5); thud(t, 0.055, o.on ?? 'steel', 0.0015, 0.5); return t;
  } },

  /** A steel door or a cabinet. open: false shuts it */
  door: { db: -29, usual: 0.9, make(o, sr, r) {
    const long = lasts(o, 0.7), t = new Take(sr, long + 0.9, r), panel = { shape: 'panel', of: 'steel', size: [1.7, 0.7, 0.0012] };
    if (o.open !== false) {
      clicks(t, [0.004, 0.05], { f: 1400, g: 0.7, last: 0.02, low: 360, lowGain: 1 });
      creak(t, 0.12, long * 0.7, { f: 480, g: 0.16, rate: 26 });
      t.add(struck(sr, r, panel, { held: 30, blow: 0.006, count: 30, seconds: 0.5 }), 0.05, 0.3);
      return t;
    }
    t.puff({ at: 0, seconds: long, kind: 'low', f: 300, gain: 0.2, attack: long * 0.8 });
    t.add(struck(sr, r, panel, { held: 16, blow: 0.003, count: 40, seconds: 0.8 }), long, 0.9);
    thud(t, long, 'steel', 0.004, 1);
    clicks(t, [long + 0.018], { f: 1500, g: 0.5, last: 0.02, low: 340 });
    return t;
  } },

  /** A flap of welded sparks and slag being knocked off with the pointed hammer */
  chip: { db: -30, usual: 1.2, make(o, sr, r) {
    const n = o.blows ?? fewer(6, o), long = lasts(o, 1.2), t = new Take(sr, long + 0.5, r),
      body = bodyOf({ material: o.material ?? 'steel', size: o.size ?? 0.2 });
    for (let k = 0; k < n; k++) {
      const at = 0.003 + (long * (k + 0.2 * r())) / n;
      t.add(struck(sr, r, body, { held: 34, blow: 0.00012, count: 26, seconds: 0.4, click: 0.6 }), at, r.between(0.5, 1));
      for (let j = 0; j < 4; j++) t.ring(at + r.between(0.02, 0.12), r.between(3500, 8000), 0.12 * r(), 0.01);
    }
    return t;
  } },

  /** Hot steel into water */
  quench: { db: -28, usual: 1.8, make(o, sr, r) {
    const long = lasts(o, 1.8), t = new Take(sr, long + 0.1, r);
    t.puff({ at: 0, seconds: long, f: 3800, to: 1700, q: 0.5, gain: 0.8, attack: 0.03, curve: 1.8, rough: 0.5 });
    t.puff({ at: 0, seconds: long * 0.7, f: 420, q: 0.9, gain: 0.5, attack: 0.02, rough: 0.9 });
    for (let k = 0; k < 70; k++) {
      const at = r() ** 1.4 * long * 0.95;
      t.ring(at, r.between(260, 1300), 0.25 * r() * (1 - at / long), r.between(0.01, 0.04), { bend: 1.5, soft: 0.002 });
    }
    return t;
  } },

  /** The bell of a machine that is ready: one dry note on a small steel cup */
  done: { db: -36, usual: 0.6, make(o, sr, r) {
    const t = new Take(sr, 1.1, r);
    for (const [f, g, last] of [[1318, 1, 0.8], [1322, 0.6, 0.7], [3640, 0.22, 0.25], [6930, 0.08, 0.1]])
      t.ring(0.002, f, g, last, { soft: 0.002 });
    return t;
  } },
};
