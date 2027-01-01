/*
 * The stock of the yard: what three donor vehicles are made of, and what is bought new for machines of 600 to 2,500 kg.
 *
 *   YARD    rows for sale, each an ordinary entry of COMPONENTS with more:
 *           yard: true · suits: [kg, kg] · wear 0…1 (one fixed number, the same for everybody; it is in the figures already)
 *           mounts [{ id, type, key, at, dir }]   faces that go together when their keys are the same (core/adapters.js)
 *           hold [{ kind, at, along, r }]         where the steel hands take it; every part over 200 kg has one
 *           off { minutes, tools, first: [ids] }  taking it off its donor: what has to be gone before
 *           bends { material, t }                 only with this a bought part bends
 *           does                                  words for what it does in a fight: agents search by these
 *           closed: 'why'                         not sold, because the physics behind it is not there yet (NEEDS, WORKS)
 *           hollow: 'why'                         weighs less than its solid: the mass is that of the real thing
 *   SCRAP   what stays on a donor when everything has been taken off. Never for sale
 *
 * Masses, sizes and figures: r3/big-parts.md 3.4, estimates checked against the volume of each shape (test/yardstock.mjs).
 * SHELVES, SHEETS, WORDS, HIDE and yardLines are how core/catalog/shop.js shows them.
 */
import { FORMS } from './forms/index.js';
import * as car from './forms/yard-car.js';
import * as lift from './forms/yard-lift.js';
import * as digger from './forms/yard-digger.js';
import * as fresh from './forms/yard-new.js';
import * as body from './forms/yard-body.js';
import { component } from './build.js';
import { COILED_YARD } from './clutches.js';

for (const file of [car, lift, digger, fresh, body]) for (const [id, form] of Object.entries(file)) {
  if (typeof form?.build !== 'function') continue;
  if (FORMS[id] && FORMS[id] !== form) throw new Error(`Two shapes are called ${id}.`);
  FORMS[id] = form;
}

const { PI } = Math;
const tidy = (x, n = 3) => Number(x.toPrecision(n));
const S355 = 'steel-s355';

// What has to work before a row may be sold, and whether it does. A row that needs nothing special names nothing.
export const WORKS = { engine: true, clutch: true, gearbox: true, brake: true, tyre: true, spring: true, track: true, oil: true, slew: true, highvolt: true, bends: true };
const NOT_YET = {
  engine: 'Engines do not run yet.', clutch: 'Clutches do not grip yet.', gearbox: 'Gearboxes do not turn anything yet.', brake: 'Brakes do not hold yet.',
  tyre: 'Tyres with air in them do not roll yet.', spring: 'Car springs do not carry yet.', track: 'Tracks do not run yet.', oil: 'There is no oil pressure yet.',
  slew: 'Nothing turns on this ring yet.', highvolt: 'Nothing switches 350 V yet.', bends: 'Sheet does not fold yet.',
};

// ---- what wear does (big-parts.md 3.2) ----------------------------------------------------------------------------------------
// Engines, clutches, pumps, rams and oil motors take spec.wear 0…1 themselves, step by step (sim/engine.js, sim/fluids.js).
// Everything else is worn here, once, in the figures that agents read.
const WORN = {
  battery: (s, w) => ({ ...s, R: tidy(s.R * (1 + 2 * w)), Ah: tidy(s.Ah * (1 - 0.35 * w)), Wh: tidy(s.Wh * (1 - 0.35 * w)) }),
  wheel: (s, w) => ({ ...s, grip: tidy(s.grip * (1 - 0.15 * w)) }),
  gearbox: (s, w) => ({ ...s, eff: tidy(1 - (1 - s.eff) * (1 + w)) }),
  hub: (s, w) => ({ ...s, ...(s.brakeNm ? { brakeNm: tidy(s.brakeNm * (1 - 0.3 * w)) } : {}) }),
  panel: (s, w) => ({ ...s, sheet: tidy(Math.max(0.2, s.sheet - 0.7 * w)) }),
};

function row({ needs = [], wear = 0, price, does, note, ...def }) {
  const group = def.spec?.group ?? def.kind;
  const spec = { ...(wear && WORN[group] ? WORN[group](def.spec, wear) : def.spec), ...(wear ? { wear } : {}) };
  const entry = component({ material: S355, tough: Math.round(180 * def.mass), shock: 4000, classes: ['heavy'], ...def, spec: { ...spec, ...(def.medium ? { medium: def.medium } : {}) }, price: Math.max(1, Math.round(price * (1 - 0.75 * wear))) });
  const form = FORMS[def.shape.form];
  const missing = needs.find((n) => !WORKS[n]);
  return { ...entry, yard: true, suits: def.suits ?? [350, 3000], wear, does: does ?? '', needs, mounts: form.mounts?.(def.shape) ?? [], hold: form.hold?.(def.shape) ?? [], ...(missing ? { closed: NOT_YET[missing] } : {}) };
}

// ---- motors on 48 V ----------------------------------------------------------------------------------------------------------------

function dcMotor({ kv, R, I0, volts, kg, d, l, rotor, maxA, contA, shaft, ratio = 1, eff = 1, breakNm }) {
  const kt = 9.549 / kv;
  const heatJ = Math.round(kg * 10500);
  const maxRpm = 1.7 * kv * volts;
  const stalled = kt * (volts / R) * ratio * eff;
  return { type: 'brushed', kv, R, I0, maxA, contA, ratio, eff, rpmV: tidy(kv / ratio), volts, stallNm: tidy(kt * maxA * ratio * eff), ...(ratio > 1 ? { peakNm: tidy(Math.min(stalled, breakNm)), breakNm } : {}),
    inertia: tidy(rotor * ratio ** 2), heatJ, coolW: Math.round((PI * d * l * 1e-6 + (PI / 4) * d * d * 1e-6) * 1900 + 160), maxRpm: Math.round(maxRpm / ratio), shaft, sideN: Math.round(9 * shaft ** 2) };
}

const LIFT_CAN = { kv: 62, R: 0.0062, I0: 14, volts: 48, d: 230, l: 330, rotor: 0.055, contA: 190 };
const HATCH = '#9c3b2e';
export const COLOURS = { hatchback: HATCH, forklift: '#c8641c', 'digger-small': '#d9a019' };

const pack = (o) => ({ cells: 1, parallel: 1, ...o, Wh: tidy(o.volts * o.Ah), burns: o.burns ?? false });

