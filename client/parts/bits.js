// Small standard things that sit on or in larger ones: screws, holes, leads, boots, windings, circuit parts. Each takes the kit first.
// What stands on a surface takes { at, out }: the place under it and the way it sticks out. Millimetres.
//
//   screw(k, 'M3', { at, out, head: 'cap' | 'button' | 'flat' | 'pan' | 'hex' | 'grub', stuff })     nut · washer · rivet · hole
//   lead(k, path, od, colour, { strip, boot, print })      silicone cable, tinned at its end        shrink · boot
//   coil(k, { … })                                          one tooth of a motor, wound
//   chip · smd · can · choke · header · pads · trace        on a board
import { add, circle, clamp, cross, hash, hex, rect, sub, unit } from './kit.js';

const { PI, cos, hypot, max, min, round, sin } = Math;

// d: { cap: [head, height, key], button: [head, height, key], flat: [head, key], pan: [head, height], hex: [across flats, height], nut: height, pitch }
const TABLE = {
  M1: { d: 1, cap: [2, 1, 0.9] }, 'M1.6': { d: 1.6, cap: [3, 1.6, 1.5] }, M2: { d: 2, cap: [3.8, 2, 1.5] },
    'M2.5': { d: 2.5, cap: [4.5, 2.5, 2] },
  M3: { d: 3, cap: [5.5, 3, 2.5] }, M4: { d: 4, cap: [7, 4, 3] }, M5: { d: 5, cap: [8.5, 5, 4] }, M6: { d: 6, cap: [10, 6, 5] },
    M8: { d: 8, cap: [13, 8, 6] },
  M10: { d: 10, cap: [16, 10, 8] }, M12: { d: 12, cap: [18, 12, 10] }, M16: { d: 16, cap: [24, 16, 14] },
};
const PITCH = { 1: 0.25, 1.6: 0.35, 2: 0.4, 2.5: 0.45, 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 16: 2, 20: 2.5 };
const HEX = { 2: 4, 2.5: 5, 3: 5.5, 4: 7, 5: 8, 6: 10, 8: 13, 10: 17, 12: 19, 16: 24, 20: 30 };
/** 'M3' or 3.2 → the nearest metric size: { d, pitch, cap: [head, height, key], hex: [across flats, height], nut } */
export function metric(size) {
  const d = typeof size === 'number' ? size : Number(/[\d.]+/.exec(size)[0]),
    best = Object.values(TABLE).reduce((a, b) => (Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a));
  return { ...best, pitch: PITCH[best.d] ?? best.d * 0.15, hex: [HEX[best.d] ?? best.d * 1.6, best.d * 0.7], nut: best.d * 0.82 };
}

