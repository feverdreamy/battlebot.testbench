// Motors, gearmotors and servos.
//
// Brushless motors are described by their winding and iron. formulas.js works out how fast they heat and spin up;
// the figures on the data sheet (Kv, resistance, no-load current, mass) are given by hand where they are known from
// real motors of that size, and test/catalog.mjs checks that the two agree.
import { brushless, brushed, round } from './formulas.js';
import { component } from './build.js';

const { PI, sqrt } = Math;

// Ampere it can take for a minute from cold before the winding reaches 150 C.
const minuteAmps = (coolW, heatJ, R) => sqrt((coolW + heatJ / 60) / (1.3 * R));

// ---- brushless motors ---------------------------------------------------------------------------

// id, name, classes, price, winding, sheet (what the maker prints), shape, say
const OUTRUNNERS = [
  ['motor-2205-2300', '2205 outrunner, 2300 Kv', 'b', 15,
    { stator: { d: 22, h: 5 }, slots: 12, poles: 14, turns: 7, strands: 4, wire: 0.25, term: 'wye', magnets: 'N52',
      shaft: 3 },
    { kv: 2300, R: 0.095, I0: 0.9, mass: 0.029 }, { d: 27.7, l: 18, out: 13, pcd: 16, thread: 3, lead: 1.6,
      capColour: '#7d2a2a' },
    'Drone motor. A lot of power for 29 g, but it wants revs: put a gear or belt between it and anything heavy.'],
  ['motor-2822-1450', '2822 outrunner, 1450 Kv', 'b', 12,
    { stator: { d: 22, h: 8 }, slots: 12, poles: 14, turns: 13, strands: 3, wire: 0.25, term: 'delta', magnets: 'N42',
      shaft: 3 },
    { kv: 1450, R: 0.1, I0: 0.7, mass: 0.039 }, { d: 28, l: 24, out: 13, pcd: 19, thread: 3, lead: 1.8 },
    'The cheap beetle weapon motor. Fine for a 150 g blade on 3 or 4 cells, warm by the end of a long spin-up.'],
  ['motor-2830-1000', '2830 outrunner, 1000 Kv', 'b', 14,
    { stator: { d: 22, h: 12 }, slots: 12, poles: 14, turns: 12, strands: 3, wire: 0.25, term: 'delta', magnets: 'N42',
      shaft: 4 },
    { kv: 1000, R: 0.125, I0: 0.6, mass: 0.052 }, { d: 28, l: 30, out: 14, pcd: 19, thread: 3, lead: 1.8,
      colour: '#3a3d42' },
    'Slower and pulls harder than the 2822. Good for a direct drum or a short belt in a beetle.'],
  ['motor-2836-1120', '2836 outrunner, 1120 Kv', 'b', 20,
    { stator: { d: 22, h: 17 }, slots: 12, poles: 14, turns: 8, strands: 5, wire: 0.25, term: 'delta', magnets: 'N45',
      shaft: 4 },
    { kv: 1120, R: 0.065, I0: 1, mass: 0.071 }, { d: 28, l: 36, out: 16, pcd: 19, thread: 3, lead: 2.2,
      capColour: '#2f5d9e' },
    'Half a horsepower in a beetle. Belt it 1.5:1 or more to a heavy weapon and give it an ESC of 40 A.'],
  ['motor-2836-750', '2836 outrunner, 750 Kv', 'b', 20,
    { stator: { d: 22, h: 17 }, slots: 12, poles: 14, turns: 12, strands: 3, wire: 0.25, term: 'delta', magnets: 'N45',
      shaft: 4 },
    { kv: 750, R: 0.165, I0: 0.6, mass: 0.07 }, { d: 28, l: 36, out: 16, pcd: 19, thread: 3, lead: 1.8 },
    'Same iron as the 1120 Kv, wound for torque. Suits a weapon sitting straight on the motor.'],
  ['motor-3536-910', '3536 outrunner, 910 Kv', 'bf', 25,
    { stator: { d: 28, h: 17 }, slots: 12, poles: 14, turns: 7, strands: 7, wire: 0.28, term: 'delta', magnets: 'N45',
      shaft: 5 },
    { kv: 910, R: 0.038, I0: 1.5, mass: 0.105 }, { d: 35, l: 36, out: 18, pcd: 25, thread: 3, lead: 2.6 },
    'Big for a beetle weapon, small for a feather. In a feather it makes a lively wheel motor behind a gearbox.'],
  ['motor-4006-380', '4006 pancake, 380 Kv', 'b', 34,
    { stator: { d: 40, h: 6 }, slots: 18, poles: 24, turns: 23, strands: 6, wire: 0.2, term: 'delta', magnets: 'N52',
      shaft: 4 },
    { kv: 380, R: 0.185, I0: 0.5, mass: 0.078 }, { d: 45, l: 19, out: 8, pcd: 25, thread: 3, lead: 1.8, lobes: 12 },
    'Flat, with torque from its diameter. Turns a shell or disc without a belt. The thin can dents when it is hit.'],
  ['motor-3548-1100', '3548 outrunner, 1100 Kv', 'bf', 33,
    { stator: { d: 28, h: 26 }, slots: 12, poles: 14, turns: 4, strands: 12, wire: 0.28, term: 'delta', magnets: 'N42',
      shaft: 5 },
    { kv: 1100, R: 0.018, I0: 2.3, mass: 0.16 }, { d: 35, l: 48, out: 20, pcd: 25, thread: 3, lead: 3 },
    '900 W for a short burst. For 4 to 6 cells and a real reduction; on 8 cells it only makes heat.'],
  ['motor-3548-700', '3548 outrunner, 700 Kv', 'f', 33,
    { stator: { d: 28, h: 26 }, slots: 12, poles: 14, turns: 6, strands: 8, wire: 0.28, term: 'delta', magnets: 'N48',
      shaft: 5 },
    { kv: 700, R: 0.04, I0: 1.2, mass: 0.158 }, { d: 35, l: 48, out: 20, pcd: 25, thread: 3, lead: 2.6, colour: '#43372c' },
    'Small second weapon or powerful wheel motor for a feather on 6 to 8 cells.'],
  ['motor-4250-750', '4250 outrunner, 750 Kv', 'f', 42,
    { stator: { d: 34, h: 28 }, slots: 12, poles: 14, turns: 5, strands: 10, wire: 0.32, term: 'delta', magnets: 'N42',
      shaft: 6 },
    { kv: 750, R: 0.021, I0: 2.2, mass: 0.222 }, { d: 42, l: 50, out: 22, pcd: 25, thread: 3, lead: 3.2 },
    'Light weapon motor for a feather that puts its weight somewhere else. 6 cells, belted down.'],
  ['motor-4250-500', '4250 outrunner, 500 Kv', 'f', 42,
    { stator: { d: 34, h: 28 }, slots: 12, poles: 14, turns: 7, strands: 7, wire: 0.32, term: 'delta', magnets: 'N45',
      shaft: 6 },
    { kv: 500, R: 0.043, I0: 1.3, mass: 0.22 }, { d: 42, l: 50, out: 22, pcd: 25, thread: 3, lead: 2.8, colour: '#26323a' },
    'The 4250 for 8 to 10 cells. Same power, less current, thinner wires.'],
  ['motor-5055-580', '5055 outrunner, 580 Kv', 'f', 56,
    { stator: { d: 41, h: 26 }, slots: 12, poles: 14, turns: 5, strands: 11, wire: 0.36, term: 'delta', magnets: 'N42',
      shaft: 8 },
    { kv: 580, R: 0.0155, I0: 2.3, mass: 0.29 }, { d: 50, l: 55, out: 28, pcd: 32, thread: 4, lead: 3.6 },
    'The usual feather weapon motor: over 1.5 kW for 290 g on 6 cells. Needs a reduction, or a small weapon.'],
  ['motor-5055-400', '5055 outrunner, 400 Kv', 'f', 60,
    { stator: { d: 41, h: 30 }, slots: 12, poles: 14, turns: 6, strands: 10, wire: 0.36, term: 'delta', magnets: 'N48',
      shaft: 8 },
    { kv: 400, R: 0.022, I0: 1.6, mass: 0.36 }, { d: 50, l: 58, out: 28, pcd: 32, thread: 4, lead: 3.4, colour: '#4a4034' },
    'Longer magnets and more turns than the 580. For 8 to 12 cells, or for a weapon with little reduction.'],
  ['motor-5065-320', '5065 outrunner, 320 Kv', 'f', 72,
    { stator: { d: 41, h: 38 }, slots: 12, poles: 14, turns: 6, strands: 12, wire: 0.36, term: 'delta', magnets: 'N45',
      shaft: 8 },
    { kv: 330, R: 0.022, I0: 1.5, mass: 0.43 }, { d: 50, l: 65, out: 30, pcd: 32, thread: 4, lead: 3.6 },
    'More iron and copper than the 5055, so it stays alive through long pushes and repeated spin-ups.'],
  ['motor-6364-230', '6364 outrunner, 230 Kv', 'fh', 88,
    { stator: { d: 52, h: 36 }, slots: 12, poles: 14, turns: 7, strands: 14, wire: 0.4, term: 'delta', magnets: 'N48',
      shaft: 8 },
    { kv: 230, R: 0.019, I0: 1.8, mass: 0.64 }, { d: 63, l: 64, out: 30, pcd: 44, thread: 4, lead: 4.2 },
    'For a feather that is all weapon: 2.5 kW on 10 to 12 cells, at 640 g plus an ESC to match.'],
  ['motor-6374-190', '6374 outrunner, 190 Kv', 'fh', 108,
    { stator: { d: 52, h: 45 }, slots: 12, poles: 14, turns: 7, strands: 14, wire: 0.4, term: 'delta', magnets: 'N45',
      shaft: 10 },
    { kv: 190, R: 0.02, I0: 2, mass: 0.85 }, { d: 63, l: 74, out: 32, pcd: 44, thread: 5, lead: 4.4, colour: '#2b2f35' },
    'Turns a 3 kg bar without a belt on 12 cells. Too heavy for most feathers, a small motor in a heavyweight.'],
  ['motor-6374-140', '6374 outrunner, 140 Kv', 'fh', 108,
    { stator: { d: 52, h: 45 }, slots: 12, poles: 14, turns: 9, strands: 11, wire: 0.4, term: 'delta', magnets: 'N48',
      shaft: 10 },
    { kv: 140, R: 0.035, I0: 1.3, mass: 0.86 }, { d: 63, l: 74, out: 32, pcd: 44, thread: 5, lead: 4, colour: '#4a4034' },
    'The slow winding. Direct drive in a feather, or a drive motor for a heavyweight on 12 cells and up.'],
  ['motor-9228-90', '9228 pancake, 90 Kv', 'f', 98,
    { stator: { d: 83, h: 8 }, slots: 36, poles: 42, turns: 17, strands: 7, wire: 0.3, term: 'delta', magnets: 'N48SH',
      shaft: 8 },
    { kv: 90, R: 0.13, I0: 0.9, mass: 0.4 }, { d: 92, l: 28, out: 14, pcd: 40, thread: 4, lead: 3, lobes: 12 },
    'Torque from diameter: turns a horizontal bar or shell directly in a machine 60 mm high. Keep things off its open sides.'],
  ['motor-8085-160', '8085 outrunner, 160 Kv', 'h', 235,
    { stator: { d: 68, h: 45 }, slots: 18, poles: 20, turns: 4, strands: 20, wire: 0.5, term: 'delta', magnets: 'N48SH',
      shaft: 12 },
    { kv: 160, R: 0.0092, I0: 3.4, mass: 1.38 }, { d: 80, l: 86, out: 38, pcd: 44, thread: 6, lead: 6, lobes: 9 },
    '8 kW bursts on 12 to 16 cells. Two of them on one belt are a full heavyweight weapon.'],
  ['motor-8085-110', '8085 outrunner, 110 Kv', 'h', 235,
    { stator: { d: 68, h: 45 }, slots: 18, poles: 20, turns: 6, strands: 13, wire: 0.5, term: 'delta', magnets: 'N48SH',
      shaft: 12 },
    { kv: 108, R: 0.0205, I0: 2, mass: 1.37 }, { d: 80, l: 86, out: 38, pcd: 44, thread: 6, lead: 5.4, lobes: 9,
      colour: '#4a4034' },
    'The 8085 for 20 to 24 cells. Half the current of the 160 Kv for the same work, so lighter cable.'],
  ['motor-10785-150', '10785 outrunner, 150 Kv', 'h', 395,
    { stator: { d: 86, h: 42 }, slots: 24, poles: 20, turns: 6, strands: 24, wire: 0.4, term: 'delta', magnets: 'N42SH',
      shaft: 15, paths: 2 },
    { kv: 150, R: 0.0062, I0: 5.2, mass: 2.45 }, { d: 107, l: 88, out: 42, pcd: 60, thread: 6, lead: 8 },
    '15 kW for a few seconds. The common heavyweight weapon motor. Feed it from two controllers\' worth of cells.'],
  ['motor-120100-80', '120100 outrunner, 80 Kv', 'h', 690,
    { stator: { d: 100, h: 60 }, slots: 24, poles: 28, turns: 6, strands: 25, wire: 0.45, term: 'delta', magnets: 'N45SH',
      shaft: 20, paths: 2 },
    { kv: 80, R: 0.0068, I0: 5, mass: 4.1 }, { d: 122, l: 102, out: 48, pcd: 70, thread: 8, lead: 9 },
    'Paraglider motor. Turns a 40 kg bar directly on 24 cells. Every gram of it is weight your armour does not get.'],
];

