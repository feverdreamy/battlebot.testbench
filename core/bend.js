// How a part looks once it is bent: one function, used by the simulation to make its new solid and by the page to draw it.
// Drop-in for core/bend.js: the same names and arguments. The page runs the same sums in the graphics card (bendgl.js), so what is
// seen is what the engine collides with. No imports, no engine, no page. Millimetres, in the frame of the robot as it was drawn.
//
//   grid    how core/sections.js cut the part into stiff cells: { axes: [p, q, r], lo, hi, at: [edges along p], bt: [edges along q], grid: [[a, b], …],
//           seams: [{ i, j, n, u, v, o, H, w1, w2, gap, hollow, wall }] }     wall: how thick the metal is. null: moved as one piece
//   cells   seven numbers for each cell: quaternion x y z w, then a place in METRES:  now = R rest + place. The whole story since the start
//   dents   [{ at, n, a, R, deep, t }]     torn  [seam, …]
//
//   deformerOf(grid, cells, folds, dents, torn) → (p, out) → out     where a point has gone. out may be p itself. folds may be left out
//   foldsOf(grid, cells, torn) → [{ seam, c, mm, u, v, angle, wide }]
//   tableOf(grid, cells, dents, torn), place(table, p, out, tell)     the same in two steps; tell.strain: how far the skin is stretched there
//
// How metal differs from rubber: a cell stays flat, and all of the turn between two cells lies in a narrow hinge at the seam. Creases
// in sheet run in straight pieces between points that are not on a raster. What is pressed together keeps its metal, so it stands up in
// folds with sharp backs. A tube that bends caves in on the inner side.

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const RIGID = 0, SHEET = 1, TUBE = 2, BAR = 3;
export const SHARP = 0.965;                                  // how pointed the backs of folds are: 0 a sine, 1 a triangle
const TOP = Math.asin(SHARP);

