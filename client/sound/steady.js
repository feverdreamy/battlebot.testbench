// Machines that keep running, from recordings: which one is heard at which speed, how far it is bent, and what the computed machine of
// runs.js still does beside it.
//
//   MACHINES   those of runs.js. What is not recorded, or lies too far from every recorded speed, stays computed
//   STEADY     what only a recording can do. Without one it is silent
//   Beside     one machine while it runs
import { clamp, ease, gain } from './dsp.js';
import { stuffOf } from './matter.js';

const FREE = 0.5, GONE = 1;                                      // octaves a recording may be bent, and where nothing of it is left
const HOLDS = 0.2;                                               // octaves the next speed has to be nearer before it takes over
const NEW = 0.8;                                                 // seconds a recording that arrives late takes to come in

/**
 * The recording of a machine at a speed, bent to it. list: with rpm, slow to fast
 * -> { row: [[recording, gain, rate]], share: how much of the sound it can carry, 0..1 }
 * One at a time. Two at one speed would beat against each other: no speed is measured exactly, and one note twice, a few hertz apart, is
 * heard as two. So a machine changes over once on the way up, a little later than on the way down, and Beside makes a short fade of it.
 * state: { file }, kept by whoever asks, so that it knows which one it was
 */
export function nearest(list, rpm, state = {}) {
  list = list.filter((o) => o.rpm > 0); if (!list.length || !(rpm > 1)) return { row: [], share: 0, done: true };
  const far = (o) => Math.abs(Math.log2(rpm / o.rpm)); let one = list.reduce((a, b) => (far(b) < far(a) ? b : a));
  const was = list.find((o) => o.file === state.file); if (was && far(was) - far(one) < HOLDS) one = was;
  // with three speeds or more they are at home in the whole range. The slowest then goes on downwards by itself: it gets softer with
  // the speed anyway, and a computed one would only lie over it
  const whole = list.length > 2, under = rpm < one.rpm && one === list[0];
  const share = whole && under ? 1 : 1 - ease((far(one) - (whole ? 0.85 : FREE)) / (whole ? 0.45 : GONE - FREE));
  state.file = share > 0 ? one.file : null;
  return { row: share > 0 ? [[one, 1, Math.max(0.25, rpm / one.rpm)]] : [], share };
}

const COUNT = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** What a line of the model says about an engine, in the words of runs/engine.js. "Digger diesel, three cylinders, 0.9 litres", or its spec */
export function engineOf(item) {
  const { fuel, litres, idle, maxRpm, cylinders } = { ...item, ...item?.spec }, words = `${fuel ?? ''} ${item?.kind ?? ''} ${item?.name ?? ''}`.toLowerCase(),
    many = Number(cylinders) || Number(/(\d+)[- ]cyl/.exec(words)?.[1]) || Number(/\bv(\d+)\b/.exec(words)?.[1]) || COUNT.indexOf(/(\w+)[- ]cylinder/.exec(words)?.[1]) + 1,
    diesel = /diesel/.test(words), stroke = /two.?stroke|chain ?saw/.test(words) ? 2 : 4;
  const big = Number(litres) || (Number(/([\d.]+) ?cc\b/.exec(words)?.[1]) || 0) / 1000 || Number(/([\d.]+) ?(?:l\b|lit)/.exec(words)?.[1]);
  return { fuel: diesel ? 'diesel' : 'petrol', stroke, cylinders: many || cylindersOf(big, stroke, diesel), litres: big || (stroke === 2 ? 0.1 : 5),
    idle: Number(idle) || (diesel ? 750 : 850), most: Number(maxRpm) || (diesel ? 2600 : stroke === 2 ? 9000 : 5800) };
}
// how many a designer gives an engine of that size, where nobody says
const cylindersOf = (litres, stroke, diesel) => (stroke === 2 ? 1 : !litres ? (diesel ? 6 : 8) : diesel ? (litres < 0.5 ? 1 : litres < 1.2 ? 3 : litres < 4.5 ? 4 : 6)
  : litres < 0.45 ? 1 : litres < 0.8 ? 2 : litres < 2.6 ? 4 : litres < 3.6 ? 6 : 8);

