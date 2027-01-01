// A robot and the list of its looks → where every one of them sits, what it weighs, needs and costs, and what is wrong with it.
//
//   dressUp({ items, links, paint, limits }, looks, { artOf, unpack })    artOf(row, order) → art (art/index.js); without it nothing printed is made
//     → { looks: [Look], kg, price, watts, over, dim, said, problems: [{ id, say }] }
//
// Look, as the page and the simulation read it (one for each place: two eyes are two):
//   id, of, n         'eyes.2', 'eyes', 1
//   use, lies, item, link        id of the item it is on, number of its link
//   at, out, up, pad, roll, path, mirrored       see place.js; mm, robot's frame at rest
//   size, foot, wide, colours, takes             what it was made with
//   kg, watts, price, hold, fix, cell            hold: N to pull it off, null for paint
//   when              { hit: 'ouch', … } what it does by itself
//   art               for print and for standing letters: packed outlines (flat.js)       items: for a finish: every item it covers
import { colourIn } from '../tints.js';
import { cellFor, holdOf, weighUp } from './check.js';
import { packArt } from './flat.js';
import { LOOKS, lookOf, scaleOf, sized } from './list.js';
import { faceOf, flatSide, sceneOf, settle } from './place.js';
import { WAYS, nameOfWay } from './where.js';
import { checked, rangeOf, within } from './ranges.js';
import { cross } from './surface.js';
import { listed, round } from './words.js';

const COMMON = new Set(
  [
    'id', 'use', 'on', 'face', 'at', 'along', 'turn', 'tilt', 'lean', 'lift', 'out', 'stand', 'size', 'colour', 'colours', 'text',
    'both', 'count', 'gap', 'cell', 'when', 'power', 'note', 'off'
  ]
);
/** Things on one robot when every one of a row counts */
export const MOST_PIECES = 160;
/** Different pictures of its own on one robot: the graphics card of whoever watches holds them all */
export const MOST_PICTURES = 12;
export const WHEN = ['start', 'hit', 'hurt', 'fire', 'spin', 'flip', 'low', 'dead', 'win', 'lose'];
const near = (v) => v.map((x) => round(x, 2)), near3 = (v) => v.map((x) => round(x, 4));

/** What was said about it, with everything that was not: throws a sentence about what makes no sense */
export function ordered(look) {
  const row = lookOf(look.use), takes = {}, wrong = Object.keys(look).filter((k) => !COMMON.has(k) && !(k in row.takes));
  if (wrong.length)
    throw new Error(`${row.id} knows nothing about ${listed(wrong.map((w) => `"${w}"`))}. It takes ${listed([...Object.keys(row.takes), 'on', 'at', 'size', 'colours'])}, and more: show: "${row.id}".`);
  for (const [k, usual] of Object.entries(row.takes))
    takes[k] = oneOf(row.id, k, usual, k === 'face' && WAYS[look.face] ? undefined : look[k]);
  for (const when of Object.keys(look.when ?? {}))
    if (!WHEN.includes(when)) throw new Error(`when: there is no "${when}". There is ${WHEN.join(', ')}.`);
  return { row, takes };
}

function oneOf(id, name, usual, given) {
  const first = Array.isArray(usual) && typeof usual[0] === 'string' ? usual[0] : usual;
  if (given === undefined || given === null || given === '') return first;
  if (Array.isArray(usual) && typeof usual[0] === 'string') {
    if (!usual.includes(String(given))) throw new Error(`${id} has no ${name} "${given}". There is ${usual.join(', ')}.`);
    return String(given);
  }
  if (typeof usual === 'number') {
    const x = Number(given);
    if (!Number.isFinite(x)) throw new Error(`${name} of ${id} is a number, for example ${usual}.`);
    return within(`${name} of ${id}`, x, rangeOf(LOOKS[id], name));
  }
  if (typeof usual === 'boolean') return given === true || given === 'true';
  // words are short; a picture for a screen has a letter for every lamp
  const most = name === 'text' ? 200 : 4000;
  if (typeof usual === 'string' && String(given).length > most) throw new Error(`${name} of ${id} is ${String(given).length} characters long. ${most} is the most.`);
  return typeof usual === 'string' ? String(given) : given;
}

