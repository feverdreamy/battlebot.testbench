// Outrunners: the can with the magnets turns round a wound stator that is screwed to a plate. The same numbers as core/catalog/forms/motors.js.
// A 28 mm drone motor, a 63 mm one for a skateboard and a 120 mm one for a paraglider are not built alike, so there are designs, chosen by size and
// proportion: what a home-made motor gets is what a real one of its size would have.
import { circle, clamp, mix, spread } from './kit.js';
import { coil, hole, screw, shrink } from './bits.js';
import { BLACK, block, flush, fresh, GREY, head, lengthwise, outputShaft, phaseLeads, printOn, say, sideGrub, sides, sizeName, star, sticker,
  windowsOf } from './drive-common.js';

const { PI, asin, cos, max, min, round, sin } = Math;

/*
 * bell: plate (windows in a turned disc) or crown (arms that reach over the edge, open at the side) · n: how many · web: how deep the disc lies below the
 *   rim, as a share of its height · bright: black anodised, then the top turned bright · bolts: heads on the bell
 * base: cross (four arms) | spider (arms cut out, for the lightest) | disc (round, with windows)
 * print: block | tall (along the shaft) | band
 */
const FLAT = [
  { most: 60, bell: 'plate', cut: 'slim', n: 12, web: 0.3, base: 'spider', print: 'low' },
  { most: Infinity, bell: 'crown', n: 14, web: 0, width: [0.10, 0.12], base: 'disc', print: 'low', bright: true },
];
const LONG = [
  { most: 31, slim: 0.75, bell: 'crown', n: 6, web: 0.15, sweep: 0.5, width: [0.3, 0.42], base: 'spider', print: 'low' },
  { most: 31, slim: 1, bell: 'plate', cut: 'round', n: 8, web: 0.18, base: 'cross', print: 'block' },
  { most: 31, slim: 1.15, bell: 'plate', cut: 'spokes', n: 4, web: 0.3, spoke: 0.24, base: 'cross', print: 'block' },
  { most: 31, bell: 'plate', cut: 'swept', n: 6, web: 0.35, sweep: 0.55, spoke: 0.13, base: 'cross', print: 'tall' },
  { most: 39, slim: 1.2, bell: 'plate', cut: 'spokes', n: 3, web: 0.3, spoke: 0.34, extra: true, base: 'cross', print: 'block' },
  { most: 39, bell: 'crown', n: 6, web: 0.1, width: [0.2, 0.3], base: 'cross', print: 'tall' },
  { most: 46, bell: 'plate', cut: 'swept', n: 8, web: 0.35, sweep: 0.62, spoke: 0.11, base: 'cross', print: 'band' },
  { most: 57, slim: 1.13, bell: 'plate', cut: 'pairs', n: 5, web: 0.3, spoke: 0.12, base: 'disc', print: 'block' },
  { most: 57, slim: 1.22, bell: 'crown', n: 8, web: 0.12, width: [0.17, 0.22], base: 'disc', print: 'tall' },
  { most: 57, bell: 'plate', cut: 'spokes', n: 6, web: 0.4, spoke: 0.15, bright: true, base: 'disc', print: 'band' },
  { most: 72, slim: 1.1, bell: 'crown', n: 10, web: 0.1, sweep: 0.34, width: [0.15, 0.17], base: 'disc', print: 'block', bright: true },
  { most: 72, bell: 'plate', cut: 'swept', n: 12, web: 0.3, sweep: 0.42, spoke: 0.1, base: 'disc', print: 'tall', bright: true },
  { most: 95, bell: 'plate', cut: 'spokes', n: 7, web: 0.3, spoke: 0.16, bolts: 7, base: 'disc', print: 'block', bright: true },
  { most: 114, bell: 'crown', n: 9, web: 0.08, width: [0.2, 0.17], bolts: 9, base: 'disc', print: 'tall', bright: true },
  { most: Infinity, bell: 'plate', cut: 'swept', n: 10, web: 0.45, sweep: 0.3, spoke: 0.11, bolts: 10, base: 'disc', print: 'band' },
];
export function designOf({ d, l }) {
  const long = l / d;
  return long < 0.45 ? FLAT.find((x) => d <= x.most) : LONG.find((x) => d <= x.most && (!x.slim || long < x.slim));
}

