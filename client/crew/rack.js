// Everything that stands still in a tool box, drawn as one thing.
// A tote full of tools is some thirty meshes, and each is drawn twice (picture and shadow). Together they are one or two.
//   const rack = new Rack(group); rack.add('hammer', object);      object as it stands, in the frame of `group`
//   rack.show('hammer', false)                                      somebody took it
import { BufferAttribute, Matrix4, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const inverse = new Matrix4();

export class Rack {
  constructor(group) { Object.assign(this, { group, sorts: new Map(), hidden: new Set(), dirty: true, built: false }); }

  // The object must hang in the group already; its meshes are copied, the object itself is not touched
  add(name, object) {
    this.group.updateWorldMatrix(true, false);
    object.updateWorldMatrix(true, true);
    inverse.copy(this.group.matrixWorld).invert();
    object.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const sort = this.sorts.get(mesh.material) ?? { pieces: [], casts: mesh.castShadow };
      this.sorts.set(mesh.material, sort);
      sort.pieces.push({ name, geometry: mesh.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)) });
    });
  }

  show(name, on) {
    if (this.hidden.has(name) !== on) return;
    if (on) this.hidden.delete(name); else this.hidden.add(name);
    this.dirty = true;
  }

  step() {
    if (!this.dirty) return;
    this.dirty = false;
    if (!this.built) this.build();
    for (const { mesh, ranges, all } of this.sorts.values()) {              // only the triangles of what is there
      const { index } = mesh.geometry;
      let n = 0;
      for (const { name, from, to } of ranges) if (!this.hidden.has(name)) { index.array.set(all.subarray(from, to), n); n += to - from; }
      index.needsUpdate = true;
      mesh.geometry.setDrawRange(0, n);
      mesh.visible = n > 0;
    }
  }

  build() {
    this.built = true;
    for (const [material, sort] of this.sorts) {
      const geometry = mergeGeometries(sort.pieces.map((p) => p.geometry));
      let from = 0;
      sort.ranges = sort.pieces.map(({ name, geometry: g }) => { const to = from + (g.index ? g.index.count : g.attributes.position.count), range = { name, from, to }; from = to; g.dispose(); return range; });
      if (!geometry.index) geometry.setIndex(new BufferAttribute(Uint32Array.from({ length: from }, (_, i) => i), 1));
      sort.all = geometry.index.array.slice();
      sort.pieces = [];
      sort.mesh = new Mesh(geometry, material);
      sort.mesh.castShadow = sort.casts; sort.mesh.receiveShadow = true; sort.mesh.name = 'tools at rest';
      this.group.add(sort.mesh);
    }
  }

  dispose() { for (const { mesh } of this.sorts.values()) { mesh?.geometry.dispose(); mesh?.removeFromParent(); } }
}
