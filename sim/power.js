// The electrics of a machine while it runs: cells, wires, joints, controllers, motors, receivers and whatever else
// has been soldered in, solved as one circuit; plus the gas side, and the drivetrain (drivetrain.js) they feed.
//
// Every pad of every component is a node and every conductor between two pads is a resistor. The node voltages
// are found 480 times a second for whatever network the wires make: several batteries, separate islands, relays,
// capacitors, diodes, motors straight on a battery. Nothing knows about a "battery, controller, motor" chain.
//
// A motor is its winding resistance and the voltage it generates at the speed it will have at the end of the step.
// That speed depends on the current, so part of the motor's inertia shows up as a little extra resistance. This
// is what keeps a tiny rotor from hunting at 480 steps a second.
//
// SI units; temperatures are kelvins above a 25 C room.

import { FASTEST } from '../core/limits.js';
import { Drivetrain, Pneumatics, Strut, clamp, round, inertiaAbout } from './drivetrain.js';
import { Engines } from './engine.js';
import { Leaks, Oil } from './fluids.js';
import { HighVolt } from './highvolt.js';
import { groupOf } from '../core/plumbing.js';
import { isCoil } from '../core/electrics.js';
import { flowsIn } from '../core/catalog/wiring.js';

const { abs, min, max, sign, sqrt, PI } = Math;
const above = (x, other) => (x > 0 ? x : other);
const RPM = 2 * PI / 60;
const ROOM = 25;                    // C
const OPEN = 1e-9;                  // S, an open contact
const CUT = {
  gas: 'the gas behind it is gone', oil: 'the oil sprays out of it', water: 'the cooling water runs out of it', fuel: 'no fuel comes through it any more',
};
const HOSE_SAFETY = 4;              // hoses are sold for a quarter of the pressure that bursts them
const SPIN_UP = 0.015;              // s, how long a small brushed motor takes to follow, on its own
const LEAK = 1e-6;                  // S from every node to nowhere, so that islands without a reference can be solved
const SLOW = 8;                     // steps between two looks at temperatures
const COPPER_WARMS = 0.0039;        // resistance per kelvin
const FIND = 0.05;                  // s, for a controller without a sensor to find a rotor that has just stopped

// ============================================================================================== the solver

/**
 * Nodal analysis of any network of resistors with voltage sources in series, plus ideal converters.
 * The matrix is symmetric and positive, and its pattern only changes when something is soldered on, so the order of
 * elimination is worked out once and each step only runs through it.
 */
export class Network {
  constructor() {
    this.size = 0;
    this.branches = [];
    this.bridges = [];
    this.stale = true;
  }

  node() {
    this.stale = true;
    return this.size++;
  }

  /** Current from a to b: i = g (Va − Vb − e) + j. A cell from − to + has e = −volts. */
  branch(a, b, g = OPEN, e = 0) {
    const branch = { a, b, g, e, j: 0, i: 0, da: 0, db: 0, off: -1 };
    this.branches.push(branch);
    this.stale = true;
    return branch;
  }

  /**
   * Half bridge, or any lossless converter: holds node o at n + d × (p − n) behind 1/g ohm, and draws d times its
   * output current from p and the rest from n. i flows out of it into o.
   */
  bridge(p, n, o, g, d = 0) {
    const bridge = { p, n, o, g, d, i: 0, dp: 0, dn: 0, do: 0, pn: -1, po: -1, no: -1 };
    this.bridges.push(bridge);
    this.stale = true;
    return bridge;
  }

  /** Order of elimination, and where everything lands. Runs only when the network has changed. */
  plan() {
    const n = this.size;
    const near = Array.from({ length: n }, () => new Set());
    const tie = (a, b) => {
      if (a === b) return;
      near[a].add(b);
      near[b].add(a);
    };
    for (const { a, b } of this.branches) tie(a, b);
    for (const { p, n: q, o } of this.bridges) {
      tie(p, q);
      tie(p, o);
      tie(q, o);
    }
    const place = new Int32Array(n);
    const columns = eliminate(near, place);
    this.layOut(columns, place);
    this.stamps(place);
    this.stale = false;
  }

  layOut(columns, place) {
    const n = this.size;
    this.place = place;
    this.start = new Int32Array(n + 1);
    const rows = [];
    this.where = new Map();
    columns.forEach((column, k) => {
      this.start[k] = rows.length;
      column.sort((x, y) => x - y);
      for (const row of column) {
        this.where.set(k * n + row, rows.length);
        rows.push(row);
      }
    });
    this.start[n] = rows.length;
    this.row = Int32Array.from(rows);
    const fill = [];
    columns.forEach((column) => {
      for (let i = 0; i < column.length; i++) {
        for (let j = i + 1; j < column.length; j++) fill.push(this.where.get(column[i] * n + column[j]));
      }
    });
    this.fill = Int32Array.from(fill);
    this.diag = new Float64Array(n);
    this.off = new Float64Array(rows.length);
    this.inv = new Float64Array(n);
    this.x = new Float64Array(n);
    this.volts = this.volts?.length === n ? this.volts : grown(this.volts, n);
  }

  stamps(place) {
    const n = this.size;
    const at = (a, b) => (a === b ? -1 : this.where.get(min(place[a], place[b]) * n + max(place[a], place[b])));
    for (const b of this.branches) {
      b.da = place[b.a];
      b.db = place[b.b];
      b.off = at(b.a, b.b);
    }
    for (const b of this.bridges) {
      b.dp = place[b.p];
      b.dn = place[b.n];
      b.do = place[b.o];
      b.pn = at(b.p, b.n);
      b.po = at(b.p, b.o);
      b.no = at(b.n, b.o);
    }
  }

  solve() {
    if (this.stale) this.plan();
    this.assemble();
    this.factor();
    this.substitute();
    this.currents();
  }

  assemble() {
    const { diag, off, x } = this;
    diag.fill(LEAK);
    off.fill(0);
    x.fill(0);
    for (const b of this.branches) {
      const { g, da, db } = b;
      diag[da] += g;
      diag[db] += g;
      if (b.off >= 0) off[b.off] -= g;
      const push = g * b.e - b.j;
      x[da] += push;
      x[db] -= push;
    }
    for (const b of this.bridges) {
      const { g, d, dp, dn } = b;
      const r = 1 - d;
      diag[dp] += g * d * d;
      diag[dn] += g * r * r;
      diag[b.do] += g;
      if (b.pn >= 0) off[b.pn] += g * d * r;
      if (b.po >= 0) off[b.po] -= g * d;
      if (b.no >= 0) off[b.no] -= g * r;
    }
  }

  factor() {
    const { diag, off, inv, start, row, fill, size } = this;
    let t = 0;
    for (let k = 0; k < size; k++) {
      const one = 1 / diag[k];
      inv[k] = one;
      const end = start[k + 1];
      for (let i = start[k]; i < end; i++) {
        const a = off[i] * one;
        diag[row[i]] -= a * off[i];
        for (let j = i + 1; j < end; j++) off[fill[t++]] -= a * off[j];
      }
    }
  }

  substitute() {
    const { off, inv, start, row, x, size, place, volts } = this;
    for (let k = 0; k < size; k++) {
      const v = x[k] * inv[k];
      x[k] = v;
      for (let i = start[k]; i < start[k + 1]; i++) x[row[i]] -= off[i] * v;
    }
    for (let k = size - 1; k >= 0; k--) {
      let sum = 0;
      for (let i = start[k]; i < start[k + 1]; i++) sum += off[i] * x[row[i]];
      x[k] -= sum * inv[k];
    }
    for (let n = 0; n < size; n++) volts[n] = x[place[n]];
  }

  currents() {
    const { volts } = this;
    for (const b of this.branches) b.i = b.g * (volts[b.a] - volts[b.b] - b.e) + b.j;
    for (const b of this.bridges) b.i = b.g * (volts[b.n] + b.d * (volts[b.p] - volts[b.n]) - volts[b.o]);
  }
}

/** Minimum degree ordering. Fills place (node → position) and returns, per position, the later rows it touches. */
function eliminate(near, place) {
  const n = near.length;
  const left = new Set(near.keys());
  const order = [];
  for (let k = 0; k < n; k++) {
    let best = -1;
    for (const c of left) if (best < 0 || near[c].size < near[best].size) best = c;
    left.delete(best);
    place[best] = k;
    const around = [...near[best]];
    order.push(around);
    for (const a of around) {
      near[a].delete(best);
      for (const b of around) if (a !== b) near[a].add(b);
    }
  }
  return order.map((around) => around.map((node) => place[node]));
}

function grown(old, n) {
  const out = new Float64Array(n);
  if (old) out.set(old.subarray(0, min(n, old.length)));
  return out;
}

// ============================================================================================== cells

// A data sheet gives the torque a gearbox may see for a moment, again and again. What shears its teeth in one
// go is more. By hand, for a 36 mm planetary box sold for 14 N m: three planets on a circle of 9.6 mm radius,
// two meshes each, so 14 / (6 x 0.0096) = 243 N on a tooth. Teeth of module 0.6, 8 mm wide, form factor 0.3:
// 243 / (8 x 0.6 x 0.3) = 170 MPa at the root. Sintered or case-hardened gear steel gives way at 450 to 600
// MPa, and the three planets never share evenly (1.3 or so on the worst one): 2.2 times the data sheet. The
// 8 mm shaft of such a box twists for good at 30 to 35 N m, just as much, as one would build it.
const SHEARS = 2.2;

// Volts of one resting cell against charge, 0 to 1 in steps of a tenth.
const REST = {
  lipo: [3.27, 3.69, 3.73, 3.77, 3.8, 3.84, 3.87, 3.95, 4.02, 4.11, 4.2],
  lihv: [3.27, 3.69, 3.74, 3.79, 3.83, 3.88, 3.95, 4.03, 4.12, 4.23, 4.35],
  liion: [2.7, 3.2, 3.38, 3.49, 3.57, 3.65, 3.74, 3.84, 3.95, 4.06, 4.2],
  life: [2.5, 3.0, 3.17, 3.22, 3.25, 3.27, 3.29, 3.31, 3.32, 3.34, 3.6],
  nimh: [0.95, 1.15, 1.2, 1.22, 1.24, 1.25, 1.27, 1.29, 1.32, 1.36, 1.45],
  lead: [1.75, 1.88, 1.93, 1.97, 2.0, 2.03, 2.06, 2.08, 2.11, 2.14, 2.2],
};

/** Volts of a resting cell. Below empty it falls off a cliff. */
export function cellVolts(chemistry, charge) {
  const curve = REST[chemistryOf(chemistry)];
  if (charge <= 0) return max(0, curve[0] + charge * 40);
  const x = min(charge, 1) * 10;
  const k = min(9, Math.floor(x));
  return curve[k] + (curve[k + 1] - curve[k]) * (x - k);
}

function chemistryOf(name) {
  const n = String(name ?? 'lipo').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (REST[n]) return n;
  if (/fe|a123/.test(n)) return 'life';
  if (/ion|18650|21700/.test(n)) return 'liion';
  if (/hv/.test(n)) return 'lihv';
  if (/ni/.test(n)) return 'nimh';
  if (/lead|sla|pb/.test(n)) return 'lead';
  return 'lipo';
}

const BIG_CELLS = 40;          // Ah from where on a cell is one of a car and takes seconds to burn, and its neighbour waits
const BURNS = new Set(['lipo', 'lihv', 'liion']);      // iron phosphate, nickel and lead get hot and stop there

// ============================================================================================== pads

const ALIAS = { plus: '+', pos: '+', minus: '-', '−': '-', '–': '-', neg: '-', gnd: '-', ground: '-', sig: 's', signal: 's', data: 's' };
const PADS = { dc: ['+', '-'], battery: ['+', '-'], signal: ['-', '+', 's'], phase: ['a', 'b', 'c'], gas: ['g'] };

/** Names of the pads of a port, in the order the wires count them: + −, ground 5V signal, a b c. */
export function padNames(item, port) {
  const def = item?.ports?.[port];
  const type = portType(item, port);
  const names = PADS[type] ?? PADS.dc;
  const n = def?.pads ?? names.length;
  if (n === 1) return type === 'signal' ? ['s'] : type === 'gas' ? ['g'] : ['*'];
  if (type === 'signal' && n === 2) return ['+', '-'];
  return names.slice(0, n);
}

const portType = (item, port) => item?.ports?.[port]?.type ?? guessType(item, port);

function guessType(item, port) {
  if (/^(signal|ch\d|sig|coil)/.test(port)) return 'signal';
  if (item?.kind === 'receiver') return 'signal';
  if (/^(motor|leads|phase)/.test(port)) return 'phase';
  if (/gas|air/.test(port) || ['tank', 'regulator', 'valve', 'ram'].includes(item?.kind)) return 'gas';
  return 'dc';
}

function pickPads(names, pad) {
  if (pad === null || pad === undefined || pad === '') return names;
  if (typeof pad === 'number') return [names[pad] ?? names[0]];
  const key = String(pad).toLowerCase();
  const name = ALIAS[key] ?? key;
  if (names.includes(name)) return [name];
  if (name === '+' && names[0] === 'a') return ['a'];
  if (name === '-' && names[0] === 'a') return ['b'];
  if (/^\d$/.test(name)) return [names[Number(name) - 1] ?? names[0]];
  return [names[0]];
}

/** Which pad a conductor joins to which: by name when both ends have + and −, in order otherwise. */
function pairPads(from, to, conductors = 9, crossed = false) {
  if (from.join() !== to.join() && from.includes('+') && to.includes('+')) {
    return from.filter((name) => to.includes(name)).map((name) => [name, name]);
  }
  const n = min(from.length, to.length, conductors);
  const other = (k) => (crossed && n > 1 && k < 2 ? 1 - k : k);
  return Array.from({ length: n }, (_, k) => [from[k], to[other(k)]]);
}

// ============================================================================================== things that get hot

/** One lump of metal or silicon: watts in, kelvins out. */
class Lump {
  constructor(joulesPerK, wattsPerK) {
    this.C = max(joulesPerK, 1e-3);
    this.G = max(wattsPerK, 1e-5);
    this.T = 0;
    this.J = 0;                     // heat since the last look
  }

  settle(dt) {
    const k = this.G / this.C;
    const target = this.J / dt / this.G;
    this.T = target + (this.T - target) * Math.exp(-k * dt);
    this.J = 0;
    return this.T;
  }
}

const SOLDER_MELTS = 188 - ROOM;    // K above the room
const PLASTIC_GIVES = 210 - ROOM;   // a connector's housing lets go of its pins
const SILICONE_SMOKES = 200 - ROOM;
const SILICONE_BURNS = 330 - ROOM;
const COPPER_MELTS = 1083 - ROOM;

/** Copper, its silicone jacket, and the joint at each end. All conductors of a cable are taken to be as hot as the worst. */
class WireHeat {
  constructor(wire) {
    const area = wire.awg === 'hose' ? 1 : awgArea(wire.awg);
    const length = max(wire.length ?? 0.1, 0.01);
    const bare = sqrt((4 * area) / PI) * 1.15;                                      // stranded
    const od = max(above(wire.od, OD(wire.awg)), bare + 0.3);
    const jacket = (PI / 4) * od * od - area / 0.72;
    this.ends = (wire.ends ?? []).map((end) => new EndHeat(end, area));
    const joints = this.ends.reduce((sum, end) => sum + end.ohm, 0);
    this.ohm = max((wire.ohm ?? 0.0181 * length / area) - joints, 1e-6);           // one conductor without its joints
    this.inner = area * length * 3.45;                                              // J/K
    this.outer = jacket * length * 1.8;
    this.through = (2 * PI * 0.25 * length) / Math.log(od / bare);                  // W/K, copper to skin
    const rated = above(wire.amps, 13 * area ** 0.72);
    const watts = rated * rated * this.ohm * 1.45;
    this.off = watts / 120;                                                         // the rating is for 120 K
    this.copper = 0;
    this.skin = 0;
    // Copper of 390 W/mK with 4 to 5 cm between the warm middle and the joint.
    this.neck = area * 0.0085;                                                      // W/K
  }

  /** heat: J in one conductor's copper in dt, per ohm (so A²s). */
  settle(a2s, dt) {
    const watts = (a2s / dt) * this.ohm * (1 + COPPER_WARMS * this.copper);
    const flow = this.through * (this.copper - this.skin);
    let sunk = 0;
    for (const end of this.ends) sunk += end.settle(a2s, dt, this.copper, this.neck);
    this.copper += ((watts - flow - sunk) * dt) / this.inner;
    this.skin += ((flow - this.off * this.skin) * dt) / this.outer;
  }

  get R() {
    let R = this.ohm * (1 + COPPER_WARMS * this.copper);
    for (const end of this.ends) R += end.ohm;
    return R;
  }
}

class EndHeat {
  constructor(end, area) {
    this.type = end.type ?? 'solder';
    this.ohm = max(end.ohm ?? 0.0001, 1e-6);
    this.soldered = this.type === 'solder';
    this.limit = this.soldered ? SOLDER_MELTS : PLASTIC_GIVES;
    const amps = above(end.amps, 40);
    this.C = this.soldered ? 0.05 + 0.04 * area : 0.1 + 0.018 * amps;
    // Solder joins the wire to a tab or a board that carries heat away. A plug is held to its rating: 90 K at its rated current.
    this.G = this.soldered ? 0.006 + 0.022 * area : max((amps * amps * this.ohm) / 90, 0.002);
    this.T = 0;
    this.worn = 0;                  // 0..1, knocks
  }

  settle(a2s, dt, copper, neck) {
    const flow = neck * (copper - this.T);
    const rate = (this.G + neck) / this.C;
    const target = ((a2s / dt) * this.ohm + neck * copper) / (this.G + neck);
    this.T = target + (this.T - target) * Math.exp(-rate * dt);
    return flow;
  }
}

export function awgArea(awg) {
  if (/mm2$/.test(awg)) return parseFloat(awg);
  const d = 0.127 * 92 ** ((36 - Number(awg)) / 39);
  return (PI / 4) * d * d;
}
const OD = (awg) => (awg === 'hose' ? 7 : 1.9 * sqrt(awgArea(awg)) + 0.6);

// ============================================================================================== the machine

