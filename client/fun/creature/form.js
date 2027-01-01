// Forms that the kit does not have and animals cannot do without: skins stretched over a grid, limbs with any section, bodies grown
// together from balls, short fur on them, and the small signs of how a thing was made: stitches, glue, cable ties, seams.
//
//   surface(k, nu, nv, at, stuff, { closed, flip, thick, uv })
//                 at(u, v) → [x, y, z], u and v from 0 to 1. Seen from where cross(du, dv) points
//   loft(k, path, ring, stuff, { n, each })                        ring(angle, t) → [x, y] round the path. y is `up`
//   sculpt(k, body, stuff, { box, cell, name })                    body(x, y, z) → distance, made with blob.js. stuff may be (p, n) → stuff
//   plush(k, body, { colour, deep, … })                            the same with short fur on it
//   stitches(k, path, stuff, { long, gap, normal })                glue(k, path, r)     tie(k, path, wide)     seam(k, path, r, stuff)
//
// A stuff may be a function wherever the colour changes over a surface. It has to stay one kind of stuff: only its colour runs.
import { add, clamp, cross, dot, hash, sub, unit } from '../maker.js';
import { curve } from './heads.js';

const { PI, abs, ceil, cos, floor, hypot, max, min, round, sin } = Math, TAU = 2 * PI;
export { curve };
/** On something level, so it stands up from there */
export const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/** A direction as the place itself has it, so that `turn` turns whatever stands there: on a lid y is ahead, on a wall it is up */
function placed(k, d) {
  if (typeof d !== 'string') return d;
  if (d[0] === '-') return placed(k, d.slice(1)).map((q) => -q);
  const lid = lies(k), { way } = k, side = dot(way.outside, way.right) < 0 ? -1 : 1;
  const own = {
    off: [0, 0, 1], right: [1, 0, 0], left: [-1, 0, 0],
    ...(
      lid ? {
        up: [0, 0, 1], down: [0, 0, -1], front: [0, 1, 0], back: [0, -1, 0], outside: [side, 0, 0], inside: [-side, 0, 0]
      } : { up: [0, 1, 0], down: [0, -1, 0] }
    )
  };
  return (lid || abs(way.up[1]) > 0.3 ? own[d] : null) ?? way[d];
}
/**
 * k.facing, and also for z and x together: that one looks only at the sign of x then, and draws nothing where z lies along the
 * y of the place (a hat on a wall).
 */
export function faced(k, { x, y, z, at = [0, 0, 0] }, draw) {
  const [X, Y, c] = [x, y, z].map((d) => d && placed(k, d));
  if (!c || !X || Y) return k.facing({ ...(X && { x: X }), ...(Y && { y: Y }), ...(c && { z: c }), at }, draw);
  const flat = add(X, c, -dot(X, c));
  if (hypot(...flat) < 0.1) return k.facing({ z: c, y: 'up', at }, draw);
  const a = unit(flat), b = cross(c, a);
  // the two sides of a robot are mirrored
  return k.within([...a, ...(b[1] < -0.05 ? b.map((q) => -q) : b), ...c, ...at], draw, 'z');
}
/** x to where the robot goes, or away from the wall it is on. y to its left, z up */
export const standing = (k, draw) => faced(k, lies(k) ? { z: 'up', x: 'front' } : { z: 'up', x: 'off' }, draw);
/** The face of a thing: x to the right of who looks at it, y up, z towards them. On a lid its top is to the front */
export function facing(k, draw) {
  if (!lies(k)) return faced(k, { z: 'off', y: 'up' }, draw);
  // a wedge that slopes down to the front is looked at from the front: what hangs, hangs downhill
  const wedge = k.way.front[2] > 0.12;
  return faced(k, { z: 'up', x: 'right' }, () => (wedge ? k.turned('z', 180, draw) : draw()));
}
/** Ears and the like: on a lid they stand and look ahead, on a wall they stand along it */
export const upright = (k, draw) => faced(k, lies(k) ? { y: 'up', z: 'front' } : { y: 'up', z: 'off' }, draw);
/** Drawn a hundred high and then made as large as it is wanted, so that a kit that thinks in mm gives it enough corners */
export const hundred = (k, size, draw) => k.scaled(size / 100, size / 100, size / 100, draw);
/** A direction of the robot ('back', 'outside', …) in the frame one is drawing in right now */
export function wayIn(k, name) {
  const w = k.way[name], { m } = k;
  return unit([0, 3, 6].map((c) => (m[c] * w[0] + m[c + 1] * w[1] + m[c + 2] * w[2])));
}
export const lerp = (a, b, t) => a.map((x, j) => x + (b[j] - x) * t);
export const ring = (n, draw) => Array.from({ length: n }, (_, i) => draw((TAU * i) / n, i));
export const list = (n, draw) => Array.from({ length: n }, (_, i) => draw(i, n > 1 ? i / (n - 1) : 0.5));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Uneven, but softly: −1..1 */
export const wobble = (x, y = 0) => (sin(x * 1.7 + y * 2.3) + sin(x * 2.9 - y * 1.3 + 1.1) + sin(x * 0.7 + y * 3.7 + 2.6)) / 3;

