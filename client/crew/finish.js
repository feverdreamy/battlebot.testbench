// The finish of the shop for the bodies of the crew: enamel, resin, metal, velvet, and eyes of polished glass. The shapes, the
// joints and everything painted on a face come from port/body.js. Only what the stuff is made of is said here, and three.js lights
// it with the light of the room (look-lab/room-light.js), so somebody stands in the same sun, shade and reflections as the
// bench. Used when the crew is made with { room }; without it port/body.js lights itself as before.
import { DoubleSide, MeshDepthMaterial, MeshPhysicalMaterial, RGBADepthPacking, ShaderMaterial } from 'three';
import { FACE, POSE } from './port/body.js';
import { WORDS } from './port/shaderwords.js';

// ---- the skin and everything worn

const SKIN_VERTEX = /* glsl */`
attribute vec4 nor, col, fin, dat; uniform float uTime;
varying vec3 vQ, vNq; varying vec4 vC, vF; varying vec2 vD;
${POSE}`;
const SKIN_POSED = /* glsl */`
vec3 objectNormal = nor.xyz, crewAt = pose(position, objectNormal, dat); objectNormal = uRot * objectNormal;
vQ = position; vNq = nor.xyz; vC = col; vF = fin; vD = vec2(dat.x, nor.w);`;

// What each stuff is: how rough, how much metal, how much clear coat and how rough that is, how much velvet
const STUFFS = /* glsl */`
struct Finish { vec3 paint; float rough, metal, coat, coatRough, velvet; vec3 glow; };
Finish enamel(vec3 paint) { return Finish(paint, .42, 0., 1., .09, 0., vec3(0.)); }
Finish velvet(vec3 paint) { return Finish(paint, .92, 0., 0., .5, 1., vec3(0.)); }
float ripple(vec3 q) { return n3(q) * .6 + n3(q * 2.1 + 3.7) * .4; }
// small round stars, each one crisp
float stars(vec3 q, float px) {
  vec3 u = q * .9, b = floor(u), r = h3(ivec3(b)); float d = length(fract(u) - .3 - .4 * r) / .9;
  return smoothstep(px, -px, d - .05 - .11 * r.x * r.x) * step(.55, r.y);
}
Finish skinOf(vec3 paint, vec3 q, float px, float facing) {
  Finish f = enamel(paint);
#if uMat == 1
  f.rough = .52; f.coat = .55; f.coatRough = .26;                                             // satin
#elif uMat == 3 || uMat == 4
  f.rough = .22; f.coatRough = .04; f.paint = mix(paint * paint * 1.05, paint, .45); f.glow = paint * .10 * pow(1. - facing, 1.6);
#elif uMat == 5
  f = Finish(mix(vec3(.80, .82, .84), paint, .30), .17, 1., 0., .1, 0., vec3(0.));
#elif uMat == 6 || uMat == 7
  f = Finish(mix(uMat == 6 ? vec3(.60, .32, .07) : vec3(.55, .20, .09), paint, .15), .27, 1., .3, .08, 0., vec3(0.));
#elif uMat == 8 || uMat == 9 || uMat == 10
  f = velvet(paint);
#elif uMat == 11 || uMat == 12
  f.rough = .34; f.paint = mix(paint, vec3(.86, .80, .72), .35) * mix(vec3(1.), .72 + .42 * cos(6.283 * (facing * .8 + vec3(.02, .30, .56))), .34);
#elif uMat == 13
  f.paint = mix(paint * paint * .35 + vec3(.004, .005, .012), vec3(.86, .74, .50), stars(q, px));
#elif uMat == 14
  f.paint = mix(mix(uB, vec3(.82, .36, .06), .5), paint * paint, smoothstep(uBot + 1., uTop * .8, q.y));
#elif uMat == 15
  { float ring = fract(length(q.xz * vec2(1., .9) + vec2(2.6, -1.)) * .62 + ripple(q * vec3(.30, .08, .30)) * 1.7);
    f.paint = paint * mix(.62, 1.05, smoothstep(0., .7, ring) * smoothstep(1., .86, ring)); f.rough = .5; f.coat = .8; f.coatRough = .14; }
#elif uMat == 16
  { float vein = abs(sin((q.x + q.y * .7 + q.z * .4) * .34 + ripple(q * .26) * 6.5)); vein = smoothstep(.045 + px * .3, .0, vein);
    f.paint = mix(mix(paint, vec3(.80, .74, .64), .25), paint * paint * .35, vein * .75); }
#elif uMat == 17
  f = Finish(mix(vec3(.80, .82, .84), paint, .55), .30, 1., 0., .1, 0., vec3(0.));
#endif
  return f;
}
// Stocking stitch along a scarf that goes round the body: how high the wool stands here, 0..1
float knitted(vec3 q) {
  vec2 g = vec2(q.y / .78, atan(q.x, q.z) * 10.5);
  float s = abs(fract(g.x) - .5) * 2., leg = 1. - (2. * s - 1.) * (2. * s - 1.), t = fract(g.y + s * .62);
  return sqrt(max(0., leg)) * pow(max(0., sin(3.14159 * t)), .45);
}
// what is worn says itself what it is: metal, how glossy, glowing, glass. A little gloss is wool
Finish wornOf(vec3 paint, vec4 own, vec3 q, float px, inout float high) {
  if (own.w > .3) return Finish(paint * paint * .30 + vec3(.004, .009, .010), .06, 0., 1., .03, 0., vec3(0.));
  if (own.x > .5) return Finish(paint, .25, 1., 0., .1, 0., vec3(0.));
  Finish f = velvet(paint);
  if (own.y > .42) f = enamel(paint); else if (own.y > .2) f = Finish(paint, .62, 0., .25, .35, 0., vec3(0.));       // leather and rubber
  else if (own.y > .05) { float near = smoothstep(.34, .10, px), k = knitted(q); f.paint *= mix(.86, mix(.45, 1.08, k), near); high = k * near * .16; }
  f.glow = paint * own.z * 2.2; return f;
}`;

