// What holds things to a frame: motor clamps, bearing blocks, rubber mounts and spacers, angles, battery trays, hinges, rod ends, ball casters.
import { circle, rect } from './kit.js';
import { metric, screw } from './bits.js';
import { ETCHED, GROUND, machined, onFace, sides, solid } from './rolling-shared.js';

const { PI, cos, floor, hypot, max, min, sin, sqrt } = Math;
const TAU = 2 * PI;
/** Points on an arc round (cx, cy), from one angle to another (radians), both ends included */
const arc = (r, from, to, n, cx = 0, cy = 0) => Array.from({ length: n + 1 }, (_, i) => {
  const a = from + ((to - from) * i) / n; return [cx + r * cos(a), cy + r * sin(a)];
});

// ---------------------------------------------------------------------------------------------------------------

/*
 * Clamp round a motor, foot at -Z: a ring on a foot, sawn open at the top between two lugs, with a screw across. Milled from one piece.
 * s: { d: what it holds, w, foot: height of the axis above the foot, wall, bolt }
 */
export function clampmount(k, s) {
  const r = s.d / 2, R = r + s.wall, h = s.w / 2, z0 = -s.foot, wide = s.d + 2 * s.wall + 6 * s.bolt, foot = max(4, s.wall * 1.1),
    stuff = machined(s.look, s.colour),
    lug = s.bolt * 1.9, top = R + 2 * s.bolt, n = k.fine(48, 18), slit = 1, big = s.w > 24, body = h - (k.near ? 0.35 : 0);
  // from the right end of the foot round the outside to the lug, down the slit, round the bore and back
  const up = Math.asin(min(0.95, lug / R)), knee = z0 + foot, down = (knee + s.wall * 0.8) / R, beside = Math.asin(max(-0.98, min(0.98, down))),
    in_ = Math.asin(slit / r), half = [[R * 0.86, z0 + foot * 0.5], [R * 0.86 + s.wall * 0.9, knee, s.wall * 0.5]].slice(0, 1),
    side = [...half, ...arc(R, max(beside, -0.9), PI / 2 - up, floor(n / 2)).map((p, i) => (i ? p : [p[0], p[1], s.wall * 1.4])),
      [lug, top, s.bolt * 0.6], [slit, top, 0.3]];
  const outline = [...side, ...arc(r, PI / 2 - in_, PI / 2 + in_ - TAU, n),
    ...[...side].reverse().map(([x, z, c]) => [-x, z, ...(c === undefined ? [] : [c])])];
  solid(k, outline, -body, body, stuff, { bevel: 0.5, crease: 40, face: 'milled' });
  const bx = wide / 2 - s.bolt * 1.5;
  solid(k, [rect(wide, s.w).map(([x, y]) => [x, y, min(2.5, s.bolt * 0.7)]),
    ...[-1, 1].map((q) => circle(s.bolt * 0.55, k.fine(22, 8), q * bx, 0))], z0, knee, stuff,
    { axis: 'z', bevel: 0.5, crease: 40, face: 'milled' });
  for (const y of big ? [-s.w * 0.24, s.w * 0.24] : [0]) {
    const at = R + s.bolt * 0.92;
    screw(k, s.bolt, { at: [lug, y, at], out: [1, 0, 0], washer: k.near && 'zinc' });
    k.rod(s.bolt / 2, -lug - 0.6, lug, 'black-oxide', { axis: 'x', u: y, v: at, bevel: 0.3, n: k.fine(16, 6) });
  }
  if (!k.near) return;
  // on the foot, which stands a little prouder than the ring
  for (const way of [-1, 1]) k.on({ at: [0, way * h, z0 + foot / 2], out: [0, way, 0], up: [0, 0, 1] },
    () => k.text(`Ø${s.d}`, ETCHED, { size: min(3.4, foot * 0.55) }));
}

