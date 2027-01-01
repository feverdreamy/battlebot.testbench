// Shafts, bearings, hubs, belts, chains, gears and slip rings. Masses follow from the dimensions.
import {
  DENSITY, PITCHES, beltPitchDiameter, chainPitchDiameter, round, shaftYieldNm, toothBreakNm, tubeMass,
} from './formulas.js';
import { MATERIALS } from './materials.js';
import { component } from './build.js';
import { COILED } from './clutches.js';

const { PI, min } = Math;
const disc = (od, bore, w, density) => tubeMass(od, bore, w, density);
const cents = (x) => (x < 10 ? round(x, 2) : Math.round(x));
// Which classes a shaft or bore of d mm belongs to.
const classesFor = (d) => (d < 5 ? 'b' : d <= 6 ? 'bf' : d <= 10 ? 'f' : d <= 20 ? 'fh' : 'h');

// ---- shafts: sold by length, cut to what you need -----------------------------------------------

const SHAFT_STOCK = {
  steel: { suffix: '', name: 'Steel shaft', material: 'steel-4130', look: 'steel-ground', perKg: 14,
    ds: [3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30],
    say: 'Ground bar, soft enough to drill and file. Bends before it breaks.' },
  hard: { suffix: '-hard', name: 'Hardened shaft', material: 'steel-4340', look: 'steel-stainless', perKg: 30,
    ds: [4, 5, 6, 8, 10, 12, 15, 20, 25, 30],
    say: 'Two and a half times as strong as the plain bar at the same weight. Needles may run straight on it.' },
  ti: { suffix: '-ti', name: 'Titanium shaft', material: 'ti64', look: 'titanium', perKg: 130,
    ds: [5, 6, 8, 10, 12, 15, 20, 25],
    say: 'Nearly the strength of hardened steel at 56% of the weight, but it bends twice as far under the same load.' },
};

const shaftLength = (d) => (d < 5 ? 150 : d < 10 ? 250 : d < 20 ? 300 : 500);

function shaft(stock, d) {
  const s = SHAFT_STOCK[stock];
  const m = MATERIALS[s.material];
  const length = shaftLength(d);
  const kgPerM = disc(d, 0, 1000, m.density);
  const pricePerM = kgPerM * s.perKg + 5;
  return component({
    id: `shaft-${d}${s.suffix}`, name: `${s.name}, ${d} mm`, kind: 'shaft', classes: classesFor(d),
    price: cents((pricePerM * length) / 1000), mass: round((kgPerM * length) / 1000), say: s.say,
    material: s.material, tough: round((m.tough * PI * d * d * 0.5 * d) / 1000, 2), shock: 20000,
    shape: { form: 'shaft', d, length, look: s.look },
    spec: { d, stock: true, kgPerM: round(kgPerM), pricePerM: round(pricePerM), yieldNm: round(shaftYieldNm(d, m.yield)),
      maxCut: length },
  });
}

const tubeShaft = component({
  id: 'shaft-20-tube', name: 'Hollow titanium shaft, 20 x 12 mm', kind: 'shaft', classes: 'fh', price: 68,
  mass: round(disc(20, 12, 300, 4.43)), material: 'ti64', tough: 160, shock: 20000,
  say: 'A weapon axle with the useless middle taken out: 87% of the stiffness of the solid bar at 64% of its weight.',
  shape: { form: 'shaft', d: 20, bore: 12, length: 300, kind: 'tube', look: 'titanium' },
  spec: { d: 20, bore: 12, stock: true, kgPerM: round(disc(20, 12, 1000, 4.43)), pricePerM: 227,
    yieldNm: round(shaftYieldNm(20, 880) * (1 - 0.6 ** 4)), maxCut: 300 },
});

const SHAFTS = [...Object.keys(SHAFT_STOCK).flatMap((stock) => SHAFT_STOCK[stock].ds.map((d) => shaft(stock, d))),
  tubeShaft];

// ---- bearings -----------------------------------------------------------------------------------

// number, d, od, w, static load N, top speed rpm, price. Load figures from the makers' tables.
const BALL = [
  [693, 3, 8, 4, 188, 80000, 1.2], [694, 4, 11, 4, 350, 70000, 1.2], [695, 5, 13, 4, 430, 60000, 1.3],
  [686, 6, 13, 5, 440, 55000, 1.5], [626, 6, 19, 6, 885, 45000, 1.4],
  [688, 8, 16, 5, 620, 48000, 1.6], [608, 8, 22, 7, 1370, 38000, 1.2], [6800, 10, 19, 5, 915, 40000, 2.6],
  [6000, 10, 26, 8, 1960, 34000, 2.4],
  [6801, 12, 21, 5, 1040, 36000, 2.9], [6001, 12, 28, 8, 2360, 30000, 2.6], [6802, 15, 24, 5, 1260, 32000, 3.2],
  [6902, 15, 28, 7, 2250, 28000, 4], [6002, 15, 32, 9, 2840, 26000, 3.1],
  [6804, 20, 32, 7, 2640, 24000, 4.4], [6904, 20, 37, 9, 3650, 21000, 5.4], [6004, 20, 42, 12, 5000, 19000, 4.2],
  [6805, 25, 37, 7, 2940, 20000, 5.6], [6005, 25, 47, 12, 6550, 17000, 5.4], [6205, 25, 52, 15, 7900, 15000, 6],
  [6806, 30, 42, 7, 3800, 17000, 6.6], [6206, 30, 62, 16, 11200, 12000, 7.4],
];
const FLANGED = [[688, 18, 1.9], [608, 25, 2.4], [6800, 21, 3.4], [6802, 26, 4.2]];

