// Batteries, cells, controllers, switches and loose electronic parts.
import { CHEMISTRY, lipoCellOhm, round } from './formulas.js';
import { component } from './build.js';
import { FORMS } from './forms/index.js';
import { camera, lensOf } from './forms/camera.js';

FORMS.camera = camera;

// ---- LiPo packs ---------------------------------------------------------------------------------

// Pouch cells by capacity (mAh): honest C rating, Wh per kg of bare cell, footprint in mm, lead (od), dollars per cell.
export const POUCHES = {
  450: { C: 50, whkg: 132, l: 48, w: 28, lead: 2.2, price: 3.2, awg: 18 },
  650: { C: 48, whkg: 138, l: 54, w: 29, lead: 2.4, price: 3.7, awg: 16 },
  850: { C: 46, whkg: 142, l: 56, w: 30, lead: 2.6, price: 4.3, awg: 16 },
  1300: { C: 45, whkg: 148, l: 70, w: 35, lead: 3.2, price: 5.4, awg: 14 },
  2200: { C: 38, whkg: 160, l: 103, w: 34, lead: 3.6, price: 7.2, awg: 12 },
  3300: { C: 33, whkg: 168, l: 132, w: 42, lead: 4.4, price: 10.4, awg: 12 },
  5000: { C: 36, whkg: 170, l: 150, w: 48, lead: 5.4, price: 17, awg: 10 },
  8000: { C: 24, whkg: 184, l: 166, w: 64, lead: 5.4, price: 25, awg: 8 },
};

export function pouchCell(mAh) {
  const p = POUCHES[mAh];
  const Ah = mAh / 1000;
  const mass = (Ah * 3.7) / p.whkg;                          // kg
  const thick = (mass * 1e6) / (2.15 * p.l * p.w);           // foil, copper and lithium salts: 2.15 g/cm3
  return { ...p, Ah, mass, thick, R: lipoCellOhm(Ah, p.C) };
}

const PACKS = [
  // cells, mAh, classes, say
  [3, 450, 'b', 'The smallest pack that will still run a beetle weapon, for about two minutes.'],
  [3, 850, 'b', 'A comfortable fight for a beetle with an ordinary drive. Low voltage, so thick wires and slow motors.'],
  [4, 650, 'b', 'The usual beetle pack: 30 A without sagging badly, and light.'],
  [4, 850, 'b', 'A little more of everything than the 650, 25 g heavier.'],
  [4, 1300, 'bf', 'Sixty amperes for a beetle that is all weapon. Also a decent pack for a separate small machine.'],
  [6, 450, 'b', 'High voltage in a small brick. Lets a slow winding spin fast, and empties quickly.'],
  [6, 850, 'b', 'For a brushless beetle with a serious weapon. A tenth of the whole weight limit.'],
  [6, 1300, 'bf', 'Drone racing pack. Enough for a feather with a small weapon if nobody holds the trigger.'],
  [6, 2200, 'f', 'Plain and sound for a feather. 80 A steady, twice that for a spin-up.'],
  [6, 3300, 'f', 'More fight than you need, less sag. Weight you could have put into armour.'],
  [8, 1300, 'f', 'Volts without weight. The weapon spins up hard twice and after that the cells are warm and empty.'],
  [8, 2200, 'f', 'A third more power than the 6-cell at the same current. Check that every controller takes 34 V.'],
  [8, 3300, 'f', 'For a feather that runs a big weapon and a strong drive from one pack.'],
  [10, 2200, 'f', 'Few controllers are happy at 42 V. Those that are carry less current for the same work.'],
  [12, 1300, 'f', 'At the voltage limit of the class. Thin wires, slow windings, dear controllers.'],
  [12, 2200, 'fh', 'The most power a feather may legally carry in one brick. Two thirds of a kilo, and the dearest pack in the class.'],
  [6, 5000, 'h', 'Building block for a heavyweight. Two in series make 44 V.'],
  [6, 8000, 'h', 'Capacity instead of punch: for drive and for lifters, not for a big weapon by itself.'],
  [12, 5000, 'h', 'The standard heavyweight brick: 180 A steady, 8 kW. Two in series reach the voltage limit.'],
  [12, 8000, 'h', 'A long fight at full noise. Two kilos that burn for a quarter of an hour once pierced.'],
];

function lipoPack([s, mAh, classes, say]) {
  const c = pouchCell(mAh);
  const mass = s * c.mass * 1.05 + 0.003 + 0.0022 * c.lead;             // wrap, balance lead, two main leads
  const R = s * c.R + 0.0012;
  return component({
    id: `lipo-${s}s-${mAh}`, name: `LiPo pack ${s}S ${mAh} mAh`, kind: 'battery', classes,
    price: round(s * c.price * 1.08 + 4, 2), mass: round(mass), say,
    material: 'cells', tough: round(4 + 22 * mass, 2), shock: 900,
    shape: { form: 'softpack', l: c.l, w: c.w, h: round(s * c.thick * 1.02 + 1.5), cells: s, lead: c.lead },
    max: { out: round(c.C * c.Ah * 1.8, 2) },
    spec: batterySpec('lipo', { cells: s, Ah: c.Ah, C: c.C, R }),
  });
}

export function batterySpec(chemistry, { cells, Ah, C, R, parallel = 1 }) {
  const kind = CHEMISTRY[chemistry];
  return {
    chemistry, cells, parallel, volts: round(cells * kind.volts), full: round(cells * kind.full),
    empty: round(cells * kind.empty), Ah, C, R: round(R), cellR: round((R / cells) * parallel),
    amps: round(C * Ah, 2), Wh: round(cells * kind.volts * Ah), burns: kind.burns,
  };
}

// ---- packs of round cells -----------------------------------------------------------------------

