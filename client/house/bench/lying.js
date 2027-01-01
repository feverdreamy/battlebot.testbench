// Where parts lie before they are used. Whatever comes to the bench comes on something: small parts on a tray, plates as a stack.
// Somebody carries it here with both hands, puts it where there is room, and takes the parts off it one by one. Nothing that lies
// is ever moved by itself; a stack only sinks as plates are taken from under it.
//
// What lies is a record of seen.js: { node (its zero is the middle of the part), piece: { size } }
import { Group, Quaternion, Vector3 } from 'three';
import { TRAY } from '../../crew/layout.js';
import { cradle, tray } from '../../crew/trays.js';
import { BESIDE, freeSpot, isFree, MAT, ROBOT } from './floor.js';
import { lyingTurn } from './pieces.js';

const PATIENT = 2.5;                                                  // s that an empty tray waits for whoever wanted it
const COVERS = 0.10;                                                // m²: no tray gets bigger than that only to cover another
const LARGE = 0.13;                                                 // m² on the bench
const GAP = 0.010, RIM = TRAY.rim + 0.008, LEAF = 0.0006;          // LEAF: air between two plates
const WISH = { tray: [0.44, 0.20], stack: [0.48, 0.10], large: [-0.52, -0.10], jig: [-0.40, 0.02] };
const WIDE = [0.17, 0.22, 0.28, 0.34, 0.41, 0.49], DEEP = [0.13, 0.17, 0.22, 0.27, 0.33];          // trays come in a few sizes, so that one stands in the other
const fits = (list, x) => list.find((v) => v >= x - 1e-6) ?? x;
const grown = new Vector3(), Z = new Vector3(0, 0, 1), STRAIGHT = new Quaternion();

export class Carrier {
  constructor({ kind, w, d, high, dress }) {
    Object.assign(this, { kind, w, d, high, slots: new Map(), on: new Set(), where: 'nowhere', spot: null, version: 0 });
    this.holder = new Group();                          // zero is its middle
    this.holder.name = kind;
    if (kind !== 'tray') return;
    const it = tray({ w, d });
    it.position.z = -high / 2;
    this.holder.add(it);
    dress(it);
  }

  get size() { return new Vector3(this.w, this.d, this.high); }
  // the room it takes on the bench, however it is turned
  get room() {
    if (!this.turn) return { w: this.w, d: this.d };
    const { x, y } = grown.set(1, 0, 0).applyQuaternion(this.turn), c = Math.abs(x), s = Math.abs(y);
    return { w: this.w * c + this.d * s, d: this.w * s + this.d * c };
  }

  // What would stand on its edge gets a block with a slot under it, and turns one side to its owner and one to whoever watches.
  // foot: { x, y, w, d } of what stands at the bottom, from its middle
  onEdge(foot, dress) {
    const across = foot.d < foot.w;
    if (Math.min(foot.w, foot.d) > 0.45 * this.high) return;
    const long = Math.min(Math.max(foot.w, foot.d), this.high) * 0.55, wide = Math.min(foot.w, foot.d) + 0.05;
    const it = cradle(across ? { w: long, d: wide } : { w: wide, d: long });
    it.position.set(foot.x, foot.y, -this.high / 2);
    this.holder.add(it);
    dress(it);
    this.turn = new Quaternion().setFromAxisAngle(Z, across ? -0.87 : 0.7);
  }
  // one part by itself, without a tray
  get lone() { return this.kind === 'stack' && this.slots.size < 2; }
  get empty() { return this.slots.size === 0; }
  // and nobody is just taking the last part out of it
  get bare() { return this.empty && this.holder.children.length < 2; }

  // Where this one lies, in the frame of the carrier. The plates of a stack lie on each other
  slotOf(rec) {
    const slot = this.slots.get(rec);
    if (this.kind !== 'stack') return slot;
    let z = -this.high / 2;
    for (const [other, { high }] of this.slots) { if (other === rec) break; z += high + LEAF; }
    slot.at.z = z + slot.high / 2;
    return slot;
  }

  put(rec, slot) { this.slots.set(rec, slot); this.version++; }
  leave(rec) { if (this.slots.delete(rec)) this.version++; }