const HATCHBACK = [
  { id: 'eng-petrol-1200', name: 'Petrol engine, four cylinders, 1.2 litres', kind: 'engine', price: 350, mass: 92, wear: 0.4, needs: ['engine'], does: 'power engine torque petrol spin drive run without battery',
    say: 'Forty kilowatts from a small car. Turns a gearbox or a pump, stalls below idle, and stops without petrol, cooling water or its exhaust.',
    hollow: 'a casting with bores, water jacket and an empty crankcase', tough: 9000, shock: 900,
    spec: { group: 'engine', curve: [[800, 55], [1500, 82], [2500, 101], [3500, 110], [4500, 105], [5600, 94], [6200, 78]], idle: 850, inertia: 0.13, fuel: 'petrol', waterKW: 30, litres: 1.2, maxRpm: 6400 },
    shape: { form: 'engine', bore: 72, pitch: 80, n: 4, stroke: 80, bell: 160 }, off: { minutes: 95, tools: ['hoist', 'spanner'], first: ['bonnet', 'radiator', 'clutch', 'exhaust'] } },
  { id: 'clutch-215', name: 'Car clutch with its flywheel, 215 mm', kind: 'clutch', price: 60, mass: 9, wear: 0.4, needs: ['clutch'], does: 'couple uncouple engine gearbox slip protect',
    say: 'Between engine and gearbox. Slips before anything breaks, and burns when it slips for long.', spec: { group: 'clutch', Nm: 220, kg: 5.2, inertia: 0.09 },
    shape: { form: 'clutch', d: 233, w: 70 }, off: { minutes: 20, tools: ['spanner'], first: ['box'] } },
  { id: 'box-hatch', name: 'Car gearbox with differential, five gears and reverse', kind: 'gearbox', price: 160, mass: 34, wear: 0.35, needs: ['gearbox'], does: 'gearbox slow down torque drive both wheels differential turn corner reverse',
    say: 'Makes 15 times the torque of the engine in first gear, and shares it between two wheels: hold one and the other gets it.', hollow: 'an aluminium case with gears and 2 l of oil in it, drawn full', material: 'al6061', tough: 3400,
    spec: { group: 'gearbox', ratios: [3.45, 1.95, 1.28, 0.95, 0.81], reverse: 3.2, final: 4.1, Nm: 150, eff: 0.94, diff: true }, shape: { form: 'gearbox' }, off: { minutes: 60, tools: ['spanner', 'hoist'], first: ['half_l', 'half_r', 'starter'] } },
  { id: 'shaft-half', name: 'Half shaft with two ball joints', kind: 'halfshaft', price: 45, mass: 7.8, wear: 0.3, needs: ['gearbox'], does: 'drive shaft wheel bends round corners joint', material: 'steel-4340',
    say: 'From gearbox to wheel hub, up to 40 degrees out of line. Snaps at 1,900 Nm.', spec: { group: 'halfshaft', Nm: 1900, angle: 40, d: 25 }, shape: { form: 'halfshaft', l: 300, spline: 105 }, off: { minutes: 12, tools: ['spanner'], first: [] } },
  { id: 'hub-car', name: 'Wheel hub with bearing and disc brake', kind: 'wheelhub', price: 40, mass: 20.5, wear: 0.4, needs: ['brake'], does: 'brake stop wheel carry bearing hub', material: 'steel-4130',
    say: 'Carries 6 kN and stops 1,000 Nm. Bolt a car wheel on its four studs, push a half shaft in from behind.', spec: { group: 'hub', carryN: 6000, brakeNm: 1150, pcd: 100, studs: 4, holdNm: 1600, d: 30 }, shape: { form: 'carhub', disc: 258 }, off: { minutes: 25, tools: ['spanner'], first: ['wheel'] } },
  { id: 'wheel-car-15', name: 'Car wheel, 185/65 R15', kind: 'wheel', price: 35, mass: 15.5, wear: 0.3, needs: ['tyre'], does: 'wheel tyre roll grip soft', material: 'steel-mild', tough: 1500,
    say: 'Air at 2.2 bar carries 5 kN and swallows kerbs. A hole of a finger lets it down in half a second.', spec: { type: 'plain', radius: 310, width: 185, grip: 0.95, bore: 57, hubNm: 1600, carryN: 5000, group: 'wheel', tyre: { kind: 'air', bar: 2.2, w: 185, h: 120, carry: 5000 } },
    shape: { form: 'yardwheel', r: 310, w: 185, rim: 190, et: 30, pcd: 100, studs: 4, bore: 57, holes: 10, key: 'hub-4x100' }, off: { minutes: 4, tools: ['spanner'], first: [] } },
  { id: 'spring-coil-car', name: 'Coil spring round its damper, 24 N/mm', kind: 'strut', price: 35, mass: 8.5, wear: 0.4, needs: ['spring'], does: 'spring suspension damper soften landing', material: 'spring-steel',
    say: 'Carries a corner of a car and takes the knock out of a landing.', spec: { group: 'strut', rate: 24, travel: 110, damping: 1600, free: 500, solid: 390, d: 12 }, shape: { form: 'carstrut', l: 395 }, off: { minutes: 25, tools: ['spanner'], first: ['wheel'] } },
  { id: 'cage-sub', name: 'Front subframe with two wishbones', kind: 'frame', price: 60, mass: 36.2, wear: 0.3, needs: ['spring'], does: 'frame suspension arm holds hubs', bends: { material: S355, t: 2.5 },
    say: 'Pressed steel. Carries both front hubs and bolts to a frame at four points.', spec: { group: 'frame', sheet: 2 }, shape: { form: 'subframe', t: 2, post: 270, reach: 484, ball: [0, 610, 14] }, off: { minutes: 50, tools: ['spanner', 'hoist'], first: ['hub_fl', 'hub_fr'] } },
  { id: 'tank-fuel-45', name: 'Fuel tank of a car, 45 litres', kind: 'fueltank', price: 25, mass: 15, wear: 0.3, needs: ['engine'], does: 'petrol diesel fuel tank feed engine', material: 'steel-mild', tough: 420,
    say: 'Comes with 10 litres of what your engine burns, plenty for a match. They run out of every hole.', hollow: 'weighed with its 10 litres', spec: { group: 'fuel', litres: 10, holds: 45, sheet: 1 }, shape: { form: 'fueltank', l: 620, w: 440, h: 190, t: 1 }, off: { minutes: 30, tools: ['spanner'], first: [] } },
  { id: 'bat-lead-60', name: 'Lead battery, 12 V 60 Ah', kind: 'battery', price: 70, mass: 15.5, wear: 0.2, does: 'start engine battery 12 volt lamps', material: 'nylon66', tough: 260, shock: 1200, hollow: 'lead plates and acid in a plastic case', suits: [150, 3000],
    say: 'Starts an engine and feeds lamps. Gives 540 A for some seconds, and has little to give for its weight after that.', max: { out: 540 }, spec: pack({ chemistry: 'lead', cells: 6, volts: 12, full: 12.8, empty: 10.5, Ah: 60, C: 9, R: 0.006, amps: 540 }), shape: { form: 'leadbattery', l: 242, w: 175, h: 190 }, off: { minutes: 5, tools: ['spanner'], first: ['bonnet'] } },
  { id: 'motor-start-12', name: 'Starter motor, 12 V', kind: 'starter', price: 35, mass: 4.6, hollow: 'windings and air behind the can', wear: 0.4, needs: ['engine'], does: 'start engine starter electric', say: 'Turns an engine over until it runs. More than 20 s at a time burns it. Wants 35 mm2 cable.', max: { leads: 420 },
    spec: { group: 'starter', volts: 12, kW: 1.2, amps: 420, seconds: 20, teeth: 9 }, shape: { form: 'starter', d: 76, l: 222 }, off: { minutes: 15, tools: ['spanner'], first: ['battery'] } },
  { id: 'radiator-car', name: 'Radiator with electric fan', kind: 'radiator', price: 40, mass: 7.2, hollow: 'fins and thin tubes, drawn as one block', wear: 0.3, needs: ['engine'], does: 'cool engine water radiator fan', material: 'al5052', tough: 160, say: 'Takes 45 kW out of the water. Everybody aims at it: a hole of 20 square mm costs an engine its power in 48 s.', max: { fan: 25 },
    spec: { group: 'radiator', kW: 45, litres: 6, volts: 12, watts: 180 }, shape: { form: 'radiator', w: 640, h: 340 }, off: { minutes: 25, tools: ['spanner'], first: ['bonnet'] } },
  { id: 'exhaust-pipe', name: 'Exhaust with its first silencer, sawn off behind it', kind: 'exhaust', price: 20, mass: 7.4, wear: 0.4, needs: ['engine'], does: 'exhaust hot gas lead away', material: 'stainless', say: 'Without it cables and hoses within 150 mm of the port char. Costs 3 % of the power, and glows.',
    spec: { group: 'exhaust', loss: 0.03, hotC: 500 }, shape: { form: 'exhaust', l: 800, drop: 200, side: 183 }, off: { minutes: 20, tools: ['saw'], first: [] } },
  { id: 'body-door', name: 'Car door with its window', kind: 'panel', price: 25, mass: 21, wear: 0.25, needs: ['bends'], does: 'armour panel sheet side protect crumple cover', material: S355, bends: { material: S355, t: 1.2 }, hollow: 'the lock, the winder and 3 kg of glass are in it',
    say: 'Two thin skins with a tube between them: folds at 3 kN and takes the blow before your frame does.', spec: { group: 'panel', sheet: 0.8 }, shape: { form: 'door', colour: HATCH }, off: { minutes: 6, tools: ['spanner'], first: [] } },
  { id: 'body-bonnet', name: 'Car bonnet', kind: 'panel', price: 25, mass: 10.4, wear: 0.2, needs: ['bends'], does: 'armour panel sheet cover engine lid', bends: { material: S355, t: 1.1 }, say: 'Thin skin on a pressed frame, 1.0 by 1.3 m. A light lid for something hot.', spec: { group: 'panel', sheet: 0.75 }, shape: { form: 'bonnet', colour: HATCH }, off: { minutes: 5, tools: ['spanner'], first: [] } },
  { id: 'body-tailgate', name: 'Tailgate with its window', kind: 'panel', price: 40, mass: 19, wear: 0.2, needs: ['bends'], does: 'armour panel sheet back glass', bends: { material: S355, t: 1.1 }, hollow: 'glass, lock and wiper motor are in it', say: 'Sheet and 4 mm glass, which bursts at the first touch.', spec: { group: 'panel', sheet: 0.75 }, shape: { form: 'tailgate', colour: HATCH }, off: { minutes: 8, tools: ['spanner'], first: [] } },
  { id: 'body-wing', name: 'Front wing', kind: 'panel', price: 20, mass: 2.2, wear: 0.25, needs: ['bends'], does: 'armour panel sheet wheel cover mudguard', bends: { material: S355, t: 0.8 }, say: 'Goes round a wheel and keeps a claw out of it for one bite.', spec: { group: 'panel', sheet: 0.75 }, shape: { form: 'wing', colour: HATCH }, off: { minutes: 15, tools: ['spanner'], first: ['door', 'bonnet'] } },
  { id: 'body-roof', name: 'Car roof, cut out', kind: 'panel', price: 15, mass: 12.3, wear: 0.2, needs: ['bends'], does: 'armour panel sheet top cover', bends: { material: S355, t: 0.9 }, say: 'One and a half metres of 0.8 mm sheet on three bows. Dents under a knee.', spec: { group: 'panel', sheet: 0.8 }, shape: { form: 'roofpanel', colour: HATCH }, off: { minutes: 25, tools: ['saw'], first: ['tailgate'] } },
];

