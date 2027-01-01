// A camera has to look out of the machine. What stands in front of its glass is found before anybody pays for it.
//
//   isClear(item, materials)   a plate one can look through: polycarbonate or acrylic that nobody painted. materials: only at the bench
//   blocksLens(camera, items)  → { other, mm, share }: how much of its picture its own machine covers as it stands there, and which part most
//                              of all, from how near. null when enough is left
//   sayBlocked(camera, found)  → the sentence for its builder

import * as geometry from './geometry.js';

const WIDE = 11, HIGH = 9;         // directions it is tried in
const MUCH = 0.6;                  // share of the picture from which it is told
const BACK = 0.5;                  // mm the glass lies behind its rim: what touches the rim is in front of it

const colourOf = (item) => item.colour ?? item.design?.colour ?? item.raw?.ask?.colour ?? null;
export const isClear = (item, materials) => (item.isPart ?? item.kind === 'part') && !item.tints && !colourOf(item) && (item.look ?? materials?.[item.material]?.look) === 'polycarbonate';

const trees = new WeakMap();       // a solid never changes: one that was cut is another
const treeOf = (solid) => { let tree = trees.get(solid); if (!tree) trees.set(solid, tree = new geometry.Bvh(geometry.meshOf(solid))); return tree; };

export function blocksLens(camera, items) {
  const { lens, fov = 70, px = [160, 120] } = camera.spec ?? {};
  if (!lens) return null;
  const { r, t } = camera.place, turned = (v) => [0, 1, 2].map((k) => r[k][0] * v[0] + r[k][1] * v[1] + r[k][2] * v[2]);
  const eye = turned([lens[0] - BACK, lens[1], lens[2]]).map((x, k) => x + t[k]), side = Math.tan(fov * Math.PI / 360), up = side * px[1] / px[0];
  // Evenly over the picture. What lies behind the lens or beside the picture is not asked at all
  const rays = Array.from({ length: WIDE * HIGH }, (_, n) => turned([1, side * (2 * (n % WIDE) + 1 - WIDE) / WIDE, up * (2 * Math.floor(n / WIDE) + 1 - HIGH) / HIGH]));
  const inside = ({ min, max }) => {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [0, 1, 2].map((k) => (n >> k & 1 ? max[k] : min[k]) - eye[k]));
    const mine = corners.map((c) => [0, 1, 2].map((k) => r[0][k] * c[0] + r[1][k] * c[1] + r[2][k] * c[2]));
    return ![([x]) => x < 0, ([x, y]) => y > side * x, ([x, y]) => -y > side * x, ([x, , z]) => z > up * x, ([x, , z]) => -z > up * x].some((out) => mine.every(out));
  };
  const first = rays.map(() => ({ far: Infinity, other: null }));
  for (const other of items) {
    if (other === camera || other.sticker || !other.solid || other.solid.isEmpty() || !inside(other.solid.boundingBox())) continue;
    const tree = treeOf(other.solid);
    rays.forEach((ray, n) => { const far = tree.ray(eye, ray, first[n].far); if (far !== null) first[n] = { far, other }; });      // a ray goes 1 mm ahead per unit
  }
  const hits = first.filter((x) => x.other), share = hits.length / rays.length;
  if (share < MUCH) return null;
  const most = new Map();
  for (const { other } of hits) most.set(other, (most.get(other) ?? 0) + 1);
  const [other] = [...most].sort((a, b) => b[1] - a[1])[0];
  return { other, share, mm: Math.max(0, Math.min(...hits.filter((x) => x.other === other).map((x) => x.far)) - BACK) };
}

export const sayBlocked = (camera, { other, mm, share }) => `${camera.id}: looks into ${other.id} from ${Math.round(mm)} mm, so it sees ${share < 1 ? `only past it: ${Math.min(99, Math.round(100 * share))} % of its picture is your own machine` : 'nothing else'}. It looks along its own +X, ${camera.spec?.fov ?? 70} degrees wide. Cut a hole for the lens, turn it or move it. A clear plate of polycarbonate may stay.`;