/** Everything that is measured, from the catalogue's numbers and the winding it was built with */
function sizes(s, built, design) {
  const { l, d } = s, R = d / 2, back = -l / 2, front = l / 2, thick = max(1.6, d * 0.05), flat = l < 0.45 * d,
    from = back + thick + max(1.5, l * 0.07), cap = max(1.6, l * (flat ? 0.12 : 0.08)), top = back + thick, room = front - cap - from,
    wall = max(1.2, R * 0.11), statorR = min((built.stator?.d ?? d * 0.79) / 2, R - wall - max(0.5, min(1.2, R * 0.05))),
    stack = max(1, min(built.stator?.h ?? room * 0.6, room * 0.74)), magnet = statorR + max(0.3, R * 0.02);
  return { l, d, R, back, front, thick, from, cap, top, room, statorR, stack, magnet, steel: magnet + (R - magnet) * 0.62, rim: front - cap,
    mid: from + room * 0.48, shaft: s.shaft / 2, slots: built.slots ?? 12, poles: built.poles ?? 14,
      wire: built.wire ?? clamp(d * 0.008, 0.2, 0.5),
    // open at the side, a bell takes a little more of the height
    skirt: design.bell === 'crown' ? min(cap * 0.8, room * 0.1) : 0, boss: max(s.shaft * 0.9, R * 0.24), rise: s.rise ?? max(1, d * 0.04) };
}

export function outrunner(k, s, entry) {
  const design = designOf(s), m = sizes(s, entry.spec?.built ?? {}, design);
  body(k, s, m, design, entry);
  const pads = entry.ports?.leads?.padsAt;
  if (pads) leads(k, s, m, pads, entry);
}

/** Without its leads: the same motor sits behind a gearbox, with nothing of its shaft or its base to be seen (s.behind, s.out = 0) */
export function body(k, s, m, design, entry) {
  if (s.behind) k.lathe([[m.R * 0.93, m.back, 0], [m.R * 0.93, m.top, 0], [m.R * 0.5, m.top, 0], [m.R * 0.5, m.mid]], 'aluminium',
    { bevel: k.fine(0.3, 0), n: k.fine(40, 16) });
  else { BASES[design.base](k, s, m); neck(k, m); }
  stator(k, m); k.moves('spin', () => rotor(k, s, m, design, entry));
}
export const bare = (s, built) => { const design = designOf(s); return [sizes(s, built, design), design]; };

// ---------------------------------------------------------------------------------------------------------------
// What stands still

const mounts = (k, s) => spread(4, s.pcd / 2).map(([x, z]) => circle(s.thread * 0.52, k.fine(16, 6), x, z));

