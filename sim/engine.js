// Combustion engines and what hangs on them: starter, water, fuel, clutch and gearbox.
//
//   Engine    one engine by itself: torque from its curve, air that follows the pedal late, an idle valve, stalling, heat, water, oil
//   Box       the clutch and the gears between an engine and its wheels, moved by the program or by themselves (`auto`)
//   Engines   all of them on one machine: follows the hoses and cables, turns the starter, tells what happens
//
// An engine is a rotor of the drivetrain (drivetrain.js) like that of a motor. Its friction is dry friction there, so a stalled
// engine in gear holds the wheels, and an engine that is turned over by a rolling machine starts to run again.
//
// SI units, temperatures in C.

import { flowOf, follow, groupOf, linesOf } from '../core/plumbing.js';
import { BURNS, CHARS as COALS, lining } from '../core/drives/gearbox.js';
import { bore, leak } from './fluids.js';

const { abs, min, max, sign, sqrt, PI } = Math;
const RPM = PI / 30;
const ROOM = 25;
const THERMOSTAT = 88;
const HURTS = 130;                 // C, from here on the oil film thins and it gives less
const SEIZES = 190;
const WATER = 4186;                // J per kg and K
const IRON = 460;
const PETROL = 43e6;               // J per kg, of which a third and a bit reaches the crank
const EFFICIENCY = 0.38;
const DENSE = { petrol: 0.745, diesel: 0.835, water: 1, oil: 0.87 };         // kg per litre
const above = (x, other) => (x > 0 ? x : other);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const round = (x) => (abs(x) >= 100 ? Math.round(x) : Number(x.toPrecision(2)));

// ---------------------------------------------------------------------------------------------- one engine

export class Engine {
  /** spec of the row: curve [[rpm, Nm] …], idle, inertia, fuel, litres. kg: what it weighs. wear 0..1. */
  constructor(spec, { kg = 100, wear = 0 } = {}) {
    const curve = [...(spec.curve ?? [[850, 84], [3500, 110], [5600, 94]])].sort((p, q) => p[0] - q[0]);
    const best = curve.reduce((p, q) => (q[1] > p[1] ? q : p));
    this.curve = curve;
    this.most = best[1];
    this.top = curve[curve.length - 1][0];                                     // rpm of its most power
    this.diesel = spec.fuel === 'diesel';
    this.idle = above(spec.idle, 850);
    this.inertia = above(spec.inertia, 0.12);
    this.swept = above(spec.litres, best[1] / 95) / 1000;                       // m3
    this.iron = above(spec.iron, 0.45 * kg);
    this.wear = clamp(wear, 0, 1);
    this.water = above(spec.water, 2.5 * this.swept * 1000);                    // l, with the radiator's
    this.full = this.water;
    this.cools = 0;                                                             // W/K of its radiators while there is water
    this.on = true;
    this.air = 0.1;
    this.hold = 0.1;
    this.T = 85;
    this.health = 1;
    this.sump = 1;                                                              // share of its oil
    this.dry = 0;                                                               // s it ran at load without
    this.holes = { water: 0, oil: 0 };                                          // mm2
    this.fed = true;                                                            // fuel arrives
    this.burnt = 0;                                                             // kg of fuel so far
    this.gave = 0;                                                              // W at the crank now
    this.turned = 0;                                                            // s the starter has been at it
    this.fresh = 0;                                                             // s it still has to come up to speed after catching
    this.em = 0;
    this.rpm = this.idle;
    this.drag = this.rub(this.idle);
  }

  /** Friction and pumping, N m: from the mean pressure it takes to turn an engine over. */
  rub(rpm) {
    const k = rpm / 1000;
    const seized = this.health <= 0 ? 5 * this.most : 0;
    return ((0.97 + 0.15 * k + 0.05 * k * k) * 1e5 * this.swept) / (4 * PI) + seized;
  }

  /** N m at the crank with the pedal down. */
  best(rpm) {
    const { curve, top } = this;
    if (rpm <= 0 || rpm >= 1.12 * top) return 0;
    let T = curve[curve.length - 1][1] * (rpm > top ? (1.12 * top - rpm) / (0.12 * top) : 1);
    if (rpm < curve[0][0]) T = curve[0][1] * (rpm / curve[0][0]);
    else for (let k = 1; k < curve.length; k++) {
      const [a, b] = [curve[k - 1], curve[k]];
      if (rpm > b[0]) continue;
      T = a[1] + ((b[1] - a[1]) * (rpm - a[0])) / (b[0] - a[0]);
      break;
    }
    return T * this.health * (1 - 0.25 * this.wear);
  }

