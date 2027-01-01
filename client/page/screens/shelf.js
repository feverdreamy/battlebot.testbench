// The shelves of the store as they stand in the live house, and where on them which parts lie. The paper lies beside them; going to a shelf means
// walking up to it. Until the rooms are there the shelves are a drawing on the paper with the same measures.
//   shelf.show(app, group | null, col, ms) · shelf.bays(app, group) → [[x, y, w, h], …] in pixels of the window · shelf.drawing(app) → svg
import { Box3, Matrix4, Vector3 } from 'three';
import { COMPONENTS } from '../../../core/catalog.js';
import { GROUPS } from './wares.js';

// Left edge and width of the five bays, in the metres of an aisle: the same numbers as BAYS in client/house/things.js
export const FRAMES = [['wheels', -1.870, 0.600], ['motors', -1.238, 0.660], ['batteries', -0.546, 0.660], ['belts', 0.146, 0.660], ['small', 0.838, 0.608]];
const TOP = 2.05, FRONT = 3.86, SIZE = [560, 330];
const V = Vector3, NS = 'http://www.w3.org/2000/svg', s = (tag, more) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(more)) n.setAttribute(k, v); return n; };
const KIND = new Map(GROUPS.flatMap((g) => Object.keys(g.kinds).map((k) => [k, g.id])));

// From what really stands there: the space that the parts of a group take up in each of the bays
let from = null, spaces = new Map();
function spacesOf(stock) {
  if (from === stock) return spaces;
  from = stock;
  spaces = new Map();
  for (const { id, m } of stock?.places ?? []) {
    const row = COMPONENTS[id], group = KIND.get(row?.kind);
    if (!group || !row.box) continue;
    const box = new Box3(new V(...row.box[0]), new V(...row.box[1])).applyMatrix4(new Matrix4().makeScale(0.001, 0.001, 0.001)).applyMatrix4(new Matrix4().fromArray(m)), x = (box.min.x + box.max.x) / 2;
    const n = FRAMES.findIndex(([, left, w]) => x >= left - 0.02 && x <= left + w + 0.02);
    if (n < 0) continue;
    const all = spaces.get(group) ?? spaces.set(group, new Map()).get(group), one = all.get(n);
    if (one) { one.box.union(box); one.n++; } else all.set(n, { box, n: 1 });
  }
  // one screw that lies elsewhere is not a place where such things are
  for (const [group, all] of spaces) { const most = Math.max(...[...all.values()].map((o) => o.n)); spaces.set(group, [...all.values()].filter((o) => o.n >= Math.min(3, most)).map((o) => o.box)); }
  return spaces;
}

const live = (app) => (!app.detached && app.room.live?.stock ? app.room.live : null);
export const shelf = {
  show(app, group, col = 0, ms = 0) {
    const l = app.room.live, boxes = l?.stock && group ? spacesOf(l.stock).get(group) ?? [] : [];
    let box = null;
    if (boxes.length) {
      box = boxes.reduce((b, x) => b.union(x), new Box3());
      // what lies far apart: its largest place
      if (box.max.x - box.min.x > 1.5) box = [...boxes].sort((a, b) => (b.max.x - b.min.x) * (b.max.z - b.min.z) - (a.max.x - a.min.x) * (a.max.z - a.min.z))[0].clone();
      box.expandByVector(new V(0.05, 0, 0.07));
    }
    app.show(`store/${col}`, { box, free: app.lay.lie === 'whole' ? undefined : 'live', ms });
    this.col = col;
  },
  // → pixels now; they move while the camera does
  bays(app, group) {
    const l = live(app);
    if (l) {
      const [x, z] = l.house.aisles[Math.min(this.col ?? 0, l.house.aisles.length - 1)].shift, size = l.camera, p = new V();
      return (spacesOf(l.stock).get(group) ?? []).map((b) => {
        const at = [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]].map(([u, w]) => { p.set(u + x, Math.min(b.min.y, 4.1), w + z).project(size); return [((p.x + 1) / 2) * app.W, ((1 - p.y) / 2) * app.H - app.room.slip.now]; });
        const xs = at.map((q) => q[0]), ys = at.map((q) => q[1]), left = Math.min(...xs) - 4, top = Math.min(...ys) - 5;
        return [left, top, Math.max(...xs) - left + 4, Math.max(...ys) - top + 4];
      });
    }
    const f = this.frame, n = FRAMES.findIndex(([id]) => id === group);
    if (!f || n < 0) return [];
    const [, left, w] = FRAMES[n];
    return [[f.x + (left + 1.95) * f.k, f.y, w * f.k, TOP * f.k]];
  },
  // The five bays from the front, as lines
  drawing(app) {
    const { L } = app, w = Math.max(200, app.W - L.col - L.edge * 5.4), wide = 3.45, k = Math.min(w / wide, (L.room * 0.62) / TOP), x = (L.narrow ? (app.W - wide * k) / 2 : L.edge * 1.7 + (w - wide * k) / 2), y = L.narrow ? L.edge : (L.room - TOP * k) * 0.42;
    this.frame = { k, x, y };
    const g = s('g', { class: 'frames' }), line = (d) => g.append(s('path', { d }));
    for (const [, left, wd] of FRAMES) {
      const a = x + (left + 1.95) * k, b = a + wd * k;
      line(`M${a} ${y + TOP * k}V${y}H${b}V${y + TOP * k}`);
      for (const h of [0.12, 0.5, 0.88, 1.26, 1.64]) line(`M${a} ${y + (TOP - h) * k}H${b}M${a} ${y + (TOP - h) * k + 3}H${b}`);
    }
    line(`M${x} ${y + TOP * k}H${x + wide * k}`);
    return g;
  },
};