/** Block with a seat for a bearing, milled from one piece. s: { d: seat, w, foot, wide, h: above the axis, bolt } */
export function pillow(k, s, entry) {
  const stuff = machined(s.look, s.colour), r = s.d / 2, h = s.w / 2, z0 = -s.foot, X = s.wide / 2, bx = s.wide * 0.43, R = s.h,
    eye = s.bolt * 0.55,
    ear = min(z0 + max(s.bolt * 1.1, s.foot * 0.38), -r - 1.5), big = s.wide > 50, web = big ? h * 0.72 : h - 0.3;
  // the dome over the seat, and shoulders that run from it down to the feet, as far out as the heads of the screws allow
  const f = s.bolt * 0.6, edge = bx - s.bolt * 0.9 - f, down = ear - 0.3, far = hypot(edge, down),
    from = max(-1, Math.atan2(down, edge) + Math.acos(min(1, R / far))), dome = arc(R, from, PI - from, k.fine(28, 12)),
    side = [[edge + f, z0, 0], [edge + f, down, 0], [edge, down, f]];
  solid(k, [[...side, ...dome, ...side.map(([x, z, c]) => [-x, z, c]).reverse()], circle(r + 0.4, sides(k, r))], -web, web, stuff,
    { bevel: 0.5, crease: 25, corner: 0.5, face: 'milled' });
  // full width where it carries: round the bearing, and at the feet, which have real holes
  k.tube(r + (R - r) * 0.72, r, -h, h, stuff, { bevel: 0.45, n: sides(k, r) });
  solid(k, [[[-X, -h], [X, -h], [X, h], [-X, h]].map((p) => [...p, min(3, h * 0.5)]), ...[-1, 1].map((q) => circle(eye, k.fine(26, 8), q * bx, 0))],
    z0, ear, stuff, { axis: 'z', bevel: min(0.5, (X - bx - eye) * 0.35), crease: 40, face: 'milled' });
  if (!k.near) return;
  // a groove for a circlip, dark in the wall of the seat
  k.shade(0.55, () => k.lathe([[r + 0.02, h - 2.1], [r + 0.02, h - 1.1]], stuff, { inside: true, bevel: 0, n: sides(k, r) }));
  const name = (entry.spec?.bearing ?? '').replace(/^bearing-/, '').toUpperCase(), size = min(2.6, (R - r) * 0.42), rm = r + (R - r) * 0.37;
  if (size > 0.8) for (const way of [-1, 1]) onFace(k, way * h, way, () => {
    k.arcText(name, ETCHED, { r: rm, size, angle: 90 }); k.arcText(`Ø${s.d}`, ETCHED, { r: rm, size, angle: -90, inside: true });
  });
}

// ---------------------------------------------------------------------------------------------------------------

/** A rubber buffer with a stud at each end, or a hexagonal spacer. Along Z. s: { d, h, bolt, stud, solid } */
export function standoff(k, s) {
  const z = s.h / 2, r = s.d / 2, m = metric(s.bolt);
  if (s.solid) spacer(); else buffer();
  for (const way of [-1, 1]) {
    const [a, b] = way > 0 ? [z - 0.5, z + s.stud] : [-z - s.stud, -z + 0.5];
    k.thread(s.bolt, m.pitch, a, b, 'zinc', { axis: 'z' });
  }

  function spacer() {                                        // hexagon bar, its ends turned round
    const stuff = s.colour ? machined('aluminium', s.colour) : { stuff: 'aluminium', colour: '#c3c5c9', gloss: 0.15 }, c = r * 0.14,
      bar = circle(r, 6).map(([x, y]) => [x, y, 0.25]);
    solid(k, bar, -z + c * 0.6, z - c * 0.6, stuff, { axis: 'z', bevel: 0, grain: 'along', crease: 20, caps: [false, false] });
    for (const way of [-1, 1]) {
      // where a cone meets a hexagon: a round face, and between it and the flats six curved chamfers
      solid(k, [bar], way > 0 ? z - c * 0.6 : -z, way > 0 ? z : -z + c * 0.6, stuff,
        { axis: 'z', bevel: way > 0 ? [0, c * 0.6] : [c * 0.6, 0], crease: 20, caps: [way < 0, way > 0], face: 'turned' });
      k.lathe(way > 0 ? [[s.bolt * 0.62, z + 0.02, 0], [0, z + 0.02]] : [[0, -z - 0.02], [s.bolt * 0.62, -z - 0.02, 0]],
        { ...{ stuff: 'dark', colour: '#2a2b2e' } }, { axis: 'z', n: 16 });
    }
  }

  function buffer() {                                        // steel plates, and rubber bonded between them that has shrunk a little
    const t = max(0.8, s.h * 0.08), waist = r * 0.86, n = sides(k, r), count = k.fine(11, 5), line = Array.from({ length: count }, (_, i) => {
      const f = -1 + (2 * i) / (count - 1); return [waist + (r - 0.15 - waist) * f ** 4, f * (z - t)];
    }), seam = (line.length - 1) / 2;
    if (k.near) line.splice(seam, 1, [waist, -0.3], [waist + 0.18, 0], [waist, 0.3]);
    k.lathe(line, 'rubber', { axis: 'z', bevel: 0.05, crease: 30, n });
    for (const way of [-1, 1]) {
      const [a, b] = way > 0 ? [z - t, z] : [-z, -z + t];
      k.rod(r, a, b, 'zinc', { axis: 'z', bevel: t * 0.3, n });
      if (k.near) k.rod(s.bolt * 0.78, way > 0 ? z - 0.1 : -z - s.bolt * 0.12, way > 0 ? z + s.bolt * 0.12 : -z + 0.1, 'zinc',
        { axis: 'z', bevel: 0.15, n: 20 });
    }
  }
}

