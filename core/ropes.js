// Ropes: what a winch winds up, and tethers between two links (pins of type rope).
//
//   ropesOf(robot) → [{ id, kind: 'winch' | 'pin', base, tip /* mm at rest */, on: [link index of base, of tip], od /* mm */,
//                       length /* mm */, drum: { at, axis, r, width, item } | null }]
//   ropePath(rope, base, tip) → points of the rope between two places, hanging down where it is longer than the way
//   coilPath(drum, od) → points of the turns that lie on the drum

const plus = (a, b) => a.map((x, k) => x + b[k]);
const minus = (a, b) => a.map((x, k) => x - b[k]);
const times = (a, s) => a.map((x) => x * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a) => Math.hypot(...a);
const unit = (a) => times(a, 1 / (size(a) || 1));
const inMm = (p) => times(p, 1000);

const STRENGTH = 900;          // MPa over the whole section, for a thin braided or steel rope

export function ropesOf(robot) {
  const winches = (robot.drives ?? []).filter((d) => d.type === 'winch' && d.base && d.tip).map((d) => {
    const od = Math.max(1.2, Math.sqrt((4 * (d.breakNm || 3000)) / (Math.PI * STRENGTH)));
    const tip = inMm(d.tip);
    const drum = drumOf(robot, d, tip, od);
    const base = drum ? offDrum(drum, tip, od) : inMm(d.base);
    return { id: d.id, kind: 'winch', base, tip, on: [robot.links[d.to].parent, d.to], od, length: size(minus(tip, base)), drum };
  });
  const tethers = (robot.pins ?? []).filter((p) => p.type === 'rope').map((p) => {
    const asked = (robot.design.pins ?? []).find((x) => x.id === p.id)?.d;
    return { id: p.id, kind: 'pin', base: inMm(p.at), tip: inMm(p.at2), on: [p.a, p.b], od: asked ?? 3, length: p.length * 1000, drum: null };
  });
  return [...winches, ...tethers];
}

function drumOf(robot, drive, tip, od) {
  const item = robot.items[drive.driver];
  const line = item?.line ?? robot.items[drive.from]?.line;
  if (!line) return null;
  const axis = unit(line.dir);
  const middle = item ? times(plus(item.min, item.max), 0.5) : line.p;
  const width = item ? Math.max(3 * od, Math.abs(dot(minus(item.max, item.min), axis.map(Math.abs)))) : 10;
  // The rope runs on and off near the side of the drum that faces its other end
  const along = Math.max(-width / 2 + 2 * od, Math.min(width / 2 - 2 * od, dot(minus(tip, middle), axis)));
  return { at: plus(middle, times(axis, along)), axis, r: 1000 / drive.ratio, width, item: item?.index ?? null };
}

// Where a straight rope from the tip touches the drum: over the top, when there is a choice.
function offDrum(drum, tip, od) {
  const r = drum.r + od / 2;
  const way = minus(tip, drum.at);
  const flat = minus(way, times(drum.axis, dot(way, drum.axis)));
  const d = size(flat);
  if (d <= r) return drum.at;
  const u = unit(flat);
  const side = cross(drum.axis, u);
  const up = side[2] < 0 ? times(side, -1) : side;
  return plus(drum.at, plus(times(u, (r * r) / d), times(up, r * Math.sqrt(1 - (r / d) ** 2))));
}

export function ropePath(rope, base = rope.base, tip = rope.tip) {
  const d = size(minus(tip, base));
  const spare = rope.length - d;
  if (rope.kind === 'winch' || spare < 0.5) return [base, tip];
  const sag = Math.sqrt((3 / 8) * Math.max(d, 1) * spare);
  return Array.from({ length: 17 }, (_, k) => {
    const s = k / 16;
    return plus(plus(times(base, 1 - s), times(tip, s)), [0, 0, -4 * sag * s * (1 - s)]);
  });
}

export function coilPath({ at, axis, r, width }, od) {
  const turns = Math.max(1, Math.min(4, Math.floor(width / od) - 1));
  const x = unit(Math.abs(axis[2]) < 0.9 ? cross(axis, [0, 0, 1]) : cross(axis, [1, 0, 0]));
  const y = cross(axis, x);
  const n = turns * 20;
  return Array.from({ length: n + 1 }, (_, k) => {
    const a = (k / 20) * 2 * Math.PI;
    const along = (k / n - 0.5) * turns * od * 1.05;
    return plus(plus(at, times(axis, along)), plus(times(x, (r + od / 2) * Math.cos(a)), times(y, (r + od / 2) * Math.sin(a))));
  });
}
