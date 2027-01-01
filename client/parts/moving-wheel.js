// What every wheel with teeth or ribs has in common: the ring of teeth, and what carries it (web, spokes, hub, boss, lettering).
// Used by moving.js (pulleys), moving-teeth.js (sprockets, gears) and moving-loops.js. Lengths in mm, the axis is local Y.
//
//   toothed(k, { tooth, count, lo, hi, inner, … })     the ring: one tooth, set down `count` times. → how many corners its inside has
//   carrier(k, s, { from, root, sides, lo, hi, … })     everything within: solid with a turned recess, or spokes, with or without a boss
//   plate(k, { ro, holes, lo, hi, … })                  a flat plate with smooth holes in it
//   spun(k, profile, stuff)                             a lathe that keeps the order of its points: what is on their left is metal
import { Earcut } from 'three/src/extras/Earcut.js';
import { circle } from './kit.js';
import { hole } from './bits.js';
import { PATTERN, STUFF, stuffForLook, stuffOf } from './stuff.js';

const { PI, abs, ceil, cos, floor, hypot, max, min, sin, tan, round } = Math, TAU = 2 * PI;
// (round, round, along) → x, z, y, as kit.js has it for the axis y
const UP = [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0];
export const standing = (k, draw) => k.within(UP, draw, 'z');
export const polar = (r, a) => [r * cos(a), r * sin(a)];

// ---------------------------------------------------------------------------------------------------------------
// Outlines whose corners know which way they face: [x, y, nx, ny, edge]

/** An open run of points, smooth all the way. The material is on the left */
export const facing = (points) => points.map((p, i) => {
  const a = points[max(0, i - 1)], b = points[min(points.length - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [p[0], p[1], (b[1] - a[1]) / l, (a[0] - b[0]) / l, p[2] ?? 0];
});
/** The same run on the other side of the x axis, walked the other way */
export const mirrored = (run) => run.map(([x, y, nx, ny, e]) => [x, -y, nx, -ny, e]).reverse();
/** A closed loop, smooth everywhere */
const round_ = (points) => points.map((p, i) => {
  const n = points.length, a = points[(i + n - 1) % n], b = points[(i + 1) % n], l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [p[0], p[1], (b[1] - a[1]) / l, (a[0] - b[0]) / l];
});

/** Corners that carry a radius as a third number become arcs of `steps` */
export function filleted(points, steps = 4) {
  const n = points.length, out = [];
  points.forEach((b, i) => {
    if (!(b[2] > 0)) { out.push([b[0], b[1]]); return; }
    const a = points[(i + n - 1) % n], c = points[(i + 1) % n], u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]],
      lu = hypot(...u), lv = hypot(...v), cosine = (u[0] * v[0] + u[1] * v[1]) / (lu * lv), half = Math.acos(max(-1, min(1, cosine))) / 2,
      back = min(b[2] / tan(half), lu * 0.48, lv * 0.48), p = [b[0] + (u[0] / lu) * back, b[1] + (u[1] / lu) * back],
      q = [b[0] + (v[0] / lv) * back, b[1] + (v[1] / lv) * back];
    for (let j = 0; j <= steps; j++) {                       // a parabola is as good as an arc at this size
      const t = j / steps, s = 1 - t;
      out.push([s * s * p[0] + 2 * s * t * b[0] + t * t * q[0], s * s * p[1] + 2 * s * t * b[1] + t * t * q[1]]);
    }
  });
  return out;
}

/** Openings between `count` straight spokes, as core/catalog/forms has them, with the round corners a cutter leaves */
function pockets(count, ro, ri, spoke, r, n, steps) {
  return Array.from({ length: count }, (_, i) => {
    const mid = (TAU * (i + 0.5)) / count, half = PI / count, go = half - Math.asin(min(0.95, spoke / 2 / ro)),
      gi = half - Math.asin(min(0.95, spoke / 2 / ri)), out = [];
    const arc = (R, from, to, c) => {
      const free = min(0.4, (c * 1.15) / (R * abs(to - from)));     // no corner of the arc where the round of the pocket is
      for (let j = 0; j <= n; j++) {
        const t = j === 0 ? 0 : j === n ? 1 : free + ((1 - 2 * free) * (j - 1)) / max(1, n - 2);
        out.push([...polar(R, mid + from + (to - from) * t), ...(j === 0 || j === n ? [c] : [])]);
      }
    };
    arc(ro, -go, go, r);
    // many spokes, or a small hub: they meet before they reach it, and the pocket ends in a corner
    const meet = spoke / 2 / Math.sin(half); if (meet > ri * 0.94) out.push([...polar(max(meet, ri) + r * 0.3, mid), r * 0.7]);
    else arc(ri, gi, -gi, min(r, gi * ri * 0.8));
    return filleted(out, steps);
  });
}

