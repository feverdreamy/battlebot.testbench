/*
 * Whole robots and sets of parts, and taking things apart.
 *
 *   KITS                                  id → { id, name, say, kind: 'robot' | 'set', make, holds, … }
 *   kitDesign(id)                         the design of a whole robot or a set, plain JSON, a fresh copy
 *   kitInto(design, { kit, at, rot, on, as, to })   → { change, names, say }    a set put into a design as real parts, for edit()
 *   wholeOf(id)                           a whole robot as core/donors.js knows machines: { id, name, parts, back, single, whole, made }
 *   take(design, { whole, keep, … })      → { change, receipt, bill }           one step for everything that can be taken apart:
 *                                         a machine from the yard, a whole robot, a set, a bought part (its row), a thing in the design (its id)
 *   putBack(design, { whole, ids })       → { change, say }                     parts of a whole robot back where they were, with leads and screws
 *   gaps(design, donor)                   what is missing of a whole robot, and what each missing part leaves hanging
 *   kitSheet(id | 'all')                  the words an agent reads
 *   storeWith(shop, fitsFor)              the store as text with all of this in it, found by id and by search
 *
 * There is nothing in a whole robot that is not a row of the store or a drawing with code. Bought whole it costs less than its parts one by one
 * (WHOLE), and what one does not keep is sold: a working part second hand, a piece with a drawing for what the scales say. A set costs what
 * its parts cost.
 */
import { COMPONENTS, MATERIALS } from './catalog.js';
import { DONORS, donorSheet, scrapOf, takeDonor } from './donors.js';
import { humanoid } from './kits/humanoid.js';
import { quadruped } from './kits/quadruped.js';
import { hand, knuckles } from './kits/hand.js';
import { blade, foot, gripper, gyro, hammer, pack, saw, shield } from './kits/tools.js';
import { placed, spotOn } from './kits/draft.js';
import { MADE } from './kits/measured.js';
import { insidesOf, openThing } from './insides.js';

export const WHOLE = 0.8;                       // of what its parts cost one by one
export const SECOND_HAND = 0.4;                 // of its price for a working part out of a whole robot; a piece with a drawing goes by weight

// also: other words for it, for the search. goes: where its origin is and which way it looks, for who puts it on. held: a hand holds it.
const robot = (id, make, name, say, also) => ({ id, kind: 'robot', make, name, say, also });
const set = (id, make, name, say, more = {}) => ({ id, kind: 'set', make, name, say, ...more });
const HAND = (y) => `at is the middle of the face of its wrist, 48 x 34 mm, screwed to the end of a forearm. The fingers hang down (-z) and close towards ${y}, the thumb is at +x. A bar lies along x at [0, ${y === '-y' ? -20 : 20}, -74].`;
const WORN = (y) => `at is the middle of the face of the wrist, the same as for the hand it goes on (hand-5${y === '-y' ? '' : '-right'}), and rot as well; the studs are 138 mm below it at -z. Its feet lie beside the palm and are screwed to the end of the forearm, 78 x 32 mm. With to: "palm_${y === '-y' ? 'l' : 'r'}" or another palm and no at, it goes on that hand.`;
const IN_HAND = 'at is the middle of its grip, a rod of 28 mm along x; what hits is at +x. With to: "palm_r" or another palm and no at, it lies in that hand.';

