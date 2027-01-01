// The one material every solid thing on a robot is made of. It knows all the looks of SPEC.md section 3 and picks per vertex,
// so a plate, its bolts and the solder on it can share a mesh. Clear plastic has a sibling of its own (clearMaterial).
import { Color, CustomBlending, DoubleSide, FrontSide, Matrix3, MaxEquation, MeshPhysicalMaterial, OneFactor, OneMinusSrcAlphaFactor, SrcAlphaFactor, Vector2, Vector3, Vector4 } from 'three';
import { surfaceTextures } from './textures.js';
import { HEAT_TINT, worn, WORN_HEAD } from './worn.js';

export const LOOKS = ['steel-scale', 'steel-ground', 'steel-stainless', 'aluminium', 'titanium', 'magnesium', 'brass', 'tungsten', 'black-oxide', 'copper', 'solder', 'gold',
  'carbon', 'fibreglass', 'uhmw', 'polycarbonate', 'delrin', 'abs', 'tpu', 'nylon', 'pla', 'rubber', 'foam', 'ply', 'vinyl', 'flux', 'shrink', 'zinc', 'chrome'];
const AT = Object.fromEntries(LOOKS.map((name, k) => [name, k]));
AT.steel = AT['steel-ground'];
export const lookIndex = (look) => AT[look] ?? AT.aluminium;
export const isMetal = (look) => lookIndex(look) <= AT.gold || look === 'zinc' || look === 'chrome';
export const PAINT = { raw: 0, painted: 1, anodised: 2, moulded: 3 };

// What a look is made of when nobody chose a colour (sRGB).
const STOCK = { uhmw: '#e6e9e6', delrin: '#1b1b1d', abs: '#2c2d30', tpu: '#26282c', nylon: '#dcd8cb', pla: '#c9ccd0', rubber: '#1c1c1d', foam: '#33353a', vinyl: '#1f2023', shrink: '#121214', flux: '#8a4a12' };
export function stockColour(look) { return bytesOf(STOCK[look] ?? '#ffffff'); }
export function bytesOf(hex) {
  const c = new Color(hex);                             // linear from here on
  return [c.r, c.g, c.b].map((x) => Math.round(Math.sqrt(Math.max(0, Math.min(1, x))) * 255));      // stored as a square root, undone in the shader
}

export const HITS = 8;

const VERTEX_HEAD = /* glsl */`
uniform float uTyre;
attribute vec3 aEdge, aE0, aE1, aE2;
attribute vec2 aCut;
attribute vec4 aFlags, aTint;
uniform mat3 uFrame;
uniform vec3 uOrigin, uSeed;
varying vec3 vTp, vTn, vEdge, vTint;
varying vec2 vCut;
flat varying vec3 vE0, vE1, vE2;
flat varying vec4 vFlags;
varying vec3 vObj;
`;
const VERTEX_BODY = /* glsl */`
vObj = position;
vTp = (position * 1000.0 - uOrigin) * uFrame;
vTn = normal * uFrame;
vEdge = aEdge; vCut = aCut; vFlags = aFlags; vTint = aTint.rgb * aTint.rgb;
#ifdef USE_INSTANCING
  mat3 bend = normalMatrix * mat3(instanceMatrix);
#else
  mat3 bend = normalMatrix;
#endif
vE0 = bend * aE0; vE1 = bend * aE1; vE2 = bend * aE2;
if (uTyre > 0.5) {                                          // the floor presses a soft tyre flat, and it bulges a little there
  vec3 on = (modelMatrix * vec4(transformed, 1.0)).xyz; float deep = 0.0006 - on.z;
  if (deep > 0.0) { vec2 out2 = on.xy - modelMatrix[3].xy; transformed += inverse(mat3(modelMatrix)) * vec3(out2 / max(length(out2), 1e-3) * deep * 0.3, deep); }
}
`;

