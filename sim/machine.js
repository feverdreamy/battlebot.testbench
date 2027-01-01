// One robot in the box: rigid bodies for its frame, arms and free pieces, joints between them,
// and "virtual spins" for wheels and weapons (their mass rides on the body that carries them,
// their rotation is one number). Turns throttle and steering into wheel commands, applies the
// torques and forces the drivetrain works out, and tells the driver what the machine can sense.

import {
  RAPIER, UNIT, toUnits, STEP, GROUP, TOUCH_BIT, TOUCH_MAX, groups, Hull,
  add, sub, mul, addScaled, dot, cross, length, distance, clamp, normalize, reject,
  matVec, matTVec, matAdd, pointInertia, flat3, matInverse, matMul, matT,
  quatFromAxis, quatMul, quatToMat, xyz, xyzw,
  PUSH,
} from './world.js';
import { contactsOf, crushOf } from '../core/fastening.js';
import { meshOf, sweepOf } from '../core/geometry.js';
import { swingInertia } from './drivetrain.js';
import { standing } from './corners.js';
import { hullOf, stopsOf } from './made.js';
import { linkState } from './pulse.js';
import { scaleOf } from './scale.js';
import { limbsIn } from './mech/limbs.js';
import { leastPush } from './press.js';
import { Rubs } from './rub.js';
import { crestsOf, edgesOfSlabs, plain, runsOf } from '../core/edges.js';

const TAU = Math.PI * 2;


// Used where a design's material is missing a number: plain aluminium.
const PLAIN = {
  id: 'plain', name: 'aluminium', family: 'aluminium', density: 2.7, yield: 270, uts: 310, hardness: 95,
  cut: 0.6, tough: 60, brittle: 0.1, bounce: 0.35, contact: 1, grip: 0.35, sparks: false,
};

// An assembled machine rattles: panels flex, bolts creep, wheels squash. A bare steel ball keeps
// 0.6 of its speed on a steel plate, a robot dropped on the floor keeps a good deal less.
const BOUNCE_LEFT = 0.6;

// A spin whose teeth stand out further than this share of its radius (a bar, a hammer on a
// rotor) can't be treated as a disc once it is slow: you see the gaps, and things stand in them.
const GAPPY = 0.2;
const SLOW_TIP = 4;           // m/s, below this a gappy rotor is posed as it really is

// Safety nets, far above what a hit gives a whole robot. For straight-line speed see box.fastest.
const MAX_TURN = 90;          // rad/s for the body of a robot of 13.6 kg. A small one tumbles faster, a big one slower (scale.js)
const WIDE = 3.05;            // rad: stops further than this from the drawn position are none for the engine
const MOST_RATE = 377;        // rad/s, the fastest the engine turns a body at 480 steps a second
const MAX_TIP = 30;           // m/s at the ends of a tumbling piece

// Rolling resistance of a rubber or foam tyre on steel: share of the load times the radius.
const ROLLING = 0.025;

export const materialOf = (robot, id) => ({ ...PLAIN, ...(robot.materials?.[id] ?? {}) });

// Twice the radius of gyration is about where the ends are: small pieces may tumble faster.
function tumbleLimit({ inertia, mass }, most) {
  const wide = 2 * Math.sqrt((inertia[0] + inertia[4] + inertia[8]) / (2 * mass));
  return clamp(MAX_TIP / Math.max(wide, 1e-3), most, Math.max(4 * MAX_TURN, most));
}

// ---------------------------------------------------------------------------------------------

/** A wheel, disc, drum or shell: rides on `body`, turns about `axis` through `at`. */
export class Spin {
  constructor(link, body) {
    this.link = link;
    this.body = body;
    this.at = link.at;            // body frame, metres
    this.axis = link.axis;
    this.own = 1e-6;              // kg·m² about the axis, its parts only
    this.extra = 0;               // what motors and gears coupled to it add
    this.w = 0;                   // rad/s about the axis, seen from the arena
    this.angle = 0;               // relative to the body, for drawing and for where the teeth are
    this.zones = [];
    this.colliders = [];
    this.posed = null;
    this.imbalance = [0, 0, 0];   // kg·m, in the rotor's own frame at angle 0
  }

  get inertia() { return this.own + this.extra; }
  get centre() { return this.placed().c; }
  get worldAxis() { return this.placed().axis; }
  // Asked for hundreds of times a step, while bodies only move once.
  placed() {
    const { body } = this;
    if (this.spot?.rot !== body.rot || this.spot.pos !== body.pos) {
      this.spot = { rot: body.rot, pos: body.pos, c: body.toWorld(this.at), axis: body.dirToWorld(this.axis) };
    }
    return this.spot;
  }
  /** Speed relative to the machine it sits on. */
  get rate() { return this.w - dot(this.body.ang, this.worldAxis); }

  velocityAt(p) {
    const axis = this.worldAxis;
    const swirl = mul(cross(axis, sub(p, this.centre)), this.rate);
    return add(this.body.velocityAt(p), swirl);
  }

  // The rotor takes the part of a push that turns it, the body gets the rest at the axle.
  split(j, p) {
    const axis = this.worldAxis;
    const c = this.centre;
    const l = cross(sub(p, c), j);
    const along = dot(l, axis);
    const onBody = add(cross(sub(c, this.body.com), j), addScaled(l, axis, -along));
    return { axis, along, onBody };
  }

  impulse(j, p) {
    const { along, onBody } = this.split(j, p);
    this.w += along / this.inertia;
    const b = this.body;
    b.vel = addScaled(b.vel, j, 1 / b.mass);
    b.twist(onBody);
  }

  /** How the velocity of the rotor's surface at p would change under impulse j. */
  give(j, p) {
    const { axis, along, onBody } = this.split(j, p);
    const b = this.body;
    const turn = b.invI(onBody);
    const own = along / this.inertia - dot(turn, axis);
    const v = addScaled(cross(turn, sub(p, b.com)), j, 1 / b.mass);
    return addScaled(v, cross(axis, sub(p, this.centre)), own);
  }

  energy() { return 0.5 * this.inertia * this.w * this.w; }
}

// ---------------------------------------------------------------------------------------------

export class Machine {
  /**
   * box: the Box, robot: a compiled Robot, side: 0, 1, or higher for props. The robot isn't
   * touched: this.robot is a copy whose links get lighter as parts come off, for the drivetrain.
   * place: { x, y, heading (rad) }
   */
  constructor(box, robot, side, place = { x: 0, y: 0, heading: 0 }) {
    this.box = box;
    this.robot = { ...robot, links: robot.links.map((l) => ({ ...l })) };
    this.scale = scaleOf(robot.mass);
    this.side = side;
    this.prop = side > 1;
    this.bodies = [];
    this.items = [];
    this.joints = [];
    this.links = [];
    this.pins = [];
    this.commands = new Float64Array(robot.links.length);
    this.wheelOrders = new Float64Array(robot.links.length);
    this.w = new Float64Array(robot.links.length);
    this.q = new Float64Array(robot.links.length);
    this.magnets = [];
    this.hurt = 0;
    this.lost = [];
    this.lastSpot = null;
    this.stuck = 0;
    this.idle = 0;                 // s since it last moved the way it wanted, whatever was in its way
    this.wish = null;              // where its driver wants it to go, see wishFor()
    this.jammed = 0;               // s it has been driving without getting anywhere
    this.counted = 0;              // how far the referee has counted: 0 not at all, 10 out
    this.out = false;              // no power or nothing that drives it any more, and that for longer than a moment
    this.lastEffort = 0;           // when its wheels or legs last had a torque on them
    this.build = 0;                // goes up whenever something breaks, for loads.js
    this.rubs = new Rubs(this);    // parts of its own that touch since something was bent
    this.buildItems();
    this.buildLinks();
    this.buildItemJoints();
    this.buildStops();
    this.buildColliders();
    this.place(place);
    this.buildLinkJoints();
    this.findWheels();
    this.readMotion();
    for (const link of this.links) link.weighed = link.items.reduce((sum, i) => sum + i.mass, 0);
    this.weighed = true;
  }

  // --- building ------------------------------------------------------------------------------

  buildItems() {
    this.byIndex = new Map();      // the compiler's item numbers -> our item states
    for (const def of this.robot.items) {
      const item = {
        def, index: def.index, id: def.id, uid: this.items.length,
        machine: this, material: materialOf(this.robot, def.material),
        mass: Math.max(def.mass, 1e-6),
        com: mul(def.com, 0.001),
        inertia: flat3(def.inertia),
        solid: def.solid ?? null, ownsSolid: false,
        hulls: [], colliders: [], joints: new Set(), stops: new Set(),
        body: null, link: null,
        absorbed: 0,          // J of damage taken so far
        cutMm3: 0, gouges: 0, pending: 0,
        dead: false, off: false, piece: false,
      };
      this.items.push(item);
      this.byIndex.set(def.index, item);
    }
  }

  buildLinks() {
    const defs = this.robot.links;
    const busy = new Set();
    for (const d of defs) if (d.parent >= 0) busy.add(d.parent);
    for (const p of this.robot.pins ?? []) { busy.add(p.a); busy.add(p.b); }
    for (const [a, b] of this.robot.touches ?? []) { busy.add(a); busy.add(b); }

    for (const def of defs) {
      const link = {
        def, index: def.index, id: def.id, type: def.type,
        at: def.at ?? [0, 0, 0], axis: normalize(def.axis ?? [0, 1, 0], [0, 1, 0]),
        virtual: def.type === 'spin' && !def.real && !busy.has(def.index),
        parent: null, body: null, spin: null, joint: null, items: [], loose: false, held: null,
        extra: 0,
      };
      this.links.push(link);
    }
    for (const link of this.links) link.parent = this.links[link.def.parent] ?? null;
    for (const link of this.links) {
      if (link.virtual) continue;
      link.body = this.box.addBody({ name: `${this.side}:${link.id}`, side: this.side });
      link.body.link = link;
      link.body.machine = this;
      this.bodies.push(link.body);
    }
    for (const link of this.links) {
      if (!link.virtual) continue;
      link.body = link.parent.body;
      link.spin = new Spin(link, link.body);
      link.body.spins.push(link.spin);
    }
    for (const item of this.items) {
      item.link = this.links[item.def.link] ?? this.links[0];
      item.body = item.link.body;
      item.link.items.push(item);
      item.body.items.add(item);
    }
    this.frame = this.links[0].body;
    // Wires, bolts and solder weigh something too. They are spread over the frame.
    const known = this.items.reduce((sum, i) => sum + i.mass, 0);
    this.loose = Math.max(0, (this.robot.mass ?? known) + (this.robot.masses?.looks ?? 0) - known);   // looks within their allowance are not in mass
    for (const body of this.bodies) this.weigh(body);
  }

