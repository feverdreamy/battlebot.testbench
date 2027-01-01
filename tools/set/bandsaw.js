// The bandsaw. A fat C of cast iron with two round doors: a silhouette you know from across the hall.
// Its front looks along -y. The blade really runs over both wheels, through the guides and the slot of the table.
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { ball, box, circle, coil, random, rect, rod, round, slab, tube, turn } from './kit.js';
import { tone } from './lamps.js';
import { letters } from './props.js';

const LOW = 0.47, HIGH = 1.275, WHEEL = 0.200, FACE = -0.085, TABLE = 0.815;
const steel = { stuff: 'steel', colour: '#ffffff', lux: 60, wob: 0 };
const cast = { stuff: 'enamel', colour: C.duck, lux: 90, wear: 0.8, wob: 0.0016 };
const red = { stuff: 'enamel', colour: C.tomato, lux: 110, wear: 0.8, wob: 0.0005 };

export function bandsaw(s) {
  frame(s); door(s, LOW, 0.238, 5); door(s, HIGH, 0.226, 5);
  plinth(s); table(s); blade(s); guide(s); tension(s); switches(s); motor(s); work(s);
  s.mark('saw', [0, 0, 0]);
}

function frame(s) {
  const c = round([
    [-0.325, 0.19, 0.12], [0.300, 0.19, 0.24], [0.300, 0.735, 0.05], [-0.085, 0.735, 0.075], [-0.085, 1.022, 0.075],
    [0.300, 1.022, 0.05], [0.300, 1.525, 0.24], [-0.325, 1.525, 0.22]
  ], 0.1, { steps: 9, cut: 0.2 });
  s.add(slab(c, 0.170, 0.022, { seg: 4 }), { ...cast, rot: [90, 0, 0], ink: 0.0042 });
  // a raised spine, as cast iron has where it carries the load
  s.add(box(0.050, 0.200, 0.86, 0.022, { seg: 3 }), { ...cast, at: [-0.205, 0, 0.86], grain: 'z' });
  for (const z of [0.52, 1.20]) for (const x of [-0.262, -0.148]) s.add(rod(0.012, 0.012, 0.003, 6), { ...steel, at: [x, FACE - 0.004, z], rot: [90, 0, 0] });
}

function door(s, z, r, arms) {
  s.within({ at: [0, FACE, z], rot: [90, 0, 0] }, () => {
    // well, wheel with its rubber tyre, then the door with openings one can look through
    s.add(turn([[0, -0.006], [r - 0.006, -0.006], [r - 0.006, 0.036]], { sides: 56 }), { stuff: 'iron', colour: '#1d2022', lux: 60, wob: 0 });
    s.add(turn([
      [WHEEL - 0.026, 0.004], [WHEEL - 0.004, 0.004, 0.002], [WHEEL - 0.004, 0.024, 0.002], [WHEEL - 0.026, 0.024, 0.002],
      [WHEEL - 0.026, 0.004]
    ], { sides: 56 }), { stuff: 'iron', colour: '#5c6064', lux: 60, wob: 0 });
    s.add(turn([
      [WHEEL - 0.0045, 0.005], [WHEEL, 0.006, 0.002], [WHEEL, 0.022, 0.002], [WHEEL - 0.0045, 0.023]
    ], { sides: 56 }), { stuff: 'rubber', colour: '#4a2a22', lux: 40, wob: 0 });
    for (let k = 0; k < arms; k++) {
      const a = (k / arms) * 360 + 12;
      s.add(box(WHEEL - 0.04, 0.026, 0.012, 0.004, { seg: 1 }), {
        stuff: 'iron', colour: '#5c6064', at: [Math.cos(a / 57.3) * 0.095, Math.sin(a / 57.3) * 0.095, 0.013],
        rot: [0, 0, a], lux: 50, wob: 0
      });
    }
    s.add(rod(0.036, 0.030, 0.004), { stuff: 'iron', colour: '#5c6064', at: [0, 0, 0.012], lux: 50 });
    const eyes = Array.from({ length: arms }, (_, k) => petal(((k + 0.5) / arms) * Math.PI * 2 + 0.2, 0.078, r - 0.052, arms));
    s.add(slab(circle(r, 64), 0.024, 0.009, { holes: eyes, seg: 3 }), { ...cast, colour: tone(C.duck, 1.10), at: [0, 0, 0.046], ink: 0.0040 });
    s.add(turn([[r + 0.001, 0.030], [r + 0.014, 0.034, 0.006], [r + 0.014, 0.046, 0.006], [r - 0.010, 0.052, 0.008]], { sides: 64 }), { ...cast });
    s.add(turn([[0, 0.078], [0.030, 0.074, 0.008], [0.046, 0.060, 0.008], [0.052, 0.050]], { sides: 32 }), { ...red, ink: 0.003 });
    // two hinges on the left, a knob on the right
    for (const y of [-0.10, 0.10]) {
      const x = -Math.sqrt(r * r - y * y) - 0.016;
      s.add(rod(0.0095, 0.052, 0.003, 16), { stuff: 'brass', colour: '#c1933f', at: [x, y, 0.040], rot: [90, 0, 0], lux: 60 });
      s.add(box(0.05, 0.032, 0.007, 0.002), { stuff: 'brass', colour: '#c1933f', at: [x + 0.034, y, 0.060], lux: 60 });
    }
    s.add(turn([[0, 0.092], [0.017, 0.090, 0.005], [0.021, 0.076, 0.006], [0.010, 0.064, 0.004], [0.010, 0.050]], { sides: 24 }), {
      ...red, stuff: 'resin', at: [r - 0.022, 0, 0], ink: 0.0026
    });
  });
}

