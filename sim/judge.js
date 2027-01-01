// The referee, the judges, the statistics, and the report each agent gets about its own machine.
//
// Everything here is counted or measured during the fight. The report says what broke, when, under
// which load, what it could hold, and what would have held.

import { GRAVITY, add, sub, mul, dot, cross, clamp, normalize, quatFromAxis } from './world.js';
import { storyOf, boltsOf, chipsOf } from './story.js';
import { frontOf } from './machine.js';
import { blowOf, scaleOf } from './scale.js';
import { pulseOf, hasItsWheel } from './pulse.js';
import { Missed, missedLine } from './missed.js';

const itemOf = (note) => note.item ?? note.event?.item;

const LET_GO = { bolts: 'the bolts let go', weld: 'the weld tore', glue: 'strap or glue let go', cut: 'cut off', broke: 'its seat broke', burnt: 'burnt off', round: 'the band was torn off what it runs round' };
const TICK = 0.1;                 // s between looks
// What became of one that was counted out, after its name.
const FATE = {
  'no power': 'had no power left', 'no signal': 'heard no orders any more', 'no drive': 'had nothing left that drives it',
  'upside down': 'lay on its back and stayed there', 'on its side': 'lay on its side and stayed there',
  'gave up': 'gave up', stuck: 'was stuck and did not come free', 'not moving': 'did not move any more',
};
/** Said when such a fall has decided a fight all the same. */
const OURS = 'Nobody struck it: our balance let it fall, and there was no room to stand it up again.';
/** 'lies on its back' (howLies) is said as it is. */
const fateOf = (why) => (why?.startsWith('lies ') ? `lay ${why.slice(5)} and did not get up` : FATE[why] ?? 'was counted out');

// "Can't move itself 0.25 m in ten seconds": 2.5 s in which nobody says anything, because a machine may stand still to
// spin up, and then ten numbers. Whoever has no power or nothing that drives it any more is known to be finished: after
// 1.5 s, so that a receiver that restarts isn't taken for dead, the count begins at five.
// Joules are for two of 13.6 kg and go with the weight of the lighter one, metres for a box of 7 m and go with the box.
const MOVE = 0.25;                // m
const PATIENCE = 2.5;             // s
const COUNT = 10;                 // numbers
const PACE = 0.75;                // s from one to the next
const LATE = 5;                   // the number at which the count of a finished machine begins
const LIMP = 1.5;                 // s without any push on its wheels or legs: nothing is being held back
const HOLD = 5;                   // s two machines may hang together without anything happening; half of it when one lies there with its wheels in the air
const PIN = 10;                   // s they may hang together at all
const LOOSE = 1;                  // s without contact after which they no longer hang together: two that are wedged side by side touch now and then
const SHOVE = 0.35;               // m the two of them have to get about in HOLD for it to be a shoving match
const HIT = 5;                    // J from which on it is called a hit
const BLOW = 10;                  // J from which a blow means that something is happening
const LANDED = 0.75;              // J for each kilogram of the lighter machine: such a blow shows that there is still a fight. 10 J at 13.6 kg
const REPLY = 30;                 // J a machine that can't drive has to land for the referee to wait with the next number
const CLEAR = 1.4;                // m of floor between them when the referee lets go
const SHOVED = 0.8;               // s after contact in which moving doesn't count as its own doing
const THROWN = 2.5;               // s: the same for one that has neither come to rest nor found its wheels again since
const RISE = 4;                   // s a mech may try to get up without coming any further up, in a box of 7 m; what is taller falls and rises more slowly, with the root
const BRISK = 15;                 // ticks: who covers MOVE in this time is moving, whatever for
const LAIN = 15;                  // s on its back, its side or an end, and the count begins, whatever it does and whatever is done to it
const RISEN = 5;                  // ticks back on its wheels or feet after which it is up
const BREAK = 3;                   // s after the warning for two idle mechs to break under their own power
const TOUCHED = 0.25;             // of a blow: enough to show that somebody strikes
const RIGHTED = 5;                // the number at which a mech that fell by no fault of its own is stood up again
const FOUGHT = 2;                 // s before a fall in which a blow or a push makes it part of the fight
const POINTS = 0.7;               // cosine: so near a nose or an arm has to point at the other one
const ANEW = 0.25;                // s without a tooth after which a saw strikes anew, and SAWN s of holding it on are a blow each
const SAWN = 1;
const DOWN = new Set(['down', 'fall', 'rise']);        // what a mech is at that does not stand

export class Judge {
  constructor({ box, machines, contacts, damage, emit, power, seconds, referee = true, quiet = 0 }) {
    Object.assign(this, { box, machines, contacts, damage, emit, power, seconds, referee });
    this.next = 0;
    this.over = null;
    this.scale = scaleOf(Math.min(...machines.filter((m) => !m.prop).map((m) => m.robot.mass || 13.6)));
    this.wide = clamp(box.size / 7, 0.4, 3.5);
    this.move = MOVE * this.wide;
    this.mechs = machines.slice(0, 2).some((m) => m.robot.design?.mech);
    this.lock = null;              // { from, since, gap, at }: they hang together, see watchLock()
    this.lastBlow = -9;
    this.parting = null;
    this.quiet = { most: quiet, since: 0, told: false };          // nothing has landed since then, see watchQuiet()
    // Between mechs a blow is what their pilots and the picture are told as one (sim/scale.js): then nobody may say that nothing has landed
    const lighter = Math.min(...machines.filter((m) => !m.prop).map((m) => m.robot.mass || 13.6));
    this.felt = this.mechs ? blowOf(lighter) : HIT * this.scale.J;
    this.worth = this.mechs ? this.felt : LANDED * lighter;
    this.large = this.mechs && lighter >= 100;
    this.missed = new Missed({ box, machines, least: this.felt });
    this.sides = machines.slice(0, 2).map(() => ({
      anchor: null, trail: [], still: 0, idle: 0, gain: 0, meant: 0, count: 0, flipped: false, last: null, lastTouch: -9,
      settled: true, why: null, dead: 0, mute: 0, acted: 0, held: -9, armed: false, helpless: false,
      closing: 0, facing: 0, pushed: 0, lain: 0, risen: RISEN, went: -9,
      landed: 0, blow: null, struck: -9, fall: null,          // between mechs: its blows, the last one that it took, how it went down
      stats: {
        dealtJ: 0, hits: 0, biggest: null, topSpeed: 0, distance: 0, lost: [], cutFrom: 0, energyUsed: 0,
      },
      blows: { bites: 0, skids: 0, bangs: 0, biteJ: 0, skidJ: 0, depth: 0, speed: 0, walls: 0, wallJ: 0, minTip: Infinity },
      taken: { hits: 0, J: 0, biggest: null, falls: 0, worstFall: null },
      notes: [], power: { minVolts: Infinity, maxAmps: 0, hot: {} },
    }));
  }

  // --- what the rest of the simulation reports --------------------------------------------------

  hit(r) {
    const { by, on, J } = r;
    this.missed.hit(r);
    if (by === 0 || by === 1) this.dealt(this.sides[by], r);
    if ((by === 0 || by === 1) && on === 1 - by && J >= (this.mechs ? TOUCHED * this.felt : BLOW * this.scale.J)) this.lastBlow = this.box.time;
    // One that can't drive any more and still hits back is no wreck yet: the referee lets that exchange pass.
    if ((by === 0 || by === 1) && on === 1 - by && J >= REPLY * (this.mechs ? this.scale.N : this.scale.J) && this.sides[by].armed) this.sides[by].held = this.box.time + 1.5;
    if (on === 0 || on === 1) this.took(this.sides[on], r, by);
    if (this.mechs && (by === 0 || by === 1) && on === 1 - by) this.strikes(this.sides[by], this.sides[on], J);
    if ((by === 0 || by === 1) && on === 1 - by && this.withWeapon(r)) {
      // A saw strikes hundreds of times a second: what comes within a quarter of a second is one blow.
      const side = this.sides[by], now = this.box.time;
      if (!side.burst || now - side.burst.t > 0.25) side.burst = { t: now, J: 0 };
      side.burst.J += J;
      if (side.burst.J >= this.worth) this.quiet.since = now;
    }
  }

  /** One blow for the judges is what lands without a pause. A saw that is held on lands one a second, and not one with every tooth. */
  strikes(side, other, J) {
    const now = this.box.time, b = side.blow;
    if (!b || now - b.last > ANEW || now - b.t > SAWN) side.blow = { t: now, last: now, J, counted: false };
    else { b.J += J; b.last = now; }
    if (side.blow.J >= this.felt) other.struck = now;
    if (side.blow.counted || side.blow.J < this.felt) return;
    side.blow.counted = true;
    side.landed++;
  }

  /** Was it struck with something that moves on the machine, or did the machine only drive into the other one? */
  withWeapon(r) {
    if (r.tooth) return true;
    const link = r.machine?.items?.find((i) => i.id === r.with)?.link;
    return !!link && link.index > 0 && !link.def?.wheel;
  }

  dealt(side, { on, J, item, how, speed, tooth }) {
    if (on === null || on > 1) return;
    side.stats.dealtJ += J;
    if (J >= this.felt) side.stats.hits++;
    if (!side.stats.biggest || J > side.stats.biggest.J) {
      side.stats.biggest = { J: Math.round(J), item, t: round(this.box.time), how };
    }
    const b = side.blows;
    if (!tooth) return;
    if (how === 'bite') { b.bites++; b.biteJ += J; } else if (how === 'skid') { b.skids++; b.skidJ += J; } else b.bangs++;
    b.speed += speed;
  }

