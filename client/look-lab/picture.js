// From scene to picture. In order: depth and normals at half size, shade in corners (AO), the scene itself in high range,
// light in the air, shallow focus the way a real lens has it, glow of bright things, film tone and grain.
// Every step can be timed on the card: picture.measure() → milliseconds by step.
import {
  DepthTexture, DoubleSide, FloatType, GLSL3, Group, HalfFloatType, InstancedMesh, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera,
  PlaneGeometry, RawShaderMaterial, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4,
  WebGLRenderTarget, DataUtils
} from 'three';
import { FADE_FRAGMENT, FADE_VERTEX, fades } from '../house/fade.js';

const FULL = 'in vec3 position; out vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = /* glsl */`precision highp float; precision highp sampler2D; in vec2 v; out vec4 o;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 disk(int k, int n, float turn) {
  float r = sqrt((float(k) + 0.5) / float(n)), a = float(k) * 2.399963229728653 + turn; return vec2(cos(a), sin(a)) * r;
}
`;

// normal of the surface in view space and its distance, for the shade in corners. Things that are not part of the set have no
// aLocalNormal; WebGL then hands out (0, 0, 0, 1), which is no tag
const DEPTH = () => new ShaderMaterial({
  side: DoubleSide, uniforms: { ...fades },
  vertexShader: `varying vec3 vN, vP; attribute vec4 aLocalNormal;${FADE_VERTEX}
    #include <common>
    void main() {
      #include <beginnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <project_vertex>
      vN = transformedNormal; vP = mvPosition.xyz; vFade = fadeOf(floor(aLocalNormal.w * 127.0 + 0.5));
    }`,
  fragmentShader: `varying vec3 vN, vP;${FADE_FRAGMENT}
    void main() { dissolve(); vec3 n = normalize(vN); gl_FragColor = vec4(dot(n, vP) < 0.0 ? n : -n, -vP.z); }`,
});

const AO = HEAD + /* glsl */`uniform sampler2D tD; uniform vec2 uSize, uTan; uniform float uReach;
vec3 at(vec2 u) { float z = textureLod(tD, u, 0.0).w; return vec3((u * 2.0 - 1.0) * uTan * z, -z); }
void main() {
  vec4 d = textureLod(tD, v, 0.0); if (d.w <= 0.0) { o = vec4(1.0, 0.0, 0.0, 1.0); return; }
  vec3 p = vec3((v * 2.0 - 1.0) * uTan * d.w, -d.w), n = normalize(d.xyz), eye = normalize(-p);
  float turn = ign(gl_FragCoord.xy), push = ign(gl_FragCoord.yx + 17.0), open = 0.0;
  float reach = min(uReach, d.w * 0.22), px = min(reach / d.w / uTan.y * 0.5, 0.20); const int SLICES = 3, STEPS = 6;
  for (int s = 0; s < SLICES; s++) {
    float a = (float(s) + turn) * 3.14159265 / float(SLICES); vec2 way = vec2(cos(a), sin(a));
    vec3 along = vec3(way, 0.0), side = normalize(cross(along, eye)), flat_ = n - side * dot(n, side);
    float l = length(flat_); vec3 t = cross(eye, side);
    float g = clamp(dot(flat_ / max(l, 1e-4), eye), -1.0, 1.0), bent = sign(dot(flat_, t)) * acos(g); vec2 h = vec2(-1.0);
    for (int e = 0; e < 2; e++) for (int k = 0; k < STEPS; k++) {
      float r = (float(k) + push) / float(STEPS); r = r * r * px + 1.3 / uSize.y;
      vec2 u = v + (e == 0 ? 1.0 : -1.0) * way * vec2(uSize.y / uSize.x, 1.0) * r;
      if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) continue;
      vec3 w = at(u) - p;
      float q = length(w), c = dot(w, eye) / q, fade = clamp(1.0 - (q * q) / (reach * reach), 0.0, 1.0);
      c = mix(-1.0, c, fade); if (e == 0) h.x = max(h.x, c); else h.y = max(h.y, c);
    }
    float x = -acos(clamp(h.y, -1.0, 1.0)), y = acos(clamp(h.x, -1.0, 1.0)); if (dot(t, along) < 0.0) { float z = -x; x = -y; y = z; }
    x = bent + max(x - bent, -1.5708); y = bent + min(y - bent, 1.5708);
    open += l * 0.25 * ((-cos(2.0 * x - bent) + cos(bent) + 2.0 * x * sin(bent)) + (-cos(2.0 * y - bent) + cos(bent) + 2.0 * y * sin(bent)));
  }
  o = vec4(clamp(open / float(SLICES), 0.0, 1.0), d.w, 0.0, 1.0);
}`;

const AO_SMOOTH = HEAD + /* glsl */`uniform sampler2D tA; uniform vec2 uStep;
void main() { vec2 c = textureLod(tA, v, 0.0).rg; float s = c.r, w = 1.0; for (int k = -3; k <= 3; k++) { if (k == 0) continue; vec2 q = textureLod(tA, v + uStep * float(k), 0.0).rg; float g = exp(-abs(q.g - c.g) / (0.008 * c.g + 0.002)) * (1.0 - abs(float(k)) * 0.18); s += q.r * g; w += g; } o = vec4(s / w, c.g, 0.0, 1.0); }`;

// Sunbeams: walks along the view ray and asks the shadow map whether the sun gets there
const AIR = HEAD + /* glsl */`uniform sampler2D tDepth, tSun; uniform mat4 uSunMap, uInverse, uView; uniform vec3 uEye, uSunLight, uSunWay, uLo, uHi; uniform vec2 uTan, uRange;
void main() {
  float z = textureLod(tDepth, v, 0.0).r * 2.0 - 1.0;
  z = 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x));
  vec3 ray = vec3((v * 2.0 - 1.0) * uTan, -1.0), way = mat3(uInverse) * ray;
  vec3 a = (uLo - uEye) / way, b = (uHi - uEye) / way, lo = min(a, b), hi = max(a, b);
  float from = max(max(lo.x, lo.y), max(lo.z, 0.05)), to = min(min(hi.x, hi.y), min(hi.z, z));
  if (to <= from) { o = vec4(0.0); return; }
  const int N = 36; float step_ = (to - from) / float(N), t = from + step_ * ign(gl_FragCoord.xy), lit = 0.0, size = length(way);
  for (int k = 0; k < N; k++) {
    vec3 p = uEye + way * t; vec4 c = uSunMap * vec4(p, 1.0);
    if (all(greaterThan(c.xy, vec2(0.0))) && all(lessThan(c.xy, vec2(1.0)))) lit += step(c.z, textureLod(tSun, c.xy, 0.0).r) * (0.75 + 0.5 * sin(p.x * 5.0 + p.z * 3.0 + sin(p.y * 7.0)));
    t += step_;
  }
  float toward = dot(normalize(way), uSunWay), g = 0.55, phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * -toward, 1.5) * 0.5 + 0.5;
  o = vec4(uSunLight * lit * step_ * size * phase, 1.0);
}`;

// Mixes each picture with the ones before it, looked up where the camera saw the same place. Takes out the grain of soft
// shadows and the crawl of thin lines. What does not fit its surroundings any more is pulled back to them, so nothing trails.
const STEADY = HEAD + /* glsl */`uniform sampler2D tC, tOld, tDepth; uniform mat4 uBack; uniform vec2 uSize, uShift, uRange; uniform float uKeep;
// Between 0 and 1. The clamp also turns a pixel that is no number into black: one of them would eat up the whole picture, because every
// picture is made out of the one before
vec3 soft(vec3 c) { return clamp(c / (1.0 + max(c.r, max(c.g, c.b))), 0.0, 1.0); } vec3 hard(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }
vec3 old(vec2 u) {                                          // sharper than a plain lookup, so that the picture does not go soft
  vec2 p = u * uSize, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w = w1 + w2, a = (c - 1.0) / uSize, b = (c + w2 / w) / uSize, d = (c + 2.0) / uSize;
  vec4 s = vec4(textureLod(tOld, vec2(b.x, a.y), 0.0).rgb, 1.0) * w.x * w0.y + vec4(textureLod(tOld, vec2(a.x, b.y), 0.0).rgb, 1.0) * w0.x * w.y + vec4(textureLod(tOld, b, 0.0).rgb, 1.0) * w.x * w.y + vec4(textureLod(tOld, vec2(d.x, b.y), 0.0).rgb, 1.0) * w3.x * w.y + vec4(textureLod(tOld, vec2(b.x, d.y), 0.0).rgb, 1.0) * w.x * w3.y;
  return max(s.rgb / s.a, 0.0);
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), end = ivec2(uSize) - 1;
  vec3 c = soft(texelFetch(tC, at, 0).rgb), m = vec3(0.0), q = vec3(0.0); float near = 1.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    ivec2 k = clamp(at + ivec2(i, j), ivec2(0), end); vec3 n = soft(texelFetch(tC, k, 0).rgb); m += n;
    q += n * n; near = min(near, texelFetch(tDepth, k, 0).r);
  }
  m /= 9.0; vec3 dev = sqrt(max(q / 9.0 - m * m, 0.0)) * 1.35 + 0.004;
  vec4 was = uBack * vec4((v - uShift) * 2.0 - 1.0, near * 2.0 - 1.0, 1.0);
  vec2 u = was.xy / was.w * 0.5 + 0.5;
  // the faster the picture goes past, the less is kept of the one before: nobody sees the grain of it then, but everybody sees a trail
  float fast = smoothstep(3.0, 45.0, length((u - v) * uSize)); dev *= 1.0 - 0.55 * fast;
  float keep = u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0 ? 0.0 : uKeep * (1.0 - 0.45 * fast);
  // Only the camera is followed, not somebody who walks. Where the old picture is far from anything that is here now, something has
  // moved away, and little of it is kept: otherwise they pull a coloured smear behind them
  vec3 before = soft(old(u)), held = clamp(before, m - dev, m + dev); keep *= 1.0 - 0.6 * smoothstep(0.03, 0.18, length(before - held));
  // How far away what one sees is, is kept as well. Something else was there a picture ago: then nothing is kept, or a moving hand has two edges
  float far = 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - (near * 2.0 - 1.0) * (uRange.y - uRange.x)), there = was.w * far, off = 1e6;
  for (int k = 0; k < 5; k++) off = min(off, abs(textureLod(tOld, u + vec2(k == 1 ? 1.0 : k == 2 ? -1.0 : 0.0, k == 3 ? 1.0 : k == 4 ? -1.0 : 0.0) / uSize, 0.0).a - there));
  keep *= 1.0 - 0.9 * smoothstep(0.012, 0.04, off / there);
  o = vec4(hard(mix(c, held, keep)), far);
}`;

const FOCUS = HEAD + /* glsl */`uniform sampler2D tC, tDepth, tAir; uniform vec2 uRange; uniform vec4 uLens; uniform float uAir;   // uLens: distance in focus, strength in pixels, most
void main() { vec3 c = min(textureLod(tC, v, 0.0).rgb, vec3(24.0)) + textureLod(tAir, v, 0.0).rgb * uAir; float z = textureLod(tDepth, v, 0.0).r * 2.0 - 1.0; z = 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x)); o = vec4(c, clamp((z - uLens.x) / z * uLens.y, -uLens.z, uLens.z)); }`;

const BLUR = HEAD + /* glsl */`uniform sampler2D tC; uniform vec2 uSize; uniform vec4 uLens;
void main() {
  vec4 c = textureLod(tC, v, 0.0); float most = uLens.z * 0.5, mine = max(abs(c.a) * 0.5, 0.0);
  vec3 back = c.rgb, front = vec3(0.0); float wb = 1.0, wf = 0.0; const int N = 72;
  for (int k = 0; k < N; k++) {
    vec2 d = disk(k, N, 0.0); float r = length(d) * most; vec4 q = textureLod(tC, v + d * most / uSize, 0.0); float s = abs(q.a) * 0.5;
    // what lies behind only spreads as far as this place is out of focus itself
    float wide = q.a > c.a ? min(s, mine) : s, k1 = smoothstep(r - 1.0, r + 1.0, wide); back += q.rgb * k1; wb += k1;
    if (q.a < -1.0) { float k2 = smoothstep(r - 1.0, r + 1.0, s) / max(s * s, 1.0); front += q.rgb * k2; wf += k2; }
  }
  float cover = clamp(wf / float(N) * most * most * 1.2, 0.0, 1.0);
  o = vec4(mix(back / wb, front / max(wf, 1e-5), cover), max(cover, smoothstep(0.7, 2.4, abs(c.a))));
}`;
// fills the holes between the samples
const FILL = HEAD + /* glsl */`uniform sampler2D tC, tF; uniform vec2 uSize; void main() { vec4 c = textureLod(tC, v, 0.0), s = c; float r = 0.4 + abs(textureLod(tF, v, 0.0).a) * 0.5 * 0.13 + c.a * 0.4; for (int k = 0; k < 12; k++) s += textureLod(tC, v + disk(k, 12, 0.4) * r * 1.4 / uSize, 0.0); o = s / 13.0; }`;

const DOWN = HEAD + /* glsl */`uniform sampler2D tC; uniform vec2 uStep; uniform float uFirst;
void main() { vec3 s = vec3(0.0); float w = 0.0; for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { vec3 c = textureLod(tC, v + (vec2(i, j) - 1.5) * uStep, 0.0).rgb; float k = (i == 1 || i == 2 ? 3.0 : 1.0) * (j == 1 || j == 2 ? 3.0 : 1.0); if (uFirst > 0.5) { k /= 1.0 + dot(c, vec3(0.3)); c = max(c - 0.9, 0.0); } s += c * k; w += k; } o = vec4(s / w, 1.0); }`;
const UP = HEAD + /* glsl */`uniform sampler2D tC, tB; uniform vec2 uStep; uniform float uMix;
void main() { vec3 s = vec3(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) s += textureLod(tB, v + vec2(i, j) * uStep, 0.0).rgb * (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); o = vec4(textureLod(tC, v, 0.0).rgb + s / 16.0 * uMix, 1.0); }`;

const SHOW = HEAD + 'uniform sampler2D tC; void main() { o = vec4(textureLod(tC, v, 0.0).rrr, 1.0); }';
const FILM = HEAD + /* glsl */`uniform sampler2D tC, tAir, tBlur, tGlow; uniform vec2 uSize; uniform float uExposure, uAir, uGlow, uFocus, uTime, uGrain;
vec3 curve(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 film(vec3 c) {                                          // bright colours lose some of their colour, as on film, but keep their hue
  float l = max(c.r, max(c.g, c.b)); vec3 own = curve(c), kept = c / max(l, 1e-4) * curve(vec3(l)).x;
  float white = smoothstep(1.2, 7.0, l); kept = mix(kept, vec3(curve(vec3(l)).x), white * 0.65);
  return mix(own, kept, 0.42);
}
void main() {
  vec3 c = textureLod(tC, v, 0.0).rgb + textureLod(tAir, v, 0.0).rgb * uAir;
  if (uFocus > 0.5) { vec4 b = textureLod(tBlur, v, 0.0); c = mix(c, b.rgb, b.a); }
  c = c + textureLod(tGlow, v, 0.0).rgb * uGlow; vec2 q = (v - 0.5) * vec2(uSize.x / uSize.y, 1.0);
  c *= mix(1.0, 0.62, smoothstep(0.35, 1.15, length(q)));
  c = film(c * uExposure); float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(c, c * vec3(0.93, 1.0, 1.06) + vec3(0.004, 0.006, 0.014), (1.0 - smoothstep(0.0, 0.35, l)) * 0.8);
  c = mix(vec3(l), c, 1.07); c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) + fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 37.0, vec2(39.3468, 11.135))) * 24634.6345) - 1.0;
  o = vec4(c + n * uGrain * (1.0 - 0.6 * l), 1.0);
}`;

// the layer of what is drawn as a card or as light and has no place in the picture of depths (the crew's eyes and sparks)
const DRAWN = 6;
const halton = (k, b) => { let f = 1, r = 0; for (; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; };

export class Picture {
  constructor(renderer, scene, camera, room) {
    Object.assign(this, {
      renderer, scene, camera, room, exposure: 0.63, air: 0.0024, glow: 0.055, aperture: 2.8, focus: 3, grain: 0.022,
      hidden: [], quad: new Mesh(new PlaneGeometry(2, 2)), flat: new Scene(),
      eye: new OrthographicCamera(-1, 1, 1, -1, 0, 1), size: new Vector2(), frame: 0, was: new Matrix4(),
      spot: new Vector2(0.5, 0.5), goal: null, fresh: true, airAt: [0, 0], corners: 0.9,
      posed: () => [],                                       // meshes that move in their shaders: userData.depth draws their depth
      rooms: [{ shift: [0, 0] }]
    });
    camera.layers.enable(DRAWN);
    this.quad.frustumCulled = false; this.flat.add(this.quad); this.flat.matrixWorldAutoUpdate = false;
    this.depth = DEPTH(); renderer.autoClear = true; renderer.info.autoReset = false;
    const pass = (fragmentShader, uniforms) => new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: FULL, fragmentShader,
      uniforms: Object.fromEntries(uniforms.split(' ').map((k) => [k, { value: null }])), depthTest: false, depthWrite: false
    });
    this.passes = {
      ao: pass(AO, 'tD uSize uTan uReach'), smooth: pass(AO_SMOOTH, 'tA uStep'), air: pass(AIR, 'tDepth tSun uSunMap uInverse uView uEye uSunLight uSunWay uLo uHi uTan uRange'), airSmooth: pass(DOWN, 'tC uStep uFirst'),
      steady: pass(STEADY, 'tC tOld tDepth uBack uSize uShift uRange uKeep'), fill: pass(FILL, 'tC tF uSize'), focus: pass(FOCUS, 'tC tDepth tAir uRange uLens uAir'), blur: pass(BLUR, 'tC uSize uLens'), down: pass(DOWN, 'tC uStep uFirst'), up: pass(UP, 'tC tB uStep uMix'), show: pass(SHOW, 'tC'), film: pass(FILM, 'tC tAir tBlur tGlow uSize uExposure uAir uGlow uFocus uTime uGrain'),
    };
    this.timer = renderer.getContext().getExtension('EXT_disjoint_timer_query_webgl2'); this.times = {}; this.queries = [];
  }

  // All shaders of the picture at once, beside the page, instead of one after the other in the first picture
  prepare() {
    const passes = new Group(), solid = new Group(), box = this.quad.geometry;
    for (const material of Object.values(this.passes)) passes.add(new Mesh(box, material));
    solid.add(new Mesh(box, this.depth), new InstancedMesh(box, this.depth, 1));
    return Promise.all([this.renderer.compileAsync(passes, this.eye), this.renderer.compileAsync(solid, this.camera, this.scene)]);
  }

  resize(width, height, ratio = 1) {
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(width, height, false);
    this.renderer.getDrawingBufferSize(this.size); this.makeTargets();
  }

  // A picture that does not go to the screen (booth.js) has a size of its own, and `out`, the target it is drawn into
  resizeOwn(width, height) {
    this.size.set(width, height); this.makeTargets();
    this.out?.dispose(); this.out = new WebGLRenderTarget(width, height, { depthBuffer: false });
  }

  makeTargets() {
    const { x: w, y: h } = this.size;
    for (const t of Object.values(this.targets ?? {})) [t].flat().forEach((r) => r.dispose());
    const make = (k, opt = {}) => new WebGLRenderTarget(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)), {
      type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...opt
    });
    const main = make(1, { depthBuffer: true, samples: 4 });
    main.depthTexture = new DepthTexture(w, h, FloatType);
    main.depthTexture.minFilter = main.depthTexture.magFilter = NearestFilter;
    this.targets = {
      main,
      depth: make(2, { depthBuffer: true, type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter }),
      ao: make(2), ao2: make(2), air: make(4), air2: make(4), steady: [make(1), make(1)], focus: make(2), blur: make(2),
      fill: make(2), down: [2, 4, 8, 16, 32, 64].map((k) => make(k)), up: [2, 4, 8, 16, 32].map((k) => make(k))
    };
  }

  run(name, target, values) {
    const m = this.passes[name]; for (const [k, x] of Object.entries(values)) m.uniforms[k].value = x;
    this.quad.material = m; this.renderer.setRenderTarget(target); this.renderer.render(this.flat, this.eye);
  }

  step(name, work) {                                         // times a step on the card when asked to
    if (!this.measuring || !this.timer) return work();
    const gl = this.renderer.getContext(), q = gl.createQuery();
    gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); work(); gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    this.queries.push([name, q]);
  }

  render(time = 0) {
    const { renderer, scene, camera, targets: t, size, room } = this, px = (r) => new Vector2(1 / r.width, 1 / r.height), tan = new Vector2(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect, Math.tan((camera.fov * Math.PI) / 360)), range = new Vector2(camera.near, camera.far);
    renderer.info.reset(); camera.updateMatrixWorld(); scene.updateMatrixWorld(); this.sharpen(time);
    // every picture is taken a fraction of a pixel to the side
    const shift = new Vector2(halton(this.frame % 8 + 1, 2) - 0.5, halton(this.frame % 8 + 1, 3) - 0.5).divide(size);
    camera.updateProjectionMatrix();
    const clean = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    camera.projectionMatrix.elements[8] -= shift.x * 2; camera.projectionMatrix.elements[9] -= shift.y * 2;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    room.uniforms.uJitter.value = fades.uTurn.value = this.frame % 64;
    // corners: how dark gaps and corners get. From across the street nobody sees it, and it costs a whole extra drawing
    if (this.corners > 0) this.step('depth', () => {
      const was = this.hidden.map((o) => o.visible); this.hidden.forEach((o) => { o.visible = false; });
      const posed = this.posed(), skins = posed.map((o) => o.material);
      posed.forEach((o) => { o.material = o.userData.depth; }); camera.layers.disable(DRAWN);
      const sky = scene.background, env = scene.environment; scene.environment = null;
      scene.background = null; scene.overrideMaterial = this.depth; renderer.setClearColor(0, 0);
      this.each(t.depth); scene.overrideMaterial = null;
      scene.background = sky; scene.environment = env;
      this.hidden.forEach((o, k) => { o.visible = was[k]; });
      posed.forEach((o, k) => { o.material = skins[k]; }); camera.layers.enable(DRAWN);
    });
    if (this.corners > 0) this.step('corners', () => {
      this.run('ao', t.ao, { tD: t.depth.texture, uSize: new Vector2(t.ao.width, t.ao.height), uTan: tan, uReach: 0.30 });
      this.run('smooth', t.ao2, { tA: t.ao.texture, uStep: new Vector2(1 / t.ao.width, 0) });
      this.run('smooth', t.ao, { tA: t.ao2.texture, uStep: new Vector2(0, 1 / t.ao.height) });
    });
    room.uniforms.tAO.value = t.ao.texture; room.uniforms.uAO.value.set(this.corners > 0 ? 1 : 0, 1 / size.x, 1 / size.y, this.corners);
    this.step('scene', () => { renderer.setClearColor(0, 1); this.each(t.main, true); });
    const now = t.steady[this.frame % 2], old = t.steady[(this.frame + 1) % 2];
    this.step('steady', () => this.run('steady', now, {
      tC: t.main.texture, tOld: old.texture, tDepth: t.main.depthTexture,
      uBack: this.was.clone().multiply(clean.clone().invert()), uSize: size, uShift: shift, uRange: range, uKeep: this.fresh ? 0 : 0.92
    }));
    this.was.copy(clean); this.frame++; this.fresh = false; camera.updateProjectionMatrix();
    const depth = t.main.depthTexture, sun = room.sun, bounds = room.set.room;
    // light in the air of the room one is in; from outside there is none
    if (this.air > 1e-5) this.step('air', () => {
      const eye = camera.getWorldPosition(new Vector3()); eye.x -= this.airAt[0]; eye.z -= this.airAt[1];
      this.run('air', t.air, {
        tDepth: depth, tSun: this.airSun ?? sun.shadow.map.depthTexture, uSunMap: sun.shadow.matrix, uInverse: camera.matrixWorld, uEye: eye,
        uSunLight: new Vector3().setFromColor(sun.color).multiplyScalar(room.power.sun),
        uSunWay: new Vector3(...room.set.sun.d).normalize(), uLo: new Vector3(bounds.x0, bounds.y0, 0),
        uHi: new Vector3(bounds.x1, bounds.y1, bounds.eaves), uTan: tan, uRange: range
      });
      this.run('airSmooth', t.air2, { tC: t.air.texture, uStep: px(t.air).multiplyScalar(1.3), uFirst: 0 });
      this.run('airSmooth', t.air, { tC: t.air2.texture, uStep: px(t.air).multiplyScalar(1.3), uFirst: 0 });
    });
    const f = 0.012 / tan.y, k = (f * f) / (this.aperture * Math.max(this.focus - f, 0.02)) / 0.024 * size.y, lens = new Vector4(this.focus, k, size.y * 0.022, 0), soft = this.aperture > 0 && this.aperture < 40;
    if (soft) this.step('focus', () => {
      this.run('focus', t.focus, { tC: now.texture, tDepth: depth, tAir: t.air.texture, uRange: range, uLens: lens, uAir: this.air });
      this.run('blur', t.blur, { tC: t.focus.texture, uSize: new Vector2(t.blur.width, t.blur.height), uLens: lens });
      this.run('fill', t.fill, { tC: t.blur.texture, tF: t.focus.texture, uSize: new Vector2(t.fill.width, t.fill.height) });
    });
    this.step('glow', () => {
      let from = now.texture;
      t.down.forEach((r, i) => {
        this.run('down', r, { tC: from, uStep: i ? px(t.down[i - 1]) : new Vector2(1 / size.x, 1 / size.y), uFirst: i ? 0 : 1 }); from = r.texture;
      });
      for (let i = t.up.length - 1; i >= 0; i--) {
        this.run('up', t.up[i], { tC: t.down[i].texture, tB: from, uStep: px(i + 1 < t.up.length ? t.up[i + 1] : t.down[i + 1]), uMix: 0.92 });
        from = t.up[i].texture;
      }
    });
    this.meter(time);
    this.step('film', () => this.run('film', this.out ?? null, {
      tC: now.texture, tAir: t.air.texture, tBlur: t.fill.texture, tGlow: t.up[0].texture, uSize: size,
      uExposure: this.exposure, uAir: this.air, uGlow: this.glow, uFocus: soft ? 1 : 0, uTime: time, uGrain: this.grain
    }));
    if (this.showCorners) this.run('show', null, { tC: t.ao.texture });
    this.collect();
  }

  // How much too bright the picture is: the mean of everything above 0.9, which the glow has gathered in its smallest picture anyway.
  // glare: 0 as a rule, 0.1 when a white board fills a tenth of the picture. Whoever sets the lens closes it a little then
  meter(time) {
    const { down } = this.targets, small = down.at(-1), n = small.width * small.height;
    if (!this.metering || this.asking || time - (this.metered ?? -9) < 0.2) return;
    this.asking = true; this.metered = time;
    const raw = new Uint16Array(n * 4);
    this.renderer.readRenderTargetPixelsAsync(small, 0, 0, small.width, small.height, raw).then(() => {
      let sum = 0; for (let k = 0; k < raw.length; k += 4) sum += DataUtils.fromHalfFloat(raw[k]) * 0.3 + DataUtils.fromHalfFloat(raw[k + 1]) * 0.6 + DataUtils.fromHalfFloat(raw[k + 2]) * 0.1;
      if (Number.isFinite(sum)) this.glare = (this.glare ?? sum / n) * 0.7 + (sum / n) * 0.3;
    }).catch(() => 0).finally(() => { this.asking = false; });
  }

  // The house is one room drawn several times: the camera steps aside by one room each time, so every room stands in its own light.
  // rooms: [{ shift: [x, z], apply() makes it the turn of this room, prepare() draws its shadows if need be }]
  each(target, lit = false) {
    const { renderer, scene, camera } = this, at = camera.position.clone(), auto = renderer.autoClear;
    const { samples } = target; let first = true;
    for (const r of this.rooms) {
      r.apply?.(); if (lit) r.prepare?.();
      camera.position.set(at.x - r.shift[0], at.y, at.z - r.shift[1]); camera.updateMatrixWorld();
      renderer.setRenderTarget(target); renderer.autoClear = first;
      // three.js would blend the samples of the whole picture together after every room. Told that there are none, it waits for the last
      // While it believes that, it must not draw shadows: it would come back to the wrong buffer, the first room would be lost and the
      // old picture stay. prepare() has drawn them
      renderer.shadowMap.needsUpdate = false;
      if (r !== this.rooms.at(-1)) target.samples = 0;
      renderer.render(r.scene ?? scene, r.camera ?? camera); target.samples = samples; first = false;          // the hall is a scene of its own (yard)
    }
    renderer.autoClear = auto; camera.position.copy(at); camera.updateMatrixWorld();
  }

  // Sets the focus on whatever is at this place of the picture (0 to 1), and moves there like a hand on the lens
  sharpen(time) {
    const { depth } = this.targets, x = Math.round(this.spot.x * depth.width) - 4, y = Math.round(this.spot.y * depth.height) - 4;
    if (!this.on && this.frame > 1 && !this.reading && x >= 0 && y >= 0 && x + 9 < depth.width && y + 9 < depth.height) {
      this.reading = true; const seen = this.seen ??= new Float32Array(9 * 9 * 4);
      this.renderer.readRenderTargetPixelsAsync(depth, x, y, 9, 9, seen).then(() => {
        const list = []; for (let k = 3; k < seen.length; k += 4) if (seen[k] > 0) list.push(seen[k]);
        list.sort((a, b) => a - b); if (list.length) this.goal = list[Math.floor(list.length * 0.3)];
      }).catch(() => 0).finally(() => { this.reading = false; });
    }
    const step = Math.min(0.1, Math.max(0, time - (this.last ?? time))); this.last = time;
    // the page may say what is to be sharp (a point); then nothing has to be read back from the card
    if (this.on) this.goal = Math.max(0.02, this.on.clone().applyMatrix4(this.camera.matrixWorldInverse).z * -1);
    const { goal } = this;
    if (goal) this.focus = 1 / (1 / this.focus + (1 / goal - 1 / this.focus) * (1 - Math.exp(-step * 7)));
  }

  collect() {
    const gl = this.renderer.getContext();
    this.queries = this.queries.filter(([name, q]) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      (this.times[name] ??= []).push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
      return false;
    });
  }

  // Milliseconds by step: the middle of what was measured, and in `least` the lowest tenth, which is what the card needs when no
  // other program is using it
  report() {
    const at = (list, share) => +[...list].sort((x, y) => x - y)[Math.floor(list.length * share)].toFixed(2), sum = (o) => +Object.values(o).reduce((a, b) => a + b, 0).toFixed(2), by = (share) => Object.fromEntries(Object.entries(this.times).map(([k, list]) => [k, at(list, share)]));
    const middle = by(0.5), least = by(0.1), { calls, triangles } = this.renderer.info.render;
    return { ...middle, sum: sum(middle), least: sum(least), scene_least: least.scene, calls, triangles };
  }
}
