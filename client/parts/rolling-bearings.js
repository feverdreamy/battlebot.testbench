// Bearings and bushes: ball bearings (plain, thin, with a flange, angular contact), needle bearings in a drawn cup and lying flat, bronze bushes.
// The middle ring turns with the shaft, but the catalogue holds a bearing as one thing, so nothing in them moves by itself.
import { ETCHED, GROUND, ringPrint, sides } from './rolling-shared.js';

const { PI, asin, cos, floor, max, min, sin, sqrt } = Math;
const TAU = 2 * PI;

// ---------------------------------------------------------------------------------------------------------------
// Ball bearings

/*
 * What a bearing of these dimensions looks like inside. s: { d, od, w, flange, seal }
 * Balls fill about 60% of the gap between the rings, and there are as many as go in; angular contact bearings have more of them.
 */
function inside(s) {
  const ri = s.d / 2, ro = s.od / 2, gap = ro - ri, rm = (ri + ro) / 2, ball = min(gap * 0.29, s.w * 0.36), leaning = !!s.seal,
    kind = leaning ? 'leaning' : s.od < 14 ? 'small' : gap < 9 && gap / s.od < 0.255 ? 'thin' : 'deep';
  return { ri, ro, gap, rm, ball, kind, h: s.w / 2, i1: rm - ball * 0.7, o0: rm + ball * 0.72,
    n: max(6, floor((TAU * rm) / (ball * (leaning ? 2.55 : 3.15)))) };
}

/** Closed at -Y (seal, shield), open at +Y, so that one sees balls and cage */
export function ballbearing(k, s, entry) {
  const b = inside(s);
  rings(k, s, b);
  if (b.kind === 'small') shield(k, b); else if (b.kind !== 'leaning') seal(k, b);
  balls(k, b);
  if (!k.near) k.tube(b.rm + b.ball * 0.5, b.rm - b.ball * 0.5, -b.ball * 0.2, b.ball * 0.55, cageStuff(s, b), { bevel: 0, n: 16 });
  else (b.kind === 'thin' || b.kind === 'leaning' ? crown : ribbon)(k, s, b);
  const name = entry.id.replace(/^bearing-/, '').toUpperCase(), wide = b.ro - b.o0;
  ringPrint(k, b.h, 1, b.ro - wide * 0.52, wide, name, `${s.d} x ${s.od} x ${s.w}`, { most: 1.9 });
}

/** The groove the balls run in, as points of a turned line: way 1 for the outer ring, -1 for the inner one. Runs upwards */
function track(k, { rm, ball }, land, way) {
  const R = ball * 1.035, half = sqrt(max(0, R * R - (land - rm) ** 2)), n = k.fine(6, 0);
  return n ? Array.from({ length: n + 1 }, (_, i) => { const y = half * (-1 + (2 * i) / n); return [rm + way * sqrt(R * R - y * y), y]; }) : [];
}

function rings(k, s, b) {
  const { ri, ro, h, i1, o0, rm, ball, gap, kind } = b, c = min(0.7, gap * 0.075), n = sides(k, ro), step = min(0.35, gap * 0.05);
  // angular contact: one shoulder of each ring is turned away, so that more balls go in
  const away = kind === 'leaning' ? ball * 0.24 : 0, seat = (y, way) => (kind === 'leaning' ? [] : [[o0 + step, y],
    [o0 + step, y - way * step * 1.6],
    [o0, y - way * step * 1.7]]);
  const bore = [...seat(-h, -1), ...(kind === 'leaning' ? [[o0, -h, 0.15]] : []), ...track(k, b, o0, 1), ...seat(h, 1).reverse(),
    ...(away ? [[o0 + away, h * 0.55], [o0 + away * 1.5, h, 0.1]] : [])];
  if (s.flange) {
    const f = s.flange / 2, lip = max(0.8, s.w * 0.16), neck = min(0.12, (f - ro) * 0.2);
    k.lathe([[f, -h, c * 0.6], [f, -h + lip, c * 0.6], [ro - neck, -h + lip, 0.05], [ro - neck, -h + lip + 0.4, 0.05], [ro, -h + lip + 0.55, 0.05],
      [ro, h, c], ...bore.reverse()], GROUND, { closed: true, crease: 32, n, bevel: 0.05 });
  } else k.lathe([[ro, -h, c], [ro, h, c], ...bore.reverse()], GROUND, { closed: true, crease: 32, n, bevel: 0.05 });
  const inner = [...(away ? [[i1 - away * 1.5, -h, 0.1], [i1 - away, -h * 0.55]] : [[i1, -h, 0.12]]), ...track(k, b, i1, -1), [i1, h, 0.12]];
  k.lathe([[ri, h, c], [ri, -h, c], ...inner], GROUND, { closed: true, crease: 32, n: sides(k, i1), bevel: 0.05 });
  // inside of the rings under the balls it is dark
  if (kind === 'leaning') k.shade(0.5, () => k.tube(rm + ball * 0.5, rm - ball * 0.5, -h * 0.5, -h * 0.45, ['dark', '#141416'],
    { bevel: 0, n: 24 }));
}