// ---------------------------------------------------------------------------------------------------------------

/*
 * tooth: from half a pitch before to half a pitch behind the middle of one tooth, x outward. The last point is the first of the next one
 *   inner: radius where the ring ends and its carrier begins · phase: angle of the first tooth
 *   cone: { from, to, deep, bend } the blank was turned: beyond `from` the teeth get narrower towards both faces, by `deep` at `to`
 *   bevel: broken edges all along · face: what the end faces are made of · heat: { from, to, colour } what hardening left on them
 */
export function toothed(k, { tooth, count, phase = 0, lo, hi, inner, cone = null, bevel = 0, stuff, face = stuff, heat = null }) {
  const n = tooth.length, b = min(bevel, (hi - lo) * 0.2), m = max(1, ceil(k.round(inner) / count)), sides = m * count,
    edged = b > 0 || cone;
  // each corner of the tooth: where it is on the face, how deep below the face its wall begins, which way the cone looks there
  const line = tooth.map(([x, y, nx, ny, edge = 0]) => {
    const r = hypot(x, y), on = cone && r > cone.from + 1e-6;
    if (!on) return { x, y, nx, ny, edge, fx: x - nx * b, fy: y - ny * b, deep: b };
    const t = (r - cone.from) / (cone.to - cone.from), bend = cone.bend ?? 1, f = cone.from / r,
      lean = (cone.deep * bend * max(0.05, t) ** (bend - 1)) / (cone.to - cone.from), l = hypot(lean, 1);
    return { x, y, nx, ny, edge, fx: x * f, fy: y * f, deep: max(b, cone.deep * t ** bend), cx: (x / r) * (lean / l),
      cy: (y / r) * (lean / l),
      cz: 1 / l };
  });
  let long = 0; line.forEach((p, i) => { if (i) long += hypot(p.x - line[i - 1].x, p.y - line[i - 1].y); p.s = long; });
  const next = polar(1, TAU / count), first = line[0], step = long + hypot(first.x * next[0] - first.y * next[1] - line[n - 1].x,
    first.x * next[1] + first.y * next[0] - line[n - 1].y);

  standing(k, () => {
    const pen = k.pen(stuff), total = n * count + 1, rows = edged ? 6 : 2;
    k.start(pen, total * rows, total * rows * 2);
    // rows of corners: [on the face?, height, which normal: 'cone' where there is one]
    const row = (kind, side) => {
      const at = k.pile.n, h = side > 0 ? hi : lo;
      for (let i = 0; i < total; i++) {
        const p = line[i % n], a = phase + (TAU * floor(i / n)) / count, c = cos(a), s = sin(a), face_ = kind === 'face',
          x = face_ ? p.fx : p.x, y = face_ ? p.fy : p.y, z = face_ ? h : h - side * p.deep, along = floor(i / n) * step + p.s;
        let [nx, ny, nz] = [p.nx, p.ny, 0];
        if (kind !== 'wall' && p.cz) [nx, ny, nz] = [p.cx, p.cy, p.cz * side]; else if (face_) [nx, ny, nz] = [0, 0, side];
        k.corner(x * c - y * s, x * s + y * c, z, nx * c - ny * s, nx * s + ny * c, nz, z, along, 0, 0, 1,
          max(p.edge, kind === 'edge' ? 0.45 : 0));
      }
      return at;
    };
    const join = (p, q) => {
      for (let i = 0; i + 1 < total; i++) { k.tri(p + i, p + i + 1, q + i + 1); k.tri(p + i, q + i + 1, q + i); }
    };
    if (edged) join(row('face', -1), row('edge', -1));
    join(row('wall', -1), row('wall', 1));
    if (edged) join(row('edge', 1), row('face', 1));
    faces();
  });
  // from further off nobody sees that a ring of fewer corners lies in this one
  return k.near || sides < 60 ? sides : round(sides / ceil(sides / 40));

  // One sector of the face is cut into triangles once and laid down for every tooth
  function faces() {
    const xy = line.map((p) => (edged ? [p.fx, p.fy] : [p.x, p.y])), end = edged ? [first.fx, first.fy] : [first.x, first.y];
    xy.push([end[0] * next[0] - end[1] * next[1], end[0] * next[1] + end[1] * next[0]]);
    // the inside has its corners where a lathe of `sides` has them, wherever the teeth stand
    for (let j = m; j >= 0; j--) xy.push(polar(inner, -phase + (TAU * j) / sides));
    const t = Earcut.triangulate(xy.flat()), base = k.pen(face), metal = STUFF[Object.keys(STUFF)[base.id]].metal > 0.5,
      pen = metal && !base.pattern ? { ...base, pattern: PATTERN.turned } : base, hot = heat && stuffOf('steel', heat.colour).tint;
    k.start(pen, xy.length * count * 2, (t.length / 3) * count * 2);
    const tints = xy.map(([x, y]) => {
      if (!hot) return null; const f = max(0, min(1, (hypot(x, y) - heat.from) / (heat.to - heat.from)));
      return { ...pen, tint: pen.tint.map((v, i) => v + (hot[i] - v) * f) };
    });
    for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
      const a = phase + (TAU * i) / count, c = cos(a), s = sin(a), at = k.pile.n;
      xy.forEach(([x, y], j) => {
        const X = x * c - y * s, Y = x * s + y * c; if (tints[j]) k.now = tints[j];
        k.corner(X, Y, side > 0 ? hi : lo, 0, 0, side, X, Y, 1, 0, 0);
      });
      for (let q = 0; q < t.length; q += 3) if (side > 0) k.tri(at + t[q], at + t[q + 1], at + t[q + 2]);
      else k.tri(at + t[q], at + t[q + 2], at + t[q + 1]);
    }
  }
}

