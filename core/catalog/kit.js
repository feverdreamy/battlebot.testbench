// Small tools for drawing component solids with Manifold. Everything is in mm, in the component's own frame,
// with shafts, wheels and bearings along local Y.
//
// Every solid a form makes is registered with a tint. Manifold remembers which original each triangle came from,
// through unions, holes, cuts and moves, so tintsOf(mesh) can still say "this triangle is copper" after a fight.

const { PI, cos, sin } = Math;

export const circle = (r, n = 24, cx = 0, cy = 0, phase = 0) => Array.from({ length: n }, (_, i) => {
  const a = phase + (2 * PI * i) / n;
  return [cx + r * cos(a), cy + r * sin(a)];
});

// A round shaft with a flat ground on its +z side, for set screws.
export function dShape(r, n = 12, flat = 0.8) {
  return circle(r, n).map(([x, z]) => [x, Math.min(z, r * flat)]);
}

// Rectangle with cut corners, centred.
export function plate(w, h, c = 0, cx = 0, cy = 0) {
  const x = w / 2;
  const y = h / 2;
  const points = c > 0
    ? [[x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c], [-x + c, -y], [x - c, -y]]
    : [[x, -y], [x, y], [-x, y], [-x, -y]];
  return points.map(([a, b]) => [a + cx, b + cy]);
}

// Slice of a ring: used for the openings between spokes.
export function sector(ro, ri, from, to, steps = 3) {
  const arc = (r, a, b) => Array.from({ length: steps }, (_, i) => {
    const t = a + ((b - a) * i) / (steps - 1);
    return [r * cos(t), r * sin(t)];
  });
  return [...arc(ro, from, to), [ri * cos(to), ri * sin(to)], [ri * cos(from), ri * sin(from)]];
}

export function openings(n, ro, ri, spoke, steps = 3, phase = 0) {
  return Array.from({ length: n }, (_, i) => {
    const mid = phase + (2 * PI * (i + 0.5)) / n;
    const half = PI / n - spoke / (ro + ri);
    return sector(ro, ri, mid - half, mid + half, steps);
  });
}

export const spread = (n, r, phase = 0) => circle(r, n, 0, 0, phase);

// Coordinates (u, v, height) of a flat outline pushed along an axis. All three keep handedness.
const FRAMES = {
  y: (at) => [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, at, 0, 1],      // u = x, v = z, starts at the high end
  x: (at) => [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, at, 0, 0, 1],       // u = y, v = z
  z: (at) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, at, 1],       // u = x, v = y
};

const registry = new WeakMap();     // wasm module -> Map(original id -> tint)

export class Kit {
  constructor(wasm) {
    this.wasm = wasm;
    this.M = wasm.Manifold;
    this.C = wasm.CrossSection;
    this.trash = [];
  }

  keep(thing) {
    this.trash.push(thing);
    return thing;
  }

  free() {
    for (const thing of this.trash) thing.delete();
    this.trash = [];
  }

  // Push one or more outlines (the first is the outside, the rest are holes) along an axis from a to b.
  // It starts 4 microns early, so that pieces stacked face to face always grow together into one solid.
  prism(outlines, a, b, { axis = 'y', twist = 0, steps = 0, taper = 1 } = {}) {
    const loops = typeof outlines[0][0] === 'number' ? [outlines] : outlines;
    const flat = this.keep(this.C.evenOdd(loops));
    const from = a - 0.004;
    const raw = this.keep(this.M.extrude(flat, b - from, steps, twist, taper));
    return this.keep(raw.transform(FRAMES[axis](axis === 'y' ? b : from)));
  }

  rod(r, a, b, { axis = 'y', n = 24, u = 0, v = 0, phase = 0 } = {}) {
    return this.prism(circle(r, n, u, v, phase), a, b, { axis });
  }

  tube(ro, ri, a, b, { axis = 'y', n = 24, u = 0, v = 0 } = {}) {
    return this.prism([circle(ro, n, u, v), circle(ri, n, u, v)], a, b, { axis });
  }

  // Box from corner to corner, with the four long edges along `axis` cut by c.
  block(min, max, c = 0, axis = 'z') {
    const [i, j, k] = { x: [1, 2, 0], y: [0, 2, 1], z: [0, 1, 2] }[axis];
    const outline = plate(max[i] - min[i], max[j] - min[j], c, (max[i] + min[i]) / 2, (max[j] + min[j]) / 2);
    return this.prism(outline, min[k], max[k], { axis });
  }

