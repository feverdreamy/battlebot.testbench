// What the display models of rolling.js share: how round a turned thing is, metals by the catalogue's names, etched print, and rings that are
// slit and pulled together by screws (collars, couplings).
import { clamp } from './kit.js';
import { metric, screw } from './bits.js';
import { stuffForLook } from './stuff.js';

const { PI, acos, asin, cos, hypot, max, min, round, sin, sqrt } = Math;

/** Ground and lapped: races, dowels, hardened bar. Mirrors the hall with the finest of lines */
export const GROUND = { stuff: 'chrome', colour: '#d3d5d9', gloss: -0.42 };
/** Etched or laser marked on bright steel, and on bright aluminium */
export const ETCHED = ['ink', '#3c3f45'];

/** Sides of something turned, for somebody who holds it in their hand. With 64 a wheel of 250 mm is 0.15 mm off, which nobody sees */
export const sides = (k, r) => (k.near ? clamp(2 * round(k.round(r) * 0.62), 16, 64) : k.round(r));

/** What a machined part is made of, from the catalogue's word for its look and the owner's colour */
export function machined(look, colour = null, fallback = 'aluminium') {
  const name = look ?? fallback, stuff = stuffForLook(name, colour);
  if (colour) return [/steel|titanium|iron|tungsten|chrome/.test(name) ? 'paint' : stuff, colour];
  return stuff === 'steel' ? 'steel-turned' : stuff;
}

/*
 * k.prism, with one care more. A bevel pulls the outline of the face inwards; where a corner that sticks out is rounded less than the bevel is wide,
 * the outline then crosses itself and the face is filled wrongly, right over its holes. So such corners get at least the width of the bevel
 */
export function solid(k, outlines, a, b, stuff, options = {}) {
  const loops = typeof outlines[0][0] === 'number' ? [outlines] : outlines, { bevel = 0.2, caps = [true, true] } = options,
    wide = max(...[bevel].flat().concat(bevel).slice(0, 2).map((w, i) => (caps[i] ? min(w, (b - a) * 0.42) : 0)));
  k.prism([wide > 0 ? softened(loops[0], wide) : loops[0], ...loops.slice(1)], a, b, stuff, options);
}

