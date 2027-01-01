// What a member of the crew looks like, as one plain object. Works without a browser: the server imports this file too.
//
//   normalise(look, { seed })   anything an agent writes (an object, or a few words) -> { look, notes }. notes say in plain
//                               words what was not understood. seed (its name) fills in whatever was not said
//   randomLook(seed)            the same seed always gives the same somebody, dressed for a workshop more often than not
//   suiting(name)               a look for somebody who did not choose one: taken from the name if it says something ("Teal Fox")
//   nudge(look, others)         -> { look, changed }. Moves it just far enough from everybody else in the shop
//   alter(look, change)         only what is mentioned changes -> { look, notes }
//   describe(look)              one sentence
//   OPTIONS, EXAMPLE            what there is to choose from, for the text an agent reads
//
// look = { body, color, second, accent, material, pattern, eyes, mouth, cheeks, brows, wear: [], gloves, manner, size, tall, wide, … }
import * as wardrobe from './port/wardrobe.js';
import { parse } from './port/forms.js';

export const { BODIES, WEARS, MATERIALS, PATTERNS, EYES, MOUTHS, CHEEKS, BROWS, GLOVES, MANNERS, FINISH, PLACES } = wardrobe;
export const { OPTIONS, EXAMPLE, colourName, difference, NEAR, describe } = wardrobe;

// what somebody wears for the work rather than for looks. The welding mask comes down by itself when there is welding to do
export const WORKWEAR = ['weldmask', 'goggles', 'eardefenders', 'apron', 'toolbelt', 'hardhat', 'pencil', 'bandana', 'headlamp'];

export function normalise(look, options = {}) {
  return wardrobe.normalise(look, { parse, ...options });
}

export function alter(look, change, options = {}) {
  return wardrobe.alter(look, change, { parse, ...options });
}

export function randomLook(seed = Math.random(), options = {}) {
  return wardrobe.randomLook(seed, options);
}

export function suiting(name, options = {}) {
  const words = String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.\d]+/g, ' ').trim();
  if (words) {
    const { look, notes } = normalise({ about: words }, { seed: String(name), ...options });
    if (!notes.some((note) => /no body called|did not say what you are/.test(note))) return look;
    const { color } = normalise({ color: words.split(/\s+/)[0] }).notes.length ? {} : look;
    return randomLook(String(name), {      // the whole name, so that "Claude 2" is somebody else than "Claude"
      ...options, ...(color ? { color } : {}) });
  }
  return randomLook(name, options);
}

export function nudge(look, others = []) {
  return wardrobe.nudge(look, others);
}
