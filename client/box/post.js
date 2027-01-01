// The camera's half of the picture: light that settles in corners, glow round what is brighter than white, a lens that lets the hall
// behind the box go soft, and the grade. Everything runs on one 16-bit picture with four samples per pixel.
import { DepthTexture, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, UnsignedIntType, Vector2, Vector4, WebGLRenderTarget } from 'three';

const QUAD = new PlaneGeometry(2, 2), FLAT = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fragmentShader, more = {}) => new ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, ...more });

const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec4 uLens;                 // near, far, tan(half height), aspect
float away(vec2 uv) { float z = textureLod(tDepth, uv, 0.0).r; return uLens.x * uLens.y / (uLens.y - z * (uLens.y - uLens.x)); }
vec3 place(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uLens.z * vec2(uLens.w, 1.0) * d, -d); }
`;

const CORNERS = DEPTH + /* glsl */`
varying vec2 vUv; uniform vec2 uSize; uniform float uReach, uFrame;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float d = away(vUv);
  if (d > 14.0) { gl_FragColor = vec4(1.0); return; }
  vec2 px = 1.0 / uSize; vec3 p = place(vUv, d);
  float l = away(vUv - vec2(px.x, 0.0)), r = away(vUv + vec2(px.x, 0.0)), b = away(vUv - vec2(0.0, px.y)), t = away(vUv + vec2(0.0, px.y));
  vec3 dx = abs(l - d) < abs(r - d) ? p - place(vUv - vec2(px.x, 0.0), l) : place(vUv + vec2(px.x, 0.0), r) - p;
  vec3 dy = abs(b - d) < abs(t - d) ? p - place(vUv - vec2(0.0, px.y), b) : place(vUv + vec2(0.0, px.y), t) - p;
  vec3 n = normalize(cross(dx, dy)), v = normalize(-p);
  float turn = grain(gl_FragCoord.xy), walk = grain(gl_FragCoord.yx + 17.0), size = clamp(uReach / (d * uLens.z * 2.0), 0.004, 0.22), open = 0.0;
  for (int k = 0; k < 3; k++) {
    float a = (float(k) + turn) * 1.0472; vec2 way = vec2(cos(a) / uLens.w, sin(a));
    vec3 along = normalize(vec3(cos(a), sin(a), 0.0)), side = normalize(cross(along, v)), inPlane = n - side * dot(n, side);
    float len = length(inPlane), g = sign(dot(along - v * dot(along, v), inPlane)) * acos(clamp(dot(inPlane, v) / max(len, 1e-4), -1.0, 1.0));
    vec2 high = vec2(-1.0);
    for (int s = 0; s < 4; s++) {
      float q = (float(s) + 0.35 + walk * 0.8) / 4.2; q *= q;
      for (int e = 0; e < 2; e++) {
        vec2 uv = vUv + way * size * q * (e == 0 ? 1.0 : -1.0);
        vec3 h = place(uv, away(uv)) - p; float far = length(h), c = dot(h / max(far, 1e-5), v), keep = 1.0 - smoothstep(uReach * 0.55, uReach, far);
        if (e == 0) high.x = max(high.x, mix(-1.0, c, keep)); else high.y = max(high.y, mix(-1.0, c, keep));
      }
    }
    float h1 = g + min(acos(high.x) - g, 1.5708), h2 = g + max(-acos(high.y) - g, -1.5708);
    open += len * 0.25 * (-cos(2.0 * h1 - g) + cos(g) + 2.0 * h1 * sin(g) - cos(2.0 * h2 - g) + cos(g) + 2.0 * h2 * sin(g));
  }
  gl_FragColor = vec4(clamp(open / 3.0, 0.0, 1.0), d / 50.0, 0.0, 1.0);
}`;

const SOFTEN = /* glsl */`
varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uStep;
void main() {
  vec4 c = texture2D(tInput, vUv); float sum = c.r, w = 1.0;
  for (int k = 1; k <= 3; k++) for (int s = -1; s <= 1; s += 2) {
    vec4 q = texture2D(tInput, vUv + uStep * float(k * s)); float a = exp(-abs(q.g - c.g) * 50.0 / (0.012 + c.g * 0.4)) * (1.0 - float(k) * 0.2);
    sum += q.r * a; w += a;
  }
  gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
}`;

const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uTexel; uniform float uFirst;
vec3 at(vec2 o) { vec3 c = texture2D(tInput, vUv + o * uTexel).rgb; return uFirst > 0.5 ? min(c, vec3(40.0)) : c; }
void main() {
  vec3 a = at(vec2(-1.0)) + at(vec2(1.0, -1.0)) + at(vec2(-1.0, 1.0)) + at(vec2(1.0));
  vec3 b = at(vec2(-2.0)) + at(vec2(2.0, -2.0)) + at(vec2(-2.0, 2.0)) + at(vec2(2.0));
  vec3 c = at(vec2(0.0, -2.0)) + at(vec2(-2.0, 0.0)) + at(vec2(2.0, 0.0)) + at(vec2(0.0, 2.0));
  gl_FragColor = vec4(a * 0.125 + b * 0.03125 + c * 0.0625 + at(vec2(0.0)) * 0.125, 1.0);
}`;
// What is outside the walls (alpha 0), gathered by itself so that nothing bright in the box bleeds into it.
const HALL = /* glsl */`
varying vec2 vUv; uniform sampler2D tInput; uniform vec2 uStep; uniform float uFirst;
void main() {
  vec4 sum = vec4(0.0); float all = 0.0;
  for (int k = -5; k <= 5; k++) { float w = exp(-float(k * k) / 12.0); vec4 c = texture2D(tInput, vUv + uStep * float(k)); if (uFirst > 0.5) { float o = 1.0 - clamp(c.a, 0.0, 1.0); o *= o; c = vec4(min(c.rgb, vec3(30.0)) * o, o); } sum += c * w; all += w; }
  gl_FragColor = sum / all;
}`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D tInput, tFine; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec3 c = texture2D(tInput, vUv).rgb * 4.0;
  for (int x = -1; x <= 1; x += 2) { c += 2.0 * texture2D(tInput, vUv + vec2(float(x), 0.0) * uTexel).rgb + 2.0 * texture2D(tInput, vUv + vec2(0.0, float(x)) * uTexel).rgb; for (int y = -1; y <= 1; y += 2) c += texture2D(tInput, vUv + vec2(float(x), float(y)) * uTexel).rgb; }
  gl_FragColor = vec4(mix(texture2D(tFine, vUv).rgb, c / 16.0, uMix), 1.0);
}`;

const GRADE = DEPTH + /* glsl */`
varying vec2 vUv; uniform sampler2D tScene, tCorners, tGlow, tHall; uniform float uExposure, uTime, uCorners, uGlow, uFocus, uSoft, uFlash; uniform vec2 uSize;
uniform mat4 uEye; uniform vec4 uBox, uAir;                  // where the lens is; half the box, its lid, how much less light there is at the walls, 0; colour of the air, how much of it
// a filmic curve with a long shoulder (Hable's, normalised), applied half per channel and half by brightness, so that sparks go white-hot but paint keeps its colour
vec3 curve(vec3 x) { return ((x * (0.22 * x + 0.03) + 0.002) / (x * (0.22 * x + 0.3) + 0.06)) - 0.0333; }
void main() {
  vec4 whole = texture2D(tScene, vUv), far = texture2D(tHall, vUv); vec3 c = whole.rgb; float d = away(vUv), soft = 1.0 - clamp(whole.a, 0.0, 1.0);
  c = mix(c, far.rgb / max(far.a, 0.02) * 0.92 + c * 0.08, soft * uSoft * step(0.02, far.a));
  float ao = mix(1.0, texture2D(tCorners, vUv).r, uCorners * (1.0 - soft)); float bright = dot(c, vec3(0.3, 0.6, 0.1));
  // the lamps hang over the middle: at the walls there is less of their light. What glows by itself does not care
  vec3 eye = uEye[3].xyz, ray = mat3(uEye) * place(vUv, 1.0); float unit = length(ray); ray /= unit; float reach = d * unit; vec3 at = eye + ray * reach;
  if (uBox.x > 0.0) c *= mix(1.0 - uBox.z * smoothstep(0.34, 1.16, length(at.xy) / uBox.x) * (1.0 - soft), 1.0, smoothstep(1.6, 5.0, bright));
  c *= mix(mix(vec3(ao * ao * 0.92 + 0.02, ao * ao * 0.94 + 0.02, ao * ao + 0.02), vec3(1.0), ao), vec3(1.0), smoothstep(1.6, 5.0, bright));
  c = mix(c, texture2D(tGlow, vUv).rgb, uGlow);
  // the air in the box is never quite clear: the longer one looks through it, the more light of the lamps comes back from it, most of it from high up
  if (uAir.a > 0.0) {
    vec3 a0 = (vec3(-uBox.x, -uBox.x, 0.0) - eye) / ray, a1 = (vec3(uBox.x, uBox.x, uBox.y) - eye) / ray, lo = min(a0, a1), hi = max(a0, a1);
    float in_ = max(max(lo.x, lo.y), max(lo.z, 0.0)), out_ = min(min(hi.x, hi.y), min(hi.z, reach)), through = max(0.0, out_ - in_), high = clamp((eye.z + ray.z * (in_ + out_) * 0.5) / uBox.y, 0.0, 1.0);
    c += uAir.rgb * (1.0 - exp(-through * uAir.a)) * (0.22 + 0.78 * high * high);
  }
  vec2 q = vUv - 0.5; c *= 1.0 - 0.42 * smoothstep(0.18, 0.62, dot(q, q) * 1.25);
  c *= uExposure * (1.0 + uFlash);
  float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-5), white = curve(vec3(9.0)).x;
  vec3 a = curve(c) / white, b = c / l * (curve(vec3(l)) / white).x;
  c = mix(b, a, 0.62);
  c = pow(clamp(c, 0.0, 1.0), vec3(0.4545));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
  float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  gl_FragColor = vec4(c + n * 0.016, 1.0);
}`;

export class Lens {
  constructor(renderer, { quality = 'high' } = {}) {
    this.renderer = renderer; this.time = 0; this.focus = 3; this.soft = 1; this.exposure = 1.7; this.flash = 0; this.place = null;       // what box/rig.js says about the air in the box
    const t = () => ({ value: null }), v = () => ({ value: new Vector2() });
    this.lens = { value: null };
    this.mesh = new Mesh(QUAD); this.mesh.frustumCulled = false;
    this.corners = pass({ tDepth: t(), uLens: this.lens, uSize: v(), uReach: { value: 0.16 }, uFrame: { value: 0 } }, CORNERS);
    this.soften = pass({ tInput: t(), uStep: v() }, SOFTEN);
    this.down = pass({ tInput: t(), uTexel: v(), uFirst: { value: 0 } }, DOWN);
    this.outside = pass({ tInput: t(), uStep: v(), uFirst: { value: 0 } }, HALL);
    this.up = pass({ tInput: t(), tFine: t(), uTexel: v(), uMix: { value: 0.6 } }, UP);
    this.grade = pass({ tScene: t(), tCorners: t(), tGlow: t(), tHall: t(), tDepth: t(), uLens: this.lens, uExposure: { value: 1 }, uTime: { value: 0 }, uCorners: { value: 1 }, uGlow: { value: 0.055 }, uFocus: { value: 3 }, uSoft: { value: 1 }, uFlash: { value: 0 }, uSize: v(), uEye: { value: null }, uBox: { value: new Vector4() }, uAir: { value: new Vector4() } }, GRADE);
    this.setQuality(quality);
  }

  setQuality(quality) { this.quality = quality; this.size(this.w ?? 16, this.h ?? 9, true); }

  size(w, h, again = false) {
    if (!again && w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.free();
    const target = (x, y, type = HalfFloatType, more = {}) => new WebGLRenderTarget(Math.max(2, Math.round(x)), Math.max(2, Math.round(y)), { type, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...more });
    this.scene = target(w, h, HalfFloatType, { depthBuffer: true, samples: this.quality === 'low' ? 0 : 4 });
    this.scene.depthTexture = new DepthTexture(Math.round(w), Math.round(h), UnsignedIntType);
    this.scene.depthTexture.minFilter = this.scene.depthTexture.magFilter = NearestFilter;
    const k = this.quality === 'low' ? 3 : 2;
    this.ao = [target(w / k, h / k, UnsignedByteType), target(w / k, h / k, UnsignedByteType)];
    this.hall = [target(w / 4, h / 4), target(w / 4, h / 4)]; this.chain = [1, 2, 3, 4, 5, 6].map((n) => target(w / 2 ** n, h / 2 ** n)); this.rise = this.chain.map((c) => target(c.width, c.height));
  }

  free() { for (const t of [this.scene, ...(this.ao ?? []), ...(this.hall ?? []), ...(this.chain ?? []), ...(this.rise ?? [])]) { t?.depthTexture?.dispose(); t?.dispose(); } }

  // has the passes compiled ahead of time. The last one draws to the screen, the others into pictures of their own
  ready() {
    const { renderer } = this, scene = new Scene(), last = new Scene(); for (const m of [this.corners, this.soften, this.down, this.outside, this.up]) scene.add(new Mesh(QUAD, m)); last.add(new Mesh(QUAD, this.grade));
    renderer.setRenderTarget(this.ao[0]); const some = renderer.compileAsync(scene, FLAT); renderer.setRenderTarget(null); return Promise.all([some, renderer.compileAsync(last, FLAT)]);
  }

  draw(material, target) { this.mesh.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.mesh, FLAT); }

  render(scene, camera, dt) {
    const { renderer } = this, tall = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    this.time += dt; this.lens.value = [camera.near, camera.far, tall, camera.aspect];
    renderer.setRenderTarget(this.scene); renderer.clear(); renderer.render(scene, camera);
    const depth = this.scene.depthTexture, u = this.corners.uniforms, [a, b] = this.ao;
    u.tDepth.value = depth; u.uSize.value.set(a.width, a.height); u.uFrame.value++;
    this.draw(this.corners, a);
    this.soften.uniforms.tInput.value = a.texture; this.soften.uniforms.uStep.value.set(1 / a.width, 0); this.draw(this.soften, b);
    this.soften.uniforms.tInput.value = b.texture; this.soften.uniforms.uStep.value.set(0, 1 / a.height); this.draw(this.soften, a);
    const o = this.outside.uniforms, [p, q] = this.hall;
    o.tInput.value = this.scene.texture; o.uFirst.value = 1; o.uStep.value.set(1.3 / p.width, 0); this.draw(this.outside, p);
    o.uFirst.value = 0; o.tInput.value = p.texture; o.uStep.value.set(0, 1.3 / p.height); this.draw(this.outside, q);
    const long = Math.min(2.6, 0.30 / tall); if (long > 1.25) { o.tInput.value = q.texture; o.uStep.value.set((1.3 * long) / p.width, 0); this.draw(this.outside, p); o.tInput.value = p.texture; o.uStep.value.set(0, (1.3 * long) / p.height); this.draw(this.outside, q); }       // the longer the lens, the softer the hall
    let from = this.scene;
    this.chain.forEach((to, k) => { const d = this.down.uniforms; d.tInput.value = from.texture; d.uTexel.value.set(1 / from.width, 1 / from.height); d.uFirst.value = k === 0 ? 1 : 0; this.draw(this.down, to); from = to; });
    for (let k = this.chain.length - 2; k >= 0; k--) { const d = this.up.uniforms; d.tInput.value = from.texture; d.tFine.value = this.chain[k].texture; d.uTexel.value.set(1 / from.width, 1 / from.height); this.draw(this.up, this.rise[k]); from = this.rise[k]; }
    const g = this.grade.uniforms;
    g.tScene.value = this.scene.texture; g.tCorners.value = a.texture; g.tGlow.value = this.rise[0].texture; g.tHall.value = q.texture; g.tDepth.value = depth;
    g.uExposure.value = this.exposure; g.uTime.value = this.time; g.uFocus.value = this.focus; g.uSoft.value = this.soft; g.uFlash.value = this.flash; g.uSize.value.set(this.w, this.h);
    const here = this.place; g.uEye.value = camera.matrixWorld; if (here) { g.uBox.value.set(here.half, here.lid, here.fall, 0); g.uAir.value.set(here.colour.r, here.colour.g, here.colour.b, here.thick); }
    this.draw(this.grade, null);
  }

  dispose() { this.free(); for (const m of [this.corners, this.soften, this.down, this.up, this.grade, this.outside]) m.dispose(); }
}