const SKIN_FRAGMENT = /* glsl */`
varying vec3 vQ, vNq; varying vec4 vC, vF; varying vec2 vD; uniform float uTime, uU; uniform mat3 uRot;
${WORDS}${FACE}${STUFFS}
Finish crewFinish; float crewOpen, crewHigh = 0.;
// a surface that is a little higher here than there, without any more triangles
vec3 crewRelief(vec3 n, vec3 p, float h) {
  vec3 x = dFdx(p), y = dFdy(p), a = cross(y, n), b = cross(n, x); float d = dot(x, a);
  return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b));
}`;
const SKIN_PAINT = /* glsl */`{
  vec3 q = vQ, up = normalize(vNq); float px = length(fwidth(vQ)) * .7, own = step(.5, vD.x), unused = 0., wet = 0.;
  if (uForm < .9999 && uForm * 1.3 - .15 < n3(q * .9) * .6 + n3(q * 2.7) * .4) discard;
  vec3 paint = pow(clamp(vC.rgb, 0., 1.), vec3(2.2)); if (vC.a > .5) paint = coat(q, up, px, 0., unused);
  vec4 mark = own > .5 ? stamp(q, up) : vec4(0.); paint = mix(paint, mark.rgb, mark.a);
  float facing = saturate(dot(normalize(vNormal), normalize(vViewPosition))); bool face = (own > .5 || uFlat == 1) && q.z > -2.;
  vec4 blush = face ? cheeks(q, up, px, paint) : vec4(0.), lips = face ? mouth(q, px, paint, wet) : vec4(0.), brow = face ? brows(q, px, paint) : vec4(0.);
  if (own > .5) crewFinish = skinOf(paint, q, px, facing); else crewFinish = wornOf(paint, vF, q, px, crewHigh);
  float drawn = max(lips.a, brow.a);
  crewFinish.paint = mix(mix(mix(crewFinish.paint, blush.rgb, blush.a * .8), lips.rgb, lips.a), brow.rgb, brow.a);
  crewFinish.metal *= 1. - max(drawn, blush.a); crewFinish.velvet *= 1. - drawn; crewFinish.glow *= 1. - drawn;
  crewOpen = mix(1., clamp(vD.y, .1, 1.), .85) * (own > .5 ? faceAO(q) : 1.);
  crewFinish.paint = clamp(crewFinish.paint, 0., 1.); diffuseColor.rgb = crewFinish.paint;
}`;

