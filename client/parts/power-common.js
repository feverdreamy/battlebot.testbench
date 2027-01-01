// What the electrical parts share: film pulled over things, solder, circuit boards and what stands on them, heat sinks, wires of a port.
// power.js is the door; power-packs.js, power-esc.js, power-boards.js, power-boxes.js and power-loose.js draw the parts.
import { add, circle, clamp, cross, hash, rect, sub, unit } from './kit.js';
import { chip, lead, smd, vias } from './bits.js';

const { PI, abs, cos, hypot, max, min, round, sin } = Math;

export const RED = '#b3161b', BLACK = '#17181a', YELLOW = '#d8b11f', WHITE = '#dcd9cf', BLUE = '#2457b4';
/** Colours of the wires of a port, as core/catalog/forms/electrics.js has them */
export const WIRES = { dc: [RED, BLACK], battery: [RED, BLACK], phase: [BLACK, RED, YELLOW], signal: [BLACK, RED, WHITE] };

/** The same colour, darker (k < 1) or lighter, as hex */
export function shadeOf(hex, k) {
  return `#${[1, 3, 5].map((i) => clamp(round(parseInt(hex.slice(i, i + 2), 16) * k), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}
/** t of the way from one colour to another */
export function blend(a, b, t) {
  const at = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => clamp(round(at(a, i) + (at(b, i) - at(a, i)) * t), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}
/** How bright a colour looks, 0..1 */
export const lightness = (hex) => [[1, 0.3], [3, 0.59], [5, 0.11]].reduce((s, [i, w]) => s + (parseInt(hex.slice(i, i + 2), 16) / 255) * w, 0);

/** The same stuff without rubbed edges: what came out of its box this morning */
export const fresh = (k, stuff) => ({ ...k.pen(stuff), wears: false });

export const figure = (x) => `${+Number(x).toPrecision(3)}`;

// ---------------------------------------------------------------------------------------------------------------
// Skins: what has no straight section

/** A rectangle with round corners as a ring of points that always has the same number: [[y, z], …], n for each corner */
export function softRect(w, h, r, n = 4, cx = 0, cy = 0) {
  const out = [], q = min(r, w / 2 - 0.01, h / 2 - 0.01);
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) {
    const a = (from + i / n) * (PI / 2); out.push([cx + sx * (w / 2 - q) + q * cos(a), cy + sy * (h / 2 - q) + q * sin(a)]);
  }
  return out;
}

/*
 * A smooth skin over rings of points [x, y, z] that all have the same number of points: film, foil, a blob of solder. Two rings close together make
 * an edge. caps: a fan over the first and the last ring · open: the rings do not close (a sheet), and `up` says which side is outside
 */
export function skin(k, rings, stuff, { caps = [false, false], open = false, up = null, grain = 'along' } = {}) {
  const rows = rings.length, n = rings[0].length, across = open ? n : n + 1, normals = [], P = (i, j) => rings[i][(j + n) % n];
  let way = 0;
  for (let i = 0; i < rows; i++) {
    const mid = rings[i].reduce((a, p) => add(a, p, 1 / n), [0, 0, 0]), row = [];
    for (let j = 0; j < n; j++) {
      const du = open ? sub(P(i, min(n - 1, j + 1)), P(i, max(0, j - 1))) : sub(P(i, j + 1), P(i, j - 1)),
        dv = sub(P(min(rows - 1, i + 1), j), P(max(0, i - 1), j)), v = cross(du, dv), l = hypot(...v);
      row.push(l > 1e-9 ? v.map((x) => x / l) : null);
      if (l > 1e-9) way += l * (up ? v[0] * up[0] + v[1] * up[1] + v[2] * up[2]
        : sub(P(i, j), mid).reduce((s, x, c) => s + x * v[c], 0));
    }
    normals.push(row);
  }
  const sign = way < 0 ? -1 : 1;
  k.start(stuff, rows * across + (caps[0] ? n + 1 : 0) + (caps[1] ? n + 1 : 0), rows * n * 2 + n * 2);
  const first = k.pile.n; let s = 0;
  for (let i = 0; i < rows; i++) {
    let v = 0; if (i) s += hypot(...sub(P(i, 0), P(i - 1, 0)));
    for (let j = 0; j < across; j++) {
      const p = P(i, j), q = normals[i][j % n] ?? normals[i][(j + 1) % n] ?? normals[max(0, i - 1)][j % n] ?? [0, 0, 1],
        g = unit(sub(P(min(rows - 1, i + 1), j), P(max(0, i - 1), j)));
      if (j) v += hypot(...sub(p, P(i, j - 1)));
      const at = grain === 'along' ? [s, v] : [v, s];
      k.corner(p[0], p[1], p[2], q[0] * sign, q[1] * sign, q[2] * sign, at[0], at[1], g[0], g[1], g[2]);
    }
  }
  const quad = (a, b, c, d) => (sign > 0 ? (k.tri(a, b, c), k.tri(a, c, d)) : (k.tri(a, c, b), k.tri(a, d, c)));
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < across; j++) {
    const a = first + i * across + j; quad(a, a + 1, a + across + 1, a + across);
  }
  for (const end of [0, 1]) {
    if (!caps[end]) continue;
    const i = end ? rows - 1 : 0, mid = rings[i].reduce((a, p) => add(a, p, 1 / n), [0, 0, 0]),
      out = unit(sub(mid, rings[end ? max(0, rows - 2) : min(1, rows - 1)].reduce((a, p) => add(a, p, 1 / n), [0, 0, 0]))), at = k.pile.n;
    k.corner(...mid, ...out, 0, 0, 1, 0, 0);
    for (const p of rings[i]) k.corner(...p, ...out, p[0] - mid[0], p[1] - mid[1], 1, 0, 0);
    for (let j = 0; j < n; j++) {
      const a = at + 1 + j, b = at + 1 + ((j + 1) % n); if ((sign > 0) === !!end) k.tri(at, a, b); else k.tri(at, b, a);
    }
  }
}

/*
 * Heat-shrink pulled tight over a board with things on it, from x0 to x1. y: half its width · low: its underside · high(x, y): how high whatever
 * lies under it stands there · edge: how high it is at its sides · xs: where it is cut into rings, 0..1, when even steps are not good enough. Its
 * ends are open: one sees the thickness of the film and into the dark
 */
export function drape(k, { x0, x1, y, low, high, edge, xs = null, nx = k.fine(34, 9), ny = k.fine(20, 7), r = 1.2, wall = 0.35 }, stuff) {
  const rings = [], arc = k.fine(3, 1), section = (x, inn = 0) => {
    const Y = y - inn, out = [], bottom = low + inn, c = min(r, (edge(x) - inn - bottom) * 0.45),
      top = (v, drop) => out.push([x, v, max(bottom + c, high(x, v) - inn - drop)]);
    for (let j = 0; j <= arc; j++) { const a = (PI / 2) * (j / arc); out.push([x, Y - c + c * sin(a), bottom + c - c * cos(a)]); }
    for (let j = 0; j <= arc; j++) { const a = (PI / 2) * (j / arc); top(Y - c + c * cos(a), c * (1 - sin(a))); }
    for (let j = 1; j < ny; j++) top((Y - c) * (1 - (2 * j) / ny), 0);
    for (let j = arc; j >= 0; j--) { const a = (PI / 2) * (j / arc); top(-(Y - c + c * cos(a)), c * (1 - sin(a))); }
    for (let j = arc; j >= 0; j--) { const a = (PI / 2) * (j / arc); out.push([x, -(Y - c + c * sin(a)), bottom + c - c * cos(a)]); }
    return out;
  };
  const inner = k.near ? [[x0 + 2.2, wall], [x0 + 0.05, wall], [x0, wall * 0.5]] : [], lip = k.near ? 0.12 : 0;
  for (const [x, inn] of inner) rings.push(section(x, inn));
  for (const t of xs ?? steps(nx + 1, (i, f) => f)) rings.push(section(x0 + lip + (x1 - x0 - 2 * lip) * t));
  for (const [x, inn] of [...inner].reverse()) rings.push(section(x1 + x0 - x, inn));
  skin(k, rings, stuff, { caps: k.near ? [false, false] : [true, true] });
  if (k.near) for (const x of [x0 + 2, x1 - 2.1]) {                              // the dark inside
    const top = edge(x) - wall - 0.1;
    k.block([x, -y + wall + 0.1, low + wall + 0.1], [x + 0.1, y - wall - 0.1, top], 'dark',
      { bevel: 0, axis: 'x', corner: min(r, (top - low) * 0.45) });
  }
}

/** A bump with soft shoulders for drape's high(): 1 inside a w × h field round x, y; 0 when `soft` mm away */
export const bump = (x, y, w, h, soft = 1.2) => (px, py) => {
  const d = hypot(max(0, abs(px - x) - w / 2), max(0, abs(py - y) - h / 2)) / soft; return d >= 1 ? 0 : (1 - d * d) ** 2;
};

/** A pad with solder run onto it, w × h, `high` in the middle. In the frame of the board, at x, y */
export function tin(k, x, y, w, h, high, { r = 0.3 } = {}) {
  k.move(x, y, 0, () => k.stamp(`tin ${w.toFixed(2)} ${h.toFixed(2)} ${high.toFixed(2)}`, (own) => {
    const steps = own.near ? [[1, 0], [0.96, 0.4], [0.82, 0.76], [0.55, 0.96], [0.2, 1]] : [[1, 0], [0.94, 0.62], [0.6, 1]],
      n = own.near ? 3 : 1;
    if (own.near) own.panel(0, 0, w + 0.35, h + 0.35, ['solder', '#c9b98a'], { layer: 1, round: min(w, h) * r });
    skin(own, steps.map(([s, z]) => softRect(w * s, h * s, min(w, h) * r * s, n).map(([a, b]) => [a, b, z * high])), 'solder',
      { caps: [false, true], grain: 'around' });
  }));
}

/** A cable gland of rubber: a foot and three rings, from the surface of the frame outward. r0 at the foot, r1: of the cable */
export function gland(k, r0, r1, long, { stuff = ['rubber', '#151517'], rings = 3 } = {}) {
  if (!k.near) { k.cone(r0, r1 * 1.1, 0, long, stuff); return; }
  const line = [[r1, 0], [r0, 0], [r0, long * 0.18]];
  for (let i = 0; i < rings; i++) {
    const a = 0.24 + (0.7 * i) / rings, b = a + 0.42 / rings, r = (t) => r0 + (r1 * 1.15 - r0) * t;
    line.push([r(a) * 0.84, long * a], [r(a), long * (a + 0.02)],
      [r(b), long * b], [r(b) * 0.84, long * (b + 0.02)]);
  }
  line.push([r1 * 1.12, long * 0.96], [r1, long]); k.lathe(line, stuff, { axis: 'z', bevel: 0, crease: 50, n: clamp(k.round(r0), 14, 22) });
}

/*
 * An electrolytic capacitor on its foot, or lying along `out`: a sleeve shrunk over the can and its bead, a top scored so that it opens when it has to,
 * the pale stripe on the side of minus. minus: where that is, in degrees
 */
export function elko(k, d, high, { at = [0, 0, 0], out = [0, 0, 1], up = null, sleeve = '#20242e', mark = [], minus = 0, print = '#d8dade' } = {}) {
  const r = d / 2, n = k.fine(clamp(k.round(r), 18, 32), d > 10 ? 16 : 10), bead = min(high * 0.13, r * 0.6), film = ['film', sleeve];
  k.on({ at, out, up }, () => {
    k.lathe(k.near ? [[r * 0.8, 0.02], [r * 0.97, 0], [r, r * 0.05], [r, bead * 0.72], [r * 0.925, bead], [r * 0.925, bead * 1.12],
      [r, bead * 1.42], [r, high - r * 0.1],
      [r * 0.95, high - r * 0.02], [r * 0.8, high]] : [[r, 0], [r, high]], film, { n, crease: 60, bevel: 0 });
    k.rod(r * 0.82, high - 0.4, high - 0.04, ['aluminium', '#cdd0d5'], { n, bevel: 0, ends: [false, true] });
    k.on({ at: [0, 0, 0], out: [0, 0, -1] }, () => k.ring(0, r * 0.86, ['rubber', '#17171a'], { n, layer: 1 }));
    if (!k.near) {
      if (d > 10) k.on({ turn: minus }, () => {
        const lift = r * 0.025;
        k.on({ at: [0, -r, high * 0.56], out: [0, -1, 0], up: [0, 0, 1] },
          () => k.panel(0, 0, r * 0.62, high * 0.74, ['ink', print], { wrap: r, layer: 1, lift }));
        for (const side of [1, -1]) k.on({ at: [side * r, 0, high * 0.56], out: [side, 0, 0], up: [0, side, 0] },
          () => mark.slice(0, 2).forEach((line, i) => k.text(line, ['ink', print],
          { y: (0.5 - i) * r * 0.58, size: r * 0.34, roll: r, bold: !i, fit: high * 0.7, lift })));
      });
      return;
    }
    k.on({ at: [0, 0, high - 0.04], turn: minus }, () => {
      for (const t of [0, 60, 120]) k.on({ turn: t }, () => k.panel(0, 0, r * 1.25, r * 0.04, ['dark', '#4c4d52'], { layer: 1 }));
    });
    k.on({ turn: minus }, () => {
      k.on({ at: [0, -r, high * 0.56], out: [0, -1, 0], up: [0, 0, 1] }, () => {
        k.panel(0, 0, r * 0.62, high * 0.74, ['ink', print], { wrap: r, layer: 1 });
        for (const y of [-0.24, 0, 0.24]) k.panel(0, y * high, r * 0.3, r * 0.1, ['ink', sleeve], { wrap: r, layer: 2 });
      });
      for (const side of [1, -1]) k.on({ at: [side * r, 0, high * 0.56], out: [side, 0, 0], up: [0, side, 0] }, () => {
        const size = min(r * 0.36, high * 0.13);
        mark.forEach((line, i, all) => k.text(line, ['ink', print], { y: ((all.length - 1) / 2 - i) * size * 1.6,
          size: i ? size * 0.85 : size, roll: r, bold: !i, fit: high * 0.7 }));
      });
    });
  });
}

/** The stubs of cable the catalogue gives a part: straight from x (where they come out) to where the port says they end */
export function wires(k, port, od, { from, colours = WIRES[port.type] ?? WIRES.dc, print = null, strip = od * 1.3 } = {}) {
  port.padsAt.forEach((tip, i) => {
    const back = add(tip, port.dir, -hypot(...sub(tip, [from, tip[1], tip[2]])));
    lead(k, [back, tip], od, colours[i % colours.length], { strip, smooth: false, print: i ? null : print });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Circuit boards. The frame inside on(): x, y on the board, z up from it

/** Glass fibre with a coloured mask on both faces. holes: [[x, y, d], …], with a ring of tinned copper round each */
export function pcb(k, outline, holes, low, top, colour, { rings = true, corner = 0 } = {}) {
  const cut = holes.map(([x, y, d]) => circle(d / 2, k.fine(clamp(round(d * 8), 12, 28), 6), x, y)), all = [outline, ...cut],
    flat = { axis: 'z', bevel: 0, corner };
  if (!k.near) {
    k.prism(all, low, top, ['mask', colour], flat);
    if (rings) for (const [x, y, d] of holes) k.on({ at: [x, y, top] },
      () => k.ring(d / 2, d / 2 + max(0.35, d * 0.28), 'solder', { layer: 1, n: 8 }));
    return;
  }
  k.prism(all, low + 0.035, top - 0.035, 'fr4', { ...flat, caps: [false, false] });
  k.prism(all, top - 0.035, top, ['mask', colour], { ...flat, caps: [false, true] });
  k.prism(all, low, low + 0.035, ['mask', colour], { ...flat, caps: [true, false] });
  if (rings) for (const [x, y, d] of holes) for (const [z, out] of [[top, [0, 0, 1]], [low, [0, 0, -1]]]) k.on({ at: [x, y, z], out },
    () => k.ring(d / 2, d / 2 + max(0.35, d * 0.28), 'solder', { layer: 1 }));
}
export const plate = (l, w, r) => rect(l, w).map((p) => [...p, r]);

/** Which places of a board are taken, so that small parts and print find their own */
export class Room {
  constructor(l, w, margin = 0.7) { Object.assign(this, { x: l / 2 - margin, y: w / 2 - margin, taken: [] }); }
  take(x, y, w, h, gap = 0.3) { this.taken.push([x - w / 2 - gap, y - h / 2 - gap, x + w / 2 + gap, y + h / 2 + gap]); return this; }
  free(x, y, w, h) {
    const [a, b, c, d] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    return a >= -this.x && c <= this.x && b >= -this.y && d <= this.y && !this.taken.some((t) => a < t[2] && c > t[0] && b < t[3] && d > t[1]);
  }
}

/*
 * The small things every chip needs around it: capacitors, resistors, a diode here and there, side by side along its edges as a machine sets
 * them down. most: how many
 */
export function company(k, room, [x, y, w, h], { most = 10, size = 1.6, seed = 1, sides = 'nesw', gap = 0.9, mask = null } = {}) {
  if (!k.near) return;
  const wide = size * 0.52; let made = 0, n = seed * 17;
  const rows = [['n', 0, 1], ['e', 1, 0], ['s', 0, -1], ['w', -1, 0]].filter(([s]) => sides.includes(s));
  for (const [, ox, oy] of rows) {
    const long = ox ? h : w, step = wide + 0.55, count = max(1, round(long / step));
    for (let i = 0; i < count && made < most; i++) {
      const off = (i - (count - 1) / 2) * step, px = x + ox * (w / 2 + gap + size / 2) + (ox ? 0 : off),
        py = y + oy * (h / 2 + gap + size / 2) + (ox ? off : 0), lying = !!ox, pick = hash(n++);
      if (pick > 0.86 || !room.free(px, py, lying ? size : wide, lying ? wide : size)) continue;
      const kind = pick < 0.5 ? 'capacitor' : pick < 0.8 ? 'resistor' : 'diode';
      smd(k, px, py, size, kind, { turn: lying ? 0 : 90, colour: kind === 'capacitor' ? ['#a48458', '#b59a6d', '#8c7350'][made % 3] : null,
        mark: kind === 'resistor' && size > 1.4 ? ['103', '472', '100', '331'][made % 4] : null });
      room.take(px, py, lying ? size : wide, lying ? wide : size, 0.12); made++;
    }
  }
  if (mask) vias(k, Array.from({ length: 5 }, (_, i) => [x + (hash(n + i) - 0.5) * (w + 6), y + (hash(n + i + 9) - 0.5) * (h + 6)])
    .filter(([a, b]) => room.free(a, b, 0.7, 0.7)), 0.55, mask);
}

/** A power transistor lying flat with its cooling face soldered down: 5 × 6 mm and the like. big: with a metal tab that shows (TO-263) */
export function mosfet(k, x, y, w, h, t, { turn = 0, mark = null, tab = false } = {}) {
  if (!tab) {
    k.on({ at: [x, y, 0], turn }, () => {
      if (k.near) {
        k.panel(0, 0, w + 0.5, h + 0.7, 'solder', { layer: 1, round: 0.25 });
        for (const side of [-1, 1]) for (let i = 0; i < 4; i++) k.block([(i - 1.5) * w * 0.235 - w * 0.07, side * h * 0.5 - 0.22, 0],
          [(i - 1.5) * w * 0.235 + w * 0.07, side * h * 0.5 + 0.22, 0.28], 'solder', { bevel: 0 });
      }
      chip(k, 0, 0, w, h, { t, pins: 'qfn', mark });
    });
    return;
  }
  k.on({ at: [x, y, 0], turn }, () => {
    const body = h * 0.6, y0 = -h * 0.08;
    if (k.near) k.panel(0, h * 0.27, w * 1.05, h * 0.5, 'solder', { layer: 1, round: 0.3 });
    k.block([-w * 0.46, y0, 0.05], [w * 0.46, h * 0.5, t * 0.28], ['solder', '#c6c7cb'], { bevel: 0.12, corner: 0.5 });
    k.block([-w / 2, y0 - body * 0.55, 0.1], [w / 2, y0 + body * 0.5, t], 'chip', { bevel: min(0.35, t * 0.15) });
    if (k.near) for (const s of [-1, 0, 1]) {
      const long = s ? h * 0.5 : h * 0.36, px = s * w * 0.27;
      k.block([px - w * 0.05, -long, t * 0.42], [px + w * 0.05, y0 - body * 0.5, t * 0.56], 'solder', { bevel: 0.05 });
      if (s) k.block([px - w * 0.05, -long - 0.1, 0], [px + w * 0.05, -long + t * 0.18, t * 0.56], 'solder', { bevel: 0.05 });
      if (s) k.block([px - w * 0.06, -h * 0.5 - 0.35, 0], [px + w * 0.06, -long + 0.2, 0.18], 'solder', { bevel: 0.05 });
    }
    if (mark && k.near) k.on({ at: [0, y0 - body * 0.03, t] }, () => [mark].flat().forEach((line, i, a) => k.text(line, ['ink', '#8e8f92'],
      { y: ((a.length - 1) / 2 - i) * h * 0.13, size: min(1.3, h * 0.085), fit: w * 0.8 })));
  });
}

/** An iron powder ring wound with copper, lying on the board */
export function toroid(k, x, y, d, high, { turns = 14, wire = null, core = '#c9b13a', colour = null, standing = false, turn = 0 } = {}) {
  const w = wire ?? d * 0.075, ro = d / 2 - w, ri = ro * 0.52, h = high - 2 * w - 0.2, n = k.fine(round(turns * 9), round(turns * 3)),
    path = [], a = (ro - ri) / 2 + w * 0.52, b = h / 2 + w * 0.52, mid = (ro + ri) / 2;
  const draw = () => {
    k.tube(ro, ri, -h / 2, h / 2, ['ceramic', core], { axis: 'z', bevel: 0.5, n: k.fine(32, 12) });
    for (let i = 0; i <= n; i++) {                              // round the ring once, and round its section with every turn
      const t = i / n, phi = 0.35 + t * (2 * PI - 0.7), q = t * turns * 2 * PI, c = cos(q), s = sin(q),
        f = 1 / max(abs(c), abs(s), 0.0001), g = 0.84 * f + 0.16 * 1, r = mid + a * c * min(g, 1.32), z = b * s * min(g, 1.32);
      path.push([r * cos(phi), r * sin(phi), clamp(z, -b, b)]);
    }
    // both ends go down to the board
    for (const end of [0, path.length - 1]) {
      const [px, py] = path[end], foot = [px, py, -b - 0.1]; if (end) path.push(foot); else path.unshift(foot);
    }
    k.pipe(path, w / 2, ['enamel', colour], { smooth: false, sides: k.fine(7, 3), ends: 'flat' });
  };
  k.on(standing ? { at: [x, y, d / 2], out: [cos(turn), sin(turn), 0] } : { at: [x, y, h / 2 + w + 0.1], turn }, draw);
}

/** A screw terminal for n wires that come from -y of the frame: a plastic block, slotted screws, dark mouths */
export function screwTerminal(k, x, y, n,
  { pitch = 5, deep = pitch * 1.5, high = pitch * 2, colour = '#1f7a3c', turn = 0, mouth = high * 0.36 } = {}) {
  k.on({ at: [x, y, 0], turn }, () => {
    const w = n * pitch, body = ['nylon', colour];
    k.prism([[-deep / 2, 0], [deep / 2, 0], [deep / 2, high * 0.62], [deep * 0.2, high], [-deep * 0.42, high], [-deep / 2, high * 0.9]]
      .map(([a, b]) => [a, b]), -w / 2, w / 2, body, { axis: 'x', bevel: 0.2 });
    if (!k.near) return;
    for (let i = 0; i < n; i++) {
      const px = (i - (n - 1) / 2) * pitch;
      k.on({ at: [px, -deep / 2, mouth], out: [0, -1, 0], up: [0, 0, 1] }, () => {
        const tall = min(high * 0.46, mouth * 1.9); k.panel(0, 0, pitch * 0.8, tall, ['dark', '#0a0b0a'], { layer: 1 });
        k.panel(0, tall * 0.36, pitch * 0.7, tall * 0.26, 'zinc', { layer: 2 });
      });
      k.on({ at: [px, -deep * 0.1, high] }, () => {
        k.ring(0, pitch * 0.33, ['dark', '#0d1a10'], { layer: 1 });
        k.rod(pitch * 0.27, -0.2, 0.1, 'zinc', { bevel: 0.1, n: 16 });
        k.on({ at: [0, 0, 0.1], turn: 20 + i * 31 }, () => k.panel(0, 0, pitch * 0.52, pitch * 0.08, ['dark', '#1a1a1c'], { layer: 1 }));
      });
      if (i) k.block([px - pitch / 2 - 0.12, -deep / 2 - 0.02, 0.2], [px - pitch / 2 + 0.12, deep * 0.1, high + 0.02], ['dark', '#0b2412'],
        { bevel: 0 });
    }
  });
}

/** A white wire-to-board socket standing on the board, n contacts, open upward */
export function socket(k, x, y, n, { pitch = 2, deep = 4.4, high = 5.6, turn = 0, colour = '#ebe7da' } = {}) {
  k.on({ at: [x, y, 0], turn }, () => {
    const w = n * pitch + 2, t = 0.55, white = ['nylon', colour];
    k.prism([rect(w, deep), rect(w - 2 * t, deep - 2 * t)], 0.6, high, white, { bevel: 0.15 });
    k.block([-w / 2, -deep / 2, 0], [w / 2, deep / 2, 1.1], white, { bevel: 0.15 });
    if (!k.near) return;
    for (const s of [-1, 1]) k.block([s * w * 0.26 - 0.6, -deep / 2 - 0.03, high * 0.45], [s * w * 0.26 + 0.6, -deep / 2 + t + 0.03, high + 0.02],
      ['dark', '#3b3a35'], { bevel: 0 });
    for (let i = 0; i < n; i++) k.block([(i - (n - 1) / 2) * pitch - 0.25, -0.25, 1], [(i - (n - 1) / 2) * pitch + 0.25, 0.25, high * 0.8],
      'solder', { bevel: 0.08 });
  });
}

/** A metal USB socket at the edge of a board, its mouth looking along +x of the frame */
export function usb(k, x, y, { wide = 8.9, deep = 7.2, high = 3.2, turn = 0 } = {}) {
  k.on({ at: [x, y, 0], turn }, () => {
    const r = high * 0.48, shell = softRect(wide, high, r, k.fine(5, 2), 0, high / 2 + 0.05),
      inside = softRect(wide - 0.7, high - 0.7, r - 0.35, k.fine(5, 2), 0, high / 2 + 0.05);
    k.prism([shell, inside], -deep / 2, deep / 2, 'stainless', { axis: 'x', bevel: 0.08, crease: 50 });
    k.prism([inside], -deep / 2 + 0.2, deep / 2 - (k.near ? 5.2 : 0.4), 'dark', { axis: 'x', bevel: 0, crease: 50 });
    if (k.near) k.block([-deep / 2 + 1, -wide * 0.36, high / 2 - 0.3], [deep / 2 - 0.7, wide * 0.36, high / 2 + 0.4],
      ['nylon-glass', '#1a1b1e'], { bevel: 0.1 });
    if (k.near) for (const s of [-1, 1]) for (const px of [-deep * 0.3, deep * 0.2]) k.block([px - 0.6, s * wide * 0.5 - 0.2, 0],
      [px + 0.6, s * wide * 0.5 + 0.45, 0.8], 'solder', { bevel: 0.15 });
  });
}

/*
 * An extruded heat sink along x: a base from `low` to `base`, fins up to `top`. land: share of its width that stays a solid block in the
 * middle, for lettering
 */
export function finned(k, { x0, x1, w, low, base, top, fins, land = 0, thin = 0.42 }, stuff) {
  const out = [[w / 2, low], [w / 2, base + 0.01]], half = max(1, round((fins * (1 - land)) / 2)), room = (w * (1 - land)) / 2,
    pitch = room / half, t = pitch * thin, row = [];
  for (const side of [1, -1]) for (let i = 0; i < half; i++) {
    const y = side * (w / 2 - i * pitch - t / 2); row.push([y - t / 2, y + t / 2]);
  }
  if (land) row.push([-w * land * 0.5, w * land * 0.5]);
  row.sort((a, b) => b[0] - a[0]); out.length = 1;
  row.forEach(([a, b], i) => {
    const slim = i && b - a < w * 0.2 ? t * 0.1 : 0, tip = min(0.35, t * 0.3);
    if (i) out.push([b, base, min(0.5, pitch * 0.18)]);
    out.push([b - (i ? slim : 0), top, tip], [a + (i < row.length - 1 ? slim : 0), top, tip]);
    if (i < row.length - 1) out.push([a, base, min(0.5, pitch * 0.18)]);
  });
  out.push([-w / 2, low]);
  k.prism(out, x0, x1, stuff, { axis: 'x', bevel: min(0.4, t * 0.3), corner: 0.12, grain: 'along', crease: 40 });
}

/** The end of a threaded stud, along z from a to b */
export function stud(k, d, pitch, a, b, stuff = 'brass') {
  const r = d * 0.485, c = min(pitch * 0.7, (b - a) * 0.4), n = k.fine(clamp(k.round(r), 16, 28), 8),
    pen = typeof stuff === 'string' ? { stuff } : { stuff: stuff[0], colour: stuff[1] };
  k.lathe([[r, a], [r, b - c]], { ...pen, pattern: 'thread', pitch }, { axis: 'z', bevel: 0, n });
  k.lathe([[r, b - c], [r - c, b], [0, b]], stuff, { axis: 'z', bevel: 0, crease: 20, n });
}

/** Amber tape round something: a flat band with a second edge where it ends */
export const KAPTON = ['tape', '#b9731a'];
export const steps = (n, f) => Array.from({ length: n }, (_, i) => f(i, n > 1 ? i / (n - 1) : 0.5));
