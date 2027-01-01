// Display models of bottles and tanks, along Y with the neck up. Which build it is follows from what it holds and what it is made of:
//   a steel cartridge in a piercer · a spun aluminium (or steel, titanium …) bottle · one wound from carbon · a welded or rolled low-pressure
//   tank · a soda bottle. s as in core/catalog/forms/hardware.js: { d, length (body), neck (radius), look, colour }
import { clamp, hash, hex } from './kit.js';
import { hole, screw } from './bits.js';
import { stuffForLook } from './stuff.js';
import { bead, gauge, plug, pushIn, SATIN, scallops, standOff } from './gas-fittings.js';

const { PI, ceil, cos, floor, hypot, max, min, round, sin } = Math;
const INK = ['ink', '#15161a'], LIGHT = ['ink', '#f1efe8'], YELLOW = '#d9a51e', BLACK = ['anodised-matt', '#202227'];

export function tank(k, s, entry) {
  const spec = entry.spec ?? {}, R = s.d / 2, h = s.length / 2, y0 = h + s.neck * 0.8, y1 = y0 + s.neck * 2.4,
    b = { R, h, neck: s.neck, y0, y1, mid: (y0 + y1) / 2, half: s.neck * 1.25, tip: entry.ports.out.at[0], long: s.length,
      dome: min(R * 0.75, s.length * 0.24) };
  if (s.look === 'polycarbonate') soda(k, s, b, spec);
  else if (s.look === 'carbon') wound(k, s, b, spec);
  else if (spec.bar <= 16) reservoir(k, s, b, spec);
  else if (spec.gas === 'co2' && s.d <= 26) cartridge(k, s, b, spec);
  else spun(k, s, b, spec);
}

// ---------------------------------------------------------------------------------------------------------------
// Bodies

/** Sides of the belly: fewer than the kit would take, half a tenth of a millimetre cannot be seen */
const around_ = (k, R) => k.fine(clamp(round(R * 1.7), 50, 58), 18);

/** A quarter of an oval from (r0, y0) to (r1, y1), upright at its first end when `way` is 1, lying at its first end when it is −1 */
const oval = (r0, y0, r1, y1, n, way = 1) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (PI / 2) * (i / n); return way > 0 ? [r1 + (r0 - r1) * cos(a), y0 + (y1 - y0) * sin(a)] : [r0 + (r1 - r0) * sin(a),
    y1 + (y0 - y1) * cos(a)];
});

/** The outside of a bottle from the middle of its foot to its neck. foot: how much of the radius stands on the table */
function outline(k, b, { foot = 0.55, collar = 1.22, up = 1, low = 0.62 } = {}) {
  const { R, h, neck, dome } = b, n = k.fine(9, 4), r = neck * collar;
  return [[0, -h + R * 0.05], [R * foot * 0.8, -h + R * 0.05, R * 0.03], [R * foot, -h, R * 0.03],
    ...oval(R * (foot + 0.06), -h, R, -h + dome * low, n, -1),
    ...oval(R, h - dome * up, r + (R - r) * 0.13, h - dome * up * 0.075, n), [r + 0.2, h - 0.2], [r, h + neck * 0.12],
      [r, h + neck * 0.5, neck * 0.08],
    [neck, h + neck * 0.55], [neck, b.y0 + 0.4]];
}

/** What is printed round the belly, read with the bottle lying on its side: x runs down from the neck */
function around(k, b, at, draw, { sides = 2, r = b.R, from = 0 } = {}) {
  const far = r + standOff(k, r);
  for (let i = 0; i < sides; i++) {
    const a = from + (2 * PI * i) / sides; k.on({ at: [far * sin(a), at, far * cos(a)], out: [sin(a), 0, cos(a)], up: [cos(a), 0, -sin(a)] },
      () => draw(i));
  }
}

const NAMES = { co2: 'CO2', air: 'AIR', n2: 'N2' };
const litres = (spec) => `${spec.litres} l`;

