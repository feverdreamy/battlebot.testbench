// From wishes to joint torques.
//
// A wish is a line: "this point, that piece or this joint should speed up by so much", with a weight. All wishes together, the
// pushes of the floor on the soles and the torques of the joints have to fit the equations of motion of model.js, and
//   - a sole can only push, not pull, and grips no more than friction gives it,
//   - no motor gives more than it has at its speed.
// The answer is the compromise that costs least. What the floor and the motors can't do is not done, and nothing else is ever
// pushed: there is no force in here that no part produces.
//
// Unknown are the speeding up of the joints and the push of every corner, as four pushes along the edges of the friction cone, so
// that "only push" is "not below zero". The trunk follows from them, it has no motor.

import { choleskySolve } from './model.js';

const MOST_ROWS = 96;

export class Whole {
  constructor(model) {
    this.model = model;
    this.set = new Map();          // which edges were in use last time, by corner: a good first guess
    this.J = new Float64Array(6 * model.nv);
  }

  /** corners: [{ piece, at (world), key, grip, along: [unit vector in the floor], give? }]. Call after model.read() and model.dynamics(). */
  begin(corners) {
    const { model } = this, { n, nv, M, h } = model, nl = 4 * corners.length, nx = n + nl;
    Object.assign(this, { corners, n, nl, nx, rows: 0 });
    if (!this.A || this.A.length < MOST_ROWS * nx) {
      const F = (k) => new Float64Array(k);
      Object.assign(this, { A: F(MOST_ROWS * nx), B: F(MOST_ROWS), H: F(nx * nx), g: F(nx), H1: F(nx * nx), g1: F(nx), x: F(nx), Bq: F(6 * nx), T: F(n * nx), t0: F(n), Gj: F(n * nx) });
    }
    this.H.fill(0, 0, nx * nx);
    this.g.fill(0, 0, nx);
    // inverse of the trunk's share of the mass matrix, column by column
    const K = this.K ??= new Float64Array(36), C = new Float64Array(36), e = new Float64Array(6);
    for (let c = 0; c < 6; c++) {
      for (let r = 0; r < 6; r++) for (let s = 0; s < 6; s++) C[r * 6 + s] = M[r * nv + s];
      e.fill(0); e[c] = 1;
      choleskySolve(C, e, 6);
      for (let r = 0; r < 6; r++) K[r * 6 + c] = e[r];
    }
    // the trunk speeds up by b0 + Bq x
    const { Bq, Gj, T, t0 } = this, G = new Float64Array(6 * nx), b0 = this.b0 = new Float64Array(6);
    Gj.fill(0, 0, n * nx);
    for (let r = 0; r < 6; r++) for (let j = 0; j < n; j++) G[r * nx + j] = -M[r * nv + 6 + j];
    const P = this.J;
    corners.forEach((corner, k) => {
      model.point(corner.piece, corner.at, P, 0);
      const { grip: mu, along: u, rolls = mu } = corner, v = [-u[1], u[0]];                   // rolls: grip along u, next to none for a wheel
      const edges = corner.edges ?? [[rolls * u[0], rolls * u[1]], [-rolls * u[0], -rolls * u[1]], [mu * v[0], mu * v[1]], [-mu * v[0], -mu * v[1]]];
      edges.forEach(([x, y], d) => {
        const col = n + 4 * k + d;
        for (let r = 0; r < 6; r++) G[r * nx + col] = P[r] * x + P[nv + r] * y + P[2 * nv + r];
        for (const i of model.paths[corner.piece]) { const j = 5 + i; Gj[(i - 1) * nx + col] = P[j] * x + P[nv + j] * y + P[2 * nv + j]; }
      });
    });
    for (let r = 0; r < 6; r++) {
      let s = 0;
      for (let c = 0; c < 6; c++) s -= K[r * 6 + c] * h[c];
      b0[r] = s;
      for (let c = 0; c < nx; c++) { let v = 0; for (let d = 0; d < 6; d++) v += K[r * 6 + d] * G[d * nx + c]; Bq[r * nx + c] = v; }
    }
    // joint torques are t0 + T x
    for (let i = 0; i < n; i++) {
      const a = (6 + i) * nv;
      let s = h[6 + i];
      for (let d = 0; d < 6; d++) s += M[a + d] * b0[d];
      t0[i] = s;
      for (let c = 0; c < nx; c++) {
        let v = c < n ? M[a + 6 + c] : 0;
        for (let d = 0; d < 6; d++) v += M[a + d] * Bq[d * nx + c];
        T[i * nx + c] = v - Gj[i * nx + c];
      }
    }
    return this;
  }