export const KITS = Object.fromEntries([
  robot('humanoid', humanoid, 'Two-legged robot', 'The proportions of a person, 0.83 m tall: six joint drives in each leg, four in each arm, a hand with steel knuckles on each, a camera in a head that turns. Printed shells on aluminium. It stands and it boxes; it has no other weapon and no armour.', 'humanoid biped mech person walker walking legs arms'),
  robot('quadruped', quadruped, 'Four-legged robot', 'Low and the same at both ends, 0.34 m high: three joint drives in each leg and a turntable with twelve threads on its back. No weapon, no armour.', 'quadruped mech dog spider walker walking legs'),
  set('hand-5', () => hand({ side: 'l' }), 'Hand with thumb and four fingers, left', 'One servo closes the fingers round a bar of up to 30 mm. Signal lead from the computer, no other.', { wires: 'm_grip_l.signal', goes: HAND('-y'), also: 'gripper palm mech arm' }),
  set('hand-5-right', () => hand({ side: 'r' }), 'Hand with thumb and four fingers, right', 'The other hand.', { wires: 'm_grip_r.signal', goes: HAND('+y'), also: 'gripper palm mech arm' }),
  set('knuckles-5', () => knuckles({ side: 'l' }), 'Boxing knuckles, left', 'A steel stirrup with four studs round the closed fingers of the hand from here, and a pad on its back. The blow goes past the fingers into the forearm. 0.66 kg at the end of an arm.', { worn: true, goes: WORN('-y'), also: 'boxing glove gloves fist fists knuckle duster weapon punch mech hand' }),
  set('knuckles-5-right', () => knuckles({ side: 'r' }), 'Boxing knuckles, right', 'For the other hand.', { worn: true, goes: WORN('+y'), also: 'boxing glove gloves fist fists knuckle duster weapon punch mech hand' }),
  set('gripper-60', gripper, 'Gripper, opens 60 mm', 'A fixed jaw and one that a servo moves. Holds with 60 N at its tip.', { wires: 'm_jaw.signal', goes: 'at is on its back plate, 72 x 72 mm, which is screwed to something; the jaws reach 168 mm towards +x.', also: 'claw jaw grabber clamp hand' }),
  set('foot-sprung', foot, 'Sprung foot', 'Rubber sole on a plate that rocks 28 degrees on a shaft; two twisted springs bring it back. No motor and no lead.', { goes: 'at is the axis of the ankle. The plate above it, 60 x 72 mm with its top at z +38, is screwed under a shin; the sole is at z -60, the toes at +x.', also: 'ankle leg mech sole' }),
  set('gyro-90', gyro, 'Flywheel in a cradle', 'A steel ring of 0.7 kg at up to 13,000 rpm, tilted by a joint drive. Tilting it pushes what it is screwed to about the third axis: momentum times tilting speed. It needs current all the time, and it is gone when it is hit.', { goes: 'at is the middle of the face it stands on, 92 x 176 mm; it stands 110 mm up to +z.', also: 'balance stabilizer reaction gyroscope mech', wires: 'gyroesc.in, gyroesc.signal, m_tilt.power, m_tilt.signal' }),
  set('pack-back', pack, 'Pack for a back, 12s 5 Ah', 'The battery in a printed cover on a plate of its own, with the red link in reach.', { wires: 'backlink.out', goes: 'at is the middle of the face it is screwed on with, 122 x 226 mm; it stands out towards -x.', also: 'battery backpack mech' }),
  set('hammer-hand', hammer, 'Hammer with a grip', 'Steel head on a grip of 28 mm: a flat face at +z, a beak at -z, a point in front.', { held: true, goes: IN_HAND, also: 'weapon mace club mech' }),
  set('blade-hand', blade, 'Blade with a grip', 'Tool steel, 320 mm past the guard.', { held: true, goes: IN_HAND, also: 'weapon sword knife mech' }),
  set('shield-hand', shield, 'Shield with a grip', 'UHMW plate, 300 x 380 x 14 mm.', { held: true, goes: `${IN_HAND} The plate stands at +y, outside of the forearm.`, also: 'armour buckler mech' }),
  set('saw-hand', saw, 'Saw with a grip', 'A toothed disc of 124 mm on a motor with its own controller.', { held: true, goes: IN_HAND, wires: 'sawesc.in, sawesc.signal', also: 'weapon disc blade mech' }),
].map((k) => [k.id, k]));

const copy = (x) => JSON.parse(JSON.stringify(x));
const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const cache = new Map();
const lasting = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const drawing = (id) => lasting(`design ${id}`, () => KITS[id].make());

export function kitDesign(id) {
  if (!Object.hasOwn(KITS, id ?? '')) throw new Error(`There is no whole robot or set "${id}". There are ${list(Object.keys(KITS))}.`);
  return copy(drawing(id));
}

// ---------------------------------------------------------------- a whole robot, as the yard knows machines

const HOLDS = new Set(['bolts', 'screws']);
/** Minutes for the hands: a screw a quarter of a minute, a lead half a minute, glue and straps as long as they take. */
function minutesFor(item, design) {
  const fixes = [item.fix ?? { type: 'bolts', n: 4 }].flat();
  const leads = design.wires.filter((w) => [w.from, w.to].some((e) => e.split('.')[0] === item.id)).length;
  return Math.max(1, Math.round(fixes.reduce((s, f) => s + (HOLDS.has(f.type) ? 0.25 * (f.n ?? 4) : { strap: 1, press: 3, glue: 4, weld: 15 }[f.type] ?? 1), 0) + 0.5 * leads));
}

const soldFor = (row) => (row.kind === 'made' ? scrapOf(row) : SECOND_HAND * row.price);

