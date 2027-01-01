// A bench: thick birch top, two cut-out end frames, a stretcher whose tenons come through and are held by wedges. No screws needed.
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { ball, box, circle, coil, random, rect, rod, round, slab, tube, turn } from './kit.js';
import { tone } from './lamps.js';
import { BENCH, lamp } from './plan.js';
import * as P from './props.js';
import { tray as partsTray } from './store.js';

export function bench(s, { colour, number, busy = true }) {
  const top = BENCH.top, t = 0.072, under = top - t, x = 0.70;
  s.add(slab(rect(BENCH.w, BENCH.d, 0.10, { cut: 0.25, steps: 8 }), t, 0.012, { seg: 3 }), {
    stuff: 'ply', colour: C.birch, at: [0, 0, top - t / 2], lux: busy ? 110 : 60, wear: 0.5, wob: 0.0015
  });
  const frame = round([
    [-0.47, 0, 0.03], [-0.30, 0, 0.03], [-0.235, 0.135, 0.06], [0.235, 0.135, 0.06], [0.30, 0, 0.03], [0.47, 0, 0.03],
    [0.385, under, 0.02], [-0.385, under, 0.02]
  ], 0.03, { cut: 0.2 });
  const eye = round([[-0.20, 0.36], [0.20, 0.36], [0.17, 0.47], [-0.17, 0.47]], 0.04);
  for (const side of [-1, 1]) {
    s.add(slab(frame, 0.05, 0.010, { holes: [eye], seg: 3 }), {
      colour, at: [side * x, 0, 0], rot: [90, 0, 90], grain: 'y', lux: 70, wear: 0.3, wob: 0.002
    });
    // the tenon and its wedge
    s.add(slab(round([[-0.018, -0.055], [0.018, -0.055], [0.024, 0.06], [-0.012, 0.06]], 0.006), 0.034, 0.005), {
      stuff: 'wood', colour: C.beech, at: [side * (x + 0.052), 0, 0.262], rot: [90, 0, side > 0 ? 0 : 180], grain: 'y',
      lux: 90, wear: 0.4
    });
  }
  s.add(slab(round([[-0.83, 0.02], [-0.69, 0], [0.69, 0], [0.83, 0.02], [0.83, 0.12], [0.69, 0.14], [-0.69, 0.14], [-0.83, 0.12]], 0.016, { cut: 0.3 }), 0.034, 0.008), {
    colour, at: [0, 0, 0.192], rot: [90, 0, 0], lux: 60, wear: 0.3, wob: 0.002
  });
  s.add(slab(rect(1.33, 0.60, 0.03, { cut: 0.3 }), 0.026, 0.006), {
    stuff: 'ply', colour: tone(C.birch, 0.93), at: [0, 0, 0.176], lux: 60, wob: 0.002
  });
  if (number) plate(s, number, colour);
  if (busy) mat(s);
  else s.add(slab(pinked(1.16, 0.80, 0.016), 0.006, 0.0015, { seg: 1 }), {
    stuff: 'felt', colour: MAT, at: [BENCH.mat[0], BENCH.mat[1], top + 0.003], lux: 60, wear: 0
  });
}

// A round enamel number on the front edge, so that people can say "bench two"
function plate(s, number, colour) {
  s.within({ at: [-0.80, -BENCH.d / 2 - 0.004, BENCH.top - 0.036], rot: [90, 0, 0] }, () => {
    s.add(turn([[0, 0.007], [0.040, 0.006, 0.004], [0.047, 0.001, 0.003], [0.047, -0.004]], { sides: 36 }), {
      stuff: 'enamel', colour: C.yolk, at: [0, 0, 0.002], lux: 160, ink: 0.0028, wob: 0.0004
    });
    P.letters(s, String(number), 0.050, 0.004, { colour: C.ink, at: [0, 0, 0.0095], stuff: 'enamel', lux: 60, weight: 800 });
  });
}

