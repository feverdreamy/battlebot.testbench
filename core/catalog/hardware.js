// Wheels, springs, rams and gas, mounts, and useful odds and ends.
import { DENSITY, coilSpring, pistonN, round, tubeMass } from './formulas.js';
import { MATERIALS } from './materials.js';
import { component } from './build.js';

const { PI, max } = Math;
const cents = (x) => (x < 10 ? round(x, 2) : Math.round(x));
const kg = (mm3, density) => mm3 * density * 1e-6;

// ---- wheels -------------------------------------------------------------------------------------

// Tyres: what they are, how they grip on clean steel, joules per kg before they are off the rim, and how much better they
// hold on to their hub than foam does, which is only glued on: moulded on, or all in one piece.
const TYRES = {
  foam: { name: 'Foam wheel', material: 'rubber', density: 0.27, grip: 1.05, tough: 900, holds: 1,
    look: { tyre: 'foam', tyreColour: '#26282b', core: 'aluminium' }, coreDensity: 2.7,
    say: 'Soft neoprene foam: the best grip in the store and the lightest. Blades eat it in bites, and it keeps rolling with a third of it gone.' },
  solid: { name: 'Solid rubber wheel', material: 'rubber', density: 1.15, grip: 0.85, tough: 1600, holds: 2,
    look: { tyre: 'rubber', tyreColour: '#3b3f46', core: 'nylon', coreColour: '#a9adb3' }, coreDensity: 1.14,
    say: 'Rubber moulded on nylon, from trolleys and carts. Heavy, hard to kill, picks up dust and then slides.' },
  tpu: { name: 'Printed TPU wheel', material: 'tpu', density: 1.21, grip: 0.72, tough: 2600, holds: 2.5,
    look: { tyre: 'tpu', tyreColour: '#3f4750', core: 'tpu', coreColour: '#59626c' }, coreDensity: 0.9,
    say: 'Printed in one piece and nearly impossible to break off. Bends out of the way of a hit. Less grip than rubber.' },
  hard: { name: 'Hard nylon wheel', material: 'nylon66', density: 1.14, grip: 0.3, tough: 2000, holds: 2.5,
    look: { tyre: 'nylon', tyreColour: '#d9d6cc', core: 'nylon', coreColour: '#c9c6bd' }, coreDensity: 1.14,
    say: 'Slides more than it grips. For support wheels, casters and machines that like to be pushed sideways.' },
};

// type, diameter, width, bore, classes, tread blocks, price
const WHEELS = [
  ['foam', 40, 14, 4, 'b', 14, 4], ['foam', 57, 19, 5, 'b', 16, 5], ['foam', 76, 22, 6, 'bf', 16, 8],
  ['foam', 100, 25, 12, 'f', 18, 13], ['foam', 125, 32, 12, 'f', 20, 18],
  ['solid', 50, 20, 6, 'b', 0, 4], ['solid', 75, 25, 12, 'f', 0, 6], ['solid', 100, 32, 12, 'f', 0, 8],
  ['solid', 125, 38, 15, 'fh', 0, 12], ['solid', 200, 50, 20, 'h', 0, 24], ['solid', 250, 75, 25, 'h', 0, 48],
  ['tpu', 55, 18, 5, 'b', 14, 6], ['tpu', 90, 25, 12, 'f', 18, 14], ['tpu', 130, 34, 15, 'fh', 20, 26],
  ['hard', 40, 15, 6, 'bf', 0, 2], ['hard', 100, 30, 15, 'fh', 0, 7],
];

export const hubHolds = (rim, better) => (0.0011 * rim ** 3 + 2) * better;       // N m, on a nylon core
const rimOf = (type, r, bore) => max(bore / 2 + 3, r * ({ foam: 0.52, solid: 0.72, tpu: 0.62, hard: 0.7 }[type]));

function wheel([type, d, w, bore, classes, blocks, price]) {
  const t = TYRES[type];
  const r = d / 2;
  const rim = rimOf(type, r, bore);
  const mass = tubeMass(d, 2 * rim, w, t.density) * (blocks ? 0.97 : 0.95)
    + tubeMass(2 * rim, bore, w * 0.86, t.coreDensity) * (rim > 22 ? 0.6 : 0.85);
  return component({
    id: `wheel-${type}-${d}`, name: `${t.name}, ${d} x ${w} mm`, kind: 'wheel', classes, price, mass: round(mass), say: t.say,
    material: t.material, tough: round(8 + mass * t.tough, 2), shock: 9000,
    shape: { form: 'wheel', r, w, bore, rim: round(rim), blocks, spokes: 5, ...t.look },
    spec: { radius: r, width: w, grip: t.grip, type: 'plain', bore, hubNm: round(hubHolds(rim, t.holds), 2) },
  });
}

