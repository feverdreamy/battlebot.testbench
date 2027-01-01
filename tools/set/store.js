// The store: one long shelf of parts. Five bays, every cubby a small picture of its own:
// one colour behind, a few real parts in front. The parts themselves are put there by the page, from the catalogue.
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { COMPONENTS } from '../../core/index.js';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { box, circle, random, rect, rod, round, slab, turn } from './kit.js';
import { tone } from './lamps.js';
import { jar, letters, paintCan } from './props.js';
import { lamp, STORE as P } from './plan.js';

const TOP = 2.10, RAD = Math.PI / 180, T = 0.032, FRONT = P.back - P.depth, BAYS = [0.600, 0.660, 0.660, 0.660, 0.608];
const board = { stuff: 'ply', colour: C.birch, lux: 90, wear: 0.4, wob: 0.0012 };

// ------------------------------------------------------------------------------------------------ the parts

const bounds = (id, q) => {                                 // the box of a part once it has been turned, in metres
  const [a, b] = COMPONENTS[id].box, lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9), v = new Vector3();
  for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) {
    v.set(x, y, z).multiplyScalar(0.001).applyQuaternion(q); lo.min(v); hi.max(v);
  }
  return { lo, hi };
};

// at: the middle of where it stands. hold: 'stand' on something, 'peg' (hangs with its middle here, its back against y), 'mid'
export function put(s, id, at, rot = [0, 0, 0], hold = 'stand') {
  const q = new Quaternion().setFromEuler(new Euler(rot[0] * RAD, rot[1] * RAD, rot[2] * RAD, 'ZYX')), { lo, hi } = bounds(id, q);
  const p = new Vector3(at[0] - (lo.x + hi.x) / 2, at[1] - (hold === 'peg' ? hi.y : (lo.y + hi.y) / 2), at[2] - (hold === 'stand' ? lo.z : (lo.z + hi.z) / 2));
  s.parts.push({ id, tag: s.tag, m: s.stack.at(-1).clone().multiply(new Matrix4().compose(p, q, new Vector3(1, 1, 1))).toArray().map((x) => +x.toFixed(5)) });
  return { w: hi.x - lo.x, d: hi.y - lo.y, h: hi.z - lo.z };
}

// Five bays: wheels, motors, batteries, belts and gears, small things
export function unit(s) {
  let x = P.x0 + 0.06 + T;
  shelves(s);
  [wheels, motors, batteries, gears, electronics].forEach((fill, k) => {
    const w = BAYS[k]; fill(s, { x0: x, x1: x + w, mid: x + w / 2, w }); x += w + T;
  });
}
export const UNIT = { front: FRONT, back: P.back, x0: P.x0, x1: P.x1 };

function shelves(s) {
  let x = P.x0 + 0.06 + T / 2;
  for (let k = 0; k <= BAYS.length; k++) {
    s.add(box(T, P.depth, TOP, 0.006, { cut: 0.3 }), { ...board, at: [x, FRONT + P.depth / 2, TOP / 2 + 0.02], grain: 'z', thick: 'x' });
    x += T + (BAYS[k] ?? 0);
  }
  const mid = (P.x0 + P.x1) / 2, w = P.x1 - P.x0 - 0.12;
  s.add(box(w, P.depth + 0.015, T, 0.007), { ...board, at: [mid, FRONT + P.depth / 2 - 0.006, TOP + 0.03] });
  s.add(box(w, 0.03, 0.075, 0.008), { colour: C.petrol, at: [mid, FRONT + 0.05, 0.037], lux: 60, wear: 0.8 });
}

const shelf = (s, b, z) => s.add(box(b.w + 0.004, P.depth - 0.008, 0.024, 0.005), {
  ...board, at: [b.mid, FRONT + P.depth / 2 + 0.002, z - 0.012], lux: 120
});
const back = (s, b, z0, z1, colour) => s.add(box(b.w, 0.012, z1 - z0, 0.002, { seg: 1 }), {
  colour, at: [b.mid, P.back - 0.007, (z0 + z1) / 2], lux: 90, wear: 0.1, grain: 'x', wob: 0.0008
});

// A small lamp under the board above, behind the front edge: every cubby is lit like a shop window of its own
function light(s, b, z, power = 0.13) {
  const w = b.w - 0.10, y = FRONT + 0.030;
  s.add(box(w, 0.026, 0.016, 0.004), { stuff: 'brass', colour: '#b98e42', at: [b.mid, y, z - 0.0315], lux: 40, wob: 0 });
  s.add(box(w - 0.02, 0.014, 0.004, 0.001, { seg: 1 }), {
    stuff: 'glow', colour: '#ffe2c0', glow: 4, at: [b.mid, y + 0.002, z - 0.0405], light: false
  });
  for (const k of [-0.25, 0.25]) lamp([b.mid + k * b.w, y + 0.004, z - 0.052], power / 2, [1.0, 0.77, 0.52], 0.012);
}

// A second, narrow floor at the back of a cubby. Returns its height.
function tier(s, b, z, high, deep = 0.135) {
  const y = P.back - 0.016 - deep / 2;
  s.add(box(b.w - 0.012, deep, 0.014, 0.004), { ...board, at: [b.mid, y, z + high - 0.007], lux: 100 });
  for (const k of [-1, 0, 1]) s.add(box(0.014, deep - 0.012, high - 0.014, 0.003, { seg: 1 }), {
    ...board, at: [b.mid + k * (b.w / 2 - 0.016), y, z + (high - 0.014) / 2], grain: 'z', thick: 'x', lux: 60
  });
  return z + high;
}
const TIER = P.back - 0.016 - 0.07;