  /** Mass, centre and inertia of a body from what is still on it. */
  weigh(body) {
    let mass = 0;
    let com = [0, 0, 0];
    const parts = [...body.items].map((item) => {
      const spin = this.spinOf(item, body);
      const at = spin ? onAxis(item.com, spin) : item.com;
      mass += item.mass;
      com = addScaled(com, at, item.mass);
      return { item, at };
    });
    if (mass < 1e-6) { mass = 1e-3; com = body.comLocal; } else com = mul(com, 1 / mass);

    let inertia = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const { item, at } of parts) {
      inertia = matAdd(inertia, item.inertia);
      inertia = matAdd(inertia, pointInertia(item.mass, sub(at, com)));
    }
    for (const spin of body.spins) inertia = this.weighSpin(spin, inertia);

    if (body === this.frame && this.loose > 0) {
      const k = 1 + this.loose / mass;
      mass *= k;
      inertia = inertia.map((x) => x * k);
    }
    body.lent = null;
    for (const link of this.links) {
      if (link.body !== body || link.virtual || !(link.extra > 0)) continue;
      inertia = withArmature(inertia, link);
      if (link.type !== 'slide') (body.lent ??= []).push(link);
    }
    for (const link of this.links) if (link.steady && link.body === body && !link.loose) inertia = matAdd(inertia, outer(link.axis), link.steady);
    // Nothing solid is thinner than this: keeps slivers and rods from spinning themselves apart.
    const least = mass * 0.004 * 0.004 + 1e-9;
    for (const k of [0, 4, 8]) inertia[k] += least;
    body.setMass(mass, com, inertia);
    if (this.weighed) this.tellDrivetrain(body);
  }

  // The drivetrain works out its own damping from the inertias in the compiled robot, and looks at
  // them four times a second. Until it has, a link that has become much lighter gets less torque:
  // braking meant for a disc would throw what is left of its hub about.
  tellDrivetrain(body) {
    for (const link of this.links) {
      const { def } = link;
      if (link.spin?.body === body) {
        const before = def.axisInertia;
        def.axisInertia = link.spin.own;
        if (link.spin.own < 0.7 * before) link.ease = { k: link.spin.own / before, until: this.box.time + 0.3 };
      } else if (link.body === body && !link.virtual && link.parent) {
        const now = link.items.reduce((sum, i) => sum + (i.body === body ? i.mass : 0), 0);
        const k = clamp(now / Math.max(link.weighed ?? now, 1e-9), 1e-3, 1);
        link.weighed = now;
        if (k > 0.999) continue;
        for (const key of ['mass', 'axisInertia']) def[key] *= k;
        if (k < 0.7) link.ease = { k, until: this.box.time + 0.3 };
      }
    }
  }

  easing(link) {
    if (!link.ease || this.box.time > link.ease.until) return 1;
    return link.ease.k;
  }

  // Takes a rotor's inertia about its own axis off the body (the Spin carries that part).
  weighSpin(spin, inertia) {
    const a = spin.axis;
    let own = 0;
    let off = [0, 0, 0];
    for (const item of spin.body.items) {
      if (this.spinOf(item, spin.body) !== spin) continue;
      const r = reject(sub(item.com, spin.at), a);
      own += dot(a, matVec(item.inertia, a)) + item.mass * dot(r, r);
      off = addScaled(off, r, item.mass);
      // The part of each piece's own swirl about the axis that the sum above has counted.
      const aa = dot(a, matVec(item.inertia, a));
      inertia = matAdd(inertia, outer(a), -aa);
      // Pieces off the axis also stiffen the two cross directions, half each on average.
      const ring = item.mass * dot(r, r) / 2;
      inertia = matAdd(inertia, crossPlane(a), ring);
    }
    spin.own = Math.max(own + (spin.link?.def.halves ?? 0), 1e-8);
    spin.imbalance = off;
    return inertia;
  }

  spinOf(item, body) {
    const spin = item.link.spin;
    return spin && spin.body === body && !item.fromSpin ? spin : null;
  }

  buildItemJoints() {
    for (const def of this.robot.joints ?? []) {
      const a = this.byIndex.get(def.a), b = this.byIndex.get(def.b);
      if (!a || !b || a.link !== b.link) continue;
      // What sits on a shaft is pulled along the shaft, also when a bolt goes across it.
      const way = def.seat ? def.normal : def.bolts?.[0]?.dir ?? def.normal;
      const joint = {
        def, a, b, type: def.type ?? 'bolts', n: def.n ?? 1, size: def.size, grade: def.grade,
        shearN: Math.max(def.shearN ?? 8000, 1), tensileN: Math.max(def.tensileN ?? 8000, 1),
        weakest: def.weakest ?? '', soft: def.soft ?? 0,
        at: def.at ? mul(def.at, 0.001) : mul(add(a.com, b.com), 0.5),
        dir: way ? normalize(way) : normalize(sub(b.com, a.com)),
        tired: 0, broken: false,
      };
      this.joints.push(joint);
      a.joints.add(joint);
      b.joints.add(joint);
    }
    this.tieLooseItems();
    for (const link of this.links) if (link.parent) link.mounts = this.mountsFor(link);
  }

  /** What stands in the way of what: a load goes through there as well as through the joints. */
  buildStops() {
    for (const { a, b, n, gap, holds } of stopsOf(this.robot.items, () => this.findStops())) {
      const stop = { a: this.byIndex.get(a), b: this.byIndex.get(b), n, gap, holds };
      stop.a.stops.add(stop);
      stop.b.stops.add(stop);
    }
  }

  findStops() {
    const seats = new Map();
    for (const { def, a, b } of this.joints) if (def?.seat) for (const pair of [[a, b], [b, a]]) seats.set(pair.map((i) => i.index).join(), def.normal);
    const blocks = this.items.filter((i) => i.solid && i.def.min).map((i) => ({
      index: i.index, solid: i.solid, box: { min: i.def.min, max: i.def.max }, sticker: i.def.sticker, crush: crushOf(i.def, i.material),
    }));
    return contactsOf(blocks, (p, q) => {
      const [one, two] = [this.byIndex.get(p.index).link, this.byIndex.get(q.index).link];
      if (one === two) return seats.get(`${p.index},${q.index}`);
      // A disc and the frame round it are one body here, but as the disc turns they only meet along its axle.
      for (const [rotor, base] of [[one, two], [two, one]]) if (rotor.virtual && rotor.parent === base) return rotor.axis;
      return null;
    });
  }

  /**
   * Which items hold a link on its parent: [own item, item of the parent] pairs, from the axle the
   * compiler found. When those items leave the machine, the link goes with them.
   */
  mountsFor(link) {
    const { axle } = link.def;
    const named = [axle?.shaft, ...(axle?.supports ?? []).map((s) => s.item)];
    for (const k of link.def.drives ?? []) {
      const d = this.robot.drives?.[k];
      if (d && (d.type === 'direct' || d.type === 'servo')) named.push(d.from);
    }
    const known = named.map((i) => this.byIndex.get(i)).filter(Boolean);
    let carriers = [...new Set(known.filter((i) => i.link === link.parent))];
    // Every bearing holds: a disc on two of them stays on its axle when one is torn out.
    let own = [...new Set(known.filter((i) => i.link === link))];
    const solid = (l) => l.items.filter((i) => !i.def.sticker && i.def.hulls?.length);
    if (!carriers.length) carriers = [nearestTo(solid(link.parent), link.at)].filter(Boolean);
    // A wheel on a motor's shaft hangs on its hub, so a wheel that is torn off leaves its hub behind, not the other way round.
    const hubs = link.items.filter((i) => i.def.kind === 'hub');
    if (!own.length) own = [nearestTo(hubs.length ? hubs : solid(link), link.at)].filter(Boolean);
    return own.flatMap((i) => carriers.map((c) => [i, c]));
  }

  /** The same as joints, for finding out what is still connected: a wheel hangs on its axle. */
  mountsOf(item, body) {
    const out = [];
    for (const spin of body.spins) {
      for (const [own, carrier] of spin.link.mounts ?? []) {
        if (own === item || carrier === item) out.push({ a: own, b: carrier, broken: false });
      }
    }
    return out;
  }

  // A ram or a spring between two pins hangs on the pin at its base, not on whatever lies next to it. How hard: eyeHolds() below.
  tiePinned() {
    for (const drive of this.robot.drives ?? []) {
      const item = this.byIndex.get(drive.from);
      if (!item || !drive.base || item.joints.size) continue;
      const others = item.link.items.filter((i) => i !== item && !i.def.sticker && i.def.hulls?.length);
      const pin = nearestTo(others, drive.base);
      if (pin) this.tie(item, pin, eyeHolds(item, pin), 0);
    }
  }

  tie(a, b, hold, gap) {
    const joint = {
      def: null, a, b, type: 'press', n: 1, shearN: hold, tensileN: hold, weakest: 'press fit', soft: 0,
      at: mul(add(a.com, b.com), 0.5), dir: a.link.axis, tired: 0, broken: false, implied: true, gap,
    };
    this.joints.push(joint);
    a.joints.add(joint);
    b.joints.add(joint);
  }

  // Hardware that has no joint of its own in the design (a collar, a pulley on its shaft) is held
  // by the hub or press fit it sits on: tie it to its nearest neighbour on the same link.
  tieLooseItems() {
    this.tiePinned();
    for (const link of this.links) {
      const list = link.items.filter((i) => !i.def.sticker);
      if (list.length < 2) continue;
      let islands = islandsOf(list, (i) => i.joints);
      while (islands.length > 1) {
        islands.sort((p, q) => weightOf(q) - weightOf(p));
        const small = islands.at(-1);
        const rest = list.filter((i) => !small.includes(i));
        const { a, b, gap } = nearestPair(small, rest);
        this.tie(a, b, clamp(6000 + 20000 * Math.min(a.mass, b.mass), 2000, 30000), gap);
        islands = islandsOf(list, (i) => i.joints);
      }
    }
  }

  buildColliders() {
    this.robotBit = this.prop ? GROUP.scene : (this.side === 0 ? GROUP.robot0 : GROUP.robot1);
    this.meets = 0xffff & ~this.robotBit;
    if (this.prop) this.meets |= GROUP.scene;
    this.touchBits = new Map();
    const limbs = limbsIn(this.robot, TOUCH_BIT, TOUCH_MAX);        // of a mech, else null
    this.limbs = limbs?.kg ?? null;                                // kg of a hand with what it holds, by link
    this.limbBits = limbs?.bits ?? new Map();
    (this.robot.touches ?? []).forEach(([a, b], k) => {
      const bit = 1 << (TOUCH_BIT + (k % (limbs?.pairs ?? TOUCH_MAX)));
      for (const l of [a, b]) this.touchBits.set(l, (this.touchBits.get(l) ?? 0) | bit);
    });
    this.meets &= (1 << TOUCH_BIT) - 1;

    for (const item of this.items) {
      if (item.def.sticker) continue;
      item.hulls = (item.def.hulls ?? []).map(hullOf).filter((h) => h.ok);
    }
    for (const link of this.links) {
      if (link.virtual) this.buildRotor(link.spin, link.body);
      else if (link.type === 'spin') this.buildRealRotor(link);
      else for (const item of link.items) this.addItemColliders(item);
    }
    if (this.limbBits.size) this.partLimbs();
    for (const item of this.items) {
      const pull = item.def.spec?.pullN;
      if (pull && this.box.place !== 'yard') this.magnets.push({ item, pull, rated: (item.def.spec.gapMm ?? 1) / 1000 });
    }
  }

  groupsFor(link, item = null) {
    const touch = (this.touchBits.get(link.index) ?? 0) | (item?.touch ?? 0), limb = this.limbBits.get(link.index);
    return limb ? groups(this.robotBit | touch | limb.own, this.meets | touch | limb.others) : groups(this.robotBit | touch, this.meets | touch);
  }

  /**
   * The limbs of a mech meet each other. What is drawn into another limb (two hips side by side in one yoke, housings a hair apart whose hulls
   * overlap) would be pushed apart for ever: those two links stay out of it.
   */
  partLimbs() {
    const own = [...this.limbBits].flatMap(([k]) => (this.links[k].virtual ? [] : [this.links[k]])), out = new Set(), box = new Map();
    const boxOf = (c) => { if (!box.has(c)) { const v = c.vertices(), b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let k = 0; k < v.length; k++) { b[k % 3] = Math.min(b[k % 3], v[k]); b[3 + (k % 3)] = Math.max(b[3 + (k % 3)], v[k]); } box.set(c, b); } return box.get(c); };
    const shapes = (l) => l.items.flatMap((i) => i.colliders), apart = (a, b) => [0, 1, 2].some((k) => a[k] > b[3 + k] || b[k] > a[3 + k]);
    own.forEach((a, n) => {
      for (const b of own.slice(n + 1)) {
        const [p, q] = [this.limbBits.get(a.index), this.limbBits.get(b.index)];
        if (p.own === q.own || (out.has(a) && out.has(b))) continue;
        if (shapes(a).some((x) => shapes(b).some((y) => !apart(boxOf(x), boxOf(y)) && (x.contactCollider(y, 0)?.distance ?? 1) < -0.0002 * UNIT))) { out.add(a); out.add(b); }
      }
    });
    for (const l of out) { this.limbBits.delete(l.index); for (const c of shapes(l)) c.setCollisionGroups(this.groupsFor(l)); }
    this.joinedLimbs = [...out].map((l) => l.id);
  }

  /** points: one of standing(hull), corners.js. */
  colliderDesc(points, material, options = {}) {
    const desc = RAPIER.ColliderDesc.convexHull(points.map((x) => x * UNIT));
    if (!desc) return null;
    desc.setFriction(options.slippery ? 0 : material.grip)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(material.bounce * BOUNCE_LEFT)
      .setCollisionGroups(options.groups);
    if (options.ghost) desc.setSolverGroups(0);
    else {
      desc.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(Math.min(this.slamsOf(options.link), leastPush(this.robot.mass)) * UNIT);
    }
    return desc;
  }

  // A contact force that driving about never reaches: a knock of about 0.4 m/s stopped in a step.
  // N from which on the engine tells of a contact: 20 times its weight. Above 30 kg it grows like what metal holds, or a car
  // could drive into a wall at walking pace and nobody would hear of it.
  // The hand of a mech with what it holds is heard by its own weight: a fist of half a kilogram never reaches 20 times the machine.
  slamThreshold(link = null) {
    const mass = this.limbs?.get(link?.index) ?? this.robot.mass ?? 10;
    return 20 * 9.81 * Math.min(mass, 30 * (Math.max(mass, 30) / 30) ** (2 / 3));
  }

  /** The same, remembered for each link: contact.js asks it with every push the engine tells of. */
  slamsOf(link = null) {
    const key = link?.index ?? -1, known = this.slams ??= new Map();
    if (!known.has(key)) known.set(key, this.slamThreshold(link));
    return known.get(key);
  }

  addItemColliders(item, body = item.body, bits = this.groupsFor(item.link, item)) {
    const { grip } = item.def.spec ?? {};                         // a ball caster rolls: it slides better than its steel
    const material = grip ? { ...item.material, grip } : item.material;
    const aloft = item.aloft === body;                            // a band in its place: its feet stand on the floor and not its shape (Tracks)
    for (const hull of item.hulls) for (const points of standing(hull)) {
      const desc = this.colliderDesc(points, material, { groups: bits, link: item.link });
      if (!desc) { body.spans({ at: hull.centre, half: mul(sub(hull.max, hull.min), 0.5) }); continue; }      // no shape for the engine, a corner all the same
      if (aloft) desc.setSolverGroups(PUSH.aloft);
      const made = this.box.addCollider(desc, body, { machine: this, item, hull, kind: 'item', ...(aloft ? { aloft } : {}) });
      if (made) item.colliders.push(made);
    }
  }

  dropItemColliders(item) {
    for (const c of item.colliders) this.box.dropCollider(c);
    item.colliders = [];
  }

  // A rotor's outline is round, so it is carried by the body as a shape that doesn't turn.
  // Where it has teeth there are two shapes: the solid middle, and the space the teeth sweep,
  // which others can enter until the next tooth comes round (contact.js).
  buildRotor(spin, body) {
    const { link } = spin;
    const bits = this.groupsFor(link);
    const shapes = rotorShapes(link, this);
    spin.reach = shapes.reach;
    spin.wheel = !!link.def.wheel;
    const grip = (link.outline?.items ?? link.items).find((i) => i.def.spec?.grip)?.def.spec.grip;
    const push = (hull, stuff, kind, zone = null, points = hull.points) => {
      const material = grip ? { ...stuff, grip } : stuff;
      const ghost = kind === 'teeth';
      const slippery = link.virtual || ghost;
      const desc = this.colliderDesc(points, material, { groups: bits, ghost, slippery, link });
      if (!desc) return;
      const owner = { machine: this, spin: link.virtual ? spin : null, link, zone, hull, material, kind };
      const add = () => {
        const [first] = link.virtual ? [] : this.box.shapesOf(body);          // what it may meet can have changed since: ask its neighbours
        if (first) desc.setCollisionGroups(first.collisionGroups());
        const collider = this.box.addCollider(desc, body, owner);
        if (!collider) return;
        spin.colliders.push(collider);
        if (zone) zone.collider = collider;
      };
      if (link.virtual) add(); else spin.shapes.push(add);
    };
    for (const s of shapes.solid) for (const points of standing(s.hull)) push(s.hull, s.material, 'round', null, points);
    for (const zone of shapes.zones) {
      zone.spin = spin;
      zone.link = link;
      zone.machine = this;
      spin.zones.push(zone);
      push(zone.hull, zone.material, 'teeth', zone);
    }
    spin.gappy = spin.zones.some((z) => z.toothH > GAPPY * z.r);
    if (spin.gappy && link.virtual) this.buildPosed(spin, body, bits);
  }

  /**
   * A rotor that has lost a part is only as big as what is left of it: a hub without its wheel touches no floor, a
   * disc without its tooth bites with the other one.
   */
  refit(link) {
    const rotor = link.spin ?? link.rotor;
    if (!rotor || (link.rotor && !rotor.shapes.length)) return;       // a crank or a leg has no outline to go by
    const { body } = rotor;
    const items = link.items.filter((i) => i.body === body && !i.def.sticker && !(i.solid?.isEmpty() ?? false));
    const old = [...rotor.zones];
    for (const c of [...rotor.colliders, ...(rotor.posed?.colliders ?? [])]) this.box.dropCollider(c);
    Object.assign(rotor, { zones: [], colliders: [], posed: null });
    if (link.rotor) rotor.shapes = [];
    if (!items.length) return;
    const frame = { at: mul(link.at, 1000), axis: link.axis }, meshes = items.map((i) => (i.solid ? meshOf(i.solid) : i.def.mesh));
    const sweep = sweepOf(items.map((i, item) => ({ mesh: meshes[item], material: i.def.material, item })), frame);
    if (!link.def.wheel) edgesOfSlabs(items.map((i, k) => ({ crests: crestsOf(meshes[k], { marks: groundOn(i) }), material: i.def.material })), sweep.slabs, frame);
    link.outline = { sweep, radius: sweep.radius, items };
    this.buildRotor(rotor, body);
    for (const zone of rotor.zones) wornAs(zone, old.filter((z) => z.item === zone.item));
    if (!link.rotor) return;
    if (link.def.wheel) { for (const add of rotor.shapes) add(); return; }
    const { fast } = rotor;
    rotor.fast = null;
    this.setRotorFast(link, !!fast);
  }

  // The rotor's true shape, set to its present angle: used while it turns slowly.
  buildPosed(spin, body, bits) {
    spin.posed = { colliders: [], on: true };
    for (const item of spin.link.outline?.items ?? spin.link.items) {
      for (const hull of item.hulls) {
        for (const points of standing(hull)) {
          const desc = this.colliderDesc(points, item.material, { groups: bits, ghost: true });
          if (!desc) continue;
          const owner = { machine: this, spin, link: spin.link, item, hull, material: item.material, kind: 'posed' };
          const made = this.box.addCollider(desc, body, owner);
          if (made) spin.posed.colliders.push(made);
        }
      }
    }
  }

  // Spinning links that carry others or are pinned are bodies of their own. When they run fast
  // their colliders are the round outline (which looks the same at every angle). It is only put into the engine
  // while they do: shapes that are switched off cost it as much time as the others, and a crank never runs fast.
  buildRealRotor(link) {
    const carrier = {
      link, at: link.at, axis: link.axis, zones: [], colliders: [], shapes: [], body: link.body,
    };
    link.rotor = carrier;
    if (link.def.wheel || link.def.sweep?.slabs?.some((s) => s.teeth > 0)) this.buildRotor(carrier, link.body);
    if (link.def.wheel) { for (const add of carrier.shapes) add(); return; }
    for (const item of link.items) this.addItemColliders(item);
    carrier.fast = null;
    this.setRotorFast(link, false);
  }

  setRotorFast(link, fast) {
    const { rotor } = link;
    if (!rotor || rotor.fast === fast || !rotor.shapes.length || link.def.wheel) return;
    rotor.fast = fast;
    for (const c of rotor.colliders) this.box.dropCollider(c);
    rotor.colliders = [];
    if (fast) for (const add of rotor.shapes) add();
    // What has come off it is a thing of its own by now.
    for (const item of link.items) if (item.body === link.body) for (const c of item.colliders) this.box.enable(c, !fast);
  }

  // --- placing and joining -------------------------------------------------------------------

  place({ x, y, heading, z }) {
    let low = Infinity;
    const points = (hull) => { low = Math.min(low, hull.min[2]); };
    for (const body of this.bodies) {
      for (const item of body.items) if (!item.link.virtual) item.hulls.forEach(points);
      for (const spin of body.spins) for (const c of spin.colliders) points(this.box.owners.get(c.handle).hull);
    }
    if (!Number.isFinite(low)) low = 0;
    const lift = z ?? 0.0005 - low;
    const q = quatFromAxis([0, 0, 1], heading);
    for (const body of this.bodies) body.place([x, y, lift], q);
    this.start = { x, y, heading };
  }

  buildLinkJoints() {
    for (const link of this.links) {
      if (link.virtual || !link.parent) continue;
      this.joinLink(link);
    }
    for (const def of this.robot.pins ?? []) this.addPin(def);
    if (this.links.some((l) => l.joint) || this.pins.length) {
      // Chains of joints need more solving to stay together.
      // A slewing ring under a jib: a motor turns a light tower, and through two hinges the hundredfold of it. The push comes through late then, the tower flutters
      // from step to step (3, -3.4, 3.7, -4.2 rad/s with nothing touching it), and a motor strips its teeth on nothing. More rounds alone do not end it (24 did not).
      // So the solver gives such a tower a twentieth of what it swings on top of its own inertia about the ring; what turns there is 5 % slower to turn, and nothing else.
      const { links, drives = [], mass } = this.robot, slews = mass > 500 ? drives.filter((d) => d.type === 'gear' && links[d.to]?.type === 'hinge' && swingInertia(links, d.to) > 40 * links[d.to].axisInertia) : [];
      for (const { to } of slews) { const link = this.links[to]; if (!link.body || link.virtual) continue; link.steady = 0.05 * swingInertia(links, to); this.weigh(link.body); }
      const more = this.pins.length || slews.length ? 8 : 4;
      this.substeps = this.box.world.numSolverIterations + more;
      for (const b of this.bodies) { b.rb.setAdditionalSolverIterations(more); b.smallSteps = this.substeps; }
    }
  }

  joinLink(link, parentBody = link.parent.body) {
    const at = toUnits(link.at), axis = xyz(link.axis);
    let data = null;
    if (link.type === 'spin' || link.type === 'hinge') data = RAPIER.JointData.revolute(at, at, axis);
    else if (link.type === 'slide') data = RAPIER.JointData.prismatic(at, at, axis);
    if (!data) return;
    link.joint = this.box.world.createImpulseJoint(data, parentBody.rb, link.body.rb, true);
    link.joint.setContactsEnabled(this.touching(link, link.parent));
    link.parentBody = parentBody;
    const limits = link.def.limits;
    // The engine knows an angle by its sine and loses count at half a turn: holdStop() does what lies beyond.
    if (limits && link.type === 'slide') link.joint.setLimits(limits[0] * UNIT, limits[1] * UNIT);
    if (limits && link.type === 'hinge') link.joint.setLimits(Math.max(limits[0], -Math.PI), Math.min(limits[1], Math.PI));
  }

  /**
   * The end of the way of a hinge, for stops beyond half a turn and for whatever was thrown right through one: a light
   * rod between two pins can be, when a chain or a heavy arm jerks at it.
   */
  holdStop(link, dt) {
    const { limits } = link.def;
    if (link.type !== 'hinge' || !limits || !link.joint || link.loose) return;
    const [lo, hi] = limits;
    const q = this.q[link.index];
    const p = link.parentBody, c = link.body;
    const axis = p.dirToWorld(link.axis);
    const rate = dot(sub(c.ang, p.ang), axis);
    const stop = (end, way) => {
      const beyond = (q - end) * way;                                    // rad past it, below zero: still to go
      const slack = Math.abs(end) > WIDE ? 0 : 0.05;
      const most = beyond > slack ? -0.2 * (beyond - slack) / dt : slack ? Infinity : -beyond / dt;
      const over = rate * way - most;
      if (!(over > 0)) return;
      this.stopHinge(link, -way * over);
    };
    stop(hi, 1);
    stop(lo, -1);
  }

  /**
   * Changes how fast a hinge turns, by a blow between its two sides. The pin keeps them together meanwhile, and what
   * goes through it is worked out here: left to the engine, a light arm would first get a speed it never has.
   */
  stopHinge({ body: c, parentBody: p, axis, at, extra }, change) {
    // Level: square to the axis. The two sides are turned about it against each other, so both are read as p sees them.
    const x = normalize(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0])), y = cross(axis, x);
    const level = (body) => { const r = p.dirToLocal(body.dirToWorld(sub(at, body.comLocal))); return [dot(r, x), dot(r, y)]; };
    const [cx, cy] = level(c), [px, py] = level(p);
    const ci = 1 / (c.inertiaAbout(axis) + extra), pi = 1 / p.inertiaAbout(axis), m = 1 / c.mass + 1 / p.mass;
    // The force in the pin for a turn of 1: whatever keeps the speeds of both sides equal there.
    const a = m + ci * cy * cy + pi * py * py, b = -ci * cx * cy - pi * px * py, d = m + ci * cx * cx + pi * px * px;
    const ex = ci * cy + pi * py, ey = -ci * cx - pi * px, det = a * d - b * b;
    const fx = (d * ex - b * ey) / det, fy = (a * ey - b * ex) / det;
    const l = change / (ci * (1 + cx * fy - cy * fx) + pi * (1 + px * fy - py * fx));
    const pin = p.dirToWorld(add(mul(x, fx * l), mul(y, fy * l))), turn = mul(p.dirToWorld(axis), l), where = c.toWorld(at);
    c.twist(turn);
    c.impulse(pin, where);
    p.twist(mul(turn, -1));
    p.impulse(mul(pin, -1), where);
  }

  touching(a, b) {
    const p = this.limbBits.get(a.index), q = this.limbBits.get(b.index);
    return (this.touchBits.get(a.index) & this.touchBits.get(b.index)) > 0 || !!(p && q && (p.own & q.others) && (q.own & p.others));
  }

  addPin(def) {
    const a = this.links[def.a], b = this.links[def.b];
    if (!a || !b || a.body === b.body) return;
    // Robots are assembled with every link in its rest pose, so one point serves both sides. A rope
    // runs between two different points.
    const at = toUnits(def.at), axis = xyz(normalize(def.axis ?? [0, 1, 0]));
    const { JointData } = RAPIER;
    let data;
    if (def.type === 'ball') data = JointData.spherical(at, at);
    else if (def.type === 'slide') data = JointData.prismatic(at, at, axis);
    else if (def.type === 'rope') data = JointData.rope(Math.max(def.length ?? 0.1, 0.01) * UNIT, at, toUnits(def.at2 ?? def.at));
    else data = JointData.revolute(at, at, axis);
    const joint = this.box.world.createImpulseJoint(data, a.body.rb, b.body.rb, true);
    joint.setContactsEnabled(this.touching(a, b));
    this.pins.push({ def, a, b, joint, seats: [seatOf(a, def.at), seatOf(b, def.type === 'rope' ? def.at2 ?? def.at : def.at)] });
  }

  /** Lets a link go: its axle broke or its latch opened. */
  freeLink(link) {
    if (link.joint) {
      this.box.world.removeImpulseJoint(link.joint, true);
      link.joint = null;
    }
    link.loose = true;
  }

  /** A pin goes with the part it sits in, a crank's throw or a rod's eye. gone: the items that have come off. */
  unpin(gone) {
    this.pins = this.pins.filter((pin) => {
      if (!pin.seats.some((i) => gone.has(i))) return true;
      this.box.world.removeImpulseJoint(pin.joint, true);
      return false;
    });
  }

  // --- each step -----------------------------------------------------------------------------

  /** Speeds and angles of every link relative to its parent, for the drivetrain and the driver. */
  readMotion() {
    for (const link of this.links) {
      const i = link.index;
      if (link.spin) {
        this.w[i] = link.spin.rate;
        this.q[i] = link.spin.angle;
      } else if (link.parent && !link.loose && link.joint) this.readJoint(link, i);
      else this.w[i] = link.rotor ? dot(link.body.ang, link.body.dirToWorld(link.axis)) : 0;
    }
  }

  readJoint(link, i) {
    const p = link.parentBody ?? link.parent.body, c = link.body;
    const axis = p.dirToWorld(link.axis);
    if (link.type === 'slide') {
      const at = c.toWorld(link.at);
      this.q[i] = dot(sub(at, p.toWorld(link.at)), axis);
      this.w[i] = dot(sub(c.velocityAt(at), p.velocityAt(at)), axis);
      return;
    }
    const rel = quatMul([-p.quat[0], -p.quat[1], -p.quat[2], p.quat[3]], c.quat);
    const now = 2 * Math.atan2(dot([rel[0], rel[1], rel[2]], link.axis), rel[3]);
    this.w[i] = dot(sub(c.ang, p.ang), axis);
    const turns = Math.round((this.q[i] - now) / TAU);
    this.q[i] = now + turns * TAU;
  }

  /** Torques from motors, forces from rams, springs and ropes. dt in seconds. */
  drive(result, dt) {
    if (!result) return;
    for (const link of this.links) {
      const i = link.index;
      const extra = result.inertia?.[i] ?? 0;
      this.setArmature(link, extra);
      link.geared = result.geared?.[i] === 1 && !link.spin;
      const t = result.torque?.[i] ?? 0;
      const back = result.react?.[i] ?? -t;
      const some = this.easing(link) * dt;
      if ((t || back) && Number.isFinite(t) && Number.isFinite(back)) this.turnLink(link, t * some, back * some);
    }
    this.pushes = result.pins ?? [];
  }

  /**
   * Rams, springs and ropes between two pins. They push after the blows and the grip are worked out and just before
   * the engine's step: until the joints have had their say, a light leg on a strong ram has a speed it never gets,
   * and a floor that it stands on would be hit with that.
   */
  pushPins(dt) {
    for (const pin of this.pushes ?? []) this.pushPin(pin, dt);
    this.pushes = null;
    for (const link of this.links) if (link.def.limits) this.holdStop(link, dt);
  }

  setArmature(link, extra) {
    if (!Number.isFinite(extra)) return;
    if (link.spin) { link.spin.extra = extra; return; }
    if (Math.abs(extra - link.extra) <= 0.05 * link.extra + 1e-9) return;
    link.extra = extra;
    if (link.parent && link.type !== 'slide') this.weigh(link.body);
  }

  /**
   * Angular impulse on a link about its axis, with the reaction on what carries it. With gears the
   * two aren't equal: the chassis feels the motor's rotor speeding up, too.
   */
  turnLink(link, l, back = -l) {
    if (link.spin) {
      const [change, kept] = this.settledTurn(link, l / link.spin.inertia);
      link.spin.w += change;
      link.body.twist(mul(link.spin.worldAxis, back * kept));
      return;
    }
    if (!link.joint) return;
    const p = link.parentBody;
    const axis = p.dirToWorld(link.axis);
    // Whatever pushes, no link gets more than its full speed in a single step. This only ever
    // matters for very light links on stiff springs, which would otherwise shake themselves apart.
    const heft = link.type === 'slide'
      ? link.body.mass * this.box.fastest
      : (link.body.inertiaAbout(link.axis) + link.extra) * MOST_RATE;
    if (Math.abs(l) > heft) { back *= heft / Math.abs(l); l = Math.sign(l) * heft; }
    if (link.type === 'slide') {
      const at = link.body.toWorld(link.body.comLocal);
      link.body.impulse(mul(axis, l), at);
      p.impulse(mul(axis, back), at);
      return;
    }
    link.body.twist(mul(axis, l));
    p.twist(mul(axis, back));
  }

  // A strong motor on a very light wheel wants to brake it past standstill within one step, then back
  // past it in the next, harder each time. A real one would settle. So one step may turn a rotor
  // round to half its speed at most (or to a fifth of its full speed, which is how motors reverse).
  // Returns the change of speed and the share of the torque that was used.
  settledTurn(link, change) {
    const w = link.spin.w, after = w + change;
    if (!change || w * after >= 0) return [change, 1];
    const full = Math.max(link.def.topRpm ?? 0, 60) * TAU / 60;
    const most = Math.max(Math.abs(w) / 2, full / 5);
    if (Math.abs(after) <= most) return [change, 1];
    const allowed = Math.sign(after) * most - w;
    return [allowed, allowed / change];
  }

  /** A force between a pin on the parent and a pin on the link, along the line between them. */
  pushPin({ drive, link, force }, dt) {
    const { drives } = this.robot;
    const def = typeof drive === 'object' ? drive : drives[drive] ?? drives.find((d) => d.id === drive);
    const l = this.links[typeof link === 'number' ? link : def?.to];
    if (!def?.base || !def?.tip || !l || !Number.isFinite(force) || l.loose || !l.parent) return;
    const from = this.links[def.fromLink] ?? l.parent;
    const fromBody = from === l ? l.parentBody ?? l.parent.body : from.body;
    const base = fromBody.toWorld(def.base);
    const tip = l.body.toWorld(def.tip);
    const gap = sub(tip, base);
    if (length(gap) < 1e-4) return;
    const j = mul(normalize(gap), force * dt);
    l.body.impulse(j, tip);
    fromBody.impulse(mul(j, -1), base);
  }

  /** Gyroscopic effect of the rotors, magnets, shaking, and turning the rotors on. */
  turnRotors(dt) {
    for (const body of this.bodies) {
      if (!body.spins.length) continue;
      this.gyro(body, dt);
      for (const spin of body.spins) {
        this.shake(spin, dt);
        spin.angle += spin.rate * dt;
      }
    }
    for (const link of this.links) {
      if (!link.rotor) continue;
      // A leg on a crank turns against the crank and not against the box, a flail the other way round.
      // Neither sweeps a circle about its own pin. Nor does the leg when the whole machine tumbles: seen from the
      // chassis it still doesn't turn.
      const axis = link.body.dirToWorld(link.axis);
      const inBox = dot(link.body.ang, axis), onFrame = inBox - dot(this.frame.ang, axis);
      const tip = Math.min(Math.abs(this.w[link.index]), Math.abs(inBox), Math.abs(onFrame)) * (link.def.radius ?? 0.1);
      // And a jolt is no turn: it has to have gone half way round without turning back.
      const { rotor } = link;
      rotor.gone = Math.sign(onFrame) === Math.sign(rotor.gone ?? 0) ? rotor.gone + onFrame * dt : onFrame * dt;
      this.setRotorFast(link, rotor.fast ? tip > 0.7 * SLOW_TIP : tip > SLOW_TIP && Math.abs(rotor.gone) > Math.PI);
    }
    this.pullMagnets(dt);
  }

  // What hangs on a fast rotor (a flail, a hinged tooth) goes round in a circle, and the engine takes
  // that circle in straight pieces: after each it pulls the thing back onto its pin, and the momentum
  // that pointed outwards is gone. At 1500 rpm that braked a flail rotor with four kilowatts.
  // For a light thing on a heavy rotor the loss is the cosine of the angle of one piece; for heavier
  // ones it is a share of that, which depends on the masses and is measured as it runs. A step with a
  // collision in it measures something else, so the middle one of many readings counts.

  /** Just before the engine's step: how much the rotors that carry others are swinging round. */
  markOrbits(dt) {
    for (const link of this.links) {
      if (!link.rotor || !link.joint) continue;
      const axis = link.body.dirToWorld(link.axis);
      const rate = dot(link.body.ang, axis);
      const piece = Math.abs(rate) * dt / this.substeps;
      link.orbit = null;
      if (piece < 0.004 || piece > 0.3 || link.loose || this.pinned(link)) continue;
      const group = this.links.filter((l) => l === link || this.hangsOn(l, link));
      const orbit = { group, axis, rate, centre: link.body.toWorld(link.at), gain: Math.cos(piece) ** -this.substeps - 1 };
      orbit.before = swing(orbit);
      link.orbit = orbit;
    }
  }

  /** Just after it: gives back what cutting corners has cost. */
  keepOrbits(dt) {
    for (const link of this.links) {
      const { orbit } = link;
      if (!orbit) continue;
      const now = swing(orbit);
      const should = orbit.gain * now.round;
      if (Math.abs(should) < 1e-9) continue;
      const readings = link.readings ??= [];
      readings.push((orbit.before.all + orbit.before.fall * dt - now.all) / should);
      if (readings.length > 15) readings.shift();
      const share = clamp([...readings].sort((a, b) => a - b)[readings.length >> 1], 0, 1);
      const drift = link.body.velocityAt(orbit.centre);
      for (const { body } of orbit.group) pushOn(body, orbit, drift, share);
    }
  }

  /**
   * How much throttle a rotor with loose beaters or hinged teeth can use. Each of these is a body of its own, and the
   * engine lets none go faster than `box.fastest`. A motor that wants more pulls against that wall without end, and
   * what it pulls with turns the chassis: once tipped, that kept the machine dancing from wheel to wheel. (0.87: without a
   * load it runs about a ninth faster than the paper says.)
   */
  speedLimits() {
    if (this.tops) return this.tops;
    this.tops = [];
    for (const link of this.links) {
      const top = link.rotor && link.joint ? (link.def.topRpm ?? 0) * Math.PI / 30 : 0;
      if (!top) continue;
      const out = Math.max(0, ...this.links.filter((l) => this.hangsOn(l, link)).map(({ body }) => {
        const r = sub(body.com, link.body.toWorld(link.at)), axis = link.body.dirToWorld(link.axis);
        return length(sub(r, mul(axis, dot(r, axis))));
      }));
      if (out * top > 0.87 * this.box.fastest) this.tops.push([link.id, 0.87 * this.box.fastest / (out * top)]);
    }
    return this.tops;
  }

  hangsOn(link, rotor) {
    if (!link.joint || link.loose || link.body === rotor.body || this.pinned(link)) return false;
    for (let l = link.parent; l; l = l.parent) if (l === rotor) return true;
    return false;
  }

  pinned(link) { return this.pins.some((p) => p.a === link || p.b === link); }

  // I dΩ/dt = H × Ω for the angular momentum H the rotors carry. Solved at the midpoint, so that
  // whatever the step does, the rotor never adds energy to the body: it only turns Ω.
  gyro(body, dt) {
    let h = [0, 0, 0];
    for (const s of body.spins) h = addScaled(h, s.worldAxis, s.own * s.w);
    if (dot(h, h) < 1e-12) return;
    const k = dt / 2;
    const cols = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => body.invI(cross(h, e)));
    const m = [
      1 - k * cols[0][0], -k * cols[1][0], -k * cols[2][0],
      -k * cols[0][1], 1 - k * cols[1][1], -k * cols[2][1],
      -k * cols[0][2], -k * cols[1][2], 1 - k * cols[2][2],
    ];
    const rhs = addScaled(body.ang, body.invI(cross(h, body.ang)), k);
    const rates = body.spins.map((s) => s.w);
    body.ang = matVec(matInverse(m), rhs);
    body.spins.forEach((s, i) => { s.w = rates[i]; });
    body.dirty = true;
  }

  // A rotor that has lost a tooth pulls its axle round with m·e·ω². What it gives the body comes
  // out of its own rotation. Above a few times the machine's weight the bearings and the frame
  // give way elastically, which is where the cap comes from.
  shake(spin, dt) {
    const off = spin.wobble ? add(spin.imbalance, spin.wobble) : spin.imbalance;      // a bent axle carries it out of true
    const e = length(off);
    const w = spin.rate;
    if (e < 1e-5 || Math.abs(w) < 20) return;
    const b = spin.body;
    const turn = quatToMat(quatFromAxis(spin.axis, spin.angle));
    const dir = b.dirToWorld(matVec(turn, mul(off, 1 / e)));
    const force = Math.min(e * w * w, 4 * 9.81 * b.mass);
    const before = b.energy();
    b.impulse(mul(dir, force * dt), spin.centre);
    const gained = b.energy() - before;
    const left = Math.max(0, spin.w * spin.w - 2 * Math.max(gained, 0) / spin.inertia);
    spin.w = Math.sign(spin.w) * Math.sqrt(left);
  }

  // Magnets lose their pull with the gap to the steel floor. The catalogue names it at a gap of a millimetre: touching
  // the floor it is twice that, at 3 mm a third.
  pullMagnets(dt) {
    for (const { item, pull, rated } of this.magnets) {
      if (item.off || item.dead) continue;
      const low = item.hulls[0];
      if (!low) continue;
      const p = item.body.toWorld([low.centre[0], low.centre[1], low.min[2]]);
      const gap = Math.max(0, p[2]);
      if (gap > 0.03) continue;
      item.body.impulse([0, 0, -magnetPull(pull, rated, gap) * dt], p);
    }
  }

  /** Poses the true shape of slow, gappy rotors and tells which way they are being treated. */
  poseRotors() {
    for (const body of this.bodies) {
      for (const spin of body.spins) {
        if (!spin.posed) continue;
        const tip = Math.abs(spin.rate) * spin.reach;
        const on = spin.posed.on ? tip < SLOW_TIP * 1.3 : tip < SLOW_TIP;
        if (on !== spin.posed.on) {
          spin.posed.on = on;
          for (const c of spin.posed.colliders) this.box.enable(c, on);
        }
        if (!on || spin.posed.angle === spin.angle) continue;                    // it stands: its shapes ride along with the body
        spin.posed.angle = spin.angle;
        const q = quatFromAxis(spin.axis, spin.angle);
        const t = sub(spin.at, matVec(quatToMat(q), spin.at));
        for (const c of spin.posed.colliders) {
          c.setRotationWrtParent(xyzw(q));
          c.setTranslationWrtParent(toUnits(t));
        }
      }
    }
  }

  /**
   * A flywheel that is geared to a crank is added to the inertia of the crank (setArmature), and the engine takes that for
   * something that turns in empty space. It turns against the chassis: when the crank is braked the teeth push the chassis
   * round, and when the chassis pitches the crank goes with it. So what the step did to the two is shared out once more,
   * with the wheel between them. L is what the wheel weighs at the crank.
   */
  gears(link) {
    const { body: crank, parentBody: chassis, extra: L } = link;
    if (!link.joint || !chassis || !(L > 0)) return;
    const axis = chassis.dirToWorld(link.axis), turned = (b) => dot(axis, sub(b.ang, b.angBefore));
    const I = crank.inertiaAbout(link.axis), C = chassis.inertiaAbout(link.axis), a = turned(crank), b = turned(chassis);
    const both = I * (C + L) - L * L, x = (I * a * (C + L) + L * C * b) / both, y = (I * C * b + L * I * a) / both;
    crank.twist(mul(axis, I * (x - a)));
    chassis.twist(mul(axis, C * (y - b)));
  }

  /**
   * Keeps numbers inside what a robot can do. Only after the engine's step, when the joints have passed on what
   * pushed a link: slowing a link before that would leave the frame with the reaction to a push that never came,
   * and a leg against its stop with the ram on it drove the whole machine through the air.
   */
  tame() {
    for (const link of this.links) if (link.geared) this.gears(link);
    for (const body of this.bodies) {
      const v = length(body.vel), w = length(body.ang);
      const most = body.link?.rotor ? MOST_RATE : tumbleLimit(body, Math.min(MAX_TURN / this.scale.L, MOST_RATE));
      if (v > this.box.fastest) { body.vel = mul(body.vel, this.box.fastest / v); body.dirty = true; }
      if (w <= most) continue;
      const { link } = body;
      const slower = mul(body.ang, most / w - 1);
      const carrier = link?.joint && !link.loose ? link.parentBody ?? link.parent?.body : null;
      if (carrier) carrier.twist(mul(body.spun(slower), -1));     // like a brake between the two: nothing is lost on the way
      body.ang = add(body.ang, slower);
      body.dirty = true;
    }
  }

  // --- driving -------------------------------------------------------------------------------

  // What each wheel does for the machine: where it touches, which way it pushes, how fast its rim
  // can go. Any layout works: the wheels are asked what they can do, nothing is assumed.
  findWheels() {
    const driven = new Set((this.robot.drives ?? []).filter((d) => d.to != null).flatMap((d) => d.both ?? [d.to]));
    const listed = this.robot.footprint?.wheels;
    this.wheels = [];
    for (const link of this.links) {
      const { def } = link;
      if (def.type !== 'spin' || !driven.has(def.index)) continue;
      if (listed ? !listed.includes(def.index) : !def.wheel) continue;
      const tyre = link.items.find((i) => i.def.kind === 'wheel') ?? link.items[0];
      const spec = tyre?.def.spec ?? {};
      this.wheels.push({
        link, spec, radius: def.track?.r || def.radius || (spec.radius ?? 50) / 1000,
        top: Math.max(def.topRpm ?? 0, 60) * TAU / 60,
        type: spec.type ?? 'plain',
        roller: rollerAxis(tyre, link, this.isMirrored(tyre)),
      });
    }
  }

  isMirrored(item) {
    return this.robot.design?.items?.find((i) => i.id === item?.id)?.mirror === 'y';
  }

  /**
   * Splits throttle, turn and strafe (each −1..1) over the wheels, −1..1 each.
   * Turning works by speeds: every wheel gets the rim speed its spot would have if the machine
   * moved as asked, and the whole is scaled so that no wheel is asked for more than it has.
   */
  mix(throttle, turn, strafe, out = this.wheelOrders) {
    out.fill(0);
    const wheels = this.wheels.filter((w) => !w.link.loose);
    if (!wheels.length) return out;
    const up = this.frame.dirToLocal([0, 0, 1]);
    const flipped = up[2] < 0 ? -1 : 1;
    const n = [0, 0, flipped];
    const mid = this.frame.comLocal;
    // Upside down, "forward" is still +X, but the machine's left is on the other side.
    const wants = [
      [[1, 0, 0], 0], [[0, 0, 0], 1], [[0, flipped, 0], 0],
    ];
    const basis = wants.map(([v, w]) => {
      const rates = wheels.map((wheel) => this.rimRate(wheel, v, mul([0, 0, flipped], w), n, mid) / wheel.top);
      const most = Math.max(...rates.map(Math.abs));
      return rates.map((r) => (most > 1e-9 ? r / most : 0));
    });
    const sum = wheels.map((_, i) => throttle * basis[0][i] + turn * basis[1][i] + strafe * basis[2][i]);
    const most = Math.max(1, ...sum.map(Math.abs));
    wheels.forEach((w, i) => { out[w.link.index] = sum[i] / most; });
    return out;
  }

  /**
   * Which way its driver wants the machine to go: level, in the box, at most 1 long. Read off the orders of the
   * wheels, or off throttle and strafe for what walks. null when it was built with neither: a machine that hops
   * about by its weapon wants what it does.
   */
  wishFor(throttle, strafe) {
    const moves = this.robot.design?.driver?.moves;
    if (!this.wheels.length && !moves) return null;
    let sum = [0, 0, 0];
    const n = [0, 0, this.up() < 0 ? -1 : 1];
    let count = 0;
    for (const { link } of this.wheels) {
      if (link.loose) continue;
      sum = addScaled(sum, cross(link.axis, n), this.wheelOrders[link.index]);
      count++;
    }
    if (count) sum = mul(sum, 1 / count);
    // Rollers and legs go where throttle and strafe say, whichever way each of them turns.
    if (moves || this.wheels.some((w) => w.type !== 'plain')) sum = add(sum, [throttle, strafe, 0]);
    const out = this.frame.dirToWorld(sum);
    return [out[0], out[1], 0];
  }

  /** Is anything pushing the links it gets about with? */
  noteEffort(torque) {
    const moves = this.robot.design?.driver?.moves;
    this.movers ??= this.links.filter((l) => this.wheels.some((w) => w.link === l) || Object.values(moves ?? {}).some((m) => l.id in (m ?? {})));
    if (this.movers.some((l) => !l.loose && Math.abs(torque?.[l.index] ?? 0) > 0.01)) this.lastEffort = this.box.time;
  }

  // Wheel speed (rad/s) that lets the machine move with velocity v and turn rate w (its frame).
  rimRate({ link, radius, type, roller }, v, w, n, mid) {
    const at = add(link.at, mul(n, -radius));
    const here = add(v, cross(w, sub(at, mid)));
    const forward = cross(link.axis, n);          // the way the machine goes when the wheel turns +
    const flat = length(forward);
    if (flat < 0.3) return 0;                     // lying on its side: it can't drive
    let grips = mul(forward, 1 / flat);
    if (type === 'mecanum') {
      // A roller turns freely about its own axis, so it only holds along that axis.
      const rollerHere = n[2] < 0 ? mirrorRoller(roller, link.axis) : roller;
      grips = normalize(reject(rollerHere, n), grips);
    }
    const share = dot(grips, forward);
    if (Math.abs(share) < 0.1) return 0;
    return dot(here, grips) / (radius * share);
  }

  // --- what the driver knows -----------------------------------------------------------------

  heading() {
    const f = this.frame.dirToWorld([1, 0, 0]);
    // Standing on its nose or tail, the belly or lid tells the direction better.
    if (Math.hypot(f[0], f[1]) < 0.15) {
      const z = this.frame.dirToWorld([0, 0, -Math.sign(f[2])]);
      return Math.atan2(z[1], z[0]);
    }
    return Math.atan2(f[1], f[0]);
  }

  up() { return this.frame.rot[8]; }

  /** How it lies, in words that go after "it was" and "it came to rest". */
  lies() {
    const [nose, left, up] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => this.frame.dirToWorld(a)[2]);
    const most = Math.max(Math.abs(nose), Math.abs(left), Math.abs(up));
    if (most === Math.abs(up)) return up > 0 ? 'the right way up' : 'upside down';
    if (most === Math.abs(nose)) return nose < 0 ? 'on its nose' : 'on its tail';
    return left < 0 ? 'on its left side' : 'on its right side';
  }

  sense(other, power) {
    const f = this.frame;
    const heading = this.heading();
    const ahead = [Math.cos(heading), Math.sin(heading), 0];
    const g = power?.gauges?.() ?? {};
    const links = {};
    for (const link of this.links) {
      if (!link.parent) continue;
      const i = link.index;
      const slide = link.type === 'slide';
      links[link.id] = {
        rpm: slide ? 0 : this.rateOf(link) * 60 / TAU,
        angle: slide ? 0 : link.type === 'spin' ? this.q[i] * 360 / TAU % 360 : this.q[i] * 360 / TAU,
        pos: slide ? this.q[i] * 1000 : 0,
        speed: slide ? this.w[i] : 0,
        power: this.commands[i] || this.wheelOrders[i] || 0,
        ...this.stateOf(link, power),
        load: g.load?.[link.id] ?? 0,
      };
    }
    const motors = {};
    for (const [id, m] of Object.entries(g.motors ?? {})) {
      motors[id] = Array.isArray(m) ? { amps: m[0], temp: m[1], ok: m[2] ?? !this.isDead(id) } : m;
    }
    return {
      x: f.com[0], y: f.com[1], z: f.com[2],
      heading: heading * 360 / TAU,
      vx: f.vel[0], vy: f.vel[1], vz: f.vel[2],
      speed: dot(f.vel, ahead),
      spin: f.ang[2] * 360 / TAU,
      up: this.up(),
      battery: g.charge ?? 1, volts: g.volts ?? 0, gas: g.gas ?? 0, bar: g.bar ?? 0,
      hurt: this.hurt, lost: [...this.lost],
      ...power?.senses?.(), motors, links, stuck: this.stuck, idle: this.idle, jammed: this.jammed, count: this.counted, out: this.out,
      front: this.robot.design?.driver?.front ?? 0,
      name: this.robot.name,
    };
  }

  /**
   * How fast a link has turned since it was last asked, rad/s. Rods and cranks between several pins tremble within a
   * step, and what they do at one instant says nothing about where they go.
   */
  rateOf(link) {
    const i = link.index;
    if (link.type !== 'hinge' || link.loose) return this.w[i];
    const { time } = this.box;
    const last = link.seen;
    if (last && time - last.t < 1e-4) return last.w;
    const w = last && time - last.t < 0.1 ? (this.q[i] - last.q) / (time - last.t) : this.w[i];
    link.seen = { t: time, q: this.q[i], w };
    return w;
  }

  // What is wrong with a link and whether it is fit for work. Volts sag for a moment under every hard push: only what lasts
  // a quarter of a second is told.
  stateOf(link, power) {
    const now = this.box.time, state = linkState(this, power, link);
    if (state !== link.trouble) { link.trouble = state; link.troubled = now; }
    const why = /current|signal/.test(state ?? '') && now - link.troubled < 0.25 ? null : state;
    return { ok: !why, why };
  }

  isDead(id) { return this.items.some((i) => i.id === id && (i.dead || i.off)); }

  /** Adds what this machine can see of another: distance, gap, bearing, facing. */
  sight(me, them, other) {
    const dx = them.x - me.x, dy = them.y - me.y;
    const away = Math.hypot(dx, dy);
    const toThem = Math.atan2(dy, dx) * 360 / TAU;
    them.distance = Math.hypot(dx, dy, them.z - me.z);
    them.bearing = wrap(toThem - me.heading - frontOf(me));
    them.facing = wrap(toThem + 180 - them.heading - frontOf(them));
    const dir = away > 1e-6 ? [dx / away, dy / away, 0] : [1, 0, 0];
    them.gap = Math.max(0, away - this.extent(dir) - other.extent(mul(dir, -1)));
    return them;
  }

  /** How far the machine reaches from its centre in a level direction (m). */
  extent(dir) {
    let best = 0;
    const c = this.frame.com;
    for (const body of this.bodies) {
      if (body.loose) continue;
      const d = body.dirToLocal(dir);
      const base = dot(sub(body.pos, c), dir);
      if (base + body.along(d) <= best) continue;                    // of a machine with twenty links most lie between the outermost
      for (const item of body.items) if (!item.link.virtual) for (const h of item.hulls) best = furthest(h, base, d, best);
      for (const spin of body.spins) for (const c2 of spin.colliders) {
        const o = this.box.owners.get(c2.handle);
        if (o) best = furthest(o.hull, base, d, best);
      }
    }
    return best;
  }

  /** No less than extent() says, and nearly for nothing: by the blocks round the shapes of each body. */
  reaches(dir) {
    let best = 0;
    for (const body of this.bodies) if (!body.loose) best = Math.max(best, dot(sub(body.pos, this.frame.com), dir) + body.along(body.dirToLocal(dir)));
    return best;
  }

  energy() {
    let e = 0;
    for (const b of this.bodies) {
      e += b.energy() + b.mass * 9.81 * b.com[2];
      for (const s of b.spins) e += s.energy();
    }
    return e;
  }

  /** The item of a rotor nearest to a world point (which tooth, which wheel). */
  itemOnSpin(spin, p) {
    const local = spin.body.toLocal(p);
    const back = quatToMat(quatFromAxis(spin.axis, -(spin.angle ?? 0)));
    const q = add(spin.at, matVec(back, sub(local, spin.at)));
    return nearestItem(spin.link.items.filter((i) => !i.off || i.body === spin.body), q);
  }
}

