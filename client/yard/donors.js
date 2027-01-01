// What stands in the yard to be taken apart: everyday vehicles and farm machines of no make in particular. x is forward, they stand on z 0.
// Real sizes: they are what the eye measures the hall with.
import { Shape, TAU, along, circle, rounded } from './kit.js';

const flat = (points, z) => points.map(([x, y]) => [x, y, z]);

// A tyre on a rim, its axis along Y, middle at `at`. lugs: farm tyres
export function wheel(s, at, r, w, { rim = .58, lugs = 0, colour = 'steel', deep = .3 } = {}) {
  const lie = { at, rot: [90, 0, 0], seg: Math.max(18, Math.round(r * 40)) }, h = w / 2, b = Math.min(.09, w * .22), R = r * rim;
  s.turn(
    'rubber',
    [
      [R, -h * .82], [R + (r - R) * .5, -h], [r - b, -h * .94], [r, -h + b], [r, h - b], [r - b, h * .94], [R + (r - R) * .5, h],
      [R, h * .82]
    ],
    lie
  );
  s.turn(
    colour,
    [
      [0, -h * deep], [R * .62, -h * deep], [R * .80, -h * .74], [R * 1.02, -h * .84], [R * 1.02, h * .84], [R * .80, h * .74],
      [R * .62, h * deep], [0, h * deep]
    ],
    lie
  );
  for (const q of [-1, 1]) {
    s.turn(
      'dark', [[0, 0], [R * .24, 0], [R * .24, .02], [0, .03]],
      { at: [at[0], at[1] + q * (h * deep), at[2]], rot: [q > 0 ? -90 : 90, 0, 0], seg: 12 }
    );
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      s.rod(
        'mill', [at[0] + Math.cos(a) * R * .42, at[1] + q * h * deep, at[2] + Math.sin(a) * R * .42],
        [at[0] + Math.cos(a) * R * .42, at[1] + q * (h * deep + .022), at[2] + Math.sin(a) * R * .42], R * .055, { seg: 6 }
      );
    }
  }
  for (let k = 0; k < lugs; k++) for (const q of [-1, 1]) {
    const a = ((k + (q > 0 ? .5 : 0)) / lugs) * TAU;
    s.place(
      at, [0, (a * 360) / TAU, 0],
      () => s.block('rubber', [0, q * w * .235, r + .012], [r * .085, w * .56, .055], { bevel: .012, rot: [0, 0, q * 32] })
    );
  }
}

// one side of the body at a section [x, half width, bottom, top], from the sill up
const flank = ([, w, lo, hi]) => [[w * .90, lo], [w, lo + .10], [w, lo + (hi - lo) * .62], [w * .965, hi - .05], [w * .86, hi]];
const mirrored = (points) => points.map(([y, z]) => [-y, z]).reverse();

function body(s, sections, crease = .5) {
  s.skin('faded', sections.map((at) => { const side = flank(at); return [...side, ...mirrored(side)].map(([y, z]) => [at[0], y, z]); }), { crease });
}

// a wing beside the open engine: outside as the body, inside a wall down to the sill
const INNER = .56;
function wing(s, sections, q) {
  s.skin('faded', sections.map((at) => {
    const ring = [...flank(at), [INNER, at[3]], [INNER, at[2]]];
    return (q > 0 ? ring : mirrored(ring)).map(([y, z]) => [at[0], y, z]);
  }), { crease: .5 });
}

function cabin(s, low, high, z0, z1, pillars) {              // glass between two outlines, a painted roof and painted pillars
  s.skin('glass', [flat(low, z0), flat(high, z1)], { crease: .3 });
  s.slab('faded', rounded(high.map(([x, y]) => [x * 1.02, y * 1.05]), .12, 3), .045, { at: [0, 0, z1 - .01], bevel: .02 });
  for (const k of pillars) s.rod('faded', [...low[k], z0 - .01], [...high[k], z1 + .01], .036, { seg: 6 });
}