const BASES = {
  // the pressed cross that comes in the bag with it, four sunk screws in its middle
  cross(k, s, m) {
    const { R, back, top, shaft } = m, hub = R * 0.5, arm = R * 0.97, half = R * 0.2, out = [];
    for (let q = 0; q < 4; q++) {
      const [c, d] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q];
      for (const [x, y, r] of [[hub * 0.82, -half, R * 0.2], [arm, -half, half * 0.95], [arm, half, half * 0.95], [hub * 0.82, half, R * 0.2]])
        out.push([x * c - y * d, x * d + y * c, r]);
    }
    k.prism([out, circle(shaft * 1.9, k.fine(24, 10)), ...mounts(k, s)], back, top, 'aluminium', { bevel: [0.35, 0.2], crease: 40 });
    if (k.near) for (const [x, z] of spread(4, hub * 0.72, PI / 4)) flush(k, clamp(R * 0.12, 1.6, 4), { at: [x, back, z], out: [0, -1, 0] });
  },
  // milled away to what has to be there: four lugs on a ring
  spider(k, s, m) {
    const { R, back, top, shaft } = m, ring = max(s.pcd / 2 + s.thread * 1.05, R * 0.6), lug = s.thread * 1.25, hub = max(shaft * 2.4, R * 0.24),
      line = [];
    for (let i = 0; i < 4; i++) {
      const a = (PI / 2) * i, w = asin(min(0.9, lug / ring));
      for (const [r, t] of [[ring * 0.86, -PI / 4], [ring * 0.86, -PI / 4 + 0.3], [ring * 0.9, -w], [R * 0.95, -asin(lug * 0.7 / R)],
        [R * 0.95, asin(lug * 0.7 / R)], [ring * 0.9, w],
          [ring * 0.86, PI / 4 - 0.3]]) line.push([r * cos(a + t), r * sin(a + t), r > ring ? lug * 0.6 : R * 0.05]);
    }
    const holes = [circle(shaft * 1.9, k.fine(22, 10)), ...mounts(k, s)], ro = ring * 0.74;
    if (ro - hub > R * 0.12) holes.push(...windowsOf(4, ro, hub * 1.15, s.thread * 2.5, { corner: R * 0.05, near: k.near }));
    k.prism([line, ...holes], back, top, 'aluminium', { bevel: [0.3, 0.2], crease: 34, corner: 0.6 });
  },
  // a turned plate with windows for air between the holes, and the ring that keeps the shaft in
  disc(k, s, m) {
    const { R, back, top, shaft } = m, ri = max(shaft * 2.9, R * 0.3), ro = R * 0.8, lug = max(s.thread * 2.7, R * 0.2),
      holes = [circle(shaft * 1.9, k.fine(30, 12)), ...mounts(k, s), ...windowsOf(4, ro, ri, lug, { corner: R * 0.08, near: k.near })];
    k.prism([circle(R * 0.93, k.fine(48, 20)), ...holes], back + m.thick * 0.12, top, 'aluminium', { bevel: [0.4, 0], crease: 34 });
    // the lands it really sits on
    if (k.near) for (const [x, z] of spread(4, s.pcd / 2)) k.lathe([[s.thread * 1.12, back + m.thick * 0.2], [s.thread * 1.12, back],
      [s.thread * 0.52, back]], 'aluminium',
      { u: x, v: z, bevel: 0, n: 18 });
    else k.tube(s.pcd / 2 + s.thread, s.pcd / 2 - s.thread, back, back + m.thick * 0.2, 'aluminium', { bevel: 0, n: 16 });
    if (k.near) for (const [x, z] of spread(4, ri * 0.8, PI / 4)) flush(k, clamp(R * 0.07, 2, 4),
      { at: [x, back + m.thick * 0.12, z], out: [0, -1, 0] });
  },
};

/** The tube the bearings sit in, the rear bearing and the ring that holds the shaft */
function neck(k, { R, back, top, from, mid, shaft }) {
  const hub = R * 0.5;
  k.lathe([[shaft * 1.9, top - 0.3], [hub, top - 0.3], [hub, top + (from - top) * 0.35, 0.4], [R * 0.72, from - 0.6, 0.6],
    [R * 0.72, from + 0.5],
    [hub * 0.8, from + 0.9], [hub * 0.62, mid]], 'aluminium', { bevel: 0, n: k.fine(28, 10) });
  k.shade(0.75, () => {
    k.lathe([[shaft * 1.95, back + 0.5], [shaft * 1.55, back + 0.5], [shaft * 1.55, back + 0.8], [shaft * 1.12, back + 0.75],
      [shaft * 1.12, top]],
      'steel', { bevel: 0, n: k.fine(30, 10), inside: false });
    if (k.near) k.moves('spin', () => k.lathe([[shaft * 0.5, back + 0.42], [shaft * 1.35, back + 0.42], [shaft * 1.35, back + 0.7],
      [shaft * 0.5, back + 0.7]],
      'spring-steel', { closed: true, from: 20, to: 340, bevel: 0, n: 20 }));
  });
}