// An opening between two spokes: wide outside, narrow inside, all corners round
function petal(a, inner, outer, n) {
  const wide = Math.PI / n - 0.10, arc = (r, from, to, steps) => Array.from({ length: steps + 1 }, (_, k) => {
    const t = from + ((to - from) * k) / steps; return [r * Math.cos(a + t), r * Math.sin(a + t)];
  });
  return round([...arc(inner, -wide * 0.55, wide * 0.55, 1), ...arc(outer, wide, -wide, 8)], 0.020, { steps: 4 });
}

function plinth(s) {
  const foot = round([[-0.40, 0.02, 0.03], [0.38, 0.02, 0.03], [0.30, 0.205, 0.025], [-0.325, 0.205, 0.025]], 0.03, { cut: 0.2 });
  s.add(slab(foot, 0.44, 0.018, { seg: 3 }), { ...cast, colour: C.petrol, rot: [90, 0, 0], at: [0, 0.02, 0], ink: 0.004 });
  s.add(box(0.36, 0.026, 0.118, 0.010), { ...cast, at: [-0.01, -0.206, 0.112], ink: 0.003 });
  s.add(slab(round([[-0.045, 0], [0.045, 0], [0.045, 0.020], [-0.045, 0.020]], 0.018), 0.022, 0.006), {
    stuff: 'brass', colour: '#c1933f', at: [-0.01, -0.226, 0.108], rot: [90, 0, 0], lux: 90
  });
  for (const x of [-0.31, 0.29]) for (const y of [-0.14, 0.18]) s.add(turn([[0, 0], [0.034, 0, 0.004], [0.026, 0.026, 0.004], [0, 0.027]], { sides: 22 }), {
    stuff: 'rubber', colour: '#211d1d', at: [x, y, 0], lux: 40
  });
}