const FRAGMENT_HEAD = /* glsl */`
#define USE_ANISOTROPY
uniform mat3 normalMatrix;
uniform mat3 uFrame;
uniform vec3 uSeed;
uniform vec2 uDims;
uniform float uRound, uWear, uHot, uBurnt, uGloss, uTime;
uniform vec4 uHits[${HITS}];
uniform vec4 uHitDir[${HITS}];
uniform int uHitCount;
uniform float uBlur;
float gKeep = 1.0;
uniform sampler2D uSweep;
uniform vec3 uSpinAt, uSpinAxis, uSweepBox;
uniform sampler2D tNoise, tScratch, tSlope;
varying vec3 vTp, vTn, vEdge, vTint;
varying vec2 vCut;
flat varying vec3 vE0, vE1, vE2;
flat varying vec4 vFlags;
varying vec3 vObj;

struct Surf { vec3 albedo; float metal; float rough; vec3 slope; float coat; float coatRough; float aniso; vec3 grain; vec3 emit; float glow; };

vec3 gP, gPX, gPY, gW;
${WORN_HEAD}${HEAT_TINT}vec4 tri(sampler2D t, float s) {
  vec4 r = vec4(0.0);
  vec3 p = gP + uSeed;
  if (gW.x > 0.02) r += gW.x * textureGrad(t, p.yz * s, gPX.yz * s, gPY.yz * s);
  if (gW.y > 0.02) r += gW.y * textureGrad(t, p.xz * s, gPX.xz * s, gPY.xz * s);
  if (gW.z > 0.02) r += gW.z * textureGrad(t, p.xy * s, gPX.xy * s, gPY.xy * s);
  return r;
}
void slopes(float s, out vec3 fine, out vec3 lines) {
  fine = vec3(0.0); lines = vec3(0.0);
  vec3 p = gP + uSeed;
  if (gW.x > 0.02) { vec4 d = textureGrad(tSlope, p.yz * s, gPX.yz * s, gPY.yz * s) * 2.0 - 1.0; fine += gW.x * vec3(0.0, d.xy); lines += gW.x * vec3(0.0, d.zw); }
  if (gW.y > 0.02) { vec4 d = textureGrad(tSlope, p.xz * s, gPX.xz * s, gPY.xz * s) * 2.0 - 1.0; fine += gW.y * vec3(d.x, 0.0, d.y); lines += gW.y * vec3(d.z, 0.0, d.w); }
  if (gW.z > 0.02) { vec4 d = textureGrad(tSlope, p.xy * s, gPX.xy * s, gPY.xy * s) * 2.0 - 1.0; fine += gW.z * vec3(d.xy, 0.0); lines += gW.z * vec3(d.zw, 0.0); }
}
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// how visible a pattern with this period (mm) still is from here
float shown(float period, float mmPerPixel) { return 1.0 - smoothstep(0.22, 0.75, mmPerPixel / period); }

vec3 metalColour(int look) {
  if (look == ${AT['steel-scale']} || look == ${AT['steel-ground']}) return vec3(0.52, 0.52, 0.525);
  if (look == ${AT['steel-stainless']}) return vec3(0.58, 0.565, 0.54);
  if (look == ${AT.aluminium}) return vec3(0.83, 0.84, 0.85);
  if (look == ${AT.titanium}) return vec3(0.42, 0.385, 0.34);
  if (look == ${AT.magnesium}) return vec3(0.66, 0.66, 0.64);
  if (look == ${AT.brass}) return vec3(0.80, 0.55, 0.20);
  if (look == ${AT.tungsten}) return vec3(0.27, 0.265, 0.27);
  if (look == ${AT['black-oxide']}) return vec3(0.085, 0.085, 0.095);
  if (look == ${AT.copper}) return vec3(0.86, 0.42, 0.26);
  if (look == ${AT.solder}) return vec3(0.66, 0.665, 0.68);
  if (look == ${AT.gold}) return vec3(0.98, 0.70, 0.26);
  if (look == ${AT.zinc}) return vec3(0.62, 0.64, 0.66);
  if (look == ${AT.chrome}) return vec3(0.72, 0.73, 0.75);
  return vec3(0.6);
}
bool metallic(int look) { return look <= ${AT.gold} || look == ${AT.zinc} || look == ${AT.chrome}; }
`;