  // Everything that belongs on it lies on it, at once
  fill() {
    for (const rec of this.slots.keys()) {
      const { at, q } = this.slotOf(rec);
      this.holder.add(rec.node);
      rec.node.position.copy(at);
      rec.node.quaternion.copy(q);
    }
  }
}

export class Lying {
  constructor({ parent, dress }) {
    const robot = { x: ROBOT.at[0], y: ROBOT.at[1], w: 0.3, d: 0.3, turn: ROBOT.turn };
    Object.assign(this, { parent, dress, carriers: [], robot });
  }

  // the room the finished robot will need (model.min, model.max in mm)
  keepFree(min, max, { at, turn } = ROBOT) {
    const c = Math.cos(turn), s = Math.sin(turn), mx = (min[0] + max[0]) / 2000, my = (min[1] + max[1]) / 2000;
    const w = (max[0] - min[0]) / 1000 + 0.02, d = (max[1] - min[1]) / 1000 + 0.02;
    this.robot = { x: at[0] + c * mx - s * my, y: at[1] + s * mx + c * my, w, d, turn };
  }

  // recs: what will lie on it, in the order it is needed. out(rec): the side that is on the outside of the machine
  make(recs, { out = () => [0, 0, 1], near = null } = {}) {
    const flat = recs.map((rec) => ({ rec, ...lyingTurn(rec.piece.size, out(rec), near) })), plate = (f) => f.wide > 0.13 && f.high < 0.03;
    const stacked = flat.some((f) => f.wide > 0.40 || f.deep > 0.28) || (flat.length > 1 && flat.every(plate));
    const carrier = stacked ? this.stack(flat) : this.tray(flat);
    this.carriers.push(carrier);
    return carrier;
  }

  // What is needed first lies on top
  stack(flat) {
    const row = [...flat].reverse(), w = Math.max(...row.map((f) => f.wide)), d = Math.max(...row.map((f) => f.deep));
    const high = row.reduce((sum, f) => sum + f.high + LEAF, 0), carrier = new Carrier({ kind: 'stack', w, d, high, dress: this.dress });
    row.forEach((f, i) => {
      // nobody stacks plates to the tenth of a millimetre
      const off = i ? [((i * 37) % 11 - 5) * 0.0011, ((i * 53) % 11 - 5) * 0.0011] : [0, 0];
      const q = new Quaternion().setFromAxisAngle(Z, i ? ((i * 29) % 9 - 4) * 0.012 : 0).multiply(f.q);
      carrier.put(f.rec, { q, wide: f.wide, deep: f.deep, high: f.high, at: new Vector3(...off, 0) });
    });
    return carrier;
  }

  // Rows of parts, deep ones behind. The width is the one that makes the nicest tray
  tray(flat) {
    const row = [...flat].sort((a, b) => b.deep - a.deep), least = Math.max(0.13, ...row.map((f) => f.wide));
    let best = null;
    for (let wide = least; wide < least + 0.3; wide += 0.02) {
      const it = rows(row, wide), w = Math.max(0.15, it.w), d = Math.max(0.11, it.d);
      const cost = w * d * (1 + Math.abs(Math.log(w / d / 1.45)) * 0.5) + (w > 0.36 ? 0.03 : 0);
      if (!best || cost < best.cost) best = { ...it, w, d, cost, wide: it.w, deep: it.d };
    }
    let w = fits(WIDE, best.w + 2 * RIM), d = fits(DEEP, best.d + 2 * RIM);
    // an empty one stands on the bench: this one is big enough to be put down on top of it (nest)
    const old = this.spare();
    if (old && old.w * old.d < COVERS) { w = Math.max(w, old.w); d = Math.max(d, old.d); }
    const carrier = new Carrier({ kind: 'tray', w, d, high: TRAY.high, dress: this.dress });
    for (const { f: { rec, q, wide, deep, high }, x, y } of best.spots) {
      carrier.put(rec, { q, wide, deep, high, at: new Vector3(x - best.wide / 2, best.deep / 2 - y, onFelt(high)) });
    }
    return carrier;
  }

