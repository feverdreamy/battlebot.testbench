// A compiled machine as plain data, so that it can go from one thread to another: a mech takes far longer to compile than an agent
// waits for a rehearsal. The solids of the kernel live in one thread only; their meshes go along, and the solids are made again from
// them on the other side, the same to the last digit.
const isObject = (x) => x !== null && typeof x === 'object';

// In full: every corner to the last digit, and what was marked on it. A cut into the copy then takes away what a cut into the original does, and
// the fight goes on the same; only the order in which its triangles are drawn may be another
const NOBODY = 0xffffffff;
function solidOut(solid) {
  const m = solid.getMesh64(), own = (id) => id !== 0 && id !== NOBODY, marks = [...new Set(m.runOriginalID ?? [])].filter(own).sort((a, b) => a - b);          // counted from 1, in their order: the numbers themselves are of this kernel
  return { numProp: m.numProp, v: Float64Array.from(m.vertProperties), i: Uint32Array.from(m.triVerts), from: Uint32Array.from(m.mergeFromVert ?? []), to: Uint32Array.from(m.mergeToVert ?? []),
    runs: Uint32Array.from(m.runIndex ?? []), marks: marks.length, ids: Uint32Array.from(m.runOriginalID ?? [], (id) => (own(id) ? 1 + marks.indexOf(id) : id)), faces: Uint32Array.from(m.faceID ?? []), precision: solid.getPrecision() };
}

function solidIn(s, { Manifold, Mesh, Mesh64 }) {
  if (!(s.v instanceof Float64Array)) { const mesh = new Mesh({ numProp: s.numProp, vertProperties: s.v, triVerts: s.i }); mesh.merge?.(); return new Manifold(mesh); }       // from before 25 December, as mech/compile.mjs may have some
  const first = s.marks ? Manifold.reserveIDs(s.marks) : 0, ids = s.ids.map((id) => (id && id !== NOBODY ? first + id - 1 : id));
  const mesh = new Mesh64({ numProp: s.numProp, vertProperties: s.v, triVerts: s.i, mergeFromVert: s.from, mergeToVert: s.to, ...(ids.length ? { runIndex: s.runs, runOriginalID: ids } : {}), ...(s.faces.length ? { faceID: s.faces } : {}) });
  const raw = new Manifold(mesh), solid = raw.withPrecision(s.precision);
  if (solid !== raw) raw.delete();
  return solid;
}

/** Everything of it that is not a function. */
export function pack(robot) {
  const seen = new Map();
  const copy = (v) => {
    if (typeof v === 'function') return undefined;
    if (!isObject(v)) return v;
    if (seen.has(v)) return seen.get(v);
    if (typeof v.getMesh === 'function') { const o = { $solid: solidOut(v) }; seen.set(v, o); return o; }
    if (ArrayBuffer.isView(v)) { const o = v.slice(); seen.set(v, o); return o; }
    const o = v instanceof Map ? new Map() : v instanceof Set ? new Set() : Array.isArray(v) ? [] : {};
    seen.set(v, o);
    if (v instanceof Map) for (const [k, x] of v) o.set(copy(k), copy(x));
    else if (v instanceof Set) for (const x of v) o.add(copy(x));
    else for (const k in v) o[k] = copy(v[k]);
    return o;
  };
  return copy(robot);
}

/** kernel: the Manifold module of this thread, { Manifold, Mesh, Mesh64 }. Works on what it is given. */
export function unpack(robot, kernel) {
  const seen = new Set(), made = new Map();
  const solid = (s) => { if (!made.has(s)) made.set(s, solidIn(s, kernel)); return made.get(s); };
  const wake = (v) => {
    if (!isObject(v) || seen.has(v) || ArrayBuffer.isView(v)) return;
    seen.add(v);
    for (const [k, x] of v instanceof Map ? [...v] : Object.entries(v)) {
      if (x?.$solid) { if (v instanceof Map) v.set(k, solid(x.$solid)); else v[k] = solid(x.$solid); } else wake(x);
    }
  };
  wake(robot);
  return robot;
}