/** Mass and price of everything in it: rows from the store, drawings from core/kits/measured.js, which test/mechparts.mjs checks. */
function rowsOf(id) {
  const design = drawing(id), made = {};
  for (const [part, spec] of Object.entries(design.parts)) {
    const [mass, price] = MADE[id]?.[part] ?? [0, 0];
    made[part] = { id: part, name: part, kind: 'made', mass, price, material: spec.material };
  }
  return (use) => made[use] ?? COMPONENTS[use];
}

export function wholeOf(id) {
  if (!Object.hasOwn(KITS, id ?? '')) return null;
  return lasting(`whole ${id}`, () => {
    const design = drawing(id), row = rowsOf(id), k = KITS[id];
    // What is fixed to a part has to come off before it.
    const parts = design.items.map((item) => ({
      id: item.id, use: item.use, cut: item.cut, mass: row(item.use).mass * (item.cut ? item.cut / Math.max(...row(item.use).size) : 1), at: item.at, rot: item.rot ?? [0, 0, 0], link: item.link ?? 'frame', minutes: minutesFor(item, design), tools: toolsFor(item),
      first: design.items.filter((i) => [i.fix].flat().some((f) => f?.to?.includes(item.id)) && ![item.fix].flat().some((f) => f?.to?.includes(i.id))).map((i) => i.id),
    }));
    const rows = parts.map((p) => row(p.use)), single = Math.round(rows.reduce((s, r) => s + r.price, 0)), back = Math.round(rows.reduce((s, r) => s + soldFor(r), 0));
    return { id, name: k.name, say: k.say, kit: true, mass: Number(parts.reduce((s, p) => s + p.mass, 0).toFixed(3)), parts, scrap: [], joins: [], back, single, whole: k.kind === 'robot' ? Math.round(WHOLE * single) : single, row };
  });
}
const toolsFor = (item) => [...new Set([item.fix ?? { type: 'bolts' }].flat().map((f) => ({ bolts: 'hex key', strap: 'hands', glue: 'heat gun', press: 'press', weld: 'grinder', clamp: 'hex key' }[f.type] ?? 'hands')))];

/** Everything that is taken apart in the same way: machines of the yard and whole robots. core/robot.js and core/edit.js ask this. */
export const machineNamed = (id) => (Object.hasOwn(DONORS, id ?? '') ? DONORS[id] : KITS[id]?.kind === 'robot' ? wholeOf(id) : null);
export const MACHINES = () => [...Object.keys(DONORS), ...Object.values(KITS).filter((k) => k.kind === 'robot').map((k) => k.id)];
export const rowOf = (machine, use) => machine.row?.(use) ?? COMPONENTS[use];
/** $ for a part of it that is not kept. */
export const backFor = (machine, use) => (machine.kit ? soldFor(rowOf(machine, use)) : scrapOf(COMPONENTS[use]));

// ---------------------------------------------------------------- into a design

function freeName(taken, wish) {
  if (!taken.has(wish)) return wish;
  let n = 2; while (taken.has(`${wish}${n}`)) n++;
  return `${wish}${n}`;
}

/** Names of a kit that are taken in this design get a word in front: `as`, or the name of the set. */
function wordInFront(design, kit, as) {
  if (as) return `${as}_`;
  const taken = new Set([...(design.items ?? []).map((i) => i.id), ...Object.keys(design.links ?? {}), ...(design.wires ?? []).map((w) => w.id), ...Object.keys(design.drives ?? {})]);
  const wanted = [...kit.items.map((i) => i.id), ...Object.keys(kit.links), ...kit.wires.map((w) => w.id), ...Object.keys(kit.drives)];
  const parts = Object.entries(kit.parts).some(([id, p]) => design.parts?.[id] && JSON.stringify(design.parts[id].code) !== JSON.stringify(p.code));
  if (!parts && !wanted.some((id) => taken.has(id))) return '';
  const base = kit.word ?? 'b';
  for (let n = 1; ; n++) { const word = n > 1 ? `${base}${n}_` : `${base}_`; if (!wanted.some((id) => taken.has(word + id)) && !Object.keys(kit.parts).some((id) => design.parts?.[word + id])) return word; }
}

