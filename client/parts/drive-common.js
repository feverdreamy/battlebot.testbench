// What motors, gearmotors and servos have in common: output shafts, bullet contacts, solder tabs, bearings one can see, lasered figures.
import { circle, clamp, dShape, hex, mix } from './kit.js';
import { hole, lead, shrink } from './bits.js';

const { PI, abs, asin, cos, hypot, max, min, round, sin } = Math;

export const PHASES = ['#17181a', '#b3161b', '#d8b11f'];
export const GREY = ['ink', '#a9abb0'], WHITE = ['ink', '#e9e7df'], BLACK = ['ink', '#16171b'];
/** Thin brass sheet, rolled smooth: the grain of 'brass' is that of bar, and on a tab of 2 mm it looks like wood */
export const BRASS = ['gold', '#cfa75a'];

/** Figures for print: 0.0062 → '0.0062', 85.4 → '85', 7.4 → '7.4' */
export const say = (x, digits = 2) => String(x >= 100 ? round(x) : Number(Number(x).toPrecision(digits)));
/** '6374' for a part of the shop, null for one somebody wound at home and called what they liked */
export const sizeName = (entry) => /^(\d{3,6}) (?=\D)/.exec(entry.name ?? '')?.[1] ?? null;

/** Dyed aluminium out of the bag: the kit rubs every edge of it bright, and a bell or a rib is nothing but edges */
export const fresh = (k, stuff) => ({ ...k.pen(stuff), wears: false });

// ---------------------------------------------------------------------------------------------------------------
// Outlines

/*
 * Windows between spokes, with round corners. sweep: radians the spokes lean from the hub to the rim · grow: how much wider they are at the rim ·
 * corner: radius of the corners, mm. The first point of an arc keeps clear of the corner, or there would be no room for the radius
 */
export function windowsOf(count, ro, ri, spoke, { sweep = 0, grow = 1, corner = 0, near = true, phase = 0 } = {}) {
  // the spokes meet further out than that
  const half = PI / count; ri = max(ri, (spoke / 2 / sin(min(half, 1.5))) * 1.15); if (ri > ro * 0.88) return [];
  const narrow = max(0.2, 2 * PI * ri / count - spoke), small = min(corner, narrow * 0.42, (ro - ri) * 0.3),
    side = (r, way) => { const t = (r - ri) / (ro - ri || 1);
      return way * (half - asin(min(0.95, (spoke * mix(1, grow, t)) / 2 / r))) + sweep * t * (2 - t); };
  const parts = (long, clear, seg) => {                       // where along a line of this length the points go
    if (!near) return long > ro * 0.7 ? [1 / 3, 2 / 3] : [];
    const e = min(0.45, clear / long), n = max(1, Math.ceil((long * (1 - 2 * e)) / (count > 8 ? seg * 1.5 : seg)));
    return Array.from({ length: n + 1 }, (_, j) => mix(e, 1 - e, j / n));
  };
  return Array.from({ length: count }, (_, i) => {
    const mid = phase + (2 * PI * (i + 0.5)) / count, out = [],
      put = (r, a, c) => out.push(c ? [r * cos(mid + a), r * sin(mid + a), c] : [r * cos(mid + a), r * sin(mid + a)]);
    const arc = (r, a, b, c) => {
      put(r, a, c); for (const t of parts(r * abs(b - a), c * 1.5, Math.sqrt(r * 0.45))) put(r, mix(a, b, t)); put(r, b, c);
    };
    const flank = (from, to, way) => { if (sweep) for (const t of parts(abs(to - from), corner * 1.4, (ro - ri) / 4)) put(mix(from, to, t),
      side(mix(from, to, t), way)); };
    arc(ro, side(ro, -1), side(ro, 1), corner); flank(ro, ri, 1); arc(ri, side(ri, 1), side(ri, -1), small); flank(ri, ro, -1);
    return out;
  });
}

