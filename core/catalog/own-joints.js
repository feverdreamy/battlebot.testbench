// Joint drives, gears without a motor, controllers and cells of one's own, for core/make.js. Each can begin from a bought one (`of`):
// with nothing else said it is that one to the gram, and what is changed changes the rest as the sums say.
//
//   {make: 'joint', motor: 'motor-5055-400' | {stator: …}, gear: {type: 'planet' | 'wave', ratio: 9, Nm: 40}}      or {make: 'joint', of: 'joint-25', ratio: 6}
//   {make: 'gearhead', type: 'planet' | 'wave', ratio: 12, Nm: 40, bore: 8}     or of: a gearhead, a gearmotor or a joint drive: the gear in it
//   {make: 'motor', of: 'joint-25'}       the bare motor of a joint drive or a gearmotor
//   {make: 'controller', of: 'joint-25'}  the board of a joint drive, as a controller for any brushless motor
//   {make: 'cell', of: 'lipo-12s-5000'}   one cell of a pack
import { round, tiltOf } from './formulas.js';

const { PI, abs, max, min } = Math;
const VOLTS = 48;                                   // what joint drives and their controllers are made for

export const JOINT_TAKES = {
  joint: 'of, or motor (a row or {stator, kv, …}) and gear {type, ratio, Nm}; ratio, out, flange',
  gearhead: 'of, or type: planet | wave, ratio, Nm, bore',
  controller: 'of (a joint drive)',
  cell: 'of (a pack)',
};

// What is what in a drive bought whole. The can keeps what is left, so that the pieces weigh what the whole weighs.
const SHARE = { servo: { motor: 0.46, gearhead: 0.31, controller: 0.09 }, gearmotor: { motor: 0.56, gearhead: 0.44 } };
const COST = { servo: { motor: 0.38, gearhead: 0.32, controller: 0.24 }, gearmotor: { motor: 0.45, gearhead: 0.55 } };
export const pieceMass = (row, piece) => {
  if (piece === 'motor' && row.spec.motorKg) return row.spec.motorKg;
  return round(row.mass * SHARE[row.kind][piece], 4);
};
const piecePrice = (row, piece) => Math.max(1, Math.round(row.price * COST[row.kind][piece]));

/** The row `of` names, when it is of a kind that has such a piece in it. */
function source(ask, COMPONENTS, good, what) {
  const id = ask.raw('of'), row = COMPONENTS[id];
  if (!row) ask.fail(`there is no bought part "${id}".`);
  if (!good(row)) ask.fail(`${id} is a ${row.kind}. of names ${what}.`);
  return row;
}
const isJoint = (row) => row.kind === 'servo' && row.spec.torque;

// ---------------------------------------------------------------- the gear

const TYPES = {
  planet: { eff: (r) => (r > 10 ? 0.89 : 0.94), from: 3, to: 100, kg: (Nm, r) => 0.02 + 0.0098 * Nm * (r > 10 ? 1.04 : 1), price: (Nm, r) => 52 + 1.3 * Nm + (r > 10 ? 22 : 0), d: (Nm) => 50 + 0.62 * Nm ** 0.94, l: (r) => (r > 10 ? 50 : 27), breaks: 2.9, dry: 0.008 },
  wave: { eff: (r) => 0.78 - 0.0007 * r, from: 30, to: 160, kg: (Nm) => 0.06 + 0.0054 * Nm, price: (Nm) => 180 + 2.25 * Nm, d: (Nm) => 52 + 0.31 * Nm, l: () => 32, breaks: 2.4, dry: 0.017 },
};

function gearOf(ask, { what = 'gear' } = {}) {
  const type = ask.choice('type', Object.keys(TYPES), 'planet'), t = TYPES[type];
  const ratio = ask.number('ratio', { from: t.from, to: t.to, about: 'turns of the motor for one of the flange' });
  const Nm = ask.number('Nm', { from: 2, to: 600, about: `what the ${what} carries for seconds` });
  return { type, ratio, Nm, eff: round(t.eff(ratio), 3), kg: t.kg(Nm, ratio), price: t.price(Nm, ratio), d: round(t.d(Nm), 3), l: t.l(ratio), breakNm: round(t.breaks * Nm, 3), dry: round(t.dry * Nm, 3) };
}

