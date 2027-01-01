// Belts and roller chain. Here: what they look like and how they come out of the bag. Running over their wheels on a robot: moving-
// loops.js.
//
//   Course(points, normal)            a closed line in space that one can ask for place and direction at any length along it
//   unrolled({ pitch, w, … })         a belt laid out flat, as a Pile: x along it, y across, z away from the pitch line (out = towards
//     its back)
//   bent(pile, course)                → write(pos, nrm, shift, smear, flap): the same belt bent along a course, its teeth staying as
//     thick as they are
//   innerLink, outerLink(k, chain)    one link of roller chain from the pin at x = 0 to the pin at x = pitch, width along y
import { PITCHES } from '../../core/catalog/formulas.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { circle, Kit, unit } from './kit.js';
import { PATTERN } from './stuff.js';
import { facing, mirrored } from './moving-wheel.js';

const { PI, abs, acos, asin, ceil, cos, floor, hypot, max, min, round, sin, sqrt } = Math, TAU = 2 * PI;

// ---- a line to lie along ----------------------------------------------------------------------------------------

/** points: a closed path in mm, arcs in steps and straights in one. out is away from the inside of the loop */
export class Course {
  constructor(points, bends = 0.05) {
    const p = points.map((q) => [...q]), last = p.at(-1); if (hypot(...last.map((x, c) => x - p[0][c])) < 1e-3) p.pop();
    const n = p.length, way = p.map((a, i) => { const b = p[(i + 1) % n], d = [0, 1, 2].map((c) => b[c] - a[c]), l = hypot(...d);
      return [d.map((x) => x / l), l]; }),
      normal = [0, 0, 0];
    p.forEach((a, i) => { const b = p[(i + 1) % n]; for (let c = 0; c < 3;
      c++) normal[c] += (a[(c + 1) % 3] - b[(c + 1) % 3]) * (a[(c + 2) % 3] + b[(c + 2) % 3]); });
    this.normal = unit(normal);
    // where an arc meets a straight the direction is that of the straight, on the arc it is halfway between its two chords
    const tangent = p.map((_, i) => {
      const [a, la] = way[(i + n - 1) % n], [b, lb] = way[i];
      return la > lb * 1.5 ? a : lb > la * 1.5 ? b : unit([0, 1, 2].map((c) => a[c] / la + b[c] / lb));
    }), at = [], dir = [];
    p.forEach((a, i) => {
      const b = p[(i + 1) % n], l = way[i][1], t0 = tangent[i], t1 = tangent[(i + 1) % n],
        turn = acos(min(1, t0[0] * t1[0] + t0[1] * t1[1] + t0[2] * t1[2])), m = max(1, ceil(turn / bends));
      for (let j = 0; j < m; j++) {
        const t = j / m, t2 = t * t, t3 = t2 * t, h = [2 * t3 - 3 * t2 + 1, (t3 - 2 * t2 + t) * l, 3 * t2 - 2 * t3, (t3 - t2) * l],
          d = [6 * t2 - 6 * t, (3 * t2 - 4 * t + 1) * l, 6 * t - 6 * t2, (3 * t2 - 2 * t) * l];
        at.push([0, 1, 2].map((c) => h[0] * a[c] + h[1] * t0[c] + h[2] * b[c] + h[3] * t1[c]));
        dir.push(unit([0, 1, 2].map((c) => d[0] * a[c] + d[1] * t0[c] + d[2] * b[c] + d[3] * t1[c])));
      }
    });
    this.at = at; this.dir = dir; this.s = [0]; this.k = 0;
    at.forEach((a, i) => { const b = at[(i + 1) % at.length]; this.s.push(this.s[i] + hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); });
    this.length = this.s.at(-1); this.frame = new Float64Array(9);                 // place, direction, outward
  }

