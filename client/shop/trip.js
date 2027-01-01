// How somebody of the crew gets from their bench to the store and back: through their own gate, onto their own lift, up. Nobody ever
// crosses the room of somebody else. The figure moves by itself (crew/figure.js); here a goal is led along the way in front of it.
//   const trip = new Trip(house, room, worker)        one for each room, kept
//   yield* trip.walk(lane, [[x, y], …])               steps for a script of an act (errand.js)
//   yield* trip.toStore(lane), trip.toBench(lane)
// Their numbers are always those of the place they are in (a room, or an aisle of the store), so whoever changes the storey is
// moved by the height of it; every place is drawn as if it stood at zero (house/house.js).
import { Vector3 } from 'three';
import { UNIT } from '../crew/sizes.js';
import { W } from '../house/plan.js';

export const HIGH = 0.86, PACE = 0.95;                              // metres: how high the middle of a body is in front of a machine; m/s
const FLOAT = 0.05, HOP = 0.075, STEP = 0.34;                       // metres: on the way: so far above the floor, small hops, one every STEP
export const WAY = {
  behind: [-0.28, 1.34], open: [0.62, 1.82], gate: [1.42, 2.54], lift: [2.42, 2.50], landing: [1.62, 2.72],
};
const ahead = new Vector3();

export class Trip {
  constructor(house, room, worker) { Object.assign(this, { house, room, worker, lift: house.lifts[room.col], view: room }); }   // view: the place where they are to be seen next, for the camera

  get aisle() { return this.house.aisles[this.room.col]; }
  get place() { return this.room.place; }

  // the middle of the body when it goes along close to the floor
  get low() { const { body, look } = this.worker.figure; return FLOAT - (body?.plan.bottom ?? -6) * UNIT * (look?.size ?? 1); }

  // ---- walking

  // The goal runs along the line at an even pace and waits when they fall behind, so that nobody stops at every corner
  *walk(lane, points, { pace = PACE, face = null } = {}) {
    const { worker } = this, { figure } = worker, line = [figure.pos.clone(), ...points.map(([x, y, z]) => new Vector3(x, y, z ?? this.low))], hops = points.every((p) => p[2] == null);
    const goal = worker.travel = figure.pos.clone(), look = lane.focus = goal.clone();
    worker.stance = null;
    for (let k = 1; k < line.length; k++) {
      const from = line[k - 1], to = line[k], long = from.distanceTo(to);
      for (let gone = 0; gone < long;) {
        const dt = yield, behind = figure.pos.distanceTo(goal);
        gone = Math.min(long, gone + pace * dt * Math.min(1, Math.max(0, 1.5 - behind * 2)));
        goal.lerpVectors(from, to, gone / long);
        if (hops && gone < long) goal.z += HOP * Math.abs(Math.sin((gone / STEP) * Math.PI));
        ahead.copy(to).sub(from).setZ(0).normalize();
        look.copy(goal).addScaledVector(ahead, 0.9); look.z -= 0.12;
      }
    }
    if (face) look.copy(face);
    const there = () => figure.pos.distanceTo(goal) < 0.07;
    there.patience = 1.5;
    yield there;
  }

  // ---- the lift

  // It can only be taken when nobody is up in this half of the store or on the way: agents never meet, and never see what another one
  // carries. There is a wall between the halves
  get open() { const { aisle, room } = this; return !aisle.taken || aisle.taken === room; }

  *free(seconds = 600) {
    yield patient(() => this.open, seconds);
    this.aisle.taken ??= this.room;
  }

  release() { const { aisle, room } = this; if (aisle.taken === room) aisle.taken = null; }

  call(row) { this.lift.to = row * W.step[1]; return () => Math.abs(this.lift.z - this.lift.to) < 1e-3; }
  gate(open) { this.room.gateTo = open ? 1 : 0; return () => this.room.gate === this.room.gateTo; }

