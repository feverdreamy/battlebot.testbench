// Who turns and zooms the camera once it stands somewhere. He has seen the fight before: the lens opens before the two fly apart, and it does not chase them.
//
//   const path = followed(track, shot, { aspect, area, style, until })      the way of the lens through one shot, worked out at once (about 1 ms for 8 s)
//   path.at(t, out)      → out.from, out.to [x, y, z], out.fov (degrees, height of the picture), out.focus (m)
//   path.until           up to here it is worked out
//
// The rule behind it: the lens moves as little as it can. For every moment there is a range of directions in which everybody is in the free part of the picture,
// and a blow in the middle of it. The path is a lazy line near the middle of these ranges that never leaves them.
import { STEP, clamp } from './track.js';

const DEG = Math.PI / 180, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const ROOM = 1.10, FLIGHT = 0.8, _q = [0, 0, 0];            // air round the machines; s that a part is followed after it came off

export function followed(track, shot, { aspect, area, style, until, push = 0.02, room = ROOM, least = null }) {
  const a0 = Math.floor(shot.t0 / STEP), a1 = Math.max(a0 + 2, Math.ceil(until / STEP)), n = a1 - a0 + 1, [cx, cy, cz] = shot.from, big = style.clear > 1;
  const az0 = new Float64Array(n), az1 = new Float64Array(n), el0 = new Float64Array(n), el1 = new Float64Array(n), need = new Float64Array(n), far = new Float64Array(n), front = [];
  const wx = Math.max(-area.x0, 0.1), wX = Math.max(area.x1, 0.1), wy = Math.max(-area.y0, 0.1), wY = Math.max(area.y1, 0.1), sides = shot.who === 'both' || shot.who === 'part' ? track.machines.map((m, k) => k) : [shot.who], thing = shot.thing ? [0, 0, 0] : null; let ref = null;
  const lowest = Math.tan((least ?? style.lens[0] * 0.55) * DEG / 2), widest = Math.tan(((shot.tier === 'stare' ? style.first * 1.04 : style.wide * (big ? 1.1 : 1.18)) * DEG) / 2);
  const flying = shot.who === 'both' ? track.losses.filter((l) => l.body && l.items?.length && l.t > shot.t0 - FLIGHT && l.t < until) : [];
  for (let i = 0; i < n; i++) {
    let u0 = 9, u1 = -9, v0 = 9, v1 = -9, deep = 0, many = 0; const take = (x, y, z) => { const dx = x - cx, dy = y - cy, dz = z - cz, l = Math.hypot(dx, dy); ref ??= Math.atan2(dy, dx); const a = ref + wrap(Math.atan2(dy, dx) - ref), e = Math.atan2(dz, l); if (a < u0) u0 = a; if (a > u1) u1 = a; if (e < v0) v0 = e; if (e > v1) v1 = e; deep += Math.hypot(l, dz); many++; };
    if (thing) { track.where(shot.on, shot.thing, (a0 + i) * STEP, thing); const r = 0.22 * track.scale; for (let k = 0; k < 8; k++) take(thing[0] + (k & 1 ? r : -r), thing[1] + (k & 2 ? r : -r), Math.max(0, k & 4 ? thing[2] + r * 1.6 : thing[2] - 0.05)); }
    else {
      // whoever goes over has the lens to itself while it falls: it does not open for the other one, and what falls stays large
      const goes = shot.who === 'both' ? track.fallAt?.((a0 + i) * STEP, 0.6, 0.5) : null; let least = 1e9; for (const s of goes ? [goes.side] : sides) { const m = track.sample(s, a0 + i), d = Math.hypot(m.mid[0] - cx, m.mid[1] - cy) - m.r, all = [u0, u1, v0, v1]; u0 = v0 = 9; u1 = v1 = -9; for (let k = 0; k < m.n; k++) take(m.p[k * 3], m.p[k * 3 + 1], m.p[k * 3 + 2]); if (d < least) { least = d; front[i] = [u0, u1, v0, v1]; } u0 = Math.min(u0, all[0]); u1 = Math.max(u1, all[1]); v0 = Math.min(v0, all[2]); v1 = Math.max(v1, all[3]); }
    }
    // whoever drives it, seen over the shoulder
    if (shot.eye) { const r = 0.24 * (big ? 1.3 : track.scale), [x, y, z, hx, hy] = shot.eye, a = Math.atan2(y - cy, x - cx); for (const w of [0, 1]) for (const k of [-1, 1]) for (const h of [-1.1, 1.3]) take(x + hx * w - Math.sin(a) * r * k, y + hy * w + Math.cos(a) * r * k, z + r * h); }
    // what has just come off stays in the picture for as long as it flies, when there is room for it
    for (const l of flying) { const t = (a0 + i) * STEP; if (t < l.t || t > l.t + FLIGHT) continue; const [x, y, z] = track.where(l.side, l.items[0], t, _q), dx = x - cx, dy = y - cy, a = ref + wrap(Math.atan2(dy, dx) - ref), e = Math.atan2(z - cz, Math.hypot(dx, dy)); if (Math.max((2 * Math.tan(Math.min(1.4, (Math.max(u1, a) - Math.min(u0, a)) / 2))) / ((wx + wX) * aspect), (2 * Math.tan(Math.min(1.4, (Math.max(v1, e) - Math.min(v0, e)) / 2))) / (wy + wY)) < widest / room) { u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, e); v1 = Math.max(v1, e); } }
    ref = (u0 + u1) / 2; az0[i] = u0; az1[i] = u1; el0[i] = v0; el1[i] = v1; far[i] = deep / Math.max(1, many);
    need[i] = Math.log(clamp(room * Math.max((2 * Math.tan(Math.min(1.4, (u1 - u0) / 2))) / ((wx + wX) * aspect), (2 * Math.tan(Math.min(1.4, (v1 - v0) / 2))) / (wy + wY)), lowest, widest));
  }
  const zoom = calm(widen(need, big ? 60 : 12, big ? 60 : 16), big ? 26 : 11);
  // where the middle of the lens may point
  const lo = new Float64Array(n), hi = new Float64Array(n), lov = new Float64Array(n), hiv = new Float64Array(n), T = zoom.map(Math.exp);
  for (let i = 0; i < n; i++) {
    lo[i] = az1[i] - Math.atan(wx * T[i] * aspect); hi[i] = az0[i] + Math.atan(wX * T[i] * aspect); lov[i] = el1[i] - Math.atan(wY * T[i]); hiv[i] = el0[i] + Math.atan(wy * T[i]);      // az grows to the left of the picture
    // both do not go in: the nearer one whole, and as much of the other as there is room for
    const f = front[i]; if (f && sides.length > 1) { if (lo[i] > hi[i]) lo[i] = hi[i] = between((lo[i] + hi[i]) / 2, f[1] - Math.atan(wx * T[i] * aspect), f[0] + Math.atan(wX * T[i] * aspect)); if (lov[i] > hiv[i]) lov[i] = hiv[i] = between((lov[i] + hiv[i]) / 2, f[3] - Math.atan(wY * T[i]), f[2] + Math.atan(wy * T[i])); }
  }
  for (let k = track.from(shot.t0 - 0.2); k < track.blows.length && track.blows[k].t < until + 0.2; k++) {
    const b = track.blows[k]; if (b.J < track.solid * 0.25 || (shot.who !== 'both' && b.on !== shot.who && b.by !== shot.who)) continue; const i = clamp(Math.round(b.t / STEP) - a0, 0, n - 1), dx = b.at[0] - cx, dy = b.at[1] - cy, a = ref == null ? 0 : az0[i] + wrap(Math.atan2(dy, dx) - az0[i]), e = Math.atan2(b.at[2] - cz, Math.hypot(dx, dy));
    for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 5); j++) { narrow(lo, hi, j, a - Math.atan(0.5 * wx * T[j] * aspect), a + Math.atan(0.5 * wX * T[j] * aspect)); const air = Math.max(0, hiv[j] - lov[j]) * 0.25; narrow(lov, hiv, j, Math.min(e - Math.atan(0.55 * wY * T[j]), hiv[j] - air), Math.max(e + Math.atan(0.55 * wy * T[j]), lov[j] + air)); }      // up and down only so far that a tall one keeps the air over its head
  }
  const az = lazy(lo, hi), el = lazy(lov, hiv, 0.62), away = calm(far, 8), [x0, y0] = [Math.cos(az[0]), Math.sin(az[0])], creep = big ? push * 2.5 : push * track.scale;
  return {
    shot, until: (a1 - 0.5) * STEP,
    at(t, out) {
      const u = clamp(t / STEP - a0, 0, n - 1), i = Math.min(n - 2, Math.floor(u)), k = u - i, a = az[i] + (az[i + 1] - az[i]) * k, e = el[i] + (el[i + 1] - el[i]) * k, z = zoom[i] + (zoom[i + 1] - zoom[i]) * k, d = away[i] + (away[i + 1] - away[i]) * k, gone = Math.min(9, Math.max(0, t - shot.t0)) * creep;
      out.from[0] = cx + x0 * gone; out.from[1] = cy + y0 * gone; out.from[2] = cz; const c = Math.cos(e) * d; out.to[0] = out.from[0] + Math.cos(a) * c; out.to[1] = out.from[1] + Math.sin(a) * c; out.to[2] = cz + Math.sin(e) * d;
      out.fov = (Math.atan(Math.exp(z)) * 2) / DEG; out.focus = d; return out;
    },
  };
}

