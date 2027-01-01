// What turns what: rotors, belts, chains, gears, hubs, worms, racks, winches, latches, axles and bearings,
// springs and gas. No physics engine in here: speeds of the links come in, torques on the links go out.
//
// How it works. Every link and every motor rotor is a Node with an inertia and a speed. A Coupling (belt, gear
// pair, hub …) ties two nodes at a fixed ratio for as long as it holds. Nodes that are tied together move as one
// Group, so a rotor of 0.0001 kg m² on a disc of 0.02 can't rattle against it however large the step is. When a
// coupling has to carry more than it can, a belt or a hub slips (the group splits and friction drags the halves
// back together) and a chain or a gear breaks.
//
// The speed at the end of the step is what all forces are worked out for (implicit), including the loads we can't
// see: contact, gravity and springs in the engine show up as the difference between the speed we expected of a link
// and the speed it came back with.
//
// SI units. For links that slide, read N for N m, m/s for rad/s, kg for kg m².

const TINY = 1e-9;
const AIR = 1.2;                    // kg/m3
const { abs, min, max, sign, hypot, PI } = Math;

export const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const finite = (x, other) => (Number.isFinite(x) ? x : other);
const above = (x, other) => (x > 0 ? x : other);          // null, NaN and 0 all mean "not given"

/** Moment of inertia about unit vector `axis` of a 3x3 given flat or as rows. */
export function inertiaAbout(axis, m) {
  if (!m) return 0;
  const f = Array.isArray(m[0]) ? m.flat() : m;
  const [x, y, z] = axis;
  return x * (f[0] * x + f[1] * y + f[2] * z) + y * (f[3] * x + f[4] * y + f[5] * z) + z * (f[6] * x + f[7] * y + f[8] * z);
}

// ---------------------------------------------------------------------------------------------- pieces

class Node {
  constructor(link, M) {
    this.link = link;               // link index, −1 for a rotor
    this.M = M;                     // its own inertia
    this.lent = 0;                  // inertia of motors and gears the caller adds to this link
    this.u = 0;                     // speed now
    this.pred = 0;                  // speed we expected it to have now
    this.told = 0;                  // torque we gave it last step
    this.raw = 0;                   // load it met last step
    this.ext = 0;                   // load we expect it to meet in this step
    this.coul = 0;                  // dry friction, N m
    this.brake = 0;                 // the same from a brake that is on, N m
    this.braked = 0;                // J that went into it in this step
    this.baseCoul = 0;              // the same when new
    this.phi = 0;                   // friction of its own gearbox per N m delivered
    this.visc = 0;                  // N m per rad/s
    this.air = 0;                   // N m per (rad/s)²
    this.load = 0;                  // other torque we apply (torsion springs, slipping couplings)
    this.em = 0;                    // torque of the motor
    this.kt = 0;                    // N m per A
    this.urge = 0;                  // N m its motor would give standing still, as it is driven now
    this.via = null;                // coupling towards the root of its train
    this.strong = Infinity;         // N m its own gearbox stands
    this.spinShare = 1;             // angular momentum it hands the chassis, 1/gearbox ratio
    this.item = -1;
    this.first = undefined;         // speed it starts the fight with, when that is not the one of its link
    this.rigid = false;             // lends the inertia of its rotor to the caller
    this.limb = false;              // and is a joint: what stands in its way stands in the way of the rotor too
    this.hope = 0;                  // by how much it was to get faster in the last step
    this.owed = 0;                  // N m s that its rotor did not take, so that the piece it stands on has them to come
    this.bed = 0;                   // inertia of that piece by itself about the axis of the joint
    this.keeps = false;             // a hinge on a servo that keeps an angle by itself
    this.yoked = false;             // reckoned together with the others of its kind (mech/yoke.js)
    this.dv = 0;                    // how much faster it is to turn at the end of this step
    this.due = 0;                   // N m of the last step that its rotor has not been charged with yet
    this.hold = 0;                  // N m a latch holds it with
    this.rest = 0;                  // where the latch holds it
    this.s = 1;                     // its speed over the speed of its group
    this.g = null;
    this.p = 0;                     // momentum it brings into the step
    this.need = 0;                  // torque its couplings have to supply
    this.tied = 1;                  // how much of its inertia a blow on the crank meets: less than all behind a clutch
    this.past = false;              // on the far side of the clutch we look at, seen from the root of the train
    this.far = false;               // the same, seen from a certain link
    this.clutched = false;          // there is a clutch in its train
    this.mesh = 0;                  // friction of loaded meshes acting on it
    this.diff = null;               // it is the cage of this differential
    this.side = null;               // it is one of the two shafts of this differential
  }
}

class Group {
  constructor() {
    this.I = 0;                     // inertia, seen at the group's reference node
    this.P = 0;                     // momentum
    this.A = 0;                     // inertia plus what drag adds over a step
    this.F = 0;                     // torque
    this.dry = 0;                   // dry friction
    this.bias = 0;                  // speed at which it comes to rest: 0 unless a latch is pulling it in
    this.v = 0;
    this.k = 0;                     // share of the dry friction in use, −1..1
    this.stuck = false;             // dry friction holds it
    this.gain = 0;                  // speed gained in a step per N m
    this.free = 0;                  // speed at the end of the step without the motors
    this.pull = 0;                  // sum of motor torques last step
    this.urge = 0;                  // sum of the torques the motors would give standing still
    this.span = 0;                  // sum of |torque per ampere|
    this.rigid = false;
  }

  clear() {
    this.I = this.P = this.A = this.F = this.dry = this.bias = this.pull = this.urge = this.span = 0;
    this.rigid = false;
  }
}

/** Speed at the end of a step of a group that starts with momentum p, and how much of its dry friction that takes. */
function settle(group, p, dt) {
  const grip = dt * group.dry;
  const push = p - group.A * group.bias;
  group.stuck = grip > 0 && abs(push) <= grip;
  if (group.stuck) {
    group.v = group.bias;
    group.k = push / grip;
  } else {
    group.k = sign(push);
    group.v = (p - group.k * grip) / group.A;
  }
}

/** Ties node a (the driver) to node b (the driven link): speed of a = ratio × speed of b. */
class Coupling {
  constructor(kind, a, b, r) {
    this.kind = kind;
    this.a = a;
    this.b = b;
    this.r = r;
    this.id = null;                 // id of the drive
    this.drive = -1;
    this.cap = Infinity;            // N m on b it holds before it slips
    this.whole = Infinity;          // the same when it was new
    this.kinetic = 0.8;             // what is left of that while slipping
    this.breaks = Infinity;         // N m on b at which it breaks
    this.how = null;
    this.phi = 0;                   // friction in the mesh per N m delivered: efficiency = 1 / (1 + phi). 1 and more locks itself
    this.fr = 0;                    // that friction now, N m on b
    this.T = 0;                     // torque it puts on b
    this.sent = 0;                  // the same after friction
    this.slipping = false;
    this.oneWay = false;            // a rope only pulls
    this.slack = 0;                 // rope paid out and not pulled tight
    this.strut = null;              // acts between two pins instead of on the axis: cap and breaks are then in N
    this.lever = 1;                 // N m on b per unit of cap and breaks
    this.gone = false;
    this.worn = 0;                  // 0..1, fatigue
    this.soft = 0;                  // s over which the tyre behind it spreads a load
    this.felt = 0;                  // N m that hub and gearbox feel of the load, after the tyre
    this.heat = 0;                  // J in a slipping belt
    this.takes = Infinity;          // J that ruin it
    this.slipFor = 0;               // s
    this.told = false;
    this.link = -1;                 // the link it drives: b.link, but of a differential the first of the two
    // A clutch or a gearbox with its clutch:
    this.order = null;              // 0..1, how hard it is pressed together
    this.open = false;              // apart: passes nothing on
    this.grip = 1;                  // what heat and wear have left of its linings
    this.J = 0;                     // J that went into the linings in this step
    this.kept = 0;                  // J one side gave in this step and the other did not get, by our reckoning
    this.geared = false;            // its teeth rub while its clutch slips, too
  }
}

/**
 * An open differential: the cage turns as fast as the two shafts on average and gives both the same torque, whatever
 * they do. A lifted wheel takes next to none, so the other one gets next to none. Solved as one node, the cage: for the
 * torque the cage passes on we know how fast each side ends up (it may be held by its brake or rub), and so what the
 * cage weighs in this step.
 */
class Differential {
  constructor(cage, sides, signs) {
    this.cage = cage;
    this.sides = sides;
    this.signs = signs;             // −1: the axis of this side is drawn the other way round
    this.torque = 0;                // on the cage, N m: half of it goes to each side
    this.way = [0, 0];              // which way each side turns at the end of the step, 0 = held
    this.v = [0, 0];
    this.A = 0;
    this.P = 0;
    cage.diff = this;
    for (const n of sides) n.side = this;
  }

  /** How a side ends the step with this torque on the cage. */
  end(k, dt) {
    const n = this.sides[k];
    const A = n.M + dt * (n.visc + n.air * abs(n.u));
    const push = n.M * n.u + dt * (n.ext + n.load + (this.signs[k] * this.torque) / 2);
    const grip = dt * (n.coul + n.mesh + n.brake);
    const held = abs(push) <= grip;
    return { A, way: held ? 0 : sign(push), v: held ? 0 : (push - sign(push) * grip) / A, grip, used: held && grip > 0 ? abs(push) / grip : 1 };
  }

  /** What the cage weighs and brings along as long as its sides turn the way they do with this torque. */
  weigh(dt) {
    let ease = 0;
    let own = 0;
    for (let k = 0; k < 2; k++) {
      const n = this.sides[k];
      const { A, way, grip } = this.end(k, dt);
      this.way[k] = way;
      if (!way) continue;
      ease += 0.25 / A;
      own += (this.signs[k] * 0.5 * (n.M * n.u + dt * (n.ext + n.load) - way * grip)) / A;
    }
    this.A = ease > 0 ? 1 / ease : 1e9;
    this.P = ease > 0 ? this.A * own : 0;
  }

  /** The torque that goes with this speed of the cage. True when both sides turn the way it was worked out for. */
  settle(v, dt, tries) {
    const next = (this.A * v - this.P) / dt;
    if (tries === 0) this.lo = -(this.hi = Infinity);
    if (next > this.torque) this.lo = this.torque;
    else this.hi = this.torque;
    const before = this.torque;
    this.torque = next;
    if (this.end(0, dt).way === this.way[0] && this.end(1, dt).way === this.way[1]) return true;
    if (!(next > this.lo && next < this.hi)) this.torque = Number.isFinite(this.lo + this.hi) ? (this.lo + this.hi) / 2 : before;
    return false;
  }

  /** The mean of both sides, rad/s. */
  get turns() {
    const [a, b] = this.sides;
    return (this.signs[0] * a.u + this.signs[1] * b.u) / 2;
  }
}

const SPRINGY = { belt: 0.002, chain: 0.0004, rope: 0.004 };       // s a blow is spread over by stretch
const STIFF = 0.00015;
const TREAD = 0.008;               // s a rubber or foam tyre takes to wind up before it passes on the full push of the floor

