// Shapes for the made-up tape of the big machines only (bigtape.mjs): a scrapped small car in panels, wheels, an engine, a boom, a bucket.
// The donors of the game itself belong to Stock (core/catalog). Everything is worked out from a few numbers, there are no model files.
import { Kit, tintsOf } from '../core/catalog/kit.js';
const { sin, cos, PI, min, max, hypot } = Math;
const clamp = (x, a, b) => min(b, max(a, x));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// piecewise curve through [x, y] points with eased joints (monotone: never overshoots)
export const curve = (pts) => {             // monotone cubic (Fritsch-Carlson): smooth through every point, no overshoot; 'line' keeps a stretch straight
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < n; i++) if (x <= pts[i][0]) {
      const h = pts[i][0] - pts[i - 1][0], t = (x - pts[i - 1][0]) / h, p = pts[i - 1][1], q = pts[i][1];
      if (pts[i][2] === 'line') return p + (q - p) * t;
      return (1 + 2 * t) * (1 - t) ** 2 * p + t * (1 - t) ** 2 * h * m[i - 1] + t * t * (3 - 2 * t) * q + t * t * (t - 1) * h * m[i];
    }
    return pts[n - 1][1];
  };
};

/** A car body as one closed skin: cross sections along x. inset makes the inner surface of the sheet. */
export function bodySkin(kit, c, inset = 0) {
  const nx = 110, verts = [], tris = [];
  const L = c.length, half = L / 2;
  const ring = (x) => {
    const w = c.halfWidth(x) - inset, belt = c.belt(x) - inset, roof = max(c.roof(x) - inset, belt + 1), sill = c.sill(x) + inset;
    const g = clamp((roof - belt) / c.glassHeight, 0, 1), top = w - c.tumble * g - 14 * g, crown = 16 + 10 * g;
    const p = [];
    p.push([0, sill], [w * 0.55, sill], [w - 34, sill], [w - 12, sill + 22]);
    p.push([w - 2, sill + 90], [w + 3, sill + (belt - sill) * 0.45], [w + 1, sill + (belt - sill) * 0.62], [w - 5, belt - 60], [w - 12, belt - 22]);
    p.push([w - 26, belt - 4]);
    for (const t of [0.12, 0.45, 0.78]) p.push([w - 26 + (top - 26 - (w - 26)) * t, belt - 4 + (roof - 46 * g - (belt - 4)) * t]);
    p.push([top - 34, roof - 20 * g], [top - 78, roof - 6 * g], [top * 0.55, roof + crown * 0.55], [0, roof + crown * 0.8]);
    return p;
  };
  const first = ring(-half), m = first.length, all = m * 2 - 2;
  for (let i = 0; i <= nx; i++) {
    const u = -1 + 2 * i / nx, x = (half - inset) * Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.25);
    const r = ring(x);
    for (let k = 0; k < m; k++) verts.push(x, r[k][0], r[k][1]);
    for (let k = m - 2; k > 0; k--) verts.push(x, -r[k][0], r[k][1]);
  }
  for (let i = 0; i < nx; i++) for (let k = 0; k < all; k++) {
    const a = i * all + k, b = i * all + (k + 1) % all, d = (i + 1) * all + k, e = (i + 1) * all + (k + 1) % all;
    tris.push(a, d, b, b, d, e);
  }
  for (const [i, turn] of [[0, 1], [nx, 0]]) {      // the two flat ends as fans
    const o = i * all; const mid = verts.length / 3;
    let z = 0; for (let k = 0; k < all; k++) z += verts[(o + k) * 3 + 2] / all;
    verts.push(verts[o * 3], 0, z);
    for (let k = 0; k < all; k++) { const a = o + k, b = o + (k + 1) % all; tris.push(...(turn ? [mid, a, b] : [mid, b, a])); }
  }
  let solid = kit.mesh(verts, tris);
  if (solid.volume() < 0) { for (let t = 0; t < tris.length; t += 3) [tris[t + 1], tris[t + 2]] = [tris[t + 2], tris[t + 1]]; solid = kit.mesh(verts, tris); }
  return solid;
}

