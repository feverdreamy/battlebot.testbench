// More triangles where metal has bent, and none where it stayed flat. Creases run where they like and not along the triangles, so the
// triangles are cut along them: a fold is a few long strips, not a thousand little squares. Where an edge is cut follows from that edge
// alone, so two triangles that share it always agree and no cracks open. Works in slices: what is coming on the tape is made ready in idle time.
//
//   const job = refine(geometry, table)      geometry as skin.js makes it (no index, metres), table from bend.js tableOf(…, ragged)
//   while (!job.next().done) …               one step is some hundred triangles
//   job.next().value                         a new geometry with `aSide`: which bank of a tear a triangle belongs to
import { BufferAttribute, BufferGeometry } from 'three';
import { SHEET, TUBE } from './bend.js';

const STEP = 30, DEEP = 14, EPS = 0.04, BANK = 6.5;         // BANK: half the width of the strip in which a tear runs (mm)

/** Along which lines a part has to be cut: values of four fields (along, across, and round a tube) at which something begins, peaks or ends. */
export function plan(t) {
  const { axes: [p, q, r], na, nb, at, bt, nodes, lineA, lineB, seamA, seamB, dents, kind } = t, sheet = kind === SHEET;
  const busy = (seams, l) => {
    let high = 0, folds = 1, turn = 0, torn = false; for (const s of seams) { turn = Math.max(turn, Math.hypot(s.bentU, s.bentV)); if (s.high > 0.3) folds = Math.max(folds, s.folds); high = Math.max(high, s.high); torn ||= !!s.torn; }
    const w = l.lean, back = (y) => (Math.abs(w) < 1e-6 ? y : (1 + w - Math.sqrt((1 + w) ** 2 - 4 * w * y)) / (2 * w));      // where the fold y lies when folds are not evenly spaced
    const out = [], on = high > 0.3 || turn > 0.008 || l.even > 0.04, h = l.h;
    // a fold gets its sharp back only where one can see that it is sharp; a gentle bend needs three lines
    if (on) { out.push(-h, h); const H = (2 * h) / folds, sharp = high > 0.09 * H && 0.09 * H > 3.5 ? [0, 0.41, 0.5, 0.59] : [0, 0.5]; if (high > 0.3) { for (let k = 0; k < folds; k++) for (const x of sharp) if (k + x > 0) out.push(-h + 2 * h * back((k + x) / folds)); } else if (turn > 0.2) out.push(-h / 2, 0, h / 2); else out.push(0); }
    if (torn) out.push(-BANK, BANK);
    return { at: out.map((x) => l.edge + x), torn, on, turn, high };
  };
  const A = lineA.map((l, i) => busy(seamA.slice(i * nb, (i + 1) * nb), l)), B = lineB.map((l, j) => busy(Array.from({ length: na }, (_, a) => seamB[a * (nb - 1) + j]), l));
  const levels = [[], [], [], []], caves = [];
  A.forEach((x) => levels[0].push(...x.at)); B.forEach((x) => levels[1].push(...x.at));
  if (A.some((x) => x.torn)) lineB.forEach((l) => levels[1].push(l.edge)); if (B.some((x) => x.torn)) lineA.forEach((l) => levels[0].push(l.edge));
  // where a fold fades along its back it needs corners on the way
  const fades = (count, seams, lo, hi, n, into) => { if (kind !== SHEET || n < 2) return; const step = (hi - lo) / n; for (let k = 0; k + 1 < n; k++) { let most = 0; for (let l = 0; l < count; l++) most = Math.max(most, Math.abs(seams(l, k).high - seams(l, k + 1).high)); if (most > 1.5) for (const x of most > 5 ? [0.5, 1, 1.5] : [0.5, 1.5]) into.push(lo + (k + x) * step); } };
  fades(lineA.length, (l, k) => seamA[l * nb + k], bt[0], bt[nb], nb, levels[1]); fades(lineB.length, (l, k) => seamB[k * (nb - 1) + l], at[0], at[na], na, levels[0]);
  if (kind === TUBE) lineA.forEach((l, i) => { const s = seamA[i * nb]; if (!(A[i].turn > 0.02 || A[i].high > 0.3)) return; const reach = Math.max(0.62 * (s.w1 + s.w2), l.h); caves.push({ lo: l.edge - reach, hi: l.edge + reach }); for (const x of [-1, -0.7, -0.45, -0.22, 0, 0.22, 0.45, 0.7, 1]) levels[0].push(l.edge + x * reach); });
  const s = seamA[0]; if (caves.length) for (const x of [-0.8, -0.5, -0.2, 0.2, 0.5, 0.8]) { levels[2].push(x * s.w1); levels[3].push(x * s.w2); }
  for (const l of levels) l.sort((a, b) => a - b);
  const tight = levels.map((l) => l.filter((x, k) => !k || x - l[k - 1] > 2.5 * EPS));

  const V = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  /** The four fields at a point. */
  const own = (x, y, z, o) => {
    let a = x * p[0] + y * p[1] + z * p[2], b = x * q[0] + y * q[1] + z * q[2];
    if (sheet) {
      const sa = Math.min(1, Math.max(0, (a - at[0]) / (at[na] - at[0]))) * na, sb = Math.min(1, Math.max(0, (b - bt[0]) / (bt[nb] - bt[0]))) * nb, i = Math.min(na - 1, Math.floor(sa)), j = Math.min(nb - 1, Math.floor(sb)), u = sa - i, v = sb - j;
      const n0 = nodes[i * (nb + 1) + j], n1 = nodes[(i + 1) * (nb + 1) + j], n2 = nodes[i * (nb + 1) + j + 1], n3 = nodes[(i + 1) * (nb + 1) + j + 1];
      a += (n0[0] * (1 - u) + n1[0] * u) * (1 - v) + (n2[0] * (1 - u) + n3[0] * u) * v; b += (n0[1] * (1 - u) + n1[1] * u) * (1 - v) + (n2[1] * (1 - u) + n3[1] * u) * v;
    } else if (s) { o[2] = b - s.cu; o[3] = x * V[0] + y * V[1] + z * V[2] - s.cv; }
    o[0] = a; o[1] = b; return o;
  };
  const a0 = [0, 0, 0, 0], a1 = [0, 0, 0, 0], am = [0, 0, 0, 0], spread = sheet ? 0.34 * 2 * Math.max((at[na] - at[0]) / na, (bt[nb] - bt[0]) / nb) : 0;
  const lines = [[lineA, A], [lineB, B]];
  /** Has an edge to be halved first? Near dents, and where a crease bends more than a straight piece can follow. */
  const halve = (x0, y0, z0, x1, y1, z1) => {
    const size = Math.hypot(x1 - x0, y1 - y0, z1 - z0); if (size < 3) return false;
    for (const d of dents) { const mx = (x0 + x1) / 2 - d.at[0], my = (y0 + y1) / 2 - d.at[1], mz = (z0 + z1) / 2 - d.at[2], far = Math.sqrt(mx * mx + my * my + mz * mz); if (far < d.R * 1.12 + size / 2 && size > Math.max(4, 0.36 * d.a, 0.3 * far)) return true; }
    if (!sheet || size < 24) return false;
    own(x0, y0, z0, a0); own(x1, y1, z1, a1); own((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, am);
    for (let k = 0; k < 2; k++) { const bow = Math.abs(am[k] - (a0[k] + a1[k]) / 2); if (bow < 1.2) continue; const lo = Math.min(a0[k], a1[k], am[k]) - bow, hi = Math.max(a0[k], a1[k], am[k]) + bow, [ls, bs] = lines[k]; for (let i = 0; i < ls.length; i++) if ((bs[i].on || bs[i].torn) && lo < ls[i].edge + 1.5 * ls[i].h && hi > ls[i].edge - 1.5 * ls[i].h && bow > 0.4 * ls[i].h) return true; }
    return size > 0.9 * spread && size > 160;
  };
  const any = A.some((x) => x.torn) || B.some((x) => x.torn);
  /** Does a finished piece lie in the strip where a tear runs? */
  const banks = (P) => {
    if (!any) return false; const mid = middle(P);
    for (const [k, ls, bs, edges, of] of [[0, lineA, A, bt, (i, m) => seamA[i * nb + m]], [1, lineB, B, at, (i, m) => seamB[m * (nb - 1) + i]]]) for (let i = 0; i < ls.length; i++) { if (!bs[i].torn || Math.abs(mid[k] - ls[i].edge) > BANK) continue; let m = 0; while (m < edges.length - 2 && mid[1 - k] > edges[m + 1]) m++; if (of(i, m).torn) return true; }
    return false;
  };
  const middle = (P) => { const m = [0, 0]; for (const v of P) { m[0] += v.f[0] / P.length; m[1] += v.f[1] / P.length; } return m; };
  /** Is a piece where the walls of a tube cave in? Only there it is cut along it as well. */
  const caved = (P) => { if (!caves.length) return false; const m = middle(P)[0]; return caves.some((c) => m > c.lo && m < c.hi); };
  /** Beside a cave-in only the edge that is shared with it is cut: the values of field f in between, or null. */
  const shared = (a, b, f) => (caves.some((c) => [c.lo, c.hi].some((x) => Math.abs(a.f[0] - x) < 2 * EPS && Math.abs(b.f[0] - x) < 2 * EPS)) ? tight[f].filter((x) => x > Math.min(a.f[f], b.f[f]) + EPS && x < Math.max(a.f[f], b.f[f]) - EPS) : null);
  /** A line of field f that runs through a piece, from the middle of those that do, or null. */
  const next = (P, f) => {
    const l = tight[f]; if (!l.length) return null; let lo = Infinity, hi = -Infinity; for (const v of P) { if (v.f[f] < lo) lo = v.f[f]; if (v.f[f] > hi) hi = v.f[f]; } lo += EPS; hi -= EPS; if (lo >= hi) return null;
    let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m] <= lo) a = m + 1; else b = m; } if (a >= l.length || l[a] >= hi) return null;
    let e = a; while (e + 1 < l.length && l[e + 1] < hi) e++; return l[(a + e) >> 1];
  };
  return { own, halve, next, banks, caved, shared, bends: tight.some((l) => l.length), levels: tight };
}

