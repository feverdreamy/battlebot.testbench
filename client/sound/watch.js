// What the tape shows without saying it. Nothing there says "the tyres slip" or "the hammer goes up": it has to be read off how fast
// things turn and move. One Watch for each machine of a fight; look() once a frame, note() for every event that has a sequel.
//
//   tyres      their edge is faster than the machine: they slip, and squeal when that begins
//   floor      a machine on its side or its back that slides
//   arms       a hinge or a slide that is driven: servo, hammer, ram, and the sigh of a flipper that sinks back
//   legs       one step for every foot of a crank
//   harm       a rotor that is out of balance, a dry bearing, a belt that slips, a live wire that spits, gas that leaks
//   rub        a weapon that stays on the metal: grinding, or sawing when it has many teeth
//   mech       its feet, its joints and its falls: walk.js
//   leaks      steam and oil, from the moment the tape says they begin until it says they have ended
//
// It plays through the two doors it is given: play(name, told) and loop(name, told). Loops are made the first time they are needed.
import { ease } from './dsp.js';
import { Walk } from './walk.js';

const TAU = Math.PI * 2, HEAVY = 150;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const LASTS = 0.27;                                              // s: blows of the same two parts that are closer than that are one touch
const SAW = 10;                                                  // teeth: from here on it cuts and does not beat

// tape.within() wants something with set(): the parts of three.js are not needed for that
const place = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); return this; } });
const turned = () => ({ set() { return this; }, normalize() { return this; } });

export class Watch {
  /** f: a fighter of the arena. rotors: [{ s: its spin, teeth, kind }]. play, loop: see above */
  constructor(f, { rotors = [], wheels = [], play, loop, material = () => 'steel', sole }) {
    const mass = f.model.mass ?? 13, driven = new Map((f.model.drives ?? []).map((d) => [d.to, d]));
    Object.assign(this, { f, rotors, wheels, play, loop, material, mass, big: mass > HEAVY, loops: new Map(), last: new Map(), harm: new Map(), slip: 0,
      arcs: -9, leaks: false, rub: null, row: null, steam: new Set(), jets: new Map(), yaw: null, turn: 0 });
    // the model says it is a mech. One that does not say so and has seven driven joints is one as well: heard as seven hammers it is a noise
    const mech = !!f.model.mech || (f.bodies ?? []).filter((b) => b.parent && b.link.type === 'hinge' && driven.has(b.link.id)).length > 6;
    this.walk = mech ? new Walk(f, { play, loop, sole, on: mass > HEAVY ? 'yard' : 'floor' }) : null;
    // the joints of a mech are one machine and not twenty arms: walk.js. Its rams are arms
    this.arms = (f.bodies ?? []).filter((b) => b.parent && /hinge|slide/.test(b.link.type) && driven.has(b.link.id) && (!mech || /ram|cylinder|valve/.test(driven.get(b.link.id).type)))
      .map((b) => ({ b, drive: driven.get(b.link.id), speed: 0, at: null, low: 1e9, high: -1e9, from: 0, way: 0, top: 0, told: false, up: false, p: place() }));
    // both cranks of one side carry the same legs: one of them is enough. feet: how many legs hang on it
    const cranks = (f.spins ?? []).filter((s) => s.walks && !s.rides), legs = (f.spins ?? []).filter((s) => s.rides).length, sides = new Map();
    for (const s of cranks) { const k = Math.sign(s.link.at?.[1] ?? 0); if (!sides.has(k)) sides.set(k, s); }
    this.cranks = [...sides.values()].map((s) => ({ s, feet: Math.max(1, Math.round(legs / Math.max(1, sides.size)) || 2), was: null }));
  }

  // at most once in `gap` seconds of the tape
  once(what, t, gap) { if (t - (this.last.get(what) ?? -9) < gap) return false; this.last.set(what, t); return true; }

  // a machine that keeps running while `hard` is over nothing. name: which one, key: when there are several of a name
  keep(name, hard, told = {}, key = name) {
    let l = this.loops.get(key); if (!l && !(hard > 0.03)) return;
    if (!l) this.loops.set(key, (l = this.loop(name, { at: this.f.at, ...told, on: 0 })));
    if (hard > 0.03) l.set({ ...told, hard, on: 1 }); else if (l.told.on) l.set({ on: 0 });
  }

