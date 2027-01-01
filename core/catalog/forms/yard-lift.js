// What comes off a forklift: motors, the wheel drive, the big battery, mast, forks, guard, lamp; and what works with oil:
// pump, valves, rams, tank. Frames as in yard-car.js.
import { TINT, spin, slide, circle, spread } from '../kit.js';
import { IRON, PRESSED, RUBBER, BRIGHT, ZINC, paint, shaped, round, rounded, ring, heads, lug, inset, can, union } from './yard-tools.js';

const { PI, cos, sin, max, min, hypot } = Math;
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const teeth = (n, r, h, share = 0.5) => row(n, (i) => { const q = (2 * PI * i) / n; const w = (PI / n) * share; return [[r, q - w * 1.25], [r + h, q - w * 0.8], [r + h, q + w * 0.8], [r, q + w * 1.25]].map(([a, e]) => [a * cos(e), a * sin(e)]); }).flat();

// ---- motors -----------------------------------------------------------------------------------------

// Series wound can: ribbed, a brush cover at the tail, four posts. s: { d, l, out, shaft, teeth }
const canOf = (k, s, a, b) => {
  const R = s.d / 2;
  const body = k.rod(R - 4, a + 34, b - 24, { n: 36 });
  const straps = [a + 34, (a + b) / 2 - 10, b - 44].map((y) => k.rod(R, y, y + 20, { n: 36 }));
  const tail = k.lathe([[0, a], [R - 26, a], [R - 6, a + 16], [R - 4, a + 34], [0, a + 34]], 32);
  const slots = row(6, (i) => k.turn(k.block([R - 22, a - 4, -17], [R + 9, a + 24, 17], 5, 'x'), 0, 60 * i + 30, 0));
  const band = k.tube(R + 1, R - 3, a + 40, a + 70, { n: 36 });
  const nose = k.lathe([[0, b - 24], [R - 2, b - 24], [R - 2, b - 14], [R - 20, b], [0, b]], 36);
  return { body: k.add(body, ...straps), tail: k.cut(tail, slots), band, nose };
};
const posts = (k, s, y) => row(s.posts ?? 2, (i) => [((s.posts ?? 2) > 2 ? 44 : 60) * (i - ((s.posts ?? 2) - 1) / 2), y, s.d / 2 + 26]);

export const tractionmotor = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#3a3f45'), nose: IRON, band: ZINC, shaft: spin(TINT.steel), post: TINT.copper, box: { look: 'abs', colour: '#1a1c1f' }, bolt: ZINC }),
  build(k, s, t) {
    const [a, b] = [-s.l / 2, s.l / 2];
    const c = canOf(k, s, a, b);
    const spline = k.prism(teeth(s.teeth, s.shaft / 2 - 2.4, 2.4), b - 2, b + s.out);
    const box = k.block([-78, a + 72, s.d / 2 - 14], [78, a + 150, s.d / 2 + 6], 8, 'y');
    const p = posts(k, s, a + 110);
    return [{ solid: c.body, tint: t.main }, { solid: [c.tail, c.nose], tint: t.nose }, { solid: c.band, tint: t.band }, { solid: [spline, k.rod(s.shaft / 2 + 6, b - 4, b + 9, { n: 20 })], tint: t.shaft },
      { solid: box, tint: t.box }, { solid: p.flatMap(([x, y, z]) => [k.rod(6.5, s.d / 2, z, { axis: 'z', u: x, v: y, n: 10 }), k.rod(13, s.d / 2 + 4, s.d / 2 + 12, { axis: 'z', u: x, v: y, n: 6 })]), tint: t.post },
      { solid: heads(k, spread(8, s.d / 2 - 16), 9, b - 10), tint: t.bolt }];
  },
  ports: (s) => { const p = posts(null, s, -s.l / 2 + 110); return { leads: { type: 'phase', pads: p.length, at: [0, p[0][1], p[0][2]], dir: [0, 0, 1], padsAt: p } }; },
  axis: (s) => ({ at: [0, s.l / 2 + s.out / 2, 0], d: s.shaft, length: s.out, from: s.l / 2, to: s.l / 2 + s.out }),
  mount: (s) => ({ face: s.l / 2, side: 'front', holes: 8, pcd: s.d - 32, thread: 'M12' }),
  mounts: (s) => [{ id: 'face', type: 'flange', key: `flange-${s.flange}`, at: [0, s.l / 2, 0], dir: [0, 1, 0] }, { id: 'shaft', type: 'shaft', key: `spline-${s.teeth}`, at: [0, s.l / 2 + s.out, 0], dir: [0, 1, 0] }],
});

