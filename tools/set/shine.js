// Makes the picture of the bare room that metal and paint mirror: public/look/room.shine.bin. To be run after a bake, while
// "node tools/plain.mjs 4751" serves this folder. The page takes the picture itself (shop.html?shine), this only keeps it.
//   node tools/set/shine.js [address]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { toPlanes } from '../../client/house/packed.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
const root = fileURLToPath(new URL('../../', import.meta.url));
const wait = 'for (let k = 0; k < 300 && !globalThis.lab?.shine; k++) await new Promise((r) => setTimeout(r, 200)); return lab.shine();';
const out = execFileSync(process.execPath, [path.join(root, 'tools/shot.mjs'), `${process.argv[2] ?? 'http://127.0.0.1:4751'}/shop.html?shine`, '--size', '640x360', '--js', wait], { maxBuffer: 1e9, encoding: 'utf8' });
const line = out.split('\n').find((l) => l.startsWith('{"size"')); if (!line) throw new Error(out.slice(0, 2000));
const { size, levels, half } = JSON.parse(line), bytes = Buffer.from(half, 'base64'), from = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2), map = new Uint32Array(from.length / 4);

const float = (h) => { const e = (h >> 10) & 31, m = h & 1023; return h & 0x8000 ? 0 : e === 0 ? m * 2 ** -24 : e === 31 ? 65504 : (1 + m / 1024) * 2 ** (e - 15); };
function shared(r, g, b) {                                  // three colours with one exponent in 32 bits
  const e = Math.max(-16, Math.floor(Math.log2(Math.max(r, g, b, 1e-9)))) + 16, k = 2 ** (24 - e), q = (x) => Math.max(0, Math.min(511, Math.round(x * k)));
  return ((e << 27) | (q(b) << 18) | (q(g) << 9) | q(r)) >>> 0;
}
// three.js mirrors cubes that were not drawn by the card itself, so they are kept mirrored: left and right change places
let at = 0;
for (let l = 0; l < levels; l++) for (let face = 0; face < 6; face++) {
  const w = size >> l, other = at + (face === 0 ? 1 : face === 1 ? -1 : 0) * w * w;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const k = (other + y * w + (w - 1 - x)) * 4; map[at + y * w + x] = shared(float(from[k]), float(from[k + 1]), float(from[k + 2]));
  }
  at += w * w;
}
const how = { share: true }, planes = toPlanes(map, how);
const head = Buffer.from(JSON.stringify({ size, levels, groups: { shine: { map: { type: 'Uint32Array', at: 0, bytes: planes.length, length: map.length, how } } } }));
const long = Buffer.alloc(4); long.writeUInt32LE(head.length);
const file = Buffer.concat([long, head, zlib.gzipSync(planes, { level: 7 })]);
fs.writeFileSync(path.join(root, 'public/look/room.shine.bin'), file);
console.log(`room.shine.bin: a cube of ${size} with ${levels} steps, ${(file.length / 1e6).toFixed(1)} MB`);
