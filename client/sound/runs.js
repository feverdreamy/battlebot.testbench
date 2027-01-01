// All machines that keep running, by the name they are asked for.
// of the class · start numbers it begins with · db how loud it is at work, in LUFS, `reach` metres away · group which slider it hangs on
//   work   what it is told in a short piece of its work (for play(name, { seconds })), u goes from 0 to 1 · slow  heavy to work out
import { ease, gain } from './dsp.js';
import { Drill, Grinder, Rub, Sizzle, Spray } from './runs/tools.js';
import { Fire, Jet, Mig, Tig } from './runs/arcs.js';
import { Bandsaw, Compressor, Hydraulics, Lathe, Mill, Printer } from './runs/machines.js';
import { Roll, Scrape, Servo, Tracks, Tyres, Winch } from './runs/moving.js';
import { Drive, Rotor } from './runs/motors.js';
import { Engine } from './runs/engine.js';
import { Air, Lamps, Rain } from './runs/beds.js';

// there and back: down on the piece for most of the time, up again at the end
const dab = (u, a = 0.18, b = 0.82) => (u < a || u > b ? 0 : ease((u - a) / 0.05) * ease((b - u) / 0.04));
const there = (u, a = 0.15, b = 0.85) => ease(u / a) * ease((1 - u) / (1 - b));

export const RUNS = {
  // hand tools
  drill: { of: Drill, db: -25, reach: 2, group: 'work', work: (u) => ({ on: u < 0.9, touch: dab(u, 0.14, 0.8) * (0.7 + 0.3 * u) }) },
  driving: {
    of: Drill, start: { cut: 0, rpm: 1500 }, db: -27, reach: 2, group: 'work',
    work: (u) => ({ on: u < 0.92, touch: ease(u * 1.3), slip: u > 0.74 && u < 0.92 ? 1 : 0 })
  },
  grinder: { of: Grinder, db: -20, reach: 2, group: 'work', work: (u) => ({ on: u < 0.84, touch: dab(u, 0.2, 0.8) }) },
  file: {
    of: Rub, start: { tool: 'file', pitch: 0.0008 }, db: -30, reach: 2, group: 'work',
    work: (u, s) => ({ stroke: Math.max(0, Math.sin(u * s * 8.4)) * 0.6 })
  },
  hacksaw: {
    of: Rub, start: { tool: 'saw', pitch: 0.00105 }, db: -29, reach: 2, group: 'work',
    work: (u, s) => ({ stroke: Math.max(0.03, Math.sin(u * s * 7.4)) * 0.8 })
  },
  sand: {
    of: Rub, start: { tool: 'sand', pitch: 0.0002 }, db: -34, reach: 2, group: 'work',
    work: (u, s) => ({ stroke: Math.abs(Math.sin(u * s * 8)) * 0.6 })
  },
  cloth: {
    of: Rub, start: { tool: 'cloth', pitch: 0.0006, press: 0.6 }, db: -40, reach: 2, group: 'work',
    work: (u, s) => ({ stroke: Math.abs(Math.sin(u * s * 5.5)) * 0.5 })
  },
  spray: { of: Spray, db: -33, reach: 2, group: 'work', work: (u) => ({ on: (u * 3.001) % 1 < 0.8 && u < 0.98, near: 0.6 }) },
  sizzle: { of: Sizzle, db: -36, reach: 1.6, group: 'work', work: (u) => ({ on: u < 0.9, wet: 1 - 0.5 * u }) },
  // the machines along the wall
  bandsaw: { of: Bandsaw, db: -22, reach: 3, group: 'work', work: (u) => ({ on: u < 0.9, feed: dab(u, 0.16, 0.84) }) },
  mill: { of: Mill, db: -23, reach: 3, group: 'work', work: (u) => ({ on: u < 0.9, feed: dab(u, 0.16, 0.86) }) },
  lathe: { of: Lathe, db: -24, reach: 3, group: 'work', work: (u) => ({ on: u < 0.9, feed: dab(u, 0.18, 0.84) }) },
  printer: { of: Printer, db: -38, reach: 2.5, group: 'work', work: (u) => ({ on: u < 0.95 }) },
  tig: { of: Tig, db: -29, reach: 2.5, group: 'work', work: (u) => ({ on: u < 0.86, amps: 0.4 + 0.3 * ease(u * 4) }) },
  mig: { of: Mig, db: -23, reach: 2.5, group: 'work', work: (u) => ({ on: u < 0.92, amps: 0.55 }) },
  plasma: { of: Jet, start: { kind: 'plasma' }, db: -23, reach: 3, group: 'work', work: (u) => ({ on: u < 0.92 }) },
  waterjet: { of: Jet, start: { kind: 'water' }, db: -24, reach: 3, group: 'work', work: (u) => ({ on: u < 0.92 }) },
  furnace: { of: Fire, start: { size: 0.8, draught: 1 }, db: -34, reach: 3, group: 'work', work: (u) => ({ on: u < 0.88, size: 0.8 }) },
  pump: {
    of: Hydraulics, db: -29, reach: 3, group: 'work',
    work: (u) => ({ on: u < 0.9, flow: there(u), push: 0.2 + 0.75 * ease((u - 0.4) * 2.5) })
  },
  compressor: { of: Compressor, db: -30, reach: 3, group: 'work', work: (u) => ({ on: u < 0.92 }) },
  // moving about
  roll: { of: Roll, db: -34, reach: 2.5, group: 'work', work: (u) => ({ v: 1.1 * there(u) }) },
  servo: {
    of: Servo, db: -36, reach: 2, group: 'work',
    work: (u) => ({ move: u < 0.42 ? there(u / 0.42) : u < 0.55 ? 0 : -0.7 * there((u - 0.55) / 0.45) })
  },
  // the big hall
  hand: {
    of: Servo, start: { mass: 900, load: 0.6 }, db: -26, reach: 8, group: 'work',
    work: (u) => ({ move: u < 0.5 ? there(u / 0.5) : u < 0.6 ? 0 : -0.8 * there((u - 0.6) / 0.4) })
  },
  gantry: {
    of: Roll, start: { kind: 'steel', load: 6000, wheel: 0.4, seam: 3 }, db: -25, reach: 9, group: 'work',
    work: (u) => ({ v: 1.3 * there(u) })
  },
  hoist: {
    of: Winch, start: { link: 0.045, mass: 800 }, db: -27, reach: 8, group: 'work', work: (u) => ({ v: 0.5 * there(u, 0.1, 0.92) })
  },
  winch: {
    of: Winch, start: { link: 0.09, mass: 4000, grind: 1 }, db: -20, reach: 9, group: 'room',
    work: (u) => ({ v: 0.5 * there(u, 0.1, 0.92), grind: 1 })
  },
  hydraulics: {
    of: Hydraulics, start: { size: 3 }, db: -27, reach: 8, group: 'work',
    work: (u) => ({ on: u < 0.94, flow: there(u), push: 0.3 + 0.7 * ease((u - 0.5) * 3) })
  },
  engine: {
    of: Engine, db: -26, reach: 8, group: 'fight',
    work: (u) => ({ on: u < 0.8, throttle: u > 0.42 && u < 0.66 ? 0.75 : 0, load: u > 0.42 && u < 0.66 ? 0.6 : 0.1 })
  },
  tracks: { of: Tracks, db: -30, reach: 8, group: 'fight', work: (u) => ({ v: 2.2 * there(u, 0.3, 0.8) }) },
  tyres: { of: Tyres, db: -30, reach: 8, group: 'fight', work: (u) => ({ v: 12 * there(u, 0.4, 0.9), slip: u < 0.35 ? 1 - u * 2.4 : 0 }) },
  // the fight
  rotor: {
    of: Rotor, db: -31, reach: 4.5, group: 'fight',
    work: (u) => ({ rpm: 8800 * ease(u * 1.6) * ease((1 - u) * 6), load: u < 0.5 ? 0.9 : 0.15 })
  },
  drive: {
    of: Drive, db: -31, reach: 4.5, group: 'fight',
    work: (u) => ({ left: 11 * there(u, 0.2, 0.8), right: 9 * there(u, 0.25, 0.8), load: 0.7 - 0.5 * u })
  },
  scrape: { of: Scrape, db: -24, reach: 4.5, group: 'fight', work: (u) => ({ v: there(u, 0.05, 0.4) }) },
  // the joints of a mech: gearmotors of a few hundred grams, or slewing drives as heavy as a man
  joints: {
    of: Servo, start: { mass: 3, load: 0.5, big: 0, share: 1 }, db: -34, reach: 4.5, group: 'fight',
    work: (u) => ({ move: u < 0.42 ? there(u / 0.42) : u < 0.55 ? 0 : -0.7 * there((u - 0.55) / 0.45) })
  },
  fire: { of: Fire, db: -30, reach: 4.5, group: 'fight', work: (u) => ({ on: u < 0.8, size: 0.6 }) },
  // the room
  lamps: { of: Lamps, db: -57, reach: 1, group: 'room', work: (u) => ({ on: u < 0.8 }) },
  air: { of: Air, db: -50, reach: 1, group: 'room', work: (u) => ({ on: u < 0.8 }) },
  rain: { of: Rain, db: -45, reach: 1, group: 'room', work: (u) => ({ on: u < 0.75 }) },
};

