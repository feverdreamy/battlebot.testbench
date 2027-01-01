// The mech as mechanics sees it: a tree of heavy pieces on joints, read from the machine in the box as it is at this moment.
//
// Nothing in here knows about legs. It gives the mass matrix, what gravity and swing ask of every joint, and how any point of any
// piece moves when a joint turns (its Jacobian). Every piece has a place and a speed of its own in the engine, so these are taken
// as they are; joints only say which way things can move from there.
//
//   v = [vx vy vz of the centre of the trunk, wx wy wz of the trunk, then one rate for every joint]          M(q) a + h = joint torques + pushes from outside
//
// World axes, SI units. Matrices are flat, row by row.

import { GRAVITY } from '../world.js';

const { abs } = Math;

export class Model {
  /** machine: sim/machine.js. A link that has come off, and what hangs on it, is left out; weld: links to be taken for part of their parent. */
  constructor(machine) {
    this.machine = machine;
    this.build = machine.build;
    this.links = [];                                             // the pieces, parents before children
    this.of = new Map();                                         // link index -> number of the piece
    const add = (link, parent) => {
      const i = this.links.length;
      this.of.set(link.index, i);
      this.links.push({ link, body: link.body, parent, joint: -1, at: link.at, axis: link.axis });
    };
    add(machine.links[0], -1);
    for (let grew = true; grew;) {
      grew = false;
      for (const link of machine.links) {
        if (this.of.has(link.index) || link.virtual || link.loose || !link.parent || !link.joint) continue;
        const parent = this.of.get(link.parent.index);
        if (parent === undefined) continue;
        add(link, parent);
        grew = true;
      }
    }
    this.rotors = null;                                          // kg m² of rotors behind gears that turn with a joint alone and weigh on nothing else, one for each joint
    const n = this.links.length - 1;
    this.n = n;
    this.nv = n + 6;
    this.links.forEach((l, i) => { l.joint = i - 1; });
    // joints on the way from the trunk to each piece
    this.paths = this.links.map((l, i) => { const out = []; for (let k = i; k > 0; k = this.links[k].parent) out.push(k); return out; });
    const F = (k) => new Float64Array(k);
    Object.assign(this, {
      M: F(this.nv * this.nv), h: F(this.nv), q: F(n), w: F(n),
      ax: F(3 * (n + 1)), p: F(3 * (n + 1)), c: F(3 * (n + 1)),
      S: F(6 * (n + 1)), I: F(10 * (n + 1)), f: F(6 * (n + 1)), al: F(3 * (n + 1)), ac: F(3 * (n + 1)),
      com: [0, 0, 0], vel: [0, 0, 0], L: [0, 0, 0], mass: 0,
    });
  }

  /** Reads places and speeds. Cheap: call it as often as the controller runs. */
  read() {
    const { links, ax, p, c, machine, S } = this, o = links[0].body.com;
    let m = 0;
    const com = [0, 0, 0], vel = [0, 0, 0];
    links.forEach(({ link, body, parent, at, axis }, i) => {
      const k = 3 * i;
      for (let a = 0; a < 3; a++) { c[k + a] = body.com[a]; com[a] += body.mass * body.com[a]; vel[a] += body.mass * body.vel[a]; }
      m += body.mass;
      if (parent < 0) return;
      const up = links[parent].body, A = up.dirToWorld(axis), P = up.toWorld(at);
      for (let a = 0; a < 3; a++) { ax[k + a] = A[a]; p[k + a] = P[a]; }
      const [x, y, z] = [P[0] - o[0], P[1] - o[1], P[2] - o[2]], s = 6 * i;
      S[s] = A[0]; S[s + 1] = A[1]; S[s + 2] = A[2];
      S[s + 3] = y * A[2] - z * A[1]; S[s + 4] = z * A[0] - x * A[2]; S[s + 5] = x * A[1] - y * A[0];
      this.q[i - 1] = machine.q[link.index];
      this.w[i - 1] = machine.w[link.index];
    });
    this.mass = m;
    this.o = o;
    for (let a = 0; a < 3; a++) { com[a] /= m; vel[a] /= m; }
    this.com = com;
    this.vel = vel;
    return this;
  }