// One motor, one planetary case, one keyed shaft: drives one wheel by itself. s: { d, lm, dg, lg, shaft, out }
export const wheeldrive = shaped({
  tint: () => ({ main: paint('#3a3f45'), gear: { look: 'steel-scale', colour: '#676c70' }, nose: IRON, band: ZINC, shaft: spin(TINT.steel), post: TINT.copper, box: { look: 'abs', colour: '#1a1c1f' }, bolt: ZINC }),
  build(k, s, t) {
    const [a, m, b] = [-s.lm, 0, s.lg];
    const c = canOf(k, s, a, m + 1);
    const G = s.dg / 2;
    const gear = k.add(k.lathe([[0, 0], [G - 12, 0], [G, 10], [G, 34], [G - 7, 38], [G - 7, b - 40], [G, b - 36], [G, b - 20], [G - 16, b - 10], [74, b - 6], [62, b], [0, b]], 40),
      ...row(12, (i) => k.turn(k.block([G - 12, 20, -5], [G + 1, b - 24, 5]), 0, 30 * i + 15, 0)));
    const feet = k.cut(k.add(k.block([-G * 0.92, 6, -G - s.foot], [G * 0.92, 44, -G * 0.4], 10, 'y'), k.block([-G * 0.92, 6, -G - s.foot], [G * 0.92, b - 24, -G - s.foot + 16], 6, 'z')), ...[1, -1].flatMap((w) => [30 + 32, b - 48].map((y) => k.rod(9, -G - s.foot - 9, -G - s.foot + 30, { axis: 'z', u: w * G * 0.72, v: y, n: 12 }))));
    const shaft = k.cut(k.rod(s.shaft / 2, b - 6, b + s.out, { n: 32 }), k.block([-9, b + 6, s.shaft / 2 - 7], [9, b + s.out + 5, s.shaft]));
    const key = k.block([-9, b + 6, s.shaft / 2 - 7], [9, b + s.out - 3, s.shaft / 2 + 4]);
    const p = posts(null, s, a + 110);
    return [{ solid: c.body, tint: t.main }, { solid: [c.tail, c.nose], tint: t.nose }, { solid: c.band, tint: t.band }, { solid: [gear, feet], tint: t.gear }, { solid: [shaft, key], tint: t.shaft },
      { solid: k.block([-78, a + 72, s.d / 2 - 14], [78, a + 150, s.d / 2 + 6], 8, 'y'), tint: t.box },
      { solid: p.flatMap(([x, y, z]) => [k.rod(6.5, s.d / 2, z, { axis: 'z', u: x, v: y, n: 10 }), k.rod(13, s.d / 2 + 4, s.d / 2 + 12, { axis: 'z', u: x, v: y, n: 6 })]), tint: t.post },
      { solid: [...heads(k, spread(12, G - 9).map((q) => q), 8, b - 20), k.rod(9, G - 12, G + 6, { axis: 'z', u: 0, v: b * 0.5, n: 6 })], tint: t.bolt }];
  },
  ports: (s) => { const p = posts(null, s, -s.lm + 110); return { leads: { type: 'phase', pads: 2, at: [0, p[0][1], p[0][2]], dir: [0, 0, 1], padsAt: p } }; },
  axis: (s) => ({ at: [0, s.lg + s.out / 2, 0], d: s.shaft, length: s.out, from: s.lg, to: s.lg + s.out }),
  mount: (s) => ({ face: s.lg, side: 'front', holes: 12, pcd: s.dg - 18, thread: 'M16' }),
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, s.lg / 2, -s.dg / 2 - s.foot], dir: [0, 0, -1] }, { id: 'shaft', type: 'shaft', key: 'key-60', at: [0, s.lg + s.out, 0], dir: [0, 1, 0] }],
  split: (s) => [[[-999, -999, -999], [999, 2, 999]], [[-999, 2, -999], [999, s.lg - 2, 999]], [[-999, s.lg - 2, -999], [999, 999, 999]]],
});

// ---- traction battery: steel trough, 24 cells, straps. Long side along X ----------------------------------------

