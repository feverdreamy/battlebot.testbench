// What a hit does to the inside of a component: which organ it reached (organs.js), how badly, and what follows
// from that now and in the seconds after (wounds.js for the circuit; fire, gas and splinters here).
//
// damage.js says how many joules went where and what shape was cut away. Each organ adds up what it has had as a
// share of what it stands: at half of that it is hurt and works badly, at the whole it is gone. Nothing here is
// drawn by lot except how long a holed cell takes to catch fire and how long a loose contact stays open.
//
//   Hurt(damage)
//     .because(cause)               who and what is being dealt with, for the sentences: { by, tool, J, through, from }
//     .struck(item, J, q, what)     J joules at q (mm, robot frame). true when the component has an anatomy
//     .reached(item, tool)          organs a shape cuts into, before it is cut: [{ organ, mm3 }]
//     .cut(item, list)              and what that does
//     .comb(...)                    aerials, plugs, joints and belts in the way of a passing tooth
//     .splinters(...)               pieces of a broken part fly on into what is behind it
//     .tick(dt), .push(dt)

import { add, sub, mul, addScaled, dot, length, normalize, clamp, perpendicular } from './world.js';
import { anatomyOf, gapTo } from './organs.js';
import { coverOf, nearestOn } from './shield.js';
import { Wounds } from './wounds.js';
import { scaleOf } from './scale.js';

const HURT = 0.5;                  // share of what an organ stands from which it works badly
const SPREAD = 12;                 // mm around the spot in which a blunt blow is still felt
const ELASTIC = 0.04;              // of what it stands: springs back
const LUMP = 2.5;                  // times its toughness over all of it, and a component is scrap whatever was hit
const SPLINTER = 0.3;              // m a piece of a broken part flies through a machine
const STOPS = /only twitches|is stuck|all but jammed/;            // effects after which it no longer does its work
const RUBS = 0.3;                  // of the stall torque, for a bell or can that is dented all it can take

export class Hurt {
  constructor(damage) {
    this.damage = damage;
    this.packs = new Map();          // battery items on their way out
    this.states = new Map();         // item → Map of organ → share of what it stands
    this.mine = new Map();           // machine → Wounds, or null without real electrics
    this.threads = new Map();        // machine → what a passing tooth can catch
    this.seen = new Set();           // anatomies in use, for free()
    this.cause = {};
  }

  get now() { return this.damage.box.time; }

  because(cause) { this.cause = cause ? { t: this.now, ...cause } : {}; }

  wounds(machine) {
    if (!this.mine.has(machine)) {
      const power = this.damage.power(machine);
      const real = power?.batteries && power.net;
      const wounds = real ? (power.wounds = new Wounds(power)) : null;
      if (wounds) wounds.shaken = (k, role, why) => this.shaken(machine.byIndex.get(k), role, why);
      this.mine.set(machine, wounds);
    }
    return this.mine.get(machine);
  }

  /**
   * A knock that breaks something inside without touching it. What gives first is a joint, a magnet or a plug: most
   * things work on after that, but badly. true when that is all that happened; power.js kills it otherwise.
   */
  shaken(item, role, why) {
    if (!item || item.dead) return false;
    const { cause } = this, wounds = this.wounds(item.machine), k = item.index;
    this.because({ ...cause, from: why, tool: null });
    let done = null;
    if (role === 'battery') {
      const n = Math.floor(this.random() * this.packOf(item).cells.length);
      const got = this.openCell(item, n, 2 + 5 * this.random(), `shorted inside ${this.how(item)}`);
      done = got === null ? null : [`cell ${n + 1}`, 'shorted inside', got, 'crushed'];
    } else if (item.def.spec?.type === 'link') {
      this.finish(item, 'knocked out', `${item.id}: its plug jumped out ${this.how(item)}. Nothing gets any current through it`);
      this.because(cause);
      return true;
    } else if (role === 'motor' && item.def.spec?.type !== 'brushed' && !item.magnetsLoose) {
      item.magnetsLoose = true;
      const got = wounds.magnetsOff(k, 0.25);
      done = got && ['its bell', 'lost magnets', `${got}, and ${wounds.scrape(k, 0.1)}`, 'cracked'];
    } else if (role !== 'motor' || item.def.spec?.type === 'brushed') {
      const name = role === 'motor' ? 'a brush holder' : 'a solder joint inside';
      const got = wounds.crack(k, name);
      done = got && [name, 'cracked', got, 'cracked'];
    }
    if (done) this.tell(item, { name: done[0], shape: null }, done.slice(1));
    this.because(cause);
    return !!done;
  }

