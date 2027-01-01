// What the store sells whole and what belongs to the house has learned to get up before anybody has it:   node tools/practise.mjs <store id | design.json> … [--seconds 300]
// Compiles it, lets it practise at the bench and writes robots/ways/<body>.json. Again whenever its body has changed; test/rise.mjs says so.
import fs from 'node:fs';
import { loadCore, loadSim } from '../server/engine.js';
import { PRESETS } from '../core/limits.js';
import { bodyKey, practiceOf, sayWays } from '../sim/mech/learn.js';

const args = process.argv.slice(2), at = args.indexOf('--seconds'), seconds = at < 0 ? 300 : Number(args.splice(at, 2)[1]), core = await loadCore(); await loadSim();
for (const what of args) {
  const design = what.endsWith('.json') ? JSON.parse(fs.readFileSync(what)) : core.edit(core.emptyDesign({ class: 'mech-small', name: what }), core.take(core.emptyDesign(), { whole: what }).change).design;
  const robot = core.compile(design, { limits: PRESETS['mech-small'] }), kept = practiceOf(robot, { seconds, note: console.log });
  if (kept.rows.length) fs.writeFileSync(new URL(`../robots/ways/${bodyKey(robot)}.json`, import.meta.url), `${JSON.stringify({ name: robot.name, ...kept })}\n`);
  console.log(`${robot.name} (${bodyKey(robot)}): ${sayWays(kept)}`);
}
process.exit(0);
