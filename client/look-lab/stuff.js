// What the set is made of. One material for the whole set: every corner says which stuff it is, how sharply the surface bends
// there (that is where paint wears off) and where it lies in its own board, so that grain and brush strokes run with the piece.
import { Color, FrontSide, MeshBasicMaterial, MeshPhysicalMaterial, ShaderMaterial, Vector3, Vector4 } from 'three';
import { surfaceTextures } from '../look/textures.js';
import { brushTexture } from './brush.js';
import { FADE_FRAGMENT, FADE_VERTEX, fades } from '../house/fade.js';
import { TAGS } from '../house/plan.js';
import { INK, STUFFS } from './palette.js';

const is = (...names) => names.map((n) => `kind == ${STUFFS.indexOf(n)}`).join(' || ');

const VERTEX_HEAD = /* glsl */`
attribute vec4 aColour, aKind, aLocalNormal; attribute vec3 aLocal;     // aLocalNormal.w: which piece of the set (TAGS)
uniform vec3 uOwn, uWall, uFelt;                                         // uFelt.r < 0: felt has the colour it was made in
varying vec3 vL, vLn, vTint, vWorld; varying float vBend; flat varying vec4 vKind;${FADE_VERTEX}`;
const VERTEX_BODY = /* glsl */`
float tag = floor(aLocalNormal.w * 127.0 + 0.5); vFade = fadeOf(tag);
vL = aLocal; vLn = aLocalNormal.xyz; vTint = aColour.rgb * aColour.rgb; vBend = aKind.y; vKind = vec4(aKind.x * 255.0, aColour.a, aKind.z, tag);
vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
if (aKind.w > 0.5) vTint = uOwn; else if (int(aKind.x * 255.0 + 0.5) == ${STUFFS.indexOf('plaster')} && vTint.b < 0.38) vTint = uWall;
else if (int(aKind.x * 255.0 + 0.5) == ${STUFFS.indexOf('felt')} && uFelt.r >= 0.0) vTint = uFelt;`;