  // Turned part: profile is [[radius, height], ...] and closes along the axis by itself.
  lathe(profile, n = 24, axis = 'y') {
    const flat = this.keep(this.C.evenOdd([profile]));
    const raw = this.keep(this.M.revolve(flat, n));
    if (axis === 'z') return raw;
    return this.keep(axis === 'y' ? raw.rotate(-90, 0, 0) : raw.rotate(0, 90, 0));
  }

  ball(r, at, n = 8) {
    const raw = this.keep(this.M.sphere(r, n));
    return this.move(raw, ...at);
  }

  // Round (or n-sided) bar along a path. closed joins the last ring to the first.
  pipe(path, r, n = 6, { closed = false, phase = 0 } = {}) {
    const count = path.length;
    const verts = [];
    const tris = [];
    let side = null;
    for (let i = 0; i < count; i++) {
      const before = path[closed ? (i + count - 1) % count : Math.max(0, i - 1)];
      const after = path[closed ? (i + 1) % count : Math.min(count - 1, i + 1)];
      const t = unit(sub(after, before));
      side = side ? unit(sub(side, scale(t, dot(side, t)))) : unit(across(t));
      const up = cross(t, side);
      // Widen rings at corners so that the bar keeps its thickness.
      const into = i > 0 || closed ? unit(sub(path[i], before)) : t;
      const wide = 1 / Math.max(0.6, dot(into, t));
      for (let k = 0; k < n; k++) {
        const a = phase + (2 * PI * k) / n;
        const p = add(scale(side, r * wide * cos(a)), scale(up, r * wide * sin(a)));
        verts.push(...add(path[i], p));
      }
    }
    const rings = closed ? count : count - 1;
    for (let i = 0; i < rings; i++) {
      for (let k = 0; k < n; k++) {
        const a = i * n + k;
        const b = i * n + ((k + 1) % n);
        const c = ((i + 1) % count) * n + k;
        const d = ((i + 1) % count) * n + ((k + 1) % n);
        tris.push(a, b, d, a, d, c);
      }
    }
    if (!closed) {
      const last = (count - 1) * n;
      for (let k = 1; k < n - 1; k++) tris.push(0, k + 1, k, last, last + k, last + k + 1);
    }
    return this.mesh(verts, tris);
  }

  mesh(verts, tris) {
    const mesh = new this.wasm.Mesh({
      numProp: 3, vertProperties: Float32Array.from(verts), triVerts: Uint32Array.from(tris),
    });
    return this.keep(new this.M(mesh));
  }

  move(solid, x = 0, y = 0, z = 0) {
    return this.keep(solid.translate(x, y, z));
  }

  turn(solid, x = 0, y = 0, z = 0) {
    return this.keep(solid.rotate(x, y, z));
  }

  add(...solids) {
    return this.keep(this.M.union(solids.flat()));
  }

  cut(solid, ...tools) {
    const list = tools.flat();
    if (!list.length) return solid;
    return this.keep(solid.subtract(list.length === 1 ? list[0] : this.add(list)));
  }

  both(a, b) {
    return this.keep(a.intersect(b));
  }

  // pieces: [{ solid | solids, tint: {look, colour, moves} }] -> one solid whose triangles remember their tint
  finish(pieces) {
    const tints = tintsFor(this.wasm);
    const marked = pieces.map(({ solid, tint }) => {
      const one = this.keep((Array.isArray(solid) ? this.add(solid) : solid).asOriginal());
      tints.set(one.originalID(), tint);
      return one;
    });
    return marked.length === 1 ? marked[0].translate(0, 0, 0) : this.M.union(marked);
  }
}

function tintsFor(wasm) {
  if (!registry.has(wasm)) registry.set(wasm, new Map());
  return registry.get(wasm);
}

/** The tint an original id stands for, if anybody gave it one. */
export const tintAt = (wasm, id) => tintsFor(wasm).get(id);

// One id for each look, colour and piece of a home-made part (pieces.js), for as long as the program runs
const tags = new WeakMap();

