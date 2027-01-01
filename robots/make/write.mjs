// Writes the small mechs of the house from their drawings:   node robots/make/write.mjs [one] [two]
import fs from 'node:fs';
import { edit, emptyDesign } from '../../core/index.js';

const words = process.argv.slice(2), made = { one: async () => (await import('./mech-one.mjs')).mechOne(), two: async () => (await import('./mech-two.mjs')).mechTwo() };
for (const name of words.length ? words : Object.keys(made)) {
  const design = edit(emptyDesign(), { design: JSON.parse(JSON.stringify(await made[name]())) }).design;      // through the door every agent comes in by
  design.class = 'mech-small';
  fs.writeFileSync(new URL(`../house/mech-${name}.json`, import.meta.url), `${JSON.stringify(design, null, 1)}\n`);
  console.log(`mech-${name}: ${design.name}, ${design.items.length} items, ${Object.keys(design.links).length} links, ${design.wires.length} leads`);
}
