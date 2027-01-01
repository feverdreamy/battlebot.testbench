// The fight: two compiled robots in a box, 480 steps a second.
//
// A step goes like this:
//   drivers decide (60 times a second) → electrics and drivetrain turn that into torques →
//   teeth strike and wheels grip (contact.js) → gyroscopic effect → the engine solves joints and
//   collisions → hard knocks are read back → damage is dealt with → referee and tape.
//
// fight() runs a whole one. Bout is the same thing with the steps in your own hands: the test
// bench uses it with one robot, with things standing in the box, or with a driver of its own.

import { helmOf } from './mech/controls.js';
import { Yoke } from './mech/yoke.js';
import fs from 'node:fs';
import { Box, STEP, HZ, initPhysics, makeRandom, clamp, using } from './world.js';
import { Machine, frontOf } from './machine.js';
import { giveAlong, takeOver } from './made.js';
import { Contacts } from './contact.js';
import { Damage } from './damage.js';
import { Judge } from './judge.js';
import { Watch } from './watch.js';
import { asksToMove } from './pulse.js';
import { Sensors } from './sensors.js';
import { Tape, FPS, plainModel } from './tape.js';
import { Wardrobe } from './fun.js';
import { Glass } from './glass.js';
import { Eyes } from './eyes.js';
import { Minds } from './minds.js';
import { scaleOf } from './scale.js';
import { Press } from './press.js';
import { limitsOf, tipOf, classFor } from '../core/limits.js';
import * as geometry from '../core/geometry.js';

const BRAIN_EVERY = HZ / 60;
const FRAME_EVERY = HZ / FPS;
const GAUGE_EVERY = HZ / 10;
const COMB_EVERY = HZ / 60;          // looking for wires in the way of teeth
const AGAIN = 2;                     // times a round is worked out anew when the engine itself breaks
const EPILOGUE = { knockout: 2.6, judges: 1.6 };       // s of tape after the bell: a look at the wreck, or time to roll out

// Parts of the program other people write. They are loaded by initSim, and there is something
// simple to fall back on for each.
const parts = { core: null, Power: null, Brain: null, bench: null, Forming: null, Floor: null, blocks: null, Tread: null, missing: [] };

let ready = null;

/** Loads the physics engine, the workshop, the drivers and the electrics. Safe to call twice. */
export function initSim() {
  ready ??= start();
  return ready;
}

async function start() {
  await Promise.all([initPhysics(), geometry.initGeometry()]);
  const core = await load('../core/index.js');
  if (core?.initCore) await core.initCore();
  parts.core = core;
  parts.Power = (await load('./power.js'))?.Power ?? null;
  const brain = await load('./brain.js');
  if (brain?.initBrains) await brain.initBrains();
  parts.Brain = brain?.Brain ?? null;
  parts.bench = (await load('./bench.js'))?.bench ?? null;
  // Files of the large machines. Until they are here everything goes on without them, and nobody is told.
  for (const [name, path] of [['Forming', './form.js'], ['Floor', './floor.js'], ['blocks', './floor.js'], ['Tread', './tread.js']]) {
    parts[name] = fs.existsSync(new URL(path, import.meta.url)) ? (await load(path))?.[name] ?? null : null;
  }
  return parts.missing;
}

async function load(path) {
  try {
    return await import(path);
  } catch (error) {
    // A file that isn't there yet is fine; one that is broken should be heard.
    const absent = error.code === 'ERR_MODULE_NOT_FOUND';
    parts.missing.push({ path, error });
    if (!absent) console.error(`sim: ${path} doesn't load: ${error.message}`);
    return null;
  }
}

/** What could not be loaded, for people looking for the reason. */
export const missingParts = () => parts.missing.map((m) => ({ path: m.path, error: String(m.error?.message ?? m.error) }));

const isRobot = (x) => Array.isArray(x?.links) && Array.isArray(x?.items) && Array.isArray(x?.joints);

function toRobot(design, limits) {
  if (isRobot(design)) return design;
  if (!parts.core?.compile) throw new Error('The workshop (core/index.js) is not loaded, so designs cannot be compiled');
  return parts.core.compile(design, { limits });
}

// A fight takes a compiled robot as it is when every weld at the bench is a seam that can come off
const wholeOf = (robot) => parts.core?.apart?.(robot) ?? robot;

/** Puts a compiled robot together once, in an empty box: what that takes is kept (made.js), and in its first fight it stands at once. */
export function putTogether(robot, limits = robot.limits ?? limitsOf(robot.design ?? robot)) {
  using(new Box(limits.arena), (box) => new Machine(box, wholeOf(robot), 0));
}

