// Where there is room on a robot: for whoever dresses it and does not want to guess.
//   placesOf(scene)           → [{ side, fields: [{ on, w, h, free: { w, h, at }, turns }] }]
//        w, h: what can be seen of the item from that side, mm · free: the largest field on it without a hole or anything in front of it,
//        at: its middle, as "at" of a look takes it
//   tellPlaces(places, name)  → text
import { sightOf } from './place.js';
import { round } from './words.js';

const SIDES = { top: [0, 0, 1], front: [1, 0, 0], left: [0, 1, 0], right: [0, -1, 0], back: [-1, 0, 0] };
const LEAST = 14, MOST = 6;                  // mm: smaller fields are not worth a word · items for each side

/** The largest upright rectangle of cells that belong to one item: the old trick with the skyline of every row */
function fieldOf(sight, item) {
  const { w, h } = sight, high = new Int32Array(w + 1);
  let best = { n: 0 };
  for (let y = 0; y < h; y++) {
    const open = [];
    for (let x = 0; x <= w; x++) {
      if (x < w) high[x] = sight.own[y * w + x] && sight.item[y * w + x] === item ? high[x] + 1 : 0;
      let from = x;
      while (open.length && open.at(-1).high >= (x < w ? high[x] : 0)) {
        const { x: a, high: q } = open.pop(), n = q * (x - a);
        // long thin strips are of little use: what counts is more like the shorter side
        const worth = n * Math.min(1, (3 * Math.min(q, x - a)) / Math.max(q, x - a, 1));
        if (worth > best.n) best = { n: worth, x0: a, x1: x, y0: y - q + 1, y1: y + 1 };
        from = a;
      }
      if (x < w && high[x]) open.push({ x: from, high: high[x] });
    }
  }
  return best.n ? best : null;
}

export function placesOf(scene) {
  const all = new Set(scene.items.map((it) => it.number).filter((k) => !scene.items[k].hidden)), out = [];
  for (const [side, way] of Object.entries(SIDES)) {
    const sight = sightOf(scene, all, way), seen = new Map();
    sight.own.forEach((own, k) => {
      if (!own) return;
      const x = k % sight.w, y = Math.floor(k / sight.w), one = seen.get(sight.item[k]) ?? { n: 0, x0: 1e9, x1: -1, y0: 1e9, y1: -1 };
      one.n++; one.x0 = Math.min(one.x0, x); one.x1 = Math.max(one.x1, x + 1); one.y0 = Math.min(one.y0, y); one.y1 = Math.max(one.y1, y + 1);
      seen.set(sight.item[k], one);
    });
    const fields = [...seen].map(([k, box]) => {
      const free = fieldOf(sight, k), mm = (cells) => round(cells * sight.cell);
      if (!free) return null;
      return { on: scene.items[k].id, turns: scene.items[k].turns, w: mm(box.x1 - box.x0), h: mm(box.y1 - box.y0), worth: free.n,
        free: { w: mm(free.x1 - free.x0), h: mm(free.y1 - free.y0), at: [mm((free.x0 + free.x1 - box.x0 - box.x1) / 2), mm((free.y0 + free.y1 - box.y0 - box.y1) / 2)] } };
    }).filter((f) => f && Math.min(f.free.w, f.free.h) >= LEAST).sort((a, b) => b.worth - a.worth).slice(0, MOST);
    if (fields.length) out.push({ side, fields });
  }
  return out;
}

const one = ({ on, w, h, free, turns }) => `  ${on}${turns ? ' (it turns)' : ''}: ${w} x ${h} mm${free.w > w * 0.9 && free.h > h * 0.9 ? ', all of it free' : `, free ${free.w} x ${free.h} at [${free.at.join(', ')}]`}`;
/** Left and right are mostly alike: then the right side gets a word and no list */
export function tellPlaces(places, name = 'the robot') {
  const text = (p) => p.fields.map(one).join('\n'), left = places.find((p) => p.side === 'left'), out = [`Where there is room on ${name}, as seen from outside, across x up. "at" is [right, up] from the middle of that side of the item:`];
  for (const p of places) {
    const like = p.side === 'right' && left && p.fields.length === left.fields.length
      && p.fields.every((f, k) => Math.abs(f.free.w - left.fields[k].free.w) < 8 && Math.abs(f.free.h - left.fields[k].free.h) < 8);
    out.push(like ? 'right: the same as the left. both: true puts the twin there' : `${p.side}:\n${text(p)}`);
  }
  return out.join('\n');
}
