// Metal that bends.
//
// Between hits a machine is one stiff body, which is quick and nearly true. While something hits it hard it is what it
// really is: a few dozen stiff cells held together by seams that spring, give, fold and tear (skeleton.js, seams.js), which
// run into walls, each other and themselves (touch.js). That is stepped 16 to 192 times inside each step of the engine
// for as long as the blow lasts, a tenth of a second for a car, and what has given stays (bake.js): the shape, what the
// engine collides with, the inertia, where wheels and bearings point.
//
//   new Forming(box, machines, { damage, options })       options: { least: kg from which a machine bends, dents: kg from which it takes dents (least), substeps, soft: false }
//     .look() .step(dt) .settle() .free()                 in this order round the engine's step
//     .strike(blow) → { one, two }                        a tooth has struck: who bends of it, the one that is hit, the one that hits
//     .dent(foe, item, r, joules) → mm                    something blunt was driven into a sheet. 0: no dent, or it went through
//     .bend(machine, item, { at, dir, N, ms })            a press or a ram pushes at a world point for so long
//     .cut(item, tool)  .parted(item, pieces)             an item was cut (tool in the frame of its body, mm); it fell in pieces
//     .restOf(item) → Manifold                            the item with all its cuts, not bent. What the tape sends
//     .toRest(item, q) → q                                a place on an item (mm) where it would be if nothing had bent
//     .gOf(item) → g                                      how hard the place where it sits is braked at this moment
//     .on('axle', (link) => …)                            the seat of a wheel or a rotor has moved; link.skew: rad it points off
//
// Events: `form` at every new shape, `soft` for slow motion. What is in them stands at the top of bake.js.

import { cutHulls, hullsWithin } from './shapes.js';
import { standing } from './corners.js';
import { bake, drop, writeForm } from './bake.js';
import { dentOf } from '../core/sections.js';
import { Skeleton, chain, formOf, inverse, matrixFor, movedPoints, piecesOf, putAt, stampOf, vec3 } from './skeleton.js';
import { Touch } from './touch.js';
import { heldBy } from './feet.js';
import { STEP, GRAVITY, GROUND, Hull, toUnits, xyzw, UNIT, PUSH, add, sub, mul, addScaled, dot, cross, length, normalize, clamp, matVec, quatFromMat } from './world.js';

const HEAVY = 100;           // kg. Lighter machines are too stiff for their weight to bend where one would see it
const RAMS = 1.5;            // m/s. Slower than this nobody is a ram
const QUIET = 0.006;         // s without a touch before a skeleton may go stiff again
const CLEAR = 0.008;         // s without a touch after which a piece that has torn off goes its own way
const ENOUGH = 2e-4;         // J a kilo and engine step: less than this going into metal is no blow any more
const LONGEST = 0.06;        // s that ringing may keep a skeleton awake
const WANDER = 1e-3;         // m a cell may go before its shapes follow it
const TENTH = 0.1;           // of what a part takes up as a spring: a blow with less than this only makes it ring
const PINCH = 1500;          // J into the rim that cut an ordinary car tyre between rim and what it ran into, as in tread.js
const FILM = 2;              // steps of the engine per frame of `soft`: 1/240 s
const FILMS = 480;           // frames at most

const CRUMB = 150;           // mm³, as in damage.js: such a chip has gone
const NONE = { one: false, two: false };
const FLOOR = [{ n: [0, 0, 1], d: 0 }];

export class Forming {
  constructor(box, machines, { damage = null, tread = null, options = {} } = {}) {
    Object.assign(this, { box, machines, damage, tread, options, least: options.least ?? HEAVY, dentsFrom: options.dents ?? options.least ?? HEAVY, skeletons: new Map(), blows: [], touch: new Touch(), hears: {}, films: new Map(), pushes: [], leans: new Map(), borne: new Map() });
    this.stats = { ms: 0, steps: 0, small: 0, build: 0, built: 0, bake: 0, baked: 0, sprung: 0 };
    this.count = this.rang = this.trod = 0;   // J that have rung out in the metal so far, about; and see trodden()
    this.active = machines.some((m) => this.bends(m) || this.dentable(m));
    if (!this.active) return;
    const { half, lid } = box;
    this.walls = [{ n: [-1, 0, 0], d: -half }, { n: [1, 0, 0], d: -half }, { n: [0, -1, 0], d: -half }, { n: [0, 1, 0], d: -half }, { n: [0, 0, -1], d: -lid }];
  }

  bends(machine) { return !!machine && !machine.prop && (machine.robot.mass ?? 0) >= this.least; }
  dentable(machine) { return !!machine && !machine.prop && (machine.robot.mass ?? 0) >= this.dentsFrom; }
  on(name, f) { (this.hears[name] ??= []).push(f); return this; }
  tell(name, ...what) { for (const f of this.hears[name] ?? []) f(...what); }
  get awake() { const out = []; for (const s of this.skeletons.values()) if (s.awake) out.push(s); return out; }
  asleep(body) { return !this.skeletons.get(body)?.awake; }

  /** The skeleton of a body as it is now. One that is awake stays as it is until it has gone stiff. */
  of(machine, body) {
    let s = this.skeletons.get(body);
    if (s && (s.awake || s.stamp === stampOf(machine, body))) return s;
    const from = performance.now();
    this.skeletons.set(body, s = new Skeleton(machine, body, this.options));
    this.stats.build += performance.now() - from;
    this.stats.built++;
    return s;
  }

  // --- waking ---------------------------------------------------------------------------------------------------------

  /** Who is about to run into a wall or into the other machine hard enough to bend? */
  look() {
    if (!this.active) return;
    this.machines.forEach((m, i) => {
      const { frame } = m, turns = length(frame.ang);
      if (!this.bends(m) || frame.gone || length(frame.vel) + turns * frame.far < RAMS) return;
      this.walls.forEach(({ n, d }, k) => {
        const way = mul(n, -1), at = (reach) => turns * reach - dot(frame.vel, n), meets = (reach) => { const v = at(reach); return !(v < RAMS || dot(frame.com, n) - reach - v * STEP > d + 0.002); };
        if (!meets(m.reaches(way))) return;                                       // who does not even with the block round it does not at all
        const reach = m.extent(way);
        if (meets(reach)) this.rams(`${i} wall ${k}`, at(reach), () => length(frame.ang) * reach - dot(frame.vel, n), m);
      });
    });
    for (let i = 0; i < this.machines.length; i++) for (let j = i + 1; j < this.machines.length; j++) this.lookAt(this.machines[i], this.machines[j]);
  }