/** The same for another thread, which gets it as plain data (server/baked.js) and hands it to arrived() before anything else. */
export const forAnother = (robot) => giveAlong(wholeOf(robot));
export function arrived(robot) {
  if (robot.known) parts.core?.isApart?.(robot);
  return takeOver(robot);
}

/**
 * Two designs (or compiled robots) fight. emit gets the tape line by line as objects: head,
 * chunks of half a second, end. Returns the RESULT.
 */
export function fight(a, b, options = {}, emit = () => {}) {
  return round({ ...options, robots: [a, b].map((x) => toRobot(x, options.limits)), emit }).result;
}

/**
 * One round that counts, options as for Bout. When the engine itself breaks (watch.js, or an error nobody expected) the
 * round is void: it is worked out again with the next seed, at most twice. After that it is no contest: { winner: null,
 * how: 'no contest' }. Nobody ever loses by a mistake of ours.
 *
 * begun(bout)   what it returns is handed back as `told`: for whoever wants to follow the bout from its first moment
 * The tape of a void round is not shown: emit gets { k: 'void', seed, t, why }, and what comes after that is a new tape
 * from its head on. Of no contest there is a head and an end, nothing between.
 * → { result, told, seed }; result.voided: [{ seed, t, why }], when there were any
 */
export function round({ seed = 1, emit = () => {}, ...options }, begun = () => null) {
  const voided = [];
  let head = null;
  const send = (line) => { if (line.k === 'head') head = line; emit(line); };
  for (let k = 0; ; k++) {
    const bout = new Bout({ ...options, seed: seed + k, emit: send });
    try {
      const told = begun(bout);
      let result = null;
      try {
        result = bout.run();
      } catch (error) {
        console.error(error);
        bout.watch.tell(`an error in the game: ${String(error?.message ?? error).slice(0, 160)}`);
      }
      if (result && result.how !== 'no contest') return { result: voided.length ? { ...result, voided } : result, told, seed: seed + k };
      const { t, why } = bout.watch.broken;
      voided.push({ seed: seed + k, t, why });
      emit({ k: 'void', seed: seed + k, t, why });
      if (k < AGAIN) continue;
      result = { ...(result ?? bout.judge.noContest(bout.watch.broken)), voided };
      if (head) { emit(head); emit({ k: 'end', t, result }); }
      return { result, told, seed: seed + k };
    } finally {
      try { bout.free(); } catch (error) { if (!bout.watch.broken) throw error; }           // what is broken may not even clear up
    }
  }
}

/** Tests on the bench (sim/bench.js). */
export function bench(design, what, options = {}) {
  if (!parts.bench) return { ok: false, text: 'The test bench is not available: sim/bench.js did not load.', numbers: {}, frames: [] };
  Watch.last = null;
  const out = parts.bench(design, what, options);
  if (!Watch.last) return out;
  const { t, why } = Watch.last;
  return { ...out, ok: false, broken: why, text: `The game itself broke during this test, after ${t} s: ${why}. That is not your machine's fault, and the numbers below mean nothing. Run the test again.\n${out.text ?? ''}` };
}

// ---------------------------------------------------------------------------------------------

