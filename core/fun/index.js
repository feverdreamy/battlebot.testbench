// The workshop's door to the dressing-up aisle: what the compiler, the tool `dress` and the tests use. The page takes the
// browser-safe files
// one by one instead, because the print shop behind this door needs fonts and a geometry kernel.
import { createHash } from 'node:crypto';
import { colourIn } from '../tints.js';
import { artOf } from './art/index.js';
import { dressUp } from './dress.js';

export { artOf } from './art/index.js';
export { allowanceOf } from './check.js';
export { MOST_PICTURES, WHEN, dressUp, ordered, tell } from './dress.js';
export { MOST_LOOKS, bothSides, changeLooks, picturesIn, redress, removeLooks, wear } from './edit.js';
export { ideasFor } from './ideas.js';
export { FAMILIES, LOOKS, aisle, lookOf } from './list.js';
export { placesOf, tellPlaces } from './places.js';
export { sceneOf } from './place.js';
export { SCHEMES } from './schemes.js';

const kept = new Map();
// Dressing takes a second or two, and most changes to a robot do not touch what its looks sit on
const nameOf = (items, links, design, limits) => createHash('sha1').update(
  JSON.stringify(
    [
      design.looks, design.paint, limits.mass, limits.budget, limits.looks, links.map((l) => [l.id, l.type]),
      items.map(
        (i) => [i.id, i.link, i.mass, i.box?.min, i.box?.max, i.mesh?.v?.length, i.mesh?.i?.length, i.design?.colour, i.com]
      )
    ]
  )
).digest('hex');

/** items: as robot.js has them while it builds, with mesh, link and box. → what dressUp returns, or null when the design wears nothing */
export function dressRobot({ items, links, design, limits }) {
  if (!design.looks?.length) return null;
  const key = nameOf(items, links, design, limits); if (kept.has(key)) return kept.get(key);
  const seen = items.filter((i) => !i.sticker && i.mesh),
    bodyOf = (item) => colourIn(design.paint, item?.design?.colour ?? item?.raw?.ask?.colour) ?? null;
  const done = dressUp({ items: seen, links, paint: design.paint, limits, bodyOf }, design.looks, { artOf });
  if (kept.size > 12) kept.delete(kept.keys().next().value);
  kept.set(key, done);
  return done;
}
