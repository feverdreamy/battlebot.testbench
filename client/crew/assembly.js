// From a finished robot (what look.js buildModel made) to somebody building it: where its parts lie before, in which order they go on and
// from which side. The answer is a list of acts for Worker.do, with everything that belongs to a part right after it.
//
//   const job = new Assembly(built, model, { at: [0, 0, 1.03], parent: scene, areas: [{ x, y, w, d, z }] });
//   job.scatter();                      the robot comes apart: every part lies in one of the areas, job.trays says where trays belong
//   worker.do(job.acts());              and goes together again. The real part, screw, wire or belt is shown the moment it is placed
import { Box3, Group, Matrix4, Quaternion, Vector3 } from 'three';
import { layOut } from './layout.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const MM = 0.001;
const _m = new Matrix4(), _r = new Matrix4(), _p = V();
const QUARTER = new Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2);
const BIG_TURN = [
  new Quaternion(), new Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2), new Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2),
];

// The box round everything that is drawn of a node, in the frame that `to` leads to (from the hall). Exact: it asks every corner
function boxOf(node, to) {
  const box = new Box3(), m = new Matrix4();
  node.traverse((mesh) => {
    const at = mesh.geometry?.attributes.position;
    if (!at || mesh.isInstancedMesh) return;
    m.multiplyMatrices(to, mesh.matrixWorld);
    for (let i = 0; i < at.count; i++) box.expandByPoint(_p.fromBufferAttribute(at, i).applyMatrix4(m));
  });
  return box.isEmpty() ? box.set(V(-0.01, -0.01, -0.01), V(0.01, 0.01, 0.01)) : box;
}

export class Assembly {
  // built: { group, items, wires, loops, bolts, showBolts }. model: the JSON it was made from. at: where the robot stands
  constructor(built, model, { at = [0, 0, 1], turn = 0, parent, areas = [], margin = 0.014 } = {}) {
    Object.assign(this, { built, model, parent, areas, margin });
    built.group.position.set(...at);
    built.group.rotation.set(0, 0, turn);
    built.group.updateMatrixWorld(true);
    this.screws = new Group();                         // screws that are in while their part is not finished
    parent.add(this.screws);
    this.parts = this.collect();
    this.welds = [];
    built.group.traverse((o) => { if (o.userData.weld) this.welds.push({ spec: o.userData.weld, bead: o, to: this.joins(o.userData.weld) }); });
  }

  get group() { return this.built.group; }

  // For every part: middle and size in the frame of the robot, own: size and turn in the frame it was made in. A plate that sits
  // at an angle in the robot is held and laid down as the flat thing it is
  collect() {
    const { built, model } = this, inverse = new Matrix4().copy(built.group.matrixWorld).invert(), toRobot = new Matrix4(), order = [];
    for (const item of model.items) {
      const node = built.items.get(item.id);
      if (!node) continue;
      built.showBolts?.(item.id, false);
      node.updateWorldMatrix(true, true);
      toRobot.multiplyMatrices(inverse, node.matrixWorld);
      const turn = new Quaternion().setFromRotationMatrix(_r.extractRotation(toRobot)), square = new Matrix4().makeRotationFromQuaternion(turn).invert();
      const room = boxOf(node, inverse), tight = boxOf(node, _m.multiplyMatrices(square, inverse)), middle = tight.getCenter(V()).applyQuaternion(turn);
      order.push({ id: item.id, item, node, middle, size: room.getSize(V()), own: { size: tight.getSize(V()), q: turn }, bolts: built.bolts.filter((b) => b.item === item.id) });
    }
    // a hub is made fast in its wheel, but goes on before it
    return this.coversLast(order.sort((a, b) => this.rank(a, order) - this.rank(b, order)));
  }

  // A plate that lies over other parts goes on after all of them, and what hangs on it comes after the plate. Otherwise a robot would
  // be shut from the second part on, and motors and wires would have to go in through its roof
  coversLast(order) {
    const box = new Box3(), whole = new Box3();
    for (const { middle, size } of order) whole.union(box.setFromCenterAndSize(middle, size));
    const floor = whole.getSize(V()), base = order[0], out = [...order];
    for (const plate of order) {
      const { middle, size } = plate;
      if (plate === base || size.z > 0.2 * Math.min(size.x, size.y) || size.x * size.y < 0.25 * floor.x * floor.y) continue;
      const holds = this.standsWithout(plate, order), inside = (p) => Math.abs(p.middle.x - middle.x) < size.x / 2 && Math.abs(p.middle.y - middle.y) < size.y / 2;
      const under = order.filter((p) => p !== plate && holds.has(p) && p.middle.z < middle.z && inside(p));
      if (under.length < 4) continue;
      plate.covers = true;
      const hangs = order.filter((p) => p !== plate && !holds.has(p));
      for (const p of [plate, ...hangs]) out.splice(out.indexOf(p), 1);
      out.splice(Math.max(...under.map((p) => out.indexOf(p))) + 1, 0, plate, ...hangs);
    }
    return out;
  }

