// A shape costs the engine time by riding along on a body that moves, whether it can meet anything or not: 0.6 µs a step, and
// a large mech has a thousand of them, of which thirty are near something. Switching one off saves next to nothing. So in a box with
// many shapes those that are far from everything they could meet are taken out of the engine and put on a shelf, and are
// back before anything gets to them. What the machines weigh, how they hang together and what they can hit stays as it is.
//
//   new Shelf(box)
//     .step()                before the engine's step: takes down what something comes near to, puts away what has had nothing near it for a while
//     .takeDown(owner)       this one now. fetch(body, other, by): all of a body that is within so many metres of another one
//     .close()               all of them, and no more from here on: for whoever looks through the whole box (the ray of a sensor)
//     .drop(collider)        it is not needed any more. free() when the box goes
//
// Whoever holds the engine's object for a shape goes on holding it. While the shape lies on the shelf the object keeps what
// it is told (groups, on or off, where on its body) and hands that over when it goes back. Anything else it is asked takes it down first.

import RAPIER from '@dimforge/rapier3d-simd-compat';

export const MANY = 500;             // shapes in the box from which on it is worth the looking: of two small mechs (440 on 44 bodies) hardly any is ever far from everything
const NEAR = 0.03;                   // m between the blocks round two shapes. The engine looks ahead 6 mm, and what both can move in a step comes on top
const SLACK = 0.02;                  // m further than that is looked, so that not every step has to: until the two have gone that far, nothing else has come near
const REST = 120;                    // steps without anything near before it is put away: a quarter of a second
const ARENA = 1 | (1 << 16);         // the box itself is nearBox()'s business
const { abs, sqrt } = Math;

// Rapier indexes colliders in engine order, including after a swap on removal.
// Keep that order for summing impulses. A restored checkpoint has a new rb.
const live = new WeakMap();
export function invalidate(rb) { live.delete(rb); }
export function onBody(rb) {
  let list = live.get(rb);
  if (!list) {
    const n = rb.numColliders();
    list = new Array(n);
    for (let i = 0; i < n; ++i) list[i] = rb.collider(i);
    live.set(rb, list);
  }
  return list;
}

// Rapier snapshots contain only the shapes still in the world. Keep a shelved
// shape alive across one checkpoint. Only a shape actually taken down needs
// another reference, and then Rapier can give us one from the new collider.
const saved = new WeakMap();
export function keepShelved(box) {
  const list = [];
  for (const body of box.bodies) for (const { kept } of body.shelved) {
    const entry = { kept, raw: null };
    saved.set(kept, entry);
    list.push(entry);
  }
  return (restore) => {
    for (const { kept, raw } of list) {
      saved.delete(kept);
      if (!raw) continue;
      if (restore) kept.raw = raw;
      else raw.free();
    }
  };
}

class Shelved {
  isValid() { return true; }
  isEnabled() { return this.kept.enabled; }
  setEnabled(on) { this.kept.enabled = on; }
  collisionGroups() { return this.kept.collisionGroups; }
  setCollisionGroups(bits) { this.kept.collisionGroups = bits >>> 0; }
  solverGroups() { return this.kept.solverGroups; }
  setSolverGroups(bits) { this.kept.solverGroups = bits >>> 0; }
  setTranslationWrtParent(at) { this.kept.translation = { x: at.x, y: at.y, z: at.z }; }
  setRotationWrtParent(turn) { this.kept.rotation = { x: turn.x, y: turn.y, z: turn.z, w: turn.w }; }
}
for (const name of Object.getOwnPropertyNames(RAPIER.Collider.prototype)) {
  if (name === 'constructor' || Object.hasOwn(Shelved.prototype, name)) continue;
  const { get } = Object.getOwnPropertyDescriptor(RAPIER.Collider.prototype, name), back = (c) => { c.kept.shelf.takeDown(c.kept.owner); return c; };
  Object.defineProperty(Shelved.prototype, name, get ? { get() { return back(this)[name]; } } : { value(...args) { return back(this)[name](...args); } });
}

