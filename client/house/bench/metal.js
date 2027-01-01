// Where hands and tools find the metal: the straight edges of a part, the flat places on top of the robot, the way along a side. All of
// it is read from the very meshes the robot is made of, so what is measured, filed or held is really there. An act that finds nothing
// here is left out: nobody works in the air.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { floats, ints, text } from '../../bytes.js';
import { FILE } from '../../crew/acts.js';
import { bladeIn } from '../../crew/worker.js';
import { MAT } from './floor.js';

const M = 0.001, CELL = 4, LEVEL = 0.9;               // mm between two heights of the relief; how level a place for a palm has to be
const SHARP = 0.6, SHORT = 9, MANY = 160;             // an edge: the cosine between its two sides, its least length (mm), and how many are kept of a part
const meshes = new WeakMap(), edges = new WeakMap(), one = new Vector3(), two = new Vector3(), turn = new Quaternion(), m = new Matrix4();

// mesh { v, i } of the server → { v, i } as numbers, mm in the frame of the robot
function read(mesh) {
  if (!meshes.has(mesh)) meshes.set(mesh, { v: floats(mesh.v), i: ints(mesh.i) });
  return meshes.get(mesh);
}
export const cornersOf = (mesh) => (mesh ? read(mesh).v : null);

// The long straight edges of a part: [{ a, b, out: [the two sides look there], long }], the longest first
export function edgesOf(mesh) {
  if (edges.has(mesh)) return edges.get(mesh);
  const { v, i } = read(mesh), ids = new Map(), sides = new Map();
  const corner = (k) => {
    const key = `${Math.round(v[k * 3] * 20)} ${Math.round(v[k * 3 + 1] * 20)} ${Math.round(v[k * 3 + 2] * 20)}`;
    if (!ids.has(key)) ids.set(key, k);
    return ids.get(key);
  };
  for (let t = 0; t + 2 < i.length; t += 3) {
    const [a, b, c] = [corner(i[t]), corner(i[t + 1]), corner(i[t + 2])], n = normal(v, a, b, c);
    if (!n) continue;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? p * 1e6 + q : q * 1e6 + p;
      if (sides.has(key)) sides.get(key).out.push(n); else sides.set(key, { a: p, b: q, out: [n] });
    }
  }
  const out = [];
  for (const { a, b, out: n } of sides.values()) {
    if (n.length !== 2 || n[0].dot(n[1]) > SHARP) continue;
    const p = new Vector3().fromArray(v, a * 3), q = new Vector3().fromArray(v, b * 3), long = p.distanceTo(q);
    if (long >= SHORT) out.push({ a: p, b: q, out: n, long });
  }
  out.sort((p, q) => q.long - p.long).splice(MANY);
  edges.set(mesh, out);
  return out;
}

function normal(v, a, b, c) {
  one.set(v[b * 3] - v[a * 3], v[b * 3 + 1] - v[a * 3 + 1], v[b * 3 + 2] - v[a * 3 + 2]);
  two.set(v[c * 3] - v[a * 3], v[c * 3 + 1] - v[a * 3 + 1], v[c * 3 + 2] - v[a * 3 + 2]);
  const n = new Vector3().crossVectors(one, two), l = n.length();
  return l > 1e-9 ? n.divideScalar(l) : null;
}

export class Metal {
  constructor(bench) { Object.assign(this, { bench, version: -1, high: null }); }

  // ---- edges, in the room (m)

  // The straight edges of one part that a hand can come to from above: { a, b, out: away from the metal, side: away from it, level, long, rec }.
  // free(edge): is there room for a tool?
  edges(rec, { least = 0.012, free = null } = {}) {
    const mesh = rec?.of?.mesh, node = rec?.node;
    if (!mesh || !node?.parent) return [];
    node.updateWorldMatrix(true, false);
    m.copy(node.matrixWorld);
    turn.setFromRotationMatrix(m);
    const out = [], place = (p) => p.clone().multiplyScalar(M).sub(rec.piece.mid).applyMatrix4(m);
    for (const e of edgesOf(mesh)) {
      if (e.long * M < least) break;
      const [n, k] = e.out.map((x) => x.clone().applyQuaternion(turn)).sort((p, q) => q.z - p.z);
      if (n.z < 0.6) continue;                                                       // no side of it looks up
      const edge = { a: place(e.a), b: place(e.b), out: n, side: k, long: e.long * M, rec };
      if (!free || free(edge)) out.push(edge);
    }
    return out;
  }