export const ROUND_CELLS = {
  'cell-18650': { name: '18650 Li-ion cell, high drain', chemistry: 'liion', d: 18.4, h: 65, Ah: 2.5, C: 10, R: 0.017,
    mass: 0.046, price: 5.5,
    say: 'Steel can, 25 A. Takes a beating that would puff a pouch, at a third of its punch per gram.' },
  'cell-21700': { name: '21700 Li-ion cell, high drain', chemistry: 'liion', d: 21.4, h: 70, Ah: 4.2, C: 11, R: 0.012,
    mass: 0.069, price: 7.5,
    say: 'The best energy per gram in the store and 45 A from each. Needs several in parallel before a weapon is happy.' },
  'cell-26650-lfp': { name: '26650 iron phosphate cell', chemistry: 'life', d: 26.2, h: 65.5, Ah: 2.5, C: 28, R: 0.008,
    mass: 0.076, price: 12,
    say: 'Can be shorted, crushed and drilled and still does not burn. Heavy for its energy, and only 3.2 V.' },
  'cell-nimh-sc': { name: 'Sub-C NiMH cell', chemistry: 'nimh', d: 22.5, h: 43, Ah: 3.3, C: 12, R: 0.006, mass: 0.06,
    price: 4,
    say: 'Old power tool cell. 1.2 V each, so it takes a crowd of them, but it forgives everything.' },
};

const grid = (nx, ny, gap) => Array.from({ length: nx * ny }, (_, i) => {
  const row = Math.floor(i / nx);
  // snake, so that neighbours in series are neighbours in space
  const col = row % 2 ? nx - 1 - (i % nx) : i % nx;
  return [(col - (nx - 1) / 2) * gap, (row - (ny - 1) / 2) * gap, 0];
});

const ROUND_PACKS = [
  ['life-8s-2500', 'Iron phosphate pack 8S 2500 mAh', 'f', 'cell-26650-lfp', 8, 1, [4, 2], 118,
    'The pack that does not burn. 70 A, double the weight of LiPo with the same energy. For machines that expect to be cut open.'],
  ['liion-6s2p-8400', 'Li-ion pack 6S2P 8400 mAh', 'fh', 'cell-21700', 6, 2, [6, 2], 112,
    'Runs for ten minutes and sags under a weapon. For lifters, for a long string of gas valves, for testing all afternoon.'],
  ['life-15s2p-5000', 'Iron phosphate pack 15S2P 5000 mAh', 'h', 'cell-26650-lfp', 15, 2, [6, 5], 420,
    'Heavyweight pack that cannot burn, 140 A at 48 V. As heavy as a LiPo of twice the energy.'],
];

function roundPack([id, name, classes, cell, s, p, [nx, ny], price, say]) {
  const c = ROUND_CELLS[cell];
  const n = s * p;
  const mass = n * c.mass * 1.06 + 0.02;
  return component({
    id, name, kind: 'battery', classes, price, mass: round(mass), say, material: 'steel-mild',
    tough: round(10 + 45 * mass, 2), shock: 1600,
    shape: { form: 'roundpack', d: c.d, h: c.h, at: grid(nx, ny, c.d + 0.6), axis: 'z', lead: s > 10 ? 6 : 4.5,
      colour: c.chemistry === 'life' ? '#2c7a4b' : '#2d5f8f' },
    max: { out: round(c.C * c.Ah * p * 1.8, 2) },
    spec: batterySpec(c.chemistry, { cells: s, parallel: p, Ah: c.Ah * p, C: c.C, R: (s * c.R) / p + 0.0025 }),
  });
}

// ---- loose cells --------------------------------------------------------------------------------

function pouchEntry([mAh, classes]) {
  const c = pouchCell(mAh);
  return component({
    id: `cell-lipo-${mAh}`, name: `Bare LiPo cell ${mAh} mAh`, kind: 'battery', classes, price: round(c.price * 0.85, 2),
    mass: round(c.mass), material: 'cells',
    tough: round(1 + 20 * c.mass, 2), shock: 800,
    say: `One pouch, ${round(c.C * c.Ah, 2)} A. Solder a pack in whatever shape your chassis leaves free. Make: battery does the sums and the wiring.`,
    shape: { form: 'pouch', l: c.l, w: c.w, h: round(c.thick) }, max: { out: round(c.C * c.Ah * 1.8, 2) },
    spec: { ...batterySpec('lipo', { cells: 1, Ah: c.Ah, C: c.C, R: c.R }), bare: true },
  });
}

function roundEntry([id, c]) {
  return component({
    id, name: c.name, kind: 'battery', classes: 'all', price: c.price, mass: c.mass, say: c.say, material: 'steel-mild',
    tough: 14, shock: 1800,
    shape: { form: 'roundpack', d: c.d, h: c.h, at: [[0, 0, 0]], axis: 'z', lead: 2.4,
      colour: { life: '#2c7a4b', nimh: '#8a6a2a' }[c.chemistry] ?? '#7d3b8c' },
    max: { out: round(c.C * c.Ah * 1.8, 2) }, spec: { ...batterySpec(c.chemistry, { cells: 1, Ah: c.Ah, C: c.C, R: c.R }),
      bare: true },
  });
}

// ---- brushless controllers ----------------------------------------------------------------------