const INRUNNERS = [
  ['motor-in-2848-3200', '2848 inrunner, 3200 Kv, 4-pole', 'b', 29,
    { type: 'inrunner', stator: { d: 27, h: 28, bore: 13 }, slots: 12, poles: 4, turns: 3, strands: 7, wire: 0.3, paths: 2,
      term: 'wye', magnets: 'N42', shaft: 4 },
    { kv: 3200, R: 0.026, I0: 1.8, mass: 0.135 }, { d: 28.6, l: 48, out: 14, pcd: 16, thread: 3, lead: 2.4 },
    'Closed can, so nothing gets inside. 45,000 rpm on 4 cells: needs a gear or belt of 4:1 and more.'],
  ['motor-in-3650-2300', '3650 inrunner, 2300 Kv, 4-pole', 'bf', 36,
    { type: 'inrunner', stator: { d: 34, h: 30, bore: 16 }, slots: 12, poles: 4, turns: 3, strands: 12, wire: 0.35, paths: 2,
      term: 'wye', magnets: 'N42', shaft: 5 },
    { kv: 2300, R: 0.013, I0: 2.2, mass: 0.2 }, { d: 36, l: 50, out: 15, pcd: 25, thread: 3, lead: 3, capColour: '#1f3f73' },
    'Car motor. Cheap power behind a gearbox, and the closed can shrugs off chips. Useless without reduction.'],
  ['motor-in-4274-1400', '4274 inrunner, 1400 Kv, 4-pole', 'f', 68,
    { type: 'inrunner', stator: { d: 40, h: 50, bore: 20 }, slots: 12, poles: 4, turns: 5, strands: 7, wire: 0.4, paths: 4,
      term: 'wye', magnets: 'N42', shaft: 6 },
    { kv: 1400, R: 0.0085, I0: 3, mass: 0.48 }, { d: 42, l: 74, out: 18, pcd: 25, thread: 3, lead: 4 },
    'Armoured can, 2 kW on 6 cells. The belt has to bring 31,000 rpm down 3:1 or more.'],
  ['motor-in-56112-800', '56112 inrunner, 800 Kv, 4-pole', 'fh', 148,
    { type: 'inrunner', stator: { d: 54, h: 78, bore: 26 }, slots: 12, poles: 4, turns: 4, strands: 14, wire: 0.45, paths: 4,
      term: 'wye', magnets: 'N42SH', shaft: 8 },
    { kv: 800, R: 0.0052, I0: 4.6, mass: 1.24 }, { d: 56, l: 112, out: 24, pcd: 32, thread: 4, lead: 6,
      capColour: '#22252b' },
    'Large-scale car motor for 8 to 12 cells. Hides inside a machine better than an outrunner of the same power.'],
];