// ---------------------------------------------------------------------------------------------- geometry of rams

/** A ram, spring or rope between a pin on the parent and a pin on the moving link: its length and lever at angle q. */
export class Strut {
  constructor(drive, link) {
    const rel = sub(drive.tip, link.at);
    const along = dot(rel, link.axis);
    this.slide = link.type === 'slide';
    this.axis = link.axis;
    this.base = drive.base;
    this.tip = drive.tip;
    this.still = [0, 1, 2].map((k) => link.at[k] + link.axis[k] * along);
    this.arm = [0, 1, 2].map((k) => rel[k] - link.axis[k] * along);
    this.side = cross(link.axis, this.arm);
    this.at(0);
    this.rest = this.length;
  }

  /** Sets length (m) and lever: how much longer it gets per rad (or per m). */
  at(q) {
    const { base, tip, axis, arm, side, still } = this;
    let d;
    let move;
    if (this.slide) {
      d = [0, 1, 2].map((k) => tip[k] + axis[k] * q - base[k]);
      move = axis;
    } else {
      const c = Math.cos(q);
      const s = Math.sin(q);
      d = [0, 1, 2].map((k) => still[k] + arm[k] * c + side[k] * s - base[k]);
      move = [0, 1, 2].map((k) => side[k] * c - arm[k] * s);
    }
    this.length = hypot(d[0], d[1], d[2]) || TINY;
    this.lever = dot(d, move) / this.length;
    return this;
  }
}

// ---------------------------------------------------------------------------------------------- the drivetrain

export class Drivetrain {
  /** hooks: { emit(event), itemId(index), killItem(index, why, say), clock() } */
  constructor(robot, hooks) {
    this.robot = robot;
    this.hooks = hooks;
    this.count = robot.links.length;
    this.links = robot.links.map((link, l) => this.linkNode(link, l));
    this.rotors = [];
    this.couplings = [];
    this.springs = [];
    this.trains = [];
    this.broken = [];               // links whose axle has gone, for the caller to collect
    this.loose = new Uint8Array(this.count);
    this.bent = new Float64Array(this.count);        // mm the axle is bent
    this.toldBent = new Float64Array(this.count);    // mm the audience knows of
    this.torn = new Float64Array(this.count);        // 0..1, how far bending has cracked it
    this.pitted = new Float64Array(this.count);      // 0..1, 1 = the bearings have seized
    this.latches = [];
    this.brakes = [];
    this.diffs = [];
    this.dropped = [];              // drives that would close a loop of shafts: nothing can turn like that
    this.torque = new Float64Array(this.count);
    this.inertia = new Float64Array(this.count);
    this.react = new Float64Array(this.count);
    this.geared = new Uint8Array(this.count);        // 1: what is lent to this link turns against the chassis (Machine.gears)
    this.pins = [];
    this.heat = { friction: 0, slip: 0, air: 0 };     // J so far
    this.fresh = true;
    this.weigh();
  }

  linkNode(link, l) {
    const node = new Node(l, 1);
    node.item = link.axle?.shaft ?? -1;
    node.baseCoul = l === 0 ? 0 : above(link.axle?.frictionNm, 0);
    node.coul = node.baseCoul;
    node.air = link.type === 'spin' ? airDrag(link) : 0;
    return node;
  }

  /** For drives that are told an angle: by how much more a joint gives than what hangs on it says. Again when a rotor begins to turn with its joint or lets go of it. */
  loosen() {
    this.uneven = false;
    givesWay(this.robot.links, this.links.map((n) => (n.limb ? n.lent : 0))).forEach((loose, l) => { const n = this.links[l]; n.give = max(1, finite((n.M + (n.limb ? n.lent : 0)) * loose, 1)); });
  }

  /** Reads the inertias again. Called now and then by itself; call it when a link loses mass. */
  weigh() {
    const { links } = this.robot;
    for (const node of this.links) {
      const link = links[node.link];
      if (link.type === 'frame' || link.type === 'free') continue;
      const I = link.type === 'spin' && !link.real ? link.axisInertia : swingInertia(links, node.link);
      node.M = max(finite(I, 0), 1e-8);
      if (link.type === 'hinge') node.bed = ownInertia(links[link.parent], link.axis);
    }
    if (this.asked) this.loosen();
    for (const { cage, sides } of this.diffs) cage.M = sides[0].M + sides[1].M;
  }

  // ------------------------------------------------------------------------------------- putting it together

  /** A motor's rotor, in terms of its output shaft. eff is that of the gearbox built into it. */
  addRotor(item, { inertia, eff = 1, dry = 0, kt = 0, strong = Infinity, rated = 0, ratio = 1 }) {
    const node = new Node(-1, max(inertia, TINY));
    node.item = item;
    node.coul = node.baseCoul = dry;
    node.kt = kt;
    node.strong = strong;
    node.rated = rated;
    node.spinShare = 1 / max(1, ratio);
    node.phi = 1 / clamp(eff, 0.05, 1) - 1;
    this.rotors.push(node);
    return node;
  }

  /** Makes the couplings of all drives. rotorOf(itemIndex) → Node or undefined. */
  connect(rotorOf) {
    for (const drive of this.robot.drives) this.addDrive(drive, rotorOf);
    for (const c of this.couplings) this.soften(c);
    this.sort();
  }

  addDrive(drive, rotorOf) {
    const link = this.robot.links[drive.to];
    if (!link) return;
    if (drive.type === 'spring') this.addSpring(drive, link);
    else if (drive.type === 'latch') this.addLatch(drive, link);
    else if (drive.type === 'brake') this.addBrake(drive);
    else if (drive.type === 'ram' && !rotorOf(drive.from)) return;           // gas: Pneumatics does it
    else this.addCoupling(drive, link, rotorOf);
  }

  addCoupling(drive, link, rotorOf) {
    const b = drive.both ? this.addDifferential(drive) : drive.toItem >= 0 ? rotorOf(drive.toItem) : this.links[drive.to];
    if (!b) return;
    const motor = drive.from === null || drive.from === undefined ? null : rotorOf(drive.from);
    const a = motor ?? (drive.from === null || drive.from === undefined ? this.links[drive.fromLink] : null);
    if (!a || a === b) return;
    if (drive.works === false) return;
    const pinned = drive.base && drive.tip && (drive.type === 'ram' || drive.type === 'winch');
    const ratio = finite(drive.ratio, NaN);
    if (!pinned && !(abs(ratio) > 0)) return;
    const sense = drive.sense ?? (drive.type === 'gear' ? -1 : 1);
    const c = new Coupling(drive.type === 'winch' ? 'rope' : drive.type, a, b, pinned ? 1 : abs(ratio) * sense);
    c.id = drive.id;
    c.drive = drive.index;
    c.link = drive.to;
    c.cap = c.whole = above(drive.slipNm, Infinity);
    c.breaks = above(drive.breakNm, Infinity);
    c.how = drive.breaksHow ?? null;
    c.clutch = !!this.robot.items[drive.hub]?.spec?.slips;             // made to slip: it has no screws to chew, and holds the same again
    const eff = clamp(above(drive.eff, EFFICIENCY[drive.type] ?? 0.97), 0.05, 1) / (1 + (a.phi ?? 0));
    c.phi = 1 / eff - 1;
    if (drive.type === 'winch') {
      c.oneWay = true;
      c.cap = c.whole = min(c.cap, 0.7 * c.breaks);                  // the drum gives before the rope does
    }
    if (pinned) this.pinCoupling(c, drive, link);
    if (link.wheel && this.isSoft(link)) c.soft = TREAD;
    if (drive.type === 'clutch' || drive.type === 'gearbox') this.makeClutch(c, drive);
    if (drive.type === 'belt') c.takes = above(this.massOf(drive.loop), above(drive.loopMass, 0.03)) * 1500 * 130;     // rubber, 130 K hotter
    this.addPulley(a, drive);
    this.couplings.push(c);
  }

  /** Slips as long as it likes and holds the same again. Until somebody closes it, it passes nothing on. */
  makeClutch(c, drive) {
    c.clutch = true;
    c.soft = 0;
    c.kinetic = 0.95;
    c.geared = drive.type === 'gearbox';
    this.close(c, drive.start === 'closed' ? 1 : 0);
  }

  /** order 0..1: how hard the linings are pressed together. */
  close(c, order) {
    c.order = clamp(finite(order, 0), 0, 1);
    c.cap = c.order > 0 ? c.whole * c.order * c.grip : 0;
    c.open = c.cap <= 0;
  }

  /** A clutch between two rotors that no drive of the design stands for: a starter and its engine. */
  tie(id, a, b, ratio, whole = Infinity) {
    const c = new Coupling('clutch', a, b, ratio);
    c.id = id;
    c.link = 0;
    c.cap = c.whole = whole;
    this.makeClutch(c, { type: 'clutch' });
    this.couplings.push(c);
    this.sort();
    return c;
  }

  /** Another gear. whole: what the clutch holds, at the end of the drive with this ratio. */
  shift(c, ratio, whole) {
    c.r = ratio;
    c.whole = whole;
    this.close(c, c.order);
    for (const train of this.trains) if (train.couplings.includes(c)) train.regroup = true;
  }

  addDifferential(drive) {
    const sides = drive.both.map((l) => this.links[l]);
    const cage = new Node(-1, sides[0].M + sides[1].M);
    cage.item = drive.box ?? -1;
    this.rotors.push(cage);
    this.diffs.push(new Differential(cage, sides, drive.signs ?? [1, 1]));
    return cage;
  }

  /** A half shaft broke or its wheel is gone: that end spins without a load, and the other wheel gets nothing any more. */
  loseSide(l) {
    for (const d of this.diffs) {
      const k = d.sides.findIndex((n) => n.link === l);
      if (k < 0) continue;
      const stub = new Node(-1, 0.02);
      stub.u = d.sides[k].u;
      stub.coul = 1;
      stub.side = d;
      stub.stub = true;
      d.sides[k].side = null;
      d.sides[k] = stub;
      d.cage.M = d.sides[0].M + d.sides[1].M;
      this.dirty = true;
    }
  }

  /** Holds a link against what carries it. `closed`: a spring holds it and current lets go. */
  addBrake(drive) {
    if (drive.works === false) return;
    this.brakes.push({
      id: drive.id, drive: drive.index, item: drive.use ?? -1, node: this.links[drive.to], link: drive.to, whole: above(drive.slipNm, 0), closed: drive.start === 'closed',
      order: drive.start === 'closed' ? 1 : 0, share: 1, J: 0, gone: false,
    });
  }

  pressBrakes() {
    for (const b of this.brakes) b.node.brake = 0;
    for (const b of this.brakes) if (!b.gone && !b.held) b.node.brake += b.whole * clamp(b.order, 0, 1) * b.share;
  }

