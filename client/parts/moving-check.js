// Do the display models of moving.js fit what the catalogue says, and do belts and chains lie in their wheels? No browser needed.
//   node client/parts/moving-check.js [form or beginning of an id] [--time] [--own]      --own: home-made parts at the ends of what the
//     workshop makes
import assert from 'node:assert/strict';
import os from 'node:os';
import { COMPONENTS } from '../../core/catalog.js';
import { PITCHES } from '../../core/catalog/formulas.js';
import { design } from '../../core/make.js';
import { Kit } from './kit.js';
import { forms } from './moving.js';
import { makeLoop } from './moving-loops.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const word = process.argv.slice(2).find((a) => !a.startsWith('--')), has = (name) => process.argv.includes(`--${name}`),
  { cos, hypot, max, min, PI, sin } = Math;

const OWN = [
  { make: 'gear', module: 0.3, teeth: 14, w: 3, bore: 1 }, { make: 'gear', module: 1, teeth: 240, w: 6, bore: 20, cutouts: 8,
    material: 'pa12' },
  { make: 'gear', module: 12, teeth: 6, w: 60, bore: 20 }, { make: 'gear', module: 8, teeth: 20, w: 40, bore: 30, boss: true },
  { make: 'gear', module: 1.5, teeth: 72, w: 12, internal: true, od: 130 },
    { make: 'worm', module: 4, starts: 4, d: 40, w: 80, bore: 15, boss: true },
  { make: 'worm', module: 0.5, starts: 1, d: 9, w: 12, bore: 3 }, { make: 'rack', module: 0.5, length: 1200, w: 5, h: 5 },
  { make: 'rack', module: 12, length: 300, w: 60, h: 40 }, { make: 'pulley', pitch: 'htd5', teeth: 10, w: 8, bore: 4 },
  { make: 'pulley', pitch: 'htd8', teeth: 240, w: 30, bore: 30, cutouts: 8 }, { make: 'pulley', pitch: 'pj', d: 16, ribs: 1, bore: 5 },
  { make: 'pulley', pitch: 'pj', d: 300, ribs: 24, bore: 30, cutouts: 6 }, { make: 'sprocket', pitch: '25', teeth: 8, bore: 5 },
  { make: 'sprocket', pitch: '40', teeth: 160, bore: 40, cutouts: 9 },
    { make: 'spring', type: 'compression', wire: 0.2, coil: 2, turns: 20, length: 12 },
  { make: 'spring', type: 'compression', wire: 30, coil: 200, turns: 3, length: 300 },
    { make: 'spring', type: 'extension', wire: 8, coil: 40, turns: 6, length: 180 },
  { make: 'spring', type: 'torsion', wire: 1, coil: 10, turns: 40 },
];

/** Box, bore and broken numbers of one model, in mm */
function measured(entry, level) {
  let ms = Infinity, made; for (let i = 0; i < (has('time') ? 8 : 1); i++) {
    const t = performance.now(), k = new Kit({ level });
    assert.notEqual(forms[entry.shape.form](k, entry.shape, entry), false, `${entry.id} is made`);
    made = k.finish(); ms = min(ms, performance.now() - t);
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let bad = 0, bore = Infinity;
  for (const { geometry: g } of made.groups) {
    const { array: p } = g.attributes.position;
    for (let i = 0; i < p.length; i += 3) {
      if (!Number.isFinite(p[i] + p[i + 1] + p[i + 2])) bad++; bore = min(bore, hypot(p[i], p[i + 2]) * 1000);
      for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[i + c] * 1000); hi[c] = max(hi[c], p[i + c] * 1000); }
    }
  }
  return { lo, hi, bad, bore, ms, triangles: made.triangles };
}

const own = () => OWN.map((spec, i) => Object.assign(design(spec).component, { id: `own-${i}-${spec.make}` })),
  wanted = (e) => forms[e.shape?.form] && (!word || e.id.startsWith(word) || e.shape.form === word),
  all = (has('own') ? own() : Object.values(COMPONENTS)).filter(wanted), sum = {};
