// What several copies of one machine have in common. An evening needs the same machine more than once: the one that fights, the whole one for the
// replay, and a new one whenever somebody goes back in time. Their surfaces are the same numbers, and those are most of what a page has to hold.
//
//   const pool = new Pool()        buildModel(model, { quality, pool }) for every copy of that one model        pool.dispose() when the last one is gone
//
// The first copy fills it, the others take from it. A part that is cut gets a surface of its own (look.js); what is in here is never changed.
// Whoever is done with a shared geometry may dispose of it as ever: nothing happens, it goes when the pool goes.
import { BufferGeometry } from 'three';
import { decodeMesh } from './skin.js';

const free = BufferGeometry.prototype.dispose;

export class Pool {
  constructor() { this.raws = new Map(); this.shapes = new Map(); this.open = true; }

  /** The simulation's mesh of a part, unpacked once */
  raw(spec) { let raw = this.raws.get(spec.id); if (!raw) this.raws.set(spec.id, raw = decodeMesh(spec.mesh)); return raw; }

  /** What is kept under this name, or what `make` makes: a geometry or a list of them. Whatever the first copy did not have is not shared */
  shape(name, make) {
    const have = this.shapes.get(name); if (have) return have; const made = make(); if (!this.open) return made;
    this.shapes.set(name, made); for (const g of [made].flat()) { g.dispose = () => {}; g.userData.pooled = true; } return made;
  }

  /** While the first copy is being put together a part may get its surface twice: the last one counts */
  drop(name) { if (!this.open) return; const was = this.shapes.get(name); if (!was) return; this.shapes.delete(name); for (const g of [was].flat()) free.call(g); }

  dispose() { for (const s of this.shapes.values()) for (const g of [s].flat()) { free.call(g); delete g.dispose; } this.shapes.clear(); this.raws.clear(); }
}

/** The same without a pool */
export const shapeOf = (pool, name, make) => (pool ? pool.shape(name, make) : make());
