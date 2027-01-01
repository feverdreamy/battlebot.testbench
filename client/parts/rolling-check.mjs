// Do the display models of client/parts/rolling*.js still fit the catalogue? For every wheel, shaft, bearing, hub and mount, and for some that an
// agent might make itself, near and middle:
//   the box (within 3 % or 1 mm of entry.box) · the bore or seat (nothing stands in it, and its wall is where the shaft is) · the bolt holes
//   (one can look through them, on the bolt circle the catalogue names) · the face a mount stands on · faces that are filled where they should not be
//   (an outline that crosses itself, as a corner marked 0 does together with a bevel) · triangles.
// Nothing of this family has ports; should one get some, each has to lie within 3 mm of a surface.
//   node client/parts/rolling-check.mjs [id, form or kind] [--own] [--time]      --own: only the home-made ones. --time: best of 15, ms
import os from 'node:os';
import { Earcut } from 'three/src/extras/Earcut.js';
import { COMPONENTS } from '../../core/catalog.js';
import { design } from '../../core/make.js';
import { Kit } from './kit.js';
import { forms } from './rolling.js';
import { atLength } from './worn.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const { PI, abs, cos, hypot, max, min, sin } = Math, args = process.argv.slice(2), word = args.find((a) => !a.startsWith('--'));
const MOST = { near: [16_000, 22_000], middle: [3500, 5000] };

const OWN = [
  { make: 'wheel', d: 10, w: 2, bore: 1 }, { make: 'wheel', d: 25, w: 12, bore: 3, tyre: 'silicone', blocks: 12 },
  { make: 'wheel', d: 60, w: 60, bore: 30, rim: 29.5, tyre: 'silicone' },
    { make: 'wheel', d: 80, w: 3, bore: 6, tyre: 'al7075', core: 'al7075', spokes: 12 },
  { make: 'wheel', d: 120, w: 30, bore: 12, tyre: 'tpu', core: 'tpu', spokes: 2, blocks: 60 },
    { make: 'wheel', d: 90, w: 25, bore: 8, rim: 44.5, core: 'tpu' },
  { make: 'wheel', d: 150, w: 40, bore: 10, rim: 12, blocks: 18, tyre: 'foam-eva', core: 'al6061', colour: '#c2461f' },
  { make: 'wheel', d: 300, w: 80, bore: 25, tyre: 'rubber', core: 'steel-mild', spokes: 8, blocks: 24 },
  { make: 'wheel', d: 600, w: 300, bore: 60 }, { make: 'wheel', d: 600, w: 40, bore: 20, tyre: 'steel-mild', core: 'steel-mild', spokes: 3 },
  { make: 'hub', d: 2 }, { make: 'hub', d: 10, holes: 2, material: 'steel-4340', key: true }, { make: 'hub', d: 12, holes: 16, bolt: 3, od: 90 },
  { make: 'hub', d: 20, slips: 5 }, { make: 'hub', d: 40, w: 120, flange: 90, bolt: 12 },
    { make: 'hub', d: 80, od: 400, w: 60, key: true, material: 'ti64' },
  { make: 'shaft', d: 1, length: 5 }, { make: 'shaft', d: 120, length: 1500 }, { make: 'shaft', d: 25, length: 300, bore: 24, material: 'al6061' },
  { make: 'shaft', d: 12, length: 80, shape: 'hex', material: 'ti64' }, { make: 'shaft', d: 40, length: 12, bore: 2 },
];
const own = OWN.flatMap((spec, i) => {
  try { return [design({ ...spec, id: `own-${spec.make}-${i}` }).component]; } catch (e) { console.log(`own ${i}, ${spec.make}: ${e.message}`);
    return []; }
});
// shafts as robots have them: cut from stock
const cut = ['shaft-8', 'shaft-20-tube', 'rod-m8', 'shaft-12-hard'].filter((id) => COMPONENTS[id]).flatMap((id) => [0.06, 0.4].map(
  (share) => { const e = atLength(COMPONENTS[id], share); const h = e.shape.length / 2, box = e.box.map((p, i) => [p[0], i ? h : -h, p[2]]);
    return { ...e, box, id: `${id} cut to ${(2 * h).toFixed(0)}` }; }));

