// What becomes of looks in a fight. They touch nothing and push nobody, so the engine never hears of them: this file only listens
// to what
// happens to the machines and decides what falls off, what hangs by a thread, what burns, and what a lamp or a face does about it.
// It costs a few comparisons for every blow and nothing in between. Nothing here changes the fight, and senses never see a look.
//
//   const wardrobe = new Wardrobe(bout)          one for a fight, null inside when nobody is dressed
//   wardrobe.hear(event)                         every event of the tape, before it is written
//   wardrobe.tick(gauges)                        ten times a second
//   wardrobe.show(side, id, value)               what a program said: show('eyes', 'angry')
//   wardrobe.over(verdict)
// It writes two kinds of events:
//   look { side, id, why: 'knocked' | 'torn' | 'loose' | 'burnt', v: [m/s] }     off, or hanging ('loose')
//   show { side, id, value }                                                     value null: as it was before

import { makeRandom } from './world.js';

const { hypot, max } = Math;
const BLOW = 0.004;          // s: how long a hard blow lasts, for how hard it shakes what is glued on
const REACH = 38;            // mm round the place of a blow in which something is struck itself
const CLIPS = 260;           // mm of a tube or a mane that one blow gets hold of. The rest of it holds on and is torn off with it
const BACK = { hit: 1.4, hurt: 2.2, flip: 1.6 };        // s until a face looks as it did before
const TALK = 6;              // times a second a program may switch one look
const SOFT = new Set(['vinyl', 'paint', 'chalk']);

export class Wardrobe {
  constructor(bout) {
    this.bout = bout;
    this.random = makeRandom(4711);              // its own dice: with the fight's, a hat would change who wins
    this.sides = bout.machines.map((machine) => {
      const worn = (machine.robot.looks ?? []).map(
        (look) => (
          { look, id: look.id, of: look.of, off: false, loose: false, until: 0, talk: [], grip: 0.75 + 0.5 * this.random() }
        )
      );
      return { machine, worn, most: 0, state: {} };
    });
    this.dressed = this.sides.some((s) => s.worn.length);
    this.begun = false;
  }

  get time() { return this.bout.time; }
  emit(e) { this.bout.event({ t: this.time, ...e }); }

  // ---- what happens to the machine

  hear(e) {
    if (!this.dressed) return;
    if (e.e === 'hit') this.blow(e);
    else if (e.e === 'fire') this.fire(e);
    else if (e.e === 'flip') this.react(this.sides[e.side], 'flip');
    else if (e.e === 'off' && !e.body) this.cutUp(e);
  }

  blow({ on, item, at, dir, J, Ns }) {
    const side = this.sides[on];
    if (!side?.worn.length) return;
    this.react(side, J > 60 ? 'hurt' : 'hit');
    const kick = (Ns ?? 0) / max(0.1, side.machine.robot.mass);             // m/s it gave the whole machine
    const push = (dir ?? [0, 0, 1]).map((x) => x * Math.min(7, 1 + 0.25 * Math.sqrt(J)));
    for (const one of side.worn) {
      if (one.off || !Number.isFinite(one.look.hold ?? Infinity) || SOFT.has(one.look.fix)) continue;
      const { look } = one, line = look.path, near = at ? this.distance(side, look, at) : Infinity,
        room = REACH + (line ? 0 : 0.4 * (look.size || 40));
      // struck itself, all of the blow goes through its few screws; otherwise it only has to keep up with what it sits on
      const struck = look.item === item && near < room,
        force = struck ? (J / 0.012) * (1 - 0.6 * (near / room)) : (look.kg * kick) / BLOW;
      const part = struck && line ? Math.min(1, 0.2 + CLIPS / line.long) : 1;
      const hold = look.hold * one.grip * part;                              // no two are glued on equally well
      if (force > hold * (one.loose ? 0.6 : 1)) this.lose(side, one, struck ? 'knocked' : 'torn', push);
      else if (force > hold * 0.6 && !one.loose) { one.loose = true; this.emit({ e: 'look', side: on, id: one.id, why: 'loose' }); }
    }
  }