/** 0..1 from two whole numbers, always the same (and no sines, which differ from one graphics card to the next). */
export function dice(i, j, k = 0) {
  let h = Math.imul(i + 11, 374761393) ^ Math.imul(j + 7, 668265263) ^ Math.imul(k + 3, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A wave with sharp backs, -1..1, period 2: 0 at whole numbers. */
export const ridge = (x) => Math.asin(SHARP * Math.sin(Math.PI * x)) / TOP;
const tri = (x) => Math.abs(2 * (x - Math.floor(x)) - 1) * 2 - 1;
/** How far a tear leaves its line (mm): it runs in teeth, not straight. */
export const jag = (s) => 3.2 * tri(s / 23) + 1.7 * tri(s / 9.1 + 0.3) + 0.7 * tri(s / 4.3 + 0.7);

export function turnedBy(q, v) {                              // quaternion × vector
  const [x, y, z, w] = q, [a, b, c] = v;
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}

/** Three rows of a rotation matrix from a quaternion, flat. */
export function matrixOf(x, y, z, w) {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ];
}

/** cells → twelve numbers each: nine of the matrix, then the place in mm. */
export function framesOf(cells) {
  const n = cells.length / 7, out = new Float64Array(12 * n);
  for (let c = 0; c < n; c++) {
    const k = 7 * c;
    out.set(matrixOf(cells[k], cells[k + 1], cells[k + 2], cells[k + 3]), 12 * c);
    for (let a = 0; a < 3; a++) out[12 * c + 9 + a] = 1000 * cells[k + 4 + a];
  }
  return out;
}

/** The middle of a cell at rest (mm). In the frames of `soft` the place of a cell is how far this point has moved. */
export function middleOf(grid, k) {
  const { axes, at, bt, lo, hi } = grid, [a, b] = grid.grid[k];
  const x = (at[a] + at[a + 1]) / 2, y = (bt[b] + bt[b + 1]) / 2, z = (lo[2] + hi[2]) / 2;
  return [0, 1, 2].map((c) => axes[0][c] * x + axes[1][c] * y + axes[2][c] * z);
}

const kindOf = (seams, wall) => (!seams.length ? RIGID : seams.some((s) => s.hollow) ? TUBE : wall < 0.12 * Math.max(seams[0].w1, seams[0].w2) ? SHEET : BAR);
const wallOf = (grid) => (grid.seams.length ? grid.seams[0].wall ?? Math.max(0.8, Math.min(grid.hi[2] - grid.lo[2], grid.seams[0].w1, grid.seams[0].w2, 6)) : 1);

/** Half the width over which a seam bends (mm). */
function halfOf(s, m, open, kind, wall) {
  const depth = Math.min(s.w1, s.w2), least = kind === SHEET ? Math.max(2.5 * wall, 4) : kind === TUBE ? 0.45 * depth : 0.5 * depth;
  // a sheet that has lost little stands up in one wide wave; what is pressed further together folds
  const need = open ? least : Math.max((kind === SHEET ? 4 : 0.8) * Math.max(0, -m.along), 0.7 * Math.max(0, m.along), 0.7 * m.aside);
  return Math.min(0.48 * s.gap, Math.max(least, need));
}

/** What the seams went through, for paint that cracks, for the sound of folding and for words. */
export function foldsOf(grid, cells, torn = null) {
  if (!grid?.seams.length) return [];
  const gone = new Set(torn ?? []), wall = wallOf(grid), kind = kindOf(grid.seams, wall);
  return told(grid, cells).map((m, k) => ({ seam: k, c: clamp(-m.along / grid.seams[k].gap, 0, 0.8), mm: -m.along, u: m.bentU, v: m.bentV, angle: Math.hypot(m.bentU, m.bentV), wide: 2 * halfOf(grid.seams[k], m, false, kind, wall) })).filter((f) => !gone.has(f.seam));
}

/** How far a dent goes in r mm from its middle: a round nose, and from there to where the sheet is held it hangs like a tent. */
export const dentAt = ({ a, R, deep }, r) => deep * Math.max(0, Math.log(R / Math.sqrt(r * r + a * a)) / Math.log(R / a));

/** What each seam has gone through, read off its two cells: turned about u and v (rad), moved along n, u and v (mm). */
export function told(grid, T) {
  return grid.seams.map((s) => {
    const qi = T.slice(7 * s.i, 7 * s.i + 4), qj = T.slice(7 * s.j, 7 * s.j + 4), pi = T.slice(7 * s.i + 4, 7 * s.i + 7), pj = T.slice(7 * s.j + 4, 7 * s.j + 7);
    const back = [-qi[0], -qi[1], -qi[2], qi[3]];
    const o = turnedBy(qj, s.o), there = turnedBy(back, [0, 1, 2].map((k) => o[k] + 1000 * (pj[k] - pi[k])));
    const d = there.map((x, k) => x - s.o[k]);
    // conj(qi) × qj
    let r = [
      back[3] * qj[0] + back[0] * qj[3] + back[1] * qj[2] - back[2] * qj[1],
      back[3] * qj[1] - back[0] * qj[2] + back[1] * qj[3] + back[2] * qj[0],
      back[3] * qj[2] + back[0] * qj[1] - back[1] * qj[0] + back[2] * qj[3],
      back[3] * qj[3] - back[0] * qj[0] - back[1] * qj[1] - back[2] * qj[2],
    ];
    if (r[3] < 0) r = r.map((x) => -x);
    const l = Math.hypot(r[0], r[1], r[2]), angle = 2 * Math.atan2(l, r[3]), by = l > 1e-9 ? [r[0] / l * angle, r[1] / l * angle, r[2] / l * angle] : [0, 0, 0];
    return { along: dot(d, s.n), aside: Math.hypot(dot(d, s.u), dot(d, s.v)), bentU: dot(by, s.u), bentV: dot(by, s.v), twist: dot(by, s.n) };
  });
}

const ONE = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], lo: [0, 0, 0], hi: [1, 1, 1], at: [0, 1], bt: [0, 1], grid: [[0, 0]], seams: [] };