export class Power {
  // tip: m/s at which edges are held (limits.tip). Default: what the robot was compiled with
  constructor(robot, rng = Math.random, { tip = robot.tip ?? FASTEST } = {}) {
    this.robot = robot;
    this.tip = tip;
    this.rng = rng;
    this.t = 0;
    this.count = 0;
    this.events = [];
    this.dead = new Uint8Array(robot.items.length);
    this.off = new Uint8Array(robot.items.length);        // no longer on the machine
    this.net = new Network();
    this.train = new Drivetrain(robot, {
      emit: (event) => this.emit(event),
      itemId: (k) => robot.items[k]?.id,
      killItem: (k, why, say) => this.fail(k, why, say),
    });
    this.broken = this.train.broken;

    this.pads = new Map();
    this.batteries = [];
    this.drivers = [];              // channels of speed controllers
    this.supplies = [];             // 5 V regulators, on their own or in a controller
    this.motors = [];
    this.servos = [];
    this.receivers = [];
    this.sensors = [];              // what the driver program can read, see sensors.js
    this.loads = [];                // lamps, coils, receivers: plain resistors that do something
    this.coils = new Map();         // of clutches and brakes, by item
    this.contacts = [];             // switches, fuses, relays, transistors, limit switches
    this.capacitors = [];
    this.diodes = [];
    this.fires = [];
    this.shorts = [];
    this.stubs = [];                // live ends hanging about
    this.books = {                  // J since the start
      cells: 0, wires: 0, inCells: 0, motors: 0, controllers: 0, loads: 0, shorts: 0, shafts: 0,
    };
    this.gas = null;
    this.build();
    this.out = {
      torque: this.train.torque, inertia: this.train.inertia, react: this.train.react, geared: this.train.geared, pins: this.train.pins,
    };
  }

  emit(event) {
    this.events.push({ t: this.t, ...event });
  }

  // ------------------------------------------------------------------------------------- soldering it together

  build() {
    const feeds = Object.values(this.robot.circuit?.feeds ?? {});
    this.phaseWires = new Set(feeds.filter((f) => typeof f.esc === 'number').flatMap((f) => f.phase ?? []));
    for (const item of this.robot.items) BUILD[roleOf(item)]?.(this, item);
    const [burns, pumps] = [Engines.wanted(this.robot), Oil.wanted(this.robot)];
    this.leaks = burns || pumps ? new Leaks(this) : null;
    this.engines = burns ? new Engines(this) : null;
    this.oil = pumps ? new Oil(this, this.leaks) : null;
    this.wires = (this.robot.circuit?.wires ?? []).map((wire) => this.layWire(wire));
    for (const pad of this.pads.values()) if (pad.root === pad && pad.used) pad.node = this.net.node();
    for (const pad of this.pads.values()) pad.node = this.root(pad).node;
    this.solderAll();
    this.train.connect((k) => this.rotorOf(k));
    this.engines?.join();
    this.oil?.join();
    this.takeBrakes();
    this.buildGas();
    this.high = HighVolt.wanted(this.robot) ? new HighVolt(this) : null;
    this.findOrders();
    this.trace();
    this.settleIn();
    this.watchTwists();
  }

  rotorOf(k) {
    return (this.motors.find((m) => m.item === k) ?? this.servos.find((s) => s.item === k) ?? this.engines?.units.find((u) => u.item === k))?.node ?? this.oil?.rotorOf(k);
  }

  /** The brakes of the drivetrain, and who presses them: a lead to the brake, or its name when it has none. */
  takeBrakes() {
    this.brakes = this.train.brakes;
    for (const b of this.brakes) {
      const item = this.robot.items[b.item];
      const port = portNames(item ?? {}, /signal|coil|brake/)[0];
      b.signal = port ? this.pad(b.item, port, 's') : null;
      b.linkId = this.robot.links[b.link].id;
      b.radio = null;
    }
  }

  /**
   * How hard each brake is pressed. One that a spring holds shut lets go as long as it has current. A gearbox that shifts by itself
   * presses the brakes of its wheels when it is asked to go against the way it rolls, and one of them to steer.
   */
  listenBrakes(orders) {
    const set = orders?.set ?? {};
    for (const b of this.brakes) {
      const hears = b.signal ? b.radio?.alive : this.receivers.some((r) => r.alive);
      const dead = b.item >= 0 && (this.dead[b.item] || this.off[b.item]);
      const told = set[b.id] ?? (orders?.fire?.has(b.id) ? 1 : undefined);
      const asked = hears && !dead ? clamp(Number(told) || 0, 0, 1) : 0, coil = this.coils.get(b.item);
      if (coil) {
        const fed = this.feedCoil(coil, asked > 0) ? asked : 0;
        b.order = this.off[b.item] ? 0 : b.closed ? (fed > 0 ? 0 : 1) : fed;
        continue;
      }
      if (b.item >= 0 && this.off[b.item]) b.order = 0;                          // the whole thing came off: nothing holds any more
      else if (b.closed) b.order = hears && !dead && !(Number(told) > 0) ? 0 : 1;
      else b.order = hears && !dead ? clamp(Number(told) || 0, 0, 1) : 0;
      if (told !== undefined || !hears || dead || b.closed) continue;
      for (const box of this.engines?.boxes ?? []) {
        const side = box.sides.indexOf(b.link);
        if (side >= 0) b.order = max(b.order, box.braking, box.turn?.[side] ?? 0);
      }
    }
  }

  /** Current through the coil of a clutch or brake, or none. Its board gives it the same watts at any voltage. True while it pulls. */
  feedCoil(coil, on) {
    const { part, item } = coil, V = this.volts(coil.plus, coil.minus);
    coil.V += 0.1 * (V - coil.V);
    if (V > 1.15 * coil.maxV) this.fail(item, 'burnt out', `${this.robot.items[item].id} burnt out: ${round(V)} V on its board, which stands ${coil.maxV}`);
    const lives = !this.dead[item] && !this.off[item] && V > coil.minV;
    part.branch.g = on && lives ? coil.watts / max(coil.V, coil.minV) ** 2 : OPEN;
    return on && lives;
  }

  pad(k, port, name) {
    const key = `${k}.${port}.${name}`;
    let pad = this.pads.get(key);
    if (!pad) {
      pad = { key, item: k, port, name, root: null, used: false, node: -1, edges: [] };
      pad.root = pad;
      this.pads.set(key, pad);
    }
    return pad;
  }

  root(pad) {
    while (pad.root !== pad) pad = pad.root;
    return pad;
  }

  /** Two pads that are one piece of copper. */
  join(p, q) {
    const a = this.root(p);
    const b = this.root(q);
    if (a === b) return;
    b.root = a;
    a.used ||= b.used;
  }

  /** Remembers an element between pads; it gets its place in the network once all pads are known. */
  part(a, b, g = OPEN, e = 0) {
    const part = { a, b, g, e, j: 0, i: 0, branch: null };
    this.root(a).used = true;
    this.root(b).used = true;
    (this.parts ??= []).push(part);
    return part;
  }

  converter(p, n, o, ohm) {
    const part = { p, n, o, g: 1 / ohm, on: 1 / ohm, d: 0, bridge: null };
    for (const pad of [p, n, o]) this.root(pad).used = true;
    (this.converters ??= []).push(part);
    return part;
  }

  /** From descriptions to the solver's own elements, which hold what changes from step to step. */
  solderAll() {
    for (const part of this.parts ?? []) part.branch = this.net.branch(part.a.node, part.b.node, part.g, part.e);
    for (const part of this.converters ?? []) part.bridge = this.net.bridge(part.p.node, part.n.node, part.o.node, part.g, 0);
  }

  volts(p, q) {
    const v = this.net.volts;
    return v[p.node] - v[q.node];
  }

  /**
   * Compile marks wires it advises against with ok: false. Copper conducts all the same, and what comes of it is found
   * out here (12 V on a receiver ends the receiver). Only a cable on a gas fitting joins nothing.
   */
  canJoin({ from, to }) {
    const isGas = ({ item, port }) => portType(this.robot.items[item], port) === 'gas';
    return isGas(from) === isGas(to);
  }

  layWire(wire) {
    const record = {
      wire, index: wire.index, id: wire.id, hose: wire.kind === 'hose' || wire.awg === 'hose',
      conductors: [], ok: this.canJoin(wire), a2s: 0, amps: 0, peak: 0, hotFor: 0, hotSum: 0, heat: null, across: null,
      of: flowsIn(wire.awg),        // what flows in it: null for copper, else gas, oil, fuel or water
    };
    if (record.of) record.hose = true;
    if (record.hose) return record;
    const [from, to] = [wire.from, wire.to].map((end) => {
      const names = padNames(this.robot.items[end.item], end.port);
      return pickPads(names, end.pad);
    });
    record.heat = new WireHeat(wire);
    // Crossed phases of a controller are counted as "reversed" by the compiler; any other crossed cable really is.
    const crossed = !!wire.swap && !this.phaseWires.has(wire.index);
    for (const [x, y] of pairPads(from, to, wire.conductors, crossed)) {
      this.addConductor(record, this.pad(wire.from.item, wire.from.port, x), this.pad(wire.to.item, wire.to.port, y), [x, y]);
    }
    record.phases = record.conductors.filter((c) => c.phase).length;
    return record;
  }

  /** Signal wires carry no current worth solving; the third phase is followed but not solved (see `trace`). */
  addConductor(record, a, b, names) {
    const conductor = { wire: record, a, b, ohm: record.heat.R, part: null, phase: names.every((n) => 'abc'.includes(n)), open: !record.ok };
    const carries = !names.includes('s') && !names.every((n) => n === 'c');
    if (carries) conductor.part = this.part(a, b, record.ok ? 1 / record.heat.R : OPEN);
    a.edges.push({ to: b, by: conductor });
    b.edges.push({ to: a, by: conductor });
    record.conductors.push(conductor);
  }

  /** Copper inside a component that can be opened: passes signals and phases on as well as current. */
  bridgePads(a, b, contact) {
    a.edges.push({ to: b, by: contact });
    b.edges.push({ to: a, by: contact });
  }

  // ------------------------------------------------------------------------------------- following the wires

  /** Pads reachable from `start` along closed conductors: Map pad → ohms. */
  reach(start) {
    const seen = new Map([[this.root(start), 0]]);
    const queue = [this.root(start)];
    const members = (this.members ??= this.groupPads());
    while (queue.length) {
      const here = queue.shift();
      const sofar = seen.get(here);
      for (const pad of members.get(here) ?? [here]) {
        for (const { to, by } of pad.edges) {
          const next = this.root(to);
          if (by.open || seen.has(next)) continue;
          seen.set(next, sofar + (by.ohm ?? 0));
          queue.push(next);
        }
      }
    }
    return seen;
  }

  groupPads() {
    const members = new Map();
    for (const pad of this.pads.values()) {
      const root = this.root(pad);
      if (!members.has(root)) members.set(root, []);
      members.get(root).push(pad);
    }
    return members;
  }

  /** Which motors hang on which controller, which controllers hear the receiver. Runs again whenever a wire goes. */
  trace() {
    this.stale = false;
    for (const m of this.motors) m.driver = null;
    for (const driver of this.drivers) this.traceDriver(driver);
    for (const m of this.motors) if (!m.driver && m.brushless) m.stuckField = true;
    const heard = new Map();
    for (const rx of this.receivers) {
      for (const pad of rx.outputs) for (const [found] of this.reach(pad)) heard.set(found, rx);
    }
    const hears = (pad) => (pad ? heard.get(this.root(pad)) ?? null : null);
    for (const device of this.listeners()) device.radio = hears(device.signal);
    this.traceSensors();
  }

  /** Whom does a sensor report to? The receiver, or a microcontroller on board. */
  traceSensors() {
    if (!this.sensors.length) return;
    const own = new Set(this.sensors.map((s) => s.item));
    const heard = new Map();
    for (const rx of this.receivers) {
      if (own.has(rx.item)) continue;
      for (const pad of rx.outputs) for (const [found] of this.reach(pad)) heard.set(found, rx);
    }
    for (const s of this.sensors) s.radio = s.signals.map((pad) => heard.get(this.root(pad))).find(Boolean) ?? null;
  }

  listeners() {
    const more = [...(this.engines?.listeners() ?? []), ...(this.oil?.listeners() ?? []), ...(this.brakes ?? []).filter((b) => b.signal)];
    return [...this.drivers, ...this.servos, ...this.contacts.filter((c) => c.signal), ...(this.valves ?? []), ...(this.releases ?? []), ...more];
  }

  traceDriver(driver) {
    driver.motors = [];
    const found = driver.outs.map((pad) => this.reach(pad));
    for (const m of this.motors) {
      const at = m.leads.map((lead) => found.findIndex((map) => map.has(this.root(lead))));
      const wired = at.filter((k) => k >= 0).length;
      if (!wired) continue;
      const need = m.leads.length;
      m.driver = driver;
      m.stuckField = false;
      m.lost = new Set(at).size < need || at.includes(-1) || driver.outs.length < need || !!driver.blownPhase;
      m.turn = m.lost ? 1 : parity(at);
      if (!m.lost) this.leadOn(m, m.leads[at.indexOf(0)], m.leads[at.indexOf(1)]);
      m.path = at.reduce((sum, k, i) => sum + (k === 0 || k === 1 ? found[k].get(this.root(m.leads[i])) : 0), 0);
      if (m.lost && m.ok && this.t > 0 && !m.toldLost) this.tellLost(m, wired, need);
      driver.motors.push(m);
    }
  }

  /** The solver sends the current of a motor through the two leads that end at the controller's first two outputs. */
  leadOn(m, a, b) {
    const { branch } = m.part;
    if (!branch || a.node < 0 || b.node < 0 || (branch.a === a.node && branch.b === b.node)) return;
    branch.a = a.node;
    branch.b = b.node;
    this.net.stale = true;
  }

  tellLost(m, wired, need) {
    m.toldLost = true;
    const id = this.robot.items[m.item].id;
    const say = m.brushless
      ? `${id} has ${wired} of its ${need} phases left. A brushless motor can't turn on that: it only hums`
      : `${id} has only one lead left and stands still`;
    this.emit({ e: 'dead', item: id, index: m.item, why: 'lost phase', say });
  }

  /** Whose orders each device follows: those of the links its motors turn. */
  findOrders() {
    const { robot } = this;
    const linkOrders = (item) => {
      const list = [];
      const seen = new Set();
      const follow = (drive, sense) => {
        const way = sense * (drive.sense ?? (drive.type === 'gear' ? -1 : 1));
        const link = robot.links[drive.to];
        if (!link || seen.has(drive.index)) return;
        seen.add(drive.index);
        list.push({ link: drive.to, id: link.id, drive: drive.id, sense: way, wheel: !!(link.wheel || link.track) });
        for (const next of robot.drives) if (next.from === null && next.fromLink === drive.to) follow(next, way);
      };
      for (const drive of robot.drives) if (drive.from === item && drive.works !== false) follow(drive, 1);
      return list;
    };
    for (const m of this.motors) m.orders = linkOrders(m.item);
    for (const s of this.servos) s.orders = linkOrders(s.item);
    this.linkOrders = linkOrders;
    this.ordersOfDrivers();
    this.ordersOfContacts();
  }

  ordersOfDrivers() {
    this.trace();
    for (const m of this.motors) m.wired = m.driver;                     // the controller it was built with
    for (const driver of this.drivers) {
      driver.items = [driver.item, ...driver.motors.map((m) => m.item)];
      driver.orders = [];
      driver.pumps = this.robot.drives.filter((d) => d.toItem >= 0 && d.works !== false && driver.motors.some((m) => m.item === d.from));
      for (const m of driver.motors) {
        m.pole = this.robot.circuit?.feeds?.[m.item]?.reversed ? -1 : 1;
        // A controller that only turns one way is wired so that the link at the end of the drive turns +, unless two phases
        // are crossed.
        const flip = driver.oneWay && (this.lastLink(m.orders)?.sense ?? 1) < 0 ? -1 : 1;
        m.pole *= flip;
        driver.orders.push(...m.orders.map((o) => ({ ...o, sense: o.sense * flip })));
      }
      this.setLimits(driver);
    }
  }

  /** Of the links a motor turns, the one that turns no other: the weapon, not the jackshaft. */
  lastLink(orders) {
    const through = new Set(this.robot.drives.filter((d) => d.from === null).map((d) => d.fromLink));
    return orders.find((o) => !through.has(o.link)) ?? orders[0];
  }

  /** A transistor or relay follows the link whose motor it feeds, or the coil's switch follows the relay. */
  ordersOfContacts() {
    const feeds = this.robot.circuit?.feeds ?? {};
    for (const m of this.motors) {
      if (m.driver) continue;
      for (const c of this.contacts) if (this.feeds(c, m)) c.orders.push(...m.orders);
    }
    for (const c of this.contacts) {
      if (!c.coil || !c.orders.length) continue;
      for (const other of this.contacts) {
        if (other === c || !other.signal) continue;
        const live = this.reach(other.outPad);
        if (c.coil.pads.some((pad) => live.has(this.root(pad)))) other.orders.push(...c.orders);
      }
    }
  }

  /** Does current for this motor pass through the contact? Opens it on paper and sees what the motor loses. */
  feeds(contact, m) {
    if (!contact.outPad) return false;
    if (this.robot.circuit?.feeds?.[m.item]?.bus?.includes(contact.item)) return true;
    const side = this.reach(contact.outPad);
    return m.leads.slice(0, 2).some((lead) => side.has(this.root(lead)));
  }

  setLimits(driver) {
    const motorA = driver.motors.reduce((sum, m) => sum + m.maxA, 0);
    // The current limit is set for the motor when there is one: 25% above what it is rated for.
    driver.limit = min(driver.burst, driver.protect === false ? Infinity : above(motorA * 1.25, Infinity));
    driver.top = Infinity;
    const { tip } = this;
    for (const m of driver.motors) {
      for (const order of m.orders) {
        const link = this.robot.links[order.link];
        const reach = max(link.radius ?? 0, link.hung?.radius ?? 0);             // flails stand out from the hub that carries them
        if (link.type !== 'spin' || link.wheel || !(reach > 0)) continue;
        const drive = this.robot.drives.find((d) => d.id === order.drive);
        driver.top = min(driver.top, (tip / reach) * above(abs(drive?.ratio), 1) * m.ke * 1.01);
      }
    }
    this.high?.take(driver);
  }

  /** Volts before the first step, so that nothing starts from zero. */
  settleIn() {
    for (const b of this.batteries) this.restCell(b);
    for (const m of this.motors) m.part.branch.g = OPEN;
    this.net.solve();
    for (const c of this.capacitors) c.volts = this.volts(c.a, c.b);
    this.net.solve();
    for (const d of this.drivers) d.volts = d.usual = this.volts(d.p, d.n);
    for (const s of this.supplies) s.volts = this.volts(s.p, s.n);
    for (let k = 0; k < 3; k++) {
      this.runSupplies(0);
      this.net.solve();
    }
    for (const rx of this.receivers) rx.alive = this.volts(rx.plus, rx.minus) > 1.05 * rx.minV;
  }

  // ------------------------------------------------------------------------------------- one step

