// The stage of one bench: takes what the server says about an agent and its machine, and turns it into somebody building it.
// Everything is plain logic; it runs in the page and in Node alike (test/stage.mjs). How to use it: README.md.
import { act, CARE, mark, secondsOf } from './acts.js';
import { compare, crateNow, replaced, settleNames, wantedNow } from './compare.js';
import { Idle } from './idle.js';
import { ERRANDS, LIMIT, Pace } from './pace.js';
import { MACHINES, Places } from './places.js';
import { plan } from './plan.js';
import { changed, sameEnds, sameFix, viewOf } from './read.js';
import { Shown } from './shown.js';

const TEST_WITHIN = 8;         // seconds: a test waits that long for the hands (10 are allowed, and the robot is in the pen after 13)
const READY_WITHIN = 7;        // and a robot that is handed in that long
const FORGET = 1.5;            // a longer pause between two pictures than this is made up for without showing it
const SETTLED = 4;                  // … seconds that somebody goes on with what they have just begun, whatever the agent opens
const SEEN_BY = 20;            // seconds there are at least, after a test, for what the agent has changed meanwhile
const BURST = 8;               // changes that come within so many seconds belong together: the agent has not thought in between
const PAUSE = 45;              // seconds an agent thinks between two of them, as long as nothing is known about this one
const PAUSES = 5;              // how many of its last pauses say what the next one will be like

const NOTHING = { items: [], links: [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1] }], min: [0, 0, 0], max: [0, 0, 0] };

export class Stage {
  // places: where things stand (places.js). catalogue: `components` of GET /catalogue. perform: who plays the acts (README.md); without it the clock does
  // timing(act): seconds an act takes when the hands that play it need another time than acts.js says
  constructor({ places = {}, catalogue = {}, limit = LIMIT, perform = null, timing = null } = {}) {
    this.timing = timing;
    this.places = places instanceof Places ? places : new Places(places, catalogue);
    this.shown = new Shown();
    this.view = viewOf({ ...NOTHING });
    this.pace = new Pace({ shown: this.shown, places: this.places, limit, perform, source: this });
    this.idle = new Idle(this.places);
    this.crafts = new Map();        // part → steps that have not been seen yet: [{ step, of }]
    this.again = new Set();         // parts that were made anew
    this.since = new Map();         // key of a thing → when it began to differ from the machine of the agent
    this.extras = [];               // a program to load, a name to write
    this.crate = null;              // what the agent has taken from the store: Map id → how many
    this.scenes = [];               // what comes when the work is done: a test, handing in, the way to the box
    this.who = {};                  // what the server last said about the agent
    this.pauses = [];               // seconds between the last bursts of changes
    this.dirty = false;
    this.count = 0;
    this.faults = [];
  }

  // ---- what happens

  // A new workshop, unlike reopening a model, also abandons queued tests, stock and work from the last one.
  fresh() {
    this.scenes.length = 0;
    this.shown.robot = 'bench';
    this.crate = this.test = null;
    this.who = {};
    Object.assign(this.idle, new Idle(this.places));    // keep the hands' hooks, discard old calls and jobs
  }

  // The page has only just been opened (or was away): everything is where it belongs
  open(model, { crate = null } = {}) {
    this.view = viewOf(model ?? NOTHING);
    if (crate) this.crate = new Map(Object.entries(crate));
    this.settle();
  }

  settle() {
    const { shown, pace, view } = this, away = shown.robot;
    this.repairWait = false;
    pace.still();
    shown.settle(view, this.crate ? crateNow(view, this.crate) : new Map());
    if (away !== 'bench' && away !== 'carried') shown.robot = away;
    this.crafts.clear();
    this.again.clear();
    this.since.clear();
    this.extras = [];
    this.scenes = this.scenes.filter((s) => s.do !== 'finish');
    this.dirty = false;
  }

  // A 'bench' message, with the model that GET /bench had for it
  change(model, change = {}) {
    const before = this.view.model;
    this.came ??= this.pace.now;
    this.learn();
    this.view = viewOf(model);
    const { ids = [], step } = change;
    if (step) this.craft(ids[0], step);
    else if (change.kind === 'part' || change.kind === 'all') for (const id of ids) if (model.made?.[id] ?? this.view.loose.get(id)) this.again.add(id);
    if (change.kind === 'driver') this.extra({ do: 'program' });
    if (model.name && before.name !== undefined && model.name !== before.name) this.extra({ do: 'name', text: model.name });
    this.dirty = true;
  }

