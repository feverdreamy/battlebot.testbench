// Two machines press against each other, a weapon runs, and nothing happens. Then its builder has to hear why: how long it
// lasted, where the other one stood, and by how many millimetres the weapon went past it. Counted during the fight, told
// in the report, and kept in the numbers of the fight (stats.missed) for the notebook.

import { UNIT } from './world.js';
import { frontOf } from './machine.js';

const TICK = 0.1;                 // s between looks, the referee's
const LOOK = 5;                   // looks between two measurements
const LEAST = 3;                  // s against each other without a blow that are worth a line
const APART = 1;                  // s without contact after which it was not one long embrace
const FAR = 0.4;                  // m, further than this it wasn't near at all
const RUNS = 0.3;                 // of the highest speed it ever had: a weapon that turns slower is not running

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const often = (list) => [...new Set(list)].sort((a, b) => list.filter((x) => x === b).length - list.filter((x) => x === a).length)[0];

export class Missed {
  /** least: J from which on the report calls something a hit */
  constructor({ box, machines, least = 5 }) {
    this.box = box;
    this.least = least;
    this.machines = machines.slice(0, 2);
    this.weapons = this.machines.flatMap((machine, side) => weaponsOf(machine).map((link) => ({ machine, side, link, best: 0, open: null, n: 0 })));
    this.found = this.machines.map(() => []);
  }

  /** 10 times a second. */
  tick(touching) {
    const now = this.box.time;
    for (const w of this.weapons) {
      const runs = this.running(w);
      if (touching && !w.link.loose) {
        w.open ??= { t: now, ran: 0, mm: [], way: [], angle: [] };
        w.open.last = now;
        if (!runs) continue;
        w.open.ran += TICK;
        if (w.n++ % LOOK === 0) this.look(w);
      } else if (w.open && now - w.open.last > APART) this.close(w);
    }
  }

  /** A blow that counts ends the time without one. */
  hit({ by, on, J, with: tool }) {
    if (!(by === 0 || by === 1) || on !== 1 - by || !(J >= this.least)) return;
    const link = this.machines[by].items.find((i) => i.id === tool)?.link;
    for (const w of this.weapons) if (w.side === by && (!link || w.link === link)) this.close(w);
  }

  running(w) {
    const { machine, link } = w, { index } = link;
    if (link.type === 'spin') {
      const rate = Math.abs(machine.w[index]);
      w.best = Math.max(w.best, rate);
      return rate > 20 && rate > RUNS * w.best;
    }
    const moved = Math.abs(machine.q[index] - (w.was ?? machine.q[index]));                // an arm or a ram: it has to have been let off
    w.was = machine.q[index];
    if (moved > (link.type === 'slide' ? 0.002 : 0.05)) w.fired = this.box.time;
    return this.box.time - (w.fired ?? -9) < 1.5;
  }

  look(w) {
    const { machine, link, open } = w;
    const other = this.machines[1 - w.side];
    const [a, b] = [machine.frame.com, other.frame.com];
    const to = Math.atan2(b[1] - a[1], b[0] - a[0]) - machine.heading();
    const front = frontOf({ up: machine.up(), front: machine.robot.design?.driver?.front });
    open.angle.push((((to * 180 / Math.PI - front + 180) % 360) + 360) % 360 - 180);
    const near = this.nearest(collidersOf(link), other, link.body);
    if (!near) return;
    open.mm.push(Math.max(0, near.distance / UNIT * 1000));
    const [dx, dy, dz] = ['x', 'y', 'z'].map((k) => near.point2[k] - near.point1[k]);
    open.way.push(Math.abs(dz) > Math.hypot(dx, dy) ? (dz < 0 ? 'over' : 'under') : 'past');
  }

  nearest(mine, other, own) {
    const { shelf } = this.box;
    let best = null;
    for (const body of other.bodies) {
      if (body.loose) continue;
      if (body.shelved.size) shelf.fetch(body, own, FAR);               // what lies on the shelf the engine does not know
      for (let i = 0; i < body.rb.numColliders(); i++) {
        for (const c of mine) {
          const found = c.contactCollider(body.rb.collider(i), best ? best.distance : FAR * UNIT);
          if (found && (!best || found.distance < best.distance)) best = found;
          if (best?.distance <= 0) return best;
        }
      }
    }
    return best;
  }

  close(w) {
    const { open } = w;
    w.open = null;
    if (!open || open.ran < LEAST || !open.mm.length) return;
    this.found[w.side].push({
      link: w.link.id, t: Number(open.t.toFixed(1)), s: Number(open.ran.toFixed(1)), mm: Math.round(middle(open.mm)), way: often(open.way), angle: 5 * Math.round(middle(open.angle) / 5),
    });
  }

  /** The two longest of a side, in the order in which they happened. */
  of(side) {
    for (const w of this.weapons) if (w.side === side) this.close(w);
    return [...this.found[side]].sort((a, b) => b.s - a.s).slice(0, 2).sort((a, b) => a.t - b.t);
  }
}

function weaponsOf(machine) {
  const moves = new Set(Object.values(machine.robot.design?.driver?.moves ?? {}).flatMap((m) => Object.keys(m ?? {})));
  const { drives = [] } = machine.robot, passesOn = new Set(drives.filter((d) => d.from === null && !['spring', 'latch'].includes(d.type)).map((d) => d.fromLink));
  return machine.links.filter((link) => {
    const ways = drives.filter((d) => d.to === link.index);
    if (!ways.length || moves.has(link.id) || machine.wheels.some((w) => w.link === link)) return false;
    if (link.type === 'spin' && passesOn.has(link.index)) return false;           // a flywheel or a shaft inside: what it turns is the weapon
    if (link.type === 'spin') return (link.def.sweep?.slabs ?? []).some((s) => s.teeth > 0);
    if (machine.robot.design?.mech) return false;                 // a hip that walks is no weapon that ran. What its hands missed the pilot hears from sim/drive/watch.js
    return ways.some((d) => ['ram', 'spring', 'latch', 'servo', 'winch', 'clutch'].includes(d.type));
  });
}

// The space the teeth sweep, or what an arm is made of.
function collidersOf(link) {
  const spin = link.spin ?? link.rotor;
  const zones = (spin?.zones ?? []).map((z) => z.collider).filter(Boolean);
  const list = zones.length ? zones : link.items.flatMap((i) => (i.off ? [] : i.colliders));
  return list.filter((c) => c.isValid());
}

/** "From 0:31 on they stood against each other for 12 s and disc hit nothing. …" where: how to say a time */
export function missedLine({ link, t, s, mm, way, angle }, clock) {
  const side = Math.abs(angle) < 10 ? 'straight in front of you' : Math.abs(angle) > 170 ? 'right behind you' : `${Math.abs(angle)}° to the ${angle > 0 ? 'left' : 'right'} of your front`;
  const by = mm < 1 ? 'it was within reach, but nothing of the weapon caught on it'
    : way === 'past' ? `the weapon missed it by ${mm} mm` : `the weapon passed ${mm} mm ${way} it`;
  return `From ${clock(t)} on you were against each other for ${s.toFixed(0)} s while ${link} ran, and it hit nothing: they stood ${side}, and ${by}.`;
}