function brushlessEntry([id, name, classes, price, built, sheet, shape, say]) {
  const inner = built.type === 'inrunner';
  const m = brushless({ ...built, can: { l: shape.l } });
  const R = sheet.R;
  const maxA = minuteAmps(m.coolW, m.heatJ, R);
  return component({
    id, name, kind: 'motor', classes, price, mass: sheet.mass, say, material: inner ? 'al6061' : 'steel-mild',
    tough: round(sheet.mass * (inner ? 420 : 240), 2), shock: inner ? 2200 : 1400,
    shape: { form: inner ? 'inrunner' : 'outrunner', shaft: built.shaft, ...shape },
    max: { leads: round(maxA * 1.6, 2) },
    spec: {
      type: inner ? 'inrunner' : 'outrunner', kv: sheet.kv, R, I0: sheet.I0, maxA: round(maxA, 2),
      contA: round(sqrt(m.coolW / (1.3 * R)), 2),
      poles: built.poles, ratio: 1, rpmV: sheet.kv, stallNm: round((9.549 / sheet.kv) * maxA), eff: 1,
      inertia: round(m.inertia * (sheet.mass / m.mass)), heatJ: round(m.heatJ, 2), coolW: round(m.coolW, 2),
      maxRpm: round(m.maxRpm, 2),
      shaft: built.shaft, built,
    },
  });
}

