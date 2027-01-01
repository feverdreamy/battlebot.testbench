// Writes what the parts page (public/parts.html) needs, once: every catalogue entry as data, and the simulation's own mesh of each.
//   node tools/parts-json.mjs          → public/parts.json, public/parts-present.bin
// The mesh file: length of the list (uint32), the list as JSON { id: { v: [byte, numbers], unit, i: [byte, numbers], tints } }, then the numbers:
// corners as int16 × unit mm, triangles as uint16.
import fs from 'node:fs'; import os from 'node:os';
import { COMPONENTS, solidOf, tintsOf } from '../core/catalog.js';
import * as cad from '../core/cad.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
await cad.initCad();
const wasm = cad.wasm(), at = (name) => new URL(`../public/${name}`, import.meta.url);
const short = (x) => (typeof x === 'number' && !Number.isInteger(x) ? +x.toPrecision(6) : x);
const all = Object.values(COMPONENTS).map(({ hulls, ...entry }) => entry);
fs.writeFileSync(at('parts.json'), JSON.stringify(all, (_, x) => short(x)));

const list = {}, chunks = []; let bytes = 0;
const put = (array) => {
  const b = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = (4 - (b.length % 4)) % 4, start = bytes;
  chunks.push(b, Buffer.alloc(pad));
  bytes += b.length + pad;
  return [start, array.length];
};
for (const entry of all) {
  const solid = solidOf(entry.id, wasm), mesh = solid.getMesh(), n = mesh.vertProperties.length / mesh.numProp, v = new Float64Array(n * 3);
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) v[k * 3 + c] = mesh.vertProperties[k * mesh.numProp + c];
  const most = v.reduce((a, x) => Math.max(a, Math.abs(x)), 0), unit = most / 32000;
  list[entry.id] = { unit, v: put(Int16Array.from(v, (x) => Math.round(x / unit))), i: put(Uint16Array.from(mesh.triVerts)),
    tints: tintsOf(mesh, wasm) };
  solid.delete();
}
let text = JSON.stringify(list); text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
const long = Buffer.alloc(4); long.writeUInt32LE(Buffer.byteLength(text));
fs.writeFileSync(at('parts-present.bin'), Buffer.concat([long, Buffer.from(text), ...chunks]));
console.log(`${all.length} parts: parts.json ${Math.round(fs.statSync(at('parts.json')).size / 1024)} kB, parts-present.bin ${Math.round(fs.statSync(at('parts-present.bin')).size / 1024)} kB`);
