// Turns part code into solids.
//
//   await initCad()                  loads Manifold, Rapier, the sandbox and the material list
//   runPart(spec, { materials })     { ok, error, line, logs, process, solid, name, … }
//       spec       a `parts` entry: { material, thickness, code, steps, name }
//       materials  the design's own materials, if any
//       error      complete sentence with the line number and the line itself in it
//       process    'cut' (flat shape through plate), 'mill', 'print' or 'sticker'
//       solid      a Manifold in mm in the part's own frame. The caller owns it: solid.delete()
//       also       notes [], pieces (separate lumps), thickness, flat, outline (contours of a cut
//                  part in mm), stock [x, y, z] and stages when the part has steps (core/craft.js)
//   runShape(code, { it, piece })    runs code and gives what it drew: { ok, flat | solid, logs, … }
//   breakEdges(solid, how)           rounds, bevels or grinds sharp edges (below)
//   wasm(), wasmBytes()              the one Manifold instance (from geometry.js)
//
// Agents' code runs in the sandbox (cad-prelude.js) and only makes a list of operations. This file
// checks that list and carries it out. Every WASM object made on the way is deleted at the end.

import { Sandbox, SUGGEST, NAMES, LIMIT, CAD_REFERENCE, allowance } from './cad-prelude.js';
import {
  initGeometry, wasm, wasmBytes, meshOf, measure, segments, gearOutline, letterOutlines,
  featureEdges, Bvh, vector, rotation, boundsOf,
} from './geometry.js';
import { craft } from './craft.js';

export { wasm, wasmBytes, CAD_REFERENCE };

const MOST_TRIANGLES = 40000;
const MOST_TIME = 3000;             // ms to carry out the operations
const { plus, minus, times, dot, cross, unit, length } = vector;

let sandbox = null;
let catalogue = null;

export async function initCad() {
  await initGeometry();
  sandbox ??= new Sandbox();       // it starts beside the rest of this. The first part waits for it if it has to
  try {
    catalogue ??= await import('./catalog.js');
  } catch {
    catalogue = null;                // tests without a catalogue: processes are guessed by name
  }
}

/** Sends the thread for part code away, with its 30 MB. The next part that needs it starts it again. */
export const restSandbox = () => sandbox?.close();

// ------------------------------------------------------------------------------------- materials

const GUESS = [
  [/tpu|nylon|pla|petg|abs|print/i, ['print']], [/ar\d|armou?r|ply|foam|cfrp|carbon|g10|gfrp/i, ['cut']],
  [/vinyl/i, ['cut']], [/./, ['cut', 'mill']],
];

export function materialOf(id, own = {}) {
  const home = own?.[id];
  if (home?.density) return { process: ['cut', 'mill'], ...home, id };      // worked out already
  const listed = catalogue?.MATERIALS?.[id];
  if (listed) return listed;
  if (home) {
    const base = materialOf(home.from ?? home.layers?.[0]?.material, {});
    return { ...base, id, name: home.name ?? id, process: home.process ?? (home.layers ? ['cut'] : base.process), ...plain(home) };
  }
  return { id, name: id, process: GUESS.find(([rule]) => rule.test(id || '?'))[1] };
}

// A material that came out of heat treatment on the bench (core/craft.js). Robots look materials up by
// id: `own` is the table of the robot being built, the shared one serves everything built after it.
export function registerMaterial(row, own) {
  for (const table of [own, catalogue?.MATERIALS]) {
    if (table && !Object.isFrozen(table)) table[row.id] = row;
  }
}

const plain = (home) => Object.fromEntries(Object.entries(home).filter(([k]) => !['from', 'layers', 'heat'].includes(k)));

// ----------------------------------------------------------------------------------------- parts

export function runPart(spec, options = {}) {
  if (spec?.steps?.length) return craft(spec, options);
  const name = spec?.name ?? spec?.id ?? 'part';
  const made = runShape(spec?.code);
  if (!made.ok) return { ...made, name, process: null, solid: null };
  try {
    return finishPart(spec, made, options);
  } catch (e) {
    return failed(spec.code, e, made.logs, { name, process: null, solid: null });
  }
}

// From what the code drew to a part: flat shapes get their thickness, solids are checked.
export function finishPart(spec, made, { materials } = {}) {
  const name = spec.name ?? spec.id ?? 'part';
  const material = materialOf(spec.material, materials);
  const can = material.process ?? ['cut', 'mill'];
  const notes = [...(made.notes ?? [])];
  const extra = { name, logs: made.logs, notes, flat: false, thickness: null, outline: null };
  let { solid } = made;

  if (made.flat) {
    const sticker = spec.material === 'vinyl' || material.family === 'vinyl';
    const t = sticker ? 0.2 : thicknessOf(spec);
    if (!t.ok && !sticker) {
      made.flat.delete();
      throw new Error(t.say);
    }
    const thick = sticker ? 0.2 : t.mm;
    extra.outline = made.flat.toPolygons().map((c) => c.map(([x, y]) => [tidy(x), tidy(y)]));
    solid = made.flat.extrude(thick, 0, 0, 1, true);
    made.flat.delete();
    Object.assign(extra, { flat: true, thickness: thick });
    extra.process = sticker ? 'sticker' : can.includes('cut') ? 'cut' : can.includes('print') ? 'print' : 'mill';
  } else {
    extra.process = can.includes('mill') ? 'mill' : can.includes('print') ? 'print' : 'mill';
    if (!can.includes('mill') && !can.includes('print')) {
      notes.push(`${material.name} comes as plate and is normally cut flat. A solid like this is carved out of a stack of it, which is slow and dear.`);
    }
    if (spec.thickness) notes.push('The thickness is not used: the code already gives a solid.');
  }
  return { ok: true, error: null, line: null, ...extra, ...inspectSolid(solid, notes) };
}

const tidy = (n) => Math.round(n * 1000) / 1000;

function thicknessOf(spec) {
  const mm = Number(spec.thickness);
  if (spec.thickness === undefined || spec.thickness === null || spec.thickness === '') {
    return { say: 'the code gives a flat shape, so the part needs a thickness in mm (it is cut from plate). For a solid, end the code with .extrude(h)' };
  }
  if (!(mm > 0) || mm > 300) return { say: `the thickness must be between 0 and 300 mm, got ${JSON.stringify(spec.thickness)}` };
  return { ok: true, mm };
}

// Last look at a solid: how many lumps, how big, what it was cut from
export function inspectSolid(solid, notes = []) {
  const box = solid.boundingBox();
  const size = minus(box.max, box.min);
  const lumps = solid.decompose();
  const pieces = lumps.length;
  if (pieces > 1) {
    const sizes = lumps.map((l) => l.volume() / 1000).sort((a, b) => b - a);
    const list = sizes.slice(0, 4).map((v) => `${v.toFixed(v < 1 ? 2 : 1)} cm³`).join(', ');
    notes.push(`The part is in ${pieces} separate pieces (${list}${pieces > 4 ? ', …' : ''}). They hold together only if something else joins them.`);
  }
  lumps.forEach((l) => l.delete());
  if (Math.max(...size) > 6000) notes.push(`The part is ${Math.round(Math.max(...size))} mm long. Sizes are in millimetres.`);
  if (Math.max(...size) < 1) notes.push(`The part is only ${Math.max(...size).toFixed(2)} mm across. Sizes are in millimetres.`);
  return { solid, pieces, stock: size.map(tidy) };
}

// ------------------------------------------------------------------------------- running the code

// marked: `it` has paint or joined pieces on it, whose marks have to come through
export function runShape(code, { it = null, piece = null, notes = [], forgive = true, marked = false } = {}) {
  if (!sandbox) throw new Error('the CAD system is not loaded yet: await initCad() first');
  if (typeof code !== 'string' || !code.trim()) {
    return { ok: false, error: 'the part has no code. Write some that ends with a shape, for example rect(80, 40, {r: 5})', line: null, logs: [] };
  }
  if (code.length > LIMIT.code) {
    return { ok: false, error: `the code is ${code.length} characters long, the most is ${LIMIT.code}`, line: null, logs: [] };
  }
  const answer = sandbox.run({ code, it: !!it, piece });
  if (!answer.json) return explain(code, answer);
  let tree;
  try {
    tree = readTree(answer.json);
  } catch (e) {
    return { ok: false, error: `the code did not give a usable shape: ${e.message}`, line: null, logs: [] };
  }
  const { logs } = tree;
  if (!tree.nodes) return { ok: false, error: noShape(code, tree), line: null, logs };
  if (tree.guessed && !forgive) return { ok: false, error: noShape(code, { got: null, loose: [] }), line: null, logs };
  const work = new Evaluator(tree, it, notes, marked);
  try {
    const value = work.run();
    return { ok: true, error: null, line: null, logs, notes, [value.flat ? 'flat' : 'solid']: value.s };
  } catch (e) {
    return failed(code, e, logs);
  } finally {
    work.clean();
  }
}

function readTree(json) {
  if (json.length > 24e6) throw new Error('it is too large');
  const tree = JSON.parse(json);
  tree.logs = (Array.isArray(tree.logs) ? tree.logs : []).slice(0, LIMIT.logs + 1).map((l) => String(l).slice(0, 400));
  if (!tree.nodes) return tree;
  if (!Array.isArray(tree.nodes) || !Array.isArray(tree.roots) || !tree.roots.length) throw new Error('it is damaged');
  if (tree.nodes.length > LIMIT.nodes) {
    throw new Error(`it is made of ${tree.nodes.length} operations, the most is ${LIMIT.nodes}. Use .ring() and .grid() for copies`);
  }
  tree.nodes.forEach((n, i) => {
    const good = n && typeof n.o === 'string' && Object.hasOwn(OPS, n.o) && Array.isArray(n.a) && Array.isArray(n.k)
      && n.k.every((k) => Number.isInteger(k) && k >= 0 && k < i);
    if (!good) throw new Error('it holds an operation that does not exist');
    checkNumbers(n.a, 0);
  });
  if (!tree.roots.every((r) => Number.isInteger(r) && r >= 0 && r < tree.nodes.length)) throw new Error('it is damaged');
  return tree;
}

function checkNumbers(v, depth) {
  if (typeof v === 'number') {
    if (!Number.isFinite(v) || Math.abs(v) > 1e7) throw new Error(`it uses the number ${v}`);
  } else if (v && typeof v === 'object') {
    if (depth > 4) throw new Error('it is damaged');
    for (const inner of Array.isArray(v) ? v : Object.values(v)) checkNumbers(inner, depth + 1);
  }
}