const cageStuff = (s, { kind, gap }) => ({ leaning: ['phenolic', s.seal], thin: ['nylon', '#cdb98a'], small: 'stainless',
  deep: gap > 8 ? 'brass' : 'stainless' })[kind];

function balls(k, { n, rm, ball }) {
  // the side towards the seal is never seen
  const around = k.fine(n > 14 ? 14 : 18, 8), rows = k.fine(7, 3), half = Array.from({ length: rows + 1 }, (_, i) => {
    const t = -0.55 + (i / rows) * (PI / 2 + 0.55); return [ball * cos(t), ball * sin(t)];
  });
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n; k.move(rm * cos(a), 0, rm * sin(a), () => k.lathe(half, ['chrome', '#cfd2d8'], { crease: 80, n: around }));
  }
}

/** Two ribbons of sheet, pressed over the balls and riveted between them */
function ribbon(k, s, b) {
  const { n, rm, ball } = b, stuff = cageStuff(s, b), over = ball * 1.1, wide = ball * 0.5, flat = ball * 0.2, m = 12, path = [], ways = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    // close together over the ball, where the ribbon bends
    const f = (j / m - 0.5) * 2, t = f * (PI / n) * (0.55 + 0.45 * f * f), a = (TAU * i) / n + t, x = t * rm;
    path.push([rm * cos(a), max(flat, sqrt(max(0, over * over - x * x))), rm * sin(a)]);
    ways.push([cos(a), 0, sin(a)]);
  }
  k.sweep(path, [[-0.1, -wide], [0.06, -wide], [0.12, -wide * 0.5], [0.12, wide * 0.5], [0.06, wide], [-0.1, wide]], stuff,
    { closed: true, smooth: false, up: ways, crease: 40 });
  const head = min(0.8, ball * 0.24);
  for (let i = 0; i < n; i++) {
    const a = (TAU * (i + 0.5)) / n;
    k.move(rm * cos(a), flat + 0.1, rm * sin(a), () => k.rod(head, 0, head * 0.42, stuff, { bevel: head * 0.3, n: 10, ends: [false, true] }));
  }
}

/** Moulded nylon, or turned from laminated cloth: a ring below, and between the balls horns that they snap into */
function crown(k, s, b) {
  const { n, rm, ball } = b, stuff = cageStuff(s, b), half = ball * (b.kind === 'thin' ? 0.52 : 0.62), step = 360 / n,
    clear = min(step * 0.42, asin(min(0.9, (ball * 1.02) / rm)) * (180 / PI)), high = ball * (b.kind === 'thin' ? 0.45 : 0.72);
  k.tube(rm + half, rm - half, -ball * 0.95, -ball * 0.5, stuff, { bevel: 0, n: 40 });
  for (let i = 0; i < n; i++) k.lathe([[rm - half, -ball * 0.6], [rm + half, -ball * 0.6], [rm + half, high],
    [rm - half, high]], stuff, { closed: true, from: i * step + clear, to: (i + 1) * step - clear, n: 90, bevel: min(0.2, ball * 0.15) });
}

