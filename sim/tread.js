// Tyres that give: what carries a machine from 100 kg up. The physics engine knows a wheel as a hard cylinder, so a car
// landed like a dice and never leaned back when it pulled away. Here the ground (floor, walls, whatever lies about) pushes
// a wheel through a spring that packs, bottoms out and goes flat, and drags it sideways through rubber that has to wind up
// first. All of it is solved together with the teeth and hooks of the same step, as rows of contact.js, and never overshoots:
// force and speed at the end of the step belong together, however stiff the tyre and however light the machine.
//
//   tread = new Tread(bout)
//   tread.takes(spin)              is this wheel ours? Then contact.js asks for its rows and leaves the rest alone
//   tread.rows(spin, rows, dt)     adds its rows. A row with `turn` solves itself: rows.js calls prepare() once, turn() every round
//   tread.after(dt)                after the engine's step: winds the rubber on, lets air out, tells what broke
//   tread.holed(spin, { mm2 | mm3 })   something has cut into it
//   tread.senses(side, me)         → { tyres: { wheel_l: { bar, flat, load } } }, and me.links.wheel_l.flat: what a driver program gets
//   tread.senses(side)             the same and { ground: { [link of a wheel, id of a band]: { v, slip, N } } }, for what balances a machine
//   tread.bars(side)               → [bar, …] in the order of the machine's wheels, for the gauges on the tape
//   tread.pushes                   [{ machine, link, body, p, J }] of this step: what the ground did to every wheel, N s at p (world)
//   tread.sink(spin)               m it is squashed at this moment
//
// Events: burst { side, item, bar }   tyre { side, item, off, bar, hole (mm2) }   hit { how: 'floor'|'wall', tyre: true, on, item, at, dir, J, Ns, N, ms }

import {
  GROUND, GRAVITY, add, sub, mul, addScaled, dot, cross, length, clamp, normalize, reject, perpendicular, vec, fromUnits,
} from './world.js';
import * as geometry from '../core/geometry.js';
import { tyreOf, sinkOf, leak, ATM } from '../core/tyre.js';
import { Wheel, Row, press, ghost, heldBy, brakeOnly, FLAT } from './feet.js';
import { Brakes } from './brakes.js';
import { Tracks } from './tracks.js';

export const SOFT_FROM = 100;            // kg. Lighter machines stand on the engine's hard wheels, to the last digit as before

const MOST_AHEAD = 0.6;                  // m/s that a step of the engine is believed to add again in the next
const LETS_GO = 20;                      // m on a flat tyre until it has worked itself off the rim
const PINCH = 1500;                      // J into the rim that cut an ordinary car tyre between rim and ground
const TEAR = 400;                        // mm2 from which air does not leave with a hiss but with a bang
const CLEAR = 5e-4;                      // m that machine.js leaves under a machine it puts down
const WIPED = 6;                         // m of rolling after which a tyre has lost the oil on it

const round = (x, d = 3) => Number(x.toFixed(d));
const tidy = (v) => v.map((x) => round(x));

export class Tread {
  constructor(bout, { from = SOFT_FROM } = {}) {
    this.bout = bout;
    this.box = bout.box;
    this.from = from;
    this.pushes = [];
    this.touched = [];                   // rows of this step
    this.holds = [];                     // and what held the wheels
    this.faces = [...this.box.owners.values()].filter((o) => o.surface);
    this.seen = new WeakMap();           // spin -> Wheel | null
    this.tracks = new Tracks(this);
    this.brakes = new Brakes(bout, (spin) => this.takes(spin));
    for (const m of bout.machines) this.settleDown(m);
  }

  get floor() { return this.bout.floor ?? null; }

  // --- whose wheels ------------------------------------------------------------------------------

  takes(spin) { return !!(this.tracks.shoeOf(spin) ?? this.wheelOf(spin)); }

  wheelOf(spin) {
    if (!spin) return null;                                                  // a wheel that has come off is asked for by its cells (form.js)
    if (this.tracks.shoeOf(spin)) return null;
    let wheel = this.seen.get(spin);
    if (wheel === undefined) this.seen.set(spin, wheel = this.fit(spin));
    if (!wheel) return null;
    if (wheel.item.off && wheel.item.body !== spin.body) { this.seen.set(spin, null); return null; }     // only its hub is left
    if (wheel.shapes !== spin.colliders || wheel.count !== spin.colliders.length) ghost(wheel, spin);
    return wheel;
  }