/** Laminations with a coat of resin, and a coil on every tooth. What one sees through the windows, and from behind */
export function stator(k, { statorR, stack, mid, slots, wire }) {
  const yoke = statorR * 0.5, pitch = (2 * PI) / slots, stem = clamp((2 * PI * statorR * 0.72) / slots * 0.4, 0.5, 14),
    head = max(0.5, statorR * 0.07), open = max(0.35, min(statorR * 0.05, (PI * statorR) / slots * 0.3)), outline = [];
  for (let i = 0; i < slots; i++) {
    const a = i * pitch, half = pitch / 2 - open / statorR, n = k.fine(slots > 14 ? 1 : 2, 1), at = (r, t) => [r * cos(a + t), r * sin(a + t)],
      side = (r, w) => [r * cos(a) - w * sin(a), r * sin(a) + w * cos(a)];
    if (!k.near || slots > 26) { outline.push(side(yoke, -stem / 2), at(statorR, -half), at(statorR, half), side(yoke, stem / 2)); continue; }
    outline.push(at(yoke, -pitch * 0.42), side(yoke + 0.3, -stem / 2), side(statorR - head * 1.5, -stem / 2), at(statorR - head, -half));
    for (let j = 0; j <= n; j++) outline.push(at(statorR, half * (-1 + (2 * j) / n)));
    outline.push(at(statorR - head, half), side(statorR - head * 1.5, stem / 2), side(yoke + 0.3, stem / 2), at(yoke, pitch * 0.42));
  }
  const lo = mid - stack / 2, hi = mid + stack / 2, coat = min(0.35, stack * 0.12);
  if (k.near) k.prism(outline, lo, hi, { stuff: 'lamination', pattern: 'sheets', pitch: 0.35 }, { bevel: 0, crease: 20, caps: [false, false] });
  const resin = ['epoxy', '#23463c'];
  if (!k.near) k.prism(slots > 20 ? circle(statorR, 24) : outline, lo - coat, hi + coat, resin, { bevel: 0, crease: 20 });
  else for (const [a, b] of [[lo - coat, lo], [hi, hi + coat]]) k.prism(outline, a, b, resin, { bevel: 0, crease: 20, caps: [a < lo, b > hi] });
  const inner = yoke + 0.4, outer = statorR - head * 1.35, gap = (r) => (2 * PI * r) / slots - stem,
    thick = clamp(gap(inner + (outer - inner) * 0.6) / 2 - 0.12, 0.25, stem * 1.1);
  const high = stack + 2 * coat, plain = !k.near, half = high / 2 + stem * 0.32 + thick * 0.5;
  const one = { wide: stem, high, from: inner, to: outer, thick, wire: max(wire * 1.1, thick * 0.17), rounds: slots > 20 ? 1 : 4 },
    key = `coil ${[stem, high, inner, outer, thick, wire, slots].map((x) => x.toFixed(3)).join(' ')}`;
  for (let i = 0; i < slots; i++) k.on({ at: [0, mid, 0], out: [cos(i * pitch), 0, sin(i * pitch)], up: [0, 1, 0] }, () => {
    if (plain) k.block([-stem / 2 - thick, -half, inner], [stem / 2 + thick, half, outer], 'enamel', { bevel: 0 });
    else k.stamp(key, (own) => coil(own, one));
  });
}

function leads(k, s, m, pads, entry) {
  const { R, top, slots } = m, od = s.lead, start = R * 0.56, rest = top + od / 2 + 0.06, big = m.d > 76;
  phaseLeads(k, pads, od, (i, tip) => {
    const z = tip[2]; return [[-start * 0.7, rest + 0.5, z * 0.86], [-start, rest, z * 0.94], [-R * 0.8, rest, z],
      [-R * 1.03, mix(rest, tip[1], 0.5), z]];
  }, { sleeve: big ? ['#17181a', '#8f1a1d', '#c29a1a'] : '#141416', colours: big ? ['#17181a', '#17181a', '#17181a'] : undefined,
    reach: big ? 2.9 : 3.2 });
  if (k.near && slots < 40) for (const [, , z] of pads) shrink(k, [[-start * 0.55, rest + 0.9, z * 0.8], [-start * 0.8, rest + 0.3, z * 0.9],
    [-start * 1.12, rest, z * 0.97]], od / 2, '#101012', { wall: 0.3, sides: 8 });
  // a clamp keeps the heavy ones from pulling on the winding
  if (big) {
    const w = pads.at(-1)[2] - pads[0][2] + od * 1.7, x = -R * 0.86, y = rest + od * 0.35;
    k.block([x - od * 0.42, y, -w / 2], [x + od * 0.42, y + od * 0.42, w / 2], 'nylon-glass', { bevel: 0.4, axis: 'y', corner: 0.8 });
  }
  if (entry.spec?.sensored) sensorLead(k, m, od);
}

