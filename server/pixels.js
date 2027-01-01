// Picture files that agents bring for their robots (decals.js), as far as this side has to know them: what one is and how large, read from its first
// bytes before anything in it is unpacked, and a small copy of it, for the drawings agents get and for what can be said about its colours. What the
// person sees is the file itself, read by the browser.
//
//   headOf(bytes)     → { kind: 'png' | 'jpeg' | 'gif' | 'webp', w, h, clear } or null: not a picture of these four. clear: parts of it may be see-through
//   smallOf(bytes)    → Promise of { w, h, px } (red, green, blue, how solid, a byte each), at most SMALL on its longer side, or null: no way to read it
//                       here (damaged, or a WebP and no local ffmpeg)
//   wordsOn(small)    → 'mostly dark red (#7a1c20) and white (#f4f1ea), about 40% of it see-through'
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';

export const SMALL = 256;
export const MOST_DOTS = 25e6, MOST_SIDE = 10000, MOST_BYTES = 8e6;
const { abs, ceil, cos, max, min, round } = Math;

// ---- what it is

const HEADS = { png: pngHead, jpeg: jpegHead, gif: gifHead, webp: webpHead };
export function headOf(bytes) {
  for (const [kind, read] of Object.entries(HEADS)) {
    let head = null;
    try { head = read(bytes); } catch { /* it ends in the middle of its first lines */ }
    if (head?.w > 0 && head.h > 0) return { kind, w: head.w, h: head.h, clear: !!head.clear };
  }
  return null;
}

function pngHead(b) {
  if (b.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n' || b.toString('latin1', 12, 16) !== 'IHDR') return null;
  const head = { w: b.readUInt32BE(16), h: b.readUInt32BE(20), depth: b[24], kind: b[25], woven: b[28], data: [], clear: b[25] > 3 };
  for (let at = 33; at + 8 <= b.length;) {
    const size = b.readUInt32BE(at), name = b.toString('latin1', at + 4, at + 8), body = b.subarray(at + 8, at + 8 + size);
    if (name === 'PLTE') head.colours = body;
    else if (name === 'tRNS') { head.holes = body; head.clear = true; }
    else if (name === 'IDAT') head.data.push(body);
    else if (name === 'IEND') break;
    at += size + 12;
  }
  return head;
}

// The parts a JPEG is made of: [mark, where it begins, how long]. after(): the one that was handed out last reached to here
function* parts(b) {
  for (let at = 2; at + 4 <= b.length;) {
    if (b[at] !== 0xff || b[at + 1] === 0 || b[at + 1] === 0xff || (b[at + 1] >= 0xd0 && b[at + 1] <= 0xd8) || b[at + 1] === 1) { at++; continue; }
    if (b[at + 1] === 0xd9) return;
    const size = b.readUInt16BE(at + 2), next = yield [b[at + 1], at + 4, size - 2];
    at = next ?? at + 2 + size;
  }
}

function jpegHead(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let turned = 1;
  for (const [mark, at, size] of parts(b)) {
    if (mark === 0xe1 && b.toString('latin1', at, at + 6) === 'Exif\0\0') turned = wayUp(b.subarray(at + 6, at + size)) ?? turned;
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
      if (mark > 0xc2) return null;                                                  // kinds no browser shows
      const h = b.readUInt16BE(at + 1), w = b.readUInt16BE(at + 3);
      return turned > 4 ? { w: h, h: w, turned } : { w, h, turned };
    }
  }
  return null;
}
// Cameras write how they were held beside the picture instead of turning it
function wayUp(b) {
  try {
    const little = b.toString('latin1', 0, 2) === 'II', short = (at) => (little ? b.readUInt16LE(at) : b.readUInt16BE(at)), list = little ? b.readUInt32LE(4) : b.readUInt32BE(4);
    for (let k = 0, n = short(list); k < n; k++) if (short(list + 2 + k * 12) === 0x112) { const way = short(list + 10 + k * 12); return way >= 1 && way <= 8 ? way : 1; }
  } catch { /* no word about it */ }
  return null;
}