  /** One step at this speed. Sets `em` (what the burning gives) and `drag` (what turning costs). */
  run(rpm, pedal, dt) {
    const n = max(0, rpm);
    this.rpm = rpm;
    this.drag = this.rub(abs(rpm));
    this.fresh = max(0, this.fresh - dt);
    if (this.on && ((n < 0.42 * this.idle && !this.fresh) || !this.fed || this.health <= 0)) this.stop();       // too slow to light the next charge
    if (!this.on) {
      this.em = this.gave = this.air = 0;
      this.warm(0, dt, 0);
      return;
    }
    const slow = (this.idle - n) / this.idle;
    this.hold = clamp(this.hold + 1.5 * slow * dt, 0, this.diesel ? 0.45 : 0.25);              // the idle valve: slow, so a grabbed clutch beats it
    let want = this.hold + clamp(slow, 0, 0.2);
    // The lever of a diesel sets a speed, and the governor gives it what it takes; the pedal of a petrol engine sets the air
    if (this.diesel) want = max(want, clamp((this.idle + pedal * (1.04 * this.top - this.idle) - n) / (0.06 * this.top), 0, 1));
    else want = max(want, pedal);
    this.air += ((want - this.air) * dt) / (this.diesel ? 0.05 : 0.08);                          // the manifold fills in about two turns
    this.em = this.air * (this.best(n) + this.drag);
    const W = this.em * n * RPM;
    this.gave = max(0, (this.em - this.drag) * n * RPM);
    this.burnt += (W / EFFICIENCY / PETROL) * dt;
    this.warm(0.8 * W, dt, n / this.top);
  }

  stop() {
    this.on = false;
    this.turned = 0;
    this.air = this.hold = this.em = 0;
  }

  /** Turned over from outside at this speed for dt: it catches after a turn or two. */
  crank(rpm, dt) {
    if (this.on || !this.fed || this.health <= 0 || rpm < 180) { this.turned = 0; return false; }
    this.turned += dt;
    if (this.turned < 0.35) return false;
    this.on = true;
    this.fresh = 0.4;
    this.turned = 0;
    this.air = 0.5;                                                                              // a rich breath, so it flares up
    this.hold = 0.15;
    return true;
  }

  /** W of heat into iron and water, and out through the radiator. work 0..1: how fast it turns. */
  warm(W, dt, work) {
    const { holes } = this;
    if (holes.water > 0 && this.water > 0) {
      const bar = this.on || this.T > 95 ? 1 : clamp((this.T - 60) / 35, 0.03, 1);
      this.lost = min(this.water, leak(holes.water, bar) * dt);
      this.water -= this.lost;
    } else this.lost = 0;
    const wet = clamp(this.water / 3, 0, 1);
    const C = this.iron * IRON + this.water * WATER;
    const out = wet * this.cools * max(0, this.T - THERMOSTAT) + 40 * (this.T - ROOM);
    this.T += ((W - out) * dt) / C;
    if (this.T > HURTS) this.health = min(this.health, clamp(1 - (this.T - HURTS) / (SEIZES - HURTS), 0, 1));
    if (holes.oil > 0) this.sump = max(0, this.sump - (leak(holes.oil, 0.02 + (this.on ? 0.05 : 0)) * dt) / max(1, 2000 * this.swept));
    if (this.on && this.sump < 0.15) this.dry += dt * clamp(0.3 + work, 0.3, 1);
    if (this.dry > 20) this.health = 0;
  }
}

// ---------------------------------------------------------------------------------------------- linings

const CHARRED = 6;                 // s at the edge of burning turn the resin of a lining to coal. What it has lost then stays lost

/** What a clutch or brake rubs with: a thin skin that gets hot at once on a plate that takes the heat up slowly (core/drives/gearbox.js). */
export class Linings {
  constructor(kg, wear = 0) {
    this.skin = this.plate = ROOM;
    Object.assign(this, lining(kg));
    this.wear = clamp(wear, 0, 1);
    this.char = 0;
    this.burnt = false;
  }

  /** The grip it has when it is cool. */
  get best() { return (1 - 0.3 * this.wear) * (1 - 0.5 * this.char); }

  /** J went in during dt. Returns the grip that is left, 0..1. */
  take(J, dt) {
    const over = (this.skin - this.plate) * min(this.passes * dt, 0.5 * this.Cs);
    this.skin += (J - over) / this.Cs;
    this.plate += (over - this.cools * (this.plate - ROOM) * dt) / this.Cp;
    if (this.skin > COALS) this.char = min(1, this.char + ((this.skin - COALS) / (BURNS - COALS)) ** 2 * dt / CHARRED);
    if (this.skin > BURNS) this.burnt = true;
    return this.burnt ? 0.04 : this.best * (1 - 0.6 * clamp((this.skin - 250) / 200, 0, 1));
  }
}

// ---------------------------------------------------------------------------------------------- clutch and gears

const SHIFTS = 0.25;               // s
const TURNS = 0.6;                 // s, from forwards to backwards

/** Gears with a clutch in front of them. `auto`: it does by itself what a driver does with foot and stick. */
export class Box {
  constructor(drive, coupling, train, engine, linings) {
    Object.assign(this, { drive, coupling, train, engine, linings, id: drive.id });
    this.ratios = drive.ratios ?? [drive.ratio];
    this.back = above(drive.reverse, this.ratios[0]);
    this.clutchNm = above(drive.clutchNm, 200);
    this.auto = drive.auto !== false;
    this.gear = 1;                                                             // −1 back, 0 none, 1 …
    this.next = null;
    this.busy = 0;
    this.pedal = 0;
    this.press = 0;
    this.braking = 0;                                                          // it is asked to go against the way it rolls
    this.sides = drive.both ?? [drive.to];
    // + is forwards: which way each of its wheels has to turn about its own axis for that
    this.signs = (drive.signs ?? [1, 1]).map((s) => s * (drive.sense ?? 1));
    this.put(1);
    this.close(0, 1);
  }

  ratioOf(gear) { return gear < 0 ? -this.back : gear ? this.ratios[gear - 1] : this.ratios[0]; }

