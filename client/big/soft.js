// The frames of a skeleton that is awake: cells every 1/240 s, from the first contact until everything has set. They become ready blocks for
// the graphics card ahead of time, so that a picture costs a mix of two blocks and nothing else.
import { middleOf, tableOf } from './bend.js';
import { write } from './bendgl.js';

/** The parts whose cells the frames carry, in the order of the model, and how many cells that are. */
export function softCells(parts) {
  const list = []; let n = 0;
  for (const p of parts) if (p.grid) { list.push({ p, from: n, middle: p.grid.grid.map((_, k) => middleOf(p.grid, k)) }); n += p.n; }
  return { list, cells: n };
}
export const unpackSoft = (buffer) => new Int16Array(buffer);

/** Cells of one part in one frame: seven numbers each, as `form` has them. */
export function cellsIn(numbers, row, cells, { p, from, middle }) {
  const out = new Float32Array(7 * p.n);
  for (let k = 0; k < p.n; k++) {
    const at = (row * cells + from + k) * 7, x = numbers[at] / 32767, y = numbers[at + 1] / 32767, z = numbers[at + 2] / 32767, w = numbers[at + 3] / 32767, l = Math.hypot(x, y, z, w) || 1, m = middle[k];
    const q = [x / l, y / l, z / l, w / l], tx = 2 * (q[1] * m[2] - q[2] * m[1]), ty = 2 * (q[2] * m[0] - q[0] * m[2]), tz = 2 * (q[0] * m[1] - q[1] * m[0]);
    const turned = [m[0] + q[3] * tx + q[1] * tz - q[2] * ty, m[1] + q[3] * ty + q[2] * tx - q[0] * tz, m[2] + q[3] * tz + q[0] * ty - q[1] * tx];
    out.set(q, 7 * k); for (let c = 0; c < 3; c++) out[7 * k + 4 + c] = (m[c] + numbers[at + 4 + c] / 10 - turned[c]) / 1000;
  }
  return out;
}

const mixed = (a, b, u) => { const out = new Float32Array(a.length); for (let k = 0; k < a.length; k += 7) { const s = a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3] < 0 ? -1 : 1; let l = 0; for (let c = 0; c < 4; c++) { out[k + c] = a[k + c] + (s * b[k + c] - a[k + c]) * u; l += out[k + c] ** 2; } l = Math.sqrt(l); for (let c = 0; c < 4; c++) out[k + c] /= l; for (let c = 4; c < 7; c++) out[k + c] = a[k + c] + (b[k + c] - a[k + c]) * u; } return out; };

/**
 * Block of numbers for frame `row` of a run of soft frames. Before its first frame everything is as the last form left it. Dents deepen and what
 * moves in one piece goes along while the rest folds, because the form that follows says where they end up; a tear opens half way.
 */
export function pick(formed, s, row, k) {
  if (row < 0) { const before = formed.softs[formed.softs.indexOf(s) - 1]; if (before && before.first === s.first) return pick(formed, before, before.n - 1, k); row = -1; }
  if (row >= s.n) { const next = formed.softs[formed.softs.indexOf(s) + 1]; if (next && next.first === s.first) return pick(formed, next, 0, k); row = s.n - 1; }
  s.frames ??= []; if (s.frames[row]) return s.frames[row];
  const run = s.first, state = formed.state(k), next = formed.forms[k + 1] && formed.forms[k + 1].t < run.last.end + 0.1 ? formed.state(k + 1) : null;
  const go = row < 0 ? 0 : Math.min(1, (s.t + (row + 1) * s.step - run.t) / (run.last.end - run.t)), ease = 1 - (1 - Math.min(1, go / 0.75)) ** 2, numbers = formed.unpack(s), blocks = new Map(), torn = new Set();
  const put = (p, cells) => {
    const a = state.get(p.i), b = next?.get(p.i), dents = b ? b.dents.map((d) => (a?.dents.includes(d) ? d : { ...d, deep: d.deep * ease })) : a?.dents ?? [], gone = b && ease > 0.6 ? b.torn : a?.torn ?? [];
    if (gone.length) torn.add(p.i);
    const block = new Float32Array(4 * p.size); write(tableOf(p.grid, cells, ease > 0.02 ? dents : a?.dents ?? [], gone, true), block, 0); blocks.set(p.i, block);
  };
  for (const one of formed.soft.list) {
    const cells = row < 0 ? state.get(one.p.i)?.cells ?? one.p.rest : cellsIn(numbers, row, formed.soft.cells, one);
    if (!state.has(one.p.i) && !next?.has(one.p.i) && still(cells)) continue;
    put(one.p, cells);
  }
  for (const p of formed.parts) if (!p.grid) { const a = state.get(p.i), b = next?.get(p.i); if (b && b !== a) put(p, mixed(a?.cells ?? p.rest, b.cells, ease)); }
  return (s.frames[row] = { blocks, torn });
}
const still = (c) => { for (let k = 0; k < c.length; k += 7) if (Math.abs(c[k]) + Math.abs(c[k + 1]) + Math.abs(c[k + 2]) > 3e-4 || Math.abs(c[k + 4]) + Math.abs(c[k + 5]) + Math.abs(c[k + 6]) > 4e-4) return false; return true; };
