// One rollback point for a running duel. Rapier serializes contacts and solver
// state. The rest of the fight is a graph, not a tree: a damaged part can be
// in the circuit, the referee's notes and a loose body at once. Restore objects
// in place so callbacks and all those references still name the same part.
import { RAPIER } from './world.js';
import { keepShelved } from './shelf.js';

// Compiled designs, meshes and the shop's original solids are read only. They
// can be very large and a new checkpoint need not even walk them again.
export function designsOf(bout) {
  const known = new WeakSet(), todo = bout.all.map((m) => m.robot);
  const add = (value) => { if (value && typeof value === 'object' && !known.has(value)) todo.push(value); };
  while (todo.length) {
    const value = todo.pop();
    if (known.has(value)) continue;
    known.add(value);
    if (ArrayBuffer.isView(value)) continue;
    if (value instanceof Map) value.forEach((v, k) => { add(k); add(v); });
    else if (value instanceof Set || Array.isArray(value)) value.forEach(add);
    else for (const key of Object.keys(value)) add(value[key]);
  }
  return known;
}

function looseSolids(bout) {
  const solids = new Set();
  for (const m of bout.all) for (const item of m.items) {
    if (item.ownsSolid && item.solid) solids.add(item.solid);
    if (item.form?.rest) solids.add(item.form.rest);
  }
  for (const a of bout.damage.hurt.seen) for (const solid of a.parts ?? []) solids.add(solid);
  return solids;
}

// Save handles, not the Rapier wrappers. The wrappers belong to one world
// only. A shape can have gone onto or off the shelf since this was taken.
function engines(box, replace) {
  const data = box.world.takeSnapshot(), original = box.world, events = box.events;
  const shelf = keepShelved(box), handles = [], shapes = [];
  const ignored = new Set([original, events]);
  for (const body of box.bodies) for (const c of body.shelved) {
    const { handle, kept } = c;
    ignored.add(c); ignored.add(kept.raw);
    shapes.push({ c, handle, kept, prototype: Object.getPrototypeOf(c), parent: body.rb.handle });
  }
  function holds(x) {
    if (ignored.has(x)) return true;
    if (x instanceof RAPIER.RigidBody) handles.push([x, x.handle, 'getRigidBody']);
    else if (x instanceof RAPIER.ImpulseJoint) handles.push([x, x.handle, 'getImpulseJoint']);
    else if (x instanceof RAPIER.Collider) handles.push([x, x.handle, 'getCollider']);
    else return false;
    return true;
  }
  function restore() {
    const world = RAPIER.World.restoreSnapshot(data);
    replace.set(original, world);
    for (const [x, id, get] of handles) {
      // References to debris already swept up can still be held for isValid().
      const made = world[get](id) ?? (get === 'getCollider' ? new RAPIER.Collider(world.colliders, id, null)
        : get === 'getRigidBody' ? new RAPIER.RigidBody(world.bodies.raw, world.colliders, id)
          : new RAPIER.ImpulseJoint(world.impulseJoints.raw, world.bodies, id));
      replace.set(x, made);
    }
    for (const { c, handle, kept, prototype, parent } of shapes) {
      const made = new RAPIER.Collider(world.colliders, handle, world.getRigidBody(parent));
      made.kept = kept;
      replace.set(c, Object.setPrototypeOf(made, prototype));
    }
    box.shelf?.free();
    events.clear();
    original.free();
  }
  return { holds, restore, shelf, shapes };
}

// The weak maps in the fight are caches of nearby pairs and tyres. The only
// keys that can still matter after rollback are the bodies and spins we keep.
function keepCache(map, bodies) {
  const entries = [];
  for (const b of bodies) for (const key of [b, ...b.spins]) if (map.has(key)) entries.push([key, map.get(key)]);
  return entries;
}

export function checkpoint({ bout, seats, watch, story, seen, trace, written }, designs = designsOf(bout)) {
  const replace = new Map(), engine = engines(bout.box, replace), old = looseSolids(bout);
  const targets = [], copies = [], todo = [bout, seats, watch, story, seen, trace, written];
  const kept = new Set(seats.map((seat) => seat.brain)), dice = [], solids = new Map();
  // The private rehearsal room is a cache: onTheSpot always lays the body
  // down again from the real one. Never keep its second physics engine here.
  const pilots = bout.mechs.map((m) => m?.mech ?? m).filter(Boolean);
  for (const m of pilots) if (m.dream) { kept.add(m.dream); replace.set(m.dream, null); }
  for (const { kept: item } of engine.shapes) todo.push(item);
  const add = (v) => {
    if (v && typeof v === 'object' && !kept.has(v) && !designs.has(v)) todo.push(v);
    if (typeof v === 'function' && v.checkpoint && !kept.has(v)) { kept.add(v); dice.push(v.checkpoint()); }
  };
  function discard() {
    engine.shelf(false);
    for (const backup of solids.values()) backup.delete();
  }
  try {
    while (todo.length) {
      const value = todo.pop();
      if (!value || kept.has(value) || designs.has(value)) continue;
      kept.add(value);
      if (engine.holds(value)) continue;
      if (typeof value.isDeleted === 'function' && typeof value.clone === 'function') {
        if (!value.isDeleted()) solids.set(value, value.clone());
        continue;
      }
      if (value instanceof WeakMap) {
        const entries = keepCache(value, bout.box.bodies);
        for (const [, v] of entries) add(v);
        replace.set(value, new WeakMap(entries));
        continue;
      }
      let copy;
      if (ArrayBuffer.isView(value)) copy = value.slice();
      else if (Array.isArray(value)) { copy = value.slice(); copy.forEach(add); }
      else if (value instanceof Map) { copy = [...value]; value.forEach((v, k) => { add(k); add(v); }); }
      else if (value instanceof Set) { copy = [...value]; value.forEach(add); }
      else {
        copy = { ...value };
        for (const key of Object.keys(copy)) add(copy[key]);
      }
      if (!Object.isFrozen(value)) { targets.push(value); copies.push(copy); }
    }
  } catch (error) { discard(); throw error; }

  const resolve = (x) => replace.has(x) ? replace.get(x) : x;
  function restore() {
    engine.restore();
    for (const m of pilots) m.dream?.rig.free();
    for (const s of looseSolids(bout)) if (!old.has(s) && !s.isDeleted()) s.delete();
    for (const [s, backup] of solids) {
      if (s.isDeleted()) replace.set(s, backup);
      else backup.delete();
    }
    solids.clear();
    for (let n = 0; n < targets.length; n++) {
      const x = targets[n], saved = copies[n];
      if (ArrayBuffer.isView(x)) x.set(saved);
      else if (x instanceof Map) {
        x.clear();
        for (const [key, v] of saved) x.set(resolve(key), resolve(v));
      } else if (x instanceof Set) {
        x.clear();
        for (const v of saved) x.add(resolve(v));
      } else if (Array.isArray(x)) {
        x.length = 0; x.length = saved.length;
        saved.forEach((v, k) => { x[k] = resolve(v); });
      } else {
        for (const k of Object.keys(x)) if (!Object.hasOwn(saved, k)) delete x[k];
        for (const k of Object.keys(saved)) {
          const v = resolve(saved[k]);
          if (x[k] !== v || !Object.hasOwn(x, k)) x[k] = v;
        }
      }
    }
    engine.shelf(true);
    for (const reset of dice) reset();
  }
  return { restore, discard, t: bout.time, first: bout.tape?.start, events: written?.events };
}
