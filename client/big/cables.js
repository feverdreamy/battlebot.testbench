// Wires that something bent took along. Metal says where such a wire lies now (`form.wires: [{ i, path }]`, i: place in robot.wires, mm at rest);
// the rope that swings between the ends (look/wires.js) is only told new places to hang from, so it still swings, tears and falls as before.
//
//   new Cables(built, model); cables.lay(paths)      paths: Map(i → path) of the forms up to now. Every picture: a wire cut meanwhile has new pieces
import { Quaternion, Vector3 } from 'three';
import { resample } from '../look/wires.js';

const at = (line, s, out) => { const f = Math.max(0, Math.min(1, s)) * (line.length - 1), k = Math.min(line.length - 2, Math.floor(f)); return out.lerpVectors(line[k], line[k + 1], f - k); }, _o = new Vector3(), _a = new Vector3(), _b = new Vector3(), _e = new Vector3(), _q = new Quaternion();

// Which point of the wire (mm) each corner (m) of its ties is nearest to. That stays so for good, and there are many of them: worked out once, in plain numbers
function nearest(corners, points) {
  const n = points.length, x = new Float64Array(3 * n), out = new Uint16Array(corners.length / 3); points.forEach((q, k) => { x[3 * k] = q.x / 1000; x[3 * k + 1] = q.y / 1000; x[3 * k + 2] = q.z / 1000; });
  for (let k = 0; k < out.length; k++) {
    const a = corners[3 * k], b = corners[3 * k + 1], c = corners[3 * k + 2]; let near = Infinity, best = 0;
    for (let i = 0; i < n; i++) { const u = x[3 * i] - a, v = x[3 * i + 1] - b, w = x[3 * i + 2] - c, d = u * u + v * v + w * w; if (d < near) { near = d; best = i; } }
    out[k] = best;
  }
  return out;
}

export class Cables {
  constructor(built, model) { this.wires = (model.wires ?? []).map((spec) => ({ spec, wire: built.wires?.get(spec.id) ?? null, path: null, way: null, old: null })); this.moved = false; }

  // A blow can tug every wire at once. Measure one set of ties per picture on
  // the way there, without moving anything until the moment on the tape.
  ahead(paths) {
    if (!paths || paths === this.ready) return;
    for (const i of paths.keys()) {
      const w = this.wires[i], ties = w?.wire?.ties; if (!ties || ties.userData.by) continue;
      w.old ??= resample(w.spec.path).points;
      ties.userData.by = nearest(ties.userData.asBuilt ?? ties.geometry.attributes.position.array, w.old); return;
    }
    this.ready = paths;
  }

  lay(paths) {
    if (!paths && !this.moved) return; this.moved = !!paths;
    this.wires.forEach((w, i) => {
      const path = paths?.get(i) ?? null; if (!w.wire || (!path && !w.path)) return; const { wire, spec } = w;
      if (path !== w.path) { w.path = path; w.old ??= resample(spec.path).points; w.way = path && resample(path).points.map((p, k) => p.sub(w.old[k]).multiplyScalar(0.001)); }      // how far each point along it has gone, m
      for (const piece of wire.pieces) {
        if (piece.laid === path || (!path && !piece.asBuilt)) continue; piece.asBuilt ??= piece.rest.map((q) => q.clone()); piece.laid = path;
        piece.rest.forEach((q, k) => { q.copy(piece.asBuilt[k]); if (w.way) q.add(at(w.way, piece.from + ((piece.to - piece.from) * k) / (piece.rest.length - 1), _o)); });
      }
      if (w.done === path) return; w.done = path;              // the rest only when metal has moved, not in every picture
      // a plug or a lug goes with its end and turns with the wire: some have a place of their own, others are drawn where they sit
      wire.terminals?.forEach((m, k) => {
        if (!m || m.parent === wire.object) return; const was = (m.userData.asBuilt ??= { p: m.position.clone(), q: m.quaternion.clone() }); if (!w.way) { m.position.copy(was.p); m.quaternion.copy(was.q); return; }
        const n = w.old.length, e = k ? n - 1 : 0, i = k ? n - 4 : 3, end = _e.copy(w.old[e]).multiplyScalar(0.001);
        _a.subVectors(w.old[i], w.old[e]).multiplyScalar(0.001); _b.copy(_a).add(w.way[i]).sub(w.way[e]); _q.setFromUnitVectors(_a.normalize(), _b.normalize());
        m.position.copy(was.p).sub(end).applyQuaternion(_q).add(end).add(w.way[e]); m.quaternion.multiplyQuaternions(_q, was.q);
      });
      if (wire.ties) {                                        // each tie with the bit of wire it holds
        const p = wire.ties.geometry.attributes.position, was = (wire.ties.userData.asBuilt ??= p.array.slice());
        const by = w.way && (wire.ties.userData.by ??= nearest(was, w.old));
        for (let k = 0; k < p.count; k++) {
          _a.fromArray(was, 3 * k); if (by) _a.add(w.way[by[k]]);
          p.setXYZ(k, _a.x, _a.y, _a.z);
        }
        p.needsUpdate = true; wire.ties.geometry.boundingSphere = null;
      }
    });
  }
}