const SURFACE = /* glsl */`
void surface(int look, int paint, bool fresh, vec3 tint, inout Surf s) {
  vec3 P = gP, N = normalize(vTn), A = abs(N);
  float mm = max(length(gPX), length(gPY));                       // mm per pixel
  float side = (uRound > 0.5) ? 0.0 : 1.0 - smoothstep(0.35, 0.6, A.z);
  vec4 broad = tri(tNoise, 1.0 / 170.0), close = tri(tNoise, 1.0 / 41.0), marks = tri(tScratch, 1.0 / 150.0);
  vec3 fine, lines; slopes(1.0 / 60.0, fine, lines);
  float detail = 1.0 - uBlur;

  // which way tools ran over the surface: straight, round an axis, or in the wide arcs of a surface grinder
  vec2 along, dx, dy; vec3 grain;
  bool grinder = look == ${AT['steel-ground']} && uRound < 0.5 && A.z > 0.6;
  if (uRound > 0.5 || grinder) {
    vec2 c = grinder ? vec2(uDims.x * 0.9, uDims.x * 1.4) : vec2(0.0);
    vec2 q = P.xy - c; float r = max(length(q), 0.5), size = grinder ? r : uDims.x;
    vec2 da = vec2(dot(vec2(-q.y, q.x), gPX.xy), dot(vec2(-q.y, q.x), gPY.xy)) / (r * r);
    vec2 dr = vec2(dot(q, gPX.xy), dot(q, gPY.xy)) / r;
    float deep = A.z > 0.6 ? r : P.z; vec2 dd = A.z > 0.6 ? dr : vec2(gPX.z, gPY.z);
    along = vec2(atan(q.y, q.x) * 1.273, deep / 48.0); dx = vec2(da.x * 1.273, dd.x / 48.0); dy = vec2(da.y * 1.273, dd.y / 48.0);
    grain = vec3(-q.y, q.x, 0.0) / r;
  } else if (A.x > A.y && A.x > A.z) { along = vec2(P.y / 230.0, P.z / 48.0); dx = vec2(gPX.y / 230.0, gPX.z / 48.0); dy = vec2(gPY.y / 230.0, gPY.z / 48.0); grain = vec3(0.0, 1.0, 0.0); }
  else { float q = A.z > A.y ? 1.0 : 0.0; along = vec2(P.x / 230.0, mix(P.z, P.y, q) / 48.0); dx = vec2(gPX.x / 230.0, mix(gPX.z, gPX.y, q) / 48.0); dy = vec2(gPY.x / 230.0, mix(gPY.z, gPY.y, q) / 48.0); grain = vec3(1.0, 0.0, 0.0); }
  float streak = textureGrad(tScratch, along + uSeed.xy, dx, dy).r - 0.5;

  float edge = min(vEdge.x, min(vEdge.y, vEdge.z)), cut = vCut.x;
  s.grain = grain; s.slope = vec3(0.0); s.coat = 0.0; s.coatRough = 0.12; s.aniso = 0.0; s.emit = vec3(0.0); s.glow = 0.0;
  s.albedo = tint; s.metal = 0.0; s.rough = 0.5;

  if (metallic(look)) {
    vec3 metal = metalColour(look);
    s.metal = 1.0;
    float bright = 0.0;                                            // 1 where the surface has just been cut
    if (look == ${AT['steel-scale']}) {
      vec4 wide = tri(tNoise, 1.0 / 613.0), odd = tri(tNoise, 1.0 / 97.0);   // three sizes that never line up, so that a big plate does not repeat
      float gone = smoothstep(0.12, 0.85, mix(broad.a, odd.a, 0.5 + 0.5 * sin(wide.g * 19.0)) * (0.2 + close.r) - 0.3 + (close.g - 0.5) * 0.5) * 0.36 * smoothstep(0.42, 0.62, wide.r + (odd.r - 0.5) * 0.3);
      gone = max(gone, smoothstep(0.25, 0.75, marks.g + marks.b * 1.5) * 0.8);
      vec3 scale = mix(vec3(0.036, 0.041, 0.052), vec3(0.075, 0.073, 0.076), broad.r * 0.35 + wide.g * 0.35 + close.g * 0.3);
      scale = mix(scale, vec3(0.13, 0.062, 0.032), smoothstep(0.55, 0.85, broad.g * 0.55 + close.r * 0.45) * 0.55);
      s.albedo = mix(scale, metal * 0.75, gone);
      s.metal = mix(0.75, 1.0, gone);
      s.rough = mix(0.36 + 0.26 * close.g + 0.12 * broad.r, 0.42, gone);
      s.slope = fine * 0.34 + lines * 0.22;
      bright = side;
    } else if (look == ${AT['steel-ground']}) {
      s.albedo = metal * (0.94 + streak * 0.22) * (0.95 + 0.08 * broad.r);
      s.rough = 0.27 + streak * 0.14 + close.g * 0.05; s.aniso = 0.72; s.slope = lines * 0.18;
    } else if (look == ${AT['steel-stainless']} || look == ${AT.zinc}) {
      s.albedo = metal * (0.97 + streak * 0.12); s.rough = (look == ${AT.zinc} ? 0.34 : 0.24) + streak * 0.1 + broad.r * 0.05; s.aniso = 0.6; s.slope = lines * 0.15;
    } else if (look == ${AT.aluminium}) {
      s.albedo = metal * (0.95 + streak * 0.16) * (0.93 + 0.1 * broad.r);
      s.rough = 0.33 + streak * 0.16 + close.g * 0.06; s.aniso = 0.55; s.slope = lines * 0.24 + fine * 0.05;
      // cutter passes on the edges
      float cusp = P.z * 6.2832 / 0.8; s.slope.z += side * cos(cusp) * 0.10 * shown(0.8, mm) * detail;
    } else if (look == ${AT.titanium}) {
      s.albedo = metal * (0.93 + streak * 0.18) * mix(vec3(1.0, 0.985, 0.96), vec3(0.96, 0.98, 1.02), broad.r);
      s.rough = 0.36 + streak * 0.12 + close.g * 0.08; s.aniso = 0.45; s.slope = lines * 0.25 + fine * 0.10;
      s.albedo *= heatTint((vCut.y < 0.0 ? edge : vCut.y) / (1.3 + 2.4 * broad.r), 0.5);
    } else if (look == ${AT.magnesium}) {
      s.albedo = metal * mix(0.72, 1.0, broad.r * 0.5 + close.g * 0.5); s.rough = 0.5 + close.g * 0.14; s.aniso = 0.25; s.slope = fine * 0.16 + lines * 0.2;
    } else if (look == ${AT.brass}) { s.albedo = mix(metal, metal * vec3(0.72, 0.62, 0.6), broad.r * 0.5); s.rough = 0.27 + streak * 0.12 + close.g * 0.06; s.aniso = 0.5; s.slope = lines * 0.2; }
    else if (look == ${AT.tungsten}) { s.albedo = metal * (0.85 + 0.3 * close.g); s.rough = 0.38 + close.g * 0.12; s.aniso = 0.35; s.slope = fine * 0.12 + lines * 0.12; }
    else if (look == ${AT['black-oxide']}) { s.albedo = metal * (0.8 + 0.5 * close.r); s.rough = 0.36 + close.g * 0.12; s.slope = fine * 0.06; }
    else if (look == ${AT.copper}) { s.albedo = mix(metal, metal * vec3(0.55, 0.4, 0.36), broad.r * 0.6); s.rough = 0.28 + close.g * 0.1; }
    else if (look == ${AT.solder}) { s.albedo = metal * (0.85 + 0.2 * close.r); s.rough = 0.24 + 0.24 * close.g; s.slope = fine * 0.22; }
    else { s.albedo = metal; s.rough = 0.16 + close.g * 0.06; }
    if (bright > 0.0) {                                            // waterjet: fine near the top, combed towards the bottom
      float comb = sin((P.x + P.y) * 7.5 + sin(P.z * 0.9) * 1.4 + close.g * 3.0) * smoothstep(0.35, -0.6, P.z / max(uDims.y, 0.5));
      s.albedo = mix(s.albedo, metal * (0.92 + 0.12 * comb * shown(0.9, mm)), bright); s.metal = mix(s.metal, 1.0, bright);
      s.rough = mix(s.rough, 0.38, bright); s.slope = mix(s.slope, vec3(comb * 0.10 * shown(0.9, mm)) * vec3(1.0, 1.0, 0.0) + fine * 0.1, bright);
    }
    s.rough = clamp(s.rough - uGloss * 0.2, 0.08, 1.0);
    if (look <= ${AT.tungsten}) {                                  // corners are always a little polished by handling
      float worn = 1.0 - smoothstep(0.15 - mm * 0.5, 0.55 + close.g * 0.9 + mm * 0.5, edge);
      s.albedo = mix(s.albedo, metal, worn * 0.75); s.metal = mix(s.metal, 1.0, worn); s.rough = mix(s.rough, 0.24, worn * 0.7);
    }
    // heat runs back from a fresh cut, further in titanium and steel than in aluminium
    if (cut < 40.0) {
      float reach = look == ${AT.titanium} ? 11.0 : (look <= ${AT['steel-stainless']} ? 7.0 : 0.0);
      if (reach > 0.0 && !fresh) { float x = cut / (reach * (0.65 + 0.7 * broad.r)); s.albedo = mix(s.albedo, metal, 0.7 * (1.0 - smoothstep(0.6, 1.0, x))) * heatTint(x, 0.95); s.metal = 1.0; }
    }
  } else if (look == ${AT.carbon}) {
    // 2×2 twill, tows 2 mm wide, under a clear layer of resin. Cut edges show the plies.
    vec2 q = (A.z > 0.6 ? P.xy : (A.x > A.y ? P.yz : P.xz)) / 2.0;
    float v = shown(3.2, mm);
    vec2 cell = floor(q), f = fract(q) - 0.5;
    bool warp = mod(cell.x - cell.y, 4.0) < 2.0;                  // which way the strands on top run here
    float strand = 0.5 + 0.5 * sin((warp ? q.x : q.y) * 6.2832 * 6.0) * shown(0.33, mm);
    float dip = warp ? min(mod(q.y - cell.x, 4.0), 4.0) : min(mod(q.x - cell.y - 2.0, 4.0), 4.0);
    float across = abs(warp ? f.x : f.y) * 2.0, gap = smoothstep(0.75, 1.0, across);
    s.albedo = vec3(0.090, 0.092, 0.098) * (0.75 + 0.5 * strand) * (1.0 - 0.75 * gap * v);
    s.metal = 0.82; s.rough = 0.36; s.aniso = 0.82;
    s.grain = warp ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    s.slope = ((warp ? vec3(f.x, 0.0, 0.0) : vec3(0.0, f.y, 0.0)) * 0.5 + (warp ? vec3(0.0, dip * 0.25 - 0.5, 0.0) : vec3(dip * 0.25 - 0.5, 0.0, 0.0)) * 0.22) * v;
    s.albedo = mix(vec3(0.075, 0.076, 0.08), s.albedo, v);
    s.coat = 1.0 - side; s.coatRough = 0.05 + close.g * 0.06 + smoothstep(0.3, 0.9, marks.g) * 0.25;
    float ply = 0.5 + 0.5 * sin(P.z * 6.2832 / 0.5);
    vec3 cutEdge = vec3(mix(0.030, 0.016 + 0.050 * ply, shown(0.5, mm)));
    s.albedo = mix(s.albedo, cutEdge, side); s.rough = mix(s.rough, 0.72, side); s.metal *= 1.0 - side; s.aniso *= 1.0 - side; s.slope = mix(s.slope, fine * 0.25, side);
  } else if (look == ${AT.fibreglass}) {
    vec2 q = (A.z > 0.6 ? P.xy : (A.x > A.y ? P.yz : P.xz)) / 0.9; float v = shown(1.8, mm);
    vec2 f = fract(q) - 0.5; float over = mod(floor(q.x) + floor(q.y), 2.0);
    s.albedo = vec3(0.50, 0.53, 0.20) * mix(1.0, 0.82 + 0.32 * over, v * 0.7) * (0.9 + 0.2 * broad.r); s.rough = 0.34;
    s.slope = vec3(over > 0.5 ? f.x : 0.0, over > 0.5 ? 0.0 : f.y, 0.0) * 0.35 * v; s.coat = 0.6 * (1.0 - side); s.glow = 0.35;
    float ply = 0.5 + 0.5 * sin(P.z * 6.2832 / 0.4); s.albedo = mix(s.albedo, vec3(0.62, 0.62, 0.36) * (0.8 + 0.3 * ply * shown(0.4, mm)), side); s.rough = mix(s.rough, 0.7, side);
  } else if (look == ${AT.uhmw}) {
    s.albedo = tint * (0.96 + 0.05 * broad.r); s.rough = 0.40 + close.g * 0.10; s.glow = 0.85;
    s.slope = lines * 0.55 + fine * 0.10; float saw = sin(P.x * 3.1 + broad.r * 4.0) * side; s.slope.x += saw * 0.05 * shown(2.0, mm);
    s.albedo *= 1.0 - 0.22 * smoothstep(0.3, 0.9, marks.b);
  } else if (look == ${AT.delrin}) { s.albedo = tint; s.rough = 0.34 + streak * 0.1; s.aniso = 0.3; s.slope = lines * 0.3; }
  else if (look == ${AT.abs}) { s.albedo = tint; s.rough = 0.42 + close.g * 0.08; s.slope = fine * 0.13; }
  else if (look == ${AT.nylon}) { s.albedo = tint * (0.95 + 0.08 * broad.r); s.rough = 0.46 + close.g * 0.1; s.slope = fine * 0.10 + lines * 0.2; s.glow = 0.3; }
  else if (look == ${AT.tpu} || look == ${AT.pla}) {
    // printed: layers up the walls, 45° passes on top and bottom, and a slightly unsteady hand
    bool soft = look == ${AT.tpu}; float layer = soft ? 0.36 : 0.28;
    float up = 1.0 - smoothstep(0.75, 0.95, A.z), h = (P.z + uDims.y) / layer + (broad.g - 0.5) * 0.5, lay = fract(h) - 0.5, v = shown(layer, mm);
    vec2 d = vec2(P.x + P.y, P.x - P.y) * 0.7071 / 0.48; float line = mod(floor((P.z + uDims.y) / layer), 2.0) < 1.0 ? d.x : d.y, pass = fract(line) - 0.5, w = shown(0.48, mm);
    s.slope = mix(vec3(0.7071, 0.7071, 0.0) * pass * 0.9 * w, vec3(0.0, 0.0, 1.0) * lay * (soft ? 1.5 : 1.7) * v, up);
    float uneven = hash12(vec2(floor(h), 3.0));
    s.albedo = tint * mix(1.0, 0.93 + 0.12 * uneven, up * max(v, 0.35)) * mix(1.0, 1.0 - 0.5 * smoothstep(0.30, 0.5, abs(lay)), up * v);
    s.rough = soft ? 0.5 : 0.36; s.aniso = 0.5; s.grain = mix(vec3(0.7071, -0.7071, 0.0), normalize(vec3(-N.y, N.x, 0.001)), up); s.glow = soft ? 0.25 : 0.4;
  } else if (look == ${AT.rubber}) {
    float dusty = smoothstep(0.35, 0.9, broad.g) * 0.5 + (1.0 - smoothstep(0.2, 2.5, edge)) * 0.6;
    s.albedo = mix(tint * 0.9, vec3(0.12, 0.115, 0.108), dusty * 0.45); s.rough = 0.78 + close.g * 0.14; s.slope = fine * 0.35 + lines * 0.4;
  } else if (look == ${AT.foam}) {
    vec4 pores = tri(tScratch, 1.0 / 34.0); float hole = 1.0 - smoothstep(0.05, 0.45, pores.a);
    s.albedo = tint * mix(1.05, 0.55, hole * shown(1.3, mm)) * (0.9 + 0.2 * broad.r); s.rough = 0.95; s.slope = fine * 0.9;
  } else if (look == ${AT.ply}) {
    vec2 q = P.xy; float ring = sin((q.y * 0.55 + (broad.r - 0.5) * 34.0 + sin(q.x * 0.018) * 5.0));
    float fibre = streak;
    vec3 face = mix(vec3(0.60, 0.40, 0.21), vec3(0.74, 0.55, 0.33), 0.5 + 0.35 * ring + fibre * 0.6); face *= 0.92 + 0.12 * broad.g;
    float ply = fract(P.z / 2.8 + 0.25); vec3 wall = mix(vec3(0.70, 0.52, 0.31), vec3(0.36, 0.22, 0.11), step(0.5, ply)) * (0.8 + 0.35 * close.g + fibre * 0.3);
    s.albedo = mix(face, wall, side); s.rough = mix(0.56, 0.85, side); s.slope = fine * mix(0.12, 0.4, side) + lines * 0.15; s.coat = 0.0;
  } else if (look == ${AT.vinyl} || look == ${AT.shrink}) {
    s.albedo = tint; s.rough = look == ${AT.shrink} ? 0.40 : 0.32; s.slope = (tri(tNoise, 1.0 / 90.0).rgb - 0.5) * 0.10 + fine * 0.03; s.coat = look == ${AT.shrink} ? 0.0 : 0.35; s.coatRough = 0.22;
  } else if (look == ${AT.flux}) { s.albedo = vec3(0.30, 0.13, 0.02); s.rough = 0.14; s.coat = 0.8; }
  else { s.albedo = tint; }

  // paint and anodising sit on top of whatever is underneath
  if (paint == ${PAINT.anodised}) { s.albedo = tint * 0.9 + 0.012; s.metal = 0.92; s.rough = max(s.rough, 0.34); s.aniso *= 0.6; float worn = (1.0 - smoothstep(0.1, 0.35 + close.g * 0.7, edge)) * 0.85; s.albedo = mix(s.albedo, metalColour(look), worn); }
  if (paint == ${PAINT.painted}) {
    // Paint goes at the corners first, and not everywhere: some edges are only polished thin, others have lost whole flakes.
    vec4 flake = tri(tNoise, 1.0 / 19.0), region = tri(tNoise, 1.0 / 83.0);
    float blur = mm * 0.7, where = smoothstep(0.50, 0.70, region.r * 0.55 + broad.g * 0.45 + 0.12 * uWear), rub = flake.g * 0.6 + close.r * 0.4;
    float reach = 0.10 + where * max(0.0, rub - 0.30) * 9.7 * uWear;
    float chipped = 1.0 - smoothstep(reach - blur, reach + 0.10 + blur, edge);
    chipped = max(chipped, smoothstep(0.62, 0.80, marks.b * (0.55 + 1.05 * uWear) + marks.g * 0.30 * uWear) * 0.9);
    float primer = 1.0 - smoothstep(reach + 0.28 * where - blur, reach + 0.10 + 0.34 * where + blur, edge), thin = 1.0 - smoothstep(0.3, 1.6 + blur, edge);
    if (cut < 30.0 && !fresh) { chipped = max(chipped, 1.0 - smoothstep(0.6, 1.1, cut - close.g * 2.5)); primer = max(primer, 1.0 - smoothstep(1.4, 2.0, cut - close.g * 2.5)); }
    vec3 coatColour = mix(tint * (0.93 + 0.10 * broad.r) * (1.0 + 0.22 * thin), vec3(0.30, 0.29, 0.27), primer * 0.75);
    vec3 bare = metallic(look) ? metalColour(look) * 0.92 : s.albedo;
    s.albedo = mix(coatColour, bare, chipped); s.metal = metallic(look) ? chipped : 0.0; s.rough = mix(0.40 + close.g * 0.07, 0.30, chipped);
    s.slope = mix((tri(tNoise, 1.0 / 9.0).rgb - 0.5) * 0.10 * shown(3.0, mm) + (flake.rgb - 0.5) * 0.06 + lines * 0.05, lines * 0.3, chipped); s.coat = (1.0 - max(primer, chipped)) * 0.75; s.coatRough = 0.17 + broad.r * 0.1 + smoothstep(0.2, 0.8, marks.g) * 0.25; s.aniso *= chipped; s.glow = 0.0;
  }

  if (fresh) {
    vec3 torn = tri(tNoise, 1.0 / 14.0).rgb;
    if (metallic(look)) { s.albedo = metalColour(look) * (1.02 + 0.16 * (torn.g - 0.5)); s.metal = 1.0; s.rough = 0.17 + 0.20 * torn.r; s.slope = fine * 0.55 + (torn - 0.5) * 0.35; s.coat = 0.0; s.aniso = 0.3; s.emit = vec3(5.5, 1.25, 0.16) * uHot * uHot * (0.4 + torn.r); }
    else if (look == ${AT.carbon} || look == ${AT.fibreglass}) { s.albedo = (look == ${AT.carbon} ? vec3(0.055) : vec3(0.72, 0.72, 0.52)) * (0.5 + torn.g); s.metal = 0.0; s.rough = 0.95; s.slope = fine * 1.6; s.coat = 0.0; s.aniso = 0.0; }
    else if (look == ${AT.ply}) { s.albedo = vec3(0.80, 0.62, 0.38) * (0.7 + 0.5 * torn.g); s.rough = 0.95; s.slope = fine * 1.4; }
    else { s.albedo = mix(s.albedo, vec3(1.0), 0.18) * (0.9 + 0.2 * torn.g); s.rough = 0.62; s.slope = fine * 0.7 + (torn - 0.5) * 0.4; s.coat = 0.0; s.aniso = 0.0; }
  }

  // where it has been hit: a shallow dent, scraped bright along the way the tooth went
  for (int k = 0; k < ${HITS}; k++) {
    if (k >= uHitCount) break;
    vec3 d = P - uHits[k].xyz; vec3 way = uHitDir[k].xyz; float r = uHits[k].w, power = uHitDir[k].w;
    float run = dot(d, way); vec3 off = d - way * run; float q = length(vec2(run / 2.4, length(off))) / r;
    if (q > 1.0) continue;
    float scrape = (1.0 - smoothstep(0.35, 1.0, q)) * smoothstep(0.42, 0.62, close.g * 0.6 + streak * 0.7 + 0.45 * (1.0 - q));
    s.slope += off / r * (1.0 - q) * 1.1 * power;
    if (metallic(look)) { s.albedo = mix(s.albedo, metalColour(look), scrape); s.metal = mix(s.metal, 1.0, scrape); s.rough = mix(s.rough, 0.26, scrape); s.coat *= 1.0 - scrape; }
    else { s.albedo = mix(s.albedo, mix(s.albedo, vec3(0.5), 0.35), scrape * 0.7); s.rough = mix(s.rough, 0.7, scrape); s.coat *= 1.0 - scrape; }
  }

${worn(AT)}
  if (uBurnt > 0.0) {
    float soot = smoothstep(1.0 - uBurnt * 1.25, 1.15 - uBurnt * 0.9, broad.r * 0.65 + close.g * 0.35);
    s.albedo = mix(s.albedo, vec3(0.012, 0.011, 0.010), soot * 0.95); s.metal *= 1.0 - soot * 0.9; s.rough = mix(s.rough, 0.92, soot); s.coat *= 1.0 - soot; s.aniso *= 1.0 - soot;
  }
  s.slope *= detail;
}
`;