/*
 * Angle: one leg flat on XY, one standing at x = 0, with holes one can look through. Folded from sheet when it is thin, cut from an extruded or a
 * rolled bar when it is thick. s: { a, b, w, t, bolt, n, look }
 */
export function bracket(k, s) {
  const { a, b, t } = s, h = s.w / 2, stuff = machined(s.look, s.colour), rolled = /scale/.test(s.look ?? ''), folded = t < 3,
    inner = t * (folded ? 0.8 : 0.7),
    from = t + inner, eye = s.bolt * 0.55, n = k.fine(26, 8), soft = folded ? min(4, a * 0.16) : 0.5, bevel = folded ? 0.15 : 0.4,
    ys = Array.from({ length: s.n }, (_, i) => (i - (s.n - 1) / 2) * (s.w / s.n));
  // a leg in a frame of its own: x along the corner, y away from it (way -1: towards it), 0..t thick
  const leg = (start, long, way, matrix) => k.within(matrix, () => solid(k, [[[-h, way * start, 0], [h, way * start, 0], [h, way * long, soft],
    [-h, way * long, soft]], ...ys.map((y) => circle(eye, n, y, (way * (long + t)) / 2))], 0, t, stuff,
      { axis: 'z', bevel, crease: 40, face: 'milled' }));
  leg(folded ? from - bevel : t - bevel * 2, a, -1, [0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0]);
  leg(folded ? from - bevel : 0, b, 1, [0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0]);
  if (folded) {                                              // bent round the edge of a press
    k.lathe([[inner, -h], [from, -h], [from, h], [inner, h]], stuff,
      { closed: true, from: 180, to: 270, u: from, v: from, bevel, caps: false, n: k.fine(40, 16) });
  } else {                                                   // the round in the corner of a rolled or pressed bar
    k.prism([[t - 0.1, t - 0.1, 0], [from, t - 0.1, 0], ...arc(inner, -PI / 2, -PI, k.fine(6, 2), from, from), [t - 0.1, from, 0]], -h + bevel,
      h - bevel, stuff,
      { bevel: 0, crease: 40, grain: 'along', face: 'milled' });
  }
  if (!k.near) return;
  if (rolled) {
    // drilled through the scale: bright inside
    for (const y of ys) {
      k.lathe([[eye - 0.04, 0.3], [eye - 0.04, t - 0.3]], 'steel-turned', { axis: 'z', u: (a + t) / 2, v: y, inside: true, bevel: 0, n });
      k.lathe([[eye - 0.04, 0.3], [eye - 0.04, t - 0.3]], 'steel-turned', { axis: 'x', u: y, v: (b + t) / 2, inside: true, bevel: 0, n });
    }
  }
  const size = min(3, s.w * 0.075); k.on({ at: [(a + t) / 2, -h, t / 2], out: [0, -1, 0], up: [0, 0, 1] },
    () => { if (t > 3.5) k.text(`${a} x ${b} x ${t}`, rolled ? ['ink', '#c9ccd2'] : ETCHED, { size: min(size, t * 0.42), fit: (a - from) * 0.9 });
      });
}

// ---------------------------------------------------------------------------------------------------------------

