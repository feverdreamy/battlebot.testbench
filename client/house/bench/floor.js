// Where everything is that the owner of a room goes to. Metres in the room, zero on the floor under the middle of the bench.
// `stand`: where their middle is when they are there. `at`: what they reach for
import { BENCH } from '../plan.js';

export const TOP = BENCH.top, MAT = BENCH.top + 0.009;
export const HOME = [-0.20, 0.715, 0.80], FACE = [0, 0, 0.72];             // behind the bench, on the steps
export const ROBOT = { at: [0.02, -0.03], turn: -0.5 };
export const TOOLS = { at: [-0.65, 0.415, TOP], turn: 0, left: -0.82 };             // left: where the box ends
export const HIDDEN = { R: [-0.58, 0.53, TOP + 0.03], L: [0.08, 0.52, TOP + 0.03] };           // behind the tools and behind the reels: what is not in the box comes from there
const LOW = 0.62;                                                          // how high somebody floats when they are not on the steps

const SHELF = { stand: [0.92, 3.30, LOW + 0.2], at: [0.78, 3.86, 0.95] };
const MACHINE = { stand: [-1.05, 2.85, LOW + 0.1], at: [-1.62, 2.95, 0.75] };
export const FLOOR = {
  shelf: SHELF, rack: { stand: [0.92, 3.30, LOW + 0.1], at: [1.05, 3.84, 0.5] },
  waterjet: MACHINE, mill: MACHINE, lathe: MACHINE, printer: MACHINE, winder: MACHINE, plotter: MACHINE, furnace: MACHINE,
  saw: { stand: [-1.05, 1.45, LOW + 0.1], at: [-1.6, 1.45, 0.7] },
  door: { stand: [1.40, 2.55, LOW], at: [2, 2.55, 0.8] }, box: { stand: [1.55, 2.55, LOW], at: [2.45, 2.55, 0.5] },
};
const AT_BENCH = ['bench', 'drillpress', 'brake', 'grinder', 'welder', 'booth', 'bin', 'pen'];
const SHELVES = ['materials', 'motors', 'drive', 'controllers', 'batteries', 'radio', 'wire', 'wheels', 'shafts', 'transmission', 'gas', 'springs', 'mounts', 'extras'];

// For the stage (client/stage/places.js): how far it is from one to the other
export const places = () => {
  const bench = HOME.slice(0, 2), out = Object.fromEntries(AT_BENCH.map((name) => [name, bench]));
  for (const [name, { stand }] of Object.entries(FLOOR)) out[name] = stand.slice(0, 2);
  for (const name of SHELVES) out[`shelf:${name}`] = SHELF.stand.slice(0, 2);
  return out;
};

export const isHere = (name) => !name || (!FLOOR[name] && !String(name).startsWith('shelf:'));
export function spotOf(name) {
  if (isHere(name)) return { stand: HOME, at: FACE };
  if (!name.startsWith('shelf:')) return FLOOR[name];
  // every kind of part has a board of its own
  const k = SHELVES.indexOf(name.slice(6)), [x, y, z] = SHELF.at;
  return { stand: [SHELF.stand[0] + ((k % 3) - 1) * 0.12, SHELF.stand[1], SHELF.stand[2]], at: [x + ((k % 3) - 1) * 0.3, y, z + (Math.floor(k / 3) - 2) * 0.24] };
}

// What stands on the bench for good: middle and size
const FIXED = [
  { x: 0.29, y: 0.43, w: 0.54, d: 0.12 },                 // reels of wire
  { x: 0.75, y: 0.43, w: 0.40, d: 0.16 },                 // brushes and the lamp
  { x: -0.63, y: 0.40, w: 0.50, d: 0.24 },                // tools, supply and screws
  { x: 0.80, y: 0.20, w: 0.09, d: 0.09 },                 // the mug
  { x: 0.82, y: -0.32, w: 0.22, d: 0.30 },                // the vise
  { x: -0.20, y: 0.47, w: 0.50, d: 0.10 },                // room for the hands of somebody who stands there
];
export const BESIDE = { x: BENCH.w / 2 + 0.08, y: 0 };     // on the floor at the right end, for what is as big as half a bench
const EDGE = { x: BENCH.w / 2 - 0.02, y0: -BENCH.d / 2 + 0.02, y1: BENCH.d / 2 - 0.03 };

// The free place on the bench that is nearest to where one would like it. all: what lies there already, { x, y, w, d, turn }
export function freeSpot({ w, d }, wish, all, wide = 0.012) {
  const taken = [...FIXED, ...all];
  let best = null;
  for (let x = -EDGE.x + w / 2; x <= EDGE.x - w / 2 + 1e-6; x += 0.02) for (let y = EDGE.y0 + d / 2; y <= EDGE.y1 - d / 2 + 1e-6; y += 0.02) {
    const cost = Math.hypot(x - wish[0], (y - wish[1]) * 1.3);
    if (best && cost >= best.cost) continue;
    const one = { x, y, w: w + 2 * wide, d: d + 2 * wide };
    if (!taken.some((other) => touching(one, other))) best = { x, y, cost };
  }
  return best;
}

export const isFree = (one, all) => ![...FIXED, ...all].some((other) => touching(one, other));

// Do two rectangles, each turned about its middle, lie on top of each other?
export function touching(a, b) {
  const axes = [a.turn ?? 0, (a.turn ?? 0) + Math.PI / 2, b.turn ?? 0, (b.turn ?? 0) + Math.PI / 2];
  return axes.every((angle) => {
    const x = Math.cos(angle), y = Math.sin(angle), half = (r) => {
      const c = Math.cos((r.turn ?? 0) - angle), s = Math.sin((r.turn ?? 0) - angle);
      return (Math.abs(c) * r.w + Math.abs(s) * r.d) / 2;
    };
    return Math.abs((a.x - b.x) * x + (a.y - b.y) * y) < half(a) + half(b);
  });
}
