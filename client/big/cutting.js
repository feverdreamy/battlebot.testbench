// The thread of cutter.js: { n, key, base, table } → { n, count, attributes }. base: the triangles of a part as it was built; it comes once and is kept
// here under its key, because the same part is cut again for every form it takes
import { BufferAttribute, BufferGeometry } from 'three';
import { refine } from './refine.js';

const bases = new Map();

self.onmessage = ({ data: { n, key, base, table, forget } }) => {
  if (forget !== undefined) { bases.delete(forget); return; }
  try {
    if (base) { const g = new BufferGeometry(); for (const [name, { array, wide, normalized }] of Object.entries(base)) g.setAttribute(name, new BufferAttribute(array, wide, normalized)); bases.set(key, g); }
    const job = refine(bases.get(key), table); let r; do r = job.next(); while (!r.done);
    const attributes = Object.fromEntries(Object.entries(r.value.attributes).map(([name, a]) => [name, { array: a.array, wide: a.itemSize, normalized: a.normalized }]));
    self.postMessage({ n, attributes }, [...new Set(Object.values(attributes).map((a) => a.array.buffer))]);
  } catch (error) { self.postMessage({ n, error: String(error?.message ?? error) }); }
};
