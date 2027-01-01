// The modelling kit for looks: the kit of the parts (client/parts/kit.js) and what fur, feathers, eyes, lamps and cloth need on top
// of it.
// Millimetres. x to the right, y up, z off the surface, the middle of the foot at 0, as somebody sees it who stands in front of
// that spot.
//
// Which way is forward depends on where it was put, so nothing leans "to the right": ask for a direction of the robot instead.
//   s.way.front · back · up · down · outside · inside · off      unit vectors in the frame of the thing. outside: away from the middle of the robot,
//                                                                so the twin on the other side comes out mirrored by itself
//   k.facing({ x: 'back', y: 'up' }, draw)                       a frame whose x and y run (as nearly as they can) that way
//
// Beyond the kit:
//   k.sheet(outline, stuff, { thick, bend: (x, y) => z })        thin sheet, bent. outline in x, y
//   k.feather(long, wide, stuff, { curl, bow, at… })             lies in x (along) and y, seen from +z
//   k.lock(path, width, stuff, { flat, curl })                   a tapered lock of hair or felt
//   k.fur(shape(u) → [x, y, z, nx, ny, nz], …) → see k.pelt      k.pelt(points, { deep, stuff, layers, hair })   fur on a patch of surface
//   k.limp(draw, { from: [x,y,z], long, most })                  what is drawn inside swings, the more the further it is from there
//   k.joint(name, { at, axis, kind, … }, draw)                   what is drawn inside turns (anim.js: servo, flap, spring, spin, googly, tick)
//   k.lamp({ at, out, colour, power, size, name })               light. draw what shines with k.lit(colour, name)
//   k.screen({ w, h, cols, rows, name }, what)                   a field of lamps in the plane of the frame
//   k.cloth({ … })   k.laser({ … })   k.puff({ … })   k.sound({ … })      see cloth.js, laser.js, puff.js, index.js
import { Kit, add, clamp, cross, dot, hash, hex, sub, unit } from '../parts/kit.js';
import { PATTERN, tintBytes } from '../parts/stuff.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { LOOK, rowOf, stuffId } from './material.js';

const { PI, abs, ceil, cos, hypot, max, min, round, sin, sqrt } = Math;
export * from '../parts/kit.js';
const stamps = new Map();

const at12 = (m, [x, y, z]) => [
  m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11]
];
const way12 = (m, [x, y, z]) => unit(
  [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]
);

export class FunKit extends Kit {
  /** way: directions of the robot in this frame (see above) */
  constructor({ level = 'near', way = {} } = {}) {
    super({ level });
    this.axis = 'z';
    this.way = way;
    this.joints = {};
    this.lamps = [];
    this.screens = [];
    this.extras = [];
    this.limpness = null;
  }

  /** As every kit sweeps, but never in steps of nothing: that has no end */
  sweep(path, section, stuff, o = {}) {
    return super.sweep(path, section, stuff, o.step === undefined ? o : { ...o, step: max(0.25, o.step || 0) });
  }

  // ---- stuff

  pen(stuff) {
    if (typeof stuff === 'object' && !Array.isArray(stuff) && stuff.made) return stuff;
    const key = typeof stuff === 'string' ? stuff : JSON.stringify(stuff);
    if (!this.pens.has(key)) {
      const o = typeof stuff === 'string' ? { stuff } : Array.isArray(stuff) ? { stuff: stuff[0], colour: stuff[1] } : stuff,
        row = rowOf(o.stuff), pattern = LOOK[o.pattern] ?? PATTERN[o.pattern ?? 'none'], pitch = o.pitch ?? 1,
        clear = o.stuff === 'clear' || o.stuff === 'lens';
      this.pens.set(key, { made: true, id: stuffId(o.stuff), tint: tintBytes(o.colour ?? row.rgb), pattern, pitch, per: pattern >= 20 ? 1 / pitch : 1, gloss: round(clamp(o.gloss ?? 0, -1, 1) * 127), shade: o.shade ?? 1, edge: o.edge ?? 0,
        param: row.soft ? 0
          : round(clamp(o.param ?? (o.stuff === 'clear' ? 0.16 : 0.5)) * 255), soft: !!row.soft, wears: !!row.worn, clear, ...(
            o.lamp !== undefined ? { param: this.channel(o.lamp) } : {}
          ) });
    }
    return this.pens.get(key);
  }
  scales(pen, around) { return pen.pattern >= 20 ? [1, 1] : super.scales(pen, around); }
  corner(x, y, z, nx, ny, nz, u, v, gx, gy, gz, edge) {
    const { per } = this.now;
    return super.corner(x, y, z, nx, ny, nz, u * per, v * per, gx, gy, gz, edge);
  }