const ringMass = (d, od, w) => disc(od, d, w, DENSITY.steel) * 0.68;

function ballSay(d, od, C0) {
  const wall = (od - d) / 2;
  if (wall < 5) return 'Thin section: saves weight and room, and dents under hard side hits. Use two, well apart.';
  if (C0 > 4500) return 'Thick rings and big balls. Weapon axle of a heavyweight, or a feather that never wants to think about it again.';
  return 'Ordinary deep-groove bearing. Takes some thrust as well as load across the shaft.';
}

const ball = ([number, d, od, w, C0, maxRpm, price], flange = 0, dear = price) => component({
  id: `bearing-${flange ? 'f' : ''}${number}`,
  name: `Ball bearing ${flange ? 'F' : ''}${number}, ${d} x ${od} x ${w} mm${flange ? ', with flange' : ''}`, kind: 'bearing',
  classes: classesFor(d), price: dear,
  mass: round(ringMass(d, od, w) + (flange ? disc(flange, od, 1, DENSITY.steel) : 0)), material: 'steel-4340',
  tough: round(1 + C0 / 90, 2), shock: 6000,
  say: flange ? 'The flange stops it walking through a plate. Press it in from the loaded side.' : ballSay(d, od, C0),
  shape: { form: 'ballbearing', d, od, w, ...(flange ? { flange } : {}) },
  spec: { d, od, w, type: flange ? 'flange' : 'ball', C0, maxRpm },
});

// The same sizes as deep-groove bearings, with more and bigger balls that lean against a shoulder in each ring.
const ANGULAR = [[7201, 12, 32, 10, 3800, 26000, 8.5], [7202, 15, 35, 11, 4800, 24000, 9], [7204, 20, 47, 14, 8300, 18000, 12],
  [7205, 25, 52, 15, 10200, 16000, 14], [7206, 30, 62, 16, 15600, 13000, 18]];
const angular = ([number, d, od, w, C0, maxRpm, price]) => component({
  id: `bearing-${number}`, name: `Angular contact bearing ${number}, ${d} x ${od} x ${w} mm`, kind: 'bearing', classes: classesFor(d), price,
  mass: round(ringMass(d, od, w) * 1.04), material: 'steel-4340', tough: round(1 + C0 / 90, 2), shock: 6000,
  say: 'The balls lean against a shoulder in each ring at 40 degrees, and there are more of them: a third more load than a deep-groove bearing of its size. Use two, facing opposite ways.',
  shape: { form: 'ballbearing', d, od, w, seal: '#8a6a35' }, spec: { d, od, w, type: 'ball', contact: 40, C0, maxRpm },
});

const NEEDLE = [[8, 12, 10, 3950, 20000, 2.2], [10, 14, 12, 6800, 18000, 2.4], [12, 18, 12, 7300, 16000, 2.8],
  [15, 21, 12, 9400, 14000, 3], [20, 26, 16, 19100, 12000, 3.6], [25, 32, 20, 32500, 9500, 5]];
const needle = ([d, od, w, C0, maxRpm, price]) => component({
  id: `needle-${d}`, name: `Needle bearing, ${d} x ${od} x ${w} mm`, kind: 'bearing', classes: classesFor(d), price,
  mass: round(ringMass(d, od, w) * 0.9), material: 'steel-4340', tough: round(1 + C0 / 120, 2), shock: 12000,
  say: 'Three to five times the shock load of a ball bearing in half the space. Wants a hardened shaft, and washers at its ends: it takes no thrust.',
  shape: { form: 'needlebearing', d, od, w }, spec: { d, od, w, type: 'needle', C0, maxRpm, hardShaft: true },
});