// id, name, classes, price, mass, [amps, burst, min V, max V, own supply V, A], shape, say
const ESCS = [
  ['esc-12-3s', 'Brushless ESC 12 A, 3S', 'b', 9, 0.007, [12, 16, 7, 13, 0, 0],
    { l: 24, w: 11, h: 4.5, in: 1.6, out: 1.4, fins: 0, caps: 0 },
    'Seven grams, for one small drive motor. No supply for the receiver on board.'],
  ['esc-20-4s', 'Brushless ESC 20 A, 4S', 'b', 15, 0.013, [20, 30, 7, 17, 5, 1],
    { l: 32, w: 16, h: 6, in: 2, out: 1.8, fins: 0, caps: 0 },
    'Feeds the receiver too. Right for a beetle drive motor or a 2822 weapon.'],
  ['esc-35-6s', 'Brushless ESC 35 A, 6S, bare', 'b', 25, 0.012, [35, 45, 10, 26, 0, 0],
    { l: 33, w: 16, h: 5.5, in: 2.4, out: 2, fins: 0, caps: 0 },
    'Drone controller: three times the current per gram, and it lives on the air blowing over it. Inside a closed robot it cooks.'],
  ['esc-45-6s', 'Brushless ESC 45 A, 6S', 'bf', 34, 0.042, [45, 60, 10, 26, 5, 3],
    { l: 58, w: 25, h: 11, in: 3.2, out: 2.6, fins: 5, caps: 1 },
    'Heat sink and a real 5 V supply. A beetle weapon that has to last, or feather drive.'],
  ['esc-60-6s', 'Brushless ESC 60 A, 6S', 'f', 45, 0.06, [60, 80, 10, 26, 5, 4],
    { l: 62, w: 28, h: 13, in: 3.6, out: 3, fins: 6, caps: 1 },
    'Runs a small feather weapon, or one wheel of a hard-driven one.'],
  ['esc-80-6s', 'Brushless ESC 80 A, 6S', 'f', 58, 0.085, [80, 110, 10, 26, 5, 5],
    { l: 70, w: 34, h: 16, in: 4, out: 3.4, fins: 7, caps: 2 },
    'Matches a 5055 on 6 cells as long as the weapon gets up to speed in a few seconds.'],
  ['esc-60-8s', 'Brushless ESC 60 A, 8S', 'f', 66, 0.068, [60, 85, 10, 34, 5, 4],
    { l: 64, w: 30, h: 14, in: 3.6, out: 3, fins: 6, caps: 2, colour: '#1d2b3d' },
    'As the 60 A, with parts that stand 8 cells.'],
  ['esc-100-8s', 'Brushless ESC 100 A, 8S', 'f', 99, 0.112, [100, 140, 10, 34, 5, 5],
    { l: 78, w: 37, h: 19, in: 4.5, out: 3.6, fins: 7, caps: 2, colour: '#1d2b3d' },
    'Feather weapon controller with some reserve. Give it air or metal to lean on.'],
  ['esc-120-12s', 'Brushless ESC 120 A, 12S', 'fh', 138, 0.155, [120, 170, 18, 51, 0, 0],
    { l: 86, w: 42, h: 22, in: 5, out: 4, fins: 8, caps: 3, colour: '#2f2f33' },
    'For 10 and 12 cells. Its input is isolated: the receiver needs a regulator of its own.'],
  ['esc-200-12s', 'Brushless ESC 200 A, 12S', 'fh', 215, 0.29, [200, 300, 18, 51, 0, 0],
    { l: 110, w: 56, h: 27, in: 6, out: 5, fins: 9, caps: 3, colour: '#2f2f33' },
    'Heavyweight drive, or a feather weapon with no regard for weight. No supply for the receiver.'],
  ['esc-160-24s', 'Brushless ESC 160 A, 24S', 'h', 330, 0.56, [160, 260, 36, 102, 0, 0],
    { l: 128, w: 72, h: 34, in: 6.4, out: 5.4, fins: 10, caps: 4, colour: '#3a2320' },
    'High voltage keeps the current down: 14 kW, and the cables still bend.'],
  ['esc-300-24s', 'Brushless ESC 300 A, 24S', 'h', 520, 0.98, [300, 480, 36, 102, 0, 0],
    { l: 156, w: 86, h: 40, in: 8, out: 7, fins: 11, caps: 5, colour: '#3a2320' },
    'Feeds a 120100 to its limit. A kilogram of copper and aluminium that wants a firm bed and rubber feet.'],
  ['esc-foc-50-12s', 'Field-oriented ESC 50 A, 12S', 'f', 96, 0.092, [50, 120, 10, 55, 5, 1.5],
    { l: 72, w: 42, h: 17, in: 4, out: 3.4, fins: 6, caps: 3, colour: '#20344a' },
    'Measures the motor and turns it smoothly from standstill, under load as well. The controller for brushless drive that must not stutter.'],
];

const ohmOf = (amps, volts) => round((0.11 + volts * 0.0025) / amps);

function escEntry([id, name, classes, price, mass, [amps, burst, minV, maxV, bec, becA], shape, say]) {
  const foc = id.includes('foc');
  return component({
    id, name, kind: 'esc', classes, price, mass, say, material: 'g10', tough: round(2 + 60 * mass, 2),
    shock: shape.fins ? 1400 : 1900,
    shape: { form: 'shrinkesc', phases: 3, ...shape }, max: { in: amps, motor: amps, signal: 5 },
    spec: { type: foc ? 'brushless, field-oriented' : 'brushless', phases: 3, amps, burst, minV, maxV, R: ohmOf(amps, maxV),
      channels: 1, reversible: true, bec, becA, ...(foc ? { sensored: true } : {}) },
  });
}

// ---- controllers for brushed motors -------------------------------------------------------------

const BRUSHED_ESCS = [
  ['escb-2x5', 'Brushed controller, 2 x 5 A, 4S', 'b', 24, 0.009, [5, 9, 6, 17, 5, 1.5, 2],
    { l: 30, w: 18, h: 5, in: 1.6, out: 1.4, fins: 0, caps: 0 },
    'Both sides of a beetle and its receiver from one nine-gram board. Lose it and you stand still.'],
  ['escb-15', 'Brushed controller, 15 A, 6S', 'bf', 21, 0.016, [15, 30, 6, 26, 5, 1.5, 1],
    { l: 34, w: 17, h: 7, in: 2.2, out: 2, fins: 0, caps: 0 },
    'One motor, both directions, brake. Small enough to sit beside the motor it feeds.'],
  ['escb-30', 'Brushed controller, 30 A, 8S', 'f', 44, 0.052, [30, 70, 7, 34, 5, 2, 1],
    { l: 56, w: 30, h: 13, in: 3.4, out: 3, fins: 6, caps: 1 },
    'For drill motors and 36 mm gearmotors. Holds a stall for about five seconds.'],
  ['escb-2x25', 'Brushed controller, 2 x 25 A, 6S', 'f', 78, 0.078, [25, 50, 6, 30, 5, 1, 2],
    { l: 70, w: 52, h: 16, in: 4, out: 3, fins: 7, caps: 2, colour: '#16321f' },
    'Tank steering in one box, with a brake that gives current back to the battery. Dual drill motors ask a bit too much of it.'],
  ['escb-2x60', 'Brushed controller, 2 x 60 A, 8S', 'fh', 176, 0.24, [60, 120, 6, 34, 5, 1, 2],
    { l: 96, w: 76, h: 26, in: 5.4, out: 4.4, fins: 9, caps: 3, colour: '#16321f' },
    'Stops being the weak spot. For big brushed drive in a feather, or a small heavyweight.'],
  ['escb-150', 'Brushed controller, 150 A, 12S', 'h', 385, 0.86, [150, 300, 12, 54, 0, 0, 1],
    { l: 150, w: 88, h: 42, in: 7, out: 7, fins: 11, caps: 4, colour: '#16321f' },
    'One heavyweight motor, stalled for as long as its brushes last.'],
];

