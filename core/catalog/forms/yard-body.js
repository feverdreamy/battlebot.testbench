// The body of a small three-door car as sheet: one skin worked out from four curves, cut along its shut lines into door,
// bonnet, tailgate, wing and roof, each with its pressed inner frame. What stays on the car is one scrap shell with floor, rails,
// towers and seats. The scrap frames of the forklift and the digger are here too.
// Every panel stands as it does on the left side of the car (X front, Y left, Z up) round its own middle: AT says where that is.
import { TINT, circle } from '../kit.js';
import { IRON, PRESSED, ZINC, paint, shaped, round, rounded, rect, inset, curve, heads, lug } from './yard-tools.js';

const { PI, max, min, abs, sign, hypot } = Math;
const row = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const clamp = (x, a, b) => min(b, max(a, x));

// ---- the skin ------------------------------------------------------------------------------------------------------------------

export const HATCH = {
  length: 3900, tumble: 130, glass: 470, wheelbase: 2480, wheel: 310, front: 1280, rear: -1200,
  half: curve([[-1950, 700], [-1780, 800], [-900, 838], [800, 838], [1650, 800], [1950, 640]]),
  belt: curve([[-1950, 900], [-1700, 930], [200, 905, 'line'], [860, 880], [1500, 800], [1880, 690], [1950, 620]]),
  roof: curve([[-1950, 930], [-1890, 1040], [-1660, 1330, 'line'], [-1300, 1395], [-500, 1425], [170, 1375], [850, 895, 'line'], [1500, 802], [1950, 622]]),
  sill: curve([[-1950, 330], [-1600, 240], [1500, 240], [1950, 300]]),
};

// The right half of one cross section, from the middle of the floor to the middle of the roof, `d` inside the outside
function ringAt(c, x, d) {
  const w = c.half(x) - d; const belt = c.belt(x) - d; const roof = max(c.roof(x) - d, belt + 1); const sill = c.sill(x) + d;
  const g = clamp((roof - belt) / c.glass, 0, 1); const top = w - c.tumble * g - 14 * g; const crown = 16 + 10 * g;
  return [[0, sill], [w * 0.55, sill], [w - 34, sill], [w - 12, sill + 22], [w - 2, sill + 90], [w + 3, sill + (belt - sill) * 0.45], [w + 1, sill + (belt - sill) * 0.62], [w - 5, belt - 60],
    [w - 12, belt - 22], [w - 26, belt - 4], ...[0.12, 0.45, 0.78].map((t) => [w - 26 + (top - w) * t, belt - 4 + (roof - 46 * g - (belt - 4)) * t]),
    [top - 34, roof - 20 * g], [top - 78, roof - 6 * g], [top * 0.55, roof + crown * 0.55], [0, roof + crown * 0.8]];
}

/** The car as one closed solid, `d` inside its outside, between two places along X: fewer triangles than all of it. */
function skin(k, c, d, from = -9999, to = 9999, step = 52) {
  const half = c.length / 2 - d;
  const [a, b] = [max(-half, from), min(half, to)];
  const xs = [];
  const n = max(2, Math.ceil((b - a) / step));
  for (let i = 0; i <= n; i++) xs.push(a + ((b - a) * i) / n);
  if (a === -half) xs.splice(1, 0, a + 6, a + 20);
  if (b === half) xs.splice(-1, 0, b - 20, b - 6);
  const verts = []; const tris = [];
  const m = ringAt(c, 0, d).length; const all = 2 * m - 2;
  for (const x of xs) {
    // The nose and the tail are rounded off in plan over the last 60 mm.
    const e = max(0, 1 - (half - abs(x)) / 60); const s = 1 - 0.05 * e * e;
    const r = ringAt(c, x, d).map(([y, z]) => [y * s, z]);
    for (let i = 0; i < m; i++) verts.push(x, r[i][0], r[i][1]);
    for (let i = m - 2; i > 0; i--) verts.push(x, -r[i][0], r[i][1]);
  }
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < all; j++) {
    const [p, q] = [i * all + j, i * all + ((j + 1) % all)];
    tris.push(p, p + all, q, q, p + all, q + all);
  }
  for (const [i, turn] of [[0, true], [xs.length - 1, false]]) {
    const o = i * all; const mid = verts.length / 3; let z = 0;
    for (let j = 0; j < all; j++) z += verts[(o + j) * 3 + 2] / all;
    verts.push(xs[i], 0, z);
    for (let j = 0; j < all; j++) { const [p, q] = [o + j, o + ((j + 1) % all)]; tris.push(...(turn ? [mid, p, q] : [mid, q, p])); }
  }
  let solid = k.mesh(verts, tris);
  if (solid.volume() < 0) { for (let t = 0; t < tris.length; t += 3) [tris[t + 1], tris[t + 2]] = [tris[t + 2], tris[t + 1]]; solid = k.mesh(verts, tris); }
  return solid;
}
const sheet = (k, c, d, t, a, b, step) => k.cut(skin(k, c, d, a, b, step), skin(k, c, d + t, a - 30, b + 30, step));
const arches = (k, c, grow = 0) => [c.front, c.rear].map((x) => k.rod(c.wheel + 48 + grow, -1300, 1300, { u: x, v: c.wheel, n: 40 }));

const T = 3;                                    // sheet is drawn 3 mm thick, weighed as thin as it is (shape.sheet)
const GLASS = { look: 'polycarbonate', colour: '#7f979c' };
const INNER = { look: 'steel-scale', colour: '#4a4d50' };
const car = (s) => ({ main: paint(s.colour ?? '#9c3b2e'), inner: INNER, glass: GLASS, trim: { look: 'abs', colour: '#1f2124' }, bright: ZINC, seal: { look: 'rubber', colour: '#17181a' } });