/** Five thin wires and their plug: only on a motor that says it has sensors */
function sensorLead(k, { R, top }, od) {
  const z = R * 0.62, y = top + 1.1, x = -R * 0.98, far = min(R * 0.2 + 6, max(7, od * 4) - 1), tip = -(R + far);
  ['#b3161b', '#17181a', '#d8b11f', '#2a7a3f', '#2857a6'].slice(0, k.fine(5, 3)).forEach((colour, i) => {
    const w = z + (i - 2) * 1.0; k.pipe([[-R * 0.5, y, w * 0.8], [x * 0.86, y, w], [tip + 4, y, w]], 0.45, ['silicone', colour],
      { sides: k.fine(6, 3), step: k.fine(5, 20) });
  });
  k.block([tip, y - 1.6, z - 4.2], [tip + 5, y + 1.6, z + 4.2], ['nylon', '#e9e5d8'], { bevel: 0.3 });
}

// ---------------------------------------------------------------------------------------------------------------
// What turns

function rotor(k, s, m, design, entry) {
  const accent = s.capColour ?? null, metal = accent || design.bright ? fresh(k, ['anodised', accent ?? '#22242a']) : 'aluminium';
  can(k, s, m); magnets(k, m);
  BELLS[design.bell](k, m, design, metal, accent ? null : design.bright ? 'aluminium' : null);
  const bossTop = m.front + m.rise;
  if (s.out > 0.3) outputShaft(k, { d: s.shaft, start: m.front, front: bossTop, out: s.out - m.rise });
  else k.rod(m.shaft, m.front, bossTop + 0.1, 'steel', { bevel: 0.2 });
  k.rod(m.shaft, m.back + 0.5, m.front, 'steel', { bevel: 0.2, ends: [true, false], n: k.fine(20, 8) });
  if (s.print !== false) print(k, s, m, design, entry);
}

/** The steel ring that carries the magnets: turned, blackened, with a joint where the bell sits on it */
function can(k, s, m) {
  const { from, R, steel, room } = m, rim = m.rim - m.skirt, stuff = s.colour ? ['paint', s.colour] : 'black-oxide', o = R - 0.05,
    n = sides(k, R);
  k.lathe([[steel, from + min(1.2, room * 0.2), 0], [steel, from], [o, from], [o, rim, 0]], stuff, { bevel: 0.3, n });
  // a joint one could put a fingernail in, and the grooves of a cut to size
  const line = (y, wide, shade) => k.lathe([[o + 0.01, y - wide / 2], [o + 0.01, y + wide / 2]], { stuff: 'dark', colour: shade },
    { bevel: 0, crease: 5, n });
  line(rim - 0.2, 0.4, '#0b0b0c');
  if (k.near && m.d > 24 && room > 8) for (const y of m.d > 46 ? [0.07, 0.095] : [0.08]) line(from + room * y, clamp(room * 0.008, 0.16, 0.4),
    '#030304');
}

function magnets(k, { magnet, steel, stack, mid, poles }) {
  k.shade(0.8, () => {
    const high = stack * 1.08, lo = mid - high / 2, hi = mid + high / 2, gap = 9 / poles, in_ = mix(magnet, steel, 0.55);
    k.lathe([[steel + 0.02, lo + 0.25], [in_, lo + 0.25], [in_, hi - 0.25], [steel + 0.02, hi - 0.25]], ['epoxy', '#2a2c30'],
      { bevel: 0, inside: true, n: k.fine(56, 16) });
    if (!k.near) k.lathe([[steel, lo], [magnet, lo], [magnet, hi], [steel, hi]], 'neodymium', { bevel: 0, inside: true, n: 20 });
    else for (let i = 0; i < poles; i++) {
      const a = (360 * i) / poles;
      k.lathe([[magnet, lo], [steel, lo], [steel, hi], [magnet, hi]], 'neodymium',
        { closed: true, from: a + gap, to: a + 360 / poles - gap, n: poles * max(1, min(3, round(48 / poles))), bevel: 0 });
    }
  });
}

