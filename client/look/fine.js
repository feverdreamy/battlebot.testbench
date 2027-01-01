// The small things on a large machine: beads of its welds, ties round its hoses, the hoses themselves. Thousands of them, and in most
// pictures each is smaller than a dot. So they are drawn as finely as can be seen from where the camera stands, every one for itself:
//
//   fine.add(mesh, size, plainer)   many of the same (InstancedMesh), each about `size` m thick: left out where that is less than a dot.
//                                   plainer: two geometries with fewer corners, for under 9 and under 3.5 dots
//   fine.tube(cable, od, length)    a Cable: rings and sides by how many dots it is thick and long
//   fine.join()                     all welds on one part are drawn at one go from now on. Not where they are put on one after the other (crew/assembly.js)
//   fine.gather(links)              and those of all parts of a link, and the ties that stay on it, for as long as each is where it was built (large machines)
//   fine.look(camera, high)         before a picture; high: how many dots high it is

import { InstancedMesh, Vector3 } from 'three';

const DOT = 0.9;                       // of a dot: less than that is left out. It comes back at a tenth more, so that nothing flickers at the border
const _at = new Vector3(), lies = ({ position: p, quaternion: q, scale: s, matrixAutoUpdate }) => matrixAutoUpdate && p.x === 0 && p.y === 0 && p.z === 0 && Math.abs(q.w) === 1 && s.x === 1 && s.y === 1 && s.z === 1;

export class Fine {
  constructor(root) { Object.assign(this, { root, many: [], tubes: [], gathered: [] }); }

  add(mesh, size, plainer) { mesh.userData.fine = true; this.many.push({ mesh, size, near: mesh.boundingSphere, layers: undefined, shapes: [mesh.geometry, ...plainer] }); }
  tube(cable, od, length) { this.tubes.push({ cable, od, length }); }

  join() {
    const welds = new Map();
    for (const one of this.many) { if (!one.mesh.userData.weld) continue; const { parent } = one.mesh, key = `${parent.id} ${one.size}`; if (!welds.has(key)) welds.set(key, []); welds.get(key).push(one); }
    for (const [first, ...rest] of welds.values()) {
      if (!rest.length) continue;
      const meshes = [first, ...rest].map((one) => one.mesh), mesh = new InstancedMesh(first.shapes[0], first.mesh.material, meshes.reduce((n, m) => n + m.count, 0)); let at = 0;
      for (const m of meshes) { mesh.instanceMatrix.array.set(m.instanceMatrix.array.subarray(0, 16 * m.count), at); at += 16 * m.count; }
      mesh.receiveShadow = true; mesh.userData.fine = true; mesh.computeBoundingSphere(); first.mesh.parent.add(mesh);
      for (const m of meshes) { m.removeFromParent(); m.dispose(); }
      for (const one of rest) for (const g of one.shapes) g.dispose();
      Object.assign(first, { mesh, near: mesh.boundingSphere }); this.many = this.many.filter((one) => !rest.includes(one));
    }
  }

  gather(links) {
    const all = new Map(), on = new Set(links);
    for (const one of this.many) {
      const { mesh } = one, part = mesh.userData.weld ? mesh.parent : mesh, link = part.parent; if (!on.has(link) || one.layers !== undefined || !lies(part)) continue;
      const key = [link.id, one.size, mesh.castShadow, mesh.layers.mask, ...one.shapes.map((g) => g.id)].join(); if (!all.has(key)) all.set(key, []); all.get(key).push({ one, mesh, part, link, mask: mesh.layers.mask, from: 0, off: false });
    }
    for (const parts of all.values()) {
      if (parts.length < 2) continue; const { one, link, mask } = parts[0], mesh = new InstancedMesh(one.shapes[0], one.mesh.material, parts.reduce((n, p) => n + p.mesh.count, 0)); let at = 0;
      for (const p of parts) { p.from = at; at += p.mesh.count; this.set(mesh, p); p.mesh.layers.mask = 0; }
      mesh.castShadow = one.mesh.castShadow; mesh.receiveShadow = one.mesh.receiveShadow; mesh.layers.mask = mask; mesh.userData.fine = true; mesh.name = 'small things of a link'; mesh.computeBoundingSphere(); link.add(mesh);
      const joint = { mesh, size: one.size, near: mesh.boundingSphere.clone(), layers: undefined, shapes: one.shapes }; this.many.push(joint); this.gathered.push({ mesh, parts }); const those = new Set(parts.map((p) => p.one)); this.many = this.many.filter((x) => !those.has(x));
    }
  }

  set(mesh, p) { const a = mesh.instanceMatrix, own = p.mesh.instanceMatrix.array.subarray(0, 16 * p.mesh.count); if (p.off) a.array.fill(0, 16 * p.from, 16 * (p.from + p.mesh.count)); else a.array.set(own, 16 * p.from); a.addUpdateRange(16 * p.from, own.length); a.needsUpdate = true; }

  // Whatever has come off, is hidden or has been turned has its small things to itself again
  part() {
    for (const { mesh, parts } of this.gathered) for (const p of parts) {
      const off = p.part.parent !== p.link || !p.part.visible || !p.mesh.visible || !lies(p.part); if (off === p.off) continue; p.off = off; this.set(mesh, p);
      if (off) { p.mesh.layers.mask = p.mask; p.one.layers = undefined; this.many.push(p.one); } else { p.mesh.layers.mask = 0; this.many = this.many.filter((x) => x !== p.one); }
    }
  }

  look(camera, high) {
    if (!this.many.length && !this.tubes.length) return; if (this.gathered.length) this.part();
    const dots = (high * camera.zoom) / (2 * Math.tan((camera.fov * Math.PI) / 360));                // that a metre is high, a metre away
    for (const one of this.many) {
      const { mesh, size, near } = one;
      const far = Math.max(0.05, _at.copy(near.center).applyMatrix4(mesh.matrixWorld).distanceTo(camera.position) - near.radius), seen = (dots * size) / far;
      // on no layer at all: `visible` is whoever puts the machine together
      if (one.layers === undefined ? seen < DOT : seen > 1.1 * DOT) [one.layers, mesh.layers.mask] = one.layers === undefined ? [mesh.layers.mask, 0] : [undefined, one.layers];
      mesh.geometry = one.shapes[seen > 9 ? 0 : seen > 3.5 ? 1 : 2];
    }
    this.tubes = this.tubes.filter((t) => !t.cable.gone);
    for (const { cable, od, length } of this.tubes) {
      const p = cable.points, far = Math.max(0.05, _at.copy(p[p.length >> 1]).applyMatrix4(this.root.matrixWorld).distanceTo(camera.position) - length / 2), wide = (dots * od) / far;
      cable.detail((dots * length) / far / 5, wide > 24 ? 20 : wide > 10 ? 12 : wide > 4 ? 8 : 6);      // a ring every five dots along
    }
  }

  dispose() { for (const { parts } of this.gathered) for (const { one } of parts) if (!this.many.includes(one)) this.many.push(one); this.gathered = [];
    for (const { mesh, shapes } of this.many) { for (const g of shapes) g.dispose(); mesh.dispose(); } this.many = []; this.tubes = []; }
}