// Side view outlines (x, z): door, its window, the window behind it
const DOOR = rounded([[-352, 292], [842, 292], [905, 600], [735, 905], [214, 1350], [-330, 1384], [-352, 900]], [30, 40, 60, 40, 46, 40, 10], 4);
const PANE = rounded([[-272, 948], [596, 930], [196, 1290], [-268, 1318]], [26, 30, 40, 26], 4);
const REAR = rounded([[-424, 952], [-1010, 966], [-1110, 1120], [-1010, 1310], [-424, 1328]], [24, 40, 60, 50, 24], 4);
// It ends in front of the pillar: further back the skin climbs to the windscreen
const WING = rounded([[912, 300], [912, 640], [850, 742], [850, 905], [1620, 905], [1660, 560], [1660, 300]], 0);
const AT = { door: [276, 780, 838], bonnet: [1376, 0, 800], tailgate: [-1800, 0, 1030], wing: [1250, 770, 640], roof: [-600, 0, 1395] };
export const PANEL_AT = AT;
const BONNET = [[876, -640], [1290, -652], [1800, -590], [1862, -430], [1880, 0], [1862, 430], [1800, 590], [1290, 652], [876, 640]];
const GATE = [[-2050, 640], [-1880, 640], [-1500, 1340], [-1560, 1470], [-2050, 1470]];
const ROOF = [-1476, 150, 560];

const home = (k, list, at) => list.map((p) => ({ ...p, solid: (Array.isArray(p.solid) ? p.solid : [p.solid]).map((s) => k.move(s, ...at.map((v) => -v))) }));

// ---- panels ------------------------------------------------------------------------------------------------------------------------

export const door = shaped({
  tint: car,
  build(k, s, t) {
    const c = HATCH; const [a, b] = [-420, 980];
    const gapped = inset(k, DOOR, 4);
    // Only as deep as the side of the car: from 400 on, the windscreen of the inner sheets came along as a tongue of 30 cm at the front post.
    const side = (o, y0 = null, y1 = 1000) => (y0 !== null ? k.prism(o, y0, y1) : k.add(k.prism(o, 680, y1), k.both(k.prism(o, 630, y1), k.block([-999, 600, 1240], [999, 1001, 1500]))));
    const outer = k.both(sheet(k, c, 0, T, a, b), side(gapped));
    // The inside: a pressed pan 46 mm in, a band round the edge that joins the two, openings for hand and window winder.
    const pan = k.both(sheet(k, c, 46, T, a, b), side(inset(k, gapped, 9)));
    const band = k.both(k.cut(skin(k, c, 1, a, b), skin(k, c, 49, a - 30, b + 30)), k.cut(side(inset(k, gapped, 7)), side(inset(k, gapped, 7 + T))));
    const well = inset(k, PANE, -26);
    const round1 = k.both(k.cut(skin(k, c, 10, a, b), skin(k, c, 49, a - 30, b + 30)), k.cut(side(well), side(inset(k, PANE, -26 + T))));
    const holes = [side(round(-250, 420, 60, 760, 60)), side(round(130, 400, 520, 620, 60)), side(round(120, 690, 460, 800, 40)), side(round(600, 420, 760, 700, 40))];
    const frame = k.add(k.cut(outer, side(PANE)), k.cut(pan, side(well), ...holes.map((h) => k.both(h, side(rect(-999, 0, 999, 1500), 400, 1000)))), band, round1);
    const beam = k.pipe([[-340.5, c.half(-330) - 28, 560], [872, c.half(870) - 28, 500]], 14, 8);
    const pane = k.both(sheet(k, c, 14, 4, a, b), side(inset(k, PANE, -12)));
    const rub = k.both(sheet(k, c, -5, 8, a, b), side(round(-346, 508, 850, 548, 8, 2)));
    const seal = k.both(sheet(k, c, -2, 17, a, b), k.cut(side(inset(k, PANE, -9)), side(inset(k, PANE, 3))));
    const y = c.half(-240) - 2;
    const handle = k.add(k.block([-316, y - 2, 806], [-190, y + 13, 838], 6, 'x'), k.rod(8, y - 2, y + 7, { u: -158, v: 822, n: 12 }));
    const hinges = [[420, 846], [700, 822]].map(([z, x0]) => k.block([x0, c.half(880) - 74, z - 26], [918, c.half(880) - 40, z + 26], 5));
    const latch = k.block([-354, c.half(-330) - 60, 740], [-338, c.half(-330) - 26, 800], 3);
    return home(k, [{ solid: frame, tint: t.main }, { solid: beam, tint: t.inner }, { solid: pane, tint: t.glass }, { solid: [rub, handle], tint: t.trim }, { solid: seal, tint: t.seal }, { solid: [...hinges, latch], tint: t.bright }], AT.door);
  },
  mounts: () => [...[420, 700].map((z, i) => ({ id: `hinge_${i + 1}`, type: 'bolt', key: 'door-hinge', at: [918 - 276, HATCH.half(880) - 57 - 780, z - 838], dir: [1, 0, 0] })), { id: 'latch', type: 'bolt', key: 'plate', at: [-354 - 276, HATCH.half(-330) - 43 - 780, 770 - 838], dir: [-1, 0, 0] }],
  split: () => { const o = AT.door; return [[[-999, -999, -999], [999, 999, 930 - o[2]]], [[-999, -999, 1312 - o[2]], [999, 999, 999]], [[-999, -999, 930 - o[2]], [-262 - o[0], 999, 1312 - o[2]]], [[190 - o[0], -999, 930 - o[2]], [420 - o[0], 999, 1312 - o[2]]], [[420 - o[0], -999, 930 - o[2]], [999, 999, 1312 - o[2]]]]; },
});

