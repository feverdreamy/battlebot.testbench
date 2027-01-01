// The test bench: short experiments with one robot in the same physics as a fight.
//
//   bench(design, what, { against, seconds, code, scene, limits }) → { ok, text, numbers, frames, picture? }
//
//   power    on a stand, wheels in the air: every motor, servo, valve and latch by itself, then all at once
//   drive    speed, braking, turning on the floor
//   weapon   spinning up or striking at nothing, and what that does to the chassis
//   hit      its own strike at a dummy of its weight (or at another robot that stands still)
//   flip     starts on its back, on both sides, on its nose and on its tail
//   spar     a fight against another robot, with the report it gets after a real one, or up to five with a table
//   run      the builder's own program with whatever is put in the box, from any pose
//
// A mech is driven live by whoever built it: what drives, strikes, falls and fights is tried by benchmech.js, in the language of the box.
//
// The texts are what an agent designs by: what was measured, what the parts should do on paper, and
// where the difference is worth naming, the likely cause. `numbers` holds the same as data.

import { Bout, propRobot, geometry } from './index.js';
import { using as borrow } from './world.js';
import { Anatomy, Levers, Pilot } from './pilot.js';
import { Brain, houseSettings } from './brain.js';
import { worked } from '../core/cad-prelude.js';
import { compile, limitsOf, under } from '../core/index.js';
import { scaleOf } from './scale.js';
import { draw, sheet } from '../core/draw.js';
import { driveMech, flipMech, hitMech, isMech, runMech, sparMech, weaponMech } from './benchmech.js';

const { abs, hypot, max, min, round, sign, PI } = Math;
const TAU = 2 * PI;
const G = 9.81;
const HZ = 480;
const WORK = 45;                 // s of computing a test may take before it is cut short,
const WALL_CLOCK = 80;           // and s of real time, when the computer is busy with other things
const SERIES_CLOCK = 95;         // the same for a series of spars; the workshop waits 120
const clamp = (x, lo, hi) => min(hi, max(lo, x));
export const last = (list) => list[list.length - 1];

const TESTS = { power: testPower, drive: testDrive, weapon: testWeapon, hit: testHit, flip: testFlip, spar: testSpar, run: testRun };
const MECHS = { drive: driveMech, weapon: weaponMech, hit: hitMech, flip: flipMech, spar: sparMech, run: runMech };

export function bench(design, what, options = {}) {
  const test = Object.hasOwn(TESTS, what) ? TESTS[what] : null;
  if (!test) return refuse(`There is no test "${what}". There are ${Object.keys(TESTS).join(', ')}.`);
  const made = Array.isArray(design?.links) && Array.isArray(design?.joints), { limits } = options;
  const robot = made ? (limits ? under(design, limits) : design) : compile(design, { limits });
  if (!robot.items.length) return refuse('There is nothing on the bench yet.');
  const watch = { until: performance.now() + WALL_CLOCK * 1000, enough: worked() + WORK * 1000, cut: false };
  const out = (isMech(robot) && MECHS[what] || test)(robot, { ...options, watch });
  if (watch.cut) out.text += watch.cut === 'work' ? '\nCut short: this machine takes so much computing that the test ran out of time.' : '\nCut short: the computer is busy with other things just now. That says nothing about your machine; run the test again for the rest.';
  if (watch.cut && what === 'spar') out.text = `NOT FOUGHT TO THE END: this computer had time for no more. What follows is how it stood when it was cut off, and no verdict.\n${out.text}`;
  return { ok: true, numbers: {}, frames: [], ...out };
}

export const refuse = (text) => ({ ok: false, text, numbers: {}, frames: [] });

// =============================================================================================
// The rig: a box with the robot in it, somebody giving it orders, and a camera

export class Rig {
  /**
   * brain, foeBrain   (me, foe, arena, t) → orders, or a Brain. OWN: the driver from its design.
   *                   null: stands still
   * other             a second compiled robot
   * props             [{ robot, x, y, z, heading }], see propRobot
   * places            where they start. OWN: opposite each other, as in a fight
   */
  constructor(robot, { brain = idle, other = null, foeBrain = null, props = [], places = null, seconds = 120, seed = 1, referee = false, watch } = {}) {
    this.robot = robot;
    this.other = other;
    this.watch = watch;
    this.events = [];
    this.frames = [];
    this.bout = new Bout({
      robots: other ? [robot, other] : [robot], props,
      places: places === OWN ? null : places ?? [{ x: 0, y: 0, heading: 0 }, { x: 2 * longOf(robot), y: 0, heading: PI }],
      brains: [brain, foeBrain].map((b) => (b === OWN ? undefined : b)), seconds, seed, referee, tape: false,
    });
    this.bout.onEvent = (e) => this.events.push(e);
    this.me = this.bout.machines[0];
    this.power = this.bout.power[0];
  }

  get t() { return this.bout.time; }

  /** Runs for some seconds, or until each() returns true. each() is asked 60 times a second. */
  run(seconds, each = null) {
    const steps = round(seconds * HZ);
    for (let k = 0; k < steps; k++) {
      this.bout.step();
      if (k % 8 !== 7) continue;
      if (each?.(this)) return true;
      const enough = worked() > this.watch.enough;
      if (enough || performance.now() > this.watch.until) { this.watch.cut = enough ? 'work' : 'clock'; return true; }
    }
    return false;
  }

  /** Holds the chassis like a vice, so that wheels and weapons turn in the air. */
  clamp(height = 0.25) {
    const frame = this.me.frame;
    for (const body of this.me.bodies) body.place([body.pos[0], body.pos[1], body.pos[2] + height], body.quat);
    const [pos, quat] = [frame.pos, frame.quat];
    this.hold = () => frame.place(pos, quat);
    // A crank, its rod and what they move are a ring of joints. With one round of solving in each small step the ring never quite closes, and a flywheel
    // that drives it for seconds on end wins energy out of nothing. More small steps make it worse, more rounds cure it.
    if (this.me.pins.length) this.bout.box.world.integrationParameters.numInternalPgsIterations = 8;
    const step = this.bout.step.bind(this.bout);
    this.bout.step = () => { step(); this.hold(); };
  }

  /** The balance of a mech lets go: on the stand every joint goes where the bench sends it. */
  letGo() { this.bout.mechs[0] = this.me.mech = null; }

  /** Turns the machine over before it starts: q is a quaternion, and it is put down at x on what is lowest. */
  lay(q, x = 0) {
    for (const body of this.me.bodies) body.place([x, 0, 1], q);
    let low = Infinity;
    for (const [x, y, z] of corners(this.robot)) low = min(low, this.me.frame.toWorld([x, y, z])[2]);
    for (const body of this.me.bodies) body.place([body.pos[0], body.pos[1], 1 - low + 0.002], q);
  }

  shoot() {
    const { machines, props } = this.bout;
    this.frames.push({ t: this.t, poses: posesOf(machines[0]), against: machines[1] ? posesOf(machines[1]) : undefined, things: props.map((p) => posesOf(p)[0]) });
  }

  speed() { return hypot(this.me.frame.vel[0], this.me.frame.vel[1]); }
  yaw() { return this.me.frame.ang[2] * 360 / TAU; }
  rpm(link) { return this.me.w[link.index] * 60 / TAU; }
  free() { this.bout.free(); }
}

const idle = () => ({ drive: [0, 0, 0] });
// What a test orders, as the house pilot would give it to a machine that drives on oil
const gives = (robot, orders) => { const levers = Levers.of(robot); return levers ? (me) => { const out = { ...orders, set: { ...orders.set }, fire: [...(orders.fire ?? [])] }; levers.mind(me, out); return out; } : () => orders; };
export const OWN = Symbol('its own');
// The simulation counts a motor's heat from 0 (as warm as the room) to 1 (the winding burns): in °C.
const winding = (share) => 25 + 130 * share;
const posesOf = (m) => m.links.map((l) => (l.spin ? l.spin.angle : [...l.body.pos, ...l.body.quat]));
const corners = (robot) => robot.items.flatMap((item) => (item.sticker ? [] : (item.hulls ?? []).flatMap((hull) => {
  const out = [];
  for (let i = 0; i < hull.length; i += 3) out.push([hull[i], hull[i + 1], hull[i + 2]]);
  return out;
})));

const brokenOf = (rig) => rig.events.filter((e) => e.side === 0 && ['off', 'wire', 'drive', 'dead', 'smoke', 'fire', 'bend', 'hurt', 'bolt', 'chip', 'cutout'].includes(e.e));

/** What gave way on the machine during a test, in lines. */
export function brokenText(rig) {
  const list = brokenOf(rig);
  if (!list.length) return [];
  return ['It broke something of its own:', ...list.slice(0, 8).map((e) => `  ${n2(e.t)} s  ${e.say ?? `${e.item} ${e.e}`}`), ...(list.length > 8 ? [`  and ${list.length - 8} things more`] : [])];
}

/** Runs a rig, hands it to f, and always puts it away again. */
export const using = (robot, options, f) => borrow(new Rig(robot, options), f);

// =============================================================================================
// power

