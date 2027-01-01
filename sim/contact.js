// What happens where things touch: wheels gripping, spinning teeth biting, and hard knocks.
//
// Three parts:
//   Grip     friction of virtual spins (wheels, smooth discs) and the contact of slow, gappy rotors
//   Teeth    one blow per tooth that passes through something, from the real shapes
//   Knocks   collisions the physics engine solved, read back as impulses and energy
//
// Everything a robot touches with is a "mover": a Body, a Spin or the GROUND. All three know
// velocityAt(p), impulse(j, p) and give(j, p), so the same code works for a wheel on the floor,
// a wheel on the other robot, a tooth in a frame rail and a tooth in another rotor.

import {
  STEP, GROUND, RAPIER, add, sub, mul, addScaled, dot, cross, length, clamp, normalize, reject,
  perpendicular, vec, distance, matVec, quatToMat, quatFromAxis, UNIT, fromUnits,
} from './world.js';
import { costPerMm3 } from './sheet.js';
import * as Edge from '../core/edge.js';
import { plain } from '../core/edges.js';
import { solveRows, slipOf } from './rows.js';
import { hasItsWheel } from './pulse.js';
import { onBody } from './shelf.js';
import { scaleOf } from './scale.js';

const TAU = Math.PI * 2;

// --- constants with their reasons -------------------------------------------------------------

// A robot is not one rigid lump. Its frame rings at about 300 Hz (a bolted 13 kg machine half a
// metre long), so a blow has roughly half a period, 1.5 ms, to pull the whole machine along.
// Bigger machines ring slower, in proportion to their length.
export const FLEX_MS = 1.5;

// Steel sliding fast on metal. Dry friction falls with speed: 0.4 standing, about 0.2 at 50 m/s.
const SKID_FRICTION = 0.2;

// A cutting edge is pushed away from the work with about a third of the cutting force.
const THRUST = 0.3;

// Restitution of metal falls with impact speed as v^(-1/4) once it yields (from about 1 m/s).
const bounceAt = (e, v) => e * Math.min(1, (1 / Math.max(v, 0.01)) ** 0.25);

// MPa per unit of Brinell hardness: hardness is a pressure in kgf/mm².
export const HARDNESS_PA = 9.81e6;

// Below this closing speed a tooth pushes, it doesn't strike.
const STRIKE_SPEED = 1.5;       // m/s
const STRAYS = 5;               // J for each kg of the lighter machine that a piece on the wrong side may give in one step: what makes a round void (watch.js)
const SHOVE = 8;                // N s in one step that pushing and leaning can add to a knock (4 kN), for 13.6 kg
const KNOCK = 0.5;              // J, for 13.6 kg. Less than that is driving about