const panelOf = (k, c, o, a, b, depth, g = 4) => {
  const out = inset(k, o, g);
  const hold = k.prism(out, 500, 1000, { axis: 'z' });
  const top = k.both(sheet(k, c, 0, T, a, b), hold);
  const under = k.both(sheet(k, c, depth, T, a, b), k.prism(inset(k, out, 8), 500, 1000, { axis: 'z' }));
  const band = k.both(k.cut(skin(k, c, 1, a, b), skin(k, c, depth + T, a - 30, b + 30)), k.cut(k.prism(inset(k, out, 6), 500, 1000, { axis: 'z' }), k.prism(inset(k, out, 6 + T), 500, 1000, { axis: 'z' })));
  return { top, under, band, hold };
};
export const bonnet = shaped({
  tint: car,
  build(k, s, t) {
    const c = HATCH; const [a, b] = [860, 1900];
    const { top, under, band } = panelOf(k, c, BONNET, a, b, 26);
    // The frame underneath is one pressing with windows: rays from the lock to the hinges.
    const windows = [[[960, -90], [960, -520], [1240, -540], [1560, -120]], [[960, 90], [960, 520], [1240, 540], [1560, 120]], [[1340, -545], [1700, -505], [1760, -330], [1640, -130]], [[1340, 545], [1700, 505], [1760, 330], [1640, 130]], [[960, -40], [960, 40], [1480, 40], [1480, -40]]];
    const frame = k.cut(under, windows.map((o) => k.prism(rounded(o, 34, 4), 400, 1100, { axis: 'z' })));
    const bulge = (z) => z;
    const lock = k.add(k.rod(6, c.belt(1800) - 90, c.belt(1800) - 20, { axis: 'z', u: 1800, v: 0, n: 10 }), k.block([1770, -30, c.belt(1800) - 40], [1830, 30, c.belt(1800) - 26], 5));
    const hinges = [1, -1].map((w) => k.block([880, w * 560 - 18, bulge(c.belt(900)) - 40], [960, w * 560 + 18, bulge(c.belt(900)) - 26], 4));
    return home(k, [{ solid: [top, band], tint: t.main }, { solid: frame, tint: t.main }, { solid: [lock, ...hinges], tint: t.bright }], AT.bonnet);
  },
  mounts: () => [...[1, -1].map((w) => ({ id: w > 0 ? 'hinge_l' : 'hinge_r', type: 'bolt', key: 'bonnet-hinge', at: [920 - 1376, w * 560, HATCH.belt(900) - 40 - 800], dir: [0, 0, -1] })), { id: 'latch', type: 'bolt', key: 'plate', at: [1800 - 1376, 0, HATCH.belt(1800) - 90 - 800], dir: [0, 0, -1] }],
  split: () => [[[-999, -999, -999], [-160, 999, 999]], [[-160, -999, -999], [180, 999, 999]], [[180, -999, -999], [999, 999, 999]]],
});

export const roofpanel = shaped({
  tint: car,
  build(k, s, t) {
    const c = HATCH; const [x0, x1, y] = ROOF;
    const o = round(x0, -y, x1, y, 60, 5);
    const cut = k.prism(inset(k, o, 1), 1200, 1600, { axis: 'z' });
    const top = k.both(sheet(k, c, 0, T, x0 - 40, x1 + 40), cut);
    const lip = k.both(k.cut(skin(k, c, 1, x0 - 40, x1 + 40), skin(k, c, 16, x0 - 70, x1 + 70)), k.cut(cut, k.prism(inset(k, o, 1 + T), 1190, 1610, { axis: 'z' })));
    const bows = [-1080, -660, -240].map((x) => k.both(k.cut(skin(k, c, 2, x0 - 40, x1 + 40), skin(k, c, 24, x0 - 70, x1 + 70)), k.cut(k.block([x - 40, -y + 6, 1200], [x + 40, y - 6, 1600]), k.block([x - 40 + T, -y, 1200], [x + 40 - T, y, 1600]))));
    const feet = [-1080, -660, -240].map((x) => k.both(sheet(k, c, 21, T, x0 - 40, x1 + 40), k.block([x - 40, -y + 6, 1200], [x + 40, y - 6, 1600])));
    const drip = [1, -1].map((w) => k.both(sheet(k, c, -3, 5, x0 - 40, x1 + 40), k.block([x0 + 30, w > 0 ? y - 34 : -y + 22, 1200], [x1 - 30, w > 0 ? y - 22 : -y + 34, 1600])));
    return home(k, [{ solid: [top, lip], tint: t.main }, { solid: [...bows, ...feet], tint: t.inner }, { solid: drip, tint: t.seal }], AT.roof);
  },
  mounts: () => [{ id: 'edge', type: 'weld', key: 'cut-end', at: [0, 0, HATCH.roof(-600) - 1395 - 6], dir: [0, 0, -1] }],
  split: () => [[[-999, -999, -99], [-280, 999, 99]], [[-280, -999, -99], [280, 999, 99]], [[280, -999, -99], [999, 999, 99]]],
});

export const wing = shaped({
  tint: car,
  build(k, s, t) {
    const c = HATCH; const [a, b] = [700, 1720];
    const out = inset(k, WING, 4);
    const hold = k.both(k.prism(out, 520, 1000), k.add(k.block([600, 520, 200], [1800, 1000, 700]), k.prism([[600, 648], [1290, 660], [1800, 596], [1800, 1000], [600, 1000]], 600, 1000, { axis: 'z' })));
    const arch = k.rod(c.wheel + 48, 300, 1300, { u: c.front, v: c.wheel, n: 48 });
    const face = k.both(k.cut(sheet(k, c, 0, T, a, b), arch), hold);
    // Rolled lip round the wheel, a flange along the bonnet with its bolts.
    const lipR = k.cut(k.rod(c.wheel + 58, 700, 846, { u: c.front, v: c.wheel, n: 48 }), k.rod(c.wheel + 46, 690, 860, { u: c.front, v: c.wheel, n: 48 }));
    const lip = k.both(k.both(k.cut(skin(k, c, -4, a, b), skin(k, c, 26, a - 30, b + 30)), lipR), k.prism(inset(k, WING, 6), 520, 1000));
    const flange = k.both(k.cut(skin(k, c, 2, a, b), skin(k, c, 30, a - 30, b + 30)), k.prism([[852, 654], [1290, 664], [1650, 624], [1650, 628], [1290, 668], [852, 658]].map(([x, y]) => [x, y]), 640, 1000, { axis: 'z' }));
    const lamp = k.rod(26, 700, 1000, { u: 960, v: 720, n: 20 });
    const rep = k.both(sheet(k, c, -4, 8, a, b), k.rod(26, 700, 1000, { u: 960, v: 720, n: 20 }));
    const edge = (x) => (x < 1290 ? 652 + ((x - 770) / 520) * 12 : 664 - ((x - 1290) / 360) * 40);
    const bolts = [880, 1060, 1250, 1450, 1610].map((x) => k.rod(7, edge(x) - 10, edge(x) + 2, { u: x, v: c.belt(x) - 22, n: 6 }));
    return home(k, [{ solid: k.add(k.cut(face, lamp), lip, flange, ...bolts.map((b1) => b1)), tint: t.main }, { solid: rep, tint: { ...t.trim } }], AT.wing);
  },
  mounts: () => [{ id: 'rail', type: 'bolt', key: 'plate', at: [0, 640 - 770, 800 - 640], dir: [0, -1, 0] }],
  split: () => { const o = AT.wing; return [[[-999, -999, 660 - o[2]], [30, 999, 999]], [[30, -999, 660 - o[2]], [999, 999, 999]], [[-999, -999, -999], [960 - o[0], 999, 660 - o[2]]], [[1600 - o[0], -999, -999], [999, 999, 660 - o[2]]]]; },
});