  isSoft(link) {
    const tyre = link.items.map((k) => this.robot.items[k]).find((i) => i?.kind === 'wheel');
    const stuff = this.robot.materials?.[tyre?.material];
    return (stuff?.contact ?? 0) >= 8;
  }

  /** What hub and gearbox feel of the torque in this step. A landing on spinning tyres winds up the rubber first. */
  carried(c, dt) {
    const T = abs(c.T);
    return c.soft ? c.felt + (T - c.felt) * min(1, dt / c.soft) : T;
  }

  /** Electric rams and winches with a rope to a pin: the ratio follows from where the pins are. */
  pinCoupling(c, drive, link) {
    c.strut = new Strut(drive, link);
    c.perMetre = drive.type === 'winch' ? -above(abs(drive.ratio), 100) : 1;      // winding in shortens the rope
  }

  massOf(loop) {
    return typeof loop === 'number' ? this.robot.items[loop]?.mass : 0;
  }

  /** The pulley or gear on the motor's shaft turns with the rotor. */
  addPulley(a, drive) {
    const wheel = typeof drive.driver === 'number' ? this.robot.items[drive.driver] : null;
    if (a.link >= 0 || !wheel || a.wheels?.has(drive.driver)) return;
    (a.wheels ??= new Set()).add(drive.driver);
    const own = inertiaAbout(this.robot.links[drive.to].axis, wheel.inertia);
    if (Number.isFinite(own) && own < 0.01) a.M += own;
  }

  /** Decides which links lend the caller the inertia of what turns with them (see SPEC section 8). */
  soften(c) {
    const link = this.robot.links[c.b.link];
    const through = c.a.link >= 0 ? this.robot.links[c.a.link] : null;
    const virtual = (l) => l && l.type === 'spin' && !l.real;
    // A crank that legs or rods hang on weighs next to nothing itself and is pushed about by the whole
    // machine. With the rotor on the far side of a guess, the two would rattle against each other.
    if (link?.type === 'spin' && link.real && c.kind !== 'belt' && c.kind !== 'rope') c.b.rigid = true;
    if (virtual(link) && (link.wheel || (c.kind !== 'belt' && c.kind !== 'rope'))) c.b.rigid = true;
    if (virtual(through) && through.wheel) c.a.rigid = true;
    if (virtual(through) && !through.wheel) c.a.rigid = false;          // a jackshaft: nothing touches it
    if (c.b.rigid && !link.wheel && this.couplings.some((o) => o.a === c.b)) c.b.rigid = false;
    // The leg a mech stands on: what hangs on its knee is either a shin or, with the foot on the floor, the whole machine. No guess
    // of that inertia fits both, and a rotor on the far side of a wrong one shook a knee with 80 N m until its teeth went.
    if (link?.type === 'hinge' && this.robot.items[c.a.item]?.spec?.torque) c.b.rigid = c.b.limb = true;
    else if (link?.type === 'hinge' && c.kind === 'servo') c.b.keeps = true;
  }

  addSpring(drive, link) {
    const spec = this.robot.items[drive.from]?.spec ?? {};
    const node = this.links[drive.to];
    if (drive.works === false) return;
    const torsion = drive.torsion ?? (spec.type === 'torsion' || !drive.base || !drive.tip);
    const spring = { id: drive.id, drive: drive.index, item: drive.from, node, torsion, gone: false, preload: finite(drive.preload, 0), damping: above(spec.damping, 0) };
    if (torsion) {
      spring.rate = above(spec.rate, 0);                                                      // N m per rad
      spring.max = above(spec.maxNm, Infinity);
    } else {
      spring.strut = new Strut(drive, link);
      spring.rate = above(spec.rate, 0) * 1000;                                              // N per m
      spring.free = above(drive.free, above(spec.free, above(spec.length, spring.strut.rest * 1000)) / 1000);
      spring.solid = above(spec.solid, 0) / 1000;
      spring.max = above(spec.maxN, Infinity);
      spring.pulls = drive.pulls ?? spec.type === 'extension';
      spring.pushes = !spring.pulls;
      spring.preload /= 1000;                                                                // mm it was squeezed or stretched
      spring.pin = { drive: drive.index, link: drive.to, force: 0 };
      this.pins.push(spring.pin);
    }
    this.springs.push(spring);
  }

  addLatch(drive, link) {
    const spec = this.robot.items[drive.from]?.spec ?? {};
    const node = this.links[drive.to];
    const arm = above(link.radius, 0.1);
    const newtons = above(drive.holdN, above(spec.holdN, 1500));
    node.hold = link.type === 'slide' ? newtons : above(spec.holdNm, newtons * arm);
    this.latches.push({ id: drive.id, item: drive.from, node, release: !!drive.release, hold: node.hold, open: false });
  }

  /** Splits everything into trains: sets of nodes joined by couplings that still exist. */
  sort() {
    this.sorted = (this.sorted ?? 0) + 1;
    this.trains = [];
    const seen = new Set();
    const nodes = [...this.links, ...this.rotors].filter((n) => !n.side);
    const alive = this.couplings.filter((c) => !c.gone);
    const drivers = new Set(alive.map((c) => c.a));
    // Start each train at a link that drives nothing else: the weapon or the wheel.
    nodes.sort((p, q) => (q.link >= 0) - (p.link >= 0) || drivers.has(p) - drivers.has(q));
    for (const root of nodes) {
      if (seen.has(root)) continue;
      const train = { nodes: [root], steps: [null], couplings: [], groups: [], moves: false, idle: false, regroup: true };
      seen.add(root);
      for (let i = 0; i < train.nodes.length; i++) {
        const from = train.nodes[i];
        for (const c of alive) {
          const next = c.a === from ? c.b : c.b === from ? c.a : null;
          if (!next || seen.has(next)) continue;
          seen.add(next);
          train.nodes.push(next);
          next.via = c;
          train.steps.push({ c, from });
          train.couplings.push(c);
        }
      }
      train.groups = train.nodes.map(() => new Group());
      train.moves = train.couplings.some((c) => c.strut);
      train.clutches = train.couplings.filter((c) => c.order !== null);
      for (const n of train.nodes) n.clutched = train.clutches.length > 0;
      train.diffs = train.nodes.filter((n) => n.diff).map((n) => n.diff);
      const only = train.nodes[0];
      train.frame = only.link >= 0 && ['frame', 'free'].includes(this.robot.links[only.link].type);
      if (!train.frame) this.trains.push(train);
      arrange(train);
    }
    for (const d of this.diffs) for (const n of d.sides) n.rigid = false;
    const used = new Set(this.trains.flatMap((train) => train.couplings));
    this.dropped = alive.filter((c) => !used.has(c)).map((c) => c.id);
  }

  // ------------------------------------------------------------------------------------- one step

  /** First half of a step: where everything would be at the end of it if no motor had current. */
  begin(dt, motion) {
    const { w, q } = motion;
    if (this.brakes.length) this.pressBrakes();
    if (this.fresh) this.start(w, q);
    if (this.yoke) this.feel(this.yoke, w, dt);
    if (this.uneven) this.loosen();
    for (let l = 1; l < this.count; l++) if (!this.links[l].yoked) this.observe(this.links[l], w[l], dt);
    for (const d of this.diffs) d.cage.pred = d.turns;
    this.bendStruts(q);
    this.pushSprings(dt, q);
    if (this.yoke) for (const n of this.yoke.nodes) n.load -= n.due;
    for (const train of this.trains) this.predict(train, dt, q);
  }

  start(w, q) {
    for (const node of this.links) {
      node.u = node.was = node.pred = finite(w[node.link], 0);
      node.rest = q ? finite(q[node.link], 0) : 0;
    }
    this.bendStruts(q);
    for (const d of this.diffs) d.cage.u = d.turns;
    for (const train of this.trains) {
      arrange(train);
      for (const node of train.nodes) if (node.link < 0) node.pred = node.first ?? node.s * train.nodes[0].u;
    }
    this.fresh = false;
  }

  /**
   * What did the link meet in the last step that we did not know of? A load that is there twice running and points the
   * same way is believed; a blow that lasts one step is not expected to repeat.
   */
  observe(node, w, dt) {
    const speed = finite(w, 0);
    const seen = ((node.M + node.lent) * (speed - node.was)) / dt - node.told;
    node.ext = seen * node.raw > 0 ? (abs(seen) < abs(node.raw) ? seen : node.raw) : 0;
    node.raw = seen;
    // The frame was only given what was left when the rotor had what it needs to get as fast as we thought. Held up by a stop,
    // a floor or the rest of the leg it got less of it: the frame has the difference to come, or the drive would turn the whole machine from outside.
    if (node.limb) node.owed += node.lent * (node.hope - (speed - node.was));
    node.was = speed;
    node.u = speed;
  }

  /** The hinges on servos of a walker: see mech/yoke.js. yoke: { nodes, L, d } or null. */
  bind(yoke) {
    for (const n of this.yoke?.nodes ?? []) { n.yoked = false; n.due = 0; }
    this.yoke = yoke;
    for (const n of yoke?.nodes ?? []) n.yoked = true;
  }

  get keepers() { return this.couplings.filter((c) => c.b.keeps && !c.gone).map((c) => c.b); }

  /** observe() for all of them at once. */
  feel({ nodes, L, d }, w, dt) {
    const k = nodes.length;
    for (let i = 0; i < k; i++) d[i] = finite(w[nodes[i].link], 0) - nodes[i].was;
    for (let i = 0; i < k; i++) {
      const n = nodes[i];
      let sum = 0;
      for (let j = 0; j < k; j++) sum += L[i * k + j] * d[j];
      const seen = sum / dt - n.told;
      n.ext = seen * n.raw > 0 ? (abs(seen) < abs(n.raw) ? seen : n.raw) : 0;
      n.raw = seen;
      n.was = n.u = n.was + d[i];
    }
  }

  /** What they give their links, so that each of them gets the speed its gears have worked out. */
  haul({ nodes, L }, dt) {
    const k = nodes.length;
    for (let i = 0; i < k; i++) {
      const n = nodes[i], l = n.link;
      let sum = 0;
      for (let j = 0; j < k; j++) sum += L[i * k + j] * nodes[j].dv;
      n.told = sum / dt - n.ext;
      n.due = (sum - n.M * n.dv) / dt;
      this.torque[l] += n.told;
      this.react[l] -= n.told;
    }
  }

  bendStruts(q) {
    for (const c of this.couplings) {
      if (!c.strut || c.gone) continue;
      c.strut.at(q ? finite(q[c.b.link], 0) : 0);
      const lever = c.strut.lever * c.perMetre;
      c.r = abs(lever) < 1e-5 ? 1e-5 : lever;
      c.lever = max(abs(c.strut.lever), 1e-4);
    }
  }

  predict(train, dt, q) {
    if (train.moves || train.regroup) arrange(train);
    this.carry(train, dt);
    this.balance(train, dt, q, true);
    for (let i = 0; i < train.size; i++) {
      const g = train.groups[i];
      const p = g.P + dt * g.F;
      g.gain = g.stuck ? 0 : dt / g.A;
      g.free = g.stuck ? g.bias : (p - g.k * dt * g.dry) / g.A;
    }
  }