const tagged = (...names) => names.map((name) => `tag == ${TAGS.indexOf(name)}`).join(' || ');
const LIFTED = tagged('lift', 'shaft', 'gate', 'end'), DARK = tagged('shaft', 'end');
const HEAD = /* glsl */`
uniform sampler2D tNoise, tScratch, tSlope, tBrush, tShade; uniform vec3 uSunWay; uniform vec4 uTraffic[4];
uniform vec4 uLift, uShadeBox; uniform float uLit, uShaftLight, uStreet; // lamp on the lift: where and how strong. The bench top: corner, 1 / size
varying vec3 vL, vLn, vTint, vWorld; varying float vBend; flat varying vec4 vKind;
struct Stuff { vec3 albedo; float rough, metal, coat, coatRough, fuzz; vec3 slope; };
vec3 sW, sX, sY; float sMm;                                  // weights of the three planes, change per pixel (m), size of a pixel (mm)
float gRelief = 1.0, sUp = 0.0;                               // how the bent surface faces the light, how much it looks up

vec4 flat3(sampler2D t, vec2 k, vec2 o) {                    // k: repeats per metre along and across the grain
  vec4 r = vec4(0.0);
  if (sW.x > 0.02) r += sW.x * textureGrad(t, vL.yz * k + o, sX.yz * k, sY.yz * k);
  if (sW.y > 0.02) r += sW.y * textureGrad(t, vL.xz * k + o, sX.xz * k, sY.xz * k);
  if (sW.z > 0.02) r += sW.z * textureGrad(t, vL.xy * k + o, sX.xy * k, sY.xy * k);
  return r;
}
vec4 brush(vec2 k, vec2 o, out vec3 slope) {                 // strokes and the way they stand up
  vec4 r = vec4(0.0), d; slope = vec3(0.0);
  if (sW.x > 0.02) { d = textureGrad(tBrush, vL.yz * k + o, sX.yz * k, sY.yz * k); r += sW.x * d; slope.yz += sW.x * (d.ba - 0.5); }
  if (sW.y > 0.02) { d = textureGrad(tBrush, vL.xz * k + o, sX.xz * k, sY.xz * k); r += sW.y * d; slope.xz += sW.y * (d.ba - 0.5); }
  if (sW.z > 0.02) { d = textureGrad(tBrush, vL.xy * k + o, sX.xy * k, sY.xy * k); r += sW.z * d; slope.xy += sW.z * (d.ba - 0.5); }
  return r;
}
vec3 grit(float k, vec2 o) {                                 // slopes of fine noise
  vec3 s = vec3(0.0); vec2 d;
  if (sW.x > 0.02) { d = textureGrad(tSlope, vL.yz * k + o, sX.yz * k, sY.yz * k).rg - 0.5; s.yz += sW.x * d; }
  if (sW.y > 0.02) { d = textureGrad(tSlope, vL.xz * k + o, sX.xz * k, sY.xz * k).rg - 0.5; s.xz += sW.y * d; }
  if (sW.z > 0.02) { d = textureGrad(tSlope, vL.xy * k + o, sX.xy * k, sY.xy * k).rg - 0.5; s.xy += sW.z * d; }
  return s * 2.0;
}
float visible(float mm) { return 1.0 - smoothstep(0.25, 0.8, sMm / mm); }

const vec3 BIRCH = vec3(0.70, 0.46, 0.235);
vec3 veneer(vec3 base, vec2 o, out float fibre) {             // long quiet figure and fine dark pores
  float wave = flat3(tNoise, vec2(0.55, 2.3), o).r, fine = flat3(tScratch, vec2(0.9, 5.5), o).r, pore = flat3(tScratch, vec2(2.6, 15.0), o + 0.37).r;
  float ring = 0.5 + 0.5 * sin(wave * 40.0 + fine * 3.0); fibre = fine;
  return base * (0.86 + 0.16 * ring + 0.26 * (fine - 0.5)) * mix(1.0, 0.80 + 0.36 * pore, visible(1.4)) * mix(vec3(1.0), vec3(1.05, 0.98, 0.90), ring);
}

void layers(inout Stuff s, float o) {                         // the edge of plywood: veneers glued crosswise
  float side = 1.0 - smoothstep(0.45, 0.75, abs(normalize(vLn).z)), h = vL.z / 0.0032 + (flat3(tNoise, vec2(1.2, 9.0), vec2(o)).g - 0.5) * 0.5, k = fract(h), dark = step(0.5, fract(h * 0.5)), glue = smoothstep(0.80, 0.93, k) * visible(3.0);
  vec3 band = mix(vec3(0.72, 0.50, 0.27), vec3(0.43, 0.255, 0.12), dark * visible(5.0) + 0.45 * (1.0 - visible(5.0))) * (0.82 + 0.36 * flat3(tScratch, vec2(5.0, 40.0), vec2(o)).r);
  s.albedo = mix(s.albedo, mix(band, vec3(0.10, 0.045, 0.02), glue * 0.75), side);
  s.rough = mix(s.rough, 0.82, side);
  s.slope = mix(s.slope, vec3(0.0, 0.0, (k - 0.5) * 0.25 * visible(3.0)), side);
}

Stuff stuffAt(int kind, float wear, vec2 o) {
  Stuff s = Stuff(vTint, 0.6, 0.0, 0.0, 0.2, 0.0, vec3(0.0));
  vec4 broad = flat3(tNoise, vec2(1.7), o), close = flat3(tNoise, vec2(8.3), o + 0.31), marks = flat3(tScratch, vec2(2.9), o);
  float bend = vBend;
  if (${is('paint', 'floor')}) {
    vec3 ridge; vec4 b = brush(vec2(1.9), o, ridge); float thin = 1.0 - b.g;
    s.albedo = vTint * (0.80 + 0.40 * b.r) * (0.94 + 0.12 * broad.r); s.albedo = mix(s.albedo, s.albedo * vec3(1.10, 1.0, 0.90), broad.b);
    s.rough = 0.50 + 0.16 * b.g; s.slope = ridge * 0.95 * visible(6.0) + grit(18.0, o) * 0.03;
    float rub = bend * 1.25 + (close.g - 0.5) * 0.62 + (broad.r - 0.5) * 0.35 + thin * 0.20 + smoothstep(0.35, 0.8, marks.b) * 0.7;
    if (${is('floor')}) {                                      // feet and wheels have been here
      float walk = 0.0; for (int k = 0; k < 4; k++) { vec2 d = (vWorld.xy - uTraffic[k].xy) / uTraffic[k].zw; walk += exp(-dot(d, d)); }
      float gone = smoothstep(0.66, 0.92, walk * 0.52 + (broad.r - 0.5) * 0.9 + (close.g - 0.5) * 0.55 + thin * 0.30 + bend * 0.30), old = smoothstep(0.50, 0.70, walk * 0.52 + (broad.r - 0.5) * 0.9 + (close.g - 0.5) * 0.45 + thin * 0.25 + bend * 0.35);
      float f; vec3 wood = veneer(vec3(0.42, 0.27, 0.15), o, f);
      s.albedo = mix(s.albedo, vTint * 1.5 + 0.03, old * 0.45); s.albedo = mix(s.albedo, wood, gone * 0.9);
      s.rough = mix(s.rough + 0.04, 0.62, gone); s.slope *= 1.0 - 0.7 * gone;
      s.rough -= 0.16 * smoothstep(0.4, 1.0, walk);
      rub = bend * 1.15 + (close.g - 0.5) * 0.7 + thin * 0.2;
    }
    float line = mix(1.32, 0.62, wear), bare = smoothstep(line, line + 0.10, rub), rim = smoothstep(line - 0.13, line - 0.02, rub) * (1.0 - bare);
    if (wear > 0.01) {
      float f; vec3 wood = veneer(BIRCH, o, f);
      s.albedo = mix(s.albedo * (1.0 - 0.28 * rim), wood * 0.92, bare); s.rough = mix(s.rough, 0.68, bare);
      s.slope *= 1.0 - bare;
    }
  } else if (${is('enamel')}) {
    vec3 ridge; vec4 b = brush(vec2(0.9), o, ridge);
    s.albedo = vTint * (0.93 + 0.12 * broad.r) * (0.95 + 0.10 * b.r); s.rough = 0.42; s.coat = 1.0;
    s.coatRough = 0.10 + 0.10 * broad.g + 0.25 * smoothstep(0.35, 0.9, marks.g);
    s.slope = grit(3.4, o) * 0.035 + ridge * 0.05;
    float rub = bend * 1.2 + (close.g - 0.5) * 0.75 + (broad.r - 0.5) * 0.45 + smoothstep(0.45, 0.8, marks.b) * 0.7, line = mix(1.45, 0.86, wear), bare = smoothstep(line, line + 0.05, rub), rim = smoothstep(line - 0.09, line, rub) * (1.0 - bare);
    s.albedo = mix(mix(s.albedo, vec3(0.62, 0.57, 0.50) * 0.8, rim * 0.55), mix(vec3(0.085, 0.07, 0.066), vec3(0.20, 0.085, 0.04), smoothstep(0.45, 0.8, close.g)), bare);
    s.rough = mix(s.rough, 0.6, bare); s.coat *= 1.0 - bare; s.metal = 0.35 * bare;
  } else if (${is('ply')}) {
    float f; s.albedo = veneer(vTint * 1.02, o, f); s.rough = 0.52 + 0.14 * f;
    s.slope = grit(12.0, o) * 0.02;
    s.albedo *= mix(vec3(1.0), vec3(0.62, 0.50, 0.42), smoothstep(0.62, 0.9, broad.g * 0.6 + marks.g * 0.7) * wear);
    layers(s, o.x);
  } else if (${is('wood')}) {
    float f; s.albedo = veneer(vTint, o, f);
    float fleck = smoothstep(0.52, 0.80, flat3(tScratch, vec2(7.0, 38.0), o).r);
    s.albedo *= 1.0 - 0.28 * fleck * visible(1.6); s.rough = 0.40 + 0.16 * f; s.slope = grit(9.0, o) * 0.03;
    s.albedo *= 1.0 + 0.12 * smoothstep(0.5, 1.0, bend); s.coat = 0.22; s.coatRough = 0.34;
  } else if (${is('cork')}) {
    vec4 cell = flat3(tScratch, vec2(9.0), o), tiny = flat3(tScratch, vec2(23.0), o);
    float seam = 1.0 - smoothstep(0.02, 0.30, cell.a), grain = flat3(tNoise, vec2(21.0), o).g;
    s.albedo = vTint * (0.66 + 0.75 * grain) * mix(1.0, 0.45, seam * visible(4.0)) * mix(1.0, 0.72, (1.0 - smoothstep(0.0, 0.25, tiny.a)) * visible(1.6));
    s.rough = 0.92; s.slope = grit(24.0, o) * 0.30 * visible(2.0) + grit(9.0, o) * 0.10;
  } else if (${is('felt')}) {
    float a = flat3(tScratch, vec2(16.0, 21.0), o).g, b = flat3(tScratch, vec2(27.0, 24.0), o + 0.4).g, wool = flat3(tNoise, vec2(38.0), o).g;
    s.albedo = vTint * (0.78 + 0.30 * wool + 0.22 * broad.r) * (1.0 + 0.55 * max(a, b) * visible(0.9));
    s.rough = 1.0; s.fuzz = 0.75; s.slope = grit(38.0, o) * 0.55 * visible(1.2) + grit(7.0, o) * 0.12;
  } else if (${is('canvas')}) {
    vec2 w = vL.xy * 620.0; float v = visible(5.0), weave = sin(w.x * 1.0) * sin(w.y * 1.0) * v;
    s.albedo = vTint * (0.82 + 0.28 * broad.r) * (0.92 + 0.10 * weave) * (0.86 + 0.28 * flat3(tScratch, vec2(3.0, 24.0), o).r);
    s.rough = 0.95; s.fuzz = 0.35; s.slope = vec3(cos(w.x) * sin(w.y), sin(w.x) * cos(w.y), 0.0) * 0.18 * v;
  } else if (${is('steel', 'iron', 'brass')}) {
    float line = flat3(tScratch, vec2(2.2, 9.0), o).r; bool iron = ${is('iron')};
    vec3 base = iron ? vTint * 0.85 : (${is('brass')} ? vTint : vTint * vec3(0.60, 0.60, 0.605));
    s.albedo = base * (0.90 + 0.22 * (line - 0.5) + 0.10 * broad.r); s.metal = iron ? 0.65 : 1.0;
    s.rough = (iron ? 0.48 : 0.27) + 0.16 * (line - 0.5) + 0.12 * close.g;
    s.slope = grit(6.0, o) * (iron ? 0.09 : 0.03);
    float worn = smoothstep(0.5, 1.0, bend + (close.g - 0.5) * 0.4) * wear;
    s.albedo = mix(s.albedo, vec3(0.66, 0.655, 0.64) * (${is('brass')} ? vec3(1.2, 0.88, 0.42) : vec3(1.0)), worn * 0.7);
    s.rough = mix(s.rough, 0.22, worn * 0.6); s.metal = mix(s.metal, 1.0, worn);
    if (${is('brass')}) s.albedo = mix(s.albedo, s.albedo * vec3(0.62, 0.50, 0.46), smoothstep(0.45, 0.8, broad.r) * 0.6);
  } else if (${is('plaster')}) {
    vec3 ridge; vec4 b = brush(vec2(0.62), o, ridge); vec3 low = grit(1.3, o);
    s.albedo = vTint * (0.93 + 0.13 * b.r) * (0.94 + 0.11 * broad.r); s.rough = 0.88;
    s.slope = ridge * 0.38 + low * 0.10 + grit(11.0, o) * 0.05;
  } else if (${is('paper')}) { s.albedo = vTint * (0.95 + 0.07 * broad.r); s.rough = 0.80; s.slope = grit(5.0, o) * 0.05; }
  else if (${is('rubber')}) {
    s.albedo = vTint * (0.85 + 0.3 * close.g);
    s.albedo = mix(s.albedo, vec3(0.20, 0.18, 0.16), 0.22 * smoothstep(0.4, 0.9, broad.g + bend * 0.3));
    s.rough = 0.72; s.slope = grit(20.0, o) * 0.12;
  }
  else if (${is('resin')}) {
    s.albedo = vTint * (0.95 + 0.08 * broad.r); s.rough = 0.30; s.coat = 0.8; s.coatRough = 0.07 + 0.10 * broad.g; s.slope = grit(4.0, o) * 0.02;
  }
  // dust settles on whatever looks up
  float dust = smoothstep(0.75, 0.98, sUp) * smoothstep(0.35, 0.85, broad.r * 0.6 + close.g * 0.5) * 0.10;
  s.albedo = mix(s.albedo, vec3(0.52, 0.46, 0.40), dust); s.coat *= 1.0 - dust * 2.0;
  return s;
}`;

