// What stands on the shelves of the four owners, in their tray and loose on their mat: places for real parts of the catalogue. It follows the state of their work: a
// room is nearly bare at the start and fills up with everything that was fetched. Written into public/look/rooms.json by parts.js.
import { Stage } from './kit.js';
import { BENCH } from './plan.js';
import { fieldAt } from './room.js';
import { put } from './store.js';

const FLAT = [90, 0, 0];
// row (0 is the lowest), field from the left, then parts: [id, x from the middle of the field, y towards the back, turn]
const SHELVES = {
  Wick: [
    [2, 0, [['lipo-6s-5000', -0.10, 0, 4], ['lipo-6s-3300', 0.06, 0, -3], ['lipo-4s-1300', 0.18, 0.02, 0]]],
    [2, 1, [['motor-8085-160', -0.12, 0, FLAT], ['gm-36-850', 0.05, 0, 60], ['gm-36-850', 0.16, 0.02, 72]]],
    [2, 2, [['wheel-solid-100', -0.10, 0, FLAT], ['wheel-solid-100', -0.10, 0, FLAT, 1], ['wheel-solid-100', 0.09, 0.02, FLAT]]],
    [1, 0, [['pulley-htd8-48', -0.12, 0, FLAT], ['gear-m3-48', 0.03, 0.02, FLAT], ['sprocket-40-24', 0.16, 0, FLAT]]],
    [1, 2, [['contactor-400', -0.14, 0, 0], ['esc-120-12s', 0.00, 0, 90], ['servo-180', 0.14, 0, FLAT]]],
    [3, 2, [['tank-air-0.8', -0.08, 0, FLAT], ['tank-air-0.8', 0.08, 0.02, FLAT]]],
    [3, 0, [['pulley-htd8-36', -0.12, 0, FLAT], ['bearing-6004', 0.02, -0.04, FLAT], ['bearing-6004', 0.08, 0.02, FLAT], ['gear-m2-60', 0.17, 0, FLAT]]],
  ],
  Ada: [
    [2, 0, [['lipo-6s-3300', -0.10, 0, -4], ['lipo-6s-3300', 0.08, 0, 5]]],
    [2, 1, [['gm-36-850', -0.12, 0, 80], ['gm-36-850', -0.02, 0.02, 92], ['gm-36-850', 0.09, 0, 85]]],
    [1, 2, [['esc-60-6s', -0.10, 0, 80], ['contactor-100', 0.08, 0, 0]]],
    [1, 0, [['wheel-solid-100', -0.06, 0, FLAT], ['wheel-solid-100', 0.12, 0.01, FLAT]]],
  ],
  Bracket: [
    [2, 1, [['gm-36-850', -0.06, 0, 70], ['lipo-4s-1300', 0.10, 0, 6]]],
  ],
  'Unit 4': [
    [2, 0, [['tank-air-0.8', -0.08, 0, FLAT], ['tank-buffer-0.25', 0.10, 0, 86]]],
    [2, 2, [['motor-8085-160', -0.10, 0, FLAT], ['motor-8085-160', 0.10, 0.01, FLAT]]],
    [1, 0, [['sprocket-40-36', -0.09, 0, FLAT], ['sprocket-40-24', 0.13, 0.01, FLAT]]],
    [3, 2, [['lipo-8s-3300', -0.08, 0, 3], ['lipo-8s-2200', 0.12, 0, -4]]],
  ],
};

// On the bench: [id, x, y, turn]. In the tray x and y count from its middle, on the mat from the middle of the bench
const TRAY = { at: [0.455, 0.135], turn: -7, floor: BENCH.top + 0.0105 }, MAT = BENCH.top + 0.0085;
const BENCHES = {
  Wick: {
    tray: [['lipo-4s-1300', -0.085, 0.045, 8], ['motor-2836-750', 0.030, 0.050, 0], ['motor-2205-2300', 0.095, 0.052, 0], ['gear-m1.5-36', 0.085, -0.040, FLAT],
      ['gear-m2-12', 0.010, -0.035, FLAT], ['bearing-608', -0.045, -0.050, FLAT], ['bearing-608', -0.095, -0.030, FLAT]],
    mat: [['shaft-12', 0.40, -0.285, 97], ['wheel-solid-75', -0.275, -0.215, FLAT], ['wheel-solid-75', -0.268, -0.211, FLAT, 1], ['gear-m2-40', -0.205, -0.268, FLAT]],
  },
  Ada: {
    tray: [['esc-45-6s', -0.080, 0.040, 84], ['rx-6', 0.010, 0.050, 5], ['link-xt60', 0.075, 0.045, 30], ['link-xt60', 0.095, -0.010, -20], ['terminal-5', -0.060, -0.045, 4], ['cap-1000-35v', 0.040, -0.040, 70]],
    mat: [],
  },
  Bracket: {
    tray: [['gear-m2-24', -0.075, 0.030, FLAT], ['bearing-6004', 0.030, 0.045, FLAT], ['bearing-6004', 0.090, 0.035, FLAT], ['sprocket-35-15', 0.050, -0.040, FLAT]],
    mat: [],
  },
  'Unit 4': { tray: [['bearing-608', -0.050, 0.020, FLAT], ['switch-key-300', 0.050, 0.010, 20]], mat: [] },
};

// Lays one part after the other; a fifth entry puts it on top of the last one
function lay(s, parts, place, floor) {
  let high = 0;
  for (const [id, x, y, turn, on] of parts) {
    const { h } = put(s, id, [...place(x, y), floor + (on ? high : 0)], Array.isArray(turn) ? turn : [0, 0, turn]); high = h;
  }
}

export function ownBenches() {
  const a = (TRAY.turn * Math.PI) / 180, inTray = (x, y) => [TRAY.at[0] + x * Math.cos(a) - y * Math.sin(a), TRAY.at[1] + x * Math.sin(a) + y * Math.cos(a)];
  return Object.fromEntries(Object.entries(BENCHES).map(([name, { tray, mat }]) => {
    const s = new Stage(); lay(s, tray, inTray, TRAY.floor); lay(s, mat, (x, y) => [x, y], MAT);
    return [name, s.parts.map(({ id, m }) => ({ id, m }))];
  }));
}

export function ownShelves() {
  return Object.fromEntries(Object.entries(SHELVES).map(([name, fields]) => {
    const s = new Stage();
    for (const [row, col, parts] of fields) {
      const f = fieldAt(row, col); let high = 0;
      for (const [id, x, y, turn, on] of parts) {
        const { h } = put(s, id, [f.x + x, f.y + y, f.z + (on ? high : 0)], Array.isArray(turn) ? turn : [0, 0, turn]);
        high = h;
      }
    }
    return [name, s.parts.map(({ id, m }) => ({ id, m }))];
  }));
}
