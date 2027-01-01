// Brushed motors: a folded steel can with a lid of plastic, the way cordless drills have them, and the large ones with machined end bells and
// brushes one can unscrew. On their own, and behind gearboxes (drive-gearbox.js). The same numbers as core/catalog/forms/motors.js.
import { circle, clamp, mix, slot, spread } from './kit.js';

import { BLACK, block, called, flush, head, onCan, outputShaft, printOn, race, rims, sides, say, star, sticker, tab, teeth,
  WHITE } from './drive-common.js';

const { PI, cos, max, min, sin } = Math;

/** Where the tabs are, as the catalogue has it */
export const tabsAt = (dm, back) => {
  const R = dm / 2, size = max(1.6, R * 0.16); return { size, x: -(R + max(4, R * 0.35)), y: back + max(1.2, R * 0.12), z: R * 0.45 };
};

export function brushedcan(k, s, entry) {
  const { spec = {} } = entry, back = -s.l / 2, front = s.l / 2, R = s.d / 2;
  canMotor(k, { dm: s.d, back, front, metalEnd: !!s.metalEnd, colour: s.colour, shaft: s.shaft, tabs: entry.ports?.leads?.padsAt,
    face: { pcd: s.pcd, holes: s.holes ?? 2, thread: s.thread },
      lines: [called(entry, s), `${say(spec.volts ?? 0, 3)} V`, `${say(spec.kv ?? 0)} rpm/V`, `${say(spec.maxA ?? 0)} A max`] });
  outputShaft(k, { d: s.shaft, start: front - 1, front: front + R * 0.12, out: s.out - R * 0.12 });
}

/*
 * dm: across, back..front: its length · shaft · tabs: [[x, y, z], …] where the wires go · metalEnd: a lid of metal
 * face: { pcd, holes, thread } when its front is to be seen; without it something else is bolted on there · u, v: its axis · finish: 'black' painted
 */
export function canMotor(k, o) {
  const at = { ...o, R: o.dm / 2, L: o.front - o.back }; at.end = max(2, at.L * 0.16);
  k.move(o.u ?? 0, 0, o.v ?? 0, () => (o.dm >= 60 ? bigMotor(k, at) : tinMotor(k, at)));
  if (o.tabs) terminals(k, at);
}

// ---------------------------------------------------------------------------------------------------------------
// The common tin can

function tinMotor(k, o) {
  const { R, L, back, front, end, dm } = o, ring = dm >= 30 && dm < 60, wrap = ring ? clamp(R * 0.05, 0.6, 1.1) : 0, r = R - wrap,
    n = sides(k, R),
    tin = o.colour ? ['paint', o.colour] : ring ? 'zinc' : 'nickel', y0 = back + end, y1 = back + end * 1.8, y2 = y1 + L * 0.24,
      soft = min(2.4, r * 0.1), wall = max(0.5, R * 0.04),
    half = ring ? 19 : 14, f = k.near ? 0.15 : 0;
  // from the windows to the front, then the bridges between the windows, then the edge that is folded over the lid
  k.lathe([[r - wall, y2, 0], [r, y2, 0], [r, front, soft], [r - soft - 0.6, front, 0]], tin, { bevel: 0, n });
  for (let i = 0; i < 4; i++) k.lathe([[r - wall, y1], [r, y1], [r, y2], [r - wall, y2]], tin,
    { closed: true, from: 90 * i - 45 + half, to: 90 * i + 45 - half, n: k.fine(56, 24), bevel: 0 });
  k.lathe([[r * 0.93, y0 - 0.5, 0], [r - 0.3, y0 - 0.35, f], [r, y0 + 0.4, f], [r, y1, 0], [r - wall, y1, 0]], tin, { bevel: 0, n });
  // the inside of the can and the floor of the lid, or one looks right through it
  k.shade(0.5, () => k.lathe([[0, y0 + 0.25], [r - wall, y0 + 0.25], [r - wall, front - 1.5], [0, front - 1.5]], 'steel-scale',
    { bevel: 0, n: k.fine(28, 12), inside: true }));
  if (k.near) {
    for (let i = 0; i < 4; i++) fold(k, r, y0, 90 * i + 20, tin);
  }
  inside(k, o, r, y0, y1, y2);
  if (ring) fluxRing(k, R, y2 + L * 0.02, front - L * 0.11, n, o.metalEnd || o.finish ? 'zinc' : 'zinc-yellow');
  if (o.face) tinFace(k, o, r - soft, tin, n); lid(k, o, r, y0, n);
  figures(k, o, ring ? R : r, ring ? y2 + L * 0.02 : y2, ring ? front - L * 0.11 : front - soft);
}

