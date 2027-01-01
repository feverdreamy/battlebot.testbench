// Do the page and the simulation bend metal the same way? Takes corners of parts that have bent, reads where the graphics card has put them for
// the picture, and asks bend.js the same. Only for the lab page and its test.
//   agree(renderer, formed, { parts: 10, points: 200, place }) → { worst, mean, parts, points, moved, where }       mm
import { place as same } from './bend.js';

export function agree(renderer, formed, { parts = 10, points = 200, place = null, skip = 0 } = {}) {
  const bent = formed.parts.filter((p) => formed.tableNow(p) && p.slots?.[0]?.on && formed.itemOf(p)).sort((a, b) => b.n - a.n || a.i - b.i).slice(skip, skip + parts), each = Math.ceil(points / Math.max(1, bent.length));
  let worst = 0, sum = 0, n = 0, moved = 0, where = null;
  for (const part of bent) {
    const slot = part.slots[0], a = slot.mesh.geometry.attributes.position, side = slot.mesh.geometry.attributes.aSide;
    for (let k = 0; k < Math.min(each, a.count); k++) {
      let v = Math.floor(((k * 0.6180339887) % 1) * a.count); while (side && side.array[v] && v + 1 < a.count) v++;      // the two banks of a tear lie on one another in the whole part: not asked
      const p = [a.getX(v) * 1000, a.getY(v) * 1000, a.getZ(v) * 1000], card = formed.skins.read(renderer, slot, v), code = (place ?? ((q, x) => same(formed.tableNow(q), x)))(part, p), d = Math.hypot(code[0] - card[0], code[1] - card[1], code[2] - card[2]);
      sum += d; n++; moved = Math.max(moved, Math.hypot(code[0] - p[0], code[1] - p[1], code[2] - p[2])); if (d > worst) { worst = d; where = { part: part.id, p, card: [...card].slice(0, 3), code }; }
    }
  }
  return { worst, mean: sum / Math.max(1, n), parts: bent.length, points: n, moved, where };
}
