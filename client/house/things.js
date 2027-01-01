// Everything in the house that can be pointed at and clicked, as a tree: shop > room > bench, robot, shelf, machine … (choose.js
// says what the pointer means). Boxes are enough to find a room or a machine; a robot is asked precisely.
import { Box3, Ray, Raycaster, Vector2, Vector3 } from 'three';
import { BENCH, GATE, W } from './plan.js';
import { placeOf } from './eye.js';

const box = (x0, x1, y0, y1, z0, z1) => new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));

// Pictures one comes to by a click. eye, at: in the metres of the room (of the aisle for the store)
export const VIEWS = {
  bench: { eye: [-0.50, -1.20, 1.16], at: [-0.03, 0.20, 0.83], on: [0, 0, 0.76] },
  close: { eye: [-0.165, -0.262, 0.795], at: [0.005, -0.02, 0.712], on: [0.005, -0.02, 0.712] },
  room: { eye: [-0.25, -5.55, 1.30], at: [-0.25, 1.00, 0.90], on: [0, 0, 0.76] },
  shelf: { eye: [0.62, 1.30, 1.42], at: [0.92, 4.05, 1.02], on: [0.92, 3.95, 1.05] },
  machines: { eye: [1.35, -0.95, 1.55], at: [-1.30, 2.30, 0.80], on: [-1.7, 2.4, 0.9] },
  lift: { eye: [-0.55, 1.45, 1.40], at: [2.05, 2.75, 0.80], on: [1.75, 2.55, 0.9] },
  store: { eye: [0.35, -3.10, 1.50], at: [0.35, 4.20, 1.16], on: [0.35, 4.0, 1.2] },
  bay: { eye: [0, 1.75, 1.42], at: [0, 4.10, 1.18], on: [0, 3.95, 1.18] },
};
// left edge and width of the five bays of an aisle, in the metres of the aisle
const BAYS = [
  ['Wheels', -1.870, 0.600], ['Motors', -1.238, 0.660], ['Batteries', -0.546, 0.660], ['Belts and gears', 0.146, 0.660], ['Small things', 0.838, 0.608],
];

// Parts that are not on the robot yet are there already, but hidden. A robot seen from afar is drawn as one coarse mesh instead of its
// parts (shop/coarse.js); for the pointer the parts still count
const shown = (o, root) => o === root || ((o.visible || o.userData.isCoarseNow) && shown(o.parent, root));

export class Things {
  constructor(house) {
    this.house = house; this.shop = { id: 'shop', kind: 'hall', name: 'The shop', box: () => house.box };
    this.ray = new Raycaster(); this.inner = new Ray();
    this.refresh();
  }

  // Everything there is now: to be called when somebody has moved in or out, or when the house has grown
  refresh() {
    this.list = []; this.store = null;
    for (const r of this.house.rooms) { this.addRoom(r); if (r.maker) this.addWork(r); }
    if (this.house.store) this.addStore();
  }

  find(id) { return this.list.find((t) => t.id === id) ?? null; }

  add(parent, place, kind, name, line, box_, view, more = {}) {
    const [dx, dz] = place.shift, whole = box_.clone().translate(new Vector3(dx, 0, dz)), v = VIEWS[view];
    const thing = {
      id: `${parent.id}/${kind === 'room' ? place.key : name}`, kind, name, line, parent, place, box: () => whole, stand: { fill: 0.8 }, view: v && {
        place: placeOf(v.eye, v.at, place.shift), on: new Vector3(...v.on).add(new Vector3(dx, 0, dz)),
      }, ...more,
    };
    this.list.push(thing); return thing;
  }

  addRoom(r) {
    const whole = box(W.x0 - W.t, W.x1 + W.t, W.y0, W.y1, -W.slab, W.h);
    const room = this.add(this.shop, r, 'room', r.name || 'Empty room', '', whole, 'room', { container: true, enter: 'bench' });
    r.thing = room; const add = (...a) => this.add(room, r, ...a);
    r.bench = add('bench', 'Bench', '', box(-BENCH.w / 2, BENCH.w / 2, -BENCH.d / 2, BENCH.d / 2, 0, BENCH.top + 0.02), 'bench');
    add('shelf', 'Own shelf', 'what they have fetched', box(0.09, 1.75, 3.82, 4.2, 0, 2.0), 'shelf');
    add('machine', 'Band saw', '', box(-2.15, -1.30, 1.40, 2.35, 0, 1.75), 'machines');
    add('machine', 'Milling machine', '', box(-2.12, -1.32, 2.72, 3.60, 0, 1.42), 'machines');
    add('lift', 'Lift', 'goes up to the store', box(W.x1 - 0.06, W.x1 + 1.28, GATE.y0, GATE.y1, 0, GATE.h), 'lift');
  }

