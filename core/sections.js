// What a piece of metal can carry where it is cut across, from its real outline, and how a machine is cut up into cells.
//
//   cellsFor(robot) → Map(item id → cells)      every item of a machine as stiff cells with bendable seams between them. Once,
//                                               when it is compiled. cells: see core/bend.js, and for the simulation also
//                                               parts [{ com, share, points, bulk }] in metres (bulk: mm³ of the hull), seams[].section and seams[].k
//   cellsOut(cells) → what the page needs of it (model.items[i].cells in the head of a tape)
//   cutInto(solid, cells) → [{ com, share, points }]    the cells of a solid that has changed since
//   seamOf(solid, cells, seam, stuff, at) → { section, k }   the weakest section near a seam, and what it stands
//   sectionAt(solid, frame) → { area, I1, I2, Z1, Z2, J, hollow, w1, w2, wall }      one cross-section (mm)
//   strengthOf(section, material, gap) → stiffness and what it takes to make it give for good (N, N·mm)
//   dentOf(material, t, { J, N, a, R }) → how deep something blunt goes into a sheet
//   flowOf(material), stretchOf(material), rateFactor(material, perSecond)
//
// A beam is cut across its length, a plate or an open frame both ways. A bought part bends when its row says of what:
// bends: { material, t } = as a shell of that metal, t mm thick. Everything else is one cell: only its joints give.
// Lengths in mm, forces in N, in the frame of the robot as it was drawn.

import { wasm, meshOf, measure } from './geometry.js';
import { COMPONENTS } from './catalog.js';
import { MATERIALS } from './catalog/materials.js';

const HEAVY = 100;          // kg. From here on a machine bends; lighter ones are too stiff for it to show
const MOST = 8, MOST_WIDE = 4;
const FINE = 0.0015;        // share of the machine's mass that a cell of a sheet should have: lighter ones would count for more than they weigh
const OPEN = 200;           // mm. A bracket smaller than that stays as it is
const CORNERS = 90;         // of the hull of a cell, then it is thinned out

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const SOFT = new Set(['rubber', 'foam', 'vinyl']);

/** MPa it flows at: half way between the first yield and the most it takes. */
export const flowOf = (m) => ((m.yield ?? 250) + (m.uts ?? 400)) / 2;

/** How far it stretches before it tears. The energy it takes up per volume, over the stress it takes it up at. */
export const stretchOf = (m) => m.stretch ?? clamp((m.tough ?? 30) / flowOf(m), 0.004, 0.6);

/**
 * Metal hit fast holds more: 1 + (rate / D)^(1/q), Cowper and Symonds. For the stress it flows at, not the one it first
 * yields at, mild steel has D 6844 /s and q 3.91 (Abramowicz and Jones, crushed tubes): 1.2 at 27 /s, 1.4 at 200 /s.
 * High-strength steel gains a third of that, aluminium nothing worth counting.
 */
export function rateFactor(m, perSecond) {
  const rate = Math.max(perSecond, 0);
  if (m.family === 'steel') return 1 + ((m.yield ?? 250) < 400 ? 1 : 0.35) * (rate / 6844) ** (1 / 3.91);
  if (m.family === 'titanium') return 1 + 0.5 * (rate / 6844) ** (1 / 3.91);
  return 1 + rate / 6500 * 0.1;
}

/** One cross-section. frame: { o, u, v, n } with u, v in the plane and n across it (unit vectors, mm). shell: only a skin so thick carries. */
export function sectionAt(solid, { o, u, v, n }, shell = 0) {
  // Into the plane: rows u, v, n. Manifold takes column-major 4 x 4.
  const turned = solid.transform([u[0], v[0], n[0], 0, u[1], v[1], n[1], 0, u[2], v[2], n[2], 0, -dot(o, u), -dot(o, v), -dot(o, n), 1]);
  const flat = turned.slice(0);
  let loops = flat.toPolygons();
  if (shell && loops.length) {
    // A housing: only its skin carries, whatever is drawn inside.
    const outer = loops.filter((l) => areaOf(l) > 0), inside = new (wasm().CrossSection)(outer, 'Positive'), less = inside.offset(-shell, 'Miter');
    loops = [...outer, ...less.toPolygons().map((l) => [...l].reverse())];
    inside.delete();
    less.delete();
  }
  turned.delete();
  flat.delete();
  return loops.length ? sectionOfLoops(loops) : null;
}