  put(gear) {
    this.gear = gear;
    const r = this.ratioOf(gear);
    this.train.shift(this.coupling, r * (this.drive.sense ?? 1), this.clutchNm * abs(r));
  }

  close(want, dt) {
    this.press += clamp(want - this.press, -dt / 0.03, dt / 0.03);               // a foot takes a moment
    this.train.close(this.coupling, this.gear === 0 ? 0 : this.press);
  }

  /** rad/s of the wheels, + forwards: the mean of both sides. */
  get rolls() {
    const speeds = this.sides.map((l, k) => this.train.links[l].u * (this.signs[k] ?? 1));
    return speeds.reduce((s, w) => s + w, 0) / speeds.length;
  }

  step(dt, orders) {
    if (this.auto) this.drives(clamp(orders.go, -1, 1), dt);
    else this.follows(orders, dt);
  }

  /** By hand: foot and stick go where they are told. A gear only goes in with the clutch down. */
  follows({ go, clutch, gear }, dt) {
    this.pedal = clamp(abs(go), 0, 1);
    this.close(clamp(clutch ?? 0, 0, 1), dt);
    if (gear === undefined || gear === this.gear) { this.busy = 0; return; }
    const want = clamp(Math.round(gear), -1, this.ratios.length);
    if (want === this.gear || this.press > 0.25) return;
    this.busy += dt;
    if (this.busy < 0.15) return;
    this.busy = 0;
    this.put(want);
  }

  drives(go, dt) {
    const { engine, coupling } = this;
    const n = engine.rpm;
    const { idle, top } = engine;
    const way = abs(go) < 0.03 ? 0 : sign(go);
    const heading = this.gear < 0 ? -1 : 1;
    const wheels = this.rolls;
    this.braking = way && wheels * way < -0.2 ? abs(go) : 0;                      // first it has to stand
    if (this.busy > 0) { this.shifting(dt); return; }
    const turns = way && way !== heading;
    if (turns && abs(wheels * this.ratios[0]) < 0.6 * idle * RPM) {
      this.pedal = 0;
      this.change(way < 0 ? -1 : 1, TURNS);
      return;
    }
    this.pedal = this.braking || turns ? 0 : abs(go);
    if (!engine.on) { this.close(0, dt); return; }
    const holds = !coupling.slipping && !coupling.open;
    // Shut until the engine nearly drops to its idle speed; before that it slips as much as the engine can take
    const rises = clamp((n - 1.4 * idle) / (2.1 * idle), 0, 1);
    this.close(holds && n > 1.2 * idle ? 1 : way && !turns && !this.braking ? rises : 0, dt);
    if (this.gear < 1) return;
    const up = top * (0.5 + 0.45 * this.pedal);
    const r = this.ratios;
    const at = wheels / RPM;                                                       // rpm of the wheels
    if (holds && n > up && this.gear < r.length && at * r[this.gear] > 1.6 * idle) this.change(this.gear + 1, SHIFTS);
    else if (this.gear > 1 && at * r[this.gear - 2] < 0.8 * up) this.change(this.gear - 1, SHIFTS);
  }

  change(gear, seconds) {
    this.next = gear;
    this.busy = this.takes = seconds;
  }

  shifting(dt) {
    this.busy -= dt;
    this.pedal = 0;
    this.close(0, dt);
    if (this.next !== null && this.busy < 0.45 * this.takes) {
      this.put(this.next);
      this.next = null;
    }
  }
}

// ---------------------------------------------------------------------------------------------- on a machine

const CHARS = 150;                 // mm from the flame of an engine without its exhaust
const FULL_TANK = 10;              // l a tank is given for a fight when nobody says otherwise

/** All engines of a machine with their tanks, radiators, starters, clutches and gearboxes, bound to its Power. */
export class Engines {
  constructor(power) {
    this.power = power;
    this.items = power.robot.items;
    this.units = [];
    this.starters = [];
    this.tanks = [];
    this.radiators = [];
    this.boxes = [];
    this.clutches = [];            // drives of type 'clutch': of a drum, a winch, a pump
    this.work = 0;                 // J the burning gave the cranks
    this.leaks = power.leaks;
    this.lines = linesOf(power.robot.circuit?.wires ?? []).filter((l) => l.of !== 'oil');
    for (const item of this.items) {
      const group = groupOf(item);
      if (group === 'engine') this.addEngine(item);
      else if (group === 'starter') this.addStarter(item, 'leads');
      else if (group === 'fuel') this.addTank(item);
      else if (group === 'radiator') this.addRadiator(item);
    }
  }

  static wanted(robot) { return robot.items.some((i) => ['engine', 'fuel', 'radiator', 'starter'].includes(groupOf(i))) || robot.drives.some((d) => ['clutch', 'gearbox'].includes(d.type)); }

  addEngine(item) {
    const { train } = this.power;
    const engine = new Engine(item.spec, { kg: above(item.mass, 100), wear: item.spec.wear });
    const node = train.addRotor(item.index, { inertia: engine.inertia, dry: engine.drag });
    node.first = engine.idle * RPM;                                               // it is running when the lid closes
    const signal = Object.keys(item.ports ?? {}).find((p) => /throttle|signal/.test(p));
    this.units.push({
      item: item.index, id: item.id, engine, node, signal: signal ? this.power.pad(item.index, signal, 's') : null, needsLead: !!signal, radio: null,
      rail: 0, pedal: 0, want: false, off: false, rest: 0, tries: 0, boxes: [], starters: [], steams: false, steamFor: 0, tanks: [], waterCut: 0, told: new Set(),
      pipe: this.pipeOf(item.index), scorch: new Map(), auto: !this.power.robot.drives.some((d) => d.from === item.index && d.auto === false),
    });
    if (item.ports?.start) this.addStarter(item, 'start');
  }

