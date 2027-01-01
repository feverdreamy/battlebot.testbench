// Display models of regulators and valves: a body with the gas going through it along X, in at −X, out at +X, a bonnet or a coil on top (+Z), a
// gauge looking to −Y. s as in core/catalog/forms/hardware.js: { l, w, h, bonnet, coil, colour }
import { circle, hex, rect, spread } from './kit.js';
import { lead, screw } from './bits.js';
import { gauge, plug, pushIn, scallops, SINTER, stud } from './gas-fittings.js';

const { PI, max, min } = Math;
const ENGRAVED = ['ink', '#c9cac8'], INK = ['ink', '#17181b'], LIGHT = ['ink', '#efece3'], COPPER = '#9c3f14';

export function gasblock(k, s, entry) {
  const b = { x: s.l / 2, y: s.w / 2, z: s.h / 2, up: s.h / 2 + s.bonnet, skin: ['anodised', s.colour ?? '#30343b'], spec: entry.spec ?? {} };
  if (s.coil) valve(k, s, b, entry); else regulator(k, s, b);
}

/** A hose fitting on each end, as long as the catalogue has it: 12 mm */
function hoses(k, b, inside, outside) {
  k.on({ at: [-b.x, 0, 0], out: [-1, 0, 0] }, () => pushIn(k, 12, inside)); k.on({ at: [b.x, 0, 0], out: [1, 0, 0] }, () => pushIn(k, 12, outside));
}

// ---------------------------------------------------------------------------------------------------------------
// Regulators