  took(side, r, by) {
    if (r.how === 'floor' || r.how === 'wall') {
      if (r.speed !== undefined && r.cutJ > 0) { side.blows.walls++; side.blows.wallJ += r.J; }
      else if (!side.taken.worstFall || r.J > side.taken.worstFall.J) side.taken.worstFall = this.brief(r);
      return;
    }
    if (by === null) return;
    side.taken.J += r.J;
    if (r.J >= this.felt) side.taken.hits++;
    if (!side.taken.biggest || r.J > side.taken.biggest.J) side.taken.biggest = this.brief(r);
  }

  brief(r) {
    return { J: r.J, Ns: r.Ns, item: r.item, with: r.with, how: r.how, force: r.force, t: round(this.box.time) };
  }

  note(index, incident) {
    const side = this.sides[index];
    if (!side) return;
    const t = this.box.time;
    if (incident.what === 'off') {
      side.stats.lost.push({ item: incident.item, t: round(t), why: incident.why });
    }
    if (incident.what === 'cut') {
      if (incident.by !== index) side.stats.cutFrom += incident.mm3 / 1000;
      const same = side.notes.find((n) => n.what === 'cut' && n.item === incident.item);
      if (same) { same.mm3 += incident.mm3; same.left = incident.left; same.last = t; same.times++; return; }
      incident = { ...incident, times: 1, last: t };
    }
    side.notes.push({ t, ...incident });
  }

  /** Events of the electrical and drive side: they are causes too. */
  fault(index, event) {
    if (!['wire', 'drive', 'dead', 'smoke', 'fire', 'cutout'].includes(event.e)) return;
    this.sides[index]?.notes.push({ t: this.box.time, what: 'fault', event });
  }

  // --- the referee -----------------------------------------------------------------------------

  tick(gauges) {
    const now = this.box.time;
    if (now < this.next || this.over || this.closed) return;
    this.next = now + TICK - 1e-9;
    const [a, b] = this.machines;
    const two = b && !b.prop;
    const touching = two ? this.contacts.touching(a, b) : false;
    this.sides.forEach((side, i) => this.follow(side, this.machines[i], gauges[i], touching));
    if (two) this.missed.tick(touching && !this.parting);
    if (!this.referee || !two) return;
    this.style(a, b, touching);
    this.watchLock(touching, now);
    this.countOut(now);
    this.watchQuiet(now);
  }

  follow(side, machine, gauge, touching) {
    const p = machine.frame.com;
    const now = this.box.time;
    side.last ??= p;
    side.anchor ??= p;
    const step = sub(p, side.last);
    side.last = p;
    if (touching) { side.lastTouch = now; side.settled = false; }
    const speed = Math.hypot(machine.frame.vel[0], machine.frame.vel[1]);
    const own = now - side.lastTouch > SHOVED;
    if (own && !side.settled) side.settled = speed < 0.15 || now - side.lastTouch > THROWN || this.drivesOn(machine, step);
    if (own) side.stats.topSpeed = Math.max(side.stats.topSpeed, speed);
    side.stats.distance += Math.hypot(step[0], step[1]);

    this.takePulse(side, machine, gauge);
    if (this.mechs) this.fell(side, machine, now);
    this.followWill(side, machine, step, { own: own && side.settled, touching, now });
    this.watchFlip(side, machine);
    this.measure(side, gauge);
  }

  /** After a blow: is it going where it wants to, on its own wheels, or still flying where it was thrown? */
  drivesOn(machine, step) {
    const { wish } = machine;
    if (!machine.wheels.length) return true;
    return !!wish && dot([step[0], step[1], 0], normalize(wish, [0, 0, 0])) > 0.2 * TICK && this.contacts.onWheels(machine);
  }

  /**
   * What is left in it. Without power, without orders or without anything that drives it a machine is finished: side.dead
   * runs, and neither the other's touch nor being thrown about stops it. Only getting somewhere by itself does, for one
   * whose weapon still works and drags it along.
   */
  takePulse(side, machine, gauge) {
    const now = this.box.time;
    const life = pulseOf(machine, this.power?.[machine.side]);
    const amps = Object.values(gauge?.motors ?? {}).reduce((sum, m) => sum + Math.abs((Array.isArray(m) ? m[0] : m?.amps) ?? 0), 0);
    // An engine that runs is power as well: a digger on oil has no motor that draws anything (what it still reaches, pulseOf() knows)
    if (amps > 0.1 * Math.min(1, this.scale.L) || (gauge?.gas ?? 0) < (side.gas ?? 0) || gauge?.engines?.some((e) => e.on)) side.acted = now;
    side.gas = gauge?.gas ?? 0;
    // The wiring looks whole, its driver asks and asks, and no motor draws a thing: that is no power as well.
    const asks = machine.wish && Math.hypot(machine.wish[0], machine.wish[1]) > 0.2;
    side.mute = life && asks && side.acted < now ? side.mute + TICK : 0;
    side.why = life?.why ?? (side.mute > LIMP ? 'no power' : null);
    if (this.mechs) this.goesDark(side, machine, now);
    side.armed = !!life?.acts;
    side.wreck = !!life?.why && !side.armed;                      // nothing in it can push any more: where it goes it rolls or is thrown
    // Wheels in the air and nothing left that could turn it over: it isn't the other one that holds it down.
    side.helpless = !!life && !side.armed && machine.wheels.length > 0 && machine.up() < 0.5 && !this.contacts.onWheels(machine);
    if (!side.why) side.dead = 0;
    else if (now > side.held || side.dead <= LIMP) side.dead += TICK;
    machine.out = side.dead > LIMP;
  }

  /** From one moment to the next nothing in a mech can be moved any more. That is said once, with what it came from: a cut lead whose ends short the supply, a fuse, a lead that is off. */
  goesDark(side, machine, now) {
    if (!side.why) { side.dark = null; return; }
    const d = side.dark ??= { t: now, told: false };
    if (d.told || now - d.t < 0.3) return;
    const short = this.power?.[machine.side]?.shorts?.find((s) => s.welded && s.branch.g > 1), last = side.notes.findLast((n) => n.what === 'fault' && ['wire', 'dead', 'cutout'].includes(n.event.e) && now - n.t < 4), id = short?.wire.id ?? last?.event.id ?? last?.event.item ?? null;
    const all = { 'no power': 'nothing in it has power any more', 'no signal': 'it hears no orders any more', 'no drive': 'nothing in it can be driven any more' }[side.why];
    const from = short ? `${id} was cut and its ends welded together: that shorts the supply` : last?.event.e === 'wire' ? `${id} is ${last.event.why}` : last?.event.e === 'dead' ? `${id} is dead` : id ? `${id} cut out` : null;
    Object.assign(d, { told: true, say: `${from ? `${from}, and ` : ''}${all}` });
    this.emit({ e: 'dark', side: machine.side, why: side.why, ...(id && { from: id }), ...(short && { short: true }), say: d.say });
  }

  /**
   * Does it move itself, and where it wants to? A machine on its back that only wriggles drifts across the floor
   * too, and so does one that is being pushed. What counts is a quarter of a metre covered on its own, most of it
   * the way its wheels or legs were told to go, or covered so briskly that nobody would call it drifting.
   */
  followWill(side, machine, step, { own, touching, now }) {
    const p = machine.frame.com;
    const { wish } = machine;                                    // null: a machine whose driver has no wheels or legs to order
    const along = wish ? dot([step[0], step[1], 0], normalize(wish, [0, 0, 0])) : 0;
    // Ten centimetres gained the way it wants, quicker than a crawl, show that it is still in the fight, also with
    // somebody pressed against it. Pushing in vain is worth something as well.
    const limp = now - (wish ? machine.lastEffort ?? now : side.acted) > LIMP;
    const tries = !limp && wish && Math.hypot(wish[0], wish[1]) > 0.2;
    side.idle += tries ? 0.6 * TICK : TICK;
    side.gain = Math.max(0, side.gain + along - 0.05 * TICK);
    if (side.gain > 0.4 * this.move) side.idle = side.gain = 0;
    if (own) side.meant += along;
    else side.anchor = add(side.anchor, [step[0], step[1], 0]);
    // Where it was in the last second and a half: one that breaks loose at nine is moving, however long it stood before.
    side.trail = own ? [...side.trail, p].slice(-BRISK) : [];
    const far = (from) => Math.hypot(p[0] - from[0], p[1] - from[1]) > this.move;
    const brisk = !limp && !side.helpless && side.trail.some(far);
    if (brisk || far(side.anchor)) {
      // Whoever puts nothing on its wheels has been thrown or carried there, unless its weapon drags it where it wants to go.
      const itself = wish ? side.meant > 0.5 * this.move && (!limp || side.armed) : !limp;
      if (itself || brisk) {
        side.still = side.idle = 0;
        side.went = now;
        if (!side.wreck) side.dead = 0;
      }
      side.anchor = p;
      side.meant = 0;
    }
    // Whoever is being pressed isn't counted at, nor who still slides from the last blow. Whoever has nothing left to
    // push with, or nothing that reaches the floor, or whose driver wants to go nowhere, isn't being pressed. And whoever stands by while the other is being counted out has nothing to prove.
    const other = this.sides[1 - machine.side];
    // Nor has the one that could drive and only rests, when it was the other one that stopped getting about first or with it:
    // its count does not begin. Until then it is told how long it has stood like everybody.
    const rests = side.still > PATIENCE - 2.5 * TICK && other?.still > side.still - 2.5 * TICK && !tries && this.able(side, machine) && !this.able(other, this.machines[1 - machine.side]);
    const waits = rests || (other && other.count > side.count && !side.why && !side.lain);
    const wants = !wish || now - (machine.asked ?? -9) < LIMP;
    const busy = !limp && wants && !side.helpless && (touching || (!own && Math.hypot(machine.frame.vel[0], machine.frame.vel[1]) > 0.25));
    // A mech on its own balance is not counted out for standing there, nor while it gets up; when nobody does anything `quiet` ends it. What lies
    // is counted, whatever its pilot asks of it. One on wheels or tracks says 'stand' in every position, so it has to be the right way up as well.
    // (A battle bot that is driven live has a helm too: it is no mech, and has to move like every other one.)
    const { mode } = (machine.robot.design?.mech && machine.mech) || {}, stands = ['stand', 'walk', 'roll', 'catch'].includes(mode) && machine.up() > 0.5;
    if (stands && side.still && !side.why) side.still = side.idle = 0;           // back on its feet is a new count, as for one back on its wheels
    const up = stands || this.rises(side, mode, machine.up(), now);
    const runs = !this.parting && !waits && !busy && !up;
    if (runs) side.still += TICK;
    machine.stuck = side.still;
    machine.idle = wish ? side.idle : side.still;
    this.remember(side, machine, wish, runs);
    const crawls = Math.hypot(machine.frame.vel[0], machine.frame.vel[1]) < 0.06;
    machine.jammed = tries && crawls ? (machine.jammed ?? 0) + TICK : 0;
  }

