// How a real fight went, for the reports: what happened, line by line, and where both machines stood at the moments that
// counted, in the words a spar on the bench has for them. This runs in the arena's thread, next to the fight.
import { timeline } from '../sim/bench.js';
import { Pushing } from './pushing.js';
import { listed } from './util.js';

const LINES = 26, PICTURES = 6;
// Both for a fight at 13.6 kg. Between lighter or heavier ones they go with the judge's scale (sim/scale.js), like everything the referee counts
const FELT = 25;           // J, a hit that is worth a line
const SEEN = 40;           // J, one that is worth a picture
const APART = 1;           // s between two pictures

const posesOf = (machine) => machine.links.map((link) => (link.spin ? link.spin.angle : [...link.body.pos, ...link.body.quat]));

export class Story {
  constructor(bout) {
    this.bout = bout;
    this.worth = bout.judge?.scale.J ?? 1;
    this.events = [];
    this.moments = [];
    this.pushing = new Pushing(bout);
    this.shed = [[], []];                                  // what was only for show and came off, by side
    bout.onEvent = (event) => this.heard(event);
    this.shoot(Infinity);                                  // how they started
    if (this.pushing.rotors.some((list) => list.length)) this.between(() => this.pushing.look());
  }

  // Something to look at between two steps of the fight. The tape would be too late: it is written a second and a half at a time
  between(look) {
    const { bout } = this, { step } = bout;
    bout.step = () => { step.call(bout); look(); };
  }

  heard(event) {
    this.pushing.heard(event);
    if (event.e === 'look') {
      if (event.why !== 'loose' && this.shed[event.side] && !this.shed[event.side].includes(event.id)) this.shed[event.side].push(event.id);
      return;
    }
    if (event.e === 'hit' && event.J < FELT * this.worth) return;
    this.events.push(event);
    if (event.e === 'hit' && event.J > SEEN * this.worth && event.by !== null && event.by !== undefined) this.shoot(event.J);
    if (event.e === 'flip') this.shoot(SEEN * this.worth);
  }

  // Of two moments close together the heavier one is kept
  shoot(J) {
    const t = this.bout.time, last = this.moments.at(-1);
    if (last && t - last.t < APART) {
      if (last.J >= J) return;
      this.moments.pop();
    }
    const [mine, theirs] = this.bout.machines.map(posesOf);
    this.moments.push({ t, J, poses: mine, against: theirs });
  }

  // → { lines, missed, shed, frames }: missed is for each side what pushing.js found out, shed what it lost of its looks, and the
  // frames are what filmStrip() in pictures.js draws
  told(names) {
    this.shoot(Infinity);                                  // and how they ended
    const picked = [...this.moments].sort((a, b) => b.J - a.J).slice(0, PICTURES).sort((a, b) => a.t - b.t);
    return { lines: timeline(this.events, names, LINES, this.worth), missed: this.pushing.told(names), shed: this.shed.map((ids) => ids.length && listed(ids, 8)), frames: picked.map(({ J, ...frame }) => frame) };
  }
}