const smooth = (x, lo, hi) => {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------------------------

const slamsOf = (o) => o.machine?.slamsOf(o.item?.link ?? o.spin?.link ?? o.link) ?? Infinity;
const FLAT = 0.98;                  // cosine between a rotor's axis and a contact from which on it lies on its side
const WIDE = 0.005;                 // m from the middle of a contact to its edge that make it a wide one

export class Contacts {
  constructor(box, machines, damage) {
    this.box = box;
    this.machines = machines;
    this.damage = damage;
    this.marks = new Map();       // zone + target -> how deep the last tooth has cleared
    this.lastTouch = -1;          // time the two robots last touched
    this.held = new Map();
    this.stats = { strikes: 0, probes: 0, knocks: 0 };
  }

  flexOf(machine) { return machine ? FLEX_MS * Math.cbrt((machine.robot.mass || 13.6) / 13.6) : 0; }

  /** Everything that acts on velocities before the engine's step. */
  before(dt) {
    for (const m of this.machines) this.strike(m, dt);
    this.grip(dt);
  }

  // -------------------------------------------------------------------------------------------
  // Grip

  /** Reads contact pairs of one collider: calls back with the other side and world points. */
  pairsOf(collider, f) {
    const { world, owners } = this.box, near = owners.get(collider.handle)?.near;
    world.contactPairsWith(collider, (other) => {
      const owner = owners.get(other.handle);
      if (owner && (near || !owner.surface)) f(other, owner);          // a plane is a neighbour of everything (Box.nearBox)
    });
  }

  grip(dt) {
    const rows = [];
    for (const machine of this.machines) {
      for (const body of machine.bodies) {
        for (const spin of body.spins) this.rowsOfSpin(machine, spin, rows, dt);
      }
      machine.rubs.rows(rows, dt);                                       // a wheel against a plate of its own that was bent onto it (rub.js)
    }
    this.shareWeight(rows);
    this.lookAhead(rows);
    if (rows.length) solveRows(rows);
    this.pressed(rows);
    for (const r of rows) {
      if (!r.key) continue;
      this.held.set(r.key, r);
      r.after = slipOf(r);
      r.spot = sub(r.p, r.a.centre);
    }
  }

  /**
   * On more than three feet the weight can be shared out in many ways, and a rigid engine takes the first that
   * balances: 14 N on one wheel and 21 on its twin, with a machine that pulls to one side as the result. Real frames
   * and tyres give a little, all alike, and that settles it: of all the ways with the same total in the same place
   * the one with the smallest sum of squares. So the wheels grip with that share instead of the engine's.
   */
  shareWeight(rows) {
    const feet = new Map();
    for (const r of rows) {
      if (r.kind !== 'grip' || r.b !== GROUND || Math.abs(r.n[2]) < 0.99 || r.p[2] > 0.02) continue;
      const { body } = r.a;
      if (!feet.has(body)) feet.set(body, []);
      feet.get(body).push(r);
    }
    if (!feet.size) return;
    const { world, owners, floor, low } = this.box;
    for (const owner of low) {
      const { collider: other } = owner;
      const stand = other.isValid() && !(owner.spin && owner.kind === 'round') ? feet.get(owner.body) : null;
      if (!stand) continue;
      world.contactPair(floor, other, (m, flipped) => {
        const load = pressure(m, flipped ? owner : owners.get(floor.handle));
        if (load <= 0) return;
        let mid = [0, 0, 0];
        const n = m.numSolverContacts();
        for (let i = 0; i < n; i++) mid = add(mid, fromUnits(m.solverContactPoint(i)));
        stand.push({ p: mul(mid, 1 / n), load, other: true });
      });
    }
    for (const stand of feet.values()) if (stand.length > 3) shareOut(stand);
  }

  // Grip is worked out before the engine's step, and in that step weight and joints push the wheel
  // again. On a machine with arms or springs that push is the same every time, so something at rest
  // would creep. What the engine added last time is therefore counted in advance, as long as the wheel
  // held on (it needed less than its load allows). How much was added doesn't matter: the legs of a
  // machine on four springs weigh 300 g, and what a spring does to one of them in a step, until its
  // hinge and the frame have had their say, is a third of a metre a second.
  lookAhead(rows) {
    const old = this.held;
    this.held = new Map();
    for (const r of rows) {
      const last = r.key && old.get(r.key);
      if (last?.end && Math.hypot(last.j1, last.j2) < 0.95 * Math.min(last.mu1, last.mu2) * last.load) r.lead = sub(last.end, last.after);
    }
  }

  rowsOfSpin(machine, spin, rows, dt) {
    if (this.tread?.takes(spin)) { this.tread.rows(spin, rows, dt); return; }                 // a tyre that gives (tread.js)
    const first = rows.length;
    for (const collider of spin.colliders) {
      const mine = this.box.owners.get(collider.handle);
      if (!mine || mine.kind !== 'round') continue;
      this.pairsOf(collider, (other, owner) => {
        rows.push(...this.frictionRows(machine, spin, mine, collider, other, owner, dt));
      });
    }
    cushion(spin, rows.slice(first), dt);
    if (!spin.posed?.on) return;
    for (const zone of spin.zones) for (const target of machine.rubs.inTeeth(zone)) this.stopRow(spin, zone, target, rows, dt);
    for (const collider of spin.posed.colliders) {
      this.pairsOf(collider, (other, owner) => this.posedRows(spin, collider, other, owner, rows));
    }
  }

  // Friction of a wheel or a smooth rotor: the engine has found how hard it is pressed on (in its
  // last step), here the rim is made to stop slipping as far as that load allows. A disc that lies flat on something
  // rubs all over: two thirds of the way out on either side come to the same.
  frictionRows(machine, spin, mine, collider, other, owner, dt) {
    let load = 0;
    let at = null;
    let n = null;
    let out = null;
    this.box.world.contactPair(collider, other, (m, flipped) => {
      const solver = m.numSolverContacts();
      const sum = pressure(m, flipped ? owner : mine);
      if (sum <= 0) return;
      load += sum;
      n = vec(m.normal());
      let mid = [0, 0, 0];
      const spots = Array.from({ length: solver }, (_, i) => fromUnits(m.solverContactPoint(i)));
      for (const p of spots) mid = add(mid, p);
      at = mul(mid, 1 / solver);
      if (solver < 3 || Math.abs(dot(n, spin.worldAxis)) < FLAT) return;
      out = spots.map((p) => sub(p, at)).reduce((far, d) => (length(d) > length(far) ? d : far));
    });
    if (!at || load <= 1e-9) return [];
    const key = `${collider.handle}|${other.handle}`, who = { machine, spin, mine, owner };
    if (spin.wheel) this.rollingResistance(spin, load, dt);
    if (!out || length(out) < WIDE) return [this.frictionRow(who, key, at, n, load)];
    return [1, -1].map((side) => this.frictionRow(who, `${key}|${side}`, addScaled(at, out, side * 2 / 3), n, load / 2));
  }

  frictionRow({ machine, spin, mine, owner }, key, at, n, load) {
    const axis = spin.worldAxis;
    const swirl = reject(cross(axis, sub(at, spin.centre)), n);
    const t1 = normalize(swirl, perpendicular(n));
    const t2 = cross(n, t1);
    const wheel = machine.wheels?.find((w) => w.link === spin.link);
    const grip = this.gripOf(mine.material, owner, length(sub(spin.velocityAt(at), moverOf(owner).velocityAt(at)))) * (spin.worn ?? 1);
    const row = {
      key, a: spin, b: moverOf(owner), p: at, n, t1, t2, load,
      mu1: grip, mu2: grip, j1: 0, j2: 0, kind: 'grip',
    };
    if (wheel && wheel.type !== 'plain') freeRollers(row, wheel, spin, n);
    return row;
  }

  gripOf(material, owner, slip = 0) {
    // Rubber on metal grips like rubber on the floor; two hard things like the slippier one.
    const other = owner.material ?? owner.item?.material;
    if (material.grip > 0.6) return owner.surface ? material.grip : 0.9 * material.grip;
    const still = owner.surface ? material.grip : Math.min(material.grip, other?.grip ?? 0.3);
    // Hard things sliding fast run on a film of hot metal: half the friction from about 10 m/s.
    return still * (0.5 + 0.5 / (1 + (slip / 5) ** 2));
  }

  rollingResistance(spin, load, dt) {
    const drag = 0.02 * load * spin.reach / spin.inertia;
    const rate = spin.rate;
    spin.w -= Math.sign(rate) * Math.min(Math.abs(rate), drag);
  }

  // A slow bar or hammer is where it is drawn: keep others out of its real shape. The engine
  // refreshes contacts only every few millimetres, so the gap is taken between the two points it
  // found, where they are now.
  posedRows(spin, collider, other, owner, rows) {
    if (owner.kind === 'teeth' || (owner.kind === 'posed' && other.handle < collider.handle)) return;
    this.box.world.contactPair(collider, other, (m, flipped) => {
      const k = m.numContacts();
      const n = mul(vec(m.normal()), flipped ? 1 : -1);    // from the other thing towards the rotor
      for (let i = 0; i < k; i++) {
        const [l1, l2] = [fromUnits(m.localContactPoint1(i)), fromUnits(m.localContactPoint2(i))];
        const mine = onRotor(spin, flipped ? l2 : l1);
        const theirs = flipped ? l1 : l2;
        const p = owner.kind === 'posed' ? onRotor(owner.spin, theirs) : inWorld(owner, theirs);
        const depth = dot(sub(p, mine), n);
        if (depth < -0.0005) continue;
        const t1 = normalize(perpendicular(n)), b = moverOf(owner);
        rows.push({
          kind: 'press', a: spin, b, p, n, t1, t2: cross(n, t1), pair: [this.box.owners.get(collider.handle), owner],
          speed: Math.max(0, -dot(sub(spin.velocityAt(p), b.velocityAt(p)), n)),              // how fast they close
          // Things already inside are eased out at half a metre a second at most.
          push: clamp((depth - 0.0005) * 0.2 / STEP, 0, 0.5),
          mu1: this.gripOf(spin.link.items[0]?.material ?? { grip: 0.3 }, owner), j0: 0, j1: 0, j2: 0,
        });
      }
    });
  }

  /**
   * Whoever drives into a wall with a drum in front that stands still, hits it with the drum. The engine never sees that
   * blow, the rows above take it, so it is told from here like any other knock.
   */
  pressed(rows) {
    const pairs = new Map();
    for (const r of rows) {
      if (!r.pair || !(r.j0 > 0) || r.speed < 0.05) continue;
      const key = r.pair[1].body ?? r.pair[1].surface;
      let of = pairs.get(r.a);
      if (!of) pairs.set(r.a, of = new Map());
      if (!of.has(key)) of.set(key, []);
      of.get(key).push({ a: r.pair[0], b: r.pair[1], j: r.j0, p: r.p, n: r.n, spots: [r.p], speed: r.speed });
    }
    for (const of of pairs.values()) for (const parts of of.values()) this.tell(parts);
  }

  // -------------------------------------------------------------------------------------------
  // Teeth

  /** Lets every tooth that comes round in this step strike whatever has moved into its path. */
  strike(machine, dt) {
    for (const link of machine.links) {
      const rotor = link.spin ?? link.rotor;
      if (!rotor?.zones.length || rotor.posed?.on) continue;
      if (link.rotor && !link.rotor.fast) continue;
      const rate = machine.w[link.index] = link.spin ? link.spin.rate : machine.w[link.index];
      if (Math.abs(rate) * rotor.reach < 0.5) continue;
      for (const zone of rotor.zones) this.strikeZone(machine, link, zone, rate, dt);
    }
  }

  // A slow rotor runs against a part of its own machine that has been bent into its way, and stands.
  stopRow(spin, zone, target, rows, dt) {
    const { rate } = spin, frame = zoneFrame(spin.link, zone, rate);
    const path = this.probe(zone, frame, target);
    if (!path) return;
    let ahead = Infinity;
    for (const { front, back } of zone.phases) {
      const edge = frame.sense * ((frame.sense > 0 ? front : back) + spin.angle), wide = front - back;
      const gap = wrapAngle(path.entry - edge);
      if (gap > -wide - (path.exit - path.entry)) ahead = Math.min(ahead, gap);
    }
    if (ahead > Math.abs(rate) * dt + 0.002) return;
    const n = mul(frame.along(path.entry), -1), p = add(frame.c, mul(frame.at(path.entry), zone.r - path.depth / 2));
    const t1 = frame.axis;
    rows.push({
      kind: 'press', a: spin, b: target.mover, p, n, t1, t2: cross(n, t1),
      push: clamp(-ahead * zone.r * 0.2 / dt, 0, 0.5), mu1: 0.2, j0: 0, j1: 0, j2: 0,
    });
  }

  strikeZone(machine, link, zone, rate, dt) {
    const targets = this.targetsOf(zone, machine);
    if (!targets.length) return;
    const frame = zoneFrame(link, zone, rate);
    for (const target of targets) {
      const state = this.markOf(zone, target);
      const path = this.probe(zone, frame, target);
      if (!path) continue;
      const passes = toothPasses(link, zone, rate, path.entry, dt, state, this.box.time);
      state.seen = this.box.time;
      if (!passes) continue;
      this.blow({ machine, link, zone, rate, frame, target, path, passes, state, dt });
    }
  }

  // Who has got into the space the teeth sweep, and which of their convex pieces.
  targetsOf(zone, machine) {
    const found = new Map(machine.rubs.inTeeth(zone).map((t) => [t.key, t]));
    this.pairsOf(zone.collider, (other, owner) => {
      if (owner.machine === machine || owner.kind === 'posed' || !other.isEnabled()) return;
      const key = owner.spin ?? owner.body ?? owner.surface;
      let t = found.get(key);
      if (!t) found.set(key, t = { key, owner, mover: moverOf(owner), body: owner.body, pieces: [] });
      t.pieces.push(owner);
    });
    return [...found.values()];
  }

  markOf(zone, target) {
    let of = this.marks.get(zone);
    if (!of) this.marks.set(zone, of = new Map());
    let state = of.get(target.key);
    if (!state) of.set(target.key, state = { cleared: 0, spot: null, seen: -1 });
    // A groove that is in the shape by now needs no remembering (shapes.js).
    const shaped = target.body?.shaped ?? 0;
    if (state.shaped !== shaped) Object.assign(state, { shaped, cleared: 0 });
    return state;
  }

  /**
   * What is in the way of the tooth: how much of it, where the tooth goes in and which face it meets
   * there. Worked out exactly from the flat faces of the convex pieces, on four slices across the
   * width of the tooth and three rings across the depth of the bite.
   */
  probe(zone, f, target) {
    this.stats.probes++;
    const local = localFrame(f, target.body);
    const cuts = [];
    let depth = 0;
    target.pieces.forEach((piece, index) => {
      const cut = piece.hull ? sliceOf(zone, local, piece.hull) : sliceOf(zone, local, piece);
      if (!cut) return;
      cuts.push({ index, cut });
      depth = Math.max(depth, cut.depth);
    });
    if (!cuts.length || depth < 2e-5) return null;
    return this.gather(zone, f, target, cuts, Math.min(depth, zone.toothH));
  }

  gather(zone, f, target, cuts, depth) {
    const dz = (zone.to - zone.from) / SLICES, dr = depth / RINGS;
    const perPiece = new Float64Array(target.pieces.length);
    let volume = 0, entry = 0, exit = 0, tracks = 0, width = 0;
    let normal = [0, 0, 0], centre = [0, 0, 0];
    for (let iz = 0; iz < SLICES; iz++) {
      let filled = false;
      for (let ir = 0; ir < RINGS; ir++) {
        const rho = zone.r - (ir + 0.5) * dr;
        let first = null, last = -Infinity;
        for (const { index, cut } of cuts) {
          for (const arc of arcsAt(cut.slices[iz], rho)) {
            const cell = rho * (arc.to - arc.from) * dr * dz;
            volume += cell;
            perPiece[index] += cell;
            const mid = f.at((arc.from + arc.to) / 2);
            centre = addScaled(centre, addScaled(mul(mid, rho), f.axis, cut.slices[iz].z), cell);
            if (!first || arc.from < first.from) first = { from: arc.from, normal: arc.normal, index };
            last = Math.max(last, arc.to);
          }
        }
        if (!first) continue;
        filled = true;
        entry += first.from;
        exit += last;
        tracks++;
        normal = add(normal, first.normal ?? mul(f.along(first.from), -1));
      }
      if (filled) width += dz;
    }
    if (!tracks) return null;
    entry /= tracks;
    exit /= tracks;
    const main = target.pieces[perPiece.indexOf(Math.max(...perPiece))];
    return {
      depth, entry, exit, width,
      // Teeth of another rotor don't fill the space they sweep.
      volume: volume * (main.kind === 'teeth' ? fillOf(main.zone) : 1),
      normal: normalize(normal, mul(f.along(entry), -1)),
      point: add(f.c, mul(centre, 1 / volume)),
      main, arc: (exit - entry) * zone.r,
    };
  }

  /** One blow (or, for a fast saw, all the teeth that passed in this step as one). */
  blow({ machine, link, zone, rate, frame, target, path, passes, state, dt }) {
    const p = path.point;
    const here = target.body ? target.body.toLocal(p) : p;
    // The last tooth cleared a groove. If the contact has moved along, there is fresh metal again.
    const moved = state.spot ? distance(here, state.spot) : Infinity;
    const cleared = state.cleared * clamp(1 - moved / Math.max(0.6 * path.arc, 0.004), 0, 1);
    const fresh = clamp((path.depth - cleared) / path.depth, 0, 1);
    state.spot = here;
    if (fresh < 0.02) { state.cleared = Math.max(cleared, state.cleared * 0.999); return; }

    const a = link.spin ?? link.body;
    const b = target.mover;
    // Direction of the tooth at the middle of its path through the material.
    const radial = normalize(reject(sub(p, frame.c), frame.axis));
    const t = normalize(cross(frame.axis, radial));
    const dir = mul(t, frame.sense);
    const v = sub(a.velocityAt(p), b.velocityAt(p));
    const speed = dot(v, dir);
    if (speed < 0.05) return;

    const mine = zone.material;
    const theirs = materialAt(target, path, this.box, p);
    const share = mine.hardness / (mine.hardness + theirs.hardness);   // of the work done on the target
    const touch = Math.min(mine.contact, 50) > theirs.contact ? mine.contact : theirs.contact;
    const ms = clamp(touch + 500 * path.arc / speed, 0.3, 20);
    const m = this.masses(machine, link, a, target, path, p, dir, path.normal, frame.c, ms);

    // What the tooth shows to the work this way round, and how thick a chip each one takes (mm).
    const edge = edgeOf(zone, frame.sense), chip = 1000 * path.depth * fresh / passes;
    const cost = this.costOf(target, path, fresh, zone, p, Edge.costOf(edge, theirs, chip, Math.min(theirs.cut, 1.3 * mine.cut)));
    const strike = this.resolve({
      speed, v, dir, enters: frame.along(path.entry), radial, path, fresh, passes, mine, theirs, share, zone, m, edge, cut: cost * 1e9,
    });
    if (!strike) return;
    let { j } = strike;
    const { cutJ, grab, captured } = strike;
    const before = { wa: link.spin ? link.spin.w : 0, wb: target.owner.spin ? target.owner.spin.w : 0 };
    // Whatever the shapes, a blow can only lose energy: an impulse j takes j·v − ½ j·K·j out of the
    // motion, which is positive for anything shorter than 2 j·v / j·K·j times itself.
    let kj = add(a.give(j, p), b.give(j, p));
    const most = 0.95 * 2 * dot(j, v) / Math.max(dot(j, kj), 1e-15);
    if (!(most > 0)) return;
    if (most < 1) { j = mul(j, most); kj = mul(kj, most); }
    const lost = dot(j, v) - 0.5 * dot(j, kj);
    b.impulse(j, p);
    a.impulse(mul(j, -1), p);
    this.stats.strikes++;

    const removed = path.volume * fresh > 0 ? clamp(cutJ * share / (cost * 1e9) / (path.volume * fresh), 0, 1) : 0;
    state.cleared = captured ? Math.max(cleared, removed * path.depth) : cleared + (path.depth - cleared) * Math.max(grab, 0.3);
    if (captured && link.spin) holdTooth(link.spin, zone, rate, path.entry, dt);

    if (target.owner.body) this.press?.struck(link.body, target.owner.body);
    this.damage.blow({
      machine, link, zone, target, path, frame, p, dir, j, ms, passes,
      energy: lost, cutJ, share, grab, captured, fresh, speed, theirs,
      sinA: strike.sinA, edge, chip, gives: strike.gives, ownJ: strike.ownJ, sunk: strike.sunk, over: strike.over,
      dOwn: link.spin ? link.spin.w - before.wa : 0,
      dTheirs: target.owner.spin ? target.owner.spin.w - before.wb : 0,
    });
  }

  /** J per mm³ of what is in the way: a thin plate tears open for less than it takes to make chips of it. */
  costOf(target, path, fresh, zone, p, cut) {
    const { main } = path;
    if (!target.owner.machine) return cut;
    const item = main.item ?? (main.spin ? main.machine.itemOnSpin(main.spin, p) : null);
    return costPerMm3(item, item?.material, { mm3: path.volume * fresh * 1e9, wide: 1000 * (zone.to - zone.from), cut });
  }

  // How heavy both sides are for a blow this short, along the tooth's path and along the surface
  // normal. A rotor turns freely and counts in full; the machine around it and the machine that is
  // hit are only partly dragged along while it lasts (FLEX_MS).
  masses(machine, link, a, target, path, p, dir, normal, axle, ms) {
    const flexA = this.flexOf(machine), flexB = this.flexOf(target.owner.machine);
    const bodyA = link.body;
    const rotorMass = link.items.reduce((s, i) => s + (i.off ? 0 : i.mass), 0);
    const joinA = joined(rotorMass, bodyA.mass, ms / (ms + flexA));
    const item = path.main.item ?? path.main.machine?.itemOnSpin(path.main.spin ?? path.main.link.rotor, p);
    const joinB = target.body ? joined(item?.mass ?? 0.2, target.body.mass, ms / (ms + flexB)) : 1;
    const along = (d) => {
      const total = dot(d, a.give(d, p));
      const stiff = link.spin ? dot(d, bodyA.give(d, axle)) : 0;
      return 1 / (Math.max(total - stiff, 0) + stiff / joinA + dot(d, target.mover.give(d, p)) / joinB);
    };
    return { along: along(dir), normal: along(normal) };
  }

  /**
   * How a tooth and a surface part ways.
   *
   * The surface is met at an angle: sinA is 1 when the tooth runs straight into a face and small when
   * it grazes along one. The part of the speed square to the surface makes a dent whose depth
   * follows from hardness and from the edge; if the dent is as deep as the bite, the tooth digs in and ploughs, and
   * the work it takes is the volume in its way times the cutting energy of the material. If not,
   * it rides up and both are thrown apart: it skids. An edge that is too soft or too thin for what it meets gives
   * way first, and what presses in is what is left of it.
   */
  resolve({ speed, v, dir, enters, radial, path, fresh, passes, mine, theirs, share, zone, m, cut, edge }) {
    const into = mul(path.normal, -1);
    // For a flat face the angle goes with the root of the depth, so several teeth in one step or a
    // groove that is partly there make it shallower.
    const steep = clamp(dot(enters, into), 0, 1);
    const shallow = Math.sqrt(fresh / passes);
    const sinA = steep * (shallow + (1 - shallow) * smooth(steep, 0.4, 0.8));
    const e = Math.sqrt(mine.bounce * theirs.bounce);
    const vn = speed * sinA + Math.max(0, dot(sub(v, mul(dir, speed)), into));
    const en = bounceAt(e, vn);

    const bite = path.depth * fresh / passes;
    const dentJ = 0.5 * m.normal * vn * vn * (1 - en * en) * share;
    const wide = Math.max(1000 * path.width, 1), H = theirs.hardness;
    const inIt = { wide, deep: 1000 * path.depth };
    let met = Edge.goesIn(edge, sinA, inIt);
    const over = met.b;                                                      // mm of the edge that are in it
    const first = Math.min(Edge.depthByWork(met, H, dentJ, over), 1000 * bite);
    const gives = givesWay(edge, mine, theirs, first);
    const ownJ = gives ? Math.min(dentJ, Edge.workPerMm(met, H, first) * over) * (1 - share) / share : 0;
    if (gives) met = Edge.goesIn({ ...edge, radius: Edge.blunted(edge, mine, ownJ / passes, over) }, sinA, inIt);
    const sunk = Math.min(Edge.depthByWork(met, H, dentJ, over), 1000 * bite), dent = sunk / 1000;
    // An edge that leans forward pulls itself in, a face that leans back rides up.
    const lean = 0.5 * Math.sin(clamp(edge.rake, -45, 45) * Math.PI / 180);
    const grab = Math.max(smooth(sinA + lean, 0.45, 0.85), clamp(dent / bite, 0, 1));

    // A tooth that can't dig in leaves a nick, not a groove: it bounces off as soon as it has made its
    // dent x, after a stretch of about x / sinA. For a flat face that is 0.4 x² / bite² of the whole.
    const nick = grab * grab * (0.4 + 0.6 * grab * grab);
    const work = cut * path.volume * fresh * nick;
    const et = bounceAt(e, speed);
    const most = 0.5 * m.along * speed * speed * (1 - et * et);
    const captured = work >= most;
    const cutJ = Math.min(work, most);
    const jt = captured
      ? m.along * speed * (1 + et)
      : m.along * (speed - Math.sqrt(Math.max(0, speed * speed - 2 * cutJ / m.along)));

    const left = clamp(1 - jt / (m.along * speed), 0, 1);
    const jn = (1 - grab) * (1 + en) * m.normal * vn * left;
    let j = mul(dir, jt + SKID_FRICTION * jn);
    j = addScaled(j, into, jn);
    j = addScaled(j, radial, thrustOf(edge.rake) * jt * (1 - steep));
    if (!Number.isFinite(j[0] + j[1] + j[2]) || length(j) < 1e-6) return null;
    return { j, cutJ, grab, captured, sinA, gives, ownJ, sunk, over };
  }

  // -------------------------------------------------------------------------------------------
  // Knocks

  /** How fast every wheel slips now that the engine has moved things: along the floor, that is. */
  noteSlip() {
    for (const r of this.held.values()) {
      const p = add(r.a.centre, r.spot);
      r.end = reject(sub(r.a.velocityAt(p), r.b.velocityAt(p)), r.n);
      r.after = reject(r.after, r.n);
    }
  }

  /**
   * Reads the collisions of the last engine step that were harder than driving about. What only leans that hard on another
   * machine, without a knock, goes to `press` (press.js), if there is one.
   */
  after() {
    this.noteSlip();
    const { box } = this;
    const groups = new Map(), leans = new Map();
    box.events.drainContactForceEvents((event) => {
      const one = box.owners.get(event.collider1()), two = box.owners.get(event.collider2());
      if (!one || !two) return;
      const slam = event.totalForceMagnitude() >= UNIT * Math.min(slamsOf(one), slamsOf(two));
      if (!slam && !(this.press && one.body && two.body && one.machine !== two.machine)) return;
      if (slam) this.stats.knocks++;
      const [a, b] = one.body ? [one, two] : [two, one];
      if (!a.body) return;
      const key = `${a.body.name}|${b.body ? b.body.name : b.surface}`, of = slam ? groups : leans;
      if (!of.has(key)) of.set(key, []);
      of.get(key).push({ a, b, ca: event.collider1(), cb: event.collider2() });
    });
    for (const [key, list] of groups) this.knock([...list, ...(leans.get(key) ?? [])]);
    for (const [key, list] of leans) if (!groups.has(key)) this.press.feel(this.partsOf(list));
  }

  /** What the engine pushed with in its last step where these colliders touch: [{ a, b, j, p, n, spots }]. */
  partsOf(list) {
    const { world } = this.box;
    const parts = [];
    for (const { a, b, ca, cb } of list) {
      const c1 = world.getCollider(ca), c2 = world.getCollider(cb);
      const swapped = this.box.owners.get(ca) !== a;
      world.contactPair(c1, c2, (m, flipped) => {
        const j = pressure(m, swapped === flipped ? a : b);
        const k = m.numSolverContacts();
        if (j <= 0) return;
        let p = [0, 0, 0];
        const spots = [];
        for (let i = 0; i < k; i++) { const q = fromUnits(m.solverContactPoint(i)); spots.push(q); p = add(p, q); }
        // Normal from b towards a: the way a is pushed.
        const towardTwo = mul(vec(m.normal()), flipped ? -1 : 1);
        const n = swapped ? towardTwo : mul(towardTwo, -1);
        parts.push({ a, b, j, p: mul(p, 1 / k), n, spots, pair: [c1, c2] });
      });
    }
    return parts;
  }

  knock(list) {
    const parts = this.partsOf(list);
    if (!parts.length) return;
    this.press?.feel(parts);
    const moverA = parts[0].a.spin ?? parts[0].a.body;
    const moverB = moverOf(parts[0].b);
    for (const part of parts) {
      const before = (m, q) => (m.velocityBefore ? m.velocityBefore(q) : m.body.velocityBefore(q));
      const v = sub(before(moverA, part.p), before(moverB, part.p));
      part.speed = Math.max(0, -dot(v, part.n));
      part.parts = dot(v, part.n);
    }
    // Something that has gone right into the other within one step is pushed out on both sides at once, and what is pushed the way it goes
    // already only gets faster by it: a bar at 91 rad/s in a pedal, 321 J out of nothing. Those pieces let each other be for a moment.
    if (parts[0].a.body && parts[0].b.body) {
      const lighter = Math.min(...[parts[0].a, parts[0].b].map((o) => o.machine?.robot.mass ?? Infinity));
      for (const x of parts) if (x.j * x.parts > STRAYS * lighter && parts.some((o) => o.speed > 0 && dot(o.n, x.n) < -0.5)) this.box.letBe(...x.pair);
    }
    this.tell(parts);
  }

  /** parts: [{ a, b (owners), j (N s), p, n (from b towards a), speed (m/s they closed with), spots }] of two things that ran into each other. */
  tell(parts) {
    let ns = 0, energy = 0, fastest = 0;
    for (const part of parts) {
      // What the pair lost: half the impulse times the speed, less what bounced back.
      part.energy = 0.4 * part.j * part.speed;
      ns += part.j;
      energy += part.energy;
      fastest = Math.max(fastest, part.speed);
    }
    // Two machines hooked into each other are pressed apart from several sides at once. The engine's
    // impulses then cancel and can be a hundred times what the masses and their speed could deliver.
    const scale = scaleOf(Math.min(...[parts[0].a, parts[0].b].map((o) => (o.machine && !o.machine.prop ? o.machine.robot.mass : Infinity)).filter(Number.isFinite), 1e4));
    const most = 1.8 * togetherMass(parts[0].a, parts[0].b) * fastest + SHOVE * scale.N;
    if (ns > most) {
      energy *= most / ns;
      for (const part of parts) { part.j *= most / ns; part.energy *= most / ns; }
      ns = most;
    }
    if (energy < KNOCK * scale.J) return;
    if (parts[0].a.body && parts[0].b.body) this.press?.struck(parts[0].a.body, parts[0].b.body);
    this.damage.knock({ parts, ns, energy, a: parts[0].a, b: parts[0].b });
  }

  /** Does a wheel of it press on the floor? whole: a hub that has lost its wheel is none. */
  onWheels(machine, whole = false) {
    for (const r of this.held.values()) if (this.rowOf(machine, r, whole)) return true;
    return false;
  }

  /** Which of its wheels this contact with the floor belongs to. */
  rowOf(machine, r, whole) {
    if (r.b !== GROUND || Math.abs(r.n[2]) <= 0.7 || r.p[2] >= 0.05) return null;
    return machine.wheels.find((w) => (w.link.spin === r.a || w.link.spin === r.a.band?.sprocket) && (!whole || hasItsWheel(machine, w.link))) ?? null;
  }

  /** Do its wheels or tracks carry it: with their treads and not with their sides, one of them, or all it has left. */
  rollsOn(machine, all = false) {
    const down = new Set();
    for (const r of this.held.values()) {
      const wheel = this.rowOf(machine, r, true);
      if (wheel && Math.abs(dot(r.n, r.a.worldAxis)) < 0.5) down.add(wheel);
    }
    return down.size > 0 && (!all || down.size === machine.wheels.filter((w) => hasItsWheel(machine, w.link)).length);
  }

  /** N s that robot `two` has given robot `one` in the last step of the engine, where their bodies press on each other; the grip between them is left out. null: they do not touch. Only reads. */
  pushOn(one, two) {
    const { world } = this.box;
    let sum = null;
    for (const body of one.bodies) {
      if (body.loose) continue;
      let mine;
      const read = (other, owner) => {
        if (owner.machine !== two || owner.body?.loose) return;
        world.contactPair(mine, other, (m, flipped) => {
          const j = pressure(m, flipped ? owner : body), n = vec(m.normal());
          if (j > 0) sum = add(sum ?? [0, 0, 0], mul(n, flipped ? j : -j));
        });
      };
      for (mine of onBody(body.rb)) this.pairsOf(mine, read);
    }
    return sum;
  }

  /** Are the two robots touching right now? */
  touching(one, two) {
    let yes = false;
    for (const body of one.bodies) {
      if (yes || body.loose) continue;
      for (const collider of onBody(body.rb)) {
        if (yes) break;
        this.pairsOf(collider, (_, owner) => {
          if (owner.machine === two && !owner.body?.loose) yes = true;
        });
      }
    }
    if (yes) this.lastTouch = this.box.time;
    return yes;
  }
}

// ---------------------------------------------------------------------------------------------
// Helpers.

/** The mass that counts when two of them meet, each with all that still hangs on it. */
export function togetherMass(a, b) {
  const whole = (o) => (!o.body ? Infinity : o.body.loose || !o.machine ? o.body.mass
    : o.machine.bodies.reduce((sum, body) => sum + (body.loose ? 0 : body.mass), 0));
  return 1 / (1 / whole(a) + 1 / whole(b));
}

/** What moves at a collider: a virtual spin, a body, or nothing (the arena). */
export const moverOf = (owner) => owner.spin ?? owner.body ?? GROUND;

/**
 * Impulse a contact manifold passed on in the last step (N·s). The engine solves four of its
 * points at most; the others still show the impulse of whenever they were last among the four, so
 * only points that match one the engine used may be counted. first: whose shape comes first in it.
 */
function pressure(m, first) {
  const n = m.numContacts(), used = m.numSolverContacts();
  if (!used) return 0;
  let sum = 0;
  if (n <= used) {
    for (let i = 0; i < n; i++) sum += m.contactImpulse(i) / UNIT;
    return sum;
  }
  const spots = [];
  for (let i = 0; i < n; i++) spots.push(inWorld(first, fromUnits(m.localContactPoint1(i))));
  for (let k = 0; k < used; k++) {
    const p = fromUnits(m.solverContactPoint(k));
    let best = -1, least = Infinity;
    for (let i = 0; i < n; i++) {
      const d = spots[i] ? distance(spots[i], p) : Infinity;
      if (d < least) { least = d; best = i; }
    }
    if (best < 0) break;
    spots[best] = null;
    sum += m.contactImpulse(best) / UNIT;
  }
  return sum;
}

// Shapes sit unmoved on their bodies; the faces of the arena only have a place.
const inWorld = (owner, p) => (owner.body ? owner.body.toWorld(p) : add(owner.centre, p));

const wrapAngle = (a) => {
  const x = (a + Math.PI) % TAU;
  return (x < 0 ? x + TAU : x) - Math.PI;
};

const joined = (own, all, share) => clamp((own + Math.max(0, all - own) * share) / Math.max(all, 1e-6), 0.02, 1);

const fillOf = (zone) => clamp(zone.teeth * zone.toothW / (TAU * zone.r) * 1.5, 0.05, 1);

/**
 * The engine deals with a crash in a single step, and presses the wheels on the floor with all of it
 * for two thousandths of a second. A tyre squashes: the load on its tread, and with it the grip,
 * builds up over about half its contact time. Without this, every crash would stop the wheels dead
 * and strip the gears behind them.
 */
function cushion(spin, rows, dt) {
  const soft = (spin.link.items[0]?.material.contact ?? 0) / 2000;       // s
  if (soft < 0.0015) return;
  const load = rows.reduce((sum, r) => sum + r.load, 0);
  spin.felt = (spin.felt ?? load) + (load - (spin.felt ?? load)) * Math.min(1, dt / soft);
  if (load <= spin.felt) return;
  for (const r of rows) r.load *= spin.felt / load;
}

/** The edge a zone of teeth has now, for the way round it turns: { angle, rake, relief, slant, radius, how, material }. */
export function edgeOf(zone, sense) {
  zone.edges ??= { 1: plain(), '-1': plain() };
  return zone.edges[sense < 0 ? -1 : 1];
}

/**
 * What of the force on a cutting tooth pushes it out of the work (Merchant 1945): the face it pushes the chip with stands
 * square to it, friction leans that over. A face that leans back pushes itself out three times as hard as it cuts, which is
 * what throws off a saw that runs backwards. One that leans far forward pulls itself in.
 */
const thrustOf = (rake) => Math.tan(clamp(Math.atan(THRUST) - rake * Math.PI / 180, -0.17, 1.25));

/** 'crushed' | 'rolled' | null: does the corner itself give way when it is x mm in? Flakes are a question of force (chips.js). */
function givesWay(edge, mine, theirs, x) {
  const { crush, bend } = Edge.edgeLife(edge, mine, theirs.hardness, x);
  return crush.need > crush.have ? 'crushed' : bend.need > bend.have ? 'rolled' : null;
}

const SLICES = 4, RINGS = 3;

// The rotor's frame seen from the thing it hits, so that its faces needn't be moved.
function localFrame(f, body) {
  if (!body) return f;
  return { c: body.toLocal(f.c), axis: body.dirToLocal(f.axis), e1: body.dirToLocal(f.e1), e2: body.dirToLocal(f.e2), body };
}

/**
 * Cuts a convex piece with the planes the tooth runs in. In such a plane every face becomes a line
 * x cos + y sin ≤ g; the point nearest to the axle tells how deep the piece is in the teeth.
 */
function sliceOf(zone, f, { planes, centre, reach }) {
  if (reach) {
    const d = sub(centre, f.c);
    const z = dot(d, f.axis);
    if (z < zone.from - reach || z > zone.to + reach) return null;
    if (dot(d, d) - z * z > (zone.r + reach) ** 2) return null;
  }
  const slices = [];
  let depth = 0;
  for (let iz = 0; iz < SLICES; iz++) {
    const z = zone.from + (iz + 0.5) * (zone.to - zone.from) / SLICES;
    const slice = sectionAt(planes, f, z);
    slices.push(slice);
    if (!slice) continue;
    slice.z = z;
    slice.body = f.body;
    depth = Math.max(depth, zone.r - slice.near);
  }
  return depth > 0 ? { slices, depth: Math.min(depth, zone.toothH) } : null;
}

function sectionAt(planes, f, z) {
  const c = addScaled(f.c, f.axis, z);
  const lines = [];
  for (let i = 0; i < planes.length; i += 4) {
    const n = [planes[i], planes[i + 1], planes[i + 2]];
    const a = dot(n, f.e1), b = dot(n, f.e2), g = planes[i + 3] - dot(n, c);
    const h = Math.hypot(a, b);
    if (h > 1e-6) lines.push({ a: a / h, b: b / h, g: g / h, n });
    else if (g < 0) return null;
  }
  const q = nearestToOrigin(lines);
  return q ? { lines, near: Math.hypot(q[0], q[1]), towards: Math.atan2(q[1], q[0]) } : null;
}

// Nearest point to the origin of the area where all lines hold: one line after the other, and
// whenever the best point so far breaks one, the new best lies on that line.
function nearestToOrigin(lines) {
  let x = 0, y = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.a * x + l.b * y <= l.g + 1e-9) continue;
    const bx = l.a * l.g, by = l.b * l.g;
    let lo = -Infinity, hi = Infinity;
    for (let j = 0; j < i; j++) {
      const o = lines[j];
      const slope = o.b * l.a - o.a * l.b;
      const room = o.g - (o.a * bx + o.b * by);
      if (Math.abs(slope) < 1e-9) { if (room < -1e-9) return null; continue; }
      if (slope > 0) hi = Math.min(hi, room / slope);
      else lo = Math.max(lo, room / slope);
      if (lo > hi + 1e-9) return null;
    }
    const s = clamp(0, lo, hi);
    x = bx - s * l.b;
    y = by + s * l.a;
  }
  return [x, y];
}

