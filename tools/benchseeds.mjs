// node tools/benchseeds.mjs quoin 1 2 3 [UNTIL=300]     whole builds with other dice, in Node: what jumps, what appears by itself, how many trays and hands,
// how long somebody does nothing, and how many sets of ten stills reach the mark. One line for each seed
import { Contract } from '../client/bench-lab/contract.mjs';
import { Eyes } from '../client/bench-lab/eyes.mjs';
import { dice, makeBench, recording, Tape } from '../client/bench-lab/node.mjs';
import { Watch } from '../client/bench-lab/watch.mjs';

const [film = 'quoin', ...seeds] = process.argv.slice(2), dt = 1 / 30;
for (const seed of (seeds.length ? seeds : ['1']).map(Number)) {
  dice(seed);
  const { bench } = makeBench({}), tape = new Tape(recording(film), bench, { pause: 45, seed }), watch = new Watch(bench, 30), contract = new Contract(bench), eyes = new Eyes(bench), end = Math.min(Number(process.env.UNTIL ?? Infinity), tape.long + 95);
  let behind = 0;
  for (let t = 0; t < end; t += dt) {
    tape.step(dt); bench.step(dt); await null; await null; await null;
    watch.look(); contract.look(dt); eyes.look(dt);
    behind = Math.max(behind, bench.stage.behind);
  }
  const { strict, strict7, share, sets } = eyes.windows();
  console.log(`${film} seed ${seed}: ${watch.told} | third tray ${contract.third.toFixed(1)} s, pairs ${contract.pairs}, idle while work waits ${contract.lazyMost.toFixed(1)} s, twice in two minutes ${contract.again.length}, in the air ${contract.adrift.toFixed(1)} s, behind ${behind.toFixed(1)} s | of ${sets} sets of ten ${share} reach the mark, by the strict eye ${strict7}, ${strict} of ten on average`);
}