  fit(spin) {
    const { link, body } = spin, { machine } = body;
    if (!machine || machine.prop || !spin.wheel || (machine.robot.mass ?? 0) < this.from) return null;
    const item = link.items.find((i) => i.def.kind === 'wheel' && !i.off && !i.piece);
    const t = item && tyreOf(item, machine.robot.design);
    if (!t) return null;
    return item.tyre ??= new Wheel(item, link, machine, t);
  }

  /**
   * A machine is put down on tyres that already carry it, not dropped on them by the 20 mm they give. The engine puts the lowest
   * thing it knows on the floor, and of a band it may only know the rollers: then it is lifted out of the ground first.
   */
  settleDown(machine) {
    const feet = [...this.wheelsOf(machine), ...this.tracks.feetOf(machine)], low = feet.map(underside), least = Math.min(...low);
    const stand = feet.filter((_, k) => low[k] < least + 0.015);
    if (stand.length < 3) return;
    const N = machine.bodies.reduce((s, b) => s + b.mass, 0) * GRAVITY / stand.length;
    const down = stand.reduce((s, w) => s + sinkOf(w.t, N, w.bar), 0) / stand.length - Math.max(0, CLEAR - least);
    for (const body of machine.bodies) body.place(addScaled(body.pos, [0, 0, 1], -down), body.quat);
  }

  wheelsOf(machine) {
    const out = [];
    for (const body of machine.bodies) for (const spin of body.spins) { const w = this.wheelOf(spin); if (w) { w.spin = spin; out.push(w); } }
    return out;
  }

  // --- before the engine's step ------------------------------------------------------------------

  rows(spin, rows, dt) {
    if (this.at !== this.bout.count) this.begin(dt);
    const shoe = this.tracks.shoeOf(spin);
    if (shoe) {
      this.stand(rows, shoe, shoe.mover, spin, shoe.band.hold, dt);
      if (spin === shoe.band.sprocket) for (const roller of shoe.band.fixed) if (!roller.lost) this.stand(rows, roller, roller.mover, roller.spin, shoe.band.hold, dt);
      return;
    }
    const wheel = this.wheelOf(spin), first = rows.length;
    if (!wheel) return;
    wheel.spin = spin;
    const held = heldBy(spin), hold = this.holdOn(wheel, held, spin.worldAxis, dt);
    this.stand(rows, wheel, held, spin, hold, dt);
    if (rows.length === first && hold.cap > 0) brakeOnly(hold);              // in the air there is only the brake
  }

  /** Everything one wheel stands on or runs into. mover: what its surface moves like. seat: where its axle is. */
  stand(rows, wheel, mover, seat, hold, dt) {
    const c = seat.centre, axis = seat.worldAxis, far = Math.max(wheel.r, seat.reach ?? 0) + wheel.w + 0.05;
    for (const face of this.faces) {
      const n = face.planes.slice(0, 3), off = face.planes[3];
      if (dot(n, c) - off > far) continue;
      const spot = press(wheel, c, axis, n, off - this.dip(face, c));
      if (spot) this.push(rows, { wheel, mover, hold, n, spot, key: `t${wheel.key}|${face.surface}${n[0]}${n[1]}`, b: GROUND, face, dt });
    }
    for (const collider of seat.colliders) if (this.box.owners.get(collider.handle)?.kind === 'round') this.meetThings(rows, wheel, mover, hold, collider, dt);
  }

  // What holds a wheel back: the brake, and the work of kneading the rubber. One number for all it touches.
  holdOn(wheel, spin, axis, dt) {
    const nm = this.brakes.nm(spin.body.machine.side, spin.link.index) + wheel.drag();
    const hold = { spin, cap: nm * dt, b: 0, rate: spin.rate, K: 1 / spin.inertia + dot(axis, spin.body.invI(axis)) };
    this.holds.push(hold);
    return hold;
  }

  push(rows, { wheel, mover, hold, n, spot, key, b, face, owner, dt }) {
    if (this.bout.forming?.holds?.(wheel.spin ?? hold.spin, owner, face)) return;                // its metal is giving way: form.js pushes
    const closing = -dot(sub(mover.velocityAt(spot.p), b.velocityAt(spot.p)), n);
    if (spot.x <= 0 && -spot.x > 1.5 * dt * (Math.max(closing, 0) + GRAVITY * dt) + 1e-4) return;       // not there yet
    const now = this.bout.count;
    let touch = wheel.touches.get(key);
    if (!touch || touch.step < now - 1) wheel.touches.set(key, touch = { slip: [0, 0, 0], ahead: null, blow: null });
    touch.step = now;
    const row = new Row({ wheel, spin: mover, hold, n, spot, key, b, touch, dt, face, owner, slick: this.slick(wheel, face, spot.p) });
    rows.push(row);
    this.touched.push(row);
  }

