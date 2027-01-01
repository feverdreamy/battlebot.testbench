// Display models of rams. Pneumatic ones along Y in four builds, as makers have them: a rolled stainless tube for small bores, an extruded
// profile where the wall is thick enough to hold screws, tie rods round a thin tube, and steel heads on heavy rods above 16 bar. Electric ones
// with the motor beside the screw. s as in core/catalog/forms/hardware.js: { bore, stroke, rod, wall, closed, pin, electric, motor, look, colour }
import { circle, clamp, hex, rect, spread } from './kit.js';
import { hole, lead, nut, screw } from './bits.js';
import { stuffForLook } from './stuff.js';
import { BAR, cutBack, cylinderSign, hullOf, plug, pushIn, SATIN, silencer, standOff, stud } from './gas-fittings.js';

const { PI, cos, max, min, round, sin } = Math;
const BLACK = ['anodised-matt', '#1c1e22'], INK = ['ink', '#17181b'], LIGHT = ['ink', '#e9e7df'];

/** The same lengths as the catalogue's: eyes at both ends, heads, and what lies between */
function measures(s) {
  const od = s.bore + 2 * s.wall, eye = s.pin * 1.1, back = -s.closed / 2, front = s.closed / 2, cap = max(8, od * 0.28);
  return { od, R: od / 2, eye, back, front, cap, capR: od / 2 + (s.round ? 0 : max(2, od * 0.07)), rear: back + eye * 1.7,
    nose: front - eye * 2.6 - 3, tang: max(5, s.pin * 1.2), rod: s.rod / 2, pin: s.pin / 2 };
}

export function ram(k, s, entry) {
  const g = measures(s), spec = entry.spec ?? {};
  if (s.electric) electric(k, s, g, spec);
  else {
    const build = (spec.bar ?? 10) > 16 ? heavy : s.bore <= 25 ? rolled : s.wall >= s.bore * 0.075 ? profile : tied;
    build(k, s, g, spec, entry.ports.gas.at);
  }
  k.moves('slide', () => rodAndFork(k, s, g, spec));
}

/** What the tube is made of: as the catalogue or its builder says, otherwise clear anodised aluminium */
const tubeOf = (s, usual) => (s.colour ? ['anodised', s.colour] : s.look && s.look !== 'aluminium' ? stuffForLook(s.look) : usual);

// ---------------------------------------------------------------------------------------------------------------
// Pieces that several builds share

const bow = (y, r, way, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = PI / 2 - (PI * i) / n; return [y + way * r * cos(a), way * r * sin(a)];
});

/** The tang at the back with a bush in its eye. foot: how far it widens where it meets the head · plate: a flange with four screws */
function rearEye(k, g, stuff, { foot = 1.2, bush = 'bronze', plate = 0 } = {}) {
  const { eye, back, rear, tang, pin } = g, hip = min(eye * foot, g.capR * 0.92), n = k.fine(18, 7), base = rear - (plate ? eye * 0.4 : 0);
  k.prism([[...bow(back, eye, -1, n), [base - eye * 0.12, hip * 0.98, eye * 0.35], [rear + 0.4, hip], [rear + 0.4, -hip],
    [base - eye * 0.12, -hip * 0.98, eye * 0.35]], circle(pin, k.round(pin), back, 0)], -tang / 2, tang / 2, stuff,
  { axis: 'x', bevel: min(0.6, tang * 0.08), crease: 40 });
  if (k.near) k.on({ at: [0, back, 0], out: [1, 0, 0] }, () => k.tube(pin + max(0.5, pin * 0.16), pin - 0.02, -tang / 2 - 0.12,
    tang / 2 + 0.12, bush, { bevel: 0.15 }));
  if (!plate) return;
  const r = plate, m = max(3, round(r * 0.13 + 1.2)), at = r - m * 1.05;
  k.prism([[r, -r, r * 0.45], [r, r, r * 0.45], [-r, r, r * 0.45], [-r, -r, r * 0.45]], base, rear + 0.1, stuff, { bevel: 0.45 });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) if (Math.abs(at) > tang / 2 + m * 0.7) screw(k, m,
    { at: [x * at, base, z * at], out: [0, -1, 0], stuff: 'zinc', head: k.near ? 'cap' : 'hex' });
}

