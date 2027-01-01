// Fire that is made with electricity or gas: welding, the plasma torch, the furnace, something burning.
import { Crackle, Filter, Shell, Wander, Wheel, clamp } from '../dsp.js';
import { MAINS, Run } from './run.js';

/**
 * TIG: argon first, then the arc. On aluminium it is alternating current, and every time the current goes through nothing the arc goes
 * out and strikes again: a dry buzz at twice the mains. On steel it is direct current and only hisses. amps 0..1
 */
export class Tig extends Run {
  static start = { amps: 0.5, material: 'aluminium' };
  static glide = { amps: 0.09 };
  static rise = 0.03;
  static fall = 0.45;                                            // the gas runs on for a moment

  make(p) {
    const { sr, r } = this;
    this.ac = /alu|magn/.test(p.material);
    this.gas = new Filter(sr, 4300, 0.5);
    this.arc = new Filter(sr, 2600, 0.7);
    this.high = new Filter(sr, 6500, 0.8);
    this.body = new Shell(sr, [[340, 0.008, 0.4], [820, 0.006, 0.8], [1900, 0.005, 0.8]]);
    this.flame = 0;
    this.p = 0;
    this.hand = new Wander(sr, r, 0.8, 1.05, 6);
    this.dip = 1;
  }

  run(out, n, dt) {
    const { r, now: p } = this, lit = p.on && this.age > 0.16 ? 1 : 0;
    this.flame += (lit - this.flame) * (1 - Math.exp(-dt / (lit ? 0.012 : 0.03)));
    const start = this.age > 0.12 && this.age < 0.2 ? 1 : 0, hz = MAINS * 2, a = (0.35 + 0.65 * p.amps) * this.flame * this.hand.run(n);
    for (let k = 0; k < n; k++) {
      this.p += hz / this.sr; if (this.p >= 1) this.p -= 1;
      const w = r() * 2 - 1, u = this.p; let y = this.gas.band(w) * 0.07;
      // the high-frequency spark that lights it
      if (start) y += (r() < 0.012 ? r.side() : 0) * 0.16;
      if (a > 0.001) {
        const swing = Math.sin(Math.PI * u) ** 0.35, relight = u < 0.06 ? 1 - u / 0.06 : 0;
        if (this.ac)
          y += (this.arc.band(w) * 0.42 * swing + this.high.band(w) * (0.14 * swing + 0.7 * relight)
            + this.body.run((swing - 0.8) * 0.5 + relight * (0.4 + w)) * 0.24)
            * a;
        else y += (this.arc.band(w) * 0.2 + this.high.band(w) * 0.16) * a * (0.94 + 0.06 * swing);
      }
      out[k] = y;
    }
  }
}

/**
 * MIG: the wire touches the pool, burns off with a crack and touches again, a hundred times a second and never quite evenly. When it is
 * set right it sounds like bacon. amps 0..1, wild 0..1: badly set, it spits
 */
export class Mig extends Run {
  static start = { amps: 0.5, wild: 0.2 };
  static rise = 0.008;
  static fall = 0.1;

  make() {
    const { sr, r } = this;
    this.next = 0;
    this.e = 0;
    this.snap = 0;
    this.tone = new Filter(sr, 3400, 0.8);
    this.low = new Filter(sr, 620, 1.1);
    this.top = new Filter(sr, 8200, 0.8);
    this.feed = new Wheel(sr, r, [[1, 0.6], [2, 0.4], [7, 0.3], [14, 0.1]], { top: 90 });
    this.spit = new Crackle(sr, r, { lo: 1800, hi: 7000, last: 0.006 });
    this.gas = new Filter(sr, 4300, 0.5);
    this.hand = new Wander(sr, r, 0.78, 1.15, 3);
    this.short = 0;
    this.p = 0;
  }