  /** tape, t: now, dt: how much of it has gone by, p: how much lower everything is in slow motion, g: its gauge */
  look(tape, t, dt, p, g, still) {
    this.walk?.look(tape, t, dt, p, g, still);
    if (still || !(dt > 0)) { for (const l of this.loops.values()) if (l.told.on) l.set({ on: 0 }); return; }
    const { f } = this, q = f.quat, up = q ? 1 - 2 * (q.x * q.x + q.y * q.y) : 1, v = Math.min(20, f.speed ?? 0); this.told = { slow: p }; this.turns(q, dt);
    this.tyres(t, dt, v, up, g); this.floor(t, v, up); for (const a of this.arms) this.arm(a, tape, t, dt, g);
    this.steps(t, up); this.harmed(t, g); this.rubbing(t);
  }

  // how fast it turns on the spot, as m/s of one track against the other
  turns(q, dt) {
    if (!q) return; const yaw = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z)), was = this.yaw; this.yaw = yaw; if (was === null) return;
    const by = Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was)) / dt; this.turn += (Math.abs(by) * 0.6 * (this.f.size ?? 1) - this.turn) * clamp(dt / 0.15);
  }

  tyres(t, dt, v, up, g) {
    if (!this.wheels.length) return;
    // a wheel in the air turns as fast and has nothing to do: its motor says so
    const slips = (s) => { const load = g?.load?.[s.link?.id]; return Math.max(0, Math.abs(this.f.turns(s.name)?.speed ?? 0) * s.radius - v - 0.7) * (load === undefined ? 1 : clamp((load - 0.06) / 0.12)); },
      to = up > 0.6 ? clamp(Math.max(...this.wheels.map(slips)) / 2.5) : 0;
    if (to > 0.35 && this.slip < 0.15 && !this.big && this.once('squeal', t, 4)) this.play('tyre_squeal', { louder: -4 + 5 * to });
    this.slip += (to - this.slip) * clamp(dt / 0.06);
  }

  floor(t, v, up) {
    const { z } = this.f.at, low = this.lowest = Math.min(this.lowest ?? 9, z), lies = up < 0.35 && z < low + 0.14 * (this.big ? 6 : 1) && v > 0.25 && this.standing() < 2;
    // a machine that tumbles is not one that slides: it has to go on for a moment
    if (!lies) this.lay = t; const long = t - (this.lay ?? t);
    this.keep('scrape', lies && long > 0.12 ? clamp(v / 2.5) : 0, { ...this.told, v: Math.min(3, v), mass: this.mass * 0.3, material: this.material(), louder: this.big ? 0 : -6 });
  }

  // How many wheels reach the floor with their edge: a machine that is built to drive on its back as well rolls there and does not slide
  standing() {
    const { quat: q, com, at } = this.f; if (!q || !com) return 0;
    const high = (x, y, z) => 2 * (q.x * q.z - q.w * q.y) * x + 2 * (q.y * q.z + q.w * q.x) * y + (1 - 2 * (q.x * q.x + q.y * q.y)) * z;
    return this.wheels.filter(({ link, radius }) => {
      if (!link?.at) return false; const [x, y, z] = link.at.map((v) => v / 1000), lean = high(...(link.axis ?? [0, 1, 0]));
      return at.z + high(x - com.x, y - com.y, z - com.z) - radius * Math.sqrt(Math.max(0, 1 - lean * lean)) < (this.big ? 0.03 : 0.008);
    }).length;
  }

  // hinges have a speed on the tape between two bodies; what slides is measured by how far it is out
  arm(a, tape, t, dt, g) {
    const { b, drive, p } = a; let now = null, speed = 0;
    if (b.link.type === 'hinge') { const turn = tape.turning?.(b.name, b.parent, b.link.axis ?? [0, 1, 0], t, a.speed); if (!turn) return; [now, speed] = turn; } else {
      if (!tape.within?.(b.name, b.parent, t, p, turned())) return; const [x, y, z] = b.link.axis ?? [1, 0, 0];
      now = (p.x * x + p.y * y + p.z * z) * 12; speed = a.at === null ? 0 : (now - a.at) / dt;           // 80 mm of a slide count like a radian
    }
    if (a.at === null || Math.abs(now - a.at) > 2.5) { Object.assign(a, { at: now, low: now, high: now, speed }); return; }
    Object.assign(a, { at: now, low: Math.min(a.low, now), high: Math.max(a.high, now) });
    const fast = Math.abs(speed), was = Math.abs(a.speed), gas = /ram|cylinder|valve/.test(`${drive.type}`), sprung = drive.type === 'spring'; a.speed = speed; a.still ??= t;
    if (this.big) {
      // it hisses as fast as it goes, again while it goes on, and arrives. A ram that throws something is told by its valve (gas)
      const load = g?.load?.[b.link.id] ?? 0.4; a.quick = Math.max(fast, (a.quick ?? 0) * Math.exp(-dt / 0.04));
      // one that walks moves ten rams at once and never stops: that is the pump (sound.js, parts), and only a quick or loaded one is heard for itself
      const walks = !!this.walk, from = walks ? 0.6 : 0.2;
      if (fast > from && !(gas && fast > 6) && (was <= from ? this.once(b.name, t, walks ? 1.4 : 0.7) : this.once(b.name, t, walks ? 3 : 1.7)) && (!walks || this.once('ram', t, 0.7)))
        this.play('ram_move', { speed: clamp(0.8 + 0.25 * fast, 0.8, 1.25), louder: 6 * clamp(fast / 1.5) + 4 * load - (walks ? 13 : 7), who: b.name });
      if (!walks && a.quick > 0.7 && fast < 0.08 && this.once(`stop ${b.name}`, t, 0.8)) { this.play('stop', { whole: this.mass, mass: Math.max(50, this.mass * 0.08), v: clamp(a.quick / 3), who: b.name }); a.quick = 0; }
      return;
    }
    if (gas || sprung) {                                         // it was thrown up, the event says so. Here it comes down again
      const out = Math.abs(now - (a.rest ??= now)) / Math.max(0.3, a.high - a.low);        // it lies down when a fight begins
      if (out > 0.45) a.up = true;
      if (a.up && out < 0.12) { a.up = false; if (gas && this.once(b.name, t, 0.5)) this.play('flipper_reset', {}); }
      return;
    }
    // One stroke is a way in one direction. An arm that trembles under its load turns round every few hundredths of a second and gets nowhere:
    // only one that has really gone somewhere is heard, a blow as a swing and the rest as the motor that moves it
    const way = Math.sign(speed); if (way !== a.way || fast < 0.3) Object.assign(a, { way, from: now, top: 0, told: false });
    a.top = Math.max(a.top, fast); const gone = Math.abs(now - a.from);
    if (!a.told && (gone > 0.4 || (gone > 0.25 && a.top < 9))) {
      a.told = true; const swings = a.top > 9;
      if (this.once(b.name, t, swings ? 0.35 : 0.9)) this.play(swings ? 'hammer_swing' : 'servo_move', { louder: swings ? 5 * clamp(a.top / 30) - 2 : 0 });
      a.shut = swings ? 0 : t;
    }
    // it wanted to go on and cannot, and stays there: a jaw that has something in it
    if (fast > 0.6 || !((g?.load?.[b.link.id] ?? 0) > 0.7)) a.still = t;
    if (a.shut && t - a.still > 0.12 && t - a.shut < 1.5) { a.shut = 0; if (this.once('jaw', t, 4)) this.jaw(); }
  }

  jaw() { this.play('clamp_close', { whole: this.mass }); this.play('groan', { louder: -10, in: 0.5 }); }

  steps(t, up) {
    // A crank is an estimate for old walkers. On Surtr we can measure the
    // soles directly, so counting the crank too would play each stride twice.
    if (up < 0.4 || this.walk?.feet?.length) return;
    for (const c of this.cranks) {
      const angle = this.f.turns(c.s.name)?.angle; if (!Number.isFinite(angle)) continue;
      const step = Math.floor((angle * c.feet) / TAU), was = c.was; c.was = step; if (was === null || step === was) continue;
      if (this.once('foot', t, 0.09)) this.play('foot_steel', { louder: clamp(Math.abs(c.s.speed) / 12) * 4 - 3, who: c.s.name });
    }
  }

  harmed(t, g) {
    const rpm = (link) => (Math.abs(this.f.turns(`${this.f.side}:${link}`)?.speed ?? 0) * 60) / TAU;
    for (const [link, h] of this.harm) {
      const now = rpm(link);
      if (h.bent) this.keep('shaking', clamp(h.bent), { ...this.told, rpm: now }, `shaking ${link}`);
      if (h.dry) this.keep('bearing', clamp(h.dry), { ...this.told, rpm: now }, `bearing ${link}`);
    }
    // a belt squeals while its motor pulls hard and what it drives is far too slow
    for (const { s } of this.rotors) {
      const belt = (this.belts ??= new Set((this.f.model.drives ?? []).filter((d) => d.type === 'belt').map((d) => d.to))).has(s.link.id); if (!belt) continue;
      const top = Math.max(s.peak ?? 0, 1), pulls = clamp(((g?.amps ?? 0) / (this.big ? 500 : 120) - 0.45) * 3), turns = Math.abs(this.f.turns(s.name)?.speed ?? 0) / top;
      this.keep('slipping', turns > 0.02 && turns < 0.45 ? pulls * (1 - turns / 0.45) : 0, this.told, `slipping ${s.name}`);
    }
    this.keep('arc', t < this.arcs ? clamp((this.arcs - t) / 0.15) * (this.short ? 1 : 0.6) : 0, { ...this.told, big: this.short ? 1 : 0 });
    // boiling out of a hole, oil out of a hose: for as long as the tape says so. A stopped pump throws nothing
    this.keep('steam', this.steam.size ? 0.9 : 0, this.told);
    this.keep('jet', this.jets.size && (g?.oil?.bar ?? 100) > 8 ? clamp((g?.oil?.bar ?? 100) / 180, 0.25, 1) : 0, { ...this.told, at: [...this.jets.values()][0] ?? this.f.at });
    this.keep('leak', this.leaks && (g?.gas ?? 1) > 0.02 ? clamp(0.25 + 0.75 * (g?.gas ?? 0.6)) : 0, this.told);
  }

  // hard: how much is taken off. It goes down again by itself when no blow comes any more
  rubbing(t) {
    // a saw as tall as a person is heard before it touches anything
    if (this.free === undefined) this.free = this.big ? this.rotors.find((x) => x.teeth >= SAW) ?? null : null;
    const r = this.rub, on = r && t < r.until, hard = on ? r.hard * ease((r.until - t) / 0.1) : 0;
    if (this.free && (!on || r.teeth >= SAW)) {
      const rpm = (Math.abs(this.f.turns(this.free.s.name)?.speed ?? 0) * 60) / TAU;
      this.keep('saw', Math.max(hard, 0.1 * clamp(rpm / 300)), { ...this.told, big: 1, rpm }); if (on) return;
    }
    if (!r) return; const saw = r.teeth >= SAW;
    this.keep('grind', saw ? 0 : hard, { ...this.told, material: r.material, at: r.at }); this.keep('saw', saw && !this.free ? hard : 0, { ...this.told, material: r.material, rpm: r.rpm ?? 3000, at: r.at });
    if (!on && r.until < t - 1) this.rub = null;
  }

  /** The physics itself says that something grinds: level 0..1.5, every step, 0 when it is over */
  grind(level, at, t, told = {}) { if (level > 0.02) this.rub = { ...told, hard: clamp(level, 0, 1.5), at, until: t + 0.18, teeth: told.teeth ?? 0, material: told.material ?? 'steel' }; }

  /**
   * A blow of this machine's weapon, or against it -> true when it belongs to a touch that goes on: then its own sound is nearly nothing.
   * e: the event, told: { material, teeth, rpm } of the rotor that strikes
   */
  touch(e, told) {
    const pair = `${e.by}:${e.with} ${e.on}:${e.item}`, r = this.row;
    if (!/bite|skid|slam|pierce/.test(e.how ?? '') || !told) return false;
    if (!r || r.pair !== pair || e.t - r.t > LASTS) { this.row = { pair, t: e.t, n: 1, J: e.J, from: e.t }; return false; }
    const usual = r.J; Object.assign(r, { t: e.t, n: r.n + 1, J: r.J * 0.7 + e.J * 0.3 });
    if (r.n < 4) return false;
    const hard = clamp(Math.sqrt(r.J / (4 * (this.mass / 13))), 0.15, 1.2);
    this.rub = { ...told, hard, at: Array.isArray(e.at) ? { x: e.at[0], y: e.at[1], z: e.at[2] } : e.at ?? this.f.at, until: e.t + LASTS };
    return e.J < 3 * usual;                                     // against those before it, or a blow would be measured by itself
  }

  /** What an event leaves behind. link: which part of the machine turns there */
  note(e, link) {
    const key = e.wire ?? e.item ?? '';
    if (e.e === 'steam') { if (e.on) this.steam.add(key); else this.steam.delete(key); }
    if (e.e === 'spray' && /oil/.test(e.of ?? '')) { if (e.on) this.jets.set(key, this.f.at); else this.jets.delete(key); }
    if ((e.e === 'hit' || e.e === 'form') && e.how === 'floor') this.walk?.floor(e.t);
    const why = `${e.why ?? ''} ${e.how ?? ''}`, set = (k, v) => { if (link) this.harm.set(link, { ...this.harm.get(link), [k]: Math.max(v, this.harm.get(link)?.[k] ?? 0) }); };
    if (e.e === 'drive' && /bent/.test(why)) set('bent', clamp(0.45 + (Number(/bent ([\d.]+)/.exec(why)?.[1]) || 1) / 5));
    if (e.e === 'drive' && /seized/.test(why)) set('dry', 1);
    if (e.e === 'hurt' && /rotor|blade|shaft|tooth|disc|bar/i.test(`${e.part ?? ''} ${e.item ?? ''}`) && /bent|cracked|broken/.test(why)) set('bent', 0.5);
    if (e.e === 'hurt' && /bearing/i.test(`${e.part ?? ''} ${e.item ?? ''}`)) set('dry', 0.6);
    if (e.e === 'spark') { this.arcs = e.t + 0.75; this.short = !!e.big; }
    if (e.e === 'hurt' && /leak/.test(why)) this.leaks = true;
    if (e.e === 'gone' || (e.e === 'off' && link)) this.harm.delete(link);
  }

  /** The tape is somewhere else now. What ran out there is said again, or not: nothing goes on that nobody has started */
  jump() { this.last.clear(); this.arcs = -9; this.steam.clear(); this.jets.clear(); this.yaw = null; this.turn = 0; for (const a of this.arms) a.at = null; if (this.walk) Object.assign(this.walk, { fell: -9, told: -9, z: null, down: 0, low: null, strained: -9, straining: 0 }); for (const x of this.walk?.feet ?? []) Object.assign(x, { h: null, up: 0, last: -9 }); }

  /** Which loops an event will need, a moment before it is there */
  static before(e) {
    const why = `${e.why ?? ''} ${e.how ?? ''}`;
    if (e.e === 'drive') return /bent/.test(why) ? ['rotor_damaged'] : /seized/.test(why) ? ['bearing_bad'] : [];
    if (e.e === 'hurt') return [...(/leak/.test(why) ? ['gas_leak'] : []), ...(/bearing/i.test(e.part ?? e.item ?? '') ? ['bearing_bad'] : [])];
    if (e.e === 'spark') return ['arc'];
    if (e.e === 'steam' && e.on) return ['gas_leak']; if (e.e === 'spray' && /oil/.test(e.of ?? '') && e.on) return ['relief_valve'];
    return e.e === 'fire' ? ['fire_small', 'fire_big'] : [];
  }

  stop() { for (const l of this.loops.values()) l.stop(); this.loops.clear(); this.walk?.stop(); }
}
