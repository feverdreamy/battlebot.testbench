// Builds one room (or one aisle of the store) and works out its light. Writes public/look/room.set.bin and room.light.bin.
//   KERF_SCENE=aisle node tools/set/bake.js    the aisle. Without it: the room. The rays run on the graphics card, in small tiles
//   node tools/set/bake.js              everything, half a minute to a minute and a half
//   node tools/set/bake.js --quick      a rough light
//   node tools/set/bake.js --no-light   only the shapes, the light stays as it was
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { toPlanes } from '../../client/house/packed.js';
import { tagNumber } from '../../client/house/plan.js';
import { BOUNCE, stuffIndex } from '../../client/look-lab/palette.js';
import { initCore } from '../../core/index.js';
import { unwrap } from './atlas.js';
import { onCard } from './card.js';
import { random, weld } from './kit.js';
import { GRIDS, NAME, LAMPS, OWN, PORTALS, ROOM, SKY, SPOT, SUN } from './plan.js';
import { buildTree } from './tree.js';

os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);         // somebody may be playing on this computer
const flag = (name) => process.argv.includes('--' + name), option = (name, other) => {
  const k = process.argv.indexOf('--' + name); return k < 0 ? other : Number(process.argv[k + 1]);
};
const OUT = fileURLToPath(new URL('../../public/look/', import.meta.url)), started = performance.now();
const say = (text) => console.log(`${((performance.now() - started) / 1000).toFixed(1).padStart(6)} s  ${text}`);
// How each list of numbers is written: 10 thousandths of a millimetre are fine enough for where things are
const HOW = {
  position: { width: 3, step: 1e-5 }, local: { width: 3, step: 1e-4 }, normal: { width: 4 }, localNormal: { width: 4 },
  colour: { width: 4 }, kind: { width: 4 }, place: { width: 2 }, map: { share: true }, data: { width: 4 },
};
fs.mkdirSync(OUT, { recursive: true });
const _f = new Float32Array(1), _i = new Int32Array(_f.buffer);

await initCore();
const { buildSet } = await import('./scene.js');
const stage = buildSet();
say(`${stage.pieces.length} pieces, ${stage.parts.length} parts from the catalogue`);

stage.pieces.sort((a, b) => tagNumber(a.tag) - tagNumber(b.tag));                          // pieces of one tag lie together in the file
const lit = stage.pieces.filter((p) => p.stuff !== 'glow'), quick = flag('quick');
const atlas = unwrap(lit, { width: 2048, limit: 2048, scale: option('scale', quick ? 0.5 : 1) });
say(`${atlas.charts} patches, light map ${atlas.width} × ${atlas.height}, density ${atlas.scale.toFixed(2)}`);

writeSet();
if (!flag('no-light')) await light();
say('done');
process.exit(0);

// ------------------------------------------------------------------------------------------------ shapes