function brushedEsc([id, name, classes, price, mass, [amps, burst, minV, maxV, bec, becA, channels], shape, say]) {
  const max = { in: amps * channels, motor: amps, motor2: amps, signal: 5, signal2: 5 };
  return component({
    id, name, kind: 'esc', classes, price, mass, say, material: 'g10', tough: round(2 + 60 * mass, 2),
    shock: shape.fins ? 1500 : 1900,
    shape: { form: 'shrinkesc', phases: 2, ...(channels > 1 ? { motors: channels } : {}), ...shape }, max,
    spec: { type: 'brushed', phases: 2, amps, burst, minV, maxV, R: round(1.4 * ohmOf(amps, maxV)), channels,
      reversible: true, bec, becA },
  });
}

// Four controllers on one bare board: a drone part. Motors leave at the corners, plugs stand in the middle.
const corner = (sx, sy) => ({ type: 'phase', at: [sx * 15.4, sy * 10.4], n: 3, pitch: 3.4, dir: [sx, 0, 0] });
const fourInOne = (chip) => ({
  form: 'board', l: 38, w: 38, t: 1.8, h: 8, colour: '#16181c',
  chips: [[-8, 10, 5, 6, 1.2], [8, 10, 5, 6, 1.2], [-8, -10, 5, 6, 1.2], [8, -10, 5, 6, 1.2], [-8, 3, 5, 6, 1.2],
    [8, 3, 5, 6, 1.2], [8, -3.4, chip, chip, 1]],
  caps: [], holes: [[-15.25, 15.25], [15.25, 15.25], [-15.25, -15.25],
    [15.25, -15.25]].map(([x, y]) => [x * 1.08, y * 1.08, 1.6]),
  pads: { in: { type: 'dc', at: [-17.2, 0], n: 2, pitch: 5, dir: [-1, 0, 0] }, motor: corner(1, 1), motor2: corner(1, -1),
    motor3: corner(-1, 1), motor4: corner(-1, -1) },
  pins: Object.fromEntries([0, 1, 2, 3].map((i) => [i ? `signal${i + 1}` : 'signal',
    { type: 'signal', at: [-3.8 + i * 2.6, -3], n: 3, pitch: 2.54, tall: 5 }])),
});

const BOARDS = [
  ['esc-4in1-25-6s', 'Four brushless ESCs on a board, 25 A, 6S', 'b', 46, 0.014, [25, 35, 10, 26, 5, 1.5], fourInOne(6),
    'All-wheel brushless drive for 14 g. One hit in the wrong place and all four wheels stop.'],
  ['esc-4in1-45-8s', 'Four brushless ESCs on a board, 45 A, 8S', 'f', 92, 0.021, [45, 60, 10, 34, 0, 0], fourInOne(7),
    'Feather drive for the weight of a bolt. Bare, so no swarf near it, no hard knocks, and heat has nowhere to go.'],
];

function boardEsc([id, name, classes, price, mass, [amps, burst, minV, maxV, bec, becA], shape, say]) {
  return component({
    id, name, kind: 'esc', classes, price, mass, say, material: 'g10', tough: 2, shock: 1000, shape,
    max: { in: amps * 3, all: amps, signal: 3, signal2: 3, signal3: 3, signal4: 3 },
    spec: { type: 'brushless', phases: 3, amps, burst, minV, maxV, R: ohmOf(amps, maxV), channels: 4, reversible: true, bec,
      becA },
  });
}

// ---- receivers and supplies ---------------------------------------------------------------------

const receiver = (id, name, classes, ch, mass, price, shape, say) => component({
  id, name, kind: 'receiver', classes, price, mass, say, material: 'abs', tough: 1.5 + mass * 60, shock: 1800,
  shape: { form: 'receiver', ch, ...shape },
  max: { all: 5 }, spec: { channels: ch, volts: 5, minV: 3.8, maxV: 8.6, amps: 0.08 },
});

const bec = (id, name, classes, [volts, amps, minV, maxV], mass, price, shape, say) => component({
  id, name, kind: 'bec', classes, price, mass, say, material: 'g10', tough: round(1 + mass * 60, 2), shock: 1800,
  shape: { form: 'board', t: 1.6, colour: '#173f2c', ...shape,
    chips: [[-shape.l * 0.2, 0, shape.w * 0.42, shape.w * 0.42, shape.h * 0.62],
      [shape.l * 0.12, -shape.w * 0.14, 4, 4, 1.4]],
    caps: [[shape.l * 0.16, shape.w * 0.22, Math.min(6, shape.w * 0.3), shape.h * 0.7]], holes: [],
    pads: { in: { type: 'dc', at: [-shape.l / 2 + 3.2, 0], n: 2, pitch: shape.w * 0.4, dir: [-1, 0, 0] },
      out: { type: 'dc', at: [shape.l / 2 - 3.2, 0], n: 2, pitch: shape.w * 0.4, dir: [1, 0, 0] } } },
  max: { in: amps, out: amps }, spec: { volts, out: volts, amps, minV, maxV, eff: 0.88 },
});

