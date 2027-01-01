// The colours of a room. The owner's own colour is on their gate, their plate and their tote; the wall behind the bench has a paler one
// that sets it off (LAYOUT.md 3), and the felt on the bench a quiet one that sets off gloves, metal and paint. Agents may choose any colour (server/who.js), so the pair is found by the nearest of four.
const PAIRS = [['#c8402a', '#cb988a', '#7ba195'], ['#1f8a80', '#c3d3b4', '#a493b4'], ['#f0b429', '#8fa8b0', '#a8966c'], ['#2f62a4', '#d8b878', '#6c90b4']];
const TOTES = ['red', 'teal', 'yellow', 'blue'];
const QUIET = [['#e8590c', 1], ['#a0522d', 1], ['#c92a2a', 0], ['#e64980', 0], ['#9c36b5', 3], ['#2b8a3e', 1], ['#74b816', 1], ['#0c8599', 1], ['#4dabf7', 3], ['#f2b705', 2], ['#f1f0ea', 2], ['#495057', 2]];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// Hue counts, brightness hardly: two reds are the same red, light or dark
function apart(a, b) {
  const [p, q] = [a, b].map((hex) => { const [r, g, b] = rgb(hex); return [r - g, (r + g) / 2 - b, (r + g + b) / 3]; });
  return Math.hypot(p[0] - q[0], p[1] - q[1], 0.35 * (p[2] - q[2]));
}

const nearest = (colour, list) => list.reduce((best, item) => (apart(colour, item[0]) < apart(colour, best[0]) ? item : best));

// → { own, wall, felt, tote }. Without a colour of their own they have the one of their seat
export function coloursOf(colour, seat) {
  if (!/^#[0-9a-f]{6}$/i.test(colour ?? '')) return { own: PAIRS[seat][0], wall: PAIRS[seat][1], felt: PAIRS[seat][2], tote: TOTES[seat] };
  const k = nearest(colour, [...PAIRS.map(([own], i) => [own, i]), ...QUIET])[1];
  return { own: colour, wall: PAIRS[k][1], felt: PAIRS[k][2], tote: TOTES[k] };
}

// Dark letters on yellow, linen and other light colours
export const letterOn = (own) => { const [r, g, b] = rgb(own); return 0.3 * r + 0.59 * g + 0.11 * b > 0.6 ? '#2a2019' : '#f7f0e0'; };
