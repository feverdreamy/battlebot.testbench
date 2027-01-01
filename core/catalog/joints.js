// Joints for machines that walk, and the computer that runs them.
//
// A joint drive is a flat motor, a planetary gear, an encoder and a controller in one can, as the legs of walking robots have
// them. Unlike a servo it can be told a torque, and an angle and stiffness around it. Its numbers are those of real ones of that
// weight: peak torque for some seconds, about a third of it all day, speed without load at 48 V.
import { component } from './build.js';
import { tiltOf } from './formulas.js';

const { PI } = Math;
const round = (x, n = 4) => Number(x.toPrecision(n));

// id, name, classes, price, kg, [peak Nm, rad/s at 48 V, W lost in the winding at the peak, gear, reflected inertia kg m2], [d, l, flange] mm, say
const DRIVES = [
  ['joint-9', 'Joint drive 9 Nm', 'f', 190, 0.32, [9, 45, 95, 6, 0.0009], [72, 38, 34],
    'Quick and light: arms, neck, the ankles of something small. Holds 3 Nm all day.'],
  ['joint-25', 'Joint drive 25 Nm', 'f', 330, 0.52, [25, 40, 115, 10, 0.0042], [84, 44, 42],
    'The leg joint of a mech of 15 to 25 kg. Holds 8 Nm all day, 25 for a few seconds.'],
  ['joint-50', 'Joint drive 50 Nm', 'fh', 520, 0.96, [50, 25, 180, 9, 0.0081], [98, 58, 50],
    'Knees and hips that carry 25 to 40 kg, or a hammer arm.'],
  ['joint-120', 'Joint drive 120 Nm, slow', 'fh', 640, 0.9, [120, 6.6, 170, 64, 0.23], [98, 60, 56],
    'Much torque for its weight, but slow and stiff: an arm that holds a shield, not a leg that has to catch a fall.'],
  ['joint-200', 'Joint drive 200 Nm', 'h', 1450, 2.7, [200, 20, 420, 10, 0.055], [142, 78, 78],
    'The leg joint of a mech of 60 to 110 kg. Holds 65 Nm all day.'],
];

function jointEntry([id, name, classes, price, mass, [Nm, rate, lossW, ratio, inertia], [d, l, flange], say]) {
  const volts = 48, eff = 0.92, ke = (0.94 * volts) / rate, maxA = Nm / (ke * eff), R = lossW / maxA ** 2;
  return component({
    id, name, kind: 'servo', classes, price, mass, say, material: 'al6061', tough: round(40 + 220 * mass), shock: 1500,
    shape: { form: 'jointdrive', d, l, flange, out: 6 }, max: { power: round(maxA * 1.4), signal: 1 },
    spec: { Nm, degPerSec: round((rate * 180) / PI), volts, torque: true, stallA: round(maxA), R: round(R), eff, dry: round(0.012 * Nm), inertia, gear: ratio,
      breakNm: round(3 * Nm), holdNm: round(3 * Nm), shaft: flange, tiltNm: tiltOf(flange), contNm: round(Nm / 3), heatJ: round(mass * 9000), coolW: round(lossW / 9 * 1.15) },
  });
}

const computer = component({
  id: 'body-computer-32', name: 'Body computer, 32 channels, with gyro', kind: 'receiver', classes: 'all', price: 160, mass: 0.085, material: 'abs', tough: 14, shock: 1800,
  say: 'Receiver, gyro and the controller that keeps a mech on its feet, on one board. Reads every joint drive that is wired to it. Without it nothing balances: put it in the middle of the trunk.',
  shape: { form: 'receiver', ch: 32, l: 74, w: 96, h: 15 }, max: { all: 5 }, spec: { channels: 32, volts: 5, minV: 3.8, maxV: 8.6, amps: 0.6, gyro: true },
});

export const JOINTS = [...DRIVES.map(jointEntry), computer];