// A box of board with a sleeve in one colour and a paper label that says what is in it
export function carton(s, at, [w, d, h], colour, text, turned = 0, small = '') {
  s.within({ at, rot: [0, 0, turned] }, () => {
    s.add(box(w, d, h, 0.0022, { seg: 1, cut: 2 }), { stuff: 'paper', colour: '#c69c68', at: [0, 0, h / 2], lux: 90, wob: 0.0008 });
    s.add(box(w + 0.0014, d + 0.0014, h * 0.60, 0.0010, { seg: 1 }), { stuff: 'paper', colour, at: [0, 0, h * 0.40], lux: 90, wob: 0.0004 });
    s.add(box(w + 0.0022, d + 0.0022, 0.0016, 0.0004, { seg: 1 }), { stuff: 'paper', colour: '#8f6a40', at: [0, 0, h * 0.80], lux: 40, wob: 0 });
    const tall = Math.min(0.022, h * 0.24), long = Math.min(w - 0.012, text.length * tall * 0.80 + 0.012), size = Math.min(tall, (long - 0.010) / (text.length * 0.72));
    s.within({ at: [0, -d / 2 - 0.0009, h * 0.42], rot: [90, 0, 0] }, () => {
      s.add(slab(
        rect(long, size * (small ? 2.7 : 1.9), 0.002), 0.0008, 0.0002, { seg: 1 }
      ), { stuff: 'paper', colour: '#efeade', at: [0, 0, 0.0004], lux: 100, wob: 0 });
      letters(
        s, text, size, 0.0007,
        { colour: C.ink, at: [0, small ? size * 0.42 : 0, 0.0011], stuff: 'paper', lux: 50, weight: 700, gap: 0.0005, ease: 0.0001, wear: 0 }
      );
      if (small) letters(
        s, small, size * 0.5, 0.0006,
        { colour: C.ink, at: [0, -size * 0.72, 0.0011], stuff: 'paper', lux: 50, weight: 600, gap: 0.0004, ease: 0.0001, wear: 0 }
      );
    });
  });
}

// A word on a strip of enamel along the front edge of a shelf
function label(s, x, z, text, w = 0.17, colour = C.linen) {
  s.within({ at: [x, FRONT - 0.0035, z - 0.012], rot: [90, 0, 0] }, () => {
    s.add(slab(rect(w, 0.034, 0.008), 0.005, 0.0016, { seg: 2 }), { stuff: 'enamel', colour, at: [0, 0, 0.002], lux: 170, ink: 0.002, wob: 0.0003 });
    letters(
      s, text, 0.0165, 0.0018,
      { colour: C.ink, at: [0, -0.0002, 0.0052], stuff: 'paint', lux: 60, weight: 700, gap: 0.0012, ease: 0.0002, wear: 0 }
    );
  });
}

function peg(s, x, z, r = 0.0075, long = 0.10, from = P.back - 0.012, stuff = 'wood') {
  s.add(turn([[0, long], [r * 1.35, long - r * 0.3, r * 0.5], [r * 1.35, long - r * 1.6, r * 0.5], [r, long - r * 2.2], [r, 0]], { sides: 18 }), {
    stuff, colour: C.beech, at: [x, from, z], rot: [90, 0, 0], lux: 70, wob: 0
  });
}

function drawer(s, x, z, w, h, colour, { open = 0, text = '' } = {}) {
  const y = FRONT + 0.004 - open;
  s.add(box(w - 0.006, 0.020, h - 0.006, 0.005), { colour, at: [x, y + 0.010, z], lux: 100, wear: 0.7, ink: 0 });
  if (open) {
    for (const k of [-1, 1]) s.add(box(0.008, open + 0.16, h * 0.62, 0.002, { seg: 1 }), {
      ...board, at: [x + k * (w / 2 - 0.012), y + 0.02 + (open + 0.16) / 2, z - h * 0.10], grain: 'y', thick: 'x', lux: 70
    });
    s.add(box(w - 0.02, open + 0.16, 0.006, 0.001, { seg: 1 }), { ...board, at: [x, y + 0.02 + (open + 0.16) / 2, z - h * 0.36], lux: 70 });
  }
  const pull = Math.min(0.030, w * 0.2);
  s.add(turn([[0, 0.024], [0.0085, 0.023, 0.003], [0.0100, 0.015, 0.003], [0.0050, 0.008, 0.002], [0.0050, 0]], { sides: 18 }), {
    stuff: 'brass', colour: '#c1933f', at: [x, y, z - h * (text ? 0.14 : 0)], rot: [90, 0, 0], lux: 70, wob: 0
  });
  if (!text) return;
  s.within({ at: [x, y - 0.0005, z + h * 0.20], rot: [90, 0, 0] }, () => {
    s.add(slab(
      rect(Math.max(pull * 2, text.length * 0.0085 + 0.012), 0.020, 0.002), 0.0016, 0.0003, { seg: 1 }
    ), { stuff: 'paper', colour: '#efeade', at: [0, 0, 0.0004], lux: 110, wob: 0 });
    letters(
      s, text, 0.0100, 0.0010,
      { colour: C.ink, at: [0, -0.0002, 0.0014], stuff: 'paper', lux: 50, weight: 700, gap: 0.0006, ease: 0.0001, wear: 0 }
    );
  });
}

// ------------------------------------------------------------------------------------------------ the bays