function testPower(robot, { watch }) {
  const driven = robot.links.slice(1).filter((l) => robot.drives.some((d) => d.to === l.index && d.type !== 'spring'));
  if (!driven.length) return { ok: false, text: 'Nothing on this machine is driven: there is no motor, servo, ram or latch that a drive connects to a link.' };
  const pilot = new Pilot(robot);
  const orders = blank();
  // An engine that turns pumps gets gas from whoever drives, and as it slows down the levers are eased off: idling or under all its pumps
  // can ask for it stalls, and then the test would say that nothing moves
  let pumping = [];
  const ease = (x) => (typeof x === 'number' ? x * min(1, ...pumping.map(({ engine }) => clamp(engine.rpm / engine.top / 0.25 - 2, 0, 1))) : x);
  const drives = () => ({ ...orders, set: { ...Object.fromEntries(pumping.map((u) => [u.id, 1])), ...(pumping.length ? Object.fromEntries(Object.entries(orders.set).map(([id, x]) => [id, ease(x)])) : orders.set) } });
  return using(robot, { brain: drives, watch }, (rig) => {
    if (isMech(robot)) rig.letGo();
    rig.clamp();
    rig.run(0.2);
    pumping = (rig.power.engines?.units ?? []).filter((u) => !u.boxes.length);
    if (pumping.length) rig.run(6, () => pumping.every((u) => u.engine.on && u.engine.rpm > 0.85 * u.engine.top));
    const full = rig.power.gauges().volts;
    const lines = [], numbers = { packVolts: full, links: {} };
    for (const link of driven) {
      if (watch.cut) break;
      const one = link.type === 'spin' ? turnOne(rig, link, orders) : moveOne(rig, link, orders, pilot);
      numbers.links[link.id] = one.numbers;
      lines.push(`${link.id.padEnd(12)} ${one.say}`);
    }
    const engines = rig.power.engines?.units ?? [];
    const before = engines.map(({ engine }) => engine.on);
    const faults = rig.power.faults();
    const all = everythingAtOnce(rig, robot, orders);
    // A starter can bring an engine back during the last run. Keep a real
    // interruption visible, but don't call a running engine stationary.
    engines.forEach(({ id, engine }, i) => {
      const rpm = round(engine.rpm);
      (numbers.engines ??= {})[id] = { on: engine.on, rpm };
      if (watch.cut) return;
      if (engine.on && rpm > 0) {
        const back = !before[i];
        const say = `${id}${back ? ' started again and' : ''} ran at ${rpm} rpm at the end.`;
        const stopped = faults.find((f) => f.item === id && /stands still/.test(f.say));
        if (stopped) stopped.say = `${id} was stopped before the last run. It finished at ${rpm} rpm.`;
        else lines.push(say);
      } else if (before[i]) {
        const fault = rig.power.faults().find((f) => f.item === id);
        if (fault && !faults.some((f) => f.say === fault.say)) faults.push(fault);
      }
    });
    numbers.together = all.numbers;
    return {
      ok: !faults.length, numbers,
      text: [
        `POWER-UP, on a stand ${isMech(robot) ? 'with nothing on the floor and its balance switched off' : 'with the wheels in the air'}. Pack at ${n1(full)} V.${paperNote(robot, full, numbers)} Every drive by itself:`, ...lines,
        '', ...all.lines, ...brokenText(rig),
        ...(faults.length ? ['', engines.length ? 'Problems during the test:' : 'Does not run:', ...faults.map((f) => `  ${f.say}`)] : ['', 'Everything that is driven runs.']),
      ].join('\n'),
    };
  });
}

// Data sheets count 3.7 V a cell; a full pack gives 4.2. Without a word about it that looks like a mistake.
function paperNote(robot, full, { links }) {
  const nominal = robot.circuit?.volts ?? 0;
  const faster = Object.values(links).some((l) => l?.sheetRpm > 0 && l.rpm > 1.03 * l.sheetRpm);
  return faster && nominal && full > 1.03 * nominal ? ` "On paper" counts with ${n1(nominal)} V, a full pack gives more, so it runs faster at first.` : '';
}

const blank = () => ({ drive: [0, 0, 0], set: {}, fire: [], retract: [] });
const motorsFor = (robot, link) => robot.drives.filter((d) => d.to === link.index && d.from !== null).map((d) => robot.items[d.from]?.id).filter(Boolean);

// The clutch a link hangs on, however many shafts further up, and the shaft that turns before it
function through(robot, link) {
  const body = new Anatomy(robot), of = robot.drives.filter((d) => d.to === link.index && !['spring', 'brake', 'latch'].includes(d.type));
  const { clutch } = body.clutchBehind(of.find((d) => d.type === 'clutch') ?? of[0]), wheel = clutch && body.flywheel(clutch, 1);
  return { ids: [clutch?.id, wheel?.id].filter(Boolean), say: wheel ? `${wheel.id} through ${clutch.id}` : '' };
}

/** The motors that turn a link, also when a shaft or two lie in between. */
function motorsBehind(robot, link, seen = new Set()) {
  if (seen.has(link)) return [];
  seen.add(link);
  return [...motorsFor(robot, link), ...robot.drives.filter((d) => d.to === link.index && d.from === null && d.fromLink > 0 && !['spring', 'brake', 'latch'].includes(d.type))
    .flatMap((d) => motorsBehind(robot, robot.links[d.fromLink], seen))];
}

// One rotating link at full throttle until it doesn't get any faster
function turnOne(rig, link, orders) {
  const ids = new Set(motorsBehind(rig.robot, link));
  const from = rig.t;
  const curve = [];
  const oil = { bar: 0, rpm: Infinity }, { units = [] } = rig.power.engines ?? {};
  let amps = 0, volts = Infinity;
  // The wheels of one gearbox run together: with only one of them asked for, the differential turns that one and the other stands
  const unit = units.find((u) => u.boxes.some((b) => b.sides.includes(link.index))), box = unit?.boxes.find((b) => b.sides.includes(link.index));
  // What hangs behind a clutch turns when the clutch is shut and the shaft before it runs
  const shut = through(rig.robot, link);
  orders.set = Object.fromEntries((box ? box.sides.map((k) => rig.robot.links[k].id) : [link.id, ...shut.ids]).map((id) => [id, 1]));
  rig.run(box ? 5 : link.wheel ? 1.2 : 12, () => {
    oil.bar = max(oil.bar, rig.power.oil?.bar ?? 0);
    oil.rpm = min(oil.rpm, ...units.map((u) => u.engine.rpm));
    const p = rig.power.probe();
    const mine = p.motors.filter((m) => ids.has(m.id));
    amps = max(amps, ...mine.map((m) => abs(m.amps)));
    volts = min(volts, p.batteries[0]?.volts ?? 0);
    curve.push([rig.t - from, abs(rig.rpm(link))]);
    const then = curve[curve.length - 31];
    return then && last(curve)[1] - then[1] < 0.003 * max(last(curve)[1], 30);
  });
  const end = rig.power.probe();
  const mine = end.motors.filter((m) => ids.has(m.id));
  const rpm = last(curve)[1];
  const running = max(0, ...mine.map((m) => abs(m.amps)));
  const took = curve.find((c) => c[1] > 0.9 * rpm)?.[0] ?? null;
  const warm = max(25, ...mine.map((m) => winding(m.temp ?? 0)));
  const geared = box && { gear: box.gear, rpm: unit.engine.rpm, on: unit.engine.on, other: max(0, ...box.sides.filter((k) => k !== link.index).map((k) => abs(rig.rpm(rig.robot.links[k])))) };
  orders.set = {};
  rig.run(0.15);
  const sheet = link.topRpm, by = shut.say || [...ids].join(' and ');
  const numbers = { rpm: round(rpm), sheetRpm: round(sheet), secondsTo90: r2(took), peakAmps: n0(amps), runningAmps: r1(running), motorVolts: r1(max(0, ...mine.map((m) => abs(m.volts)))), packLow: r1(volts) };
  const oiled = rig.power.oil?.movers.filter((m) => m.link?.id === link.id) ?? [];
  if (oiled.length) return onOil(rig, oiled, numbers, oil);
  if (box) return onGears(rig, unit, box, link, numbers, geared);
  const most = max(0, ...curve.map((c) => c[1])), pulls = rig.robot.drives.find((d) => d.from === null && d.fromLink === link.index && rig.robot.links[d.to]?.limits);
  if (rpm < 5 && most > 30 && pulls) return { say: `turns at up to ${n0(most)} rpm until ${rig.robot.links[pulls.to].id}, which it moves, is at its stop. ${by}: ${n0(amps)} A at the most.`, numbers: { ...numbers, rpm: round(most) } };
  if (rpm < 5) return { say: `does not turn. ${by}: ${n1(amps)} A at the most.`, numbers };
  const short = sheet > 0 && rpm < 0.9 * sheet ? `, ${pct(1 - rpm / sheet)} short: ${whySlow(rig, link, numbers, warm)}` : '';
  return {
    say: `${n0(rpm)} rpm, 90 % of it after ${n2(took)} s (on paper ${n0(sheet)}${short}). ${by}: ${n0(amps)} A pulling away, ${n1(running)} A running${warm > 60 ? `, ${n0(warm)} °C` : ''}. Pack down to ${n1(volts)} V.`, numbers,
  };
}

// Turned by an engine through a gearbox there are no volts either, but a gear and the engine's speed
function onGears(rig, unit, box, link, numbers, at) {
  const { rpm, sheetRpm, secondsTo90 } = numbers, by = `${unit.id} through ${box.id}`;
  for (const k of ['peakAmps', 'runningAmps', 'motorVolts', 'packLow']) delete numbers[k];
  Object.assign(numbers, { gear: at.gear, engineRpm: round(at.rpm) });
  const why = rig.power.faults().find((f) => f.link === link.id || f.item === unit.id)?.say.replace(/^[^:]*: /, '');
  // In the air an open differential lets the easier one run away at twice the speed while the other stands
  if (rpm < 5 && at.other > 5) return { say: `stands while the other wheel of ${box.id} does ${n0(at.other)} rpm: in the air a differential turns the one that goes easier. ${by}, in gear ${at.gear} at ${n0(at.rpm)} rpm.`, numbers };
  if (rpm < 5) return { say: `does not turn${why ? `: ${why}` : at.on ? '' : `: ${unit.id} does not run`}. ${by}, at ${n0(at.rpm)} rpm.`, numbers };
  return { say: `${n0(rpm)} rpm, 90 % of it after ${n2(secondsTo90)} s (on paper ${n0(sheetRpm)}). ${by}, in gear ${at.gear} at ${n0(at.rpm)} rpm.`, numbers };
}

// Turned by oil there are no volts and amperes to speak of, but bar, and what the engine makes of it
function onOil(rig, movers, numbers, at) {
  const { rpm, sheetRpm, secondsTo90 } = numbers, id = (k) => rig.robot.items[k].id, idles = Number.isFinite(at.rpm);
  Object.assign(numbers, { bar: round(at.bar), ...(idles ? { engineRpm: round(at.rpm) } : {}) });
  for (const k of ['peakAmps', 'runningAmps', 'motorVolts', 'packLow']) delete numbers[k];
  const why = movers.map((m) => rig.power.oil.whyNot(m)).find(Boolean);
  const by = `${movers.map((m) => id(m.item)).join(' and ')}: up to ${n0(at.bar)} bar${idles ? `, with the engine down to ${n0(at.rpm)} rpm` : ''}`;
  if (rpm < 5) return { say: `does not turn${why ? `: ${why}` : ''}. ${by}.`, numbers };
  const short = sheetRpm > 0 && rpm < 0.9 * sheetRpm ? `, ${pct(1 - rpm / sheetRpm)} short: the pumps give no more oil than that` : '';
  return { say: `${n0(rpm)} rpm, 90 % of it after ${n2(secondsTo90)} s (on paper ${n0(sheetRpm)}${short}). ${by}.`, numbers };
}

