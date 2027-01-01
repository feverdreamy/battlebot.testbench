// A body on one line of wheels: it stands as a broom stands on a hand, by driving the wheels under itself.
//
//   p  where the wheels stand, along the way they roll        e  how far the centre of mass is ahead of that
//   u  push of the motors at the treads, N
//
//   M c'' = F                       the floor pushes the whole body with F
//   F + m p'' = u                   what the motors give less what turns wheels and rotors faster (m: their inertia as mass at the tread)
//   I a'' = M g e - F h - spin p''  about the centre of mass; a: the lean, e = h a for the leans it can come back from
//
// Everything in it is mass, height and inertia of this body as it is at this moment. The gains follow from them; the only thing chosen is
// what counts as far: a third of its own height to the side, a tenth of it in lean, a third of its weight in push. The same for every body.

import { GRAVITY } from '../world.js';

/** x' = A x + B u for x = [p, p', e, e']. */
export function pendulum({ M, I, h, m = 0, r = 0.05, spin = null }) {
  const g = GRAVITY, k = (spin ?? m * r);
  // unknown: F, p'', e''   (1) F + m p'' = u   (2) p'' + e'' - F / M = 0   (3) I/h e'' + k p'' + h F = M g e
  const solve = (u, e) => {
    // p'' = F/M - e'';  F (1 + m/M) - m e'' = u;  (I/h - k) e'' + (h + k/M) F = M g e
    const a = 1 + m / M, b = -m, c = h + k / M, d = I / h - k, det = a * d - b * c, F = (u * d - b * M * g * e) / det, E = (a * M * g * e - c * u) / det;
    return { F, E, P: F / M - E };
  };
  const byU = solve(1, 0), byE = solve(0, 1);
  return {
    A: [0, 1, 0, 0, 0, 0, byE.P, 0, 0, 0, 0, 1, 0, 0, byE.E, 0],
    B: [0, byU.P, 0, byU.E],
    F: (u, e) => solve(u, e).F, solve,
  };
}

/** Feedback u = -K x that costs least, from the plain step by step Riccati equation. size: m; push: N that count as much as one size. */
export function gains(body) {
  const { M, h } = body, { A, B } = pendulum(body), w = Math.sqrt(GRAVITY / h), dt = 0.04 / w;
  const Q = [1 / (h / 3) ** 2, 1 / (w * h / 2) ** 2, 1 / (h / 10) ** 2, 1 / (w * h / 10) ** 2], R = 1 / (0.33 * M * GRAVITY) ** 2;
  // one step, to second order
  const Ad = new Float64Array(16), Bd = new Float64Array(4);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += A[i * 4 + k] * A[k * 4 + j]; Ad[i * 4 + j] = (i === j) + dt * A[i * 4 + j] + 0.5 * dt * dt * s; }
  for (let i = 0; i < 4; i++) { let s = 0; for (let k = 0; k < 4; k++) s += A[i * 4 + k] * B[k]; Bd[i] = dt * B[i] + 0.5 * dt * dt * s; }
  let P = new Float64Array(16), K = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) P[i * 5] = Q[i] * dt;
  for (let n = 0; n < 4000; n++) {
    const PA = new Float64Array(16), PB = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) PA[i * 4 + j] += P[i * 4 + k] * Ad[k * 4 + j]; for (let k = 0; k < 4; k++) PB[i] += P[i * 4 + k] * Bd[k]; }
    let s = R * dt;
    for (let k = 0; k < 4; k++) s += Bd[k] * PB[k];
    const next = [0, 0, 0, 0];
    for (let j = 0; j < 4; j++) { for (let k = 0; k < 4; k++) next[j] += Bd[k] * PA[k * 4 + j]; next[j] /= s; }
    // (A - B K)' P (A - B K) + K' R K + Q, kept symmetric: the shorter form drifts apart in the last digits
    const C = new Float64Array(16), PC = new Float64Array(16), N = new Float64Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) C[i * 4 + j] = Ad[i * 4 + j] - Bd[i] * next[j];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) PC[i * 4 + j] += P[i * 4 + k] * C[k * 4 + j];
    for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) { let v = (i === j ? Q[i] * dt : 0) + next[i] * R * dt * next[j]; for (let k = 0; k < 4; k++) v += 0.5 * (C[k * 4 + i] * PC[k * 4 + j] + C[k * 4 + j] * PC[k * 4 + i]); N[i * 4 + j] = N[j * 4 + i] = v; }
    let off = 0;
    for (let j = 0; j < 4; j++) off = Math.max(off, Math.abs(next[j] - K[j]) / (Math.abs(next[j]) + 1e-9));
    P = N; K = next;
    if (n > 50 && off < 1e-7) break;
  }
  return K;
}