function wheels(s, b) {
  back(s, b, 0.08, 0.62, C.petrol); back(s, b, 0.62, 1.58, C.yolk); back(s, b, 1.58, TOP, C.duck);
  shelf(s, b, 0.10); shelf(s, b, 0.62); shelf(s, b, 1.60);
  label(s, b.mid, 0.62, 'WHEELS');
  const y = P.back - 0.022, floor = FRONT + 0.20;
  put(s, 'wheel-air-260', [b.x0 + 0.155, floor, 0.10], [0, 0, 14]);
  put(s, 'wheel-solid-200', [b.x0 + 0.40, floor - 0.02, 0.10], [0, 0, -12]);
  put(s, 'wheel-solid-250', [b.x0 + 0.47, floor + 0.07, 0.10], [0, 8, 4]);
  const row = (z, list) => list.forEach(([id, x, long]) => {
    peg(s, b.x0 + x, z, 0.0065, long ?? 0.085); put(s, id, [b.x0 + x, y, z], [0, 0, 0], 'peg');
  });
  row(1.42, [['wheel-mecanum-100-a', 0.095], ['wheel-omni-100', 0.235], ['wheel-foam-125', 0.385], ['wheel-foam-76', 0.525]]);
  row(1.23, [['wheel-tpu-130', 0.100], ['wheel-solid-100', 0.250], ['wheel-hard-100', 0.385], ['wheel-tpu-90', 0.520]]);
  row(1.05, [
    ['wheel-foam-57', 0.060], ['wheel-foam-57', 0.140], ['wheel-omni-60', 0.225], ['wheel-foam-100', 0.340],
    ['wheel-foam-100', 0.340, 0.1], ['wheel-solid-75', 0.460], ['wheel-tpu-55', 0.545]
  ]);
  row(0.91, [
    ['wheel-foam-40', 0.050], ['wheel-solid-50', 0.115], ['wheel-solid-50', 0.185], ['wheel-hard-40', 0.250],
    ['wheel-hard-40', 0.310], ['wheel-foam-40', 0.370], ['wheel-foam-40', 0.430], ['wheel-solid-50', 0.500],
    ['wheel-foam-40', 0.560]
  ]);
  put(s, 'wheel-solid-125', [b.x0 + 0.10, FRONT + 0.15, 0.62], [90, 0, 0]);
  put(s, 'wheel-solid-125', [b.x0 + 0.105, FRONT + 0.155, 0.658], [90, 0, 30]);
  put(s, 'wheel-solid-125', [b.x0 + 0.098, FRONT + 0.15, 0.696], [90, 0, 70]);
  put(s, 'wheel-foam-100', [b.x0 + 0.27, FRONT + 0.13, 0.62], [90, 0, 0]);
  put(s, 'wheel-foam-100', [b.x0 + 0.275, FRONT + 0.13, 0.645], [90, 0, 50]);
  put(s, 'wheel-mecanum-60-a', [b.x0 + 0.42, FRONT + 0.12, 0.62], [0, 0, 30]);
  put(s, 'wheel-mecanum-60-b', [b.x0 + 0.52, FRONT + 0.13, 0.62], [0, 0, -24]);
  light(s, b, TOP + 0.014, 0.20); light(s, b, 1.60 - 0.024, 0.26); light(s, b, 0.62 - 0.024, 0.16);
  put(s, 'wheel-omni-200', [b.x0 + 0.14, FRONT + 0.17, 1.60], [0, 6, 14]); put(s, 'wheel-air-200', [b.x0 + 0.38, FRONT + 0.18, 1.60], [0, 0, -16]);
}

function motors(s, b) {
  const levels = [0.46, 0.76, 1.06, 1.33, 1.60], tones = [C.duck, C.petrol, C.duck, C.rose, C.petrol];
  levels.forEach((z, k) => { back(s, b, z, levels[k + 1] ?? TOP, tones[k]); shelf(s, b, z); });
  drawer(s, b.x0 + b.w * 0.25, 0.345, b.w / 2, 0.175, C.birch, { text: 'M3 M4' });
  drawer(s, b.x0 + b.w * 0.75, 0.345, b.w / 2, 0.175, C.birch, { text: 'M5 M6' });
  drawer(s, b.mid, 0.165, b.w, 0.165, C.tomato, { text: 'SHEET CUTS' });
  label(s, b.mid, 1.33, 'MOTORS'); label(s, b.mid, 0.76, 'GEARMOTORS', 0.22);
  const line = (z, y, list, rot) => {
    const wide = list.map((id) => bounds(id, new Quaternion().setFromEuler(new Euler(rot[0] * RAD, rot[1] * RAD, rot[2] * RAD, 'ZYX')))), sum = wide.reduce((a, w) => a + w.hi.x - w.lo.x, 0), gap = (b.w - 0.03 - sum) / list.length;
    let x = b.x0 + 0.015 + gap / 2;
    list.forEach((id, k) => { const w = wide[k].hi.x - wide[k].lo.x; put(s, id, [x + w / 2, y, z], rot); x += w + gap; });
  };
  line(0.46, FRONT + 0.17, ['motor-120100-80', 'motor-10785-150', 'motor-9228-90', 'motor-8085-110'], [90, 0, 90]);
  line(
    0.76, FRONT + 0.15,
    ['gm-76-600', 'gm-63-760', 'gm-42-620', 'gm-bl-42-1100', 'gm-36-850', 'gm-37-530', 'gm-22-1000', 'gm-22-500'],
    [0, 0, 180]
  );
  line(1.06, FRONT + 0.13, ['motor-6374-190', 'motor-6364-230', 'motor-5065-320', 'motor-5055-580', 'motor-5055-400'], [90, 0, 90]);
  line(
    1.33, FRONT + 0.10,
    [
      'motor-4250-750', 'motor-4250-500', 'motor-3548-1100', 'motor-3548-700', 'motor-3536-910', 'motor-2836-1120',
      'motor-2836-750', 'motor-2205-2300', 'motor-2205-2300'
    ],
    [90, 0, 90]
  );
  line(
    1.60, FRONT + 0.14,
    ['motor-in-56112-800', 'motor-in-4274-1400', 'motor-in-3650-2300', 'motor-br-775', 'motor-br-550', 'motor-br-370'],
    [90, 0, 0]
  );
  levels.forEach((z, k) => light(s, b, (levels[k + 1] ? levels[k + 1] - 0.024 : TOP + 0.014), k === 4 ? 0.24 : 0.13));
  line(
    tier(s, b, 1.33, 0.095), TIER,
    [
      'motor-4006-380', 'motor-4006-380', 'motor-2830-1000', 'motor-2822-1450', 'motor-2830-1000', 'motor-2205-2300',
      'motor-2205-2300', 'motor-2205-2300'
    ],
    [90, 0, 90]
  );
  line(
    tier(s, b, 1.06, 0.120), TIER,
    ['motor-4250-750', 'motor-4250-750', 'motor-4250-500', 'motor-4250-500', 'motor-3548-1100', 'motor-3548-1100', 'motor-3536-910'],
    [90, 0, 90]
  );
  const g = tier(s, b, 0.76, 0.125);
  line(g, TIER, ['gm-bl-36-1000', 'gm-37-530', 'gm-36-850', 'gm-bl-28-900', 'gm-bl-22-1300', 'gm-16-1000', 'gm-n20-1000'], [0, 0, 180]);
  const up = tier(s, b, 1.60, 0.225), x = (f) => b.x0 + b.w * f;
  carton(s, [x(0.15), TIER, up], [0.150, 0.125, 0.140], C.tomato, '6374', 3, '190 KV');
  carton(s, [x(0.40), TIER, up], [0.135, 0.120, 0.120], C.linen, '5065', -4, '320 KV');
  carton(s, [x(0.405), TIER, up + 0.120], [0.120, 0.105, 0.085], C.yolk, '4250', 5, '750 KV');
  carton(s, [x(0.63), TIER, up], [0.120, 0.115, 0.105], C.duck, '3548', 2, '700 KV');
  carton(s, [x(0.86), TIER, up], [0.140, 0.120, 0.165], C.petrol, '8085', -3, '160 KV');
}

