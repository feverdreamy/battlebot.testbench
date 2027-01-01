// Ties round hoses and beads of welds sit on every part and every hose of a machine, thousands of them in a hundred heaps. fine.js says which are seen, and how
// finely. Here all of them that have the same shape at this moment are drawn at one go, whatever they sit on: each heap's places are written down once a picture.
//
//   const many = new Many(built)
//   many.look(alone)              before every picture, after fine.look(). alone: every heap is drawn by itself as well (warm up)
//   many.dispose()
import { DynamicDrawUsage, InstancedMesh } from 'three';
import { MASK } from './bundle.js';

export class Many {
  constructor(built) {
    this.built = built; this.like = built.smallMaterial;
    this.heaps = new Map(); const room = new Map();
    for (const one of this.ones()) for (const g of new Set(one.shapes)) { const key = this.key(one.mesh, g); room.set(key, (room.get(key) ?? 0) + one.mesh.count); }
    for (const one of this.ones()) for (const g of one.shapes) { const key = this.key(one.mesh, g); if (!this.heaps.has(key)) this.heaps.set(key, this.heap(one.mesh, g, Math.ceil(room.get(key) * 1.25) + 32)); }
  }

  ones() { return this.built.fine.many.filter(({ mesh }) => mesh.isInstancedMesh && mesh.material === this.like); }
  key(mesh, g) { return `${g.id} ${mesh.castShadow} ${mesh.receiveShadow}`; }

  heap(like, g, room) {
    const mesh = new InstancedMesh(g.clone(), this.like, room); mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.userData.fine = true;       // a shape of its own: the other may be thrown away before
    mesh.castShadow = like.castShadow; mesh.receiveShadow = like.receiveShadow; mesh.count = 0; mesh.visible = false; mesh.name = 'many';
    mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; mesh.raycast = () => {}; this.built.group.add(mesh); return { mesh, room, n: 0 };
  }

  look(alone = false) {
    const { group } = this.built; for (const h of this.heaps.values()) h.n = 0;
    for (const one of this.built.fine.many) {
      const { mesh } = one, { layers } = mesh; if (one.layers !== undefined || !layers.mask || !mesh.isInstancedMesh || mesh.material !== this.like) continue;                       // too small to be seen now
      if (layers.mask !== MASK) one.mask = layers.mask; const h = this.heaps.get(this.key(mesh, mesh.geometry)), fits = h && h.n + mesh.count <= h.room; layers.mask = fits && !alone ? MASK : one.mask; if (!fits) continue; h.mesh.layers.mask = one.mask;
      let on = true; for (let o = mesh; on && o !== group; o = o?.parent) if (!o?.visible) on = false; if (on) this.put(h, mesh);
    }
    for (const { mesh, n } of this.heaps.values()) { const a = mesh.instanceMatrix; mesh.visible = n > 0; mesh.count = n; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true; } }
  }

  put(h, { count, matrixWorld, instanceMatrix }) {
    const w = matrixWorld.elements, a = instanceMatrix.array, to = h.mesh.instanceMatrix.array, w0 = w[0], w1 = w[1], w2 = w[2], w4 = w[4], w5 = w[5], w6 = w[6], w8 = w[8], w9 = w[9], w10 = w[10];
    for (let k = 0, i = 0, o = h.n * 16; k < count; k++) {
      for (let c = 0; c < 4; c++, i += 4, o += 4) { const x = a[i], y = a[i + 1], z = a[i + 2]; to[o] = w0 * x + w4 * y + w8 * z; to[o + 1] = w1 * x + w5 * y + w9 * z; to[o + 2] = w2 * x + w6 * y + w10 * z; to[o + 3] = a[i + 3]; }
      to[o - 4] += w[12]; to[o - 3] += w[13]; to[o - 2] += w[14];
    }
    h.n += count;
  }

  dispose() { for (const { mesh } of this.heaps.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose(); } this.heaps.clear(); }
}
