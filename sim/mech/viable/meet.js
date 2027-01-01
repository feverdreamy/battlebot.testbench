// Do two limbs of a machine run into each other? The engine lets the links of one machine pass through each other unless its design names them
// in `touches`, so nobody else asks. Every piece is a set of convex hulls; two hulls meet when no plane lies between them (Gilbert, Johnson, Keerthi).

import { add, sub, mul, dot, cross } from './body.js';
import { drawn, Pose } from './statics.js';

const DEEP = 1.5e-3;                                                   // m two pieces may overlap: hulls are a little fuller than the parts

/** Pieces of a link: [{ name, pts: [[x, y, z]], mid, r }], in the frame the design is drawn in. */
export function piecesOf(body, k) {
  body.pieces ??= new Map();
  if (body.pieces.has(k)) return body.pieces.get(k);
  const list = [];
  for (const i of body.links[k].items) {
    const item = body.items[i];
    if (!item || item.sticker) continue;
    for (const h of item.hulls ?? []) {
      const pts = [];
      for (let j = 0; j + 2 < h.length; j += 3) pts.push([h[j], h[j + 1], h[j + 2]]);
      if (pts.length < 4) continue;
      const mid = mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length), r = Math.max(...pts.map((p) => Math.hypot(...sub(p, mid))));
      if (r < 2 * DEEP) continue;
      // Pulled in by the overlap that is let pass
      list.push({ name: item.name ?? item.id, id: item.id, pts: pts.map((p) => add(mid, mul(sub(p, mid), 1 - DEEP / r))), mid, r });
    }
  }
  body.pieces.set(k, list);
  return list;
}

/** The first two pieces of links in A and in B that meet in this pose, or null. but: Set of pairs that may. */
export function meets(body, P, A, B, but = null) {
  const at = new Map(), put = (k) => { if (!at.has(k)) at.set(k, piecesOf(body, k).map((p) => ({ ...p, k, pts: null, own: p.pts, mid: P.world(k, p.mid) }))); return at.get(k); };
  for (const a of A) for (const b of B) for (const p of put(a)) for (const q of put(b)) {
    if (Math.hypot(...sub(p.mid, q.mid)) > p.r + q.r || but?.has(`${p.id}|${q.id}`)) continue;
    p.pts ??= p.own.map((x) => P.world(a, x)); q.pts ??= q.own.map((x) => P.world(b, x));
    if (overlap(p.pts, q.pts, sub(p.mid, q.mid))) return { p, q, key: `${p.id}|${q.id}` };
  }
  return null;
}

/** Pairs that lie in each other as drawn already: the design's own business, and nothing about how it moves. */
export function meetsDrawn(body, A, B) {
  const but = new Set(), P = new Pose(body, drawn(body));
  for (let i = 0; i < 40; i++) { const m = meets(body, P, A, B, but); if (!m) break; but.add(m.key); }
  return but;
}

const far = (pts, d) => { let best = pts[0], x = -Infinity; for (const p of pts) { const v = dot(p, d); if (v > x) { x = v; best = p; } } return best; };

export function overlap(A, B, start = [1, 0, 0]) {
  let d = dot(start, start) > 1e-12 ? mul(start, -1) : [1, 0, 0];
  const reach = (v) => sub(far(A, v), far(B, mul(v, -1)));
  let S = [reach(d)];
  d = mul(S[0], -1);
  for (let i = 0; i < 40; i++) {
    if (dot(d, d) < 1e-16) return true;
    const p = reach(d);
    if (dot(p, d) < 0) return false;
    S.push(p);
    const r = nearest(S);
    if (r === true) return true;
    [S, d] = r;
  }
  return false;                                                        // too close to tell: a graze is no crash
}

/** The simplex cut down to the part that faces the origin, and the way there. true: the origin is inside. */
function nearest(S) {
  const a = S.at(-1), o = mul(a, -1), tri = (b, c) => {
    const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac);
    if (dot(cross(n, ac), o) > 0) return dot(ac, o) > 0 ? [[c, a], cross(cross(ac, o), ac)] : line(b);
    if (dot(cross(ab, n), o) > 0) return line(b);
    return dot(n, o) > 0 ? [[c, b, a], n] : [[b, c, a], mul(n, -1)];
  }, line = (b) => { const ab = sub(b, a); return dot(ab, o) > 0 ? [[b, a], cross(cross(ab, o), ab)] : [[a], o]; };
  if (S.length === 2) return line(S[0]);
  if (S.length === 3) return tri(S[1], S[0]);
  const [d, c, b] = S, ab = sub(b, a), ac = sub(c, a), ad = sub(d, a);
  // Outward sides of the three faces at the newest corner
  const side = (n, other) => (dot(n, other) > 0 ? mul(n, -1) : n), abc = side(cross(ab, ac), ad), acd = side(cross(ac, ad), ab), adb = side(cross(ad, ab), ac);
  if (dot(abc, o) > 0) return tri(b, c);
  if (dot(acd, o) > 0) return tri(c, d);
  if (dot(adb, o) > 0) return tri(d, b);
  return true;
}
