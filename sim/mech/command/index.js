// A mech with somebody at the controls: joins a program (actor.js), the balance (../index.js) and a Bout.
//
//   await initSandbox();
//   const bout = new Bout({ robots, brains: [null, null], … });
//   const [a, b] = takeControls(bout);             one Rig for every machine that keeps itself on its feet
//   a.run("await walk('foe', { near: 0.6 }); await to(0.12, { handR: 'foe.head' }, 'strike')");
//   for (…) bout.step();
//
//   rehearse(bout, side, code, { seconds })        the same moment once more in private, and what came of it in words
import { Mech } from '../index.js';
import { Actor } from './actor.js';
import { bodyText } from './manual.js';
import { initSandbox, syntax } from './sandbox.js';

const EVERY = 2;                                                          // engine steps between two wishes: 240 a second, as in Testbench
const NONE = new Map();
const two = (x) => (Math.round(x * 100) / 100).toString();

export class Rig {
  constructor(bout, side, { mech = null, name = null, emit = null } = {}) {
    const machine = bout.machines[side], power = bout.power[side];
    this.bout = bout;
    this.side = side;
    this.machine = machine;
    this.mech = mech ?? bout.mechs?.[side] ?? new Mech(machine, { power });
    this.actor = new Actor(machine, this.mech, { name, props: bout.props, emit: (e) => { this.heard.push({ t: bout.time, ...e }); emit?.({ ...e, side }); } });
    this.actor.power = power;
    this.actor.now = () => bout.time;
    this.actor.hurt = () => bout.damage?.hurtOf?.(machine) ?? 0;
    this.actor.left = () => Math.max(0, this.until - bout.time);
    this.until = Infinity;
    this.heard = [];
    this.logs = [];
    this.count = 0;
  }

  // ---- what Bout calls --------------------------------------------------------------------------

  /** As a driver, 60 times a second: runs the program. Returns what is not a joint: the saw, and what was said. */
  tick() {
    this.actor.tick();
    const says = this.actor.saying === this.told ? undefined : this.actor.saying;
    this.told = this.actor.saying;
    return { set: this.actor.tools, says };
  }

  /** Flywheels, and wheels at the end of legs, that Bout turns. */
  get gyros() { return this.mech.gyros ?? []; }
  get throttles() { return this.mech.throttles ?? NONE; }

  /** As the balance, every engine step. */
  step(dt) {
    if (this.count++ % EVERY === 0) this.mech.want = this.actor.wish(dt * EVERY);
    return this.mech.step(dt);
  }

  // ---- what its owner calls ---------------------------------------------------------------------

  /** Starts a program. Returns null, or what is wrong with it. */
  run(code, o) { return this.actor.run(code, o); }
  stop() { this.actor.stop(); }
  get busy() { return this.actor.brain.busy; }
  get error() { return this.actor.brain.error; }
  dispose() { this.actor.dispose(); }

  /** What this body is, for whoever is going to move it. */
  describe() { return bodyText(this.actor); }
}

/** Puts a Rig on every machine with `mech` in its design. make: (machine, power, side) → another balance than Mech. */
export function takeControls(bout, { make = null, names = [], emit = null } = {}) {
  const rigs = bout.machines.map((m, side) => (m.robot.design?.mech ? new Rig(bout, side, { mech: make?.(m, bout.power[side], side), name: names[side], emit }) : null));
  rigs.forEach((rig, side) => { if (rig) rig.actor.foes = rigs.filter((r, k) => r && k !== side).map((r) => r.actor); });
  bout.mechs = rigs;
  rigs.forEach((rig, side) => { if (rig) bout.pilots[side] = rig; });
  return rigs;
}

/**
 * The same moment once more, in private: both stand where they stand now, as they were built (what has broken since is whole again:
 * a machine that is copied with its damage does not exist yet). The other repeats `foe`, or stands there.
 */