const FORKLIFT = [
  { id: 'motor-lift-dc', name: 'Forklift motor, 48 V', kind: 'motor', price: 420, mass: 62, wear: 0.3, does: 'motor electric spin drum pump torque weapon drive', material: 'steel-mild', shock: 1600, hollow: 'windings and air behind the can', max: { leads: 700 },
    say: 'Two leads and a splined shaft: 92 Nm at 600 A, 3,000 rpm free. Gives 24 kW for a minute, 6 kW all day.', spec: dcMotor({ ...LIFT_CAN, kg: 62, maxA: 600, shaft: 32 }), shape: { form: 'tractionmotor', d: 230, l: 330, out: 58, shaft: 32, teeth: 17, flange: 120, posts: 2 }, off: { minutes: 45, tools: ['hoist', 'spanner'], first: ['battery', 'pump'] } },
  { id: 'gm-lift-48', name: 'Forklift wheel drive, 48 V, 11:1', kind: 'gearmotor', price: 690, mass: 97, wear: 0.25, does: 'drive wheel motor gear push electric turn', material: 'steel-mild', shock: 1600, hollow: 'windings, gears and air behind the case', max: { leads: 700 },
    say: 'One motor and one planetary gear for one wheel: 940 Nm at 600 A, 270 rpm. Two of them steer by turning against each other.', spec: dcMotor({ ...LIFT_CAN, l: 250, kg: 62, maxA: 600, shaft: 60, ratio: 11, eff: 0.93, breakNm: 3400 }), shape: { form: 'wheeldrive', d: 230, lm: 268, dg: 272, lg: 126, shaft: 60, out: 96, foot: 22 }, off: { minutes: 55, tools: ['hoist', 'spanner'], first: ['wheel', 'hub'] } },
  { id: 'bat-traction-48', name: 'Forklift battery, 48 V 210 Ah', kind: 'battery', price: 900, mass: 385, wear: 0.3, does: 'battery heavy ballast counterweight current', tough: 9000, shock: 900, suits: [1200, 3000], hollow: '24 lead cells in a steel trough', max: { out: 1400 },
    say: 'Ten kilowatt hours and 385 kg: as much a counterweight as a battery.', spec: pack({ chemistry: 'lead', cells: 24, volts: 48, full: 51, empty: 42, Ah: 210, C: 6, R: 0.009, amps: 1300 }), shape: { form: 'trough', l: 760, w: 360, h: 460 }, off: { minutes: 15, tools: ['hoist'], first: ['guard'] } },
  { id: 'mast-lift', name: 'Forklift mast with its carriage, cut to 1.6 m', kind: 'frame', price: 350, mass: 230, wear: 0.3, does: 'frame upright tall rails column stand mast', bends: { material: S355, t: 14 }, suits: [900, 3000],
    say: 'Two rails in two rails, 14 mm thick. They do not slide any more: it is one stiff column of 1.6 m. For something that goes up and down, build a slide and push it with the long ram.', spec: { group: 'frame', carryN: 25000 }, shape: { form: 'mast', w: 680, h: 1600, lift: 120 }, off: { minutes: 40, tools: ['hoist', 'spanner'], first: ['forks', 'ram'] } },
  { id: 'ram-lift-mast', name: 'Long ram, 55 mm, stroke 1,250, pushes one way', kind: 'ram', price: 150, mass: 36, wear: 0.45, needs: ['oil'], medium: 'oil', does: 'lift push long stroke ram oil', material: 'steel-4130', shock: 6000, suits: [600, 3000],
    say: 'Up by oil, down by the weight on it. 43 kN at 180 bar.', spec: { group: 'ram', kind: 'oil', bore: 55, rod: 45, stroke: 1250, bar: 180, N: 42700, back: 0, closed: 1417, breakN: 190000 }, shape: { form: 'oilram', bore: 55, rod: 45, wall: 8, stroke: 1250, closed: 1417, pin: 30, eye: 40, oneWay: true }, off: { minutes: 25, tools: ['hoist', 'spanner'], first: ['forks'] } },
  { id: 'forks-pair', name: 'Forklift forks, a pair on their bar', kind: 'fork', price: 90, mass: 92, wear: 0.15, does: 'lift flip fork weapon get under tip wedge', bends: { material: 'steel-4130', t: 30 }, material: 'steel-4130', suits: [350, 3000],
    say: 'Forged, 35 mm thick at the heel and 11 at the tip, one metre long. Gets under a car and bends at 38 kN. Their bar is 60 mm: it turns in bearing blocks.', spec: { group: 'fork', breakN: 38000 }, shape: { form: 'forks', l: 1000, h: 500, w: 100, t: 35, gauge: 420, bar: 60, eye: 45, over: 88 }, off: { minutes: 6, tools: ['hoist'], first: [] } },
  { id: 'wheel-lift-solid', name: 'Forklift wheel, solid rubber, 530 mm', kind: 'wheel', price: 90, mass: 43.6, wear: 0.25, does: 'wheel tyre solid roll grip cannot burst', material: 'steel-mild', tough: 5200, suits: [350, 3000],
    say: 'Nothing in it to burst: teeth take lumps out of it and it rolls on. Six M16 on a 205 mm circle.', spec: { type: 'plain', radius: 265, width: 170, grip: 0.7, bore: 152, hubNm: 6500, group: 'wheel', tyre: { kind: 'solid', w: 170, h: 87, carry: 22000 } }, shape: { form: 'yardwheel', solid: true, r: 265, w: 170, rim: 178, et: 24, pcd: 205, studs: 6, bore: 152, holes: 6, key: 'hub-6x205', rimColour: '#c9c4b4' }, off: { minutes: 8, tools: ['spanner', 'hoist'], first: [] } },
  { id: 'cab-lift', name: 'Overhead guard of a forklift', kind: 'frame', price: 90, mass: 64, wear: 0.2, needs: ['bends'], does: 'roll cage frame protect top tube', bends: { material: S355, t: 4 }, suits: [600, 3000],
    say: 'Square tube 60 by 40, made to keep a falling pallet off a head. Bolts down at four feet.', spec: { group: 'frame', sheet: 4 }, shape: { form: 'guard', l: 1150, w: 800, h: 1180 }, off: { minutes: 20, tools: ['hoist', 'spanner'], first: ['beacon'] } },
  { id: 'pump-gear-12', name: 'Gear pump, 12 cc a turn', kind: 'pump', price: 65, mass: 4, wear: 0.25, needs: ['oil'], medium: 'oil', does: 'pump oil pressure hydraulic feed ram', material: 'al6061', suits: [350, 3000], hollow: 'two gears and passages in the body',
    say: 'Turn its 20 mm shaft and it gives 18 litres a minute at 1,500 rpm, up to 210 bar. The same body as the one with 16 cc and a quarter easier to turn: four of these are what an engine of 55 kW turns at full pressure. Needs a tank above it or near.', spec: { group: 'pump', ccm: 12, bar: 210, maxRpm: 3000, d: 20 }, shape: { form: 'gearpump', l: 118, w: 128, h: 112, shaft: 20, out: 34 }, off: { minutes: 12, tools: ['spanner'], first: [] } },
  { id: 'pump-gear-16', name: 'Gear pump, 16 cc a turn', kind: 'pump', price: 70, mass: 4.2, wear: 0.25, needs: ['oil'], medium: 'oil', does: 'pump oil pressure hydraulic feed ram', material: 'al6061', suits: [350, 3000], hollow: 'two gears and passages in the body',
    say: 'Turn its 20 mm shaft and it gives 24 litres a minute at 1,500 rpm, up to 210 bar. Needs a tank above it or near.', spec: { group: 'pump', ccm: 16, bar: 210, maxRpm: 3000, d: 20 }, shape: { form: 'gearpump', l: 118, w: 128, h: 112, shaft: 20, out: 34 }, off: { minutes: 12, tools: ['spanner'], first: [] } },
  { id: 'valve-bank-4', name: 'Valve bank, four sections, with coils', kind: 'valvebank', price: 260, mass: 18, wear: 0.25, needs: ['oil'], medium: 'oil', does: 'valve steer oil ram motor switch hydraulic control', material: 'steel-mild', suits: [350, 3000], hollow: 'bored through for four spools', max: { s1: 3, s2: 3, s3: 3, s4: 3 },
    say: 'Pump in at P, tank at T, a ram or an oil motor at each pair A and B. Moves them as gently as you ask, and lets off above 210 bar.', spec: { group: 'valve', lMin: 60, bar: 210, ways: 4, volts: 12, ms: 60 }, shape: { form: 'valvebank', l: 330, w: 180, h: 230 }, off: { minutes: 25, tools: ['spanner'], first: [] } },
  { id: 'lamp-beacon', name: 'Turning lamp, amber', kind: 'light', price: 15, mass: 1.1, wear: 0.1, does: 'lamp warning beacon armed light', material: 'pc', tough: 12, shock: 1500, suits: [100, 3000], max: { in: 3 }, hollow: 'a dome with a lamp and a small motor in it',
    say: 'Turns while the machine is live. The rules of the yard ask for one, in sight.', spec: { group: 'beacon', volts: 12, watts: 25, minV: 10, maxV: 60, colour: '#ffb02e' }, shape: { form: 'beacon', d: 146, h: 176 }, off: { minutes: 3, tools: ['spanner'], first: [] } },
];