  // what is still held by something when this one part is missing: whatever screws and seams lead to from the first part, and what has none
  standsWithout(plate, order) {
    const pairs = this.built.bolts.filter((b) => b.to).map((b) => [b.item, b.to]), free = new Set(order.filter((p) => !pairs.some((pair) => pair.includes(p.id))).map((p) => p.id));
    const held = new Set([order[0].id, ...free]);
    for (let more = true; more;) {
      more = false;
      for (const [a, b] of pairs) {
        if (a === plate.id || b === plate.id || held.has(a) === held.has(b)) continue;
        held.add(a).add(b); more = true;
      }
    }
    return new Set(order.filter((p) => held.has(p.id)));
  }

  // which other part a seam holds on to: the one whose box the seam runs along
  joins(weld) {
    const middle = weld.path.reduce((s, p) => s.add(V(...p)), V()).multiplyScalar(MM / weld.path.length);
    let best = null, far = 0.006;
    for (const part of this.parts) {
      if (part.id === weld.item) continue;
      const d = new Box3().setFromCenterAndSize(part.middle, part.size).distanceToPoint(middle) + 1e-3 * part.size.length();
      if (d < far) { far = d; best = part.id; }
    }
    return best;
  }

  rank(part, order) {
    const i = order.indexOf(part), wheel = part.id.endsWith('_hub') && order.findIndex((p) => p.id === part.id.slice(0, -4));
    return wheel !== false && wheel >= 0 ? wheel - 0.5 : i;
  }

  // The robot comes apart: every part lies flat in one of the areas, the small ones in trays (this.trays says where, layout.js).
  // later: ids of parts that are not in the shop yet. Nothing lies there for them; their stand is ready and hidden
  scatter({ later = new Set() } = {}) {
    for (const part of this.parts) part.stand?.removeFromParent();
    const all = this.parts.map((part) => {
      // the thinnest way is up
      const s = part.own.size, thin = s.z <= s.x * 1.15 && s.z <= s.y * 1.15 ? 0 : s.y <= s.x ? 1 : 2, turn = BIG_TURN[thin].clone();
      const [w, d, h] = thin === 0 ? [s.x, s.y, s.z] : thin === 1 ? [s.x, s.z, s.y] : [s.z, s.y, s.x];
      return { part, id: part.id, kind: part.item.kind ?? '', turn, long: w >= d, w: Math.max(w, d), d: Math.min(w, d), h };
    });
    const flat = all.filter(({ id }) => !later.has(id)), { spots, trays } = layOut(flat, this.areas, { gap: this.margin });
    for (const { part, turn, long, w, d, h } of all) {
      if (!later.has(part.id)) continue;
      this.lay(part, V(), long ? turn : turn.premultiply(QUARTER)); part.stand.visible = false; part.lies.room = V(w, d, h);
    }
    this.trays = trays;
    for (const { part, turn, long, h, id } of flat) {
      const spot = spots.get(id);
      if (long === spot.turned) turn.premultiply(QUARTER);
      this.lay(part, V(spot.x, spot.y, spot.z + h / 2 + 0.0005), turn);
      Object.assign(part.lies, { h, pile: spot.pile });
    }
    for (const wire of this.built.wires.values()) { wire.draw(0); wire.object.visible = false; }
    for (const loop of this.built.loops) loop.object.visible = false;
    for (const weld of this.welds) weld.bead.visible = false;
    return this;
  }

  // Puts a copy of a part down. The frame of the stand is the part's own, its middle is the middle of the part
  lay(part, p, q) {
    const stand = part.stand = new Group(), copy = part.node.clone(false), back = part.own.q.clone().invert();
    part.lies = { p, q, size: part.own.size };
    stand.name = `loose ${part.id}`;
    copy.visible = true;
    _m.copy(this.built.group.matrixWorld).invert().multiply(part.node.matrixWorld).decompose(copy.position, copy.quaternion, copy.scale);
    copy.position.sub(part.middle).applyQuaternion(back); copy.quaternion.premultiply(back);
    stand.add(copy);
    stand.position.copy(p); stand.quaternion.copy(q);
    this.parent.add(stand);
    part.node.visible = false;
  }

