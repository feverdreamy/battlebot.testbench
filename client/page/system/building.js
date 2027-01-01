// The building as numbers: four rooms beside and above each other, the store on top, seen from the street with its front off. The windows in the
// paper through which one sees the live house, and the rooms that are still a drawing, are measured with this file; the house itself has the same
// numbers (client/house/plan.js).
//   seat 0 down on the left, 1 down on the right, 2 up on the left, 3 up on the right
import { Box3, Vector3 } from 'three';
import { AISLE, BENCH, W } from '../../house/plan.js';

export { BENCH, W };
const [SX, SZ] = W.step, left = W.x0 - W.t, right = W.x0 + 2 * SX, middle = (left + right) / 2;
export const seatOf = (k) => ({ col: k % 2, row: k >> 1 });
export const shiftOf = (k) => { const { col, row } = seatOf(k); return new Vector3(col * SX, 0, row * SZ); };
export const rowsFor = (seats) => (seats.some((k) => k > 1) ? 2 : 1);
export const keysOf = (rows) => ['store0', 'store1', ...Array.from({ length: rows * 2 }, (_, k) => k)];

// The whole of what the first page shows, also when not all of it is built yet
export const homeBox = (rows) => new Box3(new Vector3(left, W.y0, -0.3), new Vector3(right + 0.1, W.y0 + 0.4, rows * SZ + AISLE.high + 0.12));

// The bench and what stands round it, seen from inside the room
export const roomBox = (seat) => { const s = shiftOf(seat); return new Box3(new Vector3(s.x - 1.35, -0.3, s.z + 0.2), new Vector3(s.x + 1.2, 1.1, s.z + 1.4)); };

// What one sees of a room, or of the store over a column, from the street: one or two pieces with four corners each, going round
export function piecesOf(key, rows) {
  if (typeof key === 'string') {
    const col = Number(key.at(-1)), top = rows * SZ, x = col ? [middle, right] : [left, middle], high = col ? [AISLE.high, AISLE.low] : [AISLE.low, AISLE.high];
    return [
      [[x[0], W.y0, top], [x[1], W.y0, top], [x[1], AISLE.front, top], [x[0], AISLE.front, top]],
      [[x[0], AISLE.front, top], [x[1], AISLE.front, top], [x[1], AISLE.front, top + high[1]], [x[0], AISLE.front, top + high[0]]],
    ];
  }
  const { col, row } = seatOf(key), z = row * SZ, x = col ? [middle, right] : [left, middle], top = z + (row === rows - 1 ? SZ : W.h);
  return [[[x[0], W.y0, z - W.slab], [x[1], W.y0, z - W.slab], [x[1], W.y0, top], [x[0], W.y0, top]]];
}

// A room, or a piece of the store, as a drawing: lines through points in metres. [{ at: [[x, y, z], …], w }], w: how thick
const box = (x0, x1, y0, y1, z0, z1, w = 1) => {
  const c = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
  return [
    { w, at: [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1), c(0, 0, 0)] }, { w, at: [c(0, 0, 1), c(0, 1, 1), c(1, 1, 1), c(1, 0, 1)] }, { w, at: [c(1, 1, 1), c(1, 1, 0), c(1, 0, 0)] },
  ];
};
export function linesOf(key, rows) {
  if (typeof key === 'string') {
    const [, [a, b, c, d]] = piecesOf(key, rows), col = Number(key.at(-1)), z = rows * SZ, x0 = W.x0 + col * SX + 0.2, y = W.y1 - 0.1;
    return [
      { w: 1.8, at: [a, b, c, d, a] },
      // the shelves behind its open front
      ...[0.1, 0.62, 1.14, 1.66].map((h) => ({ w: 0.9, at: [[x0, y, z + h], [x0 + 4.1, y, z + h]] })), ...[0, 0.82, 1.64, 2.46, 3.28, 4.1].map((q) => ({ w: 0.9, at: [[x0 + q, y, z + 0.1], [x0 + q, y, z + 1.9]] })),
    ];
  }
  const { x: dx, z: dz } = shiftOf(key), [[a, b, c, d]] = piecesOf(key, rows), x0 = W.x0 + dx, x1 = W.x1 + dx, z1 = dz + W.h, top = dz + BENCH.top;
  const at = (x, y, z) => [x + dx, y, z];
  return [
    { w: 1.8, at: [a, b, c, d, a] },
    { w: 1.3, at: [[x0, W.y0, dz], [x1, W.y0, dz], [x1, W.y0, z1], [x0, W.y0, z1], [x0, W.y0, dz]] },
    { w: 0.8, at: [[x0, W.y1, dz], [x1, W.y1, dz], [x1, W.y1, z1], [x0, W.y1, z1], [x0, W.y1, dz]] },
    ...[[x0, dz], [x1, dz], [x1, z1], [x0, z1]].map(([x, z]) => ({ w: 0.8, at: [[x, W.y0, z], [x, W.y1, z]] })),
    ...box(-BENCH.w / 2 + dx, BENCH.w / 2 + dx, -BENCH.d / 2, BENCH.d / 2, top - 0.06, top, 1.3),
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => ({ w: 1, at: [at(p * (BENCH.w / 2 - 0.06), q * (BENCH.d / 2 - 0.06), top - 0.06), at(p * (BENCH.w / 2 - 0.06), q * (BENCH.d / 2 - 0.06), dz)] })),
    ...box(0.09 + dx, 1.70 + dx, 3.82, 4.15, dz + 0.05, dz + 1.95, 0.8), ...[0.5, 0.95, 1.4].map((h) => ({ w: 0.8, at: [at(0.09, 3.82, dz + h), at(1.7, 3.82, dz + h)] })),
    ...box(-2.1 + dx, -1.35 + dx, 1.45, 2.3, dz, dz + 1.7, 0.8), ...box(W.shaft.x - W.shaft.w / 2 + dx, W.shaft.x + W.shaft.w / 2 + dx, 2.0, 3.1, dz, dz + 1.5, 0.8),
    // the lamp over the bench
    { w: 1, at: [at(0, 0, z1), at(0, 0, dz + 1.62)] }, { w: 1.1, at: [at(-0.2, 0, dz + 1.5), at(-0.08, 0, dz + 1.62), at(0.08, 0, dz + 1.62), at(0.2, 0, dz + 1.5), at(-0.2, 0, dz + 1.5)] },
  ];
}