const flangeFor = (d) => Math.round(d * 0.54);

export function gearhead(ask, COMPONENTS) {
  if (ask.spec.of !== undefined) {
    const row = source(ask, COMPONENTS, (r) => r.kind === 'gearhead' || r.kind === 'gearmotor' || isJoint(r), 'a gearhead, a gearmotor or a joint drive');
    if (row.kind === 'gearhead') return { ...bare(row), title: row.name };
    const { spec } = row, joint = row.kind === 'servo', ratio = joint ? spec.gear : spec.ratio, d = joint ? row.shape.d - 4 : row.shape.d, flange = joint ? row.shape.flange : round(row.shape.shaft, 3);
    return headRow({ type: 'planet', ratio, eff: joint ? spec.eff : spec.eff, Nm: joint ? spec.Nm : round(spec.breakNm / 2.5, 3), breakNm: spec.breakNm, dry: joint ? spec.dry : round(0.004 * spec.breakNm, 3), d, l: joint ? round(row.shape.l * 0.55, 3) : row.shape.lg, flange, bore: joint ? 8 : 5, out: joint ? 6 : row.shape.out },
      pieceMass(row, 'gearhead'), piecePrice(row, 'gearhead'), `The gear of a ${row.id}, ${ratio}:1`);
  }
  const g = gearOf(ask);
  const bore = ask.number('bore', { from: 3, to: 30, or: g.Nm > 100 ? 10 : 8, about: 'mm, for the shaft of the motor' });
  ask.note(`${g.type} gear ${g.ratio}:1 for ${g.Nm} N m, breaks at ${g.breakNm}, passes on ${Math.round(g.eff * 100)}%.`);
  return headRow({ ...g, bore, flange: flangeFor(g.d), out: 5 }, g.kg, Math.round(g.price * 1.25), `Gear ${g.ratio}:1, ${g.type}, ${g.Nm} N m`);
}

function headRow({ type, ratio, eff, Nm, breakNm, dry, d, l, flange, bore, out }, mass, price, title) {
  return {
    kind: 'gearhead', mass, price, material: 'steel-4340', tough: 30 + 200 * mass, shock: type === 'wave' ? 1400 : 2600, title,
    shape: { form: 'gearhead', d, l, flange, out, bore, wave: type === 'wave' },
    spec: { type, ratio, eff, Nm, breakNm, maxRpm: round(9000 / ratio, 3), inRpm: 9000, dry, d: flange, bore, tiltNm: tiltOf(flange), sideN: round(26 * flange ** 2, 3) },
  };
}

/** The fields of a row that a maker has to give, without its id and words. */
const bare = ({ kind, mass, price, material, tough, shock, shape, max: most, spec }) => ({ kind, mass, price, material, tough, shock, shape: { ...shape }, ...(most ? { max: { ...most } } : {}), spec: { ...spec } });

// ---------------------------------------------------------------- the motor of something

