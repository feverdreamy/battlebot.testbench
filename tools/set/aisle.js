// One aisle of the store: a wall of parts, the hole for the lift of its column, one tooth of the roof. In front of it lies the flat
// roof with the light box of the room below. Zero is on the floor of the store, above the middle of the bench.
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { AISLE } from '../../client/house/plan.js';
import { ball, box, random, rect, rod, slab, turn } from './kit.js';
import { tone } from './lamps.js';
import { BOXLIGHT as B, lamp, portal, W } from './plan.js';
import * as P from './props.js';
import { as, boards, ply } from './room.js';
import { ladder, unit, UNIT } from './store.js';

const { front: FRONT, low, high, sign } = AISLE;
const x0 = W.x0 - W.t, x1 = x0 + W.step[0], mid = (x0 + x1) / 2, wide = x1 - x0;
const inside = W.y1 - FRONT, sy = (FRONT + W.y1) / 2, before = FRONT - W.y0, ry = (W.y0 + FRONT) / 2;
const linen = { stuff: 'plaster', colour: '#e4d9c4', lux: 34, wear: 0, wob: 0.002 };
const moved = (list, x, y) => list.map(([a, b]) => [a + x, b + y]);

export function aisle(s) {
  s.tag = 'aisle';
  flatRoof(s);
  floorAndWalls(s);
  tooth(s);
  s.within({ at: [-2.23, W.y1 - 0.02 - UNIT.back, 0] }, () => { s.dense = 0.7; unit(s); s.dense = 1; });
  s.within({ at: [-2.66, W.y1 - 0.02 - UNIT.back, 0] }, () => ladder(s, [3.02, 5.02 - 0.36, 0]));
  as(s, 'sign', () => s.within({ at: [sign[0], W.y1 - 0.016, sign[1]], rot: [90, 0, 0] }, () => P.letters(s, 'THE STORE', 0.128, 0.035, {
    colour: C.petrol, at: [0, 0, 0.004], stuff: 'enamel', lux: 60, light: false, weight: 800, gap: 0.03,
  })));
  for (const x of [-1.30, 0.45, 2.20]) shopLamp(s, [x, 2.75, 2.12]);
}

// Painted felt, and the frame of the light box with its glass
function flatRoof(s) {
  const hole = (grow) => moved(rect(B.w + grow, B.l + grow, 0.06), B.x - mid, B.y - ry), paint = { colour: C.linen, lux: 40, wear: 0.05 };
  // only 14 cm thick: below hangs the light box of the room underneath
  s.add(slab(rect(wide, before, 0.004, { cut: 0.6 }), 0.14, 0.004, { holes: [hole(0)] }), { ...ply, at: [mid, ry, -0.08], thick: 'z', lux: 40 });
  s.add(slab(rect(wide - 0.002, before - 0.05, 0.004, { cut: 0.6 }), 0.012, 0.002, { holes: [hole(0.1)] }), {
    colour: C.bottle, at: [mid, ry, -0.004], lux: 34, wear: 0.05,
  });
  s.add(slab(rect(B.w + 0.24, B.l + 0.24, 0.10), 0.12, 0.016, { holes: [rect(B.w - 0.03, B.l - 0.03, 0.05)] }), { ...paint, at: [B.x, B.y, 0.05], lux: 50 });
  s.add(box(B.w, B.l, 0.01, 0, { seg: 1, cut: 9 }), { stuff: 'glow', colour: '#ffe2b0', glow: 1.0, at: [B.x, B.y, 0.055], light: false, wob: 0 });
  for (const k of [-1, 1]) s.add(box(0.04, B.l, 0.03, 0.008), { ...paint, at: [B.x + (k * B.w) / 6, B.y, 0.085], grain: 'y' });
  s.add(box(B.w, 0.04, 0.03, 0.008), { ...paint, at: [B.x, B.y, 0.085] });
}