function whySlow(rig, link, { runningAmps, motorVolts }, warm) {
  const full = rig.robot.circuit?.fullVolts ?? 0;
  if (full && motorVolts < 0.85 * full) return `only ${n1(motorVolts)} V of ${n1(full)} reach the motor, so look at the controller, the wires and the pack`;
  if (warm > 100) return `the motor is at ${n0(warm)} °C`;
  if (runningAmps > 8) return `it still pulls ${n1(runningAmps)} A, so air or friction eats the rest`;
  return 'it was still gaining when the test ended';
}

// One arm, slide or flap: out and back
function moveOne(rig, link, orders, pilot) {
  const arm = pilot.body.weapons(0, [link.id], null)[0];
  if (!arm || arm.kind !== 'arm') return { say: 'has a drive, but nothing that says which way it goes.', numbers: {} };
  const at = () => rig.me.q[link.index] * (arm.slide ? 1000 : 360 / TAU);
  let start = at(), far = 0, amps = 0, best = 0, reached = null;
  let from = rig.t;
  const engines = (rig.power.engines?.units ?? []).map((u) => ({ u, low: u.engine.rpm }));
  const watchArm = () => {
    for (const e of engines) e.low = min(e.low, e.u.engine.rpm);
    const out = (at() - start) * arm.way;
    if (out > far) { far = out; reached = rig.t - from; }
    best = max(best, rig.me.w[link.index] * arm.way);
    amps = max(amps, rig.power.gauges().amps);
    return rig.t - from > 0.4 && rig.t - from - (reached ?? 0) > 0.3;
  };
  const give = (f) => { Object.assign(pilot, { out: blank(), t: rig.t, dt: 1 / 60, me: { links: {} } }); f(); Object.assign(orders, pilot.out); };
  if (arm.wheel) { give(() => pilot.armBack(arm, 0)); upToSpeed(rig, arm.wheel); from = rig.t; start = at(); }
  give(() => pilot.armOut(arm));
  rig.run(3, watchArm);
  const gas = rig.power.gauges().gas;
  // A joint of a mech may stand at that very stop already, or its ram turns it the other way when it comes out. What is driven travels when it is sent back;
  // what only sank by its own weight lies at its stop and stays there
  const sent = { from: at(), far: 0, left: rig.t, took: 0, best: 0 };
  if (arm.how !== 'latch') {
    give(() => pilot.armBack(arm, 1));
    rig.run(1.2, () => {
      const went = abs(at() - sent.from);
      if (went < 0.02 * arm.travel * (arm.slide ? 1000 : 360 / TAU)) sent.left = rig.t;
      if (went > sent.far) { sent.far = went; sent.took = rig.t - sent.left; }
      sent.best = max(sent.best, abs(rig.me.w[link.index]));
    });
  }
  Object.assign(orders, blank());
  const back = abs(at() - start) < 0.15 * max(far, 1e-6);
  const unit = arm.slide ? 'mm' : '°';
  const want = arm.travel * (arm.slide ? 1000 : 360 / TAU);
  const numbers = { moved: r1(far), unit, travel: r1(want), seconds: r2(reached), peakSpeed: r1(best), peakAmps: n0(amps), gasLeft: r2(gas) };
  const swift = (v) => (arm.slide ? `${n1(v)} m/s` : `${n0(v * 360 / TAU)} °/s, ${n1(v * link.radius)} m/s at the tip`), speed = swift(best);
  if (far < 0.03 * want && sent.far > 0.1 * want) return { say: `moves ${n0(sent.far)}${unit} from one stop to the other in ${n2(sent.took)} s, up to ${swift(sent.best)}. ${n0(amps)} A at the most.`, numbers: { ...numbers, moved: r1(sent.far), seconds: r2(sent.took), peakSpeed: r1(sent.best) } };
  if (far < 0.03 * want) return { say: `does not move${whyStill(rig, link, engines)}.`, numbers };
  const how = { gas: `The tank has ${pct(gas)} left after one shot.`, latch: 'The latch let go; winding it back is not part of this test.' }[arm.how] ?? `${n0(amps)} A at the most.`;
  return { say: `moves ${n0(far)}${unit}${far > 1.05 * want ? '' : ` of ${n0(want)}${unit}`} in ${n2(reached)} s, up to ${speed}. ${how}${back || arm.how === 'latch' ? '' : ' It did not come back all the way within 1.2 s.'}`, numbers };
}

/** Lets the wheel an arm takes its blow from run up, until it gets no faster. */
function upToSpeed(rig, wheel) {
  const link = rig.robot.links.find((l) => l.id === wheel.id), curve = [];
  rig.run(10, () => {
    curve.push(abs(rig.rpm(link)));
    return curve.length > 60 && last(curve) > 30 && last(curve) - curve.at(-31) < 0.01 * last(curve);
  });
}

// Why an arm stayed where it was, as far as the oil and the engine know
function whyStill(rig, link, engines) {
  const { oil } = rig.power, m = oil?.movers.find((x) => x.link?.id === link.id);
  if (!m) return '';
  const why = oil.whyNot(m), turns = m.section?.bank.pumps.map((p) => rig.robot.drives.find((d) => d.toItem === p.item)?.from) ?? null;
  const { u, low } = engines.find((e) => !turns || turns.includes(e.u.item)) ?? {};
  if (why) return `: ${why}`;
  if (u && low < 0.3 * u.engine.top) return `: ${u.id} stalled, its pumps ask for more than it gives`;
  return `: up to ${n0(oil.bar)} bar are not enough, or something holds it`;
}

// All drives together, a few seconds: what the pack and the wires say to that
function everythingAtOnce(rig, robot, orders) {
  orders.set = Object.fromEntries(robot.links.slice(1).filter((l) => l.type === 'spin' && l.topRpm > 0).map((l) => [l.id, 1]));
  if (!Object.keys(orders.set).length) return { lines: [], numbers: {} };
  const most = new Map();
  let low = Infinity, amps = 0;
  rig.run(4, () => {
    const p = rig.power.probe();
    low = min(low, p.batteries[0]?.volts ?? 0);
    amps = max(amps, p.batteries.reduce((s, b) => s + abs(b.amps), 0));
    for (const w of p.wires) {
      const m = most.get(w.id) ?? { amps: 0, drop: 0, temp: 25 };
      most.set(w.id, { amps: max(m.amps, abs(w.amps)), drop: max(m.drop, abs(w.drop)), temp: max(m.temp, w.copper, ...w.joints) });
    }
  });
  orders.set = {};
  const wires = robot.circuit.wires.filter((w) => most.has(w.id) && w.amps > 0).map((w) => ({ id: w.id, awg: w.awg, rated: w.amps, burst: w.burst, ...most.get(w.id) }));
  wires.sort((a, b) => b.amps / b.burst - a.amps / a.burst);
  const worst = wires.slice(0, 3);
  const over = wires.filter((w) => w.amps > w.rated && w.temp > 70);
  const lines = [
    `${isMech(robot) ? 'Whatever goes round' : 'All of them'} at full throttle for 4 s: ${n0(amps)} A at the peak, the pack sags to ${n1(low)} V.`,
    `The wires that work hardest: ${worst.map((w) => `${w.id} (${w.awg} AWG) ${n0(w.amps)} A of ${n0(w.rated)} steady and ${n0(w.burst)} for a moment, loses ${n2(w.drop)} V, ${n0(w.temp)} °C`).join('; ')}.`,
  ];
  if (over.length) lines.push(`Too thin for this: ${over.map((w) => w.id).join(', ')}. A thicker gauge, or less current.`);
  return { lines, numbers: { peakAmps: n0(amps), lowVolts: r1(low), wires: worst.map((w) => ({ ...w, amps: n0(w.amps), drop: r2(w.drop), temp: n0(w.temp) })) } };
}

// =============================================================================================
// drive

function testDrive(robot, { watch }) {
  const body = new Anatomy(robot);
  const walks = !!robot.design?.driver?.moves;
  if (!body.wheels.length && !walks) {
    return { ok: false, text: 'No wheel is driven, and driver.moves does not say which links make it go. {"forward": {"crank_l": 1, "crank_r": 1}, "left": {"crank_l": -1, "crank_r": 1}} would, for a machine on cranks.' };
  }
  const go = sprint(robot, watch);
  const turn = pirouette(robot, watch);
  const numbers = { ...go.numbers, ...turn.numbers };
  const lines = ['DRIVE, on the box floor, full throttle from a standstill.', ...go.lines, ...turn.lines, ...driveTheory(robot, body, numbers)];
  if (go.numbers.nose < 0.4) {
    // At full throttle it falls over. What it does at the speed its driver uses is what counts then.
    const share = clamp(Number(houseSettings(robot.design?.driver).speed) || 0.4, 0.1, 0.9);
    const slow = sprint(robot, watch, share);
    lines.push(`Full throttle makes it fall over. At ${pct(share)} throttle: ${slow.numbers.nose < 0.4 ? 'it still falls' : `${n2(slow.numbers.topSpeed)} m/s, and it stays up`}. Set driver.speed to what it can take.`);
    numbers.slower = { throttle: share, ...slow.numbers };
  }
  return { ok: go.numbers.topSpeed > 0.1, text: lines.join('\n'), numbers, frames: [...go.frames, ...turn.frames.slice(-2)] };
}

// m, the box a machine is meant for: the tests stand in the same one as its fights
export const boxOf = (robot) => (robot.limits ?? limitsOf(robot.design)).arena.box;
// Distances on the bench are for a machine of 13.6 kg, half a metre long.
export const longOf = (robot) => clamp(scaleOf(robot.mass).L, 0.3, 6);

