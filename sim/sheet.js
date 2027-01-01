// How a tooth gets through metal, and what it meets on the way.
//
// Milling turns everything in the way into chips and costs the cutting energy of the material for every mm3. A plate
// that is thinner than the tooth is wide is not milled: it tears open along the edges of the tooth and the strip
// between them curls away. That costs work along the length of the tear, not for the volume, which is why three
// millimetres of aluminium open up for a few hundred joules and a block of it shrugs them off.
//
//   resistance(material, t)          J per mm2 of torn edge of a plate t mm thick
//   costPerMm3(item, material, ...)  J per mm3 for what this tooth takes out of this item: chips or tear, the cheaper
//   wallOf(item)                     how thick its plates are, mm
//   layersIn(list, sector)           the solids a tooth goes through, in the order in which it meets them

const { max, min, sqrt, atan2 } = Math;

/**
 * Tearing a plate open with a blunt tool: F = 3.28 s t^1.6 w^0.4 d^0.2 for the two edges together (Wierzbicki and
 * Thomas, Closed-form solution for wedge cutting force through thin metal sheets, 1993; w how far it has cut, 50 mm
 * here, d how far the edges open before they part, 1 mm). In 3 mm of 6061 that is 6.5 kN, or 6.5 J for each mm of
 * slot. Per area of torn edge it grows with t^0.6. What stretches further before it parts costs more.
 */
const LIKE = { uts: 310, stretch: 0.12, t: 3, J: 1.08 };

export function resistance({ uts = 300, tough = 36, brittle = 0 }, t) {
  const stretch = max(tough / max(uts, 1), 0.002);
  return LIKE.J * (uts / LIKE.uts) * (t / LIKE.t) ** 0.6 * (stretch / LIKE.stretch) ** 0.3 * (1 - 0.6 * brittle);
}

/** Twice the volume over the surface: the thickness of a plate, a third of the size of a block. */
export function wallOf(item) {
  if (!item?.solid) return Infinity;
  if (item.wallAt !== item.gouges) {
    item.wallAt = item.gouges;
    item.wall = max(0.3, 2 * item.solid.volume() / max(item.solid.surfaceArea(), 1));
  }
  return item.wall;
}

/** mm3: what is in the tooth's way, wide: the width of the tooth in mm. cut: J per mm3 as chips. */
export function costPerMm3(item, material, { mm3, wide, cut = material.cut }) {
  if (item?.def?.kind !== 'part' || !(mm3 > 1)) return cut;
  const t = wallOf(item);
  if (!(t < 1.5 * wide)) return cut;
  const area = mm3 / t, across = min(sqrt(area), wide);
  const edges = 2 * area / across + across;                          // both sides and the far end: the strip hangs on by the near one
  return min(cut, resistance(material, t) * t * edges / mm3);
}

/**
 * list: items with their solids. sector: { tool (a solid), start (point → how far round the tooth
 * has turned when it gets there) }. Returns [{ item, mm3, start, stop, at }] of what is really there, first met first.
 */
export function layersIn(list, { tool, start }) {
  const out = [];
  const { min: lo, max: hi } = tool.boundingBox();
  for (const item of list) {
    const b = item.solid.boundingBox();
    if ([0, 1, 2].some((k) => b.min[k] > hi[k] || b.max[k] < lo[k])) continue;
    const both = item.solid.intersect(tool);
    const mm3 = both.volume();
    if (mm3 > 1) out.push({ item, mm3, ...spanOf(both, start), at: middleOf(both.boundingBox()) });
    both.delete();
  }
  return out.sort((a, b) => a.start - b.start);
}

const middleOf = ({ min: a, max: b }) => a.map((x, k) => (x + b[k]) / 2);

function spanOf(solid, angle) {
  const { vertProperties: v, numProp: n } = solid.getMesh();
  let start = Infinity, stop = -Infinity;
  for (let i = 0; i < v.length; i += n) {
    const a = angle(v[i], v[i + 1], v[i + 2]);
    start = min(start, a);
    stop = max(stop, a);
  }
  return { start, stop };
}

/** The angle of a point about the axle, counted from where the tooth goes in. c, x, y: mm, in the frame of the items. */
export function angleFrom(c, x, y, entry) {
  return (px, py, pz) => {
    const d = [px - c[0], py - c[1], pz - c[2]];
    const a = atan2(d[0] * y[0] + d[1] * y[1] + d[2] * y[2], d[0] * x[0] + d[1] * x[1] + d[2] * x[2]) - entry;
    return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  };
}