for (const entry of all) for (const level of ['near', 'middle']) {
  const m = measured(entry, level), [from, to] = entry.box, name = `${entry.id}, ${level}`;
  assert.equal(m.bad, 0, `${name}: broken numbers`);
  for (let c = 0; c < 3; c++) {
    const by = max(1, entry.size[c] * 0.03);
    assert.ok(m.lo[c] > from[c] - by && m.hi[c] < to[c] + by, `${name} stands out of its box: ${m.lo} ${m.hi}`);
    // six teeth do not reach out to all four sides, and a leg of a spring may point anywhere
    if (!has('own')) assert.ok(m.lo[c] < from[c] + by && m.hi[c] > to[c] - by, `${name} is smaller than its box: ${m.lo} ${m.hi}`);
  }
  const loose = 0.06 + (entry.axis?.d ?? 0) * (level === 'near' ? 0 : 0.01);
  if (entry.axis?.d && !entry.shape.inside) assert.ok(Math.abs(m.bore - entry.axis.d / 2) < loose, `${name}: bore ${m.bore * 2}`);
  (sum[`${entry.shape.form}, ${level}`] ??= []).push(m);
}
for (const [what, list] of Object.entries(sum)) {
  const n = list.map((m) => Math.round(m.triangles)).sort((a, b) => a - b), t = list.map((m) => m.ms).sort((a, b) => a - b);
  const took = has('time') ? `  ${t[0].toFixed(1)} to ${t.at(-1).toFixed(1)} ms` : '';
  console.log(`${what.padEnd(20)} ${String(list.length).padStart(3)} parts  ${n[0]} to ${n.at(-1)} triangles${took}`);
}

// ---- belts and chains: two wheels at any distance and turned as they like, the path as core/mechanics.js lays it

let loops = 0;
function running(a, b, loop, far, turned) {
  const [r1, r2] = [a, b].map((id) => COMPONENTS[id].spec.pd / 2), slope = Math.asin((r2 - r1) / far), path = [], top = PI / 2 + slope,
    arc = (x, r, from, to) => {
      const n = max(6, Math.ceil(Math.abs(to - from) / 0.22));
      for (let j = 0; j <= n; j++) { const w = from + ((to - from) * j) / n;
        path.push([x + r * cos(w), 0, -r * sin(w)].map((v) => +v.toFixed(2))); }
    };
  arc(0, r1, top, 2 * PI - top); arc(far, r2, -top, top);
  const wheels = [a, b].map((id, i) => ({ entry: COMPONENTS[id],
    place: [cos(turned[i]), 0, sin(turned[i]), 0, 1, 0, -sin(turned[i]), 0, cos(turned[i]), i * far, 0, 0] })),
    made = makeLoop({ type: loop.startsWith('chain') ? 'chain' : 'belt', path, width: 9, use: loop }, [], wheels), { lay } = made,
      { radius, small } = made.radii;
  assert.ok(lay.count, `${loop} finds its wheels`); let worst = 0, seated = [0, 0];
  for (const angle of [0, 0.123, 3.7, -41.3]) {                // of the driven wheel; the other one goes with it
    const u = angle * radius * lay.perMetre; for (let t = 0; t < lay.count; t++) {
      const p = lay.track.look(lay.where(t + u));
      [[0, r1, (angle * radius) / small, COMPONENTS[a]], [far, r2, angle, COMPONENTS[b]]].forEach(([x, r, turn, { spec }], i) => {
        if (Math.abs(hypot(p[0] - x, p[2]) - r) > 0.02) return;
        const way = Math.atan2(-p[2], p[0] - x) - (turned[i] + turn), each = (2 * PI) / spec.teeth;
        worst = max(worst, Math.abs(way / each - Math.round(way / each)) * each * r); seated[i]++;
      });
    }
  }
  assert.ok(seated[0] > 12 && seated[1] > 12, `${loop} lies on both wheels`);
  assert.ok(worst < 0.05, `${loop} on ${a} and ${b}: a tooth is ${worst.toFixed(2)} mm beside its groove`);
  // between the wheels a tooth is as good as as long as it should be
  const mm = PITCHES[COMPONENTS[a].spec.pitch].mm, step = (s) => (lay.where(s + 1) - lay.where(s) + lay.track.length) % lay.track.length;
  for (let t = 0; t < lay.count; t++) assert.ok(Math.abs(step(t) / mm - 1) < 0.1 + mm / far, `${loop}: a tooth is ${step(t)} mm long`);
  loops++;
}
if (!word && !has('own')) {
  for (const [a, b, loop] of [['pulley-htd5-20', 'pulley-htd5-36', 'belt-htd5-15'], ['pulley-htd3-14', 'pulley-htd3-14', 'belt-htd3-9'],
    ['pulley-htd8-30', 'pulley-htd8-18', 'belt-htd8-30'],
    ['sprocket-35-15', 'sprocket-35-24', 'chain-35'], ['sprocket-219-11', 'sprocket-219-48', 'chain-219'],
      ['sprocket-40-12', 'sprocket-40-15', 'chain-40'], ['sprocket-25-11', 'sprocket-25-32', 'chain-25']]) {
    for (const far of [150, 163.3, 241.7]) for (const turned of [[0, 0], [0.31, 1.9]]) running(a, b, loop, far, turned);
  }
}
console.log(`moving: ${all.length} parts fit the catalogue${loops ? `, ${loops} belts and chains lie in their wheels` : ''}`);