// Batteries live in a steel cabinet, doors open; below it a chest of small drawers with bearings
function batteries(s, b) {
  back(s, b, 0.46, 1.50, '#c9b9a4'); back(s, b, 1.50, TOP, C.rose);
  shelf(s, b, 0.50); shelf(s, b, 1.52);
  const tin = { stuff: 'enamel', colour: C.linen, lux: 100, wear: 0.7, wob: 0.0008 }, z0 = 0.505, z1 = 1.49, w = b.w - 0.012;
  for (const k of [-1, 1]) s.add(box(0.014, P.depth - 0.03, z1 - z0, 0.004), {
    ...tin, at: [b.mid + k * (w / 2 - 0.007), FRONT + P.depth / 2 - 0.01, (z0 + z1) / 2], grain: 'z'
  });
  s.add(box(w, P.depth - 0.03, 0.014, 0.004), { ...tin, at: [b.mid, FRONT + P.depth / 2 - 0.01, z1 - 0.007] });
  const floors = [0.52, 0.69, 0.85, 1.01, 1.17, 1.33];
  for (const z of floors) s.add(box(w - 0.02, P.depth - 0.05, 0.010, 0.003), { ...tin, at: [b.mid, FRONT + P.depth / 2, z - 0.005] });
  for (const k of [-1, 1]) {                                 // the doors, with a row of vents and a warning triangle
    s.within({ at: [b.mid + (k * w) / 2, FRONT - 0.008, (z0 + z1) / 2], rot: [90, 0, k * 104] }, () => {
      const wide = w / 2 - 0.004, high = z1 - z0 - 0.008, vents = Array.from({ length: 5 }, (_, i) => rect(0.13, 0.010, 0.005).map(([x, y]) => [x - (k * wide) / 2, y - high * 0.36 + i * 0.022]));
      s.add(slab(rect(wide, high, 0.022).map(([x, y]) => [x - (k * wide) / 2, y]), 0.014, 0.004, { holes: vents }), { ...tin, ink: 0.003 });
      s.add(slab(round([[-0.052, -0.04], [0.052, -0.04], [0, 0.05]], 0.012), 0.003, 0.0008), {
        stuff: 'enamel', colour: C.yolk, at: [-(k * wide) / 2, 0.20, k > 0 ? 0.0085 : 0.0085], lux: 130, ink: 0.0024, wob: 0
      });
      s.add(slab([[-0.005, 0.030], [-0.016, -0.006], [-0.003, -0.004], [-0.007, -0.030], [0.016, 0.008], [0.003, 0.007], [0.007, 0.030]].reverse(), 0.003, 0.0005), {
        stuff: 'enamel', colour: C.ink, at: [-(k * wide) / 2, 0.198, 0.0112], lux: 60, wob: 0
      });
    });
  }
  label(s, b.mid, 0.50, 'BATTERIES', 0.20);
  floors.forEach((z, k) => light(s, { ...b, w: b.w - 0.02 }, (floors[k + 1] ?? z1 - 0.008) + 0.012, 0.085));
  // packs lie in piles like bricks, the printed side to the front, as many as fit
  const pile = (z, list) => {
    const rand = random(Math.round(z * 100)), wide = list.map(([id, , turned = 0]) => bounds(id, new Quaternion().setFromEuler(new Euler(0, 0, turned * RAD)))), sum = wide.reduce((a, w) => a + w.hi.x - w.lo.x, 0), gap = (b.w - 0.05 - sum) / list.length;
    let x = b.x0 + 0.025 + gap / 2;
    list.forEach(([id, high = 1, turned = 0], k) => {
      const { lo, hi } = wide[k], w = hi.x - lo.x, deep = hi.y - lo.y;
      for (let row = 0; row < (deep < 0.05 ? 2 : 1); row++) for (let n = 0; n < Math.max(1, high - row); n++) put(
        s, id,
        [
          x + w / 2 + (rand() - 0.5) * 0.004, FRONT + 0.060 + deep / 2 + row * (deep + 0.012) + (rand() - 0.5) * 0.005,
          z + n * (hi.z - lo.z - 0.0003)
        ],
        [0, 0, turned + (rand() - 0.5) * 5]
      );
      x += w + gap;
    });
  };
  pile(0.52, [['life-15s2p-5000'], ['lipo-12s-5000', 1, 90], ['lipo-12s-5000', 1, 90], ['liion-6s2p-8400', 2], ['life-8s-2500', 1, 90]]);
  pile(0.69, [
    ['lipo-6s-8000', 3], ['lipo-6s-5000', 3], ['lipo-12s-2200', 1, 90], ['lipo-12s-2200', 1, 90], ['lipo-12s-1300', 1, 90],
    ['lipo-12s-1300', 1, 90]
  ]);
  pile(0.85, [['lipo-6s-3300', 3], ['lipo-8s-3300', 2], ['lipo-8s-2200', 2], ['lipo-10s-2200', 1, 90], ['lipo-10s-2200', 1, 90]]);
  pile(1.01, [['lipo-6s-2200', 3], ['lipo-6s-1300', 3], ['lipo-6s-1300', 3], ['lipo-8s-1300', 2], ['lipo-6s-450', 3], ['lipo-6s-850', 2]]);
  pile(1.17, [
    ['lipo-4s-1300', 4], ['lipo-4s-1300', 3], ['lipo-4s-850', 4], ['lipo-3s-850', 4], ['lipo-3s-850', 3], ['lipo-3s-450', 5],
    ['lipo-3s-450', 4], ['supercap-16v-58f', 1, 90]
  ]);
  const cells = [
    'cell-21700', 'cell-21700', 'cell-21700', 'cell-18650', 'cell-18650', 'cell-18650', 'cell-18650', 'cell-26650-lfp',
    'cell-26650-lfp', 'cell-26650-lfp', 'cell-nimh-sc', 'cell-nimh-sc', 'cell-nimh-sc'
  ];
  cells.forEach((id, k) => {
    for (const y of [0.065, 0.105, 0.145, 0.185]) put(
      s, id, [b.x0 + 0.042 + k * 0.048, FRONT + y + (k % 2) * 0.006, 1.33], [0, 0, (k * 53 + y * 900) % 360]
    );
  });
  // tanks on top
  put(s, 'tank-air-3-cf', [b.x0 + 0.33, FRONT + 0.17, 1.52], [0, 0, 90]); put(s, 'tank-buffer-0.25', [b.x0 + 0.28, FRONT + 0.075, 1.52], [0, 0, 84]);
  put(s, 'tank-air-0.8', [b.x0 + 0.08, FRONT + 0.17, 1.52], [90, 0, 0]);
  put(s, 'tank-soda', [b.x0 + 0.585, FRONT + 0.15, 1.52], [90, 0, 0]);
  put(s, 'tank-co2-90g', [b.x0 + 0.51, FRONT + 0.09, 1.52], [90, 0, 0]);
  const air = tier(s, b, 1.52, 0.30, 0.16); light(s, b, TOP + 0.014, 0.20);
  put(s, 'tank-air-0.7-cf', [b.x0 + 0.15, TIER, air], [0, 0, 90]);
  put(s, 'tank-air-0.8', [b.x0 + 0.40, TIER - 0.01, air], [0, 0, 90]);
  put(s, 'tank-co2-16g', [b.x0 + 0.56, TIER, air], [90, 0, 0]);
  put(s, 'tank-co2-16g', [b.x0 + 0.60, TIER, air], [90, 0, 0]);
  put(s, 'tank-air-0.2', [b.x0 + 0.17, TIER + 0.01, air + 0.086], [0, 0, 86]);
  // bearings: twelve small drawers, one of them pulled out
  const names = ['608', '6800', '6802', '6902', '6004', '6804', '6805', '6205', '7204', 'NEEDLE', 'THRUST', 'BUSH'], cw = b.w / 4, ch = 0.128;
  names.forEach((text, k) => drawer(
    s, b.x0 + (k % 4 + 0.5) * cw, 0.425 - Math.floor(k / 4) * ch, cw, ch,
    [C.duck, C.linen, C.duck, C.linen][(k + Math.floor(k / 4)) % 4], { text, open: k === 2 ? 0.12 : 0 }
  ));
  const o = [b.x0 + 2.5 * cw, FRONT - 0.050, 0.385];
  for (let k = 0; k < 9; k++) put(
    s, ['bearing-6802', 'bearing-6004', 'bearing-6802', 'bearing-608'][k % 4],
    [o[0] - 0.045 + (k % 3) * 0.044, o[1] - 0.030 + Math.floor(k / 3) * 0.045, o[2] + (k % 2) * 0.004],
    [90 + ((k * 37) % 24) - 12, 0, k * 40]
  );
}

