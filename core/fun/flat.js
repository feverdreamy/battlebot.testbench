// A drawing on its way from the workshop to the page: closed outlines, packed small, and cut into triangles where they are needed.
// Runs in both places.
//
//   art      { w, h, mirrors, layers: [{ colour, finish, alpha, fade, loops: [[[x, y], …], …] }] }, mm, middle at 0, y up. Outer outlines run
//            anticlockwise, holes clockwise. mirrors: may be turned over for the other side of the robot (nothing written on it)
//            heads: it goes somewhere. Its front is at the left, and that end is put towards the robot's front
//            picture: { id, w, h } a picture somebody brought (own-picture) lies on it instead of the colours of the layers, so large round the middle
//   packArt(art) → the same with loops as one text of 16-bit numbers       unpackArt(packed)
//   trianglesOf(art) → { w, h, mirrors, layers: [{ colour, finish, tris }] } as wrap.js takes it
import { Earcut } from 'three/src/extras/Earcut.js';

const areaOf = (p) => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a / 2;
};
const inside = ([x, y], p) => {
  let odd = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) odd = !odd;
  return odd;
};

/** Outlines with their holes: [[outer, hole, …], …] */
export function islands(loops) {
  const outer = loops.filter((p) => p.length > 2 && areaOf(p) > 0).map((p) => ({ p, area: areaOf(p), holes: [] }));
  for (const hole of loops) {
    if (hole.length < 3 || areaOf(hole) >= 0) continue;
    const home = outer.filter((o) => inside(hole[0], o.p)).sort((a, b) => a.area - b.area)[0]; home?.holes.push(hole);
  }
  return outer.map((o) => [o.p, ...o.holes]);
}

const thickness = ({ alpha = 1, fade }) => {
  if (!fade) return () => alpha;
  const [[x0, y0], [x1, y1]] = fade, dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy || 1;
  return (x, y) => alpha * Math.max(0, Math.min(1, 1 - ((x - x0) * dx + (y - y0) * dy) / l));
};

export function trianglesOf(art) {
  const layers = art.layers.map((layer) => {
    const dense = thickness(layer), out = [];
    for (const island of islands(layer.loops)) {
      const flat = [], holes = [];
      island.forEach((loop, n) => { if (n) holes.push(flat.length / 2); for (const [x, y] of loop) flat.push(x, y); });
      for (const k of Earcut.triangulate(flat, holes)) out.push(flat[k * 2], flat[k * 2 + 1], dense(flat[k * 2], flat[k * 2 + 1]));
    }
    return { colour: layer.colour, finish: layer.finish ?? 'print', tris: Float32Array.from(layer.fade ? finer(out, layer) : out) };
  });
  return { w: art.w, h: art.h, mirrors: art.mirrors, heads: art.heads, picture: art.picture, layers };
}

// Something that fades out needs corners on the way there
function finer(tris, layer) {
  const dense = thickness(layer),
    most = Math.max(4, Math.hypot(layer.fade[1][0] - layer.fade[0][0], layer.fade[1][1] - layer.fade[0][1]) / 5), out = [],
    todo = [];
  for (let k = 0; k < tris.length; k += 9) todo.push(tris.slice(k, k + 9));
  while (todo.length) {
    const t = todo.pop(), sides = [0, 1, 2].map((c) => {
      const a = c * 3, b = ((c + 1) % 3) * 3;
      return Math.hypot(t[a] - t[b], t[a + 1] - t[b + 1]);
    }), c = sides.indexOf(Math.max(...sides));
    if (sides[c] < most || out.length > 90000) { out.push(...t); continue; }
    const p = [0, 1, 2].map((k) => t.slice(((c + k) % 3) * 3, ((c + k) % 3) * 3 + 3)),
      m = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
    m.push(dense(...m));
    todo.push([...p[0], ...m, ...p[2]], [...m, ...p[1], ...p[2]]);
  }
  return out;
}

const text64 = (array) => {
  const b = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let s = '';
  for (let k = 0; k < b.length; k += 4096) s += String.fromCharCode(...b.subarray(k, k + 4096));
  return btoa(s);
};
const bytes64 = (text) => {
  const s = atob(text), b = new Uint8Array(s.length);
  for (let k = 0; k < s.length; k++) b[k] = s.charCodeAt(k);
  return b;
};

export function packArt(art) {
  const unit = Math.max(art.w, art.h) / 30000;
  return { w: art.w, h: art.h, mirrors: !!art.mirrors, ...(art.heads ? { heads: true } : {}), ...(art.picture ? { picture: art.picture } : {}), unit, layers: art.layers.filter((l) => l.loops.length).map(({ loops, ...rest }) => {
    const out = [];
    for (const p of loops) { out.push(p.length); for (const [x, y] of p) out.push(Math.round(x / unit), Math.round(y / unit)); }
    return { ...rest, loops: text64(Int16Array.from(out)) };
  }) };
}
export function unpackArt(art) {
  return { ...art, layers: art.layers.map(({ loops, ...rest }) => {
    if (typeof loops !== 'string') return { ...rest, loops };
    const raw = new Int16Array(bytes64(loops).buffer), out = [];
    for (let k = 0; k < raw.length;) {
      const n = raw[k++], p = [];
      for (let j = 0; j < n; j++, k += 2) p.push([raw[k] * art.unit, raw[k + 1] * art.unit]);
      out.push(p);
    }
    return { ...rest, loops: out };
  }) };
}
