// Tools with a motor that somebody holds: driver, drill, grinder, spray can, soldering iron.
import { Crackle, Filter, Shell, Wander, Wheel, clamp, ease } from '../dsp.js';
import { STUFF, bodyOf, notesOf, stuffOf, wakes } from '../matter.js';
import { MAINS, Run, part } from './run.js';

/** What the piece adds when a tool works on it: a few of its own notes, kept short by the vise */
export function pieceShell(sr, r, material, size, { count = 9, last = 0.013, lo = 250, hi = 9000, shape = 'plate' } = {}) {
  const of = stuffOf(material), all = notesOf(bodyOf({ material: of, size, shape })).filter((n) => n.f > lo && n.f < hi), out = [];
  for (let k = 0; k < count && all.length; k++) {
    const n = all[Math.floor(all.length * ((k + r()) / count))];
    out.push([n.f, r.vary(last, 0.5) * (STUFF[of].hue + 0.3) * (1000 / (n.f + 500)) ** 0.3, 0.5 + r()]);
  }
  return new Shell(sr, out.length ? out : [[900, 0.01, 1]]);
}

const HARD = {
  hard: 1.35, titanium: 1.3, steel: 1, iron: 0.9, brass: 0.75, copper: 0.7, aluminium: 0.62, carbon: 0.6, clear: 0.4, plastic: 0.3,
  wood: 0.35, rubber: 0.15
};
export const hardness = (material) => HARD[stuffOf(material)] ?? 0.8;

/**
 * A cordless drill or driver. rpm: of the spindle without load. touch 0..1: how hard it works. slip 0..1: the torque clutch lets go.
 * cut 1: a drill bit in the material, 0: only turning a screw.
 */
export class Drill extends Run {
  static start = { rpm: 1300, touch: 0, slip: 0, cut: 1, material: 'steel', size: 0.15, whine: 1 };
  static glide = { rpm: 0.07, touch: 0.035, slip: 0.004 };
  static rise = 0.012;
  static fall = 0.05;

  make(p) {
    const { sr, r } = this;
    this.gear = r.vary(17, 0.08);                                // motor turns for one of the spindle
    this.motor =
      new Wheel(sr, r, [[1, 0.5], [2, 0.6], [3, 0.35], [5, 0.2], [6, 0.22], [10, 0.12], [13, 0.2], [26, 0.08]], { top: 460, uneven: 0.22 });
    this.box =
      new Shell(sr,
        [[r.vary(640, 0.08), 0.012, 0.8], [r.vary(1180, 0.08), 0.01, 1], [r.vary(2350, 0.08), 0.007, 0.8],
          [r.vary(4100, 0.08), 0.005, 0.4]],
        'tones');
    this.air = new Filter(sr, 3400, 0.7); this.piece = pieceShell(sr, r, p.material, p.size);
    this.chips = new Crackle(sr, r, { lo: 2200, hi: 7600, last: 0.003 }); this.feel = new Wander(sr, r, 0.45, 1, 7);
    this.clutch =
      new Shell(sr,
        [[r.vary(1500, 0.1), 0.012, 0.9], [r.vary(2900, 0.1), 0.009, 1], [r.vary(4700, 0.1), 0.006, 0.7], [r.vary(310, 0.1), 0.02, 0.7]]);
    this.edge = 0; this.ball = 0;
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.06; }

  run(out, n, dt) {
    const { r, now } = this, p = now, hard = hardness(p.material), v = this.spin('v', p.on ? 1 - 0.24 * p.touch : 0, 0.05, 0.035, dt),
      turns = (p.rpm / 60) * v;
    let [touch, dTouch] = this.line('touch', n), [slip, dSlip] = this.line('slip', n);
    this.motorHz = turns * this.gear; this.air.set(1800 + 9 * this.motorHz);
    const loud = 0.25 + 0.75 * v, cut = p.cut * this.feel.run(n), lips = turns * 2, soft = 1 / (0.4 + hard);
    for (let k = 0; k < n; k++) {
      const noise = r() * 2 - 1, m = this.motor.run(this.motorHz * (1 - 0.25 * slip * this.dip()));
      const rough = 1 + 0.5 * touch * m;
      let y =
        (this.box.run(m * (0.16 + 0.12 * touch) * p.whine + noise * 0.1) * 1.5 + m * 0.05 * p.whine + this.air.band(noise) * 0.07 * rough)
        * loud;
      if (cut > 0.01 && touch > 0.01) {
        this.edge += lips / this.sr; if (this.edge > 1) this.edge -= 1;
        const bite = 0.55 + 0.45 * Math.abs(1 - 2 * this.edge), g = touch * cut * bite;
        y += this.piece.run(noise * g * soft) * 0.55 + this.chips.run(260 * touch * v, 1.5 * touch * hard ** 0.5);
      }
      if (slip > 0.02) y += this.ratchet(slip);
      out[k] = y; touch += dTouch; slip += dSlip;
    }
  }