// wheels: false, or (x, side) → does it have this one still?
export function car({ wheels = true, bonnet = true, engine = true } = {}) {
  const s = new Shape();
  const back = [[-2.02, .66, .44, .80], [-1.96, .76, .34, .90], [-1.55, .84, .24, .95], [-.6, .86, .22, .96], [.6, .86, .22, .95]];
  const front = [[1.35, .84, .24, .88]], nose = [[1.86, .76, .30, .78], [2.02, .64, .40, .68]];
  if (bonnet) body(s, [...back, ...front, ...nose]);
  else {
    // without its bonnet it is a real hole with a floor: what sits in there can be lifted out
    const wall = [.89, .853, .227, .923], lock = [1.80, .769, .293, .792];
    body(s, [...back, wall]); body(s, [lock, ...nose]);
    for (const q of [-1, 1]) wing(s, [wall, ...front, lock], q);
    s.block('dark', [1.345, 0, .275], [.93, 2 * INNER + .02, .05], { bevel: .002 });
  }
  const low = [
    [1.02, .62], [.95, .76], [-1.45, .77], [-1.86, .60], [-1.86, -.60], [-1.45, -.77], [.95, -.76], [1.02, -.62]
  ], high = [[.16, .50], [.10, .56], [-1.30, .58], [-1.52, .48], [-1.52, -.48], [-1.30, -.58], [.10, -.56], [.16, -.50]];
  cabin(s, low, high, .93, 1.43, [0, 2, 3, 4, 5, 7]);
  for (const q of [-1, 1]) {
    s.rod('faded', [-.28, q * .775, .94], [-.32, q * .575, 1.43], .032, { seg: 6 });
    s.block('dark', [-.30, q * .864, .62], [.012, .01, .62], { bevel: .002 });
    s.block('dark', [.72, q * .860, .62], [.012, .01, .60], { bevel: .002 });
    s.block('dark', [-.10, q * .872, .82], [.16, .03, .028], { bevel: .01 });
    s.block('faded', [.74, q * .93, 1.0], [.12, .16, .11], { bevel: .035 });
    s.block('head', [1.985, q * .49, .60], [.10, .24, .12], { bevel: .03 });
    s.block('tail', [-1.95, q * .62, .80], [.10, .22, .18], { bevel: .03 });
    s.block('dark', [0, q * .80, .23], [2.0, .10, .10], { bevel: .03 });
    for (const x of [1.28, -1.28]) {
      s.turn(
        'rubber', [[0, 0], [.375, 0], [.385, .012], [0, .012]], { at: [x, q * .846, .33], rot: [q > 0 ? -90 : 90, 0, 0], seg: 28 }
      );
      if (typeof wheels === 'function' ? wheels(x, q) : wheels) wheel(s, [x, q * .765, .315], .315, .205, { rim: .66 });
      else s.rod('rust', [x, q * .78, .33], [x, q * .90, .33], .13, { seg: 16 });
    }
  }
  s.block('dark', [1.99, 0, .42], [.10, 1.36, .20], { bevel: .04 });
  s.block('dark', [-2.0, 0, .46], [.10, 1.40, .20], { bevel: .04 });
  s.block('dark', [2.0, 0, .62], [.05, .70, .09], { bevel: .02 });
  s.block('white', [-2.045, 0, .66], [.01, .50, .11], { bevel: .003 });
  if (!bonnet) {
    // the edge round the hole
    const lean = [0, 8.5, 0], z = (x) => .884 - (x - 1.34) * .149;
    for (const q of [-1, 1]) { s.block('faded', [1.34, q * .575, z(1.34)], [.96, .06, .055], { bevel: .016, rot: lean }); s.block('faded', [1.34 + q * .455, 0, z(1.34 + q * .455)], [.06, 1.10, .055], { bevel: .016, rot: lean }); }
    if (engine) { s.block('mill', [1.36, .05, .60], [.52, .44, .60], { bevel: .04 }); s.rod('rust', [1.16, -.26, .80], [1.56, -.26, .80], .05); }
  }
  return s;
}

