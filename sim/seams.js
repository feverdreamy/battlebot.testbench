// The hot loop of form.js: what every seam and joint of a skeleton pulls and pushes, and where it gives.
//
// It runs some fifty times a step for some hundred seams, so everything lies in flat arrays and nothing is allocated.
// One seam takes W numbers, in the order of AT:
//   arms from both cells' middles to the seam (their own frames), the seam's axes n u v as columns (frame of the first),
//   stiffness, limits, and what has happened to it so far.

export const AT = {
  a: 0, b: 3, B: 6, kn: 15, ks: 16, kt: 17, k1: 18, k2: 19, pull: 20, push: 21, fold: 22, shear: 23, T: 24, M1: 25, M2: 26,
  gap: 27, keeps: 28, kind: 29, moved: 30, bent: 33, rate: 36, work: 37, tear: 38, pressed: 39, load: 40, fresh: 41, kinkU: 42, kinkV: 43,
};
export const W = 44;
export const OWN = 0, JOINT = 1, AXLE = 2;
export const DAMP = 0.45;           // of the small step: takes the ringing out of the seams, not the motion

/**
 * Adds the forces of all seams to f and t. s: { K, ends, live, open, x, v, w, r, f, t }.
 * Returns the joules that went into new shape. Seams that have had too much go to s.gone. What the damping takes out of the
 * ringing goes to s.rang (J, by the speeds at the beginning of the small step: good to a tenth or two).
 *
 * A seam that flows in this small step gets no damping on top: that would be extra strength out of nowhere, and more of
 * it the fewer small steps there are.
 */
