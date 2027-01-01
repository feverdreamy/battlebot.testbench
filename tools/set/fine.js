// The catalogue draws every part with at most 900 triangles, because a thousand of them fly about in a fight. This draws the
// same parts for the eye: the same code of the catalogue with a finer hand (round things rounder, pipes smoother), and a few
// that people look at closely made anew: windings one can count, balls in their cage, a plug with the shape of the real plug.
//   drawFine(id, hand) → { v, i, tints } in mm.   hand: how much finer, 1 = like the catalogue
import { COMPONENTS } from '../../core/index.js';
import { wasm } from '../../core/geometry.js';
import { FORMS } from '../../core/catalog/forms/index.js';
import { Kit, circle, tintsOf } from '../../core/catalog/kit.js';

const { PI, cos, sin, hypot, atan2, abs, max, min, ceil, round } = Math, TURN = 2 * PI;

// How many corners a round thing gets so that they cannot be seen
const corners = (r, hand) => max(16, min(28 * hand, ceil(PI / Math.acos(max(0.5, 1 - 0.05 / hand / max(r, 0.4))) / 2) * 2));

// Is this outline a circle that was drawn with few corners? Nuts (six corners) and squares stay what they are.
function roundOf(loop) {
  const n = loop.length; if (n < 4 || n === 6) return null;
  const x = loop.reduce((s, p) => s + p[0], 0) / n, y = loop.reduce((s, p) => s + p[1], 0) / n, r = hypot(loop[0][0] - x, loop[0][1] - y);
  if (loop.some((p) => abs(hypot(p[0] - x, p[1] - y) - r) > r * 0.004)) return null;
  const first = atan2(loop[0][1] - y, loop[0][0] - x), step = hypot(loop[1][0] - loop[0][0], loop[1][1] - loop[0][1]);
  if (loop.some((p, k) => { const q = loop[(k + 1) % n]; return abs(hypot(q[0] - p[0], q[1] - p[1]) - step) > step * 0.02; })) return null;
  return n === 4 && abs(first) > 0.01 ? null : { x, y, r, first };
}

// Arcs around the middle that were drawn as a few straight lines get the points in between
function finer(loop, hand) {
  const c = roundOf(loop); if (c) return circle(c.r, corners(c.r, hand), c.x, c.y, c.first);
  return loop.flatMap((p, k) => {
    const q = loop[(k + 1) % loop.length], r = hypot(...p), a = atan2(p[1], p[0]); let d = atan2(q[1], q[0]) - a; d -= TURN * round(d / TURN);
    if (r < 1 || abs(hypot(...q) - r) > r * 0.002 || abs(d) > 0.8 || abs(d) < 0.04) return [p];
    const n = max(1, ceil((abs(d) / TURN) * corners(r, hand)));
    return Array.from({ length: n }, (_, j) => [r * cos(a + (d * j) / n), r * sin(a + (d * j) / n)]);
  });
}

export class FineKit extends Kit {
  constructor(module, hand) { super(module); this.hand = hand; }
  prism(outlines, a, b, how) {
    return super.prism((typeof outlines[0][0] === 'number' ? [outlines] : outlines).map((loop) => finer(loop, this.hand)), a, b, how);
  }
  lathe(profile, n, axis) { return super.lathe(profile, max(n, corners(max(...profile.map((p) => p[0])), this.hand)), axis); }
  ball(r, at, n) { return super.ball(r, at, max(n ?? 8, 4 * round(corners(r, this.hand) / 4))); }
  pipe(path, r, n = 6, how) { return super.pipe(path, r, n <= 4 ? 8 : round(n * (0.6 + 0.7 * this.hand)), how); }
}

// ------------------------------------------------------------------------------------------------ the ones worth a closer look

// Copper around the teeth of a stator: turn upon turn, with the steel between. Seen through the vents and under the bell.
function windings(k, { outer, inner, from, to, slots, copper, steel }) {
  const mid = (outer + inner) / 2, wire = max(0.32, (outer - inner) * 0.052), wide = ((PI * mid) / slots) * 0.62, coils = [], turns = 3, along = 4;
  for (let s = 0; s < slots; s++) {
    const a = (TURN * s) / slots, across = [-sin(a), cos(a)], out = [cos(a), sin(a)];
    for (let j = 0; j < along; j++) {
      const r = inner + ((outer - inner) * (j + 0.7)) / (along + 0.4), w = wide * (0.72 + 0.42 * (j / along)), grow = wire * 0.9;
      const path = [
        [-w, from + grow * 2], [-w * 0.72, from + grow * 0.2], [w * 0.72, from + grow * 0.2], [w, from + grow * 2],
        [w, to - grow * 2], [w * 0.72, to - grow * 0.2], [-w * 0.72, to - grow * 0.2], [-w, to - grow * 2]
      ].map(([u, y]) => [out[0] * r + across[0] * u, y, out[1] * r + across[1] * u]);
      coils.push(k.pipe(path, wire * turns * 0.62, 5, { closed: true }));
    }
  }
  const teeth = k.prism(Array.from({ length: slots }, (_, s) => {
    const a = (TURN * s) / slots, h = PI / slots;
    return [
      [inner * 0.9, -h * 0.30], [outer * 0.93, -h * 0.30], [outer, -h * 0.84], [outer, h * 0.84], [outer * 0.93, h * 0.30],
      [inner * 0.9, h * 0.30]
    ].map(([r, b]) => [r * cos(a + b), r * sin(a + b)]);
  }).flat(), from + (to - from) * 0.16, to - (to - from) * 0.16);
  return [{ solid: coils, tint: copper }, { solid: [teeth, k.tube(
    inner * 1.05, inner * 0.6, from + (to - from) * 0.16, to - (to - from) * 0.16
  )], tint: steel }];
}
const DARK = { look: 'steel-scale', colour: '#3a3836' }, COPPER = { look: 'copper', colour: null };