/** Everything that depends on the shape and not on the point. ragged: tears run in teeth (only for the eye, the solid is slit straight). */
export function tableOf(grid, cells, dents = null, torn = null, ragged = false) {
  const g = grid ?? ONE, { axes, at, bt, lo, hi, seams, grid: list } = g, na = at.length - 1, nb = bt.length - 1, T = cells;
  const wall = wallOf(g), kind = kindOf(seams, wall);
  const table = { kind, na, nb, axes, at, bt, lo, hi, wall, ragged, lineA: [], lineB: [], nodes: [], cells: [], seamA: [], seamB: [], dents: [] };

  // the cells, by their place. Where the raster has a hole its neighbour stands in
  const known = new Map(list.map(([a, b], k) => [a * nb + b, k]));
  for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) {
    let k = known.get(a * nb + b), least = Infinity;
    if (k === undefined) list.forEach(([c, d], n) => { const far = Math.abs(c - a) + Math.abs(d - b) * 1.01; if (far < least) { least = far; k = n; } });
    table.cells.push({ q: [T[7 * k], T[7 * k + 1], T[7 * k + 2], T[7 * k + 3]], p: [T[7 * k + 4] * 1000, T[7 * k + 5] * 1000, T[7 * k + 6] * 1000] });
  }

  // points where creases meet: a little off the raster in sheet, never at the rim across it
  for (let a = 0; a <= na; a++) for (let b = 0; b <= nb; b++) {
    const wide = (at[na] - at[0]) / na, deep = (bt[nb] - bt[0]) / nb, loose = kind === SHEET ? 0.34 : 0;
    const salt = Math.round(at[0] + 3 * bt[0]);
    table.nodes.push([a > 0 && a < na ? (dice(a, b, salt) - 0.5) * 2 * loose * wide : 0, b > 0 && b < nb ? (dice(b, a, salt + 1) - 0.5) * 2 * loose * deep : 0]);
  }

  const empty = () => ({ high: 0, folds: 1, bentU: 0, bentV: 0, torn: 0, crease: 0, cu: 0, cv: 0, w1: 1, w2: 1 });
  for (let k = 0; k < Math.max(0, na - 1) * nb; k++) table.seamA.push(empty());
  for (let k = 0; k < na * Math.max(0, nb - 1); k++) table.seamB.push(empty());
  const gone = new Set(torn ?? []), news = told(g, T), lines = [new Map(), new Map()];
  seams.forEach((s, e) => {
    const [a, b] = list[s.i], along = list[s.j][0] !== a, k = along ? a : b, line = lines[along ? 0 : 1], m = news[e], open = gone.has(e);
    const was = line.get(k) ?? { h: 0, press: 0, edge: along ? at[a + 1] : bt[b + 1] };
    was.h = Math.max(was.h, halfOf(s, m, open, kind, wall));
    if (!open) was.press = Math.max(was.press, Math.abs(m.along));
    line.set(k, was);
  });
  for (const [n, list, count] of [[0, table.lineA, na - 1], [1, table.lineB, nb - 1]]) for (let k = 0; k < count; k++) {
    const l = lines[n].get(k) ?? { h: 1, press: 0, edge: (n ? bt : at)[k + 1] };
    // folds of a sheet are not all alike: wide and high towards one side, close and low towards the other
    list.push({ edge: l.edge, h: l.h, even: clamp(l.press / (0.4 * l.h)), lean: kind === SHEET ? (dice(k, n, 5) < 0.5 ? -1 : 1) * (0.25 + 0.35 * dice(k, n, 9)) : 0 });
  }
  seams.forEach((s, e) => {
    const [a, b] = list[s.i], along = list[s.j][0] !== a, m = news[e], line = along ? table.lineA[a] : table.lineB[b], into = along ? table.seamA[a * nb + b] : table.seamB[a * (nb - 1) + b];
    const open = gone.has(e), wide = 2 * line.h, lost = open ? 0 : clamp(-m.along / wide, 0, 0.8), half = kind === SHEET ? clamp(44 * wall, 20, 90) : Math.max(s.H, 4);
    into.folds = Math.max(1, Math.round((wide / half) * (kind === SHEET ? clamp(lost / 0.3) : 1)));
    const H = wide / into.folds;
    into.high = lost > 0.004 ? Math.min((2 * H / Math.PI) * Math.sqrt(lost) * (kind === SHEET ? 0.8 : 1), (kind === TUBE ? 0.62 : 0.8) * H) : 0;
    if (kind === BAR) into.high = 0;
    if (!open) { into.bentU = m.bentU; into.bentV = m.bentV; }
    into.torn = open ? 1 : 0;
    into.cu = dot(s.o, s.u); into.cv = dot(s.o, s.v); into.w1 = s.w1 / 2; into.w2 = s.w2 / 2;
    // the skin of a piece of thickness t bent by an angle over a width is stretched by t/2 × angle / width
    into.crease = open ? 0 : (Math.hypot(m.bentU, m.bentV) * (kind === BAR ? s.w2 : 2.2 * wall)) / (2 * wide);
  });
  for (const d of dents ?? []) table.dents.push({ t: d.t ?? wall, at: d.at, n: d.n, a: d.a, R: Math.max(d.R, 1.05 * d.a), deep: d.deep, spin: dice(Math.round(d.at[0]), Math.round(d.at[1]), Math.round(d.at[2])) });
  table.still = kind === RIGID && !table.dents.length;
  return table;
}