  anatomy(item) {
    if (item.piece || item.def.kind === 'part' || !this.wounds(item.machine)) return null;
    const anatomy = anatomyOf(item.def);
    if (anatomy) this.seen.add(anatomy);
    return anatomy;
  }

  // -------------------------------------------------------------------------------------------- reaching an organ

  struck(item, J, q, what) {
    q = this.damage.forming?.toRest(item, q) ?? q;
    const anatomy = this.anatomy(item);
    if (!anatomy) return false;
    const { organ, gap } = anatomy.nearest(q);
    const felt = J * Math.exp(-gap / SPREAD);                      // what springs back is off already, see absorb
    if (felt > ELASTIC * organ.tough) this.wound(item, organ, felt / organ.tough, 'crushed', what);
    if (item.absorbed > LUMP * (item.def.tough ?? 50) && !item.dead) this.finish(item, 'hit', `${item.id} is smashed ${this.how(item)}`);
    return true;
  }

  reached(item, tool) {
    const anatomy = this.anatomy(item);
    if (!anatomy) return [];
    const out = [];
    anatomy.solids().forEach((solid, k) => {
      const both = solid.intersect(tool), mm3 = both.volume();
      both.delete();
      if (mm3 > 0.5) out.push({ organ: anatomy.organs[k], mm3 });
    });
    return out;
  }

  cut(item, list) {
    // The deepest first: a cell that is holed matters more than the lead beside it.
    const share = ({ organ, mm3 }) => mm3 / organ.hole;
    for (const hit of [...list].sort((a, b) => share(b) - share(a))) {
      if (hit.organ.role === 'shell') this.holeInTank(item, hit);
      else this.wound(item, hit.organ, share(hit), 'cut', 'a tooth');
    }
  }

  wound(item, organ, share, how, what) {
    if (item.off && item.dead) return;
    const state = this.states.get(item) ?? this.states.set(item, new Map()).get(item);
    const before = state.get(organ.id) ?? 0, after = before + share;
    state.set(organ.id, after);
    item.sore = Math.max(item.sore ?? 0, Math.min(1, 0.7 * after));
    const harm = HARMS[organ.role];
    if (!harm) return;
    for (const [level, act] of [[HURT, harm.hurt], [1, harm.gone]]) {
      if (before >= level || after < level || !act || item.dead) continue;
      // Hit so hard that it is gone at once: nobody needs to hear that it was dented on the way.
      if (level === HURT && after >= 1 && harm.gone && !harm.both) continue;
      const done = act.call(this, item, organ, how, this.wounds(item.machine), Math.min(after, 3));
      if (done) this.tell(item, organ, done, what);
    }
  }

  // -------------------------------------------------------------------------------------------- telling

  /** done: [verb, what follows]. "pack: cell 3 was holed by bar through lid; it gives 14.8 V on the 4 that are left". */
  tell(item, organ, [verb, effect, how = 'broken'], what) {
    const { side } = item.machine;
    const say = `${item.id}: ${organ.name} ${verb} ${this.how(item, what)}${effect ? `; ${effect}` : ''}`;
    const event = { e: 'hurt', side, item: item.id, part: organ.name, how, say };
    if (this.cause.by !== undefined && this.cause.by !== null) event.by = this.cause.by;
    const anatomy = this.anatomy(item);
    if (anatomy && item.body) event.at = item.body.toWorld(organ.shape ? mul(anatomy.middle(organ), 0.001) : item.com).map((x) => Number(x.toFixed(3)));
    this.damage.emit(event);
    this.note(item, { part: organ.name, how, say, stops: STOPS.test(effect ?? '') });
  }

  note(item, { part = null, how, say, stops = false }) {
    this.damage.hooks.note(item.machine.side, { what: 'organ', item: item.id, part, how, say, stops, by: this.cause.by ?? null, cause: this.cause });
  }

