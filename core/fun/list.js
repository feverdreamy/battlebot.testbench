// The dressing-up aisle: what there is. Three shelves (list/light.js, list/creature.js, list/graphics.js) put together.
//
//   LOOKS[id]     one thing: { id, name, family, job, say, lies, size: [least, usual, most], of, grams, dollars, watts, fix, colours, takes, shows, … }
//   FAMILIES      [{ family, name, say, ids }]
//   sized(row, size, scale)   → { size, kg, price, watts, foot: [w, h] }     size in mm, or null for the usual one on a robot of that scale
//   scaleOf(kg)               how large things are usually wanted on a robot of that weight limit: 1 = 13.6 kg
//   aisle(words)              the shop's text about a family, about one thing, or an overview
//
// A row. size, grams, dollars and watts are what it takes at the usual size; they grow with the size the way the thing does
// (`grow`).
//   lies     how it meets the surface: flat (a stiff foot, soft pad under it) · bend (follows the surface) · point (a small foot)
//            path (runs along a line) · print (lies on it like paint) · finish (the whole surface of an item)
//   fix      what holds it: tape, glue, screws, ties, clip, vinyl, paint, chalk (../fun/check.js knows how strong each is)
//   takes    what else can be said about it, with what it is when nothing is said. A list: the first one is usual
//   shows    words a program may send with show('its id', word)
//   ahead    long and pointed: on a lid it points to the robot's front by itself
//   moves    has a motor, a spring or cloth in it
//   words    letters that are a thing of their own and no print: the outlines come along as `art`
//   reads    there may be writing in it: on a lid it is put the way words are
import { FACES_SAID } from './faces-said.js';
import { creature } from './list/creature.js';
import { graphics } from './list/graphics.js';
import { light } from './list/light.js';
import { rangeOf } from './ranges.js';
import { didYouMean, listed, round } from './words.js';

const GROW = { path: 1, print: 1.6, finish: 1, bend: 2.1, flat: 2.4, point: 2.2 };
export const LOOKS = {}, FAMILIES = [];

for (const [job, shelf] of Object.entries({ light, creature, graphics }))
  for (const { rows, name: title, family, say: about, ...usual } of shelf) {
  for (const row of rows) {
    const one = { watts: 0, shows: [], takes: {}, colours: [], ...usual, ...row, family };
    // whatever takes current is made by the hands that do lamps and motors, except for bodywork
    one.job = one.watts > 0 && family !== 'trim' ? 'light' : job;
    one.grow ??= GROW[one.lies];
    one.size ??= [10, 200, 4000];
    one.grams ??= 0;
    one.takes = Object.fromEntries(Object.entries(one.takes).map(([k, v]) => [k, v === '@faces' ? Object.keys(FACES_SAID) : v]));
    if (LOOKS[one.id]) throw new Error(`Two things in the aisle are called ${one.id}.`);
    LOOKS[one.id] = Object.freeze(one);
  }
  FAMILIES.push({ family, name: title, say: about, job, ids: rows.map((r) => r.id) });
}
export const IDS = Object.keys(LOOKS);

export const scaleOf = (kg) => Math.max(0.42, Math.min(6, Math.cbrt((kg || 13.6) / 13.6)));

// What people call things when they have not read the list
const ALSO = {
  letters: 'lettering', text: 'lettering', words: 'lettering', numbers: 'number', decal: 'own-drawing', drawing: 'own-drawing',
    logo: 'own-drawing', picture: 'own-picture', image: 'own-picture', photo: 'own-picture', photograph: 'own-picture', 'own-image': 'own-picture',
    'own-photo': 'own-picture', poster: 'own-picture',
  'hula-girl': 'dashboard-dancer', gnome: 'garden-gnome', dinosaur: 'plastic-dinosaur',
  matrix: 'led-matrix', neon: 'neon-tube', leds: 'led-strip', eye: 'googly-eyes', teeth: 'row-of-teeth', horn: 'unicorn-horn',
    wings: 'bat-wing',
  smoke: 'smoke-tube', bubbles: 'bubble-machine', confetti: 'confetti-cannon', camo: 'camouflage', chrome: 'chrome-wrap',
    carbon: 'carbon-wrap', wood: 'wood-grain', glitter: 'big-flake', rust: 'rust-look', matt: 'matte', glossy: 'gloss',
};
function guessed(id) {
  const word = String(id).toLowerCase().trim().replace(/[\s_]+/g, '-'),
    short = word.replace(/^(vinyl|paint|painted)-|-(paint|finish|wrap|decal|sticker|pattern|print)$/g, '');
  for (const w of [word, short]) for (const x of [w, `${w}s`, w.replace(/s$/, ''), ALSO[w]]) if (LOOKS[x]) return LOOKS[x];
  return null;
}