  // How long does this agent think between two changes?
  learn() {
    const { now } = this.pace, pause = now - (this.changedAt ?? now);
    if (pause > BURST) this.pauses = [...this.pauses, pause].slice(-PAUSES);
    this.changedAt = now;
  }

  // When it will probably go on: the work that is there now is spread over that time
  wish() {
    const row = [...this.pauses].sort((a, b) => a - b), usual = row.length ? row[Math.floor((row.length - 1) / 2)] : PAUSE;
    return (this.changedAt ?? this.pace.now) + usual;
  }

  // Somebody wants to see it as it is now: everything goes into its place at once
  now() { if (!this.settled) this.settle(); }

  craft(part, step) {
    const of = this.view.loose.get(part)?.of ?? [...this.view.items.values()].find((i) => i.use === part)?.of;
    if (!of) return;
    if (step.do === 'stock') { this.crafts.delete(part); this.again.add(part); }
    this.crafts.set(part, [...(this.crafts.get(part) ?? []), { step, of }]);
  }

  // Steps of parts that are gone, or that have been seen to in some other way (in a cloud of dust)
  forgetCrafts() {
    const { list } = this, busy = new Set(this.pace.active.map((j) => j.crafted?.part)), open = new Set([...list.loose, ...list.crafted].map((l) => l.id));
    for (const i of [...list.worked, ...list.fresh]) open.add(i.use);
    for (const part of this.crafts.keys()) if (!open.has(part) && !busy.has(part)) this.crafts.delete(part);
  }

  extra(x) {
    this.extras = [...this.extras.filter((e) => e.do !== x.do), { ...x, n: ++this.count, at: this.pace.now }];
    this.dirty = true;
  }

  // Everything the agent has put into its crate so far: { id: how many }
  take(crate) {
    this.crate = new Map(Object.entries(crate));
    this.dirty = true;
  }

  // What the state message says about the agent
  // What the agent has just called up is shown soon: whoever only passes the time ends that, but not when it has hardly begun
  listen() {
    const { you } = this.pace;
    if (you.job?.calm && you.t > SETTLED && this.idle.pending(this.pace.now)) this.pace.cut(you);
  }

  agent(who) {
    const before = this.who;
    this.who = who;
    // it has opened another page: no need to finish the thought first
    const { you } = this.pace;
    this.idle.hear(who.call, this.pace.now);
    this.listen();
    if (this.idle.can) this.idle.turned();
    else if (who.page && JSON.stringify(who.page) !== JSON.stringify(before.page ?? null)) { this.idle.turned(); if (you.job?.calm) this.pace.cut(you); }
    if (before.status === who.status) return;
    if (who.status === 'ready' && before.status && before.status !== 'fighting') this.handIn();
    if (who.status === 'fighting') this.scene({ do: 'tobox' }, READY_WITHIN);
    if (before.status === 'fighting') { this.scenes = this.scenes.filter((s) => s.do !== 'tobox'); this.scene({ do: 'back' }); }
  }

  // A test that is over by then needs no going to the test pen any more
  handIn() { this.scenes = this.scenes.filter((s) => s.do !== 'react' && !(s.do === 'test' && s.over)); this.scene({ do: 'finish' }, READY_WITHIN); }

  // A test begins. The film of it should wait until onPen() says that the robot stands there (at most TEST_WITHIN and the way there)
  testing(test = {}) { this.scene({ do: 'test', test, over: false }, TEST_WITHIN); }

  // … and is over, as far as the person has seen it. mood: 'good' | 'bad' | null
  tested({ ok = true, mood = ok === false ? 'bad' : null } = {}) {
    // on the way to the pen the test itself is still to come: it is over all the same, or its owner would wait for the end of it for ever
    const scene = this.scenes.find((s) => s.do === 'test' && !s.over), now = this.pace.you.job?.acts.find((a) => a.open && !a.over);
    this.test = { n: ++this.count, mood };
    if (now) now.over = true;
    else if (scene) scene.over = true;
    this.scenes.push({ do: 'react', mood });
  }

  scene(scene, within = null) {
    this.scenes.push(scene);
    if (within !== null) this.pace.due = Math.min(this.pace.due, this.pace.now + within);
    this.dirty = true;
  }

  // ---- time

  step(dt) {
    if (dt > this.pace.limit) { if (this.scenes.length) this.scenes = this.scenes.filter((s) => s.do === 'tobox' || s.do === 'back'); this.pace.now += dt; this.settle(); return; }
    if (dt > FORGET) { const { perform } = this.pace; this.pace.perform = null; this.run(dt); this.pace.perform = perform; return; }
    this.run(dt);
  }

