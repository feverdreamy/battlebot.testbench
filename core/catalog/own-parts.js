// Home-made components: motors wound by hand, packs soldered from cells, coiled springs, turned cylinders, cut gears.
// Each maker takes what an agent wrote and gives { entry, notes }, or throws an Error that says what to change.
// The formulas are the ones behind the shop (formulas.js), so an own motor with the shop's dimensions is the shop's motor.
import {
  CHEMISTRY, MAGNETS, PITCHES, beltPitchDiameter, brushed, brushless, buckleN, burstBar, chainPitchDiameter, coilSpring,
  pistonN, round, shaftYieldNm,
  toothBreakNm, tubeMass, windingFactor,
} from './formulas.js';
import { component } from './build.js';
import { batterySpec, ROUND_CELLS } from './electrics.js';
import { grubHoldNm, keyHoldNm, TOOTH_N, wheelMass } from './drivetrain.js';
import { adapter } from '../adapters.js';
import { hubHolds, ramClosed, ramMass, springSpec } from './hardware.js';
import { JOINT_TAKES, cell, controller, gearhead, joint, motorIn } from './own-joints.js';

const { PI, ceil, floor, max, min, sqrt, tan, atan } = Math;
const cents = (x) => (x < 10 ? round(x, 2) : Math.round(x));
const say3 = (x) => String(round(x));

// ---- reading what somebody wrote ----------------------------------------------------------------

// Everything a maker reads, for the manual and for whoever wrote something else.
export const TAKES = {
  motor: 'type, stator {d, h, bore} or armature {d, h}, slots, poles, turns or kv, strands, wire, term, paths, gap, magnets, magnet, shaft, out, length, housing, sensored, volts',
  battery: 'cell, s, p, layout, axis',
  spring: 'type, wire, coil, turns, length, material',
  ram: 'bore, stroke, rod, wall, pin, closed, bar, material',
  tank: 'd, length, wall, bar, gas, material',
  gear: 'module, teeth, w, bore, boss, bossL, key, cutouts, material, internal, od',
  worm: 'module, starts, d, w, bore, boss, bossL, key, cutouts, material',
  rack: 'module, length, w, h, material',
  pulley: 'pitch, teeth, w, bore, flange, boss, bossL, key, cutouts, material, and d and ribs for pj',
  sprocket: 'pitch, teeth, w, bore, boss, bossL, key, cutouts, material',
  wheel: 'd, w, bore, tyre, core, rim, spokes, blocks',
  hub: 'd, od, w, flange, boss, pcd, holes, bolt, key, slips, material',
  shaft: 'd, length, bore, shape, material',
  adapter: 'a, b, length, stub, material',
  ...JOINT_TAKES,
};
// Other words for the same measure
const SAME = { diameter: 'd', dia: 'd', width: 'w' };
const SAME_IN = {
  hub: { length: 'w', bore: 'd', thickness: 'flange', bolts: 'holes', bolt_circle: 'pcd', slip: 'slips' },
  gear: { length: 'w', thickness: 'w' }, pulley: { length: 'w', thickness: 'w' }, sprocket: { thickness: 'w', chain: 'pitch' },
  wheel: { length: 'w', tread: 'tyre' }, worm: { length: 'w' }, shaft: { l: 'length' }, tank: { l: 'length' }, spring: { free: 'length' },
};

/** The order in the words the maker knows. What it knows already is left alone. */
export function inOurWords(spec, what) {
  const known = TAKES[what] ?? '';
  const out = {};
  for (const [key, value] of Object.entries(spec)) {
    const ours = SAME_IN[what]?.[key] ?? SAME[key];
    out[ours && !(ours in spec) && !new RegExp(`\\b${key}\\b`).test(known) ? ours : key] = value;
  }
  return out;
}

/** Reads fields with a range and remembers which were used, so that leftovers can be pointed out. */
export class Ask {
  constructor(spec, materials) {
    this.spec = spec;
    this.materials = materials;
    this.what = spec.make;
    this.used = new Set(['make', 'id', 'name', 'note', 'colour', 'finish']);
    this.notes = [];
  }

  fail(text) { throw new Error(`make ${this.what}: ${text}`); }

  note(text) { this.notes.push(text); }

  raw(key) {
    this.used.add(key);
    return this.spec[key];
  }

  number(key, { from = 0.01, to = Infinity, or, about = 'mm', whole = false } = {}) {
    const value = this.raw(key);
    if (value === undefined || value === null) {
      if (or !== undefined) return or;
      return this.fail(`say ${key} (${about}).`);
    }
    const x = Number(value);
    if (typeof value === 'object'
      || !Number.isFinite(x)) this.fail(`${key} should be a number (${about}), not ${JSON.stringify(value)}.`);
    if (x < from || x > to) this.fail(`${key}: ${x} is outside what can be made, ${from}${to < Infinity ? ` to ${to}` : ' or more'} (${about}).`);
    if (whole && !Number.isInteger(x)) this.fail(`${key} has to be a whole number, not ${x}.`);
    return x;
  }

  choice(key, options, or) {
    const value = this.raw(key) ?? or;
    if (options.includes(value)) return value;
    return this.fail(value === undefined ? `say ${key}: ${options.join(', ')}.`
      : `${key} "${value}" is not one of ${options.join(', ')}.`);
  }

  material(key, or, fits) {
    const id = this.raw(key) ?? or;
    const m = this.materials[id];
    if (!m) this.fail(`there is no material "${id}" for ${key}.`);
    const why = fits?.(m);
    if (why) this.fail(`${m.name} ${why}`);
    return m;
  }

  /** Dimensions given as an object, such as stator: {d, h}. */
  inner(key, fields) {
    const value = this.raw(key);
    if (!value || typeof value !== 'object') this.fail(`say ${key}: {${fields}}, in mm.`);
    const ask = new Ask({ make: this.what, ...value }, this.materials);
    ask.fail = (text) => this.fail(`${key}: ${text}`);
    ask.owner = key;
    return ask;
  }

  leftovers() {
    const extra = Object.keys(this.spec).filter((k) => !this.used.has(k));
    if (extra.length) this.note(`${extra.join(', ')}: not used for a ${this.what}. It takes ${TAKES[this.what]}.`);
  }
}

const isMetal = (m) => ['steel', 'aluminium', 'titanium', 'magnesium', 'tungsten', 'copper', 'lead'].includes(m.family);
const mustBeSolid = (m) => (['foam', 'rubber', 'vinyl', 'magnet'].includes(m.family) || m.id === 'cells'
  ? 'is too soft or too brittle for that.' : null);
// Layers of a print and glued plies come apart before the material itself does.
const wholeStrength = (m) => m.uts * (m.family === 'print' ? 0.6 : m.family === 'wood' ? 0.4 : 1);
const stockPrice = (kg, m, waste = 1.6) => kg * (m.price || 10) * waste;

// ---- motors -------------------------------------------------------------------------------------