// ---------------------------------------------------------------------------------- saying it well

function sourceLine(code, line) {
  const text = line ? code.split('\n')[line - 1]?.trim() : '';
  return text ? `\n    ${line} | ${text.length > 110 ? `${text.slice(0, 110)}…` : text}` : '';
}

function withLine(code, say, line) {
  return line ? `line ${line}: ${say}${sourceLine(code, line)}` : say;
}

function failed(code, e, logs = [], extra = {}) {
  const line = e.line ?? null;
  let say = e.message;
  if (e.name === 'ManifoldError') {
    say = e.code === 'ResultTooLarge' ? 'the shape became too large to work out'
      : `this step has no valid result (${e.message}). Check for zero sizes or a shape that crosses itself`;
  } else if (e.name === 'RuntimeError') say = 'the shape could not be worked out. Try a simpler way to build it';
  return { ok: false, error: withLine(code, say, line), line, logs, ...extra };
}

// The real name closest to a mistyped one, or null
export function nearestName(word, names) {
  let best = null;
  let least = Math.max(1, Math.floor(word.length * 0.34)) + 0.5;
  for (const name of names) {
    const [a, b] = [word.toLowerCase(), name.toLowerCase()];
    let row = Array.from({ length: b.length + 1 }, (_, k) => k);
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      row = next;
    }
    if (row[b.length] < least) { least = row[b.length]; best = name; }
  }
  return best;
}

// Errors from the engine say little ("not a function"). Find the name in the code and say more.
function explain(code, { name, message, error, line, column, logs, kerf }) {
  const source = line ? code.split('\n')[line - 1] ?? '' : '';
  const before = column ? source.slice(0, column - 1) : '';
  let say = message ?? error;
  if (name === 'Timeout' || message === 'interrupted') {
    say = `the code ran longer than ${LIMIT.ms / 1000} s and was stopped. Look for a loop that never ends${loopLines(code)}, or do less work`;
    line = null;
  } else if (name === 'Crash') say = error;
  else if (/^could not load module/.test(message ?? '')) {
    say = 'there are no modules here. Leave import and export out; all drawing functions are there already';
    line ??= code.split('\n').findIndex((l) => /^\s*(import|export)\b/.test(l)) + 1 || null;
  } else if (message === 'out of memory') {
    say = `the code used more than ${LIMIT.memory >> 20} MB of memory. Look for a list that keeps growing`;
  } else if (message === 'stack overflow' || /call stack/i.test(message ?? '')) {
    say = 'the code calls itself too deeply. Look for a function that never stops calling itself';
  } else if (/is not defined$/.test(message ?? '')) {
    say = unknownName(/'(.+?)'/.exec(message)?.[1] ?? '');
  } else if (/is not initialized$/.test(message ?? '')) {
    say = `${message}: a name is used before its line has run, or a variable has the same name as the function it calls (const hull = hull(…))`;
  } else if (message === 'not a function') {
    const called = /([\w$.\])]+)\s*$/.exec(before)?.[1] ?? /([\w$.]+)\s*\($/.exec(source.slice(0, (column ?? 0)))?.[1];
    say = called ? `${called} is not a function` : 'something that is not a function is called here';
  } else if (/cannot read property/.test(message ?? '')) {
    say = `${message}. Whatever stands in front of the dot has no value`;
  } else if (name === 'SyntaxError') {
    say = `the code cannot be read here: ${message}`;
    if (/^\s*(import|export)\b/.test(source)) say = 'there are no modules here. Leave import and export out; all drawing functions are there already';
  } else if (!kerf && name !== 'Error') say = `${message} (${name})`;
  return { ok: false, error: withLine(code, say, line), line: line ?? null, logs: logs ?? [] };
}

// Lines that start a loop: the engine cannot say where it was stopped
function loopLines(code) {
  const lines = code.split('\n').flatMap((l, k) => (/\b(while|for|do)\b/.test(l.replace(/\/\/.*/, '')) ? [k + 1] : []));
  if (!lines.length) return '';
  return lines.length > 6 ? '' : ` (${lines.length > 1 ? 'loops on lines' : 'the loop on line'} ${lines.join(', ')})`;
}

function unknownName(word) {
  if (Object.hasOwn(SUGGEST, word)) return `there is no ${word} here, use ${SUGGEST[word]}`;
  const near = nearestName(word, NAMES);
  return `${word} is not defined${near ? `, did you mean ${near}?` : `. The drawing functions are: ${NAMES.join(', ')}`}`;
}

function noShape(code, { got, loose = [] }) {
  if (got) return `the code must end with a shape, but it ended with ${got}. Put the finished shape on the last line, or return it`;
  if (!loose.length) return 'the code made no shape. Put the finished shape on the last line, or return it';
  const list = loose.map((n) => `line ${n.l}`).join(', ');
  return `the code does not end with a shape, and it made several that are not joined (${list}). Put the finished one on the last line, or return it`;
}

// -------------------------------------------------------------------------- carrying out the list

class Trouble extends Error {}

class Evaluator {
  constructor({ nodes, roots }, it, notes, marked) {
    this.nodes = nodes;
    this.roots = roots;
    this.it = it;
    this.notes = notes;
    this.marked = marked;
    this.made = new Set();
    this.values = new Array(nodes.length);
    this.pending = 0;
    this.spent = allowance(MOST_TIME);
  }

  // Remembers a WASM object so that it is deleted at the end
  keep(object) {
    this.made.add(object);
    return object;
  }

  clean() {
    for (const object of this.made) object.delete();
    this.made.clear();
  }

  note(node, say) {
    if (this.notes.length < 12) this.notes.push(`line ${node.l}: ${say}`);
  }

  run() {
    this.nodes.forEach((node, i) => { this.values[i] = this.step(node); });
    const results = this.roots.map((r) => this.values[r]);
    const root = this.nodes[this.roots[0]];
    if (results.length > 1 && results.some((r) => r.flat !== results[0].flat)) {
      throw new Trouble('the code gives flat shapes and solids together. Give one or the other');
    }
    const whole = results.length > 1 ? OPS.union(this, { ...root, a: [] }, results) : results[0];
    return whole.flat ? this.finishFlat(whole, root) : this.finishSolid(whole, root);
  }

  step(node) {
    if (this.spent()) {
      const e = new Trouble(`the part takes longer than ${MOST_TIME / 1000} s to work out. Use fewer copies, fewer points or a coarser res`);
      e.line = node.l;
      throw e;
    }
    try {
      return OPS[node.o](this, node, node.k.map((k) => this.values[k]));
    } catch (e) {
      e.line ??= node.l || null;
      throw e;
    }
  }

  finishFlat(value, node) {
    const s = this.keep(value.s.simplify(0.002));
    if (s.isEmpty() || s.area() < 1e-4) this.explainEmpty(node);
    if (s.numVert() > 12000) throw new Trouble(`the outline has ${s.numVert()} points, the most is 12000`);
    this.made.delete(s);
    return { s, flat: true };
  }

  finishSolid(value, node) {
    if (value.s.status() !== 'NoError') {
      throw new Trouble(`the solid is not valid (${value.s.status()}). Look for zero sizes or shapes that cross themselves`);
    }
    if (value.s.isEmpty() || value.s.volume() < 1e-3) this.explainEmpty(node);
    let s = this.keep((this.marked ? value.s : this.keep(value.s.asOriginal())).simplify(0.004));
    if (s.isEmpty()) s = value.s;
    const { min, max } = s.boundingBox();
    const loose = Math.max(0.1, length(minus(max, min)) * 0.002);
    for (let off = 0.015; s.numTri() > MOST_TRIANGLES && off < loose; off *= 1.6) s = this.keep(s.simplify(off));
    if (s.numTri() > MOST_TRIANGLES) {
      throw new Trouble(`the part has ${s.numTri()} triangles, the most is ${MOST_TRIANGLES}. Use fewer copies or a coarser res`);
    }
    this.made.delete(s);
    return { s, flat: false };
  }

  // Nothing left: find the first operation that lost everything
  explainEmpty(last) {
    for (let i = 0; i < this.nodes.length; i++) {
      const value = this.values[i];
      const empty = value.flat ? value.s.isEmpty() : value.s.isEmpty() || Math.abs(value.s.volume()) < 1e-6;
      if (!empty) continue;
      const node = this.nodes[i];
      const e = new Trouble(EMPTY[node.o] ?? `${node.o} leaves nothing here`);
      e.line = node.l;
      throw e;
    }
    const e = new Trouble('nothing is left of the shape at the end');
    e.line = last.l;
    throw e;
  }

  // Booleans are put off by Manifold and then done together, which is much faster. Now and then
  // they have to be carried out, or the time limit would mean nothing.
  solid(s, tris, box) {
    this.keep(s);
    this.pending += tris;
    let count = tris;
    if (this.pending > 20000) {
      count = s.numTri();
      this.pending = 0;
      if (count > 400000) throw new Trouble(`the solid has ${count} triangles at this point, far more than the ${MOST_TRIANGLES} a part may have`);
    }
    return { s, flat: false, tris: count, lo: box.lo, hi: box.hi };
  }

  flat(s, points, box) {
    this.keep(s);
    if (points > 60000) throw new Trouble(`the outline has about ${points} points at this point, the most is 12000 in the end`);
    return { s, flat: true, tris: points, lo: box.lo, hi: box.hi };
  }

  outline(points) {
    const { CrossSection } = wasm();
    const s = new CrossSection([points]);
    if (s.isEmpty()) {
      // drawn clockwise, or crossing itself: fill whatever it encloses
      s.delete();
      return this.flat(CrossSection.nonZero([points]), points.length, boxOf(points));
    }
    return this.flat(s, points.length, boxOf(points));
  }
}

const EMPTY = {
  sub: 'after this cut nothing is left. The part that is taken away covers the whole shape',
  and: 'these shapes do not overlap, so there is nothing that both have',
  grow: 'shrinking by this much leaves nothing',
  trim: 'the whole solid lies on the side that is cut away. trim keeps the side the arrow points to',
  shell: 'nothing is left of the shape',
  revolve: 'revolve uses only what lies at x above 0, and there is nothing there. Move the flat shape to the right first',
};

