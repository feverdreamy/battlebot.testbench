// The few tiling textures every surface is mixed from. Made once, in code, in about a tenth of a second.
//   noise    r soft clouds · g fine clouds · b pits · a patches with hard edges
//   scratch  r streaks along u · g thin scratches in all directions · b deep nicks · a cells
//   slope    the slopes (d/du, d/dv) of the fine clouds (rg) and of the scratches (ba), for bending normals
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise that repeats after px × py cells, added onto `out`.
function addNoise(out, size, px, py, gain, rand) {
  const grid = new Float32Array(px * py).map(() => rand() * 2 - 1);
  const ix = new Int32Array(size), jx = new Int32Array(size), fx = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const u = (x / size) * px, k = Math.floor(u), f = u - k;
    ix[x] = k; jx[x] = (k + 1) % px; fx[x] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < size; y++) {
    const v = (y / size) * py, k = Math.floor(v), f = v - k, fy = f * f * (3 - 2 * f);
    const a = k * px, b = ((k + 1) % py) * px, row = y * size;
    for (let x = 0; x < size; x++) {
      const i = ix[x], j = jx[x], t = fx[x];
      const top = grid[a + i] + (grid[a + j] - grid[a + i]) * t;
      const low = grid[b + i] + (grid[b + j] - grid[b + i]) * t;
      out[row + x] += (top + (low - top) * fy) * gain;
    }
  }
}

function clouds(size, first, octaves, seed, stretch = 1) {
  const out = new Float32Array(size * size), rand = random(seed);
  for (let o = 0, gain = 1, p = first; o < octaves && p <= size / 2; o++, gain *= 0.55, p *= 2) addNoise(out, size, p, Math.min(size / 2, p * stretch), gain, rand);
  return out;
}

function normalise(field, low = 0, high = 1) {
  let min = Infinity, max = -Infinity;
  for (const x of field) { if (x < min) min = x; if (x > max) max = x; }
  const k = (high - low) / (max - min || 1);
  return field.map((x) => low + (x - min) * k);
}

// Thin anti-aliased lines that wrap round the edges.
function scratchLines(size, count, seed, { length, width, depth, along = null }) {
  const out = new Float32Array(size * size), rand = random(seed);
  for (let n = 0; n < count; n++) {
    let x = rand() * size, y = rand() * size, a = along == null ? rand() * Math.PI * 2 : along + (rand() - 0.5) * 0.05;
    const steps = Math.floor(length * (0.25 + rand() ** 2)), d = depth * (0.3 + 0.7 * rand()), w = width * (0.5 + rand()), bend = (rand() - 0.5) * 0.01;
    for (let s = 0; s < steps; s++) {
      a += bend; x += Math.cos(a); y += Math.sin(a);
      const fade = d * Math.min(1, s / 6, (steps - s) / (steps * 0.4 + 1)), reach = Math.ceil(w);
      const cx = Math.round(x), cy = Math.round(y);
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
        const dist = Math.abs((cx + i - x) * -Math.sin(a) + (cy + j - y) * Math.cos(a)), v = fade * Math.max(0, 1 - dist / w);
        const at = (((cy + j) % size + size) % size) * size + (((cx + i) % size) + size) % size;
        if (v > out[at]) out[at] = v;
      }
    }
  }
  return out;
}

function dots(size, count, seed, radius) {
  const out = new Float32Array(size * size), rand = random(seed);
  for (let n = 0; n < count; n++) {
    const cx = rand() * size, cy = rand() * size, r = radius * (0.4 + rand() * rand() * 1.6), k = 0.4 + 0.6 * rand(), reach = Math.ceil(r);
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const v = k * Math.max(0, 1 - Math.hypot(i, j) / r);
      const at = ((Math.floor(cy) + j + size) % size) * size + ((Math.floor(cx) + i + size) % size);
      if (v > out[at]) out[at] = v;
    }
  }
  return out;
}

// Distance to the nearest of a set of scattered points, 0 at a point and 1 on the borders between cells.
function cells(size, grid, seed) {
  const rand = random(seed), points = Array.from({ length: grid * grid }, () => [rand(), rand()]), out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * grid, v = (y / size) * grid, iu = Math.floor(u), iv = Math.floor(v);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = points[((iv + j + grid) % grid) * grid + ((iu + i + grid) % grid)], du = iu + i + p[0] - u, dv = iv + j + p[1] - v, d = du * du + dv * dv;
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    out[y * size + x] = Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 1.6);
  }
  return out;
}

function pack(size, channels) {
  const data = new Uint8Array(size * size * 4);
  channels.forEach((field, c) => { for (let i = 0; i < field.length; i++) data[i * 4 + c] = Math.max(0, Math.min(255, Math.round(field[i] * 255))); });
  return texture(data, size, size);
}

function slopes(size, a, ka, b, kb) {
  const data = new Uint8Array(size * size * 4), byte = (x) => Math.max(0, Math.min(255, Math.round(127.5 + x * 127.5)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, l = y * size + ((x + size - 1) % size), r = y * size + ((x + 1) % size), u = ((y + size - 1) % size) * size + x, d = ((y + 1) % size) * size + x;
    data.set([byte((a[r] - a[l]) * ka), byte((a[d] - a[u]) * ka), byte((b[r] - b[l]) * kb), byte((b[d] - b[u]) * kb)], i * 4);
  }
  return texture(data, size, size);
}

function texture(data, w, h) {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

let made = null;
export function surfaceTextures() {
  if (made) return made;
  const N = 512;
  const soft = normalise(clouds(N, 3, 5, 11)), fine = normalise(clouds(N, 24, 4, 12)), pits = dots(N, 900, 13, 5);
  const patches = normalise(clouds(N, 6, 5, 14)).map((x) => Math.max(0, Math.min(1, (x - 0.52) * 9)));
  const streaks = normalise(clouds(N, 3, 3, 15, 85));
  const lines = scratchLines(N, 210, 16, { length: 200, width: 0.8, depth: 0.5 }), nicks = scratchLines(N, 11, 17, { length: 70, width: 1.4, depth: 1 });
  const height = lines.map((x, i) => -x * 0.45 - nicks[i] * 0.8);
  made = {
    noise: pack(N, [soft, fine, pits, patches]),
    scratch: pack(N, [streaks, lines, nicks, cells(N, 26, 18)]),
    slope: slopes(N, fine.map((x, i) => x - pits[i] * 0.22), 2.2, height, 1.1),
  };
  return made;
}
export { random };
