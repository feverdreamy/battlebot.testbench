// One agent and its bench: what it is building, what it has been told, and what the audience has been shown of it.
import { word } from './util.js';
import { goneWith } from './change.js';
import { newEyes } from './eyes.js';
import { Dice } from './partners.js';

const KEEP = 60;           // revisions kept for undo
const REPORTS_KEPT = 8;    // fight reports that can be read again
const MET_KEPT = 12;       // opponents that are remembered on disk, for sparring

let count = 0;

// Said to work that was under way when the person moved everybody (section.js). The news itself comes with the same answer
export class Moved extends Error {
  constructor() { super('The person has moved everybody while this was under way. Your bench has been cleared for a new machine, and nothing of this has gone onto it.'); }
}

// What a machine is built from. Its name, its paint and parts that only lie beside it don't make it another one.
export const builtFrom = ({ items, parts, links, drives, wires, driver }) => JSON.stringify([items, items.map((item) => parts[item.use] ?? null), links, drives, wires, driver]);

const passes = ({ design, facts }) => !!facts?.ok && design?.items.length > 0;
const works = ({ facts }) => !facts.warns?.some((p) => p.dead);
const LATELY = 8;          // changes: a version that passes with something dead on it gives way to one this much older that works

export class Agent {
  constructor(app, { kind = 'guest', via = null, label = 'An agent', model = null, code = null, bench = null, colour } = {}) {
    this.app = app;
    this.id = `a${++count}${word(3)}`;
    this.key = word(18);        // whoever has this is this agent
    this.kind = kind;           // guest | claude | codex | ollama
    this.via = via;
    this.label = label;
    this.model = model;
    this.code = code;           // the invitation it came with
    this.name = null;
    this.bench = bench;
    this.colour = colour;
    this.status = code ? 'invited' : 'arriving';
    this.station = null;
    this.page = null;
    this.note = '';
    this.thinking = null;       // while a launched model is at it: words it has thought since its last move
    this.error = null;
    this.entered = false;
    this.driver = null;         // when the app started it
    this.joined = this.since = this.touched = this.wanted = Date.now();       // wanted: when the person last did something so that it goes on here
    this.adrift = false;        // its program has gone away
    this.hears = true;          // is there anybody to talk to? For the page; app.tidy keeps it up to date
    this.recalled = false;      // sent for again at the bench it has: whoever comes now may know nothing of it

    this.design = null;
    this.rev = 0;               // of the design
    this.facts = null;          // weight, money, problems of the design as it is now
    this.past = [];             // earlier designs, for undo
    this.gone = new Map();      // what was taken off, and what it went with (see goneWith)
    this.example = null;        // the worked example, when it has had that on its bench
    this.entry = null;          // what it submitted: { robotId, rev }
    this.time = null;           // how long it has, see clock.js
    this.eyes = newEyes();      // whether it can take in pictures, see eyes.js
    this.read = new Set();      // pages of the manual it has opened, or been told of
    this.good = null;           // after a restart: the last version that passed, because the undo steps are not kept
    this.book = null;           // its notebook (notebook.js), as soon as there is something in it or it is back
    this.returned = false;      // back from an earlier day, in a new conversation that has not read anything yet
    this.kept = null;           // of one that is back like that: the time it had left and whether it was rebuilding, until it sits down
    this.moves = 0;             // how often the person has moved it to another section: work that was asked for before does not count any more
    this.aside = [];            // what lay on its bench then and was in no list of robots: { name, design }, the newest last
    this.anew = 0;              // the revision from which on it builds a new machine in a rematch: nothing older goes in by itself
    this.before = null;         // a notebook that may be its own: same name, same model, and nothing that proves it

    this.look = null;           // what it looks like at its bench, see figure.js
    this.crate = {};            // what it has taken from the store and not put back: component id → how many. Costs nothing
    this.shown = { rev: 0, design: null };
    this.inbox = [];            // what it has not read yet: { n, text, kind, at, report? }
    this.told = 0;
    this.reports = [];          // of its fights, read or not, the oldest first: { text, picture, at }
    this.met = new Map();       // machines of others it has fought: robot id → { id, name, by, design }, as they were in that fight
    this.dice = new Dice();     // so that no two spars are the same fight
    this.waitingSince = null;   // since when it has done nothing but wait
    this.waiters = new Set();
    this.line = Promise.resolve();
  }

