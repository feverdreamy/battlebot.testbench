/*
 * The three donor machines of the yard, and taking them apart.
 *
 *   DONORS                 { id: { id, name, say, colour, length, wheelbase, mass, parts, joins, scrap, whole, single } }
 *     parts                [{ id, use, at, rot, mirror?, out?, first, minutes, tools }]   X front, Y left, Z up, floor at z = 0, middle between the axles.
 *                          at, rot and mirror as in the items of a design; out: mm a ram is drawn out as it stands here. first: ids that have to be off before
 *     scrap                [{ id, use, at, rot }] rows of SCRAP: what is left when everything is off
 *     joins                [['engine.bell', 'box.bell'], …] pairs of faces that are bolted together here
 *     whole, single        $ for the machine as it stands, and for the same parts one by one
 *   takeDonor(design, { donor, keep }) → { change, receipt, bill }    change goes to edit(); receipt is text; bill { whole, back, net, single, minutes, kept, scrapped }
 *   donorSheet(id), donorList()        text for `catalogue {donor}`
 *
 * whole = what the scrap man pays for all of it + 0.6 x its parts (r3/big-parts.md 3.1). What is not kept is weighed and paid back.
 * Places are worked out from the faces of the parts (mounts), so nothing stands beside its bolts because of a wrong number.
 * Until core/catalog.js brings the rows of yard.js itself, this file puts them into COMPONENTS.
 */
import { COMPONENTS, MATERIALS } from './catalog.js';
import { YARD, SCRAP, COLOURS } from './catalog/yard.js';

for (const row of [...YARD, ...SCRAP]) COMPONENTS[row.id] ??= row;
MATERIALS['steel-s355'] ??= { ...MATERIALS['steel-mild'], id: 'steel-s355', name: 'Structural steel S355', yield: 355, uts: 510, modulus: 210000, hardness: 155, cut: 2.4, tough: 120, price: 2.9, minWall: 1.5, bend: 0.7,
  say: 'What cranes and trailers are welded from: half as strong again as mild steel for a few cents more. Tube and plate for a big frame.' };

