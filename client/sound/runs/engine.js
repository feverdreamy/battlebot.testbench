// Combustion engines, worked out the way they work: every cylinder lets its gas go at its own moment of two turns, the gas runs down a
// pipe that answers, and the block knocks. What makes a V8 burble, a single thump and a diesel clatter comes out of that by itself.
import { Crackle, Filter, Shell, Wander, Wheel, clamp } from '../dsp.js';
import { Run } from './run.js';

// when each cylinder fires, as a part of the cycle, and into which of the two pipes
const FIRING = {
  1: [[0, 0]], 2: [[0, 0], [0.4375, 1]],                         // a V-twin: 315 and 405 degrees apart, that is the limp
  3: [[0, 0], [1 / 3, 0], [2 / 3, 0]], 4: [[0, 0], [0.25, 0], [0.5, 0], [0.75, 0]],
  6: [[0, 0], [1 / 6, 1], [2 / 6, 0], [3 / 6, 1], [4 / 6, 0], [5 / 6, 1]],
  8: [0, 1, 1, 0, 1, 0, 0, 1].map((pipe, k) => [k / 8, pipe]),   // cross-plane: evenly in time, unevenly in each pipe
  12: Array.from({ length: 12 }, (_, k) => [k / 12, k % 2]),
};

/**
 * cylinders 1, 2, 3, 4, 6, 8, 12 · litres · stroke 4 or 2 · fuel 'petrol'|'diesel' · muffler 0 (open pipes) .. 1 · turbo 0..1
 * rpm: its real speed when the physics knows it, 0 to let it rev by itself from throttle · throttle 0..1 · load 0..1: what holds it back
 * on: starts with its starter and runs down when switched off · stall: 1 kills it with a shudder; it also dies when rpm stays far under
 * idle
 */
export class Engine extends Run {
  static start = {
    cylinders: 8, litres: 5, stroke: 4, fuel: 'petrol', muffler: 0.45, turbo: 0, rpm: 0, idle: 750, most: 5200, throttle: 0, load: 0.2,
    stall: 0, quick: 0
  };
  static glide = { rpm: 0.05, throttle: 0.05, load: 0.07 };
  static rise = 0.01;
  static fall = 0.25;

  make(p) {
    const { sr, r } = this, one = p.litres / p.cylinders, big = clamp((one / 0.6) ** 0.33, 0.35, 2);
    this.big = big;
    this.diesel = p.fuel === 'diesel';
    this.fires = FIRING[p.cylinders] ?? Array.from({ length: Math.max(1, Math.round(p.cylinders)) }, (_, k) => [k / p.cylinders, k % 2]);
    this.weak = this.fires.map(() => r.between(0.8, 1)); this.cycle = 0; this.next = 0;
    this.pipes = [0, 1]
      .map((k) => { const long = (0.0052 + 0.0016 * k) * (0.7 + 0.6 * big);
        return { line: new Float32Array(Math.ceil(long * sr) + 1), at: 0, damp: 0, a: 0, b: 0, gas: 0, was: 0 }; });
    this.mute = new Filter(sr, 900, 0.7);
    this.chest = new Filter(sr, 95 / big ** 0.5, 1.1);
    this.roar = new Filter(sr, 330 / big ** 0.3, 1.4);
    this.hiss = new Filter(sr, 2300, 0.6);
    this.iron =
      new Shell(sr,
        this.diesel
          ? [[640 / big, 0.014, 0.6], [1180 / big, 0.012, 1], [1890 / big, 0.01, 0.9], [2900 / big, 0.007, 0.6], [210 / big, 0.03, 0.7]]
          : [[720 / big, 0.01, 0.6], [1600 / big, 0.007, 0.5], [230 / big, 0.03, 0.6]]);
    this.valves = new Crackle(sr, r, { lo: 2600, hi: 6200, last: 0.003, spread: 1.5 }); this.knock = 0; this.tick = 0;
    this.starter = new Wheel(sr, r, [[1, 0.2], [9, 1], [18, 0.4], [27, 0.2]], { top: 190, uneven: 0.15 });
    this.wobble = new Wander(sr, r, 0.985, 1.015, 5);
    this.whistle = 0;
    this.boost = 0;
    this.dump = 0;
    this.v = 0; this.state = 'off'; this.time = 0;
  }

  get awake() { return this.want.on > 0 && this.state !== 'dead' || (this.v ?? 0) > 30; }

  // what it is doing, once a block. v is its speed in turns a minute
  think(dt) {
    const { now: p, r } = this; this.time += dt; const go = (s) => { this.state = s; this.time = 0; };
    const heavy = clamp(p.litres / p.cylinders, 0.1, 2) ** 0.25;
    if (this.state === 'off' && p.on > 0) {
      go(p.quick || p.rpm > p.idle * 0.8 ? 'run' : 'crank');
      this.catch = r.between(0.55, 1.15) * heavy;
      if (this.state === 'run') this.v = p.rpm || p.idle;
    }
    if (p.on <= 0 && this.state !== 'off') go('off');
    if (this.state === 'crank') {
      this.v += (215 - this.v) * (1 - Math.exp(-dt / 0.07)); if (this.time > this.catch) { go('run'); this.flare = 1; }
    }
    if (this.state === 'run') {
      this.flare = (this.flare ?? 0) * Math.exp(-dt / 0.28);
      const own = p.idle + (p.most - p.idle) * p.throttle * (1 - 0.35 * p.load) + this.flare * p.idle * 0.95, to = p.rpm > 0 ? p.rpm : own,
        lag = p.rpm > 0 && this.time > 0.6 ? 0.03 : (to > this.v ? 0.24 : 0.42) * heavy;
      this.v += (to - this.v) * (1 - Math.exp(-dt / lag));
      if (p.stall > 0 || (p.rpm > 0 && p.rpm < p.idle * 0.42 && this.time > 1)) go('stall');
    }
    if (this.state === 'stall') { this.v *= Math.exp(-dt / (0.2 * heavy)); if (this.v < 40) go('dead'); }
    if (this.state === 'dead') { this.v = 0; if (p.on <= 0) go('off'); }
    if (this.state === 'off') this.v *= Math.exp(-dt / (0.3 * heavy));
  }