  /**
   * How it went down, as its own balance puts it (mech/why.js). innocent: nobody caused it, neither its builder nor its pilot nor the other one. Damage to
   * what it stands on, and a blow or a push in the FOUGHT seconds before, are the fight, whatever its balance says.
   */
  fell(side, machine, now) {
    const why = machine.robot.design?.mech ? machine.mech?.why ?? null : null;
    if ((why?.t ?? null) === (side.fall?.why.t ?? null)) return;
    // His blows and pushes are measured by its balance, and one that throws it is not called ours. Here only what everybody has seen land counts besides: the tap of a glove does not
    const near = (t) => t > now - FOUGHT && t <= now, lasting = (n) => ['joint', 'part', 'axle'].includes(n.what) || (n.what === 'fault' && n.event.e !== 'smoke');
    const torn = side.notes.some((n) => n.what !== 'rub' && (lasting(n) || near(n.t)) && this.carries(machine, n)), struck = near(side.struck);
    side.fall = why && { why, t: now, struck, innocent: why.whose === 'ours' && !torn && !struck };
  }

  /** Did this happen to one of its legs? A cracked grip or a dented chest lets nobody fall, and legs without current are told by its balance (why.js). Whatever does not say where it was counts. */
  carries(machine, n) {
    const legs = ((machine.mech?.mech ?? machine.mech)?.legs ?? []).filter((l) => l.ids?.length), all = new Set(legs.flatMap((l) => l.ids)), of = (id) => machine.items.find((i) => i.id === id)?.link?.id;
    const link = n.event?.link ?? n.link, at = link !== undefined ? [typeof link === 'number' ? machine.links[link]?.id : link?.id ?? link].filter((id) => id !== undefined) : [n.item, n.other, n.event?.item, n.event?.id].map(of).filter((id) => id !== undefined);
    return !legs.length || !at.length || at.some((id) => all.has(id));
  }

  /** It lies there because our balance let it fall. */
  ours(side) { return side.lain > 0 && side.fall?.why.whose === 'ours'; }

  /** Is it getting up? Only as long as it comes further up: whoever tries in vain for RISE seconds is counted like anything that lies. */
  rises(side, mode, up, now) {
    if (mode !== 'rise') { side.rise = null; return false; }
    const r = side.rise ??= { up, at: now };
    if (up > r.up + 0.05) Object.assign(r, { up, at: now });
    return now - r.at < RISE * Math.sqrt(this.wide);
  }

  /** Could it drive if it wanted to: nothing is broken for good, it lies the right way up and what drives it is on the floor? */
  able(side, machine) {
    return !side.why && !side.flipped && !side.helpless && (!machine.wheels.length || this.contacts.onWheels(machine, true));
  }

  /** What a machine is up to since it last got anywhere: how it lies, whether its wheels touch the floor, what its pilot asks. */
  remember(side, machine, wish, runs) {
    if (!(side.still > 0)) { side.down = null; return; }
    if (!runs) return;                                           // how it lay while it was still being fought with tells nothing about its end
    const d = side.down ??= { n: 0, asked: 0, goes: 0, wheels: 0, poses: {} };
    const pose = machine.lies();
    d.n++;
    if (this.box.time - (machine.asked ?? -9) < 1.5 * TICK) d.asked++;
    if (wish && Math.hypot(...wish) > 0.05) d.goes++;
    d.poses[pose] = (d.poses[pose] ?? 0) + 1;
    if (this.contacts.onWheels(machine, true)) d.wheels++;
  }

  /**
   * How long it has lain there. Only being up again ends that: it may wriggle, start its engine, swing what it has left or be struck, thrown about
   * and leant on meanwhile. Up is the right way round, or upside down on wheels that carry it there as well.
   */
  watchLying(side, machine) {
    const up = !this.lying(side, machine);
    side.risen = clamp(side.risen + (up ? 1 : -0.5), 0, RISEN);                  // whoever hops along on its back touches down only now and then
    side.lain = side.risen < RISEN ? side.lain + TICK : 0;
  }

  lying(side, machine) {
    const up = machine.up(), { mode } = (machine.robot.design?.mech && machine.mech) || {};
    if (mode) return up <= 0.5 || DOWN.has(mode);
    if (up > 0.5) return false;
    // Legs and cranks have no treads: there it is up when it gets about like that, the way it wants to
    if (!machine.wheels.length) return up > -0.5 || this.box.time - side.went > PATIENCE;
    return !this.contacts.rollsOn(machine, up > -0.5);
  }

  // Tumbling through the air doesn't count: it has to stay that way up for a moment.
  watchFlip(side, machine) {
    this.watchLying(side, machine);
    const up = machine.up();
    const turned = side.flipped ? up > 0.6 : up < -0.3;
    side.turning = turned ? (side.turning ?? 0) + 1 : 0;
    if (side.turning < 4) return;
    side.flipped = !side.flipped;
    side.turning = 0;
    if (!side.flipped && !side.why) {                            // whoever gets back on its wheels has earned a new count
      side.still = side.idle = side.meant = 0;
      side.anchor = machine.frame.com;
    }
    this.emit({ e: side.flipped ? 'flip' : 'right', side: machine.side, ...(side.flipped && machine.mech && { pose: howLies(machine) }) });
  }

  measure(side, g) {
    if (!g) return;
    const watts = Math.max(0, (g.volts ?? 0) * (g.amps ?? 0));
    side.stats.energyUsed += watts * TICK;
    if (g.volts > 0) side.power.minVolts = Math.min(side.power.minVolts, g.volts);
    side.power.full = Math.max(side.power.full ?? 0, g.volts ?? 0);              // a full pack stands above the volts on its label
    side.power.maxAmps = Math.max(side.power.maxAmps, g.amps ?? 0);
    side.power.charge = g.charge;
    for (const [id, m] of Object.entries(g.motors ?? {})) {
      const temp = Array.isArray(m) ? m[1] : m.temp;
      side.power.hot[id] = Math.max(side.power.hot[id] ?? 0, temp ?? 0);
    }
  }

  // What judges look at: who goes for the other, and who decides where the fight is.
  style(a, b, touching) {
    const pair = [[a, b, this.sides[0]], [b, a, this.sides[1]]];
    if (this.sides.some((side) => this.ours(side))) return;                     // that gives nobody a point
    for (const [me, foe, side] of pair) {
      const to = sub(foe.frame.com, me.frame.com);
      const dir = normalize([to[0], to[1], 0], [1, 0, 0]);
      side.closing += Math.max(0, dot(me.frame.vel, dir)) * TICK;
      const front = (m) => {
        const h = m.heading() + frontOf({ up: m.up(), front: m.robot.design?.driver?.front }) * Math.PI / 180;
        return [Math.cos(h), Math.sin(h), 0];
      };
      let iPoint = dot(front(me), dir) > POINTS, theyPoint = dot(front(foe), mul(dir, -1)) > POINTS;
      if (this.mechs) { iPoint = this.holds(me, foe, dir, iPoint); theyPoint = this.holds(foe, me, mul(dir, -1), theyPoint); }
      if (iPoint && !theyPoint) side.facing += TICK;
      if (touching && dot(me.frame.vel, dir) > 0.2 && dot(foe.frame.vel, dir) > 0.15) {
        side.pushed += dot(foe.frame.vel, dir) * TICK;
      }
    }
  }

