// The colours of the shop. Whoever asks for a colour gets the nearest one of these, so that any look an agent dreams up
// belongs to the same family of painted things as the bench, the tools and everybody else. Works without a browser.
//   calm('#ff2a7f')            -> '#c65f63'
//   calmMetal('#d9a441')       -> '#c8963f', one of three metals
//   calmBytes(col, fin)        the same for the colours of a finished skin, in place
const PAINTS = {
  cream: '#f0e2c4', linen: '#ddd6c6', birch: '#dcb886', peach: '#e3a279', beech: '#c98e5a', cork: '#a5713f', oak: '#74482c',
  yolk: '#e9a92c', pumpkin: '#dd7a35', tomato: '#c8402a', brick: '#8e3a2c', coral: '#d6705c', rose: '#cb988a', plum: '#6d3f56',
  lilac: '#a08cab', grape: '#56487a', navy: '#2b3d5c', sky: '#7ba4b6', petrol: '#22586b', teal: '#1d6a63', bottle: '#1f423c',
  pine: '#1f6049', duck: '#79ad9d', leaf: '#5b8a55', moss: '#8a8a45', lead: '#7d8184', slate: '#4a5056', ink: '#26242a',
};
const METALS = { steel: '#c3c7cb', brass: '#c8963f', copper: '#bd6f45' };

const linear = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// lightness, and two axes of colour, the way eyes judge them (OKLab)
function seen([red, green, blue]) {
  const [r, g, b] = [red, green, blue].map(linear);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
const table = (list) => Object.values(list).map((hex) => ({ hex, bytes: parts(hex).map((x) => Math.round(x * 255)), lab: seen(parts(hex)) }));
const paints = table(PAINTS), metals = table(METALS);

// Loud colours are far from every swatch, so the hue counts and how loud they are hardly does
function nearest(list, rgb) {
  const [l, a, b] = seen(rgb), loud = Math.hypot(a, b), hue = Math.atan2(b, a);
  let best = list[0], least = Infinity;
  for (const paint of list) {
    const [pl, pa, pb] = paint.lab, calm = Math.hypot(pa, pb), off = Math.atan2(Math.sin(hue - Math.atan2(pb, pa)), Math.cos(hue - Math.atan2(pb, pa)));
    const same = Math.min(1, loud / 0.06) ** 2 * Math.min(1, calm / 0.03), drab = loud > 0.05 && calm < 0.03 ? 0.2 : 0;
    // whoever says grey gets no lilac for it, and whoever says yellow no cream
    const other = loud < 0.02 && calm > 0.03 ? 1.8 : loud > 0.1 && calm < 0.07 ? 1.6 : 0.9;
    const apart = (off * same * 0.36) ** 2 + ((l - pl) * (loud > 0.08 ? 0.55 : 0.9)) ** 2 + ((Math.min(loud, 0.12) - Math.min(calm, 0.12)) * other) ** 2 + drab;
    if (apart < least) { least = apart; best = paint; }
  }
  return best;
}

const known = new Map(), isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
function remembered(list, hex) {
  const key = (list === metals ? 'm' : 'p') + hex.toLowerCase();
  if (!known.has(key)) known.set(key, nearest(list, parts(hex)));
  return known.get(key);
}
export const calm = (hex) => (isHex(hex) ? remembered(paints, hex).hex : hex);
export const calmMetal = (hex) => (isHex(hex) ? remembered(metals, hex).hex : hex);
export const SWATCHES = PAINTS;

export function calmBytes(col, fin) {
  const hex = (o) => '#' + [0, 1, 2].map((k) => col[o + k].toString(16).padStart(2, '0')).join('');
  for (let o = 0; o < col.length; o += 4) col.set(remembered(fin[o] > 127 ? metals : paints, hex(o)).bytes, o);
}