  /** Speed of every group at the end of the step. Behind a differential it takes a few looks to know what the wheels do. */
  balance(train, dt, q, guess) {
    for (let tries = 0; tries < 12; tries++) {
      this.gather(train, dt, q);
      for (let i = 0; i < train.size; i++) {
        const g = train.groups[i];
        let pull = g.pull;
        // Near a standstill, what counts is whether the motors could break it loose.
        if (guess && abs(g.P) < 4 * dt * g.dry) pull = g.urge;
        settle(g, g.P + dt * (guess ? g.F : g.F + pull) + (guess ? dt * pull : 0), dt);
      }
      let fits = true;
      for (const d of train.diffs) if (!d.settle(d.cage.s * d.cage.g.v, dt, tries)) fits = false;
      if (fits) return;
    }
  }

  /** Momentum every node brings along. What hit a link that lends out inertia has hit its rotor too. */
  carry(train, dt) {
    for (let i = 0; i < train.size; i++) train.groups[i].clear();
    for (const n of train.nodes) {
      const g = n.g;
      n.p = n.link < 0 ? n.M * n.pred : n.M * n.u + n.lent * (n.u - n.pred);
      if (n.lent > 0) g.rigid = true;
      g.I += n.M * n.s * n.s;
      g.P += n.p * n.s;
    }
    for (const n of train.nodes) if (n.link < 0) n.u = n.g.rigid && !n.clutched ? (n.s * n.g.P) / n.g.I : n.pred;
    for (const r of train.nodes) {
      const met = r.u - r.pred;
      if (!r.rigid || !met) continue;
      // A flywheel that was coupled to that link has slowed down with it, though nobody touched the wheel itself. Without
      // this it kept its speed whenever a clutch between the two let go, and gave the same energy out again and again.
      if (r.lent > 0) for (const n of train.nodes) if (n.g === r.g && !n.rigid && !n.diff && !n.side && (n.link >= 0 || n.clutched)) n.u += n.tied * (n.s / r.s) * met;
      for (const c of train.clutches) this.pay(train, c, r, met, dt);
    }
  }

  /**
   * A crank that something else drives faster than we thought has taken more work from the clutch than the wheel gave.
   * The wheel pays the rest: a clutch makes heat, never speed.
   */
  pay(train, c, r, met, dt) {
    if (!c.T) return;
    this.beyond(train, c, r);
    const end = c.b.past === r.past ? c.b : c.a;
    if (end.g !== r.g) return;
    const J = ((end === c.b ? c.T : -c.T / c.r) * (end.s / r.s) * met * dt) / 2 - c.kept;
    if (!(J > 0)) return;
    const { g } = end === c.b ? c.a : c.b;
    let has = 0;
    for (const n of train.nodes) if (n.g === g && n.past !== r.past) has += (n.M * n.u * n.u) / 2;
    const lost = has > 0 ? 1 - Math.sqrt(max(0, 1 - J / has)) : 0;
    for (const n of train.nodes) {
      if (n.g !== g || n.past === r.past) continue;
      n.p -= n.M * n.u * lost;
      n.u -= n.u * lost;
    }
  }

  /**
   * The inertia a crank brings into the engine's step besides its own: all that is geared to it. Of what is behind a
   * clutch only as much as the clutch can hold in that step if the crank is stopped dead: a blow is over before a clutch
   * has passed on more. The rest reaches the crank as torque, step by step.
   */
  lend(train, r, v, dt) {
    let lent = max(0, r.g.I / (r.s * r.s) - r.M);
    for (const n of train.nodes) n.tied = 1;
    for (const c of train.clutches) {
      if (c.slipping || c.b.g !== r.g) continue;
      const I = this.beyond(train, c, r), most = (c.cap * c.lever * abs(c.b.s / r.s) * dt) / max(abs(v), TINY);
      if (I <= most) continue;
      lent -= I - most;
      for (const n of train.nodes) if (n.far) n.tied = min(n.tied, most / I);
    }
    return max(0, lent);
  }

  /** Marks what turns with link r on the other side of clutch c, and says how heavy that is, seen from r. */
  beyond(train, c, r) {
    const { nodes, steps } = train;
    let I = 0;
    for (let i = 0; i < nodes.length; i++) nodes[i].past = i > 0 && (steps[i].c === c || steps[i].from.past);
    for (const n of nodes) {
      n.far = n.g === r.g && n.past !== r.past;
      if (n.far) I += n.M * (n.s / r.s) ** 2;
    }
    return I;
  }

  /**
   * A clutch that slipped takes hold again when both sides turn alike, not when it could bring a crank up to speed that
   * weighs next to nothing itself: what hangs on that crank holds it back, and only the engine knows how much.
   */
  apart(train, dt) {
    for (const c of train.clutches) {
      if (!c.was || c.slipping) continue;
      const gap = c.a.u / c.r - c.b.u;
      for (const r of train.nodes) {
        if (!r.rigid || r.g !== c.b.g) continue;
        if (this.beyond(train, c, r) * abs(gap * (r.s / c.b.s)) <= c.cap * c.lever * abs(c.b.s / r.s) * dt) continue;
        c.slipping = true;                       // with the torque that would do it: never more than it holds
        return true;
      }
    }
    return false;
  }

  /** Sums inertia, momentum, torques and friction per group. */
  gather(train, dt, q) {
    const { groups, nodes } = train;
    for (let i = 0; i < train.size; i++) groups[i].clear();
    for (const n of nodes) n.mesh = 0;
    for (const c of train.couplings) if (!c.slipping || c.geared) c.b.mesh += c.fr;
    for (const n of nodes) {
      const { s, g } = n;
      const size = abs(s);
      if (n.diff) {
        n.diff.weigh(dt);
        g.I += n.diff.A * s * s;
        g.A += n.diff.A * s * s;
        g.P += n.diff.P * s;
        g.dry += size * (n.coul + n.mesh);
        continue;
      }
      const drag = n.visc + n.air * abs(n.u);
      g.I += n.M * s * s;
      g.A += (n.M + dt * drag) * s * s;
      g.P += n.p * s;
      g.F += s * (n.ext + n.load);
      g.dry += size * (n.coul + n.mesh + n.brake);
      g.pull += s * n.em;
      g.urge += s * n.urge;
      g.span += size * abs(n.kt);
      if (n.hold > 0) this.holdStill(n, g, dt, q);
    }
    for (const c of train.couplings) {
      if (!c.slipping) continue;
      c.b.g.F += c.b.s * c.T;
      c.a.g.F -= (c.a.s * c.T) / c.r;
    }
  }

  /** A latch: friction that is hard to beat, and a slow pull back to where it caught. */
  holdStill(n, g, dt, q) {
    g.dry += abs(n.s) * n.hold;
    if (q) g.bias = (clamp(0.1 * (n.rest - finite(q[n.link], 0)), -0.002, 0.002) / dt) / n.s;
  }

  /**
   * Second half: the motors' torques are known (node.em). Finds the end speeds, lets go of what can't hold,
   * and fills torque, inertia, react and pins.
   */
  finish(dt, q) {
    this.torque.fill(0);
    this.inertia.fill(0);
    this.react.fill(0);
    for (const train of this.trains) {
      this.solve(train, dt, q);
      this.report(train, dt);
    }
    if (this.yoke) this.haul(this.yoke, dt);
    return this;
  }

  solve(train, dt, q) {
    let changed = false;
    for (const c of train.couplings) {
      c.was = c.slipping;
      const free = c.gone || c.open || (c.oneWay && c.slack > 0);
      if (c.slipping !== free) changed = true;
      c.slipping = free;
      if (free) c.T = 0;
    }
    for (let tries = 0; tries <= train.couplings.length; tries++) {
      if (changed) this.regroup(train);
      this.balance(train, dt, q, false);
      this.share(train, dt);
      const weak = this.weakest(train, dt);
      if (!weak && !this.apart(train, dt)) break;
      changed = true;
      if (weak) this.letGo(weak, dt);
    }
    train.regroup = train.couplings.some((c) => c.slipping !== c.was);
  }

  regroup(train) {
    arrange(train);
    for (const n of train.nodes) n.p = n.M * n.u;
  }

  /** Works out what each coupling carries, from the far ends of the train inwards. */
  share(train, dt) {
    const { nodes, steps } = train;
    for (const n of nodes) {
      const v = n.s * n.g.v;
      const dry = n.g.k * sign(n.s) * (n.coul + n.mesh + n.hold + n.brake);
      if (n.diff) {
        n.need = n.diff.torque + dry;
        continue;
      }
      n.need = (n.M * (v - n.u)) / dt + (n.visc + n.air * abs(n.u)) * v + dry - n.em - n.ext - n.load;
    }
    for (const c of train.couplings) {
      if (!c.slipping) continue;
      c.b.need -= c.T;
      c.a.need += c.T / c.r;
    }
    for (let i = nodes.length - 1; i > 0; i--) {
      const { c } = steps[i];
      if (c.slipping) continue;
      const n = nodes[i];
      if (n === c.b) {
        c.T = n.need;
        c.a.need += c.T / c.r;
      } else {
        c.T = -n.need * c.r;
        c.b.need -= c.T;
      }
    }
  }

  /** The coupling that is furthest beyond what it can carry, if any. */
  weakest(train, dt) {
    let worst = null;
    let most = 1.0001;
    for (const c of train.couplings) {
      if (c.slipping) continue;
      if (c.oneWay && c.T * c.r < 0) return c;
      const hold = min(c.was ? c.cap * c.kinetic : c.cap, c.breaks) * c.lever;
      const T = this.carried(c, dt);
      const over = max(T / hold, T / abs(c.r) / c.a.strong);
      if (over > most) {
        most = over;
        worst = c;
      }
    }
    return worst;
  }

  letGo(c, dt) {
    const T = this.carried(c, dt);
    c.slipping = true;
    if (c.oneWay && c.T * c.r < 0) c.T = 0;                                     // the rope goes slack
    else if (T > c.breaks * c.lever && c.breaks <= c.cap) this.snap(c, T / c.lever);
    else if (T / abs(c.r) > c.a.strong && T < c.cap * c.lever) this.stripGearbox(c, T / abs(c.r));
    else c.T = sign(c.T) * c.cap * c.kinetic * c.lever;
  }

  report(train, dt) {
    for (const n of train.nodes) {
      const { g, s } = n;
      const v = s * g.v;
      n.braked = n.brake > 0 ? (n.brake * abs(g.k * (n.u + v)) * dt) / 2 : 0;
      const dry = (n.coul + n.mesh) * abs(g.k * v) * dt + n.braked;
      if (n.diff) this.reportSides(n.diff, dt);
      if (n.link < 0) this.reactOfRotor(train, n, v, dt);
      else this.tell(n, v, dt, n.rigid ? this.lend(train, n, v, dt) : 0);
      this.heat.friction += dry;
      this.heat.air += (n.visc + n.air * abs(n.u)) * v * v * dt;
      n.pred = v;
    }
    for (const c of train.couplings) this.afterwards(c, dt);
    for (const b of this.brakes) b.J = b.node.brake > 0 ? (b.node.braked * b.whole * clamp(b.order, 0, 1) * b.share) / b.node.brake : 0;
  }

