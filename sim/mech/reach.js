// Where a leg or an arm has to bend so that its end is where it should be, and where the weight of the whole machine is then.
// A walk on oil asks this hundreds of times before each step and three times in every look, so the sums run over buffers that are
// kept: R (3x3, row by row) and d of a piece are twelve numbers in a row, the lines of the equations are used again.
//
//   new Reach(model, limits)
//     .foot({ leg: { own, home, flat, twists }, p, yaw }, base, q, spare)     turns the joints `own` in q until home is at p; returns how far it still is off
//     .middle(base, q, up)                                                    the middle of all weight; up: the joints from the piece base stands for to the trunk

const { abs, min, max, hypot, atan2, sin, cos, PI } = Math;
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const clamp = (x, lo, hi) => min(hi, max(lo, x));
const MOST = 12;                      // joints of a chain the buffers begin with

export class Reach {
  constructor(model, limits) {
    Object.assign(this, { model, limits, P: new Float64Array(12), all: new Float64Array(12 * model.links.length), at: [0, 0, 0] });
    this.room(MOST);
  }

  room(n) {
    this.n = n;
    this.cols = new Float64Array(6 * n);                               // axis and place of every joint of the chain
    this.J = new Float64Array(6 * n);
    this.A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
    this.lines = new Array(n);
  }

  foot({ leg, p, yaw }, base, q, spare = 0.005) {
    const { limits, P, at } = this, { links } = this.model, { own, home, flat, twists } = leg, n = own.length;
    if (n > this.n) this.room(n);
    const { cols, J, A, lines } = this, rows = flat ? 6 : 3;
    let miss = 9;
    for (let k = 0; k < 3; k++) {
      load(P, base);
      for (let c = 0; c < n; c++) {
        const link = links[own[c]], { axis: [x, y, z] } = link, o = 6 * c;
        cols[o] = P[0] * x + P[1] * y + P[2] * z; cols[o + 1] = P[3] * x + P[4] * y + P[5] * z; cols[o + 2] = P[6] * x + P[7] * y + P[8] * z;
        hinge(P, 0, P, 0, link, q[own[c] - 1], cols, o + 3);
      }
      put(P, 0, home, at);
      const e0 = p[0] - at[0], e1 = p[1] - at[1], e2 = p[2] - at[2], t0 = flat ? P[5] * 1 - P[8] * 0 : 0, t1 = flat ? P[8] * 0 - P[2] * 1 : 0, z = flat && twists ? wrap(yaw - atan2(P[3], P[0])) : 0;
      miss = hypot(e0, e1, e2) + 0.3 * hypot(t0, t1);
      if (miss < 1e-5) break;
      const w3 = 0.4 * t0, w4 = 0.4 * t1, w5 = twists ? 0.4 * z : 0;
      for (let c = 0; c < n; c++) {
        const o = 6 * c, a0 = cols[o], a1 = cols[o + 1], a2 = cols[o + 2], b0 = at[0] - cols[o + 3], b1 = at[1] - cols[o + 4], b2 = at[2] - cols[o + 5];
        J[o] = a1 * b2 - a2 * b1; J[o + 1] = a2 * b0 - a0 * b2; J[o + 2] = a0 * b1 - a1 * b0;
        J[o + 3] = 0.4 * a0; J[o + 4] = 0.4 * a1; J[o + 5] = twists ? 0.4 * a2 : 0;
      }
      // A joint at its end drops out, and the others do its part
      let use = own.map((_, r) => r);
      for (let again = 0; again < 3; again++) {
        const m = use.length;
        for (let i = 0; i < m; i++) {
          const row = lines[i] = A[i], r = 6 * use[i];
          for (let j = 0; j < m; j++) { const t = 6 * use[j]; let x = i === j ? 1e-6 : 0; for (let u = 0; u < rows; u++) x += J[r + u] * J[t + u]; row[j] = x; }
          let y = 0;
          y += J[r] * e0; y += J[r + 1] * e1; y += J[r + 2] * e2;
          if (rows === 6) { y += J[r + 3] * w3; y += J[r + 4] * w4; y += J[r + 5] * w5; }
          row[m] = y;
        }
        solve(lines, m);
        let over = 0;
        for (let i = 0; i < m; i++) { const j = own[use[i]] - 1, l = limits[j], x = lines[i][m] / (lines[i][i] || 1e-12); if ((q[j] >= l[1] - spare - 1e-6 && x > 0) || (q[j] <= l[0] + spare + 1e-6 && x < 0)) over++; }
        if (over && over < m) {
          use = use.filter((r, i) => { const j = own[r] - 1, l = limits[j], x = lines[i][m] / (lines[i][i] || 1e-12); return !((q[j] >= l[1] - spare - 1e-6 && x > 0) || (q[j] <= l[0] + spare + 1e-6 && x < 0)); });
          continue;
        }
        for (let i = 0; i < m; i++) { const j = own[use[i]] - 1, l = limits[j], x = lines[i][m] / (lines[i][i] || 1e-12); q[j] = clamp(q[j] + clamp(x, -0.3, 0.3), l[0] + spare, l[1] - spare); }
        break;
      }
    }
    return miss;
  }