// The wall of things with teeth, on pegs. Their outline is painted behind them, so that one sees what is missing
function gears(s, b) {
  back(s, b, 0.62, 1.86, C.petrol); back(s, b, 0.08, 0.62, C.rose); back(s, b, 1.86, TOP, C.duck);
  shelf(s, b, 0.62); shelf(s, b, 0.10); shelf(s, b, 1.88);
  label(s, b.mid, 1.88, 'BELTS AND GEARS', 0.27);
  const y = P.back - 0.024;
  const hang = (id, x, z) => {
    const [a, c] = COMPONENTS[id].box, r = (c[0] - a[0]) / 2000;
    s.add(slab(circle(r + 0.009, 36), 0.0014, 0.0003, { seg: 1, holes: [circle(r + 0.0055, 36)] }), {
      colour: C.linen, at: [b.x0 + x, P.back - 0.0142, z], rot: [90, 0, 0], lux: 60, wear: 0, wob: 0.0006
    });
    peg(s, b.x0 + x, z, 0.0048, 0.062); put(s, id, [b.x0 + x, y, z], [0, (x * 997) % 30, 0], 'peg');
  };
  hang('sprocket-40-36', 0.100, 1.745); hang('gear-m3-48', 0.275, 1.740); hang('pulley-htd8-48', 0.432, 1.760); hang('gear-m2-60', 0.572, 1.755);
  hang('sprocket-25-48', 0.068, 1.590); hang('sprocket-219-30', 0.170, 1.595);
  hang('gear-m2-40', 0.268, 1.600); hang('pulley-htd8-36', 0.370, 1.600);
  hang('sprocket-40-24', 0.485, 1.605); hang('pulley-htd5-60', 0.600, 1.612);
  hang('pulley-htd5-36', 0.045, 1.480); hang('pulley-htd5-48', 0.125, 1.475);
  hang('gear-m1.5-54', 0.222, 1.478); hang('sprocket-35-24', 0.318, 1.484);
  hang('gear-m1.5-36', 0.402, 1.488); hang('pulley-htd5-28', 0.468, 1.492); hang('gear-m2-24', 0.532, 1.496);
  hang('pulley-pj8-80', 0.612, 1.492);
  // belts on round hooks: long loops, drawn as they hang
  light(s, b, 1.88 - 0.024, 0.26); light(s, b, 0.62 - 0.024, 0.18); light(s, b, TOP + 0.014, 0.12);
  const loops = [
    [0.055, 0.46, 0.018, 15], [0.112, 0.54, 0.020, 15], [0.168, 0.40, 0.016, 9], [0.226, 0.58, 0.022, 25],
    [0.288, 0.47, 0.018, 15], [0.348, 0.55, 0.024, 20], [0.410, 0.43, 0.018, 9]
  ];
  for (const [x, long, r, wide] of loops) { peg(s, b.x0 + x, 1.385, 0.0085, 0.085); belt(s, b.x0 + x, 1.385 + 0.0085, long, r, wide / 1000); }
  for (const [x, long, wide] of [[0.474, 0.44, 0.008], [0.528, 0.53, 0.010], [0.584, 0.56, 0.013], [0.632, 0.42, 0.008]]) {
    peg(s, b.x0 + x, 1.385, 0.0085, 0.075); chain(s, b.x0 + x, 1.385 + 0.0085, long, wide);
  }
  // small ones in rows on the shelf
  [
    'pulley-htd8-24-wide', 'pulley-htd8-18', 'pulley-htd5-24-wide', 'pulley-htd5-18', 'pulley-htd5-16', 'gear-m3-14',
    'gear-m2-16', 'gear-m2-12', 'worm-m3', 'worm-m2', 'worm-m1.5'
  ].forEach((id, k, all) => put(s, id, [b.x0 + 0.045 + (k * (b.w - 0.09)) / (all.length - 1), FRONT + 0.09, 0.62], [90, 0, 0]));
  [
    'gear-m3-20', 'sprocket-35-15', 'sprocket-40-15', 'pulley-htd8-30', 'pulley-htd5-48-wide', 'gear-m3-32'
  ].forEach((id, k) => put(s, id, [b.x0 + 0.06 + k * 0.103, FRONT + 0.20, 0.62], [90, 0, 0]));
  // rams below, lying in cradles, and shafts standing in a rack
  const ram = (id, x, turned = 90) => put(s, id, [b.x0 + x, FRONT + 0.17, 0.10], [turned, 0, 0]);
  ram('ram-63-150', 0.065); ram('ram-63-160-55bar', 0.175); ram('ram-40-100', 0.270); ram('ram-el-200', 0.355);
  s.add(box(0.215, 0.20, 0.10, 0.010), { stuff: 'wood', colour: C.beech, at: [b.x0 + 0.530, FRONT + 0.17, 0.15], lux: 100 });
  [
    'shaft-20-hard', 'shaft-15-ti', 'shaft-25-ti', 'shaft-12-hard', 'shaft-20-ti', 'shaft-15-hard', 'shaft-30',
    'shaft-10-ti', 'shaft-20-tube', 'shaft-12', 'rod-m12', 'shaft-10-hard'
  ].forEach((id, k) => put(s, id, [b.x0 + 0.450 + (k % 4) * 0.053, FRONT + 0.10 + Math.floor(k / 4) * 0.066, 0.115], [90, 0, 0]));
  put(s, 'shock-120', [b.x0 + 0.07, FRONT + 0.13, 1.88], [90, 0, 0]);
  put(s, 'spring-push-200', [b.x0 + 0.17, FRONT + 0.17, 1.88], [90, 0, 0]);
  put(s, 'spring-push-120', [b.x0 + 0.265, FRONT + 0.12, 1.88], [90, 0, 0]);
  put(s, 'spring-pull-240', [b.x0 + 0.45, FRONT + 0.10, 1.88], [0, 0, 82]);
  put(s, 'spring-pull-140', [b.x0 + 0.44, FRONT + 0.18, 1.88], [0, 0, 97]);
  put(s, 'spring-push-90', [b.x0 + 0.60, FRONT + 0.13, 1.88], [90, 0, 0]);
}