// ---- brushed motors -----------------------------------------------------------------------------

const BRUSHED = [
  ['motor-br-370', '370 brushed motor', 'b', 5, { d: 24.4, l: 31, armature: { d: 16.5, h: 14 } },
    { kv: 1700, R: 0.85, I0: 0.35, mass: 0.05, volts: 12 }, { shaft: 3, out: 10, pcd: 16, thread: 3 },
    'Toy car motor. Weak for its 50 g, costs next to nothing, and runs from any relay or brushed controller.'],
  ['motor-br-550', '550 brushed motor', 'bf', 11, { d: 36, l: 57, armature: { d: 24, h: 27 } },
    { kv: 1590, R: 0.12, I0: 1.6, mass: 0.215, volts: 14.4 }, { shaft: 4, out: 13, pcd: 25, thread: 3 },
    'The motor out of a cordless drill. Heavy for its power, but two wires and a relay are enough to run it.'],
  ['motor-br-775', '775 brushed motor', 'f', 19, { d: 44.5, l: 67, armature: { d: 31, h: 33 } },
    { kv: 760, R: 0.155, I0: 1.4, mass: 0.37, volts: 24, metalEnd: true }, { shaft: 5, out: 17, pcd: 29, thread: 4 },
    'Bigger drill motor with ball bearings. Simple and hard to kill, at twice the weight of a brushless motor of its power.'],
  ['motor-br-76', '76 mm brushed motor, 24 V', 'h', 330, { d: 76, l: 105, armature: { d: 57, h: 40 }, magnets: 'N38',
    poles: 4 },
    { kv: 254, R: 0.062, I0: 3.6, mass: 1.72, volts: 24, metalEnd: true }, { shaft: 12, out: 32, pcd: 50, thread: 6 },
    'Rare-earth magnets and big brushes. 3 kW on 24 V and starts under load without hunting. Dear, and worth it for drive.'],
  ['motor-br-76-long', '76 mm brushed motor, long, 48 V', 'h', 480,
    { d: 76, l: 170, armature: { d: 57, h: 88 }, magnets: 'N38', poles: 4 },
    { kv: 135, R: 0.055, I0: 3.4, mass: 3.1, volts: 48, metalEnd: true }, { shaft: 12, out: 38, pcd: 50, thread: 6 },
    'Twice the armature of the short one. 6.8 kW for a few seconds. An old favourite for heavy weapons.'],
];

