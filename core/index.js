// The workshop as one module: everything that turns a design document into a machine.

export { initCore, compile, fabricate, model, descendsFrom, forgetWork, keptBytes } from './robot.js';
export { restSandbox } from './cad.js';
export { emptyDesign, edit, normalise, splitEnd, nearest, didYouMean } from './edit.js';
export { describe, electrics as describeCircuit, weights } from './describe.js';
export { labelsOf } from './words.js';
export { apart, isApart } from './apart.js';
export { poseLinks, move as movePoint, motorsOf, spinUp } from './mechanics.js';
export {
  MATERIALS, COMPONENTS, WIRE, ENDS, BOLTS, GRADES, SECTIONS, solidOf, hullsOf, tintOf,
} from './catalog.js';
export { DONORS, takeDonor, donorSheet } from './donors.js';
export { KITS, kitDesign, kitInto, wholeOf, take, putBack, gaps, kitSheet, apartSheet } from './kits.js';
export { insidesOf, openThing } from './insides.js';
export { fitsFor } from './adapters.js';
export { CLASSES, DEFAULT_CLASS, LIMITS, TOLERANCE, classOf } from './rules.js';
export { ideasFor, placesOf, redress, sceneOf as dressingScene, tell, tellPlaces } from './fun/index.js';
export {
  PRESETS, DEFAULT_PRESET, FIELDS, limitsFrom, limitsOf, limitsOfOptions, judge, fits, sayLimits, under, usualFor, tipOf, classFor, roomFor,
} from './limits.js';

import { shop as store } from './catalog.js';
import { storeWith } from './kits.js';
import { fitsFor } from './adapters.js';

/** The store as text, with whole robots, sets and what is inside a bought part. In the yard its machines and { fits } as well. */
export const shop = storeWith(store, fitsFor);