  /** Lamps of one name are switched together. The number is given out by index.js: here it only gets a place in the look's own list */
  channel(name = 'main') {
    this.names ??= [];
    let k = this.names.indexOf(name);
    if (k < 0) { this.names.push(name); k = this.names.length - 1; }
    return k;
  }
  /** Something that shines when its lamp is on. pattern: 'tube' for a glowing tube */
  lit(colour, name = 'main', pattern) { return { stuff: 'lit', colour, lamp: name, ...(pattern ? { pattern } : {}) }; }

  // ---- where

  facing({ x, y, z, at = [0, 0, 0] }, draw) {
    const named = (d) => (typeof d === 'string' ? (d[0] === '-' ? this.way[d.slice(1)].map((q) => -q) : this.way[d]) : d),
      Y = y && named(y), X = x && named(x);
    let a, b, c;
    if (z) {
      c = unit(named(z));
      const own = square(Y ?? [0, 1, 0], c);
      // on a wall `up` is this frame's own y: then x says how it is turned round z
      b = hypot(...own) > 0.05 ? unit(own) : unit(cross(c, square(X ?? [1, 0, 0], c)));
      a = cross(b, c);
      if (X && dot(a, X) < 0) a = a.map((q) => -q);
    }
    else if (X && Y) {
      b = unit(Y);
      a = unit(square(X, b));
      c = cross(a, b);
      if (dot(c, [0, 0, 1]) < -0.05) c = c.map((q) => -q);
    } else { b = unit(Y ?? [0, 1, 0]); c = [0, 0, 1]; a = cross(b, c); }
    return this.within([...a, ...b, ...c, ...at], draw, 'z');
  }

  // ---- thin things