const boxOf = (points) => {
  const n = points[0]?.length ?? 2;
  const lo = Array(n).fill(Infinity);
  const hi = Array(n).fill(-Infinity);
  for (const p of points) {
    for (let j = 0; j < n; j++) { lo[j] = Math.min(lo[j], p[j]); hi[j] = Math.max(hi[j], p[j]); }
  }
  return { lo, hi };
};
const around = (values) => ({
  lo: values[0].lo.map((_, j) => Math.min(...values.map((v) => v.lo[j]))),
  hi: values[0].hi.map((_, j) => Math.max(...values.map((v) => v.hi[j]))),
});
const apart = (a, b) => a.lo.some((n, j) => n > b.hi[j] + 1e-6 || a.hi[j] < b.lo[j] - 1e-6);
const cornersOf = ({ lo, hi }) => (lo.length === 2
  ? [[lo[0], lo[1]], [hi[0], lo[1]], [lo[0], hi[1]], [hi[0], hi[1]]]
  : [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]]));
const throughBox = (box, f) => boxOf(cornersOf(box).map(f));

const DEG = Math.PI / 180;
const ringPoints = (n, r, from = 0) => Array.from({ length: n }, (_, k) => {
  const t = from + (k / n) * 2 * Math.PI;
  return [r * Math.cos(t), r * Math.sin(t)];
});

function howMany(n, tris, what) {
  if (!Number.isInteger(n) || n < 1 || n > 100000) throw new Trouble(`${what}: ${n} copies cannot be made`);
  if (n * tris > 400000) {
    throw new Trouble(`${n} copies of this would have about ${n * tris} triangles. A part may have ${MOST_TRIANGLES}`);
  }
}

// ---------------------------------------------------------------------------------- the operations
// (work, node, values of the shapes it is made from) → value

