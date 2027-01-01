// A part made by hand, one step after another, as at a bench.
//
//   craft(spec, { materials, parts })  → the same result as runPart() in cad.js, and also
//       stages    [{ n, do, say, mesh, volume, spec: { material } }]: the piece after every step
//       step      on failure: number of the step that did not work. `stages` holds what went well
//       price     $ for the stock and the work (left out for printed parts: they are paid by volume)
//       material  id of the material as it is now (heat treatment makes a new one, see below)
//       hrc, threads, seams, bends, cracks, colour, paint, edges    what the steps left behind
//       joined    [{ n, id, material, row, solid, measured, seams }]: pieces that were joined on, or hang on a cracked bend, and what
//                 holds them (core/pieces.js), rest: { solid, measured } without them. They are part of the solid too
//       sound     share of the toughness that is left where the sheet tore
//     Paint and the looks of joined pieces are marked on the solid itself, triangle by triangle (tintsOf in the catalogue).
//     spec.steps are applied in order to what spec.code draws, or to stock. Taking the last step off
//     again is an undo and costs nothing: the piece after every step is remembered for a while.
//   CRAFT_REFERENCE                    the steps on one page, for the manual
//   tempered(material, hrc)            the material row after heat treatment
//
// Nothing here refuses bad workmanship that a shop could do. A bend that is too tight cracks, a much
// too tight one snaps, a stamping that is too deep tears. Only what cannot be done at all (a drill
// that misses, a piece that floats in the air) is an error, because there is no result to show.
//
// Heat treatment: robots look materials up by id, so a hardened piece needs a row of its own. It is
// added to the shared MATERIALS table as 's7@58' (not for sale: stock false).

import { createHash } from 'node:crypto';
import {
  wasm, meshOf, measure, featureEdges, Bvh, segments, vector, letterOutlines, solidOfMesh,
} from './geometry.js';
import {
  runShape, runPart, finishPart, inspectSolid, materialOf, registerMaterial, nearestName, breakEdges, drillBit, pointAlong,
} from './cad.js';
import { allowance } from './cad-prelude.js';
import { stamp, coated, burnt, sprayed, follow, piecesIn, weldKeeps, lasting } from './pieces.js';
import { priceOf, piecePrice, seamPrice } from './price.js';
import { GRIT, MADE } from './edge.js';

const { plus, minus, times, dot, cross, unit, length } = vector;
const DEG = Math.PI / 180;
const MOST_STEPS = 200;
const MOST_TIME = 15000;            // ms for all new steps together
const REACH = 5000;                 // mm, longer than any part

export const CRAFT_REFERENCE = `
Steps, in any order and as many as you like (up to ${MOST_STEPS}). at is [x, y, z]; [x, y] means on the top face there.
Directions are [x, y, z] or '+x' '-x' '+y' '-y' '+z' '-z'. 2D code and 3D code are the drawing language of part code.
{do: 'stock', shape, size, axis}   what it starts from (a part with code starts from its code). Centred on the origin
     plate | sheet [x, y, thickness]   block | bar [x, y, z]   round [d, length]   tube [d, wall, length]
     box-tube [w, h, wall, length]   angle [w, h, t, length]   channel [w, h, t, length]     long ones lie along y (axis: 'x' | 'y' | 'z')
{do: 'saw', at, normal}            a flat cut through at. Everything on the side the arrow points to comes off. keep: 'both' only parts it
{do: 'cut', shape: '2D code' | [[x, y], …], at, rot, dir}   a hole of that outline through the thickness. keep: 'inside' cuts the outline out
{do: 'drill', at (or a list), dir, d, depth, tap: 'M5', countersink: true | d, counterbore: {d, depth}}   d: 'M5' is its clearance hole
{do: 'mill', shape: '3D code', at, rot}   takes that solid away. keep: 'inside' leaves only what is inside it
{do: 'turn', profile: '2D code' | [[radius, along], …], axis: 'y', at}   on the lathe: nothing sticks out of the turned profile
     A list is a closed outline: begin and end it at radius 0 for a solid piece, [[0, -30], [15, -30], [8, 30], [0, 30]]. Off the axis it leaves a bore
{do: 'bend', line: [[x, y], [x, y]], angle, radius, move: [x, y]}   folds the smaller side up (negative: down), or the side with move on it.
     radius is on the inside, the line is the middle of the bend. With points [x, y, z] the line can lie on a side that
     is folded up already, and positive bends towards the face the points are on. Cut corners out before folding a box
{do: 'roll', radius, axis: 'y'}    curls the whole sheet round that axis, up at the ends (radius below 0: down)
{do: 'grind', edge, angle, width, both, grit}   a bevel at that angle to the broad face. Without width it goes down to a sharp edge.
     grit 60 (usual) leaves the edge 0.05 mm round, 220 leaves 0.02. What nobody grinds is as the saw left it: 0.35 mm
{do: 'hone', edge, grit}           sharpens an edge that is there already and changes no shape: 0.005 mm round, or what the grit you name leaves
{do: 'round' | 'file', r, edge}    {do: 'chamfer', c, edge}   outside edges, all of them unless you say which
     edge: [[x, y, z], [x, y, z]] | one point | 'all' | '+x' … for all edges on that side
{do: 'join', shape: '3D code' | part: id | stock: 'tube', size: […], at, rot, how: 'weld' | 'glue' | 'braze', bead, material, name}
     they must touch. The piece keeps its own material (material: 's7', or that of the part) and is torn off when the seam gives.
     Weld joins metals of one family; between steel and aluminium only braze, glue or bolts hold. Glue holds 18 MPa at best
{do: 'heat', hrc}                  steel only. Harder bites better and chips sooner, softer bends without cracking. Burns paint and glue away
{do: 'engrave', text | shape, size, at, depth, face: '+z', rot, raised}   size is the height of the letters
{do: 'press', shape: '2D code', at, depth, slope}   stamps that area down (negative: up): dishes, ribs, louvres. Too deep tears the sheet
{do: 'paint', colour, mask: '2D code', at, dir, rot}   all of it, or what shows through the mask when sprayed along dir (from above).
     colour is '#rrggbb', or base, accent or trim of the robot's paint. What is cut or joined on later is bare
{do: 'code', code: '…'}            anything else, in the language of part code. piece (or it) is the solid so far, with every method a solid
     has: piece.sub(…), .add(…), .and(…), .move(…), .turn(…), .mirror(…), and its box as piece.size, piece.min, piece.max. End with the new
     solid: 'const [x] = piece.size; return piece.sub(box(40, 30, 50).move(x / 2, 0, 0))'
Undo by leaving off the last step.`.trim();

// ------------------------------------------------------------------------------------ the bench

// The piece in hand. Everything made on the way is thrown away at the end of the step.
class Bench {
  constructor(solid, state, options) {
    this.solid = solid;
    this.state = state;
    this.options = options;
    this.scrap = new Set();
    this.notes = [];
    this.carry = null;            // where a fold, a roll or a press took whatever lies in the piece: solid → solid
    this.byMarks = false;         // code may have moved the piece: the marks on it tell where to
  }

  keep(object) {
    this.scrap.add(object);
    return object;
  }

  // Puts a new piece on the bench
  put(solid) {
    this.keep(solid);
    this.solid = solid;
  }

  note(say) {
    this.notes.push(say);
  }

  set(changes) {
    this.state = { ...this.state, ...changes };
  }

  add(list, ...entries) {
    this.set({ [list]: [...this.state[list], ...entries] });
  }

  charge(dollars) {
    this.set({ price: this.state.price + dollars });
  }

  get material() {
    return this.state.row;
  }

  box() {
    const { min, max } = this.solid.boundingBox();
    return { min, max, size: minus(max, min) };
  }

  clean(except) {
    for (const object of this.scrap) if (object !== except) object.delete();
    this.scrap.clear();
  }
}

const EMPTY = {
  threads: [], seams: [], bends: [], cracks: 0, paint: [], colour: null, notes: [], price: 0, extra: 0, milled: false, thickness: null,
  joined: [], count: 0, marked: false, sound: 1, edges: [],
};

// The piece after a list of steps, so that adding or undoing one does not repeat the others
const MOST_KEPT = 80;
const kept = new Map();

function remember(key, entry) {
  kept.set(key, entry);
  if (kept.size <= MOST_KEPT) return;
  const [oldest, old] = kept.entries().next().value;
  kept.delete(oldest);
  old.solid?.delete();
}

function recall(key) {
  const entry = kept.get(key);
  if (!entry) return null;
  kept.delete(key);
  kept.set(key, entry);
  return entry;
}

const hash = (value) => createHash('sha1').update(JSON.stringify(value)).digest('base64url');

export function craft(spec, options = {}) {
  const name = spec.name ?? spec.id ?? 'part';
  const row = materialOf(spec.material, options.materials);
  const stages = [];
  const logs = [];
  const wrong = (error, extra = {}) => ({
    ok: false, error, line: null, logs, name, process: null, solid: null, notes: [], stages, step: null, ...extra,
  });
  const steps = [spec.steps].flat().filter(Boolean);
  if (steps.length > MOST_STEPS) return wrong(`the part has ${steps.length} steps, the most is ${MOST_STEPS}. Put several cuts into one code step`);

  let key = hash([spec.code ?? null, spec.thickness ?? null, row, options.begin?.key ?? null]);
  let now = recall(key);
  if (!now) {
    const first = start(spec, row, options);
    if (first.error) return wrong(first.error, { line: first.line, logs: first.logs });
    now = first;
    remember(key, now);
  }
  logs.push(...now.logs);
  const spent = allowance(MOST_TIME);
  for (let k = 0; k < steps.length; k++) {
    const place = `step ${k + 1} (${typeof steps[k]?.do === 'string' ? steps[k].do : 'unnamed'})`;
    key = hash([key, steps[k], steps[k]?.part ? options.parts?.[steps[k].part] : 0]);
    let next = recall(key);
    if (!next) {
      if (spent()) return wrong(`${place}: the steps take longer than ${MOST_TIME / 1000} s together. Use fewer or simpler ones`, { step: k + 1 });
      next = perform(steps[k], now, k + 1, spec, options);
      if (next.error) return wrong(`${place}: ${next.error}`, { step: k + 1, line: next.line ?? null, logs: [...logs, ...(next.logs ?? [])] });
      remember(key, next);
    }
    now = next;
    logs.push(...now.logs);
    stages.push(now.stage);
  }
  if (!now.solid) return wrong('there is nothing on the bench. Start with stock, for example {do: \'stock\', shape: \'plate\', size: [200, 80, 6]}');
  return finish(spec, now, { name, logs, stages, row });
}

// What is on the bench before the first step
function start(spec, row, { materials, begin }) {
  // a bought part that is worked on (core/worked.js) is there already
  if (begin) return { solid: begin.solid(), state: { ...EMPTY, row, id: spec.material, milled: true }, logs: [] };
  if (!spec.code?.trim?.()) return { solid: null, state: { ...EMPTY, row, id: spec.material }, logs: [] };
  const made = runShape(spec.code);
  if (!made.ok) return made;
  try {
    const part = finishPart(spec, made, { materials });
    const state = { ...EMPTY, row, id: spec.material, notes: made.notes, thickness: part.thickness, milled: !part.flat };
    state.price = stockPrice(part.solid.boundingBox(), row) + (part.flat ? 4 : 14);
    return { solid: part.solid, state, logs: made.logs };
  } catch (e) {
    return { error: e.message, line: null, logs: made.logs };
  }
}

function perform(step, now, n, spec, options) {
  const bench = new Bench(now.solid, now.state, { ...options, spec });
  bench.logs = [];
  let result = null;
  try {
    const [does, given] = readStep(step);
    if (!bench.solid && !STARTS.has(does)) {
      throw new Error('there is nothing on the bench yet. Start with stock, for example {do: \'stock\', shape: \'plate\', size: [200, 80, 6]}, or give the part some code');
    }
    const say = DO[does](bench, given);
    const { solid } = bench;
    if (bench.carry && now.state.edges.length) carryEdges(bench, now.state.edges.length);
    if (solid.status() !== 'NoError' || solid.isEmpty() || solid.volume() < 0.01) throw new Error('nothing is left of the piece after this');
    result = solid === now.solid ? solid.translate([0, 0, 0]) : bench.state.marked ? tidyMarked(bench, solid, now.solid) : tidyUp(bench, solid);
    const where = `step ${n} (${step.do})`;
    const state = { ...bench.state, notes: [...bench.state.notes, ...bench.notes.map((s) => `${where}: ${s}`)] };
    const sentences = [say, ...bench.notes].filter(Boolean).map((l) => l[0].toUpperCase() + l.slice(1));
    const stage = {
      n, do: step.do, say: sentences.join('. '), mesh: meshOf(result), volume: result.volume() / 1000, spec: { material: state.id },
    };
    return { solid: result, state, logs: bench.logs, stage };
  } catch (e) {
    result?.delete();
    const engine = e.name === 'ManifoldError' || e.name === 'RuntimeError';
    const error = engine ? 'the shape could not be worked out like this. Check for zero sizes' : e.message;
    return { error, line: e.line ?? null, logs: [...bench.logs, ...(e.logs ?? [])] };
  } finally {
    // the piece from before this step belongs to the memory above
    bench.scrap.delete(now.solid);
    bench.clean(result);
  }
}

