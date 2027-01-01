// Changing a design document. Pure: the design that comes in is never touched.
//
// Things merge by id, so an agent can send only what changed. Nonsense (a material that does not exist, a wire
// to an item that is not there) is refused here, with the nearest real name. Everything that is merely a bad idea
// is let through: compile() reports it and the simulation shows it.

import { MATERIALS, COMPONENTS } from './catalog.js';
import { MACHINES, limbLinks, limbsLeft, machineNamed } from './kits.js';
import { DRIVE_TYPES, DRIVE_FIELDS } from './drives.js';
import { CLASSES, DEFAULT_CLASS, LIMITS as SIZES } from './rules.js';
import { changeLooks, removeLooks } from './fun/edit.js';

const LIMITS = { pins: 200, ...SIZES };

export const LINK_TYPES = ['spin', 'hinge', 'slide', 'free'];
export const PIN_TYPES = ['hinge', 'ball', 'slide', 'rope'];
export { DRIVE_TYPES };
export const FIX_TYPES = ['bolts', 'weld', 'glue', 'rubber', 'strap', 'print', 'press', 'clamp'];

const FIELDS = {
  part: [
    'material', 'thickness', 'code', 'steps', 'finish', 'colour', 'infill', 'note', 'make', 'heat', 'layers', 'name',
  ],
  item: [
    'id', 'use', 'link', 'at', 'rot', 'mirror', 'fix', 'colour', 'cut', 'on', 'drive', 'spin', 'finish', 'note',
  ],
  link: ['on', 'type', 'at', 'axis', 'limits', 'note', 'friction', 'rest'],
  drive: DRIVE_FIELDS,
  wire: [
    'id', 'from', 'to', 'awg', 'ends', 'via', 'strain', 'ties', 'sleeve', 'swap', 'slack', 'colour', 'note', 'length',
  ],
  fix: ['type', 'n', 'size', 'grade', 'to', 'at', 'length', 'note'],
  pin: ['id', 'a', 'b', 'type', 'at', 'to', 'axis', 'length', 'd', 'material', 'note'],
  change: [
    'parts', 'materials', 'links', 'items', 'drives', 'wires', 'pins', 'touches', 'remove', 'paint', 'name', 'about',
    'driver', 'design', 'class', 'limits', 'donors', 'mech', 'note', 'looks',
  ],
};

// Words agents reach for that mean one of ours.
const ALIASES = {
  item: {
    position: 'at', pos: 'at', rotation: 'rot', rotate: 'rot', part: 'use', component: 'use', type: 'use',
    parent: 'link', color: 'colour', length: 'cut', fixing: 'fix', mount: 'fix',
  },
  link: { parent: 'on', position: 'at', pos: 'at', limit: 'limits', range: 'limits', kind: 'type' },
  drive: { motor: 'from', link: 'to', belt: 'loop', chain: 'loop' },
  wire: { gauge: 'awg', connectors: 'ends', route: 'via', path: 'via' },
  part: { color: 'colour' },
  fix: { count: 'n', number: 'n', bolts: 'n', screw: 'size', bolt: 'size', places: 'at', points: 'at', with: 'type', kind: 'type' },
  pin: { position: 'at', pos: 'at', from: 'at', base: 'at', tip: 'to' },
  change: { part: 'parts', item: 'items', link: 'links', drive: 'drives', wire: 'wires', delete: 'remove', look: 'looks', cosmetics: 'looks' },
};

const UNPAINTED = '#d9480f';          // the orange of a design nobody has painted yet

/** The same design in the colour of whoever builds it, if it was not painted: two who buy the same robot have to be told apart from the first second. */
export function inColour(design, colour) {
  if (!design || !colour || (design.paint?.base ?? UNPAINTED).toLowerCase() !== UNPAINTED) return design;
  return { ...design, paint: { ...design.paint, base: colour } };
}

export function emptyDesign({ class: key = DEFAULT_CLASS, name = 'Untitled' } = {}) {
  return {
    format: 1,
    name,
    class: CLASSES[key] ? key : DEFAULT_CLASS,
    about: '',
    paint: { base: UNPAINTED, accent: '#f1f0ea', trim: '#1c1c1c' },
    materials: {},
    parts: {},
    links: {},
    items: [],
    drives: {},
    wires: [],
    pins: [],
    touches: [],
    driver: { mode: 'house', front: 0, style: 'charge', spinUp: 0.7, code: null },
  };
}

// ---------------------------------------------------------------- nearest names

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let last = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = keep;
    }
  }
  return row[b.length];
}

// How unlike two ids are, 0 (same) to 1. Shared pieces between dashes count for a lot: 'motor-5055' should
// lead to 'motor-5055-580' and not to 'motor-505'.
function unlike(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x === y) return 0;
  const letters = distance(x, y) / Math.max(x.length, y.length);
  const words = x.split(/[^a-z0-9]+/).filter(Boolean);
  const other = new Set(y.split(/[^a-z0-9]+/).filter(Boolean));
  const shared = words.filter((w) => other.has(w)).length / Math.max(words.length, 1);
  const inside = y.includes(x) || x.includes(y) ? 0.35 : 0;
  return Math.max(0, letters - 0.45 * shared - inside);
}

export function nearest(id, ids, n = 1) {
  const ranked = [...ids]
    .map((other) => ({ other, score: unlike(String(id), String(other)) }))
    .sort((a, b) => a.score - b.score);
  return ranked.filter((r) => r.score < 0.62).slice(0, n).map((r) => r.other);
}