  /** Place, direction and outward at a length along it. The array is used again */
  look(s) {
    const { at, dir, frame: f, normal: m } = this, n = at.length, want = ((s % this.length) + this.length) % this.length;
    let { k } = this;
    if (this.s[k] > want) k = 0; while (k < n - 1 && this.s[k + 1] <= want) k++; this.k = k;
    const t = (want - this.s[k]) / (this.s[k + 1] - this.s[k] || 1), a = at[k], b = at[(k + 1) % n], u = dir[k], v = dir[(k + 1) % n];
    let l = 0; for (let c = 0; c < 3; c++) { f[c] = a[c] + (b[c] - a[c]) * t; f[3 + c] = u[c] + (v[c] - u[c]) * t; l += f[3 + c] ** 2; }
    l = sqrt(l); for (let c = 3; c < 6; c++) f[c] /= l;
    f[6] = f[4] * m[2] - f[5] * m[1]; f[7] = f[5] * m[0] - f[3] * m[2]; f[8] = f[3] * m[1] - f[4] * m[0];
    return f;
  }
}

// ---- belts ------------------------------------------------------------------------------------------------------

/** Heights measured from the pitch line, where the cords lie: land inside, tip of the teeth, back */
export function sectionOf(pitch) {
  const p = PITCHES[pitch];
  return p.slick ? { mm: p.rib, land: 0, tip: -p.depth * 0.93, back: p.thick - p.depth, slick: true, rib: p.rib }
    : { mm: p.mm, land: -p.pld, tip: -p.pld - p.depth * 0.94, back: p.thick - p.depth - p.pld, half: p.tooth, foot: p.mm * 0.075 };
}

const FACING = { stuff: 'cloth', colour: '#1f2224', pattern: 'braid', pitch: 0.42 }, BACK = ['rubber', '#1d1e20'],
  SIDE = ['rubber', '#161718'],
  CORD = ['ink', '#77705c'], PRINT = ['ink', '#d9d5c6'];

/*
 * teeth: how many (toothed), or long: mm (ribbed) · steps: for ribbed ones, places along it where it may bend
 * say: what is printed on its back, over and over · every: mm between two prints · only: 'print' leaves the belt itself out
 */
