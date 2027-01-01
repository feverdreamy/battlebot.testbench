// Wire, what goes on its ends, and bolts.
import { awgArea, round } from './formulas.js';

// Fine-stranded copper in silicone. amps: all day in moving air, about 120 K warm. burst: five seconds from cold.
const wireRows = {
  6: [8.4, 180], 8: [6.6, 130], 10: [5.5, 95], 12: [4.5, 68], 14: [3.6, 48], 16: [3.0, 34],
  18: [2.4, 24], 20: [1.9, 17], 22: [1.7, 12], 24: [1.6, 8], 26: [1.4, 5], 28: [1.2, 3],
};

const wire = (awg, [od, amps]) => {
  const area = awgArea(awg);
  const copperKg = area * 8.96e-3;
  const skinKg = ((Math.PI / 4) * od * od - area / 0.72) * 1.3e-3;
  return {
    awg: Number(awg), area: round(area), ohmPerM: round((0.0178 * 1.03) / area), amps, burst: round(area * 72, 2),
    kgPerM: round(copperKg + skinKg), od, pricePerM: round(0.5 + area * 0.55, 2),
    bend: round(od * 1.6, 2),                          // mm, tightest radius it lies in by itself
    pullN: Math.round(area * 200),                     // tears the copper
  };
};

export const WIRE = {
  ...Object.fromEntries(Object.entries(wireRows).map(([awg, row]) => [awg, wire(awg, row)])),
  hose: {
    awg: 'hose', area: 12.6, ohmPerM: 0, amps: 0, burst: 0, kgPerM: 0.034, od: 7, id: 4, bar: 100,
    pricePerM: 6, bend: 18, pullN: 600, say: 'Braided hose, 4 mm inside, good to 100 bar.',
  },
};

// ohm and amps are per contact; mass and price for the whole joint (both halves of a connector).
// holdN: it comes apart above this pull. loosens: how readily knocks work it loose, 0..1. awg: thickest and thinnest wire it takes.
export const ENDS = {
  solder: { name: 'soldered', pads: 6, ohm: 0.0001, amps: 400, burst: 1000, holdN: 260, mass: 0.0006, price: 0.1, loosens: 0,
    cracks: true, meltC: 188, awg: [6, 28],
    say: 'Lowest resistance and nothing to shake loose, but a stiff joint next to a flexing wire cracks. Add strain relief.' },
  crimp: { name: 'crimped lug', pads: 6, ohm: 0.00022, amps: 220, burst: 600, holdN: 320, mass: 0.002, price: 0.4,
    loosens: 0.02, awg: [6, 26], say: 'Does not crack like solder. For screw terminals and thick cable.' },
  screw: { name: 'screw terminal', pads: 6, ohm: 0.0003, amps: 150, burst: 400, holdN: 140, mass: 0.001, price: 0.2,
    loosens: 0.25, awg: [6, 26], say: 'Change it in the pits with a screwdriver. Hard hits work it loose.' },
  xt30: { name: 'XT30', pads: 2, ohm: 0.0007, amps: 20, burst: 40, holdN: 28, mass: 0.0024, price: 1.2, loosens: 0.12,
    awg: [14, 24], size: [22, 10.2, 5.2], say: 'Small two-pin power plug for beetle packs.' },
  xt60: { name: 'XT60', pads: 2, ohm: 0.00055, amps: 40, burst: 90, holdN: 48, mass: 0.0075, price: 1.8, loosens: 0.08,
    awg: [10, 18], size: [31, 15.9, 8.1], say: 'The standard pack connector up to about 60 A for long pulls.' },
  xt90: { name: 'XT90', pads: 2, ohm: 0.0003, amps: 70, burst: 150, holdN: 70, mass: 0.0135, price: 2.8, loosens: 0.06,
    awg: [8, 14], size: [38, 21, 10.5], say: 'For feather weapons: half the resistance of an XT60.' },
  xt150: { name: 'XT150', pads: 2, ohm: 0.00015, amps: 130, burst: 300, holdN: 90, mass: 0.022, price: 4.5, loosens: 0.05,
    awg: [6, 12], size: [46, 28, 13], say: 'Two separate 6 mm bullets in shells. Heavyweight main leads.' },
  bullet35: { name: '3.5 mm bullet', pads: 3, ohm: 0.00045, amps: 35, burst: 80, holdN: 14, mass: 0.0012, price: 0.5,
    loosens: 0.2, awg: [12, 20], size: [18, 4.5, 4.5], say: 'Unplugs the motor for a quick swap. Tape it or it walks out.' },
  bullet4: { name: '4 mm bullet', pads: 3, ohm: 0.0003, amps: 60, burst: 130, holdN: 18, mass: 0.002, price: 0.6,
    loosens: 0.18, awg: [10, 16], size: [20, 5, 5], say: 'Motor phases in a feather.' },
  bullet55: { name: '5.5 mm bullet', pads: 3, ohm: 0.0002, amps: 100, burst: 220, holdN: 26, mass: 0.0036, price: 0.9,
    loosens: 0.15, awg: [8, 12], size: [24, 7, 7], say: 'Motor phases above 100 A.' },
  jst: { name: 'JST-RCY', pads: 2, ohm: 0.008, amps: 5, burst: 10, holdN: 22, mass: 0.0009, price: 0.4, loosens: 0.05,
    awg: [20, 26], size: [16, 6, 5], say: 'Small latched plug for a few amps.' },
  servo: { name: 'servo plug', pads: 3, ohm: 0.012, amps: 3, burst: 6, holdN: 9, mass: 0.0008, price: 0.3, loosens: 0.25,
    awg: [22, 28], size: [14, 7.7, 2.6],
    say: 'Three-pin receiver plug. Pulls out easily: a dab of glue is cheap insurance.' },
  pushfit: { name: 'push-in hose fitting', pads: 1, ohm: 0, amps: 0, burst: 0, holdN: 320, mass: 0.009, price: 3,
    loosens: 0.02, awg: ['hose', 'hose'], bar: 100, say: 'For hose. Push in, pull the collar to release.' },
};
for (const [id, end] of Object.entries(ENDS)) end.id = id;

