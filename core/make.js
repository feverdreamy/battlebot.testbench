/*
 * Home-made components and materials.
 *
 *   make(spec, materials)              -> { component, solid, hulls, notes }     spec: { make: 'motor' | 'battery' | …, … }
 *   makeMaterial(spec, materials, id)  -> a row like those in MATERIALS          spec: { layers: […] } or { from, heat }
 *
 * Both throw an Error whose message says what is wrong and what would work. component is an entry like those in
 * COMPONENTS, with solid (a Manifold that belongs to the caller) and hulls on it as well. notes tell the maker what came out.
 */
import { COMPONENTS, MATERIALS, hullsOf, solidOf } from './catalog.js';
import { Ask, MAKERS, TAKES, entryFrom, inOurWords } from './catalog/own-parts.js';
import { heatTreated, laminate } from './catalog/own-materials.js';
import * as geometry from './geometry.js';
import { isWorked, worked } from './worked.js';

const NAMES = Object.keys(MAKERS);
// Other words agents use for the same things.
const ALIASES = { pack: 'battery', batterypack: 'battery', cylinder: 'ram', bottle: 'tank', coil: 'spring',
  axle: 'shaft', jointdrive: 'joint', actuator: 'joint', gearbox: 'gearhead', reducer: 'gearhead', tyre: 'wheel', ringgear: 'gear', pinion: 'gear' };

/** The entry alone, without drawing it: quick, and needs no CAD kernel. */
export function design(spec, materials = MATERIALS) {
  const word = String(spec?.make ?? '').toLowerCase().replace(/[\s_-]/g, '');
  const maker = MAKERS[word] ?? MAKERS[ALIASES[word]];
  if (!maker) throw new Error(`"${spec?.make}" is not something the workshop makes. It makes ${NAMES.join(', ')}. Any other shape is a part: material and code.`);
  const what = MAKERS[word] ? word : ALIASES[word];
  const ask = new Ask({ ...inOurWords(spec, what), make: what }, materials);
  if (word === 'ringgear') ask.spec.internal = true;
  const made = maker(ask, COMPONENTS);
  ask.leftovers();
  return { component: entryFrom(spec.id ?? `own-${ask.what}`, spec.name, made), notes: ask.notes };
}

export function make(spec, materials = MATERIALS) {
  if (isWorked(spec)) return worked(spec, materials);
  const { component, notes } = design(spec, materials);
  const solid = solidOf(component, geometry.wasm());
  const hulls = hullsOf(component);
  // Not enumerable, so that an entry can still be sent as JSON.
  Object.defineProperties(component, { solid: { value: solid }, hulls: { value: hulls } });
  return { component, solid, hulls, notes };
}

export function makeMaterial(spec, materials = MATERIALS, id = 'own') {
  if (!spec || typeof spec !== 'object') throw new Error('describe it: {layers: [{material, t}, …]}, or {from: \'s7\', heat: {hrc: 52}}.');
  const row = spec.layers ? laminate(spec, materials) : heatTreated(spec, materials);
  return { ...row, id, name: spec.name ?? row.name, stock: false };
}

/** For the manual: what to write. */
export const MAKE_REFERENCE = `   {make: 'motor', type: 'outrunner', stator: {d: 50, h: 30}, slots: 12, poles: 14, turns: 5, strands: 8, wire: 0.5, magnets: 'N52', shaft: 8, housing: 'al7075'}
      or kv: 400 instead of turns, and wire and strands follow. More turns: slower, more torque per ampere, more resistance. d counts for torque more than h.
      Also term: 'delta'|'wye', paths, gap, magnet (thickness), length, out (shaft in front), sensored: true (starts without hunting).
      Magnets N35 to N52, and N42SH to N52SH that stand the heat. type: 'inrunner' has stator: {d, h, bore}; type: 'brushed' has armature: {d, h}, volts, and runs from two wires
   {make: 'battery', cell: 'cell-lipo-2200', s: 8, p: 2, layout: 'stack'|'flat'|'line', or [[x, y, z, degrees], …] with the middle of every cell}
      s adds volts, p adds amps and capacity. Cells go wherever your robot has room, cable between them included. catalogue {"search": "cell"} lists them; round cells take axis: 'x'|'y'|'z'
   {make: 'joint', motor: 'motor-5055-400' or {stator: {d: 60, h: 10}, slots: 24, poles: 28, kv: 140}, gear: {type: 'planet'|'wave', ratio: 9, Nm: 30}}      a joint drive: takes an angle, a torque, a stiffness
      motor and gear bring their own weight and limits. More ratio: more torque, less speed, and a limb that is harder to push back. planet gives way to a blow, wave has no play and its teeth break sooner
      {make: 'joint', of: 'joint-25', ratio: 6} is a bought one with other wheels in it
   {make: 'gearhead', type: 'planet'|'wave', ratio: 12, Nm: 40, bore: 8}    a gear without a motor: drive {type: 'direct', from: <motor>, use: <gearhead>, to: <link>}
   Out of bought things: {make: 'motor'|'gearhead'|'controller', of: 'joint-25'}, {make: 'motor'|'gearhead', of: 'gm-42-620'}, {make: 'cell', of: 'lipo-12s-5000'}. take {whole: <row or id>} does it for you
   {make: 'worked', of: 'hub-12', steps: [{do: 'drill', at: [0, 20], d: 5}, …]}    a bought part you drilled, sawed, ground or welded: the steps of craft, in its own frame. It keeps its shaft, leads and figures,
      loses weight and strength with the metal, and a step that would destroy it is refused with the reason
   {make: 'spring', type: 'compression'|'extension'|'torsion', wire: 6, coil: 30, turns: 8, length: 90, material: 'spring-steel'}    coil: middle of wire to middle of wire
   {make: 'ram', bore: 40, stroke: 90, rod: 16, wall: 3, material: 'al7075', bar: 10}    also pin, closed. {make: 'tank', d: 60, length: 200, wall: 3, material: 'al6061', bar: 60, gas: 'air'|'co2'}
   {make: 'gear', module: 2, teeth: 60, w: 12, bore: 15, material: 's7', cutouts: 5}    internal: true for a ring gear (od). Also 'rack' {module, length, w, h} and 'worm' {module, starts, d, w, bore}
   {make: 'pulley', pitch: 'htd3'|'htd5'|'htd8', teeth: 40, w: 17, bore: 15}, or pitch: 'pj' with d and ribs. {make: 'sprocket', pitch: '25'|'219'|'35'|'40', teeth: 30, bore: 12}
      all of these take boss: true (a collar with a grub screw), key: true and cutouts
   {make: 'wheel', d: 110, w: 30, bore: 12, tyre: 'silicone', core: 'pa12', blocks: 16}    {make: 'hub', d: 12, od: 60, holes: 6, bolt: 5, pcd: 45}    {make: 'shaft', d: 14, length: 180, bore: 6, material: 'maraging'}
      a hub with slips: 7 is a clutch that lets go at 7 Nm. Set it between what a servo or gearmotor gives and half of what breaks it, and hits no longer strip its teeth
   All each of them takes, in mm unless it says otherwise. What you leave out is worked out:
${Object.entries(TAKES).map(([what, list]) => `      ${what}: ${list}`).join('\n')}
   Prices are those of a one-off: a shop part that fits is cheaper, except for a pack you solder yourself.`;
