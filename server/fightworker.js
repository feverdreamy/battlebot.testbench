// The arena's own thread: computes one fight after another and sends every line of the tape as soon as it exists.
import { parentPort, workerData } from 'node:worker_threads';
import { loadCore, loadSim } from './engine.js';
import { busy, tidySoon } from './memory.js';
import { Spectator } from './past.js';
import { Ready } from './ready.js';
import { Story } from './story.js';

const KEPT = 4;             // machines that stay built, so that the next round starts at once: some 25 MB each

const gone = workerData?.gone ?? new Int32Array(1);         // 1: nobody wants the fight any more that is being computed (arena.js, leaveIt)

let core = null, sim = null;
const kept = new Ready(workerData?.ready ?? null);
const built = new Map();    // design as text → the compiled robot. A fight works on its own copy and leaves it as it was
const stood = new WeakSet(); // those that have been in a box already: whatever is worked out once for each of them is there

async function open() {
  if (sim) return sim;
  core = await loadCore();
  sim = await loadSim();
  return sim;
}

// `twin`: a machine that fights a copy of itself needs a second one
function robotOf(design, { limits } = {}, twin = '') {
  const key = `${twin}${JSON.stringify(limits ?? null)}${JSON.stringify(design)}`;       // the limits decide how fast an edge may go and what looks it may wear, and somebody may change them after both were put together
  const robot = built.get(key) ?? kept.robot(design, limits, { core, sim });        // read from the disk, or put together and written there
  core.forgetWork();        // nobody changes a machine in here, so what makes the next version quick to build is of no use
  core.restSandbox();       // nor could it go by itself: no timer runs while a fight is computed
  built.delete(key);
  built.set(key, robot);
  if (built.size > KEPT) built.delete(built.keys().next().value);
  return robot;
}

parentPort.on('message', async ({ id, a, b, options, ready, stand }) => {
  busy();
  if (id) Atomics.store(gone, 0, 0);
  try {
    const { Bout, round } = await open();
    if (ready) {            // a machine that has just been entered is put together before anybody asks for it
      const robot = robotOf(ready, options);
      if (!stood.has(robot)) new Bout({ ...options, robots: [robot], id: 'ready' }).free();
      stood.add(robot);
      return;
    }
    const twin = JSON.stringify(a) === JSON.stringify(b) ? 'twin ' : '';
    if (stand) {            // the first line of the tape they would have, for the page: it sets up its box before anybody has pressed Start
      const robots = [robotOf(a, options), robotOf(b, options, twin)];
      let head = null;
      new Bout({ ...options, robots, id: 'stand', emit: (line) => { if (line.k === 'head') head = JSON.stringify(line); } }).free();
      for (const robot of robots) stood.add(robot);
      parentPort.postMessage({ stand, head });
      return;
    }
    const stands = (n) => parentPort.postMessage({ id, stands: n });             // how many of the two are put together: on a full computer that takes minutes, and somebody waits in front of the box
    stands(0);
    const robots = [robotOf(a, options)];
    stands(1);
    robots.push(robotOf(b, options, twin));
    stands(2);
    let bout = null;
    const spectator = () => new Spectator(() => bout?.machines ?? []);          // what the audience gets to see, for those who meet again
    let seen = spectator();
    // When the engine itself breaks the round is void and worked out again: whatever was seen of it is forgotten (sim/index.js, round)
    const emit = (line) => {
      if (line.k === 'void') seen = spectator();
      else seen.hear(line);
      if (bout && Atomics.load(gone, 0)) bout.count = Infinity;                  // this was its last moment
      parentPort.postMessage({ id, line: JSON.stringify(line), k: line.k });
    };
    const { result, told: story, seed } = round({ ...options, id, robots, emit }, (begun) => { bout = begun; return new Story(begun); });
    const told = story.told(robots.map((robot) => robot.name)), facts = seen.facts();
    facts?.sides.forEach((side, i) => { if (told.missed[i].length) side.missed = told.missed[i]; });
    parentPort.postMessage({ id, result, story: told, facts, seed });
  } catch (error) {
    if (ready) return;      // the fight will say what is wrong with it
    if (stand) { parentPort.postMessage({ stand, error: error?.message ?? String(error) }); return; }
    console.error(error);
    parentPort.postMessage({ id, error: error?.message ?? String(error) });
  } finally {
    tidySoon();
  }
});

open().then(() => parentPort.postMessage({ ready: true }), (error) => parentPort.postMessage({ failed: error.message }));
