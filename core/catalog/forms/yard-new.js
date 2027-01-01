// What is bought new for a machine of this size: sections, axles, bearings, hubs, battery, controller, link, threshing drum,
// weights. Frames: sections run along X; axles, bearings, hubs and drums have their axis along Y; boxes lie flat on XY.
import { TINT, spin, circle, spread } from '../kit.js';
import { IRON, PRESSED, BRIGHT, ZINC, paint, shaped, round, rounded, ring, heads, lug, inset } from './yard-tools.js';

const { PI, cos, sin, max, min } = Math;
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---- sections: the merchant's bar, sawn to length. s: { kind: 'box'|'channel', b (Y), h (Z), t, tf, l } ----------------------

export const section = shaped({
  tint: () => ({ main: { look: 'steel-scale', colour: '#5c5854' } }),
  build(k, s, t) {
    const [y, z] = [s.b / 2, s.h / 2];
    if (s.kind === 'channel') {
      const o = [[-y, -z], [y, -z], [y, -z + s.tf - 1.5], [-y + s.t, -z + s.tf + 1.5], [-y + s.t, z - s.tf - 1.5], [y, z - s.tf + 1.5], [y, z], [-y, z]];
      return [{ solid: k.prism(o, -s.l / 2, s.l / 2, { axis: 'x' }), tint: t.main }];
    }
    const r = s.t * 2;
    return [{ solid: k.prism([round(-y, -z, y, z, r, 3), round(-y + s.t, -z + s.t, y - s.t, z - s.t, s.t, 3)], -s.l / 2, s.l / 2, { axis: 'x' }), tint: t.main }];
  },
  box: (s) => [[-s.l / 2, -s.b / 2, -s.h / 2], [s.l / 2, s.b / 2, s.h / 2]],
  hulls: (s) => [[-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => [(a * s.l) / 2, (b * s.b) / 2, (c * s.h) / 2])))],
  mounts: (s) => [1, -1].map((w) => ({ id: w > 0 ? 'end_a' : 'end_b', type: 'weld', key: 'cut-end', at: [(w * s.l) / 2, 0, 0], dir: [w, 0, 0] })),
});

// ---- adapter: two faces that would not fit, turned from one piece (core/adapters.js works out its measures) ----------------------
const turnedOf = (s) => { const [y0, y1] = [-s.l / 2, s.l / 2]; return { y0, y1, p: y0 + s.a.t, q: y1 - s.b.t }; };
export const adapter = {
  yard: true,
  tint: () => ({ main: spin(TINT.steel) }),
  build(k, s, t) {
    const { y0, y1, p, q } = turnedOf(s); const c = 1.5;
    const outer = k.lathe([[0, y0], [s.a.R - c, y0], [s.a.R, y0 + c], [s.a.R, p - c], [s.a.R - c, p], [Math.min(s.neck + 5, s.a.R - c), p], [Math.min(s.neck, s.a.R), p + 5], [Math.min(s.neck, s.b.R), q - 5], [Math.min(s.neck + 5, s.b.R - c), q], [s.b.R - c, q], [s.b.R, q + c], [s.b.R, y1 - c], [s.b.R - c, y1], [0, y1]], 48);
    const cuts = [s.inner > 0 && k.rod(s.inner, y0 - 9, y1 + 9, { n: 32 }), s.a.r > 0 && k.rod(s.a.r, y0 - 9, p - 2, { n: 32 }), s.b.r > 0 && k.rod(s.b.r, q + 2, y1 + 9, { n: 32 })].filter(Boolean);
    for (const [side, a, b] of [[s.a, y0 - 9, p + 9], [s.b, q - 9, y1 + 9]]) if (side.holes) cuts.push(...ring(side.holes.n, side.holes.pcd / 2, Math.PI / side.holes.n).map(([u, v]) => k.rod(side.holes.d * 0.55, a, b, { u, v, n: 12 })));
    return [{ solid: k.cut(outer, ...cuts), tint: t.main }];
  },
  box(s) { const R = Math.max(s.a.R, s.b.R); return [[-R, -s.l / 2, -R], [R, s.l / 2, R]]; },
  hulls(s) { const { y0, y1, p, q } = turnedOf(s); const disc = (R, a, b) => ring(20, R).flatMap(([u, v]) => [[u, a, v], [u, b, v]]); return [disc(s.a.R, y0, p), disc(s.neck, p, q), disc(s.b.R, q, y1)]; },
  axis: (s) => { const r = s.a.r || s.b.r; return { at: [0, 0, 0], d: 2 * (s.a.holes ? s.b.r || s.b.R : s.a.r || s.a.R), length: s.l, from: -s.l / 2, to: s.l / 2, ...(r ? {} : { solid: true }) }; },
};