const BUSH = [[4, 7, 6], [6, 10, 8], [8, 12, 10], [10, 14, 12], [12, 16, 15], [15, 20, 18], [20, 26, 22]];
const bush = ([d, od, w]) => component({
  id: `bush-${d}`, name: `Bronze bush (plain bearing), ${d} x ${od} x ${w} mm`, kind: 'bearing', classes: classesFor(d),
  price: round(0.7 + d * 0.09, 2), mass: round(disc(od, d, w, 6.6) + disc(od * 1.4, od, w * 0.15, 6.6)), material: 'brass',
  tough: round(d * w * 0.6, 2), shock: 20000,
  say: 'Oil-filled bronze. Nothing in it can break, and it drags. Fine for hinges, wheels and slow arms; a fast weapon wears it out in a fight.',
  shape: { form: 'bush', d, od, w, flange: Math.round(od * 1.4), bronze: true },
  spec: { d, od, w, type: 'bush', C0: round(28 * d * w, 2), maxRpm: Math.round(48000 / d), friction: 0.12 },
});

const thrust = [[10, 24, 4], [15, 28, 4], [20, 35, 5], [30, 47, 6]].map(([d, od, w]) => component({
  id: `thrust-${d}`, name: `Thrust needle bearing, ${d} x ${od} x ${w} mm`, kind: 'bearing', classes: classesFor(d),
  price: round(2.4 + d * 0.12, 2), mass: round(ringMass(d, od, w)), material: 'steel-4340', tough: round(8 + d, 2),
  shock: 12000,
  say: 'Lies flat between a shell or horizontal blade and the frame and carries weight and blows from above.',
  shape: { form: 'needlebearing', d, od, w }, spec: { d, od, w, type: 'needle', thrust: true,
    C0: round(60 * (od ** 2 - d ** 2), 2), maxRpm: Math.round(180000 / od) },
}));

const BEARINGS = [...BALL.map((row) => ball(row)), ...FLANGED.map(([n, od, price]) =>
  ball(BALL.find((r) => r[0] === n), od, price)), ...ANGULAR.map(angular), ...NEEDLE.map(needle), ...thrust, ...BUSH.map(bush)];

// ---- hubs and collars ---------------------------------------------------------------------------

// Torque a grub screw on a flat, or a key, passes on before it lets go (N m).
export const grubHoldNm = (d) => 0.045 * d ** 3;
export const keyHoldNm = (d) => 0.12 * d ** 3;

const HUBS = [[3, 14, 9, 2.4, 7, 10, 4, 2], [4, 18, 10, 2.6, 9, 13.5, 4, 2.5], [5, 24, 13, 3, 11, 18, 4, 3],
  [6, 30, 15, 3.4, 13, 22, 6, 3], [8, 38, 20, 4.5, 18, 28, 6, 4], [10, 44, 24, 5, 22, 33, 6, 4],
  [12, 50, 27, 6, 26, 38, 6, 5], [15, 58, 31, 6, 31, 45, 6, 5], [20, 72, 36, 7, 38, 56, 6, 6], [25, 86, 42, 8, 46, 68, 6, 6]];
const KEYED = [[8, 40, 24, 5, 22, 31, 6, 4], [10, 46, 28, 6, 25, 36, 6, 5], [12, 55, 32, 7, 30, 43, 6, 5],
  [15, 62, 36, 8, 34, 48, 6, 6], [20, 80, 46, 10, 44, 62, 6, 8], [25, 98, 56, 12, 54, 76, 6, 8]];

function hub([d, od, w, flangeT, boss, pcd, holes, bolt], key) {
  const steel = key;
  const mass = disc(od, d, flangeT, steel ? 7.85 : 2.8) + disc(boss, d, w - flangeT, steel ? 7.85 : 2.8);
  return component({
    id: `${key ? 'hubk' : 'hub'}-${d}`, name: `${key ? 'Keyed steel hub' : 'Clamp hub'}, ${d} mm shaft`, kind: 'hub',
    classes: classesFor(d), price: cents(key ? 9 + d * 1.5 : 4 + d * 0.9), mass: round(mass),
    material: key ? 'steel-4130' : 'al7075', tough: round(mass * 900, 2), shock: 8000,
    say: key
      ? 'Key and keyway in steel. The shaft twists off before this slips.'
      : `Two grub screws on the flat of the shaft and ${holes} M${bolt} holes for a wheel or disc. Slips before the shaft breaks, which can be a blessing.`,
    shape: { form: 'hub', d, od, w, flangeT, boss, pcd, holes, bolt, key },
    spec: { d, od, w, holdNm: round((key ? keyHoldNm : grubHoldNm)(d), 2), pcd, holes, bolt: `M${bolt}` },
  });
}

// Shaft, the torque it slips at (N m), flange, width along the shaft, flange thickness, boss, bolt circle, holes, bolt
const CLUTCHES = [[4, 0.25, 22, 12, 2.6, 9, 17, 4, 2, 9], [4, 1.8, 24, 14, 3, 9, 18, 4, 2.5, 10], [6, 1.4, 34, 17, 3.4, 13, 26, 6, 3, 13],
  [6, 3, 34, 17, 3.4, 13, 26, 6, 3, 14], [6, 5, 36, 19, 3.4, 13, 27, 6, 3, 16], [8, 7.5, 44, 23, 4.5, 18, 34, 6, 4, 20],
  [12, 23, 60, 32, 6, 26, 46, 6, 5, 34]];
