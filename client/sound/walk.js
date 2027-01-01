// A mech, heard: read off the tape like everything in watch.js. Nobody there says "a foot came down" with its speed, so it is measured.
//
//   feet      every body that stands on the floor when the fight begins and is no wheel. Lifted, and down again: one step, as hard as it came down
//   joints    one motor sound for the legs and one for what is above them: how fast the fastest joints turn, and how much of their torque is in use
//   stops     a joint that turned quickly and stands from one moment to the next, at the end of its way
//   falls     the trunk that comes down and is stopped by the floor. A blow against the floor that the physics has told is not heard twice
//
// play(name, told), loop(name, told) as in watch.js.
const HEAVY = 150;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

// Read extension in the parent's frame, in the same units as Watch.arm.
// Keep the scratch pose here so moving a slide needs no allocations.
const position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
const rotation = { set() { return this; }, normalize() {} };
function slide(j, tape, t, dt) {
  const { b, at } = j;
  if (!tape.within?.(b.name, b.parent, t, position, rotation)) { j.at = null; j.fast = 0; return null; }
  const [x, y, z] = b.link.axis ?? [1, 0, 0];
  j.at = 12 * (position.x * x + position.y * y + position.z * z);
  if (at === null || Math.abs(j.at - at) > 2.5) { j.fast = 0; return 0; }
  return (j.at - at) / dt;
}

export class Walk {
  /** f: a fighter of the arena. sole(k): the look of what is lowest on body k */
  constructor(f, { play, loop, sole = () => 'rubber', on = 'floor' }) {
    const mass = f.model.mass ?? 18, big = mass > HEAVY, tall = f.tall ?? 1;
    Object.assign(this, { f, play, loop, sole, on, mass, big, tall, out: new Float64Array(7), feet: null, joints: null, vz: 0, z: null, fell: -9, told: -9, loops: [] });
  }

  // what stands on the floor, from the corners of every body as it was built (arena.js, shape())
  find() {
    const { hulls = [], spins = [] } = this.f, wheels = new Set(spins.filter((s) => s.wheel).map((s) => s.k)), low = Math.min(...hulls.map((h) => Math.min(...h.corners.map((c) => c.z))));
    const down = hulls.filter((h) => h.k !== 0 && !wheels.has(h.k) && Math.min(...h.corners.map((c) => c.z)) < low + 0.03 * this.tall), over = new Map((this.f.bodies ?? []).map((b) => [b.name, b.parent]));
    // an ankle that reaches as low as the foot under it does not step a second time: the last one of a leg is the foot
    const above = new Set(); for (const h of down) for (let n = over.get(h.name), k = 0; n && k < 40; n = over.get(n), k++) above.add(n);
    this.feet = down.filter((h) => !above.has(h.name)).slice(0, 8)
      .map((h) => ({ name: h.name, k: h.k, low: h.corners.filter((c) => c.z < low + 0.05 * this.tall).map((c) => [c.x, c.y, c.z]), h: null, v: 0, up: 0, sole: this.sole(h.k) }));
    const middle = low + 0.45 * this.tall, driven = new Set((this.f.model.drives ?? []).filter((d) => this.big || !/ram|cylinder|valve/.test(d.type)).map((d) => d.to));       // the big rams carry weight through the joints
    this.joints = (this.f.bodies ?? []).filter((b) => b.parent && /hinge|slide|spin/.test(b.link.type) && driven.has(b.link.id) && !b.link.wheel && !(b.link.type === 'spin' && this.gyros().has(b.link.id)))
      .map((b) => ({ b, legs: (b.link.at?.[2] ?? 0) / 1000 < middle, speed: 0, at: null, top: 0.5, load: 0, oil: /ram|cylinder|valve/.test(this.f.model.drives.find((d) => d.to === b.link.id)?.type) }));
  }

  gyros() { return (this.wheels ??= new Set((this.f.model.mech?.gyros ?? []).map((g) => g.wheel))); }

  // the lowest point of a foot, metres over the floor
  height(foot, tape, t) {
    const o = this.out; if (!tape.pose(foot.name, t, o)) return null; const [px, py, pz, x, y, z, w] = o; let low = 1e9;
    for (const [a, b, c] of foot.low) low = Math.min(low, pz + 2 * (x * z - w * y) * a + 2 * (y * z + w * x) * b + (1 - 2 * (x * x + y * y)) * c);
    return low;
  }

  look(tape, t, dt, p, g, still) {
    if (!this.feet && this.f.hulls) this.find();
    if (still || !(dt > 0) || dt > 0.25) { for (const l of this.loops) if (l) l.set({ move: 0, on: still ? 0 : 1 }); this.z = null; this.low = null; this.straining = 0; for (const j of this.joints ?? []) { j.at = null; j.fast = 0; } for (const x of this.feet ?? []) x.h = null; return; }
    this.steps(tape, t, dt); this.falls(t, dt); this.turning(tape, t, dt, p, g);
  }