export function sectionOfLoops(loops) {
  let A = 0, Sx = 0, Sy = 0, Ixx = 0, Iyy = 0, around = 0;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const [a, b] = loop[i], [c, d] = loop[(i + 1) % loop.length];
      const w = a * d - c * b;
      A += w / 2; Sx += (a + c) * w / 6; Sy += (b + d) * w / 6;
      Ixx += (b * b + b * d + d * d) * w / 12; Iyy += (a * a + a * c + c * c) * w / 12;
      around += Math.hypot(c - a, d - b);
      x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
    }
  }
  if (!(A > 0.01)) return null;
  const [cx, cy] = [Sx / A, Sy / A];
  const I1 = Ixx - A * cy * cy, I2 = Iyy - A * cx * cx;             // about u, about v
  const holes = loops.filter((l) => areaOf(l) < 0);
  const hollow = holes.length > 0 && Math.max(...holes.map((l) => -areaOf(l))) > 0.2 * (x1 - x0) * (y1 - y0);
  const wall = 2 * A / around;                                       // mean thickness: exact for thin walls and strips
  return {
    area: A, centre: [cx, cy], I1, I2, hollow, wall, w1: x1 - x0, w2: y1 - y0,
    Z1: plasticModulus(loops, 1, y0, y1, A), Z2: plasticModulus(loops, 0, x0, x1, A),
    J: hollow ? 0.9 * (I1 + I2) : Math.min(0.85 * (I1 + I2), 4 * Math.min(I1, I2)),
  };
}

const areaOf = (loop) => loop.reduce((s, [a, b], i) => { const [c, d] = loop[(i + 1) % loop.length]; return s + (a * d - c * b) / 2; }, 0);

// When all of it flows, half the area pulls and half pushes: the sum of |distance from that line| over the area.
function plasticModulus(loops, k, lo, hi, area) {
  // Exact: ∫ g(y) dA = the sum over all edges of ∫ x g(y) dy, and x is linear in y along an edge.
  if (!(hi > lo)) return 0;
  const sign = k ? 1 : -1;                                          // with the two axes swapped the loops run the other way round
  const sum = (m, first) => {
    let out = 0;
    for (const loop of loops) for (let i = 0; i < loop.length; i++) {
      const p = loop[i], q = loop[(i + 1) % loop.length], [y0, y1, x0, x1] = [p[k] - m, q[k] - m, p[1 - k], q[1 - k]];
      if (y0 === y1) continue;
      const s = (x1 - x0) / (y1 - y0), c = x0 - s * y0;
      const F = (y) => first ? c * y * y / 2 + s * y ** 3 / 3 : c * y + s * y * y / 2;      // ∫ (c + s y) y dy, ∫ (c + s y) dy
      const above = (a, b) => F(Math.max(b, 0)) - F(Math.max(a, 0));
      out += first ? 2 * above(y0, y1) - (F(y1) - F(y0)) : above(y0, y1);
    }
    return sign * out;
  };
  let [a, b] = [lo, hi];
  for (let n = 0; n < 40; n++) { const m = (a + b) / 2; if (sum(m, false) > area / 2) a = m; else b = m; }
  return Math.abs(sum((a + b) / 2, true));
}

/**
 * What a section stands. gap: mm from the middle of one cell to the middle of the next.
 *
 * pull     A σ                                         all of it flows
 * push     the same, or less where it buckles between two cells or folds up like a concertina:
 *          thin square tube, mean folding force 13.06 σ b^(1/3) t^(5/3)  (Wierzbicki and Abramowicz)
 * M1, M2   Z σ, and a thin tube keeps only part of that once its side has caved in (Kecman): `keeps`
 */
