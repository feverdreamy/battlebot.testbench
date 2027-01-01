// The box the robots fight in: the physics world, its floor, walls and lid,
// rigid bodies with their velocities kept at hand, and the vector maths the rest of sim/ uses.
//
// SI units, Z up. The physics engine (Rapier) handles rigid bodies, joints and resting contact.
// What it can't do well (wheels, spinning teeth) is worked out in contact.js on the velocities
// kept here, and handed back to the engine before its next step.

import RAPIER from '@dimforge/rapier3d-simd-compat';
import { MANY, Shelf, invalidate } from './shelf.js';

export const HZ = 480;
export const STEP = 1 / HZ;
export const GRAVITY = 9.81;

// ---------------------------------------------------------------------------------------------
// Vectors are plain [x, y, z] arrays, rotations are [x, y, z, w], 3x3 matrices are flat, row by row.

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const vec = (o) => [o.x, o.y, o.z];
export const xyz = (a) => ({ x: a[0], y: a[1], z: a[2] });

/**
 * The engine counts in decimetres. In metres it takes small parts for flat: its search for where two shapes meet stops
 * at a fixed distance, so that of a prong of 40 x 12 x 6 mm against a pin one touch in nine was missed, and one in
 * eighty was seen where there was a gap. In decimetres there are none of either. Everything out here is in metres:
 * toUnits() and fromUnits() are for places, speeds and pushes on the way in and out. Forces and impulses take the
 * factor once, moments of inertia twice, angles not at all.
 */
export const UNIT = 10;
export const toUnits = (a) => ({ x: a[0] * UNIT, y: a[1] * UNIT, z: a[2] * UNIT });
export const fromUnits = (o) => [o.x / UNIT, o.y / UNIT, o.z / UNIT];
export const xyzw = (q) => ({ x: q[0], y: q[1], z: q[2], w: q[3] });

export function normalize(a, fallback = [0, 0, 1]) {
  const l = length(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : fallback;
}

/** The part of `a` that is square to the unit vector `n`. */
export const reject = (a, n) => addScaled(a, n, -dot(a, n));

/** Any unit vector square to the unit vector `n`. */
export function perpendicular(n) {
  const other = Math.abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0];
  return normalize(cross(n, other));
}

export function quatFromAxis(axis, angle) {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

export function quatMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

export function quatToMat(q) {
  const [x, y, z, w] = q;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ];
}

export function quatFromMat(m) {
  const t = m[0] + m[4] + m[8];
  let q;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4];
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
    q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
  } else if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
    q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
  } else {
    const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
    q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
  }
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return q.map((c) => c / l);
}

export const matVec = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

/** Transposed matrix times vector: the way back for a rotation. */
export const matTVec = (m, v) => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

export function matMul(a, b) {
  const out = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
    }
  }
  return out;
}

export const matT = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

export function matInverse(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-300) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const k = 1 / det;
  return [
    A * k, (c * h - b * i) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, (c * d - a * f) * k,
    C * k, (b * g - a * h) * k, (a * e - b * d) * k,
  ];
}

/** Moment of inertia of a point mass at offset `d` from the reference point. */
export function pointInertia(mass, d) {
  const [x, y, z] = d;
  return [
    mass * (y * y + z * z), -mass * x * y, -mass * x * z,
    -mass * x * y, mass * (x * x + z * z), -mass * y * z,
    -mass * x * z, -mass * y * z, mass * (x * x + y * y),
  ];
}

export const matAdd = (a, b, s = 1) => a.map((x, i) => x + b[i] * s);

/** Accepts a 3x3 inertia as nested rows or flat and returns it flat. */
export const flat3 = (m) => (Array.isArray(m[0]) ? [...m[0], ...m[1], ...m[2]] : Array.from(m));

/** Eigenvectors and values of a symmetric matrix (Jacobi). Columns of `frame` are the axes. */
export function principal(m) {
  let a = [...m];
  let v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 24; sweep++) {
    const off = Math.abs(a[1]) + Math.abs(a[2]) + Math.abs(a[5]);
    if (off < 1e-14 * (Math.abs(a[0]) + Math.abs(a[4]) + Math.abs(a[8]) + 1e-300)) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      const apq = a[p * 3 + q];
      if (Math.abs(apq) < 1e-300) continue;
      const theta = (a[q * 3 + q] - a[p * 3 + p]) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      const rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      rot[p * 3 + p] = c; rot[q * 3 + q] = c; rot[p * 3 + q] = s; rot[q * 3 + p] = -s;
      a = matMul(matT(rot), matMul(a, rot));
      v = matMul(v, rot);
    }
  }
  const det = v[0] * (v[4] * v[8] - v[5] * v[7]) - v[1] * (v[3] * v[8] - v[5] * v[6])
    + v[2] * (v[3] * v[7] - v[4] * v[6]);
  if (det < 0) { v[2] = -v[2]; v[5] = -v[5]; v[8] = -v[8]; }
  return { values: [a[0], a[4], a[8]], frame: v };
}