const NO_ARCS = [];

/**
 * The stretches of a circle round the axle that lie inside a slice: [{ from, to (rad), normal of
 * the face it goes in through (world) }]. Every line shuts out one arc of the circle.
 */
function arcsAt(slice, rho) {
  if (!slice || slice.near >= rho) return NO_ARCS;
  const { towards } = slice;
  // A hair more than the furthest it can reach, so that the line that ends it is always among them.
  const wide = Math.acos(clamp(slice.near / rho, 0, 1)) + 1e-3;
  const shut = [];
  for (const l of slice.lines) {
    const k = l.g / rho;
    if (k >= 1) continue;
    if (k <= -1) return NO_ARCS;
    const half = Math.acos(k);
    const mid = wrapAngle(Math.atan2(l.b, l.a) - towards);
    for (const turn of [-TAU, 0, TAU]) {
      const from = mid + turn - half, to = mid + turn + half;
      if (to > -wide && from < wide) shut.push({ from, to, n: l.n });
    }
  }
  shut.sort((p, q) => p.from - q.from);
  const out = [];
  let at = -wide, face = null;
  for (const s of shut) {
    if (s.from > at + 1e-6) out.push(arc(slice, at, s.from, face));
    if (s.to > at) { at = s.to; face = s.n; }
  }
  if (at < wide - 1e-6) out.push(arc(slice, at, wide, face));
  return out;
}