function brushedHeat({ d, l, armature, magnets = 'ferrite', poles = 2 }, mass) {
  const m = brushed({ armature, magnets, poles, slots: 12, turns: 6, wire: 1, can: { d, l } });
  const iron = m.iron;
  return { coolW: m.coolW, heatJ: (0.11 * mass * 385 + 0.6 * iron * 460) * 110, inertia: 0.5 * iron * (armature.d / 2e3) ** 2,
    maxRpm: m.maxRpm };
}

function brushedEntry([id, name, classes, price, can, sheet, shape, say]) {
  const m = brushedHeat(can, sheet.mass);
  const maxA = Math.min(minuteAmps(m.coolW, m.heatJ, sheet.R), (0.6 * sheet.volts) / sheet.R);
  return component({
    id, name, kind: 'motor', classes, price, mass: sheet.mass, say, material: 'steel-mild', tough: round(sheet.mass * 380, 2),
    shock: 1800,
    shape: { form: 'brushedcan', d: can.d, l: can.l, metalEnd: sheet.metalEnd, ...shape },
    max: { leads: round(maxA * 1.6, 2) },
    spec: {
      type: 'brushed', kv: sheet.kv, R: sheet.R, I0: sheet.I0, maxA: round(maxA, 2),
      contA: round(sqrt(m.coolW / (1.3 * sheet.R)), 2),
      ratio: 1, rpmV: sheet.kv, stallNm: round((9.549 / sheet.kv) * maxA), eff: 1, volts: sheet.volts,
      inertia: round(m.inertia), heatJ: round(m.heatJ, 2), coolW: round(m.coolW, 2),
      maxRpm: round(Math.min(m.maxRpm, 1.6 * sheet.kv * sheet.volts), 2), shaft: shape.shaft,
    },
  });
}

// ---- gearmotors ---------------------------------------------------------------------------------

