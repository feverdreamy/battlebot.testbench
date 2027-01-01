// What a robot wears, for the pictures agents get (core/draw.js, no graphics card): the same models as on the page, cut into pieces
// of one colour.
// Runs in node.
//   paperOf(looks, items, level, photoOf)  → { pieces: [{ mesh: { v, i } in mm, colour, look, link, item, id, photo }], coats: { item id: colour } }
//        items: [{ id, link, mesh: { v, i } }], as robot.items      photoOf(id) → { w, h, px } of a picture somebody brought (own-picture), see draw.js
import { Skin } from '../../core/fun/surface.js';
import { trianglesOf, unpackArt } from '../../core/fun/flat.js';
import { layArt } from '../../core/fun/wrap.js';
import { shape } from './index.js';
import { PATTERN } from '../parts/stuff.js';
import { inkOf } from './inked.js';
import { LOOK, SCREEN, rowOf, stuffId } from './material.js';
import { Screen } from './screen.js';

const PRINTED = new Set([PATTERN.ink, PATTERN.engraved, PATTERN.raised]);
const LIT = stuffId('lit'), CLEAR = new Set(['clear', 'lens'].map(stuffId)),
  METAL = new Map(
    ['chrome', 'gilt', 'candy', 'alu', 'steel', 'brass', 'tin', 'foil'].map(
      (n) => [stuffId(n), n === 'brass' || n === 'gilt' ? 'brass' : 'steel-ground']
    )
  );
const hexOf =
  (r, g, b) => `#${[r, g, b].map((x) => Math.round(255 * Math.max(0, Math.min(1, x)) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('')}`;

// Everything of one colour becomes one mesh. Of fur only the layer at two thirds is drawn: a coat without hairs, but as thick as it
// is
function pieces(kit, add) {
  for (const pile of kit.piles.values()) {
    const groups = new Map();
    for (let t = 0; t < pile.t; t += 3) {
      const [a, b, c] = [pile.idx[t], pile.idx[t + 1], pile.idx[t + 2]], id = pile.kind[a * 4], pattern = pile.kind[a * 4 + 1],
        up = pile.kind[a * 4 + 3];
      if (pattern === LOOK.pixels || (pattern === LOOK.fur && (up < 150 || up > 190))) continue;
      const step = (x) => Math.round((x / 255) * 12) / 12, rgb = [0, 1, 2].map((k) => pile.tint[a * 4 + k]),
        shade = id === LIT ? 1.5 : 1, key = `${id}|${rgb.map((x) => step(x)).join()}`;
      if (!groups.has(key))
        groups.set(
          key,
          { colour: hexOf(...rgb.map((x) => (x / 255) ** 2 * shade)), look: METAL.get(id) ?? 'abs', glow: id === LIT, ...(CLEAR.has(id) ? { alpha: 0.03, rim: 0.3 } : {}), v: [], i: [], at: new Map() }
        );
      const g = groups.get(key);
      if (PRINTED.has(pattern)) {
        const at = (list, n) => (k) => Array.from(list.subarray(k * n, k * n + n)), flat = inkOf([a, b, c].map((k) => at(pile.pos, 3)(k).map((q, j) => q + pile.nrm[k * 3 + j] * 0.25)), [a, b, c].map(at(pile.uv, 2)));
        for (const x of flat) { if (g.v.length % 3 === 0) g.i.push(g.v.length / 3); g.v.push(x); }
        continue;
      }
      for (const k of [a, b, c]) {
        // coats of ink lie so near each other that a drawing cannot tell them apart: here each lies a little higher
        const lift = pattern === LOOK.laid ? 0.25 + pile.tint[k * 4 + 3] * 0.012 : 0;
        if (!g.at.has(k)) { g.at.set(k, g.v.length / 3); for (let j = 0; j < 3; j++) g.v.push(pile.pos[k * 3 + j] + pile.nrm[k * 3 + j] * lift); }
        g.i.push(g.at.get(k));
      }
    }
    for (const g of groups.values())
      add({ mesh: { v: Float32Array.from(g.v), i: Uint32Array.from(g.i) }, colour: g.colour, look: g.look, glow: g.glow, ...(g.alpha ? { alpha: g.alpha, rim: g.rim } : {}) });
  }
}

