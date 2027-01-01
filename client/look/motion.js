// The parts of a machine that move inside a part: bells and shafts of motors, rods of rams, coils of springs, and ropes between links.
//
// An item can say triangle by triangle what it is made of: item.tints = [{ from, to, look, colour, moves }] (triangle numbers, what
// core/catalog/kit.js tintsOf() returns). moves: 'spin' goes round with the output shaft, 'slide' is the rod of a ram,
// 'follow' the half of a clutch or brake that goes round with what it drives or holds.
import { CatmullRomCurve3, CircleGeometry, CylinderGeometry, Matrix4, Mesh, Quaternion, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { geometryOf, moved, skinOf } from './skin.js';
import { bytesOf, lookIndex, stockColour } from './surface.js';
import { placing, raw } from './parts.js';
import { Cable, POINTS, Rope } from './wires.js';

// --- what each triangle is made of ------------------------------------------------------------------------------

// { of: which entry each triangle has, list: [{ look, colour, paint, moves }] }, or null when it is all one thing. Entry 0 is the item's own look
export function tintTable(tints, count, base, paintOf) {
  if (!Array.isArray(tints) || !tints.length) return null;
  const of = new Uint8Array(count), list = [{ ...base, moves: null }];
  for (const run of tints) {
    let k = 0;
    if (run.look || run.moves) {
      const look = run.look ?? null, paint = look ? paintOf(run) : base.paint;
      const entry = { name: look, look: look ? lookIndex(look) : base.look, colour: look ? (paint ? bytesOf(run.colour) : stockColour(look)) : base.colour, paint, hex: run.colour ?? null, moves: run.moves ?? null };
      k = list.findIndex((e, n) => n && e.look === entry.look && e.moves === entry.moves && e.paint === entry.paint && `${e.colour}` === `${entry.colour}`);
      if (k < 0) k = list.push(entry) - 1;
    }
    of.fill(k, Math.max(0, run.from), Math.min(count, run.to));
  }
  return { of, list };
}

// After a cut the triangles are new ones: each takes the tint of the old surface it lies in, fresh faces are the metal itself.
export function carryTints(table, old, now) {
  const count = now.i.length / 3, of = new Uint8Array(count), n = old.i.length / 3, box = new Float32Array(n * 6), grow = 0.06;
  for (let t = 0; t < n; t++) for (let c = 0; c < 3; c++) {
    const p = old.v[old.i[t * 3] * 3 + c], q = old.v[old.i[t * 3 + 1] * 3 + c], r = old.v[old.i[t * 3 + 2] * 3 + c];
    box[t * 6 + c] = Math.min(p, q, r) - grow; box[t * 6 + 3 + c] = Math.max(p, q, r) + grow;
  }
  for (let t = 0; t < count; t++) {
    if (now.fresh?.[t]) continue;
    const [x, y, z] = [0, 1, 2].map((c) => (now.v[now.i[t * 3] * 3 + c] + now.v[now.i[t * 3 + 1] * 3 + c] + now.v[now.i[t * 3 + 2] * 3 + c]) / 3);
    let best = -1, size = Infinity;
    for (let u = 0, k = 0; u < n; u++, k += 6) {
      if (x < box[k] || x > box[k + 3] || y < box[k + 1] || y > box[k + 4] || z < box[k + 2] || z > box[k + 5]) continue;
      const s = (box[k + 3] - box[k]) + (box[k + 4] - box[k + 1]) + (box[k + 5] - box[k + 2]);
      if (s < size) { size = s; best = u; }
    }
    if (best >= 0) of[t] = table.of[best];
  }
  return { of, list: table.list };
}

// The triangles that move and the ones that don't, as two meshes over the same corners.
export function sift(mesh, table, moves) {
  const pick = [[], []], of = [[], []], fresh = [[], []], n = mesh.i.length / 3;
  for (let t = 0; t < n; t++) {
    const k = moves(t) ? 1 : 0;
    pick[k].push(mesh.i[t * 3], mesh.i[t * 3 + 1], mesh.i[t * 3 + 2]); of[k].push(table ? table.of[t] : 0); if (mesh.fresh) fresh[k].push(mesh.fresh[t]);
  }
  return [0, 1].map((k) => ({ raw: { v: mesh.v, i: Uint32Array.from(pick[k]), fresh: mesh.fresh ? Uint8Array.from(fresh[k]) : null }, table: table ? { of: Uint8Array.from(of[k]), list: table.list } : null }));
}

// Middle (mm) of what a mesh really uses.
export function middleOf({ v, i }) {
  const lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9), p = new Vector3();
  for (const k of i) { p.fromArray(v, k * 3); lo.min(p); hi.max(p); }
  return { middle: lo.clone().add(hi).multiplyScalar(0.5), lo, hi };
}

