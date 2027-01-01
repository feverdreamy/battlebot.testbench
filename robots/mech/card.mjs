import { robotOf } from './store.mjs';
import { mechCard } from '../../sim/mech/card.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
/** args: as on the command line. print: where the lines go. */
export async function run(args, print = console.log) {
for (const name of args) { try { const { robot } = await robotOf(name), c = mechCard(robot); print(`\n## ${name}`, JSON.stringify(c, null, 1)); fs.writeFileSync(new URL(`../../../r3/mech-b/results/card-${name}.json`, import.meta.url), JSON.stringify(c, null, 1)); } catch (e) { print(name, e.stack.slice(0, 700)); } }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { await run(process.argv.slice(2)); process.exit(0); }
