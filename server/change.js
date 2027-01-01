// Puts a change to a design into words, for the audience and for the feed, by comparing it before and after.
import { listed } from './util.js';

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const byId = (value) => (Array.isArray(value) ? Object.fromEntries(value.map((v) => [v.id, v])) : value ?? {});

// What is new, different and gone in one section of the document
function compared(before, after) {
  const a = byId(before), b = byId(after);
  return {
    added: Object.keys(b).filter((id) => !(id in a)),
    altered: Object.keys(b).filter((id) => id in a && !same(a[id], b[id])),
    gone: Object.keys(a).filter((id) => !(id in b)),
    onlyMoved: (id) => same({ ...a[id], at: 0, rot: 0 }, { ...b[id], at: 0, rot: 0 }),
  };
}

const VERBS = {
  materials: ['part', 'prepared the material', 'changed the material'],
  parts: ['part', 'made', 'remade'],
  links: ['link', 'gave it something that moves:', 'changed how it moves:'],
  items: ['item', 'fitted', 'adjusted'],
  drives: ['drive', 'connected the drive', 'changed the drive'],
  pins: ['link', 'pinned', 'changed the pin'],
  wires: ['wire', 'ran', 'reran'],
};
const WEIGHT = ['items', 'parts', 'wires', 'drives', 'links', 'pins', 'materials']; // which kind names the whole change

// → { kind, ids, say }
export function changeOf(before, after) {
  const found = Object.fromEntries(Object.keys(VERBS).map((key) => [key, compared(before?.[key], after[key])]));
  const says = [], ids = [];
  for (const [key, [, add, alter]] of Object.entries(VERBS)) {
    const { added, altered, onlyMoved } = found[key];
    const moved = key === 'items' ? altered.filter(onlyMoved) : [];
    const other = altered.filter((id) => !moved.includes(id));
    if (added.length) says.push(`${add} ${many(key, added)}`);
    if (other.length) says.push(`${alter} ${many(key, other)}`);
    if (moved.length) says.push(`moved ${listed(moved)}`);
    ids.push(...added, ...altered);
  }
  const gone = Object.values(found).flatMap((f) => f.gone);
  if (gone.length) says.push(`took off ${listed([...new Set(gone)])}`);
  if (!same(before?.driver, after.driver)) says.push(after.driver?.code && after.driver.code !== before?.driver?.code ? 'loaded a program into the driver' : 'set up the driver');
  if (!same(before?.touches ?? [], after.touches ?? [])) says.push(`said what may push on what: ${(after.touches ?? []).map((pair) => pair.join(' and ')).join(', ') || 'nothing'}`);
  if (!same(before?.mech ?? null, after.mech ?? null)) says.push(after.mech ? `said which limbs it has: ${[...Object.keys(after.mech.feet ?? {}), ...Object.keys(after.mech.hands ?? {})].join(', ') || 'none by name'}` : 'took away what makes a mech of it: none of its limbs has a name any more');
  if (!same(before?.paint, after.paint)) says.push('chose the paint');
  if (after.about && before?.about !== after.about) says.push('wrote what it is about');
  if (before?.name !== after.name) says.push(`named it ${after.name}`);
  return { kind: kindOf(found, gone, before, after), ids: ids.length ? [...new Set(ids)] : [...new Set(gone)], say: says.join(', ') || 'looked it over' };
}

const many = (key, ids) => (key === 'wires' ? `the wire${ids.length > 1 ? 's' : ''} ${listed(ids)}` : listed(ids));

function kindOf(found, gone, before, after) {
  const main = WEIGHT.find((key) => found[key].added.length) ?? WEIGHT.find((key) => found[key].altered.length);
  if (main) {
    const { added, altered, onlyMoved } = found[main];
    return main === 'items' && !added.length && altered.every(onlyMoved) ? 'move' : VERBS[main][0];
  }
  if (gone.length) return 'remove';
  if (!same(before?.driver, after.driver)) return 'driver';
  return same(before?.paint, after.paint) ? 'all' : 'paint';
}

// ---- what went off together with something else

const SECTIONS = ['items', 'parts', 'links', 'drives', 'wires', 'pins', 'materials'];
const present = (design) => new Set(SECTIONS.flatMap((key) => Object.keys(byId(design?.[key]))));
const ownerOf = (port) => String(port ?? '').split('.')[0];

// Notes in `gone` (id → what it went with, or null when it was taken off itself) what this change took off
export function goneWith(before, after, gone) {
  const now = present(after), left = (id) => !now.has(id);
  for (const key of SECTIONS) {
    for (const [id, thing] of Object.entries(byId(before?.[key]))) {
      if (!left(id)) continue;
      const needs = key === 'wires' ? [ownerOf(thing.from), ownerOf(thing.to)] : [thing.from, thing.to, thing.a, thing.b, thing.link, thing.on];
      gone.set(id, needs.find((other) => typeof other === 'string' && other !== id && present(before).has(other) && left(other)) ?? null);
    }
  }
  for (const id of [...gone.keys()]) if (now.has(id)) gone.delete(id);
}

// Somebody takes off a motor and then, as one does, the wires on it. They went with the motor, and that is no mistake.
// → { ids: what there still is to take off, say: a line for everything else }
export function alreadyGone(design, gone, ids) {
  const here = present(design), out = { ids: [], say: [] };
  for (const id of ids) {
    if (here.has(id) || !gone.has(id)) out.ids.push(id);
    else out.say.push(gone.get(id) ? `${id} is already gone: it went with ${gone.get(id)}.` : `${id} is already gone.`);
  }
  return out;
}