function coloursOf(row, look, paint, body) {
  const given = [look.colours ?? look.colour ?? []].flat(), out = row.colours.map((usual, k) => {
    const name = given[k] ?? usual; if (name === 'body') return body ?? '#8a8d92';
    const hex = colourIn(paint, name);
    if (!hex)
      throw new Error(`"${name}" is no colour. Say #rrggbb, a plain word like red, or one of the robot's own: ${Object.keys(paint ?? {}).join(', ') || 'base, accent, trim'}.`);
    return hex;
  });
  return [...out, ...given.slice(out.length).map((c) => colourIn(paint, c)).filter(Boolean)];
}

// How large it is when nobody says: usual for a robot of this weight, but never larger than what it is put on
function fits(row, look, scale, face) {
  if (look.size !== undefined) {
    const size = Number(look.size); if (!(size > 0)) throw new Error(`size is a number of mm: ${row.of ?? 'long'}.`);
    if (size < row.size[0] || size > row.size[2])
      throw new Error(`${row.id} comes from ${row.size[0]} to ${row.size[2]} mm ${row.of ?? 'long'}, and you asked for ${size}.`);
    return size;
  }
  const usual = row.size[1] * scale,
    room = face ? Math.max(
      row.size[0], (/high|across|span/.test(row.of ?? '') ? 0.9 : 0.72) * Math.min(roomAlong(face, look.turn), roomAlong(face, (Number(look.turn) || 0) + 90) * 1.6)
    ) : Infinity;
  return Math.max(row.size[0], Math.min(row.size[2], usual, room));
}

function paintAll(scene, look, row, base) {
  const where = faceOf(scene, { ...look, at: undefined }, { any: true });
  // "the robot" means what its builder made. Nobody paints motors and tyres unless they are asked for by name
  const target = [...where.target].filter((k) => !where.whole || scene.items[k].made), items = target.map((k) => scene.items[k].id),
    first = scene.items[target[0]];
  if (!first) throw new Error('There is no part on this robot yet that could be painted.');
  // half of the surface: nobody paints the inside. A coat is a tenth of a millimetre, a can does a sixth of a square metre
  const area = target.reduce((s, k) => s + scene.items[k].skin.area, 0) / 2e6;
  return [
    {
      ...base, item: first.id, link: first.link, items, size: 0, kg: 0.13 * area, watts: 0, price: row.dollars
        * Math.max(0.35, area / 0.16), hold: null, at: [0, 0, 0], out: [0, 0, 1], up: [1, 0, 0]
    }
  ];
}
function onePiece(scene, look, { row, takes }, { paint, scale, artOf, bodyOf, items }) {
  // for letters `face` is a typeface; when it names a side instead, it is one
  if (row.takes.face && look.face !== undefined && row.takes.face.includes(String(look.face))) look = { ...look, face: undefined };
  const id = look.id,
    base = {
      of: id, id, n: 0, use: row.id, lies: row.lies, fix: row.fix, takes, cell: !!look.cell, scale,
      ...(look.when ? { when: look.when } : {}), ...(look.power !== undefined ? { power: Number(look.power) } : {})
    };
  if (row.lies === 'finish') return paintAll(scene, look, row, { ...base, colours: coloursOf(row, look, paint) });
  if (row.fix === 'clip' && !look.face && !look.at) look = { ...look, face: flatSide(scene, look) ?? undefined };
  const face = faceOf(scene, look);
  // a horn is drawn from left to right: on a lid it points ahead, unless somebody said how it is turned
  if (row.ahead && Math.abs(face.way[2]) > 0.7 && look.turn === undefined && !look.stand) look = { ...look, turn: 90 };
  // whoever looks at a robot stands in front of it: words that lie on top are written for them, and not for somebody behind it
  if ((row.takes.text !== undefined || row.reads) && face.way[2] > 0.7 && look.turn === undefined && !look.stand && row.lies !== 'path') look = { ...look, turn: 180 };
  if (look.stand) {
    const side = WAYS[String(look.stand).toLowerCase()];
    if (!side) throw new Error(`stand: "front", "back", "left" or "right": the side it is to look at while it stands upright.`);
    look = { ...look, stand: side };
  }
  const colours = coloursOf(row, look, paint, bodyOf(items[face.first]));
  if (row.lies === 'print' && !artOf) return [];
  const usual = row.lies === 'path' ? look.size : fits(row, look, scale, face), attempt = (size) => fitted(scene, look, { row, takes, face, scale, artOf, colours, body: bodyOf(items[face.first]) }, size);
  let done = attempt(usual);
  const held = (d) => Math.min(...d.places.map((p) => p.held ?? 1));
  const enough = row.reads ? 0.88 : 0.7;                      // of a picture somebody chose nothing should be missing
  if (row.lies !== 'path' && !done.need.cover && !look.lift && held(done) < enough) {
    // the place is smaller than the thing. Whoever named no size gets it as small as it has to be; the others are told
    const less = (held(done) < 0.7 ? [0.8, 0.64, 0.5, 0.4, 0.3] : [0.9, 0.8, 0.7, 0.6]).map((q) => done.size * q).filter((s) => s >= row.size[0]);
    let smaller = null;
    for (const s of less) { const d = attempt(s); if (held(d) > held(smaller ?? done) + 0.05) smaller = d; if (held(d) >= enough) break; }
    if (smaller && look.size === undefined) done = smaller;
    else if (smaller && held(smaller) >= enough) done.notes.push(`${round(smaller.size)} mm would fit there`);
    if (held(done) < 0.2) throw new Error(`There is no room for it on ${done.places[0].on}, seen from ${nameOfWay(done.way)}: only ${round(held(done) * 100)}% of it would lie on something that can be seen from there. ${smaller && held(smaller) >= 0.7 ? `${round(smaller.size)} mm would fit there. ` : ''}show: "places" says where there is room.`);
  }
  return piecesOf(scene, look, { row, scale, base, colours }, done);
}

