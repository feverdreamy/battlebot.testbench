// A texture of real brush strokes: about 1500 dabs laid over one another, each with its bristle marks, a ridge of paint along
// its border and its own mix of the colour. r: tone of the stroke, g: height, b and a: slopes of the height. Repeats.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { random } from '../look/textures.js';

let made = null;
export function brushTexture() {
  if (made) return made;
  const N = 1024, height = new Float32Array(N * N), tone = new Float32Array(N * N).fill(0.5), rand = random(77);
  for (let n = 0; n < 1500; n++) stroke(N, height, tone, rand);
  const data = new Uint8Array(N * N * 4), byte = (x) => Math.max(0, Math.min(255, Math.round(x)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, l = height[y * N + ((x + N - 1) & (N - 1))], r = height[y * N + ((x + 1) & (N - 1))], u = height[((y + N - 1) & (N - 1)) * N + x], d = height[((y + 1) & (N - 1)) * N + x];
    data[i * 4] = byte(tone[i] * 255); data[i * 4 + 1] = byte(height[i] * 255);
    data[i * 4 + 2] = byte(127.5 + (r - l) * 200); data[i * 4 + 3] = byte(127.5 + (d - u) * 200);
  }
  const t = new DataTexture(data, N, N, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8; t.needsUpdate = true;
  return (made = t);
}

function stroke(N, height, tone, rand) {
  const long = 130 + rand() * 190, half = 13 + rand() * 13, x0 = rand() * N, y0 = rand() * N, lean = (rand() - 0.5) * 0.16, bow = (rand() - 0.5) * 0.0011, shade = 0.5 + (rand() - 0.5) * 0.9 * rand();
  const rows = Math.ceil(half * 2), bristle = [], start = [], end = []; let run = 0;
  for (let k = 0; k <= rows; k++) {
    run = run * 0.45 + (rand() - 0.5); bristle.push(run);
    start.push(rand() * 14 + Math.abs(k / rows - 0.5) * 26);
    end.push(rand() * 46 + Math.abs(k / rows - 0.5) * 30);
  }
  for (let k = 0; k <= rows; k++) {
    const v = (k / rows) * 2 - 1, edge = Math.pow(Math.abs(v), 7) * 0.30;
    for (let s = Math.floor(start[k]); s < long - end[k]; s++) {
      const y = y0 + (v * half) + s * lean + s * s * bow, x = x0 + s, i = ((Math.round(y) % N + N) % N) * N + ((Math.round(x) % N + N) % N);
      const dry = Math.max(0, (s - long * 0.6) / (long * 0.4)), lay = 1 - dry * (0.35 + 0.65 * (bristle[k] < 0 ? 1 : 0.2)), h = 0.45 + bristle[k] * 0.17 + edge + (s < start[k] + 5 ? 0.12 : 0);
      height[i] += (h - height[i]) * lay * 0.85; tone[i] += (shade + bristle[k] * 0.10 - tone[i]) * lay * 0.8;
    }
  }
}