function sprint(robot, watch, throttle = 1) {
  const orders = blank();
  const L = longOf(robot), far = boxOf(robot) / 2 - 0.5 * L;
  return using(robot, { brain: gives(robot, orders), places: [{ x: -far, y: 0, heading: 0 }], watch }, (rig) => {
    rig.run(0.3);
    rig.shoot();
    const start = rig.me.frame.com, from = rig.t, h0 = rig.me.heading();
    const rests = restsOn(rig);
    const curve = [];
    let up = 1, at1 = null, topped = null, spinning = 0;
    orders.drive = [throttle, 0, 0];
    const stopAt = far - 0.9 * L;
    rig.run(6, () => {
      const [x, y] = rig.me.frame.com;
      const gone = hypot(x - start[0], y - start[1]);
      curve.push([rig.t - from, rig.speed(), gone]);
      up = min(up, rig.me.up());
      if (abs(wheelSpeed(rig)) > 1.4 * rig.speed() + 0.3) spinning++;
      if (gone > 1 && at1 === null) { at1 = rig.t - from; rig.shoot(); }
      return x > stopAt || abs(y) > far || x < start[0] - 0.3;
    });
    const top = max(...curve.map((c) => c[1]));
    topped = curve.find((c) => c[1] > 0.9 * top)[0];
    const [x, y] = rig.me.frame.com;
    const straight = angle(rig.me.heading() - h0);
    const backwards = x < start[0] - 0.1;
    const amps = rig.power.gauges().amps;
    const rolls = wheelSpeed(rig);
    // and stop again
    const [bx, by] = [x, y], v = rig.speed(), t0 = rig.t;
    rig.shoot();
    orders.drive = [0, 0, 0];
    rig.run(2, () => rig.speed() < 0.1);
    const halt = hypot(rig.me.frame.com[0] - bx, rig.me.frame.com[1] - by);
    const numbers = { topSpeed: r2(top), secondsTo90: r2(topped), secondsTo1m: at1 && r2(at1), drift: r1(straight), stops: r2(halt), nose: r2(up), amps: r1(amps), backwards, wheels: r2(rolls), restsOn: rests };
    const lines = [
      top < 0.1 ? 'It does not get anywhere.' : `${n2(top)} m/s at the most, 90 % of it after ${n2(topped)} s${at1 ? `; the first metre takes ${n2(at1)} s` : ''}.`,
      `Letting go at ${n1(v)} m/s it rolls on for ${n2(halt)} m, ${n1(rig.t - t0)} s.`,
    ];
    if (backwards) lines.push('It drives BACKWARDS when told to go forwards. Two motor leads swapped on the drive motors turns it round, or driver front: 180 if that is the end you want in front.');
    if (abs(straight) > 12 && top > 0.1) lines.push(`It pulls to the ${straight > 0 ? 'left' : 'right'}: ${n0(abs(straight))}° off after ${n1(last(curve)[2])} m. ${spinning > 0.5 * curve.length
      ? 'Its wheels spin all the while, and a spinning wheel holds no direction: the smallest difference turns the machine. More weight on the driven wheels, better tyres or a slower gearbox hold it straight.'
      : 'One side is slower or carries less weight.'} The pilot steers against that.`);
    if (up < 0.9 && up >= 0.4) lines.push(`It lifts its nose or leans over by ${n0(Math.acos(clamp(up, -1, 1)) * 360 / TAU)}° when it pulls away. More weight in front, or a softer start.`);
    return { numbers, lines, frames: rig.frames };
  });
}

/** What touches the floor besides the wheels, while it stands still. */
function restsOn({ me, robot }) {
  const wheels = new Set(me.wheels.map((w) => w.link));
  const low = [];
  for (const item of robot.items) {
    const link = me.links[item.link];
    if (item.sticker || !link?.body || wheels.has(link)) continue;
    for (const hull of item.hulls ?? []) {
      let z = Infinity;
      for (let i = 0; i < hull.length; i += 3) z = min(z, link.body.toWorld([hull[i], hull[i + 1], hull[i + 2]])[2]);
      if (z < 0.0015) { low.push(item.id); break; }
    }
  }
  return low;
}

/** How fast the treads run, in m/s: the slowest wheel counts. */
function wheelSpeed({ me }) {
  const speeds = me.wheels.map((w) => abs(me.w[w.link.index]) * (w.link.def.radius || 0));
  return speeds.length ? min(...speeds) : 0;
}

function slipText({ wheels, topSpeed, restsOn: rests }) {
  const where = rests.length ? ` Besides the wheels it stands on ${listed(rests)}, which take weight off them and rub.` : '';
  return `The wheels turn at ${n1(wheels)} m/s and the machine moves at ${n1(topSpeed)}: they slip.${where} `
    + 'More weight over the wheels (pack, motors), a smooth uhmw skid where it touches down, or a second pair of wheels.';
}

const listed = (ids) => (ids.length > 4 ? `${ids.slice(0, 4).join(', ')} and ${ids.length - 4} more` : ids.join(', ').replace(/, ([^,]*)$/, ' and $1'));

const angle = (rad) => { let d = rad * 360 / TAU; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };

function pirouette(robot, watch) {
  const orders = blank();
  return using(robot, { brain: gives(robot, orders), watch }, (rig) => {
    rig.run(0.3);
    const at = rig.me.frame.com, from = rig.t;
    let turned = 0, best = 0, half = null, up = 1, before = rig.me.heading();
    orders.drive = [0, 1, 0];
    rig.run(3, () => {
      turned += angle(rig.me.heading() - before);
      before = rig.me.heading();
      best = max(best, abs(rig.yaw()));
      up = min(up, rig.me.up());
      if (half === null && abs(turned) > 180) { half = rig.t - from; rig.shoot(); }
      return abs(turned) > 1080;
    });
    const strays = hypot(rig.me.frame.com[0] - at[0], rig.me.frame.com[1] - at[1]);
    rig.shoot();
    const numbers = { turnRate: n0(best), halfTurn: half && r2(half), leansWhileTurning: r2(up), turnsWrongWay: turned < -20 };
    const lines = [abs(turned) < 20 ? 'It does not turn on the spot.' : `Turning on the spot: up to ${n0(best)} °/s, half a turn in ${half ? `${n2(half)} s` : 'more than 3 s'}${strays > 0.25 ? `, straying ${n2(strays)} m` : ''}.`];
    if (turned < -20) lines.push('It turns RIGHT when told to turn left. The two sides are wired or mirrored the wrong way round.');
    if (up < 0.85) lines.push(`It leans over by ${n0(Math.acos(clamp(up, -1, 1)) * 360 / TAU)}° while turning. Lower weight or wider wheels.`);
    return { numbers, lines, frames: rig.frames };
  });
}

function driveTheory(robot, body, got) {
  if (!body.wheels.length) return [`On paper: legs and cranks have no sheet speed. ${got.topSpeed} m/s is what it does.`];
  const top = min(...body.wheels.map((w) => w.top));
  const grip = min(...body.wheels.map((w) => w.grip));
  const lines = [`On paper: ${n1(top)} m/s from the motors, and tyres that hold ${n2(grip)} of the weight on them.`];
  if (got.topSpeed < 0.75 * top) {
    lines.push(got.wheels > 2 * got.topSpeed + 0.5 ? slipText(got)
      : got.secondsTo90 > 1.2 ? 'It is geared too high for this box or too weak: it runs out of floor before it runs out of revs. A lower gear gets there sooner.'
      : got.topSpeed < 0.3 * top ? 'Far below that: look for wheels that don\'t touch the floor (skids or a belly that carry the weight), a side that doesn\'t run, or a drive that slips.'
        : 'The rest goes into slip and friction, or into a skid that rubs.');
  }
  return lines;
}

// =============================================================================================
// weapon

function weaponsOf(robot) {
  const settings = houseSettings(robot.design?.driver);
  const pilot = new Pilot(robot);
  pilot.adopt({ ...settings });
  return { pilot, settings, list: pilot.weapons };
}

/** What strikes by itself on a mech: rotors, and what gas or a spring throws. Its limbs are struck with by words, see benchmech.js. */
export function struck(robot, watch) {
  const flywheels = new Set([robot.design.mech.gyros ?? []].flat().map((g) => g.wheel));
  return weaponsOf(robot).list.filter((w) => !flywheels.has(w.id) && (w.kind === 'spin' ? !robot.links[w.index].wheel : ['gas', 'latch', 'clutch'].includes(w.how)))
    .map((w) => ({ id: w.id, ...(w.kind === 'spin' ? spinTest : swingTest)(robot, w, watch) }));
}

function testWeapon(robot, { watch }) {
  const { list } = weaponsOf(robot);
  if (!list.length) return { ok: false, text: 'There is no weapon here: no driven link apart from the wheels. A wedge or a ram plate needs none; test "hit" shows what a push does.' };
  const all = list.map((w) => (w.kind === 'spin' ? spinTest(robot, w, watch) : swingTest(robot, w, watch)));
  return {
    text: all.map((a) => a.text).join('\n\n'), numbers: Object.fromEntries(all.map((a, k) => [list[k].id, a.numbers])),
    frames: all[0].frames, ok: all.every((a) => a.ok),
  };
}