/** A tongue of the can bent over the lid with one stroke of a press */
const fold = (k, r, y, angle, tin) => onCan(k, r * 0.95, y, angle, () => {
  const long = min(2.4, r * 0.12); k.block([-r * 0.14, -long, -r * 0.06], [r * 0.14, 0.2, r * 0.035], tin, { bevel: 0.25, corner: 0.5 });
  for (const x of [-1, 1]) k.panel(x * r * 0.17, 0.9, r * 0.03, 1.6, ['dark', '#0b0b0c'], { layer: 2, lift: r * 0.052 });
});

/** A second ring of rolled steel round the can, for the field, with the gap where its ends meet */
function fluxRing(k, R, a, b, n, stuff) {
  const f = k.near ? 0.25 : 0; k.lathe([[R - 1.2, a, 0], [R, a, f], [R, b, f], [R - 1.2, b, 0]], stuff, { bevel: 0, n });
  onCan(k, R, (a + b) / 2, 190, () => {
    k.panel(0, 0, 0.5, b - a - 0.5, ['dark', '#0c0c0d'], { wrap: R, layer: 1 });
    if (k.near) for (const y of [-0.28, 0.28]) k.on({ at: [R * 0.12, y * (b - a), -0.08] },
      () => k.ring(0, R * 0.05, stuff, { lean0: 0, lean1: -0.8, shade1: 0.5, n: 14 }));
  });
}

function tinFace(k, { front, face, R, shaft, dm }, r, tin, n) {
  const holes = spread(face.holes, face.pcd / 2).map(([x, z]) => circle(face.thread * 0.47, k.fine(16, 6), x, z)), hub = R * 0.34,
    high = R * 0.12, vents = [], ball = dm > 40;
  const reach = r - 0.8 - hub * 1.25; if (reach > 2.4) for (let i = 0; i < 2; i++) for (const side of [-1, 1]) {
    const a = PI / 2 + i * PI + side * 0.42, at = (hub * 1.25 + r - 0.8) / 2;
    vents.push(slot(reach * 0.94, min(reach * 0.62, R * 0.24), at * cos(a), at * sin(a), a, k.fine(8, 2)));
  }
  k.prism([circle(r + 0.2, n), ...holes, ...vents], front - max(0.6, R * 0.05), front, tin,
    { bevel: k.fine(0.15, 0), caps: [k.near, true], face: 'milled' });
  rims(k, spread(face.holes, face.pcd / 2), face.thread * 0.94, front, 'zinc');
  k.lathe([[hub + 0.5, front - 0.02, 0], [hub, front + 0.4, 0], [hub, front + high, k.near ? min(0.5, high * 0.4) : 0],
    [hub * 0.84, front + high, 0], [hub * 0.84, front + high * 0.5, 0]], tin, { bevel: 0, n: k.fine(32, 12) });
  if (ball) race(k, { r: shaft / 2, R: hub * 0.85, y: front + high * 0.72 });
  else k.lathe([[hub * 0.86, front + high * 0.78], [shaft * 0.53, front + high * 0.86, 0.12], [shaft * 0.51, front + high * 0.3]], 'bronze',
    { bevel: 0.05, n: k.fine(24, 10) });
  if (k.near) k.shade(0.6, () => k.moves('spin',
    () => k.prism(star(9, r * 0.9, r * 0.3, [r * 0.2, r * 0.3], { sweep: 0.5 }), front - R * 0.3, front - R * 0.2, ['nylon', '#b9b4a4'],
    { bevel: 0, crease: 40 })));
}