const OPS = {
  it(work) {
    const { min, max } = work.it.boundingBox();
    // a copy, because values are deleted at the end and the original is not ours
    return work.solid(work.it.translate([0, 0, 0]), work.it.numTri(), { lo: min, hi: max });
  },

  rect(work, { a: [w, h, r, chamfer] }) {
    const [x, y] = [w / 2, h / 2];
    if (!r && !chamfer) return work.outline([[-x, -y], [x, -y], [x, y], [-x, y]]);
    const cut = r || chamfer;
    const n = r ? segments(r) / 4 : 1;
    const points = [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], q) => (
      Array.from({ length: n + 1 }, (_, k) => {
        const t = (q + k / n) * (Math.PI / 2);
        return [sx * (x - cut) + cut * Math.cos(t), sy * (y - cut) + cut * Math.sin(t)];
      })));
    return work.outline(points);
  },
  circle: (work, { a: [r, n] }) => work.outline(ringPoints(n || segments(r), r)),
  ellipse: (work, { a: [rx, ry] }) => work.outline(ringPoints(segments(Math.max(rx, ry)), 1).map(([x, y]) => [x * rx, y * ry])),
  poly: (work, { a: [points] }) => work.outline(points),
  ngon: (work, { a: [n, r] }) => work.outline(ringPoints(n, r)),
  star: (work, { a: [n, ro, ri] }) => work.outline(ringPoints(n * 2, 1).map(([x, y], k) => (
    k % 2 ? [x * ri, y * ri] : [x * ro, y * ro]))),
  slot(work, { a: [length_, r] }) {
    const half = length_ / 2 - r;
    const n = segments(r);
    const points = Array.from({ length: n + 2 }, (_, k) => {
      const right = k <= n / 2;
      const t = -Math.PI / 2 + ((right ? k : k - 1) / n) * 2 * Math.PI;
      return [(right ? half : -half) + r * Math.cos(t), r * Math.sin(t)];
    });
    return work.outline(points);
  },
  ring0(work, { a: [ro, ri] }) {
    const outer = work.outline(ringPoints(segments(ro), ro));
    const inner = work.outline(ringPoints(segments(ri), ri));
    return work.flat(outer.s.subtract(inner.s), outer.tris + inner.tris, outer);
  },
  gear(work, { a: [teeth, module, bore, pressure, inside, backlash] }) {
    const wheel = work.outline(gearOutline(teeth, module, { pressure, inside, backlash }));
    if (!bore) return wheel;
    const hole = work.outline(ringPoints(segments(bore / 2), bore / 2));
    return work.flat(wheel.s.subtract(hole.s), wheel.tris + hole.tris, wheel);
  },
  text(work, { a: [words, height, weight, spacing, align] }) {
    const { contours, missing } = letterOutlines(words, height, { weight, spacing, align });
    if (missing.length) throw new Trouble(`text: the typeface has no ${missing.map((c) => `"${c}"`).join(', ')}. It has the Latin letters, digits and common signs`);
    if (!contours.length) throw new Trouble(`text: nothing in ${JSON.stringify(words)} can be drawn`);
    const { CrossSection } = wasm();
    return work.flat(CrossSection.nonZero(contours), contours.flat().length, boxOf(contours.flat()));
  },
  path(work, { a: [points, smooth, closed, width] }) {
    const line = smooth && points.length > 2 ? curveThrough(points, closed) : points;
    return width ? stroke(work, line, closed, width) : work.outline(line);
  },
  arc(work, { a: [r, from, to, width] }) {
    const turn = Math.max(-360, Math.min(360, to - from));
    const n = Math.max(2, Math.ceil((segments(r + width / 2) * Math.abs(turn)) / 360));
    const at = (radius, k) => {
      const t = (from + (turn * k) / n) * DEG;
      return [radius * Math.cos(t), radius * Math.sin(t)];
    };
    if (Math.abs(turn) === 360) return OPS.ring0(work, { a: [r + width / 2, r - width / 2] });
    const steps = [...Array(n + 1).keys()];
    const outer = steps.map((k) => at(r + width / 2, k));
    const inner = r - width / 2 > 1e-6 ? steps.map((k) => at(r - width / 2, k)).reverse() : [[0, 0]];
    const points = [...outer, ...inner];
    return work.outline(turn < 0 ? points.reverse() : points);
  },

  // ---- both kinds

  union(work, node, all) {
    const { CrossSection, Manifold } = wasm();
    const tris = all.reduce((n, v) => n + v.tris, 0);
    const Kind = all[0].flat ? CrossSection : Manifold;
    return work[all[0].flat ? 'flat' : 'solid'](Kind.union(all.map((v) => v.s)), tris, around(all));
  },
  sub(work, node, [from, ...tools]) {
    const { CrossSection, Manifold } = wasm();
    const useful = tools.filter((t, k) => {
      if (!apart(from, t)) return true;
      const which = tools.length > 1 ? `shape ${k + 1} of this cut` : 'this cut';
      work.note(node, `${which} does not touch the part, so nothing was removed (it lies at ${place(t)}, the part at ${place(from)})`);
      return false;
    });
    if (!useful.length) return from;
    const tris = useful.reduce((n, v) => n + v.tris, from.tris);
    const Kind = from.flat ? CrossSection : Manifold;
    return work[from.flat ? 'flat' : 'solid'](Kind.difference([from.s, ...useful.map((v) => v.s)]), tris, from);
  },
  and(work, node, all) {
    const { CrossSection, Manifold } = wasm();
    const Kind = all[0].flat ? CrossSection : Manifold;
    const box = {
      lo: all[0].lo.map((_, j) => Math.max(...all.map((v) => v.lo[j]))),
      hi: all[0].hi.map((_, j) => Math.min(...all.map((v) => v.hi[j]))),
    };
    if (box.lo.some((n, j) => n >= box.hi[j])) throw new Trouble(EMPTY.and);
    return work[all[0].flat ? 'flat' : 'solid'](Kind.intersection(all.map((v) => v.s)), all.reduce((n, v) => n + v.tris, 0), box);
  },
  move(work, { a }, [v]) {
    const box = { lo: v.lo.map((n, j) => n + a[j]), hi: v.hi.map((n, j) => n + a[j]) };
    return same(work, v, v.s.translate(a), box);
  },
  turn(work, { a }, [v]) {
    if (v.flat) {
      const [c, s] = [Math.cos(a[0] * DEG), Math.sin(a[0] * DEG)];
      return same(work, v, v.s.rotate(a[0]), throughBox(v, ([x, y]) => [c * x - s * y, s * x + c * y]));
    }
    const R = rotation(a);
    return same(work, v, v.s.rotate(a), throughBox(v, (p) => R.map((row) => dot(row, p))));
  },
  scale(work, { a }, [v]) {
    return same(work, v, v.s.scale(a), throughBox(v, (p) => p.map((n, j) => n * a[j])));
  },
  mirror(work, { a: [axis] }, [v]) {
    const j = 'xyz'.indexOf(axis);
    const normal = v.lo.map((_, k) => +(k === j));
    return same(work, v, v.s.mirror(normal), throughBox(v, (p) => p.map((n, k) => (k === j ? -n : n))));
  },
  hull(work, { a: [points = []] }, all) {
    const { CrossSection, Manifold } = wasm();
    const flat = all.length ? all[0].flat : points[0].length === 2;
    const box = around([...all, ...points.map((p) => ({ lo: p, hi: p }))]);
    if (flat) {
      // points become tiny squares: a flat hull takes outlines only
      const dots = points.map(([x, y]) => [[x, y], [x + 1e-6, y], [x, y + 1e-6]]);
      return work.flat(CrossSection.hull([...all.map((v) => v.s), ...dots]), 200, box);
    }
    const s = Manifold.hull([...all.map((v) => v.s), ...points]);
    if (s.isEmpty() || s.volume() < 1e-6) {
      s.delete();
      throw new Trouble('hull: the points all lie in one plane, so the hull has no volume');
    }
    return work.solid(s, s.numTri(), box);
  },
  grow(work, { a: [d, corner] }, [v]) {
    if (!d) return v;
    const join = { round: 'Round', sharp: 'Miter', chamfer: 'Bevel' }[corner] ?? 'Round';
    const s = v.s.offset(d, join, 8, segments(Math.abs(d)));
    if (s.isEmpty()) {
      s.delete();
      throw new Trouble(`${EMPTY.grow}: the shape is ${widest(v.s).toFixed(1)} mm wide at its widest`);
    }
    return work.flat(s, s.numVert(), { lo: v.lo.map((n) => n - d * 1.5), hi: v.hi.map((n) => n + d * 1.5) });
  },
  shell(work, node, [v]) {
    const [t, open = []] = node.a;
    if (v.flat) {
      const inner = work.keep(v.s.offset(-t, 'Miter', 8, 0));
      if (inner.isEmpty()) {
        work.note(node, `shell(${t}): the shape is too narrow to have a hole inside, so it stays full`);
        return v;
      }
      return work.flat(v.s.subtract(inner), v.tris * 2, v);
    }
    return hollow(work, node, v, t, open);
  },
  round(work, node, [v]) {
    const [r] = node.a;
    if (v.flat) return roundFlat(work, node, v, r);
    const done = breakEdges(v.s, { r });
    done.notes.forEach((n) => work.note(node, `round(${r}): ${n}`));
    return work.solid(done.solid, done.solid.numTri(), v);
  },
  ring(work, node, [v]) {
    if (v.flat) {
      const [n, r, from, to] = node.a;
      howMany(n, v.tris / 4, 'ring');
      return repeat(work, v, angles(n, from, to).map((deg) => (s) => {
        const out = work.keep(s.translate([r, 0]));
        return out.rotate(deg);
      }), { lo: v.lo.map(() => -far(v) - Math.abs(r)), hi: v.hi.map(() => far(v) + Math.abs(r)) });
    }
    const [n, axis, r, from, to] = node.a;
    howMany(n, v.tris, 'ring');
    const a = unit(axis);
    // copies are first moved out by r: along x for the z and y axes, along y for the x axis
    const out = Math.abs(a[0]) > 0.9 ? [0, r, 0] : unit(minus([1, 0, 0], times(a, a[0]))).map((k) => k * r);
    const reach = far(v) + Math.abs(r);
    return repeat(work, v, angles(n, from, to).map((deg) => (s) => work.keep(s.translate(out)).transform(about(a, deg))),
      { lo: [-reach, -reach, -reach], hi: [reach, reach, reach] });
  },
  grid(work, node, [v]) {
    const [n, d] = v.flat ? [node.a.slice(0, 2), node.a.slice(2)] : node.a;
    const count = n.reduce((p, k) => p * k, 1);
    howMany(count, v.flat ? v.tris / 4 : v.tris, 'grid');
    const places = [[]];
    n.forEach((k, j) => {
      const next = [];
      for (const p of places) for (let i = 0; i < k; i++) next.push([...p, (i - (k - 1) / 2) * d[j]]);
      places.splice(0, places.length, ...next);
    });
    const half = n.map((k, j) => (Math.abs(d[j]) * (k - 1)) / 2);
    return repeat(work, v, places.map((p) => (s) => s.translate(p)),
      { lo: v.lo.map((k, j) => k - half[j]), hi: v.hi.map((k, j) => k + half[j]) });
  },

  // ---- flat to solid

  extrude(work, node, [v]) {
    const [h, { twist, taper, centre, chamfer, steps }] = node.a;
    const height = Math.abs(h);
    const base = centre ? -height / 2 : Math.min(0, h);
    const [tx, ty] = [taper].flat().length === 2 ? taper : [taper, taper];
    const reach = Math.max(1, tx, ty) * (twist ? Math.SQRT2 : 1);
    const wide = Math.max(...[...v.lo, ...v.hi].map(Math.abs)) * reach;
    const box = twist || tx !== 1 || ty !== 1
      ? { lo: [-wide, -wide, base], hi: [wide, wide, base + height] }
      : { lo: [...v.lo, base], hi: [...v.hi, base + height] };
    let s;
    if (chamfer) s = chamfered(work, node, v, height, chamfer, { twist, tx, ty, steps });
    else {
      const flat = twist ? work.keep(refined(v.s, twist)) : v.s;
      const cuts = steps || (twist ? Math.min(400, Math.ceil(Math.abs(twist) / 5)) : 0);
      howMany(cuts + 1, flat.numVert() * 2, 'extrude with a twist');
      s = flat.extrude(height, cuts, twist, [tx, ty]);
    }
    const placed = base ? work.keep(s).translate([0, 0, base]) : s;
    const value = work.solid(placed, v.s.numVert() * 4, box);
    if (!twist && !chamfer && tx === 1 && ty === 1) value.prism = { flat: v.s, from: base, to: base + height };
    return value;
  },
  revolve(work, { a: [deg, n] }, [v]) {
    if (v.hi[0] <= 1e-6) throw new Trouble(EMPTY.revolve);
    if (v.lo[0] < -1e-6) work.note({ l: 0 }, 'revolve: the part of the flat shape at x below 0 is ignored');
    const r = v.hi[0];
    const sides = n || segments(r, 0.03);
    const s = v.s.revolve(sides, deg);
    return work.solid(s, v.tris * sides * 2, { lo: [-r, -r, v.lo[1]], hi: [r, r, v.hi[1]] });
  },
  loft(work, { a: [zs] }, layers) {
    const s = loft(zs, layers.map((l) => l.s));
    const { min, max } = s.boundingBox();
    return work.solid(s, s.numTri(), { lo: min, hi: max });
  },
  sweep(work, node, [v]) {
    const s = sweep(work, node, v.s, ...node.a);
    const { min, max } = s.boundingBox();
    return work.solid(s, s.numTri(), { lo: min, hi: max });
  },

  // ---- solids

  box(work, { a: [size, r, chamfer] }) {
    const { Manifold } = wasm();
    const half = size.map((n) => n / 2);
    const box = { lo: half.map((n) => -n), hi: half };
    if (!r && !chamfer) return work.solid(Manifold.cube(size, true), 12, box);
    const points = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const s = [sx, sy, sz];
          for (const o of r ? octant(r) : [[0, chamfer, chamfer], [chamfer, 0, chamfer], [chamfer, chamfer, 0]]) {
            points.push(r ? s.map((k, j) => k * (half[j] - r + o[j])) : s.map((k, j) => k * (half[j] - o[j])));
          }
        }
      }
    }
    const solid = Manifold.hull(points);
    return work.solid(solid, solid.numTri(), box);
  },
  cyl(work, { a: [r, h, r2, axis, n] }) {
    const { Manifold } = wasm();
    if (!r && !r2) throw new Trouble('cyl(r, h, {r2}): both radii are 0');
    const wide = Math.max(r, r2);
    const sides = n || segments(wide);
    // Manifold wants the pointed end on top
    const upright = r ? Manifold.cylinder(h, r, r2, sides, true) : work.keep(Manifold.cylinder(h, r2, r, sides, true)).mirror([0, 0, 1]);
    const box = { lo: [-wide, -wide, -h / 2], hi: [wide, wide, h / 2] };
    const a = unit(axis);
    if (a[2] > 1 - 1e-9) return work.solid(upright, sides * 4, box);
    work.keep(upright);
    const turnTo = [Math.atan2(Math.hypot(a[0], a[1]), a[2]) / DEG, Math.atan2(a[1], a[0]) / DEG];
    const s = upright.rotate([0, turnTo[0], turnTo[1]]);
    const R = rotation([0, turnTo[0], turnTo[1]]);
    return work.solid(s, sides * 4, throughBox(box, (p) => R.map((row) => dot(row, p))));
  },
  cone: (work, { a: [r, h] }) => OPS.cyl(work, { a: [r, h, 0, [0, 0, 1], 0] }),
  sphere(work, { a: [r] }) {
    const n = Math.min(72, segments(r, 0.05));
    return work.solid(wasm().Manifold.sphere(r, n), n * n / 2, { lo: [-r, -r, -r], hi: [r, r, r] });
  },
  torus(work, { a: [R, r] }) {
    const ring = work.outline(ringPoints(segments(r, 0.05), r).map(([x, y]) => [x + R, y]));
    const n = segments(R + r, 0.05);
    return work.solid(ring.s.revolve(n), ring.tris * n * 2, { lo: [-R - r, -R - r, -r], hi: [R + r, R + r, r] });
  },
  mesh(work, { a: [points, faces] }) {
    const s = fromFaces(points, faces);
    return work.solid(s, s.numTri(), boxOf(points));
  },
  sculpt(work, { a: [lo, hi, n, samples] }) {
    const s = work.keep(sculpted(lo, hi, n, samples));
    if (s.isEmpty()) throw new Trouble('sculpt: the solid is thinner than the distance between samples. Use a smaller res');
    const res = (hi[0] - lo[0]) / (n[0] - 1);
    return work.solid(s.simplify(res * 0.02), s.numTri(), { lo, hi });
  },
  trim(work, node, [v]) {
    const [normal, offset] = node.a;
    const s = v.s.trimByPlane(normal, offset);
    const j = normal.findIndex((k, i) => Math.abs(k) > 0 && normal.every((m, q) => q === i || m === 0));
    const box = { lo: [...v.lo], hi: [...v.hi] };
    if (j >= 0 && normal[j] > 0) box.lo[j] = Math.max(box.lo[j], offset);
    if (j >= 0 && normal[j] < 0) box.hi[j] = Math.min(box.hi[j], -offset);
    if (box.lo.some((k, i) => k >= box.hi[i])) { s.delete(); throw new Trouble(EMPTY.trim); }
    return work.solid(s, v.tris, box);
  },
  drill(work, node, [v]) {
    const [at, dir, d, depth] = node.a;
    const tool = drillBit(at, dir, d, depth, 2 * far(v) + length(at) + 10);
    const { min, max } = work.keep(tool).boundingBox();
    if (apart(v, { lo: min, hi: max })) {
      work.note(node, `this hole misses the part, so nothing was drilled (it starts at ${at.join(', ')}, the part is at ${place(v)})`);
      return v;
    }
    return work.solid(v.s.subtract(tool), v.tris + tool.numTri(), v);
  },
};

const same = (work, v, s, box) => work[v.flat ? 'flat' : 'solid'](s, v.tris, box);
const far = (v) => Math.hypot(...v.lo.map((n, j) => Math.max(Math.abs(n), Math.abs(v.hi[j]))));
const place = (v) => v.lo.map((n, j) => `${'xyz'[j]} ${Math.round(n * 10) / 10} to ${Math.round(v.hi[j] * 10) / 10}`).join(', ');

function angles(n, from, to) {
  const whole = Math.abs(Math.abs(to - from) - 360) < 1e-9;
  return Array.from({ length: n }, (_, k) => from + ((to - from) * k) / (whole ? n : Math.max(1, n - 1)));
}