export function rehearse(bout, side, code, { seconds = 15, foe = null, Bout, make = null, each = null } = {}) {
  const places = bout.machines.map((m) => ({ x: m.frame.com[0], y: m.frame.com[1], heading: m.heading() }));
  const copy = new Bout({ robots: bout.machines.map((m) => m.robot), places, brains: [null, null], tape: false, referee: false, loose: false, hurtless: bout.hurtless, seconds: 1e4, seed: 5, limits: bout.limits });
  const rigs = takeControls(copy, { make }), me = rigs[side], other = rigs[1 - side], events = [];
  copy.on?.((e) => events.push(e));
  try {
    copy.simulate(0.25);
    const start = copy.time;
    for (const r of rigs) if (r) r.until = start + seconds;
    if (foe && other) other.run(foe);
    const error = me.run(code);
    const seen = watch(copy, rigs, side);
    if (!error) copy.simulate(seconds, () => { seen.look(); each?.(copy, rigs); return false; });
    return seen.report(error);
  } finally {
    for (const r of rigs) r?.dispose();
    copy.free?.();
  }
}

/** Turns a stretch of a fight into words for the one who moved. */
export function watch(bout, rigs, side) {
  const me = rigs[side], foe = rigs[1 - side], t0 = bout.time, start = { ...me.actor.body() }, near = {}, fast = {};
  let fell = null, foeFell = null, idle = null, most = {};
  const hurt0 = [me, foe].map((r) => (r ? r.actor.hurt() : 0));
  const look = () => {
    const t = bout.time - t0, { mech, actor } = me;
    if (fell === null && (mech.mode === 'fall' || mech.mode === 'down')) fell = t;
    if (foe && foeFell === null && (foe.mech.mode === 'fall' || foe.mech.mode === 'down')) foeFell = t;
    if (idle === null && !me.busy) idle = t;
    for (const h of mech.hands) {
      const p = actor.part(h.name);
      if (!p) continue;
      fast[h.name] = Math.max(fast[h.name] ?? 0, Math.hypot(...p.vel));
      if (!foe) continue;
      for (const name of ['head', 'chest']) {
        const q = foe.actor.part(name);
        if (q) near[h.name] = Math.min(near[h.name] ?? 9, Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1], p.at[2] - q.at[2]));
      }
    }
    for (const [id, share] of Object.entries(mech.state.full)) if (share > (most[id] ?? 0)) most[id] = share;
  };
  const report = (error) => {
    const end = me.actor.body(), out = [], { brain } = me.actor, wrong = error || brain.error;
    if (wrong) out.push(`ERROR in your code: ${wrong}`);
    if (!error) {
      out.push(`You went ${two(Math.hypot(end.x - start.x, end.y - start.y))} m and turned ${Math.round(((end.facing - start.facing + 540) % 360) - 180)} degrees.`);
      out.push(fell === null ? 'You stayed on your feet.' : `You went down after ${two(fell)} s.`);
      if (foe) out.push(foeFell === null ? 'They stayed on their feet.' : `They went down after ${two(foeFell)} s.`);
      const quick = Object.entries(fast).sort((a, b) => b[1] - a[1])[0];
      if (quick) out.push(`Your fastest hand: ${quick[0]}, ${two(quick[1])} m/s.`);
      const close = Object.entries(near).sort((a, b) => a[1] - b[1])[0];
      if (close) out.push(`Closest you came to them: ${close[0]}, ${two(close[1])} m from the middle of the head or the chest.`);
      const now = [me, foe].map((r) => (r ? r.actor.hurt() : 0));
      if (foe) out.push(`Damage: you ${two(100 * (now[0] - hurt0[0]))} %, they ${two(100 * (now[1] - hurt0[1]))} %.`);
      const hard = Object.entries(most).filter(([, x]) => x > 0.97).map(([id]) => id);
      if (hard.length) out.push(`At the limit of what their motors give: ${hard.slice(0, 6).join(', ')}.`);
      if (idle !== null && idle < bout.time - t0 - 1) out.push(`Your program was over after ${two(idle)} s of ${two(bout.time - t0)}. After that you only stand there.`);
      const said = me.mech.state.said.slice(-3);
      if (said.length) out.push(`Your balance says: ${said.join('; ')}.`);
    }
    if (brain.logs.length) out.push(`Your log: ${brain.logs.join(' | ').slice(0, 900)}`);
    return out.join('\n');
  };
  return { look, report };
}

export { initSandbox, syntax, Actor };