const HEADS = {
  // socket cap screw: straight sides with a fine knurl, a hexagon to put the key in
  cap(k, m, stuff) {
    const [head, high, key] = m.cap, r = head / 2, deep = high * 0.5;
    k.prism([circle(r, k.fine(clamp(k.round(r), 16, 40), 8)), hex(key)], high - deep, high, stuff,
      { axis: 'z', bevel: r * 0.11, caps: [false, true], crease: 40 });
    k.lathe([[r, -0.05, 0], [r, high - deep]], k.near && head > 5 ? { ...named(stuff), pattern: 'knurl', pitch: 0.55 } : stuff,
      { axis: 'z', bevel: 0, n: k.fine(clamp(k.round(r), 16, 40), 8) });
    well(k, key, high - deep, stuff);
  },
  button(k, m, stuff) {
    const r = m.d * 0.95, high = m.d * 0.55, key = m.cap[2] * 0.8;
    k.lathe([[r, 0, 0], [r, high * 0.16, 0], [r * 0.9, high * 0.5, 0], [r * 0.74, high * 0.8, 0],
      [key * 0.62, high, 0]].map(([a, b]) => [a, b]), stuff, { axis: 'z', crease: 80, bevel: 0.05 });
    k.prism([circle(key * 0.63, 18), hex(key)], high * 0.3, high, stuff, { axis: 'z', bevel: Math.min(0.06, key * 0.015), caps: [false, true] });
    well(k, key, high * 0.32, stuff);
  },
  // countersunk: flush with the face it is in
  flat(k, m, stuff) {
    const r = m.d * 0.95, key = m.cap[2] * 0.8;
    k.prism([circle(r, k.round(r)), hex(key)], -m.d * 0.3, 0.06, stuff, { axis: 'z', bevel: 0.1, caps: [false, true], crease: 40 });
    well(k, key, -m.d * 0.28, stuff);
  },
  // cross-recessed pan head
  pan(k, m, stuff) {
    const r = m.d, high = m.d * 0.62;
    k.lathe([[r, 0, 0], [r, high * 0.3], [r * 0.9, high * 0.68], [r * 0.66, high * 0.93], [0, high]], stuff,
      { axis: 'z', crease: 70, bevel: 0.08 });
    for (const t of [0, 90]) k.on({ at: [0, 0, high], turn: t }, () => k.panel(0, 0, r * 1.05, r * 0.24, ['dark', '#0b0b0c'],
      { layer: 1, round: r * 0.1 }));
  },
  hex(k, m, stuff) {
    const [flats, high] = m.hex, r = flats / 2;
    k.prism(hex(flats), 0.3, high, stuff, { axis: 'z', bevel: flats * 0.035, corner: flats * 0.02 });
    k.rod(r * 0.96, 0, 0.35, stuff, { axis: 'z', bevel: 0.1 });
    if (k.near && flats > 6) k.on({ at: [0, 0, high] }, () => k.text('8.8', stuff, { size: flats * 0.17, how: 'raised', y: flats * 0.12 }));
  },
  // set screw, seen from its end, for a hole that is really there. For one that is not: hole(…, { grub: true })
  grub(k, m, stuff) {
    const r = m.d / 2, key = m.d * 0.5;
    k.prism([circle(r * 0.98, k.round(r)), hex(key)], -m.d * 0.5, -0.05, stuff, { axis: 'z', bevel: r * 0.14, caps: [false, true],
      crease: 40 });
    well(k, key, -m.d * 0.42, stuff);
  },
};
const named = (stuff) => (typeof stuff === 'string' ? { stuff } : Array.isArray(stuff) ? { stuff: stuff[0], colour: stuff[1] } : stuff);
const well = (k, key, z, stuff) => k.shade(0.4, () => k.prism(hex(key * 1.04), z - 0.3, z, stuff,
  { axis: 'z', bevel: 0, caps: [false, true] }));

export function screw(k, size, { at = [0, 0, 0], out = [0, 0, 1], head = 'cap', stuff = 'black-oxide', turn = null,
  washer: ring = false } = {}) {
  const m = metric(size), lift = ring ? m.d * 0.16 : 0;
  k.on({ at, out, turn: turn ?? hash(at[0] * 3.1 + at[1] * 7.7 + at[2] * 1.3) * 60 }, () => {
    if (ring) washer(k, m.d, { stuff: ring === true ? 'zinc' : ring });
    k.move(0, 0, lift, () => k.stamp(`screw ${m.d} ${head} ${JSON.stringify(stuff)}`, (own) => HEADS[head](own, m, stuff)));
  });
}

export function washer(k, d, { at = [0, 0, 0], out = [0, 0, 1], stuff = 'zinc', od = d * 2.05, t = d * 0.16 } = {}) {
  k.on({ at, out }, () => k.tube(od / 2, d * 0.53, 0, t, stuff, { bevel: t * 0.3 }));
}

/** A nut with its underside at `at`. stud: how far the thread sticks out of it · lock: with a nylon ring */
export function nut(k, size, { at = [0, 0, 0], out = [0, 0, 1], stuff = 'zinc', stud = null, lock = false, turn = 0 } = {}) {
  const m = metric(size), high = m.nut * (lock ? 1.15 : 1), flats = m.hex[0];
  k.on({ at, out, turn }, () => k.stamp(`nut ${m.d} ${lock} ${stud} ${JSON.stringify(stuff)}`, (own) => {
    own.prism([hex(flats), circle(m.d * 0.5, own.fine(16, 6))], 0, m.nut * 0.98, stuff, { bevel: flats * 0.045, corner: flats * 0.02 });
    if (lock) {
      own.tube(flats * 0.46, m.d * 0.56, m.nut * 0.9, high, stuff, { bevel: 0.2 });
      own.tube(m.d * 0.58, m.d * 0.46, m.nut * 0.9, high - 0.15, ['nylon', '#2b62b8'], { bevel: 0.1 });
    }
    const end = stud ?? m.d * 0.25;
    if (own.near && end > m.pitch * 2.5) own.thread(m.d, m.pitch, high * 0.8, high + end, stuff);
    else own.rod(m.d * 0.48, high * 0.7, high + end, { ...named(stuff), pattern: 'thread', pitch: m.pitch },
      { bevel: m.pitch * 0.6, n: own.fine(16, 6) });
  }));
}

