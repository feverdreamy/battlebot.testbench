// Bakes the lettering that is printed, engraved and moulded on parts: National Park in two weights and a few signs, as one picture of
// distances to the edge of every glyph (a distance field), which stays sharp however near the camera comes.
//   node tools/ink.mjs        writes client/parts/ink.js. Needed again only when a character or a sign is added
import fs from 'node:fs';
import os from 'node:os';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const root = fileURLToPath(new URL('..', import.meta.url));
const EM = 64, SPREAD = 6, WIDE = 1024;
const CHARS = Array.from({ length: 95 }, (_, k) => String.fromCharCode(32 + k)).join('') + '°·×±µ²³½–’éöüØ';

// ---- outlines as closed loops of points, y up, in pixels of the picture

function loopsOf(path) {
  const loops = []; let now = [], at = [0, 0];
  const to = (p) => { now.push(p); at = p; };
  for (const c of path.commands) {
    if (c.type === 'M') { now = []; loops.push(now); to([c.x, -c.y]); }
    if (c.type === 'L') to([c.x, -c.y]);
    if (c.type === 'Q' || c.type === 'C') {
      const p = at, q = c.type === 'Q' ? [[c.x1, -c.y1], [c.x, -c.y]] : [[c.x1, -c.y1], [c.x2, -c.y2], [c.x, -c.y]];
      for (let k = 1; k <= 8; k++) {
        let line = [p, ...q]; const t = k / 8;
        while (line.length > 1) line = line.slice(1).map((b, i) => [line[i][0] + (b[0] - line[i][0]) * t, line[i][1] + (b[1] - line[i][1]) * t]);
        to(line[0]);
      }
    }
  }
  return loops.filter((l) => l.length > 2);
}

// ---- signs, drawn in a square of 0..1