export function tagFor(wasm, { look = null, colour = null, piece = 0 }) {
  if (!tags.has(wasm)) tags.set(wasm, new Map());
  const mine = tags.get(wasm);
  const key = `${look}|${colour}|${piece}`;
  if (!mine.has(key)) {
    const id = wasm.Manifold.reserveIDs(1);
    tintsFor(wasm).set(id, { look, colour, moves: null, piece });
    mine.set(key, id);
  }
  return mine.get(key);
}

/*
 * What each stretch of triangles in a mesh is made of, for solids that came from the catalogue, whatever has
 * been done to them since, and for home-made parts with paint or a joined piece on them. mesh = solid.getMesh().
 * Returns [{ from, to, look, colour, moves }] in triangle numbers, in order and without gaps; entries without a look
 * are fresh cuts or the bare material of the part.
 *   moves: 'spin' (turns with the output shaft: bells, shafts, gears), 'slide' (a ram's rod), or null
 */
export function tintsOf(mesh, wasm) {
  const tints = tintsFor(wasm);
  const ids = mesh.runOriginalID ?? [];
  const index = mesh.runIndex ?? [0, mesh.triVerts.length];
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    const from = index[i] / 3;
    const to = index[i + 1] / 3;
    if (to <= from) continue;
    const tint = tints.get(ids[i]) ?? { look: null, colour: null, moves: null };
    const last = out.at(-1);
    if (last && last.look === tint.look && last.colour === tint.colour && last.moves === tint.moves) last.to = to;
    else out.push({ from, to, look: tint.look, colour: tint.colour ?? null, moves: tint.moves ?? null });
  }
  return out;
}

// ---- vectors -------------------------------------------------------------------
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => scale(a, 1 / (Math.hypot(...a) || 1));
const across = (t) => (Math.abs(t[2]) < 0.9 ? cross(t, [0, 0, 1]) : cross(t, [1, 0, 0]));

// A bend from one direction to another as a few points, for leads and hooks.
export function arcPath(centre, r, from, to, steps, u, v) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return add(centre, add(scale(u, r * cos(a)), scale(v, r * sin(a))));
  });
}

// ---- collision hulls (points in mm) ------------------------------------------------
export function cylHull(r, a, b, { axis = 'y', n = 16, u = 0, v = 0 } = {}) {
  const place = { y: (p, h) => [p[0], h, p[1]], x: (p, h) => [h, p[0], p[1]], z: (p, h) => [p[0], p[1], h] }[axis];
  return circle(r, n, u, v).flatMap((p) => [place(p, a), place(p, b)]);
}

export function boxHull(min, max) {
  const out = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}

export function boundsOf(hulls) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of hulls.flat()) for (let i = 0; i < 3; i++) {
    min[i] = Math.min(min[i], p[i]);
    max[i] = Math.max(max[i], p[i]);
  }
  return [min, max];
}

// ---- tints ----------------------------------------------------------------------------
export const TINT = {
  steel: { look: 'steel-ground', colour: null },
  bright: { look: 'steel-stainless', colour: null },
  black: { look: 'steel-scale', colour: null },
  alu: { look: 'aluminium', colour: null },
  brass: { look: 'brass', colour: null },
  copper: { look: 'brass', colour: '#b5652b' },
  solder: { look: 'steel-stainless', colour: '#c9ccd0' },
  rubber: { look: 'rubber', colour: null },
  plastic: { look: 'abs', colour: '#1e1f22' },
  white: { look: 'nylon', colour: '#e9e6dd' },
  red: { look: 'rubber', colour: '#c2261d' },
  blackwire: { look: 'rubber', colour: '#17181a' },
  yellow: { look: 'rubber', colour: '#e0b01c' },
  blue: { look: 'rubber', colour: '#2559b8' },
  orange: { look: 'rubber', colour: '#dd6a1a' },
  pcb: { look: 'fibreglass', colour: '#173f2c' },
  pcbBlack: { look: 'fibreglass', colour: '#16181c' },
  chip: { look: 'abs', colour: '#101114' },
};
export const spin = (tint) => ({ ...tint, moves: 'spin' });
export const slide = (tint) => ({ ...tint, moves: 'slide' });
export const PHASES = [TINT.blackwire, TINT.red, TINT.yellow];