// ---- eyes. The ball is one sphere for each eye; lids, iris and the two lights in it are painted on

const EYE_VERTEX = /* glsl */`
attribute vec4 eP, eN, eD; uniform vec3 uShape; uniform float uShut, uTime; varying vec3 vBall, vSeen;
${POSE}`;
const EYE_POSED = /* glsl */`
vec3 ez = normalize(eN.xyz), ex = normalize(cross(vec3(0., 1., 0.), ez)); mat3 frame = mat3(ex, cross(ez, ex), ez);
vec3 size = uShape; if (uSty == 0 || uSty == 5 || uSty == 6 || uSty == 7 || uSty == 9 || uSty == 10 || uSty == 12 || uSty == 13) size.y *= mix(1., .10, uShut);
vec3 objectNormal = frame * normalize(position / size), crewAt = pose(eP.xyz + frame * (position * size * eP.w), objectNormal, eD);
objectNormal = uRot * objectNormal; vBall = position; vSeen = transpose(frame) * (transpose(uRot) * normalize(cameraPosition - crewAt));`;

const EYE_FRAGMENT = /* glsl */`
varying vec3 vBall, vSeen; uniform float uTime, uShut, uSquint, uWide; uniform vec3 uIris, uLid; uniform vec4 uGaze, uRoll;
${WORDS}${FACE}
float crewGloss, crewCoat, crewOpen; vec3 crewGlow;
const vec3 WHITE = vec3(.90, .875, .81), PUPIL = vec3(.006, .005, .007);
// a pupil in a ring of colour with a dark rim, like the eyes of a good doll
vec3 iris(vec2 p, float px, float wide, float hole, vec3 tone) {
  float r = length(p), turn = atan(p.x, p.y), streak = .05 * sin(turn * 23.) + .03 * sin(turn * 51.);
  vec3 c = mix(tone * vec3(.55, .42, .30), tone * 1.12 + .03, smoothstep(hole * .9, wide * .95, r + streak * wide));
  c = mix(c, tone * .10, smoothstep(wide * .10, wide * .03, abs(r - wide * .95)));
#if uSty == 3
  float slit = max(abs(p.x) * 2.7 * (1. - .4 * uWide) + abs(p.y) * .5 - .36, abs(p.y) - .60);
#else
  float slit = r - hole * (1. + .15 * uWide);
#endif
  return mix(mix(WHITE, c, smoothstep(px, -px, r - wide)), PUPIL, smoothstep(px, -px, slit));
}
vec3 crewEye() {
  if (uForm < .55) discard;
  vec3 b = normalize(vBall), seen = normalize(vSeen); float px = length(fwidth(b.xy)) * .75 + .004, lid = 0.;
  vec2 p = b.xy, gaze = uGaze.xy * .40, at = p - gaze - seen.xy / max(seen.z, .4) * .05;
  vec3 c = WHITE; crewGloss = .22; crewCoat = 1.; crewGlow = vec3(0.);
#if uSty == 1 || uSty == 4
  c = iris(at, px, .60, .34, uIris);
#elif uSty == 2
  c = iris(at, px, .68, .43, uIris);
#elif uSty == 3
  c = iris(at, px, .76, .30, uIris);
#elif uSty == 0
  c = mix(PUPIL, uIris * .25, .25);
#elif uSty == 6 || uSty == 7
  { vec2 u = p - gaze * .6; float d = uSty == 6 ? star5(u, .86) : heart2(u + vec2(0., .58), 1.05); c = mix(uIris * .06, uIris, smoothstep(px, -px, d)); }
#elif uSty == 8
  { float rr = length(p), hole = 9.; for (int i = 0; i < 4; i++) hole = min(hole, length(p - (vec2(i & 1, i >> 1) - .5) * .46) - .10);
    c = uIris * mix(1., .55, smoothstep(.05, .0, abs(rr - .76))); c = mix(c, vec3(.012), smoothstep(px, -px, hole)); }
#elif uSty == 9
  c = mix(WHITE, PUPIL, smoothstep(px, -px, length(p - uRoll.xy) - .50));
#elif uSty == 10
  c = uIris * .3; crewGlow = mix(uIris, vec3(1.), .35) * 1.5 * smoothstep(.95, .55, length(p)); crewCoat = .4;
#elif uSty == 11
  { vec2 u = p * vec2(5.5, 6.5) - gaze * vec2(3.2, 2.2), cell = floor(u) + .5, f = abs(fract(u) - .5), g = abs(cell) / vec2(3.3, mix(4.6, .9, uShut));
    float on = step(pow(g.x, 3.) + pow(g.y, 3.), 1.); if (uSquint > .5) on = step(abs(cell.y - 1.6 + abs(cell.x) * .8), 1.);
    on *= mix(smoothstep(.5, .36, max(f.x, f.y)), .78, smoothstep(.05, .13, px)); if (uFlat == 1 && on < .02) discard;
    c = vec3(.008, .010, .012); crewGlow = uIris * on * 1.5; if (uFlat == 1) crewCoat = 0.; }
#elif uSty == 12
  c = mix(WHITE, uIris, smoothstep(-px * 3., px * 3., abs(fract(atan(at.x, at.y) / 6.28318 + length(at) * 2.1 - uTime * .12) - .5) - .25));
#elif uSty == 13
  { float a = atan(p.x, p.y), t = length(p), side = floor(a / 6.28318 * 8. + .5); c = uIris * (t < .42 ? 1.1 : .55 + .45 * fract(side * .37 + .2)); }
#endif
  // two lights that stay where they are: they make an eye look alive
#if uSty != 10 && uSty != 11
  vec2 h = p - gaze * .55; c = mix(c, vec3(1.0, .97, .90), smoothstep(px, -px, length((h - vec2(-.23, .27)) * vec2(1., .85)) - .125));
  c = mix(c, vec3(.85, .80, .70), smoothstep(px, -px, length(h - vec2(.21, -.24)) - .055)); crewGlow += c * smoothstep(.9, 1., c.b) * .5;
#endif
#if uSty == 1 || uSty == 2 || uSty == 3 || uSty == 4
  float rest = uSty == 4 ? .26 : .60 + .30 * uWide, top = mix(rest, -.30, uShut) + .16 * (1. - p.x * p.x) - .10, low = mix(max(-1.3, mix(-1.02, -.42, uSquint)), -.32, uShut) - .14 * (1. - p.x * p.x) + .06;
  c *= mix(.42, 1., smoothstep(.0, .34, top - p.y));                                             // the lid shades what is under it
  lid = max(smoothstep(-px, px, p.y - top), smoothstep(px, -px, p.y - low)); c = mix(c, uLid * .96, lid);
  c = mix(c, uLid * .10, smoothstep(.034 + px, .014, abs(p.y - top + .012)) * .9);
  crewGloss = mix(crewGloss, .42, lid); crewGlow *= 1. - lid;
#endif
  crewOpen = mix(.55, 1., smoothstep(.0, .5, b.z)); return c;
}`;

