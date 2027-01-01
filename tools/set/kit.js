// Shapes for the set, made the way a model maker would: nothing has a sharp corner, nothing is quite straight.
//   box(w, d, h, r)            a block with rounded edges, centred
//   slab(outline, t, r)        a board cut out along an outline, edges eased. Lies flat, centred in z
//   turn(profile)              a turned piece round z, profile [[radius, z, corner?], …]
//   tube(points, r)            a bent rod or cable
//   round(points, r)           rounds the corners of an outline or profile
//   Stage                      collects the pieces: where they stand, what they are made of
// Metres, z up. Everything comes out as { position, normal, index } with shared corners where the surface is smooth.
import {
  CatmullRomCurve3, Euler, ExtrudeGeometry, LatheGeometry, Matrix3, Matrix4, Path, Quaternion, Shape, SphereGeometry,
  TubeGeometry, Vector2, Vector3
} from 'three';

const RAD = Math.PI / 180;

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------------------------------------ outlines

// Rounds the corners of a line. A point may bring its own radius: [x, y, r].
export function round(points, r = 0.01, { steps = 5, closed = true, cut = 0 } = {}) {
  const out = [], n = points.length;
  points.forEach((p, k) => {
    const own = p[2] ?? r;
    if ((!closed && (k === 0 || k === n - 1)) || own <= 0) return out.push([p[0], p[1]]);
    const a = points[(k + n - 1) % n], b = points[(k + 1) % n];
    const ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const angle = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb || 1))));
    if (angle > 3.1 || !la || !lb) return out.push([p[0], p[1]]);
    const back = Math.min(own / Math.tan(angle / 2), la * 0.499, lb * 0.499), radius = back * Math.tan(angle / 2);
    const from = [p[0] + (ax / la) * back, p[1] + (ay / la) * back], to = [p[0] + (bx / lb) * back, p[1] + (by / lb) * back];
    const mx = ax / la + bx / lb, my = ay / la + by / lb, ml = Math.hypot(mx, my) || 1, off = radius / Math.sin(angle / 2);
    const c = [p[0] + (mx / ml) * off, p[1] + (my / ml) * off];
    let t0 = Math.atan2(from[1] - c[1], from[0] - c[0]), t1 = Math.atan2(to[1] - c[1], to[0] - c[0]);
    if (t1 - t0 > Math.PI) t1 -= Math.PI * 2; if (t0 - t1 > Math.PI) t1 += Math.PI * 2;
    const count = Math.max(2, Math.ceil((Math.abs(t1 - t0) / (Math.PI / 2)) * steps));
    for (let i = 0; i <= count; i++) { const t = t0 + ((t1 - t0) * i) / count; out.push([c[0] + Math.cos(t) * radius, c[1] + Math.sin(t) * radius]); }
  });
  return cut ? divide(out, cut, closed) : out;
}

function divide(points, cut, closed) {                      // more points on long straight runs, so that they can be a little uneven
  const out = [];
  points.forEach((p, k) => {
    out.push(p);
    const q = points[k + 1] ?? (closed ? points[0] : null);
    if (!q) return;
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / cut);
    for (let i = 1; i < n; i++) out.push([p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]);
  });
  return out;
}

export const rect = (w, h, r = 0.02, opt) => round([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], r, opt);
export const circle = (r, n = 40, x = 0, y = 0) => Array.from({ length: n }, (_, k) => [x + r * Math.cos((k / n) * Math.PI * 2), y + r * Math.sin((k / n) * Math.PI * 2)]);
export const shift = (points, x, y) => points.map((p) => [p[0] + x, p[1] + y]);

// ------------------------------------------------------------------------------------------------ solids