  // Can a file lie on it, whichever way it is turned, without going through a wall beside it? The edge of a plate that lies flat on the
  // mat is filed with the handle a little up
  roomToFile(e) {
    const { space } = this.bench, mid = e.a.clone().lerp(e.b, 0.5), z = e.out.clone().addScaledVector(e.side, 0.45).normalize(), y0 = e.b.clone().sub(e.a).normalize(), y = new Vector3();
    y0.addScaledVector(z, -y0.dot(z)).normalize();
    return Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12).some((turn) => y.copy(y0).applyAxisAngle(z, turn).y < 0.5 && mid.z + y.z * 0.2 > MAT + 0.012 && mid.z + y.z * -0.1 > MAT - 0.012 && bladeIn(space, mid, z, y, FILE) < 0.1);
  }

  // The best edge of a part that lies on the bench: long, and on the side where one sees it
  edge(rec, more) {
    const found = this.edges(rec, more), front = (e) => -e.side.y;                    // whoever watches stands at the front of the bench
    return best(found, (e) => Math.min(e.long, 0.16) * 6 + 0.35 * front(e) + e.side.z * -0.2);
  }

  // Edges of the robot nothing lies on or stands against
  robotEdges({ least = 0.02, low = 0 } = {}) {
    const { seen } = this.bench, found = [];
    if (!this.relief()) return found;
    for (const rec of seen.onRobot ?? []) {
      if (rec.of.sticker) continue;
      found.push(...this.edges(rec, { least, free: (e) => [0.2, 0.5, 0.8].every((k) => this.isTop(one.lerpVectors(e.a, e.b, k), e.side)) && e.a.z > low }));
    }
    return found;
  }

  // Is this point of an edge the uppermost metal there, with nothing beside it that a hand would run into?
  isTop(p, side) {
    const inward = two.set(-side.x, -side.y, 0);
    if (inward.lengthSq() > 1e-6) inward.normalize().multiplyScalar(0.006);
    const on = this.top(p.x + inward.x, p.y + inward.y), off = this.top(p.x - inward.x * 1.6, p.y - inward.y * 1.6);
    return on !== null && Math.abs(on - p.z) < 0.004 && (off === null || off < p.z + 0.002);
  }

  // ---- the robot from above

  // Heights of what lies uppermost, in cells of a few millimetres. Only while the robot stands: on its back nobody asks
  relief() {
    const { stage: { shown }, standing, seen } = this.bench;
    if (standing.over || standing.busy || !seen.onRobot?.length) return null;
    if (this.version === shown.version && this.high) return this.high;
    this.version = shown.version;
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], parts = seen.onRobot.map((rec) => read(rec.of.mesh));
    for (const { v } of parts) for (let k = 0; k < v.length; k += 3) for (const s of [0, 1]) { lo[s] = Math.min(lo[s], v[k + s]); hi[s] = Math.max(hi[s], v[k + s]); }
    const w = Math.ceil((hi[0] - lo[0]) / CELL) + 1, d = Math.ceil((hi[1] - lo[1]) / CELL) + 1, high = new Float32Array(w * d).fill(-Infinity);
    for (const part of parts) fill(part, high, lo, w, d);
    this.high = { lo, w, d, high };
    return this.high;
  }

  // The height of the uppermost metal at a place of the room, or null
  top(x, y) {
    const map = this.relief();
    if (!map) return null;
    const { root } = this.bench.standing, p = root.worldToLocal(new Vector3(x, y, root.position.z)).multiplyScalar(1 / M);
    const i = Math.round((p.x - map.lo[0]) / CELL), j = Math.round((p.y - map.lo[1]) / CELL);
    if (i < 0 || j < 0 || i >= map.w || j >= map.d) return null;
    const z = map.high[j * map.w + i];
    return z > -Infinity ? root.position.z + z * M : null;
  }

  // Level places on top of the robot where a palm finds room, in the room: [Vector3]. r: how far round it has to be level (m)
  flats({ r = 0.02, drop = 0.006 } = {}) {
    const map = this.relief(), out = [];
    if (!map) return out;
    const { root } = this.bench.standing, ring = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4) * r, Math.sin((k * Math.PI) / 4) * r]);
    for (let j = 1; j < map.d - 1; j += 3) for (let i = 1; i < map.w - 1; i += 3) {
      const z = map.high[j * map.w + i];
      if (z === -Infinity) continue;
      const p = root.localToWorld(new Vector3(map.lo[0] + i * CELL, map.lo[1] + j * CELL, z).multiplyScalar(M));
      const round = ring.map(([x, y]) => this.top(p.x + x, p.y + y)), level = round.filter((h) => h !== null && Math.abs(h - p.z) < drop).length / ring.length;
      if (level >= LEVEL * 0.8 && round.every((h) => h === null || h < p.z + drop)) out.push(p);
    }
    return out;
  }
}

