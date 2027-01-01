// Forces of a machine that stands, pushes, rolls or lies, in any pose. No motion is simulated: every question is put as a balance of
// forces and torques over all contacts and all joints at once (a linear program), and asked in as many poses as it takes.

import { G, add, sub, mul, dot, cross, unit, clamp } from './body.js';
import { solve } from './lp.js';

const { abs, max, min, sqrt, cos, sin, hypot, PI } = Math;

export function random(seed) {                                       // the same machine always gets the same answer
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  next.bell = () => sqrt(-2 * Math.log(1 - next())) * cos(2 * PI * next());
  return next;
}

// ---------------------------------------------------------------------------------------------- poses

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const matMul = (a, b) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]; return o; };
export const turn = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
export const back = (R, v) => [R[0] * v[0] + R[3] * v[1] + R[6] * v[2], R[1] * v[0] + R[4] * v[1] + R[7] * v[2], R[2] * v[0] + R[5] * v[1] + R[8] * v[2]];
export function about([x, y, z], a) {
  const c = cos(a), s = sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}

/** A pose: R how the trunk is turned, z how high its rest point has been lifted, q every joint. */
export const drawn = (body) => ({ R: [...IDENTITY], z: 0, q: new Float64Array(body.n) });
export const copy = (c) => ({ R: [...c.R], z: c.z, q: Float64Array.from(c.q) });

/** Where every link is. world(k, p) takes a point of the drawing there. */
export class Pose {
  constructor(body, c) {
    this.body = body;
    this.c = c;
    const n = body.n, { parent, type, at, axis } = body, mid = body.middle;
    this.R = new Array(n); this.t = new Array(n); this.a = new Array(n); this.o = new Array(n);
    this.R[0] = c.R;
    this.t[0] = sub(add(mid, [0, 0, c.z]), turn(c.R, mid));
    for (let k = 1; k < n; k++) {
      const p = parent[k], Rp = this.R[p], tp = this.t[p], q = c.q[k];
      this.o[k] = add(turn(Rp, at[k]), tp);
      this.a[k] = turn(Rp, axis[k]);
      if (type[k] === 'slide') { this.R[k] = Rp; this.t[k] = add(tp, mul(this.a[k], q)); }
      else if (type[k] === 'hinge' && q) { const J = about(axis[k], q); this.R[k] = matMul(Rp, J); this.t[k] = add(turn(Rp, sub(at[k], turn(J, at[k]))), tp); }
      else { this.R[k] = Rp; this.t[k] = tp; }
    }
    this.coms = body.com.map((p, k) => add(turn(this.R[k], p), this.t[k]));
    this.com = [0, 1, 2].map((i) => this.coms.reduce((s, p, k) => s + body.mass[k] * p[i], 0) / body.M);
  }

  world(k, p) { return add(turn(this.R[k], p), this.t[k]); }

  /** Lowest place of a link: { x, mu, ref } (ref: which point, to find it again in a pose close by). */
  lowest(k) {
    const { body } = this, rings = body.rings[k];
    if (rings) return this.rim(k)[0] ?? null;
    let best = null, z = Infinity;
    const R = this.R[k], t = this.t[k][2];
    for (const q of body.pts[k]) { const h = R[6] * q.p[0] + R[7] * q.p[1] + R[8] * q.p[2] + t; if (h < z) { z = h; best = q; } }
    return best && { x: this.world(k, best.p), mu: best.mu, ref: best };
  }

  /** How high up its highest point is. */
  highest(k) { let z = -Infinity; for (const p of this.body.shell(k)) z = max(z, this.world(k, p)[2]); return z; }

  /** The lowest point of each ring of something round, lowest first. */
  rim(k) {
    const a = this.a[k], c = this.o[k], flat = sqrt(max(0, 1 - a[2] * a[2]));
    const down = flat > 0.03 ? [a[0] * a[2] / flat, a[1] * a[2] / flat, (a[2] * a[2] - 1) / flat] : unit(cross(a, [1, 0, 0.01]));
    return this.body.rings[k].map((g) => ({ x: add(c, add(mul(a, g.u), mul(down, g.r))), mu: g.mu, ref: g })).sort((p, q) => p.x[2] - q.x[2]);
  }