const side = (kit, outline, a, b) => kit.prism(outline, a, b, { axis: 'y' });
/** outline shrunk by half a shut gap: how doors stand off from wings */
function gap(kit, outline, g) { const c = kit.keep(kit.C.evenOdd([outline])); return kit.keep(c.offset(-g, 'Miter', 3, 4)).toPolygons()[0].map((p) => [p[0], p[1]]); }

export const HATCH = {
  length: 3900, tumble: 130, glassHeight: 470, wheelbase: 2480, wheel: 300, track: 1440, sheet: 0.9,
  halfWidth: curve([[-1950, 700], [-1780, 800], [-900, 838], [800, 838], [1650, 800], [1950, 640]]),
  belt: curve([[-1950, 900], [-1700, 930], [200, 905, 'line'], [860, 880], [1500, 800], [1880, 690], [1950, 620]]),
  roof: curve([[-1950, 930], [-1890, 1040], [-1660, 1330, 'line'], [-1300, 1395], [-500, 1425], [170, 1375], [850, 895, 'line'], [1500, 802], [1950, 622]]),
  sill: curve([[-1950, 330], [-1600, 240], [1500, 240], [1950, 300]]),
};

/** Panels of a car, each its own watertight sheet with the shut lines where they belong. */
export function carPanels(kit, c) {
  const skin = kit.cut(bodySkin(kit, c), bodySkin(kit, c, c.show ?? 6));
  const fx = c.wheelbase / 2 + 40, rx = -c.wheelbase / 2 + 40, W = 1200;
  const arches = [fx, rx].map((x) => kit.rod(c.wheel + 52, -W, W, { u: x, v: c.wheel, n: 40 }));
  const shell = kit.cut(skin, arches);
  const glassAt = (x, z) => [x, z];
  const windows = {                       // side view outlines
    front: [[-190, 945], [640, 928], [190, 1318], [-190, 1352]],
    rear: [[-280, 948], [-1010, 962], [-1120, 1120], [-1010, 1335], [-280, 1356]],
  };
  const doors = {
    door_front: [[-230, 292], [840, 292], [905, 620], [720, 925], [215, 1362], [-230, 1396]],
    door_rear: [[-240, 292], [-790, 292], [-935, 560], [-1160, 780], [-1210, 1100], [-1060, 1378], [-240, 1396]],
  };
  const out = [];
  const taken = [];
  for (const [id, o] of Object.entries(doors)) for (const [s, a, b] of [['l', 500, W], ['r', -W, -500]]) {
    const cutter = side(kit, gap(kit, o, 4), a, b);
    const glass = side(kit, id === 'door_front' ? windows.front : windows.rear, -W, W);
    out.push({ id: `${id}_${s}`, colour: c.paint, solid: kit.cut(kit.both(shell, cutter), glass) });
    taken.push(side(kit, o, a, b));
  }
  const rest = kit.cut(shell, taken);
  const top = (x0, x1, y, z0, z1) => kit.block([x0, -y, z0], [x1, y, z1]);
  // bonnet: between the wings, from the screen to the nose
  const bonnet = [[870, -640], [1290, -650], [1800, -590], [1862, -430], [1880, 0], [1862, 430], [1800, 590], [1290, 650], [870, 640]];
  const bz = (g) => kit.both(kit.prism(gap(kit, bonnet, g), 640, 1000, { axis: 'z' }), kit.block([-2000, -2000, 640], [2000, 2000, 1000]));
  out.push({ id: 'bonnet', colour: c.paint, solid: kit.both(rest, bz(4)) });
  // tailgate with its window
  const gate = [[-2000, 700], [-1870, 700], [-1500, 1350], [-1560, 1420], [-2000, 1420]];
  const gateIn = kit.both(side(kit, gate, -640, 640), kit.block([-2100, -640, 600], [0, 640, 1500]));
  const rearGlass = kit.both(side(kit, [[-2100, 1010], [-1700, 1010], [-1560, 1310], [-2100, 1310]], -560, 560), kit.block([-2100, -560, 900], [0, 560, 1400]));
  out.push({ id: 'tailgate', colour: c.paint, solid: kit.cut(kit.both(rest, gateIn), rearGlass) });
  const screen = kit.both(side(kit, [[232 - 60, 1331 - 85], [790 - 60, 937 - 85], [790 + 60, 937 + 85], [232 + 60, 1331 + 85]], -900, 900), kit.prism([[150, -505], [800, -640], [900, -640], [900, 640], [800, 640], [150, 505]], 700, 1600, { axis: 'z' }));
  const bumper = (x0, x1) => top(x0, x1, W, 200, 575);
  const front = kit.both(kit.cut(rest, bz(0)), bumper(1610, 2100)), back = kit.both(kit.cut(rest, gateIn), bumper(-2100, -1700));
  const lamps = [1, -1].map((s) => kit.block([1560, s > 0 ? 440 : -760, 600], [2000, s > 0 ? 760 : -440, 715], 30, 'x'));
  const tail = [1, -1].map((s) => kit.block([-2000, s > 0 ? 655 : -900, 740], [-1790, s > 0 ? 900 : -655, 960], 20, 'x'));
  const grille = kit.block([1800, -380, 330], [2000, 380, 470], 30, 'x');
  const bars = [350, 385, 420, 455].map((z) => kit.block([1850, -385, z - 5], [1905, 385, z + 5]));
  out.push({ id: 'bumper_front', colour: '#3b3f45', look: 'abs', solid: kit.cut(front, grille, lamps) });
  out.push({ id: 'grille', colour: '#22252a', look: 'abs', solid: kit.both(kit.add(bars), kit.block([1700, -380, 300], [1890, 380, 480])) });
  out.push({ id: 'bumper_rear', colour: '#3b3f45', look: 'abs', solid: back });
  const main = kit.cut(rest, bz(0), gateIn, bumper(1610, 2100), bumper(-2100, -1700), screen, lamps, tail);
  out.push({ id: 'shell', colour: c.paint, solid: main });
  const solidBody = bodySkin(kit, c, 9), thin = kit.cut(solidBody, bodySkin(kit, c, 14));
  out.push({ id: 'lamps', colour: '#f1f4f2', look: 'polycarbonate', solid: kit.both(thin, kit.add(lamps)) });
  out.push({ id: 'lamps_rear', colour: '#b3261e', look: 'polycarbonate', solid: kit.both(thin, kit.add(tail)) });
  const panes = [side(kit, windows.front, -W, W), side(kit, windows.rear, -W, W), screen, rearGlass];
  out.push({ id: 'glass', colour: '#6f8f99', look: 'polycarbonate', solid: kit.both(thin, kit.add(panes)) });
  return out;
}

