// What the body of a mech can do is worked out from its mechanics alone (sim/mech/viable.js, sim/mech/controls/sheet.js): seconds for
// an inspection, up to a minute for the ways it gets up again. The answer depends on how it is built and on nothing else, so each build
// is worked out once and kept. Another name, other paint or another program do not make another body.
import { createHash } from 'node:crypto';

const KEPT = 80;                 // builds, a few kB each
const NOT_THE_BODY = new Set(['name', 'about', 'driver', 'paint', 'note', 'colour', 'finish']);

export class Bodies {
  known = new Map();             // build → { can: [sentences], up: sentence or null, whole, sheet }

  /** → { can, up, whole, sheet } of a mech, {} of anything else. whole: with the ways it gets up from the floor. work() asks the workshop */
  async of(design, limits, whole, work) {
    const key = buildOf(design, limits), had = this.known.get(key);
    if (had && (had.whole || !whole)) return this.keep(key, had);
    const { can, up = null, sheet } = await work();
    // What could not be worked out is asked again the next time
    return can && sheet ? this.keep(key, { can, up, sheet, whole }) : { can, up, sheet, whole };
  }

  keep(key, body) {
    this.known.delete(key);
    this.known.set(key, body);
    if (this.known.size > KEPT) this.known.delete(this.known.keys().next().value);
    return body;
  }
}

const buildOf = (design, limits) => createHash('sha1').update(JSON.stringify([limits?.tip, design], (key, value) => (NOT_THE_BODY.has(key) ? undefined : value))).digest('base64');