const arc = ({ towards, body }, from, to, face) => ({
  from: towards + from, to: towards + to, normal: face && (body ? body.dirToWorld(face) : face),
});

// A point of a posed rotor shape (given in the shape's own frame), in the world.
function onRotor(spin, p) {
  const turn = quatToMat(quatFromAxis(spin.axis, spin.angle));
  return spin.body.toWorld(add(spin.at, matVec(turn, sub(p, spin.at))));
}

function materialAt(target, path, box, p) {
  const o = path.main;
  if (o.surface) return box.surfaceAt(o, p);
  if (o.item) return o.item.material;
  const item = o.spin ? o.machine.itemOnSpin(o.spin, p) : null;
  return item?.material ?? o.material;
}

// Where the rotor is and which way it turns, as a right-handed frame in the direction of motion.
function zoneFrame(link, zone, rate) {
  const { body } = link;
  const sense = rate < 0 ? -1 : 1;
  const axis = body.dirToWorld(link.axis);
  const e1 = body.dirToWorld(zone.e1);
  const e2 = mul(body.dirToWorld(zone.e2), sense);
  const c = body.toWorld(link.at);
  return {
    c, axis, e1, e2, sense,
    at: (a) => add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))),
    along: (a) => add(mul(e1, -Math.sin(a)), mul(e2, Math.cos(a))),
  };
}