const NORMAL = /* glsl */`
float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
gP = vTp; gPX = dFdx(vTp); gPY = dFdy(vTp);
gW = abs(normalize(vTn)); gW *= gW; gW *= gW; gW *= gW; gW /= gW.x + gW.y + gW.z;
vec3 normal = normalize(vNormal) * faceDirection;
if (uBlur > 0.0) {
  // turning too fast to see: only what is there all the way round stays solid, the rest belongs to the blurred volume (spin.js)
  vec3 d = vObj - uFrame * vTn * uSweepBox.x * 0.025 - uSpinAt; float deep = dot(d, uSpinAxis), r = length(d - uSpinAxis * deep);
  float there = texture2D(uSweep, vec2(r / uSweepBox.x, (deep - uSweepBox.y) / uSweepBox.z)).g;
  // what is left of the solid thing lies over what is behind it like thin film; look.js draws it after everything that stands still
  gKeep = mix(1.0, smoothstep(0.80, 0.95, there), uBlur);
  if (gKeep < 0.02) discard;
}
int look = int(vFlags.x + 0.5);
Surf surf;
surface(look, int(vFlags.z + 0.5), vFlags.y > 127.0, vTint, surf);
{
  // a small bevel on every outward edge, never thinner than a pixel so that edges catch the light from afar as well
  float mm = max(length(gPX), length(gPY)), width = clamp(mm * 2.1, 0.55, 3.2), near = min(vEdge.x, min(vEdge.y, vEdge.z));
  if (near < width) {
    vec3 bevel = vEdge.x <= near ? vE0 : (vEdge.y <= near ? vE1 : vE2);
    normal = normalize(mix(normal, normalize(bevel), 0.92 * mix(1.0, 0.42, smoothstep(0.18, 0.9, mm)) * (1.0 - smoothstep(0.10 * width, width, near))));
  }
}
vec3 nonPerturbedNormal = normal;
vec3 smoothNormal = normal;
{
  vec3 slope = normalMatrix * (uFrame * surf.slope);
  slope -= normal * dot(slope, normal);
  normal = normalize(normal - slope * faceDirection);
}
#ifdef USE_CLEARCOAT
  vec3 clearcoatNormal = smoothNormal;
#endif
`;