  /**
   * Has this mech the other one where it can strike: near enough, and before its nose or an arm that points at it? What weighs a tonne and more fights from the waist, with a
   * boom that swings round or a tail: there it is enough that an arm reaches the other one, for it has no nose to turn.
   */
  holds(me, foe, dir, nose) {
    const back = mul(dir, -1), hands = me.mech?.mech?.hands ?? [], links = me.mech?.mech?.model?.links ?? [], c = me.frame.com, at = foe.frame.com, wide = foe.extent(back);
    const arms = hands.map((h) => ({ h, root: links[h.chain?.[0]], end: links[h.piece] })).filter(({ root, end }) => root && end && !root.link.loose && !end.link.loose).map(({ h, root, end }) => ({ from: root.body.toWorld(root.link.at), tip: end.body.toWorld(h.home ?? h.at), reach: h.reach }));
    const far = Math.hypot(at[0] - c[0], at[1] - c[1]) - wide;
    if (far > Math.max(me.extent(dir) + 0.3 * this.wide, ...arms.map((a) => a.reach + Math.hypot(a.from[0] - c[0], a.from[1] - c[1])))) return false;
    return nose || arms.some(({ from, tip, reach }) => {
      const way = sub(at, from);
      return Math.hypot(...way) - wide < reach && (this.large || dot(normalize(sub(tip, from), [0, 0, 0]), normalize(way, [0, 0, 0])) > POINTS);
    });
  }

  /**
   * Two that hang together are left alone as long as blows land or one shoves the other about: that is a fight. When
   * nothing happens any more they are parted. With one that is finished they needn't be: its count ends it sooner.
   * Two mechs are told to break, for they stand by their own feet and motors or not at all. When they lean on each other all the same they are parted too.
   */
  watchLock(touching, now) {
    if (this.parting) return;
    if (!touching) {
      if (this.lock && now - this.lock.gap > LOOSE) this.lock = null;
      return;
    }
    const [a, b] = this.machines;
    const at = mul(add(a.frame.com, b.frame.com), 0.5);
    const lock = this.lock ??= { from: now, since: now, gap: now, at, each: [a.frame.com, b.frame.com], told: now };
    if (now - lock.gap > 0.35) lock.from = now;
    lock.gap = now;
    if (now - this.lastBlow < 2 * TICK || Math.hypot(at[0] - lock.at[0], at[1] - lock.at[1]) > SHOVE * this.wide) Object.assign(lock, { since: now, at });
    // A mech that steps back and comes again is at it, also when the middle between the two stays where it is
    const each = [a.frame.com, b.frame.com];
    if (this.mechs && each.some((p, i) => Math.hypot(p[0] - lock.each[i][0], p[1] - lock.each[i][1]) > SHOVE / 2 * this.wide)) lock.since = now;
    if (lock.since === now) Object.assign(lock, { each, told: now });
    // Nor when one alone is being counted: whoever is held and wants to get away is not counted at, and the count would stand still meanwhile
    if (this.sides.some((s) => s.wreck) || this.sides.filter((s) => s.count > 0).length === 1) return;
    const down = this.machines.slice(0, 2).some((m) => m.up() < 0.5 && !this.contacts.onWheels(m));
    const quiet = now - lock.since > (down ? HOLD / 2 : HOLD);
    if (this.mechs) {
      if (down) return;
      if (quiet && lock.told === lock.since) {
        lock.told = now;
        this.emit({ e: 'ref', break: true, say: 'They hang together and nothing happens. “Break!”' });
      } else if (lock.told > lock.since && now - lock.told >= BREAK) {
        this.lock = null;
        this.emit({ e: 'ref', say: 'They have not broken apart. The referee pulls them apart.' });
        this.part(now);
      }
      return;
    }
    if (!quiet && now - lock.from < PIN) return;
    this.lock = null;
    this.emit({ e: 'ref', say: quiet ? 'They hang together and nothing happens. The referee pulls them apart.' : `Locked together for ${PIN} seconds. The referee pulls them apart.` });
    this.part(now);
  }

  /**
   * A fight in which nothing lands ends. At two thirds of the time everybody is told, at the end of it the judges decide.
   * Blows count, and whoever is thrown up, over or on its side; driving at each other and holding on do not. Nobody is saved by it from a
   * count that is running.
   */
  watchQuiet(now) {
    const { quiet } = this, { most } = quiet;
    if (!most || this.over) return;
    const lay = quiet.lay ??= this.sides.map(() => ({ flipped: false, down: false }));
    for (const [i, side] of this.sides.entries()) {
      const m = this.machines[i], threw = now - side.lastTouch < 0.5 && 0.5 * Math.max(0, m.frame.vel[2]) ** 2 >= LANDED;
      const was = lay[i], up = m.up(), is = { flipped: side.flipped, down: up < (was.down ? 0.6 : 0.3) };
      if (threw || ((is.flipped !== was.flipped || is.down !== was.down) && now - side.lastTouch < 3)) quiet.since = now;
      lay[i] = is;
    }
    const gone = now - quiet.since;
    if (gone < 2 / 3 * most) { quiet.told = false; return; }
    if (!quiet.told) {
      quiet.told = true;
      this.emit({ e: 'ref', quiet: Math.round(gone), left: Math.round(most - gone), say: `No solid blow for ${Math.round(gone)} seconds. In ${Math.round(most - gone)} more the judges decide.` });
    }
    if (gone < most || this.sides.some((s) => s.count > 0)) return;
    this.emit({ e: 'ref', quiet: Math.round(gone), left: 0, say: `No solid blow for ${Math.round(gone)} seconds. The judges decide.` });
    this.over = { winner: null, how: 'judges', t: now, why: 'nothing landed' };
  }

  /** s until the judges decide because nothing lands, from the warning on; before that null. For both programs. */
  quietLeft() {
    const { most, since, told } = this.quiet;
    return most && told && !this.over ? Math.max(0, round(most - (this.box.time - since), 1)) : null;
  }

  // Like two people with poles: the machines are drawn apart until there is clear floor between, so much that both
  // can start again: a rotor needs a moment to come up to speed.
  part(now) {
    this.parting = { since: now };
    this.pass(false);
  }

  /** Whether the two machines can touch each other. */
  pass(solid) {
    const [a, b] = this.machines;
    for (const [me, foe] of [[a, b], [b, a]]) {
      me.meets = solid ? me.meets | foe.robotBit : me.meets & ~foe.robotBit;
      for (const body of me.bodies) {
        if (body.loose) continue;
        this.box.regroup(body, (collider) => {
          const owner = this.box.owners.get(collider.handle), link = owner?.link ?? owner?.item?.link;
          return link ? me.groupsFor(link, owner.item) : undefined;
        });
      }
    }
  }

  /**
   * Every step while they are being pulled apart. They pass through each other meanwhile, so they are let go only
   * when there is floor between them: two machines that turn solid inside each other fly to pieces.
   */
  pull(dt) {
    if (!this.parting) return;
    const [a, b] = this.machines;
    const d = sub(a.frame.com, b.frame.com);
    const dir = this.parting.dir = normalize([d[0], d[1], 0], this.parting.dir ?? [1, 0, 0]);
    const gap = Math.hypot(d[0], d[1]) - a.extent(mul(dir, -1)) - b.extent(dir);
    const since = this.box.time - this.parting.since;
    if (this.mechs) { this.carry([[a, 1], [b, -1]], dir, gap, since); return; }
    if (gap > (since < 2.5 ? CLEAR : 0.35) * this.wide && since > 0.5) {
      this.parting = null;
      this.pass(true);
      return;
    }
    for (const [m, sign] of [[a, 1], [b, -1]]) {
      const { com, vel, ang } = m.frame, low = (this.parting[sign] ??= com[2]) + 0.03 * this.wide;
      const want = mul(dir, sign * 0.9 * Math.sqrt(this.wide));
      const push = mul(sub([want[0], want[1], 0], [vel[0], vel[1], 0]), Math.min(1, 40 * dt));
      // The poles take the weight off one that stands, or its wheels would hold against them, and keep it from tipping
      // over. They carry nobody: always held by four fifths, one that climbed the wall hung over two metres up.
      push[2] = vel[2] < 0.05 && com[2] < low ? 0.8 * GRAVITY * dt : 0;
      const turn = mul([ang[0], ang[1], 0], -Math.min(1, 10 * dt));
      for (const body of m.bodies) {
        if (body.loose) continue;
        body.vel = add(add(body.vel, push), cross(turn, sub(body.com, com)));
        body.ang = add(body.ang, turn);
        body.dirty = true;
      }
    }
  }

  /**
   * Whoever stands on its own feet falls when it is drawn along the floor. So two mechs are lifted a little, carried apart as they stand, set down
   * upright and let go when both have the floor under them again. Whatever moves on them keeps still meanwhile.
   */
  carry(pair, dir, gap, since) {
    const { parting, wide } = this, high = 0.03 * wide, far = CLEAR * wide, fast = 0.9 * Math.sqrt(wide);
    if (gap > far || since > 8) parting.down ??= since;
    let stand = parting.down !== undefined;
    for (const [m, sign] of pair) {
      const { com, frame } = { com: m.frame.com, frame: m.frame }, own = parting[sign] ??= { floor: this.lowest(m) }, low = this.lowest(m) - own.floor;
      if (parting.down !== undefined && low > 0.002) stand = false;
      const go = parting.down !== undefined ? 0 : fast * clamp(since / 0.4, 0, 1) * clamp((far + 0.05 * wide - gap) / (0.25 * wide), 0.1, 1);
      const up = clamp(5 * ((parting.down === undefined ? high : -0.001) - low), -0.25 * Math.sqrt(wide), 0.25 * Math.sqrt(wide));
      const vel = [dir[0] * sign * go, dir[1] * sign * go, up], tilt = cross(frame.dirToWorld([0, 0, 1]), [0, 0, 1]), ang = mul(tilt, 2);
      for (const body of m.bodies) {
        if (body.loose) continue;
        body.vel = add(vel, cross(ang, sub(body.com, com)));
        body.ang = [...ang];
        body.dirty = true;
      }
    }
    if (!stand) return;
    this.parting = null;
    this.pass(true);
    for (const [m] of pair) m.mech?.putDown?.();
  }