export function didYouMean(id, ids) {
  const near = nearest(id, ids, 3);
  if (near.length === 1) return ` Did you mean "${near[0]}"?`;
  if (near.length) return ` Nearest: ${near.map((s) => `"${s}"`).join(', ')}.`;
  return '';
}

export function listed(ids, most = 14) {
  const all = [...ids];
  if (!all.length) return 'none yet';
  return all.slice(0, most).join(', ') + (all.length > most ? `, and ${all.length - most} more` : '');
}

// ---------------------------------------------------------------- merging

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const copy = (x) => (x === undefined ? undefined : structuredClone(x));

function fail(text) {
  throw new Error(text);
}

// Renames known aliases and mentions fields nobody reads.
function tidy(kind, thing, label, said) {
  const out = {};
  for (const [key, value] of Object.entries(thing)) {
    let name = key;
    if (!FIELDS[kind].includes(key)) {
      const alias = ALIASES[kind]?.[key];
      const clash = alias && thing[alias] !== undefined;
      if (alias && !clash) {
        name = alias;
        said.push(`${label}: read "${key}" as "${alias}".`);
      } else {
        const near = nearest(key, FIELDS[kind])[0];
        said.push(`${label}: nothing reads the field "${key}"${near ? ` (did you mean "${near}"?)` : ''}.`);
      }
    }
    out[name] = name === 'fix' && kind === 'item' ? tidyFix(value, label, said) : loosen(name === 'to' && kind === 'pin' ? 'at' : name, value);
  }
  return out;
}

// One way of holding it, or a list of them. A bare word is the type.
function tidyFix(value, label, said) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    if (value.length > 8) fail(`${label}: ${value.length} fixings on one item. 8 is the most.`);
    const list = value.map((one, k) => tidyFix(one, `${label}: fix ${k + 1}`, said)).filter(Boolean);
    return list.length > 1 ? list : list[0] ?? null;
  }
  if (typeof value === 'string') return { type: value };
  if (!isObject(value)) fail(`${label}: fix should be an object such as {type: 'bolts', n: 4, size: 'M5', to: ['base']}, or a list of those.`);
  const fix = tidy('fix', value, `${label}: fix`, said);
  if (fix.to !== undefined && fix.to !== null) fix.to = [fix.to].flat().map(String);
  return fix;
}

const NUMBERS = new Set(['at', 'rot', 'axis', 'limits', 'via', 'base', 'tip', 'cut', 'thickness', 'awg', 'length', 'infill', 'd', 'n']);
const LETTERS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

// Numbers that arrive as text, and an axis given by its letter, are plain enough.
function loosen(name, value) {
  if (!NUMBERS.has(name) || value === null) return value;
  if (Array.isArray(value)) return value.map((v) => loosen(name, v));
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (/^\[.*\]$/s.test(text)) {
    try { return loosen(name, JSON.parse(text)); } catch { return value; }
  }
  const letter = /^([+-]?)([xyz])$/i.exec(text);
  if (name === 'axis' && letter) return LETTERS[letter[2].toLowerCase()].map((v) => (letter[1] === '-' ? 0 - v : v));
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : value;
}

// An entry with remove: true, or null in a list by id, takes that thing out.
const goes = (raw) => raw.gone === true || raw.remove === true;

const COMMON = { aluminum: 'alumini', plastic: 'hdpe', wood: 'ply', carbon: 'cfrp', fiberglass: 'g10', fibreglass: 'g10', polycarbonate: 'pc', lexan: 'pc', kevlar: 'aramid', acetal: 'delrin', perspex: 'acrylic' };

// 'aluminum' is not close to 'al6061' letter by letter, but the names and families know.
export function materialHint(word, own = {}) {
  const ids = [...Object.keys(MATERIALS), ...Object.keys(own)];
  const near = didYouMean(word, ids);
  if (near) return near;
  const first = String(word).toLowerCase().split(/[^a-z0-9]+/)[0] ?? '';
  const look = COMMON[first] ?? first.slice(0, 6);
  const same = look.length < 2 ? [] : Object.values(MATERIALS)
    .filter((m) => `${m.id} ${m.name} ${m.family}`.toLowerCase().includes(look)).map((m) => m.id);
  return same.length ? ` There is ${listed(same, 9)}.` : ` There are: ${listed(ids, 60)}.`;
}

// Accepts [{id, …}, …] as well as {id: {…}, …}, whichever the caller found natural.
function asList(value, what) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value;
  if (isObject(value)) return Object.entries(value).map(([id, v]) => (v === null ? { id, gone: true } : { ...v, id }));
  return fail(`${what} should be a list of objects with an id.`);
}

function asMap(value, what) {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) {
    return value.map((v, i) => {
      if (!isObject(v) || !v.id) fail(`${what}[${i}] needs an id.`);
      const { id, ...rest } = v;
      return [id, rest];
    });
  }
  if (isObject(value)) return Object.entries(value);
  return fail(`${what} should be an object by id.`);
}

// null takes a field away. Nested things of a different type replace, of the same type merge.
function mergeInto(target, change) {
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) continue;
    if (value === null) {
      delete target[key];
    } else if (isObject(value) && isObject(target[key]) && (!value.type || value.type === target[key].type)) {
      target[key] = { ...target[key], ...copy(value) };
    } else {
      target[key] = copy(value);
    }
  }
  return target;
}