  // Finds room for it on the bench. → { p, q } of its middle
  place(carrier, wish = WISH[carrier.w * carrier.d > LARGE ? 'large' : carrier.kind]) {
    if (this.nest(carrier)) return this.at(carrier);
    const others = this.carriers.filter((c) => c !== carrier && c.spot && c.where !== 'gone' && !c.waiting);
    const taken = [this.robot, ...others.map(ground), ...(this.tools?.() ?? [])];
    // what is as big as half a bench stands on the floor until somebody works on it (near)
    const large = carrier.w * carrier.d > LARGE && { x: BESIDE.x + carrier.w / 2, y: BESIDE.y, low: true };
    const { x, y, low = false } = (large && !this.wanted?.(carrier) && large) || freeSpot(carrier.room, wish, taken) || large || freeSpot(carrier.room, wish, [this.robot]) || { x: 0.55, y: -0.2 };
    carrier.spot = { x, y, low };
    return this.at(carrier);
  }

  // A wall has been welded on: it takes more room now, and what was there before stays where it was
  grows(rec) {
    const c = this.holding(rec), slot = c?.slots.get(rec);
    if (!slot || c.kind !== 'stack' || c.slots.size > 1) return;
    const { x, y, z } = grown.copy(rec.piece.size).applyQuaternion(slot.q), [wide, deep, high] = [x, y, z].map(Math.abs);
    const off = grown.copy(slot.at).setZ(0);
    Object.assign(slot, { wide, deep, high });
    Object.assign(c, { w: wide, d: deep, high });
    slot.at.set(0, 0, 0);
    c.version++;
    if (!c.spot || c.where !== 'bench') return;
    c.spot.x += off.x; c.spot.y += off.y;
    // where one sees it, it stays. If it stands on the new wall now, it is raised onto it, it does not hop (update)
    c.holder.position.add(rec.node.position).sub(c.slotOf(rec).at);
    rec.node.position.copy(c.slotOf(rec).at);
    c.holder.updateMatrixWorld(true);
    // no room for it there any more: it is pushed over, slowly
    const others = this.carriers.filter((o) => o !== c && o.spot && o.where !== 'gone' && !o.waiting).map(ground);
    if (!c.spot.low && !isFree(ground(c), [this.robot, ...others])) { this.place(c, [c.spot.x, c.spot.y]); c.slowly = true; }
  }

  // An empty tray that is no bigger stays where it is, and the new one goes on top of it: that is one tray less on the bench
  nest(carrier) {
    if (carrier.over) { carrier.over.waiting = false; carrier.over = null; }
    if (carrier.kind !== 'tray') return false;
    const standing = this.carriers.filter((c) => c !== carrier && c.spot && c.where !== 'gone');
    const fitsOn = (c) => c.w <= carrier.w + 1e-6 && c.d <= carrier.d + 1e-6
      && isFree({ x: c.spot.x, y: c.spot.y, w: carrier.w, d: carrier.d }, [this.robot, ...standing.filter((o) => o !== c).map(ground)]);
    const under = standing.find((c) => c.kind === 'tray' && c.where === 'bench' && c.bare && !c.waiting && fitsOn(c));
    if (!under) return false;
    under.waiting = true;
    Object.assign(carrier, { over: under, spot: { ...under.spot } });
    return true;
  }

  at(carrier) { return { p: new Vector3(carrier.spot.x, carrier.spot.y, (carrier.spot.low ? 0.004 : MAT) + carrier.high / 2), q: (carrier.turn ?? STRAIGHT).clone() }; }

  // It stands there from now on. at once, or it slides there
  stands(carrier, quick = true) {
    const { p, q } = this.at(carrier);
    if (!quick && carrier.holder.parent) this.parent.attach(carrier.holder);
    else { this.parent.add(carrier.holder); carrier.holder.position.copy(p); carrier.holder.quaternion.copy(q); }
    carrier.where = 'bench';
    if (carrier.over) { this.drop(carrier.over); carrier.over = null; }
  }

  holding(rec) { return this.carriers.find((c) => c.slots.has(rec)) ?? null; }
  leave(rec) { this.holding(rec)?.leave(rec); }

  // A slot for something that is laid down by itself: on a tray that has room, or on one of its own
  room(rec, out, near) {
    const there = this.gap(rec, out, near);
    if (there) return there;
    const carrier = this.make([rec], { out: () => out, near });
    this.place(carrier);
    this.stands(carrier);
    return carrier;
  }

