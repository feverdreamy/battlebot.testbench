// Shafts and what holds things on them: bar, tube, threaded rod, collars, circlips, couplings, hubs, slipping hubs, the winch drum.
import { circle, hex, openings, spread } from './kit.js';
import { hole, metric, screw } from './bits.js';
import { alongPrint, clampRing, clampScrew, ETCHED, fillet, GROUND, machined, onFace, ringPrint, sawnEnd, sides, solid } from './rolling-shared.js';

const { PI, acos, atan2, cos, floor, max, min, sin, sqrt } = Math;
const TAU = 2 * PI;

// ---------------------------------------------------------------------------------------------------------------
// Bar

/** What is printed on bar in the shop, from the material of the entry */
const STEEL = { 'steel-4130': '4130', 'steel-4340': '4340 HARDENED', ti64: 'TI 6AL-4V', 'steel-mild': 'MILD STEEL', al6061: '6061',
  al7075: '7075' };

/** s: { d, length, kind: 'round' | 'thread' | 'hex' | 'tube', bore, look }. length is what is left of it: robots have theirs cut */
export function shaft(k, s, entry) {
  const cut = entry.spec?.maxCut && s.length < entry.spec.maxCut - 0.5 && entry.spec.stock;
  if (s.kind === 'thread') return threadedRod(k, s, cut);
  if (s.kind === 'hex') hexBar(k, s); else roundBar(k, s, cut);
  const d = s.d, size = min(2.4, d * 0.24), text = `Ø${d}${s.bore ? ` x ${s.bore}` : ''}  ${STEEL[entry.material] ?? ''}`.trim();
  if (!k.near || size < 0.7 || s.length < 30) return undefined;
  const every = max(70, d * 9), n = max(1, floor(s.length / every)), hard = s.look === 'steel-stainless';
  for (let i = 0; i < n; i++) alongPrint(k, text, (i - (n - 1) / 2) * every, s.kind === 'hex' ? d / 2 : d / 2,
    ['ink', hard ? '#4a4d54' : '#2b3550'],
    { size, fit: min(every, s.length) * 0.8 });
  return undefined;
}

/** Drawn bar has its lines along it, ground bar round it, hardened bar is plated and shines */
function barOf(s) {
  if (s.colour) return ['paint', s.colour];
  if (s.look === 'steel-stainless') return { ...GROUND, gloss: -0.12 };
  if (s.look === 'titanium') return { stuff: 'titanium', gloss: 0.25 };
  return !s.look || s.look === 'steel-ground' ? { stuff: 'steel', gloss: 0.25 } : machined(s.look, s.colour);
}

function roundBar(k, s, cut) {
  const r = s.d / 2, h = s.length / 2, stuff = barOf(s), n = sides(k, r), ri = (s.bore ?? 0) / 2, c = min(0.8, r * 0.18, h * 0.2),
    hard = s.look === 'steel-stainless', face = hard ? 'steel' : stuff;
  if (ri) {
    const e = min(c, (r - ri) * 0.25);
    k.lathe([[r - e, -h, 0], [r, -h + e, 0], [r, h - e, 0], [r - e, h, 0]], stuff, { crease: 20, n });
    k.lathe([[r - e, -h, 0], [ri + e, -h, 0], [ri, -h + e, 0], [ri, h - e, 0], [ri + e, h, 0], [r - e, h, 0]].reverse(),
      { ...named(stuff), shade: 0.9 },
      { inside: true, crease: 20, n });
    return;
  }
  // stock ends are turned, with the small cone a lathe centre ran in; an end that was sawn to length has straight marks and hardly a chamfer
  const small = cut ? min(0.25, c) : c, centre = !cut && k.near && r >= 3 ? r * 0.22 : 0;
  k.lathe([[r - small, -h, 0], [r, -h + small, 0], [r, h - small, 0], [r - small, h, 0]], stuff, { crease: 20, n });
  for (const y of [-1, 1]) {
    if (cut && k.near) {
      solid(k, circle(r - small, n), y > 0 ? h - 0.3 : -h, y > 0 ? h : -h + 0.3, 'steel', { bevel: 0, face: 'milled', caps: [y < 0, y > 0] });
    } else k.lathe(y > 0 ? [[r - small, h, 0], [centre, h, 0], [0, h - centre * 1.6]] : [[0, -h + centre * 1.6], [centre, -h, 0],
      [r - small, -h, 0]],
      face, { crease: 20, n });
    // hardened only so deep: the case shows as a ring
    if (hard && k.near && r > 2) onFace(k, y * h, y, () => k.ring((r - small) * 0.8, r - small, { stuff: 'spring-steel', gloss: 0.3 },
      { layer: 1, n }));
  }
}
const named = (stuff) => (typeof stuff === 'string' ? { stuff } : Array.isArray(stuff) ? { stuff: stuff[0], colour: stuff[1] } : stuff);