  run(dt) {
    if (this.idle.can) this.listen();
    for (let left = dt; left > 1e-9; left -= 0.1) {
      if (this.dirty) this.replan();
      this.pace.step(Math.min(0.1, left));
    }
  }

  replan() {
    this.repairWait = false;
    const { pace, shown, view } = this;
    if (pace.active.some((j) => j.do === 'flurry')) return;             // nobody can tell anything to somebody in a cloud of dust. It is over in a moment
    this.dirty = false;
    for (const w of pace.workers) if (pace.busy(w) && !w.job.scene && !this.stillRight(w)) pace.cut(w);
    if (!pace.active.some((j) => j.do === 'clear')) shown.clearing = false;
    const options = { again: this.again, crafts: this.waitingCrafts(false), crate: this.crate };
    settleNames(shown, view, options);
    this.again.clear();
    options.again = new Set();
    this.list = compare(shown, view, options);
    this.renamed();
    for (const w of pace.workers) if (pace.busy(w)) this.leaveOut(w);
    if (!shown.clearing && replaced(shown, this.list)) this.startAnew(options);
    this.forgetCrafts();
    this.remember(this.list);
    pace.plan();
    if (this.scenes.length || (pace.jobs.length && !this.blocked())) for (const w of pace.workers) if (w.job?.loose && w.job.do !== 'hook') pace.interrupt(w);
  }

  // Another machine altogether: whoever is working on the old one stops, and all of it goes
  startAnew(options) {
    const { pace, shown } = this;
    for (const w of pace.workers) if (pace.busy(w) && !w.job.scene && !ERRANDS.has(w.job.do)) pace.cut(w);
    const going = new Set(pace.active.flatMap((j) => [...j.keys, ...(j.things ?? [])]));
    for (const t of [...shown.things.values()]) if (!t.old && t.kind !== 'loose' && t.at !== 'machine' && !t.who && !going.has(t.key)) shown.retire(t.key);
    shown.clearing = true;
    this.since.clear();                                                 // what was late for the old one is late for nobody any more
    this.list = compare(shown, this.view, options);
    this.renamed();
  }

  // Things that are on their way out have got another key: whoever has them in their hands goes on with the same things
  renamed() {
    const names = this.shown.renames.splice(0);
    for (const [from, to] of names) for (const w of this.pace.workers) if (this.pace.busy(w)) rename(w, from, to);
    return names.length > 0;
  }

  // How long each difference has been waiting
  remember(list) {
    const now = this.came ?? this.pace.now, keys = new Set(keysOf(list));
    for (const e of this.extras) keys.add(`${e.do}:${e.n}`);
    if (this.shown.open) keys.add('lid');
    for (const key of this.since.keys()) if (!keys.has(key)) this.since.delete(key);
    for (const key of keys) if (!this.since.has(key)) this.since.set(key, now);
    this.came = null;
  }

  // The robot stands on its bench again. What has come in meanwhile gets a little time from here on
  landed() {
    const { now, limit } = this.pace, from = now - limit + SEEN_BY;
    for (const [key, t] of this.since) if (t < from) this.since.set(key, from);
    this.dirty = true;
  }

  // Seconds the bench is behind the agent
  get behind() { return this.since.size ? this.pace.now - Math.min(...this.since.values()) : 0; }

  // Nothing left to do: the bench shows the machine of the agent
  get settled() { return !this.repairWait && !this.dirty && this.pace.resting && !this.since.size; }

  // ---- what the clock asks for

  // cloud: all of it goes together in one cloud of dust
  plan(detail = CARE, cloud = false) {
    const { pace } = this, planned = this.shown.copy(), held = new Map();
    for (const w of pace.workers) {
      if (!pace.busy(w)) continue;
      for (const key of [...w.job.keys, ...(w.job.things ?? [])]) held.set(key, w.job.id);
      const machine = w.job.machine ?? w.job.run?.machine;
      if (machine) held.set(`machine:${machine}`, w.job.id);
      for (const e of effectsLeft(w)) planned.apply(e.who === '*' ? { ...e, who: w.who } : e);
    }
    const busy = new Set(pace.active.flatMap((j) => (j.extra ? [j.extra.n] : [])));
    const { jobs } = plan(planned, this.view, { detail, places: this.places, crafts: this.waitingCrafts(true), crate: this.crate, held, extras: this.extras.filter((e) => !busy.has(e.n)), real: this.shown, cloud });
    const oldest = this.since.size ? Math.min(...this.since.values()) : pace.now;
    if (this.timing) for (const job of jobs) { for (const a of job.acts) a.seconds = this.timing(a) ?? a.seconds; job.seconds = secondsOf(job.acts); }
    for (const job of jobs) { job.made = pace.now; job.since = job.keys.reduce((min, key) => Math.min(min, this.since.get(plainKey(key)) ?? Infinity), Infinity); if (job.since === Infinity) job.since = job.do === 'lid' ? pace.now : oldest; }          // a lid that is not off yet is not late either
    return jobs;
  }

