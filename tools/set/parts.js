// Draws the catalogue parts that stand in the store and on the owners' shelves into one file, public/look/parts.json.gz (what stands
// where on the shelves: rooms.json), and the bought parts of the show robots once more with a finer hand: from the models in the
// folder that is given into public/look/robots/<name>.json.gz.
//   node tools/set/parts.js [folder with compiled robots]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { COMPONENTS, initCore, tintOf } from '../../core/index.js';
import { drawEntry } from '../../core/catalog/build.js';
import { wasm } from '../../core/geometry.js';
import { drawFine, pack, placingOf, unpack } from './fine.js';

await initCore();
// Packs are told apart by the number of cells in series, as in a real shop, instead of all wearing the same blue
const WRAP = { 3: '#e0a02a', 4: '#5f9d8c', 6: '#24506e', 8: '#b23a26', 10: '#6b4a78', 12: '#2b2a30' }, wrapped = (id, list) => {
  const cells = COMPONENTS[id].spec?.cells, own = tintOf(id)[0]?.colour;
  return COMPONENTS[id].kind === 'battery' && id.startsWith('lipo') && WRAP[cells] ? list.map((t) => (t.colour === own ? { ...t, colour: WRAP[cells] } : t)) : list;
};
const here = (path) => fileURLToPath(new URL(`../../public/look/${path}`, import.meta.url)), out = {};
process.env.KERF_SCENE = 'aisle';                            // plan.js reads this when it is loaded
const { buildSet } = await import('./scene.js'), { ownShelves, ownBenches } = await import('./own-shelves.js'), shelves = ownShelves(), benches = ownBenches();
const ids = [...new Set([buildSet().parts, ...Object.values(shelves), ...Object.values(benches)].flat().map((p) => p.id))];
fs.writeFileSync(here('rooms.json'), JSON.stringify(Object.fromEntries(Object.keys(shelves).map((name) => [name, { shelf: shelves[name], bench: benches[name] }]))));
let sum = 0;
for (const id of ids) {
  const { v, i, tints: plain } = drawFine(id, 1.3), tints = wrapped(id, plain), [main] = wrapped(id, tintOf(id)), { name, kind, price, mass, say } = COMPONENTS[id];
  sum += i.length / 3;
  out[id] = { look: main?.look, colour: main?.colour ?? null, tints, name, kind, price, mass, say, mesh: { v: pack(v), i: pack(i) } };
}
fs.writeFileSync(here('parts.json.gz'), zlib.gzipSync(JSON.stringify(out), { level: 9 }));
console.log(`${ids.length} different parts, ${Math.round(sum / ids.length)} triangles each, ${(fs.statSync(here('parts.json.gz')).size / 1e6).toFixed(1)} MB`);

const [from] = process.argv.slice(2); if (from) for (const file of fs.readdirSync(from).filter((f) => f.endsWith('.json'))) {
  const model = JSON.parse(fs.readFileSync(`${from}/${file}`, 'utf8')); let done = 0, not = 0, count = 0;
  for (const item of model.items ?? []) {
    const sold = COMPONENTS[item.use]; if (sold) Object.assign(item, { price: sold.price, say: sold.say });      // for the label on a string
    if (!COMPONENTS[item.use]?.shape || !item.mesh?.v) continue;
    const old = drawEntry(COMPONENTS[item.use], wasm(), {}), put = placingOf(old.getMesh().vertProperties, unpack(item.mesh.v));
    old.delete();
    if (!put) { not++; continue; } const fine = drawFine(item.use, 2.4), v = new Float32Array(fine.v.length);
    for (let k = 0; k < v.length; k += 3) v.set(put([fine.v[k], fine.v[k + 1], fine.v[k + 2]]), k);
    const own = item.tints?.[0], first = fine.tints[0]; item.mesh = { v: pack(v), i: pack(fine.i) };
    item.tints = fine.tints.map((t) => (own && first && t.look === first.look && t.colour === first.colour ? { ...t, look: own.look, colour: own.colour } : t));
    done++; count += fine.i.length / 3;
  }
  fs.writeFileSync(here(`robots/${file}.gz`), zlib.gzipSync(JSON.stringify(model), { level: 9 }));
  console.log(`${file.padEnd(24)} ${done} parts drawn finer (${Math.round(count / 1000)} k triangles), ${not} left as they are`);
}