function numbers(value, n, label) {
  const ok = Array.isArray(value) && value.length === n && value.every((v) => Number.isFinite(v));
  if (!ok) fail(`${label} should be ${n} numbers, such as [${Array(n).fill(0).join(', ')}]. Got ${JSON.stringify(value)}.`);
}

function goodId(id, label) {
  if (typeof id !== 'string' || !/^[A-Za-z_][\w-]{0,39}$/.test(id)) {
    fail(`${label}: "${id}" can't be an id. Use letters, digits, _ and -, starting with a letter, up to 40 characters.`);
  }
}

function freeId(base, taken) {
  const clean = base.replace(/[^\w-]/g, '_');
  if (!taken.has(clean)) return clean;
  let n = 2;
  while (taken.has(`${clean}_${n}`)) n++;
  return `${clean}_${n}`;
}

// ---------------------------------------------------------------- each kind of change

function changeMaterials(next, change, said) {
  for (const [id, spec] of asMap(change.materials, 'materials')) {
    goodId(id, 'materials');
    if (spec === null) {
      delete next.materials[id];
      continue;
    }
    if (MATERIALS[id]) fail(`materials: "${id}" is already the name of a stock material. Give yours another name.`);
    next.materials[id] = mergeInto(next.materials[id] ?? {}, spec);
  }
  const known = [...Object.keys(MATERIALS), ...Object.keys(next.materials)];
  for (const [id, spec] of Object.entries(next.materials)) {
    const needs = [spec.from, spec.material, ...(spec.layers ?? []).map((l) => l?.material)].filter(Boolean);
    for (const m of needs) {
      if (!known.includes(m)) fail(`materials.${id}: there is no material "${m}".${materialHint(m, next.materials)}`);
    }
  }
}

function changeParts(next, change, said) {
  const materials = [...Object.keys(MATERIALS), ...Object.keys(next.materials)];
  for (const [id, raw] of asMap(change.parts, 'parts')) {
    if (raw === null) {
      dropPart(next, id, said);
      continue;
    }
    goodId(id, 'parts');
    if (!isObject(raw)) fail(`parts.${id} should be an object such as {material: 'al7075', thickness: 6, code: '…'}.`);
    if (COMPONENTS[id]) fail(`parts: "${id}" is already a component in the store. Give your part another name.`);
    const spec = raw.make ? raw : tidy('part', raw, `part ${id}`, said);
    const old = next.parts[id];
    const fresh = !old || (spec.make && spec.make !== old.make) || (spec.code && old.make);
    next.parts[id] = mergeInto(fresh ? {} : old, spec);
    const part = next.parts[id];
    if (part.material !== undefined && !materials.includes(part.material)) {
      fail(`part ${id}: there is no material "${part.material}".${materialHint(part.material, next.materials)}`);
    }
    if (!part.make && !part.material) {
      fail(`part ${id}: say which material it is made of, for example material: 'al7075'.`);
    }
    if ((part.code?.length ?? 0) > LIMITS.partCode) {
      fail(`part ${id}: the code is ${part.code.length} characters, ${LIMITS.partCode} is the most.`);
    }
  }
}

function changeLinks(next, change, said) {
  for (const [id, raw] of asMap(change.links, 'links')) {
    if (id === 'frame') fail('links: "frame" is always there and is not listed. Items are on it unless you say otherwise.');
    if (raw === null) {
      if (next.links[id]) dropLink(next, id, said);
      else said.push(`links: there is no link "${id}" to remove.`);
      continue;
    }
    goodId(id, 'links');
    next.links[id] = mergeInto(next.links[id] ?? {}, tidy('link', raw, `link ${id}`, said));
    const link = next.links[id];
    link.on ??= 'frame';
    link.type ??= 'spin';
    if (!LINK_TYPES.includes(link.type)) {
      fail(`link ${id}: type "${link.type}" is not one of ${LINK_TYPES.join(', ')}.${didYouMean(link.type, LINK_TYPES)}`);
    }
    if (link.type === 'free') continue;
    if (!link.at) fail(`link ${id}: say where its axis is with at: [x, y, z] in mm, robot frame.`);
    numbers(link.at, 3, `link ${id}: at`);
    link.axis ??= link.type === 'slide' ? [0, 0, 1] : [0, 1, 0];
    numbers(link.axis, 3, `link ${id}: axis`);
    if (Math.hypot(...link.axis) < 1e-6) fail(`link ${id}: axis can't be [0, 0, 0].`);
    if (link.limits) numbers(link.limits, 2, `link ${id}: limits`);
  }
}

function linkNames(design) {
  const wheels = design.items.filter((i) => i.drive || i.spin).map((i) => i.id);
  return ['frame', ...Object.keys(design.links), ...wheels];
}

function checkLinks(design) {
  const names = linkNames(design);
  for (const [id, link] of Object.entries(design.links)) {
    link.on ??= 'frame';
    if (!names.includes(link.on)) fail(`link ${id}: it sits on "${link.on}", which is not a link.${didYouMean(link.on, names)}`);
    const seen = new Set([id]);
    let up = link.on;
    while (up && up !== 'frame') {
      if (seen.has(up)) fail(`link ${id}: ${[...seen].join(' on ')} on ${up} goes round in a circle. One of them has to sit on frame.`);
      seen.add(up);
      up = design.links[up]?.on ?? design.items.find((i) => i.id === up)?.link ?? 'frame';
    }
  }
}

