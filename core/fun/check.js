// The allowance, how strongly things hold on, and why nothing here can win a fight.
//
// Everything in the aisle has its real weight, and the physics feels it. Up to an allowance it does not count towards the limits of
// the
// robot, so that nobody has to choose between a tooth and a moustache. What goes over the allowance counts gram for gram and dollar
// for dollar.
// That is all the policing there is, because the rest follows from how looks are made:
//   armour   they touch nothing: a tooth goes through a wing as if it were air (and takes it along). Nothing is slowed down by them
//   weapon   they push nobody, for the same reason
//   ballast  at most the allowance, and that is far less than the difference between two motors
//   tricks   a laser cannot blind a camera and smoke cannot hide a robot from one: senses never see looks (sim/fun.js)
import { grams, round } from './words.js';

// 3 W for each kg: three minutes of it are 2 Wh out of a pack of 60 or more
export const SHARE = { mass: 0.05, price: 0.1, watts: 3 };

/** limits: { mass: kg, budget: $, looks: { mass, money } when the person has set them } → { kg, price, watts } */
export const allowanceOf = ({ mass = 13.6, budget = 2500, looks = null } = {}) => (
  { kg: looks?.mass ?? mass * SHARE.mass, price: looks?.money ?? Math.max(40, budget * SHARE.price), watts: Math.max(5, mass * SHARE.watts) }
);

// N per cm² of foot, or N for each of n fixings
const LEAST = 35;            // N: nobody lets a thing go into a fight on less glue than that
const HOLD = {
  tape: { area: 14 }, glue: { area: 45 }, vinyl: { area: 60 }, paint: { area: 400 }, chalk: { area: 1 },
  screws: { each: 260, n: 3 }, ties: { each: 180, n: 2 }, clip: { each: 45, n: 3 }
};

/** What it takes to pull it off, N. A tall thing on a small foot levers itself off */
export function holdOf(row, { foot, size, wide, path, scale = 1 }) {
  const how = HOLD[row.fix] ?? HOLD.glue, area = path ? (path.long * wide) / 100 : (foot[0] * foot[1]) / 100,
    tall = /high|long|span/.test(row.of ?? '') ? size : size * 0.5;
  if (row.lies === 'print' || row.lies === 'finish') return Infinity;
  const straight = how.area ? how.area * area : how.each * how.n * Math.max(0.5, Math.min(4, scale * scale)),
    lever = path || row.lies === 'bend' ? 1 : Math.min(1, Math.max(0.22, Math.max(...foot) / (1.6 * tall)));
  return Math.max(LEAST, straight * lever);
}

/** For lights that should go on when the robot is dead: enough for three minutes */
export const cellFor = (watts) => ({ kg: 0.004 + watts * 0.0006, price: 3 + watts * 0.4 });

/** sums: { kg, price, watts } → what of it counts, and a line about it */
export function weighUp(sums, limits) {
  const free = allowanceOf(limits),
    over = {
      kg: Math.max(0, sums.kg - free.kg), price: Math.max(0, sums.price - free.price), watts: Math.max(0, sums.watts - free.watts)
    };
  const more = [
    over.kg ? `${grams(over.kg)} count as weight of the robot` : '',
    over.price >= 0.5 ? `$${round(over.price)} count towards its price` : ''
  ].filter(Boolean).join(' and ');
  const said =
    `Dressing up: ${grams(sums.kg)} of ${grams(free.kg)}, $${round(sums.price)} of $${round(free.price)}${sums.watts ? `, ${round(sums.watts, 1)} W of ${round(free.watts, 1)}` : ''} of its own allowance.${more ? ` What is over it: ${more}.` : ''}${over.watts >= 0.1 ? ` The lights want ${round(over.watts, 1)} W more than they get and stay dimmer.` : ''}`;
  return { free, over, dim: sums.watts > free.watts ? free.watts / sums.watts : 1, said };
}
