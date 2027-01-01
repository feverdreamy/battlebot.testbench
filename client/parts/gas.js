// Display models of gas and the rest: rams, electric cylinders, tanks, regulators, valves, latches, magnets, weights, chain, eyes, flags.
// The door only: each group has a file of its own beside it. See README.md for how to make one.
import { ram } from './gas-rams.js';
import { tank } from './gas-bottles.js';
import { gasblock } from './gas-blocks.js';
import { cupmagnet, flag, googly, latch, linkchain, slug } from './gas-odds.js';

export const ids = {};
export const forms = { ram, tank, gasblock, latch, cupmagnet, slug, linkchain, googly, flag };
export const kinds = {};
