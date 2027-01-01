// The numbers every inspector works from. The limits of a match (weight, money, size, volts, box) are in limits.js.

import { PRESETS, DEFAULT_PRESET } from './limits.js';

// The three classes there were before every number could be typed, under their old names: for designs and tapes that name
// a class. They are read from PRESETS and nothing new should use them.
export const CLASSES = Object.fromEntries(['feather', 'beetle', 'heavy'].map((id) => {
  const { name, mass, money, size, volts, tip, arena } = PRESETS[id];
  return [id, { name, mass, budget: money, size, box: arena.box, lid: arena.lid, volts, tip }];
}));

export const DEFAULT_CLASS = DEFAULT_PRESET;

// How big a design document may get. Only there to protect the computer.
export const LIMITS = {
  parts: 200,
  items: 600,
  links: 64,
  wires: 300,
  partCode: 30000,
  driverCode: 60000,
};

// What the inspector lets pass before it complains.
export const TOLERANCE = {
  overlapCm3: 1.5,      // two items may share this much volume...
  overlapPart: 0.04,    // ...or this share of the smaller one
  boughtCm3: 0.5,       // two bought things: a motor's can does not give way, and neither does a cell. What a plate loses, a file can take off
  gapMm: 1.5,           // further than this from everything, and it isn't attached to anything
};

// The class for a design or a key, falling back to the default.
export function classOf(key) {
  return CLASSES[key] ?? CLASSES[DEFAULT_CLASS];
}
