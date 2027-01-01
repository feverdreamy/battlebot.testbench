// Changes to the list of looks in a design, and schemes that bring many at once. Pure: a list goes in, a list comes out.
//
//   changeLooks(looks, change)           change: [{ id, use, … }] or { id: { … } }. An id that is there is changed (a field set to null is
//                                        forgotten), any other is new. A look without an id gets one: eyes, eyes2, …
//   removeLooks(looks, ids)              ids, families ("eyes"), or "all"
//   bothSides(looks, ids)                puts the twin of each on the other side of the robot
//   wear(design, scheme, { keep })       → { looks, paint, said }
//   picturesIn(looks, change)            → { change, brought }   the looks of a change that come with a picture of their own (own-picture)
import { FAMILIES, LOOKS, lookOf } from './list.js';
import { SCHEMES } from './schemes.js';
import { didYouMean, listed } from './words.js';

export const MOST_LOOKS = 90;
const SAME = {
  color: 'colour', colors: 'colours', type: 'use', what: 'use', thing: 'use', item: 'on', position: 'at', pos: 'at',
  rotation: 'turn', rot: 'turn', rotate: 'turn', width: 'size', height: 'size', length: 'size', words: 'text', string: 'text',
  message: 'text', font: 'face', typeface: 'face', mirror: 'both', symmetric: 'both', number: 'count', battery: 'cell',
  brightness: 'power'
};

function plain(look, row) {
  const out = {};
  for (const [key, value] of Object.entries(look)) {
    const name = key in (row?.takes ?? {}) || !SAME[key] || look[SAME[key]] !== undefined ? key : SAME[key];
    out[name] = value;
  }
  if (typeof out.on === 'object' && out.on && !Array.isArray(out.on)) {
    const { item, face, ...rest } = out.on;
    out.on = item;
    if (face) out.face = face;
    Object.assign(out, rest);
  }
  return out;
}
const freeId = (looks, use) => {
  const taken = new Set(looks.map((l) => l.id));
  if (!taken.has(use)) return use;
  let n = 2;
  while (taken.has(`${use}${n}`)) n++;
  return `${use}${n}`;
};

const listOf = (change) => (Array.isArray(change) ? change : Object.entries(change ?? {}).map(([id, look]) => (look === null ? { id, remove: true } : { id, ...look })));

// What people call the field with the picture in it. A thing that takes such a field itself, as the wall of lamps does, keeps it
const PICTURE = ['picture', 'image', 'photo', 'photograph', 'img', 'url', 'src', 'href', 'file', 'path'];
/** Whoever says decal, sticker or nothing at all and names a picture means own-picture. brought: those looks, whose `picture` still has to be fetched */
export function picturesIn(looks, change) {
  const brought = [], list = listOf(change).map((raw) => {
    if (!raw || typeof raw !== 'object' || raw.remove) return raw;
    const key = PICTURE.find((k) => raw[k]); let row = LOOKS[looks.find((l) => l.id === raw.id)?.use];
    if (raw.use) try { row = lookOf(raw.use); } catch { row = null; }
    const own = row?.id === 'own-picture', drawn = row?.id === 'own-drawing' && !raw.paths && !raw.code && !/^\s*m\s*[-.\d]/i.test(raw[key]);     // or an outline under the wrong name
    if (!key || (row && !own && !(drawn && raw.use))) return raw;
    const { [key]: picture, ...rest } = raw, look = { ...rest, use: 'own-picture', picture };
    brought.push(look);
    return look;
  });
  return { change: list, brought };
}

