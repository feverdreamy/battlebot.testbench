// The rubber band of a track, running round its wheels. The solid lies still round sprocket, rollers and idler; every corner knows how far along
// the band it sits and how far off the line of the steel cords, and the graphics card moves it on along that line. Speed: rate of the sprocket x
// (its radius + depth of the cords), because the cords do not get longer (Wheels, core/drives/track.js).
//
//   bandsOf(built, model) → [Band]      for every drive with `band: { item, link, axis, cord, circles: [[x, y, z, r], …] }` (mm, at rest, sprocket first)
//   band.time(angle)                    rad the sprocket has turned since the start. Thrown off it stays as it was at that moment
//   band.own.uBandQ, uBandP             where its one stiff cell has gone when the frame bent (formed.cellNow): turned, then moved by so many mm
//   outline(circles) → line             [[x, y, r], …] in their own plane → { length, x, y, turn } sampled evenly, once round to the left
//   onto(line, x, y) → [along, off, turn]      nearest place on the line, along(line, s, off) → [x, y]      the way back
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, FloatType, NearestFilter, RGBAFormat, Vector3 } from 'three';

const N = 1024, SIDES = 360, STEP = 28;                       // mm between two cuts: on a roller of 100 mm the band is then 1 mm off the true curve

export function outline(circles) {
  const pts = circles.flatMap(([x, y, r]) => Array.from({ length: SIDES }, (_, k) => [x + r * Math.cos((2 * Math.PI * k) / SIDES), y + r * Math.sin((2 * Math.PI * k) / SIDES)])).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list) => { const o = []; for (const p of list) { while (o.length > 1) { const [a, b] = o.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break; o.pop(); } o.push(p); } return o.slice(0, -1); };
  const path = [...half(pts), ...half([...pts].reverse())], far = [0]; path.forEach((p, k) => { const q = path[(k + 1) % path.length]; far.push(far[k] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
  const length = far.at(-1), x = new Float32Array(N + 1), y = new Float32Array(N + 1), turn = new Float32Array(N + 1); let k = 0;
  const at = (s, j) => { const p = path[j], q = path[(j + 1) % path.length], f = (s - far[j]) / (far[j + 1] - far[j] || 1); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; };
  for (let i = 0; i <= N; i++) { const s = (i / N) * length; while (k < path.length - 1 && far[k + 1] < s) k++; [x[i], y[i]] = at(s, k); }
  for (let i = 0; i <= N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N, w = Math.atan2(y[b] - y[a], x[b] - x[a]); turn[i] = i ? turn[i - 1] + ((w - turn[i - 1] + 9 * Math.PI) % (2 * Math.PI)) - Math.PI : w; }
  return { length, x, y, turn };
}
export function along(line, s, off) {
  const f = (((s % line.length) + line.length) % line.length) / line.length * N, i = Math.min(N - 1, Math.floor(f)), u = f - i, m = (a) => a[i] + (a[i + 1] - a[i]) * u, w = m(line.turn);
  return [m(line.x) + off * Math.sin(w), m(line.y) - off * Math.cos(w), w];
}
export function onto(line, px, py) {
  let best = Infinity, i = 0; for (let k = 0; k < N; k++) { const d = (line.x[k] - px) ** 2 + (line.y[k] - py) ** 2; if (d < best) { best = d; i = k; } }
  let s = i, off = 0; for (let n = 0; n < 4; n++) { const [x, y, w] = along(line, (s / N) * line.length, 0), c = Math.cos(w), e = Math.sin(w); off = (px - x) * e - (py - y) * c; s += (((px - x) * c + (py - y) * e) / line.length) * N; }
  s = (((s % N) + N) % N / N) * line.length; return [s, off, along(line, s, 0)[2]];
}

const HEAD = /* glsl */`
attribute vec3 aBand; uniform highp sampler2D uLine; uniform vec4 uBand, uBandQ, uBandP; uniform vec3 uBandAt, uBandU, uBandV;
vec3 bandTurn(vec3 v) { return v + 2.0 * cross(uBandQ.xyz, cross(uBandQ.xyz, v) + uBandQ.w * v); }
vec3 bandLine(float s) { float f = mod(s, uBand.x) / uBand.x * ${N}.0; int i = min(int(f), ${N - 1}); return mix(texelFetch(uLine, ivec2(i, 0), 0).xyz, texelFetch(uLine, ivec2(i + 1, 0), 0).xyz, f - float(i)); }`;
const NORMAL = /* glsl */`
{ float a = bandLine(aBand.x + uBand.y).z - aBand.z, c = cos(a), s = sin(a), x = dot(objectNormal, uBandU), y = dot(objectNormal, uBandV); objectNormal += (x * c - y * s - x) * uBandU + (x * s + y * c - y) * uBandV; objectNormal = bandTurn(objectNormal); }`;
const PLACE = /* glsl */`
{ vec3 l = bandLine(aBand.x + uBand.y), d = transformed - uBandAt; float x = dot(d, uBandU), y = dot(d, uBandV); vec2 q = l.xy + aBand.y * vec2(sin(l.z), -cos(l.z)); transformed += (q.x * 0.001 - x) * uBandU + (q.y * 0.001 - y) * uBandV; transformed = bandTurn(transformed) + uBandP.xyz * 0.001; }`;

/** Long flat triangles would cut corners on their way round a wheel: all are cut across the band every STEP mm. */
export function cutAcross(geometry, line, flat) {
  const from = geometry.index ? geometry.toNonIndexed() : geometry, names = Object.keys(from.attributes), size = names.map((n) => from.attributes[n].itemSize), start = []; let wide = 0; for (const s of size) { start.push(wide); wide += s; }
  const read = (k) => { const o = new Float64Array(wide); names.forEach((n, a) => { const { array } = from.attributes[n]; for (let c = 0; c < size[a]; c++) o[start[a] + c] = array[k * size[a] + c]; }); return o; };
  // Most corners along a fresh cut already lie close together. Keep just their
  // indexes until an edge actually crosses a step and needs interpolation.
  const P = start[names.indexOf('position')], pos = from.attributes.position.array, known = new Map();
  const place = (o) => {
    const p = typeof o === 'number' ? pos : o, i = p === pos ? o * 3 : P;
    const [x, y] = flat(p[i], p[i + 1], p[i + 2]), key = `${x.toFixed(2)},${y.toFixed(2)}`; let r = known.get(key); if (!r) known.set(key, r = onto(line, x, y)); return r;
  };
  const step = line.length / Math.max(8, Math.round(line.length / STEP)), out = [], sit = [], put = (p) => { out.push(p.o); sit.push(p.b); };
  const between = (p, q, s) => {
    if (p.s > q.s) [p, q] = [q, p];
    if (typeof p.o === 'number') p.o = read(p.o);
    if (typeof q.o === 'number') q.o = read(q.o);
    const f = (s - p.s) / (q.s - p.s), o = p.o.map((a, k) => a + (q.o[k] - a) * f); return { o, s, b: place(o) };
  };
  for (let k = 0; k < from.attributes.position.count; k += 3) {
    let poly = [0, 1, 2].map((c) => { const o = k + c, b = place(o); return { o, b, s: b[0] }; }); for (const p of poly.slice(1)) p.s += Math.round((poly[0].s - p.s) / line.length) * line.length;
    const high = Math.max(...poly.map((p) => p.s));
    for (let s = (Math.floor(Math.min(...poly.map((p) => p.s)) / step + 1e-6) + 1) * step; poly.length > 2; s += step) {
      const low = [], rest = []; if (s < high - 1e-6) poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; if (p.s <= s) low.push(p); if (p.s >= s) rest.push(p); if ((p.s - s) * (q.s - s) < 0) { const m = between(p, q, s); low.push(m); rest.push(m); } }); else low.push(...poly);
      for (let i = 2; i < low.length; i++) { put(low[0]); put(low[i - 1]); put(low[i]); } poly = rest;
    }
  }
  const g = new BufferGeometry(); names.forEach((n, a) => {
    const old = from.attributes[n], array = new old.array.constructor(out.length * size[a]), whole = !(array instanceof Float32Array);
    out.forEach((o, k) => {
      if (typeof o === 'number') { for (let c = 0; c < size[a]; c++) array[k * size[a] + c] = old.array[o * size[a] + c]; return; }
      for (let c = 0; c < size[a]; c++) array[k * size[a] + c] = whole ? Math.round(o[start[a] + c]) : o[start[a] + c];
    });
    g.setAttribute(n, new BufferAttribute(array, size[a], old.normalized));
  });
  const b = new Float32Array(3 * out.length); sit.forEach((x, k) => b.set(x, 3 * k)); g.setAttribute('aBand', new BufferAttribute(b, 3)); g.computeBoundingSphere(); return g;
}