export class Shelf {
  constructor(box) { Object.assign(this, { box, count: 0, name: -1, open: true, moved: 0 }); }

  step() {
    if (!this.open) return;
    const { bodies } = this.box, now = ++this.count;
    for (const b of bodies) this.placeOf(b);
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      if (!a.lo || !b.lo) continue;
      const by = NEAR + SLACK + a.stride + b.stride, x = a.mid[0] - b.mid[0], y = a.mid[1] - b.mid[1], z = a.mid[2] - b.mid[2], far = a.wide + b.wide + by;
      if (x * x + y * y + z * z > far * far || !this.meet(a, b)) { a.looked?.delete(b); continue; }
      const last = a.looked?.get(b);
      if (last && last.grew === a.grew + b.grew && now - last.at < REST / 2 && a.way + b.way + a.stride + b.stride < last.room) continue;
      (a.looked ??= new WeakMap()).set(b, { at: now, room: a.way + b.way + a.stride + b.stride + SLACK, grew: a.grew + b.grew });
      this.look(a, b, by, now);
      this.look(b, a, by, now);
    }
    // not all at once: each body has its turn once in REST steps
    for (let k = now % REST; k < bodies.length; k += REST) for (const owner of bodies[k].pieces) if (!owner.kept && !owner.near && now - owner.met >= REST) this.putAway(owner);
  }

  placeOf(b) {
    const { lo, hi, pos: p, rot: r } = b;
    if (!lo) return;
    const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2, m = b.mid ??= [0, 0, 0];
    m[0] = p[0] + r[0] * x + r[1] * y + r[2] * z; m[1] = p[1] + r[3] * x + r[4] * y + r[5] * z; m[2] = p[2] + r[6] * x + r[7] * y + r[8] * z;
    b.wide = sqrt((hi[0] - lo[0]) ** 2 + (hi[1] - lo[1]) ** 2 + (hi[2] - lo[2]) ** 2) / 2;
  }

  /** Do their groups let the two meet at all? Every shape of a body counts, so that one alone is enough. */
  meet(a, b) {
    const x = a.bits ??= this.bitsOf(a), y = b.bits ??= this.bitsOf(b);
    return ((x >>> 16) & y & 0xffff) !== 0 && ((y >>> 16) & x & 0xffff) !== 0;
  }

  bitsOf(body) {
    let all = 0;
    for (const c of this.box.shapesOf(body)) all |= c.collisionGroups();
    return (all & ~ARENA) >>> 0;
  }

  /** Marks every piece of a that is near the block round all of b. */
  look(a, b, by, now) {
    const { lo, hi, pos: q, rot: s } = b, { pos: p, rot: r } = a, x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2];
    // from the frame of a into that of b
    const t0 = s[0] * x + s[3] * y + s[6] * z, t1 = s[1] * x + s[4] * y + s[7] * z, t2 = s[2] * x + s[5] * y + s[8] * z;
    const m0 = s[0] * r[0] + s[3] * r[3] + s[6] * r[6], m1 = s[0] * r[1] + s[3] * r[4] + s[6] * r[7], m2 = s[0] * r[2] + s[3] * r[5] + s[6] * r[8];
    const m3 = s[1] * r[0] + s[4] * r[3] + s[7] * r[6], m4 = s[1] * r[1] + s[4] * r[4] + s[7] * r[7], m5 = s[1] * r[2] + s[4] * r[5] + s[7] * r[8];
    const m6 = s[2] * r[0] + s[5] * r[3] + s[8] * r[6], m7 = s[2] * r[1] + s[5] * r[4] + s[8] * r[7], m8 = s[2] * r[2] + s[5] * r[5] + s[8] * r[8];
    const a0 = abs(m0), a1 = abs(m1), a2 = abs(m2), a3 = abs(m3), a4 = abs(m4), a5 = abs(m5), a6 = abs(m6), a7 = abs(m7), a8 = abs(m8);
    const X = (lo[0] + hi[0]) / 2 - t0, Y = (lo[1] + hi[1]) / 2 - t1, Z = (lo[2] + hi[2]) / 2 - t2, wx = (hi[0] - lo[0]) / 2 + by, wy = (hi[1] - lo[1]) / 2 + by, wz = (hi[2] - lo[2]) / 2 + by;
    const near = ({ at, half }) => {
      const u = at[0], v = at[1], w = at[2], e = half[0], f = half[1], g = half[2];
      return abs(m0 * u + m1 * v + m2 * w - X) <= wx + a0 * e + a1 * f + a2 * g
      && abs(m3 * u + m4 * v + m5 * w - Y) <= wy + a3 * e + a4 * f + a5 * g && abs(m6 * u + m7 * v + m8 * w - Z) <= wz + a6 * e + a7 * f + a8 * g;
    };
    const all = { at: [(a.lo[0] + a.hi[0]) / 2, (a.lo[1] + a.hi[1]) / 2, (a.lo[2] + a.hi[2]) / 2], half: [(a.hi[0] - a.lo[0]) / 2, (a.hi[1] - a.lo[1]) / 2, (a.hi[2] - a.lo[2]) / 2] };
    if (!near(all)) return;
    for (const owner of a.pieces) {
      if (owner.met === now || !near(owner.block)) continue;
      owner.met = now;
      if (owner.kept) this.takeDown(owner);
    }
  }

  /** Whoever measures how far it is to a body: everything of it that is within `by` metres of the other one is in the engine again. */
  fetch(body, other, by) {
    if (!body.lo || !other?.lo) return;
    this.placeOf(body); this.placeOf(other);
    this.look(body, other, by, this.count);
  }

  putAway(owner) {
    const { world, owners } = this.box, { collider, body, desc } = owner;
    if (!collider.isValid()) return;
    owner.kept = {
      shelf: this, owner, raw: world.colliders.raw.coShape(collider.handle), enabled: collider.isEnabled(), collisionGroups: collider.collisionGroups(), solverGroups: collider.solverGroups(),
      translation: collider.translationWrtParent() ?? desc.translation, rotation: collider.rotationWrtParent() ?? desc.rotation,
    };
    owners.delete(collider.handle);
    invalidate(body.rb);
    world.removeCollider(collider, false);
    collider.handle = this.name--;                                   // the engine knows nothing under such a number, and says so
    collider.kept = owner.kept;
    Object.setPrototypeOf(collider, Shelved.prototype);
    owners.set(collider.handle, owner);
    body.shelved.add(collider);
    this.moved++;
  }

  takeDown(owner) {
    const { kept, collider, body } = owner, { world, owners } = this.box;
    invalidate(body.rb);
    if (!kept) return;
    this.forget(owner);
    owners.delete(collider.handle);
    const { raw, enabled, collisionGroups, solverGroups, translation, rotation } = kept;
    const made = world.createCollider(Object.assign(owner.desc, { shape: { intoRaw: () => raw }, enabled, collisionGroups, solverGroups, translation, rotation }), body.rb);     // which frees raw
    const entry = saved.get(kept);
    if (entry) entry.raw = world.colliders.raw.coShape(made.handle);
    collider.handle = made.handle;
    collider._shape = null;
    world.colliders.map.set(made.handle, collider);
    owners.set(made.handle, owner);
    owner.met = this.count;
    this.moved++;
  }

  // Back to what the engine calls a collider, under a number it does not know
  forget({ collider, body }) {
    body.shelved.delete(collider);
    collider.kept.owner.kept = null;
    delete collider.kept;
    Object.setPrototypeOf(collider, RAPIER.Collider.prototype);
  }

  drop(collider) {
    const { raw, owner } = collider.kept;
    const entry = saved.get(collider.kept);
    if (entry) entry.raw = raw;
    else raw.free();
    this.forget(owner);
  }

  close() {
    if (!this.open) return;
    this.open = false;
    for (const b of this.box.bodies) for (const c of [...b.shelved]) this.takeDown(c.kept.owner);
  }

  free() { for (const b of this.box.bodies) for (const c of [...b.shelved]) this.drop(c); }
}