/** Small repeatable random generator (mulberry32). Same seed, same fight. */
export function makeRandom(seed) {
  let s = (seed >>> 0) || 1;
  const draw = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // The floor, glass, eyes and damage each have their own dice. Keep everyone holding
  // the same function, including the callbacks that have closed over it.
  draw.checkpoint = () => { const at = s; return () => { s = at; }; };
  return draw;
}

// ---------------------------------------------------------------------------------------------
// Convex pieces as sets of planes, so that "is this point inside" is a handful of dot products.

export class Hull {
  /** points: Float32Array of xyz in metres, in the frame of the body it belongs to. */
  constructor(points) {
    this.desc = RAPIER.ColliderDesc.convexHull(points);
    this.ok = !!this.desc;
    if (!this.ok) return;
    const shape = this.desc.shape;
    this.points = shape.vertices ?? points;
    // Of a few pieces cut thin the engine makes a body whose corners are no numbers (wall of a cab, 6 corners). That is none
    if (!this.points.every(Number.isFinite)) { this.ok = false; return; }
    this.planes = planesOf(this.points, shape.indices);
    if (this.planes.length < 16) {
      const made = planesFromCollider(points);
      if (!made && !this.planes.length) { this.ok = false; return; }          // no solid in these points. Without a face everything would be inside it
      this.planes = made ?? this.planes;
    }
    this.measure();
  }

  measure() {
    const p = this.points;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[i + k]);
        max[k] = Math.max(max[k], p[i + k]);
      }
    }
    this.min = min;
    this.max = max;
    this.centre = mul(add(min, max), 0.5);
    this.reach = distance(min, max) / 2;
  }

  /** Signed distance to the most violated plane: negative inside. */
  depth(x, y, z) {
    const f = this.planes;
    let worst = -Infinity;
    for (let i = 0; i < f.length; i += 4) {
      const d = f[i] * x + f[i + 1] * y + f[i + 2] * z - f[i + 3];
      if (d > worst) worst = d;
    }
    return worst;
  }

  inside(x, y, z) {
    const f = this.planes;
    for (let i = 0; i < f.length; i += 4) {
      if (f[i] * x + f[i + 1] * y + f[i + 2] * z > f[i + 3]) return false;
    }
    return true;
  }

  /** Outward normal of the face nearest to a point. */
  normalAt(x, y, z) {
    const f = this.planes;
    let worst = -Infinity, at = 0;
    for (let i = 0; i < f.length; i += 4) {
      const d = f[i] * x + f[i + 1] * y + f[i + 2] * z - f[i + 3];
      if (d > worst) { worst = d; at = i; }
    }
    return [f[at], f[at + 1], f[at + 2]];
  }
}

