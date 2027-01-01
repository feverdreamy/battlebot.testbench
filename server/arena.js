// Runs fights in their own thread, so that a fight never holds up a workbench. If the thread crashes or stops
// producing, it is replaced and the fight is reported as failed.
import { Worker } from 'node:worker_threads';
import { limit } from './patience.js';
import { NURSERY } from './pool.js';

const SILENCE = 90;   // seconds without a new line before the fight counts as stuck
const REST = 150;     // seconds without a fight or a machine for one, and the thread goes, with all its memory
const LEAVES = 3000;  // ms the thread has to put down a fight nobody wants. Then it goes, and another one builds the next two
const STAYS = 45 * 60; // but as long as somebody here has a large machine that waits for its fight it stays: putting two of them together again takes up to a minute

export class Arena {
  // stay(): is there somebody the thread has to stay for?
  constructor({ rest = REST, stay = () => false, ready = null } = {}) {
    this.ready = ready;       // the folder of the finished machines (ready.js)
    this.rest = rest;
    this.stay = stay;
    this.used = Date.now();
    this.asked = new Map();   // n → what the page is to know of two machines before their fight
    this.count = 0;
    this.worker = null;
    this.job = null;
    this.timer = null;
    this.closed = false;
  }

  // Puts a machine together in advance, so that its fight starts at once. Not while another one is on: the thread does one
  // thing at a time.
  getReady(design, limits = null) {
    if (this.job || this.closed) return;
    if (!this.worker) this.hire();
    this.worker.postMessage({ ready: design, options: { limits } });
    this.goLater();
  }

  // Both of a fight that somebody is about to start: they are put together, and the first line of its tape comes back as text, with their drawings in it, so that
  // the page can set up the box. options: as for fight(). Fails while a fight is on
  stand(a, b, options) {
    if (this.job || this.closed) return Promise.reject(new Error('A fight is on.'));
    if (!this.worker) this.hire();
    const stand = ++this.count;
    return new Promise((resolve, reject) => {
      this.asked.set(stand, { resolve, reject });
      this.worker.postMessage({ stand, a, b, options });
      this.goLater();
    });
  }

  goLater() {
    this.used = Date.now();
    this.look();
  }

  look() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.job) return;
      if (Date.now() - this.used < STAYS * 1000 && this.stay()) this.look(); else this.leave();
    }, this.rest * 1000);
    this.timer.unref();
  }

  leave() {
    const { worker } = this;
    this.worker = null;
    worker?.terminate();
    for (const { reject } of this.asked.values()) reject(new Error('The arena has gone.'));
    this.asked.clear();
  }

  hire() {
    this.gone = new Int32Array(new SharedArrayBuffer(4));                       // the thread hears nothing while it computes a fight. It looks here now and then
    const worker = new Worker(new URL('./fightworker.js', import.meta.url), { resourceLimits: NURSERY, workerData: { ready: this.ready, gone: this.gone } });
    worker.unref();
    worker.on('message', (message) => { if (worker === this.worker) this.heard(message); });
    worker.on('error', (error) => { if (worker === this.worker) this.failed(`The arena crashed: ${error.message}`); });
    worker.on('exit', () => { if (worker === this.worker) this.failed('The arena stopped.'); });
    this.worker = worker;
  }

  // a and b are designs. line(text, k) gets every line of the tape, stands(n) how many of the two are put together until then. Resolves with { result, story, facts, seed }, see story.js and past.js.
  fight(id, a, b, options, line, stands = null) {
    if (this.job) return Promise.reject(new Error('Another fight is still being computed.'));
    clearTimeout(this.timer);
    if (!this.worker) this.hire();
    this.worker.ref();
    return new Promise((resolve, reject) => {
      this.job = { id, line, stands, resolve, reject, limit: null };
      this.wait();
      this.worker.postMessage({ id, a, b, options });
    });
  }

  wait() {
    this.job.limit?.stop();
    this.job.limit = limit(SILENCE, (seconds) => this.failed(`The arena got stuck: nothing happened for ${seconds} seconds.`));
  }

  heard(message) {
    if (message.stand) {
      const asked = this.asked.get(message.stand);
      this.asked.delete(message.stand);
      if (message.error) asked?.reject(new Error(message.error)); else asked?.resolve(message.head);
      return;
    }
    const { job } = this;
    if (!job || message.id !== job.id) return;
    this.wait();
    if (message.stands !== undefined) {
      job.stands?.(message.stands);
      return;
    }
    if (message.line) {
      job.line(message.line, message.k);
      return;
    }
    this.end();
    if (message.error) job.reject(new Error(message.error));
    else job.resolve({ result: message.result, story: message.story, facts: message.facts, seed: message.seed });
  }

  end() {
    this.job?.limit.stop();
    this.job = null;
    this.worker?.unref();
    this.goLater();
  }

  failed(why) {
    const { job } = this;
    this.end();
    this.leave();
    job?.reject(new Error(why));
  }

  get busy() { return Boolean(this.job); }

  // A fight that was begun ahead (ahead.js) and that nobody wants any more. The thread stays, with every machine it has put together
  leaveIt() {
    const { job } = this;
    if (!job) return Promise.resolve();
    Atomics.store(this.gone, 0, 1);
    return new Promise((yes) => {
      const late = setTimeout(() => { if (this.job === job) this.failed('Nobody wants it any more.'); yes(); }, LEAVES), { resolve, reject } = job, end = (f) => (x) => { clearTimeout(late); f(x); yes(); };
      Object.assign(job, { resolve: end(() => reject(new Error('Nobody wants it any more.'))), reject: end(reject) });
    });
  }

  // Ends the fight that is being computed, if any
  stop() {
    if (this.job) this.failed('The fight was stopped.');
  }

  close() {
    this.closed = true;
    if (this.worker) this.failed('The arena is closed.');
    clearTimeout(this.timer);
  }
}