export function pullSeams(s, h) {
  const { K, ends, live, open, x, v, w, r, f, t } = s;
  const n = live.length, c = DAMP * h;
  let spent = 0, rung = 0;
  for (let e = 0; e < n; e++) {
    if (live[e] === 0 && open[e] === 0) continue;
    const k = e * W, ci = ends[2 * e], cj = ends[2 * e + 1], i = 3 * ci, j = 3 * cj, p = 9 * ci, q = 9 * cj;
    const r0 = r[p], r1 = r[p + 1], r2 = r[p + 2], r3 = r[p + 3], r4 = r[p + 4], r5 = r[p + 5], r6 = r[p + 6], r7 = r[p + 7], r8 = r[p + 8];
    const s0 = r[q], s1 = r[q + 1], s2 = r[q + 2], s3 = r[q + 3], s4 = r[q + 4], s5 = r[q + 5], s6 = r[q + 6], s7 = r[q + 7], s8 = r[q + 8];
    // Arms from both middles to the seam, and the gap between their ends.
    const a0 = K[k], a1 = K[k + 1], a2 = K[k + 2], b0 = K[k + 3], b1 = K[k + 4], b2 = K[k + 5];
    const ax = r0 * a0 + r1 * a1 + r2 * a2, ay = r3 * a0 + r4 * a1 + r5 * a2, az = r6 * a0 + r7 * a1 + r8 * a2;
    const bx = s0 * b0 + s1 * b1 + s2 * b2, by = s3 * b0 + s4 * b1 + s5 * b2, bz = s6 * b0 + s7 * b1 + s8 * b2;
    const gx = x[j] + bx - x[i] - ax, gy = x[j + 1] + by - x[i + 1] - ay, gz = x[j + 2] + bz - x[i + 2] - az;
    const n0 = K[k + 6], u0 = K[k + 7], n1 = K[k + 9], u1 = K[k + 10], n2 = K[k + 12], u2 = K[k + 13];
    const nx = r0 * n0 + r1 * n1 + r2 * n2, ny = r3 * n0 + r4 * n1 + r5 * n2, nz = r6 * n0 + r7 * n1 + r8 * n2;
    const ux = r0 * u0 + r1 * u1 + r2 * u2, uy = r3 * u0 + r4 * u1 + r5 * u2, uz = r6 * u0 + r7 * u1 + r8 * u2;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    // How far the second cell has turned against the first, as a vector (rad).
    let ox = s6 * r3 + s7 * r4 + s8 * r5 - s3 * r6 - s4 * r7 - s5 * r8;
    let oy = s0 * r6 + s1 * r7 + s2 * r8 - s6 * r0 - s7 * r1 - s8 * r2;
    let oz = s3 * r0 + s4 * r1 + s5 * r2 - s0 * r3 - s1 * r4 - s2 * r5;
    const sine = Math.sqrt(ox * ox + oy * oy + oz * oz) / 2;
    let turn = 0.5;
    if (sine > 0.02) turn = Math.atan2(sine, (s0 * r0 + s1 * r1 + s2 * r2 + s3 * r3 + s4 * r4 + s5 * r5 + s6 * r6 + s7 * r7 + s8 * r8 - 1) / 2) / (2 * sine);
    ox *= turn; oy *= turn; oz *= turn;

    const kn = K[k + 15], ks = K[k + 16], k1 = K[k + 18], k2 = K[k + 19];
    let Fn = kn * (gx * nx + gy * ny + gz * nz - K[k + 30]);
    let Fu = ks * (gx * ux + gy * uy + gz * uz - K[k + 31]);
    let Fv = ks * (gx * vx + gy * vy + gz * vz - K[k + 32]);
    if (live[e] === 0) {
      // Torn, but the faces still lie on each other: they carry a push for as long as they are opposite each other.
      if (Fn >= 0) continue;
      const slid = Math.abs(gx * ux + gy * uy + gz * uz) + Math.abs(gx * vx + gy * vy + gz * vz);
      if (slid > K[k + 27]) { open[e] = 0; continue; }
      const rate = ((v[j] - v[i]) * nx + (v[j + 1] - v[i + 1]) * ny + (v[j + 2] - v[i + 2]) * nz);
      const P = Math.max(-K[k + 21], Math.min(0, Fn + c * kn * rate)), Px = P * nx, Py = P * ny, Pz = P * nz;
      const cx = ax + gx, cy = ay + gy, cz = az + gz;
      rung += (P - Math.max(-K[k + 21], Fn)) * rate;
      f[i] += Px; f[i + 1] += Py; f[i + 2] += Pz;
      f[j] -= Px; f[j + 1] -= Py; f[j + 2] -= Pz;
      t[i] += cy * Pz - cz * Py; t[i + 1] += cz * Px - cx * Pz; t[i + 2] += cx * Py - cy * Px;
      t[j] -= by * Pz - bz * Py; t[j + 1] -= bz * Px - bx * Pz; t[j + 2] -= bx * Py - by * Px;
      open[e] = 2;
      continue;
    }
    let Tn = 0, still = 1;
    let Tu = k1 * (ox * ux + oy * uy + oz * uz - K[k + 34]);
    let Tv = k2 * (ox * vx + oy * vy + oz * vz - K[k + 35]);
    const axle = K[k + 29] === AXLE;
    if (axle) {
      // A bearing does not care how far the shaft has turned in it, only whether both still point the same way. Taken from
      // the whole turn, as for metal, the spring would lag behind the rotor and drive it.
      const mx = s0 * n0 + s1 * n1 + s2 * n2, my = s3 * n0 + s4 * n1 + s5 * n2, mz = s6 * n0 + s7 * n1 + s8 * n2;
      const lx = ny * mz - nz * my, ly = nz * mx - nx * mz, lz = nx * my - ny * mx;
      Tu = k1 * (lx * ux + ly * uy + lz * uz);
      Tv = k2 * (lx * vx + ly * vy + lz * vz);
      // What turns it back so that not a joule is made on the way, askew as it may be.
      Tn = -Tu * (mx * ux + my * uy + mz * uz) - Tv * (mx * vx + my * vy + mz * vz);
      const straight = nx * mx + ny * my + nz * mz;
      Tu *= straight; Tv *= straight;
    } else {
      Tn = K[k + 17] * (ox * nx + oy * ny + oz * nz - K[k + 33]);
      const keep = yields(K, k, Fn, Fu, Fv, Tn, Tu, Tv);
      if (keep < 1 || along < 1) {
        spent += K[k + 41];
        if (keep === 0) { live[e] = 0; s.gone.push(e); open[e] = K[k + 29] === JOINT && K[k + 21] > 1e14 ? 1 : 0; continue; }
        Fn *= along; Fu *= keep; Fv *= keep; Tn *= along; Tu *= keep; Tv *= keep;
        still = 0;
      }
    }
    // Everything acts at one place, the end of the second cell's arm: then what the springs give back is what went in,
    // however far the seam has moved.
    const cx = ax + gx, cy = ay + gy, cz = az + gz;
    // Against how fast the two sides part.
    const wix = w[i], wiy = w[i + 1], wiz = w[i + 2], wjx = w[j], wjy = w[j + 1], wjz = w[j + 2];
    const px = v[j] + wjy * bz - wjz * by - v[i] - wiy * cz + wiz * cy;
    const py = v[j + 1] + wjz * bx - wjx * bz - v[i + 1] - wiz * cx + wix * cz;
    const pz = v[j + 2] + wjx * by - wjy * bx - v[i + 2] - wix * cy + wiy * cx;
    const parts = px * nx + py * ny + pz * nz, cs = still * c * ks, cn = (still * c * kn - cs) * parts, cw = still * c * (k1 < k2 ? k1 : k2);
    const Fx = Fn * nx + Fu * ux + Fv * vx + cs * px + cn * nx;
    const Fy = Fn * ny + Fu * uy + Fv * vy + cs * py + cn * ny;
    const Fz = Fn * nz + Fu * uz + Fv * vz + cs * pz + cn * nz;
    let dx = wjx - wix, dy = wjy - wiy, dz = wjz - wiz;
    if (axle) { const roll = dx * nx + dy * ny + dz * nz; dx -= roll * nx; dy -= roll * ny; dz -= roll * nz; }
    rung += cs * (px * px + py * py + pz * pz) + cn * parts + cw * (dx * dx + dy * dy + dz * dz);
    let Mx = Tn * nx + Tu * ux + Tv * vx, My = Tn * ny + Tu * uy + Tv * vy, Mz = Tn * nz + Tu * uz + Tv * vz;
    if (!axle) {
      // The spring is wound along the vector o of the whole turn, and that does not grow like the turning when it is bent over
      // two axes at once: what turns the cells is M + o x M / 2 + b o x (o x M). Else a sheet folded this way and that makes energy.
      const oo = ox * ox + oy * oy + oz * oz;
      if (oo > 1e-5) {
        const half = Math.sqrt(oo) / 2, b = half < 0.05 ? 1 / 12 : (1 - half / Math.tan(half)) / oo;
        const qx = oy * Mz - oz * My, qy = oz * Mx - ox * Mz, qz = ox * My - oy * Mx;
        Mx += 0.5 * qx + b * (oy * qz - oz * qy); My += 0.5 * qy + b * (oz * qx - ox * qz); Mz += 0.5 * qz + b * (ox * qy - oy * qx);
      }
    }
    Mx += cw * dx; My += cw * dy; Mz += cw * dz;
    f[i] += Fx; f[i + 1] += Fy; f[i + 2] += Fz;
    f[j] -= Fx; f[j + 1] -= Fy; f[j + 2] -= Fz;
    t[i] += cy * Fz - cz * Fy + Mx; t[i + 1] += cz * Fx - cx * Fz + My; t[i + 2] += cx * Fy - cy * Fx + Mz;
    t[j] -= by * Fz - bz * Fy + Mx; t[j + 1] -= bz * Fx - bx * Fz + My; t[j + 2] -= bx * Fy - by * Fx + Mz;
  }
  s.rang += rung * h;
  return spent;
}