  /** Every place of link k that is less than `tol` above the floor, at most `most` of them, the outermost. */
  touching(k, tol, most = 6) {
    const { body } = this;
    if (body.rings[k]) {
      const list = this.rim(k).filter((p) => p.x[2] < tol);
      if (abs(this.a[k][2]) > 0.97) return this.lying(k, tol, most);
      return list.length > 2 ? [list.reduce((p, q) => (dot(q.x, this.a[k]) > dot(p.x, this.a[k]) ? q : p)), list.reduce((p, q) => (dot(q.x, this.a[k]) < dot(p.x, this.a[k]) ? q : p))] : list;
    }
    const R = this.R[k], t = this.t[k][2], near = [];
    for (const q of body.pts[k]) if (R[6] * q.p[0] + R[7] * q.p[1] + R[8] * q.p[2] + t < tol) near.push({ x: this.world(k, q.p), mu: q.mu, ref: q });
    return outermost(near, most);
  }

  lying(k, tol, most) {
    const list = this.body.shell(k).map((p) => ({ x: this.world(k, p), mu: this.body.rings[k][0].mu, ref: p })).filter((p) => p.x[2] < tol);
    return outermost(list, most);
  }

  /** How the world point x on link k moves for every joint above it: calls f(j, [dx, dy, dz]). */
  moves(k, x, f) {
    for (const j of this.body.up[k]) {
      if (this.body.type[j] === 'slide') f(j, this.a[j]);
      else if (this.body.type[j] === 'hinge') f(j, cross(this.a[j], sub(x, this.o[j])));
    }
  }
}