const THREADS = [[20, 2], [40, 3], [60, 4], [80, 5], [120, 6], [Infinity, 8]];
const threadFor = (d) => THREADS.find(([most]) => d <= most)[1];
const SHAFTS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
const shaftFor = (d) => SHAFTS.reduce((best, s) => (Math.abs(s - d) < Math.abs(best - d) ? s : best));
const enamelled = (wire) => (PI / 4) * (wire * 1.08 + 0.02) ** 2;

function goodPolePairs(slots, poles) {
  const near = [];
  for (let p = 2; p <= 80; p += 2) if (windingFactor(slots, p) > 0.85) near.push(p);
  return near.sort((a, b) => Math.abs(a - poles) - Math.abs(b - poles)).slice(0, 3).sort((a, b) => a - b);
}

function checkPoles(ask, slots, poles) {
  if (slots % 3) ask.fail(`${slots} slots do not share out between three phases. Take a multiple of 3, such as ${slots + (3 - (slots % 3))}.`);
  if (poles % 2) ask.fail(`magnets come in pairs, north and south: ${poles} poles cannot be, ${poles + 1} can.`);
  const kw = windingFactor(slots, poles);
  if (kw < 0.05) ask.fail(`${slots} slots with ${poles} poles cannot be wound for three equal phases. With ${slots} slots take ${goodPolePairs(slots, poles).join(', ')} poles.`);
  if (kw < 0.8) ask.note(`${slots} slots with ${poles} poles link only ${Math.round(kw * 100)}% of the field. ${goodPolePairs(slots, poles).join(', ')} poles would do better.`);
}

/** Turns for a wanted Kv, and strands that fill the slots about half with copper, where they were left open. */
function windingOf(ask, model, base, slotsPerPhaseKv) {
  const wantKv = ask.raw('kv');
  let turns = ask.raw('turns') === undefined ? null : ask.number('turns',
    { from: 1, to: 500, whole: true, about: 'turns per tooth' });
  let wire = ask.raw('wire') === undefined ? null : ask.number('wire', { from: 0.05, to: 6, about: 'mm of bare copper' });
  let strands = ask.raw('strands') === undefined ? null : ask.number('strands',
    { from: 1, to: 400, whole: true, about: 'wires side by side' });
  if (turns === null) {
    if (!(Number(wantKv) > 0)) ask.fail('say turns (per tooth), or kv and the turns are worked out.');
    turns = max(1, Math.round(slotsPerPhaseKv / Number(wantKv)));
  }
  const { slotArea } = model({ ...base, turns, strands: 1, wire: 0.3 });
  const room = (0.55 * slotArea) / (2 * turns);
  if (wire === null) wire = strands ? sqrt((room / strands) * (4 / PI)) / 1.1
    : [0.6, 0.5, 0.4, 0.3, 0.25, 0.2, 0.15, 0.1].find((w) => room / enamelled(w) >= 5) ?? 0.08;
  if (strands === null) strands = max(1, floor(room / enamelled(wire)));
  return { turns, wire: round(wire), strands };
}

function checkFill(ask, m, { turns, strands, wire }) {
  if (m.slotArea <= 0) ask.fail('there is no room for copper between the teeth. Fewer slots, or a larger stator.');
  if (m.fill <= 0.72) return;
  const most = floor((0.72 * m.slotArea) / (2 * strands * enamelled(wire)));
  ask.fail(`${turns} turns of ${strands} x ${wire} mm do not fit: a slot has ${say3(m.slotArea)} mm2 and they need ${say3(m.fill * m.slotArea)} with their enamel. `
    + `${most >= 1 ? `${most} turns fit, or fewer strands` : 'Fewer strands'}, or thinner wire.`);
}

// Six magnets grades stand 80 C, the SH ones 150: the plain ones have to be let off earlier.
const heatShare = (magnets) => (MAGNETS[magnets].max >= 120 ? 1 : 0.85);
const minuteAmps = (coolW, heatJ, R) => sqrt((coolW + heatJ / 60) / (1.3 * R));
const leadFor = (mm2) => round(min(14, 1.1 + 1.25 * sqrt(mm2)), 2);

function motorSpec(type, m, share, { shaft, poles, sensored, volts, built }) {
  const [heatJ, coolW] = [m.heatJ * share, m.coolW * share];
  const maxA = minuteAmps(coolW, heatJ, m.R);
  return {
    type, kv: round(m.kv), R: round(m.R), I0: round(m.I0), maxA: round(maxA, 2), contA: round(sqrt(coolW / (1.3 * m.R)), 2),
    ...(poles ? { poles } : {}), ratio: 1, rpmV: round(m.kv),
    stallNm: round((9.549 / m.kv) * maxA), eff: 1, ...(volts ? { volts } : {}), inertia: round(m.inertia),
    heatJ: round(heatJ, 2), coolW: round(coolW, 2), maxRpm: round(m.maxRpm, 2),
    shaft, ...(sensored ? { sensored: true } : {}), built,
  };
}

const oneOff = (mass, { magnets = 'N42', sensored = false } = {}) =>
  cents((9 + 170 * mass) * (MAGNETS[magnets].max >= 120 ? 1.12 : magnets === 'ferrite' ? 0.6 : 1) + (sensored ? 4 : 0));

function outrunnerShape(ask, m, shaft, lobes) {
  const d = round(m.canD);
  const l = round(ask.number('length', { from: 4, to: 600, or: max(m.canL, 0.3 * d) }));
  const out = ask.number('out', { from: 0, to: 300, or: round(max(8, min(60, 0.55 * d)), 2),
    about: 'mm of shaft in front' });
  return { d, l, shaft, out, pcd: round(d * 0.6), thread: threadFor(d), lead: leadFor(m.copperMm2), lobes,
    colour: ask.spec.colour };
}

