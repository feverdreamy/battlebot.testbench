// Little shapes that turn up on many things: on patches, medals, wheel trims, in tallies, cut out of cow patches. Plain
// numbers, so that the page can use them as well as the print shop.
//   MARKS                 their names
//   markOf(name, size)    → [[outer, hole, …], …]     islands, mm, middle at 0, `size` across the longer side. Animals look to the left
//   frameOf(name, w, h)   → [[x, y], …]               the edge of a badge, a sign, a patch: round, shield, bar, diamond, pennant, octagon,
//                                                      triangle, arrow, wings, plate
// A line: points 'x,y' on a field from -5 to 5; ~ in front of a point: the line only bends towards it. (x,y,r) is a circle.
const { PI, cos, sin, max, min } = Math;

const DRAWN = {
  duck: ['4.8,1.8 ~4.8,-4 ~0.4,-4 ~-3.7,-4 ~-3.7,-0.9 ~-3.4,0.3 -2.2,0.6 ~-3.1,1 -3.2,1.9 -4.9,1.2 ~-5,2.3 -3.3,3 ~-3.1,4.9 ~-1.2,4.9 ~1,4.9 ~1,2.8 ~1,1.4 0.2,0.7 ~2.6,0.9 4.8,1.8|(-1.7,3.2,0.42)'],
  bolt: ['0.6,5 -3,-0.6 -0.4,-0.6 -1.5,-5 3,1.1 0.5,1.1 2.4,5'],
  heart: ['0,-4.6 ~-5,-0.6 ~-5,2.4 ~-4.9,4.6 ~-2.4,4.6 ~-0.6,4.5 0,2.6 ~0.6,4.5 ~2.4,4.6 ~4.9,4.6 ~5,2.4 ~5,-0.6 0,-4.6'],
  skull: ['-4,0.6 ~-4.6,5 ~0,5 ~4.6,5 4,0.6 ~3.8,-0.9 2.5,-1.4 2.4,-4 ~2.4,-4.7 1.5,-4.7 1.2,-3.6 0.9,-4.8 -0.9,-4.8 -1.2,-3.6 -1.5,-4.7 ~-2.4,-4.7 -2.4,-4 -2.5,-1.4 ~-3.8,-0.9 -4,0.6|(-1.75,0.9,1.15)|(1.75,0.9,1.15)|0,-0.6 -0.65,-1.9 0.65,-1.9'],
  spanner: ['-1.15,5 -1.15,3.1 1.15,3.1 1.15,5 ~3.2,4.4 ~3,2.4 ~2.4,1.2 0.95,0.8 0.95,-1.3 ~2.6,-1.7 ~2.6,-3.2 ~2.6,-5 ~0,-5 ~-2.6,-5 ~-2.6,-3.2 ~-2.6,-1.7 -0.95,-1.3 -0.95,0.8 ~-2.4,1.2 ~-3,2.4 ~-3.2,4.4 -1.15,5|(0,-3.2,1.05)'],
  crown: ['-4.2,-3.4 4.2,-3.4 4.8,2.4 2.2,0 0,3.6 -2.2,0 -4.8,2.4', '(0,4.1,0.75)', '(4.7,2.9,0.6)', '(-4.7,2.9,0.6)'],
  flame: ['0,-5 ~-4.6,-4.8 ~-4,-0.8 ~-3.6,1 -2,2.4 ~-1.9,0.7 -0.9,0.3 ~-1.6,3 1,5 ~0.6,2.6 2.3,1.2 ~4.2,-0.8 ~3.9,-4.8 0,-5|0,-4 ~-1.9,-3.6 ~-1.3,-1.8 0.2,-0.4 ~0.2,-1.6 1,-2 ~1.9,-3.9 0,-4'],
  fish: ['-4.9,0 ~-2.8,2.9 ~1,2.4 3,0.5 4.9,2.6 ~4,0 4.9,-2.6 3,-0.5 ~1,-2.4 ~-2.8,-2.9 -4.9,0|(-3,0.5,0.45)'],
  moon: ['1.9,4.8 ~-4.6,4.6 ~-4.6,0 ~-4.6,-4.6 1.9,-4.8 ~-1.7,-3.6 ~-1.7,0 ~-1.7,3.6 1.9,4.8'],
  cat: ['-4,-0.8 ~-4.4,2 -3.9,4.8 -1.7,3.1 ~0,3.5 1.7,3.1 3.9,4.8 ~4.4,2 4,-0.8 ~3.4,-4.5 ~0,-4.5 ~-3.4,-4.5 -4,-0.8|-2.8,0.4 ~-1.6,1.8 -0.9,-0.2|2.8,0.4 ~1.6,1.8 0.9,-0.2|0,-1.5 -0.6,-0.9 0.6,-0.9'],
  robot: [
    '-4.4,2.6 -4,3 -0.35,3 -0.35,4 0.35,4 0.35,3 4,3 4.4,2.6 4.4,-3.8 4,-4.2 -4,-4.2 -4.4,-3.8|(-2,0.8,1.05)|(2,0.8,1.05)|-2.6,-2 -2.6,-3 2.6,-3 2.6,-2',
    '(0,4.4,0.6)'
  ],
  kettle: [
    '2.6,-4.2 -2.6,-4.2 ~-3.4,-2.4 -3,-0.4 -4.9,1.8 -3.6,2 -2.4,0.9 ~-1.6,2 -0.7,2.1 -0.7,2.8 0.7,2.8 0.7,2.1 ~3.4,2 ~3.5,-1.4 2.6,-4.2',
    '2.2,1.2 ~5.6,4.4 ~4.8,-2.6 2.8,-2.6 2.9,-1.7 ~3.9,-1.6 ~4.4,2.8 2.6,0.4'
  ],
  cup: [
    '-2.6,4.6 2.6,4.6 ~2.6,0.8 0.5,0 0.5,-2 ~2,-2.6 2.2,-3.4 2.6,-3.4 2.6,-4.8 -2.6,-4.8 -2.6,-3.4 -2.2,-3.4 ~-2,-2.6 -0.5,-2 -0.5,0 ~-2.6,0.8 -2.6,4.6',
    '2.7,3.9 ~5.4,4.4 ~4.6,1 1.7,1 2,1.7 ~3.8,1.7 ~4.2,3.4 2.7,3.1',
    '-2.7,3.9 ~-5.4,4.4 ~-4.6,1 -1.7,1 -2,1.7 ~-3.8,1.7 ~-4.2,3.4 -2.7,3.1'
  ],
  paw: [
    '0,-4.2 ~-3.4,-4.2 ~-3.2,-1.6 ~-1.6,0.6 0,0.6 ~1.6,0.6 ~3.2,-1.6 ~3.4,-4.2 0,-4.2', '(-1.5,2.9,1.25)', '(1.5,2.9,1.25)',
    '(-3.9,1,1.05)', '(3.9,1,1.05)'
  ],
  mushroom: ['-4.8,-0.4 ~-4.8,4.7 ~0,4.7 ~4.8,4.7 4.8,-0.4 1.6,-0.7 ~2.4,-4.6 ~0,-4.6 ~-2.4,-4.6 -1.6,-0.7|(-2,1.9,0.95)|(1.4,2.9,0.8)|(2.9,0.8,0.6)'],
  bone: ['-3,-0.9 ~-4,-2.6 ~-5,-1.4 ~-5,0 -4.6,0 ~-5,0 ~-5,1.4 ~-4,2.6 -3,0.9 3,0.9 ~4,2.6 ~5,1.4 ~5,0 4.6,0 ~5,0 ~5,-1.4 ~4,-2.6 3,-0.9'],
};
const MADE = {
  star: () => [[Array.from({ length: 10 }, (_, k) => {
    const a = PI / 2 + (k * PI) / 5, r = k % 2 ? 2.1 : 5;
    return [r * cos(a), r * sin(a)];
  })]],
  cog: () => [[Array.from({ length: 8 }, (_, k) => [[3.7, -0.62], [4.9, -0.36], [4.9, 0.36], [3.7, 0.62]].map(([r, w]) => {
    const a = ((k + w / 2) * PI) / 4 + PI / 8; return [r * cos(a), r * sin(a)];
  })).flat(), round(0, 0, 1.6)]],
};
export const MARKS = [
  'duck', 'bolt', 'star', 'heart', 'skull', 'spanner', 'crown', 'flame', 'cog', 'fish', 'moon', 'cat', 'robot', 'kettle', 'cup',
  'paw', 'mushroom', 'bone'
];

