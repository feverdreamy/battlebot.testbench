// Where everything stands in the hall. Metres, x to the right, y away from whoever looks at the house, z up; the zero is that of the house
// (house/plan.js), so the two fit together. The plan is r3/rooms/LAYOUT.md 7; what is not in there is marked with "own".
// The floor of the hall is the ground the house stands on (house/ground.js), so that nothing jumps when the hall appears. (LAYOUT.md says -0.15)
import { AISLE, W } from '../house/plan.js';

export const FLOOR = -0.305;
export const HALL = { mid: 2.45, west: -31, east: 36, south: -24, north: 68, top: 22, nave: 19.75, beam: 14.2 };
export const COLUMNS = Array.from({ length: 10 }, (_, k) => HALL.south + 1 + k * 10);

// The two bays. machine: where the machine stands. out: which way is outwards (away from the containers between them).
// Inside a bay everything is measured from the machine, and `out` turns x over: so both bays are the same, mirrored
export const BAYS = [
  { machine: [-2.8, 12.5], out: -1, x: [-15.8, 1.2], y: [7.5, 17.5], stand: [-0.5, 7.15] },
  { machine: [7.7, 12.5], out: 1, x: [3.7, 20.7], y: [7.5, 17.5], stand: [5.4, 7.15] },
];
// Containers between the bays: two long, two high. Nobody sees what the other one builds
export const BETWEEN = { x: 2.45, y: [8.1, 14.2], high: 2 };

// Within a bay: outwards and back from the machine (own). Two lines run from the outside to the machine: at the front the burner, which cuts
// plate, further back the saw, which cuts tube. What they have cut comes along the rollers to where the hands take it. Behind them, on the
// lane, the forklift puts down what comes from the store
export const LINES = {
  burner: { y: -1.95, table: [6.5, 9.5], rollers: [2.7, 6.4], wide: 2.3, high: 0.74 },
  saw: { y: 1.15, at: 7.6, rollers: [2.7, 7.0], infeed: [8.2, 12.6], wide: 0.9, high: 0.86 },
  racks: { y: 3.75, x: [2.2, 8.2], deep: 1.3, high: 0.30 },
  // behind the saw the press for plates that are bent. It gives them out over its rollers onto the timbers of the racks
  press: { y: 3.8, at: 11.45, rollers: [8.45, 10.25], wide: 2.3, high: 0.42, stack: { o: [8.5, 10.4], y: [5.15, 6.6] } },
};
export const SPOTS = { machine: [0, 0], donor: [11.7, -1.95], gun: [2.55, -4.1], small: [1.15, -4.45] };
export const GANTRY = { z: 9.2, inner: -3.7, outer: 13.0, span: 10 };       // rails the steel hands run on

export const BOX = { size: 24, at: [3.4, 44], wall: 7, gate: 6 };           // the big box, and its gate towards the house
export const SCALES = { at: [3.4, 25.2], size: [3.6, 6.4] };                 // the weighbridge
export const LANE = 19.7;                                                    // where the forklifts drive, behind the bays (own)
// The containers of the yard's store (own): most of them on the left, three on the right, so that neither agent waits longer for the forklift.
// Seen from a bay both stand equally far outwards
export const STORE = { x: -24.4, y: [5, 11.4, 17.8, 24.2, 30.6], right: { x: 29.3, y: [17.8, 24.2, 30.6] } };
export const DONORS = { x: 30.2, y0: -9, step: 3.7, count: 6, turn: 156 };             // the donor vehicles, in a row (own)

// The lid of the house as the crane sees it: its middle, how far it goes up and to the left, and how high its two sloping roofs are at x
export const LID = { up: 6.4, left: -14.5, middle: [3.1, 1.55], kg: 3800 };
export const roofAt = (x) => W.step[1] + AISLE.low + 0.10 + (AISLE.high - AISLE.low) * (((x - W.x0 + W.t) % W.step[0]) / W.step[0]);

// from the frame of a bay to the hall
export const inBay = (bay, [x, y], z = 0) => [bay.machine[0] + x * bay.out, bay.machine[1] + y, z + FLOOR];