/** Printed tray for a battery with two straps round it. s: { l, w, h: inside, t } */
export function tray(k, s, entry) {
  const x = s.l / 2 + s.t, y = s.w / 2 + s.t, z = s.h / 2, top = z * 0.2, colour = s.colour ?? '#3a4048',
    stuff = k.near ? { stuff: 'abs', colour, pattern: 'layers', pitch: 0.28 } : ['abs', colour],
    r = min(6, s.w * 0.12), at = [-0.28, 0.28].map((f) => s.l * f), strap = 16, soft = (q, c) => q.map(([a, b]) => [a, b, c]);
  const wall = [soft(rect(2 * x, 2 * y), r + s.t * 0.6), soft(rect(s.l, s.w), r * 0.7)], floor_ = -z - s.t;
  // floor with a window to save weight, and feet for screws
  const windows = at.length && s.l > 60 ? [soft(rect(s.l * 0.56 - strap - 8, s.w * 0.52), 4),
    ...[-1, 1].map((q) => soft(rect(s.l * 0.22 - strap / 2 - 5, s.w * 0.52, q * s.l * 0.39 + q * strap * 0.05), 3))] : [];
  solid(k, [wall[0], ...windows.filter((o) => o[1][0] - o[0][0] > 4)], floor_, -z, stuff, { axis: 'z', bevel: [0.6, 0.1], crease: 40 });
  solid(k, wall, -z - 0.1, top, stuff, { axis: 'z', bevel: [0, min(0.8, s.t * 0.3)], crease: 40, caps: [false, true] });
  // a rib round the edge, broken where the straps lie
  if (k.near) for (const q of [-1, 1]) for (const [a, b] of [[-x + r + s.t, at[0] - strap / 2 - 2], [at[0] + strap / 2 + 2, at[1] - strap / 2 - 2],
    [at[1] + strap / 2 + 2, x - r - s.t]]) {
    if (b - a > 4) k.block([a, q > 0 ? y - 0.1 : -y - 0.8, top - 3.2], [b, q > 0 ? y + 0.8 : -y + 0.1, top - 0.6], stuff,
      { axis: 'x', bevel: 0.4 });
  }
  if (k.near) k.on({ at: [0, -y - 0.01, (floor_ + top) / 2], out: [0, -1, 0], up: [0, 0, 1] }, () => {
    const free = at[1] - at[0] - strap - 6, size = min(5, (top - floor_) * 0.2);
    k.text(`${s.l} x ${s.w} x ${s.h}`, stuffPlain(colour), { size, how: 'raised', bold: true, fit: free, y: size * 0.7 });
    k.text('mm INSIDE', stuffPlain(colour), { size: size * 0.7, how: 'raised', fit: free, y: -size * 0.8 });
  });
  for (const cx of at) band(cx);

  /** Webbing round everything, over the top where the pack will be, through a buckle and back on itself */
  function band(cx) {
    const web = { stuff: 'cloth', colour: '#c2461f', pattern: k.near ? 'braid' : 'none', pitch: 1.1 }, th = 1.1, Y = y + 0.05 + th / 2,
      lo = floor_ - th / 2 - 0.05, hi = z + 0.6, c = min(5, s.w * 0.12), m = k.fine(6, 2), path = [], ways = [];
    for (const [py, pz, a] of [[Y - c, hi - c, 0], [-Y + c, hi - c, 1], [-Y + c, lo + 2.5, 2], [Y - c, lo + 2.5, 3]]) for (let i = 0; i <= m; i++) {
      const t = (a + i / m) * (PI / 2), q = a < 2 ? c : 2.5, qy = a < 2 ? py : py + (a === 2 ? -1 : 1) * (c - 2.5);
      path.push([cx, qy + q * cos(t), pz + q * sin(t)]); ways.push([0, cos(t), sin(t)]);
    }
    k.sweep(path, rect(strap, th).map(([a, b]) => [a, b, 0.4]), web, { closed: true, smooth: false, up: ways, crease: 40 });
    if (!k.near) return;
    // the end of the strap, hook side down, and the buckle it came through
    const long = min(s.w * 0.55, 34), from = -long * 0.62;
    k.on({ at: [cx, from + long / 2, hi + th / 2], out: [0, 0, 1], up: [0, 1, 0] },
      () => solid(k, [[-strap / 2 + 0.6, -long / 2], [strap / 2 - 0.6, -long / 2], [strap / 2 - 0.6, long / 2, 4], [-strap / 2 + 0.6, long / 2, 4]],
      0.02, 0.75,
      { ...web, colour: '#a93a18' }, { axis: 'z', bevel: 0.25, crease: 40 }));
    k.on({ at: [cx, from, hi + th / 2 - 0.35], out: [0, 0, 1], up: [0, 1, 0] },
      () => solid(k, [rect(strap + 5, 7).map((p) => [...p, 1.6]), rect(strap + 0.6, 1.9, 0, 1.7), rect(strap + 0.6, 1.9, 0, -1.7)], 0, 1.35,
      { stuff: 'steel', gloss: 0.1 }, { axis: 'z', bevel: 0.35, crease: 40 }));
  }
}
const stuffPlain = (colour) => ['abs', colour];