function windows(k, m, { cut, n, spoke = 0.14, sweep = 0, extra }, ro, ri) {
  const { R } = m, w = spoke * R, { near } = k, corner = R * 0.06;
  if (cut === 'round') { const r = min((ro - ri) * 0.46, (PI * (ro + ri) / 2 / n) * 0.8), at = (ro + ri) / 2;
    return spread(n, at).map(([x, y]) => circle(r, k.fine(24, 7), x, y)); }
  if (cut === 'slim') return windowsOf(n, ro, ri, max(1, R * 0.055), { corner: R * 0.05, near });
  if (cut === 'swept') return windowsOf(n, ro, ri, w, { sweep, grow: 1.5, corner, near });
  if (cut === 'pairs') {
    // spokes in pairs, a slot between the two
    const a = (2 * PI) / n; return [...windowsOf(n, ro, ri, w * 3.1, { corner, near }), ...Array.from({ length: n }, (_, i) => {
      const t = i * a, [c, q] = [cos(t), sin(t)], h = w * 0.42, r0 = mix(ri, ro, 0.16), r1 = ro * 0.985;
      return [[r0, -h], [r1, -h], [r1, h], [r0, h]].map(([x, y]) => [x * c - y * q, x * q + y * c, h * 0.9]);
    })];
  }
  const list = windowsOf(n, ro, ri, w, { corner, near });
  if (extra) for (let i = 0; i < n; i++) { const a = (2 * PI * i) / n;
    list.push(circle(w * 0.2, k.fine(16, 5), cos(a) * mix(ri, ro, 0.68), sin(a) * mix(ri, ro, 0.68))); }
  return list;
}

