// Things that lie about. Each is a handful of turned, cut and bent pieces. Some carry the inked line of the gloves.
import { PAINTS as C } from '../../client/look-lab/palette.js';
import { fontOf, flatten } from '../../core/geometry.js';
import { ball, box, circle, coil, random, rect, rod, round, slab, tube, turn } from './kit.js';
import { tone } from './lamps.js';

const INKED = 0.0032;

// ------------------------------------------------------------------------------------------------ lettering

const area = (c) => c.reduce((sum, p, k) => { const q = c[(k + 1) % c.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
function within(p, c) {
  let odd = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > p[1] !== c[j][1] > p[1] && p[0] < ((c[j][0] - c[i][0]) * (p[1] - c[i][1])) / (c[j][1] - c[i][1]) + c[i][0]) odd = !odd;
  return odd;
}

// Letters cut from board, each its own piece so that it can lean a little. `jiggle` in degrees.
export function letters(s, text, height, t, { weight = 800, at = [0, 0, 0], jiggle = 0, gap = 0, ease = 0.0015, ...look }) {
  const font = fontOf(weight), box = font.charToGlyph('H').getPath(0, 0, 1000).getBoundingBox(), k = height / (box.y2 - box.y1), size = 1000 * k, rand = random(text.length + 5), tiny = height < 0.03;
  const glyphs = font.stringToGlyphs(text), wide = glyphs.map((g) => (g.advanceWidth / font.unitsPerEm) * size + gap), total = wide.reduce((a, b) => a + b, 0) - gap;
  let x = -total / 2;
  glyphs.forEach((g, n) => {
    const all = flatten(g.getPath(0, 0, size).commands, height * (tiny ? 0.02 : 0.006)).map((c) => dedupe(c.map(([u, v]) => [u, v]), height * (tiny ? 0.03 : 0.004))).filter((c) => c.length > 2);
    const up = all.length && all[0].some((p) => p[1] < -height * 0.2) ? -1 : 1, list = all.map((c) => c.map(([u, v]) => [u - wide[n] / 2, v * up - height / 2]));
    for (const outer of list.filter((c) => !list.some((d) => d !== c && within(c[0], d)))) {
      const holes = list.filter((c) => c !== outer && within(c[0], outer)), solid = area(outer) < 0 ? [...outer].reverse() : outer;
      s.add(slab(solid, t, tiny ? 0 : Math.min(ease * 3, t * 0.3), { holes, seg: tiny ? 1 : 2 }), {
        ...look, at: [at[0] + x + wide[n] / 2, at[1], at[2]], rot: [0, 0, (rand() - 0.5) * jiggle], wob: height * 0.004
      });
    }
    x += wide[n];
  });
}
const dedupe = (c, least) => c.filter((p, k) => {
  const q = c[(k + c.length - 1) % c.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > least;
});

// ------------------------------------------------------------------------------------------------ on the bench

export function lampOf(s, at, colour) {
  const tin = { stuff: 'enamel', colour, lux: 110, wob: 0.0006 }, bar = { stuff: 'brass', colour: '#b98e42', lux: 60, wob: 0 };
  s.within({ at }, () => {
    s.add(turn([
      [0, 0.001], [0.082, 0.001, 0.004], [0.084, 0.012, 0.006], [0.060, 0.030, 0.012], [0.020, 0.036, 0.004],
      [0.017, 0.055, 0.004], [0, 0.057]
    ], { sides: 40 }), { ...tin, ink: INKED });
    const a = [0, 0, 0.05], b = [0.055, 0.055, 0.335], c = [-0.20, -0.125, 0.585];
    for (const off of [-0.008, 0.008]) {
      s.add(tube([[a[0], a[1] + off, a[2]], [b[0], b[1] + off, b[2]]], 0.0052, { sides: 10 }), bar);
      s.add(tube([[b[0], b[1] + off, b[2]], [c[0], c[1] + off, c[2]]], 0.0052, { sides: 10 }), bar);
    }
    for (const p of [a, b, c]) {
      s.add(ball(0.0165, 18), { ...tin, at: p }); s.add(rod(0.011, 0.040, 0.003, 16), { ...bar, at: p, rot: [90, 0, 0] });
    }
    s.add(coil(0.0058, 0.0013, 0.12, 13, { sides: 6, per: 12 }), {
      stuff: 'steel', colour: '#ffffff', at: [0.030, 0.030, 0.20], rot: [-10, 10.9, 0], lux: 30, wob: 0
    });
    s.within({ at: [c[0] - 0.02, c[1] - 0.012, c[2] - 0.012], rot: [-22, 30, 0] }, () => {
      s.add(turn([
        [0.108, -0.095], [0.112, -0.093, 0.002], [0.106, -0.060, 0.03], [0.052, 0.012, 0.03], [0.036, 0.022, 0.006],
        [0.034, 0.056, 0.008], [0, 0.060]
      ], { sides: 44, steps: 5 }), { ...tin, ink: INKED });
      s.add(turn([
        [0, 0.006], [0.046, 0.004, 0.02], [0.101, -0.062, 0.03], [0.108, -0.095]
      ], { sides: 44, steps: 5, inside: true }), { stuff: 'enamel', colour: '#6f5d45', lux: 110, wob: 0 });
      s.add(ball(0.030, 20), { stuff: 'glow', colour: '#ffd9a6', glow: 6.5, at: [0, 0, -0.044], light: false });
    });
    s.add(tube([
      [0.07, 0.02, 0.012], [0.12, 0.04, 0.006], [0.13, 0.09, 0.006], [0.10, 0.17, 0.0]
    ], 0.0042, { sides: 8 }), { stuff: 'canvas', colour: C.ink, lux: 30 });
  });
}

export function spools(s, at, turned) {
  const wire = [C.tomato, '#221d20', C.yolk, C.linen, '#2f7390', '#6d8f3c'];
  s.within({ at, rot: [0, 0, turned] }, () => {
    const cheek = round([[-0.050, 0, 0.012], [0.050, 0, 0.012], [0.030, 0.092, 0.03], [-0.030, 0.092, 0.03]], 0.02);
    for (const x of [-0.198, 0.198]) s.add(slab(cheek, 0.016, 0.004), { colour: C.petrol, at: [x, 0, 0], rot: [90, 0, 90], lux: 100, wear: 0.8 });
    s.add(rod(0.0055, 0.43, 0.002, 12), { stuff: 'steel', colour: '#ffffff', at: [0, 0, 0.066], rot: [0, 90, 0], lux: 40 });
    wire.forEach((colour, k) => {
      const x = -0.158 + k * 0.063, full = [0.036, 0.030, 0.039, 0.026, 0.034, 0.040][k];
      for (const d of [-0.024, 0.024]) s.add(rod(0.047, 0.0055, 0.0016, 32), {
        stuff: 'ply', colour: C.birch, at: [x + d, 0, 0.066], rot: [0, 90, 0], lux: 100, wob: 0.0004
      });
      s.add(turn([[0, -0.021], ...Array.from({ length: 13 }, (_, i) => [full + (i % 2 ? 0.0022 : 0), -0.020 + (i * 0.040) / 12]), [0, 0.021]], { sides: 30, crease: 80 }), {
        stuff: 'rubber', colour, at: [x, 0, 0.066], rot: [0, 90, 0], lux: 70, wob: 0
      });
    });
    s.add(tube([
      [0.031, -0.038, 0.060], [0.034, -0.052, 0.028], [0.028, -0.072, 0.004], [-0.006, -0.10, 0.004], [-0.04, -0.088, 0.004]
    ], 0.0021, { sides: 7, step: 0.006 }), { stuff: 'rubber', colour: C.linen, lux: 60, wob: 0 });
  });
}

export function mug(s, at, turned) {
  s.within({ at, rot: [0, 0, turned] }, () => {
    s.add(turn([[0, 0.001], [0.040, 0.001, 0.006], [0.043, 0.010, 0.004], [0.044, 0.094], [0.046, 0.098, 0.002], [0.043, 0.100, 0.0015], [0.040, 0.094], [0.039, 0.012, 0.006], [0, 0.010]], { sides: 40 }), {
      stuff: 'enamel', colour: C.linen, lux: 170, ink: INKED, wob: 0.0004
    });
    s.add(turn([
      [0.0438, 0.0935], [0.0470, 0.0975, 0.002], [0.0445, 0.1010, 0.002], [0.0400, 0.0965]
    ], { sides: 40 }), { stuff: 'enamel', colour: C.petrol, lux: 100, wob: 0 });
    s.add(tube([[0.042, 0, 0.080], [0.066, 0, 0.078], [0.074, 0, 0.055], [0.064, 0, 0.032], [0.043, 0, 0.028]], 0.0062, { sides: 12, step: 0.006 }), {
      stuff: 'enamel', colour: C.linen, lux: 110, ink: INKED, wob: 0
    });
    pencil(s, [0.010, 0.006, 0.012], [9, 6, 0], C.yolk);
    pencil(s, [-0.012, 0.010, 0.012], [-12, -9, 0], C.tomato);
    pencil(s, [-0.004, -0.014, 0.012], [14, -4, 0], C.petrol, 0.145);
    s.within({ at: [0.016, -0.006, 0.012], rot: [2, 17, 40] }, () => {
      s.add(rod(0.0045, 0.12, 0.002, 12), { stuff: 'wood', colour: C.beech, at: [0, 0, 0.06], grain: 'z', lux: 60 });
      s.add(rod(0.0062, 0.018, 0.001, 12), { stuff: 'steel', colour: '#ffffff', at: [0, 0, 0.127], lux: 60 });
      s.add(turn([[0, 0], [0.0060, 0, 0.001], [0.0075, 0.012, 0.01], [0.0045, 0.026, 0.004], [0, 0.030]], { sides: 14 }), {
        stuff: 'canvas', colour: '#6e4b2e', at: [0, 0, 0.135], lux: 60
      });
    });
  });
}

function pencil(s, at, rot, colour, long = 0.165) {
  s.within({ at, rot }, () => {
    const hex = circle(0.0042, 6);
    s.add(slab(hex, long, 0.0006, { seg: 1 }), { stuff: 'enamel', colour, at: [0, 0, long / 2], lux: 60, grain: 'z', wob: 0 });
    s.add(turn([[0.0043, 0], [0.0014, 0.0125], [0, 0.0135]], { sides: 12 }), { stuff: 'wood', colour: C.birch, at: [0, 0, long], lux: 60, wob: 0 });
    s.add(turn([[0.0015, 0.0122], [0, 0.0170]], { sides: 8 }), { stuff: 'iron', colour: '#2a2a2e', at: [0, 0, long], lux: 40, wob: 0 });
  });
}

export function vise(s, at, colour) {
  const cast = { stuff: 'enamel', colour, lux: 120, wob: 0.0008, wear: 0.9 }, steel = { stuff: 'steel', colour: '#ffffff', lux: 90, wob: 0 };
  s.within({ at, rot: [0, 0, 90] }, () => {
    s.add(slab(round([
      [-0.065, -0.062], [0.065, -0.062], [0.080, 0], [0.065, 0.062], [-0.065, 0.062], [-0.080, 0]
    ], 0.022), 0.016, 0.005), { ...cast, at: [0, 0, 0.008], ink: INKED });
    s.add(turn([[0, 0.012], [0.052, 0.012, 0.004], [0.046, 0.030, 0.012], [0.038, 0.048, 0.006], [0, 0.050]], { sides: 32 }), cast);
    for (const a of [35, 145, 215, 325]) s.add(rod(0.007, 0.008, 0.002, 6), { ...steel, at: [
      0.063 * Math.cos(a / 57.3), 0.050 * Math.sin(a / 57.3), 0.019
    ] });
    // fixed jaw with its anvil, moving jaw, the slide between them
    s.add(slab(
      round([
        [-0.060, 0, 0.010], [0.020, 0, 0.010], [0.020, 0.105, 0.012], [-0.012, 0.105, 0.012], [-0.016, 0.072, 0.02],
        [-0.078, 0.070, 0.012], [-0.078, 0.048, 0.012]
      ], 0.01),
      0.082, 0.010, { seg: 3 }
    ), { ...cast, at: [0, 0, 0.046], rot: [90, 0, 0], ink: INKED });
    s.add(slab(
      round([[0.046, 0.012, 0.010], [0.090, 0.012, 0.012], [0.084, 0.080, 0.03], [0.072, 0.105, 0.012], [0.046, 0.105, 0.010]], 0.01),
      0.082, 0.010, { seg: 3 }
    ), { ...cast, at: [0, 0, 0.046], rot: [90, 0, 0], ink: INKED });
    s.add(box(0.13, 0.036, 0.034, 0.006), { ...cast, at: [0.030, 0, 0.074] });
    for (const x of [0.0235, 0.0425]) s.add(box(0.007, 0.080, 0.024, 0.0014, { seg: 1 }), { ...steel, at: [x, 0, 0.139] });
    s.add(rod(0.0095, 0.05, 0.002, 20), { ...steel, at: [0.106, 0, 0.074], rot: [0, 90, 0] });
    s.add(rod(0.0135, 0.020, 0.004, 20), { ...steel, at: [0.128, 0, 0.074], rot: [0, 90, 0] });
    s.add(rod(0.0046, 0.128, 0.002, 14), { ...steel, at: [0.128, 0.012, 0.070], rot: [62, 0, 0] });
    for (const k of [-1, 1]) s.add(ball(0.0088, 16), { ...steel, at: [0.128, 0.012 - k * 0.0565, 0.070 + k * 0.030] });
  });
}

export function solderer(s, at) {
  s.within({ at, rot: [0, 0, 78] }, () => {
    s.add(box(0.100, 0.125, 0.082, 0.014, { seg: 3 }), { stuff: 'enamel', colour: C.linen, at: [0, 0, 0.047], lux: 130, ink: INKED, wob: 0.0006 });
    s.add(box(0.084, 0.006, 0.066, 0.006), { stuff: 'enamel', colour: C.petrol, at: [0, -0.0625, 0.047], lux: 130 });
    s.add(turn([[0, 0.016], [0.013, 0.015, 0.003], [0.017, 0, 0.002]], { sides: 24 }), {
      stuff: 'resin', colour: C.tomato, at: [0.016, -0.065, 0.046], rot: [90, 0, 0], lux: 120, wob: 0
    });
    s.add(box(0.0024, 0.0024, 0.013, 0.0008, { seg: 1 }), { stuff: 'enamel', colour: C.linen, at: [0.016, -0.0815, 0.054], lux: 60, wob: 0 });
    s.add(ball(0.0045, 12), { stuff: 'glow', colour: '#ff6a3a', glow: 5, at: [-0.024, -0.0665, 0.064], light: false });
    for (const [x, y] of [
      [-0.036, -0.048], [0.036, -0.048], [-0.036, 0.048], [0.036, 0.048]
    ]) s.add(rod(0.009, 0.010, 0.002, 14), { stuff: 'rubber', colour: '#1d1b1b', at: [x, y, 0.004], lux: 30 });
    // the stand: a coil on a plate, the iron asleep in it
    s.within({ at: [0.005, -0.150, 0] }, () => {
      s.add(slab(rect(0.075, 0.105, 0.012), 0.010, 0.003), { stuff: 'iron', colour: C.iron, at: [0, 0, 0.005], lux: 90 });
      s.within({ at: [0, 0.004, 0.056], rot: [-52, 0, 0] }, () => {
        s.add(coil(0.0165, 0.0018, 0.075, 7, { sides: 7, per: 22 }), { stuff: 'steel', colour: '#ffffff', lux: 40, wob: 0 });
        s.add(turn([[0, -0.052], [0.0022, -0.046], [0.0045, -0.020], [0.0045, 0.030, 0.001], [0.0105, 0.034, 0.002], [0.0118, 0.046, 0.003], [0.0105, 0.062, 0.006], [0.0125, 0.090, 0.012], [0.0105, 0.135, 0.005], [0, 0.140]], { sides: 20 }), {
          stuff: 'resin', colour: C.tomato, lux: 100, wob: 0, ink: 0.002
        });
        s.add(turn([
          [0, -0.054], [0.0026, -0.047], [0.0050, -0.020], [0.0050, 0.031]
        ], { sides: 16 }), { stuff: 'steel', colour: '#ffffff', lux: 60, wob: 0 });
      });
      s.add(tube([[0, 0.006, 0.030], [0, 0.030, 0.012]], 0.0035, { sides: 8 }), { stuff: 'steel', colour: '#ffffff', lux: 30 });
    });
    s.add(tube([
      [0.005, -0.255, 0.140], [0.012, -0.282, 0.110], [0.060, -0.262, 0.030], [0.075, -0.170, 0.006], [0.072, -0.110, 0.012],
      [0.038, -0.064, 0.030]
    ], 0.0040, { sides: 8 }), { stuff: 'rubber', colour: '#252021', lux: 40 });
  });
}

// A tin tray with five compartments and what is in them
export function tray(s, at, turned) {
  const w = 0.30, d = 0.20, rim = 0.030, rand = random(44), tin = { stuff: 'enamel', colour: C.linen, lux: 170, wob: 0.0005 };
  s.within({ at, rot: [0, 0, turned] }, () => {
    s.add(slab(rect(w, d, 0.026), 0.004, 0.0015, { seg: 1 }), { ...tin, at: [0, 0, 0.004] });
    s.add(slab(
      rect(w, d, 0.026, { steps: 6 }), rim, 0.0022, { holes: [rect(w - 0.008, d - 0.008, 0.022, { steps: 6 })] }
    ), { ...tin, at: [0, 0, rim / 2 + 0.002], ink: 0.0026 });
    s.add(slab(
      rect(w + 0.007, d + 0.007, 0.029, { steps: 6 }), 0.0050, 0.0022,
      { holes: [rect(w - 0.007, d - 0.007, 0.022, { steps: 6 })] }
    ), { ...tin, colour: C.petrol, at: [0, 0, rim + 0.002] });
    s.add(box(w - 0.006, 0.0036, 0.022, 0.0014, { seg: 1 }), { ...tin, at: [0, 0.010, 0.014] });
    for (const [x, y, l] of [
      [-0.045, 0.054, 0.086], [0.055, 0.054, 0.086], [0.020, -0.044, 0.106]
    ]) s.add(box(0.0036, l, 0.022, 0.0014, { seg: 1 }), { ...tin, at: [x, y, 0.014] });
    const fill = (x0, x1, y0, y1, n, make) => {
      for (let k = 0; k < n; k++) make([x0 + rand() * (x1 - x0), y0 + rand() * (y1 - y0), 0.009 + rand() * 0.006], rand() * 360, rand);
    };
    fill(-0.135, -0.06, 0.028, 0.082, 26, (p, a) => screw(s, p, a, 0.0021, 0.013, 'iron'));
    fill(-0.030, 0.042, 0.028, 0.082, 20, (p, a) => screw(s, p, a, 0.0024, 0.016, 'brass'));
    fill(0.070, 0.135, 0.028, 0.082, 24, (p, a, r) => nut(s, p, a, r));
    fill(0.034, 0.135, -0.082, -0.008, 26, (p, a) => screw(s, p, a, 0.0030, 0.020, 'steel'));
  });
}

const SCREW = new Map();
function screw(s, at, turned, r, long, stuff) {
  const key = `${r}${long}`;
  if (!SCREW.has(key)) SCREW.set(key, turn([
    [0, long], [r * 1.9, long, r * 0.35], [r * 1.9, long - r * 1.8, r * 0.2], [r, long - r * 1.85], [r * 0.86, long * 0.45],
    [r, long * 0.4], [r * 0.86, long * 0.2], [r, long * 0.15], [r * 0.7, 0], [0, 0]
  ], { sides: 12, steps: 1 }));
  s.add(SCREW.get(key), {
    stuff, colour: stuff === 'brass' ? '#c89a43' : stuff === 'iron' ? '#2d2d31' : '#ffffff', at,
    rot: [90 - 7 + (turned % 14), 0, turned], lux: 20, wob: 0
  });
}
const NUT = slab(circle(0.0062, 6), 0.0045, 0.0007, { seg: 1, holes: [circle(0.0032, 12)] });
const nut = (s, at, turned, rand) => s.add(NUT, {
  stuff: 'steel', colour: '#ffffff', at, rot: [(rand() - 0.5) * 50, (rand() - 0.5) * 50, turned], lux: 20, wob: 0
});

// Sheets with a drawing; the page puts the lines on the top one
export function drawing(s, at, turned) {
  s.within({ at, rot: [0, 0, turned] }, () => {
    s.add(slab(rect(0.285, 0.375, 0.008), 0.006, 0.0012, { seg: 1 }), { stuff: 'cork', colour: C.cork, at: [0, 0, 0.003], lux: 130 });
    s.add(slab(rect(0.255, 0.335, 0.002), 0.0012, 0.0002, { seg: 1 }), {
      stuff: 'paper', colour: '#e9e4d6', at: [0.006, -0.004, 0.0068], rot: [0, 0, -3], lux: 130, wob: 0
    });
    s.add(slab(rect(0.250, 0.330, 0.002), 0.0012, 0.0002, { seg: 1 }), {
      stuff: 'paper', colour: '#f3efe4', at: [0, 0.002, 0.0082], lux: 220, wob: 0
    });
    s.mark('drawing', [0, 0.002, 0.0094], { w: 0.25, h: 0.33, turn: turned });
    for (const [x, y, c] of [
      [-0.113, 0.155, C.tomato], [0.113, 0.157, C.yolk], [-0.112, -0.150, C.petrol]
    ]) s.add(turn([[0, 0.012], [0.0052, 0.0115, 0.0015], [0.0040, 0.006, 0.002], [0.0062, 0.0018, 0.001], [0.0062, 0]], { sides: 18 }), {
      stuff: 'resin', colour: c, at: [x, y, 0.0088], lux: 90, wob: 0
    });
    s.within({ at: [0.060, -0.09, 0.0132], rot: [0, 0, 62] }, () => s.within({ at: [0, 0, 0], rot: [0, 90, 0] }, () => pencil(s, [0, 0, -0.08], [0, 0, 0], C.yolk, 0.15)));
  });
}

export function glue(s, at, k = 1) {
  s.within({ at, scale: k }, () => {
    s.add(turn([
      [0, 0.001], [0.026, 0.001, 0.005], [0.027, 0.075, 0.014], [0.011, 0.094, 0.006], [0.011, 0.100]
    ], { sides: 30 }), { stuff: 'resin', colour: '#efe9da', lux: 130, ink: INKED });
    s.add(turn([
      [0.0135, 0.098, 0.001], [0.0135, 0.111, 0.002], [0.0055, 0.114, 0.002], [0.0030, 0.140, 0.001], [0, 0.141]
    ], { sides: 22 }), { stuff: 'resin', colour: C.tomato, lux: 110, wob: 0 });
    s.add(turn([
      [0.0274, 0.022], [0.0276, 0.024], [0.0276, 0.060], [0.0274, 0.062]
    ], { sides: 30 }), { stuff: 'paper', colour: C.yolk, lux: 150, wob: 0 });
  });
}

export function driverRack(s, at, turned) {
  s.within({ at, rot: [0, 0, turned] }, () => {
    s.add(box(0.21, 0.058, 0.040, 0.008), { stuff: 'wood', colour: C.beech, at: [0, 0, 0.020], lux: 130, wear: 0.4 });
    const colours = [C.tomato, C.tomato, C.petrol, C.petrol, C.yolk];
    colours.forEach((colour, k) => {
      const x = -0.082 + k * 0.041, high = 0.040 + 0.004 * k;
      s.add(rod(0.0028, 0.06, 0.0005, 10), { stuff: 'steel', colour: '#ffffff', at: [x, 0, 0.055], lux: 40, wob: 0 });
      s.add(turn([[0, high + 0.012], [0.0055, high + 0.012, 0.002], [0.0060, high + 0.022, 0.004], [0.0105, high + 0.032, 0.006], [0.0108, high + 0.062, 0.006], [0.0075, high + 0.078, 0.005], [0, high + 0.081]], { sides: 18 }), {
        stuff: 'resin', colour, at: [x, 0, 0], lux: 90, ink: 0.0022, wob: 0
      });
    });
  });
}

export function screwdriver(s, at, turned, colour) {
  s.within({ at, rot: [0, 90, turned] }, () => {
    s.add(rod(0.0030, 0.115, 0.0006, 12), { stuff: 'steel', colour: '#ffffff', at: [0, 0, 0.055], lux: 50, wob: 0 });
    s.add(turn([
      [0, 0.006], [0.0062, 0.005, 0.002], [0.0070, -0.008, 0.004], [0.0118, -0.020, 0.006], [0.0120, -0.056, 0.007],
      [0.0082, -0.074, 0.005], [0, -0.077]
    ].reverse(), { sides: 20 }), { stuff: 'resin', colour, lux: 110, ink: 0.0024, wob: 0 });
  });
}

export function calliper(s, at, turned) {
  s.within({ at: [at[0], at[1], at[2] + 0.0035], rot: [0, 0, turned] }, () => {
    const steel = { stuff: 'steel', colour: '#ffffff', lux: 80, wob: 0 };
    s.add(box(0.185, 0.0125, 0.0035, 0.0008, { seg: 1 }), steel);
    s.add(slab(round([[-0.0925, 0.006], [-0.078, 0.006], [-0.081, 0.018], [-0.0925, 0.022]], 0.001), 0.0035, 0.0006, { seg: 1 }), steel);
    s.add(slab(round([[-0.0925, -0.006], [-0.0925, -0.045], [-0.086, -0.042], [-0.076, -0.006]], 0.001), 0.0035, 0.0006, { seg: 1 }), steel);
    s.add(slab(round([
      [-0.050, -0.006], [-0.056, -0.042], [-0.0625, -0.045], [-0.0625, 0.022], [-0.055, 0.018], [-0.040, 0.012],
      [0.008, 0.012], [0.008, -0.013], [-0.030, -0.013]
    ], 0.002), 0.0075, 0.0012), { ...steel, at: [0, 0, 0.001] });
    s.add(box(0.046, 0.017, 0.006, 0.0025), { stuff: 'resin', colour: '#262427', at: [-0.014, 0, 0.0060], lux: 80 });
    s.add(box(0.026, 0.0095, 0.001, 0.0004, { seg: 1 }), { stuff: 'paper', colour: '#a9b8a2', at: [-0.018, 0.0012, 0.0093], lux: 60, wob: 0 });
  });
}

export function tapeRoll(s, at) {
  s.add(turn([[0.024, 0.001], [0.038, 0.001, 0.0015], [0.038, 0.023, 0.0015], [0.024, 0.023, 0.001], [0.024, 0.001]], { sides: 40 }), {
    stuff: 'resin', colour: '#3d6f86', at, lux: 110, ink: 0.0024, wob: 0.0004
  });
  s.add(turn([
    [0.0215, 0.0015], [0.0242, 0.0015], [0.0242, 0.0225], [0.0215, 0.0225], [0.0215, 0.0015]
  ], { sides: 40 }), { stuff: 'cork', colour: '#b48a5c', at, lux: 80, wob: 0 });
}

// ------------------------------------------------------------------------------------------------ larger things

// A crate of slats on corner posts, with rope handles
export function crate(s, at, turned, { w = 0.46, d = 0.34, h = 0.22, colour = C.birch, band = C.tomato } = {}) {
  const wood = { stuff: 'wood', colour, lux: 80, wear: 0.4, wob: 0.0016 }, rand = random(Math.round(w * 991 + at[0] * 77));
  s.within({ at, rot: [0, 0, turned] }, () => {
    s.add(box(w - 0.02, d - 0.02, 0.012, 0.003), { ...wood, at: [0, 0, 0.010] });
    for (const x of [-1, 1]) for (const y of [-1, 1]) s.add(box(0.028, 0.028, h - 0.006, 0.005), {
      ...wood, at: [x * (w / 2 - 0.024), y * (d / 2 - 0.024), h / 2], grain: 'z'
    });
    const n = 3, slat = (h - 0.012 * (n - 1)) / n;
    for (let k = 0; k < n; k++) {
      const z = slat / 2 + k * (slat + 0.012), lean = () => (rand() - 0.5) * 0.9, own = { ...wood, ...(k === 1 && band ? { stuff: 'paint', colour: band, wear: 0.9 } : { colour: tone(colour, 0.92 + rand() * 0.14) }) };
      for (const y of [-1, 1]) s.add(box(w, 0.012, slat, 0.004), { ...own, at: [0, y * (d / 2 - 0.004), z], rot: [0, lean(), 0] });
      for (const x of [-1, 1]) if (k !== 2) s.add(box(d - 0.02, 0.012, slat, 0.004), { ...own, at: [x * (w / 2 - 0.006), 0, z], rot: [0, 0, 90] });
      for (const y of [-1, 1]) for (const x of [-1, 1]) for (const e of [-1, 1]) s.add(NAIL, {
        stuff: 'iron', colour: '#54504e', at: [x * (w / 2 - 0.024) + e * 0.006, y * (d / 2 + 0.0022), z + e * slat * 0.22],
        rot: [y > 0 ? -90 : 90, 0, 0], lux: 12, wob: 0
      });
    }
    for (const x of [-1, 1]) {
      s.add(box(d - 0.02, 0.012, slat, 0.004), { ...wood, at: [x * (w / 2 - 0.006), 0, slat / 2 + 2 * (slat + 0.012)], rot: [0, 0, 90] });
      s.add(tube([
        [x * (w / 2 + 0.002), -0.058, h - slat * 0.45], [x * (w / 2 + 0.016), -0.046, h - slat * 0.8],
        [x * (w / 2 + 0.024), 0, h - slat * 1.05], [x * (w / 2 + 0.016), 0.046, h - slat * 0.8],
        [x * (w / 2 + 0.002), 0.058, h - slat * 0.45]
      ], 0.0062, { sides: 10 }), { stuff: 'canvas', colour: '#c9b48a', lux: 60, wob: 0 });
    }
  });
}
const NAIL = turn([[0, 0.0016], [0.0028, 0.0012, 0.0008], [0.0030, 0]], { sides: 9, steps: 1 });

export function toolbox(s, at, turned, colour) {
  s.within({ at, rot: [0, 0, turned] }, () => {
    const tin = { stuff: 'enamel', colour, lux: 90, wear: 0.9 };
    s.add(box(0.40, 0.21, 0.13, 0.018, { seg: 3 }), { ...tin, at: [0, 0, 0.067] });
    s.add(box(0.408, 0.218, 0.052, 0.020, { seg: 3 }), { ...tin, at: [0, 0, 0.158] });
    s.add(box(0.404, 0.214, 0.006, 0.002, { seg: 1 }), { stuff: 'iron', colour: '#1c1a1c', at: [0, 0, 0.1325], lux: 40 });
    for (const x of [-0.12, 0.12]) {
      s.add(box(0.034, 0.010, 0.050, 0.004), { stuff: 'steel', colour: '#ffffff', at: [x, -0.110, 0.134], lux: 70 });
      s.add(rod(0.008, 0.02, 0.002, 14), { stuff: 'steel', colour: '#ffffff', at: [x, -0.112, 0.152], rot: [0, 90, 0], lux: 50 });
    }
    s.add(tube([
      [-0.075, 0, 0.180], [-0.070, 0, 0.208], [0.070, 0, 0.208], [0.075, 0, 0.180]
    ], 0.0085, { sides: 12, tension: 0.1 }), { stuff: 'rubber', colour: '#231f20', lux: 60 });
  });
}

export function sheets(s, at) {
  s.within({ at }, () => {
    [
      ['steel', '#ffffff', 0.34, 2], ['iron', '#3b3d41', 0.36, -5], ['resin', '#e8e5da', 0.30, 7]
    ].forEach(([stuff, colour, w, a], k) => s.add(slab(rect(w, w * 0.62, 0.006), 0.006, 0.0012, { seg: 1 }), {
      stuff, colour, at: [k * 0.01, 0, 0.004 + k * 0.0068], rot: [0, 0, a], lux: 70, wob: 0.0004
    }));
  });
}

export function paintCan(s, at, turned, colour, { open = true, k = 1 } = {}) {
  s.within({ at, rot: [0, 0, turned], scale: k }, () => {
    s.add(turn([[0, 0.001], [0.070, 0.001, 0.003], [0.070, 0.148, 0.002], [0.0735, 0.152, 0.002], [0.0735, 0.159, 0.002], [0.066, 0.160, 0.001], [0.064, 0.150], [0.064, 0.135]], { sides: 40 }), {
      stuff: 'steel', colour: '#ffffff', lux: 100, ink: INKED, wob: 0.0005
    });
    s.add(turn([
      [0.0708, 0.022], [0.0712, 0.024], [0.0712, 0.118], [0.0708, 0.120]
    ], { sides: 40 }), { stuff: 'paper', colour: C.linen, lux: 100, wob: 0 });
    s.add(turn([[0.0714, 0.045], [0.0718, 0.046], [0.0718, 0.094], [0.0714, 0.095]], { sides: 40 }), { stuff: 'paper', colour, lux: 100, wob: 0 });
    s.add(open ? turn([[0, 0.132], [0.064, 0.133]], { sides: 32 }) : turn([[0, 0.156], [0.050, 0.156, 0.002], [0.053, 0.152, 0.002], [0.066, 0.158]], { sides: 32 }), {
      stuff: open ? 'resin' : 'steel', colour: open ? colour : '#ffffff', lux: 80, wob: 0
    });
    if (open) for (const [a, l, w] of [
      [-1.9, 0.055, 0.007], [-1.72, 0.095, 0.009], [-1.5, 0.040, 0.006], [0.4, 0.07, 0.008]
    ]) s.add(tube([
      [Math.cos(a) * 0.068, Math.sin(a) * 0.068, 0.158], [Math.cos(a) * 0.0755, Math.sin(a) * 0.0755, 0.153],
      [Math.cos(a) * 0.0728, Math.sin(a) * 0.0728, 0.12], [Math.cos(a) * 0.0725, Math.sin(a) * 0.0725, 0.158 - l]
    ], w * 0.55, { sides: 9, step: 0.01 }), { stuff: 'resin', colour, lux: 60, wob: 0 });
    s.add(tube(Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * Math.PI; return [Math.cos(a) * 0.076, 0.030 - Math.sin(a) * 0.108, 0.142 - Math.sin(a) * 0.06];
    }), 0.0018, { sides: 7 }), { stuff: 'steel', colour: '#ffffff', lux: 30, wob: 0 });
  });
}

// Two steps for somebody half a metre tall
export function steps(s, at, turned, colour, high = 0.46) {
  s.within({ at, rot: [0, 0, turned] }, () => {
    const cheek = round([
      [-0.17, 0, 0.02], [-0.10, 0, 0.02], [-0.02, 0.09, 0.03], [0.07, 0.09, 0.03], [0.13, 0, 0.02], [0.20, 0, 0.02],
      [0.17, high - 0.03, 0.02], [-0.02, high - 0.03, 0.02], [-0.03, high * 0.52, 0.02], [-0.16, high * 0.50, 0.02]
    ], 0.02, { cut: 0.15 });
    for (const x of [-0.155, 0.155]) s.add(slab(cheek, 0.030, 0.008), {
      colour, at: [x, 0, 0], rot: [90, 0, 90], lux: 80, wear: 0.9, ink: 0.0034, grain: 'y'
    });
    s.add(slab(rect(0.37, 0.235, 0.03, { cut: 0.2 }), 0.030, 0.008), {
      stuff: 'ply', colour: C.birch, at: [0, 0.075, high - 0.015], lux: 120, wear: 0.7
    });
    s.add(slab(rect(0.33, 0.155, 0.025, { cut: 0.2 }), 0.026, 0.007), {
      stuff: 'ply', colour: C.birch, at: [0, -0.085, high * 0.5], lux: 90, wear: 0.7
    });
    s.mark('stool', [0, 0.075, high]);
  });
}

export function jar(s, at, k, lid, make) {                   // clear jars: the glass is drawn by the page
  s.within({ at }, () => {
    s.mark('jar', [0, 0, 0], { r: 0.042 * k, h: 0.098 * k });
    s.add(turn([[0, 0.030], [0.040, 0.030, 0.004], [0.042, 0.012, 0.003], [0.042, 0]], { sides: 32 }), {
      stuff: 'enamel', colour: lid, at: [0, 0, 0.096 * k], scale: k, lux: 90, ink: 0.0026, wob: 0
    });
    s.add(turn([[0, 0.002], [0.036, 0.002, 0.003], [0.037, 0.006], [0.036, 0.0060], [0, 0.0065]], { sides: 24 }), {
      stuff: 'resin', colour: '#b9c9c4', scale: k, lux: 40, wob: 0
    });
    make?.(0.034 * k, 0.07 * k);
  });
}
export { nut, screw };