export const tailgate = shaped({
  tint: car,
  build(k, s, t) {
    const c = HATCH; const [a, b] = [-2000, -1440];
    const hold = (g) => k.both(k.prism(inset(k, GATE, g), -636 + g, 636 - g), k.block([-2100, -636 + g, 600], [0, 636 - g, 1500], 70, 'x'));
    const outer = k.both(sheet(k, c, 0, T, a, b, 36), hold(4));
    const pan = k.both(sheet(k, c, 40, T, a, b, 36), hold(12));
    const band = k.both(k.cut(skin(k, c, 1, a, b, 36), skin(k, c, 40 + T, a - 30, b + 30, 36)), k.cut(hold(10), hold(10 + T)));
    const glassO = [[-2100, 1006], [-1700, 1006], [-1560, 1306], [-2100, 1306]];
    const win = (g) => k.both(k.prism(inset(k, glassO, g), -556 + g, 556 - g), k.block([-2100, -556 + g, 900], [0, 556 - g, 1400], 60, 'x'));
    const wellBand = k.both(k.cut(skin(k, c, 6, a, b, 36), skin(k, c, 40 + T, a - 30, b + 30, 36)), k.cut(win(-22), win(-22 + T)));
    const pane = k.both(sheet(k, c, 12, 4, a, b, 36), win(-14));
    const seal = k.both(sheet(k, c, -2, 15, a, b, 36), k.cut(win(-10), win(4)));
    const holes = [1, 0, -1].map((w) => k.prism(round(w * 330 - 110, 700, w * 330 + 110, 860, 40), -2100, -1000, { axis: 'x' }));
    const inHold = k.cut(k.cut(pan, win(-22)), ...holes.map((h) => k.cut(h, skin(k, c, 30, a - 40, b + 40, 36))), ...holes.map((h) => k.both(h, skin(k, c, 36, a - 40, b + 40, 36))));
    const x = -1950 + 6;
    const plate = k.block([x - 12, -170, 730], [x + 14, 170, 840], 10, 'x');
    const grip = k.add(k.block([x - 16, -110, 856], [x + 10, 110, 880], 6, 'y'), k.rod(12, x - 12, x + 10, { axis: 'x', u: 150, v: 868, n: 14 }));
    const wiper = k.pipe([[-1888, 0, 1016], [-1850, 200, 1080], [-1822, 330, 1140]], 6, 6);
    const hinges = [1, -1].map((w) => k.block([-1540, w * 470 - 24, 1322], [-1486, w * 470 + 24, 1336], 4));
    return home(k, [{ solid: [k.cut(outer, win(0)), inHold, band, wellBand], tint: t.main }, { solid: pane, tint: t.glass }, { solid: seal, tint: t.seal }, { solid: [grip, wiper], tint: t.trim }, { solid: k.both(plate, k.block([x - 12, -200, 700], [x + 14, 200, 900])), tint: t.inner }, { solid: hinges, tint: t.bright }], AT.tailgate);
  },
  mounts: () => [1, -1].map((w) => ({ id: w > 0 ? 'hinge_l' : 'hinge_r', type: 'bolt', key: 'bonnet-hinge', at: [-1486 + 1800, w * 470, 1329 - 1030], dir: [1, 0, 0] })),
  split: () => { const o = AT.tailgate; return [[[-999, -999, -999], [999, 999, 985 - o[2]]], [[-999, -999, 1330 - o[2]], [999, 999, 999]], [[-999, 530, 985 - o[2]], [999, 999, 1330 - o[2]]], [[-999, -999, 985 - o[2]], [999, -530, 1330 - o[2]]]]; },
});

// ---- scrap: what is left standing when everything has been taken off ---------------------------------------------------------------------