function regulator(k, s, b) {
  const { x, y, z, spec, skin } = b, heavy = spec.out > 40, screwed = spec.out > 16, bar = (spec.maxIn ?? 300) > 100 && !screwed;
  if (heavy) forged(); else if (bar) turned(); else milled();
  if (heavy) boltedBonnet(); else if (screwed) tBar(); else knob();
  const flats = min(heavy ? 22 : 14, z * 1.05);
  hoses(k, b, { flats, metal: true }, { flats, metal: screwed });
  gauges();
  if (k.near) lettering();

  /** Cut from a square bar, with a waist where nothing is needed */
  function milled() {
    const c = min(y, z) * (screwed ? 0.34 : 0.2), n = c * 0.35;
    k.prism([[y, -z, c], [y, z, c * 0.5], [-y, z, c * 0.5], [-y, -z, c]].map(([u, v, r]) => [u, v, r]), -x, x, skin,
      { axis: 'x', bevel: 1, grain: 'along' });
    if (!k.near) return;
    // two grooves run round it, only for looks and for fingers
    for (const q of [-1, 1]) k.prism([[y + 0.02, -z - 0.02, c], [y + 0.02, z + 0.02, c * 0.5], [-y - 0.02, z + 0.02, c * 0.5],
      [-y - 0.02, -z - 0.02, c]], q * x * 0.84 - n * 0.22, q * x * 0.84 + n * 0.22,
      ['dark', '#0b0b0d'], { axis: 'x', bevel: 0, caps: [false, false] });
  }

  /** From round bar: flanks turned down, a square left in the middle for bonnet and gauge */
  function turned() {
    const r = min(y, z) * 0.93, mid = x * 0.56;
    k.lathe([[0, -x], [r * 0.72, -x], [r * 0.9, -x + 1.6, 0.8], [r * 0.9, -x * 0.8, 0.8], [r * 0.8, -x * 0.77, 0.3], [r * 0.8, -x * 0.68, 0.3],
      [r, -x * 0.65, 0.8], [r, x * 0.65, 0.8],
      [r * 0.8, x * 0.68, 0.3], [r * 0.8, x * 0.77, 0.3], [r * 0.9, x * 0.8, 0.8], [r * 0.9, x - 1.6, 0.8], [r * 0.72, x], [0, x]], skin,
        { axis: 'x', bevel: 0.3 });
    k.block([-mid, -y, -z], [mid, y, z], skin, { axis: 'x', bevel: 1, corner: min(y, z) * 0.34 });
  }

  /** A brass forging, its flash ground off, with bosses for all that is screwed into it */
  function forged() {
    const c = z * 0.42, sides = k.fine(48, 16); k.prism([[y, -z, c], [y, z, c * 0.7], [-y, z, c * 0.7], [-y, -z, c]], -x * 0.78, x * 0.78, skin,
      { axis: 'x', bevel: 2.2 });
    for (const q of [-1, 1]) {
      k.lathe([[z * 0.86, q * x * 0.74], [z * 0.86, q * x * 0.9, 1], [z * 0.7, q * x, 0.6], [0, q * x]], skin, { axis: 'x', bevel: 0.5, n: sides });
    }
    if (k.near) k.on({ at: [0, y, -z * 0.1], out: [0, 1, 0], up: [0, 0, 1] }, () => {                // relief plug at the back
      k.move(x * 0.52, z * 0.05, 0, () => plug(k, 11, { stuff: 'stainless', out: 0.8 }));
      k.move(-x * 0.52, z * 0.05, 0, () => plug(k, 11, { stuff: 'stainless', out: 0.8 }));
    });
  }

  function knob() {
    const r = y * 0.95, foot = z + s.bonnet * 0.42, lo = foot + 0.7, n = 11, m = k.fine(6, 2),
      grip = { stuff: 'abs', colour: '#17181b', gloss: -0.15 };
    k.lathe([[y * 0.9, z - 0.3], [y * 0.9, z + s.bonnet * 0.1, 0.4], [y * 0.78, z + s.bonnet * 0.13], [y * 0.78, foot - 1.2, 0.3],
      [y * 0.7, foot - 1], [y * 0.7, lo + 1]], 'aluminium', { axis: 'z', bevel: 0.35 });
    if (k.near) k.lathe([[y * 0.785, z + s.bonnet * 0.15], [y * 0.785, foot - 1.6]], { stuff: 'aluminium', pattern: 'thread', pitch: 1.2 },
      { axis: 'z', bevel: 0 });
    k.prism(scallops(n, r, r * 0.11, m), lo, b.up - s.bonnet * 0.05, grip, { axis: 'z', bevel: [0.5, min(1.4, r * 0.1)], crease: 60 });
    k.rod(r * 0.74, b.up - s.bonnet * 0.06, b.up, grip, { axis: 'z', bevel: 0.6 });
    if (!k.near) return;
    k.on({ at: [0, 0, b.up] }, () => {
      const c = ['ink', '#e8e4d8']; k.rod(r * 0.2, -0.1, 0.02, ['nylon', s.colour ?? '#c8281a'], { bevel: 0 });
      k.arcText('PRESSURE', c, { r: r * 0.55, size: r * 0.13, bold: true }); k.sign('plus', c, { x: r * 0.42, y: -r * 0.36, size: r * 0.24 });
      k.sign('minus', c, { x: -r * 0.42, y: -r * 0.36, size: r * 0.24 });
    });
  }

  /** Bell with a long screw through it and a bar to turn it by, as on welding gear */
  function tBar() {
    const r = y * 0.96, top = b.up - 2.6, d = y * 0.34, long = min(x * 0.92, y * 1.5);
    k.prism(hex(r * 1.72), z - 0.3, z + s.bonnet * 0.2, 'nickel', { axis: 'z', bevel: 0.7, corner: 0.5 });
    k.lathe([[r * 0.84, z + s.bonnet * 0.18], [r * 0.84, z + s.bonnet * 0.36, 1.5], [r * 0.62, z + s.bonnet * 0.58, 3],
      [d * 1.05, z + s.bonnet * 0.66, 1], [d * 1.05, z + s.bonnet * 0.72, 0.4], [d * 0.6, z + s.bonnet * 0.72]], 'nickel', { axis: 'z', bevel: 0.4 });
    if (k.near) k.thread(d, 1.4, z + s.bonnet * 0.7, top - 1, 'brass', { axis: 'z' });
    else k.rod(d / 2, z + s.bonnet * 0.7, top, 'brass', { axis: 'z' });
    k.rod(d * 0.8, top - 3.2, b.up, 'brass', { axis: 'z', bevel: 0.8 });
    k.rod(1.7, -long, long, 'chrome', { axis: 'x', u: 0, v: top - 0.6, bevel: 0.4 });
    for (const q of [-1, 1]) k.ball(2.5, [q * long, 0, top - 0.6 > b.up - 2.5 ? b.up - 2.5 : top - 0.6], ['nylon-glass', '#17181b']);
  }

  function boltedBonnet() {
    // the bonnet leaves room for the heads of the screws
    const r = y * 0.98, sides = k.fine(48, 16), m = y > 18 ? 5 : 4, t = s.bonnet * 0.2, d = y * 0.36, c = (r - m * 2) / r;
    k.lathe([[0, z - 0.3], [r, z - 0.3], [r, z + t, 0.8], [r * c - 0.5, z + t]], 'nickel', { axis: 'z', bevel: 0.4, n: sides });
    for (const [u, v] of spread(6, r - m * 1.05, PI / 6)) screw(k, m, { at: [u, v, z + t - 0.05], out: [0, 0, 1], head: k.near ? 'cap' : 'hex' });
    const wall = [[r * c, z + t - 0.2]], n = k.fine(3, 0);
    for (let i = 0; i < n; i++) { const a = z + t + 2 + i * s.bonnet * 0.11;
      wall.push([r * c, a], [r * (c - 0.07), a + 0.6], [r * (c - 0.07), a + 2], [r * c, a + 2.6]); }
    wall.push([r * c, z + s.bonnet * 0.62, 3], [r * 0.4, z + s.bonnet * 0.7, 1.2], [d * 0.6, z + s.bonnet * 0.7]);
    k.lathe(wall, 'nickel', { axis: 'z', bevel: 0.2, n: sides });
    // set with a spanner, locked by a nut
    k.prism(hex(d * 1.9), z + s.bonnet * 0.7, z + s.bonnet * 0.7 + d * 0.75, 'zinc', { axis: 'z', bevel: 0.7 });
    if (k.near) k.thread(d, 1.75, z + s.bonnet * 0.8, b.up - d * 0.7, 'steel', { axis: 'z' });
    else k.rod(d / 2, z + s.bonnet * 0.8, b.up - 2, 'steel', { axis: 'z' });
    k.prism(rect(d * 0.8, d * 0.8), b.up - d * 0.9, b.up, 'steel', { axis: 'z', bevel: 0.6 });
  }

  function gauges() {
    const r = z * 0.8, set = (at, radius, work, limit, rim) => k.on({ at: [at, -y, 0], out: [0, -1, 0], up: [0, 0, 1] }, () => {
      k.rod(radius * 0.42, -0.4, 1.4, 'brass', { bevel: 0.3 }); k.move(0, 0, 1.1, () => gauge(k, radius, 5.9, { work, limit, rim }));
    });
    if (heavy) { const q = min(r, x * 0.45); set(-x * 0.47, q, spec.maxIn * 0.9, spec.maxIn, 'chrome');
      set(x * 0.47, q, spec.out, spec.out * 1.25, 'chrome'); }
    else set(0, r, spec.out, spec.out * 1.25, screwed ? 'chrome' : 'black-oxide');
  }

  /** On the back what goes in and what comes out, and which way */
  function lettering() {
    k.on({ at: [0, y, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
      const w = heavy ? x * 0.62 : x * (bar ? 1.0 : 1.5), t = min(z * 0.3, w * 0.14), up = heavy ? 0 : 0;
      k.text(`${spec.out} bar`, ENGRAVED, { y: up + t * 0.85, size: t * 1.15, bold: true, fit: w * 0.92 });
      k.text(`max ${spec.maxIn} bar in`, ENGRAVED, { y: up - t * 0.75, size: t * 0.62, fit: w * 0.92 });
      k.sign('arrow', ENGRAVED, { y: up - t * 2.05, size: t * 1.5, turn: 180 });
    });
    if (heavy || bar) return;
    for (const [word, q] of [['IN', -1], ['OUT', 1]]) k.on({ at: [q * x * 0.62, 0, z], up: [0, 1, 0] },
      () => k.text(word, ENGRAVED, { size: min(2.2, y * 0.18), bold: true, turn: 90 * -q, x: q * x * 0.06 }));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Valves

function valve(k, s, b, entry) {
  const { x, y, z, spec, skin } = b, d = spec.orifice ?? 4, w = y * 0.96, pads = entry.ports.signal.padsAt, piloted = d >= 15,
    open = d >= 5 && !piloted;
  const c = min(y, z) * 0.18;
  k.prism([[y, -z, c], [y, z, c], [-y, z, c], [-y, -z, c]], -x, x, skin, { axis: 'x', bevel: 1, grain: 'along' });
  if (piloted) big(); else if (open) frame(); else moulded();
  const flats = piloted ? 24 : min(14, z * 1.35);
  hoses(k, b, { flats, metal: spec.maxBar > 16 }, { flats, metal: spec.maxBar > 16 });
  exhaust();
  wires();
  if (k.near) numbers();

  /** 1 in, 2 out, 3 to the open air: as on every valve */
  function numbers() {
    for (const side of [-1, 1]) k.on({ at: [0, side * y, 0], out: [0, side, 0], up: [0, 0, 1] }, () => {
      const t = min(z * 0.36, 5); k.text('1', ENGRAVED, { x: side * x * 0.82, size: t, bold: true });
      k.text('2', ENGRAVED, { x: -side * x * 0.82, size: t, bold: true });
    });
  }

  function exhaust() {                                      // a hole filled with sintered bronze, on both sides, flush
    const r = min(z * 0.62, x * 0.24, d * 1.1 + 1.4), n = k.fine(32, 12);
    for (const side of [-1, 1]) k.on({ at: [0, side * (y - 0.02), 0], out: [0, side, 0], up: [0, 0, 1] }, () => {
      k.lathe([[r * 1.2, -0.3], [r * 1.2, 0.12, 0.1], [r * 0.98, 0.12, 0.1], [r * 0.98, -0.3]], 'steel-turned', { bevel: 0.1, n });
      // two holes for the pin spanner that screws it in
      if (k.near) for (const u of [-1, 1]) k.move(u * r * 1.09, 0, 0.12, () => k.ring(0, r * 0.05, 'dark', { layer: 3, n: 12 }));
      k.shade(0.85, () => k.prism(circle(r, n), -0.4, 0.05, SINTER, { bevel: 0, caps: [false, true] }));
    });
  }

  /** Coil in a plastic housing, one screw through all of it. LED and a button to try it by hand */
  function moulded() {
    const a = x * 0.5, plastic = ['nylon-glass', '#1a1b1e'], top = b.up;
    k.block([-a * 0.96, -w * 0.96, z - 0.2], [a * 0.96, w * 0.96, z + 2.6], ['nylon', '#d9d6ca'], { bevel: 0.4, corner: 1 });
    k.block([-a, -w, z + 2.6], [a, w, top], plastic, { bevel: 0.9, corner: 1.3 });
    if (k.near) k.block([-a - 0.02, -w - 0.02, top - 4.4], [a + 0.02, w + 0.02, top - 4.1], 'dark', { bevel: 0, corner: 1.3 });
    k.on({ at: [0, 0, top], out: [0, 0, 1] }, () => {
      k.rod(w * 0.42, -0.1, 0.6, 'zinc', { bevel: 0.2 }); k.prism(hex(w * 0.76), 0.5, 3, 'zinc', { bevel: 0.35 });
      if (k.near) k.rod(w * 0.2, 2.8, 3, 'steel', { bevel: 0.1 }); });
    for (const side of [-1, 1]) k.on({ at: [0, side * w, (z + 2.6 + top - 4) / 2], out: [0, side, 0], up: [0, 0, 1] },
      () => plate(a * 1.7, (top - z) * 0.58));
    k.on({ at: [a, 0, z + s.bonnet * 0.62], out: [1, 0, 0], up: [0, 0, 1] }, () => {
      k.block([-1.6, -1, -0.3], [1.6, 1, 0.35], ['lens', '#2e9b52'], { bevel: 0.3 }); if (k.near) k.text('ON', LIGHT, { y: 2.6, size: 1.3 });
      k.move(0, -s.bonnet * 0.28, 0, () => { k.tube(2.5, 1.8, 0, 0.5, plastic, { bevel: 0.2 }); k.rod(1.7, 0, 0.8, 'brass', { bevel: 0.25 });
        if (k.near) k.move(0, 0, 0.8, () => k.panel(0, 0, 2.6, 0.5, 'dark', { layer: 2 })); });
    });
  }

  function plate(wide, high) {
    k.panel(0, 0, wide, high, ['film', '#dfddd3'], { layer: 1, round: 0.5 });
    k.panel(0, high * 0.36, wide, high * 0.26, ['film', '#1f4f8a'], { layer: 2 });
    const t = min(high * 0.16, wide * 0.17);
    k.text('3/2 NC', LIGHT, { y: high * 0.36, size: t * 0.8, bold: true, fit: wide * 0.84 });
    k.text(`${spec.volts} V DC`, INK, { y: high * 0.08, size: t, bold: true, fit: wide * 0.84 });
    if (k.near) k.text(`${d} mm`, INK, { y: -high * 0.15, size: t * 0.8, fit: wide * 0.84 });
    if (k.near) k.text(`max ${spec.maxBar} bar`, INK, { y: -high * 0.35, size: t * 0.66, fit: wide * 0.84 });
  }

  /** An open coil: copper under yellow tape in a frame of bent steel. A fast one is all magnet */
  function frame(lo = z, hi = b.up, a = x * 0.5, half = w) {
    const t = max(1.6, half * 0.17), steel = 'zinc', r = min(a, half) * 0.9;
    // one strip bent over the top, open at the two sides where the wires come out, riveted into a plate
    k.block([-a, -half, lo - 0.1], [a, half, lo + t], steel, { bevel: 0.4, corner: 0.6 });
    k.prism([[-half, lo + t * 0.5], [-half, hi, t * 1.5], [half, hi, t * 1.5], [half, lo + t * 0.5], [half - t, lo + t * 0.5],
      [half - t, hi - t, t * 0.6],
      [-half + t, hi - t, t * 0.6], [-half + t, lo + t * 0.5]], -a * 0.8, a * 0.8, steel, { axis: 'x', bevel: 0.3, corner: 0.1, crease: 40 });
    const [c0, c1] = [lo + t, hi - t], cheek = 1.1, bobbin = ['nylon', '#e3dfd0'];
    for (const [p, q] of [[c0, c0 + cheek], [c1 - cheek, c1]]) k.rod(r, p, q, bobbin, { axis: 'z', bevel: 0.3 });
    k.lathe([[r * 0.6, c0 + cheek], [r * 0.93, c0 + cheek], [r * 0.94, c1 - cheek], [r * 0.6, c1 - cheek]],
      { stuff: 'enamel', colour: COPPER, pattern: 'strands', pitch: 0.42, param: 0.8 }, { axis: 'z', bevel: 0.3 });
    const mid = (c0 + c1) / 2, high = (c1 - c0) * 0.42;
    k.lathe([[r * 0.93, mid - high / 2], [r * 0.955, mid - high / 2], [r * 0.955, mid + high / 2], [r * 0.93, mid + high / 2]], ['tape', '#c98a1a'],
      { axis: 'z', bevel: 0.02 });
    k.on({ at: [0, 0, hi] }, () => { k.rod(half * 0.34, -0.1, 0.5, 'zinc', { bevel: 0.2 });
      k.prism(hex(half * 0.56), 0.4, 2.4, 'steel', { bevel: 0.35 }); if (k.near) stud(k, half * 0.17, 2.2, 3); });
    for (const q of [-1, 1]) k.on({ at: [0, q * half, (lo + hi) / 2], out: [0, q, 0], up: [0, 0, 1] }, () => plate(a * 1.35, (hi - lo) * 0.6));
    if (k.near) for (const [u, v] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) screw(k, 3,
      { at: [u * a * 0.8, v * half * 0.74, lo + t - 0.02], head: 'pan', stuff: 'zinc' });
  }

  /** A small valve opens a large one: pilot on top of a bolted dome, joined by a copper pipe */
  function big() {
    const m = 6, r = min(w, x * 0.62), t = s.bonnet * 0.15, dome = z + s.bonnet * 0.46, seat = z + s.bonnet * 0.5;
    k.prism([[r, -w, r * 0.3], [r, w, r * 0.3], [-r, w, r * 0.3], [-r, -w, r * 0.3]], z - 0.2, z + t, 'aluminium', { axis: 'z', bevel: 0.9 });
    if (k.near) k.block([-r - 0.05, -w - 0.05, z - 0.05], [r + 0.05, w + 0.05, z + 0.5], ['gasket', '#2f6a52'], { bevel: 0, corner: r * 0.3 });
    for (const [u, v] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) {
      k.rod(m * 1.05, z + t - 0.05, z + t + 0.9, 'zinc', { axis: 'z', u: u * r * 0.8, v: v * w * 0.8, bevel: 0.2, n: k.fine(24, 8) });
      screw(k, m, { at: [u * r * 0.8, v * w * 0.8, z + t + 0.85], head: k.near ? 'cap' : 'hex', stuff: 'zinc' });
    }
    const q = min(r, w) * 0.78, wall = [[q, z + t - 0.2]];
    if (k.near) for (let i = 0; i < 2; i++) { const a = z + t + 4 + i * 6;
      wall.push([q, a], [q * 0.92, a + 0.8], [q * 0.92, a + 2.8], [q, a + 3.6]); }
    wall.push([q, dome, 3.5], [q * 0.66, seat, 1], [0, seat]);
    k.lathe(wall, skin, { axis: 'z', bevel: 0.2, n: k.fine(44, 16) });
    // the pilot
    const p = min(x * 0.29, 14.5), side = min(w * 0.44, 12.5);
    k.block([-p, -side, seat - 0.2], [p, side, seat + s.bonnet * 0.12], 'brass', { bevel: 0.5, corner: 1.5 });
    frame(seat + s.bonnet * 0.12, b.up, p * 0.92, side);
    if (k.near) {
      const g = 1.6, from = [p, 0, seat + s.bonnet * 0.06], down = [r * 0.92, 0, z + t];
      k.pipe([from, [p + 3, 0, from[2]], [down[0] - 4, 0, from[2]], [down[0] - 1, 0, from[2] - 1.5], [down[0], 0, from[2] - 5],
        [down[0], 0, down[2] + 3], down], g, 'copper', { sides: 12 });
      k.on({ at: from, out: [1, 0, 0] }, () => k.prism(hex(6.4), 0, 3.6, 'brass', { bevel: 0.4 }));
      k.on({ at: down }, () => k.prism(hex(6.4), 0, 4, 'brass', { bevel: 0.4 }));
    }
    // both ends are flanges, screwed on: one can get at the piston
    for (const e of [-1, 1]) {
      k.lathe([[0, e * (x - 0.1)], [z * 0.62, e * (x - 0.1)], [z * 0.62, e * (x + 1.2), 0.4], [0, e * (x + 1.2)]], 'aluminium',
        { axis: 'x', bevel: 0.4 });
      if (k.near) for (const [u, v] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) screw(k, 5,
        { at: [e * x, u * y * 0.74, v * z * 0.7], out: [e, 0, 0], stuff: 'black-oxide', head: 'flat' });
    }
  }

  function wires() {
    const from = piloted ? -min(x * 0.29, 14.5) * 0.92 : -x * 0.5, colours = ['#17181a', '#b3161b', '#d8d5ca'];
    // the pads of the catalogue lie beside a coil as wide as a quarter of the body
    const high = piloted ? b.up - s.bonnet * 0.2 : pads[1][2], at = piloted || open ? from + 1.6 : from;
    pads.forEach((tip, i) => {
      const [u, v, w_] = tip, end = [[u + 2.4, v, w_], tip];
      lead(k, piloted ? [[at + 1.4, v, high], [at - 2, v, high], [at - 6, v, high - 3], [u + 9, v, w_ + 4], [u + 4.5, v, w_], ...end]
        : [[at + 1.4, v, w_], [at - 1, v, w_], [(at + u) / 2, v, w_], ...end], 1.5, colours[i], { strip: 1.8, smooth: piloted });
    });
    k.block([from - 0.7, -3.3, high - 1.7], [from + (open || piloted ? 1.6 : 0.4), 3.3, high + 1.7], ['rubber', '#141416'],
      { axis: 'x', bevel: 0.35, corner: 1.2 });
  }
}