function gifHead(b) {
  if (!/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return null;
  const head = { w: b.readUInt16LE(6), h: b.readUInt16LE(8) }, tableAt = (at, flags) => (flags & 0x80 ? b.subarray(at, at + 3 * 2 ** ((flags & 7) + 1)) : null);
  let at = 13;
  head.colours = tableAt(at, b[10]);
  at += head.colours?.length ?? 0;
  while (b[at] === 0x21) {                                                          // what is said before the first picture: only what in it is see-through matters
    if (b[at + 1] === 0xf9 && b[at + 3] & 1) { head.clear = true; head.hole = b[at + 6]; }
    for (at += 2; b[at]; at += b[at] + 1);
    at++;
  }
  if (b[at] !== 0x2c) return null;
  const own = tableAt(at + 10, b[at + 9]);
  return { ...head, colours: own ?? head.colours, x: b.readUInt16LE(at + 1), y: b.readUInt16LE(at + 3), wide: b.readUInt16LE(at + 5), high: b.readUInt16LE(at + 7), woven: b[at + 9] & 0x40, at: at + 10 + (own?.length ?? 0) };
}

function webpHead(b) {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1, clear: b[20] & 0x10 };
  if (kind === 'VP8L' && b[20] === 0x2f) { const bits = b.readUInt32LE(21); return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1, clear: (bits >>> 28) & 1 }; }
  if (kind === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a) return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  return null;
}

// ---- the small copy

const READ = { png: readPng, jpeg: readJpeg, gif: readGif, webp: readWebp };
export async function smallOf(bytes) {
  try { return await READ[headOf(bytes).kind]?.(bytes) ?? null; } catch { return null; }
}

// Only in the worker that draws. Old pictures without a small copy can still be read on the first drawing after a restart.
// No address, filename or option comes from a builder. Read one WebP frame from the pipe, never more than SMALL² dots back.
export function readWebp(bytes) {
  if (!bytes || bytes.length > MOST_BYTES) return null;
  const head = headOf(bytes);
  if (head?.kind !== 'webp' || head.w * head.h > MOST_DOTS || max(head.w, head.h) > MOST_SIDE) return null;
  const k = min(1, SMALL / max(head.w, head.h)), w = max(1, round(head.w * k)), h = max(1, round(head.h * k));
  const animated = bytes.toString('latin1', 12, 16) === 'VP8X' && (bytes[20] & 2);
  const { status, stdout: px } = spawnSync('ffmpeg', [
    '-v', 'error', '-nostdin', '-filter_threads', '1', '-threads', '1', '-max_pixels', String(MOST_DOTS),
    '-protocol_whitelist', 'pipe', '-f', animated ? 'webp_anim' : 'webp_pipe', '-noautorotate', '-i', 'pipe:0',
    '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area`, '-threads', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1',
  ], { input: bytes, windowsHide: true, timeout: 4000, maxBuffer: SMALL * SMALL * 4 });
  return status === 0 && px?.length === w * h * 4 ? { w, h, px } : null;
}

// Gathers the dots of a picture in whatever order they come, and gives the mean of those that fall together. A dot nobody can see has no colour
function sieve(w, h) {
  const k = min(1, SMALL / max(w, h)), W = max(1, round(w * k)), H = max(1, round(h * k)), sum = new Float64Array(W * H * 5);
  return {
    put(x, y, r, g, b, solid = 255) {
      const at = (((y * H) / h | 0) * W + ((x * W) / w | 0)) * 5;
      sum[at] += r * solid; sum[at + 1] += g * solid; sum[at + 2] += b * solid; sum[at + 3] += solid; sum[at + 4]++;
    },
    done() {
      const px = Buffer.alloc(W * H * 4);
      for (let k = 0; k < W * H; k++) {
        const s = sum[k * 5 + 3];
        if (s) for (let j = 0; j < 3; j++) px[k * 4 + j] = round(sum[k * 5 + j] / s);
        px[k * 4 + 3] = round(s / max(1, sum[k * 5 + 4]));
      }
      return { w: W, h: H, px };
    },
  };
}