/** Hair: the lines in it run along whatever is drawn with it. pitch: mm from one hair to the next */
export const fibre = (colour, pitch = 0.4, stuff = 'hair') => ({ stuff, colour, pattern: 'tress', pitch });
/** One of a thousand: a little lighter or darker than its neighbours, always the same */
export const strandOf = (colour, i, by = 0.16) => shaded(colour, (hash(i * 3.7) - 0.55) * 2 * by);

const penOf = (stuff, ...at) => (typeof stuff === 'function' ? stuff(...at) : stuff);

export function surface(
  k, nu, nv, at, stuff, { closed = false, flip = false, thick = 0, uv = null, back = stuff, rim = stuff } = {}
) {
  const wide = nu + 1, P = [], N = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(at(closed && i === nu ? 0 : i / nu, j / nv));
  const id = (i, j) => j * wide + i, west = (i) => (closed ? (i + nu - 1) % nu : max(0, i - 1)),
    east = (i) => (closed ? (i + 1) % nu : min(nu, i + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const n = cross(sub(P[id(east(i), j)], P[id(west(i), j)]), sub(P[id(i, min(nv, j + 1))], P[id(i, max(0, j - 1))])),
      l = hypot(...n);
    N.push(l > 1e-9 ? n.map((x) => (flip ? -x : x) / l) : null);
  }
  // where a ring shrinks to a point its corners look the way the next ring does on the whole
  for (const [j, next] of [[0, 1], [nv, nv - 1]]) {
    const whole = unit(N.slice(id(0, next), id(nu, next) + 1).reduce((s, n) => (n ? add(s, n) : s), [0, 0, 0]));
    for (let i = 0; i <= nu; i++) N[id(i, j)] ??= whole;
  }
  const skin = (what, side, shift) => {
    k.start(penOf(what, 0, 0), P.length, nu * nv * 2);
    const first = k.pile.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = id(i, j), p = P[q], n = N[q] ?? [0, 0, 1];
      if (typeof what === 'function') k.now = k.pen(what(i / nu, j / nv));
      const [a, b] = uv ? uv(i / nu, j / nv) : [p[0] + p[2] * 0.7, p[1] + p[2] * 0.7],
        g = sub(P[id(i, min(nv, j + 1))], P[id(i, max(0, j - 1))]);
      k.corner(
        p[0] + n[0] * shift, p[1] + n[1] * shift, p[2] + n[2] * shift, n[0] * side, n[1] * side, n[2] * side, a, b, ...unit(g)
      );
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = first + id(i, j), b = a + wide;
      if ((side > 0) !== flip) { k.tri(a, a + 1, b); k.tri(a + 1, b + 1, b); } else { k.tri(a, b, a + 1); k.tri(a + 1, b, b + 1); }
    }
  };
  skin(stuff, 1, thick / 2);
  if (!thick) return;
  skin(back, -1, -thick / 2);
  const edge = (points, turned) => {
    k.start(penOf(rim, 0, 1), points.length * 2, points.length * 2);
    const first = k.pile.n;
    points.forEach(([q, inner], i) => {
      if (typeof rim === 'function') k.now = k.pen(rim(...points[i][2]));
      const out = unit(sub(P[q], P[inner])), n = N[q] ?? [0, 0, 1];
      for (const t of [-0.5, 0.5]) k.corner(...add(P[q], n, t * thick), ...out, i, t, ...n, 0.4);
    });
    for (let i = 0; i + 1 < points.length; i++) {
      const a = first + i * 2;
      if (turned !== flip) {
        k.tri(a, a + 1, a + 2);
        k.tri(a + 1, a + 3, a + 2);
      } else { k.tri(a, a + 2, a + 1); k.tri(a + 1, a + 2, a + 3); }
    }
  };
  if (!k.near && thick < 1.5) return;
  const along = Array.from({ length: wide }, (_, i) => i), up = Array.from({ length: nv + 1 }, (_, j) => j),
    alive = (list_) => list_.some(([q]) => hypot(...sub(P[q], P[list_[0][0]])) > 1e-6);
  for (const [side, turned] of [
    [along.map((i) => [id(i, 0), id(i, 1), [i / nu, 0]]), false], [along.map((i) => [id(i, nv), id(i, nv - 1), [i / nu, 1]]), true],
    ...(
      closed ? [] : [
        [up.map((j) => [id(0, j), id(1, j), [0, j / nv]]), true], [up.map((j) => [id(nu, j), id(nu - 1, j), [1, j / nv]]), false]
      ]
    )
  ]) if (alive(side)) edge(side, turned);
}

