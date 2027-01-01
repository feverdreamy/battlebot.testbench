// The house pilot: drives any machine, sensibly, from what its builder says about it and what can
// be read off the machine itself.
//
//   Anatomy   reads the compiled robot once: how fast it is, how it turns, what is a weapon and how
//             that weapon works (spins, strikes down, lifts, stabs), how much turning tips it over
//   Pilot     decides 60 times a second. One thing at a time, the first that applies:
//             get up → get free → leave a beaten opponent to the count → pull apart → limp → spin up → attack
//             Attacking is: round to their side while they point at us → in → away until the weapon is fast again.
//             `doing` and `because` are the words for it, for the people watching.
//   Gears     clutch, gears and brakes of a machine whose gearbox doesn't work them by itself (gears.js)
//
// Angles are degrees, + is to the left. "Front" is the business end, which need not be the nose:
// a machine with its weapon at the back is driven backwards at people.
//
// Distances are for a machine of 13.6 kg and go with `size`: a yard machine of 1,200 kg keeps four times as far away, and
// its pedals move as much slower.
//
// There is no chance in here: the same situation gets the same answer.

import { scaleOf } from './scale.js';
import { Gears } from './gears.js';

const { abs, sin, cos, atan2, hypot, min, max, round, sign, sqrt, PI } = Math;
const RAD = PI / 180;
const G = 9.81;