export function strengthOf(s, m, gap) {
  const flow = flowOf(m), E = m.modulus ?? 100000, G = E / 2.6;
  const least = Math.min(s.I1, s.I2);
  const squash = s.area * flow;
  const euler = Math.PI ** 2 * E * least / gap ** 2;
  const b = (s.w1 + s.w2) / 2;
  const fold = s.hollow ? Math.min(squash, 13.06 * flow * b ** (1 / 3) * s.wall ** (5 / 3)) : squash;
  const slender = s.hollow ? s.wall / b : 1;
  // A sheet held along an edge keeps a strip beside it standing when the rest has buckled (von Karman): 0.95 t² √(E σ).
  const sheet = !s.hollow && Math.max(s.w1, s.w2) > 12 * s.wall;
  const strip = sheet ? Math.min(squash, 0.95 * s.wall ** 2 * Math.sqrt(E * flow)) : 0;
  const push = 1 / (1 / squash + 1 / (euler + strip));
  return {
    flow, stretch: stretchOf(m),
    kn: E * s.area / gap, ks: 1 / (gap / (G * s.area * 0.6) + gap ** 3 / (12 * E * Math.max(s.I1, s.I2))),
    kt: G * s.J / gap, k1: E * s.I1 / gap, k2: E * s.I2 / gap,
    pull: squash, push, fold: sheet ? 0.4 * push : fold, shear: 0.58 * squash,
    M1: s.Z1 * flow, M2: s.Z2 * flow, T: 0.58 * flow * s.J / Math.max(b / 2, s.wall / 2),
    keeps: clamp(0.25 + 7 * slender, 0.25, 1),
    halfWave: s.hollow ? 0.98 * (b * b * s.wall) ** (1 / 3) : 5 * s.wall,
    work: 0.5 * (m.tough ?? 30) * s.area * Math.min(gap, 2 * b) / 1000,       // J until it tears: half its fibres get the full stretch
  };
}

/**
 * A dent: something blunt of radius a (mm) pushed into a sheet of thickness t that is held at radius R.
 * The sheet first bends in rings, then stretches like a tent (rigid-plastic plate, Johansen; membrane cone, Onat and Haythornthwaite):
 *
 *   P(d) = 2 pi M0 (1 + 1/L) + 2 pi σ t d / L,   M0 = σ t² / 2√3,   L = ln(R / a)
 *
 * The depth is what the joules can press in, and no deeper than the force can hold. Torn when the tent has stretched
 * further than the metal can: slope d / (a L) at the rim, strain slope² / 2.
 */
export function dentOf(m, t, { J, N = Infinity, a = 6, R = 60 }) {
  const s = flowOf(m), L = Math.log(Math.max(R, 1.6 * a) / a);
  const ring = 2 * Math.PI * s * t * t / (2 * Math.sqrt(3)) * (1 + 1 / L), tent = 2 * Math.PI * s * t / L;
  const byWork = (Math.sqrt(ring * ring + 2 * tent * J * 1000) - ring) / tent;
  const byForce = Math.max(0, (N - ring) / tent);
  const deep = Math.min(byWork, byForce);
  const strain = (deep / (a * L)) ** 2 / 2;
  return { deep, J: (ring * deep + tent * deep * deep / 2) / 1000, holds: ring, torn: strain > stretchOf(m), a, R };
}

/** Middle, own axes and size of an item, the longest axis first. */
export function ownBox(item) {
  const r = item.place?.r ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const { v } = item.mesh ?? meshOf(item.solid);
  const axes = [0, 1, 2].map((k) => [r[0][k], r[1][k], r[2][k]]);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < v.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const s = v[i] * axes[k][0] + v[i + 1] * axes[k][1] + v[i + 2] * axes[k][2];
      if (s < lo[k]) lo[k] = s;
      if (s > hi[k]) hi[k] = s;
    }
  }
  const order = [0, 1, 2].sort((a, b) => hi[b] - lo[b] - (hi[a] - lo[a]));
  return { axes: order.map((k) => axes[k]), lo: order.map((k) => lo[k]), hi: order.map((k) => hi[k]) };
}