export class Bout {
  /**
   * robots   one or two compiled Robots
   * props    [{ robot, x, y, z, heading }]: things standing in the box, see propRobot()
   * places   [{ x, y, z, heading (rad) }] for the robots; default: facing each other
   * brains   [(me, foe, arena, t) → orders | Brain | null] instead of the design's own driver
   * power    (robot, random, side) → something with the interface of Power, instead of the real one
   * referee  false: no counting out and no pulling apart
   * tape     false: nothing is recorded
   * limits   those of the match (core/limits.js): how large the box is and how fast an edge may go. Default: what the first
   *          robot was judged by
   * exact    true: drivers see the other machine as it is at this moment, not a little late (glass.js). For tests
   * loose    the blocks that lie about in the yard. Default: when two fight
   * forming  metal that bends while it is hit (form.js): machines from 100 kg. false: none does; { … }: options for Forming
   */
  constructor({
    robots, props = [], places = null, seconds = 120, seed = 1, id = 'fight', sides = null,
    brains = null, power = null, referee = robots.length > 1, tape = true, emit = () => {}, hurtless = false,
    limits = null, exact = false, loose = robots.length > 1, forming = true,
  }) {
    // What was welded, brazed or glued at the bench can come off in the box: every piece an item, every seam a joint.
    robots = robots.map(wholeOf);
    this.random = makeRandom(seed);
    this.seconds = seconds;
    this.limits = limits ?? robots[0]?.limits ?? limitsOf(robots[0]?.design ?? robots[0] ?? {});
    this.classKey = classFor(this.limits.mass);             // the nearest of the old three, for pages that still ask for one
    this.box = new Box(this.limits.arena);
    this.count = 0;
    this.listeners = [];

    const spots = places ?? this.squares(robots.length);
    this.machines = robots.map((robot, side) => new Machine(this.box, robot, side, spots[side] ?? spots[0]));
    if (loose && parts.blocks) props = [...props, ...parts.blocks(this.limits.arena, propRobot)];
    this.props = props.map((p, k) => new Machine(this.box, p.robot, 2 + k, p));
    this.all = [...this.machines, ...this.props];
    this.watch = new Watch(this);

    this.power = this.machines.map((m, side) => this.wireUp(m.robot, side, power));
    this.sensors = this.machines.map((m, side) => (this.power[side]?.sensors?.length ? new Sensors(m, this.power[side], this.box, seed) : null));
    this.glass = exact ? null : this.machines.map((m, side) => new Glass(seed, side, { size: scaleOf((this.machines[1 - side] ?? m).robot.mass).L }));
    this.eyes = this.machines.map((m, side) => new Eyes({ machine: m, power: this.power[side], box: this.box, machines: this.machines, all: this.all, seed }));
    this.minds = new Minds();
    this.results = robots.map(() => null);
    this.hurtless = hurtless;
    // Concrete that cracks, and oil on it. On the steel plate of the shop it says nothing.
    this.floor = parts.Floor ? new parts.Floor(this.limits.arena, { emit: (e) => this.event(e), seed, time: () => this.time }) : null;
    this.box.ground = this.floor?.surface ?? null;
    this.damage = new Damage(this.box, this.all, {
      power: (side) => this.power[side] ?? null,
      emit: (e) => this.event(e),
      note: (side, incident) => this.judge.note(side, incident),
      hit: (record) => { this.judge.hit(record); for (const e of this.eyes) if (e.any) e.hit(record); for (const f of this.listeners) f(record); },
      random: this.random,
    });
    this.contacts = new Contacts(this.box, this.all, hurtless ? { blow: (r) => this.tellBlow(r), knock() {} } : this.damage);
    this.damage.floor = this.floor;
    this.tread = parts.Tread ? new parts.Tread(this) : null;                          // tyres that give, burst and go flat
    this.forming = forming && !hurtless && parts.Forming ? new parts.Forming(this.box, this.machines, { damage: this.damage, options: forming === true ? {} : forming, tread: this.tread, floor: this.floor }) : null;
    this.forming?.on('axle', (link) => this.power[this.machines.findIndex((m) => m.links.includes(link))]?.train?.unload?.(link.index, (link.skew * 180) / Math.PI));
    Object.assign(this.damage, { forming: this.forming, tread: this.tread });
    this.contacts.tread = this.tread;
    this.press = hurtless ? null : new Press({ machines: this.machines, damage: this.damage, contacts: this.contacts, emit: (e) => this.event(e) });
    this.judge = new Judge({
      box: this.box, machines: this.machines, contacts: this.contacts, damage: this.damage,
      emit: (e) => this.event({ t: this.time, ...e }), power: this.power, seconds, referee, quiet: this.limits.arena.quiet ?? 0,
    });
    this.pilots = this.machines.map((m, side) => this.hire(m.robot, side, brains?.[side], seed));
    this.orders = robots.map((robot) => ({
      set: {}, wheels: new Float64Array(robot.links.length), fire: new Set(), retract: new Set(),
    }));
    // Machines with a pilot (design.mech): the seat they are driven from, with the balance of their build below it (mech/controls/helm.js)
    this.mechs = this.machines.map((m, side) => (m.robot.design?.mech ? (m.mech = helmOf(m, this.power[side])) : null));
    this.yokes = this.machines.map((m, side) => (m.mech && this.power[side]?.train?.keepers.length > 1 ? new Yoke(m, this.power[side].train) : null));        // servos on one body
    this.gauges = robots.map((_, side) => this.gaugesOf(side));
    this.logs = robots.map(() => []);
    this.tape = tape ? this.startTape(emit, id, sides, robots) : null;
    this.wardrobe = tape ? new Wardrobe(this) : null;      // only to be looked at
    this.tape?.record(this.all, () => this.gauges);
  }

  get time() { return this.box.time; }

