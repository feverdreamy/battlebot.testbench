// Display models of what fits nowhere else: release latches, cup magnets, balancing slugs and spikes, chain, eyes, flags.
// Frames and numbers as in core/catalog/forms/hardware.js.
import { circle, dShape, hash, hex, rect } from './kit.js';
import { hole, lead } from './bits.js';
import { stuffForLook } from './stuff.js';

const { PI, abs, cos, max, min, round, sin, sqrt } = Math;
const INK = ['ink', '#17181b'];

// ---------------------------------------------------------------------------------------------------------------

/*
 * A catch that holds a pin with a claw until a solenoid pulls the sear from under its tail. The pin comes from +X and lies at the origin.
 * s: { l, w, h, pin }
 */
export function latch(k, s, entry) {
  const r = s.pin / 2, z0 = -s.h * 0.45, z1 = s.h * 0.4, x1 = r * 3, big = s.pin >= 8, Y = s.w / 2, t = s.w * 0.16, spec = entry.spec ?? {},
    plate = big ? 'black-oxide' : 'zinc', pivot = [-s.l * 0.36, r * 1.15], pole = -s.l * 0.52, n = k.fine(10, 5);
  for (const side of [-1, 1]) sidePlate(side);
  k.block([-s.l, -Y + t * 0.4, z0], [r * 1.4, Y - t * 0.4, z0 + s.h * 0.1], plate, { bevel: 0.25 });
  claw();
  axles();
  solenoid();
  wires();

  function sidePlate(side) {
    const c = r * 0.55, [a, b] = side > 0 ? [Y - t, Y] : [-Y, -Y + t], seat = -r * 1.02, back = -r * 1.15,
      outline = [[-s.l, z0, c], [x1, z0, c], [x1, seat, c * 0.7], [back, seat, r * 0.98], [back, r * 1.1, c * 0.6], [-r * 1.7, z1, c],
        [-s.l, z1, c]], m = max(1.6, s.h * 0.07);
    const holes = [circle(m, k.fine(20, 8), -s.l * 0.9 + m * 0.6, z1 - m * 1.9), circle(m, k.fine(20, 8), -s.l * 0.14 - r, z0 + s.h * 0.24)];
    // a window: one wants to see whether the plunger moves
    if (k.near) holes.push([[-s.l * 0.80, -s.h * 0.05, m], [-s.l * 0.52, -s.h * 0.05, m], [-s.l * 0.52, s.h * 0.17, m],
      [-s.l * 0.80, s.h * 0.17, m]]);
    else holes.push(rect(s.l * 0.28, s.h * 0.23, -s.l * 0.66, s.h * 0.055));
    if (big) holes.push(circle(m, k.fine(20, 8), -s.l * 0.9 + m * 0.6, z0 + s.h * 0.24));
    // across Y the kit's outline runs x, z
    k.prism([outline, ...holes], a, b, plate, { bevel: big ? 0.6 : 0.3, crease: 35 });
    k.on({ at: [-s.l * 0.60, side * Y, z0 + s.h * 0.185], out: [0, side, 0], up: [0, 0, 1] }, () => {
      const w = s.l * 0.44, size = s.h * 0.12, stuff = big ? ['ink', '#c9cac8'] : INK;
      k.text(`${spec.holdN} N`, stuff, { y: size * 0.75, size, bold: true, fit: w });
      if (k.near) k.text(`pin ${s.pin} mm   ${spec.volts} V`, stuff, { y: -size * 0.75, size: size * 0.62, fit: w });
    });
  }

  /** The claw goes over the pin and down in front of it; its tail lies on the sear */
  function claw() {
    const [px, pz] = pivot, half = s.w * 0.24, steel = { stuff: 'steel-turned', gloss: -0.1 }, f = r * 0.9;
    const line = [[px - r * 1.7, pz + r * 0.2, f], [px - r * 0.6, pz + r * 1.45, f], [-r * 0.9, r * 2.6, r * 2], [r * 1.35, r * 2.5, r * 1.6],
      [r * 2.25, r * 0.7, r * 1.2], [r * 2.05, -r * 0.75, r * 0.4],
      [r * 1.12, -r * 0.62, r * 0.35], [r * 1.02, r * 0.5, r * 0.5], [r * 0.55, r * 1.04, r * 0.7], [-r * 0.75, r * 1.04, r * 0.6],
        [-r * 1.5, r * 0.25, r * 0.6], [px + r * 0.9, pz - r * 1.5, f], [px - r * 1.1, pz - r * 1.5, f]];
    k.prism([line, circle(r * 0.62, k.fine(20, 8), px, pz)], -half, half, steel, { bevel: r * 0.14, crease: 35 });
  }

  function axles() {
    const [px, pz] = pivot, half = s.w * 0.24, head = r * 0.95;
    k.rod(r * 0.58, -s.w * 0.52, s.w * 0.52, 'steel', { u: px, v: pz, bevel: 0.2 });
    for (const side of [-1, 1]) k.on({ at: [px, side * Y, pz], out: [0, side, 0] }, () => {
      if (big) { k.rod(r * 1.05, 0, s.w * 0.02, 'zinc', { bevel: 0.1 }); k.prism(hex(r * 1.7), s.w * 0.015, s.w * 0.06, 'zinc', { bevel: 0.3 }); }
      else k.lathe([[head, 0], [head * 0.9, s.w * 0.03], [head * 0.5, s.w * 0.055], [0, s.w * 0.06]], 'zinc', { crease: 60, bevel: 0.1 });
    });
    // springs on both sides of the claw throw it open
    if (k.near) for (const side of [-1, 1]) {
      const wire = max(0.35, r * 0.13), a = side * (half + wire * 1.3), b = side * (Y - t - wire * 1.3),
        turns = max(2, Math.floor(abs(b - a) / (wire * 2.1)));
      k.move(px, 0, pz, () => k.helix(r * 0.85, wire, a, b, turns, 'spring-steel', { sides: 6, per: 18 }));
      k.pipe([[px + r * 0.85, a, pz], [px + r * 1.1, a, pz + r * 1.2], [px + r * 2.6, a, pz + r * 0.9]], wire, 'spring-steel', { sides: 6 });
    }
    // two spacers hold the plates apart at the back
    for (const [x, z] of [[-s.l * 0.06 - s.l * 0.86, z0 + s.h * 0.08]]) k.rod(r * 0.4, -Y + t, Y - t, 'steel', { u: x, v: z, bevel: 0.1 });
  }

  /** Coil on a bobbin in a bent frame. Its plunger draws the sear back */
  function solenoid() {
    const a = -s.l + 1, b = pole, mid = (z0 + s.h * 0.08 + s.h * 0.34) / 2, half = min(s.w * 0.32, s.h * 0.22), R = min(half, s.h * 0.2),
      th = max(0.7, s.w * 0.05), frame = big ? 'zinc-yellow' : 'zinc';
    for (const [p, q] of [[a, a + th], [b - th, b]]) k.block([p, -half, mid - R * 1.08], [q, half, mid + R * 1.08], frame,
      { axis: 'x', bevel: 0.2, corner: 0.5 });
    k.block([a, -half, mid - R * 1.08 - th], [b, half, mid - R * 1.08], frame, { bevel: 0.2 });
    for (const [p, q] of [[a + th, a + th + 0.8], [b - th - 0.8, b - th]]) k.rod(R, p, q, ['nylon', '#e4dfd0'], { axis: 'x', v: mid, bevel: 0.2 });
    const c0 = a + th + 0.8, c1 = b - th - 0.8;
    k.lathe([[R * 0.6, c0], [R * 0.92, c0], [R * 0.92, c1], [R * 0.6, c1]],
      { stuff: 'enamel', colour: '#9c3f14', pattern: 'strands', pitch: 0.4, param: 0.8 }, { axis: 'x', v: mid, bevel: 0.2 });
    k.lathe([[R * 0.92, c0 + (c1 - c0) * 0.22], [R * 0.95, c0 + (c1 - c0) * 0.22], [R * 0.95, c0 + (c1 - c0) * 0.8],
      [R * 0.92, c0 + (c1 - c0) * 0.8]], ['tape', '#c98a1a'], { axis: 'x', v: mid, bevel: 0.02 });
    k.on({ at: [(c0 + c1) / 2, 0, mid + R * 0.95], up: [0, 1, 0] },
      () => k.text(`${spec.volts} V`, INK, { size: R * 0.5, bold: true, roll: R * 0.95, fit: (c1 - c0) * 0.5 }));
    const [px, pz] = pivot, reach = px - r * 0.5, d = R * 0.36;
    k.rod(d, b - 1, reach - r * 0.3, 'steel-turned', { axis: 'x', v: mid, bevel: 0.2 });
    if (k.near) k.helix(d * 1.35, max(0.25, d * 0.16), b + 0.2, reach - r * 0.9, 5, 'spring-steel', { sides: 6, per: 18, axis: 'x', closedEnds: 0 });
    // the sear, a hard steel block that the tail of the claw stands on
    k.block([reach - r * 0.9, -s.w * 0.2, mid - d * 1.5], [reach + r * 0.7, s.w * 0.2, pz - r * 1.5 > mid ? pz - r * 1.42 : mid + d], 'steel',
      { bevel: 0.25 });
  }

  function wires() {
    entry.ports.signal.padsAt.forEach((tip, i) => {
      const [x, y, z] = tip; lead(k, [[-s.l + 1.6, y, z], [-s.l - 1, y, z], [x + 2.6, y, z], tip], 1.5, ['#17181a', '#b3161b', '#d8d5ca'][i],
        { strip: 1.8, smooth: false });
    });
    const z = entry.ports.signal.at[2]; k.block([-s.l - 0.5, -3.2, z - 1.5], [-s.l + 1.8, 3.2, z + 1.5], ['rubber', '#141416'],
      { axis: 'x', bevel: 0.3, corner: 1.1 });
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** A neodymium ring glued into a steel cup, countersunk for a screw. It holds with its face to −Z. s: { d, h, hole } */
export function cupmagnet(k, s, entry) {
  const R = s.d / 2, z = s.h / 2, b = s.hole / 2, small = s.d < 26, cup = small ? 'nickel' : 'zinc', wall = R * 0.155, inn = R - wall,
    floor = z * 0.28, sink = min(b * 0.95, s.h * 0.3), gap = R * 0.05,
    spec = entry.spec ?? {}, m = inn - gap;
  k.lathe([[b, z - 0.05], [R * 0.66, z - 0.05], [R, z, min(1.4, s.h * 0.17)], [R, -z, 0.35], [inn, -z, 0.25], [inn, floor], [b, floor]], cup,
    { axis: 'z', closed: true, bevel: 0.25 });
  // the glue lies a little deeper than steel and magnet
  k.lathe([[m - 0.1, -z + 0.35], [inn + 0.1, -z + 0.35], [inn + 0.1, floor], [m - 0.1, floor]], ['epoxy', '#1a1b1e'],
    { axis: 'z', closed: true, bevel: 0 });
  k.lathe([[b, -z + sink + 0.08], [b + sink, -z + 0.08], [m, -z + 0.08, 0.35], [m, floor + 0.1], [b, floor + 0.1]], 'neodymium',
    { axis: 'z', closed: true, bevel: 0.2 });
  if (!k.near) return;
  k.on({ at: [0, 0, z - 0.05] }, () => {
    k.ring(b, b + 0.35, cup, { lean0: -0.9, lean1: -0.3, edge: 1 });
    const size = max(1.1, R * 0.14), at = (R * 0.66 + b) / 2 + R * 0.08; k.arcText(`${s.d} mm`, cup, { r: at, size, how: 'engraved', bold: true });
    k.arcText(`${spec.pullN} N`, cup, { r: at, size, angle: -90, inside: true, how: 'engraved', bold: true });
  });
}

// ---------------------------------------------------------------------------------------------------------------

/** Turned tungsten to balance with, or with `cone` a ground spike. s: { d, h, hole, cone, look } */
export function slug(k, s, entry) { if (s.cone) spike(k, s, entry); else weight(k, s, entry); }

function weight(k, s, entry) {
  const R = s.d / 2, h = s.h / 2, b = s.hole / 2, stuff = s.colour ? ['paint', s.colour] : stuffForLook(s.look ?? 'tungsten'), c = min(1, R * 0.12),
    g = min(0.5, R * 0.05), long = s.h / s.d > 0.9 && R > 8,
    sink = min(b * 0.5, h * 0.2), n = k.round(R);
  // faces are turned, so the light stands on them in a fan
  const wall = long && k.near ? [[-h + s.h * 0.2, 1], [h - s.h * 0.2, 1]] : [], line = [[b + sink, -h], [R, -h, c]];
  for (const [y] of wall) line.push([R, y - g, 0.12], [R - g, y, 0.12], [R, y + g, 0.12]);
  line.push([R, h, c], [b + sink, h], [b, h - sink], [b, -h + sink]);
  k.lathe(line, stuff, { closed: true, bevel: 0.15, n });
  const grams = round(entry.mass * 1000);
  for (const side of k.near ? [1, -1] : [1]) k.on({ at: [0, side * h, 0], out: [0, side, 0] }, () => {
    const pen = { ...(typeof stuff === 'string' ? { stuff } : { stuff: stuff[0], colour: stuff[1] }), pattern: 'turned' };
    if (k.near) k.prism([circle(R - c * 1.05, n), circle(b + sink + 0.05, n)], -0.2, 0.012, pen, { bevel: 0, caps: [false, true] });
    const at = (R - c + b + sink) / 2, size = min(2.6, (R - c - b - sink) * 0.52);
    k.arcText(`${grams} g`, stuff, { r: at, size, how: 'engraved', bold: true });
    if (k.near && size > 0.9) k.arcText('W', stuff, { r: at, size, angle: -90, inside: true, how: 'engraved', bold: true });
  });
}

/** Hardened steel: black where the fire left it, bright where the wheel has been. A blind thread in its foot */
function spike(k, s, entry) {
  const R = s.d / 2, h = s.h / 2, base = -h + s.h * 0.25, tip = R * 0.08, small = s.d < 12, big = s.d > 24,
    stuff = s.colour ? ['paint', s.colour] : 'black-oxide', bright = 'steel-turned',
    thread = Number(/\d+/.exec(entry.spec?.thread ?? '')?.[0] ?? s.d / 2), b = min(thread / 2, R * 0.6), n = k.round(R);
  const foot = small ? bright : stuff, collar = s.h * 0.055, neck = R * 0.965;
  if (small) k.lathe([[0, -h], [R, -h, 0.5], [R, base - 0.4, 0.3], [0, base]], foot, { bevel: 0.3, n });
  else {                                                    // flats for a spanner: two on the middle one, six on the large one
    k.lathe([[0, -h], [R, -h, 1.1], [R, -h + collar, 0.6], [0, -h + collar]], foot, { bevel: 0.4, n });
    k.lathe([[0, base - collar], [R, base - collar, 0.7], [R, base, 0.2], [0, base]], foot, { bevel: 0.4, n });
    const flat = 0.86, both = big ? hex(R * 2 * 0.93 * 0.95, 0, 0) : [...dShape(neck, flat, 28),
      ...dShape(neck, flat, 28).map(([x, y]) => [-x, -y])].filter(([, y], i) => (i < 29 ? y <= 0.0001 || abs(y) <= neck * flat : true));
    k.prism(big ? both : flatted(neck, flat, k.fine(12, 5)), -h + collar - 0.1, base - collar + 0.1, foot,
      { bevel: 0, crease: 25, caps: [false, false] });
  }
  // the point, ground on a wheel: rings run round it, the last bit is stoned
  const y1 = h - s.h * 0.07, r1 = R - (R - tip) * ((y1 - base) / (h - base));
  k.lathe([[0, base - 0.1], [R - 0.05, base - 0.1], [R - 0.05, base + 0.3], [r1, y1], [0, y1 + 0.01]], bright, { bevel: 0.15, crease: 10, n });
  k.lathe([[r1 + 0.005, y1], [tip, h - tip * 0.6, tip], [0, h]], { stuff: 'steel', gloss: 0.35 }, { bevel: 0, crease: 30, n });
  k.on({ at: [0, -h, 0], out: [0, -1, 0] }, () => (k.near ? hole(k, b * 2, { thread: true, sink: b * 0.16, stuff: 'steel' }) : k.ring(0, b, 'dark')));
  if (k.near && !small) k.on({ at: [0, -h, 0], out: [0, -1, 0] },
    () => k.arcText(entry.spec?.thread ?? '', foot, { r: (R + b) / 2, size: min(2.2, (R - b) * 0.45), how: 'engraved', bold: true }));
}
const flatted = (r, share, n) => {
  const a = Math.asin(share), out = []; for (const way of [0, PI]) for (let i = 0; i <= n; i++) {
    const t = way - a + (2 * a * i) / n; out.push([r * cos(t), r * sin(t)]); } return out;
};

// ---------------------------------------------------------------------------------------------------------------

/**
 * Welded chain along Y, stretched. Thin chain is galvanised, middle-sized dipped yellow, thick black from hardening.
 * s: { wire, inner, wide, links }
 */
export function linkchain(k, s) {
  const r = s.wide / 2, w = s.wire / 2, step = s.inner * 0.995, flat = s.inner / 2 + w - r,
    stuff = s.colour ? ['paint', s.colour] : s.wire < 4.5 ? 'zinc' : s.wire < 8 ? ['zinc-yellow', [0.64, 0.47, 0.17]] : 'steel-scale',
    n = k.fine(14, 4), sides = k.fine(18, 6);
  for (let i = 0; i < s.links; i++) {
    const y = (i - (s.links - 1) / 2) * step, lean = (hash(i + s.wire) - 0.5) * 7;
    k.move(0, y, 0, () => k.turned('y', (i % 2 ? 90 : 0) + lean,
      () => k.stamp(`link ${s.wire} ${s.inner} ${s.wide} ${JSON.stringify(stuff)}`, (own) => {
      const path = []; for (const way of [1, -1]) for (let j = 0; j <= n; j++) {
        const a = (PI * j) / n; path.push([way * r * cos(a), way * (flat + r * sin(a)), 0]); }
      own.pipe(path, w, stuff, { closed: true, smooth: false, sides, up: [0, 0, 1] });
      if (!own.near) return;
      // butt weld in one of the long sides: the metal pressed out of the joint, ground off a little
      own.lathe([[w * 0.94, -w * 0.62], [w * 1.07, -w * 0.3], [w * 1.12, 0], [w * 1.06, w * 0.32], [w * 0.94, w * 0.6]].map(([a, b]) => [a, b]),
        s.wire < 8 ? { ...pen(stuff), gloss: -0.25 } : { stuff: 'steel-scale', colour: [0.11, 0.115, 0.13] },
        { axis: 'y', u: r, crease: 60, bevel: 0.05, n: sides });
    })));
  }
}
const pen = (stuff) => (typeof stuff === 'string' ? { stuff } : { stuff: stuff[0], colour: stuff[1] });

// ---------------------------------------------------------------------------------------------------------------

/** Two eyes on a strip of foam, looking to +X. The pupils lie loose behind a clear cap. s: { d } */
export function googly(k, s) {
  const r = s.d / 2, back = -r * 0.24, n = k.fine(max(36, k.round(r)), 18);
  k.block([-r * 0.34, -r * 1.2, -r * 0.4], [-r * 0.24, r * 1.2, r * 0.4], ['foam', '#d9d6cc'], { axis: 'x', bevel: 0.2, corner: r * 0.3 });
  [[-1, -0.3, -0.34], [1, 0.18, -0.4]].forEach(([side, a, b]) => k.on({ at: [0, side * r * 1.02, 0], out: [1, 0, 0], up: [0, 0, 1] }, () => {
    k.rod(r - 0.05, back, -r * 0.14, ['abs', s.colour ?? '#f4f3ee'], { bevel: min(0.4, r * 0.03), n });
    // it leans against the cap as it fell
    k.move(a * r, b * r, -r * 0.1, () => k.turned('x', -5,
      () => { k.rod(r * 0.52, 0, r * 0.075, ['abs', '#0b0b0c'], { bevel: r * 0.02, n: k.fine(64, 14) }); }));
    const cap = { stuff: 'clear', colour: '#ffffff', param: 0.035 };
    k.lathe([[r, -r * 0.15], [r, -r * 0.08, r * 0.03], [r * 0.95, -r * 0.05, r * 0.03], [r * 0.93, r * 0.2, r * 0.16],
      [r * 0.6, r * 0.345, r * 0.5], [0, r * 0.375]], cap, { bevel: r * 0.03, crease: 40, n });
    if (k.near) k.tube(r + 0.02, r * 0.945, -r * 0.14, -r * 0.075, ['nylon', '#eceae4'], { bevel: 0.15, n });
  }));
}

/** A pennant on a carbon rod, standing on Z, blown to −X. s: { h, w, colour } */
export function flag(k, s) {
  const red = s.colour ?? '#e0482e', cols = k.fine(28, 8), mid = s.h * 0.8, wave = (x) => sin((x / s.w) * PI * 1.7) * s.w * 0.06, pole = 1.5;
  k.rod(pole, 1, s.h - 1.4, 'carbon', { axis: 'z', bevel: 0.2, n: k.fine(20, 8) });
  k.rod(2.1, s.h - 3.4, s.h, ['nylon', red], { axis: 'z', bevel: 0.8 });
  k.lathe([[0, 0], [6, 0, 0.5], [6, 1.6, 0.6], [3.4, 2.4, 1], [2.6, 4, 0.5], [1.4, 4]], ['rubber', '#17181a'], { axis: 'z', bevel: 0.3 });
  if (k.near) for (let i = 0; i < 3; i++) k.on({ at: [4.6 * cos(i * 2.094), 4.6 * sin(i * 2.094), 1.95],
    out: [0.2 * cos(i * 2.094), 0.2 * sin(i * 2.094), 1] }, () => hole(k, 1.3));
  const half = (f) => s.h * 0.17 * (1 - f * 0.94), at = (f, v) => {                    // f: from the pole to the tip, v: −1 to 1 down and up
    const x = f * s.w, sag = f * f * s.w * 0.04 + (1 - v) * f * (1 - f) * 0.6;
    return [-x, wave(-x) + v * f * (1 - f) * s.w * 0.05, mid + v * half(f) - sag];
  };
  cloth(red);
  // it is hemmed all round and sewn into a sleeve
  k.lathe([[pole + 0.02, mid - half(0) - 0.3], [2.15, mid - half(0) - 0.3], [2.15, mid + half(0) + 0.3], [pole + 0.02, mid + half(0) + 0.3]],
    ['cloth', red], { axis: 'z', bevel: 0.3, n: k.fine(20, 8) });
  if (!k.near) return;
  for (const v of [1, -1]) {
    hem(v); for (let i = 1; i < 40; i++) stitch((i + 0.2) / 41, v * (1 - 1.7 / half((i + 0.2) / 41)), 0.9);
  }
  for (let i = 0; i < 16; i++) { const v = -0.9 + (1.8 * i) / 15;
    for (const side of [1, -1]) k.on({ at: [-2.4, wave(-2.4) + side * 0.34, mid + v * half(0)], out: [0, side, 0], up: [0, 0, 1] },
      () => k.panel(0, 0, 0.28, 1.15, ['ink', '#f4efe2'], { layer: 4 })); }

  function frameAt(f, v) {
    const e = 0.004, p = at(f, v), a = at(min(f, 1 - e), v), q = at(min(1, f + e), v), o = at(f, v + 0.02),
      u = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], w = [o[0] - p[0], o[1] - p[1], o[2] - p[2]],
      c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = sqrt(c[0] ** 2 + c[1] ** 2 + c[2] ** 2) || 1;
      return { p, u, n: c.map((x) => x / l) };
  }
  function cloth(colour) {
    const rows = k.fine(8, 3), white = ['cloth', '#ece8dc'];
    for (const side of [1, -1]) for (let i = 0; i < cols; i++) {
      const f0 = i / cols, f1 = (i + 1) / cols, stripe = f0 >= 0.24 && f1 <= 0.44;
      k.start(stripe ? white : ['cloth', colour], (rows + 1) * 2, rows * 2); const first = k.pile.n;
      for (let j = 0; j <= rows; j++) for (const f of [f0, f1]) {
        const v = -1 + (2 * j) / rows, { p, n } = frameAt(f, v);
        k.corner(p[0] + n[0] * 0.16 * side, p[1] + n[1] * 0.16 * side, p[2] + n[2] * 0.16 * side, n[0] * side, n[1] * side, n[2] * side, f * s.w,
          v * half(f), 1, 0, 0);
      }
      for (let j = 0; j < rows; j++) { const a = first + j * 2;
        if (side > 0) { k.tri(a, a + 1, a + 3); k.tri(a, a + 3, a + 2); } else { k.tri(a, a + 3, a + 1); k.tri(a, a + 2, a + 3); } }
    }
  }
  function hem(v) {
    const path = Array.from({ length: cols + 1 }, (_, i) => at(i / cols, v)), up = path.map((_, i) => frameAt(i / cols, v).n);
    k.sweep(path, rect(1.1, 0.72), ['cloth', red], { smooth: false, up, corner: 0.3 });
  }
  function stitch(f, v, long) {
    if (half(f) < 3) return; const { p, u, n } = frameAt(f, v);
    for (const side of [1, -1]) k.on({ at: [p[0] + n[0] * 0.19 * side, p[1] + n[1] * 0.19 * side, p[2] + n[2] * 0.19 * side],
      out: n.map((x) => x * side), up: [-u[2], 0, u[0]] }, () => k.panel(0, 0, long, 0.26, ['ink', '#f4efe2'], { layer: 4 }));
  }
}
