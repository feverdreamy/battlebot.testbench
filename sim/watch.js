// Watches the engine itself. A driven fight tries its last good checkpoint first (server/duelworker.js).
//
// Broken is:
//   a number that is none    a place, a speed or a torque that is not a number
//   through the floor        a machine, or a part that is still on it, beyond the floor, a wall or the lid
//   energy out of nothing    the engine's own step may only lose energy: motors, springs, gas and blows push before it,
//                            and what falling gives is counted. The same goes for teeth and tyres, which only pass on
//                            what turns already. What comes up all the same is added together over a quarter of a second
//
// A squashed tyre that holds something light against a wall pushes it with all its might in every step, and the engine's own
// step takes that away again at once: nothing has moved and nothing was won. So what teeth and tyres gave a body counts only
// as far as the same body still has it after the engine's step.
//
// Small gains are there in every fight: things that lie a little inside each other are pushed apart. What counts is
// whether it could decide something: more than would throw the lighter machine as high as LIFT, and more than SHARE of
// all that moves in the box.

import { GRAVITY, STEP } from './world.js';

const LIFT = 0.5;                    // m
const SHARE = 0.25;
const WINDOW = 0.25;                 // s
const OUT = 0.05;                    // m beyond a face
const CALM = 0.002;                  // m: a step that gives more than lifts the lighter machine by this gives it back, see calm()
const JOLT = 0.25;                   // of what breaks a fight: in the small box what a quarter of a second makes is taken back from there on

export class Watch {
  constructor({ box, machines, all }) {
    Object.assign(this, { box, machines, all });
    this.light = Math.min(...machines.map((m) => m.robot.mass).filter((m) => m > 0), 1e6);
    this.gain = { engine: 0, contact: 0 };          // J out of nothing in the last quarter of a second
    this.most = { engine: 0, contact: 0 };          // the largest share of what would be too much, for whoever looks for faults
    this.broken = null;                             // { t, why, side, link? }. Never infer a link from the wording.
    this.from = 0;
    this.had = [];                                  // J of each body when the stage began, in the order of box.bodies
    this.has = [];                                  // and now
    this.lent = null;                               // what teeth and tyres gave in this step: { up, each: Map body → J }
  }

  /** Before a stage that may not give energy. The engine itself never gets a number that is none: it would not come back. */
  open(height = 0) {
    this.from = this.energy(height);
    [this.had, this.has] = [this.has, this.had];
    if (Number.isFinite(this.from)) return;
    this.lostNumber();
    throw new Error(this.broken.why);
  }

  /** After it. Height counts in the engine's own step only: nothing falls in the others. */
  close(stage, height = 0) {
    const now = this.energy(height), up = now - this.from;
    if (!Number.isFinite(up)) { this.lostNumber(); return; }
    if (stage === 'contact') { this.lent = up > 0 ? { up, each: this.rises() } : { up: 0, each: null }; return; }
    const kept = this.lent ? this.kept() : 0;
    this.count(stage, up);
    if (this.lent) this.count('contact', kept);
    this.lent = null;
  }

  /**
   * A ram of eight tonnes presses an arm on through sheet that is folding, and when that goes stiff again the two lie a hand
   * deep in each other. The engine pushes them apart at once, with all the speed it has: 23 kJ in one step, and both machines
   * flew. So a step that gives energy is taken back as far as it gave: every body goes a part of the way back to the speeds
   * it had before. What moved together keeps its momentum, and the two come apart slowly, over some steps.
   * In the small box it is the same with a bar that sticks a centimetre deep in a pan when the pan is thrown up: 57 J in twelve steps, and the fight was
   * void. There a good part of what breaks a fight has to come together before anybody touches it: what is less is a hard blow, reckoned as well as it can be.
   */
  before() { for (const b of this.box.bodies) { b.velEarly = b.vel; b.angEarly = b.ang; } }

  calm() {
    const up = this.energy(1) - this.from;
    if (!(up > CALM * GRAVITY * this.light)) return;
    if (this.box.place !== 'yard' && !(up + this.gain.engine * (1 - STEP / WINDOW) > JOLT * this.limit())) return;
    const { bodies } = this.box; let all = 0, was = 0, way = 0;                    // J now, before, and of the difference
    for (const b of bodies) {
      if (!b.velEarly) continue;
      const v = [0, 1, 2].map((k) => b.velEarly[k] - b.vel[k]), a = [0, 1, 2].map((k) => b.angEarly[k] - b.ang[k]);
      all += moves(b, b.vel, b.ang); was += moves(b, b.velEarly, b.angEarly); way += moves(b, v, a);
    }
    if (!(way > 0)) return;
    // all + mix s + way s² = all - up, and of the two answers the nearer one
    const mix = was - all - way, root = mix * mix - 4 * way * up, s = Math.min(1, root > 0 ? (-mix - Math.sqrt(root)) / (2 * way) : -mix / (2 * way));
    if (!(s > 0)) return;
    for (const b of bodies) {
      if (!b.velEarly) continue;
      b.vel = b.vel.map((x, k) => x + s * (b.velEarly[k] - x)); b.ang = b.ang.map((x, k) => x + s * (b.angEarly[k] - x)); b.dirty = true;
      b.support?.();
    }
    this.calmed = (this.calmed ?? 0) + 1;
  }