  /** outline: [[x, y], …] or [outer, hole …]. bend lifts it off its plane; fine: how many mm between the corners that let it bend */
  sheet(outline, stuff, { thick = 0.8, bend = () => 0, fine = 6, back = stuff, uv } = {}) {
    const loops = typeof outline[0][0] === 'number' ? [outline] : outline, dense = loops.map((l) => l.flatMap((a, k) => {
      const b = l[(k + 1) % l.length], n = max(1, ceil(hypot(b[0] - a[0], b[1] - a[1]) / fine));
      return Array.from({ length: n }, (_, j) => [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
    }));
    const flat = [], holes = [];
    dense.forEach((l, k) => { if (k) holes.push(flat.length / 2); for (const p of l) flat.push(...p); });
    let tris = [...Earcut.triangulate(flat, holes)];
    const pts = [];
    for (let k = 0; k < flat.length; k += 2) pts.push([flat[k], flat[k + 1]]);
    tris = divided(pts, tris, fine);
    const e = 0.5,
      slope = ([x, y]) => unit([-(bend(x + e, y) - bend(x - e, y)) / (2 * e), -(bend(x, y + e) - bend(x, y - e)) / (2 * e), 1]);
    for (const side of [1, -1]) {
      const pen = this.pen(side > 0 ? stuff : back); this.start(pen, pts.length, tris.length / 3); const first = this.pile.n;
      for (const p of pts) {
        const n = slope(p), h = bend(...p), t = (thick / 2) * side, [u, v] = uv ? uv(...p) : p;
        this.corner(p[0] + n[0] * t, p[1] + n[1] * t, h + n[2] * t, n[0] * side, n[1] * side, n[2] * side, u, v, 1, 0, 0);
      }
      for (let k = 0; k < tris.length; k += 3) {
        const [a, b, c] = [tris[k], tris[k + 1], tris[k + 2]].map((q) => first + q),
          up = area(pts[tris[k]], pts[tris[k + 1]], pts[tris[k + 2]]) > 0;
        if (up === side > 0) this.tri(a, b, c);
        else this.tri(a, c, b);
      }
    }
    if (thick > 0.3 && this.near) for (const l of dense) {
      this.start(this.pen(stuff), l.length * 2 + 2, l.length * 2);
      const first = this.pile.n, way = l.reduce((s, a, k) => {
        const b = l[(k + 1) % l.length];
        return s + a[0] * b[1] - b[0] * a[1];
      }, 0) * (l === dense[0] ? 1 : -1) > 0 ? 1 : -1;
      for (let k = 0; k <= l.length; k++) {
        const p = l[k % l.length], q = l[(k + 1) % l.length], m = l[(k + l.length - 1) % l.length],
          d = unit([q[1] - m[1], m[0] - q[0], 0]), h = bend(...p);
        for (const t of [-0.5, 0.5]) this.corner(p[0], p[1], h + t * thick, d[0] * way, d[1] * way, 0, k, t, 0, 0, 1, 0.5);
      }
      for (let k = 0; k < l.length; k++) {
        const a = first + k * 2;
        if (way > 0) {
          this.tri(a, a + 2, a + 3);
          this.tri(a, a + 3, a + 1);
        } else { this.tri(a, a + 3, a + 2); this.tri(a, a + 1, a + 3); }
      }
    }
  }

  /** One feather from 0 along x. curl: how far its tip lifts (mm), bow: how far it bends to +y, hollow: how much its two sides droop */
  feather(long, wide, stuff, { curl = long * 0.08, bow = 0, hollow = 0.12, tip = 0.5, quill = null, from = 0.12 } = {}) {
    const half = (t) => (wide / 2) * min(1, sqrt(max(0, (t - from) / 0.16))) * (
      t > 1 - tip ? sqrt(max(0, 1 - ((t - 1 + tip) / tip) ** 2.2)) : 1
    ),
      n = this.fine(12, 6), m = this.fine(3, 1), z = (t) => curl * t * t, y0 = (t) => bow * t * t;
    // a shaft much paler than the feather breaks up into dashes when seen from two metres
    const own = typeof stuff === 'string' ? stuff : Array.isArray(stuff) ? stuff[1] : stuff.colour;
    quill ??= { stuff: 'horn', colour: blend(own ?? '#e9dfc6', '#efe6cf', 0.38) };
    const pen = this.pen(
      {
        pattern: 'barbs', pitch: wide / 2, ...(
          typeof stuff === 'object' && !Array.isArray(stuff) ? stuff
            : { stuff: 'feather', colour: Array.isArray(stuff) ? stuff[1] : stuff }
        )
      }
    );
    for (const side of [1, -1]) {
      this.start(pen, (n + 1) * (2 * m + 1), n * m * 4); const first = this.pile.n, row = 2 * m + 1;
      for (let i = 0; i <= n; i++) {
        const t = from + ((1 - from) * i) / n, h = half(t);
        for (let j = -m; j <= m; j++) {
          const q = j / m, y = q * h, lean = -2 * hollow * q;
          const N = unit([-2 * curl * t / long, -lean, 1]);
          this.corner(
            t * long, y0(t) + y, z(t) - hollow * h * q * q + side * 0.12, N[0] * side, N[1] * side, N[2] * side, t * long,
            y * (h > 0.01 ? wide / 2 / max(h, wide * 0.08) : 1), 1, 0, 0
          );
        }
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2 * m; j++) {
        const a = first + i * row + j, b = a + row;
        if (side > 0) {
          this.tri(a, b, b + 1);
          this.tri(a, b + 1, a + 1);
        } else { this.tri(a, b + 1, b); this.tri(a, a + 1, b + 1); }
      }
    }
    if (quill) this.pipe(Array.from({ length: 6 }, (_, k) => {
      const t = (k / 5) * 0.9;
      return [t * long, y0(t), z(t) + 0.15];
    }), max(0.3, wide * 0.03), quill, { sides: 5, size: (t) => 1 - 0.75 * t, ends: 'round' });
  }

  /** A lock: flat, fat in the middle, a point at the end. width in mm or f(t) */
  lock(path, width, stuff, { flat = 0.35, up = [0, 0, 1], step } = {}) {
    const wide = typeof width === 'function' ? width
      : (t) => width * (0.35 + 0.65 * sin(PI * min(1, 0.18 + t * 0.86))) * (1 - t ** 6 * 0.95),
      w0 = max(...[0, 0.2, 0.4, 0.6].map(wide)), n = this.near ? (w0 < 2.5 ? 4 : w0 < 7 ? 6 : 9) : 4;
    this.sweep(path, Array.from({ length: n }, (_, k) => {
      const a = (2 * PI * k) / n;
      return [(w0 / 2) * cos(a), (w0 / 2) * flat * sin(a)];
    }), stuff, {
      up, size: (t) => max(0.02, wide(t) / w0), ends: 'flat', crease: 80,
      step: step ?? this.fine(max(3, w0 * 0.55), max(6, w0 * 1.1))
    });
  }

  /*
   * Fur on a grid of points: at(u, v) → { p, n } with u, v from 0 to 1, or null where there is none. deep: length of the hair, mm
   * lay: which way it is combed (mm at the tips) · hair: mm between two
   */
  pelt(
    at,
    {
      deep =
        12, stuff =
          'pile', colour, tip = colour, hair = 1.1, layers = this.fine(16, 7), grid = [14, 14], lay = [0, 0, 0], size = [100, 100]
    } = {}
  ) {
    const [nx, ny] = grid.map((g) => (this.near ? g : ceil(g / 2))), pts = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push(at(i / nx, j / ny));
    for (let l = 0; l <= layers; l++) {
      const t = l / layers, mix = tip && colour ? blend(colour, tip, t) : colour,
        pen = this.pen({ stuff, colour: mix, pattern: 'fur', pitch: hair, edge: max(0.004, t) });
      this.start(pen, pts.length, nx * ny * 2);
      const first = this.pile.n;
      pts.forEach((q, k) => {
        const c = q ?? { p: [0, 0, 0], n: [0, 0, 1] }, h = t * deep, w = t * t;
        this.corner(
          ...[0, 1, 2].map((j) => c.p[j] + c.n[j] * h * (1 - 0.25 * w) + lay[j] * w), ...c.n, (k % (nx + 1)) / nx * size[0],
          floorDiv(k, nx + 1) / ny * size[1], 1, 0, 0
        );
        this.pile.tint[(this.pile.n - 1) * 4 + 3] = min(255, w * deep * 0.6);
      });
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, q = [a, a + 1, a + nx + 2, a + nx + 1];
        if (q.some((c) => !pts[c])) continue;
        const [A, B, C, D] = q.map((c) => first + c);
        this.tri(A, B, C);
        this.tri(A, C, D);
      }
    }
  }

  /** What is drawn inside is soft and swings, held at `from`. long: from there to its end, mm. most: how far the end goes when the robot swings hard, mm */
  limp(draw, { from = [0, 0, 0], long = 60, most = long * 0.5 } = {}) {
    const marks = new Map([...this.piles].map(([k, p]) => [k, p.n])), root = at12(this.m, from); draw(this);
    for (const [key, p] of this.piles) for (let k = marks.get(key) ?? 0; k < p.n; k++) {
      if (!softRow(p.kind[k * 4])) continue;
      const a = k * 3, t = min(1, hypot(p.pos[a] - root[0], p.pos[a + 1] - root[1], p.pos[a + 2] - root[2]) / long);
      p.tint[k * 4 + 3] = min(255, t * t * most * 0.85);
    }
  }

  /** Woven, knitted, felted: a sheet with that pattern */
  static cloth(colour, kind = 'twill', pitch = 1.6) {
    return { stuff: kind === 'knit' ? 'wool' : 'silk', colour, pattern: kind, pitch };
  }

  // ---- what moves

  /*
   * kind (anim.js): 'servo' { range: [from, to] degrees, words: { open: 0..1, … } } · 'flap' { range, rate } · 'spring' { stiff, damp, most } · 'spin' { speed: turns a second, of }
   *                 'googly' { room: mm } · 'tick' { … }. axis in this frame
   */
  joint(name, { at = [0, 0, 0], axis = [0, 0, 1], kind = 'servo', ...more }, draw) {
    const parent = this.moving; let key = name, n = 2; while (this.joints[key]) key = `${name}${n++}`;
    this.joints[key] = {
      name, at: at12(this.m, at), axis: way12(this.m, axis), up: way12(this.m, [0, 1, 0]), kind,
      parent: parent && this.joints[parent] ? parent : null, ...more
    };
    return this.moves(key, draw);
  }

  // ---- what shines, shows, waves, smokes

  /** power: about how many watts of lamp it is. spread: 'all' or degrees of the cone */
  lamp(
    { at = [0, 0, 0], out = [0, 0, 1], colour = '#ffffff', power = 0.3, size = 6, name = 'main', spread = 120, card = true } = {}
  ) {
    this.lamps.push(
      {
        at: at12(this.m, at), out: way12(this.m, out), colour, power, size, channel: this.channel(name), spread: spread === 'all'
          ? 360 : spread, card, moves: this.moving
      }
    );
  }
  /** bare: nothing is drawn yet, its lamps have shapes of their own: cell(). faces, cells, paint, speed: see screen.js */
  screen({ w, h, cols, rows, name = 'main', at = [0, 0], bare = false, ...more }, first) {
    const id = this.screens.length;
    this.screens.push(
      { w, h, cols, rows, first, name, channel: this.channel(name), at: at12(this.m, [...at, 0]), out: way12(this.m, [0, 0, 1]), bare, ...more }
    );
    if (bare) return id;
    const pen = { ...this.pen({ stuff: 'dark', pattern: 'pixels', lamp: name }) }; if (more.disc) return this.disc(id, pen, { w, h, cols, rows, at });
    this.start(pen, 4, 2); const a = this.pile.n;
    // uv: lamps, counted from this screen's corner of the picture. index.js moves them to where there is room
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]])
      this.corner(at[0] + (x - 0.5) * w, at[1] + (y - 0.5) * h, 0, 0, 0, 1, x * cols, (1 - y) * rows, 1, 0, 0);
    this.tri(a, a + 1, a + 2);
    this.tri(a, a + 2, a + 3);
    (this.pages ??= []).push({ screen: id, pile: this.pile, from: a, to: a + 4 });
    return id;
  }
  // the same field cut to a circle
  disc(id, pen, { w, h, cols, rows, at }) {
    const n = this.fine(48, 24), a = (this.start(pen, n + 1, n), this.pile.n);
    for (let i = 0; i <= n; i++) {
      const [x, y] = i ? [cos((2 * PI * i) / n) / 2, sin((2 * PI * i) / n) / 2] : [0, 0];
      this.corner(at[0] + x * w, at[1] + y * h, 0, 0, 0, 1, (x + 0.5) * cols, (0.5 - y) * rows, 1, 0, 0);
      if (i) this.tri(a, a + i, a + 1 + (i % n));
    }
    (this.pages ??= []).push({ screen: id, pile: this.pile, from: a, to: a + n + 1 });
    return id;
  }
  /** What draw(pen) draws with that pen is one lamp of the screen `id`, whatever its shape: a bar of a digit, a bent wire. ghost: it is not there while it is dark */
  cell(id, col, row, draw, { ghost = false } = {}) {
    const pen = { ...this.pen({ stuff: 'dark', pattern: 'pixels', lamp: this.screens[id].name }), shade: ghost ? 0 : 1 }, was = new Map([...this.piles].map(([k, p]) => [k, p.n]));
    draw(pen);
    for (const [key, pile] of this.piles) {
      const from = was.get(key) ?? 0;
      if (pile.n === from || key.endsWith('clear')) continue;
      for (let k = from; k < pile.n; k++) { pile.uv[k * 2] = col + 0.5; pile.uv[k * 2 + 1] = row + 0.5; }
      (this.pages ??= []).push({ screen: id, pile, from, to: pile.n, cell: [col, row] });
    }
  }
  extra(kind, more, points = {}) {
    this.extras.push(
      {
        kind, ...more, ...Object.fromEntries(
          Object.entries(points).map(
            ([k, v]) => [
              k,
              Array.isArray(v[0]) ? v.map((p) => at12(this.m, p)) : k === 'out' || k === 'way' ? way12(this.m, v) : at12(this.m, v)
            ]
          )
        ), moves: this.moving, m: [...this.m]
      }
    );
  }
  cloth(more, points) { this.extra('cloth', more, points); }
  laser(more, points) { this.extra('laser', { channel: this.channel(more.name), ...more }, points); }
  puff(more, points) { this.extra('puff', more, points); }
  sound(more, points = { at: [0, 0, 0] }) { this.extra('sound', more, points); }

  // ---- things made once and set down many times. As in the kit, but with this file's stuffs

  stamp(key, draw) {
    const name = `${this.level}|${key}`; let own = stamps.get(name);
    if (!own) {
      own = new FunKit({ level: this.level, way: this.way });
      draw(own);
      own.cooked = [...own.piles].map(([k, pile]) => [k.split('|')[1], pile]);
      stamps.set(name, own);
    }
    if (own.names?.length > 1 || Object.keys(own.joints).length || own.lamps.length)
      throw new Error(`stamp "${key}": lamps and joints do not go into a stamp.`);
    const { m, flip, dark } = this, channel = own.names ? this.channel(own.names[0]) : 0;
    for (const [clear, from] of own.cooked) {
      this.start({ ...this.pen(clear ? 'clear' : 'steel'), made: true }, from.n, from.t / 3); const to = this.pile, base = to.n;
      for (let k = 0; k < from.n; k++) {
        const a = k * 3, o = (base + k) * 3, g = k * 4, h = (base + k) * 4,
          p = at12(m, [from.pos[a], from.pos[a + 1], from.pos[a + 2]]);
        to.pos.set(p, o);
        const [nx, ny, nz] = [from.nrm[a], from.nrm[a + 1], from.nrm[a + 2]],
          [gx, gy, gz] = [from.grain[g], from.grain[g + 1], from.grain[g + 2]];
        for (let j = 0; j < 3; j++) {
          to.nrm[o + j] = m[j] * nx + m[3 + j] * ny + m[6 + j] * nz;
          to.grain[h + j] = m[j] * gx + m[3 + j] * gy + m[6 + j] * gz;
        }
        to.grain[h + 3] = from.grain[g + 3];
        to.kind.set(from.kind.subarray(g, g + 4), h);
        to.kind[h + 2] = from.kind[g + 2] * dark;
        to.tint.set(from.tint.subarray(g, g + 4), h);
        if (from.kind[g] === LIT) to.tint[h + 3] = channel;
      }
      to.uv.set(from.uv.subarray(0, from.n * 2), base * 2); to.n += from.n;
      for (let k = 0; k < from.t; k += 3) {
        to.idx[to.t++] = base + from.idx[k];
        to.idx[to.t++] = base + from.idx[flip ? k + 2 : k + 1];
        to.idx[to.t++] = base + from.idx[flip ? k + 1 : k + 2];
      }
    }
  }

  // ---- onto the robot

  /** map(x, y, z) → { p, x, y, n }: where a place of this frame lies on the robot, and which way its axes run there */
  settle(map) {
    const turn = (f, v) => unit([0, 1, 2].map((j) => f.x[j] * v[0] + f.y[j] * v[1] + f.n[j] * v[2]));
    for (const p of this.piles.values()) for (let k = 0; k < p.n; k++) {
      const a = k * 3, g = k * 4, f = map(p.pos[a], p.pos[a + 1], p.pos[a + 2]);
      p.pos.set(f.p, a);
      p.nrm.set(turn(f, [p.nrm[a], p.nrm[a + 1], p.nrm[a + 2]]), a);
      const w = [p.grain[g], p.grain[g + 1], p.grain[g + 2]];
      if (w[0] || w[1] || w[2]) p.grain.set(turn(f, w).map((q) => q * 127), g);
    }
    const all = [...Object.values(this.joints), ...this.lamps, ...this.screens, ...this.extras];
    for (const one of all) {
      const f = map(...(one.at ?? [0, 0, 0]));
      for (const key of ['axis', 'up', 'out', 'way']) if (one[key]) one[key] = turn(f, one[key]);
      for (const [key, v] of Object.entries(one))
        if (Array.isArray(v) && Array.isArray(v[0]) && key !== 'words' && one.kind !== 'servo')
          one[key] = v.map((q) => (q.length === 3 && q.every(Number.isFinite) ? map(...q).p : q));
      one.frame = f; one.at = f.p;
    }
  }
}

