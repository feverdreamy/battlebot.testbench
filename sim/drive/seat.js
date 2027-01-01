// The seat of whoever drives a machine live: takes the place of its own driver in a Bout (bout.pilots[side]). Below it is the helm of
// the body (sim/mech/controls/helm.js), which knows legs, arms, wheels, tools and engines of any build; above it the program of an
// agent in the language of Testbench (brain.js, words.js). The seat itself knows no body: it shows the program both machines, hands
// its orders down, and keeps what the audience is shown and what the pilot is told later.
//
//   const [a, b] = seats(bout, { seed, note })      both at once: each has to know the words of the other body
//   seat.start(code, until)                         a program, to run until `until` (s of the fight). null: hands off, it stands
//   seat.now, .fell, .idle, .lost, .refused, .logs  for watch.js
import { helmOf } from '../mech/controls.js';
import { scaleOf } from '../scale.js';
import { Glass } from '../glass.js';
import { Brain } from './brain.js';
import { language } from './words.js';

const { max, min, round, cos, sin } = Math, DEG = Math.PI / 180;
const CHATTER = 6;                       // things said in a row; after that one a second
const FELT = ['joints', 'load', 'soles', 'lean', 'heat', 'bar', 'broken', 'walkDone', 'walkId', 'energy', 'stood', 'tools'];      // of its own body only it knows these

/** What people call a limb: "the left arm". A name of the maker's own stays as it is. */
export function limbName({ name }) {
  const [, what, side] = /^(hand|foot)([LR])$/.exec(name) ?? [];
  return what ? `${side === 'L' ? 'left' : 'right'} ${what === 'hand' ? 'arm' : 'leg'}` : String(name).replace(/_/g, ' ').replace(/^hand([A-Z])$/, 'arm $1').replace(/^foot([A-Z])$/, 'leg $1');
}

/** Both seats of a fight. note(event): what the audience is shown of it, the name of a move and a limb that is gone. */
export function seats(bout, { seed = 1, note = () => {} } = {}) {
  const both = [0, 1].map((side) => new Seat(bout, side, { seed, note }));
  both.forEach((seat, i) => seat.meet(both[1 - i]));
  return both;
}

export class Seat {
  constructor(bout, side, { seed = 1, note = () => {} } = {}) {
    const machine = bout.machines[side], there = bout.mechs[side];
    Object.assign(this, { bout, side, machine, note });
    this.helm = there?.obey ? there : helmOf(machine, bout.power[side], there);
    bout.mechs[side] = machine.mech = this.helm;        // a machine without `mech` that is driven live gets its helm here
    bout.pilots[side] = this;
    const other = bout.machines[1 - side] ?? machine;
    this.glass = new Glass(seed, side, { size: scaleOf(other.robot.mass).L });
    this.whole = this.helm.body;                        // as it was built
    this.lost = new Map();                              // limb → s at which it was gone
    this.now = null; this.until = 0; this.walkT0 = 0; this.purse = CHATTER; this.fell = null; this.idle = null; this.nothing = true; this.refused = []; this.kept = [];
  }

  /** The language is made for both bodies: 'foe.hammer' is a place too. */
  meet(foe) {
    const a = this.helm.words(), b = foe.helm.words();
    this.foe = foe;
    this.language = language({ names: [...new Set([...a.names, ...b.names])], limbs: a.limbs, reach: a.reach || 0.3, shoulders: a.shoulders });
    this.brain = new Brain(this.language);
  }

  /** A round that is fought again: each of them sees the other one a little beside the truth, and from now on differently, so that it does not go the same way into the same fault. */
  elsewhere(seed) { this.glass = new Glass(seed, this.side, { size: scaleOf(this.foe.machine.robot.mass).L }); this.view = null; }

  // what bout.addDriverNotes puts under the report of the whole fight
  get error() { return this.fell; }
  get after() { return 'From there it only stood until the next stretch.'; }
  get logs() { return this.brain.logs; }

  // ---- a program

  /** → null or what is wrong */
  start(code, until) {
    this.until = until; this.idle = null; this.fell = null; this.refused = []; this.nothing = !code;
    this.helm.fresh();
    this.helm.said.length = 0;
    if (!code) return this.stand();
    this.code = code;
    return this.now ? this.brain.run(code, this.world()) : (this.waiting = code, null);
  }

  /** Hands off: it stops where it is and its limbs go where they rest. */
  stand() {
    this.brain.stop();
    this.helm.obey({ op: 'stop' });
    this.helm.obey({ op: 'relax', parts: [], T: 0.6 });
    return null;
  }

  // ---- what the program is told

  seen() {
    if (this.felt?.t !== this.bout.time) this.felt = { t: this.bout.time, is: this.helm.sense() };
    return this.felt.is;
  }

  /** What anybody could see of this machine at this moment. */
  open() {
    const { me } = this.now ?? {}, s = this.seen(), out = { ...s };
    for (const k of FELT) delete out[k];
    return { ...out, vx: me?.vx ?? 0, vy: me?.vy ?? 0, speed: me?.speed ?? 0, spin: me?.spin ?? 0, heading: s.facing, hurt: me?.hurt ?? 0, links: {} };
  }