const NORMAL = /* glsl */`
float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal, smoothNormal = normal;
sUp = transformNormalByInverseViewMatrix(normal, viewMatrix).z;
sX = dFdx(vL); sY = dFdy(vL); sMm = max(length(sX), length(sY)) * 1000.0;
sW = abs(normalize(vLn)); sW *= sW; sW *= sW; sW *= sW; sW /= sW.x + sW.y + sW.z;
Stuff stuff = stuffAt(int(vKind.x + 0.5), vKind.y, vec2(vKind.z * 7.31, vKind.z * 3.77));
{ // bends the surface by the slopes, which are given along the piece's own axes
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a = cross(py, normal), b = cross(normal, px);
  float det = dot(px, a), hx = dot(stuff.slope, sX), hy = dot(stuff.slope, sY);
  if (abs(det) > 1e-16) normal = normalize(abs(det) * normal - sign(det) * (hx * a + hy * b));
  gRelief = clamp(1.0 + 1.1 * (dot(normal, uSunWay) - dot(smoothNormal, uSunWay)), 0.3, 1.7);
}
#define RELIEF gRelief
#define ROOM_LIGHT uLit
// seen from the street: a little light from the front, as if the photographer had put a large white card there
#define ROOM_FILL uStreet * vec3( 1.0, 0.95, 0.88 ) * ( 0.35 + 0.65 * max( dot( transformNormalByInverseViewMatrix( normal, viewMatrix ), vec3( 0.0, -1.0, 0.0 ) ), 0.0 ) )
// what stands on the bench (shade.js): the light map does not know about it
vec4 gShade = vec4(0.0, 0.0, 0.0, 1.0);
{
  vec2 at = (vWorld.xy - uShadeBox.xy) * uShadeBox.zw;
  if (vWorld.z > 0.6 && vWorld.z < 0.66 && sUp > 0.8 && all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) gShade = texture2D(tShade, at);
}
#define ROOM_SHADE gShade
#ifdef USE_CLEARCOAT
  vec3 clearcoatNormal = normalize(mix(smoothNormal, normal, 0.8));
#endif`;

