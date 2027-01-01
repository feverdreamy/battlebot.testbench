// What a robot stands on while it is built: two wooden blocks with felt on top, so that wheels and screws below are free. They
// go where the robot can rest flat and nothing is in the way: no wheel, no motor, no screw from below.
//   scene.add(cradle(robot, floor))      floor: how high the bench is there
import { Group } from 'three';
import { least } from './clear.js';
import { Shapes } from './shapes.js';

const WIDE = 0.034, FELT = 0.004, CLEAR = 0.006;

// Where the blocks go, in the frame of the robot: [{ x, y, w, d, top }]. One in front of its weight and one behind, each under
// whatever is lowest there, if that lies level and reaches over the whole block
export function restingPlaces(parts, bolts) {
  const boxes = parts.map(({ middle: m, size: s, own }) => ({
    x0: m.x - s.x / 2, x1: m.x + s.x / 2, y0: m.y - s.y / 2, y1: m.y + s.y / 2, z0: m.z - s.z / 2, bulk: s.x * s.y * s.z, x: m.x, y: m.y,
    level: [own.size.x, own.size.y, own.size.z].some((d) => Math.abs(d - s.z) < 0.0015)
  }));
  const all = boxes.reduce((sum, b) => sum + b.bulk, 0), heart = (k) => boxes.reduce((sum, b) => sum + b[k] * b.bulk, 0) / all, from = { x: heart('x'), y: heart('y') };
  const x0 = Math.min(...boxes.map((b) => b.x0)), x1 = Math.max(...boxes.map((b) => b.x1)), wide = Math.max(...boxes.map((b) => b.y1)) - Math.min(...boxes.map((b) => b.y0));
  const front = [], back = [];
  // as wide as possible, but rather a small block near the weight than a wide one far out
  for (const share of [0.42, 0.3, 0.2, 0.12]) for (let x = x0 + WIDE / 2; x < x1 - WIDE / 2; x += 0.004) for (const off of [0, 0.02, -0.02, 0.04, -0.04]) {
    const y = from.y + off, d = wide * share, top = topAt(x, y, d, boxes, bolts), far = Math.abs(x - from.x);
    if (top === null || far < 0.028) continue;
    (x > from.x ? front : back).push({ x, y, w: WIDE, d, top, cost: Math.abs(far - (x1 - x0) * 0.2) + Math.abs(off) * 0.5 + (0.42 - share) * 0.15 });
  }
  return front.length && back.length ? [least(back), least(front)] : [];
}

// how high a block may be there, or null
function topAt(x, y, d, boxes, bolts) {
  const r = { x0: x - WIDE / 2 - CLEAR, x1: x + WIDE / 2 + CLEAR, y0: y - d / 2 - CLEAR, y1: y + d / 2 + CLEAR };
  const over = boxes.filter((b) => b.x0 < r.x1 && b.x1 > r.x0 && b.y0 < r.y1 && b.y1 > r.y0);
  if (!over.length) return null;
  const low = over.reduce((a, b) => (b.z0 < a.z0 ? b : a));
  if (!low.level || low.x0 > x - WIDE / 2 || low.x1 < x + WIDE / 2 || low.y0 > y - d / 2 || low.y1 < y + d / 2) return null;
  return bolts.some((p) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1 && p.z < low.z0 + 0.008) ? null : low.z0;
}

export function cradle(robot, floor) {
  const group = new Group(), { position, rotation } = robot.group;
  const screws = robot.parts.flatMap((part) => part.bolts.map((b) => ({ x: b.at[0] / 1000, y: b.at[1] / 1000, z: b.at[2] / 1000 })));
  for (const { x, y, w, d, top } of restingPlaces(robot.parts, screws)) {
    const high = position.z + top - floor, soft = 0.0022;
    if (high < 0.008) continue;
    const box = (a, b) => [[-a / 2, -b / 2], [a / 2, -b / 2], [a / 2, b / 2], [-a / 2, b / 2]];
    const one = new Shapes().plate('ash', box(w - 2 * soft, d - 2 * soft), high - FELT - 2 * soft, [0, 0, soft], null, soft)
      .plate('red', box(w - 0.004, d - 0.004), FELT, [0, 0, high - FELT - 0.0004]).done('block');
    one.position.set(x, y, 0);
    group.add(one);
  }
  group.position.set(position.x, position.y, floor);
  group.rotation.z = rotation.z;
  return group;
}