const CONTROL = [
  receiver('rx-4', 'Receiver, 4 channels', 'b', 4, 0.005, 16, { l: 30, w: 18, h: 9 },
    'Steering, throttle, weapon and one spare.'),
  receiver('rx-6', 'Receiver, 6 channels', 'bf', 6, 0.0095, 22, { l: 42, w: 26, h: 14 },
    'Enough for four wheels and two weapons. Runs on 5 V from a controller or a regulator.'),
  receiver('rx-10', 'Receiver, 10 channels', 'all', 10, 0.017, 38, { l: 48, w: 38, h: 14 },
    'For machines with many joints. Case and sockets take a harder knock than the small ones.'),
  bec('bec-5v-3a', 'Regulator 5 V 3 A, 6S', 'bf', [5, 3, 6.5, 27], 0.007, 7, { l: 26, w: 14, h: 6 },
    'Runs a receiver and a couple of small servos.'),
  bec('bec-5v-6a-hv', 'Regulator 5 V 6 A, 24S', 'fh', [5, 6, 12, 105], 0.028, 24, { l: 48, w: 26, h: 13 },
    'Takes whatever battery you have. The one to use with controllers that have no supply of their own.'),
  bec('bec-7v4-12a', 'Regulator 7.4 V 12 A, 12S', 'f', [7.4, 12, 10, 52], 0.046, 32, { l: 60, w: 32, h: 16 },
    'For strong servos. A receiver takes 7.4 V as well, so one of these can feed both.'),
  bec('bec-12v-15a', 'Regulator 12 V 15 A, 24S', 'fh', [12, 15, 16, 105], 0.11, 48, { l: 82, w: 44, h: 22 },
    '12 V for relays, gas valves, lights and the 180 kg servo. It burns a receiver.'),
];

// ---- switches, fuses, distribution --------------------------------------------------------------

const LINKS = [
  ['link-xt30', 'Removable link, XT30', 'b', 3, 0.006, 30, { l: 22, w: 12, h: 7, lead: 2.4, colour: '#d8a21a' },
    'Loop of wire on a plug. Pull it and the robot is dead. For small beetles.'],
  ['link-xt60', 'Removable link, XT60', 'bf', 5, 0.013, 60, { l: 30, w: 16, h: 8.5, lead: 3.4, colour: '#d8a21a' },
    'The usual link. 60 A all day, 120 for a spin-up.'],
  ['link-xt90', 'Removable link, XT90', 'f', 9, 0.028, 90, { l: 38, w: 21, h: 10.5, lead: 4.5, colour: '#d8a21a' },
    'For feathers with a weapon over 2 kW. Put it where a hand reaches it and a blade does not.'],
  ['link-xt150', 'Removable link, 150 A', 'h', 16, 0.062, 150, { l: 46, w: 27, h: 14, lead: 6, colour: '#2c4f86' },
    'Heavyweight link. Two in parallel for the largest weapons.'],
];

const linkEntry = ([id, name, classes, price, mass, amps, shape, say]) => component({
  id, name, kind: 'switch', classes, price, mass, say, material: 'nylon66', tough: round(4 + mass * 100, 2), shock: 2200,
  shape: { form: 'linkplug', ...shape }, max: { in: amps * 2, out: amps * 2 },
  spec: { type: 'link', amps, burst: amps * 2, R: round(0.03 / amps), maxV: 110, removable: true },
});

const CIRCUIT = [
  component({ id: 'switch-screw-60', name: 'Screw switch, 60 A', kind: 'switch', classes: 'bf', price: 12, mass: 0.011,
    material: 'g10', tough: 12, shock: 3000,
    say: 'Turned on with a hex key through a small hole in the lid. Never opens by itself.',
    shape: { form: 'screwswitch', l: 26, w: 16, h: 9, lead: 3.2 }, max: { in: 100, out: 100 },
    spec: { type: 'screw', amps: 60, burst: 120, R: 0.0004, maxV: 60 } }),
  component({ id: 'switch-screw-120', name: 'Screw switch, 120 A', kind: 'switch', classes: 'fh', price: 21, mass: 0.026,
    material: 'g10', tough: 25, shock: 3000,
    say: 'Copper blocks and an M5 screw. Slower to open than a link, much harder to knock out.',
    shape: { form: 'screwswitch', l: 34, w: 23, h: 12, lead: 4.5 }, max: { in: 220, out: 220 },
    spec: { type: 'screw', amps: 120, burst: 240, R: 0.00022, maxV: 110 } }),
  component({ id: 'switch-key-300', name: 'Battery isolator with key, 300 A', kind: 'switch', classes: 'h', price: 34,
    mass: 0.21, material: 'nylon66', tough: 40, shock: 1500,
    say: 'Boat battery switch. Big, cheap for its current, and the red key sticks out of the armour.',
    shape: { form: 'keyswitch', l: 75, w: 52, h: 38, lead: 8.4 }, max: { in: 600, out: 600 },
    spec: { type: 'key', amps: 300, burst: 700, R: 0.00012, maxV: 110, removable: true } }),
  ...[[60, 'bf', 4, 0.012, { l: 46, w: 22, h: 12, lead: 3.4 }], [125, 'f', 7, 0.026, { l: 60, w: 30, h: 16, lead: 5 }],
    [300, 'h', 15, 0.075, { l: 84, w: 38, h: 22, lead: 8.4 }]].map(([amps, classes, price, mass, shape]) => component({
    id: `fuse-${amps}`, name: `Strip fuse, ${amps} A, slow`, kind: 'fuse', classes, price, mass, material: 'nylon66',
    tough: 5 + mass * 90, shock: 2500,
    say: `Carries twice its rating for a few seconds and lets go before the cable burns. A shorted motor then costs you the ${amps > 100 ? 'weapon' : 'branch'}, not the robot.`,
    shape: { form: 'stripfuse', ...shape }, max: { in: amps, out: amps },
    spec: { amps, seconds: 4, R: round(0.045 / amps), maxV: amps > 200 ? 110 : 60 },
  })),
  component({ id: 'pdb-mini', name: 'Small power board, 4 outputs', kind: 'pdb', classes: 'b', price: 6, mass: 0.006,
    material: 'g10', tough: 2, shock: 1800,
    say: 'Copper sheet with pads. Saves a fat knot of soldered wires in a beetle. 50 A altogether.',
    shape: boardWithOutputs({ l: 30, w: 26, n: 4, pitch: 3 }), max: { in: 50, all: 25 },
    spec: { amps: 50, R: 0.0003, maxV: 30, outputs: 4 } }),
  component({ id: 'pdb-6', name: 'Power board, 6 outputs', kind: 'pdb', classes: 'f', price: 14, mass: 0.022, material: 'g10',
    tough: 4, shock: 1800,
    say: 'Heavy copper on both sides, 130 A in, 60 A per output. Every joint can be reached with an iron.',
    shape: boardWithOutputs({ l: 56, w: 50, n: 6, pitch: 5 }), max: { in: 130, all: 60 },
    spec: { amps: 130, R: 0.00018, maxV: 60, outputs: 6 } }),
  component({ id: 'busbar-6', name: 'Bus bars on a block, 6 outputs', kind: 'pdb', classes: 'h', price: 38, mass: 0.34,
    material: 'copper', tough: 60, shock: 1500,
    say: 'Two copper bars with M6 studs. 400 A, and cables can be changed with a spanner between fights.',
    shape: busbar(), max: { in: 400, all: 200 }, spec: { amps: 400, R: 0.00005, maxV: 110, outputs: 6 } }),
  component({ id: 'terminal-5', name: 'Lever terminal, 5-way', kind: 'pdb', classes: 'all', price: 1, mass: 0.004,
    material: 'pc', tough: 1, shock: 700,
    say: 'Joins thin wires without solder. 20 A, and it lets go under a hard knock. One pole: use a pair.',
    shape: { form: 'board', l: 24, w: 19, t: 6, h: 9, colour: '#c77a24', chips: [], caps: [], holes: [],
      pads: Object.fromEntries([['in', -6], ['out1', -2], ['out2', 2],
        ['out3', 6]].map(([name, y], i) => [name, { type: 'dc', at: [i ? 10.4 : -10.4, i ? y : 0], n: 1, pitch: 3,
        dir: [i ? 1 : -1, 0, 0] }])) },
    max: { all: 20 }, spec: { type: 'terminal', amps: 20, R: 0.001, maxV: 110, outputs: 3 } }),
  ...[['light-red', 'Power light, red', '#ff3b2a'], ['light-white', 'Light bar, white', '#f3f7ff'],
    ['light-blue', 'Light bar, blue', '#3c7dff'], ['light-green', 'Light bar, green', '#39d65c']].map(([id, name, colour],
    i) => component({
    id, name, kind: 'light', classes: 'all', price: 3, mass: 0.004, material: 'pc', tough: 1, shock: 2500,
    say: i ? 'Does nothing for you except look good. Any voltage from 5 to 60.'
      : 'Shows that the machine is live. Most real events insist on one.',
    shape: { form: 'lightbar', l: i ? 60 : 24, w: 8, h: 6, colour }, max: { in: 1 },
    spec: { volts: 12, watts: i ? 3 : 1, minV: 5, maxV: 60, colour },
  })),
];