// What is not for sale can't be put on. A machine that has one from before keeps it, and it may be moved about.
function forSale(item, had) {
  const { closed } = COMPONENTS[item.use] ?? {};
  if (closed && !had.has(item.use)) fail(`item ${item.id}: ${item.use} is not for sale. ${closed}`);
}

function changeItems(next, change, said) {
  const taken = new Set(next.items.map((i) => i.id));
  const touched = [];
  for (const raw of asList(change.items, 'items')) {
    if (!isObject(raw)) fail(`items: every entry should be an object such as {id: 'left', use: 'side', at: [0, 100, 40]}.`);
    if (goes(raw)) {
      if (next.items.some((i) => i.id === raw.id)) dropItem(next, raw.id, said);
      else said.push(`items: there is no item "${raw.id}" to remove.`);
      continue;
    }
    const label = `item ${raw.id ?? raw.use ?? '?'}`;
    const thing = tidy('item', raw, label, said);
    if (thing.id === undefined) {
      if (!thing.use) fail(`${label}: give it an id and say what it is with use: a part id or a catalogue id.`);
      thing.id = freeId(String(thing.use), taken);
      said.push(`called it ${thing.id}.`);
    }
    goodId(thing.id, 'items');
    let item = next.items.find((i) => i.id === thing.id);
    if (!item) {
      if (!thing.use) {
        fail(`item ${thing.id} does not exist yet, so say what it is with use: a part id (${listed(Object.keys(next.parts))}) or a catalogue id.`
          + didYouMean(thing.id, taken));
      }
      item = { id: thing.id, use: thing.use };
      next.items.push(item);
      taken.add(thing.id);
    }
    mergeInto(item, thing);
    item.at ??= [0, 0, 0];
    touched.push(item);
  }
  return touched;
}

function checkItem(design, item) {
  const label = `item ${item.id}`;
  if (!design.parts[item.use] && !COMPONENTS[item.use]) {
    const all = [...Object.keys(design.parts), ...Object.keys(COMPONENTS)];
    fail(`${label}: there is no part or component "${item.use}".${didYouMean(item.use, all)} Your parts: ${listed(Object.keys(design.parts))}.`);
  }
  numbers(item.at, 3, `${label}: at`);
  if (item.rot) numbers(item.rot, 3, `${label}: rot`);
  if (item.mirror && !['x', 'y', 'z'].includes(item.mirror)) fail(`${label}: mirror is 'x', 'y' or 'z'.`);
  const names = linkNames(design);
  if (item.link && !names.includes(item.link)) {
    fail(`${label}: there is no link "${item.link}".${didYouMean(item.link, names)} Links: ${listed(names)}.`);
  }
  for (const fix of [item.fix].flat()) if (fix) checkFix(design, item, fix, label);
}

function checkFix(design, item, fix, label) {
  if (fix.type && !FIX_TYPES.includes(fix.type)) {
    fail(`${label}: fix type "${fix.type}" is not one of ${FIX_TYPES.join(', ')}.${didYouMean(fix.type, FIX_TYPES)}`);
  }
  if (fix.at) {
    if (!Array.isArray(fix.at)) fail(`${label}: fix.at is a list of places for the bolts, [[x, y, z], …] in mm, robot frame.`);
    if (!Array.isArray(fix.at[0])) fix.at = [fix.at];
    fix.at.forEach((p, i) => numbers(p, 3, `${label}: fix.at[${i}]`));
  }
  if (fix.n !== undefined && fix.n !== null && !(fix.n >= 1)) fail(`${label}: fix.n is how many, 1 or more. Got ${JSON.stringify(fix.n)}.`);
  if (fix.length !== undefined && fix.length !== null && !(fix.length > 0)) fail(`${label}: fix.length is the length of the weld in mm. Got ${JSON.stringify(fix.length)}.`);
  for (const id of [fix.to ?? []].flat()) if (id === item.id) fail(`${label}: it can't be fixed to itself.`);
}

function changeDrives(next, change, said) {
  const touched = [];
  for (const [id, raw] of asMap(change.drives, 'drives')) {
    if (raw === null) {
      delete next.drives[id];
      continue;
    }
    goodId(id, 'drives');
    next.drives[id] = mergeInto(next.drives[id] ?? {}, tidy('drive', raw, `drive ${id}`, said));
    touched.push([id, next.drives[id]]);
  }
  for (const [id, drive] of touched) checkDrive(next, `drive ${id}`, drive, true);
  for (const item of next.items) {
    if (item.drive && asList(change.items, 'items').some((i) => i.id === item.id && i.drive)) {
      checkDrive(next, `${item.id}.drive`, item.drive, false);
    }
  }
}

