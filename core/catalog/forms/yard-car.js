// What comes off a car, and the small diesel of a digger: engine, clutch, gearbox, shafts, hubs, wheels, struts, tanks.
// Frames: turning things have their shaft along Y with the output at +Y; the rest stands as it stands in the car, X to the
// front, Y to the left, Z up.
import { TINT, spin, slide, circle, spread } from '../kit.js';
import { IRON, PRESSED, RUBBER, BRIGHT, ZINC, paint, shaped, round, rounded, rect, ring, heads, lug, union, inset, can } from './yard-tools.js';

const { PI, cos, sin, max, min } = Math;
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// ---- engines ------------------------------------------------------------------------------------

// s: { bore, pitch, n, stroke, bell: radius of the flange, diesel }. Crankshaft at the origin, output at +Y, inlet at +X, exhaust at -X.
const block = (s) => {
  const long = s.pitch * s.n + 34;
  const [a, b] = [-long / 2, long / 2];
  const deck = s.stroke * 2.15;
  const hw = s.bore * 0.86;
  const out = { x: -hw - 74, y: a + long * 0.36, z: s.diesel ? deck - 52 : 58 };
  return { a, b, deck, hw, long, top: deck + 92, at: (i) => a + 17 + s.pitch * (i + 0.5), out,
    flange: b + 16, fuel: [hw + 62, a + 30, deck + 86], water: [[hw * 0.2, b - 6, deck + 128], [-hw - 20, a + 12, deck * 0.52]],
    throttle: [hw + 104, b - 22, deck + 30], starter: [hw + 52, b, 58] };
};