/** Tyre with blocks or lugs on a pressed steel rim. */
export function roadWheel(kit, { r, w, rim, lug = 0, lugs = 24, chevron = 0, holes = 5, rimColour = '#aeb4ba', disc = 'steel-ground' }) {
  const h = w / 2, s = r - rim;
  const tyre = kit.lathe([[rim, -h * 0.72], [rim + s * 0.25, -h * 0.95], [rim + s * 0.55, -h], [r - s * 0.16, -h * 0.94], [r, -h * 0.72], [r + 1, 0], [r, h * 0.72], [r - s * 0.16, h * 0.94], [rim + s * 0.55, h], [rim + s * 0.25, h * 0.95], [rim, h * 0.72]], 72);
  const blocks = [];
  if (lug) for (let i = 0; i < lugs; i++) for (const way of [1, -1]) {
    const a = 360 * (i + (way > 0 ? 0 : 0.5)) / lugs, wide = 2 * PI * r / lugs * 0.3;
    let b = kit.block([r - s * 0.2, -wide / 2, 0], [r + lug, wide / 2, h * 1.06], wide * 0.15, 'x');   // along z here
    b = kit.keep(b.rotate(way * chevron, 0, 0));
    if (way < 0) b = kit.keep(b.mirror([0, 0, 1]));
    b = kit.keep(b.rotate(90, 0, 0));                 // width along y
    blocks.push(kit.keep(b.rotate(0, a, 0)));
  } else for (const y of [-0.42, 0, 0.42]) blocks.push(kit.tube(r + 3, r - 9, y * h - 5, y * h + 5, { n: 72 }));
  const rubber = lug ? kit.both(kit.add(tyre, blocks), kit.rod(r + lug, -h * 1.02, h * 1.02, { n: 72 })) : kit.cut(tyre, blocks);
  const y0 = h * 0.35;
  let steel = kit.add(kit.lathe([[rim * 0.93, -h * 0.74], [rim * 1.06, -h * 0.78], [rim * 1.06, -h * 0.66], [rim * 1.0, -h * 0.6], [rim * 0.97, 0], [rim * 1.0, h * 0.6], [rim * 1.06, h * 0.66], [rim * 1.06, h * 0.78], [rim * 0.93, h * 0.74], [rim * 0.9, 0]], 72),
    kit.lathe([[0, y0 - 8], [rim * 0.3, y0 - 8], [rim * 0.42, y0 + 16], [rim * 0.72, y0 + 10], [rim * 0.95, y0 - 26], [rim * 0.95, y0 - 14], [rim * 0.74, y0 + 22], [rim * 0.4, y0 + 28], [rim * 0.28, y0 + 4], [0, y0 + 4]], 72));
  steel = kit.cut(steel, ...Array.from({ length: holes }, (_, i) => { const a = 2 * PI * i / holes; return kit.rod(rim * 0.12, -h, h, { u: rim * 0.6 * cos(a), v: rim * 0.6 * sin(a), n: 16 }); }),
    ...Array.from({ length: 5 }, (_, i) => { const a = 2 * PI * i / 5; return kit.rod(rim * 0.035, -h, h, { u: rim * 0.2 * cos(a), v: rim * 0.2 * sin(a), n: 12 }); }), kit.rod(rim * 0.1, -h, h, { n: 20 }));
  return [{ solid: rubber, look: 'rubber', colour: '#2a2b2e' }, { solid: steel, look: disc, colour: rimColour }];
}

