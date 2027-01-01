// Blows between machines, from a 13 kg robot to a car. The same arithmetic makes both: what changes with size is how long the touch lasts,
// how low and how long the parts ring, how deep the ground answers, and how much falls down afterwards, and when.
import { Take, clamp } from '../dsp.js';
import { STUFF, blowLoud, bodyOf, hardness, struck, stuffOf, thud, touch, wreckLoud } from '../matter.js';
import * as old from '../../box/noises.js';
import { layered } from '../files.js';
import { creak, jumble, level } from './hands.js';

/** The weight behind it: how deep, how long. whole: kg of the machine */
export function weight(t, at, whole, g) {
  const s = (13 / whole) ** 0.24, long = 0.15 * (whole / 13) ** 0.24;
  t.thump({ at, from: Math.max(74, 240 * s), to: Math.max(36, 66 * s), fall: 30 * s, seconds: long * 2, gain: 0.5 * g,
    drive: 1.4 + 1.2 * (1 - s), attack: 0.0012 / s });
  // what a small speaker still has of it
  if (whole > 200) t.thump({ at: at + 0.012, from: 120, to: 58, fall: 9, seconds: long * 1.3, gain: 0.34 * g, drive: 2.6, attack: 0.008 });
}

/** Metal giving way: many small breaks, dense at first. whole: kg, seconds, g */
export function tear(t, at, seconds, whole, g, { lo = 260, hi = 4200, many = 170 } = {}) {
  const { r } = t, s = (13 / whole) ** 0.2;
  for (let n = 0; n < many; n++) {
    const u = r() ** 1.7;
    t.ring(at + u * seconds, r.between(lo, hi) * s * (1 - 0.35 * u), g * 0.32 * r.between(0.2, 1) * (1 - u) ** 1.3,
      r.between(0.004, 0.04) / s);
  }
  t.puff({ at, seconds, f: 1500 * s, to: 700 * s, q: 0.5, gain: 0.5 * g, attack: 0.002 / s, rough: 0.85 });
}

/**
 * What comes down afterwards. The higher it was thrown the later: bolts and chips from a small one, brackets, lamps and trim from a big one
 */
export function rain(t, at, whole, amount, g, { of = 'steel', glass = 0 } = {}) {
  const { r, sr } = t, big = clamp(Math.log2(whole / 13) / 7), n = Math.round((3 + 16 * big) * amount), room = t.seconds;
  for (let k = 0; k < n; k++) {
    let when = at + r.between(0.22, 0.55 + 1.1 * big) * (1 + r()), hop = r.between(0.12, 0.3) * (1 + 0.6 * big),
      loud = g * r.between(0.15, 0.7) ** 1.3;
    const size = r.between(0.02, 0.05) * (1 + 5 * big * r() ** 2),
      body = bodyOf({ material: r() < 0.25 ? 'plastic' : of, size, shape: r.pick(['bar', 'plate', 'disc']) });
    while (loud > 0.02 && when < room - 0.3) {
      t.add(struck(sr, r, body, { held: 8, blow: 0.0001 + 0.0002 * big, count: 14, seconds: 0.5, click: 0.2 }), when, loud);
      if (size > 0.09) thud(t, when, 'yard', 0.002, loud * 0.8);
      when += hop;
      hop *= 0.55;
      loud *= 0.45;
    }
  }
  if (glass) shower(t, at + 0.3, 0.9, glass * g);
}

// little cubes of glass: a crowd of very short high notes, thinning out
function shower(t, at, seconds, g) {
  const { r } = t, n = Math.min(320, Math.round(360 * seconds));
  for (let k = 0; k < n; k++) {
    const u = r() ** 1.5; t.ring(at + u * seconds, r.between(3300, 11500), g * 0.2 * r() ** 2.5 * (1 - 0.7 * u), r.between(0.004, 0.03));
  }
}

const classic = (db, usual, make) => ({ db, usual, make: (o, sr) => ({ out: make(sr) }) });