// ---- axle, bearing, block, hub -------------------------------------------------------------------------------------------------

export const axle = shaped({
  tint: () => ({ main: spin(TINT.steel) }),
  build(k, s, t) {
    const [a, b, r] = [-s.l / 2, s.l / 2, s.d / 2];
    const bar = k.lathe([[0, a], [r - 2, a], [r, a + 2], [r, b - 2], [r - 2, b], [0, b]], 32);
    const ways = [[a + 12, a + 12 + s.key], [b - 12 - s.key, b - 12]].map(([p, q]) => k.prism(rounded([[-9, p], [9, p], [9, q], [-9, q]], 8.9), r - 7, r + 9, { axis: 'z' }));
    const centres = [k.rod(5, a - 1, a + 9, { n: 8 }), k.rod(5, b - 9, b + 1, { n: 8 })];
    return [{ solid: k.cut(bar, ...ways, ...centres), tint: t.main }];
  },
  axis: (s) => ({ at: [0, 0, 0], d: s.d, length: s.l, from: -s.l / 2, to: s.l / 2 }),
  mounts: (s) => [1, -1].map((w) => ({ id: w > 0 ? 'end_a' : 'end_b', type: 'shaft', key: `key-${s.d}`, at: [0, (w * s.l) / 2, 0], dir: [0, w, 0] })),
});

export const bigbearing = shaped({
  tint: () => ({ main: TINT.steel, inner: spin(TINT.steel), seal: { look: 'rubber', colour: '#5c2420' } }),
  build(k, s, t) {
    const y = s.w / 2; const [ro, ri] = [s.od / 2, s.d / 2]; const c = (ro - ri) * 0.3;
    const outer = k.lathe([[ro - c, -y], [ro - 1.5, -y], [ro, -y + 1.5], [ro, y - 1.5], [ro - 1.5, y], [ro - c, y]], 40);
    const inner = k.lathe([[ri, -y + 1.5], [ri + 1.5, -y], [ri + c, -y], [ri + c, y], [ri + 1.5, y], [ri, y - 1.5]], 36);
    return [{ solid: outer, tint: t.main }, { solid: inner, tint: t.inner }, { solid: k.tube(ro - c + 0.4, ri + c - 0.4, -y + 1.4, y - 1.4, { n: 36 }), tint: t.seal }];
  },
  axis: (s) => ({ at: [0, 0, 0], d: s.d, length: s.w, from: -s.w / 2, to: s.w / 2 }),
  mounts: (s) => [{ id: 'bore', type: 'bore', key: `key-${s.d}`, at: [0, s.w / 2, 0], dir: [0, 1, 0] }],
});

