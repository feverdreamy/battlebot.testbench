// Small print for the pictures agents get (paper.js). On the page every letter of a part is a square with a piece of one picture on
// it; without a graphics card that is a black bar. Here the picture is read and each letter is cut out of its square. Runs in node.
//   inkOf(corners, uv)  → a flat list of corners, three for each triangle      corners, uv: of one triangle that has print on it
import zlib from 'node:zlib';
import { PICTURE } from '../parts/ink.js';

const { abs, floor, max, min } = Math, CELL = 2.5;           // picture dots to a step across a letter of about 45
let sheet = null;

/** A grey PNG with one byte for each dot, which is what tools/ink.mjs writes */
function read(url) {
  const file = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'), parts = []; let w = 0, h = 0;
  for (let at = 8; at < file.length;) {
    const long = file.readUInt32BE(at), name = file.toString('latin1', at + 4, at + 8), data = file.subarray(at + 8, at + 8 + long);
    if (name === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); if (data[8] !== 8 || data[9] !== 0) throw new Error('The letters are no grey picture.'); }
    if (name === 'IDAT') parts.push(data);
    at += long + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), dots = new Uint8Array(w * h);
  for (let y = 0, r = 0; y < h; y++) {
    const kind = raw[r++];
    for (let x = 0; x < w; x++, r++) {
      const k = y * w + x, a = x ? dots[k - 1] : 0, b = y ? dots[k - w] : 0, c = x && y ? dots[k - w - 1] : 0, p = a + b - c;
      const [pa, pb, pc] = [abs(p - a), abs(p - b), abs(p - c)], guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      dots[k] = raw[r] + [0, a, b, (a + b) >> 1, guess][kind];
    }
  }
  return { w, h, dots };
}

export function inkOf(p, uv) {
  sheet ??= read(PICTURE);
  const { w, h, dots } = sheet, t = uv.map(([u, v]) => [u * w, v * h]), [a, b, c] = t, out = [],
    area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (abs(area) < 1e-6) return out;
  // where a dot of the picture lies on the part
  const weigh = (x, y) => {
    const q = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area, r = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
    return [1 - q - r, q, r];
  };
  const on = ([k0, k1, k2]) => [0, 1, 2].map((j) => p[0][j] * k0 + p[1][j] * k1 + p[2][j] * k2);
  const inked = (x, y) => min(...weigh(x, y)) >= 0 && dots[min(h - 1, max(0, floor(y))) * w + min(w - 1, max(0, floor(x)))] > 127;
  const [x0, x1] = [0, 0].map((_, k) => (k ? max : min)(a[0], b[0], c[0])), [y0, y1] = [0, 0].map((_, k) => (k ? max : min)(a[1], b[1], c[1]));
  for (let y = y0; y < y1; y += CELL) for (let x = x0; x < x1;) {
    if (!inked(x + CELL / 2, y + CELL / 2)) { x += CELL; continue; }
    let to = x + CELL; while (to < x1 && inked(to + CELL / 2, y + CELL / 2)) to += CELL;
    const box = [[x, y], [to, y], [to, y + CELL], [x, y + CELL]].map((q) => on(weigh(...q))), order = area > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of order) out.push(...box[k]);
    x = to;
  }
  return out;
}