/** Frames along a line that do not twist: [{ p, t, x, y, s }]. y starts at `up` */
export function frames(path, up = null) {
  const n = path.length;
  let y = up, s = 0;
  return path.map((p, i) => {
    const t = unit(sub(path[min(n - 1, i + 1)], path[max(0, i - 1)]));
    y ??= abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    y = unit(add(y, t, -dot(y, t)));
    if (i) s += hypot(...sub(p, path[i - 1]));
    return { p, t, y, x: cross(y, t), s };
  });
}
/** A limb: ring(angle, t, s) → [x, y] in the frame at t. Ends are closed by themselves where the ring is small, else with `caps` */
export function loft(k, path, ringAt, stuff, { n = k.fine(20, 10), up = null, caps = [true, true], thick = 0, uv = null } = {}) {
  const f = frames(path, up), m = path.length - 1, whole = f.at(-1).s, at = (u, v) => {
    const q = f[round(v * m)], [a, b] = ringAt(TAU * u, round(v * m) / m, q.s);
    return add(add(q.p, q.x, a), q.y, b);
  };
  const wide = max(...[0.1, 0.3, 0.5, 0.7].map((t) => hypot(...ringAt(0, t, t * whole)))) * TAU;
  surface(k, n, m, at, stuff, { closed: true, thick, uv: uv ?? ((u, v) => [u * wide, f[round(v * m)].s]) });
  for (const end of [0, 1]) {
    if (!caps[end] || thick) continue;
    const q = f[end * m], rim = list(n, (i) => at(i / n, end)), size = hypot(...sub(rim[0], q.p));
    if (size < 0.05) continue;
    k.start(penOf(stuff, 0, end), n + 1, n);
    if (typeof stuff === 'function') k.now = k.pen(stuff(0, end));
    const out = end ? q.t : q.t.map((x) => -x), first = k.corner(...q.p, ...out, 0, 0, ...q.x);
    for (const p of rim) k.corner(...p, ...out, p[0], p[1], ...q.x);
    for (let i = 0; i < n; i++) if (end) k.tri(first, first + 1 + i, first + 1 + ((i + 1) % n));
    else k.tri(first, first + 1 + ((i + 1) % n), first + 1 + i);
  }
  return f;
}

// ---- bodies that grew together: a net over the zero of a distance (surface nets), pulled onto it exactly