/** A set, or a whole robot, put into a design: its parts, bolts, links, drives and leads as if they had been written there. */
export function kitInto(design, { kit, at, rot, on, as = '', to } = {}) {
  const own = kitDesign(kit), { held, worn } = KITS[kit], hand = (held || worn) && at === undefined ? inHand(design, to, worn) : null, given = Boolean(at);
  at ??= hand?.at ?? [0, 0, 0]; rot ??= hand?.rot ?? [0, 0, 0]; on ??= hand?.on ?? 'frame';
  if (on !== 'frame' && !design.links?.[on]) throw new Error(`There is no link "${on}" to put the ${kit} on. Links: ${list(['frame', ...Object.keys(design.links ?? {})])}.`);
  const word = wordInFront(design, { ...own, word: kit.split('-')[0] }, as);
  const { names, ...made } = placed(own, { as: word, at, rot, on });
  const paint = Object.fromEntries(Object.entries(own.paint ?? {}).filter(([k]) => !design.paint?.[k]));
  const change = { ...made, ...(Object.keys(paint).length ? { paint } : {}) };
  if (KITS[kit].kind === 'robot') change.donors = { [kit]: { kept: made.items.map((i) => i.id), ...(word ? { as: word } : {}) } };
  // A closed hand in steel knuckles holds nothing: they come off for what is put into it
  if (hand?.off.length) change.remove = hand.off;
  if (own.touches?.length) change.touches = [...design.touches ?? [], ...own.touches.map((pair) => pair.map((l) => (l === 'frame' ? on : names[l])))];
  for (const key of ['parts', 'links', 'items', 'drives', 'wires', 'pins', 'touches']) if (!Object.keys(change[key] ?? {}).length) delete change[key];
  // What the balance is told: limbs of a whole robot, flywheels it may use. A battle bot has nobody who would read it
  const mech = own.mech && JSON.parse(JSON.stringify(own.mech), (key, v) => (['link', 'tilt', 'wheel'].includes(key) ? names[v] ?? v : v));
  if (mech?.rise) mech.rise = poses(mech.rise, (l) => names[l] ?? l);
  if (mech && KITS[kit].kind === 'robot' && !design.mech) change.mech = mech;
  else if (mech?.gyros && design.mech) change.mech = { gyros: [...design.mech.gyros ?? [], ...mech.gyros] };
  return { change, names, bears: worn && hand ? hand.bears : null, say: [word && `Their names begin with ${word}.`, hand && (worn ? `It is on the hand at ${to}.` : `It lies in the hand at ${to}, its grip at ${JSON.stringify(at)}.`), hand?.off.length && `The knuckles this hand wore have come off: ${list(hand.off)}.`, !given && !hand && KITS[kit].goes && `Without at it lies at [0, 0, 0]. ${KITS[kit].goes}`, KITS[kit].wires && `To wire: ${KITS[kit].wires.split(', ').map((e) => word + e).join(', ')}.`].filter(Boolean).join(' ') };
}

/** Where a grip lies in a hand of the store: the palm is known by its drawing, whatever it is called and however it hangs. */
function inHand(design, to, worn = false) {
  const palm = design.items?.find((i) => i.id === [to].flat()[0]);
  if (!palm || design.parts?.[palm.use]?.code !== drawing('hand-5').parts.palm.code) return null;
  const own = drawing('knuckles-5').parts, off = design.items.filter((i) => i.link === palm.link && Object.values(own).some((p) => p.code === design.parts?.[i.use]?.code) && Math.hypot(...[0, 1, 2].map((a) => (i.at?.[a] ?? 0) - (palm.at?.[a] ?? 0))) < 5).map((i) => i.id);
  return { ...spotOn(palm, worn ? [0, 0, 0] : [0, -20, -74], worn), on: palm.link ?? 'frame', off, bears: [palm.fix].flat().flatMap((f) => f?.to ?? []) };
}

// ---------------------------------------------------------------- taking apart

/**
 * One step for everything made of more than one part. whole (or donor, the word of the yard): a machine of the yard, a whole robot or set from here, a row of the store, or the
 * id of something in the design. keep: ids of its parts, or rows ('joint-9': all of that row), or 'all'. Without keep: everything.
 * yard: false in the shop, where no vehicles stand.
 */
export function take(design, { whole, donor = whole, keep, yard = true, ...more } = {}) {
  const name = String(donor ?? '');
  if (Object.hasOwn(DONORS, name) && !yard) throw new Error(`The ${DONORS[name].name.toLowerCase()} stands in the yard, and today you build in the shop. Here there are ${list(Object.keys(KITS))}.`);
  if (Object.hasOwn(DONORS, name)) return takeDonor(design, { donor: name, keep });
  if (Object.hasOwn(KITS, name)) return takeWhole(design, { donor: name, keep, ...more });
  if (design?.items?.some((i) => i.id === name) || COMPONENTS[name]) return openThing(design, { thing: name, keep, ...more });
  if (whole === undefined && yard) return takeDonor(design, { donor: name, keep });           // asked in the word of the yard: the yard says which machines it has
  throw new Error(`There is nothing called "${name}" to take apart. Whole robots and sets: ${list(Object.keys(KITS))}${yard ? `. Machines of the yard: ${list(Object.keys(DONORS))}` : ''}. Or the id of a bought part in your design.`);
}

