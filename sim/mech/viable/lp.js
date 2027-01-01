// The smallest linear program that does the job: a dense simplex table.
//
//   minimise cost · x   with x >= 0, rows a · x <= b, rows a · x = b (eq: true)
//
// Every row that cannot be kept may be missed at the price `big` for each unit. So there is always an answer, and `missed` says by how
// much the rows fall short: a machine that has no equilibrium still gets told how far it is from one. Rows should be scaled to about 1.

let room = new Float64Array(1 << 16), where = new Int32Array(1 << 11);

/** → { x, value, slack: what one more unit of each <= row would be worth, missed: [by row], short: their sum, tries } */
export function solve(n, cost, rows, big = 1000) {
  const m = rows.length;
  let slacks = 0, arts = 0;
  for (const r of rows) { if (!r.eq) slacks++; if (r.eq || r.b < 0) arts++; }
  const width = n + slacks + arts + 1, last = width - 1, size = (m + 1) * width;
  if (room.length < size) room = new Float64Array(2 * size);
  if (where.length < width) where = new Int32Array(2 * width);
  const T = room;
  T.fill(0, 0, size);
  const basis = new Int32Array(m), slackAt = new Int32Array(m).fill(-1), artAt = new Int32Array(m).fill(-1), top = m * width;
  for (let j = 0; j < n; j++) T[top + j] = cost[j];
  const firstArt = n + slacks;
  let s = n, a = firstArt;
  for (let i = 0; i < m; i++) {
    const { a: row, b, eq } = rows[i], flip = b < 0 ? -1 : 1, at = i * width;
    for (let j = 0; j < n; j++) T[at + j] = flip * row[j];
    T[at + last] = flip * b;
    if (!eq) { T[at + s] = flip; slackAt[i] = s++; }
    if (eq || b < 0) {
      T[at + a] = 1;
      artAt[i] = a;
      basis[i] = a;
      T[top + a++] = big;
      for (let j = 0; j < width; j++) if (j < firstArt || j === last) T[top + j] -= big * T[at + j];
    } else basis[i] = slackAt[i];
  }
  let tries = 0, still = 0, before = Infinity;
  for (; tries < 60 * (m + 10); tries++) {
    // The column that pays most; after a while without progress the first that pays at all, which can't go round in circles
    let col = -1, best = -1e-9 * big;
    for (let j = 0; j < firstArt; j++) {
      if (!(T[top + j] < best)) continue;
      col = j;
      if (still > 40) break;
      best = T[top + j];
    }
    if (col < 0) break;
    let row = -1, least = Infinity, pivot = 0;
    for (let i = 0; i < m; i++) {
      const x = T[i * width + col];
      if (x < 1e-9) continue;
      const ratio = T[i * width + last] / x;
      if (ratio < least - 1e-12 || (ratio < least + 1e-12 && (still > 40 ? basis[i] < basis[row] : x > pivot))) { row = i; least = ratio; pivot = x; }
    }
    if (row < 0) break;                                                          // without end: does not happen with costs >= 0
    // Only where the row has something, and not the columns that never come back
    const at = row * width, k = 1 / T[at + col];
    let full = 0;
    for (let j = 0; j < firstArt; j++) if (T[at + j] !== 0) { T[at + j] *= k; if (j !== col) where[full++] = j; }
    T[at + last] *= k; where[full++] = last;
    T[at + col] = 1;
    for (let i = 0; i <= m; i++) {
      if (i === row) continue;
      const to = i * width, f = T[to + col];
      if (f === 0) continue;
      for (let q = 0; q < full; q++) { const j = where[q]; T[to + j] -= f * T[at + j]; }
      T[to + col] = 0;
    }
    basis[row] = col;
    const now = -T[top + last];
    still = now < before - 1e-10 ? 0 : still + 1;
    before = now;
  }
  const x = new Float64Array(n), missed = new Float64Array(m);
  let value = 0, short = 0;
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] = Math.max(0, T[i * width + last]);
  for (let i = 0; i < m; i++) if (basis[i] >= firstArt) { const k = artAt.indexOf(basis[i]); missed[k] = Math.max(0, T[i * width + last]); short += missed[k]; }
  for (let j = 0; j < n; j++) value += cost[j] * x[j];
  const slack = new Float64Array(m);
  for (let i = 0; i < m; i++) if (slackAt[i] >= 0) slack[i] = Math.max(0, T[top + slackAt[i]]);
  return { x, value, slack, missed, short, tries };
}