/** Which recording that is */
export const engineName = (t) => (t.fuel === 'diesel' ? 'engine_diesel' : t.stroke === 2 || t.litres < 0.3 ? 'engine_small' : 'engine_v8');
// Times that one fires in a turn, and what the three recorded ones do. An engine sounds by its beat: one with four cylinders at 3000 is half
// of a V8 at the same speed. Up to a third more or fewer cylinders a recording is played at the speed where its beat is the right one; beyond
// that it would be another engine, and the computed one, that has the real number of cylinders, does it alone
const beats = (t) => t.cylinders / (t.stroke === 2 ? 1 : 2), BEATS = { engine_v8: 4, engine_diesel: 2, engine_small: 1 };
/** What its speed is times on the recording, or 0 when no recording stands for it */
export function engineLike(t) { const x = beats(t) / BEATS[engineName(t)]; return x > 0.7 && x < 1.55 ? x : 0; }
/** How loud an engine is by its work and by its speed, against its usual level: 12 dB under it at rest, 5 over it at full speed under load */
export const engineLoud = (work, fast) => 0.16 + 1.64 * ((clamp(work) + clamp(fast)) / 2) ** 1.35;

// quiet and at work, free and cutting: `u` 0..1 between two kinds. Where one is missing the other carries its part, and the rest is
// computed
function between(files, name, [one, two], u, rate = 1) {
  const a = files.loop(name, one), b = files.loop(name, two), row = []; let share = 0; u = clamp(u);
  if (a) { const g = Math.cos((u * Math.PI) / 2); row.push([a, g, rate]); share += g * g; }
  if (b) { const g = Math.sin((u * Math.PI) / 2); row.push([b, g, rate]); share += g * g; }
  return { row, share: Math.sqrt(share), done: true };
}
const single = (files, name, rate = 1, is = '') => { const a = files.loop(name, is); return { row: a ? [[a, 1, rate]] : [], share: a ? 1 : 0 }; };

// free and under load, each at its speeds. Both at once only while the load is in between: they have the same notes.
// Without a free one the loaded one comes and goes with the load
function driven(files, name, rpm, load, state = {}) {
  const all = files.all(name).filter((o) => o.rpm && o.is !== 'hurt'), loaded = (o) => /load/.test(o.is);
  const under = nearest(all.filter(loaded), rpm, (state[`${name} load`] ??= {})),
    free = nearest(all.filter((o) => !loaded(o)), rpm, (state[`${name} free`] ??= {})),
    w = under.share && free.share ? ease((clamp(load) - 0.3) / 0.3) : under.share ? clamp(0.3 + load) : 0;
  const a = free.share * Math.cos((w * Math.PI) / 2), b = under.share * Math.sin((w * Math.PI) / 2);
  return {
    row: [...free.row.map(([o, g, x]) => [o, g * a, x]), ...under.row.map(([o, g, x]) => [o, g * b, x])], share: Math.hypot(a, b),
    done: true
  };
}

/**
 * What each machine of runs.js has on record. t: what it is told, with its speeds as in life (not slowed down).
 * -> [{ row, share, part: which number of the computed one makes room for it, loud: against its usual level }]
 */