// Metric coarse threads. head: socket cap diameter; clearance: hole it passes through; kgPerM of threaded rod.
const bolt = (d, pitch, area, head, clearance, kgPerM) =>
  ({ d, pitch, area, head, headHeight: d, clearance, kgPerM, tap: d - pitch });
export const BOLTS = {
  M2: bolt(2, 0.4, 2.07, 3.8, 2.4, 0.019), 'M2.5': bolt(2.5, 0.45, 3.39, 4.5, 2.9, 0.03), M3: bolt(3, 0.5, 5.03, 5.5, 3.4, 0.044),
  M4: bolt(4, 0.7, 8.78, 7, 4.5, 0.078), M5: bolt(5, 0.8, 14.2, 8.5, 5.5, 0.124),
  M6: bolt(6, 1, 20.1, 10, 6.6, 0.177), M8: bolt(8, 1.25, 36.6, 13, 9, 0.319),
  M10: bolt(10, 1.5, 58, 16, 11, 0.5), M12: bolt(12, 1.75, 84.3, 18, 13.5, 0.725),
};
for (const [id, b] of Object.entries(BOLTS)) b.id = id;

// ---- for the big machines ---------------------------------------------------------------------------
// The yard's cables, hoses, their ends and thick bolts. They are found by name like the others (WIRE['oil-12']), but do not
// turn up when somebody goes through the list, so that the small store shows and chooses what it always did.