  /** The two shafts of a differential: each on its own, with half the torque of the cage. */
  reportSides(d, dt) {
    for (let k = 0; k < 2; k++) {
      const n = d.sides[k];
      const { v, used: k0 } = d.end(k, dt);
      d.v[k] = v;
      n.braked = n.brake > 0 ? (n.brake * k0 * abs(n.u + v) * dt) / 2 : 0;
      this.heat.friction += (n.coul + n.mesh) * abs(v) * dt + n.braked;
      this.heat.air += (n.visc + n.air * abs(n.u)) * v * v * dt;
      n.pred = v;
      if (n.stub) n.u = v;
      else this.tell(n, v, dt);
    }
  }

  tell(n, v, dt, lent = 0) {
    if (n.yoked) { n.dv = v - n.u; return; }
    const l = n.link;
    const total = ((n.M + lent) * (v - n.was)) / dt - n.ext;
    if (n.limb && this.asked && abs(lent - n.lent) > 0.05 * lent) this.uneven = true;
    n.lent = lent;
    n.told = total;
    this.torque[l] += total;
    this.inertia[l] = lent;
    this.geared[l] = lent > 0 && n.clutched ? 1 : 0;
    // The chassis feels what turns the link itself; the rotor's own share comes from reactOfRotor.
    this.react[l] -= total - (lent * (v - n.u)) / dt;
    n.hope = v - n.was;
    // What is owed moves the joint as well, by 1 + lent / bed for one part: more than this share at once and a light piece would be shaken by it
    if (n.owed) { const pay = (n.owed * n.bed) / (n.bed + lent + 1e-9); this.react[l] -= pay / dt; n.owed -= pay; }
  }

  /** Angular momentum a rotor takes up comes out of the chassis: less than its share of the torque when geared. */
  reactOfRotor(train, n, v, dt) {
    const main = train.nodes[0];
    if (main.link < 0 || n.diff) return;
    this.react[main.link] -= ((n.M * (v - n.u)) / dt) * n.spinShare * sign(n.s);
  }

  /** After a step: mesh friction for the next one, wear, and the force in rams. */
  afterwards(c, dt) {
    if (c.gone) return;
    const { a, b } = c;
    c.felt = this.carried(c, dt);
    c.J = 0;
    if (c.order !== null) c.kept = c.T * ((a.u + a.s * a.g.v) / c.r - b.u - b.s * b.g.v) * dt / 2;
    if (c.slipping) {
      const skid = (a.s * a.g.v) / c.r - b.s * b.g.v;
      // The linings of a clutch: over the whole step, so that the books close
      const J = c.order !== null ? c.J = abs(c.T * (a.u / c.r - b.u + skid)) * dt / 2 : abs(c.T * skid) * dt;
      if (c.geared) c.fr = (c.phi * abs(c.T)) / (1 + c.phi);
      this.heat.slip += J;
      c.heat += J;
      c.slipFor += dt;
      c.sent = c.T;
      if (c.oneWay) this.payOut(c, skid, dt);
      this.wearBySlip(c);
    } else {
      if (c.was && c.order !== null) this.heat.slip += c.J = abs(c.T * (a.u / c.r - b.u)) * dt / 2;             // it has just caught
      c.slipFor = 0;
      c.sent = c.T - b.g.k * sign(b.s) * c.fr;
      if (c.phi > 0) c.fr = max(0, c.fr + (c.phi * abs(c.sent) - c.fr) / (1 + c.phi));
    }
    c.heat *= 1 - dt / 25;                            // a hot belt cools in half a minute
    if (c.strut) this.pushPin(c);
  }

  pushPin(c) {
    c.pin ??= this.newPin(c);
    const lever = c.strut.lever;
    // Where the rope or rod points at the hinge it has no lever, and any friction in the gears would come out as a
    // hundred kilonewtons. It never carries more than what breaks it, and a rope can't push.
    const most = min(c.breaks, 1.2 * c.cap);
    c.pin.force = abs(lever) < 1e-4 || (c.oneWay && c.sent * c.r < 0) ? 0 : clamp(c.sent / lever, -most, most);
    this.torque[c.b.link] -= c.pin.force * lever;
    this.react[c.b.link] += c.pin.force * lever;
  }

  newPin(c) {
    const pin = { drive: c.drive, link: c.b.link, force: 0 };
    this.pins.push(pin);
    return pin;
  }

  /** Rope: how much of it hangs loose. */
  payOut(c, skid, dt) {
    c.slack = max(0, c.slack - skid * sign(c.r) * dt);
  }

  // ------------------------------------------------------------------------------------- springs

  pushSprings(dt, q) {
    for (const node of this.links) node.load = 0;
    for (const spring of this.springs) {
      if (spring.gone) continue;
      const angle = q ? finite(q[spring.node.link], 0) : 0;
      if (spring.torsion) {
        const torque = clamp(spring.rate * (spring.preload - angle), -spring.max, spring.max);
        spring.node.load += torque / tame(spring.rate, this.heft(spring.node), dt);
      } else {
        spring.pin.force = this.springForce(spring, angle, dt);
      }
    }
  }

  springForce(spring, q, dt) {
    const { strut, node } = spring;
    strut.at(q);
    const mass = this.heft(node) / max(strut.lever ** 2, 1e-6);
    const squeezed = spring.free + spring.preload - strut.length;
    if ((squeezed > 0 && !spring.pushes) || (squeezed < 0 && !spring.pulls)) return 0;
    let force = clamp(spring.rate * squeezed, -spring.max * 1.5, spring.max * 1.5);
    if (strut.length < spring.solid) force += 5 * spring.rate * (spring.solid - strut.length);   // coils touch
    force /= tame(spring.rate, mass, dt);
    if (spring.damping) force -= (spring.damping * strut.lever * node.u) / (1 + (spring.damping * dt) / mass);     // a damper around it, N s/m
    return force;
  }

  /** Inertia a spring has to get moving: the link and whatever is geared to it. */
  heft(node) {
    return node.g && node.s ? max(node.M, node.g.I / (node.s * node.s)) : node.M;
  }

  /** J stored in the springs, for the books. */
  springEnergy(q) {
    let J = 0;
    for (const spring of this.springs) {
      if (spring.gone) continue;
      const angle = finite(q[spring.node.link], 0);
      const x = spring.torsion ? spring.preload - angle : spring.free + spring.preload - spring.strut.at(angle).length;
      if (!spring.torsion && ((x > 0 && !spring.pushes) || (x < 0 && !spring.pulls))) continue;
      J += 0.5 * spring.rate * x * x;
    }
    return J;
  }

  // ------------------------------------------------------------------------------------- latches

  isShut(id) { return this.latches.some((latch) => latch.id === id && !latch.open); }

  release(id) {
    for (const latch of this.latches) {
      if (latch.open || (latch.id !== id && this.robot.links[latch.node.link].id !== id)) continue;
      latch.open = true;
      latch.node.hold = 0;
      if (latch.release) this.setFree(latch.node.link);
      return true;
    }
    return false;
  }

  /** A latch that is pulled further than its nose is long has let go by itself. */
  checkLatches(q) {
    for (const latch of this.latches) {
      if (latch.open || !(abs(finite(q[latch.node.link], 0) - latch.node.rest) > 0.08)) continue;
      latch.open = true;
      latch.node.hold = 0;
      const link = this.robot.links[latch.node.link].id;
      const say = `${latch.id} could not hold ${link}: it holds ${round(latch.hold)} ${this.robot.links[latch.node.link].type === 'slide' ? 'N' : 'N m'}`;
      this.hooks.emit({ e: 'note', link: latch.node.link, say });
    }
  }

  /** The link is where it was at the start again and the latch has been told to close. */
  catchAgain(id, q) {
    for (const latch of this.latches) {
      if (!latch.open || latch.release || this.robot.links[latch.node.link].id !== id) continue;
      if (abs(finite(q[latch.node.link], 0) - latch.node.rest) > 0.05) continue;
      latch.open = false;
      latch.node.hold = latch.hold;
    }
  }

  // ------------------------------------------------------------------------------------- damage

  /** A blow changed the speed of a link by dOmega within ms: everything upstream wanted to keep turning. */
  shock(l, dOmega, ms) {
    const node = this.links[l];
    if (!node) return;
    for (const c of this.couplings) {
      if (c.gone || (c.a !== node && c.b !== node)) continue;
      const time = max(ms, 0.1) / 1000 + (c.soft || (SPRINGY[c.kind] ?? STIFF));
      const far = c.a === node ? c.b : c.a;
      const ratio = c.b === node ? abs(c.r) : 1 / abs(c.r);                       // speed of the far side over ours
      const torque = this.resist(far, c, (abs(dOmega) * ratio) / time) * ratio;   // at the link that was hit
      this.jerk(c, (c.b === node ? torque : torque * abs(c.r)) / c.lever, time);
    }
  }

  /** Torque it takes to change the speed of a node, and what hangs on it, by alpha rad/s². A belt passes on no more than it holds. */
  resist(node, except, alpha) {
    let torque = node.M * alpha;
    for (const c of this.couplings) {
      if (c === except || c.gone || c.slipping || (c.a !== node && c.b !== node)) continue;
      const far = c.a === node ? c.b : c.a;
      const ratio = c.b === node ? abs(c.r) : 1 / abs(c.r);
      const most = 1.15 * c.cap * c.lever * (c.b === node ? 1 : 1 / abs(c.r));
      torque += min(most, this.resist(far, c, alpha * ratio) * ratio);
    }
    return torque;
  }

  /** torque: what the blow would put through the coupling at its driven end if it held (N for rams and ropes). */
  jerk(c, torque, time) {
    const carried = min(torque, c.cap * 1.15);
    if (carried > c.breaks) {
      this.snap(c, carried);
      return;
    }
    const atGearbox = (carried * c.lever) / abs(c.r);
    if (atGearbox > c.a.strong) {
      this.stripGearbox(c, atGearbox);
      return;
    }
    if (this.tireGears(c, atGearbox / c.a.strong, atGearbox)) return;
    if (torque > c.cap) this.slipByBlow(c, torque, time);
    this.tire(c, carried / c.breaks);
  }

  /** Belts just jump. A hub chews its screws and holds less from then on. */
  slipByBlow(c, torque, time) {
    if (c.kind === 'belt' || c.kind === 'rope' || c.clutch) return;
    c.cap = max(c.whole * 0.35, c.cap * 0.75);
    if (c.told) return;
    c.told = true;
    const say = `the hub of ${c.id} slipped: ${round(torque)} N m for ${round(time * 1000)} ms on screws that hold ${round(c.whole)} N m. It now holds ${round(c.cap)}`;
    this.driveEvent(c, 'hub slipped', say);
  }