export function* refine(geometry, table) {
  const names = Object.keys(geometry.attributes).filter((n) => n !== 'aSide'), from = names.map((n) => geometry.attributes[n]), pos = geometry.attributes.position.array, count = geometry.attributes.position.count;
  const { own, halve, next, banks, caved, shared, bends } = plan(table);
  // every corner that comes out is a mix of the three corners of a triangle of before: which triangle, and two of the three shares
  let room = Math.max(4096, count * 2), whose = new Uint32Array(room), share = new Float32Array(room * 2), side = new Int8Array(room), n = 0, steps = 0, told = 0;
  const grow = () => { room *= 2; const w = new Uint32Array(room), s = new Float32Array(room * 2), d = new Int8Array(room); w.set(whose); s.set(share); d.set(side); whose = w; share = s; side = d; };
  const put = (t, w, way) => { if (n + 3 > room) grow(); for (let k = 0; k < 3; k++) { whose[n] = t; share[2 * n] = w[2 * k]; share[2 * n + 1] = w[2 * k + 1]; side[n++] = way; } };
  const p = new Float64Array(9), x = new Float64Array(9), stack = [], O = [0, 0, 0, 0];
  const where = (a, b, d) => p[d] * a + p[3 + d] * b + p[6 + d] * (1 - a - b);
  const all = (w) => { for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) x[3 * k + d] = where(w[2 * k], w[2 * k + 1], d); };
  // A corner: its two shares, its place, its four fields. Pieces have as many corners as the lines leave them; triangles are made of them at the very end
  const corner = (a, b) => { const v = { a, b, x: where(a, b, 0), y: where(a, b, 1), z: where(a, b, 2), f: [0, 0, 0, 0] }; own(v.x, v.y, v.z, v.f); return v; };
  // where on the edge i → j the field reaches the value. Always walked from the same end, whichever piece asks
  const meet = (i, j, f, value) => {
    if (i.x !== j.x ? i.x > j.x : i.y !== j.y ? i.y > j.y : i.z > j.z) [i, j] = [j, i];
    const at = (u) => own(i.x + (j.x - i.x) * u, i.y + (j.y - i.y) * u, i.z + (j.z - i.z) * u, O)[f] - value;
    let a = 0, b = 1, ya = i.f[f] - value, yb = j.f[f] - value, u = ya / (ya - yb);
    for (let k = 0; k < 12; k++) { const y = at(u); if (Math.abs(y) < 1e-4) break; if (y > 0 === yb > 0) { b = u; yb = y; if (k & 1) ya /= 2; } else { a = u; ya = y; if (k & 1) yb /= 2; } u = a + ((b - a) * ya) / (ya - yb); }
    return corner(i.a + (j.a - i.a) * u, i.b + (j.b - i.b) * u);
  };
  const size = (a, b, c) => { const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); };
  const three = (t, a, b, c, way) => put(t, [a.a, a.b, b.a, b.b, c.a, c.b], way);
  const finish = (t, P) => {
    const torn = banks(P), out = torn ? [-127, 127] : [0]; P = P.slice();
    while (P.length > 3) {                                    // the corner whose cut is shortest, but none that lies on a straight edge
      let best = -1, least = Infinity; for (let k = 0; k < P.length; k++) { const a = P[(k + P.length - 1) % P.length], b = P[k], c = P[(k + 1) % P.length], d = Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z); if (d < least && size(a, b, c) > 1e-4 * d) { least = d; best = k; } }
      if (best < 0) return; for (const way of out) three(t, P[(best + P.length - 1) % P.length], P[best], P[(best + 1) % P.length], way); P.splice(best, 1);
    }
    for (const way of out) three(t, P[0], P[1], P[2], way);
  };
  const pieces = (t, P, f) => {
    for (; f < 4; f++) {
      if (f === 2 && !caved(P)) { for (let k = P.length - 1; k >= 0; k--) { const a = P[k], b = P[(k + 1) % P.length]; for (const g of [2, 3]) { const some = shared(a, b, g); if (!some?.length) continue; const more = some.map((v) => meet(a, b, g, v)); if (a.f[g] > b.f[g]) more.reverse(); P.splice(k + 1, 0, ...more); } } break; }
      const value = next(P, f); if (value === null) continue;
      const over = [], under = []; let was = P[P.length - 1], ws = was.f[f] - value; ws = Math.abs(ws) < EPS ? 0 : ws;
      for (const v of P) { let s = v.f[f] - value; s = Math.abs(s) < EPS ? 0 : s; if (s * ws < 0) { const m = meet(was, v, f, value); over.push(m); under.push(m); } if (s >= 0) over.push(v); if (s <= 0) under.push(v); was = v; ws = s; }
      if (over.length > 2) pieces(t, over, f); if (under.length > 2) pieces(t, under, f); return;
    }
    finish(t, P);
  };
  for (let t = 0; t < count / 3; t++) {
    for (let k = 0; k < 9; k++) p[k] = pos[9 * t + k] * 1000;
    stack.push([1, 0, 0, 1, 0, 0, 0]);
    while (stack.length) {
      if (++steps % STEP === 0 || n - told > 700) { told = n; yield null; }
      const w = stack.pop(), deep = w[6]; all(w);
      const go = deep < DEEP, e0 = go && halve(x[0], x[1], x[2], x[3], x[4], x[5]), e1 = go && halve(x[3], x[4], x[5], x[6], x[7], x[8]), e2 = go && halve(x[6], x[7], x[8], x[0], x[1], x[2]);
      if (e0 || e1 || e2) {
        const d = deep + 1, [a0, a1, b0, b1, c0, c1] = w, ab0 = (a0 + b0) / 2, ab1 = (a1 + b1) / 2, bc0 = (b0 + c0) / 2, bc1 = (b1 + c1) / 2, ca0 = (c0 + a0) / 2, ca1 = (c1 + a1) / 2, some = +e0 + +e1 + +e2;
        if (some === 3) stack.push([a0, a1, ab0, ab1, ca0, ca1, d], [ab0, ab1, b0, b1, bc0, bc1, d], [ca0, ca1, bc0, bc1, c0, c1, d], [ab0, ab1, bc0, bc1, ca0, ca1, d]);
        else if (some === 1) { if (e0) stack.push([a0, a1, ab0, ab1, c0, c1, d], [ab0, ab1, b0, b1, c0, c1, d]); else if (e1) stack.push([a0, a1, b0, b1, bc0, bc1, d], [a0, a1, bc0, bc1, c0, c1, d]); else stack.push([a0, a1, b0, b1, ca0, ca1, d], [ca0, ca1, b0, b1, c0, c1, d]); }
        else if (!e0) stack.push([a0, a1, b0, b1, bc0, bc1, d], [a0, a1, bc0, bc1, ca0, ca1, d], [ca0, ca1, bc0, bc1, c0, c1, d]);
        else if (!e1) stack.push([b0, b1, c0, c1, ca0, ca1, d], [b0, b1, ca0, ca1, ab0, ab1, d], [ab0, ab1, ca0, ca1, a0, a1, d]);
        else stack.push([c0, c1, a0, a1, ab0, ab1, d], [c0, c1, ab0, ab1, bc0, bc1, d], [bc0, bc1, ab0, ab1, b0, b1, d]);
        continue;
      }
      if (!bends) { put(t, w, 0); continue; }
      pieces(t, [corner(w[0], w[1]), corner(w[2], w[3]), corner(w[4], w[5])], 0);
    }
  }
  const out = new BufferGeometry();
  for (let k = 0; k < names.length; k++) {
    const old = from[k], wide = old.itemSize, was = old.array, now = new was.constructor(n * wide), whole = !(was instanceof Float32Array);
    for (let v = 0; v < n; v++) {
      if (v % 6000 === 5999) yield null;
      const o = whose[v] * 3 * wide, a = share[2 * v], b = share[2 * v + 1], c = 1 - a - b;
      if (a === 1 || b === 1 || c === 1) { const start = o + (a === 1 ? 0 : b === 1 ? wide : 2 * wide); for (let d = 0; d < wide; d++) now[v * wide + d] = was[start + d]; continue; }
      for (let d = 0; d < wide; d++) { const y = was[o + d] * a + was[o + wide + d] * b + was[o + 2 * wide + d] * c; now[v * wide + d] = whole ? Math.round(y) : y; }
    }
    out.setAttribute(names[k], new BufferAttribute(now, wide, old.normalized));
  }
  out.setAttribute('aSide', new BufferAttribute(side.slice(0, n), 1, true));
  out.boundingSphere = geometry.boundingSphere?.clone() ?? null;
  return out;
}
