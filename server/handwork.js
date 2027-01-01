// A step of craft as the page needs it: which tool, where it is put, which way it points. Everything that is long (drawing
// code, outlines) stays here; the page sees from the shape of the part before and after where material came off.

// Other words for the same work, and what tool the page shows for it
const TOOL = {
  fold: 'bend', hole: 'drill', bore: 'drill', tap: 'drill', fillet: 'file', round: 'file', sand: 'file', deburr: 'file', chamfer: 'file', bevel: 'grind', sharpen: 'grind',
  temper: 'heat', harden: 'heat', lathe: 'turn', stamp: 'press', color: 'paint', emboss: 'engrave', slice: 'saw', add: 'join', remove: 'mill', pocket: 'mill',
  weld: 'join', glue: 'join', braze: 'join', solder: 'join',
};
const HOW = { weld: 'weld', glue: 'glue', braze: 'braze', solder: 'braze' };
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], up: [0, 0, 1], down: [0, 0, -1], top: [0, 0, 1], bottom: [0, 0, -1], front: [1, 0, 0], back: [-1, 0, 0], left: [0, 1, 0], right: [0, -1, 0] };

const numbers = (v) => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(Number.isFinite);

function direction(value) {
  if (numbers(value) && value.length === 3 && Math.hypot(...value) > 0) return value.map((x) => x / Math.hypot(...value));
  const m = /^([+-]?)\s*([a-z]+)$/i.exec(typeof value === 'string' ? value.trim() : ''), axis = m && AXES[m[2].toLowerCase()];
  return axis ? axis.map((x) => (m[1] === '-' ? -x : x)) : null;
}

export function handwork(step) {
  const word = String(step?.do ?? '').toLowerCase().trim();
  if (!word) return null;
  const out = { do: TOOL[word] ?? word };
  const at = step.at ?? step.points;
  if (numbers(at)) out.at = [at];
  else if (Array.isArray(at) && at.length && at.every(numbers)) out.at = at.slice(0, 60);
  for (const key of ['dir', 'normal', 'axis', 'face']) {
    const way = direction(step[key]);
    if (way) out[key] = way;
  }
  for (const key of ['d', 'depth', 'angle', 'radius', 'width', 'hrc']) if (Number.isFinite(+step[key]) && step[key] !== null) out[key] = +step[key];
  const thread = /^M(\d+(\.\d+)?)/i.exec(step.tap ?? step.d ?? '');
  if (thread) out.d = +thread[1];
  if (Array.isArray(step.line) && step.line.length === 2 && step.line.every(numbers)) out.line = step.line;
  if (out.do === 'join') out.how = HOW[word] ?? HOW[String(step.how ?? 'weld').toLowerCase()] ?? 'weld';
  return out;
}