  // Whoever stands on it goes along, and is in the place the lift is at just then
  *ride(row) {
    const { house, lift, room } = this, there = this.call(row);
    let was = lift.z;
    while (!there()) {
      yield;
      this.raise(lift.z - was); was = lift.z;
      const at = Math.max(0, Math.min(house.rows, Math.round(lift.z / W.step[1])));
      if (at !== this.place.row) this.enter(at === house.rows ? this.aisle : house.rooms.find((r) => r.col === room.col && r.row === at));
    }
  }

  // through the own gate onto the lift, and the gate is shut
  *outOfRoom(lane) {
    const { room } = this;
    const called = patient(this.call(room.row), 12);
    yield* this.walk(lane, [WAY.behind, WAY.open], { pace: 0.8 });
    const open = patient(this.gate(true), 4);
    yield called; yield open;
    yield* this.walk(lane, [WAY.gate, WAY.lift]);
    yield patient(this.gate(false), 4);
  }

  // Nobody films a closed gate: as soon as it is shut, the picture is the one up there, where the lift is about to come in
  *toStore(lane, shut = () => 0) {
    const { room, house } = this;
    yield* this.outOfRoom(lane);
    room.away = true; this.view = this.aisle; this.aisle.wanted = 1; shut();
    yield* this.ride(house.rows);
    room.wanted = house.dark;
    yield* this.walk(lane, [WAY.landing]);
  }

  // back: told when they are down, and the picture is the one of their own room again
  *toBench(lane, back = () => 0) {
    const { room, house } = this;
    yield patient(this.call(house.rows), 12);
    yield* this.walk(lane, [WAY.landing, WAY.lift]);
    room.wanted = 1;
    yield* this.ride(room.row);
    this.view = room; back();
    this.aisle.wanted = house.dim; this.aisle.taken = null; room.away = false;
    yield* this.intoRoom(lane);
  }

  *intoRoom(lane) {
    yield patient(this.gate(true), 4);
    yield* this.walk(lane, [WAY.gate, WAY.open]);
    this.gate(false);
  }

  // The first time: they stand on the lift when it comes to their floor. begun(): now they can be seen
  *moveIn(lane, begun = () => {}) {
    const { room, worker, lift } = this, [x, y] = WAY.lift;
    yield* this.free(45);
    lift.z = lift.to = room.row * W.step[1];
    worker.figure.put(new Vector3(x, y, this.low));
    worker.travel = worker.figure.pos.clone();
    begun();
    yield* this.intoRoom(lane);
    this.release();
    yield* this.walk(lane, [WAY.behind, worker.home.toArray()], { pace: 0.8 });
  }

  // The last time. Whoever is still up in the store, or waits for the lift, comes first
  *moveOut(lane) {
    if (this.room.place !== this.room) this.home();
    yield* this.free(8);
    yield* this.outOfRoom(lane);
    this.release();
  }

  // back in their room at once, whatever they were doing
  home() {
    const { room, aisle, house } = this;
    if (room.place !== room) this.enter(room);
    if (aisle.taken === room) { aisle.taken = null; aisle.wanted = house.dim; }
    this.view = room; room.away = false; room.wanted = 1; room.gateTo = 0; this.worker.travel = null;
  }

  // ---- from one storey to another

  enter(place) {
    const { room } = this, up = (room.place.row - place.row) * W.step[1];
    room.place = place; this.raise(up);
  }

  // Everything that goes with them, moved up by so much at once: body, hands, what they hold
  raise(up) {
    if (!up) return;
    const { figure, travel, lanes } = this.worker, points = new Set([figure.pos, figure.goal, figure.eyesOn, figure.turnTo, travel]);
    for (const lane of lanes) {
      points.add(lane.focus);
      for (const { p, g, sp } of lane.pair.hands) points.add(p).add(g).add(sp);
      for (const thing of [lane.part, ...(lane.loose ?? [])]) if (thing) points.add(thing.p).add(thing.gp).add(thing.goal?.p);
    }
    for (const p of points) if (p) p.z += up;
  }
}

function patient(until, seconds) { until.patience = seconds; return until; }