/** Rubber on a steel ring, snapped into a groove of the outer ring, with a lip on the inner one */
function seal(k, { h, i1, o0, gap }) {
  const at = (r, y) => [r, -h + y], lip = min(0.5, gap * 0.06);
  k.lathe([at(i1 + 0.04, lip * 2), at(i1 + 0.05, lip * 0.5), at(i1 + lip, lip * 0.35), at(i1 + lip * 1.6, lip * 0.9), at(o0 - lip * 1.8, lip * 0.9),
    at(o0 - lip * 1.2, lip * 0.4), at(o0 + lip * 0.4, lip * 0.45), at(o0 + lip * 0.55, lip * 2)], ['rubber', '#17181a'],
    { bevel: 0.08, crease: 25, n: sides(k, o0) });
}

/** Sheet steel, pressed with a step and rolled into the outer ring */
function shield(k, { h, i1, o0, gap }) {
  const at = (r, y) => [r, -h + y], e = gap * 0.05;
  k.lathe([at(i1 + 0.09, e * 4), at(i1 + 0.09, e * 1.6), at(i1 + gap * 0.09, e * 1.6), at(i1 + gap * 0.11, e * 2.6), at(o0 - gap * 0.1, e * 2.6),
    at(o0 - gap * 0.08, e), at(o0 + 0.02, e)], { stuff: 'stainless', gloss: 0.1 }, { bevel: 0.05, crease: 20, n: sides(k, o0) });
}

// ---------------------------------------------------------------------------------------------------------------
// Needles

/** As thin as the needles allow, or lying flat between two washers. s: { d, od, w } */
export function needlebearing(k, s, entry) {
  if (entry.spec?.thrust ?? s.w < (s.od - s.d) * 0.6) flatNeedles(k, s); else drawnCup(k, s);
}

/** A cup drawn from thin sheet: its lips are rolled in over a cage full of needles that run straight on the shaft */
function drawnCup(k, s) {
  const ri = s.d / 2, ro = s.od / 2, h = s.w / 2, wall = max(0.4, (ro - ri) * 0.36), needle = (ro - wall - ri) / 2, rp = ri + needle,
    lip = ri + needle * 0.55, t = wall * 0.75, end = h - t, n = max(9, floor((TAU * rp) / (needle * 2.9))), dark = s.d >= 18;
  k.lathe([[lip, -h, 0.12], [ro, -h, wall * 1.2], [ro, h, wall * 1.2], [lip, h, 0.12], [lip, end, 0.05], [ro - wall, end, 0.1],
    [ro - wall, -end, 0.1], [lip, -end, 0.05]], GROUND, { closed: true, crease: 30, n: sides(k, ro) });
  const long = end - 0.75, cage = dark ? ['nylon-glass', '#1c1d20'] : { stuff: 'spring-steel', gloss: 0.1 }, step = 360 / n,
    wide = asin(min(0.9, (needle * 0.86) / rp)) * (180 / PI);
  k.around(n, () => {
    const line = k.near ? [[needle * 0.7, -long], [needle, -long + needle * 0.35], [needle, long - needle * 0.35], [needle * 0.7, long]]
      : [[needle, -long], [needle, long]];
    k.lathe(line, ['chrome', '#c6c9cf'], { u: rp, from: 85, to: 275, n: k.fine(18, 6), caps: false, bevel: 0, crease: 25 });
  });
  k.shade(0.9, () => {
    for (let i = 0; i < n; i++) k.lathe([[ri + needle * 0.28, -long], [rp + needle * 0.1, -long], [rp + needle * 0.1, long],
      [ri + needle * 0.28, long]],
      cage, { closed: true, from: i * step + wide, to: (i + 1) * step - wide, n: 40, bevel: 0, caps: false });
    for (const y of [-1, 1]) k.tube(rp + needle * 0.7, ri + needle * 0.28, y > 0 ? long : -end + 0.05, y > 0 ? end - 0.05 : -long, cage,
      { bevel: 0.08 });
  });
  ringPrint(k, h, 1, (lip + ro) / 2 - wall * 0.12, (ro - lip) * 0.82, `${s.d} x ${s.od} x ${s.w}`, null, { most: 1.3 });
}

