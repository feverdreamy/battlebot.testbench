// The gloves as solid things in the light of a room. The hand is the one of port/ink.js (54 round nodes, already turned to the
// camera), but instead of a flat drawing its shape is felt out for every pixel: soft fingers that run into the palm, a rolled cuff
// one can look into, three stitches on the back. It gets the same light, shade and contact shadows as the bench, and a thin line
// round it, a little stronger than the one round the lamp and the mug: hands are what one looks for.
import { MeshPhysicalMaterial, ShaderMaterial } from 'three';
import { HAND_NODES } from './port/ink.js';

const SHAPE = /* glsl */`
uniform vec4 uN[${HAND_NODES}], uKit; uniform float uTips;                 // uKit: a mitten, seams across the fingers, pads, no cuff
float reach[6];                                                 // how far each finger, the palm and the cuff are from this pixel, seen flat
float rod(vec3 p, vec4 a, vec4 b, out float h) {
  vec3 e = b.xyz - a.xyz, q = p - a.xyz; h = clamp(dot(q, e) / (dot(e, e) + 1e-6), 0., 1.); return length(q - e * h) - mix(a.w, b.w, h);
}
float flatRod(vec2 p, vec4 a, vec4 b) { vec2 e = b.xy - a.xy, q = p - a.xy; float h = clamp(dot(q, e) / (dot(e, e) + 1e-6), 0., 1.); return length(q - e * h) - max(a.w, b.w); }
float join(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
// one finger, and how far along it the nearest place is
float finger(vec3 p, int a, out float t) {
  float d = 9., h; t = 0.;
  for (int i = 0; i < 5; i++) { float e = rod(p, uN[a + i], uN[a + i + 1], h); if (e < d) { d = e; t = (float(i) + h) * .2; } }
  if (uKit.y > .5) { float u = (t - .34) * 24., v = (t - .68) * 24.; d += .022 * (exp(-u * u) + exp(-v * v)); }
  return d;
}
// where the glove ends: how far outside its mouth, and how far from the middle of it
vec2 mouth(vec3 p) { vec3 q = p - uN[52].xyz, x = normalize(uN[53].xyz); float s = dot(q, x); return vec2(s, length(q - x * s)); }
float hollow(vec2 m) { return max(m.y - (uN[52].w - uN[32].w + .012), -.20 - m.x); }
float handAt(vec3 p) {
  float d = 9., h, t;
  if (reach[4] < .16) {
    for (int i = 0; i < 3; i++) d = join(d, rod(p, uN[24 + i * 2], uN[25 + i * 2], h), .13);
    d = join(d, rod(p, uN[30], uN[31], h), .10);
  }
  for (int i = 0; i < 4; i++) if (reach[i] < .16 && !(uKit.x > .5 && (i == 1 || i == 2))) { float e = finger(p, i * 6, t); d = join(d, e, mix(.13, .014, smoothstep(.02, i == 3 ? .5 : .36, t))); }
  if (uKit.w < .5) { vec2 m = mouth(p); d = max(d, max(m.x - .02, -hollow(m))); }
  return d;
}
float cuffAt(vec3 p) {
  if (uKit.w > .5 || reach[5] > .16) return 9.;
  vec2 m = mouth(p); vec3 mid = uN[52].xyz, a = uN[32].xyz - mid, b = uN[33].xyz - mid; float ra = length(a), rb = length(b), R = (ra + rb) * .5;
  if (abs(ra - rb) > .02) {                                      // a frill: six waves
    vec3 x = normalize(uN[53].xyz), q = p - mid; q -= x * m.x; vec3 u = normalize(a - x * dot(a, x)); R += (ra - rb) * .5 * cos(6. * atan(dot(q, cross(x, u)), dot(q, u)));
  }
  float d = length(vec2(m.y - R, m.x)) - uN[32].w, h;
  if (uN[50].w > 0.) d = min(d, max(max(rod(p, uN[50], uN[51], h), m.x), -hollow(m)));
  return d;
}
float gloveAt(vec3 p) { return min(handAt(p), cuffAt(p)); }
// false: the glove is nowhere near this pixel
bool glove(vec2 p, float wide) {
  float near = 9.;
  for (int k = 0; k < 4; k++) { reach[k] = 9.; for (int i = 0; i < 5; i++) reach[k] = min(reach[k], flatRod(p, uN[k * 6 + i], uN[k * 6 + i + 1])); near = min(near, reach[k]); }
  reach[4] = 9.; for (int i = 0; i < 4; i++) reach[4] = min(reach[4], flatRod(p, uN[24 + i * 2], uN[25 + i * 2]));
  reach[5] = length(p - uN[52].xy) - uN[52].w - uN[32].w - .05; if (uN[50].w > 0.) reach[5] = min(reach[5], flatRod(p, uN[50], uN[51]));
  if (uKit.w > .5) reach[5] = 9.;
  return min(near, min(reach[4], reach[5])) < wide;
}
vec3 gloveNormal(vec3 p, float h) {
  vec2 e = vec2(1., -1.) * h; return normalize(e.xyy * gloveAt(p + e.xyy) + e.yyx * gloveAt(p + e.yyx) + e.yxy * gloveAt(p + e.yxy) + e.xxx * gloveAt(p + e.xxx) + vec3(0., 0., 1e-6));
}
`;