  /** "by the 640 J of bar through lid", or what else it was. */
  how(item, what = null) {
    const { tool, J, through = [], from } = this.cause;
    const behind = through.filter((id) => id !== item.id);
    const cover = behind.length ? ` through ${behind.slice(-2).join(' and ')}` : '';
    if (from) return `by ${from}${cover}`;
    if (tool) return `by the ${Math.round(J)} J of ${tool}${cover}`;
    return what && what !== 'a tooth' ? `by ${what}${cover}` : `in a hit${cover}`;
  }

  finish(item, why, say) {
    this.damage.kill(item.machine, item, why, say, this.cause.by ?? null);
  }

  // -------------------------------------------------------------------------------------------- batteries

  packOf(item) {
    let pack = this.packs.get(item);
    if (pack) return pack;
    const { spec = {}, mass = 0.2 } = item.def;
    const cells = this.anatomy(item).organs.filter((o) => o.role === 'cell');
    const series = 1 + Math.max(...cells.map((c) => c.n));
    const burns = spec.burns ?? !/life|nimh|lead/i.test(spec.chemistry ?? 'lipo');
    // A big cell takes longer to heat through than a small one.
    pack = { item, burns, slow: clamp(Math.cbrt(mass / cells.length / 0.05), 0.8, 3), cells: Array.from({ length: series }, () => ({ state: 'whole', flame: Infinity })), first: null, flames: null };
    this.packs.set(item, pack);
    return pack;
  }

  /** A holed or crushed cell shorts inside, hisses, and takes fire a second or more later if its chemistry burns. */
  openCell(item, n, wait, story) {
    const pack = this.packOf(item), cell = pack.cells[n];
    if (!cell || cell.state !== 'whole') return null;
    cell.state = 'venting';
    cell.flame = pack.burns ? this.now + wait * pack.slow : Infinity;
    if (!pack.first) {
      pack.first = { t: this.now, n, story, cause: this.cause };
      this.damage.emit({ e: 'smoke', side: item.machine.side, item: item.id, say: `${item.id} smokes: cell ${n + 1} ${story}` });
    }
    const done = this.wounds(item.machine)?.cellOut(item.index) ?? '';
    if (!this.wounds(item.machine)?.cellsLeft(item.index)) this.finish(item, 'hit', `${item.id} is dead: its last cell ${story}`);
    return done;
  }

  burnPacks() {
    for (const pack of this.packs.values()) {
      const { item, cells, first } = pack;
      if (!first || item.shredded) continue;
      cells.forEach((cell, n) => {
        if (cell.state !== 'venting' || cell.flame > this.now) return;
        cell.state = 'burning';
        if (pack.flames === null) this.takeFire(pack);
        // Its neighbours get the heat and go the same way, one after the other.
        for (const k of [n - 1, n + 1]) this.openCell(item, k, 0.7 + 1.4 * this.random(), 'got too hot beside a burning one');
      });
      if (pack.flames === null || item.dead) continue;
      const left = cells.filter((c) => c.state === 'whole').length;
      if (left < 0.4 * cells.length || this.now > pack.flames + 3 * pack.slow) {
        this.finish(item, 'burnt', `${item.id} burnt out: cell ${first.n + 1} ${first.story} at ${clock(first.t)}`);
      }
    }
  }

  takeFire(pack) {
    const { item, first } = pack;
    pack.flames = this.now;
    item.burning = true;
    const { machine } = item;
    this.damage.emit({ e: 'fire', side: machine.side, item: item.id, say: `${item.id} burns: cell ${first.n + 1} ${first.story} ${sayAgo(this.now - first.t)}` });
    this.damage.fires.push({ machine, item, start: this.now, flame: this.now, out: this.now + 22, on: true, dies: 0 });
    this.damage.hooks.note(machine.side, { what: 'fire', item: item.id, by: first.cause.by ?? null, inside: true });
  }

  // -------------------------------------------------------------------------------------------- gas

  /** Any hole in a bottle leaks, and what blows out pushes the machine the other way. */
  holeInTank(item, { mm3 }) {
    const { cause } = this;
    const wall = 0.03 * (item.def.max[0] - item.def.min[0]);
    const mm2 = clamp(mm3 / Math.max(wall, 0.8), 1, 120);
    const at = cause.at ? item.body.toLocal(cause.at) : item.com;
    const out = normalize(sub(at, item.com), [0, 0, 1]);
    const done = this.wounds(item.machine)?.leak(item.index, mm2, at, out);
    if (!done) return;
    const organ = this.anatomy(item).organs.find((o) => o.role === 'shell');
    this.tell(item, organ, ['was opened', done, 'leaks']);
  }

