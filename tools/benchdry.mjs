// node tools/benchdry.mjs quoin 45 [hands|no] [log]     a whole recorded build in Node: how far behind, what was slow, what is wrong at the end
import { Box3, Vector3 } from 'three';
import { dice, makeBench, recording, Tape } from '../client/bench-lab/node.mjs';
import { Contract } from '../client/bench-lab/contract.mjs';
import { Watch } from '../client/bench-lab/watch.mjs';

const [name = 'quoin', pause = '45', hands = 'hands', say = ''] = process.argv.slice(2), dt = 1 / 30;
dice(Number(process.env.SEED ?? 7));
const { bench } = makeBench({ perform: hands === 'hands' }), tape = new Tape(recording(name), bench, { pause: +pause }), { pace } = bench.stage;
const warned = new Map(), slow = new Map(), busy = {}, count = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
for (const kind of ['warn', 'error']) { const real = console[kind]; console[kind] = (...x) => { const k = x.map((y) => y?.stack ?? y).join(' ').slice(0, 420); if (!warned.has(k) && kind === 'error') real(k); count(warned, k); }; }
const finish = pace.finish.bind(pace);
pace.finish = (w) => { if (w.played && w.act && w.t >= w.act.seconds * 1.8 + 1.5) count(slow, `${w.job.do}/${w.act.act} ${w.act.seconds.toFixed(1)}s`); return finish(w); };
// Seconds in which a joint of a hand is where metal is (cells of 5 mm), as in client/wick/story.js. deep: three joints or more
const inside = {}, joint = new Vector3(), metal = { any: 0, deep: 0 };
function touch() {
  let any = 0, by = '', how = '';
  for (const w of bench.crew?.workers ?? []) for (const hand of w.lanes[0]?.pair.hands ?? []) {
    if (!hand.on && w.helps) continue;
    let here = 0;
    for (const i of [0, 6, 12, 18, 24, 25, 26, 27, 28, 29, 31]) if (bench.space.at(joint.fromArray(hand.nodes, i * 4).multiplyScalar(hand.u.uS.value).applyQuaternion(hand.q).add(hand.p))) here++;
    if (here > any) { any = here; by = `${w.queue[0]?.kind ?? 'nothing'} ${hand.side > 0 ? 'R' : 'L'}`; how = `${w.who} key ${String(hand.key).slice(0, 40)} stick ${hand.stick.toFixed(1)} grip ${w.lanes[0].grasp?.[hand.side > 0 ? 'R' : 'L']?.thing?.kind ?? '-'} v ${hand.v.length().toFixed(2)} aside ${hand.aside.length().toFixed(3)}`; }
  }
  if (!any) return;
  metal.any += dt;
  if (any > 2) { metal.deep += dt; inside[by] = (inside[by] ?? 0) + dt; if (process.env.DEEP && !(Math.round(t * 30) % 10)) console.log(`in metal ${t.toFixed(1)} ${by} ${any} joints ${how}`); }
}
const watch = new Watch(bench), contract = new Contract(bench);
let late = 0, ms = 0, n = 0, t = 0, most = 0;
const until = Number(process.env.UNTIL ?? tape.long + 100);
for (; t < until; t += dt) {
  tape.step(dt);
  const a = performance.now();
  bench.step(dt);
  const took = performance.now() - a;
  ms += took; most = Math.max(most, took); n++;
  late = Math.max(late, bench.stage.behind);
  const { act, job } = pace.you, k = `${job?.do}/${act?.act}`;
  busy[k] = (busy[k] ?? 0) + dt;
  touch();
  watch.look();
  contract.look(dt);
  await null; await null; await null;
}
if (say) for (const e of pace.log) if (!e.end) console.log(e.time.toFixed(0).padStart(4), e.who.padEnd(6), `${e.job.do}: ${e.job.acts.map((a) => `${a.act}~${a.seconds.toFixed(1)}`).join(' ')} # ${e.job.say}`);
let bad = 0;
// where what one sees of a part really is, not only where its holder is: the middle of its box against the middle of the mesh of the simulation
bench.robot().updateWorldMatrix(true, true);
let astray = 0;
for (const { id, node, middle, size } of bench.parts()) {
  const box = new Box3().setFromObject(node), mid = middle.clone().applyMatrix4(bench.standing.linkNode(bench.stage.shown.item(id).link).matrixWorld), off = box.getCenter(new Vector3()).distanceTo(mid);
  if (off > 0.35 * size.length() + 0.004 && ++astray < 9) console.log('drawn somewhere else', id, off.toFixed(3));
}
console.log('drawn somewhere else:', astray);
const zero = bench.standing.toRoom([0, 0, 0]), p = new Vector3();
for (const { id, node, middle, size } of bench.parts()) {
  node.updateWorldMatrix(true, false);
  const off = p.setFromMatrixPosition(node.matrixWorld).distanceTo(middle.clone().applyQuaternion(bench.robot().quaternion).add(zero));
  if (off > 1e-4 && ++bad < 6) console.log('not in its place', id, off);
}
console.log({ name, pause, hands, seconds: Math.round(t), late: +late.toFixed(1), msPerStep: +(ms / n).toFixed(2), most: +most.toFixed(0), slides: +bench.seen.slides.toFixed(1), stats: pace.stats, parts: `${bench.parts().length} of ${bench.model.items.length}`, bad });
console.log('differences', bench.stage.shown.differences(bench.stage.view).slice(0, 8), 'faults', bench.stage.shown.check().slice(0, 5));
console.log('hand in metal', `${metal.any.toFixed(1)} s, deep ${metal.deep.toFixed(1)} s`, Object.entries(inside).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
for (const what of ['jumps', 'sudden']) {
  console.log(what, watch[what].length);
  for (const { t: at, what: who, far, act } of watch[what].slice(0, 60)) console.log(`   ${at} ${who} ${far} ${act}`);
}
for (const what of ['alone']) console.log('by itself', watch[what].length, watch[what].slice(0, 40).map((j) => `${j.t} ${j.what} ${j.far} ${j.act}`));
console.log('contract', contract.told, contract.notes.slice(0, 60), contract.again.slice(0, 30));
console.log('slow', [...slow].sort((a, b) => b[1] - a[1]).slice(0, 25));
console.log('warned', [...warned].sort((a, b) => b[1] - a[1]).slice(0, 14));
console.log('time', Object.entries(busy).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  '));