const BOOM = { form: 'boxboom', width: 118, plate: 6, spine: [[0, 0], [330, 250], [760, 420], [1180, 400], [1620, 170]], depth: [120, 190, 230, 200, 110],
  pins: [{ id: 'foot', at: [0, 0], d: 35, r: 44, w: 178 }, { id: 'tip', at: [1620, 170], d: 30, r: 46, w: 150, on: 'fork', clear: 152 }, { id: 'lift', at: [600, 205], d: 25, r: 28, on: 'ears', to: [625, 300], w: 70, t: 14 }, { id: 'stick', at: [1110, 600], d: 25, r: 28, on: 'ears', to: [1082, 490], w: 70, t: 14 }] };
const STICK = { form: 'boxboom', width: 96, plate: 6, spine: [[-200, 60], [0, 0], [300, -10], [860, 0]], depth: [90, 170, 150, 84],
  pins: [{ id: 'boom', at: [0, 0], d: 30, r: 38, w: 104 }, { id: 'ram', at: [-196, 62], d: 25, r: 32, on: 'fork', clear: 145, w: 112 }, { id: 'tip', at: [860, 0], d: 30, r: 34, w: 110 }, { id: 'bucketram', at: [150, 156], d: 25, r: 28, on: 'ears', to: [130, 56], w: 70, t: 14 }] };