export const MACHINES = {
  cab_room: (files) => [single(files, 'cab_room')],
  joints(files, t) {
    const row = [], size = t.big ? 'big ' : 'small ', move = clamp(t.move), load = clamp(t.load);
    let sum = 0;
    for (const [kind, weight] of [['free', 1 - load], ['load', load]]) {
      const pair = between(files, 'mech_joint', [size + 'slow ' + kind, size + 'fast ' + kind], move, 0.86 + 0.28 * move);
      for (const [one, g, rate] of pair.row) row.push([one, g * Math.sqrt(weight), rate]);
      sum += pair.share ** 2 * weight;
    }
    return [{ row, share: Math.sqrt(sum), part: 'share', loud: 0.22 + 0.7 * move + 0.35 * load, done: true }];
  },
  rotor(files, t, state = {}) {
    const tip = (t.rpm / 60) * 6.283 * t.radius, fast = clamp(tip / 75, 0, 1.6), big = t.mass > 20,
      own = big ? 'flywheel' : `rotor_${t.kind ?? 'disc'}`;
    // a disc stands in for a bar or a drum until they are recorded. Its own note is the wrong one then: it is held down, and the blades
    // stay computed
    const guest = !files.all(own).some((o) => o.rpm > 0) && !big && t.kind !== 'shell', name = guest ? 'rotor_disc' : own,
      air = nearest(files.all(name), t.rpm, (state.air ??= {}));
    const motor = driven(files, 'motor_brushless', t.rpm * t.gear, t.load, state);
    return [{ ...air, part: 'air', least: guest ? 0.5 : 0, dip: guest ? 14 : 0,
      loud: (big ? fast ** 1.2 : (fast / 1.1) ** 1.5) * (guest ? 0.8 : 1) },
      { ...motor, part: 'motor', loud: t.motor * 0.5 * clamp((t.rpm * t.gear) / 1500) * (0.4 + 0.6 * t.load) }];
  },
  drive(files, t, state = {}) {
    const out = [];
    for (const [side, v] of [t.left, t.right].map(Math.abs).entries()) {
      // the second one a little off: two copies of one recording at the same speed are a comb
      const m = driven(files, 'motor_geared', v * 60 * t.gear * (side ? 1.012 : 1), t.load, (state[side] ??= {}));
      out.push({ ...m, part: 'share', loud: 0.71 * clamp(v / 5) * (0.5 + t.load) });
    }
    // slip 0..1: the tyres turn faster than the machine drives, see client/sound/watch.js
    const v = Math.max(Math.abs(t.left), Math.abs(t.right)), roll = files.loop('tyres_steel', 'rolling'), held = files.loop('motor_stall'),
      spin = files.loop('tyres_steel', 'spinning'), slip = spin ? clamp(t.slip ?? 0) : 0;
    if (roll) out.push({ row: [[roll, 1, clamp(0.6 + v / 25, 0.6, 1.3)]], share: 1, loud: 0.3 * clamp(v / 8) * (1 - slip) });
    if (spin && slip > 0.02) out.push({ row: [[spin, 1, clamp(0.7 + v / 30, 0.7, 1.3)]], share: 1, loud: 0.8 * slip });
    if (held) out.push({ row: [[held, 1, 1]], share: 1, loud: 0.7 * clamp(1 - v * 3) * clamp(t.load * 2 - 0.6) });
    return out;
  },
  engine(files, t, state) {
    const name = engineName(t), work = clamp(Math.max(t.load, t.throttle * 0.8));
    // the computed one revs by itself when the physics does not say how fast it turns
    const to = t.rpm > 0 ? t.rpm : t.idle + (t.most - t.idle) * t.throttle * (1 - 0.35 * t.load);
    state.v ??= to;
    state.v += (to - state.v) * 0.12;
    const like = engineLike(t), hurt = t.hurt > 0.5 && like ? files.loop(name, 'hurt') : null, loud = engineLoud(work, state.v / t.most) * clamp((t.litres / 5) ** 0.2, 0.6, 1.2);
    if (!like) return [{ row: [], share: 0, part: 'share' }];
    return [{ ...(hurt ? { row: [[hurt, 1, (state.v * like) / (hurt.rpm ?? state.v * like)]], share: 1 } : driven(files, name, state.v * like, work, state)), part: 'share', loud }];
  },
  hydraulics: (files, t) => {
    const over = files.loop('relief_valve');
    // it whines with the speed of whatever drives it and gets loud with what it has to push. With nothing to do it is hardly there
    return [{ ...between(files, 'hydraulic_pump', ['idle', 'full'], t.push * (0.35 + 0.65 * t.flow), clamp(0.75 + 0.45 * (t.turn ?? 0.5), 0.6, 1.3)), part: 'share', loud: 0.15 + 0.85 * clamp(t.flow * (0.45 + 0.75 * t.push)) },
      ...(over ? [{ row: [[over, 1, 1]], share: 1, loud: clamp((t.push - 0.93) * 14) * (0.3 + 0.7 * (t.turn ?? 0.5)) }] : [])];
  },
  tracks: (files, t) =>
    // one side slower than the other drags its links sideways over the ground: the pins squeal. Only the computed one can do that, so it stays
    [{ ...between(files, 'tracks', ['slow', 'fast'], (t.v - 0.6) / 2.4, clamp(0.7 + t.v / 6, 0.7, 1.35)), part: 'share', least: 0.75 * clamp(Math.abs(t.turn ?? 0) / 0.8),
      loud: clamp(Math.max(t.v, Math.abs(t.turn ?? 0)) / 1.2) }],
  tyres: (files, t) =>
    [{ ...between(files, 'big_tyres', ['rolling', 'spinning'], t.slip, clamp(0.7 + t.v / 30, 0.7, 1.3)), part: 'share',
      loud: clamp(t.v / 8 + t.slip) }],
  scrape: (files, t) => [{ ...between(files, 'scrape_floor', ['slow', 'fast'], t.v / 2), part: 'share', loud: clamp(t.v) }],
  fire: (files, t) => [{ ...between(files, 'fire', ['small', 'big'], (t.size - 0.3) * 2), part: 'share', loud: 0.6 + 0.4 * t.size }],
  // the workshop: running free and cutting
  drill: (files, t) => [{ ...between(files, 'drill', ['free', 'cut'], t.touch), part: 'share' }],
    grinder: (files, t) => [{ ...between(files, 'grinder', ['free', 'cut'], t.touch), part: 'share' }],
  bandsaw: (files, t) => [{ ...between(files, 'bandsaw', ['free', 'cut'], t.feed), part: 'share' }],
    mill: (files, t) => [{ ...between(files, 'mill', ['free', 'cut'], t.feed), part: 'share' }],
  lathe: (files, t) => [{ ...between(files, 'lathe', ['free', 'cut'], t.feed), part: 'share' }],
    waterjet: (files) => [{ ...single(files, 'waterjet'), part: 'share' }],
  plasma: (files) => [{ ...single(files, 'plasma'), part: 'share' }], tig: (files) => [{ ...single(files, 'weld_tig'), part: 'share' }],
    mig: (files) => [{ ...single(files, 'weld_mig'), part: 'share' }],
  printer: (files) => [{ ...single(files, 'printer_3d'), part: 'share' }],
    roll: (files, t) => [{ ...single(files, 'trolley', clamp(0.7 + 0.3 * t.v, 0.7, 1.3)), part: 'share', loud: clamp(Math.abs(t.v)) }],
  gantry: (files, t) =>
    [{ ...single(files, 'gantry', clamp(0.75 + 0.25 * Math.abs(t.v), 0.7, 1.3)), part: 'share', loud: clamp(Math.abs(t.v) * 2) }],
  hoist: (files, t) =>
    [{ ...single(files, 'hoist', clamp(0.8 + 0.4 * Math.abs(t.v), 0.7, 1.3)), part: 'share', loud: clamp(Math.abs(t.v) * 4) }],
  // the air of a room has its lamps on the recording already. place: see desk.room()
  air: (files, t) => [{ ...single(files, `room_${t.place}`), part: 'share' }],
    lamps: (files, t) => [{ row: [], share: files.loop(`room_${t.place}`) ? 1 : 0, part: 'share' }],
  // --- and what nobody computes, see STEADY ---
  // a blade that stays on the metal. hard 0..1.5: how much it takes off
  grind: (files, t) => [{ ...single(files, soft(t) ? 'grind_aluminium' : 'grind_steel', 0.85 + 0.2 * clamp(t.hard)), loud: heard(t) }],
  // many teeth in it. big: as tall as a person, and then also while it runs free
  saw: (files, t) => (t.big ? [{ ...between(files, 'big_saw', ['free', 'cut'], t.hard * 1.5, clamp(t.rpm / 900, 0.6, 1.3)), loud: 0.35 + 0.65 * heard(t) }]
    : [{ ...single(files, 'saw_cut', 0.85 + 0.2 * clamp(t.hard), soft(t) ? 'aluminium' : 'steel'), loud: heard(t) }]),
  // bent, or with a tooth gone. hard: how far it is out
  shaking: (files, t, state = {}) => {
    const own = nearest(files.all('rotor_damaged'), t.rpm, (state.own ??= {})); return [{ ...own, loud: heard(t) * clamp(t.rpm / 2500) }];
  },
  bearing: (files, t) => [{ ...single(files, 'bearing_bad', clamp(0.55 + t.rpm / 7000, 0.55, 1.35)), loud: heard(t) * clamp(t.rpm / 1500) }],
  slipping: (files, t) => [{ ...single(files, 'belt_squeal', 0.9 + 0.2 * clamp(t.hard)), loud: heard(t) }],
  arc: (files, t) => [{ ...single(files, 'arc', t.big ? 0.85 : 1), loud: heard(t) }],
  leak: (files, t) => [{ ...single(files, 'gas_leak', 0.8 + 0.35 * clamp(t.hard)), loud: heard(t) }],
  burning: (files, t) => [{ ...single(files, 'fuel_fire', 1, 'burn'), loud: heard(t) }],
  // boiling water, out of a hole as wide as a finger: the gas recording half as fast. What a pump throws out of a cut hose: oil through a slit
  steam: (files, t) => [{ ...single(files, 'gas_leak', 0.5 + 0.12 * clamp(t.hard)), loud: heard(t) }],
  jet: (files, t) => [{ ...single(files, 'relief_valve', 0.85 + 0.3 * clamp(t.hard)), loud: heard(t) }],
};
const soft = (t) => /alumin|brass|copper|plastic|clear|wood|carbon/.test(stuffOf(t.material ?? 'steel', 'steel'));
const heard = (t) => clamp(t.hard, 0, 1.5) ** 0.7;