const PLAIN = [[0, 0, 1, 1]], WOVEN = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
async function readPng(bytes) {
  const { w, h, depth, kind, woven, data, colours, holes } = pngHead(bytes), many = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind], out = sieve(w, h), full = 2 ** depth - 1, step = max(1, (many * depth) >> 3);
  const passes = (woven ? WOVEN : PLAIN).map(([x, y, dx, dy]) => ({ x, y, dx, dy, w: ceil((w - x) / dx), h: ceil((h - y) / dy) })).filter((p) => p.w > 0 && p.h > 0);
  let pass = 0, row = 0, line = null, above = null, got = 0;
  const value = (k) => (depth === 8 ? line[k + 1] : depth === 16 ? (line[k * 2 + 1] << 8) | line[k * 2 + 2] : (line[((k * depth) >> 3) + 1] >> (8 - depth - ((k * depth) & 7))) & full);
  const hole = holes && kind === 0 ? [holes.readUInt16BE(0)] : holes && kind === 2 ? [0, 2, 4].map((k) => holes.readUInt16BE(k)) : null, v = [0, 0, 0, 0];
  const finished = () => {
    const { x, y, dx, dy, w: wide } = passes[pass], how = line[0];
    for (let k = 1; k < line.length; k++) {
      const a = k > step ? line[k - step] : 0, b = above ? above[k] : 0, c = above && k > step ? above[k - step] : 0;
      if (how === 1) line[k] += a; else if (how === 2) line[k] += b; else if (how === 3) line[k] += (a + b) >> 1;
      else if (how === 4) { const pa = abs(b - c), pb = abs(a - c), pc = abs(a + b - 2 * c); line[k] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    for (let k = 0; k < wide; k++) {
      for (let j = 0; j < many; j++) v[j] = value(k * many + j);
      const X = x + k * dx, Y = y + row * dy, s = (n) => (n / full) * 255;
      if (kind === 3) out.put(X, Y, colours[v[0] * 3], colours[v[0] * 3 + 1], colours[v[0] * 3 + 2], holes?.[v[0]] ?? 255);
      else if (many < 3) out.put(X, Y, s(v[0]), s(v[0]), s(v[0]), many === 2 ? s(v[1]) : hole?.[0] === v[0] ? 0 : 255);
      else out.put(X, Y, s(v[0]), s(v[1]), s(v[2]), many === 4 ? s(v[3]) : hole?.every((n, j) => n === v[j]) ? 0 : 255);
    }
    above = line; line = null; got = 0;
    if (++row === passes[pass].h) { pass++; row = 0; above = null; }
  };
  // Unpacked bit by bit and no further than the picture goes: whatever else is packed in there stays packed
  const unpack = zlib.createInflate({ chunkSize: 1 << 17 });
  unpack.end(Buffer.concat(data));
  for await (const piece of unpack) {
    for (let at = 0; at < piece.length && pass < passes.length;) {
      line ??= Buffer.alloc(1 + ceil((passes[pass].w * many * depth) / 8));
      const n = piece.copy(line, got, at);
      at += n; got += n;
      if (got === line.length) finished();
    }
    if (pass === passes.length) break;
  }
  return out.done();
}

function readGif(b) {
  const g = gifHead(b), out = sieve(g.w, g.h), pieces = [], least = b[g.at];
  if (!g.colours) return null;
  for (let at = g.at + 1; b[at]; at += b[at] + 1) pieces.push(b.subarray(at + 1, at + 1 + b[at]));
  const data = Buffer.concat(pieces), stop = 2 ** least, before = new Uint16Array(4096), last = new Uint8Array(4096), pile = new Uint8Array(4097), dots = Buffer.alloc(g.wide * g.high, g.hole ?? 0);
  for (let k = 0; k < stop; k++) last[k] = k;
  let wide = least + 1, next = stop + 2, old = -1, first = 0, bits = 0, have = 0, n = 0;
  for (let at = 0; n < dots.length;) {
    while (have < wide && at < data.length) { bits |= data[at++] << have; have += 8; }
    if (have < wide) break;
    const code = bits & (2 ** wide - 1);
    bits >>>= wide; have -= wide;
    if (code === stop + 1) break;
    if (code === stop) { wide = least + 1; next = stop + 2; old = -1; continue; }
    let c = code, high = 0;
    if (code >= next) { pile[high++] = first; c = old; }
    if (c < 0 || code > next) return null;
    while (c >= stop) { pile[high++] = last[c]; c = before[c]; }
    pile[high++] = first = c;
    while (high && n < dots.length) dots[n++] = pile[--high];
    if (old >= 0 && next < 4096) { before[next] = old; last[next++] = first; if (next === 2 ** wide && wide < 12) wide++; }
    old = code;
  }
  const rows = Array.from({ length: g.high }, (_, k) => k), order = g.woven ? [...rows.filter((y) => y % 8 === 0), ...rows.filter((y) => y % 8 === 4), ...rows.filter((y) => y % 4 === 2), ...rows.filter((y) => y % 2)] : rows;
  if (g.wide < g.w || g.high < g.h) for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (x < g.x || y < g.y || x >= g.x + g.wide || y >= g.y + g.high) out.put(x, y, 0, 0, 0, 0);
  order.forEach((y, r) => {
    for (let x = 0; x < g.wide && g.x + x < g.w && g.y + y < g.h; x++) { const c = dots[r * g.wide + x]; out.put(g.x + x, g.y + y, g.colours[c * 3] ?? 0, g.colours[c * 3 + 1] ?? 0, g.colours[c * 3 + 2] ?? 0, c === g.hole ? 0 : 255); }
  });
  return out.done();
}

// A JPEG keeps squares of 8 by 8 dots as waves, the long ones first. A small copy needs only the longest of them: N of 8 each way. What a
// progressive one says later about waves it has named before (the last bit or two) is left out: nobody would see it here
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
function readJpeg(b) {
  const { turned } = jpegHead(b), q = [], tables = [], walk = parts(b);
  let w = 0, h = 0, N = 8, across = 0, down = 0, all = [], place = [], rest = 0, grown = false, adobe = null;
  for (let step = walk.next(); !step.done;) {
    const [mark, from, size] = step.value, end = from + size;
    let next;
    if (mark === 0xdb) for (let at = from; at < end;) { const two = b[at] >> 4, t = q[b[at++] & 15] = []; for (let k = 0; k < 64; k++, at += two ? 2 : 1) t[ZIGZAG[k]] = two ? b.readUInt16BE(at) : b[at]; }
    else if (mark === 0xc4) for (let at = from; at < end;) { const which = b[at], many = b.subarray(at + 1, at + 17), n = many.reduce((s, x) => s + x, 0); tables[which] = { many, values: b.subarray(at + 17, at + 17 + n) }; at += 17 + n; }
    else if (mark === 0xdd) rest = b.readUInt16BE(from);
    else if (mark === 0xee && b.toString('latin1', from, from + 5) === 'Adobe') adobe = b[from + 11];
    else if (mark >= 0xc0 && mark <= 0xc2) {
      grown = mark === 0xc2; h = b.readUInt16BE(from + 1); w = b.readUInt16BE(from + 3);
      N = [1, 2, 4].find((n) => (max(w, h) * n) / 8 >= SMALL) ?? 8;
      place = ZIGZAG.map((z) => ((z >> 3) < N && (z & 7) < N ? (z >> 3) * N + (z & 7) : -1));
      all = Array.from({ length: b[from + 5] }, (_, k) => ({ id: b[from + 6 + k * 3], x: b[from + 7 + k * 3] >> 4, y: b[from + 7 + k * 3] & 15, q: b[from + 8 + k * 3] }));
      across = max(...all.map((c) => c.x)); down = max(...all.map((c) => c.y));
      for (const c of all) {
        Object.assign(c, { w: ceil(ceil((w * c.x) / across) / 8), h: ceil(ceil((h * c.y) / down) / 8), wide: ceil(w / 8 / across) * c.x, high: ceil(h / 8 / down) * c.y });
        c.waves = new Int16Array(c.wide * c.high * N * N);
      }
    } else if (mark === 0xda) {
      const n = b[from], list = Array.from({ length: n }, (_, k) => { const c = all.find((o) => o.id === b[from + 1 + k * 2]), t = b[from + 2 + k * 2]; c.long = tables[t >> 4]; c.short = tables[16 + (t & 15)]; return c; });
      const [first, last, bits] = b.subarray(from + 1 + n * 2), again = bits >> 4;
      if (!again || !first) next = scan(end, list, { first, last: grown ? last : 63, again, low: grown ? bits & 15 : 0 });
    }
    step = walk.next(next);
  }

  // One run through the squares → where it ends
  function scan(at, list, { first, last, again, low }) {
    let byte = 0, have = 0, skip = 0;
    const bit = () => {
      if (!have) { byte = b[at] ?? 0; if (byte === 0xff && b[at + 1]) return 0; at += byte === 0xff ? 2 : 1; have = 8; }     // a mark: this stretch is over, and what is missing is nought
      return (byte >> --have) & 1;
    };
    const symbol = ({ many, values }) => { let code = 0, low = 0, n = 0; for (let l = 0; l < 16; l++) { code |= bit(); if (code - many[l] < low) return values[n + code - low]; n += many[l]; low = (low + many[l]) << 1; code <<= 1; } return 0; };
    const number = (size) => { let v = 0; for (let k = 0; k < size; k++) v = (v << 1) | bit(); return v; }, signed = (size) => { const v = number(size); return size && v < 2 ** (size - 1) ? v - 2 ** size + 1 : v; };
    const square = (c, x, y) => {
      const to = (y * c.wide + x) * N * N, put = (k, v) => { if (place[k] >= 0) c.waves[to + place[k]] = v; };
      let k = first;
      if (!k) { if (again) { if (bit()) c.waves[to] |= 1 << low; } else { c.before += signed(symbol(c.long)); put(0, c.before * (1 << low)); } k = 1; }
      if (last && skip) { skip--; return; }
      while (k <= last) {
        const s = symbol(c.short), n = s & 15, zeros = s >> 4;
        if (!n) { if (zeros === 15) { k += 16; continue; } skip = (1 << zeros) - 1 + number(zeros); return; }
        k += zeros; put(k++, signed(n) * (1 << low));
      }
    };
    const [one] = list, alone = list.length === 1, W = alone ? one.w : ceil(w / 8 / across), H = alone ? one.h : ceil(h / 8 / down);
    for (const c of list) c.before = 0;
    for (let k = 0; k < W * H; k++) {
      if (rest && k && k % rest === 0) {
        have = 0; skip = 0;
        while (at < b.length && !(b[at] === 0xff && b[at + 1] >= 0xd0 && b[at + 1] <= 0xd9)) at++;
        if (b[at + 1] === 0xd9) return at;
        at += 2; for (const c of list) c.before = 0;
      }
      const x = k % W, y = (k / W) | 0;
      if (alone) square(one, x, y); else for (const c of list) for (let j = 0; j < c.y; j++) for (let i = 0; i < c.x; i++) square(c, x * c.x + i, y * c.y + j);
    }
    return at;
  }

  // The waves back into dots, N by N for every square
  const wave = Array.from({ length: N * N }, (_, k) => { const x = (k / N) | 0, u = k % N; return Math.sqrt((u ? 2 : 1) / 8) * cos(((2 * x + 1) * u * Math.PI) / (2 * N)); });
  for (const c of all) {
    const t = q[c.q], half = new Float32Array(N * N), line = c.wide * N;
    c.dots = new Uint8ClampedArray(line * c.high * N);
    for (let s = 0; s < c.wide * c.high; s++) {
      const from = s * N * N, to = ((s / c.wide) | 0) * N * line + (s % c.wide) * N;
      for (let v = 0; v < N; v++) for (let x = 0; x < N; x++) { let sum = 0; for (let u = 0; u < N; u++) sum += c.waves[from + v * N + u] * t[v * 8 + u] * wave[x * N + u]; half[v * N + x] = sum; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let sum = 128; for (let v = 0; v < N; v++) sum += half[v * N + x] * wave[y * N + v]; c.dots[to + y * line + x] = sum; }
    }
  }
  const W = ceil((w * N) / 8), H = ceil((h * N) / 8), out = turned > 4 ? sieve(H, W) : sieve(W, H), plain = all.length === 3 ? adobe === 0 || (adobe === null && all[0].id === 82) : adobe !== 2, d = [0, 0, 0, 255];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    for (let k = 0; k < all.length; k++) { const c = all[k]; d[k] = c.dots[(((y * c.y) / down) | 0) * c.wide * N + (((x * c.x) / across) | 0)]; }
    if (all.length < 3) d[1] = d[2] = d[0];
    else if (!plain) { const [Y, u, v] = d; d[0] = Y + 1.402 * (v - 128); d[1] = Y - 0.3441 * (u - 128) - 0.7141 * (v - 128); d[2] = Y + 1.772 * (u - 128); }
    for (let k = 0; k < 3; k++) { d[k] = max(0, min(255, d[k])); if (all.length === 4) d[k] = (d[k] * d[3]) / 255; }            // print shops write their inks the other way round
    const [X, Y] = [[x, y], [W - 1 - x, y], [W - 1 - x, H - 1 - y], [x, H - 1 - y], [y, x], [H - 1 - y, x], [H - 1 - y, W - 1 - x], [y, W - 1 - x]][turned - 1];
    out.put(X, Y, d[0], d[1], d[2]);
  }
  return out.done();
}