/** A hub with arms that reach out to R, cut from one plate. widths: at the hub, at the rim */
export function star(count, R, hub, [w0, w1], { sweep = 0, steps = 3, phase = 0, fillet = null, tip = null } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = phase + (2 * PI * i) / count, at = (r, side, t) => {
      const w = mix(w0, w1, t) / 2, b = a + side * asin(min(0.95, w / r)) + sweep * t * (2 - t); return [r * cos(b), r * sin(b)];
    };
    const foot = at(hub, -1, 0); out.push(fillet ? [...foot, fillet] : foot);
    if (sweep) for (let j = 1; j < steps; j++) out.push(at(mix(hub, R, j / steps), -1, j / steps));
    for (const side of steps > 1 ? [-1, 0, 1] : [-1, 1]) out.push(tip && side ? [...at(R, side, 1), tip] : at(R, side, 1));
    if (sweep) for (let j = steps - 1; j > 0; j--) out.push(at(mix(hub, R, j / steps), 1, j / steps));
    const last = at(hub, 1, 0); out.push(fillet ? [...last, fillet] : last);
    // the hub's own edge between two arms
    const from = Math.atan2(last[1], last[0]), next = phase + (2 * PI * (i + 1)) / count - asin(min(0.95, w0 / 2 / hub));
    let gap = next - from; while (gap < 0) gap += 2 * PI; while (gap > 2 * PI) gap -= 2 * PI;
    for (let j = 1; j < steps; j++) out.push([hub * cos(from + (gap * j) / steps), hub * sin(from + (gap * j) / steps)]);
  }
  return out;
}

/** A gear seen from the end: enough of an involute for the eye. n teeth between ro and ri */
export function teeth(n, ro, ri, fine = true) {
  const out = [], p = (2 * PI) / n;
  for (let i = 0; i < n; i++) for (const [r, t] of fine ? [[ri, -0.30], [mix(ri, ro, 0.55), -0.2], [ro, -0.1], [ro, 0.1],
    [mix(ri, ro, 0.55), 0.2],
    [ri, 0.30]] : [[ri, -0.28], [ro, -0.12], [ro, 0.12], [ri, 0.28]]) out.push([r * cos((i + t) * p), r * sin((i + t) * p)]);
  return out;
}

/** How many sides a big round gets here. Motors have many rounds, so a little fewer than the kit would give them */
export const sides = (k, r) => (k.near ? min(60, k.round(r)) : min(24, k.round(r)));

// ---------------------------------------------------------------------------------------------------------------
// Screws that only have to be seen from outside: a fifth of the triangles of bits.js

/** A screw sunk flush into a face */
export function flush(k, d, { at, out, stuff = 'black-oxide', slot = 'hex', turn = 20 }) {
  if (!k.near) { if (d > 3) k.on({ at, out }, () => k.ring(0, d * 0.9, stuff, { layer: 2, n: 8 })); return; }
  k.on({ at, out, turn }, () => {
    const r = d * 0.92, n = clamp(round(12 + d * 4), 18, 36), key = d * 0.58;
    k.ring(r, r * 1.08, stuff, { layer: 1, shade0: 0.15, shade1: 0.5, n });
    k.ring(r * 0.86, r, stuff, { layer: 2, lean0: 0.1, lean1: 0.9, shade1: 0.7, n, edge: 0.7 });
    k.ring(0, r * 0.86, stuff, { layer: 2, n });
    if (slot === 'cross') for (const t of [0, 90]) k.panel(0, 0, t ? d * 0.26 : d * 1.05, t ? d * 1.05 : d * 0.26, ['dark', '#0b0b0c'],
      { layer: 4 });
    else { k.flat(hex(key * 1.12), ['dark', '#2a2b2f'], { layer: 3 }); k.flat(hex(key), ['dark', '#060607'], { layer: 4 }); }
  });
}

