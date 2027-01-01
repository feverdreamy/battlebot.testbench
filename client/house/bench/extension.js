// The front leaf of the workbench, in metres. A machine stays at its real size and the hands still work
// at mat height. Use the ordinary mat up to the weight of a small mech, provided the whole footprint fits.
import { Shapes } from '../../crew/shapes.js';
import { BENCH, W } from '../plan.js';
import { isFree, MAT, ROBOT } from './floor.js';

const LOAD = 25, RIM = 0.04, REAR = 0.24, EDGE = -BENCH.d / 2, HALF = BENCH.w / 2;
const cos = (turn) => Math.abs(Math.cos(turn)), sin = (turn) => Math.abs(Math.sin(turn));

export function placeFor({ min, max, items, mass }) {
  if (!items.length) return ROBOT;
  const [mx, my] = min.map((v, k) => (v + max[k]) / 2000), [w, d] = min.map((v, k) => (max[k] - v) / 1000);
  const [cx, cy, width, depth] = BENCH.mat, c = Math.cos(ROBOT.turn), s = Math.sin(ROBOT.turn);
  const x = ROBOT.at[0] + mx * c - my * s, y = ROBOT.at[1] + mx * s + my * c;
  let turn = ROBOT.turn, wide = w * cos(turn) + d * sin(turn), deep = d * cos(turn) + w * sin(turn);
  if (!(mass > LOAD) && Math.abs(x - cx) + wide / 2 <= width / 2 && Math.abs(y - cy) + deep / 2 <= depth / 2 &&
      isFree({ x, y, w, d, turn }, [])) return ROBOT;

  // Very broad machines lie lengthwise. Keep the right edge clear of the vise and the back clear of the tools.
  if (deep > 1.04 || wide > 1.56) {
    turn = w >= d ? 0 : -Math.PI / 2;
    wide = Math.max(w, d); deep = Math.min(w, d);
  }
  const right = 0.66, centre = Math.min(-0.04, right - wide / 2), middle = Math.min(-0.46, REAR - RIM - deep / 2);
  const front = Math.min(W.y0 + 0.04, middle - deep / 2 - RIM), left = Math.min(-HALF, centre - wide / 2 - RIM);
  // Designs do not have to have their origin in the centre.
  const at = [centre - mx * Math.cos(turn) + my * Math.sin(turn), middle - my * Math.cos(turn) - mx * Math.sin(turn)];
  return { at, turn, front, left, centre: [centre, middle] };
}

// A steel frame bolted under the front edge, with levelling feet, cross rail and a replaceable work surface.
// Leave the existing top, vise, shelves and tools where they are. Wider machines also get a leaf on the left.
export function extension({ front, left }) {
  const shape = new Shapes(), x = (left + HALF) / 2, y = (front + EDGE) / 2, w = HALF - left, d = EDGE - front;
  const leg = Math.max(front + 0.085, W.y0 + 0.11);
  shape.block('wood', [x, y, MAT - 0.034], [w, d, 0.054], 0.006)
    .block('grip', [x, y, MAT - 0.004], [w - 0.012, d - 0.006, 0.008], 0.003)
    .block('blue', [x, front + 0.054, MAT - 0.097], [w - 0.046, 0.072, 0.08], 0.006)
    .block('brushed', [x, front + 0.003, MAT - 0.025], [w - 0.01, 0.009, 0.044], 0.002)
    .box('blue', [x, leg, 0.14], [w - 0.2, 0.044, 0.048]);
  if (left < -HALF) shape.block('wood', [(left - HALF) / 2, (REAR + EDGE) / 2, MAT - 0.03], [-HALF - left, REAR - EDGE, 0.06], 0.004);
  for (const px of [left + 0.10, HALF - 0.10]) {
    shape.block('blue', [px, leg, 0.305], [0.069, 0.069, 0.51], 0.004)
      .block('blue', [px, y, MAT - 0.09], [0.072, d - 0.05, 0.068], 0.004)
      .rod('dark', [px, leg, 0.25], [px, EDGE - 0.02, MAT - 0.10], 0.021)
      .rod('steel', [px, leg, 0.02], [px, leg, 0.06], 0.022)
      .rod('rubber', [px, leg, 0], [px, leg, 0.024], 0.053, 0.05);
    for (const dz of [0.09, 0.12]) shape.rod('steel', [px, front + 0.011, MAT - dz], [px, front + 0.02, MAT - dz], 0.009, 0.009, 6);
  }
  for (let k = 0; k < 9; k++) {
    const px = left + 0.056 + (w - 0.112) * k / 8;
    shape.rod('gun', [px, front - 0.003, MAT - 0.026], [px, front, MAT - 0.026], 0.005, 0.005, 6);
  }
  return shape.done('bench extension');
}