const swap = (pieces, tint, others) => pieces.flatMap((p) => (p.tint === tint ? others : [p]));

const MADE = {
  outrunner(k, s, t) {
    const R = s.d / 2, wall = max(1.2, R * 0.11), back = -s.l / 2, front = s.l / 2, cross = max(1.6, s.d * 0.05), flat = s.l < 0.45 * s.d, from = back + cross + max(1.5, s.l * 0.07), cap = max(1.6, s.l * (flat ? 0.12 : 0.08));
    const pieces = FORMS.outrunner.build(k, s, t), can = k.lathe([
      [R - wall, from], [R - 0.5, from], [R, from + 0.5], [R, front - cap - 0.7], [R - 0.35, front - cap - 0.35],
      [R - 0.35, front - cap], [R - wall, front - cap]
    ], 40);
    pieces[0].solid = can;                                  // a groove where the bell sits on the can
    return swap(pieces, t.copper, windings(k, {
      outer: R - wall * 1.75, inner: R * 0.42, from: from + 0.2, to: front - cap - 0.5, slots: s.lobes ?? 9, copper: COPPER,
      steel: DARK
    }));
  },
  gearmotor(k, s, t) {
    const pieces = FORMS.gearmotor.build(k, s, t); if (!s.brushless) return pieces;
    const rm = s.dm / 2, back = -(s.lg + s.lm) / 2, mid = (s.lm - s.lg) / 2, gap = max(1.2, s.lm * 0.1);
    return swap(pieces, t.copper, windings(k, {
      outer: rm * 0.80, inner: rm * 0.36, from: back + 2.5, to: mid - gap * 0.4, slots: 9, copper: COPPER, steel: DARK
    }));
  },
  ballbearing(k, s, t) {
    if (s.flange) return FORMS.ballbearing.build(k, s, t);
    const ri = s.d / 2, ro = s.od / 2, gap = ro - ri, h = s.w / 2, i1 = ri + gap * 0.30, o0 = ro - gap * 0.27, mid = (i1 + o0) / 2, r = min((o0 - i1) * 0.46, s.w * 0.36), n = max(7, min(16, Math.floor((TURN * mid) / (r * 2.55)))), c = max(0.25, gap * 0.07);
    const ring = (a, b, lip) => k.lathe([
      [a + c, -h], [b - c, -h], [b, -h + c], [b, h - c], [b - c, h], [a + c, h], [a, h - c], [a, lip ? h * 0.5 : h - c],
      [a - lip * r * 0.35, h * 0.1], [a - lip * r * 0.35, -h * 0.1], [a, lip ? -h * 0.5 : -h + c], [a, -h + c]
    ].filter(([, y], k2, all) => !k2 || y !== all[k2 - 1][1] || true), 40);
    const wave = (at, thick) => {
      const loop = (q) => Array.from({ length: n * 10 }, (_, j) => {
        const a = (TURN * j) / (n * 10), near = max(0, cos(a * n)) ** 0.6;
        return [cos(a) * (mid + q * (r * (0.30 + 0.55 * near))), sin(a) * (mid + q * (r * (0.30 + 0.55 * near)))];
      });
      return k.prism([loop(1), loop(-1)], at, at + thick);
    };
    const balls = Array.from({ length: n }, (_, j) => k.ball(r, [cos((TURN * j) / n) * mid, h * 0.12, sin((TURN * j) / n) * mid], 12));
    const shield = k.lathe([[i1 + gap * 0.05, -h * 0.82], [o0, -h * 0.82], [o0, -h * 0.55], [i1 - 0.1, -h * 0.55], [i1 - 0.1, -h * 0.66]], 40);
    return [
      { solid: ring(o0, ro, 0), tint: t.main }, { solid: ring(ri, i1, 0), tint: t.main }, { solid: balls, tint: t.ball },
      { solid: k.cut(wave(h * 0.12 + r * 0.15, max(0.4, r * 0.28)), balls), tint: t.cage }, { solid: shield, tint: t.shield }
    ];
  },
  pouchpack(k, s, t) {                                      // shrink wrap has soft corners and a seam; the leads leave through a tidy end
    if (s.at.length > 1) return FORMS.pouchpack.build(k, s, t);
    return FORMS.pouchpack.build(k, s, t);
  },
  // an XT plug: two corners cut on one side so that it only goes in one way, ribs to hold it by, pins at the back
  linkplug(k, s, t) {
    const pieces = FORMS.linkplug.build(k, s, t), x = s.l / 2, y = s.w / 2, z0 = -s.h / 2, z1 = s.h * 0.45, c = s.h * 0.34;
    const shell = (from, to, grow) => k.prism(
      [
        [-y - grow, z0 - grow + 1], [-y - grow + 1, z0 - grow], [y + grow - 1, z0 - grow], [y + grow, z0 - grow + 1],
        [y + grow, z1 + grow - c], [y + grow - c, z1 + grow], [-y - grow + c, z1 + grow], [-y - grow, z1 + grow - c]
      ],
      from, to, { axis: 'x' }
    );
    const ribs = [-0.40, -0.35, -0.30, 0.30, 0.35, 0.40].map((f) => shell(f * s.l - 0.5, f * s.l + 0.5, 0.35)), wide = s.w * 0.44, plug = k.prism([[-s.l * 0.3, -wide], [s.l * 0.3, -wide], [s.l * 0.3, wide - 3], [s.l * 0.3 - 3, wide], [-s.l * 0.3 + 3, wide], [-s.l * 0.3, wide - 3]], z1 - 0.4, s.h * 1.02, { axis: 'z' }), lip = k.prism(
      [
        [-s.l * 0.33, -wide - 0.6], [s.l * 0.33, -wide - 0.6], [s.l * 0.33, wide - 2.4], [s.l * 0.33 - 3, wide + 0.6],
        [-s.l * 0.33 + 3, wide + 0.6], [-s.l * 0.33, wide - 2.4]
      ],
      s.h * 0.98, s.h * 1.1, { axis: 'z' }
    );
    pieces[0].solid = [shell(-x, x, 0), ...ribs]; pieces[1].solid = [plug, lip]; return pieces;
  },
};