  // Steps of handwork nobody has begun with. without: leave out those that somebody is busy with
  waitingCrafts(without) {
    const out = new Map([...this.crafts].filter(([, steps]) => steps.length));
    if (without) for (const job of this.pace.active) if (job.crafted) { const rest = (out.get(job.crafted.part) ?? []).slice(job.crafted.n); if (rest.length) out.set(job.crafted.part, rest); else out.delete(job.crafted.part); }
    return out;
  }

  born(job) { return job.since ?? this.pace.now; }

  finished(job) {
    if (job.crafted) { const { part, n } = job.crafted, rest = (this.crafts.get(part) ?? []).slice(n); if (rest.length) this.crafts.set(part, rest); else this.crafts.delete(part); }
    if (job.extra) this.extras = this.extras.filter((e) => e.n !== job.extra.n);
    this.idle.after(job, this.view);
    if (job.do === 'back') this.landed();
    for (const j of job.jobs ?? []) if (j.crafted || j.extra) this.finished(j);
    for (const key of job.keys) if (!/^(get|load):/.test(key)) this.since.delete(plainKey(key));       // it may differ again by now, but that is news
    if (this.repairWait || this.dirty || !this.lag()) return;
    // what somebody brings although nobody wants it any more is put away next
    // … and when nobody has anything left to do but pass the time, there is another look at what is missing
    this.dirty ||= job.do === 'flurry' || this.pace.done || (job.things ?? []).some((key) => this.shown.get(key)?.old);
  }

  // Is there still a difference? Forgets what has been seen to
  lag() {
    this.list = compare(this.shown, this.view, { crafts: this.waitingCrafts(false), crate: this.crate });
    if (this.renamed()) this.dirty = true;
    this.remember(this.list);
    return this.since.size > 0;
  }

  // The robot is not on its bench, so nobody can work on it
  blocked() { return this.shown.robot !== 'bench'; }

  // One pair of hands has nothing in the plan it could begin with. waiting: others are still busy
  free(w, waiting) {
    const { shown, scenes, pace } = this;
    if (this.dirty) return null;
    if (this.blocked() && !scenes.some((s) => s.do === 'test' || s.do === 'react')) {
      const away = shown.robot === 'box' && this.who.status === 'fighting';
      if (!away && (waiting || shown.robot !== 'pen' || pace.now - (this.arrived ?? 0) > 2)) return sceneJob({ do: 'back' }, this);
    }
    // a pair of gloves is on an errand: meanwhile the owner does what they do when there is nothing to do
    const errand = waiting && pace.stays && pace.active.every((j) => pace.forGloves(j));
    if (waiting && !this.blocked() && !errand) return this.wait();
    const now = { view: this.view, agent: this.who, test: this.test, live: shown.power, now: pace.now };
    if (errand) return this.idle.job(now);
    // what the hands still want to do before it is handed in: the bench puts on what the robot wears, and clears its trays away. A test waits for nobody
    const last = scenes[0]?.do === 'finish' && !this.blocked() ? this.last?.() : null;
    if (last) { pace.due = Infinity; return this.idle.as(last); }
    const next = scenes.shift();
    if (next) { pace.due = Infinity; return sceneJob(next, this) ?? this.free(w, waiting); }
    pace.due = Infinity;
    return this.idle.job({ ...now, quiet: pace.now - (this.changedAt ?? 0) });
  }

  // Others are at it, or a machine is running
  wait() {
    const machine = [...this.pace.running].filter(([, r]) => r.until > this.pace.now).sort((a, b) => a[1].until - b[1].until)[0];
    const a = machine ? act('watch', Math.min(1.2, Math.max(0.3, machine[1].until - this.pace.now)), { machine: machine[0] }) : act('steady', 0.5, { why: 'holds the robot for the others' });
    return { id: 'wait', do: 'wait', loose: true, needs: [], keys: [], acts: [a], where: this.pace.you.at, ends: this.pace.you.at, say: machine ? `watches ${MACHINES[machine[0]]?.name ?? machine[0]}` : 'holds the robot still' };
  }