  step(dt, orders, motion) {
    this.t += dt;
    this.count++;
    this.dt = dt;
    if (this.stale) this.trace();
    this.listen(dt, orders, motion);
    this.urgeMotors(dt, motion);
    this.train.begin(dt, motion);
    this.engines?.before(dt);
    this.oil?.before(dt);
    this.setMotors(dt);
    this.setServos(dt, motion);
    this.runDrivers(dt);
    this.runSupplies(dt);
    for (const c of this.capacitors) this.runCapacitor(c, dt);
    this.net.solve();
    for (let k = 0; k < 3 && this.recheck(); k++) this.net.solve();
    for (let k = 0; k <= this.drivers.length && this.letGo(); k++) this.net.solve();
    this.readBack(dt);
    this.engines?.after(dt);
    this.train.finish(dt, motion.q);
    this.bookSwings(dt);
    if (this.leaks && this.count % SLOW === 0) {
      this.engines?.look60(dt * SLOW);
      this.oil?.check();
      this.leaks.tell(dt * SLOW);
    }
    if (this.gas) this.runGas(dt, orders, motion);
    if (this.count % SLOW === 0) this.lookAtHeat(dt * SLOW, motion);
    if (this.count % 120 === 0) this.train.tidy(dt * 120);
    if (this.count % 16 === 0) this.train.checkLatches(motion.q);
    return this.out;
  }

  // ---- orders

  listen(dt, orders, motion) {
    for (const rx of this.receivers) this.runReceiver(rx, dt);
    for (const driver of this.drivers) driver.order = this.orderFor(driver, orders);
    for (const servo of this.servos) {
      servo.order = this.targetFor(servo, orders);
      servo.aim = servo.torque && servo.radio?.alive ? orders?.joints?.[servo.link] ?? null : null;      // { tau, q, w, kp, kd } of the link
      servo.duty = servo.round ? this.orderFor(servo, orders) : null;                                      // -1..1 where it goes round and round
    }
    for (const c of this.contacts) if (c.move) c.move(dt, orders, motion);
    for (const r of this.releases ?? []) this.runRelease(r, orders, motion);
    this.engines?.listen(dt, orders);
    this.oil?.listen(dt, orders);
    if (this.brakes?.length) this.listenBrakes(orders);
  }

  /** −1..1 for a device, or 0 when it hears nothing. */
  orderFor(device, orders) {
    if (!device.radio?.alive || !orders) return 0;
    const { set, wheels } = orders;
    if (set) {
      for (const k of device.items ?? [device.item]) {
        const v = set[this.robot.items[k].id];
        if (typeof v === 'number') return clamp(v, -1, 1);
      }
    }
    for (const o of device.orders) {
      const v = set?.[o.id] ?? set?.[o.drive];
      if (typeof v === 'number') return clamp(v, -1, 1) * o.sense;
      if (v === true) return o.sense;
    }
    for (const o of device.orders) {
      if (orders.fire?.has(o.id)) return o.sense;
      if (orders.retract?.has(o.id)) return -o.sense;
      const v = wheels ? wheels[o.link] : NaN;
      if ((o.wheel && v === v) || v > 0 || v < 0) return clamp(v, -1, 1) * o.sense;
    }
    return device.pumps?.length ? this.pumpOrder(device.pumps, set) : 0;
  }

  /** A motor that turns a pump moves no link, so nobody gives it an order: it runs while a lever is open, by the switch on the levers of any forklift. */
  pumpOrder(drives, set) {
    const told = drives.map((d) => set?.[d.id] ?? set?.[this.robot.items[d.toItem].id]).find((v) => typeof v === 'number');
    return told !== undefined ? clamp(told, 0, 1) : this.oil?.asked(drives.map((d) => d.toItem)) ? 1 : 0;
  }

  /** Where a servo should go, rad. Without orders it stays where it was last sent. */
  targetFor(servo, orders) {
    if (!servo.radio?.alive) return servo.order;
    for (const o of servo.orders) {
      const v = orders?.set?.[o.id] ?? orders?.set?.[o.drive];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      return servo.linear ? v / 1000 : (v * PI) / 180;
    }
    return servo.order;
  }

  runReceiver(rx, dt) {
    if (this.dead[rx.item] || this.off[rx.item]) {
      rx.alive = false;
      return;
    }
    const volts = this.volts(rx.plus, rx.minus);
    rx.volts = volts;
    if (rx.alive && volts < rx.minV) {
      rx.low += dt;
      if (rx.low > 0.004) this.brownOut(rx, volts);
    } else if (!rx.alive && volts > 1.05 * rx.minV) {
      rx.booting -= dt;
      if (rx.booting <= 0) {
        rx.alive = true;
        rx.low = 0;
      }
    } else {
      rx.low = 0;
    }
  }

  /** Under some 3.5 V the receiver resets, and it takes most of a second to find its transmitter again. */
  brownOut(rx, volts) {
    rx.alive = false;
    rx.booting = 0.8;
    const id = this.robot.items[rx.item].id;
    if (this.t - (rx.told ?? -9) < 3) return;
    rx.told = this.t;
    const gone = volts < 0.5;
    const say = gone
      ? `${id} has lost its supply: nothing obeys any more`
      : `${id} reset: its supply dipped to ${round(volts)} V. Everything it controls stops for 0.8 s`;
    this.emit({ e: 'brownout', item: id, index: rx.item, volts, gone, say });
  }

  // ---- motors

  /** What each motor would push with if it stood still: tells the drivetrain whether it can break loose. */
  urgeMotors(dt, motion) {
    for (const m of this.motors) {
      const { node, driver } = m;
      if (!m.ok || m.lost || m.stuckField) node.urge = 0;
      else if (driver) node.urge = clamp((driver.order * driver.volts) / (m.R + m.path), -driver.limit, driver.limit) * m.kt * m.pole * m.turn;
      else node.urge = m.kt * m.pole * m.turn * m.part.branch.i;
    }
    for (const s of this.servos) {
      const want = s.duty ?? clamp(this.offTarget(s, motion) * s.gain, -1, 1);
      s.node.urge = s.ok ? clamp((want * s.volts) / s.R, -s.maxA, s.maxA) * s.kt : 0;
    }
  }

  /** Winding resistance and generated voltage of each motor for this step. */
  setMotors(dt) {
    for (const m of this.motors) {
      const { branch } = m.part;
      if (!m.ok || m.apart > this.t) {                                  // dead, or its brushes have just been shaken off
        branch.g = OPEN;
        branch.e = 0;
        continue;
      }
      const alive = !m.stuckField && !(m.lost && m.brushless);
      if (m.stroke) {
        // The switch near the end of the stroke takes the motor off the wires and shorts it: it stops within a millimetre or two.
        const end = this.atEnd(m);
        m.node.visc = end ? (m.kt * m.ke) / m.R : 0;
        if (end) {
          m.D = m.E = branch.e = 0;
          branch.g = OPEN;
          continue;
        }
      }
      m.field(alive);
      const { node } = m;
      const g = node.g;
      const ke = m.ke * m.pole * m.turn;
      const D = m.ke * abs(node.s) * g.gain * g.span;
      m.D = alive ? D : 0;
      m.E = alive ? ke * node.s * (g.free + g.gain * g.pull) - D * m.I : 0;
      branch.g = 1 / (m.R + m.D);
      branch.e = m.E;
    }
  }

  /** Each controller channel: how far its transistors are open in this step. */
  runDrivers(dt) {
    for (const d of this.drivers) {
      d.volts += 0.6 * (this.volts(d.p, d.n) - d.volts);
      if (d.volts > d.usual && d.amps >= 0) d.usual = d.volts;
      const awake = this.wakeDriver(d, dt);
      const want = awake ? d.order : 0;
      d.duty = d.high ? this.high.duty(d, want, dt) : this.ramp(d, want, dt);
      this.aim(d, awake);
      d.idle.branch.g = 0.0004 + (d.volts > 1 ? (0.004 * abs(d.amps)) / d.volts : 0);       // switching losses
    }
  }

  wakeDriver(d, dt) {
    if (this.dead[d.item] || this.off[d.item]) return false;
    if (d.volts < -3) this.backToFront(d);
    if (d.volts < d.minV) {                                              // it does not start, or resets
      if (abs(d.order) > 0.05 && d.volts > 3) this.tellTooLow(d);
      d.resting = max(d.resting, 0.5);
    }
    if (d.resting > 0) {
      d.resting -= dt;
      return false;
    }
    return !!d.radio?.alive;
  }

  tellTooLow(d) {
    if (d.toldLow) return;
    d.toldLow = true;
    const id = this.robot.items[d.item].id;
    this.emit({ e: 'note', item: id, index: d.item, say: `${id} does nothing on ${round(d.volts)} V: it needs ${round(d.wants)} V` });
  }

  /** Plus on minus: the transistors conduct backwards and are gone at once. */
  backToFront(d) {
    const id = this.robot.items[d.item].id;
    this.fail(d.item, 'reversed supply', `${id} blew: its supply is the wrong way round, ${round(d.volts)} V between + and −`);
  }

  ramp(d, want, dt) {
    let to = want;
    if (d.oneWay && want < 0) {
      to = 0;
      if (!d.toldWay) this.tellOneWay(d);
    }
    if (d.motors[0]?.blind) to = this.turnRound(d, d.motors[0], to, dt);
    const most = d.rate * dt;
    // letting go is immediate, opening up takes a moment
    if (abs(to) < abs(d.duty) && to * d.duty >= 0) return to;
    return d.duty + clamp(to - d.duty, -most, most);
  }

  /**
   * A controller without a sensor finds the rotor by the voltage it generates. It can't drive one backwards that still
   * turns the other way: it brakes it to a stop, and then it has to find it again, with little current.
   */
  turnRound(d, m, to, dt) {
    d.finding = max(0, (d.finding ?? 0) - dt);
    if (abs(to) < 0.02 || m.E * to > -0.03 * d.volts * abs(to)) return to;
    d.finding = FIND;
    return 0;
  }

  tellOneWay(d) {
    d.toldWay = true;
    const id = this.robot.items[d.item].id;
    const say = `${id} only turns its motor one way and was told to go backwards: it stays off. Cross two phase wires (swap: true) to reverse the motor, or use a reversible controller`;
    this.emit({ e: 'note', item: id, index: d.item, say });
  }

  /** Duty for the order, held back so that neither the current nor the tip speed goes over the limit. */
  aim(d, awake) {
    let G = 0;
    let E = 0;
    for (const m of d.motors) {
      if (!m.ok || m.lost) continue;
      const g = 1 / (d.ohm + m.path + m.R + m.D);
      G += g;
      E += g * m.E;
    }
    const V = max(d.volts, 0.5);
    let D = d.duty;
    const top = d.top / V;
    if (D > top) D = top;
    else if (D < -top) D = -top;
    const limit = this.limitOf(d);
    d.now = limit;
    let on = awake || !d.oneWay;                          // a reversible controller at rest shorts the motor: a brake
    if (this.dead[d.item] || this.off[d.item] || d.volts < 1) on = false;
    if (G > 0) {
      const amps = G * D * V - E;
      if (d.oneWay && amps <= 0) on = false;              // it can only push: the motor coasts
      else if (amps < 0 && this.nobodyTakes(d)) on = false;
      else if (amps > limit) D = (limit + E) / (G * V);
      else if (amps < -limit) D = (E - limit) / (G * V);
    } else if (d.motors.length) {
      ({ D, on } = this.hum(d, V, limit));
    }
    this.setBridges(d, on, clamp(D, d.oneWay ? 0 : -1, 1));
  }

  /** Braking feeds the battery. With the battery gone the volts shoot up instead, and the controller lets go. */
  nobodyTakes(d) {
    return d.volts > 1.12 * d.usual + 0.5 || d.volts < 0.6 * d.usual;
  }

  /** A brushless motor on two phases: the controller tries, the motor twitches and gets warm. */
  hum(d, V, limit) {
    const m = d.motors.find((x) => x.ok);
    if (!m || abs(d.duty) < 0.03 || this.t % 0.7 > 0.09) return { D: 0, on: false };
    return { D: min(1, (0.35 * limit * (m.R + m.path + d.ohm)) / V), on: true };
  }

  limitOf(d) {
    const hot = clamp((d.heat.T - 85) / 40, 0, 1);        // from 110 C it lets less through, at 150 C it is down to a quarter
    let limit = d.limit * (1 - 0.75 * hot);
    const m = d.motors[0];
    // Without a sensor it has to guess where the rotor is until that generates a voltage.
    if (m?.blind && abs(m.E) < 0.03 * d.volts) limit *= 0.75;
    if (d.finding > 0 && d.duty) limit *= 0.4;
    return limit;
  }

  setBridges(d, on, D) {
    const { a, b } = d;
    d.open = !on;
    a.bridge.g = on ? a.on : OPEN;
    b.bridge.g = on ? b.on : OPEN;
    a.bridge.d = max(D, 0);
    b.bridge.d = max(-D, 0);
    d.D = D;
  }

  /** After solving: whatever went past its limit is set back and the circuit is solved once more. */
  recheck() {
    let again = false;
    for (const d of this.drivers) {
      if (d.open || !d.motors.length) continue;
      const amps = d.a.bridge.i;
      if (abs(amps) > 1.12 * d.now + 0.5 && abs(d.D) > 0.002) {
        this.setBridges(d, true, d.D * clamp((d.now / abs(amps)) ** 0.8, 0.2, 0.95));
        again = true;
      } else if (d.oneWay && amps < -0.2) {
        this.setBridges(d, false, 0);
        again = true;
      }
    }
    for (const diode of this.diodes) if (diode.flip()) again = true;
    for (const s of this.supplies) if (s.flip()) again = true;
    return again;
  }

  /**
   * A bridge is a pump: with E volts in a turning motor and a share D of the time on it would put E / D on its supply, or the
   * same backwards, if there is nothing left there that takes it. A real controller looks at its supply thousands of times
   * within one step of ours and opens its transistors as soon as the volts run away. And below a volt it can't hold them shut.
   */
  letGo() {
    let again = false;
    for (const d of this.drivers) {
      if (d.open || d.jammed) continue;
      const volts = this.volts(d.p, d.n);
      const gives = d.a.bridge.i * d.a.bridge.d + d.b.bridge.i * d.b.bridge.d < 1e-3;
      if (volts > 1 && !(gives && volts > 1.12 * d.usual + 0.5)) continue;
      this.setBridges(d, false, 0);
      again = true;
    }
    // A regulator is as quick: when its supply jumps it gives 5 V all the same.
    for (const { on, part: { bridge }, p, n, set } of this.supplies) {
      const volts = this.volts(p, n);
      if (!on || !(bridge.d * volts > 1.25 * set)) continue;
      bridge.d = set / volts;
      again = true;
    }
    return again;
  }

  // ---- 5 V supplies

  runSupplies() {
    for (const s of this.supplies) {
      const ok = !this.dead[s.item] && !this.off[s.item];
      s.volts += 0.6 * (this.volts(s.p, s.n) - s.volts);
      const room = s.volts - s.drop;
      const { bridge } = s.part;
      if (!ok || room < 1.5 || s.resting > 0) {
        s.on = false;
        s.resting = max(0, (s.resting ?? 0) - (this.dt ?? 0));
      } else if (!s.on && this.volts(s.o, s.n) < s.set - 0.02) {
        s.on = true;
      }
      bridge.g = s.on ? s.part.on : OPEN;
      bridge.d = clamp(min(s.set, room) / max(s.volts, 0.1), 0, 1);
      s.load.branch.g = 1e-5 + (s.on ? (max(0, bridge.i) * bridge.d * (1 / s.eff - 1)) / max(s.volts, 1) : 0);
    }
  }

  /** Switches inside an electric ram cut the motor at both ends of its stroke. It can still run back. */
  atEnd(m) {
    m.coupling ??= this.train.couplings.find((c) => c.a === m.node && c.strut);
    if (!m.coupling) return false;
    const { length, rest } = m.coupling.strut;
    const out = length - rest + above(m.drive?.preset, 0);
    const push = this.volts(m.leads[0], m.leads[1]) * m.pole * m.turn;
    return (out > m.stroke - m.coast && push > 0.05) || (out < m.coast && push < -0.05);
  }

  // ---- servos and electric rams

  /** How far a servo is from where it should be, the way its own shaft has to turn. That can point against the axis of the link. */
  offTarget(s, motion) { return (s.order - finiteOr(motion.q?.[s.link], 0)) * (s.node.s < 0 ? -1 : 1); }

  /** Position control inside the servo, solved together with the motion it causes. */
  setServos(dt, motion) {
    for (const s of this.servos) {
      const { node } = s;
      const { branch } = s.part;
      s.volts += 0.6 * (this.volts(s.plus, s.minus) - s.volts);
      if (!s.ok || s.volts < 0.55 * s.rated) {
        branch.g = OPEN;
        branch.j = 0;
        s.D = 0;
        s.limp = true;
        continue;
      }
      s.limp = false;
      const g = node.g;
      const move = abs(node.s) * g.gain * s.kt * abs(node.s);           // speed gained per ampere
      const give = this.train.links[s.link]?.give ?? 1, really = move * (s.torque || give > 2 ? give : 1);     // and when the other side gives as well. Up to twice, no stiffness makes it hunt
      const free = node.s * (g.free + g.gain * g.pull) - move * s.I;
      const V = s.volts;
      const err = this.offTarget(s, motion);
      const stiff = V * s.gain;                                          // volts per rad off target
      const damp = stiff * (dt + s.settle(node, V));
      // i = (stiff err − (ke + damp) (free + move i)) / R
      let I = s.aim ? this.ampsFor(s, dt, free, move, motion) : s.duty !== null ? (s.duty * V - s.ke * free) / (s.R + s.ke * really) : (stiff * err - (s.ke + damp) * free) / (s.R + (s.ke + damp) * really);
      I = clamp(I, -s.maxA, s.maxA);
      let D = (I * s.R + s.ke * (free + move * I)) / V;
      D = clamp(D, -1, 1);
      if (!s.aim && s.duty === null && abs(err) < s.dead && abs(node.g.v) < 0.05) D *= 0.98;
      const R = s.R + s.ke * move;
      const E = s.ke * free;
      s.D = D;
      s.E = E;
      s.Rnow = R;
      branch.g = (D * D) / R + 0.0015;                                    // and 10 mA for its electronics
      branch.j = (-D * E) / R;
      const back = (D * (E - D * V)) / R;
      s.back = max(0, back);
      if (!(back > 0) || !s.fed) { s.fed = above(s.fed, V) + 0.02 * (V - above(s.fed, V)); continue; }
      // An arm that falls makes a generator of it. A battery takes that current, a 5 V supply does not: its voltage
      // would climb and climb. So the servo gives back less the higher it gets and nothing at 15% more than it is fed
      // with. The rest it burns itself.
      const top = 1.15 * s.fed;
      const slope = back / max(top - V, 0.15 * s.fed);
      branch.g = slope + 0.0015;
      branch.j = -slope * top;
    }
  }