  distance({ machine }, look, at) {
    const body = machine.links[look.link]?.body ?? machine.frame;
    let least = Infinity;
    for (const q of look.path?.p ?? [look.at]) {
      const p = body.toWorld(q.map((x) => x / 1000));
      least = Math.min(least, 1000 * hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]));
    }
    return least;
  }

  lose(side, one, why, push = [0, 0, 1]) {
    one.off = true;
    const wild = () => (this.random() - 0.5) * 1.6;
    const v = [push[0] + wild(), push[1] + wild(), Math.abs(push[2]) + 1 + wild()].map((x) => Number(x.toFixed(2)));
    this.emit({ e: 'look', side: side.machine.side, id: one.id, why, v });
  }

  fire({ side: k, item }) {
    const side = this.sides[k];
    if (!side) return;
    this.react(side, 'fire');
    for (const one of side.worn) if (!one.off && one.look.item === item && !SOFT.has(one.look.fix)) one.burns = this.time + 2.5;
  }

  cutUp({ side: k, items }) {
    const side = this.sides[k];
    for (const one of side?.worn ?? []) if (!one.off && items.includes(one.look.item)) this.lose(side, one, 'torn');
  }

  // ---- what lamps and faces do about it

  react(side, when, on = true) {
    if (!side) return;
    for (const one of side.worn) {
      const word = one.look.when?.[when];
      if (word === undefined || one.off || one.look.n > 0) continue;           // twins share one id and are told once
      if (!on) { this.say(side, one, null); continue; }
      if (this.say(side, one, word) && BACK[when]) one.until = this.time + BACK[when];
    }
  }

  say(side, one, value) {
    if (one.now === value) return false;
    one.now = value;
    this.emit({ e: 'show', side: side.machine.side, id: one.of, value });
    return true;
  }

  // Says what lasts only when it begins and when it ends
  lasting(side, name, is) {
    if (!!side.state[name] === is) return;
    side.state[name] = is;
    this.react(side, name, is);
  }

  tick(gauges) {
    if (!this.dressed) return;
    if (!this.begun) { this.begun = true; for (const s of this.sides) this.react(s, 'start'); }
    this.sides.forEach((side, k) => {
      if (!side.worn.length) return;
      const g = gauges[k] ?? {};
      side.most = max(side.most, g.volts ?? 0);
      this.lasting(side, 'spin', this.spinning(side));
      this.lasting(side, 'low', (g.charge ?? 1) < 0.25 || (side.most > 0 && g.volts > 0.5 && g.volts < side.most * 0.72));
      this.lasting(side, 'dead', side.most > 1 && (g.volts ?? 0) < 1);
      for (const one of side.worn) {
        if (one.until && this.time > one.until) { one.until = 0; this.say(side, one, null); }
        if (one.burns && this.time > one.burns && !one.off) this.lose(side, one, 'burnt', [0, 0, 0.3]);
      }
    });
  }

  spinning({ machine }) {
    return machine.links.some((l) => l.spin && !l.wheel && Math.abs(l.spin.w ?? l.spin.rate ?? 0) > 60);
  }

  show(k, id, value) {
    const side = this.sides[k],
      word = typeof value === 'number' ? Number(value.toFixed(3)) : value === null || value === undefined ? null
        : String(value).slice(0, 24);
    for (const one of side?.worn ?? []) {
      if ((one.of !== id && one.id !== id) || one.off || one.look.n > 0) continue;
      one.talk = one.talk.filter((t) => this.time - t < 1);
      if (one.now === word || one.talk.length >= TALK) return;
      one.talk.push(this.time); one.until = 0; this.say(side, one, word);
      return;
    }
  }

  over({ winner }) {
    if (!this.dressed || winner === null || winner === undefined) return;
    this.sides.forEach((side, k) => this.react(side, k === winner ? 'win' : 'lose'));
  }
}