/** A screw with a head that stands proud: button (hex) or pan (cross). Its foot at `at` */
export function head(k, d, { at, out, stuff = 'black-oxide', kind = 'button', turn = 20 }) {
  k.on({ at, out, turn }, () => k.stamp(`own head ${d} ${kind} ${JSON.stringify(stuff)}`, (own) => {
    const r = d * (kind === 'cap' ? 0.85 : 0.95), high = d * (kind === 'cap' ? 0.95 : 0.56), n = own.fine(clamp(round(12 + d * 3), 16, 30), 7);
    own.lathe(kind === 'cap' ? [[r, 0], [r, high * 0.9], [r * 0.9, high], [0, high]] : [[r, 0], [r, high * 0.25], [r * 0.82, high * 0.75],
      [r * 0.6, high], [0, high]], stuff,
      { bevel: own.near ? 0.06 : 0, crease: kind === 'cap' ? 32 : 50, n });
    if (!own.near) return;
    own.on({ at: [0, 0, high] }, () => {
      const key = d * (kind === 'cap' ? 0.84 : 0.66);
      if (kind === 'pan') for (const t of [0, 90]) own.panel(0, 0, t ? d * 0.24 : d * 1.0, t ? d * 1.0 : d * 0.24, ['dark', '#0b0b0c'],
        { layer: 2 });
      else { own.flat(hex(key * 1.12), ['dark', '#3a3b3f'], { layer: 1 }); own.flat(hex(key), ['dark', '#070708'], { layer: 2 });
        own.flat(hex(key * 0.6, key * 0.08, -key * 0.08), ['dark', '#17181b'], { layer: 3 }); }
    });
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Shafts

/*
 * The end that comes out: ground, chamfered, centre-drilled. A flat for a grub screw up to 12 mm, a keyway above that, as real ones have it.
 *   start: where it begins to be seen, inside the boss · front: the face it comes out of · out: how far
 */
export function outputShaft(k, { d, start, front, out, stuff = 'steel' }) {
  if (out < 0.3) { k.rod(d / 2, start, front + max(out, 0.05), stuff, { bevel: 0.15 }); return; }
  const r = d / 2, end = front + out, c = min(0.8, r * 0.2, out * 0.2), keyed = d > 12.5;
  if (!keyed) {
    const flat = front + min(out * 0.22, d * 0.9), n = k.fine(k.round(r), 8);
    k.prism(circle(r, n), start, flat, stuff, { bevel: 0, grain: 'along', caps: [false, true] });
    k.prism(dShape(r, 0.8, k.fine(k.round(r), 8)), flat - 0.02, end, stuff, { bevel: [0, c], caps: [false, true], grain: 'along' });
    // the step where the grinding stopped
    if (k.near) k.on({ at: [0, flat, r * 0.9], out: [0, -1, 0], up: [0, 0, 1] }, () => {
      const w = r * 0.6; k.prism([[-w, -r * 0.1], [-w * 0.6, r * 0.02], [0, r * 0.1], [w * 0.6, r * 0.02], [w, -r * 0.1]].reverse(), -0.06, 0.02,
        stuff,
        { bevel: 0 });
    });
  } else {
    const a = front + out * 0.12, b = end - out * 0.1, w = d * 0.29, deep = d * 0.13, n = k.fine(k.round(r), 14),
      gap = asin(w / 2 / r), slotted = [];
    for (let i = 0; i <= n; i++) { const t = PI / 2 + gap + ((2 * PI - 2 * gap) * i) / n; slotted.push([r * cos(t), r * sin(t)]); }
    slotted.push([w / 2, r - deep], [-w / 2, r - deep]);
    k.prism(circle(r, n), start, a, stuff, { bevel: 0, grain: 'along' });
    k.prism(slotted, a, b, stuff, { bevel: 0, crease: 40, caps: [false, false], grain: 'along' });
    k.prism(circle(r, n), b, end, stuff, { bevel: [0, c], grain: 'along' });
    if (k.near) for (const y of [a, b]) k.on({ at: [0, y, r - deep], out: [0, 0, 1], up: [0, 1, 0] },
      () => k.prism(circle(w / 2, 14), -0.05, Math.sqrt(r * r - (w * w) / 4) - r + deep - 0.04, 'steel', { bevel: 0, caps: [true, false] }));
  }
  if (!k.near) return;
  if (keyed) hole(k, d * 0.32, { at: [0, end, 0], out: [0, 1, 0], sink: d * 0.05, stuff, thread: true });
  else if (d >= 3) hole(k, d * 0.2, { at: [0, end, 0], out: [0, 1, 0], sink: d * 0.07, stuff });
}

/** A ball bearing in its seat, as one sees it from outside. R: of its outer ring, r: of the shaft. The face lies at y and looks along `way` */
export function race(k, { r, R, y, way = 1, seal = null, u = 0, v = 0 }) {
  k.on({ at: [u, y, v], out: [0, way, 0], up: [0, 0, 1] }, () => {
    const step = (R - r) * 0.24;
    if (!k.near) { k.tube(R, r, -1, 0, seal ? ['rubber', seal] : 'steel', { bevel: 0 }); return; }
    k.lathe([[R, -1.2], [R, 0], [R - step, 0], [R - step, -0.9]], 'steel', { bevel: 0.12, n: k.fine(40, 12) });
    k.lathe([[r + step, -0.9], [r + step, -0.05], [r * 0.96, -0.05]], 'steel', { bevel: 0.1, n: k.fine(32, 10) });
    k.lathe([[R - step + 0.02, -0.35], [(R + r) / 2, -0.2], [r + step - 0.02, -0.35]], seal ? ['rubber', seal] : 'spring-steel',
      { bevel: 0, crease: 60, n: k.fine(36, 12) });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Ends of wires

/** A gold bullet with its spring cage, along z, the tip at 0, the sleeve behind it. d: across the gold */
export function bullet(k, d, long) {
  k.stamp(`bullet ${d.toFixed(2)} ${long.toFixed(2)}`, (own) => {
    const r = d / 2;
    own.lathe(own.near ? [[r, -long], [r, -long * 0.7], [r * 0.8, -long * 0.66], [r * 0.86, -long * 0.56], [r, -long * 0.34],
      [r * 0.9, -long * 0.12], [r * 0.6, 0], [0, 0]]
      : [[r, -long], [r, -long * 0.3], [r * 0.6, 0], [0, 0]], 'gold', { bevel: 0, crease: 24, n: own.fine(14, 6) });
    if (own.near) for (let i = 0; i < 5; i++) {
      const a = (2 * PI * i) / 5 + 0.3, c = cos(a), s = sin(a);
      own.on({ at: [r * 0.97 * c, r * 0.97 * s, -long * 0.34], out: [c, s, 0], up: [0, 0, 1] },
        () => own.panel(0, 0, r * 0.16, long * 0.4, ['dark', '#1a1206'], { layer: 1, round: r * 0.07, lift: 0.04 }));
    }
  });
}

/*
 * Leads that end at entry.ports[…].padsAt. inside(i, tip, od) says where each comes from: points up to the edge of the can.
 *   bullets: gold contacts, as they come on motors for more than a few amps; otherwise stripped and tinned
 *   sleeve: colour of the shrink over the joint, or a list
 */
export function phaseLeads(k, pads, od, inside, { bullets = od >= 2.5, colours = PHASES, sleeve = '#141416', print = null, reach = null } = {}) {
  pads.forEach((tip, i) => {
    const colour = colours[i % colours.length], from = inside(i, tip, od), long = reach ?? 3.2;
    if (!bullets) { lead(k, [...from, [tip[0] + od * 2, tip[1], tip[2]], [tip[0] + od * 1.5, tip[1], tip[2]], tip], od, colour,
      { strip: od * 1.35 }); return; }
    const gold = od * 1.45, cover = od * long;
    k.pipe([...from, [tip[0] + cover, tip[1], tip[2]], [tip[0] + gold * 1.15, tip[1], tip[2]]], od / 2, ['silicone', colour],
      { ends: ['none', 'flat'], sides: k.fine(11, 5), step: k.fine(max(1.6, od * 0.7), max(6, od * 2)) });
    k.on({ at: tip, out: [-1, 0, 0], up: [0, 1, 0] }, () => bullet(k, od * 1.02, gold));
    shrink(k, [[tip[0] + cover, tip[1], tip[2]], [tip[0] + (cover + gold) * 0.5, tip[1], tip[2]], [tip[0] + gold * 0.95, tip[1], tip[2]]],
      od * 0.5,
      [sleeve].flat()[i % [sleeve].flat().length], { wall: od * 0.075, sides: k.fine(12, 6), stuff: 'shrink' });
    if (print && k.near && od >= 3.4) {
      const x = tip[0] + cover + od * 1.5; k.on({ at: [x, tip[1], tip[2] + od / 2], out: [0, 0, 1], up: [0, 1, 0] },
        () => k.text(print, ['ink', '#c9c7c0'], { size: od * 0.2, roll: od / 2, fit: od * 2.4 }));
    }
  });
}

/*
 * A solder tab of stamped brass with a hole, from inside the motor to `tip`, lying along x. w: its width (z), t: its thickness
 */
export function tab(k, { from, tip, w, t = w * 0.34, stuff = BRASS, eye = true }) {
  const long = from - tip[0], c = w * 0.24, half = w / 2;
  const line = [[tip[0], -half + c], [tip[0] + c, -half], [from, -half], [from, half], [tip[0] + c, half],
    [tip[0], half - c]].map(([x, z]) => [x, z + tip[2]]),
    r = min(w * 0.2, 1.6);
  k.prism(eye && long > w * 1.6 ? [line, circle(r, k.fine(14, 6), tip[0] + w * 0.62, tip[2])] : line, tip[1] - t / 2, tip[1] + t / 2, stuff,
    { bevel: min(0.12, t * 0.25), corner: 0.05 });
  // where the press left a rib in it, so that it does not bend
  if (k.near && long > w * 2.4) k.prism(circle(1, 12).map(([x, z]) => [tip[0] + w * 1.2 + (x + 1) * long * 0.18, tip[2] + z * w * 0.13]),
    tip[1] + t / 2 - 0.02,
    tip[1] + t / 2 + t * 0.35, stuff, { bevel: t * 0.2 });
}

// ---------------------------------------------------------------------------------------------------------------
// Print

/**
 * A frame on a can of radius R at height y, looking out at `angle` degrees (0 = +x, 90 = +z); its y runs along the shaft. upside: read from the
 * other end
 */
export function onCan(k, R, y, angle, draw, { along = false, down = false, u = 0, v = 0 } = {}) {
  const a = (angle * PI) / 180, c = cos(a), s = sin(a), way = down ? -1 : 1;
  k.on({ at: [u + R * c, y, v + R * s], out: [c, 0, s], up: along ? [-s * way, 0, c * way] : [0, way, 0] }, draw);
}

/** The same for print. From further off a can has few sides, so what lies on it is lifted a little or parts of it would sink in */
export const printOn = (k, R, y, angle, draw, option) => onCan(k, R, y, angle, () => k.move(0, 0, k.near ? 0 : R * 0.012, draw), option);

/** A label on a can, wrap or roll as with panel(): from further off in narrow strips, for the same reason */
export function sticker(k, x, y, w, h, stuff, { wrap = 0, roll = 0, layer = 1 } = {}) {
  const bent = wrap ? w / wrap : h / roll, n = k.near ? 1 : max(1, Math.ceil(bent / 0.26));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5; if (wrap) k.panel(x + t * w, y, w / n, h, stuff, { wrap, layer });
    else k.panel(x, y + t * h, w, h / n, stuff, { roll, layer });
  }
}

/** A set screw in the side of a boss of radius R */
export const sideGrub = (k, d, R, y, angle, stuff = 'aluminium') => {
  const a = (angle * PI) / 180;
  hole(k, d, { at: [R * cos(a), y, R * sin(a)], out: [cos(a), 0, sin(a)], up: [0, 1, 0], wrap: R, grub: true, stuff, sink: d * 0.07 });
};

/** The bright edge of holes that go into a face, seen from outside: [[x, z], …] at height y */
export function rims(k, holes, d, y, stuff, { way = 1, u = 0, v = 0 } = {}) {
  if (k.near) for (const [x, z] of holes) k.on({ at: [x + u, y, z + v], out: [0, way, 0] },
    () => k.ring(d / 2, d * 0.61, stuff, { layer: 2, lean0: -0.9, lean1: -0.4, n: 16, edge: 1 }));
}
/** '76 mm' or '6374': the size as people call it */
export const called = (entry, s) => sizeName(entry) ?? /^(\d+ mm)/.exec(entry.name ?? '')?.[1] ?? `${say(s.d)} x ${say(s.l)}`;

/** Two or three lines, one under the other, each [text, height, bold?], fitted into w. → height used */
export function block(k, lines, ink, { x = 0, y = 0, w, gap = 0.55, align = 'centre', wrap = 0, roll = 0, how = 'ink' }) {
  const high = lines.reduce((sum, [, size], i) => sum + size + (i ? lines[i - 1][1] * gap : 0), 0); let at = y + high / 2;
  lines.forEach(([text, size, bold], i) => {
    at -= size / 2; k.text(text, ink, { x, y: at, size, bold: !!bold, fit: w, align, wrap, roll, how }); at -= size / 2 + size * gap;
  });
  return high;
}

/** The figures along the shaft, read with the motor lying down: size and speed over a line, the rest small under it. Twice round the can */
export function lengthwise(k, R,
  { y, long, size, kv, more, iron, ink = GREY, angle = 118, big = min(R * 0.27, long * 0.15), sides: list = [0, 180] }) {
  const w = long * 0.8; for (const a of list) printOn(k, R, y, angle + a, () => {
    k.text(size, ink, { x: -w / 2, y: big * 0.4, size: big, bold: true, align: 'left', roll: R, fit: w * 0.56 });
    k.text(kv, ink, { x: w / 2, y: big * 0.18, size: big * 0.54, align: 'right', roll: R, fit: w * 0.34 });
    k.panel(0, -big * 0.45, w, max(0.12, big * 0.06), ink, { roll: R, layer: 2 });
    k.text(more, ink, { x: -w / 2, y: -big * 0.9, size: big * 0.32, align: 'left', roll: R, fit: w * 0.52 });
    k.text(iron, ink, { x: w / 2, y: -big * 0.9, size: big * 0.32, align: 'right', roll: R, fit: w * 0.42 });
  }, { along: true });
}
