// The same machine in the same box, without what a balance test does not need: no electrics, no damage, no blows worked out, no tape. Bodies, joints, floor,
// friction and step are the game's own. The joints get the torque they were told, within what their motor gives at that speed, less the friction of its gear.
// For trying many things quickly; what counts is measured in the whole Bout.
import { Box, STEP, HZ, clamp } from '../world.js';
import { Machine } from '../machine.js';
import { Mech } from './index.js';
import { limitsOf } from '../../core/limits.js';

export class Light {
  constructor({ robots, places, limits = null }) {
    this.box = new Box((limits ?? robots[0].limits ?? limitsOf(robots[0].design ?? robots[0])).arena);
    this.machines = robots.map((r, side) => new Machine(this.box, r, side, places[side]));
    this.all = this.machines;
    this.count = 0;
    this.power = this.machines.map((m) => ({ servos: servosOf(m), batteries: [] }));
    this.mechs = this.machines.map((m, side) => new Mech(m, { power: this.power[side] }));
    this.results = robots.map(() => ({ torque: new Float64Array(64) }));
  }

  get time() { return this.box.time; }
  simulate(seconds) { for (let k = Math.round(seconds * HZ); k > 0; k--) this.step(); }

  step() {
    const { hook } = this;                                                  // hook(name): called after each phase, for bookkeeping
    this.machines.forEach((m, side) => {
      m.readMotion();
      hook?.('read');
      const joints = this.mechs[side].step(STEP), out = this.results[side].torque;
      for (const s of this.power[side].servos) {
        const link = m.links[s.link], j = joints[s.link];
        if (!link.joint || link.loose) continue;
        m.setArmature(link, s.rotor);
        const w = m.w[s.link], q = m.q[s.link], heft = link.body.inertiaAbout(link.axis);
        let t = 0;
        if (j) {
          const k = (j.kp || 0) * STEP + (j.kd || 0);                        // damping as a real drive has it: solved with the motion, not after it
          t = ((j.tau || 0) + (j.kp ? j.kp * (j.q - q) : 0) + (j.kd || 0) * (j.w || 0) - k * w) / (1 + (k * STEP) / heft);
        }
        const most = (s.kt * clamp((s.volts - s.ke * Math.abs(w)) / s.R, 0, s.maxA)) * s.eff;
        t = clamp(t, w > 0 ? -s.peak : -most, w > 0 ? most : s.peak);
        s.I = t / (s.kt * s.eff);
        t -= clamp((w * heft) / STEP, -0.1 * s.dry, 0.1 * s.dry);              // the drive makes up for nine tenths of its friction
        out[s.link] = t;
        m.turnLink(link, t * STEP);
      }
      hook?.('motors');
      m.turnRotors(STEP); m.poseRotors();
    });
    for (const b of this.box.bodies) b.remember();
    for (const m of this.machines) { m.pushPins(STEP); m.markOrbits(STEP); }
    hook?.('pins');
    this.box.step();
    hook?.('solver');
    for (const m of this.machines) { m.tame(); m.keepOrbits(STEP); }
    hook?.('tame');
    this.count++;
  }

  free() { this.box.free(); }
}

// torque: here every joint gets the torque it is told, also those that in the game are sent to an angle (index.js, angles)
function servosOf(machine) {
  return machine.robot.drives.filter((d) => d.type === 'servo').map((d) => {
    const { spec } = machine.robot.items[d.from], fast = (spec.degPerSec * Math.PI) / 180, ke = (0.94 * spec.volts) / fast, eff = spec.eff ?? 0.7;
    return { link: d.to, item: d.from, ok: true, radio: { alive: true }, torque: true, volts: 49, rated: spec.volts, ke, kt: ke, R: spec.R ?? spec.volts / spec.stallA, maxA: spec.stallA, eff, peak: spec.Nm, dry: spec.dry ?? 0.03 * spec.Nm, rotor: spec.inertia ?? 0.001, temp: 0, I: 0, node: { phi: 1 / eff - 1, s: 1 } };
  });
}