// ---- putting it into the materials of three.js

const VERTEX_ALIKE = [
  ['#include <begin_vertex>', 'vec3 transformed = crewAt;'],
];
const LIGHT = [
  ['#include <roughnessmap_fragment>', 'float roughnessFactor = CREW_ROUGH;'],
  ['#include <metalnessmap_fragment>', 'float metalnessFactor = CREW_METAL;'],
  ['#include <emissivemap_fragment>', 'totalEmissiveRadiance += CREW_GLOW;'],
  ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = CREW_COAT; material.clearcoatRoughness = max(CREW_COAT_ROUGH, .03);\n#ifdef USE_SHEEN\nmaterial.sheenColor *= CREW_VELVET;\n#endif'],
  // as on the gloves: most of the green that the felt throws up is taken out again
  ['#include <aomap_fragment>', 'vec3 fall = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(.02)); reflectedLight.indirectDiffuse = diffuseColor.rgb * mix(fall, dot(fall, vec3(.2126, .7152, .0722)) * vec3(1.06, 1., .93), .6); reflectedLight.indirectDiffuse *= crewOpen; reflectedLight.indirectSpecular *= crewOpen;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= crewOpen;\n#endif'],
  ['#include <normal_fragment_maps>', 'normal = CREW_NORMAL;'],
  // one bad number would grow into a black square in the glow
  ['#include <opaque_fragment>', 'if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = diffuseColor.rgb * .3;\n#include <opaque_fragment>'],
];
const SKIN_WORDS = '#define CREW_NORMAL crewRelief(normal, -vViewPosition, crewHigh * uU)\n#define CREW_ROUGH crewFinish.rough\n#define CREW_METAL crewFinish.metal\n#define CREW_GLOW crewFinish.glow\n#define CREW_COAT crewFinish.coat\n#define CREW_COAT_ROUGH crewFinish.coatRough\n#define CREW_VELVET (crewFinish.velvet * (crewFinish.paint * .42 + .02))\n';
const EYE_WORDS = '#define CREW_NORMAL normal\n#define CREW_ROUGH crewGloss\n#define CREW_METAL 0.\n#define CREW_GLOW crewGlow\n#define CREW_COAT crewCoat\n#define CREW_COAT_ROUGH .06\n#define CREW_VELVET 0.\n';

