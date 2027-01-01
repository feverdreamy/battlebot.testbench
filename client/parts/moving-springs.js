// Display models of what stores movement: springs of round wire, bungee cords, shock absorbers, gas struts. The rest of the family is
// in moving.js.
import { add, circle, clamp, cross, sub, unit } from './kit.js';
import { hole, nut } from './bits.js';
import { stuffForLook } from './stuff.js';

const { PI, asin, ceil, cos, hypot, max, min, round, sin, sqrt } = Math, TAU = 2 * PI;
const smooth = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };

// ---- wire -------------------------------------------------------------------------------------------------------

/*
 * What a coil of this wire looks like when it comes from the maker. Thin music wire keeps the straw colour of the oven it was relieved
 * in, middling wire is zinc plated, thick wire was wound hot and blasted and is dipped in black.
 */
function finish(s, wire) {
  const look = s.look ? stuffForLook(s.look, null) : 'spring-steel'; if (s.colour) return ['powder', s.colour];
  if (look !== 'spring-steel' && look !== 'steel') return look;
  return wire < 2.5 ? ['spring-steel', [0.41, 0.335, 0.23]] : wire < 5 ? 'zinc' : ['spring-steel', [0.30, 0.30, 0.315]];
}

/*
 * Round wire of radius r along points [x, y, z] that lie close together. ground: { y, way } the end of the coil was ground flat there,
 * way -1 below and 1 above. ends: which ends are shut. part: only from this point to that one. The rings start at the flat place, so
 * that its edge is crisp.
 */
function wire(k, points, r, stuff, { sides, ground = null, ends = [true, true], up = null, part = null } = {}) {
  const [first, last] = part ?? [0, points.length - 1], n = last - first + 1, pen = k.pen(stuff), across = sides + 1 + (ground ? 2 : 0);
  let x = up, s = 0;
  k.start(pen, (n + 4) * across, n * across * 2 + sides * 4);
  const rings = points.slice(first, last + 1).map((p, j) => {
    const i = first + j, t = unit(sub(points[min(points.length - 1, i + 1)], points[max(0, i - 1)]));
    x ??= Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    if (ground) x = up;                                       // a frame that turns with the wire would slowly roll over on a coil
    x = unit(add(x, t, -(x[0] * t[0] + x[1] * t[1] + x[2] * t[2]))); if (j) s += hypot(...sub(p, points[i - 1]));
    return { p, t, x, y: cross(t, x), s };
  });
  const put = (f, a, q = r, ny = 0) => {
    const c = cos(a), d = sin(a), m = [0, 1, 2].map((i) => f.x[i] * c + f.y[i] * d), w = [0, 1, 2].map((i) => f.p[i] + m[i] * q);
    if (ny) k.corner(w[0], ground.y, w[2], 0, ny, 0, w[0], w[2], 1, 0, 0); else k.corner(...w, ...m, f.s, a * r, ...f.t);
  };
  const base = k.pile.n;
  for (const f of rings) {
    // x of the frame looks along the axis of the coil: angles are measured from it. from … to: the part of the wire that is left round
    let from = 0, to = TAU;
    if (ground) {
      const { way } = ground, high = f.x[1], q = clamp((way * (ground.y - f.p[1])) / (r * high), -1, 1), open = Math.acos(q);
      [from, to] = way > 0 ? [open, TAU - open] : [PI + open, 3 * PI - open];
    }
    for (let i = 0; i <= sides; i++) put(f, from + ((to - from) * i) / sides);
    if (ground) for (const a of [to, from]) put(f, a, r, ground.way);
  }
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < across; i++) {
    if (ground && i === sides) continue; const p = base + j * across + i;
    k.tri(p, p + 1, p + across + 1); k.tri(p, p + across + 1, p + across);
  }
  // cut with a wire cutter: the ends are flat, their rim a little round
  for (const [on, f, way, ring] of [[ends[0], rings[0], -1, 0], [ends[1], rings[n - 1], 1, n - 1]]) {
    if (!on) continue; const at = k.pile.n, m = ground ? across : sides;
    k.pile.need(m + 1, m);
    for (let i = 0; i < m; i++) {
      const a = (base + ring * across + i) * 3, P = k.pile.pos, w = [P[a], P[a + 1], P[a + 2]];
      place(w, f, way);
    }
    for (let i = 1; i + 1 < m; i++) if (way > 0) k.tri(at, at + i, at + i + 1); else k.tri(at, at + i + 1, at + i);
  }
  // corners already stand where they belong in the part: written down as they are
  function place(w, f, way) {
    const { m } = k, d = sub(w, m.slice(9)), local = [0, 3, 6].map((c) => d[0] * m[c] + d[1] * m[c + 1] + d[2] * m[c + 2]);
    k.corner(...local, ...f.t.map((v) => v * way), 0, 0, ...f.x);
  }
}