export const trough = shaped({
  tint: () => ({ main: paint('#2f5a45'), cell: { look: 'abs', colour: '#2a2d31' }, cap: { look: 'abs', colour: '#c9a51f' }, link: { look: 'steel-ground', colour: '#90959a' }, plug: { look: 'abs', colour: '#8f2a21' } }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const tub = k.cut(k.add(k.block([-x, -y, -z], [x, y, z], 5), ...[1, -1].map((w) => k.block([-x + 40, min(w * y, w * (y + 0.01)) - 0.01, -z + 60], [x - 40, max(w * y, w * (y - 9)), -z + 72]))), k.block([-x + 6, -y + 6, z - 62], [x - 6, y - 6, z + 9]),
      ...[1, -1].flatMap((w) => [k.block([min(w * (x - 20), w * (x + 9)), -62, z - 46], [max(w * (x - 20), w * (x + 9)), 62, z - 14], 14, 'x')]));
    const nx = 8; const ny = 3; const [cx, cy] = [(s.l - 20) / nx, (s.w - 20) / ny];
    const spots = row(nx * ny, (i) => [-x + 10 + cx * ((i % nx) + 0.5), -y + 10 + cy * (Math.floor(i / nx) + 0.5)]);
    const cells = spots.map(([u, v]) => k.block([u - cx / 2 + 2, v - cy / 2 + 2, z - 70], [u + cx / 2 - 2, v + cy / 2 - 2, z - 24], 4));
    const caps = spots.map(([u, v]) => k.rod(13, z - 26, z - 12, { axis: 'z', u, v, n: 10 }));
    const links = spots.slice(0, -1).map(([u, v], i) => { const [p, q] = spots[i + 1]; return Math.abs(q - v) < 1 ? k.block([u + 26, v + 24, z - 25], [p - 26 + 0, v + 40, z - 18]) : k.block([min(u, p) - 6, min(v, q) + 24, z - 25], [min(u, p) + 6, max(v, q) - 20, z - 18]); });
    const plug = k.add(k.block([-x + 14, -46, z - 26], [-x + 78, 46, z], 8), ...[1, -1].map((w) => k.rod(11, z - 14, z + 8, { axis: 'z', u: -x + 46, v: w * 24, n: 12 })));
    return [{ solid: tub, tint: t.main }, { solid: cells, tint: t.cell }, { solid: caps, tint: t.cap }, { solid: links, tint: t.link }, { solid: plug, tint: t.plug }];
  },
  ports: (s) => ({ out: { type: 'battery', pads: 2, at: [-s.l / 2 + 46, 0, s.h / 2 + 8], dir: [0, 0, 1], padsAt: [[-s.l / 2 + 46, 24, s.h / 2 + 8], [-s.l / 2 + 46, -24, s.h / 2 + 8]] } }),
  mounts: (s) => [{ id: 'foot', type: 'strap', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
  hold: (s) => [1, -1].map((w) => ({ kind: 'bar', at: [w * (s.l / 2 - 5), 0, s.h / 2 - 30], along: [0, 1, 0], r: 16 })),
});

// ---- mast: two channels outside, two inside, carriage with its bars. Forks go to +X. Origin at its foot, Z up ----------

const channel = (y, w, d, f, tw, tf) => { const q = w > 0 ? 1 : -1; return [[-d / 2, y], [d / 2, y], [d / 2, y - q * f], [d / 2 - tf, y - q * f], [d / 2 - tf, y - q * tw], [-d / 2 + tf, y - q * tw], [-d / 2 + tf, y - q * f], [-d / 2, y - q * f]]; };
export const mast = shaped({
  tint: () => ({ main: paint('#2b2e33'), inner: { look: 'steel-scale', colour: '#4a4e53' }, carriage: paint('#2b2e33'), roller: TINT.steel, chain: { look: 'steel-scale', colour: '#6b6256' } }),
  build(k, s, t) {
    const y = s.w / 2; const H = s.h;
    const outer = [1, -1].map((w) => k.prism(channel(w * y, w, 120, 52, 11, 16), 0, H, { axis: 'z' }));
    const inner = [1, -1].map((w) => k.prism(channel(w * (y - 58), w, 96, 46, 10, 14), 40, H - 30, { axis: 'z' }));
    const ties = [k.block([-70, -y, 0], [-54, y, 130], 0), k.block([-90, -y + 2, H * 0.55], [-58, y - 2, H * 0.55 + 80]), k.block([-90, -y + 2, H - 120], [-58, y - 2, H - 30]), k.block([-60, -y, 0], [60, y, 14])];
    const top = [k.block([-44, -y + 60, H - 62], [-20, y - 60, H - 30]), k.block([-46, -y + 60, 40], [46, y - 60, 58])];
    const pads = [1, -1].map((w) => lug(k, { at: [-112, 66], to: [-58, 66], r: 34, d: 41, a: min(w * y, w * (y - 26)), b: max(w * y, w * (y - 26)) }));
    // Carriage: two bars across, two cheeks, rollers in the inner channels.
    const z = s.lift;
    const bars = [z + 99, z + 426].map((q, up) => k.cut(k.block([92, -y, q], [120, y, q + 80], 5, 'y'), ...row(7, (i) => k.block([105, -y + 80 + i * ((s.w - 160) / 6) - 7, q + (up ? 62 : -1)], [130, -y + 80 + i * ((s.w - 160) / 6) + 7, q + (up ? 81 : 18)]))));
    const cheeks = [1, -1].map((w) => k.block([-34, min(w * (y - 128), w * (y - 146)), z + 6], [94, max(w * (y - 128), w * (y - 146)), z + 500], 16, 'y'));
    const rolls = [1, -1].flatMap((w) => [z + 70, z + 420].map((q) => k.rod(33, min(w * (y - 134), w * (y - 71)), max(w * (y - 134), w * (y - 71)), { u: 0, v: q, n: 20 })));
    const wheels = [1, -1].map((w) => k.cut(k.rod(38, w * 90 - 13, w * 90 + 13, { u: -32, v: H - 66, n: 22 }), k.tube(42, 34, w * 90 - 7, w * 90 + 7, { u: -32, v: H - 66, n: 22 })));
    const chains = [1, -1].flatMap((w) => [k.block([3, w * 90 - 7, z + 480], [9, w * 90 + 7, H - 64]), k.block([-71, w * 90 - 7, H * 0.55 + 40], [-65, w * 90 + 7, H - 64])]);
    const anchor = k.add(k.block([24, -y + 134, z + 460], [96, y - 134, z + 490], 4, 'z'), ...[1, -1].map((w) => k.block([-6, w * 90 - 16, z + 460], [30, w * 90 + 16, z + 490], 3, 'z')));
    // Behind the bars there has to be room for the hooks of the forks
    const free = [1, -1].flatMap((w) => [[60, 98.9, 95], [98.8, 142, 91.9], [462, 540, 91.9]].map(([a, b, x]) => k.block([66, min(w * 150, w * 290), z + a], [x, max(w * 150, w * 290), z + b])));
    const axle = k.add(...[1, -1].map((w) => k.rod(13, min(w * 46, w * (y - 66)), max(w * 46, w * (y - 66)), { u: -32, v: H - 66, n: 14 })));
    return [{ solid: [...outer, ...ties, ...pads], tint: t.main }, { solid: [...inner, ...top, axle], tint: t.inner }, { solid: [...bars, k.cut(k.add(...cheeks, anchor), ...free)], tint: t.carriage }, { solid: [...rolls, ...wheels], tint: t.roller }, { solid: chains, tint: t.chain }];
  },
  mounts: (s) => [...[1, -1].map((w) => ({ id: w > 0 ? 'foot_l' : 'foot_r', type: 'pin', key: 'pin-40', at: [-112, w * (s.w / 2 - 13), 66], dir: [0, 1, 0] })),
    { id: 'ram', type: 'seat', key: 'mast-ram', at: [-18, 0, 58], dir: [0, 0, 1] }, { id: 'carriage', type: 'hook', key: 'forks-fem2', at: [120, 0, s.lift + 506], dir: [1, 0, 0] }],
  split: (s) => [[[-200, s.w / 2 - 125, -9], [90, 999, 9999]], [[-200, -999, -9], [90, -s.w / 2 + 125, 9999]], [[90, -999, -9], [300, 999, s.lift + 200]], [[90, -999, s.lift + 200], [300, 999, 9999]], [[-200, -s.w / 2 + 125, 0], [-40, s.w / 2 - 125, 140]], [[-200, -s.w / 2 + 125, s.h - 130], [0, s.w / 2 - 125, s.h]]],
  hold: (s) => [1, -1].map((w) => ({ kind: 'bar', at: [0, w * s.w / 2, s.h * 0.6], along: [0, 0, 1], r: 40 })),
});

// ---- forks: two forged L's on one bar. Blades to +X, underside at z = 0, heel at x = 0 ------------------------------------

export const forks = shaped({
  tint: () => ({ main: { look: 'steel-scale', colour: '#24262a' }, edge: TINT.steel, bar: BRIGHT }),
  build(k, s, t) {
    const T = s.t;
    const side = [[0, 26], [26, 0], [s.l - 210, 0], [s.l, 3], [s.l, 11], [s.l - 210, T * 0.72], [T + 34, T], [T, T + 34], [T, s.h], [0, s.h]];
    const L = rounded(side, [22, 26, 0, 3, 3, 40, 26, 26, 6, 6], 3);
    const nose = rounded([[-60, -s.w / 2], [s.l - 130, -s.w / 2], [s.l + 6, -s.w * 0.16], [s.l + 6, s.w * 0.16], [s.l - 130, s.w / 2], [-60, s.w / 2]], [0, 40, 10, 10, 40, 0], 3);
    const one = (v) => k.both(k.prism(L, v - s.w / 2, v + s.w / 2), k.move(k.prism(nose, -9, s.h + 99, { axis: 'z' }), 0, v, 0));
    const hooks = (v) => [k.cut(k.block([-49, v - s.w / 2 + 6, s.h - 64], [1, v + s.w / 2 - 6, s.h], 5, 'y'), k.block([-29, v - s.w, s.h - 90], [0, v + s.w, s.h - 26])), k.cut(k.block([-49, v - s.w / 2 + 10, 40], [1, v + s.w / 2 - 10, 104], 5, 'y'), k.block([-29, v - s.w, 66.5], [0, v + s.w, 190]))];
    const [u, v] = [this.eye(s), s.h - 4];                                                 // middle of the bar they hang on
    const eyes = [1, -1].map((w) => k.cut(k.rod(s.eye, w * s.gauge / 2 - s.w / 2, w * s.gauge / 2 + s.w / 2, { u, v, n: 28 }), k.block([-99, -999, 0], [0, 999, 9999])));
    const bore = k.rod(s.bar / 2, -999, 999, { u, v, n: 28 });
    const end = s.gauge / 2 + s.w / 2;
    const bar = k.cut(k.lathe([[0, -end - s.over], [s.bar / 2 - 3, -end - s.over], [s.bar / 2, -end - s.over + 3], [s.bar / 2, end + s.over - 3], [s.bar / 2 - 3, end + s.over], [0, end + s.over]], 28));
    const rings = [1, -1].map((w) => k.tube(s.bar / 2 + 11, s.bar / 2, w * (end + 5) - 4, w * (end + 5) + 4, { u, v, n: 24 }));
    return [{ solid: k.cut(k.add(...[1, -1].flatMap((w) => [one(w * s.gauge / 2), ...hooks(w * s.gauge / 2)]), ...eyes), bore), tint: t.main }, { solid: [k.move(bar, u, 0, v), ...rings], tint: t.bar }];
  },
  eye: (s) => s.bar / 2 + 4,
  mounts(s) { return [{ id: 'hooks', type: 'hook', key: 'forks-fem2', at: [0, 0, s.h - 26], dir: [-1, 0, 0] }, { id: 'bar', type: 'shaft', key: `key-${s.bar}`, at: [this.eye(s), s.gauge / 2 + s.w / 2 + s.over, s.h - 4], dir: [0, 1, 0] }]; },
  split: (s) => [...[1, -1].flatMap((w) => [[[-60, w > 0 ? 0 : -999, -9], [s.t + 40, w > 0 ? 999 : 0, s.h - 34]], [[s.t + 40, w > 0 ? 0 : -999, -9], [9999, w > 0 ? 999 : 0, 200]]]), [[2, -999, s.h - 34], [90, 999, 9999]]],
});

// ---- overhead guard. Origin at the middle of its four feet, Z up ----------------------------------------------------------

export const guard = shaped({
  tint: () => ({ main: paint('#26292d'), foot: PRESSED, bolt: ZINC }),
  build(k, s, t) {
    const [x, y, h] = [s.l / 2, s.w / 2, s.h];
    const tube = (path, w = 60, d = 40) => {            // square tube along a path in the XZ plane
      const side = (g) => { const up = []; const down = []; path.forEach((p, i) => { const a = path[max(0, i - 1)]; const b = path[min(path.length - 1, i + 1)]; const l = hypot(b[0] - a[0], b[1] - a[1]); const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        const c = i > 0 && i < path.length - 1 ? 1 / max(0.7, ((b[0] - a[0]) * (p[0] - a[0]) + (b[1] - a[1]) * (p[1] - a[1])) / (l * hypot(p[0] - a[0], p[1] - a[1]))) : 1; up.push([p[0] + n[0] * (w / 2 - g) * c, p[1] + n[1] * (w / 2 - g) * c]); down.push([p[0] - n[0] * (w / 2 - g) * c, p[1] - n[1] * (w / 2 - g) * c]); }); return [...up, ...down.reverse()]; };
      return (v) => k.cut(k.prism(side(0), v - d / 2, v + d / 2), k.prism(side(4), v - d / 2 + 4, v + d / 2 - 4));
    };
    const front = [[x, 8], [x - 30, h * 0.5], [x - 150, h - 60], [x - 220, h - 30]];
    const back = [[-x, 8], [-x + 20, h * 0.6], [-x + 60, h - 60], [-x + 120, h - 30]];
    const beam = [[x - 220, h - 30], [0, h - 22], [-x + 120, h - 30]];
    const sides = [1, -1].flatMap((w) => [front, back, beam].map((p) => tube(p)(w * (y - 20))));
    const cross = [[x - 200, h - 28], [-x + 110, h - 32]].map(([u, v]) => k.cut(k.block([u - 30, -y + 20, v - 20], [u + 30, y - 20, v + 20], 5, 'y'), k.block([u - 26, -y + 41, v - 16], [u + 26, y - 41, v + 16])));
    const bars = row(6, (i) => k.block([-x + 120, -y + 120 + i * ((s.w - 240) / 5) - 5, h - 44], [x - 210, -y + 120 + i * ((s.w - 240) / 5) + 5, h - 6]));
    const feet = [x, -x].flatMap((u) => [1, -1].map((w) => [u, w * (y - 20)]));
    const plates = feet.map(([u, v]) => k.block([u - 55, v - 48, 0], [u + 55, v + 48, 12], 10));
    return [{ solid: [...sides, ...cross, ...bars], tint: t.main }, { solid: plates, tint: t.foot }, { solid: feet.flatMap(([u, v]) => heads(k, [[u + 42, v + 34], [u - 42, v - 34]], 12, 12, { axis: 'z' })), tint: t.bolt }];
  },
  mounts: (s) => [1, -1].flatMap((a) => [1, -1].map((w) => ({ id: `foot_${a > 0 ? 'f' : 'b'}${w > 0 ? 'l' : 'r'}`, type: 'bolt', key: 'plate', at: [a * s.l / 2, w * (s.w / 2 - 20), 0], dir: [0, 0, -1] }))),
  split: (s) => [...[1, -1].flatMap((w) => [[[0, w > 0 ? 0 : -999, -9], [999, w > 0 ? 999 : 0, s.h - 80]], [[-999, w > 0 ? 0 : -999, -9], [0, w > 0 ? 999 : 0, s.h - 80]]]), [[-999, -999, s.h - 80], [999, 999, s.h + 9]]],
});

export const beacon = shaped({
  tint: () => ({ main: { look: 'polycarbonate', colour: '#ef8a12' }, foot: { look: 'abs', colour: '#1c1e21' }, glint: spin(BRIGHT) }),
  build(k, s, t) {
    const [r, h] = [s.d / 2, s.h];
    const foot = k.add(k.lathe([[0, 0], [r, 0], [r, 14], [r - 7, 40], [0, 40]], 28, 'z'), ...spread(3, r - 12, 0.4).map(([u, v]) => k.rod(7, 12, 22, { axis: 'z', u, v, n: 6 })));
    const n = 14;
    const dome = k.lathe([[0, 38], [r - 10, 38], [r - 10, h - 42], [r - 16, h - 20], [r - 34, h - 5], [0, h]], 28, 'z');
    const rings = row(n - 6, (i) => k.tube(r - 8, r - 13, 46 + i * 11, 51 + i * 11, { axis: 'z', n: 28 }));
    return [{ solid: [dome, ...rings], tint: t.main }, { solid: foot, tint: t.foot }];
  },
  ports: (s) => ({ in: { type: 'dc', pads: 2, at: [0, -s.d / 2 + 2, 8], dir: [0, -1, 0], padsAt: [[6, -s.d / 2 + 2, 8], [-6, -s.d / 2 + 2, 8]] } }),
  mounts: () => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, 0], dir: [0, 0, -1] }],
});