/** What turns in there: the collector the brushes run on, the wound iron behind it. One sees it through the slots */
function inside(k, { shaft, dm, L }, r, y0, y1, y2) {
  const wide = dm >= 30, slots = wide ? 12 : 5, iron = r * 0.74, com = r * 0.34, from = mix(y1, y2, 0.42);
  k.shade(0.85, () => k.moves('spin', () => {
    k.prism(teeth(slots, iron, iron * 0.8, false), from + r * 0.16, y2 + L * 0.06, { stuff: 'lamination', pattern: 'sheets', pitch: 0.5 },
      { bevel: 0, caps: [true, false], twist: 8, steps: 1 });
    k.lathe([[com * 1.05, from - r * 0.1], [iron * 0.72, from - r * 0.06, 0.6], [iron * 0.86, from + r * 0.08, 0.6],
      [iron * 0.8, from + r * 0.17]], { stuff: 'enamel', pattern: 'strands', param: 1, pitch: 0.5 }, { bevel: 0, n: k.fine(22, 10) });
    k.lathe([[com, y0 - 0.5], [com, from - r * 0.06]], 'copper', { bevel: 0, n: k.fine(24, 10) });
    if (k.near) for (let i = 0; i < slots; i++) onCan(k, com, (y0 + from) / 2, (360 * i) / slots,
      () => k.panel(0, 0, 0.4, from - y0, ['dark', '#0b0805'], { layer: 1 }));
    k.rod(shaft / 2, y0, from, 'steel', { bevel: 0, n: 8 });
  }));
  // two brushes in their brass boxes
  for (const a of [0, 180]) onCan(k, com, mix(y0, from, 0.45), a, () => {
    k.block([-com * 0.5, -(from - y0) * 0.22, 0.1], [com * 0.5, (from - y0) * 0.22, r * 0.28], ['chip', '#2c2b2b'], { bevel: 0 });
    k.block([-com * 0.62, -(from - y0) * 0.3, r * 0.14], [com * 0.62, (from - y0) * 0.3, r * 0.56], 'brass', { bevel: k.fine(0.2, 0) });
  });
}