  // Opposite each other, each a third of the box from the middle. A degree or two of chance keeps
  // two equal machines from mirroring each other for the whole fight. Mechs walk slowly: they begin a few steps apart.
  squares(n) {
    const { kind, mass } = this.limits, x = n > 1 ? (kind === 'mech' ? (mass >= 100 ? 2.6 : 1.4) : 0.31 * this.box.size) : 0;
    const wobble = () => (n > 1 ? (this.random() - 0.5) * 0.07 : 0);
    return [
      { x: -x, y: wobble(), heading: wobble() },
      { x, y: wobble(), heading: Math.PI + wobble() },
    ];
  }

  wireUp(robot, side, make) {
    if (make) return make(robot, this.random, side);
    if (!parts.Power) return null;
    return new parts.Power(robot, this.random, { tip: tipOf(this.limits) });
  }

  hire(robot, side, own, seed) {
    if (own !== undefined && own !== null) return typeof own === 'function' ? { tick: own, logs: [] } : own;
    if (own === null) return null;
    if (robot.design?.mech) return null;                                          // a mech is driven with words (sim/drive), never by the house pilot
    if (parts.Brain) return new parts.Brain(robot, side, { seed });
    return new Chaser(robot);
  }

  startTape(emit, id, sides, robots) {
    const draw = (robot) => {
      try {
        if (parts.core?.model && robot.design) return parts.core.model(robot);
      } catch { /* a robot made by hand: draw it plainly */ }
      return plainModel(robot, geometry.packMesh);
    };
    const about = robots.map((robot, i) => ({
      robot: robot.name, by: '', model: '', colour: robot.design?.paint?.base ?? (i ? '#3b7dd8' : '#d8483b'), ...sides?.[i],
    }));
    // what whoever drives it from beside the box has to know of its body, or their gloves would not find its hands (client/show/pilot.js, learn)
    const seen = (r, i) => { const model = draw(r), body = this.mechs[i]?.figure?.(); return { ...model, ...(this.eyes[i]?.any && { eyes: this.eyes[i].about() }), ...(body && { mech: { ...model.mech, facts: body } }) }; };
    return new Tape({ emit, id, box: this.box, seconds: this.seconds, robots: robots.map(seen), sides: about, also: () => ({ ...this.minds.flush(), ...this.sights(), ...this.told() }), limits: this.limits, classKey: this.classKey });
  }

  event(e) {
    e.t = Number(e.t.toFixed(4));
    this.tape?.event(e);
    this.onEvent?.(e);
    this.wardrobe?.hear(e);
  }

  tellBlow(r) { for (const f of this.listeners) f({ blow: r }); }

  // --- running ---------------------------------------------------------------------------------

  /** Runs to the end and returns the RESULT. When the engine breaks on the way it is no contest: see round(). */
  run() {
    const steps = Math.round(this.seconds * HZ);
    try {
      while (this.count < steps && !this.judge.over && !this.watch.broken) this.step();
    } catch (error) {
      if (!this.watch.broken) throw error;
    }
    return this.close();
  }

  /** The end of a fight that somebody else has stepped through (server/duelworker.js), or run() above. */
  close() {
    if (this.watch.broken) return this.judge.noContest(this.watch.broken);
    const verdict = this.judge.result();
    this.wardrobe?.over(verdict);
    this.pilots.forEach((pilot, side) => this.addDriverNotes(verdict.report, side, pilot));
    this.ringOut(verdict);
    for (let k = 0, n = (verdict.how === 'judges' ? EPILOGUE.judges : EPILOGUE.knockout) * HZ; k < n; k++) {
      try { this.step(); } catch (error) { console.error(error); break; }      // it is decided: a fault from here on only ends the look at it
      if (this.watch.broken) break;
    }
    this.tape?.end(this.time, verdict);
    return verdict;
  }

  // The bell. From here on nobody drives: weapons run down and both roll out. Who has won on points only the end of the
  // tape says, so that the page can keep the judges' answer back until it is given.
  ringOut({ how, winner }) {
    const e = { t: this.time, e: 'bell', how };
    if (how === 'knockout') Object.assign(e, { side: 1 - winner, why: this.judge.over.why });
    else if (this.judge.over?.why) e.why = this.judge.over.why;                                   // 'nothing landed'
    this.rung = true;
    this.event(e);
  }

  // What the driver program has to say belongs in the report too: why it stopped, and its last words.
  addDriverNotes(report, side, pilot) {
    if (typeof report?.[side] !== 'string') return;
    const lines = [];
    if (pilot?.error) lines.push(`Your driver program stopped: ${pilot.error} ${pilot.after ?? 'The house pilot drove from there.'}`);
    const logs = pilot?.logs ?? [];
    if (logs.length) lines.push(`Its log${logs.length > 12 ? `, the last 12 of ${logs.length} lines` : ''}:`, ...logs.slice(-12).map((l) => `  ${String(l).slice(0, 200)}`));
    if (lines.length) report[side] += `\n${lines.join('\n')}`;
  }