function motor(ask, COMPONENTS) {
  if (ask.spec.of !== undefined) return motorIn(ask, COMPONENTS);
  const type = ask.choice('type', ['outrunner', 'inrunner', 'brushed'], 'outrunner');
  if (type === 'brushed') return brushedMotor(ask);
  const inner = type === 'inrunner';
  const size = ask.inner('stator', inner ? 'd: across the laminations, h: their height, bore: the hole for the rotor'
    : 'd: across the teeth, h: height of the laminations');
  const D = size.number('d', { from: 6, to: 400 });
  const h = size.number('h', { from: 1.5, to: 400 });
  const stator = { d: D, h, ...(inner ? { bore: size.number('bore', { from: 3, to: D * 0.8, or: round(D * 0.48, 2) }) }
    : {}) };
  const slots = ask.number('slots', { from: 3, to: 90, or: inner || D < 60 ? 12 : D < 80 ? 18 : 24, whole: true,
    about: 'teeth of the stator' });
  const poles = ask.number('poles', { from: 2, to: 100, or: inner ? 4
    : { 12: 14, 18: 20, 24: 28 }[slots] ?? goodPolePairs(slots, slots + 2)[0], whole: true,
    about: 'magnets round the rotor' });
  checkPoles(ask, slots, poles);
  const shaft = ask.number('shaft', { from: 1, to: D * 0.5, or: shaftFor(D * 0.17) });
  const housing = ask.material('housing', 'al6061', (m) =>
    (isMetal(m) || m.family === 'print' || m.family === 'plastic' ? null
    : 'does not hold bearings. Take a metal or a hard plastic for the housing.'));
  const base = {
    type, stator, slots, poles, shaft, metal: housing.density, term: ask.choice('term', ['wye', 'delta'], 'delta'),
    paths: ask.number('paths', { from: 1, to: 8, or: 1, whole: true, about: 'parallel branches per phase' }),
    magnets: ask.choice('magnets', Object.keys(MAGNETS), 'N45'),
    ...(ask.raw('gap') === undefined ? {} : { gap: ask.number('gap', { from: 0.1, to: 10 }) }),
    ...(ask.raw('magnet') === undefined ? {} : { magnet: ask.number('magnet',
    { from: 0.3, to: 30, about: 'mm of magnet thickness' }) }),
  };
  if ((slots / 3) % base.paths) ask.fail(`${slots / 3} coils per phase do not divide into ${base.paths} equal paths.`);
  const winding = windingOf(ask, brushless, base, brushless({ ...base, turns: 1, strands: 1, wire: 0.3 }).kv);
  const m = brushless({ ...base, ...winding });
  checkFill(ask, m, winding);
  const pitch = (PI * (inner ? stator.bore : D)) / slots;
  if (pitch < 2.4) ask.fail(`${slots} teeth on ${inner ? stator.bore : D} mm are ${say3(pitch * 0.42)} mm wide each. They would bend while you wind them: fewer slots.`);
  if (MAGNETS[base.magnets].max < 120) ask.note(`${base.magnets} loses strength for good above ${MAGNETS[base.magnets].max} C, so it is given 15% less heat. ${MAGNETS[`${base.magnets}SH`] ? `${base.magnets}SH` : 'N48SH'} stands 150 C.`);
  const sensored = Boolean(ask.raw('sensored'));
  const shape = { form: type, ...outrunnerShape(ask, m, shaft, max(6, min(18, Math.round(slots / 2)))) };
  const spec = motorSpec(type, m, heatShare(base.magnets), { shaft, poles, sensored, built: { ...base, ...winding } });
  ask.note(`${say3(m.kv)} Kv, ${say3(m.R * 1000)} mOhm, ${say3(9.549 / m.kv)} Nm per ampere, slots ${Math.round(m.fill * 100)}% full of copper (${winding.turns} turns of ${winding.strands} x ${winding.wire} mm).`);
  return {
    kind: 'motor', mass: m.mass, price: oneOff(m.mass, { magnets: base.magnets, sensored }), material: housing.id,
    tough: m.mass * (inner ? 420 : 240) * (housing.tough / 36) ** 0.4, shock: inner ? 2200 : 1400,
    shape, max: { leads: round(spec.maxA * 1.6, 2) }, spec,
    title: `Hand-wound ${type}, ${round(shape.d, 2)} x ${round(shape.l, 2)} mm, ${round(m.kv, 2)} Kv`,
  };
}

function brushedMotor(ask) {
  const size = ask.inner('armature', 'd: across the armature, h: its height');
  const armature = { d: size.number('d', { from: 5, to: 300 }), h: size.number('h', { from: 3, to: 400 }) };
  const slots = ask.number('slots', { from: 3, to: 60, or: armature.d < 20 ? 5 : 12, whole: true,
    about: 'slots of the armature' });
  const poles = ask.number('poles', { from: 2, to: 8, or: armature.d > 45 ? 4 : 2, whole: true, about: 'magnets' });
  if (poles % 2) ask.fail('magnets come in pairs: 2, 4, 6 or 8 poles.');
  const shaft = ask.number('shaft', { from: 1, to: armature.d * 0.4, or: shaftFor(armature.d * 0.17) });
  const magnets = ask.choice('magnets', Object.keys(MAGNETS), 'ferrite');
  const base = { armature, slots, poles, shaft, magnets };
  const winding = windingOf(ask, brushed, base, brushed({ ...base, turns: 1, wire: 0.3 }).kv);
  const m = brushed({ ...base, ...winding });
  checkFill(ask, m, winding);
  const housing = ask.material('housing', 'steel-mild', (x) =>
    (x.family === 'steel' ? null : 'does not carry the field of the magnets. The can has to be steel.'));
  const volts = ask.number('volts', { from: 1, to: 400, or: round(min(60, (0.55 * m.maxRpm) / m.kv), 2),
    about: 'volts it is meant for' });
  const shape = { form: 'brushedcan', d: round(m.canD), l: round(m.canL), shaft,
    out: ask.number('out', { from: 0, to: 300, or: round(max(8, 0.38 * m.canD), 2) }), pcd: round(m.canD * 0.66),
    thread: threadFor(m.canD), metalEnd: m.canD > 40 };
  const spec = motorSpec('brushed', m, 1, { shaft, volts, built: { ...base, ...winding } });
  ask.note(`${say3(m.kv)} rpm per volt, ${say3(m.R * 1000)} mOhm, slots ${Math.round(m.fill * 100)}% full of copper (${winding.turns} turns of ${winding.strands} x ${winding.wire} mm).`);
  return {
    kind: 'motor', mass: m.mass, price: oneOff(m.mass * 0.5, { magnets }), material: housing.id, tough: m.mass * 380,
    shock: 1800, shape, max: { leads: round(spec.maxA * 1.6, 2) }, spec,
    title: `Hand-wound brushed motor, ${round(shape.d, 2)} x ${round(shape.l, 2)} mm, ${round(m.kv, 2)} Kv`,
  };
}

// ---- batteries ----------------------------------------------------------------------------------

const LAYOUTS = ['stack', 'flat', 'line'];

/** Where the cells go when only a word is given. size: [x, y, z] of a cell with its wrap. */
function arrange(word, n, [x, y, z]) {
  if (word === 'stack') return Array.from({ length: n }, (_, i) => [0, 0, (i - (n - 1) / 2) * z]);
  if (word === 'line') return Array.from({ length: n }, (_, i) => [(i - (n - 1) / 2) * x, 0, 0]);
  // Flat: about as long as it is wide, in full rows where the number allows it.
  const ideal = sqrt((n * x) / y);
  const off = (k) => Math.abs(Math.log(k / ideal)) + (n % k ? 0.6 : 0);
  const across = Array.from({ length: n }, (_, i) => i + 1).reduce((best, k) => (off(k) < off(best) ? k : best));
  const rows = ceil(n / across);
  return Array.from({ length: n }, (_, i) => {
    const row = floor(i / across);
    // back and forth, so that neighbours in the circuit are neighbours
    const col = row % 2 ? across - 1 - (i % across) : i % across;
    return [(row - (rows - 1) / 2) * x, (col - (across - 1) / 2) * y, 0];
  });
}

