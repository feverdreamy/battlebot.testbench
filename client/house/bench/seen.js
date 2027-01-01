// Every thing of the stage (client/stage/shown.js) has a picture here, and once per frame every picture is where its thing is:
// on the robot, in a jig, on a tray, in a machine. What somebody has in their hands is moved by them. Whatever is somewhere else
// than it should be slides there, it never jumps.
import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { Carrier } from './lying.js';

const M = 0.001, STILL = new Quaternion(), a = new Vector3(), b = new Vector3(), c = new Vector3(), m1 = new Matrix4(), m2 = new Matrix4();
// What somebody has in their hands. When it is drawn anew meanwhile (a plate with new holes), it is the new one they have
export function objectOf(part) {
  if (part?.object && part.object.parent !== part.group && part.group.children.length) part.object = part.group.children.at(-1);
  return part?.object ?? null;
}
const BODIES = new Set(['item', 'loose', 'loop']);

export class Seen {
  constructor({ stage, pieces, standing, lying, dress }) {
    Object.assign(this, { stage, pieces, standing, lying, dress, version: -1, slides: 0 });
    Object.assign(this, { recs: new Map(), coming: new Map(), live: new Map(), held: new Set(), jigs: new Map() });
  }

  of(key) { const thing = this.stage.shown.get(key); return thing ? this.recs.get(thing) ?? null : null; }

  // Includes things already fetched but not yet handed over to the stage.
  fresh() {
    for (const rec of this.coming.values()) if (!this.recs.has(rec.thing)) this.away(rec);
    this.coming.clear();
    this.live.clear();
    for (const jig of this.jigs.values()) this.lying.drop(jig);
    this.jigs.clear();
  }

  // ---- pictures

  // One that is not in use by another thing of the same name (an old one that is being taken away). rec: whose it may be already
  pieceFor(of, kind, rec = null) {
    if (kind === 'loop') return this.pieces.loop(of, (id) => this.stage.view.items.get(id)?.of ?? null);
    return of.mesh ? this.pieces.item(of, (piece) => !piece.rec || piece.rec === rec) : null;
  }

  body(of, kind = 'item') {
    const rec = { kind, of, node: null, piece: null };
    this.wear(rec, this.pieceFor(of, kind));
    return rec;
  }

  wear(rec, piece) {
    if (rec.piece) rec.piece.rec = null;
    Object.assign(rec, { piece, node: piece?.holder ?? null, still: false });
    if (piece) { piece.rec = rec; piece.holder.visible = true; }
  }

  // The same thing in another shape: a made part that becomes a piece of the robot, a plate with new holes. It stays where it is
  recast(rec, of, kind = rec.kind) {
    const before = rec.piece, node = rec.node, piece = this.pieceFor(of, kind, rec);
    Object.assign(rec, { of, kind, was: rec.kind });
    if (!piece || piece === before) return rec;
    // the same made part one step later is drawn in the same frame as before
    const grown = before && rec.was === 'loose' && kind === 'loose';
    const same = grown ? m1.makeTranslation(a.copy(piece.mid).sub(before.mid)) : before ? sameplace(before, piece) : m1.identity();
    if (node) {
      node.updateMatrix();
      m2.copy(node.matrix).multiply(same).decompose(piece.holder.position, piece.holder.quaternion, c);
      const slot = this.lying.holding(rec)?.slots.get(rec);
      if (slot) {
        slot.at.add(a.setFromMatrixPosition(same).applyQuaternion(slot.q));
        slot.q = slot.q.clone().multiply(new Quaternion().setFromRotationMatrix(same));
      }
      if (node.parent) node.parent.add(piece.holder);
      node.removeFromParent();
    }
    this.wear(rec, piece);
    if (grown) this.lying.grows(rec);
    return rec;
  }

  // The thing of that key will look like this when it comes
  expect(key, rec) { this.coming.set(key, rec); }

  adopt(thing) {
    const rec = this.coming.get(thing.key);
    this.coming.delete(thing.key);
    if (rec) { rec.kind = thing.kind; return rec; }
    return BODIES.has(thing.kind) ? this.body(thing.of, thing.kind) : { kind: thing.kind, of: thing.of, node: null, piece: null };
  }

  // ---- every frame

