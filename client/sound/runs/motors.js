// What the machines in the box have in them: motors by their poles, gearboxes by their teeth, and rotors by how fast their edge goes.
import { Filter, Shell, Wander, Wheel, clamp } from '../dsp.js';
import { Run } from './run.js';

// The orders of a motor. Brushless: magnets passing slots pull the housing twice a pole pair, the six steps of the controller come on
// top of that. Brushed: the bars of the commutator.
function motorOrders(poles, brushed) {
  return brushed ? [[1, 0.35], [2, 0.3], [poles * 6, 0.5], [poles * 12, 0.25], [3, 0.12]]
    : [[1, 0.3], [2, 0.12], [poles, 0.5], [poles * 2, 1], [poles * 4, 0.2], [poles * 6, 0.45], [poles * 12, 0.1]];
}

/**
 * Something heavy that spins to hurt. rpm, radius (m), teeth that stand proud, mass (kg), load 0..1 (current), poles: pole pairs of its
 * motor, gear: motor turns for one of the rotor, motor and air: how much of the motor and of the blades is heard, calm: 1 when it has been
 * turning at the same speed for a while; its note goes back then and the wind stays. Slow motion and bites need nothing special: they are
 * in the rpm.
 */
export class Rotor extends Run {
  static start = { rpm: 0, radius: 0.09, teeth: 2, mass: 2, load: 0.2, poles: 7, gear: 1.8, motor: 1, air: 1, calm: 0 };
  static glide = { rpm: 0.022, load: 0.06, calm: 0.2 };
  static rise = 0.03;
  static fall = 0.08;

  make(p) {
    const { sr, r } = this, teeth = Math.max(1, Math.round(p.teeth)), big = clamp((p.mass / 2) ** 0.2, 0.7, 3.2); this.big = big;
    this.blades =
      new Wheel(sr, r,
        Array.from({ length: 9 }, (_, k) => [(k + 1) * teeth, 1 / (k + 1) ** 0.85]).concat(teeth > 1 ? [[1, 0.24], [2, 0.12]] : []),
        { top: 260, uneven: 0.08 });
    this.motor = new Wheel(sr, r, motorOrders(Math.max(1, Math.round(p.poles))), { top: 320, uneven: 0.05 });
    this.wind = new Filter(sr, 900, 0.65);
    this.tone = new Filter(sr, 700, 0.7);
    this.low = new Filter(sr, 110, 0.8);
    this.stator =
      new Shell(sr, [[r.vary(1500, 0.1) / big, 0.008, 1], [r.vary(3300, 0.1) / big, 0.006, 0.8], [r.vary(600, 0.1) / big, 0.012, 0.5]],
        'tones');
    this.teeth = teeth; this.smooth = p.teeth < 1; this.gust = new Wander(sr, r, 0.8, 1, 11);
  }

  run(out, n) {
    const { r, now: p, big } = this, turns = Math.abs(p.rpm) / 60, tip = turns * 6.283 * p.radius, fast = clamp(tip / 75, 0, 1.6),
      loud = fast ** 1.5, chop = this.smooth ? 0.12 : 0.62, thick = p.radius * (0.05 + 0.1 * (big - 0.7));
    this.wind.set(clamp((0.22 * tip) / Math.max(0.004, thick), 90, 5200));
    this.tone.set(clamp(turns * this.teeth * (2.2 + 4 * fast), 70, 9000));
    this.low.set(clamp(turns * this.teeth * 1.3, 24, 240));
    const hum = clamp((turns * this.teeth - 14) / 40) * loud * 0.42 * (1 - 0.75 * p.calm),
      whine = clamp(turns * p.gear / 25) * (0.12 + 0.5 * p.load) * (1 - 0.45 * clamp(fast)) * p.motor, gust = this.gust.run(n),
      slow = clamp(1 - turns * this.teeth / 40);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, b = this.blades.run(turns), m = whine > 0.001 ? this.motor.run(turns * p.gear) : 0,
        gate = 1 - chop + chop * clamp(0.5 + 0.42 * b);
      out[k] = (this.tone.low(b) * hum + this.wind.band(w) * (0.9 + 0.7 * slow) * loud * gate * gate * gust * 1.5
        + this.low.band(b) * loud * 0.35 * (big - 0.7)) * p.air + (this.stator.run(m) * 0.32 + m * 0.03) * whine;
    }
  }
}

/**
 * Gearmotors that turn wheels. left, right: turns a second of the wheels, load 0..1, gear: motor turns for one of the wheel, mass: kg of
 * the machine
 */
export class Drive extends Run {
  static start = { left: 0, right: 0, load: 0, gear: 14, poles: 2, brushed: 1, mass: 13 };
  static glide = { left: 0.03, right: 0.03, load: 0.04 };
  static rise = 0.03;
  static fall = 0.08;

  make(p) {
    const { sr, r } = this, big = clamp((p.mass / 13) ** 0.2, 0.7, 3); this.big = big;
    this.motors = [0, 1]
      .map(() => new Wheel(sr, r, motorOrders(Math.max(1, Math.round(p.poles)), p.brushed > 0.5), { top: 330, uneven: 0.14 }));
    this.gears = [0, 1].map(() => new Wheel(sr, r, [[1, 0.2], [13, 0.8], [26, 0.4], [39, 0.2], [52, 0.08]], { top: 160, uneven: 0.24 }));
    this.box =
      new Shell(sr,
        [[r.vary(330, 0.1) / big, 0.02, 0.6], [r.vary(870, 0.1) / big, 0.012, 1], [r.vary(1900, 0.1) / big, 0.008, 0.9],
          [r.vary(3600, 0.1) / big, 0.005, 0.5]],
        'tones');
    this.grit = new Filter(sr, 1500, 0.9);
    this.hold = 0;
  }

  run(out, n) {
    const { r, now: p } = this, v = [Math.abs(p.left), Math.abs(p.right)], fast = Math.max(...v), still = clamp(1 - fast * 3) * p.load;
    this.grit.set(500 + 130 * fast);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1; let x = 0;
      for (let j = 0; j < 2; j++) {
        const g = clamp(v[j] / 5) * (0.24 + 0.5 * p.load);
        if (v[j] > 0.02)
          x += (this.motors[j].run(v[j] * p.gear * (j ? 1.012 : 1)) * 0.5 + this.gears[j].run(v[j] * p.gear * 0.22) * 0.5) * g;
      }
      // a motor that is held still hums with its controller
      this.hold += 0.0166 * (48000 / this.sr) * 1.5; if (this.hold > 6.283) this.hold -= 6.283;
      out[k] = this.box.run(x + w * 0.02 * clamp(fast)) * 0.8 + x * 0.06 + this.grit.band(w) * 0.12 * clamp(fast / 10)
        + Math.sin(this.hold) * Math.sin(this.hold * 2) * 0.05 * still;
    }
  }
}