function takeWhole(design, { donor, keep, at, rot, on, as, to }) {
  const whole = wholeOf(donor), own = drawing(donor), { row } = whole;
  const all = keep === undefined || keep === 'all', words = all ? whole.parts.map((p) => p.id) : [keep].flat().map(String);
  const unknown = words.filter((w) => !whole.parts.some((p) => p.id === w || p.use === w));
  if (unknown.length) throw new Error(`The ${donor} has no ${list(unknown.map((w) => `"${w}"`))}. In it are ${list(whole.parts.map((p) => p.id))}.`);
  const kept = whole.parts.filter((p) => words.includes(p.id) || words.includes(p.use)), gone = whole.parts.filter((p) => !kept.includes(p));
  if (!kept.length) throw new Error('Name at least one part to keep.');
  const { change, names, say, bears } = kitInto(design, { kit: donor, at, rot, on, as, to });
  const stay = new Set(kept.map((p) => names[p.id]));
  if (gone.length) loosen(change, stay, own, names);
  to &&= [...new Set([to, bears ?? []].flat())];                                          // what is worn on a hand is screwed to the arm behind it as well
  const held = !to ? [] : screwTo(change, [to].flat(), on ?? change.items[0].link ?? 'frame');
  const single = Math.round(kept.reduce((s, p) => s + row(p.use).price, 0)), back = Math.round(gone.reduce((s, p) => s + soldFor(row(p.use)), 0)), net = whole.whole - back;
  const minutes = gone.length ? [...kept, ...gone].reduce((s, p) => s + p.minutes, 0) : 0, kg = gone.reduce((s, p) => s + row(p.use).mass, 0);
  const bill = { donor, whole: whole.whole, back, net, single, pay: Math.min(net, single), minutes, kept: kept.map((p) => p.id), sold: gone.map((p) => p.id) };
  const pay = KITS[donor].kind === 'set' ? `${whole.name}: ${kept.length} parts, $${single}.`
    : `${whole.name}: $${whole.whole} whole${gone.length ? `, ${kg.toFixed(1)} kg sold for $${back}: $${net}` : ''} for ${kept.length} parts. One by one they are $${single}${net > single ? ', which is less, so that is what you pay' : ''}.`;
  const receipt = [pay, gone.length && (KITS[donor].kind === 'set' ? `Left out: ${short(gone.map((p) => p.id))}.` : `Sold: ${short(gone.map((p) => p.id))}. ${minutes} minutes for the hands.`), say,
    held.length && `Screwed to ${list([to].flat())}: ${short(held)}. That holds where they lie against it.`,
    gone.length ? `They stand as they stood in it.${held.length ? '' : ' What was screwed to a sold part has no hold now: the inspection names it. "to" names the part of yours that takes it.'}` : 'It stands as it came, ready to be changed. Every part of it is yours to take off, cut, drill, weld and swap.'].filter(Boolean).join('\n');
  return { change, receipt, bill };
}
const short = (ids) => (ids.length > 14 ? `${ids.slice(0, 12).join(', ')} and ${ids.length - 12} more` : list(ids));

/** What has lost its hold goes to a part of the design, by the bolts, glue or strap it had. When everything holds on to something, as in a ring of plates, the first piece does as well. */
function screwTo(change, to, on) {
  const still = change.items.filter((i) => (i.link ?? 'frame') === on), loose = still.filter((i) => ![i.fix].flat().some((f) => f?.to?.length));
  for (const i of loose) i.fix = { type: 'bolts', n: 4, ...[i.fix].flat()[0], to };
  if (!loose.length && still.length) loose.push(Object.assign(still[0], { fix:  [...[still[0].fix].flat(), { type: 'bolts', n: 4, to }] }));
  return loose.map((i) => i.id);
}