// Pillow block with its bearing: feet down (-Z), axis Y at the origin. s: { d, h: centre height, l, w, pcd }
export const bigpillow = shaped({
  tint: () => ({ main: paint('#2f4f6b'), inner: spin(TINT.steel), seal: { look: 'rubber', colour: '#26282b' }, nipple: TINT.brass }),
  build(k, s, t) {
    const [x, y] = [s.l / 2, s.w / 2]; const R = s.h + 6;
    const body = k.add(k.cut(k.rod(R, -y, y, { n: 32 }), k.block([-R, -99, -R - 1], [R, 99, -s.h])), k.cut(k.block([-x, -y, -s.h], [x, y, -s.h + 22], 8), k.block([-x + 82, -y + 9, -s.h - 1], [x - 82, y - 9, -s.h + 7])), k.prism(rounded([[-x + 34, -s.h + 20], [x - 34, -s.h + 20], [R * 0.86, 0], [-R * 0.86, 0]], [6, 6, 2, 2], 2), -y + 14, y - 14));
    const holes = [1, -1].map((w) => k.add(...[-6, 0, 6].map((q) => k.rod(11, -s.h - 9, -s.h + 40, { axis: 'z', u: (w * s.pcd) / 2 + q, v: 0, n: 14 }))));
    const eye = k.rod(s.od / 2 + 0.5, -99, 99, { n: 32 });
    const out = k.tube(s.od / 2 + 1, s.od / 2 - 9, -15, 15, { n: 32 });
    const inner = k.cut(k.add(k.tube(s.d / 2 + 11, s.d / 2 / Math.cos(Math.PI / 28) + 0.05, -y + 2, y + 12, { n: 28 })), k.rod(4, 0, 99, { axis: 'z', u: 0, v: y + 4, n: 8 }));
    const seals = k.tube(s.od / 2 - 8.5, s.d / 2 + 10, -12, 12, { n: 28 });
    return [{ solid: [k.cut(body, eye, ...holes), out], tint: t.main }, { solid: inner, tint: t.inner }, { solid: seals, tint: t.seal }, { solid: k.rod(4, R - 3, R + 9, { axis: 'z', u: 0, v: 10, n: 6 }), tint: t.nipple }];
  },
  axis: (s) => ({ at: [0, 5, 0], d: s.d, length: s.w + 10, from: -s.w / 2 + 2, to: s.w / 2 + 12 }),
  mount: (s) => ({ face: -s.h, side: 'bottom', holes: 2, pcd: s.pcd, thread: 'M20' }),
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, -s.h], dir: [0, 0, -1] }, { id: 'bore', type: 'bore', key: `key-${s.d}`, at: [0, s.w / 2 + 12, 0], dir: [0, 1, 0] }],
  split: (s) => [[[-999, -999, -999], [999, 999, -s.h + 23]], [[-999, -999, -s.h + 23], [999, 999, 999]]],
});

// Hub with a flange at +Y: sleeve with key and clamping cone, six studs. s: { d, r, pcd, studs, l, flange, spigot }
export const bighub = shaped({
  tint: () => ({ main: spin(IRON), stud: spin(BRIGHT) }),
  build(k, s, t) {
    const [a, b] = [-s.l / 2, s.l / 2];
    const body = k.cut(k.lathe([[s.d / 2, a], [s.d / 2 + 19, a], [s.d / 2 + 22, a + 3], [s.d / 2 + 22, b - s.flange - 12], [s.d / 2 + 34, b - s.flange], [s.r - 2, b - s.flange], [s.r, b - s.flange + 2], [s.r, b - 2], [s.r - 2, b], [s.spigot, b], [s.spigot, b + 7], [s.d / 2, b + 7]], 40), k.block([-9.1, a - 1, s.d / 2 - 4], [9.1, b + 20, s.d / 2 + 4.6]), ...spread(3, s.r * 0.63, PI / 6).map(([u, v]) => k.rod(9, a, b + 9, { u, v, n: 12 })));
    const screws = [90, 210].map((q) => k.turn(k.rod(6, s.d / 2 + 10, s.d / 2 + 26, { axis: 'x', u: a + 16, v: 0, n: 6 }), 0, q, 0));
    return [{ solid: body, tint: t.main }, { solid: [...screws, ...spread(s.studs, s.pcd / 2, PI / s.studs).map(([u, v]) => k.rod(8, b - 3, b + 38, { u, v, n: 10 }))], tint: t.stud }];
  },
  axis: (s) => ({ at: [0, 3.5, 0], d: s.d, length: s.l + 7, from: -s.l / 2, to: s.l / 2 + 7 }),
  mounts: (s) => [{ id: 'wheel', type: 'flange', key: `hub-${s.studs}x${s.pcd}`, at: [0, s.l / 2, 0], dir: [0, 1, 0] }, { id: 'bore', type: 'bore', key: `key-${s.d}`, at: [0, -s.l / 2, 0], dir: [0, -1, 0] }],
});