function route(band) {
  const at = new Vector3().fromArray(band.circles[0]), n = new Vector3().fromArray(band.axis).normalize(), u = new Vector3().fromArray(band.circles.at(-1)).sub(at); u.addScaledVector(n, -u.dot(n)).normalize(); const v = new Vector3().crossVectors(n, u);
  const flat = (x, y, z) => { const d = _d.set(x, y, z).multiplyScalar(1000).sub(at); return [d.dot(u), d.dot(v)]; };
  const line = outline(band.circles.map(([x, y, z, r]) => { const d = _d.set(x, y, z).sub(at); return [d.dot(u), d.dot(v), r + band.cord]; }));
  return { at, n, u, v, flat, line };
}

// A cut track still rolls round the same wheels. The worker that makes the new
// skin can cut its triangles across too, before that blow is shown.
export function aheadOfBand(whole, band) {
  const { line, flat } = route(band), a = cutAcross(whole, line, flat).attributes;
  // Return one finished skin. Keeping the unrolled copy as well costs hundreds
  // of megabytes over the cuts of a long fight.
  return { position: a.position.array, normal: a.normal.array, edge: a.aEdge.array, cut: a.aCut.array, flags: a.aFlags.array, tint: a.aTint.array,
    bevels: [a.aE0.array, a.aE1.array, a.aE2.array], count: a.position.count, band: a.aBand.array };
}