const clutch = ([d, slips, od, w, flangeT, boss, pcd, holes, bolt, price]) => component({
  id: `clutch-${d}-${slips}`, name: `Slipping hub (friction clutch), ${d} mm shaft, ${slips} N·m`, kind: 'hub', classes: classesFor(d), price,
  mass: round((disc(od, d, flangeT, 2.8) + disc(boss, d, w - flangeT, 2.8)) * 1.5), material: 'al7075', tough: round(8 + d * 2, 2), shock: 8000,
  say: `Sits on the shaft like any hub and lets go at ${slips} N m, so that a hit on the arm does not reach the teeth of the gearbox. Pick one between what the servo or gearmotor gives and half of what breaks it.`,
  shape: { form: 'hub', d, od, w, flangeT, boss, pcd, holes, bolt, slips }, spec: { d, od, w, holdNm: slips, slips, pcd, holes, bolt: `M${bolt}` },
});

// A coupling carries the axle of a wheel or arm on from the shaft of its motor, so that the axle can sit in bearings of its own.
const COUPLINGS = [[4, 6], [6, 6], [6, 8], [8, 8], [8, 12], [10, 12], [10, 15], [12, 15], [20, 20], [20, 25]];
const coupling = ([d, d2]) => {
  const [od, w] = [Math.round(d2 * 1.75 + 9), Math.round(d * 1.3 + d2 * 1.3 + 4)];
  const mass = (disc(od, d, w / 2, 7.85) + disc(od, d2, w / 2, 7.85)) * 0.86;
  return component({
    id: `coupling-${d}-${d2}`, name: `Clamp coupling, ${d} to ${d2} mm`, kind: 'hub', classes: classesFor(d), price: cents(6 + d2 * 0.8),
    mass: round(mass), material: 'steel-4130', tough: round(20 + mass * 700, 2), shock: 8000,
    say: `Joins ${d === 8 ? 'an' : 'a'} ${d} mm shaft to ${d === d2 ? 'another' : `one of ${d2} mm`}. Put the wheel on the second shaft, between two bearings, and hits from the side go into them instead of bending the shaft of the gearbox. Give it to the link of the axle.`,
    shape: { form: 'coupling', d, d2, od, w }, spec: { d, d2, od, w, bores: [d, d2], holdNm: round(grubHoldNm(d), 2) },
  });
};

const COLLARS = [4, 6, 8, 10, 12, 15, 20, 25, 30].map((d) => {
  const [od, w] = [Math.round(d * 1.6 + 7), Math.round(5 + d * 0.38)];
  return component({
    id: `collar-${d}`, name: `Split clamp collar, ${d} mm`, kind: 'collar', classes: classesFor(d),
    price: round(2 + d * 0.22, 2), mass: round(disc(od, d, w, 7.85) * 0.93), material: 'steel-4130',
    tough: round(10 + d * 2, 2), shock: 6000,
    say: 'Keeps a shaft, bearing or wheel from walking sideways. One on each side of everything that spins.',
    shape: { form: 'collar', d, od, w, split: true }, spec: { d, od, w, holdN: round(55 * d ** 1.6, 2),
      holdNm: round((55 * d ** 1.6 * d) / 2000, 2) },
  });
});

// d, thickness, across the ring, ear, newtons its groove holds in a shaft of 200 MPa, newtons at which the ring itself turns over (DIN 471)
const CIRCLIPS = [[6, 0.7, 8.6, 2.7, 460, 1450], [8, 0.8, 11, 3.2, 810, 3000], [10, 1, 13.6, 3.3, 1010, 4000], [12, 1, 15.6, 3.3, 1530, 5000],
  [15, 1, 19.4, 3.6, 2660, 6900], [20, 1.2, 25.2, 4, 5060, 17100], [25, 1.2, 31, 4.4, 7050, 16200], [30, 1.5, 37, 5, 10700, 32100]];
const circlip = ([d, w, od, ear, groove, ring]) => {
  const holdN = Math.round(min(groove * (MATERIALS['steel-4130'].yield / 200), ring));
  return component({
    id: `circlip-${d}`, name: `Circlip for a ${d} mm shaft`, kind: 'collar', classes: classesFor(d), price: 0.4, mass: round(disc(od, d, w, 7.85) * 0.95, 4),
    material: 'spring-steel', tough: round(2 + d * 0.3, 2), shock: 6000,
    say: 'Snaps into a groove that is cut in the shaft for it, right against a bearing, a wheel or a plate, and stops that from walking along. A gram or two and hardly any room, against the weight of a clamp collar.',
    shape: { form: 'circlip', d, od, w, ear }, spec: { d, od, w, groove: true, holdN, holdNm: round((holdN * d) / 2000, 2) },
  });
};