/** Chromed rod, lock nut and fork. As long inside as it comes out. Drawn with the rod in */
function rodAndFork(k, s, g, spec) {
  const { eye, front: tip, nose, tang, rod, pin } = g, foot = tip - eye * 2.6, wide = tang * 1.9, slot = tang * 0.52, web = tip - eye * 1.5,
    steel = (spec.bar ?? 0) > 16 || spec.N > 5000 ? 'black-oxide' : 'zinc', bar = s.electric ? 'stainless' : 'chrome';
  k.rod(rod, min(max(g.rear + g.cap, nose - g.cap * 0.9 - s.stroke), nose - 1), foot + 0.4, bar, { bevel: min(0.4, rod * 0.2) });
  // two cheeks with a web between them, flush, so that they look like the one piece they are milled from
  const n = k.fine(18, 7), neck = min(eye, wide / 2) * 0.92, shoulder = foot + eye * 0.42;
  for (const side of [-1, 1]) {
    const [a, b] = side > 0 ? [slot, wide / 2] : [-wide / 2, -slot], out = min(0.45, (b - a) * 0.2);
    k.prism([[...bow(tip, eye, 1, n), [shoulder, -eye], [shoulder, eye]], circle(pin, k.round(pin), tip, 0)], a, b, steel,
      { axis: 'x', bevel: side > 0 ? [0.03, out] : [out, 0.03], crease: 40, corner: 0.35 });
    if (k.near) k.on({ at: [side * wide / 2, tip, 0], out: [side, 0, 0] }, () => k.ring(pin, pin + max(0.4, pin * 0.12), steel,
      { lean0: -0.9, lean1: -0.3, edge: 1 }));
  }
  k.prism(rect(2 * slot + 0.1, 2 * eye - 0.04), shoulder + 0.02, web, steel, { bevel: [0, 0.4], corner: 0.03 });
  k.lathe([[rod * 0.9, foot], [neck, foot, min(0.8, eye * 0.1)], [neck, shoulder + 0.3], [rod * 0.9, shoulder + 0.3]], steel, { bevel: 0.3 });
  // it is locked by a thin nut on the rod's thread: 3 mm is all the room there is, and the wiper needs half of it
  if (s.rod <= 16) k.prism([hex(max(s.rod * 1.45, s.rod + 2.4)), circle(rod, k.fine(24, 8))], foot - 1.5, foot - 0.1, steel, { bevel: 0.3 });
}

/** The front of every head: a low collar with the wiper round the rod */
function wiper(k, g, stuff = 'aluminium', lip = '#1f6b45') {
  const { rod, nose } = g, high = 0.95, r = min(rod * 1.8, rod + 5);
  k.lathe([[rod * 1.25, nose - 0.2], [r, nose - 0.2], [r, nose + high, 0.35], [rod * 1.3, nose + high], [rod * 1.3, nose + high - 0.7]], stuff,
    { bevel: 0.2 });
  k.lathe([[rod * 1.3, nose + 0.2], [rod * 1.28, nose + high - 0.25], [rod + 0.35, nose + high + 0.35, 0.2], [rod + 0.02, nose + high - 0.2],
    [rod + 0.02, nose + 0.2]], ['polyurethane', lip], { closed: true, bevel: 0.1 });
}

/** What is printed on the tube. In a frame on its surface: x along the tube. roll: its radius, 0 when it is flat */
function printed(k, s, spec, long, high, roll, ink) {
  const h = min(high, long * 0.3), w = long, x0 = -w / 2, big = h * 0.42, opt = { roll };
  if (long < 12) return;
  const a = k.text(`${s.bore} × ${s.stroke}`, ink, { x: x0, y: h * 0.17, size: big, bold: true, align: 'left', fit: w * 0.62, ...opt });
  const line = [`max ${spec.bar} bar`, `${spec.N} N`, `rod ${s.rod}`].join('   ');
  k.text(line, ink, { x: x0, y: -h * 0.3, size: big * 0.46, align: 'left', fit: w * 0.98, ...opt });
  if (k.near && a + h * 0.95 < w) cylinderSign(k, w / 2 - h * 0.52, h * 0.17, h * 0.72, ink, { ...opt });
}

// ---------------------------------------------------------------------------------------------------------------
// Small bores: a stainless tube rolled into the grooves of two turned heads