  // ---- for the audience

  // Readiness is distinct from the station and the clock. A change never withdraws the entry.
  get readiness() {
    if (!this.entered || ['fighting', 'gone'].includes(this.status)) return null;
    if (!this.entry) return 'building';
    return this.status === 'ready' && !this.rebuilding && !this.entry.changed ? 'ready' : 'entered';
  }

  // An unfinished revision and the entry it replaces survive a restart together.
  get atBench() { return this.entry && !this.entry.changed && !this.rebuilding ? 'ready' : 'designing'; }

  public() {
    return {
      id: this.id, name: this.name, model: this.model, label: this.label, bench: this.bench, status: this.status,
      readiness: this.readiness, changed: this.readiness === 'entered' ? this.entry.changed ?? null : null, sectionAt: this.sectionAt ?? null,
      station: this.station, page: this.page, note: this.note, thinking: this.thinking, colour: this.colour, look: this.look, robot: this.robot(), robotId: this.entry?.robotId ?? null,
      since: this.since, joined: this.joined, time: this.time && { phase: this.time.phase, from: this.time.from, until: this.time.until, given: this.time.given }, vision: this.eyes.vision, error: this.error, code: this.status === 'invited' ? this.code : null,
      book: this.book ? { id: this.book.id, notes: this.book.notes.length } : null, before: this.before, launched: !!this.driver, heard: this.driver ? this.heard : null,
      hears: this.hears, starts: !!this.startId,
      damage: this.status === 'fighting' ? null : this.entry?.damage ?? null,
    };
  }

  // When its time is over, or null
  get deadline() {
    return this.time?.until ?? null;
  }

  // Is what stands on the bench still the worked example, just as it came?
  get borrowed() {
    return !!this.example && this.example === builtFrom(this.design);
  }

  robot() {
    if (!this.design) return null;
    const f = this.facts;
    return {
      id: this.entry?.robotId ?? null, name: this.design.name, about: this.design.about ?? '', class: this.design.class, mass: f?.mass ?? 0, price: f?.price ?? 0,
      ok: f?.ok ?? false, problems: f?.stops.length ?? 0, items: f?.items ?? 0, rev: this.shown.rev,
    };
  }

  set(changes) {
    let different = false;
    for (const [key, value] of Object.entries(changes)) {
      if (this[key] === value) continue;
      if (key === 'status') this.since = Date.now();
      this[key] = value;
      different = true;
    }
    if (different) this.app.sync();
  }

  log(station, text) {
    this.app.log(this, station, text);
  }

  // ---- the design

  // Takes on a new design. `change` says what the audience should look at.
  update(design, facts, change) {
    if (this.entry && !this.rebuilding && this.status !== 'fighting') {
      this.entry.changed = { kind: change?.kind ?? 'all', at: Date.now() };
      this.set({ status: 'designing' });
    }
    if (this.design) {
      this.past.push({ rev: this.rev, design: this.design, facts: this.facts });
      if (this.past.length > KEEP) this.past.shift();
    }
    goneWith(this.design, design, this.gone);
    this.design = design;
    this.facts = facts ?? this.facts;
    this.rev++;
    this.show(change, design, this.rev);
    this.app.keepBench(this);
    this.app.sync();
  }

  // The last sign of life: a call, or for one the app started whatever its program lets hear
  get heard() {
    return Math.max(this.touched, this.driver?.heard ?? 0);
  }

  // ms without a word from it, or since the person last wanted something of it
  get quiet() {
    return Date.now() - Math.max(this.touched, this.wanted);
  }

  // How many changes ago the machine last passed inspection. 0: it does now, or never has
  get brokenFor() {
    if (this.facts?.ok) return 0;
    const last = this.past.findLastIndex(passes);
    return last < 0 ? 0 : this.past.length - last;
  }

  // The newest version of its own that passes inspection: what goes into the box when it stops, or runs out of time, half way
  // through a change. The worked example as it came isn't its own.
  get lastGood() {
    const now = { rev: this.rev, design: this.design, facts: this.facts };
    const good = [...(this.good ? [this.good] : []), ...this.past, now].filter((p) => p.rev >= this.anew && passes(p) && builtFrom(p.design) !== this.example), newest = good.at(-1);
    return (newest && !works(newest) && good.slice(-LATELY).findLast(works)) || newest || null;
  }

