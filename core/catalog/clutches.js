// Clutches and brakes that a coil works: small ones for the ring, one pair for the yard. All of them are used the same way as the
// clutch of a car and the disc in its hub (core/drives/gearbox.js); what is different is the current.
import { component } from './build.js';

/*
 * What a coil can hold: the field pulls the armature with B2 / (2 mu0) = 440 kN/m2 at 1.05 T on about half of the ring, on dry
 * lining (0.35) at two thirds of the outer radius. 84 mm: 440 x 2800 mm2 x 0.35 x 0.029 m = 12 N m for each of the two to three
 * times the field goes through the slotted rotor. 30 N m and 1 kg is what the clutch of a ride-on mower comes to (108 N m, 3.6 kg).
 * ms: until the field stands and the plate has come across. kg: the iron at the lining that takes the heat.
 */
const ROWS = [
  // id, name, N m, bore, outside, long, square, bolt, W, ms, kg, kg at the lining, $, class
  ['clutch-em-12-30', 'clutch', 30, 12, 84, 38, 80, 5, 40, 35, 1.0, 0.55, 95, 'f'],
  ['clutch-em-15-80', 'clutch', 80, 15, 118, 46, 112, 6, 60, 50, 2.7, 1.5, 165, 'fh'],
  ['clutch-em-25-200', 'clutch', 200, 25, 164, 58, 156, 8, 90, 80, 7.0, 4.0, 320, 'h'],
  ['brake-em-12-20', 'brake', 20, 12, 76, 27, 74, 5, 30, 25, 0.62, 0.34, 62, 'f'],
  ['brake-em-20-80', 'brake', 80, 20, 122, 37, 116, 6, 50, 45, 2.2, 1.2, 135, 'fh'],
  ['brake-hold-12-10', 'hold', 10, 12, 86, 40, 82, 5, 25, 40, 1.1, 0.3, 80, 'f'],
  ['brake-hold-20-60', 'hold', 60, 20, 146, 60, 140, 8, 55, 70, 5.2, 1.7, 190, 'h'],
];
const YARD_ROWS = [
  ['clutch-em-60-600', 'clutch', 600, 60, 262, 96, 250, 12, 130, 130, 24, 14, 740, null],
  ['brake-em-60-600', 'brake', 600, 60, 262, 72, 250, 12, 110, 120, 18, 10, 560, null],
];

const SAY = {
  clutch: () => 'Joins two shafts that meet in it, and lets go again, on order. One turns while the other stands: a flywheel that keeps its speed, a disc that spins up while the wheels fight. Bolt its flange to the frame, a shaft end from each side. Without current it is open. While it slips it gets hot.',
  brake: () => 'Stops the shaft in it against the frame, on order. Bolt its flange to what carries the shaft. Without current it lets go.',
  hold: () => 'Springs hold the shaft in it as long as there is no current; an order lets it go. For an arm that has to stay where it is when the battery is out. It holds little for its weight and is not made for stopping things that spin.',
};
const NAME = { clutch: 'Clutch with a coil', brake: 'Brake with a coil', hold: 'Brake held shut by springs' };
const DOES = { clutch: 'couple uncouple slip flywheel electromagnetic dog', brake: 'stop slow hold electromagnetic', hold: 'hold lock parking electromagnetic' };

/** What turns with its two shafts though the clutch is bolted to the frame, kg m2: the rotor (a third of its weight) and the armature with its hub (a fifth). */
const halves = (mass, od, does) => [does === 'clutch' ? 0.3 * mass * (0.00038 * od) ** 2 : 0, 0.2 * mass * (0.0003 * od) ** 2].map((x) => Number(x.toPrecision(3)));

function row([id, does, Nm, d, od, w, side, bolt, watts, ms, mass, kg, price, classes]) {
  const hold = does === 'hold', group = hold ? 'brake' : does;
  return {
    id, name: `${NAME[does]}, ${d} mm shaft${does === 'clutch' ? 's' : ''}, ${Nm} N·m`, kind: group, price, mass, say: SAY[does](), does: DOES[does],
    material: 'steel-4130', tough: Math.round(30 + mass * 90), shock: 4000,
    shape: { form: 'emclutch', d, od, w, side, bolt, does },
    spec: { group, Nm, d, od, w, watts, minV: 10, maxV: 105, ms, kg, halves: halves(mass, od, does), ...(does === 'clutch' ? null : { brake: { lag: ms / 1000, kg, shut: hold } }) },
    max: { power: 15, signal: 2 }, ...(classes ? { classes } : { suits: [250, 3000], needs: [group] }),
  };
}

export const COILED = ROWS.map((r) => component(row(r)));
export const COILED_YARD = YARD_ROWS.map(row);                          // yard.js makes entries of them
