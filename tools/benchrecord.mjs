// Makes a recorded build ready for the page: the display model of every bought part is looked up, and the lot is packed.
//   node tools/benchrecord.mjs <history.json of tools/stagefilm.mjs> <design.json> public/film/<name>.json.gz
// A history made before the server sent `item.part` along has none; it comes from compiling the finished design once more.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { compile, edit, emptyDesign, initCore, model } from '../core/index.js';

const [from, plan, to] = process.argv.slice(2), history = JSON.parse(fs.readFileSync(from, 'utf8')), kept = JSON.parse(fs.readFileSync(plan, 'utf8'));
await initCore();
const whole = model(compile(edit(emptyDesign(), { design: kept.design ?? kept }).design));
const parts = new Map(whole.items.filter((i) => i.part).map((i) => [i.id, i])), corner = (mesh) => mesh.v.slice(0, 48);

let given = 0, missing = new Set();
for (const { model: m } of history) for (const item of m.items) {
  const known = parts.get(item.id);
  if (!known) { if (item.kind !== 'part') missing.add(item.id); continue; }
  // the same part in the same place: then its display model lies in the same place too
  if (known.use === item.use && corner(known.mesh) === corner(item.mesh)) { item.part = known.part; given++; } else missing.add(item.id);
}
const text = JSON.stringify(history);
fs.writeFileSync(to, zlib.gzipSync(text, { level: 9 }));
console.log(`${history.length} changes, ${given} display models given, without one: ${[...missing].join(', ') || 'nobody'}; ${Math.round(fs.statSync(to).size / 1024)} kB`);