// A fold takes the ground edges on its side along: two specks of metal for each, where it ends.
function carryEdges(bench, many) {
  const { Manifold } = wasm();
  const go = (p) => {
    // A speck on a corner sticks out of the piece by three quarters, and those stay behind: where it went is where the rest is.
    const went = bench.keep(bench.carry(bench.keep(Manifold.cube([0.02, 0.02, 0.02], true).translate(p)))).decompose().map((bit) => {
      const { min, max } = bench.keep(bit).boundingBox();
      return min.map((x, k) => (x + max[k]) / 2);
    });
    return (went.sort((q, r) => length(minus(r, p)) - length(minus(q, p)))[0] ?? p).map(tidy);
  };
  bench.set({ edges: bench.state.edges.map((e, k) => (k < many ? { ...e, a: go(e.a), b: go(e.b) } : e)) });
}

// Merges leftovers of cutting that are far below what a machine can do
function tidyUp(bench, solid) {
  let out = bench.keep(bench.keep(solid.asOriginal()).simplify(0.004));
  if (out.isEmpty()) out = solid;
  for (let off = 0.02; out.numTri() > 38000 && off < 0.3; off *= 1.6) out = bench.keep(out.simplify(off));
  if (out.numTri() > 40000) throw new Error(`the piece has ${out.numTri()} triangles now, the most is 40000. Use fewer or coarser shapes`);
  return out;
}

// The same for a piece with paint or joined pieces on it, which have to stay where they are
function tidyMarked(bench, solid, was) {
  const { carry, byMarks: byTag } = bench;
  const joined = follow(bench.state.joined, was, solid, { carry, byTag });
  bench.set({ joined });
  let out = bench.keep(stamp(solid, { pieces: joined }));
  for (let off = 0.02; out.numTri() > 38000 && off < 0.3; off *= 1.6) out = bench.keep(out.simplify(off));
  if (out.numTri() > 40000) throw new Error(`the piece has ${out.numTri()} triangles now, the most is 40000. Use fewer or coarser shapes`);
  return out;
}

function finish(spec, { solid, state }, { name, logs, stages, row }) {
  const { Manifold } = wasm();
  const notes = [...state.notes];
  const print = !!row.process?.includes('print') && !row.process.includes('mill');
  const own = Manifold.union([solid]);
  const { joined, rest } = piecesIn(own, state.row, state.joined) ?? { joined: [], rest: null };
  return {
    ok: true, error: null, line: null, step: null, logs, name, notes, stages, flat: false, outline: null,
    process: print ? 'print' : state.milled ? 'mill' : 'cut', thickness: state.thickness,
    material: state.id, hrc: state.hrc ?? null, threads: state.threads, seams: state.seams, bends: state.bends, cracks: state.cracks,
    edges: state.edges, joined, rest, marked: state.marked, sound: state.sound, extra: state.extra,
    colour: state.colour, paint: state.paint, ...(print ? {} : { price: Math.round((state.price + state.extra) * 100) / 100 }),
    ...inspectSolid(own, notes),
  };
}

// ---------------------------------------------------------------------------- reading what was asked

const ALSO = {
  fold: 'bend', hole: 'drill', bore: 'drill', fillet: 'round', sand: 'round', deburr: 'round', bevel: 'grind', sharpen: 'grind', whet: 'hone', temper: 'heat',
  harden: 'heat', lathe: 'turn', stamp: 'press', color: 'paint', emboss: 'engrave', slice: 'saw', add: 'join', remove: 'mill', pocket: 'mill',
};
const HOW = { weld: 'weld', glue: 'glue', braze: 'braze', solder: 'braze' };

function readStep(step) {
  if (!step || typeof step !== 'object' || Array.isArray(step)) throw new Error(`a step is an object such as {do: 'drill', at: [0, 0], d: 6}, got ${JSON.stringify(step)}`);
  if (step.do && typeof step.do !== 'string') {
    throw new Error(`do is one word such as 'drill', and here it is ${Array.isArray(step.do) ? `a list of ${step.do.length}` : 'an object'}. The steps are a list of their own: [{do: 'stock', shape: 'plate', size: [200, 80, 6]}, {do: 'drill', at: [40, 0], d: 6}]`);
  }
  const word = String(step.do ?? '').toLowerCase().trim();
  if (!word) throw new Error(`say what to do: do: ${Object.keys(DO).map((k) => `'${k}'`).join(', ')}`);
  if (Object.hasOwn(HOW, word)) return ['join', { ...step, how: HOW[word] }];
  if (word === 'tap') return ['drill', { ...step, tap: step.tap ?? step.size ?? step.d }];
  if (word === 'emboss') return ['engrave', { raised: true, ...step }];
  const does = Object.hasOwn(DO, word) ? word : ALSO[word];
  if (does) return [does, step];
  const near = nearestName(word, [...Object.keys(DO), ...Object.keys(ALSO)]);
  throw new Error(`there is no step "${step.do}"${near ? `, did you mean ${near}?` : ''}. The steps are ${Object.keys(DO).join(', ')}`);
}

const AXIS = {
  x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], up: [0, 0, 1], down: [0, 0, -1], top: [0, 0, 1], bottom: [0, 0, -1],
  front: [1, 0, 0], back: [-1, 0, 0], left: [0, 1, 0], right: [0, -1, 0],
};

function direction(value, what, otherwise) {
  if (value === undefined || value === null) return otherwise;
  if (typeof value === 'string') {
    const m = /^([+-]?)\s*([a-z]+)$/.exec(value.toLowerCase().trim());
    if (m && AXIS[m[2]]) return times(AXIS[m[2]], m[1] === '-' ? -1 : 1);
  }
  if (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) && length(value) > 1e-9) return unit(value);
  throw new Error(`${what} must be a direction such as [0, 0, -1] or '-z', got ${JSON.stringify(value)}`);
}

function point(value, what, otherwise) {
  if (value === undefined || value === null) return otherwise;
  if (Array.isArray(value) && (value.length === 2 || value.length === 3) && value.every((x) => typeof x === 'number' && Number.isFinite(x))) return value;
  throw new Error(`${what} must be [x, y, z] in mm, got ${JSON.stringify(value)}`);
}

const solidPoint = (value, what, otherwise = [0, 0, 0]) => {
  const p = point(value, what, otherwise);
  return p.length === 2 ? [...p, 0] : p;
};

function number(value, what, { from = -Infinity, to = Infinity, or } = {}) {
  if (value === undefined || value === null || value === '') {
    if (or !== undefined) return or;
    throw new Error(`${what} is missing`);
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < from || n > to) {
    const range = from > -Infinity && to < Infinity ? `between ${from} and ${to}` : from > -Infinity ? `${from} or more` : `${to} or less`;
    throw new Error(`${what} must be a number ${from === -Infinity && to === Infinity ? '' : range}, got ${JSON.stringify(value)}`.replace(/ +,/, ','));
  }
  return n;
}

const mm = (n) => `${Math.round(n * 100) / 100} mm`;
const spot = (p) => `[${p.map((n) => Math.round(n * 10) / 10 + 0).join(', ')}]`;
const reaches = ({ min, max }) => ['x', 'y', 'z'].map((a, j) => `${a} ${Math.round(min[j] * 10) / 10} to ${Math.round(max[j] * 10) / 10}`).join(', ');

// Runs a drawing given with a step
function drawing(bench, code, what, extra = {}) {
  if (Array.isArray(code) && code.length > 2 && code.every((p) => Array.isArray(p) && p.length === 2)) code = `poly(${JSON.stringify(code)})`;
  if (typeof code !== 'string') throw new Error(`${what} is missing. Give it as drawing code in a string, for example '${what === 'shape' ? 'circle(10)' : 'rect(20, 10)'}'`);
  const made = runShape(code, extra);
  bench.logs.push(...(made.logs ?? []));
  if (!made.ok) throw Object.assign(new Error(made.error), { line: made.line });
  bench.keep(made.flat ?? made.solid);
  (made.notes ?? []).forEach((n) => bench.note(n));
  return made;
}

function flatDrawing(bench, code, what) {
  const { flat, solid } = drawing(bench, code, what);
  if (solid) throw new Error(`${what} is a solid here, but this step needs a flat outline. Leave out .extrude(…), or use mill`);
  return flat;
}

// ----------------------------------------------------------------------------------- small helpers

// Moves a solid from a frame of its own (columns x, y, z, origin o) to where that frame is, or back
const matrixOf = ({ x, y, z, o }) => [...x, 0, ...y, 0, ...z, 0, ...o, 1];
const toWorld = (bench, solid, f) => bench.keep(solid.transform(matrixOf(f)));
function toFrame(bench, solid, { x, y, z, o }) {
  const back = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, o), -dot(y, o), -dot(z, o), 1];
  return bench.keep(solid.transform(back));
}
const inFrame = (p, { x, y, z, o }) => [x, y, z].map((a) => dot(a, minus(p, o)));

// A frame looking at a face from outside: x to the right, y up, z towards the eye
function facing(z, o, turn = 0) {
  const flat = Math.abs(z[2]) > 0.95;
  const x0 = flat ? [1, 0, 0] : unit(cross([0, 0, 1], z));
  const y0 = cross(z, x0);
  const [c, s] = [Math.cos(turn * DEG), Math.sin(turn * DEG)];
  const x = plus(times(x0, c), times(y0, s));
  return { x: unit(minus(x, times(z, dot(x, z)))), y: unit(cross(z, x)), z, o };
}

function placed(bench, solid, step) {
  const rot = step.rot ?? [0, 0, 0];
  const turn = typeof rot === 'number' ? [0, 0, rot] : rot;
  if (!Array.isArray(turn) || turn.length !== 3 || !turn.every(Number.isFinite)) throw new Error(`rot must be [x, y, z] in degrees, got ${JSON.stringify(rot)}`);
  const turned = bench.keep(solid.rotate(turn));
  let out = bench.keep(turned.translate(solidPoint(step.at, 'at')));
  if (step.mirror) out = bench.keep(out.mirror(direction(step.mirror, 'mirror')));
  return out;
}

// Pairs of [in, out] distances where a line goes through the piece
function crossings(solid, from, dir, reach = REACH) {
  const hits = solid.rayCast(from, plus(from, times(dir, reach)));
  const out = [];
  let open = null;
  for (const h of hits) {
    const d = dot(minus(h.position, from), dir);
    if (dot(h.normal, dir) < 0) open ??= { d, normal: h.normal };
    else if (open) { out.push({ from: open.d, to: d, normal: open.normal }); open = null; }
  }
  return out;
}

// Where a tool coming along `dir` through `at` first meets the piece, nearest to `at`
function surfaceAt(bench, at, dir) {
  const free = at.length === 2;
  const p = free ? [...at, 0] : at;
  const far = minus(p, times(dir, REACH));
  const through = crossings(bench.solid, far, dir, 2 * REACH);
  if (!through.length) return null;
  const near = through.reduce((b, c) => (Math.abs(c.from - REACH) < Math.abs(b.from - REACH) ? c : b));
  const hit = free ? through[0] : near;
  return { p: plus(far, times(dir, hit.from)), thick: hit.to - hit.from, normal: hit.normal };
}

// Takes `tool` away and says how much that was. Missing the piece altogether is a mistake.
function take(bench, tool, missed) {
  const before = bench.solid.volume();
  const left = bench.keep(bench.solid.subtract(tool));
  const gone = (before - left.volume()) / 1000;
  if (gone < 1e-5) throw new Error(missed);
  if (left.isEmpty()) throw new Error(`that takes the whole piece away. It reaches from ${reaches(bench.box())}`);
  bench.put(left);
  return gone;
}

const cm3 = (v) => `${v < 1 ? v.toFixed(2) : v.toFixed(1)} cm³`;

