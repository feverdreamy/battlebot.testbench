// Belts and chains: closed loops that run over their pulleys.
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, Vector3 } from 'three';
import { chainLinks } from './parts.js';
import { geometryOf } from './skin.js';
import { solidMaterial } from './surface.js';
import { surfaceTextures } from './textures.js';

const PITCH = { htd3: 3, htd5: 5, htd8: 8, gt2: 2, 25: 6.35, 35: 9.525, 219: 7.77, 40: 12.7, 428: 12.7 };

export function pitchOf(loop, uses) {
  if (loop.pitch > 0) return loop.pitch;
  for (const use of uses) for (const [name, mm] of Object.entries(PITCH)) if (use && new RegExp(`(^|[-#])${name}m?(-|$)`).test(use)) return mm;
  return loop.type === 'chain' ? 6.35 : 5;
}

function measure(path) {                                    // closed, evenly usable: points (m), length, plane normal
  const p = path.map((q) => new Vector3().fromArray(q).multiplyScalar(0.001));
  if (p[0].distanceTo(p.at(-1)) < 1e-5) p.pop();
  const normal = new Vector3(), at = [0];
  p.forEach((a, k) => { const b = p[(k + 1) % p.length]; normal.x += (a.y - b.y) * (a.z + b.z); normal.y += (a.z - b.z) * (a.x + b.x); normal.z += (a.x - b.x) * (a.y + b.y); at.push(at[k] + a.distanceTo(b)); });
  return { points: p, at, length: at.at(-1), normal: normal.normalize() };
}

function sampler({ points, at, length }) {                  // place and direction at a length along the loop
  let k = 0;
  return (s, place, way) => {
    const want = ((s % length) + length) % length;
    if (want < at[k]) k = 0;
    while (k < points.length - 1 && at[k + 1] < want) k++;
    const a = points[k], b = points[(k + 1) % points.length];
    place.lerpVectors(a, b, (want - at[k]) / (at[k + 1] - at[k] || 1));
    way.subVectors(b, a).normalize();
  };
}

const BELT_HEAD = /* glsl */`
attribute vec3 aOut, aWay; attribute vec3 aLay;             // along (m), across (-1..1), layer (0 back, 1 inside)
uniform vec4 uBelt;                                         // pitch, half width, back, tooth height
uniform float uShift, uSmear, uFlap;
varying vec3 vLay; varying float vTooth;
`;
const BELT_BODY = /* glsl */`
vec3 side = cross(aWay, aOut);
float phase = fract((aLay.x - uShift) / uBelt.x), hump = smoothstep(0.18, 0.34, phase) * (1.0 - smoothstep(0.66, 0.82, phase));
float hump2 = smoothstep(0.18, 0.34, fract(phase + 0.04)) * (1.0 - smoothstep(0.66, 0.82, fract(phase + 0.04)));
float tooth = mix(hump, 0.5, uSmear);
vec3 transformed = position + aOut * (aLay.z < 0.5 ? uBelt.z * 0.5 : -uBelt.z * 0.5 - uBelt.w * tooth) + side * aLay.y * uBelt.y;
transformed += aOut * sin(aLay.x * 90.0 - uShift * 40.0) * uFlap;
vLay = aLay; vTooth = tooth;
`;