// Where a value lies among the cells: which one, and how far over to the next (0..1)
function among(lines, x, out) {
  let k = 0;
  const n = lines.length;
  for (let i = 0; i < n; i++) if (x > lines[i].edge - lines[i].h) k = i; else break;
  if (!n) { out[0] = 0; out[1] = 0; return; }
  const l = lines[k], s = clamp((x - l.edge + l.h) / (2 * l.h)), soft = s * s * (3 - 2 * s);
  out[0] = k; out[1] = soft + (s - soft) * l.even;
}

/** Folds are highest in the middle of a cell and fade into the next: which two cells, and how far over. n cells from lo to hi. */
function fading(x, lo, hi, n, out) {
  const s = clamp(((x - lo) / (hi - lo)) * n - 0.5, 0, n - 1), k = Math.min(Math.max(0, n - 2), Math.floor(s)), u = s - k;
  out[0] = k; out[1] = n > 1 ? u * u * (3 - 2 * u) : 0;
}

const A = [0, 0], B = [0, 0], F = [0, 0];

/** Where point p (mm, at rest) is now. */
export function place(table, p, out = [0, 0, 0], tell = null) {
  const { kind, na, nb, axes, at, bt, lineA, lineB, nodes, cells, seamA, seamB, dents, wall } = table;
  const tear = table.ragged ? 1 : 0;
  let x = p[0], y = p[1], z = p[2], strain = 0;

  for (const d of dents) {                                    // a tent: ln(R / r), with a few folds running out from its foot
    const ex = p[0] - d.at[0], ey = p[1] - d.at[1], ez = p[2] - d.at[2], along = ex * d.n[0] + ey * d.n[1] + ez * d.n[2];
    const rx = ex - along * d.n[0], ry = ey - along * d.n[1], rz = ez - along * d.n[2], r = Math.hypot(rx, ry, rz), same = clamp(2 - Math.abs(along) / (2.5 * d.t + 0.3 * r));
    if (same <= 0) continue;                                  // the wall behind it. A panel is bowed: further out more is let through
    const R = d.R * (1 + 0.11 * star(rx, ry, rz, d)), k = same * Math.max(0, Math.log(R / Math.sqrt(r * r + d.a * d.a)) / Math.log(R / d.a));
    x += d.n[0] * d.deep * k; y += d.n[1] * d.deep * k; z += d.n[2] * d.deep * k;
    if (tell && r < R) strain += Math.min(0.14, 0.4 * (d.deep * r / ((r * r + d.a * d.a) * Math.log(R / d.a))) ** 2 + (0.5 * wall * Math.abs(d.deep)) / (d.a * d.a) * Math.exp(-((r / (0.7 * d.a)) ** 2)));
  }
  if (kind === RIGID) { const c = cells[0], v = turnedBy(c.q, [x, y, z]); out[0] = v[0] + c.p[0]; out[1] = v[1] + c.p[1]; out[2] = v[2] + c.p[2]; if (tell) tell.strain = strain; return out; }

  let a = dot(p, axes[0]), b = dot(p, axes[1]);
  const c = dot(p, axes[2]);
  if (kind === SHEET) {                                       // creases run between points off the raster
    const sa = clamp((a - at[0]) / (at[na] - at[0])) * na, sb = clamp((b - bt[0]) / (bt[nb] - bt[0])) * nb, i = Math.min(na - 1, Math.floor(sa)), j = Math.min(nb - 1, Math.floor(sb)), u = sa - i, v = sb - j;
    const n0 = nodes[i * (nb + 1) + j], n1 = nodes[(i + 1) * (nb + 1) + j], n2 = nodes[i * (nb + 1) + j + 1], n3 = nodes[(i + 1) * (nb + 1) + j + 1];
    a += (n0[0] * (1 - u) + n1[0] * u) * (1 - v) + (n2[0] * (1 - u) + n3[0] * u) * v;
    b += (n0[1] * (1 - u) + n1[1] * u) * (1 - v) + (n2[1] * (1 - u) + n3[1] * u) * v;
  }
  among(lineA, a, A); among(lineB, b, B);
  const i = A[0], j = B[0], j1 = Math.min(nb - 1, j + 1), i1 = Math.min(na - 1, i + 1), fb = B[1], fa = A[1];
  let f0 = fa, f1 = fa, g0 = fb, g1 = fb;

  // folds stand up across the metal; tubes also cave in where they kink
  let up = 0;
  if (lineA.length) {
    const l = lineA[i], s = a - l.edge, s0 = seamA[i * nb + j], s1 = seamA[i * nb + j1];
    if (s0.torn) f0 = s + tear * jag(b + c) > 0 ? 1 : 0;
    if (s1.torn) f1 = s + tear * jag(b + c) > 0 ? 1 : 0;
    if (Math.abs(s) < 1.6 * l.h + 40) {
      if (kind === SHEET) {
        const in01 = (s + l.h) / (2 * l.h);
        if (in01 > 0 && in01 < 1) {
          fading(b, bt[0], bt[nb], nb, F); const m0 = seamA[i * nb + F[0]], m1 = seamA[i * nb + Math.min(nb - 1, F[0] + 1)], v = F[1];
          const way = in01 * (1 + l.lean * (1 - in01));
          up += (m0.high * ridge(way * m0.folds) * (1 - v) + m1.high * ridge(way * m1.folds) * v) / (1 + l.lean * (1 - 2 * in01));
          if (tell) { const e = Math.exp(-(((in01 - 0.5) * 3.2) ** 2)); strain += (m0.crease * (1 - v) + m1.crease * v) * e + backs(m0, way, l.h, wall) * (1 - v) + backs(m1, way, l.h, wall) * v; }
        }
      } else {
        const w = walls(s0, s, p, axes[1], cross(axes[0], axes[1]), l, tell, wall, kind);
        x += w[0]; y += w[1]; z += w[2]; strain += w[3];
      }
    }
  }
  if (lineB.length) {
    const l = lineB[j], s = b - l.edge, s0 = seamB[i * (nb - 1) + j], s1 = seamB[i1 * (nb - 1) + j], in01 = (s + l.h) / (2 * l.h);
    if (s0.torn) g0 = s + tear * jag(a + c) > 0 ? 1 : 0;
    if (s1.torn) g1 = s + tear * jag(a + c) > 0 ? 1 : 0;
    if (in01 > 0 && in01 < 1) {
      fading(a, at[0], at[na], na, F); const m0 = seamB[F[0] * (nb - 1) + j], m1 = seamB[Math.min(na - 1, F[0] + 1) * (nb - 1) + j], v = F[1];
      const way = in01 * (1 + l.lean * (1 - in01));
      up += (m0.high * ridge(way * m0.folds) * (1 - v) + m1.high * ridge(way * m1.folds) * v) / (1 + l.lean * (1 - 2 * in01));
      if (tell) { const e = Math.exp(-(((in01 - 0.5) * 3.2) ** 2)); strain += (m0.crease * (1 - v) + m1.crease * v) * e + backs(m0, way, l.h, wall) * (1 - v) + backs(m1, way, l.h, wall) * v; }
    }
  }
  x += axes[2][0] * up; y += axes[2][1] * up; z += axes[2][2] * up;

  // the four cells around it. Each row has its own way over, so that a tear can end inside a sheet
  const w00 = (1 - f0) * (1 - g0), w10 = f0 * (1 - g1), w01 = (1 - f1) * g0, w11 = f1 * g1;
  const sum = w00 + w10 + w01 + w11 || 1;
  let ox = 0, oy = 0, oz = 0;
  for (let n = 0; n < 4; n++) {
    const w = (n === 0 ? w00 : n === 1 ? w10 : n === 2 ? w01 : w11) / sum;
    if (w < 1e-6) continue;
    const cell = cells[(n & 1 ? i1 : i) * nb + (n & 2 ? j1 : j)], q = cell.q;
    const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
    ox += w * (x + q[3] * tx + q[1] * tz - q[2] * ty + cell.p[0]);
    oy += w * (y + q[3] * ty + q[2] * tx - q[0] * tz + cell.p[1]);
    oz += w * (z + q[3] * tz + q[0] * ty - q[1] * tx + cell.p[2]);
  }
  out[0] = ox; out[1] = oy; out[2] = oz;
  if (tell) tell.strain = strain;
  return out;
}