const drum = component({
  id: 'winch-drum-10', name: 'Winch drum, 10 mm bore', kind: 'hub', classes: 'f', price: 17, mass: 0.082, material: 'al6061',
  tough: 60, shock: 6000,
  say: 'Winds up 3 mm line. For drives of type winch: grapples, tethers, arms that are pulled rather than pushed.',
  shape: { form: 'drum', d: 30, od: 54, w: 40, bore: 10, rope: 3 },
  spec: { d: 10, od: 54, w: 40, pd: 33, holdNm: 45, ropeM: 2, ropeN: 9000 },
});

// ---- belts --------------------------------------------------------------------------------------

const every = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

// pitch, width, breaks at N, lengths, dollars for 500 mm
const BELTS = [
  ['htd3', 9, 1400, every(150, 1200, 9), 6, 'b',
    'Fine teeth for small pulleys. Beetle weapons and any drive under half a kilowatt.'],
  ['htd3', 15, 2400, every(150, 1200, 9), 8, 'bf', 'The same teeth, wider. Drives wheels of a feather.'],
  ['htd5', 9, 2870, every(225, 1800, 15), 7, 'f', 'Narrow belt for feather wheels and light weapons.'],
  ['htd5', 15, 4790, every(225, 1800, 15), 9, 'f',
    'The usual feather weapon belt. Good for 40 Nm at a 57 mm pulley, and it slips a tooth instead of breaking a shaft.'],
  ['htd5', 25, 7980, every(225, 1800, 15), 13, 'fh', 'For weapons over 4 kJ, or a small heavyweight drive.'],
  ['htd8', 20, 9000, every(320, 2800, 40), 16, 'h', 'Heavyweight drive.'],
  ['htd8', 30, 13500, every(320, 2800, 40), 21, 'h', 'The usual heavyweight weapon belt.'],
  ['htd8', 50, 22500, every(320, 2800, 40), 34, 'h', 'When 15 kW has to get through one belt.'],
];

const belt = ([pitch, w, maxN, lengths, price, classes, say]) => {
  const p = PITCHES[pitch];
  const kgPerM = p.thick * 0.82 * w * 1.25e-3;
  return component({
    id: `belt-${pitch}-${w}`, name: `Toothed belt ${p.name}, ${w} mm wide`, kind: 'belt', classes, price,
    mass: round(kgPerM * 0.5), say, material: 'rubber', tough: round(maxN / 160, 2), shock: 20000,
    shape: { form: 'beltloop', pitch, w, span: 60 + p.mm * 4 }, spec: { pitch, w, maxN, lengths, kgPerM: round(kgPerM) },
  });
};

const ribbed = [[4, 9.4, 2400, 6, 'bf'], [8, 18.8, 4800, 10, 'fh']].map(([ribs, w, maxN, price, classes]) => component({
  id: `belt-pj-${ribs}`, name: `Ribbed belt PJ, ${ribs} ribs`, kind: 'belt', classes, price, mass: round(0.013 * ribs * 0.5),
  material: 'rubber', tough: 20, shock: 20000,
  say: 'No teeth: it slips when the weapon stops dead and carries on afterwards. Needs more tension, and the grip goes when it gets hot.',
  shape: { form: 'beltloop', pitch: 'pj', w, span: 70 }, spec: { pitch: 'pj', ribs, w, maxN, kgPerM: round(0.0085 * ribs),
    slick: true, lengths: every(200, 2000, 20) },
}));

// ---- pulleys ------------------------------------------------------------------------------------

// Force one HTD tooth passes on per mm of width before it shears off, N. Small wheels have fewer teeth in the belt.
export const TOOTH_N = { htd3: 21, htd5: 52, htd8: 110 };

const PULLEYS = {
  htd3: { w: 11, teeth: [[14, 3], [16, 4], [18, 5], [20, 5], [24, 6], [30, 8], [36, 8], [48, 10], [60, 12]] },
  htd5: { w: 17, teeth: [[12, 5], [14, 6], [16, 8], [18, 8], [20, 10], [24, 10], [28, 12], [36, 15], [48, 20], [60, 20]] },
  htd8: { w: 32, teeth: [[18, 12], [20, 15], [24, 15], [30, 20], [36, 25], [48, 25]] },
};
// The same for the widest belt of each pitch.
const WIDE_PULLEYS = {
  htd3: { w: 17, teeth: [[18, 5], [24, 6], [36, 8], [48, 10]] },
  htd5: { w: 27, teeth: [[18, 8], [24, 12], [36, 15], [48, 20]] },
  htd8: { w: 52, teeth: [[24, 20], [30, 20], [48, 25]] },
};

/** Weight of a toothed wheel with `cutouts` openings in its web. */
export function wheelMass({ rootR, outerR, bore, w, boss = 0, bossL = 0, cutouts = 0, density }) {
  const body = disc((rootR + outerR) * 1, bore, w, density);
  const lost = cutouts ? disc(rootR * 1.64, bore * 1.75 + 6, w, density) * 0.62 : 0;
  return body - lost + (boss ? disc(boss, bore, bossL, density) : 0);
}

