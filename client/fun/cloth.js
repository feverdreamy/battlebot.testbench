// Capes, flags, scarves, ribbons: a net of points held by some of them, blown by the wind of driving. A few hundred points a robot,
// no more.
// It hangs in the world and not on the robot, so it lags behind and wraps round when the robot turns.
//
//   new Cloth(spec, { make, relief })
//     spec   { nx, ny, at(u, v) → [x, y, z] mm at rest in the robot's frame, held: [[i, j], …], stuff, back,
//              heavy: 0..1, stiff, uv: mm across one turn of the pattern }
//            dye: (i, j) → [r, g, b], a colour for each mesh of the net, for flags
//            print: a figure with clean edges instead of dye, see print.js
//            soft: the colours of dye run into each other
//            wall: mm between its first held point and the wall it hangs on, which it does not go through
//            strips: every so many meshes across there is a gap: ribbons side by side in one draw call
//            fan: m/s, air of its own along the point `way`
//     .step(dt, matrixWorld, wind, gravity, floor)       .settle(matrix, seconds)       .tear(share)       .mesh
//   relief   what it lies on: (x, y) → height of the robot there, m, in the robot's frame (index.js), or null
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4, Mesh, Vector3 } from 'three';
import { cutPrint } from './print.js';

const v = new Vector3(), w = new Vector3(), was = new Vector3(), back = new Matrix4();
const { hypot, max, min, sqrt } = Math, S = 32767;