export const engine = shaped({
  tint: (s) => ({ main: s.diesel ? paint('#4c6a3a') : IRON, head: TINT.alu, cover: s.diesel ? paint('#4c6a3a') : { look: 'abs', colour: '#24272b' }, sump: PRESSED,
    hot: { look: 'steel-scale', colour: '#7d5238' }, turning: spin(TINT.steel), belt: spin(RUBBER), alu: { look: 'aluminium', colour: '#b3b8bc' },
    lead: { look: 'rubber', colour: '#1c2f5c' }, brass: TINT.brass, bolt: ZINC }),
  build(k, s, t) {
    const g = block(s);
    const { a, b, deck, hw } = g;
    const body = [
      k.block([-hw, a, 24], [hw, b, deck], 9, 'y'),
      k.block([-hw - 21, a, -46], [hw + 21, b, 44], 16, 'y'),
      ...row(s.n + 1, (i) => k.block([-hw - 13, a + 11 + s.pitch * i, 30], [hw + 13, a + 23 + s.pitch * i, deck - 16], 4, 'y')),
      ...row(2, (i) => k.block([-hw - 9, a + 4, deck * (0.42 + 0.34 * i)], [hw + 9, b - 4, deck * (0.42 + 0.34 * i) + 9])),
    ];
    const plugs = [0, s.n - 1].flatMap((i) => [1, -1].map((w) => k.rod(17, min(w * hw * 0.6, w * (hw + 7)), max(w * hw * 0.6, w * (hw + 7)), { axis: 'x', u: g.at(i), v: deck * 0.6, n: 14 })));
    const bell = k.prism([[...ring(26, s.bell)], circle(44, 18)], b, g.flange);
    const ear = k.prism(rounded([[hw, -30], [g.starter[0] + 44, 8], [g.starter[0] + 44, 96], [hw, 120]], 18), b, g.flange);
    const bolts = spread(6, s.bell - 12, 0.35).filter(([u, v]) => Math.hypot(u - g.starter[0], v - g.starter[2]) > 45);
    // The starter lies in a trough of the block, its flange on a milled seat
    const trough = [k.rod(40, b - 230, b + 1, { u: g.starter[0], v: g.starter[2], n: 24 }), k.block([g.starter[0] - 57, b - 11, g.starter[2] - 29], [g.starter[0] + 57, b + 1, g.starter[2] + 29])];
    const head = k.block([-hw * 1.04, a + 5, deck], [hw * 1.04, b - 5, deck + 58], 6, 'y');
    const cam = k.block([-hw * 0.98, a + 5, deck + 58], [hw * 0.98, b - 5, deck + 92], 4, 'y');
    const cover = k.add(k.prism(round(-hw * 0.9, deck + 92, hw * 0.9, deck + 126, 15), a + 10, b - 10),
      ...row(s.n, (i) => k.block([-24, g.at(i) - 20, deck + 122], [24, g.at(i) + 20, deck + 137], 6, 'z')),
      k.rod(23, deck + 120, deck + 150, { axis: 'z', u: -hw * 0.45, v: a + 40, n: 14 }));
    const sump = k.add(k.prism(rounded([[-hw - 12, -44], [-hw - 6, -94], [-hw + 26, -124], [hw - 22, -124], [hw + 6, -94], [hw + 12, -44]], 14), a + 24, b - 66),
      k.block([-hw - 24, a + 3, -52], [hw + 24, b - 3, -44]),
      ...[1, -1].map((w) => k.cut(k.add(k.block([min(w * (hw - 4), w * (hw + 64)), a + 14, -52], [max(w * (hw - 4), w * (hw + 64)), a + 66, -42], 8), k.block([min(w * (hw - 4), w * (hw + 34)), a + 36, -46], [max(w * (hw - 4), w * (hw + 34)), a + 44, -8])), k.rod(6.6, -60, -30, { axis: 'z', u: w * (hw + 47), v: a + 40, n: 12 }))), k.rod(11, -131, -120, { axis: 'z', u: 0, v: b - 110, n: 6 }));
    // Exhaust: one pipe for each cylinder into a log, down to its flange.
    const z = deck + 26;
    const log = [k.pipe([[-hw - 62, g.at(0) - 8, z - 12], [-hw - 62, g.at(s.n - 1) + 8, z - 12]], 21, 12),
      ...row(s.n, (i) => k.pipe([[-hw * 0.95, g.at(i), z], [-hw - 38, g.at(i), z + 2], [-hw - 62, g.at(i), z - 12]], 15, 10)),
      ...row(s.n, (i) => k.block([-hw * 1.04 - 9, g.at(i) - 28, z - 24], [-hw * 1.02, g.at(i) + 28, z + 24], 8, 'x')),
      k.pipe([[-hw - 62, g.out.y, z - 12], [-hw - 66, g.out.y, z - 60], [-hw - 67, g.out.y, g.out.z + 30], [-hw - 67, g.out.y, g.out.z]].filter((p, i) => i !== 1 || !s.diesel), 23, 12),
      k.block([g.out.x - 38, g.out.y - 29, g.out.z - 9], [g.out.x + 48, g.out.y + 29, g.out.z + 1], 12, 'z')];
    const hot = k.cut(k.add(log), k.rod(18, g.out.z - 20, g.out.z + 60, { axis: 'z', u: -hw - 67, v: g.out.y, n: 12 }));
    // Inlet: plenum, runners, throttle body, rail.
    const zi = deck + 34;
    const inlet = [k.prism(round(hw + 62, zi - 34, hw + 122, zi + 34, 22), a + 14, b - 52),
      ...row(s.n, (i) => k.pipe([[hw * 0.95, g.at(i), zi - 4], [hw + 34, g.at(i), zi - 2], [hw + 72, g.at(i), zi + 4]], 17, 10)),
      k.rod(27, b - 53, b - 20, { u: hw + 92, v: zi - 2, n: 16 })];
    const rail = k.add(k.pipe([[hw + 38, a + 30, deck + 72], [hw + 38, b - 60, deck + 72]], 8, 8), ...row(s.n, (i) => k.pipe([[hw + 38, g.at(i), deck + 72], [hw + 16, g.at(i), deck + 44]], 7, 6)),
      k.pipe([[hw + 38, a + 30, deck + 72], [g.fuel[0], g.fuel[1], deck + 86]], 6, 8));
    // Belt side: crank pulley, water pump, alternator and the belt round them.
    const spots = [[0, 0, 66], [-hw * 0.2, deck * 0.86, 44], [hw + 46, deck * 0.62, 31]];
    const wheels = spots.map(([u, v, r]) => k.add(k.lathe([[9, a - 40], [r + 3, a - 40], [r + 3, a - 37], [r - 1, a - 35], [r - 1, a - 19], [r + 3, a - 17], [r + 3, a - 14], [9, a - 14]].map(([x, y]) => [x, y]), 24)))
      .map((w, i) => k.move(w, spots[i][0], 0, spots[i][1]));
    const stubs = spots.map(([u, v], i) => k.rod(i ? 12 : 22, a - 46, a + 4, { u, v, n: 12 }));
    const loop = k.keep(k.C.hull(spots.flatMap(([u, v, r]) => circle(r + 4, 22, u, v))));
    const outline = loop.toPolygons()[0].map((p) => [p[0], p[1]]);
    const belt = k.prism([outline, inset(k, outline, 5)], a - 34, a - 20);
    const alternator = k.add(k.rod(52, a + 2, a + 92, { u: spots[2][0], v: spots[2][1], n: 20 }), k.rod(44, a - 8, a + 104, { u: spots[2][0], v: spots[2][1], n: 14 }),
      k.block([hw - 4, a + 20, spots[2][1] - 58], [spots[2][0], a + 44, spots[2][1] - 38], 4, 'y'));
    const pump = k.add(k.rod(38, a - 10, a + 8, { u: spots[1][0], v: spots[1][1], n: 16 }), k.pipe([[-hw * 0.3, a - 2, deck * 0.62], [-hw - 4, a + 8, deck * 0.52], g.water[1]], 17, 10));
    const outlet = k.pipe([[hw * 0.2, b - 6, deck + 80], g.water[0]], 17, 12);
    const filter = k.rod(37, hw + 14, hw + 96, { axis: 'x', u: b - s.pitch * 1.1, v: -25, n: 16 });
    const leads = s.diesel ? row(s.n, (i) => k.pipe([[hw * 0.55, g.at(i), deck + 100], [hw * 0.95, g.at(i), deck + 118], [hw + 32, g.at(i) - 6, deck + 80]], 4, 5))
      : row(s.n, (i) => k.pipe([[0, g.at(i), deck + 134], [-hw * 0.45, g.at(i) + 5, deck + 146], [-hw * 0.92, g.at(i) * 0.8, deck + 112]], 5, 5));
    const crank = k.add(k.rod(38, b, g.flange + 5, { n: 18 }), k.rod(22.5, b, g.flange + 22, { n: 16 }));
    return [
      { solid: k.cut(k.add(...body, ...plugs), ...trough), tint: t.main }, { solid: k.cut(k.add(bell, ear), k.rod(33, b - 5, g.flange + 5, { u: g.starter[0], v: g.starter[2], n: 16 })), tint: t.alu },
      { solid: head, tint: t.head }, { solid: cam, tint: t.alu }, { solid: [cover], tint: t.cover }, { solid: sump, tint: t.sump }, { solid: hot, tint: t.hot },
      { solid: inlet, tint: t.cover }, { solid: [rail, ...heads(k, bolts, 10, b, { way: -1 })], tint: t.bolt }, { solid: filter, tint: t.lead }, { solid: [...wheels, ...stubs, crank], tint: t.turning }, { solid: belt, tint: t.belt },
      { solid: [alternator, pump, outlet], tint: t.alu }, { solid: leads, tint: t.lead },
    ];
  },
  ports(s) {
    const g = block(s);
    return {
      fuel: { type: 'fuel', pads: 1, at: g.fuel, dir: [1, 0, 0] },
      water_out: { type: 'water', pads: 1, at: g.water[0], dir: [0, 0, 1] },
      water_in: { type: 'water', pads: 1, at: g.water[1], dir: [-1, 0, 0] },
      throttle: { type: 'signal', pads: 3, at: [block(s).hw + 119, g.b - 36, g.deck + 32], dir: [1, 0, 0] },
    };
  },
  axis(s) { const g = block(s); return { at: [0, g.flange + 11, 0], d: 45, length: 22, from: g.flange, to: g.flange + 22 }; },
  mounts(s) {
    const g = block(s);
    return [
      { id: 'bell', type: 'flange', key: s.diesel ? 'SAE-3' : 'SAE-J', at: [0, g.flange, 0], dir: [0, 1, 0] },
      { id: 'crank', type: 'flange', key: 'crank-6x64', at: [0, g.flange + 22, 0], dir: [0, 1, 0] },
      { id: 'starter', type: 'flange', key: 'starter-12', at: [g.starter[0], g.b, g.starter[2]], dir: [0, -1, 0] },
      { id: 'exhaust', type: 'flange', key: 'exhaust-45', at: [-g.hw - 67, g.out.y, g.out.z - 9], dir: [0, 0, -1] },
      ...[1, -1].map((w) => ({ id: w > 0 ? 'foot_l' : 'foot_r', type: 'bolt', key: 'plate', at: [w * (g.hw + 42), g.a + 40, -52], dir: [0, 0, -1] })),
    ];
  },
  split(s) {
    const g = block(s);
    return [[[-g.hw - 26, g.a - 1, -160], [g.hw + 26, g.b + 1, 45]], [[-g.hw - 26, g.a - 1, 45], [g.hw + 26, g.b + 1, 999]],
      [[-999, g.a, 0], [-g.hw - 26, g.b, 999]], [[g.hw + 26, g.a, 0], [999, g.b, 999]], [[-999, g.b, -999], [999, 999, 999]], [[-999, -999, -999], [999, g.a, 999]]];
  },
});

// ---- starter motor: pinion towards +Y -------------------------------------------------------------

