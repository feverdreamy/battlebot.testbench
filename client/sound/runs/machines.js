// The machines along the wall: bandsaw, router, lathe, printer, press pump, compressor.
import { Crackle, Filter, Shell, Wander, Wheel, clamp } from '../dsp.js';
import { stuffOf } from '../matter.js';
import { MAINS, Run } from './run.js';
import { hardness, pieceShell } from './tools.js';

// metres a second the band runs at, and teeth to the inch, for what is on the table
const BAND = {
  aluminium: [5.5, 10], copper: [2.4, 10], brass: [2.6, 14], steel: [1.25, 14], iron: [1.1, 14], hard: [0.6, 18], titanium: [0.8, 14],
  plastic: [9, 6], clear: [8, 8], wood: [13, 6], carbon: [7, 14], rubber: [8, 6], board: [8, 14]
};

/** Bandsaw. feed 0..1: how hard the piece is pushed; material and thickness (m) set the note of the teeth */
export class Bandsaw extends Run {
  static start = { feed: 0, material: 'aluminium', thick: 0.01 };
  static glide = { feed: 0.06 };
  static rise = 0.02;
  static fall = 0.1;

  make(p) {
    const { sr, r } = this, [v, tpi] = BAND[stuffOf(p.material)] ?? BAND.steel;
    this.v0 = v; this.tooth = (v * tpi) / 0.0254; this.long = r.between(2.3, 2.8);
    this.motor = new Wheel(sr, r, [[1, 0.3], [2, 0.35], [4, 1], [6, 0.16], [8, 0.3], [12, 0.12], [29, 0.05]], { top: 26, uneven: 0.06 });
    this.wheels = new Filter(sr, 210, 0.9);
    this.band =
      new Shell(sr,
        [[r.vary(740, 0.1), 0.05, 0.6], [r.vary(1610, 0.1), 0.04, 0.8], [r.vary(3050, 0.1), 0.03, 0.7], [r.vary(5200, 0.1), 0.02, 0.4]]);
    const table = [[r.vary(190, 0.1), 0.05, 1], [r.vary(330, 0.1), 0.04, 0.7]];
    this.table = new Shell(sr, table);
    this.hum = new Shell(sr, table, 'tones');
    this.piece = pieceShell(sr, r, p.material, 0.22, { count: 12, last: 0.015, lo: 280, hi: 9000 });
    this.air = new Filter(sr, 1200 + 260 * v, 0.6);
    this.teeth = 0;
    this.weld = r();
    this.push = new Wander(sr, r, 0.6, 1, 2.6);
    this.sing = new Wander(sr, r, 0, 1, 1.1);
    this.fine = new Wander(sr, r, 0.985, 1.015, 23);
    this.chips = new Crackle(sr, r, { lo: 2600, hi: 9000, last: 0.0025 });
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.05; }

  run(out, n, dt) {
    const { r, now: p } = this, v = this.spin('v', p.on ? 1 - 0.05 * p.feed : 0, 0.28, 0.5, dt), hard = hardness(p.material);
    let [feed, dFeed] = this.line('feed', n);
    const push = this.push.run(n), sing = this.sing.run(n) ** 2, hz = this.tooth * v * this.fine.run(n), hum = (MAINS / 2) * v;
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, m = this.motor.run(hum);
      this.teeth += hz / this.sr;
      let hit = 0;
      if (this.teeth >= 1) { this.teeth -= 1; hit = 0.5 + r(); }
      this.weld += (this.v0 * v) / this.long / this.sr; let knock = 0; if (this.weld >= 1) { this.weld -= 1; knock = 5; }
      const f = feed * push,
        idle = this.hum.run(m) * 0.2 + this.table.run(this.wheels.low(w) * 0.3 + knock * 0.12) * 0.5 + m * 0.10
          + this.band.run(w * 0.16 + knock * 0.6 + hit * 0.25) * 0.22 + this.air.band(w) * 0.05;
      let y = idle * v;
      if (f > 0.002)
        y += (this.piece.run((hit * (1.6 + 1.8 * sing) + w * 0.55) * f) * 0.6 + this.band.run((hit * 1.2 + w * 0.4) * f) * 0.4
          + this.chips.run(220 * f, 0.8 * hard ** 0.5))
          * v;
      out[k] = y; feed += dFeed;
    }
  }
}