export function box(w, d, h, r = 0.008, { seg = 2, cut = 0.3 } = {}) {
  const half = [w / 2, d / 2, h / 2], R = Math.min(Math.max(r, 2e-4), ...half.map((x) => x * 0.98)), line = half.map((s) => samples(s, R, seg, cut));
  const position = [], normal = [], index = [];
  for (let c = 0; c < 3; c++) for (const s of [-1, 1]) {
    const a = (c + 1) % 3, b = (c + 2) % 3, base = position.length / 3, A = line[a], B = line[b];
    for (const v of B) for (const u of A) {
      const q = [0, 0, 0], inner = [0, 0, 0];
      q[a] = u; q[b] = v; q[c] = s * half[c];
      for (let k = 0; k < 3; k++) inner[k] = Math.max(-(half[k] - R), Math.min(half[k] - R, q[k]));
      const dx = q[0] - inner[0], dy = q[1] - inner[1], dz = q[2] - inner[2], l = Math.hypot(dx, dy, dz);
      normal.push(dx / l, dy / l, dz / l);
      position.push(inner[0] + (dx / l) * R, inner[1] + (dy / l) * R, inner[2] + (dz / l) * R);
    }
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < A.length - 1; i++) {
      const p = base + j * A.length + i, q = p + 1, t = p + A.length, o = t + 1;
      if (s > 0) index.push(p, q, o, p, o, t); else index.push(p, o, q, p, t, o);
    }
  }
  return { position, normal, index };
}

function samples(half, r, seg, cut) {
  const flat = half - r, out = [], n = Math.max(1, Math.ceil((2 * flat) / cut));
  for (let k = seg; k > 0; k--) out.push(-flat - r * Math.tan((k / seg) * 45 * RAD));
  for (let k = 0; k <= n; k++) out.push(-flat + (2 * flat * k) / n);
  for (let k = 1; k <= seg; k++) out.push(flat + r * Math.tan((k / seg) * 45 * RAD));
  return out;
}

const vectors = (points) => points.map(([x, y]) => new Vector2(x, y));
export function slab(outline, t, r = 0.006, { seg = 2, holes = [], crease = 34 } = {}) {
  const shape = new Shape(vectors(outline)), R = Math.min(r, t * 0.49);
  for (const hole of holes) shape.holes.push(new Path(vectors(hole)));
  const g = new ExtrudeGeometry(shape, {
    depth: t - 2 * R, bevelEnabled: R > 0, bevelThickness: R, bevelSize: R, bevelOffset: -R, bevelSegments: seg,
    curveSegments: 1
  });
  return smooth(g.translate(0, 0, -(t - 2 * R) / 2), crease);
}

// A profile runs from the bottom up. One that starts on the axis at the top is turned round, unless one is meant to see it from inside.
export function turn(profile, { sides = 40, crease = 34, r = 0, steps = 3, inside = false } = {}) {
  if (!inside && profile[0][0] === 0 && (profile[0][1] > profile.at(-1)[1] || (profile.at(-1)[0] > 0 && profile.at(-1)[1] - profile[0][1] < 0.005))) profile = [...profile].reverse();
  const line = r || profile.some((p) => p[2]) ? round(profile, r, { closed: false, steps }) : profile;
  return smooth(new LatheGeometry(line.map(([x, z]) => new Vector2(Math.max(0, x), z)), sides).rotateX(Math.PI / 2), crease);
}

export const rod = (r, h, ease = 0.004, sides = 28) => turn([[0, -h / 2], [r, -h / 2, ease], [r, h / 2, ease], [0, h / 2]], { sides });
export const ball = (r, sides = 28) => smooth(new SphereGeometry(r, sides, Math.round(sides * 0.6)).rotateX(Math.PI / 2), 80);

export function tube(points, r, { sides = 12, closed = false, step = 0.02, tension = 0.5, caps = true } = {}) {
  const curve = new CatmullRomCurve3(
    points.map((p) => new Vector3(...p)), closed, 'catmullrom', tension
  ), n = Math.max(6, Math.ceil(curve.getLength() / step));
  const list = [smooth(new TubeGeometry(curve, n, r, sides, closed), 60)];
  if (caps && !closed) for (const k of [0, 1]) list.push(moved(ball(r * 0.999, sides), new Matrix4().setPosition(curve.getPointAt(k))));
  return joined(list);
}

export function coil(R, r, height, turns, { sides = 9, per = 26 } = {}) {
  const points = Array.from({ length: Math.ceil(turns * per) + 1 }, (_, k) => {
    const t = k / per; return [R * Math.cos(t * Math.PI * 2), R * Math.sin(t * Math.PI * 2), -height / 2 + (height * t) / turns];
  });
  return tube(points, r, { sides, step: (2 * Math.PI * R) / per });
}

export function joined(list) {
  const position = [], normal = [], index = [];
  for (const g of list) {
    const base = position.length / 3; for (const x of g.position) position.push(x);
    for (const x of g.normal) normal.push(x);
    for (const x of g.index) index.push(x + base);
  }
  return { position, normal, index };
}