function stockPrice({ min, max }, row) {
  const size = minus(max, min);
  const kg = ((size[0] + 6) * (size[1] + 6) * size[2] * (row.density ?? 2.7)) / 1e6;
  return kg * (row.price ?? 10) * 1.1;
}

const effortOf = (row) => Math.min(4, 0.5 + (row.cut ?? 1) * 0.7);

// ------------------------------------------------------------------------------------------- stock

const STOCK = {
  plate: { names: ['x', 'y', 'thickness'], sheet: true }, sheet: { names: ['x', 'y', 'thickness'], sheet: true },
  block: { names: ['x', 'y', 'z'] }, bar: { names: ['x', 'y', 'z'] },
  round: { names: ['d', 'length'], section: ([d]) => [ring(d / 2)] },
  tube: { names: ['d', 'wall', 'length'], section: ([d, w]) => [ring(d / 2), ring(d / 2 - w)], wall: 1 },
  'box-tube': { names: ['w', 'h', 'wall', 'length'], section: ([w, h, t]) => [box(w, h, t), box(w - 2 * t, h - 2 * t, t / 2)], wall: 2 },
  angle: { names: ['w', 'h', 't', 'length'], section: ([w, h, t]) => [[[0, 0], [w, 0], [w, t], [t, t], [t, h], [0, h]]], wall: 2 },
  channel: { names: ['w', 'h', 't', 'length'], section: ([w, h, t]) => [[[0, 0], [w, 0], [w, h], [w - t, h], [w - t, t], [t, t], [t, h], [0, h]]], wall: 2 },
};

const ring = (r) => {
  const n = segments(r);
  return Array.from({ length: n }, (_, k) => [r * Math.cos((k / n) * 2 * Math.PI), r * Math.sin((k / n) * 2 * Math.PI)]);
};

function box(w, h, r) {
  const q = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
  return [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]].flatMap(([sx, sy, from]) => [0, 30, 60, 90].map((a) => {
    const t = (from + a) * DEG;
    return [sx * (w / 2 - q) + q * Math.cos(t), sy * (h / 2 - q) + q * Math.sin(t)];
  }));
}

function makeStock(bench, step, shape = step.shape) {
  const word = String(shape ?? '').toLowerCase().replace(/[\s_]+/g, '-');
  const kind = { rod: 'round', pipe: 'tube', 'square-tube': 'box-tube', box: 'block', 'l': 'angle', 'u': 'channel' }[word] ?? word;
  const form = STOCK[kind];
  if (!form) throw new Error(`stock comes as ${Object.keys(STOCK).join(', ')}, got ${JSON.stringify(shape ?? null)}`);
  const sizes = readSizes(kind, form, step, bench);
  const { Manifold, CrossSection } = wasm();
  if (!form.section) return { solid: bench.keep(Manifold.cube(sizes, true)), thickness: form.sheet ? sizes[2] : null, kind, sizes };
  const wall = form.wall ? sizes[form.wall] : null;
  if (wall && wall * 2 >= Math.min(...sizes.slice(0, form.wall))) {
    throw new Error(`a ${kind} ${sizes.slice(0, form.wall).join(' x ')} mm cannot have a wall of ${wall} mm`);
  }
  const contours = form.section(sizes);
  const outline = bench.keep(contours.length > 1 ? CrossSection.evenOdd?.(contours) ?? new CrossSection(contours, 'EvenOdd') : new CrossSection(contours));
  const middle = outline.bounds();
  const centred = bench.keep(outline.translate([-(middle.min[0] + middle.max[0]) / 2, -(middle.min[1] + middle.max[1]) / 2]));
  const long = bench.keep(centred.extrude(sizes.at(-1), 0, 0, 1, true));
  const axis = direction(step.axis, 'axis', [0, 1, 0]);
  const turn = Math.abs(axis[2]) > 0.9 ? [0, 0, 0] : Math.abs(axis[0]) > 0.9 ? [90, 0, 90] : [90, 0, 0];
  return { solid: bench.keep(long.rotate(turn)), thickness: wall, kind, sizes };
}

const LONGEST = 6000;             // mm, a full length of tube as the steel merchant brings it

function readSizes(kind, form, step, bench) {
  const given = step.size;
  const { names } = form;
  const usual = `size for ${kind} is [${names.join(', ')}] in mm`;
  let list = Array.isArray(given) ? [...given] : names.map((n) => given?.[n] ?? step[n]);
  if (form.sheet && (list[2] === undefined || list[2] === null)) list[2] = step.thickness ?? step.t ?? bench.options.spec?.thickness;
  list = list.slice(0, names.length).map(Number);
  names.forEach((n, k) => {
    if (!(list[k] > 0)) throw new Error(`${usual}: ${n} is ${given === undefined && step[n] === undefined ? 'missing' : `not a size, got ${JSON.stringify(given ?? step[n])}`}`);
    if (list[k] > LONGEST) throw new Error(`${usual}: ${list[k]} mm is longer than any stock (${LONGEST} mm)`);
  });
  return list;
}

// -------------------------------------------------------------------------------------- the steps

const STARTS = new Set(['stock', 'code', 'turn']);

const DO = {
  stock(bench, step) {
    if (bench.solid) throw new Error('there is already a piece on the bench. To add more material use {do: \'join\', stock: \'tube\', size: […], at: […]}');
    const { solid, thickness, kind, sizes } = makeStock(bench, step);
    const at = step.at || step.rot ? placed(bench, solid, step) : solid;
    bench.put(at);
    bench.set({ thickness, milled: !['plate', 'sheet'].includes(kind) });
    const kg = (solid.volume() * (bench.material.density ?? 2.7)) / 1e6;
    bench.charge(2 + kg * (bench.material.price ?? 10) * 1.1);
    return `${kind[0].toUpperCase()}${kind.slice(1)} ${sizes.join(' x ')} mm`;
  },

  saw(bench, step) {
    const normal = direction(step.normal, 'normal', null);
    if (!normal) throw new Error('normal is missing: the direction the cut-off side lies in, for example [1, 0, 0]');
    const axis = normal.findIndex((n) => Math.abs(n) > 0.999);
    const at = typeof step.at === 'number' ? times(normal, axis < 0 ? step.at : step.at * Math.sign(normal[axis])) : solidPoint(step.at, 'at');
    const off = dot(at, normal);
    const missed = `the saw misses the piece, which reaches from ${reaches(bench.box())}`;
    bench.charge(1);
    if (step.keep === 'both') {
      const { Manifold } = wasm();
      const kerf = 1.6;
      const blade = pointAlong(bench.keep(Manifold.cube([2 * REACH, 2 * REACH, kerf], true)), normal, times(normal, off));
      take(bench, bench.keep(blade), missed);
      return `Sawn in two at ${spot(at)}, the blade takes ${kerf} mm`;
    }
    const before = bench.solid.volume();
    const left = bench.keep(bench.solid.trimByPlane(times(normal, -1), -off));
    if (left.isEmpty()) throw new Error(`that saws the whole piece off: it lies entirely on the side normal points to (${reaches(bench.box())}). Turn normal round`);
    const gone = (before - left.volume()) / 1000;
    if (gone < 1e-5) throw new Error(missed);
    bench.put(left);
    return `Sawn off at ${spot(at)}: ${cm3(gone)} less`;
  },

  cut(bench, step) {
    const flat = flatDrawing(bench, step.shape ?? step.code, 'shape');
    const inside = step.keep === 'inside';
    const z = times(direction(step.dir, 'dir', [0, 0, -1]), -1);
    const turn = Array.isArray(step.rot) ? step.rot[2] ?? 0 : number(step.rot, 'rot', { or: 0 });
    const long = bench.keep(flat.extrude(2 * REACH, 0, 0, 1, true));
    const tool = toWorld(bench, long, facing(z, solidPoint(step.at, 'at'), turn));
    const box = bench.box();
    const missed = `the cut is beside the piece, which reaches from ${reaches(box)}`;
    const edge = flat.toPolygons().reduce((n, c) => n + around(c), 0);
    bench.charge(1 + (edge / 10) * (Math.min(...box.size) / 10) * 0.07 * effortOf(bench.material));
    if (inside) return keepInside(bench, tool, missed);
    return `Cut through: ${cm3(take(bench, tool, missed))} less`;
  },

  mill(bench, step) {
    const { solid, flat } = drawing(bench, step.shape ?? step.code, 'shape');
    if (flat) throw new Error('shape is flat here, but mill needs a solid. Add .extrude(depth), or use cut to go right through');
    const tool = placed(bench, solid, step);
    const { min, max } = tool.boundingBox();
    const missed = `the milled shape does not touch the piece. It reaches from ${reaches({ min, max })}; the piece from ${reaches(bench.box())}`;
    bench.set({ milled: true });
    if (step.keep === 'inside') return keepInside(bench, tool, missed);
    const gone = take(bench, tool, missed);
    bench.charge(3 + gone * 0.09 * effortOf(bench.material));
    return `Milled away ${cm3(gone)}`;
  },

  drill,
  turn,
  bend,
  roll,
  grind,
  hone,

  round(bench, step) {
    const r = number(step.r ?? step.radius, 'r', { from: 0.05, to: 200 });
    return soften(bench, step, { r }, `rounded to r ${r}`);
  },

  chamfer(bench, step) {
    const c = number(step.c ?? step.width ?? step.size ?? step.r, 'c', { from: 0.05, to: 200 });
    return soften(bench, step, { c }, `chamfered ${c} mm`);
  },

  join,
  heat,
  engrave,
  press,

  paint(bench, step) {
    const colour = String(step.colour ?? step.color ?? '').trim();
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(colour) && !/^[a-z][\w -]{0,30}$/i.test(colour)) {
      throw new Error(`colour must be '#rrggbb' or the name of a colour in the robot's paint (base, accent, trim), got ${JSON.stringify(step.colour ?? null)}`);
    }
    bench.charge(1);
    const { joined } = bench.state;
    const look = bench.material.look ?? 'aluminium';
    if (!step.mask) {
      bench.put(coated(bench.solid, joined, colour, look));
      bench.set({ colour, marked: true });
      return `Painted ${colour}`;
    }
    const flat = flatDrawing(bench, step.mask, 'mask');
    const at = solidPoint(step.at, 'at');
    const way = direction(step.dir, 'dir', step.face ? times(direction(step.face, 'face'), -1) : [0, 0, -1]);
    const turned = Array.isArray(step.rot) ? step.rot[2] ?? 0 : number(step.rot, 'rot', { or: 0 });
    const column = toWorld(bench, bench.keep(flat.extrude(2 * REACH, 0, 0, 1, true)), facing(times(way, -1), at, turned));
    const done = sprayed(bench.solid, column, way, joined, colour, look);
    if (!done) throw new Error(`the mask lies beside the piece, which reaches from ${reaches(bench.box())}`);
    bench.put(done.solid);
    bench.set({ marked: true });
    bench.add('paint', { colour, at, dir: way, mask: flat.toPolygons().map((c) => [...c]), area: Math.round(done.area) });
    return `Painted ${colour} through a mask: ${done.area < 1000 ? `${Math.round(done.area)} mm²` : `${(done.area / 100).toFixed(1)} cm²`}`;
  },

  code(bench, step) {
    const it = bench.solid;
    const { solid, flat } = drawing(bench, step.code ?? step.shape, 'code', { it, piece: it ? bench.box() : null, forgive: false, marked: bench.state.marked });
    bench.byMarks = true;
    let next = solid;
    if (flat) {
      const t = bench.state.thickness ?? Number(bench.options.spec?.thickness);
      if (!(t > 0)) throw new Error('the code gives a flat shape. Add .extrude(h), or give the part a thickness');
      next = bench.keep(flat.extrude(t, 0, 0, 1, true));
      bench.set({ thickness: t });
    } else bench.set({ milled: true });
    const change = (next.volume() - (it?.volume() ?? 0)) / 1000;
    if (!it) bench.charge(stockPrice(next.boundingBox(), bench.material));
    bench.charge(5 + Math.abs(change) * 0.09 * effortOf(bench.material));
    bench.put(next);
    return `${cm3(Math.abs(change))} ${change < 0 ? 'less' : 'more'}`;
  },
};
DO.file = DO.round;

const around = (c) => c.reduce((n, p, k) => n + Math.hypot(p[0] - c[(k + 1) % c.length][0], p[1] - c[(k + 1) % c.length][1]), 0);