export const FIGHT = {
  /**
   * One blow. energy: J · whole: kg of the machine that was struck · material, mass, size: of the part that was struck · by, byMass,
   * bySize: of
   * what struck it · how: 'blade' (default), 'ram', 'wall', 'floor' · on: 'floor' (the box) or 'yard'
   * touch: how it is called on the tape ('bite', 'pierce', 'slam', …) · short: 0..1, one of many that follow closely: little weight, no
   * debris
   */
  hit: { db: -16, usual: 0.8, urgent: true, make(o, sr, r, shelf) {
    const whole = o.whole ?? 13, energy = Math.max(1, o.energy ?? 120), k = hardness(energy, whole), big = clamp(Math.log2(whole / 13) / 7);
    const share = o.mass ?? whole * 0.05,
      body = bodyOf({ material: o.material ?? 'steel', size: o.size ?? clamp(0.2 * (whole / 13) ** 0.33, 0.05, 1.6), mass: share }),
      tool = o.by && o.by !== 'floor' ? bodyOf({ material: o.by, size: o.bySize ?? 0.18 * (whole / 13) ** 0.33, mass: o.byMass ?? share })
        : null;
    const v = clamp(Math.sqrt((2 * energy) / Math.max(0.1, Math.min(share * 3, whole))), 0.4, 60),
      floor = o.how === 'floor' || o.how === 'wall' || !tool, ram = o.how === 'ram';
    // a small hard tooth touches for a tenth of a millisecond; two frames of a ton each give way for a good part of a tenth of a second
    const meet = Math.min(share, o.byMass ?? share, 60),
      blow = touch({ mass: meet, radius: ram ? 0.06 : 0.008 + 0.03 * big, v, a: body.of, b: tool?.of ?? 'steel' }) * (1 + 2.5 * big * k)
        * (ram ? 2 : 1),
      top = 2400 + 15000 * k, held = 12 + 14 * (1 - k);
    // its layers, each on a take of its own when recordings carry the others. ring: false when one of them rings already
    const parts = {
      crack(t, { ring = true } = {}) {
        const seconds = ring ? 2.4 : 0.06;
        t.add(struck(sr, r, body, { held, blow, count: 44, seconds, click: 0.55 * (1 - big * 0.6), top }), 0, 1.7);
        if (tool) t.add(struck(sr, r, tool, { held: 9, blow, count: 30, seconds, click: 0.3, top }), 0.0004, 1.2);
      },
      ring(t) { t.add(struck(sr, r, body, { held, blow, count: 44, seconds: 2.4, click: 0, top })); },
      frame(t) {
        const of =
          bodyOf({ material: big > 0.5 ? 'steel' : 'aluminium', size: clamp(0.42 * (whole / 13) ** 0.36, 0.2, 3.4), shape: 'tube' });
        t.add(struck(sr, r, of, { held: 16, blow: blow * 2.2, count: 20, seconds: 1.6, click: 0 }), 0.0012, 0.5 + 0.6 * k + 0.4 * big);
      },
      weight(t) { if (k > 0.22) weight(t, 0.0006, whole, (0.15 + 0.6 * k + 0.7 * big) * (ram ? 1.4 : 1) * (1 - 0.75 * (o.short ?? 0))); },
      floor(t) {
        thud(t, floor ? 0 : 0.012, o.on ?? (big > 0.5 ? 'yard' : 'floor'), 0.0012 * (1 + 5 * big), (floor ? 1.3 : 0.5 * k) * (0.6 + k));
      },
      tear(t) { tear(t, 0.001, 0.12 + 0.24 * k * (1 + big), whole, 0.75 * Math.max(0.1, k - 0.3)); },
      crumple(t) { crumple(t, 0.001, 0.08 + 0.3 * k, 1, 1.1 * k); },
      debris(t) { rain(t, 0, whole, Math.max(0.2, k - 0.55) * 2.2, 0.5, { of: body.of }); },
      glass(t) { shower(t, 0, 0.6, 1); },
    };
    const loud = blowLoud(k, whole, floor), own = shelf && layered(o, sr, r, shelf, parts);
    if (own) return level(own, loud);
    const t = new Take(sr, 0.9 + 1.1 * k + 2.2 * big * k + 0.4 * big, r);
    parts.crack(t); parts.frame(t); parts.weight(t);
    if (floor || k > 0.55) parts.floor(t);
    if (k > 0.45 && !floor) parts.tear(t);
    if (big > 0.45 && k > 0.35) parts.crumple(t);
    if (k > 0.62 && !(o.short > 0.2)) parts.debris(t);
    return level(t, loud);
  } },

  /**
   * A big wreck of a blow: sheet metal folds, the frame groans, glass goes, and for seconds after things come down. energy J, whole kg,
   * glass 0..1, sheet 0..1
   */
  crash: { db: -8, usual: 3, slow: true, make(o, sr, r, shelf) {
    const whole = o.whole ?? 1800, energy = o.energy ?? 25000, k = hardness(energy, whole), sheet = o.sheet ?? 1, long = 0.13 + 0.3 * k;
    const beam = { shape: 'bar', of: 'steel', size: [2.8, 0.11, 0.006] }, own = shelf && layered({ ...o, whole, energy }, sr, r, shelf, {
      crack(t) { t.puff({ at: 0, seconds: 0.03, f: 1900, q: 0.4, gain: 3, attack: 0.0015 }); tear(t, 0.001, 0.2, whole, 0.4); },
      ring(t) { t.add(struck(sr, r, beam, { held: 9, blow: 0.0012, count: 30, seconds: 2, click: 0.2 })); },
      weight(t) { weight(t, 0.001, whole, 1.1); }, floor(t) { thud(t, 0.004, 'yard', 0.004, 1); },
      crumple(t) { crumple(t, 0.002, long, 1, 1.8); }, glass(t) { shower(t, 0, 0.5, 1); },
      debris(t) { rain(t, 0, whole, 0.6 + 1.2 * k, 1); },
    });
    const loud = wreckLoud(k); if (own) return level(own, loud);
    const t = new Take(sr, 2.6 + 1.8 * k, r);
    weight(t, 0.001, whole, 1.1);
    thud(t, 0.004, 'yard', 0.004, 1);
    t.puff({ at: 0, seconds: 0.03, f: 1900, q: 0.4, gain: 3, attack: 0.0015 });
    crumple(t, 0.002, long, sheet, 1.8);
    for (const [at, g] of [[0.002, 0.7], [long * 0.6, 0.4]])
      t.add(struck(sr, r, beam, { held: 9, blow: 0.0012, count: 30, seconds: 2, click: 0.2 }), at, g * (0.5 + 0.5 * k));
    creak(t, long * 0.8, 0.5 + 0.7 * k, { f: 170, g: 0.55 * k, rate: 17, rise: 0.7 });
    if (o.glass ?? 0.6) {
      t.puff({ at: long * 0.45, seconds: 0.05, f: 5200, q: 0.5, gain: 0.7 * (o.glass ?? 0.6), attack: 0.0006 });
      shower(t, long * 0.45, 0.5, 0.9 * (o.glass ?? 0.6));
    }
    // it comes back down on its springs
    const settle = 0.34 + 0.25 * k;
    weight(t, settle, whole * 0.6, 0.42 * (0.5 + k));
    jumble(t, settle, 0.35, { many: 16, size: 0.16, g: 0.3, held: 26 });
    rain(t, 0.05, whole, 0.6 + 1.2 * k, 0.42, { glass: 0.7 * (o.glass ?? 0.6) });
    return level(t, loud);
  } },

  /** Only the sheet metal: a panel that is folded, pressed or torn. seconds, force */
  crumple: {
    db: -22, usual: 0.7,
    make(o, sr, r) {
      const long = lasting(o, 0.7), t = new Take(sr, long + 0.5, r);
      crumple(t, 0, long, 1, 1);
      return level(t, 10 * ((o.force ?? 0.6) - 0.6));
    }
  },
  /** A window. size: m */
  glass: { db: -21, usual: 1.4, make(o, sr, r) {
    const t = new Take(sr, 1.7, r), size = o.size ?? 0.8;
    t.puff({ at: 0, seconds: 0.035, f: 4300, q: 0.4, gain: 1, attack: 0.0003 });
    t.add(struck(sr, r, { shape: 'plate', of: 'glass', size: [size, size * 0.6, 0.004] },
      { held: 30, blow: 0.0002, count: 40, seconds: 0.4, click: 0.5 }),
      0, 0.8);
    shower(t, 0.004, 0.35, 1.1);
    shower(t, 0.3, 0.8, 0.8);
    for (let k = 0; k < 9; k++)
      t.add(struck(sr, r, { shape: 'plate', of: 'glass', size: [r.between(0.03, 0.12), r.between(0.03, 0.08), 0.004] },
        { held: 6, blow: 0.0001, count: 8, seconds: 0.4 }),
        r.between(0.28, 0.9), r.between(0.05, 0.3));
    return t;
  } },

  /** The dry snap of a bolt, a weld or a shaft that lets go. size mm */
  snap: { db: -19, usual: 0.3, urgent: true, make(o, sr, r) {
    const mm = o.mm ?? 6, t = new Take(sr, 0.7, r);
    t.puff({ at: 0, seconds: 0.006, f: 3400, q: 0.4, gain: 1, attack: 0.0002 });
    for (const f of [1450, 2380, 3900, 6100]) t.ring(0, r.vary((f * 6) / mm, 0.08), r.between(0.3, 0.7), 0.05 + 0.05 * r());
    t.ring(0, r.vary(310, 0.1), 0.5, 0.05);
    t.add(struck(sr, r, bodyOf({ material: 'steel', size: 0.18 }), { held: 24, blow: 0.0002, seconds: 0.5 }), 0.001, 0.5);
    return t;
  } },

  // Those that were there before and are good as they are (box/noises.js)
  horn: classic(-17, 1, (sr) => old.horn(sr, 0.95)), hornEnd: classic(-16, 1.9, (sr) => old.horn(sr, 1.9, 185)),
    beat: classic(-22, 0.26, old.beat),
  zap: {
    ...classic(-20, 0.3, old.zap), urgent: true
  }, gas: { ...classic(-21, 0.55, old.gas), urgent: true }, vent: classic(-22, 2.6, old.vent),
    whip: { ...classic(-18, 0.32, old.whip), urgent: true },
  gears: { ...classic(-19, 0.62, old.strip), urgent: true }, squeal: { ...classic(-24, 0.75, old.squeal), urgent: true },
};