const steady = (db, start = {}) => ({ group: 'fight', reach: 4.5, db, start: { on: 1, hard: 1, rpm: 3000, material: 'steel', big: 0, ...start } });
/** What only a recording can do: asked for with loop() like any machine. hard 0..1 is how much of it there is */
export const STEADY = {
  cab_room: steady(-34),
  grind: steady(-23), saw: steady(-23, { reach: 6 }), shaking: steady(-29), bearing: steady(-32), slipping: steady(-33), arc: steady(-30),
  leak: steady(-33), burning: steady(-29), steam: steady(-31, { reach: 8 }), jet: steady(-29, { reach: 8 }),
};
/** Which recordings a machine of that name can use. The two that turn in every fight ask for theirs by speed, see needs() in files.js */
export const FOR = {
  drill: ['drill'], grinder: ['grinder'], bandsaw: ['bandsaw'], mill: ['mill'], lathe: ['lathe'], waterjet: ['waterjet'], plasma: ['plasma'],
  tig: ['weld_tig'], mig: ['weld_mig'], printer: ['printer_3d'], roll: ['trolley'], gantry: ['gantry'], hoist: ['hoist'],
  scrape: ['scrape_floor'], fire: ['fire_small', 'fire_big'], hydraulics: ['hydraulic_pump', 'relief_valve'], tracks: ['tracks'],
  tyres: ['big_tyres'], saw: ['saw_cut'], shaking: ['rotor_damaged'], bearing: ['bearing_bad'], slipping: ['belt_squeal'], arc: ['arc'],
  leak: ['gas_leak'], burning: ['fuel_fire'], steam: ['gas_leak'], jet: ['relief_valve'], grind: ['grind_steel', 'grind_aluminium'],
};

