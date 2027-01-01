// The driver: what decides, 60 times a second, where a machine goes and what its weapons do.
//
// mode 'house' is the built-in pilot (pilot.js). mode 'code' runs the agent's own program in
// QuickJS, a small JavaScript engine compiled to WebAssembly: no files, no network, no clock, 16 MB
// of memory. The program may ask the house pilot to do a tick and change parts of the answer.
//
// Whatever the program does, the fight goes on: a program that throws, runs too long or eats its
// memory is stopped, the reason is kept in `error`, and the house pilot drives the rest.
//
// `mind` is what it thinks, for the people watching: [state, why, [[name, value], …]]. A program sets it with state() and
// watch() (library.js), the house pilot by what it does.
//
// Time is counted in work, not in milliseconds. The engine calls back every 10 000 loop turns and
// function calls, which is the same number on every computer and however busy it is, so the same
// seed gives the same fight. The clock is only looked at for calls that take ages in one go.

import nodeVm from 'node:vm';
import { newQuickJSWASMModule } from 'quickjs-emscripten';
import { worked } from '../core/cad-prelude.js';
import { LIBRARY } from './library.js';
import { Pilot } from './pilot.js';

const MEMORY = 16 * 1024 * 1024;
const STACK = 96 * 1024;
const CODE_MAX = 60000;

const POLL = 10000;              // loop turns and calls between two looks of the engine
const PER_TICK = 6;              // looks a tick is worth: about 1.5 ms of ordinary code
const SAVED = 480;               // the most a program can save up: 80 ticks' worth, some 100 ms
const START = 1200;              // looks for what stands outside tick(): tables, searches, plans
const SLOW_MS = 1500;            // one tick that takes this long was stuck in a single call
const CUT = 'ERR_SCRIPT_EXECUTION_TIMEOUT';
const HARD_MS = 12000;           // by the clock: the start of a program is cut off after this, if nothing else has stopped it

const MOST_LOGS = 200, LOG_LENGTH = 400;
const MOST_CURVES = 24, MOST_POINTS = 8000;

const spares = [];
let base = null;

/** Loads the engine. Safe to call twice. */
export async function initBrains() {
  base ??= await newQuickJSWASMModule();
  while (spares.length < 2) spares.push(await newQuickJSWASMModule());        // 16 MB each
}

// Every program gets a copy of the engine to itself, so one that breaks can be thrown away.
function takeEngine() {
  if (!base) throw new Error('initBrains() has not finished');
  const engine = spares.pop() ?? base;
  if (spares.length < 2) refill();
  return engine;
}

let refilling = null;
function refill() {
  refilling ??= newQuickJSWASMModule().then((q) => { spares.push(q); }, () => {}).finally(() => { refilling = null; });
}

// Node can break off anything at all after a time, WebAssembly included. Starting that clock costs
// a sixth of a millisecond, so only the start of a program is done under it. The script it runs is
// ours: it calls back the function we hand it, and the agent's code never comes near it.
const watch = { box: nodeVm.createContext({ f: null }), script: new nodeVm.Script('f()') };
function under(ms, f) {
  watch.box.f = f;
  try {
    return watch.script.runInContext(watch.box, { timeout: ms });
  } finally {
    watch.box.f = null;
  }
}

// ---------------------------------------------------------------------------------------------

export class Brain {
  /** options.code runs that program instead of the one in the design (for tests on the bench). seed: of the fight, for its Math.random(). */
  constructor(robot, side = 0, options = {}) {
    this.robot = robot;
    this.side = side;
    this.error = null;           // why the program was stopped, or null
    this.logs = [];
    this.records = new Map();    // name -> [[t, value], …], from record()
    this.pilot = new Pilot(robot);
    this.settings = houseSettings(robot.design?.driver);
    this.dice = (options.seed ?? 1) * 7919 + side;
    this.says = [];
    this.mind = ['', '', []];
    this.vm = null;
    const driver = robot.design?.driver ?? {};
    const code = options.code ?? (driver.mode === 'code' ? driver.code : null);
    if (typeof code === 'string' && code.trim()) this.start(code);
    else if (driver.mode === 'code' && options.code === undefined) this.log('driver.mode is "code" but there is no code: the house pilot drives.');
  }

