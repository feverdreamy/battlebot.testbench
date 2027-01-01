// node robots/mech/learn.mjs <design> [--for=120] [--seed=1]    Looks for a way of getting up for a design of store.mjs (sim/mech/search.js) and prints what belongs
// into design.mech.rise. What is known is kept in r3/mech-b/results/ways-<design>-<seed>.json, so that it can be stopped and gone on with.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { learn } from '../../sim/mech/search.js';
import { robotOf } from './store.mjs';

const args = process.argv.slice(2), opt = (name, usual) => Number(args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? usual), [which] = args, seed = opt('seed', 1);
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), `../../../r3/mech-b/results/ways-${which}-${seed}.json`), { robot } = await robotOf(which);
let state = {};
try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* from the beginning */ }
const found = await learn(robot, { seconds: opt('for', 120), seed, state });
fs.writeFileSync(file, JSON.stringify(found.state));
console.log(JSON.stringify(found.sides), '\n', JSON.stringify(found.rise));
process.exit(0);
