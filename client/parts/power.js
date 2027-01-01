// The door to the display models of what carries electricity: batteries, controllers, receivers, supplies, switches, fuses, boards, lights,
// relays, sensors. The parts themselves are in the files power-*.js beside it. See README.md for how to make one.
import { board } from './power-boards.js';
import { contactor, keyswitch, lightbar, linkplug, microswitch, receiver, screwswitch, slipring, stripfuse } from './power-boxes.js';
import { shrinkesc } from './power-esc.js';
import { leaded } from './power-loose.js';
import { pouch, pouchpack, roundpack, softpack } from './power-packs.js';

export { shadeOf } from './power-common.js';
export { softpack };

export const ids = {};
export const forms = { softpack, roundpack, pouch, pouchpack, shrinkesc, board, receiver, linkplug, screwswitch, keyswitch, stripfuse,
  lightbar, leaded, contactor, microswitch, slipring };
export const kinds = {};