function keepInside(bench, tool, missed) {
  const left = bench.keep(bench.solid.intersect(tool));
  if (left.isEmpty()) throw new Error(missed);
  const gone = (bench.solid.volume() - left.volume()) / 1000;
  bench.put(left);
  return `Cut out along the outline: ${cm3(gone)} left over`;
}

// ------------------------------------------------------------------------------------------- holes

const PITCH = { M2: 0.4, 'M2.5': 0.45, M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M16: 2 };

function threadOf(value, what) {
  const id = typeof value === 'number' ? `M${value}` : String(value).toUpperCase().trim();
  if (!Object.hasOwn(PITCH, id)) throw new Error(`${what}: there is no thread ${JSON.stringify(value)}. Use ${Object.keys(PITCH).join(', ')}`);
  return { id, d: Number(id.slice(1)), pitch: PITCH[id] };
}

function drill(bench, step) {
  const spots = Array.isArray(step.at?.[0]) ? step.at : [step.at];
  if (spots.length > 200) throw new Error(`${spots.length} holes in one step, the most is 200`);
  const thread = step.tap ? threadOf(step.tap === true ? step.d : step.tap, 'tap') : null;
  const bolt = !thread && typeof step.d === 'string' && /^m/i.test(step.d) ? threadOf(step.d, 'd') : null;
  const d = thread ? thread.d - thread.pitch : bolt ? Math.round(bolt.d * 11) / 10 : number(step.d, 'd (the diameter)', { from: 0.3, to: 400 });
  const dir = direction(step.dir, 'dir', [0, 0, -1]);
  const depth = step.depth === undefined || step.depth === null ? null : number(step.depth, 'depth', { from: 0.1 });
  const tools = [];
  const threads = [];
  let thinnest = Infinity;
  for (const given of spots) {
    const at = point(given, 'at');
    if (!at) throw new Error('at is missing: where the hole goes, for example [20, 0]');
    const face = surfaceAt(bench, at, dir);
    if (!face) {
      throw new Error(`the drill does not meet the piece at ${spot(at)} going ${spot(dir)}. The piece reaches from ${reaches(bench.box())}`);
    }
    tools.push(bench.keep(drillBit(face.p, dir, d, depth ? depth : null, REACH)));
    if (depth && depth < face.thick) tools.push(coneAt(bench, plus(face.p, times(dir, depth)), dir, d / 2, (d / 2) * Math.tan(31 * DEG)));
    if (step.countersink) {
      const wide = step.countersink === true ? (bolt?.d ?? thread?.d ?? d) * 2 : number(step.countersink, 'countersink', { from: d, to: 400 });
      tools.push(coneAt(bench, face.p, dir, wide / 2, wide / 2));
    }
    if (step.counterbore) {
      const { d: wide, depth: deep } = Array.isArray(step.counterbore) ? { d: step.counterbore[0], depth: step.counterbore[1] } : step.counterbore;
      tools.push(bench.keep(drillBit(face.p, dir, number(wide, 'counterbore d', { from: d, to: 400 }), number(deep, 'counterbore depth', { from: 0.1 }), REACH)));
    }
    const held = Math.min(depth ?? Infinity, face.thick);
    thinnest = Math.min(thinnest, held);
    if (thread) threads.push({ size: thread.id, at: face.p.map(tidy), dir, depth: tidy(held) });
  }
  const { Manifold } = wasm();
  take(bench, bench.keep(Manifold.union(tools)), 'there is no material there any more');
  bench.charge((0.4 + (thread ? 0.8 : 0) + (step.countersink || step.counterbore ? 0.4 : 0)) * spots.length * (0.6 + effortOf(bench.material) / 3));
  if (thread) {
    bench.add('threads', ...threads);
    if (thinnest < thread.d * 0.8) {
      bench.note(`the ${thread.id} thread is only ${mm(thinnest)} deep, ${(thinnest / thread.pitch).toFixed(1)} turns. A bolt pulls out long before it breaks; ${mm(thread.d * 1.2)} holds`);
    }
  }
  const what = thread ? `${thread.id} thread (drilled ${mm(d)})` : `${mm(d)} hole${bolt ? ` for ${bolt.id}` : ''}`;
  return `${spots.length > 1 ? `${spots.length} x ` : ''}${what}, ${depth ? `${mm(depth)} deep` : 'through'}`;
}

const tidy = (n) => Math.round(n * 1000) / 1000 + 0;

function coneAt(bench, at, dir, r, h) {
  const { Manifold } = wasm();
  // starts a hair outside so that no skin is left over
  const lift = 0.02;
  const cone = bench.keep(Manifold.cylinder(h + lift, r + (lift * r) / h, 0.001, segments(r)));
  return bench.keep(pointAlong(cone, dir, minus(at, times(dir, lift))));
}

function turn(bench, step) {
  const given = step.profile ?? step.shape;
  const flat = flatDrawing(bench, given, 'profile');
  const { Manifold } = wasm();
  const bounds = flat.bounds();
  if (bounds.max[0] <= 0) throw new Error('the profile must lie at x above 0: x is the distance from the axis, y runs along it');
  const body = bench.keep(Manifold.revolve(flat, segments(bounds.max[0])));
  const axis = direction(step.axis, 'axis', [0, 1, 0]);
  const at = solidPoint(step.at, 'at');
  // revolve leaves the axis along z: lay it along the one that was asked for
  const tool = bench.keep(pointAlong(body, axis, at));
  bench.set({ milled: true });
  if (!bench.solid) {
    bench.put(tool);
    bench.charge(6 + stockPrice(tool.boundingBox(), bench.material));
    return `Turned from round bar, ${mm(2 * bounds.max[0])} across`;
  }
  const left = bench.keep(bench.solid.intersect(tool));
  if (!left.isEmpty() && bounds.min[0] > 0.05) boredByProfile(bench, bounds, axis, at);
  if (left.isEmpty()) throw new Error(`the profile does not meet the piece, which reaches from ${reaches(bench.box())}`);
  const gone = (bench.solid.volume() - left.volume()) / 1000;
  if (gone < 1e-5) throw new Error('the profile lies outside the piece everywhere, so the lathe takes nothing off');
  bench.put(left);
  bench.charge(4 + gone * 0.06 * effortOf(bench.material));
  return `Turned: ${cm3(gone)} less`;
}

// A profile that stays off the axis bores the piece as well, which is rarely meant when it was solid there.
function boredByProfile(bench, { min, max }, axis, at) {
  const core = bench.keep(wasm().Manifold.cylinder(max[1] - min[1], min[0], min[0], segments(min[0])));
  const middle = bench.keep(bench.solid.intersect(bench.keep(pointAlong(core, axis, plus(at, times(axis, min[1]))))));
  if (middle.volume() < 0.5 * core.volume()) return;
  bench.note(`the turned profile comes no nearer to the axis than ${mm(min[0])}, so the piece is bored through, ${mm(2 * min[0])} wide. For a solid piece begin and end the profile at radius 0`);
}

// ------------------------------------------------------------------------------- bending and rolling

// How tight a cold bend this material takes, as inside radius over thickness
function tightest(row) {
  if (row.bend === undefined && !row.tough) return 1;                                      // nothing known about it
  if (Number.isFinite(row.bend)) return row.bend;
  if (['plastic', 'rubber', 'foam', 'print', 'vinyl'].includes(row.family)) return 0.5;     // folded warm
  const stretch = (row.tough ?? 30) / Math.max(1, ((row.yield ?? 300) + (row.uts ?? 400)) / 2);
  return Math.max(0.5, 0.75 * (1 / Math.max(0.002, Math.min(0.6, stretch)) - 1));
}

// The neutral line lies nearer to the inside in tight bends
const neutral = (r, t) => Math.min(0.5, 0.33 + 0.034 * (r / t));

function bend(bench, step) {
  const angle = number(step.angle, 'angle', { from: -180, to: 180, or: 90 });
  if (Math.abs(angle) < 0.5) throw new Error('angle is the number of degrees to bend by, for example 90');
  const { frame, t, y0, y1 } = bendFrame(bench, step, angle > 0);
  const radius = number(step.radius ?? step.r, 'radius', { from: 0, to: 5000, or: Math.max(1, tightest(bench.material)) * t });
  const r = Math.max(radius, 0.05 * t);
  const turnBy = Math.abs(angle) * DEG;
  const around_ = r + neutral(r, t) * t;
  const long = around_ * turnBy;

  // Everything beyond the line that hangs on this fold moves; what is cut free from it stays
  const local = toFrame(bench, bench.solid, { ...frame, o: minus(frame.o, times(frame.x, long / 2)) });
  const still = [bench.keep(local.trimByPlane([-1, 0, 0], 0))];
  const { beyond, standing } = clearOf(bench, bench.keep(local.trimByPlane([1, 0, 0], 0)), long);
  still.push(...standing);
  const moving = [];
  for (const lump of beyond.decompose().map((l) => bench.keep(l))) (hangsOn(bench, lump, y0, y1, t) ? moving : still).push(lump);
  if (!moving.length) throw new Error(`nothing is attached along the bend line. The piece reaches from ${reaches(bench.box())}`);

  const flap = { r, t, angle: turnBy, neutral: around_, long, zc: r };
  const lumps = moving.flatMap((lump) => curl(bench, lump, flap));
  const goes = bench.keep(unionOf(moving));
  const width = goes.boundingBox();
  const cracks = crackTools(bench, flap, width.min[1], width.max[1]);
  settle(bench, frame, long / 2, still, lumps, cracks);
  bench.carry = (one) => {
    const mine = toFrame(bench, one, { ...frame, o: minus(frame.o, times(frame.x, long / 2)) });
    const ahead = bench.keep(mine.intersect(goes));
    const folded = ahead.isEmpty() ? [] : curl(bench, ahead, flap);
    return toWorld(bench, bench.keep(unionOf([bench.keep(mine.subtract(goes)), ...folded])), backFrom(frame, long / 2));
  };
  if (cracks.length) hangsByCrack(bench, frame, long / 2, bench.keep(unionOf(lumps)), flap, width.max[1] - width.min[1]);
  bench.charge(2.5);
  bench.set({ thickness: bench.state.thickness ?? tidy(t) });
  bench.add('bends', { line: step.line, angle, radius: tidy(r), t: tidy(t), length: tidy(long) });
  crackNote(bench, r, t, cracks);
  return `Folded ${Math.abs(angle)}° ${angle > 0 ? 'up' : 'down'}, inside radius ${mm(r)} on ${mm(t)}. The bend uses ${mm(long)} of the sheet`;
}

// A frame on the bend line: x towards the side that moves, y along the line, z towards the inside of
// the bend, origin on the inner face
function bendFrame(bench, step, up) {
  const line = step.line ?? step.at;
  if (!Array.isArray(line) || line.length !== 2 || !line.every((p) => Array.isArray(p))) {
    throw new Error('line is missing: two points on the sheet, for example [[40, -30], [40, 30]]');
  }
  const [p, q] = line.map((v) => point(v, 'line'));
  const flat = p.length === 2 || q.length === 2;
  const [a, b] = [p, q].map((v) => (v.length === 2 ? [...v, 0] : v));
  if (length(minus(b, a)) < 0.5) throw new Error('the two points of line are the same');
  const y = unit(minus(b, a));
  const middle = times(plus(a, b), 0.5);
  const out = flat ? [0, 0, 1] : sheetNormal(bench, middle, y);
  const sheet = sheetUnder(bench, a, b, out, flat);
  if (!sheet) throw new Error(`the line from ${spot(a)} to ${spot(b)} does not lie on the piece, which reaches from ${reaches(bench.box())}`);
  const z = up ? out : times(out, -1);
  const face = plus(middle, times(out, up ? sheet.top : sheet.top - sheet.t));
  const x = cross(y, z);
  const frame = { x, y, z, o: face };
  if (!moves(bench, frame, step.move)) Object.assign(frame, { x: times(x, -1), y: times(y, -1) });
  const half = length(minus(b, a)) / 2;
  return { frame, t: sheet.t, y0: -half, y1: half };
}

// Does the side at +x move? The one with `move` on it, or else the lighter one
function moves(bench, { x, o }, move) {
  if (move) return dot(minus(solidPoint(move, 'move'), o), x) > 0;
  const off = dot(x, o);
  const [ahead, behind] = [bench.keep(bench.solid.trimByPlane(x, off)), bench.keep(bench.solid.trimByPlane(times(x, -1), -off))];
  return ahead.volume() <= behind.volume();
}

