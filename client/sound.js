// What the fight sounds like, from the tape. The sounds themselves come from sound/ (see sound/README.md), worked out or recorded; this
// file knows the tape and says which, how hard and where.
//
//   motors and weapons   follow the speeds on the tape, so a rotor that bites drops in pitch by itself
//   blows                come from what was struck and what struck it: material, size, weight and energy. The tape is read half a second
//                        ahead, so that a blow is ready when it is seen, and of many at once only those are chosen that can be told apart
//   what breaks          sound/events.js, one line for each kind of event
//   what nobody says     sound/watch.js: tyres that slip, arms, legs, what drags and grinds, a bearing that runs dry
//   the evening          sound/evening.js: what it shows without calling for a sound. What it calls for: cue()
//   the crowd            waits, holds its breath, winces, groans and cheers. It stays far under the machines
//
// Nothing starts, and no recording is loaded, before the person has clicked or pressed a key somewhere on the page.
import { desk } from './sound/index.js';
import { fileOf, needs, soon } from './sound/files.js';
import { gain } from './sound/dsp.js';
import { felt, heard } from './sound/events.js';
import { engineLike, engineName, engineOf } from './sound/steady.js';
import { Evening } from './sound/evening.js';
import { Watch } from './sound/watch.js';
import { hardness } from './sound/matter.js';
import { SHOTS } from './sound/shots.js';

const TAU = Math.PI * 2, HEAVY = 150;                             // kg: from here on it is a fight of the big ones
const beforeBell = (act) => ['entrance', 'faceoff', 'dark', 'lamps'].includes(act);

// A name painted on the trunk is no fist. Use the struck parts and their actual joints.
export function limbBlow(fighters, e, by, on) {
  if (!by || !on || /floor|wall|bite|pierce|cut|skid/.test(e.how)) return;
  function contact(side, part) {
    const model = fighters[side]?.model, link = model?.links?.[part.link], m = model?.mech;
    if (!link) return;
    if (link.type === 'spin' || /tooth|teeth|blade|saw|drum|cutter/i.test([part.kind, part.name, link.id].join(' '))) return 'weapon';
    if (!m) return;
    const facts = m.facts ?? m;
    for (const group of [facts.hands, facts.feet]) for (const chain of Object.values(group ?? {}))
      if ((chain.links ?? [chain.link ?? chain]).includes(link.id)) return 'limb';
  }
  const target = e.on ?? e.side, attacker = contact(e.by ?? 1 - target, by), hit = contact(target, on);
  if (attacker === 'limb' && hit !== 'weapon') return hit === 'limb' ? 'mech_block' : 'mech_punch';
}

const UNDER = -9;                                                 // dB. Two engines at work must leave room for a blow
const SAVAGE = 0.9;                                               // of 1: 1000 J for 13 kg
const GLANCES = 0.7;                                              // of 1, hardness: 270 J for 13 kg. A blow that hard is a blow, also when it glances off
const AHEAD = 3, KEPT = 6;                                        // s: how early the recording of a rare sound is fetched, and how long it stays
const PEOPLE = { wait: -47, tense: [-60, 18] };                   // LUFS of the hall: waiting, and restless from nothing to 18 dB more
// dB more or less by where the evening is. While machines run the hall stays well under them; without them it would hardly be there. In the dark before the
// lamps everybody holds their breath. Nobody talks into the words of the two, and the replay is the blow alone
const HALL = { entrance: 9, faceoff: 2, dark: -16, lamps: -6, fight: 0, over: 11, replay: -14, words: 19, wreck: 18, done: 8 }, SPEAKS = -9;
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x)), rnd = (a, b) => a + (b - a) * Math.random();
const STUFF =
  [[/titan/, 'titanium'], [/tungsten|black-oxide|ground/, 'hard'], [/^steel/, 'steel'], [/copper/, 'copper'], [/brass/, 'brass'],
    [/alum|magn/, 'aluminium'], [/poly/, 'clear'], [/glass/, 'glass'], [/carbon|fibre/, 'carbon'], [/ply|maple/, 'wood'],
    [/rubber|foam|tpu|vinyl/, 'rubber']];
const stuff = (look) => STUFF.find(([re]) => re.test(look ?? ''))?.[1] ?? 'plastic';
const sizes = new WeakMap();                                      // how big a part is, in metres (meshes are in millimetres)

export class Sound {
  static speak = null;                                            // the little horns of a machine, see toot()