export const carshell = shaped({
  tint: (s) => ({ ...car(s), bumper: { look: 'abs', colour: '#3b3f45' }, lamp: { look: 'polycarbonate', colour: '#e9eeec' }, red: { look: 'polycarbonate', colour: '#b3261e' }, floor: paint('#54575a'), seat: { look: 'foam', colour: '#2f3338' } }),
  build(k, s, t) {
    const c = HATCH; const W = 1300;
    const wheelroom = (r, y0) => [1, -1].map((w) => k.rod(c.wheel + r, min(w * y0, w * 900), max(w * y0, w * 900), { u: c.rear, v: c.wheel, n: 36 }));
    const all = k.cut(sheet(k, c, 0, T, -9999, 9999, 60), arches(k, c), k.block([-1840, -690, 180], [1850, 690, 259]));   // open below: floor and engine bay close it
    const doors = [1, -1].map((w) => k.prism(DOOR, w > 0 ? 400 : -1000, w > 0 ? 1000 : -400));
    // Where the doors are as thick as they are: glass, dash and sills keep out of it
    const room = k.cut(k.add(...doors), skin(k, c, 51, -420, 980));
    const bon = k.both(k.prism(BONNET, 640, 1000, { axis: 'z' }), k.block([860, -700, 640], [1890, 700, 1000]));
    const gate = k.both(k.prism(GATE, -640, 640), k.block([-2100, -640, 600], [0, 640, 1500]));
    const wings = [1, -1].map((w) => k.both(k.prism(WING, w > 0 ? 480 : -1000, w > 0 ? 1000 : -480), k.add(k.block([600, w > 0 ? 480 : -1000, 200], [1800, w > 0 ? 1000 : -480, 700]), k.prism([[600, w * 644], [1290, w * 656], [1800, w * 592], [1800, w * 1000], [600, w * 1000]], 600, 1000, { axis: 'z' }))));
    const roof = k.prism(round(ROOF[0], -ROOF[2], ROOF[1], ROOF[2], 60, 5), 1200, 1600, { axis: 'z' });
    const pane = (g) => k.both(k.prism([[232 - 60 - g * 0.8, 1331 - 85 + g * 0.6], [790 - 60 + g * 0.8, 937 - 85 - g * 0.6], [790 + 60 + g * 0.8, 937 + 85 - g * 0.6], [232 + 60 - g * 0.8, 1331 + 85 + g * 0.6]], -900, 900), k.prism([[150 - g, -505 - g], [800, -640 - g], [900 + g, -640 - g], [900 + g, 640 + g], [800, 640 + g], [150 - g, 505 + g]], 700, 1600, { axis: 'z' }));
    const screen = pane(0); const rearPanes = k.prism(REAR, -W, W);
    const nose = k.block([1665, -W, 150], [2100, W, 575]); const tail = k.block([-2100, -W, 150], [-1700, W, 575]); const under = k.block([-1840, -540, 150], [-1690, 540, 420]);     // the tank hangs there
    const lamps = (g) => [1, -1].map((w) => k.block([1560 - g, min(w * (440 - g), w * (770 + g)), 598 - g], [2000, max(w * (440 - g), w * (770 + g)), 716 + g], 30, 'x'));
    const tails = (g) => [1, -1].map((w) => k.block([-2000, min(w * (650 - g), w * 900), 740 - g], [-1790 + g, max(w * (650 - g), w * 900), 960 + g], 20, 'x'));
    const lampBox = lamps(0); const tailBox = tails(0);
    const body = k.cut(all, ...doors, bon, gate, ...wings, roof, screen, rearPanes, nose, tail, ...lampBox, ...tailBox);
    const grille = k.block([1800, -380, 330], [2100, 380, 470], 30, 'x');
    const bumpers = [k.cut(k.both(k.cut(sheet(k, c, -6, 14, 1600, 9999, 40), arches(k, c)), nose), grille), k.cut(k.both(k.cut(sheet(k, c, -6, 14, -9999, -1600, 40), arches(k, c)), tail), under)];
    const bars = row(4, (i) => k.both(k.cut(skin(k, c, 4, 1700, 9999, 40), skin(k, c, 18, 1650, 9999, 40)), k.block([1700, -385, 345 + i * 34], [2100, 385, 357 + i * 34])));
    const thin = sheet(k, c, 2.4, 5, -9999, 9999, 60);                 // glass sits in a rebate behind the edge of the sheet
    const glass = k.cut(k.both(thin, k.add(k.prism(inset(k, REAR, -10), -W, W), pane(10))), room);
    // Under the skin: floor with its tunnel, sills, rails, towers, bulkhead, tray for the battery, wheel wells.
    const floor = k.cut(k.add(k.block([-1840, -690, 262], [830, 690, 270]), k.cut(k.block([-1000, -110, 262], [830, 110, 392], 40, 'x'), k.block([-1010, -102, 200], [840, 102, 384], 36, 'x')), k.block([-1840, -540, 262], [-1010, 540, 420], 40)), k.block([-1832, -532, 200], [-1018, 532, 412], 36), k.block([-1010, -102, 200], [840, 102, 384], 36, 'x'), ...wheelroom(50, 541));
    const sills = [1, -1].map((w) => k.add(k.cut(k.block([-840, min(w * 690, w * 752), 262], [880, max(w * 690, w * 752), 380], 18, 'x'), k.block([-860, min(w * 696, w * 746), 268], [900, max(w * 696, w * 746), 374], 14, 'x')), k.both(k.block([-840, min(w * 684, w * 835), 258], [880, max(w * 684, w * 835), 264]), skin(k, c, 1, -900, 950))));
    // What the doors hang on: a post behind each front wheel
    const hang = [1, -1].map((w) => k.add(k.block([846, min(w * 744, w * 752), 264], [926, max(w * 744, w * 752), 760]), k.block([918, min(w * 744, w * 800), 270], [926, max(w * 744, w * 800), 760])));
    const rails = [1, -1].map((w) => k.cut(k.block([850, min(w * 454, w * 516), 424], [1846, max(w * 454, w * 516), 524], 6, 'x'), k.block([840, min(w * 458, w * 512), 428], [1856, max(w * 458, w * 512), 520], 4, 'x')));
    const rises = [1, -1].map((w) => k.block([826, min(w * 454, w * 516), 262], [872, max(w * 454, w * 516), 524]));
    const towers = [1, -1].map((w) => k.add(k.block([1190, min(w * 462, w * 650), 770], [1370, max(w * 462, w * 650), 776], 14), k.block([1190, min(w * 462, w * 470), 520], [1370, max(w * 462, w * 470), 774]), ...[1190, 1364].map((x) => k.prism([[w * 466, 520], [w * 530, 520], [w * 640, 771], [w * 466, 771]], x, x + 6, { axis: 'x' }))));
    const front = [k.block([1838, -540, 262], [1862, 540, 300]), k.block([1838, -540, 640], [1862, 540, 664]), ...[1, -1].map((w) => k.block([1838, min(w * 508, w * 548), 262], [1862, max(w * 508, w * 548), 664]))];
    const bulk = k.both(k.block([842, -752, 262], [850, 752, 900]), skin(k, c, 1, 700, 1000));
    const tray = k.add(k.block([1388, 408, 540], [1640, 588, 546]), k.block([1490, 474, 518], [1550, 512, 544]));
    const wells = [1, -1].map((w) => k.both(k.cut(k.rod(c.wheel + 52, min(w * 536, w * 838), max(w * 536, w * 838), { u: c.rear, v: c.wheel, n: 36 }), k.rod(c.wheel + 48, min(w * 540, w * 900), max(w * 540, w * 900), { u: c.rear, v: c.wheel, n: 36 })), k.block([-1700, -900, 262], [-700, 900, 1000]), skin(k, c, 1, -1720, -700)));
    const beam = [k.cut(k.block([-1250, -581, 268 + 20], [-1150, 581, 350], 10, 'y'), k.block([-1244, -999, 294], [-1156, 999, 344], 6, 'y')), ...[1, -1].map((w) => k.block([-1250, min(w * 480, w * 540), 340], [-1150, max(w * 480, w * 540), 440]))];
    // Two brackets on the bulkhead carry the hinges of the bonnet
    const brackets = [1, -1].map((w) => k.block([846, w * 560 - 16, c.belt(900) - 46], [956, w * 560 + 16, c.belt(900) - 40]));
    // Behind the roof the tailgate has its hinges
    const header = k.both(k.block([-1486, -600, 1316], [-1478, 600, 1450]), skin(k, c, 1, -1560, -1400));
    // What the engine, the gearbox and the tank hang on
    const seats1 = [...[1, -1].map((w) => { const x = 1450 + w * 104; return k.add(k.block([x - 22, -455, 295], [x + 22, -240, 303]), k.block([x - 22, -455, 295], [x + 22, -446, 440])); }), k.block([1400, 439, 322], [1488, 458, 470]), ...[-155, 139.5].map((y) => k.block([-1790, y - 15, 363.4], [-1330, y + 15, 414]))];
    const dash = k.both(k.prism(rounded([[600, 720], [845, 720], [845, 905], [700, 915], [600, 860]], [30, 5, 10, 50, 30]), -760, 760), skin(k, c, 53, 500, 900));
    const wheel = k.add(k.lathe(row(10, (i) => [178 + 13 * Math.cos((2 * PI * i) / 10), 13 * Math.sin((2 * PI * i) / 10)]), 28), k.block([-176, -6, -16], [176, 6, 16], 5, 'y'), k.rod(26, -150, 8, { n: 14 }));
    const steer = k.move(k.turn(wheel, 90, -62, 0), 520, 360, 850);
    const seat = (y, x) => { const cush = k.prism(rounded([[x - 240, 380], [x + 250, 420], [x + 250, 510], [x - 200, 470]], [30, 30, 40, 20]), y - 230, y + 230); const back = k.prism(rounded([[x - 260, 440], [x - 140, 460], [x - 270, 1010], [x - 370, 1000]], [30, 30, 40, 40]), y - 225, y + 225); const head = k.prism(rounded([[x - 300, 1030], [x - 370, 1020], [x - 385, 1170], [x - 315, 1180]], 24), y - 120, y + 120); return k.add(cush, back, head, k.block([x - 200, y - 200, 268], [x + 200, y + 200, 400]), k.block([x - 352, y - 60, 990], [x - 330, y + 60, 1050])); };
    const seats = [seat(350, 0), seat(-350, 0), k.cut(k.add(k.prism(rounded([[-1000, 268], [-560, 268], [-560, 520], [-1000, 480]], 30), -560, 560), k.prism(rounded([[-1040, 470], [-920, 470], [-1050, 950], [-1160, 940]], 30), -560, 560)), ...wheelroom(53, 535))];
    const clip = skin(k, c, 6, -9999, 9999, 60);
    return [{ solid: body, tint: t.main }, { solid: bumpers, tint: t.bumper }, { solid: bars, tint: t.trim }, { solid: glass, tint: t.glass }, { solid: k.cut(k.both(thin, k.add(...lamps(8))), bon), tint: t.lamp }, { solid: k.both(thin, k.add(...tails(8))), tint: t.red },
      { solid: [floor, ...sills, ...hang, ...rails, ...rises, ...towers, ...front, bulk, tray, ...wells, ...beam, header, ...brackets, ...seats1].map((x) => x), tint: t.floor }, { solid: [dash, k.both(steer, clip)], tint: t.trim }, { solid: seats, tint: t.seat }];
  },
  split: () => [[[-1950, -900, 200], [900, 900, 430]], [[-1950, -900, 430], [-1500, 900, 1000]], [[900, -900, 200], [1950, -450, 830]], [[900, 450, 200], [1950, 900, 830]], [[-1500, -900, 1300], [200, 900, 1500]]],
});

