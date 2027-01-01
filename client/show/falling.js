// Two tonnes go over: the lens lies on the floor where the head of it is going to land, a little beside, and the fall comes down towards it and fills the picture.
//
//   yield* comesDown(close, f, t0, t1, { avoid })   → { from, path, q } or null: the box has no room there, or the other one stands in between. A little at a time
//        close: show/close.js, it knows what is free. f: { side, t0, t, t1 } of track.falls. avoid: [x, y, z] of a lens that has shown the same fall already
// Its face is worth more than its back: there sits who goes down with it. Used live (Close.fall) and for the replay (show/replay.js).
import { STEP, clamp } from './track.js';

const { hypot, atan2, atan, cos, sin, max, min, abs, PI } = Math, DEG = PI / 180, wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI)), smooth = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const ASIDE = [0.3, -0.3, 0.55, -0.55, 0.8, -0.8, 1.1, -1.1, 1.4, -1.4, 0.08], AWAY = [1.9, 2.3, 2.7, 3.2, 3.9], HIGH = [0.3, 0.5, 0.8];

// the head of a machine is the fifth of its corners that was highest when it still stood
function crown(track, side, t) {
  const m = track.at(side, t), n = m.n, z = Array.from({ length: n }, (_, k) => m.p[k * 3 + 2]), line = [...z].sort((a, b) => b - a)[Math.floor(n / 5)] ?? 0, mine = z.flatMap((x, k) => (x >= line ? [k] : []));
  return (at) => { const q = track.sample(side, Math.round(at / STEP)); if (q.n !== n) return [q.mid[0], q.mid[1], q.mid[2]]; const s = [0, 0, 0]; for (const k of mine) for (let c = 0; c < 3; c++) s[c] += q.p[k * 3 + c] / mine.length; return s; };
}

export function * comesDown(close, f, t0, t1, { avoid = null } = {}) {
  const { track } = close, { side } = f, up = Math.max(0, f.t0 - 0.1), head = crown(track, side, up), stood = track.at(side, up), foot = [stood.mid[0], stood.mid[1]], down = head(f.t1), way = atan2(down[1] - foot[1], down[0] - foot[0]), reach = hypot(down[0] - foot[0], down[1] - foot[1]); if (reach < 0.5) return null;
  for (let k = Math.floor(t0 / STEP) - 1; k < t1 / STEP + 12; k++) { if (k * STEP < track.known) track.sample(side, k); if (k % 6 === 0) yield; }      // where it is, once every STEP: kept there, and also asked for by whoever shows it again
  const tall = stood.hi[2] - stood.lo[2], aim = close.path(t0, t1, (t) => { const h = head(t), m = track.sample(side, Math.round(t / STEP)).mid, k = 0.42 - 0.1 * smooth(t, f.t, f.t1); return [m[0] + (h[0] - m[0]) * k, m[1] + (h[1] - m[1]) * k, min(m[2] + (h[2] - m[2]) * 0.1, tall * 0.54) - 0.12 * tall * smooth(t, f.t0, f.t)]; }, 0.2), face = close.facing(side, up), other = track.pair ? track.at(1 - side, f.t).mid : null; let best = null;
  for (const r of AWAY) for (const a of ASIDE) for (const z of HIGH) {
    const from = [down[0] + cos(way + a) * r, down[1] + sin(way + a) * r, z]; if (!close.inBox(from) || !close.free(from, t0, t1, 0.5)) continue;
    const far = hypot(stood.mid[0] - from[0], stood.mid[1] - from[1]), whole = (atan((stood.hi[2] - z) / far) - atan(-z / far)) / DEG, fov = clamp(whole * 1.2, 40, 62), p = aim.at(f.t1 - 0.3), dir = atan2(p[1] - from[1], p[0] - from[0]);
    let q = 1.6 * (1 - smooth(abs(a), 0.5, 1.5)) + 1.0 * (1 - smooth(r, 2.2, 3.9)) + 0.9 * smooth(cos(atan2(from[1] - down[1], from[0] - down[0]) - face), -0.3, 0.7) - 1.5 * smooth(whole * 1.1, 62, 80);
    if (other) { const b = abs(wrap(atan2(other[1] - from[1], other[0] - from[0]) - dir)); q += 0.9 * (1 - smooth(b, 0.3, 0.75)) * (hypot(other[0] - from[0], other[1] - from[1]) > r ? 1 : 0); }      // whoever did it stands behind
    if (avoid) q -= 1.5 * (1 - smooth(abs(wrap(atan2(from[1] - p[1], from[0] - p[0]) - atan2(avoid[1] - p[1], avoid[0] - p[0]))), 0.35, 0.9)); q += 0.4 * close.left(from, f.t); if (z === HIGH[2]) q -= 0.2;
    for (const t of [f.t0, f.t - 0.15, f.t + 0.25, f.t1]) if (!best || q > best.q) q -= 1.1 * track.covered(from, side, t); yield;      // the dear question last, and only for who could still be the best
    if (!best || q > best.q) best = { q, from, fov };
  }
  if (!best) return null; const { from, fov } = best;
  return { ...best, path: close.lens(t0, { at: () => from }, aim, () => fov) };
}