const PNEUMATIC = [[200, 50, 20, 21], [260, 85, 20, 27]].map(([d, w, bore, price]) => component({
  id: `wheel-air-${d}`, name: `Air tyre on steel rim, ${d} x ${w} mm`, kind: 'wheel', classes: 'h', price,
  mass: round((d / 260) ** 2.4 * 2.05), material: 'rubber', tough: 260, shock: 9000,
  say: 'Barrow wheel. Springy, good grip, and flat after the first cut. Filled with foam it would weigh twice as much.',
  shape: { form: 'wheel', r: d / 2, w, bore, rim: round(d * 0.26), round: true, blocks: 0, spokes: 5, tyre: 'rubber',
    tyreColour: '#232528', core: 'steel-scale' },
  spec: { radius: d / 2, width: w, grip: 0.95, type: 'plain', bore, hubNm: 260, bar: 2.4 },
}));

const roller = (kind, d, w, bore, classes, price, mass, hand) => component({
  id: kind === 'omni' ? `wheel-omni-${d}` : `wheel-mecanum-${d}-${hand > 0 ? 'a' : 'b'}`,
  name: kind === 'omni' ? `Omni wheel, ${d} x ${w} mm` : `Mecanum wheel, ${d} x ${w} mm, ${hand > 0 ? 'A' : 'B'} hand`,
  kind: 'wheel', classes, price, mass, material: 'al6061', tough: round(8 + mass * 260, 2), shock: 2500,
  say: kind === 'omni'
    ? 'Rolls forwards and slides sideways on its rollers. For three-wheeled machines, or as the easy end of a two-wheeled one.'
    : 'Four of them, A and B hand crosswise, and the robot moves in any direction without turning. Half the push of rubber, and a hit takes rollers off.',
  shape: { form: 'rollerwheel', r: d / 2, w, bore, rollers: 8, angle: kind === 'omni' ? 90 : 45 * hand },
  spec: { radius: d / 2, width: w, grip: kind === 'omni' ? 0.6 : 0.62, type: kind, roller: kind === 'omni' ? 90 : 45 * hand,
  bore, hubNm: round(d * 0.35, 2) },
});

const ROLLERS = [
  roller('omni', 60, 24, 6, 'b', 9, 0.052), roller('omni', 100, 36, 12, 'f', 19, 0.21),
  roller('omni', 200, 50, 20, 'h', 62, 1.1),
  ...[[60, 28, 6, 'b', 8, 0.055], [100, 46, 12, 'f', 21, 0.27],
    [203, 76, 20, 'h', 74, 1.9]].flatMap(([d, w, bore, classes, price, mass]) =>
    [1, -1].map((hand) => roller('mecanum', d, w, bore, classes, price, mass, hand))),
];

// ---- springs ------------------------------------------------------------------------------------

export function springSpec(type, dims, material) {
  const s = coilSpring({ type, ...dims, material });
  if (type === 'torsion') return { type, rate: round(s.rate), maxNm: round(s.maxNm), travelDeg: round((s.travel * 180) / PI),
    J: round(s.J, 2), index: round(s.C, 2), wireM: round(s.wireLength / 1000) };
  return {
    type, rate: round(s.rate), maxN: round(s.maxN), travel: round(s.travel), free: round(s.free), length: round(s.free),
    solid: round(s.solid), J: round(s.J, 2), index: round(s.C, 2), limit: s.limit, wireM: round(s.wireLength / 1000),
  };
}

const COILS = [
  ['spring-push-60', 'compression', { wire: 2, coil: 16, turns: 8, length: 60 }, 'bf', 3,
    'Pushes a hinged wedge down, or brings a small arm back.'],
  ['spring-push-90', 'compression', { wire: 4, coil: 28, turns: 7, length: 90 }, 'f', 6,
    'Suspension for a wheel arm, or the return spring of a flipper.'],
  ['spring-push-120', 'compression', { wire: 7, coil: 42, turns: 6, length: 120 }, 'f', 14,
    'Strong enough to throw things. Cock it with a winch or a slow ram and hold it with a latch.'],
  ['spring-push-200', 'compression', { wire: 12, coil: 75, turns: 6, length: 200 }, 'h', 38,
    'Truck part. Several hundred joules behind a latch.'],
  ['spring-pull-80', 'extension', { wire: 1.8, coil: 13, turns: 20, length: 70 }, 'bf', 3,
    'Pulls a gate shut or a claw closed.'],
  ['spring-pull-140', 'extension', { wire: 3.5, coil: 25, turns: 18, length: 135 }, 'f', 7,
    'Garage-door spring in small. Two of them make a decent snapping jaw.'],
  ['spring-pull-240', 'extension', { wire: 6.5, coil: 46, turns: 18, length: 240 }, 'h', 19,
    'For arms that weigh what a feather weighs.'],
  ['spring-twist-3', 'torsion', { wire: 3, coil: 22, turns: 5 }, 'bf', 3, 'Sits round a hinge pin and turns the hinge.'],
  ['spring-twist-6', 'torsion', { wire: 6, coil: 40, turns: 5 }, 'f', 9,
    'Stiff hinge spring. Wound a third of a turn it slams a jaw shut.'],
].map(([id, type, dims, classes, price, say]) => {
  const s = coilSpring({ type, ...dims, material: MATERIALS['spring-steel'] });
  const names = { compression: 'Push spring', extension: 'Pull spring', torsion: 'Hinge spring' };
  return component({
    id, name: `${names[type]}, ${dims.wire} mm wire, ${dims.coil} mm coil`, kind: 'spring', classes, price,
    mass: round(s.mass), say, material: 'spring-steel', tough: round(30 + s.mass * 500, 2), shock: 20000,
    shape: { form: 'spring', type, ...dims }, spec: springSpec(type, dims, MATERIALS['spring-steel']),
  });
});