export function unrolled({ level, pitch, w, teeth, long = 0, steps = null, say = null, every = 90, only = null,
  mirrored: flipped = false }) {
  const k = new Kit({ level, mirrored: flipped }), g = sectionOf(pitch), W = w / 2; k.axis = 'z';
  if (only !== 'print') if (g.slick) ribs(); else toothed();
  const length = g.slick ? long : teeth * g.mm;
  if (say && k.near) for (let at = every * 0.5; at < length - every * 0.3; at += every) k.move(at, 0, g.back, () => k.text(say, PRINT,
    { size: min(4.2, w * 0.3), bold: true, align: 'left', space: 0.12, layer: 4 }));
  return k;

  function toothed() {
    const n = k.fine(7, 2), line = [[-g.mm / 2, g.land]], x = g.half + g.foot, m = k.fine(2, 1), tipAt = g.tip + g.half;
    for (let i = 0; i < m + 1; i++) { const a = ((PI / 2) * i) / (m + 1);
      line.push([-x + g.foot * sin(a), g.land - g.foot * (1 - cos(a))]); }
    for (let i = 0; i <= n; i++) { const a = ((PI / 2) * i) / n; if (i < n) line.push([-g.half * cos(a), tipAt - g.half * sin(a)]); }
    // walked with the rubber on the left: along the belt, the teeth hang down
    const half = facing(line.map(([a, z]) => [a, z])).map(([a, z, nx, nz]) => [a, z, -nx, -nz]); half[0] = [...line[0], 0, -1];
    for (const h of half) if (h[3] > 0) { h[2] *= -1; h[3] *= -1; }
    const tooth = [...half, [0, g.tip, 0, -1], ...half.map(([a, z, nx, nz]) => [-a, z, -nx, nz]).reverse()], cuts = k.fine(3, 1);
    inside(tooth); back(cuts); for (const way of [1, -1]) side(tooth, cuts, way);
  }

  function inside(tooth) {
    const c = tooth.length, pen = k.pen(FACING); k.start(pen, teeth * c * 2, teeth * c * 2);
    let s = 0; const long_ = tooth.map((p, i) => (s += i ? hypot(p[0] - tooth[i - 1][0], p[1] - tooth[i - 1][1]) : 0)),
      [su, sv] = k.scales(pen);
    for (let t = 0; t < teeth; t++) {
      const at = k.pile.n, mid = (t + 0.5) * g.mm;
      tooth.forEach(([x, z, nx, nz], i) => { for (const y of [-W, W]) k.corner(mid + x, y, z, nx, 0, nz, (t * s + long_[i]) * su, y * sv,
        0, 1, 0); });
      for (let i = 0; i + 1 < c; i++) { const q = at + i * 2; k.tri(q, q + 1, q + 3); k.tri(q, q + 3, q + 2); }
    }
  }

  function back(cuts) {
    const n = teeth * cuts, pen = k.pen(BACK), r = k.fine(0.18, 0),
      rows = r ? [[-W, g.back - r, -1, 0], [-W + r, g.back, 0, 1], [W - r, g.back, 0, 1],
      [W, g.back - r, 1, 0]] : [[-W, g.back, 0, 1], [W, g.back, 0, 1]];
    k.start(pen, (n + 1) * rows.length, n * rows.length * 2); const at = k.pile.n, c = rows.length;
    for (let i = 0; i <= n; i++) for (const [y, z, ny, nz] of rows) k.corner((i / cuts) * g.mm, y, z, 0, ny, nz, (i / cuts) * g.mm, y, 1,
      0, 0);
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < c; j++) { const q = at + i * c + j; k.tri(q, q + c, q + c + 1);
      k.tri(q, q + c + 1, q + 1); }
  }

  // The side is cut: bare rubber, and the cords show as a pale broken line
  function side(tooth, cuts, way) {
    const r = k.fine(0.18, 0), xy = tooth.map(([x, z]) => [x, z]);
    for (let i = cuts; i >= 0; i--) xy.push([-g.mm / 2 + (i / cuts) * g.mm, g.back - r]);
    const t = Earcut.triangulate(xy.flat()); k.start(SIDE, teeth * xy.length, (teeth * t.length) / 3);
    for (let q = 0; q < teeth; q++) {
      const at = k.pile.n, mid = (q + 0.5) * g.mm; for (const [x, z] of xy) k.corner(mid + x, way * W, z, 0, way, 0, mid + x, z, 1, 0, 0);
      for (let i = 0; i < t.length; i += 3) if (way < 0) k.tri(at + t[i], at + t[i + 1], at + t[i + 2]);
      else k.tri(at + t[i], at + t[i + 2], at + t[i + 1]);
    }
    if (!k.near) return;
    const pen = { ...k.pen(CORD), pattern: PATTERN.decal, param: 40 }, thick = g.mm * 0.035; k.start(pen, teeth * 8, teeth * 4);
    for (let q = 0; q < teeth; q++) for (const [a, b] of [[0.04, 0.46], [0.53, 0.97]]) {
      const at = k.pile.n; for (const x of [a, b]) for (const z of [-thick, thick]) k.corner((q + x) * g.mm, way * (W + 0.012), z, 0, way,
        0, (q + x) * g.mm, z, 1, 0, 0);
      if (way < 0) { k.tri(at, at + 2, at + 3); k.tri(at, at + 3, at + 1); } else { k.tri(at, at + 3, at + 2); k.tri(at, at + 1, at + 3);
        }
    }
  }

  // Ribs run along the belt: one section, set down wherever it bends
  function ribs() {
    const n = round(w / g.rib), from = (-n * g.rib) / 2, flank = abs(g.tip) * 0.364, flat = g.rib / 2 - flank - 0.14, line = [],
      f = k.near;
    line.push([-W, g.land - 0.25]);
    for (let i = 0; i < n; i++) {
      const c = from + (i + 0.5) * g.rib, soft = 0.22; line.push([c - flank - flat, g.land]);
      if (f) line.push([c - flat - soft * 0.36, g.tip + soft], [c - flat * 0.5, g.tip], [c + flat * 0.5, g.tip],
        [c + flat + soft * 0.36, g.tip + soft]);
      else line.push([c - flat, g.tip], [c + flat, g.tip]);
      line.push([c + flank + flat, g.land]);
    }
    line.push([W, g.land - 0.25], [W, g.back - 0.2], [W - 0.2, g.back], [-W + 0.2, g.back], [-W, g.back - 0.2]);
    const rows = [], c = line.length;
    line.forEach((a, i) => {
      const b = line[(i + 1) % c], l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (l > 1e-6) rows.push([a, b, (b[1] - a[1]) / l, (a[0] - b[0]) / l]);
    });
    const places = steps ?? [0, long]; k.start(BACK, places.length * rows.length * 2, places.length * rows.length * 2);
    const at = k.pile.n;
    for (const s of places) for (const [a, b, ny, nz] of rows) for (const [y, z] of [a, b]) {
      k.now.shade = z < g.land - 0.02 ? 0.85 : abs(z - g.land) < 0.02 ? 0.4 : 1; k.corner(s, y, z, 0, ny, nz, s, y + z, 1, 0, 0);
    }
    k.now.shade = 1;
    for (let i = 0; i + 1 < places.length; i++) for (let j = 0; j < rows.length; j++) {
      const p = at + (i * rows.length + j) * 2, q = p + rows.length * 2; k.tri(p, q + 1, q); k.tri(p, p + 1, q + 1);
    }
  }
}