function table(s) {
  const at = [0.185, -0.005], hole = circle(0.034, 28, 0.015, 0.0), groove = rect(0.018, 0.40, 0.001);
  const cut = [[0.0135, -0.24], [0.0165, -0.24], [0.0165, -0.036], [0.0135, -0.036]];
  const iron = { stuff: 'steel', colour: '#c9ccd0', lux: 130, wear: 0.4, wob: 0.0006 };
  s.add(slab(
    rect(0.46, 0.46, 0.035, { steps: 7 }), 0.018, 0.004, { holes: [hole, cut] }
  ), { ...iron, stuff: 'iron', colour: '#70767b', at: [...at, TABLE - 0.022] });
  s.add(slab(
    rect(0.46, 0.46, 0.035, { steps: 7 }), 0.010, 0.003,
    { holes: [hole, cut, groove.map(([x, y]) => [x + 0.135, y])], seg: 2 }
  ), { ...iron, at: [...at, TABLE - 0.0052], ink: 0.003 });
  s.add(slab(
    circle(0.0332, 28, 0.015, 0), 0.006, 0.001,
    { holes: [rect(0.004, 0.044, 0.0015).map(([x, y]) => [x + 0.015, y - 0.004])] }
  ), { stuff: 'brass', colour: '#c8a04c', at: [...at, TABLE - 0.0035], lux: 160, wob: 0 });
  // what it tilts on: two quarter rounds with a scale, and the knob that holds them
  for (const y of [-0.10, 0.11]) s.add(slab(round([[-0.095, 0, 0.004], [0.095, 0, 0.004], [0.075, -0.055], [0, -0.082], [-0.075, -0.055]], 0.04), 0.024, 0.005), {
    ...cast, colour: C.petrol, at: [at[0] - 0.02, y, TABLE - 0.030], rot: [90, 0, 0]
  });
  s.add(turn([[0, 0.03], [0.012, 0.028, 0.004], [0.030, 0.022, 0.006], [0.030, 0.008, 0.006], [0.010, 0, 0.002]], { sides: 9, crease: 50 }), {
    ...red, stuff: 'resin', at: [at[0] - 0.02, -0.122, TABLE - 0.062], rot: [90, 0, 0], ink: 0.0024
  });
  // fence
  s.add(box(0.022, 0.44, 0.052, 0.004), { ...steel, lux: 100, at: [at[0] + 0.085, at[1], TABLE + 0.027], grain: 'y' });
  s.add(box(0.050, 0.030, 0.040, 0.008), { ...red, at: [at[0] + 0.085, at[1] - 0.226, TABLE + 0.016], ink: 0.0024 });
  s.add(tube([
    [at[0] + 0.085, at[1] - 0.238, TABLE + 0.022], [at[0] + 0.102, at[1] - 0.262, TABLE + 0.040],
    [at[0] + 0.125, at[1] - 0.268, TABLE + 0.062]
  ], 0.0055, { sides: 10 }), steel);
}

function blade(s) {
  const teeth = [], z0 = 0.70, z1 = 1.06, step = 0.0085, n = Math.round((z1 - z0) / step);
  for (let k = 0; k < n; k++) teeth.push([-0.0085, z0 + k * step], [-0.0052, z0 + (k + 0.25) * step], [-0.0058, z0 + (k + 0.8) * step]);
  s.add(slab(
    [[0.0085, z0], [0.0085, z1], ...teeth.reverse()].reverse(), 0.0012, 0, { crease: 20 }
  ), { ...steel, at: [WHEEL, 0, 0], rot: [90, 0, 90], lux: 60 });
}

function guide(s) {
  s.add(box(0.024, 0.024, 0.30, 0.003), { ...steel, at: [WHEEL + 0.004, 0.036, 1.06], grain: 'z', lux: 80 });
  s.add(box(0.062, 0.042, 0.046, 0.009), { ...cast, colour: C.petrol, at: [WHEEL + 0.002, 0.030, 0.948], ink: 0.0026 });
  for (const x of [-0.0145, 0.0145]) s.add(turn([
    [0.004, -0.004], [0.0125, -0.004, 0.001], [0.0125, 0.004, 0.001], [0.004, 0.004]
  ], { sides: 24 }), { ...steel, at: [WHEEL + x, 0.000, 0.936], rot: [0, 90, 0] });
  s.add(box(0.058, 0.010, 0.120, 0.004), { ...red, at: [WHEEL + 0.002, -0.022, 1.012], grain: 'z', ink: 0.0026 });
  s.add(turn([[0, 0.022], [0.012, 0.021, 0.003], [0.015, 0.010, 0.003], [0.007, 0, 0.001]], { sides: 18 }), {
    stuff: 'resin', colour: C.yolk, at: [WHEEL + 0.036, 0.034, 0.950], rot: [0, 90, 0], lux: 100, ink: 0.0022, wob: 0
  });
}