// ---------------------------------------------------------------------------------------------------------------

/** Butt hinge in the plane XY, its pin along Y. Two leaves of sheet rolled round the pin in five knuckles. s: { l, wing, t, pin, n } */
export function hinge(k, s) {
  const r = s.pin / 2 + s.t, five = 5, step = s.l / five, gap = s.t > 3 ? 0.35 : 0.2, near0 = r * 0.4, far = near0 + s.wing,
    bore = s.pin / 2 + 0.08, zinc = s.colour ? ['paint', s.colour] : { stuff: 'zinc', gloss: 0.05 }, n = sides(k, r), eye = s.pin * 0.6 + 1;
  for (const side of [1, -1]) {
    const mine = (i) => (i % 2 === 0) === (side > 0), out = [], x = (u) => side * u, clear = r + 0.35;
    // the edge at the pin: tongues that go into this leaf's knuckles, room for those of the other
    for (let i = 0; i < five; i++) {
      const [a, b] = [-s.l / 2 + i * step, -s.l / 2 + (i + 1) * step], u = mine(i) ? near0 * 0.4 : clear, g = mine(i) ? gap / 2 : -gap / 2;
      out.push([x(u), a + (i ? g : 0), 0], [x(u), b - (i < five - 1 ? g : 0), 0]);
    }
    out.push([x(far), s.l / 2, min(4, s.wing * 0.15)], [x(far), -s.l / 2, min(4, s.wing * 0.15)]);
    const eyes = [-1, 1].map((f) => circle(eye, k.fine(26, 8), x(s.wing * 0.62 + r), f * s.l * 0.3));
    solid(k, [out, ...eyes], -s.t / 2, s.t / 2, zinc, { axis: 'z', bevel: 0.2, crease: 40, face: 'milled' });
    if (k.near) for (const f of [-1, 1]) k.on({ at: [x(s.wing * 0.62 + r), f * s.l * 0.3, s.t / 2] },
      () => k.ring(eye, eye + s.t * 0.35, zinc, { lean0: -1.1, lean1: -0.9, shade0: 0.75, edge: 0.6 }));
    for (let i = 0; i < five; i++) if (mine(i)) {
      const [a, b] = [-s.l / 2 + i * step + gap / 2, -s.l / 2 + (i + 1) * step - gap / 2];
      // rolled: the sheet ends in a seam underneath, just before it meets itself
      if (k.near) k.lathe([[bore, a], [r, a], [r, b], [bore, b]], zinc,
        { closed: true, from: side > 0 ? 24 : 204, to: side > 0 ? 24 + 330 : 204 + 330, bevel: 0.2, n });
      else k.tube(r, bore, a, b, zinc, { bevel: 0, n: 14 });
    }
  }
  k.rod(s.pin / 2, -s.l / 2 - 0.3, s.l / 2 + 0.3, { stuff: 'steel', gloss: 0.1 }, { bevel: 0, n: k.fine(24, 8) });
  // riveted over at both ends
  const head = s.pin / 2 + s.t * 0.55;
  for (const w of [-1, 1]) k.lathe([[head, w * s.l / 2], [head * 0.96, w * (s.l / 2 + 0.45)], [head * 0.62, w * (s.l / 2 + 0.9)],
    [0, w * (s.l / 2 + 1)]].sort((p, q) => p[1] - q[1]), { stuff: 'steel', gloss: 0.1 },
    { crease: 60, bevel: 0.05, n: k.fine(26, 10) });
}

