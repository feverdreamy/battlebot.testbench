// node robots/bodies/make/write.mjs [name …]      writes robots/bodies/<name>.json: what the machine is, and its design
import fs from 'node:fs';
const all = {};
for (const file of ['good', 'strange', 'fail', 'unseen']) if (fs.existsSync(new URL(`${file}.mjs`, import.meta.url))) Object.assign(all, await import(`./${file}.mjs`));
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(all).filter((k) => typeof all[k] === 'function' && !all[k].length);
for (const name of names) {
  const design = all[name]();
  fs.writeFileSync(new URL(`../${name}.json`, import.meta.url), `${JSON.stringify(design, null, 1)}\n`);
  console.log(name, design.items.length, 'items', Object.keys(design.links).length, 'links');
}