const PHYSICAL = /* glsl */`
PhysicalMaterial material;
material.diffuseColor = surf.albedo;
material.metalness = surf.metal;
material.diffuseContribution = surf.albedo * (1.0 - surf.metal);
vec3 dxy = max(abs(dFdx(nonPerturbedNormal)), abs(dFdy(nonPerturbedNormal)));
float geometryRoughness = min(max(max(dxy.x, dxy.y), dxy.z), 0.35);
material.roughness = min(max(surf.rough, 0.05) + geometryRoughness, 1.0);
material.ior = 1.5;
material.specularF90 = 1.0;
material.specularColor = vec3(0.04);
material.specularColorBlended = mix(material.specularColor, surf.albedo, surf.metal);
#ifdef USE_CLEARCOAT
  material.clearcoat = surf.coat;
  material.clearcoatRoughness = min(max(surf.coatRough, 0.045) + geometryRoughness, 1.0);
  material.clearcoatF0 = vec3(0.04);
  material.clearcoatF90 = 1.0;
#endif
{
  vec3 along = normalMatrix * (uFrame * surf.grain);
  along -= normal * dot(along, normal);
  float size = length(along);
  material.anisotropy = size > 0.05 ? surf.aniso : 0.0;
  along = size > 0.05 ? along / size : normalize(cross(normal, vec3(0.31, 0.95, 0.07)));
  material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
  material.anisotropyT = along;
  material.anisotropyB = cross(normal, along);
}
`;

