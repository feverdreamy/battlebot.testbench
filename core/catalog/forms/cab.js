// What a pilot sits on and holds: seat, lever, pedal, gauges. X points forward (where the pilot looks), Y to its left, Z up; the origin is where the
// part is screwed on. Whatever the pilot moves has a tint that moves with 'stick': the page turns it round pivot(s), and nothing else (client/show/cab.js).
import { TINT, circle, boxHull, cylHull } from '../kit.js';
import { ZINC, rounded, round } from './yard-tools.js';

const PRESSED = { look: 'steel-scale', colour: '#2a2d31' }, VINYL = { look: 'rubber', colour: '#1d1f22' };
const stick = (tint) => ({ ...tint, moves: 'stick' });
const feet = (x, y) => [[x, y], [x, -y], [-x, y], [-x, -y]];

// s: { w, d: the cushion, h: from the floor to the top of the cushion, back: how high the back stands over it }
export const cabseat = {
  yard: true,
  tint: (s) => ({ main: { ...VINYL, colour: s.colour ?? VINYL.colour }, shell: PRESSED, base: { look: 'steel-scale', colour: '#4a4e53' }, bellows: TINT.rubber, belt: { look: 'rubber', colour: '#b3261e' }, bright: ZINC }),
  build(k, s, t) {
    const [w, d, h] = [s.w / 2, s.d / 2, s.h], over = h - 46;
    // two rails, a bellows that hides the spring, a pan
    const rails = [1, -1].map((e) => k.block([-d + 20, e * (w - 60) - 17, 0], [d - 20, e * (w - 60) + 17, 16], 3, 'x'));
    const bolts = feet(d - 45, w - 60).map(([u, v]) => k.rod(7, 15, 21, { axis: 'z', u, v, n: 6 }));
    const folds = [0, 1, 2].map((i) => { const a = 14 + ((over - 24) * i) / 3, b = 14 + ((over - 24) * (i + 1)) / 3, m = (a + b) / 2, r = (g) => round(-d + 40 + g, -w + 45 + g, d - 60 - g, w - 45 - g, 24, 3); return k.add(k.prism([r(9)], a, b, { axis: 'z' }), k.prism([r(0)], m - (b - a) * 0.26, m + (b - a) * 0.26, { axis: 'z' })); });
    const pan = k.prism([round(-d - 6, -w - 4, d + 4, w + 4, 46, 4)], over - 12, over + 6, { axis: 'z' });
    // the cushion: the middle lies lower than its two sides, with three seams across
    const soft = (x0, y0, x1, y1, z0, z1, r = 30) => k.add(k.prism([round(x0, y0, x1, y1, r, 4)], z0, z1 - 12, { axis: 'z' }), k.prism([round(x0 + 5, y0 + 5, x1 - 5, y1 - 5, r - 5, 4)], z0, z1 - 4, { axis: 'z' }), k.prism([round(x0 + 14, y0 + 14, x1 - 14, y1 - 14, r - 12, 4)], z0, z1, { axis: 'z' }));
    const middle = [0, 1, 2].map((i) => soft(-d + 26 + i * ((2 * d - 40) / 3), -w + 66, -d + 22 + (i + 1) * ((2 * d - 40) / 3), w - 66, over + 4, h, 16));
    const sides = [1, -1].map((e) => soft(-d + 6, e > 0 ? w - 70 : -w, d, e > 0 ? w : -w + 70, over + 4, h + 16, 28));
    // the back leans 8 degrees: a pressed shell, pads in front of it
    const lean = (solid) => k.move(k.turn(solid, 0, -8, 0), -d + 10, 0, over);
    const shape = (g) => rounded([[-w + 6 + g, 0], [w - 6 - g, 0], [w - 2 - g, s.back * 0.55], [w * 0.62 - g, s.back + 46 - g], [-w * 0.62 + g, s.back + 46 - g], [-w + 2 + g, s.back * 0.55]], [10, 10, 60, 46, 46, 60], 4);
    const shell = lean(k.prism([shape(0)], -34, -12, { axis: 'x' })), pads = [0, 1, 2].map((i) => { const a = 34 + (i * s.back) / 3, b = a + s.back / 3 - 5; return lean(k.both(k.prism([shape(12)], -14, 22, { axis: 'x' }), k.block([-20, -w + 60, a], [24, w - 60, b], 12, 'y'))); });
    const wings = [1, -1].map((e) => lean(k.both(k.prism([shape(6)], -14, 38, { axis: 'x' }), k.block([-20, e > 0 ? w - 58 : -w, 20], [44, e > 0 ? w : -w + 58, s.back * 0.86], 14, 'z'))));
    // a reel for the belt on each side, a strap that comes out of it
    const reels = [1, -1].map((e) => k.add(k.rod(26, e > 0 ? w + 5 : -w - 33, e > 0 ? w + 33 : -w - 5, { axis: 'y', u: -d + 70, v: over + 6, n: 18 }), k.block([-d + 48, e > 0 ? w - 6 : -w - 20, over - 14], [-d + 92, e > 0 ? w + 20 : -w + 6, over - 2])));
    const straps = [1, -1].map((e) => k.block([-d + 52, e > 0 ? w + 10 : -w - 28, over + 26], [-d + 58, e > 0 ? w + 28 : -w - 10, over + 62]));
    return [{ solid: [...middle, ...sides, ...pads, ...wings], tint: t.main }, { solid: [pan, shell], tint: t.shell }, { solid: rails, tint: t.base }, { solid: folds, tint: t.bellows }, { solid: straps, tint: t.belt }, { solid: [...bolts, ...reels], tint: t.bright }];
  },
  ports: () => ({}),
  hulls(s) { const [w, d] = [s.w / 2, s.d / 2]; return [boxHull([-d, -w, 0], [d, w, s.h]), boxHull([-d - 30, -w, s.h], [-d + 60, w, s.h + s.back])]; },
  box: (s) => [[-s.d / 2 - 80, -s.w / 2 - 34, 0], [s.d / 2 + 4, s.w / 2 + 34, s.h + s.back]],
  mounts: () => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, 0], dir: [0, 0, -1] }],
};