// How loud each comes out of its own arithmetic at that work, LUFS. Measured: node test/sound.mjs --raw prints this table anew
export const RAW = {
  drill: -4.0, driving: -8.8, grinder: -1.4, file: -2.9, hacksaw: -3.1, sand: -18.3, cloth: -24.1, spray: -9.5,
  sizzle: -18.7, bandsaw: 7.0, mill: 8.4, lathe: 4.2, printer: -14.4, tig: -14.6, mig: -13.0, plasma: -9.7,
  waterjet: -9.1, furnace: -22.7, pump: -10.8, compressor: -9.4, roll: -20.3, servo: -17.4, hand: -14.5, gantry: -19.2,
  hoist: -15.2, winch: -5.4, hydraulics: -14.6, engine: -13.8, tracks: -2.0, tyres: 2.0, rotor: -4.8, drive: -15.1,
  scrape: -7.4, joints: -17.4, fire: -24.6, lamps: -8.7, air: -17.0, rain: -24.9,
};

/** A machine ready to fill blocks of samples */
export function machine(name, sr, r, told = {}) {
  const run = RUNS[name];
  if (!run) throw new Error(`No sound called ${name}.`);
  const made = new run.of(sr, r, { ...run.start, ...told });
  made.level = gain(run.db - (run.raw ?? RAW[name] ?? -20));
  return made;
}