// Light that comes through waxy or thin plastic from behind.
const GLOW = /* glsl */`
#if defined( USE_ENVMAP )
if (surf.glow > 0.0) reflectedLight.indirectDiffuse += surf.glow * 0.32 * BRDF_Lambert(surf.albedo) * getIBLIrradiance(-normal);
#endif
totalEmissiveRadiance += surf.emit;
`;

const uniforms = () => {
  const t = surfaceTextures();
  return {
    tNoise: { value: t.noise }, tScratch: { value: t.scratch }, tSlope: { value: t.slope },
    uFrame: { value: new Matrix3() }, uOrigin: { value: new Vector3() }, uSeed: { value: new Vector3() }, uDims: { value: new Vector2(100, 10) },
    uRound: { value: 0 }, uWear: { value: 0.08 }, uHot: { value: 0 }, uBurnt: { value: 0 }, uGloss: { value: 0 }, uTime: { value: 0 },
    uHits: { value: Array.from({ length: HITS }, () => new Vector4()) }, uHitDir: { value: Array.from({ length: HITS }, () => new Vector4()) }, uHitCount: { value: 0 },
    tWear: { value: null }, tStain: { value: null }, uTile: { value: Array.from({ length: 6 }, () => new Vector4()) }, uWorn: { value: 0 }, uWearStep: { value: 1 / 4096 }, uDirt: { value: new Vector4() },      // written by fight/wear.js
    uTyre: { value: 0 }, uBlur: { value: 0 }, uSweep: { value: null }, uSpinAt: { value: new Vector3() }, uSpinAxis: { value: new Vector3(0, 1, 0) }, uSweepBox: { value: new Vector3(1, 0, 1) },
  };
};