/** A flat plate: its round outside runs on into something else; its holes are smooth loops with broken edges */
export function plate(k, { ro, sides, holes, lo, hi, bevel = 0.3, stuff, face = 'turned' }) {
  const b = k.near ? min(bevel, (hi - lo) * 0.3) : 0, loops = holes.map((h) => round_([...h].reverse()));
  standing(k, () => {
    const pen = k.pen(stuff);
    for (const loop of loops) {
      const across = loop.length + 1, rows = b ? [[b, lo, -1, 0], [b * 0.29, lo + b * 0.29, -0.707, 0.6], [0, lo + b, 0, 0],
        [0, hi - b, 0, 0], [b * 0.29, hi - b * 0.29, 0.707, 0.6], [b, hi, 1, 0]] : [[0, lo, 0, 0], [0, hi, 0, 0]];
      k.start(pen, across * rows.length, across * rows.length * 2); const at = k.pile.n; let s = 0;
      for (const [out, h, way, edge] of rows) loop.concat([loop[0]]).forEach(([x, y, nx, ny], i) => {
        const p = loop[(i + loop.length - 1) % loop.length], flat = Math.sqrt(1 - way * way); s = i ? s + hypot(x - p[0], y - p[1]) : 0;
        k.corner(x - nx * out, y - ny * out, h, nx * flat, ny * flat, way, s, h, -ny, nx, 0, edge);
      });
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < across; i++) {
        const p = at + j * across + i; k.tri(p, p + 1, p + across + 1); k.tri(p, p + across + 1, p + across);
      }
    }
    const flat = circle(ro, sides).flat(), starts = [];
    for (const loop of loops) { starts.push(flat.length / 2); for (const [x, y, nx, ny] of loop) flat.push(x - nx * b, y - ny * b); }
    const t = Earcut.triangulate(flat, starts), top = face === 'turned' && !pen.pattern ? { ...pen, pattern: PATTERN.turned } : pen;
    k.start(top, flat.length, (t.length / 3) * 2);
    for (const side of [-1, 1]) {
      const at = k.pile.n; for (let q = 0; q < flat.length; q += 2) k.corner(flat[q], flat[q + 1], side > 0 ? hi : lo, 0, 0, side,
        flat[q],
        flat[q + 1], 1, 0, 0);
      for (let q = 0; q < t.length; q += 3) if (side > 0) k.tri(at + t[q], at + t[q + 1], at + t[q + 2]);
      else k.tri(at + t[q], at + t[q + 2], at + t[q + 1]);
    }
  });
}

