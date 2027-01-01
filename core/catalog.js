/*
 * The shop: every material and every bought component, with the figures a builder would look up.
 *
 *   MATERIALS[id]    stock to make parts from                      core/catalog/materials.js
 *   COMPONENTS[id]   motors, cells, bearings, …                      motors.js · electrics.js · drivetrain.js · hardware.js
 *   WIRE, ENDS       cable by gauge, solder joints and plugs       wiring.js        (BOLTS and GRADES too)
 *   SECTIONS, shop() how it is laid out, and the text an agent reads   shop.js
 *   solidOf, hullsOf, tintOf, tintsOf   what a component looks like and collides with   kit.js · forms/*
 *
 * Everything in COMPONENTS is plain data. Besides the fields in SPEC.md an entry has
 *   box      [min, max] of its solid in its own frame, mm
 *   shape    { form, …dimensions }: what the solid is drawn from
 *   mount    { face, side, holes, pcd, thread }: the mounting face at y = face and its bolt circle
 *   pins     { base, tip }: the eyes of a ram or spring, mm
 *
 * Frames: the shaft, bore or axle is local Y and points to +Y. axis.at is the MIDDLE of the free shaft or bore, axis.from
 * and axis.to are its ends along Y. Motors have their origin in the middle of the body, on the shaft. Boards, controllers
 * and packs lie flat on XY with their long side along X: supply at -X, load at +X. ports[…].padsAt has the point of every
 * conductor. Order of the conductors: + − for power · black, red, yellow for phases · − + signal for a servo lead.
 */
import { MATERIALS } from './catalog/materials.js';
import { MOTORS } from './catalog/motors.js';
import { ELECTRICS } from './catalog/electrics.js';
import { DRIVETRAIN } from './catalog/drivetrain.js';
import { HARDWARE } from './catalog/hardware.js';
import { YARD, SCRAP } from './catalog/yard.js';
import { JOINTS } from './catalog/joints.js';
import { MECH } from './catalog/mech.js';
import { SMALL_BANDS } from './catalog/bands.js';
import { CAB } from './catalog/cab.js';
import { drawEntry, hullsFor, tintsFor } from './catalog/build.js';
import { makeShop } from './catalog/shop.js';

export { MATERIALS, FAMILIES } from './catalog/materials.js';
export { WIRE, ENDS, BOLTS, GRADES } from './catalog/wiring.js';
export { PITCHES } from './catalog/formulas.js';
export { tintsOf } from './catalog/kit.js';
export { SECTIONS } from './catalog/shop.js';

const ORDER = [...MOTORS, ...ELECTRICS, ...DRIVETRAIN, ...HARDWARE, ...JOINTS, ...MECH, ...SMALL_BANDS, ...YARD, ...CAB, ...SCRAP];

export const COMPONENTS = {};
for (const entry of ORDER) {
  if (COMPONENTS[entry.id]) throw new Error(`Two components are called ${entry.id}.`);
  if (!MATERIALS[entry.material]) throw new Error(`${entry.id} is made of "${entry.material}", which is not a material.`);
  COMPONENTS[entry.id] = entry;
}

// A catalogue id, or an entry such as make() returns.
function entryOf(what) {
  const entry = typeof what === 'string' ? COMPONENTS[what] : what;
  if (!entry?.shape) throw new Error(`There is no component "${typeof what === 'string' ? what : what?.id}".`);
  return entry;
}

/** The solid of a component in its own frame. The answer is a new Manifold that belongs to the caller. opts.extend = mm a ram is out. */
export const solidOf = (what, wasm, opts) => drawEntry(entryOf(what), wasm, opts);

/** Convex pieces for collisions: lists of points in mm, at most three. */
export const hullsOf = (what) => entryOf(what).hulls ?? hullsFor(entryOf(what));

/** The looks of a component, main one first: [{ look, colour }]. tintsOf(mesh, wasm) tells them apart triangle by triangle. */
export const tintOf = (what) => tintsFor(entryOf(what));

// What does nothing in this world is not for sale. Machines that have one keep it: compile() asks nobody. Whoever gives one
// of them its physics takes it out of here.
const SHOW = 'It does nothing but look funny, and things like that have a shelf of their own, for looks.';
const CLOSED = {
  'thrust-10 thrust-15 thrust-20 thrust-30': 'Loads along a shaft are not worked out yet, so it would carry nothing. Ball bearings hold a rotor that lies flat as well.',
  'hinge-50 hinge-100': 'Its two leaves are one piece and do not swing. Make a hinge: a link of type hinge on a shaft, in two bearings or bushes.',
  'spring-pull-80 spring-pull-140': 'A bungee stores more and weighs less: bungee-100, bungee-200. For other numbers wind a spring of your own.',
  'googly-eyes googly-eyes-large flag': SHOW,
};
for (const [ids, why] of Object.entries(CLOSED)) for (const id of ids.split(' ')) COMPONENTS[id].closed = why;

/** What an agent reads. shop({}) lists the sections, shop({section}), shop({search}) and shop({id}) go into them. */
export const shop = makeShop({ MATERIALS, COMPONENTS });
