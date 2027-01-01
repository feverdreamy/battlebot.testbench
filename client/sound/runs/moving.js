// Things that roll, crawl and carry: castors, tracks, tyres, chain hoists, gantries, the big steel hands, the walls on their winches.
import { Crackle, Filter, Shell, Wander, Wheel, clamp } from '../dsp.js';
import { MAINS, Run } from './run.js';

/**
 * Small wheels on a floor. v: m/s, load: kg on them, kind 'castor'|'rubber'|'steel', seam: metres between the joints of the floor (0: none)
 */
export class Roll extends Run {
  static start = { v: 0, load: 10, kind: 'castor', seam: 2.4, wheel: 0.05 };
  static glide = { v: 0.08 };
  static rise = 0.03;
  static fall = 0.08;

  make(p) {
    const { sr, r } = this, soft = p.kind === 'rubber', steel = p.kind === 'steel';
    this.low = new Filter(sr, 260, 0.7); this.high = new Filter(sr, 1100, 0.7); this.soft = soft; this.steel = steel;
    this.frame =
      new Shell(sr,
        steel ? [[210, 0.09, 1], [480, 0.08, 0.9], [1130, 0.06, 0.7], [2400, 0.04, 0.4]]
          : [[140, 0.04, 1], [330, 0.03, 0.8], [780, 0.016, 0.5], [1750, 0.01, 0.35]]);
    this.turn = r();
    this.gone = 0;
    this.back = -1;
    this.grit = new Crackle(sr, r, { lo: 1200, hi: 5000, last: 0.0025, spread: 5 });
    this.shake = new Wander(sr, r, 0.3, 1, 13);
    this.bump = 0;
  }

  run(out, n) {
    const { r, now: p, sr, soft } = this;
    let [v, dv] = this.line('v', n);
    const speed = Math.abs(p.v), size = clamp((p.load / 20) ** 0.3, 0.5, 4), shake = this.shake.run(n);
    this.low.set((110 + 130 * speed) / size ** 0.4); this.high.set((500 + 900 * speed) / size ** 0.3);
    for (let k = 0; k < n; k++) {
      const s = Math.abs(v), w = r() * 2 - 1;
      this.turn += s / (Math.PI * p.wheel) / sr;
      let hit = 0;
      if (this.turn >= 1) { this.turn -= 1; hit = soft ? 0 : 0.5 * r(); }
      if (p.seam) {
        this.gone += s / sr;
        if (this.gone > p.seam) {
          this.gone -= p.seam * r.between(0.97, 1); hit += 5; this.back = Math.round((0.32 / Math.max(0.1, s)) * sr);
        }
        if (this.back >= 0 && this.back-- === 0) hit += 3.6;
      }
      const g = Math.min(1, s * 1.1);
      out[k] = (this.low.low(w) * 1.0 * size ** 0.4 + this.high.band(w) * (soft ? 0.05 : 0.2) * shake) * g
        + this.frame.run((hit * (soft ? 0.5 : 1) + w * (soft ? 0.02 : 0.15) * shake) * g) * 0.5 + this.grit.run((soft ? 16 : 30) * g, 0.4);
      v += dv;
    }
  }
}

/**
 * A motor that places something exactly: small servos, robot joints, the gantry of the big hands. speed -1..1, load 0..1, mass kg it moves
 */
export class Servo extends Run {
  static start = { move: 0, load: 0.3, mass: 1, share: 1 };
  static glide = { move: 0.05 };
  static rise = 0.02;
  static fall = 0.1;

  make(p) {
    const { sr, r } = this, big = clamp(Math.log10(Math.max(0.05, p.mass)) / 3.3, -0.4, 1); this.big = Math.max(0, big);
    this.top = 210 * 2 ** (-1.5 * big);                          // turns a second of its motor at full speed
    this.motor = new Wheel(sr, r, [[1, 0.35], [2, 0.5], [6, 0.6], [12, 0.25], [3, 0.2]], { top: 300, uneven: 0.05 });
    this.gear = new Wheel(sr, r, [[1, 0.2], [17, 0.7], [34, 0.3], [51, 0.1]], { top: 60, uneven: 0.2 });
    const f = 1 / (1 + 1.6 * this.big);
    this.box = new Shell(sr, [[380 * f, 0.03, 0.8], [900 * f, 0.02, 1], [2100 * f, 0.012, 0.5]], 'tones');
    this.rumble = new Filter(sr, 130, 0.8);
    this.brake = new Shell(sr, [[190 * f, 0.07, 1], [520 * f, 0.05, 0.8], [1400 * f, 0.03, 0.5]]);
    this.still = true;
  }