  constructor() {
    this.desk = desk();
    this.hot = new Map();
    this.gaps = new Map();
    this.live = false;
    this.loops = [];
    this.held = false;
    this.crowdOn = null;
    this.wait = [];
    this.excited = 0;
    this.wild = 0;
    this.queue = [];
    this.ready = new WeakMap();
    this.said = newTalk();
    this.now = 0;
    this.evening = new Evening(this);
    this.more = null;                                             // (event) => [{ name, told, after }]: what a page knows beside sound/events.js
    this.wake = () => { if (this.live && !this.on) this.open(); };
    for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, this.wake, true);
  }

  get quiet() { return this.desk.quiet; }
  mute() { return this.desk.mute(); }

  set(arena) { this.arena = arena; this.jump(); this.strip(); }

  start() { this.live = true; if (navigator.userActivation?.hasBeenActive) this.open(); }

  open() {
    if (this.on || !this.desk.start()) return; this.on = true; this.before = this.desk.place_;
    this.desk.setStage('fight'); this.desk.room(this.big ? 'yard' : 'box', { hands: false }); this.door();
  }

  // The door of the box slides shut and the bolts go home, while the two are introduced
  async door() {
    if (this.arena?.night) { this.intro = true; this.desk.files.want('door', ['crowd_murmur', 'crowd_hush', { name: 'crowd_clap', many: 1 }, 'crowd_wait', 'arena_door', 'hoist', 'arena_lock', 'start_light', 'crowd_tense']); return; }      // an evening has its own doors, and says when
    const { files } = this.desk, intro = () => this.on && this.arena?.phase === 'intro' && !this.arena.paused; if (!intro()) return;
    const from = this.desk.now; await files.want('door', ['arena_door', 'arena_lock', 'start_light']);
    if (intro() && this.desk.now - from < 2) { this.play('arena_door'); this.play('arena_lock', { in: 1.35 }); }
    files.want('door', []);
  }

  get big() { return Math.max(0, ...(this.arena?.fighters ?? []).map((f) => f.model.mass ?? 0)) > HEAVY; }

  // --- machines ------------------------------------------------------------------------------------------------------

  build() {
    this.built = true; this.desk.setStage('fight'); this.desk.room(this.big ? 'yard' : 'box', { hands: false });
    this.loops = this.arena.fighters.map((f) => {
      const weapons = [], wheels = [], mass = f.model.mass ?? 13;
      for (const s of f.spins) if (!s.walks && !s.rides) (s.wheel || s.radius < 0.022 ? wheels : weapons).push(s);
      const rotors = weapons.slice(0, 4).map((s) => ({ s, loop: this.rotor(f, s, mass), gear: motorOf(f, s.link).gear, teeth: teethOf(f.built, s) })),
        m = motorOf(f, wheels[0]?.link);
      const drive = this.desk.loop('drive', { at: f.at, gear: m.gear, poles: m.poles, brushed: m.brushed, mass });
      const watch = new Watch(f, { rotors, wheels: wheels.filter((s) => s.wheel), material: () => stuff(f.model.items.find((i) => (i.mass ?? 0) > 0.2)?.look),
        sole: (k) => { const under = f.model.items.filter((i) => i.link === k).map((i) => stuff(i.look)); return under.includes('rubber') ? 'rubber' : under[0] ?? 'steel'; },
        play: (name, told) => { if (name === 'topple') this.react(clamp(0.35 + 0.15 * told.v, 0.4, 0.9), 'ooh'); return this.play(name, { at: { ...f.at }, ...told }); }, loop: (name, told) => this.desk.loop(name, told) });
      return { f, rotors, wheels, drive, watch, gear: m.gear, extra: new Map() };
    });
    this.wants();
  }

  // Of what turns only the speeds that these two reach. The tape knows how fast that is; while it is still being written it is asked again
  wants() {
    const top = (s) => ((this.arena.tape?.peak?.get(s.name) ?? 0) * 60) / TAU,
      rotors = this.loops.flatMap((m) => m.rotors.map(({ s, loop, gear }) => {
        const rpm = Math.max(top(s) * 1.05, 2500); return { kind: loop.told.kind, top: rpm, motor: rpm * gear };
      })), wheels = Math.max(3000, ...this.loops.flatMap((m) => m.wheels.map((s) => top(s) * m.gear)));
    this.desk.files.want('fight', needs(this.arena.fighters.map((f) => f.model), rotors, wheels));
  }

  rotor(f, spin, mass) {
    const { link, radius } = spin, m = motorOf(f, link), gyro = gyroOf(f, link);
    return this.desk.loop('rotor', { kind: kindOf(f, spin, mass),
      at: f.at, rpm: 0, radius, teeth: teethOf(f.built, spin), mass: clamp(link.mass ?? mass * 0.12, 0.2, 400),
      poles: m.poles, gear: m.gear, motor: m.kind === 'engine' ? 0 : 1, louder: gyro ? -7 : radius < 0.05 ? -5 : mass > HEAVY ? -3 : 0,
    });
  }

  machines(still, dt = 0) {
    const { desk: d } = this, gauge = this.arena.tape?.gauge?.(this.now), p = d.pitch;
    this.loops.forEach((m, k) => {
      const g = gauge?.[k], amps = g?.amps ?? Object.values(g?.motors ?? {}).reduce((a, x) => a + Math.abs(x?.[0] ?? 0), 0),
        turns = (s) => Math.abs(m.f.turns(s.name)?.speed ?? 0) / TAU, half = m.f.model.mass > HEAVY ? 500 : 120;
      for (const { s, loop } of m.rotors) loop.set({ slow: p, rpm: still ? 0 : turns(s) * 60 * p, load: clamp(amps / half) });
      const fast = m.wheels.map(turns),
        side = (odd) => {
          const l = fast.length > 2 ? fast.filter((_, i) => i % 2 === odd) : [fast[odd] ?? fast[0] ?? 0];
          return l.reduce((a, x) => a + x, 0) / Math.max(1, l.length);
        };
      m.watch.look(this.arena.tape, this.now, dt, p, g, still);
      // when the tape is over and nobody has stopped the picture, whatever still turns has lost its power
      if (!still) m.fast = m.rotors.map(({ s }) => turns(s) * 60);
      else if (!this.held && this.over) { for (const rpm of m.fast ?? []) if (rpm > 3000) this.play('rotor_rundown', { at: m.f.at, rpm }); m.fast = null; }
      m.drive.set({ slow: p, slip: still ? 0 : m.watch.slip, left: still ? 0 : side(0) * p, right: still ? 0 : side(1) * p,
        load: clamp((m.rotors.length ? 0.4 : 1) * amps / (half / 2)) * (still ? 0 : 1) });
      this.bigger(m, g, p, still);
    });
  }

  // What only the big machines have -> [[key, machine of sound/runs.js, what it is told]]. The gauge of a tape says what moves:
  //   engines [{ item, rpm, load, on }]   oil { bar }   tyres [bar, …]
  // and the model what it is: which engine, how much its pump can do, wheels or tracks. A gauge may also say all of it itself, by the name of
  // the part: engines, pumps, tracks, tyres { name: { … } }, in the words of runs.js
  parts(m, g) {
    const out = [], { f } = m, { items = [], drives = [], mass } = f.model, line = (id) => f.built?.byId.get(id)?.spec ?? items.find((i) => i.id === id);
    for (const [field, name] of [['engines', 'engine'], ['pumps', 'hydraulics'], ['tracks', 'tracks'], ['tyres', 'tyres']])
      if (g[field] && !Array.isArray(g[field])) for (const [id, told] of Object.entries(g[field])) out.push([`${field} ${id}`, name, told]);
    let turn = 0;                                                // 0..1: how fast what drives the pump turns
    if (Array.isArray(g.engines)) for (const { item, rpm = 0, load = 0, on = rpm > 100 } of g.engines) {
      const known = engineOf(line(item)); turn = Math.max(turn, on ? clamp(rpm / known.most) : 0);
      out.push([`engines ${item}`, 'engine', { ...known, rpm, load, throttle: load, on: on ? 1 : 0 }]);
    }
    if (g.oil) {
      const most = Math.max(0, ...items.filter((i) => /pump/i.test(i.kind)).map((i) => i.spec?.bar ?? 0)) || 200, amps = clamp((g.amps ?? 0) / 300), runs = Math.max(turn, amps);
      // what flows is what moves: the fastest ram, or the joints of a mech. A pump that only holds its pressure idles
      const moves = Math.max(0, ...(m.watch?.arms ?? []).map((a) => clamp(Math.abs(a.speed) / 1.5)), ...(m.watch?.walk?.joints ?? []).map((j) => clamp(Math.abs(j.speed) / Math.max(0.8, j.top))));
      out.push(['pumps oil', 'hydraulics', { on: g.oil.bar > 3 && (runs > 0.05 || !g.engines) ? 1 : 0, push: clamp(g.oil.bar / most, 0, 1.1), turn: runs || 0.5, flow: clamp(0.18 + 0.82 * moves), size: 2, over: m.watch?.walk ? 7 : 0 }]);     // with legs the pump is what carries it: it follows every joint
    }
    const wheels = m.wheels.filter((s) => s.wheel), belts = drives.some((d) => d.type === 'track'); if (!(mass > HEAVY) || (g.tyres && !Array.isArray(g.tyres)) || (g.tracks && !Array.isArray(g.tracks))) return out;
    const v = belts ? f.speed ?? 0 : Math.max(0, ...wheels.map((s) => Math.abs(f.turns(s.name)?.speed ?? 0) * s.radius));
    if (belts || wheels.length) out.push([belts ? 'tracks all' : 'tyres all', belts ? 'tracks' : 'tyres', { v, on: v > 0.05 || (belts && m.watch?.turn > 0.08) ? 1 : 0, ...(belts ? { turn: m.watch?.turn ?? 0, dry: 0.35 + 0.5 * clamp((m.watch?.turn ?? 0) / 0.8) } : { slip: m.watch?.slip ?? 0 }) }]);
    return out;
  }

  // Each is switched off when the gauge no longer mentions it
  bigger(m, g, p, still) {
    if (!g) return;
    const named = new Set();
    for (const [key, name, told] of this.parts(m, g)) {
      const idle = name === 'engine' && !this.held && !this.arena?.paused && beforeBell(this.arena?.act);
      const now = { ...told, slow: p, on: still && !idle ? 0 : told.on ?? 1 };
      if (idle) Object.assign(now, { rpm: told.idle ?? told.rpm, load: 0.08, throttle: 0, over: this.speaking ? 0 : 16 });
      for (const k of ['rpm', 'v']) if (now[k]) now[k] *= p;
      if (!m.extra.has(key))
        m.extra.set(key, this.desk.loop(name, { at: m.f.at, mass: m.f.model.mass, quick: 1, louder: UNDER + (now.over ?? 0), ...now }));
      const loop = m.extra.get(key); loop.set({ ...now, louder: UNDER + (now.over ?? 0) + (this.evening?.own(m.f.side) ?? 0) }); named.add(key);
      // `ran`: at the last moment that moved. After a pause nobody turns a key
      if (name === 'engine' && !still) { if (loop.ran !== undefined && !loop.ran !== !now.on) this.engine(m, told, now.on); loop.ran = now.on; }
    }
    for (const [key, loop] of m.extra) if (!named.has(key)) loop.set({ on: 0 });
  }

  // one that starts or stops while everybody listens. The tape says so with an event (start, stall, dead: sound/events.js), and then it has made its noise
  // already, or will in a moment: the gauge comes ten times a second. Only an older tape has nothing but the gauge
  engine(m, told, on) {
    const near = (t) => Math.abs((t ?? -9) - this.now) < 2, name = engineName(told); if ([name, 'engine_dies'].some((n) => near(this.gaps.get(`${n} ${m.f.side}`)))) return;
    if ((this.arena?.tape?.events ?? []).some((e) => e.side === m.f.side && near(e.t) && /^(start|stall|dead)$/.test(e.e))) return;
    if (!on && told.hurt > 0.5) this.play('engine_dies', { at: m.f.at });
    else this.play(name, { is: on ? 'start' : 'stop', speed: engineLike(told) ? 1 : 1.18, at: m.f.at });
  }

  // while the picture stands still nothing burns, also behind the result
  flames(still) {
    const fires = (f) => f.burning.filter((b) => b.fire).length, hot = this.arena.fighters.filter(fires), on = hot.length && !still ? 1 : 0;
    if (!on && !this.burn?.told.on) return;
    // fuel burns as a pool, everything else as a fire
    this.burn ??= this.desk.loop(this.big && hot[0].model.items?.some((i) => /engine|fuel/i.test(`${i.kind} ${i.name}`)) ? 'burning' : 'fire', { on: 0 });
    const size = clamp(0.3 + 0.2 * hot.reduce((a, f) => a + fires(f), 0));
    this.burn.set({ on, ...(hot.length ? { at: hot[0].at, size, hard: size } : {}) });
  }

  // --- once a frame --------------------------------------------------------------------------------------------------

  update(t, dt, real, rate) {
    this.now = t; if (!this.on || !this.arena?.fighters) return; if (!this.built) this.build();
    const still = this.held || !(dt > 0); this.desk.listen(this.arena.camera); this.desk.slow(rate || 1);
    if (this.queue.length) {
      const due = this.queue.filter((q) => q.t <= t);
      if (due.length) { this.queue = this.queue.filter((q) => q.t > t); for (const q of due) this.play(...q.args); }
    }
    if (this.intro && this.arena.act === 'fight') {
      this.intro = false; this.desk.files.want('door', []);
      const l = this.crowdOn?.crowd_murmur;
      if (l) { l.g.gain.setTargetAtTime(0, this.desk.now, 0.16); l.source.stop(this.desk.now + 0.9); delete this.crowdOn.crowd_murmur; }
    }
    this.machines(still, dt); this.flames(still); this.crowd(real); this.evening.step(real); this.ahead(t, rate || 1);
  }

  // Blows that are about to be seen are worked out now, and the recordings of what is rare are fetched
  ahead(t, rate) {
    const { events } = this.arena.tape ?? {}, from = this.arena.done; if (!events || !(from >= 0)) return;
    for (let k = from; k < events.length && k < from + 60 && events[k].t < t + 0.5 * Math.max(0.4, rate); k++)
      if (events[k].e === 'hit') this.look(events[k]);
    // in slow motion a hard blow is seen coming for a second or two: everything else goes down before it, or it would have to shout over its own run-up
    // The one blow that the director slows down lands at full speed: there the breath before it is short, and so it is before every savage one
    const slowed = rate < 0.6 ? null : this.arena.director?.slow?.(t), reach = rate < 0.6 ? 1.4 * rate : 0.5;
    for (let k = from; k < events.length && k < from + 60 && events[k].t < t + reach; k++) {
      const blow = events[k].e === 'hit' && this.ready.get(events[k]), hard = blow ? hardness(blow.told.energy, blow.told.whole ?? 13) : 0;
      if (rate < 0.6 ? hard > GLANCES : slowed && Math.abs(events[k].t - slowed.t) < 0.01) { this.desk.await((events[k].t - t) / rate, clamp((hard - 0.5) * 2.2), rate < 0.6 ? 1.3 : 0.5); break; }
      if (hard > SAVAGE) { this.desk.await((events[k].t - t) / rate, 0.6, 0.35); break; }
    }
    if (this.desk.now - (this.looked ?? -9) < 0.25) return;
    this.looked = this.desk.now; this.fetch(events, from, t);
  }

  // They are kept for a few seconds, so that the next one of the same kind does not wait either
  fetch(events, from, t) {
    const { now, files } = this.desk; let row = 0, last = null;
    const end = () => { for (const is of ['huge', 'knockout']) add({ name: 'crowd_cheer', is }); },
      // of what is long only two variations, and other ones each time it comes up
      add = (told) => {
        const one = typeof told === 'string' ? { name: told } : told, key = `${one.name} ${one.is ?? ''}`, was = this.hot.get(key);
        this.hot.set(key, { until: now + KEPT, wish: was?.wish ?? (LONG.test(one.name) ? { many: 2, turn: (this.turns = (this.turns ?? 0) + 1), ...one } : told) });
      };
    for (let k = from; k < events.length && k < from + 400 && events[k].t < t + AHEAD; k++) {
      const e = events[k];
      if (e.e === 'hit') {
        const { told, name, slid } = this.blowOf(e) ?? {}; if (!told) continue;
        for (const wish of soon({ ...told, slow: this.arena.director?.rate?.(e.t) ?? 1 })) add(wish);
        if (slid || (name === 'scrape' && told.skid)) add('skid');
        // four blows of the same two parts, close together, are the beginning of something that grinds
        row = last && last.item === e.item && last.with === e.with && e.t - last.t < 0.27 ? row + 1 : 0; last = e;
        if (e.how === 'crush') add('clamp_close');
        const w = row >= 3 && this.weaponOf(e); if (w) add(w.teeth >= 10 ? 'saw_cut' : /alumin/.test(w.material) ? 'grind_aluminium' : 'grind_steel');
      } else {
        for (const { name, told } of this.heard(e)) { const wish = fileOf(name, told); if (wish) add(wish); }
        for (const name of Watch.before(e)) add(name);
        if (e.e === 'bell') end();
      }
      if ((felt(e, this.machineOf(e.side ?? e.on))?.[0] ?? 0) >= 0.8) add({ name: 'crowd_cheer', is: 'huge' });
    }
    // the last seconds before the bell on a tape that is known to its end
    if (this.arena.tape?.ended && t > this.arena.tape.length - AHEAD) { add('rotor_rundown'); end(); }
    for (const [name, { until }] of this.hot) if (until < now) this.hot.delete(name);
    const asked = [...this.hot.keys()].sort().join(); if (asked !== this.asked) { this.asked = asked; files.want('soon', [...this.hot.values()].map((h) => h.wish)); }
    if (!this.arena.tape?.ended || !this.sure) { this.sure = !!this.arena.tape?.ended; this.wants(); }
  }

  // every noise an event makes but the blow itself. after: seconds on the tape, sound takes 3 ms a metre in the yard
  heard(e) { return [...heard(e, this.machineOf(e.side ?? e.on)), ...(this.more?.(e) ?? []).map(({ name, told = {}, after = 0 }) => ({ name, told, late: after }))]; }

  machineOf(side) {
    const f = this.arena.fighters[side], spec = (id) => f?.built.byId.get(id)?.spec;
    return { mass: f?.model.mass ?? 13, spec, size: (id) => sizeOf(f?.built.byId.get(id)) };
  }

  // the rotor a blow comes from -> { teeth, material: of what it is in, rpm }, or null when it was no rotor
  weaponOf(e) {
    for (const [side, id, other] of [[e.by ?? 1 - (e.on ?? 0), e.with, [e.on, e.item]], [e.on ?? e.side, e.item, [e.by, e.with]]]) {
      const m = this.loops[side], link = this.spec(side, id)?.spec.link, r = m?.rotors.find(({ s }) => s.k === link); if (!r) continue;
      return { side, teeth: r.teeth, material: stuff(this.spec(...other)?.spec.look), rpm: (Math.abs(m.f.turns(r.s.name)?.speed ?? 0) * 60) / TAU };
    }
    return null;
  }

  // every blow is looked at once, however many come in one picture -> it, made or being made, or null when it is left out
  look(e) { if (!this.ready.has(e)) this.ready.set(e, this.prepared(e)); return this.ready.get(e); }

  prepared(e) {
    const blow = this.blowOf(e), then = this.arena.director?.rate?.(e.t) ?? 1, heard = blow && this.thin(e, blow, then);
    if (!heard) return null;
    Object.assign(blow.told, heard); return { ...blow, made: this.desk.prepare(blow.name, blow.told, then) };
  }

  // Thirty blows in a second are one long noise. What an ear cannot tell from the blow before it is left out, and what follows closely is
  // short and without its weight, or the lowest octaves run into one another. -> { louder, short: 0..1 } or null. rate: how fast the
  // picture will run, so what is far apart in slow motion is all heard. Only this is one blow at any speed: a tap, and within 20 ms on the
  // tape one ten times as hard. It would take the surprise away
  thin(e, { told }, rate) {
    const J = e.J, { said } = this, whole = told.whole ?? told.mass / 0.15, gap = (e.t - said.t) / rate, since = e.t - (said.from ?? said.t),
      held = said.J * (gap < 0.25 ? 1 : 0), early = this.ready.get(said.e) && !(said.e.t <= this.now);       // it can still be taken back
    said.list = said.list.filter((t) => e.t - t < rate);
    if (early && J > said.J && (since / rate < 0.06 || (since < 0.02 && J > 10 * said.J))) {                 // the harder of two at once
      this.ready.set(said.e, null); said.list.pop();
    } else if (J * 6 < held || (gap < 0.045 + 0.008 * said.list.length && J < 3 * said.J)) return null;
    else said.from = e.t;
    const lately = said.list.length;
    // and a machine that scrapes along the wall with fifty little knocks is not heard fifty times as well
    const small = (J * 13) / whole < 30; said.small = said.small * 0.5 ** ((e.t - said.t) / 15) + (small ? 1 : 0);
    const more = J > 3 * said.J || gap > 0.4 ? 0.3 : 1; Object.assign(said, { t: e.t, J, e }); said.list.push(e.t);
    return {
      louder: (told.louder ?? 0) - (small ? Math.min(7, 1.6 * Math.log2(1 + said.small / 5)) : 0), short: more * clamp((lately - 1) / 4)
    };
  }

  // --- one-off noises ------------------------------------------------------------------------------------------------

  // late: seconds on the tape
  play(name, told = {}, late = 0) {
    if (this.held || !this.on) return null; if (late > 0.004) { this.queue.push({ t: this.now + late, args: [name, told] }); return null; }
    return this.desk.play(name, told);
  }

  // What the evening asks for (client/show/stage.js, stage.sound.play). The horn brings the hall with it. A lamp group is a large relay, its springs and the
  // frame it hangs on; the lift is a chain hoist, and it is locked by the bolts of the box. Neon may record any of them: a file of that name takes over
  cue(name, told = {}, late = 0) {
    const own = this.desk.files.kinds?.(name)?.length > 0, large = this.big, back = -this.desk.duckOf('work');      // these belong to the shop, which is turned down while there is a fight
    if (name === 'horn') { this.over = false; this.buzzer('start'); return null; }
    if (name === 'end_horn') { if (!this.over) this.buzzer('end'); return null; }
    if (name === 'cheers') { this.cheers(told.k); return null; }
    if (own) return this.play(name, told, late);
    if (name === 'contactor') return this.play('contactor', { size: large ? 0.5 : 0.28, ...told }, late);
    if (name === 'hoist') return this.play('hoist', { seconds: 3, mass: large ? 2500 : 90, link: 0.02, louder: back + 8, ...told }, late);
    if (name === 'hoist_lock') return this.play('hoist_lock', { mass: this.arena?.fighters?.[0]?.model.mass, ...told }, late);
    // the gate of the yard is no sliding door of a box
    if (name === 'arena_door' && large) return this.play('gate', { seconds: 1.6, ...told }, late);
    if (name === 'voice') return this.speech(told, late);
    return this.play(name, told, late);
  }

  // Something of the workshop that is heard beside a fight: hands, plastic, levers. It would be turned down with the shop. late: s of the clock on the wall,
  // for before the bell the tape stands still
  near(name, told = {}, late = 0) { return this.play(name, { ...told, louder: (told.louder ?? 0) - this.desk.duckOf(SHOTS[name]?.group ?? 'work'), in: late }); }

  // What the two say to each other is said to be heard: it does not wait for the purse of the workshop, and the hall keeps quiet meanwhile. Whoever sits in
  // a cab speaks through its loudspeaker
  speech(told, late) {
    this.desk.purse = Math.max(this.desk.purse, 2.5); const cab = this.arena?.stage?.people?.some((p) => p?.place === 'cab' && p.worker?.name === told.who);
    const one = this.play('voice', { ...told, louder: Math.max(told.louder ?? 0, -this.desk.duckOf('voices')) + (this.big && this.arena?.act === 'faceoff' ? 13 : 4), ...(cab ? { speaker: true } : {}) }, late); if (one && !one.over) this.speaker = one;
    return one;
  }
  get speaking() { const s = this.speaker; if (s && (s.over || (s.from !== undefined && this.desk.now > s.from + s.seconds))) this.speaker = null; return !!this.speaker; }

  spec(side, id) { return this.arena.fighters[side]?.built.byId.get(id); }

  /** What a hit on the tape sounds like: { name, told }, or null when it is too soft to hear */
  blowOf(e) {
    const J = Math.max(0, e.J ?? 0), side = e.on ?? e.side;
    if (J < 1.5) return null;
    const on = this.spec(side, e.item), by = this.spec(e.by ?? 1 - (e.on ?? 0), e.with),
      whole = this.arena.fighters[side]?.model.mass ?? 13, k = hardness(J, whole);
    const limb = limbBlow(this.arena.fighters, e, by?.spec, on?.spec);
    const slid = e.how === 'skid' ? {
      name: 'scrape',
      told: {
        seconds: 0.18 + 0.35 * k, material: stuff(on?.spec.look), mass: whole * 0.15, ground: whole > HEAVY ? 'concrete' : 'steel',
        louder: 14 * (k - 0.6), skid: k > 0.35
      }
    } : null;
    if (slid && k < GLANCES) return slid;
    const glass = /glass|window|windscreen|lamp/i.test(`${on?.spec.look} ${on?.spec.name}`) ? 1 : 0,
      sheet = /panel|door|bonnet|roof|sheet/i.test(on?.spec.name ?? '') ? 1 : 0.6;
    if (whole > HEAVY && k > 0.62 && J > 2500) return { name: 'crash', told: { whole, energy: J, glass, sheet, limb } };
    // a weapon that glances off with that much has hit all the same, and slides on afterwards: 28 Ns are 28 Ns
    return {
      name: 'hit', slid,
      told: {
        limb, energy: J * (e.how === 'crush' ? 0.4 : slid ? 0.6 : 1), whole, touch: e.how,
        how: e.how === 'floor' || e.how === 'wall' ? e.how : /ram|butt|crush/.test(e.how ?? '') ? 'ram' : 'blade',
        material: stuff(on?.spec.look), mass: clamp(on?.spec.mass ?? whole * 0.05, 0.01, whole), size: sizeOf(on),
        by: by ? stuff(by.spec.look) : 'floor', byMass: by?.spec.mass, bySize: by && sizeOf(by), on: whole > HEAVY ? 'yard' : 'floor'
      }
    };
  }

  event(e) {
    if (!this.on || !this.arena?.fighters) return;
    const f = this.arena.fighters[e.side], m = this.machineOf(e.side ?? e.on),
      at = Array.isArray(e.at) && e.e !== 'wire' && e.e !== 'drive' ? { x: e.at[0], y: e.at[1], z: e.at[2] } : f ? { ...f.at } : null;
    if (e.e === 'hit') this.blow(e, at);
    // a blow that breaks five things at once is one crash and not five. The gap is on the tape, so nothing is lost in slow motion
    for (const { name, told, late } of this.heard(e)) {
      const key = `${name} ${e.side}${late < 0.1 ? '' : ' after it'}`; if (e.t !== undefined && e.t - (this.gaps.get(key) ?? -9) < (GAP[name] ?? 0)) continue;
      // slowed down, the air of a flipper lasts twice as long and would stand over the blow it leads to
      const quieter = name === 'gas' && this.desk.pitch < 0.6 ? 4 : 0;
      this.gaps.set(key, e.t); this.play(name, { at: name === 'beat' ? null : at, quieter, ...told }, late);
    }
    this.loops[e.side]?.watch?.note(e, e.link ?? f?.links?.[this.spec(e.side, e.items?.[0] ?? e.item)?.spec.link]?.id);
    const people = felt(e, m); if (people) this.react(...people);
  }

  blow(e, at) {
    const told = this.weaponOf(e), goes = told && this.loops[told.side]?.watch?.touch(e, told), blow = this.look(e);
    // while a weapon stays on the metal the loop says so, and the single knocks step back into it
    if (blow) this.play(blow.name, { ...blow.told, at, ready: blow.made, quieter: goes ? 9 : 0 });
    if (blow?.slid && !goes) this.play(blow.slid.name, { ...blow.slid.told, at });
    const hurt = e.on ?? e.side, mass = this.machineOf(hurt).mass; if (this.loops[hurt]?.watch?.walk) this.evening.struck(hurt, e.Ns ?? Math.sqrt(2 * (e.J ?? 0) * mass * 0.3), mass);
    if (this.said.e === e) this.said.e = null;                   // heard: a harder one cannot take its place any more
    if (e.how === 'crush' && e.J > 20 && e.t - (this.jaw ?? -9) > 1.8) { this.jaw = e.t; this.play('clamp_close', { at, whole: this.machineOf(e.on).mass }); }
  }

  /** From the physics of what lasts (arena: fight/grind.js): level 0 to 1.5, every step. at: where */
  grind(level, at) {
    const m = this.loops.find((x) => x.rotors.length) ?? this.loops[0]; if (!this.on || !m?.watch) return;
    const near = at && this.loops.filter((x) => x.rotors.length).sort((a, b) => far(a.f.at, at) - far(b.f.at, at))[0], who = near ?? m;
    who.watch.grind(level, at && { x: at.x ?? at[0], y: at.y ?? at[1], z: at.z ?? at[2] }, this.now, { teeth: who.rotors[0]?.teeth ?? 0, material: 'steel' });
  }

  /** The small horns and bells that a machine wears. Sound.speak is the function that works them out: it comes with them */
  toot({ what, at, word }) {
    const { desk: d } = this; if (!this.on || this.held || word === 'off' || !Sound.speak || !d.at) return;
    this.tooted ??= {}; if (this.tooted[what] > d.now) return;   // three knocks in a row are one honk
    const { side, near } = d.hear(at, 4.5, 'fight'), pan = d.node('StereoPanner', { pan: side }); pan.connect(d.groups.fight.bus);
    this.tooted[what] = d.now + 0.6 * Sound.speak(what, { audio: d.at, node: d.node.bind(d), to: pan, noise: d.noise(), gain: 0.5 * gain(near), pitch: d.pitch });
  }

  buzzer(kind) {
    if (!this.on) return;
    if (kind === 'tick') { this.play('beat', { light: true }); return; }
    // a knockout has its own horn in it
    const out = kind === 'end' && /knock|out/.test((this.arena.result ?? this.arena.tape?.result)?.how ?? ''); this.over = kind === 'end';
    this.play(kind !== 'end' ? 'horn' : out && this.desk.files.kinds('knockout').length ? 'knockout' : 'hornEnd');
    this.wait.push({ in: out ? 0.6 : 0.35, do: () => { if (kind === 'end') this.voices('cheer', out ? 2 : 1); this.excited = kind === 'end' ? 1 : 0.6; } });
  }

  // --- people --------------------------------------------------------------------------------------------------------

  round(buffer) {
    const { desk: d } = this, source = d.node('BufferSource', { buffer, loop: true }), g = d.node('Gain', { gain: 0 });
    source.connect(g).connect(d.groups.crowd.bus); source.start(0, Math.random() * buffer.duration); return { source, g };
  }

  // Three stretches of voices are worked out once, slowly, on the other thread: talk, cheering, and one gasp. Only where none are on record
  async people() {
    const { desk: d } = this; if (this.crowdOn || !d.at) return; const c = (this.crowdOn = {});
    if (await d.files.knows('crowd_wait') || this.crowdOn !== c) return;
    const buffer = async (kind) => {
      const { channels, sr } = await d.makers.render({ crowd: kind, sr: 24000 }, true), b = d.at.createBuffer(2, channels[0].length, sr);
      channels.forEach((x, k) => b.copyToChannel(x, k));
      return b;
    };
    try {
      for (const kind of ['murmur', 'ooh', 'cheer']) {
        crowd[kind] ??= buffer(kind);
        const b = await crowd[kind];
        if (this.crowdOn !== c) return;
        c[kind] = kind === 'ooh' ? b : this.round(b);
      }
    } catch (error) { console.warn('sound:', error.message); }
  }

  // the recorded hall: waiting, and restless on top of it. It is a room full of people behind glass and never a carpet over the fight
  hall(k) {
    const { desk: d } = this, c = this.crowdOn, act = this.arena?.act, more = (HALL[act] ?? 0) + (this.speaking ? SPEAKS : 0); if (!c) return;
    const bed = this.intro && beforeBell(act) ? [['crowd_murmur', (act === 'dark' ? -44 : -35) + (this.speaking ? SPEAKS : 0)]] : [];
    for (const [name, loud] of [...bed, ['crowd_wait', PEOPLE.wait - 5 * k + more], ['crowd_tense', PEOPLE.tense[0] + PEOPLE.tense[1] * k + more / 2]]) {
      const one = d.files.loop(name); if (!one) continue;
      if (!c[name]) {
        c[name] = this.round(one.buffer);
        if (name === 'crowd_wait' && c.murmur) { c.murmur.source.stop(d.now + 1); c.murmur.g.gain.setTargetAtTime(0, d.now, 0.3); c.murmur = null; }
      }
      c[name].g.gain.setTargetAtTime(gain(loud - one.lufs), d.now, act === 'dark' || act === 'replay' ? 0.2 : this.speaker ? 0.08 : k > (this.was ?? 0) ? 0.4 : 1.5);
    }
    this.was = k;
  }

  crowd(real) {
    this.people();
    this.excited = Math.max(this.edge(), this.excited - real * 0.16);
    this.wild += (this.excited - this.wild) * Math.min(1, real * 3.2);
    this.wait = this.wait.filter((w) => { w.in -= real; if (w.in > 0) return true; w.do(); return false; });
    const k = clamp(this.wild), t = this.desk.now, { murmur, cheer } = this.crowdOn ?? {};
    murmur?.g.gain.setTargetAtTime(0.03 + 0.05 * k, t, 0.15);
    this.hall(k);
    // while recorded people cheer, those who are worked out stay behind them
    cheer?.g.gain.setTargetAtTime((t - (this.cheer ?? -9) < 3 ? 0.06 : 0.17) * k ** 1.4, t, 0.12);
    cheer?.source.playbackRate.setTargetAtTime(0.97 + 0.07 * k, t, 0.3);
  }

  // What keeps a hall on the edge of its seats although nothing happens: somebody is being counted out, or nearly wrecked
  edge() {
    const { phase, act } = this.arena ?? {};
    if (act === 'replay') return 0;
    // With or without the evening's acts, finale() and turns('done') both put the result in phase 'end'.
    if (phase === 'end') return 0.25;
    if (this.over) return 0.5;
    const g = this.arena?.tape?.gauge?.(this.now) ?? [];
    return clamp(Math.max(this.nearing(), ...g.map((x) => Math.max((x?.count ?? 0) / 10, 0.6 * clamp((x?.hurt ?? 0) - 0.4)))), 0, 0.8);
  }

  // Two that run at each other: everybody sees what is about to happen. How fast the gap closes, against how long it still is
  nearing() {
    const [a, b] = this.arena?.fighters ?? []; if (!a || !b || (this.arena.act && this.arena.act !== 'fight')) return 0;
    const gap = Math.max(0, far(a.at, b.at) - (a.size ?? 0.3) - (b.size ?? 0.3)), was = this.gap; this.gap = { t: this.now, gap }; if (!was || !(this.now > was.t)) return this.close ?? 0;
    const v = (was.gap - gap) / (this.now - was.t); this.closing = (this.closing ?? 0) + (v - (this.closing ?? 0)) * 0.15;
    return (this.close = this.closing > 0.4 ? 0.45 * clamp(1.2 - gap / this.closing) : 0);
  }

  // k: how much. how: 'ooh' when it hurts, 'groan' when it is a pity, '' for neither. People need a moment to see what happened
  react(k, how = 'ooh') {
    if (this.arena?.act === 'replay') return;                   // the same blow again, without them
    if (k > 0.25 && how)
      this.wait.push({ in: rnd(0.10, 0.2),
        do: () => {
          const { desk: d } = this, buffer = this.crowdOn?.ooh;
          if (this.held || this.voices(how, k) || !buffer) return;
          const s = d.node('BufferSource', { buffer }), g = d.node('Gain', { gain: 0.17 * clamp(k + 0.15) });
          s.playbackRate.value = rnd(0.95, 1.05);
          s.connect(g).connect(d.groups.crowd.bus);
          s.start();
        } });
    this.wait.push({ in: 0.45 + 0.45 * k,
      do: () => { if (k > 0.6) this.voices('cheer', k); this.excited = Math.max(this.excited, clamp(k * 1.25)); } });
  }

  // Somebody has won and is named, or has said something: the hall answers at once. After the verdict there are no blows any more that would call for it
  cheers(k = 1) { this.wait.push({ in: 0.12, do: () => { if (this.calls) this.calls.cheer = -99; this.voices('cheer', k); this.excited = Math.max(this.excited, clamp(k)); } }); }

  // a recording of them, if there is one: the size that fits, or the nearest one there is -> whether there is. Not one on top of the other,
  // and not after every little thing: somebody who claps all the time is not listened to. k: up to 0.8 good, to 1 huge, over it a knockout
  voices(what, k) {
    const name = `crowd_${what}`, size = ['good', 'huge', 'knockout'], fits = k < 0.8 ? 0 : k <= 1 ? 1 : 2,
      [is] = this.desk.files.kinds(name).sort((a, b) => Math.abs(size.indexOf(a) - fits) - Math.abs(size.indexOf(b) - fits));
    if (is === undefined) return false; const { now } = this.desk, since = now - (this.called ?? -99), again = now - (this.calls?.[what] ?? -99);
    if (k > 1 || (since > (what === 'cheer' ? 0.7 : 2.2) && again > (k > 0.7 ? 2.5 : 5))) {
      this.called = now; (this.calls ??= {})[what] = now; if (what === 'cheer') this.cheer = now;
      this.play(name, { is, louder: what === 'cheer' ? { good: 0, huge: 4, knockout: 8 }[is] ?? 0 : 5 * (Math.min(1, k) - 0.6) });
    }
    return true;
  }

  // --- stopping ------------------------------------------------------------------------------------------------------

  hold(on) { this.held = on; this.desk.hold(on); }

  jump() {
    this.queue = []; this.wait = []; this.excited = 0; this.over = false; this.ready = new WeakMap(); this.said = newTalk(); this.gaps.clear();
    this.jaw = -9; this.gap = null; for (const m of this.loops) { m.watch?.jump(); for (const l of m.extra.values()) l.ran = undefined; } this.desk.clear('fight');
  }

  strip() {                                                  // stops this fight's machines
    this.built = false; this.evening.reset();
    for (const m of this.loops) { for (const r of m.rotors) r.loop.stop(); m.drive.stop(); m.watch?.stop(); for (const l of m.extra.values()) l.stop(); }
    this.loops = [];
    this.burn?.stop();
    this.burn = null;
  }

  stop() {
    this.live = false;
    this.jump();
    this.strip();
    for (const l of [this.crowdOn?.murmur, this.crowdOn?.cheer, this.crowdOn?.crowd_wait, this.crowdOn?.crowd_tense, this.crowdOn?.crowd_murmur]) {
      l?.g.gain.setTargetAtTime(0, this.desk.now, 0.3); l?.source.stop(this.desk.now + 1.5);
    }
    this.crowdOn = null;
    if (!this.on) return;
    this.on = false; this.desk.clear('crowd', 0.8);              // nobody cheers into the workshop
    this.hot.clear(); this.asked = ''; this.sure = false;
    for (const who of ['fight', 'soon', 'door']) this.desk.files.want(who, []);                      // the recordings of this fight are given back
    this.desk.slow(1); this.desk.inside(0);
    this.desk.hold(false);
    this.desk.setStage(this.before === 'yard' ? 'yard' : 'shop');
    if (this.before) this.desk.room(this.before);
    else this.desk.leave();
  }

  dispose() { this.stop(); for (const kind of ['pointerdown', 'keydown']) removeEventListener(kind, this.wake, true); }
}