  // held: Set of the objects that are in somebody's hands. wanted: of those that somebody has been told to take
  sync(dt, { quick = false, held = this.held, wanted = new Set() } = {}) {
    const { shown } = this.stage, now = new Set(), fresh = shown.version !== this.version, until = this.slice ? performance.now() + this.slice : Infinity;
    const had = this.left; this.left = false; Object.assign(this, { held, wanted });                      // slice: ms for one picture, for a machine of hundreds of parts that comes at once
    for (const thing of shown.things.values()) {
      let rec = this.recs.get(thing);
      now.add(thing);
      if ((!rec || (thing.kind === 'wire' && !rec.wire && !rec.still)) && performance.now() > until) { this.left = true; continue; }
      if (!rec) { rec = this.adopt(thing); this.recs.set(thing, rec); rec.still = false; }
      rec.thing = thing;
      if (rec.still && !fresh && !(rec.node && held.has(rec.node))) continue;
      if (BODIES.has(thing.kind)) this.bodyAt(rec, thing, dt, quick);
      else if (thing.kind === 'fix') this.fix(rec, thing);
      else if (thing.kind === 'wire') this.wire(rec, thing);
      else rec.still = true;
    }
    if (fresh) this.forget(now);
    if (fresh || had) this.tell();
    if (!this.left) this.slice = 0;
    this.version = shown.version;
    this.lidRests(dt, quick);
    for (const [name, jig] of this.jigs) if (jig.inner.children.length === 0 && !held.has(jig.holder) && jig.where !== 'robot') { this.jigs.delete(name); this.lying.drop(jig); }
  }

  // now: the things there still are
  forget(now) {
    for (const [thing, rec] of this.recs) {
      if (now.has(thing)) continue;
      this.recs.delete(thing);
      if (rec.thing === thing && ![...this.coming.values()].includes(rec)) this.away(rec);
    }
  }

  // What is on the robot now, for everybody who wants to know
  tell() {
    const on = [];
    for (const [thing, rec] of this.recs) if (thing.at === 'robot' && thing.kind === 'item' && rec.piece && !this.off(thing)) on.push(rec);
    this.onRobot = on;
    this.standing.carries(on.map((rec) => rec.of));
  }

  // What stands on this jig now
  onJig(place) { return [...this.recs].filter(([thing, rec]) => rec.piece && (place === 'lid' ? this.off(thing) : thing.at === 'jig' && thing.place === place)).map(([, rec]) => rec); }

  // Does it hang on the lid that is off just now?
  off(thing) { return thing.kind === 'item' && !thing.old && thing.at === 'robot' && Boolean(this.stage.shown.lid?.ids.includes(thing.id)); }

  // The lid that is off: where the robot is, until hands have carried it to its place beside the robot. When nobody does, it goes there by itself
  lid(ids = this.stage.shown.lid.ids) {
    if (this.jigs.has('lid')) return this.jigs.get('lid');
    const { view } = this.stage, jig = this.group('lid', ids.map((id) => view.items.get(id)).filter(Boolean)), node = this.standing.linkNode(view.items.get(ids[0])?.linkId);
    node.updateWorldMatrix(true, false);
    node.getWorldQuaternion(jig.holder.quaternion);
    node.localToWorld(jig.holder.position.copy(jig.mid));
    this.lying.parent.add(jig.holder);
    return Object.assign(jig, { where: 'robot', waits: 0 });
  }

  lidRests(dt, quick) {
    const jig = this.jigs.get('lid');
    if (jig?.where !== 'robot') return;
    jig.waits = this.held.has(jig.holder) ? 0 : jig.waits + dt;
    if (!quick && jig.waits < 6) return;
    if (!this.stage.shown.lid) { this.jigs.delete('lid'); this.lying.drop(jig); return; }             // nobody has taken it off after all
    this.lying.place(jig);
    this.lying.stands(jig, quick);
  }

  bodyAt(rec, thing, dt, quick) {
    // a hand is on its way to it and will have it as what it is going to be: it does not change back meanwhile
    if (rec.of !== thing.of && ![...this.coming.values()].includes(rec)) this.recast(rec, thing.of, thing.kind);
    const { node, piece } = rec, { at } = thing;
    if (!node) { rec.still = true; return; }
    if (at === 'machine' && (rec.lone || this.lying.holding(rec)?.where === 'hands')) { rec.still = false; return; }          // somebody is taking it out of there
    // what is brought by hand keeps the place it is brought to
    if (at !== 'tray' && at !== 'crate' && at !== 'trip' && !(at === 'hands' && this.lying.holding(rec)?.where === 'hands')) this.lying.leave(rec);
    if (thing.kind === 'item') this.pieces.use(thing.id, at === 'robot' && !thing.old ? piece : undefined, piece);
    if (at === 'machine') { node.removeFromParent(); rec.still = true; return; }
    if (at === 'hands' || at === 'trip') { if (!this.held.size) node.visible = at === 'hands'; if (rec.drawn) node.visible = false; rec.still = false; return; }
    node.visible = true;
    if (rec.drawn) quick = true;                                       // the hands have drawn it on its way: it is there already, and does not come once more
    rec.drawn = false;
    if (this.off(thing)) { this.settle(rec, this.lid().inner, piece.mid, STILL, dt, quick); return; }
    if (at === 'robot') { this.settle(rec, this.standing.linkNode(thing.link), piece.mid, STILL, dt, quick); return; }
    if (at === 'jig') { this.settle(rec, this.jig(thing.place).inner, piece.mid, STILL, dt, quick); return; }
    // it is in somebody's hands, or somebody who has just been called away from it reaches for it again: it does not go back in between
    if (this.held.has(node) || (this.wanted.has(node) && node.parent && !quick)) { rec.still = false; return; }
    const carrier = this.lying.holding(rec) ?? this.lying.room(rec, this.outside(rec)), { at: spot, q } = carrier.slotOf(rec);
    if (carrier.where !== 'bench' && !this.held.has(carrier.holder)) {
      if (!carrier.spot) this.lying.place(carrier);
      this.lying.stands(carrier, quick || !carrier.holder.parent);
    }
    this.settle(rec, carrier.holder, spot, q, dt, quick);
    if (carrier.kind === 'stack') rec.still = false;
  }