// Every flat face goes through Earcut: what it filled has to be as big as the outline less its holes
const bad = []; const { triangulate } = Earcut; Error.stackTraceLimit = 30;
Earcut.triangulate = (xy, holes = []) => {
  const t = triangulate(xy, holes), ends = [0, ...holes, xy.length / 2].map((n) => n * 2); let filled = 0, wanted = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 2, t[i + 1] * 2, t[i + 2] * 2];
    filled += abs((xy[b] - xy[a]) * (xy[c + 1] - xy[a + 1]) - (xy[b + 1] - xy[a + 1]) * (xy[c] - xy[a])) / 2;
  }
  for (let e = 0; e + 1 < ends.length; e++) {
    let sum = 0; for (let i = ends[e], j = ends[e + 1] - 2; i < ends[e + 1]; j = i, i += 2) sum += (xy[j] * xy[i + 1] - xy[i] * xy[j + 1]) / 2;
    wanted += abs(sum) * (e ? -1 : 1);
  }
  if (abs(filled - wanted) > 0.02 + wanted * 0.002) bad.push(`face filled ${filled.toFixed(1)} instead of ${wanted.toFixed(1)} mm² (${
    new Error().stack.split('\n').map((l) => /((?:bits|rolling-(?!check)\w+)\.js:\d+)/.exec(l)?.[1]).filter(Boolean).slice(0, 3).join(' < ')})`);
  return t;
};

// ---- measuring. A model is its triangles, mm: [[x, y, z] × 3, …]

function trianglesOf(entry, level) {
  const k = new Kit({ level }); forms[entry.shape.form](k, entry.shape, entry);
  const out = [], { groups, triangles } = k.finish();
  for (const { geometry } of groups) {
    const p = geometry.attributes.position.array, i = geometry.index.array, at = (n) => [p[n * 3] * 1000, p[n * 3 + 1] * 1000, p[n * 3 + 2] * 1000];
    for (let t = 0; t < i.length; t += 3) out.push([at(i[t]), at(i[t + 1]), at(i[t + 2])]);
  }
  out.coarse = level !== 'near'; return { list: out, triangles };
}

const PLANE = { x: [1, 2, 0], y: [0, 2, 1], z: [0, 1, 2] };
/** How far from a line along `axis` through (u, v) the nearest triangle is, seen along it. from..to: only what lies there along the axis */
function clearance(list, axis, u = 0, v = 0, [from, to] = [-Infinity, Infinity]) {
  const [a, b, c] = PLANE[axis]; let best = Infinity;
  for (const t of list) {
    if (max(t[0][c], t[1][c], t[2][c]) < from || min(t[0][c], t[1][c], t[2][c]) > to) continue;
    const p = t.map((q) => [q[a] - u, q[b] - v]); let left = 0, right = 0;
    for (let i = 0; i < 3; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % 3], dx = x1 - x0, dy = y1 - y0, side = dx * -y0 - dy * -x0, l2 = dx * dx + dy * dy,
        f = l2 ? max(0, min(1, -(x0 * dx + y0 * dy) / l2)) : 0;
      if (side > 1e-9) left++; else if (side < -1e-9) right++;
      best = min(best, hypot(x0 + f * dx, y0 + f * dy));
    }
    if (left === 3 || right === 3) return 0;
  }
  return best;
}
const lowest = (list, c) => list.reduce((m, t) => min(m, t[0][c], t[1][c], t[2][c]), Infinity);

// ---- what each form has to fit. Every line gives a fault or nothing

/** A round hole of radius r: a polygon stands a little into its circle, which is what `loose` is for */
function hole(name, list, axis, r, u, v, span) {
  const got = clearance(list, axis, u, v, span), loose = r * (list.coarse ? 0.09 : 0.04) + 0.12;
  return abs(got - r) > loose && `${name} ${got.toFixed(2)} instead of ${r.toFixed(2)} mm in radius`;
}
const bore = (key) => (l, s) => [hole('bore', l, 'y', s[key] / 2)];
const FIT = {
  wheel: bore('bore'), rollerwheel: bore('bore'), drum: bore('bore'),
  ballbearing: bore('d'), needlebearing: bore('d'), bush: bore('d'), collar: bore('d'), circlip: bore('d'),
  hub: (l, s) => [hole('bore', l, 'y', s.d / 2), ...Array.from({ length: s.holes }, (_, i) => {
    const a = PI / s.holes + (2 * PI * i) / s.holes; return hole(`bolt ${i}`, l, 'y', s.bolt * 0.47, (s.pcd / 2) * cos(a), (s.pcd / 2) * sin(a));
  })],
  coupling: (l, s) => [hole('lower bore', l, 'y', s.d / 2, 0, 0, [-s.w / 2, -s.w * 0.1]),
    hole('upper bore', l, 'y', s.d2 / 2, 0, 0, [s.w * 0.1, s.w / 2])],
  shaft: (l, s) => (s.kind === 'tube' ? [hole('bore', l, 'y', s.bore / 2)] : []),
  clampmount: (l, s) => { const u = (s.d + 2 * s.wall + 6 * s.bolt) / 2 - s.bolt * 1.5; return [hole('seat', l, 'y', s.d / 2), foot(l, s),
    ...[-1, 1].map((q) => hole('foot hole', l, 'z', s.bolt * 0.55, q * u, 0))]; },
  pillow: (l, s) => [hole('seat', l, 'y', s.d / 2), foot(l, s), ...[-1,
    1].map((q) => hole('foot hole', l, 'z', s.bolt * 0.55, q * s.wide * 0.43, 0))],
  bracket: (l, s) => Array.from({ length: s.n }, (_, i) => (i - (s.n - 1) / 2) * (s.w / s.n)).flatMap((y) => [
    hole('hole below', l, 'z', s.bolt * 0.55, (s.a + s.t) / 2, y, [-1, s.t + 0.1]),
      hole('hole beside', l, 'x', s.bolt * 0.55, y, (s.b + s.t) / 2, [-1, s.t + 0.1])]),
  hinge: (l, s) => [-1, 1].flatMap((q) => [-1, 1].map((f) => hole('hole', l, 'z', s.pin * 0.6 + 1, q * (s.wing * 0.62 + s.pin / 2 + s.t),
    f * s.l * 0.3))),
  rodend: (l, s) => [hole('eye', l, 'x', s.d / 2)],
  caster: (l, s) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => hole('hole', l, 'z', max(1.4, s.plate * 0.062), a * s.plate * 0.37,
    b * s.plate * 0.37)),
};
const foot = (l, s) => { const z = lowest(l, 2); return abs(z + s.foot) > 0.05 && `stands at ${z.toFixed(2)} instead of ${-s.foot}`; };