/** Welded box-section boom: two side plates, top and bottom plates that stand a weld's width inside, bosses at the pins. */
export function boom(kit, { spine, depth, width, plate = 12, pins, colour = '#d8a11d' }) {
  const n = spine.length, up = [], down = [];
  spine.forEach((p, i) => { const a = spine[max(0, i - 1)], b = spine[min(n - 1, i + 1)], l = hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, d = depth[i] / 2; up.push([p[0] + nx * d, p[1] + nz * d]); down.push([p[0] - nx * d, p[1] - nz * d]); });
  const outline = [...up, ...down.reverse()];
  const web = (s) => side(kit, outline, s * (width / 2) - plate / 2, s * (width / 2) + plate / 2);
  const inner = gap(kit, outline, plate * 0.6), hollow = gap(kit, outline, plate * 1.6);
  const flange = kit.cut(side(kit, inner, -width / 2, width / 2), side(kit, hollow, -width, width));
  const bosses = pins.map(({ at, d, w = width + 40 }) => kit.tube(d * 0.95, d * 0.5, -w / 2, w / 2, { u: at[0], v: at[1], n: 32 }));
  const bores = pins.map(({ at, d, w = width + 40 }) => kit.rod(d * 0.5, -w, w, { u: at[0], v: at[1], n: 32 }));
  return [{ solid: kit.cut(kit.add(web(1), web(-1), flange, bosses), bores), look: 'steel-scale', colour }];
}