function hexBar(k, s) {
  const h = s.length / 2;
  solid(k, hex(s.d).map(([x, y]) => [x, y, min(0.4, s.d * 0.04)]), -h, h, barOf(s), { bevel: min(0.7, s.d * 0.07, h * 0.2), grain: 'along' });
}

/** Rolled thread, zinc plated. A real helix where it is short, drawn where it is long (kit.js) */
function threadedRod(k, s, cut) {
  const h = s.length / 2, { pitch } = metric(s.d), r = s.d / 2;
  k.thread(s.d, s.pitch ?? pitch, -h, h, { stuff: 'zinc', gloss: 0.1 });
  if (cut && k.near) for (const y of [-1, 1]) sawnEnd(k, circle(r - pitch * 0.6, 20), y * (h + 0.02), y, 'steel');
}

// ---------------------------------------------------------------------------------------------------------------
// Collars and circlips

export function collar(k, s, entry) {
  const ri = s.d / 2, ro = s.od / 2, h = s.w / 2, stuff = s.look || s.colour ? machined(s.look ?? 'steel-ground', s.colour) : 'black-oxide', wide = ro - ri;
  if (s.split) {
    const slit = max(0.8, s.w * 0.14), fit = clampScrew(ri, ro, s.w, slit), c = min(0.6, wide * 0.12);
    clampRing(k, { ri, ro, y0: -h, y1: h, slit, bevel: [c, c], screws: { ...fit, at: [0] }, stuff, screwStuff: { stuff: 'zinc', gloss: 0.1 } });
  } else {
    k.tube(ro, ri, -h, h, stuff, { bevel: min(0.6, wide * 0.15), n: sides(k, ro) });
    for (const [out, up] of [[[0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]]]) hole(k, max(1.5, min(s.w * 0.5, wide * 0.7)),
      { at: out.map((x) => x * ro), out, up, wrap: ro, stuff, grub: true });
  }
  const light = stuff === 'black-oxide' ? ['ink', '#9a9da3'] : ETCHED, say = `${s.d} mm`;
  if (!k.near) return;
  const size = min(2.4, wide * 0.42);
  for (const way of [1, -1]) if (size > 0.5) onFace(k, way * h, way,
    () => k.arcText(say, light, { r: (ri + ro) / 2 - 0.1, size, angle: -90, inside: true }));
}

