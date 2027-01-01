// Turns a short description of a component into a full catalogue entry, and draws it.
import { FORMS } from './forms/index.js';
import { Kit, boundsOf } from './kit.js';
import { MATERIALS } from './materials.js';

const tidy = (x) => Math.round(x * 100) / 100 + 0;
const point = (p) => p.map(tidy);

export const CLASS_SETS = { b: ['beetle'], bf: ['beetle', 'feather'], f: ['feather'], fh: ['feather', 'heavy'], h: ['heavy'],
  all: ['beetle', 'feather', 'heavy'] };

// kg of the robots each of those letters is meant for. Two neighbours overlap, so that there is something for every weight
// in between; what is meant for a heavyweight is all there is for a car as well, until the yard has its own.
const SUITS = { b: [0, 4], bf: [0.4, 30], f: [4, 45], fh: [6, 250], h: [40, Infinity], all: [0, Infinity] };

/*
 * def: { id, name, kind, classes (a key of CLASS_SETS, or suits: [from, to] in kg), mass, price, say, material, tough, shock, spec,
 *        shape: { form, ...dimensions in mm }, max: { port: amps } }
 * Everything that follows from the shape (size, ports, axis, mounting face, pins) is read from its form.
 */
export function component(def) {
  const { shape, max = {}, classes, ...rest } = def;
  const form = FORMS[shape.form];
  if (!form) throw new Error(`${def.id}: there is no form "${shape.form}".`);
  const [lo, hi] = form.box(shape);
  const axis = form.axis?.(shape) ?? null;
  const entry = {
    ...rest,
    classes: CLASS_SETS[classes] ?? classes ?? CLASS_SETS.all,
    suits: def.suits ?? SUITS[classes] ?? SUITS.all,
    size: point(hi.map((v, i) => v - lo[i])),
    box: [point(lo), point(hi)],
    spec: def.spec ?? {},
    ports: portsOf(form, shape, max),
    axis: axis && { ...axis, at: point(axis.at), length: tidy(axis.length) },
    shape,
  };
  const mount = form.mount?.(shape);
  if (mount) entry.mount = mount;
  const pins = form.pins?.(shape);
  if (pins) entry.pins = { base: point(pins.base), tip: point(pins.tip) };
  return entry;
}

function portsOf(form, shape, max) {
  const out = {};
  for (const [name, port] of Object.entries(form.ports?.(shape) ?? {})) {
    out[name] = { ...port, at: point(port.at), padsAt: port.padsAt?.map(point), max: max[name] ?? max.all ?? null };
  }
  return out;
}

// ---- solids -------------------------------------------------------------------------------------

const drawn = new WeakMap();                  // wasm module -> Map(shape as text -> solid)
const MOST_DRAWN = 60;                        // the whole shop would be some hundred MB

/*
 * The solid of an entry, in its own frame, in mm. The caller owns the answer and may delete it.
 *   opts: { extend: mm a ram's rod is out }
 */
export function drawEntry(entry, wasm, opts = {}) {
  if (!drawn.has(wasm)) drawn.set(wasm, new Map());
  const known = drawn.get(wasm);
  const key = JSON.stringify([entry.shape, opts]);
  const solid = known.get(key) ?? draw(entry.shape, wasm, opts);
  known.delete(key);
  known.set(key, solid);
  if (known.size > MOST_DRAWN) {
    const [oldest, old] = known.entries().next().value;
    known.delete(oldest);
    old.delete();
  }
  return solid.translate(0, 0, 0);
}

function draw(shape, wasm, opts) {
  const form = FORMS[shape.form];
  const kit = new Kit(wasm);
  try {
    return kit.finish(form.build(kit, shape, form.tint(shape), opts));
  } finally {
    kit.free();
  }
}

export const hullsFor = (entry) => FORMS[entry.shape.form].hulls(entry.shape).map((hull) => hull.map(point));

// Distinct looks of an entry, the largest part of it first.
export function tintsFor(entry) {
  const form = FORMS[entry.shape.form];
  const seen = new Set();
  return Object.values(form.tint(entry.shape)).filter(({ look, colour }) => {
    const key = `${look} ${colour}`;
    return !seen.has(key) && seen.add(key);
  }).map(({ look, colour }) => ({ look, colour: colour ?? null }));
}

export { boundsOf, MATERIALS };