  lookAt(a, b) {
    if (!this.bends(a) || !this.bends(b) || a.frame.gone || b.frame.gone) return;
    const away = sub(b.frame.com, a.frame.com), far = length(away), n = mul(away, 1 / Math.max(far, 1e-6)), v = dot(sub(a.frame.vel, b.frame.vel), n);
    if (v < RAMS || far > a.reaches(n) + b.reaches(mul(n, -1)) + 0.05 || far > a.extent(n) + b.extent(mul(n, -1)) + 0.05) return;
    this.rams(`${this.machines.indexOf(a)} ${this.machines.indexOf(b)}`, v, () => dot(sub(a.frame.vel, b.frame.vel), n), a, b);
  }

  /**
   * They are about to meet at v m/s and go soft for it. Unless they have only just met like that and nothing gave: two that jostle
   * run into each other several times a second. Then the engine has it for a while, twice as long each time, as with pushes that
   * last (lean). now(): how fast they are closing at any later moment.
   */
  rams(key, v, now, ...who) {
    const built = who.map((m) => m.build).join();
    let it = this.borne.get(key);
    if (it?.built !== built) this.borne.set(key, it = { built, held: 0, rest: 0, wait: 0.25, near: 0.06, told: -1 });
    if (this.box.time < it.rest && v < Math.min(1.2 * it.held, 2 * RAMS)) return;
    it.now = now;
    for (const m of who) { const s = this.ram(m); (s.met ??= new Map()).set(it, Math.max(v, s.met.get(it) ?? 0)); }
  }

  // It sprang back. What it still comes nearer at more than half that speed it has not met yet, or only brushed: one that drives up
  // the other's side does so for half a second. Then the engine has it for a moment only.
  bore(s) {
    const { time } = this.box;
    for (const [it, v] of s.met) {
      const still = it.now() > 0.5 * v;
      if (still && !(s.touched > s.since)) continue;
      it.held = Math.max(it.held, v);
      if (time < it.told + (still ? 0.01 : 0.1)) continue;                   // the other one of the two
      it.told = time;
      if (still) Object.assign(it, { rest: time + it.near, near: Math.min(2 * it.near, 0.25) });
      else Object.assign(it, { rest: time + it.wait, wait: Math.min(2 * it.wait, 8) });
    }
  }

  ram(m, body = m.frame) {
    const s = this.of(m, body);
    if (!s.soft) this.soften(s, true);
    s.wake(this.box.time);
    return s;
  }

  /**
   * Pushes that last: a jaw, a fork that lifts, two that are hooked into each other and pull. The engine holds them for as
   * long as the metal does. What it pushed with is known: when that is more than half of what the weakest place there
   * stands, for four looks in a row, both go soft and it shows whether something gives. What has borne a push once bears it
   * again: they are left alone for a while, twice as long each time, until they push harder or something has given.
   */
  lean() {
    if (this.count % 4) return;
    const now = this.box.time, { machines, leans } = this;
    for (let i = 0; i < machines.length; i++) for (let j = i + 1; j < machines.length; j++) {
      const [a, b] = [machines[i], machines[j]];
      if (!this.bends(a) || !this.bends(b) || a.frame.gone || b.frame.gone || length(sub(a.frame.com, b.frame.com)) > a.frame.far + b.frame.far + 1) continue;
      for (const { key, one, two, N, item, other } of this.pushesOf(a, b)) {
        const built = a.build * 65536 + b.build;
        let it = leans.get(key);
        if (it?.built !== built) leans.set(key, it = { built, n: 0, last: 0, wait: 0.25, rest: 0, held: 0 });
        if (now < it.rest && N < 1.2 * it.held) continue;
        if (N < 0.5 * Math.min(...[item, other].map((x) => (x && weakestOf(x)?.N) ?? Infinity))) continue;
        it.n = it.last === this.count - 4 ? it.n + 1 : 1;
        it.last = this.count;
        if (it.n < 4) continue;
        Object.assign(it, { n: 0, rest: now + it.wait, held: Math.max(it.held, N), wait: Math.min(2 * it.wait, 8) });
        this.ram(a, one);
        this.ram(b, two);
      }
    }
  }

  // What the engine pushed with between each body of a and each of b in its last step, all places together (N), and between
  // which two items the most. Pushes from two sides take each other away: a wedge that is only stuck pulls at nobody.
  pushesOf(a, b) {
    const { world, owners } = this.box, pairs = new Map();
    for (const body of a.bodies) {
      if (body.gone || body.loose) continue;
      for (let k = 0; k < body.rb.numColliders(); k++) {
        const mine = body.rb.collider(k), owner = owners.get(mine.handle);
        if (!owner) continue;
        world.contactPairsWith(mine, (other) => {
          const foe = owners.get(other.handle);
          if (foe?.machine !== b || foe.body.loose) return;
          world.contactPair(mine, other, (m, flipped) => {
            let j = 0;
            if (!m.numSolverContacts()) return;
            for (let c = 0; c < m.numContacts(); c++) j += m.contactImpulse(c);
            if (!(j > 0)) return;
            const key = `${body.name} ${foe.body.name}`, n = m.normal(), side = (flipped ? -1 : 1) * j / UNIT / STEP;
            let p = pairs.get(key);
            if (!p) pairs.set(key, p = { key, one: body, two: foe.body, F: [0, 0, 0], most: 0, item: null, other: null });
            p.F = add(p.F, [n.x * side, n.y * side, n.z * side]);
            if (j > p.most) Object.assign(p, { most: j, item: owner.item ?? null, other: foe.item ?? null });
          });
        });
      }
    }
    return [...pairs.values()].map((p) => ({ ...p, N: length(p.F) }));
  }

  /** While a machine is soft the engine leaves walls and other soft machines to us (PUSH in world.js); the floor stays its business. */
  soften(s, on) {
    s.soft = on;
    for (const c of this.box.shapesOf(s.body)) this.pushesAs(c, on);
  }

  pushesAs(collider, soft) {
    // Teeth are never there for the engine, nor is a tyre that gives; a band does not meet the floor (Wheels).
    const owner = this.box.owners.get(collider.handle), bits = soft ? PUSH.soft : PUSH.all;
    if (!owner || owner.kind === 'teeth' || owner.kind === 'posed' || owner.ghost) return;
    collider.setSolverGroups(owner.aloft ? (bits & ~1) >>> 0 : bits);
  }

  // --- blows ----------------------------------------------------------------------------------------------------------

