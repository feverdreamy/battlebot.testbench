// How far every number may go. A thousand strings of beads or a horn with a million rings would stop the page of whoever watches,
// and a hat three metres above its robot is no hat.
//   rangeOf(row, name)            → [least, most] for what a thing takes, or null when any number will do
//   within(name, value, range)    → the number, or a sentence that says how far it goes
//   checked(look, takes)          → the look, when turn, count, power and the like make sense
//
// Most ranges stand in what the shelf says about a thing ("horns: 1 to 5"), and are read from there: what an agent reads is what
// holds. The rest follows from the usual value.
const EXACT = {
  curve: [-5000, 5000], fit: [0, 4000], seed: [0, 1e6], year: [0, 9999], grin: [-1, 1], smile: [-1, 1], aim: [-90, 90],
  pins: [8, 220], stars: [0, 240], dots: [1, 120], cols: [7, 128], rows: [1, 32], swing: [0, 60], space: [-0.3, 2], open: [0, 10],
  pupil: [0.15, 0.9], bump: [0, 1], spread: [0, 170], sweep: [0, 360]
};
// Of some things there are so many, and not so much
const COUNTS = new Set(['rings', 'stripes', 'bites', 'bars', 'lost', 'planets', 'wins', 'row', 'spots']);
const SIZES = new Set(['long', 'high', 'wide', 'thick', 'fat', 'big', 'full', 'bushy', 'mouth', 'reach', 'apart']);
const known = new Map();

const tidy = (x) => Math.round(x * 100) / 100;
export function rangeOf(row, name) {
  const usual = row.takes[name], key = `${row.id} ${name}`;
  if (typeof usual !== 'number') return null;
  if (!known.has(key)) known.set(key, said(row.say, name) ?? guess(name, usual));
  return known.get(key);
}

const said = (text, name) => {
  const [, a, b] = new RegExp(`\\b${name}: (-?\\d+(?:\\.\\d+)?)(?: [a-z]+){0,2} (?:to|or) (-?\\d+(?:\\.\\d+)?)`).exec(text) ?? [];
  if (b !== undefined) return [Number(a), Number(b)];
  const [, most] = new RegExp(`\\b${name}: up to (\\d+)`).exec(text) ?? [];
  return most ? [1, Number(most)] : null;
};

function guess(name, usual) {
  // spread and open are degrees and mm for some, and a share of 1 for others
  const share = (name === 'spread' || name === 'open') && usual <= 1;
  if (EXACT[name] && !share && usual >= EXACT[name][0] && usual <= EXACT[name][1]) return EXACT[name];
  if (COUNTS.has(name) && Number.isInteger(usual)) return [0, Math.max(12, usual * 4)];
  // mm. A gap has a least that a page can still draw: lamps every 3 mm all round a robot are a quarter of a million triangles
  if (/^(gap|every)$/.test(name) && usual >= 5) return [Math.max(3, Math.round(usual * 4) / 10), usual * 10];
  if (/^(each|apart|wide|high|deep)$/.test(name) && usual >= 5) return [Math.max(2, Math.round(usual * 0.4)), usual * 10];
  if (name === 'every') return [0, 600];
  if (/^(slant|lean)$/.test(name) && (usual === 0 || usual > 3)) return [-80, 80];                       // degrees
  if (usual === 0) return [0, 1];
  // what says how large something is has no nothing: hair of no length is cut into endless pieces of none
  if (SIZES.has(name)) return [tidy(usual * 0.2), usual < 1 ? Math.max(1, tidy(usual * 2.5)) : usual * 3];
  if (Number.isInteger(usual) && usual > 1) return [name === 'count_of' || name === 'pipes' ? 1 : 0, Math.max(6, usual * 3)];
  return usual < 1 ? [0, Math.max(1, usual * 2.5)] : [0, usual * 3];
}

export function within(name, value, range) {
  const x = Number(value);
  if (!Number.isFinite(x)) throw new Error(`${name} is a number, and you said ${JSON.stringify(value)}.`);
  if (range && (x < range[0] || x > range[1])) throw new Error(`${name} goes from ${tidy(range[0])} to ${tidy(range[1])}, and you asked for ${tidy(x)}.`);
  return x;
}

// What every thing understands
const ALL = { turn: null, tilt: null, lean: null, lift: [0, 200], count: [1, 60], gap: [1, 2000], power: [0, 3] };
export function checked(look, takes = {}) {
  const out = { ...look };
  for (const [name, range] of Object.entries(ALL)) {
    if (name in takes || look[name] === undefined || look[name] === null) continue;        // fangs have a gap of their own
    out[name] = within(name, look[name], range);
  }
  if (out.count !== undefined) out.count = Math.round(out.count);
  return out;
}