function spinTest(robot, weapon, watch) {
  const { pilot, settings } = weaponsOf(robot);
  const link = robot.links[weapon.index];
  const brain = (me, foe, arena, t) => pilot.stand(me, arena, t, settings);
  return using(robot, { brain, watch }, (rig) => {
    const curve = [], start = rig.me.frame.com;
    let amps = 0, volts = Infinity, yaw = 0, up = 1, hop = 0;
    rig.shoot();
    rig.run(12, () => {
      const g = rig.power.gauges();
      amps = max(amps, g.amps); volts = min(volts, g.volts);
      yaw = max(yaw, abs(rig.yaw())); up = min(up, rig.me.up());
      if (rig.t > 0.3) hop = max(hop, abs(rig.me.frame.vel[2]));
      curve.push([rig.t, abs(rig.rpm(link))]);
      const then = curve[curve.length - 61];
      return then && last(curve)[1] > 100 && last(curve)[1] - then[1] < 0.006 * last(curve)[1];
    });
    rig.shoot();
    const top = max(...curve.map((c) => c[1]));
    const to = (share) => curve.find((c) => c[1] >= share * top)?.[0];
    const J = (rpm) => 0.5 * weapon.inertia * (rpm * TAU / 60) ** 2;
    const tip = top * TAU / 60 * weapon.radius;
    const temps = rig.power.probe().motors.filter((m) => motorsFor(robot, link).includes(m.id)).map((m) => winding(m.temp));
    const strays = hypot(rig.me.frame.com[0] - start[0], rig.me.frame.com[1] - start[1]);
    const numbers = {
      rpm: round(top), sheetRpm: round(link.topRpm), secondsTo50: r2(to(0.5)), secondsTo90: r2(to(0.9)), energyJ: round(J(top)), tipSpeed: r1(tip),
      energyAt1s: round(J(curve.find((c) => c[0] >= 1)?.[1] ?? top)), energyAt2s: round(J(curve.find((c) => c[0] >= 2)?.[1] ?? top)),
      peakAmps: n0(amps), lowVolts: r1(volts), motorTemp: n0(max(25, ...temps)), chassisYaw: n0(yaw), chassisHop: r2(hop), strays: r2(strays),
      curve: thin(curve, 24).map(([t, x]) => [r2(t), round(x)]),
    };
    const dead = top < 0.05 * max(link.topRpm, 60);
    const lines = [
      `${weapon.id.toUpperCase()}, spinning up on the floor with ${isMech(robot) ? 'its balance' : 'the pilot'} holding the machine still.`,
      ...scrapes(robot, rig, weapon),
      dead ? `It does not get going: ${rig.power.faults().find((f) => f.link === link.id)?.say ?? 'the motor is too weak to turn it'}.`
        : `${n0(top)} rpm: half of it after ${n1(to(0.5))} s, 90 % after ${n1(to(0.9))} s. ${n0(tip)} m/s at the edge, ${n0(J(top))} J. After 1 s it holds ${numbers.energyAt1s} J, after 2 s ${numbers.energyAt2s} J.${last(curve)[1] < 0.3 * top ? ` Then something stops it: ${n0(last(curve)[1])} rpm at the end.` : ''}`,
      `rpm over time: ${spark(curve.map((c) => c[1]))} (${n1(last(curve)[0])} s)`,
      `Up to ${n0(amps)} A, the pack sags to ${n1(volts)} V, the motor is at ${numbers.motorTemp} °C afterwards (it burns out at ${winding(1)}).`,
      ...(dead ? [] : spinTheory(robot, rig, weapon, link, numbers, up)), ...brokenText(rig),
    ];
    return { text: lines.join('\n'), numbers, frames: rig.frames, ok: !dead };
  });
}

function spinTheory(robot, rig, weapon, link, got, up) {
  // Of the energy, what hangs on the rotor by hinges is told apart.
  const more = weapon.inertia / max(link.axisInertia, 1e-9);
  const lines = [`On paper: ${n0(link.topRpm)} rpm${link.spinUp ? ` in ${n1(link.spinUp)} s` : ''}, ${n0(weapon.energy)} J${more > 1.15 ? `, of which ${n0(weapon.energy * (1 - 1 / more))} J in what hangs on it` : ''}.`];
  const touches = strikesOf(robot, rig, weapon).length > 0 || tooDeep(robot, weapon);
  if (got.rpm < 0.88 * link.topRpm) lines.push(`${pct(1 - got.rpm / link.topRpm)} less than that: ${touches ? 'what it hits takes the rest' : got.motorTemp > 100 ? 'the motor gets too hot' : got.curve.length && got.secondsTo90 > 8 ? 'it was still gaining when the test ended' : 'air drag and bearings take the rest, and they grow with the square of the speed'}.`);
  if (got.chassisYaw > 200) lines.push(`Its motor turns the chassis the other way: up to ${got.chassisYaw} °/s here. More grip further out, or a gentler spin-up, holds it.`);
  const off = (link.imbalance ?? 0) * 1e6;
  if (got.chassisHop > 0.12 || up < 0.96) {
    lines.push(`It shakes the machine: ${r2(got.chassisHop)} m/s up and down. ${touches ? 'That is from what it hits.' : off < 20 ? 'The rotor is balanced, so look at what drives it: a torque that rocks the machine, or soft wheels.'
      : `The rotor is out of balance by ${n1(off / 1000)} kg·mm; take material off the heavy side.`}`);
  }
  const gyro = rig.me && gyroLimit(robot, rig, weapon);
  if (gyro?.cancels) lines.push('Gyroscope: the rotors turn against each other and cancel out, so it can turn as fast as it likes.');
  else if (gyro?.stance < 700) lines.push(`Gyroscope: at this speed, turning faster than about ${n0(gyro.stance)} °/s lifts one side off the floor. The house pilot stays below that.`);
  const teeth = robot.links[weapon.index].sweep?.slabs?.reduce((best, s) => ((s.r > (best?.r ?? 0)) ? s : best), null)?.teeth;
  if (teeth > 0) {
    const bite = (v) => v * 1000 / (got.rpm / 60 * teeth);
    lines.push(`Bite: ${teeth} ${teeth === 1 ? 'tooth' : 'teeth'} a turn, so closing at 3 m/s each one can reach ${n1(bite(3))} mm deep, at 6 m/s ${n1(bite(6))} mm.${bite(5) < 2.5 ? ' That is little: fewer teeth or less speed bites, more only scratches.' : ''}`);
  }
  return lines;
}

/** The rotor's own blows at the floor, a wall or the lid while it only had to spin. */
const strikesOf = (robot, rig, weapon) => rig.events.filter((e) => e.e === 'hit' && e.on === 0 && e.by === null && robot.items.find((i) => i.id === e.item)?.link === weapon.index);

/** What the rotor touches, said before anything else: a rotor that scrapes shakes, slows down and breaks things, and no balancing cures that. */
function scrapes(robot, rig, weapon) {
  const lines = [];
  const hits = strikesOf(robot, rig, weapon);
  if (hits.length) {
    const worst = hits.reduce((a, b) => (b.J > a.J ? b : a)), first = hits[0];
    const spot = rig.me.frame.toLocal(first.at).map((x) => round(x * 1000));
    const what = { floor: 'the floor', wall: 'the wall', roof: 'the roof' }[first.how] ?? `the ${first.how}`;
    lines.push(`IT HITS ${what.toUpperCase()}: ${first.item} at ${n2(first.t)} s, near [${spot.join(', ')}], up to ${n0(worst.J)} J a blow. It reaches ${n0(weapon.radius * 1000)} mm from its axle, which sits ${n0(robot.links[weapon.index].at[2] * 1000 - lowest(robot))} mm above the floor. Raise the axle or make it smaller.`);
  }
  // Stood on the floor by its teeth it does not even strike: it leans on them and stands still.
  const deep = !hits.length && tooDeep(robot, weapon);
  if (deep) lines.push(`IT STANDS ON THE FLOOR. ${deep.say}`);
  const own = robot.problems?.find((p) => p.level !== 'note' && p.say.startsWith(`${weapon.id}: hits `));
  if (own) lines.push(`IT HITS ITS OWN MACHINE. ${own.say} The test lets it pass through, a fight would not.`);
  return lines;
}

const tooDeep = (robot, weapon) => robot.problems?.find((p) => p.say.startsWith(`${weapon.id}: reaches `) && /below the floor/.test(p.say));

/** Height of the lowest point of the machine as it is drawn, mm. */
const lowest = (robot) => 1000 * min(...corners(robot).map((p) => p[2]));

/**
 * deg/s at which H·Ω gets as big as what holds the machine down. Every rotor counts, with the way it turns: two that
 * turn against each other leave nothing to feel.
 */
function gyroLimit(robot, rig, weapon) {
  if (weapon.level < 0.3) return null;
  const body = new Anatomy(robot);
  let H = [0, 0, 0], all = 0;
  for (const w of weaponsOf(robot).list) {
    if (w.kind !== 'spin') continue;
    const h = w.inertia * rig.me.w[w.index];
    H = H.map((x, k) => x + h * w.axis[k]);
    all += abs(h);
  }
  const roll = abs(H[1]) / max(body.halfWide, 0.03), pitch = abs(H[0]) / max(body.halfLong, 0.03);
  return { stance: body.mass * G / max(roll, pitch, 1e-9) * 360 / TAU, cancels: all > 0 && hypot(H[0], H[1]) < 0.2 * all };
}

function swingTest(robot, weapon, watch) {
  const { pilot, settings } = weaponsOf(robot);
  const link = robot.links[weapon.index];
  let fire = false;
  const brain = (me, foe, arena, t) => {
    const out = pilot.stand(me, arena, t, settings);
    const arm = pilot.arms.find((a) => a.id === weapon.id);
    if (fire && arm) { delete out.set[arm.id]; delete out.set[arm.winder]; out.retract = out.retract.filter((x) => x !== arm.trigger); pilot.armOut(arm); }
    return out;
  };
  return using(robot, { brain, watch }, (rig) => {
    rig.run(0.5);
    // A winch has to give its rope some slack first.
    const rope = pilot.arms.find((a) => a.id === weapon.id)?.rope;
    if (rope) rig.run(4, () => rope.paid >= rope.needs);
    if (weapon.wheel) upToSpeed(rig, weapon.wheel);
    rig.shoot();
    const q0 = rig.me.q[link.index], from = rig.t, z0 = rig.me.frame.com[2];
    let far = 0, at = 0, best = 0, amps = 0, up = 1, hop = 0;
    fire = true;
    let middle = false;
    rig.run(2, () => {
      const out = (rig.me.q[link.index] - q0) * weapon.way;
      if (out > far + 1e-4) { far = out; at = rig.t - from; }
      if (!middle && out > 0.5 * weapon.travel) { middle = true; rig.shoot(); }
      best = max(best, rig.me.w[link.index] * weapon.way);
      amps = max(amps, rig.power.gauges().amps);
      up = min(up, rig.me.up()); hop = max(hop, rig.me.frame.com[2] - z0);
      return rig.t - from > 0.6 && rig.t - from - at > 0.35;
    });
    rig.shoot();
    const gas1 = rig.power.gauges().gas;
    fire = false;
    const t1 = rig.t;
    const home = rig.run(6, () => abs(rig.me.q[link.index] - q0) < 0.06 * weapon.travel && (!rope || rope.paid >= rope.needs));
    const back = rig.t - t1;
    const tip = weapon.slide ? best : best * link.radius;
    const J = weapon.slide ? 0.5 * link.mass * best ** 2 : 0.5 * link.axisInertia * best ** 2;
    const unit = weapon.slide ? 'mm' : '°', k = weapon.slide ? 1000 : 360 / TAU;
    const numbers = { travel: r1(far * k), seconds: r2(at), tipSpeed: r1(tip), energyJ: round(J), backSeconds: home ? r2(back) : null, peakAmps: n0(amps), gasPerShot: r2(1 - gas1), hop: r2(hop), job: weapon.job };
    const dead = far < 0.03 * weapon.travel;
    const what = { strike: `comes down ${n0(weapon.reach * 1000)} mm in front of the centre of mass`, lift: `lifts from ${n0(weapon.reach * 1000)} mm in front of the centre of mass`, stab: `stabs out to ${n0(weapon.reach * 1000)} mm`, other: 'moves' }[weapon.job];
    const lines = [
      `${weapon.id.toUpperCase()}, struck at nothing. The pilot reads it as an arm that ${what}.`,
      dead ? `It does not move: ${rig.power.faults().find((f) => f.link === link.id)?.say ?? 'whatever drives it is too weak or held fast'}.`
        : `${n0(far * k)}${unit} of ${n0(weapon.travel * k)}${unit} in ${n2(at)} s, ${n1(tip)} m/s at the tip, ${n0(J)} J in the arm.`,
      home ? `Back at rest ${n1(back)} s later, so a blow every ${n1(at + back)} s.` : dead ? '' : 'It was not back at rest 6 s later. What brings it home?',
      weapon.how === 'gas' ? `One shot takes ${pct(1 - gas1)} of the gas: about ${n0(1 / max(1 - gas1, 0.005))} of them, each weaker than the last.` : `Up to ${n0(amps)} A.`,
      hop > 0.01 ? `The machine itself jumps ${n0(hop * 1000)} mm.` : up < 0.97 ? 'It rocks the machine.' : 'The machine stays put.',
    ].filter(Boolean);
    lines.push(...brokenText(rig));
    const worth = scaleOf(robot.mass).J;
    if (!dead && weapon.job === 'strike' && J < 60 * worth) lines.push(`That is a tap: ${n0(150 * worth)} J and more dent things that weigh what it weighs. A lower gear ratio, a heavier head or more travel before it lands.`);
    return { text: lines.join('\n'), numbers, frames: rig.frames, ok: !dead };
  });
}