const best = (list, worth) => list.reduce((top, x) => { const w = worth(x); return !top || w > top.w ? { x, w } : top; }, null)?.x ?? null;

// Writes the height of every triangle into the cells it covers
function fill({ v, i }, high, lo, w, d) {
  for (let t = 0; t + 2 < i.length; t += 3) {
    const [a, b, c] = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3];
    const ax = (v[a] - lo[0]) / CELL, ay = (v[a + 1] - lo[1]) / CELL, bx = (v[b] - lo[0]) / CELL, by = (v[b + 1] - lo[1]) / CELL, cx = (v[c] - lo[0]) / CELL, cy = (v[c + 1] - lo[1]) / CELL;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) continue;                                            // it stands upright
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(d - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, q = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, r = 1 - p - q;
      if (p < -1e-6 || q < -1e-6 || r < -1e-6) continue;
      const z = p * v[a + 2] + q * v[b + 2] + r * v[c + 2], k = y * w + x;
      if (z > high[k]) high[k] = z;
    }
  }
}

const ends = new WeakMap();
// How high up a hand finds metal at the side of a part: → (axis, sign, up, way) → m from its middle along that way, or undefined when the
// usual place will do. up: the axis it is lifted along, way: 1 or -1, which end of that is the upper one
export function sidesOf(mesh) {
  if (!mesh) return undefined;
  if (!ends.has(mesh)) ends.set(mesh, new Map());
  const known = ends.get(mesh);
  return (axis, sign, up, way) => {
    const key = `${axis} ${sign} ${up} ${way}`;
    if (!known.has(key)) {
      const { v } = read(mesh), lo = [0, 1, 2].map(() => Infinity), hi = [0, 1, 2].map(() => -Infinity);
      for (let k = 0; k < v.length; k += 3) for (const s of [0, 1, 2]) { lo[s] = Math.min(lo[s], v[k + s]); hi[s] = Math.max(hi[s], v[k + s]); }
      const end = sign > 0 ? hi[axis] : lo[axis], mid = (lo[up] + hi[up]) / 2, long = hi[up] - lo[up];
      let top = -Infinity, low = Infinity;
      for (let k = 0; k < v.length; k += 3) if (Math.abs(v[k + axis] - end) < 6) { const h = (v[k + up] - mid) * way; top = Math.max(top, h); low = Math.min(low, h); }
      known.set(key, long < 100 || top > 0.2 * long ? undefined : (top - Math.min(15, (top - low) / 2)) * M);
    }
    return known.get(key);
  };
}

