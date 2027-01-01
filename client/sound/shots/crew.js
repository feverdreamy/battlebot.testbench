// The crew: how they get about, what their gloves do, and their voices. All of it small: they are heard for hours.
import { Take, clamp } from '../dsp.js';
import { mood, speak } from '../voices.js';
import { lasts, level } from './hands.js';

// what a soft foot wakes in a floor: [knock Hz, how much of it, hiss of the sole Hz, how much]
const FLOOR = {
  concrete: [96, 0.7, 2600, 0.24], wood: [132, 1, 1500, 0.16], steel: [168, 0.9, 2100, 0.2], rubber: [84, 0.8, 900, 0.08],
  grit: [90, 0.7, 3400, 0.7]
};

export const CREW = {
  /** One step of somebody light on soft feet. weight 1 is usual; hurry 0..1 */
  step: { db: -44, usual: 0.2, make(o, sr, r) {
    const [f, k, hiss, h] = FLOOR[o.on] ?? FLOOR.concrete, w = clamp(o.weight ?? 1, 0.4, 2.5), t = new Take(sr, 0.24, r),
      roll = 0.045 - 0.02 * (o.hurry ?? 0);
    t.puff({ at: 0, seconds: 0.035, kind: 'low', f: 420, q: 0.8, gain: 0.5, attack: 0.005 });
    t.ring(0.002, r.vary(f / w ** 0.3, 0.08), 0.9 * k, 0.07, { soft: 0.006, bend: 0.8 });
    t.ring(0.003, r.vary(f * 2.4, 0.08), 0.3 * k, 0.03, { soft: 0.004 });
    t.puff({ at: roll, seconds: r.between(0.05, 0.08), f: r.vary(hiss, 0.15), q: 0.6, gain: h, attack: 0.018, rough: 0.5 });
    if (o.on === 'steel') t.ring(0.003, r.vary(610, 0.06), 0.1, 0.12, { soft: 0.003 });
    return level(t, 3 * Math.log2(w) + 3 * ((o.hurry ?? 0) - 0.2));
  } },

  /** Those who float: cloth and air, no feet. way: how fast, 0..1 */
  rustle: { db: -47, usual: 0.5, make(o, sr, r) {
    const long = lasts(o, 0.5), way = o.way ?? 0.5, t = new Take(sr, long + 0.02, r);
    t.puff({ at: 0, seconds: long, f: 900 + 700 * way, to: 700 + 1100 * way, q: 0.7, gain: 0.5, attack: long * 0.45, curve: 1.6,
      rough: 0.35 });
    t.puff({ at: long * r.between(0.1, 0.4), seconds: long * 0.4, f: 4200, q: 0.7, gain: 0.13, attack: long * 0.15, rough: 0.7 });
    return level(t, 5 * (way - 0.5));
  } },

  /** A hop and the landing */
  hop: { db: -42, usual: 0.4, make(o, sr, r) {
    const t = new Take(sr, 0.55, r), up = r.between(0.2, 0.26);
    t.puff({ at: 0, seconds: 0.09, f: 1300, to: 2100, q: 0.8, gain: 0.18, attack: 0.03 });
    t.ring(0, r.vary(150, 0.08), 0.35, 0.08, { bend: 1.7, soft: 0.012 });
    t.ring(up, r.vary(118, 0.08), 1, 0.1, { bend: 0.7, soft: 0.005 });
    t.ring(up, r.vary(265, 0.08), 0.35, 0.05, { soft: 0.004 });
    t.puff({ at: up, seconds: 0.05, kind: 'low', f: 900, q: 0.7, gain: 0.4, attack: 0.004 });
    return t;
  } },

  /** Somebody who slides along the floor */
  slither: {
    db: -45, usual: 0.6,
    make(o, sr, r) {
      const long = lasts(o, 0.6), t = new Take(sr, long + 0.02, r);
      t.puff({ at: 0, seconds: long, f: 1500, to: 1100, q: 0.6, gain: 0.5, attack: long * 0.4, rough: 0.6 });
      t.puff({ at: 0, seconds: long, kind: 'low', f: 260, q: 0.8, gain: 0.35, attack: long * 0.4, rough: 0.5 });
      return t;
    }
  },

  /** Two gloves: a pat, a clap (claps: how many), a high five */
  pat: { db: -40, usual: 0.1, make(o, sr, r) { const t = new Take(sr, 0.16, r); glove(t, 0.002, 1, o.hard ?? 0.4); return t; } },
  clap: { db: -36, usual: 1.4, make(o, sr, r) {
    const n = o.claps ?? 5, gap = lasts(o, 0.21 * n) / n, t = new Take(sr, gap * n + 0.2, r);
    for (let k = 0; k < n; k++) glove(t, 0.004 + gap * (k + 0.1 * r()), r.between(0.6, 1) * (1 - (0.3 * k) / n), 0.8);
    return t;
  } },
  highfive: {
    db: -34, usual: 0.2, make(o, sr, r) { const t = new Take(sr, 0.25, r); glove(t, 0.002, 1, 1.3); glove(t, 0.008, 0.5, 1); return t; }
  },

  /**
   * A voice. who: a name (the same name always has the same voice), look: { body, material, manner, mouth, size, tall } as the crew has it
   * text: what they write, murmured; or mood: 'pleased' | 'puzzled' | 'startled' | 'greet' | 'bye' | 'effort' | 'proud' | 'sad' | 'think' |
   * 'laugh' | 'yes' | 'no'
   */
  voice: { db: -37, usual: 0.8, make(o, sr, r) {
    const said = o.text ? speak(o, o.text, sr, r) : mood(o, o.mood ?? 'yes', sr, r),
      t = new Take(sr, Math.max(0.05, said.length / sr + 0.01), r);
    t.add(said);
    const loud = { startled: 4, laugh: 2, greet: 2, pleased: 1, proud: 2, think: -4, effort: -2, sad: -3 }[o.mood] ?? 0;
    return level(t, loud);
  } },
};

// cotton on cotton: a soft low knock with some air pressed out of it
function glove(t, at, g, hard) {
  const { r } = t;
  t.puff({ at, seconds: 0.045, f: r.vary(700 + 500 * hard, 0.12), q: 0.8, gain: g, attack: 0.0015, curve: 3 });
  t.puff({ at, seconds: 0.012, f: 2600, q: 0.6, gain: 0.35 * g * hard, attack: 0.0005 });
  t.ring(at, r.vary(230, 0.1), 0.55 * g, 0.045, { soft: 0.002, bend: 0.85 });
}