// =============================================================================================
// hit

// A box of 7 mm plate on four feet, filled up to the weight of the machine that is tested, and as big as goes with it
function dummyOf(kg) {
  const { CrossSection, Manifold } = geometry.wasm(), { L } = scaleOf(kg);
  const plate = (w, h, z) => CrossSection.square([w, w], true).extrude(h, 0, 0, [1, 1]).translate([0, 0, z]);
  const box = plate(320, 110, 12).subtract(plate(306, 98, 18));
  const foot = Manifold.cylinder(12.5, 14, 14, 20);
  const feet = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => foot.translate([a * 130, b * 130, 0]));
  return propRobot({ id: 'dummy', solid: feet.reduce((all, f) => all.add(f), box).scale(L), material: 'al6061', mass: kg, colour: '#c9a24a' });
}

function testHit(robot, { watch, against, limits }) {
  const other = against ? (against.joints ? against : compile(against, { limits })) : null;
  const kg = Number(robot.mass.toPrecision(2));                    // something as heavy as itself to hit
  const thing = other ? null : dummyOf(kg);
  const name = other ? other.name : `a dummy of ${kg} kg (a box of ${Math.max(1, Math.round(7 * scaleOf(kg).L))} mm aluminium)`;
  const settings = houseSettings(robot.design?.driver);
  const brain = new Brain(robot, 0);
  brain.pilot.counted = false;
  let rig = null;
  const ask = (me, foe, arena, t) => brain.tick(me, foe ?? nearestThing(rig, me), arena, t);
  const L = longOf(robot);
  const spot = { x: -1.6 * L, y: 0, heading: -(settings.front ?? 0) * TAU / 360 };
  return using(robot, { brain: { tick: ask, logs: [], dispose() { brain.dispose(); } }, other, places: [spot, { x: L, y: 0, heading: 0.6 }], props: thing ? [{ robot: thing, x: L, y: 0, z: 0.0005, heading: 0.6 }] : [], watch }, (r) => {
    rig = r;
    const target = () => (other ? rig.bout.machines[1] : rig.bout.props[0]);
    const rotors = brain.pilot.body.weapons(settings.front ?? 0, settings.weapons ?? null, settings.moves).filter((w) => w.kind === 'spin');
    const seen = { fly: 0, high: 0, first: null, spin: 0, stored: [] };
    rig.shoot();
    rig.run(16, () => {
      const f = target().frame;
      const hits = strikes(rig);
      seen.stored.push([rig.t, ...rotors.map((w) => 0.5 * w.inertia * rig.me.w[w.index] ** 2)]);
      if (!hits.length) return false;
      if (seen.first === null) { seen.first = rig.t; rig.shoot(); }
      seen.fly = max(seen.fly, hypot(...f.vel));
      seen.high = max(seen.high, f.com[2]);
      const since = rig.t - seen.first;
      if (since > 0.12 && rig.frames.length < 3) rig.shoot();
      if (since > 0.35 && rig.frames.length < 4) rig.shoot();
      return since > 1.5;
    });
    rig.shoot();
    return hitText(rig, { name, seen, rotors, target: target(), brain, thing });
  });
}

const strikes = (rig) => rig.events.filter((e) => e.e === 'hit' && e.by === 0 && e.on !== null && e.on !== 0 && e.J >= 3 * Math.min(1, scaleOf(rig.robot.mass).J));

function hitText(rig, { name, seen, rotors, target, brain, thing }) {
  const hits = strikes(rig);
  const picture = strip(rig, thing ? [thing] : []);
  if (!hits.length) {
    return { ok: false, text: `HIT: it never struck ${name} in ${n0(rig.t)} s. The pilot was ${brain.pilot.doing}. Test "drive" and "weapon" first.`, numbers: { hits: 0 }, frames: rig.frames, picture };
  }
  const best = hits.reduce((a, b) => (b.J > a.J ? b : a));
  const total = hits.reduce((s, h) => s + h.J, 0);
  const mine = brokenOf(rig);
  const rest = rig.bout.damage.hurtOf(target);
  // The rotor that gave the best strike, and what it held right before and right after that one.
  const by = rig.robot.items.find((i) => i.id === best.with)?.link;
  const n = max(0, rotors.findIndex((w) => w.index === by));
  const main = rotors[n];
  const held = (row) => row?.[n + 1] ?? 0;
  const before = held(seen.stored.findLast((r) => r[0] < best.t - 0.002)), kept = held(seen.stored.find((r) => r[0] > best.t + 0.01) ?? last(seen.stored));
  const J = main ? before - kept : 0;
  const numbers = {
    first: r2(seen.first), hits: hits.length, bestJ: round(best.J), bestNs: r1(best.Ns), totalJ: round(total), how: best.how, targetSpeed: r1(seen.fly),
    targetHeight: r2(seen.high), rotorBefore: round(before), rotorAfter: round(kept), targetHurt: r2(rest), ownDamage: mine.length,
  };
  const how = { bite: 'a clean bite', skid: 'a skid: the edge slid along without digging in', slam: 'a blow with a blunt face', pierce: 'a point that went in', crush: 'a squeeze' }[best.how] ?? best.how;
  const lines = [
    `HIT on ${name}, standing still, driven in by the pilot.`,
    `First contact after ${n1(seen.first)} s. The best of ${hits.length} ${hits.length === 1 ? 'strike' : 'strikes'}: ${n0(best.J)} J, ${n1(best.Ns)} N·s, by ${best.with ?? 'the body'} on ${best.item ?? 'it'}: ${how}. ${n0(total)} J altogether.`,
    `The target left at up to ${n1(seen.fly)} m/s${seen.high > 0.15 ? ` and its middle rose to ${n2(seen.high)} m` : ''}.`,
  ];
  if (main && main.index === by) lines.push(`${main.id} held ${n0(before)} J right before that strike and ${n0(kept)} J right after, so it gave ${n0(max(0, J))} J. ${J > 1.15 * best.J ? 'What the strike did not use up threw the two machines apart.' : J < 0.85 * best.J ? 'The rest of the strike came out of the charge.' : ''}`.trim());
  else if (main) lines.push(`That was not a rotor: ${rotors.map((w) => w.id).join(' and ')} never got a better strike in.`);
  if (main && best.J < 0.12 * before) lines.push(`Little of what it stores arrives. ${best.how === 'skid' ? 'The teeth come round so fast that the target can\'t get between them: fewer teeth, fewer rpm or a faster approach.' : 'The target was pushed away or the edge met it flat: look at where the tooth lands and at the approach speed.'}`);
  if (!main && best.J < 40 * scaleOf(rig.robot.mass).J) {
    lines.push(brain.pilot.arms?.length ? 'A light blow for an arm. Test "weapon" shows how fast it is when it lands and what holds it back.'
      : 'No more than a push. A wedge wins by lifting and shoving: test "spar" shows whether that works.');
  }
  if (best.r) lines.push(`The corner that struck was ${best.r} mm round, ${best.w} mm of it.`);
  for (const e of new Map(rig.events.filter((x) => x.e === 'edge' && x.side === 0).map((x) => [`${x.item} ${x.how}`, x])).values()) lines.push(`${e.say[0].toUpperCase()}${e.say.slice(1)}.`);
  lines.push(...(mine.length ? brokenText(rig) : ['Nothing on your own machine gave way.']));
  return { text: lines.join('\n'), numbers, frames: rig.frames, picture };
}

// =============================================================================================
// flip

const HALF = Math.SQRT1_2;
/** How a machine can be put down: quaternions that turn that side to the floor. */
export const POSES = { back: [1, 0, 0, 0], left: [-HALF, 0, 0, HALF], right: [HALF, 0, 0, HALF], nose: [0, HALF, 0, HALF], tail: [0, -HALF, 0, HALF] };
export const SIDES = { back: 'its back', left: 'its left side', right: 'its right side', nose: 'its nose', tail: 'its tail' };

function testFlip(robot, { watch, seconds }) {
  const span = clamp(Number(seconds) || 9, 2, 20);
  const all = Object.fromEntries(Object.keys(POSES).map((side) => [side, laid(robot, POSES[side], side === 'back' ? span : min(span, 7), watch)]));
  const { back } = all;
  const stays = Object.keys(all).filter((side) => !all[side].ok).map((side) => SIDES[side]);
  const lines = ['FLIP: put down five ways, with its own pilot at work.', ...Object.entries(all).map(([side, s]) => `On ${SIDES[side]}: ${s.say}`)];
  lines.push(stays.length ? `It gets no further from ${listed(stays)}. A machine that stays put is counted out after a few seconds.` : 'However it lands, it keeps going.');
  for (const [side, s] of Object.entries(all)) if (s.logs.length) lines.push('', `Log, on ${SIDES[side]}:`, ...clipped(s.logs, 12));
  const fine = back.ok;
  if (!fine) {
    lines.push('What gets machines up again: wheels that stick out above and below, so that it drives either way up; an arm or flipper that pushes against the floor on the side where the weight is (name it as `right` in the driver); a hoop or a rounded top that it rolls off; a heavy rotor started and stopped hard.');
  }
  return {
    ok: fine, text: lines.join('\n'), frames: back.frames,
    numbers: { rights: back.righted, seconds: back.seconds, drivesInverted: back.drives, leftSide: all.left.righted, rightSide: all.right.righted, nose: all.nose.ok, tail: all.tail.ok },
  };
}

