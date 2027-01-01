// A display model on a robot, and what a fight does to it. look.js gives every component its Suit; nobody else needs this file.
//
//   const suit = Suit.of(item)                  null: no display model, or one that no longer fits: draw the present mesh
//   suit.wear()                                 after the item has been built or has got a moving piece: hangs the pieces where they belong
//   suit.cut(whole, now)                        both { v, i } in mm in the robot's frame, as the simulation has them: before anything happened, and now
//   suit.fade(k)                                spinning too fast to be seen (0..1)
//   suit.dispose()
//   forWarmUp()                                 one of everything the driver has to prepare, for renderer.compileAsync before the first picture
//
// How it follows damage:
//   dents, soot, heat   The materials here take the item's own uniforms (surface.js), so mark() and burn() reach the display model by themselves
//   cuts                The simulation cuts its own simple mesh. What went missing between `whole` and `now` is worked out in small boxes and handed
//                       to the shader, which leaves it out of the picture. The faces of the cut come from the simulation's mesh (its `fresh`
//                       triangles), so they lie exactly where the physics has them; look.js draws them
//   torn off, split     A piece is an item of its own with a suit of its own: the same model, with something else left out
import { BoxGeometry, Group, Matrix4, Mesh, Object3D } from 'three';
import { canDress, dress, levelFor, whenThereIsTime } from './index.js';
import { solidMaterial } from '../look/surface.js';
import { clearMaterial, cutOut, ownMaterial, stuffMaterial } from './stuff.js';

// less than this left of it: holes were drilled that the display model does not have
const DRILLED = 0.985;

/** The entry with the length it really has: shafts are cut, springs squeezed. Builders draw from entry.shape, so that is where it has to be */
export function atLength(entry, share = 1) {
  if (Math.abs(share - 1) < 1e-4) return entry;
  const shape = { ...entry.shape }, long = ['length', 'closed'].find((k) => shape[k]); if (!long) return null;
  shape[long] *= share;
  const { axis } = entry, own = axis && { ...axis, length: axis.length * share, from: axis.from * share, to: axis.to * share };
  return { ...entry, shape, axis: own, size: [entry.size[0], entry.size[1] * share, entry.size[2]] };
}

export function forWarmUp() {
  const group = new Group(), display = dress(WARM, { level: 'middle' });
  for (const material of [ownMaterial(solidMaterial(null).userData.u), stuffMaterial(),
    clearMaterial()]) group.add(new Mesh(display?.whole() ?? new BoxGeometry(0.01, 0.01, 0.01), material));
  return group;
}
const WARM = { id: 'warm-up', name: '', kind: 'bearing', size: [8, 3, 8], box: [[-4, -1.5, -4], [4, 1.5, 4]], ports: {}, spec: {},
  shape: { form: 'ballbearing', d: 3, od: 8, w: 3 } };

const matrixOf = (p, out = 0) => new Matrix4().set(p[0], p[1], p[2], p[9] / 1000, p[3], p[4], p[5], p[10] / 1000, p[6], p[7], p[8],
  p[11] / 1000, 0, 0, 0, 1)
  .multiply(new Matrix4().makeTranslation(0, out / 1000, 0));

export class Suit extends Object3D {
  static of(item) {
    const { part } = item.spec; if (!part || (part.kept ?? 1) < DRILLED) return null;
    const entry = atLength(part.entry, part.share), options = { colour: part.colour ?? null, mirrored: !!part.flip };
    if (!entry || !canDress(entry)) return null;
    const middle = dress(entry, { level: 'middle', ...options });
    return middle && new Suit(item, entry, options, middle);
  }

