// Cuts made-up parts into cells and lets a movement of space carry them along. For the made-up tape and the sample on the lab page: no engine,
// no solids, runs in node and in the page.
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), unit = (a) => a.map((x) => x / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The raster of a part: along its longest side, and across it when it is a sheet. r is where the sheet faces. */
export function gridOf(mesh, { na = 1, nb = 1, wall = 3, hollow = false } = {}) {
  if (na * nb === 1) return null;
  const { v, i } = mesh, N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], at = (k) => [v[3 * k], v[3 * k + 1], v[3 * k + 2]];
  for (let t = 0; t < i.length; t += 3) {
    const a = at(i[t]), b = at(i[t + 1]), c = at(i[t + 2]), n = cross(b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])), l = len(n) || 1;
    for (let r = 0; r < 3; r++) for (let s = 0; s < 3; s++) N[r][s] += n[r] * n[s] / l;
  }
  let axes;
  if (hollow || nb === 1) axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => ({ a, l: extent(v, a) })).sort((p, q) => q.l[1] - q.l[0] - p.l[1] + p.l[0]).map((x) => x.a);
  else {
    let r = [0.3, 0.5, 0.8]; for (let k = 0; k < 60; k++) r = unit(N.map((row) => dot(row, r)));
    const flat = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => a.map((x, k) => x - r[k] * dot(a, r))).filter((a) => len(a) > 0.6).map(unit).map((a) => ({ a, l: extent(v, a) })).sort((p, q) => q.l[1] - q.l[0] - p.l[1] + p.l[0]);
    axes = [flat[0].a, cross(r, flat[0].a), r];
  }
  const e = axes.map((a) => extent(v, a)), edges = ([lo, hi], n) => Array.from({ length: n + 1 }, (_, k) => lo + (hi - lo) * k / n), g = { axes, lo: e.map((x) => x[0]), hi: e.map((x) => x[1]), at: edges(e[0], na), bt: edges(e[1], nb), list: [], seams: [] };
  const seen = new Set();                                    // cells with metal in them: points strewn over all triangles
  const mark = (p) => { const a = clamp(Math.floor((dot(p, axes[0]) - g.lo[0]) / (g.hi[0] - g.lo[0]) * na), 0, na - 1), b = clamp(Math.floor((dot(p, axes[1]) - g.lo[1]) / (g.hi[1] - g.lo[1]) * nb), 0, nb - 1); seen.add(a * nb + b); };
  for (let t = 0; t < i.length; t += 3) { const p = [at(i[t]), at(i[t + 1]), at(i[t + 2])], n = Math.min(24, Math.ceil(Math.max(len(p[0].map((x, k) => x - p[1][k])), len(p[1].map((x, k) => x - p[2][k])), len(p[2].map((x, k) => x - p[0][k]))) / 60)); for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) mark(p[0].map((x, k) => (x * a + p[1][k] * b + p[2][k] * (n - a - b)) / n)); }
  g.grid = [...seen].sort((a, b) => a - b).map((k) => [Math.floor(k / nb), k % nb]);
  const where = new Map(g.grid.map(([a, b], k) => [a * nb + b, k]));
  const seam = (i0, j0, n, u, line, gap, lo, hi, w) => {
    const V = cross(n, u), hit = [];                         // the metal where the plane of the seam goes through it
    for (let t = 0; t < i.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = at(i[t + a]), q = at(i[t + b]), x = dot(p, n) - line, y = dot(q, n) - line; if ((x < 0) !== (y < 0)) { const c = p.map((z, k) => z + (q[k] - z) * x / (x - y)), s = dot(c, w); if (s >= lo - 1 && s <= hi + 1) hit.push(c); } }
    if (!hit.length) return;
    const U = hit.map((c) => dot(c, u)), W = hit.map((c) => dot(c, V)), u0 = Math.min(...U), u1 = Math.max(...U), v0 = Math.min(...W), v1 = Math.max(...W);
    const o = [0, 1, 2].map((k) => n[k] * line + u[k] * (u0 + u1) / 2 + V[k] * (v0 + v1) / 2), wide = Math.min(u1 - u0, v1 - v0);
    g.seams.push({ i: i0, j: j0, n, u, v: V, o, H: hollow ? 0.983 * (wide * wide * wall) ** (1 / 3) : 6 * wall, w1: u1 - u0, w2: v1 - v0, gap, hollow, wall });
  };
  g.grid.forEach(([a, b], k) => {
    const right = where.get((a + 1) * nb + b), up = b + 1 < nb ? where.get(a * nb + b + 1) : undefined;
    if (a + 1 < na && right !== undefined) seam(k, right, axes[0], axes[1], g.at[a + 1], (g.at[a + 2] - g.at[a]) / 2, g.bt[b], g.bt[b + 1], axes[1]);
    if (up !== undefined) seam(k, up, axes[1], axes[2], g.bt[b + 1], (g.bt[b + 2] - g.bt[b]) / 2, g.at[a], g.at[a + 1], axes[0]);
  });
  return g;
}
export const extent = (v, a) => { let lo = Infinity, hi = -Infinity; for (let k = 0; k < v.length; k += 3) { const s = v[k] * a[0] + v[k + 1] * a[1] + v[k + 2] * a[2]; if (s < lo) lo = s; if (s > hi) hi = s; } return [lo, hi]; };

/** The stiff movement that fits best what happens to a few points (Horn 1987): quaternion and metres. */
function fit(from, to) {
  const n = from.length, a = [0, 0, 0], b = [0, 0, 0]; from.forEach((p, k) => { for (let c = 0; c < 3; c++) { a[c] += p[c] / n; b[c] += to[k][c] / n; } });
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; from.forEach((p, k) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r][c] += (p[r] - a[r]) * (to[k][c] - b[c]); });
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = S;
  const N = [[xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz], [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const push = 2 * Math.max(...N.map((r) => r.reduce((s, x) => s + Math.abs(x), 0))); let q = [1, 0.001, 0.002, 0.003];
  for (let k = 0; k < 400; k++) { const o = N.map((r, i) => r.reduce((s, x, j) => s + x * q[j], push * q[i])), l = Math.hypot(...o); const w = o.map((x) => x / l), far = Math.hypot(...w.map((x, i) => x - q[i])); q = w; if (far < 1e-12) break; }
  const [w, x, y, z] = q, R = [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
  return [x, y, z, w, ...[0, 1, 2].map((r) => (b[r] - dot(R[r], a)) / 1000)];
}

const corners = (g, [a, b]) => { const out = []; for (const x of [g.at[a], g.at[a + 1]]) for (const y of [g.bt[b], g.bt[b + 1]]) for (const z of [g.lo[2], g.hi[2]]) out.push([0, 1, 2].map((k) => g.axes[0][k] * x + g.axes[1][k] * y + g.axes[2][k] * z)); return out; };
export function cellsUnder(item, field) {                            // what a movement of space does to the cells of a part
  const g = item.cells, out = [];
  if (!g) { const { lo, hi } = item.box, pts = []; for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) pts.push([x, y, z]); return Float32Array.from(fit(pts, pts.map((p) => field(p, item)))); }
  for (const c of g.grid) { const pts = corners(g, c); out.push(...fit(pts, pts.map((p) => field(p, item)))); }
  return Float32Array.from(out);
}