function readLayout(ask, n, size) {
  const layout = ask.raw('layout');
  if (layout === undefined || typeof layout === 'string') {
    const word = layout ?? 'stack';
    if (!LAYOUTS.includes(word)) ask.fail(`layout "${word}" is not one of ${LAYOUTS.join(', ')}. Or give a list with the middle of every cell: [[x, y, z], …].`);
    return arrange(word, n, size);
  }
  if (!Array.isArray(layout) || layout.some((p) => !Array.isArray(p) || p.length < 2
    || p.some((x) => !Number.isFinite(Number(x))))) ask.fail('layout: a list with the middle of every cell, [[x, y, z], …] in mm. A fourth number turns the cell about Z, in degrees.');
  if (layout.length !== n) ask.fail(`layout has places for ${layout.length} cells, and s x p makes ${n}.`);
  return layout.map(([x, y, z = 0, deg = 0]) => (deg ? [Number(x), Number(y), Number(z), Number(deg)]
    : [Number(x), Number(y), Number(z)]));
}

const corners = ([x, y, , deg = 0], [l, w]) => {
  const a = (deg * PI) / 180;
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([u, v]) =>
    [x + (u * l * Math.cos(a) - v * w * Math.sin(a)) / 2, y + (u * l * Math.sin(a) + v * w * Math.cos(a)) / 2]);
};

/** Do two flat rectangles overlap by more than `slack` mm? Looks for a line that separates them. */
function rectanglesMeet(a, b, slack) {
  for (const box of [a, b]) {
    for (let i = 0; i < 2; i++) {
      const [p, q] = [box[i], box[i + 1]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const axis = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      const [ra, rb] = [a, b].map((pts) => { const d = pts.map(([x, y]) => x * axis[0] + y * axis[1]);
        return [min(...d), max(...d)]; });
      if (ra[1] - rb[0] < slack || rb[1] - ra[0] < slack) return false;
    }
  }
  return true;
}

function checkRoom(ask, at, size, isRound, axis) {
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const gap = at[i].slice(0, 3).map((v, k) => Math.abs(v - at[j][k]));
    let hit;
    if (isRound) {
      const k = { x: 0, y: 1, z: 2 }[axis];
      const beside = Math.hypot(...gap.filter((_, n) => n !== k));
      hit = beside < size[0] - 0.8 && gap[k] < size[2] - 0.8;
    } else hit = gap[2] < size[2] * 0.9 && rectanglesMeet(corners(at[i], size), corners(at[j], size), 0.8);
    if (hit) ask.fail(`cells ${i + 1} and ${j + 1} of the layout are in the same place. One is ${size.map((x) => round(x, 3)).join(' x ')} mm.`);
  }
}

function battery(ask, COMPONENTS) {
  const id = String(ask.raw('cell') ?? '');
  const cell = COMPONENTS[id];
  const known = Object.values(COMPONENTS).filter((c) => c.spec.bare).map((c) => c.id);
  if (!cell?.spec.bare) ask.fail(`${id ? `"${id}" is ${cell?.kind === 'battery' ? 'a finished pack' : 'not a cell'}. ` : ''}Say cell: one of ${known.join(', ')}.`);
  const s = ask.number('s', { from: 1, to: 60, whole: true, about: 'cells in series' });
  const p = ask.number('p', { from: 1, to: 60, or: 1, whole: true, about: 'groups side by side' });
  const n = s * p;
  if (n > 160) ask.fail(`${n} cells are more than anybody solders. 160 is the most for one pack.`);
  const can = ROUND_CELLS[id];
  const axis = can ? ask.choice('axis', ['x', 'y', 'z'], 'z') : 'z';
  const { l, w, h } = cell.shape;
  const pitch = can ? can.d + 0.4 : 0;
  const size = can ? [can.d, can.d, can.h] : [l, w, h];
  const word = ask.spec.layout ?? (can ? 'flat' : 'stack');
  let at = can && typeof word === 'string'
    ? readLayout(new Ask({ make: 'battery', layout: word }, {}), n,
      word === 'stack' ? [pitch, pitch, can.h + 1] : [pitch, pitch, can.h])
    : readLayout(ask, n, [l + 9, w + 1, h * 1.02]);
  ask.used.add('layout');
  if (can && typeof word === 'string') at = at.map((q) => ({ x: [q[2], q[0], q[1]], y: [q[0], q[2], q[1]], z: q })[axis]);
  checkRoom(ask, at, size, Boolean(can), axis);

  const cableMm = at.slice(1).reduce((sum, q, i) => sum + max(0,
    Math.hypot(...q.slice(0, 3).map((v, k) => v - at[i][k])) - (can ? can.d * 1.2 : Math.hypot(h * 1.5, 8))), 0);
  const amps = cell.spec.amps * p;
  const mm2 = max(0.5, min(13, amps / 14));
  const lead = leadFor(mm2 * 1.1);
  const R = (s * cell.spec.R) / p + 0.0002 * s + (0.0184 * (cableMm / 1000)) / mm2 + 0.0008;
  const mass = n * cell.mass * 1.03 + 0.0005 * n + (cableMm / 1000) * mm2 * 0.012 + 0.0018 * lead;
  const plain = !can && (ask.spec.layout ?? 'stack') === 'stack' && n <= 24;
  const shape = can
    ? { form: 'roundpack', d: can.d, h: can.h, at, axis, lead, colour: ask.spec.colour ?? cell.shape.colour }
    : plain ? { form: 'softpack', l, w, h: round(n * h * 1.02 + 1), cells: n, lead, colour: ask.spec.colour }
      : { form: 'pouchpack', l, w, h, at, lead, colour: ask.spec.colour };
  const spec = batterySpec(cell.spec.chemistry, { cells: s, parallel: p, Ah: round(cell.spec.Ah * p), C: cell.spec.C, R });
  if (cableMm > 300) ask.note(`${Math.round(cableMm)} mm of cable between the cells: it weighs, and it can be cut.`);
  ask.note(`${spec.volts} V (${spec.full} V full), ${spec.Ah} Ah, ${spec.Wh} Wh, ${spec.amps} A steady, ${say3(spec.R * 1000)} mOhm${CHEMISTRY[spec.chemistry].burns ? '' : '. It does not burn'}.`);
  return {
    kind: 'battery', mass, price: cents(n * (cell.price + 0.4) + 3), material: cell.material,
    tough: can ? 10 + 45 * mass : 3 + 20 * mass, shock: can ? 1500 : 850,
    shape, max: { out: round(amps * 1.8, 2) }, spec, title: `Own pack, ${s}S${p > 1 ? `${p}P` : ''} of ${cell.name}`,
  };
}

// ---- springs ------------------------------------------------------------------------------------