  middle(base, q, up) {
    const { P, all, at } = this, { links } = this.model;
    load(P, base);                                                    // from the pelvis back up to the trunk
    for (let k = up.length - 1; k >= 0; k--) hinge(P, 0, P, 0, links[up[k]], -q[up[k] - 1], null, 0);
    all.set(P, 0);
    let m = 0, c0 = 0, c1 = 0, c2 = 0;
    for (let i = 0; i < links.length; i++) {
      const link = links[i], { body } = link;
      if (i) hinge(all, 12 * link.parent, all, 12 * i, link, q[i - 1], null, 0);
      m += body.mass;
      put(all, 12 * i, body.comLocal, at);
      c0 += at[0] * body.mass; c1 += at[1] * body.mass; c2 += at[2] * body.mass;
    }
    const s = 1 / m;
    return [c0 * s, c1 * s, c2 * s];
  }
}

function load(P, { R, d }) { for (let k = 0; k < 9; k++) P[k] = R[k]; P[9] = d[0]; P[10] = d[1]; P[11] = d[2]; }

/** Where the point p of a drawing is for the piece at A[a…]. */
function put(A, a, p, out) {
  const x = p[0], y = p[1], z = p[2];
  out[0] = A[a] * x + A[a + 1] * y + A[a + 2] * z + A[a + 9];
  out[1] = A[a + 3] * x + A[a + 4] * y + A[a + 5] * z + A[a + 10];
  out[2] = A[a + 6] * x + A[a + 7] * y + A[a + 8] * z + A[a + 11];
}

/** The piece that hangs by `link` on the one at A[a…], turned by `angle`, to B[b…]. The place of the joint also goes to o[k…]. */
function hinge(A, a, B, b, { at, axis }, angle, o, k) {
  const s = sin(angle), c = cos(angle), t = 1 - c, x = axis[0], y = axis[1], z = axis[2];
  const m0 = c + x * x * t, m1 = x * y * t - z * s, m2 = x * z * t + y * s, m3 = y * x * t + z * s, m4 = c + y * y * t, m5 = y * z * t - x * s, m6 = z * x * t - y * s, m7 = z * y * t + x * s, m8 = c + z * z * t;
  const p = at[0], q = at[1], r = at[2], a0 = A[a], a1 = A[a + 1], a2 = A[a + 2], a3 = A[a + 3], a4 = A[a + 4], a5 = A[a + 5], a6 = A[a + 6], a7 = A[a + 7], a8 = A[a + 8];
  const o0 = a0 * p + a1 * q + a2 * r + A[a + 9], o1 = a3 * p + a4 * q + a5 * r + A[a + 10], o2 = a6 * p + a7 * q + a8 * r + A[a + 11];
  const r0 = a0 * m0 + a1 * m3 + a2 * m6, r1 = a0 * m1 + a1 * m4 + a2 * m7, r2 = a0 * m2 + a1 * m5 + a2 * m8;
  const r3 = a3 * m0 + a4 * m3 + a5 * m6, r4 = a3 * m1 + a4 * m4 + a5 * m7, r5 = a3 * m2 + a4 * m5 + a5 * m8;
  const r6 = a6 * m0 + a7 * m3 + a8 * m6, r7 = a6 * m1 + a7 * m4 + a8 * m7, r8 = a6 * m2 + a7 * m5 + a8 * m8;
  if (o) { o[k] = o0; o[k + 1] = o1; o[k + 2] = o2; }
  B[b] = r0; B[b + 1] = r1; B[b + 2] = r2; B[b + 3] = r3; B[b + 4] = r4; B[b + 5] = r5; B[b + 6] = r6; B[b + 7] = r7; B[b + 8] = r8;
  B[b + 9] = o0 - (r0 * p + r1 * q + r2 * r); B[b + 10] = o1 - (r3 * p + r4 * q + r5 * r); B[b + 11] = o2 - (r6 * p + r7 * q + r8 * r);
}

/** Gauss and Jordan: afterwards the answers are A[k][n] / A[k][k]. */
function solve(A, n) {
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let i = k + 1; i < n; i++) if (abs(A[i][k]) > abs(A[best][k])) best = i;
    const row = A[best];
    if (best !== k) { A[best] = A[k]; A[k] = row; }
    const by = row[k] || 1e-12;
    for (let i = 0; i < n; i++) {
      if (i === k) continue;
      const one = A[i], f = one[k] / by;
      if (f) for (let j = k; j <= n; j++) one[j] -= f * row[j];
    }
  }
}