  /** → { wheels, drive: [throttle, turn, strafe], set, fire, retract, says, giveUp } */
  tick(me, foe, arena, t) {
    this.now = { me, foe, arena, t, house: null };
    const own = this.vm ? this.runProgram() : null;
    const out = own ?? this.house({});
    if (!own) this.mind = [this.pilot.doing, this.pilot.because, []];
    out.says = this.says;
    this.says = [];
    return out;
  }

  dispose() {
    this.close(true);
    this.pilot = null;
  }

  // --- the house pilot -------------------------------------------------------------------------

  /** One tick of the house pilot. Asked twice in a tick, it answers with the settings of the last call. */
  house(settings) {
    const { me, foe, arena, t } = this.now;
    const merged = { ...this.settings, ...clean(settings) };
    const out = this.pilot.tick(me, foe, arena, t, merged);
    this.now.house = out;
    return { wheels: null, drive: out.drive, set: out.set, fire: new Set(out.fire), retract: new Set(out.retract), says: [] };
  }

  // --- the agent's program ---------------------------------------------------------------------

  start(code) {
    const text = bare(code);
    this.lines = text.split('\n');
    if (text.length > CODE_MAX) return this.stop(`The program is ${text.length} characters long, ${CODE_MAX} is the most.`);
    const big = /(?<![\w$.])\d[\da-fxob_]*n(?![\w$])/i.exec(text);
    if (big) return this.stop(`Line ${lineAt(text, big.index)}: whole numbers written with an n (${big[0]}) don't work here. Write them without it.`);
    for (let again = 0; ; again++) {
      try {
        this.open();
        this.bank = START;
        under(HARD_MS, () => this.load(text));
        this.bank = Math.max(this.bank, SAVED);
        return undefined;
      } catch (error) {
        // Cut off by the clock though it had hardly worked: the computer stood still, not the program. Once more from the beginning, with a fresh engine
        if (again < 3 && error?.code === CUT && worked() - this.from < SLOW_MS) { this.vm = null; this.logs = []; this.says = []; this.records.clear(); continue; }
        this.broken(error);
        return undefined;
      }
    }
  }

  open() {
    this.engine = takeEngine();
    this.runtime = this.engine.newRuntime();
    this.runtime.setMemoryLimit(MEMORY);
    this.runtime.setMaxStackSize(STACK);
    this.runtime.setInterruptHandler(() => this.look());
    this.vm = this.runtime.newContext();
    this.bank = START;
    this.startClock();
    this.give('__house', (h) => this.answerHouse(h));
    this.give('__say', (h) => { this.hear(this.vm.getString(h)); });
    this.give('__log', (h) => { this.log(this.vm.getString(h)); });
    this.give('__record', (name, value) => { this.record(this.vm.getString(name), this.vm.getNumber(value)); });
    this.prelude = this.must(this.vm.evalCode(PRELUDE, 'prelude.js'));
    this.runTick = this.vm.getProp(this.prelude, 'tick');
    const known = this.vm.newString(JSON.stringify(this.knownNames()));
    const begin = this.vm.getProp(this.prelude, 'begin');
    this.must(this.vm.callFunction(begin, this.vm.undefined, known)).dispose();
    begin.dispose();
    known.dispose();
  }

  // Names that set(), fire() and retract() may use, for telling the agent about a typing mistake.
  knownNames() {
    const { links = [], drives = [], items = [] } = this.robot;
    const plain = new Set(['part', 'bearing', 'shaft', 'collar', 'hub', 'wheel', 'pulley', 'belt', 'sprocket', 'chain', 'gear', 'mount']);
    return {
      links: links.slice(1).map((l) => l.id),
      drives: drives.map((d) => d.id),
      items: items.filter((i) => !plain.has(i.kind)).map((i) => i.id),
      looks: [...new Set((this.robot.looks ?? []).map((l) => l.of))],
      front: this.settings.front ?? 0, dice: this.dice,
    };
  }

