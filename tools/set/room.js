// One room of the house: walls that can go away one by one, the front with its window, the owner's shelf, the saw, the machine,
// the gate and the lift. What an owner brings along (parts on the shelf, the robot, loose parts) is put there by the page.
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { bandsaw } from './bandsaw.js';
import { bench, clutter, looseThings } from './bench.js';
import { ball, box, circle, random, rect, rod, round, slab, tube, turn } from './kit.js';
import { carton } from './store.js';
import { BOUNCE_WALL, BOXLIGHT, GATE, lamp, OWN, PANE, PANE_POWER, portal, W } from './plan.js';
import { pendant, tone } from './lamps.js';
import * as P from './props.js';

const wide = W.x1 - W.x0, deep = W.y1 - W.y0, high = W.h, mx = (W.x0 + W.x1) / 2, my = (W.y0 + W.y1) / 2;
export const ply = { stuff: 'ply', colour: C.birch, lux: 40, wear: 0.05, wob: 0.0016 };     // where the house is cut open one sees its layers
const skin = { stuff: 'plaster', colour: C.rose, bounce: BOUNCE_WALL, lux: 44, wob: 0.003, wear: 0 };
const cove = { stuff: 'wood', colour: C.beech, lux: 40, wob: 0.0016, wear: 0.1 };
export const as = (s, tag, make) => { const was = s.tag; s.tag = tag; make(); s.tag = was; };

export function room(s) {
  s.tag = 'room';
  floor(s);
  as(s, 'left', () => leftWall(s));
  as(s, 'right', () => rightWall(s));
  as(s, 'back', () => { backWall(s); shelf(s); });
  as(s, 'front', () => frontWall(s));
  as(s, 'ceiling', () => ceiling(s));
  as(s, 'gate', () => gate(s));
  bench(s, { colour: OWN, number: 0, busy: true });
  clutter(s, OWN);
  as(s, 'tools', () => { s.loose = true; looseThings(s); s.loose = false; });
  P.steps(s, [-0.27, 0.835, 0], 180, C.yolk, 0.55);
  s.within({ at: [-1.72, 1.86, 0], rot: [0, 0, 58] }, () => bandsaw(s));
  s.within({ at: [-1.76, 3.14, 0], rot: [0, 0, 74] }, () => machine(s));
  as(s, 'pendant', () => pendant(s, [0.10, 2.45, 1.80], OWN, 5));
  as(s, 'plate', () => s.within({ at: [mx, W.y0 - 0.004, -0.14], rot: [90, 0, 0] }, () => s.add(slab(rect(1.35, 0.185, 0.05), 0.018, 0.005), {
    stuff: 'enamel', colour: OWN, at: [0, 0, 0.008], lux: 60, wear: 0.15,
  })));
}

// ------------------------------------------------------------------------------------------------ the shell