/** Keeps of a change what still has something to hold on to: leads with both ends, drives with their motor, links with their drive. */
function loosen(change, stay, own, names) {
  change.items = change.items.filter((i) => stay.has(i.id));
  const links = change.links ?? {}, drives = change.drives ?? {};
  for (const [id, d] of Object.entries(drives)) if (![d.from, d.hub, d.driver, d.driven].flat().filter(Boolean).every((x) => stay.has(x))) delete drives[id];
  const moved = (id) => { const l = links[id]; return !l || (Object.values(drives).some((d) => d.to === id) || !Object.values(own.drives).some((d) => names[d.to] === id)) && moved(l.on); };
  const lives = new Set(Object.keys(links).filter((id) => moved(id) && change.items.some((i) => i.link === id || (links[i.link] && above(links, i.link).includes(id)))));
  for (const id of Object.keys(links)) if (!lives.has(id)) delete links[id];
  for (const item of change.items) {
    if (item.link && !lives.has(item.link) && change.links !== undefined && names && Object.values(names).includes(item.link)) delete item.link;
    for (const fix of [item.fix].flat()) if (fix?.to) { fix.to = fix.to.filter((x) => stay.has(x) || !Object.values(names).includes(x)); if (!fix.to.length) delete fix.to; }
  }
  for (const [id, d] of Object.entries(drives)) if (d.to && !lives.has(d.to) && names && Object.values(names).includes(d.to)) delete drives[id];
  if (change.wires) change.wires = change.wires.filter((w) => [w.from, w.to].every((e) => stay.has(e.split('.')[0])));
  const used = new Set(change.items.map((i) => i.use));
  for (const id of Object.keys(change.parts ?? {})) if (!used.has(id)) delete change.parts[id];
  if (change.mech) {
    // spare parts for a battle bot bring no mech along; a leg that is still a leg keeps its name
    const left = limbsLeft(change.mech, (l) => !Object.values(names).includes(l) || lives.has(l));
    if (limbLinks(left).length) change.mech = left; else delete change.mech;
  }
  if (change.touches) change.touches = change.touches.filter((pair) => pair.every((l) => l === 'frame' || !Object.values(names).includes(l) || lives.has(l)));
  for (const record of Object.values(change.donors ?? {})) record.kept = change.items.map((i) => i.id);
}
const above = (links, id) => { const out = []; for (let l = links[id]?.on; l && links[l]; l = links[l].on) out.push(l); return out; };

// ---------------------------------------------------------------- the names a pilot has for the limbs

/** Every link that `mech` of a design names, with where it stands there: [['feet.footL', 'foot_l'], ['gyros.0.wheel', 'wheel']]. A foot or a hand may be the bare id of its link. */
export function limbLinks(mech) {
  const out = [];
  for (const group of ['hands', 'feet']) for (const [name, limb] of Object.entries(mech?.[group] ?? {})) out.push([`${group}.${name}`, typeof limb === 'string' ? limb : limb?.link]);
  for (const [k, gyro] of [mech?.gyros ?? []].flat().entries()) for (const what of ['tilt', 'wheel']) out.push([`gyros.${k}.${what}`, gyro?.[what]]);
  return out.filter(([, link]) => link !== undefined);
}

/** The same names without those whose link is gone. */
export function limbsLeft(mech, there) {
  const lost = new Set(limbLinks(mech).filter(([, link]) => !there(link)).map(([where]) => where.split('.').slice(0, 2).join('.')));
  const out = { ...mech };
  for (const group of ['hands', 'feet']) if (mech[group]) out[group] = Object.fromEntries(Object.entries(mech[group]).filter(([name]) => !lost.has(`${group}.${name}`)));
  if (mech.gyros) out.gyros = [mech.gyros].flat().filter((_, k) => !lost.has(`gyros.${k}`));
  if (mech.rise) out.rise = poses(mech.rise, (l) => (there(l) ? l : null));
  return out;
}

/** The poses by which it gets up, { back: [[seconds, { link: rad }], …], … }, every link under the name that `named` gives it; null leaves it out. */
function poses(rise, named) {
  const pose = (p) => Object.fromEntries(Object.entries(p ?? {}).map(([l, q]) => [named(l), q]).filter(([l]) => l && l !== 'null'));
  return Object.fromEntries(Object.entries(rise).map(([way, keys]) => [way, keys.map(([s, p]) => [s, pose(p)])]));
}

// ---------------------------------------------------------------- what is missing, and putting it back

/** For every part of a whole robot that is not in the design any more: what hung on it. [{ id, use, name, leaves: [ids], stops: [links], leads: [ids], say }] */
export function gaps(design, donor) {
  const own = drawing(donor), have = new Set((design.items ?? []).map((i) => i.id));
  return own.items.filter((i) => !have.has(i.id)).map((gone) => {
    const leaves = own.items.filter((i) => have.has(i.id) && [i.fix].flat().some((f) => f?.to?.includes(gone.id))).map((i) => i.id);
    const stops = Object.values(own.drives).filter((d) => [d.from, d.hub].includes(gone.id)).map((d) => d.to);
    const leads = own.wires.filter((w) => [w.from, w.to].some((e) => e.split('.')[0] === gone.id)).map((w) => w.id);
    const alone = own.items.filter((i) => (i.link ?? 'frame') === (gone.link ?? 'frame') && i.id !== gone.id && have.has(i.id) && !leaves.includes(i.id)).length === 0 && gone.link;
    const name = COMPONENTS[gone.use]?.name ?? gone.use;
    const says = [leaves.length && `${list(leaves)} ${leaves.length > 1 ? 'have' : 'has'} nothing to hold on to`, stops.length && `nothing moves ${list(stops)}`,
      leads.length && `${leads.length === 1 ? 'its lead is' : 'its leads are'} out (${leads.join(', ')})`, alone && !stops.length && `${gone.link} has nothing left that its joint could move`].filter(Boolean);
    return { id: gone.id, use: gone.use, name, leaves, stops, leads, say: `${gone.id} (${name}) is off${says.length ? `: ${says.join('; ')}` : ', and nothing else misses it'}.` };
  });
}