  give(name, f) {
    const h = this.vm.newFunction(name, (...args) => {
      const before = performance.now();
      const out = f(...args);
      this.since += performance.now() - before;       // our time, not the program's
      return out;
    });
    this.vm.setProp(this.vm.global, name, h);
    h.dispose();
  }

  must(result) {
    if (!result.error) return result.value;
    const e = this.vm.dump(result.error);
    result.error.dispose();
    throw new Error(`prelude: ${e?.message ?? e}`);
  }

  startClock() {
    this.since = performance.now();
    this.from = worked();
  }

  // ms the program has been at it. On a busy computer this thread can stand still for a minute, and a fight must not end
  // otherwise because of that: so past the limit only the work done counts. A loop that never ends works all the time.
  get took() {
    const clock = performance.now() - this.since;
    return clock > SLOW_MS ? worked() - this.from : clock;
  }

  load(text) {
    this.startClock();
    const result = this.vm.evalCode(text, FILE);
    if (result.error) return this.stop(this.explain(result.error));
    result.value.dispose();
    // `const tick = …` at the top is not a property of the global object, so it is asked for by name.
    const found = this.vm.evalCode('typeof tick === "function" ? tick : undefined', 'prelude.js');
    if (found.error) { found.error.dispose(); return this.stop(NO_TICK); }
    if (this.vm.typeof(found.value) !== 'function') { found.value.dispose(); return this.stop(NO_TICK); }
    this.userTick = found.value;
    return undefined;
  }

  runProgram() {
    const { vm, now } = this;
    this.bank = Math.min(SAVED, this.bank + PER_TICK);
    this.startClock();
    try {
      const state = vm.newString(JSON.stringify({ me: now.me, foe: now.foe, arena: now.arena, t: now.t }, tidy));
      const result = vm.callFunction(this.runTick, vm.undefined, this.userTick, state);
      state.dispose();
      const { took } = this;
      if (result.error) return this.stop(this.explain(result.error));
      const text = vm.getString(result.value);
      result.value.dispose();
      if (took > SLOW_MS) return this.stop(`One tick took ${(took / 1000).toFixed(1)} s. ${BUDGET}`);
      const answer = JSON.parse(text);
      this.mind = answer.mind;
      // A program that never says what state it is in and lets the house pilot drive thinks what the pilot thinks.
      // One that never says it and drives by itself gives no words: nobody is to read "Start" for two minutes.
      const [said, why, values] = answer.mind;
      if (said === 'start' && !why) this.mind = this.now.house ? [this.pilot.doing, this.pilot.because, values] : ['', '', values];
      return this.read(answer);
    } catch (error) {
      return this.broken(error);
    }
  }

  // Called by the engine every 10 000 steps. Returning true breaks the program off.
  look() {
    this.bank -= 1;
    if (this.bank < 0) { this.late = 'work'; return true; }
    if (this.took > SLOW_MS) { this.late = 'clock'; return true; }
    return false;
  }

  answerHouse(handle) {
    let asked = {};
    try { asked = JSON.parse(this.vm.getString(handle)) ?? {}; } catch { /* house() without settings */ }
    const out = this.house(asked);
    const text = JSON.stringify({ drive: out.drive, set: out.set, fire: [...out.fire], retract: [...out.retract], doing: this.pilot.doing });
    return this.vm.newString(text);
  }

  read({ drive, set, fire, retract, up, shows }) {
    const out = {
      wheels: null,
      drive: [0, 1, 2].map((k) => (Number.isFinite(drive?.[k]) ? drive[k] : 0)),
      set: set ?? {}, fire: new Set(fire ?? []), retract: new Set(retract ?? []), says: [], shows: shows ?? [], giveUp: !!up,
    };
    this.passOn(out);
    return out;
  }