function sheetNormal(bench, at, along) {
  const mesh = meshOf(bench.solid);
  const near = new Bvh(mesh).closest(at);
  const c = [0, 1, 2].map((k) => {
    const j = mesh.i[near.tri * 3 + k] * 3;
    return [mesh.v[j], mesh.v[j + 1], mesh.v[j + 2]];
  });
  const n = unit(cross(minus(c[1], c[0]), minus(c[2], c[0])));
  if (Math.abs(dot(n, along)) > 0.2) throw new Error(`the bend line does not lie in the face it is on at ${spot(at)}`);
  return unit(minus(n, times(along, dot(n, along))));
}

// Thickness and top of the sheet below the line, measured in a few places
function sheetUnder(bench, a, b, out, flat) {
  const found = [];
  for (const f of [0.5, 0.31, 0.72, 0.12, 0.9]) {
    const p = plus(a, times(minus(b, a), f));
    const layers = crossings(bench.solid, plus(p, times(out, REACH)), times(out, -1), 2 * REACH).map((c) => ({ top: REACH - c.from, t: c.to - c.from }));
    if (layers.length) found.push(layers.reduce((m, l) => (off(l) < off(m) ? l : m)));
  }
  // in a flat view the sheet at z = 0 is meant, not a flange folded over it
  function off({ top, t }) {
    return flat ? Math.abs(top - t / 2) : Math.min(Math.abs(top), Math.abs(top - t));
  }
  if (!found.length) return null;
  found.sort((m, n) => m.t - n.t);
  return found[Math.floor(found.length / 2)];
}

// A flange that was folded up before often ends a little beyond the line, where the corner was cut out.
// That end stays where it is. Anything that stands right across the bend is in the way.
function clearOf(bench, beyond, long) {
  const above = bench.keep(bench.keep(beyond.trimByPlane([-1, 0, 0], -long)).trimByPlane([0, 0, 1], 0.02));
  if (above.isEmpty()) return { beyond, standing: [] };
  const lumps = above.decompose().map((l) => bench.keep(l));
  for (const lump of lumps) {
    const { min, max } = lump.boundingBox();
    if (min[0] > 0.01 || max[0] > long * 0.99) {
      throw new Error(`something ${mm(max[2])} high stands on the inside of the bend and is in the way. Where two folds meet, the corner has to be cut out to ${mm(Math.ceil(long / 2 + 0.5))} inside both bend lines first`);
    }
  }
  return { beyond: bench.keep(beyond.subtract(above)), standing: lumps };
}

// Is this lump held along the line, in the sheet itself?
function hangsOn(bench, lump, y0, y1, t) {
  const slice = bench.keep(lump.trimByPlane([-1, 0, 0], -0.05));
  if (slice.isEmpty()) return false;
  const { min, max } = slice.boundingBox();
  const inSheet = min[2] < -0.1 * t && max[2] > -0.9 * t && max[2] < 0.5 * t + 0.1;
  const shared = Math.min(max[1], y1) - Math.max(min[1], y0);
  return inSheet && shared > 0.3 * Math.min(max[1] - min[1], y1 - y0);
}

// Bends what lies at x > 0 round an axis along y at height zc: `long` mm of it into the arc, the rest straight on.
// It is cut into narrow strips first, so that every corner of the mesh ends up exactly on the arc.
function curl(bench, solid, { angle, neutral: rn, long, zc }) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const high = solid.boundingBox();
  const zone = bench.keep(solid.trimByPlane([-1, 0, 0], -long));
  const n = Math.max(2, Math.min(90, Math.ceil(angle / (7.5 * DEG))));
  const out = [];
  for (let k = 0; k < n; k++) {
    const strip = bench.keep(bench.keep(zone.trimByPlane([1, 0, 0], (k * long) / n)).trimByPlane([-1, 0, 0], (-(k + 1) * long) / n));
    if (strip.isEmpty()) continue;
    out.push(bench.keep(strip.warp((p) => {
      const around_ = p[0] / rn;
      const far = zc - p[2];
      p[0] = far * Math.sin(around_);
      p[2] = zc - far * Math.cos(around_);
    })));
  }
  if (high.max[0] > long) {
    const rest = bench.keep(solid.trimByPlane([1, 0, 0], long));
    if (!rest.isEmpty()) {
      // turned by the angle about the bend's axis, and carried on along the tangent
      const o = [zc * s - long * c, 0, zc - zc * c - long * s];
      out.push(toWorld(bench, rest, { x: [c, 0, s], y: [0, 1, 0], z: [-s, 0, c], o }));
    }
  }
  return out;
}

const unionOf = (list) => wasm().Manifold.union(list);

function settle(bench, frame, shift, still, lumps, cracks) {
  let out = bench.keep(unionOf([...still, ...lumps]));
  const total = [...still, ...lumps].reduce((n, l) => n + l.volume(), 0);
  if (out.volume() < total * 0.998 - 1) bench.note(`the folded side runs into the rest of the piece (${cm3((total - out.volume()) / 1000)} overlap) and is counted as one with it there`);
  if (cracks.length) out = bench.keep(out.subtract(bench.keep(unionOf(cracks))));
  bench.put(toWorld(bench, out, backFrom(frame, shift)));
}

const backFrom = (frame, shift) => ({ ...frame, o: minus(frame.o, times(frame.x, shift)) });

// What lies beyond a cracked bend hangs on the metal that is left at the tip of the crack: a piece of its own that tears
// off there. One that has snapped is held by nothing but its own bolts.
function hangsByCrack(bench, frame, shift, flap, { r, t, angle, zc }, wide) {
  const h = angle / 2;
  const tangent = [Math.cos(h), 0, Math.sin(h)];
  const past = bench.keep(flap.trimByPlane(tangent, tangent[2] * zc));
  if (past.isEmpty()) return;
  const n = bench.state.count + 1;
  const over = overBent(bench, r, t);
  const seam = { how: over > SNAPS ? 'snapped' : 'crack', section: wide * (t - crackDepth(over, t)) };
  // it is where it belongs already, so the fold that is just being made must not carry it along once more
  const placed = bench.keep(toWorld(bench, past, backFrom(frame, shift)));
  const { carry } = bench;
  bench.carry = (one) => (one === placed ? placed : carry(one));
  bench.set({ count: n, marked: true });
  bench.add('joined', { n, id: `flange ${n}`, material: null, row: bench.material, solid: placed, seam });
}

// ---- cracks: on the outside of a bend that stretches the material more than it can take

const overBent = (bench, r, t) => (tightest(bench.material) * t) / r;
const SNAPS = 2.4;
const crackDepth = (over, t) => t * Math.min(0.8, 0.2 + 0.5 * (over - 1));

function crackTools(bench, { r, t, angle, zc }, y0, y1) {
  const { Manifold } = wasm();
  const over = overBent(bench, r, t);
  if (over <= 1.02) return [];
  const snapped = over > SNAPS;
  const deep = snapped ? t * 1.3 : crackDepth(over, t);
  const count = snapped ? 1 : Math.min(5, 1 + Math.floor(angle / (25 * DEG)));
  const wide = snapped ? 0.35 : 0.12 + 0.03 * t;
  const pieces = Math.max(3, Math.min(9, Math.round((y1 - y0) / (3 * t + 4))));
  const noise = (k) => { const v = Math.sin(k * 127.1 + 3.7) * 43758.5; return v - Math.floor(v) - 0.5; };
  const tools = [];
  for (let c = 0; c < count; c++) {
    const at = (angle * (c + 1)) / (count + 1);
    const [from, to] = snapped ? [y0 - 1, y1 + 1] : [y0 - 1 + (c % 2) * 0.2 * (y1 - y0), y1 + 1 - ((c + 1) % 2) * 0.15 * (y1 - y0)];
    // a jagged row of thin wedges, points towards the inside of the bend
    const row = Array.from({ length: pieces + 1 }, (_, k) => ({
      y: from + ((to - from) * k) / pieces, a: at + (noise(c * 31 + k) * Math.min(1.2 * t, 0.3 * r + t * 0.3)) / (r + t),
    }));
    for (let k = 0; k < pieces; k++) {
      const corner = ({ y, a }, side, rho) => [rho * Math.sin(a + (side * wide) / (r + t)), y, zc - rho * Math.cos(a + (side * wide) / (r + t))];
      const tip = r + t - deep;
      const narrow = snapped ? 1 : 0.1;
      const outside = r + t + 0.6;
      const points = [row[k], row[k + 1]].flatMap((e) => [
        corner(e, 1, outside), corner(e, -1, outside), corner(e, narrow, tip), corner(e, -narrow, tip),
      ]);
      tools.push(bench.keep(Manifold.hull(points)));
    }
  }
  bench.set({ cracks: bench.state.cracks + count });
  return tools;
}

function crackNote(bench, r, t, cracks) {
  if (!cracks.length) {
    if (bench.material.family === 'plastic' || bench.material.family === 'print') bench.note(`${bench.material.name} springs back when cold, so it is warmed along the line`);
    return;
  }
  const need = tightest(bench.material) * t;
  const advice = `${bench.material.name} at ${mm(t)} needs an inside radius of ${mm(Math.ceil(need * 2) / 2)} or more${bench.material.heat ? ', or softer steel (heat to a lower hrc first, harden afterwards)' : ''}`;
  if (overBent(bench, r, t) > SNAPS) bench.note(`it snaps along the bend: ${mm(r)} is far too tight. ${advice}. The piece is in two`);
  else bench.note(`the outside of the bend cracks: ${mm(r)} is too tight. ${advice}`);
}

function roll(bench, step) {
  const given = number(step.radius ?? step.r, 'radius (of the inside)', { from: -5000, to: 5000 });
  if (Math.abs(given) < 1) throw new Error(`radius must be at least 1 mm, got ${given}`);
  const along = direction(step.axis, 'axis', [0, 1, 0]);
  if (Math.abs(along[2]) > 0.05) throw new Error('axis must lie in the sheet: \'x\', \'y\' or a direction with z = 0');
  const up = given > 0;
  const z = [0, 0, up ? 1 : -1];
  const frame = { y: along, z, x: cross(along, z), o: [0, 0, 0] };
  const flat = toFrame(bench, bench.solid, frame).boundingBox();
  const size = minus(flat.max, flat.min);
  const middle = [(flat.min[0] + flat.max[0]) / 2, 0, flat.max[2]];
  const centre = plus(times(frame.x, middle[0]), times(frame.y, (flat.min[1] + flat.max[1]) / 2));
  const sheet = crossings(bench.solid, plus(centre, times(z, REACH)), times(z, -1), 2 * REACH)[0];
  const t = sheet ? sheet.to - sheet.from : size[2];
  if (size[2] > t * 1.6 + 1) throw new Error(`only a flat sheet can be rolled, and this piece is ${mm(size[2])} high on ${mm(t)} of sheet. Roll it before bending or joining`);
  const r = Math.abs(given);
  const rn = r + neutral(r, t) * t;
  const angle = size[0] / rn;
  if (angle > 2 * Math.PI * 1.002) {
    throw new Error(`the sheet is ${mm(size[0])} long and would go round more than once: a full tube of inside radius ${mm(r)} takes ${mm(2 * Math.PI * rn)}. Use a radius of ${mm(Math.ceil(size[0] / (2 * Math.PI)))} or more, or saw it shorter`);
  }
  const start_ = { ...frame, o: plus(times(frame.x, flat.min[0]), times(z, flat.max[2])) };
  const flap = { r, t: size[2], angle, neutral: rn, long: size[0], zc: r };
  const local = toFrame(bench, bench.solid, start_);
  const lumps = curl(bench, local, flap);
  const cracks = crackTools(bench, flap, flat.min[1], flat.max[1]);
  // turn it so that the middle of the sheet stays where it was, level
  const half = angle / 2;
  const [c, s] = [Math.cos(half), Math.sin(half)];
  const x = plus(times(frame.x, c), times(z, -s));
  const zz = plus(times(frame.x, s), times(z, c));
  const bottom = [r * s, 0, r - r * c];
  const target = plus(times(frame.x, middle[0]), times(z, flat.max[2]));
  const o = minus(target, plus(times(x, bottom[0]), times(zz, bottom[2])));
  settle(bench, { x, y: along, z: zz, o }, 0, [], lumps, cracks);
  bench.carry = (one) => toWorld(bench, bench.keep(unionOf(curl(bench, toFrame(bench, one, start_), flap))), { x, y: along, z: zz, o });
  if (cracks.length) bench.set({ sound: bench.state.sound * (overBent(bench, r, t) > SNAPS ? 0.2 : 1 - 0.8 * (crackDepth(overBent(bench, r, t), t) / t)) });
  bench.charge(4);
  bench.set({ thickness: bench.state.thickness ?? tidy(t) });
  bench.add('bends', { roll: true, angle: tidy(angle / DEG), radius: tidy(r), t: tidy(t), length: tidy(size[0]) });
  crackNote(bench, r, t, cracks);
  const turned = angle / DEG;
  return `Rolled to an inside radius of ${mm(r)}: ${Math.round(turned)}° of a circle${turned > 355 ? ', the ends meet' : ''}`;
}