  /** Mass matrix and bias forces. Rotors that ride on a piece (a saw, a flywheel) count with their angular momentum. */
  dynamics() {
    const { links, S, M, h, I, f, al, ac, c, ax, p, o, nv, w } = this, N = links.length;
    M.fill(0);
    // each piece about the centre of the trunk: m, m c, and its inertia there (xx yy zz xy xz yz)
    for (let i = 0; i < N; i++) {
      const { body } = links[i], k = 10 * i, m = body.mass;
      const x = c[3 * i] - o[0], y = c[3 * i + 1] - o[1], z = c[3 * i + 2] - o[2];
      const J = worldInertia(body);
      I[k] = m; I[k + 1] = m * x; I[k + 2] = m * y; I[k + 3] = m * z;
      I[k + 4] = J[0] + m * (y * y + z * z); I[k + 5] = J[4] + m * (x * x + z * z); I[k + 6] = J[8] + m * (x * x + y * y);
      I[k + 7] = J[1] - m * x * y; I[k + 8] = J[2] - m * x * z; I[k + 9] = J[5] - m * y * z;
      // turning and speeding up that is there although no joint speeds up
      const a = 3 * i, wb = body.ang, up = links[i].parent;
      if (up < 0) { al[a] = al[a + 1] = al[a + 2] = 0; ac[a] = ac[a + 1] = 0; ac[a + 2] = GRAVITY; } else {
        const wp = links[up].body.ang, r = w[i - 1], A0 = ax[a] * r, A1 = ax[a + 1] * r, A2 = ax[a + 2] * r, u = 3 * up;
        al[a] = al[u] + wp[1] * A2 - wp[2] * A1;
        al[a + 1] = al[u + 1] + wp[2] * A0 - wp[0] * A2;
        al[a + 2] = al[u + 2] + wp[0] * A1 - wp[1] * A0;
        const P = [p[a] - c[u], p[a + 1] - c[u + 1], p[a + 2] - c[u + 2]], C = [c[a] - p[a], c[a + 1] - p[a + 1], c[a + 2] - p[a + 2]];
        const e = turned(al, u, wp, P), g = turned(al, a, wb, C);
        for (let d = 0; d < 3; d++) ac[a + d] = ac[u + d] + e[d] + g[d];
      }
      const F0 = m * ac[a], F1 = m * ac[a + 1], F2 = m * ac[a + 2];
      let H0 = J[0] * wb[0] + J[1] * wb[1] + J[2] * wb[2], H1 = J[3] * wb[0] + J[4] * wb[1] + J[5] * wb[2], H2 = J[6] * wb[0] + J[7] * wb[1] + J[8] * wb[2];
      for (const s of body.spins) { const d = s.worldAxis, l = s.own * s.w; H0 += d[0] * l; H1 += d[1] * l; H2 += d[2] * l; }
      const n0 = J[0] * al[a] + J[1] * al[a + 1] + J[2] * al[a + 2] + wb[1] * H2 - wb[2] * H1;
      const n1 = J[3] * al[a] + J[4] * al[a + 1] + J[5] * al[a + 2] + wb[2] * H0 - wb[0] * H2;
      const n2 = J[6] * al[a] + J[7] * al[a + 1] + J[8] * al[a + 2] + wb[0] * H1 - wb[1] * H0;
      const s = 6 * i;
      f[s] = n0 + y * F2 - z * F1; f[s + 1] = n1 + z * F0 - x * F2; f[s + 2] = n2 + x * F1 - y * F0;
      f[s + 3] = F0; f[s + 4] = F1; f[s + 5] = F2;
    }
    for (let i = N - 1; i > 0; i--) {
      const k = 10 * i, u = 10 * links[i].parent, s = 6 * i, t = 6 * links[i].parent;
      // composite of everything beyond this joint, times what the joint does to it
      const W0 = S[s], W1 = S[s + 1], W2 = S[s + 2], V0 = S[s + 3], V1 = S[s + 4], V2 = S[s + 5];
      const [m, a, b, d, xx, yy, zz, xy, xz, yz] = I.subarray(k, k + 10);
      const G3 = m * V0 + W1 * d - W2 * b, G4 = m * V1 + W2 * a - W0 * d, G5 = m * V2 + W0 * b - W1 * a;
      const G0 = xx * W0 + xy * W1 + xz * W2 + b * V2 - d * V1, G1 = xy * W0 + yy * W1 + yz * W2 + d * V0 - a * V2, G2 = xz * W0 + yz * W1 + zz * W2 + a * V1 - b * V0;
      const row = 5 + i;
      h[row] = W0 * f[s] + W1 * f[s + 1] + W2 * f[s + 2] + V0 * f[s + 3] + V1 * f[s + 4] + V2 * f[s + 5];
      for (let j = i; j > 0; j = links[j].parent) {
        const r = 6 * j, x = S[r] * G0 + S[r + 1] * G1 + S[r + 2] * G2 + S[r + 3] * G3 + S[r + 4] * G4 + S[r + 5] * G5;
        M[row * nv + 5 + j] = x; M[(5 + j) * nv + row] = x;
      }
      const base = [G3, G4, G5, G0, G1, G2];
      for (let e = 0; e < 6; e++) { M[row * nv + e] = base[e]; M[e * nv + row] = base[e]; }
      for (let e = 0; e < 10; e++) I[u + e] += I[k + e];
      for (let e = 0; e < 6; e++) f[t + e] += f[s + e];
    }
    if (this.rotors) for (let i = 1; i < N; i++) M[(5 + i) * (nv + 1)] += this.rotors[i - 1];
    const [m, a, b, d, xx, yy, zz, xy, xz, yz] = I;
    // rows: force on the trunk, then turning
    const R = [[m, 0, 0, 0, d, -b], [0, m, 0, -d, 0, a], [0, 0, m, b, -a, 0], [0, -d, b, xx, xy, xz], [d, 0, -a, xy, yy, yz], [-b, a, 0, xz, yz, zz]];
    for (let r = 0; r < 6; r++) for (let e = 0; e < 6; e++) M[r * nv + e] = R[r][e];
    h[0] = f[3]; h[1] = f[4]; h[2] = f[5]; h[3] = f[0]; h[4] = f[1]; h[5] = f[2];
    return this;
  }