  /** A wish: J (one row over all speeds of the model) times the speeding up should be `want`. */
  wish(J, row, want, weight) {
    if (!(weight > 0)) return;
    const { A, B, Bq, b0, n, nx, model: { nv } } = this, a = this.rows * nx, k = Math.sqrt(weight), o = row * nv;
    if (this.rows >= MOST_ROWS) throw new Error('too many wishes');
    let r = want;
    for (let c = 0; c < n; c++) A[a + c] = J[o + 6 + c];
    A.fill(0, a + n, a + nx);
    for (let d = 0; d < 6; d++) {
      const j = J[o + d];
      if (!j) continue;
      r -= j * b0[d];
      for (let c = 0; c < nx; c++) A[a + c] += j * Bq[d * nx + c];
    }
    for (let c = 0; c < nx; c++) A[a + c] *= k;
    B[this.rows++] = r * k;
  }

  /** A joint should speed up by `want`. */
  joint(i, want, weight) { const { H, g, nx } = this; H[i * nx + i] += weight; g[i] += weight * want; }

  /** ground: Corner k carries N, as far as nothing else asks for another share. */
  share(k, N, weight) { const { H, g, n, nx } = this, a = n + 4 * k; for (let i = a; i < a + 4; i++) { g[i] += weight * N; for (let j = a; j < a + 4; j++) H[i * nx + j] += weight; } }

  /** Pushes cost a little, so that they are shared out. */
  thrift(weight) { const { H, n, nx } = this; for (let c = n; c < nx; c++) H[c * nx + c] += weight + (this.corners[(c - n) >> 2].shy ?? 0); }

