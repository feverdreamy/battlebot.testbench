// Where metal is, for hands that look for a way between the parts. The same questions as Space (client/crew/clear.js), but for a robot
// that grows: a part is filled in once, in cells of a few millimetres, and then only added or taken away.
import { Matrix4, Vector3 } from 'three';

const FINE = 0.005, a = new Vector3(), b = new Vector3(), c = new Vector3(), l = new Vector3(), there = new Matrix4();
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const BALL = [[0, 0, 0], ...SIX.map((d) => d.map((x) => x * 0.5)), ...SIX].map((d) => new Vector3(...d)), LINES = [[0, 0, 0], ...SIX].map((d) => new Vector3(...d)), way = new Vector3();

export class RoomForHands {
  // mid (m): of a part that lies there by itself, whose node has its zero in the middle of it
  constructor(root, mid = null) { Object.assign(this, { root, mid, back: new Matrix4(), on: new Map(), waiting: [], cells: null, n: [0, 0, 0] }); }

  // min, max in mm: the room the finished machine takes
  size(min, max) {
    const grow = 0.02, lo = [0, 1, 2].map((k) => min[k] / 1000 - grow), hi = [0, 1, 2].map((k) => max[k] / 1000 + grow);
    if (this.cells && [0, 1, 2].every((k) => lo[k] >= this.lo.getComponent(k) - 1e-6 && hi[k] <= this.hi.getComponent(k) + 1e-6)) return;
    this.lo = new Vector3(...lo); this.hi = new Vector3(...hi);
    const long = Math.max(...[0, 1, 2].map((k) => hi[k] - lo[k]));
    this.cell = long > 0.7 ? 0.008 : FINE;
    this.n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / this.cell)));
    this.cells = new Uint8Array(this.n[0] * this.n[1] * this.n[2]);
    this.thick = new Uint8Array(this.cells.length);
    const was = [...this.on.keys()];
    this.on.clear();
    for (const piece of was) this.waiting.push(piece);
  }

  index(p) {
    const { lo, n, cell } = this, x = Math.floor((p.x - lo.x) / cell), y = Math.floor((p.y - lo.y) / cell), z = Math.floor((p.z - lo.z) / cell);
    return x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2] ? -1 : (z * n[1] + y) * n[0] + x;
  }

  // pieces: the pieces that are on the robot now. Each has item.raw { v, i } in mm
  keep(pieces) {
    const want = new Set(pieces);
    for (const [piece, list] of this.on) if (!want.has(piece)) { this.mark(list, -1); this.on.delete(piece); }
    this.waiting = pieces.filter((p) => !this.on.has(p));
  }

  // a few milliseconds at a time
  tick(ms = 1) {
    const until = performance.now() + ms;
    while (this.waiting.length && performance.now() < until) {
      const piece = this.waiting.shift();
      if (this.on.has(piece)) continue;
      const list = this.fill(piece.item.raw);
      this.mark(list, 1);
      this.on.set(piece, list);
    }
  }

  mark({ own, near }, by) { for (const k of own) this.cells[k] += by; for (const k of near) this.thick[k] += by; }

  fill({ v, i }) {
    const own = new Set(), near = new Set(), step = this.cell * 0.8, corner = (k, out) => out.set(v[i[k] * 3], v[i[k] * 3 + 1], v[i[k] * 3 + 2]).multiplyScalar(0.001);
    for (let k = 0; k + 2 < i.length; k += 3) {
      corner(k, a); corner(k + 1, b).sub(a); corner(k + 2, c).sub(a);
      const u = Math.ceil(b.length() / step) + 1, w = Math.ceil(c.length() / step) + 1;
      for (let s = 0; s <= u; s++) for (let t = 0; t / w <= 1 - s / u + 1e-6; t++) {
        const at = this.index(l.copy(a).addScaledVector(b, s / u).addScaledVector(c, t / w));
        if (at >= 0) own.add(at);
      }
    }
    const { n } = this, ways = [0, 1, -1, n[0], -n[0], n[0] * n[1], -n[0] * n[1]];
    for (const k of own) for (const d of ways) if (k + d >= 0 && k + d < this.cells.length) near.add(k + d);
    return { own: [...own], near: [...near] };
  }

  // the robot may have been turned over since
  follow() {
    this.back.copy(this.root.matrixWorld).invert();
    if (this.mid) this.back.premultiply(there.makeTranslation(this.mid.x, this.mid.y, this.mid.z));
  }

  // thick: a cell further round the metal
  at(p, thick = false) {
    if (!this.cells) return null;
    const k = this.index(l.copy(p).applyMatrix4(this.back));
    return k >= 0 && (thick ? this.thick : this.cells)[k] > 0 ? this : null;
  }

  covers(from, at, r = 0.006) {
    let blocked = 0;
    for (const d of LINES) {
      way.copy(b.copy(at).addScaledVector(d, r)).sub(from);
      const long = way.length(), steps = Math.floor((Math.min(long, 0.8) - 0.012) / FINE);
      way.divideScalar(long);
      for (let i = 1; i <= steps; i++) if (this.at(a.copy(b).addScaledVector(way, -0.012 - i * FINE))) { blocked++; break; }
    }
    return blocked / LINES.length;
  }

  above(p, r = 0.05) {
    const up = b.copy(p).clone();
    for (let i = 0, free = 0; i < 24 && free < 2; i++) { up.z += 0.02; free = this.crowded(up, r) > 0 ? 0 : free + 1; }
    return up.z;
  }

  crowded(p, r) {
    let n = 0;
    for (const d of BALL) if (this.at(a.copy(p).addScaledVector(d, r), true)) n++;
    return n / BALL.length;
  }
}

// The same questions to the robot and to every group that is put together beside it: a hand keeps out of all of them
export class Rooms extends RoomForHands {
  constructor(root) { super(root); this.others = new Map(); }

  // list: [{ name, root, min, max (mm), pieces }], the groups there are now, and with mid the large parts that lie on the bench by themselves
  beside(list) {
    for (const name of this.others.keys()) if (!list.some((x) => x.name === name)) this.others.delete(name);
    for (const { name, root, min, max, pieces, mid = null } of list) {
      if (!this.others.has(name)) this.others.set(name, new RoomForHands(root, mid));
      const room = Object.assign(this.others.get(name), { root, mid });
      room.size(min, max);
      room.keep(pieces);
    }
  }

  tick(ms) { super.tick(ms); for (const room of this.others.values()) room.tick(ms); }
  follow() { super.follow(); for (const room of this.others.values()) { room.root.updateWorldMatrix(true, false); room.follow(); } }
  at(p, thick = false) {
    const on = super.at(p, thick);
    if (on || !this.others.size) return on;
    for (const room of this.others.values()) if (!(this.robotOnly && room.mid) && room.at(p, thick)) return room;
    return null;
  }

  // Only the robot and what is put together beside it: is this hand on it?
  onRobot(p, r) { this.robotOnly = true; const n = this.crowded(p, r); this.robotOnly = false; return n; }
}