  // It goes where it belongs: at once when nobody sees where it comes from, or a short way through the air
  settle(rec, parent, at, q, dt, quick) {
    const { node } = rec;
    if (node.parent !== parent) {
      const here = Boolean(node.parent);
      if (here) parent.attach(node); else parent.add(node);
      if (!here) quick = true;
    }
    const far = node.position.distanceTo(at), turn = node.quaternion.angleTo(q);
    if (quick || (far < 2e-4 && turn < 0.003)) { node.position.copy(at); node.quaternion.copy(q); rec.still = true; return; }
    if (far > 0.004) this.slides += dt;
    const k = 1 - Math.exp(-dt * 11);
    node.position.lerp(at, k);
    node.quaternion.slerp(q, k);
    rec.still = false;
  }

  // which side of a part looks out of the machine
  outside(rec) {
    const { heart } = this.stage.view, { mid } = rec.piece;
    return rec.kind === 'loose' ? [0, 0, 1] : [mid.x - heart[0] * M, mid.y - heart[1] * M, mid.z - heart[2] * M];
  }

  // ---- fastenings

  fix(rec, thing) {
    if (rec.of !== thing.of || !rec.made) {
      rec.made?.object?.removeFromParent();
      rec.made?.dispose?.();
      Object.assign(rec, { of: thing.of, made: this.pieces.fixing(thing.of) ?? NOTHING, node: null });
      rec.node = rec.made.object;
    }
    rec.still = true;
    if (!rec.node) return;
    // screws are where the part is that they hold
    const { shown } = this.stage, host = shown.item(thing.of.a), both = [thing.of.a, thing.of.b].every((id) => shown.lid?.ids.includes(id)), parent = both ? this.lid().inner : host?.at === 'jig' ? this.jig(host.place).inner : this.standing.linkNode(host?.link);
    if (rec.node.parent !== parent) parent.add(rec.node);
    const live = this.live.get(thing.key), whole = thing.of.type === 'weld' ? 1 : thing.of.n;
    if (live) rec.still = false;
    rec.made.show(live?.n ?? Math.max(Math.min(thing.n, shown.out.get(thing.key) ?? Infinity), live?.k ?? 0) / (thing.of.type === 'weld' ? whole : 1), live?.back);
  }

  wire(rec, thing) {
    const ends = [thing.of.from, thing.of.to].map((port) => this.of(`item:${String(port ?? '').split('.')[0]}`)?.thing);
    const there = ends.every((t) => t?.at === 'robot');
    if (rec.wire && (rec.of !== thing.of)) { rec.wire.dispose?.(); this.unwire(rec); }
    if (!rec.wire) {
      if (!there) { rec.still = true; return; }
      Object.assign(rec, { of: thing.of, wire: this.pieces.wire(thing.of) });
      rec.node = rec.wire.object;
      this.standing.root.add(rec.node);
    }
    const live = this.live.get(thing.key), laid = Math.max(thing.laid, live?.k ?? 0);
    rec.still = !live;
    rec.wire.draw(laid);
    rec.wire.terminals.forEach((mesh, i) => { if (mesh) mesh.visible = laid > 0 && thing.ends[i]; });
  }

  unwire(rec) {
    for (const mesh of [rec.wire.object, rec.wire.ties, ...rec.wire.terminals]) mesh?.removeFromParent();
    rec.wire = null;
  }

  away(rec) {
    this.lying.leave(rec);
    if (rec.wire) { rec.wire.dispose?.(); this.unwire(rec); }
    if (rec.made) { rec.made.object?.removeFromParent(); rec.made.dispose?.(); }
    if (rec.piece) rec.piece.rec = null;
    rec.node?.removeFromParent();
  }

  // ---- what is put together beside the robot first

