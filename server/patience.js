// Time limits that know the computer can be full with other programs. A thread can stand still for minutes then without
// anything being wrong with it, and nobody's machine or program may fail for that.
const STARVED = 0.5;       // of the time: whoever has had less of the processor than that was held up and is not stuck
const MOST = 4 * (Number(process.env.KERF_PATIENCE) || 1);            // times the time is given. More for tests on a full computer

// ms of the processor that one piece of work had until now: what this whole program used, shared among the pieces that were
// going on at the same time. Every one of them has a limit() here
let going = 0, share = 0, last = 0;
function shared() {
  const { user, system } = process.cpuUsage(), now = (user + system) / 1000;
  share += (now - last) / Math.max(1, going);
  last = now;
  return share;
}

// A time limit for work in a thread that may never end. When the time is over and the work has hardly had the processor, it
// gets the same time again, a few times at most. Calls over(seconds) when it is really over.
export function limit(seconds, over) {
  const from = shared();
  let times = 1, timer = null;
  going++;
  const stop = () => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    shared();
    going--;
  };
  const start = () => { timer = setTimeout(late, seconds * 1000); };
  const late = () => {
    if (times < MOST && shared() - from < STARVED * seconds * 1000 * times) {
      times++;
      start();
      return;
    }
    stop();
    over(seconds * times);
  };
  start();
  return { stop };
}