// What a made part has more than one step before: the middle and the size of it, mm in the frame of the part, or null when nothing was joined on
export function addedTo(before, after) {
  const { v } = read(before), { v: now } = read(after), key = (list, k) => `${Math.round(list[k] * 5)} ${Math.round(list[k + 1] * 5)} ${Math.round(list[k + 2] * 5)}`, had = new Set();
  for (let k = 0; k < v.length; k += 3) had.add(key(v, k));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < now.length; k += 3) if (!had.has(key(now, k))) for (const s of [0, 1, 2]) { lo[s] = Math.min(lo[s], now[k + s]); hi[s] = Math.max(hi[s], now[k + s]); }
  const size = hi.map((x, s) => x - lo[s]);
  if (!(Math.max(...size) > 5)) return null;
  // the piece itself: every triangle in there that was not there before
  const { i } = read(after), inside = (k) => [0, 1, 2].every((s) => now[k * 3 + s] > lo[s] - 0.3 && now[k * 3 + s] < hi[s] + 0.3), corners = [];
  for (let t = 0; t + 2 < i.length; t += 3) {
    const row = [i[t], i[t + 1], i[t + 2]];
    if (row.every(inside) && row.some((k) => !had.has(key(now, k * 3)))) for (const k of row) corners.push(now[k * 3], now[k * 3 + 1], now[k * 3 + 2]);
  }
  const mesh = corners.length ? { v: text(new Float32Array(corners)), i: text(Uint32Array.from({ length: corners.length / 3 }, (_, k) => k)) } : null;
  const mid = lo.map((x, s) => x + size[s] / 2), hold = size.map((x) => Math.max(1.5, x));
  // a hoop is narrower half way up than at its feet: that is where the hands have it
  for (const s of [0, 1]) {
    let far = 0;
    for (let k = 0; k < corners.length; k += 3) if (Math.abs(corners[k + 2] - mid[2]) < size[2] * 0.12) far = Math.max(far, Math.abs(corners[k + s] - mid[s]));
    if (far > 20) hold[s] = Math.min(hold[s], 2 * far);
  }
  return { mid, size: size.map((x) => Math.max(1.5, x)), hold, mesh };
}

const outlines = new WeakMap();
// The outline of a flat part, seen on its large side: [[x, y]] in mm, or null when it has none
export function outlineOf(mesh) {
  if (outlines.has(mesh)) return outlines.get(mesh);
  const { v, i } = read(mesh), size = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (let t = k; t < v.length; t += 3) { lo = Math.min(lo, v[t]); hi = Math.max(hi, v[t]); } return hi - lo; });
  const thin = size.indexOf(Math.min(...size)), [x, y] = [0, 1, 2].filter((k) => k !== thin), key = (k) => `${Math.round(v[k * 3] * 10)} ${Math.round(v[k * 3 + 1] * 10)} ${Math.round(v[k * 3 + 2] * 10)}`;
  const next = new Map();                                                      // the border of the side that looks along the thin way: from corner to corner
  for (let t = 0; t + 2 < i.length; t += 3) {
    const n = normal(v, i[t], i[t + 1], i[t + 2]);
    if (!n || n.getComponent(thin) < 0.98) continue;
    const row = [i[t], i[t + 1], i[t + 2]];
    row.forEach((a, k) => { const b = row[(k + 1) % 3], p = key(a), q = key(b); if (next.get(q)?.has(p)) next.get(q).delete(p); else { if (!next.has(p)) next.set(p, new Map()); next.get(p).set(q, [v[a * 3 + x], v[a * 3 + y]]); } });
  }
  let best = null, wide = 0;
  for (const from of next.keys()) {
    const loop = [];
    for (let at = from; next.get(at)?.size && loop.length < 4000;) { const [to, p] = next.get(at).entries().next().value; next.get(at).delete(to); loop.push(p); at = to; if (at === from) break; }
    if (loop.length < 3) continue;
    const span = [0, 1].map((k) => Math.max(...loop.map((p) => p[k])) - Math.min(...loop.map((p) => p[k]))), area = span[0] * span[1];
    if (area > wide) [wide, best] = [area, loop];
  }
  const every = best ? Math.max(1, Math.ceil(best.length / 160)) : 1;
  outlines.set(mesh, best?.filter((_, k) => k % every === 0) ?? null);
  return outlines.get(mesh);
}
