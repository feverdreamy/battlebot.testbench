// Prints on cloth with clean edges. A net has few meshes, so a print of whole meshes looks like cross-stitch. Where a print changes
// its
// colour within a mesh, the mesh is cut in two along that line; the points of the cut hang between the points of the net.
//
//   k.cloth({ …, print: { at: (u, v) → number, colours: [below zero, above zero], fine } })
//     at      signed, about how far it is to the edge of the figure: above zero inside. See `figure`
//     fine    how often a mesh is divided first, for figures that are smaller than a mesh
const { abs, cos, floor, hypot, max, min, PI, sin } = Math;

// What is left of a triangle on one side of the line. Corners are [x, y, level]
function side(corners, sign) {
  const within = (c) => (sign > 0 ? c[2] > 0 : c[2] <= 0), left = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    if (within(a)) left.push(a);
    if (within(a) === within(b)) return;
    const t = a[2] / (a[2] - b[2]);
    left.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]);
  });
  return left;
}

/** → { spots: [[x, y], …] in meshes of the net, above: [0 or 1 for each spot], idx: triangles } */
export function cutPrint({ at, fine = 1 }, nx, ny, gap = () => false) {
  const spots = [], above = [], idx = [], known = new Map(), level = (x, y) => at(x / nx, y / ny);
  const spot = ([x, y], up) => {
    const key = `${x.toFixed(3)} ${y.toFixed(3)} ${up}`;
    if (!known.has(key)) { known.set(key, spots.length); spots.push([x, y]); above.push(up); }
    return known.get(key);
  };
  // the squares a mesh falls into: one if it is of one colour
  const squares = (i, j) => {
    const at_ = [];
    for (let b = 0; b <= fine; b++)
      for (let a = 0; a <= fine; a++) at_.push([i + a / fine, j + b / fine, level(i + a / fine, j + b / fine)]);
    const up = at_[0][2] > 0, wide = fine + 1;
    if (at_.every((c) => c[2] > 0 === up)) return [[at_[0], at_[fine], at_[wide * wide - 1], at_[wide * fine]]];
    return at_.flatMap((c, q) => (q % wide < fine && q < wide * fine ? [[c, at_[q + 1], at_[q + wide + 1], at_[q + wide]]] : []));
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (!gap(i)) for (const c of squares(i, j)) {
    for (const three of [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]) for (const up of [0, 1]) {
      const own = side(three, up ? 1 : -1).map((q) => spot(q, up));
      for (let q = 1; q + 1 < own.length; q++) idx.push(own[0], own[q], own[q + 1]);
    }
  }
  return { spots, above, idx };
}

// Figures to be sewn on. x to the right, y up, about -1 to 1; above zero inside
const disc = (x, y, cx, cy, r) => r - hypot(x - cx, y - cy);
const bar = (x, y, ax, ay, bx, by, r) => {
  const [dx, dy] = [bx - ax, by - ay], t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return r - hypot(x - ax - dx * t, y - ay - dy * t);
};
function polygon(points) {
  return (x, y) => {
    let near = 1e9, inside = false;
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length];
      near = min(near, -bar(x, y, ax, ay, bx, by, 0));
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    });
    return inside ? near : -near;
  };
}
const FIGURES = {
  bolt: polygon([[0.12, 1], [-0.52, -0.12], [-0.08, -0.12], [-0.34, -1], [0.56, 0.24], [0.1, 0.24], [0.5, 1]]),
  star: polygon(Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 0.42 : 1, a = PI / 2 + (i * PI) / 5;
    return [r * cos(a), r * sin(a)];
  })),
  skull: (x, y) => {
    const q = abs(x), head = max(disc(q, y, 0, 0.36, 0.56), min(0.33 - q, min(y + 0.42, 0.3 - y))),
      holes = max(
        disc(q, y, 0.24, 0.3, 0.165), polygon([[0, 0.12], [0.09, -0.06], [-0.09, -0.06]])(x, y),
        min(0.022 - abs(q - 0.12), -0.2 - y)
      ),
      bones = max(
        bar(x, y, -0.8, -0.95, 0.8, -0.5, 0.075), bar(x, y, 0.8, -0.95, -0.8, -0.5, 0.075), disc(q, y, 0.86, -0.88, 0.1),
        disc(q, y, 0.82, -1.0, 0.1), disc(q, y, 0.86, -0.57, 0.1), disc(q, y, 0.8, -0.45, 0.1)
      );
    return max(min(head, -holes), bones);
  },
};
/** A figure of the given size, mm, in the middle of a cloth of W by H; v runs downwards */
export const figure = (name, W, H, size, [cx, cy] = [0.5, 0.5]) => {
  const one = FIGURES[name];
  return one && ((u, v) => one(((u - cx) * W * 2) / size, ((cy - v) * H * 2) / size));
};
/** To and fro between 1 and -1, once every whole number: for stripes and squares */
export const wave = (t) => 1 - 4 * abs(t - floor(t) - 0.5);