// ---- springs ----------------------------------------------------------------------------------------------------

const onCoil = (R, a, y) => [R * cos(a), y, R * sin(a)];
// Corners round the coil and round the wire: fewer where there are many turns
function fineness(k, turns, wire) {
  const sides = k.near ? clamp(round(6 + wire * 0.9 + (turns < 16 ? 1 : 0)), 7, 14) : turns > 30 ? 3 : turns > 14 ? 4 : 6;
  return { sides, per: k.near ? clamp(round(5600 / sides / turns), 16, 40) : clamp(round(190 / turns), 7, 18) };
}

/** s: { type: 'compression' | 'extension' | 'torsion', wire, coil: middle of the wire, turns, length, legs, look, colour } */
export function spring(k, s, entry) {
  ({ compression: pushes, extension: pulls, torsion: twists })[s.type]?.(k, s, entry); return !!s.type;
}

// Closed at both ends, and the ends ground flat over three quarters of a turn so that it stands
function pushes(k, s) {
  const R = s.coil / 2, r = s.wire / 2, h = s.length / 2, all = s.turns + 2, { per, sides } = fineness(k, all, s.wire),
    n = 2 * ceil((all * per) / 2),
    shut = s.wire * 1.03, open = (t) => { const e = min(t, all - t); return smooth((e - 0.75) / 0.55); }, start = -h - 0.18 * s.wire;
  // the pitch goes over from closed to open; what is left of the length is shared by the open turns
  let free = 0; for (let i = 0; i < n; i++) free += (open(((i + 0.5) / n) * all) * all) / n;
  const pitch = (-2 * start - shut * (all - free)) / free, points = []; let y = start;
  for (let i = 0; i <= n; i++) {
    points.push(onCoil(R, (i / n) * all * TAU, y)); const o = open(((i + 0.5) / n) * all); y += ((shut * (1 - o) + pitch * o) * all) / n;
  }
  const stuff = finish(s, s.wire), up = [0, 1, 0], mid = n / 2;
  wire(k, points, r, stuff, { sides, up, ground: { y: -h, way: -1 }, ends: [true, false], part: [0, mid] });
  wire(k, points, r, stuff, { sides, up, ground: { y: h, way: 1 }, ends: [false, true], part: [mid, n] });
}