// How many teeth cross the edge of the material during this step.
function toothPasses(link, zone, rate, entry, dt, state, now) {
  const sense = rate < 0 ? -1 : 1;
  const turned = link.spin ? link.spin.angle : 0;    // a real rotor's body has already turned
  const advance = Math.abs(rate) * dt;
  let n = 0;
  const fresh = now - state.seen > 2.5 * dt;
  for (const tooth of zone.phases) {
    const edge = sense * ((sense > 0 ? tooth.front : tooth.back) + turned);
    let ahead = (entry - edge) % TAU;
    if (ahead < 0) ahead += TAU;
    if (ahead < advance) n += 1 + Math.floor((advance - ahead) / TAU);
    // Somebody was shoved into a tooth that is already past the edge: it meets them now.
    else if (fresh && TAU - ahead < tooth.front - tooth.back) n += 1;
  }
  return n;
}

// A tooth that got stuck stays at the edge it is stuck on. The angle is only for the eye and for
// the next pass; the speeds have been dealt with.
function holdTooth(spin, zone, rate, entry, dt) {
  const sense = rate < 0 ? -1 : 1;
  let best = Infinity;
  for (const tooth of zone.phases) {
    const edge = sense * ((sense > 0 ? tooth.front : tooth.back) + spin.angle);
    let ahead = (entry - edge) % TAU;
    if (ahead < 0) ahead += TAU;
    best = Math.min(best, ahead);
  }
  if (best < Math.abs(rate) * dt) spin.angle += sense * Math.max(0, best - 0.002);
}