/** The lid with the rear bearing in it: moulded, or pressed from sheet on the better ones */
function lid(k, { back, end, R, shaft, metalEnd, dm }, r, y0, n) {
  const stuff = metalEnd ? 'zinc' : dm < 20 ? ['nylon', '#e4e0d3'] : ['nylon-glass', '#1a1b1d'], o = R * 0.93 - 0.05, c = min(1.4, end * 0.25),
    hub = R * 0.3, deep = R * 0.12, f = k.near ? 0.3 : 0;
  k.lathe([[hub, back, 0], [o - c, back, k.near ? 0.5 : 0], [o, back + c, f], [min(o, r - 0.25), y0 + 0.6, 0]], stuff, { bevel: 0, n });
  k.lathe([[shaft * 0.8, back - deep + 0.5, 0], [hub * 0.8, back - deep + 0.5, 0], [hub * 0.8, back - deep, f], [hub, back - deep, f],
    [hub, back + 0.05, 0]], stuff, { bevel: 0, n: k.fine(28, 10) });
  if (metalEnd) race(k, { r: shaft / 2, R: hub * 0.8, y: back - deep + 0.3, way: -1 });
  else k.lathe([[shaft * 0.53, back - deep + 0.9], [shaft * 0.53, back - deep + 0.35], [shaft * 0.82, back - deep + 0.35]], 'bronze',
    { bevel: 0, n: k.fine(20, 8) });
  k.moves('spin', () => k.rod(shaft * 0.5, back - deep + 0.45, back + 1, 'steel', { bevel: 0.15, n: k.fine(16, 6) }));
  if (!k.near) return;
  // ribs, slots for the brush springs, and the red dot at the pole that turns it clockwise
  k.on({ at: [0, back, 0], out: [0, -1, 0], up: [1, 0, 0] }, () => {
    for (const a of [0, 180]) k.on({ turn: a }, () => {
      const w = R * 0.34, h = (o - hub) * 0.5, y = (o + hub) / 2;
      k.block([-w / 2, y - h / 2, -0.1], [w / 2, y + h / 2, min(deep * 0.45, 0.9)], stuff, { bevel: 0.25, corner: 0.6 });
      k.on({ at: [0, y, min(deep * 0.45, 0.9)] }, () => k.flat(slot(w * 0.62, h * 0.3), ['dark', '#070708'], { layer: 1 }));
    });
    if (R > 9) for (const a of [48, 132, 228, 312]) k.on({ turn: a },
      () => k.move(0, (o + hub) / 2, 0, () => k.flat(slot((o - hub) * 0.52, R * 0.09, 0, 0, PI / 2), ['dark', '#09090a'], { layer: 1 })));
    k.sign('dot', ['ink', '#c8281e'], { x: -R * 0.56, y: -R * 0.6, size: R * 0.16, layer: 3 });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The large ones: a steel tube between two turned end bells, long bolts through both, four brushes under caps

function bigMotor(k, o) {
  const { R, L, back, front, end, shaft, face } = o, n = sides(k, R), y0 = back + end, nose = min(end, L * 0.1), y9 = front - (face ? nose : 0),
    f = k.near ? 0.3 : 0, tube = R * 0.975,
    skin = o.colour ? ['paint', o.colour] : o.finish === 'black' ? ['powder', '#1d1e21'] : 'nickel',
      bell = o.finish === 'black' ? 'aluminium-cast' : 'aluminium', c = min(3, end * 0.2);
  k.lathe([[tube, y0 - 0.2, 0], [tube, y9 + 0.2, 0]], skin, { bevel: 0, n });
  // the rear bell: turned, with windows for air in its back and a step where the tube fits over
  const inner = R * 0.34, windows = k.near ? spread(8, R * 0.6, PI / 8).map(([x, z, a]) => slot(R * 0.3, R * 0.13, x, z, a, 5)) : [];
  k.lathe([[R - c, back, 0], [R, back + c, f], [R, y0, f], [tube - 0.2, y0, 0]], bell, { bevel: 0, n });
  k.prism([circle(R - c, n), circle(inner, k.fine(32, 12)), ...windows], back, back + 3, bell,
    { bevel: k.fine(0.3, 0), face: 'turned', caps: [true, false], corner: 0.3 });
  k.shade(0.35, () => k.tube(R * 0.8, inner, back + 5, back + 5.5, ['enamel', '#5c2a10'], { bevel: 0, n: 20 }));
  k.lathe([[shaft * 0.9, back - R * 0.06, 0], [inner * 0.86, back - R * 0.12, 0], [inner, back - R * 0.12 + 1, f], [inner + 0.6, back + 0.2, 0]],
    bell, { bevel: 0, n: k.fine(36, 12) });
  race(k, { r: shaft / 2, R: shaft * 1.0 + 1, y: back - R * 0.12 + 0.5, way: -1, seal: '#141416' });
  k.moves('spin', () => k.rod(shaft / 2, back - R * 0.12 + 0.2, back + 2, 'steel', { bevel: 0.4, n: k.fine(24, 8) }));
  for (const [x, z] of spread(4, R * 0.83, PI / 4)) head(k, clamp(R * 0.11, 4, 6), { at: [x, back + 0.05, z], out: [0, -1, 0], kind: 'cap' });
  // four brushes, each under a cap one opens with a coin
  for (const a of [0, 90, 180, 270]) onCan(k, R, back + c + (end - c) * 0.52, a, () => {
    const r = min((end - c) * 0.36, R * 0.13); k.tube(r * 1.32, r * 1.02, -1.4, -0.05 + r * r * 0.0, bell, { bevel: 0.2, n: k.fine(24, 10) });
    k.lathe([[r, -1.2, 0], [r, 0.25, f], [0, 0.25, 0]], ['phenolic', '#191512'], { bevel: 0, n: k.fine(24, 10) });
    if (k.near) k.on({ at: [0, 0, 0.25], turn: 24 + a * 0.4 }, () => k.panel(0, 0, r * 1.5, r * 0.26, ['dark', '#060606'], { layer: 1 }));
  });
  if (face) bigFace(k, o, { n, y9, bell, tube, f });
  figures(k, o, tube, y0, y9);
}

function bigFace(k, { R, front, face, shaft }, { n, y9, bell, tube, f }) {
  const c = 1.6, hub = R * 0.34, high = R * 0.12,
    holes = spread(face.holes, face.pcd / 2).map(([x, z]) => circle(face.thread * 0.47, k.fine(18, 6), x, z)),
    windows = spread(6, R * 0.6, PI / 2).filter(([x, z]) => Math.abs(z) > R * 0.3).map(([x, z, a]) => slot(R * 0.3, R * 0.16, x, z, a,
      k.fine(5, 2)));
  k.lathe([[tube - 0.2, y9, 0], [R, y9, f], [R, front - c, f], [R - c, front, 0]], bell, { bevel: 0, n });
  k.prism([circle(R - c, n), ...holes, ...windows], front - 4, front, bell,
    { bevel: k.fine(0.3, 0), caps: [false, true], face: 'turned', corner: 0.3 });
  k.shade(0.35, () => k.rod(R * 0.86, front - 6, front - 5.6, ['enamel', '#5c2a10'], { bevel: 0, n: 20 }));
  k.lathe([[hub + 0.8, front - 0.05, 0], [hub, front + 0.6, 0], [hub, front + high, f], [hub * 0.86, front + high, 0],
    [hub * 0.86, front + high - 1.2, 0]], bell, { bevel: 0, n: k.fine(40, 14) });
  race(k, { r: shaft / 2, R: hub * 0.87, y: front + high - 1, seal: '#141416' });
  for (const [x, z] of spread(4, R * 0.83, PI / 4)) flush(k, clamp(R * 0.11, 4, 6), { at: [x, front, z], out: [0, 1, 0] });
}

// ---------------------------------------------------------------------------------------------------------------

/** Two brass tabs out of the side of the lid. On the large ones each in a sleeve, red for plus */
function terminals(k, { tabs, R, dm, u = 0 }) {
  const g = tabsAt(dm, 0), big = dm >= 60; tabs.forEach((tip, i) => {
    tab(k, { from: u - R * (big ? 0.8 : 0.7), tip, w: g.size, t: g.size * (big ? 0.3 : 0.32) });
    const edge = u - Math.sqrt(max(0, R * R * 0.86 - (R * 0.45) ** 2)), h = g.size * (big ? 0.42 : 0.4), w = g.size * (big ? 0.82 : 0.78),
      stuff = big ? ['nylon', i ? '#141416' : '#a81d18'] : ['nylon-glass', '#1a1b1d'];
    k.block([edge - (big ? R * 0.14 : R * 0.07), tip[1] - h, tip[2] - w], [edge + R * 0.2, tip[1] + h, tip[2] + w], stuff,
      { bevel: k.fine(0.25, 0) });
  });
}

/** What it says: stamped into the paint of the small ones, a label on the large */
function figures(k, { lines, R, dm, back, finish }, r, a, b) {
  if (!lines) return; const long = b - a, y = (a + b) / 2, [size, volts, speed, amps] = lines;
  if (dm >= 60) {
    const w = min(long * 0.72, R * 2.1), h = min(R * 0.95, w * 0.6), lap = w * 0.075;
    for (const angle of [90, 270]) printOn(k, r, y + long * 0.04, angle, () => {
      sticker(k, 0, 0, w, h, ['film', '#d9d8d2'], { roll: r, layer: 1 });
      sticker(k, -w / 2 + lap / 2, 0, lap, h, ['film', '#b5281c'], { roll: r, layer: 2 });
      const x = -w / 2 + lap * 1.8; k.text(size, BLACK, { x, y: h * 0.25, size: h * 0.2, bold: true, align: 'left', roll: r, fit: w * 0.6 });
      k.text(`${volts}  ${speed}`, BLACK, { x, y: -h * 0.06, size: h * 0.115, align: 'left', roll: r, fit: w * 0.62 });
      k.text(amps, BLACK, { x, y: -h * 0.28, size: h * 0.115, align: 'left', roll: r, fit: w * 0.62 });
      if (k.near) k.sign('warning', ['ink', '#16171b'], { x: w / 2 - h * 0.28, y: -h * 0.08, size: h * 0.36, roll: r });
    }, { along: true });
    return;
  }
  const big = min(long * 0.17, r * 0.26), ink = finish === 'black' ? WHITE : ['ink', '#2a2c31']; if (!k.near && big < 1.6) return;
  for (const angle of [100, 280]) printOn(k, r, y, angle,
    () => block(k, [[size, big, true], [`${volts}  ${speed}`, big * 0.5], [amps, big * 0.5]], ink, { w: r * 1.15, wrap: r }));
}