export const SHAPES = { BOOM, STICK };

const DIGGER = [
  { id: 'eng-diesel-900', name: 'Digger diesel, three cylinders, 0.9 litres', kind: 'engine', price: 900, mass: 88, wear: 0.35, needs: ['engine'], does: 'power engine torque diesel pump drive run without battery', hollow: 'a casting with bores, water jacket and an empty crankcase', tough: 11000, shock: 900,
    say: 'Thirteen kilowatts that never hurry: 53 Nm from 1,000 rpm up. Made to turn pumps for years.', spec: { group: 'engine', curve: [[900, 50], [1300, 56], [1700, 58], [2100, 57], [2400, 55.7], [2700, 40]], idle: 950, inertia: 0.21, fuel: 'diesel', waterKW: 12, litres: 0.9, maxRpm: 2700 },
    shape: { form: 'engine', bore: 72, pitch: 86, n: 3, stroke: 74, bell: 140, diesel: true }, off: { minutes: 80, tools: ['hoist', 'spanner'], first: ['pump_1', 'pump_2'] } },
  { id: 'boom-digger-1t7', name: 'Boom of a small digger, 1.7 m', kind: 'boom', price: 280, mass: 61, wear: 0.25, needs: ['oil'], does: 'arm reach lift boom swing', bends: { material: S355, t: 6 }, say: 'A box welded from 6 mm plate with bored bosses at its pins. Reaches over an opponent and leans on it.', spec: { group: 'boom', plate: 6 }, shape: BOOM, suits: [800, 3000], off: { minutes: 60, tools: ['hoist', 'spanner'], first: ['stick', 'ram_stick'] } },
  { id: 'stick-digger-1t7', name: 'Dipper of a small digger, 1.1 m', kind: 'boom', price: 190, mass: 29.6, wear: 0.25, needs: ['oil'], does: 'arm reach dipper swing', bends: { material: S355, t: 6 }, say: 'The second half of an arm: hangs on the boom and carries the bucket.', spec: { group: 'boom', plate: 6 }, shape: STICK, suits: [700, 3000], off: { minutes: 35, tools: ['hoist', 'spanner'], first: ['bucket', 'ram_bucket'] } },
  { id: 'bucket-300', name: 'Digging bucket, 300 mm, three teeth', kind: 'bucket', price: 110, mass: 40.3, wear: 0.35, does: 'claw hook tear dig grab weapon teeth bucket', material: 'steel-4130', bends: { material: 'steel-4130', t: 8 }, say: 'Eight millimetres round, 16 at the lip, three forged teeth. Hooks behind a wheel and pulls.', spec: { group: 'bucket', plate: 8, teeth: 3, hb: 400 }, shape: { form: 'diggerbucket', w: 300, r: 190, teeth: 3, plate: 8, lip: 16, pin: 30, gap: 150, dip: 45, top: 78, ear: 112, link: 42 }, off: { minutes: 10, tools: ['hoist', 'hammer'], first: ['ram_bucket'] } },
  { id: 'ram-50-300', name: 'Ram for oil, 50 mm, stroke 300', kind: 'ram', price: 110, mass: 9.5, wear: 0.3, needs: ['oil'], medium: 'oil', does: 'push pull lift press ram oil force', material: 'steel-4130', shock: 6000, say: 'Pushes with 39 kN at 200 bar and pulls with 27. The rod leans when it is bent, and then it is done.', spec: { group: 'ram', kind: 'oil', bore: 50, rod: 28, stroke: 300, bar: 200, N: 39300, back: 27000, closed: 520, breakN: 150000 }, shape: { form: 'oilram', bore: 50, rod: 28, wall: 6.5, stroke: 300, closed: 520, pin: 25, eye: 40 }, off: { minutes: 10, tools: ['spanner', 'hammer'], first: [] } },
  { id: 'ram-50-160', name: 'Ram for oil, 50 mm, stroke 160', kind: 'ram', price: 105, mass: 7.3, wear: 0.3, needs: ['oil'], medium: 'oil', does: 'push pull lift press ram oil force', material: 'steel-4130', shock: 6000, say: 'As strong as the long one, 39 kN out and 27 back, and 380 mm between its pins when it is shut: for an ankle, a wrist or a jaw.', spec: { group: 'ram', kind: 'oil', bore: 50, rod: 28, stroke: 160, bar: 200, N: 39300, back: 27000, closed: 380, breakN: 150000 }, shape: { form: 'oilram', bore: 50, rod: 28, wall: 6.5, stroke: 160, closed: 380, pin: 25, eye: 40 }, off: { minutes: 10, tools: ['spanner', 'hammer'], first: [] } },
  { id: 'ring-slew-480', name: 'Slewing ring, 480 mm, teeth outside', kind: 'bearing', price: 240, mass: 31, wear: 0.2, needs: ['slew'], does: 'turn turret ring rotate upper half bearing', material: 'steel-4340', say: 'A bearing one can walk through: carries 34 kNm of tilt and turns what stands on it. Teeth of module 8.', spec: { group: 'ring', type: 'slew', d: 316, od: 480, w: 56, C0: 420000, tiltNm: 34000, maxRpm: 40, teeth: 58, module: 8 }, shape: { form: 'slewring', d: 480, h: 56, teeth: 58, module: 8, bolts: 18 }, suits: [800, 3000], off: { minutes: 70, tools: ['hoist', 'spanner'], first: ['slew'] } },
  { id: 'motor-slew', name: 'Slewing motor with gear and pinion', kind: 'oilmotor', price: 700, mass: 58, wear: 0.25, needs: ['oil', 'slew'], medium: 'oil', does: 'turn turret rotate oil motor', hollow: 'gears and oil in the case', say: 'Turns a slewing ring by its 13 teeth: 2.4 kNm at the pinion.', spec: { group: 'oilmotor', ccm: 52, gear: 14, Nm: 2400, maxRpm: 90, bar: 210, shaft: 52, pinion: 13, module: 8 }, shape: { form: 'slewmotor', d: 230, l: 360, pinion: 13, module: 8 }, suits: [800, 3000], off: { minutes: 30, tools: ['hoist', 'spanner'], first: [] } },
  { id: 'final-digger-1t7', name: 'Track motor with gear and sprocket', kind: 'oilmotor', price: 620, mass: 34, wear: 0.3, needs: ['oil', 'track'], medium: 'oil', does: 'drive track oil motor push wheel slow strong', hollow: 'gears and oil in the case', say: 'Two hoses in, 1.9 kNm out. 31 litres a minute turn it at 50 rpm; over 110 its bearings run hot. Turns a rubber track by its 23 teeth.', spec: { group: 'oilmotor', ccm: 11.5, gear: 53, Nm: 1900, maxRpm: 110, bar: 210, teeth: 23, pitch: 48, shaft: 60 }, shape: { form: 'trackmotor', d: 226, back: 92, front: 116, at: 64, teeth: 23, pitch: 48 }, off: { minutes: 40, tools: ['hoist', 'spanner'], first: ['track'] } },
  { id: 'track-rubber-230', name: 'Rubber track, 230 mm wide, 72 links', kind: 'track', price: 260, mass: 54, wear: 0.3, needs: ['track'], does: 'track crawler grip climb push roll over', material: 'rubber', tough: 7000, say: 'Steel cords in rubber, 3,456 mm round. Holds where one wheel spins, turns on the spot, and comes off when its frame is bent.', spec: { group: 'track', pitch: 48, links: 72, w: 230, grip: 0.45, breakN: 90000 }, shape: { form: 'rubbertrack', pitch: 48, links: 72, w: 230, r: 176, thick: 24, lug: 20, phase: 35.5 }, off: { minutes: 25, tools: ['bar', 'hoist'], first: [] } },
  { id: 'roller-track', name: 'Track roller with its feet', kind: 'roller', price: 45, mass: 12.2, wear: 0.3, needs: ['track'], does: 'track roller carry weight guide', material: 'steel-4340', say: 'Carries 40 kN and keeps a track in line.', spec: { group: 'roller', carryN: 40000, radius: 70, width: 190 }, shape: { form: 'trackroller', d: 140, w: 190, up: 76 }, off: { minutes: 12, tools: ['spanner'], first: ['track'] } },
  { id: 'tank-oil-40', name: 'Oil tank with filter, 40 litres', kind: 'oiltank', price: 80, mass: 36, wear: 0.2, needs: ['oil'], medium: 'oil', does: 'oil tank reservoir feed pump return', material: 'steel-mild', tough: 900, say: 'Feeds the pump through its big port and takes back what the valves let go. Comes with 20 litres in it.', spec: { group: 'oiltank', litres: 20, holds: 40, sheet: 2.5 }, shape: { form: 'oiltank', l: 460, w: 300, h: 330, t: 2.5, colour: '#2c2f33' }, off: { minutes: 30, tools: ['spanner'], first: ['valves'] }, hollow: 'weighed with its filter and the 20 litres of oil in it' },
];