export const starter = shaped({
  tint: () => ({ main: PRESSED, nose: TINT.alu, pinion: spin(TINT.steel), post: TINT.copper }),
  build(k, s, t) {
    const [a, b] = [-s.l / 2, s.l / 2];
    const nose = k.add(k.rod(s.d / 2 - 3, b - 62, b - 34, { n: 18 }), k.block([-s.d / 2 - 16, b - 42, -26], [s.d / 2 + 16, b - 33, 26], 14, 'y'), k.rod(27, b - 34, b - 16, { n: 16 }));
    const holes = [1, -1].map((w) => k.rod(5.5, b - 60, b, { u: w * (s.d / 2 + 5), n: 8 }));
    const teeth = row(9, (i) => k.block([14, b - 18, -3.4], [20, b, 3.4])).map((x, i) => k.turn(x, 0, 40 * i, 0));
    const coil = k.add(k.rod(21, a + 14, b - 66, { v: s.d / 2 + 18, n: 14 }), k.block([-14, a + 40, s.d / 2 - 12], [14, b - 70, s.d / 2 + 6]));
    return [{ solid: [k.rod(s.d / 2, a, b - 60, { n: 22 }), k.rod(s.d / 2 + 1.5, a + 10, a + 16, { n: 22 }), coil], tint: t.main }, { solid: k.cut(nose, holes), tint: t.nose },
      { solid: [k.rod(14.5, b - 17, b, { n: 12 }), ...teeth], tint: t.pinion }, { solid: [1, -1].map((w) => k.rod(4.2, a + 2, a + 16, { u: w * 10, v: s.d / 2 + 18, n: 8 })), tint: t.post }];
  },
  ports: (s) => ({ leads: { type: 'dc', pads: 2, at: [0, -s.l / 2 + 2, s.d / 2 + 18], dir: [0, -1, 0], padsAt: [[10, -s.l / 2 + 2, s.d / 2 + 18], [-10, -s.l / 2 + 2, s.d / 2 + 18]] } }),
  axis: (s) => ({ at: [0, s.l / 2 - 8, 0], d: 29, length: 16, from: s.l / 2 - 16, to: s.l / 2 }),
  mounts: (s) => [{ id: 'face', type: 'flange', key: 'starter-12', at: [0, s.l / 2 - 33, 0], dir: [0, 1, 0] }],
});

// ---- clutch: flywheel at -Y, cover with its fingers at +Y -----------------------------------------------

export const clutch = shaped({
  tint: () => ({ main: spin(TINT.steel), cover: spin(PRESSED), disc: spin({ look: 'rubber', colour: '#6b5a48' }), hub: spin(BRIGHT) }),
  build(k, s, t) {
    const [a, b, r] = [-s.w / 2, s.w / 2, s.d / 2];
    const teeth = row(48, (i) => { const q = (2 * PI * i) / 48; const w = 0.032; return [[r + 9, q - w], [r + 14, q - w * 0.6], [r + 14, q + w * 0.6], [r + 9, q + w]].map(([x, e]) => [x * cos(e), x * sin(e)]); }).flat();
    const wheel = k.cut(k.add(k.rod(r + 4, a, a + 17, { n: 40 }), k.prism(teeth, a + 3, a + 14)), k.rod(22.6, a - 1, a + 40, { n: 20 }),
      ...spread(6, 32).map(([u, v]) => k.rod(5, a - 1, a + 20, { u, v, n: 8 })));
    const disc = k.tube(r - 9, r * 0.62, a + 17, a + 26, { n: 36 });
    const hub = k.tube(24, 10.5, a + 19, b - 6, { n: 18 });
    const web = k.tube(r * 0.63, 20, a + 20, a + 23, { n: 30 });
    const cover = k.cut(k.lathe([[r - 2, a + 17], [r + 2, a + 17], [r + 2, a + 21], [r - 10, a + 21], [r - 13, b - 24], [r - 26, b - 17], [r * 0.56, b - 17], [r * 0.56, b - 20], [r - 28, b - 20], [r - 17, b - 27], [r - 14, a + 17]], 40),
      ...row(6, (i) => { const q = (2 * PI * i) / 6; return k.turn(k.block([r - 34, b - 26, -15], [r - 8, b - 10, 15], 5, 'y'), 0, (q * 180) / PI, 0); }));
    const fingers = row(14, (i) => k.turn(k.prism(rounded([[34, -5], [r * 0.6, -9], [r * 0.6, 9], [34, 5]], 2, 2), b - 23, b - 18), 0, (360 * i) / 14, 0));
    const ringIn = k.tube(37, 30, b - 24, b - 17, { n: 24 });
    return [{ solid: [wheel, ringIn, ...fingers], tint: t.main }, { solid: [cover, ...heads(k, spread(6, r - 5, 0.52), 7, a + 21)], tint: t.cover }, { solid: disc, tint: t.disc }, { solid: [hub, web], tint: t.hub }];
  },
  axis: (s) => ({ at: [0, 0, 0], d: 21, length: s.w, from: -s.w / 2, to: s.w / 2 }),
  mounts: (s) => [{ id: 'wheel', type: 'flange', key: 'crank-6x64', at: [0, -s.w / 2, 0], dir: [0, -1, 0] }, { id: 'hub', type: 'bore', key: 'spline-21', at: [0, s.w / 2 - 6, 0], dir: [0, 1, 0] }],
});

// ---- gearbox with differential. Bell face at y = 0, looking at the engine (-Y). Its differential lies behind and below. ------

const DIFF = { x: -172, z: -46, left: 215, right: -335 };
export const gearbox = shaped({
  tint: () => ({ main: { look: 'aluminium', colour: '#9aa0a5' }, cap: { look: 'aluminium', colour: '#b9bec2' }, cup: spin(TINT.steel), tube: IRON, bolt: ZINC, plug: { look: 'abs', colour: '#23262a' } }),
  build(k, s, t) {
    // The bell bulges where the pinion of the starter comes in
    const [su, sv] = [114, 58];
    const bell = k.cut(k.add(k.lathe([[0, 0], [160, 0], [160, 12], [144, 16], [138, 84], [104, 104], [0, 104]], 36), k.rod(34, 0, 44, { u: su, v: sv, n: 20 })), k.lathe([[0, -9], [136, -9], [132, 74], [96, 94], [0, 94]], 36), k.rod(28, -9, 38, { u: su, v: sv, n: 20 }));
    const nose = k.add(k.tube(26, 12, 87, 96, { n: 16 }), k.tube(17.5, 10, 97, 108, { n: 16 }));
    const body = k.prism(rounded([[-112, -96], [70, -104], [108, -60], [104, 62], [40, 102], [-70, 96], [-122, 40]], 26), 100, 330);
    const ribs = [140, 190, 240, 290].map((y) => k.prism(rounded([[-120, -102], [76, -110], [115, -64], [111, 66], [44, 109], [-74, 103], [-130, 42]], 28), y, y + 7));
    const end = k.prism(rounded([[-96, -78], [56, -84], [92, -48], [88, 50], [32, 84], [-56, 80], [-104, 32]], 24), 330, 372);
    const diff = k.add(k.move(k.lathe([[0, 86], [92, 86], [104, 104], [104, 150], [84, 178], [52, 186], [52, 206], [0, 206]], 28), DIFF.x, 0, DIFF.z), k.block([DIFF.x, 104, -90], [-60, 184, 20], 14, 'y'));
    const fins = [0, 60, 120].map((q) => k.move(k.turn(k.block([-100, 160, -4], [100, 180, 4]), 0, q, 0), DIFF.x, 0, DIFF.z));
    const tube = k.add(k.rod(21, DIFF.right + 30, 92, { u: DIFF.x, v: DIFF.z, n: 16 }), k.rod(36, DIFF.right + 24, DIFF.right + 62, { u: DIFF.x, v: DIFF.z, n: 18 }),
      k.prism(rounded([[DIFF.x - 32, DIFF.z - 26], [DIFF.x + 80, DIFF.z - 8], [DIFF.x + 80, DIFF.z + 34], [DIFF.x - 18, DIFF.z + 32]], 12), DIFF.right + 32, DIFF.right + 46));
    const cup = (y, w) => k.cut(k.rod(44, min(y, y - w * 34), max(y, y - w * 34), { u: DIFF.x, v: DIFF.z, n: 24 }), k.rod(15.2, min(y - w * 33, y + w), max(y - w * 33, y + w), { u: DIFF.x, v: DIFF.z, n: 24 }));
    const input = k.rod(10.4, 24, 110, { n: 14 });
    const lever = k.add(k.rod(13, 96, 150, { axis: 'z', u: -20, v: 226, n: 14 }), k.block([-34, 214, 140], [62, 238, 148], 10, 'z'));
    const ears = spread(6, 151, 0.35).filter(([u, v]) => Math.hypot(u - su, v - sv) > 45);
    const bores = [k.rod(15.2, DIFF.left - 33, DIFF.left + 9, { u: DIFF.x, v: DIFF.z, n: 24 }), k.rod(15.2, DIFF.right - 9, DIFF.right + 33, { u: DIFF.x, v: DIFF.z, n: 24 })];
    const cut = k.cut(k.add(bell, body, ...ribs, diff, ...fins), k.rod(17, 60, 111, { n: 14 }), bores[0]);
    return [{ solid: [cut, nose], tint: t.main }, { solid: [end], tint: t.cap }, { solid: [cup(DIFF.left, 1), cup(DIFF.right, -1), input], tint: t.cup }, { solid: k.cut(tube, bores[1]), tint: t.tube },
      { solid: [...heads(k, ears, 10, 12), ...heads(k, spread(6, 66).map(([u, v]) => [u - 6, v]), 8, 372)], tint: t.bolt }, { solid: lever, tint: t.plug }];
  },
  axis: () => ({ at: [0, 60, 0], d: 21, length: 72, from: 24, to: 96 }),
  mounts: () => [
    { id: 'bell', type: 'flange', key: 'SAE-J', at: [0, 0, 0], dir: [0, -1, 0] },
    { id: 'input', type: 'shaft', key: 'spline-21', at: [0, 24, 0], dir: [0, -1, 0] },
    { id: 'left', type: 'bore', key: 'spline-23', at: [DIFF.x, DIFF.left, DIFF.z], dir: [0, 1, 0] },
    { id: 'right', type: 'bore', key: 'spline-23', at: [DIFF.x, DIFF.right, DIFF.z], dir: [0, -1, 0] },
    { id: 'end', type: 'bolt', key: 'plate', at: [-6, 372, 0], dir: [0, 1, 0] },
  ],
  split: () => [[[-165, -20, -165], [165, 105, 165]], [[-135, 105, -160], [135, 400, 160]], [[-400, 60, -200], [-76, 230, 90]], [[-400, -400, -200], [-76, 60, 90]]],
});