function pulley(pitch, w, [teeth, bore], wide = false) {
  const p = PITCHES[pitch];
  const pd = beltPitchDiameter(p.mm, teeth);
  const outerR = pd / 2 - p.pld;
  const small = teeth <= 24;
  const steel = pitch === 'htd8' && small;
  const m = MATERIALS[steel ? 'steel-4130' : 'al7075'];
  const boss = small ? min(outerR * 1.6, bore * 1.9 + 4) : 0;
  const bossL = small ? 6 + bore * 0.55 : 0;
  const cutouts = teeth >= 36 ? 5 : 0;
  const mass = wheelMass({ rootR: outerR - p.depth, outerR, bore, w, boss, bossL, cutouts, density: m.density })
    + (small ? disc(outerR * 2 + 5, outerR * 2, 2.5, m.density) : 0);
  return component({
    id: `pulley-${pitch}-${teeth}${wide ? '-wide' : ''}`,
    name: `Pulley ${p.name}, ${teeth} teeth, ${bore} mm bore${wide ? `, for ${w - 2} mm belt` : ''}`, kind: 'pulley',
    classes: classesFor(bore), price: cents(4 + pd * 0.1 + pd * w * 0.005 + (steel ? 6 : 0)), mass: round(mass),
    material: m.id, tough: round(20 + mass * 500, 2), shock: 8000,
    say: small ? 'Goes on a motor shaft with a grub screw. Flanges keep the belt on.'
      : 'Bolts to the weapon or a wheel, or runs on bearings. Bore it out to suit; no flanges, so line it up.',
    shape: { form: 'pulley', pitch, teeth, w, bore, flange: small,
      ...(small ? { boss: round(boss), bossL: round(bossL) } : {}), cutouts, look: steel ? 'steel-ground' : 'aluminium' },
    spec: { pitch, teeth, w: w - 2, bore, pd: round(pd, 5), od: round(outerR * 2, 5),
      maxNm: round((TOOTH_N[pitch] * (w - 2) * min(6, teeth / 2.6) * pd) / 2000, 2),
      holdNm: small ? round(grubHoldNm(bore), 2) : null },
  });
}

const RIBBED = [[30, 4, 5], [40, 4, 8], [60, 4, 10], [90, 4, 12], [50, 8, 10], [80, 8, 15], [120, 8, 20]];
const ribWheel = ([d, ribs, bore]) => {
  const w = ribs * 2.34 + 2.4;
  const small = d <= 50;
  const boss = small ? bore * 1.9 + 4 : 0;
  const bossL = small ? 6 + bore * 0.4 : 0;
  const cutouts = d >= 80 ? 5 : 0;
  const mass = wheelMass({ rootR: d / 2 - 1.8, outerR: d / 2, bore, w, boss, bossL, cutouts, density: 2.7 });
  return component({
    id: `pulley-pj${ribs}-${d}`, name: `Ribbed pulley PJ, ${d} mm, ${ribs} ribs, ${bore} mm bore`, kind: 'pulley',
    classes: classesFor(bore), price: cents(4 + d * 0.12 + d * w * 0.003), mass: round(mass), material: 'al6061',
    tough: round(20 + mass * 500, 2), shock: 8000,
    say: 'For belts that may slip. "Teeth" are the diameter in mm, so ratios work out the same way.',
    shape: { form: 'ribpulley', d, ribs, w, bore, ...(small ? { boss, bossL } : {}), cutouts },
    spec: { pitch: 'pj', teeth: d, ribs, w: round(ribs * 2.34), bore, pd: d, od: d, slick: true,
    holdNm: small ? round(grubHoldNm(bore), 2) : null },
  });
};

// ---- chain --------------------------------------------------------------------------------------

const CHAINS = [
  ['25', 4100, 0.134, 4.5, 'bf', 'Quarter-inch chain. Drives feather wheels in pairs, and does not mind dirt.'],
  ['219', 7900, 0.29, 9, 'f', 'Kart chain: made for speed, so it takes small sprockets at high revs. Feather weapons.'],
  ['35', 9300, 0.33, 8, 'fh', 'Common, strong and cheap. Heavyweight drive.'],
  ['40', 16500, 0.61, 11, 'h', 'Half-inch chain. For wheels that carry a hundred kilos into a wall.'],
];
const chain = ([pitch, maxN, kgPerM, price, classes, say]) => {
  const p = PITCHES[pitch];
  return component({
    id: `chain-${pitch}`, name: `Roller chain ${p.name}`, kind: 'chain', classes, price, mass: round(kgPerM),
    say: `${say} Loud, needs no width, throws itself off when the sprockets are out of line.`, material: 'steel-4130',
    tough: round(maxN / 90, 2), shock: 20000,
    shape: { form: 'chainpiece', pitch, links: 5 }, spec: { pitch, w: p.inner, maxN, kgPerM, lengths: null, linkMm: p.mm },
  });
};