  /**
   * A tooth has struck, and the two bodies have their impulse already. If that was enough to bend or break something it
   * goes in again where it really went in, for as long as it really took. r: the blow as contact.js tells it.
   */
  strike(r) {
    const { machine, link, target, item, tooth, j, ms, p } = r, foe = target.owner.machine ?? null, struck = target.mover;
    if (!this.active || (!this.bends(foe) && !this.bends(machine))) return NONE;
    const N = 1570 * length(j) / ms, J = Math.max(0, r.energy - r.cutJ);                      // the top of half a sine
    const one = this.bends(foe) && item && !item.off ? { machine: foe, item, body: item.body, local: r.other.point(p) } : null;
    const two = this.bends(machine) && tooth && !tooth.off ? { machine, item: tooth, body: tooth.body, local: r.mine.point(p) } : null;
    if (!(one && this.feels(foe, item, N, J)) && !(two && this.feels(machine, tooth, N, J))) return NONE;
    const size = length(j), dir = mul(j, 1 / size), long = ms / 1000, blow = { dir, size, long, left: long, done: 0, mover: link.spin ?? link.body, struck, p, one, two };
    if (one && this.feels(foe, item, N, J)) blow.on = this.feltAt(one, blow, 1);
    if (two && this.feels(machine, tooth, N, J)) blow.by = this.feltAt(two, blow, -1);
    this.blows.push(blow);
    this.intoCells();
    return { one: !!blow.on, two: !!blow.by };
  }

  // Whoever is soft already, or gets soft while a blow is still going on, takes it as cells and not as one lump.
  intoCells() {
    const ready = (e) => e && !e.item.off && e.item.body === e.body && !e.body.gone && !this.asleep(e.body);
    for (const b of this.blows) {
      if (!b.on && ready(b.one)) b.on = this.feltAt(b.one, b, 1);
      if (!b.by && ready(b.two)) b.by = this.feltAt(b.two, b, -1);
    }
  }

  /** Is a force of N on this item, with J behind it, worth waking its machine for? */
  feels(machine, item, N, J) {
    const { body } = item;
    if (!body || body.gone || (body.loose && body.items.size < 2)) return false;
    const weak = weakestOf(item);
    return !!weak && N > 0.5 * weak.N && J > TENTH * weak.J;
  }

  // The cell that is struck and where on it.
  feltAt({ machine, item, local }, { dir, size, done, p }, way) {
    const s = this.of(machine, item.body), cell = s.nearestCell(item, local) ?? s.cells[0], { spin } = cell, j = mul(dir, way * size);
    s.takeBack(mul(j, 1 - done / size), p, this.box.time, spin);
    // A rotor has had its share of the turning already, all of it at once. `turn` is that share, rad/s, and `lever` the arm it had
    // for it (m): the rotor may hang elsewhere by now, but that is what it was given.
    const along = spin ? spin.split(j, p).along : 0;
    return { s, c: cell.index, at: sub(local, cell.com), spin, turn: spin ? along / spin.inertia : 0, lever: along / length(j) };
  }

  /**
   * One small step of every blow that is still going on. The push rises and falls like half a sine, and its area is the
   * whole impulse. But a tooth can't push what is already faster than it is, nor a wall it is leaving: a thin plate gets out
   * of the way or tears, an axle gives, and the rotor keeps what it did not hand over.
   */
  runBlows(h) {
    // Two teeth of one disc can be at it at once, or a tooth strikes a machine that is just striking: what one blow has handed
    // over slows the other one too.
    const owed = new Map();
    for (const b of this.blows) for (const end of [b.by, b.on]) if (end?.spin) owed.set(end.spin, (owed.get(end.spin) ?? 0) + end.turn * (1 - b.done / b.size));
    const { lumps } = this, pace = (e) => ({ v: lumps.reduce((v, o, k) => v + e.g[k] * (o.b.size - o.b.done), e.v), give: e.give });
    for (const b of this.blows) {
      const use = Math.min(h, b.left), from = b.long - b.left;
      if (use <= 0) continue;
      b.left -= use;
      const jh = b.size * 0.5 * (Math.cos(Math.PI * from / b.long) - Math.cos(Math.PI * (from + use) / b.long));
      const tooth = b.by ? paceOf(b.by, b.dir, owed.get(b.by.spin), -1) : pace(b.tooth), thing = b.on ? paceOf(b.on, b.dir, owed.get(b.on.spin), 1) : pace(b.thing);
      if (tooth.v <= thing.v) continue;
      const j = Math.min(jh, (tooth.v - thing.v) / (tooth.give + thing.give));
      b.done += j;
      for (const [end, way] of [[b.on, 1], [b.by, -1]]) {
        if (!end) continue;
        this.shove(end, mul(b.dir, way * j / h), placeOf(end));
        if (end.spin) owed.set(end.spin, owed.get(end.spin) - end.turn * j / b.size);
      }
    }
  }

  // Who takes part in a blow as one lump has had all of it already. How fast the place that is struck really is, is what it does
  // now and what every newton second that has not been handed over yet would change about that.
  weighBlows() {
    const lumps = this.lumps = [];
    for (const b of this.blows) {
      b.tooth = b.by ? null : { b, m: b.mover, way: 1 };
      b.thing = b.on ? null : { b, m: b.struck, way: -1 };
      for (const e of [b.tooth, b.thing]) if (e && e.m !== GROUND) lumps.push(e);
      for (const e of [b.tooth, b.thing]) if (e) { e.v = dot(e.m.velocityAt(b.p), b.dir); e.g = []; e.give = 0; }
    }
    for (const o of lumps) {
      const body = o.m.body ?? o.m, was = [body.vel, body.ang, body.dirty, o.m.w];
      o.m.impulse(mul(o.b.dir, o.way), o.b.p);
      for (const e of lumps) e.g.push(dot(e.m.velocityAt(e.b.p), e.b.dir) - e.v);
      [body.vel, body.ang, body.dirty] = was;
      if (o.m.body) o.m.w = was[3];
    }
    lumps.forEach((e, k) => { e.give = Math.abs(e.g[k]); });
  }

  // A push on a cell. On a rotor without what would turn it on its axle: `Spin.w` has that.
  shove({ s, c, spin }, F, q) {
    s.push(c, F, q);
    if (!spin) return;
    const axis = spin.worldAxis, k = 3 * c, along = dot(cross(sub(q, vec3(s.x, c)), F), axis);
    for (let a = 0; a < 3; a++) s.t[k + a] -= along * axis[a];
  }

  // What a tooth did not get rid of goes back into its rotor, and what is over is over.
  endBlows() {
    if (!this.blows.length) return;
    for (const b of this.blows) {
      if (b.left > 1e-9) continue;
      const back = b.size - b.done;
      if (back > 0) {
        // `takeBack` has undone the push on a body that is soft. The turning of its rotor it has not.
        for (const end of [b.by, b.on]) if (end?.spin) end.spin.w -= end.turn * back / b.size;
        if (!b.by) b.mover.impulse(mul(b.dir, back), b.p);
        if (!b.on) b.struck.impulse(mul(b.dir, -back), b.p);
      }
      b.over = true;
    }
    this.blows = this.blows.filter((b) => !b.over);
  }

