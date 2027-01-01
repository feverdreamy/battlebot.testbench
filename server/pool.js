// The workshop computers: a few worker threads that do everything heavy (CAD, compiling, drawing, bench tests),
// so that agents and the browser never wait for each other. A worker that crashes or gets stuck is replaced,
// the job it was on fails with a readable message, and everything else carries on.
import { Worker } from 'node:worker_threads';
import { limit } from './patience.js';
import { PROGRAM } from './util.js';

// Seconds a job may take before its worker is considered stuck. A program counts what it computes, which takes up to twice as
// long on a computer that is busy, and its last test may run over its time. Whether a
// mech can stand, step and get up is a job of its own (body), 10 to 40 s
// A large mech of 370 parts takes 32 s of the processor from nothing (Overtime, on a full computer), and every job here may be the first one of a new
// worker, or the first that knows this design: whatever needs the whole machine has that much time.
const WHOLE = 180;
const PATIENCE = { change: WHOLE, fabricate: WHOLE, craft: WHOLE, script: 2 * (PROGRAM.itself + PROGRAM.tests) + 60, look: WHOLE, measure: WHOLE, describe: WHOLE, body: WHOLE, bench: WHOLE, practise: 2 * WHOLE, strip: WHOLE, model: WHOLE, finish: WHOLE, component: 30, decal: 30 };
const START_UP = 45;       // extra seconds for a worker that is still loading
const LONG = new Set(['script', 'bench', 'practise', 'strip', 'body']);   // jobs nobody should have to wait behind

// Seconds without a job after which a worker goes home. The next one costs a second to start, and some more to build the
// robot it is asked about: hardly anything to somebody who has been thinking for that long.
const REST = { home: 300, stranger: 30, hollow: 15 };  // with an agent's robot in memory, without, with much more memory than it uses

// Room for new objects. Left alone it grows to some 100 MB in a thread that computes a fight and stays that big; with this
// it takes the same time.
export const NURSERY = { maxYoungGenerationSizeMb: 24 };

export class Pool {
  // trouble(text) is called when a worker had to be replaced. limits() gives those of the match, which go along with every job
  constructor({ size = 3, rest = REST, trouble = () => {}, limits = () => null, ready = null, decals = null } = {}) {
    this.folders = { ready, decals };       // of the finished machines (ready.js) and of the pictures agents brought (decals.js)
    this.limits = limits;
    this.size = size;
    this.rest = rest;
    this.trouble = trouble;
    this.hands = [];
    this.waiting = [];
    this.count = 0;
    this.closed = false;
  }

  // Runs one job. `owner` keeps an agent's work on the worker that still has its robot in memory, when that one is free.
  // news(message) gets what the job reports while it is still running.
  run(kind, data = {}, { owner = null, seconds = PATIENCE[kind] ?? 60, news = null } = {}) {
    if (this.closed) return Promise.reject(new Error('The workshop is closed.'));
    return new Promise((resolve, reject) => {
      this.waiting.push({ id: ++this.count, kind, data, owner, seconds, news, resolve, reject });
      this.deal();
    });
  }

  // What this owner has given us and is not wanted any more. One that is running goes with its worker: nothing else ends it
  drop(owner, unwanted, why) {
    for (const job of this.waiting.filter((j) => j.owner === owner && unwanted(j))) { this.waiting.splice(this.waiting.indexOf(job), 1); job.reject(new Error(why)); }
    for (const hand of this.hands.filter((h) => h.job?.owner === owner && unwanted(h.job))) { const { job } = hand; this.dismiss(hand); job.reject(new Error(why)); }
    this.deal();
  }

  // Everybody who can be helped now is, in the order they came
  deal() {
    for (const job of [...this.waiting]) {
      const hand = this.handFor(job);
      if (!hand) continue;
      this.waiting.splice(this.waiting.indexOf(job), 1);
      this.give(hand, job);
    }
  }

  // An agent stays with the worker that has its robot in memory: to build it from scratch somewhere else takes seconds, and
  // that memory once more. So a job waits for a worker of its own that is on something short, and goes elsewhere only while a
  // test or a program runs.
  handFor({ kind, owner }) {
    const home = this.hands.find((hand) => owner && hand.owners.has(owner));
    if (home && !home.job) return home;
    if (home && !LONG.has(home.job.kind)) return null;
    const free = this.hands.filter((hand) => !hand.job).sort((p, q) => p.owners.size - q.owners.size);
    if (free.length && (!free[0].owners.size || kind === 'component')) return free[0];
    return this.hands.length < this.size ? this.hire() : free[0] ?? null;
  }

  hire() {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { resourceLimits: NURSERY, workerData: this.folders });
    const hand = { worker, job: null, ready: false, owners: new Set(), timer: null, limit: null };
    worker.on('message', (message) => this.heard(hand, message));
    worker.on('error', (error) => this.replace(hand, `crashed (${error.message})`));
    worker.on('exit', () => this.replace(hand, 'stopped'));
    worker.unref();
    this.hands.push(hand);
    return hand;
  }

  give(hand, job) {
    hand.job = job;
    clearTimeout(hand.timer);
    if (job.owner && !this.hands.some((h) => h.owners.has(job.owner))) hand.owners.add(job.owner);
    hand.worker.ref();
    const seconds = job.seconds + (hand.ready ? 0 : START_UP);
    hand.limit = limit(seconds, (after) => this.replace(hand, `was still busy after ${after} seconds`));
    hand.worker.postMessage({ id: job.id, kind: job.kind, data: job.data, limits: this.limits() });
  }

  heard(hand, message) {
    if (message.ready) {
      hand.ready = true;
      return;
    }
    const job = hand.job;
    if (!job || message.id !== job.id) return;
    if (message.news) {
      job.news?.(message.news);
      return;
    }
    hand.limit.stop();
    hand.job = null;
    hand.worker.unref();
    if (message.error) job.reject(new Error(message.error));
    else job.resolve(message.result);
    if (message.retire) this.dismiss(hand);
    this.deal();
    if (!hand.job && !hand.gone) this.sendHomeLater(hand, message.hollow ? 'hollow' : hand.owners.size ? 'home' : 'stranger');
  }

  sendHomeLater(hand, why) {
    hand.timer = setTimeout(() => this.dismiss(hand), this.rest[why] * 1000);
    hand.timer.unref();
  }

  dismiss(hand) {
    this.hands = this.hands.filter((h) => h !== hand);
    clearTimeout(hand.timer);
    hand.limit?.stop();
    hand.gone = true;
    hand.worker.terminate();
  }

  replace(hand, what) {
    if (hand.gone) return;
    const job = hand.job;
    this.dismiss(hand);
    if (job) {
      const about = `The workshop computer ${what} while doing "${job.kind}". It has been restarted.`;
      this.trouble(about);
      job.reject(new Error(`Send the same call again. ${about} Nothing on your bench has changed. If it happens twice more, make that step simpler.`));
    }
    if (!this.closed) this.deal();
  }

  close() {
    this.closed = true;
    for (const job of this.waiting.splice(0)) job.reject(new Error('The workshop is closed.'));
    for (const hand of [...this.hands]) this.dismiss(hand);
  }
}
