// An old machine that is taken apart in a bay. The forklift brings it from its place at the edge of the hall and sets it on two timbers; the
// steel hands lift out of it what the agent wants, one after the other; and when nothing of it is wanted any more the forklift takes the rest
// back to where it stood.
//
// Which part stands where in it comes with the model of the machine that is built (BIG.md 4.4):
//   model.donors = [{ id: 'hatchback', parts: { [item]: { mid: [mm], turn: [x, y, z, w], out: [x, y, z] } } }]
// mid: the middle of the part in the donor (front +x, floor z 0). turn: how it is turned there, seen from how it is turned in the robot.
// out: which way it comes off (up, when that is not said). donorsOf(design, model, DONORS) works this out from what the design says.
import { Euler, Group, Quaternion, Vector3 } from 'three';
import { car, excavator, forklift } from './donors.js';
import { painted } from './kit.js';
import { FLOOR, SPOTS } from './plan.js';

const M = 0.001, UP = new Vector3(0, 0, 1);
// In the frame of a bay, outwards and back: where the donor of this bay waits, the free way behind the columns, and the place where it is taken apart
const WAITS = [22.15, 25], WAY = 17.6, AT = SPOTS.donor, REACH = 1.33;
const TIMBER = 0.24, FORKS = 0.17;                                          // how high it stands while it is worked on, and how high its floor is
const LOOKS = {
  hatchback: { make: (gone) => car({ bonnet: false, engine: false, wheels: (x, q) => !gone.has(`${x > 0 ? 'f' : 'r'}${q > 0 ? 'l' : 'r'}`) }), paint: '#7a9bb0' },
  forklift: { make: () => forklift(), paint: '#d9b25a', turn: 0 },
  'digger-small': { make: () => excavator(), paint: '#dd9a26', scale: 0.55 },
};

export class Donor {
  constructor(bay) {
    this.bay = bay; this.group = new Group(); this.parts = new Map(); this.where = 'waits'; this.id = null;
    this.paint = painted(LOOKS.hatchback.paint);
    this.look('hatchback', new Set());
    this.park();
  }

  look(id, gone) {
    const { make, paint, scale = 1 } = LOOKS[id] ?? LOOKS.hatchback;
    this.mesh?.removeFromParent(); this.mesh?.geometry.dispose();
    this.mesh = make(gone).mesh(this.paint); this.mesh.scale.setScalar(scale); this.group.add(this.mesh);
    this.paint.userData.paint?.value.set(paint); this.shown = id;
  }

  hall([o, y]) { const { machine } = this.bay.place; return { x: machine[0] + this.bay.on(o), y: machine[1] + y }; }
  get outwards() { return this.bay.out > 0 ? 0 : Math.PI; }

  // back in its place at the edge of the hall
  park() {
    const { x, y } = this.hall(WAITS); this.bay.yard.scene.add(this.group);
    this.group.position.set(x, y, FLOOR); this.group.rotation.set(0, 0, Math.PI / 2); this.where = 'waits';
  }

  // ---- what is wanted

  // the models say it (above). Things that come out of a donor have a place of their own, like a shelf
  expect(model) {
    this.parts.clear();
    for (const { id, parts } of model.donors ?? []) for (const [item, place] of Object.entries(parts)) this.parts.set(item, { donor: id, ...place });
  }
  has(rec) { return Boolean(rec?.node && rec.node.parent === this.group); }
  part(rec) { return this.parts.get(String(rec.thing.key).slice(5)); }
  get empty() { return !this.group.children.some((o) => o !== this.mesh && o.children.length); }

  // which way a part comes out, in the bay
  out(rec) { return new Vector3(...(this.part(rec)?.out ?? [0, 0, 1])).applyQuaternion(this.group.quaternion).normalize(); }

  set(node, { mid, turn = [0, 0, 0, 1] } = { mid: [-1500, 0, 700] }) {                   // not a part of it: then it lies in the boot
    this.group.add(node); node.position.set(...mid.map((v) => v * M)); node.quaternion.set(...turn);
  }
  // Everything that will be taken out of it stands in it from the start, while it is still far away
  stock(id) {
    const { pieces, stage, seen } = this.bay;
    for (const [item, place] of this.parts) {
      const of = stage.view.items.get(item)?.of;
      if (place.donor !== id || !of || seen.of(`item:${item}`)?.node) continue;
      const stead = new Group(); stead.add(pieces.item(of, (piece) => !piece.rec).holder); this.set(stead, place);
    }
  }
  // the stage has got to it: these can be taken now
  fill(recs) {
    for (const rec of recs) { this.bay.seen.theirs.add(rec.node); this.set(rec.node, this.part(rec)); rec.node.visible = true; }
    for (const o of [...this.group.children]) if (o !== this.mesh && !o.children.length) o.removeFromParent();
  }

  // ---- the forklift and it. Generators, once per picture