export function van() {
  const s = new Shape();
  body(
    s,
    [
      [-2.66, .86, .46, 2.02], [-2.60, .95, .34, 2.18], [-1.2, .97, .30, 2.22], [.9, .97, .30, 2.20], [1.42, .95, .30, 2.02],
      [1.98, .94, .30, 1.30], [2.55, .84, .34, 1.02], [2.72, .72, .44, .86]
    ],
    .42
  );
  s.slab(
    'glass', rounded([[-.80, -.38], [.80, -.38], [.70, .36], [-.70, .36]], .08, 3), .02,
    { at: [1.72, 0, 1.68], rot: [90, 0, 90], bevel: .004 }
  );
  s.skin(
    'glass', [[[2.01, -.80, 1.30], [2.01, .80, 1.30]], [[1.47, -.74, 2.02], [1.47, .74, 2.02]]], { caps: false, closed: false }
  );
  for (const q of [-1, 1]) {
    s.slab(
      'glass', [[.52, 1.32], [1.86, 1.32], [1.42, 1.94], [.52, 1.94]], .012,
      { at: [0, q > 0 ? .984 : -.972, 0], rot: [90, 0, 0], bevel: .002 }
    );
    s.block('dark', [.40, q * .975, 1.15], [.014, .012, 1.65], { bevel: .002 });
    s.block('dark', [-1.10, q * .975, 1.62], [2.7, .012, .05], { bevel: .002 });
    s.block('head', [2.56, q * .62, .84], [.20, .30, .20], { bevel: .05 });
    s.block('tail', [-2.64, q * .82, 1.1], [.06, .14, .46], { bevel: .02 });
    s.block('dark', [1.62, q * 1.08, 1.42], [.10, .18, .30], { bevel: .04 });
    for (const x of [1.70, -1.62]) {
      s.turn(
        'rubber', [[0, 0], [.42, 0], [.43, .012], [0, .012]], { at: [x, q * .962, .38], rot: [q > 0 ? -90 : 90, 0, 0], seg: 28 }
      );
      wheel(s, [x, q * .87, .35], .35, .22, { rim: .62 });
    }
  }
  s.block('dark', [-2.68, 0, 1.22], [.02, .014, 1.6], { bevel: .003 });
  s.block('dark', [2.70, 0, .50], [.10, 1.60, .22], { bevel: .05 });
  return s;
}

export function tractor() {
  const s = new Shape();
  s.skin(
    'faded',
    [[.35, .34, .92, 1.58], [.6, .36, .86, 1.60], [1.75, .32, .84, 1.50], [2.02, .27, .88, 1.36]].map(
      ([x, w, lo, hi]) => {
        const p = [[w, lo], [w, hi - .14], [w * .72, hi]];
        return [...p, ...p.map(([y, z]) => [-y, z]).reverse()].map(([y, z]) => [x, y, z]);
      }
    ),
    { crease: .5 }
  );
  s.block('dark', [2.04, 0, 1.08], [.06, .46, .44], { bevel: .02 });
  s.block('dark', [.8, 0, .72], [2.5, .40, .34], { bevel: .05 });
  s.block('mill', [-.62, 0, .84], [.8, .56, .60], { bevel: .08 });
  s.rod('dark', [1.1, .28, 1.5], [1.1, .28, 2.35], .045); s.block('mill', [2.2, 0, .74], [.34, .62, .40], { bevel: .04 });
  const low = [[.42, .56], [-.98, .62], [-.98, -.62], [.42, -.56]], high = [[.20, .58], [-.88, .60], [-.88, -.60], [.20, -.58]];
  s.block('faded', [-.35, 0, 1.14], [1.36, 1.20, .30], { bevel: .06 }); cabin(s, low, high, 1.26, 2.62, [0, 1, 2, 3]);
  for (const q of [-1, 1]) {
    wheel(s, [-.62, q * .92, .86], .86, .50, { rim: .56, lugs: 18, colour: 'yellow' });
    wheel(s, [1.62, q * .82, .54], .54, .34, { rim: .54, lugs: 14, colour: 'yellow' });
    s.pipe(
      'faded',
      Array.from(
        { length: 10 },
        (_, k) => { const a = .25 + (k / 9) * 2.1; return [-.62 + Math.cos(a) * 1.0, q * .84, .86 + Math.sin(a) * 1.0]; }
      ),
      .06, { seg: 6 }
    );
    s.block('head', [2.03, q * .17, 1.24], [.06, .16, .12], { bevel: .03 });
  }
  for (const q of [-1, 1]) s.rod('mill', [-1.05, q * .32, .60], [-1.75, q * .38, .48], .035);
  return s;
}