const ring = (x, y, r, n = 40) => Array.from({ length: n }, (_, k) => [x + r * Math.cos((k / n) * 2 * Math.PI), y + r * Math.sin((k / n) * 2 * Math.PI)]);
const bar = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const line = (a, b, w) => { const [dx, dy] = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(dx, dy), n = [(-dy / l) * w / 2, (dx / l) * w / 2]; return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]; };
const arc = (x, y, r, from, to, w, n = 26) => { const p = (R, k) => { const a = from + ((to - from) * k) / n; return [x + R * Math.cos(a), y + R * Math.sin(a)]; }; return [...Array.from({ length: n + 1 }, (_, k) => p(r + w / 2, k)), ...Array.from({ length: n + 1 }, (_, k) => p(r - w / 2, n - k))]; };
const BOLT = [[0.58, 1], [0.2, 0.44], [0.46, 0.44], [0.36, 0], [0.8, 0.6], [0.53, 0.6]];
const FLAME = [[0.5, 1], [0.36, 0.78], [0.22, 0.58], [0.17, 0.36], [0.24, 0.16], [0.38, 0.04], [0.5, 0], [0.62, 0.04], [0.77, 0.16], [0.83, 0.36], [0.77, 0.52], [0.68, 0.62], [0.65, 0.48], [0.58, 0.62], [0.56, 0.82]];
const into = (loop, x, y, s) => loop.map(([a, b]) => [x + a * s, y + b * s]);
const TRIANGLE = [[0.5, 0.93], [0.02, 0.07], [0.98, 0.07]], INNER = [[0.5, 0.78], [0.14, 0.145], [0.86, 0.145]];
// Loops count as filled where an odd number of them lies over each other. union: true fills wherever one lies
const SIGNS = {
  warning: { loops: [TRIANGLE, [[0.455, 0.62], [0.545, 0.62], [0.525, 0.33], [0.475, 0.33]], ring(0.5, 0.235, 0.05)] },
  shock: { loops: [TRIANGLE, INNER, into(BOLT, 0.35, 0.19, 0.36)] },
  bolt: { loops: [BOLT] },
  fire: { loops: [TRIANGLE, INNER, into(FLAME, 0.36, 0.18, 0.3)] },
  plus: { loops: [ring(0.5, 0.5, 0.5), ring(0.5, 0.5, 0.42), bar(0.455, 0.22, 0.545, 0.455), bar(0.455, 0.545, 0.545, 0.78), bar(0.22, 0.455, 0.78, 0.545)] },
  minus: { loops: [ring(0.5, 0.5, 0.5), ring(0.5, 0.5, 0.42), bar(0.22, 0.455, 0.78, 0.545)] },
  earth: { union: true, loops: [bar(0.46, 0.5, 0.54, 1), bar(0.1, 0.44, 0.9, 0.52), bar(0.24, 0.27, 0.76, 0.35), bar(0.38, 0.1, 0.62, 0.18)] },
  arrow: { union: true, loops: [bar(0, 0.42, 0.62, 0.58), [[0.55, 0.78], [1, 0.5], [0.55, 0.22]]] },
  turn: { union: true, loops: [arc(0.5, 0.45, 0.36, -0.5, 4.1, 0.1), [[0.13, 0.86], [0.5, 0.94], [0.32, 0.58]]] },
  bin: { union: true, loops: [line([0.26, 0.8], [0.32, 0.12], 0.05), line([0.74, 0.8], [0.68, 0.12], 0.05), line([0.3, 0.14], [0.7, 0.14], 0.05), line([0.18, 0.82], [0.82, 0.82], 0.06), line([0.04, 0.02], [0.96, 0.98], 0.05), line([0.04, 0.98], [0.96, 0.02], 0.05)] },
  recycle: { union: true, loops: [0, 1, 2].flatMap((k) => { const a = (k * 2 * Math.PI) / 3 + 0.3, turn = (l) => l.map(([x, y]) => [0.5 + (x - 0.5) * Math.cos(a) - (y - 0.5) * Math.sin(a), 0.5 + (x - 0.5) * Math.sin(a) + (y - 0.5) * Math.cos(a)]); return [turn(arc(0.5, 0.5, 0.36, 0.5, 2.05, 0.1)), turn([[0.42, 0.98], [0.42, 0.72], [0.2, 0.8]])]; }) },
  dot: { loops: [ring(0.5, 0.5, 0.5)] },
  ring: { loops: [ring(0.5, 0.5, 0.5), ring(0.5, 0.5, 0.4)] },
  block: { loops: [bar(0, 0, 1, 1)] },
  sun: { union: true, loops: [ring(0.5, 0.5, 0.2), ...Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return line([0.5 + 0.28 * Math.cos(a), 0.5 + 0.28 * Math.sin(a)], [0.5 + 0.46 * Math.cos(a), 0.5 + 0.46 * Math.sin(a)], 0.07); })] },
  ip: { loops: [ring(0.5, 0.5, 0.5), ring(0.5, 0.5, 0.43), bar(0.3, 0.3, 0.7, 0.7)] },
};

// ---- distances

function distance(loops, x, y, union) {
  let best = Infinity, odd = false, any = false;
  for (const loop of loops) {
    let inside = false;
    for (let k = 0, j = loop.length - 1; k < loop.length; j = k++) {
      const [ax, ay] = loop[j], [bx, by] = loop[k], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), ex = x - ax - dx * t, ey = y - ay - dy * t;
      best = Math.min(best, ex * ex + ey * ey);
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    if (inside) { odd = !odd; any = true; }
  }
  const d = Math.sqrt(best); return (union ? any : odd) ? d : -d;
}

const cells = [];
function cell(owner, key, loops, advance, union = false) {
  const all = loops.flat(), entry = { owner, key, loops, advance, union };
  if (all.length) {
    entry.x0 = Math.floor(Math.min(...all.map((p) => p[0]))) - SPREAD; entry.x1 = Math.ceil(Math.max(...all.map((p) => p[0]))) + SPREAD;
    entry.y0 = Math.floor(Math.min(...all.map((p) => p[1]))) - SPREAD; entry.y1 = Math.ceil(Math.max(...all.map((p) => p[1]))) + SPREAD;
  }
  cells.push(entry);
}