const SPROCKETS = {
  25: [[11, 8], [15, 10], [20, 10], [32, 15], [48, 15]],
  219: [[11, 10], [15, 12], [30, 15], [48, 20]],
  35: [[12, 12], [15, 15], [24, 20], [36, 25]],
  40: [[12, 15], [15, 20], [24, 25], [36, 30]],
};

function sprocket(pitch, [teeth, bore]) {
  const p = PITCHES[pitch];
  const pd = chainPitchDiameter(p.mm, teeth);
  const w = p.inner * 0.9;
  const small = teeth <= 20;
  const m = MATERIALS[small ? 'steel-4130' : 'al7075'];
  const rootR = (pd - p.roller) / 2;
  const boss = small ? min(rootR * 1.75, bore * 1.7 + 4) : 0;
  const bossL = small ? 6 + bore * 0.5 : 0;
  const cutouts = teeth >= 24 ? 5 : 0;
  const mass = wheelMass({ rootR, outerR: rootR + p.roller * 0.7, bore, w, boss, bossL, cutouts, density: m.density });
  return component({
    id: `sprocket-${pitch}-${teeth}`, name: `Sprocket ${p.name}, ${teeth} teeth, ${bore} mm bore`, kind: 'sprocket',
    classes: classesFor(bore), price: cents(4 + pd * 0.16 + (small ? 2 : 6)), mass: round(mass), material: m.id,
    tough: round(30 + mass * 600, 2), shock: 9000,
    say: small ? 'Hardened teeth and a boss with a grub screw.' : 'Plate sprocket to bolt to a wheel or hub.',
    shape: { form: 'sprocket', pitch, teeth, w, bore, ...(small ? { boss: round(boss), bossL: round(bossL) } : {}), cutouts,
      look: small ? 'steel-scale' : 'aluminium' },
    spec: { pitch, teeth, w: round(w), bore, pd: round(pd, 5), od: round(pd + p.roller * 0.8, 4),
      holdNm: small ? round(grubHoldNm(bore), 2) : null },
  });
}

// ---- gears --------------------------------------------------------------------------------------

const GEARS = {
  1: { w: 10, teeth: [[12, 4], [15, 5], [20, 6], [30, 8], [40, 8], [60, 10]] },
  1.5: { w: 14, teeth: [[12, 6], [16, 8], [24, 10], [36, 12], [54, 15]] },
  2: { w: 18, teeth: [[12, 8], [16, 10], [24, 12], [40, 15], [60, 20]] },
  3: { w: 30, teeth: [[14, 15], [20, 20], [32, 25], [48, 30]] },
};

function gear(module, w, [teeth, bore]) {
  const pd = module * teeth;
  const small = teeth <= 24;
  const m = MATERIALS[small ? 'steel-4340' : teeth <= 40 ? 'steel-4130' : 'al7075'];
  const boss = small && teeth < 24 ? min(pd - 2.6 * module, bore * 1.7 + 3) : 0;
  const bossL = boss > bore + 3 ? 5 + bore * 0.5 : 0;
  const cutouts = teeth >= 36 ? 5 : 0;
  const mass = wheelMass({ rootR: pd / 2 - 1.25 * module, outerR: pd / 2 + module, bore, w, boss: bossL ? boss : 0, bossL,
    cutouts, density: m.density });
  return component({
    id: `gear-m${module}-${teeth}`, name: `Gear module ${module}, ${teeth} teeth, ${bore} mm bore`, kind: 'gear',
    classes: classesFor(bore), price: cents(4 + pd * 0.14 + mass * 22), mass: round(mass), material: m.id,
    tough: round(20 + mass * 400, 2), shock: 8000,
    say: small ? 'Hardened pinion. Meshes with any gear of the same module at half the sum of their diameters.'
      : `${m.id === 'al7075' ? 'Aluminium, light, and the first thing to strip.' : 'Steel.'} Gears pass every blow straight on to the motor: nothing gives.`,
    shape: { form: 'gear', module, teeth, w, bore, ...(bossL ? { boss: round(boss), bossL: round(bossL) } : {}), cutouts,
      look: m.look },
    spec: { module, teeth, w, bore, pd, od: pd + 2 * module,
      maxNm: round(toothBreakNm({ module, teeth, w, strength: m.uts }), 2),
      holdNm: small ? round(grubHoldNm(bore), 2) : null },
  });
}