const NEW = [
  { id: 'bat-ev-module', name: 'Battery module of an electric car, 44 V 60 Ah', kind: 'battery', price: 420, mass: 24, does: 'battery current light strong power', material: 'al6061', tough: 700, shock: 1300, suits: [250, 3000], max: { out: 400 }, hollow: 'twelve pouches packed in an aluminium case',
    say: 'Twelve cells in a row: 400 A and 2.6 kWh in 24 kg. Side by side they give more. Pierced, it burns for a minute.', spec: pack({ chemistry: 'liion', cells: 12, parallel: 2, volts: 44, full: 50.4, empty: 36, Ah: 60, C: 6.7, R: 0.0085, amps: 400, burns: true }), shape: { form: 'evmodule', l: 350, w: 300, h: 108 } },
  { id: 'ctl-lift-600', name: 'Controller, 48 V 600 A, both ways', kind: 'esc', price: 540, mass: 4.6, does: 'controller speed motor drive electric switch current', material: 'al6061', tough: 300, shock: 1500, suits: [250, 3000], max: { in: 600, motor: 600, signal: 5 }, hollow: 'boards and air under the lid',
    say: 'Between battery and forklift motor: 600 A for a minute, forwards and back, with a signal from the receiver.', spec: { type: 'brushed', phases: 2, amps: 350, burst: 600, minV: 24, maxV: 62, R: 0.0007, channels: 1, reversible: true, bec: 0, becA: 0 }, shape: { form: 'bigesc', l: 230, w: 170, h: 84, phases: 2 } },
  { id: 'link-lift-600', name: 'Safety link, 600 A, pulled out by hand', kind: 'switch', price: 45, mass: 1, does: 'main switch safety link disconnect battery', material: 'nylon66', tough: 90, shock: 1500, suits: [250, 3000], max: { in: 1200, out: 1200 },
    say: 'The red handle that makes the machine dead. Every battery goes through one, where a hand reaches it.', spec: { type: 'link', amps: 600, burst: 1500, R: 0.00006, maxV: 110, removable: true }, shape: { form: 'biglink', l: 150, w: 104, h: 104 } },
  { id: 'ball-6212', name: 'Ball bearing 6212, 60 x 110 x 22 mm', kind: 'bearing', price: 26, mass: 0.78, does: 'bearing axle turn carry', material: 'steel-4340', shock: 20000, suits: [250, 3000], hollow: 'balls with air between them',
    say: 'Carries 36 kN standing. Press it into a bored plate.', spec: { d: 60, od: 110, w: 22, type: 'ball', C0: 36000, maxRpm: 6000 }, shape: { form: 'bigbearing', d: 60, od: 110, w: 22 } },
  { id: 'ball-6220', name: 'Ball bearing 6220, 100 x 180 x 34 mm', kind: 'bearing', price: 78, mass: 3.15, does: 'bearing axle big turn carry', material: 'steel-4340', shock: 20000, suits: [400, 3000], hollow: 'balls with air between them', say: 'Carries 93 kN standing, for the axle of something that hits.', spec: { d: 100, od: 180, w: 34, type: 'ball', C0: 93000, maxRpm: 3600 }, shape: { form: 'bigbearing', d: 100, od: 180, w: 34 } },
  { id: 'pillow-60', name: 'Bearing block, 60 mm, roller', kind: 'bearing', price: 75, mass: 6.1, does: 'bearing block axle mount carry bolt down', material: 'steel-4130', shock: 12000, suits: [250, 3000], say: 'Two M20 hold it down and a 60 mm axle turns in it. Carries 135 kN.', spec: { d: 60, od: 110, w: 60, type: 'pillow', seat: true, C0: 135000, maxRpm: 3200 }, shape: { form: 'bigpillow', d: 60, od: 110, h: 66, l: 240, w: 56, pcd: 186 } },
  { id: 'shaft-60', name: 'Axle, 60 mm, 42CrMo4, half a metre', kind: 'shaft', price: 48, mass: 11, does: 'axle shaft turn carry', material: 'steel-4340', shock: 20000, tough: 16000, suits: [250, 3000], say: 'Yields at 750 MPa: bends at 15.9 kNm and turns with 18 kNm. Two keyways.', spec: { d: 60, stock: true, kgPerM: 22.2, pricePerM: 95, yieldNm: 18400, maxCut: 1200 }, shape: { form: 'axle', d: 60, l: 500, key: 70 } },
  { id: 'hub-60', name: 'Hub for a 60 mm axle, six studs on 205 mm', kind: 'hub', price: 95, mass: 10.2, does: 'hub wheel mount axle key', material: 'steel-4130', shock: 12000, suits: [250, 3000], say: 'Key and three screws on the axle, six M16 for a forklift wheel. Holds 5 kNm.', spec: { d: 60, od: 262, w: 84, holdNm: 5000, pcd: 205, holes: 6, bolt: 'M16' }, shape: { form: 'bighub', d: 60, r: 128, pcd: 205, studs: 6, l: 84, flange: 16, spigot: 72 } },
  { id: 'sec-box-80', name: 'Square tube 80 x 80 x 5, S355, one metre', kind: 'section', price: 28, mass: 11.4, does: 'frame tube beam weld', bends: { material: S355, t: 5 }, suits: [150, 3000], say: 'Sawn to length: cut (mm). Folds at 12 kNm.', spec: { group: 'section', kgPerM: 11.4, bendNm: 12000, t: 5, maxCut: 6000 }, shape: { form: 'section', kind: 'box', b: 80, h: 80, t: 5, l: 1000 } },
  { id: 'sec-box-120', name: 'Square tube 120 x 120 x 8, S355, one metre', kind: 'section', price: 66, mass: 27, does: 'frame tube beam strong weld', bends: { material: S355, t: 8 }, suits: [300, 3000], say: 'The backbone of anything over a tonne, sawn to length: cut (mm). Folds at 41 kNm.', spec: { group: 'section', kgPerM: 27, bendNm: 41000, t: 8, maxCut: 6000 }, shape: { form: 'section', kind: 'box', b: 120, h: 120, t: 8, l: 1000 } },
  { id: 'sec-channel-150', name: 'Channel 150 x 75, S355, one metre', kind: 'section', price: 46, mass: 18.4, does: 'frame channel beam open bolt weld', bends: { material: S355, t: 8 }, suits: [300, 3000], say: 'Open on one side, so nuts and hoses go in. Sawn to length: cut (mm). Folds at 38 kNm upright and at 9 flat.', spec: { group: 'section', kgPerM: 18.4, bendNm: 38000, t: 7, maxCut: 6000 }, shape: { form: 'section', kind: 'channel', b: 75, h: 150, t: 7, tf: 9.6, l: 1000 } },
  { id: 'weight-front', name: 'Tractor weight, cast iron, 45 kg', kind: 'ballast', price: 45, mass: 45, does: 'weight ballast counterweight stop tipping', material: 'steel-mild', suits: [400, 3000], say: 'Hangs on a rail or bolts to a plate. Keeps a lifter from tipping itself over.', spec: { group: 'ballast' }, shape: { form: 'ironweight', l: 366, w: 90, h: 222 } },
  { id: 'drum-thresher', name: 'Threshing drum of a combine, cut to 820 mm', kind: 'drum', price: 350, mass: 184, wear: 0.25, does: 'weapon drum spin beat heavy hit energy', material: S355, tough: 26000, shock: 9000, suits: [800, 3000], say: 'Eight ribbed bars on five discs, 600 mm across. At 1,000 rpm it holds 53 kJ, as much as a small car at 35 km/h.', spec: { group: 'drum', type: 'rod', maxRpm: 1300, d: 60 }, shape: { form: 'thresher', w: 820, d: 600, bars: 8, discs: 5, disc: 6, ribs: 7, shaft: 60, long: 1160 } },
];