/** Digger bucket: one curved wrap plate, two cheeks, a thick lip and forged teeth on adapters. */
export function bucket(kit, { w = 900, r = 420, teeth = 5, plate = 14, colour = '#d8a11d' }) {
  const arc = (rr, a, b, k = 18) => Array.from({ length: k + 1 }, (_, i) => { const t = (a + (b - a) * i / k) * PI / 180; return [rr * cos(t) * 1.05, rr * sin(t)]; });
  const wrap = [...arc(r, 60, 262), [r * 0.98, -r * 1.02]], wrapIn = [...arc(r - plate, 60, 262), [r * 0.98, -r * 1.02 + plate]];
  const sheet = side(kit, [...wrap, ...wrapIn.reverse()], -w / 2, w / 2);
  const cheek = [...arc(r, 60, 262), [r * 0.98, -r * 1.02], [r * 0.72, -r * 0.2], [r * 0.6, r * 0.45]];
  const cheeks = [1, -1].map((s) => side(kit, cheek, s * (w / 2) - plate, s * (w / 2) + plate));
  const lip = kit.prism([[r * 0.8, -r * 1.07], [r * 1.14, -r * 1.045], [r * 1.14, -r * 1.02], [r * 0.8, -r * 0.965]], -w / 2 - plate, w / 2 + plate);
  const tooth = [[r * 1.02, -r * 1.1], [r * 1.22, -r * 1.09], [r * 1.5, -r * 1.02], [r * 1.22, -r * 0.965], [r * 1.02, -r * 0.94]];
  const set = Array.from({ length: teeth }, (_, i) => { const y = -w / 2 + 30 + (w - 60) * i / (teeth - 1); return side(kit, tooth, y - 32, y + 32); });
  const ears = [1, -1].map((s) => kit.cut(side(kit, [[-r * 0.05, r * 0.8], [r * 0.62, r * 0.75], [r * 0.55, r * 1.2], [r * 0.4, r * 1.32], [-r * 0.02, r * 1.3], [-r * 0.16, r * 1.1]], s * 120 - 12, s * 120 + 12), kit.rod(28, -w, w, { u: r * 0.08, v: r * 1.13 }), kit.rod(28, -w, w, { u: r * 0.42, v: r * 1.1 })));
  return [{ solid: kit.add(sheet, cheeks, ears), look: 'steel-scale', colour }, { solid: kit.add(lip, set), look: 'steel-ground', colour: '#7d8188' }];
}

/** Hydraulic ram between two pins, drawn at a stroke. */
export function ram(kit, a, b, { bore = 100, rod = 60, closed = 0.62, colour = '#d8a11d' }) {
  const l = hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / PI, R = bore / 2 + 10;
  const put = (s) => kit.move(kit.keep(s.rotate(0, -ang, 0)), a[0], 0, a[1]);
  const eye = (u, r2) => kit.cut(kit.rod(r2, -40, 40, { u, v: 0 }), kit.rod(r2 * 0.5, -60, 60, { u, v: 0 }));
  const barrel = kit.add(kit.rod(R, 30, l * closed, { axis: 'x', n: 36 }), kit.rod(R + 10, l * closed - 60, l * closed, { axis: 'x', n: 36 }), eye(0, 48),
    kit.pipe([[60, 0, R], [60, 0, R + 34], [l * closed - 90, 0, R + 34], [l * closed - 90, 0, R]], 9, 10), kit.block([50, -22, R - 12], [96, 22, R + 26], 4));
  const shaft = kit.add(kit.rod(rod / 2, l * closed - 20, l - 30, { axis: 'x', n: 32 }), eye(l, 44));
  return [{ solid: put(barrel), look: 'steel-scale', colour }, { solid: put(shaft), look: 'steel-stainless', colour: '#dfe4e8' }];
}

