// The roller shutters that close over the shelves of the store before the crane takes it away, so that nothing falls out. They belong to the
// lid and go up with it.
import { Group, Mesh } from 'three';
import { Shape, solid } from './kit.js';
import { W } from '../house/plan.js';

const SHELF = [-1.90, 1.62], FRONT = 3.49, TOP = 2.16, SLATS = 27, DEEP = TOP / SLATS, HID = 0.8;       // FRONT: the open cupboard doors of the store reach forward to 3.52 and to the side to -1.86

export class Shutters {
  constructor(parent) {
    this.group = new Group(); parent.add(this.group);
    const wide = SHELF[1] - SHELF[0], x = (SHELF[0] + SHELF[1]) / 2, box = new Shape(), slats = new Shape();
    box.block('duck', [x, FRONT - 0.02, TOP + 0.06], [wide + 0.14, 0.22, 0.22], { bevel: 0.05 });
    for (const q of [-1, 1]) box.block('mill', [x + q * (wide / 2 + 0.03), FRONT, TOP / 2], [0.05, 0.05, TOP], { bevel: 0.008 });
    for (let k = 0; k < SLATS; k++) slats.block('linen', [x, FRONT, -(k + 0.5) * DEEP], [wide, 0.022, DEEP], { bevel: 0.006 });
    slats.block('red', [x, FRONT, -TOP + 0.03], [wide, 0.05, 0.06], { bevel: 0.012 });
    const boxes = box.geometry(), curtains = slats.geometry();
    this.fronts = [0, 1].map((col) => {
      const curtain = new Mesh(curtains, solid), at = new Group();
      at.position.set(col * W.step[0], 0, W.step[1]); at.add(new Mesh(boxes, solid), curtain); this.group.add(at);
      return { at, curtain };
    });
    this.set(0, 0);
  }

  // out: how far the boxes have come out of the wall over the shelves. k: how far the shutters are down; what is still rolled up is in the box
  set(k, out) {
    for (const { at, curtain } of this.fronts) { at.position.y = (1 - out) * HID; curtain.position.z = TOP; curtain.scale.z = Math.max(0.001, k); curtain.visible = k > 0.002; }
    this.group.visible = out > 0.002;
  }
}