// ------------------------------------------------------------------------------------------- edges

const sameEdge = (e) => [e.a, e.b].map((p) => p.map((n) => Math.round(n * 1000)).join(',')).sort().join('|');
const near = (p, a, b) => {
  const d = minus(b, a);
  const f = Math.max(0, Math.min(1, dot(minus(p, a), d) / Math.max(1e-9, dot(d, d))));
  return length(minus(p, plus(a, times(d, f))));
};

// Which edges are meant: 'all', a side such as '+x', a point, or a line along the edge
function edgesFor(bench, given) {
  const all = featureEdges(meshOf(bench.solid), 25).filter((e) => e.convex);
  if (!all.length) throw new Error('the piece has no sharp outside edges');
  if (given === undefined || given === null || given === 'all') return { edges: all, ends: null };
  if (typeof given === 'string') {
    const side = direction(given, 'edge', null);
    const most = Math.max(...all.flatMap((e) => [dot(e.a, side), dot(e.b, side)]));
    return { edges: all.filter((e) => [e.a, e.b].every((p) => dot(p, side) > most - 0.2)), ends: null };
  }
  const points = typeof given?.[0] === 'number' ? [given] : given;
  if (!Array.isArray(points) || !points.length) throw new Error('edge must be two points along it, such as [[40, -20, 3], [40, 20, 3]], \'all\' or a side such as \'+x\'');
  const flat = points.some((p) => point(p, 'edge').length === 2);
  const line = points.map((p) => (flat ? [p[0], p[1], 0] : p));
  const drop = (p) => (flat ? [p[0], p[1], 0] : p);
  const away = (e) => {
    const [a, b] = [drop(e.a), drop(e.b)];
    if (length(minus(b, a)) < 1e-6) return Infinity;
    if (line.length === 1) return near(line[0], a, b);
    let best = Infinity;
    for (let k = 1; k < line.length; k++) {
      const [p, q] = [line[k - 1], line[k]];
      if (Math.abs(dot(unit(minus(b, a)), unit(minus(q, p)))) < 0.8) continue;
      const middle = times(plus(a, b), 0.5);
      const mine = times(plus(p, q), 0.5);
      best = Math.min(best, near(middle, p, q), near(mine, a, b));
    }
    return best;
  };
  const list = all.map((e) => ({ e, d: away(e) })).sort((m, n) => m.d - n.d);
  const closest = list[0].d;
  if (closest > 8) {
    const { e } = list.find((m) => m.d < Infinity) ?? { e: all.reduce((m, n) => (length(minus(n.b, n.a)) > length(minus(m.b, m.a)) ? n : m)) };
    throw new Error(`there is no sharp edge at ${points.map(spot).join(' to ')}. The nearest one runs from ${spot(e.a)} to ${spot(e.b)}`);
  }
  return { edges: list.filter((m) => m.d <= closest + 0.6).map((m) => m.e), ends: line.length === 2 ? line : null };
}

function soften(bench, step, how, say) {
  const { edges, ends } = edgesFor(bench, step.edge ?? step.edges);
  const chosen = new Set(edges.map(sameEdge));
  const done = breakEdges(bench.solid, { ...how, pick: (e) => chosen.has(sameEdge(e)), where: worksAt(ends) });
  bench.keep(done.solid);
  if (!done.done) throw new Error('there is no sharp edge there');
  bench.put(between(bench, done.solid, edges, ends));
  done.notes.forEach((n) => bench.note(n));
  bench.charge(0.5 + done.done / 400);
  return `${Math.round(done.done)} mm of edge ${say}`;
}

// When only part of a straight edge was pointed at, only that part is worked on
function between(bench, worked, edges, ends) {
  if (!ends) return worked;
  const d = unit(minus(ends[1], ends[0]));
  const [from, to] = [dot(ends[0], d), dot(ends[1], d)];
  const reach = edges.flatMap((e) => [dot(e.a, d), dot(e.b, d)]);
  if (Math.min(...reach) > from - 2 && Math.max(...reach) < to + 2) return worked;
  const gone = bench.keep(bench.solid.subtract(worked));
  const part = bench.keep(bench.keep(gone.trimByPlane(d, from)).trimByPlane(times(d, -1), -to));
  if (part.isEmpty()) return worked;
  return bench.keep(bench.solid.subtract(part));
}

/** Where on an edge the wheel is held: the middle of the bit that was pointed at. A bore half way along the bar is not in its way there. */
const worksAt = (ends) => (e) => {
  const middle = times(plus(e.a, e.b), 0.5), along = minus(e.b, e.a), d = ends && unit(minus(ends[1], ends[0])), slope = d ? dot(along, d) : 0;
  if (Math.abs(slope) < 1e-6) return middle;
  const [p, q] = ends.map((x) => (dot(x, d) - dot(e.a, d)) / slope).sort((m, n) => m - n), [lo, hi] = [Math.max(p, 0), Math.min(q, 1)];
  return hi > lo ? plus(e.a, times(along, (lo + hi) / 2)) : middle;
};

function grind(bench, step) {
  const angle = number(step.angle, 'angle', { from: 5, to: 85, or: 30 });
  const { edges, ends } = edgesFor(bench, step.edge ?? step.edges);
  const { size } = bench.box();
  const thin = size.indexOf(Math.min(...size));
  const broad = direction(step.face ?? step.from, 'face', null);
  // the bevel starts on the broad face: the one across the thinnest way, or the one that was named
  const lies = (n) => (broad ? dot(n, broad) : Math.abs(n[thin]) + 0.001 * n[2]);
  const ofFace = (e) => (lies(e.n1) >= lies(e.n2) ? { side: 1, face: e.n1, other: e.n2 } : { side: 2, face: e.n2, other: e.n1 });
  const tree = new Bvh(meshOf(bench.solid));
  const depthAt = (e) => {
    const { face, other } = ofFace(e);
    const p = plus(times(plus(e.a, e.b), 0.5), plus(times(face, -0.01), times(unit(minus(times(other, -1), times(face, -dot(other, face)))), 0.05)));
    return tree.ray(p, times(face, -1)) ?? Infinity;
  };
  // seen from above both edges of a plate lie on the same line: the top one is meant
  const flat = [step.edge ?? step.edges].flat(2).length === 4 && !broad;
  let first = edges;
  if (flat || typeof (step.edge ?? step.edges) === 'string') {
    const upper = edges.filter((e) => ofFace(e).face[thin] > 0);
    if (upper.length && !broad) first = upper;
    else if (broad) first = edges.filter((e) => lies(ofFace(e).face) > 0.7);
  }
  if (!first.length) throw new Error('none of those edges is on the face you named');
  const t = Math.min(...first.map(depthAt));
  const share = step.both ? t / 2 : t;
  const full = share / Math.tan(angle * DEG);
  const width = number(step.width, 'width', { from: 0.05, to: 1000, or: full });
  if (!Number.isFinite(width)) throw new Error('width is missing: how far back from the edge the bevel starts, in mm');

  // Two points half way up the plate mean both its edges at once: then there is no other side left to do
  const named = new Set(first.map(sameEdge)), across = step.both ? first.flatMap((e) => opposite(e, ofFace(e), t)).filter((e) => !named.has(sameEdge(e))) : [];
  const pairs = across.length ? [first, across] : [first];
  const grit = gritOf(step.grit, 60);
  let solid = bench.solid;
  let worked = 0;
  for (const list of pairs) {
    const chosen = new Set(list.map(sameEdge));
    const done = breakEdges(solid, { width, angle, pick: (e) => chosen.has(sameEdge(e)), side: (e) => ofFace(e).side, where: worksAt(ends) });
    solid = bench.keep(done.solid);
    worked += done.done;
    done.notes.forEach((n) => bench.note(n));
  }
  if (!worked) throw new Error('there is no sharp edge there');
  const was = bench.solid;
  bench.put(between(bench, solid, first, ends));
  markEdges(bench, was, pairs.flat(), GRIT[grit], 'ground', width + t);
  const taken = width * Math.tan(angle * DEG);
  const sharp = taken >= share - 0.03;
  bench.charge(1 + (worked / 100) * 0.4 * effortOf(bench.material));
  const wedge = step.both ? 2 * angle : angle;
  const left = sharp ? `a sharp ${Math.round(wedge)}° edge` : `${mm(step.both ? t - 2 * taken : t - taken)} is left at the edge`;
  return `Ground ${Math.round(worked)} mm of edge at ${angle}°${step.both ? ' from both sides' : ''}, ${mm(width)} wide: ${left}, ${GRIT[grit]} mm round`;

  // the edge on the far side of the plate, below this one
  function opposite(e, { face }, thick) {
    const middle = minus(times(plus(e.a, e.b), 0.5), times(face, thick));
    return featureEdges(meshOf(bench.solid), 25).filter((o) => o.convex && dot(ofFace(o).face, face) < -0.9 && near(middle, o.a, o.b) < Math.max(0.3, thick * 0.1));
  }
}

// What an edge was made with is not in the shape: it is remembered where the edge is (core/edges.js reads it).
const gritOf = (given, or) => {
  if (given === undefined || given === null) return or;
  if (GRIT[given]) return given;
  throw new Error(`grit is ${Object.keys(GRIT).join(' or ')}, got ${JSON.stringify(given)}`);
};

const corners = (solid) => featureEdges(meshOf(solid), 50).filter((e) => e.convex);

/** Remembers the edges that the wheel has made or changed. within: mm from the ones that were pointed at. */
function markEdges(bench, was, chosen, radius, how, within) {
  const before = new Map(corners(was).map((e) => [sameEdge(e), e.angle]));
  const made = corners(bench.solid).filter((e) => Math.abs((before.get(sameEdge(e)) ?? 0) - e.angle) > 0.5
    && chosen.some((c) => near(times(plus(e.a, e.b), 0.5), c.a, c.b) < within + 0.5));
  bench.add('edges', ...made.map(({ a, b }) => ({ a: a.map(tidy), b: b.map(tidy), radius, how })));
}

/** Along an edge that is there already, with a stone: no shape changes, only the corner itself. */
function hone(bench, step) {
  const { edges } = edgesFor(bench, step.edge ?? step.edges), grit = gritOf(step.grit, null);
  const list = edges.filter((e) => 180 - e.angle < 130);
  if (!list.length) throw new Error('that is a blunt corner: grind an edge there first, for example {do: \'grind\', edge, angle: 25, both: true}');
  const radius = grit ? GRIT[grit] : MADE.honed, sharpest = Math.min(...list.map((e) => 180 - e.angle));
  const long = list.reduce((s, e) => s + length(minus(e.b, e.a)), 0);
  bench.add('edges', ...list.map(({ a, b }) => ({ a: a.map(tidy), b: b.map(tidy), radius, how: grit ? 'ground' : 'honed' })));
  if (!grit && !(bench.material.hrc >= 45)) bench.note(`${bench.material.name} does not keep an edge as fine as that for long`);
  bench.charge(1 + long / 100 * 0.6);
  return `${grit ? 'Sharpened' : 'Honed'} ${Math.round(long)} mm of edge, ${Math.round(sharpest)}° between its faces: ${radius} mm round`;
}

// ----------------------------------------------------------------------------------- joining pieces

const METAL = new Set(['steel', 'aluminium', 'titanium', 'magnesium', 'copper', 'tungsten']);
const MELTS = new Set(['plastic', 'print', 'vinyl', 'rubber']);