function linear(hex) {
  return [16, 8, 0].map((b) => {
    const x = ((parseInt(hex.slice(1), 16) >> b) & 255) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
}

function writeSet() {
  const solid = pack(atlas.pieces, true), glow = pack(stage.pieces.filter((p) => p.stuff === 'glow' && p.glow !== 'sky'), false), sky = pack(stage.pieces.filter((p) => p.glow === 'sky'), false), ink = hulls(stage.pieces.filter((p) => p.ink));
  const look = ({ at, to, colour, power, angle, soft, size }) => ({ at, to, colour, power, angle, soft, size });
  save(`${NAME}.set.bin`, {
    atlas: [atlas.width, atlas.height], marks: stage.marks, parts: stage.parts, sun: SUN, sky: SKY, spot: look(SPOT),
    ranges: { solid: solid.ranges, glow: glow.ranges, sky: sky.ranges, ink: ink.ranges }, lamps: LAMPS, portals: PORTALS, room: ROOM
  }, { solid, glow, sky, ink });
  say(`${Math.round(solid.index.length / 3000)} k triangles in the set, ${Math.round(ink.index.length / 3000)} k in the ink`);
}

function note(ranges, tag, from, count) { const last = ranges.at(-1); if (last?.[0] === tag) last[2] += count; else ranges.push([tag, from, count]); }

function pack(pieces, mapped) {
  const total = pieces.reduce((n, p) => n + (mapped ? p.from.length : p.position.length / 3), 0), corners = pieces.reduce((n, p) => n + p.index.length, 0), rand = random(5);
  const out = {
    position: new Float32Array(total * 3), normal: new Int8Array(total * 4), colour: new Uint8Array(total * 4),
    kind: new Uint8Array(total * 4), index: new Uint32Array(corners)
  };
  if (mapped) Object.assign(out, { local: new Float32Array(total * 3), localNormal: new Int8Array(total * 4), place: new Uint16Array(total * 2) });
  const ranges = []; Object.defineProperty(out, 'ranges', { value: ranges, enumerable: false });
  let v = 0, i = 0;
  for (const p of pieces) {
    const tag = tagNumber(p.tag), n = mapped ? p.from.length : p.position.length / 3, tint = linear(p.colour).map((x) => Math.round(Math.sqrt(x) * 255)), seed = Math.floor(rand() * 256), stuff = stuffIndex(p.stuff);
    for (let k = 0; k < n; k++) {
      const f = mapped ? p.from[k] : k, o = v + k;
      for (let c = 0; c < 3; c++) {
        out.position[o * 3 + c] = p.position[f * 3 + c];
        out.normal[o * 4 + c] = Math.round(p.normal[f * 3 + c] * 127); out.colour[o * 4 + c] = tint[c];
      }
      out.colour[o * 4 + 3] = Math.round(p.wear * 255);
      const last = typeof p.glow === 'number' ? Math.min(255, Math.round(p.glow * 16)) : p.colour === OWN ? 255 : 0;
      out.kind.set([stuff, mapped ? Math.round(p.bend[f] * 255) : tag, seed, last], o * 4);
      if (!mapped) continue;
      for (let c = 0; c < 3; c++) {
        out.local[o * 3 + c] = p.local[f * 3 + c]; out.localNormal[o * 4 + c] = Math.round(p.localNormal[f * 3 + c] * 127);
      }
      out.localNormal[o * 4 + 3] = tag;
      out.place[o * 2] = Math.round((p.uv[k * 2] / atlas.width) * 65535);
      out.place[o * 2 + 1] = Math.round((p.uv[k * 2 + 1] / atlas.height) * 65535);
    }
    note(ranges, p.tag, i, p.index.length); for (let k = 0; k < p.index.length; k++) out.index[i + k] = p.index[k] + v;
    v += n; i += p.index.length;
  }
  return out;
}

// The drawn line round a piece: the piece itself, a little fatter and inside out. The hand presses harder here and there.
function hulls(pieces) {
  const position = [], index = [], ranges = [], tags = [];
  for (const p of pieces) {
    const start = index.length, id = weld(p.flat), n = new Float32Array(p.position.length);
    for (let k = 0; k < id.length; k++) for (let c = 0; c < 3; c++) n[id[k] * 3 + c] += p.normal[k * 3 + c];
    const place = new Map();
    for (let k = 0; k < id.length; k++) {
      if (id[k] !== k) continue;
      const [x, y, z] = p.position.subarray(k * 3, k * 3 + 3), l = Math.hypot(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]) || 1, press = 0.80 + 0.35 * Math.sin(x * 23 + z * 17 + y * 9) * Math.sin(z * 11 - x * 7 + 1.3);
      place.set(k, position.length / 3); tags.push(tagNumber(p.tag));
      position.push(x + (n[k * 3] / l) * p.ink * press, y + (n[k * 3 + 1] / l) * p.ink * press, z + (n[k * 3 + 2] / l) * p.ink * press);
    }
    const old = p.old ?? p.index;
    for (let t = 0; t < old.length; t += 3) index.push(place.get(id[old[t]]), place.get(id[old[t + 2]]), place.get(id[old[t + 1]]));
    note(ranges, p.tag, start, index.length - start);
  }
  return Object.defineProperty({ position: Float32Array.from(position), index: Uint32Array.from(index), tag: Uint8Array.from(tags) }, 'ranges', { value: ranges, enumerable: false });
}

// A file: length of the header, the header as JSON, then all numbers packed (client/house/packed.js)
function save(name, head, groups) {
  const chunks = [], list = {}; let at = 0;
  for (const [group, arrays] of Object.entries(groups)) {
    list[group] = {};
    for (const [key, data] of Object.entries(arrays)) {
      const how = HOW[key] ?? {}, planes = toPlanes(data, how);
      list[group][key] = { type: data.constructor.name, at, bytes: planes.length, length: data.length, how };
      chunks.push(planes); at += planes.length;
    }
  }
  const text = Buffer.from(JSON.stringify({ ...head, groups: list })), size = Buffer.alloc(4); size.writeUInt32LE(text.length);
  const file = Buffer.concat([size, text, zlib.gzipSync(Buffer.concat(chunks), { level: 7 })]);
  fs.writeFileSync(path.join(OUT, name), file);
  say(`${name}: ${(file.length / 1e6).toFixed(1)} MB (${(at / 1e6).toFixed(1)} MB unpacked)`);
}

// ------------------------------------------------------------------------------------------------ light

async function light() {
  const { width, height } = atlas, cells = width * height, at = new Float32Array(cells * 4), normal = new Float32Array(cells * 4), filled = new Uint8Array(cells);
  const every = atlas.pieces.filter((p) => p.light !== false), triangles = every.filter((p) => !p.loose), count = triangles.reduce((n, p) => n + p.index.length / 3, 0), tri = new Float32Array(count * 9), corner = new Float32Array(count * 12);
  let t = 0;
  for (const p of triangles) {
    const back = linear(p.bounce ?? p.colour).map((x) => Math.min(0.85, x * (BOUNCE[p.stuff] ?? 1)) / Math.PI);
    for (let k = 0; k < p.index.length; k += 3, t++) for (let c = 0; c < 3; c++) {
      const v = p.index[k + c], f = p.from[v]; for (let d = 0; d < 3; d++) tri[t * 9 + c * 3 + d] = p.position[f * 3 + d];
      corner[t * 12 + c * 4] = p.uv[v * 2]; corner[t * 12 + c * 4 + 1] = p.uv[v * 2 + 1]; corner[t * 12 + c * 4 + 2] = back[c];
    }
    raster(p, at, normal, filled, width, height);
  }
  for (const p of every) if (p.loose) raster(p, at, normal, filled, width, height);
  for (let k = 0; k < cells; k++) normal[k * 4 + 3] = filled[k] ? 1 : 0;
  const { nodes, order, used } = buildTree(tri, count), tris = new Float32Array(count * 12), corners = new Float32Array(count * 12);
  order.forEach((from, k) => {                               // in the order of the tree: a corner and two edges
    for (let c = 0; c < 3; c++) {
      tris[k * 12 + c] = tri[from * 9 + c]; tris[k * 12 + 4 + c] = tri[from * 9 + 3 + c] - tri[from * 9 + c];
      tris[k * 12 + 8 + c] = tri[from * 9 + 6 + c] - tri[from * 9 + c];
    }
    corners.set(corner.subarray(from * 12, from * 12 + 12), k * 12);
  });
  say(`${count} triangles in a tree of ${used} boxes, ${filled.reduce((n, x) => n + (x ? 1 : 0), 0)} points to light`);
  const head = {
    width, height, bounces: quick ? [32, 32, 64] : [64, 64, 128], probeRays: quick ? 256 : 1024, grids: GRIDS, sun: SUN, sky: SKY,
    spot: SPOT, lamps: LAMPS, portals: PORTALS
  };
  const back = await onCard({
    page: fileURLToPath(new URL('./light-page.js', import.meta.url)), head,
    data: { nodes, tris, corners, place: at, normal }, say
  });
  const floats = (b) => new Float32Array(b.buffer, b.byteOffset, b.length / 4), sum = floats(back.map), map = new Uint32Array(cells), probes = {};
  for (let k = 0; k < cells; k++) map[k] = shareExponent(sum[k * 4], sum[k * 4 + 1], sum[k * 4 + 2]);
  for (const g of GRIDS) probes[g.name] = { data: pour(Array.from({ length: 7 }, (_, k) => floats(back[g.name + k])), g.n) };
  save(`${NAME}.light.bin`, { size: [width, height], grids: GRIDS }, { light: { map }, ...probes });
}

function raster(p, at, normal, filled, width, height) {
  for (let t = 0; t < p.index.length; t += 3) {
    const [a, b, c] = [p.index[t], p.index[t + 1], p.index[t + 2]], ax = p.uv[a * 2], ay = p.uv[a * 2 + 1], bx = p.uv[b * 2] - ax, by = p.uv[b * 2 + 1] - ay, cx = p.uv[c * 2] - ax, cy = p.uv[c * 2 + 1] - ay, det = bx * cy - by * cx;
    const x0 = Math.floor(ax + Math.min(0, bx, cx) - 0.6), x1 = Math.floor(ax + Math.max(0, bx, cx) + 0.6), y0 = Math.floor(ay + Math.min(0, by, cy) - 0.6), y1 = Math.floor(ay + Math.max(0, by, cy) + 0.6);
    for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++) {
      const k = y * width + x, px = x + 0.5 - ax, py = y + 0.5 - ay; let u = 1 / 3, v = 1 / 3, inside = false;
      if (Math.abs(det) > 1e-9) {
        u = (px * cy - py * cx) / det; v = (bx * py - by * px) / det; inside = u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001;
      }
      if (filled[k] === 2 || (filled[k] && !inside)) continue;
      if (!inside) {                                        // just outside: takes the nearest point of the triangle
        u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1, v)); if (u + v > 1) { const s = u + v; u /= s; v /= s; }
        const ex = bx * u + cx * v - px, ey = by * u + cy * v - py; if (ex * ex + ey * ey > 1.3) continue;
      }
      const w = 1 - u - v, f = [p.from[a] * 3, p.from[b] * 3, p.from[c] * 3], n = [0, 0, 0];
      for (let d = 0; d < 3; d++) {
        at[k * 4 + d] = p.position[f[0] + d] * w + p.position[f[1] + d] * u + p.position[f[2] + d] * v;
        n[d] = p.normal[f[0] + d] * w + p.normal[f[1] + d] * u + p.normal[f[2] + d] * v;
      }
      const l = Math.hypot(...n) || 1; for (let d = 0; d < 3; d++) normal[k * 4 + d] = n[d] / l;
      filled[k] = inside ? 2 : 1;
    }
  }
}