  /** Its exhaust, and where that begins: on the manifold. */
  pipeOf(k) {
    const pipes = this.items.filter((i) => groupOf(i) === 'exhaust').map((i) => i.index);
    const joint = (this.power.robot.joints ?? []).find((j) => (j.a === k && pipes.includes(j.b)) || (j.b === k && pipes.includes(j.a)));
    return joint ? { item: joint.a === k ? joint.b : joint.a, at: joint.at ?? this.items[k].com } : null;
  }

  /** Without its pipe the flame comes out at the manifold: 800 C that go through hoses and cables near it within seconds. */
  burnNear(u, dt) {
    const { pipe, engine } = u;
    if (!pipe || !(this.power.off[pipe.item] || this.power.dead[pipe.item]) || !engine.on) return;
    if (!u.toldPipe) {
      u.toldPipe = true;
      this.power.emit({ e: 'note', item: u.id, index: u.item, say: `${u.id} blows its flame out at the manifold: ${this.items[pipe.item].id} is gone` });
    }
    for (const w of this.power.wires) {
      if (!w.ok || !w.wire.path?.length) continue;
      const near = Math.min(...w.wire.path.map((p) => Math.hypot(p[0] - pipe.at[0], p[1] - pipe.at[1], p[2] - pipe.at[2])));
      if (near > CHARS) continue;
      const burnt = (u.scorch.get(w) ?? 0) + (dt * (0.3 + 0.7 * clamp(engine.air, 0, 1))) / (5 + (15 * near) / CHARS);
      u.scorch.set(w, burnt);
      if (burnt < 1) continue;
      const at = w.wire.path.reduce((best, p) => (Math.hypot(p[0] - pipe.at[0], p[1] - pipe.at[1], p[2] - pipe.at[2]) < near + 1e-6 ? p : best), w.wire.path[0]);
      this.power.openWire(w, 'cut', at, `${w.id} burnt through: it lies ${Math.round(near)} mm from the open exhaust of ${u.id}`);
    }
  }

  addStarter(item, port) {
    const { power } = this;
    const [plus, minus] = ['+', '-'].map((n) => power.pad(item.index, port, n));
    const volts = above(item.spec.volts, 12);
    const amps = above(item.spec.amps, 400);
    const R = (0.92 * volts) / amps;
    const node = power.train.addRotor(item.index, { inertia: 0.03, eff: 0.85, dry: 2, ratio: 12 });
    // 330 rpm at the crank without a load, through pinion and ring
    this.starters.push({ item: item.index, own: port === 'start', node, plus, minus, part: power.part(plus, minus), R, k: (0.92 * volts) / (330 * RPM), volts, I: 0, on: false, unit: null, J: 0, J0: 60000 });
  }

  addTank(item) {
    const holds = above(item.spec.litres, 20);
    const litres = min(holds, above(item.spec.filled, FULL_TANK));
    this.tanks.push({ item: item.index, id: item.id, litres, full: litres, hole: 0, dense: DENSE[item.spec.fuel] ?? DENSE.petrol });
  }

  addRadiator(item) {
    const { power } = this;
    let fan = null;
    if (item.ports?.fan) {
      const [a, b] = ['+', '-'].map((n) => power.pad(item.index, 'fan', n));
      fan = { a, b, volts: above(item.spec.volts, 12) };
      power.loads.push({ item: item.index, part: power.part(a, b, above(item.spec.watts, 90) / fan.volts ** 2) });
    }
    this.radiators.push({ item: item.index, id: item.id, W: (above(item.spec.kW, 40) * 1000 * (1 - 0.2 * above(item.spec.wear, 0))) / 60, hole: 0, fan });
  }

  /** The couplings are there: finds clutches and gearboxes, and what belongs to which engine. */
  join() {
    const { power } = this;
    const { train, robot } = power;
    for (const drive of robot.drives) {
      const c = train.couplings.find((x) => x.drive === drive.index);
      if (!c || c.order === null) continue;
      const plate = this.items[drive.clutch ?? drive.use];
      const linings = new Linings(above(plate?.spec?.kg, above(plate?.mass, 1)), plate?.spec?.wear);
      if (drive.type === 'gearbox') {
        const unit = this.units.find((u) => u.item === drive.from);
        if (!unit) continue;
        const box = new Box(drive, c, train, unit.engine, linings);
        box.clutch = drive.clutch ?? -1;
        unit.boxes.push(box);
        this.boxes.push(box);
      } else {
        const port = Object.keys(plate?.ports ?? {}).find((p) => /signal|coil/.test(p));
        this.clutches.push({
          id: drive.id, drive: drive.index, item: plate?.index ?? -1, coupling: c, linings, press: 0, closed: drive.start === 'closed',
          signal: port ? power.pad(plate.index, port, 's') : null, needsLead: !!port, radio: null, link: robot.links[drive.to]?.id, lag: above(plate?.spec?.ms, 30) / 1000,
        });
      }
    }
    for (const s of this.starters) {
      s.unit = this.units.find((u) => u.item === s.item) ?? this.nearestEngine(s.item);
      if (!s.unit) continue;
      s.unit.starters.push(s);
      s.coupling = train.tie(`${this.items[s.item].id}`, s.node, s.unit.node, 1);
      train.close(s.coupling, 0);
    }
    for (const u of this.units) u.rail = u.engine.diesel ? 0.015 : 0.006;
    this.look();
    for (const u of this.units) for (const t of u.tanks) t.dense = u.engine.diesel ? DENSE.diesel : DENSE.petrol;      // filled with what its engine burns
  }

