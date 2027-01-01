// What flies when metal meets metal. Every particle is thrown once and its path is worked out by the graphics card from the time on the tape,
// so all of it slows down with the pictures, stands still when they do, and what comes to rest stays lying on the floor.
//
//   const fx = new Effects(room, { camera, quality })     add fx.group to the scene
//   fx.time(t)                     the time on the tape (s); everything is drawn for that moment
//   fx.hit(event, struck, tool, { way, axis, tip })      a blow: sparks, chips, curls, dust, a flash of light. What stays is made by fight/traces.js
//   fx.fan(at, way, axis, n, …) / sparks / scatter / shards / puff / jet / flame / dust / shudder / glare / flash / arc / bolts / throwLoop
//   fx.clear()                     after a jump in time
import {
  AdditiveBlending, BoxGeometry, CustomBlending, MaxEquation, OneFactor, OneMinusSrcAlphaFactor, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshStandardMaterial,
  NormalBlending, PlaneGeometry, PointLight, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isMetal } from './look/surface.js';
import { surfaceTextures } from './look/textures.js';
import { Cable, POINTS, resample, Rope } from './look/wires.js';
import { HIDDEN } from './box/room.js';

const G = 9.81, rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a)), either = () => (Math.random() < 0.5 ? -1 : 1);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// Path of a thrown thing: drag until it meets the floor, then two dying bounces and a short slide.
const FLY = /* glsl */`
uniform float uNow, uHalf;
vec3 flyVel;
vec3 fly(vec3 p0, vec3 v0, float t, float k, float t1, float e, float low) {
  float u = min(t, t1), E = exp(-k * u), g = 9.81;
  vec3 p = p0 + v0 * (1.0 - E) / k; p.z += g / k * ((1.0 - E) / k - u);
  vec3 v = v0 * E; v.z -= g / k * (1.0 - E);
  if (t > t1) {
    float s = t - t1; vec3 w = vec3(v.xy * 0.62, -v.z * e);
    for (int n = 0; n < 2; n++) { float d = 2.0 * w.z / g; if (s < d) { p += w * s; p.z -= 0.5 * g * s * s; v = vec3(w.xy, w.z - g * s); s = -1.0; break; } p.xy += w.xy * d; s -= d; w = vec3(w.xy * 0.55, w.z * e * 0.8); }
    if (s >= 0.0) { float f = 0.16; p.xy += w.xy * f * (1.0 - exp(-s / f)); v = vec3(w.xy * exp(-s / f), 0.0); p.z = low; }
  }
  vec2 a = abs(p.xy) - (uHalf - 0.012); p.xy -= sign(p.xy) * max(a, 0.0) * 1.35; p.z = max(p.z, low);
  flyVel = v; return p;
}
`;
function landing(z, vz, k, low) {                           // when it gets to the floor
  if (z <= low && vz <= 0) return 0;
  let a = 0, b = Math.max(0.02, (vz + Math.sqrt(Math.max(0, vz * vz + 2 * G * (z - low)))) / G) * 1.02 + 0.002;
  const at = (t) => { const E = Math.exp(-k * t); return z + ((vz + G / k) / k) * (1 - E) - (G * t) / k; };
  while (at(b) > low && b < 20) b *= 1.3;
  for (let n = 0; n < 22; n++) { const m = (a + b) / 2; if (at(m) > low) a = m; else b = m; }
  return b;
}

// A ring of instances, 16 numbers each, written where they are born.
class Pool {
  constructor(geometry, material, count, { order = 5, hidden = false } = {}) {
    this.count = count; this.next = 0; this.data = new Float32Array(count * 16); this.from = Infinity; this.to = -1; this.high = 0;
    const g = new InstancedBufferGeometry(); g.index = geometry.index; for (const [name, a] of Object.entries(geometry.attributes)) g.setAttribute(name, a);
    this.buffer = new InstancedInterleavedBuffer(this.data, 16, 1); this.buffer.setUsage(DynamicDrawUsage);
    ['aA', 'aB', 'aC', 'aD'].forEach((name, k) => g.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, k * 4)));
    g.instanceCount = 0; this.geometry = g; this.material = material; this.mesh = new Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    if (hidden) this.mesh.layers.set(HIDDEN);
  }

  add(...sixteen) { const k = this.next; this.data.set(sixteen, k * 16); this.next = (k + 1) % this.count; this.from = Math.min(this.from, k); this.to = Math.max(this.to, k); this.high = Math.max(this.high, k + 1); }

  flush() {
    if (this.to < 0) return;
    this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(this.from * 16, (this.to - this.from + 1) * 16); this.buffer.needsUpdate = true;
    this.geometry.instanceCount = this.high; this.from = Infinity; this.to = -1;
  }

  clear() { this.next = 0; this.high = 0; this.geometry.instanceCount = 0; this.from = Infinity; this.to = -1; }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

const LAMPS = 4;                                             // lights that come and go: three flashes and one for what burns
const share = { uLampAt: { value: Array.from({ length: LAMPS }, () => new Vector4()) }, uLampColour: { value: Array.from({ length: LAMPS }, () => new Color(0, 0, 0)) }, uNow: { value: 0 }, uHalf: { value: 3.5 }, uSize: { value: new Vector2(1920, 1080) }, uOpen: { value: 1 / 60 }, tNoise: { value: null } };