// How the skin is stretched over the backs of folds: hardly in a low wave, torn in a high one
function backs(s, in01, h, wall) {
  if (!s.high) return 0;
  const H = (2 * h) / s.folds, t = in01 * s.folds, f = Math.abs(t - Math.floor(t) - 0.5) * H;
  return Math.min(0.25, 1.6 * (s.high / H) ** 2) * Math.exp(-((f / (wall + 1.5)) ** 2));
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const W = [0, 0, 0, 0];

// The four walls of a tube: folds go in on two of them where they go out on the others, and a kink caves the inner one in
function walls(k, s, p, u, v, l, tell, wall, kind) {
  W[0] = W[1] = W[2] = W[3] = 0;
  const y = dot(p, u) - k.cu, z = dot(p, v) - k.cv, onU = Math.abs(y) / k.w1 > Math.abs(z) / k.w2, side = onU ? u : v, along = clamp((onU ? z / k.w2 : y / k.w1) / Math.max(Math.abs(y) / k.w1, Math.abs(z) / k.w2, 1e-6), -1, 1), sign = (onU ? y : z) < 0 ? -1 : 1;
  const flat = Math.cos(Math.PI / 2 * along), in01 = (s + l.h) / (2 * l.h);
  let off = 0;
  if (kind === TUBE) {
    if (k.high && in01 > 0 && in01 < 1) {
      off += (onU ? 1 : -1) * k.high * ridge(in01 * k.folds) * Math.sqrt(flat);
      if (tell) W[3] += backs(k, in01, l.h, wall) * (0.35 + 0.65 * flat);
    }
    const angle = onU ? k.bentV : -k.bentU, inner = angle * sign > 0, reach = 0.62 * (k.w1 + k.w2), depth = onU ? k.w1 : k.w2, far = Math.abs(s) / reach;
    if (far < 1) {
      const cave = Math.min(0.85 * depth, 1.1 * depth * Math.abs(angle)), ramp = (1 - far * far) ** 2;
      if (inner) { off -= cave * ramp * flat; if (tell) W[3] += Math.min(0.2, Math.abs(angle) * 0.16) * Math.exp(-((s / (2 * wall + 4)) ** 2)) * flat; }
      const other = onU ? -k.bentU : k.bentV, half = onU ? k.w2 : k.w1, near = clamp(0.5 + 0.5 * along * (other > 0 ? 1 : -1));
      off += Math.min(0.32 * half, 0.42 * half * Math.abs(other)) * ramp * flat * near;      // the walls beside it have to go somewhere: out
    }
  }
  if (tell && in01 > 0 && in01 < 1) W[3] += k.crease * Math.exp(-(((in01 - 0.5) * 3) ** 2));
  W[0] = side[0] * sign * off; W[1] = side[1] * sign * off; W[2] = side[2] * sign * off;
  return W;
}

// -1..1 round a dent: where its foot reaches further out
function star(x, y, z, d) {
  const [n0, n1, n2] = d.n, e = Math.abs(n2) < 0.8 ? [-n1, n0, 0] : [0, -n2, n1], l = Math.hypot(...e) || 1, u = (x * e[0] + y * e[1] + z * e[2]) / l;
  const f = [n1 * e[2] - n2 * e[1], n2 * e[0] - n0 * e[2], n0 * e[1] - n1 * e[0]], v = (x * f[0] + y * f[1] + z * f[2]) / l, a = Math.atan2(v, u);
  return Math.cos(3 * a + 6.2832 * d.spin) * 0.6 + Math.cos(5 * a + 9.1 * d.spin) * 0.4;
}

export function deformerOf(grid, cells, folds = null, dents = null, torn = null) {
  const table = tableOf(grid, cells, dents, torn);
  return (p, out = [0, 0, 0]) => place(table, p, out);
}