// ---------------------------------------------------------------------------------------------
// Helpers.

/** Does any corner of a hull lie further out along d (its own frame) than `best`, counted from `base`? → how far the furthest does */
function furthest(h, base, d, best) {
  const p = h.points, { centre: m } = h, x = d[0], y = d[1], z = d[2];
  if (base + (m[0] * x + m[1] * y + m[2] * z) + h.reach <= best) return best;
  for (let i = 0; i < p.length; i += 3) {
    const s = base + p[i] * x + p[i + 1] * y + p[i + 2] * z;
    if (s > best) best = s;
  }
  return best;
}

/** N, for a magnet that pulls `pull` at the gap `rated` (m). */
export const magnetPull = (pull, rated, gap) => pull * ((0.0015 + rated) / (0.0015 + Math.max(gap, 0.0002))) ** 2;

// Angular momentum of a rotor and all that hangs on it about its axis: `all` of it, the part from going
// `round`, and how fast gravity changes it (`fall`).
function swing({ group, axis, centre }) {
  let round = 0, own = 0, fall = 0;
  for (const { body } of group) {
    const arm = cross(axis, sub(body.com, centre));
    round += body.mass * dot(arm, body.vel);
    fall -= body.mass * 9.81 * arm[2];
    const a = body.dirToLocal(axis), w = body.dirToLocal(body.ang);
    own += dot(a, matVec(body.inertia, w));
  }
  return { all: round + own, round, fall };
}

