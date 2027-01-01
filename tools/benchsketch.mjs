// Quick pictures of a recorded build without a browser (client/bench-lab/sketch.mjs), with what the count (eyes.mjs) says about each.
//   node tools/benchsketch.mjs <quoin|limpet> <out.png> <from> [how many=12] [every=6] [pause=45] [seed=7]      from: seconds, or 3,17,25: these
// Twelve pictures in a file, <out>-1.png and so on
import fs from 'node:fs';
import os from 'node:os';
import { dice, makeBench, recording, Tape } from '../client/bench-lab/node.mjs';
import { Eyes } from '../client/bench-lab/eyes.mjs';
import { Sketch } from '../client/bench-lab/sketch.mjs';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const [name = 'quoin', file, from = '60', many = '12', every = '6', pause = '45', seed = '7'] = process.argv.slice(2), dt = 1 / 30;
const at = from.includes(',') ? from.split(',').map(Number) : Array.from({ length: Number(many) }, (_, k) => Number(from) + k * Number(every));
dice(Number(seed));
const { bench, crew } = makeBench({}), tape = new Tape(recording(name), bench, { pause: Number(pause) }), eyes = new Eyes(bench), sketch = new Sketch(), tiles = [];
bench.patient = true;
while (tiles.length < at.length && tape.t < 4000) {
  tape.step(dt); bench.step(dt); eyes.look(dt);
  await null; await null; await null;
  if (tape.t < at[tiles.length] - 1e-6) continue;
  tiles.push(sketch.draw(bench, crew, eyes.camera));
  const r = eyes.rows.at(-1);
  console.log(`${String((tiles.length - 1) % 12 + 1).padStart(2)}  ${tape.t.toFixed(1)} ${r.kind} ${r.face ? '' : 'NO FACE '}${r.clear ? 'CLEAR' : r.busy ? (r.on ? 'on' : 'sure') : 'NO'} | ${bench.doing().say} | ${r.hands.map((h) => `${h.who} ${h.side} ${h.seen.toFixed(2)}${h.robot ? ' robot' : ''}${h.part ? ' part' : ''}${h.holds ? ` ${h.holds}` : ''}${h.work ? '*' : ''}`).join(', ')}`);
  fs.writeFileSync(file.replace(/\.png$/, `-${Math.ceil(tiles.length / 12)}.png`), sketch.sheet(tiles.slice(12 * (Math.ceil(tiles.length / 12) - 1)), 3));
}