// Sparks: a = place, birth · b = speed, life · c = landing time, drag, width (m), heat · d = colour, seed
const sparkMaterial = () => new ShaderMaterial({
  uniforms: share, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor, blendEquationAlpha: MaxEquation, side: DoubleSide,        // the lens keeps sharp what has alpha
  vertexShader: FLY + /* glsl */`
    attribute vec4 aA, aB, aC, aD; uniform vec2 uSize; uniform float uOpen; varying vec3 vC; varying vec2 vQ; 
    void main() {
      float t = uNow - aA.w, life = aB.w; vQ = position.xy * 2.0;
      if (t < 0.0 || t > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec3 p = fly(aA.xyz, aB.xyz, t, aC.y, aC.x, 0.42, 0.003); vec3 v = flyVel;
      vec3 q = fly(aA.xyz, aB.xyz, max(t - uOpen, 0.0), aC.y, aC.x, 0.42, 0.003);
      vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0), b = projectionMatrix * viewMatrix * vec4(q, 1.0);
      if (a.w < 0.05 || b.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec2 sa = a.xy / a.w * uSize * 0.5, sb = b.xy / b.w * uSize * 0.5, d = sa - sb; float l = length(d); vec2 along = l > 0.01 ? d / l : vec2(1.0, 0.0), side = vec2(-along.y, along.x);
      float wide = aC.z * projectionMatrix[1][1] * uSize.y * 0.5 / a.w, thin = clamp(wide / 1.3, 0.12, 1.0); wide = max(wide, 1.3);
      vec4 c = position.x > 0.0 ? a : b; vec2 s = (position.x > 0.0 ? sa + along * wide : sb - along * wide) + side * position.y * 2.0 * wide;
      gl_Position = vec4(s / uSize * 2.0 * c.w, c.z, c.w);
      float age = t / life, hot = aC.w * (1.0 - age * age) * (0.75 + 0.5 * fract(sin(aD.w * 91.7 + floor(uNow * 60.0)) * 437.5));
      // it cools as it flies: nearly white, yellow, orange, a dull red at the end
      vec3 glow = mix(aD.rgb * vec3(1.0, 0.20, 0.02), aD.rgb * vec3(1.0, 0.66, 0.24), smoothstep(0.85, 0.25, age)); glow = mix(glow, (aD.rgb + 0.14) * vec3(1.15, 1.0, 0.70), smoothstep(0.42, 0.04, age));
      vC = glow * hot * thin * 3.2 / sqrt(1.0 + l / (wide * 9.0));
    }`,
  fragmentShader: 'varying vec3 vC; varying vec2 vQ; void main() { float k = 1.0 - vQ.y * vQ.y; k *= smoothstep(-1.0, 0.7, vQ.x); vec3 c = vC * k * k * mix(vec3(0.95, 0.62, 0.34), vec3(2.3, 2.15, 1.9), smoothstep(0.55, 1.0, k)); gl_FragColor = vec4(c, clamp(max(c.r, c.b) * 1.1, 0.0, 0.92)); }',
});

// Smoke, dust and flame: a = place, birth · b = speed, life · c = size at birth, at the end, spin, thickness · d = colour, seed (whole part: 0 smoke, 1 flame, 2 dust)
const puffMaterial = (flame) => new ShaderMaterial({
  uniforms: { ...share }, transparent: true, depthWrite: false, blending: flame ? AdditiveBlending : NormalBlending,
  vertexShader: /* glsl */`
    attribute vec4 aA, aB, aC, aD; uniform float uNow, uHalf; uniform vec4 uLampAt[${LAMPS}]; uniform vec3 uLampColour[${LAMPS}]; varying vec2 vQ; varying vec4 vC; varying vec3 vS, vGlow; varying float vUp;
    void main() {
      float t = uNow - aA.w, life = aB.w, age = t / life; vUp = 1.0; vGlow = vec3(0.0); if (t < 0.0 || age > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      const float k = ${flame ? '6.5' : '1.6'}; vec3 p = aA.xyz + aB.xyz * (1.0 - exp(-k * t)) / k; float seed = fract(aD.w) * 43.0;
      ${flame ? 'p.xy += vec2(sin(t * 9.0 + seed), cos(t * 8.0 + seed * 1.7)) * 0.012 * age; p.z += 0.42 * t * (0.6 + t);' : 'p.xy += vec2(sin(t * 0.9 + seed), cos(t * 0.7 + seed)) * 0.06 * t; p.z += aC.w > 0.0 ? 0.10 * t : 0.0;'}
      p.xy = clamp(p.xy, vec2(-uHalf + 0.05), vec2(uHalf - 0.05));
      float size = mix(aC.x, aC.y, ${flame ? 'sin(min(age * 2.4, 1.0) * 1.5708) * (1.0 - age * 0.75)' : 'sqrt(age)'}), a = seed + aC.z * t; vec2 q = position.xy * 2.0; vQ = q; ${flame ? '' : 'p.z = max(p.z, size * 0.62);'}
      vec4 v = viewMatrix * vec4(p, 1.0); vec2 r = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)); ${flame ? 'vec2 way = (viewMatrix * vec4(aB.xyz * exp(-k * t) + vec3(0.0, 0.0, 0.42 * (0.6 + 2.0 * t)), 0.0)).xy; float quick = length(way); way = quick > 0.02 ? way / quick : vec2(0.0, 1.0); r = vec2(way.y, -way.x) * q.x * 0.8 + way * q.y * (1.25 + min(quick * 0.55, 2.2));' : ''}
      v.xy += r * size; vUp = p.z + (viewMatrix[2][0] * r.x + viewMatrix[2][1] * r.y) * size; gl_Position = projectionMatrix * v;
      float fade = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.35, 1.0, age)) * clamp((-v.z - 0.12) * 3.0, 0.0, 1.0);
      vC = vec4(aD.rgb, abs(aC.w) * fade); vS = vec3(seed, age, t);
      ${flame ? '' : `for (int n = 0; n < ${LAMPS}; n++) { vec3 d = p - uLampAt[n].xyz; vGlow += uLampColour[n] * uLampAt[n].w / (0.05 + dot(d, d) * 5.0); }`}
    }`,
  fragmentShader: flame ? /* glsl */`
    uniform sampler2D tNoise; varying vec2 vQ; varying vec4 vC; varying vec3 vS;
    void main() {
      float n = texture2D(tNoise, vQ * vec2(0.16, 0.10) + vec2(vS.x, vS.x * 0.7 - vS.z * 0.75)).g * 0.65 + texture2D(tNoise, vQ * vec2(0.34, 0.2) + vec2(vS.x * 1.7, -vS.z * 1.3)).g * 0.35;
      float r = length(vQ * vec2(1.0 + 0.55 * max(vQ.y, 0.0), 0.85)), body = smoothstep(0.98, 0.25, r + (n - 0.42) * 1.25 + vS.y * 0.35);
      if (body < 0.01) discard;
      float heat = body * (1.0 - vS.y * 0.75); vec3 c = mix(vec3(0.75, 0.10, 0.012), vec3(1.0, 0.42, 0.06), smoothstep(0.1, 0.55, heat)); c = mix(c, vec3(1.0, 0.80, 0.36), smoothstep(0.5, 0.95, heat));
      gl_FragColor = vec4(c * vC.rgb * body * vC.a * 2.6, 1.0);
    }` : /* glsl */`
    uniform sampler2D tNoise; varying vec2 vQ; varying vec4 vC; varying vec3 vS, vGlow; varying float vUp;
    void main() {
      float r = length(vQ); if (r > 1.0) discard;
      float n = texture2D(tNoise, vQ * 0.13 + vec2(vS.x, vS.x * 1.3 + vS.z * 0.03)).r * 0.6 + texture2D(tNoise, vQ * 0.05 + vS.x * 2.0).g * 0.5;
      float body = smoothstep(1.0, 0.1, r + (n - 0.5) * 1.15 + vS.y * 0.22);
      float lit = 0.62 + 0.42 * vQ.y * (1.0 - r * 0.5) + (n - 0.5) * 0.55;
      gl_FragColor = vec4((vC.rgb + 0.10) * (vec3(lit) + vGlow * (0.45 + 0.7 * n)) - 0.10 * lit, body * vC.a * smoothstep(0.0, 0.07, vUp));
    }`,
});

