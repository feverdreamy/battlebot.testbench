// What comes off a small digger: boom, dipper, bucket, slewing ring and its motor, track motor, rubber track, rollers.
// Booms and buckets are drawn in the XZ plane round their first pin; X runs along them. Turning things have their axis along Y.
import { TINT, spin, circle, spread } from '../kit.js';
import { IRON, PRESSED, RUBBER, BRIGHT, ZINC, paint, shaped, round, rounded, ring, heads, lug, inset, curve } from './yard-tools.js';

const { PI, cos, sin, max, min, hypot } = Math;
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const YELLOW = '#d9a019';

// ---- boxes welded from plate --------------------------------------------------------------------------------

/*
 * Two side plates, top and bottom plate a weld's width inside them, bosses at the pins.
 * s: { spine: [[x, z]…], depth: [mm at each], width, plate, pins: [{ id, at, d, r, w, on: 'box'|'ears', to }], colour }
 */
const outlineOf = (s) => {
  const xs = s.spine.map((p) => p[0]);
  const [cz, cd] = [curve(s.spine), curve(s.spine.map((p, i) => [p[0], s.depth[i]]))];
  const n = 13;
  const pts = row(n, (i) => { const x = xs[0] + ((xs.at(-1) - xs[0]) * i) / (n - 1); const e = 4; const l = hypot(2 * e, cz(x + e) - cz(x - e)); const nz = [-(cz(x + e) - cz(x - e)) / l, (2 * e) / l]; const d = cd(x) / 2; return [[x + nz[0] * d, cz(x) + nz[1] * d], [x - nz[0] * d, cz(x) - nz[1] * d]]; });
  return [...pts.map((p) => p[0]), ...pts.map((p) => p[1]).reverse()];
};
export const boxboom = shaped({
  tint: (s) => ({ main: paint(s.colour ?? YELLOW), boss: { look: 'steel-scale', colour: s.colour ?? YELLOW }, bush: { look: 'brass', colour: '#a8854a' } }),
  build(k, s, t) {
    const [y, T] = [s.width / 2, s.plate];
    const out = outlineOf(s);
    const side = [1, -1].map((w) => k.prism(out, min(w * y, w * (y - T)), max(w * y, w * (y - T))));
    const a = inset(k, out, T * 1.1);
    const b = inset(k, out, T * 2.1);
    const flange = k.prism([a, b], -y + T - 0.5, y - T + 0.5);
    const bosses = []; const bores = []; const bushes = [];
    const open = [];                                                  // between the cheeks of a fork nothing is left
    for (const p of s.pins) {
      const w = (p.w ?? s.width + 24) / 2; const r = p.r ?? p.d * 1.05;
      if (p.on === 'fork') {                                         // the two side plates run on, and hold a boss each
        for (const v of [1, -1]) bosses.push(k.rod(r, min(v * (y - T), v * w), max(v * (y - T), v * w), { u: p.at[0], v: p.at[1], n: 24 }));
        open.push(k.rod(p.clear, -y + T, y - T, { u: p.at[0], v: p.at[1], n: 28 })); bores.push(k.rod(p.d / 2 + 0.1, -w - 9, w + 9, { u: p.at[0], v: p.at[1], n: 20 })); continue;
      }
      if (p.on === 'ears') {                                         // two plates standing off the box, a boss outside each
        for (const v of [1, -1]) bosses.push(lug(k, { at: p.at, to: p.to, r, d: 0, a: min(v * w, v * (w - (p.t ?? 12))), b: max(v * w, v * (w - (p.t ?? 12))) }));
      } else bosses.push(k.rod(r, -w, w, { u: p.at[0], v: p.at[1], n: 24 }));
      bores.push(k.rod(p.d / 2 + (p.on === 'ears' ? 0.1 : 4), -w - 9, w + 9, { u: p.at[0], v: p.at[1], n: 20 }));
      if (p.on !== 'ears') bushes.push(k.tube(p.d / 2 + 4.2, p.d / 2 + 0.1, -w - 0.5, w + 0.5, { u: p.at[0], v: p.at[1], n: 20 }));
    }
    // Doubling plate where the ears stand and at the foot
    const patch = s.pins.filter((p) => !p.on).flatMap((p) => [1, -1].map((v) => k.rod((p.r ?? p.d * 1.05) * 1.6, min(v * (y - 0.5), v * (y + 5)), max(v * (y - 0.5), v * (y + 5)), { u: p.at[0], v: p.at[1], n: 20 })));
    return [{ solid: k.cut(k.add(...side, k.cut(flange, ...open)), bores), tint: t.main }, { solid: k.cut(k.add(...bosses, ...patch), bores), tint: t.boss }, { solid: bushes, tint: t.bush }];
  },
  mounts: (s) => s.pins.map((p) => ({ id: p.id, type: 'pin', key: `pin-${p.d}`, at: [p.at[0], 0, p.at[1]], dir: [0, 1, 0] })),
  split: (s) => { const xs = s.spine.map((p) => p[0]); const [a, b] = [xs[0], xs.at(-1)]; return row(3, (i) => [[i ? a + ((b - a) * i) / 3 : -9999, -999, -9999], [i < 2 ? a + ((b - a) * (i + 1)) / 3 : 9999, 999, 9999]]); },
  hold: (s) => s.mass > 200 ? [{ kind: 'bar', at: [s.spine[1][0], 0, s.spine[1][1]], along: [0, 1, 0], r: s.width / 2 }] : [],
});