  /**
   * A press, a ram or a lifting arm pushes with N along dir at a world point, for ms. Nothing happens when that bends
   * nothing: then the engine's own push is the whole truth. Returns whether it does.
   */
  bend(machine, item, { at, dir, N, ms = 1000 * STEP }) {
    if (!this.active || !this.bends(machine) || !item || item.off) return false;
    const awake = !this.asleep(item.body);
    if (!awake && !this.feels(machine, item, 2 * N, Infinity)) return false;
    const s = this.of(machine, item.body), local = item.body.toLocal(at), cell = s.nearestCell(item, local);
    if (!cell) return false;
    if (!awake) s.load();
    s.wake(this.box.time);
    this.pushes.push({ s, c: cell.index, at: sub(local, cell.com), F: mul(normalize(dir), N), left: ms / 1000 });
    return true;
  }

  // --- dents ----------------------------------------------------------------------------------------------------------

  /** What a blow does to a sheet right where it lands, on a scale no cell can show. mm deep, 0 when it left none. */
  dent(foe, item, r, joules) {
    if (!this.dentable(foe) || item.off || item.def.kind !== 'part' || !item.solid) return 0;
    const form = formOf(item, false), wall = form && wallAt(form, this.toRest(item, mul(r.onItem.point(r.p), 1000)));
    if (!wall) return 0;
    const N = 1570 * length(r.j) / r.ms, it = dentOf(form.cells.stuff ?? item.material, wall.t, { J: joules, N, a: Math.max(3, 500 * (r.path?.width ?? 0.012)), R: wall.reach });
    if (it.deep < 0.15 * wall.t) return 0;
    const into = this.dirToRest(item, wall.q, r.onItem.dir(r.j));
    this.addDent(item, { at: wall.at, n: dot(into, wall.n) < 0 ? mul(wall.n, -1) : wall.n, a: it.a, R: it.R, deep: it.deep, t: wall.t });
    // Stretched too far it rips: then the tooth goes through as it always did, with the sheet pulled in round the hole.
    return it.torn ? 0 : it.deep;
  }

  // The second blow on one spot goes on from the first: the joules add up, not the depths. A sheet has room for a few dozen.
  addDent(item, dent) {
    const { dents } = item.form, here = dents.filter((d) => length(sub(d.at, dent.at)) < 0.7 * dent.a + 2 && dot(d.n, dent.n) > 0.9).reduce((s, d) => s + d.deep, 0);
    const deep = here ? Math.hypot(here, dent.deep) - here : dent.deep;
    if (dents.length >= 60 || deep < 0.1 * dent.t) return;
    dents.push({ ...dent, deep, fresh: true });
    (this.dented ??= new Map()).set(item, this.count);
  }

  // --- cuts and pieces --------------------------------------------------------------------------------------------------

  /** Where cell k of an item is against how it was drawn, also in the middle of a blow. */
  nowOf(item, k) {
    const { form } = item, s = this.skeletons.get(item.body), cell = s?.awake ? s.byItem.get(item)?.list[k] : null;
    return cell ? chain(s.transformOf(cell.index), form.T[k]) : form.T[k];
  }

  cellAt(item, q) {
    const { form } = item;
    if (form.T.length === 1) return 0;
    let best = 0, least = Infinity;
    form.parts.forEach((part, k) => {
      if (!part.share) return;
      const d = length(sub(putAt(this.nowOf(item, k), part.com), q));
      // The nearest box, not the nearest middle: cells of a long rail are long.
      const p = putAt(inverse(this.nowOf(item, k)), q), P = part.points;
      let far = 0;
      for (let a = 0; a < 3; a++) { let lo = Infinity, hi = -Infinity; for (let i = a; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } far += Math.max(lo - p[a], 0, p[a] - hi) ** 2; }
      const by = far + 1e-6 * d;
      if (by < least) { least = by; best = k; }
    });
    return best;
  }

  toRest(item, q) {
    if (!item.form) return q;
    const p = mul(q, 0.001);
    return mul(putAt(inverse(this.nowOf(item, this.cellAt(item, p))), p), 1000);
  }

  dirToRest(item, _q, d) { return item.form ? matVec(inverse(this.nowOf(item, this.cellAt(item, mul(_q, 0.001)))).R, d) : d; }

  /** An item was cut: its shape at rest gets the same cut, so that it bends with the rest from now on. */
  cut(item, tool) {
    const { form } = item;
    if (!form) return;
    const { axes: [p, q], at, bt, grid } = form.cells, box = tool.boundingBox(), one = grid.length === 1;
    let rest = form.rest;
    grid.forEach(([a, b], k) => {
      const T = this.nowOf(item, k), part = form.parts[k];
      if (!one && (!part.share || !meets(movedPoints(T, part.points), box))) return;
      let there = tool.transform(matrixFor(inverse(T)));
      // Of a part that has bent each cell only gets what was cut out of it.
      const trim = (n, x) => { const next = there.trimByPlane(n, x); there.delete(); there = next; };
      if (a > 0) trim(p, at[a]);
      if (a < at.length - 2) trim(p.map((x) => -x), -at[a + 1]);
      if (b > 0) trim(q, bt[b]);
      if (b < bt.length - 2) trim(q.map((x) => -x), -bt[b + 1]);
      if (there.volume() > 1) {
        const next = rest.subtract(there), { min, max } = there.boundingBox();
        rest.delete();
        rest = next;
        form.notches.push(mul(add(min, max), 0.5));
        cutHulls({ get hulls() { return form.hulls; }, set hulls(x) { form.hulls = x; }, solid: rest, body: {} }, there);
      }
      there.delete();
    });
    if (rest.numTri() > 6000) { const light = rest.simplify(0.15); rest.delete(); rest = light; }
    form.rest = rest;
    form.stale = true;
    const own = this.skeletons.get(item.body)?.byItem.get(item);
    if (own) own.was = null;
  }