const cable = (mm2, od, amps, bend) => ({
  awg: `${mm2}mm2`, area: mm2, ohmPerM: round((0.0178 * 1.03) / mm2), amps, burst: Math.round(mm2 * 72), kgPerM: round(mm2 * 0.0112), od,
  pricePerM: round(0.5 + mm2 * 0.32, 2), bend, pullN: mm2 * 200, yard: true, end: 'lug', say: `Battery cable, ${mm2} mm2: ${amps} A all day, ${Math.round(mm2 * 72)} A for five seconds.`,
});
/** of: what flows in it. bar: what it is good for; it bursts at `bursts`. */
const hose = (awg, of, { id, od, bar, bursts, kgPerM, pricePerM, bend, pullN, end, say }) => ({
  awg, of, area: round((Math.PI / 4) * id * id), ohmPerM: 0, amps: 0, burst: 0, kgPerM, od, id, bar, bursts, pricePerM, bend, pullN, yard: true, end, say,
});
export const HEAVY_WIRE = {
  '35mm2': cable(35, 12.5, 240, 50), '70mm2': cable(70, 16.5, 340, 70),
  'oil-12': hose('oil-12', 'oil', { id: 12.7, od: 21, bar: 275, bursts: 1100, kgPerM: 0.65, pricePerM: 9, bend: 100, pullN: 9000, end: 'jic',
    say: 'Oil hose, half an inch inside, one layer of steel wire. Good to 275 bar, bursts at 1100. Wants 100 mm to bend.' }),
  'fuel-8': hose('fuel-8', 'fuel', { id: 8, od: 13, bar: 10, bursts: 40, kgPerM: 0.14, pricePerM: 4, bend: 50, pullN: 500, end: 'clip',
    say: 'Fuel hose, 8 mm inside.' }),
  'water-20': hose('water-20', 'water', { id: 20, od: 28, bar: 3, bursts: 12, kgPerM: 0.42, pricePerM: 5, bend: 70, pullN: 600, end: 'clip',
    say: 'Radiator hose, 20 mm inside. The engine needs two: hot water out, cooled water back.' }),
};
export const HEAVY_ENDS = {
  lug: { name: 'pressed cable lug', pads: 2, ohm: 0.00004, amps: 450, burst: 2500, holdN: 3500, mass: 0.03, price: 1.5, loosens: 0.02, awg: ['70mm2', '35mm2'],
    say: 'Pressed on with the big pliers and screwed to the post.' },
  jic: { name: 'screwed hose end', pads: 1, ohm: 0, amps: 0, burst: 0, holdN: 9000, mass: 0.12, price: 5, loosens: 0.01, awg: ['oil-12', 'oil-12'], bar: 350,
    say: 'Steel cone and nut for oil hose.' },
  clip: { name: 'hose clip', pads: 1, ohm: 0, amps: 0, burst: 0, holdN: 450, mass: 0.02, price: 1, loosens: 0.03, awg: ['water-20', 'fuel-8'], bar: 10,
    say: 'Band with a worm screw, for water and fuel.' },
};
export const HEAVY_BOLTS = {
  M16: bolt(16, 2, 157, 24, 17.5, 1.35), M20: bolt(20, 2.5, 245, 30, 22, 2.1), M24: bolt(24, 3, 353, 36, 26, 3.03), M30: bolt(30, 3.5, 561, 45, 33, 4.75),
};
const byName = (list, more) => {
  for (const [id, one] of Object.entries(more)) Object.defineProperty(list, id, { value: Object.assign(one, one.id === undefined ? { id } : {}), enumerable: false });
};
byName(WIRE, HEAVY_WIRE);
byName(ENDS, HEAVY_ENDS);
byName(BOLTS, HEAVY_BOLTS);

/** What flows in a line with this name, or null for a cable: 'gas', 'oil', 'fuel' or 'water'. */
export const flowsIn = (awg) => (awg === 'hose' ? 'gas' : HEAVY_WIRE[awg]?.of ?? null);
export const isHose = (awg) => flowsIn(awg) !== null;

export const GRADES = {
  '8.8': { name: 'steel 8.8', uts: 830, yield: 660, density: 7.85, dear: 1, look: 'steel-ground' },
  '10.9': { name: 'steel 10.9', uts: 1040, yield: 940, density: 7.85, dear: 1.5, look: 'steel-ground' },
  '12.9': { name: 'steel 12.9', uts: 1220, yield: 1100, density: 7.85, dear: 2, look: 'steel-scale' },
  a2: { name: 'stainless A2-70', uts: 700, yield: 450, density: 8, dear: 1.6, look: 'steel-stainless' },
  ti: { name: 'titanium grade 5', uts: 950, yield: 880, density: 4.43, dear: 9, look: 'titanium' },
  nylon: { name: 'nylon (made to shear)', uts: 75, yield: 55, density: 1.14, dear: 1, look: 'nylon' },
};
