// Finding room for a hand among the parts of a robot. The robot is cut into cells of five millimetres once, and each cell knows which
// part runs through it. Only parts that are in their place already are in the way.
//   const space = new Space(robot);   { group, parts: [{ id, node, middle, size }] }      crew.space = space;
//   space.at(p)                             the part at this place of the hall, or null
//   space.crowded(p, r)                     how much of a ball of radius r is inside something, 0..1
import { Matrix4, Vector3 } from 'three';

const CELL = 0.005, STEP = CELL * 0.8;
const a = new Vector3(), b = new Vector3(), c = new Vector3(), l = new Vector3(), m = new Matrix4();
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// the middle of a ball, a shell half way out and one near its skin: no plate slips through between them
const BALL = [[0, 0, 0], ...SIX.map((d) => d.map((x) => x * 0.5)), ...SIX].map((d) => new Vector3(...d));

const LINES = [[0, 0, 0], ...SIX].map((d) => new Vector3(...d)), way = new Vector3();

export class Space {
  constructor({ group, parts }) {
    Object.assign(this, { parts, group, back: new Matrix4().copy(group.matrixWorld).invert() });
    const lo = this.lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9);
    for (const { middle, size } of parts) { lo.min(a.copy(middle).addScaledVector(size, -0.5)); hi.max(a.copy(middle).addScaledVector(size, 0.5)); }
    lo.subScalar(CELL); hi.addScalar(CELL);
    this.n = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z].map((d) => Math.max(1, Math.ceil(d / CELL)));
    this.cells = new Int16Array(this.n[0] * this.n[1] * this.n[2]).fill(-1);
    // the first part through a cell keeps it: it is the one that is there longest
    parts.forEach((part, i) => part.node.traverse((mesh) => this.fill(mesh, i)));
    this.thick = this.thicker();
  }

  // the same with walls three cells thick, for the question whether there is room
  thicker() {
    const { cells, n } = this, out = cells.slice(), ways = [1, -1, n[0], -n[0], n[0] * n[1], -n[0] * n[1]];
    for (let k = 0; k < cells.length; k++) {
      if (cells[k] < 0) continue;
      for (const way of ways) if (k + way >= 0 && k + way < out.length && (out[k + way] < 0 || out[k + way] > cells[k])) out[k + way] = cells[k];
    }
    return out;
  }

  cell(p) {
    const { lo, n } = this, x = Math.floor((p.x - lo.x) / CELL), y = Math.floor((p.y - lo.y) / CELL), z = Math.floor((p.z - lo.z) / CELL);
    return x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2] ? -1 : (z * n[1] + y) * n[0] + x;
  }

  // walks over every triangle in steps smaller than a cell
  fill(mesh, i) {
    const at = mesh.geometry?.attributes.position, { index } = mesh.geometry ?? {};
    if (!at || mesh.isInstancedMesh || !mesh.isMesh) return;
    m.multiplyMatrices(this.back, mesh.matrixWorld);
    const count = index ? index.count : at.count, corner = (k, out) => out.fromBufferAttribute(at, index ? index.getX(k) : k).applyMatrix4(m);
    for (let k = 0; k + 2 < count; k += 3) {
      corner(k, a); corner(k + 1, b).sub(a); corner(k + 2, c).sub(a);
      const u = Math.ceil(b.length() / STEP) + 1, v = Math.ceil(c.length() / STEP) + 1;
      for (let s = 0; s <= u; s++) for (let t = 0; t / v <= 1 - s / u + 1e-6; t++) {
        const at_ = this.cell(l.copy(a).addScaledVector(b, s / u).addScaledVector(c, t / v));
        if (at_ >= 0 && (this.cells[at_] < 0 || this.cells[at_] > i)) this.cells[at_] = i;
      }
    }
  }

  at(p, cells = this.cells) {
    const cell = this.cell(l.copy(p).applyMatrix4(this.back)), part = cell < 0 ? null : this.parts[cells[cell]];
    return part?.node.visible ? part : null;
  }

  // How much of the thing at `at` cannot be seen from there, 0..1: seven lines of sight, with the true shapes of the parts
  covers(from, at, r = 0.006) {
    let blocked = 0;
    for (const d of LINES) {
      way.copy(b.copy(at).addScaledVector(d, r)).sub(from);
      const long = way.length(), steps = Math.floor((Math.min(long, 0.8) - 0.012) / CELL);
      way.divideScalar(long);
      for (let i = 1; i <= steps; i++) if (this.at(a.copy(b).addScaledVector(way, -0.012 - i * CELL))) { blocked++; break; }
    }
    return blocked / LINES.length;
  }

  // how high above this place a hand has room
  above(p, r = 0.05) {
    const up = b.copy(p);
    let free = 0;
    for (let i = 0; i < 24 && free < 2; i++) { up.z += 0.02; free = this.crowded(up, r) > 0 ? 0 : free + 1; }
    return up.z;
  }

  crowded(p, r) {
    let n = 0;
    for (const d of BALL) if (this.at(a.copy(p).addScaledVector(d, r), this.thick)) n++;
    return n / BALL.length;
  }
}

// The first of these that is as good as any: list = [{ …, cost }]
export const least = (list) => list.reduce((best, one) => (one.cost < best.cost - 1e-6 ? one : best));
