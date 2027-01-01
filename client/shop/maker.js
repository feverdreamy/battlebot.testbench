// One agent in their room: who they are (the crew), what they build (an Assembly), and how far they are. Until real agents drive it,
// everybody follows a ready-made list: the acts that put their robot together from its parts, one trip to the store in between.
//   const maker = new Maker(lab, room, stock)      stock(): the Stock of the store, or null while it is not there yet
//   await maker.arrive(model, breathe)             makes everything, in small pieces, so that the picture goes on
//   maker.step(dt)                                 every frame, or in longer steps when nobody looks
//   maker.group                                    all of it, for the room. In it: bench (everything that stands there), parts (the robot, whole or not)
//   maker.crew.group                               who works there, and what they hold
// Nothing of it is in the picture before house.furnish(): something without shaders would hold up everything else.
// Everything here is in the metres of the room. The room itself is drawn at zero (house/house.js).
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { Assembly, Crew } from '../crew/index.js';
import { placedParts } from '../crew/closeup.js';
import { Space } from '../crew/clear.js';
import { cradle } from '../crew/cradle.js';
import { tray } from '../crew/trays.js';
import { BENCH } from '../house/plan.js';
import { DRAWN } from '../crew/port/body.js';
import { buildModel } from '../look.js';
import { Coarse } from './coarse.js';
import './errand.js';
import { FootShadow } from './footshadow.js';
import { Trip } from './trip.js';

const TOP = BENCH.top, MAT = TOP + 0.007, STAND = 0.05;      // the bench, the felt on it, the blocks a robot stands on
const PLACE = [0.02, -0.03], HOME = [-0.20, 0.715, 0.80];
export const TOTE = { at: [-0.74, 0.415, TOP], turn: 0 };           // the tools, at the right hand of whoever stands behind the bench
export const CRATE = { at: [0.815, 0.10, TOP + 0.0005], turn: Math.PI / 2 };
const AREAS = [{ x: -0.95, y: -0.505, w: 0.66, d: 0.77, z: MAT, towards: -0.29 }, { x: 0.33, y: -0.505, w: 0.33, d: 0.80, z: MAT, towards: 0.33 }];
const OUT = 0.03;                                            // the light in a room: quite dark
const PAUSE = 15;                                            // seconds an empty bench stays empty when nobody looks
const SEEN = 0.24;                                           // metres above the bench: over the wire, the mug and the tool box

export class Maker {
  constructor(lab, room, stock) {
    Object.assign(this, { lab, room, stock, group: new Group(), bench: new Group(), parts: new Group(), trays: [], shaded: 9, changed: true, ready: false });
    this.view = new PerspectiveCamera();                     // the camera of the page as it stands to the place they are in
    this.bench.add(this.parts); this.group.add(this.bench);
  }

  // ---- making it

  async arrive(model, breathe, lap = () => {}) {
    this.makeCrew(); lap('crew'); await breathe();
    this.built = buildModel(model); this.parts.add(this.built.group); lap('robot'); await breathe();
    this.assembly = new Assembly(this.built, model, { at: [...PLACE, MAT + STAND], turn: this.room.turn, parent: this.parts, areas: AREAS });
    this.assembly.onChange = () => { this.changed = true; };
    this.bench.add(cradle(this.assembly, MAT)); lap('parts'); await breathe();
    this.begin(this.room.from); lap('begin');
    this.boxes = placedParts(this.assembly);
    await this.worker.ready; lap('body');
  }

  makeCrew() {
    const { scene, renderer, light, house, picture } = this.lab, { name, look, tote } = this.room;
    this.crew = new Crew(scene, { renderer, camera: this.view, key: light.sun, room: light, ownLamp: false, into: () => picture.targets.main, on: () => { this.changed = true; } });
    this.crew.bench({ at: [0, 0], size: [BENCH.w, BENCH.d], z: TOP, side: [0, 1] }).keepClear({ x: PLACE[0], y: PLACE[1], r: 0.2 });
    this.bench.add(this.crew.still); this.crew.group.visible = false;
    this.worker = this.crew.add({ name, look, home: HOME, face: [...PLACE, MAT + 0.1], box: { ...TOTE, colour: tote } });
    this.worker.speed = this.room.pace;
    this.trip = new Trip(house, this.room, this.worker);
    this.below = new FootShadow(this.crew.group, DRAWN);
  }