// Omni wheels roll sideways on their rollers, mecanum wheels along a slant: hardly any grip there.
function freeRollers(row, wheel, spin, n) {
  const slip = 0.05;     // plastic rollers on steel pins
  if (wheel.type === 'omni') { row.mu2 = slip; return; }
  const body = spin.body;
  let roller = body.dirToWorld(wheel.roller);
  const up = body.dirToWorld([0, 0, 1]);
  if (dot(up, n) * Math.sign(dot(n, [0, 0, 1]) || 1) < 0) {
    const axis = spin.worldAxis;
    roller = addScaled(mul(axis, 2 * dot(roller, axis)), roller, -1);
  }
  const hold = normalize(reject(roller, n), row.t1);
  row.t1 = hold;
  row.t2 = cross(n, hold);
  row.mu2 = slip;
}

/** Same sum, same place, least squares: N = a + bx + cy with a, b, c from three equations. */
function shareOut(stand) {
  const sum = stand.reduce((s, r) => s + r.load, 0);
  let x0 = 0, y0 = 0;
  for (const { p } of stand) { x0 += p[0] / stand.length; y0 += p[1] / stand.length; }
  let xx = 0, xy = 0, yy = 0, mx = 0, my = 0;
  for (const { p, load } of stand) {
    const x = p[0] - x0, y = p[1] - y0;
    xx += x * x; xy += x * y; yy += y * y;
    mx += load * x; my += load * y;
  }
  const det = xx * yy - xy * xy;
  if (det < 1e-3 * (xx + yy) ** 2) return;                       // all in one line: nothing to tell them apart by
  const b = (mx * yy - my * xy) / det, c = (my * xx - mx * xy) / det;
  const shares = stand.map(({ p }) => sum / stand.length + b * (p[0] - x0) + c * (p[1] - y0));
  if (shares.some((s) => s < 0)) return;                         // it is about to tip: then not all of them carry
  stand.forEach((r, i) => { if (!r.other) r.load = shares[i]; });
}

export { RAPIER };
