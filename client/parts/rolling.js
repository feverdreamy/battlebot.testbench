// Display models of what rolls and what it rolls on. See README.md for how to make one. The parts themselves:
//   rolling-wheels.js     wheels and tyres, omni and mecanum wheels
//   rolling-bearings.js   ball bearings, needles, bushes
//   rolling-shafts.js     bar, collars, circlips, couplings, hubs, clutches, the winch drum
//   rolling-mounts.js     clamps, bearing blocks, rubber mounts, brackets, trays, hinges, rod ends, ball casters
//   rolling-shared.js     what they share
import { ballbearing, bush, needlebearing } from './rolling-bearings.js';
import { circlip, collar, coupling, drum, hub, shaft } from './rolling-shafts.js';
import { bracket, caster, clampmount, hinge, pillow, rodend, standoff, tray } from './rolling-mounts.js';
import { rollerwheel, wheel } from './rolling-wheels.js';

export const ids = {};
export const forms = {
  wheel, rollerwheel, shaft, ballbearing, needlebearing, bush, hub, coupling, drum, collar, circlip,
  clampmount, pillow, standoff, bracket, tray, hinge, rodend, caster,
};
export const kinds = {};
