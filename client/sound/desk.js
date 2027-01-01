// The mixing desk. Everything that sounds goes through it: it decides what is worth playing, how loud and from which side it comes, how the
// room
// answers, what has to be quieter while something more important is heard, and what has been heard often enough.
//
//   source -> far away: duller -> gain -> left/right -> group (work, voices, room, fight, crowd) -> its slider -> ducking -> press -> out
//                                   \-> what the room gets of it -> the room's echo -----------------------------------/
import { clamp, gain } from './dsp.js';
import { FAR, ROOMS } from './rooms.js';
import { RUNS } from './runs.js';
import { SHOTS } from './shots.js';
import { Makers } from './makers.js';
import { Files, ONLY, PLACES, bend, fileOf, slowly } from './files.js';
import { FOR, MACHINES, STEADY, hollow } from './steady.js';

export const GROUPS = { work: 'Hands and machines', voices: 'Voices', room: 'Room', fight: 'Fight' };
const USUAL = 0.7;                                               // where a slider stands to begin with, and what sounds as it was meant
const KEEP = 'kerf.sound';
const MOST = { shop: 14, fight: 30, yard: 20 };                  // one-off sounds at the same time
const LOOPS = 10;                                                // machines anybody can hear at the same time
const AIR = { hall: 'workshop', shop: 'workshop', store: 'store', yard: 'yard' };            // which recorded room is meant
const RESTS = 30;                                                // seconds the recordings of a machine are kept after it has gone
const SILENT = -64;                                              // dB. Not worth a node

// how much each group stands back, in dB, for what is going on
const STAGES = {
  shop: { work: 0, voices: 0, room: 0, fight: 0, crowd: 0 }, yard: { work: 0, voices: 0, room: 0, fight: 0, crowd: 0 },
  fight: { work: -15, voices: -9, room: -9, fight: 0, crowd: 0 }
};

// a machine by its name: worked out, or only recorded
const runOf = (name) => RUNS[name] ?? STEADY[name];

// a vector, [x, y, z], something in the scene, or a function that gives one of these
const point = (at) => {
  if (!at) return null; if (typeof at === 'function') return point(at()); if (Array.isArray(at)) return at;
  if (at.isObject3D) { const e = at.matrixWorld.elements; return [e[12], e[13], e[14]]; }
  return Number.isFinite(at.x) ? [at.x, at.y, at.z] : null;
};

/** What play() gives back. It can be asked for before the sound is ready */
class Sounding {
  constructor(desk, name, at) { Object.assign(this, { desk, name, at, over: false, stopped: false }); }

  stop(fade = 0.05) {
    this.stopped = true;
    if (!this.g || this.over) return;
    const t = this.desk.at.currentTime;
    this.g.gain.setTargetAtTime(0, t, fade / 3);
    try { this.source.stop(t + fade * 1.5); } catch { /* over already */ }
  }

  move(at) { this.at = at; return this; }

  /** How loud it is right now, 0..1: for a mouth, a flickering light */
  get loud() {
    if (!this.made || this.over || !this.desk.at) return 0;
    const k = Math.floor((this.desk.at.currentTime - this.from) * 60 * (this.source?.playbackRate.value ?? 1));
    return k < 0 ? 0 : this.made.loud?.[k] ?? 0;
  }

  get seconds() { return this.made ? this.made.channels[0].length / this.made.sr : 0; }
}

/** What loop() gives back. set() at any time; it only takes a place on the audio thread while it can be heard */
class Loop {
  constructor(desk, name, told) {
    const { at = null, louder = 0, ...rest } = told;
    Object.assign(this, { desk, name, at, louder, told: { on: 1, ...rest }, run: null, tired: 0, parked: false, since: 0 });
    desk.loops.add(this);
    this.gone = false;
  }

  /** Its numbers (see README), and `at` for where it is, `louder` for dB more or less */
  set({ at, louder, ...rest } = {}) {
    if (at !== undefined) this.at = at; if (louder !== undefined) this.louder = louder;
    Object.assign(this.told, rest); this.made?.post({ set: rest });
    if (this.told.on) this.sleeping = false; return this;
  }

  on() { return this.set({ on: 1 }); }
  off() { return this.set({ on: 0 }); }

  /** Switched off, and never needed again */
  stop() { this.told.on = 0; this.made?.post({ set: { on: 0 } }); this.leaving = true; return this; }
}

const nothing = { stop() {}, move() { return this; }, loud: 0, over: true, seconds: 0 };