export class Cloth {
  constructor(spec, { material, relief = null, pens }) {
    const { nx, ny } = spec, n = (nx + 1) * (ny + 1);
    Object.assign(this, { spec, nx, ny, n, relief });
    this.rest = new Float32Array(n * 3);
    this.gone = new Uint8Array(n);
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) this.rest.set(spec.at(i / nx, j / ny).map((x) => x / 1000), (j * (nx + 1) + i) * 3);
    this.p = new Float32Array(this.rest);
    this.q = new Float32Array(this.rest);
    this.held = spec.held.map(([i, j]) => j * (nx + 1) + i);
    this.tied = new Uint8Array(n);
    for (const k of this.held) this.tied[k] = 1;
    this.home = null;
    // threads: neighbours, and every second one so that it does not fold like paper
    this.links = [];
    const link = (a, b, k) => this.links.push(
      [a, b, hypot(...[0, 1, 2].map((c) => this.rest[a * 3 + c] - this.rest[b * 3 + c])), k]
    ),
      id = (i, j) => j * (nx + 1) + i, stiff = spec.stiff ?? 0.25;
    // is there no cloth between these two columns?
    const { strips = 0 } = spec, gap = (i) => strips > 0 && (i + 1) % strips === 0;
    this.gap = gap;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      if (i < nx && !gap(i)) link(id(i, j), id(i + 1, j), 1);
      if (j < ny) link(id(i, j), id(i, j + 1), 1);
      if (i < nx && j < ny && !gap(i)) { link(id(i, j), id(i + 1, j + 1), 0.5); link(id(i + 1, j), id(i, j + 1), 0.5); }
      if (i + 2 <= nx && !gap(i) && !gap(i + 1)) link(id(i, j), id(i + 2, j), stiff);
      if (j + 2 <= ny) link(id(i, j), id(i, j + 2), stiff);
    }
    this.leash();
    this.mesh = new Mesh(this.sheet(pens), material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.draw();
  }

  // Two sides of the same net, each in its own stuff, a hair apart. With `dye` every mesh of the net has a colour of its own and so
  // four
  // corners of its own; without it neighbours share them. `from` says which point of the net each corner follows
  sheet([front, rear]) {
    const { nx, ny, spec } = this, g = new BufferGeometry(), from = [], dyes = [], idx = [];
    const cells = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      if (this.gap(i)) continue;
      cells.push([[a, a + 1, a + nx + 2, a + nx + 1], i, j]);
    }
    if (spec.print) {
      const { spots, above, idx: cut } = cutPrint(spec.print, nx, ny, this.gap);
      this.spots = spots;
      for (const [k, [x, y]] of spots.entries()) {
        from.push(Math.round(y) * (nx + 1) + Math.round(x));
        dyes.push(spec.print.colours[above[k]]);
      }
      idx.push(...cut);
    }
    else if (spec.dye) for (const [corners, i, j] of cells) {
      const o = from.length;
      from.push(...corners);
      const dye = spec.dye(i, j);
      if (spec.soft) dyes.push(dye, spec.dye(i + 1, j), spec.dye(i + 1, j + 1), spec.dye(i, j + 1));
      else dyes.push(dye, dye, dye, dye);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    else { for (let k = 0; k < this.n; k++) from.push(k); for (const [[a, b, c, d]] of cells) idx.push(a, b, c, a, c, d); }
    const n = from.length, size = [2 * n, 3], uv = new Float32Array(n * 4), kind = new Uint8Array(n * 8),
      tint = new Uint8Array(n * 8), grain = new Int8Array(n * 8);
    const wide = spec.size ?? [100, 100];
    this.from = Uint16Array.from(from);
    for (let s = 0; s < 2; s++) {
      const pen = s ? rear : front;
      for (let k = 0; k < n; k++) {
        const o = s * n + k, [x, y] = this.spots?.[k] ?? [from[k] % (nx + 1), Math.floor(from[k] / (nx + 1))], u = x / nx,
          t = y / ny;
        uv.set([u * wide[0] * pen.per, t * wide[1] * pen.per], o * 2);
        kind.set([pen.id, pen.pattern, 255, 0], o * 4);
        tint.set([...(dyes[k] ?? pen.tint), 0], o * 4);
        grain.set([127, 0, 0, 0], o * 4);
      }
    }
    for (let k = 0, all = idx.length; k < all; k += 3) idx.push(n + idx[k], n + idx[k + 2], n + idx[k + 1]);
    for (
      const [name, array, item, norm] of [
        ['position', new Float32Array(size[0] * 3), 3, false], ['normal', new Int16Array(size[0] * 4), 4, true],
        ['aUv', uv, 2, false], ['aGrain', grain, 4, true], ['aKind', kind, 4, false], ['aTint', tint, 4, true]
      ]
    ) {
      const a = new BufferAttribute(array, item, norm);
      if (name === 'position' || name === 'normal') a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    g.setIndex(idx); return g;
  }

  /** matrix: from the robot's frame to the world. wind: how the air moves there, m/s */
  step(dt, matrix, { wind = v.set(0, 0, 0), gravity = -9.81, floor = -Infinity } = {}) {
    if (this.dropped) matrix = this.home ?? matrix;
    const steps = max(1, min(4, Math.round(dt / 0.0085))), h = min(dt, 0.034) / steps, { p, q, n, spec } = this,
      wx = wind.x, wy = wind.y, wz = wind.z;
    if (!this.home) this.lay(matrix);
    this.home = (this.home ?? new Matrix4()).copy(matrix);
    // the first frame of a page can lie before its start; a step of no time or less would throw the cloth out of the building
    if (!(h > 0)) return;
    // no two frames are equally long, so the way of the last step is divided by the time of the last step
    const last = this.span ?? h;
    this.span = h;
    this.age = (this.age ?? 0) + dt;
    const light = 1 - (spec.heavy ?? 0.4), drag = 0.9 * light + 0.25;
    for (let s = 0; s < steps; s++) {
      this.normals(); const { nrm } = this;
      for (let k = 0; k < n; k++) {
        const a = k * 3, before = s ? h : last, vx = (p[a] - q[a]) / before, vy = (p[a + 1] - q[a + 1]) / before,
          vz = (p[a + 2] - q[a + 2]) / before,
          gust = Math.sin(this.age * 7.3 + a * 0.05) * 0.25 + Math.sin(this.age * 17 + a * 0.11) * 0.12;
        const rx = wx * (1 + gust) - vx, ry = wy * (1 + gust) - vy, rz = wz - vz,
          into = (rx * nrm[a] + ry * nrm[a + 1] + rz * nrm[a + 2]) * 7 * drag;
        q[a] = p[a];
        q[a + 1] = p[a + 1];
        q[a + 2] = p[a + 2];
        p[a] += (vx * 0.996 + (nrm[a] * into + rx * 0.9 * drag) * h) * h;
        p[a + 1] += (vy * 0.996 + (nrm[a + 1] * into + ry * 0.9 * drag) * h) * h;
        p[a + 2] += (vz * 0.996 + (nrm[a + 2] * into + rz * 0.9 * drag + gravity) * h) * h;
      }
      this.pin(matrix);
      for (let pass = 0; pass < 3; pass++) this.pull();
      this.hold();
      this.rests(matrix, floor);
    }
    this.draw(matrix);
  }
  // What is sewn on stays where it is sewn on
  pin(matrix) {
    if (this.dropped) return;
    for (const k of this.held) if (this.tied[k]) v.fromArray(this.rest, k * 3).applyMatrix4(matrix).toArray(this.p, k * 3);
  }
  lay(matrix) {
    for (let k = 0; k < this.n; k++) {
      v.fromArray(this.rest, k * 3).applyMatrix4(matrix);
      v.toArray(this.p, k * 3);
      v.toArray(this.q, k * 3);
    }
  }
  pull() {
    const { p, tied } = this;
    for (const t of this.links) {
      const [a, b, l, k] = t;
      if (l < 0) continue;
      const x = a * 3, y = b * 3, dx = p[y] - p[x], dy = p[y + 1] - p[x + 1], dz = p[y + 2] - p[x + 2],
        d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      if (k < 0.4 && d > l) continue;
      // where one end is tied on, the other one comes all the way
      if (tied[a] && tied[b]) continue;
      const f = (min(1, k * 1.2) * (d - l)) / d, one = tied[a] ? 0 : tied[b] ? f : f / 2, two = f - one;
      p[x] += dx * one;
      p[x + 1] += dy * one;
      p[x + 2] += dz * one;
      p[y] -= dx * two;
      p[y + 1] -= dy * two;
      p[y + 2] -= dz * two;
    }
  }
  // Threads alone take many rounds until the last one feels the first, and a flag would hang like chewing gum. So every point also
  // knows how far it is along the cloth to the nearest place where it is held, and never gets further away
  leash() {
    const { n, links, tied } = this, far = new Float32Array(n).fill(Infinity), to = new Uint16Array(n);
    for (let k = 0; k < n; k++) if (tied[k]) { far[k] = 0; to[k] = k; }
    const relax = ([a, b, l]) => {
      for (const [x, y] of [[a, b], [b, a]]) if (far[x] + l < far[y] - 1e-6) { far[y] = far[x] + l; to[y] = to[x]; more = true; }
    };
    let more = true;
    while (more) { more = false; links.forEach(relax); for (let k = links.length; k--;) relax(links[k]); }
    Object.assign(this, { far, to });
  }
  hold() {
    const { p, n, tied, far, to } = this;
    for (let k = 0; k < n; k++) {
      if (tied[k] || !tied[to[k]]) continue;
      const a = k * 3, h = to[k] * 3, x = p[a] - p[h], y = p[a + 1] - p[h + 1], z = p[a + 2] - p[h + 2], d = hypot(x, y, z),
        most = far[k] * 1.03;
      if (d <= most) continue;
      const f = most / d;
      p[a] = p[h] + x * f; p[a + 1] = p[h + 1] + y * f; p[a + 2] = p[h + 2] + z * f;
    }
  }
  // It lies on the robot and on the floor
  rests(matrix, floor) {
    const { p, q, n, relief } = this;
    if (this.spec.wall !== undefined && !this.dropped) this.keepsOff(matrix);
    if (relief) back.copy(matrix).invert();
    for (let k = 0; k < n; k++) {
      const a = k * 3;
      if (p[a + 2] < floor + 0.002) {
        p[a + 2] = floor + 0.002;
        q[a] += (p[a] - q[a]) * 0.6;
        q[a + 1] += (p[a + 1] - q[a + 1]) * 0.6;
      }
      if (!relief) continue;
      v.set(p[a], p[a + 1], p[a + 2]).applyMatrix4(back);
      const top = relief(v.x, v.y);
      if (top === null || v.z > top + 0.003 || v.z < top - 0.07) continue;
      // what hangs over the edge and swings in from beside stays beside; only what came from above is lifted
      was.set(q[a], q[a + 1], q[a + 2]).applyMatrix4(back);
      if (relief(was.x, was.y) === null) { v.x = was.x; v.y = was.y; }
      else if (v.z < top - 0.02) continue;
      else v.z = top + 0.003;
      v.applyMatrix4(matrix);
      p[a] = v.x;
      p[a + 1] = v.y;
      p[a + 2] = v.z;
      q[a] += (p[a] - q[a]) * 0.45;
      q[a + 1] += (p[a + 1] - q[a + 1]) * 0.45;
      q[a + 2] += (p[a + 2] - q[a + 2]) * 0.45;
    }
  }
  // The plate it hangs in front of is as good as endless: nobody sees behind it
  keepsOff(matrix) {
    const { p, q, n, spec: { wall, frame } } = this, out = w.set(...frame.n).transformDirection(matrix),
      at = v.set(...frame.p).multiplyScalar(0.001).applyMatrix4(matrix), least = at.dot(out) - (wall - 1.5) / 1000;
    for (let k = 0; k < n; k++) {
      const a = k * 3, deep = least - (p[a] * out.x + p[a + 1] * out.y + p[a + 2] * out.z);
      if (deep <= 0) continue;
      p[a] += out.x * deep; p[a + 1] += out.y * deep; p[a + 2] += out.z * deep;
      for (let j = 0; j < 3; j++) q[a + j] += (p[a + j] - q[a + j]) * 0.3;
    }
  }
  normals() {
    const { nx, ny, p, n } = this, out = (this.nrm ??= new Float32Array(n * 3)), at = (i, j) => (j * (nx + 1) + i) * 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const a = at(max(0, i - 1), j), b = at(min(nx, i + 1), j), c = at(i, max(0, j - 1)), d = at(i, min(ny, j + 1)),
        ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[d] - p[c], wy = p[d + 1] - p[c + 1],
        wz = p[d + 2] - p[c + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = hypot(x, y, z) || 1;
      out.set([x / l, y / l, z / l], at(i, j));
    }
  }
  // A place within a mesh, out of its four points
  between(list, [x, y], j) {
    const { nx, ny } = this, i = min(nx - 1, x | 0), l = min(ny - 1, y | 0), a = x - i, b = y - l, q = (l * (nx + 1) + i) * 3 + j,
      r = q + (nx + 1) * 3;
    return (list[q] * (1 - a) + list[q + 3] * a) * (1 - b) + (list[r] * (1 - a) + list[r + 3] * a) * b;
  }
  /** Into the mesh, which stands in the world */
  draw() {
    this.normals(); const { position, normal } = this.mesh.geometry.attributes, { p, nrm, from, spots } = this, n = from.length;
    for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) {
      const q = from[k] * 3 + j, at = spots ? this.between(p, spots[k], j) : p[q],
        out = spots ? this.between(nrm, spots[k], j) : nrm[q];
      position.array[k * 3 + j] = at + out * 0.0003;
      position.array[(n + k) * 3 + j] = at - out * 0.0003;
      normal.array[k * 4 + j] = out * S;
      normal.array[(n + k) * 4 + j] = -out * S;
    }
    position.needsUpdate = normal.needsUpdate = true; this.onDraw?.(this);
  }

  /** at: a place in the world, reach: m. What was there is gone; threads round it are cut */
  tear(at, reach) {
    const { p } = this;
    let hit = 0;
    for (let k = 0; k < this.n; k++)
      if (
        hypot(p[k * 3] - at.x, p[k * 3 + 1] - at.y, p[k * 3 + 2] - at.z) < reach * (0.6 + 0.5 * Math.random())
      ) { this.gone[k] = 1; hit++; }
    if (!hit) return 0;
    for (const k of this.held) if (this.gone[k]) this.tied[k] = 0;
    for (const l of this.links) if (this.gone[l[0]] || this.gone[l[1]]) l[2] = -1;
    this.hold = () => {}; // what hangs by a rag of itself may go where it likes
    const idx = [], g = this.mesh.geometry.index.array;
    for (let k = 0; k < g.length; k += 3)
      if (![0, 1, 2].some((c) => this.gone[this.from[g[k + c] % this.from.length]])) idx.push(g[k], g[k + 1], g[k + 2]);
    this.mesh.geometry.setIndex(idx); return hit / this.n;
  }
  /** Nothing holds it any more */
  drop() { this.dropped = true; this.tied.fill(0); }
  /** Without a scene, for pictures: how it hangs after a while. → positions in the robot's frame, m */
  settled(seconds = 1.6) {
    const m = new Matrix4();
    for (let t = 0; t < seconds; t += 1 / 60) this.step(1 / 60, m, { wind: w.set(0, 0, 0) });
    return this;
  }
}