const LIT = stuffId('lit'), SOFT = new Set(['hair', 'pile', 'feather', 'felt', 'wool', 'silk', 'jelly', 'skin'].map(stuffId)),
  softRow = (id) => SOFT.has(id);
const square = (v, n) => add(v, n, -dot(v, n)), floorDiv = (a, b) => (a - (a % b)) / b;
const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export function blend(a, b, t) {
  t = min(1, max(0, t));
  const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)), [x, y] = [p(a), p(b)];
  return `#${x.map((v, k) => round(v + (y[k] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

// Triangles no larger than `most`: the longest side is halved, and both its neighbours with it
function divided(pts, tris, most) {
  for (let pass = 0; pass < 7; pass++) {
    const mids = new Map(), mid = (a, b) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!mids.has(key)) {
        const l = hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
        if (l <= most * 1.7) mids.set(key, -1);
        else { pts.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2]); mids.set(key, pts.length - 1); }
      }
      return mids.get(key);
    };
    const out = []; let changed = false;
    for (let k = 0; k < tris.length; k += 3) {
      let [a, b, c] = [tris[k], tris[k + 1], tris[k + 2]], m = [mid(a, b), mid(b, c), mid(c, a)];
      const n = m.filter((q) => q >= 0).length;
      if (!n) { out.push(a, b, c); continue; }
      changed = true;
      if (n === 3) { out.push(a, m[0], m[2], m[0], b, m[1], m[2], m[1], c, m[0], m[1], m[2]); continue; }
      while (n === 1 ? m[0] < 0 : m[2] >= 0) { [a, b, c] = [b, c, a]; m = [m[1], m[2], m[0]]; }
      if (n === 1) out.push(a, m[0], c, m[0], b, c); else out.push(a, m[0], c, m[0], b, m[1], m[0], m[1], c);
    }
    tris = out; if (!changed || pts.length > 6000) break;
  }
  return tris;
}