function install(material, own, extra) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERTEX_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <envmap_common_pars_fragment>', FRAGMENT_HEAD + SURFACE + '#include <envmap_common_pars_fragment>')
      .replace('#include <normal_fragment_begin>', NORMAL)
      .replace('#include <normal_fragment_maps>', '').replace('#include <clearcoat_normal_fragment_begin>', '').replace('#include <clearcoat_normal_fragment_maps>', '')
      .replace('#include <lights_physical_fragment>', PHYSICAL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + GLOW);
    if (extra) extra(shader); else shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = gKeep;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'kerf-' + (extra ? 'clear' : 'solid') + (material.clearcoat > 0 ? '-coat' : '');
}

// `frame` comes from frameOf() in skin.js. material.userData.u holds the uniforms.
export function solidMaterial(frame, { seed = 0, quality = 'high', gloss = 0 } = {}) {
  const material = new MeshPhysicalMaterial({ clearcoat: quality === 'low' ? 0 : 1, side: FrontSide, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor, blendEquationAlpha: MaxEquation }), u = uniforms();        // alpha also marks what is not the hall, so it never gets less
  place(u, frame, seed);
  u.uGloss.value = gloss;
  install(material, u);
  material.userData.u = u;
  return material;
}

function place(u, frame, seed) {
  if (!frame) return;
  u.uFrame.value.copy(frame.matrix); u.uOrigin.value.copy(frame.origin); u.uDims.value.set(frame.radius, frame.half); u.uRound.value = frame.round ? 1 : 0;
  u.uSeed.value.set((seed * 37.7) % 500, (seed * 91.3) % 500, (seed * 13.1) % 500);
}