const _v = new Vector3(), _n = new Matrix3();
export function moved({ position, normal, index }, matrix) {
  const p = new Array(position.length), n = new Array(normal.length), flip = matrix.determinant() < 0;
  _n.getNormalMatrix(matrix);
  for (let k = 0; k < p.length; k += 3) {
    _v.set(position[k], position[k + 1], position[k + 2]).applyMatrix4(matrix); p[k] = _v.x; p[k + 1] = _v.y; p[k + 2] = _v.z;
    _v.set(normal[k], normal[k + 1], normal[k + 2]).applyMatrix3(_n).normalize(); n[k] = _v.x; n[k + 1] = _v.y; n[k + 2] = _v.z;
  }
  const i = [...index];
  if (flip) for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
  return { position: p, normal: n, index: i };
}

export function place({ at = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = {}) {
  const s = Array.isArray(scale) ? new Vector3(...scale) : new Vector3(scale, scale, scale);
  return new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(rot[0] * RAD, rot[1] * RAD, rot[2] * RAD, 'ZYX')), s);
}

// Normals that run smoothly over gentle bends and break at real corners. Throws away triangles without a surface.
export function smooth(geometry, degrees = 34) {
  const at = geometry.attributes.position.array, source = geometry.index ? geometry.index.array : null, count = (source ? source.length : at.length / 3) / 3;
  const id = weld(at), limit = Math.cos(degrees * RAD), faces = [], around = new Map();
  for (let t = 0; t < count; t++) {
    const c = [0, 1, 2].map((k) => (source ? source[t * 3 + k] : t * 3 + k)), [a, b, d] = c.map((k) => k * 3);
    if (id[c[0]] === id[c[1]] || id[c[1]] === id[c[2]] || id[c[2]] === id[c[0]]) continue;
    const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2], wx = at[d] - at[a], wy = at[d + 1] - at[a + 1], wz = at[d + 2] - at[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    const face = { c, n: [nx / l, ny / l, nz / l], area: l };
    faces.push(face);
    for (const k of c) { const list = around.get(id[k]); if (list) list.push(face); else around.set(id[k], [face]); }
  }
  const position = [], normal = [], index = [], known = new Map();
  for (const f of faces) for (const k of f.c) {
    let x = 0, y = 0, z = 0;
    for (const g of around.get(id[k])) if (g.n[0] * f.n[0] + g.n[1] * f.n[1] + g.n[2] * f.n[2] > limit) {
      x += g.n[0] * g.area; y += g.n[1] * g.area; z += g.n[2] * g.area;
    }
    const l = Math.hypot(x, y, z) || 1, key = `${id[k]},${Math.round((x / l) * 200)},${Math.round((y / l) * 200)},${Math.round((z / l) * 200)}`;
    let v = known.get(key);
    if (v === undefined) {
      v = position.length / 3; known.set(key, v); position.push(at[k * 3], at[k * 3 + 1], at[k * 3 + 2]); normal.push(x / l, y / l, z / l);
    }
    index.push(v);
  }
  return { position, normal, index };
}

export function weld(at, unit = 2e-5) {                      // which corners are the same place
  const known = new Map(), id = new Uint32Array(at.length / 3);
  for (let k = 0; k < id.length; k++) {
    const key = `${Math.round(at[k * 3] / unit)},${Math.round(at[k * 3 + 1] / unit)},${Math.round(at[k * 3 + 2] / unit)}`;
    if (!known.has(key)) known.set(key, k);
    id[k] = known.get(key);
  }
  return id;
}

