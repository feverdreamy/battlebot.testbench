// How the house opens (r3/rooms/LAYOUT.md 7). Three things move and nothing else:
//   the lid      a crane lifts the store with roof and ceilings off the house in one piece, up and then to the left
//   the walls    the two back walls sink into the cellar, each with its owner's shelf on it
//   the hands    wake when the light is on
// Everything here is a plain function of u, the seconds since the start (0 the shop, 10.5 the yard): whoever turns back in the middle goes
// back the way they came. Between 4.5 and 5.0 the roof is gone and the walls still stand, and over them hang two pairs of dark steel hands.
// That is the best moment of the whole thing; the walls do not begin to move before it is there.
import { clamp, mix, smooth } from './kit.js';
import { ROWS } from './light.js';
import { BAYS, BOX, FLOOR, HALL, LID } from './plan.js';

export const LONG = 10.5, BACK = 7;                           // seconds there, seconds back
export const TIMES = {
  horn: [0, 1.5], dim: [0.2, 1.0], cage: [0.1, 1.75], boxes: [0.25, 0.7], shutters: [0.7, 1.6], bolts: 1.75, up: [1.85, 3.9], side: [3.0, 4.55], walls: [[4.75, 7.1], [4.95, 7.4]],
  rows: Array.from({ length: ROWS }, (_, k) => 6.7 + k * 0.194), bay: 8.45, box: 8.6, wake: [9.0, 10.5], crew: 8.1, camera: [0, 1.7], out: [7.7, 10.4],
};
const DEEP = 2.42;                                            // how far a wall sinks: then its upper edge is just under the floor

// A heavy thing on a rope or a jack: starts slowly, runs evenly, stops slowly. k 0 … 1
const heavy = (k, a = 0.22) => {
  const t = clamp(k), v = 1 / (1 - a);
  if (t < a) return (v * t * t) / (2 * a);
  if (t > 1 - a) return 1 - (v * (1 - t) ** 2) / (2 * a);
  return v * (t - a / 2);
};
const part = ([a, b], u) => (u - a) / (b - a);

// → everything that is to be seen at the moment u
export function stateAt(u) {
  const lift = heavy(part(TIMES.up, u), 0.3), side = heavy(part(TIMES.side, u), 0.32), ahead = heavy(part(TIMES.side, u + 0.16), 0.32);
  const lit = TIMES.rows.map((t) => flicker(u - t));
  return {
    lid: [LID.left * side, LID.up * lift], lead: LID.left * (ahead - side),
    walls: TIMES.walls.map((t) => -DEEP * heavy(part(t, u), 0.18)),
    shutters: heavy(part(TIMES.shutters, u)), boxes: heavy(part(TIMES.boxes, u)),
    cage: 1 - heavy(part(TIMES.cage, u)),                    // the lifts go down before the floor they stop at is taken away
    dim: smooth(...TIMES.dim, u),
    // the empty studio round the house becomes the unlit hall while the lamps of the house go down; daylight stands in the windows
    veil: 1 - smooth(0.15, 1.9, u), day: 0.34 + 0.66 * smooth(6.6, 8.6, u),
    rows: lit, open: smooth(6.6, 8.6, u), sun: smooth(0.8, 2.6, u),
    bay: smooth(TIMES.bay, TIMES.bay + 0.5, u), box: smooth(TIMES.box, TIMES.box + 0.6, u), awake: smooth(...TIMES.wake, u),
  };
}

// a row of large lamps: it stutters, then it comes up
function flicker(t) {
  if (t < 0) return 0;
  return t < 0.2 ? (Math.sin(t * 95) > -0.2 ? 0.5 : 0.06) : smooth(0.16, 0.75, t);
}

// What can be heard, and when. land: when it stops or strikes. at: where in the hall. kg: how heavy it is
export function marks() {
  const [hx, hy] = LID.middle, wall = (k) => ({ what: 'wall', start: TIMES.walls[k][0], land: TIMES.walls[k][1], at: [hx + (k ? 2 : -3.4), 4.26, FLOOR], kg: 410 });
  return [
    { what: 'horn', start: TIMES.horn[0], land: TIMES.horn[1], at: [HALL.mid, 20, 12], kg: 0 },
    { what: 'shutter', start: TIMES.shutters[0], land: TIMES.shutters[1], at: [hx, 3.7, 3.6], kg: 90 },
    { what: 'roof', start: TIMES.bolts, land: TIMES.bolts + 0.1, at: [hx, hy, 2.4], kg: 3800 },
    { what: 'lift', start: TIMES.up[0], land: TIMES.side[1], at: [hx, hy, 6], kg: 3800 },
    wall(0), wall(1),
    ...TIMES.rows.map((t, k) => ({ what: 'lamps', start: t, land: t + 0.2, at: [HALL.mid, -16 + k * 10, 17], kg: 0 })),
    ...BAYS.map((b, k) => ({ what: 'lamps', start: TIMES.bay + k * 0.12, land: TIMES.bay + k * 0.12 + 0.3, at: [...b.machine, 10], kg: 0 })),
    { what: 'box', start: TIMES.box, land: TIMES.box + 0.3, at: [...BOX.at, 10], kg: 0 },
    ...BAYS.map((b) => ({ what: 'hands', start: TIMES.wake[0], land: TIMES.wake[1], at: [...b.machine, 4], kg: 900 })),
  ];
}

export const mixed = (a, b, k) => a.map((x, i) => mix(x, b[i], k));