  // the balls of the clutch jump out of their seats and back: about twenty-three times a second
  dip() { return this.ball < 0.3 ? 1 : 0; }

  ratchet(slip) {
    this.ball += (23 * (0.8 + 0.4 * slip)) / this.sr; let hit = 0;
    if (this.ball >= 1) { this.ball -= 1; hit = this.r.between(4.6, 7) * slip; }
    return this.clutch.run(hit);
  }
}

/** Angle grinder: a howling little motor, its bevel gear, and the disc on the metal. touch 0..1 */
export class Grinder extends Run {
  static start = { rpm: 11000, touch: 0, material: 'steel', size: 0.2 };
  static glide = { touch: 0.03 };
  static rise = 0.01;
  static fall = 0.08;

  make(p) {
    const { sr, r } = this;
    this.arm =
      new Wheel(sr, r, [[1, 0.7], [2, 0.42], [3, 0.2], [4, 0.12], [5, 0.08], [9, 0.2], [11, 0.24], [18, 0.07], [22, 0.08]],
        { top: 640, uneven: 0.1 });
    this.disc = new Wheel(sr, r, [[1, 0.4], [2, 0.3], [3, 0.12]], { top: 200 });
    this.box = new Shell(sr, [[r.vary(560, 0.06), 0.012, 0.7], [r.vary(1390, 0.06), 0.008, 1], [r.vary(2900, 0.06), 0.005, 0.7]], 'tones');
    this.air = new Filter(sr, 2900, 0.6); this.grit = new Filter(sr, 5200, 0.8); this.low = new Filter(sr, 900, 0.7);
    this.piece = pieceShell(sr, r, p.material, p.size, { count: 12, last: 0.016, lo: 700, hi: 11000 });
    this.press = new Wander(sr, r, 0.55, 1, 5);
    this.skip = new Wander(sr, r, 0, 1, 90);
    this.new = 0;
  }

  get awake() { return this.want.on > 0 || (this.v ?? 0) > 0.05; }

  run(out, n, dt) {
    const { r, now: p } = this, v = this.spin('v', p.on ? 1 - 0.17 * p.touch : 0, 0.22, 0.75, dt), arm = (p.rpm / 60) * 3.35 * v,
      hum = (MAINS * 2) / this.sr;
    // touching down it bounces: the first moments of contact come and go with the disc
    if (this.want.touch > 0.02 && this.was.touch < 0.05) this.new = 1; this.new *= Math.exp(-dt / 0.11);
    let [touch, dTouch] = this.line('touch', n);
    const push = this.press.run(n), hop = this.new, hard = hardness(p.material), loud = v ** 1.5;
    this.air.set(700 + 2600 * v); this.grit.set(3300 + 2600 * hard); this.hum = (this.hum ?? 0);
    for (let k = 0; k < n; k++) {
      this.hum += hum; if (this.hum > 1) this.hum -= 1;
      const w = r() * 2 - 1, a = this.arm.run(arm), d = this.disc.run((p.rpm / 60) * v),
        torque = 1 - 0.13 * Math.abs(Math.sin(Math.PI * this.hum));
      const bite = clamp(touch * push * (1 + 0.55 * d) * (1 - hop * (this.skip.run() > 0.45 ? 1 : 0)));
      let y = (this.box.run(a * 0.3 * (1 + 0.5 * bite) + w * 0.03) + a * 0.05 + this.air.band(w) * 0.16 + d * 0.03) * loud * torque;
      if (bite > 0.001) {
        const g = bite * loud; y += this.piece.run(w * g) * 0.32 + this.grit.band(w) * g * 0.3 + this.low.band(w) * g * 0.13 * (1 + d);
      }
      out[k] = y; touch += dTouch;
    }
  }
}

/** Paint out of a can: a cone of noise with a faint whistle, denser when it is close to the piece. near 0..1 */
export class Spray extends Run {
  static start = { near: 0.6 };
  static rise = 0.018;
  static fall = 0.035;