// The glare where it happens, for one to three pictures: a white core, a few uneven rays, a haze. a = place, birth · b = size (m), life, brightness, seed · d = colour
const glareMaterial = () => new ShaderMaterial({
  uniforms: share, transparent: true, depthWrite: false, blending: AdditiveBlending,
  vertexShader: `attribute vec4 aA, aB, aC, aD; uniform float uNow; varying vec2 vQ; varying vec4 vC; varying float vSeed;
    void main() {
      float age = (uNow - aA.w) / aB.y; vQ = position.xy * 2.0; vSeed = aB.w * 40.0; if (age < 0.0 || age > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec4 v = viewMatrix * vec4(aA.xyz, 1.0); v.xyz *= 1.0 - min(0.5, aB.x * 0.8 / max(-v.z, 0.1)); v.xy += vQ * aB.x * (0.7 + 0.5 * age); gl_Position = projectionMatrix * v;
      vC = vec4(aD.rgb, aB.z * (1.0 - age) * (1.0 - age)); }`,
  fragmentShader: `varying vec2 vQ; varying vec4 vC; varying float vSeed;
    void main() {
      float r = length(vQ), a = atan(vQ.y, vQ.x), edge = 1.0 - smoothstep(0.6, 1.0, r); if (edge <= 0.0) discard;
      float ray = pow(abs(sin(a * 2.5 + vSeed)), 18.0) * (0.5 + 0.5 * sin(a * 3.0 + vSeed * 1.7)) + pow(abs(sin(a * 3.5 + vSeed * 2.3)), 26.0) * 0.7;
      float core = exp(-r * r * 60.0) * 5.0 + exp(-r * 7.0) * 0.8 + ray * exp(-r * 5.0) * 0.9; gl_FragColor = vec4(mix(vC.rgb, vec3(1.0, 0.97, 0.92), exp(-r * 9.0)) * core * vC.a * edge, 0.0); }`,
});