  // A place on the mat for one part that somebody has brought in the hand
  single(rec, out) {
    const carrier = this.stack([{ rec, ...lyingTurn(rec.piece.size, out) }]);
    this.carriers.push(carrier);
    this.place(carrier);
    this.stands(carrier);
    return carrier;
  }

  // Room for one more on a tray that stands there: → the tray, and the place is taken
  gap(rec, out, near) {
    const flat = lyingTurn(rec.piece.size, out, near);
    for (const c of this.carriers) {
      if (c.where !== 'bench' || c.kind !== 'tray' || c.waiting) continue;
      const at = gapIn(c, flat);
      if (at) { c.put(rec, { ...flat, at }); return c; }
    }
    return null;
  }

  // An empty tray that somebody can take along
  spare() { return this.carriers.find((c) => c.kind === 'tray' && c.where === 'bench' && c.bare && !c.waiting && !c.stowed && c.holder.parent) ?? null; }

  // How many trays and piles there are on the bench, not counting empty ones
  get many() { return this.carriers.filter((c) => c.kind !== 'jig' && !c.lone && !c.empty && !c.spot?.low && ['bench', 'hands'].includes(c.where)).length; }

  // … and how many one sees there, counting empty ones
  get shown() { return this.carriers.filter((c) => c.kind !== 'jig' && !c.lone && !c.spot?.low && !c.waiting && c.where === 'bench').length; }

  drop(carrier) {
    carrier.where = 'gone';
    carrier.holder.removeFromParent();
    this.carriers = this.carriers.filter((c) => c !== carrier);
  }

  clear() { for (const c of [...this.carriers]) this.drop(c); }

  // held: what is in somebody's hands. wanted: what somebody is going to take. An empty stack is nothing at all
  update(dt, held, wanted = held) {
    for (const c of this.carriers) {
      if (c.where === 'bench' && !held.has(c.holder) && (c.stowed || !c.holder.parent)) { this.drop(c); continue; }      // put away
      if (c.where !== 'bench' || held.has(c.holder)) { c.alone = 0; continue; }
      // somebody wanted to take it along and was called to something else
      if (c.waiting && !wanted.has(c.holder) && !this.carriers.some((o) => o.over === c)) { c.alone = (c.alone ?? 0) + dt; if (c.alone > PATIENT) c.waiting = false; } else c.alone = 0;
      if (c.empty && c.kind !== 'tray') { this.drop(c); continue; }
      const { p } = this.at(c), k = 1 - Math.exp(-dt * (c.slowly ? 1.5 : 10)), { position, quaternion } = c.holder;
      if (position.distanceToSquared(p) > 1e-9) { position.lerp(p, k); quaternion.slerp(STRAIGHT, k); } else c.slowly = false;
    }
  }
}

const onFelt = (high) => -TRAY.high / 2 + TRAY.floor + high / 2;

function rows(list, wide) {
  const spots = [];
  let x = 0, y = 0, deep = 0, w = 0;
  for (const f of list) {
    if (x > 0 && x + f.wide > wide + 1e-6) { y += deep + GAP; x = 0; deep = 0; }
    spots.push({ f, x: x + f.wide / 2, y: y + f.deep / 2 });
    x += f.wide + GAP;
    deep = Math.max(deep, f.deep);
    w = Math.max(w, x - GAP);
  }
  return { w, d: y + deep, spots };
}

// The part of the bench it covers
const ground = (c) => ({ ...c.spot, ...c.room });

// Room between what lies on a tray already
function gapIn(c, { wide, deep, high }) {
  const w = c.w / 2 - RIM - wide / 2, d = c.d / 2 - RIM - deep / 2, taken = [...c.slots.values()];
  if (w < 0 || d < 0) return null;
  const beside = (t, x, y) => Math.abs(t.at.x - x) > (t.wide + wide) / 2 + 0.006 || Math.abs(t.at.y - y) > (t.deep + deep) / 2 + 0.006;
  for (let y = d; y >= -d - 1e-6; y -= 0.01) for (let x = -w; x <= w + 1e-6; x += 0.01) {
    if (taken.every((t) => beside(t, x, y))) return new Vector3(x, y, onFelt(high));
  }
  return null;
}