const BELLS = {
  // turned from bar: a rim, a disc a little lower with windows milled through it, a boss in the middle
  plate(k, m, design, metal, bright) {
    const { R, rim, front, cap, boss } = m, web = front - cap * design.web, ch = min(0.9, cap * 0.28), ri = R * (m.d > 46 ? 0.865 : 0.85),
      n = sides(k, R),
      ro = ri - max(0.35, R * 0.018), hub = max(R * (design.cut === 'round' ? 0.42 : 0.36), boss * 1.3), top = ri + (front - web) * 0.35,
        f = k.near ? 0.15 : 0;
    k.lathe([[R - 0.05, rim, 0], [R, rim + 0.05, 0], [R, front - ch, f], [R - ch, front, f], [top, front, f], [ri, web - 0.05, 0]], metal,
      { bevel: 0, n });
    if (bright) k.lathe([[R - ch, front + 0.03], [top, front + 0.03]], bright, { bevel: 0, crease: 5, n });
    const cuts = windows(k, m, design, ro, hub);
    const soft = min(0.45, cap * 0.18);                       // the edge of the disc itself is hidden in the rim
    k.prism([circle(ri + 0.2 + soft, n), ...cuts], rim, web, metal, { bevel: [0, soft], caps: [false, true] });
    if (bright) k.on({ at: [0, web, 0], out: [0, 1, 0], up: [0, 0, -1] }, () => face(k, [circle(ri - 0.1, n), circle(boss, k.fine(24, 8)),
      ...cuts.map((line) => shrinkAway(line, min(0.5, cap * 0.2)))], bright));
    this.boss(k, m, web, metal, bright, hub);
    if (design.bolts) bolts(k, m, design.bolts, mix(ri, R, 0.42), front);
  },
  // arms that go over the edge and down to the ring: air gets in at the side as well
  crown(k, m, design, metal, bright) {
    const { R, front, cap, boss, skirt } = m, foot = m.rim - skirt, high = front - foot, lip = foot + high * 0.36,
      web = front - cap * design.web,
      hub = max(R * 0.34, boss * 1.3), ch = min(1.2, high * 0.24), ri = R * 0.87, [w0, w1] = design.width, f = k.near ? 0.2 : 0;
    k.lathe([[R, foot, 0], [R, lip, f], [ri, lip, f], [ri, foot, 0]], metal, { bevel: 0, n: sides(k, R) });
    const line = star(design.n, R - 0.01, hub, [w0 * R, w1 * R],
      { sweep: design.sweep ?? 0, steps: k.fine(4, 1), fillet: k.near ? R * 0.07 : null, tip: k.near ? 0.45 : null });
    k.prism(line, lip - 0.4, front, metal, { bevel: [0, ch], corner: f, crease: 24, caps: [k.near, true] });
    if (bright) k.on({ at: [0, front, 0], out: [0, 1, 0], up: [0, 0, -1] }, () => face(k, [line.map(([x, y, r]) => {
      const t = Math.hypot(x, y); return t > hub * 1.2 ? [x * (1 - ch * 1.15 / t), y * (1 - ch * 1.15 / t)] : [x, y, r];
      }), circle(boss, k.fine(24, 8))], bright));
    this.boss(k, m, web, metal, bright, hub);
    if (design.bolts) bolts(k, m, design.bolts, R * 0.9, front);
  },
  /** Where the shaft is held: a short collar, set screws from the side where there is room for them, holes to screw something on in the large ones */
  boss(k, m, web, metal, bright, hub) {
    const { front, rise, boss, shaft, d } = m, top = front + rise, high = top - web,
      g = clamp(shaft * 0.75, 1.4, 6) * min(1, (high * 0.6) / clamp(shaft * 0.75, 1.4, 6));
    k.lathe([[hub * 0.98, m.rim + 0.02], [hub * 0.98, m.rim - 0.8], [shaft, m.rim - 0.8]], metal, { bevel: 0.2, n: k.fine(30, 9) });
    k.lathe([[min(hub * 0.97, boss * 1.22), web - 0.05], [boss, web + high * 0.16, k.near ? high * 0.14 : 0],
      [boss, top, k.near ? min(0.45, high * 0.2) : 0], [shaft * 1.12, top, 0], [shaft, top - 0.35]],
      metal, { bevel: 0, n: k.fine(32, 10) });
    if (bright) k.lathe([[boss - 0.45, top + 0.03], [shaft * 1.14, top + 0.03]], bright, { bevel: 0, n: k.fine(30, 8) });
    if (!k.near) return;
    if (g >= 1.4) for (const a of [40, 160]) sideGrub(k, g, boss, web + high * 0.56, a, d > 60 && bright ? 'steel' : 'aluminium');
    else for (const x of [1, -1]) screw(k, max(1.6, shaft), { at: [x * mix(shaft, boss, 0.52), top - 0.02, 0], out: [0, 1, 0], head: 'grub' });
    const r = mix(boss, hub, 0.52), t = clamp((hub - boss) * 0.42, 0, 6);
    if (d > 46 && t >= 2.2) for (const [x, z] of spread(4, r, PI / 4)) hole(k, t, { at: [x, web + (bright ? 0.03 : 0), z],
      out: [0, 1, 0], thread: true });
  },
};
/** A thin turned face laid on another: what is bright on top of what is black. In the frame of the face, whose y is -z of the motor */
function face(k, outlines, stuff) {
  k.prism(outlines.map((line) => line.map(([x, y, ...r]) => [x, -y, ...r])), -0.05, 0.03, stuff,
    { bevel: 0, crease: 24, caps: [false, true], face: 'turned' });
}
/** An outline a little further out all round: what a chamfer leaves of the face beside it. Good for windows, which bend outward everywhere */
function shrinkAway(line, by) {
  let x = 0, y = 0; for (const p of line) { x += p[0] / line.length; y += p[1] / line.length; }
  return line.map((p) => { const l = Math.hypot(p[0] - x, p[1] - y) || 1, f = 1 + by / l;
    return [x + (p[0] - x) * f, y + (p[1] - y) * f, ...p.slice(2)]; });
}
const bolts = (k, { d }, n, r, y) => { for (const [x, z] of spread(n, r)) head(k, clamp(d * 0.036, 2.5, 5),
  { at: [x, y - 0.1, z], out: [0, 1, 0] }); };

