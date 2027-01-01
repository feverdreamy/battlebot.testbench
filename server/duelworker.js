// The thread of a fight that is driven live. Unlike fightworker.js it keeps the fight open: it is given a stretch of it at a
// time, with a program for each machine, and answers how that went. In between it stands still, or tries a program out on paper.
//
// A watch fault first goes back to the last good moment in this thread (duel-recovery.js).
// Only if that fails does again() rebuild the fight up to the bell of the broken round.
import { parentPort, workerData } from 'node:worker_threads';
import { worked } from '../core/cad-prelude.js';
import { initDrive, syntax } from '../sim/drive/brain.js';
import { paper } from '../sim/drive/paper.js';
import { seats } from '../sim/drive/seat.js';
import { Watch } from '../sim/drive/watch.js';
import { learnCalmly, learnWays, textOf } from '../sim/mech/learn.js';
import { mayThink } from '../sim/mech/rise.js';
import { pack, unpack } from './baked.js';
import { loadCore, loadSim } from './engine.js';
import { Spectator } from './past.js';
import { Ready } from './ready.js';
import { Story } from './story.js';
import { falling, tilts, LONGEST } from './falling.js';
import { Recovery } from './duel-recovery.js';

const TICK = 1 / 60, BREATH = 12;                       // ticks between two looks for messages: a fifth of a second of the fight
const LYING = 30;                                       // s. Whoever lies there is counted out after 22.5 at the latest (sim/judge.js, LAIN)
const KEPT = 4;                                         // machines that stay built, for the next round
const breathe = () => new Promise((r) => setImmediate(r));
const built = new Map(), ready = new Ready(workerData?.ready ?? null);
let core = null, sim = null, fight = null, rehearsing = null, doing = null, leaving = false;
const still = () => { if (leaving) throw new Error(LEFT); }, LEFT = 'Nobody wants it any more.';

/** Where machines come from. A test may put its own here, because a mech takes minutes to compile on a full computer. */
export const shop = {
  // twin: a machine that fights a copy of itself needs a second one
  compile(design, { limits } = {}, twin = '') {
    const key = `${twin}${JSON.stringify(limits ?? null)}${textOf(design)}`, robot = built.get(key) ?? ready.robot(design, limits, { core, sim, learn: (r) => learnWays(r, { seconds: 0 }) });       // read from the disk, or put together and written there (ready.js), with what it knows of getting up
    if (design.mech?.ways && !robot.learned) { robot.design.mech.ways = design.mech.ways; robot.ways = undefined; }
    learnWays(robot, { seconds: 0 });                   // how it gets up: what it brings along (server/app.js, practise)
    built.delete(key); built.set(key, robot);
    if (built.size > KEPT) built.delete(built.keys().next().value);
    return robot;
  },
};

async function load() { core ??= await loadCore(); sim ??= await loadSim(); await initDrive(); }
// Who has never practised getting up does it now. The thread stays heard meanwhile
const practised = async (robot) => { await learnCalmly(robot, { breathe: () => { parentPort.postMessage({ beat: true }); return breathe(); } }); return robot; };
const both = async (a, b, options, told = () => {}) => {
  const one = textOf(a) === textOf(b) ? 'twin ' : '', next = async (n) => { told(n); await breathe(); still(); };          // two large mechs take minutes, and somebody waits in front of the box
  await next(0); const first = await practised(shop.compile(a, options));
  await next(1); const second = await practised(shop.compile(b, options, one));
  await next(2); return [first, second];
};
const say = (l, t) => parentPort.postMessage({ line: JSON.stringify(l), k: l.k, t, ...(fight && { mind: mind() }) });
// What a small mech goes through in its head before it gets up (sim/mech/rise.js) takes this thread time and the fight none. spent: s of its box until now, took: s by the clock, left: s of
// its box that one more thought of each may take
const ofBoth = (f) => fight.bout.machines.reduce((sum, { mech }) => sum + f(mech?.mech ?? mech), 0);              // the helm has the mech in it, which is the one that thinks
const heads = () => ofBoth((mech) => mech?.thought ?? 0);
const mind = () => ({ spent: heads(), took: fight.took, left: ofBoth((mech) => (mech?.alive ? mayThink(mech) : 0)) });