function planesOf(p, indices) {
  if (!indices) return new Float64Array(0);
  const out = [];
  const seen = new Set();
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const A = [p[a], p[a + 1], p[a + 2]];
    const n = cross(sub([p[b], p[b + 1], p[b + 2]], A), sub([p[c], p[c + 1], p[c + 2]], A));
    const l = length(n);
    if (l < 1e-14) continue;
    const u = mul(n, 1 / l);
    const d = dot(u, A);
    const key = `${Math.round(u[0] * 500)},${Math.round(u[1] * 500)},${Math.round(u[2] * 500)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(u[0], u[1], u[2], d);
  }
  return orientOutward(new Float64Array(out), p);
}

// Rapier may wind triangles either way: make every plane point away from the middle.
function orientOutward(planes, p) {
  const c = [0, 0, 0];
  const n = p.length / 3;
  for (let i = 0; i < p.length; i += 3) { c[0] += p[i] / n; c[1] += p[i + 1] / n; c[2] += p[i + 2] / n; }
  for (let i = 0; i < planes.length; i += 4) {
    if (planes[i] * c[0] + planes[i + 1] * c[1] + planes[i + 2] * c[2] - planes[i + 3] > 0) {
      for (let k = 0; k < 4; k++) planes[i + k] = -planes[i + k];
    }
  }
  return planes;
}

// The descriptor keeps only the points; a collider in a scratch world knows the faces.
let scratch = null;
function planesFromCollider(points) {
  scratch ??= new RAPIER.World({ x: 0, y: 0, z: 0 });
  const desc = RAPIER.ColliderDesc.convexHull(points.map((x) => x * UNIT));
  const shape = desc?.shape.intoRaw();
  if (!shape) return null;
  shape.free();
  const collider = scratch.createCollider(desc);
  const corners = collider.vertices(), planes = corners ? planesOf(corners.map((x) => x / UNIT), collider.indices()) : [];
  scratch.removeCollider(collider, false);
  return planes.length >= 16 ? planes : null;
}

// ---------------------------------------------------------------------------------------------
// Rigid bodies. Velocities are read once a step, changed here, and written back before the next.

export class Body {
  constructor(box, { name, side, dynamic = true }) {
    this.box = box;
    this.name = name;       // what the tape calls it: '0:frame', 'd3'
    this.side = side;       // which robot it came from (0, 1), or -1 for things in the scene
    this.items = new Set(); // item states riding on it
    this.spins = [];        // virtual spinning links riding on it
    this.owners = new Set();      // of all its shapes; of those of its items; and of these the colliders that lie on the shelf (shelf.js)
    this.pieces = new Set();
    this.shelved = new Set();
    this.bits = null;             // the groups of all its shapes together, for the shelf
    this.born = 0;
    this.gone = false;
    this.far = 0;           // m from pos to the furthest corner it has had
    this.idle = false;      // nothing on it is near a face of the box
    this.way = 0;           // m that any place on it can have gone altogether so far, at most: goes()
    this.grew = 0;          // how often it has been given a shape
    this.corner = 0;        // m from pos to the furthest corner of the block round them
    this.was = null;
    this.lo = this.hi = null;     // m, the corners of the block round all of its shapes, own frame: spans()
    this.pos = [0, 0, 0];
    this.quat = [0, 0, 0, 1];
    this.rot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.vel = [0, 0, 0];   // of the centre of mass
    this.ang = [0, 0, 0];
    this.com = [0, 0, 0];   // world
    this.dirty = false;
    this.dynamic = dynamic;
    this.setMass(1, [0, 0, 0], [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const desc = RAPIER.RigidBodyDesc.dynamic().setCanSleep(false);
    this.rb = box.world.createRigidBody(desc);
  }

  /** Between which corners (m, own frame) all of its shapes lie. Only ever wider: a shape that has gone leaves it as it was. */
  spans({ at, half }) {
    this.grew++;
    this.lo ??= [Infinity, Infinity, Infinity];
    this.hi ??= [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 3; k++) {
      this.lo[k] = Math.min(this.lo[k], at[k] - half[k]);
      this.hi[k] = Math.max(this.hi[k], at[k] + half[k]);
    }
    this.corner = Math.hypot(...this.lo.map((x, k) => Math.max(-x, this.hi[k])));
  }

  /** Adds to `way` what no corner of it can have outdone since the last time. */
  goes() {
    const { pos, rot, was } = this;
    if (was) {
      let turned = 0;
      for (let k = 0; k < 9; k++) turned += (rot[k] - was.rot[k]) ** 2;
      this.way += distance(pos, was.pos) + this.corner * Math.sqrt(turned / 2);
      was.pos = pos; was.rot = rot;
    } else this.was = { pos, rot };
  }

  /** How far its shapes can reach at most along d (own frame), counted from pos, m. */
  along(d) {
    const { lo, hi } = this;
    if (!lo) return Infinity;
    let far = 1e-6;
    for (let k = 0; k < 3; k++) far += Math.max(d[k] * lo[k], d[k] * hi[k]);
    return far;
  }

  /** mass kg, com in the body's own frame, inertia (3x3, flat) about the centre of mass. */
  setMass(mass, com, inertia) {
    // vel is that of the centre of mass. When a turning body loses a piece the centre moves to
    // another spot, which has a velocity of its own: without this, momentum would come from nowhere.
    const centre = this.toWorld(com);
    this.vel = this.velocityAt(centre);
    this.com = centre;
    this.worldInv = null;
    this.dirty = true;
    this.mass = mass;
    this.comLocal = com;
    this.inertia = inertia;
    this.invInertia = matInverse(inertia);
    this.massChanged = true;
  }

  pushMass() {
    const { values, frame } = principal(this.inertia);
    const q = quatFromMat(frame);
    this.rb.setAdditionalMassProperties(
      this.mass, toUnits(this.comLocal), xyz(values.map((v) => Math.max(v, 1e-9) * UNIT * UNIT)), xyzw(q), true);
    this.massChanged = false;
    this.rb.recomputeMassPropertiesFromColliders();
  }

  place(pos, quat, vel = [0, 0, 0], ang = [0, 0, 0]) {
    this.rb.setTranslation(toUnits(pos), true);
    this.rb.setRotation(xyzw(quat), true);
    if (this.massChanged) this.pushMass();
    this.rb.setLinvel(toUnits(vel), true);
    this.rb.setAngvel(xyz(ang), true);
    this.read();
  }

  read() {
    const { rb } = this;
    const p = rb.translation(), q = rb.rotation(), v = rb.linvel(), w = rb.angvel();
    this.pos = fromUnits(p);
    this.quat = [q.x, q.y, q.z, q.w];
    this.rot = quatToMat(this.quat);
    this.vel = fromUnits(v);
    this.ang = [w.x, w.y, w.z];
    this.com = add(this.pos, matVec(this.rot, this.comLocal));
    this.worldInv = null;
    this.dirty = false;
  }

  /** Notes how it moves, for judging what it runs into in the coming step. */
  remember() {
    this.velBefore = this.vel;
    this.angBefore = this.ang;
    this.comBefore = this.com;
    this.known = true;
  }

  write() {
    if (!this.known) this.remember();
    this.known = false;
    if (this.massChanged) this.pushMass();
    if (!this.dirty) return;
    this.rb.setLinvel(toUnits(this.vel), true);
    this.rb.setAngvel(xyz(this.ang), true);
    this.dirty = false;
  }

  /**
   * What gears lend a link (lent: the links whose rotors are reckoned into this body) makes it heavy to turn about its axle and leaves it light
   * across it. When the machine tumbles, the engine turns such a body bit by bit within its step, and in each bit the axle holds it back, but by
   * the axes of the beginning of the step. What does not cancel goes into the turn about the axle, without anybody paying for it: a crank of
   * 0.6 kg with 130 times its own on loan got a fifth faster in every step, and Clothes Horse made 98 J in the air. More small steps do not help,
   * the angle over the whole step counts. So it is reckoned beforehand, and Box.step() takes it off again; less than STRAY is let be.
   */
  foresee() {
    this.stray = null;
    for (const link of this.lent) {
      const axis = this.dirToWorld(link.axis), rate = dot(this.ang, axis), over = reject(this.ang, axis), w = length(over);
      if (!link.joint || !(w > 0)) continue;
      const across = mul(cross(over, axis), 1 / w), about = (b) => 1 / dot(across, b.invI(across)), own = about(this), base = about(link.parentBody);
      const share = 0.5 * (w * STEP) ** 2 * (1 - 1 / this.smallSteps) * link.extra / own * base / (base + own);
      if (link.extra * rate * rate * share > STRAY * link.parentBody.mass) (this.stray ??= []).push([link.axis, share * rate]);
    }
  }

  straighten() {
    for (const [axis, w] of this.stray) this.ang = addScaled(this.ang, this.dirToWorld(axis), -w);
    this.stray = null;
    this.dirty = true;
  }

  toWorld(p) { return add(this.pos, matVec(this.rot, p)); }
  toLocal(p) { return matTVec(this.rot, sub(p, this.pos)); }
  dirToWorld(d) { return matVec(this.rot, d); }
  dirToLocal(d) { return matTVec(this.rot, d); }

  velocityAt(p) { return add(this.vel, cross(this.ang, sub(p, this.com))); }

  /** What the surface at p was doing just before the engine's last step (to judge a collision). */
  velocityBefore(p) { return add(this.velBefore, cross(this.angBefore, sub(p, this.comBefore))); }

  /** World inverse inertia times a vector. */
  invI(v) {
    this.worldInv ??= matMul(this.rot, matMul(this.invInertia, matT(this.rot)));
    return matVec(this.worldInv, v);
  }

  impulse(j, p) {
    this.vel = addScaled(this.vel, j, 1 / this.mass);
    this.ang = add(this.ang, this.invI(cross(sub(p, this.com), j)));
    this.dirty = true;
  }

  /** How the surface at p would change speed under impulse j, without doing it. */
  give(j, p) {
    const r = sub(p, this.com);
    return addScaled(cross(this.invI(cross(r, j)), r), j, 1 / this.mass);
  }

  /** A loaded hinge can drive a foot past the floor in one solver step. When the spurious
   * speed is taken back, resolve the displacement too. Leave loose pieces and tyres alone. */
  support() {
    if (!this.link?.joint || this.loose || !this.close || !(this.comBefore?.[2] >= 0)) return;
    const { pos, rot: r } = this;
    let low = -SPARE, at = null;
    for (const { near, aloft, ghost, collider, hull } of this.pieces) {
      if (!near || aloft || ghost || !collider.isEnabled() || !(collider.solverGroups() & 1)) continue;
      const p = hull.points;
      for (let i = 0; i < p.length; i += 3) {
        const z = pos[2] + r[6] * p[i] + r[7] * p[i + 1] + r[8] * p[i + 2];
        if (z < low) { low = z; at = [p[i], p[i + 1], p[i + 2]]; }
      }
    }
    if (!at) return;
    this.place([pos[0], pos[1], pos[2] - low - SPARE], this.quat, this.vel, this.ang);
    // Stop only inward motion at that corner. No bounce or sideways impulse.
    const point = this.toWorld(at), down = -this.velocityAt(point)[2];
    if (down > 0) this.impulse([0, 0, down / this.give([0, 0, 1], point)[2]], point);
  }

  /** Angular impulse, N·m·s. */
  twist(l) {
    this.ang = add(this.ang, this.invI(l));
    this.dirty = true;
  }

  /** Angular momentum (world) at an angular velocity of w. */
  spun(w) { return matVec(this.rot, matVec(this.inertia, matTVec(this.rot, w))); }

  /** Moment of inertia about an axis (own frame) through its centre of mass. */
  inertiaAbout(axis) { return dot(axis, matVec(this.inertia, axis)); }

  /** Kinetic energy of the body itself, without the virtual spins on it. */
  energy() {
    const w = matTVec(this.rot, this.ang);
    return 0.5 * this.mass * dot(this.vel, this.vel) + 0.5 * dot(w, matVec(this.inertia, w));
  }

  remove() {
    this.gone = true;
    this.box.world.removeRigidBody(this.rb);
  }
}

/** The arena as something to push against: it never moves. */
export const GROUND = {
  velocityAt: () => [0, 0, 0],
  velocityBefore: () => [0, 0, 0],
  give: () => [0, 0, 0],
  impulse() {},
};

// ---------------------------------------------------------------------------------------------
// The box.

// Collision groups: who a collider is, and whom it meets. Bits 5 and up are for links of one
// robot that are declared to touch each other.
const STRAY = 0.003;      // J in one step for each kg of what carries it, see Body.foresee()
const SPARE = 0.01;      // m from a face of the box at which a shape begins to meet it, and twice that until it stops
export const GROUP = { arena: 1, robot0: 2, robot1: 4, loose: 8, scene: 16 };
export const TOUCH_BIT = 5;
export const TOUCH_MAX = 11;
export const groups = (member, meets) => ((member << 16) | (meets & 0xffff)) >>> 0;

// Who pushes whom, once they meet. Only metal that is bending (form.js) makes a difference here: the engine keeps the floor
// and loose things for it, form.js looks after walls and the opponent. aloft: a band, whose feet stand on the floor and not its shape.
export const PUSH = { all: groups(0xffff, 0xffff), aloft: groups(0xffff, 0xfffe), floor: groups(1, 0xffff), wall: groups(2, 0xffff), soft: groups(32, 1 | 16) };

// What a weapon meets when it hits the arena. Real boxes have a mild steel floor, steel kick
// plates along the bottom of the walls and polycarbonate above. `cut` in J/mm3.
export const SURFACES = {
  floor: { id: 'floor', name: 'the floor', hardness: 160, cut: 3, bounce: 0.35, contact: 0.9, grip: 0.4, sparks: true },
  kick: { id: 'wall', name: 'the kick plate', hardness: 200, cut: 3.2, bounce: 0.35, contact: 0.9, grip: 0.35, sparks: true },
  wall: { id: 'wall', name: 'the wall', hardness: 14, cut: 0.6, bounce: 0.35, contact: 3, grip: 0.3, sparks: false },
  lid: { id: 'lid', name: 'the roof', hardness: 14, cut: 0.6, bounce: 0.3, contact: 3, grip: 0.3, sparks: false },
};
export const KICK_HEIGHT = 0.3;   // m

export class Box {
  // place: 'shop' has a steel floor, 'yard' one of concrete
  constructor({ box, lid, place = 'shop' }) {
    this.size = box;
    this.place = place;
    this.half = box / 2;
    this.lid = lid;
    this.time = 0;
    this.bodies = [];
    this.owners = new Map();   // collider handle -> { body, item, hull, spin, zone, surface }
    this.ground = null;       // the floor when it is no steel plate
    this.low = [];             // of those, the ones near the floor
    this.events = new RAPIER.EventQueue(true);
    this.apart = new Map();                                        // pieces that let each other be, and until when (letBe)
    this.hooks = {
      filterContactPair: (one, two) => ((this.apart.get(pairOf(one, two)) ?? 0) > this.time ? null : RAPIER.SolverFlags.COMPUTE_IMPULSE),
      filterIntersectionPair: () => true,
    };
    this.world = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY * UNIT });
    this.world.timestep = STEP;
    // Two things hang on the engine's length unit. It works out where shapes touch anew only when
    // they have moved a twentieth of the unit, so a small one is more exact. And it lets nothing go
    // faster than 400 units a second, so it can't be too small: 0.12 gives 48 m/s and 6 mm.
    // (Teeth need better than 6 mm; contact.js works their depth out by itself.)
    // The two distances below are given in that unit. What they mean: it looks ahead 6 mm for
    // coming contacts, and lets things rest half a millimetre inside each other.
    const unit = 0.12 * clamp(box / 7, 0.7, 1.3);
    this.fastest = 390 * unit;
    this.world.lengthUnit = unit * UNIT;
    this.world.integrationParameters.normalizedPredictionDistance = 0.05;
    this.world.integrationParameters.normalizedAllowedLinearError = 0.004;
    // How hard a contact is goes by the lighter of the two, and that can be a fork of 80 g with a machine leaning on
    // it: at the engine's own 30 Hz it sank 1.4 mm into a plate under 300 N and stayed there. At 60 Hz it is 0.4.
    this.world.integrationParameters.contact_natural_frequency = 60;
    this.world.numSolverIterations = 4;
    this.buildArena();
  }

  /**
   * The faces of the box are planes without end, not thick slabs: against a slab of several metres the engine searches
   * for the direction of a contact, and now and then it finds a wrong one. A wheel on the flat floor was then pushed as
   * if it had hit a ramp, up to 24 N·s at once, and the machine jumped. Against a plane the direction is simply given.
   * But a plane is near everything, and the engine would look at every shape there is in every step. So a shape only
   * meets the box while it is near one of its faces (nearBox), and the walls and the lid are switched off until one
   * is. A thin pane that nothing collides with stands there meanwhile, for the rays of distance sensors.
   */
  buildArena() {
    const { half: h, lid } = this;
    this.faces = [];
    const face = (surface, at) => {
      const planes = this.planeOf(surface, at);
      const desc = new RAPIER.ColliderDesc(new RAPIER.HalfSpace(xyz(planes.slice(0, 3)))).setTranslation(...at.map((x) => x * UNIT))
        .setFriction(2).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(SURFACES[surface].bounce)
        .setCollisionGroups(groups(GROUP.arena, 0xffff)).setSolverGroups(surface === 'floor' ? PUSH.floor : PUSH.wall);
      const collider = this.world.createCollider(desc);
      if (surface === 'floor') this.floor = collider;
      else {
        collider.setEnabled(false);
        this.faces.push({ collider, awake: false });
        const size = planes.slice(0, 3).map((n) => (n ? 0.01 : h + lid) * UNIT);
        const pane = at.map((x, k) => (x - 0.01 * planes[k]) * UNIT);
        this.world.createCollider(RAPIER.ColliderDesc.cuboid(...size).setTranslation(...pane)
          .setCollisionGroups(groups(GROUP.arena, 0)));
      }
      this.owners.set(collider.handle, { surface, body: null, planes, centre: at });
    };
    face('floor', [0, 0, 0]);
    face('lid', [0, 0, lid]);
    for (const [x, y] of [[h, 0], [-h, 0], [0, h], [0, -h]]) face('wall', [x, y, lid / 2]);
  }

  /**
   * Which shapes are near the box, which of them near the floor (this.low), and which of its other faces has any near it.
   * Worked out from the block round each shape and how far that can get in a step. Bodies are asked first: of a thousand
   * shapes most sit on something that is nowhere near a face.
   */
  nearBox() {
    const { half, lid, faces } = this, { abs, min } = Math, low = this.low = [];
    let up = false, right = false, left = false, back = false, front = false;                   // the lid, +x, -x, +y, -y
    for (const b of this.bodies) {
      b.goes();
      b.stride = SPARE + STEP * (length(b.vel) + length(b.ang) * b.far);
      b.close = this.reaches(b);
    }
    const turned = [];                                                                         // those that come near a face or leave it
    for (const body of this.bodies) if (body.close || !body.idle) for (const owner of body.owners) {
      const { near } = owner;
      if (near === false && (!body.close || body.way + body.stride < owner.until)) continue;
      const { pos: p, rot: r } = body, { at, half: h } = owner.block, x = at[0], y = at[1], z = at[2], a = h[0], b = h[1], c = h[2];
      const spare = body.stride + (near ? SPARE : 0);
      const cx = p[0] + r[0] * x + r[1] * y + r[2] * z, wx = spare + abs(r[0]) * a + abs(r[1]) * b + abs(r[2]) * c;
      const cy = p[1] + r[3] * x + r[4] * y + r[5] * z, wy = spare + abs(r[3]) * a + abs(r[4]) * b + abs(r[5]) * c;
      const cz = p[2] + r[6] * x + r[7] * y + r[8] * z, wz = spare + abs(r[6]) * a + abs(r[7]) * b + abs(r[8]) * c;
      const top = cz + wz > lid, east = cx + wx > half, west = cx - wx < -half, north = cy + wy > half, south = cy - wy < -half;
      const down = cz - wz < 0, now = down || top || east || west || north || south;
      if (now !== near) { owner.next = now; turned.push(owner); }
      if (!now) {                                                                              // it has to go at least that far before it can be near one
        owner.until = body.way + spare + min(cz - wz, lid - cz - wz, half - cx - wx, half + cx - wx, half - cy - wy, half + cy - wy) - 1e-6;
        continue;
      }
      if (down) low.push(owner);
      if (top) up = true;
      if (east) right = true;
      if (west) left = true;
      if (north) back = true;
      if (south) front = true;
    }
    for (const b of this.bodies) b.idle = !b.close;                                             // nothing on it is near anything
    const inOrder = (a, b) => a.n - b.n;                                                       // the order in which they were made
    low.sort(inOrder);
    for (const owner of turned.sort(inOrder)) this.letMeetBox(owner, owner.next);
    if (this.wanted) { for (const owner of this.wanted) this.shelf.takeDown(owner); this.wanted = null; }
    const wake = [up, right, left, back, front];                              // in the order of buildArena()
    for (let k = 0; k < faces.length; k++) {
      const face = faces[k];
      if (face.awake === wake[k]) continue;
      face.awake = wake[k];
      face.collider.setEnabled(wake[k]);
    }
  }

  /** Can anything on a body be near a face of the box? By the block round all of its shapes, a hair wider than each shape is asked for. */
  reaches({ pos: p, rot: r, stride, lo, hi }) {
    if (!lo) return false;
    const { half, lid } = this, { abs } = Math, spare = stride + SPARE + 1e-6;
    const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2, a = (hi[0] - lo[0]) / 2, b = (hi[1] - lo[1]) / 2, c = (hi[2] - lo[2]) / 2;
    const cz = p[2] + r[6] * x + r[7] * y + r[8] * z, wz = spare + abs(r[6]) * a + abs(r[7]) * b + abs(r[8]) * c;
    if (!(cz - wz >= 0 && cz + wz <= lid)) return true;                 // asked this way round, a number that is none counts as near
    const cx = p[0] + r[0] * x + r[1] * y + r[2] * z, wx = spare + abs(r[0]) * a + abs(r[1]) * b + abs(r[2]) * c;
    if (!(cx + wx <= half && cx - wx >= -half)) return true;
    const cy = p[1] + r[3] * x + r[4] * y + r[5] * z, wy = spare + abs(r[3]) * a + abs(r[4]) * b + abs(r[5]) * c;
    return !(cy + wy <= half && cy - wy >= -half);
  }

  letMeetBox(owner, near) {
    owner.near = near;
    const { collider } = owner;
    if (!collider.isValid()) return;
    if (near && owner.kept) (this.wanted ??= []).push(owner);
    const now = collider.collisionGroups(), want = (near ? now | GROUP.arena : now & ~GROUP.arena) >>> 0;
    if (want !== now) collider.setCollisionGroups(want);
  }

  // Each arena face is one plane: [normal pointing into the box, offset].
  planeOf(surface, at) {
    if (surface === 'floor') return [0, 0, 1, 0];
    if (surface === 'lid') return [0, 0, -1, -this.lid];
    if (at[0]) return [-Math.sign(at[0]), 0, 0, -this.half];
    return [0, -Math.sign(at[1]), 0, -this.half];
  }

  surfaceAt(owner, p) {
    if (owner.surface === 'floor' && this.ground) return this.ground;                 // concrete, in the yard (floor.js)
    if (owner.surface === 'wall' && p[2] < KICK_HEIGHT) return SURFACES.kick;
    return SURFACES[owner.surface];
  }

  addBody(options) {
    const body = new Body(this, options);
    body.born = this.time;
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    for (const c of body.shelved) this.dropCollider(c);
    for (let i = 0; i < body.rb.numColliders(); i++) this.owners.delete(body.rb.collider(i).handle);
    body.remove();
    this.bodies = this.bodies.filter((b) => b !== body);
  }

  /** → the collider, or null: a cut can leave a sliver so thin that the engine finds no solid in it. It has no shape then. */
  addCollider(desc, body, owner) {
    const shape = desc.shape.intoRaw();
    if (!shape) return null;
    shape.free();
    invalidate(body.rb);
    const collider = this.world.createCollider(desc.setDensity(0), body.rb);
    const block = blockOf(owner);
    const mine = { ...owner, body, collider, block, near: null, met: -1e9, kept: null, desc: null, n: this.made = (this.made ?? 0) + 1, until: 0 };
    this.owners.set(collider.handle, mine);
    body.owners.add(mine);
    body.idle = false;
    body.bits = null;
    if (owner.kind === 'item') { desc.shape = null; mine.desc = desc; body.pieces.add(mine); }
    body.far = Math.max(body.far, length(block.at) + length(block.half));
    body.spans(block);
    return collider;
  }

  // A collider goes with its body, and the engine breaks for good when it is asked about one that has gone.
  dropCollider(collider) {
    const owner = this.owners.get(collider.handle);
    owner?.body?.pieces.delete(owner);
    owner?.body?.owners.delete(owner);
    this.owners.delete(collider.handle);
    if (owner?.kept) { this.shelf.drop(collider); return; }
    if (collider.isValid()) {
      invalidate(owner?.body?.rb ?? collider.parent());
      this.world.removeCollider(collider, true);
    }
  }

  /** Every shape of a body, those on the shelf as well. */
  shapesOf({ rb, shelved }) {
    const out = [];
    for (let i = 0; i < rb.numColliders(); i++) out.push(rb.collider(i));
    for (const c of shelved) out.push(c);
    return out;
  }

  /** Gives all shapes of a body the groups that bitsOf(collider) says, or leaves one alone where that is nothing. */
  regroup(body, bitsOf) {
    for (const c of this.shapesOf(body)) { const bits = bitsOf(c); if (bits !== undefined) c.setCollisionGroups(bits); }
    body.bits = null;
  }

  /** The engine shall know every shape there is, from now on. */
  whole() { this.shelf ??= new Shelf(this); this.shelf.close(); }

  enable(collider, on) {
    if (collider.isValid()) collider.setEnabled(on);
  }

  /** These two pieces do not push each other for the next 50 ms (Contact.knock). */
  letBe(one, two) {
    for (const c of [one, two]) c.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
    this.apart.set(pairOf(one.handle, two.handle), this.time + 0.05);
  }

  step() {
    for (const b of this.bodies) { if (b.lent) b.foresee(); b.write(); }
    this.nearBox();
    if (this.shelf === undefined) this.shelf = this.owners.size >= MANY ? new Shelf(this) : null;
    this.shelf?.step();
    this.stepEngine();
    this.time += STEP;
    for (const b of this.bodies) { b.read(); if (b.stray) b.straighten(); }
  }

  /**
   * What world.step() does, without what comes after it there: it goes through every body, shape and joint once more, twice,
   * to see whether a soft body has torn and made new ones or lost some. There are no soft bodies here.
   */
  stepEngine() {
    const w = this.world;
    w.physicsPipeline.step(w.gravity, w.integrationParameters, w.islands, w.broadPhase, w.narrowPhase, w.bodies, w.colliders, w.softBodies, w.impulseJoints, w.multibodyJoints, w.ccdSolver, this.events, this.hooks);
  }

  free() {
    this.shelf?.free();
    this.events.free();
    this.world.free();
  }
}

const pairOf = (one, two) => (one < two ? `${one}|${two}` : `${two}|${one}`);

// A block round a shape, in the frame of its body. The true shape of a slow rotor is turned about its axis from step to
// step, so there it has to be wide enough for every angle.
function blockOf({ hull, spin, kind }) {
  if (kind !== 'posed') return { at: hull.centre, half: mul(sub(hull.max, hull.min), 0.5) };
  const r = length(sub(hull.centre, spin.at)) + hull.reach;
  return { at: spin.at, half: [r, r, r] };
}

/**
 * Does something with a box, a bout or a rig and gives its memory back. When it goes wrong, clearing up goes wrong too
 * as a rule, and what people need to hear is what went wrong first.
 */
export function using(thing, use) {
  let out;
  try {
    out = use(thing);
  } catch (error) {
    try { thing.free(); } catch { /* the first error is the one that counts */ }
    throw error;
  }
  thing.free();
  return out;
}

let ready = null;
export function initPhysics() {
  ready ??= RAPIER.init();
  return ready;
}

export { RAPIER };