/** Rod end: a ball that swivels in an eye, on a threaded shank. Shank along -Y, bore along X. s: { d, od, w, shank, length } */
export function rodend(k, s) {
  const R = s.od / 2, half = s.w * 0.36, ball = max(s.d * 0.78, hypot(s.d / 2 + 0.6, s.w / 2)), n = sides(k, R),
    zinc = s.colour ? ['paint', s.colour] : { stuff: 'zinc', gloss: 0.12 },
      race = min(R * 0.8, sqrt(max(1, ball * ball - (half * 0.86) ** 2)) + (R - ball) * 0.16);
  // forged eye, its edges rounded
  k.lathe([[race, -half], [R - half * 0.34, -half, half * 0.3], [R, -half * 0.5, half * 0.8], [R, half * 0.5, half * 0.8],
    [R - half * 0.34, half, half * 0.3], [race, half]], zinc, { closed: true, axis: 'x', n, bevel: 0.3 });
  // the race, pressed in and staked round the ball
  const hug = (f) => sqrt(max(0, (ball + 0.06) ** 2 - (f * half) ** 2)), edge = 0.9;
  k.lathe([[race, -half * 0.97], [race, half * 0.97], [hug(edge), half * edge], ...(k.near ? [0.45, 0, -0.45] : [0]).map((f) => [hug(f), half * f]),
    [hug(edge), -half * edge]], ['brass', '#c99a4a'], { closed: true, axis: 'x', n, bevel: 0.1, crease: 30 });
  const m = k.fine(14, 6), end = s.w / 2, a0 = Math.asin(min(0.99, end / ball)),
    line = Array.from({ length: m + 1 }, (_, i) => { const a = a0 * (-1 + (2 * i) / m); return [ball * cos(a), ball * sin(a)]; }),
    flat = ball * cos(a0);
  k.lathe([[s.d / 2, -end, 0.3], ...(flat > s.d / 2 + 0.5 ? [[flat, -end, 0.1]] : []), ...line.slice(1, -1),
    ...(flat > s.d / 2 + 0.5 ? [[flat, end, 0.1]] : []), [s.d / 2, end, 0.3]], GROUND, { closed: true, axis: 'x', n, crease: 30 });
  // the neck: from the breadth of the eye down to the shank
  const pitch = metric(s.shank).pitch, collar = -R - s.shank * 0.34, r = s.shank / 2, top = -R * 0.72;
  k.lathe([[r * 0.98, collar], [r * 1.02, collar + s.shank * 0.12], [min(half * 1.04, r * 1.7), top - (top - collar) * 0.42], [half * 1.02, top],
    [half * 0.9, top + R * 0.12]], zinc, { crease: 70, n: k.fine(32, 10) });
  k.thread(s.shank, pitch, -s.length, collar + 0.1, zinc);
}

/** Ball caster: a steel ball in a cup under a square plate, ball towards -Z. s: { d, plate } */
export function caster(k, s) {
  const r = s.d / 2, z = r * 0.9, h = s.plate / 2, cup = r * 1.18, zinc = s.colour ? ['paint', s.colour] : { stuff: 'zinc', gloss: 0.05 },
    n = sides(k, cup),
    eye = max(1.4, s.plate * 0.062);
  solid(k, [rect(s.plate, s.plate).map((p) => [...p, s.plate * 0.12]),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => circle(eye, k.fine(20, 8), a * s.plate * 0.37, b * s.plate * 0.37))], z, z + 2, zinc,
    { axis: 'z', bevel: 0.25, crease: 40, face: 'milled' });
  // drawn from sheet: a soft shoulder at the plate, and below it a lip rolled in under the ball's middle
  const low = -r * 0.42, mouth = sqrt(max(0, (r + 0.12) ** 2 - (low + 0.35) ** 2));
  k.lathe([[mouth + 0.08, low + 0.4, 0], [mouth + 0.12, low, 0.2], [cup - r * 0.14, low, r * 0.12], [cup, low + r * 0.2, r * 0.2],
    [cup, z - r * 0.22, r * 0.12], [cup + r * 0.1, z - 0.02, 0]], zinc, { axis: 'z', n, bevel: 0.1 });
  if (k.near) {
    k.lathe([[cup + 0.03, z * 0.42], [cup + 0.28, z * 0.5], [cup + 0.03, z * 0.58]], zinc, { axis: 'z', bevel: 0.05, crease: 60, n });
    k.shade(0.6, () => k.lathe([[mouth + 0.09, low + 0.4], [mouth + 0.05, low + 1.6]], ['nylon', '#d8d2bf'],
      { axis: 'z', inside: true, bevel: 0, n }));
    k.on({ at: [0, 0, z + 2], out: [0, 0, 1] }, () => { k.ring(cup * 0.84, cup * 0.98, zinc, { lean0: -0.35, lean1: 0.35, shade0: 0.9 });
      k.ring(0, cup * 0.84, zinc, { shade0: 0.96 }); k.text(`Ø${s.d}`, ETCHED, { size: min(3, s.plate * 0.085) }); });
  }
  const rows = k.fine(16, 6);
  k.lathe(Array.from({ length: rows + 1 }, (_, i) => { const a = -PI / 2 + (PI * 0.72 * i) / rows; return [max(0, r * cos(a)), r * sin(a)]; }),
    ['chrome', '#c9ccd2'], { axis: 'z', crease: 80, n });
}