  /**
   * It lies there by no fault of its own: at five the referee stands it on its feet again, as it was built and at rest, with floor between the two, and nothing of the
   * fall is held against it. In one step and not by poles: whoever films it cuts there. False when there is no room for it.
   */
  standUp(i) {
    const side = this.sides[i], me = this.machines[i], foe = this.machines[1 - i], spot = this.roomFor(me, foe);
    if (!spot) return false;
    const own = me.bodies.filter((b) => !b.loose), turn = quatFromAxis([0, 0, 1], spot.heading);
    for (const body of own) {
      body.place([spot.x, spot.y, 0.0005 - spot.low], turn);
      for (const spin of body.spins) if (spin.link?.def?.wheel) spin.w = 0;
    }
    me.q.fill(0);
    me.readMotion();
    stillDrives(this.power?.[i], me);
    me.mech.putDown?.();
    if (side.flipped) { side.flipped = false; this.emit({ e: 'right', side: i }); }
    Object.assign(side, { still: 0, idle: 0, gain: 0, meant: 0, lain: 0, dead: 0, mute: 0, count: 0, turning: 0, risen: RISEN, anchor: null, last: null, trail: [], rise: null, down: null, reason: null, settled: true });
    me.counted = me.stuck = me.idle = 0;
    this.lock = null;
    this.emit({ e: 'ref', side: i, stood: true, say: `Nobody struck ${me.robot.name}: our balance let it fall. It is stood up again.` });
    return true;
  }

  /** Where it can stand: as near as possible to where it lies, with floor to the other one, to the walls and to whatever lies about. */
  roomFor(me, foe) {
    let low = Infinity, wide = 0;
    const seen = ({ points }) => { for (let k = 0; k < points.length; k += 3) { low = Math.min(low, points[k + 2]); wide = Math.max(wide, Math.hypot(points[k], points[k + 1])); } };
    for (const body of me.bodies) {
      if (body.loose) continue;
      for (const item of body.items) if (!item.link.virtual) item.hulls.forEach(seen);
      for (const spin of body.spins) for (const c of spin.colliders) { const { hull } = this.box.owners.get(c.handle) ?? {}; if (hull) seen({ points: hull.points ?? hull.min ?? [] }); }
    }
    const [x0, y0] = me.frame.com, [x1, y1] = foe.frame.com, free = this.box.half - wide - 0.05, lying = this.box.bodies.filter((b) => b.loose && b.far !== 0).map((b) => b.com);
    for (const gap of [CLEAR, CLEAR / 2, CLEAR / 4]) {
      const spots = [[x0, y0]];
      for (let k = 0; k < 24; k++) {
        const a = Math.atan2(y0 - y1, x0 - x1) + k * Math.PI / 12, dir = [Math.cos(a), Math.sin(a), 0], far = foe.extent(dir) + wide + (gap + 0.05) * this.wide;
        spots.push([x1 + far * dir[0], y1 + far * dir[1]]);
      }
      const fits = ([x, y]) => {
        const d = Math.hypot(x - x1, y - y1) || 1, dir = [(x - x1) / d, (y - y1) / d, 0];
        return Math.abs(x) <= free && Math.abs(y) <= free && d - foe.extent(dir) - wide >= gap * this.wide && !lying.some((p) => Math.hypot(p[0] - x, p[1] - y) < wide + 0.03 * this.wide);
      };
      const best = spots.map(([x, y]) => [clamp(x, -free, free), clamp(y, -free, free)]).filter(fits).sort((p, q) => Math.hypot(p[0] - x0, p[1] - y0) - Math.hypot(q[0] - x0, q[1] - y0))[0];
      if (best) return { x: best[0], y: best[1], low, heading: Math.atan2(y1 - best[1], x1 - best[0]) };
    }
    return null;
  }

  /** Height of the lowest point of what still hangs together, m. */
  lowest(machine) { return -machine.extent([0, 0, -1]) + machine.frame.com[2]; }

  countOut(now) {
    const quit = this.machines.slice(0, 2).map((m) => now - (m.gaveUp ?? now) > 1);
    if (quit[0] || quit[1]) {
      this.sides.forEach((side, i) => { if (quit[i]) side.reason = 'gave up'; });
      const both = quit[0] && quit[1];
      this.over = { winner: both ? null : quit[0] ? 1 : 0, how: both ? 'double knockout' : 'knockout', t: now, why: both ? null : 'gave up' };
      return;
    }
    const counts = this.sides.map((side, i) => {
      const n = this.numberOf(side);
      return side.count >= RIGHTED && now - side.said > 0.5 * PACE && !side.why && this.ours(side) && side.fall.innocent && this.standUp(i) ? 0 : n;
    });
    this.sides.forEach((side, i) => {
      const n = counts[i];
      // A final number can fall inside the second between giveUp and the
      // bell. Keep the timing and outcome, but don't announce a different cause.
      if (this.machines[i].gaveUp !== undefined) side.reason = 'gave up';
      else if (n > side.count) {
        const first = side.count === 0;
        side.said = now;
        if (first || side.reason?.startsWith('lies ')) side.reason = this.reasonOf(side, this.machines[i]);          // it may roll over while it is being counted
        if (side.why) side.reason = side.why;
        const { mech } = this.machines[i], w = first && (mech?.fallen || /side|upside|^lies/.test(side.reason)) && mech?.why;     // one that lies: with what took it down
        this.emit({ e: 'count', side: i, n, why: side.reason, ...(first && { first }), ...(side.why && side.dark?.say ? first && { say: `${side.dark.say.replace(/^nothing/, 'Nothing').replace(/^it /, 'It ')}.` } : w && { say: side.fall?.struck && w.whose === 'ours' ? 'It went down under the blows: its balance could not hold it any more' : `It went down because ${w.text}` }) });
      }
      side.count = this.machines[i].counted = n;
    });
    const out = counts.map((n) => n >= COUNT);
    if (!out[0] && !out[1]) return;
    // Both down within a number of each other: nobody was left standing, and the judges have to say who was ahead. The same when both lie there and
    // are counted: whoever had got up would have won, and nobody has.
    const lie = this.sides.every((side, i) => side.lain > 0 && counts[i] > 0);
    if (lie || (counts[0] >= COUNT - 1 && counts[1] >= COUNT - 1)) this.over = { winner: null, how: 'double knockout', t: now, why: lie ? 'both lie' : null };
    else {
      const lost = this.sides[out[0] ? 0 : 1];
      this.over = { winner: out[0] ? 1 : 0, how: 'knockout', t: now, why: lost.reason, ...(!lost.why && this.ours(lost) && lost.fall.innocent && { ours: true }) };         // there was no room to stand it up again
    }
  }

  /** One of two mechs lies there or is being counted: no bell between two rounds ends that (server/duelworker.js, rest). */
  get counting() { return this.referee && this.mechs && !this.over && this.sides.some((side) => side.count > 0 || side.lain > 0); }

  /** How far the referee has counted: 0 nothing yet, 10 out. */
  numberOf(side) {
    const slow = Math.floor((side.still - PATIENCE) / PACE + 1e-6);
    const fast = side.dead > LIMP ? LATE + Math.floor((side.dead - LIMP) / PACE + 1e-6) : 0;
    const lain = Math.floor((side.lain - LAIN) / PACE + 1e-6);
    return clamp(Math.max(slow, fast, lain), 0, COUNT);
  }

  /** Why somebody is counted at, in a word or two for the screen. */
  reasonOf(side, machine) {
    if (side.why) return side.why;
    const up = machine.up();
    if (machine.robot.design?.mech && this.lying(side, machine)) return howLies(machine);
    if (up < -0.5) return 'upside down';
    if (up < 0.5) return 'on its side';
    return machine.jammed > 1 ? 'stuck' : 'not moving';
  }

  // --- the verdict -------------------------------------------------------------------------------

  result() {
    const t = round(this.over?.t ?? this.box.time);
    const hurt = this.machines.slice(0, 2).map((m) => this.damage.hurtOf(m));
    // The actual wreck is shown and reported. A link let go by recovery
    // earns no damage points for the opponent.
    const score = this.score(hurt.map((h, i) => Math.max(0, h - (this.sides[i].excused ?? 0))));
    let { winner, how } = this.over ?? {};
    if (how !== 'knockout') {
      how ??= 'judges';
      const gap = score[0].total - score[1].total;
      winner = Math.abs(gap) < 0.05 ? null : gap > 0 ? 0 : 1;
    }
    this.closed = true;                                          // what falls over after the bell counts for nothing
    const stats = this.sides.map((s, i) => ({
      ...s.stats, dealtJ: Math.round(s.stats.dealtJ), topSpeed: round(s.stats.topSpeed),
      distance: round(s.stats.distance, 1), cutFrom: round(s.stats.cutFrom, 1), energyUsed: Math.round(s.stats.energyUsed),
      missed: this.missed.of(i),
    }));
    const base = { winner, how, t, score, stats, ...(this.over?.ours && { ours: true }) };
    base.say = this.say(base, hurt);
    base.report = this.sides.map((_, i) => new Report(this, base, hurt, i).text());
    return base;
  }