// ---- its colours in words, for who cannot look

const NAMES = { red: 0, orange: 30, yellow: 54, green: 120, turquoise: 174, blue: 215, violet: 270, magenta: 305, pink: 340 };
/** What people would call it: [r, g, b] → 'dark green' */
export function called([r, g, b]) {
  const top = max(r, g, b), low = min(r, g, b), much = top - low, light = (top + low) / 510;
  if (much < 26 + 18 * (light > 0.8)) return light < 0.12 ? 'black' : light > 0.92 ? 'white' : light < 0.35 ? 'dark grey' : light > 0.72 ? 'light grey' : 'grey';
  const turn = ((top === r ? (g - b) / much : top === g ? 2 + (b - r) / much : 4 + (r - g) / much) * 60 + 360) % 360, far = (h) => min(abs(turn - h), 360 - abs(turn - h));
  if (turn > 12 && turn < 46 && top < 170) return light < 0.2 ? 'dark brown' : 'brown';
  if (turn > 18 && turn < 60 && light > 0.75) return 'cream';
  return `${light < 0.27 ? 'dark ' : light > 0.76 ? 'pale ' : ''}${Object.entries(NAMES).sort((p, q) => far(p[1]) - far(q[1]))[0][0]}`;
}

export function wordsOn({ w, h, px }) {
  const by = new Map();
  let seen = 0;
  for (let k = 0; k < w * h * 4; k += 4) {
    if (px[k + 3] < 128) continue;
    seen++;
    const key = [0, 1, 2].map((j) => px[k + j] >> 5).join(), one = by.get(key) ?? [0, 0, 0, 0];
    for (let j = 0; j < 3; j++) one[j] += px[k + j];
    one[3]++; by.set(key, one);
  }
  if (!seen) return 'nothing in it can be seen';
  const main = [];
  for (const [r, g, b, n] of [...by.values()].sort((p, q) => q[3] - p[3])) {
    const rgb = [r / n, g / n, b / n], name = called(rgb), like = main.find((m) => m.name === name);
    if (like) like.n += n; else main.push({ rgb, name, n });
  }
  const said = main.sort((p, q) => q.n - p.n).filter((m, k) => !k || m.n > seen * 0.07).slice(0, 4).map(({ rgb, name }) => `${name} (#${rgb.map((x) => round(x).toString(16).padStart(2, '0')).join('')})`), bare = round((1 - seen / (w * h)) * 100);
  return `${said.length > 1 ? 'mostly ' : 'all '}${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]}${bare > 1 ? `, and ${bare}% of it is see-through` : ''}`;
}
