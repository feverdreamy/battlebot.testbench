// What a driver knows of the other machine: what a practised person sees and hears from behind the glass.
//
// It is what the other one did 0.2 s ago, carried on in a straight line at the speed and the rate of turn it had then, and a
// little beside the truth. While it drives straight that hardly matters; when it swerves, it is not where one thinks. One's own
// machine (`me`) is not behind the glass. A camera on board sees sooner, but only what is in front of it (eyes.js).
//
//   glass.see(t, seen)   seen: what publicPart() in index.js gives, as it is now → the same shape, as it looks from here
//   glass.reach(now)     how far it reaches out towards us, now → how far it did then: an arm that swings out is seen late too. After see()

import { clamp, makeRandom } from './world.js';

const MEMORY = 0.4;                // s: how slowly the guesses drift
const MOST = 2.5;                  // standard deviations a guess is off at most
const PACE = 0.05;                 // share by which speeds are guessed wrong
const BY_EAR = 0.1;                // the same for rotors, which one hears
const ARM = 5, SLIDE = 5;          // deg and mm for arms and slides

export class Glass {
  /** late: s. off: m, turn: deg, one standard deviation each. size: how much bigger the machines are than a 13.6 kg one, in length. */
  constructor(seed, side, { late = 0.2, off = 0.03, turn = 5, size = 1 } = {}) {
    Object.assign(this, { late, off: off * size, turn });
    this.random = makeRandom(seed * 6007 + side * 90001 + 29);
    this.past = [];
    this.reaches = [];
    this.guesses = new Map();
    this.last = null;
  }

  see(t, seen) {
    const { past, late } = this;
    past.push({ t, seen });
    while (past.length > 1 && past[1].t <= t - late + 1e-6) past.shift();
    const { t: then, seen: old } = past[0];
    const gone = Math.min(t - then, late);
    this.drift = this.last === null ? 0 : Math.exp(-Math.max(0, t - this.last) / MEMORY);
    this.last = t;
    const pace = 1 + PACE * this.guess('pace');
    return {
      ...old,
      x: old.x + old.vx * gone + this.off * this.guess('x'), y: old.y + old.vy * gone + this.off * this.guess('y'),
      vx: old.vx * pace, vy: old.vy * pace, speed: old.speed * pace,
      heading: wrap(old.heading + old.spin * gone + this.turn * this.guess('heading')),
      spin: old.spin * (1 + PACE * this.guess('spin')),
      hurt: Math.round(old.hurt * 10) / 10,
      links: this.linksOf(old.links),
    };
  }

  reach(now) {
    const { reaches, late, last } = this;
    reaches.push({ t: last, now });
    while (reaches.length > 1 && reaches[1].t <= last - late + 1e-6) reaches.shift();
    return reaches[0].now;
  }

  linksOf(links) {
    const out = {};
    for (const [id, link] of Object.entries(links ?? {})) {
      const turns = Math.abs(link.rpm) > 60;
      out[id] = {
        ...link, rpm: link.rpm * (1 + BY_EAR * this.guess(`rpm ${id}`)),
        angle: link.angle + (turns || link.angle ? ARM * this.guess(`arm ${id}`) : 0), pos: link.pos ? link.pos + SLIDE * this.guess(`arm ${id}`) : 0,
      };
    }
    return out;
  }

  // One slowly wandering number for each thing that is guessed at, with a standard deviation of 1.
  guess(what) {
    const { drift, random, guesses } = this;
    const known = guesses.get(what);
    if (known?.t === this.last) return known.value;
    const fresh = (random() + random() + random() + random() - 2) * Math.sqrt(3);
    const value = clamp(known ? known.value * drift + fresh * Math.sqrt(1 - drift * drift) : fresh, -MOST, MOST);
    guesses.set(what, { t: this.last, value });
    return value;
  }
}

const wrap = (deg) => ((deg + 180) % 360 + 360) % 360 - 180;