// Solid bits. Same path, tumbling as they go and lying flat at the end. c = landing time, drag, scale, spin · d = colour, seed
function bitMaterial({ metal, rough }) {
  const m = new MeshStandardMaterial({ metalness: metal, roughness: rough, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNow = share.uNow; shader.uniforms.uHalf = share.uHalf;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aA, aB, aC, aD; varying vec3 vBit;\n' + FLY + `
      mat3 roll(vec3 a, float r) { float c = cos(r), s = sin(r); vec3 k = a * (1.0 - c); return mat3(c + a.x * k.x, a.y * k.x + a.z * s, a.z * k.x - a.y * s, a.x * k.y - a.z * s, c + a.y * k.y, a.z * k.y + a.x * s, a.x * k.z + a.y * s, a.y * k.z - a.x * s, c + a.z * k.z); }`)
      .replace('#include <beginnormal_vertex>', `
        float bT = uNow - aA.w, bS = fract(aD.w) * 97.0; vBit = aD.rgb;
        vec3 bP = fly(aA.xyz, aB.xyz, max(bT, 0.0), aC.y, aC.x, 0.34, aC.z * 0.12 + 0.0006);
        float bF = smoothstep(0.0, 0.35, bT - aC.x), bA = aC.w * min(bT, aC.x + 0.12);
        vec3 bAx = normalize(vec3(sin(bS), cos(bS * 1.7), sin(bS * 2.3 + 1.0)));
        mat3 bM = roll(vec3(0.0, 0.0, 1.0), bS) * roll(bAx, mix(bA, 0.0, bF));
        vec3 objectNormal = bM * normal;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = bP + bM * position * aC.z * step(0.0, bT) * step(bT, aB.w);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBit;').replace('#include <map_fragment>', 'diffuseColor.rgb = vBit;');
  };
  m.customProgramCacheKey = () => 'fight-bit';
  return m;
}

// shapes about 1 unit long, flat on z = 0
const flake = () => { const g = new BufferGeometry(), p = [], N = 5; for (let k = 0; k < N; k++) { const a = k / N, b = (k + 1) / N, z = (u) => 0.22 * Math.sin(u * 2.6), w = (u) => 0.22 * (1 - 0.65 * u); for (const [u, s] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) p.push(u - 0.5, s * w(u), z(u)); } g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); return g; };
const curl = () => { const g = new BufferGeometry(), p = [], N = 40, at = (u, s) => { const a = u * 15, r = 0.15 * (1 - 0.35 * u); return [Math.cos(a) * r, (u - 0.5) * 1.1 + s * 0.07, 0.14 + Math.sin(a) * r]; }; for (let k = 0; k < N; k++) { const a = k / N, b = (k + 1) / N; for (const [u, s] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) p.push(...at(u, s)); } g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); return g; };
const splinter = () => { const g = new BoxGeometry(1, 0.07, 0.045).toNonIndexed(); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k); p.setY(k, p.getY(k) * (x > 0 ? 0.2 : 1) + (x > 0 ? 0.03 : 0)); } g.deleteAttribute('uv'); g.computeVertexNormals(); return g; };
// A crumb is broken off, not cast: a flat lump with uneven sides, thicker at one end. (It was a twenty-sided body, and on the floor lay dice.)
export const crumb = () => {
  const N = 7, wide = [0.5, 0.31, 0.44, 0.25, 0.39, 0.47, 0.22], turn = [0, 1.05, 1.7, 2.75, 3.5, 4.55, 5.3], high = [0.1, 0.16, 0.3, 0.34, 0.24, 0.12, 0.07], p = [];
  const low = (k) => [Math.cos(turn[k % N]) * wide[k % N], Math.sin(turn[k % N]) * wide[k % N], 0], top = (k) => { const [x, y] = low(k), s = 0.62 + 0.25 * ((k * 3) % N) / N; return [x * s + 0.03, y * s - 0.02, high[k % N]]; }, peak = [-0.09, 0.05, 0.33];
  for (let k = 0; k < N; k++) p.push(...low(k), ...low(k + 1), ...top(k + 1), ...low(k), ...top(k + 1), ...top(k), ...top(k), ...top(k + 1), ...peak);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.computeVertexNormals(); return g;
};
const bolt = () => { const c = (r, h, x, n) => { const g = new CylinderGeometry(r, r, h, n).rotateZ(Math.PI / 2).translate(x, 0, 0.42); g.deleteAttribute('uv'); return g; }; return mergeGeometries([c(0.42, 0.5, -0.65, 12), c(0.25, 1.25, 0.22, 10)]).toNonIndexed(); };

// How each look comes apart: sparks (share, colour, forks), bits (shape, share, colour, size in m)
const STEEL = { spark: 1, colour: '#ffb45c', fork: 0.32, bits: [['flake', 0.35, '#c9ccd0', 0.006]] };
export const BREAKS = {
  'steel-scale': STEEL, 'steel-ground': STEEL, 'steel-stainless': { ...STEEL, fork: 0.14, colour: '#ffab52' }, 'black-oxide': STEEL, tungsten: { spark: 0.4, colour: '#ff8a3c', fork: 0, bits: [['crumb', 0.5, '#4a4b50', 0.004]] },
  titanium: { spark: 1.5, colour: '#f4f6ff', fork: 0.55, bits: [['flake', 0.4, '#b9b2a8', 0.007]] }, magnesium: { spark: 1.0, colour: '#ffffff', fork: 0.3, bits: [['flake', 0.8, '#c6c7c5', 0.007]] },
  aluminium: { spark: 0, bits: [['flake', 1.5, '#e4e7ea', 0.0085]] }, brass: { spark: 0, bits: [['flake', 1.2, '#d6ab4e', 0.007]] }, copper: { spark: 0, bits: [['flake', 1, '#cc7a50', 0.006]] },
  uhmw: { spark: 0, bits: [['curl', 1.3, '#f4f6f2', 0.034]] }, delrin: { spark: 0, bits: [['curl', 1.0, '#1c1c1e', 0.026]] }, nylon: { spark: 0, bits: [['curl', 0.8, '#dedacb', 0.026], ['crumb', 0.4, '#dedacb', 0.005]] },
  polycarbonate: { spark: 0, bits: [['flake', 0.7, '#dcecf0', 0.014], ['curl', 0.4, '#dfeef2', 0.024]] }, abs: { spark: 0, bits: [['crumb', 1, null, 0.006], ['flake', 0.5, null, 0.012]] }, pla: { spark: 0, bits: [['crumb', 0.8, null, 0.006], ['splinter', 0.6, null, 0.02]] }, tpu: { spark: 0, bits: [['crumb', 0.8, null, 0.007], ['curl', 0.4, null, 0.02]] },
  carbon: { spark: 0, dust: '#1b1c1e', bits: [['splinter', 1.4, '#17181a', 0.022], ['crumb', 0.6, '#202124', 0.004]] }, fibreglass: { spark: 0, dust: '#c9cba0', bits: [['splinter', 1.2, '#c6c98a', 0.022]] },
  ply: { spark: 0, dust: '#c0a070', bits: [['splinter', 1.7, '#c59a63', 0.036], ['crumb', 0.6, '#b98d58', 0.006]] }, rubber: { spark: 0, bits: [['crumb', 1.2, '#1b1b1c', 0.009]] }, foam: { spark: 0, bits: [['crumb', 1.6, null, 0.011]] }, vinyl: { spark: 0, bits: [['flake', 0.6, null, 0.01]] },
};
const IRON = /^steel|black-oxide|tungsten|titanium/;