const VERTEX = /* glsl */`
uniform vec3 uP, uSunDir; uniform vec4 uBox, uN[${HAND_NODES}]; uniform float uS;
varying vec2 vH; flat varying vec3 vMid, vDeep; flat varying vec2 vEnds;
void gloveEnds() {
  vec2 ends = vec2(-9., 9.);
  for (int i = 0; i < 44; i++) if (uN[i].w > -1.) { ends.x = max(ends.x, uN[i].z + uN[i].w); ends.y = min(ends.y, uN[i].z - uN[i].w); }
  vEnds = ends + vec2(.06, -.06); vDeep = vec3(projectionMatrix[2][2], projectionMatrix[3][2], 0.);
}
`;
const PLACE = /* glsl */`
vH = mix(uBox.xy, uBox.zw, position.xy + .5); vMid = (viewMatrix * vec4(uP, 1.)).xyz; gloveEnds();
`;
// true depth for every pixel, so fingers go round what they hold
const DEEP = 'float gloveDeep(float z) { return clamp((vDeep.x * z + vDeep.y) / -z * .5 + .5, 0., 1.); }\n';

const POSED = /* glsl */`${PLACE}
vec3 crewAt = transpose(mat3(viewMatrix)) * (vMid + vec3(vH * uS, 0.) - viewMatrix[3].xyz), objectNormal = transpose(mat3(viewMatrix)) * vec3(0., 0., 1.);
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
vToCamera = (directionalShadowMatrix[0] * vec4(objectNormal * uS, 0.)).xyz; vToSun = (directionalShadowMatrix[0] * vec4(uSunDir * uS, 0.)).xyz;
#endif
`;