  fire(pipe, k) {
    const { r, now: p, state } = this, burning = state === 'run' || (state === 'stall' && r() < 0.6),
      low = clamp(1.4 - this.v / (p.idle * 2.2)), work = clamp(0.24 + 0.76 * Math.max(p.throttle, p.load * 0.9) + this.flare * 0.4);
    const g = burning ? work * this.weak[k] * r.between(1 - 0.3 * low, 1 + 0.12 * low) : 0.13;      // without fire it only breathes
    this.pipes[pipe].gas += g;
    this.knock = burning ? (this.diesel ? 0.55 + 0.4 * (1 - work) : 0.16 + 0.12 * work) * r.between(0.7, 1.2) : 0.12;
    this.tick = 1;
    if (state === 'stall') this.knock *= 2.2;
    // a pop on the overrun
    if (burning && !this.diesel && p.muffler < 0.5 && p.throttle < 0.08 && this.v > p.idle * 2.4 && r() < 0.05)
      this.pipes[pipe].gas += r.between(1.5, 3);
  }

  run(out, n, dt) {
    this.think(dt);
    const { r, now: p, sr, big } = this, turns = (this.v / 60) * this.wobble.run(n), step = turns / (p.stroke === 2 ? 1 : 2) / sr,
      work = clamp(Math.max(p.throttle, p.load * 0.9)), fast = clamp(this.v / p.most);
    const wide = (0.0011 + 0.0011 * big) * (1 - 0.45 * fast), k1 = 1 - Math.exp(-1 / (wide * sr)), back = -0.62 + 0.24 * p.muffler,
      open = 1 - p.muffler, cutoff = 170 * 2 ** (4.6 * open + 1.3 * work * open + 0.9 * work);
    this.mute.set(clamp(cutoff, 160, 9000)); const running = this.state === 'run' ? 1 : 0;
    this.boost += (p.turbo * running * clamp(work * fast * 2.2) - this.boost) * (1 - Math.exp(-dt / 0.5));
    if (this.boost > 0.25 && p.throttle < 0.1 && this.wasOpen) { this.dump = this.boost; this.boost *= 0.3; }
    this.wasOpen = p.throttle > 0.3 || (this.wasOpen && p.throttle > 0.1);
    this.dump *= Math.exp(-dt / 0.09);
    // a diesel knocks nearly as hard at rest as at work, and measured against the petrol V8 of runs.js that came out ten decibels too loud:
    // what an ear is given of it grows with speed and work, as with every other engine
    if (this.diesel) this.trim = 0.15 + 0.55 * ((work + fast) / 2) ** 1.5;
    const damp = 0.24 + 0.3 * open, trim = this.trim ?? 1, loud = 0.5 + 0.5 * fast, clatter = (this.diesel ? 1 : 0.6) * (0.55 + 0.45 * fast),
      crank = this.state === 'crank' ? 1 : 0, fade = Math.exp(-1 / (0.0007 * sr)), puff = sr / 600;               // the same gas at every sample rate
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1; this.cycle += step;
      while (this.next < this.fires.length && this.cycle >= this.fires[this.next][0]) {
        this.fire(this.fires[this.next][1], this.next); this.next++;
      }
      if (this.cycle >= 1) { this.cycle -= 1; this.next = 0; }
      let gas = 0, sum = 0;
      for (const q of this.pipes) {                              // a puff of gas, and the pipe that throws part of it back
        q.a += (q.gas * puff - q.a) * k1; q.gas = 0; q.b += (q.a - q.b) * k1; const x = q.b * (1 + 0.55 * w * (0.4 + work)); gas += q.b;
        q.damp += (q.line[q.at] - q.damp) * damp; const y = x + back * q.damp; q.line[q.at] = y; q.at = (q.at + 1) % q.line.length;
        sum += y * 0.55 + (y - q.was) * 2.6 * open; q.was = y;
      }
      const pipe = this.mute.low(sum), deep = this.chest.band(sum) * 0.9;
      this.knock *= fade;
      this.boostHz = (2100 + 3900 * this.boost) / sr;
      this.whistle += this.boostHz;
      if (this.whistle > 1) this.whistle -= 1;
      let y = Math.tanh((pipe * 1.5 + deep) * (0.7 + 0.7 * open)) * loud
        + this.roar.band(w * Math.min(1, gas * 1.6)) * 1.1 * work * (0.3 + 0.7 * fast)
        + this.iron.run(this.knock * (1 + 0.8 * w)) * clatter * 0.75;
      y += this.valves.run(this.tick ? sr * 0.02 : 0, 0.12 * clatter * (0.4 + 0.6 * p.muffler))
        + Math.sin(6.283 * this.whistle) * 0.05 * this.boost ** 2 + this.hiss.band(w) * (0.5 * this.dump + 0.03 * fast);
      this.tick *= 0.999;
      if (this.tick < 0.4) this.tick = 0;
      if (crank) y += this.starter.run(152 * (0.85 + 0.15 * Math.cos(12.566 * this.cycle * this.fires.length / 2))) * 0.045;
      out[k] = y * trim;
    }
  }
}