function checkDrive(design, label, drive, needsTo) {
  if (!DRIVE_TYPES.includes(drive.type)) {
    fail(`${label}: type "${drive.type}" is not one of ${DRIVE_TYPES.join(', ')}.${didYouMean(drive.type ?? '', DRIVE_TYPES)}`);
  }
  const items = design.items.map((i) => i.id);
  const links = linkNames(design);
  // An open differential drives two links, and what an engine drives may be a pump: an item, not a link.
  const pumps = design.items.filter((i) => COMPONENTS[i.use]?.spec?.group === 'pump').map((i) => i.id);
  for (const to of drive.type === 'gearbox' && Array.isArray(drive.to) ? drive.to : [drive.to]) {
    if (needsTo && !links.includes(to) && !pumps.includes(to)) fail(`${label}: it moves the link "${to}", which does not exist.${didYouMean(to ?? '', links)} Links: ${listed(links)}.`);
  }
  if (drive.from !== undefined && !items.includes(drive.from) && !links.includes(drive.from)) {
    fail(`${label}: from "${drive.from}" is not an item.${didYouMean(drive.from, items)}`);
  }
  for (const id of [drive.use, drive.by].flat().filter((x) => typeof x === 'string')) {
    if (drive.type === 'track' && links.includes(id) && id !== drive.use) continue;          // what a band runs round may be named by its link (core/drives/track.js)
    if (!items.includes(id)) fail(`${label}: "${id}" is not an item. use is the clutch, brake or gearbox itself, by the shafts it goes through.${didYouMean(id, items)}`);
  }
  for (const key of ['driver', 'driven', 'pinion', 'rack', 'worm', 'wheel', 'spool']) {
    if (typeof drive[key] === 'string' && !items.includes(drive[key])) {
      fail(`${label}: ${key} "${drive[key]}" is not an item. It should be the id of the pulley, sprocket or gear.${didYouMean(drive[key], items)}`);
    }
  }
}

export const PADS = '+|-|a|b|c|s|5v|gnd|[0-9]+';

// 'pack.out+' → { item: 'pack', port: 'out', pad: '+' }
export function splitEnd(text, itemIds) {
  if (typeof text !== 'string') return null;
  const dot = text.indexOf('.');
  if (dot < 1) return null;
  const item = text.slice(0, dot);
  let port = text.slice(dot + 1);
  let pad = null;
  const tail = /^(.*?)([+-]|[.:](?:a|b|c|s|5v|gnd|\d+|\+|-))$/i.exec(port);
  if (tail && tail[1]) {
    port = tail[1];
    pad = tail[2].replace(/^[.:]/, '').toLowerCase();
  }
  return { item, port, pad };
}

// What the pads of a port are called: rx.ch6 has ch6.1 for ground, ch6.2 for 5 V and ch6.3 for the signal.
export function padsSay(item, name, port) {
  const pads = port.pads ?? 1;
  if (pads < 2) return `${item.id}.${name} is a single pad, so leave out what comes after it.`;
  const is = { signal: ['ground', '5 V', 'signal'], phase: ['a', 'b', 'c'] }[port.type] ?? (pads === 2 ? ['+', '-'] : []);
  const list = Array.from({ length: pads }, (_, k) => `${name}.${k + 1}${is[k] ? ` (${is[k]})` : ''}`);
  return `The pads of ${item.id}.${name} are ${list.join(', ')}. A cable to ${item.id}.${name} takes all of them.`;
}

function checkWire(design, wire) {
  const label = `wire ${wire.id}`;
  const ids = design.items.map((i) => i.id);
  for (const key of ['from', 'to']) {
    if (!wire[key]) fail(`${label}: say where it goes ${key} as 'item.port', for example 'pack.out'.`);
    const end = splitEnd(wire[key]);
    if (!end) fail(`${label}: ${key} "${wire[key]}" should be 'item.port', for example 'pack.out'.`);
    const item = design.items.find((i) => i.id === end.item);
    if (!item) fail(`${label}: there is no item "${end.item}".${didYouMean(end.item, ids)}`);
    const ports = COMPONENTS[item.use]?.ports;
    if (ports && !ports[end.port]) {
      const names = Object.keys(ports);
      const [name, ...rest] = end.port.split('.');
      if (rest.length && ports[name]) fail(`${label}: ${item.id} (${item.use}) has no pad "${end.port}". ${padsSay(item, name, ports[name])}`);
      fail(names.length
        ? `${label}: ${item.id} (${item.use}) has no port "${end.port}". It has: ${names.join(', ')}.${didYouMean(end.port, names)}`
        : `${label}: ${item.id} (${item.use}) has nothing to connect a wire to.`);
    }
  }
  if (wire.via) {
    if (!Array.isArray(wire.via)) fail(`${label}: via should be a list of points, [[x, y, z], …].`);
    wire.via.forEach((p, i) => numbers(p, 3, `${label}: via[${i}]`));
  }
}

function changeWires(next, change, said) {
  const taken = new Set(next.wires.map((w) => w.id));
  const touched = [];
  for (const raw of asList(change.wires, 'wires')) {
    if (!isObject(raw)) fail(`wires: every entry should be an object such as {id: 'main', from: 'pack.out', to: 'kill.in', awg: 10}.`);
    if (goes(raw)) {
      next.wires = next.wires.filter((w) => w.id !== raw.id);
      continue;
    }
    const thing = tidy('wire', raw, `wire ${raw.id ?? '?'}`, said);
    if (thing.id === undefined) {
      const from = splitEnd(thing.from)?.item ?? 'wire';
      const to = splitEnd(thing.to)?.item ?? 'x';
      thing.id = freeId(`${from}_${to}`, taken);
      said.push(`called the wire ${thing.id}.`);
    }
    goodId(thing.id, 'wires');
    let wire = next.wires.find((w) => w.id === thing.id);
    if (!wire) {
      wire = { id: thing.id };
      next.wires.push(wire);
      taken.add(thing.id);
    }
    mergeInto(wire, thing);
    touched.push(wire);
  }
  for (const wire of touched) checkWire(next, wire);
}

// A rope runs from `at` on link a to `to` on link b. The document keeps the two together: at: [[…], […]].
function ropeEnds(pin) {
  if (pin?.type !== 'rope' || !pin.to) return;
  pin.at = [Array.isArray(pin.at?.[0]) ? pin.at[0] : pin.at ?? pin.to, pin.to];
  delete pin.to;
}