  constructor(item, entry, options, middle) {
    super(); this.isLOD = true; this.autoUpdate = true;     // the renderer calls update(camera) for these, but never for a Group
    Object.assign(this, { item, entry, options, display: null, level: null, size: Math.hypot(...entry.size) / 2000,
      most: item.owner.quality === 'low' ? 'middle' : 'near' });
    this.name = `${item.id}: ${entry.id}`; this.holders = new Map(); this.field = null; this.blur = 0;
    this.middle = this.position.clone();                    // of the part, in the item's frame
    this.middle.set(...item.spec.part.place.slice(9)).multiplyScalar(0.001);
    this.wear(middle);
  }

  // One holder, with a material of its own, for what stands still and one for each way of moving
  holder(moves) {
    const { item } = this, own = item.movers.find((m) => m.moves === moves) ?? item, key = `${moves}`;
    let h = this.holders.get(key);
    if (!h) {
      const place = matrixOf(item.spec.part.place, moves === 'slide' ? item.spec.part.out ?? 0 : 0), group = new Group();
      group.matrixAutoUpdate = false; group.matrix.copy(place);
      h = { group, place, own: null, material: null }; this.holders.set(key, h);
    }
    if (h.own !== own) {                                    // it has just been found out that this piece moves by itself
      h.material?.dispose(); h.material = ownMaterial(own.u, h.place); h.own = own;
      if (this.field) cutOut(h.material, this.field);
      (own === item ? this : own.node).add(h.group); own.suit = this;
    }
    return h;
  }

  wear(display = this.display) {
    if (!this.parent) this.item.node.add(this);
    if (this.display !== display) {
      if (this.display) this.display.uses--; display.uses++; this.display = display; this.level = display.level;
    }
    for (const h of this.holders.values()) h.group.clear();
    for (const g of display.groups) {
      const h = this.holder(g.moves), mesh = display.mesh(g, h.material); mesh.userData.item = this.item.id;
      if (g.clear) mesh.visible = !this.field;
      h.group.add(mesh);
    }
    for (const h of this.holders.values()) h.group.updateMatrixWorld(true);       // the renderer is past that when it asks for a level
    this.fade(this.blur);
  }

  update(camera) {
    const e = this.matrixWorld.elements, c = camera.matrixWorld.elements, { x, y, z } = this.middle;
    const d = Math.hypot(e[0] * x + e[4] * y + e[8] * z + e[12] - c[12], e[1] * x + e[5] * y + e[9] * z + e[13] - c[13],
      e[2] * x + e[6] * y + e[10] * z + e[14] - c[14]);
    const want = this.most === 'near' && levelFor(this.size, Math.max(0, d - this.size) / (camera.zoom || 1), this.level) === 'near'
      ? 'near' : 'middle';
    if (want === this.level) return;
    const display = whenThereIsTime(this.entry, { level: want, ...this.options }); if (display) this.wear(display);
  }

  fade(k) {
    this.blur = k;
    for (const h of this.holders.values()) {
      const on = h.own.u.uBlur.value > 0;
      h.material.transparent = on;
      for (const mesh of h.group.children) mesh.renderOrder = on ? 1 : mesh.material === h.material ? 0 : 2;
    }
  }

  cut(whole, now) {
    this.field = whole === now ? null : goneFrom(whole, now);
    for (const h of this.holders.values()) {
      cutOut(h.material, this.field); for (const mesh of h.group.children) if (mesh.material !== h.material) mesh.visible = !this.field;
    }
  }

