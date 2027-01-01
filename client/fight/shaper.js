// The worker of shapes.js: { n, key, raw, options, first, tints } -> { n, skin }. A part of several colours needs to know which triangle came from where,
// so the last shape of each of those is kept here. first: how such a part stood before its first cut
import { carryTints } from '../look/motion.js';
import { geometryOf, skin } from '../look/skin.js';
import { aheadOfBand } from '../big/bands.js';

const last = new Map();

self.onmessage = ({ data: { n, key, raw, options, first = null, tints = null, band = null } }) => {
  try {
    if (first) last.set(key, first);
    const was = last.get(key), own = tints ?? (was ? carryTints(was.tints, was.raw, raw) : null);
    if (was) last.set(key, { raw, tints: own });
    let made = skin(raw, { ...options, tints: own });
    if (band) made = aheadOfBand(geometryOf(made), band);
    const arrays = [made.position, made.normal, made.edge, made.cut, made.flags, made.tint, ...made.bevels];
    if (made.band) arrays.push(made.band);
    self.postMessage({ n, skin: made, options, tinted: !!own }, [...new Set(arrays.map((a) => a.buffer))]);
  } catch (error) { self.postMessage({ n, error: String(error?.message ?? error) }); }
};