/** Router or milling machine. rpm of the spindle, flutes of the cutter, feed 0..1, chatter 0..1: the cutter starts to sing */
export class Mill extends Run {
  static start = { rpm: 9000, flutes: 3, feed: 0, material: 'aluminium', chatter: 0, mist: 1, big: 0 };
  static glide = { feed: 0.04, rpm: 0.3 };
  static rise = 0.02;
  static fall = 0.12;

  make(p) {
    const { sr, r } = this, top = p.rpm / 60 * 1.1;
    this.spindle =
      new Wheel(sr, r, [[1, 0.5], [2, 0.5], [3, 0.24], [5.4 | 0, 0.12], [8, 0.16], [11, 0.12], [16, 0.08]], { top, uneven: 0.06 });
    this.box = new Shell(sr, [[r.vary(420, 0.08), 0.02, 0.8], [r.vary(980, 0.08), 0.015, 1], [r.vary(2150, 0.08), 0.01, 0.6]], 'tones');
    this.piece = pieceShell(sr, r, p.material, p.big ? 0.8 : 0.24, { count: 12, last: 0.015, lo: p.big ? 120 : 300, hi: 9500 });
    this.air = new Filter(sr, 3800, 0.5);
    this.turn = 0;
    this.uneven = Array.from({ length: 12 }, () => r.between(0.55, 1));
    this.path = new Wander(sr, r, 0.2, 1, 1.7);
    this.chips = new Crackle(sr, r, { lo: 2400, hi: 8500, last: 0.004, spread: 4 });
    this.sing = r.between(820, 1500); this.q = 0; this.bite = 0; this.body = new Filter(sr, 640, 0.8);
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.05; }

  run(out, n, dt) {
    const { r, now: p, sr } = this, v = this.spin('v', p.on ? 1 : 0, 0.4, 0.45, dt), turns = (p.rpm / 60) * v, hard = hardness(p.material),
      path = this.path.run(n), flutes = Math.max(1, Math.round(p.flutes));
    let [feed, dFeed] = this.line('feed', n);
    const fade = Math.exp(-1 / (0.0009 * sr)), sing = clamp(p.chatter) * (0.4 + 0.6 * path);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, before = this.turn * flutes | 0;
      this.turn += turns / sr;
      if (this.turn >= 1) this.turn -= 1;
      const tooth = this.turn * flutes | 0, f = feed * path;
      if (tooth !== before && f > 0.002) this.bite = this.uneven[tooth % 12] * f * r.between(0.85, 1.1);
      this.bite *= fade; const m = this.spindle.run(turns);
      let y = (this.box.run(m * 0.3 + w * 0.03) * 0.8 + m * 0.05) * (0.3 + 0.7 * v) * v + this.air.band(w) * 0.05 * p.mist * v;
      if (f > 0.002) {
        this.q += (this.sing * (1 + 0.01 * w)) / sr; if (this.q > 1) this.q -= 1;
        y += this.piece.run(this.bite * (2.2 * w + 2.6)) * 0.62 + this.body.band(this.bite * 1.6) * 0.5
          + this.chips.run(90 * f, 0.9 * hard ** 0.4) + this.piece.run(Math.sin(6.283 * this.q) * sing * f * 0.8) * 0.4;
      }
      out[k] = y; feed += dFeed;
    }
  }
}

/** Lathe. rpm, feed 0..1, gap 0..1: how much of a turn the tool cuts air (a square piece knocks once a side) */
export class Lathe extends Run {
  static start = { rpm: 900, feed: 0, material: 'steel', gap: 0, sides: 4 };
  static glide = { feed: 0.05, rpm: 0.35 };
  static rise = 0.02;
  static fall = 0.12;

  make(p) {
    const { sr, r } = this;
    this.motor = new Wheel(sr, r, [[2, 0.35], [4, 1], [6, 0.14], [8, 0.3], [12, 0.12]], { top: 26, uneven: 0.05 });
    this.gears = new Wheel(sr, r, [[1, 0.2], [2, 0.1], [31, 0.5], [32, 0.16], [62, 0.18], [93, 0.06]], { top: 40, uneven: 0.18 });
    const bed =
      [[r.vary(150, 0.08), 0.05, 1], [r.vary(320, 0.08), 0.03, 0.8], [r.vary(760, 0.08), 0.02, 0.6], [r.vary(1500, 0.08), 0.014, 0.35]];
    this.bed = new Shell(sr, bed);
    this.hum = new Shell(sr, bed, 'tones');
    this.piece = pieceShell(sr, r, p.material, 0.2, { count: 9, last: 0.015, lo: 500, hi: 8000, shape: 'bar' });
    this.cut = new Filter(sr, 3600, 0.9);
    this.curl = new Filter(sr, 2100, 7);
    this.depth = new Wander(sr, r, 0.6, 1, 3);
    this.pitch = new Wander(sr, r, 1700, 2500, 0.7);
    this.chips = new Crackle(sr, r, { lo: 1500, hi: 6500, last: 0.007, spread: 3 });
    this.turn = 0;
    this.hit = 0;
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.05; }