function spring(ask) {
  const type = ask.choice('type', ['compression', 'extension', 'torsion'], 'compression');
  const wire = ask.number('wire', { from: 0.2, to: 40 });
  const coil = ask.number('coil', { from: 1, to: 400, about: 'mm, middle of the wire to middle of the wire' });
  const turns = ask.number('turns', { from: 0.5, to: 80, about: 'turns that work' });
  const m = ask.material('material', 'spring-steel', (x) =>
    (isMetal(x) && x.family !== 'lead' ? null
    : 'cannot be wound into a spring that keeps its shape. Take spring-steel or ti64.'));
  const index = coil / wire;
  if (index < 3) ask.fail(`a ${wire} mm wire cannot be wound round so tightly: coil / wire is ${say3(index)} and has to be 3 or more. Coil ${ceil(wire * 3)} mm, or thinner wire.`);
  if (index > 20) ask.note(`coil / wire is ${say3(index)}: it wobbles and catches on itself. Give it something to run on.`);
  // Beyond its yield a spring stays squashed. Hard-drawn wire is fine up to near its breaking strength.
  const metal = { ...m, uts: min(m.uts, m.yield * 1.15), shear: m.shear ?? m.modulus / 2.6 };
  const shut = (turns + 2) * wire;
  const length = type === 'torsion' ? undefined : ask.number('length',
    { from: 1, to: 1500, or: null, about: 'mm without load' }) ?? undefined;
  if (type === 'compression' && length !== undefined
    && length < shut * 1.03) ask.fail(`${turns} turns and two closed ends of ${wire} mm wire are ${say3(shut)} mm tall with the coils touching, so it cannot be ${length} mm long.`);
  if (type === 'extension' && length !== undefined && length < turns * wire
    + coil) ask.fail(`${turns} turns of ${wire} mm wire and two hooks need ${ceil(turns * wire + coil)} mm at least.`);
  const s = coilSpring({ type, wire, coil, turns, length, material: metal });
  const shape = { form: 'spring', type, wire, coil, turns, look: m.look,
    ...(type === 'torsion' ? {} : { length: round(s.free) }) };
  if (s.limit === 'coils close up') ask.note(`its coils touch after ${say3(s.travel)} mm, before the wire is fully used. A longer spring stores more.`);
  const spec = springSpec(type, { wire, coil, turns, length }, metal);
  ask.note(type === 'torsion' ? `${spec.rate} Nm per radian, ${spec.maxNm} Nm at ${spec.travelDeg} degrees, ${spec.J} J.`
    : `${spec.rate} N/mm, ${spec.maxN} N after ${spec.travel} mm, ${spec.J} J.`);
  return {
    kind: 'spring', mass: s.mass, price: cents(6 + stockPrice(s.mass, m, 2.2) + s.wireLength / 500), material: m.id,
    tough: 30 + s.mass * m.tough * 5, shock: 20000, shape, spec,
    title: `Own ${{ compression: 'push', extension: 'pull', torsion: 'hinge' }[type]} spring, ${wire} mm ${m.name}`,
  };
}

// ---- cylinders and bottles ----------------------------------------------------------------------

// What a tube of this wall holds before it splits, and what a builder may use of it.
const bursts = (od, wall, m) => burstBar(od, wall, wholeStrength(m) * (m.family === 'print' ? 0.5 : 1));
const holdsGas = (m) => mustBeSolid(m) ?? (m.family === 'wood' ? 'leaks.' : null);

function ram(ask) {
  const bore = ask.number('bore', { from: 4, to: 200 });
  const stroke = ask.number('stroke', { from: 5, to: 800 });
  const rod = ask.number('rod', { from: 2, to: bore * 0.8, or: round(bore * 0.4, 2) });
  const wall = ask.number('wall', { from: 0.4, to: 40, or: max(1.5, round(bore * 0.07, 2)) });
  const pin = ask.number('pin', { from: 2, to: 60, or: max(3, Math.round(rod * 0.65)) });
  const m = ask.material('material', 'al6061', holdsGas);
  const burst = bursts(bore + 2 * wall, wall, m);
  const most = min(70, burst / 5);                                  // threads, caps and seals give up long before the tube
  const bar = ask.number('bar', { from: 1, to: 300, or: round(max(1, min(10, most)), 2), about: 'bar it is made for' });
  if (bar > min(burst / 2, 120)) {
    const need = (bar * 5 * bore) / (20 * wholeStrength(m));
    ask.fail(burst / 2 < bar ? `a ${wall} mm wall of ${m.name} splits at ${Math.round(burst)} bar, and the caps let go at half of that. For ${bar} bar the wall has to be ${say3(need)} mm.`
      : `no seal in the store holds ${bar} bar. 120 is the most.`);
  }
  if (bar > most) ask.note(`${bar} bar is more than this cylinder likes (${Math.round(most)} bar with a margin). A dent and it goes.`);
  const closed = ask.number('closed', { from: stroke + 10, to: 2000, or: ramClosed(bore, stroke, pin),
    about: 'mm between the pins when it is shut' });
  if (closed < ramClosed(bore, stroke,
    pin) * 0.93) ask.fail(`a stroke of ${stroke} mm with piston, caps and eyes needs ${ramClosed(bore, stroke, pin)} mm between the pins when it is shut.`);
  const shape = { bore, stroke, rod, wall, closed, pin };
  const mass = ramMass(shape, m.density);
  const N = pistonN(bore, bar);
  const buckles = buckleN(rod, stroke + closed * 0.35);
  if (buckles < N) ask.note(`the ${rod} mm rod folds up at ${Math.round(buckles)} N, and the piston pushes with ${Math.round(N)} N. Thicker rod or shorter stroke.`);
  const litres = (PI / 4) * bore * bore * stroke * 1e-6;
  ask.note(`${Math.round(N)} N at ${bar} bar, ${say3((N * stroke) / 1000)} J a stroke, ${say3(litres * (bar + 1))} litres of gas a shot.`);
  return {
    kind: 'ram', mass, price: cents((12 + bore * stroke * 0.0072) * (1 + max(0, bar - 10) / 18)
      + stockPrice(mass * 0.6, m, 0.8)), material: m.id, tough: 40 + mass * 350 * (m.tough / 36) ** 0.4, shock: 6000,
    shape: { form: 'ram', ...shape, look: m.look, colour: ask.spec.colour },
    spec: {
      kind: 'pneumatic', bore, stroke, rod, bar, N: round(N), closed: round(closed), J: round((N * stroke) / 1000),
      litres: round(litres), freeLitres: round(litres * (bar + 1)), breakN: round(min(buckles, 3.2 * pistonN(bore, bar))),
      burstBar: round(burst),
    },
    title: `Own pneumatic ram, ${bore} x ${stroke} mm, ${bar} bar`,
  };
}

const GASES = { air: 300, n2: 300, co2: 57 };