  /**
   * A joint drive is told a torque at its flange and, if wanted, an angle and a speed with a stiffness and a damping round them.
   * Solved together with the motion it causes, so that a stiff one does not shake. It knows its own friction and makes up for
   * most of it. What the winding and the volts give is the limit, as for every motor.
   */
  ampsFor(s, dt, free, move, motion) {
    const { aim, node } = s, way = node.s < 0 ? -1 : 1, { tau = 0, w = 0, kp = 0, kd = 0 } = aim;
    const err = kp ? (aim.q - finiteOr(motion.q?.[s.link], 0)) * way : 0;
    const k = kp * dt + kd, ask = tau * way + kp * err + kd * w * way;
    let I = (ask - k * free) / (s.kt + k * move);
    const end = free + move * I;
    I += 0.9 * (node.baseCoul + node.phi * abs(I * s.kt)) * clamp(end / 0.15, -1, 1) / s.kt;
    return I;
  }

  // ---- capacitors

  runCapacitor(c, dt) {
    const g = c.ok ? 1 / (c.esr + dt / c.farad) : OPEN;
    c.part.branch.g = g;
    c.part.branch.e = c.ok ? c.volts : 0;
  }

  // ---- reading the answer

  readBack(dt) {
    const { books } = this;
    for (const b of this.batteries) this.drain(b, dt);
    for (const m of this.motors) this.readMotor(m, dt);
    for (const s of this.servos) this.readServo(s, dt);
    for (const d of this.drivers) {
      d.amps = d.open ? 0 : d.a.bridge.i;
      const ohmic = d.open ? 0 : (d.a.bridge.i ** 2 / d.a.bridge.g + d.b.bridge.i ** 2 / d.b.bridge.g);
      const J = (ohmic + d.idle.branch.i * this.volts(d.p, d.n)) * dt;
      d.heat.J += J;
      books.controllers += J;
    }
    for (const s of this.supplies) {
      const J = (s.load.branch.i * this.volts(s.p, s.n) + (s.on ? s.part.bridge.i ** 2 / s.part.bridge.g : 0)) * dt;
      books.controllers += J;
      s.amps = s.on ? s.part.bridge.i : 0;
    }
    for (const c of this.contacts) this.readContact(c, dt);
    for (const l of this.loads) books.loads += l.part.branch.i ** 2 / l.part.branch.g * dt;
    for (const c of this.capacitors) this.readCapacitor(c, dt);
    for (const d of this.diodes) this.readDiode(d, dt);
    for (const w of this.wires) this.readWire(w, dt);
    for (const s of this.shorts) this.readShort(s, dt);
  }

  /**
   * Within a step a fast motor's current falls from high to low, and its square heats the winding more than the mean does.
   * That difference is exactly what the torque did not turn into speed.
   */
  bookSwings(dt) {
    for (const list of [this.motors, this.servos]) {
      for (const m of list) {
        const { node } = m;
        const J = 0.5 * dt * node.em * (node.pred - node.u);
        if (J > 0) {
          m.heat += J;
          this.books.motors += J;
        }
      }
    }
  }

  drain(b, dt) {
    const { branch } = b.part;
    b.amps = branch.i;
    const heat = branch.i ** 2 * b.R * dt;
    b.heat.J += heat;
    b.charge -= (branch.i * dt) / b.coulombs;
    this.books.inCells += heat;
    this.books.cells += -branch.e * branch.i * dt;
  }

  readMotor(m, dt) {
    const { branch } = m.part;
    m.I = m.ok ? branch.i : 0;
    const { node } = m;
    node.em = m.stuckField || m.lost ? 0 : m.kt * m.pole * m.turn * m.I;
    node.kt = m.kt * m.pole * m.turn;
    const J = m.I * m.I * m.R * dt;
    m.heat += J;
    this.books.motors += J;
    this.books.shafts += (m.E + m.D * m.I) * m.I * dt;
  }

  readServo(s, dt) {
    const { node } = s;
    if (s.limp) {
      s.I = 0;
    } else {
      s.I = (s.D * this.volts(s.plus, s.minus) - s.E) / s.Rnow;
    }
    node.em = s.kt * s.I;
    node.kt = s.kt;
    s.amps = s.part.branch.i;
    const V = this.volts(s.plus, s.minus);
    if (s.limp) s.back = 0;
    // What it made and nobody took
    const kept = s.back > 0 ? max(0, s.part.branch.i - 0.0015 * V - s.I * s.D) * V : 0;
    const J = (s.I * s.I * s.R + kept) * dt;
    s.heat += J;
    this.books.motors += J + (s.limp ? 0 : 0.0015 * this.volts(s.plus, s.minus) ** 2 * dt);
    this.books.shafts += s.limp ? 0 : (s.I * (s.D * this.volts(s.plus, s.minus)) - s.I * s.I * s.R) * dt;
  }

  readContact(c, dt) {
    if (!c.lump) return;
    let most = 0;
    for (const part of c.parts) {
      const { branch } = part;
      if (branch.g <= OPEN * 2) continue;
      const J = (branch.i ** 2 / branch.g) * dt;
      this.books.loads += J;
      most = max(most, abs(branch.i));
      c.lump.J += J;
    }
    c.amps = most;
    if (c.fuse) c.fuse.a2s += most * most * dt;
  }

  readCapacitor(c, dt) {
    if (!c.ok) return;
    const { i } = c.part.branch;
    c.volts += (i * dt) / c.farad;
    c.amps = i;
    this.books.loads += i * i * c.esr * dt;
  }

  readDiode(d, dt) {
    const { branch } = d.part;
    d.lump.J += d.on ? branch.i * this.volts(d.a, d.b) * dt : 0;
    this.books.loads += d.on ? branch.i * this.volts(d.a, d.b) * dt : 0;
  }

  readWire(w, dt) {
    let most = 0;
    let sum = 0;
    for (const c of w.conductors) {
      if (!c.part) continue;
      const i2 = c.part.branch.i ** 2;
      sum += i2 / c.part.branch.g;
      if (i2 > most) most = i2;
    }
    this.books.wires += c0(sum) * dt;
    // Three phases share what the solver sends through two of them.
    w.a2s += (w.phases === 3 ? most * (2 / 3) : most) * dt;
    w.amps = sqrt(most);
  }

  readShort(s, dt) {
    const J = (s.branch.i ** 2 / s.branch.g) * dt;
    this.books.shorts += s.branch.g > OPEN * 2 ? J : 0;
  }

  // ------------------------------------------------------------------------------------- heat, wear and failure

  /** Sixty times a second: temperatures, and what they ruin. */
  lookAtHeat(dt, motion) {
    for (const w of this.wires) if (w.ok && !w.hose) this.warmWire(w, dt);
    for (const b of this.batteries) this.warmCells(b, dt);
    for (const m of this.motors) this.warmMotor(m, dt);
    for (const s of this.servos) this.warmMotor(s, dt);
    for (const s of this.servos) this.overVolts(s, s.volts, 1.3 * s.rated, dt);
    for (const rx of this.receivers) this.overVolts(rx, rx.volts, rx.maxV, dt);
    for (const d of this.drivers) this.warmDriver(d, dt);
    for (const s of this.supplies) this.warmSupply(s, dt);
    for (const c of this.contacts) this.warmContact(c, dt);
    for (const c of this.capacitors) this.checkCapacitor(c);
    for (const d of this.diodes) this.warmDiode(d, dt);
    this.endShorts();
    this.burn(dt);
    this.swingStubs(dt);
    this.twist(dt, motion);
  }

  warmWire(w, dt) {
    const { heat, wire } = w;
    const amps = sqrt(w.a2s / dt);
    heat.settle(w.a2s, dt);
    w.a2s = 0;
    const rated = above(wire.amps, 1e9);
    if (amps > rated) {
      w.hotFor += dt;
      w.hotSum += amps * dt;
    } else if (heat.copper < 60) {
      w.hotFor = w.hotSum = 0;
    }
    w.peak = max(w.peak, amps);
    const g = 1 / heat.R;
    for (const c of w.conductors) {
      c.ohm = heat.R;
      if (c.part && !c.open) c.part.branch.g = g;
    }
    if (heat.skin > SILICONE_SMOKES) this.smokeWire(w);
    if (heat.skin > SILICONE_BURNS || heat.copper > COPPER_MELTS) this.meltWire(w, amps);
    else heat.ends.forEach((end, k) => { if (end.T > end.limit && w.ok) this.meltEnd(w, k, amps); });
  }

  loadText(w, amps) {
    const mean = w.hotFor > 0.05 ? w.hotSum / w.hotFor : amps;
    return `${round(mean)} A through ${w.wire.awg} AWG for ${round(max(w.hotFor, 0.02))} s`;
  }

  smokeWire(w) {
    if (w.smoked) return;
    w.smoked = true;
    const say = `the insulation of ${w.id} smokes, its copper is at ${round(w.heat.copper + ROOM)} C`;
    this.emit({ e: 'smoke', item: this.robot.items[w.wire.from.item]?.id, wire: w.id, say });
  }

  meltWire(w, amps) {
    const say = `${w.id} melted: ${this.loadText(w, amps)}`;
    this.openWire(w, 'melted', this.middleOf(w), say);
  }

  meltEnd(w, k, amps) {
    const end = w.heat.ends[k];
    const at = [w.wire.from, w.wire.to][k];
    const id = this.robot.items[at.item]?.id;
    const what = end.soldered ? `the solder of ${w.id} at ${id} melted` : `the ${end.type} of ${w.id} at ${id} melted`;
    this.openWire(w, 'melted', this.endOf(w, k), `${what}: ${this.loadText(w, amps)}`);
  }

  middleOf(w) {
    const path = w.wire.path ?? [];
    return path.length ? [...path[path.length >> 1]] : [0, 0, 0];
  }

  endOf(w, k) {
    const { path, ends } = w.wire;
    if (ends?.[k]?.at) return [...ends[k].at];
    return path?.length ? [...path[k ? path.length - 1 : 0]] : [0, 0, 0];
  }

  /** Every conductor of the wire is open from now on. */
  openWire(w, why, at, say) {
    if (!w.ok) return;
    if (why === 'cut') this.high?.cut(w);
    w.ok = false;
    w.why = why;
    for (const c of w.conductors) {
      c.open = true;
      if (c.part) c.part.branch.g = OPEN;
    }
    this.stale = true;
    if (w.hose) this.cutHose(w, at);
    if (say) this.emit({ e: 'wire', id: w.id, index: w.index, why, at, link: w.wire.links?.[0] ?? 0, say });
    if (!w.hose) this.hang(w, at);
  }

  /** A stub that is still live sparks when it swings against metal. */
  hang(w, at) {
    const live = w.conductors.some((c) => c.part && [c.a, c.b].some((pad) => abs(this.net.volts[pad.node]) > 4));
    if (live) this.stubs.push({ at, link: w.wire.links?.[0] ?? 0, left: 2.5, wire: w.id });
  }

  swingStubs(dt) {
    for (const stub of this.stubs) {
      stub.left -= dt;
      if (this.rng() < 1.6 * dt) this.emit({ e: 'spark', at: [...stub.at], link: stub.link, wire: stub.wire });
    }
    if (this.stubs.length && this.stubs[0].left <= 0) this.stubs.shift();
  }

  warmCells(b, dt) {
    this.restCell(b);
    b.heat.settle(dt);
    const id = this.robot.items[b.item].id;
    if (b.charge <= 0 && !b.toldFlat) {
      b.toldFlat = true;
      this.emit({ e: 'dead', item: id, index: b.item, why: 'flat', say: `${id} is empty: ${round(b.Ah)} Ah used in ${round(this.t)} s` });
    }
    if (b.heat.T > 55 && !b.toldHot) {
      b.toldHot = true;
      this.emit({ e: 'smoke', item: id, index: b.item, say: `${id} is at ${round(b.heat.T + ROOM)} C and swelling, it gives ${round(b.amps)} A` });
    }
    if (b.heat.T > 115 && !b.burning && b.burns) this.igniteCells(b, `it got to ${round(b.heat.T + ROOM)} C giving ${round(b.amps)} A`);
  }

  restCell(b) {
    const low = max(0, 0.25 - b.charge) * 4;
    b.R = b.R0 * (1 + 0.9 * low * low) * b.sick;
    b.rest = b.live * cellVolts(b.chemistry, b.charge);
    const { branch } = b.part;
    const on = b.live > 0 && !this.off[b.item];
    branch.g = on ? 1 / b.R : OPEN;
    branch.e = on ? -b.rest : 0;
  }

  igniteCells(b, reason) {
    const id = this.robot.items[b.item].id;
    const [late, long] = [this.rng(), this.rng()];
    // The pouches of an electric car go one after the other, about five seconds each: a module burns for a minute
    b.burning = { t: 0, fire: 0.8 + 1.4 * late, lasts: b.Ah >= BIG_CELLS ? b.cells * (4 + 2 * long) : 3 + 3 * long, reason };
    if (!b.toldHot) this.emit({ e: 'smoke', item: id, index: b.item, say: `${id} smokes: ${reason}` });
    b.toldHot = true;
  }

  /** Cells go one after another, and the voltage with them. */
  burn(dt) {
    for (const b of this.batteries) {
      const fire = b.burning;
      if (!fire) continue;
      fire.t += dt;
      const { id } = this.robot.items[b.item];
      if (!fire.told && fire.t > fire.fire) {
        fire.told = true;
        this.emit({ e: 'fire', item: id, index: b.item, say: `${id} burns: ${fire.reason}` });
      }
      if (fire.t < fire.fire) continue;
      const left = clamp(1 - (fire.t - fire.fire) / fire.lasts, 0, 1);
      b.live = Math.ceil(b.cells * left);
      b.sick = 1 + 6 * (1 - left);
      if (b.live === 0 && !this.dead[b.item]) this.fail(b.item, 'burnt', `${id} burnt out: ${fire.reason}`);
    }
  }

  warmMotor(m, dt) {
    if (!m.ok) return;
    m.heat *= Math.exp(-dt / m.cools);
    m.temp = m.heat / m.heatJ;
    const id = this.robot.items[m.item].id;
    m.R = m.R0 * (1 + 0.5 * min(m.temp, 1.5));               // 0.5: copper from 25 to 155 C
    m.amp += (1 - Math.exp(-dt / 3)) * (abs(m.I) - m.amp);
    if (m.temp > 0.8 && !m.toldHot) {
      m.toldHot = true;
      const say = `${id} smokes: its winding is at ${Math.round(m.temp * 100)}% of the heat it stands, ${round(m.amp)} A`;
      this.emit({ e: 'smoke', item: id, index: m.item, say });
    }
    if (m.temp >= 1) this.fail(m.item, 'burnt out', `${id} burnt out: ${this.howCooked(m)}, ${turning(abs(m.node.g.v * m.node.s) / RPM)}`);
    else this.overspeed(m, dt, id);
  }

  /** A winding is a heat store: what it stands for ever and what it stands for a push are far apart, and maxA is the push. */
  howCooked(m) {
    const R = m.R0 * 1.25;                                     // half warm
    const forEver = Math.sqrt(m.heatJ / m.cools / R);
    const seconds = m.heatJ / (m.maxA * m.maxA * R);
    return `its winding got too hot, at ${round(m.amp)} A lately. It sheds the heat of ${round(forEver)} A for ever and stands ${round(m.maxA)} A for ${round(seconds)} s from cold`;
  }

  overspeed(m, dt, id) {
    if (!m.maxRpm) return;
    const rpm = abs(m.node.pred) / RPM;                        // at the output shaft, like the rating
    if (rpm < 1.15 * m.maxRpm) return;
    m.flying += dt * (rpm / m.maxRpm - 1.1) * 4;
    const part = m.brushless ? 'magnets' : 'windings';
    if (m.flying > 1) this.fail(m.item, `${part} came off`, `${id} threw its ${part} at ${round(rpm)} rpm, it is made for ${round(m.maxRpm)}`);
  }

  warmDriver(d, dt) {
    if (this.dead[d.item]) return;
    const T = d.heat.settle(dt);
    const id = this.robot.items[d.item].id;
    if (d.volts > d.maxV * 1.08) {
      d.over += dt * (d.volts / d.maxV - 1) * 6 * (abs(d.duty) > 0.02 ? 1 : 0.1);
      if (d.over > 1) this.fail(d.item, 'over voltage', `${id} blew: ${round(d.volts)} V on a controller made for ${round(d.maxV)} V`);
      return;
    }
    if (T > 85 && !d.toldHot) {
      d.toldHot = true;
      const say = `${id} is at ${round(T + ROOM)} C and cuts back from ${round(d.limit)} A, it is made for ${round(d.rated)} A`;
      this.emit({ e: 'smoke', item: id, index: d.item, say });
    } else if (T < 60) {
      d.toldHot = false;
    }
    if (T > 140) this.fail(d.item, 'overheated', `${id} burnt out at ${round(T + ROOM)} C: ${round(abs(d.amps))} A through a ${round(d.rated)} A controller`);
  }

  /** Electronics on more volts than they are made for last a moment. */
  overVolts(part, volts, maxV, dt) {
    if (this.dead[part.item] || !(volts > 1.08 * maxV)) return;
    part.over = (part.over ?? 0) + dt * (volts / maxV - 1) * 8;
    if (part.over < 0.4) return;
    const id = this.robot.items[part.item].id;
    this.fail(part.item, 'over voltage', `${id} blew: ${round(volts)} V on a part made for ${round(maxV)} V${this.whoPushesBack()}`);
  }

  // Volts beyond those of the pack come from something that is being turned by its load.
  whoPushesBack() {
    const servo = this.servos.filter((s) => s.back > 0.5).sort((a, b) => b.back - a.back)[0];
    const driver = this.drivers.filter((d) => d.amps < -1).sort((a, b) => a.amps - b.amps)[0];
    const item = servo?.item ?? driver?.motors[0]?.item;
    if (item === undefined) return '';
    return `. The load was driving ${this.robot.items[item].id} backwards, which made it a generator, and nothing took that current: a battery does, a voltage regulator does not`;
  }