function pushOn(body, { axis, rate, centre, gain }, drift, share) {
  const arm = cross(axis, sub(body.com, centre));               // m/s for every rad/s of the circle it runs on
  const size = dot(arm, arm);
  if (size < 1e-6) return;
  const own = dot(sub(body.vel, drift), arm) / size;             // rad/s it really goes round with
  if (own * rate <= 0 || Math.abs(own) < 0.5 * Math.abs(rate) || Math.abs(own) > 1.5 * Math.abs(rate)) return;
  body.vel = addScaled(body.vel, arm, own * gain * share);
  body.dirty = true;
}

// Which way the business end points. On its back the left side of a machine is on the right.
export const frontOf = (it) => ((it.up < 0 ? -1 : 1) * (it.front ?? 0));

export const wrap = (deg) => {
  const d = ((deg + 180) % 360 + 360) % 360 - 180;
  return d === -180 ? 180 : d;
};


const outer = (a) => [
  a[0] * a[0], a[0] * a[1], a[0] * a[2],
  a[1] * a[0], a[1] * a[1], a[1] * a[2],
  a[2] * a[0], a[2] * a[1], a[2] * a[2],
];

/** Identity minus a⊗a: the plane square to a. */
const crossPlane = (a) => matAdd([1, 0, 0, 0, 1, 0, 0, 0, 1], outer(a), -1);