export function rivet(k, d, { at = [0, 0, 0], out = [0, 0, 1], stuff = 'aluminium' } = {}) {
  k.on({ at, out }, () => k.stamp(`rivet ${d} ${JSON.stringify(stuff)}`, (own) => {
    own.lathe([[d, 0], [d * 0.92, d * 0.22], [d * 0.62, d * 0.42], [d * 0.3, d * 0.46], [d * 0.26, d * 0.2], [0, d * 0.2]], stuff,
      { axis: 'z', crease: 60, bevel: 0.05 });
  }));
}

/*
 * A drilled hole on a face that has none: a bright countersink, a wall that goes dark, a bottom. Real holes (prism with holes) are better where
 * one can look through or in from the side.
 *   wrap: radius of the shaft or tube it is drilled into, when that runs along the frame's y (give `up`) · thread · grub: a set screw sits in it
 */
export function hole(k, d, { at = [0, 0, 0], out = [0, 0, 1], up = null, sink = d * 0.09, stuff = 'aluminium', bottom = 'dark',
  thread = false, grub = false, wrap = 0, turn = 14 } = {}) {
  const r = d / 2; k.on({ at, out, up, turn: wrap ? 0 : turn }, () => {
    k.ring(r, r + sink, stuff, { lean0: -0.9, lean1: -0.35, wrap, edge: 1 });
    k.ring(r * 0.86, r, thread || grub ? stuff : bottom, { layer: 1, lean0: -1.6, lean1: -1.2, shade0: 0.12, shade1: 0.45, wrap });
    if (!grub) { k.ring(0, r * 0.86, bottom, { layer: 1, shade0: 0.5, shade1: 0.12, wrap }); return; }
    const key = d * 0.5, face = 'black-oxide';
    k.ring(r * 0.62, r * 0.86, face, { layer: 2, lean0: 0.1, lean1: 0.75, shade1: 0.55, wrap });
    k.ring(0, r * 0.62, face, { layer: 2, shade0: 0.9, shade1: 1, wrap });
    k.on({ turn }, () => {
      k.flat(hex(key * 1.1), ['dark', '#26272b'], { layer: 3 });
      k.flat(hex(key), ['dark', '#060607'], { layer: 4 });
      k.flat(hex(key * 0.62, key * 0.07, -key * 0.07), ['dark', '#17181b'], { layer: 5 });
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Cable

/*
 * One silicone wire along a path; its last point is where the joint will be. od: outside diameter.
 *   strip: mm of bare, tinned strands at the end · from: where the insulation begins to show · print: what is printed on it, small
 */
export function lead(k, path, od, colour, { strip = od * 1.5, start = 'none', print = null, smooth = true } = {}) {
  const tip = path.at(-1), before = path.at(-2), way = unit(sub(tip, before)), bare = min(strip, hypot(...sub(tip, before)) * 0.8),
    end = add(tip, way, -bare), jacket = [...path.slice(0, -1), end];
  k.pipe(jacket, od / 2, ['silicone', colour], { smooth, ends: [start, 'flat'] });
  if (bare > 0.1) {
    const r = od * 0.31;
    k.pipe([add(end, way, -0.4), tip], r, { stuff: 'solder', pattern: 'strands', param: 1 },
      { smooth: false, ends: ['none', 'flat'], strands: max(11, round((2 * PI * r) / 0.24)) });
  }
  if (print && k.near && od >= 2.4) {
    const at = add(before, sub(end, before), 0.5), up = Math.abs(way[2]) > 0.8 ? [0, 1, 0] : [0, 0, 1],
      out = unit(cross(way, cross(up, way)));
    k.on({ at: add(at, out, od / 2), out, up: cross(out, way) },
      () => k.text(print, ['ink', '#d9d7cf'], { size: od * 0.24, roll: od / 2, fit: hypot(...sub(end, before)) * 0.8 }));
  }
}

/** Heat-shrink along a path over something of radius r(t) or r: soft lumps, thin edges */
export function shrink(k, path, r, colour = '#121214', { wall = 0.35, stuff = 'shrink', sides } = {}) {
  const at = typeof r === 'function' ? r : () => r, most = Math.max(...[0, 0.25, 0.5, 0.75, 1].map(at)) + wall;
  k.pipe(path, most, [stuff, colour], { sides, step: k.fine(1.1, 5), size: (t) => (at(t) + wall * min(1, 0.35 + 6 * min(t, 1 - t))) / most,
    ends: 'flat' });
}

/** A moulded strain relief: rings that let it bend. Along the local z from 0 to `long`; r0 at the foot, r1 at the wire */
export function boot(k, r0, r1, long, stuff = ['rubber', '#141416'], { ribs = 5 } = {}) {
  const line = [[r1 * 0.98, 0], [r0, 0], [r0, long * 0.14]];
  for (let i = 0; i < ribs; i++) {
    const t0 = 0.2 + (0.72 * i) / ribs, t1 = 0.2 + (0.72 * (i + 0.55)) / ribs, r = (t) => r0 + (r1 * 1.12 - r0) * t;
    line.push([r(t0) * 0.82, long * t0], [r(t0), long * (t0 + 0.03)], [r(t1), long * t1], [r(t1) * 0.84, long * (t1 + 0.03)]);
  }
  line.push([r1 * 1.1, long * 0.95], [r1 * 1.1, long], [r1 * 0.98, long]); k.lathe(line, stuff, { axis: 'z', bevel: 0.12 });
}

// ---------------------------------------------------------------------------------------------------------------
// Windings

/*
 * One coil round a tooth, in the frame: x across the tooth, y along the shaft, z outward along the tooth.
 *   wide, high: of the tooth and the stack inside the coil · from, to: along the tooth · thick: of the winding on every side
 *   wire: diameter of one strand with its enamel · colour of the enamel · rounds: how finely it bends round the ends (fewer where there are many)
 */
export function coil(k, { wide, high, from, to, thick, wire = 0.4, colour = null, bulge = 0.35, rounds = 5 }) {
  const w = wide / 2 + thick / 2, h = high / 2, long = to - from, n = k.fine(rounds, 2), path = [], lift = thick * 0.42 + 0.3;
  for (const side of [1, -1]) {
    if (k.near) path.push([side * w, -side * h * 0.92, 0]);
    for (let i = 0; i <= n; i++) { const a = (PI * i) / n; path.push([side * w * cos(a), side * (h + (w * 0.62 + lift) * sin(a)), 0]); }
  }
  const b = thick * bulge, half = long / 2, t = thick / 2, face = !k.near ? [[t, half], [t, -half], [-t - b, -half * 0.8],
    [-t - b, half * 0.8]] : [[t, half], [t, -half], [-t * 0.5, -half * 1.0], [-t - b * 0.7, -half * 0.55], [-t - b * 0.7, half * 0.55],
    [-t * 0.5, half]];
  const around = 2 * (long + thick), pen = { stuff: 'enamel', colour, pattern: 'strands', param: 0.6 };
  k.move(0, 0, (from + to) / 2,
    () => k.sweep(path, face, pen, { closed: true, smooth: false, up: [0, 0, 1], strands: max(8, round(around / wire)), crease: 75 }));
}

// ---------------------------------------------------------------------------------------------------------------
// On a circuit board. The frame: x, y on the board, z up from it

/** A chip lying at x, y. pins: how many on each long side ('qfn' for one without legs) · mark: what is written on it */
export function chip(k, x, y, w, h, { t = 1.2, pins = 4, pitch = null, mark = null, turn = 0, stuff = 'chip', dot = true } = {}) {
  k.on({ at: [x, y, 0], turn }, () => {
    if (pins !== 'qfn' && pins) {
      const p = pitch ?? min(1.27, (w - 0.6) / pins), leg = min(1.1, p * 1.2), wide = p * 0.36;
      for (const side of [-1, 1]) for (let i = 0; i < pins; i++) {
        const px = (i - (pins - 1) / 2) * p;
        if (!k.near) continue;
        k.block([px - wide / 2, side > 0 ? h / 2 - 0.1 : -h / 2 - leg * 0.45, t * 0.42],
          [px + wide / 2, side > 0 ? h / 2 + leg * 0.45 : -h / 2 + 0.1, t * 0.54], 'solder', { bevel: 0.03 });
        k.block([px - wide / 2, side > 0 ? h / 2 + leg * 0.38 : -h / 2 - leg * 0.5, 0],
          [px + wide / 2, side > 0 ? h / 2 + leg * 0.5 : -h / 2 - leg * 0.38, t * 0.54], 'solder', { bevel: 0.03 });
        k.block([px - wide / 2, side > 0 ? h / 2 + leg * 0.42 : -h / 2 - leg, 0],
          [px + wide / 2, side > 0 ? h / 2 + leg : -h / 2 - leg * 0.42, 0.14], 'solder', { bevel: 0.03 });
      }
    }
    k.block([-w / 2, -h / 2, pins === 'qfn' ? 0 : 0.12], [w / 2, h / 2, t], stuff, { bevel: min(0.12, t * 0.14) });
    if (k.near) k.move(0, 0, t, () => {
      if (dot) k.sign('dot', ['ink', '#26272a'], { x: -w / 2 + min(w, h) * 0.16, y: -h / 2 + min(w, h) * 0.16, size: min(0.8, h * 0.16),
        how: 'engraved' });
      if (mark) [mark].flat().forEach((line, i, all) => k.text(line, ['ink', '#8e8f92'],
        { y: ((all.length - 1) / 2 - i) * h * 0.24, size: min(h * 0.17, 1.4), fit: w * 0.8 }));
    });
  });
}

/** Two-ended parts: kind 'resistor' (with a value on it), 'capacitor', 'diode', 'led'. long is from end to end */
export function smd(k, x, y, long, kind = 'capacitor', { turn = 0, mark = null, colour = null } = {}) {
  const wide = long * (kind === 'diode' ? 0.6 : 0.52), t = long * (kind === 'resistor' ? 0.22 : kind === 'capacitor' ? 0.42 : 0.34),
    cap = long * 0.2;
  k.on({ at: [x, y, 0], turn }, () => k.stamp(`smd ${long} ${kind} ${mark} ${colour}`, (own) => {
    const body = { resistor: 'chip', capacitor: ['ceramic', colour ?? '#a48458'], diode: 'chip', led: ['nylon', '#f3efe0'] }[kind];
    if (own.near) own.panel(0, 0, long * 1.35, wide * 1.12, 'solder', { layer: 1, round: 0.1 });
    own.block([-long / 2 + cap * 0.9, -wide / 2, 0.03], [long / 2 - cap * 0.9, wide / 2, t], body, { bevel: 0.05 });
    for (const side of [-1, 1]) own.block([side < 0 ? -long / 2 : long / 2 - cap, -wide / 2 - 0.01, 0],
      [side < 0 ? -long / 2 + cap : long / 2, wide / 2 + 0.01, t + 0.02], 'solder', { bevel: min(0.09, t * 0.2) });
    if (mark && own.near) own.move(0, 0, t, () => own.text(mark, 'ink', { size: wide * 0.42, fit: long * 0.56 }));
    if (kind === 'led') own.block([-long * 0.24, -wide * 0.34, t], [long * 0.24, wide * 0.34, t * 1.06], ['lit', colour ?? '#38d26a'],
      { bevel: 0.03 });
    if (kind === 'diode' && own.near) own.move(0, 0, t, () => own.panel(-long * 0.18, 0, long * 0.07, wide, 'ink', { layer: 1 }));
  }));
}

/** An electrolytic capacitor standing on its foot at x, y, or lying along `out` */
export function can(k, d, high, { at = [0, 0, 0], out = [0, 0, 1], sleeve = '#1d2a55', mark = null, turn = 0 } = {}) {
  const r = d / 2; k.on({ at, out, turn }, () => {
    k.lathe([[r * 0.86, 0], [r, high * 0.02], [r, high * 0.07], [r * 0.93, high * 0.1], [r * 0.93, high * 0.115], [r, high * 0.145],
      [r, high * 0.97], [r * 0.95, high * 0.99], [r * 0.82, high]], ['film', sleeve], { crease: 24, bevel: r * 0.07 });
    k.rod(r * 0.84, 0, high * 0.996, ['aluminium', null], { bevel: 0.1, ends: [false, true] });
    if (!k.near) return;
    k.on({ at: [0, 0, high * 0.996] }, () => {
      for (const t of [0, 60, 120]) k.on({ turn: t }, () => k.panel(0, 0, r * 1.2, r * 0.035, ['dark', '#55565a'], { layer: 1 }));
    });
    // the pale stripe with minus signs down one side, and what it holds down the other
    k.on({ at: [0, -r, high * 0.55], out: [0, -1, 0], up: [0, 0, 1] }, () => {
      k.panel(0, 0, r * 0.62, high * 0.74, ['ink', '#c9ccd4'], { wrap: r, layer: 1 });
      for (const y of [-0.24, 0, 0.24]) k.panel(0, y * high, r * 0.3, r * 0.09, ['ink', sleeve], { wrap: r, layer: 2 });
    });
    if (mark) k.on({ at: [0, r, high * 0.55], out: [0, 1, 0], up: [1, 0, 0] },
      () => [mark].flat().forEach((line, i, all) => k.text(line, ['ink', '#e8e9ee'],
      { y: ((all.length - 1) / 2 - i) * r * 0.5, size: min(r * 0.32, high * 0.11), roll: r, bold: !i, fit: high * 0.66 })));
  });
}

/** A power inductor: a square ferrite block with a round top, or open with its winding to be seen */
export function choke(k, x, y, w, high, { mark = null, turn = 0 } = {}) {
  k.on({ at: [x, y, 0], turn }, () => {
    k.block([-w / 2, -w / 2, 0.1], [w / 2, w / 2, high], ['ceramic', '#3a3b3e'], { corner: w * 0.16, bevel: 0.25 });
    for (const side of [-1, 1]) k.block([side < 0 ? -w * 0.56 : w * 0.34, -w * 0.3, 0], [side < 0 ? -w * 0.34 : w * 0.56, w * 0.3, 0.35],
      'solder', { bevel: 0.08 });
    if (mark && k.near) k.move(0, 0, high, () => k.text(mark, ['ink', '#b6b7ba'], { size: w * 0.2, bold: true, fit: w * 0.7 }));
  });
}

/** A row of n pins in a black strip along x, standing on z. rows: 1, 2 or 3 deep (servo headers) · gold ends stick up */
export function header(k, x, y, n, { rows = 1, pitch = 2.54, pin = 0.64, high = 8.5, base = 2.5, stuff = ['nylon-glass', '#141416'],
  lying = false } = {}) {
  k.on(lying ? { at: [x, y, pitch / 2], out: [0, -1, 0], up: [0, 0, 1] } : { at: [x, y, 0] }, () => {
    k.block([(-n * pitch) / 2, (-rows * pitch) / 2, 0], [(n * pitch) / 2, (rows * pitch) / 2, base], stuff, { bevel: 0.3 });
    if (k.near) for (let i = 1; i < n; i++) k.block([(i - n / 2) * pitch - 0.12, (-rows * pitch) / 2 - 0.02, 0],
      [(i - n / 2) * pitch + 0.12, (rows * pitch) / 2 + 0.02, base + 0.02], ['dark', '#0a0a0b'], { bevel: 0 });
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) k.move((i - (n - 1) / 2) * pitch, (j - (rows - 1) / 2) * pitch, 0,
      () => k.stamp(`pin ${pin} ${high}`, (own) => own.prism(rect(pin, pin), 0, high, 'gold', { bevel: pin * 0.3, corner: 0.05 })));
  });
}

/** Bare, tinned pads at [[x, y], …], w × h mm. hole: diameter of a plated hole through each */
export function pads(k, list, w, h = w, { stuff = 'solder', hole: d = 0, layer = 2, round: r = null } = {}) {
  for (const [x, y] of list) {
    if (d) {
      k.flat([w === h ? circle(w / 2, k.round(w / 2), x, y) : rect(w, h, x, y)], stuff, { layer });
      hole(k, d, { at: [x, y, 0.01], sink: d * 0.08, stuff });
    } else k.panel(x, y, w, h, stuff, { layer, round: r ?? min(w, h) * 0.18 });
  }
}

/** Copper under the solder mask, a little lighter than the board: points [x, y] */
export function trace(k, points, width, mask = '#125a37') { if (k.near) k.line(points, width, ['mask', mask], { layer: 1 }); }
/** The dots where a trace goes through to the other side */
export function vias(k, list, d = 0.7, mask = '#1a6b43') {
  if (k.near) for (const [x, y] of list) {
    k.sign('dot', ['mask', mask], { x, y, size: d, layer: 2 }); k.sign('dot', ['dark', '#0a1a11'], { x, y, size: d * 0.45, layer: 3 });
  }
}

/** A blob of solder over a wire or a pin */
export function joint(k, r, { at = [0, 0, 0], out = [0, 0, 1], high = r * 1.3 } = {}) {
  k.on({ at, out }, () => k.lathe([[r, 0], [r * 0.94, high * 0.14], [r * 0.62, high * 0.5], [r * 0.4, high * 0.86], [r * 0.28, high],
    [0, high * 1.02]], 'solder', { axis: 'z', crease: 80, bevel: 0 }));
}