function boardWithOutputs({ l, w, n, pitch }) {
  const perSide = n / 2;
  const outs = Array.from({ length: n }, (_, i) => {
    const side = i < perSide ? 1 : -1;
    const x = ((i % perSide) - (perSide - 1) / 2) * (l / (perSide + 0.4)) + l * 0.06;
    return [`out${i + 1}`, { type: 'dc', at: [x, side * (w / 2 - pitch * 0.5)], n: 2, pitch, dir: [0, side, 0],
      along: 'x' }];
  });
  return {
    form: 'board', l, w, t: 2, h: 4, colour: '#1a1c20', chips: [], caps: [],
    holes: [[-l / 2 + 3, w / 2 - 3, 1.6], [l / 2 - 3, w / 2 - 3, 1.6], [-l / 2 + 3, -w / 2 + 3, 1.6],
    [l / 2 - 3, -w / 2 + 3, 1.6]],
    pads: { in: { type: 'dc', at: [-l / 2 + 4, 0], n: 2, pitch: pitch * 1.7, dir: [-1, 0, 0], size: pitch * 1.1 },
      ...Object.fromEntries(outs) },
  };
}

function busbar() {
  const outs = Array.from({ length: 6 }, (_, i) => [`out${i + 1}`,
    { type: 'dc', at: [-30 + i * 20, 0], n: 2, pitch: 32, d: 6, tall: 9, dir: [0, 1, 0] }]);
  return {
    form: 'board', l: 150, w: 60, t: 14, h: 26, colour: '#7a1f1b', caps: [], holes: [[-70, 0, 3], [70, 0, 3]],
    chips: [[0, 16, 136, 14, 3, 'copper'], [0, -16, 136, 14, 3, 'copper']],
    posts: { in: { type: 'dc', at: [-52, 0], n: 2, pitch: 32, d: 8, tall: 9, dir: [-1, 0, 0] },
      ...Object.fromEntries(outs) },
  };
}

// ---- loose parts: build any circuit you like ----------------------------------------------------

const part = (id, name, classes, price, mass, shape, spec, max, say, more = {}) => component({
  id, name, kind: 'extra', classes, price, mass, say, material: 'abs', tough: round(1 + mass * 80, 2), shock: 1600, shape,
  spec, max, ...more,
});
const twoPole = { in: [[-1, 0.28], [-1, -0.28]], out: [[1, 0.28], [1, -0.28]] };

const sensor = (id, name, price, mass, type, reads, say) => part(id, name, 'all', price, mass, {
  form: 'board', l: 24, w: 16, t: 1.6, h: 10.6, colour: '#1d3f78', caps: [], chips: [[4, 0, 5, 5, 1.4], [-3, 4, 3, 2, 1]],
  holes: [[9.6, 5.6, 1.3], [9.6, -5.6, 1.3]],
  pins: { signal: { type: 'signal', at: [-9.6, 0], n: 3, pitch: 2.54, tall: 7 } },
}, { type: `sensor ${type}`, reads, volts: 5, amps: 0.02 }, { signal: 0.1 }, say, { shock: 1200 });

// The lens looks along the long side of the board, out of its +X end. What the figures mean: sim/eyes.js.
const SMART_CAM = {
  form: 'camera', l: 30, w: 24, t: 1.6, colour: '#16324a', caps: [], chips: [[-1, 5, 7, 7, 1.4], [-1, -5, 5, 4, 1]], holes: [[-12.4, 9.4, 2.2], [-12.4, -9.4, 2.2]],
  pins: { signal: { type: 'signal', at: [-10.5, 0], n: 3, pitch: 2.54, tall: 7 } }, head: { x: 4, l: 11, w: 15, h: 14 }, lens: { d: 9, out: 4.5 },
};