// Bars, bent wires: whatever stands for one lamp of a screen is drawn when that lamp is on (maker.js: cell)
function cells(kit, n, on, look, add) {
  const v = [], i = [];
  for (const { screen, pile, from, to, cell } of kit.pages ?? []) {
    if (screen !== n || !cell || !on(...cell)) continue;
    const base = v.length / 3 - from;
    for (let k = from * 3; k < to * 3; k++) v.push(pile.pos[k]);
    for (let t = 0; t < pile.t; t++) if (pile.idx[t] >= from && pile.idx[t] < to) i.push(pile.idx[t] + base);
  }
  if (i.length) add({ mesh: { v: Float32Array.from(v), i: Uint32Array.from(i) }, colour: look.colours[0], look: 'abs', glow: true });
}

// Lamps of a screen that are on, as small squares
function screens(kit, look, add) {
  for (const [n, s] of kit.screens.entries()) {
    const pixels = new Uint8Array(SCREEN[0] * SCREEN[1] * 4),
      one = new Screen({ colour: look.colours[0], ...s }, [0, 0], { pixels, picture: {} });
    one.word(s.first ?? '');
    // text that runs is caught when it stands at the left end
    one.update(0);
    one.update((s.cols + 0.5) / (s.speed ?? 22));
    if (s.bare) { cells(kit, n, (x, y) => pixels[(y * SCREEN[0] + x) * 4] + pixels[(y * SCREEN[0] + x) * 4 + 1] > 40, look, add); continue; }
    const by = new Map(), f = s.frame, dw = s.w / s.cols, dh = s.h / s.rows, full = 255 * Math.sqrt(s.bright ?? 0.5); if (!f) continue;
    for (let y = 0; y < s.rows; y++)
      for (let x = 0; x < s.cols; x++) {
      if (s.disc && Math.hypot((x + 0.5) / s.cols - 0.5, (y + 0.5) / s.rows - 0.5) > 0.5) continue;
      const at = (y * SCREEN[0] + x) * 4, lamp = [0, 1, 2].map((k) => Math.round(Math.min(1, pixels[at + k] / full) * 6) / 6); if (Math.max(...lamp) < 0.2) continue;
      const colour = hexOf(...lamp.map((q) => q * q)); if (!by.has(colour)) by.set(colour, { v: [], i: [] });
      const { v, i } = by.get(colour), n = v.length / 3, cx = (x + 0.5 - s.cols / 2) * dw, cy = (s.rows / 2 - y - 0.5) * dh;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        v.push(...[0, 1, 2].map((k) => s.at[k] + f.x[k] * (cx + a * dw * 0.42) + f.y[k] * (cy + b * dh * 0.42) + f.n[k] * 0.4));
      i.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    for (const [colour, { v, i }] of by) add({ mesh: { v: Float32Array.from(v), i: Uint32Array.from(i) }, colour, look: 'abs', glow: true });
  }
}

// A net hangs as it was drawn. A flag has its colours square by square, stored as square roots like every tint
const dyed =
  (bytes) => `#${bytes.map((b) => Math.round(255 * ((b / 255) ** 2) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('')}`;
function cloths(kit, look, add) {
  for (const c of kit.extras) if (c.kind === 'cloth') {
    const { nx, ny, points } = c, v = Float32Array.from(points.flat()), by = new Map(),
      plain = c.stuff.colour ?? rowOf(c.stuff.stuff).rgb;
    for (let r = 0; r < ny; r++) for (let q = 0; q < nx; q++) {
      const a = r * (nx + 1) + q, colour = c.dye ? dyed(c.dye(q, r)) : plain;
      if (!by.has(colour)) by.set(colour, []);
      for (const t of [[a, a + 1, a + nx + 2], [a, a + nx + 2, a + nx + 1]]) by.get(colour).push(...t, t[0], t[2], t[1]);
    }
    for (const [colour, i] of by) add({ mesh: { v, i: Uint32Array.from(i) }, colour, look: 'vinyl' });
  }
}

function print(look, skin, add, photoOf) {
  const art = trianglesOf(unpackArt(look.art)), p = layArt(skin, look, art), by = new Map(), { picture } = art;
  if (picture) {
    const v = Float32Array.from(p.p, (x, k) => x + p.n[k] * 0.35), uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) { uv[k * 2] = p.st[k * 2] / picture.w + 0.5; uv[k * 2 + 1] = 0.5 - p.st[k * 2 + 1] / picture.h; }
    add({ mesh: { v, i: Uint32Array.from({ length: p.count }, (_, k) => k) }, colour: art.layers[0].colour, look: 'vinyl', photo: { ...photoOf(picture.id), uv } });
    return;
  }
  for (let k = 0; k < p.count; k += 3) {
    const l = p.layer[k];
    if (p.alpha[k] < 0.35) continue;
    if (!by.has(l)) by.set(l, []);
    const lift = 0.35 + l * 0.12;
    for (let c = 0; c < 3; c++) by.get(l).push(...[0, 1, 2].map((j) => p.p[(k + c) * 3 + j] + p.n[(k + c) * 3 + j] * lift));
  }
  for (const [l, v] of by)
    add(
      {
        mesh: {
          v: Float32Array.from(v), i: Uint32Array.from({ length: v.length / 3 }, (_, k) => k)
        }, colour: art.layers[l].colour, look: 'vinyl'
      }
    );
}