const HIGH = [
  { id: 'motor-ev-80', name: 'Electric car motor, 350 V, 80 kW', kind: 'motor', price: 1500, mass: 48, wear: 0, needs: ['highvolt'], does: 'motor electric strong fast 350 volt', hollow: 'windings and a water jacket', say: '250 Nm from standstill and 9,000 rpm, on 350 V. Needs a contactor and a link before anybody touches it.', max: { leads: 400 }, spec: { type: 'inrunner', group: 'evmotor', kv: 13, R: 0.028, I0: 3, maxA: 340, contA: 160, ratio: 1, eff: 1, rpmV: 13, volts: 350, stallNm: 250, kW: 80, poles: 8, inertia: 0.045, heatJ: 420000, coolW: 9000, maxRpm: 9000, shaft: 32 }, shape: { form: 'tractionmotor', d: 260, l: 330, out: 52, shaft: 32, teeth: 24, flange: 140, posts: 3, colour: '#8f9599' } },
  { id: 'ctl-ev-400', name: 'Inverter, 350 V 400 A', kind: 'esc', price: 1350, mass: 9.6, needs: ['highvolt'], does: 'controller 350 volt motor', material: 'al6061', hollow: 'boards and air under the lid', say: 'Three phases for an electric car motor. Dead below 250 V.', max: { in: 400, motor: 400, signal: 5 }, spec: { type: 'brushless', group: 'inverter', phases: 3, amps: 250, burst: 400, minV: 250, maxV: 420, R: 0.004, channels: 1, reversible: true, bec: 0, becA: 0 }, shape: { form: 'bigesc', l: 330, w: 230, h: 104, phases: 3 } },
  { id: 'contactor-ev-400', name: 'Contactor, 400 A, 420 V, sealed', kind: 'switch', price: 120, mass: 1.4, needs: ['highvolt'], does: 'switch 350 volt contactor safety', material: 'nylon66', hollow: 'a coil and a sealed chamber', say: 'Closes 350 V when its coil gets 12 V and opens by itself when that is gone.', max: { in: 800, out: 800 }, spec: { type: 'contactor', group: 'contactor', amps: 400, burst: 1500, R: 0.0002, maxV: 420, coilV: 12, removable: false }, shape: { form: 'biglink', l: 130, w: 104, h: 96, coil: true } },
];

const LEFT = [
  { id: 'scrap-hatchback', name: 'Shell of the hatchback', mass: 610, shape: { form: 'carshell', colour: HATCH } },
  { id: 'scrap-forklift', name: 'Body of the forklift with its counterweight', mass: 2680, shape: { form: 'liftframe', colour: '#c8641c' } },
  { id: 'scrap-digger-low', name: 'Track frames and blade of the digger', mass: 330, shape: { form: 'undercarriage', colour: '#d9a019', track: 760, c: 1175.1, r: 176, top: 420 } },
  { id: 'scrap-digger-top', name: 'Deck, cover, seat and roof of the digger', mass: 640, shape: { form: 'upperworks', colour: '#d9a019', foot: [560, 190], ram: [640, 74] } },
  { id: 'scrap-digger-bell', name: 'Pump housing of the digger', mass: 12, shape: { form: 'pumpbell', r: 140 } },
];

export const YARD = [...HATCHBACK, ...FORKLIFT, ...DIGGER, ...NEW, ...COILED_YARD, ...HIGH].map(row);
export const SCRAP = LEFT.map((def) => ({ ...row({ kind: 'scrap', price: 1, say: 'Stays on the donor and goes to the scales.', hollow: 'sheet, glass and trim, weighed as a whole', ...def }), scrap: true, closed: 'It stays on its donor and is weighed as scrap.' }));
export const HOLLOW = Object.fromEntries([...HATCHBACK, ...FORKLIFT, ...DIGGER, ...NEW, ...COILED_YARD, ...HIGH].filter((d) => d.hollow).map((d) => [d.id, d.hollow]));

// ---- how the store shows them (core/catalog/shop.js) -------------------------------------------------------------------------------------
// Kinds that the small store has too (motor, gearmotor, battery, esc, wheel, bearing, shaft, hub, light, ram) stand on its own shelves.