// s: { long: from the plate to the grip }
export const cablever = {
  yard: true,
  tint: (s) => ({ main: stick({ look: 'abs', colour: s.colour ?? '#c8402a' }), rod: stick(TINT.bright), trigger: stick(TINT.plastic), boot: TINT.rubber, plate: PRESSED, bolt: ZINC }),
  build(k, s, t) {
    const L = s.long, plate = k.prism([round(-42, -34, 42, 34, 8, 3)], 0, 6, { axis: 'z' }), bolts = feet(33, 25).map(([u, v]) => k.rod(5, 5.9, 10, { axis: 'z', u, v, n: 6 }));
    const boot = k.lathe([[0, 5], [30, 5], [31, 10], [24, 14], [27, 19], [20, 23], [22, 28], [15, 32], [16, 37], [9, 41], [0, 41]], 24, 'z');
    const rod = k.rod(6.2, 10, L - 58, { axis: 'z', n: 12 });
    // the grip: a pistol grip out of slices, thicker where the palm is, a hood on top, the trigger in front
    const grip = k.lathe([[0, L - 64], [12, L - 64], [16, L - 58], [15, L - 46], [16.5, L - 30], [17.5, L - 14], [17, L], [18.5, L + 6], [18.5, L + 18], [13, L + 27], [0, L + 29]], 20, 'z');
    const rings = [0, 1, 2, 3].map((i) => k.tube(17.4, 14, L - 52 + i * 11, L - 47 + i * 11, { axis: 'z', n: 20 })), button = k.rod(5, L + 26, L + 32, { axis: 'z', n: 12 });
    const trigger = k.prism([rounded([[12, L - 8], [24, L - 6], [26, L + 8], [14, L + 10]], 3, 3)], -5, 5, { axis: 'y' });
    return [{ solid: [grip, ...rings], tint: t.main }, { solid: rod, tint: t.rod }, { solid: [trigger, button], tint: t.trigger }, { solid: boot, tint: t.boot }, { solid: plate, tint: t.plate }, { solid: bolts, tint: t.bolt }];
  },
  ports: () => ({}),
  hulls: (s) => [boxHull([-42, -34, 0], [42, 34, 10]), cylHull(18, 10, s.long + 29, { axis: 'z', n: 10 })],
  box: (s) => [[-42, -34, 0], [42, 34, s.long + 32]],
  pivot: () => [0, 0, 14],
  mounts: () => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, 0], dir: [0, 0, -1] }],
};