// Clear polycarbonate: almost nothing face on, bright along its cut edges, scratched where it has been hit.
// `clean`: 0 a sheet of polycarbonate as it is cut and handled, 1 a car's window: glass has no milky edge and takes no scratches
export function clearMaterial(frame, { seed = 0, tint = null, clean = 0 } = {}) {
  const material = new MeshPhysicalMaterial({ transparent: true, side: clean ? FrontSide : DoubleSide, clearcoat: 0, depthWrite: false }), u = uniforms();
  place(u, frame, seed);
  u.uTintClear = { value: new Color(tint ?? '#dfeef2') }; u.uClean = { value: clean };
  install(material, u, (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('struct Surf', 'uniform vec3 uTintClear; uniform float uClean;\nstruct Surf')
      .replace('Surf surf;\nsurface(look, int(vFlags.z + 0.5), vFlags.y > 127.0, vTint, surf);', CLEAR)
      .replace('#include <opaque_fragment>', 'diffuseColor.a = clearAlpha;\n#include <opaque_fragment>');
  });
  material.userData.u = u;
  return material;
}

const CLEAR = /* glsl */`
Surf surf;
surface(${AT.abs}, 0, false, vec3(1.0), surf);
float clearAlpha;
{
  vec3 A = abs(normalize(vTn)); float side = (uRound > 0.5) ? 0.0 : 1.0 - smoothstep(0.35, 0.6, A.z);
  vec4 marks = tri(tScratch, 1.0 / 150.0), cloud = tri(tNoise, 1.0 / 170.0);
  bool fresh = vFlags.y > 127.0;
  float edge = min(vEdge.x, min(vEdge.y, vEdge.z)), cut = vCut.x;
  float white = max(side, max(1.0 - smoothstep(0.3, 1.1, edge), 0.8 * (1.0 - smoothstep(0.0, 9.0 * (0.4 + cloud.r), cut))));
  float hurt = 0.0;
  for (int k = 0; k < ${HITS}; k++) { if (k >= uHitCount) break; float q = length(vTp - uHits[k].xyz) / uHits[k].w; hurt = max(hurt, (1.0 - smoothstep(0.2, 1.0, q)) * smoothstep(0.35, 0.6, marks.a * 0.5 + cloud.g * 0.6)); }
  hurt = max(hurt, smoothstep(0.05, 0.55, gWear.r));
  float scuff = smoothstep(0.25, 0.8, marks.g) * 0.35 + smoothstep(0.3, 0.8, marks.b) * 0.4;
  if (fresh) white = 1.0;
  white *= 1.0 - uClean; scuff *= 1.0 - 0.85 * uClean;
  surf.albedo = mix(uTintClear, vec3(0.80, 0.93, 0.95), white); surf.metal = 0.0; surf.coat = 0.0; surf.aniso = 0.0; surf.emit = vec3(0.0); surf.glow = 0.8 * white;
  surf.rough = mix(0.07, 0.42, max(white, max(scuff, hurt)));
  surf.slope = vec3(0.0);
  float facing = abs(dot(normalize(vNormal), normalize(vViewPosition))), rim = pow(1.0 - facing, 4.0);
  clearAlpha = clamp(0.10 - 0.02 * uClean + 0.50 * rim + 0.42 * white + 0.30 * scuff + 0.55 * hurt, 0.0, 0.95);
  surf.slope = gWearSlope; if (gStain.a > 0.004) { vec3 on = gStain.rgb / gStain.a; surf.albedo = mix(surf.albedo, on * on, gStain.a); clearAlpha = max(clearAlpha, gStain.a * 0.92); surf.rough = mix(surf.rough, 0.6, gStain.a); }
  if (uBurnt > 0.0) { surf.albedo = mix(surf.albedo, vec3(0.05, 0.045, 0.04), uBurnt * 0.8); clearAlpha = mix(clearAlpha, 0.85, uBurnt * cloud.r); }
}
`;