// ---- electrics ---------------------------------------------------------------------------------------------------------------------

export const evmodule = shaped({
  tint: () => ({ main: { look: 'aluminium', colour: '#a9adb0' }, lid: { look: 'abs', colour: '#1f2125' }, orange: { look: 'abs', colour: '#e06a14' }, post: { look: 'steel-ground', colour: '#b3b7ba' }, label: { look: 'vinyl', colour: '#e9e6dd' } }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const shell = k.add(k.block([-x + 6, -y, -z], [x - 6, y, z - 16], 3), ...row(7, (i) => k.block([-x + 30 + (i * (s.l - 60)) / 6 - 6, -y - 0.01, -z + 8], [-x + 30 + (i * (s.l - 60)) / 6 + 6, y + 0.01, z - 24])), ...[1, -1].map((w) => k.cut(k.block([min(w * x, w * (x - 8)), -y, -z], [max(w * x, w * (x - 8)), y, z - 8]), ...[1, -1].map((v) => k.rod(5, -999, 999, { axis: 'x', u: v * (y - 24), v: 0, n: 10 })))));
    const ribs = [1, -1].flatMap((w) => row(6, (i) => k.block([-x + 26 + i * 52, min(w * (y - 1), w * (y + 0)), -z + 12], [-x + 62 + i * 52, max(w * (y - 1), w * (y + 0)), z - 30])));
    const lid = k.add(k.block([-x + 9, -y + 3, z - 17], [x - 9, y - 3, z - 5], 6), ...row(11, (i) => k.block([-x + 56 + i * 22, -y + 26, z - 7], [-x + 68 + i * 22, y - 26, z - 1.5], 3)));
    const boots = [1, -1].map((w) => k.block([-x + 10, w * (y - 46) - 24, z - 7], [-x + 48, w * (y - 46) + 24, z + 1], 6));
    const lugs = [1, -1].map((w) => k.add(k.block([-x + 12, w * (y - 46) - 15, z], [-x + 42, w * (y - 46) + 15, z + 5], 2), k.rod(4, z + 4, z + 14, { axis: 'z', u: -x + 27, v: w * (y - 46), n: 8 })));
    return [{ solid: [shell, ...ribs], tint: t.main }, { solid: lid, tint: t.lid }, { solid: boots, tint: t.orange }, { solid: lugs, tint: t.post }, { solid: k.block([x - 90, -34, z - 5.2], [x - 26, 34, z - 1], 3), tint: t.label }];
  },
  ports: (s) => ({ out: { type: 'battery', pads: 2, at: [-s.l / 2 + 27, 0, s.h / 2 + 14], dir: [0, 0, 1], padsAt: [[-s.l / 2 + 27, s.w / 2 - 46, s.h / 2 + 14], [-s.l / 2 + 27, -s.w / 2 + 46, s.h / 2 + 14]] } }),
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
});