const PHYSICAL = /* glsl */`
PhysicalMaterial material;
material.diffuseColor = stuff.albedo; material.metalness = stuff.metal; material.diffuseContribution = stuff.albedo * (1.0 - stuff.metal);
vec3 dxy = max(abs(dFdx(nonPerturbedNormal)), abs(dFdy(nonPerturbedNormal))); float geometryRoughness = min(max(max(dxy.x, dxy.y), dxy.z), 0.3);
material.roughness = clamp(stuff.rough + geometryRoughness, 0.06, 1.0); material.ior = 1.5;
material.specularF90 = 1.0; material.specularColor = vec3(0.04);
material.specularColorBlended = mix(vec3(0.04), stuff.albedo, stuff.metal);
#ifdef USE_CLEARCOAT
  material.clearcoat = stuff.coat;
  material.clearcoatRoughness = clamp(stuff.coatRough + geometryRoughness, 0.05, 1.0);
  material.clearcoatF0 = vec3(0.04); material.clearcoatF90 = 1.0;
#endif`;

// Felt and cloth catch light with their loose hairs where one looks along them
const FUZZ = /* glsl */`
if (stuff.fuzz > 0.0) { float rim = pow(1.0 - saturate(dot(smoothNormal, geometryViewDir)), 2.5); reflectedLight.indirectDiffuse += irradiance * stuff.albedo * rim * stuff.fuzz * 0.45; reflectedLight.directDiffuse *= 1.0 + rim * stuff.fuzz * 0.6; }
{ // the lamp that travels with the lift
  int tag = int(vKind.w + 0.5);
  // no sun in a shaft: its shadow map ends before the far wall, which would get a stripe of it
  if (${DARK}) { reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0); }
  if (${LIFTED}) {
    vec3 to = uLift.xyz - vWorld, up = transformNormalByInverseViewMatrix(normal, viewMatrix); float far = dot(to, to);
    reflectedLight.indirectDiffuse += material.diffuseContribution * vec3(1.0, 0.84, 0.66) * uShaftLight * (0.75 + 0.25 * up.x - 0.15 * up.y) * 0.318;
    reflectedLight.indirectDiffuse += material.diffuseContribution * vec3(1.0, 0.72, 0.44) * uLift.w * (0.25 + 0.75 * max(dot(up, to / sqrt(far)), 0.0)) / (far + 0.06) * 0.318;
  }
}`;

