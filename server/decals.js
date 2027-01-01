// The pictures agents have brought to stick on their robots (core/fun: own-picture). Each is kept here as it came, under a name made of its size and a
// mark of its bytes: a robot's design has only that name in it, and the picture is still there without the net, after a restart, for a robot that was
// handed in long ago and for the replay of its fight. Only abandoned writes are swept up. A picture's id may still be in somebody's notebook.
//
//   new Decals(folder, { net, room })          tests can give a smaller allowance in bytes and a stand-in for the net (bring.js)
//   await bring(given) → { id, kind, w, h, clear, fresh }      given: an address, a path, a data: URL, or the id of one that is here. fresh: it was not here yet
//   await bringMany([{ given, name }], left)  checks the whole order before putting away anything new. left: how many more this builder may bring
//   send(id, res)                              the file, to the page
//   shrink(folder, id) → Promise of a boolean  makes the small copy the drawings need, in a worker: whether it could
//   smallCopy(folder, id) → { w, h, px, card } that copy; card: true when there is none, and it is a card that stands for it
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { bring } from './bring.js';
import { headOf, MOST_DOTS, MOST_SIDE, readWebp, SMALL, smallOf } from './pixels.js';
import { word } from './util.js';

const TYPES = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
const NAME = /^pic-(\d{1,5})x(\d{1,5})-[0-9a-f]{16}$/;
const LEAST_SIDE = 8, LONGEST = 20;
// Reserve the worst case for every small copy too, even before the worker has made it. That bounds the number of files as well.
const ROOM = 1024 ** 3, COPY = SMALL * SMALL * 4 + 1024, DAY = 24 * 3600 * 1000;
const HALF = /^(pic-\d{1,5}x\d{1,5}-[0-9a-f]{16})\.(png|jpeg|gif|webp|small)\.[abcdefghjkmnpqrstuvwxyz23456789]{6}\.new$/;

function used(folder) {
  let size = 0;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const { name } = entry, file = path.join(folder, name), ext = path.extname(name).slice(1);
    if (Object.hasOwn(TYPES, ext) && NAME.test(path.basename(name, '.' + ext))) {
      try { size += fs.statSync(file).size + COPY; } catch { size = Infinity; }     // cannot tell how much room is left: take no new files
    } else if (HALF.test(name)) {
      try { if (fs.statSync(file).mtimeMs < Date.now() - DAY) fs.unlinkSync(file); } catch { /* still in use */ }
    }
  }
  return size;
}

function write(file, bytes) {
  const half = `${file}.${word(6)}.new`;
  try {
    fs.writeFileSync(half, bytes, { flag: 'wx' });
    fs.renameSync(half, file);
  } catch (error) {
    if (error.code !== 'EEXIST') try { fs.unlinkSync(half); } catch { /* retry at the next start */ }
    throw error;
  }
}

export class Decals {
  constructor(folder, { net, room = ROOM } = {}) {
    Object.assign(this, { folder, net });
    fs.mkdirSync(folder, { recursive: true });
    this.left = room - used(folder);
  }

  /** The kind of a picture that is here, or undefined */
  kindOf(id) { return NAME.test(id) ? Object.keys(TYPES).find((kind) => fs.existsSync(path.join(this.folder, `${id}.${kind}`))) : undefined; }

  async bring(given) { return (await this.bringMany([{ given }]))[0]; }

  async read(given) {
    const asked = String(given).trim(), here = this.kindOf(asked);
    if (/^pic-/.test(asked) && !here) throw new Error(`There is no picture ${asked.slice(0, 60)} here. Give its address or the path of the file, and it is brought.`);
    const bytes = here ? fs.readFileSync(path.join(this.folder, `${asked}.${here}`)) : await bring(asked, this.net ? { net: this.net } : {});
    const { kind, w, h, clear } = headOf(bytes), long = Math.max(w, h), short = Math.min(w, h);
    if (w * h > MOST_DOTS || long > MOST_SIDE) throw new Error(`That picture is ${w} x ${h} dots, and ${MOST_DOTS / 1e6} million (${MOST_SIDE} on a side) are the most. Bring a smaller copy: about 1000 on its longer side are all that is ever shown.`);
    if (short < LEAST_SIDE || long > short * LONGEST) throw new Error(`That picture is ${w} x ${h} dots. It has to be at least ${LEAST_SIDE} on its shorter side, and not more than ${LONGEST} times as long as it is wide.`);
    const id = `pic-${w}x${h}-${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}`;
    return { id, kind, w, h, clear, bytes };
  }

