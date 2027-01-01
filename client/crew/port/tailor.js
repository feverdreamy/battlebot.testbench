// Makes the skins of the crew on a thread of its own: the forms a body is made of go in, triangles come out, with how each
// point of them follows its joint, and a rougher copy for shadows and fur. From Siliconbox (render/skin.js).
import { createSculptor, field, cull, hardColours, MAXN, NC, TET, gx, gy, gz, clamp } from './sdf.js';
import { cutColours } from './edges.js';

hardColours(true);

const A = createSculptor(), X = [0, 1, 2].map(() => new Float32Array(MAXN)), T4 = [0, 1, 2, 3].map(() => new Float32Array(MAXN)), D0 = new Float32Array(MAXN), D1 = new Float32Array(MAXN), Db = new Float32Array(MAXN), C = new Float32Array(MAXN * NC), wm = new Float32Array(MAXN), wj = new Uint8Array(MAXN); let serial = 0;
function finish(built, nodes) { // finer normals, and what each point belongs to
  const r = cutColours(built, nodes), n = r.pos.length / 3, nor = new Int16Array(n * 4), dat = new Uint8Array(n * 4), col = r.col, tag = nodes.map(q => ({ ...q, uid: q.uid + 1e7, col: q.dat ? [q.dat[0], q.dat[1], 0] : null, fin: null, pat: null })), J = [...new Set(nodes.map(q => q.dat?.[3]).filter(j => j != null))], own = J.map(j => nodes.filter(q => q.op === 'add' && q.dat?.[3] === j)), rest = nodes.filter(q => q.op === 'add' && (q.dat?.[3] ?? null) === null);
  for (let a = 0; a < n; a += 700) { const m = Math.min(700, n - a), b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { const v = X[k][i] = r.look[(a + i) * 3 + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; } const B = [b[0] - 1, b[1] - 1, b[2] - 1, b[3] + 1, b[4] + 1, b[5] + 1], L = cull(nodes, ...B), e = .045;
    for (let t = 0; t < 4; t++) { const K = TET[t]; for (let i = 0; i < m; i++) { gx[i] = X[0][i] + K[0] * e; gy[i] = X[1][i] + K[1] * e; gz[i] = X[2][i] + K[2] * e; } field(L, gx, gy, gz, m, T4[t]); }
    field(cull(tag, ...B), X[0], X[1], X[2], m, D0, C); const R = cull(rest, ...B); if (R.length) field(R, X[0], X[1], X[2], m, Db); else Db.fill(9, 0, m); wm.fill(9, 0, m); J.forEach((j, q) => { const l = cull(own[q], ...B); if (!l.length) return; field(l, X[0], X[1], X[2], m, D1); for (let i = 0; i < m; i++) if (D1[i] < wm[i]) { wm[i] = D1[i]; wj[i] = j; } });
    for (let i = 0; i < m; i++) { let x = 0, y = 0, z = 0; for (let t = 0; t < 4; t++) { const v = T4[t][i]; x += TET[t][0] * v; y += TET[t][1] * v; z += TET[t][2] * v; } const l = Math.hypot(x, y, z), o = (a + i) * 4; if (l < 1e-6) for (let k = 0; k < 3; k++) nor[o + k] = r.nor[o + k] * 257; else { nor[o] = x / l * 32767; nor[o + 1] = y / l * 32767; nor[o + 2] = z / l * 32767; } nor[o + 3] = r.nor[o + 3] * 258; const w = clamp(.5 + (Db[i] - wm[i]) / .5, 0, 1); dat[o] = C[i * NC] * 255; dat[o + 1] = wj[i]; dat[o + 2] = w * 255; col[o + 3] = C[i * NC + 1] * 255; } }
  return { pos: r.pos, nor, col, fin: r.fin, dat, idx: r.idx, tris: r.tris, box: r.box };
}

// one set of forms -> { fine, rough }
function skinOf(nodes, h) {
  const id = 'body' + serial++, plain = NaN /* no finer levels at all: nothing is below NaN */, base = { ground: false, float: true, bricks: 1500, exact: true };
  const make = (size, levels) => A.build(id, nodes, { ...base, h: size, levels });
  const first = make(h * 2, plain);
  if (first.empty) throw new Error('there was nothing there');
  const rough = finish(first, nodes), most = 105000;      // the rough one tells how heavy the fine one is going to be
  const coarse = () => make(Math.max(h * 0.8, 2 * h * Math.sqrt(first.tris / most)), plain);
  A.drop(id);
  let second = first.tris * 4 > most ? coarse() : make(h, 1);
  if (second.tris > most * 1.05) { A.drop(id); second = coarse(); }
  if (second.empty) throw new Error('there was nothing there');
  A.drop(id);
  return { fine: finish(second, nodes), rough };
}

// two skins as one, for what sits close to a body without being part of it
function together(a, b) {
  const n = a.pos.length / 3, out = { tris: a.tris + b.tris, box: a.box.map((v, i) => (i < 3 ? Math.min(v, b.box[i]) : Math.max(v, b.box[i]))) };
  for (const k of ['pos', 'nor', 'col', 'fin', 'dat']) { out[k] = new a[k].constructor(a[k].length + b[k].length); out[k].set(a[k]); out[k].set(b[k], a[k].length); }
  out.idx = new Uint32Array(a.idx.length + b.idx.length);
  out.idx.set(a.idx);
  b.idx.forEach((v, i) => { out.idx[a.idx.length + i] = v + n; });
  return out;
}

self.onmessage = ({ data: { n, nodes, h, apart = [] } }) => {
  try {
    const own = (q) => apart.includes(q.dat?.[3]);
    let skin = skinOf(nodes.filter((q) => !own(q)), h);
    for (const joint of apart) {
      const other = skinOf(nodes.filter((q) => q.dat?.[3] === joint), h);
      skin = { fine: together(skin.fine, other.fine), rough: together(skin.rough, other.rough) };
    }
    const buffers = [skin.fine, skin.rough].flatMap((g) => [g.pos, g.nor, g.col, g.fin, g.dat, g.idx].map((x) => x.buffer));
    self.postMessage({ n, r: skin }, buffers);
  } catch (error) { self.postMessage({ n, error: error.message }); }
};
