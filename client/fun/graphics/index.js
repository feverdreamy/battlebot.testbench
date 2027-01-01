// Shelf three: trim, plates and signs that have a body. Everything flat (decals, lettering, patterns, weathering) is drawn in the
// workshop,
// core/fun/art; paint jobs and wraps are recipes in ../coat.js.
import { bodywork } from './bodywork.js';
import { chromeware } from './chrome.js';
import { plates } from './plates.js';
import { signs } from './signs.js';
import { soft } from './soft.js';
import { trim } from './trim.js';
import { works } from './works.js';

export const graphics = { ...trim, ...bodywork, ...works, ...chromeware, ...plates, ...signs, ...soft };