/** Spun from one tube: no seam anywhere. CO2 bottles are dyed, air bottles bare with a yellow band */
function spun(k, s, b, spec) {
  const { R, h, neck } = b, co2 = spec.gas === 'co2',
    skin = s.colour ? ['anodised', s.colour] : s.look && s.look !== 'aluminium' ? stuffForLook(s.look) : SATIN;
  k.lathe(outline(k, b), skin, { crease: 32, bevel: 0.4, n: around_(k, R) });
  if (R > 30 && !co2) shoe(k, b);
  const y = -h * 0.02, wide = b.long * 0.34, high = R * 1.15, light = !!s.colour;
  if (light) around(k, b, y, () => {
    const big = min(high * 0.44, wide * 0.19), x = -wide / 2;
    const w = k.text(NAMES[spec.gas] ?? 'AIR', LIGHT, { x, y: high * 0.2, size: big, bold: true, align: 'left', roll: R, fit: wide * 0.72 });
    k.text(spec.grams ? `${spec.grams} g` : litres(spec), LIGHT,
      { x: x + w + big * 0.35, y: high * 0.2 - big * 0.2, size: big * 0.6, align: 'left', roll: R,
      fit: wide - w - big * 1.5 });
    k.panel(0, -high * 0.1, wide, high * 0.018, LIGHT, { roll: R, layer: 3 });
    if (!k.near) return;
    k.text(`${spec.bar} bar at rest. Keep below 50 °C.`, LIGHT, { x, y: -high * 0.23, size: high * 0.095, align: 'left', roll: R, fit: wide });
    k.text('Open slowly. The gas is cold.', LIGHT, { x, y: -high * 0.4, size: high * 0.095, align: 'left', roll: R, fit: wide });
    k.sign('warning', LIGHT, { x: wide / 2 - big * 0.4, y: high * 0.2, size: big * 0.86, roll: R });
  });
  else band(k, b, spec);
  collarRing(k, b);
  headOf(k, s, b, spec);
}

/** Yellow film round a bottle that has 200 bar and more in it */
function band(k, b, spec, { r = b.R, y = -b.long * 0.05, high = b.long * 0.16, colour = YELLOW } = {}) {
  k.lathe([[r - 0.2, y - high / 2], [r + 0.13, y - high / 2], [r + 0.13, y + high / 2], [r - 0.2, y + high / 2]], ['film', colour], { bevel: 0.05 });
  for (const side of [1, -1]) k.on({ at: [0, y, side * (r + 0.13 + standOff(k, r) / 2)], out: [0, 0, side], up: [0, 1, 0] }, () => {
    const w = r * 1.75, big = min(high * 0.44, w * 0.17), wrap = r + 0.13, x = -w / 2;
    const a = k.text(NAMES[spec.gas] ?? 'AIR', INK, { x, y: high * 0.12, size: big, bold: true, align: 'left', wrap });
    k.text(`${spec.bar} bar`, INK, { x: x + a + big * 0.5, y: high * 0.12, size: big, align: 'left', wrap, fit: w - a - big * 1.9 });
    k.text(`${litres(spec)}   never fill above ${spec.bar} bar`, INK, { x, y: -high * 0.29, size: big * 0.36, align: 'left', wrap, fit: w * 0.82 });
    if (k.near) k.sign('warning', INK, { x: w / 2 - big * 0.45, y: 0, size: big * 1.15, wrap });
  });
  if (k.near) for (const q of [-1, 1]) k.lathe([[r + 0.1, y + q * (high / 2 - high * 0.05) - high * 0.012],
    [r + 0.15, y + q * (high / 2 - high * 0.05)],
    [r + 0.1, y + q * (high / 2 - high * 0.05) + high * 0.012]], ['film', '#17181b'], { bevel: 0 });
}

/** Rubber boot that keeps it from rolling and ringing */
function shoe(k, b) {
  const { R, h } = b, high = b.dome * 0.95, n = k.fine(7, 3);
  k.lathe([[R * 0.3, -h - 0.4], [R * 0.62, -h - 0.4, 1], ...oval(R * 0.66, -h - 0.35, R + 0.55, -h + b.dome * 0.62, n, -1),
    [R + 0.55, -h + high, 0.5],
    [R - 0.4, -h + high]], ['rubber', '#17181a'], { crease: 32, bevel: 0.4, n: k.fine(48, 18) });
  if (!k.near) return;
  for (let i = 0; i < 3; i++) {
    const y = -h + high - 2.2 - i * 2.4; k.lathe([[R + 0.5, y - 0.6], [R + 0.95, y], [R + 0.5, y + 0.6]], ['rubber', '#17181a'],
      { bevel: 0, n: around_(k, R) });
  }
}

/** The steel ring that is screwed on the neck */
function collarRing(k, b) {
  const { neck, h, y0 } = b;
  k.lathe([[neck * 1.02, h + neck * 0.52], [neck * 1.36, h + neck * 0.52, neck * 0.05], [neck * 1.36, y0 + 0.2, neck * 0.05],
    [neck * 1.02, y0 + 0.2]],
    k.near ? { stuff: 'black-oxide', pattern: 'knurl', pitch: 1.3 } : 'black-oxide', { bevel: 0.2, n: k.fine(44, 16) });
}

// ---- wound from carbon

/*
 * Bands of carbon wound over an aluminium liner cross each other all the way up. Every place where one lies on top is a tile of its own whose
 * fibres run its way: that is what makes such a bottle glitter. (theta, t) with t = ∫ ds / r keeps the tiles alike down to the neck.
 */