// ---- half shaft: two joints, two boots, a bar. Splines at both ends ---------------------------------------

export const halfshaft = shaped({
  tint: () => ({ main: spin(TINT.steel), cup: spin(IRON), boot: spin(RUBBER), clip: spin(BRIGHT) }),
  build(k, s, t) {
    const h = s.l / 2;
    const cup = (w) => k.move(k.turn(k.lathe([[0, 0], [30, 0], [43, 10], [45, 24], [45, 58], [0, 58]], 26), w > 0 ? 0 : 180, 0, 0), 0, w > 0 ? h - 58 : -h + 58, 0);
    // The lathe runs from y = 0 up: turned for the -Y end, moved for the +Y end so that its open side looks to the middle.
    const cups = [k.move(k.turn(k.lathe([[0, 0], [45, 0], [45, 34], [43, 48], [30, 58], [0, 58]], 26), 0, 0, 0), 0, h - 58, 0), k.move(k.turn(k.lathe([[0, 0], [45, 0], [45, 34], [43, 48], [30, 58], [0, 58]], 26), 180, 0, 0), 0, -h + 58, 0)];
    const bellows = (w) => { const p = [[0, 0]]; const n = 4; for (let i = 0; i <= n * 2; i++) { const r = 44 - (30 * i) / (n * 2); p.push([i % 2 ? r - 7 : r, (i * 62) / (n * 2)]); } p.push([0, 62]);
      const b = k.lathe(p, 24); return w > 0 ? k.move(k.turn(b, 180, 0, 0), 0, h - 57, 0) : k.move(b, 0, -h + 57, 0); };
    const spline = (w) => { const teeth = row(23, (i) => { const q = (2 * PI * i) / 23; return [[13.2, q - 0.09], [14.8, q - 0.045], [14.8, q + 0.045], [13.2, q + 0.09]].map(([r, e]) => [r * cos(e), r * sin(e)]); }).flat();
      return w > 0 ? k.prism(teeth, h - 1, h + s.spline) : k.prism(teeth, -h - 30, -h + 1); };
    return [{ solid: [k.rod(12.5, -h + 50, h - 50, { n: 14 }), spline(1), spline(-1)], tint: t.main }, { solid: cups, tint: t.cup }, { solid: [bellows(1), bellows(-1)], tint: t.boot },
      { solid: [k.rod(46, h - 60, h - 53, { n: 24 }), k.rod(46, -h + 53, -h + 60, { n: 24 })], tint: t.clip }];
  },
  axis: (s) => ({ at: [0, (s.spline - 30) / 2, 0], d: 25, length: s.l + s.spline + 30, from: -s.l / 2 - 30, to: s.l / 2 + s.spline }),
  mounts: (s) => [{ id: 'box', type: 'shaft', key: 'spline-23', at: [0, -s.l / 2, 0], dir: [0, -1, 0] }, { id: 'hub', type: 'shaft', key: 'spline-23', at: [0, s.l / 2, 0], dir: [0, 1, 0] }],
});

// ---- hub with bearing, disc and caliper. The wheel goes on at +Y ----------------------------------------------