// Forklift without what it is made of: side plates, floor, the box for the battery, counterweight, seat, wheel and column
export const liftframe = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#c8641c'), weight: paint('#2a2c30'), floor: paint('#3a3d41'), seat: { look: 'foam', colour: '#1d1f22' }, trim: { look: 'abs', colour: '#17181a' }, bright: ZINC }),
  build(k, s, t) {
    const axleroom = [1, -1].map((w) => k.rod(290, min(w * 340, w * 700), max(w * 340, w * 700), { u: -930, v: 265, n: 40 }));
    const sides = [1, -1].map((w) => k.cut(k.prism(rounded([[470, 130], [470, 560], [330, 620], [-900, 620], [-900, 130]], [20, 60, 40, 10, 10], 4), min(w * 384, w * 396), max(w * 384, w * 396)), ...axleroom));
    const front = k.block([452, -396, 130], [470, 396, 520]);
    const cross = [k.block([452, -414, 89], [812, 414, 107]), k.block([446, -396, 89], [470, 396, 142]), k.cut(k.block([-900, -384, 130], [452, 384, 142]), ...axleroom)];
    const cheeks = [1, -1].map((w) => k.prism(rounded([[452, 100], [780, 100], [780, 200], [700, 520], [452, 520]], [2, 20, 40, 40, 2], 4), min(w * 34, w * 46), max(w * 34, w * 46)));
    const mastFeet = [1, -1].map((w) => k.add(lug(k, { at: [905, 190], to: [790, 190], r: 36, d: 41, a: min(w * 290, w * 312), b: max(w * 290, w * 312) }), k.prism([[776, 100], [812, 100], [846, 158], [846, 222], [776, 222]], min(w * 290, w * 312), max(w * 290, w * 312)), k.rod(20, min(w * 284, w * 344), max(w * 284, w * 344), { u: 905, v: 190, n: 20 }), k.tube(30, 19, min(w * 284, w * 290), max(w * 284, w * 290), { u: 905, v: 190, n: 20 })));
    const box = [k.block([-420, -384, 142], [-408, 384, 610]), k.block([-36, -384, 142], [-24, 384, 610])];
    const hood = k.cut(k.block([-430, -396, 618], [330, 396, 632], 14), k.block([-420, -384, 600], [-20, 384, 640]));
    const deck = k.block([-20, -384, 608], [330, 384, 620]);
    const foot = k.block([330, -384, 300], [452, 384, 312]);
    const dash = k.prism(rounded([[380, 520], [470, 520], [470, 960], [400, 1000], [350, 930]], [2, 2, 30, 30, 20]), -230, 230);
    const wheel = k.move(k.turn(k.add(k.lathe(row(8, (i) => [140 + 12 * Math.cos((2 * PI * i) / 8), 12 * Math.sin((2 * PI * i) / 8)]), 24), k.block([-138, -5, -14], [138, 5, 14], 4, 'y'), k.rod(22, -200, 8, { n: 12 })), 90, -38, 0), 260, 0, 1050);
    // Counterweight: one casting with the rear lamps' recess, the towing pin and the axle's tunnel.
    const cw = k.cut(k.prism(rounded([[-1330, 200], [-1250, 130], [-900, 130], [-900, 760], [-1180, 760], [-1330, 560]], [70, 20, 4, 4, 90, 90], 5), -560, 560), ...[1, -1].map((w) => k.rod(296, min(w * 330, w * 700), max(w * 330, w * 700), { u: -930, v: 265, n: 36 })), k.block([-1400, -60, 330], [-1290, 60, 400], 10, 'x'), k.block([-1300, -330, 700], [-1000, 330, 800], 30));
    const rearAxle = k.add(k.block([-985, -340, 215], [-875, 340, 315], 12, 'y'), ...[1, -1].map((w) => k.rod(30, min(w * 330, w * 470), max(w * 330, w * 480), { u: -930, v: 265, n: 20 })), ...[1, -1].map((w) => k.rod(125, min(w * 452, w * 466), max(w * 452, w * 466), { u: -930, v: 265, n: 28 })), k.block([-985, -60, 130], [-875, 60, 240]));
    const studs = [1, -1].flatMap((w) => row(6, (i) => { const q = (2 * PI * (i + 0.5)) / 6; return k.rod(8, min(w * 460, w * 510), max(w * 460, w * 510), { u: -930 + 102.5 * Math.cos(q), v: 265 + 102.5 * Math.sin(q), n: 8 }); }));
    const seat = k.add(k.prism(rounded([[-330, 632], [120, 632], [130, 760], [-300, 730]], [10, 10, 40, 30]), -230, 230), k.prism(rounded([[-380, 700], [-270, 700], [-360, 1130], [-450, 1120]], [30, 30, 40, 40]), -220, 220));
    const posts = [1, -1].flatMap((w) => [[425, 620], [-725, 620]].map(([x, z]) => k.add(k.block([x - 56, w * 380 - 50, z - 14], [x + 56, w * 380 + 50, z], 6), k.block([x - 30, min(w * 384, w * 396), z - 90], [x + 30, max(w * 384, w * 396), z - 4]))));
    // Seat for the pump's motor, saddles for it and a plate its pump is bolted to
    const pump = k.cut(k.add(k.block([-896, -374, 142], [-440, 383, 160]), ...[-185, -54].map((y) => k.cut(k.block([-840, y - 9, 156], [-680, y + 9, 214]), k.rod(115.3, -400, 100, { u: -760, v: 275, n: 40 }))), k.cut(k.block([-836, 61, 156], [-684, 75, 340], 10, 'y'), k.rod(36, 0, 99, { u: -760, v: 275, n: 20 }))), ...axleroom);
    const step = [1, -1].map((w) => k.block([-200, min(w * 396, w * 540), 236], [260, max(w * 396, w * 540), 248], 20));
    return [{ solid: [...sides, front, hood, deck, foot, ...posts], tint: t.main }, { solid: cw, tint: t.weight }, { solid: [...cross, ...cheeks, ...mastFeet, ...box, rearAxle, pump, ...step], tint: t.floor }, { solid: seat, tint: t.seat }, { solid: [dash, wheel], tint: t.trim }, { solid: studs, tint: t.bright }];
  },
  split: () => [[[-1400, -700, 100], [-900, 700, 800]], [[-900, -396, 100], [470, 396, 640]], [[340, -260, 640], [480, 260, 1100]], [[-460, -240, 640], [140, 240, 1200]]],
});