  /** An item fell in pieces: each gets its part of the shape at rest. */
  parted(item, pieces) {
    const { form } = item;
    if (!form || !pieces.length) return;
    const all = [item, ...pieces], mineOf = all.map(() => []), { dents } = form;
    for (const solid of form.rest.decompose()) {
      const { min, max } = solid.boundingBox(), mid = mul(add(min, max), 0.5), v = solid.volume();
      if (v < CRUMB && !item.crumbs?.length) { solid.delete(); continue; }
      // Where the middle of this piece is now, and which of them is there and as big.
      const q = this.bentAt(item, mul(mid, 0.001));
      let best = 0, least = Infinity;
      all.forEach((x, k) => {
        if (!x.solid) return;
        const b = x.solid.boundingBox(), far = [0, 1, 2].reduce((s, a) => s + Math.abs((b.min[a] + b.max[a]) / 2000 - q[a]), 0), by = far + 0.3 * Math.abs(Math.cbrt(Math.max(x.volume ?? 1, 1)) - Math.cbrt(Math.max(v, 1))) / 1000;
        if (by < least) { least = by; best = k; }
      });
      mineOf[best].push(solid);
    }
    all.forEach((x, k) => {
      const list = mineOf[k];
      if (!list.length) { if (x !== item) x.form = null; return; }
      const rest = list.length === 1 ? list[0] : joined(list);
      const mine = x === item ? form : { ...form, T: form.T.map((T) => ({ R: [...T.R], t: [...T.t] })), seams: form.seams.map((s) => ({ ...s })), notches: [], told: new Set(form.told) };
      const hulls = hullsWithin({ solid: rest }, form.was ?? form.hulls);
      if (x === item) { form.was = form.hulls; form.rest.delete(); }
      Object.assign(mine, { rest, hulls: hulls.length ? hulls : form.hulls, stale: true, pieces: null });
      mine.dents = dents.filter((d) => liesOn(rest, d.at)).map((d) => (x === item ? d : { ...d, told: false }));
      x.form = mine;
    });
    form.was = null;
    // In the middle of a blow the pieces are still the cells they were.
    const s = this.skeletons.get(item.body), own = s?.awake ? s.byItem.get(item) : null;
    if (own) for (const x of pieces) if (x.form) s.byItem.set(x, { ...own, form: x.form, split: false });
  }

  // The cells of a piece: a place at rest (m) where it is now.
  bentAt(item, p) {
    const { cells, T } = item.form, a = 1000 * dot(p, cells.axes[0]), b = 1000 * dot(p, cells.axes[1]);
    let best = 0, least = Infinity;
    cells.grid.forEach(([i, j], k) => {
      const by = Math.max(cells.at[i] - a, a - cells.at[i + 1], 0) + Math.max(cells.bt[j] - b, b - cells.bt[j + 1], 0);
      if (by < least) { least = by; best = k; }
    });
    return putAt(this.nowOf(item, best), p, T);
  }

  restOf(item) { return item.form?.rest ?? item.solid; }

  gOf(item) {
    const s = this.skeletons.get(item?.body);
    if (!s?.awake) return 0;
    const cell = s.byItem.get(item)?.list.find(Boolean);
    return cell ? length(sub(vec3(s.v, cell.index), vec3(s.v0, cell.index))) / STEP / GRAVITY : 0;
  }

  // --- the steps ------------------------------------------------------------------------------------------------------

  step(dt = STEP) {
    this.count++;
    if (!this.active) return;
    if (this.dented) this.showDents();
    for (const s of this.awake) if (s.stale) this.renew(s);
    const list = this.awake;
    if (!list.length) return;
    this.intoCells();
    const from = performance.now(), { touch } = this, now = this.box.time;
    const N = Math.max(...list.map((s) => s.substeps)), h = dt / N;
    touch.begin();
    for (const s of list) { s.v0.set(s.v); s.load(); if (!s.moved) { s.moved = true; s.settleDown(); s.v0.set(s.v); } }
    const trod = this.trodden();
    for (const s of list) { this.shoe(s); touch.shore(s, this.walls, FLOOR); }
    const pairs = [];
    for (const s of list) pairs.push(...touch.within(s));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (list[i].soft && list[j].soft && list[i].machine !== list[j].machine) pairs.push(...touch.between(list[i], list[j]));
    if (this.blows.length) this.weighBlows();
    for (let k = 0; k < N; k++) {
      touch.first = k === 0;
      touch.last = k === N - 1;
      touch.held = 0;
      for (const s of list) {
        s.forces(h);
        if (s.soft) touch.planes(s, this.walls, h, now);
        touch.planes(s, FLOOR, h, now, true);
      }
      if (this.blows.length) this.runBlows(h);
      for (const f of this.pushes) if (f.left > 0) { f.s.push(f.c, f.F, placeOf(f)); f.left -= h; }
      for (const { s, c, F, T } of trod) { s.shove(c, F, T); this.trod += h / 2 * s.shoved(c, F, T); }
      for (const p of pairs) touch.push(p, h, now);
      touch.arrive(h, now);
      for (const s of list) touch.heat += s.move(h);
      for (const { s, c, F, T } of trod) this.trod += h / 2 * s.shoved(c, F, T);
    }
    // A sum that has run away must never get into the bodies.
    const lost = list.filter((s) => !s.sound());
    if (lost.length) this.giveUp(lost);
    for (const s of list) if (s.awake) { this.pinch(s); this.gave(s, now); this.feelOpen(s, now); s.hurry(dt); s.sortIslands(); s.store(dt); this.follow(s); this.tow(s); this.seat(s); }
    this.endBlows();
    this.pushes = this.pushes.filter((f) => f.left > 1e-9);
    this.stats.steps++;
    this.stats.small += N;
    this.stats.ms += performance.now() - from;
  }

  // --- tyres ------------------------------------------------------------------------------------------------------------

  /**
   * Asked by tread.js before it lets a tyre push off something: is that our business now? While a machine is soft, walls and
   * other soft machines are, or a car that is rammed in the wheel would stop dead with not a mark on it: a wheel that is hit
   * has to bend its own axle. The floor stays with the tyre, and so do bands.
   */
  holds(spin, owner, face) {
    this.asked = true;
    const s = this.soft(spin.body);
    if (s && spin.cell && !s.inMain[spin.cell.index]) return true;                  // torn off: it flies by itself
    return s && !this.tread.tracks?.shoeOf(spin) && (face ? face.surface !== 'floor' : owner?.machine !== spin.body.machine && !!this.soft(owner?.body));
  }

  soft(body) { const s = this.skeletons.get(body); return s?.awake && s.soft ? s : null; }

  /**
   * A wheel of a soft machine stands where its cell is and moves as that does, not as it would on a stiff one. A front that folds
   * at a wall leans the machine as a whole far into the floor while its wheels are still on top of it: tyres that were squashed by
   * that threw 110 kg up again with a third of what they had come with.
   */
  seat(s) {
    const { tread } = this, { body } = s;
    for (const c of s.cells) {
      const { spin } = c;
      if (!spin || spin.cell === c || !tread?.takes(spin) || tread.tracks?.shoeOf(spin) || heldBy(spin) !== spin) continue;
      const stiff = Object.getPrototypeOf(spin), k = 3 * c.index, here = () => s.awake && spin.body === body && spin.cell === c;
      spin.cell = c;
      spin.placed = function () {
        if (!here()) return stiff.placed.call(this);
        if (this.spot?.of !== c || this.spot.rot !== body.rot || this.spot.pos !== body.pos) {
          const { R, t } = s.transformOf(c.index);
          this.spot = { of: c, rot: body.rot, pos: body.pos, c: body.toWorld(putAt({ R, t }, this.at)), axis: body.dirToWorld(matVec(R, this.axis)), mid: body.toWorld(vec3(s.p, c.index)) };
        }
        return this.spot;
      };
      // What the cell does beyond the body. About its axle it turns with nobody.
      spin.velocityAt = function (p) {
        const v = stiff.velocityAt.call(this, p);
        if (!here()) return v;
        const { mid, axis } = this.placed(), turn = vec3(s.uw, c.index), own = addScaled(turn, axis, -dot(turn, axis)), out = cross(own, sub(p, mid));
        return [v[0] + s.u[k] + out[0], v[1] + s.u[k + 1] + out[1], v[2] + s.u[k + 2] + out[2]];
      };
    }
  }