const faces = {};
for (const [name, weight] of [['text', 500], ['bold', 800]]) {
  const file = fs.readFileSync(`${root}/node_modules/@fontsource/national-park/files/national-park-latin-${weight}-normal.woff`);
  const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)), size = EM / font.unitsPerEm;
  const face = faces[name] = { cap: (font.tables.os2.sCapHeight || 700) * size, glyphs: {}, kern: {} };
  for (const ch of CHARS) {
    const glyph = font.charToGlyph(ch); if (!glyph || (glyph.index === 0 && ch !== ' ')) { console.log(name, 'has no', ch); continue; }
    cell(face.glyphs, ch, loopsOf(glyph.getPath(0, 0, EM)), glyph.advanceWidth * size);
  }
  const plain = CHARS.replace(/[^A-Za-z0-9.,/-]/g, '');
  for (const a of plain) for (const b of plain) { const k = font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b)) * size; if (Math.abs(k) > 0.4) face.kern[a + b] = Math.round(k * 10) / 10; }
}
const signs = {};
for (const [name, { loops, union }] of Object.entries(SIGNS)) cell(signs, name, loops.map((l) => l.map(([x, y]) => [x * EM, y * EM])), EM, union);

// tallest first, row by row
let x = 0, y = 0, row = 0;
for (const c of cells.filter((e) => e.x1 !== undefined).sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0))) {
  const w = c.x1 - c.x0, h = c.y1 - c.y0;
  if (x + w > WIDE) { x = 0; y += row; row = 0; }
  c.x = x; c.y = y; x += w; row = Math.max(row, h);
}
const tall = Math.ceil((y + row) / 4) * 4, data = new Uint8Array(WIDE * tall);
const tidy = (n) => Math.round(n * 100) / 100;
for (const c of cells) {
  if (c.x === undefined) { c.owner[c.key] = [0, 0, 0, 0, 0, 0, tidy(c.advance)]; continue; }
  const w = c.x1 - c.x0, h = c.y1 - c.y0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const d = distance(c.loops, c.x0 + i + 0.5, c.y1 - j - 0.5, c.union);
    data[(c.y + j) * WIDE + c.x + i] = Math.max(0, Math.min(255, Math.round(127.5 + (d / SPREAD) * 127.5)));
  }
  c.owner[c.key] = [c.x, c.y, w, h, c.x0, c.y0, tidy(c.advance)];      // place in the picture, size, lower left corner from the pen, advance
}

function png(w, h, grey) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, body) => { const b = Buffer.concat([Buffer.from(type), body]), out = Buffer.alloc(b.length + 8); out.writeUInt32BE(body.length, 0); b.copy(out, 4); out.writeUInt32BE(crc(b), b.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8;
  const rows = Buffer.alloc((w + 1) * h);
  for (let j = 0; j < h; j++) { rows[j * (w + 1)] = 1; for (let i = 0; i < w; i++) rows[j * (w + 1) + 1 + i] = grey[j * w + i] - (i ? grey[j * w + i - 1] : 0); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const picture = png(WIDE, tall, data);
fs.writeFileSync(`${root}/client/parts/ink.js`, `// Written by tools/ink.mjs: do not edit. Every glyph is [x, y, w, h (pixels in the picture), left, bottom (from the pen), advance], ${EM} pixels to the em.
export const INK = ${JSON.stringify({ size: [WIDE, tall], em: EM, spread: SPREAD, faces, signs })};
export const PICTURE = 'data:image/png;base64,${picture.toString('base64')}';
`);
if (process.argv[2]) fs.writeFileSync(process.argv[2], picture);
console.log(`${cells.length} glyphs on ${WIDE} x ${tall}, ${Math.round(picture.length / 1024)} kB, ${Object.keys(faces.text.kern).length} kerning pairs`);
