// Dust, steam and tyre smoke. Every picture the list of puffs is worked out anew from what has happened up to that moment, so a jump in time shows
// the same cloud as playing through. One draw call.
//
//   const clouds = new Clouds({ light, shade });  scene.add(clouds.mesh)      what white stone sends back in the light of the hall and in its shade
//   clouds.begin(); clouds.puff({ x, y, z, r, alpha, turn, tone }) …; clouds.end(camera)
import { AddEquation, CustomBlending, DataTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OneMinusSrcAlphaFactor, PlaneGeometry, RedFormat, RepeatWrapping, ShaderMaterial, SrcAlphaFactor, Vector3 } from 'three';

const MOST = 420, SIDE = 256;
let grain = null;
function texture() {                                          // cloud noise that repeats, made once
  if (grain) return grain;
  const data = new Uint8Array(SIDE * SIDE), rows = [4, 8, 16, 32, 64], at = (x, y, n, s) => { let h = Math.imul((((x % n) + n) % n) + 1, 374761393) ^ Math.imul((((y % n) + n) % n) + s, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) { let v = 0, a = 0.52; rows.forEach((n, k) => { const u = (x / SIDE) * n, w = (y / SIDE) * n, i = Math.floor(u), j = Math.floor(w), f = u - i, g = w - j, p = f * f * (3 - 2 * f), q = g * g * (3 - 2 * g); v += a * ((at(i, j, n, k * 7) * (1 - p) + at(i + 1, j, n, k * 7) * p) * (1 - q) + (at(i, j + 1, n, k * 7) * (1 - p) + at(i + 1, j + 1, n, k * 7) * p) * q); a *= 0.52; }); data[y * SIDE + x] = Math.min(255, v * 255); }
  grain = new DataTexture(data, SIDE, SIDE, RedFormat); grain.wrapS = grain.wrapT = RepeatWrapping; grain.magFilter = LinearFilter; grain.minFilter = LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.needsUpdate = true;
  return grain;
}

export class Clouds {
  constructor({ light = [0.66, 0.645, 0.62], shade = [0.27, 0.275, 0.29] } = {}) {
    const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(2, 2); g.index = plane.index; g.setAttribute('position', plane.attributes.position);
    this.a = new Float32Array(MOST * 4); this.b = new Float32Array(MOST * 4); g.setAttribute('aPuff', new InstancedBufferAttribute(this.a, 4)); g.setAttribute('aLook', new InstancedBufferAttribute(this.b, 4)); g.instanceCount = 0;
    this.material = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: { tGrain: { value: texture() }, uLight: { value: new Vector3(...light) }, uShade: { value: new Vector3(...shade) } },
      vertexShader: /* glsl */`
attribute vec4 aPuff, aLook; varying vec2 vAt; varying vec4 vLook; varying float vHigh, vDeep;
void main() {
  vAt = position.xy; vLook = aLook; vec4 c = viewMatrix * vec4(aPuff.xyz, 1.0); c.xy += position.xy * aPuff.w;
  vec3 w = (inverse(viewMatrix) * c).xyz; vHigh = w.z; vDeep = aPuff.w; gl_Position = projectionMatrix * c;
}`,
      fragmentShader: /* glsl */`
uniform sampler2D tGrain; uniform vec3 uLight, uShade; varying vec2 vAt; varying vec4 vLook; varying float vHigh, vDeep;
void main() {
  float r = length(vAt); if (r > 1.0 || vHigh < 0.0) discard;
  float c = cos(vLook.y), s = sin(vLook.y); vec2 p = mat2(c, -s, s, c) * vAt;
  float n = texture2D(tGrain, p * 0.33 + vLook.y * 0.37).r, m = texture2D(tGrain, p * 0.9 + vLook.y).r;
  float body = 1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 0.85 + (m - 0.5) * 0.35), a = vLook.x * body * smoothstep(0.0, 0.25 * vDeep, vHigh);
  float lit = clamp(0.55 + 0.45 * vAt.y + (n - 0.5) * 0.9, 0.0, 1.0);
  vec3 tone = vLook.z > 0.5 ? vec3(0.95, 0.97, 1.0) : vec3(0.72, 0.69, 0.64);
  gl_FragColor = vec4(tone * mix(uShade, uLight, lit) * vLook.w, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    this.mesh = new Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.n = 0; this.list = [];
  }
  begin() { this.list.length = 0; }
  puff(p) { if (p.alpha > 0.004 && this.list.length < MOST) this.list.push(p); }
  end(camera) {
    const { list, a, b } = this, e = camera?.matrixWorldInverse.elements;
    if (e) { for (const p of list) p.far = -(e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]); list.sort((p, q) => q.far - p.far); }
    list.forEach((p, k) => { a[4 * k] = p.x; a[4 * k + 1] = p.y; a[4 * k + 2] = p.z; a[4 * k + 3] = p.r; b[4 * k] = p.alpha; b[4 * k + 1] = p.turn ?? 0; b[4 * k + 2] = p.tone ?? 0; b[4 * k + 3] = p.bright ?? 1; });
    const g = this.mesh.geometry; g.instanceCount = list.length; this.mesh.visible = list.length > 0; for (const n of ['aPuff', 'aLook']) { const at = g.attributes[n]; at.clearUpdateRanges(); at.addUpdateRange(0, 4 * list.length); at.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}