  make() {
    const { sr, r } = this;
    this.high = new Filter(sr, 5200, 0.55);
    this.mid = new Filter(sr, 1500, 0.8);
    this.tip = new Filter(sr, r.vary(7600, 0.1), 6);
    this.hand = new Wander(sr, r, 0.75, 1, 1.6);
    this.spit = new Wander(sr, r, 0.7, 1, 45);
  }

  run(out, n) {
    const { r, now: p } = this, g = this.hand.run(n), start = 1 + 0.9 * Math.exp(-this.age / 0.03);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1;
      out[k] = (this.high.band(w) * 0.8 + this.mid.band(w) * 0.3 * p.near + this.tip.band(w) * 0.12) * g * start * this.spit.run();
    }
  }
}

/** Solder and flux on a hot iron: a rush of tiny bubbles that thins out. wet 0..1: how much flux there is, set it again for fresh solder */
export class Sizzle extends Run {
  static start = { wet: 1 };
  static glide = { wet: 0.02 };
  static rise = 0.004;
  static fall = 0.12;

  make() {
    const { sr, r } = this;
    this.fine = new Crackle(sr, r, { lo: 3800, hi: 11000, last: 0.0016, spread: 2 });
    this.coarse = new Crackle(sr, r, { lo: 1500, hi: 4200, last: 0.004, spread: 4 });
    this.hiss = new Filter(sr, 6800, 0.7);
    this.boil = new Wander(sr, r, 0.35, 1, 11);
    this.left = 1;
  }

  set(p) { if (p?.wet > (this.want?.wet ?? 0) + 0.01 || p?.fresh) this.left = 1; return super.set(p); }

  run(out, n, dt) {
    const { r, now: p } = this; this.left *= Math.exp(-dt / 0.75);
    const g = p.wet * (0.12 + 0.88 * this.left) * this.boil.run(n);
    for (let k = 0; k < n; k++) {
      const w = r() * 2 - 1;
      out[k] = this.fine.run(1500 * g + 30, 0.9 * Math.sqrt(g)) + this.coarse.run(70 * g, 1.1 * g) + this.hiss.band(w) * 0.07 * g;
    }
  }
}

/**
 * Hand tools that rub: file, hacksaw, sandpaper, a cloth. stroke: speed of the hand in m/s, press 0..1, pitch: metres from tooth to tooth
 */
export class Rub extends Run {
  static start = { stroke: 0, press: 0.7, pitch: 0.0008, material: 'steel', size: 0.15, tool: 'file' };
  static glide = { stroke: 0.02 };
  static rise = 0.01;
  static fall = 0.03;

  make(p) {
    const { sr, r } = this, soft = p.tool === 'cloth' || p.tool === 'sand' || p.tool === 'brush';
    this.piece = pieceShell(sr, r, p.material, p.size, { count: 10, last: 0.018, lo: 350, hi: 8000 });
    this.tool =
      new Shell(sr,
        p.tool === 'saw' ? [[420, 0.05, 0.6], [1130, 0.04, 0.8], [2160, 0.03, 0.8], [3400, 0.02, 0.5]] : soft
          ? [[500, 0.004, 0.6], [1900, 0.003, 0.5]]
          : [[r.vary(860, 0.1), 0.02, 0.6], [r.vary(2300, 0.1), 0.025, 1], [r.vary(4300, 0.1), 0.02, 0.8]]);
    this.skin = new Filter(sr, 2500, 0.6); this.soft = soft; this.teeth = r(); this.rough = new Wander(sr, r, 0.5, 1, 40);
  }

  run(out, n) {
    const { r, now: p, soft } = this, [v0, dv] = this.line('stroke', n); let v = v0;
    const f = p.tool === 'cloth' ? 1300 : p.tool === 'sand' ? 3600 : 2600;
    this.skin.set(f * (0.6 + 0.8 * clamp(Math.abs(v))));
    const g0 = p.press * this.rough.run(n);
    for (let k = 0; k < n; k++) {
      const speed = Math.abs(v), hz = speed / p.pitch; this.teeth += (hz * (1 + 0.5 * (r() - 0.5))) / this.sr;
      let hit = 0; if (this.teeth >= 1) { this.teeth -= 1; hit = r.between(0.4, 1.4); }
      const w = r() * 2 - 1, g = g0 * Math.min(1, speed * 2.4), skin = this.skin.band(w) * g;
      out[k] = soft ? skin * 0.5
        : (this.piece.run((hit * 5 + w * 0.5) * g) * 0.4 + this.tool.run((hit * 4 + w * 0.3) * g) * 0.32 + skin * 0.22);
      v += dv;
    }
  }
}

export { ease, part, wakes };