// motor: { kv, R, I0, d, l, kg: the motor alone, rotor: g cm2 }. breakNm: what strips the gears.
const GEARMOTORS = [
  { id: 'gm-n20-1000', name: 'N20 gearmotor, 30:1', classes: 'b', price: 9, mass: 0.011, form: 'spurbox', volts: 12,
    ratio: 30, eff: 0.65, breakNm: 0.5,
    motor: { kv: 2600, R: 8.7, I0: 0.04, kg: 0.006, rotor: 0.06 },
    shape: { d: 12, lg: 9, dm: 12, lm: 15, off: 0, shaft: 3, out: 9, pcd: 9, thread: 1.6 },
    say: 'Eleven grams. Moves a beetle that spends its weight on something else, slowly, and strips when it is rammed.' },
  { id: 'gm-16-1000', name: '16 mm planetary gearmotor, 22:1', classes: 'b', price: 24, mass: 0.038, form: 'gearmotor',
    volts: 12, ratio: 22, eff: 0.75, breakNm: 1.6,
    motor: { kv: 1900, R: 3.3, I0: 0.12, kg: 0.022, rotor: 0.5 },
    shape: { d: 16, lg: 20, dm: 16, lm: 27, shaft: 3, out: 10, pcd: 11, thread: 2 },
    say: 'Light four-wheel drive for a beetle. All-metal gears, but the motor itself is small.' },
  { id: 'gm-22-1000', name: '22 mm planetary gearmotor, 22:1', classes: 'b', price: 31, mass: 0.063, form: 'gearmotor',
    volts: 12, ratio: 22, eff: 0.75, breakNm: 4,
    motor: { kv: 1850, R: 1.35, I0: 0.2, kg: 0.036, rotor: 2.2 },
    shape: { d: 22, lg: 20, dm: 22, lm: 32, shaft: 4, out: 14, pcd: 17, thread: 2.5 },
    say: 'The standard beetle drive motor. Two push well enough, four push hard and weigh a quarter of a kilo.' },
  { id: 'gm-22-500', name: '22 mm planetary gearmotor, 44:1', classes: 'b', price: 33, mass: 0.071, form: 'gearmotor',
    volts: 12, ratio: 44, eff: 0.7, breakNm: 5,
    motor: { kv: 1850, R: 1.35, I0: 0.2, kg: 0.036, rotor: 2.2 },
    shape: { d: 22, lg: 25, dm: 22, lm: 32, shaft: 4, out: 14, pcd: 17, thread: 2.5 },
    say: 'Half the speed and twice the push of the 22:1. For large wheels, lifters and grippers.' },
  { id: 'gm-bl-22-1300', name: '22 mm brushless gearmotor, 22:1', classes: 'b', price: 47, mass: 0.052, form: 'gearmotor',
    volts: 14.8, ratio: 22, eff: 0.75, breakNm: 3.5,
    motor: { kv: 1950, R: 0.16, I0: 0.6, kg: 0.028, rotor: 6, brushless: true, poles: 14 },
    shape: { d: 22, lg: 20, dm: 27.5, lm: 17, shaft: 4, out: 14, pcd: 17, thread: 2.5, brushless: true, lead: 1.6 },
    say: 'Drone motor on a planetary box: lighter and several times stronger than the brushed 22 mm. Needs a reversible ESC and is jerky at a crawl.' },
  { id: 'gm-bl-28-900', name: '28 mm brushless gearmotor, 19:1', classes: 'bf', price: 59, mass: 0.118, form: 'gearmotor',
    volts: 14.8, ratio: 19, eff: 0.77, breakNm: 8,
    motor: { kv: 1250, R: 0.085, I0: 0.8, kg: 0.06, rotor: 24, brushless: true, poles: 14 },
    shape: { d: 28, lg: 24, dm: 28, lm: 28, shaft: 6, out: 17, pcd: 22, thread: 3, brushless: true, lead: 2 },
    say: 'Strong for a beetle and light for a feather. Four of them make a quick feather for under half a kilo.' },
  { id: 'gm-37-530', name: '37 mm spur gearmotor, 19:1', classes: 'bf', price: 18, mass: 0.205, form: 'spurbox', volts: 12,
    ratio: 19, eff: 0.7, breakNm: 4,
    motor: { kv: 833, R: 2.2, I0: 0.25, kg: 0.12, rotor: 18 },
    shape: { d: 37, lg: 24, dm: 33, lm: 34, off: 7, shaft: 6, out: 16, pcd: 31, thread: 3 },
    say: 'Robot kit motor. Cheap, easy to mount and weak: fine for turning an arm, poor for pushing people about.' },
  { id: 'gm-36-850', name: '36 mm planetary gearmotor, 19:1', classes: 'f', price: 39, mass: 0.41, form: 'gearmotor',
    volts: 18, ratio: 19, eff: 0.73, breakNm: 14,
    motor: { kv: 900, R: 0.42, I0: 0.7, kg: 0.23, rotor: 55 },
    shape: { d: 36, lg: 34, dm: 36, lm: 57, shaft: 8, out: 20, pcd: 28, thread: 4 },
    say: 'Plain, sturdy feather drive. Smooth at a crawl, and any brushed controller runs it.' },
  { id: 'gm-drill-900', name: 'Drill gearmotor, 24:1', classes: 'f', price: 27, mass: 0.5, form: 'gearmotor', volts: 18,
    ratio: 24, eff: 0.72, breakNm: 32,
    motor: { kv: 1250, R: 0.11, I0: 1.8, kg: 0.215, rotor: 48 },
    shape: { d: 42, lg: 46, dm: 36, lm: 57, shaft: 10, out: 24, pcd: 32, thread: 4, look: 'steel-scale' },
    say: 'Cordless drill with the handle sawn off. The most push for the money, half a kilo each, and it draws 150 A when stalled.' },
  { id: 'gm-42-620', name: '42 mm planetary gearmotor, 26:1', classes: 'f', price: 64, mass: 0.76, form: 'gearmotor',
    volts: 24, ratio: 26, eff: 0.73, breakNm: 34,
    motor: { kv: 670, R: 0.16, I0: 1.3, kg: 0.37, rotor: 110 },
    shape: { d: 42, lg: 44, dm: 44, lm: 67, shaft: 10, out: 25, pcd: 32, thread: 5 },
    say: 'For two-wheel feathers and wedges: one per side moves the machine and whatever is stuck on it. Ball bearings on the output.' },
  { id: 'gm-bl-36-1000', name: '36 mm brushless gearmotor, 19:1', classes: 'f', price: 94, mass: 0.43, form: 'gearmotor',
    volts: 22.2, ratio: 19, eff: 0.78, breakNm: 20,
    motor: { kv: 860, R: 0.05, I0: 1.3, kg: 0.22, rotor: 32, brushless: true, poles: 4 },
    shape: { d: 36, lg: 34, dm: 36, lm: 52, shaft: 8, out: 20, pcd: 28, thread: 4, brushless: true, lead: 2.6 },
    say: 'Over 500 W at the wheel for 430 g. The dear way to a feather that is both fast and strong.' },
  { id: 'gm-bl-42-1100', name: '42 mm brushless gearmotor, 16:1', classes: 'fh', price: 138, mass: 0.84, form: 'gearmotor',
    volts: 37, ratio: 16, eff: 0.8, breakNm: 46,
    motor: { kv: 480, R: 0.05, I0: 1.2, kg: 0.45, rotor: 95, brushless: true, poles: 4 },
    shape: { d: 42, lg: 42, dm: 42, lm: 74, shaft: 10, out: 25, pcd: 32, thread: 5, brushless: true, lead: 3.2 },
    say: 'A kilowatt per wheel on 8 to 12 cells. Two are plenty for a feather, eight would drive a heavyweight.' },
  { id: 'gm-63-760', name: '63 mm brushless gearmotor, 12:1', classes: 'h', price: 430, mass: 3.3, form: 'gearmotor',
    volts: 48, ratio: 12, eff: 0.85, breakNm: 260,
    motor: { kv: 190, R: 0.02, I0: 2, kg: 0.95, rotor: 1300, brushless: true, poles: 14 },
    shape: { d: 76, lg: 72, dm: 63, lm: 74, shaft: 20, out: 45, pcd: 58, thread: 6, brushless: true, lead: 4.4 },
    say: 'Heavyweight drive, 4 kW each. Steel planet gears, and a shaft that takes a 250 mm wheel hanging off it.' },
  { id: 'gm-76-600', name: '76 mm brushed gearmotor, 10:1', classes: 'h', price: 465, mass: 3.4, form: 'gearmotor', volts: 24,
    ratio: 10, eff: 0.85, breakNm: 210,
    motor: { kv: 254, R: 0.062, I0: 3.6, kg: 1.72, rotor: 2700 },
    shape: { d: 76, lg: 66, dm: 76, lm: 105, shaft: 20, out: 45, pcd: 58, thread: 6 },
    say: 'Rare-earth brushed motor on a two-stage box. Smooth from standstill with any brushed controller, on 24 to 36 V.' },
  { id: 'gm-chair-220', name: 'Wheelchair gearmotor, 14:1', classes: 'h', price: 88, mass: 6.6, form: 'spurbox', volts: 24,
    ratio: 14, eff: 0.68, breakNm: 190,
    motor: { kv: 130, R: 0.16, I0: 2.4, kg: 3.4, rotor: 6500 },
    shape: { d: 108, lg: 62, dm: 82, lm: 130, off: 20, shaft: 20, out: 45, pcd: 88, thread: 8 },
    say: 'Scrap-yard drive: cheap and nearly indestructible, at three times the weight of anything modern.' },
];