// ---------------------------------------------------------------------------------------------------------------
// What it says about itself

function print(k, s, m, { print: kind }, entry) {
  const { R, from, room, slots, poles } = m, o = R - 0.05, { spec = {} } = entry, own = !sizeName(entry),
    size = sizeName(entry) ?? `${say(s.d)} x ${say(s.l)}`,
    kv = `${round(spec.kv ?? spec.rpmV ?? 0)} Kv`, more = `${slots}N${poles}P  ${say(spec.maxA ?? 0)} A max`,
      iron = spec.built?.magnets ? `${spec.built.magnets}  shaft ${say(s.shaft)} mm` : `shaft ${say(s.shaft)} mm`,
    ink = s.colour ? ['ink', '#dcd9cf'] : GREY, rim = m.rim - m.skirt, y = (from + rim) / 2 + room * 0.02;
  // twice round it, so that one always sees it
  const put = (angle, draw, option) => { for (const a of [angle, angle + 180]) printOn(k, o, y, a, draw, option); };
  if (own) { put(112, () => handmade(k, o, room, size, kv, `${slots}N${poles}P  ${spec.built?.turns ?? '?'} turns`)); return; }
  if (kind === 'low') {
    const big = min(room * 0.27, R * 0.24); put(112, () => {
      const w = k.text(size, ink, { size: big, bold: true, wrap: o, x: -R * 0.34 });
      k.panel(w * 0.5 - R * 0.34 + big * 0.55, 0, big * 0.1, big, ink, { wrap: o, layer: 2 });
      block(k, [[kv, big * 0.5], [more, big * 0.34]], ink, { x: w * 0.5 - R * 0.34 + big * 1.0, w: R * 1.1, align: 'left', wrap: o });
    });
    return;
  }
  if (kind === 'tall') { lengthwise(k, o, { y, long: room, size, kv, more, iron, ink }); return; }
  if (kind === 'band') {                                       // a painted band right round it, the figures in it
    const high = min(room * 0.22, R * 0.42), pale = s.capColour ? ['ink', s.capColour] : ['ink', '#c8c7c1'];
    k.lathe([[o + 0.03, y - high / 2], [o + 0.03, y + high / 2]], { stuff: pale[0], colour: pale[1], gloss: 0.35 },
      { bevel: 0, crease: 5, n: sides(k, R) });
    put(112, () => {
      const big = high * 0.5, w = k.text(size, BLACK, { size: big, bold: true, wrap: o, x: -R * 0.42, layer: 6, lift: 0.05 });
      block(k, [[kv, big * 0.56], [more, big * 0.36]], BLACK, { x: w * 0.5 - R * 0.42 + big * 0.5, w: R * 0.95, align: 'left', wrap: o });
    });
    return;
  }
  const big = min(room * 0.14, R * 0.2); put(112, () => {
    const w = k.text(size, ink, { y: big * 1.05, size: big, bold: true, wrap: o, space: big * 0.06 });
    sticker(k, 0, big * 0.28, max(w, R * 0.9), big * 0.07, ink, { wrap: o, layer: 2 });
    k.text(kv, ink, { y: -big * 0.42, size: big * 0.6, wrap: o, fit: max(w, R) });
    if (k.near) block(k, [[more, big * 0.3], [iron, big * 0.3]], ink, { y: -big * 1.5, w: max(w, R * 1.1), wrap: o });
  });
}

/** Somebody wound this one at the bench: a paper label with the figures, held on with clear tape */
export function handmade(k, R, room, size, kv, more) {
  const w = min(R * 1.5, 46), h = min(room * 0.72, w * 0.62);
  sticker(k, 0, 0, w, h, ['paper', '#e9e4d2'], { wrap: R, layer: 1 });
  sticker(k, 0, h * 0.32, w * 0.84, h * 0.02, ['ink', '#a53a2c'], { wrap: R, layer: 2 });
  block(k, [[size, h * 0.2, true], [kv, h * 0.17], [more, h * 0.1]], ['ink', '#23305c'], { y: -h * 0.07, w: w * 0.84, wrap: R });
}
