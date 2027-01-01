// node tools/benchseen.mjs quoin 45 [seed]     a whole recorded build in Node: what would whoever watches see of it, and how many sets of ten
// stills reach the mark (client/bench-lab/eyes.mjs). FROM, UNTIL: seconds. LIST=1: a line for every second in which it is not good
import { dice, makeBench, recording, Tape } from '../client/bench-lab/node.mjs';
import { Eyes } from '../client/bench-lab/eyes.mjs';
import { Watch } from '../client/bench-lab/watch.mjs';

const [name = 'quoin', pause = '45', seed = '7'] = process.argv.slice(2), dt = 1 / 30;
dice(Number(seed));
const { bench } = makeBench({}), tape = new Tape(recording(name), bench, { pause: +pause }), eyes = new Eyes(bench), watch = new Watch(bench), until = Number(process.env.UNTIL ?? tape.long + 60);
bench.patient = true;
for (const kind of ['warn', 'error']) { const real = console[kind], had = new Set(); console[kind] = (...x) => { const k = x.map((y) => y?.stack ?? y).join(' ').slice(0, 300); if (!had.has(k)) { had.add(k); real(k); } }; }
for (let t = 0; t < until; t += dt) { tape.step(dt); bench.step(dt); eyes.look(dt); watch.look(); await null; await null; await null; }
const { kinds, windows, ...rest } = eyes.told;
console.log(name, 'seed', seed, JSON.stringify(rest), JSON.stringify(windows));
for (const k of kinds) console.log('  ', k);
console.log('moves of the camera', eyes.shots.moves, '|', watch.told);
if (process.env.AT) for (const t of process.env.AT.split(',').map(Number)) { const r = eyes.rows[Math.round(t / 0.2)]; console.log(t, r.kind, r.face, r.busy ? (r.on ? 'ON' : 'sure') : 'no', r.loose, r.hands.map((h) => `${h.who} ${h.side} seen ${h.seen.toFixed(2)}${h.robot ? ' robot' : ''}${h.part ? ' part' : ''}${h.holds ? ` ${h.holds}` : ''}${h.work ? ' at work' : ''}`).join(' | ')); }
if (process.env.LIST) for (const r of eyes.rows.filter((x, i) => i % 5 === 0 && !x.clear)) console.log(r.t.toFixed(1), r.kind, r.face ? '' : 'NO FACE', r.hands.map((h) => `${h.who} ${h.side} seen ${h.seen.toFixed(2)}${h.robot ? ' robot' : ''}${h.part ? ' part' : ''}${h.holds ? ` ${h.holds}` : ''}${h.work ? ' at work' : ''}`).join(' | '));