// Digger, lower half: cross frame, two track frames with their front wheel. Its ring sits at z = top
export const undercarriage = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#d9a019'), dark: paint('#2f3236'), wheel: IRON }),
  build(k, s, t) {
    const { track, c, r, top } = s;
    const cross = k.add(k.block([-230, -track / 2 + 40, 250], [230, track / 2 - 40, 330], 20), k.cut(k.rod(255, 320, top, { axis: 'z', n: 40 }), k.rod(150, 300, top + 9, { axis: 'z', n: 28 })), ...[1, -1].flatMap((a) => [1, -1].map((w) => k.prism([[a * 60, 0], [a * 230, 0], [a * 330, 300], [a * 200, 300]].map(([x, y]) => [x, w * (y + 90)]), 236, 322, { axis: 'z' }))));
    const beams = [1, -1].map((w) => { const y = (w * track) / 2; return k.add(k.block([-c / 2 + 200, y - 44, 200], [c / 2 - 130, y + 44, 300], 16, 'x'), k.block([-c / 2 + 200, y - 95, 190], [c / 2 - 200, y + 95, 204]), ...[1, -1].map((v) => k.block([c / 2 - 190, y + v * 36 - 5, 200], [c / 2 + 34, y + v * 36 + 5, 252], 10, 'y')), k.cut(k.prism(round(-c / 2 - 118, r + 34 - 112, -c / 2 + 196, r + 34 + 112, 60), min(y - w * 92, y - w * 78), max(y - w * 92, y - w * 78)), k.rod(88, -999, 999, { u: -c / 2, v: r + 34, n: 32 })), k.block([-c / 2 + 146, min(y - w * 92, y - w * 40), 204], [-c / 2 + 216, max(y - w * 92, y - w * 40), 296])); });
    const wheels = [1, -1].map((w) => { const y = (w * track) / 2; const R = r - 10.6; return k.move(k.lathe([[0, -30], [60, -30], [70, -16], [R - 22, -14], [R, -22], [R, 22], [R - 22, 14], [70, 16], [60, 30], [0, 30]], 36), c / 2, y, r + 34); });
    const shoes = [1, -1].map((w) => k.block([-120, (w * track) / 2 - 26, 296], [120, (w * track) / 2 + 26, 2 * r + 34 - 16], 8, 'x'));
    const blade = k.prism(rounded([[c / 2 + 330, 60], [c / 2 + 350, 60], [c / 2 + 312, 200], [c / 2 + 340, 330], [c / 2 + 322, 330], [c / 2 + 294, 200]], 6, 3), -track / 2 - 115, track / 2 + 115);
    const arms = [1, -1].map((w) => k.prism(rounded([[150, 250], [c / 2 + 306, 130], [c / 2 + 310, 210], [150, 320]], 14), min(w * 226, w * 256), max(w * 226, w * 256)));
    return [{ solid: [cross, ...arms, blade], tint: t.main }, { solid: [...beams, ...shoes], tint: t.dark }, { solid: wheels, tint: t.wheel }];
  },
  split: (s) => [[[-400, -s.track / 2 + 46, 200], [400, s.track / 2 - 46, 999]], [[-999, s.track / 2 - 46, 0], [999, 999, 999]], [[-999, -999, 0], [999, -s.track / 2 + 46, 999]], [[s.c / 2 + 200, -999, 0], [1999, 999, 999]]],
});

