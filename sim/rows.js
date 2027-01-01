// The rows of contact.js: everything a wheel, a slow bar or a leaning machine pushes against in one step, solved together.
//
//   solveRows(rows)     each row { kind: 'grip' | 'press', a, b (movers), p, n, t1, t2, load, mu1, mu2, push, j0, j1, j2 }
//                       gets its impulses j0 (along n), j1, j2 (along t1, t2), and its movers their new speeds
//                       A row with `turn` solves itself: prepare() once, then turn() every round, which says how much it changed
//   slipOf(row)         how fast the two surfaces slide on each other
//   fewer(rows)         of many press rows between the same two things the four that say all of it
//
// Two machines of a tonne and more that are wedged into each other touch in hundreds of places. For them the same sums run
// over flat arrays. Light machines keep the way they had, digit for digit.

import { add, sub, mul, dot, cross, clamp } from './world.js';

const HEAVY = 100;          // kg

// Projected Gauss-Seidel over the friction and press rows: each in turn is made to hold, within
// what its load allows, until the lot agrees. Wheels share a body, so a few rounds are needed.
const ROUNDS = 8;

export const slipOf = (r) => sub(r.a.velocityAt(r.p), r.b.velocityAt(r.p));

const isHeavy = ({ a, b }) => massOf(a) >= HEAVY || massOf(b) >= HEAVY;
const massOf = (mover) => (mover.body ?? mover).machine?.robot?.mass ?? 0;

export function solveRows(rows) {
  if (rows.some(isHeavy)) { solveFlat(fewer(rows)); return; }
  for (const r of rows) (r.prepare ? r.prepare() : prepareRow(r));
  for (let k = 0; k < ROUNDS; k++) {
    let moved = 0;
    for (const r of rows) {
      if (r.turn) { moved = Math.max(moved, r.turn()); continue; }
      if (r.kind === 'press') moved = Math.max(moved, pressRow(r));
      moved = Math.max(moved, slideRow(r));
    }
    if (moved < 0.002) return;       // nothing changes by more than a fifth of a percent any more
  }
}

// How the slip answers to a push, as its two main directions: k1 and k2 are m/s per N·s.
function prepareRow(r) {
  const k = (d) => add(r.a.give(d, r.p), r.b.give(d, r.p));
  const push1 = k(r.t1), push2 = k(r.t2);
  const a = Math.max(dot(r.t1, push1), 1e-9), c = Math.max(dot(r.t2, push2), 1e-9);
  const b = r.mu1 === r.mu2 || r.kind === 'press' ? dot(r.t1, push2) : 0;
  const turn = 0.5 * Math.atan2(2 * b, a - c);
  Object.assign(r, {
    a11: a, a22: c, a12: b, cos: Math.cos(turn), sin: Math.sin(turn),
  });
  r.k1 = a * r.cos * r.cos + 2 * b * r.cos * r.sin + c * r.sin * r.sin;
  r.k2 = a + c - r.k1;
  if (r.kind === 'press') r.kn = 1 / Math.max(dot(r.n, k(r.n)), 1e-9);
}

function pressRow(r) {
  const v = dot(sub(r.a.velocityAt(r.p), r.b.velocityAt(r.p)), r.n);
  const next = Math.max(0, r.j0 + (r.push - v) * r.kn);
  const d = next - r.j0;
  if (Math.abs(d) < 1e-9) return 0;
  r.j0 = next;
  r.load = next;
  r.a.impulse(mul(r.n, d), r.p);
  r.b.impulse(mul(r.n, -d), r.p);
  return Math.abs(d) / (next + 1e-3);
}