  /** The other one as it looks from here: a fifth of a second late and a little beside the truth, like every machine sees the other one (sim/glass.js). */
  across(t) {
    if (this.view?.t === t) return this.view.is;                          // the glass is looked through once in a tick
    const was = this.foe.open(), s = this.glass.see(t, { ...was, from: [was.x, was.y, was.heading] });
    const [x, y, h] = s.from, a = (s.heading - h) * DEG, c = cos(a), k = sin(a), p = {};
    for (const n in s.p) { const [px, py, pz, ...v] = s.p[n], dx = px - x, dy = py - y; p[n] = [s.x + c * dx - k * dy, s.y + k * dx + c * dy, max(0, pz), ...v]; }
    const { from, links, heading, hurt, vx, vy, spin, speed, ...rest } = s;
    void [from, links, vx, vy, spin, speed];
    this.view = { t, is: { ...rest, p, facing: heading, health: round(100 * (1 - hurt)), name: this.foe.machine.robot.name } };
    return this.view.is;
  }

  /** Where the other one's body is, as it is seen: no foot goes there (Mech.wall). */
  meets(t) { const m = this.helm.motor, { round } = this.foe.whole ?? {}; if (!m) return; const { x, y, facing } = this.across(t); m.them = round?.length > 2 && this.foe !== this ? { at: [x, y], yaw: facing * DEG, round } : null; }

  world() {
    const { me, t } = this.now;
    return {
      t, me: { ...this.seen(), name: this.machine.robot.name, health: round(100 * (1 - (me.hurt ?? 0))), gas: me.gas, walkT0: this.walkT0 }, others: [this.across(t)],
      things: [], light: [0, 0, 3], spots: { middle: [0, 0, 0] }, left: max(0, this.until - t),
    };
  }

  // ---- 60 times a second, as every driver

  tick(me, foe, arena, t) {
    this.now = { me, foe, t };
    this.foe.now ??= { me: foe ?? me, foe: me, t };
    const says = [], { helm, brain } = this;
    if (this.waiting) { const code = this.waiting; this.waiting = null; brain.run(code, this.world()); }
    this.purse = min(CHATTER, this.purse + 1 / 60);
    if (!this.nothing) {
      const { q, live } = brain.tick(this.world());
      helm.follow(live);
      for (const o of q) this.obey(o, t, says);
      if (!brain.busy && !brain.reflexes && this.idle === null) this.idle = t;        // since when it has asked for nothing more
      if (brain.error && !this.fell) { this.fell = brain.error; this.stand(); }
    } else this.across(t);                                                             // whoever only stands looks all the same: the glass has no gaps
    this.meets(t);
    this.hear(t);
    return { ...helm.orders(), says };
  }

  obey(o, t, says) {
    if (o.by && (o.by !== this.doing || t - this.doneAt > 1.5)) this.note({ e: 'move', side: this.side, name: o.by });      // the same one once more after a pause is a new one
    if (o.by) { this.doing = o.by; this.doneAt = t; }
    if (o.op === 'say') { if (this.purse < 1) return; this.purse--; says.push(String(o.text).slice(0, 140)); }
    if (o.op === 'walk') this.walkT0 = t;
    this.helm.obey(o);
  }

  /** What its body answered, and what it has lost. */
  hear(t) {
    const { helm } = this;
    if (helm.said.length) { this.refused.push(...helm.said.splice(0)); this.refused.splice(12); }
    if (helm.body === this.known) return;
    this.known = helm.body;
    for (const limb of Object.values(helm.body.limbs)) {
      if (!limb.lost || this.lost.has(limb.name)) continue;
      this.lost.set(limb.name, t);
      this.note({ e: 'limb', side: this.side, limb: limb.name, name: limbName(limb), item: this.partOf(limb.name) });
    }
  }

  /** The heaviest part of a limb: what a picture of it looks for */
  partOf(name) {
    const { robot } = this.machine, links = this.whole.limbs[name]?.links ?? [], own = robot.links.filter((l) => links.includes(l.id)).flatMap((l) => l.items.map((k) => robot.items[k])).filter((x) => x && !x.sticker);
    return own.sort((a, b) => (b.mass ?? 0) - (a.mass ?? 0))[0]?.id ?? null;
  }

  get lying() { return !!this.seen().down; }

  board() { return this; }               // it sits as soon as it is made; a mech's seat waits for its helm (helmseat.js)
  stands() { return null; }

  /** What whoever climbs in is told of its own machine */
  told() {
    const { arms, spins } = this.body;
    return {
      limbs: arms.map((a) => a.name).join(', ') || 'none', joint: arms[0]?.id ?? 'arm', sheet: null,
      own: [...arms.map((a) => `${a.name} is ${a.id}, a hinge from ${a.limits[0]} to ${a.limits[1]} degrees${a.ram ? `, thrown by ${a.drive}: fire('${a.drive}'), retract('${a.drive}')` : ''}`), ...spins.map((s) => `${s} turns: run('${s}', 1)`)].join('; ') || 'nothing but wheels',
    };
  }

  dispose() { this.brain.dispose(); }
}