/*
 * Bends what unrolled() drew. where(x): length along the course for a place on the belt. A tooth keeps its shape on a small wheel:
 * everything of it that is thicker than the belt follows the middle of the tooth. → write(pos, nrm, shift, smear, flap) in metres, into
 * arrays as long as the pile
 */
export function bent(pile, course, pitch, where) {
  const g = sectionOf(pitch), { n, pos: P, nrm: N } = pile, m = course.normal, solid = g.slick ? 0 : g.half + g.foot + 1e-3,
    mean = (g.land + g.tip) / 2,
    print = pile.kind.filter((_, i) => i % 4 === 1).map((v) => (v === PATTERN.ink ? 1 : 0)),
      order = Array.from({ length: n }, (_, i) => i), middle = new Float32Array(n), bias = new Float32Array(n),
      fill = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], c = (floor(x / g.mm) + 0.5) * g.mm, rigid = !g.slick && P[i * 3 + 2] < g.land + 1e-3 && abs(x - c) <= solid;
    middle[i] = rigid ? c : x; bias[i] = rigid ? x - c : 0;
    // the broken line of the cords closes up when it runs fast
    if (pile.kind[i * 4 + 1] === PATTERN.decal) fill[i] = (round((x / g.mm) * 2) / 2) * g.mm - x;
  }
  order.sort((a, b) => middle[a] - middle[b]);                                      // one walk along the course is enough
  return (pos, nrm, shift = 0, smear = 0, flap = 0) => {
    let last = NaN, f = null, lift = 0;
    for (const i of order) {
      if (middle[i] !== last) { last = middle[i]; const s = where(last + shift); f = course.look(s);
        lift = flap ? flap * swing(course, s) : 0; }
      const a = i * 3, y = P[a + 1], u = N[a], v = N[a + 1], b = bias[i] + (smear > 0.5 ? fill[i] : 0);
      let z = P[a + 2], q = N[a + 2], e = u;
      if (smear > 0.5 && print[i]) z -= 0.3;                   // what is printed on it cannot be read any more
      if (smear > 0 && !g.slick && z < g.land + 1e-3 && z < 0) {
        z += (mean - z) * smear; e = u * (1 - smear); if (abs(v) < 0.5) q = -sqrt(max(0, 1 - e * e));
      }
      for (let c = 0; c < 3; c++) {
        pos[a + c] = (f[c] + f[3 + c] * b + f[6 + c] * (z + lift) + m[c] * y) * 0.001;
        nrm[a + c] = f[3 + c] * e + f[6 + c] * q + m[c] * v;
      }
    }
  };
}