function repeat(work, v, moves, box) {
  const { CrossSection, Manifold } = wasm();
  const copies = moves.map((move) => work.keep(move(v.s)));
  const s = (v.flat ? CrossSection : Manifold).union(copies);
  return work[v.flat ? 'flat' : 'solid'](s, v.tris * moves.length, box);
}

// 4x4 matrix, by columns: a turn about a line through the origin
function about([x, y, z], deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  const t = 1 - c;
  return [
    t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0,
    t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0,
    t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0,
    0, 0, 0, 1,
  ];
}

function octant(r) {
  const n = Math.max(3, segments(r, 0.05) / 4);
  const out = [];
  for (let i = 0; i <= n; i++) {
    const up = (i / n) * (Math.PI / 2);
    const m = Math.max(1, Math.round(n * Math.cos(up)));
    for (let k = 0; k <= m; k++) {
      const t = (k / m) * (Math.PI / 2);
      out.push([r * Math.cos(up) * Math.cos(t), r * Math.cos(up) * Math.sin(t), r * Math.sin(up)]);
    }
  }
  return out;
}

// Without a depth the hole goes right through, both ways from the point.
export function drillBit(at, dir, d, depth, reach) {
  const { Manifold } = wasm();
  const a = unit(dir);
  const [from, to] = depth ? [-0.05, depth] : [-reach, reach];
  const bit = Manifold.cylinder(to - from, d / 2, d / 2, segments(d / 2));
  const placed = pointAlong(bit, a, plus(at, times(a, from)));
  bit.delete();
  return placed;
}

// Turns something that stands on the origin along z to point along `a`, and moves it to `at`
export function pointAlong(solid, a, at) {
  const lean = Math.atan2(Math.hypot(a[0], a[1]), a[2]) / DEG;
  const round = Math.atan2(a[1], a[0]) / DEG;
  const turned = solid.rotate([0, lean, round]);
  const placed = turned.translate(at);
  turned.delete();
  return placed;
}

// ------------------------------------------------------------------------------------ flat work

// Width of the widest place, found by trying
function widest(s) {
  const { min, max } = s.bounds();
  let [low, high] = [0, Math.min(max[0] - min[0], max[1] - min[1]) / 2 + 0.01];
  for (let k = 0; k < 9; k++) {
    const d = (low + high) / 2;
    const less = s.offset(-d, 'Miter', 4);
    if (less.isEmpty()) high = d;
    else low = d;
    less.delete();
  }
  return low * 2;
}

function roundFlat(work, node, v, r) {
  const n = segments(r);
  const steps = [[-r, 'Round'], [r, 'Round'], [r, 'Round'], [-r, 'Round']];
  let s = v.s;
  for (const [d, join] of steps) s = work.keep(s.offset(d, join, 2, n));
  if (s.isEmpty()) throw new Trouble(`round(${r}) needs the shape to be at least ${2 * r} mm wide everywhere`);
  if (s.area() < v.s.area() * 0.8) work.note(node, `round(${r}) also removed everything narrower than ${2 * r} mm`);
  return work.flat(s, s.numVert(), v);
}

// A smooth curve through the points (centripetal Catmull-Rom: no loops at uneven spacing)
export function curveThrough(points, closed, off = 0.05) {
  const n = points.length;
  const size = points[0].length;
  const at = (k) => {
    if (closed) return points[((k % n) + n) % n];
    if (k < 0) return points[0].map((c, j) => 2 * c - points[1][j]);
    if (k >= n) return points[n - 1].map((c, j) => 2 * c - points[n - 2][j]);
    return points[k];
  };
  const gap = (a, b) => Math.max(1e-6, Math.sqrt(Math.hypot(...a.map((c, j) => c - b[j]))));
  const out = [];
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const p = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    const t = [0];
    for (let m = 1; m < 4; m++) t[m] = t[m - 1] + gap(p[m], p[m - 1]);
    const chord = Math.hypot(...p[1].map((c, j) => c - p[2][j]));
    const steps = Math.min(32, Math.max(4, Math.ceil(Math.sqrt(chord / off) / 2)));
    for (let s = 0; s < steps; s++) {
      const u = t[1] + ((t[2] - t[1]) * s) / steps;
      const mix = (a, b, ta, tb) => a.map((c, j) => (c * (tb - u) + b[j] * (u - ta)) / (tb - ta));
      const a1 = mix(p[0], p[1], t[0], t[1]);
      const a2 = mix(p[1], p[2], t[1], t[2]);
      const a3 = mix(p[2], p[3], t[2], t[3]);
      out.push(mix(mix(a1, a2, t[0], t[2]), mix(a2, a3, t[1], t[3]), t[1], t[2]).slice(0, size));
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

function stroke(work, line, closed, width) {
  const { CrossSection } = wasm();
  const r = width / 2;
  const dot_ = ringPoints(segments(r), r);
  const ends = closed ? [...line, line[0]] : line;
  if (ends.length > 5000) throw new Trouble(`path: the line has ${ends.length} points, the most is 5000`);
  const pieces = [];
  for (let k = 1; k < ends.length; k++) {
    const disc = ([x, y]) => dot_.map(([a, b]) => [a + x, b + y]);
    pieces.push(work.keep(CrossSection.hull([disc(ends[k - 1]), disc(ends[k])])));
  }
  const s = CrossSection.union(pieces);
  const box = boxOf(ends);
  return work.flat(s, s.numVert(), { lo: box.lo.map((n) => n - r), hi: box.hi.map((n) => n + r) });
}

// Long straight sides have to be split before twisting, or they stay straight
function refined(flat, twist) {
  const { CrossSection } = wasm();
  const { min, max } = flat.bounds();
  const longest = Math.max(1, Math.hypot(max[0] - min[0], max[1] - min[1]) / (Math.abs(twist) > 90 ? 16 : 10));
  const rings = flat.toPolygons().map((c) => c.flatMap((p, k) => {
    const q = c[(k + 1) % c.length];
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / longest));
    return Array.from({ length: n }, (_, m) => [p[0] + ((q[0] - p[0]) * m) / n, p[1] + ((q[1] - p[1]) * m) / n]);
  }));
  return new CrossSection(rings);
}

// --------------------------------------------------------------------------- skins over outlines

// layers: [[contour of [x, y, z], …], …], every layer with the same contours and corners.
// caps: the first and last layer as flat contours. Without caps the skin closes on itself.
export function skin(layers, caps) {
  const { Mesh, Manifold, triangulate } = wasm();
  const sizes = layers[0].map((c) => c.length);
  const perLayer = sizes.reduce((n, k) => n + k, 0);
  const v = new Float32Array(perLayer * layers.length * 3);
  let at = 0;
  for (const layer of layers) for (const c of layer) for (const p of c) { v.set(p, at); at += 3; }
  const tri = [];
  const gap = (a, b) => (v[a * 3] - v[b * 3]) ** 2 + (v[a * 3 + 1] - v[b * 3 + 1]) ** 2 + (v[a * 3 + 2] - v[b * 3 + 2]) ** 2;
  const loops = caps ? layers.length - 1 : layers.length;
  for (let l = 0; l < loops; l++) {
    const low = l * perLayer;
    const high = ((l + 1) % layers.length) * perLayer;
    let start = 0;
    for (const size of sizes) {
      for (let k = 0; k < size; k++) {
        const [a, b] = [low + start + k, low + start + ((k + 1) % size)];
        const [c, d] = [b - low + high, a - low + high];
        // split each four-sided patch along its shorter diagonal
        if (gap(a, c) <= gap(b, d) + 1e-6) tri.push(a, b, c, a, c, d);
        else tri.push(a, b, d, b, c, d);
      }
      start += size;
    }
  }
  if (caps) {
    const top = (layers.length - 1) * perLayer;
    for (const [a, b, c] of triangulate(caps[0])) tri.push(a, c, b);
    for (const [a, b, c] of triangulate(caps[1])) tri.push(top + a, top + b, top + c);
  }
  const mesh = new Mesh({ numProp: 3, vertProperties: v, triVerts: Uint32Array.from(tri) });
  const solid = new Manifold(mesh);
  if (solid.volume() >= 0) return solid;
  solid.delete();
  for (let t = 0; t < tri.length; t += 3) [tri[t + 1], tri[t + 2]] = [tri[t + 2], tri[t + 1]];
  return new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: Uint32Array.from(tri) }));
}

const areaOf = (c) => c.reduce((n, [x, y], k) => {
  const [u, w] = c[(k + 1) % c.length];
  return n + x * w - u * y;
}, 0) / 2;

// The outline moved in by d with every corner kept, or null where that is impossible
function inset(contours, d) {
  const out = [];
  for (const c of contours) {
    const n = c.length;
    const ring = c.map((p, k) => {
      const a = c[(k + n - 1) % n];
      const b = c[(k + 1) % n];
      const [ux, uy] = norm2(p[0] - a[0], p[1] - a[1]);
      const [wx, wy] = norm2(b[0] - p[0], b[1] - p[1]);
      const [mx, my] = [-(uy + wy), ux + wx];         // sum of the two inward normals
      const k2 = 1 + ux * wx + uy * wy;
      if (k2 < 0.12) return null;
      return [p[0] + (mx * d) / k2, p[1] + (my * d) / k2];
    });
    if (ring.includes(null)) return null;
    for (let k = 0; k < n; k++) {
      const [p, q] = [c[k], c[(k + 1) % n]];
      const [r, s] = [ring[k], ring[(k + 1) % n]];
      if ((q[0] - p[0]) * (s[0] - r[0]) + (q[1] - p[1]) * (s[1] - r[1]) <= 0) return null;
    }
    out.push(ring);
  }
  return out;
}

const norm2 = (x, y) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