/** The bare motor in a joint drive or a gearmotor: its winding and its magnets are the same, so its figures are, seen from in front of the gear. */
export function motorIn(ask, COMPONENTS) {
  const row = source(ask, COMPONENTS, (r) => r.kind === 'gearmotor' || isJoint(r) || r.kind === 'motor', 'a joint drive, a gearmotor or a motor');
  if (row.kind === 'motor') return { ...bare(row), title: row.name };
  const { spec, shape } = row, mass = pieceMass(row, 'motor'), price = piecePrice(row, 'motor');
  if (row.kind === 'gearmotor') {
    const kv = spec.kv ?? spec.rpmV * spec.ratio, brushless = shape.brushless;
    const body = { form: brushless ? 'outrunner' : 'brushedcan', d: shape.dm, l: shape.lm, shaft: 5, out: 14, pcd: round(shape.dm * 0.6, 3), thread: 3, lead: shape.lead ?? 1.8 };
    return { kind: 'motor', mass, price, material: 'steel-mild', tough: mass * 300, shock: 1600, shape: body, max: { leads: round(spec.maxA * 1.6, 3) },
      spec: { ...spec, ratio: 1, eff: 1, kv, rpmV: kv, stallNm: round((9.549 / kv) * spec.maxA, 3), peakNm: undefined, breakNm: undefined, inertia: spec.inertia / spec.ratio ** 2, maxRpm: spec.maxRpm * spec.ratio, shaft: 5 },
      title: `The motor of a ${row.id}` };
  }
  const ke = (0.94 * spec.volts) / ((spec.degPerSec * PI) / 180) / spec.gear, kv = round(60 / (2 * PI * ke), 4);   // V s per radian of the rotor
  const d = round(shape.d * 0.82, 3), l = round(shape.l * 0.46, 3);
  return { kind: 'motor', mass, price, material: 'steel-mild', tough: mass * 240, shock: 1400, max: { leads: round(spec.stallA * 1.6, 3) },
    shape: { form: 'outrunner', shaft: 8, d, l, out: 14, pcd: round(d * 0.42, 3), thread: 3, lead: 2.4, lobes: 15 },
    spec: { type: 'outrunner', kv, R: spec.R, I0: round(spec.dry / spec.gear / ke, 3), maxA: round(spec.stallA * 0.62, 3), contA: round(spec.stallA / 3, 3), poles: 28, ratio: 1, rpmV: kv, stallNm: round(ke * spec.stallA * 0.62, 3), eff: 1,
      inertia: spec.inertia / spec.gear ** 2, heatJ: spec.heatJ, coolW: spec.coolW, maxRpm: round((spec.degPerSec / 6) * spec.gear * 1.4, 3), shaft: 8 },
    title: `The motor of a ${row.id}, ${Math.round(kv)} Kv` };
}

// ---------------------------------------------------------------- a joint drive

export function joint(ask, COMPONENTS, makeMotor) {
  if (ask.spec.of !== undefined) {
    const row = source(ask, COMPONENTS, isJoint, 'a joint drive'), out = bare(row), { spec } = out;
    const ratio = ask.number('ratio', { from: 3, to: 160, or: spec.gear, about: 'turns of the motor for one of the flange' }), by = ratio / spec.gear;
    if (abs(by - 1) < 1e-9) return { ...out, title: row.name };
    if (by > 2.5 || by < 0.4) ask.fail(`other wheels in the same can make ${row.id} at most 2.5 times slower or quicker: ${round(spec.gear * 0.4, 2)} to ${round(spec.gear * 2.5, 2)}. For more, build one: motor and gear.`);
    Object.assign(spec, { gear: ratio, Nm: round(spec.Nm * by, 3), degPerSec: round(spec.degPerSec / by, 4), contNm: round(spec.contNm * by, 3), inertia: spec.inertia * by * by, dry: round(spec.dry * by, 3) });
    ask.note(`${round(spec.Nm, 3)} N m for seconds, ${round(spec.contNm, 2)} all day, ${Math.round(spec.degPerSec)} degrees a second. Its teeth still break at ${spec.breakNm} N m.`);
    return { ...out, price: Math.round(row.price * 1.12), title: `${row.name}, geared ${round(ratio, 3)}:1` };
  }
  const wish = ask.raw('motor');
  if (!wish) ask.fail('say motor: the id of a brushless motor, or what one of your own is made of, {stator: {d, h}, kv}; and gear: {type, ratio, Nm}. Or of: a joint drive to begin from.');
  const m = typeof wish === 'string' ? COMPONENTS[wish] : makeMotor(wish);
  if (!m) ask.fail(`there is no motor "${wish}".`);
  if (m.kind !== 'motor' || m.spec.type === 'brushed') ask.fail(`${typeof wish === 'string' ? wish : 'that'} is ${m.kind === 'motor' ? 'a brushed motor' : `a ${m.kind}`}. A joint drive needs a brushless motor: torque is current in it, and it has no brushes to weld.`);
  const g = gearOf(ask.inner('gear', 'type, ratio, Nm'));
  const ke = 60 / (2 * PI * m.spec.kv), out = ke * g.ratio, amps = min(m.spec.maxA * 1.8, 90);
  const could = ke * amps * g.ratio * g.eff, Nm = min(could, g.Nm), rate = (0.94 * VOLTS) / out, stallA = Nm / (out * g.eff);
  if (rate * g.ratio * 9.549 > 9000 * 1.7) ask.note(`At ${VOLTS} V its motor would run at ${Math.round(rate * g.ratio * 9.549)} rpm, more than the gear likes. A motor with less Kv, or more ratio.`);
  if (could > g.Nm * 1.15) ask.note(`The motor could give ${round(could, 3)} N m, the gear carries ${g.Nm}: the controller stops there. A stronger gear uses all of it.`);
  if (could < g.Nm * 0.6) ask.note(`The gear carries ${g.Nm} N m and the motor gives ${round(could, 3)}: a smaller gear would be lighter.`);
  const cont = min(Nm, ke * (m.spec.contA ?? m.spec.maxA * 0.5) * g.ratio * g.eff);
  const d = round(max(m.shape.d + 10, g.d), 3), l = round(m.shape.l * 0.9 + g.l * 0.8 + 6, 3), can = 0.03 + 5.4e-6 * d * d + 0.045;
  ask.note(`${round(Nm, 3)} N m for seconds, ${round(cont, 2)} all day, ${Math.round((rate * 180) / PI)} degrees a second at ${VOLTS} V, ${round(d, 3)} x ${round(l, 3)} mm.`);
  const mass = m.mass * 0.85 + g.kg + can;
  return {
    kind: 'servo', mass, price: Math.round(m.price + g.price + 110), material: 'al6061', tough: 40 + 220 * mass, shock: 1500, title: `Joint drive of your own, ${round(Nm, 2)} N m, ${g.type} ${g.ratio}:1`,
    shape: { form: 'jointdrive', d, l, flange: ask.number('flange', { from: 20, to: d * 0.8, or: flangeFor(d) }), out: ask.number('out', { from: 3, to: 60, or: 6 }), colour: ask.spec.colour },
    max: { power: round(stallA * 1.4, 3), signal: 1 },
    spec: { Nm: round(Nm, 4), degPerSec: round((rate * 180) / PI, 4), volts: VOLTS, torque: true, stallA: round(stallA, 4), R: m.spec.R, eff: g.eff, dry: g.dry, inertia: round(m.spec.inertia * g.ratio ** 2, 4), gear: g.ratio,
      breakNm: g.breakNm, holdNm: g.breakNm, shaft: flangeFor(d), tiltNm: tiltOf(flangeFor(d)), contNm: round(cont, 3), heatJ: m.spec.heatJ, coolW: m.spec.coolW },
  };
}