// Nearly grey for the light it throws up. What one sees is the colour of whoever works here (client/house/agents.js, felt)
const MAT = '#8d9a92';
// Felt cut with pinking shears
function pinked(w, h, tooth) {
  const out = [], side = (ax, ay, bx, by, nx, ny) => {
    const n = Math.round(Math.hypot(bx - ax, by - ay) / tooth);
    for (let k = 0; k < n; k++) for (const [f, o] of [[0, 0], [0.5, 1]]) out.push([ax + ((bx - ax) * (k + f)) / n + nx * o * tooth * 0.42, ay + ((by - ay) * (k + f)) / n + ny * o * tooth * 0.42]);
  };
  side(-w / 2, -h / 2, w / 2, -h / 2, 0, -1); side(w / 2, -h / 2, w / 2, h / 2, 1, 0);
  side(w / 2, h / 2, -w / 2, h / 2, 0, 1); side(-w / 2, h / 2, -w / 2, -h / 2, -1, 0);
  return out;
}

function mat(s) {
  const [x, y, w, h] = BENCH.mat, z = BENCH.top, rand = random(12);
  s.add(slab(pinked(w, h, 0.016), 0.007, 0.002, { seg: 1 }), { stuff: 'felt', colour: MAT, at: [x, y, z + 0.0035], lux: 200, wear: 0, wob: 0.0008 });
  // sewn on it by hand: a running stitch along the border and a few small crosses, thread that lies in the felt
  const stitch = box(0.011, 0.0020, 0.0016, 0.0007, { seg: 1, cut: 1 }), put = (px, py, turn, k = 1) => s.add(stitch, {
    stuff: 'canvas', colour: '#c9cdbf', at: [x + px, y + py, z + 0.0070], rot: [0, 0, turn + (rand() - 0.5) * 14],
    scale: [k, 1, 1], lux: 40, wob: 0
  });
  const bx = w / 2 - 0.026, by = h / 2 - 0.026;
  for (let u = -bx; u < bx; u += 0.0185) for (const v of [-by, by]) put(u, v, 0);
  for (let v = -by; v < by; v += 0.0185) for (const u of [-bx, bx]) put(u, v, 90);
  for (let i = -2; i <= 2; i++) for (let k = -1; k <= 1; k++) if ((i + k) % 2 === 0) for (const a of [0, 90]) put(i * 0.2, k * 0.2, a, 0.8);
}

// What stays on a bench whatever is built on it: lamp, wire, pencils, vice. Below, one crate and one tool box
export function clutter(s, colour) {
  const z = BENCH.top;
  P.lampOf(s, [0.80, 0.40, z], colour);
  lamp([0.50, 0.21, 1.112], 0.85);
  P.spools(s, [0.300, 0.452, z], -3);
  P.mug(s, [0.590, 0.455, z], 28);
  P.vise(s, [0.80, -0.33, z], C.petrol);
  P.crate(s, [-0.30, -0.02, 0.19], 5, { w: 0.46, d: 0.34, h: 0.20, colour: C.birch, band: colour });
  P.toolbox(s, [0.34, 0.02, 0.19], -6, C.petrol);
}

// Tools and tray as long as nobody brings their own. The crew (kerf-wick) has a tote and trays for the same places: then the page
// leaves out the tag 'tools'. They throw no baked shadow, so nothing is left behind (places: r3/kerf-rooms/places.json)
export function looseThings(s) {
  const z = BENCH.top;
  P.solderer(s, [0.835, 0.075, z]);
  P.tray(s, [-0.745, -0.335, z], 6);
  P.drawing(s, [-0.755, 0.075, z], 4);
  P.glue(s, [-0.62, 0.455, z], 0.9);
  P.driverRack(s, [-0.80, 0.445, z], 5);
  P.calliper(s, [0.30, -0.492, z], 3);
  P.tapeRoll(s, [-0.53, 0.40, z]);
  P.screwdriver(s, [-0.20, -0.488, z + 0.012], 8, C.tomato);
  s.within({ at: [0.455, 0.135, z + 0.007], rot: [0, 0, -7] }, () => partsTray(s, [0, 0, 0], 0.27, 0.19, C.linen));
}

export { ball, box, circle, coil, rod, tube, turn };