  push(dt) {
    for (const [machine, wounds] of this.mine) {
      if (!wounds?.leaks.length) continue;
      for (const jet of wounds.jets()) {
        const item = machine.byIndex.get(jet.item);
        if (!item?.body || item.shredded) continue;
        const { body } = item;
        body.impulse(mul(body.dirToWorld(jet.dir), -jet.N * dt), body.toWorld(jet.at));
        body.dirty = true;
      }
    }
  }

  // -------------------------------------------------------------------------------------------- what a passing tooth catches

  /**
   * Aerials, removable plugs, solder joints and belts stand clear of the body of things, so a tooth takes them on its way
   * past, without a blow. q: m in the frame of the body, r: m around the tip, axle: where the tooth turns, same frame.
   */
  comb(machine, body, q, r, axle, tool) {
    const list = this.threadsOf(machine);
    if (!list.length || body.loose) return;
    for (const thread of list) {
      if (thread.gone || thread.body() !== body) continue;
      if (thread.near(q, r)) {
        thread.cover = coverOf(machine, body, axle, thread.aim(q), { spare: thread.item, last: thread.cover });
        if (thread.cover) continue;
        thread.gone = true;
        this.because({ by: tool.by, from: tool.name });
        thread.take();
        this.because(null);
      }
    }
  }

  // Do not make the list early. Each attachment knows its current body even after a link breaks.
  canCatch(machine, body) {
    const list = this.threads.get(machine);
    return !list || list.some((t) => !t.gone && t.body() === body);
  }

  threadsOf(machine) {
    if (!this.threads.has(machine)) this.threads.set(machine, this.wounds(machine) ? [...this.stickOuts(machine), ...this.belts(machine)] : []);
    return this.threads.get(machine);
  }

  stickOuts(machine) {
    const out = [];
    for (const item of machine.items) {
      const anatomy = this.anatomy(item);
      if (!anatomy || machine.spinOf(item, item.body)) continue;
      for (const organ of anatomy.organs) {
        if (!['aerial', 'plug', 'pad'].includes(organ.role)) continue;
        const aim = mul(anatomy.middle(organ), 0.001);
        out.push({
          item,
          aim: () => aim,
          body: () => (item.off ? null : item.body),
          near: nearOrgan(anatomy, organ.shape),
          take: () => this.wound(item, organ, 1, 'cut', 'a tooth'),
        });
      }
    }
    return out;
  }

  belts(machine) {
    const { drives = [], links } = machine.robot;
    return drives.filter((d) => d.type === 'belt' && d.plane?.path?.length > 2 && d.works !== false).map((d) => {
      const carrier = machine.byIndex.get(d.from) ?? machine.links[d.fromLink]?.items[0];
      const axis = links[d.to].axis, path = d.plane.path.map((p) => mul(p, 0.001));
      const half = Math.max(d.plane.width ?? 9, 4) / 2000;
      return {
        item: null,
        aim: (q) => nearestOn([...path, path[0]], q),
        body: () => carrier?.body ?? null,
        near: nearBelt(path, axis, half),
        take: () => this.cutBelt(machine, d),
      };
    });
  }

  cutBelt(machine, d) {
    const power = this.damage.power(machine);
    const say = `${d.id}: the belt was cut ${this.how({ id: d.id })}`;
    power.train.breakDrive(d.index, 'belt snapped', say);
    this.damage.hooks.note(machine.side, { what: 'organ', item: d.id, part: 'belt', how: 'cut', say, by: this.cause.by ?? null, cause: this.cause });
  }

  // -------------------------------------------------------------------------------------------- splinters

