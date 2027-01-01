// Batteries: lithium polymer packs, packs of round cells, bare cells, and whatever somebody wired up in the workshop. See README.md and power.js.
import { circle, clamp, rect } from './kit.js';
import { joint, lead } from './bits.js';
import { BLACK, KAPTON, RED, blend, figure, lightness, shadeOf, skin, softRect, steps } from './power-common.js';

const { PI, abs, atan2, cos, floor, hypot, max, min, round, sin } = Math;
const THIN = ['#c9c7bf', '#d8b11f', '#2b7d46', '#2b57b0', '#c46a1c'];             // the wires between the first and the last of a balance plug

const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
const homemade = (entry) => /Made in the workshop/.test(entry.say ?? '');
/** What cable of this outside diameter is called */
export const gaugeOf = (od) => [[2.3, 18], [2.9, 16], [3.4, 14], [4.8, 12], [6, 10], [7.4, 8], [9, 6]].find(([d]) => od < d)?.[1] ?? 4;

/** Film and accent of a pack by its number of cells, so that one can tell them apart on the shelf */
const LINES = { 3: ['#0f4f4a', '#9fd8b4'], 4: ['#1d3c8c', '#f0762b'], 6: ['#1a1b1f', '#f06a1d'], 8: ['#43276f', '#f2b42c'],
  10: ['#7d1b20', '#f0e6d2'], 12: ['#2a2c32', '#f2b31a'] };
const lineOf = (cells) => LINES[cells] ?? LINES[[3, 4, 6, 8, 10, 12].reduce((a, b) => (abs(b - cells) < abs(a - cells) ? b : a))];

/*
 * A balance lead: one thin wire for every cell and one more, side by side out of x0 into a white plug at px. y, z: its middle
 */
function balanceLead(k, { x0, px, y: py, z, cells, wide, tape = true }) {
  const count = cells + 1, pitch = (wide - 2) / max(1, count - 0.4), d = min(1.3, pitch * 0.92), white = ['nylon', '#ece8da'],
    at = (i) => py + (i - (count - 1) / 2) * pitch;
  if (k.near) for (let i = 0; i < count; i++) {
    const y = at(i), colour = i === count - 1 ? BLACK : i === 0 ? RED : THIN[(i - 1) % 5], squeeze = py + (y - py) * 0.82;
    k.pipe([[x0 - 1, squeeze, z + 0.5], [x0 + 1.5, squeeze, z + 0.5], [px - 1.6, y, z + 0.7], [px + 1.4, y, z + 0.7]], d / 2,
      ['silicone', colour], { sides: count > 9 ? 7 : 9, step: 1.4, ends: 'none' });
  } else k.block([x0 - 1, py - (wide / 2) * 0.84, z + 0.7 - d / 2], [px + 1, py + (wide / 2) * 0.84, z + 0.7 + d / 2], ['silicone', '#77736a'],
    { bevel: 0, axis: 'x' });
  if (k.near && tape) k.block([x0 - 0.4, py - wide * 0.44, z - 0.5], [x0 + 0.9, py + wide * 0.44, z + 1.6], ['tape', '#b9801a'],
    { axis: 'x', bevel: 0.4 });
  k.prism([rect(wide, 4.6, py, z + 0.7), ...(k.near ? steps(count, (i) => rect(pitch * 0.62, 1.9, at(i), z + 0.5)) : [])], px, px + 5, white,
    { axis: 'x', bevel: 0.2, crease: 40 });
  if (!k.near) return;
  k.block([px, py - wide / 2 - 0.35, z - 1.0], [px + 0.9, py + wide / 2 + 0.35, z + 2.4], white, { axis: 'x', bevel: 0.15 });
  for (let i = 0; i < count; i++) k.block([px + 1.6, at(i) - pitch * 0.2, z + 2.75], [px + 5.02, at(i) + pitch * 0.2, z + 3.18], white,
    { bevel: 0.08 });
  k.shade(0.3, () => k.block([px + 1.2, py - wide / 2 + 0.5, z - 1.2], [px + 1.5, py + wide / 2 - 0.5, z + 2.6], ['dark'], { bevel: 0 }));
}

// ---------------------------------------------------------------------------------------------------------------