function gearmotorEntry(g) {
  const { motor: m, shape, ratio, eff } = g;
  const area = (PI * shape.dm * shape.lm + (PI / 4) * shape.dm ** 2) * 1e-6;
  const heatJ = m.kg * (m.brushless ? 15500 : 12500);
  const coolW = area * (m.brushless ? 4000 : 1500) + 0.05 * heatJ / 60;
  const maxA = Math.min(minuteAmps(coolW, heatJ, m.R), (0.62 * g.volts) / m.R);
  const kt = 9.549 / m.kv;
  // Rim speed at which windings or glued magnets come loose.
  const rotorRpm = m.brushless ? (90 / (0.42 * shape.dm * 1e-3)) * 9.549 : (45 / (0.3 * shape.dm * 1e-3)) * 9.549;
  const stalled = kt * (g.volts / m.R) * ratio * eff;
  return component({
    id: g.id, name: g.name, kind: 'gearmotor', classes: g.classes, price: g.price, mass: g.mass, say: g.say,
    material: 'steel-mild', tough: round(20 + g.mass * 300, 2), shock: 1500, shape: { form: g.form, ...shape },
    max: { leads: round(maxA * 1.6, 2) },
    spec: {
      type: m.brushless ? 'brushless' : 'brushed', kv: m.kv, R: m.R, I0: m.I0, maxA: round(maxA, 2),
      ...(m.poles ? { poles: m.poles } : {}), ratio,
      rpmV: round(m.kv / ratio), volts: g.volts, stallNm: round(kt * maxA * ratio * eff, 2),
      peakNm: round(Math.min(stalled, g.breakNm), 2), eff, breakNm: g.breakNm,
      inertia: round(m.rotor * 1e-7 * ratio ** 2), heatJ: round(heatJ, 2), coolW: round(coolW, 2),
      maxRpm: round(rotorRpm / ratio, 2), shaft: shape.shaft, sideN: round(9 * shape.shaft ** 2, 2),
    },
  });
}