function chamfered(work, node, v, h, c, { twist, tx, ty, steps }) {
  const { CrossSection } = wasm();
  const flat = work.keep(v.s.simplify(Math.min(0.02, c / 10)));
  const contours = (twist ? work.keep(refined(flat, twist)) : flat).toPolygons();
  const small = inset(contours, c);
  let fits = false;
  if (small) {
    const mine = work.keep(new CrossSection(small)).area();
    const real = work.keep(flat.offset(-c, 'Miter', 20)).area();
    fits = Math.abs(mine - real) < 0.01 * Math.abs(real) + 0.05;
  }
  if (fits) {
    const inner = steps || (twist ? Math.ceil(Math.abs(twist) / 5) : 1);
    const zs = [0, c];
    for (let k = 1; k < inner; k++) zs.push(c + ((h - 2 * c) * k) / inner);
    zs.push(h - c, h);
    const layers = zs.map((z, k) => {
      const f = z / h;
      const [s, co] = [Math.sin(twist * f * DEG), Math.cos(twist * f * DEG)];
      const [sx, sy] = [1 + (tx - 1) * f, 1 + (ty - 1) * f];
      const source = k === 0 || k === zs.length - 1 ? small : contours;
      return source.map((ring) => ring.map(([x, y]) => [co * x * sx - s * y * sy, s * x * sx + co * y * sy, z]));
    });
    return skin(layers, [layers[0], layers[layers.length - 1]].map((l) => l.map((ring) => ring.map(([x, y]) => [x, y]))));
  }
  // The bevels run into each other somewhere: cut them one by one instead
  const plain = work.keep(flat.extrude(h, twist ? 40 : 0, twist, [tx, ty]));
  const done = breakEdges(plain, { c, pick: (e) => Math.max(Math.abs(e.n1[2]), Math.abs(e.n2[2])) > 0.99 });
  done.notes.forEach((n) => work.note(node, `chamfer: ${n}`));
  return done.solid;
}

// --------------------------------------------------------------------------------------- lofting

function loft(zs, flats) {
  const stacks = flats.map((f) => f.toPolygons().sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a))));
  const count = stacks[0].length;
  stacks.forEach((s, k) => {
    if (s.length === count) return;
    throw new Trouble(`loft: every layer needs the same number of outlines and holes. Layer 1 has ${count}, layer ${k + 1} has ${s.length}. Cut the holes afterwards with .sub()`);
  });
  const matched = stacks.map((s) => (s === stacks[0] ? s : matchTo(stacks[0], s)));
  const chains = matched[0].map((_, c) => commonCorners(matched.map((s) => s[c])));
  // Where the outline changes a lot, layers in between keep the skin from creasing
  const layers = [];
  zs.forEach((z, l) => {
    if (l) {
      const far_ = Math.max(...chains.flatMap((chain) => chain[l].map((p, k) => Math.hypot(p[0] - chain[l - 1][k][0], p[1] - chain[l - 1][k][1]))));
      const parts = Math.min(8, Math.max(1, Math.ceil(far_ / 2.5)));
      for (let m = 1; m < parts; m++) {
        const f = m / parts;
        layers.push(chains.map((chain) => chain[l].map((p, k) => {
          const q = chain[l - 1][k];
          return [q[0] + f * (p[0] - q[0]), q[1] + f * (p[1] - q[1]), zs[l - 1] + f * (z - zs[l - 1])];
        })));
      }
    }
    layers.push(chains.map((chain) => chain[l].map(([x, y]) => [x, y, z])));
  });
  const caps = [0, zs.length - 1].map((l) => chains.map((chain) => chain[l]));
  return skin(layers, caps);
}

const middleOf = (c) => {
  let [a, x, y] = [0, 0, 0];
  c.forEach((p, k) => {
    const q = c[(k + 1) % c.length];
    const w = p[0] * q[1] - q[0] * p[1];
    a += w;
    x += (p[0] + q[0]) * w;
    y += (p[1] + q[1]) * w;
  });
  return a ? [x / (3 * a), y / (3 * a)] : c[0];
};

function matchTo(first, other) {
  const left = [...other];
  return first.map((c) => {
    const [x, y] = middleOf(c);
    const sign = Math.sign(areaOf(c));
    left.sort((a, b) => score(a) - score(b));
    return left.shift();
    function score(o) {
      const [u, w] = middleOf(o);
      return Math.hypot(u - x, w - y) + (Math.sign(areaOf(o)) === sign ? 0 : 1e6);
    }
  });
}

// Gives all contours the same number of corners without losing any: each keeps its own and gets
// points where the others have theirs. Matched by direction from the middle when that is unique,
// otherwise by distance along the edge.
function commonCorners(rings) {
  const byAngle = rings.map(angleOf);
  const params = byAngle.every(Boolean) ? byAngle : rings.map(lengthAlong);
  const all = params.flatMap((p) => p.at).sort((a, b) => a - b);
  const marks = all.filter((t, k) => !k || t - all[k - 1] > 1e-5);
  if (marks.length > 1 && marks[0] + 1 - marks[marks.length - 1] < 1e-5) marks.pop();
  return params.map((p) => marks.map((t) => p.point(t)));
}

function angleOf(ring) {
  const [mx, my] = middleOf(ring);
  const sign = Math.sign(areaOf(ring));
  const turn = ring.map(([x, y]) => (((sign * Math.atan2(y - my, x - mx)) / (2 * Math.PI)) + 1) % 1);
  const first = turn.indexOf(Math.min(...turn));
  const points = [...ring.slice(first), ...ring.slice(0, first)];
  const at = [...turn.slice(first), ...turn.slice(0, first)];
  for (let k = 1; k < at.length; k++) if (at[k] <= at[k - 1] + 1e-9) return null;
  const point = (t) => {
    const n = at.length;
    let k = at.findIndex((a) => a > t + 1e-9);
    k = ((k < 0 ? n : k) + n - 1) % n;
    const [p, q] = [points[k], points[(k + 1) % n]];
    if (Math.abs(at[k] - t) < 1e-9) return p;
    const a = sign * t * 2 * Math.PI;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const under = dx * ey - dy * ex;
    if (Math.abs(under) < 1e-12) return p;
    const f = ((p[0] - mx) * ey - (p[1] - my) * ex) / under;
    return [mx + dx * f, my + dy * f];
  };
  return { at, point };
}

