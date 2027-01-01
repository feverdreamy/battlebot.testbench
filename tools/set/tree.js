// A tree of boxes round the triangles of the set, so that a ray only looks at the few triangles near its path.
// Comes out as numbers for two textures: nodes (four texels each: both children's boxes) and triangles (three texels each).

export function buildTree(tri, count) {
  const lo = new Float32Array(count * 3), hi = new Float32Array(count * 3), mid = new Float32Array(count * 3), order = new Uint32Array(count);
  for (let t = 0; t < count; t++) {
    order[t] = t;
    for (let c = 0; c < 3; c++) {
      const a = tri[t * 9 + c], b = tri[t * 9 + 3 + c], d = tri[t * 9 + 6 + c];
      lo[t * 3 + c] = Math.min(a, b, d); hi[t * 3 + c] = Math.max(a, b, d);
      mid[t * 3 + c] = (lo[t * 3 + c] + hi[t * 3 + c]) / 2;
    }
  }
  const bounds = new Float32Array(count * 2 * 6), link = new Int32Array(count * 2 * 2), stack = [[0, 0, count]]; let used = 1;
  while (stack.length) {
    const [node, from, to] = stack.pop(), n = to - from, b = node * 6, cl = [Infinity, Infinity, Infinity], ch = [-Infinity, -Infinity, -Infinity], box = [
      Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity
    ];
    for (let k = from; k < to; k++) {
      const t = order[k] * 3;
      for (let c = 0; c < 3; c++) {
        if (lo[t + c] < box[c]) box[c] = lo[t + c];
        if (hi[t + c] > box[c + 3]) box[c + 3] = hi[t + c];
        if (mid[t + c] < cl[c]) cl[c] = mid[t + c];
        if (mid[t + c] > ch[c]) ch[c] = mid[t + c];
      }
    }
    for (let c = 0; c < 6; c++) bounds[b + c] = box[c];
    const cut = n > 3 ? bestCut(order, from, to, lo, hi, mid, cl, ch) : null; let i = from;
    if (cut && cut.cost < n * area(box)) {
      let j = to - 1;
      while (i <= j) {
        const t = order[i]; if (binOf(mid[t * 3 + cut.c], cl[cut.c], cut.wide) < cut.k) i++; else { order[i] = order[j]; order[j--] = t; }
      }
    }
    if (i === from || i === to) { link[node * 2] = from; link[node * 2 + 1] = n; continue; }
    link[node * 2] = used; stack.push([used, from, i], [used + 1, i, to]); used += 2;
  }
  return { nodes: nodeTexels(bounds, link, used), order, used };
}

const BINS = 14, binOf = (x, from, wide) => Math.min(BINS - 1, Math.floor(((x - from) / wide) * BINS));
const area = (b) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x * y + y * z + z * x; };

function bestCut(order, from, to, lo, hi, mid, cl, ch) {
  let best = null;
  for (let c = 0; c < 3; c++) {
    const wide = ch[c] - cl[c]; if (wide < 1e-7) continue;
    const bins = Array.from({ length: BINS }, () => [0, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let k = from; k < to; k++) {
      const t = order[k] * 3, q = bins[binOf(mid[t + c], cl[c], wide)]; q[0]++;
      for (let d = 0; d < 3; d++) { if (lo[t + d] < q[1 + d]) q[1 + d] = lo[t + d]; if (hi[t + d] > q[4 + d]) q[4 + d] = hi[t + d]; }
    }
    const cost = new Float64Array(BINS);
    for (const [start, end, step] of [[0, BINS, 1], [BINS - 1, 0, -1]]) {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; let count = 0;
      for (let k = start; k !== end; k += step) {
        const q = bins[k]; count += q[0];
        for (let d = 0; d < 3; d++) { b[d] = Math.min(b[d], q[1 + d]); b[d + 3] = Math.max(b[d + 3], q[4 + d]); } const to = step > 0 ? k + 1 : k;
        if (to < BINS) cost[to] += count ? count * area(b) : Infinity;
      }
    }
    for (let k = 1; k < BINS; k++) if (isFinite(cost[k]) && (!best || cost[k] < best.cost)) best = { cost: cost[k], c, k, wide };
  }
  return best;
}

// Every node holds the boxes of its two children: a texel with the lower corner and where to go, one with the upper corner and how many
function nodeTexels(bounds, link, used) {
  const out = new Float32Array(used * 16);
  for (let k = 0; k < used; k++) {
    if (link[k * 2 + 1]) continue;
    for (let s = 0; s < 2; s++) {
      const child = link[k * 2] + s, o = k * 16 + s * 8;
      for (let c = 0; c < 3; c++) {
        out[o + c] = bounds[child * 6 + c]; out[o + 4 + c] = bounds[child * 6 + 3 + c];
      } out[o + 3] = link[child * 2 + 1] ? link[child * 2] : child;
      out[o + 7] = link[child * 2 + 1];
    }
  }
  return out;
}
