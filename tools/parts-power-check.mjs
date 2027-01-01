// Checks the display models of the electrical family by themselves (client/parts/power*.js), whatever state the other families are in.
//   node tools/parts-power-check.mjs [kind | form | beginning of an id] [--own] [--cost] [--quiet]
// Against the catalogue: within 3 % or 1 mm of entry.box on every side; every wire end within 1 mm of some surface and nothing standing in front of
// it; no broken numbers; triangles; best time of 5. --own adds home-made packs. --cost: where the triangles of the first few go.
import os from 'node:os';
import { COMPONENTS } from '../core/catalog.js';
import { initCad } from '../core/cad.js';
import { make } from '../core/make.js';
import { Kit } from '../client/parts/kit.js';
import * as power from '../client/parts/power.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const args = process.argv.slice(2), word = args.find((a) => !a.startsWith('--')), { abs, hypot, max, min } = Math;
const FORMS = ['softpack', 'roundpack', 'pouch', 'pouchpack', 'shrinkesc', 'board', 'receiver', 'linkplug', 'screwswitch', 'keyswitch', 'stripfuse',
  'lightbar', 'leaded', 'contactor', 'microswitch', 'slipring'];
const OWN = [
  { make: 'battery', cell: 'cell-lipo-1300', s: 4 }, { make: 'battery', cell: 'cell-lipo-5000', s: 14 }, { make: 'battery', cell: 'cell-lipo-450', s: 1 },
  { make: 'battery', cell: 'cell-lipo-850', s: 6, layout: 'line' }, { make: 'battery', cell: 'cell-lipo-2200', s: 6, p: 2, layout: 'flat' },
  { make: 'battery', cell: 'cell-18650', s: 4, colour: '#c33b22' }, { make: 'battery', cell: 'cell-18650', s: 6, p: 3, axis: 'x' },
  { make: 'battery', cell: 'cell-21700', s: 5, axis: 'y' }, { make: 'battery', cell: 'cell-18650', s: 13, p: 12 },
  { make: 'battery', cell: 'cell-nimh-sc', s: 7, layout: 'line' }, { make: 'battery', cell: 'cell-26650-lfp', s: 2, layout: 'stack' },
  { make: 'battery', cell: 'cell-18650', s: 3, layout: [[0, 0, 0], [40, 0, 0], [40, 30, 0]] },
];
export const ownPacks = () => OWN.map((spec, i) => ({ ...make({ ...spec, id: `own-${i + 1}` }).component }));

const builder = (e) => power.ids[e.id] ?? power.forms[e.shape.form] ?? power.kinds[e.kind];
const draw = (e, level) => { const k = new Kit({ level }); return builder(e)?.(k, e.shape, e) === false || !builder(e) ? null : k; };

function toTriangle(p, a, b, c) {                             // distance of a point from a triangle
  const s = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], d = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], ab = s(b, a), ac = s(c, a),
    ap = s(p, a), d1 = d(ab, ap), d2 = d(ac, ap), at = (q) => hypot(...s(p, q)), mixed = (o, v, t) => o.map((x, i) => x + v[i] * t);
  if (d1 <= 0 && d2 <= 0) return at(a);
  const bp = s(p, b), d3 = d(ab, bp), d4 = d(ac, bp); if (d3 >= 0 && d4 <= d3) return at(b);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(mixed(a, ab, d1 / (d1 - d3 || 1)));
  const cp = s(p, c), d5 = d(ab, cp), d6 = d(ac, cp); if (d6 >= 0 && d5 <= d6) return at(c);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(mixed(a, ac, d2 / (d2 - d6 || 1)));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return at(mixed(b, s(c, b), (d4 - d3) / (d4 - d3 + d5 - d6 || 1)));
  const f = 1 / (va + vb + vc || 1); return at(a.map((x, i) => x + ab[i] * vb * f + ac[i] * vc * f));
}
function ray(o, w, a, b, c) {                                 // how far along w a triangle is hit, or nothing
  const s = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    d = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], e = s(b, a), f = s(c, a), p = x(w, f), det = d(e, p); if (abs(det) < 1e-9) return null;
  const t = s(o, a), u = d(t, p) / det; if (u < 0 || u > 1) return null; const q = x(t, e), v = d(w, q) / det; if (v < 0 || u + v > 1) return null;
  return d(f, q) / det;
}

/** Where the space in front of a wire begins: past its own solder, or past the stud it is bolted to */
function beyond({ shape: s }, name) {
  const pad = s.pads?.[name], post = s.posts?.[name] ?? (s.stud && name !== 'coil' ? { d: s.stud } : null);
  return pad ? (pad.size ?? min(5, pad.pitch * 0.62)) * 0.9 : post ? post.d * 0.6 : 0.35;
}