// Controller on a cooling block: supply at -X, motor at +X, signal on top
export const bigesc = shaped({
  tint: () => ({ main: { look: 'aluminium', colour: '#8b9094' }, lid: { look: 'abs', colour: '#1b1d21' }, bar: { look: 'brass', colour: '#b5652b' }, plug: { look: 'abs', colour: '#33373c' }, label: { look: 'vinyl', colour: '#d8b21e' } }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const n = 13;
    const sink = k.add(k.block([-x, -y, -z], [x, y, -z + 9], 6), ...row(n, (i) => k.block([-x + 34, -y + 6 + (i * (s.w - 12)) / (n - 1) - 2.2, -z + 7], [x - 34, -y + 6 + (i * (s.w - 12)) / (n - 1) + 2.2, -z + 30])));
    const base = k.cut(sink, ...[1, -1].flatMap((a) => [1, -1].map((b) => k.rod(4.5, -z - 9, -z + 20, { axis: 'z', u: a * (x - 13), v: b * (y - 13), n: 10 }))));
    const lid = k.add(k.block([-x + 26, -y + 4, -z + 26], [x - 26, y - 4, z - 6], 10), k.block([-x + 44, -y + 22, z - 7], [x - 44, y - 22, z], 6));
    const studs = this.pads(s).flatMap(([px, py, pz]) => [k.block([px - (px > 0 ? 34 : 14), py - 13, pz - 22], [px + (px > 0 ? 14 : 34), py + 13, pz - 15], 2), k.rod(5, pz - 18, pz, { axis: 'z', u: px, v: py, n: 8 }), k.rod(9, pz - 15, pz - 8, { axis: 'z', u: px, v: py, n: 6 })]);
    const plug = k.block([-22, y - 5, -z + 40], [22, y + 10, -z + 62], 4, 'y');
    return [{ solid: base, tint: t.main }, { solid: [lid, ...this.pads(s).map(([px, py, pz]) => k.block([px - 22, py - 17, -z + 26], [px + 22, py + 17, pz - 21], 3))], tint: t.lid }, { solid: studs, tint: t.bar }, { solid: plug, tint: t.plug }, { solid: k.block([-x + 60, -y + 34, z - 1], [-x + 110, y - 34, z + 0.6], 2), tint: t.label }];
  },
  pads(s) { const [x, y, z] = [s.l / 2 - 16, s.w / 2, -s.h / 2 + 58]; return [[-x, y * 0.5, z], [-x, -y * 0.5, z], ...(s.phases === 3 ? [y * 0.62, 0, -y * 0.62] : [y * 0.5, -y * 0.5]).map((v) => [x, v, z])]; },
  ports(s) {
    const p = this.pads(s); const mid = (l) => l[0].map((_, i) => l.reduce((q, v) => q + v[i], 0) / l.length);
    return { in: { type: 'dc', pads: 2, at: mid(p.slice(0, 2)), dir: [0, 0, 1], padsAt: p.slice(0, 2) }, motor: { type: 'phase', pads: p.length - 2, at: mid(p.slice(2)), dir: [0, 0, 1], padsAt: p.slice(2) },
      signal: { type: 'signal', pads: 3, at: [0, s.w / 2 + 10, -s.h / 2 + 51], dir: [0, 1, 0] } };
  },
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
});

