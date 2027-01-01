// Cuts the triangles of bent parts (refine.js) in a thread of its own. A large machine has parts that take a second, and a crash bends twenty of them: that
// cannot be done between two pictures, and done at once it was a picture that stood still at the very moment of the blow.
//
//   const cutter = new Cutter()
//   cutter.alive                      false where there are no threads (in Node, or the file is missing): then formed.js does it by itself, in slices
//   cutter.ask(key, geometry, table)  key: the part. The same table is not asked for twice
//   cutter.asks(table) · cutter.waiting       how many are under way
//   cutter.take()                     what has come back since: [{ key, base, table, mesh }], mesh null if it did not work out
//   cutter.dispose()
import { BufferAttribute, BufferGeometry } from 'three';
import { threadAt } from '../threads.js';

export class Cutter {
  constructor(address = threadAt('big/cutting.js')) { Object.assign(this, { address, n: 0, jobs: new Map(), tables: new Set(), done: [], sent: new Map(), worker: typeof Worker === 'undefined' ? null : undefined }); }

  get alive() {
    if (this.worker === undefined) try {
      const w = this.worker = new Worker(this.address, { type: 'module' });
      w.onmessage = ({ data }) => { const job = this.jobs.get(data.n); if (job) this.done.push([data, job]); };
      w.onerror = () => { this.worker = null; this.jobs.clear(); this.tables.clear(); this.done = []; w.terminate(); };
    } catch { this.worker = null; }
    return this.worker !== null;
  }
  get waiting() { return this.jobs.size; }
  asks(table) { return this.tables.has(table); }

  ask(key, geometry, table) {
    if (!this.alive || this.tables.has(table)) return; const n = ++this.n; let base;
    if (this.sent.get(key) !== geometry) { this.sent.set(key, geometry); base = {}; for (const [name, a] of Object.entries(geometry.attributes)) if (name !== 'aSide') base[name] = { array: a.array, wide: a.itemSize, normalized: a.normalized }; }
    this.jobs.set(n, { key, base: geometry, table }); this.tables.add(table); this.worker.postMessage({ n, key, base, table });
  }

  take() {
    if (!this.done.length) return []; const done = this.done; this.done = [];
    return done.map(([data, job]) => {
      this.jobs.delete(data.n); this.tables.delete(job.table); if (!data.attributes) return { ...job, mesh: null };
      const mesh = new BufferGeometry(); for (const [name, a] of Object.entries(data.attributes)) mesh.setAttribute(name, new BufferAttribute(a.array, a.wide, a.normalized));
      mesh.boundingSphere = job.base.boundingSphere?.clone() ?? null; return { ...job, mesh };
    });
  }

  forget(key) { if (this.sent.delete(key)) this.worker?.postMessage({ forget: key }); }
  dispose() { this.worker?.terminate(); this.worker = null; this.jobs.clear(); this.tables.clear(); this.sent.clear(); this.done = []; }
}