  run(out, n) {
    const { r, now: p } = this; let [m, dm] = this.line('move', n); const v = Math.abs(p.move); let clunk = 0;
    if (!this.still && v < 0.02 && Math.abs(this.want.move) < 0.02) {
      this.still = true; clunk = 5 + 5 * this.big;
    } else if (v > 0.06) this.still = false;
    for (let k = 0; k < n; k++) {
      const s = Math.abs(m), w = r() * 2 - 1, g = Math.min(1, s * 5) * (0.35 + 0.35 * s + 0.4 * p.load),
        a = this.motor.run(this.top * (0.08 + 0.92 * s)), b = this.gear.run(this.top * 0.16 * s);
      out[k] = (this.box.run(a * 0.3 + b * 0.35 + w * 0.05) + a * 0.05) * g + this.rumble.low(w) * 1.5 * this.big * g
        + this.brake.run(clunk * (1 + 0.5 * w)) * 0.6;
      out[k] *= p.share ?? 1;
      clunk = 0;
      m += dm;
    }
  }
}

/**
 * Chain over a wheel with a motor behind it: hoist, the walls going down. v: m/s of chain, load 0..1, mass: kg that hang on it, grind 0..1:
 * steel on concrete
 */
export class Winch extends Run {
  static start = { v: 0, load: 0.6, mass: 200, link: 0.05, grind: 0 };
  static glide = { v: 0.16, grind: 0.12 };
  static rise = 0.03;
  static fall = 0.2;

  make(p) {
    const { sr, r } = this, big = clamp((p.mass / 200) ** 0.17, 0.6, 2.4);
    this.motor = new Wheel(sr, r, [[2, 0.4], [4, 1], [6, 0.3], [8, 0.3], [12, 0.14], [22, 0.3], [44, 0.12]], { top: 40, uneven: 0.08 });
    this.gear = new Wheel(sr, r, [[1, 0.5], [2, 0.3], [23, 1], [46, 0.4], [69, 0.15]], { top: 14, uneven: 0.3 });
    this.box = new Shell(sr, [[180 / big, 0.05, 1], [430 / big, 0.04, 0.9], [1050 / big, 0.02, 0.6]], 'tones');
    this.links =
      new Shell(sr,
        [[r.vary(980, 0.1) / big, 0.035, 0.7], [r.vary(2050, 0.1) / big, 0.045, 1], [r.vary(3300, 0.1) / big, 0.04, 0.9],
          [r.vary(5100, 0.1) / big, 0.03, 0.6]]);
    this.wall = new Shell(sr, [[38, 0.2, 0.5], [61, 0.2, 0.8], [93, 0.16, 1], [143, 0.12, 0.9], [240, 0.08, 0.7], [390, 0.05, 0.5]]);
    this.rub = new Shell(sr, [[340, 0.03, 0.8], [610, 0.03, 0.9], [1020, 0.024, 0.7], [1730, 0.016, 0.45]]);
    this.at = r();
    this.side = 1;
    this.scrape = new Wander(sr, r, 0.15, 1, 7);
    this.groan = new Wander(sr, r, 0, 1, 1.3);
    this.stick = 0;
    this.low = new Filter(sr, 70, 0.8);
    this.big = big;
  }

  run(out, n) {
    const { r, now: p, sr } = this;
    let [v, dv] = this.line('v', n), [grind, dg] = this.line('grind', n);
    const rough = this.scrape.run(n), groan = Math.max(0, this.groan.run(n) - 0.62) * 2.6;
    for (let k = 0; k < n; k++) {
      const s = Math.abs(v), w = r() * 2 - 1, drive = clamp(s * 6); this.at += s / p.link / sr; let hit = 0;
      if (this.at >= 1) { this.at -= 1; this.side = -this.side; hit = r.between(0.5, 1.3) * (this.side > 0 ? 1 : 0.7) * 4; }
      const m = this.motor.run((MAINS / 2) * (0.5 + 0.5 * drive)), g = this.gear.run(s * 26);
      let y = (this.box.run(m * 0.3 + g * 0.45) + m * 0.05) * drive * (0.5 + 0.5 * p.load) * 0.8
        + this.links.run(hit + w * 0.05 * drive) * 0.42;
      if (grind > 0.003) {                                       // sticks, lets go, sticks: that is what a heavy door sounds like
        this.stick += (38 + 60 * s) * (0.7 + 0.6 * r()) / sr;
        let slip = 0;
        if (this.stick >= 1) { this.stick -= 1; slip = r.between(0.4, 1.4) * 5; }
        y += (this.wall.run(this.low.low(w) * 0.5 + slip * 0.5 + w * 0.3) * 0.5 + this.rub.run(w * rough * 0.6 + slip * groan) * 0.8)
          * grind * clamp(s * 5) * this.big ** 0.5;
      }
      out[k] = y; v += dv; grind += dg;
    }
  }
}