/** A loop of it out of the bag, pulled round two fingers, its long sides falling in a little. Lies in x and z. s: { pitch, w, span } */
export function beltloop(k, s) {
  const p = PITCHES[s.pitch], g = sectionOf(s.pitch), r = p.mm * 3.2 - (g.slick ? 0 : g.land), half = s.span / 2, sag = r * 0.13,
    line = [],
    n = 16, m = 10, dip = (x) => sag * 0.5 * (1 + cos((PI * x) / half));
  // pj has its ribs inside the loop: the sizes of the catalogue start at their feet
  for (const way of [1, -1]) {
    for (let i = 0; i <= n; i++) { const a = (PI * i) / n; line.push([way * (half + r * sin(a)), 0, way * r * cos(a)]); }
    for (let i = 1; i < m; i++) { const x = half - (2 * half * i) / m; line.push([way * x, 0, -way * (r - dip(x))]); }
  }
  const course = new Course(line, 0.07), bendy = k.fine(110, 40),
    bends = Array.from({ length: bendy + 1 }, (_, i) => (i / bendy) * course.length),
    teeth = g.slick ? 0 : round(course.length / g.mm), name = g.slick ? `PJ  ${round(s.w / g.rib)} ribs` : `HTD ${p.mm}M  ${s.w}`,
    flat = unrolled({ level: k.level, pitch: s.pitch, w: s.w, teeth, long: course.length, steps: bends, say: name,
      every: max(52, name.length * min(4.2, s.w * 0.3) * 1.05 + 14),
      mirrored: k.mirrored }), length = g.slick ? course.length : teeth * g.mm;
  for (const pile of flat.piles.values()) pour(k, pile, bent(pile, course, s.pitch, (x) => (x / length) * course.length));
}

/** Copies a pile into the kit, its corners moved by write() */
function pour(k, from, write) {
  const pos = new Float32Array(from.n * 3), nrm = new Float32Array(from.n * 3); write(pos, nrm);
  k.start('rubber', from.n, from.t / 3); const to = k.pile, base = to.n;
  for (let i = 0; i < from.n; i++) {
    const a = i * 3, b = i * 4, q = base + i;
    k.now = { id: from.kind[b], pattern: from.kind[b + 1], shade: from.kind[b + 2] / 255, edge: from.kind[b + 3] / 255,
      tint: [from.tint[b], from.tint[b + 1], from.tint[b + 2]], param: from.tint[b + 3], gloss: from.grain[b + 3] };
    k.corner(pos[a] * 1000, pos[a + 1] * 1000, pos[a + 2] * 1000, nrm[a], nrm[a + 1], nrm[a + 2], from.uv[i * 2], from.uv[i * 2 + 1], 0,
      1, 0); to.kind[q * 4 + 3] = from.kind[b + 3];
  }
  for (let i = 0; i < from.t; i += 3) k.tri(base + from.idx[i], base + from.idx[i + 1], base + from.idx[i + 2]);
}

// ---- roller chain -----------------------------------------------------------------------------------------------

/*
 * How the chains differ. Small ones have no rollers but thick bushes; kart chain has gold plated plates; the big one is plain steel,
 * its inner plates blued by the heat they were hardened with
 */
const CHAINS = {
  25: { outside: 'nickel', inside: ['steel', [0.36, 0.36, 0.37]], rolls: 'steel' },
  35: { outside: ['steel', [0.30, 0.30, 0.31]], inside: ['steel', [0.17, 0.165, 0.17]], rolls: 'steel' },
  219: { outside: ['zinc-yellow', [0.80, 0.58, 0.24]], inside: ['steel', [0.20, 0.195, 0.2]], rolls: 'chrome' },
  40: { outside: ['steel', [0.44, 0.44, 0.45]], inside: ['steel', [0.20, 0.20, 0.235]], rolls: 'chrome' },
};
const chainOf = (chain) => ({ ...PITCHES[chain], ...(CHAINS[chain] ?? CHAINS[35]) });

/** The plate of a link: round about both pins, waisted between them */
function plateOutline(p, high, waist, n) {
  const r = high / 2, w = waist / 2, half = p / 2, out = [], a0 = 0.62;
  const arc = (cx, from, to, m) => { for (let i = 0; i <= m; i++) { const a = from + ((to - from) * i) / m;
    out.push([cx + r * cos(a), r * sin(a)]); } };
  const bow = (way, m) => {                                  // from one round to the other, through the waist
    const x0 = half - r * sin(a0), y0 = r * cos(a0);
    for (let i = 1; i < m; i++) { const t = -1 + (2 * i) / m; out.push([half + way * t * x0, -way * (w + (y0 - w) * t * t)]); }
  };
  arc(p, -PI / 2 - a0, PI / 2 + a0, n);
  bow(-1, max(3, n >> 1));
  arc(0, PI / 2 - a0, (3 * PI) / 2 + a0, n);
  bow(1, max(3, n >> 1));
  return out;
}