const cast = new Map();
/** box: [[x, y, z], [x, y, z]] round all of it. cell: how fine, mm. name: the same name gives the same body again, without the work */
export function netOf(body, { box: [lo, hi], cell, name }) {
  if (name && cast.has(name)) return cast.get(name);
  const size = [0, 1, 2].map((j) => ceil((hi[j] - lo[j]) / cell) + 1), [nx, ny, nz] = size,
    d = new Float32Array(nx * ny * nz).fill(1),
    at = (i, j, l) => (l * ny + j) * nx + i, B = 4, far = cell * B * 1.5;
  // blocks whose middle and corners are far from the skin are left out: the depth inside a flat egg is only a guess
  for (let l = 0; l < nz; l += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const m = body(lo[0] + (i + 1.5) * cell, lo[1] + (j + 1.5) * cell, lo[2] + (l + 1.5) * cell), side = m < 0 ? -1 : 1,
      skip = abs(m) > far && [0, 1, 2, 3, 4, 5, 6, 7].every(
        (q) => side * body(
          lo[0] + (i + (q & 1) * B) * cell, lo[1] + (j + ((q >> 1) & 1) * B) * cell, lo[2] + (l + (q >> 2) * B) * cell
        ) > cell
      );
    for (let c = l; c < min(nz, l + B); c++) for (let b = j; b < min(ny, j + B); b++) for (let a = i; a < min(nx, i + B); a++)
      d[at(a, b, c)] = skip ? m : body(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
  }
  const corner = new Map(), p = [], n = [], quads = [], e = cell * 0.12, slope = (x, y, z) => {
    const a = body(x + e, y - e, z - e), b = body(x - e, y - e, z + e), c = body(x - e, y + e, z - e),
      f = body(x + e, y + e, z + e);
    return [(a - b - c + f) / (4 * e), (-a - b + c + f) / (4 * e), (-a + b - c + f) / (4 * e)];
  };
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let l = 0; l + 1 < nz; l++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => d[at(i + (q & 1), j + ((q >> 1) & 1), l + (q >> 2))]);
    let inside = 0;
    for (const x of v) if (x < 0) inside++;
    if (!inside || inside === 8) continue;
    let s = [0, 0, 0], count = 0;
    for (const [a, b] of EDGES) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      s = s.map((x, q) => x + ((a >> q) & 1) * (1 - t) + ((b >> q) & 1) * t);
      count++;
    }
    let q = [lo[0] + (i + s[0] / count) * cell, lo[1] + (j + s[1] / count) * cell, lo[2] + (l + s[2] / count) * cell], g;
    for (let pass = 0; pass < 2; pass++) {
      g = slope(...q);
      const w = body(...q) / (dot(g, g) || 1), step = clamp(w, -cell * 0.6, cell * 0.6);
      q = add(q, g, -step);
    }
    corner.set(at(i, j, l), p.length);
    p.push(q);
    n.push(unit(slope(...q)));
  }
  for (const [key] of corner) {
    const i = key % nx, j = floor(key / nx) % ny, l = floor(key / (nx * ny)), here = d[key] < 0;
    for (const [axis, u, v] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
      const c = [i, j, l], next = [...c];
      next[axis]++;
      if (c[u] === 0 || c[v] === 0 || d[at(...next)] < 0 === here) continue;
      const cellAt = (a, b) => { const q = [...c]; q[u] -= a; q[v] -= b; return corner.get(at(...q)); },
        q = [cellAt(1, 1), cellAt(0, 1), cellAt(0, 0), cellAt(1, 0)];
      if (q.some((x) => x === undefined)) continue;
      quads.push(here ? q : [q[0], q[3], q[2], q[1]]);
    }
  }
  const made = { p, n, quads };
  if (name) cast.set(name, made);
  return made;
}

/** paint: stuff, or (p, n) → stuff. A pattern is laid on from the side each patch faces, so hairs and stitches keep their size */
export function drawNet(k, net, stuff, { push = 0, lay = [0, 0, 0], limp = 0 } = {}) {
  const { p, n, quads } = net, boxed = !!k.pen(penOf(stuff, p[0] ?? [0, 0, 0], n[0] ?? [0, 0, 1])).pattern, seen = new Map();
  k.start(penOf(stuff, p[0], n[0]), quads.length * (boxed ? 4 : 1) + p.length, quads.length * 2);
  const put = (q, side) => {
    const key = q * 3 + side;
    if (!seen.has(key)) {
      if (typeof stuff === 'function') k.now = k.pen(stuff(p[q], n[q]));
      const [x, y, z] = p[q], m = n[q], uv = side === 0 ? [y, z] : side === 1 ? [x, z] : [x, y];
      seen.set(key, k.corner(x + m[0] * push + lay[0], y + m[1] * push + lay[1], z + m[2] * push + lay[2], ...m, ...uv, 0, 0, 0));
      if (limp) k.pile.tint[(k.pile.n - 1) * 4 + 3] = limp;
    }
    return seen.get(key);
  };
  for (const q of quads) {
    let side = 0;
    if (boxed) {
      const m = q.reduce((s, c) => add(s, n[c]), [0, 0, 0]).map(abs);
      side = m[0] > m[1] && m[0] > m[2] ? 0 : m[1] > m[2] ? 1 : 2;
    }
    const [a, b, c, d] = q.map((x) => put(x, side)), long = (s, t) => hypot(...sub(p[q[s]], p[q[t]]));
    if (long(0, 2) <= long(1, 3)) { k.tri(a, b, c); k.tri(a, c, d); } else { k.tri(a, b, d); k.tri(b, c, d); }
  }
}
export const sculpt = (k, body, stuff, { box, cell, name }) => drawNet(
  k, netOf(body, { box, cell: k.near ? cell : cell * 1.9, name: name && `${name}|${k.level}` }), stuff
);