function tank(ask) {
  const d = ask.number('d', { from: 10, to: 400 });
  const length = ask.number('length', { from: d * 0.8, to: 1500 });
  const wall = ask.number('wall', { from: 0.2, to: 40, about: 'mm of wall' });
  if (wall > d * 0.3) ask.fail(`a wall of ${wall} mm leaves no bottle inside ${d} mm.`);
  const m = ask.material('material', 'al6061', holdsGas);
  const gas = ask.choice('gas', Object.keys(GASES), 'air');
  const burst = bursts(d, wall, m);
  const bar = gas === 'co2' ? 57 : ask.number('bar', { from: 1, to: 700, or: round(min(300, burst / 2.5), 2),
    about: 'bar you fill it to' });
  ask.used.add('bar');
  const need = (bar * 2.5 * (d - 2 * wall)) / (20 * wholeStrength(m));
  if (bar >= burst / 1.1) ask.fail(`${wall} mm of ${m.name} round ${d} mm splits at ${Math.round(burst)} bar${gas === 'co2' ? ', and CO2 stands at 57 bar by itself' : ''}. It would go off while you fill it. ${say3(need)} mm of wall holds ${bar} bar with a margin.`);
  const margin = burst / bar;
  if (margin < 2.2) ask.note(`it splits at ${Math.round(burst)} bar, ${say3(margin)} times what is in it. Bottles are made for 2.5 times and more, because a scratch takes some away.`);
  const inner = d - 2 * wall;
  const litres = (PI / 4) * inner * inner * max(1, length - 2 * wall - 0.18 * d) * 0.96e-6;
  const neck = round(max(4, min(18, d * 0.17)), 2);
  const mass = tubeMass(d, inner, length * 0.92, m.density) + 2 * tubeMass(d, 0, wall * 1.4, m.density) + 0.000045 * neck ** 3
    + 0.00012 * d;
  const grams = gas === 'co2' ? round(litres * 680, 2) : undefined;
  const free = grams ? grams * 0.54 : litres * bar;
  ask.note(`${say3(litres)} litres at ${bar} bar: ${say3(free)} litres of gas once it is let out.`);
  return {
    kind: 'tank', mass, price: cents(10 + stockPrice(mass, m, 1.8) + d * length * 0.0006), material: m.id,
    tough: (20 + mass * 160 * (m.tough / 36) ** 0.4) * min(1, margin / 3), shock: 8000,
    shape: { form: 'tank', d, length: round(length), neck, look: m.look, colour: ask.spec.colour },
    spec: { litres: round(litres), bar, gas, freeLitres: round(free), maxBar: round(burst / 1.1),
    ...(grams ? { grams } : {}) },
    title: `Own tank, ${say3(litres)} l, ${bar} bar`,
  };
}

// ---- wheels with teeth --------------------------------------------------------------------------

/** Bore, boss and openings, which all of them share. room = largest diameter that is still solid under the teeth. */
function middle(ask, room, w) {
  const bore = ask.number('bore', { from: 1, to: 300, about: 'mm of shaft' });
  if (bore > room - 2) ask.fail(`a bore of ${bore} mm leaves nothing under the teeth, which start at ${say3(room)} mm.`);
  const asked = ask.raw('boss');
  const key = Boolean(ask.raw('key'));
  const wants = asked ?? (bore < 20 && room > bore * 1.5 + 3 && room < bore * 5);
  const boss = wants ? round(typeof wants === 'number' ? min(room, max(bore + 3, wants)) : min(room, bore * 1.8 + 4)) : 0;
  const bossL = boss ? round(ask.number('bossL', { from: 2, to: 200, or: 6 + bore * 0.5 })) : 0;
  const cutouts = ask.number('cutouts', { from: 0, to: 12, or: 0, whole: true, about: 'openings between hub and rim' });
  return { bore, cutouts, ...(boss ? { boss, bossL } : {}),
    holdNm: key ? round(keyHoldNm(bore), 2) : boss ? round(grubHoldNm(bore), 2) : null, w };
}

const toothPrice = (d, w, mass, m) => cents(5 + d * 0.13 + d * w * 0.006 * (0.5 + (m.cut ?? 1) * 0.3)
  + stockPrice(mass, m, 2));
const roundPart = (kind, mass, m, more) => ({ kind, mass, material: m.id, tough: 15 + mass * m.tough * 4, shock: 9000,
  ...more });

function gear(ask) {
  const module = ask.number('module', { from: 0.3, to: 12, about: 'mm of diameter per tooth' });
  const teeth = ask.number('teeth', { from: 6, to: 240, whole: true, about: 'teeth. Fewer than 6 do not mesh' });
  const w = ask.number('w', { from: 1, to: 200, or: round(module * 8), about: 'mm wide' });
  const m = ask.material('material', 'steel-4130', mustBeSolid);
  const pd = module * teeth;
  const maxNm = round(toothBreakNm({ module, teeth, w, strength: wholeStrength(m) }), 2);
  if (ask.raw('internal') || ask.raw('inside')) return ringGear(ask, { module, teeth, w, m, pd, maxNm });
  const mid = middle(ask, pd - 2.5 * module, w);
  const mass = wheelMass({ rootR: pd / 2 - 1.25 * module, outerR: pd / 2 + module, density: m.density, ...mid });
  if (teeth < 12) ask.note(`with ${teeth} teeth their feet are cut thin. 12 and more are much stronger.`);
  ask.note(`pitch diameter ${say3(pd)} mm: the centres of two gears are (${teeth} + teeth of the other) x ${module / 2} mm apart. A tooth breaks at ${maxNm} Nm.`);
  const { holdNm, ...dims } = mid;
  return roundPart('gear', mass, m, {
    price: toothPrice(pd, w, mass, m), shape: { form: 'gear', module, teeth, look: m.look, ...dims },
    spec: { module, teeth, w, bore: mid.bore, pd: round(pd, 5), od: round(pd + 2 * module, 5), maxNm, holdNm },
    title: `Own gear, module ${module}, ${teeth} teeth, ${m.name}`,
  });
}

function ringGear(ask, { module, teeth, w, m, pd, maxNm }) {
  const least = pd + 2.5 * module + 2;
  const od = ask.number('od', { from: least, to: 900, or: round(pd + 2.5 * module + max(8, 5 * module)),
    about: 'mm outside' });
  const bolts = od - least > 9 ? min(8, floor((od - least) / 4)) : 0;
  const mass = tubeMass(od, pd, w, m.density) * 0.98;
  ask.used.add('bore');
  ask.note(`teeth on the inside, pitch diameter ${say3(pd)} mm. The pinion sits (${teeth} - its teeth) x ${module / 2} mm off the middle.`);
  return roundPart('gear', mass, m, {
    price: toothPrice(od, w, mass, m), shape: { form: 'gear', inside: true, module, teeth, w, od,
      bore: round(pd - 2 * module), bolts, look: m.look },
    spec: { module, teeth, w, internal: true, pd: round(pd, 5), od, bore: round(pd - 2 * module),
      maxNm: round(maxNm * 1.2, 2), holdNm: null },
      title: `Own ring gear, module ${module}, ${teeth} teeth inside, ${m.name}`,
  });
}

function worm(ask) {
  const module = ask.number('module', { from: 0.5, to: 10, about: 'mm' });
  const starts = ask.number('starts', { from: 1, to: 4, or: 1, whole: true, about: 'threads side by side' });
  const d = ask.number('d', { from: module * 6, to: 200, or: module * 12, about: 'mm of pitch diameter' });
  const w = ask.number('w', { from: module * 4, to: 300, or: module * 20, about: 'mm long' });
  const m = ask.material('material', 'steel-4340', (x) => (isMetal(x) ? null
    : 'wears off in seconds as a worm. Take steel.'));
  const { holdNm, ...dims } = middle(ask, d - 2.4 * module, w);
  const lead = atan((module * starts) / d);
  const eff = round(tan(lead) / tan(lead + atan(0.09)), 2);
  const mass = tubeMass(d, dims.bore, w, m.density) * 0.93;
  ask.note(`one turn moves the wheel by ${starts} of its teeth, ${Math.round(eff * 100)}% efficient. ${eff < 0.5 ? 'The wheel cannot turn it back.' : 'A hard blow on the wheel can turn it back.'}`);
  return roundPart('gear', mass, m, {
    price: toothPrice(d * 1.6, w, mass, m), shape: { form: 'worm', module, starts, d, look: m.look, ...dims },
    spec: { type: 'worm', module, starts, teeth: starts, pd: d, od: d + 2 * module, w, bore: dims.bore, eff,
    maxNm: round(40 * module ** 3 * (m.uts / 1250), 2), holdNm }, title: `Own worm, module ${module}`,
  });
}

