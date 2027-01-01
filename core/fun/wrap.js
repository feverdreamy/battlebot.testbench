// Lays flat drawings on real surfaces, and tells soft things how the surface runs under them.
//
//   layArt(skin, place, art, { lift })    → print: { p, n, st, col, count, tri, bary }
//        art    { w, h, layers: [{ colour, finish, tris: Float32Array [x, y, a, x, y, a, …] }] }, mm, middle at 0, a = how dense the paint is there
//        Every triangle of the drawing is cut along the triangles of the surface, so the print lies on it exactly, ends at a hole and stays as
//        sharp as the drawing. tri and bary say which triangle of the surface each corner sits on: when the plate bends, follow() moves the print with it.
//   follow(print, skin)                   the same print on the same triangles after they moved
//   fieldOf(place, skin, w, h)            → (x, y) → { p, n }: the surface under a soft thing, x and y in mm on the thing
import { add, cross, dot, sub, unit } from './surface.js';

const { abs, atan2, ceil, cos, floor, hypot, max, min, sin, PI } = Math;

/** Flat numbers of a place on the surface: across, up, off the surface. Round where the place is */
export function flatOf(place) {
  const x = unit(cross(place.up, place.out)), y = cross(place.out, x), { at, out, roll } = place;
  if (!roll) return { to: (p) => {
    const q = sub(p, at);
    return [dot(q, x), dot(q, y), dot(q, out)];
  }, way: () => out, back: (u, v, w = 0) => add(add(add(at, x, u), y, v), out, w), x, y };
  // unrolled round its axis: s runs round the drum, h along it, and the drawing may stand at any angle to them
  const { axis, R } = roll, c = add(roll.at, axis, dot(sub(at, roll.at), axis)), e = unit(sub(at, c)), f = cross(axis, e),
    sx = dot(x, f), hx = dot(x, axis), sy = dot(y, f), hy = dot(y, axis);
  const round = (p) => {
    const q = sub(p, c), a = atan2(dot(q, f), dot(q, e)), h = dot(q, axis);
    return [a * R, h, hypot(dot(q, e), dot(q, f)) - R];
  };
  return {
    to: (p) => { const [s, h, w] = round(p); return [s * sx + h * hx, s * sy + h * hy, w]; }, turn: 2 * PI * R, sx, sy,
    way: (p) => { const q = sub(p, c); return unit(sub(q, axis.map((k) => k * dot(q, axis)))); },
    back: (u, v, w = 0) => {
      const s = u * sx + v * sy, h = u * hx + v * hy, a = s / R, d = add(e.map((k) => k * cos(a)), f, sin(a));
      return add(add(c, axis, h), d, R + w);
    }, x, y,
  };
}

// Whether a box lies wholly beyond one side of a triangle that goes round anticlockwise
const beyond = (x0, y0, x1, y1, [a, b, c]) => {
  for (const [p, r] of [[a, b], [b, c], [c, a]]) {
    const ex = r[0] - p[0], ey = r[1] - p[1]; if (ex * ((ex > 0 ? y1 : y0) - p[1]) - ey * ((ey > 0 ? x0 : x1) - p[0]) < 0) return true;
  }
  return false;
};