/** Short fur: the body, and thin layers over it that keep what is left of the hairs. deep: mm. tint(p) → colour, or colour */
export function plush(
  k, body, { colour, deep = 2.4, hair = 0.62, layers = k.fine(6, 3), box, cell, name, lay = [0, 0, -0.35], tip = 0.16 }
) {
  const net = netOf(body, { box, cell: k.near ? cell : cell * 1.9, name: name && `${name}|${k.level}` }),
    of = typeof colour === 'function' ? colour : () => colour, dark = (p) => shaded(of(p), -0.34);
  drawNet(k, net, (p) => ({ stuff: 'pile', colour: dark(p) }));
  for (let l = 1; l <= layers; l++) {
    const t = l / layers;
    drawNet(k, net, (p) => ({
      stuff: 'pile', colour: shaded(of(p), -0.2 + (0.2 + tip) * t), pattern: 'fur', pitch: hair, edge: max(0.03, t * 0.94)
    }), {
      push: deep * t, lay: lay.map((x) => x * deep * t * t)
    });
  }
}
/** Where a mould came apart: a fine ridge wherever the body crosses y = 0 */
export function mouldLine(k, net, r, stuff) {
  if (!k.near) return;
  const { p, n, quads } = net;
  for (const q of quads) {
    const cuts = [];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4];
      if (p[a][1] < 0 === p[b][1] < 0) continue;
      const t = p[a][1] / (p[a][1] - p[b][1]);
      cuts.push([lerp(p[a], p[b], t), unit(lerp(n[a], n[b], t))]);
    }
    if (cuts.length !== 2) continue;
    k.start(stuff, 6, 4);
    const first = k.pile.n;
    for (const [at, m] of cuts)
      for (const [y, up] of [[-r, 0], [0, r * 0.9], [r, 0]])
        k.corner(...add(add(at, m, up), [0, y, 0]), ...unit(add(m, [0, y / r, 0])), 0, 0, 0, 0, 0);
    // both ways round, because nobody knows which end came first
    const way = dot(cross(sub(cuts[1][0], cuts[0][0]), [0, 1, 0]), cuts[0][1]) > 0;
    for (const j of [0, 1]) {
      const [a, b, c, d] = [first + j, first + j + 3, first + j + 4, first + j + 1];
      if (way) { k.tri(a, b, c); k.tri(a, c, d); } else { k.tri(a, c, b); k.tri(a, d, c); }
    }
  }
}
/** From outside along a line onto a body: the first place it is touched */
export function touch(body, from, to) {
  const way = unit(sub(to, from)), far = hypot(...sub(to, from));
  let t = 0;
  for (let i = 0; i < 60 && t < far; i++) { const d = body(...add(from, way, t)); if (d < 0.02) break; t += max(0.02, d * 0.8); }
  const at = add(from, way, t), e = 0.3, n = unit([0, 1, 2].map((j) => {
    const s = [0, 0, 0];
    s[j] = e;
    return body(...add(at, s)) - body(...sub(at, s));
  }));
  return { at, n };
}
const tone = new Map();
/** Lighter (up to 1) or darker (down to −1) */
export function shaded(colour, by) {
  const step = round(by * 24), key = `${colour}|${step}`;
  if (!tone.has(key)) {
    const c = [1, 3, 5].map((q) => parseInt(colour.slice(q, q + 2), 16)), t = min(1, abs(step) / 24), to = step > 0 ? 255 : 0;
    tone.set(key, `#${c.map((x) => round(x + (to - x) * t).toString(16).padStart(2, '0')).join('')}`);
  }
  return tone.get(key);
}

// ---- how it was made