const clamp = (x, lo, hi) => min(hi, max(lo, x));
const wrap = (deg) => { const d = ((deg + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const headingOf = (dx, dy) => atan2(dy, dx) / RAD;

/** Point p turned by q radians about the axis through `at`. */
function turned(p, at, axis, q) {
  const r = sub(p, at), c = cos(q), s = sin(q);
  const k = dot(r, axis) * (1 - c), x = cross(axis, r);
  return [0, 1, 2].map((i) => at[i] + r[i] * c + x[i] * s + axis[i] * k);
}

// =============================================================================================
// What the machine is

const MOTORS = new Set(['direct', 'belt', 'chain', 'gear', 'worm', 'rack']);
const targetsOf = (d) => d.both ?? [d.to];                        // a gearbox with a differential turns two links

export class Anatomy {
  constructor(robot) {
    this.robot = robot;
    this.mass = robot.mass || 10;
    this.size = scaleOf(this.mass).L;
    this.com = (robot.com ?? [0, 0, 50]).map((x) => x / 1000);
    this.floor = (robot.min?.[2] ?? 0) / 1000;
    this.points = this.outline(robot.items ?? []);
    this.wheels = this.findWheels();
    this.moves = null;
    this.readDrive();
    this.readStance();
  }

  /** Corners of everything, thinned out: [x, y, z, link index]. */
  outline(items) {
    const out = [];
    for (const item of items) {
      if (item.sticker) continue;
      for (const hull of item.hulls ?? []) {
        for (let i = 0; i < hull.length; i += 3) out.push([hull[i], hull[i + 1], hull[i + 2], item.link]);
      }
    }
    return out.length ? out : [[0.2, 0, 0, 0], [-0.2, 0, 0, 0], [0, 0.2, 0, 0], [0, -0.2, 0, 0]];
  }

  findWheels() {
    const { links = [], drives = [], items = [], footprint } = this.robot;
    const driven = new Set(drives.filter((d) => d.works !== false && d.type !== 'brake').flatMap(targetsOf));
    // A sprocket under a band rolls the machine as a wheel does: a radian of it is worth link.track.r of ground.
    const isWheel = (l) => !!l.track || (footprint?.wheels ? footprint.wheels.includes(l.index) : l.wheel);
    return links.filter((l) => driven.has(l.index) && isWheel(l)).map((l) => {
      const tyre = (l.items ?? []).map((k) => items[k]).find((i) => i?.kind === 'wheel');
      const radius = l.track?.r || l.radius || 0.05, band = items[l.track?.item];
      return {
        index: l.index, id: l.id, at: l.at, radius, top: max(l.topRpm ?? 0, 60) * 2 * PI / 60 * radius,
        type: tyre?.spec?.type ?? 'plain', grip: (band ?? tyre)?.spec?.grip ?? 0.8,
      };
    });
  }

  // Speed, turn rate and how briskly both change. First guesses; the pilot corrects them as it drives.
  readDrive() {
    const { wheels, com, mass } = this;
    let turn = 1e-3;
    for (const item of this.robot.items ?? []) {
      const [x, y] = (item.com ?? [0, 0, 0]).map((v) => v / 1000);
      turn += item.mass * ((x - com[0]) ** 2 + (y - com[1]) ** 2) + (item.inertia?.[2]?.[2] ?? 0);
    }
    this.turnInertia = turn;
    if (!wheels.length) {
      Object.assign(this, { speed: 0.6, turnRate: 100, push: 0.4 * mass * G, brisk: 600, canSlide: false });
      return;
    }
    const arm = wheels.reduce((sum, w) => sum + hypot(w.at[0] - com[0], w.at[1] - com[1]), 0) / wheels.length;
    const wide = wheels.reduce((sum, w) => sum + abs(w.at[1] - com[1]), 0) / wheels.length;
    this.speed = max(0.3, min(...wheels.map((w) => w.top)) * 0.95);
    this.turnRate = clamp(this.speed / max(arm * arm / max(wide, 0.03), 0.04) / RAD, 60, 3000);
    this.push = 0.6 * mass * G * min(...wheels.map((w) => w.grip));
    this.brisk = clamp(this.push * max(wide, 0.04) / turn / RAD, this.size > 1.5 ? 30 : 300, 12000);      // deg/s²
    this.canSlide = wheels.length > 2 && wheels.filter((w) => w.type !== 'plain').length >= 3;
  }

  // Half the width and half the length of what it stands on: what holds it down when a rotor
  // that is being turned tries to roll it over. A drum that hangs just above the floor holds nothing.
  readStance() {
    const rotors = new Set((this.robot.links ?? []).filter((l) => l.type === 'spin' && !l.wheel && !l.track).map((l) => l.index));
    const low = this.feet = this.points.filter((p) => p[2] < this.floor + 0.005 * max(1, this.size) && !rotors.has(p[3]));
    const span = (k) => (low.length < 2 ? 0.05 : max(0.03, min(
      max(...low.map((p) => p[k])) - this.com[k], this.com[k] - min(...low.map((p) => p[k])))));
    this.halfLong = span(0);
    this.halfWide = span(1);
  }

  /** m/s² it can brake, moving towards deg in its own frame, before the wheels behind come up and it stands on its nose. */
  brakesAt(deg) {
    const { feet, com } = this, way = [cos(deg * RAD), sin(deg * RAD)];
    const ahead = feet.length < 2 ? 0.05 : max(...feet.map((p) => (p[0] - com[0]) * way[0] + (p[1] - com[1]) * way[1]));
    return 0.6 * G * max(ahead, 0.012) / max(com[2] - this.floor, 0.01);
  }

  /** How far it reaches from its centre of mass in a level direction of its own frame. */
  reach(dir, skip = null) {
    let most = 0;
    for (const p of this.points) {
      if (skip?.has(p[3])) continue;
      most = max(most, (p[0] - this.com[0]) * dir[0] + (p[1] - this.com[1]) * dir[1]);
    }
    return most;
  }

  // --- weapons ---------------------------------------------------------------------------------

  /** What each driven link that isn't a wheel does, seen from the business end. */
  weapons(front, named, moves) {
    const { links = [], drives = [] } = this.robot;
    const wheels = new Set(this.wheels.map((w) => w.index));
    const walks = new Set(Object.values(moves ?? {}).flatMap((m) => Object.keys(m ?? {})));
    const passesOn = new Set(drives.filter((d) => d.from === null && d.type !== 'spring' && d.type !== 'latch').map((d) => d.fromLink));
    const dir = [cos(front * RAD), sin(front * RAD), 0];
    const found = [];
    for (const link of links.slice(1)) {
      if (wheels.has(link.index) || walks.has(link.id)) continue;
      if (named ? !named.includes(link.id) : passesOn.has(link.index)) continue;
      const mine = drives.filter((d) => d.to === link.index && d.works !== false && d.type !== 'brake');
      if (!mine.some((d) => d.type !== 'spring')) continue;
      const weapon = link.type === 'spin' ? this.spinner(link, mine, dir) : this.striker(link, mine, dir);
      if (weapon) found.push(weapon);
    }
    return found;
  }

  spinner(link, drives, dir) {
    const { clutch, sense } = this.clutchBehind(drives.find((d) => d.type === 'clutch') ?? drives.find((d) => MOTORS.has(d.type)));
    if (!clutch && !drives.some((d) => MOTORS.has(d.type))) return null;
    const carries = (this.robot.drives ?? []).some((d) => d.type !== 'spring' && this.robot.links[d.to]?.parent === link.index);
    if (carries && (link.topRpm ?? 0) < 400) return null;            // a turret
    const [ax, ay, az] = link.axis;
    const top = max(link.topRpm ?? 0, 30);
    const inertia = max(link.axisInertia || 1e-4, 1e-6) + this.hangingInertia(link);
    const upright = abs(az) > 0.8;
    const ahead = dot(sub(link.at, this.com), dir);
    const all = 0.9 * max(this.reach([1, 0]), this.reach([-1, 0]), this.reach([0, 1]), this.reach([0, -1]));
    // Which way round do teeth at the business end move up? The speed at the front edge is axis × dir.
    const lifts = -sign(cross(link.axis, dir)[2]) || 1;
    const up = abs(cross(link.axis, dir)[2]) > 0.3 ? -lifts : 1;
    return {
      kind: 'spin', id: link.id, index: link.index, top, inertia, radius: link.radius || 0.1, upright, ahead,
      level: hypot(ax, ay), axis: link.axis, up, oneWay: this.oneWay(drives),
      round: upright && hypot(link.at[0] - this.com[0], link.at[1] - this.com[1]) < 0.35 * (link.radius || 0.1) && (link.radius || 0) > all,
      energy: 0.5 * inertia * (top * 2 * PI / 60) ** 2, seconds: null,
      way: link.way ?? null,                                         // a saw blade cuts one way round: which that is
      clutch: clutch && { id: clutch.id, engine: this.robot.items[clutch.from]?.id ?? null, wheel: this.flywheel(clutch, sense) },
      motors: drives.filter((d) => MOTORS.has(d.type)).map((d) => this.robot.items[d.from]?.id).filter(Boolean),
    };
  }

  // Flails and other things on hinges fly outwards and go round with the rotor: kg m² about its axis.
  hangingInertia(rotor) {
    if (rotor.hung) return rotor.hung.inertia;
    const { links, items } = this.robot;
    let sum = 0;
    for (const link of links) {
      let up = link.parent;
      while (up > 0 && up !== rotor.index) up = links[up].parent;
      if (up !== rotor.index || link === rotor) continue;
      const about = (p) => {
        const r = sub(p, rotor.at);
        const along = dot(r, rotor.axis);
        return hypot(...r.map((x, k) => x - rotor.axis[k] * along));
      };
      const hinge = about(link.at);
      for (const k of link.items ?? []) {
        const at = items[k].com.map((x) => x / 1000);
        sum += items[k].mass * (hinge + hypot(...sub(at, link.at))) ** 2;
      }
    }
    return sum;
  }

  // A controller that can't turn its motor backwards is wired for the way it should go.
  oneWay(drives) {
    const { circuit, items } = this.robot;
    return drives.some((d) => {
      const esc = items[circuit?.feeds?.[d.from]?.esc];
      return esc?.spec?.reversible === false;
    });
  }

  /** Arms and slides: which way they go, where their far end is on the way, and what that is good for. */
  striker(link, drives, dir) {
    const has = (type) => drives.find((d) => d.type === type);
    const ram = drives.find((d) => d.type === 'ram' && this.isGas(d));
    const latch = has('latch');
    const servo = has('servo');
    const motor = drives.find((d) => MOTORS.has(d.type) || d.type === 'winch' || (d.type === 'ram' && !this.isGas(d)));
    const spring = has('spring');
    const { clutch, sense } = ram || latch || servo ? { clutch: has('clutch') } : this.clutchBehind(has('clutch') ?? motor);
    const how = ram ? 'gas' : latch ? 'latch' : clutch ? 'clutch' : servo ? 'servo' : motor ? 'motor' : null;
    if (!how) return null;

    const slide = link.type === 'slide';
    const [lo, hi] = link.limits ?? (slide ? [0, 0.1] : [-PI / 2, PI / 2]);
    const pins = ram ?? (latch && spring ? spring : null);
    // Gas and springs push one way, and where the pins are says which. A motor goes where there is room.
    let way = pins?.base && pins?.tip ? sign(leverAt(pins, link)) || 1 : hi >= -lo ? 1 : -1;
    if (pins && spring === pins && this.pulls(spring)) way = -way;
    const end = way > 0 ? hi : lo;
    const tip = this.farEnd(link, slide);
    if (!tip) return null;
    const at = (k) => {
      const p = slide ? tip.map((v, i) => v + link.axis[i] * end * k) : turned(tip, link.at, link.axis, end * k);
      return { out: dot(sub(p, this.com), dir), z: p[2] - this.floor };
    };
    const path = Array.from({ length: 25 }, (_, k) => at(k / 24));
    return {
      kind: 'arm', how, id: link.id, index: link.index, slide, way, end, recock: how === 'latch' && motor ? 1 : 0,
      rope: how === 'latch' && motor?.type === 'winch' ? this.rope(motor, link, end) : null,
      // Latch and winch sit on the same link: each gets its orders by its own name.
      trigger: how === 'latch' ? latch.id : how === 'clutch' ? clutch.id : link.id,
      wheel: how === 'clutch' ? this.flywheel(clutch, motor?.type === 'winch' ? 1 : way * sense) : null, winder: how === 'latch' && motor ? motor.id : link.id,
      half: this.halfWidth(link, dir), travel: abs(end), ...jobOf(path), phase: 'rest', since: -9, shots: 0,
      motor: motor ? this.robot.items[motor.from]?.id : null,
    };
  }

  // How far the arm reaches to either side of the middle of the machine, in metres.
  halfWidth(link, dir) {
    const across = this.outline(link.items.map((k) => this.robot.items[k])).map((p) => abs(-dir[1] * (p[0] - this.com[0]) + dir[0] * (p[1] - this.com[1])));
    return clamp(max(0.02, ...across), 0.02, 0.2);
  }

  // A winch that has pulled the arm back holds it by the rope. So before each shot it has to pay out as
  // much as the arm will take with it: how many seconds of running backwards that is.
  rope(winch, link, end) {
    const { base, tip, ratio } = winch;
    if (!base || !tip) return null;
    const long = (k) => hypot(...sub(link.type === 'slide' ? tip.map((v, i) => v + link.axis[i] * end * k) : turned(tip, link.at, link.axis, end * k), base));
    const most = max(...Array.from({ length: 13 }, (_, k) => long(k / 12)));
    const rpm = this.robot.items[winch.from]?.spec?.rpm ?? 600;
    const speed = rpm * 2 * PI / 60 / max(ratio, 1);                 // m/s
    return { needs: 1.2 * max(0, most - long(0)) / max(speed, 0.02), paid: 0 };
  }

  // An arm that hangs on a turning wheel by a clutch takes what the wheel has: which link that is, how fast it gets and which way round it has to go.
  flywheel(clutch, way) {
    const link = clutch.from === null ? this.robot.links[clutch.fromLink] : null;
    return link ? { id: link.id, top: max(link.topRpm ?? 0, 30), way: way < 0 ? -1 : 1 } : null;
  }

  /** The clutch that lets a drive go: the drive itself, or one on the shaft it takes its turn from, or a shaft before that. sense: -1 when a gear in between turns it round. */
  clutchBehind(drive) {
    const seen = new Set();
    let sense = 1;
    for (let at = drive; at && !seen.has(at);) {
      if (at.type === 'clutch') return { clutch: at, sense };
      seen.add(at);
      if (at.from !== null) break;
      sense *= at.sense ?? (at.type === 'gear' ? -1 : 1);
      const feeds = this.robot.drives.filter((d) => targetsOf(d).includes(at.fromLink) && d.works !== false && !['brake', 'spring', 'latch'].includes(d.type));
      at = feeds.find((d) => d.type === 'clutch') ?? feeds[0];
    }
    return { clutch: null, sense: 1 };
  }

  // Oil is ordered like a motor, so far this way or that. Gas knows only out and back.
  isGas(drive) {
    const item = this.robot.items[drive.from];
    return item ? item.spec?.kind !== 'electric' && item.spec?.medium !== 'oil' : true;
  }

  pulls(spring) {
    const type = this.robot.items[spring.from]?.spec?.type;
    return type === 'extension';
  }

  farEnd(link, slide) {
    let best = null, most = -1;
    for (const p of this.points) {
      if (p[3] !== link.index) continue;
      const r = sub(p, link.at);
      const along = dot(r, link.axis);
      const d = slide ? abs(along) + 0.01 * p[0] : hypot(...r.map((v, k) => v - link.axis[k] * along));
      if (d > most) { most = d; best = [p[0], p[1], p[2]]; }
    }
    return best;
  }
}

// How much further apart the two pins get per radian (or metre) the link moves.
function leverAt({ base, tip }, link) {
  const line = sub(tip, base);
  const move = link.type === 'slide' ? link.axis : cross(link.axis, sub(tip, link.at));
  return dot(line, move);
}

// What an arm is for follows from the way its end takes: low and then up = lifts, down in front = strikes.
function jobOf(path) {
  const first = path[0], last = path.at(-1);
  const highest = max(...path.map((p) => p.z));
  const landing = path.findIndex((p, k) => k > 4 && p.out > 0.02 && p.z < 0.11 && p.z < highest - 0.08);
  if (landing > 0 && first.z > 0.13) return { job: 'strike', reach: path[landing].out, share: landing / 24 };
  if (first.out > 0 && first.z < 0.09 && highest > first.z + 0.03) return { job: 'lift', reach: first.out, share: 1 };
  if (last.out > first.out + 0.02) return { job: 'stab', reach: last.out, share: 1 };
  return { job: 'other', reach: max(first.out, last.out, 0.1), share: 1 };
}

// =============================================================================================
// What it does with it

const DEFAULTS = { front: 0, style: 'charge', spinUp: 0.7, speed: 1 };
const TOUCH = 0.02;              // m between surfaces: they touch
const PRESSES = 4;               // s in contact, and it goes back for a new run
const LIES = 3.5;                // s on its back, and it is left to the referee
const OPEN = 60;                 // deg their front points past us: their side is open
const NEAR = 0.8;                // m between the surfaces: near enough to go in when it is
const ROUND = 1.25;              // m from their middle on the way round them
const FRESH = 0.15, SURE = 0.4;  // s and share: what a camera says is taken for true
const THROUGH = 1.6;             // m/s more than could be braked before the wall, with somebody in between

// Oil turns the wheels or tracks. A pump works against the hardest load as soon as one lever is open, however little, and at idle a turn
// on the spot is already too much for the engine. So the levers stay shut until it has come up, and again when it sinks, or it stalls.
export class Levers {
  static of(robot) {
    const { items = [], drives = [], links = [] } = robot, rolls = (l) => links[l]?.wheel || links[l]?.track;
    const engine = drives.some((d) => items[d.from]?.kind === 'oilmotor' && targetsOf(d).some(rolls)) && items.find((i) => i.kind === 'engine');
    return engine ? new Levers(engine, drives.filter((d) => items[d.from]?.kind === 'ram' && Object.values(items[d.from].ports ?? {}).some((p) => p.type === 'oil')).flatMap((d) => [d.id, items[d.from].id, ...targetsOf(d).map((l) => links[l]?.id)])) : null;
  }

  /** arms: what the rams on that oil go by in `set`. Left open they held the starter fast at 30 turns a minute, and it never came up again. */
  constructor({ id, spec }, arms = []) {
    const idle = spec?.idle ?? 850;
    Object.assign(this, { id, arms, up: min(2.1 * idle, 0.75 * (spec?.maxRpm ?? 3000)), low: 1.45 * idle, open: false });
  }

  /** out: { drive, set, fire } as a driver gives them. Full gas, and no driving while the engine is down. */
  mind(me, out) {
    const engine = me.engines?.[this.id];
    out.set[this.id] ??= 1;
    if (!engine) return;
    if (!engine.on) out.fire.push(this.id);
    this.open = engine.on && engine.rpm > (this.open ? this.low : this.up);
    if (this.open) return;
    out.drive = [0, 0, 0];
    for (const arm of this.arms) if (typeof out.set[arm] === 'number') out.set[arm] = 0;
  }
}

export class Pilot {
  constructor(robot) {
    this.body = new Anatomy(robot);
    this.robot = robot;
    this.key = null;
    this.t = null;
    this.doing = 'start';
    this.because = '';
    this.weapons = [];
    this.size = this.body.size;
    this.gears = new Gears(robot);
    this.levers = Levers.of(robot);
    this.eyes = lensesOf(robot, this.body.com);
    this.turned = [];            // where it pointed in the last moments, for pictures that arrive late
    const { speed, turnRate } = this.body;
    // What it has learned about its own machine
    this.able = { speed, turnRate, turnSign: 1, goSign: 1, bite: 45 / max(1, this.body.size) };      // bite: m/s² for a throttle that is off by 1
    this.wires = { go: { sure: 0, was: 0, lag: speed / max(0.1, this.body.push / this.body.mass) }, turn: { sure: 0, was: 0, lag: turnRate / this.body.brisk } };
    this.stops = new Map();
    this.integral = 0;
    this.throttle = 0;
    this.heavy = this.size > 1.5;
    this.shoves = { go: 0, turn: 0 };
    this.counted = true;         // a referee counts out who stands still; on the bench nobody does
    this.touchFor = 0;           // s in contact without anybody getting anywhere
    this.apartFor = 9;
    this.downFor = 0;            // s on its back or side
    this.jam = 0;                // s of pushing without moving
    this.hitAt = -9;
    this.foeWide = 0.22 * this.size;   // m from the opponent's middle to its surface, towards us
    this.plan = null;            // { name, until, … }: something begun that wants finishing
    this.tries = 0;
    this.lunges = -9;
  }

  // The settings may change from one tick to the next: a program can call house() with anything.
  adopt(settings) {
    const s = { ...DEFAULTS, ...settings };
    const key = `${s.front}|${s.weapons?.join(',')}|${JSON.stringify(s.moves ?? this.robot.design?.driver?.moves ?? null)}`;
    if (key !== this.key) {
      this.key = key;
      this.moves = s.moves ?? this.robot.design?.driver?.moves ?? null;
      this.weapons = this.body.weapons(s.front, s.weapons ?? null, this.moves);
      this.spinners = this.weapons.filter((w) => w.kind === 'spin');
      this.arms = this.weapons.filter((w) => w.kind === 'arm');
      this.main = [...this.spinners].sort((a, b) => b.energy - a.energy)[0] ?? null;
      this.nose = this.body.reach([cos(s.front * RAD), sin(s.front * RAD)]);
      this.slides = this.body.canSlide || !!this.moves?.side;
      this.righter = this.findRighter(s.right);
    }
    this.s = s;
  }

  /** → { drive: [throttle, turn, strafe], set: { link: value }, fire: [ids], retract: [ids] } */
  tick(me, foe, arena, t, settings = {}) {
    this.adopt(settings);
    this.dt = this.t === null ? 1 / 60 : clamp(t - this.t, 0, 0.1);
    this.t = t;
    this.me = me;
    this.arena = arena;
    this.out = { drive: [0, 0, 0], set: {}, fire: [], retract: [] };
    this.because = '';
    this.look(me, foe);
    this.learn();
    this.runSpinners();
    this.decide();
    this.runArms();
    this.remember();
    this.settle();
    return this.out;
  }

  // Why it does something is for people to read: while it goes on doing the same, the reason changes at most every 0.6 s.
  settle() {
    const { t, told, doing } = this;
    if (told?.doing !== doing || (told.because !== this.because && t - told.at > 0.6) || t < told.at) this.told = { doing, because: this.because, at: t };
    this.because = this.told.because;
  }

  /** Stands still with the weapons running and everything else at rest: for the test bench. */
  stand(me, arena, t, settings = {}) {
    this.adopt(settings);
    this.dt = this.t === null ? 1 / 60 : clamp(t - this.t, 0, 0.1);
    this.t = t;
    this.me = me;
    this.arena = arena;
    this.out = { drive: [0, 0, 0], set: {}, fire: [], retract: [] };
    this.look(me, null);
    this.runSpinners();
    this.doing = 'standing on the bench';
    this.faced ??= me.heading;
    this.face(wrap(this.faced - me.heading), 0);
    this.runArms();
    this.remember();
    return this.out;
  }

  // --- seeing ----------------------------------------------------------------------------------

  look(me, foe) {
    // On its back the left side of a machine is on the right.
    const front = me.up < 0 ? -this.s.front : this.s.front;
    this.front = front;
    this.facing = me.heading + front;                       // where the business end points
    this.pace = me.speed * (cos(front * RAD) < -0.2 ? -1 : 1);   // m/s towards the front
    this.foe = null;
    this.up = me.up;
    const down = abs(me.up) < 0.55 || (me.up < 0 && !this.happyUpsideDown());
    this.downFor = down ? this.downFor + this.dt : 0;
    if (this.plan?.name === 'up') this.roseAt = this.t;
    if (!foe) { this.touching = false; return; }

    const { size } = this, { x: fx, y: fy } = this.target(me, foe);
    const dx = fx - me.x, dy = fy - me.y;
    const level = hypot(dx, dy) || 1e-6;
    const closing = -((foe.vx - me.vx) * dx + (foe.vy - me.vy) * dy) / level;
    const speed = hypot(foe.vx, foe.vy);
    this.foe = {
      raw: foe, x: fx, y: fy, vx: foe.vx, vy: foe.vy, speed, level, closing, gap: foe.gap,
      bearing: wrap(headingOf(dx, dy) - this.facing), away: headingOf(dx, dy), facing: abs(foe.facing ?? 180),
      stuck: foe.stuck ?? 0, idle: foe.idle ?? 0, down: foe.up < 0.3, out: !!foe.out, count: foe.count ?? 0,
      // Something on it turns faster than its wheels can at this speed.
      armed: (this.wasArmed = Object.values(foe.links ?? {}).some((l) => abs(l.rpm) > ((this.wasArmed ? 300 : 500) + 330 * speed) / size)),
    };
    if (foe.gap > 0.01 * size && foe.gap < 1.2 * size) {
      const a = (headingOf(dx, dy) - me.heading) * RAD;
      const wide = level - foe.gap - this.body.reach([cos(a), sin(a)]);
      this.foeWide += (clamp(wide, 0.08 * size, 0.6 * size) - this.foeWide) * 0.2;
    }
    // How far their surface is from our middle. Goes on counting when we are under or inside them.
    this.foe.near = level - this.foeWide;
    this.touching = foe.gap < TOUCH * size;
    this.pressFor = max(0, (this.pressFor ?? 0) + (this.touching ? this.dt : -2 * this.dt));
    this.liesFor = this.foe.down ? (this.liesFor ?? 0) + this.dt : max(0, (this.liesFor ?? 0) - 4 * this.dt);
    const slow = hypot(me.vx, me.vy) < 0.25 && speed < 0.25;
    if (this.touching) { this.apartFor = 0; this.touchFor = slow ? this.touchFor + this.dt : max(0, this.touchFor - this.dt); }
    else { this.apartFor += this.dt; if (this.apartFor > 0.3) this.touchFor = 0; }
  }

  /**
   * Where they are, by the best there is. A camera on board that has just seen them says the direction better than the eye behind
   * the glass; how far away they are only when it is sure of it.
   */
  target(me, foe) {
    const now = this.t, { turned } = this;
    turned.push([now, me.heading + (me.up < 0 ? -1 : 1) * (me.front ?? 0), me.x, me.y]);
    if (turned.length > 20) turned.shift();
    let best = null;
    for (const eye of this.eyes) {
      const s = me.sensors?.[eye.id];
      if (!s?.ok || !(s.age < FRESH)) continue;
      for (const thing of s.things) {
        if (thing.what === 'robot' && thing.sure > SURE && thing.open > 0.6 && !(best && best.thing.sure >= thing.sure)) best = { eye, s, thing };
      }
    }
    this.sees = !!best;
    if (!best) return foe;
    const { eye, s, thing } = best, then = turned.find(([t]) => t >= s.at - 0.009) ?? turned.at(-1);
    const nose = (then[1] - (me.up < 0 ? -1 : 1) * (me.front ?? 0)) * RAD, way = (then[1] + thing.bearing) * RAD;
    const x = then[2] + eye.x * cos(nose) - eye.y * sin(nose), y = then[3] + eye.x * sin(nose) + eye.y * cos(nose);
    const far = thing.err < 0.12 * this.size ? thing.m + this.foeWide : (foe.x - x) * cos(way) + (foe.y - y) * sin(way);
    return { x: x + far * cos(way) + foe.vx * s.age, y: y + far * sin(way) + foe.vy * s.age };
  }

  // What the drawing says about the wheels, unless the builder knows better: arms that hang the other way when it
  // lies on its back may let the wheels reach the floor. When that gets it nowhere it tries to get up after all.
  happyUpsideDown() {
    const { invert } = this.s;
    if (invert === true && this.body.wheels.length) return !(this.up < 0 && this.me.stuck > 2.5);
    return invert !== false && !!this.robot.footprint?.invertible;
  }

  // Keeps an eye on what the machine really does with its orders. A motor wired the wrong way
  // round, a lost wheel or a drive that is slower than its data sheet shows here.
  learn() {
    const { able, me, dt } = this, before = this.paceBefore ?? this.pace;
    this.paceBefore = this.pace;
    const [go, turn] = this.lastDrive ?? [0, 0];
    const clean = dt && this.lastDrive && !this.touching && abs(this.up) >= 0.8 && !this.lame() && this.apartFor > 1 && this.t > 0.5;
    const turns = this.wiring(this.wires.turn, clean && abs(go) < 0.9 ? turn : 0, me.spin, able.turnRate, 0.9);
    if (turns !== able.turnSign) { able.turnSign = turns; this.integral = 0; }
    able.goSign = this.wiring(this.wires.go, clean ? go : 0, me.speed, able.speed, 1.4);
    if (!clean) return;
    if (abs(go) > 0.9) able.speed = max(able.speed + (abs(me.speed) > able.speed ? 0.05 : -0.0008) * able.speed, 0.15, abs(me.speed));
    // How hard the motors slow it down when they are asked for less than it does.
    const over = this.pace / able.speed - this.throttle, slower = (before - this.pace) / dt;
    if (this.pace > 0.3 * able.speed && over > 0.12 && slower > 0) able.bite = clamp(able.bite + (slower / over - able.bite) * 0.05, 5, 70 / max(1, this.size));
    if (!this.body.wheels.length && abs(turn) > 0.6) {
      able.turnRate += (max(abs(me.spin / turn), 15) - able.turnRate) * 0.02;
    }
  }

  /**
   * 1 or -1: which way round these motors are wired. What counts is where an order takes the machine, not which way it happens to
   * move: thrown, or turned by the pull of its own rotor, it goes the other way for a while with every wire in its place. And what
   * has been taken for crossed by mistake is put right again, or it would whirl on the spot for the rest of the fight.
   */
  wiring(w, order, does, most, after) {
    const heads = this.dt ? does + clamp((does - w.was) / this.dt * w.lag, -most, most) : does;
    w.was = does;
    if (abs(order) > 0.25) {
      const share = heads / (order * most);
      w.sure = clamp(w.sure + (share > 0.1 ? this.dt : share < -0.3 ? -this.dt : 0), -2 * after, 2 * after);
      if (abs(w.sure) > after) w.sign = sign(w.sure);
    }
    return w.sign ?? 1;
  }

  remember() {
    this.levers?.mind(this.me, this.out);
    this.lastDrive = [this.out.drive[0], this.out.drive[1]];
  }

  // --- spinning weapons ------------------------------------------------------------------------

  runSpinners() {
    const { me } = this;
    this.power = 1;              // how much of its full speed the main weapon has, 0..1
    this.spinH = [0, 0];         // angular momentum lying level, kg m²/s
    for (const w of this.spinners) {
      const link = me.links?.[w.id];
      const rpm = abs(link?.rpm ?? 0);
      this.watchRotor(w, rpm, link);
      const share = clamp(rpm / w.best, 0, 1);
      if (w === this.main) this.power = w.dead ? 1 : share;
      const h = w.inertia * (link?.rpm ?? 0) * 2 * PI / 60;
      this.spinH[0] += h * w.axis[0];
      this.spinH[1] += h * w.axis[1];
      const throttle = w.rest > this.t ? 0 : this.nurse(w, rpm, this.throttleFor(w, share));
      if (w.clutch) this.spinByClutch(w, throttle, this.spinWay(w)); else this.out.set[w.id] = this.spinWay(w) * throttle;
    }
  }

  // An engine turns it, through a clutch that lets go when the engine comes near its idle speed: stalled, it turns nothing.
  // Or a wheel does that has a motor of its own.
  spinByClutch({ clutch }, throttle, way = 1) {
    if (clutch.wheel) this.out.set[clutch.wheel.id] ??= clutch.wheel.way * way * throttle;
    const engine = this.me.engines?.[clutch.engine];
    if (clutch.engine) this.out.set[clutch.engine] = throttle;
    if (engine && !engine.on) this.out.fire.push(clutch.engine);
    this.out.set[clutch.id] = engine && !(engine.on && engine.rpm > 1100) ? 0 : throttle > 0 ? 1 : 0;
  }

  // Held still a motor cooks in half a minute, small ones in seconds: once it has got warm it only gets a push now and
  // then, but that one with all there is, or what jams it never comes free. A hot one that turns gets less to do.
  nurse(w, rpm, throttle) {
    const moves = rpm > 0.03 * w.top || abs(throttle) < 0.1;
    w.stillFor = moves ? 0 : (w.stillFor ?? 0) + this.dt;
    const lead = this.leadFor(w, w.motors);
    if (w.stillFor > 0.8 && w.heat > 0.35) return w.stillFor % 1.6 > 0.35 || w.heat > 0.92 ? 0 : throttle;
    // Its speed the way we want it: below zero when it still turns the other way round, after a somersault.
    const along = clamp((this.me.links?.[w.id]?.rpm ?? 0) * this.spinWay(w) / w.top, -1, 1);
    return lead < 1 ? min(throttle, along + lead) : throttle;
  }

  /**
   * How far the throttle may lead the speed of what these motors turn. What burns a winding is the current, and that
   * comes from this lead: with 15 milliohms in the motor a tenth of the pack's voltage is a hundred amps. So from
   * 70% of the heat they stand it goes down until they draw about what they can shed, and at 90% less than that.
   */
  leadFor(store, ids) {
    let heat = 0, over = -Infinity;
    for (const id of ids) {
      const { temp = 0, amps = 0 } = this.me.motors?.[id] ?? {};
      heat = max(heat, temp);
      over = max(over, abs(amps) / this.forEver(id));
    }
    store.heat = heat;
    if (heat < 0.7) { store.ease = 1; return Infinity; }
    const most = clamp(1.6 - 4 * (heat - 0.7), 0.7, 1.6);
    store.ease = clamp((store.ease ?? 1) + (over > most ? -1.5 : 0.25) * this.dt, 0.02, 1);
    return store.ease;
  }

  /** The amps a motor can take without end: what its case sheds, in the resistance of a warm winding. */
  forEver(id) {
    this.lasting ??= new Map();
    if (!this.lasting.has(id)) {
      const { R, coolW, maxA } = this.robot.items.find((i) => i.id === id)?.spec ?? {};
      this.lasting.set(id, R > 0 && coolW > 0 ? Math.sqrt(coolW / (1.25 * R)) : 0.5 * (maxA ?? 20));
    }
    return this.lasting.get(id);
  }

  /**
   * A rotor on a standing axle turns the machine the other way as hard as its motor pulls. So its
   * throttle leads its speed only by as much as the tyres can hold; a level one gets all there is.
   * When the wheels lose their hold (a hit has thrown it up), braking the rotor turns the machine back.
   */
  throttleFor(w, share) {
    if (!w.upright) return 1;
    w.lead ??= 0.25;
    w.swung ??= 0;
    // Averaged over a quarter of a second: the wheels always hunt a little to and fro.
    const now = this.me.spin - (this.wanted ?? 0);
    w.swung += (now - w.swung) * min(1, 4 * this.dt);
    const rpm = this.me.links?.[w.id]?.rpm ?? 0;
    const round = sign((abs(rpm) > 20 ? rpm : this.spinWay(w)) * w.axis[2]);
    // deg/s against the way of the rotor. It stops braking as soon as the machine comes round again.
    const back = min(-w.swung * round, 60 - now * round);
    const most = clamp(1 - (back - 60) / 150, -0.3, 1);
    if (this.dt) w.lead = most < w.lead ? w.lead + (most - w.lead) * 0.3 : min(most, w.lead + 0.012);
    return clamp(share + w.lead, 0, 1);
  }

  // The most it ever reaches may be less than the data sheet says, and it may die.
  watchRotor(w, rpm, link) {
    w.best ??= w.top;
    w.trail ??= [];
    if (this.dt) w.trail.push(rpm);
    if (w.trail.length > 90) w.trail.shift();
    const then = w.trail[0], recent = w.trail.at(-8) ?? rpm;
    const steady = w.trail.length === 90 && abs(rpm - then) < 0.015 * w.top;
    if (steady && rpm > 0.35 * w.top) w.best = max(rpm, 1);
    if (rpm > w.best) w.best = rpm;
    w.dead = link?.ok === false || (steady && rpm < 0.05 * w.top && this.t > 2.5);
    // A sudden loss next to somebody is a hit.
    if (recent > 0.25 * w.best && rpm < 0.8 * recent && this.foe?.gap < 0.15 * this.size) this.hitAt = this.t;
  }

  /** Which way round. Teeth that rise at the front throw the other machine up and press us down. */
  spinWay(w) {
    if (w.oneWay) return 1;
    let way = this.s.reverse === true ? -1 : this.s.reverse === false ? 1 : w.way ?? w.up;
    if (this.up < -0.5 && w.level > 0.7 && this.staysDown) way = -way;       // upside down everything is mirrored
    return way;
  }

  get staysDown() { return this.happyUpsideDown() && !this.righter; }

  // --- arms ------------------------------------------------------------------------------------

  runArms() {
    for (const arm of this.arms) {
      const link = this.me.links?.[arm.id];
      const at = arm.slide ? (link?.pos ?? 0) / 1000 : (link?.angle ?? 0) * RAD;
      const out = arm.travel ? clamp(at * arm.way / arm.travel, -0.2, 1.2) : 0;
      // How fast it goes that way, in whole strokes a second
      const rate = this.dt && arm.was !== undefined ? (out - arm.was) / this.dt : 0;
      arm.rate = 0.5 * (arm.rate ?? 0) + 0.5 * rate;
      arm.was = out;
      if (this.held?.id === arm.id) continue;                 // somebody (getting up) is using it
      this.runArm(arm, out);
    }
    this.held = null;
  }

  runArm(arm, out) {
    const age = this.t - arm.since;
    const go = (phase) => { arm.phase = phase; arm.since = this.t; };
    if (arm.phase === 'rest') {
      if (this.wantsArm(arm, out)) { arm.shots++; arm.far = 0; go('out'); } else return this.armBack(arm, out);
    }
    if (arm.phase === 'out') {
      this.armOut(arm);
      arm.far = max(arm.far ?? 0, out);
      const there = out > 0.93 * (arm.job === 'strike' ? min(1, arm.share + 0.05) : 1);
      // Pushing on when it has landed only strains the gearbox.
      if (there && arm.how === 'motor') this.out.set[arm.id] = 0.15 * arm.way;
      const stalled = age > 0.15 && abs(out - (arm.before ?? 0)) < 0.002;
      arm.slow = stalled ? (arm.slow ?? 0) + this.dt : 0;
      arm.before = out;
      const hold = arm.job === 'lift' ? (arm.how === 'gas' ? 0.3 : 1.2) : 0.06;
      if ((there && age > hold) || arm.slow > 0.25 || age > (arm.how === 'gas' ? 0.5 : 2)) {
        arm.slow = 0;
        this.noteStroke(arm);
        go('back');
      }
      return undefined;
    }
    this.armBack(arm, out);
    if ((out < 0.12 && age > 0.15) || age > 4) go('rest');
    return undefined;
  }

  // Three strokes that went nowhere: something in it is broken. It gets another chance now and then.
  noteStroke(arm) {
    arm.duds = arm.far < 0.12 ? (arm.duds ?? 0) + 1 : 0;
    arm.spent = arm.duds >= 3;
  }

  armOut(arm) {
    if (arm.how === 'gas' || arm.how === 'latch') this.out.fire.push(arm.trigger);
    else if (arm.how === 'clutch') this.shut(arm, 1);
    else this.out.set[arm.id] = arm.how === 'servo' ? arm.end / (arm.slide ? 0.001 : RAD) : arm.way;
  }

  armBack(arm, out) {
    if (arm.how === 'gas') { this.out.retract.push(arm.id); return; }
    if (arm.how === 'servo') { this.out.set[arm.id] = 0; return; }
    if (arm.how === 'clutch') { this.shut(arm, 0); return; }                      // its own weight or a spring brings it home
    if (arm.how === 'latch') { this.cock(arm, out); return; }
    // Home, but not so fast that it slams into its stop.
    const want = out > 0.03 ? -clamp(5 * out, 0.25, 3) : 0;
    this.out.set[arm.id] = out > 0.03 ? arm.way * clamp(0.25 * want + 0.35 * (want - (arm.rate ?? 0)), -1, 1) : 0;
  }

  // The wheel behind the clutch runs all the time, or there is nothing to take
  shut(arm, share) {
    if (arm.wheel) this.out.set[arm.wheel.id] ??= arm.wheel.way;
    this.out.set[arm.trigger] = share;
  }

  // Winds a spring back and lets the latch catch it, then gives the rope slack for the next shot.
  cock(arm, out) {
    this.out.retract.push(arm.trigger);
    if (!arm.recock) return;
    if (arm.rope) { this.cockByRope(arm, out); return; }
    if (out < 0.03) { this.out.set[arm.winder] = 0; return; }
    // Which way that is for a motor with gears is tried out.
    const age = this.t - (arm.woundAt ?? -9);
    if (age > 0.8) {
      if (arm.woundFrom !== undefined && out > arm.woundFrom + 0.01) arm.recock *= -1;
      arm.woundAt = this.t;
      arm.woundFrom = out;
    }
    this.out.set[arm.winder] = -arm.way * arm.recock;
  }

  // A stalled winch burns out in ten seconds. When the arm hangs on something, it gets a rest first.
  pullsInVain(arm, out) {
    if (!(abs(out - (arm.pulledAt ?? 9)) < 0.02)) { arm.pulledAt = out; arm.pulledSince = this.t; }
    return (this.t - arm.pulledSince) % 3 > 1;
  }

  cockByRope(arm, out) {
    const { rope } = arm;
    if (out > 0.03) {
      rope.paid = 0;
      this.out.set[arm.winder] = this.pullsInVain(arm, out) ? 0 : 1;          // + winds in
    } else if (rope.paid < rope.needs) {
      rope.paid += this.dt;
      this.out.set[arm.winder] = -1;
    } else this.out.set[arm.winder] = 0;
  }

  /** Is the opponent where this arm lands? With an eye on how long the arm takes to get there. */
  wantsArm(arm, out) {
    const { foe, s } = this;
    if (!foe || abs(this.up) < 0.5 || out > 0.2 || this.t < 0.4) return false;
    // A hot motor gets a longer breath between two strokes: 0.35 s up to 70% of the heat it stands, 4 s at 90%.
    const heat = this.me.motors?.[arm.motor]?.temp ?? 0;
    if (this.t - arm.since < (arm.spent ? 8 : 0.35 + 18 * max(0, heat - 0.7))) return false;
    if (arm.how === 'gas' && (this.me.gas ?? 1) < 0.04) return false;
    if (arm.rope && arm.rope.paid < arm.rope.needs) return false;
    if (arm.wheel && abs(this.me.links?.[arm.wheel.id]?.rpm ?? 0) < 0.6 * arm.wheel.top) return false;
    const off = abs(foe.bearing);
    if (Number.isFinite(s.fireAt)) return foe.gap * 1000 <= s.fireAt && off < 40;
    // It has to lie in the lane the arm goes through, not just somewhere close.
    const beside = foe.level * sin(off * RAD), ahead = foe.level * cos(off * RAD);
    if (off > 80 || ahead < 0.4 * arm.reach || beside > this.foeWide + arm.half - 0.05 * this.size) return false;
    const takes = { gas: 0.08, latch: 0.05, clutch: 0.12, servo: 0.25, motor: 0.22 }[arm.how];
    const near = foe.near - max(0, foe.closing) * takes;
    if (arm.job === 'strike') return near < arm.reach - 0.03 * this.size;
    if (arm.job === 'stab') return near < arm.reach - 0.01 * this.size;
    // Lifting: wait until they are well on it, or until they don't come any further.
    const over = arm.reach - near;
    return over > 0.09 * this.size || (this.touching && over > 0.03 * this.size && foe.closing < 0.3);
  }

  /**
   * Who keeps pushing one that lies on its back holds up the referee's count and nothing ever comes of it. So after some seconds
   * it gets room. When it drives about like that all the same, the fight goes on.
   */
  leavesItLying() {
    const { foe, t } = this;
    if (this.liesFor < LIES || t < (this.fightsLying ?? 0)) { this.roomSince = null; return false; }
    if (foe.gap < 0.25 * this.size) this.roomSince = null; else this.roomSince ??= t;
    if (this.roomSince === null || t - this.roomSince < 2 || foe.stuck > 0.8) return true;
    this.fightsLying = t + 8;
    return false;
  }

  // --- deciding --------------------------------------------------------------------------------

  decide() {
    this.pointed = this.foe && this.pointsAtUs() ? this.pointed ?? this.t : null;             // since when their business end is on us
    if (this.downFor > 0.35 && this.getUp()) return;
    if (this.plan?.name === 'up') this.plan = null;
    if (this.plan && this.t < this.plan.until && this.carryOn()) return;
    this.plan = null;
    if (!this.foe) { this.doing = 'alone'; this.wander(); return; }
    const lame = this.lame();
    if (!lame && this.isStuck()) { this.begin('free', 0.75); this.carryOn(); return; }
    if (this.foeIsBeaten()) {
      this.doing = 'waiting for the count';
      if (this.hangsOn()) { this.begin('apart', 0.7); this.carryOn(); } else this.keepClear();
      return;
    }
    if (this.isTangled()) { this.begin('apart', 0.8); this.carryOn(); return; }
    // Leaning on each other for seconds decides nothing: off again for a new run.
    if (this.pressFor > PRESSES && !lame) { this.pressFor = 0; this.begin('reset', 1.6, { why: 'for a new run', run: true }); this.carryOn(); return; }
    if (lame) { this.limp(lame); return; }
    if (this.needsSpin()) { this.doing = 'spinning up'; this.because = `${this.main.id} is at ${10 * round(10 * this.power)} %`; this.winTime(); return; }
    this.fightOn();
  }

  begin(name, seconds, more = {}) {
    const again = name === this.lastPlan && this.t - (this.lastPlanAt ?? -9) < 6;
    // A way out that got it somewhere is gone on with. Taken in turns, back and forth cancel each other, and a machine
    // that could move all along is counted out on the spot.
    const helped = again && name === 'free' && hypot(this.me.x - this.lastPlace[0], this.me.y - this.lastPlace[1]) > 0.1;
    this.tries = again ? this.tries + (helped ? 0 : 1) : 0;
    this.lastPlace = [this.me.x, this.me.y];
    this.lastPlan = name;
    this.lastPlanAt = this.t;
    this.plan = { name, from: this.t, until: this.t + seconds, n: this.tries, ...more };
    this.jam = 0;
  }

  carryOn() {
    this.doing = { free: 'getting unstuck', apart: 'pulling apart', reset: 'backing off', arc: 'limping' }[this.plan.name];
    this.because = this.plan.why ?? '';
    return this[`do_${this.plan.name}`]();
  }

  // Pushing hard and going nowhere, with nobody in the way.
  isStuck() {
    const [go, turn] = this.lastDrive ?? [0, 0];
    const trying = abs(go) > 0.35 || abs(turn) > 0.5;
    const still = hypot(this.me.vx, this.me.vy) < 0.06 * min(1, this.able.speed) + 0.02 && abs(this.me.spin) < 25;
    this.jam = trying && still && !this.touching ? this.jam + this.dt : max(0, this.jam - 3 * this.dt);
    const patience = this.body.wheels.length ? 0.7 : 1.8;
    // Just back on its wheels it hasn't had a chance yet, whatever the referee counts.
    const fresh = this.t - (this.roseAt ?? -9) < 1.5;
    return this.jam > patience || (this.me.stuck > 4 && !fresh && !this.touching && this.t - (this.lastPlanAt ?? -9) > 1.2);
  }

  // Back, forth, and turning on the way, a little differently every time.
  do_free() {
    const { n } = this.plan;
    const [go, turn] = [[-1, 0.15], [1, -0.4], [-1, -0.7], [1, 0.7], [0, 1], [0, -1], [-0.6, 1], [0.6, -1]][n % 8];
    const inwards = this.arena.wall < 0.45 * this.size ? this.awayFromWall() : 0;
    this.raw(inwards || go, turn);
    if (n > 1) this.shakeArms();
    return true;
  }

  /**
   * The side on which it still has wheels that work when the other has none left: 1 left, -1 right. 0 while it can steer.
   * It knows from its own motors, not from the drawing.
   */
  lame() {
    const { wheels, com } = this.body;
    if (this.lameAt === this.t) return this.lameSide;
    this.lameAt = this.t;
    const works = wheels.filter((w) => this.me.links?.[w.id]?.ok !== false);
    const sides = new Set(works.map((w) => sign(w.at[1] - com[1]) || 1));
    return (this.lameSide = works.length === wheels.length || sides.size !== 1 || new Set(wheels.map((w) => sign(w.at[1] - com[1]) || 1)).size < 2 ? 0 : [...sides][0]);
  }

  /**
   * Wheels on one side only: whatever they do turns it, so there is no way straight on. It swings its weapon round to them, ahead
   * for one way and back for the other. When nobody is near it goes along the longest arc that brings it closer, because one that
   * only points stands still, and is counted out.
   */
  limp() {
    const { foe, me, size } = this;
    this.doing = 'limping';
    this.because = 'wheels on one side only';
    if (foe.gap > 0.9 * size && foe.closing < 0.8 && me.stuck > 0.9) {
      this.begin('arc', 0.9, { go: abs(foe.bearing) < 90 ? 1 : -1, why: this.because });
      this.carryOn();
      return;
    }
    this.throttle = 0;
    this.order(0, this.steer(foe.bearing), 0);
  }

  do_arc() {
    this.raw(this.plan.go, 0);
    return true;
  }

  // Which of forwards and backwards leads away from a wall we stand against.
  awayFromWall() {
    const front = wrap(this.arena.wallBearing + (this.up < 0 ? -1 : 1) * (this.me.front ?? 0) - this.front);
    return this.plan.n % 3 === 2 ? 0 : abs(front) < 90 ? -1 : 1;
  }

  /**
   * An opponent that doesn't move any more is being counted out, and touching it would stop the count. So whoever is
   * pressed against one that has done nothing for some seconds backs off and lets it show whether it still can. One
   * without power or drive needs no more blows at all.
   */
  foeIsBeaten() {
    const { foe } = this;
    const done = foe.out || this.leavesItLying() || (this.waiting ? foe.stuck > 1.5 || foe.idle > 2 : foe.stuck > 3.6 || foe.idle > 5);
    this.waiting = done && this.counted && this.me.stuck < 6;
    return this.waiting;
  }

  isTangled() { return this.touchFor > (this.weapons.length ? 1.4 : 2.6) || this.hangsOn(2); }

  /** In contact and going nowhere for some seconds, however hard it drives. */
  hangsOn(seconds = 0.6) { return this.touching && (this.me.jammed ?? 0) > seconds; }

  // Straight back is what frees a machine most often. When it doesn't, every try pulls another way: two shapes that hold
  // each other come apart the way they went together, and nobody knows which way that was.
  do_apart() {
    const { n } = this.plan;
    const [go, turn] = [[-1, 0], [-1, 0.6], [-1, -0.6], [1, 0.7], [-1, 0], [0, 1], [0, -1], [1, -0.7]][n % 8];
    if (go < 0 && this.arena.wall < 0.5 * this.size && abs(wrap(this.arena.wallBearing)) > 120) this.raw(0.7, n % 2 ? -0.9 : 0.9);
    else this.raw(go, turn);
    if (n > 1) this.shakeArms();
    return this.apartFor < 0.35;
  }

  // --- getting time for the weapon --------------------------------------------------------------

  needsSpin() {
    const w = this.main;
    if (!w || w.dead || this.foe.down || (this.hurries() && this.power > 0.25)) return false;
    const { spinUp, style } = this.s;
    if (this.spun === undefined) this.spun = false;
    if (this.power >= spinUp * 0.97) { this.spun = true; this.spinSince = null; return false; }
    // Once it has been up to speed, how far it may drop before backing off is a question of what that costs.
    const slow = this.spinTime(w) > 1.1;
    const low = style === 'hitrun' ? 0.8 * spinUp : slow ? 0.5 * spinUp : 0.3 * spinUp;
    if (this.spun && this.power > low) return false;
    this.spun = false;
    this.spinSince ??= this.t;
    // It doesn't get any faster than this, or we have waited long enough: go with what there is. But a weapon that
    // stands still wins nothing, so as soon as there is some room, or after a while of pushing, it tries again.
    // Somebody who leans on it can hold it at nothing for good: then getting away from there comes first for longer.
    const waited = this.t - this.spinSince;
    const patience = clamp(2.2 * this.spinTime(w), 2.5, 9) * (this.power < 0.2 ? 2 : 1);
    if (waited > patience + (this.foe.gap > 0.8 * this.size ? 1 : 4)) { this.spinSince = this.t; return true; }
    if (waited > patience) { this.spun = true; return false; }
    return true;
  }

  /** Seconds to the speed it wants before going in: measured the first time, guessed before. */
  spinTime(w) {
    if (w.seconds) return w.seconds;
    if (this.power >= this.s.spinUp) { w.seconds = max(0.2, this.t); return w.seconds; }
    return w.energy > 1500 ? 3 : 1.5;
  }

  // Keep the distance and keep facing them. Standing still is fine as long as nobody comes.
  winTime() {
    const { foe } = this;
    const coming = foe.closing > 0.4 && foe.gap < 2.2 * this.size;
    const close = foe.gap < 0.9 * this.size;
    if (close || coming) { this.retreat(); return; }
    // Not on the same spot until the referee begins to count, and not straight at them either.
    if (this.me.stuck > 1.2) this.strolls = this.t + (this.heavy ? 1.6 : 0.6);                     // a large one needs half a second for its clutch alone
    if (this.t < (this.strolls ?? 0) && foe.gap > 1.2 * this.size) this.stroll(); else this.hold(foe.bearing);
  }

  // A few steps round them at the distance there is.
  stroll() {
    const { foe } = this, a = (foe.away + 180 + 25 * this.sideToTake()) * RAD;
    const [x, y] = this.inside([foe.x + foe.level * cos(a), foe.y + foe.level * sin(a)], 0.6 * this.size);
    if (this.main.round || this.slides) this.driveTo(x, y, 0.35 * this.able.speed);
    else this.face(foe.bearing + clamp(this.bearingTo(x, y) - foe.bearing, -35, 35), 0.3 * this.able.speed);
  }

  hold(bearing) { this.face(bearing, 0); }

  // --- attacking -------------------------------------------------------------------------------

  fightOn() {
    const { style } = this.s;
    if (this.justHit() && this.worthBackingOff()) { this.begin('reset', this.resetTime(), { why: `${this.main?.id ?? 'the weapon'} lost its speed` }); this.carryOn(); return; }
    if (!this.hurries() && ((style === 'counter' && this.waitForIt()) || this.flank())) return;
    this.charge();
  }

  /** Nothing has landed for a long time and the judges are about to decide: now or never. */
  hurries() { return (this.arena.quietLeft ?? 99) < 8; }

  justHit() {
    const hit = this.t - this.hitAt < 0.5 && this.hitAt !== this.usedHit;
    return hit && this.t - this.hitAt > 0.12;
  }

  worthBackingOff() {
    this.usedHit = this.hitAt;
    if (this.foe.down || this.foe.stuck > 2) return false;
    if (this.s.style === 'hitrun') return true;
    return this.main && !this.main.dead && this.power < 0.6 * this.s.spinUp && this.spinTime(this.main) > 0.5;
  }

  resetTime() { return clamp(1.2 * (this.main ? this.spinTime(this.main) : 1), 0.6, 3); }

  // Away until the weapon is worth something again or there is room for a new start.
  do_reset() {
    const { foe, size } = this;
    if (!foe || (foe.down && !this.plan.run)) return false;
    this.retreat();
    if (this.plan.run) return foe.gap < 1.3 * size;
    return foe.gap < 2.5 * size && !(this.power > 0.97 * this.s.spinUp && foe.gap > 0.5 * size);
  }

  // Go for where they will be, with the business end first and all the speed the aim allows.
  charge() {
    const { foe, able, size } = this;
    this.doing = 'attacking';
    this.because = foe.down ? 'it lies on its back' : foe.facing > OPEN ? 'its side is open' : this.sees ? 'the camera has it' : '';
    const speed = able.speed * this.s.speed;
    const time = clamp(foe.level / max(foe.closing, 0.6 * speed, 0.4), 0, 0.7);
    const shift = min(1, 0.7 * foe.level / max(foe.speed * time, 1e-6));
    const x = foe.x + foe.vx * time * 0.8 * shift, y = foe.y + foe.vy * time * 0.8 * shift;
    const bearing = this.main?.round ? wrap(headingOf(x - this.me.x, y - this.me.y) - this.facing) : this.bearingTo(x, y);
    if (this.main?.round) { this.runAt(bearing, speed); return; }

    // With the business end on the flank it is the nose that has to point at them on the way there.
    const aside = !this.slides && abs(cos(this.front * RAD)) < 0.5 && foe.gap > 0.35 * size;
    const off = abs(aside ? wrap(bearing + this.front) : bearing);
    // Too close to turn in time: give way a little instead of showing them a flank.
    if (off > 50 && foe.gap < 0.35 * size && !this.touching) { this.face(bearing, -0.35 * speed); return; }
    if (this.arms.some((a) => a.job === 'strike' && !a.spent) && !this.main) { this.standAtReach(bearing, speed); return; }
    const straight = clamp(1.3 - off / (foe.gap < 0.6 * size ? 28 : 50), 0, 1);
    this.face(bearing, 1.3 * speed * straight, { ram: off < 25 });
  }

  // Hammers want them at the end of the arm, not in our face.
  standAtReach(bearing, speed) {
    const arm = this.arms.find((a) => a.job === 'strike' && !a.spent);
    const { foe, size } = this;
    const want = arm.reach - 0.06 * size;
    const gap = foe.near - want;
    const off = abs(bearing);
    // Fast across the box, but slow enough at the end to stop in front of them.
    const come = 0.9 + sqrt(5 * max(gap, 0));
    if (gap > 0.25 * size) { this.face(bearing, min(speed, come) * clamp(1.3 - off / 45, 0, 1), { ram: true }); return; }
    if (arm.phase !== 'rest' && foe.near < want - 0.05 * size) { this.face(bearing, -0.3 * speed); return; }
    this.face(bearing, clamp(3 * gap / size, -0.4, 0.8) * speed + 0.12 * speed * (off < 20 ? 1 : 0), { ram: true });
  }

  /**
   * Round to their side instead of straight into their weapon: an arc at arm's length until they no longer point at us, then in.
   * Not for long. Somebody who turns on the spot is quicker than anybody who runs round them, and then it never opens.
   */
  flank() {
    const { foe, t } = this;
    if (this.pointed === null && this.round && foe.facing > OPEN) this.goIn(1.2);
    if (this.pointed === null || this.goingIn > t) { this.round = null; return false; }
    // A glimpse of it is not enough: from behind the glass their nose is guessed, and the guess trembles.
    if (!this.round && t > 0.5 && t - this.pointed < 0.15) return false;
    this.round ??= { since: t, way: this.sideToTake() };
    if (t - this.round.since > (this.s.style === 'circle' ? 4.5 : 3)) return this.goIn(2.5);
    if (this.comesTooFast()) return this.goIn(1);
    this.doing = 'going round';
    this.because = foe.armed ? 'its weapon turns' : 'it points at me';
    const [x, y] = this.alongArc(this.round.way);
    // No faster than the tyres hold it on such a circle.
    const speed = min(1.1 * this.able.speed * this.s.speed, sqrt(0.6 * this.body.push / this.body.mass * max(this.clearance(), foe.level))), way = this.bearingTo(x, y);
    if (this.slides) this.glide(this.facing + way, speed, foe.bearing);
    else this.face(way, speed * clamp(1.35 - abs(way) / 70, 0.12, 1));
    return true;
  }

  /** They are on us before we have gone much further: just time enough to turn the weapon to them. */
  comesTooFast() {
    const { foe, able } = this, turn = abs(foe.bearing) / min(450 / sqrt(max(1, this.size)), 0.7 * able.turnRate);
    return foe.closing > 0.3 && foe.gap < max(0.3 * this.size, foe.closing * (0.12 * this.size + turn));
  }

  /**
   * Going round pays while their business end is on us. Past us it points all the time while they go round as well: that is an
   * opening only for who is near enough to be there before they have turned.
   */
  pointsAtUs() {
    const { foe, size } = this;
    if (foe.facing > OPEN && (!this.round || foe.gap < NEAR * size || (foe.stuck > 1 && foe.speed < 0.3 && abs(foe.raw.spin) < 40))) return false;
    // Who stands there while the weapon comes up to speed is not beaten.
    return !foe.down && (foe.armed || foe.stuck < 1.5) && foe.gap > 0.12 * size && this.able.speed > 0.8;
  }

  goIn(seconds) {
    this.goingIn = this.t + seconds;
    this.round = null;
    return false;
  }

  /**
   * Left or right round them: the side of their nose we are on already, unless there is no room. Right in front of it always to
   * their left: two that both do that go round each other, and with one to the left and one to the right they would meet.
   */
  sideToTake() {
    const { foe } = this, room = (way) => { const [x, y] = this.besideThem(way, 70); return this.arena.half - max(abs(x), abs(y)); };
    const mine = wrap(foe.away + 180 - this.theirFront()) > -20 ? 1 : -1;
    return room(mine) < 0.45 * this.size && room(-mine) > room(mine) ? -mine : mine;
  }

  theirFront() {
    const { raw } = this.foe;
    return raw.heading + (raw.up < 0 ? -1 : 1) * (raw.front ?? 0);
  }

  besideThem(way, deg) {
    const { foe } = this, a = (this.theirFront() + way * deg) * RAD, far = this.clearance();
    return [foe.x + far * cos(a), foe.y + far * sin(a)];
  }

  /** m from their middle at which nothing of either reaches the other. */
  clearance() { return max(ROUND * this.size, this.foeWide + this.nose + 0.3 * this.size); }

  // The next bit of the arc: a third of the way round from where we stand, and closer to them the further round.
  alongArc(way) {
    const { foe } = this, here = foe.away + 180, left = abs(wrap(this.theirFront() + way * 105 - here));
    const step = min(48, left), a = (here + way * step) * RAD;
    const far = max(this.clearance(), foe.level * (left > 60 ? 0.72 : 0.6));
    return this.inside([foe.x + far * cos(a), foe.y + far * sin(a)], 0.45 * this.size + 0.5 * this.nose);
  }

  // Hold the middle, turn with them, and jump when they come.
  waitForIt() {
    const { foe, me, able, size } = this;
    const lunge = foe.gap < 0.75 * size || (foe.closing > 0.8 && foe.gap < 1.3 * size) || foe.facing > 100 || foe.stuck > 1.5 || foe.down;
    if (lunge || this.touching) this.lunges = this.t + 0.8;             // once begun it is gone through with
    if (this.t < this.lunges) { this.waitSince = null; return false; }
    this.waitSince ??= this.t;
    if (this.t - this.waitSince > 6) { if (this.t - this.waitSince > 8.5) this.waitSince = null; return false; }
    this.doing = 'holding the middle';
    const home = hypot(me.x, me.y);
    if (home > 0.7 * size && foe.gap > 1.2 * size && home < foe.level) { this.driveTo(0, 0, 0.7 * able.speed); return true; }
    this.face(foe.bearing, me.stuck > 1.8 ? 0.35 * able.speed : 0);
    return true;
  }

  // --- keeping away ----------------------------------------------------------------------------

  /** Away from them with the business end towards them, as long as there is room behind. */
  retreat() {
    const { foe, me, able } = this;
    const [x, y] = this.quietSpot(1.1 * this.size);
    const way = headingOf(x - me.x, y - me.y);
    const behind = abs(wrap(way - (foe.away + 180)));
    if (this.slides) { this.glide(way, able.speed, foe.bearing); return; }
    if (behind < 55 && this.room(foe.away + 180) > 0.35 * this.size) {
      // Backwards, and steering a little so that the tail goes where there is room.
      this.face(foe.bearing + 0.35 * wrap(way - (foe.away + 180)), -able.speed);
      return;
    }
    this.driveTo(x, y, able.speed);
  }

  // Of sixteen ways to go, the one that ends far from them, off the walls and needs little turning.
  quietSpot(step) {
    const { me, foe, size } = this;
    let best = null, most = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = k * 22.5 * RAD;
      const x = me.x + step * cos(a), y = me.y + step * sin(a);
      const edge = this.arena.half - max(abs(x), abs(y));
      if (edge < 0.35 * size) continue;
      const fx = foe.x + 0.4 * foe.vx, fy = foe.y + 0.4 * foe.vy;
      const past = abs(wrap(k * 22.5 - foe.away)) < 40 ? 1.5 : 0;        // that would be through them
      const turn = min(abs(wrap(k * 22.5 - this.facing)), abs(wrap(k * 22.5 - this.facing - 180))) / 90;
      const score = hypot(x - fx, y - fy) / size + 0.4 * min(edge / size, 1) - 0.35 * turn - past;
      if (score > most) { most = score; best = [x, y]; }
    }
    return best ?? [me.x * 0.5, me.y * 0.5];
  }

  // Let the referee count, a good metre away, and keep moving so that nobody counts at us.
  keepClear() {
    const { foe, me, able, size } = this;
    if (foe.level < this.nose + this.foeWide + 0.7 * size) { this.retreat(); return; }
    if (me.stuck < 1.6 && !this.pacing) { this.hold(foe.bearing); return; }
    this.pacing = me.stuck > 0.3 || (this.pacing && this.t < this.paceUntil);
    this.paceUntil = this.pacing && !(this.paceUntil > this.t) ? this.t + 0.8 : this.paceUntil;
    if (foe.level > 1.6 * size) { this.face(foe.bearing, 0.4 * able.speed); return; }
    this.retreat();
  }

  wander() {
    const { me, able } = this;
    if (max(abs(me.x), abs(me.y)) > this.size) this.driveTo(0, 0, 0.5 * able.speed);
    else this.face(20, 0.2 * able.speed);
  }

  // --- getting up ------------------------------------------------------------------------------

  /** What could put it back on its wheels: what the builder named, an arm, or a rotor to kick with. */
  findRighter(named) {
    if (named) {
      const known = this.weapons.find((w) => w.id === named) ?? this.body.weapons(this.s?.front ?? 0, [named], null)[0];
      if (known) return known;
    }
    return this.arms[0] ?? null;
  }

  getUp() {
    const lying = abs(this.up) < 0.55;
    if (!lying && this.happyUpsideDown()) return false;
    if (this.plan?.name !== 'up') this.plan = { name: 'up', from: this.t, until: Infinity };
    this.doing = 'getting up';
    const age = this.t - this.plan.from;
    if (this.righter?.kind === 'arm') this.kickToRise(this.righter);
    // On its side the wheels may still catch the floor; on its back a rocking helps the arm.
    const rock = sign(sin(age * 2 * PI / 1.1)) || 1;
    this.raw(rock * (lying ? 1 : 0.8), lying ? rock * 0.6 : age % 5 > 3.4 ? 1 : 0);
    if (!this.righter || age > 5) this.kickWithRotors(age);
    return true;
  }

  // Out with a bang, all the way home again (a machine that lies on its arm needs a while for that),
  // and the next one when everything has come to rest.
  kickToRise(arm) {
    const { me } = this;
    const out = arm.was ?? 0;
    if (!arm.kick || this.t - arm.kick.seen > 0.5) arm.kick = { push: true, since: this.t };
    const { kick } = arm;
    const age = this.t - kick.since;
    const still = hypot(me.vx, me.vy, me.vz) < 0.25;
    const turn = kick.push ? age > 0.75 || (out > 0.93 && age > 0.4) : (out < 0.1 && still && age > 0.3) || age > 2.6;
    if (turn) arm.kick = { push: !kick.push, since: this.t };
    arm.kick.seen = this.t;
    this.kickWithArm(arm, arm.kick.push);
  }

  kickWithArm(arm, push) {
    this.held = arm;
    if (arm.how === 'latch') this.kickWithSpring(arm);
    else if (arm.how === 'gas') this.out[push ? 'fire' : 'retract'].push(arm.trigger);
    else if (arm.how === 'servo') this.out.set[arm.id] = push ? arm.end / (arm.slide ? 0.001 : RAD) : 0;
    else if (arm.how === 'clutch') this.shut(arm, push ? 1 : 0);
    else this.out.set[arm.id] = push ? arm.way : -arm.way;
  }

  // One shot, half a second for what it does, then wind it up for the next.
  kickWithSpring(arm) {
    const ready = (arm.was ?? 0) < 0.05 && (!arm.rope || arm.rope.paid >= arm.rope.needs);
    if (ready && !(arm.kickedAt > this.t - 1)) arm.kickedAt = this.t;
    if (this.t - (arm.kickedAt ?? -9) < 0.5) this.armOut(arm);
    else this.cock(arm, arm.was ?? 0);
  }

  // A rotor that is started or stopped turns the machine the other way, and its teeth find the floor.
  kickWithRotors(age) {
    for (const w of this.spinners) {
      if (w.level < 0.5) continue;
      const beat = age % 3.2;
      this.out.set[w.id] = w.oneWay ? (beat < 1.6 ? 1 : 0) : beat < 1.6 ? 1 : -1;
    }
  }

  shakeArms() {
    const beat = this.t % 1.2 < 0.6;
    for (const arm of this.arms) {
      if (arm.how === 'latch') continue;
      this.held = arm;
      this.kickWithArm(arm, beat);
    }
  }

  // --- driving ---------------------------------------------------------------------------------

  bearingTo(x, y) { return wrap(headingOf(x - this.me.x, y - this.me.y) - this.facing); }

  inside([x, y], margin) {
    const h = this.arena.half - margin;
    return [clamp(x, -h, h), clamp(y, -h, h)];
  }

  /** Metres from our outline to the wall in a direction of the box. */
  room(heading) {
    const { me, arena } = this;
    const c = cos(heading * RAD), s = sin(heading * RAD);
    const along = min(
      abs(c) > 1e-6 ? (arena.half - sign(c) * me.x) / abs(c) : Infinity,
      abs(s) > 1e-6 ? (arena.half - sign(s) * me.y) / abs(s) : Infinity);
    const a = heading - me.heading;
    return along - this.body.reach([cos(a * RAD), sin(a * RAD)]);
  }

  /** m/s² it may brake with, tail first or front first. */
  stopping(back = false) {
    const deg = round(this.front + (back ? 180 : 0));
    if (!this.stops.has(deg)) this.stops.set(deg, this.body.brakesAt(deg));
    return this.stops.get(deg);
  }

  /** The most speed that can still be braked away before the wall. */
  speedFor(room, back = false) {
    const brake = min(0.45 * this.body.push / this.body.mass + 0.6, this.stopping(back));
    return max(0.12 * this.able.speed, sqrt(2 * brake * max(0, room - 0.08 * this.size)));
  }

  /** To a spot, front first or tail first, whichever is less turning. */
  driveTo(x, y, speed) {
    const b = this.bearingTo(x, y);
    const far = hypot(x - this.me.x, y - this.me.y);
    const v = min(speed, 3.5 * far + 0.1);
    this.runAt(b, v);
  }

  runAt(bearing, speed) {
    if (this.slides) { this.glide(this.facing + bearing, speed, 0); return; }
    const tail = abs(bearing) > 100 || (abs(bearing) > 75 && this.tailFirst);
    this.tailFirst = tail;
    const b = tail ? wrap(bearing + 180) : bearing;
    const straight = clamp(1.25 - abs(b) / 55, 0, 1);
    this.face(b, (tail ? -1 : 1) * speed * straight, { ram: true });
  }

  /** Any direction at once, for omni and mecanum wheels. heading: of the box. bearing: where to turn the front. */
  glide(heading, speed, bearing) {
    const v = min(speed, this.speedFor(this.room(heading)));
    const a = (heading - this.me.heading) * RAD;
    const turn = this.steer(bearing);
    this.order(cos(a) * v / this.able.speed, turn, sin(a) * v / this.able.speed);
  }

  /**
   * Turns the front to a bearing and moves along it at a speed (negative: tail first).
   * ram: the opponent is in the way, so the wall behind them matters less.
   */
  face(bearing, speed, { ram = false } = {}) {
    const { able, foe } = this;
    let v = speed;
    if (v) {
      const room = this.room(this.facing + (v < 0 ? 180 : 0));
      const hitsThem = ram && foe && v > 0 && abs(foe.bearing) < 30 && foe.near < room + this.nose + 0.25 * this.size;
      // They take most of it, but a wedge slides under them and on into the wall.
      v = sign(v) * min(abs(v), this.speedFor(room, v < 0) + (hitsThem ? THROUGH : 0));
    }
    const turn = this.steer(bearing);
    const c = cos(this.front * RAD), side = sin(this.front * RAD);
    // Keep something for the turn: the two share the same wheels.
    const share = max(0, 1 - 0.55 * abs(turn));
    const go = this.speedControl(v, share);
    if (abs(c) >= 0.5) this.order(sign(c) * go, turn, this.slides ? side * go : 0);
    else if (this.slides) this.order(c * go, turn, side * go);
    else this.broadside(bearing, go);
  }

  // The business end is on the flank and the wheels only roll along: come close nose first, then swing it in.
  broadside(bearing, go) {
    const nose = wrap(bearing + this.front);
    if (!this.foe || this.foe.gap > 0.35 * this.size) this.order(go * clamp(1.2 - abs(nose) / 50, 0, 1), this.steer(nose), 0);
    else this.order(0.25 * sign(cos(nose * RAD)), this.steer(bearing), 0);
  }

  // Throttle for a speed towards the front, changed no faster than the tyres can follow. Nobody stamps on the pedals of a car:
  // from nothing to all takes 0.14 s with a machine of 13.6 kg and most of a second with one of 1,200.
  speedControl(v, share) {
    const { able, dt } = this;
    let want = clamp(v / able.speed + 1.2 * (v - this.pace) / able.speed + this.shove('go', abs(v) > 0.15 ? v : 0, this.pace), -share, share);
    // What the tyres hold on the bend is gone for braking: with all of it at once the tail comes round.
    const bend = clamp(abs(this.pace * this.me.spin * RAD) / (this.body.push / 0.6 / this.body.mass), 0, 0.95);
    // With a wall in front it brakes as hard as it must: better on its nose for a moment than into the steel.
    const back = this.pace < 0, must = this.pace ** 2 / 2 / max(0.05, this.room(this.facing + (back ? 180 : 0)) - 0.1 * this.size);
    const brake = max(this.stopping(back) * sqrt(1 - bend * bend), must > 0.5 * this.stopping(back) ? 1.5 * must : 0);
    // At which throttle it just rolls along is only known roughly: as long as it does not get slower the pedal comes up further.
    const slower = this.dt ? (abs(this.paceWas ?? this.pace) - abs(this.pace)) / dt : 0;
    this.paceWas = this.pace;
    this.ease = clamp((this.ease ?? 0) + (slower < 0.5 * brake ? 3 : -3) / max(1, this.size) * dt, 0, 1);
    if (abs(want) > abs(this.pace) / able.speed) this.ease = 0;
    const least = abs(this.pace) / able.speed - max(0.04, brake / able.bite) - this.ease;
    if (least > 0) want = back ? min(want, -least) : max(want, least);
    const braking = want * this.throttle < 0 || abs(want) < abs(this.throttle);
    const most = (braking ? 14 : 7) / max(1, this.size) * dt;
    this.throttle += clamp(want - this.throttle, -most, most);
    return clamp(this.throttle, -1, 1);
  }

  /**
   * Turn order for a bearing. The turn rate asked for is one that can still be stopped in time
   * (it goes with the root of the angle), and never one at which the rotor would tip the machine over.
   */
  steer(bearing) {
    const { me, body, able, dt } = this;
    const most = min(this.tipRate(), 520 / sqrt(max(1, this.size)), 0.8 * able.turnRate);
    const off = abs(bearing);
    const rate = sign(bearing) * min(most, 9 * off, sqrt(0.9 * body.brisk * off));
    this.wanted = rate;
    const error = rate - me.spin;
    // How long the machine takes to follow, and with that how hard it may be corrected.
    const lag = clamp(able.turnRate / body.brisk, 0.05, 0.9 * max(1, this.size));
    const gain = clamp(lag / 0.09 - 1, 0.6, 5);
    if (off < 70 && abs(error) < 200) this.integral = clamp(this.integral + error / able.turnRate * dt * 4, -0.35, 0.35);
    else this.integral *= 0.9;
    return clamp(rate / able.turnRate + gain * error / able.turnRate + this.integral + this.shove('turn', off > 20 ? rate : 0, me.spin), -1, 1);
  }

  /**
   * What a large machine needs on top before it moves at all. Runners under its front and tyres dragged sideways hold it up to half the pedal,
   * so a gentle order is answered by nothing: it stood for five seconds with its clutch slipping and was counted. As long as it stands, more;
   * once it goes, less again. A small one has no such range.
   */
  shove(kind, want, has) {
    if (!this.heavy || this.moves) return 0;
    const was = this.shoves[kind], goes = want ? has / want : 1, more = goes < 0.25 ? 1.2 : goes > 0.6 ? -2.5 : 0;
    this.shoves[kind] = sign(want) * clamp((was * want < 0 ? 0 : abs(was)) + more * (this.dt || 0), 0, 1);
    return this.shoves[kind];
  }

  /** deg/s at which a level rotor lifts one side of the machine: H Ω = half the weight times the stance. */
  tipRate() {
    const { body } = this;
    const [hx, hy] = this.spinH;
    const roll = abs(hy) / max(body.halfWide, 0.03), pitch = abs(hx) / max(body.halfLong, 0.03);
    const worst = max(roll, pitch);
    if (worst < 1e-3) return Infinity;
    const limit = body.mass * G / worst / RAD;
    // Already leaning: ease off further.
    const lean = clamp((abs(this.up) - 0.9) / 0.09, 0.35, 1);
    return max(35, 0.6 * limit * lean);
  }

  raw(go, turn, strafe = 0) {
    this.throttle = go;
    this.integral = this.shoves.go = this.shoves.turn = 0;
    const c = cos(this.s.front * RAD);
    this.order((c < -0.2 ? -1 : 1) * go, turn, strafe);
  }

  order(go, turn, strafe) {
    const { able } = this;
    // On legs the speed it can take counts for turning and backing off as well, or it throws itself over. On its back
    // there is nothing left to fall.
    const most = this.moves && this.up > 0.3 ? this.s.speed : 1;
    const steer = this.size > 1.5 ? this.eased(turn) : turn;
    this.out.drive = [clamp(go * able.goSign, -most, most), clamp(steer * able.turnSign, -most, most), clamp(strafe, -most, most)];
    if (this.gears.box) this.gears.drive(this.out, this.me, this.out.drive[0], this.out.drive[1], this.t);
  }

  // The turn of a large machine follows the hands on its levers, which take a moment from one end to the other.
  eased(turn) {
    const most = 9 / this.size * this.dt;
    this.lever = (this.lever ?? 0) + clamp(turn - (this.lever ?? 0), -most, most);
    return this.lever;
  }
}

// The cameras on board and where their lenses sit: m ahead and to the left of the middle.
function lensesOf({ items = [] }, com) {
  return items.filter((i) => /camera/.test(i.spec?.type ?? '') && i.place).map((i) => {
    const { r, t } = i.place, { lens = [0, 0, 0] } = i.spec;
    const [x, y] = [0, 1].map((k) => (r[k][0] * lens[0] + r[k][1] * lens[1] + r[k][2] * lens[2] + t[k]) / 1000 - com[k]);
    return { id: i.id, x, y };
  });
}