class Belt {
  constructor(loop, pitch) {
    this.measure = measure(loop.path);
    const { length, normal } = this.measure, rings = Math.min(1400, Math.round((length * 1000) / pitch) * 8), sample = sampler(this.measure);
    const strips = [[0, -1, 0, 1], [1, 1, 1, -1], [0, 1, 1, 1], [1, -1, 0, -1]];         // [layer, across] pairs: back, inside, two sides
    const count = strips.length * 2 * (rings + 1), at = new Float32Array(count * 3), out = new Float32Array(count * 3), way = new Float32Array(count * 3), lay = new Float32Array(count * 3), n = new Float32Array(count * 3), index = [];
    const p = new Vector3(), w = new Vector3(), o = new Vector3(), side = new Vector3();
    let c = 0;
    strips.forEach(([la, aa, lb, ab], s) => {
      for (let k = 0; k <= rings; k++) {
        const along = (k / rings) * length;
        sample(along % length, p, w); o.crossVectors(w, normal); side.crossVectors(w, o);
        for (const [layer, across] of [[la, aa], [lb, ab]]) {
          p.toArray(at, c * 3); o.toArray(out, c * 3); w.toArray(way, c * 3); lay.set([along, across, layer], c * 3);
          const face = s === 0 ? o : s === 1 ? o.clone().negate() : side.clone().multiplyScalar(s === 2 ? 1 : -1);
          face.toArray(n, c * 3);
          c++;
        }
        if (k < rings) { const q = c - 2; index.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
    });
    const g = new BufferGeometry();
    for (const [name, data] of [['position', at], ['normal', n], ['aOut', out], ['aWay', way], ['aLay', lay]]) g.setAttribute(name, new BufferAttribute(data, 3));
    g.setIndex(index); g.computeBoundingSphere();
    this.uniforms = { uBelt: { value: [pitch / 1000, loop.width / 2000, pitch * 0.00030, pitch * 0.00040] }, uShift: { value: 0 }, uSmear: { value: 0 }, uFlap: { value: 0 }, tNoise: { value: surfaceTextures().noise } };
    const m = new MeshPhysicalMaterial({ color: '#131314', roughness: 0.68, side: 2 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + BELT_HEAD)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal;
          { float ph = fract((aLay.x - uShift) / uBelt.x); float up = (smoothstep(0.18, 0.34, ph + 0.03) * (1.0 - smoothstep(0.66, 0.82, ph + 0.03))) - (smoothstep(0.18, 0.34, ph - 0.03) * (1.0 - smoothstep(0.66, 0.82, ph - 0.03)));
            if (dot(normal, aOut) < -0.5) objectNormal = normalize(normal - aWay * up * 2.2 * (1.0 - uSmear)); }`)
        .replace('#include <begin_vertex>', BELT_BODY);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLay; varying float vTooth; uniform sampler2D tNoise; uniform float uShift;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <map_fragment>', `
          vec4 dust = texture2D(tNoise, vec2((vLay.x - uShift) * 9.0, vLay.y * 0.12));
          diffuseColor.rgb = vLay.z > 0.98 ? mix(vec3(0.020, 0.024, 0.022), vec3(0.050, 0.056, 0.052), dust.g) : mix(vec3(0.012), vec3(0.035), dust.r * dust.g);
          if (vLay.z < 0.02) { float rib = abs(vLay.y); diffuseColor.rgb *= rib > 0.93 ? 1.7 : 1.0; }`);
    };
    m.customProgramCacheKey = () => 'kerf-belt';
    this.object = new Mesh(g, m);
    this.object.castShadow = this.object.receiveShadow = true;
    this.pitch = pitch / 1000;
  }

  run(shift, speed, seconds) {
    this.uniforms.uShift.value = ((shift % this.measure.length) + this.measure.length) % this.measure.length;
    this.uniforms.uSmear.value = Math.min(1, Math.max(0, (Math.abs(speed) * seconds) / this.pitch - 0.3));
    this.uniforms.uFlap.value = Math.min(0.0007, Math.abs(speed) * 0.00003);
  }

  dispose() { this.object.geometry.dispose(); this.object.material.dispose(); }
}

const chainGeometry = new Map();
class Chain {
  constructor(loop, pitch) {
    this.measure = measure(loop.path);
    const pairs = Math.max(2, Math.round((this.measure.length * 1000) / pitch / 2)), key = `${pitch}/${loop.width}`;
    if (!chainGeometry.has(key)) chainGeometry.set(key, geometryOf(chainLinks(pitch, loop.width)));
    this.pitch = this.measure.length / pairs / 2;
    this.object = new InstancedMesh(chainGeometry.get(key), solidMaterial(null), pairs);
    this.object.castShadow = this.object.receiveShadow = true; this.object.frustumCulled = false;
    this.sample = sampler(this.measure);
    this.run(0);
  }

  run(shift) {
    const m = new Matrix4(), a = new Vector3(), b = new Vector3(), w = new Vector3(), up = new Vector3(), n = this.measure.normal;
    for (let k = 0; k < this.object.count; k++) {
      const s = shift + k * this.pitch * 2;
      this.sample(s, a, w); this.sample(s + this.pitch, b, w);
      w.subVectors(b, a).normalize(); up.crossVectors(n, w);
      this.object.setMatrixAt(k, m.makeBasis(w, up, n).setPosition(a));
    }
    this.object.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.object.material.dispose(); this.object.dispose(); }
}

export function makeLoop(loop, uses) {
  const pitch = pitchOf(loop, uses);
  return loop.type === 'chain' ? new Chain(loop, pitch) : new Belt(loop, pitch);
}
