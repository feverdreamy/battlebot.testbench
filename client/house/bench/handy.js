// A tool that is wanted again in a moment lies on the mat beside the robot until then. Without this both hands were away at the toolbox
// after every wire and every row of screws, and the work was left alone.
import { Box3, Matrix4, Quaternion, Vector3 } from 'three';
import { isFree, MAT } from './floor.js';

const SOON = 5;                                     // so many jobs ahead: what none of them wants goes back into the box
const MANY = 3;                                     // more tools than this do not lie about
const REACH = { R: [-0.33, -0.02], L: [0.36, -0.08] };              // where each hand would like it: just beside the robot
const FIELD = { x0: -0.66, x1: 0.66, y0: -0.24, y1: 0.18, step: 0.04 };
const ACROSS = 0.22;                                // m: so much further away it feels when it is on the side of the other hand
const ROOM = 0.02;                                  // m of mat round it
const TAIL = { R: 1.95, L: 1.15 };                  // which way the handle points: to whoever stands behind the bench, a little outwards
const UP = new Vector3(0, 0, 1);

export class Handy {
  constructor(bench) { Object.assign(this, { bench, lies: new Map(), boxes: new Map() }); }

  // Do these hands, or the others, need it for something they are about to do?
  wanted(thing) {
    const { bench } = this, { pace } = bench.stage;
    if (!thing.forAct || bench.calm || bench.held) return false;
    const next = [...pace.workers.flatMap((w) => (w.job && !w.job.loose ? w.job.acts.slice(w.i) : [])), ...pace.jobs.slice(0, SOON).flatMap((job) => job.acts)];
    return next.some((a) => a.act === thing.forAct);
  }

  // A place for it. → { p, q } of the tool, or null: then it goes home
  place(thing, side) {
    if (!thing.stands || !this.wanted(thing) || this.taken(thing).length >= MANY) return null;
    const lying = this.flat(thing, side), { lying: { robot, carriers } } = this.bench;
    const others = [robot, ...carriers.filter((c) => c.spot && c.where !== 'gone').map((c) => ({ ...c.spot, ...c.room })), ...this.taken(thing)];
    let best = null;
    for (let x = FIELD.x0; x <= FIELD.x1; x += FIELD.step) for (let y = FIELD.y0; y <= FIELD.y1; y += FIELD.step) {
      const other = side === 'R' ? x > 0 : x < 0, cost = Math.hypot(x - REACH[side][0], y - REACH[side][1]) + (other ? ACROSS : 0);
      if (cost > 0.5 || (best && cost >= best.cost)) continue;
      if (isFree({ x, y, w: lying.w + 2 * ROOM, d: lying.d + 2 * ROOM, turn: lying.turn }, others)) best = { x, y, cost };
    }
    if (!best) return null;
    this.lies.set(thing, { x: best.x, y: best.y, w: lying.w, d: lying.d, turn: lying.turn });
    return { p: new Vector3(best.x, best.y, MAT).add(lying.off), q: lying.q };
  }

  // What lies there now, as places on the bench
  taken(but = null) {
    for (const thing of this.lies.keys()) if (!thing.hung) this.lies.delete(thing);
    return [...this.lies].filter(([thing]) => thing !== but).map(([, place]) => place);
  }

  // How it lies: on its flattest side, the handle toward its owner. off: from the middle of its place on the mat to its zero
  flat(thing, side) {
    const box = this.boxOf(thing), size = box.getSize(new Vector3()).toArray(), order = [0, 1, 2].sort((a, b) => size[a] - size[b]), [thin, middle, long] = order;
    const axis = (i, s = 1) => new Vector3().setComponent(i, s), tail = thing.hold.at[long] < 0 ? -1 : 1;
    const along = new Vector3(Math.cos(TAIL[side]), Math.sin(TAIL[side]), 0), across = new Vector3().crossVectors(UP, along);
    // the grip of a driver stands off to one side: that side is the one toward its owner as well
    const grip = Math.sign(thing.hold.at[middle] || 1) * (across.y < 0 ? -1 : 1);
    const from = new Matrix4().makeBasis(axis(long, tail), axis(middle, grip), new Vector3().crossVectors(axis(long, tail), axis(middle, grip)));
    const to = new Matrix4().makeBasis(along, across, UP);
    const q = new Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
    const mid = box.getCenter(new Vector3()).applyQuaternion(q);
    return { q, w: size[long], d: size[middle], turn: TAIL[side], off: mid.negate().setZ(mid.z + size[thin] / 2) };
  }

  // The size of a tool in its own metres
  boxOf(thing) {
    if (!this.boxes.has(thing.name)) {
      const { group } = thing;
      group.updateWorldMatrix(true, true);
      const back = new Matrix4().compose(new Vector3().setFromMatrixPosition(group.matrixWorld), group.getWorldQuaternion(new Quaternion()), new Vector3(1, 1, 1)).invert();
      const box = new Box3(), one = new Box3();
      group.traverse((o) => {
        if (!o.geometry) return;
        o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
        box.union(one.copy(o.geometry.boundingBox).applyMatrix4(new Matrix4().multiplyMatrices(back, o.matrixWorld)));
      });
      this.boxes.set(thing.name, box);
    }
    return this.boxes.get(thing.name);
  }
}