function laid(robot, q, seconds, watch) {
  const brain = new Brain(robot, 0);
  // Somebody has to be there to get up for, though out of reach.
  const far = { x: 3, y: 0.2, z: 0.05, vx: 0, vy: 0, vz: 0, heading: 180, up: 1, speed: 0, spin: 0, stuck: 0, count: 0, out: false, hurt: 0, front: 0, name: 'nobody', links: {} };
  let rig = null;
  const tick = (me, _foe, arena, t) => brain.tick(me, rig.me.sight(me, { ...far }, { extent: () => 0.2 }), arena, t);
  return using(robot, { brain: { tick, logs: [], dispose() { brain.dispose(); } }, watch }, (r) => {
    rig = r;
    rig.lay(q);
    rig.run(0.05);
    rig.shoot();
    const from = rig.me.frame.com;
    let best = -1, since = null, gone = 0;
    const went = {};                                          // how it lay while it got along
    const begin = rig.me.up();
    let next = seconds / 4;
    rig.run(seconds, () => {
      const up = rig.me.up();
      best = max(best, up);
      gone = max(gone, hypot(rig.me.frame.com[0] - from[0], rig.me.frame.com[1] - from[1]));
      if (gone > 0.6 && rig.me.stuck < 1 && up < 0.8) { const how = rig.me.lies(); went[how] = (went[how] ?? 0) + 1; }
      if (rig.t > next && rig.frames.length < 4) { next += seconds / 4; rig.shoot(); }
      since = up > 0.8 ? since ?? rig.t : null;
      return since !== null && rig.t - since > 0.4;
    });
    rig.shoot();
    const righted = since !== null;
    // It gets along the way it lies: what counts is what the referee sees, not what the drawing promises.
    const [way] = Object.entries(went).sort((a, b) => b[1] - a[1])[0] ?? [];
    const drives = !righted && !!way;
    const now = rig.me.lies();
    const lost = rig.events.filter((e) => e.side === 0 && e.e === 'off').flatMap((e) => e.items);
    const lean = (u) => n0(Math.acos(clamp(u, -1, 1)) * 360 / TAU);
    const say = righted ? `up again after ${n1(since)} s.`
      : drives ? `it keeps going ${way}: ${n1(gone)} m in ${n1(rig.t)} s.`
        : now === 'upside down' && robot.footprint?.invertible ? 'it stays upside down. Its wheels reach the floor that way up, but it went nowhere.'
          : `it does not get up in ${n0(rig.t)} s and ends ${now}. The best it managed was to lean ${lean(best)}° from upright (${lean(begin)}° at the start)${gone > 0.4 ? `, crawling ${n1(gone)} m` : ''}.`;
    return { ok: righted || drives, righted, drives, seconds: righted ? r2(since) : null, say: lost.length ? `${say} It lost ${listed(lost)} on the way.` : say, frames: rig.frames, logs: [...brain.logs] };
  });
}

// =============================================================================================
// spar

function testSpar(robot, { watch, against, limits, seconds, seed = 1, repeat = 1 }) {
  if (!against) return refuse('Sparring needs a partner: against.');
  const other = against.joints ? against : compile(against, { limits });
  const span = clamp(Number(seconds) || 60, 5, 120);
  const times = clamp(round(Number(repeat)) || 1, 1, 5);
  return times > 1 ? series(robot, other, span, Number(seed) || 1, times, watch) : spar(robot, other, span, seed, watch);
}

/** The same two machines several times over: one fight says little, because the smallest thing sends it another way. */
function series(robot, other, span, seed, times, watch) {
  const from = performance.now();
  watch.until = from + SERIES_CLOCK * 1000;
  watch.enough = worked() + SERIES_CLOCK * 1000;
  const rows = [];
  let first = null, longest = 0;
  for (let k = 0; k < times; k++) {
    const began = performance.now();
    if (k && began + longest > watch.until) break;
    const one = spar(robot, other, span, seed + k, watch);
    if (watch.cut && k) break;
    longest = max(longest, performance.now() - began);
    first ??= one;
    rows.push({ seed: seed + k, ...one.numbers, lines: one.report });
  }
  const won = rows.filter((r) => r.won).length, lost = rows.filter((r) => r.winner === 1).length;
  const table = [['seed', 'result', 'after', 'points', 'you dealt', 'they dealt'], ...rows.map((r) => [
    r.seed, r.winner === null ? 'nobody won' : `${r.won ? 'won' : 'lost'} ${r.how === 'knockout' ? 'by knockout' : 'on points'}`, `${n0(r.seconds)} s`,
    r.score.map((s) => n1(s.total)).join(' to '), `${n0(r.dealtJ[0])} J`, `${n0(r.dealtJ[1])} J`])];
  const wide = table[0].map((_, c) => max(...table.map((r) => String(r[c]).length)));
  const lines = [
    `SPAR against ${other.name}, ${rows.length} fights of up to ${n0(span)} s: ${won} won, ${lost} lost${rows.length - won - lost ? `, ${rows.length - won - lost} without a winner` : ''}.`,
    ...(rows.length < times ? [`${times} were asked for; there was no time for more.`] : []), '',
    ...table.map((r) => `  ${r.map((x, c) => String(x).padEnd(wide[c])).join('  ')}`.trimEnd()), '',
    ...rows.map((r) => `Seed ${r.seed}: ${r.lines[0]}${/^(Why|Every)/.test(r.lines[1] ?? '') ? ` ${r.lines[1]}` : ''}`),
    '', 'A spar with one of these seeds shows that fight in full.',
  ];
  return { text: lines.join('\n'), numbers: { won, lost, fights: rows.map(({ lines: _, ...r }) => r) }, frames: first.frames, picture: first.picture };
}

function spar(robot, other, span, seed, watch) {
  return using(robot, { brain: OWN, foeBrain: OWN, other, seconds: span, places: OWN, referee: true, seed, watch }, (rig) => {
    let next = 0;
    const moments = [], worth = scaleOf(Math.min(robot.mass, other.mass)).J;
    rig.shoot();
    rig.run(span, () => {
      const hits = rig.events.filter((e) => e.e === 'hit' && e.J > 20 * worth).length;
      if (hits > moments.length && rig.t > next) { moments.push(rig.t); next = rig.t + 1.2; rig.shoot(); }
      return rig.bout.judge.over;
    });
    rig.shoot();
    const verdict = rig.bout.judge.result();
    const pilots = rig.bout.pilots;
    const lines = [
      `SPAR against ${other.name}, up to ${n0(span)} s. ${verdict.say}`, '', verdict.report[0],
      ...programText(pilots[0]), ...curveText(pilots[0]?.records ?? new Map()), ...eyesText(rig.bout), '', 'How it went:', ...timeline(rig.events, [robot.name, other.name], 26, scaleOf(Math.min(robot.mass, other.mass)).J),
    ];
    const numbers = { won: verdict.winner === 0, winner: verdict.winner, how: verdict.how, seconds: verdict.t, score: verdict.score, hits: verdict.stats.map((s) => s.hits), dealtJ: verdict.stats.map((s) => s.dealtJ) };
    return { text: lines.join('\n'), numbers, frames: spread(rig.frames, 6), picture: strip(rig, []), report: verdict.report[0].split('\n') };
  });
}

export const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[round(i * (list.length - 1) / (n - 1))]));

/**
 * What happened, one line per moment: for a spar here, and for the report of a real fight (server/story.js).
 * worth: scaleOf(mass of the lighter one).J, so that the blows of small machines are told and the taps of large ones are not.
 */
export function timeline(events, names, most, worth = 1) {
  const who = (side) => (side === null || side === undefined || side > 1 ? null : names[side]);
  const line = (e) => {
    if (e.e === 'hit') {
      if (e.J < 25 * worth) return null;
      const by = who(e.by), on = who(e.on);
      if (!by) return on ? `${on}'s ${e.item} hits ${e.how === 'floor' ? 'the floor' : 'the wall'}, ${n0(e.J).toLocaleString('en-US')} J` : null;
      return `${by}'s ${e.with ?? 'body'} on ${on ? `${on}'s ` : ''}${e.item}: ${n0(e.J).toLocaleString('en-US')} J (${e.how})`;
    }
    if (['off', 'wire', 'drive', 'dead', 'fire', 'hurt', 'bolt', 'chip', 'cutout', 'edge'].includes(e.e)) return `${who(e.side) ?? ''}: ${e.say ?? `${e.item} ${e.e}`}`;
    if (e.e === 'flip') return `${who(e.side)} ${e.pose ?? 'is upside down'}`;
    if (e.e === 'right') return `${who(e.side)} is the right way up again`;
    if (e.e === 'count' && (e.first || e.n === 10)) return `${who(e.side)} is being counted out${e.n === 10 ? ': 10' : ` (${e.why})`}`;
    if (e.e === 'ref') return `Referee: ${e.say}`;
    return null;
  };
  const all = events.map((e) => ({ t: e.t, J: e.e === 'hit' ? e.J : 1e6, say: line(e) })).filter((x) => x.say);
  const keep = all.length <= most ? all : [...all].sort((a, b) => b.J - a.J || a.t - b.t).slice(0, most).sort((a, b) => a.t - b.t);
  const out = keep.map((x) => `  ${x.t.toFixed(2).padStart(6)} s  ${x.say}`);
  if (all.length > keep.length) out.push(`  … and ${all.length - keep.length} smaller things`);
  return out.length ? out : ['  Nothing worth writing down.'];
}

function programText(brain) {
  if (!brain) return [];
  const out = [];
  if (brain.error) out.push('', `Your program stopped: ${brain.error} The house pilot drove from there.`);
  if (brain.logs?.length) out.push('', `Log (${brain.logs.length} ${brain.logs.length === 1 ? 'line' : 'lines'}):`, ...clipped(brain.logs, 60));
  return out;
}

