// A robot being built, and the parts still lying beside it, as they look from across the street: one mesh for all of it. Every part is
// in it twice, in its place and on the bench, and only what is there now is drawn. That costs a list of numbers when something changes.
//   const coarse = new Coarse(parts, assembly)      parts: the group with the robot and the loose parts, just laid out and not touched yet
//   coarse.show(true)                               instead of `parts`
//   coarse.refresh()                                something may have changed
import { BufferAttribute, Group, Matrix4 } from 'three';
import { coarseOf } from '../look-lab/far.js';

export class Coarse {
  constructor(parts, assembly) {
    Object.assign(this, { parts, group: new Group(), pieces: [], seen: '' });
    parts.updateMatrixWorld(true);
    const back = new Matrix4().copy(parts.matrixWorld).invert(), { group } = assembly.built, add = (mesh, there) => {
      const { aTint, aFlags } = mesh.isMesh ? mesh.geometry.attributes : {};
      if (aTint && aFlags) this.pieces.push({ mesh, matrix: new Matrix4().multiplyMatrices(back, mesh.matrixWorld), there });
    };
    const home = group.parent;                              // not while somebody carries it, and not when it is gone
    group.traverse((mesh) => add(mesh, () => group.visible && group.parent === home && shown(mesh, group)));
    for (const part of assembly.parts) part.stand?.traverse((mesh) => add(mesh, () => part.stand.parent === parts && part.stand.visible));
    this.make();
    this.group.visible = false;
  }

  make() {
    const { mesh, ends } = coarseOf(this.pieces), count = ends.at(-1) ?? 0;
    this.all = Uint32Array.from({ length: count }, (_, i) => i);
    this.pieces.forEach((piece, k) => { piece.from = k ? ends[k - 1] : 0; piece.to = ends[k]; piece.mesh = null; });
    mesh.geometry.setIndex(new BufferAttribute(this.all.slice(), 1));
    this.mesh = mesh; this.group.add(mesh);
  }

  dispose() { this.group.removeFromParent(); this.mesh.geometry.dispose(); }

  show(yes) {
    if (yes === this.group.visible) return;
    this.group.visible = this.parts.userData.isCoarseNow = yes; this.parts.visible = !yes;
    if (yes) this.refresh();
  }

  refresh() {
    const there = this.pieces.map((piece) => piece.there()), key = there.map(Number).join('');
    if (key === this.seen) return;
    this.seen = key;
    const { index } = this.mesh.geometry;
    let n = 0;
    this.pieces.forEach(({ from, to }, k) => { if (there[k]) { index.array.set(this.all.subarray(from, to), n); n += to - from; } });
    index.needsUpdate = true; this.mesh.geometry.setDrawRange(0, n);
  }
}

// Is this mesh, and everything it hangs in up to the robot, switched on?
function shown(mesh, group) {
  for (let o = mesh; o && o !== group; o = o.parent) if (!o.visible) return false;
  return true;
}