/** Turned, [[radius, along, corner radius?], …] in the order given: the metal lies to the left of the line */
export function spun(k, profile, stuff, more = {}) {
  const line = [[0, profile[0][1]], ...profile, [0, profile.at(-1)[1]]]; let area = 0;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) area += line[j][0] * line[i][1] - line[i][0] * line[j][1];
  k.lathe(profile, stuff, { inside: area < 0, ...more });
}

// ---------------------------------------------------------------------------------------------------------------

/** What a wheel is made of, and what its teeth are when somebody had it painted */
export function metalOf(s, plain = 'steel') {
  const look = s.look ?? plain, stuff = stuffForLook(look, null);
  if (!s.colour) return { main: stuff, teeth: stuff };
  if (['aluminium', 'titanium', 'magnesium'].includes(stuff)) return { main: ['anodised', s.colour], teeth: ['anodised', s.colour] };
  return STUFF[stuff].metal > 0.5 ? { main: ['powder', s.colour], teeth: stuff } : { main: [stuff, s.colour], teeth: [stuff, s.colour] };
}
export const plainName = (stuff) => (typeof stuff === 'string' ? stuff : Array.isArray(stuff) ? stuff[0] : stuff.stuff);

/*
 * What carries a ring of teeth, with the sizes of `web` and `bossPieces` in core/catalog/forms/drivetrain.js.
 *   from: where the ring ends · root: foot of the teeth · sides: corners round · flat: spokes as thick as the rim (a plate, as
 *     sprockets are)
 *   legend: [what it says, what it says below] · skirt: how far down its outside goes · room: is there a flange over the outside of the
 *     face
 *   raw: what the blank was made of, for the floor of the recess, where no tool has been
 */