/** A lithium polymer pack: cells side by side in a printed film, taped ends, main leads, balance plug. As core/catalog/forms/electrics.js has it */
export function softpack(k, s, entry) {
  const { l, w, h } = s, spec = entry.spec ?? {}, n = min(12, s.cells), each = h / n, Y = w / 2, Z = h / 2, own = homemade(entry),
    dent = min(0.9, each * 0.12), cells = spec.cells ?? s.cells, [line, accent] = lineOf(cells),
    base = s.colour ?? (own ? '#1f2f6b' : line), film = ['film', base], body = l / 2 - 0.9,
    corner = min(3, each * 0.42), top = Z, light = lightness(base) > 0.5 ? ['ink', '#17181c'] : ['ink', '#f1efe8'];
  wrapping();
  ends();
  mainLeads();
  balanceLead(k, { x0: l / 2, px: l / 2 + max(10, s.lead * 3.5) * 0.75, y: -w / 2 + min(w * 0.45, 3 + s.cells * 2.5) / 2 + 1, z: h * 0.1,
    cells, wide: min(w * 0.45, 3 + s.cells * 2.5) });
  if (own) madeHere(); else { print(); sides(); underside(); }

  function wrapping() {                                      // every cell bulges a little, the film dips between them
    const side = [[Y, -Z, corner]];
    for (let i = 1; i < n; i++) {
      const z = -Z + i * each, d = each * 0.2;
      side.push([Y, z - d * 1.5], [Y - dent * 0.35, z - d * 0.6], [Y - dent, z], [Y - dent * 0.35, z + d * 0.6], [Y, z + d * 1.5]);
    }
    side.push([Y, Z, corner]); const outline = [...side, ...side.map(([y, z, r]) => (r ? [-y, z, r] : [-y, z])).reverse()];
    k.prism(outline, -body, body, film, { axis: 'x', bevel: min(1.1, each * 0.2), crease: 70, grain: 'along' });
  }

  // a board of glass fibre over the welded tabs, held by tape that goes round the pack
  function ends() {
    for (const side of [-1, 1]) {
      const at = (d) => side * (l / 2 - d), box = (d0, d1, y, z, stuff, more) => k.block([min(at(d0), at(d1)), -y, -z],
        [max(at(d0), at(d1)), y, z], stuff, { axis: 'x', ...more });
      box(0.7, 3, Y * 0.93, h * 0.455, ['tape', '#a9680f'], { bevel: 0.6, corner: min(2.4, each * 0.3) });
      k.on({ at: [at(0.7), 0, 0], out: [side, 0, 0], up: [0, 0, 1] }, () => {
        if (!k.near) return;
        // the board shows through
        k.panel(0, h * 0.03, w * 0.8, h * 0.52, ['tape', '#8d5b18'], { layer: 0.4, round: 1.5 });
        // a second strip, laid by hand
        k.turned('z', side * 1.6, () => {
          k.panel(0, h * 0.17, w * 0.9, h * 0.42, ['tape', '#bd7a14'], { layer: 1 });
          for (const y of [-0.04, 0.38]) k.panel(0, h * y, w * 0.9, 0.14, ['tape', '#e2b04a'], { layer: 2 });
        });
      });
      // the film ends in a lip that has curled round the edge
      const lip = (inn) => {
        const [a, b] = [Y - 0.55 - inn, Z - 0.55 - inn]; return [[a, -b, corner], [a, b, corner], [-a, b, corner], [-a, -b, corner]];
      };
      k.prism([lip(0), lip(1.15)], min(at(0.05), at(1.6)), max(at(0.05), at(1.6)), film, { axis: 'x', bevel: 0.5 });
    }
  }

  function mainLeads() {
    const tips = entry.ports.out.padsAt, od = s.lead;
    tips.forEach((tip, i) => {
      const x = l / 2 - 1;
      lead(k, [[x, tip[1], tip[2]], [x + 3, tip[1], tip[2]], [(x + tip[0]) / 2 + 1, tip[1], tip[2]], tip], od, i ? BLACK : RED,
        { strip: od * 1.2, smooth: false, print: tip[0] - x > 12 ? `${gaugeOf(od)} AWG` : null });
      k.on({ at: [l / 2 - 0.75, tip[1], tip[2]], out: [1, 0, 0] },
        () => k.lathe([[od * 0.5, 0], [od * 0.86, 0], [od * 0.68, 0.5], [od * 0.6, 1.2], [od * 0.6, 3], [od * 0.5, 3.1]], ['shrink', '#151517'],
        { bevel: 0.2, crease: 50 }));
    });
  }

  // The print on the film: what the catalogue says, large. Small packs are made to be fast, middle ones to last, the big ones to be respected
  function print() {
    const mah = round((spec.Ah ?? 0) * 1000), L = 2 * body - 4, W = w - corner * 2 - 0.6, volts = `${figure(spec.volts)} V`,
      small = `Lithium polymer, ${figure(spec.Wh)} Wh. Charge and balance to 4.20 V per cell.`;
    k.on({ at: [0, 0, top], out: [0, 0, 1], up: [0, 1, 0] }, () => (mah <= 1300 ? race : mah <= 3500 ? work : heavy)());

    function race() {                                        // slanted stripes, capacity as large as it will go
      const big = min(W * 0.3, L * 0.15), field = ['film', shadeOf(base, lightness(base) < 0.14 ? 2.1 : 0.42)], hot = ['film', accent];
      k.flat([[-L / 2, -W / 2], [L * 0.05, -W / 2], [L * 0.22, W / 2], [-L / 2, W / 2]], field, { layer: 1 });
      k.flat([[L * 0.07, -W / 2], [L * 0.105, -W / 2], [L * 0.275, W / 2], [L * 0.24, W / 2]], hot, { layer: 1 });
      k.flat([[L * 0.12, -W / 2], [L * 0.128, -W / 2], [L * 0.298, W / 2], [L * 0.29, W / 2]], light, { layer: 1 });
      const x = -L / 2 + big * 0.35, wide = L * 0.55, a = k.text(`${mah}`, light, { x, y: W * 0.2, size: big, bold: true, align: 'left',
        fit: wide * 0.72 });
      k.text('mAh', light, { x: x + a + big * 0.18, y: W * 0.2 - big * 0.27, size: big * 0.44, align: 'left' });
      const b = k.text(volts, light, { x, y: -W * 0.13, size: big * 0.62, align: 'left', bold: true });
      k.text(`${spec.C}C`, hot, { x: x + b + big * 0.4, y: -W * 0.13, size: big * 0.62, align: 'left', bold: true, fit: wide * 0.9 - b });
      k.text(small, light, { x, y: -W * 0.36, size: max(0.8, big * 0.17), align: 'left', fit: wide * 0.86 });
      k.text(`${cells}S`, light, { x: L * 0.5 - big * 0.2, y: W * 0.12, size: min(W * 0.42, L * 0.16), bold: true, align: 'right',
        fit: L * 0.22 });
      signs(L * 0.5 - big * 0.45, -W * 0.33, big * 0.6);
    }
    function work() {                                        // a block with the number of cells, then one long line
      const wide = min(L * 0.24, W * 1.15), x0 = -L / 2, big = min(W * 0.36, L * 0.085), x = x0 + wide + big * 0.6, hot = ['film', accent],
        on = ['ink', lightness(accent) > 0.45 ? '#15161a' : '#f4f1e9'];
      k.flat([[x0, -W / 2], [x0 + wide, -W / 2], [x0 + wide, W / 2], [x0, W / 2]], hot, { layer: 1 });
      k.text(`${cells}S`, on, { x: x0 + wide / 2, y: W * 0.1, size: min(W * 0.46, wide * 0.42), bold: true, fit: wide * 0.8 });
      k.text(volts, on, { x: x0 + wide / 2, y: -W * 0.31, size: W * 0.13, bold: true, fit: wide * 0.8 });
      const a = k.text(`${mah}`, light, { x, y: W * 0.17, size: big, bold: true, align: 'left' });
      k.text('mAh', light, { x: x + a + big * 0.2, y: W * 0.17 - big * 0.27, size: big * 0.46, align: 'left' });
      k.panel((x + L / 2) / 2, -W * 0.1, L / 2 - x, W * 0.018, hot, { layer: 1 });
      const c = k.text(`${spec.C}C`, hot, { x, y: -W * 0.24, size: big * 0.5, bold: true, align: 'left' });
      k.text(`${figure(spec.amps)} A steady`, light, { x: x + c + big * 0.4, y: -W * 0.24, size: big * 0.5, align: 'left' });
      k.text(small, light, { x, y: -W * 0.41, size: max(0.75, W * 0.055), align: 'left', fit: L / 2 - x });
      signs(L / 2 - W * 0.14, W * 0.19, W * 0.22);
    }
    function heavy() {                                       // a pale plate with black figures and a hazard band
      const band = min(W * 0.2, L * 0.1), pale = ['film', '#dedbd1'], ink = ['ink', '#141519'], hot = ['film', accent], x = -L / 2 + band * 1.35,
        big = min(W * 0.27, L * 0.12);
      k.flat(rect(L, W), pale, { layer: 0.5 });
      k.flat([[-L / 2, -W / 2], [-L / 2 + band, -W / 2], [-L / 2 + band, W / 2], [-L / 2, W / 2]], hot, { layer: 1 });
      const step = W / 9; for (let i = -1; i < 9; i++) {
        const y = -W / 2 + i * step + step * 0.3, clip = (v) => clamp(v, -W / 2, W / 2);
        k.flat([[-L / 2, clip(y)], [-L / 2 + band, clip(y + step)], [-L / 2 + band, clip(y + step * 1.5)], [-L / 2, clip(y + step * 0.5)]],
          ['ink', '#141519'], { layer: 2 });
      }
      const a = k.text(`${figure(spec.Ah)}`, ink, { x, y: W * 0.24, size: big, bold: true, align: 'left' });
      k.text('Ah', ink, { x: x + a + big * 0.16, y: W * 0.24 - big * 0.25, size: big * 0.5, align: 'left' });
      k.text(volts, ink, { x, y: -W * 0.08, size: big * 0.62, bold: true, align: 'left' });
      k.text(small, ink, { x, y: -W * 0.33, size: max(0.9, W * 0.042), align: 'left', fit: L * 0.52 });
      k.text(`${spec.C}C steady, ${figure(spec.amps)} A`, ink, { x, y: -W * 0.24, size: max(0.9, W * 0.055), align: 'left', fit: L * 0.52 });
      const r = L / 2 - W * 0.1; k.text(`${cells}S`, ink, { x: r, y: W * 0.18, size: big * 1.3, bold: true, align: 'right' });
      if ((spec.volts ?? 0) > 40) {
        k.panel(r - L * 0.15, -W * 0.2, L * 0.3, W * 0.2, hot, { layer: 1, round: 1 });
        k.sign('shock', ink, { x: r - L * 0.3 + W * 0.11, y: -W * 0.2, size: W * 0.16 });
        k.text('HIGH VOLTAGE', ink, { x: r - L * 0.15 + W * 0.08, y: -W * 0.2, size: W * 0.07, bold: true, fit: L * 0.3 - W * 0.26 });
      } else signs(r - W * 0.08, -W * 0.22, W * 0.16, ink);
    }
  }
  function signs(x, y, size, stuff = light) {
    for (const [i, sign] of ['fire', 'bin', 'warning'].entries()) k.sign(sign, stuff, { x: x - i * size * 1.2, y, size });
  }

  function sides() {
    if (!k.near && h < 20) return;
    const L = 2 * body - 4, mah = round((spec.Ah ?? 0) * 1000);
    for (const side of [-1, 1]) k.on({ at: [0, side * Y, 0], out: [0, side, 0], up: [0, 0, 1] }, () => {
      const size = min(each * 0.42, 5, L * 0.07), row = n % 2 ? 0 : each / 2;
      k.text(`${cells}S  ${mah} mAh  ${figure(spec.volts)} V`, light, { x: -L / 2 + 1, y: row, size, bold: true, align: 'left', fit: L * 0.66 });
      if (k.near && side < 0) {
        k.panel(L / 2 - L * 0.12, row, L * 0.22, each * 0.56, 'paper', { layer: 1, round: 0.4 });
        k.bars(L / 2 - L * 0.12, row, L * 0.19, each * 0.36, ['ink', '#10121a'], { seed: s.cells * 7 + l });
      }
    });
  }

  function underside() {                                     // what nobody reads
    if (!k.near) return; const L = 2 * body - 4, W = w - corner * 2 - 0.6, size = clamp(W * 0.05, 0.62, 1.5);
    k.on({ at: [0, 0, -Z], out: [0, 0, -1], up: [0, 1, 0] }, () => {
      k.sign('warning', light, { x: -L / 2 + W * 0.2, y: W * 0.1, size: W * 0.34 });
      const text = ['Do not pierce, crush or short.', 'Do not charge below 0 or above 45 °C.', 'Stop at 3.2 V per cell. Store at 3.8 V.',
        'Balance every time. Never leave it alone while it charges.'];
      text.forEach((line_, i) => k.text(line_, light, { x: -L / 2 + W * 0.42, y: W * 0.24 - i * size * 1.9, size, align: 'left',
        fit: L - W * 0.5 }));
      k.panel(0, -W * 0.36, L, W * 0.03, ['film', accent], { layer: 1 });
    });
  }

  // Wrapped on the bench: plain film, two turns of tape, a strip from the label printer
  function madeHere() {
    const L = 2 * body, tape = min(9, l * 0.12), Zt = Z + 0.05, Yt = Y + 0.05;
    for (const x of [-L * 0.32, L * 0.33]) k.prism([rect(2 * Yt, 2 * Zt).map((p) => [...p, corner]), rect(2 * Yt - 0.5, 2 * Zt - 0.5)
      .map((p) => [...p, corner])], x - tape / 2, x + tape / 2, KAPTON, { axis: 'x', bevel: 0 });
    k.on({ at: [0, 0, Z], out: [0, 0, 1], up: [0, 1, 0], turn: 1.2 }, () => {
      const high = min(9, w * 0.26), wide = L * 0.48;
      k.panel(0, 0, wide, high, ['tape', '#eceae2'], { layer: 1, round: 0.8 });
      k.text(`${cells}S${spec.parallel > 1 ? `${spec.parallel}P` : ''}  ${figure(spec.volts)} V  ${figure(spec.Ah)} Ah`, ['ink', '#17181b'],
        { size: high * 0.42, fit: wide * 0.9, bold: true });
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** One bare pouch: foil drawn deep over the stack, sealed at its edge, two tabs. */
export function pouch(k, s, entry) {
  const { l, w, h } = s, spec = entry.spec ?? {}, reach = entry.ports.out.padsAt,
    foil = { stuff: 'aluminium-blasted', colour: '#c3c7cc', gloss: 0.3 },
    seal = clamp(l * 0.06, 3, 7), front = l / 2 - seal, r = min(h * 0.42, 2.6);
  bag(k, l, w, h, foil, { seal, r });
  tabs();
  if (k.near) print();

  function tabs() {
    const y = abs(reach[0][1]), wide = max(3, w * 0.2), end = reach[0][0];
    for (const side of [1, -1]) {
      const stuff = side > 0 ? 'aluminium' : ['copper', null];
      k.block([l / 2 - 2, side * y - wide / 2, -0.12], [end, side * y + wide / 2, 0.12], stuff, { bevel: 0.05, corner: 0.2 });
      // the strip of plastic the foil is sealed to, on both sides of the tab
      k.block([l / 2 - 1.2, side * y - wide / 2 - 1.1, -0.24], [l / 2 + 1.3, side * y + wide / 2 + 1.1, 0.24], ['nylon', '#c9b27a'],
        { bevel: 0.08, corner: 0.4 });
      if (k.near) for (const face of [1, -1]) k.on({ at: [front + seal * 0.42, side * y, face * 0.2], out: [0, 0, face], up: [1, 0, 0] },
        () => k.sign(side > 0 ? 'plus' : 'minus', ['ink', '#4a4d52'], { size: min(2.4, seal * 0.55) }));
    }
  }

  function print() {                                         // sprayed on in passing, not quite straight
    const L = front + l / 2 - 2 * r, W = w - 2 * r, ink = ['ink', '#22252b'], size = min(W * 0.115, L * 0.05), mid = (front - l / 2) / 2;
    k.on({ at: [mid, 0, h / 2], out: [0, 0, 1], up: [0, 1, 0], turn: -0.7 }, () => {
      [`${round((spec.Ah ?? 0) * 1000)} mAh   ${figure(spec.volts)} V   ${figure(spec.Wh)} Wh`, `Li-Po   ${spec.C}C   ${figure(spec.amps)} A`,
        'Full 4.20 V   empty 3.20 V'].forEach((line, i) => k.text(line, ink, { x: -L * 0.42, y: W * 0.2 - i * size * 1.9,
        size: i ? size * 0.8 : size, align: 'left', space: size * 0.1, bold: !i, fit: L * 0.64 }));
      k.bars(L * 0.36, 0, L * 0.18, W * 0.34, ink, { seed: round(l) });
    });
    // the seam where the foil of the back is glued
    k.on({ at: [mid, 0, -h / 2], out: [0, 0, -1], up: [0, 1, 0] }, () => k.sign('bin', ink, { x: -L * 0.36, size: W * 0.3 }));
  }
}

/** The foil bag of a pouch cell: a tray with a round edge, a flat seal at +x, the side seals folded up against it */
function bag(k, l, w, h, foil, { seal, r }) {
  const front = l / 2 - seal, back = -l / 2 + 0.3, n = k.fine(4, 1),
    section = (x, a, b, q) => softRect(2 * a, 2 * b, q, n).map(([y, z]) => [x, y, z]),
    Y = w / 2 - 0.35, Z = h / 2, rings = [];
  const round_ = k.fine(5, 1);
  for (let i = 0; i <= round_; i++) {
    const a = (i / round_) * (PI / 2), f = sin(a), g = 1 - cos(a); rings.push(section(back + r * g, Y - r + r * f, Z - r * 0.9 + r * 0.9 * f, r));
  }
  for (let i = round_; i >= 0; i--) {
    const a = (i / round_) * (PI / 2), f = sin(a), g = 1 - cos(a);
    rings.push(section(front - r * g * 1.3, Y - r + r * f, Z - r * 0.9 + r * 0.9 * f, r));
  }
  skin(k, rings, foil, { caps: [true, true] });
  // the flat seal at the tabs, pressed with a fine pattern
  k.block([front - r, -w / 2 + 0.5, -0.17], [l / 2, w / 2 - 0.5, 0.17], foil, { bevel: 0.06, corner: 0.8 });
  if (k.near) for (const face of [1, -1]) k.on({ at: [front + seal * 0.62, 0, face * 0.17], out: [0, 0, face], up: [0, 1, 0] }, () => {
    for (let i = 0; i < 4; i++) k.panel((i - 1.5) * seal * 0.13, 0, 0.12, w - 2.5, { stuff: 'aluminium-blasted', colour: '#8d9197' }, { layer: 1 });
  });
  for (const side of [1, -1]) k.block([back + r * 0.8, side * (w / 2 - 0.2) - 0.18, -Z * 0.5],
    [front - r * 0.6, side * (w / 2 - 0.2) + 0.18, Z * 0.72],
    foil, { bevel: 0.08, axis: 'y', corner: 0.6 });
}

/** Pouch cells put wherever there was room, each in its own film, with cable from one to the next */
export function pouchpack(k, s, entry) {
  const { l, w, h } = s, spec = entry.spec ?? {}, film = ['film', s.colour ?? '#1f2f6b'], lots = s.at.length > 14, z = h / 2, x = l / 2, y = w / 2,
    place = (at, draw) => k.move(at[0], at[1], at[2], () => k.turned('z', at[3] ?? 0, draw)), od = 2 * max(0.8, min(s.lead * 0.4, z * 0.8)),
    put = ([a, b, c, deg = 0], [u, v, q]) => {
      const t = (deg * PI) / 180; return [a + u * cos(t) - v * sin(t), b + u * sin(t) + v * cos(t), c + q];
    };
  s.at.forEach((at) => place(at, () => k.stamp(`pouch in film ${l} ${w} ${h} ${film[1]} ${lots}`, (own) => {
    own.block([-x + 1, -y, -z], [x - 1, y, z], film, { axis: 'x', bevel: min(0.8, z * 0.3), corner: min(2, z * 0.6), grain: 'along' });
    for (const side of [-1, 1]) own.block([side < 0 ? -x : x - 2.4, -y * 0.94, -z * 0.86], [side < 0 ? -x + 2.4 : x, y * 0.94, z * 0.86],
      ['tape', '#a9680f'], { axis: 'x', bevel: lots ? 0 : 0.4, corner: min(1.6, z * 0.5) });
    if (own.near && !lots) own.on({ at: [0, 0, z] }, () => {
      own.panel(-l * 0.28, 0, l * 0.07, w - 2, KAPTON, { layer: 1 }); own.panel(l * 0.3, 0, l * 0.07, w - 2, KAPTON, { layer: 1 });
    });
  })));
  const first = s.at[0]; place(first, () => k.on({ at: [0, 0, z], turn: 1 }, () => {
    k.panel(0, 0, l * 0.44, min(8, w * 0.28), ['tape', '#eceae2'], { layer: 2, round: 0.6 });
    k.text(`${spec.cells}S${spec.parallel > 1 ? `${spec.parallel}P` : ''}  ${figure(spec.volts)} V  ${figure(spec.Ah)} Ah`, ['ink', '#17181b'],
      { size: min(3.4, w * 0.115), fit: l * 0.4, bold: true, layer: 6 });
  }));
  s.at.slice(1).forEach((at, i) => {
    const before = s.at[i], path = [[before, [x - 2.5, -y * 0.5, 0]], [before, [x + 1.6, -y * 0.5, 0]], [at, [x + 1.6, y * 0.5, 0]],
      [at, [x - 2.5, y * 0.5, 0]]].map(([a, p]) => put(a, p));
    k.pipe(path, od / 2, ['silicone', RED], { sides: k.fine(lots ? 6 : 10, 4), step: k.fine(lots ? 4 : 1.6, 8), ends: 'none' });
  });
  const last = s.at.at(-1), way = entry.ports.out.dir;
  entry.ports.out.padsAt.forEach((tip, i) => {
    const long = max(10, s.lead * 3.5) + 1.5; lead(k, [tip.map((v, c) => v - way[c] * long), tip], s.lead, i ? BLACK : RED,
      { strip: s.lead * 1.2, smooth: false });
  });
  place(last, () => k.block([x - 0.2, -min(y * 0.8, s.lead * 1.8), -z * 0.7], [x + 0.9, min(y * 0.8, s.lead * 1.8), z * 0.7], KAPTON,
    { axis: 'x', bevel: 0.3 }));
}

// ---------------------------------------------------------------------------------------------------------------

/*
 * Round cells, one or many, standing along any axis. Drawn in a frame of its own whose z runs along the cells. Series groups stand head to foot and
 * are joined with welded nickel strip; a full block of them sits in black holders with a printed band round its middle
 */
export function roundpack(k, s, entry) {
  const { d, h, axis } = s, R = d / 2, n = s.at.length, spec = entry.spec ?? {}, p = spec.parallel ?? 1, colour = s.colour ?? '#2c7a4b',
    toLocal = { x: ([x, y, z]) => [y, z, x], y: ([x, y, z]) => [x, -z, y], z: (q) => q }[axis],
    columns = { x: [0, 1, 0, 0, 0, 1, 1, 0, 0], y: [1, 0, 0, 0, 0, -1, 0, 1, 0], z: [1, 0, 0, 0, 1, 0, 0, 0, 1] }[axis];
  const order = inOrder(), at = order.map((i) => toLocal(s.at[i])), touch = (a, b) => hypot(a[0] - b[0], a[1] - b[1]) <= d * 1.12
    && abs(a[2] - b[2]) < h * 0.5, reach = hypot;
  const ups = upward(), us = at.map((q) => q[0]), vs = at.map((q) => q[1]), ws = at.map((q) => q[2]),
    lo = [min(...us) - R, min(...vs) - R], hi = [max(...us) + R, max(...vs) + R], level = max(...ws) - min(...ws) < 1, w0 = ws[0],
    distinct = (list) => new Set(list.map((v) => round(v * 4))).size, block = level && n >= 4 && distinct(us) * distinct(vs) === n,
    next = at.map((a, i) => at.filter((b, j) => j !== i && touch(a, b)).length), held = n >= 4 && level;
  k.within([...columns, 0, 0, 0], () => { cells(); if (n > 1) { links(); if (held) holders(); if (block) band(); } }, 'z');
  terminals();

  // back and forth through the pack; a closed round is opened where the leads come out
  function inOrder() {
    const list = s.at.map((_, i) => i), a = s.at[0], b = s.at.at(-1); if (n < 4 || hypot(...a.map((v, c) => v - b[c])) > d * 1.12) return list;
    let best = 0, far = -Infinity;
    for (let i = 0; i < n; i += p) { const x = s.at[i][0] + s.at[(i + n - 1) % n][0]; if (x > far + 0.01) { far = x; best = i; } }
    return [...list.slice(best), ...list.slice(0, best)];
  }
  function upward() {                                        // which way the plus of every cell looks
    let up = true; return at.map((a, i) => {
      if (i && i % p === 0) { const b = at[i - 1]; if (hypot(a[0] - b[0], a[1] - b[1]) > R || touch(a, b)) up = !up; } return up;
    });
  }

  function cells() {
    const sides = k.fine(n > 60 ? 7 : n > 40 ? 14 : n > 12 ? 20 : n > 1 ? 28 : 40, n > 20 ? 8 : n > 1 ? 12 : 18),
      button = n === 1 || spec.chemistry === 'nimh';
    at.forEach((q, i) => k.move(q[0], q[1], q[2], () => {
      k.scaled(1, ups[i] ? 1 : -1, ups[i] ? 1 : -1, () => {
        const hidden = next[i] >= 4;
        k.stamp(`round cell ${d} ${h} ${colour} ${sides} ${hidden} ${button} ${held}`, (own) => (held ? heldCell : cell)(own, sides, hidden, button));
      });
      if (n <= 40 && !block && !(next[i] >= 4)) marks(i);
    }));
  }

  // What one sees of a cell between two holders: its middle, and its poles at the bottom of two holes
  function heldCell(own, sides, hidden) {
    const H = h / 2, cap = R * 0.5, inn = held ? 4.6 : 0;
    if (!hidden) own.lathe([[R, -H + inn], [R, H - inn]], ['film', colour], { axis: 'z', n: sides, bevel: 0 });
    if (!own.near) return;
    own.lathe([[0, -H + 0.12], [R * 0.86, -H + 0.12]], 'nickel', { axis: 'z', n: sides, bevel: 0 });
    if (n > 100) { own.lathe([[0, H - 0.4], [R * 0.86, H - 0.4]], 'nickel', { axis: 'z', n: sides, bevel: 0 }); return; }
    own.lathe([[0, H - 0.12], [cap - 0.3, H - 0.12], [cap, H - 0.4], [cap, H - 0.62]], 'nickel', { axis: 'z', n: sides, bevel: 0 });
    own.lathe([[cap, H - 0.62], [R * 0.86, H - 0.62]], ['paper', '#d9d6cb'], { axis: 'z', n: sides, bevel: 0 });
  }

  // One cell, plus at +z: a steel can in a printed sleeve that folds over both of its rims
  function cell(own, sides, hidden, button) {
    const H = h / 2, near = own.near, cap = R * 0.5, sleeve = ['film', colour], c = min(1, R * 0.09),
      body = [[R * 0.8, -H + 0.25], [R * 0.93, -H + 0.05],
      [R, -H + c], ...(near ? [[R, H - R * 0.36], [R * 0.955, H - R * 0.27], [R * 0.955, H - R * 0.22], [R, H - R * 0.13]] : []), [R, H - c - 0.3],
      [R * 0.93, H - 0.35], [R * 0.76, H - 0.5]];
    if (!hidden) own.lathe(body, sleeve, { axis: 'z', n: sides, crease: 65, bevel: 0.1 });
    else for (const [a, b] of [[-H, -H + 6], [H - 6, H - 0.35]]) own.tube(R, R * 0.76, a, b, sleeve, { axis: 'z', n: sides, bevel: 0.3 });
    own.rod(R * 0.84, -H + 0.12, -H + 0.8, 'nickel', { axis: 'z', n: sides, bevel: 0.1, ends: [true, false] });
    // the ring of card round the plus pole, then the cap with its vents
    own.lathe([[R * 0.8, H - 0.9], [R * 0.8, H - 0.62], [cap, H - 0.62], [cap, H - 0.9]], ['paper', '#d9d6cb'], { axis: 'z', n: sides, bevel: 0 });
    if (button) {
      own.lathe([[cap * 1.12, H - 1.2], [cap * 1.1, H - 0.95], [cap * 0.86, H - 0.8, 0.2], [cap * 0.8, H, 0.35], [0, H]], 'nickel',
        { axis: 'z', n: sides, bevel: 0.2 });
      if (near) for (let i = 0; i < 3; i++) {
        const a = (i * 2 * PI) / 3; own.on({ at: [cap * 0.83 * cos(a), cap * 0.83 * sin(a), H - 0.45], out: [cos(a), sin(a), 0.1], up: [0, 0, 1] },
          () => own.panel(0, 0, cap * 0.42, 0.42, ['dark', '#0c0c0d'], { wrap: cap * 0.83, layer: 1 }));
      }
    } else own.rod(cap, H - 1, H - 0.1, 'nickel', { axis: 'z', n: sides, bevel: 0.25, ends: [false, true] });
  }

  function marks(i) {                                        // what is printed down the side that one can see
    const q = at[i], ink = ['ink', lightness(colour) > 0.5 ? '#17181b' : '#f2efe6'], single = n === 1;
    if (!single && (!k.near || q[1] > lo[1] + d)) return;
    const type = /\b\d{5}\b/.exec(entry.name ?? '')?.[0] ?? `${floor(d)}${round(h) * 10}`,
      faces = single ? [[-0.55, -0.84], [0.55, 0.84]] : [[0, -1]];
    for (const [a, b] of faces) k.on({ at: [a * R, b * R, 0], out: [a, b, 0], up: [0, 0, 1] }, () => {
      const turn = ups[i] ? 90 : -90, write = (text, x, size, bold, y = 0) => k.on({ turn }, () => k.text(text, ink,
        { x: y, y: -x, size, bold, roll: R, fit: h * 0.6 }));
      if (!single) { if (held) write(`${type}  ${figure(spec.Ah / p)} Ah`, 0, R * 0.17, true, -h * 0.0); return; }
      const kind = { lipo: 'Li-Po', liion: 'Li-ion', life: 'LiFePO4', nimh: 'NiMH' }[spec.chemistry] ?? '';
      write(spec.chemistry === 'nimh' ? 'Sub-C' : type, -R * 0.42, R * 0.44, true);
      write(`${kind}  ${figure(spec.volts)} V  ${round(spec.Ah * 1000)} mAh`, R * 0.16, R * 0.21, false);
      write(`${figure(spec.amps)} A steady`, R * 0.52, R * 0.17, false);
      k.sign('plus', ink, { x: 0, y: h * 0.36, size: R * 0.42, wrap: R }); k.sign('minus', ink, { x: 0, y: -h * 0.4, size: R * 0.42, wrap: R });
    });
  }

  // Nickel strip, spot-welded, one piece for every straight run of cells: groups side by side at both ends, one group to the next where plus
  // meets minus
  function links() {
    const wide = R * 0.62, thick = 0.18, plain = n > 12, runs = [], strip = { stuff: 'nickel', gloss: -0.5 };
    for (let i = 0; i + 1 < n; i++) if (!touch(at[i], at[i + 1])) bridge(i);
    for (const end of [1, -1]) for (let i = 0; i + 1 < n; i++) {
      const joined = touch(at[i], at[i + 1]) && (floor(i / p) === floor((i + 1) / p) || (end > 0) === ups[i]); if (!joined) continue;
      const run = runs.at(-1), way = sub2(at[i + 1], at[i]);
      if (run?.end === end && run.cells.at(-1) === i && abs(run.way[0] * way[1] - run.way[1] * way[0]) < 0.1 * d * d) run.cells.push(i + 1);
      else runs.push({ end, cells: [i, i + 1], way });
    }
    for (const { end, cells: list } of runs) {
      const a = at[list[0]], b = at[list.at(-1)], z = a[2] + end * (h / 2 - 0.08), long = hypot(...sub2(b, a)), t = atan2(b[1] - a[1], b[0] - a[0]);
      k.on({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z], out: [0, 0, end], up: [-sin(t), cos(t), 0] }, () => {
        const flat = { lift: thick + 0.02 }, pitch = long / (list.length - 1);
        if (!k.near) { k.panel(0, 0, long + wide * 1.5, wide, strip, { layer: 3, lift: thick }); return; }
        k.block([-long / 2 - wide * 0.75, -wide / 2, 0], [long / 2 + wide * 0.75, wide / 2, thick], strip, plain ? { bevel: 0 }
          : { bevel: 0.05, corner: wide * 0.22 });
        if (n > 60) return;
        for (let i = 0; i < list.length; i++) {
          const x = -long / 2 + i * pitch;
          for (const u of [-1, 1]) for (const v of [-1, 1]) k.sign('dot', ['steel-scale', '#4b463f'], { x: x + u * wide * 0.26, y: v * wide * 0.2,
            size: wide * 0.17, ...flat });
          if (i) k.panel(x - pitch / 2, 0, pitch * 0.2, wide * 0.12, ['dark', '#2a2a2c'], { layer: 1, ...flat });
        }
      });
    }
  }
  function bridge(i) {                                       // cells that stand apart: a piece of cable round the outside
    const a = at[i], b = at[i + 1], e = ups[i] ? 1 : -1; if (hypot(a[0] - b[0], a[1] - b[1]) < R) return;
    const r = max(1.2, s.lead * 0.4), z = (q) => q[2] + e * (h / 2 - 0.4 - r * 0.2);
    k.pipe([[...a.slice(0, 2), z(a) - e * r], [(a[0] * 3 + b[0]) / 4, (a[1] * 3 + b[1]) / 4, z(a)], [(a[0] + b[0] * 3) / 4,
      (a[1] + b[1] * 3) / 4, z(b)], [...b.slice(0, 2), z(b) - e * r]], r, ['silicone', BLACK], { sides: k.fine(10, 5), step: k.fine(2, 8) });
  }

  function holders() {
    const pitch = min(d + 0.6, ...at.slice(1).map((q, i) => reach(q[0] - at[i][0], q[1] - at[i][1])).filter((x) => x > d * 0.9)),
      black = ['abs', '#1a1b1e'], deep = 5, r = R * 0.83, sides = k.fine(n > 60 ? 7 : n > 24 ? 14 : n > 12 ? 18 : 28, 0);
    for (const end of [1, -1]) {
      const [a, b] = end > 0 ? [w0 + h / 2 - deep, w0 + h / 2 - 0.22] : [w0 - h / 2 + 0.22, w0 - h / 2 + deep],
        caps = [end < 0 || k.near, end > 0 || k.near];
      if (!k.near) { plain(end, a, b, black); continue; }
      if (block) k.prism([rect(hi[0] - lo[0], hi[1] - lo[1], (hi[0] + lo[0]) / 2, (hi[1] + lo[1]) / 2).map((q) => [...q, R * 0.6]),
        ...at.map((q) => circle(r, sides, q[0], q[1]))], a, b, black, { axis: 'z', bevel: n > 12 ? 0 : 0.3, caps, crease: 40 });
      else for (const q of at) k.prism([rect(pitch - 0.1, pitch - 0.1, q[0], q[1]).map((v) => [...v, R * 0.2]), circle(r, sides, q[0], q[1])],
        a, b, black, { axis: 'z', bevel: 0, caps: [end < 0, end > 0], crease: 40 });
    }
  }
  // from further off: a lid with the poles lying on it
  function plain(end, a, b, black) {
    if (block) k.block([lo[0], lo[1], a], [hi[0], hi[1], b], black, { bevel: 0, corner: R * 0.6 });
    else for (const q of at) k.block([q[0] - R, q[1] - R, a], [q[0] + R, q[1] + R, b], black, { bevel: 0 });
    for (const q of at) k.on({ at: [q[0], q[1], end > 0 ? b : a], out: [0, 0, end] },
      () => k.ring(0, R * 0.8, 'nickel', { layer: 1, n: n > 100 ? 4 : n > 40 ? 5 : 8 }));
  }

  // The printed band that holds the block together
  function band() {
    const high = h * 0.42, W = hi[0] - lo[0], D = hi[1] - lo[1], t = 0.12, r = R * 0.98, mid = [(hi[0] + lo[0]) / 2, (hi[1] + lo[1]) / 2],
      ring = (e) => rect(W + 2 * e, D + 2 * e, ...mid).map((q) => [...q, r + e]), base = blend(colour, '#17181c', 0.72), ink = ['ink', '#f0ede4'];
    k.prism([ring(t), ring(-0.3)], w0 - high / 2, w0 + high / 2, ['film', base], { axis: 'z', bevel: 0.1, grain: 'around' });
    const volts = `${figure(spec.volts)} V`, what = `${spec.cells}S${p > 1 ? `${p}P` : ''}`,
      kind = { liion: 'Lithium ion', life: 'Iron phosphate, does not burn', nimh: 'Nickel metal hydride' }[spec.chemistry] ?? 'Lithium';
    for (const side of [-1, 1]) k.on({ at: [mid[0], side < 0 ? lo[1] - t : hi[1] + t, w0], out: [0, side, 0], up: [0, 0, 1] }, () => {
      const L = max(W - 2 * r, W * 0.66), x = -L / 2, big = min(high * 0.36, L * 0.13);
      k.panel(0, high * 0.42, min(L + r * 0.6, W - r), high * 0.05, ['film', shadeOf(colour, 1.5)], { layer: 1 });
      k.panel(0, -high * 0.42, min(L + r * 0.6, W - r), high * 0.05, ['film', shadeOf(colour, 1.5)], { layer: 1 });
      const a = k.text(what, ink, { x, y: high * 0.12, size: big, bold: true, align: 'left' });
      const b = k.text(volts, ink, { x: x + a + big * 0.7, y: high * 0.12, size: big, align: 'left', fit: L * 0.4 });
      k.text(`${figure(spec.Ah)} Ah`, ink, { x: x + a + b + big * 1.4, y: high * 0.12, size: big, align: 'left', fit: L - a - b - big * 1.5 });
      k.text(`${kind}, ${figure(spec.Wh)} Wh, ${figure(spec.amps)} A steady`, ink,
        { x, y: -high * 0.24, size: big * 0.3, align: 'left', fit: L * 0.95 });
    });
  }

  /*
   * The leads. Where the cells stand upright one sees how they get there: a nickel tab folded over the edge, the wire soldered to it and
   * led down the side. Otherwise they come through a small board on the outermost cells
   */
  function terminals() {
    const tips = entry.ports.out.padsAt, od = s.lead, x1 = max(...s.at.map((q) => q[0])) + { x: h / 2, y: R, z: R }[axis],
      first = at[0], last = at.at(-1), upright = axis === 'z' && level && [first, last].every((q) => q[0] + R > x1 - 0.5) && od < h * 0.16;
    if (n > 1 && spec.cells > 1) {
      const wide = min((hi[1] - lo[1]) * 0.45, 3 + spec.cells * 2.5), z = axis === 'z' ? w0 - h * 0.27 : tips[0][2] - od * 1.6;
      if (axis === 'z') balanceLead(k, { x0: x1, px: x1 + max(9, od * 3.5) * 0.5, y: (lo[1] + hi[1]) / 2, z, cells: spec.cells, wide });
    }
    tips.forEach((tip, i) => {
      const colour_ = i ? BLACK : RED, end = i ? first : last, up = i ? !ups[0] : ups[n - 1], e = up ? 1 : -1;     // black on minus
      if (!upright) {
        lead(k, [[x1 - 0.4, tip[1], tip[2]], tip], od, colour_, { strip: od * 1.3, smooth: false, print: `${gaugeOf(od)} AWG` });
        return;
      }
      const cx = end[0], cy = end[1], side = n === 1 ? (i ? -1 : 1) : 0, way = n === 1 ? [cos(side * 0.5), sin(side * 0.5)] : [1, 0],
        ex = cx + way[0] * (R + 0.2), ey = cy + way[1] * (R + 0.2), z1 = e * (h / 2 - 0.02), wide = R * 0.6, foot = h * 0.16;
      k.on({ at: [cx, cy, w0], out: [0, 0, 1], up: [-way[1], way[0], 0] }, () => {                   // x along the way out
        k.block([-wide * 0.6, -wide / 2, min(z1, z1 - e * 0.18)], [R + 0.3, wide / 2, max(z1, z1 - e * 0.18)], 'nickel',
          { bevel: 0.05, corner: 0.3 });
        k.block([R + 0.08, -wide / 2, min(z1, z1 - e * foot)], [R + 0.3, wide / 2, max(z1, z1 - e * foot)], 'nickel',
          { axis: 'x', bevel: 0.05, corner: 0.4 });
        if (k.near) k.on({ at: [R + 0.3, 0, e * (h / 2 - foot * 0.62)], out: [1, 0, 0] }, () => joint(k, od * 0.62, { high: od * 0.5 }));
      });
      const r = od / 2, bx = ex + way[0] * (r + 0.1), by = ey + way[1] * (r + 0.1);
      lead(k, [[bx, by, w0 + e * (h / 2 - foot * 0.35)], [bx, by, w0 + e * h * 0.26], [bx + 0.2, by * 0.75 + tip[1] * 0.25, w0 + e * h * 0.12],
        [x1 + od * 0.9, tip[1], tip[2] + e * od * 0.55], [tip[0] - od * 1.5, tip[1], tip[2]], tip], od, colour_, { strip: od * 1.3, start: 'flat' });
    });
    if (!upright) k.block([x1 - 0.6, tips[0][1] + tips[1][1] - od * 2.5 - (tips[0][1] + tips[1][1]) / 2, tips[0][2] - od * 1.2],
      [x1 + 0.9, (tips[0][1] + tips[1][1]) / 2 + od * 2.5, tips[0][2] + od * 1.2], ['epoxy', '#16181c'], { axis: 'x', bevel: 0.3 });
  }
}

