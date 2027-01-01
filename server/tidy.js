// Agents send all sorts of things: numbers as strings, lists as objects, JSON inside a string, half the fields missing.
// Everything here turns that into the shapes SPEC.md defines, or says plainly what could not be understood.

// Reads JSON handed over as text, even inside a ``` fence. Returns undefined when it isn't JSON.
export function parsed(text) {
  if (typeof text !== 'string') return text;
  const bare = text.trim().replace(/^```\w*\s*\n?/, '').replace(/\n?```$/, '').trim();
  for (const attempt of [bare, bare.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      return JSON.parse(attempt);
    } catch { /* try the next reading */ }
  }
  return undefined;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const numeric = (value) => typeof value === 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(value);

export function number(value) {
  if (typeof value === 'number') return value;
  return numeric(value) ? Number(value) : NaN;
}

export function flag(value) {
  if (typeof value === 'string') return /^(true|yes|on|1)$/i.test(value.trim());
  return !!value;
}

// 'a, b' or ['a', 'b'] or {a: …} → ['a', 'b']
export function names(value) {
  const plain = typeof value === 'string' && /^\s*[[{]/.test(value) ? parsed(value) ?? value : value;
  if (plain === undefined || plain === null || plain === '') return [];
  if (typeof plain === 'string') return plain.split(/[\s,]+/).filter(Boolean);
  if (Array.isArray(plain)) return plain.map((v) => (isObject(v) ? v.id : v)).filter((v) => v !== undefined && v !== null).map(String);
  if (isObject(plain)) return Object.keys(plain);
  return [String(plain)];
}

// [1, '2', 3], {x, y, z}, '1, 2, 3' or a single number → three numbers
export function point(value, what = 'a point') {
  let list = value;
  if (typeof list === 'string') list = parsed(list) ?? list.split(/[\s,]+/).filter(Boolean);
  if (isObject(list)) list = [list.x ?? 0, list.y ?? 0, list.z ?? 0];
  if (!Array.isArray(list)) throw new Error(`${what} should be three numbers such as [0, 40, 25], not ${show(value)}.`);
  const out = list.map(number);
  if (out.length < 2 || out.length > 3 || out.some((n) => !Number.isFinite(n))) {
    throw new Error(`${what} should be three numbers such as [0, 40, 25], not ${show(value)}.`);
  }
  if (out.length === 2) out.push(0);
  return out;
}

export function show(value) {
  const text = typeof value === 'string' ? `"${value}"` : JSON.stringify(value);
  return text === undefined ? 'nothing' : text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

// Turns [{id, …}], {id: {…}}, one {id, …}, or any of those as text, into [{id, …}]. null values survive (they remove things).
export function things(value, what) {
  const given = typeof value === 'string' ? parsed(value) : value;
  if (given === undefined && value !== undefined) throw new Error(`"${what}" came as a text that is no JSON: ${jsonTrouble(value)}. Send a list or an object, or mend the text.`);
  if (given === undefined || given === null) return [];
  if (Array.isArray(given)) return given.map((entry, i) => one(entry, what, i));
  if (!isObject(given)) throw new Error(`"${what}" should be a list of objects, not ${show(value)}.`);
  if (typeof given.id === 'string' && !isObject(given.id)) return [given];
  return Object.entries(given).map(([id, entry]) => (entry === null ? { id, gone: true } : { id, ...one(entry, what, id) }));
}

function one(entry, what, where) {
  const object = typeof entry === 'string' ? parsed(entry) : entry;
  if (!isObject(object)) throw new Error(`Entry ${where} of "${what}" should be an object, not ${show(entry)}.`);
  return object;
}

// Where a text stops being JSON. The engine's own words ("Unexpected token…") are for whoever reads its program
export function jsonTrouble(text) {
  try {
    JSON.parse(text);
    return 'it reads fine';
  } catch ({ message }) {
    const at = /at position (\d+)/.exec(message)?.[1], end = text.trimEnd().length;
    const lacks = /property name/.test(message) ? 'a name in double quotes' : /^Unterminated/.test(message) ? 'a closing quote' : /^Expected (.+?) (?:after|in) /.exec(message)?.[1].replaceAll("'", '').replace(/^, /, 'a comma ') ?? 'something';
    if (!end) return 'it is empty';
    if (at === undefined) return /end of JSON/.test(message) ? 'it ends too early' : `it begins with ${show(text.trim().slice(0, 24))}`;
    return Number(at) >= end ? `it ends too early, ${lacks} is missing` : `${lacks} is missing before ${show(text.slice(at, Number(at) + 24))}`;
  }
}

const POINTS = ['at', 'rot', 'axis', 'base', 'tip'];
const NUMBERS = ['cut', 'thickness', 'infill', 'n', 'length', 'spinUp', 'front', 'fireAt', 'reverse', 'teeth', 'module', 'w', 'bore', 'd'];

// Numbers and points inside one entry of a design
function mended(entry, what) {
  const out = { ...entry };
  for (const key of POINTS) {
    if (out[key] === undefined || out[key] === null) continue;
    if (key === 'axis' && typeof out.axis === 'string') out.axis = axisOf(out.axis) ?? point(out.axis, `${what}: axis`);
    else if (key === 'at' && Array.isArray(out.at) && Array.isArray(out.at[0])) out.at = out.at.map((p) => point(p, `${what}: at`));
    else out[key] = point(out[key], `${what}: ${key}`);
  }
  for (const key of NUMBERS) if (numeric(out[key])) out[key] = Number(out[key]);
  if (typeof out.fix === 'string') out.fix = parsed(out.fix) ?? { type: out.fix };
  if (isObject(out.fix)) out.fix = mended(out.fix, `${what}: fix`);
  if (typeof out.drive === 'string') out.drive = parsed(out.drive) ?? out.drive;
  if (Array.isArray(out.via) || typeof out.via === 'string') out.via = viaPoints(out.via, what);
  if (Array.isArray(out.limits)) out.limits = out.limits.map((v) => (numeric(v) ? Number(v) : v));
  return out;
}

const axisOf = (name) => ({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], '-x': [-1, 0, 0], '-y': [0, -1, 0], '-z': [0, 0, -1] })[name.trim().toLowerCase().replace('+', '')];

function viaPoints(value, what) {
  const list = typeof value === 'string' ? parsed(value) : value;
  if (!Array.isArray(list)) throw new Error(`${what}: via should be a list of points such as [[0, 40, 25], [60, 40, 25]].`);
  return (list.length && !Array.isArray(list[0]) && !isObject(list[0]) ? [list] : list).map((p) => point(p, `${what}: via`));
}

const item = (given) => {
  // {"id": "side", "use": "part"} says which part it is all the same: the one with that name
  const entry = given.id && ['part', 'component'].includes(given.use) ? { ...given, use: given.id } : given;
  return mended(entry, `Item ${entry.id ?? entry.use ?? ''}`);
};

// '12 AWG' is 12. Thick cables are named by their copper ('70 mm²', '2/0' is 67 of them) and hoses by what flows in them ('oil-12')
const AUGHT = { 1: 53, 2: 67, 3: 85, 4: 107 };
export function gaugeOf(text) {
  const t = text.trim().toLowerCase().replace(/²|\^2/g, '2'), copper = /(\d+(?:\.\d+)?)\s*(?:mm2|sq\.?\s*mm)/.exec(t), aught = /^([1-4])\/0\b/.exec(t), fluid = /^(oil|fuel|water)[\s-]*(\d+)/.exec(t), digits = /(\d+)/.exec(t);
  return copper ? `${copper[1]}mm2` : aught ? `${AUGHT[aught[1]]}mm2` : fluid ? `${fluid[1]}-${fluid[2]}` : /hose/.test(t) ? 'hose' : digits ? Number(digits[1]) : text;
}

function wire(entry) {
  const out = { ...entry };
  const gauge = out.awg ?? out.gauge;
  if (typeof gauge === 'string') {
    out.awg = gaugeOf(gauge);
    delete out.gauge;
  }
  if (typeof out.ends === 'string') out.ends = parsed(out.ends) ?? out.ends.split(/[\s,]+/).filter(Boolean);
  if (typeof out.ends === 'string') out.ends = [out.ends];
  if (out.ends?.length === 1) out.ends = [out.ends[0], out.ends[0]];
  for (const key of ['strain', 'ties', 'swap']) if (typeof out[key] === 'string') out[key] = flag(out[key]);
  return mended(out, `Wire ${out.id ?? ''}`);
}

// One of something, and other words for the same field
const ALSO = { item: 'items', part: 'parts', link: 'links', drive: 'drives', wire: 'wires', pin: 'pins', material: 'materials', delete: 'remove' };
export const known = (key) => ALSO[key] ?? key;

// A whole change for core.edit(): { parts, materials, links, items, drives, wires, pins, touches, remove, paint, name, about, driver, design }
export function change(raw) {
  const given = {}, out = {};
  for (const [key, value] of Object.entries(raw)) given[known(key)] ??= value;
  const remove = names(given.remove);

  // lists by id. An entry given as null means: take it off
  const list = (key, make) => {
    if (given[key] === undefined || given[key] === null) return;
    const entries = things(given[key], key);
    remove.push(...entries.filter((e) => e.gone).map((e) => e.id));
    out[key] = entries.filter((e) => !e.gone).map((e) => make(e));
  };
  list('items', item);
  list('wires', wire);
  list('pins', (e) => mended(e, `Pin ${e.id ?? ''}`));

  // objects by id. Here null is part of the format and goes through as it is
  for (const key of ['links', 'drives', 'parts', 'materials']) {
    if (given[key] === undefined || given[key] === null) continue;
    out[key] = {};
    for (const { id, gone, ...rest } of things(given[key], key)) {
      if (!id) throw new Error(`Every entry in "${key}" needs an id, for example {"${key}": {"rotor": {…}}}.`);
      const label = `${key.slice(0, -1)} ${id}`;
      out[key][id] = gone ? null : key === 'parts' ? part(rest) : mended(rest, label);
    }
  }

  if (given.touches !== undefined) out.touches = parsed(given.touches) ?? (/^\s*(none)?\s*$/i.test(given.touches ?? '') ? [] : given.touches);
  if (Array.isArray(out.touches) && typeof out.touches[0] === 'string') out.touches = [out.touches];
  if (remove.length) out.remove = remove;
  if (typeof given.paint === 'string') out.paint = parsed(given.paint) ?? { base: given.paint };
  else if (given.paint) out.paint = given.paint;
  if (given.name) out.name = String(given.name).replace(/\s+/g, ' ').trim().slice(0, 40);
  if (given.about) out.about = String(given.about).replace(/\s+/g, ' ').trim().slice(0, 400);
  if (given.driver) out.driver = parsed(given.driver) ?? given.driver;
  if (given.donors) out.donors = parsed(given.donors) ?? given.donors;
  if (given.mech !== undefined && given.mech !== null) out.mech = /^(none|no|off|false|null)$/i.test(String(given.mech).trim()) ? null : parsed(given.mech) ?? given.mech;
  if (given.class) out.class = String(given.class);
  return out;
}

// One part's specification
export function part(given) {
  const out = mended(given, 'Part');
  if (typeof out.code === 'string') out.code = unfenced(out.code);
  if (typeof out.steps === 'string') out.steps = parsed(out.steps) ?? out.steps;
  return out;
}

export const unfenced = (code) => {
  const inside = /^\s*```\w*\s*\n([\s\S]*?)\n?```\s*$/.exec(code);
  return inside ? inside[1] : code;
};

// Brings arguments in line with a tool's schema: "12" → 12, "true" → true, '{"a":1}' → {a: 1}
export function toSchema(args, schema) {
  const out = {};
  for (const [key, value] of Object.entries(args ?? {})) {
    const want = [schema.properties?.[key]?.type ?? []].flat();
    out[key] = fit(value, want);
    if (out[key] === undefined) delete out[key];
  }
  return out;
}

function fit(value, want) {
  if (value === null) return undefined;
  if (typeof value !== 'string' || !want.length) return value;
  if (want.includes('string') && !(want.length > 1 && /^\s*[[{]/.test(value))) return value;
  if (want.includes('number') && numeric(value)) return Number(value);
  if (want.includes('boolean') && /^(true|false|yes|no)$/i.test(value)) return flag(value);
  if (want.includes('object') || want.includes('array')) return parsed(value) ?? value;
  return value;
}

// ---- fields a tool doesn't have

const HARMLESS = ['as', 'json', 'key', 'fresh', 'note'];

// 'wire' for a tool that has 'wires', and so on
export const renamed = (args, { input }) => Object.fromEntries(Object.entries(args).map(([key, value]) => {
  const other = known(key);
  return [!Object.hasOwn(input.properties, key) && Object.hasOwn(input.properties, other) && !(other in args) ? other : key, value];
}));

// → the names in args that this tool has no use for
export const strangers = (args, { input, also = [] }) => Object.keys(args).filter((key) => !Object.hasOwn(input.properties, key) && ![...HARMLESS, ...also].includes(key));

// → [{ key, say }] for what is written in a field that takes only a number, or only true and false, and is neither: "many" would
// go on as if it were one, and somewhere further in nothing would be the matter and nothing would happen
const PLAIN = { number: ['a number', (v) => typeof v === 'number' && Number.isFinite(v)], boolean: ['true or false', (v) => typeof v === 'boolean'], string: ['text', (v) => ['string', 'number', 'boolean'].includes(typeof v)] };
export const misfits = (args, { input }) => Object.entries(args).flatMap(([key, value]) => {
  const want = [input.properties[key]?.type ?? []].flat(), kinds = want.map((type) => PLAIN[type]);
  return !want.length || kinds.includes(undefined) || kinds.some(([, fits]) => fits(value)) ? [] : [{ key, say: `"${key}" should be ${kinds.map(([is]) => is).join(' or ')}, not ${show(value)}.` }];
});
