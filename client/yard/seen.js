// The machine as it stands in the bay, and everything that belongs to it: each part is where the stage (client/stage/shown.js) says it is. The
// bookkeeping is that of a bench (house/bench/seen.js); what is different here is that heavy things take their time, and that hands,
// burner, saw and forklift hold what they hold themselves.
import { Group, Quaternion, Vector3 } from 'three';
import { Seen } from '../house/bench/seen.js';
import { boxOf } from '../stage/read.js';

const M = 0.001, QUICK = 1.1, DOWN = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2);
export const HANGS = 0.34;                                   // m, how high the wheels hang over the floor while it is built

// The frame of the machine and the groups of its links. Its front looks at the house
export class Stands {
  constructor(parent) {
    this.root = new Group(); this.root.quaternion.copy(DOWN); this.turn = DOWN.clone(); parent.add(this.root);
    Object.assign(this, { links: new Map(), items: [], low: 0, mid: 0, high: HANGS, sag: 0, sinks: 0, min: [0, 0, 0], max: [0, 0, 0] });
    this.root.position.set(0, 0, HANGS);
  }

  plan(model) {
    this.model = model; this.min = model.min; this.max = model.max;
    for (const link of model.links) { if (!this.links.has(link.id)) this.links.set(link.id, Object.assign(new Group(), { name: link.id })); this.links.get(link.id).userData.link = link; }
    model.links.forEach((link, k) => { const node = this.links.get(link.id), up = link.parent >= 0 && link.parent !== k ? this.links.get(model.links[link.parent].id) : this.root; if (node.parent !== up) up.add(node); });
    this.low = model.min[2] * M; this.mid = ((model.min[0] + model.max[0]) / 2) * M;
  }
  linkNode(id) { return this.links.get(id) ?? this.root; }
  carries(items) { this.items = items; }

  // Something heavy came to rest on it: it gives a little
  loaded(kg) { this.sinks -= Math.min(0.11, 0.0004 * kg); }

  update(dt, busy) {
    // up and down on the jacks, at the speed of jacks
    this.now = (this.now ?? this.high) + Math.max(-0.22 * dt, Math.min(0.22 * dt, this.high - (this.now ?? this.high)));
    const lift = this.now - this.low;
    // it moves to the middle of the bay only while nobody works on it
    if (!busy) this.root.position.y += Math.max(-0.12 * dt, Math.min(0.12 * dt, this.mid - this.root.position.y));
    if (!this.placed && this.model?.items?.length) { this.root.position.y = this.mid; this.placed = true; }
    this.sinks += (-900 * this.sag - 26 * this.sinks) * Math.min(dt, 0.03); this.sag += this.sinks * Math.min(dt, 0.03);
    this.root.position.z = lift + this.sag;
  }

  get down() { return this.now < 1e-4; }
  toBay(p) { const [x, y, z] = p; return new Vector3(x * M, y * M, z * M).applyQuaternion(this.root.quaternion).add(this.root.position); }
  way(v) { return new Vector3(...v).applyQuaternion(this.root.quaternion); }

  // the highest thing on it, in the bay
  get top() { return this.items.reduce((z, of) => Math.max(z, boxOf(of.mesh).max[2]), 0) * M + this.root.position.z; }
}

export class Shown extends Seen {
  constructor(bay, parts) { super(parts); this.bay = bay; this.theirs = new Set(); }          // theirs: nodes that somebody holds or moves

  bodyAt(rec, thing, dt, quick) {
    // Its way along the rollers ends here. Otherwise the rollers pull it back to its place on the floor while it belongs on the machine
    if (rec.node && thing.at === 'robot' && this.bay.carry.load?.node !== rec.node && !this.theirs.has(rec.node)) this.bay.works.rolling.delete(rec);
    // it is in its place already, as far as the stage knows, and nobody holds it: burner or forklift give it up
    if (rec.node && thing.at === 'robot' && this.theirs.has(rec.node) && this.bay.carry.load?.node !== rec.node) { this.theirs.delete(rec.node); this.bay.works.rolling.delete(rec); rec.cut = false; }
    if (rec.node && this.theirs.has(rec.node)) { if (rec.of !== thing.of) super.recast(rec, thing.of, thing.kind); rec.still = false; return; }
    if (thing.at === 'machine' && rec.cut) return;
    super.bodyAt(rec, thing, dt, quick);
  }

  settle(rec, parent, at, q, dt, quick) {
    const { node } = rec;
    if (node.parent !== parent) { const here = Boolean(node.parent); if (here) parent.attach(node); else { parent.add(node); quick = true; } rec.speed = 0; }
    const far = node.position.distanceTo(at), turn = node.quaternion.angleTo(q);
    if (quick || (far < 3e-4 && turn < 0.002)) { node.position.copy(at); node.quaternion.copy(q); rec.still = true; return; }
    rec.speed = Math.min(QUICK, (rec.speed ?? 0) + 1.2 * dt, 3.2 * far + 0.01);
    const k = far > 1e-5 ? Math.min(1, (rec.speed * dt) / far) : 1;
    node.position.lerp(at, k); node.quaternion.slerp(q, far > 0.02 ? k : 1 - Math.exp(-dt * 8));
    rec.still = false;
  }

  // A wire is drawn where its two ends are. Heavy things take a while to get to their place, so it waits for them, and follows them if they leave
  wire(rec, thing) {
    const there = [thing.of.from, thing.of.to].every((port) => { const end = this.of(`item:${String(port ?? '').split('.')[0]}`); return end?.still && end.thing.at === 'robot' && !this.theirs.has(end.node); });
    if (there || rec.wire) super.wire(rec, thing);
    if (!there) rec.still = false;
  }

  // What is put together beside the machine first stands on the timbers
  jig(place) {
    if (this.jigs.has(place)) return this.jigs.get(place);
    const link = place.slice(4), boxes = [...this.stage.view.items.values()].filter((i) => i.linkId === link).map((i) => i.box), lo = [0, 1, 2].map((k) => Math.min(1e6, ...boxes.map((b) => b.min[k])) * M), hi = [0, 1, 2].map((k) => Math.max(-1e6, ...boxes.map((b) => b.max[k])) * M);
    const mid = new Vector3(...lo.map((v, k) => (v + hi[k]) / 2)), size = new Vector3(...lo.map((v, k) => Math.max(0.02, hi[k] - v))), holder = new Group(), inner = new Group();
    inner.position.copy(mid).negate(); holder.add(inner); holder.quaternion.copy(this.bay.stands.turn);
    const spot = this.lying.room({ kind: 'jig', piece: { size } });
    holder.position.copy(spot.holder.position).add(new Vector3(0, 0, size.z / 2)); this.lying.parent.add(holder);
    const jig = { kind: 'jig', holder, inner, mid, size, spot, slots: new Map(), get empty() { return false; } };
    this.jigs.set(place, jig);
    return jig;
  }
}
