// The memory of a thread that works with the CAD kernel. A solid lives in WebAssembly memory and is given back there when
// the garbage collector finds that nobody holds it any more (core/robot.js). The collector doesn't see that memory, only a
// small handle on this side, so left alone it hardly ever comes by, and WebAssembly memory never shrinks again. So it is
// called after a job, once the thread has had nothing to do for a moment: then nobody waits for it.
import v8 from 'node:v8';
import vm from 'node:vm';

const QUIET = 250;      // ms without a job
const GROWN = 10e6;     // bytes of new objects that make it worth the 30 to 80 ms

v8.setFlagsFromString('--expose-gc');
const collect = vm.runInNewContext('gc');
const used = () => v8.getHeapStatistics().used_heap_size;

let before = 0, timer = null;

/** Call it when a job begins. */
export function busy() {
  clearTimeout(timer);
}

/** Call it when a job is done. putAway() lets go of whatever only the next job would make again. */
export function tidySoon(putAway = () => {}) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const cleared = putAway();
    if (!cleared && used() - before < GROWN) return;
    collect({ type: 'major', execution: 'sync', flavor: 'last-resort' });
    before = used();
  }, QUIET).unref();
}