const LOOSE = [
  part('relay-rc-30', 'Relay on a board, 30 A, switched by a receiver', 'bf', 9, 0.022,
    { form: 'board', l: 46, w: 24, t: 1.6, h: 19, colour: '#1d3f78', caps: [], holes: [], chips: [[2, 0, 19, 16, 15.6]],
    pads: { in: { type: 'dc', at: [-20.6, 6], n: 2, pitch: 6, dir: [-1, 0, 0] },
      out: { type: 'dc', at: [20.6, 0], n: 2, pitch: 7, dir: [1, 0, 0] } },
      pins: { signal: { type: 'signal', at: [-16, -7], n: 3, pitch: 2.54, tall: 7 } } },
  { type: 'relay', amps: 30, burst: 45, R: 0.0025, coilV: 5, coilOhm: 70, maxV: 32, passes: true },
  { in: 30, out: 30, signal: 0.1 },
  'On or off from one channel. Runs a brushed weapon in one direction for a third of the price of a controller. Contacts can weld shut.',
  { shock: 900 }),
  part('relay-bare-20', 'Bare relay, 20 A, 12 V coil', 'f', 11, 0.038,
    { form: 'leaded', style: 'cube', l: 30, w: 28, h: 25, legs: { in: [[-1, 0.3], [-1, -0.3]], out: [[1, 0.3], [1, -0.3]],
    coil: [[-1, 0.08], [-1, -0.08]] }, types: { coil: 'signal' } },
    { type: 'relay', amps: 20, burst: 40, R: 0.004, coilV: 12, coilOhm: 90, maxV: 32, passes: true },
    { in: 20, out: 20, coil: 0.2 },
    'Needs 12 V on its coil from something else that switches, such as a MOSFET or a limit switch. Two of them reverse a motor.',
    { shock: 700 }),
  part('contactor-100', 'Contactor, 100 A, 12 V coil', 'fh', 32, 0.27, { form: 'contactor', l: 62, w: 46, h: 54, stud: 6 },
    { type: 'contactor relay', amps: 100, burst: 300, R: 0.0006, coilV: 12, coilOhm: 18, maxV: 60, passes: true },
    { in: 200, out: 200, coil: 0.7 },
    'A relay for real current: full battery straight onto a big brushed weapon motor. Shock can bounce it open.',
    { tough: 45, shock: 450, material: 'steel-mild' }),
  part('contactor-400', 'Contactor, 400 A, 24 V coil', 'h', 74, 0.68, { form: 'contactor', l: 88, w: 64, h: 82, stud: 10 },
    { type: 'contactor relay', amps: 400, burst: 1000, R: 0.0002, coilV: 24, coilOhm: 32, maxV: 110, passes: true },
    { in: 800, out: 800, coil: 0.8 },
    'Fork-lift part. Starts heavyweight weapon motors directly and makes the lights dim.',
    { tough: 90, shock: 400, material: 'steel-mild' }),
  part('mosfet-rc-30', 'MOSFET switch, 30 A, switched by a receiver', 'bf', 13, 0.009,
    { form: 'board', l: 34, w: 18, t: 1.6, h: 9, colour: '#173f2c', caps: [], holes: [],
    chips: [[4, 4, 6, 6, 1.6], [4, -4, 6, 6, 1.6]],
    pads: { in: { type: 'dc', at: [-14.6, 3.4], n: 2, pitch: 5, dir: [-1, 0, 0] },
      out: { type: 'dc', at: [14.6, 0], n: 2, pitch: 6, dir: [1, 0, 0] } },
      pins: { signal: { type: 'signal', at: [-10, -5.6], n: 3, pitch: 2.54, tall: 5.4 } } },
  { type: 'mosfet', amps: 30, burst: 70, R: 0.0018, maxV: 40, passes: true }, { in: 30, out: 30, signal: 0.1 },
  'Solid switch: nothing to bounce or weld. For gas valves, pumps, coils and single-direction motors. Put a diode across motors.',
  { shock: 3000 }),
  part('mosfet-rc-120', 'MOSFET switch, 120 A, switched by a receiver', 'fh', 39, 0.048,
    { form: 'board', l: 60, w: 36, t: 2, h: 15, colour: '#173f2c', caps: [[-12, 9, 9, 12.5]], holes: [],
    chips: [[6, 10, 9, 9, 3], [6, 0, 9, 9, 3], [6, -10, 9, 9, 3], [17, 10, 9, 9, 3], [17, 0, 9, 9, 3], [17, -10, 9, 9, 3]],
    pads: { in: { type: 'dc', at: [-26, 0], n: 2, pitch: 12, dir: [-1, 0, 0] },
      out: { type: 'dc', at: [26.4, 0], n: 2, pitch: 14, dir: [1, 0, 0] } },
      pins: { signal: { type: 'signal', at: [-14, -14], n: 3, pitch: 2.54, tall: 7 } } },
  { type: 'mosfet', amps: 120, burst: 300, R: 0.0005, maxV: 60, passes: true }, { in: 120, out: 120, signal: 0.1 },
  'Switches a brushed weapon motor hard on. No soft start, so the first tenth of a second is a short circuit.',
  { shock: 2600 }),
  ...[[1000, 35, 'bf', 1.2, 0.006, [26, 13]], [2200, 63, 'fh', 3.5, 0.022, [40, 19]],
    [10000, 63, 'h', 14, 0.085, [68, 36]]].map(([uF, maxV, classes, price, mass, [l, d]]) => part(`cap-${uF}-${maxV}v`,
    `Capacitor ${uF} uF ${maxV} V`, classes, price, mass, { form: 'leaded', style: 'can', l, w: d, h: d,
      legs: { out: [[1, 0.2], [1, -0.2]] } }, { type: 'capacitor', uF, maxV, esr: round(0.018 * Math.sqrt(1000 / uF)) },
      { out: uF / 25 },
    'Solder it across a supply: it lends a blink of current when the pack sags and swallows a blink of braking.',
    { shock: 1500, material: 'al5052' })),
  part('supercap-16v-58f', 'Supercapacitor block, 16 V 58 F', 'fh', 88, 0.62,
    { form: 'leaded', style: 'block', l: 118, w: 52, h: 60, legs: { out: [[1, 0.25], [1, -0.25]] }, colour: '#24262b' },
    { type: 'capacitor', farad: 58, maxV: 16.2, esr: 0.022, J: 7400 }, { out: 500 },
    '7 kJ that comes out in a second. Charge it before the bell for one enormous push. It arrives empty: the battery fills it.',
    { tough: 40, shock: 900, material: 'al6061' }),
  part('diode-40', 'Schottky diode, 40 A 60 V', 'bf', 2, 0.006,
    { form: 'leaded', style: 'tab', l: 16, w: 10, h: 4.5, legs: { a: [[1, 0.25]], k: [[1, -0.25]] } },
    { type: 'diode', amps: 40, drop: 0.5, maxV: 60, passes: true }, { all: 40 },
    'Lets current through from a to k only. Across a brushed motor behind a relay it saves the contacts, between two packs it keeps one from feeding the other.',
    { shock: 5000 }),
  part('diode-200', 'Diode module, 200 A 100 V', 'h', 19, 0.09,
    { form: 'leaded', style: 'block', l: 62, w: 34, h: 28, legs: { a: [[-1, 0]], k: [[1, 0]] }, colour: '#24262b' },
    { type: 'diode', amps: 200, drop: 0.75, maxV: 100, passes: true }, { all: 200 },
    'The same for heavyweight currents. Bolt it to metal: at full load it makes 150 W of heat.', { shock: 3000 }),
  ...[['0r1', 0.1, 50], ['1r', 1, 50], ['10r', 10, 50]].map(([name, ohm, watts]) =>
    part(`resistor-${name}`, `Power resistor ${ohm} ohm, ${watts} W`, 'all', 3, 0.033,
    { form: 'leaded', style: 'block', l: 50, w: 28, h: 16, legs: { a: [[-1, 0]], b: [[1, 0]] } },
    { type: 'resistor', ohm, watts, passes: true }, { all: round(Math.sqrt(watts / ohm), 2) },
    { 0.1: 'In series with a stalled motor or an empty capacitor it takes the edge off the current.',
      1: 'Soft start for a relay-driven motor: resistor first, contactor a moment later.',
      10: 'Pre-charge resistor. Fills the capacitors of big controllers without the bang.' }[ohm],
      { shock: 4000, material: 'al6061' })),
  part('limit-switch', 'Limit switch with lever, opens when pressed', 'all', 2, 0.003,
    { form: 'microswitch', l: 20, w: 6.4, h: 14 }, { type: 'limit switch', amps: 10, R: 0.012, normally: 'closed', maxV: 60,
    passes: true }, { all: 10 },
    'In the lead of a small motor it stops the joint at the end of its travel. Watches the nearest hinge or slide.',
    { shock: 900 }),
  part('limit-switch-no', 'Limit switch with lever, closes when pressed', 'all', 2, 0.003,
    { form: 'microswitch', l: 20, w: 6.4, h: 14, colour: '#7a2320' },
    { type: 'limit switch', amps: 10, R: 0.012, normally: 'open', maxV: 60, passes: true }, { all: 10 },
    'Makes contact when something leans on it. A bumper that fires a latch without asking the driver.', { shock: 900 }),
  sensor('sensor-gyro', 'Gyro and accelerometer', 8, 0.003, 'gyro', 'turn rate, tilt and shock',
    'Three axes of each. The driver program knows heading and tilt already; this is for circuits that should react by themselves.'),
  sensor('sensor-distance', 'Laser distance sensor, 2 m', 12, 0.003, 'distance', 'distance to whatever is in front',
    'Points along its short side. Trips a latch or ram the moment something is close enough.'),
  sensor('sensor-hall', 'Hall speed sensor', 4, 0.002, 'hall', 'a pulse for each magnet that passes',
    'One magnet on the rotor and it counts turns.'),
  sensor('sensor-temp', 'Temperature sensor', 3, 0.002, 'temperature', 'degrees Celsius',
    'Glue it to a motor to know when to let it rest.'),
  sensor('sensor-current', 'Current sensor, 200 A', 11, 0.006, 'current', 'ampere through the cable in its ring',
    'Tells a jammed weapon from a spinning one.'),
  part('cam-smart', 'Camera with its own small computer', 'all', 48, 0.017, SMART_CAM,
    { type: 'sensor camera', reads: 'the other robot, its rotors and loose pieces: direction and distance', volts: 5, amps: 0.25, fov: 70, px: [160, 120],
      fps: 20, late: 0.09, lens: lensOf(SMART_CAM) }, { signal: 0.5 },
    'Looks along its long side, 70 degrees wide, 20 pictures a second, and says where the other robot is after 0.09 s: twice as soon as you see it from outside. What stands in front of the lens hides it, your own weapon too. One signal lead to the receiver feeds it and brings what it sees.',
    { shock: 900 }),
  part('mcu-small', 'Microcontroller board, 8 pins', 'all', 9, 0.005,
    { form: 'board', l: 35, w: 18, t: 1.6, colour: '#0f5f63', caps: [],
    chips: [[2, 0, 8, 8, 1.4], [12, 0, 4, 7, 2.6], [-8, 0, 3, 3, 1]], holes: [],
    pins: Object.fromEntries([['power', -13.4, -5.2], ['ch1', -5.4, -7.4], ['ch2', 3, -7.4], ['ch3', 11.2, -7.4],
      ['ch4', -5.4, 7.4], ['ch5', 3, 7.4], ['ch6', 11.2, 7.4]].map(([name, x, y]) =>
      [name, { type: 'signal', at: [x, y], n: 3, pitch: 2.54, tall: 7, along: 'x' }])) },
  { type: 'microcontroller', volts: 5, amps: 0.05, channels: 6 }, { all: 0.5 },
  'A second receiver. It can\'t hold a program yet. Its pins go to controllers, servos and valves like those of a receiver, so half the machine can live on when the receiver is gone.',
  { shock: 2200 }),
];

export const ELECTRICS = [
  ...PACKS.map(lipoPack), ...ROUND_PACKS.map(roundPack),
  ...[[450, 'b'], [850, 'b'], [1300, 'bf'], [2200, 'f'], [3300, 'f'], [5000, 'h'], [8000, 'h']].map(pouchEntry),
  ...Object.entries(ROUND_CELLS).map(roundEntry),
  ...ESCS.map(escEntry), ...BOARDS.map(boardEsc), ...BRUSHED_ESCS.map(brushedEsc), ...CONTROL, ...LINKS.map(linkEntry),
  ...CIRCUIT, ...LOOSE,
];