  warmSupply(s, dt) {
    this.overVolts(s, s.volts, s.maxV, dt);
    if (this.dead[s.item] || !s.on) return;
    s.worked = clamp((s.worked ?? 0) + dt * ((s.amps / s.maxA) ** 2 - 1.3), 0, 4);
    if (s.worked < 1.2) return;
    s.worked = 0;
    s.resting = 1.5;                                          // thermal cut-out
    const id = this.robot.items[s.item].id;
    const say = `${id}: its ${round(s.set)} V supply shut down, ${round(s.amps)} A on a supply good for ${round(s.maxA)} A`;
    this.emit({ e: 'note', item: id, index: s.item, say });
  }

  warmContact(c, dt) {
    if (!c.lump || this.dead[c.item]) return;
    const T = c.lump.settle(dt);
    const id = this.robot.items[c.item].id;
    if (c.fuse) {
      this.warmFuse(c, dt, id);
      return;
    }
    if (T > 170) this.fail(c.item, 'melted', `${id} melted: ${round(c.amps)} A through a ${KIND_NAMES[c.role] ?? 'part'} good for ${round(c.rated)} A`);
  }

  /** The strip in a fuse holds 1.35 times its rating for ever and twice its rating for the seconds it is sold with. */
  warmFuse(c, dt, id) {
    const { fuse } = c;
    const load = fuse.a2s / dt / (c.rated * c.rated);
    fuse.a2s = 0;
    fuse.heat += (load - fuse.heat) * (1 - Math.exp(-dt / fuse.slow));
    fuse.over = load > 1.2 ? fuse.over + dt : 0;
    if (fuse.heat < 1.82) return;
    this.fail(c.item, 'blown', `${id} blew: ${round(c.amps)} A through a ${round(c.rated)} A fuse for ${round(max(fuse.over, dt))} s`);
  }

  checkCapacitor(c) {
    if (!c.ok || !(c.volts > c.maxV * 1.15 || c.volts < -1.5)) return;
    const id = this.robot.items[c.item].id;
    const why = c.volts < 0 ? 'connected backwards' : `${round(c.volts)} V on a ${round(c.maxV)} V capacitor`;
    this.fail(c.item, 'burst', `${id} burst: ${why}`);
  }

  warmDiode(d, dt) {
    if (this.dead[d.item]) return;
    if (d.lump.settle(dt) < 160) return;
    const id = this.robot.items[d.item].id;
    this.fail(d.item, 'burnt out', `${id} burnt out: ${round(d.part.branch.i)} A through a ${round(d.rated)} A diode`);
  }

  // ------------------------------------------------------------------------------------- cuts, knocks and losses

  /**
   * why: 'cut' | 'pulled' | 'melted' | 'unplugged' | 'solder cracked'. A metal tooth that goes through both conductors of
   * a live cable joins them for a moment, and sometimes welds them.
   */
  cutWire(index, why = 'cut', at = null) {
    const w = this.wires[index];
    if (!w?.ok) return false;
    const where = at ?? this.middleOf(w);
    const volts = this.liveVolts(w);
    const part = this.shareAlong(w, where);
    const short = why === 'cut' && volts > 2.5;
    const live = volts > 2.5 ? `, ${round(volts)} V on it` : '';
    const say = w.hose ? `${w.id} was ${why}: ${CUT[w.of] ?? CUT.gas}` : `${w.id} (${w.wire.awg} AWG) was ${why}${live}`;
    this.openWire(w, why, where, say);
    if (short) this.shortOut(w, part, where, volts);
    return true;
  }

  /** Which way a hose runs where it was cut: what is in it leaves it that way. */
  alongWire(w, at) {
    const path = w.wire.path ?? [];
    if (path.length < 2) return [0, 0, -1];
    const k = clamp(Math.round(this.shareAlong(w, at ?? path[0]) * (path.length - 1)), 1, path.length - 1);
    const d = path[k].map((x, j) => x - path[k - 1][j]);
    const long = Math.hypot(...d) || 1;
    return d.map((x) => round2(x / long));
  }

  liveVolts(w) {
    const [p, q] = w.conductors.filter((c) => c.part);
    if (!p || !q) return 0;
    return max(abs(this.volts(p.a, q.a)), abs(this.volts(p.b, q.b)));
  }

  /** How far along the wire a point is, 0..1. */
  shareAlong(w, at) {
    const path = w.wire.path ?? [];
    let best = Infinity;
    let k = 0;
    path.forEach((p, i) => {
      const d = (p[0] - at[0]) ** 2 + (p[1] - at[1]) ** 2 + (p[2] - at[2]) ** 2;
      if (d < best) {
        best = d;
        k = i;
      }
    });
    return path.length > 1 ? k / (path.length - 1) : 0.5;
  }

  shortOut(w, share, at, volts) {
    const [p, q] = w.conductors.filter((c) => c.part);
    const welded = this.rng() < 0.12 && volts > 9;                           // straight from a pack. The few amps of a 5 V regulator weld nothing: such a lead was cut, and the rest of the machine goes on
    const until = welded ? Infinity : this.t + 0.004 + 0.03 * this.rng() ** 2;
    for (const [a, b, along] of [[p.a, q.a, share], [p.b, q.b, 1 - share]]) {
      if (abs(this.volts(a, b)) < 2.5) continue;
      const ohm = 0.012 + 2 * w.heat.R * along;
      const branch = this.net.branch(a.node, b.node, 1 / ohm);
      this.shorts.push({ branch, until, wire: w, ohm, a2s: 0, welded });
    }
    const say = `${w.id}: ${round(volts)} V shorted through the tooth${welded ? ' and the ends welded together' : ''}`;
    this.emit({ e: 'spark', at: [...at], link: w.wire.links?.[0] ?? 0, wire: w.id, big: true, say });
  }

  /** Shorts end when the tooth is out, or when the stub itself has burnt away. */
  endShorts() {
    for (const s of this.shorts) {
      if (s.branch.g <= OPEN * 2) continue;
      s.a2s += s.branch.i ** 2 * SLOW * this.dt;
      const area = s.wire.wire.awg === 'hose' ? 1 : awgArea(s.wire.wire.awg);
      if (this.t < s.until && s.a2s < 60000 * area * area) continue;           // A²s that melt a strand of this size
      s.branch.g = OPEN;
      s.branch.i = 0;
    }
  }

  /** Something outside broke a component: it stops working. The caller reports it; only what follows from it comes from here. */
  killItem(index, why = 'hit') {
    if (!this.robot.items[index] || this.dead[index]) return false;
    this.dead[index] = 1;
    return this.stop(index);
  }

  /** A component gives up by itself. */
  fail(index, why, say = null, more = {}) {
    if (!this.killItem(index, why)) return false;
    const { id } = this.robot.items[index];
    this.emit({ e: 'dead', item: id, index, why, say: say ?? `${id} stopped working: ${why}`, ...more });
    return true;
  }

  /** Takes a component out of the circuit. Returns false when it was not part of anything that runs. */
  stop(index) {
    let known = false;
    const of = (list) => list.filter((x) => x.item === index).map((x) => { known = true; return x; });
    for (const m of of(this.motors)) this.stopMotor(m);
    for (const s of of(this.servos)) this.stopMotor(s);
    for (const b of of(this.batteries)) this.stopBattery(b);
    for (const d of of(this.drivers)) this.stopDriver(d);
    for (const s of of(this.supplies)) s.on = false;
    for (const rx of of(this.receivers)) rx.alive = false;
    for (const c of of(this.contacts)) this.openContact(c);
    for (const c of of(this.capacitors)) c.ok = false;
    for (const d of of(this.diodes)) d.stop();
    for (const l of of(this.loads)) l.part.branch.g = OPEN;
    if (this.stopGas(index)) known = true;
    if (this.engines?.stopItem(index)) known = true;
    if (this.oil?.stopItem(index)) known = true;
    this.stale = true;
    return known;
  }

  stopMotor(m) {
    m.ok = false;
    m.node.em = 0;
    m.node.kt = 0;
    m.I = 0;
    if (m.part.branch) {
      m.part.branch.g = OPEN;
      m.part.branch.j = 0;
      m.part.branch.e = 0;
    }
  }

  stopBattery(b) {
    b.live = 0;
    b.burning = null;
    this.restCell(b);
  }

  /** Transistors usually fail open; one in four fails shorted, which holds the motor like a brake. */
  stopDriver(d) {
    const shorted = this.rng() < 0.25;
    d.open = !shorted;
    for (const { bridge, on } of [d.a, d.b]) {
      bridge.d = 0;
      bridge.g = shorted ? on : OPEN;
    }
    d.jammed = shorted;
    d.order = 0;
  }

  openContact(c) {
    c.closed = false;
    c.open = true;
    for (const part of c.parts) if (!part.straight) part.branch.g = OPEN;
    if (c.coil) c.coil.part.branch.g = OPEN;
  }

  /** Items left the machine: wires that join them to the rest pull out, drives that need them stop. */
  drop(itemIndexes) {
    const gone = new Set(itemIndexes);
    const news = [...gone].filter((k) => !this.off[k]);
    for (const w of this.wires) this.pullOut(w, gone);
    for (const k of news) {
      this.off[k] = 1;
      this.stop(k);
    }
    for (const drive of this.robot.drives) this.loseDrive(drive, gone);
    for (const link of this.robot.links) this.loseAxle(link, gone);
    this.engines?.look();
    this.oil?.plumb();
  }

  pullOut(w, gone) {
    if (!w.ok) return;
    const ends = [w.wire.from.item, w.wire.to.item];
    const lost = ends.map((k) => gone.has(k));
    if (lost[0] === lost[1]) {
      if (lost[0]) this.openWire(w, 'gone', this.middleOf(w), null);
      return;
    }
    // the weaker joint gives, and the wire stays on the other end
    const weak = this.weakerEnd(w);
    const [left, kept] = lost[0] ? ends : [ends[1], ends[0]];
    const at = this.endOf(w, weak);
    const say = `${w.id} pulled out of ${this.robot.items[ends[weak]].id}: ${this.robot.items[left].id} came off and ${this.robot.items[kept].id} stayed`;
    this.openWire(w, 'pulled', at, say);
  }

  weakerEnd(w) {
    const hold = (k) => (w.wire.ends?.[k]?.holdN ?? 200) * (w.wire.ends?.[k]?.strain ? 1.5 : 1);
    return hold(0) <= hold(1) ? 0 : 1;
  }

  loseDrive(drive, gone) {
    for (const [k, half] of (drive.halves ?? []).entries()) if (gone.has(half) && drive.both) this.train.loseSide(drive.both[k]);
    const needs = [drive.from, drive.driver, drive.driven, drive.loop, drive.hub, drive.box, drive.clutch, drive.toItem];
    const lost = needs.find((k) => typeof k === 'number' && gone.has(k));
    if (lost === undefined) return;
    const id = this.robot.items[lost]?.id;
    const why = { belt: 'belt thrown', chain: 'chain broke' }[drive.type];
    this.train.breakDrive(drive.index, why, `${drive.id}: ${id} is gone, so the ${drive.type} has nothing to run on`);
  }

  loseAxle(link, gone) {
    const { axle } = link;
    if (!axle || this.train.loose[link.index]) return;
    if (link.items.every((k) => gone.has(k) || this.off[k])) return;
    const shaft = axle.shaft;
    const supports = axle.supports ?? [];
    const shaftGone = typeof shaft === 'number' && gone.has(shaft);
    const held = supports.length === 0 || supports.some((s) => !(s.item >= 0) || !(gone.has(s.item) || this.off[s.item]));
    if (shaftGone || !held) this.train.setFree(link.index);
  }

  /**
   * A knock of g for ms on an item: breaks what is on the board, cracks joints that carry the weight of a stiff wire, and
   * pulls plugs apart.
   */
  jolt(itemIndex, g, ms = 1) {
    const item = this.robot.items[itemIndex];
    if (!item || this.off[itemIndex]) return;
    this.wounds?.jolt(itemIndex, g, ms);
    this.high?.jolt(itemIndex, g, ms);
    this.shakeItem(item, itemIndex, g, ms);
    const speed = g * 9.81 * ms * 0.001;                                      // m/s the item gained
    for (const w of this.wires) {
      if (!w.ok) continue;
      if (w.wire.from.item === itemIndex) this.shakeEnd(w, 0, speed, g);
      if (w.ok && w.wire.to.item === itemIndex) this.shakeEnd(w, 1, speed, g);
    }
  }

  shakeItem(item, k, g, ms) {
    const role = roleOf(item);
    if (!(item.shock > 0) || this.dead[k] || !SHAKES.has(role)) return;
    const felt = g * min(1.4, ms ** (ms < 1 ? 1 : 0.25));
    const share = felt / item.shock;
    this.knocks ??= new Float64Array(this.robot.items.length);
    if (share > 0.6) this.knocks[k] += 0.15 * ((share - 0.6) / 0.4) ** 2;
    if (share < 1 && this.knocks[k] < 1) return;
    const worn = share < 1 ? `, after many like it` : '';
    if (share < 1.3 && this.wounds?.shaken(k, role, `a knock of ${round(felt)} g${worn}`)) { this.knocks[k] = 0.5; return; }
    this.fail(k, 'shock', `${item.id} broke inside: a knock of ${round(felt)} g${worn}, it stands ${round(item.shock)}`);
  }

  /** The end of a wire has weight. Solder cracks when that weight has to stop, a plug slides apart. */
  shakeEnd(w, k, speed, g) {
    const end = w.wire.ends?.[k];
    if (!end || w.hose) return;
    const soldered = (end.type ?? 'solder') === 'solder';
    const free = w.wire.ties || w.wire.tied ? 0.25 : 0.5;
    // A tie next to the joint carries most of the wire. A receiver plug weighs a gram, a power plug four.
    const cable = free * min(w.wire.mass ?? 0.005, 0.04) * (end.strain ? 0.35 : 1);
    const kg = cable + (soldered ? 0 : end.type === 'servo' ? 0.0012 : 0.004);
    const travel = soldered ? 0.0012 : 0.005;                                 // m a joint gives before it lets go
    const holds = ((end.holdN ?? 200) * (end.strain ? 3 : 1)) / kg;            // m/s2 it stands without moving at all
    const felt = max(g, 1) * 9.81;
    if (felt <= holds) return;                                                // a soft mount keeps it below that
    const share = sqrt((speed ** 2 / (2 * holds)) * (1 - holds / felt) / travel);
    const joint = w.heat.ends[k];
    if (!joint) return;
    if (share > 0.6) joint.worn += 0.25 * ((share - 0.6) / 0.4) ** 2 * (0.7 + 0.6 * this.rng());
    if (share < 1 && joint.worn < 1) return;
    const id = this.robot.items[[w.wire.from, w.wire.to][k].item]?.id;
    const why = soldered ? 'solder cracked' : end.type === 'crimp' ? 'pulled' : 'unplugged';
    const how = soldered ? `the solder joint of ${w.id} at ${id} cracked` : `${w.id} came unplugged from ${id} (${end.type})`;
    this.openWire(w, why, this.endOf(w, k), `${how}: ${round(g)} g${end.strain ? '' : soldered ? ', no strain relief' : ''}`);
  }

  shock(link, dOmega, ms) {
    this.train.shock(link, dOmega, ms);
    this.loseStep(link, dOmega);
  }

  /** A sensorless controller loses track of a rotor that is stopped dead, and starts it again. */
  loseStep(l, dOmega) {
    for (const d of this.drivers) {
      const m = d.motors[0];
      if (!m?.blind || !d.orders.some((o) => o.link === l)) continue;
      const before = abs(this.train.links[l].pred);
      if (abs(dOmega) > 0.6 * max(before, 1)) d.resting = max(d.resting, 0.12);
    }
  }

  swingOut(link, N, rpm) { this.train.swingOut(link, N, rpm); }

  sideLoad(link, N, ms, alongAxis = null, J = Infinity) {
    this.train.sideLoad(link, N, ms, alongAxis, J);
  }

  // The route at rest never changes. Keep the wires in their original order and check whether they
  // are still intact at every use. A wire without named links is tested on all of them.
  wiresOn(link) {
    const byLink = this.byLink ??= new Map();
    let list = byLink.get(link);
    if (!list) {
      list = this.wires.filter(({ wire }) => !wire.links?.length || wire.links.includes(link));
      byLink.set(link, list);
    }
    return list;
  }

  /** Indexes of the wires that pass within r mm of a point (robot frame at rest) and move with `link`. */
  wiresNear(link, point, r) {
    const found = [];
    for (const w of this.wiresOn(link)) {
      if (!w.ok) continue;
      const { path } = w.wire;
      const box = (w.box ??= boxOf(path ?? []));
      const reach = r + above(w.wire.od, 3) / 2;
      if (outside(box, point, reach)) continue;
      if (nearPath(path, point, reach)) found.push(w.index);
    }
    return found;
  }

  // ------------------------------------------------------------------------------------- wires on spinning links

  /** A wire from the chassis to something on a spinning link winds up, unless a slip ring sits between them. */
  watchTwists() {
    const { items, links } = this.robot;
    this.twists = [];
    const spinning = (k) => {
      const chain = [];
      for (let l = items[k]?.link ?? 0; l > 0; l = links[l].parent) if (links[l].type === 'spin') chain.push(l);
      return chain;
    };
    for (const w of this.wires) {
      const ends = [w.wire.from.item, w.wire.to.item];
      if (ends.some((k) => roleOf(items[k] ?? {}) === 'slipring')) continue;
      const [a, b] = ends.map(spinning);
      const between = [...a.filter((l) => !b.includes(l)), ...b.filter((l) => !a.includes(l))];
      for (const l of between) this.twists.push({ w, link: l, turned: 0 });
    }
  }

  twist(dt, motion) {
    for (const t of this.twists) {
      if (!t.w.ok) continue;
      t.turned += (finiteOr(motion.w[t.link], 0) * dt) / (2 * PI);
      const spare = 1 + (t.w.wire.length ?? 0.2) * 3;
      if (abs(t.turned) < spare) continue;
      const id = this.robot.links[t.link].id;
      const say = `${t.w.id} wound itself round ${id} and tore off after ${round(abs(t.turned))} turns. A wire to a spinning link needs a slip ring`;
      this.openWire(t.w, 'pulled', this.middleOf(t.w), say);
    }
  }

  // ------------------------------------------------------------------------------------- gas