  /** Simulates some seconds; stops early when until() says so. */
  simulate(seconds, until = null) {
    const steps = Math.round(seconds * HZ);
    for (let k = 0; k < steps; k++) {
      this.step();
      if (until?.(this)) return true;
    }
    return false;
  }

  step() {
    if (this.count % BRAIN_EVERY === 0) this.think();
    for (const m of this.all) m.readMotion();
    this.machines.forEach((m, side) => this.drive(m, side));
    this.watch.open();
    this.contacts.before(STEP);
    this.watch.close('contact');
    for (const m of this.all) { m.turnRotors(STEP); m.poseRotors(); }
    this.judge.pull(STEP);
    this.forming?.look();
    this.forming?.step(STEP);
    for (const b of this.box.bodies) b.remember();
    for (const m of this.all) { m.pushPins(STEP); m.markOrbits(STEP); }
    this.watch.open(1);
    this.watch.before();
    this.box.step();
    this.watch.calm();
    this.watch.close('engine', 1);
    for (const m of this.all) { m.tame(); m.keepOrbits(STEP); }
    this.contacts.after();
    if (this.mechs.some(Boolean)) this.leanOn();
    this.press?.after(STEP);
    this.forming?.settle();
    this.tread?.after(STEP);
    this.floor?.after(STEP);
    if (!this.hurtless && this.count % COMB_EVERY === 0) this.comb();
    if (!this.hurtless && this.count % (3 * COMB_EVERY) === 0) for (const m of this.machines) this.damage.swingOut(m);
    this.damage.settle();
    this.count++;
    this.keepIn();
    if (this.count % GAUGE_EVERY === 0) {
      this.gauges = this.machines.map((_, side) => this.gaugesOf(side));
      this.wardrobe?.tick(this.gauges);
    }
    this.judge.tick(this.gauges);
    if (this.count % FRAME_EVERY === 0) { this.tell(); this.tape?.record(this.all, () => this.gauges); }
  }

  /** A mech that goes down is told why (mech/why.js): what the other one pushed it with is no blow and nobody else sees it. */
  leanOn() {
    const [a, b] = this.machines;
    if (!b || Math.hypot(a.frame.com[0] - b.frame.com[0], a.frame.com[1] - b.frame.com[1]) > 0.0007 * (Math.hypot(...a.robot.size) + Math.hypot(...b.robot.size))) return;
    this.mechs.forEach((helm, side) => { const mech = helm?.mech ?? helm; if (!mech?.recorder) return; const push = this.contacts.pushOn(this.machines[side], this.machines[1 - side]); if (push) mech.recorder.push(push, this.machines[1 - side].frame.vel); });
  }

  /** What the pilots of mechs order, 30 times a second: whoever films them moves headset, gloves and levers by it (mech/controls/helm.js, shown()). */
  tell() {
    const { tape } = this;
    if (tape && tape.frame % 2 === 0) this.mechs.forEach((m, side) => { if (m) ((this.helms ??= {})[side] ??= []).push([tape.frame, m.shown()]); });
  }

  comb() {
    const [a, b] = this.machines;
    if (!b) return;
    this.damage.combWires(a, b);
    this.damage.combWires(b, a);
  }

  drive(machine, side) {
    const power = this.power[side];
    if (!power) return;
    const mech = this.mechs[side];
    if (mech && !this.judge.parting) {                                  // carried apart by the referee it holds still
      this.orders[side].joints = mech.step(STEP);
      for (const g of mech.gyros) this.orders[side].wheels[g.link] = g.throttle;                  // its flywheels run all the time
      for (const [link, throttle] of mech.throttles) this.orders[side].wheels[link] = throttle;
      if (mech.levers) Object.assign(this.orders[side].set, mech.levers);                          // legs on oil open their valves with every step
    }
    if (this.count % 2 === 0) this.yokes[side]?.look();
    const out = power.step(STEP, this.orders[side], { w: machine.w, q: machine.q });
    this.results[side] = out;
    this.watch.torques(machine, out);
    machine.drive(out, STEP);
    machine.noteEffort(out?.torque);
    if (power.events?.length) this.passOn(machine, power.events.splice(0));
  }