/** A star of needles in a flat cage, and a hardened washer on each side. The upper one leaves the rim of the cage free */
function flatNeedles(k, s) {
  const ri = s.d / 2, ro = s.od / 2, h = s.w / 2, washer = s.w * 0.25, needle = s.w * 0.24, wide = ro - ri, free = min(1.6, wide * 0.17),
    n = max(12, floor((TAU * (ri + wide * 0.3)) / (needle * 2.75))), from = ri + wide * 0.16, to = ro - wide * 0.05;
  k.tube(ro, ri, -h, -h + washer, GROUND, { bevel: 0.2, n: sides(k, ro) });
  k.tube(ro - free, ri, h - washer, h, GROUND, { bevel: 0.2, n: sides(k, ro) });
  const cage = { stuff: 'bronze', gloss: 0.1 }, gone = k.near ? asin(min(0.9, (needle * 1.04) / ro)) * (180 / PI) : 0, step = 360 / n;
  k.shade(0.95, () => {
    k.tube(ri + wide * 0.16, ri + 0.15, -needle * 0.8, needle * 0.8, cage, { bevel: 0.1 });
    if (!k.near) { k.tube(ro - 0.2, ro - free * 1.6, -needle * 0.8, needle * 0.8, cage, { bevel: 0 }); return; }
    for (let i = 0; i < n; i++) k.lathe([[ro - free * 1.7, -needle * 0.8], [ro - 0.15, -needle * 0.8], [ro - 0.15, needle * 0.8],
      [ro - free * 1.7, needle * 0.8]], cage, { closed: true, from: i * step + gone, to: (i + 1) * step - gone, n: 48, bevel: 0.12 });
    k.around(n, () => k.lathe([[0, ro - free * 1.8], [needle, ro - free * 1.8, 0], [needle, to - needle * 0.45], [needle * 0.62, to - needle * 0.1],
      [0, to]],
      ['chrome', '#c6c9cf'], { axis: 'x', n: 12, crease: 70, bevel: 0 }));
  });
  if (from < to) ringPrint(k, h, 1, (ri + ro - free) / 2, wide - free, `${s.d} x ${s.od} x ${s.w}`, null, { most: 1.6 });
}

// ---------------------------------------------------------------------------------------------------------------

/** Pressed from bronze powder and soaked in oil: matt and dark outside, burnished where the shaft runs. The collar is at -Y */
export function bush(k, s) {
  const ri = s.d / 2, ro = s.od / 2, h = s.w / 2, f = (s.flange ?? s.od) / 2, wall = ro - ri, c = min(0.6, wall * 0.3), n = sides(k, f),
    lip = s.flange ? max(1, wall * 0.9) : 0,
    body = s.bronze ? { stuff: 'aluminium-blasted', colour: '#c79b62', gloss: 0.25 } : ['delrin', '#4c5a49'],
    bore = s.bronze ? { stuff: 'bronze', colour: '#d0a468', gloss: 0.35 } : ['delrin', '#4c5a49'];
  k.lathe([[ri + c, -h, 0], ...(s.flange ? [[f, -h, min(0.35, c)], [f, -h + lip, min(0.35, c)],
    [ro, -h + lip, k.near ? min(0.5, (f - ro) * 0.3) : 0]]
    : [[ro, -h, c]]), [ro, h, c], [ri + c, h, 0]], body, { crease: 25, n });
  k.lathe([[ri + c, h, 0], [ri, h - c, 0], [ri, -h + c, 0], [ri + c, -h, 0]], bore, { inside: true, crease: 25, n: sides(k, ri) });
  if (s.flange) ringPrint(k, -h, -1, (f + ri + c) / 2, f - ri - c, `${s.d} x ${s.od} x ${s.w}`, null, { stuff: ['ink', '#4a3216'], most: 1.7 });
  else ringPrint(k, h, 1, (ro + ri) / 2, wall - c, `${s.d} x ${s.od} x ${s.w}`, null, { stuff: ETCHED });
}