function lengthAlong(ring) {
  const [mx, my] = middleOf(ring);
  // start at the corner furthest to the right of the middle, so that all rings start alike
  const first = ring.reduce((b, p, k) => (p[0] - mx - Math.abs(p[1] - my) * 0.3 > ring[b][0] - mx - Math.abs(ring[b][1] - my) * 0.3 ? k : b), 0);
  const points = [...ring.slice(first), ...ring.slice(0, first)];
  const steps = points.map((p, k) => {
    const q = points[(k + 1) % points.length];
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  const total = steps.reduce((n, s) => n + s, 0);
  const at = [];
  steps.reduce((n, s) => { at.push(n / total); return n + s; }, 0);
  const point = (t) => {
    const k = at.findLastIndex((a) => a <= t + 1e-9);
    const [p, q] = [points[k], points[(k + 1) % points.length]];
    const f = Math.min(1, ((t - at[k]) * total) / (steps[k] || 1));
    return [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
  };
  return { at, point };
}

// -------------------------------------------------------------------------------------- sweeping

function sweep(work, node, flat, given, { twist, scale, closed, smooth }) {
  let path = given.filter((p, k) => !k || length(minus(p, given[k - 1])) > 1e-5);
  if (path.length > 2 && length(minus(path[0], path[path.length - 1])) < 1e-4) {
    path.pop();
    closed = true;
  }
  if (path.length < 2) throw new Trouble('sweep: the points of the path all lie in the same place');
  if (closed && path.length < 3) throw new Trouble('sweep: a closed path needs at least 3 different points');
  if (smooth && path.length > 2) path = curveThrough(path, closed);
  const contours = flat.toPolygons();
  const corners = contours.reduce((n, c) => n + c.length, 0);
  howMany(path.length, corners * 2, 'sweep: a path of this many points');
  const n = path.length;
  const legs = path.map((p, k) => (k < n - 1 || closed ? unit(minus(path[(k + 1) % n], p)) : null)).filter(Boolean);
  const frames = legFrames(legs, closed);
  const reach = Math.max(...contours.flat().map(([x, y]) => Math.hypot(x, y)));

  // Too tight a corner folds the skin over itself. Then join straight pieces instead.
  const folds = path.findIndex((p, k) => {
    const before = closed || k ? legs[(k + legs.length - 1) % legs.length] : null;
    const after = k < legs.length ? legs[k] : null;
    if (!before || !after) return false;
    const bend = Math.acos(Math.max(-1, Math.min(1, dot(before, after))));
    const room = Math.min(length(minus(p, path[(k + n - 1) % n])), length(minus(path[(k + 1) % n], p)));
    return bend > 2.6 || reach * Math.tan(bend / 2) > room * 0.98;
  });
  const total = legs.length;
  const shapeAt = (k) => {
    const f = total ? k / total : 0;
    const s = 1 + (scale - 1) * f;
    const t = twist * f * DEG;
    return (([x, y]) => [s * (Math.cos(t) * x - Math.sin(t) * y), s * (Math.sin(t) * x + Math.cos(t) * y)]);
  };
  const put = (leg, p, [x, y]) => plus(p, plus(times(frames[leg].x, x), times(frames[leg].y, y)));
  if (folds >= 0) return piecewise();

  const layers = path.map((p, k) => {
    const leg = Math.min(k, legs.length - 1);
    const before = closed || k ? legs[(k + legs.length - 1) % legs.length] : legs[0];
    const after = legs[leg];
    const plane = unit(plus(before, after));
    const f = shapeAt(k);
    return contours.map((c) => c.map((corner) => {
      const q = put(leg, p, f(corner));
      return minus(q, times(after, dot(minus(q, p), plane) / dot(after, plane)));
    }));
  });
  return skin(layers, closed ? null : [contours, contours]);

  function piecewise() {
    const { Manifold } = wasm();
    const at = path[folds].map((v) => Math.round(v * 10) / 10).join(', ');
    work.note(node, `sweep: the path turns more tightly at (${at}) than the shape is wide. The corner is made of straight pieces; .round the path with {smooth: true} or add points for a bend`);
    const pieces = legs.map((d, k) => {
      const [a, b] = [path[k], path[(k + 1) % n]];
      const f = shapeAt(k);
      const extra = (j) => {
        const other = legs[(j + legs.length) % legs.length];
        if (!closed && (j < 0 || j >= legs.length)) return 0;
        return reach * Math.min(1, Math.tan(Math.acos(Math.max(-1, Math.min(1, dot(d, other)))) / 2));
      };
      const ends = [minus(a, times(d, extra(k - 1))), plus(b, times(d, extra(k + 1)))];
      return work.keep(skin(ends.map((p) => contours.map((c) => c.map((q) => put(k, p, f(q))))), [contours, contours]));
    });
    return Manifold.union(pieces);
  }
}

// One frame per straight leg, turning as little as possible from one to the next. The shape's y
// starts pointing up; on a path that starts out vertical its x starts along x.
function legFrames(legs, closed) {
  const t0 = legs[0];
  const y0 = Math.abs(t0[2]) < 0.9 ? unit(minus([0, 0, 1], times(t0, t0[2]))) : null;
  let x = y0 ? cross(y0, t0) : unit(minus([1, 0, 0], times(t0, t0[0])));
  const frames = legs.map((t, k) => {
    if (k) x = carry(x, legs[k - 1], t);
    return { t, x, y: cross(t, x) };
  });
  if (!closed) return frames;
  // Spread what is left over at the end of the loop evenly
  const end = carry(frames[frames.length - 1].x, legs[legs.length - 1], t0);
  const miss = Math.atan2(dot(cross(end, frames[0].x), t0), dot(end, frames[0].x));
  return frames.map((f, k) => {
    const a = (miss * k) / legs.length;
    const nx = plus(times(f.x, Math.cos(a)), times(f.y, Math.sin(a)));
    return { t: f.t, x: nx, y: cross(f.t, nx) };
  });
}

function carry(x, from, to) {
  const axis = cross(from, to);
  const s = length(axis);
  if (s < 1e-9) return unit(minus(x, times(to, dot(x, to))));
  const a = times(axis, 1 / s);
  const c = dot(from, to);
  const turned = plus(plus(times(x, c), times(cross(a, x), s)), times(a, dot(a, x) * (1 - c)));
  return unit(minus(turned, times(to, dot(turned, to))));
}

// ------------------------------------------------------------------------------- points and faces

function fromFaces(points, faces) {
  const { Mesh, Manifold } = wasm();
  const tris = faces.flatMap((f) => cutFace(points, f));
  orient(tris);
  const build = (list) => new Manifold(new Mesh({
    numProp: 3, vertProperties: Float32Array.from(points.flat()), triVerts: Uint32Array.from(list.flat()),
  }).merge());
  let solid;
  try {
    solid = build(tris);
  } catch (e) {
    throw new Trouble(`mesh: ${meshFault(points, tris) ?? 'the faces do not make a closed solid'}`);
  }
  if (solid.volume() < 0) {
    solid.delete();
    solid = build(tris.map(([a, b, c]) => [a, c, b]));
  }
  return solid;
}

function cutFace(points, face) {
  if (face.length === 3) return [[...face]];
  const p = face.map((k) => points[k]);
  let n = [0, 0, 0];
  p.forEach((a, k) => { n = plus(n, cross(a, p[(k + 1) % p.length])); });
  const drop = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
  const [u, w] = [[1, 2], [2, 0], [0, 1]][drop];
  const flat = p.map((a) => (n[drop] > 0 ? [a[u], a[w]] : [a[w], a[u]]));
  try {
    const cut = wasm().triangulate([flat]);
    if (cut.length === face.length - 2) return cut.map((t) => t.map((k) => face[k]));
  } catch { /* fall through to a fan */ }
  return face.slice(2).map((_, k) => [face[0], face[k + 1], face[k + 2]]);
}

// Turns faces round until neighbours agree on which side is out
function orient(tris) {
  const byEdge = new Map();
  const key = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  tris.forEach((t, k) => t.forEach((a, j) => {
    const e = key(a, t[(j + 1) % 3]);
    byEdge.set(e, [...(byEdge.get(e) ?? []), k]);
  }));
  const done = new Set();
  for (let start = 0; start < tris.length; start++) {
    if (done.has(start)) continue;
    done.add(start);
    const queue = [start];
    while (queue.length) {
      const k = queue.pop();
      const t = tris[k];
      for (let j = 0; j < 3; j++) {
        const [a, b] = [t[j], t[(j + 1) % 3]];
        const sharing = byEdge.get(key(a, b));
        if (sharing.length !== 2) continue;
        const other = sharing[0] === k ? sharing[1] : sharing[0];
        if (done.has(other)) continue;
        done.add(other);
        queue.push(other);
        const o = tris[other];
        const wrong = o.some((p, m) => p === a && o[(m + 1) % 3] === b);
        if (wrong) o.reverse();
      }
    }
  }
}

function meshFault(points, tris) {
  const count = new Map();
  for (const t of tris) {
    t.forEach((a, j) => {
      const b = t[(j + 1) % 3];
      const e = a < b ? `${a} and ${b}` : `${b} and ${a}`;
      count.set(e, (count.get(e) ?? 0) + 1);
    });
  }
  const open = [...count].filter(([, n]) => n === 1).map(([e]) => e);
  const crowded = [...count].filter(([, n]) => n > 2).map(([e]) => e);
  if (open.length) return `the surface has a hole: ${open.length} edge${open.length > 1 ? 's belong' : ' belongs'} to one face only, for example between points ${open[0]}`;
  if (crowded.length) return `more than two faces meet at the edge between points ${crowded[0]}`;
  return null;
}

// ------------------------------------------------------------------------------------- sculpting

function sculpted(lo, hi, n, samples) {
  if (samples.length !== n[0] * n[1] * n[2]) throw new Trouble('sculpt: the samples are damaged');
  const step = lo.map((v, j) => (hi[j] - v) / (n[j] - 1));
  const field = Float32Array.from(samples);
  const read = ([x, y, z]) => {
    const p = [(x - lo[0]) / step[0], (y - lo[1]) / step[1], (z - lo[2]) / step[2]];
    const i = [0, 0, 0];
    const f = [0, 0, 0];
    for (let j = 0; j < 3; j++) {
      const c = Math.min(n[j] - 1.000001, Math.max(0, p[j]));
      i[j] = Math.floor(c);
      f[j] = c - i[j];
    }
    const row = n[0];
    const sheet = n[0] * n[1];
    const k = i[0] + i[1] * row + i[2] * sheet;
    const x1 = Math.min(1, n[0] - 1 - i[0]);
    const y1 = i[1] < n[1] - 1 ? row : 0;
    const z1 = i[2] < n[2] - 1 ? sheet : 0;
    const mix = (a, b, t) => a + (b - a) * t;
    const low = mix(mix(field[k], field[k + x1], f[0]), mix(field[k + y1], field[k + y1 + x1], f[0]), f[1]);
    const top = mix(mix(field[k + z1], field[k + z1 + x1], f[0]), mix(field[k + z1 + y1], field[k + z1 + y1 + x1], f[0]), f[1]);
    return mix(low, top, f[2]);
  };
  const { Manifold } = wasm();
  const edge = Math.max(...step);
  // Beyond the sampled box the field goes on as it is at the edge, and the box then cuts it off flat
  const pad = edge * 2;
  const rough = Manifold.levelSet(read, { min: lo.map((v) => v - pad), max: hi.map((v) => v + pad) }, edge);
  const cube = Manifold.cube(minus(hi, lo));
  const box = cube.translate(lo);
  const out = rough.intersect(box);
  [rough, cube, box].forEach((m) => m.delete());
  return out;
}

// -------------------------------------------------------------------------------- hollowing out

function hollow(work, node, v, t, open) {
  const inner = shrunk(work, v, t);
  if (!inner || inner.isEmpty() || inner.volume() < 1e-3) {
    work.note(node, `shell(${t}): the solid is too thin to have room inside, so it stays full`);
    return v;
  }
  const { Manifold } = wasm();
  const tools = [inner];
  for (const side of open) {
    // The opening: the outline of the room just under that wall, pushed out through it
    const j = 'xyz'.indexOf(side[1]);
    const out = [0, 0, 0];
    out[j] = side[0] === '-' ? -1 : 1;
    const { min, max } = inner.boundingBox();
    const depth = (max[j] - min[j]) * 0.02 + 0.05;
    const edge = side[0] === '-' ? -(min[j] + depth) : max[j] - depth;
    const slab = work.keep(inner.trimByPlane(out, edge));
    const far_ = work.keep(slab.translate(times(out, t * 2 + depth + 1)));
    const lumps = slab.decompose();
    const pushed = far_.decompose();
    lumps.forEach((l, k) => {
      work.keep(l);
      work.keep(pushed[k]);
      if (pushed[k]) tools.push(work.keep(Manifold.hull([l, pushed[k]])));
    });
  }
  return work.solid(Manifold.difference([v.s, ...tools]), v.tris * 2, v);
}

// The solid with t taken off everywhere, from the inside. Exact for plates and convex solids,
// otherwise from distances sampled on a grid.
export function shrunk(work, v, t) {
  const { Manifold } = wasm();
  if (v.prism) {
    const { flat, from, to } = v.prism;
    if (to - from <= 2 * t) return null;
    const small = work.keep(flat.offset(-t, 'Miter', 8));
    if (small.isEmpty()) return null;
    return work.keep(work.keep(small.extrude(to - from - 2 * t)).translate([0, 0, from + t]));
  }
  const mesh = meshOf(v.s);
  const hull = work.keep(v.s.hull());
  if (hull.volume() - v.s.volume() < 1e-4 * hull.volume()) {
    const planes = new Map();
    for (let k = 0; k < mesh.i.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((m) => mesh.i[k + m] * 3).map((p) => [mesh.v[p], mesh.v[p + 1], mesh.v[p + 2]]);
      const n = unit(cross(minus(b, a), minus(c, a)));
      planes.set(n.map((x) => Math.round(x * 500)).join(), [n, dot(n, a)]);
    }
    if (planes.size < 400) {
      const { min, max } = v.s.boundingBox();
      let s = work.keep(work.keep(Manifold.cube(minus(max, min))).translate(min));
      for (const [n, d] of planes.values()) s = work.keep(s.trimByPlane(times(n, -1), -(d - t)));
      return s;
    }
  }
  const tree = new Bvh(mesh);
  const { min, max } = v.s.boundingBox();
  const size = minus(max, min);
  const edge = Math.max(t / 1.5, Math.cbrt((size[0] * size[1] * size[2]) / 30000));
  const depth = (p) => {
    const near = tree.closest(p);
    const s = near.d;
    if (s >= edge * 3) return deepOrOut(p, s);
    return deepOrOut(p, s);
  };
  const deepOrOut = (p, s) => (v.s.windingNumber([p])[0] > 0 ? s : -s) - t;
  return work.keep(work.keep(Manifold.levelSet(depth, { min, max }, edge)).simplify(edge * 0.03));
}

// ---------------------------------------------------------------------------------- edge work

// Takes sharp outside edges off: { r } a round edge, { c } a bevel of c on both faces, or
// { width, angle } a ground edge: `width` back from the edge, at `angle` to the face it is ground from.
//   pick(edge)   which edges (see featureEdges), all convex ones when left out
//   side(edge)   for ground edges: 1 or 2, the face that is ground away
// → { solid, notes, edges: how many, done: mm of edge }. The caller owns the solid.
export function breakEdges(solid, { r = 0, c = 0, width = 0, angle = 30, pick = () => true, side = () => 1, sharp = 25, where = midOf }) {
  const { Manifold } = wasm();
  const notes = [];
  const mesh = meshOf(solid);
  const all = featureEdges(mesh, sharp);
  const chosen = all.filter((e) => e.convex && pick(e));
  if (!chosen.length) return { solid: solid.translate([0, 0, 0]), notes: ['there is no sharp outside edge there'], edges: 0, done: 0 };
  const tree = new Bvh(mesh);
  const concaveAt = new Set(all.filter((e) => !e.convex).flatMap((e) => [e.from, e.to]));
  const chains = chainUp(chosen);
  const want = r || c || width;
  let least = Infinity;
  const cutters = [];
  for (const chain of chains) {
    // grinding is limited by the face it starts from only: it may go right through the other one
    const room = Math.min(...chain.edges.map((e) => (width ? roomAt(tree, e, where(e))[side(e) === 2 ? 1 : 0] : Math.min(...roomAt(tree, e, where(e))))));
    const share = width ? 1 : 0.49;
    // what a round edge of radius r takes from each face depends on the angle between them
    const back = (e) => (r ? r * Math.tan((e.angle * DEG) / 2) : want);
    const most = Math.max(...chain.edges.map(back));
    const fit = Math.min(1, (room * share) / most);
    if (fit < 0.03) { least = 0; continue; }
    least = Math.min(least, fit);
    chain.r = r * fit;
    cutters.push(cutterAlong(chain, concaveAt, { r: r * fit, c: c * fit, width: width * fit, angle, side }));
  }
  if (r) cutters.push(...ballCorners(chains, concaveAt));
  if (least < 0.98) notes.push(`some edges have no room for ${want} mm, so they got ${least ? `as little as ${(want * least).toFixed(1)} mm` : 'nothing'}`);
  const out = Manifold.difference([solid, ...cutters]);
  cutters.forEach((k) => k.delete());
  return { solid: out, notes, edges: chosen.length, done: chosen.reduce((n, e) => n + length(minus(e.b, e.a)), 0) };
}

const alongFaces = (e) => {
  const d = unit(minus(e.b, e.a));
  return [cross(e.n1, d), cross(d, e.n2)];         // into face 1 and into face 2, away from the edge
};

const midOf = (e) => times(plus(e.a, e.b), 0.5);

// How wide the faces on both sides of an edge are, from a ray just under the surface
function roomAt(tree, e, middle) {
  const [d1, d2] = alongFaces(e);
  return [[d1, e.n1], [d2, e.n2]].map(([d, n]) => {
    const start = plus(middle, plus(times(d, 0.02), times(n, -0.01)));
    return (tree.ray(start, d) ?? 1e3) + 0.02;
  });
}

// Edges that follow each other become one run, so that corners are mitred cleanly
function chainUp(edges) {
  const at = new Map();
  edges.forEach((e, k) => {
    for (const p of [e.from, e.to]) at.set(p, [...(at.get(p) ?? []), k]);
  });
  const near = (a, b) => dot(a, b) > 0.75;
  const flip = (e) => ({ ...e, a: e.b, b: e.a, from: e.to, to: e.from, n1: e.n2, n2: e.n1 });
  const used = new Set();
  const next = (e) => {
    const both = at.get(e.to);
    if (both.length !== 2) return null;
    const k = both.find((m) => !used.has(m));
    if (k === undefined) return null;
    const f = edges[k].from === e.to ? edges[k] : flip(edges[k]);
    if (!near(e.n1, f.n1) && !near(e.n2, f.n2)) return null;
    if (dot(unit(minus(e.b, e.a)), unit(minus(f.b, f.a))) < -0.5) return null;
    used.add(k);
    return f;
  };
  const chains = [];
  edges.forEach((e, k) => {
    if (used.has(k)) return;
    used.add(k);
    const run = [e];
    for (let f = next(e); f; f = next(f)) run.push(f);
    const closed = run.length > 2 && run[run.length - 1].to === e.from;
    if (!closed) for (let f = next(flip(e)); f; f = next(f)) run.unshift(flip(f));
    chains.push({ edges: run, closed });
  });
  return chains;
}

// The solid that a file or grinder takes away along one run of edges
function cutterAlong({ edges, closed }, concaveAt, how) {
  const steps = Math.max(2, ...edges.map((e) => Math.ceil((segments(how.r) * e.angle) / 360)));
  const sections = edges.map((e) => sectionOf(e, { ...how, steps }));
  const layers = [];
  const n = edges.length;
  const lap = 1.5 * (how.r || how.c || how.width) + 0.5;
  const slide = (points, p, dir, normal) => points.map((q) => minus(q, times(dir, dot(minus(q, p), normal) / dot(dir, normal))));
  const dirOf = (e) => unit(minus(e.b, e.a));
  for (let k = 0; k <= n; k++) {
    const before = k ? edges[k - 1] : closed ? edges[n - 1] : null;
    const after = k < n ? edges[k] : closed ? edges[0] : null;
    if (closed && k === n) break;
    const p = after ? after.a : before.b;
    if (before && after) {
      const [d1, d2] = [dirOf(before), dirOf(after)];
      const plane = unit(plus(d1, d2));
      const one = slide(sections[(k + n - 1) % n].map((o) => plus(p, o)), p, d1, plane);
      const two = slide(sections[k % n].map((o) => plus(p, o)), p, d2, plane);
      layers.push(one.map((q, m) => times(plus(q, two[m]), 0.5)));
      continue;
    }
    // Loose ends run on past the corner, unless the solid goes on there
    const e = after ?? before;
    const d = dirOf(e);
    const stop = concaveAt.has(after ? e.from : e.to);
    const end = plus(p, times(d, stop ? 0 : after ? -lap : lap));
    layers.push(sections[after ? 0 : n - 1].map((o) => plus(end, o)));
  }
  const rings = layers.map((l) => [l]);
  if (closed) return skin(rings, null);
  const capOf = (points, e) => {
    const [d1] = alongFaces(e);
    const up = e.n1;
    return [points.map((q) => [dot(q, d1), dot(q, up)])];
  };
  const first = capOf(layers[0], edges[0]);
  const last = capOf(layers[layers.length - 1], edges[n - 1]);
  const turned = areaOf(first[0]) < 0;
  const fix = (cap) => (turned ? [cap[0].map(([x, y]) => [-x, y])] : cap);
  return skin(rings, [fix(first), fix(last)]);
}

// Where three rounded edges meet, the corner itself becomes part of a ball
function ballCorners(chains, concaveAt) {
  const { Manifold } = wasm();
  const at = new Map();
  for (const { edges, r } of chains) {
    if (!r) continue;
    for (const e of edges) {
      const d = unit(minus(e.b, e.a));
      for (const [key, p, out] of [[e.from, e.a, times(d, -1)], [e.to, e.b, d]]) {
        if (!at.has(key)) at.set(key, { p, ends: [], normals: [] });
        const spot = at.get(key);
        spot.ends.push({ out, r });
        for (const n of [e.n1, e.n2]) if (!spot.normals.some((m) => dot(m, n) > 0.995)) spot.normals.push(n);
      }
    }
  }
  const out = [];
  for (const [key, { p, ends, normals }] of at) {
    if (ends.length !== 3 || normals.length !== 3 || concaveAt.has(key) || out.length >= 200) continue;
    const { r } = ends[0];
    if (ends.some((e) => Math.abs(e.r - r) > 0.02 * r)) continue;
    // the ball touches all three faces
    const [a, b, c] = normals;
    const det = dot(a, cross(b, c));
    if (Math.abs(det) < 0.2) continue;
    const middle = minus(p, times(plus(plus(cross(b, c), cross(c, a)), cross(a, b)), r / det));
    let cell = Manifold.cube([1, 1, 1], true);
    for (const make of [(m) => m.scale(r * 6), (m) => m.translate(p), ...ends.map((e) => (m) => m.trimByPlane(e.out, dot(e.out, middle)))]) {
      const next = make(cell);
      cell.delete();
      cell = next;
    }
    const ball = Manifold.sphere(r, Math.min(64, segments(r)));
    const placed = ball.translate(middle);
    out.push(cell.subtract(placed));
    [cell, ball, placed].forEach((m) => m.delete());
  }
  return out;
}

// Cross-section of the material to remove, relative to the edge
function sectionOf(e, { r, c, width, angle, side, steps }) {
  const [d1, d2] = alongFaces(e);
  const out = 0.08;
  const apex = times(plus(e.n1, e.n2), 1 / (1 + dot(e.n1, e.n2)));
  let inner;
  if (r) {
    const centre = times(apex, -r);
    const turn = e.angle * DEG;
    inner = Array.from({ length: steps + 1 }, (_, k) => {
      const t = k / steps;
      const normal = plus(times(e.n1, Math.sin((1 - t) * turn) / Math.sin(turn)), times(e.n2, Math.sin(t * turn) / Math.sin(turn)));
      return plus(centre, times(normal, r));
    });
  } else if (c) inner = [times(d1, c), times(d2, c)];
  else {
    // ground from one face at `angle` to it: back by `width` there, down the other face by what follows
    const one = side(e) !== 2;
    const [back, down] = one ? [d1, d2] : [d2, d1];
    const wedge = Math.PI - e.angle * DEG;                 // angle of the material at the edge
    const a = Math.min(angle * DEG, wedge * 0.95);
    const depth = (width * Math.sin(a)) / Math.sin(Math.PI - a - wedge < 0.05 ? 0.05 : Math.PI - a - wedge);
    const pair = [times(back, width), times(down, Math.min(depth, 1e3))];
    inner = one ? pair : pair.reverse();
  }
  return [
    times(apex, out * 1.5), plus(inner[0], times(e.n1, out)), ...inner, plus(inner[inner.length - 1], times(e.n2, out)),
  ];
}
