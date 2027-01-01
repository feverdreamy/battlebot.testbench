// Makes every drawn piece of the whole robots and sets (core/kits) once and writes what it weighs and costs into core/kits/measured.js.
// The store needs these figures without waiting for the geometry. Run it after a drawing was changed; test/mechparts.mjs measured compares them.
//
//   node tools/kits.mjs            every kit
//   node tools/kits.mjs gyro-90    only these, the others stay as they are
import fs from 'node:fs';
import { KITS, fabricate, initCore, kitDesign } from '../core/index.js';
import { MADE } from '../core/kits/measured.js';

const only = process.argv.slice(2), made = structuredClone(MADE), file = new URL('../core/kits/measured.js', import.meta.url);
let bad = 0;
await initCore();
for (const id of Object.keys(KITS)) {
  if (only.length && !only.includes(id)) continue;
  made[id] = {};
  for (const [name, part] of Object.entries(kitDesign(id).parts)) {
    const r = fabricate({ ...part, id: name, name });
    if (!r.ok) { bad++; console.log(`${id}, ${name}: ${r.error}`); continue; }
    made[id][name] = [Number(r.mass.toFixed(5)), Number(r.price.toFixed(1))];
    const notes = (r.notes ?? []).filter((n) => /piece|thin|nothing|warn/i.test(n)).join(' ');
    console.log(`${id}, ${name}: ${r.mass.toFixed(3)} kg, $${Math.round(r.price)}${notes ? `  ${notes.slice(0, 200)}` : ''}`);
  }
}
for (const id of Object.keys(made)) if (!KITS[id]) delete made[id];

const rows = Object.entries(made).map(([id, parts]) => `  '${id}': { ${Object.entries(parts).map(([name, [kg, price]]) => `${name}: [${kg}, ${price}]`).join(', ')} },`);
fs.writeFileSync(file, `// Mass in kg and price in $ of the pieces with a drawing in each kit, as fabricate() has them: written by tools/kits.mjs, checked by test/mechparts.mjs.
export const MADE = {
${rows.join('\n')}
};
`);
console.log(`${Object.values(made).reduce((s, p) => s + Object.keys(p).length, 0)} pieces measured${bad ? `, ${bad} could not be made` : ''}`);
process.exit(bad ? 1 : 0);
