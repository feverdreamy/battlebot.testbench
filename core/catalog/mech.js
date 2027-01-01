/*
 * What machines with limbs need and the store did not have. Everything here fits a battle bot as well.
 *
 *   servo-450            a servo with a lead of its own for its current
 *   ram-limb-60, -120    quick electric rams on a ball screw
 *   xroller-…            crossed roller bearings: one alone holds against tilting, so a turntable needs no shaft (mechanics.js ringAxle)
 *   gearhead-…           gears without a motor: drive {type: 'direct', from: <motor>, use: <gearhead>, to: <link>}
 *
 * Joint drives are in joints.js, a hand, a gyro, a sprung foot and whole robots in core/kits.js: those are made of rows and drawings.
 */
import { round, tiltOf } from './formulas.js';
import { component } from './build.js';

const { PI } = Math;
const STEEL = 7.85e-6;

// ---- crossed roller bearings: rollers lie by turns to the left and to the right, so one ring takes load from every side -----------
// bore, outside, width, static load N, tilt N m, rpm with grease (its middle circle at some 3.7 m/s), price
const CROSSED = [[20, 36, 8, 4200, 46, 2600, 34], [40, 65, 10, 11900, 210, 1400, 52], [90, 130, 16, 44800, 1650, 680, 124], [200, 260, 25, 162000, 12400, 330, 390]];
const crossed = ([d, od, w, C0, tiltNm, maxRpm, price]) => component({
  id: `xroller-${d}`, name: `Crossed roller bearing, ${d} x ${od} x ${w} mm`, kind: 'bearing', classes: d < 30 ? 'bf' : d < 100 ? 'fh' : 'h', price,
  mass: round((PI / 4) * (od ** 2 - d ** 2) * w * STEEL * 0.86), material: 'steel-4340', tough: round(4 + C0 / 160, 2), shock: 16000,
  say: `One alone carries a turntable, a waist or a shoulder: ${tiltNm} N m of tilt. Screw its outer ring to one side and its inner ring to the other. No shaft.`,
  shape: { form: 'crossroller', d, od, w }, spec: { d, od, w, type: 'crossed', C0, tiltNm, maxRpm },
});

// ---- gears without a motor ----------------------------------------------------------------------------------------------------
// id, name, kind of gear, ratio, eff, peak N m, breaks at, max rpm in, dry N m, kg, price, [d, l, flange, bore for the motor's shaft]
const HEADS = [
  ['gearhead-planet-6', 'Planetary gear 6:1, flat', 'planet', 6, 0.94, 32, 96, 9000, 0.25, 0.34, 96, [78, 27, 42, 8], 'Turns a flat motor of your own into the drive of a joint: quick, and it gives way when it is hit.'],
  ['gearhead-planet-16', 'Planetary gear 16:1, two stages', 'planet', 16, 0.89, 70, 190, 9000, 0.5, 0.71, 158, [86, 52, 50, 8], 'Two rows of planets one behind the other. For an arm, a lifter or a wheel that has to push.'],
  ['gearhead-wave-50', 'Strain wave gear 50:1', 'wave', 50, 0.76, 58, 140, 6500, 1.1, 0.36, 310, [70, 31, 46, 8], 'A thin steel cup that is bent round inside a toothed ring: 50:1 in 31 mm without play. Holds its place, and blows go straight into the teeth.'],
  ['gearhead-wave-100', 'Strain wave gear 100:1', 'wave', 100, 0.71, 160, 390, 5500, 2.4, 0.92, 540, [100, 40, 66, 10], 'Slow, strong and without play. For shoulders and waists that carry much and hurry little.'],
];
const head = ([id, name, gear, ratio, eff, Nm, breakNm, maxRpm, dry, mass, price, [d, l, flange, bore], say]) => component({
  id, name, kind: 'gearhead', classes: 'fh', price, mass, say, material: 'steel-4340', tough: round(30 + 200 * mass), shock: gear === 'wave' ? 1400 : 2600,
  shape: { form: 'gearhead', d, l, flange, out: 5, bore, wave: gear === 'wave' },
  spec: { type: gear, ratio, eff, Nm, breakNm, maxRpm: round(maxRpm / ratio), inRpm: maxRpm, dry, d: flange, bore, tiltNm: tiltOf(flange), sideN: round(26 * flange ** 2) },
});

// ---- rams for limbs --------------------------------------------------------------------------------------------------------------
// bore of the housing, stroke, rod, wall, pin, motor, N, mm/s, V, A, classes, price, kg, words
const LIMB_RAMS = [
  ['ram-limb-60', 26, 60, 12, 2.5, 8, { d: 36, l: 50 }, 1200, 300, 48, 12, 'f', 290, 0.58,
    'Ball screw behind a brushed motor: through its whole stroke in a fifth of a second. Moves a shin, a jaw or a hatch.'],
  ['ram-limb-120', 40, 120, 20, 3.5, 12, { d: 50, l: 78 }, 5000, 200, 48, 34, 'fh', 640, 2.4,
    'Five kilonewton that hurry. For the knee of something that weighs as much as a person, or for a lifter that has to throw.'],
];
const limbRam = ([id, bore, stroke, rod, wall, pin, motor, N, speed, volts, maxA, classes, price, mass, say]) => {
  const closed = Math.round(stroke + 1.2 * bore + 2.2 * pin + 46);
  return component({
    id, name: `Ball screw ram, ${stroke} mm stroke, ${N} N`, kind: 'ram', classes, price, mass, say, material: 'al6061', tough: round(40 + mass * 200, 2), shock: 3500,
    shape: { form: 'ram', bore, stroke, rod, wall, closed, pin, electric: true, round: true, motor }, max: { leads: maxA },
    spec: { kind: 'electric', bore, stroke, rod, N, speed, volts, maxA, closed, R: round(volts / maxA), heatJ: round(maxA * volts * 14, 2), breakN: round(N * 4), J: null },
  });
};

// ---- a large servo -----------------------------------------------------------------------------------------------------------------

const bigServo = component({
  id: 'servo-450', name: '45 Nm servo with its own lead', kind: 'servo', classes: 'fh', price: 236, mass: 1.08, material: 'al6061', tough: 260, shock: 1500,
  say: 'A block with steel gears that goes where it is told and stays there, also when it is pushed: its gears do not turn backwards. For a gripper, a lifter, a hatch, the neck of a turret.',
  shape: { form: 'blockservo', l: 118, w: 60, h: 74, shaftIn: 30, flange: 34, out: 6 }, max: { power: 20, signal: 1 },
  spec: { Nm: 45, degPerSec: 170, volts: 48, stallA: 6, breakNm: 120, holdNm: 120, shaft: 34 },
});

export const MECH = [bigServo, ...LIMB_RAMS.map(limbRam), ...CROSSED.map(crossed), ...HEADS.map(head)];