// ---- oil -------------------------------------------------------------------------------------------------------------------

// Gear pump. Shaft to +Y, suction at +X (wide), pressure at -X
export const gearpump = shaped({
  tint: () => ({ main: { look: 'aluminium', colour: '#a5a9ac' }, cap: IRON, shaft: spin(TINT.steel), fitting: ZINC, bolt: ZINC }),
  build(k, s, t) {
    const [a, b] = [-s.l / 2, s.l / 2];
    const eight = (g) => rounded([[-34 - g, -s.h / 2 + 10 - g], [-20, -s.h / 2 - g], [20, -s.h / 2 - g], [34 + g, -s.h / 2 + 10 - g], [38 + g, 0], [34 + g, s.h / 2 - 10 + g], [20, s.h / 2 + g], [-20, s.h / 2 + g], [-34 - g, s.h / 2 - 10 + g], [-38 - g, 0]], 10, 3);
    const z = -s.h * 0.18;
    const body = k.move(k.prism(eight(0), a + 26, b - 24), 0, 0, z);
    const caps = [k.move(k.prism(eight(2), a, a + 26), 0, 0, z), k.move(k.prism(eight(2), b - 24, b - 12), 0, 0, z), k.cut(k.move(k.prism(rounded([[-s.w / 2, -20], [0, -s.h / 2 - 8], [s.w / 2, -20], [s.w / 2, 20], [0, s.h / 2 + 8], [-s.w / 2, 20]], 18), b - 14, b), 0, 0, z * 0.4), ...[1, -1].map((w) => k.rod(5.5, b - 20, b + 5, { u: w * (s.w / 2 - 13), v: z * 0.4, n: 10 }))), k.rod(20, b - 2, b + 5, { n: 20 })];
    const shaft = k.cut(k.rod(s.shaft / 2, b, b + s.out, { n: 20 }), k.block([-3, b + 6, s.shaft / 2 - 3.5], [3, b + s.out + 1, s.shaft]));
    const key = k.block([-3, b + 6, s.shaft / 2 - 3.5], [3, b + s.out - 5, s.shaft / 2 + 2.5]);
    const mid = (a + b) / 2;
    const fit = [k.block([36, mid - 23, z - 23], [44, mid + 23, z + 23], 6, 'x'), k.rod(15, 40, 58, { axis: 'x', u: mid, v: z, n: 16 }), k.rod(18, 44, 52, { axis: 'x', u: mid, v: z, n: 6 }), k.block([-44, mid - 20, z - 20], [-36, mid + 20, z + 20], 5, 'x'), k.rod(11, -58, -40, { axis: 'x', u: mid, v: z, n: 16 }), k.rod(15, -52, -44, { axis: 'x', u: mid, v: z, n: 6 })];
    return [{ solid: body, tint: t.main }, { solid: caps, tint: t.cap }, { solid: [shaft, key], tint: t.shaft }, { solid: fit, tint: t.fitting }, { solid: heads(k, [[-24, z - s.h * 0.34], [24, z - s.h * 0.34], [-24, z + s.h * 0.34], [24, z + s.h * 0.34]], 8, a, { way: -1 }), tint: t.bolt }];
  },
  ports: (s) => ({ in: { type: 'oil', pads: 1, at: [58, 0, -s.h * 0.18], dir: [1, 0, 0] }, out: { type: 'oil', pads: 1, at: [-58, 0, -s.h * 0.18], dir: [-1, 0, 0] } }),
  axis: (s) => ({ at: [0, s.l / 2 + s.out / 2, 0], d: s.shaft, length: s.out, from: s.l / 2, to: s.l / 2 + s.out }),
  mount: (s) => ({ face: s.l / 2, side: 'front', holes: 2, pcd: s.w - 26, thread: 'M10' }),
  mounts: (s) => [{ id: 'face', type: 'flange', key: 'pump-2x', at: [0, s.l / 2, 0], dir: [0, 1, 0] }, { id: 'shaft', type: 'shaft', key: 'key-20', at: [0, s.l / 2 + s.out, 0], dir: [0, 1, 0] }],
});