function join(bench, step) {
  const how = HOW[String(step.how ?? 'weld').toLowerCase()];
  if (!how) throw new Error(`how must be weld, glue or braze, got ${JSON.stringify(step.how)}`);
  const second = secondPiece(bench, step);
  for (const { family, name } of [bench.material, second.row]) {
    if (how === 'weld' && !METAL.has(family) && !MELTS.has(family)) throw new Error(`${name} cannot be welded: it does not melt. Use how: 'glue'`);
    if (how === 'braze' && !METAL.has(family)) throw new Error(`${name} cannot be brazed. Use how: 'glue'`);
  }
  const other = placed(bench, second.solid, step);
  const gap = bench.solid.minGap(other, 200);
  if (gap > (how === 'weld' ? 1.2 : 0.3)) {
    const { min, max } = other.boundingBox();
    throw new Error(`the pieces do not touch: ${gap >= 200 ? 'they are more than 200 mm' : `they are ${mm(gap)}`} apart. The new one reaches from ${reaches({ min, max })}; the piece from ${reaches(bench.box())}`);
  }
  const [a, b] = [bench.solid, other];
  const both = bench.keep(a.add(other));
  const shared = (a.volume() + b.volume() - both.volume()) / 1000;
  if (shared * 1000 > 0.25 * Math.min(a.volume(), b.volume())) bench.note(`the pieces share ${cm3(shared)}. At a bench one of them would need a slot there; the shared part is counted once`);
  const seam = seamOf(both, a, b);
  const size = bead(bench, step, how);
  const added = size ? beadAlong(bench, seam.edges, size) : null;
  bench.put(added ? bench.keep(both.add(added)) : both);
  if (!seam.length && how === 'weld') bench.note('the pieces meet flush, so the weld is ground flat and does not show');
  const strength = how === 'weld' ? weldKeeps(bench.material, second.row) : null;
  if (strength?.why) bench.note(strength.why);
  const id = addPiece(bench, second, other, step, { how, bead: size });
  bench.add('seams', { how, piece: id, length: tidy(seam.length), bead: size, share: strength?.keeps ?? (how === 'braze' ? 0.45 : 0.15) });
  bench.set({ milled: true, extra: bench.state.extra + seamPrice(how, seam.length) + second.price });
  return `${{ weld: 'Welded', glue: 'Glued', braze: 'Brazed' }[how]} on ${cm3(b.volume() / 1000)}${seam.length ? `, ${Math.round(seam.length)} mm of seam` : ''}`;
}

// Notes what was joined on, with all that was joined to it before. What both take up counts as the new piece.
function addPiece(bench, second, solid, step, seam) {
  const first = bench.state.count + 1;
  const names = new Set(bench.state.joined.map((p) => p.id));
  const nameOf = (wanted) => { let id = wanted; for (let k = 2; names.has(id); k++) id = `${wanted} ${k}`; names.add(id); return id; };
  const id = nameOf(String(step.name ?? step.id ?? second.name ?? `piece ${first}`));
  // these outlive the step, unlike everything else that lies about on the bench
  const stays = (one) => lasting(one.translate([0, 0, 0]));
  const inner = second.joined.map((p, k) => ({ ...p, n: first + 1 + k, id: nameOf(p.id), solid: stays(placed(bench, p.solid, step)) }));
  const own = lasting(inner.length ? solid.subtract(bench.keep(unionOf(inner.map((p) => p.solid)))) : solid.translate([0, 0, 0]));
  const older = bench.state.joined.map((p) => {
    const left = p.solid.subtract(solid);
    return left.volume() < p.solid.volume() - 0.01 ? { ...p, solid: lasting(left) } : (left.delete(), p);
  }).filter((p) => !p.solid.isEmpty());
  const { id: material, row, base, untreated } = second;
  bench.set({
    joined: [...older, { n: first, id, material, row, base, untreated, solid: own, seam }, ...inner], count: first + inner.length, marked: true,
  });
  return id;
}

// The piece that is joined on: { solid, id and row of its material, joined (what it already carries), price, name }
function secondPiece(bench, step) {
  const other = step.material ?? null;
  if (other !== null && !known(bench, other)) throw new Error(`there is no material "${other}"`);
  const { row, id, base, untreated } = bench.state;
  const material = other === null || other === id ? { id, row, base, untreated } : { id: other, row: materialOf(other, bench.options.materials) };
  const own = (solid, price) => ({ solid, ...material, joined: [], price });
  if (step.stock) {
    const { solid } = makeStock(bench, step, typeof step.stock === 'string' ? step.stock : step.stock.shape);
    return own(solid, 2 + ((solid.volume() * (material.row.density ?? 2.7)) / 1e6) * (material.row.price ?? 10) * 1.1);
  }
  if (step.part) {
    const { parts, materials } = bench.options;
    const spec = typeof step.part === 'object' ? step.part : parts?.[step.part];
    if (!spec) {
      const ids = Object.keys(parts ?? {});
      throw new Error(`there is no part "${step.part}" to join here${ids.length ? `. There are ${ids.slice(0, 20).join(', ')}` : ''}. The second piece can also be given as shape: '3D code', or as stock: 'tube', size: […]`);
    }
    if ((bench.options.depth ?? 0) > 4) throw new Error('parts are joined to each other in a circle');
    const made = runPart({ material: bench.state.id, ...spec, ...(other ? { material: other } : {}) }, { materials, parts, depth: (bench.options.depth ?? 0) + 1 });
    if (!made.ok) throw new Error(`part ${typeof step.part === 'string' ? step.part : ''} does not work: ${made.error}`);
    bench.keep(made.solid);
    const its = made.material ?? other ?? spec.material ?? bench.state.id;
    const steel = materialOf(its, materials);
    const price = priceOf({ ...made, size: made.stock, measured: measure(meshOf(made.solid)) }, steel);
    return { solid: made.solid, id: its, row: steel, joined: made.joined ?? [], price, name: typeof step.part === 'string' ? step.part : undefined };
  }
  const { solid, flat } = drawing(bench, step.shape ?? step.code, 'shape');
  const whole = solid ?? bench.keep(flat.extrude(number(step.thickness ?? bench.state.thickness ?? undefined, 'thickness (the shape is flat)', { from: 0.05, to: 300 }), 0, 0, 1, true));
  return own(whole, piecePrice(blankOf(whole), material.row));
}

// How a piece that was drawn is made: out of plate when it is flat one way, else out of a block
function blankOf(solid) {
  const mesh = meshOf(solid);
  const { min, max } = solid.boundingBox();
  const size = minus(max, min);
  const measured = { volume: solid.volume(), area: solid.surfaceArea() };
  const flat = [0, 1, 2].filter((k) => size[k] <= 50 && [min, max].every((end) => Math.abs(faceAt(mesh, k, end[k]) * size[k] - measured.volume) < 0.01 * measured.volume));
  if (!flat.length) return { process: 'mill', size, measured };
  const thin = flat.reduce((a, k) => (size[k] < size[a] ? k : a));
  return { process: 'cut', size: [...size.filter((_, k) => k !== thin), size[thin]], measured };
}

// Area of the faces that lie in the plane where axis k is at `level`
function faceAt({ v, i }, k, level) {
  let area = 0;
  for (let t = 0; t < i.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => { const j = i[t + n] * 3; return [v[j], v[j + 1], v[j + 2]]; });
    if ([a, b, c].every((p) => Math.abs(p[k] - level) < 0.01)) area += length(cross(minus(b, a), minus(c, a))) / 2;
  }
  return area;
}

const known = (bench, id) => !!(bench.options.materials?.[id] ?? materialOf(id, bench.options.materials).density);

// The line along which the two pieces meet: inside corners that lie on both
function seamOf(both, a, b) {
  const [ta, tb] = [a, b].map((s) => new Bvh(meshOf(s)));
  const edges = featureEdges(meshOf(both), 8).filter((e) => {
    if (e.convex) return false;
    const middle = times(plus(e.a, e.b), 0.5);
    return ta.closest(middle).d < 0.05 && tb.closest(middle).d < 0.05;
  });
  return { edges, length: edges.reduce((n, e) => n + length(minus(e.b, e.a)), 0) };
}

function bead(bench, step, how) {
  if (step.bead === false || step.bead === 0 || how === 'glue') return 0;
  if (step.bead !== undefined && step.bead !== true) return number(step.bead, 'bead (its width in mm)', { from: 0.3, to: 30 });
  const t = bench.state.thickness ?? Math.min(...bench.box().size);
  return tidy(Math.max(1.2, Math.min(6, t * 0.8)) * (how === 'braze' ? 0.6 : 1));
}

function beadAlong(bench, edges, size) {
  const { Manifold } = wasm();
  if (!edges.length) return null;
  const r = size / 2;
  // short edges of a curve are taken together
  const lines = [];
  const left = [...edges];
  while (left.length && lines.length < 400) {
    const e = left.pop();
    let end = e.b;
    let more = true;
    while (more && length(minus(end, e.a)) < r) {
      const k = left.findIndex((o) => o.a.every((n, j) => Math.abs(n - end[j]) < 1e-3));
      more = k >= 0;
      if (more) end = left.splice(k, 1)[0].b;
    }
    lines.push([e.a, end]);
  }
  const ball = bench.keep(Manifold.sphere(r, 10));
  const at = new Map();
  const ballAt = (p) => {
    const key = p.map((n) => n.toFixed(2)).join();
    if (!at.has(key)) at.set(key, bench.keep(ball.translate(p)));
    return at.get(key);
  };
  return bench.keep(unionOf(lines.map(([p, q]) => bench.keep(Manifold.hull([ballAt(p), ballAt(q)])))));
}

// ------------------------------------------------------------------------------------ heat treatment

// Rockwell C and Brinell for the same steel
const BRINELL = [
  [0, 150], [10, 187], [20, 226], [25, 253], [30, 286], [35, 327], [40, 371], [45, 421], [50, 481], [54, 543], [56, 577], [58, 615],
  [60, 654], [62, 688], [65, 739],
];

function brinell(hrc) {
  const k = Math.max(1, BRINELL.findIndex(([c]) => c >= hrc));
  const [[c0, b0], [c1, b1]] = [BRINELL[k - 1], BRINELL[k]];
  return b0 + ((hrc - c0) / (c1 - c0)) * (b1 - b0);
}

// How an ordinary quenched and tempered alloy steel changes with its hardness: yield as a share of the
// ultimate strength, what it takes up before it breaks (J/cm3), how far a tensile bar stretches, and how
// readily a crack runs through it. Between handbook values for 4130, 4140, 4340 and 1045: a smooth bar takes
// up about as much at 45 HRC as at 30, a notched one only a fifth, and parts of a robot are full of notches.
const TEMPER = [
  // HRC, yield/uts, tough, stretch, brittle
  [0, 0.6, 105, 0.28, 0], [13, 0.68, 135, 0.25, 0.02], [25, 0.83, 145, 0.22, 0.02], [35, 0.87, 140, 0.195, 0.04],
  [40, 0.88, 125, 0.165, 0.08], [45, 0.89, 105, 0.135, 0.15], [50, 0.89, 85, 0.11, 0.23], [54, 0.86, 68, 0.09, 0.32],
  [58, 0.8, 48, 0.06, 0.42], [60, 0.77, 38, 0.045, 0.5], [62, 0.74, 28, 0.03, 0.58], [65, 0.68, 15, 0.01, 0.7],
];
const TOUGHEST = 170; // J/cm3: no steel that hardens takes up much more, however soft it is made

function temperOf(hrc) {
  const k = Math.max(1, TEMPER.findIndex(([h]) => h >= hrc));
  const [low, high] = [TEMPER[k - 1], TEMPER[k]];
  const [ratio, tough, stretch, brittle] = low.slice(1).map((x, n) => x + ((hrc - low[0]) / (high[0] - low[0])) * (high[n + 1] - x));
  return { ratio, tough, stretch, brittle };
}

// How tight a steel that cracks in the bend as it is bought can be folded once it is softer: 3 thicknesses at 37 HRC and
// 4 at 48 are what the makers of wear plate ask for. Harder than that it is not worth trying.
const softBend = (hrc) => (hrc > 48 ? null : Math.round((1 + Math.max(0, hrc - 10) ** 1.2 / 26) * 100) / 100);

