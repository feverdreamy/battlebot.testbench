// A recorded build, played to a bench as the server would tell it: [{ change, model }], with pauses that differ. The same `seed`
// gives the same pauses. crate: the agent first takes from the store what it is going to use, as it does in the shop. calls: what it
// calls up between two changes is told as well (calls.js)
import { callsBefore } from './calls.js';

export class Tape {
  constructor(list, bench, { pause = 45, seed = 1, crate = false, calls = true, most = Infinity } = {}) {
    const random = dice(seed), chance = dice(seed + 100);              // the pauses stay the same with and without calls
    Object.assign(this, { bench, news: [], t: 0, i: 0 });
    let at = 1.5, known = new Set(), n = 0, turn = 0, last = 0;
    const store = {};
    for (const [i, { change, model }] of list.slice(0, most).entries()) {
      if (calls) for (const { k, state } of callsBefore(list, i, chance, () => turn++)) {
        const say = { ...state, call: { ...state.call, n: ++n } };
        this.news.push({ at: last + k * (at - last), do: () => bench.agent(say) });
      }
      last = at;
      const bought = model.items.filter((i) => !known.has(i.id) && !model.made?.[i.use] && !i.auto), wait = pause * (0.4 + 1.2 * random());
      if (crate && bought.length) {
        for (const i of bought) store[i.use] = (store[i.use] ?? 0) + 1;
        const all = { ...store };
        this.news.push({ at, do: () => bench.take(all) });
        at += wait * 0.5;
      }
      this.news.push({ at, model, do: () => bench.change(model, change) });
      at += wait;
      known = new Set(model.items.map((i) => i.id));
    }
    this.long = at;
    this.news.sort((a, b) => a.at - b.at);
    bench.open(null);
    bench.agent({ status: 'designing', thinking: 0 });
  }

  get over() { return this.i >= this.news.length; }

  step(dt) {
    this.t += dt;
    while (this.i < this.news.length && this.news[this.i].at <= this.t) this.news[this.i++].do();
  }
}

function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