// Four spools side by side along X. Hoses leave to -Y, coils stand at +Y, levers on top. P and T at the ends.
const bankAt = (s) => ({ pitch: 56, x: (i) => (i - 1.5) * 56, face: -s.w / 2 + 34 });
export const valvebank = shaped({
  tint: () => ({ main: { look: 'steel-scale', colour: '#73787c' }, end: IRON, coil: { look: 'abs', colour: '#1a1c1f' }, lever: BRIGHT, knob: { look: 'abs', colour: '#17181a' }, fitting: ZINC, plug: { look: 'abs', colour: '#c2a22a' } }),
  build(k, s, t) {
    const g = bankAt(s); const z = -s.h / 2;
    const slices = row(4, (i) => k.add(k.block([g.x(i) - 27, g.face, z], [g.x(i) + 27, 30, z + 108], 4, 'x'), k.block([g.x(i) - 22, g.face + 6, z + 104], [g.x(i) + 22, 4, z + 122], 4, 'x')));
    const ends = [-1, 1].map((w) => k.block([min(w * 111, w * 140), g.face + 2, z - 0.02], [max(w * 111, w * 140), 28, z + 112], 6, 'x'));
    const feet = [-1, 1].map((w) => k.cut(k.block([min(w * 132, w * s.l / 2), g.face + 12, z], [max(w * 132, w * s.l / 2), 20, z + 12], 6), k.rod(6.5, z - 5, z + 20, { axis: 'z', u: w * (s.l / 2 - 13), v: (g.face + 32) / 2, n: 12 })));
    const ports = row(4, (i) => [34, 78].map((h) => [g.x(i), h])).flat();
    const fits = ports.flatMap(([x, h]) => [k.rod(12, -s.w / 2, g.face + 2, { u: x, v: z + h, n: 14 }), k.rod(16, -s.w / 2 + 10, -s.w / 2 + 22, { u: x, v: z + h, n: 6 })]);
    const pt = [[-1, 74], [1, 74]].flatMap(([w, h]) => [k.rod(14, min(w * 138, w * 160), max(w * 138, w * 160), { axis: 'x', u: -10, v: z + h, n: 14 }), k.rod(18, min(w * 142, w * 152), max(w * 142, w * 152), { axis: 'x', u: -10, v: z + h, n: 6 })]);
    const coils = row(4, (i) => [30, 78].map((h) => k.add(k.block([g.x(i) - 19, 29, z + h - 19], [g.x(i) + 19, 76, z + h + 19], 5, 'y'), k.rod(10, 74, 84, { u: g.x(i), v: z + h, n: 12 })))).flat();
    const ties = [[8, 54], [-40, 20], [-40, 96]].flatMap(([y, h]) => [k.rod(5, -144, 144, { axis: 'x', u: y, v: z + h, n: 8 }), ...[1, -1].map((w) => k.rod(9, min(w * 139, w * 147), max(w * 139, w * 147), { axis: 'x', u: y, v: z + h, n: 6 }))]);
    const plugs = row(4, (i) => k.block([g.x(i) - 13, 34, z + 96], [g.x(i) + 13, 58, z + 114], 3));
    const levers = row(4, (i) => k.pipe([[g.x(i), -28, z + 118], [g.x(i), -26, z + 140], [g.x(i), -30 - (i === 1 ? 26 : 0), s.h / 2 - 24]], 5, 8));
    const knobs = row(4, (i) => k.ball(14, [g.x(i), -30 - (i === 1 ? 26 : 0), s.h / 2 - 14], 14));
    const relief = k.add(k.rod(13, 26, 58, { u: -125, v: z + 44, n: 6 }), k.rod(8, 56, 70, { u: -125, v: z + 44, n: 12 }));
    return [{ solid: slices, tint: t.main }, { solid: [...ends, ...feet], tint: t.end }, { solid: coils, tint: t.coil }, { solid: levers, tint: t.lever }, { solid: knobs, tint: t.knob }, { solid: [...fits, ...pt, ...ties, relief], tint: t.fitting }, { solid: plugs, tint: t.plug }];
  },
  ports(s) {
    const g = bankAt(s); const z = -s.h / 2;
    const out = { P: { type: 'oil', pads: 1, at: [-160, -10, z + 74], dir: [-1, 0, 0] }, T: { type: 'oil', pads: 1, at: [160, -10, z + 74], dir: [1, 0, 0] } };
    for (let i = 0; i < 4; i++) {
      out[`A${i + 1}`] = { type: 'oil', pads: 1, at: [g.x(i), -s.w / 2, z + 34], dir: [0, -1, 0] };
      out[`B${i + 1}`] = { type: 'oil', pads: 1, at: [g.x(i), -s.w / 2, z + 78], dir: [0, -1, 0] };
      out[`s${i + 1}`] = { type: 'signal', pads: 3, at: [g.x(i), 58, z + 105], dir: [0, 1, 0] };
    }
    return out;
  },
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
});