  // Events of the electrics and the drivetrain, put into the shapes of the tape.
  passOn(machine, events) {
    const { side } = machine;
    for (const raw of events) {
      const { index, link, blast, ...event } = raw;
      event.t = this.time;
      event.side = side;
      this.judge.fault(side, { ...event, link });
      if (raw.e === 'dead') this.markDead(machine, raw);
      if (raw.e === 'fire') this.damage.spreadFire(machine, raw.item);
      if (['spark', 'spray', 'wet'].includes(raw.e)) event.at = this.worldSpot(machine, link, raw.at);
      if (raw.dir) event.dir = (machine.links[link ?? 0]?.body ?? machine.frame).dirToWorld(raw.dir).map((x) => Number(x.toFixed(3)));
      if (raw.e === 'gas') event.link = link;
      if (raw.e === 'wet' && this.floor?.spill) { this.floor.spill(event); continue; }        // what has run out lies on the floor, and the floor tells how it spreads
      if (raw.e === 'note' || raw.e === 'brownout') continue;
      this.event(event);
      if (blast) this.damage.blast(machine, raw.item, blast);
    }
  }

  markDead(machine, { item, why }) {
    if (why === 'flat' || why === 'lost phase') return;
    const state = machine.items.find((i) => i.id === item && !i.piece);
    if (state) state.dead = true;
  }

  worldSpot(machine, link, at) {
    const body = machine.links[link ?? 0]?.body ?? machine.frame;
    return body.toWorld((at ?? [0, 0, 0]).map((x) => x / 1000)).map((x) => Number(x.toFixed(3)));
  }

  gaugesOf(side) {
    const g = this.power[side]?.gauges?.() ?? {};
    const motors = {};
    for (const [id, m] of Object.entries(g.motors ?? {})) motors[id] = [m[0], m[1]];
    const tyres = this.tread?.bars(side);
    return {
      volts: g.volts ?? 0, amps: g.amps ?? 0, motors, charge: g.charge ?? 0, gas: g.gas ?? 0, bar: g.bar ?? 0,
      hurt: Number(this.damage.hurtOf(this.machines[side]).toFixed(3)),
      count: this.judge?.sides[side]?.count ?? 0, load: g.load ?? {}, ...(tyres?.length ? { tyres } : {}),
      ...(g.engines ? { engines: g.engines } : {}), ...(g.oil ? { oil: g.oil } : {}), ...(g.fuel !== undefined ? { fuel: g.fuel } : {}),
    };
  }

  // Floor, walls and lid are planes: what is behind one is pushed back however deep it is. Should something get out all
  // the same it is put back, and with it the whole machine it hangs on: one body alone, set down elsewhere, would drag the
  // rest after it by its joint and throw it. Only what has no shape at all falls through. Lettering whose plate is gone is
  // swept up; a link on which nothing sits hangs on its hinge and harms nobody.
  keepIn() {
    const { half, lid } = this.box, gone = [];
    for (const body of this.box.bodies) {
      const [x, y, z] = body.com;
      const fine = Math.abs(x) < half + 0.05 && Math.abs(y) < half + 0.05 && z > -0.05 && z < lid + 0.05;
      if (fine) continue;
      if (!body.rb.numColliders() && !body.shelved.size && Number.isFinite(x + y + z)) { if (body.loose) gone.push(body); continue; }
      this.escapes = (this.escapes ?? 0) + 1;
      this.watch.outside(body);
      const safe = (v, most) => (Number.isFinite(v) ? clamp(v, -most, most) : 0);
      const to = [safe(x, half - 0.3), safe(y, half - 0.3), Number.isFinite(z) ? clamp(z, 0.15, lid - 0.3) : 0.3];
      if (!body.pos.every(Number.isFinite) || !body.quat.every(Number.isFinite)) { body.place(to, [0, 0, 0, 1]); continue; }
      const by = to.map((p, k) => p - body.com[k]), whole = body.loose ? [body] : body.machine.bodies.filter((b) => !b.loose && !b.gone);
      for (const one of whole) one.place(one.pos.map((p, k) => p + by[k]), one.quat);
    }
    for (const body of gone) this.damage.sweepUp(body);
  }

  // --- drivers -----------------------------------------------------------------------------------