function floorAndWalls(s) {
  const hole = moved(rect(W.shaft.w, W.shaft.w, 0.02), W.shaft.x - mid, W.shaft.y - sy);
  s.add(slab(rect(wide, inside, 0.004, { cut: 0.6 }), 0.14, 0.004, { holes: [hole] }), { ...ply, at: [mid, sy, -0.08], thick: 'z', lux: 40 });
  planks(s);
  s.add(slab([[-wide / 2, 0], [wide / 2, 0], [wide / 2, high], [-wide / 2, low]], W.t, 0.004, { seg: 1 }), {
    ...linen, at: [mid, W.y1 + W.t / 2, 0], rot: [90, 0, 0],
  });
  const wall = (x, z0, z1) => {
    s.add(box(W.t, inside, z1 - z0, 0.004, { cut: 0.6 }), { ...ply, at: [x, sy, (z0 + z1) / 2], thick: 'x', grain: 'z', lux: 30 });
    s.add(box(W.t + 0.012, inside - 0.03, z1 - z0, 0.002, { cut: 0.6 }), { ...linen, at: [x, sy + 0.03, (z0 + z1) / 2] });
  };
  as(s, 'aisle-left', () => wall(x0 + W.t / 2, 0, low));                       // the end of the store on the left
  as(s, 'aisle-between', () => wall(x0 + W.t / 2, low, high));                 // where two teeth of the roof meet
  as(s, 'aisle-end', () => wall(x1 + W.t / 2, 0, high));
  boards(s, x0 + W.t + 3.52, x1, (x) => [x, W.y1 - 0.012], 0);
  // daylight from the side one looks from, soft and weak
  portal([x0 - 0.3, FRONT - 0.8, 0.3], [wide + 0.6, 0, 0], [0, 0, 2.0], [0, 1, 0], 0.20);
}

// Painted boards from left to right, with the hole for the lift left open
function planks(s) {
  const rand = random(11), n = 10, w = inside / n, { x, y, w: a } = W.shaft, gap = [x - a / 2, x + a / 2];
  for (let k = 0; k < n; k++) {
    const at = FRONT + (k + 0.5) * w, byLift = Math.abs(at - y) < (a + w) / 2 - 0.02;
    for (const [from, to] of byLift ? [[x0, gap[0]], [gap[1], x1]] : [[x0, x1]]) {
      if (to - from < 0.05) continue;
      const pieces = Math.max(1, Math.round((to - from) / 1.8)), long = (to - from) / pieces;
      for (let i = 0; i < pieces; i++) s.add(box(long - 0.004, w - 0.004, 0.025, 0.004, { seg: 1, cut: 0.8 }), {
        stuff: 'floor', colour: tone(k % 2 ? C.floorA : C.floorB, 0.94 + rand() * 0.10), at: [from + (i + 0.5) * long, at, -0.0125 - rand() * 0.001], grain: 'x', lux: 46, wear: 0, wob: 0,
      });
    }
  }
}

function tooth(s) {
  const run = Math.hypot(wide, high - low), tilt = (Math.atan2(high - low, wide) * 180) / Math.PI;
  s.within({ at: [mid, sy - 0.05, (low + high) / 2 + 0.06], rot: [0, -tilt, 0] }, () => {
    s.add(box(run + 0.06, inside + 0.20, 0.10, 0.006, { cut: 0.6 }), { ...ply, at: [0, 0, 0], thick: 'z', lux: 30 });
    s.add(box(run + 0.10, inside + 0.26, 0.03, 0.008, { cut: 0.8 }), { colour: C.bottle, at: [0, 0, 0.065], lux: 20, wear: 0.05 });
    s.add(box(run - 0.1, inside, 0.012, 0.002, { cut: 0.8 }), { colour: C.linen, at: [0, 0, -0.056], lux: 24, wear: 0 });
  });
}

function shopLamp(s, at) {
  const shade = [[0.200, -0.100], [0.206, -0.097, 0.003], [0.190, -0.048, 0.05], [0.086, 0.052, 0.05], [0.046, 0.074, 0.01], [0.044, 0.130, 0.012], [0, 0.136]];
  s.within({ at }, () => {
    s.add(turn(shade, { sides: 40, steps: 4 }), { stuff: 'enamel', colour: C.petrol, lux: 60 });
    s.add(ball(0.045, 20), { stuff: 'glow', colour: '#ffd29a', glow: 9, at: [0, 0, -0.045], light: false });
    s.add(rod(0.007, 0.5, 0.001, 8), { stuff: 'canvas', colour: C.ink, at: [0, 0, 0.33], lux: 10 });
    lamp([0, 0, -0.17], 6, undefined, 0.05);
  });
}