function filament(k, line, bands) {
  const t = [0];
  for (let i = 1; i < line.length; i++) t.push(t[i - 1] + (2 * hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
    / (line[i][0] + line[i - 1][0]));
  const all = t.at(-1), lean = 0.8, step = (PI / bands) * lean, rows = ceil(all / step), at = (q) => {
    const x = clamp(q, 0, all); let i = 1; while (i < t.length - 1 && t[i] < x) i++;
    const f = (x - t[i - 1]) / (t[i] - t[i - 1] || 1), [a, c] = [line[i - 1], line[i]], r = a[0] + (c[0] - a[0]) * f, y = a[1] + (c[1] - a[1]) * f,
      l = hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return { r, y, dr: (c[0] - a[0]) / l, dy: (c[1] - a[1]) / l };
  };
  // smooth normals: the slope is taken a little to both sides
  const place = (q) => {
    const p = at(q), a = at(q - step * 0.7), c = at(q + step * 0.7), l = hypot(c.r - a.r, c.y - a.y) || 1;
    return { ...p, dr: (c.r - a.r) / l, dy: (c.y - a.y) / l };
  };
  const levels = Array.from({ length: rows + 3 }, (_, i) => place((i - 1) * step)),
    shades = [0, 1, 2, 3].map((i) => ({ stuff: 'carbon', colour: [0.028 + i * 0.006, 0.029 + i * 0.006, 0.031 + i * 0.006] }));
  const corner = (row, a, way) => {
    const p = levels[clamp(row + 1, 0, levels.length - 1)], c = cos(a), q = sin(a), up = way * 0.78, side = 0.62;
    // the band's own direction: some way round, some way up
    k.corner(p.r * c, p.y, p.r * q, p.dy * c, -p.dr, p.dy * q, a * p.r, p.y, -q * side + p.dr * c * up, p.dy * up, c * side + p.dr * q * up, 0);
    return k.pile.n - 1;
  };
  for (let row = 0; row <= rows; row++) for (let i = 0; i < bands; i++) {
    const a = ((2 * i + (row % 2)) * PI) / bands, d = PI / bands, way = row % 2 ? 1 : -1;
    k.start(shades[floor(hash(row * 31 + i) * 3.99)], 4, 2);
    const low = corner(row - 1, a, way), right = corner(row, a + d, way), high = corner(row + 1, a, way), left = corner(row, a - d, way);
    k.tri(low, high, right); k.tri(low, left, high);
  }
}

function wound(k, s, b, spec) {
  const { R, h, neck, dome } = b, n = k.fine(12, 7), r = neck * 1.42, big = R > 50, skin = R - 0.05,
    line = [...oval(R * 0.30, -h + R * 0.03, skin, -h + dome * 0.95, n, -1),
      ...Array.from({ length: 5 }, (_, i) => [skin, -h + dome * 0.95 + ((2 * h - dome * 1.95) * (i + 1)) / 6]),
      ...oval(skin, h - dome, r, h - dome * 0.02, n)];
  filament(k, line, k.fine(big ? 24 : 25, 10));
  // the liner comes out at both ends
  k.lathe([[0, -h + 0.6], [R * 0.16, -h + 0.6], [R * 0.24, -h, 0.5], [R * 0.31, -h + R * 0.035, 0.4]], 'aluminium', { bevel: 0.3 });
  k.lathe([[r + 0.4, h - dome * 0.05], [r + 0.2, h + 0.4, 0.5], [neck * 1.24, h + neck * 0.16, 0.5], [neck * 1.24, h + neck * 0.5],
    [neck, h + neck * 0.55], [neck, b.y0 + 0.4]],
    'aluminium', { bevel: 0.3 });
  // rings wound straight round where the domes begin: they hold the turns that would slip
  const hoop = big ? 9 : 6;
  for (const y of [-h + dome * 0.95, h - dome - hoop]) k.lathe([[R - 0.3, y], [R + 0.16, y], [R + 0.16, y + hoop], [R - 0.3, y + hoop]],
    { stuff: 'carbon', colour: [0.05, 0.051, 0.055], pattern: 'strands', pitch: 0.55, param: 0.9 }, { bevel: 0, n: around_(k, R) });
  if (big) { shoe(k, b); shoulder(); }
  label();
  collarRing(k, b);
  headOf(k, s, b, spec);

  /** Printed on paper that lies under the last layer of resin */
  function label() {
    const long = 2 * h - dome * 1.95 - 2 * hoop - 6, w = min(long, R * 2.2), high = R * 1.5, at = (-h + dome * 0.95 + h - dome) / 2;
    around(k, b, at, () => {
      k.panel(0, 0, w, high, ['mask', '#e8e6dc'], { roll: R, layer: 1 });
      k.panel(-w / 2 + w * 0.05, 0, w * 0.1, high, ['mask', YELLOW], { roll: R, layer: 2 });
      const x = -w / 2 + w * 0.15, room = w * 0.8, t = min(high * 0.24, w * 0.15);
      k.text(`${spec.bar} bar`, INK, { x, y: high * 0.27, size: t, bold: true, align: 'left', roll: R, fit: room * 0.8 });
      k.text(`${litres(spec)}   ${NAMES[spec.gas] ?? 'AIR'}   ${Math.round(spec.freeLitres)} l free`, INK,
        { x, y: high * 0.02, size: t * 0.5, align: 'left', roll: R, fit: room });
      if (!k.near) return;
      k.text('Carbon wound over aluminium. Do not grind, drill or heat.', INK,
        { x, y: -high * 0.17, size: t * 0.3, align: 'left', roll: R, fit: room });
      k.text('Look for cut fibres before every filling.', INK, { x, y: -high * 0.28, size: t * 0.3, align: 'left', roll: R, fit: room });
      k.sign('warning', INK, { x: w / 2 - t * 0.75, y: high * 0.27, size: t * 1.05, roll: R });
      k.panel(x + room / 2, -high * 0.36, room, high * 0.012, INK, { roll: R, layer: 3 });
    }, { r: R - 0.03 });
  }

  function shoulder() {
    const y = h - dome * 0.9, m = k.fine(5, 3), stuff = ['polyurethane', '#d08a10'];
    k.lathe([[R - 0.4, y], [R + 0.55, y, 0.5], ...oval(R + 0.55, y + 1.5, R * 0.60, h - dome * 0.10, m), [R * 0.56, h - dome * 0.16]], stuff,
      { crease: 32, bevel: 0.4, n: around_(k, R) });
  }
}

// ---- for shop air

/** Low pressure. Small ones have rolled-in ends, large ones are welded from a tube and two pressed bowls */
function reservoir(k, s, b, spec) {
  const weld = s.colour ? ['paint', s.colour] : { stuff: 'aluminium', gloss: 0.25 };
  const { R, h, neck, dome } = b, welded = R >= 38, skin = s.colour ? ['paint', s.colour] : s.look && s.look !== 'aluminium' ? stuffForLook(s.look)
    : welded ? SATIN : { stuff: 'stainless', gloss: -0.25 }, n = k.fine(9, 4), up = welded ? dome * 0.72 : dome * 0.42;
  const top = [...oval(R, h - up, neck * 1.7, h - up * 0.1, n), [neck * 1.5, h]], foot = welded ? -h + neck * 0.4 : -h,
    low = [[0, foot], [neck * 1.5, foot], ...oval(neck * 1.7, foot + up * 0.06, R, -h + up, n, -1)];
  if (welded) {
    k.lathe([...low, [R - 0.1, -h + up + 4], [R - 0.1, h - up - 4], ...top], skin, { crease: 32, bevel: 0.3, n: around_(k, R) });
    for (const y of [-h + up + 5, h - up - 5]) bead(k, R - 0.2, y, 6.4, 1.15, weld);
    if (k.near) seam();
  } else {
    // the tube's edge is rolled over the bowl in a round lip
    const lip = (y, way) => [[R - 0.25, y - way * 4.4], [R - 0.9, y - way * 3.4], [R, y - way * 2.2], [R, y - way * 0.3], [R - 0.8, y + way * 0.5],
      [R - 1.8, y - way * 0.2]];
    k.lathe([[0, -h + up * 0.45], [R * 0.5, -h + up * 0.45], [R - 2.6, -h + up * 0.95], [R - 1.8, -h + up + 0.2],
      ...(k.near ? lip(-h + up, -1).reverse() : [[R, -h + up]]),
      [R - 0.25, -h + up + 8], [R - 0.25, h - up - 8],
      ...(k.near ? lip(h - up, 1) : [[R, h - up]]), [R - 2.6, h - up * 0.95], [R * 0.6, h - up * 0.45], [neck * 1.5, h - up * 0.3],
        [neck * 1.5, h]], skin, { crease: 40, bevel: 0.3 });
    k.lathe([[0, -h], [neck * 1.2, -h, 0.5], [neck * 1.2, -h + up * 0.5]], 'brass', { bevel: 0.3, n: k.fine(6, 6), crease: 10 });
  }
  if (welded) k.on({ at: [0, foot, 0], out: [0, -1, 0] }, () => plug(k, neck * 1.7, { stuff: 'brass', out: neck * 0.36 }));
  k.lathe([[neck * 1.05, h - 1], [neck * 1.55, h - 1], [neck * 1.55, h + neck * 0.42, 0.6], [neck, h + neck * 0.42], [neck, b.y0 + 0.4]],
    welded ? 'aluminium' : 'brass', { bevel: 0.3 });
  if (welded) bead(k, neck * 1.55, h - 0.3, 3.4, 1.1, weld);
  sticker();
  // a tee with the hose on one side and the gauge on the other
  const { half, y0, y1, mid } = b;
  k.prism(hex(half * 1.86), y0, y0 + neck * 0.7, 'brass', { bevel: 0.5, corner: 0.3 });
  k.lathe([[neck * 0.9, y0 + neck * 0.6], [neck * 0.9, y1 - neck * 0.55], [neck * 0.75, y1 - neck * 0.5]], 'brass', { bevel: 0.4 });
  k.rod(neck * 0.82, -half, half, 'brass', { axis: 'x', u: mid, v: 0, bevel: 0.4 });
  for (const x of [1, -1]) k.on({ at: [x * half, mid, 0], out: [x, 0, 0], up: [0, 1, 0] },
    () => k.prism(hex(neck * 1.7), -neck * 0.35, 0.1, 'brass', { bevel: 0.4 }));
  k.on({ at: [0, y1 - neck * 0.55, 0], out: [0, 1, 0] }, () => {                // a safety valve that lifts before the tank does
    k.prism(hex(neck * 1.3), 0, neck * 0.22, 'brass', { bevel: 0.3 });
    k.rod(neck * 0.5, neck * 0.2, neck * 0.42, 'brass', { bevel: 0.3 });
    k.tube(neck * 0.36, neck * 0.22, neck * 0.42, neck * 0.55, 'stainless', { bevel: 0.15 });
  });
  k.on({ at: [half, mid, 0], out: [1, 0, 0] }, () => pushIn(k, b.tip - half, { flats: min(12, neck * 1.7), foot: 'brass' }));
  dialOn(k, b, spec);

  function seam() {                                         // the tube itself was a sheet once
    const a = -h + up + 7.5, z = h - up - 7.5;
    k.on({ at: [-R, 0, 0], out: [-1, 0, 0], up: [0, 1, 0] },
      () => k.panel(0, (a + z) / 2, 1.8, z - a, { stuff: 'aluminium', gloss: -0.35 }, { wrap: R, layer: 1 }));
  }

  function sticker() {
    const w = min((h - up) * 1.35, R * 2.4), high = R * 1.05;
    around(k, b, 0, () => {
      const r = welded ? R : R - 0.25;
      k.panel(0, high * 0.17, w, high * 0.66, ['film', '#1f4f8a'], { roll: r, layer: 1 });
      k.panel(0, -high * 0.33, w, high * 0.34, ['film', '#ecebe4'], { roll: r, layer: 1 });
      const x = -w / 2 + w * 0.06, t = min(high * 0.32, w * 0.16);
      k.text(litres(spec), LIGHT, { x, y: high * 0.16, size: t, bold: true, align: 'left', roll: r });
      k.text('AIR', LIGHT, { x: w / 2 - w * 0.06, y: high * 0.16, size: t, align: 'right', roll: r });
      k.text(`fill ${spec.bar} bar   max ${spec.maxBar} bar`, INK,
        { x, y: -high * 0.33, size: high * 0.13, align: 'left', roll: r, fit: w * 0.72, bold: true });
      if (k.near) k.sign('warning', INK, { x: w / 2 - high * 0.2, y: -high * 0.33, size: high * 0.24, roll: r });
    }, { r: welded ? R : R - 0.25 });
  }
}

// ---- the smallest

/** A throw-away steel cartridge, screwed neck first into a piercer */
function cartridge(k, s, b, spec) {
  const { R, h, neck, y0, y1, half, mid } = b, n = k.fine(9, 4), skin = s.colour ? ['paint', s.colour] : 'zinc', shoulder = R * 1.35;
  k.lathe([[0, -h], ...oval(0.01, -h, R, -h + R * 0.72, n, -1), ...oval(R, h - shoulder, neck * 0.92, h - neck * 0.2, n), [neck * 0.8, h],
    [neck * 0.8, y0 + 1]], skin,
    { crease: 40, bevel: 0.3 });
  const r = R + 0.02, w = (2 * h - shoulder - R * 0.7) * 0.86, y = (-h + R * 0.72 + h - shoulder) / 2;
  around(k, b, y, () => {
    const blue = ['ink', '#17407c'], x = -w / 2, high = R * 1.4;
    const a = k.text('CO2', blue, { x, y: high * 0.16, size: high * 0.34, bold: true, align: 'left', roll: r });
    k.text(`${spec.grams ?? ''} g`, blue, { x: x + a + high * 0.2, y: high * 0.16, size: high * 0.34, align: 'left', roll: r,
      fit: w - a - high * 0.6 });
    k.text(`${spec.bar} bar. Pierce once, use at once. Do not heat.`, blue,
      { x, y: -high * 0.18, size: high * 0.12, align: 'left', roll: r, fit: w });
    k.panel(0, -high * 0.33, w, high * 0.03, blue, { roll: r, layer: 3 });
  }, { r });
  // the piercer: knurled collar, body, thumb screw that drives the needle
  k.lathe([[neck, h - neck * 1.1], [half * 1.04, h - neck * 1.1, 0.5], [half * 1.04, y0 - 0.3, 0.5], [neck, y0 - 0.3]],
    k.near ? { stuff: BLACK[0], colour: '#8e1f1a', pattern: 'knurl', pitch: 1.05 }
    : ['anodised-matt', '#8e1f1a'], { bevel: 0.35 });
  k.lathe([[neck * 0.9, y0 - 0.4], [half, y0 - 0.4, 0.4], [half, mid + neck * 0.95, 0.6], [half * 0.72, mid + neck * 1.0],
    [half * 0.72, y1 - neck * 0.62]], BLACK, { bevel: 0.3 });
  k.move(0, y1 - neck * 0.62, 0, () => k.prism(scallops(8, half * 0.95, 0.9, k.fine(5, 2)), 0, neck * 0.62, 'brass', { bevel: 0.4, crease: 60 }));
  if (k.near) k.on({ at: [0, y1, 0], out: [0, 1, 0] }, () => {
    k.arcText('PIERCE', 'brass', { r: half * 0.56, size: 1.25, how: 'engraved' }); k.sign('turn', 'brass', { size: half * 0.6, how: 'engraved' });
  });
  k.on({ at: [half * 0.9, mid, 0], out: [1, 0, 0] }, () => pushIn(k, b.tip - half * 0.9, { flats: 10, metal: true }));
  dialOn(k, b, spec);
}

// ---- pressed from a soda bottle

function soda(k, s, b, spec) {
  const { R, h, neck, y0, y1, mid, half } = b, glass = { stuff: 'clear', colour: s.colour ?? '#6fa56b', param: 0.34 }, n = k.fine(8, 4), feet = 5,
    lab = [-h * 0.34, h * 0.24], inn = 0.7;
  // the foot has five toes, so that it stands although it wants to be a ball
  const rows = k.fine(9, 5), around_ = feet * k.fine(10, 6);
  const at = (i, j) => {
    const t = j / rows, a = (2 * PI * i) / around_, toe = max(0, cos((feet * a))) ** 0.7, r = R * sin((PI / 2) * min(1, t * 1.02)) ** 0.8,
      ball = R * 0.62 * (1 - cos((PI / 2) * t)), out = sin(PI * clamp((t - 0.12) / 0.8)) ** 0.8,
        y = -h + ball * (1 - 0.92 * toe * out) + (1 - toe) * out * 1.4 + 1.6 * (1 - t) * (1 - t);
    return [r * cos(a), y, r * sin(a)];
  };
  mesh(at, around_, rows, glass);
  k.lathe([[R, -h + R * 0.62], [R, lab[0] - 2, 1], [R - inn, lab[0]], [R - inn, lab[1]], [R, lab[1] + 2, 1], [R, lab[1] + 5],
    ...oval(R, lab[1] + 6, neck * 1.28, h - 6.5, n + 3), [neck * 1.24, h - 3]], glass, { crease: 40, bevel: 0.3 });
  k.tube(neck * 1.62, neck * 1.1, h - 3, h - 1.6, glass, { bevel: 0.4 });          // the ring it is held by when it is blown
  // label, a strip of printed film with its ends glued over each other
  const [a0, a1] = [lab[0] + 0.6, lab[1] - 0.6], r = R - inn + 0.12, long = a1 - a0;
  for (const [y, z, colour] of [[a0, a0 + long * 0.22, '#f3e9d2'], [a0 + long * 0.22, a1, '#e4572e']]) k.lathe([[r - 0.12, y], [r, y], [r, z],
    [r - 0.12, z]],
    ['film', colour], { bevel: 0 });
  for (const side of [1, -1]) k.on({ at: [0, (a0 + a1) / 2, side * (r + standOff(k, r))], out: [0, 0, side], up: [0, 1, 0] }, () => {
    for (let i = 0; i < k.fine(22, 7); i++) {                                 // bubbles
      const x = (hash(i * 3 + 1) - 0.5) * r * 2.9, y = -long * 0.2 + hash(i * 3 + 2) * long * 0.62, size = long * (0.03 + 0.09 * hash(i * 3 + 3));
      if (Math.abs(x) > r * 0.92 || Math.abs(y - long * 0.12) > long * 0.2) k.sign(hash(i) > 0.4 ? 'dot' : 'ring', ['film', '#f6b04a'],
        { x, y, size, wrap: r, layer: 1 });
    }
    k.text('SODA', ['film', '#f8f2e2'], { y: long * 0.12, size: long * 0.26, bold: true, wrap: r, space: 0.6, fit: r * 1.8 });
    k.text(`ORANGE   ${spec.litres} l`, ['film', '#8c2f14'], { y: -long * 0.33, size: long * 0.085, wrap: r, bold: true });
    if (k.near) k.sign('recycle', ['film', '#8c2f14'], { x: r * 1.15, y: -long * 0.34, size: long * 0.15, wrap: r });
  });
  // what the builder wrote on it
  if (k.near) k.on({ at: [0, lab[1] + 9, 0] }, () => {
    const q = 1.2, c = R * 0.985; k.on({ at: [c * sin(q), 0, c * cos(q)], out: [sin(q), 0.13, cos(q)], up: [0, 1, 0], turn: 4 }, () => {
      k.panel(0, 0, R * 0.95, 9, ['paper', '#e2cf9a'], { wrap: R, layer: 1 });
      k.text(`${spec.bar} BAR`, ['ink', '#1c2b57'], { size: 4.6, wrap: R, bold: true, y: 0.2 });
    });
  });
  // thread, cap with a tyre valve through it, a brass tee
  k.lathe([[neck * 1.02, h - 1.6], [neck * 1.02, h + neck * 0.4]], { ...glass, param: 0.5 }, { bevel: 0 });
  const cap = ['nylon', '#2a63c0'], ribs = k.fine(48, 0), out = neck * 1.36;
  if (ribs) k.prism(scallops(ribs, out, 0.45, 2), h - 1.2, y0 + neck * 0.34, cap, { bevel: 0.5, crease: 60 });
  else k.rod(out - 0.2, h - 1.2, y0 + neck * 0.34, cap, { bevel: 0.5 });
  k.tube(out + 0.15, neck, h - 2.2, h - 1.35, cap, { bevel: 0.2 });
  const foot = y0 + neck * 0.34;
  k.on({ at: [0, foot, 0], out: [0, 1, 0] }, () => {
    k.rod(neck * 0.95, 0, 0.8, ['rubber', '#141416'], { bevel: 0.3 }); k.prism(hex(neck * 1.5), 0.8, neck * 0.5, 'brass', { bevel: 0.4 }); });
  k.rod(neck * 0.52, foot, y1 - neck * 0.5, 'brass', { bevel: 0.3 });
  k.rod(neck * 0.62, -half, half, 'brass', { axis: 'x', u: mid, v: 0, bevel: 0.5 });
  k.on({ at: [0, y1 - neck * 0.5, 0], out: [0, 1, 0] }, () => {                // dust cap of the valve it is pumped up by
    k.prism(scallops(12, neck * 0.42, 0.35, k.fine(4, 1)), 0, neck * 0.5, ['nylon-glass', '#16171a'], { bevel: 0.5, crease: 60 });
  });
  k.on({ at: [half * 0.94, mid, 0], out: [1, 0, 0] }, () => pushIn(k, b.tip - half * 0.94, { flats: 10, foot: 'brass' }));
  dialOn(k, b, spec);

  /** Any surface over i round and j out, with normals from its neighbours */
  function mesh(f, nu, nv, stuff) {
    k.start(stuff, (nu + 1) * (nv + 1), nu * nv * 2); const first = k.pile.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = f(i % nu, j), a = f((i + 1) % nu, max(j, 0.4)), c = f((i + nu - 1) % nu, max(j, 0.4)), d = f(i % nu, min(nv, j + 0.5)),
        e = f(i % nu, max(0, j - 0.5)),
        u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v = [d[0] - e[0], d[1] - e[1], d[2] - e[2]],
        x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...x) || 1;
      if (j === 0) { x[0] = 0; x[1] = -1; x[2] = 0; } else { x[0] /= l; x[1] /= l; x[2] /= l; }
      k.corner(...p, ...x, i, j, 1, 0, 0, 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = first + j * (nu + 1) + i, c = a + nu + 1; k.tri(a, a + 1, c + 1); k.tri(a, c + 1, c); }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// What is screwed on top

/** The gauge looks to −X. In the frame of the catalogue: from 1.1 to 1.7 necks out */
function dialOn(k, b, spec) {
  const r = b.neck * 0.95, foot = b.neck * 0.95;
  k.on({ at: [-foot, b.mid, 0], out: [-1, 0, 0], up: [0, 1, 0] }, () => {
    k.rod(b.neck * 0.45, -b.neck * 0.2, b.neck * 0.3, 'brass', { bevel: 0.2 });
    k.move(0, 0, b.neck * 0.13, () => gauge(k, r, b.neck * 0.62,
      { work: spec.bar, at: spec.bar > 16 ? spec.bar : 0, limit: min(spec.maxBar ?? spec.bar * 1.6, spec.bar * 1.6) * 0.8 }));
  });
}

/** Valve of a bottle: CO2 has a brass one with a handwheel, air a black block with a filling nipple */
function headOf(k, s, b, spec) {
  const { neck, y0, y1, mid, half } = b, co2 = spec.gas === 'co2', body = co2 ? 'brass' : BLACK, top = y1 - neck * 0.95, m = neck;
  if (co2) {
    k.prism(hex(half * 1.8), y0, y0 + m * 0.42, body, { bevel: 0.5, corner: 0.4 });
    k.lathe([[m * 0.95, y0 + m * 0.4], [m * 0.95, y0 + m * 0.5, 0.3], [half * 0.98, mid - m * 0.62, 0.8], [half * 0.98, mid + m * 0.55, 0.9],
      [m * 0.78, top - m * 0.05, 0.4], [m * 0.78, top + m * 0.12]],
      body, { bevel: 0.4, n: k.fine(44, 14) });
  } else {
    if (!k.near) k.lathe([[half, y0], [half, top, 0.8], [m * 0.78, top], [m * 0.78, top + m * 0.12]], body, { bevel: 0, n: 14 });
    else k.lathe([[m, y0], [half, y0, 0.8], [half, y0 + m * 0.26, 0.8], [half * 0.93, y0 + m * 0.34, 0.2], [half * 0.93, y0 + m * 0.4, 0.2],
      [half, y0 + m * 0.48, 0.8], [half, top, 1], [m * 0.78, top], [m * 0.78, top + m * 0.12]],
      body, { bevel: 0.25, n: 36 });
  }
  // flat seats where things are screwed into it
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.on({ at: [x * half * 0.9, mid, z * half * 0.9], out: [x, 0, z], up: [0, 1, 0] },
    () => k.rod(m * 0.7, -m * 0.2, half * 0.1, body, { bevel: 0.7, n: k.fine(32, 10), ends: [false, true] }));
  k.on({ at: [half, mid, 0], out: [1, 0, 0] }, () => pushIn(k, b.tip - half, { flats: min(14, m * 1.2), metal: true }));
  dialOn(k, b, spec);
  k.on({ at: [0, mid, half], out: [0, 0, 1], up: [0, 1, 0] }, () => (co2 ? disc() : nipple()));
  k.on({ at: [0, mid, -half], out: [0, 0, -1], up: [0, 1, 0] }, disc);
  wheel();

  /** A foil disc that bursts before the bottle does, under a drilled screw */
  function disc() {
    k.prism(hex(m * 0.86), 0, m * 0.24, co2 ? 'stainless' : 'brass', { bevel: 0.3, corner: 0.2 });
    k.rod(m * 0.3, m * 0.2, m * 0.42, co2 ? 'stainless' : 'brass', { bevel: 0.25 });
    if (k.near) { k.move(0, 0, m * 0.42, () => hole(k, m * 0.2)); hole(k, m * 0.12, { at: [m * 0.3, 0, m * 0.32], out: [1, 0, 0] }); }
  }

  /** Quick coupling: the groove is what the filling hose holds on to */
  function nipple() {
    const l = min(m * 1.15, b.R - half - 0.5), r = m * 0.34;
    if (l < 3) { disc(); return; }
    if (!k.near) { k.rod(r, 0, l, 'stainless', { bevel: 0, n: 10 }); return; }
    k.prism(hex(m * 0.86), 0, l * 0.26, 'stainless', { bevel: 0.3, corner: 0.2 });
    k.lathe([[r, l * 0.24], [r, l * 0.52, 0.2], [r * 0.72, l * 0.58, 0.2], [r * 0.72, l * 0.7, 0.2], [r, l * 0.76, 0.2], [r * 0.94, l, 0.3],
      [r * 0.4, l]], 'stainless', { bevel: 0.2 });
    k.shade(0.3, () => k.rod(r * 0.42, l - 0.05, l + 0.02, 'dark', { bevel: 0 }));
  }

  function wheel() {
    const grip = co2 ? ['abs', '#1b1c1f'] : ['anodised-matt', spec.bar >= 300 ? '#a5201a' : '#2456a6'], r = half * 0.98, lo = top + m * 0.1,
      n = co2 ? 7 : 12;
    k.prism(scallops(n, r, co2 ? r * 0.12 : r * 0.07, k.fine(6, 2)), lo, y1 - (co2 ? 0 : m * 0.06), grip, { bevel: min(1, m * 0.09), crease: 60 });
    k.on({ at: [0, y1 - (co2 ? 0 : m * 0.06), 0], out: [0, 1, 0] }, () => {
      if (!k.near) return;
      const t = m * 0.17; k.arcText('OPEN', LIGHT, { r: r * 0.68, size: t, angle: 90, bold: true });
      k.arcText('SHUT', LIGHT, { r: r * 0.68, size: t, angle: -90, inside: true, bold: true });
      screw(k, m > 11 ? 4 : 2.5, { at: [0, 0, 0.02], head: 'flat', stuff: 'stainless' });
    });
  }
}