// What its cameras had in the picture: a program only gets an empty one, and not a word why
const eyesText = (bout) => { const said = bout.eyes?.[0]?.told() ?? []; return said.length ? ['', 'Cameras:', ...said.map((s) => `  ${s}`)] : []; };

const clipped = (list, most) => (list.length <= most ? list : [...list.slice(0, most / 2), `… ${list.length - most} lines left out …`, ...list.slice(-most / 2)]).map((l) => String(l).slice(0, 300));

// =============================================================================================
// run: an experiment of the builder's own

function testRun(robot, { watch, against, limits, seconds, code, scene, pose }) {
  const span = clamp(Number(seconds) || 8, 0.5, 60);
  const side = readPose(pose);
  if (side?.error) return refuse(side.error);
  let props;
  try { props = readScene(scene); } catch (error) { return refuse(`The scene: ${error.message}`); }
  const other = against ? (against.joints ? against : compile(against, { limits })) : null;
  const brain = new Brain(robot, 0, code ? { code } : {});
  brain.pilot.counted = false;
  if (code && brain.error) { const text = `The program does not start: ${brain.error}`; brain.dispose(); return refuse(text); }
  let rig = null;
  const tick = (me, foe, arena, t) => brain.tick(me, foe ?? nearestThing(rig, me), arena, t);
  const L = longOf(robot), place = other ? [{ x: -1.4 * L, y: 0, heading: 0 }, { x: 1.4 * L, y: 0, heading: PI }] : [{ x: 0, y: 0, heading: 0 }];
  return using(robot, { brain: { tick, logs: brain.logs, dispose() { brain.dispose(); } }, other, foeBrain: OWN, props, places: place, seconds: span, watch }, (r) => {
    rig = r;
    if (side) rig.lay(POSES[side], other ? -1.4 : 0);
    const path = [];
    const started = rig.bout.props.map((p) => [...p.frame.com]);
    let next = 0;
    rig.run(span, () => {
      if (rig.t >= next) { rig.shoot(); next += span / 5; }
      const [x, y, z] = rig.me.frame.com;
      path.push([rig.t, x, y, z, rig.me.up()]);
    });
    rig.shoot();
    const end = last(path);
    const moved = props.map((p, k) => {
      const now = rig.bout.props[k].frame.com, was = started[k];
      return `${p.robot.name} is at [${now.map((v) => round(v * 1000)).join(', ')}] mm now${p.fixed ? '' : `, ${n2(hypot(now[0] - was[0], now[1] - was[1]))} m from where it stood`}`;
    });
    const curves = Object.fromEntries([...brain.records].map(([name, points]) => [name, thin(points, 120)]));
    const lines = [
      `RUN, ${n1(rig.t)} s${side ? `, put down on ${SIDES[side]}` : ''}${brain.error ? '' : code ? ', your program all the way' : ', the machine\'s own driver'}.`,
      ...(brain.error ? [`Your program stopped: ${brain.error} The house pilot drove from there.`] : []),
      `The machine ended at [${end.slice(1, 4).map((v) => round(v * 1000)).join(', ')}] mm, ${rig.me.lies()}. Highest point of its middle ${n0(max(...path.map((p) => p[3])) * 1000)} mm.`,
      ...moved,
      ...curveText(brain.records),
      ...(brain.logs.length ? ['', `Log (${brain.logs.length} ${brain.logs.length === 1 ? 'line' : 'lines'}):`, ...clipped(brain.logs, 80)] : []),
      ...eyesText(rig.bout), '', 'What happened:', ...timeline(rig.events, [robot.name, other?.name ?? 'the scene'], 20, scaleOf(robot.mass).J),
    ];
    return {
      ok: !brain.error, text: lines.join('\n'), frames: rig.frames, picture: other ? undefined : strip(rig, props.map((p) => p.robot)),
      numbers: { seconds: r2(rig.t), end: end.slice(1, 4).map(r3), up: r2(end[4]), curves, hits: rig.events.filter((e) => e.e === 'hit' && e.J >= 1).slice(0, 200).map(({ t, by, on, item, with: w, J, Ns, how }) => ({ t: r3(t), by, on, item, with: w, J: r1(J), Ns: r2(Ns), how })) },
    };
  });
}

// "back", "nose" … or nothing for the right way up
export function readPose(pose) {
  const word = String(pose ?? '').toLowerCase().replace(/^on (its )?|( side| down)$/g, '').trim();
  if (!word || word === 'up' || word === 'wheels' || word === 'right way up') return null;
  const side = { 'upside': 'back', roof: 'back', lid: 'back', front: 'nose', rear: 'tail' }[word] ?? word;
  return Object.hasOwn(POSES, side) ? side : { error: `There is no pose "${pose}". There are ${Object.keys(POSES).join(', ')}; leave it out for the right way up.` };
}

function curveText(records) {
  if (!records.size) return [];
  const out = ['', 'Recorded:'];
  for (const [name, points] of records) {
    const values = points.map((p) => p[1]);
    out.push(`  ${name}: ${spark(values)}  from ${short(values[0])} to ${short(last(values))}, lowest ${short(min(...values))}, highest ${short(max(...values))} at ${n2(points[values.indexOf(max(...values))][0])} s`);
  }
  return out;
}

// [{ shape: [x, y, z] mm or { r, h } or part code, material, at: mm, rot: degrees about z, mass, fixed }] → props
export function readScene(scene) {
  if (scene === undefined || scene === null) return [];
  if (!Array.isArray(scene)) throw new Error('scene is a list of things, like [{"shape": [300, 300, 200], "material": "steel-mild", "at": [1500, 0, 100], "mass": 13.6}].');
  if (scene.length > 24) throw new Error(`${scene.length} things are too many, 24 is the most.`);
  return scene.map((thing, k) => {
    const where = `thing ${k + 1}`;
    const { solid, half } = solidOf(thing.shape ?? thing.size ?? [300, 300, 200], where);
    const at = (thing.at ?? [1500, 0, half * 1000]).map(Number);
    if (at.length !== 3 || !at.every(Number.isFinite)) throw new Error(`${where}: at should be three numbers in mm, like [1500, 0, 100].`);
    const mass = thing.mass === undefined ? null : Number(thing.mass);
    if (mass !== null && !(mass > 0)) throw new Error(`${where}: mass should be a number of kilograms above 0.`);
    const robot = propRobot({ id: String(thing.id ?? thing.name ?? `thing_${k + 1}`), solid, material: thing.material ?? 'steel-mild', mass, fixed: !!thing.fixed, colour: thing.colour ?? null });
    const turn = Number(thing.rot?.[2] ?? thing.rot ?? 0) || 0;
    return { robot, x: at[0] / 1000, y: at[1] / 1000, z: at[2] / 1000, heading: turn * TAU / 360, fixed: !!thing.fixed };
  });
}

function solidOf(shape, where) {
  const { Manifold } = geometry.wasm();
  if (Array.isArray(shape)) {
    const size = shape.map(Number);
    if (size.length !== 3 || !size.every((x) => x >= 1 && x <= 5000)) throw new Error(`${where}: shape should be [x, y, z] in mm, each between 1 and 5000.`);
    return { solid: Manifold.cube(size, true), half: size[2] / 2000 };
  }
  const r = Number(shape?.r ?? shape?.d / 2), h = Number(shape?.h ?? shape?.height ?? 100);
  if (!(r >= 1 && r <= 2500 && h >= 1 && h <= 5000)) throw new Error(`${where}: shape should be a block [x, y, z] in mm or a cylinder {"r": 100, "h": 200}.`);
  return { solid: Manifold.cylinder(h, r, r, 48, true), half: h / 2000 };
}

// The nearest thing in the box, as a driver sees an opponent
export function nearestThing(rig, me) {
  let best = null;
  for (const prop of rig?.bout.props ?? []) {
    const s = prop.sense();
    const seen = rig.me.sight(me, { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, heading: s.heading, up: s.up, speed: s.speed, spin: s.spin, hurt: 0, stuck: 0, idle: 0, count: 0, out: false, front: 0, name: prop.robot.name, links: {} }, prop);
    if (!best || seen.gap < best.gap) best = seen;
  }
  return best;
}

// =============================================================================================
// Pictures and words

// A film strip with the things from the scene in it
export function strip(rig, things) {
  if (!rig.frames.length) return undefined;
  const crowd = things.length ? crowdOf(things) : null;
  const frames = spread(rig.frames, 6);
  try {
    return sheet(frames.map((f) => draw(rig.robot, {
      view: 'iso', w: 460, h: 350, labels: false, grid: true, poses: f.poses, t: f.t,
      ...(crowd ? { against: { target: crowd, poses: f.things } } : rig.other ? { against: { target: rig.other, poses: f.against } } : {}),
    })), min(3, frames.length));
  } catch { return undefined; }
}

// All loose things as one drawable machine with a link for each
function crowdOf(things) {
  return {
    ...things[0], joints: [], wires: [], fasteners: [], loops: [],
    links: things.map((r, k) => ({ ...r.links[0], index: k, id: `thing${k}`, parent: -1, items: [k] })),
    items: things.map((r, k) => ({ ...r.items[0], index: k, link: k, id: r.name })),
  };
}

const n0 = (x) => round(x ?? 0);
const n1 = (x) => (x ?? 0).toFixed(1);
const n2 = (x) => (x ?? 0).toFixed(2);
const r1 = (x) => Number((x ?? 0).toFixed(1));
const r2 = (x) => Number((x ?? 0).toFixed(2));
const r3 = (x) => Number((x ?? 0).toFixed(3));
const pct = (x) => `${round(x * 100)} %`;
const short = (x) => (typeof x !== 'number' ? String(x) : abs(x) >= 100 ? String(round(x)) : String(r2(x)));
const thin = (list, most) => (list.length <= most ? list : Array.from({ length: most }, (_, i) => list[round(i * (list.length - 1) / (most - 1))]));

// A curve in one line of text
function spark(values, wide = 40) {
  const points = thin(values.filter(Number.isFinite), wide);
  if (!points.length) return '';
  const lo = min(...points), hi = max(...points);
  const steps = '▁▂▃▄▅▆▇█';
  return points.map((v) => steps[hi > lo ? min(7, Math.floor((v - lo) / (hi - lo) * 8)) : 0]).join('');
}