/** The point on a rotor's axis nearest to p: where a turning part is, on average. */
function onAxis(p, spin) {
  return addScaled(spin.at, spin.axis, dot(sub(p, spin.at), spin.axis));
}

// Gears and a motor's rotor make a joint sluggish. Rapier has no such thing, so it is added to
// the moving body about the joint's axis.
function withArmature(inertia, link) {
  const own = dot(link.axis, matVec(inertia, link.axis));
  return matAdd(inertia, outer(link.axis), Math.min(link.extra, 1e4 * own));
}

export function nearestItem(items, p) {
  let best = null, least = Infinity;
  for (const item of items) {
    for (const h of item.hulls) {
      const d = h.depth(p[0], p[1], p[2]);
      if (d < least) { least = d; best = item; }
    }
  }
  return best ?? items[0] ?? null;
}

/**
 * N the eye of a ram or a spring holds on the pin it hangs on. 15 kN for everything that is not for oil. A ram for oil pushes with two to four times as
 * much itself, so there it is what is really in the way: the ram gives at what its maker says, a pin through its eye when it is cut on both sides of it.
 */
function eyeHolds({ def }, pin) {
  const given = def.spec?.medium === 'oil' || def.spec?.kind === 'oil' ? def.spec.breakN : null, d = pin.def.kind === 'shaft' ? pin.def.line?.d ?? pin.def.spec?.d : null;
  if (!given) return 15000;
  const cut = d ? 2 * (Math.PI / 4) * d * d * 0.58 * (pin.material?.yield ?? 235) : Infinity;
  return Math.max(15000, Math.min(given, cut));
}