export function carrier(k, s, { from, root, sides, lo, hi, stuff, flat = false, legend = [], room = root * 0.98, reach = root * 0.86,
  skirt = 0,
  raw = null }) {
  const bore = s.bore / 2, bossR = s.boss ? s.boss / 2 : 0, h = (hi - lo) / 2, rim = root * 0.86, hub = max(bossR * 1.05, bore + 4),
    open = s.cutouts && root - bore > 8 && rim - hub >= 5, soft = min(0.4, (from - bore) * 0.12), n = k.round(bore);
  if (!open) solid(); else { spokes(); if (bossR) boss(k, s, { hi, floor: hi, from, mid: (lo + hi) / 2, stuff }); }

  function spokes() {
    const spoke = max(3, root * 0.16), corner = min(5, (rim - hub) * 0.3, spoke * 0.8), steps = k.fine(4, 2),
      holes = (ro, ri) => pockets(s.cutouts, ro, ri, spoke, corner, k.fine(9, 4), steps);
    if (flat) {
      plate(k, { ro: from, sides, holes: [circle(bore, n), ...holes(rim, hub)], lo, hi, bevel: min(0.45, h * 0.3), stuff });
      write((rim + room) / 2, room - rim, hi, 1); write((rim + room) / 2, room - rim, lo, -1); return;
    }
    // rim and hub stand proud of a thinner web, and the cutter that made the pockets left a small step at both
    const web = h * min(0.62, max(0.36, 5 / h)), step = min(0.5, corner * 0.2), mid = (lo + hi) / 2;
    for (const way of [1, -1]) {
      const y = way > 0 ? hi : lo, at = mid + way * web, order = (line) => (way > 0 ? line : line.reverse());
      spun(k, order([[from, y], [rim, y, soft], [rim, at + way * 0.8, 0], [rim - 0.8, at, 0]]), stuff,
        { bevel: 0.3, n: sides, crease: 50 });
      const top = way > 0 && bossR ? bossR - 0.2 : bore;
      spun(k, order([[hub + 0.8, at, 0], [hub, at + way * 0.8, 0], [hub, y, soft], [top, y, top === bore ? soft : 0],
        ...(top === bore ? [[bore, mid]] : [])]), stuff, { bevel: 0.3, crease: 50 });
    }
    plate(k, { ro: rim, sides, holes: [circle(hub, sides), ...holes(rim - step - 0.8, hub + step + 0.8)], lo: mid - web, hi: mid + web,
      bevel: 0.4, stuff });
    write((rim + room) / 2, room - rim, hi, 1); write((rim + room) / 2, room - rim, lo, -1);
  }

  // Turned from the bar. Where there is room its faces are relieved, so that only rim and hub touch what lies against them
  function solid() {
    const core = bossR ? bossR + 0.8 : bore + max(2, bore * 0.32), rimAt = min(from, reach), wide = rimAt - core, mid = (lo + hi) / 2,
      deep = wide > 2.6 ? min(3, h * 0.22, wide * 0.3) : 0, slope = min(deep * 0.6, wide * 0.2);
    for (const way of [1, -1]) {
      const y = way > 0 ? hi : lo, floor_ = y - way * deep, carries = way > 0 && bossR,
        line = [...(skirt ? [[from, y - way * skirt]] : []), [from, y, skirt ? 0.25 : 0]];
      if (deep) line.push([rimAt - 0.01, y, 0.3], [rimAt - slope, floor_, deep * 0.4]);
      if (carries) line.push([bossR - 0.2, floor_]);
      else {
        if (deep) line.push([core + slope, floor_, deep * 0.4], [core, y, 0.3]);
        line.push([bore, y, soft], [bore, mid]);
        const a = deep ? core + slope : bore + soft + 0.3, b = deep ? rimAt - slope : min(room, from) - 0.4;
        write((a + b) / 2, b - a, floor_, way);
      }
      // a forged blank keeps its dark skin at the bottom of the recess
      if (raw && deep > 0.8 && !carries && wide > 7) {
        const a = rimAt - slope * 0.7, b = core + slope * 0.7, y1 = y - way * deep * 0.7, i = line.findIndex((p) => p[0] < a),
          j = line.findIndex((p) => p[0] < b + 0.01),
          put = (part, what) => spun(k, way > 0 ? part : part.reverse(), what, { bevel: 0.25, n: sides, crease: 35 });
        put([...line.slice(0, i), [a, y1]], stuff); put([[a, y1], line[i], line[i + 1], [b, y1]], raw);
        put([[b, y1], ...line.slice(j)], stuff);
      } else spun(k, way > 0 ? line : line.reverse(), stuff, { bevel: 0.25, n: sides, crease: 35 });
      if (carries) boss(k, s, { hi, floor: floor_, from, mid, stuff });
    }
  }

  // Round the axis, engraved by a laser or a stamp
  function write(r, wide, y, way) {
    const size = min(k.near ? 2.2 : 3, wide * 0.42, r * 0.3); if (size < 0.55 || !legend.length) return;
    const dark = plainName(stuff), how = STUFF[dark].metal > 0.5 && dark !== 'powder' && dark !== 'steel-scale' ? 'engraved' : 'ink',
      ink = how === 'engraved' ? stuff : ['ink', ['nylon', 'uhmw', 'wood'].includes(dark) ? '#4c4d52' : '#9b9da1'];
    k.on({ at: [0, y, 0], out: [0, way, 0], up: [0, 0, 1] }, () => {
      const [first, second] = legend, one = r * TAU > (first.length + (second?.length ?? 0) + 6) * size * 1.05;
      if (first) k.arcText(first, ink, { r, size, how, bold: true, space: size * 0.12, fit: one ? 150 : 200 });
      if (second && one) k.arcText(second, ink, { r, size, how, bold: true, angle: -90, inside: true, space: size * 0.12, fit: 150 });
    });
  }
}

/*
 * The boss on the +Y side with its two set screws. hi: the face it stands on · floor: where that face has been turned down to · mid:
 * how far in
 */
export function boss(k, s, { hi, floor: foot, from, mid, stuff }) {
  const R = s.boss / 2, bore = s.bore / 2, to = hi + s.bossL, y = hi + s.bossL / 2, m = min(s.boss * 0.32, max(1.6, s.bossL * 0.52)),
    cove = min(0.6, (from - R) * 0.3), soft = min(0.4, (R - bore) * 0.14);
  spun(k, [...(cove > 0.1 ? [[R + cove, foot, 0]] : []), [R, foot + max(0, cove), 0], [R, to, soft + 0.1], [bore, to, soft], [bore, mid]],
    stuff, { bevel: 0.3, crease: 50 });
  for (const [x, z] of [[0, 1], [1, 0]]) hole(k, m, { at: [x * R, y, z * R], out: [x, 0, z], up: [0, 1, 0], wrap: R, stuff,
    sink: min(0.25, m * 0.08), grub: true });
}