  run(out, n, dt) {
    const { r, now: p, sr } = this, v = this.spin('v', p.on ? 1 : 0, 0.45, 0.35, dt), turns = (p.rpm / 60) * v,
      brittle = /steel|hard|iron|brass|titan/.test(stuffOf(p.material)) ? 1 : 0.3, depth = this.depth.run(n);
    let [feed, dFeed] = this.line('feed', n);
    this.curl.set(this.pitch.run(n)); const fade = Math.exp(-1 / (0.004 * sr));
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, before = this.turn * p.sides | 0; this.turn += turns / sr; if (this.turn >= 1) this.turn -= 1;
      const g = this.gears.run(turns), f = feed * depth, u = (this.turn * p.sides) % 1, cutting = u >= p.gap * 0.7 ? 1 : 0;
      if (p.gap > 0.05 && (this.turn * p.sides | 0) !== before) this.hit = f * 2.4; this.hit *= fade;
      let y = (this.hum.run(this.motor.run((MAINS / 2) * v) * 0.34 + g * 0.3 + w * 0.05) * 0.9 + g * 0.03) * v;
      if (f > 0.002)
        y += this.cut.band(w) * 0.26 * f * cutting + this.curl.band(w) * 0.34 * f * cutting
          + this.piece.run((w * 0.5 * cutting + this.hit * (1 + w)) * f) * 0.9 + this.bed.run(this.hit * (0.3 + w)) * 0.22
          + this.chips.run(16 * f * brittle + 5 * f, 1.4 * brittle);
      out[k] = y; feed += dFeed;
    }
  }
}

/** A 3D printer: two stepper motors that sing the shape of the part, a fan, and the filament being pulled back now and then */
export class Printer extends Run {
  static start = { pace: 1, fan: 1 };
  static rise = 0.2;
  static fall = 0.4;

  make() {
    const { sr, r } = this;
    this.x = new Wheel(sr, r, [[1, 1], [2, 0.24], [3, 0.3], [5, 0.1]], { top: 1500, uneven: 0 });
    this.y = new Wheel(sr, r, [[1, 1], [2, 0.2], [3, 0.34], [4, 0.08]], { top: 1500, uneven: 0 });
    this.frame = new Shell(sr, [[r.vary(230, 0.1), 0.05, 1], [r.vary(470, 0.1), 0.04, 0.9], [r.vary(1050, 0.1), 0.02, 0.5]], 'tones');
    this.blow = new Filter(sr, 1500, 0.5);
    this.blade = new Wheel(sr, r, [[1, 0.4], [7, 1], [14, 0.4]], { top: 90 });
    this.left = 0;
    this.fx = this.fy = 0;
    this.tx = this.ty = 200;
    this.zip = 0;
    this.p = 0;
  }

  // the next line it draws: long walls, short zigzags of infill, a jump with the filament pulled back
  next() {
    const { r, now } = this, kind = r();
    if (kind < 0.5 && this.zig) { this.left = r.between(0.09, 0.2); [this.tx, this.ty] = [this.ty, this.tx]; }
    else {
      this.zig = r() < 0.6;
      const v = r.between(180, 520), a = r() * 6.283;
      this.tx = Math.abs(Math.cos(a) * v);
      this.ty = Math.abs(Math.sin(a) * v);
      this.left = this.zig ? r.between(0.1, 0.2) : r.between(0.3, 1.2);
      if (r() < 0.25) this.zip = 0.09;
    }
    this.left /= now.pace;
  }