function rack(ask) {
  const module = ask.number('module', { from: 0.3, to: 12, about: 'mm' });
  const length = ask.number('length', { from: module * 10, to: 1200 });
  const w = ask.number('w', { from: 1, to: 200, or: round(module * 8) });
  const h = ask.number('h', { from: module * 1.6, to: 200, or: round(module * 5), about: 'mm from the pitch line down' });
  const m = ask.material('material', 'steel-4130', mustBeSolid);
  const mass = length * w * (h - 0.15 * module) * m.density * 1e-6;
  const teeth = floor(length / (PI * module));
  return roundPart('extra', mass, m, { price: toothPrice(length * 0.5, w, mass, m),
    shape: { form: 'rack', module, length, w, h, look: m.look },
    spec: { type: 'rack', module, teeth, w, length, maxN: round(wholeStrength(m) * w * module * 0.4, 2) },
    title: `Own rack, module ${module}, ${teeth} teeth` });
}

function pulley(ask) {
  const pitch = String(ask.raw('pitch') ?? 'htd5');
  if (PITCHES[pitch]?.kind !== 'belt') ask.fail(`pitch "${pitch}" is not a belt. htd3, htd5 and htd8 have teeth, pj has ribs.`);
  const p = PITCHES[pitch];
  const m = ask.material('material', 'al7075', mustBeSolid);
  if (p.slick) return ribbed(ask, p, m);
  const teeth = ask.number('teeth', { from: 10, to: 240, whole: true,
    about: 'teeth. A belt does not bend round fewer than 10' });
  const w = ask.number('w', { from: 4, to: 150, or: { htd3: 11, htd5: 17, htd8: 32 }[pitch],
    about: 'mm wide, 2 more than the belt' });
  const pd = beltPitchDiameter(p.mm, teeth);
  const outerR = pd / 2 - p.pld;
  const { holdNm, ...dims } = middle(ask, 2 * (outerR - p.depth), w);
  const flange = Boolean(ask.raw('flange') ?? teeth <= 24);
  const mass = wheelMass({ rootR: outerR - p.depth, outerR, density: m.density, ...dims })
    + (flange ? tubeMass(outerR * 2 + 4, outerR * 2, 2.5, 7.9) : 0);
  const maxNm = round(((TOOTH_N[pitch] * (w - 2) * min(6, teeth / 2.6) * pd) / 2000) * min(1, wholeStrength(m) / 200), 2);
  ask.note(`pitch diameter ${say3(pd)} mm. Its teeth pass on ${maxNm} Nm before the belt jumps or shears.`);
  return roundPart('pulley', mass, m, {
    price: toothPrice(pd, w, mass, m), shape: { form: 'pulley', pitch, teeth, flange, look: m.look, colour: ask.spec.colour,
      ...dims }, spec: { pitch, teeth, w: w - 2, bore: dims.bore, pd: round(pd, 5), od: round(outerR * 2, 5), maxNm, holdNm },
      title: `Own pulley ${p.name}, ${teeth} teeth, ${m.name}`,
  });
}

function ribbed(ask, p, m) {
  const d = ask.number('d', { from: 16, to: 500, or: ask.spec.teeth, about: 'mm across' });
  ask.used.add('teeth');
  const ribs = ask.number('ribs', { from: 1, to: 24, or: 4, whole: true, about: 'ribs' });
  const w = round(ribs * p.rib + 2.4);
  const { holdNm, ...dims } = middle(ask, d - 2 * p.depth, w);
  const mass = wheelMass({ rootR: d / 2 - p.depth, outerR: d / 2, density: m.density, ...dims });
  return roundPart('pulley', mass, m, { price: toothPrice(d, w, mass, m),
    shape: { form: 'ribpulley', d, ribs, look: m.look, ...dims },
    spec: { pitch: 'pj', teeth: d, ribs, w: round(ribs * p.rib), bore: dims.bore, pd: d, od: d, slick: true, holdNm },
    title: `Own ribbed pulley, ${d} mm, ${ribs} ribs` });
}