// what has been heard last: when (on the tape), how hard, which, the ones of the last second, and how many small ones lately
const newTalk = () => ({ t: -9, J: 0, e: null, list: [], small: 0 });
// rare and long: these are what a fight takes most memory for, in the moment they happen
export const LONG = /^(big_)?replay_hit|^battery_|^motor_burnout|^power_dies|^big_tear|^crowd_cheer/;
// seconds of the tape before the same noise of the same machine may come again
const GAP = { dent: 0.18, metal_tear: 0.12, poly_crack: 0.12, carbon_break: 0.12, big_tear: 0.4, beam_snap: 0.5, snap: 0.05, crumple: 0.3, zap: 0.3,
  groan: 0.7, latch: 0.2, power_dies: 6, motor_burnout: 1, vent: 0.8, debris_shards: 0.4 };
const far = (a, b) => Math.hypot(a.x - (b.x ?? b[0]), a.y - (b.y ?? b[1]), a.z - (b.z ?? b[2]));
const crowd = {};                                                 // the voices are the same all day

function sizeOf(state) {
  const v = state?.raw?.v;
  if (!v) return undefined;
  if (sizes.has(state)) return sizes.get(state);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let k = 0; k < v.length; k++) { const c = k % 3; if (v[k] < lo[c]) lo[c] = v[k]; if (v[k] > hi[c]) hi[c] = v[k]; }
  const metres = clamp(Math.max(...hi.map((x, k) => x - lo[k])) / 1000, 0.01, 4); sizes.set(state, metres); return metres;
}