// Wound tight, with a full loop bent up out of the last turn at each end
function pulls(k, s, entry) {
  const R = s.coil / 2, r = s.wire / 2, h = s.length / 2, turns = max(1, round(s.turns)), { per, sides } = fineness(k, turns + 2, s.wire),
    free = entry?.spec?.free ?? s.length, tight = min(free - 2.2 * s.coil, (s.turns + 1) * s.wire * 1.04), room = max(0, s.length - free),
    B = max(turns * s.wire * 1.01, tight) / 2 + room / 2, n = turns * per, bend = min(max(1.4 * s.wire, R * 0.42), R * 0.8),
    turned = asin(min(0.95, bend / R)), last = turns * TAU - turned, loop = min(R, max(r * 3, (h - r - B) * 0.92)), yc = h - r - loop,
    line = [];
  // half of it, the other half is the same turned over: from the middle of the coil to the end of the loop
  const m = ceil(n / 2), half = turns * PI, rise = (a) => ((a - half) / half) * B;
  for (let i = 0; i <= m; i++) { const a = half + ((last - half) * i) / m; line.push(onCoil(R, a, rise(a))); }
  const from = rise(last), bends = k.fine(7, 3), x0 = R * cos(turned);
  for (let i = 1; i <= bends; i++) {
    const a = ((PI / 2) * i) / bends, t = i / bends;
    line.push([x0 + (loop - x0) * smooth(t) * (from + bend < yc ? 1 : 0.7), from + bend * (1 - cos(a)),
      -bend + bend * sin(a)]);
  }
  const up = line.at(-1)[1]; if (yc - up > s.wire) for (const t of [0.5, 1]) line.push([loop, up + (yc - up) * t, 0]);
  const steps = k.fine(26, 11), begin = up > yc ? asin(min(0.6, (up - yc) / loop)) : 0;
  for (let i = 1; i <= steps; i++) {
    const a = begin + ((PI * 1.6 - begin) * i) / steps; line.push([loop * cos(a), yc + loop * sin(a), sin(a * 0.5) * -0.12 * s.wire]);
  }
  const stuff = finish(s, s.wire), other = line.map(([x, y, z]) => [x * cos(turns * TAU), -y, -z]);
  wire(k, line, r, stuff, { sides, up: [0, 1, 0], ends: [false, true] });
  wire(k, other, r, stuff, { sides, up: [0, 1, 0], ends: [false, true] });
}

// Closed coils and two straight legs
function twists(k, s) {
  const R = s.coil / 2, r = s.wire / 2, turns = min(s.turns, 12), body = (turns + 0.2) * s.wire * 1.05, leg = s.legs ?? s.coil * 1.2,
    { per, sides } = fineness(k, turns + 1, s.wire), n = ceil(turns * per), a = turns * TAU, line = [];
  for (const t of [0, 0.5, 0.9]) line.push([R, -body / 2, -leg * (1 - t)]);
  for (let i = 0; i <= n; i++) line.push(onCoil(R, (i / n) * a, -body / 2 + (body * i) / n));
  for (const t of [0.1, 0.5, 1]) line.push([R * cos(a) - leg * t * sin(a), body / 2, R * sin(a) + leg * t * cos(a)]);
  wire(k, line, r, finish(s, s.wire), { sides, up: [0, 1, 0] });
}

// ---- cord -------------------------------------------------------------------------------------------------------