export const carhub = shaped({
  tint: () => ({ main: IRON, disc: spin(TINT.steel), hub: spin(IRON), caliper: { look: 'aluminium', colour: '#8f9499' }, stud: spin(BRIGHT), pad: { look: 'rubber', colour: '#5a4a3c' } }),
  build(k, s, t) {
    const bore = k.rod(15.2, -100, 100, { n: 24 });
    const knuckle = k.cut(k.add(k.rod(46, -78, 26, { n: 24 }), k.prism(rounded([[-34, 0], [34, 0], [20.4, 62], [20.4, 158], [-20.4, 158], [-20.4, 62]], [2, 2, 8, 8, 8, 8]), -78, -58), k.prism(rounded([[-34, 0], [34, 0], [22, 112], [-22, 112]], 10), -60, -34),
      lug(k, { at: [0, -118], to: [0, 0], r: 24, d: 0, a: -62, b: -36 }), k.block([-124, -56, -40], [-20, -34, 44], 14, 'y'), lug(k, { at: [96, -40], to: [0, 0], r: 15, d: 12, a: -70, b: -52 })),
      bore, ...[130, 96].map((z) => k.rod(6.2, -90, -40, { u: 0, v: z, n: 10 })), k.rod(9, -80, -20, { v: -118, n: 12 }));
    const hub = k.cut(k.add(k.rod(68, 74, 86, { n: 28 }), k.rod(36, 20, 76, { n: 20 }), k.rod(27.5, 86, 97, { n: 20 })), k.rod(15.2, -100, 200, { n: 24 }));
    const nut = k.cut(k.rod(20, 88, 101, { n: 6 }), k.rod(15.2, 80, 110, { n: 24 }));
    const disc = k.cut(k.add(k.rod(s.disc / 2, 37.5, 45, { n: 40 }), k.rod(s.disc / 2, 51, 58.5, { n: 40 }), k.rod(s.disc / 2 - 34, 44, 52, { n: 24 }), k.tube(72, 30, 58, 75, { n: 28 })), k.rod(50, 30, 50, { n: 24 }), k.rod(30, 30, 90, { n: 20 }));
    const web = k.tube(s.disc / 2 - 40, 49, 51, 60, { n: 28 });
    const caliper = k.cut(k.add(k.prism(rounded([[-148, -52], [-92, -66], [-74, -40], [-74, 44], [-92, 66], [-148, 52]], 14), 20, 72), k.rod(24, 2, 24, { u: -106, v: 0, n: 18 }), k.block([-122, -36, -20], [-96, 22, 20], 6, 'y')), k.block([-140, 33, -99], [0, 63, 99]));
    const studs = spread(4, 50, PI / 4).map(([u, v]) => k.rod(6, 84, 112, { u, v, n: 8 }));
    const pads = [k.block([-128, 30, -34], [-82, 36, 34], 6, 'y'), k.block([-128, 60, -34], [-82, 66, 34], 6, 'y')];
    return [{ solid: knuckle, tint: t.main }, { solid: [disc, web], tint: t.disc }, { solid: [hub, nut], tint: t.hub }, { solid: caliper, tint: t.caliper }, { solid: studs, tint: t.stud }, { solid: pads, tint: t.pad }];
  },
  ports: () => ({ signal: { type: 'signal', pads: 3, at: [-106, 2, 0], dir: [0, -1, 0] } }),
  axis: () => ({ at: [0, 91, 0], d: 55, length: 10, from: 86, to: 96 }),
  mounts: () => [
    { id: 'wheel', type: 'flange', key: 'hub-4x100', at: [0, 86, 0], dir: [0, 1, 0] }, { id: 'shaft', type: 'bore', key: 'spline-23', at: [0, -78, 0], dir: [0, -1, 0] },
    { id: 'strut', type: 'flange', key: 'strut-12', at: [0, -78, 113], dir: [0, -1, 0] }, { id: 'ball', type: 'pin', key: 'ball-18', at: [0, -49, -142], dir: [0, 0, -1] },
  ],
  split: () => [[[-200, 30, -200], [200, 70, 200]], [[-72, 70, -72], [72, 200, 72]], [[-60, -200, -200], [60, 30, 200]], [[-200, -80, -70], [-60, 80, 70]]],
});

// ---- wheels ---------------------------------------------------------------------------------------------------

/*
 * Air tyre on a pressed rim, or solid rubber on a cast one. Street side at +Y, hub face at y = et, looking to -Y.
 * s: { r, w, rim: radius of the seat, et, pcd, studs, bore, solid, holes, rimColour }
 */
export const yardwheel = shaped({
  tint: (s) => ({ main: spin(RUBBER), rim: spin({ look: s.solid ? 'steel-scale' : 'steel-ground', colour: s.rimColour ?? '#aeb4b8' }), cap: spin({ look: 'steel-stainless', colour: '#d5d9db' }) }),
  build(k, s, t) {
    const h = s.w / 2;
    const wall = s.r - s.rim;
    const N = s.solid ? 40 : 32;
    const groove = (y, w = 4.5, d = 8) => [[s.r, y - w], [s.r - d, y - w * 0.7], [s.r - d, y + w * 0.7], [s.r, y + w]];
    let tyre; let rim;
    if (s.solid) {
      const p = [[s.rim, -h], [s.rim + wall * 0.18, -h], [s.rim + wall * 0.25, -h * 0.94], [s.rim + wall * 0.62, -h * 0.94], [s.r - 9, -h * 0.98], [s.r, -h * 0.86]];
      tyre = k.lathe([...p, ...p.map(([r, y]) => [r, -y]).reverse()], N);
      const cuts = row(18, (i) => [1, -1].map((w) => k.turn(k.block([s.r - 16, w > 0 ? h * 0.42 : -h - 5, -8], [s.r + 9, w > 0 ? h + 5 : -h * 0.42, 8]), 0, 20 * i + (w > 0 ? 0 : 10), 0))).flat();
      tyre = k.cut(tyre, cuts);
      const dish = k.lathe([[s.bore / 2, s.et], [s.pcd / 2 + 26, s.et], [s.pcd / 2 + 40, s.et - 26], [s.rim - 10, s.et - 34], [s.rim + 0.5, s.et - 34], [s.rim + 0.5, s.et - 16], [s.rim - 12, s.et - 16], [s.pcd / 2 + 48, s.et - 8], [s.pcd / 2 + 32, s.et + 18], [s.bore / 2, s.et + 18]], N);
      rim = k.add(k.tube(s.rim + 0.5, s.rim - 6, -h, h, { n: N }), dish);
    } else {
      const outer = [[s.rim + 2, -h * 0.74], [s.rim + 7, -h * 0.84], [s.rim + wall * 0.3, -h * 0.95], [s.rim + wall * 0.55, -h], [s.r - 20, -h * 0.95], [s.r - 6, -h * 0.84], [s.r - 1, -h * 0.72]];
      const inner = [[s.rim + 2, -h * 0.6], [s.rim + 12, -h * 0.74], [s.rim + wall * 0.5, -h * 0.925], [s.r - 21, -h * 0.87], [s.r - 12.5, -h * 0.58]];
      const half = [...outer, ...groove(-h * 0.36), ...groove(0)];
      const right = [...groove(h * 0.36), ...outer.map(([r, y]) => [r, -y]).reverse()];
      tyre = k.lathe([...half, ...right, ...inner.map(([r, y]) => [r, -y]), ...[...inner].reverse()], N);
      tyre = k.cut(tyre, row(14, (i) => [1, -1].map((w) => k.turn(k.block([s.r - 13, w > 0 ? h * 0.58 : -h - 5, -3], [s.r + 9, w > 0 ? h + 5 : -h * 0.58, 3]), 0, (360 * (i + (w > 0 ? 0 : 0.5))) / 14, 0))).flat());
      // Barrel with its two seats and the drop between them, the disc pressed into it.
      const p = [[s.rim + 12, -h * 0.76], [s.rim + 14, -h * 0.72], [s.rim + 3, -h * 0.68], [s.rim + 2.5, -h * 0.44], [s.rim - 13, -h * 0.34], [s.rim - 13, h * 0.12], [s.rim + 2.5, h * 0.42], [s.rim + 3, h * 0.68], [s.rim + 14, h * 0.72], [s.rim + 12, h * 0.76]];
      const barrel = k.cut(k.lathe([...p, ...[...p].reverse().map(([r, y]) => [r - 3, y * 0.985])], N), k.rod(4, 0, s.rim + 30, { axis: 'z', u: 0, v: -h * 0.56, n: 6 }));
      const R = s.rim - 12;
      const dish = k.lathe([[s.bore / 2, s.et], [s.pcd / 2 + 16, s.et], [s.pcd / 2 + 30, s.et + 12], [R * 0.74, s.et + 12], [R * 0.88, s.et - 4], [R + 0.5, s.et - 14], [R + 0.5, s.et - 9], [R * 0.9, s.et + 2], [R * 0.76, s.et + 17], [s.pcd / 2 + 28, s.et + 17], [s.pcd / 2 + 13, s.et + 5], [s.bore / 2, s.et + 5]], N);
      const vents = row(s.holes, (i) => k.turn(k.prism(round(R * 0.74, -R * 0.1, R * 0.9, R * 0.1, R * 0.06, 2), -h, h), 0, (360 * i) / s.holes, 0));
      rim = k.add(barrel, k.cut(dish, vents), k.pipe([[0, -h * 0.56, s.rim - 1], [0, -h * 0.72, s.rim - 24]], 4.6, 6));
    }
    const nuts = [k.cut(k.add(...heads(k, spread(s.studs, s.pcd / 2, PI / s.studs), s.solid ? 16 : 12, s.et + (s.solid ? 18 : 5))), ...spread(s.studs, s.pcd / 2, PI / s.studs).map(([u, v]) => k.rod(s.solid ? 8.4 : 6.4, -h, h, { u, v, n: 10 })))];
    const holes = spread(s.studs, s.pcd / 2, PI / s.studs).map(([u, v]) => k.rod(s.solid ? 9 : 6.4, -h, h, { u, v, n: 10 }));
    const cap = s.solid ? [] : [k.cut(k.rod(s.bore / 2 + 4, s.et + 3, s.et + 26, { n: 20 }), k.rod(s.bore / 2, s.et - 5, s.et + 22, { n: 20 }))];
    return [{ solid: tyre, tint: t.main }, { solid: [k.cut(rim, holes)], tint: t.rim }, { solid: [...nuts, ...cap], tint: t.cap }];
  },
  axis: (s) => ({ at: [0, s.et + 5, 0], d: s.bore, length: 10, from: s.et, to: s.et + 10 }),
  mounts: (s) => [{ id: 'hub', type: 'flange', key: s.key, at: [0, s.et, 0], dir: [0, -1, 0] }],
  hulls: (s) => [ring(28, s.r).flatMap(([x, z]) => [[x, -s.w * 0.4, z], [x, s.w * 0.4, z]]).concat(ring(20, s.r * 0.9).flatMap(([x, z]) => [[x, -s.w / 2, z], [x, s.w / 2, z]]))],
});