export function lookOf(id) {
  const row = guessed(id);
  if (row) return row;
  const near = FAMILIES.find((f) => f.family === id || f.name.toLowerCase() === String(id).toLowerCase());
  // somebody who asks for glitter wants the thing that is said to glitter, not the one that is spelled most like it
  const said = near ? [] : thatSay(id).slice(0, 6), like = didYouMean(id, IDS);
  throw new Error(
    near ? `"${id}" is a family. In it: ${near.ids.join(', ')}.`
      : `There is no "${id}" in the aisle.${said.length ? ` About that there is ${said.map((k) => `${k} (${LOOKS[k].name.toLowerCase()})`).join(', ')}.` : like} dress({ show: "aisle" }) lists everything.`
  );
}
/** Everything in whose name or description one of the words stands */
const thatSay = (words) => {
  const list = String(words).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => w.replace(/s$/, ''));
  return IDS.filter((id) => { const all = `${id} ${LOOKS[id].name} ${LOOKS[id].say} ${LOOKS[id].family}`.toLowerCase(); return list.some((w) => all.includes(w)); });
};

export function sized(row, asked, scale = 1) {
  const [least, usual, most] = row.size, size = asked ?? Math.max(least, Math.min(most, usual * scale)), k = size / usual,
    grow = k ** row.grow, mild = k ** Math.max(1, row.grow - 1);
  return {
    size, kg: (row.grams * grow) / 1000, price: Math.max(1, row.dollars * (k > 1 ? mild : 0.5 + k / 2)),
    watts: row.watts * (row.lies === 'path' ? k : k ** 1.3), foot: [size * (row.foot?.[0] ?? 0.6), size * (row.foot?.[1] ?? 0.45)],
    wide: (row.wide ?? 10) * (row.lies === 'path' ? Math.max(0.6, Math.min(scale, 3)) : 1)
  };
}

// ---------------------------------------------------------------------------------------------------------------

const money = (x) => `$${x < 10 ? round(x, 1) : round(x)}`;
const line =
  (row) => `${row.id}: ${row.name.toLowerCase()}, ${row.say}. ${row.lies === 'finish' ? '' : `${row.size[1]} mm ${row.of ?? 'long'} (${row.size[0]} to ${row.size[2]}), ${row.grams} g, `}${money(row.dollars)}${row.watts ? `, ${row.watts} W` : ''}`;

export function aisle(words) {
  const asked = String(words ?? '').trim().toLowerCase();
  if (!asked || /^(all|aisle|everything|list)$/.test(asked))
    return `${IDS.length} things to dress a robot with.\n${FAMILIES.map((f) => `${f.name} (${f.say}): ${f.ids.join(', ')}`).join('\n')}\nMore about one or a family: show: "eyes" or show: "googly-eyes".`;
  const family = FAMILIES.find((f) => f.family === asked || f.name.toLowerCase().split(/[ ,]+/).includes(asked));
  if (family)
    return `${family.name}, ${family.say}. Sizes are the usual ones.\n${family.ids.map((id) => line(LOOKS[id])).join('\n')}`;
  if (LOOKS[asked.replace(/\s+/g, '-')]) return about(LOOKS[asked.replace(/\s+/g, '-')]);
  const hits = thatSay(asked);
  if (hits.length)
    return `${hits.length} things about "${words}":\n${hits.slice(0, 24).map((id) => line(LOOKS[id])).join('\n')}${hits.length > 24 ? `\nand ${listed(hits.slice(24), 20)}` : ''}`;
  throw new Error(`Nothing in the aisle is about "${words}".${didYouMean(asked, IDS)} Families: ${FAMILIES.map((f) => f.family).join(', ')}.`);
}

const FIXED = {
  tape: 'foam tape', glue: 'hot glue', screws: 'small screws', ties: 'cable ties', clip: 'spring clips', vinyl: 'its own back',
  paint: 'paint', chalk: 'chalk'
};
const upTo = (row, k) => { const r = rangeOf(row, k); return r && r[1] < 1000 ? ` (${round(r[0], 2)} to ${round(r[1], 2)})` : ''; };
function about(row) {
  const takes = Object.entries(row.takes).map(
    ([k, v]) => `${k}: ${Array.isArray(v) ? (v.length > 8 ? `${v.slice(0, 6).join(' | ')} | …` : v.join(' | ')) : typeof v === 'string' ? `"${v}"` : JSON.stringify(v)}${upTo(row, k)}`
  );
  return [line(row), `Lies ${{ flat: 'on a flat foot', bend: 'along the surface', point: 'on a small foot', path: 'along a line (along: "the front edge", "the rim", …)', print: 'on the surface like paint, also round a drum', finish: 'over all of an item' }[row.lies]}, held by ${FIXED[row.fix]}.`,
    takes.length ? `Takes, and what it is when you say nothing: ${takes.join(', ')}.` : '', row.colours.length ? `Colours: ${row.colours.join(', ')}.` : '',
      row.shows.length ? `A program can say show('its id', ${row.shows.map((s) => `'${s}'`).join(' | ')}).` : '',
    row.takes.face ? `Typefaces: ${Object.entries(FACES_SAID).map(([k, v]) => `${k} (${v})`).join(', ')}.`
      : ''].filter(Boolean).join('\n');
}