function changePins(next, change, said) {
  const names = () => linkNames(next);
  const taken = new Set(next.pins.map((p) => p.id));
  for (const raw of asList(change.pins, 'pins')) {
    if (goes(raw)) {
      next.pins = next.pins.filter((p) => p.id !== raw.id);
      continue;
    }
    const thing = tidy('pin', raw, `pin ${raw.id ?? '?'}`, said);
    thing.id ??= freeId(`${thing.a}_${thing.b}`, taken);
    goodId(thing.id, 'pins');
    let pin = next.pins.find((p) => p.id === thing.id);
    if (!pin) {
      pin = { id: thing.id };
      next.pins.push(pin);
      taken.add(thing.id);
    }
    const other = Array.isArray(pin.at?.[0]) ? pin.at[1] : null;
    mergeInto(pin, thing);
    pin.type ??= 'hinge';
    if (pin.type === 'rope' && other && !thing.to && thing.at && !Array.isArray(thing.at[0])) pin.to = other;
    ropeEnds(pin);
    if (pin.to !== undefined) {
      delete pin.to;
      said.push(`pin ${pin.id}: only a rope has a second end, so "to" is left out. A ${pin.type} joins both links at one place.`);
    }
    if (!PIN_TYPES.includes(pin.type)) fail(`pin ${pin.id}: type "${pin.type}" is not one of ${PIN_TYPES.join(', ')}.`);
    for (const side of ['a', 'b']) {
      if (!names().includes(pin[side])) {
        fail(`pin ${pin.id}: ${side} "${pin[side]}" is not a link.${didYouMean(pin[side] ?? '', names())} Links: ${listed(names())}.`);
      }
    }
    if (pin.a === pin.b) fail(`pin ${pin.id}: it joins ${pin.a} to itself.`);
    if (pin.type === 'rope' && Array.isArray(pin.at?.[0])) pin.at.forEach((p, i) => numbers(p, 3, `pin ${pin.id}: ${i ? 'to' : 'at'}`));
    else numbers(pin.at, 3, `pin ${pin.id}: at`);
  }
  if (change.touches) {
    if (!Array.isArray(change.touches)) fail(`touches should be a list of pairs of links, such as [['cam', 'follower']].`);
    for (const pair of change.touches) {
      if (!Array.isArray(pair) || pair.length !== 2) fail(`touches: every entry is a pair of links, such as ['cam', 'follower'].`);
      for (const name of pair) {
        if (!names().includes(name)) fail(`touches: "${name}" is not a link.${didYouMean(name, names())}`);
      }
    }
    next.touches = copy(change.touches);
  }
}

// ---------------------------------------------------------------- removing

function dropItem(next, id, said) {
  const gone = next.items.find((i) => i.id === id);
  next.items = next.items.filter((i) => i.id !== id);
  const loose = next.wires.filter((w) => [w.from, w.to].some((e) => splitEnd(e)?.item === id)).map((w) => w.id);
  if (loose.length) {
    next.wires = next.wires.filter((w) => !loose.includes(w.id));
    said.push(`${id} is out, and the wires on it with it: ${loose.join(', ')}.`);
  }
  if (gone?.drive || gone?.spin) {
    for (const item of next.items) if (item.link === id) item.link = gone.link ?? 'frame';
  }
  for (const [key, drive] of Object.entries(next.drives)) {
    if ([drive.from, drive.driver, drive.driven, drive.use, drive.by, drive.to].flat().includes(id)) {
      delete next.drives[key];
      said.push(`drive ${key} needed ${id}, so it is gone as well.`);
    }
  }
  for (const item of next.items) {
    if (item.drive?.from === id) said.push(`${item.id} was driven by ${id} and now has no motor.`);
    letGoOf(item, id);
  }
}

// What was fixed to something that is gone is not fixed to it any more. A fixing that named nothing else goes as well.
function letGoOf(item, id) {
  if (!item.fix) return;
  const left = [item.fix].flat().map((fix) => {
    if (!Array.isArray(fix?.to) || !fix.to.includes(id)) return fix;
    const { to, ...rest } = fix;
    const others = to.filter((x) => x !== id);
    return others.length ? { ...rest, to: others } : Array.isArray(item.fix) ? null : rest;
  }).filter(Boolean);
  if (left.length) item.fix = left.length > 1 ? left : left[0];
  else delete item.fix;
}

function dropPart(next, id, said) {
  if (!next.parts[id]) {
    said.push(`parts: there is no part "${id}" to remove.`);
    return;
  }
  const users = next.items.filter((i) => i.use === id).map((i) => i.id);
  for (const user of users) dropItem(next, user, said);
  delete next.parts[id];
  if (users.length) said.push(`part ${id} is gone, and with it ${listed(users)}.`);
}