// Probes that landed inside something take the average of their neighbours. Then the nine numbers go into the seven layers three.js reads.
function pour(seven, [nx, ny, nz]) {
  const n = nx * ny * nz, good = Uint8Array.from({ length: n }, (_, k) => (seven[6][k * 4 + 3] < 0.22 ? 1 : 0)), bad = n - good.reduce((a, b) => a + b, 0);
  for (let pass = 0; pass < 6; pass++) {
    const was = good.slice();
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const k = (z * ny + y) * nx + x; if (was[k]) continue; const near = [];
      for (const [i, j, l] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const u = x + i, v = y + j, q = z + l;
        if (u >= 0 && v >= 0 && q >= 0 && u < nx && v < ny && q < nz && was[(q * ny + v) * nx + u]) near.push((q * ny + v) * nx + u);
      }
      if (!near.length) continue;
      good[k] = 1; for (const s of seven) for (let c = 0; c < 4; c++) s[k * 4 + c] = near.reduce((a, o) => a + s[o * 4 + c], 0) / near.length;
    }
  }
  const layer = nz + 2, out = new Uint16Array(nx * ny * layer * 7 * 4);
  seven.forEach((s, q) => { for (let z = 0; z < layer; z++) {
    const from = Math.max(0, Math.min(nz - 1, z - 1)) * ny * nx * 4, to = (q * layer + z) * ny * nx * 4;
    for (let k = 0; k < nx * ny * 4; k++) out[to + k] = q === 6 && k % 4 === 3 ? 0 : half(s[from + k]);
  } });
  say(`${n} probes, ${bad} of them inside things`);
  return out;
}

function half(x) {
  _f[0] = x; const b = _i[0], s = (b >> 16) & 0x8000, e = ((b >> 23) & 255) - 112, m = (b >> 13) & 0x3ff;
  return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | (e << 10) | m;
}
function shareExponent(r, g, b) {                           // three colours with one exponent in 32 bits, as graphics cards read it
  const top = Math.max(r, g, b, 1e-9), e = Math.max(-16, Math.floor(Math.log2(top))) + 16, k = 2 ** (24 - e), q = (x) => Math.max(0, Math.min(511, Math.round(x * k)));
  return ((e << 27) | (q(b) << 18) | (q(g) << 9) | q(r)) >>> 0;
}