/**
 * Does this seam give? Returns the share of the springy load it really carries: 1 while it springs, 0 when it is through.
 *
 *   (N / Np)² + (S / Sp)² + (T / Tp)² + √((M1 / Mp1)² + (M2 / Mp2)²) ≤ 1
 *
 * Beyond that it flows: what the spring asks for more becomes its new shape, and the work goes into heat.
 */
function yields(K, k, Fn, Fu, Fv, Tn, Tu, Tv) {
  if (K[k + 29] === JOINT && K[k + 22] > 0) return slides(K, k, K[k + 22], Fn, Fu, Fv, Tn, Tu, Tv);
  const own = K[k + 29] === OWN, rate = K[k + 36], gap = K[k + 27], crushed = -K[k + 30];
  let push = K[k + 21], bend = rate;
  if (own) {
    if (Fn < 0 && crushed > 0) {
      // The first buckle costs the most, then it folds at its own steady force until all folds lie on each other.
      const first = 1 - crushed / (0.05 * gap), fold = K[k + 22];
      push = first > 0 ? fold + (push - fold) * first : fold;
      if (crushed > 0.65 * gap) push *= 1 + 60 * (crushed / gap - 0.65);
    }
    // What it was bent by in earlier blows counts as well (kinkU, kinkV).
    const ku = K[k + 34] + K[k + 42], kv = K[k + 35] + K[k + 43], kink = Math.sqrt(ku * ku + kv * kv), keeps = K[k + 28];
    bend *= keeps + (1 - keeps) / (1 + 12 * kink);
  }
  const N = Fn / ((Fn < 0 ? push : K[k + 20]) * rate), S = (Fu * Fu + Fv * Fv) / (K[k + 23] * K[k + 23] * rate * rate), T = Tn / (K[k + 24] * rate);
  const m1 = Tu / K[k + 25], m2 = Tv / K[k + 26], m = Math.sqrt(m1 * m1 + m2 * m2) / bend, a = N * N + S + T * T;
  if (a + m > K[k + 40]) K[k + 40] = a + m;
  if (a + m <= 1) return along = 1;
  const keep = a < 1e-12 ? 1 / m : (Math.sqrt(m * m + 4 * a) - m) / (2 * a), g = 1 - keep;
  const dn = g * Fn / K[k + 15], du = g * Fu / K[k + 16], dv = g * Fv / K[k + 16];
  const tn = g * Tn / K[k + 17], tu = g * Tu / K[k + 18], tv = g * Tv / K[k + 19];
  K[k + 30] += dn; K[k + 31] += du; K[k + 32] += dv; K[k + 33] += tn; K[k + 34] += tu; K[k + 35] += tv;
  const J = keep * (Fn * dn + Fu * du + Fv * dv + Tn * tn + Tu * tu + Tv * tv);
  K[k + 41] = J;
  K[k + 37] += J;
  // Pressed together it folds and doesn't tear.
  if (own && Fn < 0 && crushed > 0) K[k + 39] += keep * Fn * dn;
  return along = K[k + 37] - K[k + 39] > K[k + 38] ? 0 : keep;
}