const BLANK = { w: 1, h: 1, px: [240, 239, 233, 255] };
export function paperOf(looks, items, level = 'middle', photoOf = () => BLANK) {
  const out = [], coats = {}, at = new Map(items.map((i, k) => [i.id, k])), skins = new Map(), skinOf = (id) => {
    if (!skins.has(id)) skins.set(id, new Skin(items[at.get(id)].mesh));
    return skins.get(id);
  };
  for (const look of looks) {
    if (look.lies === 'finish') { for (const id of look.items) coats[id] = look.colours[0]; continue; }
    const add = (piece) => {
      if (piece.mesh.i.length) out.push({ ...piece, link: look.link, item: at.get(look.item), id: look.of });
    };
    if (look.lies === 'print') { print(look, skinOf(look.item), add, photoOf); continue; }
    const kit = shape(look, { level, skin: look.lies === 'bend' ? skinOf(look.item) : null });
    pieces(kit, add);
    screens(kit, look, add);
    cloths(kit, look, add);
  }
  return { pieces: out, coats };
}

/** The box to look at when one goes close to a look and its twin, mm */
export function boxOf(pieces) {
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], put = (p, r) => {
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k] - r); max[k] = Math.max(max[k], p[k] + r); }
  };
  for (const l of pieces) {
    const r = Math.max(26, l.art ? Math.max(l.art.w, l.art.h) / 2 : l.size * 0.62);
    if (l.path) for (const p of l.path.p) put(p, 30);
    else put(l.at, r);
  }
  return { min, max };
}
/** From where it looks best: along what it looks at, a little from the side and from above. [azimuth, elevation] in degrees */
export function wayTo({ out, path, up }) {
  const n = path ? path.n[path.n.length >> 1] : out, flat = Math.hypot(n[0], n[1]);
  if (flat < 0.35) {
    const a = (Math.atan2(up?.[1] ?? 0, up?.[0] ?? 1) * 180) / Math.PI;
    return [Math.abs(a) > 100 ? 35 : a + 32, n[2] < 0 ? -28 : 30];
  }
  const az = (Math.atan2(n[1], n[0]) * 180) / Math.PI;
  return [az + (Math.abs(az) < 90 ? 24 : -24) * (az < 0 ? -1 : 1) * (Math.abs(az) < 20 ? 1 : -1), 16];
}