  /** Fills 3 rows of J (nv wide) with how a point P of piece i moves, and returns its acceleration when nothing speeds up. */
  point(i, P, J, row) {
    const { nv, o, paths, S } = this;
    J.fill(0, row * nv, (row + 3) * nv);
    const x = P[0] - o[0], y = P[1] - o[1], z = P[2] - o[2], a = row * nv, b = a + nv, c = b + nv;
    J[a] = J[b + 1] = J[c + 2] = 1;
    J[a + 4] = z; J[a + 5] = -y; J[b + 3] = -z; J[b + 5] = x; J[c + 3] = y; J[c + 4] = -x;
    for (const k of paths[i]) {
      const s = 6 * k, W0 = S[s], W1 = S[s + 1], W2 = S[s + 2], e = 5 + k;
      J[a + e] = S[s + 3] + W1 * z - W2 * y; J[b + e] = S[s + 4] + W2 * x - W0 * z; J[c + e] = S[s + 5] + W0 * y - W1 * x;
    }
    return this.drift(i, P);
  }

  /** The same for turning of piece i. */
  turn(i, J, row) {
    const { nv, paths, S, al } = this;
    J.fill(0, row * nv, (row + 3) * nv);
    const a = row * nv, b = a + nv, c = b + nv;
    J[a + 3] = J[b + 4] = J[c + 5] = 1;
    for (const k of paths[i]) { const s = 6 * k, e = 5 + k; J[a + e] = S[s]; J[b + e] = S[s + 1]; J[c + e] = S[s + 2]; }
    return [al[3 * i], al[3 * i + 1], al[3 * i + 2]];
  }

  drift(i, P) {
    const { c, ac, al, links } = this, a = 3 * i;
    const e = turned(al, a, links[i].body.ang, [P[0] - c[a], P[1] - c[a + 1], P[2] - c[a + 2]]);
    return [ac[a] + e[0], ac[a + 1] + e[1], ac[a + 2] + e[2] - GRAVITY];
  }

  /** Swing of the whole thing about its centre of mass, N m s. */
  spin() {
    const { links, com, vel } = this, L = [0, 0, 0];
    for (const { body } of links) {
      const r = [body.com[0] - com[0], body.com[1] - com[1], body.com[2] - com[2]], v = [body.vel[0] - vel[0], body.vel[1] - vel[1], body.vel[2] - vel[2]], H = body.spun(body.ang), m = body.mass;
      L[0] += H[0] + m * (r[1] * v[2] - r[2] * v[1]); L[1] += H[1] + m * (r[2] * v[0] - r[0] * v[2]); L[2] += H[2] + m * (r[0] * v[1] - r[1] * v[0]);
    }
    return L;
  }

  /** J: motion, height and spin. For the audit that nothing comes from nowhere. */
  energy() { return this.links.reduce((sum, { body }) => sum + body.energy() + body.mass * GRAVITY * body.com[2], 0); }
}

function turned(al, a, w, r) {
  const wr = w[0] * r[0] + w[1] * r[1] + w[2] * r[2], ww = w[0] * w[0] + w[1] * w[1] + w[2] * w[2];
  return [
    al[a + 1] * r[2] - al[a + 2] * r[1] + w[0] * wr - r[0] * ww,
    al[a + 2] * r[0] - al[a] * r[2] + w[1] * wr - r[1] * ww,
    al[a] * r[1] - al[a + 1] * r[0] + w[2] * wr - r[2] * ww,
  ];
}

const T = new Float64Array(9), J = new Float64Array(9);
function worldInertia({ rot: R, inertia: I }) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) T[r * 3 + c] = R[r * 3] * I[c] + R[r * 3 + 1] * I[c + 3] + R[r * 3 + 2] * I[c + 6];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) J[r * 3 + c] = T[r * 3] * R[c * 3] + T[r * 3 + 1] * R[c * 3 + 1] + T[r * 3 + 2] * R[c * 3 + 2];
  return J;
}

/** Solves A x = b for a symmetric positive A (n x n, flat); A is overwritten. False when it is not positive. */
export function choleskySolve(A, b, n, stride = n) {
  for (let j = 0; j < n; j++) {
    let d = A[j * stride + j];
    for (let k = 0; k < j; k++) d -= A[j * stride + k] ** 2;
    if (!(d > 1e-300)) return false;
    d = Math.sqrt(d);
    A[j * stride + j] = d;
    for (let i = j + 1; i < n; i++) {
      let s = A[i * stride + j];
      for (let k = 0; k < j; k++) s -= A[i * stride + k] * A[j * stride + k];
      A[i * stride + j] = s / d;
    }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * stride + k] * b[k]; b[i] = s / A[i * stride + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * stride + i] * b[k]; b[i] = s / A[i * stride + i]; }
  return true;
}

export { abs };
