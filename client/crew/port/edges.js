// Cuts a skin along the lines where one colour meets another. The triangles of a body are millimetres wide, so a colour kept at
// their corners would run into the next one over that distance. Here every triangle that lies across a line is divided exactly on
// it, and both sides get corners of their own: a red scarf on a cream body then ends like a red scarf.
//   cutColours({ pos, nor, col, fin, idx, … }, nodes)  ->  the same with more corners, and `look`: where to ask what a corner is
//                                                         made of (a hair inside its own side of the line)
import { cull, field, MAXN, NC } from './sdf.js';

const HALVINGS = 7, INSIDE = 0.06, BATCH = 700;
const WORDS = 9;                                             // red, green, blue, metal, gloss, glow, glass, is it skin, is it coat
const X = new Float32Array(MAXN), Y = new Float32Array(MAXN), Z = new Float32Array(MAXN), D = new Float32Array(MAXN), C = new Float32Array(MAXN * NC);

// What the skin is made of at some points: WORDS bytes for each
function madeOf(at, count, nodes, tags) {
  const out = new Uint8Array(count * WORDS);
  for (let from = 0; from < count; from += BATCH) {
    const n = Math.min(BATCH, count - from), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], axes = [X, Y, Z];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const v = axes[k][i] = at[(from + i) * 3 + k];
      lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v);
    }
    const box = [...lo.map((v) => v - 1), ...hi.map((v) => v + 1)], put = (list, take) => {
      field(cull(list, ...box), X, Y, Z, n, D, C);
      for (let i = 0; i < n; i++) take(i * NC, (from + i) * WORDS);
    };
    put(nodes, (c, o) => { for (const [k, q] of [[0, 0], [1, 1], [2, 2], [4, 3], [5, 4], [6, 5], [7, 6]]) out[o + q] = Math.max(0, Math.min(1, C[c + k])) * 255; });
    put(tags, (c, o) => { out[o + 7] = C[c] * 255; out[o + 8] = C[c + 1] * 255; });
  }
  return out;
}

// how different two of them are, 0 to 255
function apart(a, i, b, j) {
  let most = 0;
  for (let k = 0; k < WORDS; k++) most = Math.max(most, Math.abs(a[i * WORDS + k] - b[j * WORDS + k]));
  return most;
}