  run(out, n) {
    const { r, now: p, sr } = this, rate = (62 + 88 * p.amps) * this.hand.run(n), burn = 1 - Math.exp(-1 / (0.0011 * sr)),
      fade = 1 - Math.exp(-1 / (0.0045 * sr)), lit = p.on ? 1 : 0;
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1; this.next -= 1;
      if (this.next <= 0 && lit) {
        const long = r() < 0.04 + 0.2 * p.wild; this.next = (sr / rate) * (long ? r.between(1.6, 3.4) : r.between(0.55, 1.45));
        this.snap = r.between(0.45, 1) * (long ? 1.5 : 1); this.e = Math.max(this.e, this.snap);
      }
      this.snap -= this.snap * burn; this.e -= this.e * fade; this.p += (MAINS * 6) / sr; if (this.p > 1) this.p -= 1;
      const hot = this.e * (0.9 + 0.1 * Math.sin(6.283 * this.p));
      out[k] = this.tone.band(w) * (this.snap * 1.5 + hot * 0.42) + this.low.band(w * this.snap + this.snap * 0.4) * 0.9
        + this.top.band(w) * (this.snap * 0.5 + hot * 0.16)
        + this.spit.run((5 + 60 * p.wild) * lit, 1.2) + this.gas.band(w) * 0.04 + this.feed.run(41 + 24 * p.amps) * 0.014 * lit;
    }
  }
}

/** A plasma torch on a cutting table, or water under very high pressure (kind 'water'). touch 0..1: in the metal */
export class Jet extends Run {
  static start = { touch: 1, kind: 'plasma' };
  static rise = 0.012;
  static fall = 0.16;

  make() {
    const { sr, r } = this;
    this.a = new Filter(sr, 5600, 0.6);
    this.b = new Filter(sr, 1500, 0.8);
    this.c = new Filter(sr, 9000, 2.5);
    this.bath = new Crackle(sr, r, { lo: 260, hi: 900, last: 0.03, spread: 2 });
    this.wob = new Wander(sr, r, 0.7, 1, 24);
    this.p = 0;
  }

  run(out, n) {
    const { r, now: p } = this, water = p.kind === 'water', pop = 1.6 * Math.exp(-this.age / 0.02), g = this.wob.run(n);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1; this.p += (MAINS * 6) / this.sr; if (this.p > 1) this.p -= 1;
      const buzz = water ? 1 : 0.86 + 0.14 * Math.sin(6.283 * this.p);
      out[k] = (this.a.band(w) * 0.6 + this.b.band(w) * (water ? 0.5 : 0.3) * p.touch + (water ? 0 : this.c.band(w) * 0.25)) * g * buzz
        * (1 + pop)
        + this.bath.run(130 * p.touch, 0.5);
    }
  }
}

/** Fire: a low rush with snaps in it. size 0..1; draught 0..1 makes it the burner of a furnace */
export class Fire extends Run {
  static start = { size: 0.5, draught: 0 };
  static glide = { size: 0.3 };
  static rise = 0.35;
  static fall = 0.7;

  make() {
    const { sr, r } = this;
    this.low = new Filter(sr, 180, 0.8);
    this.mid = new Filter(sr, 700, 0.7);
    this.snap = new Crackle(sr, r, { lo: 700, hi: 5200, last: 0.006, spread: 4 });
    this.puff = new Wander(sr, r, 0.25, 1, 9);
    this.slow = new Wander(sr, r, 0.6, 1, 1.4);
  }

  run(out, n) {
    const { r, now: p } = this, even = clamp(p.draught), g = (0.25 + 0.75 * p.size) * this.slow.run(n);
    this.low.set(120 + 160 * p.size + 90 * even); this.mid.set(500 + 500 * even);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, f = this.puff.run(), e = f + (0.8 - f) * even;
      out[k] = (this.low.band(w) * 0.8 * e + this.mid.band(w) * 0.3 * e * e) * g + this.snap.run(18 * p.size * (1 - 0.9 * even), 0.9);
    }
  }
}