/** Rubber strands in a woven sleeve, a hook crimped to each end. Along Y. s: { d, length, colour } */
export function cord(k, s) {
  const h = s.length / 2, r = s.d * 0.7, w = max(1, s.d * 0.16), R = s.d / 2, colour = s.colour ?? '#a02d22', end = h - 4.6 * r,
    sleeve = { stuff: 'cloth', colour, pattern: 'braid', pitch: max(0.7, s.d * 0.13) };
  k.lathe([[R * 0.8, -end], [R, -end + r], [R, end - r], [R * 0.8, end]], sleeve, { crease: 60, bevel: 0 });
  // two pale threads and a dark one woven in, right and left
  if (k.near) for (const [way, start, tint] of [[1, 0, '#e9e2cf'], [-1, 90, '#e9e2cf'], [1, 180, '#1d1c1e']]) tracer(way, start, tint);
  for (const side of [1, -1]) k.scaled(1, side, 1, () => { crimp(); hook(); });

  // Yarns of another colour in the same weave: the pattern of the sleeve runs on through them. The dark one lies on the pale one it meets
  function tracer(way, start, tint) {
    const pen = k.pen({ ...sleeve, colour: tint }), [su, sv] = k.scales(pen, TAU * R), long = 2 * (end - r * 0.9),
      turns = long / (PI * s.d), n = ceil(turns * 40),
      wide = sleeve.pitch * 0.72, q = R * 1.004 + (start === 180 ? 0.06 : 0.03), slope = Math.atan2(long / turns, TAU * R * way);
    k.start(pen, (n + 1) * 3, n * 4); const at = k.pile.n;
    for (let i = 0; i <= n; i++) {
      const t = i / n, y = -long / 2 + long * t, w = (start * PI) / 180 + way * turns * TAU * t;
      for (const e of [-1, 0, 1]) {
        const a = w - (e * wide * sin(slope)) / R, h = y + e * wide * cos(slope), c = cos(a), d = sin(a), u = (((a % TAU) + TAU) % TAU);
        k.corner(q * c, h, q * d, c, 0, d, (u + round((w - u) / TAU) * TAU) * R * su, (h + end) * sv, -d, 0, c);
      }
    }
    for (let i = 0; i < n; i++) for (const j of [0, 1]) { const p = at + i * 3 + j; k.tri(p, p + 1, p + 4); k.tri(p, p + 4, p + 3); }
  }

  // a brass-coloured steel cap, pressed on with two rings round it
  function crimp() {
    const lo = end - r * 0.9, hi = end + r * 0.75, C = s.d * 0.6,
      press = (at) => [[C, at - r * 0.22, 0.2], [C * 0.88, at - r * 0.08, 0.2],
      [C * 0.88, at + r * 0.08, 0.2], [C, at + r * 0.22, 0.2]];
    k.lathe([[R * 0.7, lo], [C * 0.99, lo, 0.25], ...press(lo + r * 0.5), ...press(lo + r * 1.05), [C, hi - r * 0.35, r * 0.2],
      [w * 1.5, hi, r * 0.2], [w * 0.9, hi]], 'zinc', { bevel: 0.15 });
  }

  // sprung steel wire with its end dipped in plastic
  function hook() {
    const c = h - r - w, n = k.fine(20, 8), line = [[0, end + r * 0.3, 0]], foot = c - r * 1.35; line.push([0, foot, 0]);
    for (let i = 0; i <= n; i++) { const a = -PI / 2 + ((PI * 1.52) * i) / n; line.push([r * cos(a), c + r * sin(a), 0]); }
    const stuff = 'zinc'; k.pipe(line, w, stuff, { step: k.fine(0.7, 2.5), ends: 'round', sides: k.fine(12, 5) });
    const tip = line.slice(-ceil(n * 0.34));
    k.pipe(tip, w * 1.32, ['silicone', '#17181b'], { smooth: false, ends: 'round', sides: k.fine(12, 6) });
  }
}

// ---- shocks and gas struts --------------------------------------------------------------------------------------

/** Along Y: fixed eye at -closed/2, the rod's eye at +closed/2. s: { d, rod, closed, pin, coil: { wire, d, turns } } */
export function strut(k, s, entry) { if (s.coil) shock(k, s, entry); else gasStrut(k, s, entry); }

const sizes = (s) => { const h = s.closed / 2, e = s.pin * 1.1;
  return { h, e, mid: h * 0.1, back: -h + e * 1.4, R: s.d / 2, rod: s.rod / 2 }; };