function belt(s, x, z, long, r, wide) {
  const list = [], n = 14, thick = 0.0032;
  for (let k = 0; k <= n; k++) { const a = Math.PI * (1 - k / n); list.push([Math.cos(a) * r * 0.62, z - r * 0.62 + Math.sin(a) * r * 0.62]); }
  for (let k = 0; k <= n; k++) { const a = -Math.PI * (k / n), R = r * 1.5; list.push([Math.cos(a) * R, z - long + R + Math.sin(a) * R]); }
  const inner = list, outer = list.map(([u, v], k) => {
    const p = list[(k + list.length - 1) % list.length], q = list[(k + 1) % list.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    return [u - (dy / l) * thick, v + (dx / l) * thick];
  });
  s.add(slab([...outer].reverse(), wide, 0.0006, { seg: 1, holes: [inner], crease: 60 }), {
    stuff: 'rubber', colour: '#26262a', at: [x, P.back - 0.026 - wide / 2, 0], rot: [90, 0, 0], lux: 60, wob: 0.0012
  });
}

const PLATE = slab(
  round([[-0.0095, -0.0044], [0.0095, -0.0044], [0.0095, 0.0044], [-0.0095, 0.0044]], 0.0043, { steps: 1 }), 0.0016, 0,
  { seg: 1 }
), ROLLER = rod(0.0038, 0.008, 0, 7);
function chain(s, x, z, long, wide) {
  const pitch = 0.0127, n = Math.round((long * 2) / pitch / 2) * 2, half = n / 2, y = P.back - 0.036;
  const at = (k) => {
    const t = ((k % n) + n) % n, side = t < half ? -1 : 1, u = side < 0 ? t / half : 2 - t / half, spread = 0.0085 + 0.014 * Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.72);
    return [x + side * spread * (u > 0.93 ? (1 - u) / 0.07 : 1), z - u * long];
  };
  for (let k = 0; k < n; k++) {
    const p = at(k), q = at(k + 1), a = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], off = k % 2 ? wide * 0.5 : wide * 0.34;
    for (const e of [-1, 1]) s.add(PLATE, {
      stuff: 'steel', colour: k % 2 ? '#8f8a84' : '#ffffff', at: [m[0], y + e * off, m[1]], rot: [90, -a, 0], lux: 14, wob: 0
    });
    s.add(ROLLER, { stuff: 'steel', colour: '#d8d2c8', at: [p[0], y, p[1]], rot: [90, 0, 0], lux: 10, wob: 0 });
  }
}

