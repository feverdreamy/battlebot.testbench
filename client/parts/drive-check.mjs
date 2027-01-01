// Do the display models of client/parts/drive*.js still fit the catalogue? For every motor, gearmotor and servo and some home-made ones, near
// and middle:
// the box (within 3 % or 1 mm), every port (within 3 mm of a surface, and nothing in front of it), the shaft (reaches its end, no thicker than d),
// the mounting face (something lies in it, nothing in front of it within the bolt circle, the holes are open), triangles and time.
//   node client/parts/drive-check.mjs [id, form or kind] [--cost] [--own] [--time]
import os from 'node:os';
import { COMPONENTS } from '../../core/catalog.js';
import { design } from '../../core/make.js';
import { Kit } from './kit.js';
import { forms, ids, kinds } from './drive.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const { abs, hypot, max, min } = Math, args = process.argv.slice(2), word = args.find((a) => !a.startsWith('--'));
const MOST = { near: [16_000, 22_000], middle: [3500, 5000] };

export const OWN = [
  { make: 'motor', stator: { d: 12, h: 3 }, slots: 9, poles: 12, kv: 5000 },
  { make: 'motor', stator: { d: 30, h: 60 }, kv: 700, shaft: 6 },
  { make: 'motor', stator: { d: 60, h: 6 }, slots: 24, poles: 28, kv: 200 },
  { make: 'motor', stator: { d: 180, h: 20 }, slots: 36, poles: 42, kv: 40, shaft: 25, sensored: true },
  { make: 'motor', stator: { d: 200, h: 120 }, slots: 48, poles: 46, kv: 20, shaft: 30 },
  { make: 'motor', stator: { d: 70, h: 40 }, slots: 18, poles: 20, kv: 120, colour: '#7a1f2b', sensored: true },
  { make: 'motor', type: 'inrunner', stator: { d: 24, h: 15, bore: 11 }, slots: 9, poles: 6, kv: 5000 },
  { make: 'motor', type: 'inrunner', stator: { d: 90, h: 90, bore: 42 }, kv: 200, sensored: true },
  { make: 'motor', type: 'brushed', armature: { d: 10, h: 10 }, kv: 3000 },
  { make: 'motor', type: 'brushed', armature: { d: 36, h: 40 }, kv: 500 },
  { make: 'motor', type: 'brushed', armature: { d: 110, h: 90 }, kv: 60 },
].map((spec, i) => { try { return { ...design({ ...spec, id: `own-${spec.type ?? 'outrunner'}-${i}` }).component };
  } catch (e) { console.log('own', i, e.message); return null; } }).filter(Boolean);

const builder = (e) => ids[e.id] ?? forms[e.shape.form] ?? kinds[e.kind];
const home = ['outrunner', 'inrunner', 'brushedcan', 'spurbox', 'gearmotor', 'servo'];
const all = [...Object.values(COMPONENTS).filter((e) => home.includes(e.shape?.form)), ...OWN];

function make(e, level) {
  const t = performance.now(), k = new Kit({ level }); if (!builder(e) || builder(e)(k, e.shape, e) === false) return null;
  const drawn = performance.now() - t, made = k.finish(); return { ...made, ms: performance.now() - t, drawn };
}