  think() {
    if (this.rung) { this.machines.forEach((m, side) => this.obey(m, side, {})); return; }
    const seen = this.machines.map((m, i) => m.sense(this.machines[1 - i], this.power[i]));
    this.machines.forEach((m, side) => {
      const pilot = this.pilots[side];
      if (!pilot) return;
      const me = seen[side];
      this.eyes[side].tick(this.time);
      Object.assign(me, this.tread?.senses(side, me));
      me.sensors = { ...this.sensors[side]?.read(1 / 60), ...this.eyes[side].all() };
      const other = this.machines[1 - side];
      const there = other ? publicPart(seen[1 - side]) : null;
      const glass = other && this.glass?.[side];
      const foe = !other ? null : glass ? m.sight(me, glass.see(this.time, there), { extent: (dir) => glass.reach(other.extent(dir)) }) : m.sight(me, there, other);
      const out = this.ask(pilot, me, foe, m, side);
      this.minds.take(side, Math.round(this.time * 60), pilot.mind);
      if (out?.giveUp && m.gaveUp === undefined) this.concede(m);
      // While the referee pulls them apart both have their hands off the sticks: an arm that is thrown about then turns its
      // machine over, and a rotor hits the wall it is drawn along. The program itself runs on.
      this.obey(m, side, (this.judge.parting ? { says: out?.says } : out) ?? {});
    });
  }

  /** Its own program says that it is finished: a second later the referee ends it (judge.js, countOut). */
  concede(machine) {
    machine.gaveUp = this.time;
    this.event({ t: this.time, e: 'ref', say: `${machine.robot.name} gives up.` });
  }

  /** What the cameras of both have found since the last chunk of the tape. */
  sights() {
    const eyes = {};
    this.eyes.forEach((e, side) => { for (const { id } of e.cameras) { const rows = e.forTape(id); if (rows.length) eyes[`${side}:${id}`] = rows; } });
    return Object.keys(eyes).length ? { eyes } : {};
  }

  told() { const { helms } = this; this.helms = null; return helms ? { helm: helms } : {}; }

  ask(pilot, me, foe, machine, side) {
    try {
      return pilot.tick(me, foe, this.arenaFor(machine), this.time);
    } catch (error) {
      // Brains look after their own mistakes; this is for the unexpected.
      this.logs[side].push(String(error?.message ?? error));
      return null;
    }
  }

  arenaFor(machine) {
    const [x, y] = machine.frame.com;
    const h = this.box.half;
    const walls = [[h - x, 0], [h - y, 90], [h + x, 180], [h + y, -90]].sort((a, b) => a[0] - b[0]);
    const facing = machine.heading() * 180 / Math.PI + frontOf({ up: machine.up(), front: machine.robot.design?.driver?.front });
    const turn = ((walls[0][1] - facing + 180) % 360 + 360) % 360 - 180;
    return { half: h, lid: this.box.lid, wall: walls[0][0], wallBearing: turn, timeLeft: Math.max(0, this.seconds - this.time), quietLeft: this.judge.quietLeft() };
  }

  /** Turns what a driver asked for into orders for every motor, servo, valve and latch. */
  obey(machine, side, out) {
    const orders = this.orders[side];
    const [throttle, turn, strafe] = (out.drive ?? [0, 0, 0]).map((x) => (Number.isFinite(x) ? clamp(x, -1, 1) : 0));
    orders.wheels = machine.mix(throttle, turn, strafe ?? 0);
    if (out.wheels) {
      for (const [id, value] of out.wheels) {
        const link = machine.links.find((l) => l.id === id);
        if (link && Number.isFinite(value)) orders.wheels[link.index] = clamp(value, -1, 1);
      }
    }
    machine.wish = machine.wishFor(throttle, strafe ?? 0);
    const set = {};
    for (const [id, value] of Object.entries(out.set ?? {})) if (Number.isFinite(value)) set[id] = value;
    this.addMoves(machine, set, throttle, turn, strafe ?? 0);
    for (const [id, most] of machine.speedLimits()) if (set[id]) set[id] = clamp(set[id], -most, most);
    orders.set = set;
    orders.fire = new Set(out.fire ?? []);
    orders.retract = new Set(out.retract ?? []);
    for (const link of machine.links) {
      machine.commands[link.index] = set[link.id] ?? (orders.fire.has(link.id) ? 1 : 0);
    }
    if (asksToMove(machine, set)) machine.asked = this.time;
    this.speak(side, out.says);
    for (const [id, value] of out.shows ?? []) this.wardrobe?.show(side, id, value);
  }

  // driver.moves says how a machine without wheels moves: which links to run for forwards, left
  // and sideways. A link the driver has given an order of its own keeps that.
  addMoves(machine, set, throttle, turn, strafe) {
    const moves = machine.robot.design?.driver?.moves;
    if (!moves) return;
    const sum = {};
    for (const [way, amount] of [['forward', throttle], ['left', turn], ['side', strafe]]) {
      for (const [id, share] of Object.entries(moves[way] ?? {})) {
        if (Number.isFinite(share)) sum[id] = (sum[id] ?? 0) + share * amount;
      }
    }
    for (const [id, value] of Object.entries(sum)) if (!(id in set)) set[id] = clamp(value, -1, 1);
  }