// s: { w, l: of the treadle }
export const cabpedal = {
  yard: true,
  tint: () => ({ main: stick({ look: 'aluminium', colour: '#8f9498' }), tread: stick(TINT.rubber), base: PRESSED, bolt: ZINC, spring: TINT.bright }),
  build(k, s, t) {
    const [w, l] = [s.w / 2, s.l / 2], up = (solid) => k.move(k.turn(solid, 0, -22, 0), 0, 0, 46);
    const base = k.add(k.prism([round(-l * 0.7, -w - 6, l * 0.7, w + 6, 8, 3)], 0, 5, { axis: 'z' }), ...[1, -1].map((e) => k.prism([rounded([[-20, 4], [20, 4], [9, 54], [-9, 54]], 6, 3)], e > 0 ? w - 2 : -w - 4, e > 0 ? w + 4 : -w + 2, { axis: 'y' })));
    const bolts = feet(l * 0.7 - 11, w - 9).map(([u, v]) => k.rod(4.5, 4.9, 9, { axis: 'z', u, v, n: 6 })), pin = k.rod(6, -w - 7, w + 7, { axis: 'y', u: 0, v: 46, n: 12 });
    const plate = up(k.add(k.prism([round(-l, -w + 4, l, w - 4, 10, 3)], 6, 12, { axis: 'z' }), k.block([-l - 4, -w + 4, 6], [-l + 4, w - 4, 26], 2, 'y'), k.rod(11, -w + 5, w - 5, { axis: 'y', u: 0, v: 2, n: 16 })));
    const ribs = [0, 1, 2, 3, 4].map((i) => up(k.block([-l + 18 + i * ((2 * l - 36) / 5), -w + 12, 11.9], [-l + 30 + i * ((2 * l - 36) / 5), w - 12, 16], 1.5, 'y')));
    const spring = k.tube(8, 5.5, 5, 34, { axis: 'z', u: l * 0.42, v: 0, n: 14 });
    return [{ solid: plate, tint: t.main }, { solid: ribs, tint: t.tread }, { solid: base, tint: t.base }, { solid: [...bolts, pin], tint: t.bolt }, { solid: spring, tint: t.spring }];
  },
  ports: () => ({}),
  hulls: (s) => [boxHull([-s.l / 2, -s.w / 2, 0], [s.l / 2, s.w / 2, 70])],
  box: (s) => [[-s.l / 2 - 14, -s.w / 2 - 7, 0], [s.l / 2, s.w / 2 + 7, 105]],
  pivot: () => [0, 0, 46],
  mounts: () => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, 0], dir: [0, 0, -1] }],
};

// s: { w, h, d }. The face looks at the pilot (-X) and leans back; three round holes and a slot, the page draws what they show 1 mm in front of face(s)
export const cabgauges = {
  yard: true,
  tint: () => ({ main: PRESSED, bezel: TINT.bright, dial: { look: 'abs', colour: '#14161a' }, foot: PRESSED, lead: TINT.blackwire, bolt: ZINC }),
  LEAN: 25,
  build(k, s, t) {
    const [w, h] = [s.w / 2, s.h / 2], tip = (solid) => k.move(k.turn(solid, 0, this.LEAN, 0), 0, 0, h + 22);
    const spots = [-1, 0, 1].map((i) => [-i * s.w * 0.307 + s.w * 0.026, 0]);
    const box = tip(k.cut(k.prism([round(-w, -h, w, h, 14, 4)], -s.d / 2, s.d / 2, { axis: 'x' }), ...spots.map(([y, z]) => k.rod(h * 0.8, -s.d / 2 - 1, -s.d / 2 + 5, { axis: 'x', u: y, v: z, n: 28 }))));
    const rims = spots.map(([y, z]) => tip(k.tube(h * 0.86, h * 0.77, -s.d / 2 - 5, -s.d / 2 + 3, { axis: 'x', u: y, v: z, n: 28 }))), dials = spots.map(([y, z]) => tip(k.rod(h * 0.8, -s.d / 2 + 4.8, -s.d / 2 + 6, { axis: 'x', u: y, v: z, n: 28 })));
    const foot = [1, -1].map((e) => k.prism([rounded([[-26, 0], [26, 0], [14, h + 26], [-14, h + 26]], 5, 3)], e * w * 0.55 - 3, e * w * 0.55 + 3, { axis: 'y' })), sole = [1, -1].map((e) => k.block([-28, e * w * 0.55 - 16, 0], [28, e * w * 0.55 + 16, 5], 3));
    const bolts = [1, -1].flatMap((e) => [18, -18].map((u) => k.rod(4.5, 4.9, 9, { axis: 'z', u, v: e * w * 0.55 + e * 9, n: 6 }))), lead = k.pipe([[s.d / 2 + 6, 0, h + 8], [s.d / 2 + 26, 0, h - 6], [s.d / 2 + 24, 0, 6]], 6, 8);
    return [{ solid: box, tint: t.main }, { solid: rims, tint: t.bezel }, { solid: dials, tint: t.dial }, { solid: [...foot, ...sole], tint: t.foot }, { solid: lead, tint: t.lead }, { solid: bolts, tint: t.bolt }];
  },
  ports: () => ({}),
  hulls: (s) => [boxHull([-s.d / 2 - 14, -s.w / 2, 0], [s.d / 2 + 14, s.w / 2, s.h + 22])],
  box: (s) => [[-s.d / 2 - 34, -s.w / 2, 0], [s.d / 2 + 34, s.w / 2, s.h + 26]],
  face(s) { const a = (this.LEAN * Math.PI) / 180, x = -s.d / 2 - 1; return { at: [x * Math.cos(a), 0, s.h / 2 + 22 - x * Math.sin(a)], lean: this.LEAN, w: s.w, h: s.h }; },
  mounts: () => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, 0], dir: [0, 0, -1] }],
};