export function cellsFor(robot, { least = HEAVY } = {}) {
  if (!(robot.mass >= least)) return null;
  const out = new Map();
  for (const item of robot.items) if (item.solid && !item.sticker) out.set(item.id, cellsOf(item, robot.materials ?? {}, robot.mass));
  return out;
}

export function cellsOut(cells) {
  if (!cells) return null;
  const r = (x) => Math.round(x * 100) / 100, a = (v) => v.map((x) => Math.round(x * 1e5) / 1e5);
  return {
    axes: cells.axes.map(a), at: cells.at.map(r), bt: cells.bt.map(r), lo: cells.lo.map(r), hi: cells.hi.map(r), grid: cells.grid,
    seams: cells.seams.map((s) => ({ i: s.i, j: s.j, n: a(s.n), u: a(s.u), v: a(s.v), o: s.o.map(r), H: r(s.H), w1: r(s.w1), w2: r(s.w2), gap: r(s.gap), wall: r(s.wall), hollow: s.hollow })),
  };
}

/** What it bends as: its own metal all through, or for something bought the shell its row tells of. */
function stuffOf(item, materials) {
  const bends = item.kind === 'part' ? null : COMPONENTS[item.use]?.bends;
  if (bends) return { ...(materials[bends.material] ?? MATERIALS[bends.material]), shell: bends.t };
  const own = materials[item.material] ?? MATERIALS[item.material] ?? {};
  return (item.kind === 'part' || item.kind === 'shaft') && own.uts && !SOFT.has(own.family) && !item.infill ? { ...own, shell: 0 } : null;
}

/** machine: kg of the whole machine. The cover of a car gets fewer cells than the same sheet on a robot of 110 kg. */
export function cellsOf(item, materials = MATERIALS, machine = 0) {
  const { axes, lo, hi } = ownBox(item), size = hi.map((x, k) => x - lo[k]), stuff = stuffOf(item, materials);
  let na = 1, nb = 1;
  if (stuff && size[0] > 2.5 * size[1]) na = clamp(Math.round(size[0] / (2.2 * size[1])), 2, MOST);
  else if (stuff && size[1] > 5 * size[2]) na = clamp(Math.round(size[0] / (size[1] * 0.27)), 2, MOST);
  if (stuff && size[1] > 8 * size[2] && size[2] < 0.12 * size[0]) nb = clamp(Math.round(size[1] / (size[0] / na)), 2, MOST_WIDE);
  // Forks, a cage, a frame drawn in one piece: mostly air. Its two sides give each for itself, and hold where metal goes across.
  if (stuff && na === 1 && size[0] > OPEN && item.solid.volume() < 0.25 * size[0] * size[1] * size[2]) {
    na = clamp(Math.round(size[0] / (size[1] * 0.27)), 2, 6);
    nb = size[1] > 0.4 * size[0] ? 2 : 1;
  }
  const most = Math.max(2, Math.ceil(item.mass / (FINE * machine)));
  if (na * nb > most && (nb > 1 || size[1] > 8 * size[2])) {
    const less = Math.sqrt(most / (na * nb));
    nb = Math.max(1, Math.round(nb * less));
    na = Math.max(1, Math.min(na, Math.round(most / nb)));
  }
  const cells = { axes, at: edges(lo[0], hi[0], na), bt: edges(lo[1], hi[1], nb), lo, hi, grid: [], seams: [], stuff };
  const all = [];
  for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) all.push([a, b]);
  cells.grid = all;
  const parts = cutInto(item.solid, cells);
  // Places of the raster with nothing in them are left out.
  cells.grid = all.filter((_, k) => parts[k]);
  cells.parts = parts.filter(Boolean);
  if (cells.grid.length < 2) return cells;
  const known = new Map(cells.grid.map(([a, b], k) => [a * 64 + b, k]));
  const [p, q, t] = axes;
  const seam = (i, j, n, u, line, gap) => {
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const s = { i, j, n, u, v, line, gap }, found = seamOf(item.solid, cells, s, stuff);
    if (!found) return;
    const { section, k } = found, { centre } = section;
    cells.seams.push({ ...s, o: n.map((x, c) => x * line + u[c] * centre[0] + v[c] * centre[1]), H: k.halfWave, w1: section.w1, w2: section.w2, wall: section.wall, hollow: section.hollow, section, k });
  };
  cells.grid.forEach(([a, b], i) => {
    const on = known.get((a + 1) * 64 + b), beside = known.get(a * 64 + b + 1);
    if (on !== undefined) seam(i, on, p, q, cells.at[a + 1], (cells.at[a + 2] - cells.at[a]) / 2);
    if (beside !== undefined && b + 1 < nb) seam(i, beside, q, t, cells.bt[b + 1], (cells.bt[b + 2] - cells.bt[b]) / 2);
  });
  return cells;
}