  /** Loads above 60% of what breaks it add up. */
  tire(c, share) {
    if (!(share > 0.6)) return;
    c.worn += 0.12 * ((share - 0.6) / 0.4) ** 2;
    if (c.worn >= 1) this.snap(c, share * c.breaks, true);
  }

  /** Teeth crack at the root long before they shear, and every further blow opens the crack. */
  tireGears(c, share, torque) {
    if (!(share > 0.6)) return false;
    c.a.cracked = (c.a.cracked ?? 0) + 0.12 * ((share - 0.6) / 0.4) ** 2;
    if (c.a.cracked < 1) return false;
    this.stripGearbox(c, torque, true);
    return true;
  }

  wearBySlip(c) {
    if (c.kind !== 'belt' && c.kind !== 'rope' && !c.clutch && !c.told && c.slipFor > 0.05) {
      c.told = true;
      c.cap = max(c.whole * 0.35, c.cap * 0.8);
      this.driveEvent(c, 'hub slipped', `the hub of ${c.id} turns on its shaft: it holds ${round(c.whole)} N m and gets more`);
    }
    if (c.heat > c.takes) {
      const J = c.heat;
      this.cutDrive(c);
      this.driveEvent(c, 'belt snapped', `${c.id}: the belt burnt through, ${round(J)} J of slipping went into it`);
    }
  }

  snap(c, torque, tired = false) {
    const why = SNAPS[c.kind] ?? 'teeth stripped';
    this.cutDrive(c);
    const what = c.how && c.how !== why ? ` (${c.how})` : '';
    const unit = c.strut || this.robot.links[c.b.link]?.type === 'slide' ? 'N' : 'N m';
    const load = tired
      ? `worn out by repeated loads up to ${round(torque)} ${unit}, it holds ${round(c.breaks)}`
      : `${round(torque)} ${unit} on a drive that holds ${round(c.breaks)}`;
    this.driveEvent(c, why, `${c.id}: ${why}, ${load}${what}`);
  }

  stripGearbox(c, torque, tired = false) {
    const { item, strong, rated } = c.a;
    this.cutDrive(c);
    const made = rated ? `. It is made for ${round(rated)} N m, its teeth shear at ${round(strong)}` : `, it stands ${round(strong)}`;
    const load = tired ? `stripped, worn out by blows of up to ${round(torque)} N m` : `stripped at ${round(torque)} N m`;
    this.hooks.killItem(item, 'gearbox stripped', `${this.hooks.itemId(item)}: the gearbox ${load}${made}`);
  }

  cutDrive(c) {
    c.gone = true;
    c.slipping = true;
    c.T = c.sent = c.fr = 0;
    for (const train of this.trains) if (train.couplings.includes(c)) this.unsettle(train);
    if (c.pin) c.pin.force = 0;
    this.dirty = true;
  }

  /** The train falls apart: nobody lends inertia until the next report. */
  unsettle(train) {
    train.regroup = true;
    for (const n of train.nodes) n.lent = 0;
  }

  driveEvent(c, why, say) {
    const at = this.whereIs(c);
    this.hooks.emit({ e: 'drive', id: c.id, why, at, link: c.link, say });
  }

  /**
   * Bent metal turned what carries a link by deg against what it ran in line with. Over 2 degrees a belt walks off its
   * pulley, over 4 a coupling binds: from there on it rubs, the harder the further it is out.
   */
  unload(l, deg) {
    const node = this.links[l];
    if (!node || !(deg > 2) || !(deg > 1.3 * (node.outOfLine ?? 0))) return;
    const before = node.outOfLine ?? 0;
    node.outOfLine = deg;
    for (const c of this.couplings) {
      if (c.gone || c.kind !== 'belt' || (c.b.link !== l && c.a.link !== l)) continue;
      this.cutDrive(c);
      this.driveEvent(c, 'belt thrown', `${c.id}: the belt walked off its pulley, what carries ${this.robot.links[l].id} is bent by ${round(deg)} degrees`);
    }
    if (deg <= 4) return;
    const { axle } = this.robot.links[l];
    node.baseCoul += 0.05 * (deg - max(4, before)) * above(axle?.bendNm, 40);
    node.coul = max(node.coul, node.baseCoul);
    if (before > 4) return;
    const say = `${this.named(l)}: its shaft is ${round(deg)} degrees out of line and binds, it drags with ${round(node.coul)} N m`;
    this.hooks.emit({ e: 'drive', id: this.driveIdOf(l), why: 'shaft bent', link: l, at: this.robot.links[l].at.map((x) => x * 1000), say });
  }

  whereIs(c) {
    const { drives, links } = this.robot;
    const path = drives[c.drive]?.plane?.path;
    if (path?.length) return [...path[0]];
    return links[c.link].at.map((x) => x * 1000);
  }

  /** Something the drive needs is no longer there. */
  breakDrive(index, why, say) {
    for (const c of this.couplings) {
      if (c.drive !== index || c.gone) continue;
      this.cutDrive(c);
      if (why) this.driveEvent(c, why, say);
    }
    for (const s of this.springs) if (s.drive === index) this.dropSpring(s);
    for (const b of this.brakes) if (b.drive === index) b.gone = true;
  }

  dropSpring(spring) {
    spring.gone = true;
    if (spring.pin) spring.pin.force = 0;
  }

  /**
   * Force N square to the axle of a link for ms, from a hit of J joules. alongAxis: m from the link's `at` along
   * its axis.
   *
   * A shaft that yields isn't cut: it holds as hard as it can and gives way, and how far it bends is a question of
   * the energy that is left to bend it. The blow pushes the link (mass own) away from the machine that carries it
   * (mass rest) with N × ms newton seconds, which is worth p²/2 (1/own + 1/rest) joules, and never more than the
   * blow had. Of that, shaft and mounts store the part they can hold springing, (what it holds / N)², and the
   * remainder turns the shaft by that many joules / its bending moment.
   */
  sideLoad(l, N, ms, alongAxis = null, J = Infinity) {
    const link = this.robot.links[l];
    const axle = link?.axle;
    if (!axle || this.loose[l]) return;
    const quick = min(1, ms / 0.5);                          // a shaft needs about half a millisecond to follow
    const force = N * quick;
    this.pitBearings(l, link, force, alongAxis);
    const lever = leverShare(link, axle, alongAxis);
    const holds = above(axle.bendN, Infinity) / lever;
    if (force >= above(axle.shearN, Infinity)) { this.shear(l, link, force, holds); return; }
    if (!(force > holds)) return;
    const own = above(link.mass, 1);
    const rest = max(this.robot.links.reduce((sum, k) => sum + (k.mass ?? 0), 0) - own, 0.3 * own);
    const p = (N * ms) / 1000;
    const left = min((p * p * (1 / own + 1 / rest)) / 2, J) * (1 - (holds / force) ** 2);
    const moment = above(axle.bendNm, axle.bendN * above(momentAt(axle.supports ?? [], loadCentre(link)), 0.01));
    this.bend(l, link, force, left / moment, holds, moment / holds);
  }

  /**
   * A flail pulls at its pin as hard as it takes to keep it going round, all the time. A pin that this bends gives way
   * a little at a time, a millimetre or two in a twentieth of a second, and so it wobbles before it tears.
   */
  swingOut(l, N, rpm) {
    const link = this.robot.links[l];
    const axle = link?.axle;
    if (!axle || this.loose[l]) return;
    const holds = above(axle.bendN, Infinity);
    const from = `that its own swing pulls with at ${round(rpm)} rpm`;
    if (N >= above(axle.shearN, Infinity)) { this.shear(l, link, N, holds, false, from); return; }
    if (N <= holds) return;
    const moment = above(axle.bendNm, 0.01 * holds);
    this.bend(l, link, N, (0.002 * N * (1 - (holds / N) ** 2)) / moment, holds, moment / holds, from);
  }

  shear(l, link, force, holds, tired = false, from = 'from the side') {
    const why = tired ? `broke, bent too often and too far. The last blow was ${round(force)} N` : `broke at ${round(force)} N`;
    const say = `${this.named(l)}: ${axleName(link.axle)} ${why} ${from}, it bends at ${round(holds)} N there`;
    this.hooks.emit({ e: 'drive', id: this.driveIdOf(l), why: 'shaft sheared', link: l, at: link.at.map((x) => x * 1000), say });
    this.setFree(l);
  }

  /**
   * turn: radians this blow bends it by. The bend is spread over about one and a half diameters of shaft, so its
   * skin is stretched by turn / 3. Shaft steel tears at 12 to 15% stretch in a neck as short as that, hardened
   * steel much sooner. Bending it to and fro tears it as well, by the rule of Coffin and Manson: a tenth of the
   * stretch that tears it at once may come fifty times (0.1 to the power of -1 / 0.6). The wobble that is left adds
   * up like steps in random directions, because the shaft goes round between blows.
   */
  bend(l, link, force, turn, holds, arm, from = 'from the side') {
    const { axle } = link;
    const brittle = this.robot.materials?.[axle.material]?.brittle ?? 0.1;
    const worn = this.torn[l] > 0.1;
    this.torn[l] += (turn / (0.42 * (1 - 0.7 * brittle))) ** (1 / 0.6);
    if (this.torn[l] >= 1) { this.shear(l, link, force, holds, worn, from); return; }
    const before = this.bent[l];
    this.bent[l] = hypot(before, turn * arm * 1000);
    this.drag(l);
    if (this.bent[l] > 0.12 * above(axle.d, 10)) this.throwBelts(l);
    if (this.bent[l] < 0.1 || this.bent[l] < (from === 'from the side' ? 1.4 : 3) * (this.toldBent[l] ?? 0)) return;
    this.toldBent[l] = this.bent[l];
    const how = `bent ${round(this.bent[l])} mm by ${round(force)} N ${from}`;
    const say = `${this.named(l)}: ${axleName(axle)} is ${how}, it holds ${round(holds)} N there`;
    this.hooks.emit({ e: 'drive', id: this.driveIdOf(l), why: 'shaft bent', link: l, at: link.at.map((x) => x * 1000), bent: this.bent[l], say });
  }

  /** A pulley that wobbles this much walks its belt off. */
  throwBelts(l) {
    for (const c of this.couplings) {
      if (c.gone || c.kind !== 'belt' || c.b.link !== l) continue;
      this.cutDrive(c);
      this.driveEvent(c, 'belt thrown', `${c.id}: the belt walked off its pulley, the axle is bent ${round(this.bent[l])} mm`);
    }
  }

  pitBearings(l, link, force, alongAxis) {
    const supports = link.axle.supports ?? [];
    if (!supports.length || this.pitted[l] >= 1) return;
    const shares = supportShares(supports, alongAxis ?? loadCentre(link));
    supports.forEach((support, k) => {
      const over = (force * shares[k]) / above(support.C0, Infinity);
      // The static rating is the load at which a ball leaves a dent of 1/10000 of its size in its track, which
      // nobody notices (ISO 76). Dents grow with the square of the load. At 8 times the rating they are 64 times
      // that: a 5 mm ball sits in a pit of 0.03 mm, the ring round it cracks, and the bearing locks. At 3 times it
      // only runs rough, and it takes eight such blows to wreck it.
      if (over > 1) this.pitted[l] = min(1, this.pitted[l] + (over * over - 1) / 63);
    });
    this.drag(l);
    if (this.pitted[l] >= 1) this.seize(l, link, supports, `${round(force)} N from the side on a bearing good for ${round(min(...supports.map((s) => above(s.C0, Infinity))))} N`);
  }