function electronics(s, b) {
  const levels = [0.62, 0.90, 1.16, 1.42], tones = [C.petrol, C.yolk, C.duck, C.rose];
  back(s, b, 0.08, 0.62, C.tomato);
  levels.forEach((z, k) => { back(s, b, z, levels[k + 1] ?? TOP, tones[k]); shelf(s, b, z); });
  label(s, b.mid, 1.16, 'CONTROLLERS', 0.22); label(s, b.mid, 1.42, 'SMALL THINGS', 0.23); label(s, b.mid, 0.90, 'SERVOS');
  const lay = (z, x, y, w, d, colour) => { tray(s, [b.x0 + x, FRONT + y, z], w, d, colour); };
  // trays lean towards whoever is choosing
  const card = (z, x, w, colour, list) => s.within({ at: [b.x0 + x, FRONT + 0.115, z + 0.004], rot: [-24, 0, 0] }, () => {
    tray(s, [0, 0, 0], w, 0.19, colour); for (const [id, px, py, rot = [0, 0, 90]] of list) put(s, id, [px, py, 0.007], rot);
  });
  card(
    1.16, 0.155, 0.285, C.linen,
    [
      ['esc-120-12s', -0.105, 0.0], ['esc-100-8s', -0.055, 0.02], ['esc-80-6s', -0.010, 0.025], ['esc-60-6s', 0.030, 0.03],
      ['esc-45-6s', 0.066, 0.03], ['esc-35-6s', 0.096, 0.03], ['esc-20-4s', 0.120, 0.03], ['esc-12-3s', 0.120, -0.045],
      ['esc-4in1-45-8s', 0.020, -0.052, [0, 0, 0]], ['esc-4in1-25-6s', 0.072, -0.052, [0, 0, 0]]
    ]
  );
  card(
    1.16, 0.455, 0.275, C.linen,
    [
      ['escb-2x60', -0.085, 0.0], ['escb-2x25', -0.012, 0.030], ['escb-30', 0.040, 0.038], ['escb-15', 0.072, 0.045],
      ['escb-2x5', 0.100, 0.045], ['rx-10', 0.005, -0.055, [0, 0, 0]], ['rx-6', 0.085, -0.020, [0, 0, 0]],
      ['rx-4', 0.090, -0.060, [0, 0, 0]]
    ]
  );
  [
    ['servo-180', 0.085], ['servo-60', 0.215], ['servo-40', 0.310], ['servo-25', 0.390], ['servo-standard', 0.470],
    ['servo-9g', 0.545]
  ].forEach(([id, x]) => put(s, id, [b.x0 + x, FRONT + 0.13, 0.90], [90, 0, 0]));
  [
    ['contactor-400', 0.075, 0.13], ['contactor-100', 0.175, 0.12], ['relay-rc-30', 0.250, 0.09],
    ['switch-key-300', 0.335, 0.13], ['terminal-5', 0.245, 0.17], ['cap-10000-63v', 0.440, 0.13],
    ['cap-2200-63v', 0.500, 0.10], ['cap-1000-35v', 0.545, 0.09], ['cap-1000-35v', 0.570, 0.12]
  ].forEach(([id, x, y]) => put(s, id, [b.x0 + x, FRONT + y, 0.62], id.startsWith('cap') ? [0, -90, 0] : [0, 0, 0]));
  levels.forEach((z, k) => light(s, b, levels[k + 1] ? levels[k + 1] - 0.024 : TOP + 0.014, k === 3 ? 0.26 : 0.12)); light(s, b, 0.62 - 0.024, 0.16);
  const over = tier(s, b, 1.42, 0.175), high = tier(s, b, over, 0.215), x = (f) => b.x0 + b.w * f, low = tier(s, b, 0.90, 0.115), relay = tier(s, b, 0.62, 0.125);
  [C.linen, C.petrol, C.yolk, C.tomato, C.duck].forEach((lid, k) => jar(
    s, [b.x0 + 0.066 + k * 0.119, TIER, over], 1.12, lid, (r, h) => fillJar(s, k + 5, r, h)
  ));
  carton(s, [x(0.14), TIER, high], [0.125, 0.115, 0.115], C.petrol, 'XT90', 3);
  carton(s, [x(0.37), TIER, high], [0.115, 0.110, 0.095], C.tomato, 'XT60', -4);
  carton(s, [x(0.60), TIER, high], [0.130, 0.115, 0.130], C.duck, 'WIRE', 2, '12 AWG');
  carton(s, [x(0.85), TIER, high], [0.130, 0.115, 0.100], C.yolk, 'ZIP TIES', -2);
  carton(s, [x(0.12), TIER, low], [0.100, 0.100, 0.062], C.linen, 'HORNS', 2);
  carton(s, [x(0.32), TIER, low], [0.105, 0.100, 0.070], C.tomato, 'SERVO 40', -3);
  carton(s, [x(0.54), TIER, low], [0.110, 0.100, 0.060], C.duck, 'SERVO 25', 2);
  carton(s, [x(0.78), TIER, low], [0.120, 0.100, 0.075], C.linen, 'SERVO 60', -2);
  carton(s, [x(0.16), TIER, relay], [0.130, 0.100, 0.085], C.petrol, 'FUSES', -2);
  carton(s, [x(0.42), TIER, relay], [0.110, 0.100, 0.070], C.yolk, 'SWITCHES', 3);
  [['link-xt150', 0.62], ['link-xt90', 0.77], ['link-xt60', 0.89]].forEach(([id, f]) => put(s, id, [x(f), TIER, relay], [0, 0, 90]));
  // jars of screws and plugs
  const lids = [C.tomato, C.yolk, C.petrol, C.tomato, C.linen];
  lids.forEach((lid, k) => jar(s, [b.x0 + 0.062 + k * 0.121, FRONT + 0.105 + (k % 2) * 0.035, 1.42], 1.12, lid, (r, h) => fillJar(s, k, r, h)));
  [
    ['tank-co2-570g', 0.07], ['tank-buffer-2', 0.19], ['tank-air-0.7-cf', 0.31]
  ].forEach(([id, x]) => put(s, id, [b.x0 + x, FRONT + 0.17, 0.10], [90, 0, 0]));
  paintCan(s, [b.x0 + 0.445, FRONT + 0.13, 0.10], 0, C.tomato, { open: false, k: 0.95 });
  paintCan(s, [b.x0 + 0.545, FRONT + 0.20, 0.10], 0, C.duck, { open: false, k: 0.80 });
  paintCan(s, [b.x0 + 0.450, FRONT + 0.14, 0.254], 0, C.yolk, { open: false, k: 0.85 });
}