const elastic = (id, name, classes, price, mass, d, length, rate, travel, say) => component({
  id, name, kind: 'spring', classes, price, mass, say, material: 'rubber', tough: 40, shock: 20000,
  shape: { form: 'cord', d, length },
  spec: { type: 'extension', rate, travel, maxN: round(rate * travel), free: length, length,
    J: round((rate * travel * travel) / 2000, 2) },
});

const SPRINGS = [
  ...COILS,
  elastic('bungee-100', 'Bungee cord with hooks, 6 mm, 100 mm', 'bf', 2, 0.012, 6, 100, 0.55, 100,
    'Rubber stores more energy per gram than steel and gives it back slower. Holds wheels, flaps and people\'s nerves together.'),
  elastic('bungee-200', 'Bungee cord with hooks, 10 mm, 200 mm', 'f', 4, 0.046, 10, 200, 0.8, 200,
    'Stretches to twice its length. Loose at the first cut.'),
  component({ id: 'shock-120', name: 'Coil-over shock absorber, 120 mm', kind: 'spring', classes: 'f', price: 9, mass: 0.098,
    material: 'al6061', tough: 60, shock: 9000,
    say: 'From a large model car. Spring and oil damper in one, for a wheel that follows a bent floor.',
    shape: { form: 'strut', d: 14, rod: 6, closed: 120, pin: 5, coil: { wire: 2.6, d: 26, turns: 7 } },
    spec: { type: 'compression', rate: 6.5, travel: 34, maxN: 220, free: 120, length: 120, damping: 180, J: 3.8 } }),
  component({ id: 'gas-strut-180', name: 'Gas strut, 180 mm, 200 N', kind: 'spring', classes: 'fh', price: 12, mass: 0.19,
    material: 'steel-mild', tough: 80, shock: 5000,
    say: 'Pushes with nearly the same 200 N over its whole stroke. Carries the weight of an arm so that the motor need not.',
    shape: { form: 'strut', d: 18, rod: 8, closed: 180, pin: 8 },
    spec: { type: 'compression', rate: 0.7, travel: 355, stroke: 70, maxN: 249, free: 465, length: 180, damping: 900,
    J: 16 } }),
];

// ---- rams ---------------------------------------------------------------------------------------

/** Mass of a tie-rod cylinder. */
export function ramMass({ bore, stroke, rod, wall, closed, pin }, tubeDensity = 2.7) {
  const od = bore + 2 * wall;
  const capL = max(8, od * 0.28);
  const barrel = tubeMass(od, bore, stroke + bore * 0.35, tubeDensity);
  const caps = kg(2 * (od * 1.1) ** 2 * capL * 0.85, 2.7);
  const rodKg = tubeMass(rod, 0, stroke + 2 * capL + pin * 2, DENSITY.steel);
  const piston = tubeMass(bore, rod, bore * 0.3, 2.7);
  const clevis = kg(pin ** 2 * 2.2 * 1.9 * max(5, pin * 1.2) * 1.6, DENSITY.steel);
  return barrel + caps + rodKg + piston + clevis + (closed > 300 ? 0.2 : 0);
}

export const ramClosed = (bore, stroke, pin) => Math.round(stroke + 1.6 * bore + 2.2 * pin + 34);

// bore, stroke, rod, wall, pin, bar, classes, price, say
const AIR_RAMS = [
  [16, 40, 6, 1.6, 5, 10, 'b', 14, 'Opens a claw or tips a beetle over. Empties a CO2 cartridge in about fifteen shots.'],
  [25, 60, 10, 2.2, 6, 10, 'bf', 21, 'Gripper or light flipper. About 490 N at 10 bar.'],
  [32, 80, 12, 2.5, 8, 10, 'f', 29, 'Feather lifter that is faster than any motor.'],
  [40, 100, 16, 2.8, 10, 10, 'f', 41,
    'The classic feather flipper: 1.26 kN over 100 mm is 125 J a shot, less whatever the valve is too slow for.'],
  [40, 80, 16, 4, 12, 25, 'f', 96, 'Thick wall, for 25 bar. Throws a feather over the wall and shakes its own frame loose.'],
  [63, 150, 20, 3.5, 16, 10, 'h', 88, 'Industrial cylinder, 3 kN. Cheap and slow to fill.'],
  [63, 160, 25, 7, 20, 55, 'h', 340, 'Made for full-pressure CO2: 17 kN. Needs a burst valve and a tank close by.'],
];