  // Things that lie about, and the other machine: a tyre rolls over a plate and squashes against a bumper.
  meetThings(rows, wheel, mover, hold, collider, dt) {
    const { world, owners } = this.box;
    world.contactPairsWith(collider, (other) => {
      const owner = owners.get(other.handle);
      if (!owner?.body || owner.kind === 'teeth' || owner.kind === 'posed') return;
      const theirs = owner.spin ? this.wheelOf(owner.spin) : null;
      if (theirs && other.handle < collider.handle) return;                 // two tyres: once is enough
      world.contactPair(collider, other, (m, flipped) => {
        const n = mul(vec(m.normal()), flipped ? 1 : -1);                    // from the other thing towards the wheel
        let x = -Infinity, all = 0, p = [0, 0, 0], near = null;
        for (let i = 0; i < m.numContacts(); i++) {
          const one = fromUnits(m.localContactPoint1(i)), two = fromUnits(m.localContactPoint2(i));
          const mine = mover.body.toWorld(flipped ? two : one), its = owner.body.toWorld(flipped ? one : two);
          const depth = dot(sub(its, mine), n);
          if (depth > x) { x = depth; near = its; }
          if (depth > 0) { all += depth; p = addScaled(p, its, depth); }
        }
        if (!near) return;
        const both = theirs ? 0.5 : 1, { N, k } = wheel.law(Math.max(x, 0) * both);
        const spot = { x, p: all > 0 ? mul(p, 1 / all) : near, N: x > 0 ? N : wheel.law(1e-4).k * x, k: k * both };
        this.push(rows, { wheel, mover, hold, n, spot, key: `t${collider.handle}|${other.handle}`, b: owner.spin ?? owner.body, owner, dt });
      });
    });
  }

  begin(dt) {
    this.at = this.bout.count;
    this.touched = [];
    this.holds = [];
    this.pushes = [];
    this.brakes.step(dt);
    this.tracks.begin(dt);
  }

  dip(face, c) { return face.surface === 'floor' ? this.floor?.dip?.(c[0], c[1]) ?? 0 : 0; }

  /** Oil on the floor, and oil it carries along from there. */
  slick(wheel, face, p) {
    if (face?.surface !== 'floor' || !this.floor?.slick) return 1;
    const here = this.floor.slick(p);
    if (here < wheel.greasy) wheel.greasy = here;
    return Math.min(here, wheel.greasy);
  }

  // --- after it ----------------------------------------------------------------------------------

  after(dt) {
    if (this.at !== this.bout.count) this.begin(dt);
    for (const { spin, b, cap, rate } of this.holds) {
      if (cap > 0) this.brakes.paid(spin.body.machine.side, spin.link.index, Math.abs(b * (rate + spin.rate) / 2));
    }
    for (const row of this.touched) this.windOn(row, dt);
    for (const machine of this.bout.machines) for (const wheel of this.wheelsOf(machine)) this.ageWheel(wheel, dt);
    this.tracks.after(dt);
  }

  windOn(row, dt) {
    const { touch, wheel, spin, n, b, load } = row, p = add(spin.centre, row.arm);        // it has rolled on since
    const end = sub(spin.velocityAt(p), b.velocityAt(p)), slip = reject(end, n), closing = -dot(end, n);
    const more = sub(end, row.solved ?? end), big = length(more);
    touch.ahead = big > MOST_AHEAD ? mul(more, MOST_AHEAD / big) : more;
    row.wind(slip);
    const N = load / dt;
    wheel.load += N;
    wheel.side += Math.abs(row.t2 ? row.j2 / dt : 0);
    wheel.squash = Math.max(wheel.squash, row.x);
    if (load > 0) this.pushes.push({ machine: wheel.machine, link: spin.link, body: spin.body, p, J: row.pushed() });
    this.feelBlow(row, { N, closing, dt });
  }

  // A landing or a ram, from the first touch to where the tyre is flattest.
  feelBlow(row, { N, closing, dt }) {
    const { touch, wheel, x } = row, still = wheel.still;
    let { blow } = touch;
    if (!blow) {
      if (!(closing > 0.3) || x < 0) return;
      blow = touch.blow = { J: 0, hard: 0, E: 0, peak: 0, speed: closing, s: 0, deep: 0 };
    }
    const rim = Math.max(0, x - wheel.stop);
    blow.s += dt;
    blow.J += N * dt;
    blow.E += N * Math.max(closing, 0) * dt;
    blow.hard += (rim > 0 ? Math.max(0, N - wheel.law(wheel.stop).N) : 0) * Math.max(closing, 0) * dt;
    blow.deep = Math.max(blow.deep, x);
    if (N > blow.peak) Object.assign(blow, { peak: N, p: row.p, n: row.n });
    if (closing > 0 && blow.s < 0.4) return;
    touch.blow = null;
    if (blow.peak > 2 * still && blow.p) this.land(row, blow);
  }