/** The cells of a solid by the raster it was once given: middle (m), share of the volume, corners of the hull (m). null: empty. */
export function cutInto(solid, cells) {
  const { axes: [p, q], at, bt, grid } = cells, out = [];
  if (at.length === 2 && bt.length === 2) return [partOf(solid, 1)];
  const whole = solid.volume(), strips = new Map();
  for (const [a, b] of grid) {
    if (!strips.has(a)) strips.set(a, between(solid, p, at[a], at[a + 1], a === 0, a === at.length - 2));
    const strip = strips.get(a), one = bt.length === 2 ? strip : between(strip, q, bt[b], bt[b + 1], b === 0, b === bt.length - 2), v = one.volume();
    out.push(v > 1 && v > 1e-4 * whole / grid.length ? partOf(one, v / whole) : null);
    if (one !== strip) one.delete();
  }
  for (const s of strips.values()) s.delete();
  return out;
}

function partOf(solid, share) {
  const m = measure(meshOf(solid)), round = solid.hull(), { v } = meshOf(round);
  const bulk = round.volume();
  round.delete();
  const n = v.length / 3, step = n > CORNERS ? Math.ceil(n / 30) : 1, points = [];
  for (let i = 0; i < n; i += step) points.push(v[3 * i] / 1000, v[3 * i + 1] / 1000, v[3 * i + 2] / 1000);
  return { com: m.com.map((x) => x / 1000), share, points: Float64Array.from(points), bulk };
}

/**
 * The weakest section near a seam: on its line, a quarter of the way into either cell, and where something was cut out
 * (at: more places along the axis it is cut across, mm).
 */
export function seamOf(solid, cells, { i, n, u, v, line, gap }, stuff = cells.stuff, at = []) {
  const [, b] = cells.grid[i], [a] = cells.grid[i], along = n === cells.axes[0] || Math.abs(dot(n, cells.axes[0])) > 0.9;
  // Of a plate only the strip that these two cells share.
  const other = along ? cells.axes[1] : cells.axes[0], from = along ? cells.bt[b] : cells.at[a], to = along ? cells.bt[b + 1] : cells.at[a + 1], many = along ? cells.bt.length > 2 : cells.at.length > 2;
  const strip = many ? between(solid, other, from, to) : solid;
  let best = null, least = Infinity;
  for (const place of [line - 0.02, line - gap / 4, line + gap / 4, ...at.filter((x) => Math.abs(x - line) < gap / 2)]) {
    const section = sectionAt(strip, { o: n.map((x) => x * place), u, v, n }, stuff.shell);
    const holds = section ? section.area * Math.sqrt(section.Z1 * section.Z2) : 0;
    if (holds < 0.97 * least) { least = holds; best = section; }
  }
  if (strip !== solid) strip.delete();
  return best ? { section: best, k: strengthOf(best, stuff, gap) } : null;
}

const edges = (lo, hi, n) => Array.from({ length: n + 1 }, (_, k) => lo + (hi - lo) * k / n);

function between(solid, n, from, to, first = false, last = false) {
  if (first && last) return solid.translate(0, 0, 0);
  const one = first ? solid : solid.trimByPlane(n, from);
  if (last) return one;
  const two = one.trimByPlane(n.map((x) => -x), -to);
  if (one !== solid) one.delete();
  return two;
}