const airRam = ([bore, stroke, rod, wall, pin, bar, classes, price, say]) => {
  const closed = ramClosed(bore, stroke, pin);
  const shape = { bore, stroke, rod, wall, closed, pin };
  const mass = ramMass(shape);
  return component({
    id: `ram-${bore}-${stroke}${bar > 10 ? `-${bar}bar` : ''}`,
    name: `Pneumatic ram, ${bore} mm bore, ${stroke} mm stroke, ${bar} bar`, kind: 'ram', classes, price, mass: round(mass),
    say, material: 'al6061', tough: round(40 + mass * 350, 2), shock: 6000,
    shape: { form: 'ram', ...shape, ...(bar > 10 ? { colour: '#8f959c' } : {}) }, max: { gas: null },
    spec: { kind: 'pneumatic', bore, stroke, rod, bar, N: round(pistonN(bore, bar)), closed,
      J: round((pistonN(bore, bar) * stroke) / 1000), litres: round((PI / 4) * bore * bore * stroke * 1e-6),
      freeLitres: round((PI / 4) * bore * bore * stroke * 1e-6 * (bar + 1)), breakN: round(3.2 * pistonN(bore, bar)) },
  });
};

// bore of the housing, stroke, rod, wall, pin, motor {d, l}, N, mm/s, volts, stall A
const SCREW_RAMS = [
  ['ram-el-50', 14, 50, 7, 1.6, 4, { d: 16, l: 28 }, 90, 55, 12, 3, 'b', 32, 0.062,
    'Beetle lifter without gas. Goes where it is told and stays there without current.'],
  ['ram-el-100', 20, 100, 10, 2.5, 8, { d: 36, l: 57 }, 700, 48, 18, 14, 'f', 58, 0.72,
    'Drill motor on a screw. Lifts a feather in two seconds, at any point of its stroke.'],
  ['ram-el-100-slow', 22, 100, 11, 2.5, 8, { d: 30, l: 50 }, 1900, 12, 12, 7, 'f', 44, 0.95,
    'Actuator from an adjustable bed. Two kilonewton at a snail\'s pace: for crushers, not for lifters.'],
  ['ram-el-200', 34, 200, 20, 4, 16, { d: 63, l: 95 }, 7500, 55, 36, 40, 'h', 360, 4.6,
    'Ball screw. Lifts a heavyweight, or closes a claw on one.'],
];

const screwRam = ([id, bore, stroke, rod, wall, pin, motor, N, speed, volts, maxA, classes, price, mass, say]) => {
  const closed = Math.round(stroke + 1.2 * bore + 2.2 * pin + 46);
  return component({
    id, name: `Electric ram, ${stroke} mm stroke, ${N} N`, kind: 'ram', classes, price, mass, say, material: 'al6061',
    tough: round(40 + mass * 200, 2), shock: 3500,
    shape: { form: 'ram', bore, stroke, rod, wall, closed, pin, electric: true, round: true, motor }, max: { leads: maxA },
    spec: { kind: 'electric', bore, stroke, rod, N, speed, volts, maxA, closed, R: round(volts / maxA),
      heatJ: round(maxA * volts * 14, 2), breakN: round(N * 4), J: null },
  });
};

// ---- tanks, regulators, valves ------------------------------------------------------------------

const tank = (id, name, classes, price, mass, [litres, bar], shape, gas, say, more = {}) => component({
  id, name, kind: 'tank', classes, price, mass, say, material: shape.look === 'carbon' ? 'cfrp'
    : shape.look === 'polycarbonate' ? 'petg' : 'al6061', tough: round(20 + mass * 160, 2), shock: 8000,
  shape: { form: 'tank', ...shape }, spec: { litres, bar, gas,
    freeLitres: round(more.grams ? more.grams * 0.54 : litres * bar), maxBar: round(bar * 1.6), ...more },
});