/** What stands in for the computed machine where there is none: silent, and it has run down a moment after it is switched off */
export function hollow(at) {
  const made = { node: at.createGain(), over: null, post(m) { if (m.set?.on === 0) setTimeout(() => made.over?.(), 700); } }; return made;
}

/** What a machine is told, and for every number that nobody has said yet the usual one, as the computed machine does it (runs/run.js) */
export function known(run, told) {
  const t = { ...run.of?.start, ...run.start };
  for (const [k, v] of Object.entries(told)) if (v !== undefined && !(typeof t[k] === 'number' && !Number.isFinite(Number(v)))) t[k] = v;
  return t;
}

/** The recorded part of a machine beside its computed one. Has the same door: node, post() */
export class Beside {
  constructor(files, at, loop, made, run) {
    Object.assign(this, { files, at, loop, made, run, on: new Map(), state: {}, rest: {}, idle: at.currentTime, came: [] });
    this.node = at.createGain(); this.own = at.createGain(); this.own.gain.value = 0;
    this.dip = Object.assign(at.createBiquadFilter(), { type: 'peaking' }); this.dip.Q.value = 5;
    this.own.connect(this.dip).connect(this.node); made.node.connect(this.node);
    this.follow(true);
  }

  set over(f) { this.made.over = f; }