  land({ wheel, spin, face, owner, b }, { J, E, hard, peak, speed, s, p, n }) {
    const { bout } = this, { damage } = bout, { machine, link } = wheel, item = wheel.bearer ?? wheel.item, ms = clamp(2000 * s, 2, 400);
    const surface = face?.surface;
    if (surface === 'floor') this.floor?.hit?.({ at: p, n, N: peak, J, ms, a: Math.max(0.05, Math.sqrt(peak / Math.PI / (hard > 0 ? 6e6 : 1e5 * Math.max(wheel.bar, 1) * 1.3))) });
    if (E > 6) {
      const e = { t: bout.time, e: 'hit', how: surface ? (surface === 'floor' ? 'floor' : 'wall') : 'slam', tyre: true, by: null, on: machine.side, item: item.id, with: null, at: tidy(p), dir: tidy(n), J: round(E, 1), Ns: round(J, 2), N: Math.round(peak), ms: round(ms, 1), sparks: hard > 50 };
      if (surface) bout.event(e);
      else if (hard > 3 && !bout.hurtless) { this.ram(wheel, spin, owner, b, { J, hard, speed, p, n }); }
    }
    if (hard > PINCH * wheel.w / 0.185 && wheel.kind === 'air') this.holed(spin, { mm2: 600 });
    if (!surface || bout.hurtless || !damage?.pushItem) return;
    damage.hurt?.because?.({ J: hard, at: p, from: surface === 'floor' ? 'the floor' : 'the wall' });
    if (hard > 3) damage.absorb(item, 0.3 * hard, `the ${surface}`, null, { speed, dir: n }, damage.frameOf(item).point(p));
    if (link.spin && !item.off) damage.pushItem(machine, { spin: link.spin, body: spin.body, machine, link }, item, mul(n, peak), p, ms, { by: null, J: Math.max(hard, 1), with: surface, speed });
    damage.hurt?.because?.(null);
  }

  // Through to the rim on another machine: from there on it is a knock between two hard things.
  ram(wheel, spin, owner, b, { J, hard, speed, p, n }) {
    const mine = this.box.owners.get(spin.colliders[0]?.handle);
    if (!mine || !owner) return;
    const part = { a: mine, b: owner, j: J, p, n, spots: [p], speed, energy: hard };
    this.bout.damage.knock({ parts: [part], ns: J, energy: hard, a: mine, b: owner });
  }

  ageWheel(wheel, dt) {
    const { t, load, side, spin } = wheel;
    wheel.carried = load;
    wheel.pressed = wheel.squash;
    wheel.load = wheel.side = wheel.squash = 0;
    const went = spin ? Math.abs(spin.rate) * wheel.r * dt : 0, slid = spin && load > 0 ? length(spin.body.velocityAt(spin.centre)) * dt : 0;
    if (wheel.greasy < 1) wheel.greasy = Math.min(1, wheel.greasy + Math.max(went, slid) / WIPED);
    if (wheel.item.bare && !wheel.off) wheel.off = true;                                    // a tooth has torn it off
    if (t.kind !== 'air' || wheel.off) return;
    if (wheel.hole > 0 && wheel.p > ATM) {
      wheel.p = Math.max(ATM, wheel.p + dt * leak(wheel.p, wheel.hole, t.volume));
      if (wheel.p < ATM + 200) wheel.p = ATM;
      if (!wheel.told && wheel.bar < FLAT) { wheel.told = true; this.tell(wheel, { e: 'tyre', off: false }); }
    }
    if (wheel.bar > FLAT || !(load > 0)) return;
    // Without air nothing presses the bead on to the rim: it walks off, sooner when it is pushed sideways.
    wheel.walked += went * (1 + 4 * Math.max(0, side / load - 0.4) / 0.4);
    if (wheel.walked > LETS_GO) this.throwTyre(wheel);
  }

  /** Something went through it. mm2: how large a hole. mm3: how much is missing, where nobody knows better. */
  holed(spin, { mm2 = null, mm3 = 0 }) {
    const wheel = this.wheelOf(spin);
    if (!wheel || wheel.t.kind !== 'air' || wheel.off) return;
    const area = mm2 ?? (mm3 > 1500 ? mm3 / 10 : 0);                         // walls and tread are about 10 mm
    if (!(area > 0)) return;
    const { bar } = wheel, bang = area > TEAR && bar > 0.6;
    wheel.hole += (bang ? Math.max(area, 2500) : area) * 1e-6;                // it tears on as it lets go
    if (bang) this.tell(wheel, { e: 'burst', bar: round(bar, 2) });
    else if (bar > FLAT) this.tell(wheel, { e: 'tyre', off: false });
  }

