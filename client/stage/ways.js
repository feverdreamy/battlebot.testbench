// Is the way free on which a piece comes in? A motor does not go down through the deck that lies over it, nor a wheel through the guard
// beside it: what lies across is put on afterwards, and what is on already comes off first (plan.js, lids).
import { floats, ints } from '../bytes.js';
import { wayIn } from './acts.js';

const FAR = 220;                    // mm: from further away nobody pushes anything in
const SPOTS = [0.1, 0.3, 0.5, 0.7, 0.9], COVERED = 0.2;

// A plate: thin one way and wide the others
export function isPlate(item) {
  const s = [...item.size].sort((a, b) => a - b);
  return item.own && !item.sticker && s[0] < 0.25 * s[1] && s[1] > 40;
}
export const isDeck = (item) => isPlate(item) && item.link === 0 && item.size[2] === Math.min(...item.size);

const shares = new WeakMap();        // the mesh of what lies across → Map(what comes in and how → share)

// How much of a piece, seen along its way in, this one lies across: 0 … 1. By its real shape: a deck may have a hole just there
export function across(item, way, plate) {
  const k = way.map(Math.abs).indexOf(Math.max(...way.map(Math.abs))), sign = Math.sign(way[k]), [u, v] = [0, 1, 2].filter((x) => x !== k);
  const front = sign > 0 ? item.box.max[k] : -item.box.min[k], near = sign > 0 ? plate.box.min[k] : -plate.box.max[k], back = sign > 0 ? plate.box.max[k] : -plate.box.min[k];
  if (back < front + 0.5 || near > front + FAR || near < front - 3) return 0;
  if ([u, v].some((x) => Math.min(item.box.max[x], plate.box.max[x]) - Math.max(item.box.min[x], plate.box.min[x]) < 2)) return 0;
  const known = shares.get(plate.of.mesh) ?? shares.set(plate.of.mesh, new Map()).get(plate.of.mesh), key = [k * sign, ...[u, v].flatMap((x) => [item.box.min[x], item.box.max[x]])].map((x) => Math.round(x * 2)).join(' ');
  if (known.has(key)) return known.get(key);
  const p = floats(plate.of.mesh.v), t = ints(plate.of.mesh.i), spots = SPOTS.flatMap((a) => SPOTS.map((b) => [item.box.min[u] + a * item.size[u], item.box.min[v] + b * item.size[v]])), hit = new Set();
  for (let i = 0; i + 2 < t.length; i += 3) {
    const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((j) => [p[t[i + j] * 3 + u], p[t[i + j] * 3 + v]]), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) continue;
    spots.forEach(([x, y], n) => {
      if (hit.has(n)) return;
      const q = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, r = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area;
      if (q >= 0 && r >= 0 && q + r <= 1) hit.add(n);
    });
  }
  known.set(key, hit.size / spots.length);
  return hit.size / spots.length;
}

export const shuts = (view, item, plate) => item !== plate && !item.sticker && (plate.link === item.link || plate.link === 0) && across(item, wayIn(view, item), plate) > COVERED;