function round(x, y, r, n = 28) {
  return Array.from({ length: n }, (_, k) => [x + r * cos((2 * PI * k) / n), y + r * sin((2 * PI * k) / n)]);
}
function lineOf(text) {
  if (text[0] === '(') return round(...text.slice(1, -1).split(',').map(Number));
  const p = text.split(' ').map((s) => {
    const soft = s[0] === '~', [x, y] = s.slice(soft ? 1 : 0).split(',').map(Number);
    return { x, y, soft };
  }),
    out = [[p[0].x, p[0].y]], n = p.length;
  for (let k = 1; k <= n; k++) {
    const b = p[k % n]; if (!b.soft) { out.push([b.x, b.y]); continue; }
    const a = out.at(-1), next = p[(k + 1) % n], c = next.soft ? [(b.x + next.x) / 2, (b.y + next.y) / 2] : [next.x, next.y];
    for (let j = 1; j <= 6; j++) {
      const t = j / 6, s = 1 - t;
      out.push([s * s * a[0] + 2 * s * t * b.x + t * t * c[0], s * s * a[1] + 2 * s * t * b.y + t * t * c[1]]);
    }
    if (!next.soft) k++;
  }
  return out.filter((q, k) => { const o = out[(k + 1) % out.length]; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-3; });
}
const areaOf = (l) => l.reduce((s, a, k) => { const b = l[(k + 1) % l.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

const kept = new Map();
/** Outer lines run to the left round, holes to the right */
export function markOf(name, size = 1) {
  if (!kept.has(name)) {
    const raw = MADE[name] ? MADE[name]() : DRAWN[name]?.map((island) => island.split('|').map(lineOf)); if (!raw) return [];
    const all = raw.flat(2), lo = [0, 1].map((c) => min(...all.map((q) => q[c]))),
      hi = [0, 1].map((c) => max(...all.map((q) => q[c]))),
      s = 1 / max(hi[0] - lo[0], hi[1] - lo[1]);
    kept.set(name, raw.map((loops) => loops.map((l, k) => {
      const placed = l.map(([x, y]) => [(x - (lo[0] + hi[0]) / 2) * s, (y - (lo[1] + hi[1]) / 2) * s]);
      return areaOf(placed) > 0 === (k === 0) ? placed : placed.reverse();
    })));
  }
  return kept.get(name).map((loops) => loops.map((l) => l.map(([x, y]) => [x * size, y * size])));
}

// ---- edges of badges, signs and patches ------------------------------------------------------------------------------------

/** Corners made round. points: [x, y, r] */
export function rounded(points, usual = 0) {
  const n = points.length;
  return points.flatMap(([x, y, own], k) => {
    const r = own ?? usual, a = points[(k + n - 1) % n], b = points[(k + 1) % n], da = Math.hypot(a[0] - x, a[1] - y),
      db = Math.hypot(b[0] - x, b[1] - y),
      u = [(a[0] - x) / da, (a[1] - y) / da], v = [(b[0] - x) / db, (b[1] - y) / db], half = Math.acos(
        max(-1, min(1, u[0] * v[0] + u[1] * v[1]))
      ) / 2,
      t = min(r / Math.tan(half), da * 0.49, db * 0.49); if (!(t > 1e-3) || half > 1.55) return [[x, y]];
    const p = [x + u[0] * t, y + u[1] * t], q = [x + v[0] * t, y + v[1] * t];
    return Array.from({ length: 6 }, (_, j) => {
      const f = j / 5, g = 1 - f;
      return [g * g * p[0] + 2 * g * f * x + f * f * q[0], g * g * p[1] + 2 * g * f * y + f * f * q[1]];
    });
  });
}
const FRAMES = {
  round: (w, h) => round(0, 0, 1, 56).map(([x, y]) => [(x * w) / 2, (y * h) / 2]),
  bar: (w, h) => rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], min(w, h) * 0.3),
  plate: (w, h) => rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], min(w, h) * 0.06),
  diamond: (w, h) => rounded([[0, -h / 2], [w / 2, 0], [0, h / 2], [-w / 2, 0]], min(w, h) * 0.08),
  octagon: (w, h) => Array.from({ length: 8 }, (_, k) => {
    const a = ((k + 0.5) * PI) / 4, c = 0.5 / cos(PI / 8);
    return [w * c * cos(a), h * c * sin(a)];
  }),
  triangle: (w, h) => rounded([[-w / 2, -h / 2], [w / 2, -h / 2], [0, h / 2]], min(w, h) * 0.08),
  pennant: (w, h) => rounded([[-w / 2, -h / 2], [w / 2, 0], [-w / 2, h / 2]], h * 0.05),
  arrow: (w, h) => rounded(
    [
      [-w / 2, -h * 0.34], [w * 0.22, -h * 0.34], [w * 0.22, -h / 2], [w / 2, 0], [w * 0.22, h / 2], [w * 0.22, h * 0.34],
      [-w / 2, h * 0.34]
    ],
    h * 0.05
  ),
  shield: (w, h) => lineOf('0,-5 ~-3.6,-3.4 ~-5,-0.6 ~-4.6,2 -5,4.1 ~-2.6,3.7 0,5 ~2.6,3.7 5,4.1 ~4.6,2 ~5,-0.6 ~3.6,-3.4 0,-5').reverse().map(
    ([x, y]) => [(x * w) / 10, (y * h) / 10]
  ),
  // a disc between two wings of four feathers each: its right half from the top to the foot, then the same back up on the left
  wings: (w, h) => {
    const half =
      lineOf('0,5 ~1.2,5 1.55,3.4 ~2.5,4.7 ~4.2,3.4 5,4 ~4.9,2 4.35,1.6 ~4.7,0.3 3.8,0.2 ~4,-1 3.05,-1.1 ~3.1,-2.2 2.2,-2.3 ~1.9,-3 1.55,-3.2 ~1.2,-5 0,-5').map(
      ([x, y]) => [(x * w) / 10, (y * h) / 10]
    );
    return [...half, ...half.slice(1, -1).map(([x, y]) => [-x, y]).reverse()];
  },
};
export const frameOf = (name, w, h = w) => { const l = FRAMES[name](w, h); return areaOf(l) > 0 ? l : l.reverse(); };

// How high things are for a width of 1, and the field for words in them
export const BADGES = {
  shield: [1.12, 0.7, 0.4], round: [1, 0.72, 0.4], wings: [0.46, 0.27, 0.42], bar: [0.36, 0.84, 0.56], octagon: [1, 0.76, 0.4]
};
export const SIGNS = {
  stop: ['octagon', 1], round: ['round', 1], triangle: ['triangle', 0.9], arrow: ['arrow', 0.42], diamond: ['diamond', 1]
};
export const TINS = { wide: ['plate', 0.62], tall: ['plate', 1.35], round: ['round', 1] };
/** Where a tin sign is screwed on */
export const holesOf = (shape, w, h) => (
  shape === 'round' ? [[0, h * 0.455], [0, -h * 0.455]]
    : [-1, 1].flatMap((x) => [-1, 1].map((y) => [x * (w / 2 - w * 0.036), y * (h / 2 - w * 0.036)]))
);

/** Two colours mixed: t of the second one */
export function mix(a, b, t) {
  const part = (colour, k) => parseInt(colour.slice(k, k + 2), 16);
  const both = [1, 3, 5].map((k) => Math.round(part(a, k) * (1 - t) + part(b, k) * t));
  return `#${both.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}