function sprocket(ask) {
  const pitch = String(ask.raw('pitch') ?? ask.raw('chain') ?? '25').replace(/^#|^chain-/, '');
  if (PITCHES[pitch]?.kind !== 'chain') ask.fail(`pitch "${pitch}" is not a chain. There are 25, 219, 35 and 40.`);
  const p = PITCHES[pitch];
  const teeth = ask.number('teeth', { from: 8, to: 160, whole: true,
    about: 'teeth. Chain does not run round fewer than 8' });
  const m = ask.material('material', 'steel-4130', mustBeSolid);
  const w = ask.number('w', { from: 0.8, to: p.inner * 0.95, or: round(p.inner * 0.9),
    about: `mm. Chain ${p.name} is ${p.inner} mm wide inside` });
  const pd = chainPitchDiameter(p.mm, teeth);
  const rootR = (pd - p.roller) / 2;
  const { holdNm, ...dims } = middle(ask, 2 * rootR, w);
  const mass = wheelMass({ rootR, outerR: rootR + p.roller * 0.7, density: m.density, ...dims });
  // Three teeth share the pull; each breaks across its foot.
  const maxNm = round((3 * wholeStrength(m) * 0.5 * w * p.roller * 0.6 * pd) / 2000, 2);
  ask.note(`pitch diameter ${say3(pd)} mm.`);
  return roundPart('sprocket', mass, m, { price: toothPrice(pd, w * 3, mass, m),
    shape: { form: 'sprocket', pitch, teeth, look: m.look, ...dims },
    spec: { pitch, teeth, w, bore: dims.bore, pd: round(pd, 5), od: round(pd + p.roller * 0.8, 4), maxNm, holdNm },
    title: `Own sprocket ${p.name}, ${teeth} teeth, ${m.name}` });
}

// ---- wheels, hubs, shafts -----------------------------------------------------------------------

function wheel(ask) {
  const d = ask.number('d', { from: 10, to: 600, about: 'mm across' });
  const w = ask.number('w', { from: 2, to: 300, about: 'mm wide' });
  const bore = ask.number('bore', { from: 1, to: d * 0.5, about: 'mm of shaft' });
  const tyre = ask.material('tyre', 'rubber', (m) => (m.id === 'cells' ? 'is no tyre.' : null));
  const core = ask.material('core', 'nylon66', mustBeSolid);
  const rim = ask.number('rim', { from: bore / 2 + 1, to: d / 2 - 0.5, or: round(max(bore / 2 + 3, d * 0.33)),
    about: 'mm of radius where the tyre starts' });
  const spokes = ask.number('spokes', { from: 0, to: 12, or: 5, whole: true, about: 'spokes' });
  const blocks = ask.number('blocks', { from: 0, to: 60, or: 0, whole: true, about: 'tread blocks, 0 for smooth' });
  const mass = tubeMass(d, 2 * rim, w, tyre.density) * 0.96
    + tubeMass(2 * rim, bore, w * 0.86, core.density) * (rim > 22 && spokes ? 0.6 : 0.92);
  const softness = tyre.family === 'foam' ? 1.15 : 1;
  const grip = round(min(1.15, tyre.grip * softness), 2);
  ask.note(`grip ${grip}, ${Math.round(PI * d)} mm of ground a turn.`);
  return roundPart('wheel', mass, core, {
    price: cents(4 + stockPrice(mass, core, 1.5) + d * w * 0.0015), tough: 5 + mass * (tyre.tough * 8 + core.tough * 8),
    shape: { form: 'wheel', r: d / 2, w, bore, rim, blocks, spokes: max(2, spokes), tyre: tyre.look, core: core.look,
    tyreColour: ask.spec.colour },
    spec: { radius: d / 2, width: w, grip, type: 'plain', bore,
      hubNm: round(hubHolds(rim, tyre.family === 'foam' ? 1 : tyre.id === core.id ? 2.5 : 2) * min(4, wholeStrength(core) / 82), 2) },
      title: `Own wheel, ${d} x ${w} mm, ${tyre.name} on ${core.name}`,
  });
}

function hub(ask) {
  const d = ask.number('d', { from: 2, to: 100, about: 'mm of shaft' });
  const m = ask.material('material', 'al7075', mustBeSolid);
  const od = ask.number('od', { from: d * 1.8 + 6, to: 400, or: round(d * 3.2 + 10) });
  const w = ask.number('w', { from: 6, to: 300, or: round(d * 1.8 + 6), about: 'mm along the shaft' });
  const flangeT = ask.number('flange', { from: 1.5, to: w * 0.8, or: round(max(2.5, w * 0.2)), about: 'mm of flange' });
  const holes = ask.number('holes', { from: 2, to: 16, or: 6, whole: true, about: 'bolt holes' });
  const bolt = ask.number('bolt', { from: 2, to: 12, or: max(2, Math.round(d * 0.42)), about: 'mm of bolt, 4 for M4' });
  const boss = ask.number('boss', { from: d + 3, to: od - 2 * bolt, or: round(min(d * 1.9 + 3, od - 2.4 * bolt - 1)),
    about: 'mm across the boss' });
  const pcd = ask.number('pcd', { from: boss + bolt, to: od - bolt, or: round((boss + od) / 2),
    about: 'mm of bolt circle' });
  const key = Boolean(ask.raw('key'));
  const mass = tubeMass(od, d, flangeT, m.density) + tubeMass(boss, d, w - flangeT, m.density);
  const holds = round((key ? keyHoldNm : grubHoldNm)(d) * min(1, wholeStrength(m) / 450), 2);
  // A clutch: the flange sits between friction rings, and a nut sets what it holds
  const slips = ask.raw('slips') ? ask.number('slips', { from: 0.05, to: holds, about: 'Nm at which it slips on the shaft' }) : null;
  const holdNm = slips ?? holds;
  ask.note(slips ? `lets go at ${holdNm} Nm and holds again after that.` : `holds ${holdNm} Nm on the shaft${key ? '' : '. With key: true nearly three times that'}.`);
  return roundPart('hub', mass * (slips ? 1.5 : 1), m, { price: cents(7 + od * w * 0.01 + stockPrice(mass, m, 2.2) + (slips ? 6 : 0)),
    shape: { form: 'hub', d, od, w, flangeT, boss, pcd, holes, bolt, key, look: m.look, ...(slips ? { slips } : {}) },
    spec: { d, od, w, holdNm, pcd, holes, bolt: `M${bolt}`, ...(slips ? { slips } : {}) },
    title: `Own ${slips ? 'slipping hub' : 'hub'} for a ${d} mm shaft, ${m.name}` });
}

function shaft(ask) {
  const d = ask.number('d', { from: 1, to: 120, about: 'mm thick' });
  const length = ask.number('length', { from: 5, to: 1500 });
  const bore = ask.number('bore', { from: 0, to: d - 1, or: 0, about: 'mm of hole through it' });
  const m = ask.material('material', 'steel-4340', mustBeSolid);
  const hex = !bore && ask.raw('shape') === 'hex';
  const mass = tubeMass(d, bore, length, m.density) * (hex ? 1.1 : 1);
  const yieldNm = round(shaftYieldNm(d, m.yield) * (1 - (bore / d) ** 4), 3);
  ask.note(`twists for good at ${yieldNm} Nm.`);
  return roundPart('shaft', mass, m, {
    price: cents(3 + stockPrice(mass, m, 1.7) + length * 0.01),
    shape: { form: 'shaft', d, length, kind: bore ? 'tube' : hex ? 'hex' : 'round', bore, look: m.look },
    spec: { d, bore, kgPerM: round((mass / length) * 1000), maxCut: length, yieldNm },
    title: `Own shaft, ${d} x ${length} mm, ${m.name}`,
  });
}

// Between two faces of the yard that do not fit, see core/adapters.js
function adapterPart(ask) {
  const say = { a: ask.raw('a'), b: ask.raw('b'), stub: ask.raw('stub') ?? '', material: ask.raw('material') ?? 'steel-4340', length: ask.number('length', { from: 20, to: 600, or: 90, about: 'mm from face to face' }) };
  let made;
  try { made = adapter(say, ask.materials); } catch (e) { ask.fail(e.message); }
  const { weak, ...rest } = made;
  ask.note(`passes on ${Math.round(made.spec.holdNm)} N m; ${weak} give${/^the \d/.test(weak) ? '' : 's'} first.`);
  return rest;
}

// ---- the list -----------------------------------------------------------------------------------

/** A joint drive round a motor of one's own: wound first, then built in. */
const ownJoint = (ask, COMPONENTS) => joint(ask, COMPONENTS, (spec) => {
  const inner = new Ask({ ...spec, make: 'motor' }, ask.materials);
  const made = entryFrom('own-motor', null, motor(inner, COMPONENTS));
  inner.notes.forEach((n) => ask.note(`Motor: ${n}`));
  return made;
});

export const MAKERS = { motor, battery, spring, ram, tank, gear, worm, rack, pulley, sprocket, wheel, hub, shaft, adapter: adapterPart, joint: ownJoint, gearhead, controller, cell };

/** Turns the answer of a maker into a catalogue entry. */
export function entryFrom(id, name, made) {
  const { title, mass, tough, ...rest } = made;
  return component({ id, name: name && name !== id ? name : title, classes: 'all', mass: round(mass, 4), tough: round(tough),
    say: `${title}. Made in the workshop.`, ...rest });
}
