// What every machine that keeps running has in common. A run is told numbers (set) and fills blocks of samples (fill).
// Numbers never jump: each glides to where it was sent, so nothing clicks. `on` starts and stops it the way the real thing would.
import { clamp } from '../dsp.js';

export class Run {
  static start = {};                                             // the numbers it knows, and what they are to begin with
  static glide = {};                                             // seconds a number takes to get there (0.05 when not named)
  static rise = 0.03;                                            // how fast it comes when switched on, and goes
  static fall = 0.06;

  constructor(sr, r, start = {}) {
    // level: brings it to its loudness, see runs.js
    this.sr = sr; this.r = r; this.gate = 0; this.age = 0; this.over = false; this.level = 1;
    this.want = { on: 1, speed: 1, share: 1, ...this.constructor.start }; this.set(start);
    this.now = { ...this.want }; this.was = { ...this.now };
    this.make(this.now);
  }

  make() {}

  set(p) {
    for (const [k, v] of Object.entries(p ?? {})) {
      if (!(k in this.want)) continue;
      const old = this.want[k];
      if (typeof old === 'number') {
        const x = typeof v === 'boolean' ? +v : Number(v); if (Number.isFinite(x)) this.want[k] = x;
      } else if (v !== undefined) this.want[k] = v;
    }
    return this;
  }

  // for run(): a number at the start of this block, and how much it changes with each sample
  line(name, n) { const a = this.was[name]; return [a, (this.now[name] - a) / n]; }

  /** true while there is something to hear: a machine that runs down keeps itself awake */
  get awake() { return this.want.on > 0; }

  fill(out, n) {
    const { sr, want, now, was, level } = this, { glide, rise, fall } = this.constructor, dt = n / sr;
    for (const k in want) {
      was[k] = now[k];
      if (typeof want[k] === 'number' && k !== 'on') now[k] += (want[k] - now[k]) * (1 - Math.exp(-dt / (glide[k] ?? 0.05)));
      else now[k] = want[k];
    }
    const first = this.gate, to = this.awake ? 1 : 0;
    this.gate = to > first ? Math.min(1, first + dt / rise) : Math.max(0, first - dt / fall);
    if (first <= 0 && this.gate <= 0) { this.over = this.want.on <= 0; return; }
    this.over = false;
    const block = (this.block ??= new Float32Array(1024)).subarray(0, n); block.fill(0);
    this.run(block, n, dt);
    this.age += dt;
    // share: what a recording of the same machine leaves to it, see files.js
    let g = first * level * was.share; const step = (this.gate * level * now.share - g) / n;
    for (let k = 0; k < n; k++) { out[k] += block[k] * g; g += step; }
  }

  // Something heavy that is driven to a speed and coasts when let go. name: where it is kept
  spin(name, to, up, down, dt) {
    const x = this[name] ?? 0; this[name] = x + (to - x) * (1 - Math.exp(-dt / (to > x ? up : down))); return this[name];
  }
}

export const part = (x, lo, hi) => clamp((x - lo) / (hi - lo));
export const MAINS = 50;                                         // Hz. Lamps, welders and big motors hum at twice this