  buildGas() {
    const { items, circuit, drives, links } = this.robot;
    const hoses = this.wires.filter((w) => w.hose && (w.of ?? 'gas') === 'gas');
    const kind = (k) => items[k]?.kind;
    const rams = drives.filter((d) => d.type === 'ram' && kind(d.from) === 'ram' && !this.rotorOf(d.from) && d.works !== false && d.base && d.tip);
    const isTank = (i) => i.kind === 'tank' && !groupOf(i);
    if (!hoses.length && !items.some(isTank)) return;
    const tank = items.find(isTank);
    const gas = new Pneumatics(gasName(tank?.spec));
    this.gas = gas;
    this.tanks = [];
    this.valves = [];
    this.guarded = [];               // parts that burst under too much pressure
    this.gasPorts = new Map();
    for (const item of items) if (GAS_BUILD[item.kind] && !groupOf(item)) GAS_BUILD[item.kind](this, item, gas);
    for (const w of hoses) this.joinHose(w, gas);
    for (const tank of this.tanks) tank.full = tank.volume.m + tank.volume.liquid;
    for (const valve of this.valves) valve.inlet.open = false;
    for (const drive of rams) this.addRam(drive, links[drive.to], gas);
    for (const valve of this.valves) {
      const port = Object.keys(items[valve.item].ports ?? {}).find((p) => /signal|coil/.test(p)) ?? 'signal';
      valve.signal = this.pads.get(`${valve.item}.${port}.s`) ?? null;
      valve.orders = this.ramsBehind(valve);
      valve.feed = circuit?.feeds?.[valve.item];
    }
  }

  gasPort(k, port, litres = 0.002) {
    const key = `${k}.${port}`;
    if (!this.gasPorts.has(key)) this.gasPorts.set(key, this.gas.volume(litres));
    return this.gasPorts.get(key);
  }

  joinHose(w, gas) {
    const { from, to, length = 0.2 } = w.wire;
    const bore = above(w.wire.bore, 4) / 1000;
    const area = (PI / 4) * bore * bore;
    // Friction along the hose chokes it: a metre of 4 mm hose passes about a third of what its mouth would.
    const through = area / sqrt(1 + (0.03 * length) / bore);
    const a = this.gasPort(from.item, from.port);
    const b = this.gasPort(to.item, to.port);
    const room = (area * length) / 2;
    a.V += room;
    b.V += room;
    a.fill(a.bar);
    b.fill(b.bar);
    w.opening = gas.opening(a, b, through);
    w.gasEnds = [a, b];
    if (!w.ok) w.opening.open = false;
  }

  cutHose(w, at) {
    if (w.of && w.of !== 'gas') {
      const [where, dir] = [at ?? this.middleOf(w), this.alongWire(w, at)];
      if (w.of === 'oil') this.oil?.cut(w, where, dir);
      else this.engines?.cut(w, where, dir);
      return;
    }
    if (!w.opening) return;
    w.opening.open = false;
    for (const end of w.gasEnds) this.gas.opening(end, null, 1.2e-5);
  }

  addRam(drive, link, gas) {
    const item = this.robot.items[drive.from];
    const { spec } = item;
    const mm = 0.001;
    const bore = above(spec.bore, 25) * mm;
    const rod = above(spec.rod, 0.35 * (spec.bore ?? 25)) * mm;
    const ports = Object.keys(item.ports ?? {});
    const back = ports.find((p) => /back|retract|rod|^b$|gas2|^in2$/.test(p));
    const front = ports.find((p) => p !== back) ?? 'gas';
    const area = (PI / 4) * bore * bore;
    const stroke = above(drive.stroke, above(spec.stroke, 50) * mm);
    const dead = area * 0.004 + 2e-6;
    const strut = new Strut(drive, link);
    strut.rest -= above(drive.preset, 0);
    const push = this.gasPort(item.index, front);
    const pull = back && this.gasPorts.has(`${item.index}.${back}`) ? this.gasPort(item.index, back) : null;
    const pin = { drive: drive.index, link: drive.to, force: 0 };
    this.train.pins.push(pin);
    const ram = gas.addRam({
      item: item.index, id: drive.id, link: drive.to, linkId: link.id, strut, stroke, area, areaBack: area - (PI / 4) * rod * rod,
      push, pull, dead, x: 0, spring: pull ? 0 : above(spec.returnN, 0.012 * area * 1e6), friction: 0.02 * area * 6e5 + 2, pin, burst: false,
    });
    push.V = Math.max(push.V, 1e-7);
    ram.dead += push.V;
    gas.movePiston(ram, null);
    push.fill(0);
    if (pull) pull.fill(0);
  }