// Distance from boxes round the parts is enough here: it picks which plate an axle sits in.
function nearestTo(items, p) {
  let best = null, least = Infinity;
  for (const item of items) {
    const { min, max } = item.box ??= boxOf(item.def.hulls);
    const d = Math.hypot(...p.map((x, k) => Math.max(min[k] - x, 0, x - max[k])));
    if (d < least) { least = d; best = item; }
  }
  return best;
}

function boxOf(hulls) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const h of hulls ?? []) {
    for (let i = 0; i < h.length; i++) {
      min[i % 3] = Math.min(min[i % 3], h[i]);
      max[i % 3] = Math.max(max[i % 3], h[i]);
    }
  }
  return { min, max };
}

const weightOf = (list) => list.reduce((sum, i) => sum + i.mass, 0);

/** Groups of items that are still connected to each other. */
export function islandsOf(items, jointsOf) {
  const left = new Set(items);
  const out = [];
  while (left.size) {
    const [first] = left;
    left.delete(first);
    const island = [first];
    for (let i = 0; i < island.length; i++) {
      for (const j of jointsOf(island[i])) {
        if (j.broken) continue;
        const next = j.a === island[i] ? j.b : j.a;
        if (left.delete(next)) island.push(next);
      }
    }
    out.push(island);
  }
  return out;
}

