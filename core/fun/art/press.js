// The last step before printing: as few coats as possible, in an order in which no two that touch come to lie at the same depth.
// The graphics card can tell about two dozen depths apart in one print (client/fun/decal.js: depthOf). Where a picture has more
// coats, neighbours share one and fight for every pixel, unless they do not touch.
//   pressed(art)   the same picture. Coats of one ink that do not lie over each other become one; what is over what stays
import { sharedBy } from './pen.js';

const MANY = 12, DEPTHS = 24;                                // with fewer than MANY there is nothing to gain
const boxOf = (loops) => {
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const l of loops) for (const [x, y] of l) {
    if (x < b[0]) b[0] = x;
    if (y < b[1]) b[1] = y;
    if (x > b[2]) b[2] = x;
    if (y > b[3]) b[3] = y;
  }
  return b;
};
const apart = (a, b) => a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3];
const areaOf = (loops) => loops.reduce((sum, l) => sum + l.reduce((s, a, k) => {
  const b = l[(k + 1) % l.length]; return s + (a[0] * b[1] - b[0] * a[1]) / 2;
}, 0), 0);
// Finding out exactly takes long for two large drawings, and to say yes is always safe: the order of the two then stays as it was
const HARD = 20000, corners = (loops) => loops.reduce((n, l) => n + l.length, 0);
const touching = (a, b) => !apart(a.box, b.box) && (
  a.corners * b.corners > HARD || Math.abs(areaOf(sharedBy(a.loops, b.loops))) > 1e-3
);

/** What each coat lies on, and how many still come on top of it, one over the other */
function pile(layers) {
  const coats = layers.map(
    ({ loops, ...ink }) => (
      { loops, ink, key: JSON.stringify(ink), box: boxOf(loops), corners: corners(loops), under: [], over: 0 }
    )
  );
  coats.forEach((c, k) => { for (let j = 0; j < k; j++) if (touching(coats[j], c)) c.under.push(coats[j]); });
  for (const c of coats.slice().reverse()) for (const u of c.under) u.over = Math.max(u.over, c.over + 1);
  return coats;
}

/** Lay down whatever is ready, the ink of the tallest pile first; `rest` coats have to lie between two that touch */
function order(coats, rest) {
  const out = [], when = new Map();
  while (when.size < coats.length) {
    const open = coats.filter((c) => !when.has(c) && c.under.every((u) => when.has(u))),
      dry = open.filter((c) => c.under.every((u) => out.length - when.get(u) >= rest)), ready = dry.length ? dry : open,
      inks = new Map();
    for (const c of ready) {
      const g = inks.get(c.key) ?? { all: [], over: 0 }; g.all.push(c); g.over = Math.max(g.over, c.over); inks.set(c.key, g);
    }
    const [next] = [...inks.values()].sort((a, b) => b.over - a.over || b.all.length - a.all.length);
    for (const c of next.all) when.set(c, out.length);
    out.push({ ...next.all[0].ink, loops: next.all.flatMap((c) => c.loops) });
  }
  return out;
}

export function pressed(art) {
  if (art.layers.length <= MANY) return art;
  const coats = pile(art.layers); let layers;
  for (let rest = 1; rest <= 5; rest++) { layers = order(coats, rest); if (layers.length <= DEPTHS * rest) break; }
  return { ...art, layers };
}