  jig(place) {
    if (this.jigs.has(place)) return this.jigs.get(place);
    const link = place.slice(4), jig = this.group(place, [...this.stage.view.items.values()].filter((item) => item.linkId === link));
    jig.onEdge(jig.foot, this.dress);
    this.lying.place(jig);
    this.lying.stands(jig);
    return jig;
  }

  // Pieces that lie there as they hang together on the robot
  group(place, items) {
    const boxes = items.map((item) => item.box);
    const lo = [0, 1, 2].map((k) => Math.min(1e9, ...boxes.map((box) => box.min[k] * M)));
    const hi = [0, 1, 2].map((k) => Math.max(-1e9, ...boxes.map((box) => box.max[k] * M)));
    const [w, d, high] = lo.map((v, k) => Math.max(0.02, hi[k] - v));
    const jig = new Carrier({ kind: 'jig', w, d, high, dress: this.dress });
    // what is within two centimetres of the bench
    const low = boxes.filter((box) => box.min[2] * M < lo[2] + 0.02), side = (k) => [Math.min(...low.map((box) => box.min[k])), Math.max(...low.map((box) => box.max[k]))].map((v) => v * M), [x0, x1] = side(0), [y0, y1] = side(1);
    jig.foot = { x: (x0 + x1 - lo[0] - hi[0]) / 2, y: (y0 + y1 - lo[1] - hi[1]) / 2, w: x1 - x0, d: y1 - y0 };
    jig.box = { min: lo.map((v) => v / M), max: hi.map((v) => v / M) };
    jig.inner = new Group();
    jig.mid = new Vector3(...lo.map((v, k) => (v + hi[k]) / 2));
    jig.inner.position.copy(jig.mid).negate();
    jig.holder.add(jig.inner);
    Object.defineProperty(jig, 'empty', { get: () => false });
    this.lying.carriers.push(jig);
    this.jigs.set(place, jig);
    return jig;
  }
}

const NOTHING = { object: null, show() {}, dispose() {} };

// Two pictures of one thing, drawn in different frames: the way from the frame of the new holder into that of the old one
function sameplace(before, after) {
  const va = before.item?.raw?.v, vb = after.item?.raw?.v;
  if (va && vb && va.length === vb.length && va.length >= 9) {
    const three = corners(va), one = frame(va, three, before.mid), two = frame(vb, three, after.mid);
    if (one && two && Math.abs(one.long - two.long) < 0.4 && Math.abs(one.wide - two.wide) < 0.4) return m1.copy(one.matrix).multiply(two.matrix.invert());
  }
  return bestTurn(before.size, after.size, m1);
}

const point = (v, k, out) => out.set(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
// three corners that are far from each other
function corners(v) {
  const n = v.length / 3, first = point(v, 0, new Vector3());
  let one = 0, far = 0, two = 0, wide = 0;
  for (let k = 1; k < n; k++) { const d = point(v, k, a).distanceTo(first); if (d > far) [far, one] = [d, k]; }
  const way = point(v, one, new Vector3()).sub(first).normalize();
  for (let k = 1; k < n; k++) { const d = point(v, k, a).sub(first).cross(way).length(); if (d > wide) [wide, two] = [d, k]; }
  return [0, one, two];
}
function frame(v, [i, j, k], mid) {
  const o = point(v, i, new Vector3()), x = point(v, j, new Vector3()).sub(o), y = point(v, k, new Vector3()).sub(o), long = x.length();
  x.normalize();
  y.addScaledVector(x, -y.dot(x));
  const wide = y.length();
  if (long < 0.5 || wide < 0.1) return null;
  y.normalize();
  const matrix = new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)).setPosition(o.multiplyScalar(M).sub(mid));
  return { matrix, long, wide };
}

const TURNS = [];
for (const x of [0, 1, 2]) for (const sx of [1, -1]) for (const y of [0, 1, 2]) for (const sy of [1, -1]) if (x !== y) {
  const u = new Vector3().setComponent(x, sx), v = new Vector3().setComponent(y, sy);
  TURNS.push(new Matrix4().makeBasis(u, v, new Vector3().crossVectors(u, v)));
}
TURNS.sort((p, q) => q.elements[0] + q.elements[5] + q.elements[10] - p.elements[0] - p.elements[5] - p.elements[10]);        // as it is, if that fits
// the quarter turns after which something of this size takes the room of the other
export function bestTurn(old, now, out) {
  let best = TURNS[0], least = Infinity;
  for (const turn of TURNS) {
    b.copy(now).applyMatrix4(turn);
    const off = Math.abs(Math.abs(b.x) - old.x) + Math.abs(Math.abs(b.y) - old.y) + Math.abs(Math.abs(b.z) - old.z);
    if (off < least - 1e-4) [best, least] = [turn, off];
  }
  return out.copy(best);
}