  /** A starter turns the engine it is bolted to. */
  nearestEngine(k) {
    const { joints = [] } = this.power.robot;
    const joined = this.units.find((u) => joints.some((j) => (j.a === k && j.b === u.item) || (j.b === k && j.a === u.item)));
    return joined ?? (joints.length ? null : this.units[0]) ?? null;
  }

  listeners() { return [...this.units, ...this.clutches].filter((x) => x.signal); }

  // ------------------------------------------------------------------------------------- hoses

  whole(line) { return this.power.wires[line.index]?.ok !== false; }

  here(k) { return !this.power.off[k]; }

  /** What every engine is connected to now. Runs again whenever a hose is cut or a part comes off. */
  look() {
    const whole = (line) => this.whole(line);
    for (const u of this.units) {
      const { engine, item } = u;
      const from = (port) => follow(this.items, this.lines, { item, port }, whole).map((e) => e);
      u.tanks = from('fuel').map((e) => this.tanks.find((t) => t.item === e.item)).filter((t) => t && this.here(t.item));
      const out = from('water_out');
      const back = from('water_in');
      u.radiators = this.radiators.filter((r) => this.here(r.item) && !this.power.dead[r.item] && out.some((a) => a.item === r.item && back.some((b) => b.item === r.item && b.port !== a.port)));
      const touches = this.radiators.filter((r) => [...out, ...back].some((e) => e.item === r.item));
      const cut = this.lines.filter((l) => l.of === 'water' && !whole(l) && this.power.wires[l.index]?.was && [l.a.item, l.b.item].some((k) => k === item || touches.some((r) => r.item === k)));
      u.waterCut = cut.reduce((sum, l) => sum + bore(l.wire), 0);
      u.leaking = touches;
      engine.holes.water = (u.block ?? 0) + u.waterCut + touches.reduce((sum, r) => sum + r.hole, 0);
      u.wired = this.lines.some((l) => l.of === 'water' && [l.a.item, l.b.item].includes(item));
    }
  }

  cut(w, at, dir) {
    const line = this.lines.find((l) => l.index === w.index);
    if (!line) return false;
    w.was = true;
    this.leaks.ofHose(w, line.of, at, dir, [line.a.item, line.b.item]);
    this.look();
    return true;
  }

  /** A hole of mm2 in a part. True when something runs out of it. */
  holed(k, { mm2, at, dir }) {
    const item = this.items[k];
    const group = groupOf(item);
    const note = (of) => !!this.leaks.ofItem(item, of, { mm2, at, dir });
    if (group === 'radiator') {
      this.radiators.find((r) => r.item === k).hole += mm2;
      this.look();
      return note('water');
    }
    if (group === 'fuel') {
      this.tanks.find((t) => t.item === k).hole += mm2;
      return note('fuel');
    }
    if (group !== 'engine') return false;
    const u = this.units.find((x) => x.item === k);
    const [lo, hi] = [item.min?.[2] ?? 0, item.max?.[2] ?? 1];
    if (at && at[2] < lo + 0.3 * (hi - lo)) {                                        // the sump
      u.engine.holes.oil += mm2;
      return note('oil');
    }
    u.block = (u.block ?? 0) + mm2;
    this.look();
    return note('water');
  }

  // ------------------------------------------------------------------------------------- one step

  listen(dt, orders) {
    const set = orders?.set ?? {};
    for (const u of this.units) {
      const hears = !u.needsLead || u.radio?.alive;
      const own = hears && typeof set[u.id] === 'number' ? clamp(set[u.id], 0, 1) : 0;
      u.pedal = own;
      for (const box of u.boxes) {
        box.step(dt, hears ? this.wishes(box, orders) : { go: 0 });
        u.pedal = max(u.pedal, box.pedal);
      }
      if (hears && orders?.fire?.has(u.id)) { u.want = true; u.off = false; u.tries = 0; }
      if (hears && orders?.retract?.has(u.id)) this.switchOff(u);
      this.turnOver(u, dt);
    }
    for (const c of this.clutches) this.runClutch(c, dt, orders);
  }

  /** What the program wants of a gearbox: by its name, or as wheels are driven everywhere else, each side by itself. */
  wishes(box, orders) {
    const set = orders?.set ?? {};
    const { id, sides, signs } = box;
    box.turn = [0, 0];
    if (typeof set[id] === 'number') return { go: set[id], clutch: set[`${id}.clutch`], gear: set[`${id}.gear`] };
    const wheels = sides.map((l, k) => clamp(set[this.power.robot.links[l].id] ?? orders?.wheels?.[l] ?? 0, -1, 1) * (signs[k] ?? 1));
    if (wheels.length < 2) return { go: wheels[0], clutch: 1, gear: undefined };
    // Steering with one brake: the differential sends the drive to the other wheel
    const [a, b] = wheels;
    const most = max(abs(a), abs(b));
    // One forwards, one back: it can't turn on the spot, so it goes on the way it is going and holds the other wheel
    const way = abs(a + b) > 0.2 * most ? sign(a + b) : box.gear < 0 ? -1 : 1;
    const slow = most > 0.05 ? clamp(abs(a - b) / 2, 0, 1) : 0;
    if (slow > 0.02) box.turn = way * a < way * b ? [slow, 0] : [0, slow];
    return { go: way * most, clutch: most > 0.03 ? 1 : 0 };
  }