function boxFault(list, entry) {
  const big = max(...entry.size), loose = max(1, big * 0.03), [from, to] = entry.box; let worst = 0;
  for (const c of [0, 1, 2]) {
    let lo = Infinity, hi = -Infinity; for (const t of list) for (const p of t) { lo = min(lo, p[c]); hi = max(hi, p[c]); }
    worst = max(worst, abs(lo - from[c]), abs(hi - to[c]));
  }
  return !(worst <= loose) && `${worst.toFixed(2)} mm off its box`;
}
const portFaults = (list, entry) => Object.entries(entry.ports ?? {}).map(([name, port]) => {
  const at = port.at ?? port, far = min(...list.map((t) => hypot(...[0, 1,
    2].map((c) => at[c] - max(min(t[0][c], t[1][c], t[2][c]), min(max(t[0][c], t[1][c], t[2][c]), at[c]))))));
  return far > 3 && `port ${name} is ${far.toFixed(1)} mm from it`;
});

// ---- the run

const mine = (e) => forms[e.shape?.form], stock = args.includes('--own') ? [] : Object.values(COMPONENTS).filter(mine);
const chosen = [...stock, ...cut, ...own].filter((e) => !word || e.id.startsWith(word) || e.shape.form === word || e.kind === word);
let faults = 0; const sums = {};
for (const entry of chosen) for (const level of ['near', 'middle']) {
  let list, triangles, ms = 0, wrong = [];
  bad.length = 0;
  try {
    ({ list, triangles } = trianglesOf(entry, level));
    if (args.includes('--time')) ms = min(...Array.from({ length: 15 },
      () => { const t0 = performance.now(); trianglesOnly(entry, level); return performance.now() - t0; }));
    wrong = [boxFault(list, entry), ...(FIT[entry.shape.form]?.(list, entry.shape) ?? []), ...portFaults(list, entry), ...bad,
      triangles > MOST[level][max(...entry.size) > 90 ? 1 : 0] && `${triangles} triangles`].filter(Boolean);
  } catch (e) { wrong = [e.stack.split('\n').slice(0, 2).join(' ')]; }
  if (wrong.length) { faults++; console.log(`${entry.id}, ${level}: ${[...new Set(wrong)].join(' · ')}`); }
  const sum = (sums[entry.shape.form] ??= { near: [], middle: [] }); if (triangles) sum[level].push([triangles, ms]);
}
function trianglesOnly(entry, level) { const k = new Kit({ level }); forms[entry.shape.form](k, entry.shape, entry); k.finish(); }
const span = (list, i, digits) => { const v = list.map((x) => x[i]).sort((a, b) => a - b);
  return v.length ? `${v[0].toFixed(digits)} to ${v.at(-1).toFixed(digits)}` : 'none'; };
for (const [form, { near, middle }] of Object.entries(sums)) {
  const ms = args.includes('--time') ? ` ms ${span(near, 1, 1)}, ${span(middle, 1, 1)}` : '';
  console.log(`${form.padEnd(14)} ${String(near.length).padStart(3)}  near ${span(near, 0, 0).padEnd(15)} middle ${span(middle, 0, 0).padEnd(13)}${ms}`);
}
console.log(`${chosen.length} parts looked at (${own.length} home-made, ${cut.length} cut to length), ${faults} faults`);
process.exitCode = faults ? 1 : 0;
