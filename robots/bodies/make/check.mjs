// Quick look at designs before the expensive compile: node robots/bodies/make/check.mjs name …      (through turn.mjs)
// Parts made for real, what overlaps, what holds on to nothing, weight of every link, where the middle of it is, what the joints have to give standing still.
import fs from 'node:fs';
import * as cad from '../../../core/cad.js';
import { COMPONENTS, MATERIALS, solidOf } from '../../../core/catalog.js';
import { matrixOf } from '../../../core/kits/draft.js';

await cad.initCad();
const wasm = cad.wasm(), { Manifold } = wasm, here = new URL('../', import.meta.url), store = new Map();
const names = process.argv.slice(2);
const bought = (id) => {
  if (!store.has(id)) {
    const c = COMPONENTS[id];
    let solid = null;
    if (c.shape?.form === 'jointdrive') { const { l, d, out, flange } = c.shape, [lo] = c.box; solid = Manifold.cylinder(l, c.box[1][0], c.box[1][0], 32, true).add(Manifold.cylinder(out, flange / 2, flange / 2, 24).translate([0, 0, l / 2])).rotate([-90, 0, 0]).add(Manifold.cube([-lo[0] - 20, 0.5 * l, 0.5 * d]).translate([lo[0], -l / 2, -0.25 * d])); }
    else { try { solid = solidOf(id, wasm); } catch { /* a box does */ } solid ??= Manifold.cube(c.box[1].map((x, k) => x - c.box[0][k])).translate(c.box[0]); }
    store.set(id, solid);
  }
  return store.get(id);
};
for (const name of names) {
  const t0 = Date.now(), out = [], say = (...a) => out.push(a.join(' '));
  const file = new URL(`${name}.json`, here), kept = JSON.parse(fs.readFileSync(file, 'utf8')), d = kept.design ?? kept, parts = {};
  for (const [id, p] of Object.entries(d.parts)) {
    if (p.make) { parts[id] = { made: true }; continue; }
    const made = cad.runPart({ ...p, id, name: id });
    if (!made.ok) { say('PART', id, made.error, 'line', made.line); continue; }
    const v = made.solid.volume();
    if (made.pieces > 1 || made.solid.decompose().length > 1) say('PIECES', id, made.solid.decompose().length);
    parts[id] = { solid: made.solid, kg: v * 1e-6 * MATERIALS[p.material].density * (p.infill ? 0.35 + 0.65 * p.infill : 1), tri: made.solid.numTri() };
  }
  const world = [];
  for (const i of d.items) {
    const own = parts[i.use], c = COMPONENTS[i.use];
    if (!own && !c) { say('NO ROW', i.use); continue; }
    if (own?.made || c?.kind === 'track') { world.push({ id: i.id, link: i.link ?? 'frame', kg: c?.mass ?? 0.5, c: i.at, skip: true }); continue; }
    let solid = own?.solid ?? bought(i.use);
    if (i.cut) solid = solid.scale([1, i.cut / COMPONENTS[i.use].axis.length, 1]);
    const m = matrixOf(i.rot), mm = i.mirror === 'y' ? -1 : 1, a = i.at;
    const w = solid.transform([m[0][0], mm * m[1][0], m[2][0], 0, m[0][1], mm * m[1][1], m[2][1], 0, m[0][2], mm * m[1][2], m[2][2], 0, a[0], mm * a[1], a[2], 1]);
    const b = w.boundingBox(), kg = own ? own.kg : c.mass * (i.cut ? i.cut / c.axis.length : 1);
    world.push({ id: i.id, i, link: i.drive || i.spin ? i.id : i.link ?? 'frame', w, b, kg, c: b.min.map((x, k) => (x + b.max[k]) / 2), kind: c?.kind ?? 'part' });
  }
  const real = world.filter((x) => !x.skip), sum = world.reduce((s, x) => s + x.kg, 0), com = [0, 1, 2].map((k) => world.reduce((s, x) => s + x.kg * x.c[k], 0) / sum);
  const lo = [0, 1, 2].map((k) => Math.min(...real.map((x) => x.b.min[k]))), hi = [0, 1, 2].map((k) => Math.max(...real.map((x) => x.b.max[k])));
  say(`${name}: ${sum.toFixed(1)} kg, size ${hi.map((x, k) => (x - lo[k]).toFixed(0)).join('x')}, low ${lo[2].toFixed(1)}, com ${com.map((x) => x.toFixed(0)).join(' ')}, items ${d.items.length}, parts ${Object.keys(d.parts).length}, links ${Object.keys(d.links).length}, wires ${d.wires.length}`);
  const meets = (p, q, by) => [0, 1, 2].every((k) => p.b.min[k] <= q.b.max[k] + by && q.b.min[k] <= p.b.max[k] + by);
  const near = new Map(real.map((x) => [x.id, new Set()]));
  for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length; j++) {
    const [p, q] = [real[i], real[j]];
    if (!meets(p, q, 1.4)) continue;
    const x = p.w.intersect(q.w), v = x.volume();
    if (v > 60) { const b = x.boundingBox(); say('OVERLAP', p.id, q.id, v.toFixed(0), 'mm3 at', b.min.map((c, k) => ((c + b.max[k]) / 2).toFixed(0)).join(' '), 'size', b.min.map((c, k) => (b.max[k] - c).toFixed(1)).join(' ')); }
    if (v > 0.01 || p.w.minGap(q.w, 2) <= 1.4) { near.get(p.id).add(q.id); near.get(q.id).add(p.id); }
  }
  for (const x of real) {
    for (const to of x.i.fix?.to ?? []) if (!near.get(x.id).has(to)) say('NOT TOUCHING', x.id, to);
    const own = [...near.get(x.id)].filter((o) => real.find((y) => y.id === o).link === x.link);
    if (!own.length && real.filter((y) => y.link === x.link).length > 1) say('LOOSE', x.id, 'on', x.link);
  }
  for (const [id, l] of Object.entries(d.links)) {
    const drive = Object.values(d.drives).find((q) => q.to === id), motor = drive?.from;
    if (motor && drive.type === 'servo' && near.has(motor) && ![...near.get(motor)].some((o) => real.find((y) => y.id === o).link === id)) say('FLANGE TURNS NOTHING', id);
  }
  // weight of what hangs on each joint, and its torque when that part of the machine is held out as drawn
  const under = (id) => world.filter((x) => { for (let l = x.link; l && l !== 'frame'; l = d.links[l]?.on) if (l === id) return true; return false; });
  const lines = Object.entries(d.links).map(([id, l]) => {
    const part = under(id), kg = part.reduce((s, x) => s + x.kg, 0), c = [0, 1, 2].map((k) => part.reduce((s, x) => s + x.kg * x.c[k], 0) / (kg || 1)), r = c.map((x, k) => x - l.at[k]);
    const low = part.filter((x) => x.b).reduce((a, x) => (!a || x.b.min[2] < a.b.min[2] ? x : a), null), foot = low && low.b.min[2] < lo[2] + 2 ? [(low.b.min[0] + low.b.max[0]) / 2, (low.b.min[1] + low.b.max[1]) / 2] : null;
    const arm = foot ? [foot[0] - l.at[0], foot[1] - l.at[1]] : null, about = ([x, y]) => l.axis[0] * y - l.axis[1] * x;       // Nm for each 1000 N upwards at the foot
    return `  ${id}: ${kg.toFixed(2)} kg below, own weight ${(kg * 9.81 * Math.abs(about(r)) / 1000).toFixed(1)} Nm${arm ? `, all the weight on this foot ${(Math.abs(about(arm)) * sum * 9.81 / 1000 / 1).toFixed(1)} Nm` : ''}`;
  });
  say(lines.join('\n'));
  say(`${((Date.now() - t0) / 1000).toFixed(0)} s, processor ${(process.cpuUsage().user / 1e6).toFixed(0)} s`);
  console.log(out.join('\n'));
  fs.writeFileSync(new URL(`../../../../r3/mech-bodies/check-${name}.txt`, import.meta.url), out.join('\n'));
}
process.exit(0);