// Both of these return how much changed, as a share of the most it could be.
function slideRow(r) {
  if (!(r.load > 0)) return 0;
  if (r.kind === 'press') r.mu2 = r.mu1;
  const v = r.lead ? add(slipOf(r), r.lead) : slipOf(r);
  // Slip there would be without this row's own push.
  const v1 = dot(v, r.t1) - r.a11 * r.j1 - r.a12 * r.j2;
  const v2 = dot(v, r.t2) - r.a12 * r.j1 - r.a22 * r.j2;
  let j1, j2;
  if (r.mu1 !== r.mu2) {
    // Rollers: the two directions don't share one cone.
    j1 = clamp(-v1 / r.a11, -r.mu1 * r.load, r.mu1 * r.load);
    j2 = clamp(-v2 / r.a22, -r.mu2 * r.load, r.mu2 * r.load);
  } else [j1, j2] = friction(r, v1, v2, r.mu1 * r.load);
  const d1 = j1 - r.j1, d2 = j2 - r.j2;
  if (Math.abs(d1) + Math.abs(d2) < 1e-10) return 0;
  r.j1 = j1;
  r.j2 = j2;
  const j = add(mul(r.t1, d1), mul(r.t2, d2));
  r.a.impulse(j, r.p);
  r.b.impulse(mul(j, -1), r.p);
  return (Math.abs(d1) + Math.abs(d2)) / (Math.max(r.mu1, r.mu2) * r.load + 1e-6);
}

/**
 * Friction points against the slip that is left at the end of the step. A wheel that spins gives
 * way along its rim a hundred times more easily than sideways, so taking the push that would stop
 * both and shortening it points in quite the wrong direction. This solves (K + s) j = −v for the s
 * that makes |j| exactly what the load allows: Newton's method on 1/|j|, which is nearly a line.
 */
function friction(r, v1, v2, most) {
  const u1 = -(r.cos * v1 + r.sin * v2), u2 = -(r.cos * v2 - r.sin * v1);
  const { k1, k2 } = r;
  const size = (s) => Math.hypot(u1 / (k1 + s), u2 / (k2 + s));
  let s = 0;
  if (size(0) > most) {
    s = Math.max(0, Math.hypot(u1, u2) / most - Math.max(k1, k2));
    for (let i = 0; i < 6; i++) {
      const f = size(s);
      const slope = (u1 * u1 / (k1 + s) ** 3 + u2 * u2 / (k2 + s) ** 3) / f;     // −d|j|/ds
      const step = (f / most - 1) * f / slope;
      s += step;
      if (Math.abs(step) < 1e-4 * (k1 + s)) break;
    }
  }
  const p1 = u1 / (k1 + s), p2 = u2 / (k2 + s);
  return [r.cos * p1 - r.sin * p2, r.sin * p1 + r.cos * p2];
}

// ------------------------------------------------------------------------------------------------------- the heavy ones

/**
 * Two flat things that lie on each other touch at the corners of what they share. Of all places where the same two press
 * the same way the deepest counts, and the three that stand furthest from it and from each other.
 */
export function fewer(rows, most = 4) {
  const lots = [], out = [], byPair = new Map();
  for (const r of rows) {
    if (r.kind !== 'press') { out.push(r); continue; }
    let mine = byPair.get(r.a);
    if (!mine) byPair.set(r.a, mine = new Map());
    let list = mine.get(r.b);
    if (!list) mine.set(r.b, list = []);
    let lot = list.find((l) => dot(l[0].n, r.n) > 0.97);
    if (!lot) { list.push(lot = []); lots.push(lot); }
    lot.push(r);
  }
  for (const lot of lots) {
    if (lot.length <= most) { out.push(...lot); continue; }
    const keep = [lot.reduce((x, r) => (r.push > x.push ? r : x))];
    while (keep.length < most) {
      let best = null, far = 1e-6;
      for (const r of lot) {
        const d = Math.min(...keep.map((k) => { const e = sub(k.p, r.p); return dot(e, e); }));
        if (d > far) { far = d; best = r; }
      }
      if (!best) break;
      keep.push(best);
    }
    out.push(...keep);
  }
  return out;
}

// One row and direction takes D numbers: the direction d, and for either side how a push along it turns the body (as it is
// and through the inverse inertia) and the spin on it.
const D = 22, R = 3 * D, LA = 3, IA = 6, LB = 9, IB = 12, MA = 15, MB = 16, SA = 17, SB = 18, TA = 19, TB = 20, BIAS = 21;