// Harder steel is stronger and bites better, and stretches less before it breaks. A steel that is better or
// worse than the ordinary one at the hardness it is sold in stays so. Materials hardened in a design
// ({ from: 's7', heat: { hrc: 58 } }, catalog/own-materials.js) use this as well.
export function tempered(row, hrc) {
  const ratio = brinell(hrc) / brinell(row.hrc);
  const [was, now] = [temperOf(row.hrc), temperOf(hrc)];
  const uts = row.uts * ratio;
  const clean = (n) => Math.round(n * 100) / 100;
  // What makes D2 more brittle than its hardness explains is its coarse carbides, and no tempering removes those
  const brittle = row.brittle > was.brittle ? now.brittle + row.brittle - was.brittle : now.brittle * (row.brittle / was.brittle);
  const tough = Math.min(Math.max(row.tough, TOUGHEST), row.tough * Math.min(1.6, now.tough / was.tough));
  return {
    ...row, hrc, uts: Math.round(uts), yield: Math.round(uts * Math.min(0.93, (row.yield / row.uts) * (now.ratio / was.ratio))),
    hardness: Math.round(row.hardness * ratio), cut: clean(row.cut * ratio ** 0.35), tough: Math.round(tough),
    ...(row.kic ? { kic: Math.round(Math.min(100, row.kic * ((1 - Math.min(0.95, brittle)) / (1 - row.brittle)) ** 1.4)) } : {}),
    brittle: clean(Math.max(0, Math.min(0.95, brittle))), stock: false,
    bend: Number.isFinite(row.bend) ? clean(row.bend * (was.stretch / now.stretch)) : hrc < row.hrc ? softBend(hrc) : null,
    name: `${row.name.replace(/,?\s*(tempered,?)?\s*\d+ HRC$/, '')}, ${hrc} HRC`,
  };
}

// A row of its own for a steel at another hardness. It is always worked out from the steel as it was bought.
function treated(bench, { id, row, base = id, untreated = row }, hrc) {
  const next = { ...tempered(untreated, hrc), id: `${base}@${hrc}` };
  registerMaterial(next, bench.options.materials);
  return { row: next, id: next.id, base, untreated };
}

// The joined pieces go through the furnace as well, each as hard as its own steel gets
function inOven(bench, piece, asked) {
  const hrc = Math.max(piece.row.heat[0], Math.min(piece.row.heat[1], asked));
  const { id, ...rest } = treated(bench, { ...piece, id: piece.material }, hrc);
  return { ...rest, material: id };
}

function heat(bench, step) {
  const row = bench.material;
  const word = step.hrc ?? step.to;
  if (!row.heat || !Number.isFinite(row.hrc)) {
    bench.note(row.family === 'steel' ? `${row.name} does not harden: it has too little carbon. Nothing changes`
      : `${row.name} does not harden by heating and quenching. Nothing changes`);
    bench.charge(5);
    return 'Heated and quenched';
  }
  const [least, most] = row.heat;
  const asked = typeof word === 'string' && /ann|soft/.test(word) ? least : number(word, 'hrc (the hardness to reach)', { from: 0, to: 70 });
  const hrc = Math.max(least, Math.min(most, asked));
  if (hrc !== asked) bench.note(`${row.name} can be brought to ${least} to ${most} HRC, so it comes out at ${hrc}`);
  const soft = bench.state.joined.find((p) => p.row.family !== 'steel');
  if (soft) throw new Error(`${soft.id} is ${soft.row.name} and does not live through the furnace. Heat the steel first and join it afterwards`);
  const { row: next, ...known } = treated(bench, { ...bench.state, row }, hrc);
  bench.set({ row: next, ...known, hrc });
  if (bench.state.joined.length) {
    bench.set({
      joined: bench.state.joined.map((p) => ({ ...p, ...(p.material && p.row.heat && Number.isFinite(p.row.hrc) ? inOven(bench, p, asked) : { row: p.material ? p.row : next }), seam: { ...p.seam, treated: true } })),
    });
    if (bench.state.joined.some((p) => p.seam.how === 'glue')) bench.note('the glue burns away in the furnace: glue after the heat treatment');
    if (bench.state.joined.some((p) => p.seam.how === 'braze')) bench.note('the solder runs out in the furnace: braze after the heat treatment');
  }
  if (bench.state.colour || bench.state.paint.length) {
    bench.put(burnt(bench.solid, bench.state.joined));
    bench.set({ colour: null, paint: [] });
    bench.note('the paint burns off in the furnace: paint last');
  }
  bench.charge(8 + ((bench.solid.volume() * (row.density ?? 7.8)) / 1e6) * 6);
  if (bench.state.cracks) bench.note('the cracks from bending are still there and run further when it is hit');
  return `Heat treated to ${hrc} HRC: strength ${next.uts} MPa, toughness ${next.tough} J/cm³ (it was ${row.uts} and ${row.tough})`;
}

// ------------------------------------------------------------------------------- engraving, pressing

function engrave(bench, step) {
  const face = direction(step.face ?? step.normal, 'face', step.dir ? times(direction(step.dir, 'dir'), -1) : [0, 0, 1]);
  const depth = number(step.depth, 'depth', { from: 0.05, to: 200, or: 0.5 });
  const flat = step.text !== undefined && step.text !== null
    ? lettering(bench, String(step.text), number(step.size ?? step.height, 'size (height of the letters)', { from: 0.5, to: 1000, or: 10 }), step)
    : flatDrawing(bench, step.shape, 'text or shape');
  const at = point(step.at, 'at', [0, 0]);
  const top = faceUnder(bench, flat, Math.abs(face[2]) > 0.95 || at.length === 3 ? at : [...at, 0], face);
  if (!top) throw new Error(`there is no surface at ${spot(at)} on the ${step.face ?? 'top'} side. The piece reaches from ${reaches(bench.box())}`);
  const frame = facing(face, top.p, Array.isArray(step.rot) ? step.rot[2] ?? 0 : number(step.rot, 'rot', { or: 0 }));
  bench.charge(2);
  const what = step.text !== undefined && step.text !== null ? `"${step.text}"` : 'the shape';
  if (step.raised) {
    const block = bench.keep(bench.keep(flat.extrude(depth + 0.4)).translate([0, 0, -0.4]));
    const before = bench.solid.volume();
    bench.put(bench.keep(bench.solid.add(toWorld(bench, block, frame))));
    return `Raised ${what} by ${mm(depth)}: ${cm3((bench.solid.volume() - before) / 1000)} more`;
  }
  const tool = bench.keep(bench.keep(flat.extrude(depth + 5)).translate([0, 0, -depth]));
  const gone = take(bench, toWorld(bench, tool, frame), 'the engraving does not touch the piece');
  if (depth >= top.thick) bench.note(`${mm(depth)} is deeper than the ${mm(top.thick)} of material there, so it goes right through`);
  return `Engraved ${what} ${mm(depth)} deep: ${cm3(gone)} less`;
}

// The surface at the middle of the marking, or beside it if there is a hole just there
function faceUnder(bench, flat, at, face) {
  const { min, max } = flat.bounds();
  const { x, y } = facing(face, [0, 0, 0]);
  for (const [f, g] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.4], [0, -0.4], [0.48, 0], [-0.48, 0]]) {
    const aside = plus(times(x, f * (max[0] - min[0])), times(y, g * (max[1] - min[1])));
    const p = plus([...at, 0].slice(0, 3), aside);
    const found = surfaceAt(bench, at.length === 2 ? p.slice(0, 2) : p, times(face, -1));
    if (found) return { ...found, p: minus(found.p, aside) };
  }
  return null;
}

function lettering(bench, text, height, { weight = 700, spacing = 0 }) {
  const { contours, missing } = letterOutlines(text, height, { weight, spacing });
  if (missing.length) throw new Error(`the typeface has no ${missing.map((c) => `"${c}"`).join(', ')}`);
  if (!contours.length) throw new Error('text is empty');
  const { CrossSection } = wasm();
  const flat = bench.keep(CrossSection.nonZero(contours));
  // letters stand on their baseline: put the middle of the capitals at the point
  return bench.keep(flat.translate([0, -flat.bounds().min[1] - (flat.bounds().max[1] - flat.bounds().min[1]) / 2]));
}

// Stamps an area down between punch and die. Sheet keeps its thickness; the sloping sides stretch.
function press(bench, step) {
  const depth = number(step.depth, 'depth', { from: -200, to: 200 });
  if (Math.abs(depth) < 0.1) throw new Error('depth is how far to push the area down, in mm');
  const flat = flatDrawing(bench, step.shape, 'shape');
  const at = solidPoint(step.at, 'at');
  const inPlace = bench.keep(flat.translate([at[0], at[1]]));
  const under = surfaceAt(bench, [at[0], at[1]], [0, 0, -1]);
  const t = bench.state.thickness ?? under?.thick ?? bench.box().size[2];
  const most = 0.55 / (1 + (4 / 3) * tightest(bench.material));
  const gentle = (1.5 * Math.abs(depth)) / Math.sqrt((1 + most) ** 2 - 1);
  const slope = number(step.slope, 'slope (width of the sloping side)', { from: 0.3, to: 500, or: Math.max(gentle * 1.05, Math.abs(depth) + t) });
  const rings = 8;
  const { Manifold } = wasm();
  const column = (section) => bench.keep(section.extrude(2 * REACH, 0, 0, 1, true));
  const whole = column(inPlace);
  if (bench.keep(bench.solid.intersect(whole)).isEmpty()) throw new Error(`the pressed area is beside the piece, which reaches from ${reaches(bench.box())}`);
  // nested outlines, a step further in each time: every corner of the mesh then has a known height
  const parts = [bench.keep(bench.solid.subtract(whole))];
  const moved = [];                                                   // [where, how far down] for whatever else lies in the sheet
  const smooth = (f) => f * f * (3 - 2 * f);
  let outer = inPlace;
  let reached = 0;
  for (let k = 1; k <= rings; k++) {
    const inner = bench.keep(inPlace.offset((-slope * k) / rings, 'Miter', 3));
    const zone = column(bench.keep(outer.subtract(inner)));
    const band = bench.keep(bench.solid.intersect(zone));
    const [from, to] = [smooth((k - 1) / rings), smooth(k / rings)];
    const edge = polygonDistance(outer.toPolygons());
    const sinks = (one) => bench.keep(one.warp((p) => {
      const f = Math.min(1, edge(p[0], p[1]) / (slope / rings));
      p[2] -= depth * (from + (to - from) * f);
    }));
    moved.push([zone, sinks]);
    if (!band.isEmpty()) parts.push(sinks(band));
    reached = to;
    outer = inner;
    if (inner.isEmpty()) break;
  }
  if (!outer.isEmpty()) {
    const zone = column(outer);
    const flatPart = bench.keep(bench.solid.intersect(zone));
    const sinks = (one) => bench.keep(one.translate([0, 0, -depth]));
    moved.push([zone, sinks]);
    if (!flatPart.isEmpty()) parts.push(sinks(flatPart));
  } else bench.note(`the area is too small for its sloping sides of ${mm(slope)}, so it only reaches about ${mm(Math.abs(depth) * reached)}`);
  let out = bench.keep(Manifold.union(parts));
  bench.carry = (one) => bench.keep(Manifold.union([
    bench.keep(one.subtract(whole)), ...moved.map(([zone, sinks]) => [bench.keep(one.intersect(zone)), sinks]).filter(([p]) => !p.isEmpty()).map(([p, sinks]) => sinks(p)),
  ]));

  const steep = (1.5 * Math.abs(depth)) / slope;
  const stretch = Math.sqrt(1 + steep * steep) - 1;
  if (stretch > most) {
    const ring_ = bench.keep(bench.keep(inPlace.offset(-slope * 0.5 + 0.25, 'Round')).subtract(bench.keep(inPlace.offset(-slope * 0.5 - 0.25, 'Round'))));
    const b = ring_.bounds();
    const { CrossSection } = wasm();
    const half = bench.keep(bench.keep(CrossSection.square([b.max[0] - b.min[0], (b.max[1] - b.min[1]) * 0.55])).translate([b.min[0], b.min[1]]));
    if (!ring_.isEmpty()) out = bench.keep(out.subtract(column(bench.keep(ring_.intersect(half)))));
    bench.set({ cracks: bench.state.cracks + 1, sound: bench.state.sound * 0.6 });
    bench.note(`the sheet tears at the side of the pressing: it would have to stretch ${Math.round(stretch * 100)} %, and ${bench.material.name} takes ${Math.round(most * 100)} %. Press less deep, or give it a slope of ${mm(Math.ceil(gentle))}`);
  }
  bench.put(out);
  bench.charge(5);
  return `Pressed ${mm(Math.abs(depth))} ${depth > 0 ? 'down' : 'up'}, sides ${mm(slope)} wide`;
}

// Distance from a point to the nearest line of an outline
function polygonDistance(contours) {
  const lines = contours.flatMap((c) => c.map((p, k) => [p[0], p[1], c[(k + 1) % c.length][0] - p[0], c[(k + 1) % c.length][1] - p[1]]));
  return (x, y) => {
    let best = Infinity;
    for (const [px, py, dx, dy] of lines) {
      const f = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, (x - px - f * dx) ** 2 + (y - py - f * dy) ** 2);
    }
    return Math.sqrt(best);
  };
}