/** An open ring of spring steel, stamped, oiled black, with two ears for the pliers. It is widest opposite the opening */
export function circlip(k, s) {
  const ri = s.d / 2, ro = s.od / 2, h = s.w / 2, gap = ri * 0.5, wide = max(1.1, s.ear * 0.42), top = ri + s.ear, n = k.fine(56, 24),
    off = (ro - ri) * 0.16, R = ro - off, x0 = gap / 2, x1 = x0 + 2 * wide, eye = wide * 0.42, ey = top - wide * 1.05, ex = x0 + wide;
  // the inside from the right ear round to the left one, back along the outside. The outside is a circle a little lower
  const from = PI / 2 - Math.asin(min(1, x0 / ri)), foot = sqrt(max(0, R * R - x1 * x1)) - off, a1 = atan2(foot + off, x1), out = [];
  for (let i = 0; i <= n; i++) { const a = from - ((TAU - 2 * (PI / 2 - from)) * i) / n; out.push([ri * cos(a), ri * sin(a)]); }
  out[0][2] = 0; out[n][2] = 0;
  out.push([-x0, top, wide * 0.8], [-x1, top, wide * 0.9], [-x1, foot + 0.15, wide * 0.5]);
  for (let i = 1; i < n; i++) { const a = PI - a1 + ((PI + 2 * a1) * i) / n; out.push([R * cos(a), R * sin(a) - off]); }
  out.push([x1, foot + 0.15, wide * 0.5], [x1, top, wide * 0.9], [x0, top, wide * 0.8]);
  solid(k, [out, ...[-1, 1].map((q) => circle(eye, k.fine(18, 6), q * ex, ey))], -h, h, { stuff: 'black-oxide', gloss: 0.12 },
    { bevel: [0.04, min(0.16, s.w * 0.18)], crease: 30, face: 'milled' });
}

// ---------------------------------------------------------------------------------------------------------------
// Couplings and hubs

/** A sleeve over the ends of two shafts, slit and cut across, so that each half clamps by itself. d at -Y, d2 at +Y */
export function coupling(k, s) {
  const ro = s.od / 2, h = s.w / 2, g = max(0.35, s.w * 0.018), slit = max(0.8, ro * 0.1), stuff = machined(s.look ?? 'steel-ground', s.colour),
    c = min(1, ro * 0.08), half = h - g, r1 = s.d / 2, r2 = s.d2 / 2,
    fit = (ri) => { const one = clampScrew(ri, ro, half / 2, slit); return { ...one, at: [] }; },
    low = fit(r1), high = fit(r2), spots = (one) => [half * 0.27, half * 0.74].map((f) => f + g);
  low.at = spots(low).map((y) => -y).reverse(); high.at = spots(high);
  clampRing(k, { ri: r1, ro, y0: -h, y1: -g, slit, bevel: [c, 0], screws: low, stuff });
  clampRing(k, { ri: r2, ro, y0: g, y1: h, slit, bevel: [0, c], screws: high, stuff });
  // what the cut across leaves standing, on the side away from the slit
  const back = 72;
  k.lathe([[ro, -g - 0.01, 0], [ro, g + 0.01, 0]], stuff, { from: 270 - back, to: 270 + back, caps: false, n: sides(k, ro) });
  k.shade(0.5, () => k.lathe([[min(r1, r2), -g], [ro - 0.02, -g], [ro - 0.02, g], [min(r1, r2), g]], stuff,
    { closed: true, from: 270 - back, to: 270 + back, bevel: 0, n: sides(k, ro) }));
  if (!k.near) return;
  const size = min(3, ro * 0.17);
  for (const [y, d] of [[-(g + half / 2), s.d], [g + half / 2, s.d2]]) k.on({ at: [0, y, -ro], out: [0, 0, -1], up: [0, 1, 0] },
    () => k.text(`${d} mm`, ETCHED, { size, wrap: ro }));
}

/** The hole of a hub, with the slot for the key above it */
function boreOf(k, d, key) {
  const r = d / 2, n = sides(k, r); if (!key) return circle(r, n);
  const w = d * 0.14, a = acos(w / r), from = PI - a, m = n - 4, out = [];
  for (let i = 0; i <= m; i++) { const t = from + ((TAU - (from - a)) * i) / m; out.push([r * cos(t), r * sin(t)]); }
  return [...out, [w, d * 0.62, d * 0.02], [-w, d * 0.62, d * 0.02]];
}

