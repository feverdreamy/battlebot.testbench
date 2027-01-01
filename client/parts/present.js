// The present mesh of a part (the simulation's own shape) in the clothes of the display models, for further off: the same corners and the same
// material, so that it can lie in one draw call with them.
//   presentOf(entry, { v, i, tints })   → Display of level 'far'       v in mm in the component's frame, tints as core/catalog/kit.js tintsOf() gives them
//   speckOf(entry, raw)                → the same for what is only a few pixels high: corners that lie close together become one, a third of the triangles
//   loadPresent(address)                → (id) => { v, i, tints }      reads the file that tools/parts-json.mjs writes
import { BufferAttribute, BufferGeometry } from 'three';
import { stuffForLook, stuffOf } from './stuff.js';
import { Display } from './index.js';

const CREASE = Math.cos((35 * Math.PI) / 180);

export function speckOf(entry, { v, i, tints }) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], count = v.length / 3;
  for (let k = 0; k < v.length; k++) { const c = k % 3; if (v[k] < lo[c]) lo[c] = v[k]; if (v[k] > hi[c]) hi[c] = v[k]; }
  const long = Math.max(...hi.map((x, c) => x - lo[c])), cell = hi.map((x, c) => Math.max(1e-3, Math.min(long / 8, (x - lo[c]) / 3))), into = new Int32Array(count),
    places = new Map(), sum = [];
  for (let k = 0; k < count; k++) {
    const key = [0, 1, 2].map((c) => Math.round((v[k * 3 + c] - lo[c]) / cell[c])).join(); let at = places.get(key);
    if (at === undefined) { places.set(key, (at = places.size)); sum.push([0, 0, 0, 0]); }
    const s = sum[at]; for (let c = 0; c < 3; c++) s[c] += v[k * 3 + c]; s[3]++; into[k] = at;
  }
  const sides = [], runs = [], seen = new Set();
  for (const run of tints?.length ? tints : [{ from: 0, to: i.length / 3, look: 'aluminium', colour: null }]) {
    const from = sides.length / 3;
    for (let t = run.from; t < run.to; t++) {
      const a = into[i[t * 3]], b = into[i[t * 3 + 1]], c = into[i[t * 3 + 2]]; if (a === b || b === c || a === c) continue;
      const key = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(key)) continue; seen.add(key); sides.push(a, b, c);
    }
    if (sides.length / 3 > from) runs.push({ ...run, from, to: sides.length / 3 });
  }
  return sides.length ? presentOf(entry, { v: Float32Array.from(sum.flatMap(([x, y, z, n]) => [x / n, y / n, z / n])), i: Uint32Array.from(sides), tints: runs }) : null;
}

export function presentOf(entry, { v, i, tints }) {
  const count = i.length / 3, flat = new Float32Array(count * 3), area = new Float32Array(count), around = new Map(),
    key = (k) => `${Math.round(v[k * 3] * 100)},${Math.round(v[k * 3 + 1] * 100)},${Math.round(v[k * 3 + 2] * 100)}`,
    ids = new Array(v.length / 3);
  for (let k = 0; k < ids.length; k++) {
    const at = key(k); let list = around.get(at); if (!list) around.set(at, (list = [])); ids[k] = list;
  }
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [i[t * 3] * 3, i[t * 3 + 1] * 3, i[t * 3 + 2] * 3], ux = v[b] - v[a], uy = v[b + 1] - v[a + 1],
      uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    flat.set([x / l, y / l, z / l], t * 3);
    area[t] = l / 2;
    for (let k = 0; k < 3; k++) ids[i[t * 3 + k]].push(t);
  }
  const n = count * 3, pos = new Float32Array(n * 3), nrm = new Int16Array(n * 4), uv = new Float32Array(n * 2),
    grain = new Int8Array(n * 4), kind = new Uint8Array(n * 4), tint = new Uint8Array(n * 4),
    runs = tints?.length ? tints : [{ from: 0, to: count, look: 'aluminium', colour: null }];
  let o = 0; const moves = [], index = new Uint32Array(n);
  for (const run of runs) {
    const same = new Map();                                 // corners of this run that are alike in everything are one
    const { id, tint: rgb } = stuffOf(stuffForLook(run.look ?? 'aluminium', run.colour), run.colour);
    for (let t = run.from; t < run.to; t++) {
      const N = [flat[t * 3], flat[t * 3 + 1], flat[t * 3 + 2]], A = N.map(Math.abs),
        axis = A[0] > A[1] && A[0] > A[2] ? 0 : A[1] > A[2] ? 1 : 2;
      for (let k = 0; k < 3; k++) {
        const at = i[t * 3 + k]; let sx = 0, sy = 0, sz = 0;
        for (const q of ids[at]) {
          const d = flat[q * 3] * N[0] + flat[q * 3 + 1] * N[1] + flat[q * 3 + 2] * N[2];
          if (d < CREASE) continue;
          sx += flat[q * 3] * area[q];
          sy += flat[q * 3 + 1] * area[q];
          sz += flat[q * 3 + 2] * area[q];
        }
        const l = 32767 / (Math.hypot(sx, sy, sz) || 1), p = [v[at * 3], v[at * 3 + 1], v[at * 3 + 2]], step = (x) => Math.round((x * l) / 2184) + 15,
          alike = (((at * 32 + step(sx)) * 32 + step(sy)) * 32 + step(sz)) * 3 + axis, was = same.get(alike);
        if (was !== undefined) { index[t * 3 + k] = was; continue; } same.set(alike, o); index[t * 3 + k] = o;
        pos.set([p[0] / 1000, p[1] / 1000, p[2] / 1000], o * 3); nrm.set([sx * l, sy * l, sz * l, 0], o * 4);
        uv.set(axis === 0 ? [p[1], p[2]] : axis === 1 ? [p[0], p[2]] : [p[0], p[1]], o * 2);
        grain.set(axis === 0 ? [0, 127, 0, 0] : [127, 0, 0, 0], o * 4);
        kind.set([id, 0, 255, 0], o * 4); tint.set([...rgb, 128], o * 4); o++;
      }
    }
    moves.push(run.moves ?? null);
  }
  const g = new BufferGeometry(), put = (name, array, size, unit) => g.setAttribute(name, new BufferAttribute(array.slice(0, o * size), size, unit));
  put('position', pos, 3, false);
  put('normal', nrm, 4, true);
  put('aUv', uv, 2, false);
  put('aGrain', grain, 4, true);
  put('aKind', kind, 4, false);
  put('aTint', tint, 4, true);
  g.setIndex(new BufferAttribute(o > 65535 ? index : Uint16Array.from(index), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return new Display(entry, 'far', { groups: [{ moves: null, clear: false, geometry: g }], triangles: count });
}

export async function loadPresent(address = '/parts-present.bin') {
  const data = await (await fetch(address)).arrayBuffer(), long = new DataView(data).getUint32(0, true),
    list = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, long))), base = 4 + long;
  return (id) => {
    const p = list[id];
    return p ? { v: Float32Array.from(new Int16Array(data, base + p.v[0], p.v[1]), (x) => x * p.unit),
      i: Uint32Array.from(new Uint16Array(data, base + p.i[0], p.i[1])), tints: p.tints } : null;
  };
}