export class Desk {
  /** context: an OfflineAudioContext for a test, otherwise the page's own is opened with the first click */
  constructor({ context = null, local = false } = {}) {
    this.makers = new Makers({ local });
    this.files = new Files(this.makers);
    this.at = null;
    this.loops = new Set();
    this.shots = new Set();
    this.making = new Set();                                     // asked for, and still being worked out
    this.stage = 'shop';
    this.place_ = null;
    this.pitch = 1;
    this.pace = 1;
    this.heard = new Map();
    this.purse = 2.5;
    this.spoke = new Map();
    this.needed = new Map();                                     // recordings of machines, and until when they are kept
    this.asked = '';
    this.eye = { p: [0, 0, 0], right: [1, 0, 0], back: [0, 0, 1] };
    this.weather = { hard: 0, next: 0, on: true };
    this.pressed = 0;
    this.bed = [];
    this.saved = context ? {} : remembered(); this.quiet = !!this.saved.quiet; this.given = context;
  }

  get now() { return this.at?.currentTime ?? 0; }
  get open() { return !!this.at; }

  // --- opening -------------------------------------------------------------------------------------------------------

  start() {
    if (this.at) { if (!this.given && this.at.state === 'suspended' && !this.asleep) this.at.resume(); return true; }
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!this.given && !Context) return false;
    const at = (this.at = this.given ?? new Context({ latencyHint: 'interactive', sampleRate: 48000 }));
    const node = this.node.bind(this),
      curve =
        Float32Array.from({ length: 2049 },
          (_, k) => {
            const x = (k / 1024 - 1) * 1.5, a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
          });
    this.out = node('Gain', { gain: 0 }); this.into = node('Gain');
    // the browser's press makes everything louder by a fixed amount: taken off again
    const floor = node('BiquadFilter', { type: 'highpass', frequency: 26, Q: 0.6 }),
      press = node('DynamicsCompressor', { threshold: -8, knee: 8, ratio: 3, attack: 0.003, release: 0.24 }),
      made = node('Gain', { gain: gain(-3.7) / 1.5 }), soft = node('WaveShaper', { curve });
    this.into.connect(floor).connect(press).connect(made).connect(soft).connect(this.out).connect(at.destination);
    this.groups = {}; this.echoIn = node('Gain');
    for (const name of ['work', 'voices', 'room', 'fight', 'crowd']) {
      const bus = node('Gain'), slider = node('Gain', { gain: this.slider(name) }), duck = node('Gain'), send = node('Gain'),
        sendTo = node('Gain', { gain: this.slider(name) });
      bus.connect(slider); slider.connect(duck).connect(this.into);
      send.connect(sendTo).connect(this.echoIn);
      this.groups[name] = { bus, slider, duck, send, sendTo, now: 0 };
    }
    // the machines of a fight go through one more gain, so that a blow can push them aside at the very moment it lands
    // the moment it lands. In slow motion they lose their top, and the blows keep theirs
    this.machines = [node('Gain'), node('Gain')]; this.dark = node('BiquadFilter', { type: 'lowpass', frequency: 20000, Q: 0.4 });
    this.calm = [node('Gain'), node('Gain')];                    // before a blow that is seen coming, see await()
    this.machines[0].connect(this.calm[0]).connect(this.dark).connect(this.groups.fight.bus);
    this.machines[1].connect(this.calm[1]).connect(this.groups.fight.send);
    // glass and steel between the ear and the fight, while the camera sits in a cab: see inside()
    this.cab = node('BiquadFilter', { type: 'lowpass', frequency: 20000, Q: 0.5 }); const { bus, slider } = this.groups.fight; bus.disconnect(); bus.connect(this.cab).connect(slider);
    this.out.gain.setTargetAtTime(this.quiet ? 0 : 1, at.currentTime, 0.15);
    if (!this.given) {
      this.timer = setInterval(() => this.tick(), 60);
      document.addEventListener?.('visibilitychange', this.hide = () => this.hush(document.hidden));
      at.resume?.();
    }
    this.weather.next = this.now + 60 + 300 * Math.random(); this.farNext = this.now + 12 + 20 * Math.random();
    this.setStage(this.stage); if (this.wanted) this.room(this.wanted, { bed: this.wantedBed, hands: this.stage !== 'fight' }); this.needs(); return true;
  }

  node(kind, set = {}) {
    const n = this.at[`create${kind}`]();
    for (const [k, v] of Object.entries(set)) { if (n[k]?.setValueAtTime) n[k].value = v; else n[k] = v; }
    return n;
  }

  // A page nobody looks at stands still: its machines would drone on for ever. They are parked (tend), and the browser's sound stays open:
  // on a busy computer it took up to four seconds to come back
  hush(on) { this.asleep = on; if (this.at) this.out.gain.setTargetAtTime(on || this.quiet ? 0 : 1, this.now, on ? 0.4 : 0.2); }

  // --- sliders -------------------------------------------------------------------------------------------------------

  /** volume('voices') reads, volume('voices', 0.3) sets, 0..1; 0.7 is as it was meant */
  volume(group, value) {
    if (value === undefined) return this.saved[group] ?? USUAL;
    this.saved[group] = clamp(value); this.keep();
    for (const name of group === 'fight' ? ['fight', 'crowd'] : [group])
      for (const g of this.groups?.[name] ? [this.groups[name].slider, this.groups[name].sendTo] : [])
        g.gain.setTargetAtTime(this.slider(name), this.now, 0.05);
    return this.saved[group];
  }

  slider(name) { return (this.volume(name === 'crowd' ? 'fight' : name) / USUAL) ** 2; }

  mute(on = !this.quiet) {
    this.quiet = !!on;
    this.saved.quiet = this.quiet;
    this.keep();
    if (this.at) this.out.gain.setTargetAtTime(this.quiet || this.asleep ? 0 : 1, this.now, 0.03);
    return this.quiet;
  }

  keep() {
    if (!this.given)
      try {
        localStorage.setItem(KEEP, JSON.stringify(this.saved)); localStorage.setItem('kerf.quiet', this.quiet ? '1' : '');
      } catch { /* no storage */ }
  }

  /** 'shop', 'yard', 'fight': who stands back for whom */
  setStage(name) { this.stage = STAGES[name] ? name : 'shop'; }

  // --- where things are ----------------------------------------------------------------------------------------------

  /** Where the listener is: a three.js camera, once a frame or whenever it moves */
  listen(camera) {
    const e = camera?.matrixWorld?.elements;
    if (!e || !Number.isFinite(e[0] + e[1] + e[2] + e[8] + e[9] + e[10] + e[12] + e[13] + e[14])) return;        // between two pictures a lens may stand nowhere
    this.eye.p = [e[12], e[13], e[14]];
    this.eye.right = [e[0], e[1], e[2]];
    this.eye.back = [e[8], e[9], e[10]];
  }

  /** -> side -1..1, near: dB, top: Hz above which nothing is left, far: metres */
  hear(at, reach, group) {
    const p = point(at); if (!p?.every(Number.isFinite)) return { side: 0, near: 0, top: 20000, far: reach };
    const { eye } = this, d = p.map((x, k) => x - eye.p[k]), far = Math.hypot(...d) || 0.01,
      dot = (v) => (d[0] * v[0] + d[1] * v[1] + d[2] * v[2]) / far, k = reach / Math.max(far, 0.3 * reach);
    // twice as far, half as loud; the audience's microphones follow a fight
    const near =
      clamp(20 * Math.log10(k) * (group === 'fight' ? 0.6 : 1) - Math.max(0, far - reach * 9) * 0.12, -70, group === 'fight' ? 4 : 7);
    const close = clamp(far / 0.8), behind = Math.max(0, dot(eye.back));
    return {
      side: clamp(dot(eye.right) * 1.05, -0.85, 0.85) * close, near, far,
      top: Math.max(700, 20000 * Math.exp(-Math.max(0, far - reach * 1.5) / (reach * (group === 'fight' ? 3.2 : 11))) * (1 - 0.35 * behind))
    };
  }

  // --- one-off sounds ------------------------------------------------------------------------------------------------

  /** See README. told may have: at (where), in (seconds from now), who, louder (dB), and what the sound itself knows */
  play(name, told = {}) {
    const shot = SHOTS[name] ?? ONLY[name] ?? runOf(name);
    if (!shot) {
      if (!this.heard.has(name)) console.warn(`sound: nothing is called ${name}`); this.heard.set(name, { n: 0, t: 0 }); return nothing;
    }
    if (!this.at || this.asleep || (this.quiet && !this.given)) return nothing;
    const { at = null, in: later = 0, ready = null, side = null, far = false, quieter = 0, ...known } = told, group = shot.group,
      when = this.now + Math.max(0, later), place = this.hear(at, shot.reach, group);
    const tired = this.weary(name, group, when), expect = shot.db + (known.louder ?? 0) - quieter + place.near + tired + this.duckOf(group);
    if (expect < SILENT || !this.may(name, group, known, when)) return nothing;
    if (known.speed === undefined && this.pace !== 1 && group !== 'fight') known.speed = this.pace;
    // a machine that is on record runs from its recording for a while, instead of being worked out in one piece
    if (!SHOTS[name] && MACHINES[name] && group === 'work' && !fileOf(name, known) && !far && !this.given) return this.brief(name, { at, later, ...known });
    const one = new Sounding(this, name, at);
    Object.assign(one,
      {
        // quieter: dB less for one that has been worked out already
        group, reach: shot.reach, expect, back: quieter, guess: shot.db + (known.louder ?? 0), tired, side, flat: shot.flat && !at, distant: far, when,
        slows: group === 'fight' && !shot.flat, speaker: known.speaker
      });
    const job = ready ?? this.makers.render({ name, told: known, sr: this.at.sampleRate }, !!shot.slow || (known.seconds ?? 0) > 6 || slowly(name, known));
    this.making.add(one);
    one.ready =
      job.then((made) => { this.making.delete(one); if (made?.channels) this.sound(one, made); else one.over = true; return one; },
        (error) => { this.making.delete(one); one.over = true; console.warn('sound:', error.message); return one; });
    return one;
  }

  /**
   * Works a sound out now, for later: give what comes back to play() as `ready`. rate: how fast the picture will run then. A blow that will
   * be played at half its speed or less is made with twice the samples, so that something is left above 6 kHz
   */
  prepare(name, told = {}, rate = 1) {
    const { at, in: _, ...known } = told;
    if (!this.at) return null;
    const slow = pitchOf(rate), fine = slow <= FINE;
    const job = this.makers.render({ name, told: { ...known, slow }, sr: this.at.sampleRate * (fine ? 2 : 1) }, !!SHOTS[name]?.slow || slowly(name, known));
    job.catch(() => {});
    return job;
  }

  sound(one, made) {
    if (one.stopped || !this.at) { one.over = true; return; }
    if (made.still) { one.slows = false; one.still = true; }
    if (made.sr > this.at.sampleRate && !made.still && this.pitch > FINE + 0.05) halved(made);            // it is not slow after all
    const long = made.channels[0].length / made.sr, late = this.now - one.when; let skip = 0;
    if (late > 0.5) { if (long < 2) { one.over = true; return; } skip = late; }                           // too late to mean anything
    // now it is known how hard it came out
    one.expect += made.db - one.guess; if (!this.room_(one)) { one.over = true; return; }
    const buffer = this.at.createBuffer(made.channels.length, made.channels[0].length, made.sr);
    made.channels.forEach((x, k) => buffer.copyToChannel(x, k));
    const source = this.node('BufferSource', { buffer }), cut = this.node('BiquadFilter', { type: 'lowpass', frequency: 20000, Q: 0.5 }),
      g = this.node('Gain', { gain: 0 }), pan = this.node('StereoPanner'), send = this.node('Gain', { gain: 0 }),
      bus = this.groups[one.group];
    // through the loudspeaker on the roof of a cab: no bass, no top, and it is driven a little too hard
    if (one.speaker) { const thin = this.node('BiquadFilter', { type: 'highpass', frequency: 480, Q: 0.9 }), horn = this.node('BiquadFilter', { type: 'peaking', frequency: 1700, Q: 1.1, gain: 9 }), over = this.node('WaveShaper', { curve: HORN }); source.connect(thin).connect(horn).connect(over).connect(cut); cut.connect(g); }
    else source.connect(cut).connect(g);
    if (made.channels.length > 1) g.connect(bus.bus);
    else g.connect(pan).connect(bus.bus);
    g.connect(send).connect(bus.send);
    one.pitch = this.pitch; if (one.slows) source.playbackRate.value = one.pitch;
    // the samples are in the buffer now
    const from = Math.max(one.when, this.now);
    Object.assign(one, { source, cut, g, pan, send, made, long, from: from - skip });
    this.set(one, true);
    made.channels = made.channels.map((x) => ({ length: x.length }));
    source.onended = () => { one.over = true; this.shots.delete(one); for (const n of [cut, g, pan, send]) n.disconnect(); };
    source.start(from, skip);
    this.shots.add(one);
    if (one.group === 'fight' && one.expect > -24) this.press(clamp((one.expect + 24) / 11), from);
    if (BLOWS.has(one.name)) this.aside(one);
  }

  // What is left of the blows before steps back for a new one that is nearly as hard: a wall that is struck two seconds after a wreck would
  // be lost in its long tail. What began with the new one stays
  aside(one) {
    for (const s of this.shots) {
      if (s === one || s.group !== 'fight' || s.flat || one.from - s.from < 0.15 || (s.long - (this.now - s.from) * (s.pitch ?? 1)) < 0.1) continue;
      const back = 12 * clamp((one.expect - s.expect + 14) / 8);
      if (back > (s.back ?? 0)) { s.back = back; this.set(s); }
    }
  }

  // A hard blow (0..1) takes the air away from everything else for a moment: the crowd and the shop at the next tick, the motors to the
  // sample. The echo of what was before goes too, so that the blow stands in the clear
  press(hard, from) {
    this.pressed = Math.max(this.pressed, 8 * hard);
    for (const { gain: g } of [...this.machines, ...(this.echo ? [this.echo.wet] : [])]) {
      g.cancelScheduledValues(from);
      g.setTargetAtTime(gain(-14 * hard), Math.max(this.now, from - 0.004), 0.004);
      g.setTargetAtTime(1, from + 0.09 + 0.12 * hard, 0.22);
    }
  }

  // where it is heard from, how loud, how dull, how much the room gets
  set(one, first = false) {
    const room = ROOMS[this.place_] ?? ROOMS.hall,
      h = one.flat ? { side: 0, near: 0, top: 20000, far: 0 } : this.hear(one.at, one.reach, one.group), t = this.now,
      put = (param, v, lag = 0.05) => { if (first) param.value = v; else param.setTargetAtTime(v, t, lag); };
    // left, back: it makes room, see slow() and aside(). Its room goes with it; only what is far away has more room in it
    const loud = one.distant ? gain(-19 + one.tired) : gain(h.near + one.tired), aside = (one.left ? 14 : 0) + (one.back ?? 0);
    put(one.g.gain, loud * gain(-aside), one.back ? 0.02 : one.left ? 0.15 : 0.05);
    put(one.pan.pan, one.side ?? h.side);
    put(one.cut.frequency, one.speaker ? 3300 : one.distant ? 1500 : Math.min(h.top, 20000 - 1300 * Math.max(0, -one.tired)));
    put(one.send.gain, one.flat ? 0.12 : one.distant ? gain(room.wet + 14) : gain(room.wet) * Math.min(4, loud ** (one.group === 'fight' ? -0.9 : -0.72)));
  }

  // when there are too many, the softest makes room, or this one is left out
  room_(one) {
    const list = [...this.shots].filter((s) => !s.distant); if (list.length < MOST[this.stage]) return true;
    const least = list.reduce((a, b) => (value(a, this.now) < value(b, this.now) ? a : b));
    if (value(least, this.now) >= one.expect) return false;
    least.stop(0.04); return true;
  }

  // The same sound for the thirtieth time in a minute is softer than the first. In the fight nothing gets tired
  weary(name, group, when) {
    if (group === 'fight') return 0;
    const h = this.heard.get(name) ?? { n: 0, t: when };
    h.n = h.n * 0.5 ** (Math.max(0, when - h.t) / 75) + 1;
    h.t = when;
    this.heard.set(name, h);
    return -Math.min(9, 1.9 * Math.log2(Math.max(1, h.n / 2.5)));
  }

  may(name, group, { who = '', text, mood, big = '' }, when) {
    // twice in the same moment is once: ten wires that are cut by one blow are one crackle. Blows were chosen before (client/sound.js)
    const key = `${name} ${who}${big}`, last = this.spoke.get(key) ?? -9;
    if (!BLOWS.has(name) && Math.abs(when - last) < (group === 'fight' ? 0.045 : 0.024)) return false;
    // most of what they say is only read: a purse of two and a half seconds that fills slowly
    if (group === 'voices') {
      const costs = text ? 1.1 : 0.45, urgent = mood === 'startled' || mood === 'pleased' || mood === 'greet';
      if (when - last < (urgent ? 1.2 : 4)) return false;
      if (this.purse < (urgent ? -0.6 : costs)) return false;
      if ([...this.shots].filter((s) => s.group === 'voices' && !s.over).length > 1) return false; this.purse -= costs;
    }
    this.spoke.set(key, when); if (this.spoke.size > 200) this.spoke.delete(this.spoke.keys().next().value); return true;
  }

  // --- machines that keep running ------------------------------------------------------------------------------------

  /** Two seconds of hiss, for whoever makes a noise of his own */
  noise() {
    if (!this.hiss) {
      this.hiss = this.at.createBuffer(1, 2 * this.at.sampleRate, this.at.sampleRate); const x = this.hiss.getChannelData(0);
      for (let k = 0; k < x.length; k++) x[k] = 1.4 * Math.random() - 0.7;
    }
    return this.hiss;
  }

  loop(name, told = {}) {
    if (!runOf(name)) { console.warn(`sound: no machine is called ${name}`); name = 'servo'; told = { on: 0 }; }
    const one = new Loop(this, name, told); this.needs(); return one;
  }

  /** A machine for `seconds`: play('drill', { seconds: 2 }) is one hole. -> the same as play() gives */
  brief(name, { seconds = 3, later = 0, ...told }) {
    const one = this.loop(name, { ...told, on: 0 }), run = runOf(name), from = this.now + later, desk = this;
    one.work = () => {
      const u = (desk.now - from) / seconds; if (u < 0) return;
      if (u >= 1) { one.work = null; one.stop(); } else one.set({ on: 1, ...run.work?.(u, seconds), ...told, at: one.at });
    };
    return {
      seconds, stop() { one.work = null; one.stop(); }, move(at) { one.at = at; return this; },
      get over() { return !one.work; }, get loud() { return one.told.on && one.work ? 0.7 : 0; }
    };
  }

  // The recordings of every machine that stands in the room are loaded, whether it runs or not: it may be switched on at any moment
  needs() {
    for (const l of this.loops) if (!l.leaving) for (const f of (l.name === 'saw' && l.told.big ? ['big_saw'] : FOR[l.name]) ?? []) this.needed.set(f, this.now + RESTS);
    for (const [f, until] of this.needed) if (until < this.now) this.needed.delete(f);
    const names = [...this.needed.keys()], asked = names.sort().join(); if (!this.at || asked === this.asked) return;
    this.asked = asked; this.files.want('machines', names);
  }

  async wake(loop) {                                             // gives it a place on the audio thread
    loop.waking = true;
    const run = runOf(loop.name),
      made = RUNS[loop.name] ? await this.makers.run(this.at, loop.name, { ...run.start, ...loop.told }) : hollow(this.at);
    loop.waking = false;
    if (loop.gone || !this.at) { made.post({ gone: true }); return; }
    const both = this.files.beside(this.at, loop, made, run);
    const group = this.groups[run.group], cut = this.node('BiquadFilter', { type: 'lowpass', frequency: 20000, Q: 0.5 }),
      g = this.node('Gain', { gain: 0 }), pan = this.node('StereoPanner'), send = this.node('Gain', { gain: 0 });
    const [into, sendTo] = run.group === 'fight' ? this.machines : [group.bus, group.send];
    both.node.connect(cut).connect(g).connect(pan).connect(into);
    g.connect(send).connect(sendTo);
    both.over = () => { loop.sleeping = !loop.told.on; };
    both.post({ set: loop.told });
    Object.assign(loop, { made: both, cut, g, pan, send, group: run.group, reach: run.reach });
  }

  letGo(loop) {
    loop.made?.post({ gone: true });
    for (const n of [loop.made?.node, loop.cut, loop.g, loop.pan, loop.send]) n?.disconnect();
    Object.assign(loop, { made: null, sleeping: false });
  }

  // --- the place -----------------------------------------------------------------------------------------------------

  /** 'hall', 'store', 'box', 'yard'. The echo and what hums in it change over while the camera goes there */
  room(name, { seconds = 1.2, bed = true, hands = true } = {}) {
    this.wanted = name;
    this.wantedBed = bed;
    if (this.at) this.files.want('room', (PLACES[name] ?? []).filter((file) => hands || /^room_/.test(file)));             // in a fight nobody works there
    if (!this.at || (this.place_ === name && this.bedOn === bed)) return;
    const room = ROOMS[name] ?? ROOMS.hall;
    this.place_ = name;
    this.bedOn = bed;
    this.files.want('menus', PLACES.menus);
    for (const l of this.bed) l.stop();
    this.bed = bed ? Object.entries(room.bed).map(([run, [told, louder]]) => this.loop(run, { ...told, louder, place: AIR[name] })) : [];
    if (bed && room.rain) {
      this.rainLoop = this.loop('rain', { on: this.weather.hard > 0 ? 1 : 0, hard: this.weather.hard, louder: 6 * Math.log2(room.rain) });
      this.bed.push(this.rainLoop);
    } else this.rainLoop = null;
    const was = this.echo; this.echo = null;
    this.makers.render({ echo: name, sr: this.at.sampleRate }).then(({ channels, sr }) => {
      if (this.place_ !== name || !this.at) return;
      const buffer = this.at.createBuffer(2, channels[0].length, sr);
      channels.forEach((x, k) => buffer.copyToChannel(x, k));
      const room_ = this.node('Convolver', { normalize: false }), wet = this.node('Gain', { gain: 0 });
      room_.buffer = buffer; const low = this.node('BiquadFilter', { type: 'lowshelf', frequency: 260, gain: room.low ?? 0 });
      this.echoIn.connect(low); low.connect(room_);
      room_.connect(wet).connect(this.into);
      wet.gain.setTargetAtTime(1, this.now, seconds / 3);
      this.echo = { room: low, wet };
      if (was) {
        was.wet.gain.setTargetAtTime(0, this.now, seconds / 3);
        setTimeout(() => { this.echoIn.disconnect(was.room); was.wet.disconnect(); }, seconds * 1500 + 800);
      }
    }, (error) => console.warn('sound:', error.message));
  }

  /** Nowhere in particular: no echo, nothing humming */
  leave() {
    for (const l of this.bed) l.stop();
    this.bed = [];
    this.rainLoop = null;
    this.place_ = this.wanted = null;
    if (this.echo) this.echo.wet.gain.setTargetAtTime(0, this.now, 0.3);
  }

  /** rain(true) starts it, rain(false) stops it and it stays dry, rain() leaves it to the weather again */
  rain(on) {
    this.weather.on = on !== false;
    this.weather.next = on === undefined ? this.now + 120 + 300 * Math.random() : Infinity;
    this.pour(on === true ? 0.5 : 0);
  }

  pour(hard) { this.weather.hard = hard; this.rainLoop?.set({ on: hard > 0 ? 1 : 0, ...(hard > 0 ? { hard } : {}) }); }

  // --- the fight -----------------------------------------------------------------------------------------------------

  /** Slow motion: rate 1 as in life. What is on tape gets lower, and the machines lose their top */
  slow(rate) {
    const r = clamp(rate || 1, 0.05, 2);
    this.pitch = pitchOf(r);
    if (!this.at || r === this.rate) return;
    this.rate = r;
    this.dark.frequency.setTargetAtTime(r < 1 ? 1100 + 18000 * r ** 1.4 : 20000, this.now, 0.05);
    this.groups.fight.send.gain.setTargetAtTime(r < 0.9 && this.place_ !== 'yard' ? 1.8 : 1, this.now, 0.1);        // the yard is wet enough
    // a blow that is heard already may get slower, never quicker again: it would whoop. Once the picture runs again its long tail would lie
    // over everything that comes next, so it goes
    for (const s of this.shots) {
      if (!s.slows && !s.still) continue;
      if (this.pitch < s.pitch) { s.pitch = this.pitch; if (s.slows) s.source.playbackRate.setTargetAtTime(s.pitch, this.now, 0.03); }
      else if (!s.left && this.pitch > Math.min(0.9, 2.2 * s.pitch)) { s.left = true; this.set(s); }
    }
  }

  /**
   * A hard blow will be seen in `seconds`: machines, people and what is left of the blows before go down until then, up to 20 dB, and come back after it.
   * Called again in every picture while it comes nearer. hard 0..1. long: s before it at which that begins, half a second at full speed
   */
  await(seconds, hard, long = 1.3) {
    if (!this.at || !(seconds >= 0)) return; const t = this.now, u = clamp(hard) * clamp((long - seconds) / (0.6 * long)); if (u < 0.05) return;
    for (const { gain: g } of this.calm) { g.cancelScheduledValues(t); g.setTargetAtTime(gain(-20 * u), t, Math.min(0.09, 0.12 * long)); g.setTargetAtTime(1, t + seconds + 0.12, 0.3); }
    this.pressed = Math.max(this.pressed, 14 * u);
    for (const s of this.shots) if (s.group === 'fight' && !s.stopped && t - s.from > 0.05 && 16 * u > (s.back ?? 0)) { s.back = 16 * u; this.set(s); }
  }

  /** The camera sits in the cab of a machine, 0..1: what is outside gets dull */
  inside(k) { if (!this.at || k === this.within) return; this.within = k; this.cab.frequency.setTargetAtTime(20000 * (900 / 20000) ** clamp(k), this.now, 0.05); }

  /** The picture stands still: so do the fight and the crowd */
  hold(on) {
    if (!this.at) return;
    for (const name of ['fight', 'crowd']) {
      for (const g of [this.groups[name].bus, this.groups[name].sendTo])
        g.gain.setTargetAtTime(on ? 0 : g === this.groups[name].bus ? 1 : this.slider(name), this.now, 0.04);
    }
  }

  // --- sixteen times a second ----------------------------------------------------------------------------------------

  duckOf(group) { return STAGES[this.stage][group] - (group === 'fight' ? 0 : this.pressed); }

  // The browser itself shuts the sound when the loudspeaker is unplugged or the computer is too busy to fetch it in time. Without this a fight that
  // is only watched stayed silent until the next click. Before the first click the browser would refuse, so nobody asks
  askAgain(dt) {
    this.silent = (this.silent ?? 0) + dt;
    if (this.silent < 1 || this.asleep || this.at.state === 'closed' || globalThis.navigator?.userActivation?.hasBeenActive === false) return;
    this.silent = 0; this.at.resume()?.catch?.(() => {});
  }

  tick(dt = 0.06) {
    if (!this.at) return;
    if (!this.given && this.at.state !== 'running') { this.askAgain(dt); return; }
    const t = this.now;
    this.pressed *= Math.exp(-dt / 0.3);
    this.purse = Math.min(2.5, this.purse + dt * 0.14);
    for (const [name, g] of Object.entries(this.groups)) {
      const to = this.duckOf(name);
      if (Math.abs(to - g.now) > 0.2) {
        g.duck.gain.setTargetAtTime(gain(to), t, to < g.now ? 0.03 : 0.25);
        g.sendTo.gain.setTargetAtTime(gain(to) * this.slider(name), t, 0.1);
        g.now = to;
      }
    }
    for (const s of this.shots) if (s.at && s.long > 0.7 && !s.stopped) this.set(s);
    this.tend(dt);
    this.far(t);
    if (t > this.weather.next && this.weather.on) {
      const wet = this.weather.hard > 0;
      this.pour(wet ? 0 : 0.15 + 0.5 * Math.random());
      this.weather.next = t + (wet ? 300 + 600 * Math.random() : 90 + 200 * Math.random());
    }
  }

  // machines: the ones that can be heard run, the others wait; one that has been running for a while steps back
  tend(dt) {
    const list = []; if ((this.looked = (this.looked ?? 0) + dt) > 2) { this.looked = 0; this.needs(); }
    for (const l of this.loops) {
      l.work?.(); const run = runOf(l.name), on = l.told.on > 0, h = this.hear(l.at, run.reach, run.group);
      if (on || !l.sleeping) l.since = 0;
      else l.since += dt;
      // one that nobody could hear is parked and never says that it has run down: it has
      if (l.parked && l.made && !on) l.sleeping = true;
      if (l.leaving && (l.sleeping || !l.made)) { this.letGo(l); l.gone = true; this.loops.delete(l); continue; }
      if (l.since > 12 && l.made) this.letGo(l);
      l.tired = run.group === 'work' ? l.tired + ((on && !l.sleeping ? 1 : 0) - l.tired) * (1 - Math.exp(-dt / (on ? 30 : 22)))
        : DRONES.has(l.name) ? this.drones(l, on, dt) : 0;
      if (l.made && Math.abs(l.tired - (l.calm ?? 0)) > 0.03 && l.name === 'rotor') l.made.post({ set: { calm: l.calm = l.tired } });
      l.made?.follow?.();
      l.h = h;
      l.expect = run.db + l.louder + h.near - 6.5 * l.tired + STAGES[this.stage][run.group];
      if ((on || l.made) && !l.sleeping) list.push(l);
    }
    list.sort((a, b) => b.expect - a.expect);
    list.forEach((l, k) => {
      const heard = !this.asleep && l.expect > SILENT - 6 && k < LOOPS + this.bed.length;
      if (heard && !l.made && !l.waking) this.wake(l).catch((error) => console.warn('sound:', error.message));
      if (!l.made) return;
      if (heard && l.parked) { l.parked = false; l.made.post({ park: false }); }
      l.quietFor = heard ? 0 : (l.quietFor ?? 0) + dt;
      if (l.quietFor > 0.6 && !l.parked) { l.parked = true; l.made.post({ park: true }); }
      const t = this.now, room = ROOMS[this.place_] ?? ROOMS.hall, flat = l.group === 'room',
        loud = heard ? gain(l.h.near + l.louder - 6.5 * l.tired) : 0;
      l.g.gain.setTargetAtTime(loud, t, 0.07);
      l.pan.pan.setTargetAtTime(l.h.side, t, 0.07);
      l.cut.frequency.setTargetAtTime(Math.min(l.h.top, 20000 - 12500 * l.tired), t, 0.1);
      l.send.gain.setTargetAtTime(flat ? 0 : gain(room.wet + (room.runs ?? 0)) * Math.min(4, (loud || 1) ** (l.group === 'fight' ? -0.9 : -0.72)), t, 0.1);
    });
  }

  // A rotor that turns at the same speed for a minute is a whistle. It steps back while nothing happens to it, and is there again at once
  // when a bite or a throttle changes its speed. -> 0..1
  drones(l, on, dt) {
    const rpm = (l.told.rpm ?? 0) / (l.told.slow ?? 1), was = (l.usual ??= rpm), off = Math.abs(rpm - was) / Math.max(200, was);
    l.usual += (rpm - was) * (1 - Math.exp(-dt / 1.5));
    const to = on && off < 0.03 && rpm > 300 ? 1 : 0;
    return off > 0.08 ? l.tired * Math.exp(-dt / 0.25) : l.tired + (to - l.tired) * (1 - Math.exp(-dt / (to ? 22 : 4)));
  }

  // somewhere behind, somebody else is working too
  far(t) {
    if (t < (this.farNext ?? 0)) return;
    this.farNext = t + 25 + 70 * Math.random();
    const list = FAR[this.place_ === 'shop' ? 'hall' : this.place_];
    if (!list || !this.bedOn || this.stage === 'fight' || this.distant === false) return;
    const [name, told, louder] = list[Math.floor(Math.random() * list.length)];
    this.play(name, { ...told, louder: louder - 7, far: true, side: Math.random() * 1.4 - 0.7 });
  }

  /** Everything that belongs to the fight, or everything there is, stops at once, or goes within `fade` seconds. What is still being made too */
  clear(group = null, fade = 0.03) {
    for (const s of [...this.shots, ...this.making]) if (!group || s.group === group) s.stop(fade);
    if (!group) for (const l of [...this.loops]) if (!this.bed.includes(l)) l.stop();
  }

  close() {
    clearInterval(this.timer);
    if (this.hide) document.removeEventListener('visibilitychange', this.hide);
    this.clear();
    this.files.close();
    this.makers.close();
    if (!this.given) this.at?.close();
    this.at = null;
  }
}

// how much lower everything is at a speed of the picture
const pitchOf = (r) => (r < 1 ? Math.max(0.25, r ** 0.6) : 1 + (r - 1) * 0.3);
const FINE = 0.6;                                                // from here down a blow is made with twice the samples
const HORN = Float32Array.from({ length: 1025 }, (_, k) => { const x = k / 512 - 1; return Math.tanh(3.2 * x) / 1.6; });
const DRONES = new Set(['rotor', 'engine']), BLOWS = new Set(['hit', 'crash']);

// a sound that was made for slow motion and is played as in life after all: without what smooth() put in between, and half of the rest
function halved(made) {
  made.channels = made.channels.map((x) => bend(Float32Array.from({ length: x.length >> 1 }, (_, k) => x[2 * k]), 2)); made.sr /= 4;
}

// what a sound is worth now: a long one that is nearly over counts less
const value = (s, now) => s.expect - 14 * clamp((now - s.from) / (s.long || 1));

function remembered() {
  try {
    return { ...JSON.parse(localStorage.getItem(KEEP) ?? '{}'), quiet: localStorage.getItem('kerf.quiet') === '1' };
  } catch { return {}; }
}