  /** The engine broke (watch.js): nobody has won, nobody has lost, and both hear that it was not their machine. */
  noContest({ t, why }) {
    this.closed = true;
    const say = `No contest: the game itself broke after ${clock(t)} (${why}). It counts for nobody.`;
    const none = { damage: 0, aggression: 0, control: 0, total: 0 };
    const stats = this.sides.map((s, i) => ({ ...s.stats, missed: this.missed.of(i) }));
    return { winner: null, how: 'no contest', why, t: round(t), score: [none, none], stats, say, report: this.sides.map(() => `${say} That was a fault of the game, not of your machine or your program. There is nothing to repair because of it.`) };
  }

  score(hurt) {
    const share = (a, b, rest) => (a + rest) / (a + b + 2 * rest);
    const s = this.sides;
    if (this.mechs) return this.mechScore(hurt, share);
    // Joules count for two of 13.6 kg, metres for a box of 7 m: both go with the match, as everything above does.
    const { J } = this.scale, { wide } = this;
    // Judges see what is gone and also the gashes in what is still there. A kilojoule of blows leaves scars that catch
    // the eye like half a percent of the machine; losing a wheel (about 4 %) still counts for more than 7 kJ of them.
    const seen = (i) => (hurt[i] ?? 0) + Math.min(s[1 - i].stats.dealtJ / J / 2e5, 0.1);
    const damage = share(seen(1), seen(0), 0.015);
    // Going for the other counts in metres. So does landing something: a hit is worth half a metre,
    // and every 200 J behind it another one.
    const attack = ({ closing, stats }) => closing / wide + 0.5 * stats.hits + stats.dealtJ / J / 200;
    const aggression = share(attack(s[0]), attack(s[1]), 1);
    const control = share(s[0].facing + 2 * s[0].pushed / wide, s[1].facing + 2 * s[1].pushed / wide, 1);
    return shared({ damage, aggression, control }, [5, 3, 3]);
  }

  /**
   * Between mechs the damage is most of it. Little comes off them, so a blow counts for the dent it leaves: a hundredth of a percent of the other one for every blow's worth of
   * joules that arrives. For attacking, a blow is a metre of going at them, and a saw that is held on strikes once a second (strikes()). For control, the
   * seconds in which one has the other where he can strike and is not had himself (holds()). The seconds and metres that are given to both (rest) keep a moment more or less from deciding.
   */
  mechScore(hurt, share) {
    const s = this.sides, { wide, felt } = this;
    const seen = (i) => (hurt[i] ?? 0) + Math.min(1e-4 * s[1 - i].stats.dealtJ / felt, 0.1);
    const attack = ({ closing, landed }) => closing / wide + landed, holds = ({ facing, pushed }) => facing + 2 * pushed / wide;
    return shared({ damage: share(seen(1), seen(0), 0.005), aggression: share(attack(s[0]), attack(s[1]), 2), control: share(holds(s[0]), holds(s[1]), 10) }, [7, 2, 2]);
  }

  say({ winner, how, t, score }, hurt) {
    const names = this.machines.slice(0, 2).map((m) => m.robot.name ?? `robot ${m.side + 1}`);
    const both = this.over?.why === 'both lie';
    if (both) return winner === null ? `Both lie there at ${clock(t)} and neither gets up, and the judges can't separate them either.` : `${names[winner]} wins on points at ${clock(t)}, ${score[winner].total} to ${score[1 - winner].total}: both lie there and neither gets up.`;
    if (how === 'double knockout' && winner === null) return `Both machines stopped moving at ${clock(t)}, and the judges can't separate them either.`;
    if (how === 'double knockout') return `${names[winner]} wins on points at ${clock(t)}, ${score[winner].total} to ${score[1 - winner].total}: both were counted out at the same moment.`;
    if (how === 'knockout') return `${names[winner]} wins by knockout at ${clock(t)}: ${names[1 - winner]} ${fateOf(this.over.why)}.${this.over.ours ? ` ${OURS}` : ''}`;
    const why = this.over?.why === 'nothing landed' ? `No solid blow for ${this.quiet.most} seconds. ` : '';
    if (winner === null) return `${why}The judges can't separate them: ${score[0].total} each.`;
    void hurt;
    return `${why}${names[winner]} wins on points, ${score[winner].total} to ${score[1 - winner].total}.`;
  }
}

/** It has just been put somewhere: what turns with its joints stands as well, and no ram thinks that it was driven there. An engine and a weapon run on. */
function stillDrives(power, machine) {
  if (!power?.train) return;
  const { train, oil } = power;
  for (const n of train.links) { n.u = n.was = n.pred = machine.w[n.link] || 0; n.told = n.raw = n.ext = n.owed = n.hope = n.dv = n.due = 0; }
  for (const t of train.trains) if (!t.clutches.length) for (const n of t.nodes) if (n.link < 0 && n.first === undefined) n.pred = n.s * t.nodes[0].u;
  for (const m of oil?.movers ?? []) m.fresh = false;
}

/** The three shares as points of both: most, how many each of them is worth. */
function shared({ damage, aggression, control }, most) {
  return [0, 1].map((i) => {
    const of = (x, points) => round((i ? 1 - x : x) * points, 1);
    const one = { damage: of(damage, most[0]), aggression: of(aggression, most[1]), control: of(control, most[2]) };
    return { ...one, total: round(one.damage + one.aggression + one.control, 1) };
  });
}

/** A mech on the floor, for the count. Its back is where its chest looks away from, when it stands on two legs, and its roof when it has four, wheels or tracks. */
function howLies(machine) {
  const pose = machine.lies(), n = machine.mech?.mech?.legs?.length ?? 0, tall = n > 0 && n < 4;
  if (pose === 'the right way up') return 'lies there';
  if (/side/.test(pose)) return 'lies on its side';
  if (pose === 'upside down') return tall ? 'lies upside down' : 'lies on its back';
  return tall ? (pose === 'on its nose' ? 'lies on its front' : 'lies on its back') : `lies ${pose}`;
}

// ---------------------------------------------------------------------------------------------
// What the agent reads afterwards.

class Report {
  constructor(judge, result, hurt, index) {
    this.judge = judge;
    this.result = result;
    this.hurt = hurt;
    this.index = index;
    this.side = judge.sides[index];
    this.foe = judge.sides[1 - index];
    this.machine = judge.machines[index];
    this.other = judge.machines[1 - index];
    this.lines = [];
    this.told = new Set();            // items whose end a line above has named already, and the notes it was read from
    this.known = new Set();           // links of a mech whose end is told already
  }

  get mech() { return Boolean(this.machine.robot.design?.mech); }

  text() {
    this.verdict();
    for (const n of this.side.notes) if (n.what === 'recovery') {
      this.line(`The game let go of ${n.link} at ${clock(n.t)} to continue the fight. That loss did not count towards damage points.`);
    }
    this.drives();
    this.insides();
    this.breakages();
    this.edges();
    this.blows();
    this.electrics();
    this.taken();
    return this.lines.join('\n');
  }

  line(text) { if (text) this.lines.push(text); }

  verdict() {
    const { winner, how, t, score } = this.result;
    const i = this.index;
    const mine = score[i], theirs = score[1 - i];
    if (how === 'judges') {
      const word = winner === null ? 'Level with' : winner === i ? 'Won against' : 'Lost to';
      this.line(`${word} ${this.other.robot.name} on points, ${mine.total} to ${theirs.total} (damage ${mine.damage}:${theirs.damage}, aggression ${mine.aggression}:${theirs.aggression}, control ${mine.control}:${theirs.control}).`);
    } else if (how === 'knockout') {
      this.line(winner === i
        ? `Won against ${this.other.robot.name} by knockout at ${clock(t)}.`
        : `Lost to ${this.other.robot.name} by knockout at ${clock(t)}: ${this.sinceWhen(t)}.`);
    } else this.line(`Double knockout at ${clock(t)}: ${this.judge.over?.why === 'both lie' ? 'both lay there and neither got up' : 'neither machine could move'}. ${winner === null ? 'The points were level.' : `On points ${winner === i ? 'you were' : 'they were'} ahead, ${score[winner].total} to ${score[1 - winner].total}.`}`);
    if (how !== 'judges' && winner !== i && this.side.reason !== 'gave up') this.line(this.whyStill());
    const loss = (k) => {
      const n = this.hurt[k];
      if (n > 0 && n < 0.005) return 'less than 1%';
      if (!n && this.judge.sides[k].stats.lost.length) return 'part';
      return percent(n);
    };
    this.line(`At the end ${loss(i)} of your machine (by mass and price) was gone or dead, and ${loss(1 - i)} of theirs.`);
  }

  // A finished machine is counted out from five on, whatever else it was doing: then that is what it has to hear.
  sinceWhen(t) {
    const { side } = this;
    if (side.reason === 'gave up') return 'its own program called giveUp()';
    if (side.why && side.dead / PACE > side.still / PACE - LATE) return `it had ${side.why} from ${clock(t - side.dead)} on, and the referee counts such a machine out in ${round(LIMP + (COUNT - LATE) * PACE, 1)} seconds`;
    if (side.lain / PACE - LAIN / PACE > side.still / PACE - PATIENCE / PACE) return `it had lain there since ${clock(t - side.lain)}, and whoever is not back on its ${this.mech ? 'feet' : 'wheels'} after ${LAIN} seconds is counted out, however much it moves`;
    return `the machine had not moved itself since ${clock(t - side.still)}`;
  }