  seize(l, link, supports, reason) {
    if (this.seized?.has(l)) return;
    (this.seized ??= new Set()).add(l);
    this.pitted[l] = 1;
    this.drag(l);
    const where = supports.map((s) => this.hooks.itemId(s.item)).filter(Boolean).join(', ');
    const say = `${this.named(l)}: ${where || 'its bearing'} seized, ${reason}. It now drags with ${round(this.links[l].coul)} N m`;
    this.hooks.emit({ e: 'drive', id: this.driveIdOf(l), why: 'bearing seized', link: l, at: link.at.map((x) => x * 1000), say });
  }

  /** Friction of an axle that is bent or whose balls are pitted. A seized bearing turns metal on metal. */
  drag(l) {
    const node = this.links[l];
    const { axle } = this.robot.links[l];
    const d = above(axle.d, 10);
    const C0 = min(...(axle.supports ?? []).map((s) => above(s.C0, 1000)), 20000);
    const locked = 0.25 * C0 * (d / 2000);
    const pits = this.pitted[l] >= 1 ? locked : 0.12 * locked * this.pitted[l];
    node.coul = node.baseCoul + pits + 0.35 * this.bent[l] * (d / 15) ** 2;
  }

  driveIdOf(l) {
    const { drives, links } = this.robot;
    return drives[links[l].drives?.[0]]?.id ?? links[l].id;
  }

  /** What is told of a link has the id of the drive that turns it, so both stand in the sentence: whoever built it looks for either. */
  named(l) {
    const { id } = this.robot.links[l], drive = this.driveIdOf(l);
    return drive === id ? id : `${id} (on ${drive})`;
  }

  /** The link is no longer held by anything: its drives let go and the caller makes it a loose body. */
  setFree(l) {
    if (this.loose[l]) return;
    this.loose[l] = 1;
    this.broken.push(l);
    for (const c of this.couplings) if (!c.gone && (c.a.link === l || c.b.link === l)) this.cutDrive(c);
    for (const s of this.springs) if (s.node.link === l) this.dropSpring(s);
    for (const b of this.brakes) if (b.link === l) b.gone = true;
    this.loseSide(l);
    this.links[l].hold = 0;
  }

  /** Every quarter second: inertias may have changed, bearings beyond their speed wear, and broken drives are taken out. */
  tidy(dt) {
    this.weigh();
    for (let l = 1; l < this.count; l++) this.runHot(l, dt);
    if (this.dirty) this.clean();
  }

  clean() {
    this.dirty = false;
    this.sort();
  }

  runHot(l, dt) {
    const link = this.robot.links[l];
    if (!link.axle || this.pitted[l] >= 1 || link.type !== 'spin') return;
    const rpm = abs(this.links[l].u) * 9.549;
    const rolling = [...(link.axle.supports ?? []), ...(link.axle.thrust ?? [])];
    const most = min(...rolling.map((s) => above(this.robot.items[s.item]?.spec?.maxRpm, Infinity)));
    if (!(rpm > most * 1.15)) return;
    this.pitted[l] = min(1, this.pitted[l] + dt * 0.08 * (rpm / most - 1));
    this.drag(l);
    if (this.pitted[l] >= 1) this.seize(l, link, rolling.filter((s) => this.robot.items[s.item]?.spec?.maxRpm < rpm), `${round(rpm)} rpm on a bearing made for ${round(most)}`);
  }
}

// ---------------------------------------------------------------------------------------------- helpers

const EFFICIENCY = { direct: 1, servo: 1, belt: 0.96, chain: 0.96, gear: 0.96, rack: 0.93, worm: 0.45, winch: 0.95, ram: 1, clutch: 1, gearbox: 0.92 };
/** A stiff spring on a light link would overshoot more with every step. Divided by this it can't, and an ordinary one stays as it is. */
const tame = (rate, inertia, dt) => 1 + (rate * dt * dt) / (2 * inertia);

const SNAPS = {
  belt: 'belt snapped', chain: 'chain broke', rope: 'chain broke', gear: 'teeth stripped', rack: 'teeth stripped', worm: 'teeth stripped',
  direct: 'hub slipped', servo: 'teeth stripped', ram: 'rod bent', clutch: 'hub slipped', gearbox: 'teeth stripped',
};

/** Gives every node its speed relative to its group, and its group. Slipping couplings divide groups. */
function arrange(train) {
  const { nodes, steps, groups } = train;
  train.size = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const step = steps[i];
    if (!step || step.c.slipping) {
      node.s = 1;
      node.g = groups[train.size++];
    } else {
      const { c, from } = step;
      node.s = node === c.a ? from.s * c.r : from.s / c.r;
      node.g = from.g;
    }
  }
  train.regroup = false;
}

/** kg m² of one piece by itself about an axis through its middle. */
const ownInertia = (link, a) => { const f = link?.inertia?.flat(); return f ? max(0, finite([0, 3, 6].reduce((s, r, i) => s + a[i] * (f[r] * a[0] + f[r + 1] * a[1] + f[r + 2] * a[2]), 0), 0)) : 0; };

/** Inertia about its own axis of a link and everything it carries; for a slide, the mass that slides. */
export function swingInertia(links, l) {
  const { axis, at, type } = links[l];
  let sum = 0;
  const visit = (k) => {
    const link = links[k];
    if (type === 'slide') sum += link.mass ?? 0;
    else if (k === l) sum += link.axisInertia ?? 0;
    else sum += carried(link, at, axis);
    links.forEach((child, c) => {
      if (child.parent === k && c !== k && child.type !== 'free') visit(c);
    });
  };
  visit(l);
  return sum;
}

/**
 * How much a joint speeds up per N m s, with every other joint free. The inertia of what hangs on it says too little: an elbow
 * throws the forearm one way and the upper arm the other. On a heavy body that makes no difference, between two light parts
 * of a limb it gives three times as much, and whoever steers it has to know. rotors: kg m² that turn with each joint, 0 where no drive
 * holds it. The drives of one body steer at the same time and feel each other: counted with all that the others do to it (the sum of
 * a row, whichever way they push), no joint is ever sent further than it was asked. By itself alone a hip rocked against its knee.
 */
export function givesWay(links, rotors = []) {
  const out = new Float64Array(links.length), own = (l) => l.type === 'frame' || l.type === 'free' || !(l.parent >= 0);
  for (const root of links.filter(own)) {
    const mine = [root.index], ways = [0, 1, 2, 3, 4, 5].map((k) => ({ axis: [0, 1, 2].map((i) => +(i === k % 3)), slide: k < 3, at: root.com ?? [0, 0, 0] })), above = { [root.index]: [0, 1, 2, 3, 4, 5] };
    for (const k of mine) for (const l of links) {
      if (l.parent !== k || own(l) || above[l.index]) continue;
      above[l.index] = [...above[k], ways.push({ axis: l.axis, slide: l.type === 'slide', at: l.at, link: l.index }) - 1];
      mine.push(l.index);
    }
    // a body whose inertia nobody has told stands fast
    const known = root.mass > 0 && root.com && root.inertia, n = ways.length, H = Array.from({ length: n }, (_, i) => new Float64Array(n).fill(i < 6 && !known ? 1e9 : 1e-9, i, i + 1));
    for (const k of mine) {
      const { mass = 0, com, inertia } = links[k], f = inertia?.flat();
      if (!com || !f || !(mass > 0)) { if (k !== root.index) H[above[k].at(-1)][above[k].at(-1)] += links[k].axisInertia ?? 0; continue; }
      const moves = above[k].map((i) => { const { axis: a, slide, at } = ways[i]; return slide ? [i, a, null, null] : [i, cross(a, sub(com, at)), a, [0, 3, 6].map((r) => f[r] * a[0] + f[r + 1] * a[1] + f[r + 2] * a[2])]; });
      for (const [i, v, , Iw] of moves) for (const [j, u, w] of moves) if (j <= i) H[i][j] += mass * dot(v, u) + (Iw && w ? dot(Iw, w) : 0);
    }
    for (let j = 6; j < n; j++) H[j][j] += rotors[ways[j].link] ?? 0;
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let x = H[i][j];
      for (let k = 0; k < j; k++) x -= H[i][k] * H[j][k];
      H[i][j] = i === j ? Math.sqrt(max(x, TINY * TINY)) : x / H[j][j];
    }
    const all = [];
    for (let j = 6; j < n; j++) {
      const y = new Float64Array(n);
      for (let i = j; i < n; i++) {
        let x = +(i === j);
        for (let k = j; k < i; k++) x -= H[i][k] * y[k];
        y[i] = x / H[i][i];
      }
      all.push({ l: ways[j].link, y });
    }
    for (const a of all) for (const b of all) {
      if (a !== b && !(rotors[a.l] > 0 && rotors[b.l] > 0)) continue;
      let x = 0;
      for (let i = 0; i < n; i++) x += a.y[i] * b.y[i];
      out[a.l] += abs(x);
    }
  }
  return out;
}

function carried(link, at, axis) {
  if (!link.com) return 0;
  const off = cross(axis, sub(link.com, at));
  return (link.mass ?? 0) * dot(off, off) + inertiaAbout(axis, link.inertia);
}

/**
 * Air: a bar spinning at 100 m/s pushes a lot of it about, a smooth disc only drags its skin along.
 * Returns N m per (rad/s)². The air inside a toothed outline turns with it, so the drag is a third of what the
 * same blade meets in still air.
 */
export function airDrag(link) {
  let sum = 0;
  for (const slab of link.sweep?.slabs ?? []) {
    const wide = abs(slab.to - slab.from);
    const inner = slab.teeth ? max(0, slab.r - above(slab.toothH, 0)) : slab.r;
    const blades = 0.5 * AIR * 1.1 * 0.33 * wide * (slab.teeth ?? 0) * ((slab.r ** 4 - inner ** 4) / 4);
    const skin = 0.5 * AIR * 0.006 * 2 * PI * slab.r ** 4 * wide;
    sum += blades + skin;
  }
  const r = above(link.radius, 0);
  return finite(sum + 0.5 * AIR * 0.008 * 2 * PI * (r ** 5 / 5), 0);
}

/** Middle of what turns, along the axis, from the link's `at`: where core/mechanics.js takes bendN. */
function loadCentre(link) {
  if (link.com) return dot(sub(link.com, link.at), link.axis);
  const slabs = link.sweep?.slabs ?? [];
  if (!slabs.length) return 0;
  const heavy = slabs.reduce((best, s) => (s.r > best.r ? s : best));
  return (heavy.from + heavy.to) / 2;
}