// --- coils -------------------------------------------------------------------------------------------------------

// The catalogue gives a spring as a coarse pipe: rings of four or five corners along the wire. Read back from ring to ring, that is the line of
// the wire, and along it a round wire can be drawn. Null when the mesh is something else, or has been cut.
export function wireOf({ v, i }) {
  const ids = new Map(), at = [], of = new Int32Array(v.length / 3); for (let k = 0; k < of.length; k++) { const key = [0, 1, 2].map((c) => Math.round(v[k * 3 + c] * 200)).join(); let n = ids.get(key); if (n === undefined) { n = at.length; ids.set(key, n); at.push(new Vector3().fromArray(v, k * 3)); } of[k] = n; }
  const next = at.map(() => new Set()); for (let t = 0; t < i.length; t += 3) for (let c = 0; c < 3; c++) { const a = of[i[t + c]], b = of[i[t + ((c + 1) % 3)]]; if (a !== b) { next[a].add(b); next[b].add(a); } }
  for (const sides of [4, 5]) {
    if (at.length % sides || at.length < sides * 12) continue;
    for (let first = 0; first < at.length; first++) {       // the two ends are flat caps: a few corners that all know each other
      if (next[first].size > sides + 1) continue;
      for (const ring of rings(first, next, sides)) {
        const seen = new Set(ring), middles = []; let now = ring;
        for (;;) { middles.push(now.reduce((sum, k) => sum.add(at[k]), new Vector3()).divideScalar(sides)); const more = new Set(); for (const k of now) for (const n of next[k]) if (!seen.has(n)) more.add(n); if (!more.size) break; if (more.size !== sides) { middles.length = 0; break; } now = [...more]; now.forEach((k) => seen.add(k)); }
        if (middles.length * sides === at.length) return { points: middles, r: at[ring[0]].distanceTo(middles[0]) / (sides === 4 ? 1.2 : 1.1) };
      }
    }
  }
  return null;
}

function* rings(first, next, sides) {                       // closed rounds of `sides` neighbours that start here and lie close together
  const walk = function* (path) { const last = path.at(-1); if (path.length === sides) { if (next[last].has(first)) yield path; return; } for (const n of next[last]) if (!path.includes(n)) yield* walk([...path, n]); };
  yield* walk([first]);
}

export function roundWire({ points, r }, opt) {
  const curve = new CatmullRomCurve3(points, false, 'centripetal'), tube = skinOf(new TubeGeometry(curve, points.length * 4, r, 10), { ...opt, bevel: false });
  return [tube, ...[0, 1].map((k) => moved(skinOf(new CircleGeometry(r, 14), { ...opt, bevel: false }), placing(points.at(-k).toArray(), curve.getTangent(k).multiplyScalar(k ? 1 : -1).toArray())))];
}

// --- rams and springs --------------------------------------------------------------------------------------------