// How far a surface bends outwards at every corner: 1 on a small eased edge, 0 on a flat or in a hollow. That is where paint wears.
export function convexity({ position: p, index }) {
  const id = weld(p), sum = new Float32Array(p.length / 3), area = new Float32Array(p.length / 3), edges = new Map();
  const face = (t) => {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx], l = Math.hypot(...n) || 1e-9;
    return { n: n.map((x) => x / l), area: l / 2, m: [0, 1, 2].map((k) => (p[a + k] + p[b + k] + p[c + k]) / 3) };
  };
  for (let t = 0; t < index.length; t += 3) {
    const f = face(t);
    for (let k = 0; k < 3; k++) {
      const a = id[index[t + k]], b = id[index[t + ((k + 1) % 3)]], key = a < b ? a * 4294967 + b : b * 4294967 + a, g = edges.get(key);
      area[a] += f.area / 3;
      if (!g) { edges.set(key, f); continue; }
      const dot = Math.max(-1, Math.min(1, f.n[0] * g.n[0] + f.n[1] * g.n[1] + f.n[2] * g.n[2])), out = (g.m[0] - f.m[0]) * f.n[0] + (g.m[1] - f.m[1]) * f.n[1] + (g.m[2] - f.m[2]) * f.n[2];
      const bend = Math.acos(dot) * Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) * (out < 0 ? 1 : -1);
      sum[a] += bend; sum[b] += bend;
    }
  }
  return Float32Array.from(id, (k) => Math.max(0, Math.min(1, (sum[k] / (4 * area[k] || 1) - 12) / 70)));
}

// ------------------------------------------------------------------------------------------------ the stage

const AXIS = { x: 0, y: 1, z: 2 };

export class Stage {
  constructor(seed = 7) {
    this.tag = 'room'; this.pieces = []; this.stack = [new Matrix4()]; globalThis.STACK = this.stack; this.rand = random(seed);
    this.marks = []; this.parts = [];                                         // places that the page needs to know: { name, at, … }
  }

  // Everything made inside stands on this place
  within(where, make) {
    this.stack.push(this.stack.at(-1).clone().multiply(place(where)));
    make();
    this.stack.pop();
  }

  mark(name, at, more = {}) { this.marks.push({ name, at: new Vector3(...at).applyMatrix4(this.stack.at(-1)).toArray(), ...more }); }

  // stuff: see STUFFS. grain: the axis brush or wood fibre runs along. thick: the axis through the layers of plywood.
  // bounce: the colour it throws back, if not its own. s.loose: it takes light but throws no baked shadow, so it can be taken away.
  // lux: light map texels per metre. ink: width of the drawn line in metres. wob: how uneven the hand was. glow: light it gives off.
  add(geometry, {
    stuff = 'paint', colour = '#ffffff', at, rot, scale, grain = 'x', thick = 'z', lux = 60, ink = 0, wob = 0.0012,
    wear = 0.5, glow = null, light = true, bounce = null
  } = {}) {
    const matrix = this.stack.at(-1).clone().multiply(place({ at, rot, scale })), made = moved(geometry, matrix), g = AXIS[grain];
    const t = AXIS[thick] === g ? (g + 1) % 3 : AXIS[thick], other = 3 - g - t, order = [g, other, t];
    const swap = (list) => {
      const out = new Float32Array(list.length);
      for (let k = 0; k < list.length; k += 3) for (let c = 0; c < 3; c++) out[k + c] = list[k + order[c]];
      return out;
    };
    const sx = Array.isArray(scale) ? scale : [scale ?? 1, scale ?? 1, scale ?? 1], local = swap(geometry.position.map((x, k) => x * sx[k % 3])), offset = [this.rand() * 40, this.rand() * 40];
    for (let k = 0; k < local.length; k += 3) { local[k] += offset[0]; local[k + 1] += offset[1]; }
    const piece = {
      tag: this.tag, loose: this.loose ?? false, bounce, stuff, colour, lux: lux * (this.dense ?? 1), ink, wear, glow, light,
      position: Float32Array.from(made.position), normal: Float32Array.from(made.normal), index: Uint32Array.from(made.index),
      local, localNormal: swap(geometry.normal), flat: Float32Array.from(geometry.position), flatNormal: Float32Array.from(geometry.normal), bend: convexity({ position: made.position, index: made.index }),
    };
    if (wob) uneven(piece.position, wob);
    this.pieces.push(piece);
    return piece;
  }
}

// Pushes corners about by smooth noise: a hand with a jigsaw, not a machine
function uneven(p, amount) {
  for (let k = 0; k < p.length; k += 3) {
    const x = p[k], y = p[k + 1], z = p[k + 2];
    for (let c = 0; c < 3; c++) p[k + c] += amount * (Math.sin(x * 9.1 + y * 5.3 + c * 2.1 + 1) * 0.6 + Math.sin(y * 12.7 - z * 8.3 + c * 4.4) * 0.6 + Math.sin(z * 15.1 + x * 13.7 + c * 1.3) * 0.4);
  }
}