  tell(wheel, e) {
    this.bout.event({ t: this.bout.time, side: wheel.machine.side, item: wheel.item.id, ...(e.e === 'tyre' ? { bar: round(wheel.bar, 2), hole: Math.round(wheel.hole * 1e6) } : {}), ...e });
  }

  /** The rubber leaves the rim as a ring of its own, and the machine runs on steel. */
  throwTyre(wheel) {
    const { item, link, machine, t } = wheel, { damage } = this.bout;
    wheel.off = true;
    wheel.p = ATM;
    this.tell(wheel, { e: 'tyre', off: true });
    if (this.bout.hurtless || !item.solid || !damage?.partInto || item.off) return;
    const parts = ringOff(item, link, 1000 * t.rim);
    if (!parts) return;
    item.bare = true;
    item.volume ??= item.solid.volume();                                    // nobody has cut into it so far: partInto() shares its mass out by this
    damage.partInto(machine, item, parts, wheel.spin?.centre ?? item.body.toWorld(item.com), 'broke');
  }

  // --- what others ask ---------------------------------------------------------------------------

  senses(side, me = null) {
    const machine = this.bout.machines[side], tyres = {};
    for (const w of machine ? this.wheelsOf(machine) : []) {
      const flat = w.off || (w.kind === 'air' && w.bar < FLAT);
      tyres[w.link.id] = { bar: round(w.bar, 2), flat, load: Math.round(w.carried) };
      if (me?.links?.[w.link.id]) me.links[w.link.id].flat = flat;
    }
    return { ...(Object.keys(tyres).length ? { tyres } : null), ...(me ? null : { ground: this.ground(machine) }) };
  }

  /**
   * How everything that rolls stands on the ground. v: m/s it goes over it, the way it rolls (axle x up). slip: how much of that
   * its surface does not go along with, so + when it is braked and - when it spins; v - slip is the speed of its rim. N: the load.
   * Wheels under machines of less than 100 kg belong to the engine and are not in it.
   */
  ground(machine) {
    const out = {};
    if (!machine) return out;
    for (const w of this.wheelsOf(machine)) out[w.link.id] = rolling(w.spin, w.spin.centre, w.r - w.pressed, w.spin.rate * (w.r - w.pressed), w.carried);
    for (const band of this.tracks.bands) if (band.machine === machine && !band.off) out[band.id] = this.tracks.stands(band, rolling);
    return out;
  }

  bars(side) { return this.bout.machines[side] ? this.wheelsOf(this.bout.machines[side]).map((w) => round(w.bar, 2)) : []; }

  sink(spin) { return this.wheelOf(spin)?.pressed ?? 0; }
}

/** v, slip and N of something round on the axle of `spin`, r under c, whose surface runs at `rim` m/s. */
function rolling({ body, worldAxis }, c, r, rim, N) {
  const ahead = normalize(cross(worldAxis, [0, 0, 1]), [1, 0, 0]), down = normalize(reject([0, 0, -1], worldAxis), [0, 0, -1]);
  const v = dot(body.velocityAt(addScaled(c, down, r)), ahead);
  return { v, slip: v - rim, N };
}

/** How high the lowest point of a wheel is, m. */
function underside({ spin, r, w }) {
  const up = Math.abs(spin.worldAxis[2]);
  return spin.centre[2] - r * Math.sqrt(1 - Math.min(1, up * up)) - w / 2 * up;
}

/** [rim, ring of rubber] as solids, or null when it cannot be taken apart. */
function ringOff(item, link, rim) {
  const { Manifold } = geometry.wasm();
  const z = normalize(link.axis), x = perpendicular(z), y = cross(z, x), c = mul(link.at, 1000);
  const long = Math.abs(dot(sub(item.def.max, item.def.min), z)) + 40, along = dot(sub(mul(item.com, 1000), c), z);
  const raw = Manifold.cylinder(2 * long, rim, rim, 48, true);
  const rod = raw.transform([...x, 0, ...y, 0, ...z, 0, ...c.map((v, k) => v + z[k] * along), 1]);
  const inner = item.solid.intersect(rod), outer = item.solid.subtract(rod);
  raw.delete();
  rod.delete();
  if (inner.volume() > 1000 && outer.volume() > 1000) return [inner, outer];
  inner.delete();
  outer.delete();
  return null;
}
