// What the store lends to whoever is up there: a part off its shelf, and a crate that stands ready on a stool.
//   const stock = new Stock({ places, shelves, light, aisles })     places: what stands on the shelves, shelves: the meshes of it (look-lab/shelf.js)
//   stock.crateFor(aisle)            the crate that waits in this aisle
//   stock.find(aisle, id)            where a thing of this kind stands: { p, q, taken() }; taken(): it is off the shelf now
//   stock.refill(aisle)              nobody is there: the shelves are full again, and a new crate stands there
//   stock.turnTo(aisle)              before an aisle is drawn: all aisles share one set of shelves, but not the gaps in them
//   stock.version                    goes up whenever something was taken off or put back
import { Matrix4, Quaternion, Vector3 } from 'three';
import { COMPONENTS } from '../../core/catalog.js';
import { Shapes } from '../crew/shapes.js';
import { crateThing } from './crate.js';

const STOOL = { at: [0.98, 2.62], high: 0.40, w: 0.44, d: 0.32 }, GONE = new Matrix4().makeScale(0, 0, 0);

export class Stock {
  constructor({ places, shelves, light, aisles }) {
    Object.assign(this, { places, light, gaps: [], shown: null, version: 0, kinds: new Map() });
    shelves.traverse((o) => {
      if (!o.isInstancedMesh) return;
      const { part } = o.userData;
      this.kinds.set(part, [...(this.kinds.get(part) ?? []), o]);
    });
    this.open(aisles);
  }

  // also for aisles that are added later
  open(aisles) { for (const aisle of aisles) if (!aisle.crate) { aisle.content.add(this.light.adopt(stool())); this.crateFor(aisle); } }

  crateFor(aisle) {
    if (!aisle.crate) {
      aisle.crate = crateThing(aisle.content); this.light.adopt(aisle.crate.group);
      aisle.crate.put(new Vector3(...STOOL.at, STOOL.high + 0.0005), new Quaternion());
    }
    return aisle.crate;
  }

  // Not every kind has room on the shelves. What has none lies behind something of its kind, and that stays where it is
  find(aisle, id) {
    const like = COMPONENTS[id]?.kind, all = this.places.filter((p) => p.id === id);
    const i = Math.max(0, all.findIndex((_, k) => !this.gaps.some((g) => g.aisle === aisle && g.id === id && g.i === k)));
    const spot = all[i] ?? this.places.find((p) => COMPONENTS[p.id]?.kind === like) ?? this.places[0], matrix = new Matrix4().fromArray(spot.m);
    const box = COMPONENTS[spot.id]?.box ?? [[0, 0, 0], [0, 0, 0]], p = new Vector3(...box[0].map((x, k) => (x + box[1][k]) / 2000)).applyMatrix4(matrix);
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(matrix));
    return { p, q, taken: () => { if (all[i]) { this.gaps.push({ aisle, id, i, matrix }); this.changed(); } } };
  }

  changed() { this.shown = null; this.version++; }

  refill(aisle) {
    for (const gap of this.gaps.filter((g) => g.aisle === aisle)) this.put(gap, gap.matrix);
    this.gaps = this.gaps.filter((g) => g.aisle !== aisle); this.changed();
    aisle.crate = null; this.crateFor(aisle);
  }

  put({ id, i }, matrix) {
    for (const mesh of this.kinds.get(id) ?? []) { mesh.setMatrixAt(i, new Matrix4().multiplyMatrices(matrix, mesh.userData.own)); mesh.instanceMatrix.needsUpdate = true; }
  }

  turnTo(aisle) {
    if (this.shown === aisle || !this.gaps.length) return;
    this.shown = aisle;
    for (const gap of this.gaps) this.put(gap, gap.aisle === aisle ? GONE : gap.matrix);
  }
}

function stool() {
  const { at: [x, y], high, w, d } = STOOL, shapes = new Shapes().block('ash', [0, 0, high - 0.011], [w, d, 0.022], 0.006);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    shapes.rod('ash', [a * (w / 2 - 0.02), b * (d / 2 - 0.02), 0], [a * (w / 2 - 0.05), b * (d / 2 - 0.05), high - 0.02], 0.013, 0.015);
  }
  for (const b of [-1, 1]) shapes.rod('ash', [-w / 2 + 0.03, b * (d / 2 - 0.03), 0.14], [w / 2 - 0.03, b * (d / 2 - 0.03), 0.14], 0.008);
  const one = shapes.done('stool'); one.position.set(x, y, 0);
  return one;
}
