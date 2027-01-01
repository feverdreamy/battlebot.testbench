// Shelf one, everything with current. A file for each kind of thing.
import { boards } from './boards.js';
import { car } from './car.js';
import { eyes } from './eyes.js';
import { glassware } from './glassware.js';
import { jaws } from './jaw.js';
import { lamps } from './lamps.js';
import { lasers } from './lasers.js';
import { lines } from './lines.js';
import { loud } from './loud.js';
import { noise } from './noise.js';
import { screens } from './screens.js';
import { show } from './show.js';
import { sight } from './sight.js';
import { strips } from './strips.js';

export const light = {
  ...strips, ...lines, ...lamps, ...car, ...glassware, ...screens, ...boards, ...eyes, ...sight, ...lasers, ...noise, ...loud, ...show, ...jaws
};