  unseat(s) { for (const { spin } of s.cells) if (spin?.cell) { delete spin.cell; delete spin.placed; delete spin.velocityAt; spin.spot = null; } }

  /**
   * What the floor has just given to the tyres of soft machines went to each machine as a whole and at once. It is taken off again
   * and goes in where the wheel is, over the whole step. trod: J that this gives more than the other would have; test/ledger.mjs asks.
   */
  trodden() {
    const out = [], { tread } = this;
    if (!tread || tread.at !== tread.bout.count) return out;
    for (const row of tread.touched) {
      const { by: spin, p } = row, c = spin.cell, s = c && this.soft(spin.body);
      if (!s || s.cells[c.index] !== c) continue;
      const J = row.pushed();
      if (!(length(J) > 0)) continue;
      const { mid, axis } = spin.placed(), l = cross(sub(p, mid), J), had = s.moving();
      s.unpush(J, spin.split(J, p).onBody);
      this.trod += s.moving() - had;
      out.push({ s, c: c.index, F: mul(J, 1 / STEP), T: mul(addScaled(l, axis, -dot(l, axis)), 1 / STEP) });
    }
    return out;
  }

  // What is round a wheel while its machine is soft: rubber that gives until it lies on the rim (each place that touches has a
  // quarter of it), `skip` when tread.js looks after it.
  shoe(s) {
    for (const c of s.cells) {
      const had = c.tyre?.stop ?? 0;
      c.skip = false;
      c.tyre = this.tyreOn(s, c);
      if (had && had !== c.tyre?.stop) this.touch.slacken(s, c.index);
    }
  }

  tyreOn(s, c) {
    if (!c.spin || !s.inMain[c.index] || !this.tread?.takes(c.spin)) return null;
    const wheel = this.tread.wheelOf(c.spin);
    if (!wheel || !this.asked) { c.skip = true; return null; }
    const { stop } = wheel;
    return stop > 0 ? { k: wheel.law(0.6 * stop).N / (0.6 * stop) / 4, c: wheel.damping / 4, stop, hard: 0 } : null;
  }

  // Pinched between the rim and what it ran into, an air tyre is cut (tread.js has the same for the floor).
  pinch(s) {
    for (const { tyre, spin } of s.cells) {
      if (tyre && spin && tyre.hard > PINCH * (this.tread.wheelOf(spin)?.w ?? 1) / 0.185) this.tread.holed(spin, { mm2: 600 });         // no spin: the wheel has come off
    }
  }

  giveUp(lost) {
    for (const s of lost) { this.unseat(s); drop(this, s); this.letGo(s); this.stats.lost = (this.stats.lost ?? 0) + 1; }
    this.touch.forget();
    if (!Number.isFinite(this.touch.heat)) this.touch.heat = 0;
    this.pushes = this.pushes.filter((f) => f.s.awake);
    for (const b of this.blows) { if (b.on && !b.on.s.awake) b.on = null; if (b.by && !b.by.s.awake) b.by = null; }
    this.blows = this.blows.filter((b) => b.on || b.by);
  }

  // Is anything still giving? Creep under a steady push is not worth staying awake for.
  gave(s, now) {
    if (s.spent - (s.counted ?? 0) > Math.max(ENOUGH * s.body.mass, 4e-4 * s.spent)) s.yielded = now;
    s.counted = s.spent;
  }

  // Faces that lie on each other without holding are touching, like any contact.
  feelOpen(s, now) {
    for (const e of s.gone) {
      if (s.open[e] < 2) continue;
      s.open[e] = 1;
      s.felt[s.ties[e].i] = s.felt[s.ties[e].j] = now;
    }
  }

  // --- what the engine collides with while a machine is soft ------------------------------------------------------------

  /** Shapes of cells that have gone somewhere go along, without being made anew. Everything else stays as it is. */
  follow(s) {
    for (const [item, own] of s.byItem) {
      const { list, rotor } = own;
      if (rotor && list[0].item !== item) continue;
      if (!own.split) {
        let far = 0;
        for (const c of list) if (c) far = Math.max(far, s.wentBy(c.index));
        if (far < WANDER) continue;
        this.split(s, item, own);
      }
      for (const c of list) if (c) this.carry(s, c);
    }
  }

  /**
   * What hangs on it by a hinge or a slide goes along with the metal its pin sits in while that bends, not all at once at the
   * end. And so does the other half: what hangs there may bend round its own pin.
   */
  tow(s) {
    const { machine, body } = s;
    for (const link of machine.links) {
      if (link.virtual || !link.joint) continue;
      const pin = link.body === body ? s.pinOf(link) : null;
      if (pin && length(sub(pin, link.led ?? link.at)) > 2e-4) link.joint.setAnchor2(toUnits(link.led = pin));
      if (link.parentBody !== body) continue;
      const cell = s.carrierOf(link);
      if (!cell) continue;
      const at = putAt(s.transformOf(cell.index), link.at);
      if (length(sub(at, link.towed ?? link.at)) < 2e-4) continue;
      link.towed = at;
      link.joint.setAnchor1(toUnits(at));
    }
  }

  letGo(s) {
    for (const link of s.machine.links) {
      if (link.led && link.body === s.body) { link.led = null; link.joint?.setAnchor2(toUnits(link.at)); }
      if (!link.towed || link.parentBody !== s.body) continue;
      link.towed = null;
      link.joint?.setAnchor1(toUnits(link.at));
    }
  }

