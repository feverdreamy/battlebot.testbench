// Gives every surface of the set a place of its own in one light map.
// Each piece is cut into patches that look along ±x, ±y or ±z of the piece itself, so a board gives six rectangles.
import { weld } from './kit.js';

// pieces → { pieces: [{ …, vertices, index, uv }], width, height }. uv is in texels. `scale` thins out all densities at once.
export function unwrap(pieces, { width = 2048, limit = 2048, scale = 1 } = {}) {
  for (let k = scale; ; k *= 0.93) {
    const charts = [], cut = pieces.map((piece, n) => chartsOf(piece, n, k, charts)), height = pack(charts, width);
    if (height > limit) continue;
    return {
      pieces: pieces.map((piece, n) => finish(piece, cut[n], charts)), width, height: Math.ceil(height / 4) * 4, scale: k,
      charts: charts.length
    };
  }
}

function chartsOf(piece, n, scale, charts) {
  const { flat: p, index } = piece, count = index.length / 3, id = piece.weld ??= weld(p), side = new Uint8Array(count), parent = Int32Array.from({ length: count }, (_, t) => t);
  const root = (t) => { while (parent[t] !== t) t = parent[t] = parent[parent[t]]; return t; };
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [
      index[t * 3] * 3, index[t * 3 + 1] * 3, index[t * 3 + 2] * 3
    ], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const q = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx], m = q.map(Math.abs), k = m[2] >= m[0] * 0.999 && m[2] >= m[1] * 0.999 ? 2 : m[1] >= m[0] * 0.999 ? 1 : 0;
    side[t] = k * 2 + (q[k] < 0 ? 1 : 0);
  }
  const edges = new Map();
  for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) {
    const a = id[index[t * 3 + k]], b = id[index[t * 3 + ((k + 1) % 3)]], key = (a < b ? a * 1048576 + b : b * 1048576 + a) * 8 + side[t], other = edges.get(key);
    if (other === undefined) edges.set(key, t); else parent[root(t)] = root(other);
  }
  const mine = new Map(), of = new Int32Array(count), lux = piece.lux * scale;
  for (let t = 0; t < count; t++) {
    const r = root(t);
    if (!mine.has(r)) {
      mine.set(r, charts.length); charts.push({ piece: n, axis: side[t] >> 1, lux, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity] });
    }
    const c = charts[(of[t] = mine.get(r))], u = (c.axis + 1) % 3, v = (c.axis + 2) % 3;
    for (let k = 0; k < 3; k++) {
      const at = index[t * 3 + k] * 3; c.lo[0] = Math.min(c.lo[0], p[at + u]);
      c.hi[0] = Math.max(c.hi[0], p[at + u]); c.lo[1] = Math.min(c.lo[1], p[at + v]);
      c.hi[1] = Math.max(c.hi[1], p[at + v]);
    }
  }
  return of;
}

const PAD = 1;
function pack(charts, width) {
  for (const c of charts) {
    c.w = Math.min(width - 2, Math.round((c.hi[0] - c.lo[0]) * c.lux) + 1);
    c.h = Math.min(width - 2, Math.round((c.hi[1] - c.lo[1]) * c.lux) + 1); c.turned = c.h > c.w;
    if (c.turned) [c.w, c.h] = [c.h, c.w];
  }
  let x = 0, y = 0, row = 0;
  for (const c of [...charts].sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + c.w + PAD * 2 > width) { x = 0; y += row; row = 0; }
    c.x = x + PAD; c.y = y + PAD; x += c.w + PAD * 2; row = Math.max(row, c.h + PAD * 2);
  }
  return y + row;
}

function finish(piece, of, charts) {                         // corners that belong to two patches are doubled
  const known = new Map(), from = [], uv = [], index = new Uint32Array(piece.index.length), p = piece.flat;
  for (let t = 0; t < of.length; t++) for (let k = 0; k < 3; k++) {
    const v = piece.index[t * 3 + k], key = v * 65536 * 16 + of[t]; let at = known.get(key);
    if (at === undefined) {
      const c = charts[of[t]], a = p[v * 3 + ((c.axis + 1) % 3)] - c.lo[0], b = p[v * 3 + ((c.axis + 2) % 3)] - c.lo[1], wide = c.turned ? c.h : c.w, high = c.turned ? c.w : c.h;
      const fu = 0.5 + (a / (c.hi[0] - c.lo[0] || 1)) * (wide - 1), fv = 0.5 + (b / (c.hi[1] - c.lo[1] || 1)) * (high - 1);
      at = from.length; known.set(key, at); from.push(v); uv.push(c.x + (c.turned ? fv : fu), c.y + (c.turned ? fu : fv));
    }
    index[t * 3 + k] = at;
  }
  return { ...piece, from: Uint32Array.from(from), uv: Float32Array.from(uv), chart: of, index, old: piece.index };
}
