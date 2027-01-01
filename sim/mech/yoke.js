// Servos that keep an angle by themselves, more than one of them on the same body: what each of them has to move.
//
// The gears work out what a drive must give its link so that both turn at one speed, and for that they need to know what hangs on the hinge. Taken one by
// one, every servo of a walker reckons as if the piece it is bolted to stood still. It does not: that piece is a thigh of 80 g with another servo at its
// other end, or a trunk that five more legs push at the same moment. Each corrected the whole error, together they corrected it twice, and from one step
// to the next the legs shook with full current until the teeth went.
//
// So they are reckoned together. H is the mass matrix of the whole tree (model.js), k the hinges on servos and u everything else that can move, the trunk
// in the air included:
//       L = Hkk - Hku Huu^-1 Huk            torques = L (speeds wanted - speeds now) / dt
// moves every hinge by exactly what was asked, whatever hangs on it. What the floor adds is a load like any other, which the gears notice by themselves.

import { Model } from './model.js';

export class Yoke {
  /** train: the Drivetrain of this machine. */
  constructor(machine, train) { Object.assign(this, { machine, train, build: -1, sorted: -1, model: null, L: null, d: null, nodes: [] }); }

  /** Weights and places as they are now. Every other step is enough. */
  look() {
    const { machine, train } = this;
    if (this.sorted !== train.sorted || this.build !== machine.build || this.model?.links.some(({ link }) => link.loose)) this.gather();
    const { model, rows, rest, nodes } = this, k = rows.length;
    if (k < 2) return;
    model.read().dynamics();
    const { M: H, nv } = model, r = rest.length, { A, B, L } = this;
    for (let i = 0; i < r; i++) { for (let j = 0; j <= i; j++) A[i * r + j] = H[rest[i] * nv + rest[j]]; for (let j = 0; j < k; j++) B[i * k + j] = H[rest[i] * nv + rows[j]]; }
    // A = C Cᵗ, B becomes C^-1 B, and L = Hkk - Bᵗ B
    for (let i = 0; i < r; i++) {
      for (let j = 0; j <= i; j++) { let s = A[i * r + j]; for (let e = 0; e < j; e++) s -= A[i * r + e] * A[j * r + e]; A[i * r + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / A[j * r + j]; }
      for (let j = 0; j < k; j++) { let s = B[i * k + j]; for (let e = 0; e < i; e++) s -= A[i * r + e] * B[e * k + j]; B[i * k + j] = s / A[i * r + i]; }
    }
    for (let i = 0; i < k; i++) for (let j = 0; j <= i; j++) { let s = H[rows[i] * nv + rows[j]]; for (let e = 0; e < r; e++) s -= B[e * k + i] * B[e * k + j]; L[i * k + j] = L[j * k + i] = s; }
    for (let i = 0; i < k; i++) nodes[i].M = Math.max(L[i * k + i], 1e-8);
  }

  gather() {
    const { machine, train } = this, model = this.model = new Model(machine);
    this.sorted = train.sorted; this.build = machine.build;
    const all = train.keepers.map((n) => ({ n, i: model.of.get(n.link) })).filter(({ i }) => i > 0);
    this.nodes = all.map(({ n }) => n); this.rows = all.map(({ i }) => 5 + i);
    const own = new Set(this.rows), k = all.length;
    this.rest = Array.from({ length: model.nv }, (_, i) => i).filter((i) => !own.has(i));
    const r = this.rest.length;
    Object.assign(this, { A: new Float64Array(r * r), B: new Float64Array(r * k), L: new Float64Array(k * k), d: new Float64Array(k) });
    train.bind(k > 1 ? this : null);
  }
}