/** Four cylinder engine from bore, stroke and count: block, head, sump, manifold, pulleys, pump, starter. */
export function engine(kit, { bore = 82, pitch = 92, n = 4, stroke = 85 }) {
  const L = pitch * n + 40, x0 = -L / 2, x1 = L / 2, deck = stroke * 2.3, hw = bore * 0.95;
  const webs = Array.from({ length: n + 1 }, (_, i) => kit.block([x0 + 14 + pitch * i, -hw - 8, 20], [x0 + 26 + pitch * i, hw + 8, deck - 12], 3));
  const block = kit.add(kit.block([x0, -hw, 40], [x1, hw, deck], 14, 'x'), kit.block([x0, -hw - 26, -40], [x1, hw + 26, 60], 18, 'x'), webs,
    ...[0, 1, 2].map((i) => kit.rod(16, -hw - 13, hw + 13, { u: x0 + 60 + i * (L - 120) / 2, v: deck * 0.62, n: 20 })), kit.rod(130, x1 - 4, x1 + 22, { axis: 'x', u: 0, v: 30, n: 48 }));
  const head = kit.add(kit.block([x0 + 4, -hw * 1.02, deck], [x1 - 4, hw * 1.02, deck + 95], 8, 'x'), ...Array.from({ length: n }, (_, i) => kit.rod(21, hw * 0.8, hw * 1.02 + 24, { u: x0 + 20 + pitch * (i + 0.5), v: deck + 42, n: 20 })));
  const cover = kit.add(kit.block([x0 + 10, -hw * 0.9, deck + 95], [x1 - 10, hw * 0.9, deck + 128], 22, 'x'), kit.rod(24, deck + 128, deck + 146, { axis: 'z', u: x1 - 70, v: hw * 0.35, n: 24 }));
  const sump = kit.add(kit.block([x0 + 10, -hw - 8, -120], [x1 - 60, hw + 8, -40], 16, 'x'), kit.block([x0 + 10, -hw - 26, -46], [x1 - 4, hw + 26, -38]));
  const runners = Array.from({ length: n }, (_, i) => { const x = x0 + 20 + pitch * (i + 0.5); return kit.pipe([[x, -hw, deck + 40], [x, -hw - 40, deck + 38], [x * 0.8, -hw - 85, deck], [x * 0.35, -hw - 105, deck - 70], [0, -hw - 105, deck - 130]], 17, 14); });
  const manifold = kit.add(runners, kit.rod(30, deck - 215, deck - 120, { axis: 'z', u: 0, v: -hw - 105, n: 20 }), kit.block([x0 + 14, -hw - 12, deck + 18], [x1 - 14, -hw + 2, deck + 64], 6, 'y'));
  const pulley = (y, z, r) => kit.add(kit.tube(r, 9, x0 - 46, x0 - 26, { axis: 'x', u: y, v: z, n: 36 }), kit.tube(r + 4, 9, x0 - 49, x0 - 46, { axis: 'x', u: y, v: z, n: 36 }), kit.tube(r + 4, 9, x0 - 26, x0 - 23, { axis: 'x', u: y, v: z, n: 36 }), kit.rod(14, x0 - 50, x0 + 5, { axis: 'x', u: y, v: z, n: 20 }));
  const front = kit.add(pulley(0, 0, 76), pulley(-hw - 40, 150, 32), pulley(hw * 0.2, 150, 52));
  const alternator = kit.add(kit.rod(58, x0 - 16, x0 + 92, { axis: 'x', u: -hw - 40, v: 150, n: 32 }), kit.block([x0 + 10, -hw - 40, 90], [x0 + 60, -hw + 5, 120]));
  const ports = Array.from({ length: n }, (_, i) => kit.rod(12, hw, hw * 1.02 + 60, { u: x0 + 20 + pitch * (i + 0.5), v: deck + 42 }));
  return [{ solid: kit.cut(block, ports), look: 'steel-scale', colour: '#6b6f74' }, { solid: kit.cut(head, ports), look: 'aluminium' }, { solid: cover, look: 'abs', colour: '#30343a' }, { solid: sump, look: 'steel-scale', colour: '#3b3e43' },
    { solid: manifold, look: 'steel-scale', colour: '#8b5a3c' }, { solid: front, look: 'steel-ground' }, { solid: alternator, look: 'aluminium' }];
}

export { Kit, tintsOf };
