// The room itself: lamps, air, rain on the roof. All of it is there to be missed when it stops, not to be noticed.
import { Crackle, Filter, Pink, Shell, Wander, Wheel, clamp } from '../dsp.js';
import { MAINS, Run } from './run.js';

/** Work lamps: the choke in each hums at twice the mains. A few of them, none quite in step */
export class Lamps extends Run {
  static start = { many: 6 };
  static rise = 2;
  static fall = 1.5;

  make(p) {
    const { sr, r } = this;
    this.wheels =
      Array.from({ length: 3 },
        () => new Wheel(sr, r, [[2, 1], [4, 0.42], [6, 0.3], [8, 0.12], [12, 0.1], [16, 0.05], [24, 0.03]], { top: 60, uneven: 0 }));
    this.sway = this.wheels.map(() => new Wander(sr, r, 0.3, 1, 0.11));
    this.warm = new Filter(sr, 700, 0.7);
    this.g = Math.sqrt(p.many / 6);
  }

  run(out, n) {
    const g = this.sway.map((s) => s.run(n) * 0.4 * this.g);
    for (let k = 0; k < n; k++) {
      let x = 0; for (let j = 0; j < 3; j++) x += this.wheels[j].run(MAINS * (1 + 0.0004 * j)) * g[j]; out[k] = this.warm.low(x);
    }
  }
}

/** The air of a room: ventilation, the town outside. size 0..1: a store cupboard .. a hall for ships; wind 0..1 */
export class Air extends Run {
  static start = { size: 0.4, wind: 0, fan: 0.5 };
  static glide = { size: 1, wind: 2, fan: 2 };
  static rise = 2;
  static fall = 1.5;

  make() {
    const { sr, r } = this;
    this.pink = new Pink(r);
    this.low = new Filter(sr, 200, 0.5);
    this.duct = new Filter(sr, 130, 1.4);
    this.gust = new Wander(sr, r, 0.55, 1, 0.13);
    this.howl = new Filter(sr, 330, 5);
    this.pitch = new Wander(sr, r, 260, 470, 0.21);
    this.force = new Wander(sr, r, 0, 1, 0.27);
    this.blade = new Wheel(sr, r, [[1, 0.2], [5, 1], [10, 0.3]], { top: 20, uneven: 0.03 });
  }

  run(out, n) {
    const { now: p } = this, g = this.gust.run(n), f = this.force.run(n) ** 2 * p.wind;
    this.low.set(420 - 250 * p.size);
    this.howl.set(this.pitch.run(n));
    for (let k = 0; k < n; k++) {
      const x = this.pink.run();
      out[k] = (this.low.low(x) * 0.85 + this.duct.band(x) * 0.5 * p.fan) * g + this.howl.band(x) * 0.5 * f
        + this.blade.run(9.2) * 0.012 * p.fan;
    }
  }
}

/** Rain on a steel roof, heard from below. hard 0..1. It comes and goes over half a minute */
export class Rain extends Run {
  static start = { hard: 0.4, roof: 1 };
  static glide = { hard: 6 };
  static rise = 7;
  static fall = 9;

  make() {
    const { sr, r } = this;
    this.sheet =
      new Shell(sr,
        [[r.vary(310, 0.1), 0.05, 0.9], [r.vary(560, 0.1), 0.04, 1], [r.vary(980, 0.1), 0.03, 0.8], [r.vary(1700, 0.1), 0.02, 0.5]]);
    this.drops = new Crackle(sr, r, { lo: 420, hi: 2600, last: 0.022, spread: 3 });
    this.near = new Crackle(sr, r, { lo: 1200, hi: 5200, last: 0.006, spread: 5 });
    this.pink = new Pink(r);
    this.soft = new Filter(sr, 2600, 0.6);
    this.gust = new Wander(sr, r, 0.6, 1, 0.3);
  }

  run(out, n) {
    const { r, now: p } = this, g = (0.2 + 0.8 * clamp(p.hard)) * this.gust.run(n);
    for (let k = 0; k < n; k++) {
      const x = this.pink.run();
      out[k] = (this.sheet.run((r() * 2 - 1) * 0.5) * 0.22 * p.roof + this.soft.low(x) * 0.3) * g + this.drops.run(170 * g, 0.4) * 0.7
        + this.near.run(60 * g, 0.25);
    }
  }
}