  // Follows the chain of every wheel (tyre, axle, drive, motor, wires, controller, battery) to the
  // first thing in it that failed.
  whyStill() {
    // What has no wheels that are driven goes on whatever its driver moves to go forward or to turn: legs, a shuffling cam.
    let all = this.chains(true);
    if (!all.length) {
      const moves = new Set(Object.values(this.machine.robot.design?.driver?.moves ?? {}).flatMap((m) => Object.keys(m ?? {})));
      all = this.chains(false).filter((c) => moves.has(c.link.id));
    }
    // A mech goes on whatever its builder gave it: all that is driven on it counts.
    if (!all.length && this.mech) all = this.chains(false);
    const causes = all.filter((c) => c.cause);
    for (const c of causes.slice(0, 4)) this.told.add(itemOf(c.note)).add(c.note);
    if (!all.length) return 'It has nothing that drives it along the floor.';
    if (this.mech) for (const c of causes) this.known.add(c.link.id);
    const why = causes.length ? `Why it stopped: ${this.together(causes, ({ cause }) => cause).map(([cause, ids]) => (cause.startsWith(`${ids} `) ? cause : `${ids}: ${cause}`)).slice(0, 4).join('; ')}.` : this.side.why ? '' : 'Every drive still worked.';
    return `${why} ${this.howItLay()}`.trim();
  }

  /** The last seconds of a machine that was counted out: how it lay, whether a wheel touched the floor and what its pilot asked for. */
  howItLay() {
    const d = this.side.down;
    if (!d?.n) return '';
    const [pose] = Object.entries(d.poses).sort((a, b) => b[1] - a[1])[0];
    if (this.mech) {                                                                // what its pilot asked for stands in the reports of the stretches
      const w = this.machine.mech?.why;
      return `While it was counted out it was ${pose}.${w && this.side.count > 0 ? ` It had gone down at ${clock(w.t)}: ${w.text}.${w.stays ? ` It stayed there: ${w.stays}.` : ''}` : ''}`;
    }
    const { wheels: all } = this.machine;
    const wheels = !all.length ? '' : !all.some((w) => !w.link.loose && hasItsWheel(this.machine, w.link)) ? ', without a wheel left on it' : d.wheels < 0.1 * d.n ? ', no wheel on the floor' : d.wheels < 0.7 * d.n ? ', with a wheel on the floor only now and then' : ', with a wheel on the floor';
    const asked = d.asked / d.n;
    const pilot = asked < 0.05 ? 'Its driver asked for no drive at all' : asked < 0.7 ? `Its driver asked for drive only ${percent(asked)} of the time` : d.goes < 0.05 * d.n && this.machine.wheels.length ? 'Its driver asked for nothing but turning on the spot' : 'Its driver asked for drive all along';
    return `While it was counted out it was ${pose}${wheels}. ${pilot}.`;
  }

  drives() {
    const causes = this.chains(false).filter((c) => c.cause && !this.known.has(c.link.id));
    for (const c of causes) this.told.add(itemOf(c.note)).add(c.note);
    for (const [text, ids] of this.together(causes, (c) => `${c.still ? 'worked badly from' : 'stopped working at'} ${clock(c.t)}${c.still ? ' on' : ''}: ${c.cause.replace(` at ${clock(c.t)}`, '')}.`)) this.line(`${ids} ${text}`);
  }

  // A mech has twenty drives, and one plug that is pulled stops them all: that is one line, not twenty.
  together(causes, text) {
    if (!this.mech) return causes.map((c) => [text(c), c.link.id]);
    const rows = new Map();
    for (const c of causes) rows.set(text(c), [...(rows.get(text(c)) ?? []), c.link.id]);
    return [...rows].map(([k, ids]) => [k, ids.length > 4 ? `${ids.slice(0, 3).join(', ')} and ${ids.length - 3} more` : ids.join(', ')]);
  }

  chains(wheels) {
    const { robot } = this.machine;
    const driven = this.machine.links.filter((l) => l.def.drives?.length || (robot.drives ?? []).some((d) => d.to === l.index));
    const isWheel = (l) => (this.machine.wheels.some((w) => w.link === l));
    return driven.filter((l) => isWheel(l) === wheels).map((link) => ({ link, ...this.firstFailure(link) }));
  }

  firstFailure(link) {
    const { robot } = this.machine;
    // What it turns on and what turns it. A tooth or a piece of trim that flies off doesn't stop it.
    const { axle } = link.def;
    const items = new Set([axle?.shaft, ...(axle?.supports ?? []).map((x) => x.item)].filter((i) => i >= 0).map((i) => this.idOf(i)));
    // The wheel itself, too: with that gone the axle turns in vain.
    for (const i of link.items ?? []) if (i.def.kind === 'wheel') items.add(i.id);
    for (const i of link.def.items ?? []) { const it = this.machine.byIndex.get(i); if (it?.def.kind === 'wheel') items.add(it.id); }
    const wires = new Set();
    const drives = new Set();
    for (const d of (robot.drives ?? []).filter((x) => x.to === link.index)) {
      drives.add(d.id);
      for (const i of [d.from, d.hub, d.driver, d.driven, d.loop]) if (typeof i === 'number') items.add(this.idOf(i));
      const feed = robot.circuit?.feeds?.[d.from];
      if (!feed) continue;
      for (const w of [...(feed.power ?? []), ...(feed.phase ?? []), ...(feed.signal ?? [])]) wires.add(robot.circuit.wires[w]?.id);
      for (const i of [feed.esc, ...(feed.bus ?? [])]) if (typeof i === 'number') items.add(this.idOf(i));
    }
    const rx = robot.circuit?.receiver;
    if (rx) {
      items.add(this.idOf(rx.item));
      for (const w of rx.power ?? []) wires.add(robot.circuit.wires[w]?.id);
    }
    const all = this.side.notes.filter((n) => this.concerns(n, link, items, wires, drives));
    const limps = (n) => n.event?.e === 'drive' && /hub slipped|bearing seized/.test(n.event.why);
    const first = all.find((n) => !limps(n)) ?? all[0];
    return first ? { cause: this.tell(first), t: first.t, still: limps(first), note: first } : { cause: null, t: 0 };
  }

  concerns(n, link, items, wires, drives) {
    if (n.what === 'axle') return n.link === link.id;
    if (n.what === 'off' || n.what === 'dead') return items.has(n.item);
    if (n.what === 'organ') return !!n.stops && items.has(n.item);
    if (n.what !== 'fault') return false;
    const { event } = n;
    if (event.e === 'wire') return wires.has(event.id);
    if (event.e === 'drive') return (drives.has(event.id) || event.link === link.index) && !/bent/.test(event.why);
    return event.e === 'dead' && items.has(event.item);
  }

  idOf(index) { return this.machine.byIndex.get(index)?.id; }

  tell(n) {
    if (n.what === 'axle') return `its axle went at ${clock(n.t)}`;
    if (n.what === 'dead' || n.what === 'organ') return `${n.say ?? `${n.item} died (${n.why})`} at ${clock(n.t)}`;
    if (n.what === 'off') return `${n.item} came off at ${clock(n.t)} (${LET_GO[n.why] ?? n.why})`;
    return `${n.event.say ?? `${n.event.id ?? n.event.item}: ${n.event.why}`} at ${clock(n.t)}`;
  }

  // What a hit reached inside something, and what came of it (story.js).
  insides() {
    const rows = storyOf(this.side.notes, this.told);
    if (!rows.length) return;
    this.line('What was hit, and what came of it:');
    for (const row of rows) this.line(`- ${row}`);
  }

  // Joints, parts, axles and components that gave way, in the order in which it happened.
  breakages() {
    const rows = [];
    const seen = new Set(), torn = new Map(), rubbed = new Set();
    for (const b of boltsOf(this.side.notes)) rows.push({ t: b.t, text: `${clock(b.t)} ${b.say}.${b.gone > b.first ? ` In the end ${b.gone} had gone one after the other.` : ''}` });
    for (const n of this.side.notes) {
      if (n.what === 'fault' && this.told.has(n)) continue;
      if (n.what === 'joint') {
        if (seen.has(n.joint)) continue;
        seen.add(n.joint);
        rows.push({ t: n.t, text: jointLine(n) });
      } else if (n.what === 'part') {
        const before = torn.get(n.item);
        if (before) { before.times++; continue; }
        const row = { t: n.t, times: 0, text: n.why === 'fire' ? `${n.item} burnt through at ${clock(n.t)}.` : `${n.item} tore at ${clock(n.t)}${n.why === 'its own blows' ? ' from its own blows' : ''}: the place that was struck had taken ${Math.round(n.J)} J and stands ${Math.round(n.tough)} J.` };
        torn.set(n.item, row);
        rows.push(row);
      } else if ((n.what === 'dead' || n.event?.e === 'dead') && itemOf(n) && !this.told.has(itemOf(n))) {
        this.told.add(itemOf(n));
        rows.push({ t: n.t, text: `${this.tell(n)}.` });
      } else if (n.what === 'fault' && n.event.e === 'drive') {
        rows.push({ t: n.t, text: `${clock(n.t)} ${n.event.say ?? `${n.event.id}: ${n.event.why}`}.` });
      } else if (n.what === 'fault' && n.event.e === 'wire') {
        rows.push({ t: n.t, text: `${clock(n.t)} wire ${n.event.say ?? `${n.event.id}: ${n.event.why}`}.` });
      } else if (n.what === 'rub') {
        if (rubbed.has(`${n.item} ${n.link}`)) continue;
        rubbed.add(`${n.item} ${n.link}`);
        rows.push({ t: n.t, text: `${n.item} was bent against ${n.link} at ${clock(n.t)} and brakes it.` });
      } else if (n.what === 'fire' && !n.inside) {
        rows.push({ t: n.t, text: n.own
          ? `${n.item} caught fire by itself at ${clock(n.t)}: more current than its cells can give, or a short.`
          : `${n.item} was holed at ${clock(n.t)} and caught fire. Nothing solid stood between it and the hit.` });
      }
    }
    if (!rows.length) return;
    rows.sort((a, b) => a.t - b.t);
    const most = 9;
    this.line('What gave way:');
    for (const r of rows.slice(0, most)) this.line(`- ${r.text}${r.times ? ` It tore ${r.times === 1 ? 'once' : `${r.times} times`} more after that.` : ''}`);
    if (rows.length > most) this.line(`- and ${rows.length - most} more after that.`);
  }