const plates = (k, c, y, stuff, slim) => {
  const line = plateOutline(c.mm, c.height * slim, c.height * slim * 0.74, k.fine(13, 6));
  for (const way of [1, -1]) k.on({ at: [0, way * y, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {        // x runs backwards in this frame
    k.scaled(-1, 1, 1, () => k.prism(line, -c.plate / 2, c.plate / 2, stuff,
      { axis: 'z', bevel: k.fine(min(0.18, c.plate * 0.2), 0), crease: 40, face: 'plain' }));
  });
};

/** The free runs of a belt swing a little: not at all where they meet the wheels, most in the middle */
export function swing(course, s) {
  const p = course.parts?.find((q) => s <= q.end); return p?.line ? sin((PI * (s - p.s)) / (p.end - p.s)) : 0;
}

/** A chain too fast for the eye: its plates and rollers drawn out into bands along the course */
export function streaks(k, chain, course) {
  const c = chainOf(chain), a = c.inner / 2, t = c.plate, h = c.height / 2, at = [], frames = [];
  for (const p of course.parts ?? [{ s: 0, end: course.length, from: 0, to: 60 }]) {
    const n = p.line ? 1 : ceil((p.to - p.from) / k.fine(0.07, 0.16)); for (let i = 0; i < n; i++) at.push(p.s + ((p.end - p.s) * i) / n);
  }
  for (const s of at) frames.push(Float64Array.from(course.look(s)));
  const m = course.normal, band = (y0, y1, z, stuff, dim) => {
    const pen = k.pen(stuff), n = at.length, rows = [[y0, -z, 0, -1], [y1, -z, 0, -1], [y1, -z, 1, 0], [y1, z, 1, 0], [y1, z, 0, 1],
      [y0, z, 0, 1], [y0, z, -1, 0], [y0, -z, -1, 0]];
    k.start({ ...pen, made: true, shade: dim }, (n + 1) * 8, n * 8); const base = k.pile.n;
    for (let i = 0; i <= n; i++) {
      const f = frames[i % n]; for (const [y, h_, ny, nz] of rows) k.corner(...[0, 1, 2].map((q) => f[q] + m[q] * y + f[6 + q] * h_),
        ...[0, 1, 2].map((q) => m[q] * ny + f[6 + q] * nz), at[i] ?? course.length, y + h_, f[3], f[4], f[5]);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < 8; j += 2) { const q = base + i * 8 + j; k.tri(q, q + 9, q + 1);
      k.tri(q, q + 8, q + 9); }
  };
  k.within([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], () => {
    for (const way of [1, -1]) {
      const put = (y0, y1, ...more) => band(min(way * y0, way * y1), max(way * y0, way * y1), ...more);
      put(a, a + t, h * 0.86, c.inside, 0.8); put(a + t * 1.07, a + t * 2.07, h * 0.84, c.outside, 0.8);
      put(a + t * 2.07, a + t * 2.3 + c.roller * 0.12, c.roller * 0.27, 'steel', 0.6);
    }
    band(-a, a, c.roller * 0.36, c.rolls, 0.5);
  }, 'z');
}

/** Two plates, pressed on two bushes on which the rollers turn. In the frame of the link: pins at x = 0 and x = pitch, width along y */
export function innerLink(k, chain) {
  const c = chainOf(chain), a = c.inner / 2, r = c.roller / 2, gap = k.fine(0.06, 0), n = k.fine(20, 8);
  plates(k, c, a + c.plate / 2, c.inside, 1);
  for (const x of [0, c.mm]) {
    k.lathe([[r * 0.7, -a + gap], [r, -a + gap, k.fine(r * 0.09, 0)], [r, a - gap, k.fine(r * 0.09, 0)], [r * 0.7, a - gap]], c.rolls,
      { u: x, bevel: 0, n });
    // the end of the bush in the plate
    if (k.near) for (const way of [1, -1]) k.lathe(way > 0 ? [[r * 0.8, a + c.plate - 0.05], [r * 0.8, a + c.plate + 0.03, 0.03],
      [r * 0.5, a + c.plate + 0.03]]
      : [[r * 0.5, -a - c.plate - 0.03], [r * 0.8, -a - c.plate - 0.03, 0.03], [r * 0.8, -a - c.plate + 0.05]], 'steel',
        { u: x, bevel: 0, n });
  }
}

/** Two plates and two pins riveted into them. clip: a joining link, its one plate held by a sprung clip */
export function outerLink(k, chain, { clip = false } = {}) {
  const c = chainOf(chain), a = c.inner / 2 + c.plate * 1.07, pin = c.roller * 0.295,
    end = c.inner / 2 + c.plate * 1.96 + c.roller * 0.25, face = a + c.plate,
    n = k.fine(16, 7); plates(k, c, a + c.plate / 2, c.outside, 0.97);
  for (const x of [0, c.mm]) for (const way of [1, -1]) {
    const own = clip && way > 0, line = own ? [[pin, face - 0.3], [pin, face + (end - face) * 0.22],
      [pin * 0.8, face + (end - face) * 0.3], [pin * 0.8, face + (end - face) * 0.62],
      [pin, face + (end - face) * 0.7], [pin, end, pin * 0.25], [0, end]] : [[pin * 1.08, face - 0.1],
        [pin * 1.08, face + (end - face) * 0.45, pin * 0.12], [pin * 0.86, end, pin * 0.22],
      ...(k.near ? [[pin * 0.42, end], [pin * 0.3, end - pin * 0.16], [0, end - pin * 0.2]] : [[0, end]])];
    const order = way > 0 ? line : line.map(([r, y, f]) => [r, -y, f]).reverse();
    k.lathe(order, 'steel', { u: x, bevel: 0.05, n, crease: 40 });
  }
  if (k.near) for (const way of clip ? [-1] : [1, -1]) k.on({ at: [c.mm / 2, way * face, 0], out: [0, way, 0], up: [0, 0, 1] },
    () => k.text(String(chain), c.outside, { size: c.height * 0.24, how: 'engraved', bold: true, fit: c.mm - c.roller * 0.9, layer: 3 }));
  if (clip) spring();

  // shut end first in the direction it runs, so that nothing can push it off
  function spring() {
    const lo = face + (end - face) * 0.32, hi = face + (end - face) * 0.6, o = c.height * 0.36, in_ = pin * 0.86, x1 = c.mm,
      m = k.fine(14, 3), line = [];
    for (let i = 0; i <= m; i++) { const t = -2.45 + (4.9 * i) / m; line.push([x1 + o * cos(t), o * sin(t)]); }
    line.push([x1 * 0.5, o * 0.78], [x1 * 0.12, o * 0.86], [-o * 0.75, o * 0.98], [-o * 0.98, o * 0.62], [-pin * 0.9, pin * 0.62],
      [-pin * 0.2, in_], [pin * 0.7, in_ * 0.72],
      [pin * 1.6, pin * 0.34], [x1 - pin * 1.5, pin * 0.34]);
    for (let i = 0; i <= m; i++) { const t = 2.6 - (5.2 * i) / m; line.push([x1 + in_ * cos(t), in_ * sin(t)]); }
    line.push([x1 - pin * 1.5, -pin * 0.34], [pin * 1.6, -pin * 0.34], [pin * 0.7, -in_ * 0.72], [-pin * 0.2, -in_],
      [-pin * 0.9, -pin * 0.62], [-o * 0.98, -o * 0.62], [-o * 0.75, -o * 0.98],
      [x1 * 0.12, -o * 0.86], [x1 * 0.5, -o * 0.78]);
    k.on({ at: [0, 0, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => k.scaled(-1, 1, 1,
      () => k.prism(line, lo, hi, ['spring-steel', [0.62, 0.61, 0.6]],
      { axis: 'z', bevel: k.fine(0.07, 0), crease: 50, face: 'plain' })));
  }
}

/** Five links of it in a row along X, the fourth a joining link with its clip. s: { pitch, links } */
export function chainpiece(k, s) {
  const c = PITCHES[s.pitch], n = s.links; for (let i = 0; i < n; i++) k.move((i - n / 2) * c.mm, 0, 0, () => {
    if (i % 2) k.stamp(`outer ${s.pitch} ${i === 3}`, (own) => { own.axis = 'y'; outerLink(own, s.pitch, { clip: i === 3 }); });
    else k.stamp(`inner ${s.pitch}`, (own) => { own.axis = 'y'; innerLink(own, s.pitch); });
  });
}
