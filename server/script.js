// `script`: the agent's own JavaScript with the whole workshop as functions. It runs in QuickJS inside a worker thread,
// so it can reach the workshop and nothing else. Every change it makes is reported in order, for the audience.
import { getQuickJS } from 'quickjs-emscripten';
import { change as tidyChange, names, unfenced } from './tidy.js';
import { alreadyGone, changeOf, goneWith } from './change.js';
import { handwork } from './handwork.js';
import { ownComponent, thickened } from './making.js';
import { measure } from './measure.js';
import { Dice, choose, inARow } from './partners.js';
import { worked } from '../core/cad-prelude.js';
import { PROGRAM } from './util.js';

const SECONDS = PROGRAM.itself, TESTING = PROGRAM.tests;      // of computing: a full computer costs a program nothing
const MEMORY = 96 * 1024 * 1024;
const LOG_LINES = 200;

// What the agent's program sees. ask(name, …) crosses over to the functions in workshop() below.
const PRELUDE = `
const ask = (() => {
  const cross = __ask; delete globalThis.__ask;
  return (name, ...args) => {
    const answer = JSON.parse(cross(name, JSON.stringify(args)));
    if (answer.error !== undefined) throw new Error(answer.error);
    return answer.value;
  };
})();
const text = (v) => typeof v === 'string' ? v : v instanceof Error ? v.message : JSON.stringify(v);
const PI = Math.PI, rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
const range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from);
const rand = (seed = 1) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const log = (...v) => { ask('log', v.map(text).join(' ')); };
const console = { log, warn: log, error: log, info: log };
const fabricate = (id, spec) => typeof id === 'string' ? ask('fabricate', { ...spec, id }) : ask('fabricate', id);
const craft = (id, steps, more) => typeof id !== 'string' ? ask('craft', id)
  : Array.isArray(steps?.do ?? steps?.steps) ? ask('craft', { ...steps, ...more, id }) : ask('craft', { ...more, id, do: steps });
const assemble = (change) => ask('assemble', Array.isArray(change) ? { items: change } : change);
const wire = (wires) => ask('wire', Array.isArray(wires) || (wires && wires.from) ? { wires: [wires].flat() } : wires);
const driver = (settings) => ask('assemble', { driver: typeof settings === 'string' ? { mode: 'code', code: settings } : settings });
const remove = (...ids) => ask('remove', ids.flat());
const measure = (a, b) => ask('measure', a, b);
const robot = () => ask('robot');
const problems = () => ask('problems');
const describe = () => ask('describe');
const circuit = () => ask('circuit');
const design = (whole) => ask('design', whole ?? null);
const shop = (query) => ask('shop', query ?? {});
const material = (id) => ask('material', id);
const component = (id) => ask('component', id);
const components = (kind) => ask('components', kind ?? null);
const save = () => ask('save');
const restore = (mark) => ask('restore', mark ?? null);
const tryout = (work) => { const mark = ask('quiet', true); try { return work(); } finally { ask('restore', mark); ask('quiet', false); } };
const test = (what, options) => what && typeof what === 'object' ? ask('test', what.what, what) : ask('test', what, options ?? {});
`;

// Runs `code`. show(change, design, mass) is called for every change as it happens. partners: see partners.js. shut: why nothing is tested any more, or nothing
export async function runScript({ core, bench, compile, limits = null, design, code, show, partners = [], shut = '' }) {
  const quick = await getQuickJS();
  const shopFloor = workshop({ core, bench, compile, limits, design, show, partners, shut });
  const started = Date.now(), from = worked(), late = () => worked() - from - shopFloor.tested > SECONDS * 1000;
  const runtime = quick.newRuntime();
  runtime.setMemoryLimit(MEMORY);
  runtime.setMaxStackSize(1024 * 1024);
  runtime.setInterruptHandler(late);
  const vm = runtime.newContext();
  const out = { design, logs: shopFloor.logs, error: null, value: null, changes: 0, seconds: 0 };
  try {
    const cross = vm.newFunction('__ask', (nameHandle, argsHandle) => {
      const answer = shopFloor.answer(vm.getString(nameHandle), vm.getString(argsHandle), late);
      return vm.newString(answer);
    });
    vm.setProp(vm.global, '__ask', cross);
    cross.dispose();
    run(vm, PRELUDE, 'workshop.js');
    out.value = run(vm, wrapped(unfenced(code)), 'script.js');
  } catch (error) {
    out.error = late() ? `It was still running after ${SECONDS} seconds and was stopped.` : error.message;
  } finally {
    // a program stopped half way can leave handles behind, which makes disposing complain; the memory goes with the module
    try { vm.dispose(); runtime.dispose(); } catch { /* nothing to do */ }
  }
  out.design = shopFloor.design;
  out.changes = shopFloor.changes;
  out.tests = shopFloor.tests;
  out.seconds = (Date.now() - started) / 1000;
  return out;
}