const TANKS = [
  tank('tank-co2-16g', 'CO2 cartridge, 16 g, with piercer', 'b', 5, 0.098, [0.021, 57], { d: 22, length: 82, neck: 7 }, 'co2',
    'About nine litres of gas. Cold after a few quick shots, and then weaker.', { grams: 16 }),
  tank('tank-co2-90g', 'CO2 bottle, 90 g', 'bf', 16, 0.33, [0.13, 57], { d: 40, length: 138, neck: 9, colour: '#5b2a86' },
    'co2', 'More shots per kilo than compressed air, at 57 bar by itself. Liquid in the outlet freezes valves: mount it neck up.',
    { grams: 90 }),
  tank('tank-co2-570g', 'CO2 bottle, 570 g', 'h', 38, 1.75, [0.84, 57], { d: 82, length: 215, neck: 13, colour: '#5b2a86' },
    'co2', 'Gas for a heavyweight flipper, thirty shots or so.', { grams: 570 }),
  tank('tank-air-0.2', 'Air bottle, aluminium, 0.21 l, 200 bar', 'f', 34, 0.55, [0.21, 200], { d: 51, length: 158, neck: 11 },
    'air', 'Paintball bottle. 42 litres: two dozen shots of a 40 x 100 ram at full strength.'),
  tank('tank-air-0.8', 'Air bottle, aluminium, 0.79 l, 200 bar', 'fh', 52, 1.32, [0.79, 200],
    { d: 82, length: 232, neck: 13 }, 'air',
    'Big paintball bottle, a tenth of a feather. More shots than a fight has time for.'),
  tank('tank-air-0.7-cf', 'Air bottle, carbon wrapped, 0.74 l, 300 bar', 'f', 128, 0.92, [0.74, 300],
    { d: 86, length: 206, neck: 13, look: 'carbon' }, 'air',
    'Forty percent more air than the aluminium one, and lighter. One deep nick and you must not fill it again.'),
  tank('tank-air-3-cf', 'Air bottle, carbon wrapped, 3 l, 300 bar', 'h', 390, 2.6, [3, 300],
    { d: 116, length: 370, neck: 18, look: 'carbon' }, 'air', 'Firefighter\'s bottle. 900 litres.'),
  tank('tank-buffer-0.25', 'Buffer tank, 0.25 l, 16 bar', 'bf', 13, 0.11, [0.25, 10], { d: 46, length: 178, neck: 8 }, 'air',
    'Sits between regulator and valve and has the gas ready. Without one a big ram starves.'),
  tank('tank-buffer-2', 'Buffer tank, 2 l, 16 bar', 'h', 36, 0.85, [2, 10], { d: 100, length: 285, neck: 13 }, 'air',
    'The same for rams of 63 mm.'),
  tank('tank-soda', 'Soda bottle, 0.5 l, 8 bar', 'bf', 1, 0.034, [0.5, 8],
    { d: 64, length: 205, neck: 11, look: 'polycarbonate', colour: '#6fa56b' }, 'air',
    'Thirty-four grams, holds 8 bar for years, and turns into confetti at the first cut. Pump it up before the match, no regulator needed.'),
];

const gasblock = (id, name, kind, classes, price, mass, shape, spec, say) => component({
  id, name, kind, classes, price, mass, say, material: 'al6061', tough: round(15 + mass * 250, 2), shock: 3500,
  shape: { form: 'gasblock', ...shape }, max: { signal: 0.5 }, spec,
});

const GAS = [
  gasblock('reg-air-10', 'Regulator, 300 bar in, 10 bar out', 'regulator', 'bf', 46, 0.12,
    { l: 44, w: 28, h: 26, bonnet: 28 }, { type: 'regulator', maxIn: 300, out: 10, lpm: 900 },
    'Between an air bottle and anything made for shop air. Fills a 40 x 100 ram in a tenth of a second: put a buffer behind it.'),
  gasblock('reg-co2-10', 'Regulator, 80 bar in, 10 bar out', 'regulator', 'bf', 22, 0.085,
    { l: 38, w: 24, h: 22, bonnet: 24, colour: '#5b2a86' }, { type: 'regulator', maxIn: 80, out: 10, lpm: 600 },
    'For CO2. Breaks when an air bottle is screwed to it.'),
  gasblock('reg-air-25', 'Regulator, 300 bar in, 25 bar out', 'regulator', 'f', 84, 0.19,
    { l: 50, w: 32, h: 30, bonnet: 34, colour: '#7a1f1b' }, { type: 'regulator', maxIn: 300, out: 25, lpm: 2600 },
    'For the 25 bar ram. An ordinary ram behind it bursts.'),
  gasblock('reg-hp-55', 'Regulator, 300 bar in, 55 bar out', 'regulator', 'h', 210, 0.62,
    { l: 74, w: 46, h: 44, bonnet: 48, colour: '#7a1f1b' }, { type: 'regulator', maxIn: 300, out: 55, lpm: 14000 },
    'Wide open inside. Heavyweight flippers on air.'),
  gasblock('valve-small', 'Electric valve, 3-way, 2.5 mm', 'valve', 'bf', 16, 0.052,
    { l: 34, w: 16, h: 14, bonnet: 24, coil: true }, { type: 'valve 3/2', ways: 3, orifice: 2.5, lpm: 260, maxBar: 12, ms: 12,
    volts: 5 }, 'Fills a 25 mm ram in a fifth of a second. A lifter with it, not a flipper.'),
  gasblock('valve-fast', 'Electric valve, 3-way, 8 mm, fast', 'valve', 'f', 48, 0.19,
    { l: 52, w: 26, h: 22, bonnet: 34, coil: true }, { type: 'valve 3/2', ways: 3, orifice: 8, lpm: 2700, maxBar: 25, ms: 9,
    volts: 5 }, 'Opens wide in 9 ms. This and a buffer make the difference between lifting and throwing.'),
  gasblock('valve-burst', 'Piloted burst valve, 20 mm', 'valve', 'h', 260, 1.1,
    { l: 96, w: 58, h: 52, bonnet: 60, coil: true }, { type: 'valve 3/2', ways: 3, orifice: 20, lpm: 26000, maxBar: 60,
    ms: 14, volts: 5 }, 'A hole as wide as a thumb. Empties a buffer tank into a ram before the opponent notices.'),
];