// Oil tank with filter, sight glass and filler. Suction low, return through the filter
export const oiltank = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#2c2f33'), filter: { look: 'aluminium', colour: '#b7bbbe' }, cap: { look: 'abs', colour: '#17181a' }, glass: { look: 'polycarbonate', colour: '#c9963a' }, fitting: ZINC }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const top = z - 62;
    const body = can(k, round(-x, -y, x, y, 34, 5), -z + 18, top, s.t, { axis: 'z' });
    const feet = [1, -1].map((w) => k.cut(k.block([w * (x - 70) - 28, -y + 6, -z], [w * (x - 70) + 28, y - 6, -z + 20], 0), k.block([w * (x - 70) - 23, -y - 9, -z - 1], [w * (x - 70) + 23, y + 9, -z + 14])));
    const beads = [-0.4, 0.4].map((f) => k.prism([round(-x - 3, -y - 3, x + 3, y + 3, 36, 5), round(-x + 2, -y + 2, x - 2, y - 2, 32, 5)], f * s.h * 0.5 - 6, f * s.h * 0.5 + 6, { axis: 'z' }));
    const filter = k.add(k.rod(56, top - 60, top + 26, { axis: 'z', u: x - 96, v: -20, n: 26 }), k.rod(62, top - 2, top + 8, { axis: 'z', u: x - 96, v: -20, n: 26 }), k.rod(50, top + 24, z - 4, { axis: 'z', u: x - 96, v: -20, n: 8 }), k.rod(17, y * -1 - 0, 0, { u: x - 96, v: top + 14, n: 6 }));
    const cap = k.add(k.rod(33, top - 2, top + 24, { axis: 'z', u: -x + 90, v: 40, n: 18 }), k.rod(36, top + 22, top + 40, { axis: 'z', u: -x + 90, v: 40, n: 12 }));
    const glass = k.block([-70, -y - 6, -z + 90], [-48, -y + 9, top - 60], 8, 'y');
    const suction = k.add(k.rod(20, -y - 26, -y + 6, { u: x - 60, v: -z + 62, n: 16 }), k.rod(25, -y - 14, -y - 2, { u: x - 60, v: -z + 62, n: 6 }));
    const hole = k.block([-66, -y - 9, -z + 100], [-52, -y + 4, top - 70], 6, 'y');
    return [{ solid: k.cut(k.add(body, ...feet, ...beads), k.rod(30, top - 30, top + 9, { axis: 'z', u: -x + 90, v: 40, n: 18 })), tint: t.main }, { solid: filter, tint: t.filter }, { solid: cap, tint: t.cap }, { solid: k.cut(glass, hole), tint: t.glass }, { solid: suction, tint: t.fitting }];
  },
  ports: (s) => ({ out: { type: 'oil', pads: 1, at: [s.l / 2 - 60, -s.w / 2 - 26, -s.h / 2 + 62], dir: [0, -1, 0] }, back: { type: 'oil', pads: 1, at: [s.l / 2 - 96, -s.w / 2, s.h / 2 - 48], dir: [0, -1, 0] } }),
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
});