/** Parts of a whole robot back in their places, screwed to what they were screwed to, with their leads and drives. */
export function putBack(design, { whole, donor = whole, ids } = {}) {
  const own = kitDesign(donor), have = new Set((design.items ?? []).map((i) => i.id));
  const wanted = (ids === undefined || ids === 'all' ? own.items.filter((i) => !have.has(i.id)).map((i) => i.id) : [ids].flat());
  const unknown = wanted.filter((id) => !own.items.some((i) => i.id === id));
  if (unknown.length) throw new Error(`The ${donor} has no ${list(unknown)}.`);
  const back = new Set(wanted), there = (id) => have.has(id) || back.has(id), item = (e) => e.split('.')[0];
  const drives = Object.fromEntries(Object.entries(own.drives).filter(([id, d]) => !design.drives?.[id] && there(d.from)));
  // The joints they need, each with all it hangs on; what lay on the frame for want of a joint goes back on it
  const links = {}, need = (id) => { for (let l = id; own.links[l] && !design.links?.[l] && !links[l]; l = own.links[l].on) links[l] = own.links[l]; };
  for (const i of own.items) if (back.has(i.id)) need(i.link);
  for (const d of Object.values(drives)) need(d.to);
  const items = own.items.map((i) => {
    if (back.has(i.id)) return i;
    if (!have.has(i.id)) return null;
    const change = { ...([i.fix].flat().some((f) => f?.to?.some((x) => back.has(x))) ? { fix: i.fix } : {}), ...(links[i.link] ? { link: i.link } : {}) };
    return Object.keys(change).length ? { id: i.id, ...change } : null;
  }).filter(Boolean);
  const parts = Object.fromEntries(own.items.filter((i) => back.has(i.id) && own.parts[i.use] && !design.parts?.[i.use]).map((i) => [i.use, own.parts[i.use]]));
  const wires = own.wires.filter((w) => [w.from, w.to].some((e) => back.has(item(e))) && [w.from, w.to].every((e) => there(item(e))));
  const named = own.mech && Object.keys(links).length ? limbsLeft(own.mech, (l) => links[l] || design.links?.[l]) : null;
  const mech = named && Object.fromEntries(['hands', 'feet'].filter((g) => named[g]).map((g) => [g, { ...design.mech?.[g], ...named[g] }]));
  // a leg that comes back takes its place in the poses again; poses that the owner has changed stay as he made them
  if (named?.rise) mech.rise = { ...named.rise, ...Object.fromEntries(Object.entries(design.mech?.rise ?? {}).map(([way, keys]) => [way, keys.map(([s, p], k) => [s, { ...(named.rise[way]?.length === keys.length ? named.rise[way][k][1] : {}), ...p }])])) };
  const change = { ...(mech ? { mech } : {}), ...(Object.keys(parts).length ? { parts } : {}), ...(Object.keys(links).length ? { links } : {}), items, ...(Object.keys(drives).length ? { drives } : {}), ...(wires.length ? { wires } : {}) };
  return { change, say: wanted.length ? `${list(wanted)} back in place.` : 'Nothing is missing.' };
}

// ---------------------------------------------------------------- words