  /** p, dir: world. Whatever stands first in the way of each piece takes its energy; a plate shrugs it off. */
  splinters(from, p, dir, joules, count = 3) {
    const { body } = from;
    if (!body || !(joules > 1)) return;
    const o = body.toLocal(p), way = body.dirToLocal(normalize(dir));
    const cause = this.cause;
    for (let k = 0; k < count; k++) {
      const d = normalize(add(way, [0, 1, 2].map(() => 1.2 * (this.random() - 0.5))));
      const hit = firstHit(body, from, o, d);
      if (!hit || hit.item.def.kind === 'part') continue;
      this.because({ ...cause, tool: null, from: `a splinter of ${from.id}` });
      this.damage.absorb(hit.item, joules / count, `a splinter of ${from.id}`, cause.by ?? null, { p, dir }, addScaled(o, d, hit.far));
      this.because(cause);
    }
  }

  random() { return this.damage.hooks.random(); }

  // -------------------------------------------------------------------------------------------- time

  tick(dt) {
    this.burnPacks();
    for (const machine of this.damage.machines) {
      this.wounds(machine)?.tick(dt);
      this.rattle(machine, dt);
    }
  }

  /**
   * A rotor on a bent axle runs out of true. Its middle goes round m·e·ω², which machine.js gives the body as a shake;
   * here it works at what holds the axle. Bolts that carry a tenth of their strength to and fro last a million turns,
   * at a quarter ten thousand, at half some hundreds.
   */
  rattle(machine, dt) {
    const { train } = this.damage.power(machine) ?? {};
    if (!train?.bent) return;
    for (const link of machine.links) {
      const bent = train.bent[link.index] / 1000, { spin } = link;
      if (!spin || link.loose || !(bent > 2e-4)) { if (spin) spin.wobble = null; continue; }
      const mass = link.items.reduce((s, i) => s + (i.off ? 0 : i.mass), 0);
      spin.wobble = mul(perpendicular(link.axis), 0.6 * mass * bent);
      const N = 0.6 * mass * bent * spin.rate * spin.rate;
      if (N < 100 * Math.min(1, scaleOf(machine.robot.mass).N)) continue;
      this.shiver(machine, link, N, dt * Math.abs(spin.rate) / 6.28);
    }
  }

  shiver(machine, link, N, turns) {
    const carriers = new Set((link.mounts ?? []).map(([, carrier]) => carrier));
    const g = N / (9.81 * Math.max(link.body.mass, 0.1));
    const wounds = this.wounds(machine);
    if (wounds) for (const k of wounds.cracked.keys()) wounds.jolt(k, 3 * g, 3);
    for (const item of carriers) {
      for (const joint of item.joints) {
        if (joint.broken || joint.implied) continue;
        const share = N / Math.max(carriers.size, 1) / Math.min(joint.shearN, joint.tensileN);
        if (share < 0.05) continue;
        joint.tired = Math.min(1, joint.tired + turns / (1e4 * (0.25 / Math.min(share, 1)) ** 4));
        if (joint.tired < 1) continue;
        this.because({ from: `the shaking of ${link.id} on its bent axle` });
        this.damage.shakeLoose(machine, item, joint, N, link.id);
        this.because(null);
        return;
      }
    }
  }

  free() {
    for (const anatomy of this.seen) anatomy.free();
    this.seen.clear();
  }
}

// ---------------------------------------------------------------------------------------------- what follows from what

const cutOr = (how, cut, crushed) => (how === 'cut' ? cut : crushed);