function rolled(k, s, g, spec, port) {
  const { R, capR, cap, rear, nose, rod } = g, tube = tubeOf(s, { stuff: 'stainless', gloss: -0.3 }), alu = 'aluminium', a = rear + cap * 1.32,
    b = nose - cap * 0.95,
    groove = max(0.45, R * 0.05);
  // the wall dips where a wheel has pressed it into the head
  const dent = (y) => [[R, y - 1.5], [R - groove, y - 0.55], [R - groove, y + 0.55], [R, y + 1.5]];
  k.lathe([[R - 1.2, a], [R, a, 0.35], ...(k.near ? dent(a + 3) : []), ...(k.near ? dent(b - 3) : []), [R, b, 0.35], [R - 1.2, b]], tube,
    { bevel: 0.3, crease: 50 });
  k.lathe([[0, rear], [capR * 0.72, rear], [capR, rear + capR * 0.2, 0.6], [capR, a - 1, 0.4], [R - 0.5, a - 1], [R - 0.5, a + 0.3]], alu,
    { bevel: 0.35 });
  k.lathe([[R - 0.5, b - 0.3], [R - 0.5, b + 0.8], [capR, b + 0.8, 0.4], [capR, nose - cap * 0.42, 0.5], [capR * 0.8, nose - cap * 0.42],
    [capR * 0.8, nose, 0.5], [rod, nose]], alu, { bevel: 0.35 });
  if (k.near) {                                             // the thread it is mounted by, and flats for a spanner
    k.lathe([[capR * 0.8 + 0.03, nose - cap * 0.4], [capR * 0.8 + 0.03, nose - 0.5]], { stuff: alu, pattern: 'thread', pitch: 1.5 }, { bevel: 0 });
    for (const x of [1, -1]) k.on({ at: [x * capR, nose - cap * 0.68, 0], out: [x, 0, 0], up: [0, 1, 0] },
      () => hole(k, max(1.6, capR * 0.18), { wrap: capR }));
  }
  wiper(k, g);
  rearEye(k, g, alu, { foot: 1.12 });
  // the port has a flat seat on the round head
  k.on({ at: [0, port[1], 0] }, () => {
    k.rod(min(cap * 0.62, 6.5), capR - 2.4, capR + 0.05, alu, { bevel: 0.3 });
    k.move(0, 0, capR, () => pushIn(k, port[2] - capR, { flats: min(11, cap * 1.1) }));
  });
  if (k.near) k.on({ at: [0, nose - cap * 0.68, capR], out: [0, 0, 1], up: [0, 1, 0] }, () => hole(k, max(1.2, R * 0.1), { wrap: capR }));
  const long = b - a - 14;
  for (const z of [1, -1]) k.on({ at: [0, (a + b) / 2, z * (R + standOff(k, R))], out: [0, 0, z], up: [z, 0, 0] },
    () => printed(k, s, spec, min(long, R * 5), R * 1.05, R, s.colour ? LIGHT : INK));
}

// ---------------------------------------------------------------------------------------------------------------
// Thick walls: one extruded profile, screwed to its heads at the corners

function profile(k, s, g, spec, port) {
  const { capR, cap, rear, nose, R } = g, tube = tubeOf(s, SATIN), a = rear + cap, b = nose - cap,
    half = capR * 0.965, m = max(4, round(capR * 0.2)), at = capR * 0.79;
  // two T-slots for reed switches on every side, their lips a hair apart
  const groove = capR * 0.11, x = capR * 0.47, outline = [];
  for (let q = 0; q < 4; q++) {
    const [c, d] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q], side = [[half, -half, capR * 0.2]];
    for (const y of [-x, x]) side.push(...(k.near
      ? [[half, y - groove * 0.55, 0.25], [half - groove * 0.8, y - groove * 0.55, 0.1], [half - groove * 0.8, y - groove, 0.15],
        [half - groove * 1.9, y - groove, 0.4], [half - groove * 1.9, y + groove, 0.4], [half - groove * 0.8, y + groove, 0.15],
        [half - groove * 0.8, y + groove * 0.55, 0.1], [half, y + groove * 0.55, 0.25]]
      : [[half, y - groove * 0.7], [half - groove * 1.4, y - groove * 0.5], [half - groove * 1.4, y + groove * 0.5], [half, y + groove * 0.7]]));
    outline.push(...side.map(([u, v, r]) => [u * c - v * d, u * d + v * c, ...(r === undefined ? [] : [r])]));
  }
  k.prism(outline, a - 0.2, b + 0.2, tube, { bevel: 0, corner: 0, crease: 25, caps: [false, false], grain: 'along' });
  for (const far of [false, true]) head(k, g, far, BLACK, { m, at, dip: capR * 0.075, top: 0 });
  wiper(k, g);
  rearEye(k, g, BLACK, { plate: min(capR * 0.62, at * 1.414 - m * 1.2) });
  k.on({ at: [0, port[1], capR] }, () => pushIn(k, port[2] - capR, { flats: min(12, cap * 1.02) }));
  k.on({ at: [0, nose - cap / 2, capR] }, () => silencer(k, min(4, cap * 0.32), 6));
  const flat = (x - groove) * 2 - 1;
  for (const z of [1, -1]) k.on({ at: [0, (a + b) / 2, z * half], out: [0, 0, z], up: [z, 0, 0] },
    () => printed(k, s, spec, min(b - a - 8, flat * 4.4), flat, 0, s.colour ? LIGHT : INK));
}