// Something with an eye at each end, held by two different links. The rod slides, a spring stretches.
export class Strut {
  static of(owner, item) {
    if (item.spec.kind !== 'ram' && item.spec.kind !== 'spring') return null;
    const { v, i } = item.raw, axis = longAxis(item.raw), c = item.frame.min.clone().add(item.frame.max).multiplyScalar(0.5);
    let lo = Infinity, hi = -Infinity, thin = Infinity;
    const p = new Vector3(), along = (k) => p.fromArray(v, k * 3).sub(c).dot(axis);
    for (const k of i) { const s = along(k); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    for (const e of [item.frame.max.clone().sub(item.frame.min)]) thin = Math.min(thin, e.x, e.y, e.z);
    const long = hi - lo; if (long < thin * 1.05) return null;                      // a torsion spring, or something else that is round about its axis
    const eye = Math.min(thin * 0.22, long * 0.08), ends = [lo + eye, hi - eye].map((s) => c.clone().addScaledVector(axis, s));
    // who holds which end: the nearest thing on another link
    let best = null;
    for (const other of owner.states) {
      if (other === item || other.spec.link === item.spec.link) continue;
      ends.forEach((e, k) => { const d = p.copy(e).clamp(other.frame.min, other.frame.max).distanceTo(e); if (d < (best?.d ?? 22)) best = { d, k, link: other.spec.link }; });
    }
    return best ? new Strut(owner, item, axis, ends, best) : null;
  }

  constructor(owner, item, axis, ends, held) {
    this.owner = owner; this.item = item; this.other = held.link;
    this.mine = ends[1 - held.k].clone().multiplyScalar(0.001); this.theirs = ends[held.k].clone().multiplyScalar(0.001);
    this.rest = this.theirs.clone().sub(this.mine); this.long = this.rest.length(); this.way = this.rest.clone().normalize(); this.most = reachOf(owner, item.spec.link, this.other, this.mine, this.theirs);
    // which end the rod is at
    const { i } = item.raw, table = item.tints, slides = table?.list.some((e) => e.moves === 'slide');
    let cut = null;
    if (item.spec.kind === 'ram' || slides) {
      const mid = this.mine.clone().add(this.theirs).multiplyScalar(500), p = new Vector3(), at = (k) => { p.fromArray(item.raw.v, k * 3).sub(mid); const s = p.dot(this.way); return [s, Math.sqrt(Math.max(0, p.lengthSq() - s * s))]; };
      if (slides) {
        let sum = 0, n = 0; i.forEach((k, c) => { if (table.list[table.of[(c / 3) | 0]].moves === 'slide') { sum += at(k)[0]; n++; } });
        this.far = sum / n > 0; cut = (t) => item.tints?.list[item.tints.of[t]]?.moves === 'slide';                 // asked of the mesh it has then: a ram that is cut into gets another one
      } else {                                              // nobody said: the rod is what sticks out thin at one end
        let r = 0; for (const k of i) r = Math.max(r, at(k)[1]);
        let a = Infinity, b = -Infinity; for (const k of i) { const [s, q] = at(k); if (q > r * 0.62) { a = Math.min(a, s); b = Math.max(b, s); } }
        const half = this.long * 500; this.far = half - b > a + half; const edge = this.far ? b : a, sign = this.far ? 1 : -1;
        cut = (t) => { let all = true, on = 0; const { i: now } = item.raw; for (let c = 0; c < 3; c++) { const s = (at(now[t * 3 + c])[0] - edge) * sign; if (s < -0.02) all = false; if (s < 0.05) on++; } return all && on < 3; };
      }
      item.divide('slide', cut);
      if (item.mover) {                                     // the hidden length of the rod
        const s = this.far ? 1 : -1; let edge = Infinity, r = 0;
        for (const k of item.mover.raw.i) edge = Math.min(edge, at(k)[0] * s);
        for (const k of item.mover.raw.i) { const [q, w] = at(k); if (q * s < edge + 0.3) r = Math.max(r, w); }
        const deep = Math.max(4, this.long * 480 + edge), from = mid.clone().addScaledVector(this.way, s * (edge + 0.5));
        item.mover.extra = [moved(skinOf(new CylinderGeometry(r, r, deep, 18, 1, true).rotateX(Math.PI / 2).translate(0, 0, deep / 2), { ...raw('steel-stainless'), bevel: false }), placing(from.toArray(), this.way.clone().multiplyScalar(-s).toArray()))];
        item.build();
      }
    }
    this.slides = !!item.mover; this.last = -1;
  }

  // What it held has been torn away: it stays behind as long as it was
  let() { this.lost = true; const { node, mover } = this.item; node.matrixAutoUpdate = true; node.position.set(0, 0, 0); node.quaternion.identity(); node.scale.set(1, 1, 1); if (this.slides) mover.node.position.set(0, 0, 0); node.updateMatrix(); }

  settle() {
    const { owner, item } = this;
    if (item.gone || this.lost || owner.apart) return;
    const mine = owner.linkMatrix(item.spec.link, 0), theirs = owner.linkMatrix(this.other, 1);
    _v.copy(this.theirs).applyMatrix4(theirs).applyMatrix4(_m.copy(mine).invert()).sub(this.mine);
    const now = _v.length(); if (!(now > 1e-4)) return; if (now > this.most) { this.let(); return; }
    _q.setFromUnitVectors(this.way, _w.copy(_v).divideScalar(now));
    const node = item.node;
    if (this.slides) {
      const grow = now - this.long;
      node.quaternion.copy(_q);
      if (this.far) node.position.copy(this.mine).applyQuaternion(_q).negate().add(this.mine);
      else node.position.copy(this.theirs).applyQuaternion(_q).negate().add(this.mine).add(_v);
      item.mover.node.position.copy(this.way).multiplyScalar(this.far ? grow : -grow);
    } else {                                                // a coil: longer or shorter along its own axis
      const k = now / this.long; node.matrixAutoUpdate = false;
      _s.makeRotationFromQuaternion(_r.setFromUnitVectors(_x, this.way)); _m.copy(_s).transpose(); _s.multiply(_t.makeScale(k, 1, 1)).multiply(_m);
      node.matrix.makeTranslation(this.mine.x, this.mine.y, this.mine.z).multiply(_t.makeRotationFromQuaternion(_q)).multiply(_s).multiply(_t.makeTranslation(-this.mine.x, -this.mine.y, -this.mine.z));
      node.matrixWorldNeedsUpdate = true;
    }
  }
}
const _v = new Vector3(), _w = new Vector3(), _x = new Vector3(1, 0, 0), _q = new Quaternion(), _r = new Quaternion(), _m = new Matrix4(), _s = new Matrix4(), _t = new Matrix4();

function longAxis({ v, i }) {                               // direction in which it is longest, by the spread of its surface
  const { middle } = middleOf({ v, i }), out = new Vector3(0.57, 0.58, 0.59), p = new Vector3(), sum = new Vector3();
  for (let n = 0; n < 14; n++) { sum.set(0, 0, 0); for (let k = 0; k < i.length; k += 3) { p.fromArray(v, i[k] * 3).sub(middle); sum.addScaledVector(p, p.dot(out)); } out.copy(sum).normalize(); }
  return out;
}

// --- ropes and pins between links --------------------------------------------------------------------------------

// The furthest two points on two links can be apart while the joint between them holds (m)
function reachOf(owner, a, b, from, to) {
  const link = owner.linkList[b]?.parent === a ? owner.linkList[b] : owner.linkList[a]?.parent === b ? owner.linkList[a] : null, straight = from.distanceTo(to); if (!link) return Infinity;
  if (link.type === 'slide') return straight + Math.abs((link.limits?.[1] ?? 100) - (link.limits?.[0] ?? 0)) / 1000 + 0.02;
  const at = _v.fromArray(link.at).multiplyScalar(0.001); return Math.max(straight, (from.distanceTo(at) + to.distanceTo(at)) * 1.1) + 0.02;
}

export class Tether {
  constructor(owner, pin, { steel = false } = {}) {
    this.owner = owner; this.pin = pin; const d = pin.d && pin.d < 14 ? pin.d : 5, length = Math.max(pin.length ?? 0, 5) / 1000;
    this.a = new Vector3().fromArray(pin.at).multiplyScalar(0.001); this.b = new Vector3().fromArray(pin.at2 ?? pin.at).multiplyScalar(0.001); this.from = new Vector3(); this.to = new Vector3(); this.steel = steel; this.parted = false;
    this.cable = new Cable({ od: d, conductors: 1, colours: [steel ? '#a3a6ab' : '#cfc6ae'], length, wander: steel ? -1 : 0, sleeve: 'rope', sides: 10 });
    const points = Array.from({ length: POINTS }, (_, k) => new Vector3().lerpVectors(this.a, this.b, k / (POINTS - 1)));
    this.rope = new Rope(points, Math.max(length, this.a.distanceTo(this.b)), { stiff: 0, sag: 1 }); this.rope.hold[0] = this.rope.hold[POINTS - 1] = 1; this.rope.bend = 0.05;
    this.d = d; this.most = steel ? reachOf(owner, pin.a, pin.b, this.a, this.b) : Math.max(length, this.a.distanceTo(this.b)) * 1.25 + 0.03; owner.root.add(this.cable.mesh);
    const eye = [skinOf(new SphereGeometry(d * 0.85, 12, 8), raw('steel-stainless'))];
    for (const [link, at] of [[pin.a, pin.at], [pin.b, pin.at2 ?? pin.at]]) { if (steel && link === pin.a) continue; const m = new Mesh(geometryOf(eye.map((s) => moved(s, placing(at, [0, 0, 1])))), owner.smallMaterial); m.castShadow = true; (owner.linkNodes[link] ?? owner.root).add(m); }
  }