// Lets the program use `return` at the top, without moving its line numbers
const wrapped = (code) => `(function () { ${code}\n})()`;

function run(vm, code, file) {
  const result = vm.evalCode(code, file);
  if (result.error) {
    const thrown = vm.dump(result.error);
    result.error.dispose();
    throw new Error(readable(thrown, file));
  }
  const value = vm.dump(result.value);
  result.value.dispose();
  return value;
}

function readable(thrown, file) {
  if (!thrown || typeof thrown !== 'object') return String(thrown);
  const line = new RegExp(`${file.replace('.', '\\.')}:(\\d+)`).exec(thrown.stack ?? '')?.[1];
  const what = thrown.name && thrown.name !== 'Error' ? `${thrown.name}: ${thrown.message}` : thrown.message;
  return line ? `Line ${line}: ${what}` : what;
}

function workshop({ core, bench, compile, limits, design, show, partners, shut }) {
  let quiet = 0;
  const marks = [], gone = new Map(), heard = new Set();
  const dice = new Dice();
  const self = { design, changes: 0, logs: [], tests: 0, tested: 0 };       // tested: ms spent on tests

  // What the workshop has to say about a change. In a loop once is enough.
  const remark = (said) => {
    for (const line of said) {
      if (!heard.has(line)) DO.log(line);
      heard.add(line);
    }
  };

  const put = (change, step = null) => {
    const { design: next, said } = core.edit(self.design, change);
    const what = changeOf(self.design, next);
    goneWith(self.design, next, gone);
    self.design = next;
    self.changes++;
    if (!quiet) show(step ? { ...what, step } : what, next);
    return said;
  };

  // `step`: the step of handwork it was, for the audience
  const make = (given, step) => {
    const parts = given?.parts ?? { [needId(given?.id, 'fabricate')]: without(given, 'id') };
    const change = tidyChange({ parts });
    for (const [id, spec] of Object.entries(change.parts)) change.parts[id] = thickened(self.design, id, spec);
    const made = {};
    for (const [id, spec] of Object.entries(change.parts)) {
      const tried = core.edit(self.design, { parts: { [id]: spec } }).design; // says what is wrong with the material and so on
      const result = core.fabricate({ ...tried.parts[id], id, materials: tried.materials, parts: tried.parts });
      if (!result.ok) throw new Error(`${id} could not be made: ${result.error}`);
      const { mesh, solid, ...numbers } = result;
      made[id] = numbers;
    }
    put(change, step);
    return given?.parts ? made : Object.values(made)[0];
  };

  const DO = {
    log(line) {
      if (self.logs.length < LOG_LINES) self.logs.push(String(line).slice(0, 2000));
      else if (self.logs.length === LOG_LINES) self.logs.push('(the rest of the log was left out)');
    },

    fabricate: (given) => make(given),

    craft(given) {
      const id = needId(given?.id, 'craft');
      const before = self.design.parts[id] ?? {};
      const steps = (before.steps ?? []).slice(0, given.undo ? -Number(given.undo) : undefined);
      const adding = [given.do ?? given.steps ?? []].flat();
      const all = [...steps, ...adding];
      return make({ ...without(given, 'do', 'undo', 'steps'), id, steps: all }, handwork(adding.at(-1)));
    },

    assemble(given) {
      remark(put(tidyChange(given)));
      return brief(compile(self.design));
    },

    wire(given) {
      remark(put(tidyChange(given)));
      return true;
    },

    remove(ids) {
      const off = alreadyGone(self.design, gone, names(ids));
      if (off.ids.length) remark(put({ remove: off.ids }));
      return true;
    },

    measure: (a, b) => measure(compile(self.design), a, b, core).numbers,
    robot: () => whole(compile(self.design)),
    problems: () => compile(self.design).problems,
    describe: () => core.describe(compile(self.design), { full: true }),
    circuit: () => circuitOf(compile(self.design)),

    // A whole document in place of the one on the bench. Half of one, or the words of the design tool ({ back: 1 }), would leave an empty bench without a word
    design(given) {
      if (given === undefined || given === null) return self.design;
      if (typeof given !== 'object' || !['items', 'parts', 'links'].some((k) => given[k] && typeof given[k] === 'object')) {
        throw new Error('design(document) puts a whole machine in place of the one on your bench, and there are no items, parts or links in that, so nothing was changed. design() reads yours, assemble({ name: "…" }) names it, save() and restore() go back within this program, the tool design {"back": 1} goes back afterwards.');
      }
      put({ design: given });
      return self.design;
    },

    shop: (query) => core.shop({ limits: limits ?? core.limitsOf(self.design), ...(typeof query === 'string' ? { search: query } : query) }),
    material: (id) => core.MATERIALS[id] ?? self.design.materials?.[id] ?? missing('material', id),
    component: (id) => ownComponent(core, self.design, id) ?? core.COMPONENTS[id] ?? missing('component', id),
    components: (kind) => Object.values(core.COMPONENTS).filter((c) => !kind || c.kind === kind),

    save() {
      marks.push(self.design);
      return marks.length - 1;
    },

    restore(mark) {
      const to = marks[mark ?? marks.length - 1];
      if (!to) throw new Error('There is nothing saved to go back to. Call save() first.');
      if (to === self.design) return true;
      self.design = to;
      self.changes++;
      if (!quiet) show({ kind: 'all', ids: [], say: 'went back to an earlier version' }, to);
      return true;
    },

    quiet(on) {
      quiet += on ? 1 : -1;
      return on ? DO.save() : null;
    },

    // against: a design, or what the test tool takes: an id, a name, 'itself', nothing for a house robot
    test(what, options) {
      if (shut) throw new Error(shut);
      if (self.tested > TESTING * 1000) throw new Error(`The tests of this program have taken ${TESTING} seconds, that is all it gets. Test fewer versions, or for a shorter time with {seconds}.`);
      const { against, what: _, ...rest } = options, began = worked();
      const partner = against && typeof against === 'object' ? { name: against.name, design: against } : choose(partners, against, what, self.design);
      if (what === 'spar') rest.seed ??= dice.next(self.design, partner.name, inARow(rest.repeat));
      try {
        const result = bench(self.design, what, { ...rest, against: partner?.design });
        return { ok: result.ok, against: partner?.name ?? null, seed: rest.seed, text: result.text, numbers: result.numbers };
      } finally {
        self.tests++;
        self.tested += worked() - began;
      }
    },
  };

  self.answer = (name, json, late) => {
    try {
      if (late()) throw new Error(`Time is up (${SECONDS} s).`);
      const value = DO[name](...JSON.parse(json));
      return JSON.stringify({ value: value ?? null });
    } catch (error) {
      if (/unreachable|memory access|out of bounds/.test(error.message)) throw error; // the CAD kernel itself has fallen over
      return JSON.stringify({ error: error.message });
    }
  };
  return self;
}