  // a robot and its owner, once they are there
  addWork(r) {
    const { maker } = r, size = new Vector3(0.36, 0.36, 0.5), says = { get line() { return maker.state; } };
    const live = (thing) => Object.defineProperties(thing, Object.getOwnPropertyDescriptors(says));
    const inHouse = (b, { shift: [x, z] }) => b.translate(new Vector3(x, 0, z));
    // what stands on the bench grows from an empty place to a whole machine
    r.standing = live(this.add(r.bench, r, 'robot', maker.robotName, '', new Box3(), 'close', { mesh: maker.robot }));
    Object.defineProperty(r.standing, 'name', { get: () => maker.robotName });
    r.standing.box = () => inHouse(maker.robotBox() ?? new Box3(), r);
    const regular = r.bench.box;
    r.bench.box = () => maker.bench.standing.tableBox ? inHouse(maker.bench.standing.tableBox.clone(), r) : regular();
    live(r.bench); live(r.thing);
    // the box goes where they go, also up to the store
    const person = live(this.add(r.thing, r, 'person', r.name, '', new Box3(), 'bench'));
    person.box = () => (maker.present ? inHouse(new Box3().setFromCenterAndSize(maker.worker.figure.pos, size), r.place) : new Box3());
  }

  addStore() {
    const { aisles, cols } = this.house, whole = box(W.x0, W.x0 + cols * W.step[0], 1.3, W.y1, 0, 2.5);
    this.store = this.add(this.shop, { shift: aisles[0].shift }, 'store', 'The store', 'every part there is', whole, 'store', { container: true });
    for (const a of aisles) for (const [name, x, w] of BAYS) {
      const bay = this.add(this.store, a, 'bay', name, '', box(x, x + w, 3.84, 4.2, 0, 2.15), 'bay'), v = bay.view, middle = x + w / 2;
      v.place[0] += middle; v.on.x += middle; bay.id += a.col;
    }
  }

  // → { point, thing } of what is under a pixel, or null
  pick(x, y, camera, { width, height }) {
    const { ray, house } = this;
    ray.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera); ray.near = camera.near; ray.far = 80;
    let best = null; const p = new Vector3(), from = ray.ray.origin;
    const meet = (thing, point) => { const d = point.distanceTo(from); if (!best || d < best.d) best = { d, point: point.clone(), thing }; };
    for (const thing of this.list) {
      if (thing.container || (thing.place.here ?? 1) < 0.5) continue;
      // very near a robot the camera is inside its box; what counts then is what it is made of
      const box = thing.box();
      if (box.isEmpty()) continue;
      const inside = box.containsPoint(from);
      if (inside ? !thing.mesh : !ray.ray.intersectBox(box, p)) continue;
      if (thing.mesh) this.precisely(thing, meet); else meet(thing, p);
    }
    for (const [place, thing] of [...house.rooms.map((r) => [r, r.thing]), ...(this.store ? house.aisles.map((a) => [a, this.store]) : [])]) {
      const at = this.shell(place, thing); if (at && place.here > 0.5) meet(thing, at);
    }
    return best;
  }

  precisely(thing, meet) {
    const { ray } = this, [dx, dz] = thing.place.shift, was = ray.ray.origin.clone(); ray.ray.origin.x -= dx; ray.ray.origin.z -= dz;
    const hit = ray.intersectObject(thing.mesh, true).find((h) => h.object.isMesh && shown(h.object, thing.mesh)); ray.ray.origin.copy(was);
    if (hit) meet(thing, hit.point.add(new Vector3(dx, 0, dz)));
  }

  // floor, back and side walls of a room: where a ray that meets nothing else ends
  shell(place, thing) {
    const b = thing.box(), { origin: o, direction: d } = this.ray.ray, [dx, dz] = place.shift;
    const x0 = W.x0 + dx, x1 = (thing === this.store ? W.x0 + W.step[0] : W.x1) + dx, z0 = dz, z1 = dz + W.h;
    let far = Infinity;
    for (const [axis, lo, hi] of [['x', x0, x1], ['y', b.min.y, W.y1], ['z', z0, z1]]) {
      if (Math.abs(d[axis]) < 1e-9) continue;
      const out = ((d[axis] > 0 ? hi : lo) - o[axis]) / d[axis]; far = Math.min(far, out);
    }
    if (far <= 0 || far === Infinity) return null;
    const at = o.clone().addScaledVector(d, far), e = 1e-3;
    return at.x > x0 - e && at.x < x1 + e && at.y > b.min.y - e && at.y < W.y1 + e && at.z > z0 - e && at.z < z1 + e ? at : null;
  }
}