  // Over there, and the forks under it
  * fetch(id) {
    const { truck } = this.bay;
    if (this.where !== 'waits') return;
    this.look(id, new Set([...this.parts].filter(([, p]) => p.donor === id).map(([item]) => /wheel_([fr][lr])/.exec(item)?.[1]).filter(Boolean)));
    this.stock(id);
    const from = this.hall([WAY, 9.5]), turn = this.hall([WAY, WAITS[1]]), { x, y } = this.hall([WAITS[0] - REACH, WAITS[1]]);
    truck.lift = 0.06; truck.along([from, turn, { x, y }], this.outwards);
    while (truck.path) yield;
    truck.lift = FORKS + 0.16;
    while (truck.high < FORKS) yield;
    truck.forks.attach(this.group); this.where = 'forks';
    while (!truck.there) yield;
  }

  // Into the bay, and down onto the timbers
  * bring() {
    if (this.where !== 'forks') return;
    const { bay } = this, { truck } = bay, back = this.hall([WAY, WAITS[1]]), corner = this.hall([WAY, AT[1]]), { x, y } = this.hall([AT[0] + REACH, AT[1]]);
    truck.creep(back.x, back.y, 1.3);
    while (truck.path) yield;
    truck.lift = FORKS + TIMBER + 0.10;
    truck.along([corner, { x, y }], this.outwards + Math.PI);
    while (truck.path || !truck.there) yield;
    truck.lift = FORKS + TIMBER - 0.05;
    while (truck.high > FORKS + TIMBER) yield;
    bay.group.attach(this.group); this.where = 'bay';
    bay.tell('land', { at: bay.world(this.group.position), kg: 900 });
    while (!truck.there) yield;
    truck.creep(corner.x, corner.y, 1.5);
    while (truck.path) yield;
    truck.near = false; truck.lift = 0.06;
  }

  // Nothing of it is wanted any more
  * clear() {
    if (this.where !== 'bay') return;
    const { truck } = this.bay, corner = this.hall([WAY, AT[1]]), { x, y } = this.hall([AT[0] + REACH, AT[1]]), back = this.hall([WAY, WAITS[1]]), end = this.hall([WAITS[0] - REACH, WAITS[1]]);
    truck.lift = FORKS + TIMBER - 0.05; truck.along([this.hall([WAY, 9.5]), corner, { x, y }], this.outwards + Math.PI);
    while (truck.path || !truck.there) yield;
    truck.lift = FORKS + TIMBER + 0.10;
    while (truck.high < FORKS + TIMBER) yield;
    truck.forks.attach(this.group); this.where = 'forks';
    while (!truck.there) yield;
    truck.creep(corner.x, corner.y, 1.5);
    while (truck.path) yield;
    truck.along([back, end], this.outwards);
    while (truck.path) yield;
    truck.lift = 0.06;
    while (truck.high > FORKS) yield;
    this.park();
    truck.creep(back.x, back.y, 1.3);
    while (truck.path) yield;
  }
}

// Which way a part comes off: what sits at the side to the side, what hangs at the end to that end, everything else up
const ASIDE = /^(wheel|hub|half|drive|final|track|roller|door|wing)/, AHEAD = /^(forks|mast|bucket)/, BACK = /^(tailgate|exhaust|tank)/;

// Where each part of the design stood in its donor. DONORS: of core/donors.js; model: with the boxes of its items, in the frame of the robot.
// mirror: a left part and a right one that are the same but for a mirror ('x', 'y' or 'z') stay what they are
export function donorsOf(design, model, DONORS, boxOf) {
  const turned = ([a = 0, b = 0, c = 0] = []) => new Quaternion().setFromEuler(new Euler(...[a, b, c].map((d) => (d * Math.PI) / 180), 'ZYX'));
  return Object.entries(design.donors ?? {}).map(([id, { kept = [] }]) => {
    const parts = {};
    for (const part of (DONORS[id]?.parts ?? []).filter((p) => kept.includes(p.id))) {
      // when its name was taken already it got a number
      const item = design.items.find((i) => i.use === part.use && (i.id === part.id || i.id.replace(/\d+$/, '') === part.id)), seen = model.items.find((i) => i.id === item?.id);
      if (!item || !seen) continue;
      const box = boxOf(seen.mesh), mid = new Vector3(...box.min).add(new Vector3(...box.max)).multiplyScalar(0.5);
      const turn = turned(part.rot).multiply(turned(item.rot).invert()), flip = (v) => { if (part.mirror) v[part.mirror] *= -1; return v; };
      if (part.mirror) for (const axis of 'xyz') if (axis !== part.mirror) turn[axis] *= -1;
      const at = mid.sub(flip(new Vector3(...item.at))).applyQuaternion(turn).add(flip(new Vector3(...part.at)));
      const side = ASIDE.test(part.id) ? [0, Math.sign(at.y) || 1, 0] : AHEAD.test(part.id) ? [1, 0, 0] : BACK.test(part.id) ? [-1, 0, 0] : [0, 0, 1];
      parts[item.id] = { mid: at.toArray(), turn: turn.toArray(), out: side };
    }
    return { id, parts };
  }).filter((d) => Object.keys(d.parts).length);
}
export { UP };