  runClutch(c, dt, orders) {
    const { power } = this;
    const hears = c.needsLead ? c.radio?.alive : power.receivers.some((r) => r.alive);
    const set = orders?.set ?? {};
    const told = set[`${c.id}.clutch`] ?? set[c.id] ?? (typeof set[c.link] === 'number' ? abs(set[c.link]) : undefined);
    let want = typeof told === 'number' ? clamp(told, 0, 1) : c.closed ? 1 : 0;
    if (orders?.fire?.has(c.id)) want = 1;
    const coil = power.coils.get(c.item);
    if (!hears || power.dead[c.item] || power.off[c.item]) want = c.closed && !coil ? 1 : 0;
    if (coil && !power.feedCoil(coil, want > 0)) want = 0;                         // no current, no pull
    c.press += clamp(want - c.press, -dt / c.lag, dt / c.lag);
    power.train.close(c.coupling, c.press);
  }

  switchOff(u) {
    if (!u.engine.on) return;
    u.want = false;
    u.off = true;
    u.engine.stop();
    this.power.emit({ e: 'stall', item: u.id, index: u.item, why: 'off', say: `${u.id} was switched off` });
  }

  canRun(u) {
    return !this.power.dead[u.item] && this.here(u.item) && u.engine.health > 0 && u.rail > 0;
  }

  /** The starter: a few seconds at a time, by order, or by itself a second after it stalled. */
  turnOver(u, dt) {
    const { engine } = u;
    const turning = u.starters.some((s) => s.on);
    if (engine.on || !this.canRun(u)) {
      for (const s of u.starters) this.engage(s, false);
      u.rest = 1;
      if (engine.on) u.tries = 0;
      return;
    }
    if (u.auto && !u.off) u.want = true;
    if (!u.want) return;
    if (!turning) {
      u.rest -= dt;
      if (u.rest > 0 || u.tries > 5 || u.boxes.some((b) => b.press > 0.05)) return;
      u.tries++;
      u.for = 0;
      for (const s of u.starters) if (!this.power.dead[s.item] && this.here(s.item)) this.engage(s, true);
    } else if ((u.for += dt) > 4) {
      for (const s of u.starters) this.engage(s, false);
      u.rest = 1.5;
    }
  }

  engage(s, on) {
    if (s.on === on) return;
    s.on = on;
    if (on) s.node.pred = this.units.find((u) => u === s.unit).node.pred;           // the pinion is thrown in
    this.power.train.close(s.coupling, on ? 1 : 0);
  }

  /** Before the circuit is solved: what the engines give, and what the starters look like to the battery. */
  before(dt) {
    for (const u of this.units) {
      const { engine, node } = u;
      const dead = this.power.dead[u.item] || !this.here(u.item);
      if (dead) this.lose(u);
      engine.fed = this.draw(u, dt);
      engine.cools = u.radiators.reduce((sum, r) => sum + r.W * (this.blows(r) ? 1 : 0.45), 0);
      const ran = engine.on;
      const rpm = node.pred / RPM;
      if (engine.crank(rpm, dt)) this.power.emit({ e: 'start', item: u.id, index: u.item, say: `${u.id} started` });
      engine.run(rpm, u.pedal, dt);
      if (ran && !engine.on && !u.off) this.tellStall(u, rpm);
      node.em = engine.em;
      node.coul = engine.drag;
      node.urge = engine.em;
    }
    for (const s of this.starters) {
      const { branch } = s.part;
      if (!branch) continue;
      if (!s.on || this.power.dead[s.item]) { branch.g = 1e-9; branch.e = 0; continue; }
      const { node } = s;
      const g = node.g;
      const D = s.k * s.k * node.s * node.s * g.gain * 0.85;
      s.E = s.k * node.s * (g.free + g.gain * (g.pull - node.s * node.em));
      s.D = D;
      branch.g = 1 / (s.R + D);
      branch.e = s.E;
    }
  }

  /** After it: the current a starter really got. */
  after(dt) {
    for (const u of this.units) this.work += u.node.em * u.node.pred * dt;
    for (const s of this.starters) {
      s.I = s.on && s.part.branch ? s.part.branch.i : 0;
      s.node.em = 0.85 * s.k * s.I;
      s.J = max(0, s.J + (s.I * s.I * s.R - s.J / 60) * dt);
      this.power.books.motors += (s.I * s.I * s.R + 0.15 * s.k * s.I * s.node.pred) * dt;
      if (s.J > s.J0) this.power.fail(s.item, 'burnt out', `${this.items[s.item].id} burnt out: it is made to turn the engine for seconds, not to go on for a minute`);
    }
    for (const box of this.boxes) this.rub(box, box.coupling, box.linings, dt);
    for (const c of this.clutches) this.rub(c, c.coupling, c.linings, dt);
  }