/** Trenching bucket: back wrapped from one plate, two cheeks, thick lip, forged teeth, two ears with the pins. First pin at the origin,
 *  opening to +X, teeth down and forward. s: { w, r, teeth, plate, lip, pin, gap: distance of the two pins, ear } */
export const diggerbucket = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#2b2d30'), lip: { look: 'steel-ground', colour: '#8b8f94' }, bush: { look: 'brass', colour: '#a8854a' } }),
  build(k, s, t) {
    const { w, r, plate: T } = s;
    const c = [r * 0.52, -r * 1.02];                                  // centre of the round back
    const arc = (R, a, b, n = 12) => row(n + 1, (i) => { const q = ((a + ((b - a) * i) / n) * PI) / 180; return [c[0] + R * cos(q), c[1] + R * sin(q)]; });
    const outer = [[r * 0.72, -s.top], [-r * 0.2, -s.top], ...arc(r, 143, 262), [r * 1.72, -r * 1.98]];
    const inner = [[r * 0.72, -s.top - T], [-r * 0.16, -s.top - T], ...arc(r - T, 145, 262), [r * 1.72, -r * 1.98 + T]];
    const wrap = k.prism([...outer, ...[...inner].reverse()], -w / 2, w / 2);
    const cheek = rounded([...outer, [r * 1.62, -r * 1.72], [r * 1.12, -r * 0.62]], [0], 1);
    const cheeks = [1, -1].map((v) => k.prism(cheek, min(v * (w / 2), v * (w / 2 - T)), max(v * (w / 2), v * (w / 2 - T))));
    const strips = [1, -1].map((v) => k.prism(rounded([[r * 1.1, -r * 0.6], [r * 1.2, -r * 0.62], [r * 1.74, -r * 1.72], [r * 1.78, -r * 2.0], [r * 1.6, -r * 1.96], [r * 1.58, -r * 1.7]], 4, 2), min(v * (w / 2 - 1), v * (w / 2 + 9)), max(v * (w / 2 - 1), v * (w / 2 + 9))));
    const L = [r * 1.72, -r * 1.98 + T / 2];
    const lip = k.prism([[L[0] - 70, L[1] - s.lip / 2], [L[0] + 24, L[1] - s.lip / 2], [L[0] + 34, L[1]], [L[0] + 24, L[1] + s.lip / 2], [L[0] - 70, L[1] + s.lip / 2]], -w / 2 - 9, w / 2 + 9);
    const tooth = [[L[0] - 6, L[1] - 20], [L[0] + 44, L[1] - 19], [L[0] + 112, L[1] + 2], [L[0] + 112, L[1] + 7], [L[0] + 44, L[1] + 23], [L[0] - 6, L[1] + 23]];
    const set = row(s.teeth, (i) => { const y = -w / 2 + 28 + ((w - 56) * i) / (s.teeth - 1); return k.add(k.prism(tooth, y - 19, y + 19), k.rod(6, y - 24, y + 24, { u: L[0] + 22, v: L[1] + 2, n: 8 })); });
    const e = s.ear / 2; const R = s.pin * 1.05;
    const ears = [1, -1].map((v) => k.prism(rounded([[-R, 6], [-R * 0.7, R], [R, R], [s.gap + R * 0.6, -s.dip + R], [s.gap + R, -s.dip], [s.gap + R * 0.9, -s.top - T], [-R * 1.3, -s.top - T]], [8, 14, 20, 14, 14, 4, 6]), min(v * e, v * (e + 12)), max(v * e, v * (e + 12))));
    const bosses = [[0, 0], [s.gap, -s.dip]].flatMap(([x, z]) => [1, -1].map((v) => k.rod(R, min(v * e, v * (e + 24)), max(v * e, v * (e + 24)), { u: x, v: z, n: 22 })));
    bosses.push(...[1, -1].map((v) => k.rod(R, min(v * s.link / 2, v * (e + 4)), max(v * s.link / 2, v * (e + 4)), { u: s.gap, v: -s.dip, n: 22 })));   // the ram's eye sits between these
    const bores = [[0, 0], [s.gap, -s.dip]].map(([x, z]) => k.rod(s.pin / 2 + 0.1, -w, w, { u: x, v: z, n: 20 }));
    return [{ solid: k.cut(k.add(wrap, ...cheeks, ...ears, ...bosses), bores), tint: t.main }, { solid: [lip, ...set, ...strips], tint: t.lip }];
  },
  mounts: (s) => [{ id: 'arm', type: 'pin', key: `pin-${s.pin}`, at: [0, 0, 0], dir: [0, 1, 0] }, { id: 'link', type: 'pin', key: `pin-${s.pin}`, at: [s.gap, 0, -s.dip], dir: [0, 1, 0] }],
  split: (s) => { const y = s.w / 2; const T = 24; const z = -s.top - 4; return [[[-999, -999, z], [999, 999, 99]], [[-999, y - T, -999], [999, 999, z]], [[-999, -999, -999], [999, -y + T, z]], [[-999, -y + T, -999], [s.r * 0.1, y - T, z]], [[s.r * 0.1, -y + T, -999], [999, y - T, -s.r * 1.6]]]; },
});