  // A part has left its pile: what lay on it comes down. `p` is also where the hand will reach for it
  sink({ lies: { p, h, pile } }) {
    if (!pile || pile.length < 2) return;
    for (const other of this.parts) {
      if (other.node.visible || other.lies.pile !== pile || other.lies.p.z < p.z) continue;
      other.lies.p.z -= h + 0.001; other.stand.position.copy(other.lies.p);
    }
  }

  // robot (m, its own frame) -> hall
  out(p, v = V()) { return v.copy(p).applyMatrix4(this.built.group.matrixWorld); }
  mm(p) { return this.out(V(p[0] * MM, p[1] * MM, p[2] * MM)); }
  way(d) { return V(...d).transformDirection(this.built.group.matrixWorld); }

  // which way a part goes in: wheels, hubs and pulleys along their axle, side plates from their side, the rest from above
  wayIn(part) {
    const { item, middle, size } = part, side = V(0, -Math.sign(middle.y) || -1, 0);
    const round = /wheel|hub|pulley|bearing|sprocket/.test(item.kind);
    if (round) { const thin = [size.x, size.y, size.z].indexOf(Math.min(size.x, size.y, size.z)); if (thin === 0) return this.way([-Math.sign(middle.x) || -1, 0, 0]); if (thin === 1) return this.way(side.toArray()); }
    else if (size.y < size.z * 0.4 && Math.abs(middle.y) > 0.05) return this.way(side.toArray());
    return V(0, 0, -1);
  }

  // Everything in order: place, weld and bolt (as soon as both parts are there), belts and wires when what they join is there
  acts({ wires = true } = {}) {
    const { built } = this, there = new Set(), acts = [], bolted = new Set(), wired = new Set(), welded = new Set(), looped = new Set(), q = built.group.quaternion;
    for (const part of this.parts) {
      // before a cover goes on, everything under it is finished, wires too
      if (part.covers) { this.belts(there, looped, acts); if (wires) this.wiresFor(there, wired, acts); }
      const dir = this.wayIn(part);
      acts.push({ act: 'place', item: part.id, object: part.stand, from: part.lies.p, fromTurn: part.lies.q, size: part.own.size, at: this.out(part.middle), turn: q.clone().multiply(part.own.q), dir, onPlaced: () => { part.node.visible = true; this.sink(part); this.shade(); } });
      there.add(part.id);
      this.weldsFor(there, welded, acts);
      for (const other of this.parts) if (there.has(other.id)) this.boltsFor(other, there, bolted, acts);
    }
    this.belts(there, looped, acts);
    if (wires) this.wiresFor(there, wired, acts);
    return acts;
  }

  weldsFor(there, welded, acts) {
    for (const weld of this.welds) {
      const { spec, bead, to } = weld;
      if (welded.has(weld) || !there.has(spec.item) || (to && !there.has(to))) continue;
      welded.add(weld);
      const path = spec.path.map((p) => this.mm(p)), middle = path.reduce((s, p) => s.add(p), V()).divideScalar(path.length), part = this.parts.find((p) => p.id === spec.item);
      const out = middle.sub(this.out(part.middle)).setZ(0).normalize().multiplyScalar(0.5); out.z = 1;
      acts.push({ act: 'weld', item: spec.item, on: [spec.item, to].filter(Boolean), path, out: out.normalize(), onWelded: () => { bead.visible = true; this.shade(); } });
    }
  }

  boltsFor(part, there, bolted, acts) {
    const now = part.bolts.filter((b) => !bolted.has(b) && (!b.to || there.has(b.to)));
    if (!now.length) return;
    now.forEach((b) => bolted.add(b));
    const all = part.bolts.every((b) => bolted.has(b)), order = nearestFirst(now.map((b) => ({ at: this.mm(b.at), dir: this.way(b.dir).toArray(), size: Number(String(b.size).replace(/[^\d.]/g, '')) || 4, length: Math.min(24, b.length ?? 12) })));
    let left = order.length;
    // from above and from below are two jobs, or the hands would fly back and forth
    for (const group of [order.filter((p) => p.dir[2] <= 0.35), order.filter((p) => p.dir[2] > 0.35)]) {
      if (group.length) acts.push({ act: 'bolt', item: part.id, on: [part.id, ...now.map((b) => b.to).filter(Boolean)], points: group, leave: this.screws, onFixed: ({ screw }) => { if (screw) screw.userData.item = part.id; left--; if (!left && all) this.fasten(part.id); } });
    }
  }

