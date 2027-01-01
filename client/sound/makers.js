// Who works the sounds out: two workers (a quick one, and one for the long pieces, so that a blow never waits behind a falling wall), or
// the page
// itself where there are none. And the machines: on the audio thread, or in the page where that is missing (a page from another computer).
import { dice } from './dsp.js';
import { make } from './shots.js';
import { machine } from './runs.js';
import { echo } from './rooms.js';
import { people } from '../box/noises.js';
import { Shelf, both, smooth, wreck } from './files.js';
import { threadAt } from '../threads.js';

const here = (file) => threadAt(`sound/${file}`);

export class Makers {
  constructor({ local = false } = {}) {
    this.local = local; this.threads = {}; this.waiting = new Map(); this.n = 0; this.shelf = new Shelf();
  }

  /** job: { name, told } or { echo: room } or { crowd: kind }, all with sr -> { sr, channels, db, loud } */
  render(job, slow = false) {
    const thread = this.local ? null : this.thread(slow ? 'slow' : 'quick');
    if (!thread) return this.byHand(job);
    return new Promise((resolve,
      reject) => { const n = ++this.n; this.waiting.set(n, { resolve, reject, job, slow }); thread.postMessage({ n, ...job }); });
  }

  // --- recordings: one-off sounds are put together where the computed ones are made (files.js) -------------------------

  /** one: a line of sounds.json with its samples. Those of the big wrecks go to the thread that makes them */
  put(one) {
    const thread = this.local ? null : this.thread(wreck(one.name) ? 'slow' : 'quick');
    if (!thread) { this.shelf.put(one); return; }
    if (both(one.name)) this.thread('slow')?.postMessage({ put: one });
    thread.postMessage({ put: one }, one.channels.map((x) => x.buffer));
  }

  /** The rest is not needed any more. files: a Set of names */
  keep(files) { this.shelf.keep(files); for (const w of Object.values(this.threads)) w?.postMessage({ keep: files }); }

  thread(kind) {
    if (this.closed) return null; if (this.threads[kind] !== undefined) return this.threads[kind];
    try {
      const worker = new Worker(here('worker.js'), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const w = this.waiting.get(data.n);
        this.waiting.delete(data.n);
        if (data.error) w?.reject(new Error(data.error));
        else w?.resolve(data);
      };
      worker.onerror = () => {                                   // no such file, or not allowed: do it here from now on
        const first = !this.local; this.local = true; this.threads[kind] = null;
        for (const [n, w] of this.waiting) { this.waiting.delete(n); this.byHand(w.job).then(w.resolve, w.reject); }
        if (first) this.lost?.();
      };
      this.threads[kind] = worker;
    } catch { this.threads[kind] = null; }
    return this.threads[kind];
  }

  async byHand({ name, told, echo: room, crowd, sr }) {
    await null;
    if (room) return { sr, channels: echo(room, sr) };
    if (crowd) return { sr, channels: await people(sr, crowd, () => new Promise((go) => { setTimeout(go); })) };
    const made = make(name, told, sr, undefined, this.shelf);
    return sr > 48000 ? smooth(made) : made;
  }

  /** A machine as a node of `at` -> { node, post(message), over: function that is called when it has run down } */
  async run(at, name, told) {
    if (at.audioWorklet && !this.noWorklet) {
      try {
        this.loaded ??= new WeakMap(); if (!this.loaded.has(at)) this.loaded.set(at, at.audioWorklet.addModule(here('worklet.js')));
        await this.loaded.get(at);
        const node = new AudioWorkletNode(at, 'kerf-run', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { name, told } }),
          made = { node, post: (m) => node.port.postMessage(m), over: null };
        node.port.onmessage = () => made.over?.(); return made;
      } catch (error) { console.warn('sound: no audio thread,', error?.message); this.noWorklet = true; }
    }
    const node = at.createScriptProcessor(1024, 0, 1), run = machine(name, at.sampleRate, dice(), told), made = { node, over: null };
    let parked = false;
    made.post = (m) => { if (m.set) run.set(m.set); if (m.park !== undefined) parked = m.park; };
    node.onaudioprocess = ({ outputBuffer }) => {
      const out = outputBuffer.getChannelData(0);
      out.fill(0);
      if (!parked) for (let k = 0; k < 1024; k += 128) run.fill(out.subarray(k, k + 128), 128);
      if (run.over) made.over?.();
    };
    return made;
  }

  close() { this.closed = true; for (const w of Object.values(this.threads)) w?.terminate(); this.threads = {}; this.waiting.clear(); }
}