// ---- slewing ring: outer ring with teeth turns, inner ring stands. Axis Y, foot at y = 0 -------------------------------------

export const slewring = shaped({
  tint: () => ({ main: spin(TINT.steel), inner: IRON, seal: spin({ look: 'rubber', colour: '#5c2420' }) }),
  build(k, s, t) {
    const R = s.d / 2; const m = s.module;
    const [rp, ri] = [R - m, R - 2.25 * m];
    const outline = row(s.teeth, (i) => [[-0.42, ri], [-0.13, R], [0.13, R], [0.42, ri]].map(([f, r]) => { const q = (2 * PI * (i + f)) / s.teeth; return [r * cos(q), r * sin(q)]; })).flat();
    const race = ri - 26; const inn = race - 38;
    const n = s.bolts;
    const outer = k.cut(k.prism([outline, circle(race, 48)], 9, s.h), ...spread(n, race + 13, PI / n).map(([u, v]) => k.rod(6.6, 0, s.h + 9, { u, v, n: 8 })));
    const inner = k.cut(k.add(k.prism([circle(race - 3, 48), circle(inn, 48)], 0, s.h - 9), k.prism([circle(race + 1, 40), circle(race - 12, 40)], s.h * 0.4, s.h * 0.6)), ...spread(n, inn + 15).map(([u, v]) => k.rod(6.6, -9, s.h + 9, { u, v, n: 8 })));
    return [{ solid: outer, tint: t.main }, { solid: inner, tint: t.inner }, { solid: k.prism([circle(race + 0.5, 40), circle(race - 3.5, 40)], s.h - 13, s.h - 7), tint: t.seal }];
  },
  axis: (s) => ({ at: [0, s.h / 2, 0], d: s.d - 4.5 * s.module - 128, length: s.h, from: 0, to: s.h }),
  mounts: (s) => [{ id: 'low', type: 'flange', key: 'ring-480', at: [0, 0, 0], dir: [0, -1, 0] }, { id: 'top', type: 'flange', key: 'ring-480', at: [0, s.h, 0], dir: [0, 1, 0] }, { id: 'teeth', type: 'mesh', key: 'pinion-m8', at: [s.d / 2 - s.module, s.h * 0.6, 0], dir: [1, 0, 0] }],
});