export class Effects {
  constructor(room, { quality = 'high', scale = 1 } = {}) {
    this.room = room; this.group = new Group(); this.now = 0; this.scale = scale; this.quality = quality; const k = quality === 'low' ? 0.4 : 1; this.much = k;
    share.uHalf.value = room.half; share.tNoise.value = surfaceTextures().noise;
    const quad = new PlaneGeometry(1, 1), n = (x) => Math.round(x * k);
    this.spark = new Pool(quad, sparkMaterial(), n(36000), { order: 8 }); this.smokes = new Pool(quad, puffMaterial(false), n(1300), { order: 7, hidden: true }); this.fires = new Pool(quad, puffMaterial(true), n(1100), { order: 9 }); this.glares = new Pool(quad, glareMaterial(), 48, { order: 10 });
    const shiny = bitMaterial({ metal: 1, rough: 0.3 }), dull = bitMaterial({ metal: 0, rough: 0.6 });
    this.bits = { flake: new Pool(flake(), shiny, n(3500), { order: 0 }), flakeDull: new Pool(flake(), dull, n(900), { order: 0 }), curl: new Pool(curl(), dull, n(900), { order: 0 }), splinter: new Pool(splinter(), dull, n(1500), { order: 0 }), crumb: new Pool(crumb(), dull, n(2500), { order: 0 }), bolt: new Pool(bolt(), bitMaterial({ metal: 0.9, rough: 0.35 }), 300, { order: 0 }) };
    this.pools = [this.spark, this.smokes, this.fires, this.glares, ...Object.values(this.bits)];
    for (const p of this.pools) this.group.add(p.mesh);
    this.lights = Array.from({ length: LAMPS }, () => { const light = new PointLight('#ffffff', 0, 7 * Math.max(1, scale), 1.7); this.group.add(light); return { light, power: 0, born: -10, life: 0.1, way: null }; });
    this.hearth = this.lights.pop();                          // the one for what burns (fight/burn.js)
    this.flying = [];
  }

  time(t, { shutter = 1 / 60, size } = {}) {
    this.now = t; share.uNow.value = t; share.uOpen.value = shutter; if (size) share.uSize.value.copy(size);
    for (const p of this.pools) p.flush();
    this.lights.forEach((l, k) => {
      const age = t - l.born, on = age >= 0 && age < l.life; l.light.intensity = on ? l.power * (1 - age / l.life) ** 2 * (l.flicker ? 0.7 + 0.3 * Math.sin(t * 131) * Math.sin(t * 77) : 1) : 0;
      if (on && l.way) l.light.position.copy(l.from).addScaledVector(l.way, 1 - Math.exp(-age * 5));      // it goes with the sparks it belongs to
      this.shine(k, l.light);
    });
    this.shine(LAMPS - 1, this.hearth.light);
  }

  shine(k, light) { share.uLampAt.value[k].set(light.position.x, light.position.y, light.position.z, light.intensity * 0.055); share.uLampColour.value[k].copy(light.color); }

  clear() { this.hearth.light.intensity = 0; for (const p of this.pools) p.clear(); for (const l of this.lights) l.born = -10; for (const f of this.flying) this.drop(f); this.flying = []; }

  // way: where the sparks go that make this light, m
  flash(at, colour, power, life = 0.09, flicker = false, way = null) {
    const l = this.lights.reduce((a, b) => (a.born + a.life < b.born + b.life ? a : b));
    l.light.color.set(colour); l.light.position.set(at.x, at.y, Math.max(at.z, 0.02) + 0.30); l.power = power; l.born = this.now; l.life = life; l.flicker = flicker; l.way = way?.clone() ?? null; l.from = l.light.position.clone();
  }

  // The point itself, too bright to look at. size in m
  glare(at, size, heat, colour = '#ffd9a0', life = 0.05) { const c = _colour.set(colour); this.glares.add(at.x, at.y, Math.max(at.z, 0.01), this.now, size * this.scale, life, heat, Math.random(), 0, 0, 0, 0, c.r, c.g, c.b, 0); }