function floor(s) {
  const rand = random(5), nx = 7, size = wide / nx, tile = box(size - 0.005, size - 0.005, 0.03, 0.005, { seg: 1, cut: 1 });
  // only half as thick as it looks from the front (house/frame.js): below it hangs the light box of the room underneath
  s.add(box(wide + 2 * W.t, deep + W.t, 0.11, 0.006, { cut: 0.5 }), { ...ply, at: [mx, my + W.t / 2, -0.085], lux: 50 });
  for (let i = 0; i < nx; i++) for (let j = 0; W.y0 + (j + 0.5) * size < W.y1; j++) s.add(tile, {
    stuff: 'floor', colour: tone((i + j) % 2 ? C.floorA : C.floorB, 0.96 + rand() * 0.08),
    at: [W.x0 + (i + 0.5) * size, W.y0 + (j + 0.5) * size, -0.015 - rand() * 0.002],
    rot: [(rand() - 0.5) * 0.2, (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.3], lux: 46, wob: 0, grain: rand() < 0.5 ? 'x' : 'y', wear: 0,
  });
}

// A strip of beech where wall and ceiling meet. It also covers the gap the sun would shine through
const strip = (s, long, at, turned) => s.add(box(long, 0.045, 0.060, 0.010, { cut: 0.5 }), { ...cove, at, rot: [0, 0, turned], grain: 'x' });

function leftWall(s) {
  const side = [[-deep / 2, 0], [deep / 2, 0], [deep / 2, high], [-deep / 2, high]];
  s.add(box(W.t - 0.012, deep, high, 0.004, { cut: 0.6 }), { ...ply, at: [W.x0 - W.t / 2, my, high / 2], thick: 'x', grain: 'z' });
  s.add(slab(side, 0.012, 0.002, { seg: 1 }), { ...skin, at: [W.x0 - 0.006, my, 0], rot: [90, 0, 90] });
  boards(s, W.y0, W.y1, (y) => [W.x0 + 0.012, y], 90);
  strip(s, deep, [W.x0 + 0.022, my, high - 0.030], 90);
}

const opening = (g) => round([
  [GATE.y0 - my - g, 0, 0], [GATE.y0 - my - g, GATE.h + g], [GATE.y1 - my + g, GATE.h + g], [GATE.y1 - my + g, 0, 0],
], 0.20 + g, { steps: 8, closed: false });

function rightWall(s) {
  const gated = [[-deep / 2, 0], ...opening(0), [deep / 2, 0], [deep / 2, high], [-deep / 2, high]];
  s.add(slab(gated, W.t - 0.034, 0.003, { seg: 1 }), { ...ply, at: [W.x1 + W.t / 2 - 0.004, my, 0], rot: [90, 0, 90] });
  s.add(slab(gated, 0.010, 0.002, { seg: 1 }), { colour: C.shaft, at: [W.x1 + W.t - 0.006, my, 0], rot: [90, 0, 90], lux: 24, wear: 0, grain: 'z' });
  s.add(slab(gated, 0.012, 0.002, { seg: 1 }), { ...skin, at: [W.x1 + 0.006, my, 0], rot: [90, 0, 90] });
  // closes the gap between two storeys on the side of the shaft
  s.add(box(0.010, deep - 0.02, W.slab, 0.002, { seg: 1, cut: 0.6 }), { colour: C.shaft, at: [W.x1 + W.t - 0.006, my, -W.slab / 2], lux: 24, wear: 0 });
  boards(s, W.y0, GATE.y0 - 0.12, (y) => [W.x1 - 0.012, y], 90);
  boards(s, GATE.y1 + 0.12, W.y1, (y) => [W.x1 - 0.012, y], 90);
  strip(s, deep, [W.x1 - 0.022, my, high - 0.030], 90);
  // the frame of the gate, and the lamp that is lit while the lift stands behind it
  s.add(slab([...opening(0.10), ...opening(0).reverse()].reverse(), 0.07, 0.014, { seg: 3 }), {
    colour: C.petrol, at: [W.x1 - 0.015, my, 0], rot: [90, 0, 90], lux: 70, wear: 0.04, ink: 0.004,
  });
  const lampAt = [W.x1 - 0.03, (GATE.y0 + GATE.y1) / 2, GATE.h + 0.22];
  s.add(ball(0.045, 22), { stuff: 'enamel', colour: OWN, at: lampAt, lux: 40 });
}

function backWall(s) {
  const face = [[-wide / 2, 0], [wide / 2, 0], [wide / 2, high], [-wide / 2, high]];
  s.add(slab(face, W.t, 0.004, { seg: 1 }), { ...skin, at: [mx, W.y1 + W.t / 2, 0], rot: [90, 0, 0] });
  boards(s, W.x0, W.x1, (x) => [x, W.y1 - 0.012], 0);
  strip(s, wide, [mx, W.y1 - 0.022, high - 0.030], 0);
}

// Whoever watches looks in through this wall. It is only drawn when one stands inside and turns round, but light and reflections know it
function frontWall(s) {
  const hole = rect(PANE.w, PANE.h, 0.10, { steps: 6 }).map(([x, z]) => [x + PANE.x - mx, z + PANE.z]);
  const face = [[-wide / 2, 0], [wide / 2, 0], [wide / 2, high], [-wide / 2, high]], y = W.y0 - 0.006;
  const linen = { colour: C.linen, wear: 0.1, lux: 40 };
  s.add(slab(face, 0.05, 0.003, { seg: 1, holes: [hole] }), { ...skin, at: [mx, W.y0 - 0.025, 0], rot: [90, 0, 0] });
  boards(s, W.x0, W.x1, (x) => [x, W.y0 + 0.012], 0);
  strip(s, wide, [mx, W.y0 + 0.022, high - 0.030], 0);
  s.within({ at: [PANE.x, y, PANE.z], rot: [90, 0, 180] }, () => {
    const frame = rect(PANE.w + 0.14, PANE.h + 0.14, 0.14, { steps: 6 }), inner = rect(PANE.w - 0.05, PANE.h - 0.05, 0.08, { steps: 6 });
    s.add(slab(frame, 0.05, 0.012, { holes: [inner] }), { ...linen, at: [0, 0, 0.02] });
    for (const k of [-1, 1]) s.add(box(0.045, PANE.h, 0.04, 0.010), { ...linen, at: [(k * PANE.w) / 6, 0, 0.012], grain: 'y' });
    s.add(box(PANE.w - 0.05, PANE.h - 0.05, 0.006, 0, { seg: 1, cut: 9 }), { stuff: 'glow', colour: '#fff0d8', glow: 3.0, at: [0, 0, -0.02], light: false, wob: 0 });
  });
  portal([PANE.x - PANE.w / 2, W.y0 + 0.02, PANE.z - PANE.h / 2], [PANE.w, 0, 0], [0, 0, PANE.h], [0, 1, 0], PANE_POWER);
}

// The ceiling with the light box: a frame of enamel, three bars, a bright pane behind
function ceiling(s) {
  const B = BOXLIGHT, bar = { colour: C.linen, wear: 0, lux: 30 };
  const hole = rect(B.w, B.l, 0.06).map(([x, y]) => [x + B.x - mx, y + B.y - my]);
  s.add(slab(rect(wide + 0.1, deep + 0.05, 0.004), 0.02, 0.002, { seg: 1, holes: [hole.map(([x, y]) => [x, y - 0.025])] }), {
    stuff: 'plaster', colour: '#e6dcc8', at: [mx, my + 0.025, high + 0.010], lux: 30, wear: 0, wob: 0.002,
  });
  s.add(slab(rect(B.w + 0.16, B.l + 0.07, 0.08), 0.06, 0.014, { holes: [rect(B.w - 0.03, B.l - 0.03, 0.05)] }), { ...bar, at: [B.x, B.y, high - 0.012], lux: 40 });
  for (const k of [-1, 1]) s.add(box(0.04, B.l, 0.05, 0.010), { ...bar, at: [B.x + (k * B.w) / 6, B.y, high + 0.012], grain: 'y' });
  s.add(box(B.w, 0.04, 0.045, 0.010), { ...bar, at: [B.x, B.y, high + 0.010] });
  s.add(box(B.w + 0.14, B.l + 0.09, 0.01, 0, { seg: 1, cut: 9 }), { stuff: 'glow', colour: '#fff0d8', glow: 4.6, at: [B.x, B.y + 0.03, high + 0.055], light: false, wob: 0 });
  // the light leaves below the bars: a bar a hand's breadth from the source would only come out as white blotches
  portal([B.x - B.w / 2 + 0.02, B.y - B.l / 2 + 0.02, high - 0.055], [B.w - 0.04, 0, 0], [0, B.l - 0.04, 0], [0, 0, -1]);
  for (const y of [1.55, 3.0]) s.add(box(wide, 0.10, 0.11, 0.014, { cut: 0.6 }), { ...cove, at: [mx, y, high - 0.05], lux: 34, wob: 0.003 });
}

// Dark slats that roll up into the wall above. The page moves them; what is above the opening is not drawn
function gate(s) {
  for (let k = 0, n = 11, z = GATE.h / n; k < n; k++) s.add(box(0.030, GATE.y1 - GATE.y0, z - 0.006, 0.010, { cut: 0.6 }), {
    colour: tone(C.petrol, 0.92), at: [W.x1 + 0.055, (GATE.y0 + GATE.y1) / 2, (k + 0.5) * z], grain: 'y', lux: 44, wear: 0.02,
  });
}

export function boards(s, from, to, where, turned) {
  const n = Math.max(1, Math.round((to - from) / 0.165)), w = (to - from) / n, rand = random(Math.round(Math.abs(from) * 10 + turned + 90));
  const plank = box(w - 0.004, 0.024, 1.02, 0.008, { seg: 1, cut: 0.5 });
  for (let k = 0; k < n; k++) {
    const [x, y] = where(from + (k + 0.5) * w);
    s.add(plank, { colour: tone(C.bottle, 0.92 + rand() * 0.2), at: [x, y, 0.51], rot: [0, (rand() - 0.5) * 0.3, turned], grain: 'z', lux: 30, wear: 0.05, wob: 0.0015 });
  }
  const [x, y] = where((from + to) / 2), long = to - from;
  s.add(box(long, 0.075, 0.042, 0.014, { cut: 0.4 }), { colour: C.bottle, at: [x, y, 1.032], rot: [0, 0, turned], lux: 40, wear: 0.04 });
  s.add(box(long, 0.05, 0.13, 0.016, { cut: 0.4 }), { colour: tone(C.bottle, 0.8), at: [x, y, 0.065], rot: [0, 0, turned], lux: 40, wear: 0.15 });
}

// ------------------------------------------------------------------------------------------------ the owner's shelf

// Three by four fields, each one kind of thing. It begins to the right of the head, so that in the close shot the face stands
// before a plain dark wall. Baked is only what is always there: wire, sheets, a crate, a few cartons
export const SHELF = { x: 0.92, cols: 3, field: 0.50, board: 0.03, depth: 0.34, rows: [0.09, 0.55, 0.97, 1.40, 1.86], back: W.y1 - 0.03 };
export const fieldAt = (row, col) => {
  const { x, cols, field, board, depth, rows, back } = SHELF, all = cols * field + (cols + 1) * board;
  return { x: x - all / 2 + board + field / 2 + col * (field + board), y: back - depth + 0.15, z: rows[row], back };
};
function shelf(s) {
  const { x, cols, field: cw, board: t, depth: d, rows: z, back } = SHELF, all = cols * cw + (cols + 1) * t, front = back - d;
  const wood = { stuff: 'ply', colour: C.birch, lux: 90, wear: 0.15, wob: 0.0012 };
  const tones = [[C.duck, C.petrol, C.rose], [C.birch, OWN, C.petrol], [C.yolk, C.petrol, C.duck], [C.rose, C.duck, C.birch]];
  for (let c = 0; c <= cols; c++) s.add(box(t, d, z[4] - 0.02, 0.006, { cut: 0.4 }), {
    ...wood, at: [x - all / 2 + t / 2 + c * (cw + t), back - d / 2, z[4] / 2 + 0.01], grain: 'z', thick: 'x',
  });
  for (const h of z) s.add(box(all, d + (h === z[4] ? 0.02 : -0.01), t, 0.007, { cut: 0.4 }), { ...wood, at: [x, back - d / 2, h - t / 2], lux: 110 });
  s.add(box(all, 0.03, 0.07, 0.008), { colour: C.petrol, at: [x, front + 0.05, 0.035], lux: 50 });
  tones.forEach((row, r) => row.forEach((colour, k) => {
    const at = fieldAt(r, k).x, top = z[r + 1] - t;
    // plaster takes the colour of the room, so the rose field is paint
    s.add(box(cw, 0.012, top - z[r], 0.002, { seg: 1 }), { colour, at: [at, back - 0.006, (z[r] + top) / 2], lux: 80, wear: 0, wob: 0.0008 });
    s.add(box(cw - 0.12, 0.026, 0.014, 0.004), { stuff: 'brass', colour: '#b98e42', at: [at, front + 0.03, top - 0.008], lux: 30, wob: 0 });
    s.add(box(cw - 0.14, 0.014, 0.004, 0.001, { seg: 1 }), { stuff: 'glow', colour: '#ffe2c0', glow: 3, at: [at, front + 0.032, top - 0.017], light: false });
    lamp([at, front + 0.034, top - 0.03], 0.10, [1.0, 0.77, 0.52], 0.012);
  }));
  const f = (r, c) => { const p = fieldAt(r, c); return [p.x, p.y, p.z]; };
  P.spools(s, f(1, 1), 0);
  s.within({ at: f(0, 2) }, () => P.crate(s, [0, 0, 0], 3, { w: 0.42, d: 0.27, h: 0.20, band: OWN }));
  for (let k = 0; k < 5; k++) s.add(box(0.012 + (k % 2) * 0.006, 0.24, 0.34 - k * 0.03, 0.002, { seg: 1 }), {
    stuff: k % 2 ? 'ply' : 'steel', colour: k % 2 ? C.birch : '#ffffff',
    at: [fieldAt(0, 1).x - 0.12 + k * 0.055, fieldAt(0, 1).y, z[0] + 0.17 - k * 0.015], rot: [0, 4, 0], lux: 40, wob: 0,
  });
  as(s, 'cartons', () => {
    s.loose = true;
    const [cx, cy, cz] = f(3, 1);
    carton(s, [cx - 0.13, cy, cz], [0.17, 0.15, 0.17], C.petrol, '6374', 4);
    carton(s, [cx + 0.09, cy, cz], [0.15, 0.14, 0.12], C.tomato, 'XT90', -3);
    carton(s, [cx + 0.09, cy, cz + 0.12], [0.13, 0.12, 0.09], C.linen, 'M5', 5);
    s.loose = false;
  });
}

// ------------------------------------------------------------------------------------------------ the machine

// A closed cabinet with a window and a light inside. It goes on by itself while its owner is at the bench
function machine(s) {
  const cast = { stuff: 'enamel', colour: C.duck, lux: 70, wear: 0.1, wob: 0.0012 }, red = { stuff: 'enamel', colour: C.tomato, lux: 80, wear: 0.1, wob: 0.0004 };
  const steel = { stuff: 'steel', colour: '#ffffff', lux: 60 }, front = -0.31;
  s.add(box(0.80, 0.60, 0.56, 0.05, { seg: 3 }), { ...cast, colour: C.petrol, at: [0, 0, 0.32] });
  for (const x of [-0.30, 0.30]) for (const y of [-0.2, 0.2]) s.add(rod(0.035, 0.05, 0.006, 20), { stuff: 'rubber', colour: '#2a2522', at: [x, y, 0.025], lux: 20 });
  const shape = rect(0.84, 0.80, 0.10, { steps: 8 }), eye = rect(0.60, 0.42, 0.07, { steps: 8 }).map(([x, y]) => [x, y + 0.05]);
  s.add(slab(shape, 0.05, 0.016, { seg: 3, holes: [eye] }), { ...cast, at: [0, front + 0.02, 1.00], rot: [90, 0, 0], ink: 0.0038 });
  s.add(slab(shape, 0.05, 0.016, { seg: 3 }), { ...cast, at: [0, 0.29, 1.00], rot: [90, 0, 0] });
  for (const k of [-1, 1]) s.add(box(0.03, 0.56, 0.62, 0.006), { ...cast, at: [k * 0.405, 0, 1.00] });
  s.add(box(0.66, 0.56, 0.03, 0.006), { ...cast, at: [0, 0, 1.385] });
  s.add(box(0.66, 0.56, 0.03, 0.006), { ...steel, at: [0, 0, 0.67] });
  s.add(slab(rect(0.66, 0.48, 0.09, { steps: 8 }), 0.012, 0.004, { holes: [rect(0.575, 0.395, 0.06, { steps: 8 })] }), {
    colour: '#2a2522', stuff: 'rubber', at: [0, front - 0.006, 1.05], rot: [90, 0, 0], lux: 40,
  });
  // table, piece, spindle, lamp
  s.add(box(0.44, 0.26, 0.04, 0.006), { ...steel, at: [0.02, 0, 0.80], lux: 70 });
  s.add(box(0.05, 0.05, 0.14, 0.004), { stuff: 'iron', colour: C.iron, at: [0.02, 0, 0.72], lux: 20 });
  s.add(slab(rect(0.24, 0.15, 0.02, {}), 0.010, 0.001, { seg: 1, holes: [circle(0.03, 24), rect(0.04, 0.09, 0.01).map(([x, y]) => [x + 0.08, y])] }), {
    ...steel, at: [0.02, 0, 0.826], lux: 90, wob: 0,
  });
  s.add(rod(0.050, 0.22, 0.012), { ...steel, at: [0.0, 0.02, 1.13] });
  s.add(rod(0.018, 0.10, 0.003), { stuff: 'iron', colour: C.iron, at: [0, 0.02, 0.975], lux: 40 });
  s.add(rod(0.005, 0.10, 0.001, 12), { ...steel, at: [0, 0.02, 0.885], lux: 30, wob: 0 });
  s.add(box(0.62, 0.10, 0.10, 0.012), { ...cast, at: [0, 0.12, 1.20] });
  s.add(box(0.46, 0.022, 0.012, 0.004), { stuff: 'glow', colour: '#fff1d8', glow: 5, at: [0, -0.20, 1.355], light: false });
  lamp([0, -0.17, 1.31], 0.5, [1, 0.86, 0.66], 0.03);
  s.add(tube([[-0.20, front - 0.05, 0.80], [0.20, front - 0.05, 0.80]], 0.013, { sides: 16 }), { ...red, ink: 0.003 });
  for (const x of [-0.19, 0.19]) s.add(rod(0.010, 0.05, 0.002, 14), { ...steel, at: [x, front - 0.027, 0.80], rot: [90, 0, 0], lux: 20 });
  s.add(turn([[0, 0.030], [0.026, 0.028, 0.006], [0.028, 0.008, 0.003], [0.036, 0.006, 0.002], [0.036, 0]], { sides: 26 }), { ...red, at: [0.31, front + 0.012, 0.44], rot: [90, 0, 0] });
}

// ------------------------------------------------------------------------------------------------ the lift

// A plate with a rail and a lamp. It moves, so its lamp is lit by the page (stuff.js) and only the probes know it from the bake
function lift(s) {
  const { x, y, w: a } = W.shaft, own = { stuff: 'enamel', colour: OWN, wear: 0.15 };
  s.within({ at: [x, y, 0] }, () => {
    s.add(slab(rect(a - 0.07, a - 0.10, 0.03, {}), 0.05, 0.010), { ...ply, at: [0, -0.02, -0.027], lux: 70, wear: 0.15 });
    s.add(box(a - 0.05, 0.05, 0.09, 0.010), { ...own, stuff: 'paint', at: [0, -a / 2 + 0.05, -0.06], lux: 60 });
    const rail = [[-0.50, 0.46, 0], [-0.50, 0.46, 0.50], [-0.46, 0.46, 0.545], [0.46, 0.46, 0.545], [0.50, 0.46, 0.50], [0.50, 0.46, 0]];
    s.add(tube(rail, 0.016, { sides: 14, tension: 0.1 }), { ...own, lux: 60 });
    for (const k of [-1, 1]) s.add(box(0.05, 0.05, 1.34, 0.008), { ...own, at: [k * 0.50, 0.48, 0.66], grain: 'z', lux: 40 });
    s.add(box(1.05, 0.06, 0.06, 0.010), { ...own, at: [0, 0.48, 1.33], lux: 40 });
    s.add(turn([[0.085, -0.05], [0.088, -0.047, 0.002], [0.05, 0.03, 0.02], [0.02, 0.05, 0.004], [0, 0.05]], { sides: 30 }), { stuff: 'enamel', colour: C.linen, at: [0, 0.40, 1.28], lux: 40 });
    s.add(ball(0.030, 18), { stuff: 'glow', colour: '#ffd29a', glow: 8, at: [0, 0.40, 1.245], light: false });
    lamp([0, -0.30, 1.30], 2.2, undefined, 0.045, true);
  });
}

// The piece of shaft beside a room, and the lift in it. The end wall closes the house on the right
export function beside(s) {
  const { x, y, w: a } = W.shaft, c = W.step[0] + W.x0 - W.t, middle = high - W.step[1] / 2, behind = y + a / 2 + 0.05;
  as(s, 'shaft', () => {
    s.add(box(a, W.y1 - behind, W.step[1] + 0.012, 0.004, { cut: 0.8 }), { colour: C.shaft, at: [x, (W.y1 + behind) / 2, middle], lux: 30, wear: 0, grain: 'z' });
    for (const k of [-1, 1]) s.add(box(0.05, 0.07, W.step[1], 0.006, { cut: 0.8 }), {
      stuff: 'steel', colour: '#ffffff', at: [x + k * (a / 2 - 0.06), y + a / 2 - 0.02, middle], grain: 'z', lux: 30,
    });
    // a lamp on the wall, above the head of whoever rides past
    s.within({ at: [x, behind, 1.62], rot: [90, 0, 0] }, () => {
      s.add(turn([[0, 0.028], [0.105, 0.026, 0.008], [0.115, 0, 0.004]], { sides: 36 }), { stuff: 'enamel', colour: C.petrol, wear: 0, lux: 50 });
      s.add(turn([[0, 0.075], [0.050, 0.066, 0.02], [0.080, 0.028]], { sides: 32 }), { stuff: 'glow', colour: '#ffe2b4', glow: 5, light: false });
    });
    lamp([x, behind - 0.16, 1.60], 1.5, [1, 0.80, 0.56], 0.06);
    // the right-hand side: a sheet before the wall of the neighbour, so that it takes the light of this shaft
    s.add(box(0.008, deep - 0.02, W.step[1], 0.002, { seg: 1, cut: 0.6 }), { colour: C.shaft, at: [c - 0.004, my + 0.01, middle], lux: 24, wear: 0, grain: 'z' });
  });
  as(s, 'end', () => {
    s.add(box(W.t, deep + W.t, W.step[1], 0.004, { cut: 0.7 }), { ...ply, at: [c + W.t / 2, my + W.t / 2, middle], thick: 'x', grain: 'z', lux: 24 });
  });
  as(s, 'lift', () => lift(s));
}