/** Distance from p to the nearest triangle, and whether a ray from a hits something before t = 1 */
function trianglesOf(groups) {
  const out = []; for (const { geometry: g } of groups) { const p = g.attributes.position.array, i = g.index.array;
    for (let q = 0; q < i.length; q += 3) out.push([0, 1, 2].map((c) => [0, 1, 2].map((d) => p[i[q + c] * 3 + d] * 1000))); }
  return out;
}
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function toTriangle(p, [a, b, c]) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), n = cross(ab, ac), nn = dot(n, n); if (nn > 1e-12) {
    const v = dot(cross(ap, ac), n) / nn, w = dot(cross(ab, ap), n) / nn;
    if (v >= 0 && w >= 0 && v + w <= 1) return abs(dot(ap, n)) / Math.sqrt(nn);
  }
  const edge = (q, r) => { const d = sub(r, q), t = max(0, min(1, dot(sub(p, q), d) / (dot(d, d) || 1)));
    return hypot(...sub(p, q.map((x, i) => x + d[i] * t))); };
  return min(edge(a, b), edge(b, c), edge(c, a));
}
function hit(from, way, [a, b, c]) {
  const e1 = sub(b, a), e2 = sub(c, a), h = cross(way, e2), det = dot(e1, h); if (abs(det) < 1e-9) return Infinity;
  const s = sub(from, a), u = dot(s, h) / det; if (u < 0 || u > 1) return Infinity; const q = cross(s, e1), v = dot(way, q) / det;
  if (v < 0 || u + v > 1) return Infinity;
  const t = dot(e2, q) / det; return t > 1e-6 ? t : Infinity;
}

function check(e, level) {
  const made = make(e, level); if (!made) return { missing: true };
  const tri = trianglesOf(made.groups), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], faults = [];
  for (const t of tri) for (const p of t) for (let c = 0; c < 3; c++) { if (!Number.isFinite(p[c])) { faults.push('broken numbers');
    return { ...made, faults }; } lo[c] = min(lo[c], p[c]); hi[c] = max(hi[c], p[c]); }
  const loose = max(1, 0.03 * max(...e.size)), over = max(...[0, 1, 2].flatMap((c) => [e.box[0][c] - lo[c], hi[c] - e.box[1][c]])),
    short = max(...[0, 1, 2].flatMap((c) => [lo[c] - e.box[0][c], e.box[1][c] - hi[c]]));
  if (over > loose || (over > 1 && over > 0.01 * max(...e.size))) faults.push(`${over.toFixed(2)} mm too big`);
  if (short > loose) faults.push(`${short.toFixed(2)} mm too small`);
  let far = 0; for (const port of Object.values(e.ports ?? {})) for (const at of port.padsAt ?? [port.at]) {
    far = max(far, tri.reduce((best, t) => min(best, toTriangle(at, t)), Infinity));
    const from = at.map((x, i) => x + port.dir[i] * 0.05);
    if (tri.some((t) => hit(from, port.dir, t) < 40)) faults.push('something in front of a port');
  }
  if (far > 0.35) faults.push(`port ${far.toFixed(2)} mm from anything`);
  const { axis, mount } = e; if (axis && e.kind !== 'servo') {
    const collar = e.shape.off ? 0.62 : 0.3,
      near = tri.filter((t) => t.every(([x, y, z]) => y > axis.from + (axis.to - axis.from) * collar && hypot(x, z) < axis.d * 4)),
      wide = max(...near.flatMap((t) => t.map(([x, , z]) => hypot(x, z)))),
      end = max(...near.flatMap((t) => t.map(([, y]) => y)));
    if (axis.length > 1 && (abs(wide - axis.d / 2) > (level === 'near' ? 0.06 : 0.15) || abs(end - axis.to) > 0.15))
      faults.push(`shaft ${(wide * 2).toFixed(2)} to ${end.toFixed(2)} instead of ${axis.d} to ${axis.to}`);
  }
  if (mount?.pcd) {
    const way = mount.side === 'back' ? -1 : 1, off = -(e.shape.off ?? 0),
      inside = tri.filter((t) => t.some(([x, , z]) => hypot(x, z - off) < mount.pcd / 2 + 1)),
      edge = max(...inside.flatMap((t) => t.filter(([x, , z]) => hypot(x, z - off) > max(e.shape.shaft * 1.2 + 1, mount.pcd * 0.32) && hypot(x,
        z) > max(e.shape.shaft, off ? e.shape.d * 0.165 : 0) + 3.2).map(([, y]) => (y - mount.face) * way)));
    if (abs(edge) > 0.35 && (level === 'near' || edge > -5)) faults.push(`mounting face ${edge.toFixed(2)} mm off`);
    const phase = e.shape.form === 'inrunner' ? Math.PI / 4 : 0; let shut = 0;
    if (level === 'near') for (let i = 0; i < mount.holes; i++) {
      const a = phase + (2 * Math.PI * i) / mount.holes, x = (mount.pcd / 2) * Math.cos(a), z = (mount.pcd / 2) * Math.sin(a) + off;
      if (tri.some((t) => hit([x, mount.face + way * 0.3, z], [0, -way, 0], t) < 1.2)) shut++;
    }
    if (shut) faults.push(`${shut} of ${mount.holes} screw holes shut`);
  }
  if (made.triangles > MOST[level][max(...e.size) > 90 ? 1 : 0]) faults.push('too many triangles');
  return { ...made, over, short, far, faults };
}