/** role of the organ → what happens at half and at the whole of what it stands. Each returns [verb, effect, how]. */
const HARMS = {
  cell: {
    hurt(item, organ, how, w) { return ['was dented', w.cellHurt(item.index), 'dented']; },
    gone(item, organ, how) {
      const story = cutOr(how, 'was holed', 'was crushed');
      const done = this.openCell(item, organ.n, 0.9 + 2.6 * this.random(), `${story} ${this.how(item)}`);
      return done === null ? null : [story, done, cutOr(how, 'holed', 'crushed')];
    },
  },
  fets: {
    gone(item, organ, how, w) {
      const done = w.channelOut(item.index, organ.n);
      return done && [cutOr(how, 'were torn off', 'were smashed'), done];
    },
  },
  caps: {
    gone(item, organ, how, w) {
      const done = w.capsOut(item.index);
      return done && [cutOr(how, 'were cut off', 'were knocked off'), done];
    },
  },
  board: {
    hurt(item, organ, how, w) {
      const done = w.crack(item.index, organ.name);
      return done && ['cracked', done, 'cracked'];
    },
    gone(item, organ, how) {
      this.finish(item, how === 'cut' ? 'cut' : 'hit', `${item.id} is dead: ${organ.name === 'it' ? 'it' : organ.name} was ${cutOr(how, 'cut through', 'smashed')} ${this.how(item)}`);
      return null;
    },
  },
  aerial: {
    gone(item, organ, how, w) {
      const done = w.aerialOff(item.index);
      return done && ['was cut off', done, 'cut'];
    },
  },
  plug: {
    // It is held by springs with some 50 N: whatever gets hold of it takes it along.
    hurt(item) { return knockOut.call(this, item); },
    gone(item) { return knockOut.call(this, item); },
  },
  contact: {
    hurt(item, organ, how, w) {
      const done = w.crack(item.index, organ.name);
      return done && ['cracked', done, 'cracked'];
    },
    gone(item, organ, how) {
      this.finish(item, 'hit', `${item.id} is open: ${organ.name} was ${cutOr(how, 'cut through', 'smashed')} ${this.how(item)}`);
      return null;
    },
  },
  pad: {
    gone(item, organ, how, w) {
      // A lead is a few millimetres wide: which of three goes is a question of where the tooth passed.
      const done = w.leadOff(item.index, organ.port, Math.floor(3 * this.random()));
      if (!done) return null;
      if (done.wire === undefined) return ['had one of its three wires cut', 'its motor only twitches on two phases', 'cut'];
      this.damage.power(item.machine).cutWire(done.wire, 'cut', this.anatomy(item).middle(organ));
      return null;
    },
  },
  bell: {
    hurt(item, organ, how, w, much) { return ['was dented', w.scrape(item.index, RUBS * much), 'dented']; },
    gone(item, organ, how, w, much) {
      const pull = w.magnetsOff(item.index, 0.25 + 0.15 * much);
      if (!pull) return null;
      if (much > 2) { w.jam(item.index, `a magnet came off its bell and wedged ${this.how(item)}`); item.dead = true; return null; }
      return ['was smashed in', `${pull}, and ${w.scrape(item.index, RUBS)}`];
    },
  },
  can: {
    hurt(item, organ, how, w, much) { return ['was dented', w.scrape(item.index, RUBS * much), 'dented']; },
    gone(item, organ, how, w) { w.jam(item.index, `its can was pressed onto the rotor ${this.how(item)}`); item.dead = true; return null; },
  },
  windings: {
    gone(item, organ, how) {
      this.finish(item, how === 'cut' ? 'cut' : 'hit', `${item.id} is dead: ${organ.name} were ${cutOr(how, 'cut', 'crushed')} ${this.how(item)}`);
      return null;
    },
  },
  bearing: {
    hurt(item, organ, how, w, much) { return ['was knocked out of line', w.scrape(item.index, 0.5 * RUBS * much), 'dented']; },
    gone(item, organ, how, w) { return ['was smashed', w.scrape(item.index, 2 * RUBS)]; },
  },
  brushes: {
    hurt(item, organ, how, w) {
      const done = w.crack(item.index, 'a brush holder');
      return done && ['were knocked loose', done, 'cracked'];
    },
    gone(item, organ) { this.finish(item, 'hit', `${item.id} is dead: ${organ.name} were smashed ${this.how(item)}`); return null; },
  },
  gears: {
    hurt(item, organ, how, w, much) { return ['was knocked in', w.gearsHurt(item.index, much), 'cracked']; },
    gone(item, organ, how, w) { w.jam(item.index, `${organ.name} was smashed ${this.how(item)}`); item.dead = true; return null; },
  },
  neck: {
    gone(item, organ, how, w) {
      const done = w.leak(item.index, 30, item.com, normalize(sub(mul(this.anatomy(item).middle(organ), 0.001), item.com)));
      return done && ['was knocked off', done, 'leaks'];
    },
  },
  shell: { gone: null },
  barrel: {
    hurt(item, organ, how, w, much) { return ['was dented', w.drag(item.index, 0.35 * much), 'dented']; },
    gone(item, organ, how, w) {
      const jam = w.drag(item.index, 0.8);
      const leak = how === 'cut' ? w.leak(item.index, 12, item.com, [0, 0, 1]) : null;
      return ['was crushed', [jam, leak].filter(Boolean).join(', and ')];
    },
  },
  rod: {
    hurt(item, organ, how, w, much) { return ['was bent', w.drag(item.index, 0.4 * much), 'bent']; },
    gone(item, organ, how, w) { return ['was bent double', w.drag(item.index, 1)]; },
  },
  gasbody: {
    hurt(item, organ, how, w) {
      const done = w.leak(item.index, 2, item.com, [0, 0, 1]);
      return done && ['was cracked', done, 'leaks'];
    },
    gone(item, organ, how) {
      this.finish(item, how === 'cut' ? 'cut' : 'hit', `${item.id} is dead: ${organ.name} was ${cutOr(how, 'cut open', 'smashed')} ${this.how(item)}`);
      return null;
    },
  },
  coil: {
    gone(item, organ, how) {
      this.finish(item, 'hit', `${item.id} is dead: ${organ.name} was ${cutOr(how, 'cut off', 'knocked off')} ${this.how(item)}, and its spring shut it`);
      return null;
    },
  },
};