// ---- mounts -------------------------------------------------------------------------------------

const mount = (id, name, classes, price, mass, material, shape, spec, say) => component({
  id, name, kind: 'mount', classes, price, mass, say, material, tough: round(10 + mass * 900, 2), shock: 9000, shape, spec,
});

const CLAMPS = [[22, 12, 16, 3, 2.5, 'b', 5], [28, 14, 19, 3.5, 3, 'bf', 6], [36, 16, 24, 4, 3, 'f', 8],
  [42, 18, 28, 5, 4, 'f', 10], [50, 18, 33, 5, 4, 'f', 12],
  [76, 30, 50, 8, 6, 'h', 24]].map(([d, w, foot, wall, bolt, classes, price]) => {
  const R = d / 2 + wall;
  const area = (PI / 2) * (R * R - (d / 2) ** 2) + 2 * R * foot - (PI / 2) * (d / 2) ** 2 + 6 * bolt * max(4, wall * 1.1);
  return mount(`mount-clamp-${d}`, `Motor clamp, ${d} mm`, classes, price, round(kg(area * w * 0.96, 2.7)), 'al6061',
    { form: 'clampmount', d, w, foot, wall, bolt }, { holds: d, foot, bolt: `M${bolt}`, holdN: round(900 * bolt ** 1.5, 2) },
    `Grips a motor or gearbox ${d} mm across, with its axis ${foot} mm above the plate. Use two for anything that gets hit.`);
});

const PILLOWS = [[8, 22, 9, 16, 44, 15, 4, 'f', 7, '608'], [10, 26, 10, 19, 52, 18, 5, 'f', 8, '6000'],
  [15, 28, 12, 21, 58, 20, 5, 'f', 10, '6902'], [20, 42, 16, 30, 86, 29, 8, 'fh', 17, '6004'],
  [25, 52, 20, 37, 104, 36, 10, 'h', 24, '6205']].map(([shaft, d, w, foot, wide, h, bolt, classes, price, fits]) => mount(
  `mount-bearing-${shaft}`, `Bearing block for ${fits} (${shaft} mm shaft)`, classes, price,
  round(kg((wide * (foot + h) * 0.72 - (PI / 4) * d * d) * w, 2.81)), 'al7075',
  { form: 'pillow', d, w, foot, wide, h, bolt },
  { seat: d, foot, bolt: `M${bolt}`, bearing: `bearing-${fits}` },
  `Bolts down and holds a bearing ${fits}, axis ${foot} mm above the plate. For when your own side plate has no room for a bearing.`));