  // where hands find room between the parts. It takes a moment, so it is made when somebody comes near
  get space() { return (this.crew.space ??= new Space(this.assembly)); }

  // ---- the list

  // from: nothing (all parts still lie there), [act, item] to begin in the middle, or 'store'
  begin(from = null) {
    const { assembly, worker, room } = this, late = !(from && room.fetched), later = new Set(late ? room.fetch : []);
    assembly.scatter({ later }); this.layTrays(); this.makeCoarse();
    const all = assembly.acts(), first = all.findIndex((act) => act.act === 'place' && later.has(act.item));
    if (late) all.splice(first, 0, this.errand(all, from === 'store'));
    const wanted = (a) => a.act === from[0] && (!from[1] || a.item === from[1]);
    const start = from === 'store' ? first : from ? Math.max(0, from[2] ? all.findLastIndex(wanted) : all.findIndex(wanted)) : 0;
    worker.do(all.slice(0, start)); worker.finish();
    worker.do([...all.slice(start), ...this.proud()]).at(-1).done.then(() => { this.ready = true; });
    if (from === 'store') this.trip.beThere([-0.35, 3.0]);
    Object.assign(this, { ready: false, rested: 0, changed: true });
  }

  // The robot is finished: a moment to look at it, joy, once more a look, and off to the box with it. final: tells the camera
  proud() {
    const at = [...PLACE, 0.72], { trip, built: { group } } = this, done = () => { this.changed = true; };
    return [
      { act: 'look', at, seconds: 2.4 }, { act: 'cheer', seconds: 2.6 }, { act: 'clap', seconds: 2.4 }, { act: 'look', at, seconds: 5 },
      { act: 'deliver', trip, object: group, over: TOP + SEEN, onPicked: done, onDelivered: done },
    ].map((act) => ({ ...act, final: true }));
  }

  // The parts that come from the store are taken out of the crate, wherever that has been put
  errand(all, there) {
    const { assembly, room, trip } = this, parts = room.fetch.map((id) => assembly.parts.find((p) => p.id === id)), own = this;
    return {
      act: 'errand', trip, parts, there, spot: CRATE, get stock() { return own.stock(); },
      onFetched: () => {
        this.changed = true;
        for (const part of parts) {
          const act = all.find((a) => a.act === 'place' && a.item === part.id);
          part.stand.updateWorldMatrix(true, false);
          part.stand.matrixWorld.decompose(act.from = new Vector3(), act.fromTurn = act.fromTurn.clone(), new Vector3());
        }
      },
    };
  }

  layTrays() {
    for (const old of this.trays) old.removeFromParent();
    this.trays = this.assembly.trays.map((t) => {
      const one = tray(t); one.position.set(t.x, t.y, t.z); this.bench.add(one);
      const inside = ({ lies }) => lies.p && Math.abs(lies.p.x - t.x) < t.w / 2 && Math.abs(lies.p.y - t.y) < t.d / 2;
      one.holds = this.assembly.parts.filter((part) => part.stand?.visible && inside(part));
      return one;
    });
    for (const part of this.assembly.parts) if (part.item.sticker) part.stand.add(this.lab.light.adopt(backing(part)));
    this.lab.light.adopt(this.bench);
  }

  // an empty tray is in the way: it is put aside
  clear(dt) {
    for (const one of this.trays) {
      if (!one.visible || one.holds.some((part) => !part.node.visible && part.stand.position.distanceTo(part.lies.p) < 0.02)) continue;
      one.scale.multiplyScalar(Math.max(0, 1 - dt * 7));
      if (one.scale.x < 0.03) { one.visible = false; this.changed = true; }
    }
  }