// ---- strut: coil spring round a damper, foot at -Y, top bearing at +Y ----------------------------------------------

export const carstrut = shaped({
  tint: () => ({ main: PRESSED, rod: slide(BRIGHT), coil: { look: 'steel-scale', colour: '#1d2023' }, top: IRON, rubber: RUBBER }),
  build(k, s, t) {
    const h = s.l / 2;
    const turns = 5.4;
    const [y0, y1] = [-h + 168, h - 26];
    const path = row(68, (i) => { const f = i / 67; const q = turns * 2 * PI * f; const e = f < 0.1 ? f * 3 : f > 0.9 ? 1 - (1 - f) * 3 : 0.3 + ((f - 0.1) / 0.8) * 0.4; return [56 * cos(q), y0 + 7 + (y1 - y0 - 14) * (f * 0.85 + e * 0.15), 56 * sin(q)]; });
    const tube = k.add(k.rod(25, -h + 4, y0 + 60, { n: 18 }), k.lathe([[24, y0 - 12], [66, y0 - 2], [70, y0 + 10], [66, y0 + 10], [62, y0 + 2], [24, y0 - 4]], 24));
    const foot = k.cut(k.add(...[1, -1].map((w) => k.block([w * 24 - 3, -h, -48], [w * 24 + 3, -h + 96, 10], 0, 'z'))), ...[30, 66].map((y) => k.rod(6.2, -60, 60, { axis: 'x', u: -h + y, v: -34, n: 10 })));
    const top = k.cut(k.add(k.lathe([[0, h - 22], [68, h - 20], [68, h - 12], [30, h], [0, h]], 24)));
    const studs = spread(3, 50, PI / 2).map(([u, v]) => k.rod(4, h - 16, h + 18, { u, v, n: 8 }));
    return [{ solid: [tube, foot], tint: t.main }, { solid: k.rod(11, y0 + 58, h - 14, { n: 12 }), tint: t.rod }, { solid: k.pipe(path, 6.6, 6), tint: t.coil }, { solid: [top, ...studs], tint: t.top }, { solid: k.rod(26, h - 62, h - 21, { n: 14 }), tint: t.rubber }];
  },
  pins: (s) => ({ base: [0, -s.l / 2 + 48, -34], tip: [0, s.l / 2, 0], along: [1, 0, 0], d: 12 }),
  mounts: (s) => [{ id: 'foot', type: 'flange', key: 'strut-12', at: [0, -s.l / 2 + 48, -34], dir: [0, 0, -1] }, { id: 'top', type: 'flange', key: 'strut-top', at: [0, s.l / 2, 0], dir: [0, 1, 0] }],
  split: (s) => [[[-99, -s.l, -99], [99, -s.l / 2 + 150, 99]], [[-99, -s.l / 2 + 150, -99], [99, s.l, 99]]],
});

// ---- subframe with two wishbones ------------------------------------------------------------------------------------

export const subframe = shaped({
  tint: () => ({ main: PRESSED, arm: { look: 'steel-scale', colour: '#3f4347' }, rubber: RUBBER, ball: BRIGHT }),
  build(k, s, t) {
    const y = 330; const [x0, x1] = [-250, 250];
    const shell = (outline, a, b, axis = 'z') => can(k, outline, a, b, s.t, { axis });
    const cross = shell(rounded([[x0 - 40, -y - 60], [x0 + 70, -y - 60], [x0 + 95, -y + 60], [x0 + 95, y - 60], [x0 + 70, y + 60], [x0 - 40, y + 60], [x0 - 20, y - 80], [x0 - 20, -y + 80]], 22), -34, 26);
    const legs = [1, -1].map((w) => shell(rounded([[x0 + 40, w * (y - 45)], [x1 + 30, w * (y - 10)], [x1 + 30, w * (y + 52)], [x0 + 40, w * (y + 56)]], 14).sort(() => 0), -26, 26));
    const bar = k.cut(k.block([x1 - 22, -y + 6, -22], [x1 + 22, y - 6, 22], 5, 'y'), k.block([x1 - 22 + s.t, -y + 7, -22 + s.t], [x1 + 22 - s.t, y - 7, 22 - s.t], 4, 'y'));
    const vents = k.add(...[1, 0, -1].map((w) => k.rod(26, -60, 60, { axis: 'z', u: x0 + 36, v: w * 130, n: 16 })), ...[1, -1].flatMap((w) => [0, 1].map((i) => k.rod(17, -60, 60, { axis: 'z', u: x0 + 210 + 130 * i, v: w * (y + 16), n: 14 }))),
      ...[60, -60].map((v) => k.rod(9, x1 - 60, x1 + 60, { axis: 'x', u: v, v: 0, n: 10 })));
    const posts = [[x0 + 20, 1], [x0 + 20, -1], [x1, 1], [x1, -1]].map(([x, w]) => k.add(k.tube(27, 9, -30, s.post, { axis: 'z', u: x, v: w * s.reach, n: 16 }), k.cut(k.block([x - 30, min(w * (y + 30), w * (s.reach + 30)), -24], [x + 30, max(w * (y + 30), w * (s.reach + 30)), 24], 8, 'y'), k.block([x - 30 + s.t, min(w * (y + 20), w * (s.reach + 30 - s.t)), -24 + s.t], [x + 30 - s.t, max(w * (y + 20), w * (s.reach + 30 - s.t)), 24 - s.t], 6, 'y'), k.rod(9, -99, 99, { axis: 'z', u: x, v: w * s.reach, n: 16 }))));
    // A wishbone is a pressed triangle: two bushes inside, a ball joint outside.
    const [bx, by] = [s.ball[0], s.ball[1]];
    const arm = (w) => {
      const o = rounded([[bx - 190, w * (y + 72)], [bx - 150, w * (y + 72)], [bx - 20, w * (by - 90)], [bx + 60, w * (y + 72)], [bx + 100, w * (y + 72)], [bx + 34, w * (by + 6)], [bx, w * (by + 34)], [bx - 34, w * (by + 6)]], 16);
      return k.add(k.prism(o, -8, 0, { axis: 'z' }), k.prism([o, inset(k, o, 7)], -26, 0, { axis: 'z' }));
    };
    const bushes = [1, -1].flatMap((w) => [bx - 170, bx + 80].map((x) => k.rod(21, x - 26, x + 26, { axis: 'x', u: w * (y + 78), v: -11, n: 16 })));
    const balls = [1, -1].flatMap((w) => [k.rod(20, -26, 12, { axis: 'z', u: bx, v: w * by, n: 16 }), k.rod(8.5, 10, s.ball[2] + 1, { axis: 'z', u: bx, v: w * by, n: 10 })]);
    return [{ solid: k.cut(k.add(cross, ...legs, bar, ...posts), vents), tint: t.main }, { solid: [arm(1), arm(-1)], tint: t.arm }, { solid: bushes, tint: t.rubber }, { solid: balls, tint: t.ball }];
  },
  mounts: (s) => [...[[-230, 1], [-230, -1], [250, 1], [250, -1]].map(([x, w], i) => ({ id: `post_${i + 1}`, type: 'bolt', key: 'plate', at: [x, w * s.reach, s.post], dir: [0, 0, 1] })),
    ...[1, -1].map((w) => ({ id: w > 0 ? 'ball_l' : 'ball_r', type: 'pin', key: 'ball-18', at: [s.ball[0], w * s.ball[1], s.ball[2]], dir: [0, 0, 1] }))],
  split: (s) => [[[-400, -395, -60], [-150, 395, 60]], [[-150, 270, -60], [400, 395, 60]], [[-150, -395, -60], [400, -270, 60]], [[200, -270, -60], [400, 270, 60]], [[-400, 395, -60], [400, 900, 60]], [[-400, -900, -60], [400, -395, 60]]],
});