function nearestPair(some, others) {
  let best = { a: some[0], b: others[0], gap: Infinity };
  for (const a of some) {
    for (const b of others) {
      const gap = distance(a.com, b.com) - reachOf(a) - reachOf(b);
      if (gap < best.gap) best = { a, b, gap };
    }
  }
  return best;
}

const reachOf = (item) => Math.max(0.002, ...item.hulls.map((h) => h.reach));

// Direction of the rollers that touch the floor on a mecanum wheel, robot frame. `roller` is the
// angle between roller and wheel axis; a mirrored wheel has its rollers the other way.
function rollerAxis(item, link, mirrored) {
  const angle = (item?.def.spec?.roller ?? 45) * Math.PI / 180;
  const hand = mirrored ? -1 : 1;
  const roll = normalize(cross(link.axis, [0, 0, 1]), [1, 0, 0]);
  return add(mul(link.axis, Math.cos(angle)), mul(roll, hand * Math.sin(angle)));
}

const mirrorRoller = (roller, axis) => addScaled(mul(axis, 2 * dot(roller, axis)), roller, -1);

// ---------------------------------------------------------------------------------------------
// Shapes of a rotor, from the outline the compiler measured slice by slice.

const RING = 24;   // corners of the polygon that stands in for a circle

function ring(link, z, r, out) {
  const { e1, e2 } = axisFrame(link.axis);
  // Grow a little so that the flats of the polygon lie on the true radius on average.
  const R = r * 1.004;
  for (let k = 0; k < RING; k++) {
    const a = k / RING * TAU;
    const p = add(addScaled(link.at, link.axis, z), add(mul(e1, R * Math.cos(a)), mul(e2, R * Math.sin(a))));
    out.push(p[0], p[1], p[2]);
  }
}