/** How long a word may be on a face when it is written across it, turned by so many degrees */
function roomAlong({ w, h }, turn = 0) {
  const a = (Number(turn) || 0) * (Math.PI / 180);
  return Math.min(w / Math.max(1e-3, Math.abs(Math.cos(a))), h / Math.max(1e-3, Math.abs(Math.sin(a))));
}

/** Drawn at a size and put in its place: { size, made, art, need, places, notes, way, look } */
function fitted(scene, look, { row, takes, face, scale, artOf, colours, body }, size) {
  let made = sized(row, size, scale), art = null,
    need = {
      lies: row.lies, foot: made.foot, wide: made.wide, long: size,
      tall: Math.max(made.foot[1], /across/.test(row.of ?? 'across') ? made.size : 0)
    };
  if (look.stand) need.foot = [made.foot[0], Math.min(made.foot[1], 14 * scale)];
  if (row.lies === 'print') {
    const field = row.cover && look.size === undefined ? { w: face.w + 2, h: face.h + 2 } : null;
    const drawn = (area) => artOf(row, { size: made.size, colours, takes, field: area, scale, both: !!look.both, body });
    art = drawn(field);
    // a long word is written smaller until it goes on the face, unless somebody chose the size
    const over = art.w / (0.9 * roomAlong(face, look.turn));
    if (!field && look.size === undefined && over > 1) {
      size = Math.max(row.size[0], size / over);
      made = sized(row, size, scale);
      art = drawn(null);
    }
    // seen from above, what goes forward has to lie along the robot and not across it
    if (art.heads && Math.abs(face.way[2]) > 0.7 && look.turn === undefined) {
      look = { ...look, turn: -90 };
      if (field) art = drawn({ w: field.h, h: field.w });
    }
    need = { lies: 'print', foot: [art.w, art.h], cover: !!field && !look.at };
  }
  if (row.words && artOf) {
    art = artOf(row, { size: made.size, colours, takes, field: null, scale, body });
    need = { ...need, foot: [art.w, art.h] };
  }
  if (row.lies === 'bend') need.foot = [made.size, made.size * (takes.high ?? 0.8)];
  const { places, notes, way } = settle(
    scene,
    {
      ...(row.along ? { along: row.along } : {}), ...look, ...(
        row.cover && look.size === undefined && !look.at ? { at: [0, 0] } : {}
      )
    },
    need
  );
  return { size, made, art, need, places, notes, way, look };
}