const MOUNTS = [
  ...CLAMPS, ...PILLOWS,
  mount('mount-shock-m4', 'Rubber mount M4, 12 mm', 'bf', 1, 0.004, 'rubber',
    { form: 'standoff', d: 12, h: 10, bolt: 4, stud: 9 }, { rate: 40, holdN: 160, bolt: 'M4' },
    'Between the frame and anything with solder in it. Four under a controller halve the shock and more.'),
  mount('mount-shock-m6', 'Rubber mount M6, 20 mm', 'fh', 2, 0.018, 'rubber',
    { form: 'standoff', d: 20, h: 18, bolt: 6, stud: 14 }, { rate: 95, holdN: 480, bolt: 'M6' },
    'For batteries and top plates.'),
  mount('mount-post-m3', 'Hexagonal spacer M3, 20 mm', 'bf', 0.5, 0.003, 'al6061',
    { form: 'standoff', d: 6.4, h: 20, bolt: 3, stud: 6, solid: true }, { bolt: 'M3', holdN: 1500 },
    'Holds two plates 20 mm apart.'),
  mount('mount-post-m6', 'Hexagonal spacer M6, 40 mm', 'fh', 2, 0.025, 'al7075',
    { form: 'standoff', d: 14, h: 40, bolt: 6, stud: 12, solid: true }, { bolt: 'M6', holdN: 9000 },
    'Holds two plates 40 mm apart. Cut from bar it comes in any length you like.'),
  mount('mount-angle-20', 'Angle bracket, 20 x 20 x 20 mm', 'b', 1, 0.0048, 'al6061',
    { form: 'bracket', a: 20, b: 20, w: 20, t: 2.4, bolt: 3, n: 1 }, { bolt: 'M3' }, 'Joins two plates at a corner.'),
  mount('mount-angle-30', 'Angle bracket, 30 x 30 x 40 mm', 'f', 2, 0.024, 'al6061',
    { form: 'bracket', a: 30, b: 30, w: 40, t: 4, bolt: 5, n: 2 }, { bolt: 'M5' },
    'Joins two plates at a corner. Bends before the bolts go.'),
  mount('mount-angle-60', 'Steel angle bracket, 60 x 60 x 80 mm', 'h', 6, 0.55, 'steel-mild',
    { form: 'bracket', a: 60, b: 60, w: 80, t: 8, bolt: 10, n: 2, look: 'steel-scale' }, { bolt: 'M10' },
    'Can be welded to a steel frame as well as bolted.'),
  mount('tray-small', 'Battery tray with straps, 72 x 36 x 30 mm', 'b', 4, 0.024, 'tpu',
    { form: 'tray', l: 72, w: 36, h: 30, t: 2 }, { fits: [72, 36, 30] },
    'Printed in TPU. Keeps a beetle pack from being shaken against bolt heads.'),
  mount('tray-medium', 'Battery tray with straps, 110 x 38 x 46 mm', 'f', 6, 0.075, 'tpu',
    { form: 'tray', l: 110, w: 38, h: 46, t: 3 }, { fits: [110, 38, 46] },
    'For a 6S 2200. Two straps and 3 mm of TPU between the cells and the world.'),
  mount('tray-large', 'Battery tray with straps, 172 x 68 x 92 mm', 'h', 17, 0.34, 'tpu',
    { form: 'tray', l: 172, w: 68, h: 92, t: 5 }, { fits: [172, 68, 92] }, 'For a 12S 5000 or 8000.'),
  mount('hinge-50', 'Steel hinge, 50 mm', 'bf', 3, 0.036, 'steel-mild', { form: 'hinge', l: 50, wing: 20, t: 2, pin: 4 },
    { bolt: 'M4', pinD: 4 }, 'For wedgelets and flaps. Both halves are one item: split a flap at it by putting your own pin through two parts if it has to swing.'),
  mount('hinge-100', 'Steel hinge, 100 mm, heavy', 'fh', 9, 0.33, 'steel-mild',
    { form: 'hinge', l: 100, wing: 36, t: 4, pin: 8 }, { bolt: 'M6', pinD: 8 }, 'Weld-on gate hinge.'),
  ...[[5, 17, 8, 5, 32, 'bf', 3, 0.017], [8, 24, 12, 8, 42, 'f', 5, 0.045],
    [12, 34, 16, 12, 60, 'h', 9, 0.13]].map(([d, od, w, shank, length, classes, price, mass]) =>
    mount(`rodend-${d}`, `Rod end, M${shank}`, classes, price, mass, 'steel-4130',
    { form: 'rodend', d, od, w, shank, length }, { bore: d, thread: `M${shank}`, staticN: round(75 * d * d, 2) },
    'Ball joint on a thread. Two of them and a threaded rod make a push rod for steering, legs and four-bars.')),
];

// ---- odds and ends ------------------------------------------------------------------------------

const extra = (id, name, classes, price, mass, material, shape, spec, say, more = {}) => component({
  id, name, kind: 'extra', classes, price, mass, say, material, tough: round(6 + mass * 700, 2), shock: 9000, shape, spec,
  ...more,
});

const threaded = [[4, 'bf', 200], [6, 'f', 300], [8, 'f', 300],
  [12, 'h', 500]].map(([d, classes, length]) => extra(`rod-m${d}`, `Threaded rod M${d}`, classes,
  cents((length / 1000) * (2 + d * 0.6)), round(tubeMass(d * 0.92, 0, length, 7.85)), 'steel-mild',
  { form: 'shaft', kind: 'thread', d, length }, { type: 'rod', d, stock: true,
    kgPerM: round(tubeMass(d * 0.92, 0, 1000, 7.85)), thread: `M${d}`, maxCut: length },
    'Tie rods through a sandwich of plates, or push rods with a rod end on each side. Never a weapon axle: the thread is a row of notches.'));

const MAGNETS = [
  extra('magnet-20', 'Cup magnet, 20 mm', 'b', 2, 0.013, 'magnet', { form: 'cupmagnet', d: 20, h: 6, hole: 4 },
    { type: 'magnet', pullN: 42, gapMm: 1 },
    '42 N on to the steel floor at 1 mm, 90 N when it touches. More push for the wheels without more weight on the scales.'),
  extra('magnet-32', 'Cup magnet, 32 mm', 'bf', 4, 0.042, 'magnet', { form: 'cupmagnet', d: 32, h: 8, hole: 5.5 },
    { type: 'magnet', pullN: 125, gapMm: 1 },
    'As much downforce as a beetle weighs nine times over. Pull falls to a third at 3 mm above the floor.'),
  extra('magnet-48', 'Cup magnet, 48 mm', 'fh', 9, 0.128, 'magnet', { form: 'cupmagnet', d: 48, h: 11.5, hole: 8.5 },
    { type: 'magnet', pullN: 340, gapMm: 1 },
    'Two of them press a feather down with five times its weight. The motors have to be able to use it.'),
];