// Slewing motor: oil motor on a two-stage case, pinion at +Y
export const slewmotor = shaped({
  tint: () => ({ main: paint('#5a5f63'), motor: { look: 'steel-scale', colour: '#2b2e32' }, pinion: spin(TINT.steel), fitting: ZINC, bolt: ZINC }),
  build(k, s, t) {
    const b = s.l / 2; const a = -b; const G = s.d / 2;
    const gear = k.lathe([[0, a + 96], [62, a + 96], [G - 22, a + 112], [G - 22, a + 168], [G - 12, a + 176], [G - 12, b - 92], [G, b - 88], [G, b - 66], [64, b - 66], [64, b - 62], [50, b - 48], [0, b - 48]], 36);
    const lugs = row(6, (i) => k.turn(k.block([G - 24, a + 176, -9], [G - 2, b - 88, 9], 3, 'y'), 0, 60 * i, 0));
    const motor = k.add(k.block([-48, a + 12, -48], [48, a + 98, 48], 14, 'y'), k.rod(44, a, a + 14, { n: 20 }), k.block([-60, a + 88, -60], [60, a + 100, 60], 16, 'y'));
    const pts = this.spots(s);
    const fits = pts.map(([x, y, z]) => k.add(k.rod(12, 40, z, { axis: 'z', u: x, v: y, n: 14 }), k.rod(16, z - 18, z - 8, { axis: 'z', u: x, v: y, n: 6 })));
    const n = s.pinion; const m = s.module; const rp = (n * m) / 2;
    const outline = row(n, (i) => [[-0.4, rp - 1.2 * m], [-0.22, rp], [-0.1, rp + 0.9 * m], [0.1, rp + 0.9 * m], [0.22, rp], [0.4, rp - 1.2 * m]].map(([f, r]) => { const q = (2 * PI * (i + f)) / n; return [r * cos(q), r * sin(q)]; })).flat();
    const pinion = k.add(k.prism(outline, b - 44, b), k.rod(34, b - 50, b - 42, { n: 20 }));
    return [{ solid: [gear, ...lugs], tint: t.main }, { solid: motor, tint: t.motor }, { solid: pinion, tint: t.pinion }, { solid: fits, tint: t.fitting }, { solid: [...heads(k, spread(8, G - 10, 0.2), 12, b - 88, { way: -1 }), ...heads(k, [[44, 44], [-44, 44], [44, -44], [-44, -44]], 10, a + 88, { way: -1 })], tint: t.bolt }];
  },
  spots: (s) => [[-22, -s.l / 2 + 40, 72], [22, -s.l / 2 + 40, 72], [0, -s.l / 2 + 74, 68]],
  ports(s) { const p = this.spots(s); return Object.fromEntries(['A', 'B', 'drain'].map((n, i) => [n, { type: 'oil', pads: 1, at: p[i], dir: [0, 0, 1] }])); },
  axis: (s) => ({ at: [0, s.l / 2 - 22, 0], d: 40, length: 44, from: s.l / 2 - 44, to: s.l / 2 }),
  mount: (s) => ({ face: s.l / 2 - 66, side: 'front', holes: 8, pcd: s.d - 20, thread: 'M12' }),
  mounts: (s) => [{ id: 'face', type: 'flange', key: 'slew-8x210', at: [0, s.l / 2 - 66, 0], dir: [0, 1, 0] }, { id: 'pinion', type: 'mesh', key: 'pinion-m8', at: [(s.pinion * s.module) / 2, s.l / 2 - 22, 0], dir: [1, 0, 0] }],
});