/** The drawing's triangles in a grid, so that each triangle of the surface only meets the few that lie there */
function gridOf(art, mirrored) {
  const cell = max(art.w, art.h, 1) / 28, cells = new Map(), list = [];
  art.layers.forEach((layer, n) => {
    const t = layer.tris;
    for (let k = 0; k < t.length; k += 9) {
      let q = [[t[k], t[k + 1], t[k + 2]], [t[k + 3], t[k + 4], t[k + 5]], [t[k + 6], t[k + 7], t[k + 8]]];
      if (mirrored) q = q.map(([x, y, a]) => [-x, y, a]);
      if ((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) < 0) q = [q[0], q[2], q[1]];
      const one = { q, n, mark: -1 }, xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
      one.box = [min(...xs), min(...ys), max(...xs), max(...ys)];
      list.push(one);
      for (let y = floor(one.box[1] / cell); y <= floor(one.box[3] / cell); y++)
        for (let x = floor(one.box[0] / cell); x <= floor(one.box[2] / cell); x++) {
        const key = x * 4096 + y;
        if (cells.has(key)) cells.get(key).push(one);
        else cells.set(key, [one]);
      }
    }
  });
  let mark = 0;
  // Only where the drawing lies: a plate of a car has triangles a metre long, and a small eye on it cells of a third of a millimetre
  const wide = [Infinity, Infinity, -Infinity, -Infinity]; for (const { box } of list) for (let c = 0; c < 4; c++) wide[c] = c < 2 ? min(wide[c], floor(box[c] / cell)) : max(wide[c], floor(box[c] / cell));
  // on: the triangle they shall meet. A plate with a name cut out of it is all long slivers, and the box round each holds the whole drawing
  return (x0, y0, x1, y1, on) => {
    const out = [], left = max(wide[0], floor(x0 / cell)), right = min(wide[2], floor(x1 / cell)), top = min(wide[3], floor(y1 / cell)); mark++;
    for (let y = max(wide[1], floor(y0 / cell)); y <= top; y++)
      for (let x = left; x <= right; x++) {
      const here = cells.get(x * 4096 + y); if (!here || beyond(x * cell, y * cell, (x + 1) * cell, (y + 1) * cell, on)) continue;
      for (const one of here) {
      if (one.mark === mark || one.box[0] > x1 || one.box[1] > y1 || one.box[2] < x0 || one.box[3] < y0) continue;
      one.mark = mark; if (!beyond(...one.box, on)) out.push(one);
    } }
    return out.sort((a, b) => a.n - b.n);
  };
}

// What two triangles share, both anticlockwise. Corners carry the paint's density along
function shared(q, [a, b, c]) {
  let poly = q;
  for (const [p, r] of [[a, b], [b, c], [c, a]]) {
    const ex = r[0] - p[0], ey = r[1] - p[1], next = [], side = poly.map(([x, y]) => ex * (y - p[1]) - ey * (x - p[0]));
    for (let k = 0; k < poly.length; k++) {
      const j = (k + 1) % poly.length, s = side[k], t = side[j]; if (s >= 0) next.push(poly[k]);
      if ((s > 0 && t < 0) || (s < 0 && t > 0)) {
        const f = s / (s - t), u = poly[k], v = poly[j];
        next.push([u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f]);
      }
    }
    if (next.length < 3) return null; poly = next;
  }
  return poly;
}

export function layArt(skin, place, art, { skipFresh = true } = {}) {
  const flat = flatOf(place), half = [art.w / 2 + 1, art.h / 2 + 1], reach = max(3, min(max(art.w, art.h) * 0.3, 60 * max(1, place.scale ?? 1))),
    pick = gridOf(art, place.flip ?? (place.mirrored && art.mirrors));
  const out = { p: [], n: [], st: [], layer: [], alpha: [], tri: [], bary: [] }, far = place.roll ? place.roll.R + reach : 0;
  const c = place.roll ? add(place.roll.at, place.roll.axis, dot(sub(place.at, place.roll.at), place.roll.axis)) : place.at,
    size = place.roll ? hypot(far, max(...half)) + 1 : hypot(...half, reach);
  for (const t of skin.touching(c.map((x) => x - size), c.map((x) => x + size))) {
    if (skipFresh && skin.fresh?.[t]) continue;
    const pts = skin.points(t), n = skin.normal(t), mid = pts.reduce((s, p) => add(s, p, 1 / 3), [0, 0, 0]);
    if (dot(n, flat.way(mid)) < 0.25) continue;
    const uv = unwound(pts.map(flat.to), flat); if (uv.every((q) => abs(q[2]) > reach)) continue;
    const xs = uv.map((q) => q[0]), ys = uv.map((q) => q[1]), box = [min(...xs), min(...ys), max(...xs), max(...ys)];
    if (box[0] > half[0] || box[2] < -half[0] || box[1] > half[1] || box[3] < -half[1]) continue;
    const area = (uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[1][1] - uv[0][1]) * (uv[2][0] - uv[0][0]);
    if (area < 1e-6) continue;
    const corners = skin.corners(t);
    for (const one of pick(max(box[0], -half[0]), max(box[1], -half[1]), min(box[2], half[0]), min(box[3], half[1]), uv)) {
      const poly = shared(one.q, uv); if (!poly) continue;
      const put = ([x, y, a]) => {
        const f = ((uv[1][0] - x) * (uv[2][1] - y) - (uv[1][1] - y) * (uv[2][0] - x)) / area,
          g = ((uv[2][0] - x) * (uv[0][1] - y) - (uv[2][1] - y) * (uv[0][0] - x)) / area, w = [f, g, 1 - f - g];
        const mixed = (list) => [0, 1, 2].map((j) => list[0][j] * w[0] + list[1][j] * w[1] + list[2][j] * w[2]);
        out.p.push(...mixed(pts));
        out.n.push(...unit(mixed(corners)));
        out.st.push(x, y);
        out.layer.push(one.n);
        out.alpha.push(a);
        out.tri.push(t);
        out.bary.push(f, g);
      };
      for (let k = 1; k + 1 < poly.length; k++) { put(poly[0]); put(poly[k]); put(poly[k + 1]); }
    }
  }
  return {
    count: out.layer.length, p: Float32Array.from(out.p), n: Float32Array.from(out.n), st: Float32Array.from(out.st),
    layer: Uint8Array.from(out.layer), alpha: Float32Array.from(out.alpha), tri: Uint32Array.from(out.tri),
    bary: Float32Array.from(out.bary)
  };
}

