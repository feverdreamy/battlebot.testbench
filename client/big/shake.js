// How the ground moves when something heavy comes down or hits a wall, and what a person with a camera who stands on it feels.
// The numbers are those of falling weights of 1 to 40 t (Mayne 1985). Nothing in here is there for the effect.
//
//   groundSpeed(E, D) → mm/s           E: joules that went into floor or wall, D: metres away
//   felt(E, D, kg) → { v, degrees, seconds, hz, late }       null when nobody would feel it
//   new Shake(events, kg)   .at(t, eye, out) → out           out.x up and down, out.y sideways, out.z about the line of sight (rad)
//                           .speed(t, at) → mm/s             how fast the ground moves at a place, for chains, lamps and water
export const FELT = 0.3, MOST = 0.8, RUNS = 200;             // mm/s, degrees, m/s

export const groundSpeed = (E, D) => (E > 0 ? 70 * (Math.sqrt(E / 9810) / Math.max(D, 1)) ** 1.4 : 0);
export const beat = (kg) => 18 * (13.6 / kg) ** 0.17;
export const fades = (kg) => Math.min(0.42, 0.15 * (kg / 13.6) ** 0.2);

export function felt(E, D, kg) {
  const v = groundSpeed(E, D); if (v < FELT) return null;
  return { v, degrees: Math.min(MOST, 0.12 * Math.log2(v / FELT)), seconds: fades(kg), hz: beat(kg), late: D / RUNS };
}

/** Joules that a blow handed to the ground: only what the floor or a wall took. */
export const intoGround = (e) => (e.e === 'hit' && (e.floor || e.how === 'floor' || e.how === 'wall') ? e.J ?? 0 : 0);

export class Shake {
  constructor(masses = [1800, 1800]) { this.masses = masses; this.blows = []; }
  learn(events) {
    for (const e of events) { const E = intoGround(e); if (E > 1 && e.at && !this.blows.some((b) => b.e === e)) this.blows.push({ e, t: e.t, E, at: e.at, kg: this.masses[e.on ?? 0] ?? 1800 }); }
    this.blows.sort((a, b) => a.t - b.t);
  }

  at(t, eye, out, still = 0) {
    out.x = out.y = out.z = 0; if (still >= 1) return out;
    for (const b of this.blows) {
      if (b.t > t) break; if (t - b.t > 3) continue;
      const D = Math.hypot(eye.x - b.at[0], eye.y - b.at[1], eye.z - b.at[2]), f = felt(b.E, D, b.kg); if (!f) continue;
      const s = t - b.t - f.late; if (s <= 0) continue;
      const a = (f.degrees * Math.PI) / 180 * Math.exp(-s / f.seconds) * (1 - still), w = 2 * Math.PI * f.hz * s, seed = (b.t * 7.31) % 1 * 6.283;
      out.x += a * Math.sin(w); out.y += 0.38 * a * Math.sin(0.83 * w + 0.4 * Math.sin(seed)); out.z += 0.22 * a * Math.sin(0.71 * w);
    }
    return out;
  }

  speed(t, x, y) {
    let most = 0;
    for (const b of this.blows) { if (b.t > t) break; if (t - b.t > 2.5) continue; const D = Math.hypot(x - b.at[0], y - b.at[1]), s = t - b.t - D / RUNS; if (s > 0) most = Math.max(most, groundSpeed(b.E, D) * Math.exp(-s / (2.4 * fades(b.kg)))); }
    return most;
  }
}