/** A flange with a bolt circle at -Y and a boss towards +Y, turned from bar. s: { d, od, w, flangeT, boss, pcd, holes, bolt, key, slips } */
export function hub(k, s, entry) {
  const h = s.w / 2, at = -h + s.flangeT, R = s.od / 2, B = s.boss / 2, steel = /steel/.test(entry.material ?? '') && !s.look,
    stuff = steel ? 'steel-turned' : machined(s.look, s.colour), c = min(0.5, s.flangeT * 0.14, max(0.05, R - s.pcd / 2 - s.bolt * 0.54) * 0.4),
      bore = boreOf(k, s.d, s.key), n = sides(k, R),
    tap = s.bolt * 0.47, places = spread(s.holes, s.pcd / 2, PI / s.holes);
  solid(k, [circle(R, n), bore, ...places.map(([x, z]) => circle(s.bolt * 0.54, k.fine(16, 6), x, z))], -h, at, stuff, { bevel: c, crease: 40 });
  // tapped
  if (k.near) k.shade(0.7, () => {
    const m = metric(s.bolt), thread = { ...named(stuff), pattern: 'thread', pitch: m.pitch };
    for (const [x, z] of places) k.lathe([[tap, -h + 0.5], [tap, at - 0.5]], thread, { u: x, v: z, inside: true, n: 14, bevel: 0 });
  });
  solid(k, [circle(B, sides(k, B)), bore], at - 0.2, h, stuff, { bevel: [0, min(0.8, (B - s.d / 2) * 0.2)], crease: 40, caps: [false, true] });
  if (s.slips) clutch(k, s, stuff, at); else fillet(k, B, at, min(1.6, (s.pcd / 2 - B - s.bolt * 0.6) * 0.5), stuff);
  // two set screws, a quarter turn apart
  const y = at + (h - at) * (s.slips ? 0.82 : 0.52), grub = max(1.6, s.bolt * 0.9);
  for (const out of [[0, 0, 1], [1, 0, 0]]) hole(k, min(grub, (h - at) * (s.slips ? 0.3 : 0.6)),
    { at: out.map((x, i) => x * B + (i === 1 ? y : 0)), out,
    up: [0, 1, 0], wrap: B, stuff, grub: true });
  if (s.key) {
    const w = s.d * 0.14 * 0.97;
    k.block([-w, -h + 0.25, s.d * 0.49], [w, h - 0.4, s.d * 0.605], { stuff: 'steel', gloss: 0.2 }, { axis: 'y', bevel: 0.15 });
  }
  print();

  function print() {
    if (!k.near) return;
    const free = R - s.pcd / 2 - s.bolt / 2, rim = R - free / 2, size = min(2.2, free * 0.55), top = min(2.4, (B - s.d / 2) * 0.42);
    const say = `${s.holes} x M${s.bolt}   PCD ${s.pcd}`, held = s.slips ? `SLIPS AT ${s.slips} N·m` : `${s.d} mm${s.key ? '   KEYED' : ''}`;
    if (size > 0.5) {
      onFace(k, at, 1, () => k.arcText(say, ETCHED, { r: rim, size, angle: 90, fit: 150 }));
      onFace(k, at, 1, () => k.arcText(held, ETCHED, { r: rim, size, angle: -90, inside: true, fit: 150 }));
    }
    if (top > 0.6 && !s.key) onFace(k, h, 1, () => k.arcText(`${s.d} mm`, ETCHED, { r: (B + s.d / 2) / 2, size: top, angle: -90, inside: true }));
  }
}

/*
 * What makes a hub slip: a friction ring on the flange, a pressure plate, two disc springs back to back and the nut that squeezes them,
 * on a thread cut into the boss. The nut sets what it holds
 */