// ---- track ------------------------------------------------------------------------------------------------------------------

// Track motor with its sprocket. Bolted down by the ring at y = 0, sprocket at +Y. s: { d, teeth, pitch }
export const trackmotor = shaped({
  tint: () => ({ main: paint('#34383c'), hub: spin(paint('#5a5f63')), sprocket: spin(IRON), fitting: ZINC, bolt: spin(ZINC) }),
  build(k, s, t) {
    const G = s.d / 2; const rp = (s.teeth * s.pitch) / (2 * PI);
    const motor = k.add(k.rod(G - 40, -s.back, -20, { n: 28 }), k.block([-46, -s.back - 14, -56], [46, -s.back + 22, 56], 12, 'y'), k.lathe([[0, -26], [G - 36, -26], [G - 36, -14], [G + 1, -14], [G + 1, 4], [0, 4]], 32), k.rod(44, 0, 12, { n: 20 }));
    const hub = k.add(k.lathe([[0, 6], [G, 6], [G, 26], [G - 10, 30], [G - 10, s.front - 26], [G - 22, s.front - 6], [0, s.front - 6]], 36), k.rod(34, s.front - 8, s.front, { n: 6 }), k.rod(20, s.front - 1, s.front + 5, { n: 24 }));
    const wave = row(s.teeth, (i) => [[-0.5, rp - 21], [-0.27, rp - 17], [-0.11, rp + 9], [0.11, rp + 9], [0.27, rp - 17]].map(([f, r]) => { const q = (2 * PI * (i + f)) / s.teeth; return [r * cos(q), r * sin(q)]; })).flat();
    const plateS = k.cut(k.prism([wave, circle(G - 9, 36)], s.at - 13, s.at + 13), ...row(8, (i) => { const q = (2 * PI * (i + 0.5)) / 8; const r = (G + rp - 22) / 2; return k.rod(12, s.at - 20, s.at + 20, { u: r * cos(q), v: r * sin(q), n: 12 }); }));
    const flange = k.rod(G + 16, s.at - 22, s.at - 12, { n: 36 });
    const p = this.spots(s);
    const fits = p.map(([x, y, z]) => k.add(k.rod(11, y, y + 32, { u: x, v: z, n: 14 }), k.rod(15, y + 8, y + 18, { u: x, v: z, n: 6 })));
    return [{ solid: motor, tint: t.main }, { solid: [hub, flange], tint: t.hub }, { solid: plateS, tint: t.sprocket }, { solid: fits, tint: t.fitting }, { solid: heads(k, spread(9, G + 5), 11, s.at + 13), tint: t.bolt }];
  },
  spots: (s) => [[-26, -s.back - 44, 26], [26, -s.back - 44, 26], [0, -s.back - 44, -28]],
  ports(s) { const p = this.spots(s); return Object.fromEntries(['A', 'B', 'drain'].map((n, i) => [n, { type: 'oil', pads: 1, at: p[i], dir: [0, -1, 0] }])); },
  // It gives its turn away at the spigot in front of its hub, and its teeth stand in the middle of that
  axis: (s) => ({ at: [0, s.at, 0], d: 40, length: 2 * (s.front + 5 - s.at), from: 2 * s.at - s.front - 5, to: s.front + 5 }),
  mount: (s) => ({ face: -14, side: 'back', holes: 9, pcd: s.d - 26, thread: 'M12' }),
  mounts: (s) => [{ id: 'face', type: 'flange', key: 'track-9x200', at: [0, -14, 0], dir: [0, -1, 0] }, { id: 'sprocket', type: 'mesh', key: 'track-48', at: [0, s.at, 0], dir: [1, 0, 0] }],
  split: (s) => [[[-999, -999, -999], [999, 5, 999]], [[-999, 5, -999], [999, s.at - 14, 999]], [[-999, s.at - 14, -999], [999, s.at + 14, 999]], [[-999, s.at + 14, -999], [999, 999, 999]]],
});