  // From here on every cell of this item has shapes of its own. A part that is one cell keeps the ones it has.
  split(s, item, own) {
    const { list, rotor, form } = own;
    own.split = true;
    own.was = { hulls: item.hulls, of: form?.hulls };
    for (const c of list) if (c) c.went = 0;
    if (rotor) { const { spin } = list[0]; list[0].colliders = [...spin.colliders]; list[0].hulls = []; return; }
    if (list.length === 1) { const was = item.hulls; list[0].colliders = [...item.colliders]; list[0].hulls = item.hulls = was.map(copyHull); this.hand(item, was); return; }
    const { machine, body } = s, { grip } = item.def.spec ?? {}, groups = this.damage.bitsOf(item), material = grip ? { ...item.material, grip } : item.material;       // as in machine.addItemColliders
    machine.dropItemColliders(item);
    const all = [], pieces = piecesOf(form);
    list.forEach((c, k) => {
      if (!c) return;
      // For the engine they stay as they are at rest and only their place is told: then what corners.js works out for them, which is
      // the dearest thing here, holds for every time the item goes soft.
      c.base = form.T[k];
      c.hulls = [];
      c.colliders = [];
      for (const P of pieces[k]) {
        if (!shapes.has(P)) shapes.set(P, new Hull(Float32Array.from(P)));
        const rest = shapes.get(P);
        if (!rest.ok) continue;
        const hull = copyHull(rest);
        moveHull(hull, c.base);
        hull.rest = null;
        c.hulls.push(hull);
        for (const points of standing(rest)) {
          const desc = machine.colliderDesc(points, material, { groups, link: item.link }), made = desc && this.box.addCollider(desc, body, { machine, item, hull, kind: 'item' });
          if (!made) continue;
          put(made, c.base);
          item.colliders.push(made);
          c.colliders.push(made);
          if (s.soft) this.pushesAs(made, true);
        }
      }
      all.push(...c.hulls);
    });
    item.hulls = all;
  }

  // Teeth ask the engine's shapes who they belong to: they get the copies that move.
  hand(item, was) {
    for (const c of item.colliders) { const o = this.box.owners.get(c.handle), k = o ? was.indexOf(o.hull) : -1; if (k >= 0) o.hull = item.hulls[k]; }
  }

  carry(s, cell) {
    const c = cell.index, far = s.wentBy(c);
    if (cell.went === undefined) cell.went = 0;
    if (Math.abs(far - cell.went) < 2e-4 && far < WANDER) return;
    cell.went = far;
    const T = s.transformOf(c), whole = cell.base ? chain(T, cell.base) : T;
    for (const col of cell.colliders ?? []) if (col.isValid()) put(col, whole);
    for (const h of cell.hulls ?? []) moveHull(h, T);
    for (const col of cell.colliders ?? []) {
      const o = this.box.owners.get(col.handle);
      if (o?.hull && o.block) { o.body.spans(o.block = { at: o.hull.centre, half: mul(sub(o.hull.max, o.hull.min), 0.5) }); o.until = 0; }
    }
  }

  // --- afterwards -----------------------------------------------------------------------------------------------------

  /** After the engine's step: tears, and those that have come to rest go stiff again. */
  settle() {
    if (!this.active) return;
    this.lean();
    const list = this.awake;
    if (!list.length) return;
    // Who was woken just now (lean) has not moved yet: its cells are not anywhere so far, and none of them flies.
    for (const s of list) { if (s.moved && s.islands.length > 1) this.flyFree(s); this.film(s); }
    const now = this.box.time, ends = new Set(list.filter((s) => this.isOver(s, now)));
    // Two that lean on each other go stiff together, or one of them would fall through the other.
    const leaning = list.filter((s) => s.soft && now - s.touched <= QUIET);
    if (leaning.length > 1 && !leaning.every((s) => ends.has(s))) for (const s of leaning) ends.delete(s);
    for (const s of ends) this.setStiff(s);
  }

  // What has torn off goes its own way while the engine pushes the body it came from.
  flyFree(s) {
    const { body } = s, { n, p, u, uw, own, x, v, w, r } = s;
    for (let c = 0; c < n; c++) {
      if (s.inMain[c]) continue;
      const k = 3 * c, q = 9 * c, X = vec3(x, c), here = body.velocityAt(X), local = body.toLocal(X), B = body.rot;
      v[k + 2] -= GRAVITY * STEP;
      for (let a = 0; a < 3; a++) {
        p[k + a] = local[a]; u[k + a] = v[k + a] - here[a]; uw[k + a] = w[k + a] - body.ang[a];
        for (let b = 0; b < 3; b++) own[q + 3 * a + b] = B[a] * r[q + b] + B[3 + a] * r[q + 3 + b] + B[6 + a] * r[q + 6 + b];
      }
      for (const col of s.cells[c].colliders ?? []) if (col.isValid()) col.setSolverGroups(0);
    }
  }

  isOver(s, now) {
    if (this.blows.some((b) => b.on?.s === s || b.by?.s === s) || this.pushes.some((f) => f.s === s) || now - s.since <= QUIET) return false;
    const free = now - s.touched > QUIET, gives = now - s.yielded <= 2 * QUIET;
    if (free && (s.trembling() < 0.002 * s.spent + 0.02 * s.body.mass || now - s.touched > LONGEST)) return true;
    if (!free && !gives && now - s.since > LONGEST / 2) return true;            // still pushing, but nothing bends: the engine can do that
    return now - s.touched > CLEAR / 2 && s.islands.slice(1).some((lot) => lot.every((c) => now - s.felt[c] > CLEAR));
  }

  /**
   * Something has been cut off or broken by others while it was soft: that is another structure. This one ends, and what
   * still pushes goes on pushing the new one.
   */
  renew(s) {
    const { soft, body } = s, now = this.box.time, ends = [...this.blows.flatMap((b) => [b.on, b.by]), ...this.pushes].filter((e) => e?.s === s);
    s.load();
    for (const e of ends) { e.q = placeOf(e); e.item = s.cells[e.c].item; }
    this.setStiff(s, true);
    const wake = (machine, b) => { const t = this.of(machine, b); if (!t.awake) { t.load(); t.wake(now); } return t; };
    for (const e of ends) {
      const { item } = e, home = item.body && !item.body.gone && !item.shredded ? item.body : body;
      if (home.gone || !home.items.size) { e.s = null; continue; }
      const t = wake(s.machine, home), local = home.toLocal(e.q), cell = t.nearestCell(item, local) ?? t.cells[0];
      Object.assign(e, { s: t, c: cell.index, at: sub(local, cell.com), turn: cell.spin === e.spin ? e.turn : 0, lever: cell.spin === e.spin ? e.lever : 0, spin: cell.spin });
    }
    this.blows = this.blows.filter((b) => { if (b.on && !b.on.s) b.on = null; if (b.by && !b.by.s) b.by = null; return b.on || b.by; });
    this.pushes = this.pushes.filter((f) => f.s);
    if (soft && !body.gone) { const t = wake(s.machine, body); if (!t.soft) this.soften(t, true); }
  }