export function excavator() {
  const s = new Shape();
  for (const q of [-1, 1]) {                                 // tracks
    const y = q * 1.12, loop = [
      ...circle(.42, 9, [1.52, .46], -Math.PI / 2, Math.PI / 2), ...circle(.42, 9, [-1.52, .46], Math.PI / 2, Math.PI * 1.5)
    ];
    s.slab(
      'dark', loop.map(([x, z]) => [x * .985, .46 + (z - .46) * .90]), .44, { at: [0, y + .22, 0], rot: [90, 0, 0], bevel: .02 }
    );
    for (let k = 0; k < 44; k++) {
      const t = (k / 44) * (4 * 1.52 + TAU * .42), L = 3.04, C = Math.PI * .42;
      let p, a;
      if (t < L) [p, a] = [[-1.52 + t, .02], 180];
      else if (t < L + C) {
        a = (t - L) / .42;
        p = [1.52 + Math.sin(a) * .44, .46 - Math.cos(a) * .44];
        a = 180 - (a * 360) / TAU;
      } else if (t < 2 * L + C) [p, a] = [[1.52 - (t - L - C), .90], 0];
      else {
        a = (t - 2 * L - C) / .42;
        p = [-1.52 - Math.sin(a) * .44, .46 + Math.cos(a) * .44];
        a = -(a * 360) / TAU;
      } s.block('mill', [p[0], y, p[1]], [.11, .54, .05], { bevel: .012, rot: [0, a, 0] });
    }
    for (const x of [-1.52, 1.52]) s.rod('faded', [x, y - .25, .46], [x, y + .25, .46], .26, { seg: 18 });
    for (let k = 0; k < 5; k++) s.rod('mill', [-1 + k * .5, y - .24, .20], [-1 + k * .5, y + .24, .20], .10);
  }
  s.block('dark', [0, 0, .62], [1.9, 1.7, .32], { bevel: .06 });
  s.turn('steel', [[0, .76], [.62, .76], [.62, .94], [0, .94]], { seg: 32 });
  const weight = rounded([[-1.55, -1.18], [-1.55, 1.18], [-2.15, .95], [-2.25, 0], [-2.15, -.95]], .1);
  s.block('faded', [-.75, 0, 1.55], [2.5, 2.35, 1.18], { bevel: .10 });
  s.skin('dark', [flat(weight, .98), flat(weight, 1.72)], { crease: .5 });
  const low = [
    [1.40, 1.12], [-.15, 1.14], [-.15, .26], [1.40, .26]
  ], high = [[1.08, 1.06], [-.10, 1.08], [-.10, .30], [1.08, .30]];
  s.block('faded', [.62, .70, 1.30], [1.58, .92, .66], { bevel: .06 }); cabin(s, low, high, 1.62, 2.78, [0, 1, 2, 3]);
  s.rod('dark', [-1.5, -.6, 2.1], [-1.5, -.6, 2.6], .07);
  const box = (points, w, y = -.28) => s.slab('faded', points, w, { at: [0, y + w / 2, 0], rot: [90, 0, 0], bevel: .02 });
  box([[.55, 1.30], [.85, 1.22], [2.6, 3.25], [5.35, 3.75], [5.40, 3.98], [2.35, 3.86], [.50, 1.62]], .38);         // boom
  box([[4.95, 4.22], [5.25, 3.62], [6.15, 1.62], [6.38, 1.68], [5.72, 3.90], [5.22, 4.38]], .30);                  // stick
  s.slab(
    'mill',
    [[6.10, 1.72], [6.42, 1.72], [6.62, 1.25], [6.30, .72], [5.72, .60], [5.42, .92], [5.40, 1.06], [5.78, .92], [6.06, 1.10]],
    .92, { at: [0, .18, 0], rot: [90, 0, 0], bevel: .02 }
  );
  for (let k = 0; k < 5; k++) s.block('steel', [5.36, -.68 + k * .20, .98], [.20, .07, .06], { bevel: .015, rot: [0, 28, 0] });
  for (const y of [-.56, .0]) {
    s.rod('dark', [.95, y, 1.25], [1.7, y, 2.15], .085);
    s.rod('chrome', [1.7, y, 2.15], [2.25, y, 2.98], .05);
  }
  s.rod('dark', [2.9, -.28, 4.02], [4.15, -.28, 4.30], .085); s.rod('chrome', [4.15, -.28, 4.30], [5.12, -.28, 4.36], .05);
  s.rod('dark', [5.55, -.28, 4.05], [6.05, -.28, 2.85], .07); s.rod('chrome', [6.05, -.28, 2.85], [6.45, -.28, 1.95], .042);
  return s;
}