function clutch(k, s, stuff, at) {
  const B = s.boss / 2, thick = max(0.8, (s.w - s.flangeT) * 0.12), r = min(B + 3, (s.pcd - s.bolt) / 2 - 0.6), m = sides(k, r),
    top = at + 4.4 * thick,
    y = (f) => at + f * thick, pitch = min(1.5, max(0.5, s.d * 0.12));
  k.tube(r, B * 0.96, y(0), y(0.75), { stuff: 'phenolic', colour: '#8d4a2c', gloss: -0.3 }, { bevel: 0.05, n: m });
  k.tube(r, B * 0.96, y(0.78), y(1.25), { stuff: 'steel', gloss: 0.1 }, { bevel: 0.12, n: m });
  const spring = (a, b, t = 0.34) => k.lathe([[B + 0.15, y(a)], [r - 0.15, y(b)], [r - 0.15, y(b + t)], [B + 0.15, y(a + t)]],
    { stuff: 'spring-steel', gloss: 0.15 }, { closed: true, bevel: 0.06, n: m });
  spring(1.62, 1.27); spring(1.64, 2.0);
  // a ring nut with slots for a hook spanner
  const ro = r - 0.2, ri = B * 0.96, slots = 6, half = PI / slots, deep = (ro - ri) * 0.42, w = min(0.24, 1.5 / ro), outline = [];
  for (let i = 0; i < slots; i++) {
    const a = 2 * half * i, p = (q, t) => [q * cos(a + t), q * sin(a + t)]; outline.push(p(ro, -w), p(ro - deep, -w), p(ro - deep, w), p(ro, w));
    for (let j = 1; j < k.fine(8, 3); j++) outline.push(p(ro, w + ((2 * half - 2 * w) * j) / k.fine(8, 3)));
  }
  solid(k, [outline, circle(ri, m)], y(2.42), top, 'black-oxide', { bevel: min(0.4, thick * 0.3, ro * 0.028), corner: 0.1, crease: 28 });
  k.lathe([[B + 0.03, y(0.5)], [B + 0.03, min(top + thick * 0.9, s.w / 2 - 0.4)]], { ...named(stuff), pattern: 'thread', pitch },
    { bevel: 0, n: sides(k, B) });
}

// ---------------------------------------------------------------------------------------------------------------

/** A drum with two cheeks, 3 mm line laid on it turn by turn. s: { d: drum, od: cheeks, w, bore, rope } */
export function drum(k, s, entry) {
  const h = s.w / 2, f = max(1.5, s.w * 0.07), R = s.od / 2, core = s.d / 2, stuff = machined(s.look, s.colour), rope = s.rope / 2, n = sides(k, R);
  k.moves('spin', () => {
    const windows = s.od > s.d * 1.5 ? openings(4, R * 0.84, core + s.rope + 2, 5, k.fine(8, 3)) : [], eye = [core + s.rope * 0.75, 0];
    for (const way of [-1, 1]) {
      const [a, b] = way > 0 ? [h - f, h] : [-h, -h + f];
      solid(k, [circle(R, n), circle(s.bore / 2, sides(k, s.bore / 2)), ...windows, ...(way > 0 && k.near && !windows.length
        ? [circle(rope * 1.15, 14, ...eye)] : [])], a, b, stuff, { bevel: f * 0.3, corner: 1.2, crease: 40 });
      for (const [x, z] of spread(4, (core + s.bore / 2) / 2, PI / 4)) screw(k, max(2, s.bore * 0.3), { at: [x, way * h - way * 0.02, z],
        out: [0, way, 0], head: 'flat' });
      ringPrint(k, way * h, way, R - 2.4, 3.6, entry.spec?.ropeM ? `${s.rope} mm LINE   ${entry.spec.ropeM} m` : `${s.rope} mm LINE`, null,
        { most: 1.7 });
    }
    k.tube(core, s.bore / 2, -h + f, h - f, stuff, { bevel: 0, n: sides(k, core) });
    line();
  });

  function line() {                                          // one layer, and the beginning of the next
    const pitch = s.rope * 1.02, room = s.w - 2 * f - s.rope, turns = floor((room / pitch) * 4) / 4, from = -h + f + rope, r = core + rope,
      stuff_ = { stuff: 'cloth', colour: '#d7d2c4', pattern: 'braid', pitch: 0.7 }, look = { sides: k.fine(8, 4), per: k.fine(26, 12) };
    if (!k.near) { k.helix(r, rope, from, from + room, turns, stuff_, look); return; }
    k.helix(r, rope, from, from + room, turns, stuff_, { ...look, ends: 'round' });
    const more = min(3.4, turns * 0.4), r2 = r + s.rope * 0.87, end = h - f - rope;
    k.helix(r2, rope, end - 0.5 * pitch, end - 0.5 * pitch - more * pitch, more, stuff_, { ...look, start: 40, ends: 'round' });
  }
}