/** Tracks. v: m/s, mass: kg of the machine, pitch: metres from link to link, pads 'steel'|'rubber', dry 0..1: how much the pins squeal */
export class Tracks extends Run {
  static start = { v: 0, mass: 1500, pitch: 0.12, pads: 'steel', dry: 0.35, turn: 0, on_: 'concrete' };
  static glide = { v: 0.12, turn: 0.1 };
  static rise = 0.03;
  static fall = 0.12;

  make(p) {
    const { sr, r } = this, big = clamp((p.mass / 1500) ** 0.22, 0.28, 1.8), rubber = p.pads === 'rubber';
    this.big = big;
    this.rubber = rubber;
    this.shoe =
      new Shell(sr,
        rubber ? [[120 / big, 0.03, 1], [260 / big, 0.02, 0.6]]
          : [[210 / big, 0.09, 0.9], [470 / big, 0.1, 1], [890 / big, 0.09, 0.9], [1620 / big, 0.07, 0.7], [2700 / big, 0.05, 0.5],
            [4300 / big, 0.03, 0.3]]);
    this.hull = new Shell(sr, [[46 / big, 0.16, 1], [83 / big, 0.14, 1], [139 / big, 0.1, 0.7]]);
    this.ground = new Filter(sr, 900, 0.6);
    this.crush = new Crackle(sr, r, { lo: 600, hi: 4200, last: 0.004, spread: 4 });
    this.low = new Filter(sr, 60, 0.8);
    this.at = [r(), r()];
    this.pin = [0, 0];
    this.f = [r.between(620, 900) / big ** 0.5, r.between(900, 1300) / big ** 0.5];
    this.dryness = new Wander(sr, r, 0, 1, 1.9);
  }

  run(out, n) {
    const { r, now: p, sr, rubber } = this;
    let [v, dv] = this.line('v', n);
    const dry = p.dry * Math.max(0, this.dryness.run(n) - 0.35) * 1.5, turn = p.turn;
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1; let hit = 0, squeal = 0; const s0 = Math.abs(v);
      for (let side = 0; side < 2; side++) {                     // two tracks, never quite in step
        const s = Math.abs(v + (side ? turn : -turn)); this.at[side] += s / p.pitch / sr;
        if (this.at[side] >= 1) { this.at[side] -= 1; hit += r.between(0.5, 1.2) * 5 * Math.min(1, 0.3 + s); }
        if (!rubber && dry > 0.01) {
          this.pin[side] += (this.f[side] * (0.94 + 0.06 * Math.sin(6.283 * this.at[side]))) / sr;
          if (this.pin[side] > 1) this.pin[side] -= 1;
          squeal += (this.pin[side] < 0.24 ? 1 : -0.3) * (1 - this.at[side]) ** 2 * Math.min(1, s * 2);
        }
      }
      const g = Math.min(1, Math.max(s0, Math.abs(turn)) * 1.2);
      out[k] = this.shoe.run(hit * (1 + 0.6 * w) + squeal * dry * 0.6) * 0.5 + this.hull.run(hit * 0.55 + this.low.low(w) * 2.2 * g) * 0.8
        + this.ground.band(w) * 0.1 * g + this.crush.run(70 * g, rubber ? 0.4 : 1);
      v += dv;
    }
  }
}

/** Tyres. v: m/s, slip 0..1: they lose their hold and squeal, on 'concrete'|'gravel'|'steel', mass kg */
export class Tyres extends Run {
  static start = { v: 0, slip: 0, mass: 1200, ground: 'concrete' };
  static glide = { v: 0.12, slip: 0.05 };
  static rise = 0.04;
  static fall = 0.12;