// ---- tanks, cooling, exhaust, battery -----------------------------------------------------------------------------------

export const fueltank = shaped({
  tint: () => ({ main: PRESSED, strap: { look: 'steel-scale', colour: '#1c1e21' }, cap: { look: 'abs', colour: '#17181a' }, pipe: TINT.brass }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const lower = rounded([[-x, -y], [x - 60, -y], [x, -y + 70], [x, y - 70], [x - 60, y], [-x, y]], 46);
    const body = k.add(k.prism(lower, -z, -6, { axis: 'z' }), k.prism(lower, 6, z, { axis: 'z' }), k.prism(inset(k, lower, -14, 'Round'), -6, 6, { axis: 'z' }));
    const beads = [-0.45, 0, 0.45].map((f) => k.cut(k.block([-x * 0.76, y * f - 14, -z - 5], [x * 0.7, y * f + 14, z + 5], 6, 'x'), k.block([-x * 0.76 + 1.2, y * f - 12.8, -z - 3.8], [x * 0.7 - 1.2, y * f + 12.8, z + 3.8], 5, 'x')));
    const cavity = k.prism(inset(k, lower, s.t), -z + s.t, z - s.t, { axis: 'z' });
    const neck = k.rod(26, z - 30, z + 26, { axis: 'z', u: -x + 90, v: y - 90, n: 18 });
    const cap = k.add(k.rod(33, z + 24, z + 42, { axis: 'z', u: -x + 90, v: y - 90, n: 12 }), k.block([-x + 64, y - 95, z + 40], [-x + 116, y - 85, z + 50], 3, 'z'));
    const straps = [-0.5, 0.45].map((f) => k.cut(k.block([x * f - 16, -y - 15.4, -z - 6.4], [x * f + 16, y + 15.4, z + 6.4], 0), k.block([x * f - 30, -y - 13.6, -z - 4.6], [x * f + 30, y + 13.6, z + 4.6])));
    const sender = k.rod(38, z - 4, z + 9, { axis: 'z', u: 40, v: 0, n: 20 });
    const pipes = [0, 1].flatMap((i) => [k.pipe([[40, 12 - 24 * i, z + 4], [40, 12 - 24 * i, z + 20], [84, 12 - 24 * i, z + 20]], 5, 8)]);
    return [{ solid: k.cut(k.add(body, ...beads, neck), cavity, k.rod(22, 0, z + 60, { axis: 'z', u: -x + 90, v: y - 90, n: 18 })), tint: t.main }, { solid: straps, tint: t.strap }, { solid: cap, tint: t.cap }, { solid: [sender, ...pipes], tint: t.pipe }];
  },
  ports: (s) => ({ out: { type: 'fuel', pads: 1, at: [84, 12, s.h / 2 + 20], dir: [1, 0, 0] } }),
  mounts: (s) => [{ id: 'top', type: 'bolt', key: 'plate', at: [0, 0, s.h / 2 + 5], dir: [0, 0, 1] }],
  split: () => [[[-999, -999, -999], [999, 999, 118]]],
});

export const radiator = shaped({
  tint: () => ({ main: { look: 'aluminium', colour: '#8d9296' }, tank: { look: 'abs', colour: '#1d1f22' }, fan: spin({ look: 'abs', colour: '#2a2d31' }), motor: PRESSED, nipple: { look: 'abs', colour: '#1d1f22' } }),
  build(k, s, t) {
    const [y, z] = [s.w / 2, s.h / 2];
    const fins = row(26, (i) => k.block([4, -y + 52, -z + 12 + ((s.h - 24) * (i + 0.5)) / 26 - 3.2], [40, y - 52, -z + 12 + ((s.h - 24) * (i + 0.5)) / 26 + 3.2]));
    const core = k.block([12, -y + 48, -z + 6], [32, y - 48, z - 6]);
    const rails = [1, -1].map((w) => k.block([0, -y + 40, min(w * z, w * (z - 14))], [44, y - 40, max(w * z, w * (z - 14))], 3, 'y'));
    const tanks = [1, -1].map((w) => k.prism(round(-6, w > 0 ? y - 54 : -y, 48, w > 0 ? y : -y + 54, 14), -z, z, { axis: 'z' }));
    const pipes = [k.pipe([[20, y - 26, z - 60], [-52, y - 26, z - 60]], 17, 12), k.pipe([[20, -y + 26, -z + 60], [-52, -y + 26, -z + 60]], 17, 12)];
    const R = z - 34;
    const shroud = k.cut(k.block([-28, -y + 56, -z + 14], [2, y - 56, z - 14], 24, 'x'), k.rod(R + 8, -40, -6, { axis: 'x', n: 32 }), k.block([-24, -y + 62, -z + 20], [9, y - 62, z - 20], 20, 'x'));
    const arms = row(4, (i) => k.turn(k.block([-32, -7, 20], [-24, 7, R + 14]), 90 * i + 45, 0, 0));
    const blades = row(7, (i) => k.turn(k.turn(k.prism(rounded([[-3, 30], [3, 30], [3, R], [-3, R]], 1, 1), -26, 26, { axis: 'y' }), 0, 0, 24), (360 * i) / 7, 0, 0)).map((b) => k.move(b, -9, 0, 0));
    const fan = k.add(k.rod(36, -20, 0, { axis: 'x', n: 20 }), ...blades);
    const motor = k.rod(34, -70, -20, { axis: 'x', n: 18 });
    return [{ solid: [core, ...fins, ...rails], tint: t.main }, { solid: [...tanks, ...pipes, shroud, ...arms, k.block([-5, -y + 56, -z + 14], [6, y - 56, -z + 20]), k.block([-5, -y + 56, z - 20], [6, y - 56, z - 14])], tint: t.tank }, { solid: k.both(fan, k.rod(R, -40, 3, { axis: 'x', n: 32 })), tint: t.fan }, { solid: motor, tint: t.motor }];
  },
  ports: (s) => ({ in: { type: 'water', pads: 1, at: [-52, s.w / 2 - 26, s.h / 2 - 60], dir: [-1, 0, 0] }, out: { type: 'water', pads: 1, at: [-52, -s.w / 2 + 26, -s.h / 2 + 60], dir: [-1, 0, 0] },
    fan: { type: 'dc', pads: 2, at: [-70, 0, 0], dir: [-1, 0, 0], padsAt: [[-70, 6, 0], [-70, -6, 0]] } }),
  mounts: (s) => [{ id: 'foot', type: 'bolt', key: 'plate', at: [22, 0, -s.h / 2], dir: [0, 0, -1] }, { id: 'head', type: 'bolt', key: 'plate', at: [22, 0, s.h / 2], dir: [0, 0, 1] }],
});