  // Something half way: a step of a longer piece of work, shown but not a version to go back to
  showStep(change, design) {
    this.rev++;
    this.show(change, design, this.rev);
  }

  // What the audience sees. Every change goes out at once: the page has hands that do the work, and paces them itself
  show(change, design, rev) {
    this.shown = { rev, design };
    this.app.send({ t: 'bench', agent: this.id, rev, change });
    this.app.sync();
  }

  // Work on one bench happens one thing at a time, in the order it was asked for.
  inTurn(work) {
    const { moves } = this, mine = () => { this.stays(moves); return work(); }, result = this.line.then(mine, mine);
    this.line = result.catch(() => {});
    return result;
  }

  // Is it still at the machine it was at then?
  stays(moves) {
    if (this.moves !== moves) throw new Moved();
  }

  // ---- messages to the agent

  // `kind` lets the launcher decide what is worth waking somebody up for. more.report: a fight report (see report())
  tell(text, kind = 'news', more = {}) {
    this.inbox.push({ n: ++this.told, text, kind, at: Date.now(), ...more });
    if (this.inbox.length > 40) this.inbox.splice(this.inbox.findIndex((item) => !item.report), 1);
    this.wakeAll();
  }

  // The report of a fight. It stays unread until it has been handed over for good, and can be read again after that.
  // strip: a promise of { picture: the number its film strip has in the gallery, told: the same in words }.
  // Now that the fight is over, the news that it is on is stale.
  report(text, kind, strip = null) {
    const report = { text, picture: null, at: Date.now() };
    report.drawn = Promise.resolve(strip).then((made) => { Object.assign(report, { picture: made?.picture ?? null, told: made?.told ?? null, done: true }); });
    this.reports.push(report);
    if (this.reports.length > REPORTS_KEPT) this.reports.shift();
    this.inbox = this.inbox.filter((item) => !['info', 'words'].includes(item.kind));
    this.tell(text, kind, { report });
    return report.drawn;
  }

  // What is kept on disk of the fights, and back again
  get memory() {
    const unread = new Set(this.unreadReports);
    return { reports: this.reports.map((report) => ({ text: report.text, picture: report.picture, told: report.told ?? null, at: report.at, unread: unread.has(report) })), met: [...this.met.values()].slice(-MET_KEPT) };
  }

  set memory({ reports = [], met = [] }) {
    this.met = new Map(met.map((robot) => [robot.id, robot]));
    this.reports = reports.map(({ unread, ...report }) => report);
    reports.forEach(({ unread }, i) => { if (unread) this.tell(this.reports[i].text, 'report', { report: this.reports[i] }); });
  }

  // Takes out what fits, for good unless unread() brings it back
  take(fits = () => true) {
    const taken = this.inbox.filter(fits);
    if (taken.length) this.inbox = this.inbox.filter((item) => !taken.includes(item));
    return taken;
  }

  // The answer these were in never arrived, so nobody has read them
  unread(items) {
    if (!items.length) return;
    this.inbox = [...items, ...this.inbox].sort((a, b) => a.n - b.n);
    if (items.some((item) => item.report || item.section)) this.app.keepBench(this);
    this.wakeAll();
  }

  get unreadReports() {
    return this.inbox.filter((item) => item.report).map((item) => item.report);
  }

  wakeAll() {
    for (const wake of [...this.waiters]) wake();
  }

  // Resolves true as soon as there is something to read, false when the time is up or whoever asked has gone (signal)
  listen(seconds, signal = null) {
    if (signal?.aborted) return Promise.resolve(false);
    if (this.inbox.length || this.status === 'gone') return Promise.resolve(true);
    return new Promise((resolve) => {
      const done = (value) => {
        clearTimeout(timer);
        this.waiters.delete(wake);
        signal?.removeEventListener('abort', hungUp);
        this.touched = Date.now();
        resolve(value);
      };
      const wake = () => done(true), hungUp = () => done(false);
      const timer = setTimeout(() => done(false), seconds * 1000);
      this.waiters.add(wake);
      signal?.addEventListener('abort', hungUp);
    });
  }

  leave() {
    this.driver?.stop();
    this.status = 'gone';
    this.wakeAll();
  }
}