// What is left of the push along the axis of a seam and of the turning round it. Only a seat has a number of its own there.
let along = 1;

/**
 * A shaft in its bore, a hub on its seat. Along the bore and round it only the grip holds it, across it the bore does, and
 * each gives by itself: what slides does not go sideways. L: m of seat. The less of it is left the less it holds, and what
 * has slid out is out.
 */
function slides(K, k, L, Fn, Fu, Fv, Tn, Tu, Tv) {
  const left = 1 - Math.abs(K[k + 30]) / L;
  K[k + 41] = 0;
  if (left < 0.05) return along = 0;
  const n = Fn / (K[k + 20] * left), t = Tn / (K[k + 24] * left), grip = Math.sqrt(n * n + t * t);
  const S = (Fu * Fu + Fv * Fv) / (K[k + 23] * K[k + 23] * left * left), m1 = Tu / K[k + 25], m2 = Tv / K[k + 26], m = Math.sqrt(m1 * m1 + m2 * m2) / (left * left), full = Math.max(grip, S + m);
  if (full > K[k + 40]) K[k + 40] = full;
  let keep = 1;
  along = 1;
  if (grip > 1) {
    along = 1 / grip;
    const g = 1 - along, dn = g * Fn / K[k + 15], tn = g * Tn / K[k + 17], J = along * (Fn * dn + Tn * tn);
    K[k + 30] += dn; K[k + 33] += tn;
    K[k + 41] = J; K[k + 37] += J; K[k + 39] += J;                       // rubbing, that tears nothing
  }
  if (S + m > 1) {
    keep = S < 1e-12 ? 1 / m : (Math.sqrt(m * m + 4 * S) - m) / (2 * S);
    const g = 1 - keep, du = g * Fu / K[k + 16], dv = g * Fv / K[k + 16], tu = g * Tu / K[k + 18], tv = g * Tv / K[k + 19], J = keep * (Fu * du + Fv * dv + Tu * tu + Tv * tv);
    K[k + 31] += du; K[k + 32] += dv; K[k + 34] += tu; K[k + 35] += tv;
    K[k + 41] += J; K[k + 37] += J;
    if (K[k + 37] - K[k + 39] > K[k + 38]) return along = 0;
  }
  return keep;
}