function knockOut(item) {
  if (item.dead) return null;
  this.finish(item, 'knocked out', `${item.id}: its plug was knocked out ${this.how(item)}. Nothing gets any current through it`);
  return null;
}

// ---------------------------------------------------------------------------------------------- geometry

/** Along the ray, the first item of a body: { item, far in m }. */
function firstHit(body, from, o, d) {
  let best = null;
  for (const item of body.items) {
    if (item === from || item.off || item.def.sticker) continue;
    for (const hull of item.hulls) {
      const far = through(hull.planes, o, d);
      if (far !== null && far > 0.001 && far < (best?.far ?? SPLINTER)) best = { item, far };
    }
  }
  return best;
}

/** Where a ray enters a convex shape, m, or null. planes: nx, ny, nz, d with n·x ≤ d inside. */
function through(planes, o, d) {
  let near = 0, far = Infinity;
  for (let i = 0; i < planes.length; i += 4) {
    const n = [planes[i], planes[i + 1], planes[i + 2]];
    const along = dot(n, d), room = planes[i + 3] - dot(n, o);
    if (Math.abs(along) < 1e-9) { if (room < 0) return null; continue; }
    if (along < 0) near = Math.max(near, room / along); else far = Math.min(far, room / along);
    if (near > far) return null;
  }
  return near;
}

// Cheap rejection along one axis in the component's own frame (organs.js, inwards).
// Do the ordinary distance test for everything close, including points near a corner.
function nearOrgan(anatomy, shape) {
  const close = (q, radius) => gapTo(shape, anatomy.own(mul(q, 1000))) < 1000 * radius;
  if (shape[0] !== 'box') return close;
  const { r, t } = anatomy.frame, [, lo, hi] = shape;
  return (q, radius) => {
    const x = r[0] * (1000 * q[0] - t[0]) + r[3] * (1000 * q[1] - t[1]) + r[6] * (1000 * q[2] - t[2]);
    if (lo[0] - x > 1000 * radius || x - hi[0] > 1000 * radius) return false;
    return close(q, radius);
  };
}

// A catch in nearLoop lies at most half + r along the axis and r + 2 mm off it.
// Check that much room around the entire path before walking its segments.
function nearBelt(path, axis, half) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const point of path) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], point[i]);
    hi[i] = Math.max(hi[i], point[i]);
  }
  return (q, r) => {
    for (let i = 0; i < 3; i++) {
      const spare = Math.abs(axis[i]) * (half + r) + r + 0.002 + 1e-9;
      if (q[i] < lo[i] - spare || q[i] > hi[i] + spare) return false;
    }
    return nearLoop(path, axis, q, r, half);
  };
}

function nearLoop(path, axis, q, r, half) {
  for (let i = 0; i < path.length; i++) {
    const a = path[i], b = path[(i + 1) % path.length], ab = sub(b, a);
    const f = clamp(dot(sub(q, a), ab) / Math.max(dot(ab, ab), 1e-12), 0, 1);
    const d = sub(q, addScaled(a, ab, f)), along = dot(d, axis);
    if (Math.abs(along) < half + r && length(addScaled(d, axis, -along)) < r + 0.002) return true;
  }
  return false;
}

const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const sayAgo = (s) => (s < 1.5 ? 'a second ago' : `${Math.round(s)} seconds ago`);
