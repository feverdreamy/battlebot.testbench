/*
 * A bought part that somebody worked on: {make: 'worked', of: 'hub-12', steps: [{do: 'drill', …}, …]}. The steps are those of core/craft.js, in
 * the frame of the part. What comes out is still that part, with its shaft, holes, leads and figures.
 *
 *   isWorked(spec)                → boolean
 *   worked(spec, materials)       → { component, solid, hulls, notes }      or an Error that says why a step would destroy it
 *
 * What it costs in strength: at the weakest place along the part, as much metal as is left of what was there. Forces go with that share, bending
 * and torque with its power of 1.5. Weight goes with what was cut off or welded on.
 * Many bought parts are a thin wall round something that dies when it is touched: windings, cells, seals. LIVE says how thick the wall is and what
 * is behind it. In the wall everything is allowed, behind it nothing, and fire not at all.
 */
import { COMPONENTS, MATERIALS, hullsOf, solidOf } from './catalog.js';
import { component } from './catalog/build.js';
import { craft } from './craft.js';
import * as geometry from './geometry.js';

const MAGNETS = 'Magnets lose their strength for good above 150 C, and a weld is ten times as hot. Weld to the piece it is screwed on.';
const CHIPS = 'Its chips are soldered on, and solder melts at 220 C. Screw it to a plate and weld that.';
const SEALS = 'Its seals burn, and the tube draws out of round. Weld to the piece its pins go through.';
const PRESSURE = 'A bottle that has been welded or drilled bursts when it is filled. Hold it with clamps or straps.';
// kind → [mm of wall, what the wall is called, what is behind it, why no fire]
const LIVE = {
  servo: [1.5, 'case', 'motor, gears and board', MAGNETS], joint: [3, 'can', 'windings, magnets and gear', MAGNETS], gearmotor: [2, 'case', 'windings and gear', MAGNETS],
  motor: [0.8, 'bell', 'windings and magnets', MAGNETS], gearhead: [3, 'case', 'wheels and bearings', 'The gear is hardened and greased: after a weld it is soft and dry. Weld to the plate it is screwed on.'],
  battery: [0.4, 'wrap', 'cells, which burn when they are opened', 'Cells catch fire at 130 C.'], esc: [0.4, 'sleeve', 'a board with chips', CHIPS], bec: [0.4, 'sleeve', 'a board with chips', CHIPS],
  receiver: [0.4, 'edge', 'a board with chips', CHIPS], pdb: [0.4, 'edge', 'copper that carries the whole current', CHIPS], switch: [1, 'housing', 'contacts', 'Its housing is nylon and melts at 260 C.'],
  fuse: [0.5, 'housing', 'the strip that melts', 'It would do what it is made for.'], light: [0.5, 'resin', 'diodes', CHIPS], ram: [0.5, 'outside', 'a ground bore with a seal running in it', SEALS],
  tank: [0.2, 'outside', 'pressure', PRESSURE], fueltank: [0.2, 'outside', 'fuel', 'What is left in it goes off.'], regulator: [1, 'body', 'a ground seat', SEALS], valve: [1, 'body', 'a ground seat and a coil', SEALS],
  bearing: [0, 'ring', 'rings of hard steel, on which a drill only skates, and balls between them', 'The heat takes the hardness out of the rings, and they seize.'], engine: [3, 'casting', 'oil, water and pistons', 'Oil and petrol. Weld to its feet, off the engine.'],
};
// Nothing behind a wall, but no fire either
const COLD = {
  spring: 'Spring steel that was hot has no spring left there, and it breaks there.', wheel: 'Its tread burns.', belt: 'It is rubber.', chain: 'Its pins are hardened, and they weld themselves to the rollers.',
};
const FIRE = new Set(['heat', 'bend', 'press']), GLUE = /glue/;
const WEAKER = { force: ['maxN', 'breakN', 'holdN', 'sideN', 'carryN', 'staticN', 'C0'], bending: ['yieldNm', 'holdNm', 'breakNm', 'maxNm', 'bendNm', 'tiltNm', 'hubNm'] };
const near = (x, digits = 4) => Number(x.toPrecision(digits));