  make(p) {
    const { sr, r } = this, big = clamp((p.mass / 1200) ** 0.2, 0.35, 1.5); this.big = big;
    this.hum = new Filter(sr, 760 / big, 1);
    this.low = new Filter(sr, 90 / big, 0.8);
    this.hiss = new Filter(sr, 2600, 0.6);
    this.cry = new Shell(sr, [[690 / big, 0.02, 1], [1380 / big, 0.016, 0.6], [2100 / big, 0.01, 0.35]]);
    this.stones = new Crackle(sr, r, { lo: 500, hi: 3800, last: 0.006, spread: 2.5 });
    this.p = [0, 0.4];
    this.sway = new Wander(sr, r, 0.94, 1.06, 5);
    this.hold = new Wander(sr, r, 0.5, 1, 9);
  }

  run(out, n) {
    const { r, now: p, sr } = this;
    let [v, dv] = this.line('v', n), [slip, ds] = this.line('slip', n);
    const loose = p.ground === 'gravel' || p.ground === 'dirt' ? 1 : 0, f = (640 / this.big) * this.sway.run(n), hold = this.hold.run(n);
    this.hum.set((420 + 24 * Math.min(30, Math.abs(p.v))) / this.big);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, s = Math.min(1, Math.abs(v) / 14), cry = slip * hold * (1 - loose); let x = 0;
      for (let j = 0; j < 2; j++) {
        this.p[j] += (f * (j ? 1.027 : 1) * (1 + 0.05 * w)) / sr;
        if (this.p[j] > 1) this.p[j] -= 1;
        x += (this.p[j] < 0.4 ? 1 : -0.66) * 0.5;
      }
      out[k] = this.hum.band(w) * 0.7 * s + this.low.low(w) * 2.2 * s
        + (this.cry.run(x * 0.5 + w * 0.35) * 0.62 + this.hiss.band(w) * 0.14) * cry
        + this.stones.run((420 * loose + 14) * (s + slip * loose), 0.8) + this.hiss.band(w) * 0.12 * loose * (s + slip);
      v += dv;
      slip += ds;
    }
  }
}

/** Something hard dragged over something hard. v 0..1, material of the thing, mass: kg, floor 'steel'|'concrete' */
export class Scrape extends Run {
  static start = { v: 0, material: 'steel', mass: 2, ground: 'steel' };
  static glide = { v: 0.03 };
  static rise = 0.01;
  static fall = 0.05;

  make(p) {
    const { sr, r } = this, big = clamp((p.mass / 2) ** 0.28, 0.5, 5), plastic = /plastic|rubber|clear|uhmw/.test(p.material),
      last = plastic ? 0.008 : 0.05;
    this.big = big;
    const f = (plastic ? 420 : 760) / big;
    this.plate =
      new Shell(sr, [1, 1.62, 2.45, 3.7, 5.3, 7.9].map((k, i) => [f * r.vary(k, 0.06), last / (1 + i * 0.3), 1 / (1 + i * 0.25)]));
    this.floor =
      new Shell(sr, p.ground === 'steel' ? [[103, 0.2, 0.7], [222, 0.18, 0.8], [486, 0.12, 0.6]] : [[70, 0.05, 1], [160, 0.03, 0.6]]);
    this.rough = new Wander(sr, r, 0.1, 1, 34);
    this.slow = new Wander(sr, r, 0.6, 1, 5);
    this.stick = 0;
    this.hiss = new Filter(sr, 3400 / big ** 0.4, 0.7);
    this.plastic = plastic;
  }

  run(out, n) {
    const { r, now: p, sr } = this; let [v, dv] = this.line('v', n); const slow = this.slow.run(n);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, g = Math.min(1, v * 1.4) * slow, rough = this.rough.run() ** 1.6;
      this.stick += ((130 + 260 * v) / this.big) * (0.5 + r()) / sr;
      let hit = 0;
      if (this.stick >= 1) { this.stick -= 1; hit = r() * 2.2; }
      const x = (w * rough + hit) * g;
      out[k] = this.plate.run(x) * 0.6 + this.floor.run(x) * 0.45 + this.hiss.band(w) * 0.12 * rough * g * (this.plastic ? 0.5 : 1);
      v += dv;
    }
  }
}