  // Is a job that somebody is in the middle of still the right one, now that the agent has changed something?
  stillRight(w) {
    const { job } = w, { view, shown } = this;
    if (job.do === 'fit') {
      const now = view.items.get(job.item), was = effectsOf(job).find((e) => e.key === `item:${job.item}` && e.of)?.of ?? shown.item(job.item)?.of;
      if (!now || (was && ['moved', 'other'].includes(changed(was, now.of))) || this.again.has(now.use)) return false;
    }
    if (job.do === 'wire') { const id = job.keys[0].slice(5), now = view.wires.get(id); if (!now || !view.items.has(now.from) || !view.items.has(now.to) || !sameEnds(effectsOf(job).find((e) => e.of)?.of ?? shown.get(`wire:${id}`)?.of ?? now.of, now.of)) return false; }
    if (job.do === 'belt' && !job.keys.every((key) => { const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]; return view[`${kind}s`]?.has(id); })) return false;
    if (job.do === 'work' && !view.loose.has(job.crafted.part) && ![...view.items.values()].some((i) => i.use === job.crafted.part)) return false;
    if (job.do === 'takeoff') return effectsLeft(w).every((e) => { const t = shown.get(e.key); return !t?.old || !this.wantedAgain(t); });
    if (job.do === 'putaway') return this.keepWanted(w);
    if (['shift', 'drill', 'paint', 'dress', 'mount'].includes(job.do)) return !effectsLeft(w).some((e) => this.stale(e));
    // a fastening that is not asked for any more is left out, the rest goes on
    job.acts = job.acts.filter((a, i) => i < w.i || !a.fix || (view.fixings.get(a.fix.slice(4)) && sameFix(a.marks.flatMap((m) => m.effects).find((e) => e.of)?.of ?? shown.get(a.fix)?.of ?? view.fixings.get(a.fix.slice(4)), view.fixings.get(a.fix.slice(4)), 3)) || job.do === 'takeoff');
    return true;
  }

  // Somebody is putting things away, and some of them are wanted after all: those stay. false: nothing is left to put away
  keepWanted(w) {
    const away = (e) => {
      const t = this.shown.get(e.key);
      return e.set !== 'gone' || !t || t.kind === 'wire' || (t.old && !this.wantedAgain(t));
    };
    for (const m of [...(w.act ? w.act.marks.slice(w.hit) : []), ...w.job.acts.slice(w.i).flatMap((x) => x.marks)]) m.effects = m.effects.filter(away);
    return effectsLeft(w).length > 0;
  }

  // An effect that is still to come, and that the agent's machine has no use for any more
  stale(e) {
    if (!e.key || !this.shown.has(e.key)) return !!e.key && e.set !== 'new' && !e.key.includes('~');
    const { kind, id, of } = this.shown.get(e.key), now = wantedNow(this.view, kind, id), then = e.of ?? of;
    if (!now) return true;
    if (kind === 'fix') return !sameFix(then, now, 3);
    if (kind === 'wire') return !sameEnds(then, now);
    return kind === 'item' && ['moved', 'other'].includes(changed(then, now));
  }

  wantedAgain(t) {
    const { view } = this, now = t.kind === 'fix' ? view.fixings.get(t.id) : (view[`${t.kind}s`] ?? view.loose).get(t.id)?.of;
    return !!now && view.same(t.kind, t.of, now);
  }

  // Nobody takes a thing off the shelf that is not needed any more by the time they stand in front of it
  leaveOut(w) {
    if (!['trip', 'load'].includes(w.job.do)) return;
    const { view, shown } = this, gone = new Set(), left = [...(w.act ? w.act.marks.slice(w.hit) : []), ...w.job.acts.slice(w.i).flatMap((a) => a.marks)];
    for (const m of left) m.effects = m.effects.filter((e) => {
      if (e.set !== 'new') return !(e.set === 'to' && gone.has(e.key));
      const now = wantedNow(view, e.kind, e.id);
      if (!now || shown.has(e.key) || (e.kind === 'item' && changed(e.of, now) === 'other')) { gone.add(e.key); return false; }
      e.of = now;                                                    // … and what is needed in another shape by now is brought in that shape
      return true;
    });
  }
}

// ---- small things