export const isWorked = (spec) => /^(worked|reworked|changed)$/i.test(String(spec?.make ?? ''));

const liveOf = (row) => LIVE[row.kind === 'servo' && row.spec.torque ? 'joint' : row.kind];

/** The room behind the wall: each convex piece of the part made smaller by the wall. Shafts, ears and leads that stand out are no part of it. */
function behindWall(row, wall, { Manifold }) {
  const pieces = hullsOf(row.id).map((points) => {
    const [min, max] = [Math.min, Math.max].map((f) => [0, 1, 2].map((k) => f(...points.map((p) => p[k]))));
    const { axis } = row, mid = min.map((v, k) => (v + max[k]) / 2), size = max.map((v, k) => v - min[k]);
    const onShaft = axis && Math.max(size[0], size[2]) <= axis.d + 1 && Math.hypot(mid[0] - axis.at[0], mid[2] - axis.at[2]) < 1;
    const by = size.map((s) => (s - 2 * wall) / s);
    if (onShaft || by.some((f) => f <= 0.05)) return null;
    return Manifold.hull(points.map((p) => p.map((v, k) => mid[k] + (v - mid[k]) * by[k])));
  }).filter(Boolean);
  return pieces.length ? Manifold.union(pieces) : null;
}

/** The smallest share of the metal that is left in any slice across the long way of the part. */
function leastLeft(before, after, long) {
  const upright = (s) => (long === 0 ? s.rotate([0, -90, 0]) : long === 1 ? s.rotate([90, 0, 0]) : s);
  const [a, b] = [before, after].map(upright), { min, max } = b.boundingBox(), high = max[2] - min[2];
  const gone = a.subtract(b), spots = Array.from({ length: 24 }, (_, k) => min[2] + (high * (k + 0.5)) / 24);
  for (const piece of gone.decompose().slice(0, 16)) { const box = piece.boundingBox(); spots.push((box.min[2] + box.max[2]) / 2); }
  let least = 1;
  for (const z of spots) {
    if (z < min[2] + 0.02 * high || z > max[2] - 0.02 * high) continue;
    const was = a.slice(z).area();
    if (was > 0.5) least = Math.min(least, b.slice(z).area() / was);
  }
  return least;
}

const hot = (step) => FIRE.has(String(step?.do).toLowerCase()) || (/^(weld|braze|solder)$/i.test(step?.do) || (/^(join|add)$/i.test(step?.do) && !GLUE.test(step.how ?? 'weld')));