export function changeLooks(looks, change) {
  const list = listOf(change),
    next = looks.map((l) => ({ ...l }));
  for (const raw of list) {
    if (!raw || typeof raw !== 'object')
      throw new Error('A look is an object such as { id: "eyes", use: "googly-eyes", on: "the front", both: true }.');
    const at = next.findIndex((l) => l.id === raw.id); if (raw.remove) { if (at >= 0) next.splice(at, 1); continue; }
    const row = LOOKS[raw.use ?? next[at]?.use] ?? (raw.use ? lookOf(raw.use) : null);
    if (at < 0 && !raw.use)
      throw new Error(
        raw.id ? `There is no look "${raw.id}" yet, so it needs a use: what it is.${didYouMean(raw.id, next.map((l) => l.id))}`
          : 'Say what it is: use: "googly-eyes".'
      );
    const look = plain(raw, row); if (look.use) look.use = row.id; look.id = String(look.id ?? freeId(next, row.id)).slice(0, 40);
    const merged = { ...(at >= 0 ? next[at] : {}), ...look };
    for (const [key, value] of Object.entries(merged)) if (value === null || value === undefined) delete merged[key];
    if (at >= 0) next[at] = merged; else next.push(merged);
  }
  if (next.length > MOST_LOOKS) throw new Error(`That makes ${next.length} looks. ${MOST_LOOKS} is the most one robot can wear.`);
  return next;
}

const picked = (looks, ids) => {
  const words = [ids].flat().map(String); if (words.includes('all')) return looks.map((l) => l.id);
  return words.flatMap((w) => {
    if (looks.some((l) => l.id === w)) return [w];
    const family = FAMILIES.find((f) => f.family === w),
      some = looks.filter((l) => l.use === w || family?.ids.includes(l.use)).map((l) => l.id);
    if (!some.length)
      throw new Error(`Nothing on this robot is called "${w}".${didYouMean(w, looks.map((l) => l.id))} It wears: ${listed(looks.map((l) => l.id), 20) || 'nothing'}.`);
    return some;
  });
};
export function removeLooks(looks, ids) { const gone = new Set(picked(looks, ids)); return looks.filter((l) => !gone.has(l.id)); }
export function bothSides(looks, ids) {
  const chosen = new Set(picked(looks, ids));
  return looks.map((l) => (chosen.has(l.id) ? { ...l, both: true } : l));
}

/** keep: what the robot wears already stays. Things a robot has no place for are left out later, with a word about it */
export function wear(design, name, { keep = false } = {}) {
  const bare = (text) => String(text).toLowerCase().replace(/^(a|an|the)\s+/, '').replace(/[^a-z]/g, ''), asked = bare(name);
  const scheme = Object.entries(SCHEMES).find(([id, s]) => bare(id) === asked || bare(s.name) === asked)?.[1];
  if (!scheme)
    throw new Error(`There is no scheme "${name}".${didYouMean(name, Object.keys(SCHEMES))} There is: ${Object.entries(SCHEMES).map(([k, s]) => `${k} (${s.say})`).join(', ')}.`);
  const old = keep ? design.looks ?? [] : [],
    looks = changeLooks(old, scheme.looks.map((l) => ({ ...l, id: old.some((o) => o.id === l.id) ? freeId(old, l.id) : l.id })));
  return { looks, paint: { ...design.paint, ...scheme.paint }, name: scheme.name };
}

/**
 * Everything the tool `dress` can ask for, in one go: scheme first, then what is taken off, then what is new or different, then the twins.
 * → { looks, paint, touched: ids of the looks to take a picture of, said: [what is worth a word] }
 */
export function redress(design, { scheme, keep, remove, looks, both, paint } = {}) {
  let next = design.looks ?? [], colours = design.paint; const said = [], touched = new Set();
  if (scheme) {
    const worn = wear(design, scheme, { keep }), old = new Set(keep ? next.map((l) => l.id) : []);
    if (!keep && next.length) said.push(`Took off ${listed(next.map((l) => l.id))}.`);
    next = worn.looks;
    colours = worn.paint;
    said.push(`Put on the ${worn.name}: ${listed(next.filter((l) => !old.has(l.id)).map((l) => l.id), 20)}.`);
  }
  if (remove?.length) {
    const gone = new Set(picked(next, remove));
    next = next.filter((l) => !gone.has(l.id));
    said.push(`Took off ${listed([...gone])}.`);
  }
  if (looks) {
    const before = new Map(next.map((l) => [l.id, JSON.stringify(l)]));
    next = changeLooks(next, looks);
    for (const l of next) if (before.get(l.id) !== JSON.stringify(l)) touched.add(l.id);
  }
  if (both?.length) { for (const id of picked(next, both)) touched.add(id); next = bothSides(next, both); }
  if (paint) colours = { ...colours, ...paint };
  return { looks: next, paint: colours, touched: [...touched], said };
}