function softened(loop, wide) {
  const n = loop.length, cross = (p, q, r) => (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  let area = 0; for (let i = 0; i < n; i++) { const [p, q] = [loop[i], loop[(i + 1) % n]]; area += p[0] * q[1] - q[0] * p[1]; }
  return loop.map((q, i) => (q[2] < wide && cross(loop[(i + n - 1) % n], q, loop[(i + 1) % n]) * area > 0 ? [q[0], q[1], wide] : q));
}

/** A frame on a face that looks along the shaft, at y; way 1 or -1. Up is +Z */
export const onFace = (k, y, way, draw) => k.on({ at: [0, y, 0], out: [0, way, 0], up: [0, 0, 1] }, draw);

/** Two lines of print on a ring, upright above and below. Leaves out what would be too small to read */
export function ringPrint(k, y, way, r, wide, above, below, { stuff = ETCHED, most = 1.5, least = 0.45, how = 'ink' } = {}) {
  const size = min(most, wide * 0.5); if (!k.near || size < least) return;
  onFace(k, y, way, () => {
    if (above) k.arcText(above, stuff, { r, size, space: size * 0.1, fit: 150, how });
    if (below) k.arcText(below, stuff, { r, size, space: size * 0.1, angle: -90, inside: true, fit: 150, how });
  });
}

/** Print along a shaft or tube of radius r that runs along Y, on its +Z side unless `turn` (degrees about Y) says otherwise */
export function alongPrint(k, text, y, r, stuff, { size, turn = 0, how = 'ink', fit = 0 }) {
  k.turned('y', turn, () => k.on({ at: [0, y, r], out: [0, 0, 1], up: [-1, 0, 0] }, () => k.text(text, stuff, { size, roll: r, how, fit })));
}

/** A concave corner between a shaft or boss of radius r and the face it stands on, at y. way: 1 when it stands up */
export function fillet(k, r, y, f, stuff, way = 1) {
  if (!k.near || f < 0.2) return;
  const line = Array.from({ length: 4 }, (_, i) => { const a = (i / 3) * (PI / 2); return [r + f - f * sin(a), y + way * (f - f * cos(a))]; });
  k.lathe(way > 0 ? line : line.reverse(), stuff, { crease: 80, bevel: 0, n: min(48, sides(k, r)) });
}

/** Flat grinding or a sawn end: straight marks, where a turned end has rings */
export const sawnEnd = (k, outline, y, way, stuff) => solid(k, outline, way > 0 ? y - 0.4 : y, way > 0 ? y : y + 0.4, stuff,
  { bevel: 0.12, face: 'milled', caps: [way < 0, way > 0] });

// ---------------------------------------------------------------------------------------------------------------

/*
 * The largest cap screw that fits across the slit of a ring from ri to ro, `long` mm along the shaft: its thread beside the bore, its head
 * under the outside. → { size, m, z: how far from the shaft its middle is, seat: how far from the slit the head sits,
 *   rb: radius of the counterbore }
 */
export function clampScrew(ri, ro, long, slit) {
  let best = null;
  for (const size of [1, 1.6, 2, 2.5, 3, 4, 5, 6, 8, 10, 12]) {
    // the counterbore has to stay out of the bore, or the shaft would see the screw
    const m = metric(size), hr = m.cap[0] / 2, rb = hr * 1.08 + 0.1, seat = slit / 2 + size * 0.62, wall = min(0.4, ri * 0.06),
      z = max(ri + size * 0.55 + min(0.5, ri * 0.1), rb + sqrt(max(0, (ri + wall) ** 2 - seat * seat))), fit = { size, m, z, seat, rb };
    if (!best || (hypot(seat + m.cap[1], z + hr) < ro && fit.rb < long / 2 - 0.25 && z + fit.rb < ro - 0.12)) best = fit;
  }
  best.rb = min(best.rb, max(best.size * 0.6, ro - 0.12 - best.z), long / 2 - 0.1);
  return best;
}

/*
 * A ring round the shaft from y0 to y1, slit at +Z and pulled together by cap screws across the slit. Each head sits in a counterbore that
 * breaks out of the round outside, which is what makes a clamp collar look like one.
 *   bevel: [at y0, at y1] · screws: { ...clampScrew(), at: [y, …] } · inner: what the bore and the ends are made of, if not the same
 */
export function clampRing(k, { ri, ro, y0, y1, slit, bevel = [0.3, 0.3], screws, stuff, screwStuff = 'black-oxide' }) {
  const open = asin(slit / 2 / ro), [c0, c1] = bevel, deg = 180 / PI, n = sides(k, ro), { z, rb, seat, size } = screws,
    soft = min(0.25, (ro - ri) * 0.08);
  k.lathe([[ro, y1 - c1, 0], [ro - c1, y1, 0], [ri, y1, soft], [ri, y0, soft], [ro - c0, y0, 0], [ro, y0 + c0, 0]], stuff,
    { from: 90 + open * deg, to: 450 - open * deg, caps: false, inside: true, n });
  outside(); slitFaces();
  for (const y of screws.at) {
    counterbore(y);
    k.shade(0.75, () => k.rod(size / 2, -seat, seat, screwStuff, { axis: 'x', u: y, v: z, bevel: 0, n: k.fine(14, 6), ends: [false, false] }));
    screw(k, size, { at: [seat, y, z], out: [1, 0, 0], stuff: screwStuff });
  }

  // angles run from +Z towards +X. The wall is drawn in strips that leave the counterbores out
  function outside() {
    const from = acos(min(1, (z + rb) / ro)), to = acos(max(-1, (z - rb) / ro)), fine = k.fine(14, 6), at = [], step = (2 * PI) / n;
    for (let a = open; a < from - step * 0.3; a += step) at.push(a);
    for (let i = 0; i <= fine; i++) at.push(acos(clamp((z + rb * cos((PI * i) / fine)) / ro, -1, 1)));
    for (let a = to + step * 0.6; a < 2 * PI - open - step * 0.3; a += step) at.push(a);
    at.push(2 * PI - open);
    const deep = (a) => (a > PI ? 0 : sqrt(max(0, rb * rb - (ro * cos(a) - z) ** 2)));
    k.start(stuff, at.length * 4 * (screws.at.length + 1), at.length * 2 * (screws.at.length + 1));
    const corner = (a, y, edge) => k.corner(ro * sin(a), y, ro * cos(a), sin(a), 0, cos(a), a * ro, y, cos(a), 0, -sin(a), edge);
    for (let i = 0; i + 1 < at.length; i++) {
      const [a, b] = [at[i], at[i + 1]], hit = a >= from - 1e-6 && b <= to + 1e-6, lines = (t) => [y0 + c0, ...(hit ? screws.at.flatMap(
        (y) => [y - deep(t), y + deep(t)]) : []), y1 - c1], A = lines(a), B = lines(b);
      for (let j = 0; j < A.length; j += 2) {
        const e = (q) => (q === 0 || q === A.length - 1 ? 0 : 0.8), p = [corner(a, A[j], e(j)), corner(b, B[j], e(j)),
          corner(b, B[j + 1], e(j + 1)), corner(a, A[j + 1], e(j + 1))];
        k.tri(p[0], p[1], p[2]); k.tri(p[0], p[2], p[3]);
      }
    }
  }

  function counterbore(y) {
    const m = k.fine(26, 10);
    k.start(stuff, (m + 1) * 2, m * 2);
    const first = k.pile.n;
    for (let i = 0; i <= m; i++) {
      const a = (2 * PI * i) / m, c = cos(a), s = sin(a), w = z + rb * s;
      for (const [x, edge] of [[seat, 0], [sqrt(max(0, ro * ro - w * w)), 0.8]]) k.corner(x, y + rb * c, w, 0, -c, -s, a * rb, x, 0, -s, c, edge);
    }
    for (let i = 0; i < m; i++) { const a = first + i * 2; k.tri(a, a + 1, a + 3); k.tri(a, a + 3, a + 2); }
    k.shade(0.8, () => k.on({ at: [seat, y, z], out: [1, 0, 0] }, () => k.rod(rb, -0.2, 0, stuff, { bevel: 0, n: m, ends: [false, true] })));
  }

  function slitFaces() {
    const outline = [[ri, y0], [ro - c0, y0], [ro, y0 + c0], [ro, y1 - c1], [ro - c1, y1], [ri, y1]];
    k.shade(0.6, () => {
      for (const side of [1, -1]) {
        const s = side * sin(open), c = cos(open); k.start(stuff, 6, 4);
        const p = outline.map(([r, y]) => k.corner(r * s, y, r * c, -side * c, 0, sin(open), r, y, 0, 1, 0));
        for (let i = 1; i < 5; i++) if (side > 0) k.tri(p[0], p[i + 1], p[i]); else k.tri(p[0], p[i], p[i + 1]);
      }
    });
  }
}