  /**
   * limits: { lo, hi } torques. Returns { tau, push: [N of every corner], acc }.
   * What a motor can't give and a floor that would have to pull cost so much that they do not happen. That makes the cost a bowl
   * put together from pieces of parabolas: Newton's step for the piece it stands on, shortened until the cost falls, always ends
   * at the bottom, mostly after two or three steps.
   */
  solve({ lo, hi }) {
    const { A, B, H, g, H1, g1, nx, n, rows, x, T, t0, corners } = this;
    for (let r = 0; r < rows; r++) {
      const a = r * nx;
      for (let i = 0; i < nx; i++) {
        const v = A[a + i];
        if (!v) continue;
        g[i] += v * B[r];
        for (let j = 0; j <= i; j++) H[i * nx + j] += v * A[a + j];
      }
    }
    for (let i = 0; i < nx; i++) { H[i * nx + i] += 1e-8; for (let j = 0; j < i; j++) H[j * nx + i] = H[i * nx + j]; }
    const tau = this.tau ??= new Float64Array(n), dear = this.dear ??= new Float64Array(n), x1 = this.x1?.length >= nx ? this.x1 : (this.x1 = new Float64Array(this.x.length)), x2 = this.x2?.length >= nx ? this.x2 : (this.x2 = new Float64Array(this.x.length));
    for (let j = 0; j < n; j++) dear[j] = (300 * (H[j * nx + j] + 1)) / Math.max(T[j * nx + j] ** 2, 1e-8);
    const side = new Int8Array(n), off = new Uint8Array(nx), pull = (c) => 3000 * H[c * nx + c];
    const look = (y) => { for (let j = 0; j < n; j++) { let q = t0[j]; const t = j * nx; for (let c = 0; c < nx; c++) q += T[t + c] * y[c]; tau[j] = q; } };
    /** Cost at y, and which limits it breaks. */
    const cost = (y, note) => {
      let f = 0;
      for (let i2 = 0; i2 < nx; i2++) { const yi = y[i2]; if (!yi) continue; let q = 0; const a = i2 * nx; for (let j = 0; j < nx; j++) q += H[a + j] * y[j]; f += yi * (0.5 * q - g[i2]); }
      look(y);
      for (let j = 0; j < n; j++) { const over = tau[j] > hi[j] ? tau[j] - hi[j] : tau[j] < lo[j] ? tau[j] - lo[j] : 0; if (over) f += 0.5 * dear[j] * over * over; if (note) side[j] = Math.sign(over); }
      for (let c = n; c < nx; c++) { const bad = y[c] < 0; if (bad) f += 0.5 * pull(c) * y[c] * y[c]; if (note) off[c] = bad ? 1 : 0; }
      return f;
    };
    const newton = () => {
      for (let a = 0; a < nx; a++) { g1[a] = g[a]; for (let b = 0; b <= a; b++) H1[a * nx + b] = H[a * nx + b]; if (off[a]) H1[a * nx + a] += pull(a); }
      for (let j = 0; j < n; j++) {
        if (!side[j]) continue;
        const want = (side[j] > 0 ? hi[j] : lo[j]) - t0[j], t = j * nx;
        for (let a = 0; a < nx; a++) { const v = dear[j] * T[t + a]; if (!v) continue; g1[a] += v * want; for (let b = 0; b <= a; b++) H1[a * nx + b] += v * T[t + b]; }
      }
      return choleskySolve(H1, g1, nx);
    };
    // begin with the limits that were reached last time
    corners.forEach(({ key }, k) => { const was = this.set.get(key); if (was) for (let d = 0; d < 4; d++) off[n + 4 * k + d] = was[d]; });
    if (this.sides?.length === n) side.set(this.sides);
    let tries = 0, done = false;
    x1.fill(0, 0, nx);
    // How far to go: down to the lowest point of the line, not by halves. Where a dozen motors reach their limits at once the good step is a hundredth of the way; ten
    // halvings that found nothing used to end the search there, and a body that was to sink was told to jump.
    const Td = this.Td?.length >= n ? this.Td : (this.Td = new Float64Array(n));
    const along = () => {
      let a0 = 0, a1 = 0;
      for (let i = 0; i < nx; i++) x2[i] = g1[i] - x1[i];
      for (let i = 0; i < nx; i++) { const d = x2[i]; if (!d) continue; let p = -g[i], q = 0; const a = i * nx; for (let j = 0; j < nx; j++) { p += H[a + j] * x1[j]; q += H[a + j] * x2[j]; } a0 += d * p; a1 += d * q; }
      look(x1);
      for (let j = 0; j < n; j++) { let q = 0; const t = j * nx; for (let c = 0; c < nx; c++) q += T[t + c] * x2[c]; Td[j] = q; }
      const slope = (s) => {
        let f = a0 + s * a1;
        for (let j = 0; j < n; j++) { const q = tau[j] + s * Td[j], over = q > hi[j] ? q - hi[j] : q < lo[j] ? q - lo[j] : 0; if (over) f += dear[j] * over * Td[j]; }
        for (let c = n; c < nx; c++) { const q = x1[c] + s * x2[c]; if (q < 0) f += pull(c) * q * x2[c]; }
        return f;
      };
      const down = slope(0);
      if (!(down < 0)) return 0;
      if (slope(1) <= 1e-9 * -down) return 1;
      let a = 0, b = 1;
      for (let k = 0; k < 30; k++) { const m = 0.5 * (a + b); if (slope(m) > 0) b = m; else a = m; }
      return b;
    };
    for (; tries < 40 && !done; tries++) {
      if (!newton()) { this.failed = (this.failed ?? 0) + 1; if (!tries) return null; break; }
      const step = tries ? along() : 1, was = off.slice(), wasSide = side.slice();
      for (let c = 0; c < nx; c++) x1[c] += step * (g1[c] - x1[c]);
      cost(x1, true);
      done = step === 0 || (step === 1 && was.every((v, c) => v === off[c]) && wasSide.every((v, j) => v === side[j]));
    }
    cost(x1, true);
    for (let c = 0; c < nx; c++) x[c] = x1[c];
    this.tries = tries;
    this.sides = side.slice();
    const push = new Float64Array(corners.length);
    this.set.clear();
    corners.forEach(({ key }, k) => {
      const at = n + 4 * k;
      this.set.set(key, [off[at], off[at + 1], off[at + 2], off[at + 3]]);
      for (let d = 0; d < 4; d++) { if (x[at + d] < 0) x[at + d] = 0; push[k] += x[at + d]; }
    });
    for (let j = 0; j < n; j++) tau[j] = Math.min(hi[j], Math.max(lo[j], tau[j]));
    return { tau, push, acc: x };
  }
}