// The link one pulls out to make the machine safe: two posts on a base, a handle with a copper blade
export const biglink = shaped({
  tint: () => ({ main: { look: 'abs', colour: '#1b1d21' }, handle: { look: 'abs', colour: '#c2261d' }, blade: { look: 'brass', colour: '#b5652b' }, post: BRIGHT }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const base = k.cut(k.add(k.block([-x, -y, -z], [x, y, -z + 14], 8), k.block([-x + 16, -y + 9, -z + 12], [x - 16, y - 5, -z + 40], 6)), ...[1, -1].flatMap((a) => [k.rod(4.5, -z - 9, -z + 20, { axis: 'z', u: a * (x - 9), v: y - 16, n: 8 }), k.rod(4.5, -z - 9, -z + 20, { axis: 'z', u: a * (x - 9), v: -y + 16, n: 8 })]));
    // Plus goes over the blade, minus straight through on a bar
    const posts = [1, -1].flatMap((w) => [-y + 26, y - 16].map((v) => k.add(k.rod(5, -z + 38, -z + 62, { axis: 'z', u: w * (x - 28), v, n: 8 }), k.rod(9, -z + 42, -z + 50, { axis: 'z', u: w * (x - 28), v, n: 6 }))));
    const blade = k.block([-x + 24, 6, -z + 36], [x - 24, 12, -z + 66], 3, 'y');
    const grip = k.add(k.block([-x + 30, -2, -z + 60], [x - 30, 20, z - 22], 6, 'y'), k.cut(k.block([-x + 22, -4, z - 40], [x - 22, 22, z], 14, 'y'), k.block([-x + 40, -9, z - 27], [x - 40, 27, z - 12], 6, 'y')));
    if (s.coil) {
      // A contactor: sealed chamber over both contacts, the plug of its coil at -Y
      const pot = k.add(k.block([-x + 40, -y + 14, -z + 12], [x - 40, y - 6, z - 6], 12), k.block([-x + 46, -y + 20, z - 8], [x - 46, y - 12, z], 8));
      const plug = k.block([-15, -y - 6, -z + 44], [15, -y + 16, -z + 62], 3, 'y');
      const bars = [1, -1].flatMap((w) => [-y + 26, y - 16].map((v) => k.block([min(w * (x - 19), w * (x - 48)), v - 9, -z + 36], [max(w * (x - 19), w * (x - 48)), v + 9, -z + 43], 2)));
      return [{ solid: [base, plug], tint: t.main }, { solid: pot, tint: { look: 'abs', colour: '#e06a14' } }, { solid: bars, tint: t.blade }, { solid: posts, tint: t.post }];
    }
    return [{ solid: base, tint: t.main }, { solid: grip, tint: t.handle }, { solid: [blade, k.block([-x + 19, y - 23, -z + 36], [x - 19, y - 9, -z + 43], 2), ...[1, -1].map((w) => k.block([w * (x - 28) - 9, -y + 18, -z + 36], [w * (x - 28) + 9, 14, -z + 43]))], tint: t.blade }, { solid: posts, tint: t.post }];
  },
  ports: (s) => { const z = -s.h / 2 + 62; const x = s.l / 2 - 28; const [a, b] = [-s.w / 2 + 26, s.w / 2 - 16]; const port = (u) => ({ type: 'dc', pads: 2, at: [u, (a + b) / 2, z], dir: [0, 0, 1], padsAt: [[u, a, z], [u, b, z]] }); return { in: port(-x), out: port(x), ...(s.coil ? { coil: { type: 'dc', pads: 2, at: [0, -s.w / 2 - 6, -s.h / 2 + 53], dir: [0, -1, 0], padsAt: [[4, -s.w / 2 - 6, -s.h / 2 + 53], [-4, -s.w / 2 - 6, -s.h / 2 + 53]] } } : {}) }; },
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
});

// ---- drum of a combine: shaft, discs, eight rasp bars ---------------------------------------------------------------------------------