  /** Which bodies have more than when the stage began, and how much. */
  rises() {
    const each = new Map();
    this.box.bodies.forEach((b, k) => { if (this.has[k] > this.had[k]) each.set(b, this.has[k] - this.had[k]); });
    return each;
  }

  /** What teeth and tyres gave out of nothing, less what the engine's step has just taken from the same bodies. */
  kept() {
    let { up } = this.lent;
    if (up > 0) this.box.bodies.forEach((b, k) => { up -= Math.max(0, Math.min(this.lent.each.get(b) ?? 0, this.had[k] - this.has[k])); });
    return Math.max(0, up);
  }

  /** J out of nothing within a quarter of a second that break a fight. */
  limit() { return Math.max(LIFT * GRAVITY * this.light, SHARE * this.energy(0)); }

  count(stage, up) {
    const gain = this.gain[stage] = this.gain[stage] * (1 - STEP / WINDOW) + Math.max(0, up);
    if (gain < 1e-3 * this.light) return;
    const share = gain / this.limit();
    if (share > this.most[stage]) this.most[stage] = share;
    if (share > 1) this.tell(`energy out of nothing: ${Math.round(gain)} J within a quarter of a second`);
  }

  /** J of everything that moves, turns and (height 1) is up in the air. No garbage: this runs a thousand times a second. */
  energy(height) {
    let sum = 0, k = 0;
    for (const b of this.box.bodies) {
      const before = sum;
      const { rot: r, ang: a, vel: v, inertia: n, mass } = b;
      const x = r[0] * a[0] + r[3] * a[1] + r[6] * a[2], y = r[1] * a[0] + r[4] * a[1] + r[7] * a[2], z = r[2] * a[0] + r[5] * a[1] + r[8] * a[2];
      sum += 0.5 * (mass * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
        + x * (n[0] * x + n[1] * y + n[2] * z) + y * (n[3] * x + n[4] * y + n[5] * z) + z * (n[6] * x + n[7] * y + n[8] * z));
      if (height) sum += mass * GRAVITY * b.com[2];
      for (const s of b.spins) sum += 0.5 * s.inertia * s.w * s.w;
      this.has[k++] = sum - before;
    }
    return sum;
  }

  lostNumber() {
    for (const m of this.all) {
      for (const link of m.links) {
        const { body, spin } = link, all = [...body.pos, ...body.quat, ...body.vel, ...body.ang, ...body.com, spin?.w ?? 0];
        if (!all.every(Number.isFinite)) {
          const bad = spin && !Number.isFinite(spin.w) ? link : body.link;
          this.tell(`a number that is none: how ${link.id} of ${m.robot.name ?? 'something in the box'} moves`, m.side, bad);
          return;
        }
      }
    }
    this.tell('a number that is none: how a loose piece moves');
  }

  /** What the electrics want to turn. A torque that is no number would simply not turn, and its machine lose by it. */
  torques(machine, out) {
    if (!out?.torque || this.broken) return;
    for (const link of machine.links) {
      const t = out.torque[link.index], back = out.react?.[link.index];
      if ((t != null && !Number.isFinite(t)) || (back != null && !Number.isFinite(back))) {
        this.tell(`a number that is none: what turns ${link.id} of ${machine.robot.name}`, machine.side, link);
        return;
      }
    }
  }

  /** A body that has got out (Bout.keepIn). Loose pieces are put back and decide nothing. */
  outside(body) {
    if (body.loose) return;
    const m = this.machines.find((one) => one.bodies.includes(body));
    if (!m) return;
    const { com: [x, y, z] } = body, { half, lid } = this.box;
    const where = !Number.isFinite(x + y + z) ? 'nowhere' : z < -OUT ? 'through the floor' : z > lid + OUT ? 'through the lid' : Math.max(Math.abs(x), Math.abs(y)) > half + OUT ? 'through a wall' : 'out of the box';
    this.tell(`${m.robot.name} got ${where}`, m.side, body.link);
  }

  tell(why, side = null, link = null) {
    if (this.broken) return;
    this.broken = { t: Number(this.box.time.toFixed(2)), why, side, ...(link?.parent && { link: link.id }) };
    Watch.last = this.broken;
  }

  static last = null;                 // for the bench, which runs many a bout for one answer: the last time anything broke
}

/** J of a body that moves with v and turns with a (world). */
function moves(b, v, a) {
  const r = b.rot, n = b.inertia, x = r[0] * a[0] + r[3] * a[1] + r[6] * a[2], y = r[1] * a[0] + r[4] * a[1] + r[7] * a[2], z = r[2] * a[0] + r[5] * a[1] + r[8] * a[2];
  return 0.5 * (b.mass * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + x * (n[0] * x + n[1] * y + n[2] * z) + y * (n[3] * x + n[4] * y + n[5] * z) + z * (n[6] * x + n[7] * y + n[8] * z));
}