  /** The new shape becomes the shape. */
  setStiff(s, keep = false) {
    const from = performance.now();
    s.awake = false;
    this.unseat(s);
    if (!keep) this.pushes = this.pushes.filter((f) => f.s !== s);
    if (!this.awake.length) this.touch.forget();
    const report = bake(this, s);
    this.letGo(s);
    if (!report && s.met) this.bore(s);
    s.met = null;
    this.stats[report ? 'baked' : 'sprung']++;
    this.stats.bake += performance.now() - from;
    if (report) this.onBake?.(report);
  }

  // A dent needs no skeleton. Many come at once, so they are pressed in together, a few times a second at most.
  showDents() {
    for (const [item, since] of this.dented) {
      if (this.count - since < 24 && this.count % 48) continue;
      this.dented.delete(item);
      if (item.off && !item.body || item.shredded || !item.form || !this.asleep(item.body)) continue;
      writeForm(this, item.machine, [item], { spent: 0, dentsOnly: true });
    }
    if (!this.dented.size) this.dented = null;
  }

  // --- for slow motion ------------------------------------------------------------------------------------------------

  film(s) {
    if (this.options.soft === false || s.machine.frame !== s.body) return;
    let f = this.films.get(s);
    if (!f) this.films.set(s, f = { from: this.box.time, frames: [], k: 0 });
    if (f.k++ % FILM || f.frames.length >= FILMS) return;
    f.frames.push({ p: Float32Array.from(s.p), own: Float32Array.from(s.own), pos: s.body.pos, rot: s.body.rot });
  }

  free() {
    for (const form of new Set(this.machines.flatMap((m) => m.items.map((i) => i.form)))) form?.rest.delete();
    for (const m of this.machines) for (const i of m.items) i.form = null;
    this.skeletons.clear();
  }
}

// ------------------------------------------------------------------------------------------------------------- helpers

// What the weakest seam or the joints of an item stand, and the joules it takes up as a spring until then.
function weakestOf(item) {
  const form = formOf(item, false);
  if (!form) return null;
  let N = Infinity, J = 0, joints = 0;
  form.cells.seams.forEach((s, e) => {
    const { live, k } = form.seams[e];
    if (!live) return;
    const M = Math.min(k.M1, k.M2), F = Math.min(4 * M / Math.max(s.gap, 20), k.shear);                                // N mm, mm
    if (F < N) { N = F; J = M * M / (2 * (k.M1 < k.M2 ? k.k1 : k.k2)) / 1000; }
  });
  for (const j of item.joints) if (!j.broken) joints += Math.min(j.shearN, j.tensileN);
  // Bolts and beads give half a millimetre before they carry all they can.
  return joints && joints < N ? { N: joints, J: joints * 0.00025 } : { N, J };
}

/** How fast the place where a blow works goes along dir, and what a newton second would change of that. rest: how much of the
 * blow is still to come. side: does it get the push (1) or the other one (-1)? */
// owed: what the rotor has lost already and would get back if its blows ended now, rad/s.
function paceOf({ s, c, at, spin, lever }, dir, owed, side) {
  const arm = sub(placeOf({ s, c, at }), vec3(s.x, c)), w = vec3(s.w, c), l = cross(arm, dir);
  let v = dot(add(vec3(s.v, c), cross(w, arm)), dir), give = 1 / s.m[c], round = dot(l, l);
  if (spin) {
    // What turns the rotor on its axle goes into the rotor and not into the cell: see shove().
    const axis = spin.worldAxis, along = dot(l, axis);
    v += side * lever * (spin.w - owed) - along * dot(w, axis);
    round -= along * along;
    give += lever * lever / spin.inertia;
  }
  return { v, give: give + Math.max(round, 0) / s.i[c] };
}

const placeOf = ({ s, c, at }) => { const k = 9 * c, { r, x } = s; return [0, 1, 2].map((a) => x[3 * c + a] + r[k + 3 * a] * at[0] + r[k + 3 * a + 1] * at[1] + r[k + 3 * a + 2] * at[2]); };

/** The sheet a point lies on (mm, at rest): its normal, how thick it is there, how far it is to where it is held or ends. */
function wallAt({ cells }, q) {
  const { axes, lo, hi } = cells, size = hi.map((x, k) => x - lo[k]);
  if (size[2] > 0.12 * size[1]) return null;
  const inside = [0, 1].map((k) => Math.min(dot(q, axes[k]) - lo[k], hi[k] - dot(q, axes[k])));
  if (Math.min(...inside) < -3) return null;
  // On the sheet, not on the hull of whatever hit it.
  const at = add(q, mul(axes[2], (lo[2] + hi[2]) / 2 - dot(q, axes[2])));
  return { n: axes[2], t: size[2], at, q, reach: clamp(1.2 * Math.max(...inside, 0), 8 * size[2], 25 * size[2]) };
}

function liesOn(solid, p) {
  const { min, max } = solid.boundingBox();
  return [0, 1, 2].every((k) => p[k] > min[k] - 8 && p[k] < max[k] + 8);
}

function meets(points, { min, max }) {
  for (let k = 0; k < 3; k++) {
    let lo = Infinity, hi = -Infinity;
    for (let i = k; i < points.length; i += 3) { lo = Math.min(lo, points[i]); hi = Math.max(hi, points[i]); }
    if (hi * 1000 < min[k] - 1 || lo * 1000 > max[k] + 1) return false;
  }
  return true;
}

function joined(list) {
  let all = list[0];
  for (const s of list.slice(1)) { const next = all.add(s); all.delete(); s.delete(); all = next; }
  return all;
}

const copyHull = (h) => { const out = Object.create(Object.getPrototypeOf(h)); return Object.assign(out, h, { points: Float64Array.from(h.points), planes: Float64Array.from(h.planes), rest: null }); };

const put = (collider, { R, t }) => { collider.setTranslationWrtParent(toUnits(t)); collider.setRotationWrtParent(xyzw(quatFromMat(R))); };
const shapes = new WeakMap();                    // piece at rest (piecesOf) → its Hull

/** A convex piece in its new place: its corners and planes from where they were when the machine went soft. */
function moveHull(h, { R, t }) {
  h.rest ??= { points: Float64Array.from(h.points), planes: Float64Array.from(h.planes) };
  const { points, planes } = h.rest;
  h.points = movedPoints({ R, t }, points);
  if (h.planes === planes || h.planes.length !== planes.length) h.planes = new Float64Array(planes.length);
  for (let i = 0; i < planes.length; i += 4) {
    const x = planes[i], y = planes[i + 1], z = planes[i + 2], a = R[0] * x + R[1] * y + R[2] * z, b = R[3] * x + R[4] * y + R[5] * z, c = R[6] * x + R[7] * y + R[8] * z;
    h.planes[i] = a; h.planes[i + 1] = b; h.planes[i + 2] = c; h.planes[i + 3] = planes[i + 3] + a * t[0] + b * t[1] + c * t[2];
  }
  h.measure();
}