// From the engine's flange at the origin (looking up) backwards and down, through a silencer.
export const exhaust = shaped({
  tint: () => ({ main: { look: 'steel-scale', colour: '#8a7f74' }, box: { look: 'steel-stainless', colour: '#a9a59c' }, hot: { look: 'steel-scale', colour: '#7a5a45' } }),
  build(k, s, t) {
    const Y = s.side ?? 0;
    const box0 = -s.l + 420;
    const path = [[0, 0, 0], [3, 0, -40], [3, 0, -104], [-16, 0, -s.drop + 34], [-62, 0, -s.drop], [-130, 0, -s.drop], [-130 + (box0 + 130) * 0.28, Y * 0.2, -s.drop], [-130 + (box0 + 130) * 0.7, Y * 0.82, -s.drop], [box0 + 24, Y, -s.drop], [box0, Y, -s.drop]];
    const tail = [[-s.l + 120, Y, -s.drop], [-s.l, Y, -s.drop]];
    const outer = k.add(k.pipe(path, 22.5, 14), k.pipe(tail, 22.5, 14));
    const pipe = k.cut(outer, k.pipe([[0, 0, 9], ...path.slice(1)], 20.5, 14), k.pipe([tail[0], [tail[1][0] - 9, Y, -s.drop]], 20.5, 14));
    const flange = k.cut(k.block([-48, -29, -10], [38, 29, 0], 12, 'z'), k.rod(20, -20, 9, { axis: 'z', n: 14 }), ...[1, -1].map((w) => k.rod(5, -20, 9, { axis: 'z', u: w * 32 - 4, v: 0, n: 8 })));
    const oval = (r) => Array.from({ length: 26 }, (_, i) => { const q = (2 * PI * i) / 26; return [Y + (78 + r) * cos(q), -s.drop + (50 + r) * sin(q)]; });
    const box = k.cut(k.add(k.prism(oval(0), -s.l + 90, -s.l + 430, { axis: 'x' }), k.prism(oval(4), -s.l + 86, -s.l + 98, { axis: 'x' }), k.prism(oval(4), -s.l + 422, -s.l + 434, { axis: 'x' }), k.prism(oval(3), -s.l + 254, -s.l + 266, { axis: 'x' })), k.prism(oval(-3), -s.l + 94, -s.l + 426, { axis: 'x' }));
    const clamps = [[-s.l + 436, Y], [-128, 0]].map(([x, y]) => k.add(k.tube(27, 21, x, x + 26, { axis: 'x', u: y, v: -s.drop, n: 16 }), k.block([x + 6, y - 6, -s.drop + 24], [x + 20, y + 6, -s.drop + s.drop * 0.5], 2)));
    return [{ solid: pipe, tint: t.main }, { solid: flange, tint: t.hot }, { solid: [box, ...clamps], tint: t.box }];
  },
  mounts: () => [{ id: 'flange', type: 'flange', key: 'exhaust-45', at: [0, 0, 0], dir: [0, 0, 1] }],
  split: (s) => [[[-160, -999, -s.drop - 60], [99, 999, 9]], [[-s.l + 434, -999, -999], [-160, 999, 9]], [[-s.l - 9, -999, -999], [-s.l + 434, 999, 99]]],
});

// Lead battery: case, lid, two posts, a strap to carry it. Lies flat: supply at -X as all packs here.
export const leadbattery = shaped({
  tint: () => ({ main: { look: 'abs', colour: '#1a1c1f' }, lid: { look: 'abs', colour: '#2b2f35' }, plus: { look: 'abs', colour: '#a8261d' }, post: { look: 'steel-ground', colour: '#8c9094' }, label: { look: 'vinyl', colour: '#d8b21e' } }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const low = k.add(k.block([-x + 4, -y + 4, -z], [x - 4, y - 4, z - 42], 6), k.block([-x, -y, -z], [x, y, -z + 13], 5), ...row(5, (i) => k.block([-x + 26 + i * ((s.l - 52) / 4) - 4, -y + 1, -z], [-x + 26 + i * ((s.l - 52) / 4) + 4, y - 1, z - 42])));
    const lid = k.add(k.block([-x, -y, z - 44], [x, y, z - 18], 7), k.block([-x + 34, -y + 40, z - 20], [x - 6, y - 10, z - 6], 8), ...row(3, (i) => k.rod(9, z - 8, z - 2, { axis: 'z', u: -x + 76 + 50 * i, v: 18, n: 10 })));
    const posts = [1, -1].map((w) => k.add(k.rod(8.6, z - 20, z, { axis: 'z', u: -x + 20, v: w * (y - 26), n: 12 })));
    const collar = k.tube(14, 8.6, z - 20, z - 13, { axis: 'z', u: -x + 20, v: y - 26, n: 14 });
    return [{ solid: low, tint: t.main }, { solid: lid, tint: t.lid }, { solid: posts, tint: t.post }, { solid: collar, tint: t.plus }, { solid: k.block([-x * 0.6, -y + 0.6, -z * 0.45], [x * 0.6, y - 0.6, z * 0.3], 4, 'y'), tint: t.label }];
  },
  ports: (s) => ({ out: { type: 'battery', pads: 2, at: [-s.l / 2 + 20, 0, s.h / 2], dir: [0, 0, 1], padsAt: [[-s.l / 2 + 20, s.w / 2 - 26, s.h / 2], [-s.l / 2 + 20, -s.w / 2 + 26, s.h / 2]] } }),
  mounts: (s) => [{ id: 'foot', type: 'strap', key: 'plate', at: [0, 0, -s.h / 2], dir: [0, 0, -1] }],
});
export { rect };