const EXTRAS = [
  ...threaded, ...MAGNETS,
  ...[[10, 10, 3.2, 'b', 3], [20, 16, 5.3, 'bf', 14], [30, 30, 8.4, 'fh', 58]].map(([d, h, hole, classes, price]) => {
    const mass = round(tubeMass(d, hole, h, 17.6));
    return extra(`slug-${d}`, `Tungsten slug, ${Math.round(mass * 1000)} g`, classes, price, mass, 'tungsten',
      { form: 'slug', d, h, hole }, { type: 'weight', balance: true },
      'Twice as heavy as steel for its size. Balances a rotor, or puts mass at the tip where it stores the most energy.');
  }),
  ...[[8, 26, 'b', 2], [16, 60, 'f', 7], [30, 110, 'h', 22]].map(([d, h, classes, price]) =>
    extra(`spike-${h}`, `Tool steel spike, ${h} mm`, classes, price,
    round(tubeMass(d, 0, h * 0.25, 7.83) + kg((PI / 12) * d * d * h * 0.8, 7.83)), 's7',
    { form: 'slug', d, h, hole: 0, cone: true, look: 'steel-ground' }, { type: 'spike', thread: `M${Math.round(d / 2)}` },
    'All the push of the robot on one point. Threaded at the back.')),
  ...[[3, 14, 10, 8, 'bf', 3], [6, 24, 21, 8, 'f', 8], [10, 38, 34, 8, 'h',
    24]].map(([wire, inner, wide, links, classes, price]) =>
    extra(`chain-links-${wire}`, `Steel chain, ${wire} mm, ${links} links`, classes, price,
    round(links * tubeMass(wire, 0, (inner - wide) * 2 + PI * wide + wire, 7.85)), 'steel-4130',
    { form: 'linkchain', wire, inner, wide, links }, { type: 'rope', maxN: round(2 * (PI / 4) * wire * wire * 420, 2),
    length: Math.round(links * inner) },
    'For flails, tethers and tangling. Eight links to a piece.')),
  extra('latch-small', 'Release latch, 5 V', 'bf', 16, 0.048, 'steel-4130', { form: 'latch', l: 34, w: 16, h: 22, pin: 5 },
    { type: 'latch', holdN: 600, ms: 25, pinD: 5, volts: 5 },
    'Holds a 5 mm pin against 600 N until a receiver channel tells it to let go.', { shock: 700, max: { signal: 1.5 } }),
  extra('latch-heavy', 'Release latch, heavy', 'fh', 58, 0.24, 'steel-4340', { form: 'latch', l: 58, w: 27, h: 38, pin: 10 },
    { type: 'latch', holdN: 5200, ms: 35, pinD: 10, volts: 5 },
    'For springs that would take a finger. Two-stage hook, so a small coil releases half a tonne. Hard knocks can fire it.',
    { shock: 900, max: { signal: 2 } }),
  extra('caster-16', 'Ball caster, 16 mm', 'b', 3, 0.024, 'steel-mild', { form: 'caster', d: 16, plate: 26 },
    { type: 'caster', grip: 0.12, radius: 8 },
    'Steel ball in a cup: a third point on the floor that goes wherever the wheels go.'),
  extra('caster-25', 'Ball caster, 25 mm', 'f', 5, 0.098, 'steel-mild', { form: 'caster', d: 25.4, plate: 42 },
    { type: 'caster', grip: 0.12, radius: 12.7 }, 'The same for a two-wheeled feather.'),
  extra('googly-eyes', 'Googly eyes, 30 mm, a pair', 'all', 1, 0.008, 'pc', { form: 'googly', d: 30 }, { type: 'decoration' },
    'No function. Opponents have been known to hesitate.', { tough: 0.5 }),
  extra('googly-eyes-large', 'Googly eyes, 60 mm, a pair', 'fh', 2, 0.034, 'pc', { form: 'googly', d: 60 },
    { type: 'decoration' }, 'No function, twice.', { tough: 1 }),
  extra('flag', 'Flag on a carbon pole', 'all', 2, 0.006, 'cfrp', { form: 'flag', h: 120, w: 50 }, { type: 'decoration' },
    'Shows which way up you are.', { tough: 1 }),
];

export const HARDWARE = [
  ...WHEELS.map(wheel), ...PNEUMATIC, ...ROLLERS, ...SPRINGS, ...AIR_RAMS.map(airRam), ...SCREW_RAMS.map(screwRam), ...TANKS,
  ...GAS, ...MOUNTS, ...EXTRAS,
];