// A triangle that lies across the seam at the back of the drum comes out as one piece
function unwound(uv, { turn, sx, sy }) {
  if (!turn) return uv;
  const s = uv.map(([u, v]) => u * sx + v * sy);
  return uv.map((q, k) => {
    const d = Math.round((s[0] - s[k]) / turn) * turn;
    return d ? [q[0] + d * sx, q[1] + d * sy, q[2]] : q;
  });
}

export function follow(print, skin) {
  const { tri, bary, p, n, count } = print;
  for (let k = 0; k < count; k++) {
    const t = tri[k]; if (t >= skin.count) return false;
    const f = bary[k * 2], g = bary[k * 2 + 1], e = 1 - f - g, i = [0, 1, 2].map((c) => skin.i[t * 3 + c] * 3);
    for (let j = 0; j < 3; j++) {
      p[k * 3 + j] = skin.v[i[0] + j] * f + skin.v[i[1] + j] * g + skin.v[i[2] + j] * e;
      n[k * 3 + j] = skin.normals[t * 3 + j];
    }
  }
  return true;
}

/** The ground under a soft thing: a grid of rays, evened out between them. Where there is nothing it goes straight on */
export function fieldOf(place, skin, w, h, { step = max(3, max(w, h) / 24), limp = 1 } = {}) {
  const flat = flatOf(place), nx = max(2, min(40, ceil(w / step))), ny = max(2, min(40, ceil(h / step))), P = [], N = [],
    reach = max(8, max(w, h) * 0.5) * limp;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = w * (i / nx - 0.5), v = h * (j / ny - 0.5), base = flat.back(u, v), way = flat.way(base),
      hit = skin.ray(add(base, way, reach), way.map((x) => -x), reach * 2);
    P.push(hit ? hit.p : base); N.push(hit && dot(hit.n, way) > 0.3 ? unit(add(hit.n, way, 0.6)) : way);
  }
  return (x, y) => {
    const a = max(0, min(nx - 1e-6, (x / w + 0.5) * nx)), b = max(0, min(ny - 1e-6, (y / h + 0.5) * ny)), i = floor(a),
      j = floor(b), s = a - i, t = b - j, k = j * (nx + 1) + i;
    const mix4 = (L) => [0, 1, 2].map(
      (c) => (L[k][c] * (1 - s) + L[k + 1][c] * s) * (1 - t) + (L[k + nx + 1][c] * (1 - s) + L[k + nx + 2][c] * s) * t
    ),
      p = mix4(P), n = unit(mix4(N));
    // past its edge a soft thing goes on the way it was going
    const over = [x - max(-w / 2, min(w / 2, x)), y - max(-h / 2, min(h / 2, y))];
    return { p: over[0] || over[1] ? add(add(p, flat.x, over[0]), flat.y, over[1]) : p, n };
  };
}