// ---------------------------------------------------------------- its board, and a cell

export function controller(ask, COMPONENTS) {
  const row = source(ask, COMPONENTS, isJoint, 'a joint drive'), amps = round(row.spec.stallA, 3), like = COMPONENTS['esc-foc-50-12s'];
  const d = row.shape.d;
  return { ...bare(like), mass: pieceMass(row, 'controller'), price: piecePrice(row, 'controller'), max: { in: round(amps * 1.4, 3), motor: round(amps * 1.6, 3), signal: 5 },
    shape: { ...like.shape, l: round(d * 0.62, 3), w: round(d * 0.5, 3), h: 9, fins: 0, caps: 2 }, spec: { ...like.spec, amps, burst: round(amps * 1.5, 3), bec: 0, becA: 0 }, title: `The controller of a ${row.id}, ${amps} A` };
}

/** How many grams of a pack are wrap, leads and board: the rest is cells. */
export const WRAP = 0.06;
export function cell(ask, COMPONENTS) {
  const row = source(ask, COMPONENTS, (r) => r.kind === 'battery' && !r.spec.bare && r.shape.form === 'softpack', 'a pack of soft cells');
  const { spec, shape } = row, n = spec.cells * spec.parallel, kg = round((row.mass * (1 - WRAP)) / n, 6);
  return { kind: 'battery', mass: kg, price: round((row.price * 0.7) / n, 2), material: 'cells', tough: 2, shock: 900, max: { out: row.ports.out.max }, title: `A cell of ${spec.Ah / spec.parallel} Ah out of a ${row.id}`,
    shape: { form: 'pouch', l: shape.l, w: shape.w, h: round((shape.h - 3) / n, 3) },
    spec: { ...spec, cells: 1, parallel: 1, volts: round(spec.volts / spec.cells, 3), full: round(spec.full / spec.cells, 3), empty: round(spec.empty / spec.cells, 3), Ah: spec.Ah / spec.parallel, R: spec.cellR, Wh: round(spec.Wh / n, 3), amps: spec.amps / spec.parallel, bare: true } };
}