const effectsOf = (job) => job.acts.flatMap((a) => a.marks.flatMap((m) => m.effects));
const effectsLeft = (w) => [...(w.act ? w.act.marks.slice(w.hit) : []), ...w.job.acts.slice(w.i).flatMap((a) => a.marks)].flatMap((m) => m.effects);

function rename(w, from, to) {
  const acts = [w.act, ...w.job.acts.slice(w.i)].filter(Boolean), swap = (key) => (key === from ? to : key);
  for (const a of acts) {
    if (a.key) a.key = swap(a.key);
    if (a.keys) a.keys = a.keys.map(swap);
    for (const m of a === w.act ? a.marks.slice(w.hit) : a.marks) for (const e of m.effects) {
      if (e.key === from && e.set === 'new') return;                 // from here on it is the new one of that name
      e.key = swap(e.key);
    }
  }
  w.job.things = w.job.things?.map(swap);
  w.job.keys = w.job.keys.map(swap);
}

// 'get:item:axle' and 'load:item:axle' are about item:axle
const plainKey = (key) => key.replace(/^(get|load|drill|paint|work|dress|off|shift|live):(?=(item|loose|loop|rope|wire|fix|pin):)/, '').replace(/^(drill|paint|off):/, 'item:').replace(/^live:/, 'wire:');

function keysOf(list) {
  const id = (kind) => (x) => `${kind}:${x.id}`, item = (x) => `item:${(x.item ?? x).id}`;
  return [
    ...list.old.map((t) => t.key), ...[...list.fresh, ...list.moved, ...list.drilled, ...list.painted, ...list.worked, ...list.onJig].map(item), ...list.fixes.map(id('fix')), ...list.loops.map(id('loop')), ...list.ropes.map(id('rope')),
    ...list.pins.map(id('pin')), ...list.wires.map(id('wire')), ...[...list.loose, ...list.lying, ...list.crafted].map(id('loose')), ...list.dress.map((x) => x.key), ...list.crate.map((c) => `crate:${c.id}`), ...(list.power ? ['power'] : []),
  ];
}

// ---- scenes: what is not building

function sceneJob(scene, stage) {
  const { shown } = stage, at = shown.robot, there = at === 'pen', acts = [];
  const lift = (where) => act('lift', 0.9, { what: 'robot', both: true, marks: [mark(0.7, { set: 'robot', at: 'carried' })], where });
  const down = (where) => act('setdown', 0.7, { what: 'robot', both: true, marks: [mark(0.6, { set: 'robot', at: where })], where });
  const way = (to) => act('goTo', 0, { to, carries: 'robot' });
  const job = { id: `scene:${scene.do}`, do: scene.do, scene: true, needs: [], keys: [], acts, where: null, ends: 'bench' };
  if (scene.do === 'test') {
    if (!there) acts.push(lift('bench'), way('pen'), down('pen'));
    stage.arrived = stage.pace.now;
    acts.push(act('test', 2, { open: true, over: scene.over, what: scene.test.what ?? null, title: scene.test.title ?? null }));
    return { ...job, where: there ? 'pen' : 'bench', ends: 'pen', say: `${there ? 'stays in the test pen' : 'carries the robot to the test pen'}, takes the radio and tries ${{ power: 'the electrics', drive: 'how it drives', weapon: 'the weapon', flip: 'whether it gets up again', hit: 'a strike', spar: 'a bout' }[scene.test.what] ?? 'it'}` };
  }
  if (scene.do === 'react') {
    if (!there) return null;
    const mood = { good: ['cheer', 1.6, 'jumps: it works'], bad: ['sulk', 1.8, 'lets the shoulders hang'] }[scene.mood] ?? ['write', 1.6, 'nods and writes the numbers down'];
    acts.push(act(mood[0], mood[1]));
    return { ...job, where: 'pen', ends: 'pen', say: mood[2] };
  }
  if (scene.do === 'back') {
    if (at === 'bench') return null;
    acts.push(...(at === 'carried' ? [] : [way(at)]), lift(at), way('bench'), down('bench'));
    return { ...job, where: at === 'carried' ? null : at, say: 'carries the robot back to the bench' };
  }
  if (at !== 'bench') return null;
  if (scene.do === 'tobox') {
    acts.push(lift('bench'), way('box'), down('box'));
    return { ...job, ends: 'box', say: 'carries the robot to the box' };
  }
  acts.push(act('wipe', 1.2, { with: 'cloth', what: 'robot' }), act('look', 0.8, { ids: [], why: 'one last look' }), act('cheer', 1.6));
  return { ...job, say: 'wipes the robot down, steps back and is pleased with it' };
}