// Circuit boards wear a coat of green varnish; only bare plates of glass fibre look like glass fibre
const masked = (t) => (t.look === 'fibreglass' && t.colour ? { ...t, look: 'abs', colour: t.colour === '#16181c' ? '#17443a' : t.colour } : t);

const known = new Map();
export function drawFine(id, hand = 2.4) {
  const key = `${id} ${hand}`; if (known.has(key)) return known.get(key);
  const { shape } = COMPONENTS[id], form = FORMS[shape.form], kit = new FineKit(wasm(), hand); let made;
  try {
    const tint = form.tint(shape), solid = kit.finish((hand > 1.5 && MADE[shape.form]) ? MADE[shape.form](kit, shape, tint) : form.build(kit, shape, tint, {})), mesh = solid.getMesh();
    made = { v: Float32Array.from(mesh.vertProperties), i: Uint32Array.from(mesh.triVerts), tints: tintsOf(mesh, wasm()).map(masked) };
    solid.delete();
  } finally { kit.free(); }
  known.set(key, made); return made;
}

// Where a part of a robot was put: the turn and shift that take the catalogue's mesh to the one in the model. Null when it was cut.
export function placingOf(from, to) {
  if (from.length !== to.length) return null;
  const n = from.length / 3, at = (m, k) => [m[k * 3], m[k * 3 + 1], m[k * 3 + 2]], sub = (a, b) => a.map((x, c) => x - b[c]), len = (a) => hypot(...a), unit = (a) => a.map((x) => x / len(a)), cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
  ];
  let a = 0, b = 1, c = 2, best = 0;
  for (let k = 1; k < n; k++) { const l = len(sub(at(from, k), at(from, a))); if (l > best) { best = l; b = k; } } best = 0;
  const line = unit(sub(at(from, b), at(from, a)));
  for (let k = 1; k < n; k++) { const l = len(cross(line, sub(at(from, k), at(from, a)))); if (l > best) { best = l; c = k; } }
  const base = (m) => { const x = unit(sub(at(m, b), at(m, a))), z = unit(cross(x, sub(at(m, c), at(m, a)))); return [x, cross(z, x), z]; }, F = base(from), T = base(to), put = (p) => {
    const d = sub(p, at(from, a)), local = F.map((e) => e[0] * d[0] + e[1] * d[1] + e[2] * d[2]);
    return at(to, a).map((o, k) => o + T[0][k] * local[0] + T[1][k] * local[1] + T[2][k] * local[2]);
  };
  for (let k = 0; k < n; k += max(1, Math.floor(n / 60))) if (len(sub(put(at(from, k)), at(to, k))) > 0.05) return null; return put;
}

export const pack = (list) => Buffer.from(list.buffer, list.byteOffset, list.byteLength).toString('base64');
export const unpack = (text, Type = Float32Array) => {
  const b = Buffer.from(text, 'base64'); return new Type(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