// ---- servos -------------------------------------------------------------------------------------

// id, name, classes, price, mass, [Nm, deg/s, volts], shape, say
const SERVOS = [
  ['servo-9g', '9 g servo, metal gears', 'b', 7, 0.013, [0.2, 520, 5],
    { l: 23, w: 12, h: 25, shaftIn: 6, spline: 4, horn: 16, lead: 1.1 },
    'Works a latch or a small flap. As a lifter it can hold about 200 g at 10 cm.'],
  ['servo-standard', 'Standard servo, metal gears', 'bf', 14, 0.055, [1.1, 380, 6],
    { l: 40, w: 20, h: 38, shaftIn: 10, spline: 6, horn: 24, lead: 1.4 },
    'Eleven kilogram-centimetres for the price of lunch. The gears strip when something heavy drops on the arm.'],
  ['servo-25', '25 kg servo', 'bf', 23, 0.062, [2.4, 430, 7.4],
    { l: 40, w: 20, h: 39, shaftIn: 10, spline: 6, horn: 26, lead: 1.4, metal: true },
    'A beetle lifter by itself. Lifts 1.4 kg at 170 mm.'],
  ['servo-40', '40 kg servo, brushless', 'bf', 58, 0.072, [3.9, 560, 7.4],
    { l: 40, w: 20, h: 40, shaftIn: 10, spline: 6, horn: 28, lead: 1.6, metal: true },
    'Fast as well as strong. Draws 6 A when it is held, which is more than a receiver lead or a small BEC likes.'],
  ['servo-60', '60 kg servo', 'f', 74, 0.158, [6, 330, 8.4],
    { l: 60, w: 30, h: 46, shaftIn: 15, spline: 8, horn: 36, lead: 1.8, metal: true },
    'Steel gears in an aluminium case. A slow, stubborn lifter arm for a feather, or steering for something odd.'],
  ['servo-180', '180 kg servo', 'fh', 128, 0.52, [18, 290, 12],
    { l: 95, w: 48, h: 62, shaftIn: 22, spline: 12, horn: 52, lead: 2.6, metal: true },
    'Lifts a whole feather at 130 mm. Its lead carries 12 V and up to 12 A: give it a supply of its own, not the receiver\'s.'],
];

function servoEntry([id, name, classes, price, mass, [Nm, degPerSec, volts], shape, say]) {
  const rad = (degPerSec * PI) / 180;
  const stallA = (Nm * rad) / (volts * 0.55);
  return component({
    id, name, kind: 'servo', classes, price, mass, say, material: shape.metal ? 'al6061' : 'nylon66',
    tough: round(mass * 260 + 2, 2), shock: 1200,
    shape: { form: 'servo', ...shape }, max: { signal: round(stallA, 2) },
    spec: { Nm, degPerSec, volts, stallA: round(stallA, 2), breakNm: round(Nm * 2.4, 2), shaft: shape.spline, holdNm: Nm },
  });
}

export const MOTORS = [
  ...OUTRUNNERS.map(brushlessEntry), ...INRUNNERS.map(brushlessEntry), ...BRUSHED.map(brushedEntry),
  ...GEARMOTORS.map(gearmotorEntry), ...SERVOS.map(servoEntry),
];