export function forklift() {
  const s = new Shape();
  s.block('faded', [-.55, 0, .72], [1.5, 1.10, .72], { bevel: .10 });
  s.block('dark', [-1.25, 0, .82], [.42, 1.12, .92], { bevel: .16 });
  s.block('dark', [.10, 0, .52], [1.0, 1.0, .34], { bevel: .06 });
  s.block('dark', [-.55, 0, 1.16], [.50, .52, .16], { bevel: .06 });
  s.block('dark', [-.80, 0, 1.42], [.12, .48, .50], { bevel: .06, rot: [0, -10, 0] });
  for (const q of [-1, 1]) {
    wheel(s, [.42, q * .50, .34], .34, .24, { rim: .55, colour: 'white' });
    wheel(s, [-1.10, q * .46, .27], .27, .20, { rim: .55, colour: 'white' });
    s.rod('dark', [.36, q * .48, .95], [.10, q * .46, 2.12], .034);
    s.rod('dark', [-1.05, q * .48, 1.05], [-.92, q * .46, 2.12], .034);
    s.block('mill', [.86, q * .30, 1.40], [.12, .10, 2.6], { bevel: .012 });
    s.block('mill', [.80, q * .40, 1.42], [.10, .06, 2.7], { bevel: .012 });
    s.block('steel', [1.52, q * .28, .10], [1.14, .13, .045], { bevel: .012 });
    s.block('steel', [.98, q * .28, .36], [.045, .13, .56], { bevel: .012 });
  }
  s.rod('chrome', [.84, 0, .3], [.84, 0, 2.2], .045);
  for (const z of [.35, .62]) s.block('mill', [.93, 0, z], [.05, .92, .10], { bevel: .01 });
  for (let k = 0; k < 6; k++) s.block('dark', [-.95 + k * .21, 0, 2.14], [.05, .96, .035], { bevel: .008 });
  s.rod('dark', [.02, 0, .9], [-.22, 0, 1.36], .022);
  s.pipe('dark', circle(.16, 16).concat([[.16, 0]]).map(([x, y]) => [-.23 + x * .4, y, 1.38 + x * .9]), .014, { ends: false });
  return s;
}