/** Shelves that only the yard has. */
export const SHELVES = [
  { id: 'engines', yard: true, name: 'Engines and what they need', say: 'petrol and diesel engines, starters, radiators, fuel tanks, exhausts', kinds: ['engine', 'starter', 'radiator', 'fueltank', 'exhaust'] },
  { id: 'gears', yard: true, name: 'From the engine to the ground', say: 'clutches, gearboxes with a differential, half shafts, hubs with brakes, springs, tracks', kinds: ['clutch', 'brake', 'gearbox', 'halfshaft', 'wheelhub', 'strut', 'track', 'roller'] },
  { id: 'oil', yard: true, name: 'Oil', say: 'pumps, valve banks, oil tanks, oil motors; oil rams stand with the gas', kinds: ['pump', 'valvebank', 'oiltank', 'oilmotor'] },
  { id: 'steelwork', yard: true, name: 'Arms, forks and steelwork', say: 'booms, buckets, forks, masts, a thresher drum, tube and channel by the length, ballast', kinds: ['boom', 'bucket', 'fork', 'drum', 'frame', 'section', 'ballast'] },
  { id: 'cabs', yard: true, name: 'Seats and levers', say: 'what a pilot sits on, holds and reads', kinds: ['cab'] },
  { id: 'bodies', yard: true, name: 'Car bodies', say: 'doors, bonnet, tailgate, wing, roof', kinds: ['panel'] },
];

const at = (head, key) => [head, (e) => e.spec[key]];
const [ID, KG, COST, WEAR] = [['id', (e) => e.id], ['kg', (e) => e.mass], ['$', (e) => e.price], ['worn', (e) => (e.wear ? `${Math.round(100 * e.wear)} %` : 'new')]];
const sheet = (title, ...columns) => ({ title, columns: [ID, ...columns, WEAR, KG, COST] });
const peak = (e) => e.spec.curve.reduce((a, b) => (b[1] > a[1] ? b : a));
const power = (e) => Math.max(...e.spec.curve.map(([rpm, Nm]) => (rpm * Nm) / 9549));

/** Tables by kind, in the form of TABLES in shop.js. */
export const SHEETS = {
  engine: sheet('Engines. Torque when new; wear takes some of it', ['kW', (e) => tidy(power(e))], ['Nm at rpm', (e) => `${peak(e)[1]} at ${peak(e)[0]}`], at('idle rpm', 'idle'), at('burns', 'fuel'), at('kW into the water', 'waterKW')),
  starter: sheet('Starters', at('V', 'volts'), at('kW', 'kW'), at('A', 'amps')),
  radiator: sheet('Radiators', at('takes kW', 'kW'), at('litres', 'litres')),
  fueltank: sheet('Fuel tanks', at('litres', 'litres')),
  exhaust: sheet('Exhausts'),
  gearbox: sheet('Gearboxes with a differential', ['gears', (e) => e.spec.ratios.join(' ')], at('back', 'reverse'), at('final drive', 'final'), at('takes Nm', 'Nm')),
  halfshaft: sheet('Half shafts', at('snaps at Nm', 'Nm'), at('degrees', 'angle')),
  wheelhub: sheet('Hubs with a disc brake', at('carries N', 'carryN'), at('brake Nm', 'brakeNm'), ['studs', (e) => `${e.spec.studs} on ${e.spec.pcd}`]),
  strut: sheet('Springs with a damper', at('N/mm', 'rate'), at('travel mm', 'travel')),
  track: sheet('Tracks', at('links', 'links'), at('pitch mm', 'pitch'), at('wide mm', 'w'), at('breaks at N', 'breakN')),
  roller: sheet('Track rollers', at('carries N', 'carryN')),
  pump: sheet('Pumps', at('cc a turn', 'ccm'), at('bar', 'bar'), at('top rpm', 'maxRpm')),
  valvebank: sheet('Valve banks: one lever for each ram', at('levers', 'ways'), at('l/min', 'lMin'), at('relief valve bar', 'bar')),
  oiltank: sheet('Oil tanks', at('litres in it', 'litres')),
  oilmotor: sheet('Oil motors', at('Nm', 'Nm'), at('top rpm', 'maxRpm'), at('bar', 'bar')),
  boom: sheet('Arms', at('plate mm', 'plate')),
  bucket: sheet('Buckets', at('plate mm', 'plate'), at('teeth', 'teeth')),
  fork: sheet('Forks', at('bends at N', 'breakN')),
  drum: sheet('Drums', at('top rpm', 'maxRpm'), at('shaft mm', 'shaft')),
  frame: sheet('Frames', ['bends as', (e) => (e.bends ? `${e.bends.t} mm sheet` : '-')]),
  section: sheet('Steel sections, by the metre', at('kg per m', 'kgPerM'), at('bends at Nm', 'bendNm'), at('wall mm', 't'), at('longest mm', 'maxCut')),
  ballast: sheet('Ballast'),
  panel: sheet('Panels', at('sheet mm', 'sheet')),
  cab: sheet('For whoever sits inside', ['is a', (e) => e.spec.group]),
};

/** Names and units of figures that only the yard has, as NAMES in shop.js. */
export const WORDS = {
  idle: ['idles at', 'rpm'], fuel: ['burns', ''], waterKW: ['gives its cooling water', 'kW'], wear: ['worn', '(0 new, 1 finished)'], kg: ['its lining and disc', 'kg'], angle: ['out of line up to', 'degrees'],
  final: ['final drive', ': 1'], reverse: ['reverse', ': 1'], carryN: ['carries', 'N'], brakeNm: ['its brake holds', 'Nm'], studs: ['studs', ''], sheet: ['sheet', 'mm'], kW: ['power', 'kW'], loss: ['costs', 'of the power'],
  hotC: ['gets as hot as', 'C'], lift: ['lifts by', 'mm'], ccm: ['a turn is', 'cc'], lMin: ['lets through', 'l/min'], ways: ['levers', ''], plate: ['plate', 'mm'], hb: ['hardness', 'HB'], back: ['pulls with', 'N'],
  tiltNm: ['holds against tipping', 'Nm'], gear: ['gear', ': 1'], links: ['links', ''], bendNm: ['bends at', 'Nm'], t: ['wall', 'mm'], pinion: ['teeth of its pinion', ''],
};
/** Fields of spec that are nothing an agent has to read, as SKIP in shop.js. */
export const HIDE = ['group', 'medium', 'diff'];

const p3 = (p) => `[${p.map((x) => Math.round(x * 10) / 10 + 0).join(', ')}]`;
/** What a data sheet of the yard says on top: faces, where the hands take it, what it bends like, how long it takes to take off. */
export function yardLines(e) {
  return [
    ...e.mounts.map((m) => `  face ${m.id}: ${m.type}, ${m.key}, at ${p3(m.at)} towards ${p3(m.dir)}`),
    ...(e.mounts.length ? [`  catalogue {fits: "${e.id}.${e.mounts[0].id}"} says what goes on a face, and what adapter joins two that do not match`] : []),
    ...(e.spec.curve ? [`  torque new: ${e.spec.curve.map(([rpm, Nm]) => `${Nm} Nm at ${rpm}`).join(', ')}`] : []),
    ...(e.bends ? [`  it bends like ${e.bends.t} mm sheet of ${e.bends.material}, and stays bent`] : []),
    ...(e.off ? [`  off its donor in ${e.off.minutes} minutes with ${e.off.tools.join(' and ')}`] : []),
  ];
}