/*
 * Ram for oil, along Y: base eye at -closed/2, rod eye at +closed/2 with the rod in, as the small ones.
 * s: { bore, rod, wall, stroke, closed, pin, eye: width, oneWay }. opts.extend = mm the rod is out
 */
const ramOf = (s) => { const R = s.bore / 2 + s.wall; const e = s.pin * 1.05; const [a, b] = [-s.closed / 2, s.closed / 2]; return { R, e, a, b, foot: a + e + 4, nose: b - e - 22, ports: [a + e + 34, b - e - 62] }; };
export const oilram = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#26292d'), rod: slide({ look: 'steel-stainless', colour: '#dfe3e6' }), eye: IRON, head: slide(IRON), fitting: ZINC, bush: { look: 'brass', colour: '#a8854a' }, boot: { look: 'rubber', colour: '#1a1b1d' } }),
  build(k, s, t, { extend = 0 } = {}) {
    const g = ramOf(s);
    const eye = (y, w) => k.cut(k.add(k.rod(g.e, -s.eye / 2, s.eye / 2, { axis: 'x', u: y, v: 0, n: 26 }), k.block([-s.eye / 2, min(y, y + w * g.e * 1.35), -g.e * 0.72], [s.eye / 2, max(y, y + w * g.e * 1.35), g.e * 0.72])), k.rod(s.pin / 2 + 4, -s.eye, s.eye, { axis: 'x', u: y, v: 0, n: 24 }));
    const bush = (y) => k.tube(s.pin / 2 + 4.2, s.pin / 2 + 0.1, -s.eye / 2 - 0.6, s.eye / 2 + 0.6, { axis: 'x', u: y, v: 0, n: 24 });
    const tube = k.cut(k.rod(g.R, g.foot, g.nose - 24, { n: 30 }), k.rod(s.bore / 2, g.foot + 14, g.nose, { n: 26 }));
    const gland = k.cut(k.add(k.rod(g.R + 4, g.nose - 36, g.nose - 6, { n: 8 }), k.rod(g.R - 3, g.nose - 8, g.nose, { n: 26 })), k.rod(s.rod / 2, g.nose - 40, g.nose + 9, { n: 22 }));
    const list = s.oneWay ? [g.ports[0]] : g.ports;
    const fits = list.flatMap((y) => [k.rod(12, g.R - 4, g.R + 14, { axis: 'z', u: 0, v: y, n: 14 }), k.rod(9.5, g.R + 12, g.R + 24, { axis: 'z', u: 0, v: y, n: 12 })]);
    const pipe = s.oneWay ? [] : [k.pipe([[0, g.ports[1], g.R + 8], [0, g.ports[1] - 28, g.R + 10], [0, g.ports[0] + 60, g.R + 10]], 6, 8), ...[0.35, 0.72].map((f) => k.block([-13, g.ports[0] + 60 + f * (g.ports[1] - g.ports[0] - 88) - 7, g.R - 3], [13, g.ports[0] + 60 + f * (g.ports[1] - g.ports[0] - 88) + 7, g.R + 18], 3, 'z'))];
    const rod = k.rod(s.rod / 2, g.foot + 30 + 0, g.b - g.e * 0.8 + extend, { n: 26 });
    const piston = k.rod(s.bore / 2 - 0.2, g.foot + 22 + extend, g.foot + 50 + extend, { n: 22 });
    const inside = extend ? k.rod(s.rod / 2, g.foot + 30 + extend, g.b - g.e * 0.8 + extend, { n: 26 }) : rod;
    return [{ solid: tube, tint: t.main }, { solid: [eye(g.a, 1), gland], tint: t.eye }, { solid: [inside, piston], tint: t.rod }, { solid: eye(g.b + extend, -1), tint: t.head }, { solid: [bush(g.a), bush(g.b + extend)], tint: t.bush }, { solid: [...fits, ...pipe], tint: t.fitting }];
  },
  ports: (s) => { const g = ramOf(s); return { A: { type: 'oil', pads: 1, at: [0, g.ports[0], g.R + 24], dir: [0, 0, 1] }, ...(s.oneWay ? {} : { B: { type: 'oil', pads: 1, at: [0, g.ports[1], g.R + 24], dir: [0, 0, 1] } }) }; },
  pins: (s) => ({ base: [0, -s.closed / 2, 0], tip: [0, s.closed / 2, 0], along: [1, 0, 0], d: s.pin }),
  mounts: (s) => [{ id: 'base', type: 'pin', key: `pin-${s.pin}`, at: [0, -s.closed / 2, 0], dir: [1, 0, 0] }, { id: 'tip', type: 'pin', key: `pin-${s.pin}`, at: [0, s.closed / 2, 0], dir: [1, 0, 0] }],
  split: (s) => { const g = ramOf(s); return [[[-999, -9999, -999], [999, g.nose, 999]], [[-999, g.nose, -999], [999, 9999, 999]]]; },
});
export { union, inset, ring, circle };