export function combine() {
  const s = new Shape();
  s.skin(
    'faded',
    [[-4.6, 1.15, 1.9, 3.0], [-4.0, 1.42, 1.3, 3.4], [-1.2, 1.5, 1.0, 3.55], [1.0, 1.5, 1.0, 3.5], [1.25, 1.42, 1.1, 3.35]].map(
      ([x, w, lo, hi]) => {
        const p = [[w * .92, lo], [w, lo + .25], [w, hi - .35], [w * .86, hi]];
        return [...p, ...p.map(([y, z]) => [-y, z]).reverse()].map(([y, z]) => [x, y, z]);
      }
    ),
    { crease: .5 }
  );
  const low = [
    [2.75, .92], [1.25, .95], [1.25, -.95], [2.75, -.92]
  ], high = [[2.95, .88], [1.30, .90], [1.30, -.90], [2.95, -.88]];
  s.block('faded', [2.0, 0, 1.92], [1.6, 1.95, .30], { bevel: .08 }); cabin(s, low, high, 2.05, 3.62, [0, 1, 2, 3]);
  for (const q of [-1, 1]) {
    wheel(s, [1.35, q * 1.42, .96], .96, .72, { rim: .52, lugs: 18, colour: 'yellow' });
    wheel(s, [-3.1, q * 1.15, .62], .62, .46, { rim: .52, lugs: 14, colour: 'yellow' });
    for (let k = 0; k < 4; k++) s.block('dark', [-3.4 + k * .8, q * 1.505, 2.35], [.55, .02, .7], { bevel: .008 });
  }
  s.pipe('faded', along([[-.6, 1.3, 3.4], [-.8, 1.75, 3.75], [-2.4, 1.85, 3.78], [-4.4, 1.85, 3.6]], 12), .19, { seg: 10 });
  s.skin(
    'dark',
    [
      [[2.7, .55, 1.0], [2.7, .55, 1.75], [2.7, -.55, 1.75], [2.7, -.55, 1.0]],
      [[4.3, .55, .30], [4.3, .55, .95], [4.3, -.55, .95], [4.3, -.55, .30]]
    ],
    { crease: .3 }
  );
  s.slab(
    'faded', [[4.2, .16], [5.25, .10], [5.25, .16], [4.55, .34], [4.38, 1.15], [4.2, 1.15]], 5.6,
    { at: [0, 2.8, 0], rot: [90, 0, 0], bevel: .01 }
  );
  for (const q of [-1, 1]) s.slab(
    'yellow', [[4.2, .1], [5.5, .06], [5.9, .30], [4.9, 1.2], [4.2, 1.2]], .06,
    { at: [0, q * 2.8 + .03, 0], rot: [90, 0, 0], bevel: .01 }
  );
  s.rod('steel', [4.80, -2.75, .62], [4.80, 2.75, .62], .12, { seg: 14 });
  s.rod('dark', [5.15, -2.75, 1.32], [5.15, 2.75, 1.32], .05);
  for (let a = 0; a < 6; a++) {
    const t = (a / 6) * TAU, y = Math.cos(t) * .55, z = Math.sin(t) * .55;
    s.rod('orange', [5.15 + y, -2.7, 1.32 + z], [5.15 + y, 2.7, 1.32 + z], .024, { seg: 6 });
    for (let k = 0; k < 5; k++) s.rod(
      'orange', [5.15, -2.6 + k * 1.3, 1.32], [5.15 + y, -2.6 + k * 1.3, 1.32 + z], .018, { seg: 5 }
    );
  }
  return s;
}

export function engine() {                                    // out of a lorry, on its pallet: half a ton
  const s = new Shape();
  s.block('mill', [0, 0, .62], [1.10, .56, .60], { bevel: .05 });
  s.block('dark', [0, 0, .28], [1.0, .42, .22], { bevel: .06 });
  s.block('orange', [0, .02, .98], [1.04, .34, .16], { bevel: .05 });
  s.turn('mill', [[0, 0], [.32, 0], [.33, .02], [.33, .10], [0, .10]], { at: [-.66, 0, .55], rot: [0, 90, 0], seg: 28 });
  for (const [z, r] of [[.42, .13], [.72, .09], [.60, .07]]) s.turn(
    'dark', [[0, 0], [r, 0], [r * .8, .025], [r, .05], [0, .05]], { at: [.56, z === .60 ? .2 : 0, z], rot: [0, 90, 0], seg: 20 }
  );
  s.pipe('rust', along([[-.4, -.34, .85], [0, -.42, .86], [.35, -.42, .80], [.45, -.46, .55]], 10), .06);
  s.turn(
    'mill', [[0, -.09], [.10, -.09], [.17, -.04], [.17, .04], [.10, .09], [0, .09]],
    { at: [-.42, -.44, .90], rot: [90, 0, 0], seg: 22 }
  );
  for (let k = 0; k < 6; k++) s.rod('steel', [-.42 + k * .17, .30, .90], [-.42 + k * .17, .40, .84], .018, { seg: 6 });
  return s;
}

export function pallet() {
  const s = new Shape();
  for (const y of [-.36, 0, .36]) {
    s.block('wood', [0, y, .015], [1.2, .10, .022], { bevel: .004 });
    for (const x of [-.53, 0, .53]) s.block('wood', [x, y, .07], [.14, .10, .09], { bevel: .005 });
  }
  for (let k = 0; k < 6; k++) s.block('wood', [-.54 + k * .216, 0, .128], [.13, .80, .022], { bevel: .004 });
  return s;
}