  // before anything is touched: every part has to be in it in both places it can be
  makeCoarse() {
    const far = this.coarse?.group.visible;
    this.coarse?.dispose();
    this.coarse = new Coarse(this.parts, this.assembly);
    this.group.add(this.lab.light.adopt(this.coarse.group));
    if (far) { this.parts.visible = true; this.coarse.show(true); }
  }

  // There is nothing to build. Whoever watches sees them sit there with the lamp on; nobody builds the same robot twice before their
  // eyes. When nobody looks, the light goes out after a while, and when it comes back the next one begins
  rest(dt, near) {
    const { room } = this;
    this.rested = near ? 0 : this.rested + dt;
    if (this.rested < PAUSE) return;
    room.wanted = OUT;
    if (room.lit < OUT + 0.02) { this.again(); room.wanted = 1; }
  }

  again() {
    const { assembly, crew } = this;
    for (const part of assembly.parts) this.built.showBolts(part.id, false);
    assembly.screws.clear(); this.built.group.visible = true;
    for (const o of [...crew.still.children]) if (o.name === 'held crate') o.removeFromParent();
    this.stock()?.refill(this.trip.aisle);
    this.begin();
  }

  // The shade of everything on the bench (house/shade.js). What hands are holding just now does not count: it is gone in a moment
  shadeBench() {
    const { shade } = this.lab, held = this.worker.box.things.filter((t) => t.user && t.group.visible), far = !this.parts.visible;
    for (const t of held) t.group.visible = false;
    this.parts.visible = true;
    this.room.shade = shade.make(this.bench, this.room.shade ?? undefined);
    for (const t of held) t.group.visible = true;
    this.parts.visible = !far;
    Object.assign(this, { changed: false, shaded: 0 });
  }

  // the ready-made list ends here: from now on somebody else says what is to be done
  free() { this.worker.stop(); this.ready = false; this.trip.home(); }

  // ---- what others ask

  get act() { return this.worker.queue.find((job) => !job.act.idle) ?? null; }
  // in a few words, for the label
  get state() {
    if (!this.assembly) return '';
    if (this.room.away) return 'in the store';
    if (this.ready) return 'nothing to build';
    return WORDS[this.act?.kind] ?? 'building';
  }

  // ---- every frame

  step(dt) {
    const { camera } = this.lab, { view, room } = this, [x, z] = room.place.shift;
    view.copy(camera, false); view.position.x -= x; view.position.z -= z; view.updateMatrixWorld();
    this.crew.update(dt); this.below.step(this.worker.figure, this.trip.lift.z - z);
    this.shaded += dt; this.clear(dt);
    if (this.coarse?.group.visible) this.coarse.refresh();
  }
}

// Letters to be stuck on come on a sheet, all in their places, and leave it only when they are put on
function backing({ lies: { q, size } }) {
  const up = new Vector3(0, 0, 1).applyQuaternion(q.clone().invert()), thin = (axis) => Math.abs(up[axis]) > 0.7, side = (axis) => (thin(axis) ? 0.0004 : size[axis] + 0.024);
  const sheet = new Mesh(new BoxGeometry(side('x'), side('y'), side('z')), new MeshStandardMaterial({ color: '#4a5a66', roughness: 0.6 }));
  sheet.position.copy(up).multiplyScalar(-Math.min(size.x, size.y, size.z) / 2 - 0.0004);
  sheet.castShadow = sheet.receiveShadow = true; sheet.name = 'backing sheet';
  return sheet;
}

const WORDS = {
  place: 'fitting a part', bolt: 'driving screws', weld: 'welding', solder: 'soldering', wire: 'laying a wire', belt: 'putting a belt on', press: 'pressing a plug home',
  look: 'robot is ready', cheer: 'robot is ready', clap: 'robot is ready', deliver: 'off to the box', errand: 'off to the store',
};