/** A fight from its first moment. from: s of the tape that are known already and are not written again. */
function begin({ id, robots, options, seed, from = 0 }) {
  let bout = null, quiet = from > 0;
  const written = { events: 0 };
  const seen = new Spectator(() => bout?.machines ?? []), { rounds = null, ...rules } = options;
  const line = (l) => {
    if (l.k === 'chunk') written.events += l.events.length;
    seen.hear(l);
    if (l.k === 'end') quiet = false;
    if (quiet || (l.k === 'head' && fight)) return;     // the head of a fight is written once, however often a round of it is fought
    if (l.k === 'head') l.rounds = rounds && { ...rounds, counts: true };              // { n, seconds, rest }: by this the page knows that it is driven live. counts: every breath between two rounds ends with an event 'corner'
    say(l, bout?.time ?? 0);
  };
  bout = new sim.Bout({ ...rules, id, robots, seed, brains: [null, null], emit: line });
  let watch = null;
  const pilots = seats(bout, { seed, note: (e) => bout.event({ t: bout.time, ...e, ...(e.e === 'limb' ? watch?.whoStruck(e.side) : {}) }) });
  const story = new Story(bout), told = bout.onEvent;
  watch = new Watch(bout, pilots);
  bout.onEvent = (e) => { told(e); watch.hear(e); };
  for (const seat of pilots) seat.start(null, 0);
  bout.simulate(TICK);                                  // so that both know where they stand
  const live = { id, robots, options, seed, bout, seats: pilots, seen, story, watch, written,
    programs: [null, null], trace: [], took: 0, past: fight?.past ?? [], loud: () => { quiet = false; }, quiet: () => quiet };
  live.recovery = new Recovery(live);
  return live;
}

const over = () => !!fight.bout.judge.over || !!fight.bout.watch.broken;

/** One tick of the fight. An error nobody expected is ours, like everything the engine finds wrong with itself. */
function tick() {
  const { bout, watch } = fight, before = heads(), from = performance.now();
  try { bout.simulate(TICK, over); } catch (error) { console.error(error); bout.watch.tell(`an error in the game: ${String(error?.message ?? error).slice(0, 160)}`); }
  if (heads() > before) fight.took += (performance.now() - from) / 1000;
  if (!bout.watch.broken) watch.look();
}

async function run(to, { marks = [], trace = false, start = false } = {}) {
  const { bout, watch, recovery } = fight, due = [...marks].sort((x, y) => x - y);
  const from = bout.time;
  for (let k = 0; bout.time < to - TICK / 2 && !over(); k++) {
    if (fight.quiet()) {
      // A later whole-round retry must still honour cuts in the rounds that counted.
      while (fight.cuts?.length && fight.cuts[0].to <= bout.time + 1e-6) recovery.replay(fight.cuts.shift());
    }
    recovery.save(start && k === 0);
    tick();
    if (bout.watch.broken) {
      if (fight.quiet() || !await recovery.resume(
        (cut) => parentPort.postMessage({ recovery: cut }),
        async () => { parentPort.postMessage({ beat: true }); await breathe(); still(); },
      )) break;
      k = Math.round((bout.time - from) / TICK) - 1;
      continue;
    }
    if (trace && k % 30 === 0) fight.trace.push([0, 1].map((i) => watch.situation(i).facts));
    while (due.length && bout.time >= due[0] - 1e-6) parentPort.postMessage({ mark: due.shift(), ...state(), reports: [0, 1].map((i) => watch.report(i)) });
    if (k % BREATH === 0) { if (fight.quiet()) parentPort.postMessage({ beat: true }); await breathe(); still(); }       // a quiet minute is no arena that got stuck
  }
}

/** Both are given their programs and drive to `to`. */
function hand({ to, bell, programs, notes = [] }) {
  const { bout, seats: both_, watch } = fight;
  watch.clear(bell);
  for (const note of notes) bout.event({ t: bout.time, ...note });
  both_.forEach((seat, i) => { fight.programs[i] = programs[i] ?? fight.programs[i]; seat.start(fight.programs[i], to); });
}

/**
 * The bell between two rounds: hands off, what turns runs down, and both come to rest where they are. The bell saves no mech that is down: the referee counts on until it stands or is
 * out, and only then the breath is over (event 'corner').
 */
async function rest(seconds) {
  const { bout } = fight, to = bout.time + seconds;
  bout.event({ t: bout.time, e: 'rest' });
  for (const seat of fight.seats) seat.start(null, 0);
  const step = BREATH * TICK;
  // Save the hands-off state even for a rest shorter than one breath.
  if (!fight.quiet()) fight.recovery.save(true);
  await run(to - step);
  let was = tilts(bout.machines);
  await run(to);
  for (let now = tilts(bout.machines); !over() && bout.time < to + LONGEST && falling(was, now, step); now = tilts(bout.machines)) { was = now; await run(bout.time + step); }        // nobody hangs in the middle of a fall for a whole corner
  await countOn();
  if (!over()) bout.event({ t: bout.time, e: 'corner' });
  bout.tape?.flush();                                   // the page has the round to its last frame
}

