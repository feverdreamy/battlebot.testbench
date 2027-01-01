// Numbers on their way to the page: rounded to a step, written as differences from the number before, sorted into planes of bytes
// and squeezed with gzip. Used by the bake (pack) and by the page (unpack), so that both always agree.
//   file = 4 bytes length of the header | header as JSON | gzip of all planes
const TYPES = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int8Array, Int16Array };

// how: { width: numbers per point, step: size of a rounding step (floats only), share: true for light maps }
export function toPlanes(data, { width = 1, step = 0, share = false } = {}) {
  const n = data.length, bytes = step ? 4 : data.BYTES_PER_ELEMENT, out = new Uint8Array(n * bytes);
  const last = new Int32Array(width);
  for (let k = 0; k < n; k++) {
    const c = k % width;
    let value = step ? Math.round(data[k] / step) : data[k] | 0;
    if (share) value = spread(value);
    else { const was = last[c]; last[c] = value; value = fold(value - was, bytes); }
    for (let b = 0; b < bytes; b++) out[b * n + k] = (value >>> (8 * b)) & 255;
  }
  if (share) for (let b = 0; b < bytes; b++) differences(out.subarray(b * n, (b + 1) * n));
  return out;
}

export function fromPlanes(planes, type, n, { width = 1, step = 0, share = false } = {}) {
  const out = new TYPES[type](n), bytes = step ? 4 : out.BYTES_PER_ELEMENT, last = new Int32Array(width);
  if (share) for (let b = 0; b < bytes; b++) sums(planes.subarray(b * n, (b + 1) * n));
  const [p0, p1, p2, p3] = [0, 1, 2, 3].map((b) => (b < bytes ? planes.subarray(b * n, (b + 1) * n) : null));
  for (let k = 0; k < n; k++) {
    let value = p0[k];
    if (p1) value |= p1[k] << 8;
    if (p2) value |= (p2[k] << 16) | (p3[k] << 24);
    if (share) { out[k] = gather(value); continue; }
    const c = k % width; last[c] += (value >>> 1) ^ -(value & 1);
    out[k] = step ? last[c] * step : last[c];
  }
  return out;
}

// small differences, up or down, become small positive numbers: 0 -1 1 -2 2 → 0 1 2 3 4
function fold(d, bytes) {
  if (bytes === 1) d = (d << 24) >> 24; else if (bytes === 2) d = (d << 16) >> 16;
  return (d << 1) ^ (d >> 31);
}
function differences(a) { for (let k = a.length - 1; k > 0; k--) a[k] = (a[k] - a[k - 1]) & 255; }
function sums(a) { for (let k = 1; k < a.length; k++) a[k] = (a[k] + a[k - 1]) & 255; }

// A light map point holds three colours of 9 bits and one exponent of 5. One bit of each colour is noise and stays behind
const spread = (v) => ((v >>> 1) & 255) | (((v >>> 10) & 255) << 8) | (((v >>> 19) & 255) << 16) | ((v >>> 27) << 24);
const gather = (v) => (((v & 255) << 1) | (((v >>> 8) & 255) << 10) | (((v >>> 16) & 255) << 19) | (((v >>> 24) & 31) << 27)) >>> 0;

export async function readPacked(url, tell = () => 0) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  const file = await answer.arrayBuffer(), long = new DataView(file).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long)));
  tell(file.byteLength);
  const stream = new Blob([new Uint8Array(file, 4 + long)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const planes = new Uint8Array(await new Response(stream).arrayBuffer());
  for (const group of Object.values(head.groups)) for (const [name, { type, at, bytes, length, how }] of Object.entries(group)) {
    group[name] = fromPlanes(planes.subarray(at, at + bytes), type, length, how);
    await null;                                              // the browser may draw in between
  }
  return head;
}
