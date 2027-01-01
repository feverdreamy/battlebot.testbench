// The shade under and around whatever stands on a bench. The light map was made with an empty bench, so it knows nothing of the
// robot. Here the things on the bench are measured from below and from above, and for every spot of the bench top it is worked out
// how much of the room is still seen from there, and how much of the lamp, the light box and the window still arrives.
//   const shade = new Shade(renderer, { lamps, windows });  shade.make(group) → texture: light to add (rgb), what is left of the rest (a)
// Done once, and again when something was put down or taken away. Takes a few milliseconds on the card.
import {
  Color, DoubleSide, FloatType, GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry,
  RawShaderMaterial, RGBAFormat, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { BENCH } from './plan.js';

const W = BENCH.w, D = BENCH.d, TOP = BENCH.top, HIGH = 0.6, SIZE = [512, 288];
export const SHADE_BOX = new Vector4(-W / 2, -D / 2, 1 / W, 1 / D);

const HEIGHT = {                                             // height above the bench, in metres
  vertexShader: `varying float vH;
    void main() {
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      p = modelMatrix * p; vH = p.z; gl_Position = projectionMatrix * viewMatrix * p;
    }`,
  fragmentShader: `varying float vH; void main() { gl_FragColor = vec4(vH - ${TOP.toFixed(3)}, 0.0, 0.0, 1.0); }`,
};
const VERTEX = 'in vec3 position; out vec2 v; void main() { v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = `precision highp float; precision highp sampler2D; in vec2 v; out vec4 o;`;
const LIGHT = /* glsl */`${HEAD}
uniform sampler2D tLow, tHigh; uniform vec4 uLampAt[2]; uniform vec3 uLampColour[2], uWindow[8], uSkyLow, uSkyHigh; uniform float uWindowPower[2];
const vec2 SIZE = vec2(${W.toFixed(3)}, ${D.toFixed(3)});
bool stopped(vec2 from, vec3 way, float far) {              // does something on the bench stand in this ray?
  float flat_ = length(way.xy), most = min(far * flat_, ${HIGH.toFixed(2)} / max(way.z, 0.02) * flat_); most = min(most, 1.4);
  vec2 dir = way.xy / max(flat_, 1e-4); float rise = way.z / max(flat_, 1e-4); bool under = false;
  for (int k = 0; k < 26; k++) {
    float s = (float(k) + 0.6) / 26.0, r = 0.0015 + most * s * s; vec2 u = v + dir * r / SIZE;
    if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) return false;
    float low = textureLod(tLow, u, 0.0).r, high = textureLod(tHigh, u, 0.0).r, h = 0.0008 + r * rise;
    if (h > low - 0.0015 && (h < high || (under && low < 8.0))) return true;     // in it, or since the last step through it: a plate is thinner than a step
    under = h < low && low < 8.0;
  }
  return false;
}
vec3 sky(vec3 d) { return mix(uSkyLow, uSkyHigh, clamp(d.z * 1.3, 0.0, 1.0)); }
void main() {
  vec3 p = vec3((v - 0.5) * SIZE, ${TOP.toFixed(3)}), all = vec3(0.0), left = vec3(0.0);
  float open = 0.0; const int N = 96;
  for (int k = 0; k < N; k++) {
    float e = (float(k) + 0.5) / float(N), a = float(k) * 2.399963229728653, r = sqrt(e);
    open += stopped(v, vec3(cos(a) * r, sin(a) * r, sqrt(1.0 - e)), 9.0) ? 0.0 : 1.0;
  }
  // a thing that stands in the way throws some light back itself
  open = mix(0.10, 1.0, open / float(N));
  for (int l = 0; l < 2; l++) {
    if (uLampAt[l].w <= 0.0) continue; float seen = 0.0; vec3 to = uLampAt[l].xyz - p; float d = dot(to, to);
    for (int k = 0; k < 24; k++) {
      float z = 1.0 - (2.0 * float(k) + 1.0) / 24.0, a = float(k) * 2.4, q = sqrt(1.0 - z * z);
      vec3 w = to + vec3(cos(a) * q, sin(a) * q, z) * uLampAt[l].w;
      seen += stopped(v, normalize(w), length(w)) ? 0.0 : 1.0 / 24.0;
    }
    vec3 light = uLampColour[l] * max(to.z, 0.0) / (d * sqrt(d)); all += light; left += light * seen;
  }
  for (int q = 0; q < 2; q++) {
    vec3 a = uWindow[q * 4], x = uWindow[q * 4 + 1], y = uWindow[q * 4 + 2], n = uWindow[q * 4 + 3]; float size = length(x) * length(y);
    for (int j = 0; j < 6; j++) for (int i = 0; i < 6; i++) {
      vec3 w = a + x * (float(i) + 0.5) / 6.0 + y * (float(j) + 0.5) / 6.0 - p; float d = dot(w, w); vec3 dir = w / sqrt(d);
      vec3 light = uWindowPower[q] * sky(dir) * max(dir.z, 0.0) * max(-dot(dir, n), 0.0) * size / (d * 36.0);
      all += light; left += stopped(v, dir, 9.0) ? vec3(0.0) : light;
    }
  }
  o = vec4(left - all * open, open);
}`;
const SOFTEN = /* glsl */`${HEAD}
uniform sampler2D tFrom; uniform vec2 uStep;
void main() {
  vec4 s = vec4(0.0); float w = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    float k = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0); s += k * textureLod(tFrom, v + vec2(i, j) * uStep, 0.0); w += k;
  }
  o = s / w;
}`;

export class Shade {
  // lamps and windows: as they are in the file of the room. windows: { at, u, v, n, k }
  constructor(renderer, { lamps, portals, sky }) {
    Object.assign(this, { renderer, flat: new Scene(), eye: new OrthographicCamera(-1, 1, 1, -1, 0, 1), things: new Scene() });
    const near = lamps.filter((l) => Math.abs(l.at[0]) < W / 2 && Math.abs(l.at[1]) < D / 2 && l.at[2] > TOP).slice(0, 2);
    const vectors = (list) => new Vector3(...list), full = (list, n, empty) => Array.from({ length: n }, (_, k) => list[k] ?? empty());
    this.light = this.pass(LIGHT, {
      tLow: null, tHigh: null, uSkyLow: vectors(sky.low).multiplyScalar(sky.power), uSkyHigh: vectors(sky.high).multiplyScalar(sky.power),
      uLampAt: full(near.map((l) => new Vector4(...l.at, l.r)), 2, () => new Vector4()),
      uLampColour: full(near.map((l) => vectors(l.colour).multiplyScalar(l.power)), 2, () => new Vector3()),
      uWindow: full(portals.slice(0, 2).flatMap((w) => [w.at, w.u, w.v, w.n].map(vectors)), 8, () => new Vector3(0, 0, 1)),
      uWindowPower: full(portals.slice(0, 2).map((w) => w.k), 2, () => 0),
    });
    this.soften = this.pass(SOFTEN, { tFrom: null, uStep: { x: 1 / SIZE[0], y: 1 / SIZE[1] } });
    this.quad = new Mesh(new PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.flat.add(this.quad);
    const height = () => new WebGLRenderTarget(...SIZE, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter });
    this.low = height(); this.high = height(); this.raw = this.target();
    // one camera looks up through the bench, the other down from above
    this.up = new OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 0, HIGH + 0.02); this.down = this.up.clone();
    this.up.position.set(0, 0, TOP - 0.004); this.up.up.set(0, 1, 0); this.up.lookAt(0, 0, 9);
    this.down.position.set(0, 0, TOP + HIGH); this.down.up.set(0, 1, 0); this.down.lookAt(0, 0, 0);
    this.things.overrideMaterial = new ShaderMaterial({ ...HEIGHT, side: DoubleSide });
  }

  pass(fragmentShader, values) {
    return new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false,
      uniforms: Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value }])),
    });
  }

  target() {
    return new WebGLRenderTarget(...SIZE, {
      type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false,
    });
  }

  // group: everything that stands on the bench. into: the target of an earlier call, to be drawn again
  make(group, into = this.target()) {
    const { renderer, things } = this, home = group.parent, from = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
    const was = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(), clear = renderer.autoClear;
    things.add(group); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.autoClear = true;
    // seen from below left and right are the other way round; the shader wants both pictures the same way
    renderer.setClearColor(new Color(9, 9, 9), 1); renderer.setRenderTarget(this.low); this.mirrored(this.up, () => renderer.render(things, this.up));
    renderer.setClearColor(0, 1); renderer.setRenderTarget(this.high); renderer.render(things, this.down);
    home?.add(group);
    const draw = (material, target) => { this.quad.material = material; renderer.setRenderTarget(target); renderer.render(this.flat, this.eye); };
    this.light.uniforms.tLow.value = this.low.texture; this.light.uniforms.tHigh.value = this.high.texture; draw(this.light, this.raw);
    this.soften.uniforms.tFrom.value = this.raw.texture; draw(this.soften, into);
    renderer.setRenderTarget(from); renderer.setClearColor(was, alpha); renderer.shadowMap.autoUpdate = auto; renderer.autoClear = clear;
    return into;
  }

  mirrored(camera, work) {
    camera.updateProjectionMatrix(); camera.projectionMatrix.elements[0] *= -1; work(); camera.updateProjectionMatrix();
  }
}