async function countOn() {
  const { bout } = fight, to = bout.time + LYING;
  if (bout.judge.counting && !over()) {
    bout.event({ t: bout.time, e: 'ref', on: true, say: 'The bell saves nobody who is down. The referee counts on.' });
    if (!fight.quiet()) fight.recovery.save(true);
  }
  while (bout.judge.counting && !over() && bout.time < to) await run(bout.time + BREATH * TICK);
}

const unseeded = ({ seed, ...options }) => options;
const free = (f) => {
  f?.recovery?.close();
  for (const seat of f?.seats ?? []) seat.dispose();
  try { f?.bout.free(); } catch (error) { if (!f.bout.watch.broken) throw error; }
};

export const DOES = {
  /** A machine that has just been handed in is put together before anybody asks for it. */
  async ready({ design, limits }) { await load(); sim.putTogether(await practised(shop.compile(design, { limits })), limits ?? undefined); return true; },

  /** Both together before their fight: the first line of the tape they would have, as text, for the page that sets up its box (as in fightworker.js). */
  async stand({ a, b, options }) {
    await load();
    const robots = await both(a, b, options);
    let head = null;
    new sim.Bout({ ...options, id: 'stand', robots, seed: 1, brains: [null, null], emit: (l) => { if (l.k === 'head') head = JSON.stringify(l); } }).free();
    return head;
  },

  async open({ id, a, b, options: { seed = 1, ...options } }) {
    await load();
    free(fight); fight = null;
    fight = begin({ id, robots: await both(a, b, options, (stands) => parentPort.postMessage({ stands })), options, seed });
    fight.bout.tape?.flush();                           // the page has both before the first program is written: that is when they come in
    return { ...state(), sheets: fight.seats.map((s) => s.helm.sheet()), limbs: fight.seats.map((s) => Object.keys(s.whole.limbs)) };
  },

  /** The fight that is on is put down in the middle of it, and the thread is free for the next one. */
  async leave() {
    leaving = true;
    await doing?.catch(() => {});
    leaving = false;
    free(fight); fight = null;
    return true;
  },

  // programs: for each side the code, or null: the one it had runs once more. marks: [s] at which the others are told how it stands
  async stretch({ to, bell, programs, notes = [], marks = [], last = false, final = false, pause = 0 }) {
    const from = fight.bout.time, wall = performance.now(), work = worked(), { took } = fight;
    if (!fight.bout.watch.broken) {
      fight.past.push({ to, bell, programs, notes, last, pause, elsewhere: fight.elsewhere });              // elsewhere: this is where a round was begun again, and how
      fight.elsewhere = null;
      hand({ to, bell, programs, notes });
      await run(to, { marks, trace: true, start: true });
      // Keep the last count inside the retry boundary too.
      if (final && fight.bout.judge.counting && !over()) {
        fight.bout.event({ t: fight.bout.time, e: 'rest' });
        for (const seat of fight.seats) seat.start(null, 0);
        await countOn();
      }
    }
    const { watch, bout } = fight, s = (performance.now() - wall) / 1000;
    return { ...state(), from, reports: [0, 1].map((i) => watch.report(i)), rounded: last ? [0, 1].map((i) => watch.rounded(i)) : null, numbers: [0, 1].map((i) => watch.numbers(i)), trace: fight.trace.splice(0), pace: { fight: bout.time - from, wall: s, thought: fight.took - took, work: (worked() - work) / 1000 } };
  },

  async rest({ seconds }) {
    if (fight.past.length) fight.past.at(-1).pause = seconds;
    await rest(seconds);
    return { ...state(), boundary: { first: fight.bout.tape?.start, keptEvents: fight.written.events } };
  },

  /** The round that began at `bell` is void. Everything before it once more, without a word, then it stands where it stood when that bell rang. */
  async again({ bell, seed, start = null }) {
    if (start) {                                        // the thread that had it is gone: this one builds both first
      await load();
      fight = { id: start.id, robots: await both(start.a, start.b, start.options), options: unseeded(start.options), seed: start.seed, past: start.past, seats: [], bout: { watch: {}, free() {} } };
    }
    const { id, robots, options, past, bout: { watch: { broken } } } = fight, wall = performance.now(), before = past.filter((s) => s.bell < bell - 1e-6);
    free(fight);
    past.length = 0; past.push(...before);
    fight = begin({ id, robots, options, seed: before.length ? fight.seed : seed, from: bell });
    if (before.length) fight.bout.tape?.flush();
    for (const s of before) {
      if (s.elsewhere) for (const seat of fight.seats) seat.elsewhere(s.elsewhere);
      fight.cuts = [...(s.cuts ?? [])];
      hand(s);
      await run(s.to);
      if (s.pause) await rest(s.pause);
    }
    fight.trace.length = 0;
    fight.loud();
    if (before.length) { for (const seat of fight.seats) seat.elsewhere(seed); fight.elsewhere = seed; }
    return { ...state(), why: broken?.why ?? null, took: (performance.now() - wall) / 1000 };
  },

  // Use the same language as submit. Parsing runs no pilot instructions.
  readable({ code }) { return { mistake: syntax(code) }; },

  // Once through, for whoever has just handed it in
  async paper({ side, code, at, seconds }) { return { mistake: paper({ seats: fight.seats, side, code, at, seconds }) }; },

  where() { return fight.bout.machines.map((m) => ({ x: m.frame.com[0], y: m.frame.com[1], heading: m.heading() })); },
  /** Both machines as they were built, for the thread that rehearses: it need not compile them again. */
  pack() { return fight.robots.map((robot) => pack(sim.forAnother(robot))); },

  // A private copy of the moment: where both stand, whole, for a few seconds. In a thread of its own
  async rehearse({ id, packed, options, side, codes, at, seconds }) {
    await load();
    if (rehearsing?.id !== id) rehearsing = { id, robots: packed.map((p) => sim.arrived(unpack(p, core.wasm()))) };
    const { robots } = rehearsing, bout = new sim.Bout({ ...options, robots, brains: [null, null], places: at, seconds, tape: false, id: 'rehearsal' }), pilots = seats(bout, { seed: 1 }), watch = new Watch(bout, pilots);
    bout.onEvent = (e) => watch.hear(e);
    try {
      pilots.forEach((seat, i) => seat.start(codes[i], seconds));
      while (bout.time < seconds && !bout.judge.over && !bout.watch.broken && !pilots[side].fell) { bout.simulate(TICK); watch.look(); }
      return { text: bout.watch.broken ? `The game itself broke in it after ${bout.time.toFixed(1)} s (${bout.watch.broken.why}). That says nothing about your program.` : watch.report(side) };
    } finally { free({ bout, seats: pilots }); }
  },

  /** voided: rounds that did not count, as sim/index.js puts them into a result. nobody: it is no contest. */
  async end({ voided = [], nobody = false } = {}) {
    const { robots, bout, story, seen } = fight;
    if (!nobody && bout.judge.counting && !over()) {     // the last bell saves nobody either
      bout.event({ t: bout.time, e: 'rest' });
      for (const seat of fight.seats) seat.start(null, 0);
      await countOn();
    }
    if (nobody && !bout.watch.broken) bout.watch.tell(voided.at(-1)?.why ?? 'the game broke');
    const result = bout.close(), told = story.told(robots.map((r) => r.name));
    const cuts = fight.past.flatMap((s) => s.cuts ?? []);
    if (cuts.length) result.recovered = cuts;
    if (voided.length) result.voided = voided;
    if (result.how === 'no contest') { bout.tape?.flush(); say({ k: 'end', t: Number(bout.time.toFixed(4)), result }, bout.time); }
    const facts = seen.facts();
    facts?.sides.forEach((side, i) => { if (told.missed[i]?.length) side.missed = told.missed[i]; });
    const { seed } = fight;
    free(fight);
    fight = null;
    return { result, story: told, facts, seed };
  },
};

// where every link is, for the picture over the shoulder: as server/story.js keeps its moments
const posesOf = (machine) => machine.links.map((link) => (link.spin ? link.spin.angle : [...link.body.pos, ...link.body.quat]));
const state = () => {
  const { bout, watch } = fight, { broken } = bout.watch;
  return { t: bout.time, past: fight.past, seed: fight.seed, over: bout.judge.over ?? null, broken: broken ? { t: broken.t, why: broken.why } : null, both: [0, 1].map((i) => watch.situation(i)), poses: bout.machines.map(posesOf), at: DOES.where() };
};

parentPort?.on('message', async ({ n, act, ...data }) => {
  try {
    const did = DOES[act](data);
    if (['open', 'stretch', 'rest', 'again'].includes(act)) doing = did;
    parentPort.postMessage({ n, did: await did });
  } catch (error) { if (error?.message !== LEFT) console.error(error); parentPort.postMessage({ n, error: error?.message ?? String(error) }); }
});