// Which motor moves a link, as far as the model says it: how many turns it makes for one of the link, and how many pairs of poles it has.
// The gearbox inside a gearmotor is in its name ("36 mm brushless gearmotor, 19:1"), the ratio of the drive comes on top. Tapes from before
// the model had drives say less: there it is the first motor of the kind that such a link usually has
function motorOf(f, link) {
  const drive = link && f.model.drives?.find((d) => d.to === link.id && d.from), usual = link?.wheel ? 'gearmotor' : 'motor';
  const item = drive ? f.built.byId.get(drive.from)?.spec : f.model.items.find((i) => i.kind === usual),
    words = `${item?.kind} ${item?.name}`;
  const own = Number(/([\d.]+) ?: ?1\b/.exec(words)?.[1]) || (item ? 1 : link?.wheel ? 14 : 1),
    outside = Number(drive?.ratio) || (link?.wheel ? 1 : 1.8);
  const brushed = !/brushless/i.test(words) && /brushed|gear ?motor|cordless|wiper|starter/i.test(words);
  return {
    kind: /engine/i.test(words) ? 'engine' : 'motor', gear: clamp(own * outside, 0.3, 200), poles: brushed ? 2 : 7, brushed: brushed ? 1 : 0
  };
}

// How far a rotor reaches in each of 72 directions, and how wide it is along its axle -> { bins, wide }, millimetres
const rims = new WeakMap();
function rimOf(built, spin) {
  if (rims.has(spin)) return rims.get(spin);
  const link = spin.link, at = link.at ?? [0, 0, 0], a = link.axis ?? [0, 1, 0], k = Math.abs(a[0]) > 0.8 ? 1 : 0, u = [0, 0, 0];
  u[k] = 1; let low = 1e9, high = -1e9;
  const d = u[0] * a[0] + u[1] * a[1] + u[2] * a[2];
  for (let c = 0; c < 3; c++) u[c] -= d * a[c];
  const l = Math.hypot(...u);
  for (let c = 0; c < 3; c++) u[c] /= l;
  const w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]], bins = new Float32Array(72),
    node = built.links.get(link.id);
  for (const item of built.states) {
    if (item.node.parent !== node) continue;
    const { v, i } = item.raw;
    for (let t = 0; t < i.length; t += 3)
      for (let s = 0; s < 6; s++) {
        const p = i[t + (s % 3)] * 3, q = i[t + ((s + 1) % 3)] * 3, m = s < 3 ? 0 : 0.5, x = v[p] * (1 - m) + v[q] * m - at[0],
          y = v[p + 1] * (1 - m) + v[q + 1] * m - at[1], z = v[p + 2] * (1 - m) + v[q + 2] * m - at[2], c = x * u[0] + y * u[1] + z * u[2],
          e = x * w[0] + y * w[1] + z * w[2], h = x * a[0] + y * a[1] + z * a[2],
          b = Math.floor(((Math.atan2(e, c) / TAU + 1) % 1) * 72) % 72;
        bins[b] = Math.max(bins[b], Math.hypot(c, e)); if (h < low) low = h; if (h > high) high = h;
      }
  }
  const rim = { bins, wide: Math.max(0, high - low) }; rims.set(spin, rim); return rim;
}