export function check(entry, level) {
  const k = draw(entry, level); if (!k) return null;
  const lo = [Infinity, Infinity, Infinity], hi = lo.map((x) => -x), faults = []; let bad = 0, triangles = 0;
  for (const p of k.piles.values()) {
    triangles += p.t / 3;
    for (let i = 0; i < p.n * 3; i++) { const x = p.pos[i]; if (!Number.isFinite(x) || !Number.isFinite(p.nrm[i])) bad++; lo[i % 3] = min(lo[i % 3], x); hi[i % 3] = max(hi[i % 3], x); }
  }
  const [from, to] = entry.box, loose = [0, 1, 2].map((c) => max(1, (to[c] - from[c]) * 0.03));
  for (const c of [0, 1, 2]) {
    const name = 'xyz'[c]; if (abs(lo[c] - from[c]) > loose[c]) faults.push(`-${name} ${(from[c] - lo[c]).toFixed(1)}`);
    if (abs(hi[c] - to[c]) > loose[c]) faults.push(`+${name} ${(hi[c] - to[c]).toFixed(1)}`);
    if (from[c] - lo[c] > 1.01 || hi[c] - to[c] > 1.01) faults.push(`sticks out along ${name}`);
  }
  if (bad) faults.push(`${bad} broken numbers`);
  let off = 0; const blocked = [];
  for (const [name, port] of Object.entries(entry.ports ?? {})) for (const tip of port.padsAt) {
    let near = Infinity, hit = Infinity; const clear = beyond(entry, name), o = tip.map((x, c) => x + port.dir[c] * clear);
    for (const p of k.piles.values()) for (let t = 0; t < p.t; t += 3) {
      const at = (q) => { const n = p.idx[t + q] * 3; return [p.pos[n], p.pos[n + 1], p.pos[n + 2]]; }, a = at(0), b = at(1), c = at(2);
      near = min(near, toTriangle(tip, a, b, c)); const far = ray(o, port.dir, a, b, c); if (far !== null && far > 0) hit = min(hit, far);
    }
    off = max(off, near); if (near > 1) faults.push(`${name}: ${near.toFixed(1)} mm from anything`);
    if (hit < 8) blocked.push(`${name} ${hit.toFixed(1)}`);
  }
  if (blocked.length) faults.push(`in front of a wire: ${[...new Set(blocked)].slice(0, 3).join(', ')}`);
  let ms = Infinity; for (let i = 0; i < 5; i++) { const t = performance.now(); draw(entry, level).finish(); ms = min(ms, performance.now() - t); }
  const most = (level === 'near' ? 16_000 : 3500) * (max(...entry.size) > 90 ? 1.3 : 1); if (triangles > most) faults.push('too many triangles');
  return { triangles, ms, off, faults };
}

function cost(entry, level) {
  const sums = {}, plain = {}; let deep = 0;
  for (const name of ['lathe', 'prism', 'sweep', 'thread', 'patch', 'flat', 'line', 'stamp', 'ring', 'tri']) {
    const f = (plain[name] = Kit.prototype[name]); if (name === 'tri') continue;
    Kit.prototype[name] = function counted(...a) {
      const count = () => [...this.piles.values()].reduce((s, p) => s + p.t / 3, 0), before = count(); deep++;
      try { return f.apply(this, a); } finally {
        if (!--deep) {
          const at = new Error().stack.split('\n').filter((l) => /parts.(power[-\w]*|bits)\.js/.test(l)).map((l) => /([-\w]+\.js:\d+)/.exec(l)[1]),
            s = (sums[`${name} ${at.slice(0, 2).join(' < ')}`] ??= [0, 0]); s[0] += count() - before; s[1]++;
        }
      }
    };
  }
  const k = draw(entry, level); Object.assign(Kit.prototype, plain);
  console.log(`${entry.id} ${level}: ${[...k.piles.values()].reduce((s, p) => s + p.t / 3, 0)}`);
  for (const [key, [n, times]] of Object.entries(sums).sort((a, b) => b[1][0] - a[1][0]).slice(0, 16)) console.log(`  ${String(n).padStart(6)} in ${times} × ${key}`);
}

if (process.argv[1]?.endsWith('parts-power-check.mjs')) {
  if (args.includes('--own')) await initCad();
  const all = [...Object.values(COMPONENTS).filter((e) => FORMS.includes(e.shape?.form)), ...(args.includes('--own') ? ownPacks() : [])],
    some = all.filter((e) => !word || e.kind === word || e.shape.form === word || e.id.startsWith(word));
  if (args.includes('--cost')) for (const e of some.slice(0, 2)) for (const level of ['near', 'middle']) cost(e, level);
  else {
    const sum = { near: [0, 0, 0, 0], middle: [0, 0, 0, 0] }; let wrong = 0, missing = 0;
    for (const e of some) {
      const row = ['near', 'middle'].map((level) => {
        const r = check(e, level); if (!r) return null; if (r.faults.length) wrong++;
        const s = sum[level]; s[0] += r.triangles; s[1] = max(s[1], r.triangles); s[2] += r.ms; s[3] = max(s[3], r.ms);
        return `${level} ${String(r.triangles).padStart(5)} ${r.ms.toFixed(1).padStart(5)} ms${r.faults.length ? `  ! ${r.faults.join('; ')}` : ''}`;
      });
      if (!row[0]) { missing++; if (!args.includes('--quiet')) console.log(`${e.id.padEnd(20)} not made`); continue; }
      if (!args.includes('--quiet') || row.some((r) => r.includes('!'))) console.log(`${e.id.padEnd(20)} ${row.join('  |  ')}`);
    }
    const n = some.length - missing; console.log(`${n} models, ${missing} missing, ${wrong} with something wrong`);
    for (const [level, s] of Object.entries(sum)) console.log(`  ${level}: ${Math.round(s[0] / n)} triangles on average, ${s[1]} at most; ${(s[2] / n).toFixed(1)} ms on average, ${s[3].toFixed(1)} at most`);
  }
}