/** The corners of the outline seen from above; of too many the ones that matter least go first. */
function outermost(list, most) {
  if (list.length <= 2) return list;
  const p = [...list].sort((a, b) => a.x[0] - b.x[0] || a.x[1] - b.x[1]), area = (a, b, c) => (b.x[0] - a.x[0]) * (c.x[1] - a.x[1]) - (b.x[1] - a.x[1]) * (c.x[0] - a.x[0]);
  const half = (from) => { const h = []; for (const q of from) { while (h.length > 1 && area(h.at(-2), h.at(-1), q) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  const hull = [...half(p), ...half(p.reverse())];
  while (hull.length > most) {
    let least = Infinity, at = 0;
    for (let i = 0; i < hull.length; i++) { const v = area(hull.at(i - 1), hull[i], hull[(i + 1) % hull.length]); if (v < least) { least = v; at = i; } }
    hull.splice(at, 1);
  }
  return hull.length ? hull : [p[0]];
}

// ---------------------------------------------------------------------------------------------- the floor

/** Convex outline of points in the plane, anticlockwise. */
export function outline(points) {
  const p = points.map((x) => [x[0], x[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

/** How far (m) a point lies inside an outline; negative: outside. near: the closest place on the edge, away: the way out. */
export function inside(shape, [x, y]) {
  if (!shape.length) return { deep: -Infinity, near: [x, y], away: [1, 0] };
  if (shape.length === 1) { const d = [x - shape[0][0], y - shape[0][1]], l = hypot(...d); return { deep: -l, near: shape[0], away: l > 1e-9 ? [d[0] / l, d[1] / l] : [1, 0] }; }
  let out = null, closest = null, all = shape.length > 2;
  for (let i = 0; i < shape.length; i++) {
    const [a, b] = [shape[i], shape[(i + 1) % shape.length]], e = [b[0] - a[0], b[1] - a[1]], l = hypot(...e) || 1e-9, n = [e[1] / l, -e[0] / l];
    const side = (x - a[0]) * n[0] + (y - a[1]) * n[1], t = clamp(((x - a[0]) * e[0] + (y - a[1]) * e[1]) / (l * l), 0, 1), p = [a[0] + t * e[0], a[1] + t * e[1]], d = hypot(x - p[0], y - p[1]);
    if (side > 0) all = false;
    if (!closest || d < closest.d) closest = { d, p, n };
    if (!out || side > out.side) out = { side, p, n };
  }
  if (all) return { deep: -out.side, near: out.p, away: out.n };
  const v = [x - closest.p[0], y - closest.p[1]];
  return { deep: -closest.d, near: closest.p, away: closest.d > 1e-9 ? [v[0] / closest.d, v[1] / closest.d] : closest.n };
}

/**
 * Lets the machine, stiff in the pose q, roll until it lies still: over an edge, over the next one, always the way its weight pulls.
 * → { c, tilt: how far it rolled (rad), on: links that touch }
 */
export function settle(body, from, { most = 60, rough = false } = {}) {
  const c = copy(from), points = [];
  const pose = new Pose(body, { ...c, R: IDENTITY, z: 0 });
  for (let k = 0; k < body.n; k++) if (body.mine[k]) for (const p of rough ? body.rough(k) : body.shell(k)) points.push({ k, p: pose.world(k, p) });
  const com = pose.com, tol = (2e-4 + 4e-4 * body.size) * (rough ? 4 : 1);
  let R = [...c.R], rolled = 0;
  for (let i = 0; i < most; i++) {
    const z = [R[6], R[7], R[8]];
    let low = Infinity;
    for (const q of points) { q.h = dot(z, q.p); if (q.h < low) low = q.h; }
    const on = points.filter((q) => q.h < low + tol).map((q) => ({ ...q, x: turn(R, sub(q.p, com)) }));
    const { deep, near, away } = inside(outline(on.map((q) => q.x)), [0, 0]);
    // On the last bit of an edge it stays: a touch would send it on
    if (deep >= 1e-6 || i === most - 1) break;
    const dir = [-away[0], -away[1]].map((v) => -v), pivot = [near[0], near[1], low - dot(z, com)];
    let least = PI;
    for (const q of points) {
      const x = turn(R, sub(q.p, com)), u = (x[0] - pivot[0]) * dir[0] + (x[1] - pivot[1]) * dir[1], v = x[2] - pivot[2];
      if (hypot(u, v) < tol || (v < tol && u <= tol)) continue;
      const a = Math.atan2(v, u);
      if (a >= 0 && a < least) least = a;
    }
    least = max(least, 1e-4);
    R = matMul(about([-dir[1], dir[0], 0], least), R);
    rolled += least;
  }
  // A clean matrix again, and down on to the floor
  const x = unit([R[0], R[1], R[2]]), z = unit(cross(x, [R[3], R[4], R[5]])), y = cross(z, x);
  c.R = [...x, ...y, ...z];
  c.z = 0;
  const P = new Pose(body, c);
  let low = Infinity;
  for (let k = 0; k < body.n; k++) if (body.mine[k]) { const l = P.lowest(k); if (l && l.x[2] < low) low = l.x[2]; }
  c.z = -low;
  const Q = new Pose(body, c), on = [];
  for (let k = 0; k < body.n; k++) if (body.mine[k]) { const l = Q.lowest(k); if (l && l.x[2] < 2 * tol) on.push(k); }
  return { c, rolled, on };
}

/** Rows that keep every loop closed: both ends of a pin in one place. → the widest gap */
function shut(body, P, rows, at, m) {
  let worst = 0;
  for (const p of body.pins) {
    if (p.type === 'rope') continue;
    const x = P.world(p.a, p.at), y = P.world(p.b, p.at), gap = sub(x, y), sides = p.type === 'slide' ? aside(turn(P.R[p.a], p.axis)) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const d of sides) {
      const miss = dot(gap, d), J = new Float64Array(m);
      P.moves(p.a, x, (j, v) => { if (at.has(j)) J[at.get(j)] += dot(v, d); });
      P.moves(p.b, y, (j, v) => { if (at.has(j)) J[at.get(j)] -= dot(v, d); });
      if (J.some((v) => abs(v) > 1e-9)) rows.push({ J, miss });
      worst = max(worst, abs(miss));
    }
  }
  return worst;
}

/** Closes the loops of a machine whose joints were set one by one. fixed: joints that stay. → the pose or null */
export function close(body, from, fixed = null) {
  if (!body.loop.size) return from;
  const c = copy(from), cols = [...body.loop].filter((k) => body.bend.includes(k) && !fixed?.has(k)), at = new Map(cols.map((k, i) => [k, i])), W = new Float64Array(cols.length).fill(1);
  for (let i = 0; i < 25; i++) {
    const rows = [], worst = shut(body, new Pose(body, c), rows, at, cols.length);
    if (worst < 2e-5 * body.size) return c;
    if (!rows.length) return null;
    const y = smallest(rows, W);
    cols.forEach((k, j) => { let d = 0; rows.forEach((r, a) => { d -= r.J[j] * y[a]; }); c.q[k] = clamp(c.q[k] + clamp(d, -0.4, 0.4), body.lo[k], body.hi[k]); });
  }
  return null;
}

/**
 * Brings a pose on to the floor: the feet given keep their contact, nothing goes through the floor, joints stay within their stops.
 * feet: [{ k, flat: [three points of the drawing] | null }]. flat: the whole sole stays down; else its lowest point.
 * high: Map(link → how far (m) it has to be off the floor). lean: { x, y } wanted for the weight, from the middle of the feet, with pull.
 * → the pose, or null when there is none close by.
 */
export function land(body, from, feet, { high = null, tries = 14, wants = [] } = {}) {
  const c = copy(from), L = body.size, on = new Map(feet.map((f) => [f.k, f])), cols = body.bend, m = cols.length + 3, at = new Map(cols.map((k, i) => [k, i + 3]));
  const eps = 2e-5 * L + 1e-6;
  for (let i = 0; i < tries; i++) {
    const P = new Pose(body, c), rows = [];
    let worst = 0;
    const row = (k, x, miss, dir = 2) => {
      const J = new Float64Array(m), r = sub(x, P.com0 ??= add(body.middle, [0, 0, c.z]));
      if (dir === 2) { J[0] = 1; J[1] = r[1]; J[2] = -r[0]; }
      P.moves(k, x, (j, d) => { J[at.get(j)] += d[dir]; });
      rows.push({ J, miss });
      worst = max(worst, abs(miss));
    };
    for (const f of feet) {
      if (f.flat) for (const p of f.flat) { const x = P.world(f.k, p); row(f.k, x, x[2]); }
      else { const l = P.lowest(f.k); if (l) row(f.k, l.x, l.x[2]); }
    }
    for (let k = 0; k < body.n; k++) {
      if (on.has(k) || !body.mine[k]) continue;
      const need = high?.get(k) ?? 0, l = P.lowest(k);
      if (l && l.x[2] < need - eps) row(k, l.x, l.x[2] - need);
    }
    if (body.loop.size) worst = max(worst, shut(body, P, rows, at, m));
    for (const w of wants) worst = max(worst, w(P, rows, at, m) ?? 0);
    if (worst < eps) return c;
    // Least change that does it: J W J' y = miss
    const W = new Float64Array(m).fill(1);
    W[0] = L * L; W[1] = W[2] = 0.3;
    for (const [k, j] of at) if (body.type[k] === 'slide') W[j] = 0.05 * L * L;
    for (let round = 0; round < 3; round++) {
      const y = smallest(rows, W), d = new Float64Array(m);
      rows.forEach((r, a) => { for (let j = 0; j < m; j++) d[j] -= W[j] * r.J[j] * y[a]; });
      let stuck = false;
      for (const [k, j] of at) {
        const to = c.q[k] + clamp(d[j], -0.5, 0.5);
        if ((to < body.lo[k] - 1e-9 && c.q[k] <= body.lo[k] + 1e-9) || (to > body.hi[k] + 1e-9 && c.q[k] >= body.hi[k] - 1e-9)) { if (W[j]) { W[j] = 0; stuck = true; } }
      }
      if (stuck && round < 2) continue;
      for (const [k, j] of at) c.q[k] = clamp(c.q[k] + clamp(d[j], -0.5, 0.5), body.lo[k], body.hi[k]);
      c.z += clamp(d[0], -0.3 * L, 0.3 * L);
      const w = [clamp(d[1], -0.4, 0.4), clamp(d[2], -0.4, 0.4), 0], a = hypot(w[0], w[1]);
      if (a > 1e-12) c.R = matMul(about([w[0] / a, w[1] / a, 0], a), c.R);
      break;
    }
  }
  const P = new Pose(body, c);
  if (body.loop.size && shut(body, P, [], at, m) > 1e-3 * L) return null;
  for (const f of feet) if (abs(P.lowest(f.k)?.x[2] ?? 1) > 2e-3 * L) return null;
  for (let k = 0; k < body.n; k++) if (body.mine[k]) { const l = P.lowest(k); if (l && l.x[2] < min(0, (high?.get(k) ?? 0)) - 2e-3 * L) return null; if (l && high?.has(k) && l.x[2] < 0.6 * high.get(k)) return null; }
  return c;
}

function smallest(rows, W) {
  const n = rows.length, A = rows.map(() => new Float64Array(n + 1));
  let big = 1e-12;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) { let s = 0; const [a, b] = [rows[i].J, rows[j].J]; for (let c = 0; c < W.length; c++) s += a[c] * W[c] * b[c]; A[i][j] = A[j][i] = s; }
    big = max(big, A[i][i]);
    A[i][n] = rows[i].miss;
  }
  for (let i = 0; i < n; i++) A[i][i] += 1e-6 * big;
  for (let k = 0; k < n; k++) for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; if (f) for (let j = k; j <= n; j++) A[i][j] -= f * A[k][j]; }
  const y = new Float64Array(n);
  for (let k = n - 1; k >= 0; k--) { let s = A[k][n]; for (let j = k + 1; j < n; j++) s -= A[k][j] * y[j]; y[k] = s / A[k][k]; }
  return y;
}

// ---------------------------------------------------------------------------------------------- the balance of forces

export const near = (body) => 3e-4 + 6e-4 * body.size;                 // what counts as touching the floor, m

/**
 * All forces at once. → { s: share of its most that the hardest worked drive has to give, short: how much weight is left in the air,
 * T: [per act { act, T, cap: [lo, hi], share, says: how much this one decides }], load: Map(link → N), at: the middle of the push of the floor, a }
 *
 * how     'hold' | 'move': what drives give standing still, or while they move their load. own: function (act, [lo, hi]) → [lo, hi] instead
 * s       null: find the smallest. A number: give the drives that share of their most and find the most of `most`
 * most    null | { a: [x, y] }: speed up that way | { yaw: ±1 }: speed up turning | { push: [x, y], at: height } push of somebody else
 * slip    (contact) → null (it stays where it is) or the way it slides over the floor [x, y]
 * fall    true: the machine need not be at rest, it may start to fall over the way that suits it (a step has begun)
 * loads   more forces: [{ k, x, F }]
 * least   true: of all the ways that ask no more of the hardest worked drive, the one where the others give least. Without it the T of a
 *         joint that leans on its stop is any number up to that share
 */
export function balance(body, P, { on, how = 'move', own = null, s = null, most = null, slip = null, fall = false, loads = [], up = 0, wide = 1, least = false } = {}) {
  const { M, size: L } = body, W = M * G, tol = near(body) * wide;
  const contacts = [];
  for (const k of on) for (const c of P.touching(k, tol, on.length < 3 ? 10 : 6)) contacts.push({ k, ...c });
  const sides = contacts.length > 14 ? 4 : 8, columns = [];
  const push = (c, f) => columns.push({ c, f });
  for (const c of contacts) {
    c.wheel = !!(body.rings[c.k] || body.links[c.k].track);
    const way = slip?.(c) ?? null;
    if (!way) { for (let i = 0; i < sides; i++) { const a = (2 * PI * (i + (sides === 4 ? 0.5 : 0))) / sides; push(c, [c.mu * cos(a), c.mu * sin(a), 1]); } push(c, [0, 0, 1]); continue; }
    if (way.rolls) {
      // A wheel dragged sideways while it turns: how its grip is shared between the two is up to how fast it turns
      const [r, v] = [way.rolls, way.side], vl = hypot(...v);
      for (const a of [0, 0.3, 0.6, 0.95, 1.25, PI / 2]) for (const e of [1, -1]) {
        const [cs, sn] = [cos(a), vl > 1e-9 ? sin(a) : 0];
        if (vl > 1e-9 || a === 0) push(c, [c.mu * (e * cs * r[0] - (vl > 1e-9 ? (sn * v[0]) / vl : 0)), c.mu * (e * cs * r[1] - (vl > 1e-9 ? (sn * v[1]) / vl : 0)), 1]);
      }
      if (vl <= 1e-9) push(c, [0, 0, 1]);
      continue;
    }
    const v = hypot(way[0], way[1]);
    push(c, v > 1e-9 ? [(-c.mu * way[0]) / v, (-c.mu * way[1]) / v, 1] : [0, 0, 1]);
  }
  // Joints that matter: all that bend, and what spins and touches the floor or is tied to one that does
  const list = body.joints.filter((k) => body.type[k] !== 'spin' || on.includes(k) || body.actOf.get(k)?.joints.some((j) => on.includes(j.k)));
  // Unknowns: a push for each column, what stops and pins give, then a+ a-, extra, s
  const n0 = columns.length, stops = [], ties = [];
  for (const k of list) {
    if (body.type[k] === 'spin') continue;
    const near1 = body.type[k] === 'slide' ? 5e-4 : 0.006;
    if (P.c.q[k] < body.lo[k] + near1) stops.push({ k, e: 1 });                         // a stop at its low end pushes up
    if (P.c.q[k] > body.hi[k] - near1) stops.push({ k, e: -1 });
  }
  for (const p of body.pins) {
    const x = P.world(p.a, p.at), u = turn(P.R[p.a], p.axis);
    const axes = p.type === 'slide' ? aside(u) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    if (p.type === 'rope') continue;
    for (const d of axes) ties.push({ p, x, F: d, T: null });
    if (p.type !== 'ball') for (const d of p.type === 'slide' ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : aside(u)) ties.push({ p, x, F: null, T: d });
  }
  const nStop = n0, nTie = n0 + stops.length, nA = nTie + 2 * ties.length, moving = fall || most?.a ? 4 : 0, nExtra = nA + moving, nS = nExtra + (most ? 1 : 0), nEach = nS + (s === null ? 1 : 0), n = nEach + (least ? list.length : 0);
  const cost = new Float64Array(n);
  for (let j = nTie; j < nA; j++) cost[j] = 1e-6;
  for (let j = nA; j < nExtra; j++) cost[j] = fall ? 1e-3 : 0;
  if (most) cost[nExtra] = -1;
  if (s === null) cost[nS] = 1;
  for (let j = nEach; j < n; j++) cost[j] = 1e-4;
  const rows = [];
  // The whole machine: forces, and torques about its middle of weight
  const weights = [...loads];
  const whole = Array.from({ length: 6 }, () => ({ a: new Float64Array(n), b: 0, eq: true }));
  whole[2].b = 1;
  const C = P.com, wrench = (j, f, x, k = 1) => {
    const r = sub(x, C), t = cross(r, f);
    for (let i = 0; i < 3; i++) { whole[i].a[j] += k * f[i]; whole[3 + i].a[j] += (k * t[i]) / L; }
  };
  columns.forEach(({ c, f }, j) => wrench(j, f, c.x));
  for (const w of weights) { const r = cross(sub(w.x, C), w.F); for (let i = 0; i < 3; i++) { whole[i].b -= w.F[i] / W; whole[3 + i].b -= r[i] / W / L; } }
  // Speeding up along the floor: every bit of weight lags behind (a in units of g)
  const lag = moving ? [[nA, [1, 0, 0]], [nA + 1, [-1, 0, 0]], [nA + 2, [0, 1, 0]], [nA + 3, [0, -1, 0]]] : [];
  for (const [j, d] of lag) for (let i = 0; i < 3; i++) whole[i].a[j] -= d[i];
  if (most?.a) {
    // all of it along the way asked for
    const d = most.a;
    rows.push({ a: vec(n, [[nA, d[0]], [nA + 1, -d[0]], [nA + 2, d[1]], [nA + 3, -d[1]], [nExtra, -1]]), b: 0, eq: true });
    rows.push({ a: vec(n, [[nA, -d[1]], [nA + 1, d[1]], [nA + 2, d[0]], [nA + 3, -d[0]]]), b: 0, eq: true });
  }
  if (most?.yaw) whole[5].a[nExtra] = -most.yaw;                                           // N m left over about the vertical, in M g L
  if (most?.push) wrench(nExtra, [most.push[0], most.push[1], 0], [C[0], C[1], most.at ?? C[2]]);
  if (up) whole[2].b += up;
  rows.push(...whole);
  // Every joint: what its drive has to give, as a sum over the unknowns, plus a part that is known
  const joint = new Map();
  for (const k of list) {
    const a = P.a[k], o = P.o[k], slide = body.type[k] === 'slide', row = new Float64Array(n);
    let known = 0;
    const gives = (f, x) => (slide ? dot(a, f) : dot(a, cross(sub(x, o), f)));
    let m = 0;
    const mid = [0, 0, 0];
    for (const l of body.below[k]) { m += body.mass[l]; for (let i = 0; i < 3; i++) mid[i] += body.mass[l] * P.coms[l][i]; }
    if (m > 0) for (let i = 0; i < 3; i++) mid[i] /= m;
    known -= gives([0, 0, -m * G], mid) / W;
    columns.forEach(({ c, f }, j) => {
      if (!body.under(c.k, k)) return;
      const band = c.k === k && body.links[k].track;
      row[j] -= band ? dot(a, cross([0, 0, -band.r], f)) : gives(f, c.x);
    });
    for (const w of weights) if (body.under(w.k, k)) known -= gives(w.F, w.x) / W;
    for (const [j, d] of lag) row[j] += (gives(d, mid) * m) / M;
    if (most?.push && (most.k ?? 0) > 0 && body.under(most.k, k)) row[nExtra] -= gives([most.push[0], most.push[1], 0], [C[0], C[1], most.at ?? C[2]]);
    stops.forEach((t, i) => { if (t.k === k) row[nStop + i] -= t.e * L; });
    ties.forEach((t, i) => {
      const e = (body.under(t.p.b, k) ? 1 : 0) - (body.under(t.p.a, k) ? 1 : 0);
      if (!e) return;
      const g = t.F ? gives(t.F, t.x) : slide ? 0 : dot(a, t.T) * L;
      row[nTie + 2 * i] -= e * g;
      row[nTie + 2 * i + 1] += e * g;
    });
    for (const s1 of body.passive) if (s1.k === k) known -= s1.at(P.c.q[k]) / W;
    joint.set(k, { row, known });
  }
  const acts = [], done = new Set();
  for (const k of list) {
    if (done.has(k)) continue;
    const act = body.actOf.get(k), { row, known } = joint.get(k);
    done.add(k);
    if (!act) {
      // What only dangles in the air swings until it hangs still, and pulls on nothing but its hinge
      if (!body.loop.has(k) && !contacts.some((c) => body.under(c.k, k))) continue;
      // Nothing holds it: it has to be in balance by itself, up to the rubbing of its pin
      const rub = max(2e-5 * L, (body.links[k].axle?.frictionNm ?? 0) / W), one = { k, act: null };
      rows.push({ a: Float64Array.from(row, (x) => x / rub / 200), b: (rub - known) / rub / 200, one }, { a: Float64Array.from(row, (x) => -x / rub / 200), b: (rub + known) / rub / 200, one });
      continue;
    }
    const a = new Float64Array(n);
    let b = 0;
    for (const { k: j, r } of act.joints) { done.add(j); const J = joint.get(j); if (!J) continue; for (let i = 0; i < n; i++) a[i] += r * J.row[i]; b += r * J.known; }
    const [lo, hi] = (own ? own(act, body.cap(act, P.c.q, how)) : body.cap(act, P.c.q, how)).map((x) => x / W), size = max(hi, -lo, 1e-4 * L), one = { act, a, b, lo, hi };
    acts.push(one);
    if (s === null) {
      const x = Float64Array.from(a, (v) => v / size), y = Float64Array.from(a, (v) => -v / size);
      x[nS] = -max(hi, 1e-6 * L) / size; y[nS] = min(lo, -1e-6 * L) / size;
      one.rows = [rows.length, rows.length + 1];
      rows.push({ a: x, b: -b / size }, { a: y, b: b / size });
    } else {
      one.rows = [rows.length, rows.length + 1];
      rows.push({ a: Float64Array.from(a, (v) => v / size), b: (s * hi - b) / size }, { a: Float64Array.from(a, (v) => -v / size), b: (b - s * lo) / size });
    }
    one.size = size;
    if (least) {
      const x = Float64Array.from(a, (v) => v / size), y = Float64Array.from(a, (v) => -v / size), j = nEach + acts.length - 1;
      x[j] = y[j] = -1;
      rows.push({ a: x, b: -b / size }, { a: y, b: b / size });
    }
  }
  const r = solve(n, cost, rows, 100), x = r.x, T = [];
  for (const one of acts) {
    let t = one.b;
    for (let i = 0; i < n; i++) t += one.a[i] * x[i];
    const cap = t >= 0 ? one.hi : one.lo, slack = one.rows.map((i) => r.slack[i] / one.size), says = slack[0] * max(one.hi, 0) + slack[1] * max(-one.lo, 0);
    T.push({ act: one.act, T: t * W, cap: [one.lo * W, one.hi * W], most: abs(cap) * W, share: abs(t) / max(abs(cap), 1e-9), says });
  }
  T.sort((p, q) => q.says - p.says || q.share - p.share);
  const load = new Map(), push2 = [0, 0, 0];
  columns.forEach(({ c, f }, j) => { const N = x[j] * W * f[2]; load.set(c.k, (load.get(c.k) ?? 0) + N); push2[0] += N * c.x[0]; push2[1] += N * c.x[1]; push2[2] += N; });
  const free = rows.map((row, i) => [row.one, r.missed[i]]).filter(([one, miss]) => one && miss > 1e-6).map(([one]) => one.k);
  return {
    s: s === null ? x[nS] : s, short: r.short < 1e-7 ? 0 : r.short, extra: most ? x[nExtra] : 0, T, load, contacts, free,
    at: push2[2] > 0 ? [push2[0] / push2[2], push2[1] / push2[2]] : null, a: moving ? [x[nA] - x[nA + 1], x[nA + 2] - x[nA + 3]] : [0, 0],
  };
}

const vec = (n, list) => { const a = new Float64Array(n); for (const [j, x] of list) a[j] += x; return a; };
function aside(u) { const x = unit(abs(u[2]) > 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 0, 1])); return [x, cross(u, x)]; }

// ---------------------------------------------------------------------------------------------- looking for a better pose

/**
 * Tries poses round the ones given and keeps what `worth` (small is good) likes best. Every try is brought back on to the floor first.
 * → { c, best, value, tries }
 */
export function seek(body, starts, feet, worth, { tries = 160, high = null, rng, wants = [], stop = 0, wide = 0.25, free = null } = {}) {
  let best = null;
  // worth(pose, limit) may give up as soon as it knows that it gets no better than limit
  const good = (c, limit = Infinity) => { const g = land(body, c, feet, { high, wants }); if (!g) return null; const P = new Pose(body, g), w = worth(P, limit); return w && { c: g, P, ...w }; };
  const firsts = starts.map((c) => good(c)).filter(Boolean).sort((a, b) => a.value - b.value).slice(0, 3);
  if (!firsts.length) return null;
  const legs = new Set(feet.flatMap((f) => body.up[f.k])), joints = body.bend.filter((k) => !free || free(k));
  if (!joints.length) return firsts[0];                                                  // stiff: there is only this one way to stand
  for (const first of firsts) {
    let now = first, step = wide, without = 0, again = 0;
    for (let i = 0; i < tries / firsts.length; i++) {
      const c = copy(now.c), few = rng() < 0.6;
      for (const k of joints) {
        if (few && rng() > 0.35) continue;
        const span = body.type[k] === 'slide' ? 0.2 * body.size : 1.2;
        c.q[k] = clamp(c.q[k] + step * span * rng.bell() * (legs.has(k) ? 1 : 0.7), body.lo[k], body.hi[k]);
      }
      if (rng() < 0.4) { const a = step * 0.4 * rng.bell(), t = 2 * PI * rng(); c.R = matMul(about([cos(t), sin(t), 0], a), c.R); }
      if (rng() < 0.5) c.z += step * 0.15 * body.size * rng.bell();
      const next = good(c, now.value);
      if (next && next.value < now.value - 1e-9) { now = next; step = min(0.6, step * 1.5); without = 0; again = 0; } else { step = max(0.004, step * 0.93); without++; }
      if (now.value <= stop) break;
      if (without > 40) { if (again++ > 1) break; step = 0.2; without = 15; }
    }
    if (!best || now.value < best.value) best = now;
    if (best.value <= stop) break;
  }
  return best;
}
