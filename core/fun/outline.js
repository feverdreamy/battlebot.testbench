// The outline of what one sees of a thing from one side, a little way in from its edge: what "the rim" means for a line that runs all
// round. Works for any shape: a round lid, a frame that is open in the middle, a U, a star.
//
//   outlineOf(own, w, h, inset)     own: 1 where the picture shows it, w × h cells · inset: cells in from the edge
//     → [[x, y], …] a closed loop in cells, against the clock, or null when it is too thin for that everywhere
const { max, min, hypot, floor } = Math;
const NOTCH = 3;                             // cells: screw heads and other small things on the edge do not dent the line

/** Cells to the nearest one that is not `is` (1 at the edge). Two sweeps, exact enough for a line of tape */
function depthOf(is, w, h) {
  const d = new Float32Array(w * h), D = Math.SQRT2, at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    d[k] = is[k] ? min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D) : 0;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const k = y * w + x;
    if (is[k]) d[k] = min(d[k], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
  }
  return d;
}

// The largest piece of it without its holes, its notches filled
function solidOf(own, w, h) {
  // grow, look for what is outside, and take the growth back
  const W = w + 2 * NOTCH + 2, H = h + 2 * NOTCH + 2, off = NOTCH + 1, empty = new Uint8Array(W * H).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (own[y * w + x]) empty[(y + off) * W + x + off] = 0;
  const away = depthOf(empty, W, H), group = new Int32Array(W * H), size = [0];
  // depthOf takes what is past the picture for solid; the frame of empty cells round it is always outside
  const grown = (k) => { const x = k % W, y = floor(k / W); return x > 0 && y > 0 && x < W - 1 && y < H - 1 && away[k] <= NOTCH && nearOwn(own, w, h, x - off, y - off); };
  for (let k = 0; k < W * H; k++) if (!group[k] && grown(k)) size.push(flood(group, k, size.length, W, H, grown));
  const best = size.indexOf(max(...size.slice(1), 0), 1);
  if (best < 1) return null;
  const outside = new Int32Array(W * H);
  flood(outside, 0, 1, W, H, (k) => group[k] !== best);
  const back = depthOf(outside.map((x) => (x ? 0 : 1)), W, H), solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (back[(y + off) * W + x + off] > NOTCH) solid[y * w + x] = 1;
  return solid;
}
function nearOwn(own, w, h, x, y) {
  for (let b = max(0, y - NOTCH); b <= min(h - 1, y + NOTCH); b++)
    for (let a = max(0, x - NOTCH); a <= min(w - 1, x + NOTCH); a++) if (own[b * w + a] && hypot(a - x, b - y) <= NOTCH + 0.01) return true;
  return false;
}
function flood(mark, from, name, w, h, is) {
  const stack = [from]; let n = 0; mark[from] = name;
  while (stack.length) {
    const k = stack.pop(), x = k % w; n++;
    for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < w * h && !mark[q] && is(q)) { mark[q] = name; stack.push(q); }
  }
  return n;
}

// Marching squares over the depth, where it is `level`
function loops(depth, w, h, level) {
  const next = new Map(), at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -level : depth[y * w + x] - level);
  const cut = (x0, y0, x1, y1) => { const a = at(x0, y0), b = at(x1, y1), t = a / (a - b); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; };
  // solid on the left of the way it runs: against the clock round the outside. Every step ends on the next one's beginning
  const WAY = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
  const side = (x, y, k) => (k === 0 ? `h${x},${y}` : k === 1 ? `v${x + 1},${y}` : k === 2 ? `h${x},${y + 1}` : `v${x},${y}`);
  const point = (x, y, k) => (k === 0 ? cut(x, y, x + 1, y) : k === 1 ? cut(x + 1, y, x + 1, y + 1) : k === 2 ? cut(x, y + 1, x + 1, y + 1) : cut(x, y, x, y + 1));
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const kind = (at(x, y) > 0) | ((at(x + 1, y) > 0) << 1) | ((at(x + 1, y + 1) > 0) << 2) | ((at(x, y + 1) > 0) << 3);
    for (const [a, b] of WAY[kind] ?? []) next.set(side(x, y, a), { to: side(x, y, b), p: point(x, y, a) });
  }
  const out = [];
  while (next.size) {
    const loop = [], first = next.keys().next().value;
    for (let k = first; next.has(k);) { const { to, p } = next.get(k); next.delete(k); loop.push([p[0] + 0.5, p[1] + 0.5]); k = to; }
    out.push(loop);
  }
  return out;
}
const areaOf = (loop) => loop.reduce((s, p, k) => { const q = loop[(k + 1) % loop.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

export function outlineOf(own, w, h, inset) {
  const solid = solidOf(own, w, h);
  if (!solid) return null;
  const all = loops(depthOf(solid, w, h), w, h, inset + 0.5).filter((l) => l.length > 12), sized = all.map((l) => Math.abs(areaOf(l))),
    best = all[sized.indexOf(max(...sized, 0))];
  if (!best) return null;
  if (areaOf(best) < 0) best.reverse();
  // the steps of the picture are taken out of it
  const n = best.length;
  let line = best;
  for (let round = 0; round < 2; round++) line = line.map((_, k) => [0, 1].map((j) => (line[(k + n - 2) % n][j] + 2 * line[(k + n - 1) % n][j] + 3 * line[k][j] + 2 * line[(k + 1) % n][j] + line[(k + 2) % n][j]) / 9));
  // it begins in the middle of the right side
  const y = (min(...line.map((p) => p[1])) + max(...line.map((p) => p[1]))) / 2, right = max(...line.map((p) => p[0]));
  const start = line.reduce((b, p, k) => (hypot(p[0] - right, p[1] - y) < hypot(line[b][0] - right, line[b][1] - y) ? k : b), 0);
  return [...line.slice(start), ...line.slice(0, start)];
}