const kilos = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(1)} kg`);

/** Whole robots and sets that a search means: every word is in the name or in what else one calls it. */
export function kitsFor(text) {
  const words = String(text).toLowerCase().split(/[\s,]+/).map((w) => w.replace(/[^a-z0-9]/g, '').replace(/(?<=[a-z]{3})s$/, '')).filter((w) => w && !/^(a|an|the|of|for|with|and|my)$/.test(w));
  const found = words.length ? Object.values(KITS).filter((k) => words.every((w) => `${k.id} ${k.name} ${k.also} robot`.toLowerCase().includes(w))) : [];
  return found.length ? `WHOLE ROBOTS AND SETS, take {"whole": id}\n${found.map(kitLine).join('\n')}` : '';
}

/**
 * The store with these in it: { whole: 'all' | id }, and found by id and by search like everything else. store: shop() of core/catalog.js.
 * donor is the word of the yard for whole; in the yard also { fits: 'eng-petrol-1200.bell' }.
 */
export const storeWith = (store, fitsFor) => (query = {}) => {
  const id = String(query.id ?? '').trim(), yard = query.limits?.arena?.place === 'yard', whole = query.whole ?? query.donor ?? (Object.hasOwn(KITS, id) ? id : undefined);
  if (whole === 'all') return yard ? `${donorSheet('all')}\n\n${kitSheet('all')}` : kitSheet('all');
  if (whole && !yard && Object.hasOwn(DONORS, whole)) throw new Error(`The ${whole} stands in the hall of the yard, and this match is in the workshop. {"whole": "all"} lists what there is here.`);
  if (whole) return apartSheet(whole);
  if (yard && query.fits) return fitsFor(query.fits, { suits: query.limits.mass ?? undefined });
  const found = query.search ? kitsFor(query.search) : '', shelves = store(query), made = CUT.test(query.search ?? '') ? `${HERE}\n\n` : '';
  return made + (!found ? shelves : /^Nothing here matches/.test(shelves) ? found : `${found}\n\n${shelves}`);
};

const CUT = /\b(plates?|sheets?|armou?r|tubes?|frames?|beams?|shells?)\b/i, HERE = 'Plates, armour, tubes, frames and shells are made, not bought: fabricate cuts, bends, mills and prints them out of what catalogue {"section": "materials"} lists.';
const kitLine = (k) => { const w = wholeOf(k.id); return `  ${k.id.padEnd(13)} ${k.name}, ${kilos(w.mass)}, ${w.parts.length} parts, $${w.whole}. ${k.say}`; };

export function kitList(kind) {
  return Object.values(KITS).filter((k) => !kind || k.kind === kind).map(kitLine).join('\n');
}

const HOW = 'take {whole: id} puts it into your design as it is, with every bolt and lead. take {whole: id, keep: [ids or rows]} keeps those and sells the rest. at, rot and on place it: millimetres, degrees, a link of yours. Bought parts open in the same way: {whole: "joint-25"}.';

export function kitSheet(id) {
  if (!id || id === 'all') return `WHOLE ROBOTS, cheaper than their parts one by one\n${kitList('robot')}\n\nSETS, at the price of their parts\n${kitList('set')}\n\n${HOW}`;
  const w = wholeOf(id);
  if (!w) throw new Error(`There is no whole robot or set "${id}". There are ${list(Object.keys(KITS))}.`);
  const own = drawing(id), rows = [...new Set(w.parts.map((p) => p.use))];
  const line = (use) => {
    const row = w.row(use), of = w.parts.filter((p) => p.use === use), made = row.kind === 'made';
    return `  ${of.map((p) => p.id).join(', ')}: ${of.length > 1 ? `${of.length} x ` : ''}${made ? `made from ${row.material}` : use}${of[0].cut ? `, cut to ${of[0].cut} mm` : ''}, ${kilos(of[0].mass)}, $${row.price}. ${of[0].minutes} min${of[0].first.length ? `, after ${of[0].first.join(', ')}` : ''}`;
  };
  const bought = rows.filter((u) => w.row(u).kind !== 'made'), made = rows.filter((u) => w.row(u).kind === 'made');
  return [`${w.name}, ${kilos(w.mass)}. ${KITS[id].kind === 'set' ? `$${w.single}, what its parts cost.` : `$${w.whole} whole, $${w.single} in single parts, $${w.back} back if all of it is sold.`} ${w.say}`,
    bought.length && `Bought parts\n${bought.map(line).join('\n')}`, made.length && `Pieces with a drawing: read and change them like your own\n${made.map(line).join('\n')}`,
    Object.keys(own.links).length && `Joints: ${Object.entries(own.links).map(([l, x]) => `${l}${x.limits ? ` ${x.limits.join(' to ')}` : ''}`).join(', ')}.`, KITS[id].goes && `Where it goes: ${KITS[id].goes}`, KITS[id].wires && `To wire: ${KITS[id].wires}.`, HOW].filter(Boolean).join('\n');
}

/** The sheet of anything that can be taken apart. */
export const apartSheet = (id) => (Object.hasOwn(DONORS, id ?? '') ? donorSheet(id) : Object.hasOwn(KITS, id ?? '') || !id || id === 'all' ? kitSheet(id) : insidesOf(id).sheet);
export { MATERIALS };