if (args.includes('--cost')) for (const e of all.filter((x) => x.id === word)) for (const level of ['near', 'middle']) cost(e, level);
else {
  let bad = 0, n = 0; const sum = { near: [], middle: [] };
  for (const e of all) {
    if (word && e.id !== word && e.shape.form !== word && e.kind !== word && !e.id.startsWith(word)) continue;
    if (args.includes('--own') && !e.id.startsWith('own')) continue;
    const row = ['near', 'middle'].map((level) => {
      const c = check(e, level); if (c.missing) return `${level} missing`; n++; if (c.faults.length) bad++;
      if (args.includes('--time')) for (let i = 0; i < 8; i++) c.ms = min(c.ms, make(e, level).ms); sum[level].push([c.triangles, c.ms]);
      const size = `${String(c.triangles).padStart(5)} tri ${c.ms.toFixed(1).padStart(5)} ms`,
        fit = `over ${c.over?.toFixed(2)} short ${c.short?.toFixed(2)}`;
      return `${level} ${size}  ${fit}${c.faults.length ? `  ! ${c.faults.join(', ')}` : ''}`;
    });
    console.log(`${e.id.padEnd(21)} ${row.join('  |  ')}`);
  }
  for (const [level, list] of Object.entries(sum)) if (list.length) {
    const mean = (i) => list.reduce((a, b) => a + b[i], 0) / list.length, most = (i) => max(...list.map((x) => x[i]));
    console.log(`${level}: ${list.length} models, ${Math.round(mean(0))} triangles on average, most ${most(0)};`,
      `${mean(1).toFixed(1)} ms on average, most ${most(1).toFixed(1)}`);
  }
  console.log(`${n} checked, ${bad} with faults`);
}

function cost(e, level) {
  const sums = {}, plain = {}; let deep = 0;
  for (const name of ['lathe', 'prism', 'sweep', 'thread', 'patch', 'flat', 'line', 'ring', 'stamp']) {
    const f = (plain[name] = Kit.prototype[name]); Kit.prototype[name] = function counted(...a) {
      const count = () => [...this.piles.values()].reduce((s, p) => s + p.t / 3, 0), before = count(); deep++;
      try { return f.apply(this, a); } finally {
        if (!--deep) {
          const at = new Error().stack.split('\n').map((l) => /(drive[\w-]*|bits)\.js:(\d+)/.exec(l)).filter(Boolean)
            .map((m) => m[0]).slice(0, 2).join(' < ');
          const s = (sums[`${name} ${at}`] ??= [0, 0]); s[0] += count() - before; s[1]++;
        }
      }
    };
  }
  const made = make(e, level); Object.assign(Kit.prototype, plain); console.log(`${e.id} ${level}: ${made.triangles}`);
  for (const [key, [n, times]] of Object.entries(sums).sort((a, b) => b[1][0] - a[1][0]).slice(0,
    22)) console.log(`  ${String(n).padStart(6)} in ${times} × ${key}`);
}