/** A cast head, square with its sides cut back between the screw bosses. far: the one the rod comes out of. top: how deep its upper side is cut */
function head(k, g, far, stuff, { m = 0, at = 0, dip = 0, top = 0, bevel = 0.95, step = true, out = 'zinc' } = {}) {
  const { capR, cap, R, rear, nose } = g, [a, b] = far ? [nose - cap, nose] : [rear, rear + cap],
    boss = m ? max(m * 1.25, (capR - at) * 1.9) : capR * 0.5;
  k.prism(cutBack(capR, capR * 0.24, boss, k.near ? [dip, top, dip, dip] : [0, 0, 0, 0]), a, b, stuff, { bevel });
  if (step && k.near) {                                     // turned after casting: the seat for the tube
    const lip = far ? [a - 1.2, a + 0.2] : [b - 0.2, b + 1.2];
    k.lathe([[R - 0.1, lip[0]], [R + 0.5, lip[0], far ? 0.3 : 0], [R + 0.5, lip[1], far ? 0 : 0.3], [R - 0.1, lip[1]]], 'aluminium');
  }
  if (!m) return;
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    // the screws sit half sunk in the corners
    const y = far ? b : a;
    screw(k, m, { at: [x * at, y - (far ? 0.02 : -0.02), z * at], out: [0, far ? 1 : -1, 0], stuff: out, head: k.near ? 'cap' : 'hex' });
  }
  if (!k.near) return;
  // cushion screw on one side, and what the port is, cast in
  k.on({ at: [capR - dip, (a + b) / 2, 0], out: [1, 0, 0], up: [0, 0, 1] }, () => plug(k, min(cap * 0.42, 7), { stuff: 'brass' }));
}

// ---------------------------------------------------------------------------------------------------------------
// Thin walls: a round tube held between its heads by four rods