  steps(tape, t, dt) {
    const s = this.big ? 0.03 : 0.008;                           // m a foot has to be up before it can come down
    for (const x of this.feet ?? []) {
      const h = this.height(x, tape, t), was = x.h; x.h = h; if (h === null || was === null) continue;
      const v = (was - h) / dt; x.up = Math.max(x.up, h); x.v = Math.max(v, x.v * Math.exp(-dt / 0.05));                // the fastest of the last moments: at the floor it is slow already
      if (x.up > s && h < 0.35 * s && t - (x.last ?? -9) > 0.12) {
        const hard = Math.max(0.12, x.v); if (t - this.fell > 0.25) this.play('foot', { mass: this.mass, v: hard, sole: x.sole, on: this.on, who: x.name, at: { x: this.out[0], y: this.out[1], z: 0 } });
        Object.assign(x, { last: t, up: 0, v: 0 });
      } else if (h < 0.35 * s) x.up = 0;
    }
  }

  falls(t, dt) {
    const { z } = this.f.at, was = this.z; this.z = z; if (was === null) { this.vz = 0; return; }
    const v = (z - was) / dt, before = this.down ?? 0; this.vz += (v - this.vz) * Math.min(1, dt / 0.02);
    const least = 0.9 * Math.sqrt(this.tall / 1.3);              // m/s. A crouch is slower
    // the fastest of this way down, until it goes down no more: a big one gives way for half a second, an arm and a knee first, before the floor has it
    this.down = -this.vz < 0.15 * least ? 0 : Math.max(-this.vz, before);
    if (before > least && -this.vz < 0.45 * before && z < 0.62 * this.tall && t - this.fell > 0.8) { this.fell = t; this.low = z; if (t - this.told > 0.25) this.play('topple', { mass: this.mass, v: before, on: this.on }); this.down = 0; }
    if (this.low != null && z > this.low + 0.18 * this.tall && this.vz > 0 && t - this.fell > 0.4) {
      this.low = null; this.play('mech_rise', { is: this.big ? 'big' : 'small' });
    }
  }

  /** The physics has told the same blow against the floor */
  floor(t) { this.told = t; }

  turning(tape, t, dt, p, g) {
    const now = [[0, 0, 0], [0, 0, 0]];
    for (const j of this.joints) {
      const rate = j.b.link.type === 'slide' ? slide(j, tape, t, dt)
        : tape.turning?.(j.b.name, j.b.parent, j.b.link.axis ?? [0, 1, 0], t, j.speed)?.[1];
      if (rate == null) continue;
      const speed = Math.abs(rate), load = g?.load?.[j.b.link.id] ?? (j.oil && g?.oil ? clamp(g.oil.bar / 220) : null) ?? clamp(Math.abs(g?.motors?.[j.b.link.id]?.[0] ?? 0) / (this.big ? 60 : 8)); j.speed = rate;
      j.top = Math.max(speed, j.top * Math.exp(-dt / 20), this.big ? 0.8 : 4); const k = clamp(speed / j.top), sum = now[j.legs ? 0 : 1];
      sum[0] = Math.max(sum[0], k); sum[1] += k; sum[2] = Math.max(sum[2], load);
      if (speed < 0.15 * j.top && (g?.load?.[j.b.link.id] ?? (j.oil ? 0 : load)) > 0.92) sum.strained = true;
      // at the end of its way: fast, and then not at all, in less time than its own motor needs. One that only turns round stands for a moment, not for two pictures
      j.rest = speed < 0.08 * j.top ? (j.rest ?? 0) + dt : 0;
      // A slide's final moving sample can cover just a fraction of a frame.
      // Remember the approach speed during the brief check for a complete stop.
      if (j.b.link.type !== 'slide' || !j.rest || j.rest > 0.025 + dt)
        j.fast = Math.max(speed, (j.fast ?? 0) * Math.exp(-dt / 0.06));
      if (j.fast > 0.5 * j.top && j.rest > 0.025 && t - (j.stopped ?? -9) > 0.6 && t - this.fell > 0.4) { j.stopped = t; this.play('stop', { whole: this.mass, mass: this.mass * 0.08, v: j.fast / j.top, who: j.b.name }); j.fast = 0; }
    }
    this.straining = now.some((a) => a.strained) ? (this.straining ?? 0) + dt : 0;
    if (this.straining > 0.45 && t - (this.strained ?? -9) > 4) {
      this.strained = t; this.play('mech_strain', { is: this.big ? 'big' : 'small' });
    }
    now.forEach(([most, all, load], k) => {
      if (!this.joints.some((j) => (j.legs ? 0 : 1) === k)) return;
      // standing still under its own weight a motor hums and does not turn: that is what `load` alone sounds like
      const l = (this.loops[k] ??= this.loop('joints', { big: +this.big, at: this.f.at, mass: this.mass * (k ? 0.08 : 0.25), move: 0 })), move = clamp(0.7 * most + 0.12 * all);
      l.set({ on: move > 0.03 || load > 0.35 ? 1 : 0, move: Math.max(move, load > 0.35 ? 0.03 : 0) * p, load: clamp(load) });
    });
  }

  stop() { for (const l of this.loops) l?.stop(); this.loops = []; }
}