export function cutColours(built, nodes) {
  const { pos, idx } = built, count = pos.length / 3;
  const tags = nodes.map((q) => ({ ...q, uid: q.uid + 2e7, col: q.dat ? [q.dat[0], q.dat[1], 0] : null, fin: null, pat: null }));
  const made = madeOf(pos, count, nodes, tags), differ = (i, j) => apart(made, i, made, j) > 14;

  // the edges that cross a line, each once and always asked from the same end
  const edges = new Map(), list = [];
  const before = (i, j) => { for (let k = 0; k < 3; k++) if (pos[i * 3 + k] !== pos[j * 3 + k]) return pos[i * 3 + k] < pos[j * 3 + k]; return i < j; };
  const edge = (i, j) => {
    if (!differ(i, j)) return -1;
    const [a, b] = before(i, j) ? [i, j] : [j, i], key = a * count + b;
    if (!edges.has(key)) { edges.set(key, list.length); list.push([a, b]); }
    return edges.get(key);
  };
  const cut = [], kept = [];
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], e = [edge(a, b), edge(b, c), edge(c, a)];
    if (e.filter((x) => x >= 0).length < 2) kept.push(a, b, c); else cut.push([[a, b, c], e]);
  }

  // where on each edge the colour changes: halving, a few times
  const lo = new Float32Array(list.length), hi = new Float32Array(list.length).fill(1), at = new Float32Array(list.length * 3);
  for (let round = 0; round < HALVINGS; round++) {
    list.forEach(([a, b], e) => { const m = (lo[e] + hi[e]) / 2; for (let k = 0; k < 3; k++) at[e * 3 + k] = pos[a * 3 + k] + (pos[b * 3 + k] - pos[a * 3 + k]) * m; });
    const here = madeOf(at, list.length, nodes, tags);
    list.forEach(([a, b], e) => { const m = (lo[e] + hi[e]) / 2; if (apart(here, e, made, a) <= apart(here, e, made, b)) lo[e] = m; else hi[e] = m; });
  }

  const place = [], look = [], index = kept, corners = new Map();
  let next = count;
  // a new corner at p that belongs to the side of the old corner `own`
  const corner = (key, p, own) => {
    if (corners.has(key)) return corners.get(key);
    const away = [0, 1, 2].map((k) => pos[own * 3 + k] - p[k]), far = Math.hypot(...away) || 1, step = Math.min(0.45, INSIDE / far);
    place.push(...p); look.push(...p.map((v, k) => v + away[k] * step));
    corners.set(key, next);
    return next++;
  };
  const on = (e) => { const [a, b] = list[e], m = (lo[e] + hi[e]) / 2; return [0, 1, 2].map((k) => pos[a * 3 + k] + (pos[b * 3 + k] - pos[a * 3 + k]) * m); };
  const side = (e, own) => corner(`${e} ${own}`, on(e), own);
  cut.forEach(([v, e], t) => {
    const same = e.findIndex((x) => x < 0);
    if (same >= 0) {                                         // two corners of one colour, one of another
      const alone = v[(same + 2) % 3], b = v[same], c = v[(same + 1) % 3], left = e[(same + 2) % 3], right = e[(same + 1) % 3];
      const b2 = side(left, b), c2 = side(right, c);
      index.push(alone, side(left, alone), side(right, alone), b2, b, c, b2, c, c2);
      return;
    }
    const middle = [0, 1, 2].map((k) => v.reduce((s, i) => s + pos[i * 3 + k], 0) / 3);
    v.forEach((own, k) => {
      const m = corner(`m${t} ${own}`, middle, own), ahead = side(e[k], own), behind = side(e[(k + 2) % 3], own);
      index.push(own, ahead, m, own, m, behind);
    });
  });
  return grown(built, index, place, look, madeOf(Float32Array.from(look), look.length / 3, nodes, tags));
}

// the old corners and the new ones in one
function grown({ pos, nor, col, fin, box }, index, place, look, made) {
  const old = pos.length / 3, all = old + place.length / 3, out = {
    pos: new Float32Array(all * 3), look: new Float32Array(all * 3), nor: new Int8Array(all * 4), col: new Uint8Array(all * 4), fin: new Uint8Array(all * 4)
  };
  out.pos.set(pos); out.pos.set(place, old * 3); out.look.set(pos); out.look.set(look, old * 3);
  out.nor.set(nor); out.col.set(col); out.fin.set(fin);
  for (let i = old; i < all; i++) {
    const m = (i - old) * WORDS;
    for (let k = 0; k < 3; k++) out.col[i * 4 + k] = made[m + k];
    for (let k = 0; k < 4; k++) out.fin[i * 4 + k] = made[m + 3 + k];
    out.nor[i * 4 + 3] = 110;
  }
  shadeOf(out, index, old);
  return { ...out, idx: Uint32Array.from(index), tris: index.length / 3, box };
}

// how much light a new corner gets is taken from the old corners it hangs on
function shadeOf(out, index, old) {
  const sum = new Float32Array(out.pos.length / 3), n = new Uint8Array(sum.length);
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]], known = tri.filter((i) => i < old);
    if (!known.length || known.length === 3) continue;
    const light = known.reduce((s, i) => s + out.nor[i * 4 + 3], 0) / known.length;
    for (const i of tri) if (i >= old && n[i] < 255) { sum[i] += light; n[i]++; }
  }
  for (let i = old; i < sum.length; i++) if (n[i]) out.nor[i * 4 + 3] = sum[i] / n[i];
}