/** One stitch: a grain of thread, eight faces */
export function thread(k, a, b, n, r, stuff) {
  const t = unit(sub(b, a)), x = unit(cross(n, t)), m = add(lerp(a, b, 0.5), n, r * 0.7);
  k.start(stuff, 6, 8);
  const first = k.corner(...a, ...unit(add(n, t, -1)), 0, 0, ...t);
  k.corner(...b, ...unit(add(n, t)), 0, 1, ...t);
  k.corner(...add(m, x, r), ...unit(add(x, n, 0.3)), 1, 0, ...t);
  k.corner(...add(m, n, r * 0.8), ...n, 0, 0, ...t);
  k.corner(...add(m, x, -r), ...unit(add(x.map((q) => -q), n, 0.3)), -1, 0, ...t);
  const [A, B, C, D, E] = [0, 1, 2, 3, 4].map((q) => first + q);
  k.tri(A, C, D); k.tri(C, B, D); k.tri(A, D, E); k.tri(D, B, E);
}
/** normal: one for all, or (point, t) → normal */
export function stitches(k, path, stuff, { long = 2.6, gap = 1.5, r = 0.3, normal = [0, 0, 1], slant = 0 } = {}) {
  if (!k.near) return;
  const f = frames(path), whole = f.at(-1).s, n = max(1, floor(whole / (long + gap)));
  let j = 0;
  const at = (s) => {
    while (j + 2 < f.length && f[j + 1].s < s) j++;
    const t = clamp((s - f[j].s) / (f[j + 1].s - f[j].s || 1));
    return { p: lerp(f[j].p, f[j + 1].p, t), t: f[j].t };
  };
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) * whole) / n, a = at(s - long / 2), b = at(s + long / 2),
      m = typeof normal === 'function' ? normal(a.p, s / whole) : normal,
      side = cross(m, a.t);
    thread(k, add(a.p, side, slant * long), add(b.p, side, -slant * long), m, r, stuff);
  }
}
/** What squeezed out from under the foot when it was pressed on */
export function glue(k, path, r = 1.1, { seed = 1, colour = '#e8e4d2' } = {}) {
  if (!k.near) return;
  const n = path.length;
  k.sweep(path.map((p, i) => add(p, [wobble(i * 1.3, seed) * r * 0.5, wobble(i * 1.1, seed + 3) * r * 0.5, 0])),
    ring(6, (a) => [r * cos(a), r * 0.8 * sin(a)]), { stuff: 'uhmw', colour, gloss: 0.5 },
    {
      closed: true, step: 99, size: (t) => 0.62 + 0.55 * abs(wobble(t * n * 0.9, seed)) + 0.35
        * hash(floor(t * 9) + seed), crease: 80
    });
}
/** A cable tie round something: a band along the path, its head at the start, its end cut off with pliers */
export function tie(k, path, wide = 2.6, { colour = '#17181b', out = [0, 0, 1], long = 7 } = {}) {
  const band = { stuff: 'nylon', colour };
  k.sweep(path, [[-wide / 2, -0.4], [wide / 2, -0.4], [wide / 2, 0.4], [-wide / 2, 0.4]], band, { up: out, step: 3, corner: 0.15 });
  const f = frames(path, out)[0];
  k.within([...f.x, ...f.y, ...f.t, ...f.p], () => {
    k.block([-wide * 0.85, -0.6, -wide * 0.7], [wide * 0.85, wide * 0.95, wide * 0.7], band, { bevel: 0.35 });
    if (k.near)
      k.sweep(
        [[0, wide * 0.4, wide * 0.6], [0, wide * 0.7, long * 0.6], [0, wide * 1.3, long]],
        [[-wide / 2, -0.35], [wide / 2, -0.35], [wide / 2, 0.35], [-wide / 2, 0.35]], band, { step: 3 }
      );
  }, 'z');
}
/** A raised line: where two halves of a mould met, or two pieces of cloth were turned in */
export const seam = (k, path, r, stuff) => { if (k.near) k.pipe(path, r, stuff, { sides: 5, step: 4 }); };
/** A small crosshead screw with its washer, head at z = 0 upwards */
export function screw(k, r = 2, stuff = 'steel') {
  k.lathe([[0, 0], [r * 1.7, 0], [r * 1.7, r * 0.25], [0, r * 0.25]], stuff, { bevel: 0.1 });
  k.lathe([[0, r * 0.25], [r, r * 0.25], [r * 0.95, r * 0.6], [r * 0.55, r * 0.9], [0, r * 0.95]], stuff, { crease: 50 });
  if (k.near)
    for (const a of [0, 90])
      k.turned('z', a, () => k.block([-r * 0.55, -r * 0.09, r * 0.8], [r * 0.55, r * 0.09, r * 1.0], 'dark', { bevel: 0 }));
}