function dropLink(next, id, said) {
  const parent = next.links[id].on ?? 'frame';
  delete next.links[id];
  const moved = next.items.filter((i) => i.link === id).map((i) => i.id);
  for (const item of next.items) if (item.link === id) item.link = parent;
  for (const link of Object.values(next.links)) if (link.on === id) link.on = parent;
  if (moved.length) said.push(`link ${id} is gone; ${listed(moved)} now belong${moved.length === 1 ? 's' : ''} to ${parent}.`);
  for (const [key, drive] of Object.entries(next.drives)) {
    if ([drive.to, drive.from].flat().includes(id)) {
      delete next.drives[key];
      said.push(`drive ${key} moved ${id}, so it is gone as well.`);
    }
  }
  next.pins = next.pins.filter((p) => p.a !== id && p.b !== id);
  next.touches = next.touches.filter((pair) => !pair.includes(id));
  const names = limbLinks(next.mech).filter(([, link]) => link === id).map(([where]) => where);
  if (next.mech) next.mech = limbsLeft(next.mech, (link) => link !== id);   // a hip has no name of its own, but the poses for getting up know it
  if (names.length) {
    said.push(`mech.${listed(names)} named ${id}, so that name is gone as well.`);
    // with its last limb gone it is a battle bot, and nothing tries to balance it any more
    if (!limbLinks(next.mech).length) { delete next.mech; said.push('That was the last limb it had by name, so it is no mech any more.'); }
  }
}

const namesIn = (d) => [
  ...d.items.map((i) => i.id), ...Object.keys(d.parts), ...Object.keys(d.links),
  ...Object.keys(d.drives), ...d.wires.map((w) => w.id), ...d.pins.map((p) => p.id),
];

// was: the names there were before this call. What went along with something else on the list is gone as asked
function removeOne(next, id, said, was) {
  let found = false;
  if (next.looks?.some((l) => l.id === id)) { next.looks = removeLooks(next.looks, id); found = true; }
  if (next.items.some((i) => i.id === id)) {
    dropItem(next, id, said);
    found = true;
  } else if (next.parts[id]) {
    dropPart(next, id, said);
    found = true;
  }
  if (next.links[id]) {
    dropLink(next, id, said);
    found = true;
  }
  for (const key of ['drives', 'materials']) {
    if (next[key][id]) {
      delete next[key][id];
      found = true;
    }
  }
  for (const key of ['wires', 'pins']) {
    if (next[key].some((x) => x.id === id)) {
      next[key] = next[key].filter((x) => x.id !== id);
      found = true;
    }
  }
  if (!found && !was.has(id)) said.push(`remove: there is nothing called "${id}".${didYouMean(id, namesIn(next))}`);
}

// ---------------------------------------------------------------- the whole change

// driver.moves is read by the engine, the referee and the pilot in the middle of a fight: { forward: { link: 1, … }, left: { … } }. null takes a way or a link out again
const saysMoves = (moves) => moves === undefined || moves === null || (isObject(moves)
  && Object.values(moves).every((way) => way === null || (isObject(way) && Object.values(way).every((n) => n === null || Number.isFinite(n)))));

function checkDriver(driver) {
  if (!isObject(driver)) fail('driver should be an object of settings, such as {"mode": "house", "style": "charge"}.');
  if (!saysMoves(driver.moves)) fail('driver: moves says for each way which links run and how fast, -1 to 1: {"forward": {"crank_l": 1, "crank_r": 1}, "left": {"crank_l": -1, "crank_r": 1}}.');
}

// Fills in whatever a document leaves out, without judging it. compile() uses this too.
export function normalise(design) {
  const base = emptyDesign({ class: design?.class, name: design?.name });
  const out = { ...base, ...(isObject(design) ? copy(design) : {}) };
  for (const key of ['materials', 'parts', 'links', 'drives']) if (!isObject(out[key])) out[key] = {};
  for (const key of ['items', 'wires', 'pins', 'touches']) if (!Array.isArray(out[key])) out[key] = [];
  // only a robot that wears something has the field: every other design stays the document it was
  if (!Array.isArray(out.looks) || !out.looks.length) delete out.looks;
  out.pins.forEach(ropeEnds);
  out.paint = { ...base.paint, ...(isObject(out.paint) ? out.paint : {}) };
  out.driver = { ...base.driver, ...(isObject(out.driver) ? out.driver : {}) };
  if (!saysMoves(out.driver.moves)) delete out.driver.moves;
  out.class = base.class;
  return out;
}

// Which items came off a machine that was bought whole: { hatchback: { kept: ['engine', …] } }. The price goes by it (robot.js).
function changeDonors(next, donors) {
  if (!isObject(donors)) fail(`donors should be an object such as {hatchback: {kept: ['engine']}}.`);
  next.donors = { ...next.donors };
  for (const [id, value] of Object.entries(donors)) {
    if (!machineNamed(id)) fail(`There is no whole machine "${id}". There are ${listed(MACHINES())}.`);
    const kept = [...new Set([...next.donors[id]?.kept ?? [], ...[value?.kept ?? []].flat().map(String)])].filter((k) => next.items.some((i) => i.id === k));
    if (value === null || !kept.length) delete next.donors[id];
    else next.donors[id] = { kept, ...(value.as ?? next.donors[id]?.as ? { as: String(value.as ?? next.donors[id].as) } : {}) };
  }
}

// What a pilot calls the limbs of a body: { hands: { handL: { link } }, feet: { footL: 'foot_l' } }. null: nothing has a name of its own.
function changeMech(next, mech) {
  if (mech === null) { delete next.mech; return; }
  if (!isObject(mech)) fail(`mech should be an object such as {hands: {handL: {link: 'grip_l'}}, feet: {footL: {link: 'ankle_l'}}}.`);
  // null takes a name away as well: a hole left in the table would stop every test of it
  const own = { ...next.mech, ...copy(mech) };
  for (const key of Object.keys(own)) { if (own[key] === null) delete own[key]; else if (isObject(own[key])) for (const n of Object.keys(own[key])) if (own[key][n] === null) delete own[key][n]; }
  next.mech = own;
  checkMech(next);
}