const without = (object, ...keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

function needId(id, name) {
  if (typeof id === 'string' && id) return id;
  throw new Error(`${name}() needs an id for the part first, for example ${name}('blade', …).`);
}

function missing(what, id) {
  throw new Error(`There is no ${what} called "${id}" in the store.`);
}

const brief = (robot) => ({ mass: robot.mass, price: robot.price, size: robot.size, com: robot.com, ok: robot.ok, problems: robot.problems });

function circuitOf(robot) {
  const { volts, Ah, Wh, R, maxA, wires, feeds } = robot.circuit ?? {};
  const id = (index) => robot.items[index]?.id ?? null;
  return {
    volts, Ah, Wh, R, maxA,
    wires: (wires ?? []).map((w) => ({ id: w.id, length: w.length, ohm: w.ohm, amps: w.amps, mass: w.mass, ok: w.ok })),
    feeds: Object.fromEntries(Object.entries(feeds ?? {}).map(([index, feed]) => [id(index), {
      esc: typeof feed.esc === 'number' ? id(feed.esc) : feed.esc ?? null, power: (feed.power ?? []).map((w) => wires[w]?.id), signal: (feed.signal ?? []).map((w) => wires[w]?.id), channel: feed.channel ?? null,
    }])),
  };
}

function whole(robot) {
  return {
    ...brief(robot), name: robot.name, class: robot.class, min: robot.min, max: robot.max,
    items: robot.items.map((item) => ({ id: item.id, use: item.use, kind: item.kind, link: robot.links[item.link]?.id, material: item.material, mass: item.mass, com: item.com, ...boxOf(item) })),
    links: robot.links.map((link) => ({
      id: link.id, type: link.type, mass: link.mass, axisInertia: link.axisInertia, radius: link.radius, topRpm: link.topRpm, tipSpeed: link.tipSpeed, energy: link.energy, imbalance: link.imbalance,
    })),
    drives: (robot.drives ?? []).map((d) => ({ id: d.id, type: d.type, ratio: d.ratio, eff: d.eff, slipNm: d.slipNm, breakNm: d.breakNm })),
    // what holds it together, the weakest first
    joints: robot.joints.map((j) => ({
      a: robot.items[j.a]?.id ?? null, b: robot.items[j.b]?.id ?? null, type: j.type, n: j.n ?? null, size: j.size ?? null, grade: j.grade ?? null, shearN: Math.round(j.shearN), tensileN: Math.round(j.tensileN), weakest: j.weakest,
    })).sort((p, q) => Math.min(p.shearN, p.tensileN) - Math.min(q.shearN, q.tensileN)),
  };
}

function boxOf(item) {
  const v = item.mesh?.v;
  if (!v?.length) return { min: null, max: null };
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i++) {
    const k = i % 3;
    if (v[i] < min[k]) min[k] = v[i];
    if (v[i] > max[k]) max[k] = v[i];
  }
  return { min, max };
}