  // Sparks as a tooth throws them: a flat fan along its own path, in the plane it turns in, with a haze of slower ones round it and a
  // few fat drops that fall, hop and roll. axis: what the tooth turns about. speed: the quickest, m/s
  fan(at, way, axis, n, { speed = 16, colour = '#ffb45c', fork = 0.3, heat = 2.4, drops = 0.045, wide = 1, late = 0.012 } = {}) {
    const c = _colour.set(colour), t = this.now; n = Math.round(n * this.much); const side = _side.copy(axis ?? _up).addScaledVector(way, -way.dot(axis ?? _up)); if (side.lengthSq() < 0.05) side.set(way.y, way.z, -way.x).cross(way); side.normalize(); const over = _over.crossVectors(side, way);
    const z = Math.max(0.004, at.z);
    for (let q = 0; q < n; q++) {
      const kind = Math.random(), v = _v; let k, L, size, hot = heat * rnd(0.6, 1.4), s;
      if (kind < drops) { v.copy(way).multiplyScalar(0.7).add(_w.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.2, 1))).normalize(); s = speed * rnd(0.06, 0.30); k = rnd(0.5, 1.1); L = rnd(0.8, 2.2); size = rnd(0.0011, 0.0024); hot *= 0.9; }
      else if (kind < 0.74) { const a = (rnd(-1, 1) + rnd(-1, 1)) * 0.17 * wide + 0.08, b = (rnd(-1, 1) + rnd(-1, 1)) * 0.10 * wide; v.copy(way).multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a)).addScaledVector(side, b).normalize(); s = speed * (0.22 + 0.9 * Math.random() ** 1.3); k = rnd(2.4, 6.5); L = rnd(0.2, 0.85); size = rnd(0.0005, 0.0013); }
      else { v.copy(way).multiplyScalar(0.5).add(_w.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.7, 1))).normalize(); s = speed * rnd(0.1, 0.55); k = rnd(2.5, 6); L = rnd(0.15, 0.6); size = rnd(0.0004, 0.0010); }
      v.multiplyScalar(s); if (at.z < 0.02 && v.z < 0) v.z *= -0.35; size *= this.scale;
      const born = t + rnd(late); this.spark.add(at.x, at.y, z, born, v.x, v.y, v.z, L, landing(z, v.z, k, 0.003), k, size, hot, c.r, c.g, c.b, Math.random());
      if (kind > drops && Math.random() < fork) this.burst(at, z, v, k, born, L * rnd(0.3, 0.8), size, hot, c);
    }
  }

  // carbon in the steel bursts: a spark that ends in a small star
  burst(at, z, v, k, born, s, size, heat, c) {
    const E = Math.exp(-k * s), px = at.x + (v.x * (1 - E)) / k, py = at.y + (v.y * (1 - E)) / k, pz = z + ((v.z + G / k) / k) * (1 - E) - (G * s) / k; if (pz < 0.01) return;
    for (let m = 0; m < 3 + Math.random() * 3; m++) this.spark.add(px, py, pz, born + s, v.x * E * 0.5 + rnd(-2.2, 2.2), v.y * E * 0.5 + rnd(-2.2, 2.2), v.z * E * 0.4 + rnd(-1.6, 2.2), rnd(0.05, 0.16), 9, 5, size * 0.8, heat * 1.3, c.r, c.g, c.b, Math.random());
  }

  // Dust and grit that a blow shakes off the plates and off the machines
  shudder(at, reach, power) {
    for (let k = Math.ceil((5 + 8 * power) * this.much); k > 0; k--) { const a = rnd(6.283), s = 0.5 + reach * rnd(0.8, 2.2), r = reach * rnd(0.6, 1.1); this.puff({ x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, z: 0.02 }, { speed: [Math.cos(a) * s, Math.sin(a) * s, 0.06], from: 0.02, to: 0.13 + 0.10 * power, life: 0.9, thick: 0.035 + 0.03 * power, colour: '#8e90a6', rise: false, spread: 0.03 }); }
    for (let q = Math.round(26 * power * this.much); q > 0; q--) { const a = rnd(6.283), r = reach * rnd(0.3, 1.5); this.scatter('crumb', { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r, z: 0.004 }, _up, 0.6, { colour: '#6b6a70', size: 0.0032, speed: rnd(0.4, 1.7) * (0.5 + power), wide: 0.35, keep: 6 }); }
  }

  // n sparks from a point, mostly along dir. speed in m/s
  sparks(at, dir, n, { speed = 9, colour = '#ffb45c', wide = 0.75, fork = 0.3, life = 0.75, heat = 2.1 } = {}) {
    const c = _colour.set(colour), t = this.now, k0 = 2.1; n = Math.round(n * this.much);
    for (let q = 0; q < n; q++) {
      const v = _v.copy(dir).multiplyScalar(0.55).add(_w.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.55, 1)).multiplyScalar(wide)).normalize().multiplyScalar(speed * (0.25 + 1.2 * Math.random() ** 1.6)), z = Math.max(0.004, at.z), k = k0 * rnd(0.6, 1.6), L = life * rnd(0.35, 1.35);
      if (at.z < 0.02 && v.z < 0) v.z = -v.z * 0.4;
      const born = t + rnd(0.012), size = rnd(0.00045, 0.00125) * this.scale, hot = heat * rnd(0.5, 1.5);
      this.spark.add(at.x, at.y, z, born, v.x, v.y, v.z, L, landing(z, v.z, k, 0.003), k, size, hot, c.r, c.g, c.b, Math.random());
      if (Math.random() < fork) this.burst(at, z, v, k, born, L * rnd(0.3, 0.8), size, hot, c);
    }
  }

  // solid bits: kind of shape, how many
  scatter(shape, at, dir, n, { colour = '#cccccc', size = 0.008, speed = 4, wide = 0.9, metal = true, keep = 1e6, drag = 1.2 } = {}) {
    const pool = this.bits[shape === 'flake' && !metal ? 'flakeDull' : shape], c = _colour.set(colour), t = this.now; n = Math.round(n * (shape === 'bolt' ? 1 : this.much) + Math.random() * 0.8);
    for (let q = 0; q < n; q++) {
      const v = _v.copy(dir).multiplyScalar(0.6).add(_w.set(rnd(-1, 1), rnd(-1, 1), rnd(-0.3, 1.1)).multiplyScalar(wide)).normalize().multiplyScalar(speed * rnd(0.25, 1.25)), s = size * this.scale * rnd(0.45, 1.35), k = drag * rnd(0.7, 1.5), z = Math.max(at.z, 0.01), tone = rnd(0.78, 1.12);
      this.bits[shape] && pool.add(at.x + rnd(-0.01, 0.01), at.y + rnd(-0.01, 0.01), z, t + rnd(0.006), v.x, v.y, v.z, keep, landing(z, v.z, k, s * 0.12 + 0.0006), k, s, rnd(14, 55) * either(), c.r * tone, c.g * tone, c.b * tone, Math.random());
    }
  }

  puff(at, { speed = [0, 0, 0.3], from = 0.03, to = 0.3, life = 2, thick = 0.4, colour = '#9a9a9c', spin = 0.5, rise = true, spread = 0.02 } = {}) {
    const c = _colour.set(colour);
    this.smokes.add(at.x + rnd(-spread, spread), at.y + rnd(-spread, spread), Math.max(0.02, at.z + rnd(-spread, spread) * 0.5), this.now, speed[0] + rnd(-0.12, 0.12), speed[1] + rnd(-0.12, 0.12), speed[2] * rnd(0.7, 1.3), life * rnd(0.7, 1.3), from * this.scale, to * this.scale * rnd(0.7, 1.3), rnd(-spin, spin), rise ? thick : -thick, c.r, c.g, c.b, Math.random() * 0.999);
  }

  // Gas let go: cold air makes a narrow white streak that is gone in a moment. `way` is a direction, `power` 1 is a valve that opens
  jet(at, way, power = 1) {
    for (let k = 0; k < Math.ceil(9 * power * this.much); k++) { const v = rnd(0.4, 3.4) * (0.6 + 0.4 * power), side = 0.16; this.puff(at, { colour: '#e6eaef', thick: 0.34, from: 0.010, to: 0.035 + v * 0.018, life: rnd(0.16, 0.38), spread: 0.004, speed: [(way.x + rnd(-side, side)) * v, (way.y + rnd(-side, side)) * v, (way.z + rnd(-side, side)) * v] }); }
  }

  dust(at, n, { colour = '#8c8d9c', speed = 1.4, size = 0.28, thick = 0.08 } = {}) { for (let k = 0; k < Math.ceil(n * this.much); k++) { const a = rnd(6.283), s = speed * rnd(0.3, 1); this.puff({ x: at.x, y: at.y, z: 0.03 }, { speed: [Math.cos(a) * s, Math.sin(a) * s, 0.10], from: 0.04, to: size, life: 1.3, thick, colour, rise: false, spread: 0.05 }); } }

  // way: m/s of a jet, or null for a fire that only rises. tint: over the colour of the flame
  flame(at, power = 1, { way = null, tint = [1, 1, 1], life = 1, spread = 0.03 } = {}) {
    const s = this.scale, r = spread * s * power;
    this.fires.add(at.x + rnd(-r, r), at.y + rnd(-r, r), Math.max(0.015, at.z + rnd(-0.01, 0.02)), this.now, (way?.x ?? 0) + rnd(-0.12, 0.12), (way?.y ?? 0) + rnd(-0.12, 0.12), (way?.z ?? 0) + rnd(0.15, 0.45), rnd(0.28, 0.62) * life, 0.02 * s, rnd(0.07, 0.15) * s * Math.sqrt(power), 0, rnd(0.6, 1), ...tint, Math.random() * 0.999);
  }

  // copper meeting copper: a white snap that stutters, and beads of molten copper that fall and hop
  arc(at, big = false) {
    this.sparks(at, _up, big ? 60 : rnd(10, 22), { speed: big ? 5 : 3.2, colour: '#dbe8ff', wide: 1, fork: 0.1, life: 0.22, heat: 6 });
    this.fan(at, _up, null, big ? 90 : rnd(8, 22), { speed: big ? 7 : 4, colour: '#ffb070', fork: 0, heat: 2.6, drops: 0.5, wide: 5 });
    this.glare(at, big ? 0.17 : 0.07, big ? 3.2 : 2, '#a9c8ff', big ? 0.09 : 0.05); this.flash(at, '#b9d2ff', big ? 9 : 2.6, big ? 0.13 : 0.06, true);
    for (let k = big ? 12 : 3; k > 0; k--) this.puff(at, { colour: '#a3a6ae', thick: big ? 0.09 : 0.06, from: 0.012, to: rnd(0.05, big ? 0.17 : 0.09), life: rnd(0.6, big ? 1.6 : 1), speed: [rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(0.2, 1)], spread: 0.03 });
  }

  // A blow. struck: { look, colour } of what was hit, tool: { look } of what hit it. way: where the tooth was going, axis: what it turns
  // about, tip: how fast it was (m/s)
  hit(e, struck, tool, { way = null, axis = null, tip = 0 } = {}) {
    const at = _at.fromArray(e.at), dir = way ?? new Vector3().fromArray(e.dir ?? [0, 0, 1]), J = Math.max(0, e.J ?? 0), size = Math.sqrt(J), soft = e.how === 'slam' || e.how === 'crush' || e.how === 'floor' || e.how === 'wall';
    const b = BREAKS[struck?.look] ?? null, w = BREAKS[tool?.look] ?? null, iron = IRON.test(struck?.look ?? '') && (!tool || IRON.test(tool.look) || e.how !== 'skid'), throwDir = dir.clone().setZ(Math.max(dir.z, -0.35) + 0.12).normalize();
    if (e.sparks || (iron && !soft)) this.shower(e, at, dir, axis, tip, b?.spark ? b : w?.spark ? w : STEEL, size, soft);
    if (b && !soft && J > 3) this.crumbs(b, struck, at, throwDir, size);
    if (J > 250) for (let k = 0; k < clamp(size * 0.12, 1, 7); k++) this.puff(at, { colour: '#8d8c92', thick: 0.07, from: 0.02, to: 0.18 + size * 0.003, life: 1.1, speed: [throwDir.x * 1.8, throwDir.y * 1.8, 0.4] });
    if (e.how === 'floor' || (e.how === 'slam' && at.z < 0.1)) this.dust(at, clamp(size * 0.35, 1, 10), { size: clamp(0.18 + size * 0.012, 0.2, 0.6) });
    if (e.how === 'wall' && J > 40) this.dust({ x: at.x, y: at.y }, clamp(size * 0.2, 1, 6), { size: 0.3, speed: 0.6 });
  }

  // Steel on steel. As many as the energy pays for: a few dozen from a touch, some thousands from the blow that ends it
  shower(e, at, dir, axis, tip, s, size, soft) {
    const n = clamp(11 * (e.J ?? 0) ** 0.72 * s.spark * (soft && !e.sparks ? 0.25 : 1), 5, 3400), speed = clamp(Math.max(6 + size * 0.42, tip * 0.42), 6, 34), heat = 2.3 + Math.min(1.4, size * 0.03);
    this.fan(at, dir, axis, n, { speed, colour: s.colour, fork: s.fork * 0.6, heat });
    if (size > 5) {
      this.glare(at, clamp(0.05 + size * 0.0085, 0.06, 0.46), clamp(0.9 + size * 0.05, 1, 3), s.colour, clamp(0.035 + size * 0.0008, 0.035, 0.07));
      this.flash(at, '#ffd9a6', clamp(size * 0.30, 0.8, 12), clamp(0.035 + size * 0.0009, 0.04, 0.075));
      if (size > 9) this.flash(at, s.colour, clamp(size * 0.075, 0.5, 3), 0.42, true, _w.copy(dir).multiplyScalar(speed * 0.10).clone());
    }
  }

  crumbs(b, struck, at, way, size) {                         // what the tooth took out of it
    for (const [shape, share_, colour, long] of b.bits) this.scatter(shape, at, way, clamp(size * 1.7 * share_, 0.4, 110), { colour: colour ?? struck.colour ?? '#555', size: long * clamp(0.7 + size * 0.012, 0.7, 1.6), speed: clamp(2.4 + size * 0.17, 2, 11), metal: b === STEEL || !!b.spark || /alum|brass|copper/.test(struck.look) });
    if (struck.colour && b.bits[0][2]) this.scatter('flake', at, way, clamp(size * 0.9, 0, 46), { colour: struck.colour, size: 0.0052, speed: 4.5, metal: false });   // paint comes off as well
    if (b.dust) for (let k = 0; k < clamp(size * 0.25, 1, 9); k++) this.puff(at, { colour: b.dust, thick: rnd(0.12, 0.26), from: 0.03, to: rnd(0.18, 0.4), life: rnd(0.8, 1.6), speed: [way.x * 1.6, way.y * 1.6, 0.5] });
  }

  // What a cut has taken away (cm3), as pieces one can see fly: a few big ones and many small
  shards(spec, at, way, lost, speed = 5) {
    const b = BREAKS[spec?.look]; if (!b || !(lost > 0.15)) return; const n = clamp(3 + lost * 2.2, 3, 26), long = clamp(Math.cbrt(lost / n) * 0.016, 0.006, 0.04), metal = isMetal(spec.look);
    for (let k = 0; k < 2; k++) this.scatter(k || !metal ? (b.bits.find(([shape]) => shape !== 'curl') ?? b.bits[0])[0] : 'flake', at, way, k ? n * 0.3 : n, { colour: k || metal ? b.bits[0][2] ?? spec.colour ?? '#777' : spec.colour ?? b.bits[0][2] ?? '#777', size: long * (k ? 1.9 : 1), speed, metal, wide: 0.7 });
  }

  // bolts from where their heads were (world), in the way the piece goes
  bolts(places, dir) { for (const { at, d } of places) this.scatter('bolt', at, dir, 1, { colour: '#3a3b40', size: (d ?? 5) * 0.0021 / this.scale, speed: rnd(2.5, 7), wide: 0.8 }); }

  // A belt or chain that lets go: one loose rope that keeps some of its speed.
  throwLoop({ points, speed, chain, width, up }) {
    if (points.length < 3) return;
    const { points: p, length } = resample(points), cable = new Cable({ od: chain ? 6 : 3, conductors: 1, colours: [chain ? '#6f7278' : '#1a1b1c'], length, sleeve: chain ? 'rope' : 'belt', wander: chain ? -1 : 0, flat: chain ? [1.0, 0.9] : [Math.max(1, width / 3), 0.55], sides: 10 });
    cable.across[0] = up ? up.clone() : null;
    const rope = new Rope(p, length, { stiff: 0 }), centre = p.reduce((a, q) => a.add(q), new Vector3()).divideScalar(p.length), kick = rnd(1.2, 2.4);
    rope.last.forEach((q, k) => { const way = _v.subVectors(p[(k + 1) % p.length], p[Math.max(0, k - 1)]).normalize(), out = _w.subVectors(p[k], centre).normalize(); q.addScaledVector(way, -clamp(speed, -9, 9) * 0.009).addScaledVector(out, -kick * 0.009); q.z -= rnd(1, 2.4) * 0.009; });
    const f = { cable, rope, life: 0 }; this.group.add(cable.mesh); this.flying.push(f); if (this.flying.length > 8) this.drop(this.flying.shift());
  }

  step(dt) {                                                // the few things that do not follow a formula
    if (!(dt > 0)) return;
    for (const f of this.flying) { f.life += dt; if (f.life < 9) f.rope.step(Math.min(dt, 0.05), _gravity, 0.004, null); f.rope.p.forEach((q, k) => f.cable.points[k].copy(q)); f.cable.frames(); }
  }

  drop(f) { f.cable.mesh.removeFromParent(); f.cable.dispose(); }
  dispose() { this.clear(); this.group.removeFromParent(); for (const p of this.pools) p.dispose(); }
}
const _colour = new Color(), _side = new Vector3(), _over = new Vector3(), _v = new Vector3(), _w = new Vector3(), _at = new Vector3(), _up = new Vector3(0, 0, 1), _gravity = new Vector3(0, 0, -G);