  // Orders go to links and drives. Somebody who says fire('ram') and means the part gets what it moves.
  passOn(out) {
    this.moved ??= movedBy(this.robot);
    for (const [orders, value] of [[out.fire, 1], [out.retract, 0]]) {
      for (const id of [...orders]) {
        for (const drive of this.moved.get(id) ?? []) orders.add(drive);
        if (this.robot.items?.some((i) => i.id === id && i.kind === 'valve')) out.set[id] ??= value;
      }
    }
    for (const [id, value] of Object.entries(out.set)) {
      for (const drive of this.moved.get(id) ?? []) if (this.gasDrives().has(drive)) out.set[drive] ??= value;
    }
  }

  gasDrives() {
    return this.gas ??= new Set((this.robot.drives ?? []).filter((d) => d.type === 'ram').map((d) => d.id));
  }

  // --- what the program tells the world --------------------------------------------------------

  hear(text) {
    if (this.says.length < 3) this.says.push(text.slice(0, 140));
  }

  log(text) {
    if (this.logs.length < MOST_LOGS) this.logs.push(text.slice(0, LOG_LENGTH));
    else if (this.logs.length === MOST_LOGS) this.logs.push(`(more than ${MOST_LOGS} lines: the rest is not kept)`);
  }

  record(name, value) {
    let curve = this.records.get(name);
    if (!curve) {
      if (this.records.size >= MOST_CURVES) return;
      this.records.set(name, curve = []);
    }
    if (curve.length < MOST_POINTS && Number.isFinite(value)) curve.push([this.now?.t ?? 0, value]);
  }

  // --- when it goes wrong ----------------------------------------------------------------------

  /** Ends the program. The house pilot drives from here on. */
  stop(reason) {
    this.error ??= reason;
    this.says.push(`My program stopped, the house pilot drives. ${this.error}`.slice(0, 140));
    this.close(!this.late);
    return null;
  }

  // The engine itself gave up, or was cut off in the middle: this copy can't be trusted any more.
  broken(error) {
    const message = String(error?.message ?? error);
    const cut = error?.code === CUT;
    this.late = 'clock';
    return this.stop(cut
      ? 'The program got stuck in a single call that never came back.'
      : /call stack/i.test(message) ? 'The program calls itself too deeply.' : `The program broke the engine it runs in (${message.split('\n')[0].slice(0, 120)}).`);
  }

  close(sound) {
    const { vm, runtime, engine } = this;
    this.vm = null;
    if (!vm || !sound) return;
    try {
      for (const handle of [this.userTick, this.runTick, this.prelude]) handle?.dispose();
      vm.dispose();
      runtime.dispose();
      if (engine !== base && spares.length < 2) spares.push(engine);
    } catch { /* something of the program is still held: let the garbage collector have the whole copy */ }
  }

  /** A sentence about an error: what, in which line, and what that line says. */
  explain(handle) {
    const e = this.vm.dump(handle);
    handle.dispose();
    if (this.late === 'work' || /^interrupted$/.test(e?.message ?? '')) {
      const line = lineOf(e);
      return `The program ran too long${line ? ` in line ${line}: ${this.quote(line)}` : ''}. ${BUDGET}`;
    }
    if (typeof e !== 'object' || e === null) return `The program threw ${JSON.stringify(e)}.`;
    if (/out of memory/.test(e.message)) return `The program ran out of memory: 16 MB is what there is.${this.where(e)}`;
    const said = `${e.name ?? 'Error'}: ${e.message ?? ''}`;
    return `${said}${this.where(e)}${this.hint(e)}`;
  }

  where(e) {
    const line = lineOf(e);
    return line ? ` (line ${line}: ${this.quote(line)})` : '';
  }

  quote(line) {
    const text = (this.lines[line - 1] ?? '').trim();
    return text.length > 90 ? `${text.slice(0, 87)}…` : text;
  }