  rub(x, c, linings, dt) {
    if ((c.gone && x.burnt) || (!c.J && linings.skin < 30)) return;
    const was = c.grip;
    c.grip = x.broken ? 0 : linings.take(c.J, dt);
    c.J = 0;
    if (x.broken) {
      if (x.burnt) return;
      x.burnt = true;
      this.power.emit({ e: 'clutch', id: x.id, why: 'broken', say: `${x.id}: the clutch is ${x.broken}, and nothing joins ${x.link ? `${x.link} to what turns it` : 'the engine to it'} any more` });
      this.partFor(x);
    } else if (linings.burnt && !x.burnt) {
      x.burnt = true;
      this.power.emit({ e: 'clutch', id: x.id, why: 'burnt', say: `${x.id}: the clutch burnt out, ${round(linings.skin)} C on its linings. It passes ${x.link ? 'nothing on any more' : 'next to nothing on'}` });
      this.partFor(x);
    } else if (c.grip < 0.9 * linings.best && was > c.grip && !x.fades) {
      x.fades = true;
      this.power.emit({ e: 'clutch', id: x.id, why: 'slips', say: `${x.id}: the clutch slips and stinks, ${round(linings.skin)} C on its linings` });
    } else if (linings.skin < 200) x.fades = false;
  }

  /** A clutch of its own that has had it joins its two shafts never again: for everybody who asks, its drive is gone. */
  partFor(x) { if (x.link) this.power.train.breakDrive(x.drive); }

  blows({ item, fan }) { return !fan || (!this.power.dead[item] && this.power.volts(fan.a, fan.b) > 0.5 * fan.volts); }

  /** Fuel out of the tank through the line. What stands in the rail lasts a moment longer. */
  draw(u, dt) {
    const { engine } = u;
    const dense = engine.diesel ? DENSE.diesel : DENSE.petrol;
    const most = engine.diesel ? 0.015 : 0.006;
    u.rail -= (engine.burnt - (u.billed ?? 0)) / dense;
    u.billed = engine.burnt;
    const tank = u.tanks.find((t) => t.litres > 0);
    if (!tank) u.rail -= (engine.diesel ? 0.005 : 0.003) * this.power.dt;          // the pressure in the line goes, and with it what stood in it
    if (tank && u.rail < most) {
      const sip = min(most - u.rail, tank.litres);
      tank.litres -= sip;
      u.rail += sip;
    }
    u.rail = max(0, u.rail);
    return u.rail > 0;
  }

  tellStall(u, rpm) {
    const { engine } = u;
    const why = u.lost ?? (engine.health <= 0 ? 'seized' : u.rail <= 0 ? 'no fuel' : 'too slow');
    const say = {
      gone: `${u.id} died: it was torn out`,
      broken: `${u.id} died: it is smashed`,
      seized: `${u.id} seized at ${round(engine.T)} C: ${engine.sump < 0.15 ? 'no oil left in it' : 'no water left to cool it'}`,
      'no fuel': `${u.id} died: no fuel reaches it any more`,
      'too slow': `${u.id} stalled: something held it below ${round(0.42 * engine.idle)} rpm`,
    }[why];
    this.power.emit({ e: 'stall', item: u.id, index: u.item, why, rpm: Math.round(rpm), say });
  }

  // ------------------------------------------------------------------------------------- slower things

  /** Leaks, steam: 60 times a second is enough. */
  look60(dt) {
    for (const t of this.tanks) if (t.hole > 0) t.litres -= this.leaks.spill(`i${t.item}fuel`, min(t.litres, leak(t.hole, 0.015 * (0.2 + t.litres / t.full), t.dense) * dt));
    for (const u of this.units) {
      const { engine } = u;
      const lost = min(engine.water, leak(engine.holes.water, 1) * dt);
      if (engine.holes.water > 0 && engine.water > 0) {
        for (const [key, l] of this.leaks.list) if (l.of === 'water' && (l.ends.includes(u.item) || l.ends.some((k) => u.leaking.some((r) => r.item === k)))) this.leaks.spill(key, (lost * l.mm2) / engine.holes.water);
      }
      if (engine.holes.oil > 0) this.leaks.spill(`i${u.item}oil`, engine.sump > 0 ? leak(engine.holes.oil, 0.04) * dt : 0);
      this.steam(u, dt);
      this.fuelOut(u, dt);
      this.burnNear(u, dt);
    }
  }

  /** The pump in the tank goes on pushing petrol out of a torn line until it is told that the engine stands: two seconds. */
  fuelOut(u, dt) {
    u.quiet = u.engine.on || u.starters.some((s) => s.on) ? 0 : (u.quiet ?? 0) + dt;
    if (u.off || u.quiet > 2) return;
    for (const line of this.lines) {
      if (line.of !== 'fuel' || this.whole(line)) continue;
      const tank = this.tanks.find((t) => [line.a.item, line.b.item].includes(t.item) && this.here(t.item));
      if (!tank || !this.leaks.list.has(`w${line.index}`)) continue;
      tank.litres -= this.leaks.spill(`w${line.index}`, min(tank.litres, 0.03 * dt));
    }
  }