// An eye across X with a ball in it that lets it lean. at: middle · way: to which side its neck goes
function ballEye(k, s, at, way, stuff) {
  const e = s.pin * 1.1, w = s.pin * 0.7, ball = min(e * 0.8, s.pin * 0.74);
  k.lathe([[ball * 0.97, -w], [e * 0.93, -w, 0.3], [e, -w * 0.55, 0.4], [e, w * 0.55, 0.4], [e * 0.93, w, 0.3], [ball * 0.97, w]], stuff,
    { axis: 'x', u: at, closed: true, bevel: 0.25, n: k.fine(26, 12) });
  const n = k.fine(6, 3), half = asin(min(0.98, (s.pin / 2 + 0.15) / (ball * 1.02))), line = [[s.pin / 2, -w * 1.08]];
  for (let i = 0; i <= n; i++) { const a = -PI / 2 + half + ((PI - 2 * half) * i) / n;
    line.push([ball * 1.02 * cos(a), min(w * 1.08, max(-w * 1.08, ball * 1.02 * sin(a)))]); }
  line.push([s.pin / 2, w * 1.08]);
  k.lathe(line, 'chrome', { axis: 'x', u: at, closed: true, bevel: 0, crease: 45, n: k.fine(22, 10) });
  return { e, w, way };
}

function gasStrut(k, s, entry) {
  const { h, e, mid, back, R, rod } = sizes(s), black = s.colour ? ['powder', s.colour] : ['paint', '#141518'], roll = min(1.2, R * 0.14),
    foot = max(e * 0.62, rod * 1.2);
  // the tube: closed by rolling its ends in, and a groove rolled over the guide of the rod
  const groove = mid - R * 1.7;
  k.lathe([[foot, back - 0.2], [R - roll * 1.6, back, 0.5], [R, back + roll * 1.6, 1.4], [R, groove - 1.1, 0.7],
    [R - roll * 0.8, groove, 0.7],
    [R, groove + 1.1, 0.7], [R, mid - roll * 1.7, 1.4], [R - roll * 1.7, mid, 0.5], [rod + 0.9, mid, 0.2], [rod + 0.9, mid - 1]], black,
    { bevel: 0.3, crease: 40 });
  k.tube(rod + 0.95, rod + 0.02, mid - 1.6, mid - 0.35, ['rubber', '#101012'], { bevel: 0.2 });
  end(-1); k.moves('slide', () => {
    const inside = min((entry?.spec?.stroke ?? s.closed * 0.4), mid - back - 6);
    k.rod(rod, mid - inside, h - e * 1.9, 'chrome', { bevel: 0.3 }); end(1);
  });
  label();

  // eyes of plated steel, screwed on the stud and locked by a nut
  function end(way) {
    const at = way * h, w = s.pin * 0.7, from = way > 0 ? h - e * 2.6 : -h + e * 1.4, neck = way > 0 ? rod * 1.25 : e * 0.62;
    k.lathe([[s.pin / 2, -w, 0.25], [e, -w, 0.5], [e, w, 0.5], [s.pin / 2, w, 0.25]], 'zinc',
      { axis: 'x', u: at, closed: true, bevel: 0.3 });
    const [a, b] = way > 0 ? [from, at - e * 0.75] : [at + e * 0.75, back + 0.6];
    k.lathe(way > 0 ? [[neck, a, 0.3], [neck, b]] : [[neck, a], [neck, b, 0.3]], 'zinc', { bevel: 0.25 });
    if (way > 0) k.on({ at: [0, a - 1.9, 0], out: [0, 1, 0] }, () => nut(k, s.rod >= 6 ? 5 : 4, { stud: 0, stuff: 'zinc' }));
  }

  function label() {
    const long = groove - back - 8, w = min(long * 0.92, 74), H = min(R * 1.5, 15), y = (back + groove) / 2, spec = entry?.spec ?? {},
      force = /(\d+) N\b/.exec(entry?.name ?? '')?.[1] ?? spec.maxN; if (long < 16) return;
    k.on({ at: [0, y, R], out: [0, 0, 1], up: [1, 0, 0] }, () => {
      const ink = ['ink', '#17181b'];
      k.panel(0, 0, w, H, ['film', '#e2e1db'], { roll: R, layer: 1 });
      k.panel(-w / 2 + H * 0.45, 0, H * 0.9, H, ['film', '#e3a413'], { roll: R, layer: 2 });
      k.sign('warning', ink, { x: -w / 2 + H * 0.45, size: H * 0.66, roll: R, layer: 5 });
      k.text(`${force} N`, ink, { x: -w / 2 + H * 1.1, y: H * 0.2, size: H * 0.3, bold: true, align: 'left', roll: R });
      k.text(`${round(s.closed)} mm  rod ${s.rod}`, ink, { x: -w / 2 + H * 1.1, y: -H * 0.12, size: H * 0.145, align: 'left', roll: R,
        fit: w - H * 1.4 });
      k.text('Do not open. High pressure.', ink, { x: -w / 2 + H * 1.1, y: -H * 0.34, size: H * 0.115, align: 'left', roll: R,
        fit: w - H * 1.4 });
    });
  }
}