/*
 * Rubber track as a closed loop round two wheels, sprocket at -X. The cords run on the pitch line, `in` mm outside the inner face.
 * s: { pitch, links, w, r: radius of the pitch line, thick, lug }
 */
const loopOf = (s) => ({ c: (s.pitch * s.links - 2 * PI * s.r) / 2, len: s.pitch * s.links });
const onLoop = (s, d, off) => {                                        // the point `d` mm along the loop, `off` outside the pitch line
  const { c, len } = loopOf(s); let u = ((d % len) + len) % len; const R = s.r + off;
  if (u < c) return [-c / 2 + u, -R]; u -= c;
  if (u < PI * s.r) { const q = -PI / 2 + u / s.r; return [c / 2 + R * cos(q), R * sin(q)]; } u -= PI * s.r;
  if (u < c) return [c / 2 - u, R]; u -= c;
  const q = PI / 2 + u / s.r; return [-c / 2 + R * cos(q), R * sin(q)];
};
export const rubbertrack = shaped({
  tint: () => ({ main: spin(RUBBER), core: spin({ look: 'steel-scale', colour: '#4a4d50' }) }),
  build(k, s, t) {
    const { len } = loopOf(s); const half = s.links / 2; const P = s.pitch * 2; const y = s.w / 2;
    const [IN, OUT] = [-10, s.thick - 10];
    const o = s.phase ?? 0;                                           // where on the loop its windows stand: they have to meet the teeth
    const inside = row(s.links * 2, (i) => onLoop(s, (i * s.pitch) / 2, IN));
    const lugs = (shift) => row(half, (i) => [[0.02, OUT], [0.1, OUT + s.lug], [0.44, OUT + s.lug], [0.54, OUT]].map(([f, o]) => onLoop(s, (i + f + shift) * P, o))).flat();
    const bands = [k.prism([lugs(0), inside], -y, 6), k.prism([lugs(0.5), inside], -6, y)];
    // Steel cores: two horns each on the inside, the bar between them is what the sprocket takes.
    const cores = row(s.links, (i) => { const p = onLoop(s, o + (i + 0.5) * s.pitch, IN); const q = onLoop(s, o + (i + 0.5) * s.pitch, 10); const a = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / PI; return { p, a }; });
    const horn = k.add(...[1, -1].map((w) => k.prism([[-25, -9], [6, -12], [6, 12], [-25, 9]], min(w * 28, w * 46), max(w * 28, w * 46))), k.block([0.4, -y * 0.8, -9], [8, y * 0.8, 9]));
    const all = cores.map(({ p, a }) => k.move(k.turn(horn, 0, -a, 0), p[0], 0, p[1]));
    // A window through the rubber between two cores: this is what a tooth goes into.
    const hole = k.block([-16, -17, -13], [60, 17, 13]);
    const holes = row(s.links, (i) => { const p = onLoop(s, o + i * s.pitch, IN); const q = onLoop(s, o + i * s.pitch, 10); return k.move(k.turn(hole, 0, -(Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / PI, 0), p[0], 0, p[1]); });
    return [{ solid: k.cut(k.add(...bands), ...holes), tint: t.main }, { solid: all, tint: t.core }];
  },
  axis: () => null,
  mounts: (s) => [{ id: 'sprocket', type: 'mesh', r: s.r, key: `track-${s.pitch}`, at: [-loopOf(s).c / 2, 0, 0], dir: [-1, 0, 0] }],
  split(s) { const { c } = loopOf(s); const r = s.r - 40; return [[[-c / 2, -999, -999], [c / 2, 999, -r]], [[-c / 2, -999, r], [c / 2, 999, 999]], [[-9999, -999, -r], [-c / 2 - s.r * 0.6, 999, r]], [[c / 2 + s.r * 0.6, -999, -r], [9999, 999, r]]]; },
});

// Roller on a dead axle between two feet. Feet up (+Z), axis Y
export const trackroller = shaped({
  tint: () => ({ main: spin(IRON), foot: paint('#34383c'), bolt: ZINC }),
  build(k, s, t) {
    const R = s.d / 2; const y = s.w / 2;
    // Two lands on the rubber, between them room for the horns of the track
    const body = k.lathe([[0, -y + 24], [R - 14, -y + 24], [R, -y + 30], [R, -51], [R - 6, -48.5], [36, -46], [36, 46], [R - 6, 48.5], [R, 51], [R, y - 30], [R - 14, y - 24], [0, y - 24]], 32);
    const feet = [1, -1].map((w) => k.cut(k.add(k.prism(rounded([[-54, s.up], [-54, s.up - 14], [-28, -18], [0, -30], [28, -18], [54, s.up - 14], [54, s.up]], [2, 2, 14, 14, 14, 2, 2], 3), min(w * (y - 22), w * y), max(w * (y - 22), w * y)), k.block([-54, min(w * (y - 22), w * y), s.up - 14], [54, max(w * (y - 22), w * y), s.up])), ...[1, -1].map((v) => k.rod(7, s.up - 30, s.up + 9, { axis: 'z', u: v * 40, v: w * (y - 11), n: 10 }))));
    return [{ solid: body, tint: t.main }, { solid: feet, tint: t.foot }, { solid: [k.rod(17, -y - 2, y + 2, { n: 6 })], tint: t.bolt }];
  },
  axis: () => null,
  mounts: (s) => [{ id: 'foot', type: 'bolt', r: s.w / 2, key: 'plate', at: [0, 0, s.up], dir: [0, 0, 1] }],
});

// Two gear pumps on one engine: housing on the flange SAE-3, pump faces to +Y. Stays on the digger as scrap
export const pumpbell = shaped({
  tint: () => ({ main: paint('#4c6a3a'), bolt: ZINC }),
  build(k, s, t) {
    const body = k.add(k.lathe([[0, 0], [s.r, 0], [s.r, 14], [s.r - 12, 18], [96, 52], [0, 52]], 32), k.prism(rounded([[-136, -58], [136, -58], [136, 58], [-136, 58]], 26), 40, 96));
    const cuts = [k.lathe([[0, -9], [s.r - 20, -9], [84, 44], [0, 44]], 28), ...[1, -1].map((w) => k.rod(21, 30, 120, { u: w * 70, v: 0, n: 18 }))];
    return [{ solid: k.cut(body, cuts), tint: t.main }, { solid: heads(k, spread(8, s.r - 10, 0.2), 10, 14), tint: t.bolt }];
  },
  mounts: () => [{ id: 'bell', type: 'flange', key: 'SAE-3', at: [0, 0, 0], dir: [0, -1, 0] }, ...[1, -1].map((w, i) => ({ id: `pump_${i + 1}`, type: 'flange', key: 'pump-2x', at: [w * 70, 96, 0], dir: [0, 1, 0] }))],
});
export { PRESSED, BRIGHT, ring, round, outlineOf, loopOf };