  ends() { return [this.from.copy(this.a).applyMatrix4(this.owner.linkMatrix(this.pin.a, 0)), this.to.copy(this.b).applyMatrix4(this.owner.linkMatrix(this.pin.b, 1))]; }

  part() { if (this.parted) return; this.parted = true; const { rope } = this; rope.hold[POINTS - 1] = 0; rope.piece = Math.max(rope.piece, this.from.distanceTo(this.to) / (POINTS - 1)); this.cable.uniforms.uSpan.value.z = rope.piece * (POINTS - 1); }

  step(dt, gravity, floor) {
    const { rope, cable } = this, [a, b] = this.ends(); if (!this.parted && a.distanceTo(b) > this.most) this.part();
    rope.goal.forEach((g, k) => g.lerpVectors(a, b, this.parted ? 0 : k / (POINTS - 1)));
    if (this.steel && !this.parted) rope.reset(); else if (dt > 0) rope.step(dt, gravity, floor == null ? null : floor + this.d / 2000); else if (!this.parted) rope.reset();
    cable.points.forEach((p, k) => p.copy(rope.p[k])); cable.frames();
  }

  dispose() { this.cable.mesh.removeFromParent(); this.cable.dispose(); }
}

// A joint that somebody declared between two links: a headed steel pin, or a ball
export function pinFor(owner, pin) {
  const d = pin.d ?? 8, long = Math.max(pin.length ?? 0, d * 3.2), opt = { ...raw('steel-stainless'), bevel: false };
  const skins = pin.type === 'ball' ? [skinOf(new SphereGeometry(d * 0.72, 18, 12), opt)]
    : [skinOf(new CylinderGeometry(d / 2, d / 2, long, 20).rotateX(Math.PI / 2), opt), ...[-1, 1].map((s) => skinOf(new CylinderGeometry(d * 0.72, d * 0.72, d * 0.28, 20).rotateX(Math.PI / 2).translate(0, 0, (s * long) / 2), opt))];
  const mesh = new Mesh(geometryOf(skins.map((s) => moved(s, placing(pin.at, pin.axis ?? [0, 1, 0])))), owner.smallMaterial);
  mesh.castShadow = mesh.receiveShadow = true; (owner.linkNodes[pin.a] ?? owner.root).add(mesh);
  return mesh;
}