  dispose() {
    for (const h of this.holders.values()) { cutOut(h.material, null); h.material.dispose(); h.group.removeFromParent(); }
    this.holders.clear(); if (this.display) this.display.uses--; this.display = null; this.removeFromParent();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// What is gone

const CELLS = 46, SMALLEST = 0.35;                          // cells along each side, and the smallest cell, mm

/*
 * { data, size, at, span } for cutOut(): a grid over the whole thing that says at each point whether what is there, or what is nearest to there, has
 * gone. The surface of the display model does not lie exactly on the simulation's, therefore "nearest to".
 */
export function goneFrom(whole, now) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], { v, i } = whole;
  for (const k of i) for (let c = 0; c < 3; c++) { const x = v[k * 3 + c]; if (x < lo[c]) lo[c] = x; if (x > hi[c]) hi[c] = x; }
  const cell = [0, 1, 2].map((c) => Math.max(SMALLEST, (hi[c] - lo[c]) / CELLS)), at = lo.map((x, c) => x - cell[c]);
  const size = [0, 1, 2].map((c) => Math.ceil((hi[c] - lo[c]) / cell[c]) + 2), grid = { cell, at, size };
  const then = filling(whole, grid), left = filling(now, grid), n = then.length, data = new Uint8Array(n), known = new Uint8Array(n);
  let gone = 0;
  for (let k = 0; k < n; k++) {
    if (then[k] < 0.2) continue;
    known[k] = 1; const share = 1 - Math.min(1, left[k] / then[k]); data[k] = Math.round(share * 255); if (share > 0.5) gone++;
  }
  if (!gone) return null;
  spreadOut(data, known, size);
  return { data, size, at, span: size.map((x, c) => x * cell[c]) };
}

// How full each cell is (0..1): lines through the mesh along x, one for each cell of y and z, and how much of them runs inside.
function filling({ v, i }, { cell, at, size }) {
  const [nx, ny, nz] = size, hits = Array.from({ length: ny * nz }, () => null), out = new Float32Array(nx * ny * nz),
    OFF = [0.5013, 0.4971];
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3, ay = (v[a + 1] - at[1]) / cell[1] - OFF[0],
      by = (v[b + 1] - at[1]) / cell[1] - OFF[0], cy = (v[c + 1] - at[1]) / cell[1] - OFF[0];
    const az = (v[a + 2] - at[2]) / cell[2] - OFF[1], bz = (v[b + 2] - at[2]) / cell[2] - OFF[1], cz = (v[c + 2] - at[2]) / cell[2] - OFF[1],
      area = (by - ay) * (cz - az) - (cy - ay) * (bz - az);
    if (Math.abs(area) < 1e-9) continue;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy))),
      z0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), z1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      const p = ((by - y) * (cz - z) - (cy - y) * (bz - z)) / area, q = ((cy - y) * (az - z) - (ay - y) * (cz - z)) / area, r = 1 - p - q;
      if (p < 0 || q < 0 || r < 0) continue;
      // the normal's x has the sign of the area: + looks out to larger x
      (hits[z * ny + y] ??= []).push([(p * v[a] + q * v[b] + r * v[c] - at[0]) / cell[0], area > 0 ? -1 : 1]);
    }
  }
  for (let line = 0; line < hits.length; line++) {
    const list = hits[line]; if (!list) continue; list.sort((p, q) => p[0] - q[0]);
    let deep = 0;
    for (let k = 0; k < list.length - 1; k++) {
      deep += list[k][1]; if (deep <= 0) continue;
      const from = Math.max(0, list[k][0]), to = Math.min(nx, list[k + 1][0]);
      for (let x = Math.floor(from); x < to; x++) out[line * nx + x] += Math.min(to, x + 1) - Math.max(from, x);
    }
  }
  return out;
}

// Cells that were never full take after their neighbours, from the surface outwards.
function spreadOut(data, known, [nx, ny, nz]) {
  let edge = []; for (let k = 0; k < known.length; k++) if (known[k]) edge.push(k);
  const steps = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  while (edge.length) {
    const next = [], sums = new Map();
    for (const k of edge) {
      const x = k % nx, y = Math.floor(k / nx) % ny, z = Math.floor(k / (nx * ny));
      for (const [a, b, c] of steps) {
        const X = x + a, Y = y + b, Z = z + c; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const to = (Z * ny + Y) * nx + X; if (known[to]) continue;
        const s = sums.get(to); if (s) { s[0] += data[k]; s[1]++; } else sums.set(to, [data[k], 1]);
      }
    }
    for (const [k, [sum, n]] of sums) { data[k] = sum / n; known[k] = 1; next.push(k); }
    edge = next;
  }
}