// Digger, upper half: deck on the ring, engine cover, seat, roof on two posts, the bracket the boom hangs in
export const upperworks = shaped({
  tint: (s) => ({ main: paint(s.colour ?? '#d9a019'), dark: paint('#2f3236'), seat: { look: 'foam', colour: '#1d1f22' }, trim: { look: 'abs', colour: '#17181a' }, weight: paint('#3a3d41') }),
  build(k, s, t) {
    const deck = k.cut(k.prism(rounded([[-760, -490], [300, -490], [430, -300], [430, 300], [300, 490], [-760, 490]], [160, 60, 60, 60, 60, 160], 5), 0, 24, { axis: 'z' }), k.rod(150, -9, 40, { axis: 'z', n: 28 }), k.rod(66, -9, 40, { axis: 'z', u: 0, v: 284, n: 24 }));
    const ribs = [1, -1].map((w) => k.block([-320, w * 122 - 8, 24], [430, w * 122 + 8, 110], 0));
    const nose = [1, -1].map((w) => k.cut(k.prism(rounded([[230, 24], [430, 24], [s.ram[0] - 10, s.ram[1] - 40], [s.ram[0] + 40, s.ram[1] - 22], [s.ram[0] + 40, s.ram[1] + 32], [s.foot[0] + 50, s.foot[1] + 44], [s.foot[0] - 46, s.foot[1] + 46], [230, 250]], [2, 30, 20, 30, 40, 40, 40, 40], 4), min(w * 90, w * 112), max(w * 90, w * 112)), k.rod(17, -200, 200, { u: s.foot[0], v: s.foot[1], n: 20 }), k.rod(12.2, -200, 200, { u: s.ram[0], v: s.ram[1], n: 18 })));
    const weight = k.cut(k.prism(rounded([[-790, -480], [-640, -480], [-640, 480], [-790, 480]], [150, 4, 4, 150], 5), 24, 250, { axis: 'z' }), k.block([-700, -330, 60], [-600, 330, 300]));
    const hood = k.cut(k.prism(rounded([[-780, 250], [-780, 640], [-660, 740], [-250, 740], [-190, 660], [-190, 250]], [10, 90, 80, 60, 40, 4], 5), -470, 470), k.prism(rounded([[-770, 200], [-770, 634], [-656, 730], [-254, 730], [-200, 656], [-200, 200]], [10, 84, 74, 54, 34, 4], 5), -460, 460), ...row(6, (i) => k.block([-560 + 40 * i, 440, 420], [-540 + 40 * i, 480, 620], 6, 'y')), ...row(6, (i) => k.block([-560 + 40 * i, -480, 420], [-540 + 40 * i, -440, 620], 6, 'y')));
    const legs = [1, -1].map((w) => k.block([-240, min(w * 455, w * 470), 24], [-190, max(w * 455, w * 470), 260]));
    const seat = k.add(k.prism(rounded([[-120, 420], [300, 420], [310, 520], [-90, 500]], [10, 10, 34, 24]), -210, 210), k.prism(rounded([[-170, 480], [-70, 480], [-130, 960], [-220, 950]], [24, 24, 40, 40]), -200, 200));
    // Feet for the engine: its two ears and the housing of the pumps
    const cradle = [...[1, -1].map((w) => k.block([-470 + min(w * 89, w * 124), -184, 20], [-470 + max(w * 89, w * 124), -130, 122]))];
    const pins = [[s.foot, 17.5], [s.ram, 12.5]].map(([p, q]) => k.rod(q, -118, 118, { u: p[0], v: p[1], n: 20 }));
    const spacers = [1, -1].map((w) => k.tube(21, 12.4, min(w * 21, w * 91), max(w * 21, w * 91), { u: s.ram[0], v: s.ram[1], n: 18 }));
    const plinth = k.cut(k.block([-115, -146, 24], [250, 146, 422], 14), k.block([-200, -134, 30], [300, 134, 408], 8, 'x'));
    const column = [1, -1].map((w) => k.add(k.block([296, w * 220 - 45, 20], [376, w * 220 + 45, 560], 20), k.pipe([[336, w * 220, 556], [350, w * 217, 660]], 9, 8), k.ball(22, [351, w * 217, 676], 12)));
    const posts = [1, -1].map((w) => k.pipe([[-215, w * 430, 700], [-215, w * 430, 1500], [-160, w * 430, 1560], [420, w * 430, 1590]], 24, 12));
    const roof = k.add(k.prism(rounded([[-280, 1575], [470, 1604], [470, 1640], [-280, 1612]], 14), -520, 520), k.pipe([[-215, -430, 1300], [-215, 430, 1300]], 20, 10));
    return [{ solid: [deck, hood, roof], tint: t.main }, { solid: [...ribs, ...nose, ...legs, ...posts, ...cradle, ...pins, ...spacers], tint: t.dark }, { solid: weight, tint: t.weight }, { solid: [seat], tint: t.seat }, { solid: [plinth, ...column], tint: t.trim }];
  },
  split: () => [[[-800, -500, 0], [440, 500, 250]], [[-800, -500, 250], [-190, 500, 760]], [[-190, -220, 250], [320, 220, 1000]], [[-300, -530, 1560], [500, 530, 1700]], [[240, -130, 24], [700, 130, 700]]],
});
export { hypot, sign, circle, heads, TINT };