const between = (x, a, b) => (a > b ? (a + b) / 2 : clamp(x, a, b));
function narrow(lo, hi, j, a, b) { const l = Math.max(lo[j], Math.min(a, hi[j])), h = Math.min(hi[j], Math.max(b, lo[j])); if (l <= h) { lo[j] = l; hi[j] = h; } }

function widen(x, before, after) {                         // the most that is needed from a little earlier to a little later
  const n = x.length, out = new Float64Array(n); for (let i = 0; i < n; i++) { let m = -99; for (let j = Math.max(0, i - before); j <= Math.min(n - 1, i + after); j++) if (x[j] > m) m = x[j]; out[i] = m; } return out;
}
function calm(x, s) {                                      // three plain averages, one after the other: nearly a bell curve
  let a = Float64Array.from(x); const n = a.length, r = Math.max(1, Math.round(s * 0.85));
  for (let pass = 0; pass < 3; pass++) { const b = new Float64Array(n); let sum = 0; const get = (i) => a[clamp(i, 0, n - 1)]; for (let j = -r; j <= r; j++) sum += get(j); for (let i = 0; i < n; i++) { b[i] = sum / (2 * r + 1); sum += get(i + r + 1) - get(i - r); } a = b; } return a;
}
// the middle of the range (where: 0 … 1), calmly, and never outside it. Up and down a little above it: they stand low in the picture, and what flies has room
function lazy(lo, hi, where = 0.5) {
  const n = lo.length, mid = new Float64Array(n); for (let i = 0; i < n; i++) { if (lo[i] > hi[i]) lo[i] = hi[i] = (lo[i] + hi[i]) / 2; mid[i] = lo[i] + (hi[i] - lo[i]) * where; }
  const goal = calm(mid, 16), x = goal.map((v, i) => clamp(v, lo[i], hi[i]));
  for (const s of [12, 6, 3, 1]) for (let round = 0; round < 6; round++) for (let i = 0; i < n; i++) { const a = x[Math.max(0, i - s)], b = x[Math.min(n - 1, i + s)]; x[i] = clamp(0.44 * (a + b) + 0.12 * goal[i], lo[i], hi[i]); }
  return calm(x, 2);
}