  // What became of the machine's own edges and points.
  edges() {
    const by = new Map();
    for (const n of this.side.notes) {
      if (n.what !== 'edge') continue;
      const e = by.get(n.item) ?? { was: n.was, how: 'worn', t: n.t, on: n.on };
      if (e.how === 'worn' && n.how !== 'worn') Object.assign(e, { how: n.how, t: n.t, on: n.on });
      e.radius = n.radius;
      by.set(n.item, e);
    }
    const mm = (x) => (x < 0.095 ? x.toFixed(2) : x.toFixed(1)), went = { chipped: 'chipped', crushed: 'was crushed flat', rolled: 'rolled over', worn: 'wore down' };
    for (const [id, e] of [...by].sort((p, q) => q[1].radius - p[1].radius).slice(0, 4)) {
      this.line(`The edge of your ${id} ${went[e.how]}${e.on ? ` on ${e.on}` : ''} at ${clock(e.t)}: ${mm(e.was)} mm round at the start, ${mm(e.radius)} at the end.${e.was < 0.3 && e.radius > 0.5 ? ' From then on it was a hammer.' : ''}`);
    }
  }

  // How well the machine's own weapon worked.
  blows() {
    const { blows, stats } = this.side;
    const n = blows.bites + blows.skids + blows.bangs;
    const { J: big } = this.judge.scale;
    // Between mechs a blow is what the score calls one (this.felt), or the winner reads that his hits were none
    if (stats.biggest && (this.judge.mechs ? stats.hits > 0 : stats.biggest.J >= HIT * big)) {
      this.line(`Your biggest hit: ${joules(stats.biggest.J)} on their ${stats.biggest.item} at ${clock(stats.biggest.t)} (${stats.biggest.how}).${stats.hits > 1 ? ` ${joules(stats.dealtJ)} in ${stats.hits} hits altogether.` : ''}`);
    } else this.line('You never landed a hit worth measuring.');
    if (n > 3) {
      this.line(`Your teeth met them ${n} times at ${Math.round(blows.speed / n)} m/s on average: ${blows.bites} bit, ${blows.skids} skidded${blows.bangs ? `, ${blows.bangs} banged into a face without digging in` : ''}.`);
    }
    for (const m of this.result.stats[this.index]?.missed ?? []) this.line(missedLine(m, clock));
    if (blows.walls > 2 && blows.wallJ > 300 * big) {
      this.line(`Your rotor hit the wall or floor ${blows.walls} times and threw away ${joules(blows.wallJ)}.`);
    }
    chipsOf(this.side.notes).forEach((text) => this.line(text));
    for (const link of this.machine.links) {
      const flat = Math.max(0, ...((link.spin ?? link.rotor)?.zones ?? []).map((z) => z.flat ?? 0));
      if (flat > 2.5) this.line(`The edge of ${link.id} was worn ${Math.round(flat)} mm flat at the end: it skids where a sharp one bites.`);
    }
  }

  electrics() {
    const p = this.side.power;
    if (!Number.isFinite(p.minVolts)) return;
    const hot = Object.entries(p.hot).sort((a, b) => b[1] - a[1])[0];
    const { full } = p;
    const parts = [`Battery: peak ${Math.round(p.maxAmps)} A, sagged to ${p.minVolts.toFixed(1)} V${full ? ` of ${full.toFixed(1)}` : ''}, ${percent(p.charge ?? 0)} left.`];
    if (hot && hot[1] > 0.5) parts.push(`Hottest motor: ${hot[0]}, ${percent(hot[1])} of the heat it can take.`);
    this.line(parts.join(' '));
  }

  taken() {
    const { taken } = this.side;
    if (taken.biggest) {
      const b = taken.biggest;
      this.line(`Hardest hit you took: ${joules(b.J)}, ${b.Ns.toFixed(0)} N·s (about ${Math.round(b.force / 1000)} kN) on ${b.item} from their ${b.with ?? 'machine'} at ${clock(b.t)}.`);
    }
    const f = taken.worstFall;
    if (f && f.J > 60 * this.judge.scale.J) this.line(`Hardest landing: ${joules(f.J)} on ${f.item} against the ${f.how} at ${clock(f.t)}.`);
  }
}

// Stress areas (mm²) of the bolts in the shop and tensile strengths of the grades (MPa).
const AREA = { M3: 5.03, M4: 8.78, M5: 14.2, M6: 20.1, M8: 36.6, M10: 58 };
const UTS = { 8.8: 800, 10.9: 1040, 12.9: 1220, ti: 950 };

/** "0:41 left_side to floor: the hit from disc (240 J) put 38 kN on 4 × M4 8.8, which hold 15 kN: bolts shear. 8 × M5 8.8 would have held." */
function jointLine(n) {
  const { joint, load, holds } = n, at = clock(n.t);
  const bolted = joint.type === 'bolts' && joint.size;
  const what = bolted ? `${joint.pins?.length ?? joint.n} × ${joint.size}${joint.grade ? ` ${joint.grade}` : ''}` : joint.type === 'round' ? 'the band' : `the ${joint.type} joint`;
  const pair = n.a === n.b ? n.a : `${n.a} to ${n.b}`;
  const cause = n.own
    ? `your own blow of ${joules(n.J)} on ${n.with}`
    : `${n.by === null || n.by === undefined ? 'the knock' : 'the hit'} from ${n.with ?? 'them'} (${joules(n.J)})`;
  if (joint.type === 'loose') return `${at} ${n.b} fell off ${n.a}: a hole or a cut goes right through ${n.a} there, so nothing holds the two together.`;
  if (n.slid && joint.type === 'strap') return `${at} ${pair}: ${cause} put ${kN(load)} on straps that hold ${kN(holds)} by friction, and nothing solid stood in the way, so it slid out.`;
  if (n.slid) return `${at} ${pair}: ${cause} pushed along the shaft with ${kN(load)}. ${joint.type === 'press' ? 'A press fit' : 'A clamp'} holds ${kN(holds)} there by friction, and nothing solid stood in the way, so it slid off.`;
  const weakest = n.weakest ?? joint.weakest;
  return [`${at} ${pair}: ${cause} put ${kN(load)} on ${what}, which ${bolted && (joint.pins?.length ?? joint.n) > 1 ? 'hold' : 'holds'} ${kN(holds)}${weakest ? `: ${weakest}` : ''}.`,
    n.worn && 'Earlier hits had loosened it.', bolted && wouldHold({ ...joint, seat: joint.def?.seat ?? joint.seat, weakest }, load)].filter(Boolean).join(' ');
}

// What of the same kind would have held, with a quarter to spare: a number, and nothing where there is none
function wouldHold(joint, load) {
  const need = 1.25 * load, weakest = joint.weakest ?? '';
  if ((joint.seat !== undefined && /at the bore/.test(weakest)) || /cross bolt|^the screws round/.test(weakest)) return '';
  if (/tears|strips|thread/.test(weakest)) {
    const k = need / Math.max(joint.shearN, 1);
    return k < 6 ? `${Math.max(1.2, k).toFixed(1)} times the thickness there would have held.` : '';
  }
  for (const [size, area] of Object.entries(AREA)) {
    for (const grade of ['8.8', '12.9']) {
      const each = 0.6 * UTS[grade] * area;
      const count = Math.ceil(need / each);
      if (area >= (AREA[joint.size] ?? 0) && count <= Math.max(8, joint.n)) return `${count} × ${size} ${grade} would have held.`;
    }
  }
  return '';
}

const round = (x, d = 2) => (Number.isFinite(x) ? Number(x.toFixed(d)) : 0);
const percent = (x) => `${Math.round(100 * clamp(x, 0, 1))}%`;
const kN = (n) => (n >= 9950 ? `${Math.round(n / 1000)} kN` : n >= 95 ? `${(n / 1000).toFixed(1)} kN` : `${Math.round(n)} N`);
const joules = (j) => `${Math.round(j).toLocaleString('en-US')} J`;

export function clock(t) {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s - 60 * m)).padStart(2, '0')}`;
}