  // the loose screws give way to the ones that belong to the robot
  fasten(id) {
    for (const s of [...this.screws.children]) if (s.userData.item === id) s.removeFromParent();
    this.built.showBolts?.(id, true);
    this.shade();
  }

  belts(there, looped, acts) {
    for (const loop of this.built.loops) {
      const { spec } = loop;
      if (looped.has(loop) || !there.has(spec.driver) || !there.has(spec.driven) || !(spec.path?.length > 5)) continue;
      looped.add(loop);
      const [a, b, axis] = this.pulleys(spec);
      acts.push({ act: 'belt', item: `loop ${spec.driver}`, on: [spec.driver, spec.driven], a, b, axis, width: spec.width ?? 9, chain: spec.type === 'chain', onBelted: () => { loop.object.visible = true; this.shade(); } });
    }
  }

  // two circles that the path of a belt goes round
  pulleys(spec) {
    const path = spec.path.map((p) => this.mm(p)), of = (id) => { const part = this.parts.find((p) => p.id === id); return this.out(part.middle); };
    const n = V(); for (let i = 0; i < path.length; i++) { const a = path[i], b = path[(i + 1) % path.length]; n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y); }
    n.normalize();
    const middle = path.reduce((s, p) => s.add(p), V()).divideScalar(path.length), circle = (id) => { const at = of(id); at.addScaledVector(n, middle.clone().sub(at).dot(n)); return { at, r: Math.min(...path.map((p) => p.distanceTo(at))) }; };
    return [circle(spec.driver), circle(spec.driven), n];
  }

  // three wires are laid, then all their ends are soldered, then the next three: so nobody changes tools for every joint
  wiresFor(there, wired, acts) {
    let joints = [];
    const solder = () => { acts.push(...joints); joints = []; };
    for (const spec of this.model.wires) {
      const wire = this.built.wires.get(spec.id), ends = [spec.from, spec.to].map((e) => String(e ?? '').split('.')[0]);
      if (!wire || wired.has(spec.id) || !ends.every((e) => there.has(e))) continue;
      wired.add(spec.id);
      const path = spec.path.map((p) => this.mm(p));
      acts.push({ act: 'wire', item: `wire ${spec.id}`, on: ends, path, colour: { power: 'red', phase: 'yellow', signal: 'white' }[spec.kind] ?? 'red', onProgress: ({ k }) => { wire.object.visible = true; wire.draw(k); this.shade(); }, onLaid: () => { wire.object.visible = true; wire.draw(1); this.shade(); } });
      const at = [path[0], path.at(-1)], out = (k) => { const e = wire.ends?.[k]; return e?.dir ? this.way(e.dir.x == null ? e.dir : [e.dir.x, e.dir.y, e.dir.z]) : V(0, 0, 1); };
      const hot = [0, 1].filter((k) => (spec.ends?.[k]?.type ?? 'solder') === 'solder'), cold = [0, 1].filter((k) => !hot.includes(k));
      if (hot.length) joints.push({ act: 'solder', item: `wire ${spec.id}`, on: [`wire ${spec.id}`], points: hot.map((k) => ({ at: at[k], out: above(out(k)), size: 3 })) });
      for (const k of cold) acts.push({ act: 'press', item: `wire ${spec.id}`, on: [`wire ${spec.id}`], at: at[k], light: true });
      if (joints.length === 3) solder();
    }
    solder();
  }

  shade() { this.onChange?.(); }

  dispose() { for (const part of this.parts) part.stand?.removeFromParent(); this.screws.removeFromParent(); }
}

const above = (v) => { v.z = Math.abs(v.z) + 0.8; return v.normalize(); };

// a short way round all of them
function nearestFirst(list) {
  const out = [list.shift()];
  while (list.length) { const last = out.at(-1); let best = 0; for (let i = 1; i < list.length; i++) if (last.at.distanceTo(list[i].at) < last.at.distanceTo(list[best].at)) best = i; out.push(list.splice(best, 1)[0]); }
  return out;
}