const lasting = (o, usual) => clamp(o.seconds ?? usual / (o.speed ?? 1), 0.05, 20);

/** Sheet metal folding: buckle after buckle, each rings a panel that is a little smaller than before */
export function crumple(t, at, seconds, sheet, g) {
  const { sr, r } = t; if (sheet <= 0) return;
  const panels = [[1.1, 0.8, 0.0009], [0.6, 0.45, 0.0009], [0.3, 0.24, 0.0011]].map((size) => ({ shape: 'panel', of: 'steel', size })),
    n = Math.round(clamp(20 + 34 * seconds, 16, 60));
  for (let k = 0; k < n; k++) {
    const u = clamp(r() ** 1.5), size = u < 0.4 ? 0 : u < 0.75 ? 1 : 2;
    t.add(struck(sr, r, r() < 0.6 ? panels[size] : panels[2],
      { held: 46, blow: r.between(0.0003, 0.0022), count: 24, seconds: 0.3, click: 0.35 }),
      at + u * seconds, g * sheet * 0.8 * r.between(0.25, 1) * (1 - 0.6 * u));
  }
  t.puff({ at, seconds: seconds * 1.1, f: 620, to: 420, q: 0.45, gain: 1.5 * g * sheet, attack: 0.003, rough: 0.9, curve: 1.4 });
  t.puff({ at, seconds, f: 2600, to: 1600, q: 0.6, gain: 0.8 * g * sheet, attack: 0.004, rough: 0.95 });
}
export { STUFF, stuffOf };