function hullOfSlabs(link, slabs, radius) {
  const points = [];
  for (const s of slabs) {
    ring(link, s.from, radius(s), points);
    ring(link, s.to, radius(s), points);
  }
  return new Hull(new Float32Array(points));
}

function rotorShapes(link, machine) {
  const { def, outline } = link;
  const { sweep, radius } = outline ?? def;
  const itemOf = (s) => (outline ? outline.items[s?.item] : machine.byIndex.get(s?.item));
  const slabs = (sweep?.slabs ?? []).filter((s) => s.to > s.from && s.r > 0);
  const isWheel = !!def.wheel;
  const toothy = (s) => !isWheel && s.teeth > 0 && s.toothH > 0.0005;
  const materialAt = (s) => {
    const item = itemOf(s);
    return item ? item.material : materialOf(machine.robot, s?.material ?? link.items[0]?.def.material);
  };
  const reach = Math.max(radius ?? 0, ...slabs.map((s) => s.r), 0.005);
  const solid = [];
  const zones = [];

  if (!slabs.some(toothy)) {
    const list = sweep?.hulls?.length ? sweep.hulls.map(hullOf) : [];
    const good = list.filter((h) => h.ok);
    const material = materialAt(slabs.reduce((a, b) => (b.r > (a?.r ?? 0) ? b : a), null));
    if (good.length) for (const hull of good) solid.push({ hull, material });
    else if (slabs.length) solid.push({ hull: hullOfSlabs(link, slabs, (s) => s.r), material });
    else solid.push({ hull: hullOfSlabs(link, [{ from: -0.01, to: 0.01 }], () => reach), material });
    return { solid: solid.filter((s) => s.hull.ok), zones, reach };
  }

  for (const run of runsOf(slabs, toothy, materialAt)) {
    const biggest = run.reduce((a, b) => (b.r > a.r ? b : a));
    const material = materialAt(biggest);
    const inner = (s) => (toothy(s) ? rootOf(s) : s.r);
    const hull = hullOfSlabs(link, run, inner);
    if (hull.ok) solid.push({ hull, material });
    if (!toothy(biggest)) continue;
    const zone = {
      from: run[0].from, to: run.at(-1).to,
      r: biggest.r, toothH: biggest.toothH, toothW: biggest.toothW || 0.01,
      root: rootOf(biggest),
      teeth: Math.max(1, Math.round(biggest.teeth)),
      material, item: itemOf(biggest) ?? link.items[0],
      hull: hullOfSlabs(link, run, (s) => s.r),
      wear: 0, edges: { 1: { ...plain(), ...biggest.edge?.[1] }, '-1': { ...plain(), ...biggest.edge?.[-1] } },
    };
    Object.assign(zone, axisFrame(link.axis));
    zone.phases = toothAngles(zone, biggest);
    if (zone.hull.ok) zones.push(zone);
  }
  return { solid, zones, reach };
}

// Where somebody has sharpened it, as crestsOf wants it.
const groundOn = ({ def }) => (def.edges ?? []).flatMap(({ a, b, path = [a, b], radius, how }) => path.slice(1).map((q, k) => ({ a: path[k], b: q, radius, how })));

/** A tooth that has been cut shorter is as blunt as it was. was: the zones the same part had before. */
function wornAs(zone, was) {
  for (const z of was) {
    if (z.wear < zone.wear) continue;
    for (const k of ['wear', 'flat', 'ground', 'temper', 'crack']) zone[k] = z[k];
    for (const way of [1, -1]) {
      const { radius, told, made } = z.edges[way];
      zone.edges[way] = { ...zone.edges[way], radius: Math.max(radius, zone.edges[way].radius), told, made };
    }
  }
}

const rootOf = (s) => Math.max(s.r - s.toothH, 0.12 * s.r, 0.003);

/**
 * Where the teeth stand at angle 0: { back, front } edge of each tooth in radians, right-handed
 * about the axis from e1. The compiler measures them on the parts; without that they are spread evenly.
 */
function toothAngles(zone, slab) {
  const half = Math.min(zone.toothW / zone.r / 2, Math.PI / zone.teeth * 0.8);
  const mids = slab.angles?.length === zone.teeth
    ? slab.angles
    : Array.from({ length: zone.teeth }, (_, k) => k * TAU / zone.teeth);
  return mids.map((a) => ({ back: a - half, front: a + half }));
}

/** The frame tooth angles are measured in (the same choice as axisFrame in core/geometry.js). */
export function axisFrame(axis) {
  const from = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  const e1 = normalize(reject(from, axis));
  return { e1, e2: cross(axis, e1) };
}

/** The part of a link that a pin sits in: the smallest one around that point, or the nearest. */
function seatOf(link, at) {
  let best = null, least = Infinity;
  for (const item of link.items) {
    for (const h of item.def.sticker ? [] : item.hulls) {
      const off = Math.hypot(...at.map((x, k) => Math.max(h.min[k] - x, x - h.max[k], 0)));
      const score = off + 0.01 * Math.hypot(...at.map((_, k) => h.max[k] - h.min[k]));
      if (score < least) { least = score; best = item; }
    }
  }
  return best;
}