function tied(k, s, g, spec, port) {
  const { capR, cap, R, rear, nose } = g, tube = tubeOf(s, SATIN), off = capR * 0.8, tie = max(1, g.od * 0.045),
    big = s.bore >= 50, stuff = big ? ['aluminium-cast', '#c9cacb'] : BLACK, m = max(3, round(tie * 2)), dip = capR * (big ? 0.1 : 0.07);
  k.rod(R, rear + cap * 0.7, nose - cap * 0.7, tube, { bevel: 0, ends: [false, false] });
  for (const far of [false, true]) head(k, g, far, stuff, { dip, bevel: 0.95 });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    k.rod(tie, rear + 0.5, nose - 0.5, BAR, { u: x * off, v: z * off, bevel: 0.1, n: k.fine(18, 6) });
    if (!k.near) {
      for (const [y, way] of [[rear, -1], [nose, 1]]) k.prism(hex(m * 1.8, x * off, z * off), min(y, y + way * m * 0.8),
        max(y, y + way * m * 0.8), 'zinc', { bevel: 0 });
      continue;
    }
    nut(k, m, { at: [x * off, rear + 0.02, z * off], out: [0, -1, 0], stud: m * 0.35, turn: 12 });
    screw(k, m, { at: [x * off, nose - 0.02, z * off], out: [0, 1, 0], stuff: 'zinc' });
  }
  if (big) tieBracket();
  wiper(k, g);
  rearEye(k, g, stuff, { plate: capR * 0.6 });
  cushion();
  k.on({ at: [0, port[1], capR] }, () => pushIn(k, port[2] - capR, { flats: big ? 14 : 11 }));
  k.on({ at: [0, nose - cap / 2, capR] }, () => silencer(k, min(4.4, cap * 0.3), big ? 11 : 7));
  const long = nose - rear - 2 * cap;
  for (const z of [1, -1]) k.on({ at: [0, (rear + nose) / 2, z * (R + standOff(k, R))], out: [0, 0, z], up: [z, 0, 0] },
    () => printed(k, s, spec, min(long * 0.72, R * 3.4), R * 0.92, R, s.colour ? LIGHT : INK));

  function cushion() {
    if (!k.near) return;
    for (const y of [rear + cap / 2, nose - cap / 2]) k.on({ at: [capR - dip, y, 0], out: [1, 0, 0], up: [0, 0, 1] },
      () => plug(k, min(cap * 0.42, 8), { stuff: 'brass' }));
  }

  /** A reed switch clamped to one of the rods, for the end of the stroke */
  function tieBracket() {
    const y = nose - cap - s.bore * 0.32, l = 11;
    k.on({ at: [off, y, off], out: [1, 0, 1], up: [0, 1, 0] }, () => {
      k.block([-3.4, -l * 0.5, -tie - 0.8], [3.4, l * 0.5, tie + 1.2], ['nylon-glass', '#1b1c1f'], { bevel: 0.6 });
      if (k.near) screw(k, 2.5, { at: [0, 0, tie + 1.2], head: 'pan', stuff: 'zinc' });
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Above 16 bar: steel heads, thick rods, a bolted gland. More hydraulics than compressed air

function heavy(k, s, g, spec, port) {
  const { capR, cap, R, rear, nose, rod } = g, tube = tubeOf(s, { ...SATIN, colour: [0.45, 0.465, 0.49] }), steel = 'black-oxide', off = capR * 0.79,
    tie = max(1.4, g.od * 0.055), m = max(3, round(tie * 2)), flats = m * 1.62;
  k.rod(R, rear + cap * 0.7, nose - cap * 0.7, tube, { bevel: 0, ends: [false, false] });
  for (const [a, b] of [[rear, rear + cap], [nose - cap, nose]]) {
    const c = capR * 0.14;
    k.prism([[capR, -capR, c], [capR, capR, c], [-capR, capR, c], [-capR, -capR, c]], a, b, steel, { bevel: min(1.2, capR * 0.05) });
    const inner = a < 0 ? [b - 0.2, b + 2] : [a - 2, a + 0.2];
    if (k.near) k.lathe([[R - 0.1, inner[0]], [R + 1, inner[0], 0.4], [R + 1, inner[1], 0.4], [R - 0.1, inner[1]]], 'steel', { bevel: 0.4, n: 64 });
  }
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    k.rod(tie, rear, nose, BAR, { u: x * off, v: z * off, bevel: 0, n: k.fine(18, 6) });
    for (const [y, way] of [[rear, -1], [nose, 1]]) k.on({ at: [x * off, y, z * off], out: [0, way, 0], turn: 15 }, () => {
      const high = way > 0 ? m * 0.8 : m * 0.95;
      if (k.near) k.rod(flats * 0.62, 0, 0.8, 'zinc', { bevel: 0.2, n: 20 });
      k.prism(hex(flats), k.near ? 0.8 : 0, high + 0.8, steel, { bevel: flats * 0.05, corner: 0.2 });
      stud(k, tie, high, high + 0.8 + (way > 0 ? 0.6 : 1.4));
    });
  }
  gland();
  rearEye(k, g, steel, { plate: 0, foot: 1.3 });
  k.on({ at: [0, port[1], capR] }, () => pushIn(k, port[2] - capR, { flats: capR > 35 ? 17 : 14, metal: true, foot: 'zinc' }));
  if (k.near) k.on({ at: [0, nose - cap / 2, capR] }, () => plug(k, min(9, cap * 0.5), { stuff: 'zinc' }));
  plate();

  function gland() {                                        // a flange that holds the seals, with a ring of screws
    const r = min(capR * 0.66, max(rod * 2.1, rod + 7)), high = 1.2, count = 6, size = capR > 35 ? 4 : 3, at = r - size * 1.25;
    k.lathe([[rod * 1.18, nose - 0.2], [r, nose - 0.2], [r, nose + high, 0.4], [rod * 1.18, nose + high, 0.3], [rod * 1.18, nose + high - 0.8]],
      'steel-turned', { bevel: 0.3 });
    if (k.near) for (const [x, z] of spread(count, at, PI / count)) screw(k, size, { at: [x, nose + high, z], out: [0, 1, 0], head: 'flat' });
    k.tube(rod * 1.17, rod, nose, nose + high + 0.15, ['polyurethane', '#b3341c'], { bevel: 0.2 });
  }

  /** Engraved steel, riveted on, bent round the tube */
  function plate() {
    const long = nose - rear - 2 * cap, w = min(long * 0.7, R * 2.9), h = min(R * 1.25, w * 0.46), b = h * 0.24;
    for (const z of [1, -1]) k.on({ at: [0, (rear + nose) / 2, z * (R + standOff(k, R))], out: [0, 0, z], up: [z, 0, 0] }, () => {
      k.panel(0, 0, w, h, { stuff: 'aluminium-blasted', gloss: -0.3 }, { roll: R, layer: 1 });
      k.panel(-w / 2 + h * 0.16, 0, h * 0.32, h, ['ink', '#c8281a'], { roll: R, layer: 2 });
      k.sign('warning', ['ink', '#f4f1e8'], { x: -w / 2 + h * 0.16, y: 0, size: h * 0.26, roll: R });
      const x = -w / 2 + h * 0.42, room = w - h * 0.52;
      k.text(`${s.bore} × ${s.stroke}`, INK, { x, y: h * 0.27, size: b, bold: true, align: 'left', roll: R, fit: room });
      k.text(`${spec.bar} bar   ${spec.N} N`, INK, { x, y: -h * 0.06, size: b * 0.7, align: 'left', roll: R, fit: room, bold: true });
      k.text(`rod ${s.rod}   wall ${s.wall}   pin ${s.pin}`, INK, { x, y: -h * 0.32, size: b * 0.5, align: 'left', roll: R, fit: room });
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Electric: a screw in a tube, turned by the motor beside it through a pair of gears

function electric(k, s, g, spec) {
  const { d, l } = s.motor, z = -(g.capR + d / 2 + 1), size = d <= 20 ? 'micro' : d <= 45 ? 'small' : 'large',
    sealed = (spec.speed ?? 50) < 20;                      // a slow one has more gears, and they run in oil
  const box = { micro: ['nylon-glass', '#1a1b1e'], small: ['aluminium-blasted', '#aeb0b3'], large: ['aluminium-blasted', '#7f8286'] }[size],
    housing = sealed ? ['paint', '#d6d3c7'] : box, y0 = g.rear, y1 = g.rear + g.cap * 1.1, wide = d * 0.48;
  tube();
  gearbox();
  if (sealed) coveredMotor(); else motor();
  leads();

  function tube() {
    const { R, rear, nose, cap, rod } = g, t = sealed ? ['paint', '#d6d3c7'] : size === 'large' ? 'black-oxide' : tubeOf(s, SATIN);
    k.rod(R - 0.15, y1 - 0.5, nose - cap * 0.55, t, { bevel: 0, ends: [false, false] });
    // the nose: guide and seal, held by set screws
    k.lathe([[R - 0.3, nose - cap], [g.capR, nose - cap, 0.4], [g.capR, nose - cap * 0.2, 0.5], [g.capR * 0.86, nose, 0.4], [rod, nose]],
      size === 'micro' ? box : 'aluminium', { bevel: 0.3 });
    wiper(k, g, size === 'micro' ? ['abs', '#1a1b1e'] : 'steel-turned', '#202124');
    if (k.near) for (const a of [0, 120, 240]) k.on({ at: [g.capR * sin(a * PI / 180), nose - cap * 0.6, g.capR * cos(a * PI / 180)],
      out: [sin(a * PI / 180), 0, cos(a * PI / 180)], up: [0, 1, 0] }, () => hole(k, max(1.8, R * 0.17), { grub: true, wrap: g.capR }));
    const ink = sealed || size !== 'large' ? INK : LIGHT, long = min((nose - cap - y1) * 0.62, R * 6.4), mid = (y1 + nose - cap) / 2,
      line = [spec.volts && `${spec.volts} V`, `${spec.N} N`, spec.speed && `${spec.speed} mm/s`].filter(Boolean).join('   ');
    for (const x of [1, -1]) k.on({ at: [x * (R - 0.15 + standOff(k, R)) * 0.8, mid, (R - 0.15 + standOff(k, R)) * 0.6], out: [x * 0.8, 0, 0.6],
      up: [-x * 0.6, 0, 0.8] },
      () => {
        const h = R * 0.95, roll = R - 0.15;
        k.panel(0, 0, long + h * 0.5, h, sealed || size !== 'large' ? ['film', '#e9e7df'] : ['film', '#26282d'], { roll, layer: 1 });
        k.panel(-long / 2 - h * 0.12, 0, h * 0.26, h, ['film', sealed ? '#3a6ea5' : '#e2a01b'], { roll, layer: 2 });
        k.text(`${s.stroke} mm`, ink, { x: -long / 2 + h * 0.2, y: h * 0.18, size: h * 0.34, bold: true, align: 'left', roll, fit: long * 0.5 });
        k.text(line, ink, { x: -long / 2 + h * 0.2, y: -h * 0.24, size: h * 0.19, align: 'left', roll, fit: long * 0.86 });
        arrow(long / 2 - h * 0.55, h * 0.18, h * 0.8, roll, ink);
      });
  }

  /** Both ways: it pushes and pulls */
  function arrow(x, y, w, roll, ink) {
    k.panel(x, y, w * 0.8, w * 0.07, ink, { roll, layer: 4 });
    if (k.near) for (const side of [1, -1]) for (const t of [0, 1, 2]) k.panel(x + side * (w * 0.5 - t * w * 0.07), y, w * 0.07,
      w * (0.05 + t * 0.12), ink, { roll, layer: 4 });
  }

  function gearbox() {
    const n = k.fine(20, 7), shape = (inn) => hullOf(g.capR - inn, 0, wide - inn, z, n),
      seam = y0 + (y1 - y0) * 0.36;
    // two halves on a gasket
    k.prism(shape(0), y0, seam - 0.12, housing, { bevel: [min(1.4, g.cap * 0.14), 0.25], crease: 30 });
    if (k.near) k.prism(shape(0.45), seam - 0.2, seam + 0.2, sealed ? ['gasket', '#2d6b4b'] : 'dark', { bevel: 0, crease: 30, caps: [false, false] });
    k.prism(shape(0), seam + 0.12, y1, housing, { bevel: [0.25, min(1, g.cap * 0.1)], crease: 30 });
    const m = clamp(round(d * 0.085), 2, 6), spots = [];
    const lean = Math.asin(clamp((wide - g.capR) / (g.capR + d / 2 + 1), -0.98, 0.98)), inn = m * 1.05;
    for (const x of [1, -1]) {
      spots.push([x * (g.capR - inn) * cos(0.7), (g.capR - inn) * sin(0.7)],
        [x * (wide - inn) * cos(lean + 0.1), z + (wide - inn) * sin(lean + 0.1)]);
      spots.push([x * (wide - inn) * cos(-0.95), z + (wide - inn) * sin(-0.95)]);
    }
    for (const [x, v] of spots) if (Math.hypot(x, v) > g.eye * 1.35 || v < 0) screw(k, m, { at: [x, y0 + 0.02, v], out: [0, -1, 0],
      head: size === 'micro' ? 'pan' : sealed ? 'button' : 'cap', stuff: size === 'micro' ? 'zinc' : 'black-oxide' });
    // the bosses of both shafts show on the cover
    if (size !== 'micro') k.lathe([[0, y0 - 1.1], [wide * 0.34, y0 - 1.1, 0.5], [wide * 0.4, y0 + 0.2]], housing, { v: z, bevel: 0.3 });
    if (size === 'large') ribs();
    rearEye(k, g, size === 'micro' ? housing : 'zinc', { foot: 1.15, bush: size === 'micro' ? 'steel' : 'bronze' });
    if (k.near && size !== 'micro') k.on({ at: [0, y0 - 1.1, z], out: [0, -1, 0], up: [0, 0, 1] },
      () => plug(k, min(9, wide * 0.36), { stuff: 'brass' }));
  }

  function ribs() {                                         // on the cover, from boss to rim
    for (const a of [-150, -120, -60, -30]) {
      const c = cos(a * PI / 180), q = sin(a * PI / 180);
      k.on({ at: [c * wide * 0.6, y0 + 0.2, z + q * wide * 0.6], out: [0, -1, 0], up: [c, 0, q] },
        () => k.block([-1.1, -wide * 0.24, 0], [1.1, wide * 0.24, 1.2], housing, { bevel: 0.4 }));
    }
  }

  function motor() {
    const r = d / 2, a = y1 - 0.4, b = g.rear + g.cap + l, bell = size === 'micro' ? l * 0.13 : l * 0.2, end = b - bell,
      can = size === 'large' ? ['paint', '#17181b'] : size === 'small' ? { stuff: 'nickel', colour: [0.60, 0.61, 0.62], gloss: -0.3 } : 'nickel';
    const inside = r - max(0.4, r * 0.05);
    const open = k.near && size === 'small' ? [end - l * 0.17, end - l * 0.06] : null, lip = size === 'micro' ? 0.4 : 0.7;
    if (open) {                                             // one looks at the windings through four windows in the can
      k.lathe([[inside, a], [r, a], [r, open[0]], [inside, open[0]], [inside, open[0] - 3]], can, { v: z, bevel: 0.2 });
      k.lathe([[inside, open[1] + 2], [inside, open[1]], [r, open[1]], [r, end, lip], [inside * 0.9, end]], can, { v: z, bevel: 0.2 });
      for (let i = 0; i < 4; i++) k.lathe([[inside, open[0] - 0.1], [inside, open[1] + 0.1], [r, open[1] + 0.1], [r, open[0] - 0.1]], can,
        { v: z, closed: true, bevel: 0.05, from: i * 90 - 21, to: i * 90 + 21, n: 24 });
      k.shade(0.6, () => k.lathe([[r * 0.78, open[0] - 1.5], [r * 0.78, open[1] + 1.5]],
        { stuff: 'enamel', colour: '#9c3f14', pattern: 'strands', pitch: 0.5 },
        { v: z, bevel: 0, n: 28 }));
      for (const y of [open[0] - 1.6, open[1] + 1]) k.rod(inside, y, y + 0.6, 'dark', { v: z, bevel: 0, n: 28 });
    } else k.lathe([[inside, a], [r, a], [r, end, lip], [inside * 0.9, end]], can, { v: z, bevel: 0.4 });
    // the end with the brushes
    const cap = size === 'large' ? ['aluminium-blasted', '#9a9da1'] : ['nylon-glass', size === 'micro' ? '#e4dfd0' : '#1a1b1e'];
    k.lathe([[inside * 0.98, end - 0.2], [inside * 0.98, b - r * 0.12, r * 0.1], [r * 0.45, b, r * 0.05], [0, b]], cap, { v: z, bevel: 0.3 });
    if (size === 'micro') {
      if (k.near) for (const x of [1, -1]) k.on({ at: [x * r, (a + end) / 2, z], out: [x, 0, 0], up: [0, 1, 0] },
        () => k.panel(0, 0, r * 0.05, (end - a) * 0.96, ['dark', '#55565a'], { layer: 1 }));
      return;
    }
    if (k.near) {
      for (const x of [1, -1]) {                             // brush caps
        k.on({ at: [x * inside * 0.95, b - bell * 0.5, z], out: [x, 0, 0], up: [0, 1, 0] }, () => plug(k, min(bell * 0.62, r * 0.42),
          { stuff: ['phenolic', '#241814'], out: (r - inside) * 0.9 + 0.2 }));
      }
      for (const [x, v] of spread(size === 'large' ? 4 : 2, r * 0.68, size === 'large' ? PI / 4 : PI / 2)) screw(k, size === 'large' ? 5 : 3,
        { at: [x, b - r * 0.1, z + v], out: [0, 1, 0], head: size === 'large' ? 'hex' : 'pan', stuff: 'zinc' });
    }
    if (size === 'large') for (const y of [a + l * 0.03, end - l * 0.05]) k.tube(r + 0.1, r - 0.6, y, y + l * 0.02, 'zinc', { v: z, bevel: 0.2 });
    // data plate, on the outside
    const h = min((end - a) * 0.5, r * 1.1), w = r * 1.5;
    k.on({ at: [0, a + (end - a) * 0.42, z - r - standOff(k, r)], out: [0, 0, -1], up: [0, 1, 0] }, () => dataPlate(w, h, r, spec.maxA));
    for (const x of k.near ? [1, -1] : []) k.on({ at: [x * r * 0.97, a + (end - a) * 0.42, z - r * 0.24], out: [x * 0.97, 0, -0.24], up: [0, 1, 0] },
      () => dataPlate(w, h, r, spec.maxA));
  }

  function dataPlate(w, h, r, amps) {
    const dark = size === 'large';
    k.panel(0, 0, w, h, dark ? 'aluminium' : ['film', '#e9e7df'], { wrap: r, layer: 1 });
    k.panel(0, h * 0.4, w, h * 0.2, ['film', '#1d1f24'], { wrap: r, layer: 2 });
    k.text(`${spec.volts} V DC`, INK, { y: h * 0.1, size: h * 0.22, bold: true, wrap: r, fit: w * 0.84 });
    if (k.near) k.text(`max ${amps} A`, INK, { y: -h * 0.2, size: h * 0.14, wrap: r, fit: w * 0.84 });
    if (k.near) k.text('MOTOR', LIGHT, { y: h * 0.4, size: h * 0.11, wrap: r, space: 0.3 });
  }

  /** Under a cover with a rubber seal, as on machines that stand in the rain */
  function coveredMotor() {
    const r = d / 2, b = g.rear + g.cap + l, stuff = ['abs', '#2a2c30'];
    k.lathe([[r * 0.9, y1 - 0.3], [r - 0.3, y1 - 0.3], [r - 0.3, y1 + 1]], ['rubber', '#141416'], { v: z, bevel: 0.3 });
    const ring = [[r * 0.92, y1 + 0.8], [r, y1 + 0.8, 0.5], [r, y1 + 4.5, 0.5], [r * 0.955, y1 + 5.2]];
    for (let i = 0, y = y1 + 9; k.near && i < 4 && y < b - r * 0.5; i++, y += l * 0.15) ring.push([r * 0.955, y], [r * 0.985, y + 0.5],
      [r * 0.985, y + 1.5],
      [r * 0.955, y + 2]);
    ring.push([r * 0.955, b - r * 0.3, r * 0.26], [r * 0.5, b, r * 0.2], [0, b]);
    k.lathe(ring, stuff, { v: z, bevel: 0.15, n: k.fine(52, 18) });
    k.on({ at: [0, y1 + 3 + l * 0.32, z - r * 0.99 - standOff(k, r)], out: [0, 0, -1], up: [0, 1, 0] },
      () => dataPlate(r * 1.35, l * 0.34, r * 0.995, spec.maxA));
    if (k.near) for (const x of [1, -1]) k.on({ at: [x * r, y1 + 2.7, z], out: [x, 0, 0], up: [0, 1, 0] }, () => hole(k, 2, { wrap: r }));
  }

  function leads() {
    const b = g.rear + g.cap + l, od = clamp(1.1 + Math.sqrt(spec.maxA ?? 5) * 0.52, 1.7, 5), [p, q] = padsOf(s, g);
    if (sealed) k.on({ at: [0, b - 0.6, z], out: [0, 1, 0] }, () => {            // one gland for both
      k.prism(hex(d * 0.42), 0, 2.4, ['nylon', '#1a1b1e'], { bevel: 0.4 });
      k.lathe([[4.8, 2.2], [4.8, 4, 0.6], [4.5, 5.6, 0.8], [0, 5.6]], ['nylon', '#1a1b1e'], { bevel: 0.3 });
    });
    for (const [i, tip] of [p, q].entries()) {
      const from = b - (sealed ? -4 : size === 'micro' ? 0.6 : d * 0.03), x = tip[0];
      lead(k, [[x, from - 1.5, z], [x, from + 1, z], [x, (from + tip[1]) / 2 + 0.5, z], tip], od, i ? '#17181a' : '#b3161b',
        { strip: min(od * 1.4, 4), smooth: false });
      if (!sealed && k.near) k.on({ at: [x, b - d * 0.03, z], out: [0, 1, 0] },
        () => k.lathe([[od * 0.5, -1], [od * 0.92, -1], [od * 0.92, 0.9, 0.3], [od * 0.62, 2.2, 0.2], [od * 0.5, 2.2]], ['rubber', '#141416'],
        { bevel: 0.2, n: 20 }));
    }
  }
}
/** Where the two leads end, as core/catalog/forms/hardware.js has it */
const padsOf = (s, g) => [-3, 3].map((x) => [x, g.rear + g.cap + s.motor.l + 10, -(g.capR + s.motor.d / 2 + 1)]);