  post(m) {
    if (m.gone) {
      for (const { source } of this.on.values()) source.stop(); this.on.clear(); this.made.post(m); this.made.node.disconnect(); return;
    }
    if (m.park !== undefined) { this.parked = m.park; this.made.post({ park: m.park || this.silent }); return; }
    this.made.post({ set: { ...m.set, ...this.rest } }); this.follow();
  }

  follow(first = false) {
    const { at, loop, files, run } = this, now = at.currentTime, slow = loop.told.slow ?? 1, t = known(run, loop.told),
      lit = new Map(), rest = {}, on = t.on > 0;
    const put = (param, v, lag = 0.03) => { if (first) param.value = v; else param.setTargetAtTime(v, now, lag); };
    // how fast it is in life says which recording
    for (const k of ['rpm', 'left', 'right', 'v']) if (t[k]) t[k] /= slow;
    if (!on) this.idle = now;
    let dip = 0, tone = 0, most = 0;
    for (const [j, { row, share, part, loud = 1, least = 0, dip: d = 0, done = false }] of MACHINES[loop.name](files, t, this.state)
      .entries()) {
      // recordings that were still on their way when the machine started come in slowly, and the computed one goes as slowly
      if (row.length) this.came[j] ??= first || now - this.idle < 0.15 ? -9 : now;
      const late = ease((now - (this.came[j] ?? -9)) / NEW);
      const carries = (done ? 1 : Math.sin((share * Math.PI) / 2)) * Math.sin((late * Math.PI) / 2);
      for (const [one, g, rate] of row) {
        // with a clear note in it, it steps back further when it has been there for long: see desk.drones()
        const level = g * carries * loud * gain(run.db - one.lufs) * slow ** 0.75 * (one.tone ? 1 - 0.35 * (loop.tired ?? 0) : 1);
        lit.set(`${j} ${one.file}`, [one, level, rate * slow]);
        if (one.tone && level > most) { most = level; tone = one.tone * rate * slow; dip = d; }
      }
      if (part) {
        const left = Math.max(least, Math.cos((Math.min(1, share * late) * Math.PI) / 2)) * (loop.told[part] ?? 1);
        rest[part] = Math.min(rest[part] ?? 1, left);
      }
    }
    for (const [k, [one, level, rate]] of lit) {
      let s = this.on.get(k);
      if (!s) {
        if (level < 1e-4) continue;
        const source = at.createBufferSource(), g = at.createGain();
        source.buffer = one.buffer;
        source.loop = true;
        g.gain.value = first ? level : 0;
        source.playbackRate.value = rate;
        source.connect(g).connect(this.own);
        source.start(now, Math.random() * one.buffer.duration);
        this.on.set(k, (s = { source, g }));
      }
      // one speed takes over from another: up a little quicker than the other goes down, and the sum of both stays even
      put(s.g.gain, level, 0.05); put(s.source.playbackRate, on ? rate : rate * 0.3, on ? 0.022 : 0.5);      // switched off, it runs down
    }
    for (const [k, s] of this.on) if (!lit.has(k)) { s.g.gain.setTargetAtTime(0, now, 0.11); s.source.stop(now + 0.8); this.on.delete(k); }
    put(this.own.gain, on ? 1 : 0, on ? 0.02 : 0.3);
    // a note that has been there for a while is what tires an ear: it goes back further than the rest
    if (tone) { put(this.dip.frequency, tone); put(this.dip.gain, -Math.max(dip, 11 * (loop.tired ?? 0)), 0.2); }
    this.rest = rest; const silent = on && Object.values(rest).length > 0 && Object.values(rest).every((x) => x < 0.02);
    if (silent !== !!this.silent) { this.silent = silent; this.made.post({ park: silent || !!this.parked }); }
  }
}