function checkMech(next) {
  for (const [where, link] of limbLinks(next.mech)) if (!Object.hasOwn(next.links, link)) fail(`mech.${where}: "${link}" is not a link.${didYouMean(String(link), Object.keys(next.links))}`);
  // The poses by which it gets up. A name or an angle that cannot be would only show in the fight, when it stays down
  const { rise } = next.mech ?? {}, like = 'rise is {"back": [[0.4, {"hip_l": -1.2}], …], "front": …, "left": …, "right": …}: the side it lies on, then poses one after the other, seconds and the angle of each joint in radians (a slide in metres).';
  if (rise === undefined || rise === null) { if (next.mech) delete next.mech.rise; return; }
  if (!isObject(rise)) fail(like);
  for (const [way, keys] of Object.entries(rise)) {
    if (!['back', 'front', 'left', 'right'].includes(way) || !Array.isArray(keys) || !keys.length || keys.length > 24) fail(`mech.rise.${way}: ${like} At most 24 poses a side.`);
    keys.forEach((key, k) => {
      const at = `mech.rise.${way}[${k}]`;
      if (!Array.isArray(key) || !(key[0] >= 0.05 && key[0] <= 5) || !isObject(key[1])) fail(`${at}: a pose is [seconds from 0.05 to 5, {"joint": angle in radians}].`);
      for (const [link, q] of Object.entries(key[1])) {
        if (!Object.hasOwn(next.links, link)) fail(`${at}: "${link}" is not a link.${didYouMean(link, Object.keys(next.links))}`);
        const { limits, type } = next.links[link], slides = type === 'slide', range = type === 'spin' ? null : limits?.map((x) => (slides ? x / 1000 : (x * Math.PI) / 180)), unit = slides ? 'm' : 'rad';
        if (typeof q !== 'number' || !Number.isFinite(q)) fail(`${at}: ${link} needs a number in ${unit}.`);
        if (range && (q < range[0] - 0.02 || q > range[1] + 0.02)) fail(`${at}: ${link} at ${q} ${unit} is out of its reach, it goes from ${range[0].toFixed(2)} to ${range[1].toFixed(2)} ${unit} (${limits.join(' to ')} ${slides ? 'mm' : 'degrees'}).`);
      }
    });
  }
}

function checkLimits(design) {
  const counts = {
    parts: Object.keys(design.parts).length,
    items: design.items.length,
    links: Object.keys(design.links).length,
    wires: design.wires.length,
    pins: design.pins.length,
  };
  for (const [key, n] of Object.entries(counts)) {
    if (n > LIMITS[key]) fail(`That makes ${n} ${key}. ${LIMITS[key]} is the most this computer will take.`);
  }
  if ((design.driver.code?.length ?? 0) > LIMITS.driverCode) {
    fail(`The driver program is ${design.driver.code.length} characters, ${LIMITS.driverCode} is the most.`);
  }
}

export function edit(design, change) {
  if (!isObject(change)) fail('A change is an object such as {items: [{id: \'left\', use: \'side\', at: [0, 100, 40]}]}.');
  const said = [];
  const wanted = tidy('change', change, 'change', said);
  if (wanted.design && !isObject(wanted.design)) fail('design should be a whole design document as an object.');
  for (const driver of [wanted.design?.driver, wanted.driver]) if (driver) checkDriver(driver);
  const next = normalise(wanted.design ?? design);
  const had = new Set((design?.items ?? []).map((i) => i?.use));
  if (wanted.design) {
    // A whole document goes through the same checks as a change that adds everything at once.
    const { materials, parts, links, items, drives, wires, pins, touches, looks } = next;
    Object.assign(next, { materials: {}, parts: {}, links: {}, items: [], drives: {}, wires: [], pins: [], touches: [] }); delete next.looks;
    applyChange(next, { materials, parts, links, items, drives, wires, pins, touches, ...(looks ? { looks } : {}) }, said, had);
    checkMech(next);
  }
  applyChange(next, wanted, said, had);
  checkLimits(next);
  return { design: next, said };
}

function applyChange(next, change, said, had) {
  // What a robot may weigh and cost is not a property of it. The class is only a word for old pages.
  if (change.limits !== undefined || change.class !== undefined) {
    said.push('The limits are set by the person who watches, for everybody. Nothing in a design changes them.');
    if (CLASSES[change.class]) next.class = change.class;
  }
  if (change.remove !== undefined) {
    const ids = Array.isArray(change.remove) ? change.remove : [change.remove];
    const was = new Set(namesIn(next));
    for (const id of ids) removeOne(next, String(id), said, was);
  }
  changeMaterials(next, change, said);
  changeParts(next, change, said);
  changeLinks(next, change, said);
  const touched = changeItems(next, change, said);
  checkLinks(next);
  for (const item of touched) { checkItem(next, item); forSale(item, had); }
  changeDrives(next, change, said);
  changeWires(next, change, said);
  changePins(next, change, said);
  if (change.looks) next.looks = changeLooks(next.looks ?? [], change.looks);
  if (change.paint) next.paint = { ...next.paint, ...copy(change.paint) };
  if (change.driver) mergeInto(next.driver, change.driver);
  if (change.donors !== undefined) changeDonors(next, change.donors);
  if (change.mech !== undefined) changeMech(next, change.mech);
  if (change.name !== undefined) next.name = String(change.name).slice(0, 60);
  if (change.about !== undefined) next.about = String(change.about).slice(0, 600);
}