function solveFlat(all) {
  const own = all.filter((r) => r.turn), rows = own.length ? all.filter((r) => !r.turn) : all;
  const n = rows.length, bodies = new Map(), spins = new Map();
  const bodyOf = (m) => { const b = m.body ?? (m.rb ? m : null); if (!b) return -1; if (!bodies.has(b)) bodies.set(b, bodies.size); return bodies.get(b); };
  const spinOf = (m) => { if (!m.body || m.w === undefined) return -1; if (!spins.has(m)) spins.set(m, spins.size); return spins.get(m); };
  const J = new Float64Array(R * n), ends = new Int32Array(4 * n), S = new Float64Array(16 * n);
  rows.forEach((r, i) => {
    const sides = [[r.a, bodyOf(r.a), spinOf(r.a)], [r.b, bodyOf(r.b), spinOf(r.b)]];
    ends[4 * i] = sides[0][1]; ends[4 * i + 1] = sides[0][2]; ends[4 * i + 2] = sides[1][1]; ends[4 * i + 3] = sides[1][2];
    [r.kind === 'press' ? r.n : null, r.t1, r.t2].forEach((d, k) => {
      if (!d) return;
      const o = R * i + D * k;
      J[o] = d[0]; J[o + 1] = d[1]; J[o + 2] = d[2];
      sides.forEach(([mover, b, s], side) => {
        const [L, I, M, W, T] = side ? [LB, IB, MB, SB, TB] : [LA, IA, MA, SA, TA];
        if (b < 0) { J[o + BIAS] += (side ? -1 : 1) * dot(mover.velocityAt(r.p), d); return; }
        const body = mover.body ?? mover;
        let l = cross(sub(r.p, body.com), d), along = 0;
        if (s >= 0) {
          const axis = mover.worldAxis;
          along = dot(axis, cross(sub(r.p, mover.centre), d));
          l = [l[0] - along * axis[0], l[1] - along * axis[1], l[2] - along * axis[2]];
          J[o + W] = along; J[o + T] = along / mover.inertia;
        }
        const t = body.invI(l);
        for (let c = 0; c < 3; c++) { J[o + L + c] = l[c]; J[o + I + c] = t[c]; }
        J[o + M] = 1 / body.mass;
      });
    });
  });
  for (const r of own) for (const m of [r.a, r.b]) if (m) { bodyOf(m); spinOf(m); }
  const V = new Float64Array(6 * bodies.size), w = new Float64Array(spins.size);
  const fetch = () => { for (const [b, k] of bodies) { V.set(b.vel, 6 * k); V.set(b.ang, 6 * k + 3); } for (const [s, k] of spins) w[k] = s.w; };
  const store = () => {
    for (const [b, k] of bodies) { b.vel = [V[6 * k], V[6 * k + 1], V[6 * k + 2]]; b.ang = [V[6 * k + 3], V[6 * k + 4], V[6 * k + 5]]; b.dirty = true; }
    for (const [s, k] of spins) s.w = w[k];
  };
  for (const r of own) r.prepare?.();
  fetch();

  // What a push of 1 along direction e of the row does to its speed along direction d.
  const answer = (o, p) => {
    let x = (J[o] * J[p] + J[o + 1] * J[p + 1] + J[o + 2] * J[p + 2]) * (J[p + MA] + J[p + MB]) + J[o + SA] * J[p + TA] + J[o + SB] * J[p + TB];
    for (let c = 0; c < 3; c++) x += J[o + LA + c] * J[p + IA + c] + J[o + LB + c] * J[p + IB + c];
    return x;
  };
  rows.forEach((r, i) => {
    const o = R * i, s = 16 * i, press = r.kind === 'press';
    const a = Math.max(answer(o + D, o + D), 1e-9), c = Math.max(answer(o + 2 * D, o + 2 * D), 1e-9), b = r.mu1 === r.mu2 || press ? answer(o + D, o + 2 * D) : 0;
    const turn = 0.5 * Math.atan2(2 * b, a - c), cos = Math.cos(turn), sin = Math.sin(turn), k1 = a * cos * cos + 2 * b * cos * sin + c * sin * sin;
    S.set([a, b, c, cos, sin, k1, a + c - k1, press ? 1 / Math.max(answer(o, o), 1e-9) : 0, r.load ?? 0, r.push ?? 0, r.j0 ?? 0, r.j1, r.j2, r.mu1, press ? r.mu1 : r.mu2, press ? 1 : 0], s);
    if (r.lead) { J[o + D + BIAS] += dot(r.lead, r.t1); J[o + 2 * D + BIAS] += dot(r.lead, r.t2); }
  });

  const speed = (i, o) => {
    const a = ends[4 * i], sa = ends[4 * i + 1], b = ends[4 * i + 2], sb = ends[4 * i + 3];
    let v = J[o + BIAS];
    if (a >= 0) { const q = 6 * a; v += J[o] * V[q] + J[o + 1] * V[q + 1] + J[o + 2] * V[q + 2] + J[o + LA] * V[q + 3] + J[o + LA + 1] * V[q + 4] + J[o + LA + 2] * V[q + 5]; }
    if (b >= 0) { const q = 6 * b; v -= J[o] * V[q] + J[o + 1] * V[q + 1] + J[o + 2] * V[q + 2] + J[o + LB] * V[q + 3] + J[o + LB + 1] * V[q + 4] + J[o + LB + 2] * V[q + 5]; }
    if (sa >= 0) v += J[o + SA] * w[sa];
    if (sb >= 0) v -= J[o + SB] * w[sb];
    return v;
  };
  const push = (i, o, j) => {
    const a = ends[4 * i], sa = ends[4 * i + 1], b = ends[4 * i + 2], sb = ends[4 * i + 3];
    if (a >= 0) { const q = 6 * a, m = j * J[o + MA]; for (let c = 0; c < 3; c++) { V[q + c] += J[o + c] * m; V[q + 3 + c] += J[o + IA + c] * j; } }
    if (b >= 0) { const q = 6 * b, m = j * J[o + MB]; for (let c = 0; c < 3; c++) { V[q + c] -= J[o + c] * m; V[q + 3 + c] -= J[o + IB + c] * j; } }
    if (sa >= 0) w[sa] += J[o + TA] * j;
    if (sb >= 0) w[sb] -= J[o + TB] * j;
  };

  const cone = { cos: 1, sin: 0, k1: 1, k2: 1 };
  for (let k = 0; k < ROUNDS; k++) {
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const o = R * i, s = 16 * i;
      if (S[s + 15]) {
        const was = S[s + 10], next = Math.max(0, was + (S[s + 9] - speed(i, o)) * S[s + 7]), d = next - was;
        if (Math.abs(d) >= 1e-9) { S[s + 10] = S[s + 8] = next; push(i, o, d); moved = Math.max(moved, Math.abs(d) / (next + 1e-3)); }
      }
      const load = S[s + 8];
      if (!(load > 0)) continue;
      const a11 = S[s], a12 = S[s + 1], a22 = S[s + 2], was1 = S[s + 11], was2 = S[s + 12], mu1 = S[s + 13], mu2 = S[s + 14];
      const v1 = speed(i, o + D) - a11 * was1 - a12 * was2, v2 = speed(i, o + 2 * D) - a12 * was1 - a22 * was2;
      let j1, j2;
      if (mu1 !== mu2) { j1 = clamp(-v1 / a11, -mu1 * load, mu1 * load); j2 = clamp(-v2 / a22, -mu2 * load, mu2 * load); }
      else { cone.cos = S[s + 3]; cone.sin = S[s + 4]; cone.k1 = S[s + 5]; cone.k2 = S[s + 6]; [j1, j2] = friction(cone, v1, v2, mu1 * load); }
      const d1 = j1 - was1, d2 = j2 - was2, by = Math.abs(d1) + Math.abs(d2);
      if (by < 1e-10) continue;
      S[s + 11] = j1; S[s + 12] = j2;
      push(i, o + D, d1); push(i, o + 2 * D, d2);
      moved = Math.max(moved, by / (Math.max(mu1, mu2) * load + 1e-6));
    }
    // Those that solve themselves know the bodies, not our lists.
    if (own.length) { store(); for (const r of own) moved = Math.max(moved, r.turn()); fetch(); }
    if (moved < 0.002) break;
  }

  rows.forEach((r, i) => { const s = 16 * i; r.load = S[s + 8]; r.j0 = S[s + 10]; r.j1 = S[s + 11]; r.j2 = S[s + 12]; });
  store();
}

export const forTest = { solveFlat };