  /** Links moved by rams that this valve can reach. */
  ramsBehind(valve) {
    const found = [];
    const seen = new Set([valve.out]);
    const queue = [valve.out];
    while (queue.length) {
      const here = queue.shift();
      for (const ram of this.gas.rams) if (ram.push === here || ram.pull === here) found.push({ id: ram.linkId, drive: ram.id, link: ram.link, back: ram.pull === here });
      for (const o of this.gas.openings) {
        if (o.kind === 'valve') continue;
        const next = o.a === here ? o.b : o.b === here ? o.a : null;
        if (!next || next.atmosphere || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return found;
  }

  /** Everything that holds gas has a pressure it was made for and a margin above it. */
  checkPressure() {
    for (const ram of this.gas.rams) this.tooMuch(ram.item, ram.push, 'cylinder', 'blew its seals', this.robot.items[ram.item].spec?.bar);
    for (const g of this.guarded) this.tooMuch(g.item, g.volume, g.what, 'burst', g.bar, g.bursts);
    for (const w of this.wires) {
      const bar = above(w.wire.bar, 100);
      if (!w.ok || !w.gasEnds || w.gasEnds[0].bar < HOSE_SAFETY * bar) continue;
      this.openWire(w, 'cut', this.middleOf(w), `${w.id} burst: ${round(w.gasEnds[0].bar)} bar in a hose good for ${round(bar)}`);
    }
  }

  /** Parts for gas give way at one and a half times what they are made for, or where their own wall says. */
  tooMuch(item, volume, what, how, bar, bursts = 1.5 * bar) {
    if (!(bar > 0) || this.dead[item] || this.off[item] || volume.bar <= bursts) return;
    const { id } = this.robot.items[item];
    const say = `${id} ${how}: ${round(volume.bar)} bar in a ${what} made for ${round(bar)}`;
    if (what === 'tank') this.fail(item, 'burst', say, { blast: Math.round(volume.blast) });
    else this.fail(item, 'burst', say);
    if (what === 'regulator' || what === 'valve') this.leakFrom(item, volume);          // stopGas empties the others
  }

  /** The part no longer passes anything on, and the gas that reaches it goes into the open. */
  leakFrom(item, volume) {
    for (const o of this.gas.openings) if (o.item === item) o.open = false;
    for (const valve of this.valves) {
      if (valve.item !== item) continue;
      valve.blown = true;
      valve.inlet.open = false;
      valve.exhaust.open = true;
    }
    this.gas.opening(volume, null, 2e-5);
  }

  runGas(dt, orders, motion) {
    if (this.count % 24 === 0) this.checkPressure();
    for (const valve of this.valves) this.runValve(valve, dt, orders);
    this.gas.step(dt, motion.q, motion.w, this.train.links);
  }

  /** fire opens the valve and it stays open until retract; then what is in the cylinder goes out through the exhaust. */
  runValve(valve, dt, orders) {
    if (valve.blown) return;
    const heard = valve.radio?.alive && !this.dead[valve.item] && !this.off[valve.item];
    if (heard && orders) {
      const set = orders.set?.[this.robot.items[valve.item].id];
      if (typeof set === 'number' || typeof set === 'boolean') valve.want = Number(set) > 0;
      for (const o of valve.orders) {
        const value = orders.set?.[o.id] ?? orders.set?.[o.drive];
        if (typeof value === 'number') valve.want = value > 0 !== o.back;
        if (orders.fire?.has(o.id) || orders.fire?.has(o.drive)) valve.want = !o.back;
        if (orders.retract?.has(o.id) || orders.retract?.has(o.drive)) valve.want = o.back;
      }
    }
    if (!heard) valve.want = false;                                          // the spring in the valve closes it
    // solenoids take some milliseconds
    valve.wait = valve.want === valve.isOpen ? valve.delay : valve.wait - dt;
    if (valve.wait <= 0) {
      valve.isOpen = valve.want;
      valve.wait = valve.delay;
      if (valve.isOpen) this.tellOpened(valve);
    }
    valve.inlet.open = valve.isOpen;
    valve.exhaust.open = !valve.isOpen;
  }

  tellOpened(valve) {
    const say = `${this.robot.items[valve.item].id} opened: ${round(valve.feedVolume.bar)} bar behind it`;
    for (const o of valve.orders) if (!o.back) this.emit({ e: 'gas', link: o.id, say });
  }

  stopGas(k) {
    if (!this.gas) return false;
    let known = false;
    for (const tank of this.tanks) {
      if (tank.item !== k) continue;
      known = true;
      if (this.off[k]) tank.volume.fill(0);
      else this.gas.opening(tank.volume, null, 6e-5);                         // a hole the size of a finger tip
    }
    for (const ram of this.gas.rams) {
      if (ram.item !== k) continue;
      known = true;
      ram.burst = true;
      this.gas.opening(ram.push, null, 2e-5);
    }
    if (this.valves.some((v) => v.item === k) || this.guarded.some((g) => g.item === k)) known = true;
    return known;
  }

  get tankBar() {
    if (!this.tanks?.length) return 0;
    return max(...this.tanks.map((t) => (this.off[t.item] ? 0 : t.volume.bar)));
  }

  // ------------------------------------------------------------------------------------- latches

  /** A coil has to pull the hook out against its spring first, which takes it as long as its data sheet says. */
  runRelease(r, orders, motion) {
    if (this.dead[r.item] || this.off[r.item] || (r.needsPower && !r.radio?.alive)) { r.due = null; return; }
    const link = this.robot.links[r.link];
    const told = (set) => set && (set.has(link.id) || set.has(r.id));
    if (told(orders?.fire)) {
      if (r.due === null && this.train.isShut(r.id)) r.due = this.t + r.delay;
    } else if (told(orders?.retract)) this.train.catchAgain(link.id, motion.q);
    if (r.due === null || this.t < r.due) return;
    r.due = null;
    if (!this.train.release(r.id)) return;
    const id = this.robot.items[r.item].id;
    this.emit({ e: 'note', item: id, index: r.item, link: link.id, say: `${id} let go of ${link.id}, ${Math.round(r.delay * 1000)} ms after the order` });
  }

  // ------------------------------------------------------------------------------------- what can be read off

  /** Ten times a second for the tape, sixty for the driver. */
  gauges() {
    const { items } = this.robot;
    const motors = {};
    for (const m of this.motors) motors[items[m.item].id] = [m.I ? round2(abs(m.I)) : 0, round2(min(1, m.temp)), m.ok && !m.lost];
    for (const s of this.servos) motors[items[s.item].id] = [round2(abs(s.amps ?? 0)), round2(min(1, s.temp)), s.ok];
    const main = this.batteries[0];
    let amps = 0;
    let charge = 0;
    let total = 0;
    for (const b of this.batteries) {
      amps += b.live > 0 ? b.amps : 0;
      charge += max(0, b.charge) * b.coulombs * (b.live / b.cells);
      total += b.coulombs;
    }
    return {
      volts: main ? round2(this.volts(main.plus, main.minus)) : 0,
      amps: round2(amps),
      charge: total ? round2(charge / total) : 0,
      gas: this.tanks?.length ? round2(clamp(this.tankLeft(), 0, 1)) : 0,
      bar: Math.round(10 * this.tankBar) / 10,
      motors,
      load: this.linkLoads(),
      ...(this.engines?.units.length ? { engines: this.engines.gauges(), fuel: round2(this.engines.fuel) } : null),
      ...(this.oil ? { oil: this.oil.senses() } : null),
    };
  }

  /** What the driver program of the machine reads off engines and oil (me.engines, me.oil, me.fuel). {} on every other machine. */
  senses() {
    return { ...(this.engines?.units.length ? { engines: this.engines.senses(), fuel: round2(this.engines.fuel) } : null), ...(this.engines?.clutches.length ? { clutches: this.engines.slips() } : null), ...(this.oil ? { oil: this.oil.senses() } : null) };
  }

  /**
   * Links that an engine or oil can still move, for the referee: empty when the engine is gone, or its fuel, the clutch, the pump,
   * its oil, a hose or the lead of the valve on the way. An ordinary machine gets an empty set: its motors are looked at elsewhere.
   */
  aliveLinks() {
    const live = new Set();
    for (const u of this.engines?.units ?? []) {
      if (!this.engines.lives(u)) continue;
      for (const drive of this.robot.drives) {
        if (drive.from !== u.item || drive.toItem >= 0) continue;
        const c = this.train.couplings.find((x) => x.drive === drive.index);
        if (!c || c.gone || (c.order !== null && c.grip < 0.1)) continue;
        for (const l of drive.both ?? [drive.to]) this.reachOn(l, live);
      }
    }
    for (const m of this.oil?.movers ?? []) if (m.drive && this.oil.lives(m)) this.reachOn(m.drive.to, live);
    return live;
  }

  /** Does anything that lives turn this pump: an engine, or a motor with its current. */
  turns(pump) {
    const drive = this.robot.drives.find((d) => d.toItem === pump.item);
    const c = drive && this.train.couplings.find((x) => x.drive === drive.index);
    if (!c || c.gone) return false;
    const unit = this.engines?.units.find((u) => u.item === drive.from);
    if (unit) return this.engines.lives(unit);
    const m = [...this.motors, ...this.servos].find((x) => x.item === drive.from);
    return m ? !(m.driver === undefined ? this.whyNot(m) : this.whyDead(m)) : drive.from === null && !this.train.loose[drive.fromLink];
  }

  /** This link, and what it drives in turn. */
  reachOn(l, live) {
    if (live.has(l) || this.train.loose[l]) return;
    live.add(l);
    for (const next of this.robot.drives) {
      if (next.from !== null || next.fromLink !== l) continue;
      if (this.train.couplings.some((c) => c.drive === next.index && !c.gone)) this.reachOn(next.to, live);
    }
  }

  /** Something made a hole of mm2 in a part. True when it runs out or gives way: a radiator, a tank, a ram. */
  holed(index, hole) {
    const oily = ['pump', 'valve', 'oiltank', 'ram', 'oilmotor', 'accumulator'].includes(groupOf(this.robot.items[index]));
    return !!(oily ? this.oil : this.engines)?.holed(index, hole);
  }

  tankLeft() {
    let left = 0;
    let full = 0;
    for (const t of this.tanks) {
      if (!this.off[t.item]) left += t.volume.m + t.volume.liquid;         // what lies on the floor is of no use
      full += t.full;
    }
    return left / full;
  }

  /** Per driven link: how hard its motor works, 0..1 of what the controller lets through. */
  linkLoads() {
    const load = {};
    const note = (o, share) => { load[o.id] = round2(max(load[o.id] ?? 0, min(1, share))); };
    for (const m of this.motors) for (const o of m.orders) note(o, abs(m.I) / min(m.maxA * 1.25, m.driver?.limit ?? Infinity));
    for (const s of this.servos) for (const o of s.orders) note(o, abs(s.I) / s.maxA);
    return load;
  }

  // ------------------------------------------------------------------------------------- for the sensors on board

  /** Why a sensor has nothing to say, or null. */
  sensorTrouble({ item, supply, radio }) {
    if (this.off[item]) return 'it came off';
    if (this.dead[item]) return 'it is broken';
    if (!radio) return 'its signal lead reaches no receiver or microcontroller';
    if (!radio.alive) return `${this.robot.items[radio.item].id} has no power`;
    if (supply && !supply.alive) return `it gets ${round(max(0, supply.volts))} V and needs 5`;
    return null;
  }

  /** Degrees C of a motor, controller, regulator or battery, or null for what has no temperature here. */
  celsiusOf(k) {
    const m = this.motors.find((x) => x.item === k) ?? this.servos.find((x) => x.item === k);
    if (m) return ROOM + 130 * m.temp;                                       // enamel gives up at 155
    const warm = [this.drivers, this.batteries, this.supplies].map((list) => list.filter((x) => x.item === k && x.heat)).flat();
    return warm.length ? ROOM + max(...warm.map((x) => x.heat.T)) : null;
  }

  ampsIn(k) {
    const w = this.wires[k];
    return w?.ok ? abs(w.amps) : 0;
  }

  /** The thickest of the cables that pass within r mm of a point: nobody threads a signal lead through the ring. */
  cableNear(item, point, r) {
    const near = this.wires.filter((w) => !w.hose && nearPath(w.wire.path ?? [], point, r) && ![w.wire.from.item, w.wire.to.item].includes(item));
    return near.sort((a, b) => a.wire.awg - b.wire.awg)[0] ?? null;
  }

  isPressed(k) {
    const c = this.contacts.find((x) => x.item === k && x.role === 'limit');
    return !!c && c.open === (c.normally === 'closed');
  }

  /**
   * Everything a person with a meter could read, for the bench: per wire amps, volts lost and degrees C; per component volts,
   * amps, degrees or share of its limit.
   */
  probe() {
    const { items, links } = this.robot;
    const id = (k) => items[k].id;
    return {
      t: this.t,
      wires: this.wires.filter((w) => !w.hose).map((w) => ({
        id: w.id, ok: w.ok, why: w.why ?? null, awg: w.wire.awg, amps: w.ok ? w.amps : 0, drop: w.ok ? w.amps * w.heat.R : 0,
        copper: w.heat.copper + ROOM, skin: w.heat.skin + ROOM, joints: w.heat.ends.map((e) => e.T + ROOM), peak: w.peak,
      })),
      batteries: this.batteries.map((b) => ({ id: id(b.item), volts: this.volts(b.plus, b.minus), amps: b.amps, charge: b.charge, temp: b.heat.T + ROOM })),
      controllers: this.drivers.map((d) => ({
        id: id(d.item), channel: d.channel, volts: d.volts, amps: d.amps, duty: d.D, temp: d.heat.T + ROOM, limit: d.now,
        hears: !!d.radio?.alive, ok: !this.dead[d.item],
      })),
      motors: [...this.motors, ...this.servos].map((m) => ({
        id: id(m.item), amps: m.I, volts: m.driver ? m.driver.D * m.driver.volts : m.volts ?? 0, rpm: m.node.pred / RPM,
        Nm: m.node.em, temp: m.temp, ok: m.ok, lost: !!m.lost,
      })),
      receivers: this.receivers.map((r) => ({ id: id(r.item), volts: this.volts(r.plus, r.minus), alive: r.alive })),
      contacts: this.contacts.map((c) => ({ id: id(c.item), role: c.role, closed: !c.open, amps: c.amps, temp: (c.lump?.T ?? 0) + ROOM })),
      tanks: (this.tanks ?? []).map((t) => ({ id: id(t.item), bar: t.volume.bar })),
      rams: (this.gas?.rams ?? []).map((r) => ({ id: r.id, bar: r.push.bar, out: r.x * 1000, N: r.pin.force })),
      links: links.slice(1).map(({ id: link, index: l }) => ({
        id: link, speed: this.train.links[l].pred, Nm: this.train.torque[l], bent: this.train.bent[l], drag: this.train.links[l].coul,
      })),
      books: this.ledger(),
      ...(this.engines ? { engines: this.engines.gauges() } : null), ...(this.oil ? { oil: this.oil.senses() } : null),
    };
  }

  /** Where the energy went since the start, J. */
  ledger() {
    const { heat } = this.train;
    return { ...this.books, friction: heat.friction, slip: heat.slip, air: heat.air, gas: this.gas?.work ?? 0, ...(this.engines ? { engines: this.engines.work } : null) };
  }

  /** Why driven links don't move, one line each, by following the wires as they are now. */
  faults() {
    const out = [];
    for (const m of this.motors) {
      const reason = this.whyDead(m);
      if (reason) for (const o of m.orders.slice(0, 1)) out.push({ link: o.id, item: this.robot.items[m.item].id, say: `${o.id}: ${reason}` });
    }
    for (const s of this.servos) {
      const reason = this.whyNot(s);
      if (reason && s.orders[0]) out.push({ link: s.orders[0].id, item: this.robot.items[s.item].id, say: `${s.orders[0].id}: ${reason}` });
    }
    out.push(...(this.engines?.faults() ?? []), ...(this.oil?.faults() ?? []));
    for (const c of this.train.couplings) {
      const link = this.robot.links[c.link].id;
      if (c.gone) out.push({ link, drive: c.id, say: `${link}: its drive ${c.id} is gone` });
    }
    return out;
  }

  whyNot(servo) {
    const id = this.robot.items[servo.item].id;
    if (this.off[servo.item]) return `${id} came off`;
    if (!servo.ok || this.dead[servo.item]) return `${id} is dead`;
    if (servo.volts < 0.5 * servo.rated) return `${id} gets ${round(max(0, servo.volts))} V`;
    if (!servo.radio) return `${id} gets no signal from a receiver`;
    return servo.radio.alive ? null : `the receiver has ${round(max(0, servo.radio.volts ?? 0))} V`;
  }

  whyDead(m) {
    const id = this.robot.items[m.item].id;
    if (this.off[m.item]) return `${id} came off`;
    if (!m.ok) return `${id} is dead`;
    const d = m.driver;
    if (!d && !this.batteries.some((b) => !this.dead[b.item] && !this.off[b.item])) return 'there is no battery that works';
    if (!d && m.wired) return `${this.robot.items[m.wired.item].id} ${this.off[m.wired.item] ? 'came off' : `has no lead to ${id} any more`}`;
    if (!d) return m.stuckField ? `${id} is a brushless motor without a speed controller` : null;
    const esc = this.robot.items[d.item].id;
    if (this.dead[d.item]) return `${esc} is dead`;
    if (m.lost) return `${id} has lost a lead`;
    if (d.volts < 4.2) return `${esc} gets ${round(max(0, d.volts))} V`;
    if (!d.radio) return `${esc} gets no signal from a receiver`;
    if (!d.radio.alive) return `the receiver has ${round(max(0, d.radio.volts ?? 0))} V`;
    return null;
  }
}

// ============================================================================================== components

const KIND_NAMES = {
  switch: 'switch', relay: 'relay', transistor: 'transistor switch', limit: 'limit switch', slipring: 'slip ring', pdb: 'board',
  resistor: 'resistor', plug: 'connector',
};
const SHAKES = new Set([
  'battery', 'esc', 'motor', 'servo', 'electricram', 'receiver', 'bec', 'relay', 'transistor', 'switch', 'fuse', 'capacitor', 'light',
  'valve', 'regulator', 'limit', 'slipring', 'controller', 'sensor',
]);

/** What an item is, electrically. Loose parts carry it in spec.type or spec.part; the id is the last resort. */
const ROLES = {
  gearmotor: 'motor', contactor: 'relay', mosfet: 'transistor', connector: 'plug', mcu: 'controller', gyro: 'sensor',
  limitswitch: 'limit', microswitch: 'limit', led: 'light', pump: 'light', solenoid: 'latch',
};
const PLAIN = new Set(['part', 'wheel', 'bearing', 'shaft', 'collar', 'hub', 'pulley', 'belt', 'sprocket', 'chain', 'gear', 'mount', 'spring']);

export function roleOf(item) {
  const { kind, spec = {} } = item;
  if (isCoil(item)) return 'coil';
  if (groupOf(item)) return 'none';                                             // engines, oil: they have their own (engine.js, fluids.js)
  if (spec.type === 'contactor' && item.ports?.coil) return 'relay';
  if (kind === 'ram') return spec.kind === 'electric' || item.ports?.leads ? 'electricram' : 'ram';
  if (PLAIN.has(kind)) return 'none';
  const role = ROLES[kind] ?? kind;
  if (role !== 'none' && BUILD[role]) return role;
  // What it says it is, and only without that what it is called.
  const said = `${spec.part ?? ''} ${spec.type ?? ''} ${spec.kind ?? ''}`.trim();
  const word = (said || `${kind} ${item.use ?? ''} ${item.name ?? ''}`).toLowerCase();
  for (const [name, test] of ROLE_WORDS) if (test.test(word)) return name;
  return 'none';
}

const ROLE_WORDS = [
  ['slipring', /slip ?-?ring/], ['relay', /relay|contactor/], ['transistor', /mosfet|transistor|rc-?switch|solid ?state/],
  ['limit', /limit|microswitch|end ?stop/], ['capacitor', /capacitor|supercap|\bcap\b/], ['diode', /diode/], ['resistor', /resistor/],
  ['sensor', /\bsensor\b|gyro/], ['controller', /micro-?controller|\bmcu\b|board/], ['latch', /latch|solenoid/], ['plug', /connector|terminal|bus ?bar/],
];

/** Even or odd order of three phases: −1 when two are crossed. */
function parity(order) {
  let swaps = 0;
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) if (order[i] > order[j]) swaps++;
  return swaps % 2 ? -1 : 1;
}

const turning = (rpm) => (rpm < 3 ? 'held still' : `at ${round(rpm)} rpm`);
const finiteOr = (x, other) => (Number.isFinite(x) ? x : other);
const round2 = (x) => Math.round(x * 1000) / 1000;
const c0 = (x) => (x > 0 ? x : 0);

const portNames = (item, test) => Object.keys(item.ports ?? {}).filter((p) => test.test(p));

const BUILD = {
  battery(p, item) {
    const { spec } = item;
    const names = portNames(item, /./).filter((n) => (item.ports[n].type ?? 'battery') !== 'signal');
    const ports = names.length ? names : ['out'];
    const plus = p.pad(item.index, ports[0], '+');
    const minus = p.pad(item.index, ports[0], '-');
    for (const port of ports.slice(1)) {
      p.join(plus, p.pad(item.index, port, '+'));
      p.join(minus, p.pad(item.index, port, '-'));
    }
    const chemistry = chemistryOf(spec.chemistry);
    const cells = above(spec.cells, Math.round((spec.volts ?? 11.1) / 3.7));
    const Ah = above(spec.Ah, 1);
    const R0 = above(spec.R, (cells * 0.37) / (Ah * above(spec.C, 40)));
    const part = p.part(minus, plus, 1 / R0, -cells * cellVolts(chemistry, 1));
    // cells in heat-shrink hold on to their heat
    p.batteries.push({
      item: item.index, part, plus, minus, chemistry, burns: spec.burns ?? BURNS.has(chemistry), cells, live: cells, Ah,
      coulombs: Ah * 3600, charge: above(spec.charge, 1), R0, R: R0,
      sick: 1, rest: 0, amps: 0, heat: new Lump(above(item.mass, 0.1 * Ah * cells * 0.25) * 1000, 0.05 + 0.6 * above(item.mass, 0.2)), burning: null,
    });
  },

  esc(p, item) {
    const { spec, index } = item;
    const supply = ['+', '-'].map((n) => p.pad(index, 'in', n));
    const outs = portNames(item, /^(motor|out|m\d|left|right)/);
    const ports = outs.length ? outs : ['motor'];
    const signals = portNames(item, /^(signal|sig|ch)/);
    ports.forEach((port, k) => driverChannel(p, item, supply, port, signals[min(k, max(0, signals.length - 1))] ?? 'signal', k, ports.length));
    for (const port of signals.length ? signals : ['signal']) p.join(supply[1], p.pad(index, port, '-'));
    const bec = typeof spec.bec === 'object' ? spec.bec?.volts : spec.bec;
    if (bec > 0) {
      const amps = above(spec.becA ?? spec.becAmps ?? spec.bec?.amps, 3);
      const first = p.pad(index, signals[0] ?? 'signal', '+');
      for (const port of signals.slice(1)) p.join(first, p.pad(index, port, '+'));
      regulator(p, item, supply[0], supply[1], first, bec, amps);
    }
  },

  motor(p, item) {
    const { spec, index } = item;
    const port = portNames(item, /./)[0] ?? 'leads';
    const names = padNames(item, port);
    const leads = names.length >= 3 ? names.slice(0, 3) : ['a', 'b'];
    const rpmV = above(spec.rpmV, above(spec.kv, 500) / above(spec.ratio, 1));
    const brushless = leads.length === 3;
    const gearbox = above(spec.ratio, 1);
    const kt = 1 / (rpmV * RPM);
    const maxA = above(spec.maxA, 30);
    const R = above(spec.R, 0.05);
    const rated = gearbox > 1 ? above(spec.breakNm, 3 * above(spec.stallNm, kt * maxA)) : Infinity;
    const strong = SHEARS * rated;
    const node = p.train.addRotor(index, {
      inertia: above(spec.inertia, 1e-6), eff: gearbox > 1 ? above(spec.eff, 0.8) : 1, dry: kt * above(spec.I0, 0.3), kt, strong, rated, ratio: gearbox,
    });
    const pads = leads.map((name) => p.pad(index, port, name));
    const kneeA = 2.2 * maxA;
    const heatJ = above(spec.heatJ, 1500);
    const motor = {
      item: index, node, leads: pads, part: p.part(pads[0], pads[1], 1 / R), brushless, blind: brushless && !spec.sensored,
      ke: kt, kt, kt0: kt, R0: R, R, I: 0, D: 0, E: 0, amp: 0, maxA, heatJ, heat: 0, temp: 0, cools: above(spec.coolW > 0 ? heatJ / spec.coolW : 0, 150),
      ok: true, lost: false, stuckField: false, driver: null, path: 0, turn: 1, pole: 1, orders: [], gearbox, maxRpm: above(spec.maxRpm, 0), flying: 0,
      // Iron saturates: far beyond its rating a motor gives less torque per ampere.
      field(alive) {
        const over = max(0, abs(this.I) - kneeA) / kneeA;
        this.kt = this.ke = alive ? this.kt0 / (1 + 0.7 * over) : 0;
      },
    };
    p.motors.push(motor);
  },

  servo(p, item) {
    const { spec, index } = item;
    const names = portNames(item, /./), port = names.find((n) => item.ports[n].type === 'signal') ?? names[0] ?? 'signal';
    const feed = names.find((n) => item.ports[n].type === 'dc') ?? port;                    // a joint drive has a supply of its own
    const plus = p.pad(index, feed, '+');
    const minus = p.pad(index, feed, '-');
    const volts = above(spec.volts, 6);
    const fast = (above(spec.degPerSec, 400) * PI) / 180;
    addServo(p, item, { plus, minus, signal: p.pad(index, port, 's'), volts, fast, push: above(spec.Nm, 1), eff: above(spec.eff, 0.7), linear: false });
  },

  /** Motor and screw. With a signal port it goes where it is told, with bare leads it runs either way like any motor. */
  electricram(p, item) {
    const { spec, index } = item;
    const signal = portNames(item, /signal/)[0];
    const volts = above(spec.volts, 12);
    const fast = above(spec.speed, 20) / 1000;
    const push = above(spec.N, 300);
    if (signal) {
      addServo(p, item, { plus: p.pad(index, signal, '+'), minus: p.pad(index, signal, '-'), signal: p.pad(index, signal, 's'), volts, fast, push, eff: 0.4, linear: true });
      return;
    }
    const port = portNames(item, /./)[0] ?? 'leads';
    const pads = padNames(item, port).slice(0, 2).map((name) => p.pad(index, port, name));
    const kt = (0.93 * volts) / fast;                           // N per A, at the rod
    // Force it is sold with at its current. A sliding screw loses more than half, which is why it holds its load by itself.
    const eff = spec.maxA > 0 ? clamp(push / (0.9 * kt * spec.maxA), 0.1, 0.45) : 0.4;
    const stall = above(spec.maxA, push / (kt * eff));
    const R = volts / stall;
    const node = p.train.addRotor(index, { inertia: (SPIN_UP * kt * kt) / R, eff, dry: 0.05 * push, kt, ratio: 100 });
    p.motors.push({
      item: index, node, leads: pads, part: p.part(pads[0], pads[1], 1 / R), brushless: false, blind: false, ke: kt, kt, kt0: kt, R0: R, R, I: 0, D: 0, E: 0,
      amp: 0, maxA: stall, heatJ: above(spec.heatJ, stall * volts * 12), heat: 0, temp: 0, cools: 200, ok: true, lost: false, stuckField: false, driver: null,
      path: 0, turn: 1, pole: 1, orders: [], gearbox: 1, maxRpm: 0, flying: 0, field() {},
      drive: p.robot.drives.find((d) => d.from === index && d.type === 'ram'), stroke: above(spec.stroke, 50) / 1000,
      coast: 0.0005 + 1.5 * SPIN_UP * fast, coupling: null,
    });
  },

  receiver(p, item) {
    const { spec, index } = item;
    const ports = Object.keys(item.ports ?? {});
    const wired = (p.robot.circuit?.wires ?? []).flatMap((w) => [w.from, w.to]).filter((e) => e.item === index).map((e) => e.port);
    const all = [...new Set([...ports, ...wired, 'power'])];
    const plus = p.pad(index, 'power', '+');
    const minus = p.pad(index, 'power', '-');
    for (const port of all) {
      p.join(plus, p.pad(index, port, '+'));
      p.join(minus, p.pad(index, port, '-'));
    }
    p.loads.push({ item: index, part: p.part(plus, minus, above(spec.amps, 0.08) / above(spec.volts, 5)) });
    const outputs = all.filter((n) => n !== 'power').map((n) => p.pad(index, n, 's'));
    p.receivers.push({ item: index, plus, minus, outputs, minV: above(spec.minV, 3.3), maxV: above(spec.maxV, 9), alive: false, low: 0, booting: 0, volts: 0 });
  },

  bec(p, item) {
    const { spec, index } = item;
    const [plus, minus] = ['+', '-'].map((n) => p.pad(index, 'in', n));
    const outs = portNames(item, /^out|^signal/);
    const names = outs.length ? outs : ['out'];
    const o = p.pad(index, names[0], '+');
    for (const port of names) {
      p.join(o, p.pad(index, port, '+'));
      p.join(minus, p.pad(index, port, '-'));
    }
    regulator(p, item, plus, minus, o, above(spec.out ?? spec.volts, 5), above(spec.amps, 3), above(spec.eff, 0.88));
  },

  switch(p, item) {
    passThrough(p, item, 'switch', { ohm: 0.0003, amps: 100 });
  },

  fuse(p, item) {
    const c = passThrough(p, item, 'fuse', { ohm: 0.0006, amps: 60 });
    c.fuse = { a2s: 0, heat: 0, over: 0, slow: above(item.spec.seconds, 2) / 0.607 };
  },

  pdb(p, item) {
    passThrough(p, item, 'pdb', { ohm: 0.0002, amps: 150 });
  },

  plug(p, item) {
    passThrough(p, item, 'plug', { ohm: 0.0002, amps: 100 });
  },

  slipring(p, item) {
    passThrough(p, item, 'slipring', { ohm: 0.004, amps: 30 });
  },

  relay(p, item) {
    const { spec, index } = item;
    const c = passThrough(p, item, 'relay', { ohm: 0.0008, amps: 40 });
    const port = portNames(item, /coil|signal/)[0] ?? 'coil';
    const names = padNames(item, port);
    const pads = names.filter((n) => n !== 's').map((n) => p.pad(index, port, n));
    const volts = above(spec.coilV, 12);
    const g = 1 / above(spec.coilOhm, (volts * volts) / 2);
    c.volts = volts;
    if (pads.length === 2) c.coil = { pads, g, part: p.part(pads[0], pads[1], g) };
    if (names.includes('s')) c.signal = p.pad(index, port, 's');
    c.closed = false;
    c.stateAt = 0;
    c.move = (dt, orders) => moveRelay(p, c, dt, orders);
    openParts(c);
  },

  transistor(p, item) {
    const c = passThrough(p, item, 'transistor', { ohm: 0.002, amps: 30 });
    const port = portNames(item, /signal|gate/)[0] ?? 'signal';
    c.signal = p.pad(item.index, port, 's');
    const ground = c.ground;
    if (ground) p.join(ground, p.pad(item.index, port, '-'));
    c.closed = false;
    c.move = (dt, orders) => setContact(p, c, p.orderFor(c, orders) > 0.3);
    openParts(c);
  },

  limit(p, item) {
    const c = passThrough(p, item, 'limit', { ohm: 0.02, amps: 5 });
    c.watch = watchLimit(p.robot, item);
    c.normally = item.spec.normally ?? 'closed';
    c.move = (dt, orders, motion) => {
      const pressed = c.watch ? c.watch(finiteOr(motion.q?.[c.watch.link], 0)) : false;
      setContact(p, c, pressed === (c.normally === 'open'));
    };
    const signals = Object.keys(item.ports ?? {}).flatMap((port) => padNames(item, port).map((name) => p.pad(item.index, port, name)));
    p.sensors.push({ item: item.index, type: 'limit', signals, supply: null, radio: null });
  },

  light(p, item) {
    const { spec, index } = item;
    const port = portNames(item, /./)[0] ?? 'in';
    const names = padNames(item, port);
    const [a, b] = names.includes('+') ? ['+', '-'] : names;
    const volts = above(spec.volts, 12);
    const watts = above(spec.watts, above(spec.amps, 0.2) * volts);
    p.loads.push({ item: index, part: p.part(p.pad(index, port, a), p.pad(index, port, b ?? a), watts / (volts * volts)) });
  },

  coil(p, item) {
    const { index, spec } = item, [plus, minus] = ['+', '-'].map((n) => p.pad(index, 'power', n)), part = p.part(plus, minus, OPEN);
    p.loads.push({ item: index, part });
    p.coils.set(index, { item: index, plus, minus, part, watts: spec.watts, minV: above(spec.minV, 10), maxV: above(spec.maxV, 60), V: 0 });
  },

  resistor(p, item) {
    const [a, b] = twoLegs(p, item);
    const c = contactOf(item, 'resistor', a, b);
    c.parts.push(p.part(a, b, 1 / above(item.spec.ohm ?? item.spec.R, 10)));
    p.bridgePads(a, b, c);
    const watts = above(item.spec.watts, 10);
    c.lump = new Lump(watts * 0.8, watts / 120);
    c.rated = sqrt(watts / above(item.spec.ohm ?? item.spec.R, 10));
    p.contacts.push(c);
  },

  capacitor(p, item) {
    const [a, b] = twoLegs(p, item);
    const { spec } = item;
    const farad = above(spec.farad ?? spec.F, above(spec.uF, 1000) * 1e-6);
    p.capacitors.push({
      item: item.index, a, b, part: p.part(a, b, OPEN), farad, esr: above(spec.esr ?? spec.R, 0.02),
      maxV: above(spec.maxV ?? spec.volts, 35), volts: 0, amps: 0, ok: true,
    });
  },

  diode(p, item) {
    const [a, b] = twoLegs(p, item);
    const { spec } = item;
    const rated = above(spec.amps, 20);
    const drop = above(spec.drop ?? spec.Vf ?? spec.volts, 0.55);
    const ohm = 0.15 / rated;
    const part = p.part(a, b, 1 / ohm, drop);
    p.diodes.push({
      item: item.index, a, b, part, rated, on: true, lump: new Lump(0.05 * rated, (rated * drop) / 90),
      flip() {
        const { branch } = part;
        const want = this.gone ? false : this.on ? branch.i > -1e-6 : p.volts(a, b) > drop + 1e-6;
        if (want === this.on) return false;
        this.on = want;
        branch.g = want ? 1 / ohm : 1e-7;
        branch.e = want ? drop : 0;
        return true;
      },
      stop() {
        this.gone = true;
        this.on = false;
        part.branch.g = OPEN;
      },
    });
  },

  /** A small computer or sensor: draws a little current, and its signal pads can be set like those of a receiver. */
  controller(p, item) {
    BUILD.receiver(p, item);
  },

  /** Its lead brings 5 V and takes its reading to whoever is at the other end. */
  sensor(p, item) {
    BUILD.receiver(p, item);
    const supply = p.receivers.at(-1);
    p.sensors.push({ item: item.index, type: String(item.spec.type ?? item.use ?? '').toLowerCase(), signals: supply.outputs, supply, radio: null });
  },

  latch(p, item) {
    addRelease(p, item);
  },

  none(p, item) {
    if (item.kind === 'extra' && p.robot.drives.some((d) => d.type === 'latch' && d.from === item.index)) addRelease(p, item);
  },
};
BUILD.ram = BUILD.valve = BUILD.regulator = BUILD.tank = (p, item) => {
  if (item.kind !== 'valve') return;
  // the coil of a valve is a small load on its signal lead
  const port = portNames(item, /signal|coil/)[0] ?? 'signal';
  const names = padNames(item, port);
  if (names.includes('+')) p.loads.push({ item: item.index, part: p.part(p.pad(item.index, port, '+'), p.pad(item.index, port, '-'), 0.02) });
};

function driverChannel(p, item, [plus, minus], port, signalPort, channel, channels) {
  const { spec, index } = item;
  const outs = padNames(item, port).slice(0, 3);
  const names = outs.length >= 2 && outs[0] === 'a' ? outs : ['a', 'b'];
  const pads = names.map((name) => p.pad(index, port, name));
  const amps = above(spec.amps, 20);
  const ohm = above(spec.R, 0.2 / amps);
  const loss = ohm * amps * amps + 0.004 * amps * 20;                          // W at its rating
  p.drivers.push({
    item: index, channel, p: plus, n: minus, outs: pads, signal: p.pad(index, signalPort, 's'), ohm,
    a: p.converter(plus, minus, pads[0], ohm / 2), b: p.converter(plus, minus, pads[1], ohm / 2),
    idle: p.part(plus, minus, 0.0004),
    oneWay: spec.reversible === false, protect: spec.protect, rated: amps, burst: above(spec.burst, 1.5 * amps), limit: 1.5 * amps, now: 1.5 * amps,
    maxV: above(spec.maxV, 1000), wants: above(spec.minV, 5), minV: max(4.2, 0.85 * above(spec.minV, 5)),
    rate: spec.reversible === false ? 5 : 20, top: Infinity,
    heat: new Lump(0.12 * amps, loss / 70), volts: 0, usual: 0, amps: 0, duty: 0, D: 0, order: 0, resting: 0, over: 0, open: true,
    motors: [], orders: [], radio: null, channels,
  });
}

/** A 5 V (or any) supply: a converter that keeps its output where it should be as long as its input is high enough. */
function regulator(p, item, plus, minus, out, volts, amps, eff = 0.86) {
  const part = p.converter(plus, minus, out, 0.12 / amps);
  const supply = {
    item: item.index, p: plus, n: minus, o: out, part, maxV: item.kind === 'bec' ? above(item.spec.maxV, 1000) : 1000,
    load: p.part(plus, minus, 1e-5), set: volts, drop: above(item.spec.drop, 0.45), maxA: amps, eff, volts: 0, on: true, amps: 0, resting: 0,
    flip() {
      if (!this.on || part.bridge.i > -0.02) return false;                      // nothing flows back into it
      this.on = false;
      part.bridge.g = OPEN;
      return true;
    },
  };
  p.supplies.push(supply);
}

function contactOf(item, role, a, b) {
  return {
    item: item.index, role, parts: [], open: false, closed: true, ohm: 0, amps: 0, orders: [], items: [item.index],
    outPad: b, inPad: a, signal: null, radio: null, lump: null, rated: Infinity,
  };
}

/** Switches, fuses, boards, slip rings: every pad of the first port goes on to the same pad of the others. */
function passThrough(p, item, role, { ohm, amps }) {
  const { spec, index } = item;
  const power = portNames(item, /./).filter((n) => !/signal|coil|gate/.test(n));
  const wired = (p.robot.circuit?.wires ?? []).flatMap((w) => [w.from, w.to]).filter((e) => e.item === index).map((e) => e.port);
  const ports = [...new Set([...(power.length ? power : ['in', 'out']), ...wired.filter((n) => !/signal|coil|gate/.test(n))])];
  const R = above(spec.R ?? spec.ohm, ohm);
  const rated = above(spec.amps, amps);
  const first = ports.find((n) => /^(in|a|com|stator)/.test(n)) ?? ports[0];
  const c = contactOf(item, role, null, null);
  c.ohm = R;
  c.rated = rated;
  if (ports.length === 1) legsOfOne(p, item, ports[0], c, R);
  for (const port of ports) {
    if (port === first) continue;
    joinPorts(p, item, first, port, c, R, role);
  }
  // It gets 60 K warm at its rating.
  c.lump = new Lump(max(1.5, above(item.mass, 0.01) * 250), max(0.004, (rated * rated * R) / 60));
  p.contacts.push(c);
  return c;
}

/** One port with two or three legs, like a microswitch: the contact is between the first two. */
function legsOfOne(p, item, port, c, R) {
  const names = padNames(item, port);
  const [a, b] = names.slice(0, 2).map((n) => p.pad(item.index, port, n));
  if (!b) return;
  c.inPad = a;
  c.outPad = b;
  c.parts.push(p.part(a, b, 1 / R));
  p.bridgePads(a, b, c);
}

function joinPorts(p, item, first, port, c, R, role) {
  const from = padNames(item, first);
  const to = padNames(item, port);
  for (const [x, y] of pairPads(from, to)) {
    const a = p.pad(item.index, first, x);
    const b = p.pad(item.index, port, y);
    if (x === '-' && role !== 'slipring' && role !== 'plug') {
      p.join(a, b);                                                             // the negative runs straight past
      c.ground = a;
      continue;
    }
    if (x !== 's' && x !== 'c') c.parts.push(p.part(a, b, 1 / R));
    p.bridgePads(a, b, c);
    c.inPad ??= a;
    c.outPad ??= b;
  }
}

function twoLegs(p, item) {
  const ports = portNames(item, /./);
  if (ports.length >= 2) {
    const plus = ports.find((n) => /^(a|in|anode|plus|\+)/.test(n)) ?? ports[0];
    const other = ports.find((n) => n !== plus);
    return [p.pad(item.index, plus, padNames(item, plus)[0]), p.pad(item.index, other, padNames(item, other)[0])];
  }
  if (ports.length === 1) {
    const names = padNames(item, ports[0]).filter((n) => n !== 's');
    return [p.pad(item.index, ports[0], names[0]), p.pad(item.index, ports[0], names[1] ?? names[0])];
  }
  return [p.pad(item.index, 'a', '*'), p.pad(item.index, 'b', '*')];
}

function openParts(c) {
  c.open = true;
  for (const part of c.parts) part.g = OPEN;
}

function setContact(p, c, closed) {
  if (c.closed === closed || p.dead[c.item] || p.off[c.item]) return false;
  c.closed = closed;
  c.open = !closed;
  for (const part of c.parts) part.branch.g = closed ? 1 / c.ohm : OPEN;
  p.stale = true;
  return true;
}

/** The coil pulls in at three quarters of its voltage and lets go at a fifth. Closing onto a dead short welds it. */
function moveRelay(p, c, dt, orders) {
  let pulled;
  if (c.coil) {
    // With a signal lead there is a small transistor on the board that lets current through the coil.
    const volts = abs(p.volts(c.coil.pads[0], c.coil.pads[1]));
    const commanded = !c.signal || p.orderFor(c, orders) > 0.3;
    c.coil.part.branch.g = commanded && !p.dead[c.item] ? c.coil.g : OPEN;
    pulled = commanded && volts > (c.closed ? 0.2 : 0.7) * c.volts;
  } else {
    pulled = p.orderFor(c, orders) > 0.3;
  }
  c.stateAt = pulled === c.closed ? 0 : c.stateAt + dt;
  if (c.welded || c.stateAt < 0.008) return;                                     // its armature takes some milliseconds
  c.stateAt = 0;
  if (!pulled && c.amps > 6 * c.rated && p.rng() < 0.5) {
    c.welded = true;
    const id = p.robot.items[c.item].id;
    const say = `${id}: its contacts welded shut, it tried to break ${round(c.amps)} A and is made for ${round(c.rated)} A`;
    p.emit({ e: 'note', item: id, index: c.item, say });
    return;
  }
  setContact(p, c, pulled);
}

function addServo(p, item, { plus, minus, signal, volts, fast, push, eff, linear }) {
  const { spec, index } = item;
  const ke = (0.94 * volts) / fast;
  const stall = above(spec.stallA, push / (ke * eff));
  const R = above(spec.R, volts / stall);
  const node = p.train.addRotor(index, {
    inertia: above(spec.inertia, ((push / eff) * 0.03) / fast), eff, dry: above(spec.dry, 0.03 * push), kt: ke,
    strong: linear ? Infinity : above(spec.breakNm, 2.5 * push), ratio: above(spec.gear, 200),
  });
  const drive = p.robot.drives.find((d) => d.from === index);
  if (!p.train.asked) { p.train.asked = true; p.train.weigh(); }
  // Full push from 4 degrees (or 2 mm) off target, but never so stiff that it hunts between two steps.
  const gain = min(linear ? 500 : 14, 0.35 * 480 / fast);
  p.servos.push({
    item: index, node, plus, minus, signal, part: p.part(plus, minus, OPEN), rated: volts, volts: 0, ke, kt: ke, R0: R, R, maxA: stall,
    linear, link: drive?.to ?? 0, torque: !!spec.torque, aim: null, round: !!spec.torque && p.robot.links[drive?.to]?.type === 'spin', duty: null,
    gain, dead: linear ? 0.0003 : 0.006, heatJ: above(spec.heatJ, stall * volts * 25), heat: 0, temp: 0, cools: above(spec.coolW > 0 ? above(spec.heatJ, 0) / spec.coolW : 0, 120), amp: 0,
    amps: 0, I: 0, D: 0, E: 0, Rnow: R, order: 0,
    ok: true, limp: true, orders: [], radio: null, gearbox: 1, maxRpm: 0, flying: 0,
    // Damping that suits the load it carries, as a decent servo is tuned.
    settle(n, V) {
      const load = n.g.I / max(n.s * n.s, 1e-9);
      return 1.6 * sqrt((load * this.R) / (this.kt * V * this.gain));
    },
  });
}

function addRelease(p, item) {
  const drive = p.robot.drives.find((d) => d.type === 'latch' && d.from === item.index);
  if (!drive) return;
  const port = portNames(item, /signal|coil|in/)[0];
  const signal = port ? p.pad(item.index, port, 's') : null;
  (p.releases ??= []).push({ item: item.index, id: drive.id, link: drive.to, signal, needsPower: !!port, delay: above(item.spec.ms, 20) / 1000, due: null, radio: null, orders: [], items: [item.index] });
}

/** Which way of which joint a limit switch is pressed by: the nearest hinge or slide, at the end that brings it closer. */
function watchLimit(robot, item) {
  const here = (item.com ?? [0, 0, 0]).map((x) => x / 1000);
  const wanted = item.spec.link ?? robot.design?.items?.find((i) => i.id === item.id)?.watch;
  const near = robot.links.filter((l) => l.limits && (l.id === wanted || l.parent === item.link || l.index === item.link));
  if (!near.length) return null;
  const dist = (l) => Math.hypot(...l.at.map((x, k) => x - here[k]));
  const link = near.find((l) => l.id === wanted) ?? near.sort((a, b) => dist(a) - dist(b))[0];
  const [lo, hi] = link.limits;
  const end = nearerEnd(link, here, lo, hi);
  const slack = 0.03 * (hi - lo);
  const watch = (q) => (end > 0 ? q > hi - slack : q < lo + slack);
  watch.link = link.index;
  return watch;
}

function nearerEnd(link, here, lo, hi) {
  if (!link.com) return 1;
  const rel = link.com.map((x, k) => x - link.at[k]);
  const at = (q) => {
    if (link.type === 'slide') return link.com.map((x, k) => x + link.axis[k] * q);
    const [x, y, z] = link.axis;
    const c = Math.cos(q);
    const s = Math.sin(q);
    const along = rel[0] * x + rel[1] * y + rel[2] * z;
    const across = [y * rel[2] - z * rel[1], z * rel[0] - x * rel[2], x * rel[1] - y * rel[0]];
    return rel.map((v, k) => link.at[k] + v * c + across[k] * s + link.axis[k] * along * (1 - c));
  };
  const dist = (q) => Math.hypot(...at(q).map((v, k) => v - here[k]));
  return dist(hi) <= dist(lo) ? 1 : -1;
}

// ============================================================================================== gas parts

const gasName = (spec) => (/co2/i.test(`${spec?.gas ?? ''}`) ? 'co2' : /n2|nitrogen/i.test(`${spec?.gas ?? ''}`) ? 'n2' : 'air');

const GAS_BUILD = {
  tank(p, item, gas) {
    const port = portNames(item, /./)[0] ?? 'out';
    const volume = p.gasPort(item.index, port);
    volume.V = above(item.spec.litres, 0.1) / 1000;
    volume.fill(above(item.spec.bar, 10));
    if (gas.gas.liquid) gas.makeLiquid(volume, above(item.spec.grams, above(item.spec.litres, 0.1) * 600) / 1000);
    p.tanks.push({ item: item.index, volume, full: 1 });
    p.guarded.push({ item: item.index, volume, what: 'tank', bar: item.spec.maxBar, bursts: item.spec.burstBar });
  },

  regulator(p, item, gas) {
    const a = p.gasPort(item.index, 'in');
    const b = p.gasPort(item.index, 'out');
    const bar = above(item.spec.out ?? item.spec.barOut ?? item.spec.bar, 10);
    const most = above(item.spec.lpm, 0) / 60 * 1.2e-3;                       // kg/s
    const area = most ? (1.5 * most) / ((0.8 * 0.685 * (bar + 1) * 1e5) / sqrt(287 * 293)) : flowArea(item.spec, 8e-6);
    const o = gas.opening(a, b, area, 'regulator', bar * 1e5 + 101325);
    o.most = most || Infinity;
    o.item = item.index;
    p.guarded.push({ item: item.index, volume: a, what: 'regulator', bar: item.spec.maxIn });
  },

  valve(p, item, gas) {
    const outs = portNames(item, /^out/);
    const names = outs.length ? outs : ['out'];
    p.guarded.push({ item: item.index, volume: p.gasPort(item.index, 'in'), what: 'valve', bar: item.spec.maxBar });
    names.forEach((name, k) => {
      const a = p.gasPort(item.index, 'in');
      const b = p.gasPort(item.index, name);
      const area = flowArea(item.spec, 1.2e-5);
      p.valves.push({
        item: item.index, feedVolume: a, out: b, inlet: gas.opening(a, b, area, 'valve'), exhaust: gas.opening(b, null, area, 'valve'),
        want: false, isOpen: false,
        delay: above(item.spec.ms, 12) / 1000, wait: 0.012, orders: [], signal: null, radio: null, second: k > 0,
      });
    });
  },
};

/** Opening in m² from a Cv, a flow in litres of free air per minute, or a bore in mm. */
function flowArea(spec, other) {
  if (spec.Cv > 0) return spec.Cv * 1.7e-5;
  if (spec.lpm > 0) return spec.lpm / 60 * 1.2e-3 / (0.8 * 0.685 * 7e5 / sqrt(287 * 293));     // at 6 bar above air
  if (spec.orifice > 0) return (PI / 4) * (spec.orifice / 1000) ** 2;
  return other;
}

// ============================================================================================== geometry of wires

function boxOf(path) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of path) {
    for (let k = 0; k < 3; k++) {
      lo[k] = min(lo[k], p[k]);
      hi[k] = max(hi[k], p[k]);
    }
  }
  return { lo, hi };
}

const outside = ({ lo, hi }, p, r) => [0, 1, 2].some((k) => p[k] < lo[k] - r || p[k] > hi[k] + r);

function nearPath(path, p, r) {
  if (path.length === 1) return Math.hypot(...path[0].map((x, k) => x - p[k])) <= r;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    let along = 0;
    let len2 = 0;
    for (let k = 0; k < 3; k++) {
      along += (p[k] - a[k]) * (b[k] - a[k]);
      len2 += (b[k] - a[k]) ** 2;
    }
    const f = len2 > 0 ? clamp(along / len2, 0, 1) : 0;
    let d2 = 0;
    for (let k = 0; k < 3; k++) d2 += (a[k] + (b[k] - a[k]) * f - p[k]) ** 2;
    if (d2 <= r * r) return true;
  }
  return false;
}