export function tray(s, at, w, d, colour) {
  s.within({ at }, () => {
    s.add(slab(rect(w, d, 0.014), 0.004, 0.001, { seg: 1 }), { stuff: 'enamel', colour, at: [0, 0, 0.003], lux: 150, wob: 0 });
    s.add(slab(
      rect(w, d, 0.014), 0.018, 0.0016, { holes: [rect(w - 0.007, d - 0.007, 0.011)] }
    ), { stuff: 'enamel', colour: C.petrol, at: [0, 0, 0.010], lux: 100, wob: 0 });
  });
}

const BITS = [
  'pulley-htd3-14', 'bearing-608', 'gear-m1-12', 'link-xt30', 'bush-6', 'bearing-608', 'link-xt30', 'bush-6',
  'pulley-htd3-14', 'gear-m1-12'
];
function fillJar(s, k, r, h) {
  const rand = random(k + 60), n = [26, 20, 26, 9, 26, 18, 8, 22, 22, 24][k];
  for (let i = 0; i < n; i++) {
    const a = rand() * 6.28, q = Math.sqrt(rand()) * (r - 0.011), z = 0.008 + (i / n) * h * 0.78;
    put(s, BITS[k], [Math.cos(a) * q, Math.sin(a) * q, z], [rand() * 360, rand() * 360, rand() * 360]);
  }
}

// ------------------------------------------------------------------------------------------------ what stands around

// Hooks over the top rail, wheels at its feet
export function ladder(s, at) {
  const lean = 13;
  s.within({ at, rot: [-lean, 0, 0] }, () => {
    for (const x of [-0.17, 0.17]) s.add(box(0.034, 0.060, 2.02, 0.010, { cut: 0.25 }), {
      colour: C.yolk, at: [x, 0, 1.03], grain: 'z', lux: 60, wear: 1, wob: 0.0022, ink: 0.0036
    });
    for (let k = 0; k < 7; k++) s.add(box(0.325, 0.075, 0.024, 0.007), {
      ...board, at: [0, 0, 0.27 + k * 0.265], rot: [lean, 0, 0], lux: 70, wear: 0.9
    });
    for (const x of [-0.17, 0.17]) s.add(turn([[0.006, -0.010], [0.030, -0.010, 0.004], [0.030, 0.010, 0.004], [0.006, 0.010]], { sides: 28 }), {
      stuff: 'rubber', colour: '#2a2522', at: [x + Math.sign(x) * 0.030, 0, 0.030], rot: [0, 90, 0], lux: 50
    });
  });
}