// The wheel that keeps a mech on its feet (design.mech.gyros): smooth, closed in and always at work, so it lies under everything that strikes
const gyroOf = (f, link) => !!link && (f.model.mech?.gyros ?? []).some((g) => g.wheel === link.id);

// 'bar', 'disc', 'drum' or 'shell': which recording it is
function kindOf(f, spin, mass) {
  if (gyroOf(f, spin.link)) return 'shell';
  const { bins, wide } = rimOf(f.built, spin), top = Math.max(...bins), full = bins.filter((r) => r > top * 0.7).length / bins.length;
  if (full > 0.6 && (spin.link.mass ?? 0) > mass * 0.3 && Math.abs(spin.link.axis?.[2] ?? 0) > 0.8) return 'shell';
  return full < 0.5 ? 'bar' : wide > top * 0.9 ? 'drum' : 'disc';
}

// How often per turn something stands proud of a rotor: what makes it hum at that many beats a turn. 0 for a smooth one.
export function teethOf(built, spin) {
  const { bins } = rimOf(built, spin), top = Math.max(...bins), proud = [...bins].map((r) => r > top * 0.93);
  let n = 0;
  proud.forEach((x, k) => { if (x && !proud[(k + 71) % 72] && !proud[(k + 70) % 72]) n++; });
  return proud.filter(Boolean).length > 60 ? 0 : clamp(n, 0, 24);
}