// The wheel on top that pulls the blade tight
function tension(s) {
  s.within({ at: [0, 0, 1.52] }, () => {
    s.add(turn([[0.040, -0.01], [0.034, 0.018, 0.010], [0.014, 0.024, 0.004], [0.012, 0.070]], { sides: 28 }), cast);
    s.add(tube(circle(0.066, 24).map(([x, y]) => [x, y, 0.078]), 0.0095, { sides: 14, closed: true, step: 0.012 }), { ...red, ink: 0.003 });
    for (const a of [10, 130, 250]) s.add(tube([[
      0.010 * Math.cos(a / 57.3), 0.010 * Math.sin(a / 57.3), 0.070
    ], [0.066 * Math.cos(a / 57.3), 0.066 * Math.sin(a / 57.3), 0.078]], 0.0062, { sides: 10 }), red);
    s.add(ball(0.019, 20), { ...red, at: [0, 0, 0.074] });
    s.add(turn([[0, 0.048], [0.0095, 0.046, 0.004], [0.0105, 0.022, 0.006], [0.0055, 0, 0.001]], { sides: 18 }), {
      stuff: 'resin', colour: C.yolk, at: [0.060, 0.026, 0.084], lux: 100, ink: 0.0024
    });
  });
}

function switches(s) {
  s.within({ at: [-0.205, FACE - 0.006, 0.93], rot: [90, 0, 0] }, () => {
    s.add(box(0.082, 0.150, 0.034, 0.012, { seg: 3 }), { stuff: 'enamel', colour: C.yolk, at: [0, 0, 0.020], lux: 130, ink: 0.003, wob: 0.0005 });
    s.add(turn([[0, 0.030], [0.013, 0.029, 0.005], [0.016, 0.012, 0.003], [0.016, 0]], { sides: 26 }), {
      stuff: 'resin', colour: '#3f8f55', at: [0, 0.040, 0.034], lux: 90, wob: 0
    });
    s.add(turn([[0, 0.034], [0.020, 0.032, 0.008], [0.023, 0.020, 0.004], [0.012, 0.012, 0.003], [0.012, 0]], { sides: 30 }), {
      stuff: 'resin', colour: C.tomato, at: [0, -0.034, 0.034], lux: 90, ink: 0.0024, wob: 0
    });
  });
  s.add(tube([
    [-0.205, FACE - 0.012, 0.855], [-0.206, FACE - 0.012, 0.80], [-0.250, FACE - 0.010, 0.70], [-0.292, FACE + 0.004, 0.56],
    [-0.318, 0.02, 0.44]
  ], 0.0075, { sides: 10 }), { stuff: 'rubber', colour: '#231f20', lux: 40, wob: 0 });
  // the maker's plate
  s.within({ at: [-0.02, FACE - 0.0005, 1.555 - 0.085], rot: [90, 0, 0] }, () => 0);
}

function motor(s) {
  s.within({ at: [-0.18, 0.225, 0.40], rot: [90, 0, 0] }, () => {
    s.add(rod(0.088, 0.21, 0.014, 36), { ...cast, colour: C.petrol });
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * 360;
      s.add(box(0.016, 0.005, 0.15, 0.002, { seg: 1 }), {
        ...cast, colour: C.petrol, at: [0.092 * Math.cos(a / 57.3), 0.092 * Math.sin(a / 57.3), 0], rot: [0, 0, a], lux: 30
      });
    }
  });
}

// A board half sawn, with the cut ending at the blade. That cut is a kerf.
function work(s) {
  const n = 22, path = Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n; return [-0.115 + 0.112 * Math.sin(t * 1.55) + 0.003, -0.150 + 0.152 * t];
  }), half = 0.0013;
  const left = path.map(([x, y]) => [x - half, y]), right = path.map(([x, y]) => [x + half, y]).reverse();
  const board = [[-0.185, -0.150], ...left, ...right, [0.075, -0.150], [0.075, 0.115], [-0.185, 0.115]];
  s.add(slab(board, 0.019, 0.0010, { seg: 1, crease: 40 }), {
    stuff: 'ply', colour: C.birch, at: [WHEEL, -0.0105, TABLE + 0.0098], lux: 170, wear: 0.1, wob: 0
  });
}

export { coil, letters };