  steam(u, dt) {
    const { engine } = u;
    const boils = engine.water > 0.05 && ((engine.T > 98 && engine.holes.water > 0) || engine.T > 120);
    u.steamFor = boils === u.steams ? 0 : u.steamFor + dt;
    if (u.steamFor < 0.8) return;
    u.steams = boils;
    u.steamFor = 0;
    const say = boils ? `${u.id} is boiling: ${Math.round(engine.T)} C, ${engine.water.toFixed(1)} l of water left` : `${u.id} has stopped steaming`;
    this.power.emit({ e: 'steam', item: u.id, index: u.item, on: boils, say });
  }

  // ------------------------------------------------------------------------------------- what others ask

  lose(u) {
    if (u.engine.health > 0) u.lost = this.here(u.item) ? 'broken' : 'gone';
    u.engine.health = 0;
  }

  stopItem(k) {
    const u = this.units.find((x) => x.item === k);
    if (u) { this.lose(u); return true; }
    const s = this.starters.find((x) => x.item === k);
    if (s) { this.engage(s, false); return true; }
    for (const drive of this.power.robot.drives) if (drive.box === k) this.power.train.breakDrive(drive.index, 'teeth stripped', `${drive.id}: ${this.items[k].id} is broken, its gears turn nothing any more`);
    const box = this.boxes.find((b) => b.clutch === k);
    if (box) { box.broken = this.here(k) ? 'smashed' : 'torn out'; box.linings.burnt = true; box.linings.skin = max(box.linings.skin, 31); return true; }
    const tank = this.tanks.find((t) => t.item === k);
    if (tank) { if (this.here(k)) this.holed(k, { mm2: 600 }); this.look(); return true; }
    const r = this.radiators.find((x) => x.item === k);
    if (r) { if (this.here(k)) this.holed(k, { mm2: 400 }); this.look(); return true; }
    for (const c of this.clutches) if (c.item === k && !c.broken) { c.broken = this.here(k) ? 'smashed' : 'torn out'; c.linings.skin = max(c.linings.skin, 31); }
    return this.clutches.some((c) => c.item === k);
  }

  /** Can this engine still turn something: it runs, or it could be started. */
  lives(u) {
    if (!this.canRun(u)) return false;
    if (u.engine.on) return true;
    return !u.off && u.starters.some((s) => !this.power.dead[s.item] && this.here(s.item) && this.power.volts(s.plus, s.minus) > 0.5 * s.volts) && u.tries < 6;
  }

  /** What doesn't run and why, in words: [{ link, item, say }]. */
  faults() {
    const out = [];
    for (const u of this.units) {
      const links = u.boxes.flatMap((b) => b.sides).map((l) => this.power.robot.links[l].id);
      const link = links[0] ?? u.id;
      const starter = u.starters[0];
      const why = !this.here(u.item) ? 'came off' : this.power.dead[u.item] || u.engine.health <= 0 ? 'is stuck for good'
        : u.engine.on || u.off ? null
          : !(u.rail > 0) ? (u.tanks.length ? 'has no fuel left' : 'gets no fuel, no whole hose leads to a tank')
            : !starter || !this.here(starter.item) ? 'stands still, and no starter turns it'
              : this.power.dead[starter.item] ? `stands still, and ${this.items[starter.item].id} is burnt out`
                : !this.lives(u) ? `stands still, and ${this.items[starter.item].id} gets ${this.power.volts(starter.plus, starter.minus).toFixed(1)} V` : u.auto ? 'stands still' : `stands still until fire('${u.id}') turns its starter`;
      if (why) out.push({ link, item: u.id, say: `${link}: ${u.id} ${why}` });
      for (const b of u.boxes) if (b.linings.burnt) out.push({ link, item: u.id, say: `${link}: the clutch of ${b.id} is ${b.broken ?? 'burnt out'}` });
    }
    for (const c of this.clutches) {
      const coil = this.power.coils.get(c.item);
      const why = c.broken ?? (c.linings.burnt ? 'burnt out' : coil && !(this.power.volts(coil.plus, coil.minus) > coil.minV) ? 'without current' : c.needsLead && !c.radio ? 'without a signal' : null);
      if (why) out.push({ link: c.link, item: this.items[c.item]?.id, say: `${c.link}: its clutch ${this.items[c.item]?.id ?? c.id} is ${why}` });
    }
    return out;
  }

  senses() {
    const out = {};
    for (const u of this.units) out[u.id] = { rpm: Math.round(max(0, u.engine.rpm)), C: Math.round(u.engine.T), on: u.engine.on, gear: u.boxes[0]?.busy > 0 ? 0 : u.boxes[0]?.gear ?? 0 };
    return out;
  }

  /** What a program reads off its clutches (me.clutches). slips: rpm between its two halves. */
  slips() {
    return Object.fromEntries(this.clutches.map((c) => {
      const { a, b, r } = c.coupling;
      return [c.id, { shut: Math.round(100 * c.press) / 100, slips: Math.round(abs(a.pred - b.pred * r) / RPM), C: Math.round(c.linings.skin), ok: !c.broken && !c.linings.burnt }];
    }));
  }

  get fuel() { return this.tanks.reduce((sum, t) => sum + (this.here(t.item) ? t.litres : 0), 0); }

  gauges() {
    return this.units.map((u) => ({
      item: u.id, rpm: Math.round(max(0, u.engine.rpm)), load: Math.round(100 * clamp(u.engine.air, 0, 1)) / 100, C: Math.round(u.engine.T), on: u.engine.on, gear: u.boxes[0]?.gear ?? null,
    }));
  }
}

