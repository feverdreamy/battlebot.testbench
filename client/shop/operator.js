// Who holds the camera while nobody touches the mouse. At the bench that is the close shot of the bench (house/bench/shots.js), which
// stays with the hands. When somebody goes to the store it goes along: the gate, the store, the crate, back to the bench.
//   const operator = new Operator(eye, resident)
//   operator.ask({ cut })       takes the camera      operator.letGo()      the hand on the mouse wins
//   operator.tick(dt)           every frame, before eye.tick. operator.focus: what is sharp, in the metres of the house
import { Vector3 } from 'three';
import { Shots } from '../house/bench/shots.js';
import { placeOf } from '../house/eye.js';

// Pictures on the way, in the metres of the place (a room, an aisle): from where, at what
const VIEW = {
  leaving: [[-0.95, 0.72, 1.16], [1.62, 2.52, 0.50]],
  coming: [[-0.75, 0.95, 1.10], [1.62, 2.52, 0.50]],
  putting: [[0.22, -1.02, 1.30], [0.80, 0.42, 0.70]],
};
const LIFT = [2.30, 2.52, 0.4];                              // where they come in, for the lens, as long as they are not there yet
const V = (...p) => new Vector3(...p);

// The camera of the house as somebody sees it who thinks in the metres of one room
class RoomEye {
  constructor(eye, maker) { Object.assign(this, { eye, maker }); }
  // On their way in the lift they pass other rooms; the camera does not go in there with them (trip.view)
  get shift() { return this.maker.trip.view.shift; }
  get camera() { return this.maker.view; }
  get size() { return this.eye.size; }
  get now() { const { at, az, el } = this.eye.now, [x, z] = this.shift; return { at: V(at.x - x, at.y, at.z - z), az, el }; }
  lens(at) { const [x, z] = this.shift; return this.eye.lens(V(at.x + x, at.y, at.z + z)); }
  goBackTo([x, y, z, az, el], how) { const [dx, dz] = this.shift; this.eye.goBackTo([x + dx, y, z + dz, az, el], how); }
}

export class Operator {
  constructor(eye, maker) {
    Object.assign(this, { eye, maker, on: false, scene: '', age: 0, focus: V(), aperture: null });
    this.near = new RoomEye(eye, maker);
    this.shots = new Shots(this.near, maker.bench);
    this.sharp = V(); this.goal = V();                       // in the metres of the place they are in
  }

  ask({ cut = false } = {}) { if (!this.on) Object.assign(this, { on: true, scene: '', cut }); }

  letGo() { this.on = false; this.shots.letGo(); }

  tick(dt) {
    if (!this.on) return;
    this.age += dt;
    const { scene } = this.maker;                            // as long as they wait for the store to be free they are at the bench
    if (scene) this.follow(scene, dt); else this.atBench(dt);
    const [x, z] = this.near.shift;
    this.focus.copy(this.sharp); this.focus.x += x; this.focus.z += z;
  }

  // The way there is one flight; then the close shot has the camera and stands still nearly all the time
  atBench(dt) {
    const { shots } = this;
    if (this.scene !== 'bench') {
      this.scene = 'bench'; this.view = this.maker.room;
      const best = shots.best('bench');
      Object.assign(shots, { on: false, now: best, u: 1, held: 0, wrong: 0, kind: 'bench' });
      this.near.goBackTo([...best.at.toArray(), best.az, best.el], { cut: this.cut });
      if (this.cut) shots.focus.copy(shots.goal);
      this.cut = false;
    }
    if (!shots.on && !this.eye.flight) shots.on = true;
    shots.tick(dt);
    this.sharp.copy(shots.focus); this.aperture = null;
  }

  // ---- on the way to the store and back

  follow(scene, dt) {
    const { maker } = this, { worker: { figure, lanes: [lane] }, room, trip: { view } } = maker, up = view !== room, other = view !== (this.view ?? room);
    if (other) this.cut = true;                              // from the shut gate to where the lift comes in: a cut, not a flight
    if (other || (scene !== this.scene && (this.age > 2.5 || !this.scene || this.scene === 'bench'))) this.go(scene, up);
    this.view = view;
    // the camera goes along beside them, softly
    if (up) this.beside(dt);
    if (room.place === view) this.goal.copy(lane.part ? lane.part.p : figure.pos); else this.goal.set(...LIFT);
    if (!this.sharp.lengthSq() || this.cut) this.sharp.copy(this.goal);
    this.sharp.lerp(this.goal, 1 - Math.exp(-dt * 3));
    this.aperture = up ? 12 : 9;
    this.cut = false;
  }

  go(scene, up) {
    const how = { cut: this.cut, seconds: this.scene === 'bench' ? 3 : 2.2 };
    Object.assign(this, { scene, age: 0 });
    if (up) { this.settled = how.cut ? 0 : 1.4; this.near.goBackTo(this.besideOf(), how); return; }
    this.near.goBackTo(placeOf(...(VIEW[scene] ?? VIEW.coming)), how);
  }

  // In the store. A part comes off its shelf: from the other side of the part, so that one sees face, hand and part. Everything else:
  // from the front of the room, wide enough for the shelf, the crate and the way between
  besideOf() {
    const { x, y, z } = this.maker.worker.figure.pos;
    if (this.scene === 'part') {
      const { side, at } = this.maker.act;
      return placeOf([Math.max(-2.05, Math.min(1.5, at.x + side * 0.62)), at.y - 1.05, z + 0.24], [(at.x + x) / 2, (at.y + y) / 2 - 0.05, z]);
    }
    if (this.scene === 'out' || !this.scene) return placeOf([0.10, 0.95, 1.46], [1.52, 2.66, 0.84]);
    const mid = Math.min(1.25, Math.max(-1, x));
    return placeOf([mid * 0.6 - 0.25, 0.85, 1.42], [mid * 0.7 + 0.08, 3.1, 0.84]);
  }

  beside(dt) {
    this.settled -= dt;
    if (this.settled > 0 || this.eye.flight) return;
    const [x, y, z, az, el] = this.besideOf(), { now } = this.near, k = 1 - Math.exp(-dt * 1.8);
    const mix = (a, b) => a + (b - a) * k, turn = Math.atan2(Math.sin(az - now.az), Math.cos(az - now.az));
    this.near.goBackTo([mix(now.at.x, x), mix(now.at.y, y), mix(now.at.z, z), now.az + turn * k, mix(now.el, el)], { cut: true });
  }
}