  speak(side, says) {
    for (const text of (says ?? []).slice(0, 3)) {
      this.logs[side].push(String(text));
      if (this.time < (this.quietUntil?.[side] ?? 0)) continue;
      (this.quietUntil ??= [0, 0])[side] = this.time + 0.4;
      this.event({ t: this.time, e: 'say', side, text: String(text).slice(0, 140) });
    }
  }

  free() {
    for (const pilot of this.pilots) pilot?.dispose?.();
    for (const m of this.mechs ?? []) (m?.mech ?? m)?.dream?.rig.free();                 // the box in which a mech thought how to get up (mech/practice.js)
    this.forming?.free();
    this.damage.free();
    this.box.free();
  }
}

// Of the opponent a driver knows what can be seen from outside.
function publicPart(s) {
  const links = {};
  for (const [id, l] of Object.entries(s.links)) links[id] = { rpm: l.rpm, angle: l.angle, pos: l.pos, ...(/gone|came off/.test(l.why ?? '') && { gone: true }) };
  return {
    x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, heading: s.heading, up: s.up, speed: s.speed, spin: s.spin,
    hurt: s.hurt, stuck: s.stuck, idle: s.idle, count: s.count, out: s.out, front: s.front, name: s.name, links,
  };
}

/** Drives at the opponent with everything running. Only for when sim/brain.js isn't there. */
class Chaser {
  constructor(robot) {
    this.logs = [];
    this.error = null;
    const wheels = new Set(robot.footprint?.wheels ?? robot.links.filter((l) => l.wheel).map((l) => l.index));
    const driven = robot.drives.filter((d) => d.to != null && !wheels.has(d.to));
    const id = (d) => robot.links[d.to].id;
    this.spinners = driven.filter((d) => !['ram', 'spring', 'latch', 'servo'].includes(d.type) && robot.links[d.to].type === 'spin').map(id);
    this.arms = driven.filter((d) => ['ram', 'latch'].includes(d.type)).map(id);
  }

  tick(me, foe, arena, t) {
    const set = Object.fromEntries(this.spinners.map((id) => [id, 1]));
    if (!foe) return { wheels: null, drive: [0, 0, 0], set, fire: new Set(), retract: new Set(), says: [] };
    const near = foe.gap < 0.12 && Math.abs(foe.bearing) < 40;
    const back = me.stuck > 1.5 && t % 3 < 1;
    const turn = clamp(foe.bearing / 45, -1, 1);
    const go = back ? -1 : clamp(1.2 - Math.abs(foe.bearing) / 60, 0, 1);
    return {
      wheels: null, drive: [go, turn, 0], set, says: [],
      fire: new Set(near ? this.arms : []), retract: new Set(near ? [] : this.arms),
    };
  }

  dispose() {}
}

/**
 * Something to stand in the box (a plate, a block, a dummy), as a Robot of one item.
 * solid is a Manifold in mm around the origin of its own frame. fixed: true makes it too heavy to
 * move, like something bolted to the floor.
 */
export function propRobot({ id = 'thing', solid, material = 'al6061', materials = null, mass = null, tough = null, colour = null, fixed = false }) {
  const mesh = geometry.meshOf(solid);
  const m = geometry.measure(mesh);
  const stuff = materials ?? parts.core?.MATERIALS ?? {};
  const density = stuff[material]?.density ?? 2.7;
  const own = m.volume / 1000 * density / 1000;
  const kg = fixed ? 5000 : mass ?? own;
  const found = geometry.massOf(mesh, density);
  const scale = kg / found.mass;
  return {
    design: null, name: id, class: null, ok: true, problems: [], mass: kg, price: 0,
    items: [{
      index: 0, id, use: id, name: id, kind: 'part', link: 0, material, mass: kg, com: found.com,
      inertia: found.inertia.map((row) => (Array.isArray(row) ? row.map((x) => x * scale) : row * scale)),
      solid, mesh, hulls: geometry.convexPieces(solid), joints: [], colour, sticker: false,
      tough: tough ?? (stuff[material]?.tough ?? 60) * m.volume / 1000,
    }],
    links: [{ index: 0, id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1], items: [0], mass: kg, drives: [] }],
    joints: [], drives: [], pins: [], touches: [], materials: stuff, circuit: null, footprint: { wheels: [] },
  };
}

export { Machine, Contacts, Damage, Judge, Tape, Box, geometry, parts as loadedParts };
export { materialOf } from './machine.js';