const FEEL = /* glsl */`
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
flat varying vec3 vToCamera, vToSun; vec4 gloveSun[NUM_DIR_LIGHT_SHADOWS];
// the sun is asked for beyond this hand: what a hand throws on itself is felt out below, finer than the shadow map has it
void gloveShadow(float z) { gloveSun[0] = vDirectionalShadowCoord[0] + vec4(vToCamera * z + vToSun * .8, 0.); }
#define vDirectionalShadowCoord gloveSun
#else
void gloveShadow(float z) {}
#endif
varying vec2 vH; flat varying vec3 vMid, vDeep; flat varying vec2 vEnds; uniform float uS; uniform vec3 uTint, uPaper, uInk;
float crewRough, crewVelvet, crewOpen, gloveLit; vec3 crewNormal;
${DEEP}${SHAPE}
vec4 gloveSkin() {
  float px = max(1e-4, length(dFdx(vH))), line = max(.024, 2.1 * px), z = vEnds.x, last = 9., miss = 9., missZ = 0., rim = 9., rise = 0., d = 9.; bool hit = false; crewNormal = vec3(0., 0., 1.);
  if (!glove(vH, line + px)) discard;
  float eps = .0015 + .25 * px;
  for (int k = 0; k < 48; k++) {
    d = gloveAt(vec3(vH, z)); if (d < eps) { hit = true; break; }
    if (d < miss) { miss = d; missZ = z; }
    if (d > last && last < line && last < rim) { rim = last; rise = 0.; }                   // passed something closely
    rise = max(rise, d); last = d; z -= d * .95; if (z < vEnds.y) break;
  }
  crewRough = 1.; crewVelvet = 0.; crewOpen = 1.; gloveLit = 0.; crewNormal = vec3(0., 0., 1.);
  if (!hit) {
    float a = clamp(.5 - (miss - line) / px, 0., 1.); if (a < .04) discard;
    z = missZ - .02; crewView = -(vMid + vec3(vH, z) * uS); gl_FragDepth = gloveDeep(-crewView.z); gloveShadow(z); return vec4(uInk, a);
  }
  vec3 p = vec3(vH, z), n = gloveNormal(p, max(.004, px * .6)); float cuff = cuffAt(p), h;
  crewView = -(vMid + p * uS); gl_FragDepth = gloveDeep(-crewView.z); gloveShadow(z); crewNormal = n;
  bool isCuff = cuff < handAt(p); vec3 c = isCuff ? uTint : uPaper;
  // green walls and a green mat all round: the cloth is a little warmer than it has to look, the rolled cuff a little richer
  c = isCuff ? max(vec3(0.), mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.45)) : c * vec3(1.10, 1., .90);
  if (!isCuff) {
    for (int i = 0; i < 3; i++) {                                // pads, or stitches
      vec4 a = uN[44 + i * 2], b = uN[45 + i * 2]; vec3 e = b.xyz - a.xyz, q = p - a.xyz; q -= e * clamp(dot(q, e) / (dot(e, e) + 1e-6), 0., 1.);
      float off = dot(q, n), r = length(q - n * off);
      if (uKit.z > .5) c = mix(c, uTint, smoothstep(px, -px, length(q) - a.w));
      else if (a.w > 0.) c = mix(c, uInk * 2., smoothstep(px, -px, r - mix(a.w, b.w, .5) * .62) * step(abs(off), .12) * .92);
    }
    if (uKit.z > .5) c = mix(c, uTint, smoothstep(px, -px, rod(p, uN[50], uN[51], h) + uN[50].w - .15));
    if (uTips > .5) for (int i = 0; i < 4; i++) { float t; if (reach[i] < .1 && finger(p, i * 6, t) < .02) c = mix(c, uTint, smoothstep(.60, .64, t)); }
  }
  // the line where one part lies over another, and the last half pixel towards the edge
  float ink = clamp(.5 - (rim - line * .55) / px, 0., 1.) * smoothstep(.025, .07, rise); ink = max(ink, clamp(.6 - .085 * n.z * n.z / px, 0., 1.));
  // how open it is here, and whether the hand itself keeps the sun off
  float shut = 0., w = 1.; for (int k = 1; k < 4; k++) { float s = .055 * float(k * k); shut += w * max(0., s - gloveAt(p + n * s)) / s; w *= .7; }
  crewOpen = clamp(1. - shut * .62, .12, 1.); gloveLit = 1.;
#if NUM_DIR_LIGHTS > 0
  { vec3 sun = directionalLights[0].direction; float s = .05; for (int k = 0; k < 7; k++) { float e = gloveAt(p + n * .02 + sun * s); gloveLit = min(gloveLit, 9. * e / s + .15); s += clamp(e, .035, .16); } gloveLit = smoothstep(0., 1., gloveLit); }
#endif
  if (uKit.w < .5) { vec2 m = mouth(p); c *= mix(.22, 1., smoothstep(-.02, .05, hollow(m) + step(.03, abs(hollow(m))) * step(m.x, -.2))); }
  crewRough = isCuff ? .32 : .66; crewVelvet = isCuff ? 0. : (1. - ink) * .6; crewOpen *= 1. - ink * .5;
  return vec4(mix(c, uInk, ink), 1.);
}
`;