const axleName = (axle) => `the ${round(axle.d ?? 0)} mm ${axle.kind === 'motor' ? 'motor shaft' : `${axle.material ?? 'steel'} axle`}`;

/** Bending moment per newton at position x of a shaft on these supports. */
function momentAt(supports, x) {
  const at = supports.map((s) => s.at).sort((p, q) => p - q);
  if (at.length < 2) return abs(x - (at[0] ?? 0));
  const lo = at[0];
  const hi = at[at.length - 1];
  if (x <= lo) return lo - x;
  if (x >= hi) return x - hi;
  return ((x - lo) * (hi - x)) / (hi - lo);
}

/** How much harder than a load at the middle of the link a load at `alongAxis` bends the shaft. */
function leverShare(link, axle, alongAxis) {
  if (alongAxis === null || !axle.supports?.length) return 1;
  const middle = momentAt(axle.supports, loadCentre(link));
  if (middle < 1e-4) return 1;
  return clamp(momentAt(axle.supports, alongAxis) / middle, 0.3, 3);
}

function supportShares(supports, x) {
  if (supports.length === 1) return [1];
  const order = supports.map((s, k) => ({ at: s.at, k })).sort((p, q) => p.at - q.at);
  const lo = order[0];
  const hi = order[order.length - 1];
  const f = (x - lo.at) / max(hi.at - lo.at, 1e-4);
  const shares = supports.map(() => 0);
  shares[lo.k] = min(3, abs(1 - f));
  shares[hi.k] = min(3, abs(f));
  return shares;
}

export function round(x) {
  if (!Number.isFinite(x)) return '0';
  if (abs(x) >= 100) return String(Math.round(x));
  return String(Number(x.toPrecision(2)));
}

// ---------------------------------------------------------------------------------------------- gas

const ATM = 101325;                 // Pa
const ROOM = 293;                   // K
const GASES = {
  air: { R: 287, gamma: 1.4 },
  n2: { R: 297, gamma: 1.4 },
  co2: { R: 189, gamma: 1.29, liquid: 57.3e5, latent: 1.5e5 },         // over liquid CO2 at 20 C, whatever is left
};

/** A volume of gas: a tank, a hose, the space behind a piston. */
class Volume {
  constructor(litres, bar, gas) {
    this.gas = gas;
    this.liquid = 0;                                      // kg of liquid CO2 below the gas
    this.boiled = 0;
    this.V = max(litres, 0.0005) / 1000;                  // m3
    this.fill(bar);
  }

  fill(bar) {
    const p = ATM + bar * 1e5;
    this.m = (p * this.V) / (this.gas.R * ROOM);          // kg
    this.U = (p * this.V) / (this.gas.gamma - 1);         // J
    this.p = p;
    this.T = ROOM;
  }

  update() {
    const { R, gamma } = this.gas;
    this.p = max(1000, ((gamma - 1) * this.U) / this.V);
    this.T = clamp((this.p * this.V) / (max(this.m, 1e-9) * R), 120, 900);
  }

  get bar() {
    return max(0, (this.p - ATM) / 1e5);
  }

  /** J that the gas gives off when its bottle splits and it expands at once: 500 J for 0.1 l at 25 bar, 5 kJ for 0.2 l at 100. */
  get blast() {
    const { gamma } = this.gas;
    return ((this.p * this.V) / (gamma - 1)) * (1 - min(1, ATM / this.p) ** ((gamma - 1) / gamma));
  }
}

/** kg/s through an opening of `area` m2 from p1, T1 to p2: choked above a pressure ratio of about 2. */
export function orifice(area, p1, T1, p2, gas) {
  const { R, gamma } = gas;
  const ratio = clamp(p2 / p1, 0, 1);
  const critical = (2 / (gamma + 1)) ** (gamma / (gamma - 1));
  const front = (0.8 * area * p1) / Math.sqrt(R * T1);
  if (ratio <= critical) return front * Math.sqrt(gamma) * (2 / (gamma + 1)) ** ((gamma + 1) / (2 * (gamma - 1)));
  const flow = ((2 * gamma) / (gamma - 1)) * (ratio ** (2 / gamma) - ratio ** ((gamma + 1) / gamma));
  return front * Math.sqrt(max(0, flow));
}

/**
 * Tank, regulator, hoses, valves and cylinders as volumes joined by openings. The gas has mass and energy, so a
 * tank gets cold and weak when it is emptied fast, and a cylinder far from its valve fills late.
 */
export class Pneumatics {
  constructor(gasName = 'air') {
    this.gas = GASES[gasName] ?? GASES.air;
    this.volumes = [];
    this.openings = [];
    this.rams = [];
    this.work = 0;                  // J given to the machine
    this.vented = 0;                // kg let out
    this.air = { p: ATM, T: ROOM, atmosphere: true };
  }

  volume(litres, bar = 0) {
    const v = new Volume(litres, bar, this.gas);
    this.volumes.push(v);
    return v;
  }

  /** Liquid CO2 boils to keep the pressure up until it is gone. */
  makeLiquid(volume, kg) {
    volume.liquid = kg;
  }

  /** kind: 'pipe', 'regulator' (closes when b reaches `set` Pa) or 'valve'. area in m2. */
  opening(a, b, area, kind = 'pipe', set = 0) {
    const o = { a, b: b ?? this.air, area, kind, set, open: true, most: Infinity, flow: 0 };
    this.openings.push(o);
    return o;
  }

  addRam(ram) {
    this.rams.push(ram);
    return ram;
  }

  /** Moves the pistons to where the links are now and lets gas flow for dt. */
  step(dt, q, w, nodes) {
    for (const ram of this.rams) this.movePiston(ram, q);
    if (!this.busy()) {
      this.still = (this.still ?? 0) + 1;
      if (this.still % 16 === 0) for (const v of this.volumes) this.settleHeat(v, 16 * dt);
      for (const ram of this.rams) this.push(ram, dt, w, nodes);
      return;
    }
    const n = 6;
    for (let k = 0; k < n; k++) {
      for (const o of this.openings) this.pass(o, dt / n);
    }
    for (const v of this.volumes) this.settleHeat(v, dt);
    for (const ram of this.rams) this.push(ram, dt, w, nodes);
  }

  busy() {
    for (const o of this.openings) {
      if (!o.open) continue;
      if (o.kind === 'regulator' && o.b.p >= o.set) continue;
      if (abs(o.a.p - o.b.p) > 2000) return true;
    }
    return false;
  }

  movePiston(ram, q) {
    ram.strut.at(q ? finite(q[ram.link], 0) : 0);
    const x = clamp(ram.strut.length - ram.strut.rest, 0, ram.stroke);
    this.sweep(ram.push, ram.area, ram.dead, x);
    if (ram.pull) this.sweep(ram.pull, ram.areaBack, ram.dead, ram.stroke - x);
    ram.x = x;
  }

  sweep(volume, area, dead, x) {
    const V = dead + area * x;
    const change = V - volume.V;
    if (change === 0) return;
    // reversible: no heat crosses the wall within one step
    const { gamma } = this.gas;
    const U = volume.U * (volume.V / V) ** (gamma - 1);
    this.work += volume.U - U;
    volume.U = U;
    volume.V = V;
    volume.update();
  }

  pass(o, dt) {
    if (!o.open) return;
    let from = o.a;
    let to = o.b;
    if (o.kind === 'regulator') {
      if (to.p >= o.set || from.p <= to.p) return;
    } else if (to.p > from.p) {
      [from, to] = [to, from];
    }
    if (from.atmosphere || from.p - to.p < 50) return;
    // a regulator closes gradually over the last tenth
    const area = o.kind === 'regulator' ? o.area * clamp((o.set - to.p) / (0.1 * o.set), 0.02, 1) : o.area;
    const { R, gamma } = this.gas;
    let dm = min(orifice(area, from.p, from.T, to.p, this.gas), o.most) * dt;
    const even = to.atmosphere ? from.V : (from.V * to.V) / (from.V + to.V);
    dm = min(dm, (0.7 * (from.p - to.p) * even) / (gamma * R * from.T), 0.3 * from.m);
    const heat = dm * gamma * (R / (gamma - 1)) * from.T;
    from.m -= dm;
    from.U -= heat;
    from.update();
    if (to.atmosphere) {
      this.vented += dm;
    } else {
      to.m += dm;
      to.U += heat;
      to.update();
    }
    o.flow += dm;
  }

  /** Gas warms up again from the walls; liquid boils off into the space above it. */
  settleHeat(v, dt) {
    const { R, gamma, liquid } = this.gas;
    if (v.liquid > 0 && v.p < liquid) {
      const chill = clamp(1 - (0.006 * v.boiled) / max(v.V, 1e-6) / 100, 0.6, 1);
      const target = liquid * chill;
      const dm = min(v.liquid, max(0, ((target - v.p) * v.V) / (R * v.T)) * min(1, dt * 40));
      v.liquid -= dm;
      v.boiled += dm;
      v.m += dm;
      v.U += (dm * R * ROOM) / (gamma - 1);
    }
    const c = (v.m * R) / (gamma - 1);
    v.U += c * (ROOM - v.T) * min(1, dt / (90 * Math.cbrt(v.V)));       // the walls: 7 s for half a litre, 2 s for 10 cm³
    v.update();
  }

  /** Force along base → tip, for the speed the piston will have at the end of the step. */
  push(ram, dt, w, nodes) {
    const { strut } = ram;
    if (ram.burst) {
      ram.pin.force = 0;
      return;
    }
    const node = nodes[ram.link];
    const speed = strut.lever * finite(w[ram.link], 0);
    const mass = node.M / max(strut.lever ** 2, 1e-6);
    const back = ram.pull ? (ram.pull.p - ATM) * ram.areaBack : 0;
    const spring = ram.spring > 0 ? ram.spring * (1 + ram.x / ram.stroke) : 0;
    const gas = (ram.push.p - ATM) * ram.area - back - spring;
    const drag = ram.friction * (1 + 0.04 * abs(gas) / max(ram.friction, 1));
    const stiff = (this.gas.gamma * ram.push.p * ram.area ** 2) / ram.push.V;
    // Within the step the piston gives way by what this force and everything else on the link make of it: nothing if the
    // link is blocked, a lot if it is light and free. What the link met last step, less our own push, tells which.
    const soft = (0.5 * stiff * dt * dt) / mass;
    const others = abs(strut.lever) > 1e-4 ? node.ext / strut.lever - ram.pin.force : 0;
    let force = (gas - 0.5 * stiff * dt * speed - soft * others) / (1 + soft);
    force -= drag * clamp(speed / 0.02, -1, 1);
    // the piston meets the end of the cylinder
    const over = strut.length - strut.rest - ram.stroke;
    if (over > 0 && force > 0) force = -min(2e5, (0.3 * mass * (over / dt + max(0, speed))) / dt);
    ram.pin.force = force;
  }

  get stored() {
    let J = 0;
    for (const v of this.volumes) J += v.U;
    return J;
  }
}