/*
 * Coil-over: an oil damper with a thread cut into its body, a ring on that thread that holds the spring, and a cup on the rod that
 * takes its other end. What goes in and out with the rod: rod, cup, upper eye
 */
function shock(k, s, entry) {
  const { h, e, mid, back, R, rod } = sizes(s), c = s.coil, C = c.d / 2, seatR = c.d * 0.6, a = -h + e * 2.2, b = h - e * 2.2,
    lower = a - c.wire * 0.2, upper = b + c.wire * 0.65, body = ['anodised', '#2a2c31'],
      accent = s.colour ? ['anodised', s.colour] : ['anodised', '#b3301c'],
    red = ['powder', s.colour ?? '#c33b22'];
  // body: a cap at the closed end, a fine thread for the ring, a collar where the seals sit
  const threadTo = min(mid - 7, a + (b - a) * 0.36);
  k.lathe([[R * 0.72, back - 0.4], [R * 1.02, back, 0.5], [R * 1.02, back + 1.4, 0.3], [R * 0.93, back + 1.7], [R * 0.93, threadTo]],
    body, { bevel: 0.2 });
  k.lathe([[R * 0.9, back + 1.6], [R, back + 1.9, 0.2], [R, threadTo - 0.3, 0.2], [R * 0.9, threadTo]],
    { stuff: 'anodised', colour: '#2a2c31', pattern: 'thread', pitch: 1 }, { bevel: 0 });
  k.lathe([[R * 0.9, threadTo - 0.5], [R * 0.95, threadTo, 0.2], [R * 0.95, mid - 6], [R, mid - 5.4, 0.3], [R, mid - 0.6, 0.6],
    [rod * 1.9, mid, 0.3],
    [rod * 1.9, mid - 0.4]], body, { bevel: 0.2 });
  k.lathe([[rod * 1.9, mid - 0.5], [rod * 1.7, mid + 0.9, 0.3], [rod + 0.02, mid + 0.7]], ['rubber', '#141416'], { bevel: 0.2 });
  if (k.near) k.lathe([[R * 0.99, mid - 3.6], [R + 0.05, mid - 3.5, 0.1], [R + 0.05, mid - 2.4, 0.1], [R * 0.99, mid - 2.3]], accent,
    { bevel: 0.05 });
  neck(-1); ring(); coil();
  k.moves('slide', () => {
    k.rod(rod, mid - min((entry?.spec?.travel ?? 20) * 0.5, mid - back - 5), h - e * 1.3, 'chrome', { bevel: 0.3 });
    bumper(); cup(); neck(1);
  });

  // moulded eyes, glass in nylon, screwed on
  function neck(way) {
    const at = way * h, stuff = ['nylon-glass', '#1d1e21'], N = way > 0 ? rod * 1.55 : R * 0.66; ballEye(k, s, at, way, stuff);
    const from = way > 0 ? upper + c.wire * 0.7 : -h + e * 0.82, to = way > 0 ? h - e * 0.82 : back + 0.2;
    k.lathe(way > 0 ? [[N, from - 0.3], [N, to - 1, 0.6], [N * 0.8, to + 0.5]] : [[N * 0.85, from - 0.5], [N, from + 1, 0.6], [N, to]],
      stuff, { bevel: 0.2 });
  }

  // the ring that sets how much the spring is squeezed: slots for a hook wrench, clamped by one screw
  function ring() {
    const n = 8, lo = a - c.wire * 1.0, slots = Array.from({ length: n }, (_, i) => {
      const t = (TAU * i) / n, g = 0.16;
      return [[seatR, t - PI / n], [seatR, t - g, 0.3], [seatR - 1.5, t - g * 0.8, 0.3], [seatR - 1.5, t + g * 0.8, 0.3],
        [seatR, t + g, 0.3]].flatMap(([q, w, f], j) => (j === 0 ? Array.from({ length: k.fine(4, 1) },
          (_, m) => [q * cos(w - PI / n + g + ((PI * 2) / n - 2 * g) * ((m + 1) / (k.fine(4, 1) + 1))),
          q * sin(w - PI / n + g + ((PI * 2) / n - 2 * g) * ((m + 1) / (k.fine(4, 1) + 1)))]) : [[q * cos(w), q * sin(w),
            ...(f ? [f] : [])]]));
    }).flat();
    k.prism([slots, circle(R - 0.1, k.round(R))], lo, lower, accent, { bevel: k.fine(0.25, 0), corner: k.fine(0.15, 0), crease: 26 });
    k.lathe([[C - c.wire * 0.5 - 0.15, lower - 0.2], [C - c.wire * 0.5 - 0.15, lower + 1.6, 0.4], [R + 0.05, lower + 1.6]], accent,
      { bevel: 0.2 });
  }

  function coil() {
    const all = c.turns, { per, sides } = fineness(k, all, c.wire), n = 2 * ceil((all * per) / 2), r = c.wire / 2, y0 = lower, y1 = upper,
      shut = c.wire * 1.03, open = (t) => smooth((min(t, all - t) - 0.55) / 0.5), start = y0 + r * 0.7, points = [];
      let free = 0, y = start;
    for (let i = 0; i < n; i++) free += (open(((i + 0.5) / n) * all) * all) / n;
    const pitch = (y1 - y0 - 2 * r * 0.7 - shut * (all - free)) / free;
    for (let i = 0; i <= n; i++) { points.push(onCoil(C, (i / n) * all * TAU, y)); const o = open(((i + 0.5) / n) * all);
      y += ((shut * (1 - o) + pitch * o) * all) / n; }
    wire(k, points, r, red, { sides, up: [0, 1, 0], ground: { y: y0, way: -1 }, ends: [true, false], part: [0, n / 2] });
    wire(k, points, r, red, { sides, up: [0, 1, 0], ground: { y: y1, way: 1 }, ends: [false, true], part: [n / 2, n] });
  }

  function bumper() {
    const at = min(mid + 9, upper - 7), n = 3, line = [[rod, at]];
    for (let i = 0; i < n; i++) line.push([rod * 1.9, at + 0.4 + i * 2, 0.6], [rod * 1.9, at + 1.6 + i * 2, 0.6],
      [rod * 1.45, at + 2 + i * 2, 0.2]);
    line.push([rod, at + 6.4]); k.lathe(k.near ? line : [[rod, at], [rod * 1.85, at + 0.4], [rod * 1.85, at + 6], [rod, at + 6.4]],
      ['polyurethane', '#d8d2c0'], { bevel: 0.2, n: k.fine(20, 8) });
  }

  function cup() {
    const t = c.wire * 0.75; k.lathe([[rod, upper - 1.5], [C - c.wire * 0.5 - 0.2, upper - 1.5, 0.5], [C - c.wire * 0.5 - 0.2, upper],
      [seatR, upper, 0.4],
      [seatR, upper + t * 0.8, 0.6], [C * 0.7, upper + t, 0.5], [rod * 1.5, upper + t + 0.6, 0.3], [rod, upper + t + 0.6]], accent,
        { bevel: 0.3, n: k.fine(40, 18) });
  }
}