const worm = (module, starts, d, w, bore, classes, price, eff) => component({
  id: `worm-m${module}`, name: `Worm module ${module}, ${starts} start${starts > 1 ? 's' : ''}, ${bore} mm bore`,
  kind: 'gear', classes, price, mass: round(disc(d, bore, w, 7.85) * 0.92), material: 'steel-4340', tough: 80, shock: 9000,
  say: `One turn moves the wheel by ${starts} ${starts > 1 ? 'teeth' : 'tooth'}, and the wheel can never turn the worm: an arm on it stays where it is without current. ${Math.round(eff * 100)}% efficient. Runs with a gear of module ${module}.`,
  shape: { form: 'worm', module, starts, d, w, bore }, spec: { type: 'worm', module, starts, teeth: starts, pd: d,
    od: d + 2 * module, w, bore, eff, maxNm: 40 * module ** 3, holdNm: round(grubHoldNm(bore), 2) },
});

const rack = (module, length, w, h, classes, price) => component({
  id: `rack-m${module}`, name: `Rack module ${module}, ${length} mm`, kind: 'extra', classes, price,
  mass: round((length * w * (h - module) * 7.85) / 1e6), material: 'steel-4130', tough: 160, shock: 9000,
  say: 'Straight toothed bar for a drive of type rack: lifts, gates, sliding spikes. The pitch line is at its origin, teeth up.',
  shape: { form: 'rack', module, length, w, h }, spec: { type: 'rack', module, teeth: Math.floor(length / (PI * module)), w,
    length },
});

// ---- slip rings ---------------------------------------------------------------------------------

const slip = (id, name, classes, price, mass, shape, amps, say) => component({
  id, name, kind: 'extra', classes, price, mass, say, material: 'delrin', tough: round(4 + mass * 60, 2), shock: 1500,
  shape: { form: 'slipring', ...shape }, max: { all: amps },
  spec: { type: 'slip ring', d: shape.bore, amps, burst: amps * 2, R: round(0.09 / amps),
    maxRpm: Math.round(400 / shape.d) * 100, passes: true, ways: shape.ways[0].n },
});

const SLIP_RINGS = [
  slip('slipring-signal', 'Slip ring for a servo lead, 3 x 2 A', 'bf', 14, 0.014,
    { d: 16, l: 22, bore: 5, ways: [{ name: '', type: 'signal', n: 3, od: 1.3 }] }, 2,
    'One receiver channel onto a turret or arm that goes round and round. Slide it on the axle: one half stands still, the other turns.'),
  slip('slipring-power', 'Slip ring for power, 2 x 40 A', 'f', 36, 0.09,
    { d: 34, l: 34, bore: 12, ways: [{ name: '', type: 'dc', n: 2, od: 3.4 }] }, 40,
    'Battery voltage into a spinning part, so that controller and motors can live inside a shell.'),
  slip('slipring-phase', 'Slip ring for a motor, 3 x 30 A', 'f', 42, 0.105,
    { d: 36, l: 44, bore: 15, ways: [{ name: '', type: 'phase', n: 3, od: 3 }] }, 30,
    'The three leads of a brushless motor through a turning joint: wheels or a weapon on something that rotates.'),
  slip('slipring-power-150', 'Slip ring for power, 2 x 150 A', 'h', 165, 0.52,
    { d: 66, l: 62, bore: 25, ways: [{ name: '', type: 'dc', n: 2, od: 7 }] }, 150,
    'Silver-graphite brushes on copper rings. For a heavyweight that spins as a whole and still drives.'),
];

export const DRIVETRAIN = [
  ...SHAFTS, ...BEARINGS, ...HUBS.map((h) => hub(h, false)), ...KEYED.map((h) => hub(h, true)), ...CLUTCHES.map(clutch), ...COILED,
  ...COUPLINGS.map(coupling), ...COLLARS, ...CIRCLIPS.map(circlip), drum,
  ...BELTS.map(belt), ...ribbed, ...Object.entries(PULLEYS).flatMap(([pitch, { w, teeth }]) =>
    teeth.map((t) => pulley(pitch, w, t))),
  ...Object.entries(WIDE_PULLEYS).flatMap(([pitch, { w, teeth }]) => teeth.map((t) => pulley(pitch, w, t, true))),
  ...RIBBED.map(ribWheel),
  ...CHAINS.map(chain), ...Object.entries(SPROCKETS).flatMap(([pitch, list]) => list.map((t) => sprocket(pitch, t))),
  ...Object.entries(GEARS).flatMap(([module, { w, teeth }]) => teeth.map((t) => gear(Number(module), w, t))),
  worm(1, 1, 16, 24, 5, 'b', 9, 0.42), worm(1.5, 2, 20, 32, 8, 'bf', 14, 0.58), worm(2, 1, 26, 40, 10, 'f', 22, 0.45),
  worm(3, 2, 42, 64, 20, 'h', 58, 0.6),
  rack(1, 200, 10, 10, 'bf', 9), rack(2, 300, 18, 20, 'f', 21), rack(3, 500, 30, 30, 'h', 48),
  ...SLIP_RINGS,
];