export function setMaterial(lightMap, sunWay, camera) {
  const t = surfaceTextures(), material = new MeshPhysicalMaterial({ clearcoat: 1, side: FrontSide }); material.lightMap = lightMap;
  const own = {
    tNoise: { value: t.noise }, tScratch: { value: t.scratch }, tSlope: { value: t.slope },
    tBrush: { value: brushTexture() }, uSunWay: { value: new Vector3() }, uTraffic: { value: [] }, uOwn: { value: new Color('#c8402a') }, uWall: { value: new Color('#cb988a') }, uFelt: { value: new Color(-1, 0, 0) }, uLit: { value: 1 },
    uLift: { value: new Vector4() }, uShaftLight: { value: 0.5 }, uStreet: { value: 0 }, tShade: { value: null }, uShadeBox: { value: new Vector4(0, 0, 0, 0) }, ...fades
  };
  material.userData.u = own; material.userData.follow = () => own.uSunWay.value.copy(sunWay).transformDirection(camera.matrixWorldInverse);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERTEX_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_common_pars_fragment>', HEAD + '\n#include <envmap_common_pars_fragment>').replace('#include <normal_fragment_begin>', NORMAL)
      .replace('#include <normal_fragment_maps>', '').replace('#include <clearcoat_normal_fragment_begin>', '').replace('#include <clearcoat_normal_fragment_maps>', '')
      .replace('#include <common>', '#include <common>\n' + FADE_FRAGMENT).replace('#include <clipping_planes_fragment>', 'dissolve();').replace('#include <lights_physical_fragment>', PHYSICAL).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FUZZ);
  };
  material.customProgramCacheKey = () => 'miniature-set';
  return material;
}

// The line of the pen. A little warmer than black.
export function inkMaterial() {
  const material = new MeshBasicMaterial({ color: new Color(...INK), side: FrontSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, fades);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aTag;${FADE_VERTEX}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fadeOf(aTag);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FADE_FRAGMENT}`).replace('#include <clipping_planes_fragment>', 'dissolve();');
  };
  return material;
}

// Lamps and window panes. Seen from the side they are a little darker, as frosted glass is
export function glowMaterial() {
  return new ShaderMaterial({
    uniforms: { uLit: { value: 1 }, ...fades },
    vertexShader: `attribute vec4 aColour, aKind; varying vec3 vC, vN, vV;${FADE_VERTEX}
      void main() {
        vC = aColour.rgb * aColour.rgb * aKind.w * 255.0 / 16.0; vFade = fadeOf(aKind.y * 255.0);
        vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vV = -p.xyz; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `uniform float uLit; varying vec3 vC, vN, vV;${FADE_FRAGMENT}
      void main() {
        dissolve(); float f = max(dot(normalize(vN), normalize(vV)), 0.0); gl_FragColor = vec4(vC * uLit * mix(0.45, 1.15, f * f), 1.0);
      }`,
  });
}