export const thresher = shaped({
  tint: () => ({ main: spin(paint('#8c2f22')), bar: spin(TINT.steel), shaft: spin(TINT.steel), bolt: spin(ZINC) }),
  build(k, s, t) {
    const [y, R] = [s.w / 2, s.d / 2]; const n = s.bars;
    const discs = row(s.discs, (i) => { const v = -y + 30 + ((s.w - 60) * i) / (s.discs - 1); return k.cut(k.rod(R - 44, v - s.disc / 2, v + s.disc / 2, { n: 28 }), ...row(n / 2, (j) => { const q = (2 * PI * (j * 2 + 0.5)) / n; return k.rod(R * 0.2, -y, y, { u: R * 0.5 * cos(q), v: R * 0.5 * sin(q), n: 8 }); })); });
    const hub = discs.map((_, i) => { const v = -y + 30 + ((s.w - 60) * i) / (s.discs - 1); return k.rod(s.shaft / 2 + 24, v - 24, v + 24, { n: 20 }); });
    // A rail of folded plate under each bar, the bar with its slanted ribs on top.
    const rail = k.block([R - 62, -y + 6, -28], [R - 30, y - 6, 28], 0); const hollow = k.block([R - 57.5, -y - 9, -23.5], [R - 36, y + 9, 23.5], 0);
    const barS = k.prism([[R - 31, -32], [R - 14, -32], [R - 8, -20], [R - 8, 20], [R - 14, 32], [R - 31, 32]].map(([u, v]) => [u, v]), -y, y);
    const ribs = row(s.ribs, (i) => { const v = -y + 22 + ((s.w - 44) * i) / (s.ribs - 1); return k.move(k.turn(k.block([R - 12, -5, -29], [R, 5, 29], 0), 24, 0, 0), 0, v, 0); });
    const bolts = [-0.36, 0.36].map((f) => k.rod(9, R - 14, R - 4, { axis: 'x', u: f * s.w, v: 0, n: 6 }));
    const each = (solid) => row(n, (i) => k.turn(solid, 0, (360 * i) / n, 0));
    const shaft = k.cut(k.rod(s.shaft / 2, -s.long / 2, s.long / 2, { n: 28 }), ...[[-s.long / 2 - 1, -s.long / 2 + 70], [s.long / 2 - 70, s.long / 2 + 1]].map(([a, b]) => k.block([-7, a, s.shaft / 2 - 5.5], [7, b, s.shaft])));
    return [{ solid: [...discs, ...hub, ...each(k.cut(rail, hollow))], tint: t.main }, { solid: each(k.both(k.add(barS, ...ribs), k.block([0, -y, -40], [R, y, 40]))), tint: t.bar }, { solid: shaft, tint: t.shaft }, { solid: each(k.add(...bolts)), tint: t.bolt }];
  },
  axis: (s) => ({ at: [0, 0, 0], d: s.shaft, length: s.long, from: -s.long / 2, to: s.long / 2 }),
  mounts: (s) => [1, -1].map((w) => ({ id: w > 0 ? 'end_a' : 'end_b', type: 'shaft', key: `key-${s.shaft}`, at: [0, (w * s.long) / 2, 0], dir: [0, w, 0] })),
  split: (s) => [[[-999, -s.w / 2, -999], [999, s.w / 2, 999]], [[-99, -999, -99], [99, -s.w / 2, 99]], [[-99, s.w / 2, -99], [99, 999, 99]]],
});

// Cast weight of a tractor: grip on top, hook at the back (-X), numbers cast in as a raised field
export const ironweight = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#6c1f1a') }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const side = rounded([[-x, -z + 20], [-x + 40, -z], [x - 70, -z], [x, -z + 70], [x, z - 50], [x - 50, z], [-x, z]], [16, 16, 40, 30, 30, 30, 10], 4);
    const body = k.prism(side, -y + 7, y - 7);
    const rim = [1, -1].map((w) => k.prism([side, inset(k, side, 24)], min(w * (y - 8), w * y), max(w * (y - 8), w * y)));
    const grip = k.prism(rounded([[-60, z - 66], [70, z - 66], [70, z - 28], [-60, z - 28]], 18), -y - 9, y + 9);
    const hook = k.prism(rounded([[-x - 9, z - 78], [-x + 34, z - 78], [-x + 34, z - 30], [-x - 9, z - 30]], [0, 10, 10, 0], 3), -y - 9, y + 9);
    const low = k.prism(rounded([[-x - 9, -z + 60], [-x + 22, -z + 60], [-x + 22, -z + 108], [-x - 9, -z + 108]], [0, 10, 10, 0], 3), -y - 9, y + 9);
    const field = [1, -1].map((w) => k.block([-52, min(w * (y - 8), w * (y - 3)), -44], [76, max(w * (y - 8), w * (y - 3)), 22], 8, 'y'));
    return [{ solid: k.cut(k.add(body, ...rim, ...field), grip, hook, low), tint: t.main }];
  },
  mounts: (s) => [{ id: 'hook', type: 'hook', key: 'weight-rail', at: [-s.l / 2 + 34, 0, s.h / 2 - 54], dir: [-1, 0, 0] }, { id: 'back', type: 'bolt', key: 'plate', at: [-s.l / 2, 0, 0], dir: [-1, 0, 0] }],
});
export { PRESSED, circle, heads, lug, cos, sin };