class Band {
  constructor(state, band, link) {
    const { at, n, u, v, flat, line } = route(band);
    Object.assign(this, { state, link: band.link, item: band.item, was: null, mesh: null, flat, line });
    this.metres = (band.circles[0][3] + band.cord) * Math.sign(new Vector3().fromArray(link?.axis ?? band.axis).dot(n) || 1);       // mm for each rad
    const data = new Float32Array(4 * (N + 1)); for (let k = 0; k <= N; k++) data.set([this.line.x[k], this.line.y[k], this.line.turn[k], 0], 4 * k);
    this.texture = new DataTexture(data, N + 1, 1, RGBAFormat, FloatType, undefined, ClampToEdgeWrapping, ClampToEdgeWrapping, NearestFilter, NearestFilter); this.texture.needsUpdate = true;
    const own = this.own = { uLine: { value: this.texture }, uBand: { value: [this.line.length, 0, 0, 0] }, uBandAt: { value: at.clone().multiplyScalar(0.001) }, uBandU: { value: u }, uBandV: { value: v }, uBandQ: { value: [0, 0, 0, 1] }, uBandP: { value: [0, 0, 0, 0] } }, m = state.material, before = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.userData.band = true; m.onBeforeCompile = (shader, r) => { before.call(m, shader, r); Object.assign(shader.uniforms, own); shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + HEAD).replace('#include <defaultnormal_vertex>', NORMAL + '\n#include <defaultnormal_vertex>').replace('#include <project_vertex>', PLACE + '\n#include <project_vertex>'); };
    m.customProgramCacheKey = () => key.call(m) + '-band'; m.needsUpdate = true; WORN.set(m, this); this.fit();
  }
  fit() { const { node } = this.state; if (node.geometry === this.mesh) return; if (this.mesh && !this.mesh.userData.shared) this.mesh.dispose(); node.geometry = this.mesh = this.cut(node.geometry); }

  // Every copy of a machine has the same whole band (look/pool.js): it is cut across once, and goes when the pool lets go of it
  cut(whole) {
    // The same position array means this is precisely the skin from the worker.
    // A late worker, a different paint or extra screws need the ordinary cut.
    const skin = this.state.raw?.ready?.skin;
    if (skin?.band && skin.position === whole.attributes.position.array) {
      return whole.setAttribute('aBand', new BufferAttribute(skin.band, 3));
    }
    if (!whole.userData.pooled) return cutAcross(whole, this.line, this.flat); if (WHOLE.has(whole)) return WHOLE.get(whole);
    const g = cutAcross(whole, this.line, this.flat); g.userData.shared = true; WHOLE.set(whole, g); whole.addEventListener('dispose', () => { WHOLE.delete(whole); g.dispose(); }); return g;
  }
  time(angle) { this.fit(); this.own.uBand.value[1] = (angle * this.metres) % this.line.length; }
  dispose() { if (!this.mesh?.userData.shared) this.mesh?.dispose(); this.texture.dispose(); }
}
const _d = new Vector3(), WORN = new WeakMap(), WHOLE = new WeakMap();                // material → its Band, whole band → the same cut across

// A machine that was put aside for a replay comes back with its bands on: the same ones go on running. Without them a band that is cut afterwards had no place on its line, and was gone from the picture
export function bandsOf(built, model) {
  const all = []; for (const d of model.drives ?? []) { const s = d.band && built.states.find((x) => x.spec.id === d.band.item); if (s) all.push(WORN.get(s.material) ?? new Band(s, d.band, model.links.find((l) => l.id === d.band.link))); } return all;
}