  run(out, n, dt) {
    const { r, now: p, sr } = this;
    this.left -= dt;
    if (this.left <= 0) this.next();
    const k0 = 1 - Math.exp(-dt / 0.018);
    this.fx += (this.tx - this.fx) * k0;
    this.fy += (this.ty - this.fy) * k0;
    this.zip = Math.max(0, this.zip - dt);
    const gx = Math.min(1, this.fx / 90) * 0.5, gy = Math.min(1, this.fy / 90) * 0.42;
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1; this.p += (this.zip ? 640 + 3000 * this.zip : 0) / sr; if (this.p > 1) this.p -= 1;
      const s = this.x.run(this.fx) * gx + this.y.run(this.fy) * gy + (this.zip ? (this.p < 0.5 ? 0.24 : -0.24) : 0);
      out[k] = this.frame.run(s) * 0.6 + s * 0.08 + (this.blow.band(w) * 0.13 + this.blade.run(66) * 0.018) * p.fan;
    }
  }
}

/**
 * A pump with oil in it: the press brake, the big hands, an excavator's arm. flow 0..1: how fast it moves, push 0..1: against what. size 1
 * small … 3 big
 */
export class Hydraulics extends Run {
  static start = { flow: 0, push: 0.2, size: 1, idle: 1 };
  static glide = { flow: 0.07, push: 0.09 };
  static rise = 0.1;
  static fall = 0.3;

  make(p) {
    const { sr, r } = this; this.hz = (24.6 * r.vary(1, 0.03)) / p.size ** 0.25;
    this.pump = new Wheel(sr, r, [[1, 0.25], [2, 0.2], [9, 1], [18, 0.5], [27, 0.26], [36, 0.1], [45, 0.06]], { top: 30, uneven: 0.12 });
    this.tank =
      new Shell(sr,
        [[r.vary(170, 0.1) / p.size ** 0.4, 0.06, 1], [r.vary(410, 0.1) / p.size ** 0.4, 0.04, 0.8], [r.vary(930, 0.1), 0.02, 0.5]],
        'tones');
    this.flow = new Filter(sr, 1900, 0.9);
    this.hose = new Filter(sr, 620, 1.2);
    this.relief = new Filter(sr, r.vary(3100, 0.1), 9);
    this.p = 0;
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.08; }

  run(out, n, dt) {
    const { r, now: p } = this, v = this.spin('v', p.on ? 1 - 0.07 * p.push : 0, 0.18, 0.4, dt),
      stuck = clamp((p.push - 0.9) * 10) * p.flow;
    let [flow, df] = this.line('flow', n);
    this.flow.set(1300 + 1600 * p.flow);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, pump = this.pump.run(this.hz * v), work = p.idle * 0.35 + flow * (0.35 + 0.65 * p.push);
      out[k] = (this.tank.run(pump * 0.6 * work + w * 0.03) + pump * 0.06 * work) * v
        + (this.flow.band(w) * 0.22 + this.hose.band(w) * 0.3) * flow * (0.4 + 0.6 * p.push) + this.relief.band(w) * 0.5 * stuck;
      flow += df;
    }
  }
}

/** A piston compressor filling its tank. Far away in a big room it is what makes the room alive */
export class Compressor extends Run {
  static start = { rpm: 860 };
  static rise = 0.05;
  static fall = 0.15;

  make() {
    const { sr, r } = this;
    this.motor = new Wheel(sr, r, [[2, 0.4], [4, 1], [6, 0.2], [8, 0.3]], { top: 26 });
    const tank = [[86, 0.06, 1], [171, 0.05, 0.8], [402, 0.03, 0.5], [890, 0.02, 0.3]];
    this.tank = new Shell(sr, tank);
    this.hum = new Shell(sr, tank, 'tones');
    this.suck = new Filter(sr, 720, 1.2);
    this.turn = 0;
    this.hit = 0;
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.06; }

  run(out, n, dt) {
    const { r, now: p, sr } = this, v = this.spin('v', p.on ? 1 : 0, 0.3, 0.4, dt), fade = Math.exp(-1 / (0.006 * sr));
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1, was = this.turn * 2 | 0;
      this.turn += ((p.rpm / 60) * v) / sr;
      if (this.turn >= 1) this.turn -= 1;
      if ((this.turn * 2 | 0) !== was) this.hit = was ? 1 : 0.72;
      this.hit *= fade;
      const breath = Math.max(0, Math.sin(6.283 * this.turn));
      out[k] =
        (this.tank.run(this.hit * (0.3 + w)) * 0.5 + this.hum.run(this.motor.run((MAINS / 2) * v)) * 0.12
          + this.suck.band(w) * 0.3 * breath * breath)
        * v;
    }
  }
}
