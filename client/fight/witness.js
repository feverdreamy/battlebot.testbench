// Where every part of a machine was at any moment, straight from the tape and without touching what is on the screen.
// Marks need this: a blow lands between two pictures, and after a jump in time hundreds of them are worked out at once.
//
//   const w = new Witness(tape, side, model)
//   w.matrix(itemId, t, out)          the robot's frame at rest (m) → the world, as this part stood. False when nobody knows
//   w.velocity(itemId, at, t, out)    how fast the stuff of this part moved at a place of the world just before t (m/s)
//   w.left(ids, body, t)              these parts belong to another body from t on
//   w.forget()                        nothing has come off yet
import { Matrix4, Quaternion, Vector3 } from 'three';

const POSE = new Float64Array(7);
const _p = new Vector3(), _q = new Quaternion(), _one = new Vector3(1, 1, 1), _at = new Vector3(), _axis = new Vector3(), _arm = new Vector3();
const _m = new Matrix4(), _n = new Matrix4(), _turn = new Matrix4(), _spin = new Matrix4();

export class Witness {
  constructor(tape, side, model) {
    this.tape = tape;
    this.side = side;
    this.links = model.links ?? [];
    this.linkOf = new Map((model.items ?? []).map((i) => [i.id, i.link ?? 0]));
    this.moved = new Map();
  }

  forget() { this.moved.clear(); }

  left(ids, body, t) {
    for (const id of ids) {
      const list = this.moved.get(id) ?? [];
      list.push({ t, body });
      this.moved.set(id, list);
    }
  }

  // The name of the loose body a part went off with, or null while it is where it was built
  bodyOf(id, t) {
    const list = this.moved.get(id);
    let body = null;
    for (const m of list ?? []) if (m.t <= t) body = m.body;
    return body;
  }

  isLoose(id, t) { return this.bodyOf(id, t) !== null; }

  bodyMatrix(name, t, out) {
    if (!this.tape.pose(name, t, POSE)) return false;
    out.compose(_p.set(POSE[0], POSE[1], POSE[2]), _q.set(POSE[3], POSE[4], POSE[5], POSE[6]), _one);
    return true;
  }

  linkMatrix(k, t, out, depth = 0) {
    const link = this.links[k];
    if (!link || depth > 8) return false;
    const name = `${this.side}:${link.id}`;
    if (this.bodyMatrix(name, t, out)) return true;
    if (!(link.parent >= 0) || link.parent === k || !this.linkMatrix(link.parent, t, out, depth + 1)) return false;
    const turn = link.type === 'spin' ? this.tape.turn(name, t) : null;
    if (turn) out.multiply(this.turned(link, turn[0]));
    return true;
  }

  turned(link, angle) {
    _axis.fromArray(link.axis ?? [0, 1, 0]).normalize();
    _at.fromArray(link.at ?? [0, 0, 0]).multiplyScalar(0.001);
    _spin.makeRotationAxis(_axis, angle);
    return _turn.makeTranslation(_at.x, _at.y, _at.z).multiply(_spin).multiply(_m.makeTranslation(-_at.x, -_at.y, -_at.z));
  }

  matrix(id, t, out) {
    const body = this.bodyOf(id, t);
    if (body) return this.bodyMatrix(body, t, out);
    if (body === '') return false;                          // it is nowhere any more
    return this.linkMatrix(this.linkOf.get(id) ?? 0, t, out);
  }

  velocity(id, at, t, out) {
    out.set(0, 0, 0);
    const body = this.bodyOf(id, t);
    if (body) return this.drift((time, m) => this.bodyMatrix(body, time, m), at, t, out);
    let k = this.linkOf.get(id) ?? 0;
    for (let depth = 0; depth < 8; depth++) {
      const link = this.links[k];
      if (!link) return out;
      const name = `${this.side}:${link.id}`;
      if (this.tape.pose(name, t, POSE)) return this.drift((time, m) => this.bodyMatrix(name, time, m), at, t, out);
      if (link.type === 'spin') this.addSpin(link, name, at, t, out);
      k = link.parent;
    }
    return out;
  }

  // What a rotor adds: its speed times how far the place is from its axis
  addSpin(link, name, at, t, out) {
    const speed = Math.max(...[t, t - 1 / 60].map((time) => Math.abs(this.tape.turn(name, time)?.[1] ?? 0))), way = Math.sign(this.tape.turn(name, t)?.[1] ?? 0) || 1;
    if (!speed || !this.linkMatrix(link.parent, t, _n)) return;
    _axis.fromArray(link.axis ?? [0, 1, 0]).normalize().transformDirection(_n);
    _arm.fromArray(link.at ?? [0, 0, 0]).multiplyScalar(0.001).applyMatrix4(_n).subVectors(at, _arm);
    out.add(_axis.cross(_arm).multiplyScalar(speed * way));
  }

  // The body's own movement between the last two pictures before t
  drift(matrixAt, at, t, out) {
    const step = 1 / 60;
    if (!matrixAt(t - step * 1.5, _n) || !matrixAt(t - step * 0.5, _turn)) return out;
    return out.add(_p.copy(at).applyMatrix4(_n.invert()).applyMatrix4(_turn).sub(at).multiplyScalar(1 / step));
  }
}