export function worked(spec, materials = MATERIALS) {
  const row = COMPONENTS[spec.of];
  if (!row) throw new Error(`of names the bought part you worked on, and there is no "${spec.of}".`);
  const steps = [spec.steps].flat().filter(Boolean), live = liveOf(row), long = row.axis ? 1 : row.size.indexOf(Math.max(...row.size));
  if (!steps.length) throw new Error(`say what was done to the ${row.id}: steps: [{do: 'drill', at: [0, 0], d: 5}]. Without steps use ${row.id} itself.`);
  const kernel = geometry.wasm(), whole = solidOf(row.id, kernel), material = materials[row.material] ? row.material : 'al6061', metal = materials[material];
  const core = live ? behindWall(row, live[0], kernel) : null;
  let made = null;
  for (let k = 0; k < steps.length; k++) {
    const place = `step ${k + 1} (${steps[k].do})`, cold = live?.[3] ?? COLD[row.kind];
    if (cold && hot(steps[k])) throw new Error(`${place}: no fire on a ${row.id}. ${cold}`);
    if (steps[k].do === 'stock') throw new Error(`${place}: the ${row.id} is on the bench already. Work on it, or make a part of your own from stock.`);
    made = craft({ name: spec.id ?? row.id, material, steps: steps.slice(0, k + 1) }, { materials, begin: { key: `bought ${row.id}`, solid: () => solidOf(row.id, kernel) } });
    if (!made.ok) throw new Error(made.error);
    if (!core) continue;
    const hit = whole.subtract(made.solid).intersect(core), volume = hit.volume();
    if (volume > 1) {
      const { min, max } = hit.boundingBox(), at = min.map((v, n) => Math.round((v + max[n]) / 2));
      throw new Error(`${place}: this goes into the ${row.id} itself, round [${at.join(', ')}]. ${live[0] >= 0.5 ? `Its ${live[1]} is ${live[0]} mm thick, and behind it are ${live[2]}. Stay in the ${live[1]}, or work on what stands out of it.` : `There ${/s\b/.test(live[2].split(' ')[0]) ? 'are' : 'is'} ${live[2]}. Leave it whole and work on what holds it.`}`);
    }
  }
  const left = Math.min(1, leastLeft(whole, made.solid, long)) * Math.min(1, made.sound ?? 1), dense = metal.density / 1e6;
  const off = whole.subtract(made.solid).volume(), on = made.solid.subtract(whole).volume();
  const mass = Math.max(0.0005, row.mass - (live ? off * dense : (row.mass * off) / whole.volume()) + on * dense);
  const less = left < 0.995 ? left : 1, spec_ = { ...row.spec, ...(less < 1 ? { left: near(less) } : {}) };
  for (const key of WEAKER.force) if (typeof spec_[key] === 'number') spec_[key] = near(spec_[key] * less);
  for (const key of WEAKER.bending) if (typeof spec_[key] === 'number') spec_[key] = near(spec_[key] * less ** 1.5);
  const box = made.solid.boundingBox(), axis = row.axis ? clipped(row.axis, box) : undefined;
  const told = [...WEAKER.bending, ...WEAKER.force].find((key) => less < 1 && typeof row.spec[key] === 'number');
  const notes = [...made.notes ?? [], `${row.id}, worked on: ${mass < row.mass ? `${near((row.mass - mass) * 1000, 3)} g off` : `${near((mass - row.mass) * 1000, 3)} g on`}${less < 1 ? `. At its weakest place ${Math.round(less * 100)}% of the metal is left${told ? `: ${told} ${spec_[told]} instead of ${row.spec[told]}` : ''}` : '. As strong as before'}.`];
  // eslint-disable-next-line no-unused-vars
  const { id, name, say, size, box: _, ports, mount, pins, mounts, ...rest } = row;
  const entry = component({ ...rest, classes: 'all', id: spec.id ?? `${row.id}-worked`, name: spec.name && spec.name !== spec.id ? spec.name : `${row.name}, worked on`, say: `A ${row.id} somebody worked on: ${steps.map((s) => s.do).join(', ')}.`,
    mass: near(mass), price: Math.round(row.price + (made.price ?? 0)), tough: near(row.tough * less), spec: spec_ });
  // What it has for others to hold on to stays where it was
  Object.assign(entry, { ports, worked: row.id, ...(axis ? { axis } : {}), ...(mount ? { mount } : {}), ...(pins ? { pins } : {}), ...(mounts ? { mounts } : {}), size: box.max.map((v, k) => near(v - box.min[k], 5)), box: [box.min.map((v) => near(v, 5)), box.max.map((v) => near(v, 5))] });
  const hulls = on < 1 && off < 0.05 * whole.volume() ? hullsOf(row.id) : null;
  Object.defineProperties(entry, { solid: { value: made.solid }, hulls: { value: hulls } });
  return { component: entry, solid: made.solid, hulls, notes };
}

/** A shaft that was sawn off ends where the metal ends. */
function clipped(axis, box) {
  const from = Math.max(axis.at[1] - axis.length / 2, box.min[1]), to = Math.min(axis.at[1] + axis.length / 2, box.max[1]);
  if (to - from >= axis.length - 0.05) return axis;
  if (to - from < 0.5) throw new Error('nothing is left of its shaft.');
  return { ...axis, at: [axis.at[0], (from + to) / 2, axis.at[2]], length: to - from, ...(axis.from === undefined ? {} : { from, to }) };
}