  async bringMany(order, left = Infinity) {
    const found = await Promise.all(order.map(async ({ given, name }) => {
      try { return await this.read(given); } catch (error) { if (!name) throw error; throw new Error(`${name}: ${error.message}`); }
    }));
    // No await between checking and writing. Another builder may have brought the same picture while we were reading.
    const fresh = new Set();
    let size = 0;
    for (const pic of found) {
      pic.fresh = !fresh.has(pic.id) && !this.kindOf(pic.id);
      if (pic.fresh) { fresh.add(pic.id); size += pic.bytes.length + COPY; }
    }
    if (fresh.size > left) throw new Error(`${left ? `You can bring ${left} more ${left === 1 ? 'picture' : 'pictures'}.` : 'You have brought as many pictures as you can.'} Use one you have brought before by its id.`);
    if (size && size > this.left) throw new Error('There is no room for those new pictures. Use the id of one you have brought before.');
    for (const { fresh, id, kind, bytes } of found) if (fresh) {
      write(path.join(this.folder, `${id}.${kind}`), bytes);
      this.left -= bytes.length + COPY;
    }
    return found.map(({ bytes, ...pic }) => pic);
  }

  // Whatever is in the file, it goes out as a picture and as nothing else
  send(id, res) {
    const kind = this.kindOf(id);
    if (!kind) return res.writeHead(404, { 'content-type': 'text/plain' }).end('Nothing here.');
    return res.writeHead(200, {
      'content-type': TYPES[kind], 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=31536000, immutable',
    }).end(fs.readFileSync(path.join(this.folder, `${id}.${kind}`)));
  }
}

// ---- the small copy: two numbers and the dots, packed

export async function shrink(folder, id) {
  if (!folder || !NAME.test(id)) return false;
  const file = path.join(folder, `${id}.small`), kind = Object.keys(TYPES).find((k) => fs.existsSync(path.join(folder, `${id}.${k}`)));
  if (saved(file)) return true;
  const small = kind ? await smallOf(fs.readFileSync(path.join(folder, `${id}.${kind}`))) : null;
  if (!small) return false;
  save(file, small);
  return true;
}

function save(file, small) {
  const head = Buffer.alloc(4);
  head.writeUInt16LE(small.w, 0); head.writeUInt16LE(small.h, 2);
  write(file, Buffer.concat([head, zlib.deflateRawSync(small.px)]));
}

function saved(file) {
  try {
    const all = fs.readFileSync(file), w = all.readUInt16LE(0), h = all.readUInt16LE(2);
    if (!w || !h || w > SMALL || h > SMALL) return null;
    const px = zlib.inflateRawSync(all.subarray(4), { maxOutputLength: w * h * 4 });
    return px.length === w * h * 4 ? { w, h, px } : null;
  } catch { return null; }
}

const lately = new Map();
export function smallCopy(folder, id) {
  const file = folder && NAME.test(id) && path.join(folder, `${id}.small`);
  if (lately.has(file)) return lately.get(file);
  let copy = file && saved(file);
  if (file && !copy) {
    // WebPs brought before the worker could read them have no small file. Mend just those that somebody draws again.
    try {
      copy = readWebp(fs.readFileSync(path.join(folder, `${id}.webp`)));
      if (copy) save(file, copy);
    } catch { /* missing original or no space for the small copy */ }
  }
  if (!copy) return card(...(NAME.exec(id)?.slice(1).map(Number) ?? [4, 3]));
  if (lately.size > 30) lately.delete(lately.keys().next().value);
  lately.set(file, copy);
  return copy;
}

// What stands for a picture that cannot be read here: a white card with a frame, two hills and a sun on it
function card(wide, high) {
  const k = 96 / Math.max(wide, high), w = Math.max(8, Math.round(wide * k)), h = Math.max(8, Math.round(high * k)), px = Buffer.alloc(w * h * 4), edge = Math.max(1, Math.round(Math.min(w, h) * 0.05)), u = Math.min(w, h) * 0.8;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (x - w / 2) / u, b = (h / 2 - y) / u, frame = x < edge || y < edge || x >= w - edge || y >= h - edge;
    const hill = Math.abs(a) < 0.5 && b > -0.36 && (b < 0.12 - Math.abs(a + 0.16) * 1.1 || b < -0.02 - Math.abs(a - 0.24) * 0.9), sun = Math.hypot(a - 0.24, b - 0.24) < 0.09;
    px.set(frame ? [120, 122, 126, 255] : hill ? [150, 160, 150, 255] : sun ? [214, 178, 84, 255] : [240, 239, 233, 255], (y * w + x) * 4);
  }
  return { w, h, px, card: true };
}