const VERTEX_STEPS = [
  ['#include <common>', `#include <common>\n${VERTEX}#if defined(USE_SHADOWMAP)\nflat varying vec3 vToCamera, vToSun;\n#endif\n`],
  ['#include <beginnormal_vertex>', POSED], ['#include <begin_vertex>', 'vec3 transformed = crewAt - modelMatrix[3].xyz;'],
];
const FRAGMENT_STEPS = [
  ['#include <common>', '#include <common>\nvec3 crewView;\n#define vViewPosition crewView\n'],        // the place that was felt out, not the one on the card
  ['#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${FEEL}`],
  ['#include <color_fragment>', 'diffuseColor = gloveSkin();'],
  ['#include <roughnessmap_fragment>', 'float roughnessFactor = crewRough;'],
  ['#include <normal_fragment_maps>', 'normal = crewNormal;'],
  ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor *= crewVelvet * (diffuseColor.rgb * .4 + .02);'],
  ['#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= gloveLit; reflectedLight.directSpecular *= gloveLit; sheenSpecularDirect *= gloveLit;'],
  // the felt throws its green up at everything: on the gloves less than half of it is left
  ['#include <aomap_fragment>', 'vec3 fall = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(.02)); reflectedLight.indirectDiffuse = diffuseColor.rgb * mix(fall, dot(fall, vec3(.2126, .7152, .0722)) * vec3(1.06, 1., .93), .6); reflectedLight.indirectDiffuse *= crewOpen; reflectedLight.indirectSpecular *= crewOpen;'],
  ['#include <opaque_fragment>', 'if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = diffuseColor.rgb * .3;\n#include <opaque_fragment>'],
];

const swap = (text, steps) => steps.reduce((all, [from, to]) => {
  if (!all.includes(from)) throw new Error(`three.js has changed: no ${from}`);
  return all.replace(from, to);
}, text);

// uniforms: the ones of a Hand (hands.js). Gives the glove for the picture and the one for the picture of depths
export function gloveFinish(room, uniforms) {
  const skin = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.7, sheen: 1, sheenRoughness: 0.45, sheenColor: '#ffffff', envMapIntensity: 0.8 });
  skin.alphaToCoverage = true;
  skin.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = swap(shader.vertexShader, VERTEX_STEPS);
    shader.fragmentShader = swap(shader.fragmentShader, FRAGMENT_STEPS);
  };
  skin.customProgramCacheKey = () => 'crew glove';
  const depth = new ShaderMaterial({
    uniforms, vertexShader: `${VERTEX}void main() { ${PLACE} gl_Position = projectionMatrix * vec4(vMid + vec3(vH * uS, 0.), 1.); }`,
    fragmentShader: /* glsl */`varying vec2 vH; flat varying vec3 vMid, vDeep; flat varying vec2 vEnds; uniform float uS;
${DEEP}${SHAPE}
void main() {
  if (!glove(vH, 0.)) discard;
  float z = vEnds.x, d = 9.; for (int k = 0; k < 26; k++) { d = gloveAt(vec3(vH, z)); if (d < .006 || z < vEnds.y) break; z -= d * .97; }
  if (d > .02) discard;
  vec3 p = vec3(vH, z); float at = vMid.z + z * uS; gl_FragDepth = gloveDeep(at); gl_FragColor = vec4(gloveNormal(p, .01), -at);
}`,
  });
  depth.allowOverride = false;
  room.install(skin); room.seen.add(skin);
  return { skin, depth };
}