function swap(text, pairs) {
  for (const [from, to] of pairs) {
    if (!text.includes(from)) throw new Error(`three.js has changed: no ${from}`);
    text = text.replace(from, to);
  }
  return text;
}

// options: of the material. head, posed: vertex code before main() and in it. body, paint: the same for the fragments
function crewMaterial(name, words, uniforms, { head, posed, body, paint, options }) {
  const material = new MeshPhysicalMaterial({ color: '#ffffff', clearcoat: 1, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = swap(words + shader.vertexShader, [['#include <common>', `#include <common>\n${head}`], ['#include <beginnormal_vertex>', posed], ...VERTEX_ALIKE]);
    shader.fragmentShader = swap(words + shader.fragmentShader, [['#include <common>', `#include <common>\n${body}`], ['#include <color_fragment>', paint], ...LIGHT]);
  };
  material.customProgramCacheKey = () => `crew ${name} ${words}`;
  return material;
}

// The places of the skin and nothing else: for the shadow maps, and for the picture of depths that shade in corners is made from
function posedDepth(uniforms) {
  const cast = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  cast.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = swap(shader.vertexShader, [
      ['#include <common>', `#include <common>\n${SKIN_VERTEX}`], ['#include <begin_vertex>', `${SKIN_POSED}\nvec3 transformed = crewAt;`]
    ]);
  };
  cast.customProgramCacheKey = () => 'crew shadow';
  const depth = new ShaderMaterial({
    side: DoubleSide, uniforms, vertexShader: `varying vec3 vN, vP;\n${SKIN_VERTEX}\nvoid main() { ${SKIN_POSED}
      vec4 at = viewMatrix * vec4(crewAt, 1.); vN = mat3(viewMatrix) * objectNormal; vP = at.xyz; gl_Position = projectionMatrix * at; }`,
    fragmentShader: 'varying vec3 vN, vP; void main() { vec3 n = normalize(vN); gl_FragColor = vec4(dot(n, vP) < 0.0 ? n : -n, -vP.z); }',
  });
  depth.allowOverride = false;
  return { cast, depth };
}

// uniforms: the ones of port/body.js. words: its choices as #defines, one set of shaders for each look
export function finishFor(stage, uniforms, words, look) {
  const all = { ...uniforms, uTime: stage.u.uTime }, soft = /^(fur|fluff|felt)$/.test(look.material);
  const body = crewMaterial('skin', SKIN_WORDS + words, all, {
    head: SKIN_VERTEX, posed: SKIN_POSED, body: SKIN_FRAGMENT, paint: SKIN_PAINT, options: { side: DoubleSide, sheen: 1, sheenRoughness: 0.42, sheenColor: '#ffffff' }
  });
  const eye = crewMaterial('eye', EYE_WORDS + words, all, {
    head: EYE_VERTEX, posed: EYE_POSED, body: EYE_FRAGMENT, paint: 'diffuseColor.rgb = crewEye();', options: { envMapIntensity: 0.55 }
  });
  void soft;
  for (const material of [body, eye]) stage.room.install(material);
  return { body, eye, fur: null, ...posedDepth(all) };
}