function piecesOf(scene, look, { row, scale, base, colours }, { made, art, need, places, notes, way, look: { stand, lift } }) {
  const packed = art && packArt(art), { id } = base;
  return places.map((p, n) => {
    const real = row.lies === 'path' ? sized(row, p.path.long, scale) : made,
      cell = look.cell && real.watts ? cellFor(real.watts) : { kg: 0, price: 0 },
      share = row.cover ? Math.sqrt((need.foot[0] * need.foot[1]) / 40000) : 1;
    return {
      ...base, id: places.length > 1 ? `${id}.${n + 1}`
        : id, n, item: p.on, link: scene.items[p.item].link, ...(
          stand ? { stand: round(need.tall + 2 * (lift ?? 0), 1) } : {}
        ), at: near(p.at), out: near3(p.out), up: near3(p.up), pad: round(p.pad, 1), held: round(p.held, 2),
      ...(p.mirrored ? { mirrored: true } : {}), ...(art && turnedOver(p, art) ? { flip: true } : {}), ...(
        p.roll ? { roll: { at: near(p.roll.at), axis: near3(p.roll.axis), R: round(p.roll.R, 2) } } : {}
      ),
      ...(
        p.path ? {
          path: { p: p.path.p.map(near), n: p.path.n.map(near3), long: round(p.path.long, 1), closed: p.path.closed }
        } : {}
      ),
      size: round(real.size, 1), foot: near(need.foot), wide: round(made.wide, 1), colours, ...(packed ? { art: packed } : {}),
      kg: real.kg * share + cell.kg, watts: real.watts * (look.power ?? 1), price: real.price * share + cell.price, hold: holdOf(
        row, { foot: need.foot, size: real.size, wide: made.wide, path: p.path, scale }
      ), notes, way: nameOfWay(way),
    };
  });
}

// Is the drawing seen from behind? Flames blow to the back on both sides, and nothing that can be read is ever turned over
const turnedOver = (place, art) => (art.heads ? cross(place.up, place.out)[0] > 0.3 : !!(place.mirrored && art.mirrors));

export function dressUp(
  { items, links, paint = {}, limits = {}, scene = null, bodyOf = (it) => it?.colour ?? null }, looks = [],
  { artOf = null, unpack } = {}
) {
  scene ??= sceneOf({ items, links }, unpack); const out = [], problems = [], scale = scaleOf(limits.mass);
  for (const look of looks) {
    if (look.off) continue;
    try {
      const real = checked(look, LOOKS[lookOf(look.use).id].takes), more = onePiece(scene, real, ordered(real), { paint, scale, artOf, bodyOf, items });
      if (out.length + more.length > MOST_PIECES) throw new Error(`That would be ${out.length + more.length} things on one robot. ${MOST_PIECES} is the most.`);
      const shown = new Set([...out, ...more].map((l) => l.takes.picture && l.use === 'own-picture' && l.takes.picture).filter(Boolean));
      if (shown.size > MOST_PICTURES) throw new Error(`That would be picture number ${shown.size}. ${MOST_PICTURES} different ones are the most one robot can wear; the same one may be on it as often as you like.`);
      out.push(...more);
    } catch (error) { problems.push({ id: look.id, say: error.message }); }
  }
  const sum = (k) => out.reduce((s, l) => s + l[k], 0),
    sums = { kg: sum('kg'), price: sum('price'), watts: out.reduce((s, l) => s + (l.cell ? 0 : l.watts), 0) };
  return { looks: out, ...sums, ...weighUp(sums, limits), problems };
}

/** One line about a look that is on: what, where, how large, what it weighs. more: what else there is to say about it */
export function tell(pieces, more = []) {
  const p = pieces[0], row = LOOKS[p.use], on = listed([...new Set(pieces.map((q) => q.item))]), n = pieces.length;
  if (p.lies === 'finish') return `${p.of}: ${row.name.toLowerCase()} on ${listed(p.items, 6)}`;
  const where = p.path
    ? `${round(p.path.long)} mm along ${on}, ${p.path.closed ? 'all the way round' : `from ${spot(p.path.p[0])} to ${spot(p.path.p.at(-1))}`}`
    : `on ${on}, facing ${p.way.replace('the ', '')}${n < 3 ? `, at ${pieces.map((q) => spot(q.at)).join(' and ')}` : ''}`;
  const size = p.path ? '' : `, ${p.art ? `${round(p.art.w)} x ${round(p.art.h)}` : round(p.size)} mm`,
    kg = pieces.reduce((s, q) => s + q.kg, 0), notes = [...new Set([...pieces.flatMap((q) => q.notes ?? []), ...more])];
  const pad = Math.max(...pieces.map((q) => q.pad ?? 0));
  return `${p.of}: ${n > 1 ? `${n} x ` : ''}${row.name.toLowerCase()} ${where}${size}, ${round(kg * 1000, 1)} g${p.watts ? `, ${round(pieces.reduce((s, q) => s + q.watts, 0), 1)} W` : ''}${pad > 2 ? `, on ${round(pad)} mm of soft pad because it is not even there` : ''}${p.roll ? ', rolled round it' : ''}${notes.length ? `. Note: ${notes.join('; ')}` : ''}`;
}
const spot = ([x, y, z]) => `[${round(x)}, ${round(y)}, ${round(z)}]`;