const { PI, cos, sin, atan2 } = Math;
const round = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n + 0;
const list = (ids) => (ids.length < 2 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}`);

// ---- places ----------------------------------------------------------------------------------------------------

/** Turns a direction by rot as items do: about X, then Y, then Z. */
export function turned(p, [a = 0, b = 0, c = 0] = []) {
  let [x, y, z] = p; const [q, r, s] = [a, b, c].map((d) => (d * PI) / 180);
  [y, z] = [y * cos(q) - z * sin(q), y * sin(q) + z * cos(q)];
  [x, z] = [x * cos(r) + z * sin(r), -x * sin(r) + z * cos(r)];
  [x, y] = [x * cos(s) - y * sin(s), x * sin(s) + y * cos(s)];
  return [x, y, z];
}
const flip = (p, mirror) => (mirror ? p.map((v, i) => ('xyz'[i] === mirror ? -v : v)) : p);
/** A point of a part, in the frame it stands in. */
export const placeOf = (part, p) => flip(turned(p, part.rot).map((v, i) => v + part.at[i]), part.mirror);
export const directionOf = (part, d) => flip(turned(d, part.rot), part.mirror);
export const faceOf = (use, id) => {
  const face = COMPONENTS[use]?.mounts?.find((m) => m.id === id);
  if (!face) throw new Error(`${use} has no face "${id}".`);
  return face;
};
// A ram along (dx, dz), its pins across. up: its hoses look away from the ground
const aim = (dx, dz, up = true) => (up ? [(atan2(dz, dx) * 180) / PI, 0, -90] : [(atan2(dz, -dx) * 180) / PI, 0, 90]);

class Crate {
  constructor(row) { Object.assign(this, row, { parts: [], scrap: [], joins: [] }); }

  find(id) { return [...this.parts, ...this.scrap].find((p) => p.id === id); }

  /** Stands at a place given in numbers. */
  put(id, use, at, rot = [0, 0, 0], more = {}) {
    const part = { id, use, at: at.map((v) => round(v)), rot: rot.map((v) => round(v, 3)), ...more };
    (COMPONENTS[use].scrap ? this.scrap : this.parts).push(part);
    return part;
  }

  /** Stands so that its face lies on the face of another part ('box.bell'); by: moved on from there, mm. */
  mate(id, use, face, onto, rot = [0, 0, 0], more = {}) {
    const [other, there] = onto.split('.'); const target = this.find(other);
    const { by = [0, 0, 0], ...rest } = more;
    const goal = placeOf(target, faceOf(target.use, there).at);
    const own = turned(faceOf(use, face).at, rot);
    this.joins.push([`${id}.${face}`, onto]);
    return this.put(id, use, flip(goal, rest.mirror).map((v, i) => v - own[i] + by[i]), rot, rest);
  }

  /** A ram between two pins given in the frame of the machine. */
  ram(id, use, base, tip, onto, up) {
    const [dx, dz] = [tip[0] - base[0], tip[2] - base[2]]; const { closed } = COMPONENTS[use].spec;
    const out = Math.hypot(dx, dz) - closed; const l = closed + out;
    this.joins.push([`${id}.base`, onto[0]], [`${id}.tip`, onto[1]]);
    // The frame of a ram is the middle between its pins when it is closed
    return this.put(id, use, [base[0] + (dx / l) * (closed / 2), base[1], base[2] + (dz / l) * (closed / 2)], aim(dx, dz, up), { out: round(out) });
  }

  bolt(...pairs) { this.joins.push(...pairs); }
}

// ---- hatchback, three doors ------------------------------------------------------------------------------------------

function hatchback() {
  const c = new Crate({ id: 'hatchback', name: 'Hatchback, three doors, 3.9 m', colour: COLOURS.hatchback, length: 3900, wheelbase: 2480, say: 'Gives an engine with everything it needs to run, a front axle that is driven, and sheet to hide behind.' });
  const [front, rear, hub] = [1280, -1200, 310];
  c.put('shell', 'scrap-hatchback', [0, 0, 0]);
  c.put('engine', 'eng-petrol-1200', [1452, -133, 356]);
  c.mate('clutch', 'clutch-215', 'wheel', 'engine.crank');
  c.mate('box', 'box-hatch', 'bell', 'engine.bell');
  c.mate('half_l', 'shaft-half', 'box', 'box.left');
  c.mate('half_r', 'shaft-half', 'box', 'box.right', [0, 0, 180]);
  for (const [end, x] of [['f', front], ['r', rear]]) for (const [side, w] of [['l', 1], ['r', -1]]) {
    c.put(`hub_${end}${side}`, 'hub-car', [x, w * 659, hub], [0, 0, w > 0 ? 0 : 180]);
    c.mate(`wheel_${end}${side}`, 'wheel-car-15', 'hub', `hub_${end}${side}.wheel`, [0, 0, w > 0 ? 0 : 180]);
  }
  c.bolt(['half_l.hub', 'hub_fl.shaft'], ['half_r.hub', 'hub_fr.shaft']);
  c.mate('strut_l', 'spring-coil-car', 'foot', 'hub_fl.strut', [90, 0, 0], { first: ['wheel_fl'] });
  c.mate('strut_r', 'spring-coil-car', 'foot', 'hub_fr.strut', [90, 0, 180], { first: ['wheel_fr'] });
  c.put('subframe', 'cage-sub', [front, 0, 154]);
  c.bolt(['subframe.ball_l', 'hub_fl.ball'], ['subframe.ball_r', 'hub_fr.ball']);
  c.mate('starter', 'motor-start-12', 'face', 'engine.starter');
  c.mate('exhaust', 'exhaust-pipe', 'flange', 'engine.exhaust');
  c.put('radiator', 'radiator-car', [1828, 0, 470]);
  c.put('battery', 'bat-lead-60', [1514, 498, 546 + 95]);
  c.put('tank', 'tank-fuel-45', [-1560, 0, 262], [0, 0, 90]);
  const at = { door: [276, 780, 838], bonnet: [1376, 0, 800], tailgate: [-1800, 0, 1030], wing: [1250, 770, 640], roof: [-600, 0, 1395] };
  c.put('bonnet', 'body-bonnet', at.bonnet); c.put('tailgate', 'body-tailgate', at.tailgate); c.put('roof', 'body-roof', at.roof);
  c.put('door_l', 'body-door', at.door); c.put('door_r', 'body-door', at.door, [0, 0, 0], { mirror: 'y' });
  c.put('wing_l', 'body-wing', at.wing); c.put('wing_r', 'body-wing', at.wing, [0, 0, 0], { mirror: 'y' });
  return c;
}

// ---- forklift, electric -------------------------------------------------------------------------------------------------

function forklift() {
  const c = new Crate({ id: 'forklift', name: 'Forklift, electric, 2.5 t', colour: COLOURS.forklift, length: 3450, wheelbase: 1570, say: 'Two strong wheel drives, forks that get under a car, and a battery that is a counterweight.' });
  const [front, rear, z] = [640, -930, 265];
  c.put('body', 'scrap-forklift', [0, 0, 0]);
  for (const [side, w] of [['l', 1], ['r', -1]]) {
    const turn = [0, 0, w > 0 ? 0 : 180];
    c.put(`drive_${side}`, 'gm-lift-48', [front, w * 314, z], turn, { first: [`hub_${side}`, 'forks'] });
    c.put(`hub_${side}`, 'hub-60', [front, w * (314 + 126 + 6 + 42), z], turn, { first: [`wheel_f${side}`] });
    c.bolt([`hub_${side}.bore`, `drive_${side}.shaft`]);
    c.mate(`wheel_f${side}`, 'wheel-lift-solid', 'hub', `hub_${side}.wheel`, turn);
    c.put(`wheel_r${side}`, 'wheel-lift-solid', [rear, w * 442, z], turn);
  }
  c.put('battery', 'bat-traction-48', [-222, 0, 142 + 230], [0, 0, 90]);
  c.put('mast', 'mast-lift', [905 + 112, 0, 190 - 66]);
  c.mate('ram', 'ram-lift-mast', 'base', 'mast.ram', [90, 0, 0], { by: [0, 0, 31.5] });
  c.mate('forks', 'forks-pair', 'hooks', 'mast.carriage');
  c.put('guard', 'cab-lift', [-150, 0, 620]);
  c.put('beacon', 'lamp-beacon', [-550, 0, 620 + 1174]);
  c.put('motor', 'motor-lift-dc', [-760, -185, 275]);
  c.put('pump', 'pump-gear-16', [-760, 75 + 59, 275], [0, 0, 180]);
  c.put('valves', 'valve-bank-4', [-545, 190, 160 + 115], [0, 0, -90]);
  c.bolt(['motor.shaft', 'pump.shaft']);
  return c;
}

// ---- small digger ----------------------------------------------------------------------------------------------------------

function digger() {
  const c = new Crate({ id: 'digger-small', name: 'Mini digger, 1.7 t', colour: COLOURS['digger-small'], length: 3210, wheelbase: 1175, say: 'A diesel with its pumps, tracks, and an arm that reaches over an opponent: everything in it runs on oil.' });
  const [half, y, z, top] = [1175.1 / 2, 380, 210, 420]; const deck = top + 56;
  c.put('low', 'scrap-digger-low', [0, 0, 0]);
  c.put('ring', 'ring-slew-480', [0, 0, top], [90, 0, 0], { first: ['slew', 'top'] });          // the upper half goes on trestles, with all that is on it
  c.put('top', 'scrap-digger-top', [0, 0, deck]);
  // The teeth of the sprocket stand in the windows of the track: on the right side it is turned by half a tooth
  c.put('final_l', 'final-digger-1t7', [-half, y - 64, z]);
  c.put('final_r', 'final-digger-1t7', [-half, -y + 64, z], [0, 180 / 23, 180]);
  for (const [side, w] of [['l', 1], ['r', -1]]) {
    c.put(`track_${side}`, 'track-rubber-230', [0, w * y, z]);
    c.bolt([`final_${side}.sprocket`, `track_${side}.sprocket`]);
    [-300, -110, 80, 270].forEach((x, i) => c.put(`roller_${side}${i + 1}`, 'roller-track', [x, w * y, 114], [0, 0, 0], { first: [`track_${side}`] }));
  }
  c.put('slew', 'motor-slew', [0, (58 + 13) * 4, deck + 24 + 114], [-90, 0, -90 / 13]);
  c.put('engine', 'eng-diesel-900', [-470, -50, deck + 174]);
  c.mate('bell', 'scrap-digger-bell', 'bell', 'engine.bell');
  c.mate('pump_1', 'pump-gear-16', 'face', 'bell.pump_1', [0, 0, 180]);
  c.mate('pump_2', 'pump-gear-16', 'face', 'bell.pump_2', [0, 0, 180]);
  c.put('tank', 'tank-oil-40', [45, -340, deck + 24 + 165]);
  c.put('valves', 'valve-bank-4', [70, 0, deck + 30 + 115]);
  const boom = c.put('boom', 'boom-digger-1t7', [560, 0, deck + 190]);
  const pin = (part, id) => placeOf(part, faceOf(part.use, id).at);
  c.ram('ram_boom', 'ram-50-300', [640, 0, deck + 74], pin(boom, 'lift'), ['top.ram', 'boom.lift'], false);
  const tip = pin(boom, 'tip');
  const stick = c.put('stick', 'stick-digger-1t7', tip, [0, 152, 0]);
  c.ram('ram_stick', 'ram-50-300', pin(boom, 'stick'), pin(stick, 'ram'), ['boom.stick', 'stick.ram'], true);
  const bucket = c.put('bucket', 'bucket-300', pin(stick, 'tip'), [0, 0, 0]);
  c.ram('ram_bucket', 'ram-50-300', pin(stick, 'bucketram'), pin(bucket, 'link'), ['stick.bucketram', 'bucket.link'], false);
  c.bolt(['ring.teeth', 'slew.pinion'], ['stick.boom', 'boom.tip'], ['bucket.arm', 'stick.tip']);
  return c;
}

// ---- money and order --------------------------------------------------------------------------------------------------------

// $ a kilo at the scrap yard, and what share of a part is what. Lead, glass and rubber go for the price of steel.
export const SCRAP_PRICE = { steel: 0.25, aluminium: 1.6, copper: 6 };
const COPPER = { motor: 0.16, gearmotor: 0.11, starter: 0.18, esc: 0.12, wire: 0.6, radiator: 0 };
export function scrapOf(row) {
  const cu = (COPPER[row.kind] ?? 0) * row.mass; const rest = row.mass - cu;
  const alu = MATERIALS[row.material]?.family === 'aluminium' ? rest : row.kind === 'engine' ? 0.35 * rest : 0;
  return cu * SCRAP_PRICE.copper + alu * SCRAP_PRICE.aluminium + (rest - alu) * SCRAP_PRICE.steel;
}

// `off.first` of a row names its neighbours in words: 'wheel' of hub_fl is wheel_fl, 'pump' of the engine every pump there is.
function firstOf(part, parts) {
  if (part.first) return part.first;
  const tail = part.id.includes('_') ? part.id.slice(part.id.lastIndexOf('_') + 1) : null; const ids = parts.map((p) => p.id);
  return [...new Set((COMPONENTS[part.use].off?.first ?? []).flatMap((word) => {
    if (ids.includes(word)) return [word];
    if (tail && ids.includes(`${word}_${tail}`)) return [`${word}_${tail}`];
    return ids.filter((id) => id.startsWith(`${word}_`) && !(tail && 'lr'.includes(tail.at(-1)) && 'lr'.includes(id.at(-1)) && id.at(-1) !== tail.at(-1)));
  }))].filter((id) => id !== part.id);
}

const byRow = (parts) => Object.entries(parts.reduce((all, p) => ({ ...all, [p.use]: (all[p.use] ?? 0) + 1 }), {}));

function finished(c) {
  const all = [...c.parts, ...c.scrap].map((p) => COMPONENTS[p.use]);
  const single = c.parts.reduce((s, p) => s + COMPONENTS[p.use].price, 0);
  const back = all.reduce((s, row) => s + scrapOf(row), 0);
  const parts = c.parts.map((p) => ({ ...p, first: firstOf(p, c.parts), minutes: COMPONENTS[p.use].off?.minutes ?? 10, tools: COMPONENTS[p.use].off?.tools ?? ['spanner'] }));
  return { id: c.id, name: c.name, say: c.say, colour: c.colour, length: c.length, wheelbase: c.wheelbase, mass: Math.round(all.reduce((s, row) => s + row.mass, 0)), parts, scrap: c.scrap, joins: c.joins, back: Math.round(back), single, whole: Math.round(back + 0.6 * single) };
}

export const DONORS = Object.fromEntries([hatchback, forklift, digger].map((make) => { const d = finished(make()); return [d.id, d]; }));

/** Everything that has to come off before these ids, and they themselves, in an order that works. */
export function stripOrder(donor, ids) {
  const order = []; const at = new Set();
  const visit = (id) => {
    if (order.includes(id)) return;
    if (at.has(id)) throw new Error(`${donor.id}: ${id} waits for itself.`);
    at.add(id);
    for (const first of [...donor.parts, ...donor.scrap].find((p) => p.id === id).first ?? []) visit(first);
    order.push(id);
  };
  ids.forEach(visit);
  return order;
}

function donorNamed(id) {
  if (Object.hasOwn(DONORS, id ?? '')) return DONORS[id];
  throw new Error(`There is no donor machine "${id}" in the hall. There are ${list(Object.keys(DONORS))}.`);
}

/**
 * Takes a donor apart. keep: ids of its parts ('mast'), or rows ('wheel-car-15': all of that row); without it everything that can be used.
 * What is kept stands in the design as it stood in the machine, all in one piece's distance, on the link `frame`.
 */
export function takeDonor(design, { donor, keep } = {}) {
  const d = donorNamed(donor);
  const words = keep === undefined || keep === 'all' ? d.parts.map((p) => p.id) : [keep].flat();
  const unknown = words.filter((w) => !d.parts.some((p) => p.id === w || p.use === w));
  if (unknown.length) throw new Error(`The ${donor} has no ${list(unknown.map((w) => `"${w}"`))}. On it are ${list(d.parts.map((p) => p.id))}; what is left of it is scrap.`);
  const wanted = d.parts.filter((p) => words.includes(p.id) || words.includes(p.use));
  const kept = wanted.filter((p) => !COMPONENTS[p.use].closed); const shut = wanted.filter((p) => COMPONENTS[p.use].closed);
  if (!kept.length) throw new Error(`Nothing of that can be used: ${COMPONENTS[shut[0].use].name}: ${COMPONENTS[shut[0].use].closed}`);
  const taken = new Set((design?.items ?? []).map((i) => i.id)); const names = {};
  const items = kept.map(({ id, use, at, rot, mirror }) => {
    let name = id; for (let n = 2; taken.has(name); n++) name = `${id}${n}`;
    taken.add(name); names[id] = name;
    return { id: name, use, at, ...(rot.some(Boolean) ? { rot } : {}), ...(mirror ? { mirror } : {}), note: `from the ${donor}` };
  });
  const gone = [...d.parts, ...d.scrap].filter((p) => !kept.includes(p));
  const back = Math.round(gone.reduce((s, p) => s + scrapOf(COMPONENTS[p.use]), 0));
  const order = stripOrder(d, kept.map((p) => p.id)); const minutes = order.reduce((s, id) => s + (d.parts.find((p) => p.id === id)?.minutes ?? 30), 0);
  const single = kept.reduce((s, p) => s + COMPONENTS[p.use].price, 0); const kg = gone.reduce((s, p) => s + COMPONENTS[p.use].mass, 0);
  const bill = { donor, whole: d.whole, back, net: d.whole - back, single, minutes, order, kept: kept.map((p) => p.id), scrapped: gone.map((p) => p.id) };
  const renamed = Object.entries(names).filter(([a, b]) => a !== b).map(([a, b]) => `${a} is ${b} here`);
  const receipt = [`${d.name}: $${d.whole} whole, ${Math.round(kg)} kg of scrap paid back $${back}: $${bill.net} for ${kept.length} parts. One by one they are $${single}${bill.net > single ? ', which is less, so that is what you pay' : ''}.`,
    `Off in this order, ${minutes} minutes for the hands: ${order.join(', ')}.`, renamed.length && `${list(renamed)}, because the name was taken.`,
    shut.length && `Not to be had yet: ${[...new Set(shut.map((p) => `${p.id} (${COMPONENTS[p.use].closed})`))].join(', ')}`,
    'They stand as they stood in the machine, front to +X, floor at z = 0. Move them, bolt them to something, wire them.'].filter(Boolean).join('\n');
  return { change: { items, donors: { [donor]: { kept: items.map((i) => i.id) } } }, receipt, bill };
}

export const donorList = () => Object.values(DONORS).map((d) => `  ${d.id.padEnd(13)} ${d.name}, ${d.mass} kg, $${d.whole} whole and $${d.back} back as scrap. ${d.say}`).join('\n');

export function donorSheet(id) {
  if (!id || id === 'all') return `DONOR MACHINES in the hall. catalogue {donor: id} says what is in one, take {donor: id, keep: [ids]} takes it apart.\n${donorList()}`;
  const d = donorNamed(id);
  const lines = byRow(d.parts).map(([use, n]) => {
    const row = COMPONENTS[use]; const ids = d.parts.filter((p) => p.use === use); const first = [...new Set(ids.flatMap((p) => p.first))];
    return `  ${ids.map((p) => p.id).join(', ')}: ${n > 1 ? `${n} x ` : ''}${use}, ${row.mass} kg, $${row.price}. ${row.closed ? `Not to be had: ${row.closed}` : `${ids[0].minutes} min${first.length ? `, after ${first.join(', ')}` : ''}`}`;
  });
  return [`${d.name}, ${d.mass} kg, ${d.length} mm long. $${d.whole} whole; what you do not keep is paid back as scrap, $${d.back} for all of it. ${d.say}`, ...lines, `Bolted together in it: ${d.joins.map(([a, b]) => `${a} to ${b}`).join(', ')}.`].join('\n');
}