  // Most mistakes are a wrong name. Say which names there are.
  hint(e) {
    const line = this.lines[(lineOf(e) ?? 0) - 1] ?? '';
    const known = this.knownNames();
    for (const [, who, kind, dotted, quoted] of line.matchAll(/\b(me|foe)\.(links|motors|sensors)(?:\.([\w$]+)|\[\s*['"`]([^'"`]+)['"`]\s*\])/g)) {
      const name = dotted ?? quoted;
      if (who === 'foe' && kind !== 'links' && this.now?.foe) return ` Nobody sees the ${kind} of the other one from outside. What you know of it: ${Object.keys(this.now.foe).join(', ')}.`;
      const list = Object.keys(this.now?.[who]?.[kind] ?? {});
      if (!list.length || list.includes(name)) continue;
      if (who === 'foe') return ` The opponent has no link "${name}": every robot has its own names. Look through Object.keys(foe.links).`;
      return ` ${who}.${kind} has no "${name}". There ${list.length === 1 ? 'is' : 'are'}: ${list.join(', ')}.`;
    }
    if (/\bfoe\s*[.[]/.test(line) && !this.now?.foe && /null/.test(e.message ?? '')) return ' foe is null when nothing else is in the box.';
    if (/ of (null|undefined)/.test(e.message ?? '')) {
      if (/\bthings\b/.test(line)) return ' things is empty while the camera finds nothing, and there is none while ok is false. sees(\'robot\') looks through it for you.';
      const looks = [...this.lines.join('\n').matchAll(/([\w$]+)\s*=\s*sees\(/g)].map(([, name]) => name);
      if (/\bsees\(/.test(line) || looks.some((name) => line.includes(`${name}.`))) return ' sees() is null while no camera finds one: ask for that first.';
    }
    const missing = /^'?([\w$]+)'? is not defined/.exec(e.message ?? '');
    if (missing) {
      const near = nearest(missing[1], [...API, ...known.links]);
      if (known.links.includes(missing[1])) return ` "${missing[1]}" is a link: write it as a string, '${missing[1]}'.`;
      return near ? ` Did you mean ${near}?` : '';
    }
    return '';
  }
}

const FILE = 'driver.js';
const API = ['drive', 'set', 'fire', 'retract', 'house', 'aim', 'chase', 'flee', 'say', 'log', 'record', 'clamp', 'wrap', 'state', 'inState', 'held', 'every',
  'pid', 'slew', 'watch', 'sees', 'giveUp', 'Math', 'me', 'foe', 'arena'];
const NO_TICK = 'The program has no function tick(me, foe, arena, t). It is called 60 times a second.';
const BUDGET = 'It has 1.5 ms per tick on average and can save up some 100 ms: spread long searches over many ticks.';

/** Id of a part -> ids of the drives it works, for parts that share their name with no link or drive. */
function movedBy({ links = [], drives = [], items = [] }) {
  const taken = new Set([...links.map((l) => l.id), ...drives.map((d) => d.id)]);
  const map = new Map();
  for (const drive of drives) {
    const id = items[drive.from]?.id;
    if (id && !taken.has(id)) map.set(id, [...(map.get(id) ?? []), drive.id]);
  }
  return map;
}

// Numbers with 15 digits only make the text longer.
const tidy = (key, value) => (typeof value === 'number' ? (Number.isFinite(value) ? Math.round(value * 1e5) / 1e5 : 0) : value);

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

function lineOf(e) {
  const found = /driver\.js:(\d+)/.exec(e?.stack ?? '');
  return found ? Number(found[1]) : (e?.fileName === FILE && e.lineNumber) || null;
}

/** The program without the ``` fence and the `export` that agents like to put round it. */
function bare(code) {
  let text = String(code).replace(/\r\n?/g, '\n');
  const open = /^\s*```[a-z]*\n?/i.exec(text);
  if (open) text = text.slice(open[0].length).replace(/```\s*$/, '');
  return text.replace(/^(\s*)export\s+(default\s+)?(?=(async\s+)?function|const|let|class)/gm, '$1');
}

function nearest(word, list) {
  let best = null, least = 0.4 * word.length + 0.5;
  for (const other of list) {
    const d = editDistance(word.toLowerCase(), other.toLowerCase());
    if (d < least) { least = d; best = other; }
  }
  return best;
}

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

// ---------------------------------------------------------------------------------------------
// Settings of the house pilot, as they stand in a design or are passed to house().

const STYLES = ['charge', 'circle', 'counter', 'hitrun'];

export function houseSettings(driver) {
  const { mode, code, ...rest } = driver ?? {};
  return clean(rest);
}

function clean(given) {
  const out = {};
  if (!given || typeof given !== 'object') return out;
  const number = (key, lo, hi) => {
    const v = Number(given[key]);
    if (given[key] !== undefined && given[key] !== null && Number.isFinite(v)) out[key] = Math.min(hi, Math.max(lo, v));
  };
  number('front', -3600, 3600);
  number('spinUp', 0, 1);
  number('fireAt', -1000, 5000);
  number('speed', 0, 1);
  if (STYLES.includes(given.style)) out.style = given.style;
  if (typeof given.reverse === 'boolean') out.reverse = given.reverse;
  if (typeof given.invert === 'boolean') out.invert = given.invert;
  if (Array.isArray(given.weapons)) out.weapons = given.weapons.map(String);
  else if (typeof given.weapons === 'string') out.weapons = [given.weapons];
  if (typeof given.right === 'string' && given.right) out.right = given.right;
  if (given.moves && typeof given.moves === 'object') out.moves = given.moves;
  return out;
}

// ---------------------------------------------------------------------------------------------
// What the program finds when it wakes up. Runs inside QuickJS, before the agent's code.
//
// The first part takes away the few built-in calls that could go on for hours without ever
// letting us look: searches through arrays that claim to be four billion long, a long text looked
// for in a long text, whole numbers without end, and code made from text.

const PRELUDE = `(() => {
  'use strict';
  const { stringify, parse } = JSON;
  const { house: __house, say: __say, log: __log, record: __record } =
    { house: globalThis.__house, say: globalThis.__say, log: globalThis.__log, record: globalThis.__record };
  for (const name of ['__house', '__say', '__log', '__record', 'eval', 'BigInt', 'BigInt64Array', 'BigUint64Array']) delete globalThis[name];
  for (const f of [function () {}, function* () {}, async function () {}, async function* () {}]) {
    Object.defineProperty(Object.getPrototypeOf(f), 'constructor', { value: undefined, writable: false, configurable: false });
  }
  delete globalThis.Function;
  delete DataView.prototype.getBigInt64;
  delete DataView.prototype.getBigUint64;

  const guard = (owner, name, check) => {
    const before = owner[name];
    if (typeof before !== 'function') return;
    const { apply } = Reflect;
    const after = { [name](...args) { check(this, args); return apply(before, this, args); } }[name];
    Object.defineProperty(owner, name, { value: after, writable: true, configurable: true, enumerable: false });
  };
  const tooLong = (list) => { if (list != null && list.length > 2e6) throw new RangeError('that list is ' + list.length + ' long, 2 million is the most'); };
  for (const name of Object.getOwnPropertyNames(Array.prototype)) {
    if (name === 'constructor' || name === 'length' || name === 'push' || name === 'pop' || name === 'at') continue;
    guard(Array.prototype, name, name === 'concat' ? (list, args) => { tooLong(list); args.forEach(tooLong); } : tooLong);
  }
  for (const name of ['indexOf', 'lastIndexOf', 'includes', 'split', 'replace', 'replaceAll']) {
    guard(String.prototype, name, (text, [what]) => {
      if (typeof what === 'string' && what.length > 200 && String(text).length * what.length > 2e7) throw new RangeError('those texts are too long to search');
    });
  }

  const outside = () => { throw new Error('this only works inside tick()'); };
  let out = null, known = { links: [], drives: [], items: [], front: 0 }, now = null;
  const told = new Set();
  const once = (key, text) => { if (!told.has(key)) { told.add(key); __log(text); } };
  const show = (x) => {
    if (typeof x === 'string') return x;
    if (typeof x === 'number') return Number.isInteger(x) ? String(x) : String(Math.round(x * 1000) / 1000);
    if (typeof x === 'function') return 'function ' + x.name;
    if (x instanceof Error) return x.name + ': ' + x.message;
    try { return stringify(x, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v) ?? String(x); } catch { return String(x); }
  };
  // The same seed is the same fight, so nobody in here learns what time it is outside: Date counts from the bell, and
  // Math.random() draws the same numbers again.
  const ms = () => Math.round((now?.t ?? 0) * 1000), Outside = Date;
  let dice = 0;
  globalThis.Date = new Proxy(Outside, { construct: (D, given, New) => Reflect.construct(D, given.length ? given : [ms()], New), apply: () => String(new Outside(ms())) });
  Outside.now = ms;
  Outside.prototype.constructor = Date;
  Math.random = () => {
    dice = dice + 0x6D2B79F5 | 0;
    let x = Math.imul(dice ^ dice >>> 15, 1 | dice);
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x;
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
  const clamp = (x, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, x));
  const wrap = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;

  const amount = (x, old, what) => {
    if (x === undefined || x === null) return old;
    const v = Number(x);
    if (Number.isFinite(v)) return clamp(v);
    once('drive ' + what, 'drive(): ' + what + ' is ' + show(x) + ', which is not a number. It counts as 0.');
    return 0;
  };
  function drive(throttle, turn, strafe) {
    const [a, b, c] = out.drive;
    out.drive = [amount(throttle, a, 'throttle'), amount(turn, b, 'turn'), amount(strafe, c, 'strafe')];
  }

  const real = (name) => known.links.includes(name) || known.drives.includes(name.split('.')[0]) || known.items.includes(name);
  const checkName = (f, id) => {
    const name = String(id);
    if (real(name)) return name;
    once(f + ' ' + name, f + '("' + name + '"): this robot has no link or drive of that name. Links: ' + known.links.join(', ') + '.');
    return name;
  };
  function set(id, value = 1) {
    if (known.looks?.includes(String(id)) && !real(String(id))) return dressUp(id, value);
    const name = checkName('set', id);
    const v = typeof value === 'boolean' ? Number(value) : Number(value);
    if (Number.isFinite(v)) out.set[name] = v;
    else once('set value ' + name, 'set("' + name + '", ' + show(value) + '): that is not a number, so it is left out.');
  }
  // Lamps, faces and screens that are only for show: show('eyes', 'angry'). show('eyes') puts it back
  function dressUp(id, value = null) {
    const name = String(id), looks = known.looks ?? [];
    if (!looks.includes(name)) return once('show ' + name, 'show("' + name + '"): this robot wears nothing of that name.' + (looks.length ? ' It wears ' + looks.join(', ') + '.' : ''));
    if (out.shows.length < 12) out.shows.push([name, typeof value === 'number' || value === null ? value : String(value).slice(0, 24)]);
  }
  function fire(id) { const name = checkName('fire', id); out.retract.delete(name); out.fire.add(name); }
  function retract(id) { const name = checkName('retract', id); out.fire.delete(name); out.retract.add(name); }

  // The house pilot does the tick. What it decided is the answer, so that parts of it can be used.
  function house(settings = {}) {
    const did = parse(__house(stringify(settings) ?? '{}'));
    out.drive = did.drive.slice();
    Object.assign(out.set, did.set);
    for (const id of did.fire) { out.retract.delete(id); out.fire.add(id); }
    for (const id of did.retract) { out.fire.delete(id); out.retract.add(id); }
    const answer = { throttle: did.drive[0], turn: did.drive[1], strafe: did.drive[2], set: did.set, fire: did.fire, retract: did.retract, doing: did.doing };
    ours.add(answer);
    return answer;
  }

  // Many expect that what tick returns is the order. Nothing reads it, so the machine would stand still without a word.
  const ours = new WeakSet();
  function sayUnread(answer) {
    if (typeof answer.then === 'function') { once('answer', 'tick() is async, and nothing waits for it. Orders after the first await never arrive: make it a plain function.'); return; }
    const calls = [];
    if (Array.isArray(answer)) { if (answer.length) calls.push('drive(' + answer.slice(0, 3).map(show).join(', ') + ')'); }
    else {
      const go = answer.throttle ?? answer.forward ?? answer.drive ?? answer.speed, turn = answer.turn ?? answer.steer;
      if (Array.isArray(go)) calls.push('drive(' + go.slice(0, 3).map(show).join(', ') + ')');
      else if (go !== undefined || turn !== undefined) calls.push('drive(' + show(go ?? 0) + ', ' + show(turn ?? 0) + ')');
      for (const [id, value] of Object.entries(answer.set ?? {}).slice(0, 2)) calls.push('set("' + id + '", ' + show(value) + ')');
    }
    once('answer', 'What tick() returns is not read: ' + show(answer).slice(0, 80) + ' does nothing. Give orders by calling drive(throttle, turn), set(id, value), fire(id)'
      + (calls.length ? ', here ' + calls.join('; ') : '') + '.');
  }

  // Turns until the front points at a bearing (degrees from the front, + = left). Leaves the throttle alone.
  function aim(deg) {
    const off = wrap(Number(deg) || 0);
    const rate = now.me.spin / 400;
    drive(undefined, clamp(off / 50 - 0.35 * rate));
  }
  // The way that is ahead for the business end: a machine with its weapon at the back goes backwards at you.
  const ahead = () => (Math.cos(now.me.front * Math.PI / 180) < -0.2 ? -1 : 1);
  function chase(speed = 1) {
    if (!now.foe) return;
    aim(now.foe.bearing);
    drive(ahead() * clamp(speed) * clamp(1.25 - Math.abs(now.foe.bearing) / 60, 0, 1));
  }
  function flee(speed = 1) {
    if (!now.foe) return;
    aim(now.foe.bearing);
    const blocked = now.arena.wall < 0.6 * Math.max(1, now.arena.half / 3.5) && Math.abs(now.arena.wallBearing) > 110;
    if (blocked) aim(now.foe.bearing > 0 ? now.foe.bearing - 80 : now.foe.bearing + 80);
    drive(ahead() * (blocked ? 1 : -1) * clamp(speed));
  }

  const say = (text) => __say(show(text));
  const log = (...things) => __log(things.map(show).join(' '));
  const record = (name, value) => {
    const v = Number(value);
    if (Number.isFinite(v)) __record(String(name).slice(0, 60), v);
    else once('record ' + name, 'record("' + name + '"): ' + show(value) + ' is not a number.');
  };
  const library = ${LIBRARY}({ here: () => now ?? outside(), once, show, clamp, wrap });
  const api = { ...library.api, drive, set, fire, retract, show: dressUp, house, aim, chase, flee, say, log, record, clamp, wrap, rad: (d) => d * Math.PI / 180, deg: (r) => r * 180 / Math.PI };
  for (const [name, value] of Object.entries(api)) Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: true });
  Object.defineProperty(globalThis, 'console', { value: { log, info: log, warn: log, error: log }, writable: true, configurable: true });
  out = { get drive() { return outside(); }, get set() { return outside(); }, get fire() { return outside(); }, get retract() { return outside(); }, get shows() { return outside(); } };

  return {
    begin(text) { known = parse(text); dice = known.dice; },
    tick(f, text) {
      const s = parse(text);
      now = s;
      out = { drive: [0, 0, 0], set: {}, fire: new Set(), retract: new Set(), shows: [] };
      const answer = f(s.me, s.foe, s.arena, s.t);
      if (typeof answer === 'object' && answer !== null && !ours.has(answer)) sayUnread(answer);
      return stringify({ drive: out.drive, set: out.set, fire: [...out.fire], retract: [...out.retract], shows: out.shows, ...library.tell() });
    },
  };
})()`;
