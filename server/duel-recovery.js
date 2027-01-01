// Rollback stays in the worker. No fight state, plans or pilot code go to
// spectators. Only the time and reason for the cut belong on the tape.
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { checkpoint, designsOf } from '../sim/checkpoint.js';
import { Brain } from '../sim/drive/brain.js';

const EVERY = 2;                                         // seconds of fight between saves
const LIMIT = 64 * 1024 * 1024;                         // compressed pilot inputs per seat

// QuickJS promises and captured variables can't be structured-cloned. Replay
// only the inputs already handed to that sandbox. This needs no physics steps,
// no requests to the agents and no second pilot running during normal play.
// A new stretch can still use globals from earlier ones, so keep those too.
class Inputs {
  constructor(seat) {
    this.seat = seat;
    this.blocks = []; this.next = []; this.bytes = 0;
    this.record = (item) => this.next.push(item);
    seat.brain.record = this.record;
  }

  save() {
    if (this.next.length) {
      const block = deflateRawSync(JSON.stringify(this.next), { level: 1 });
      this.bytes += block.length;
      if (this.bytes > LIMIT) throw new Error('Too much to remember of this pilot.');
      this.blocks.push(block);
      this.next = [];
    }
    const { error, busy, reflexes } = this.seat.brain;
    this.expected = { error, busy, reflexes };
  }

  async restore(breathe) {
    this.next = [];
    const { seat, expected } = this, brain = new Brain(seat.language);
    try {
      for (const block of this.blocks) {
        for (const item of JSON.parse(inflateRawSync(block).toString())) {
          if (item === null) brain.stop();
          else if (typeof item === 'string') brain.tick(item);
          else brain.run(item[0], item[1], { keep: item[2] });
        }
        await breathe();
      }
      if (Object.keys(expected).some((k) => brain[k] !== expected[k])) throw new Error('The pilot did not reach the same point.');
    } catch (error) { brain.dispose(); throw error; }
    seat.brain.dispose();
    seat.brain = brain;
    brain.record = this.record;
  }

  stop() { this.seat.brain.record = null; this.blocks = []; this.next = []; }
}

// Only the link identified by the watch is let go. A frame, an anonymous
// fault or bad debris never justifies taking a part from either machine.
export function leaveOut(bout, { side, link: id }) {
  const machine = bout.machines[side], link = machine?.links.find((l) => l.id === id);
  if (!link?.parent || link.loose) return;
  const before = bout.damage.hurtOf(machine), judged = bout.judge.sides[side];
  const { train } = bout.power[side] ?? {};
  if (train) train.setFree(link.index);
  for (const pin of machine.pins) {
    if (pin.a === link || pin.b === link) bout.box.world.removeImpulseJoint(pin.joint, true);
  }
  machine.pins = machine.pins.filter((pin) => pin.a !== link && pin.b !== link);
  bout.damage.releaseLink(machine, link);
  if (!link.loose) throw new Error('The link could not be let go.');
  const lost = Math.max(0, bout.damage.hurtOf(machine) - before);
  judged.excused = (judged.excused ?? 0) + lost;
  bout.judge.note(side, { what: 'recovery', link: id });
}

export class Recovery {
  constructor(fight) {
    this.fight = fight;
    this.pilots = fight.seats.map((seat) => new Inputs(seat));
    this.ready = null;
    this.next = 0;
    this.pastFault = -Infinity;
  }

  save(start = false) {
    const { fight, pilots } = this, { bout } = fight;
    if (this.disabled || bout.watch.broken || bout.judge.over) return;
    if (!start && bout.time < this.next - 1e-6) return;
    this.ready?.discard();
    this.ready = null;
    try {
      for (const pilot of pilots) pilot.save();
      if (!fight.quiet() || start) {
        this.designs ??= designsOf(bout);
        this.ready = checkpoint(fight, this.designs);
      }
      this.next = bout.time + EVERY;
    } catch (error) {
      // A checkpoint must never stop a healthy fight. The existing retry
      // path remains available if the watch subsequently finds a problem.
      console.error('Could not keep the fight', error);
      this.close();
    }
  }

  // If an earlier round is being rebuilt, make the same trip through Rapier's
  // serializer at the same tick. A fresh solver can round contacts differently.
  replay(cut) {
    this.save(true);
    const { ready } = this;
    this.ready = null;
    ready?.restore();
    leaveOut(this.fight.bout, cut);
  }

  async resume(announce, breathe) {
    const { ready, fight, pilots } = this, { bout, past } = fight;
    const fault = bout.watch.broken;
    // One attempt at a time. A repeated fault at the same point, even if
    // another checkpoint has just fallen due, goes to the usual round retry.
    if (!ready || !fault || fault.t <= this.pastFault + 1e-6) return false;
    this.ready = null;
    this.pastFault = fault.t;
    const { t: to, first, events } = ready;
    const cut = { to, first, keptEvents: events, ...fault };
    announce(cut);
    try {
      ready.restore();
      for (const pilot of pilots) await pilot.restore(breathe);
      leaveOut(bout, fault);
      (past.at(-1).cuts ??= []).push(cut);
      return true;
    } catch (error) {
      console.error('Could not go on from the last good moment', error);
      bout.watch.broken = fault;
      return false;
    }
  }

  close() {
    this.ready?.discard();
    this.ready = null; this.disabled = true;
    for (const pilot of this.pilots) pilot.stop();
  }
}
