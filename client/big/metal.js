// What bent metal looks like. Takes the material that a part has anyway (look/surface.js) and lets it follow the deformer: the place and
// the light on every corner come from bend.js, paint cracks off where the skin was stretched, a tear has a ragged bright rim.
//
//   bendable(material, own, at, skin, torn, loose)     own: { uBig: { value: texture } } shared by a machine, at: { value: texel where this part's numbers begin },
//                                                      skin: slot.u from skins.js, where its corners are now
//   bendableDepth(skin)                                the same for its shadow
import { DoubleSide, MeshDepthMaterial, RGBADepthPacking } from 'three';
import { TEAR } from './bendgl.js';
import { LEAN, LOOKUP, PLACE } from './skins.js';

const HEAD = `
#include <common>
attribute float aSide;
${LOOKUP}
`;
const NORMALS = `${PLACE}${LEAN}
vBig = vec4(bigPlace.w, aSide, position.xy * 1000.0); vBigZ = position.z * 1000.0;
`;

const swap = (text, a, b) => { if (!text.includes(a)) { console.error('big/metal.js: not in the shader any more:', a.slice(0, 60)); return text; } return text.replace(a, () => b); };

// Paint gives up at about four parts in a hundred, mill scale at one. What comes off comes off in flakes with straight edges, not in a
// gradient: the skin is cut into chips of a few millimetres, each holds on a little longer or lets go a little earlier than the next. Just
// before that it is crazed: fine lines between the chips.
const CHIPS = /* glsl */`
vec3 chipHash(vec3 p) { uvec3 q = uvec3(ivec3(p) + 4096) * uvec3(1597334677u, 3812015801u, 2798796415u); uint n = (q.x ^ q.y ^ q.z); return vec3(uvec3(n * 1597334677u, n * 3812015801u, n * 2798796415u) >> 8) / 16777215.0; }
// x: how long this chip holds on (0..1), y: how far it is to its edge
vec2 chips(vec3 p) {
  vec3 c = floor(p), f = p - c, go = step(0.5, f) * 2.0 - 1.0; float d1 = 9.0, d2 = 9.0, hold = 0.0;
  for (int k = 0; k < 8; k++) { vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)) * go, h = chipHash(c + o), r = o + 0.15 + 0.7 * h - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; hold = fract(h.x * 7.1 + h.y * 3.7 + h.z); } else if (d < d2) d2 = d; }
  return vec2(hold, sqrt(d2) - sqrt(d1));
}
`;
const WORN = /* glsl */`
{
  float st = max(vBig.x, 0.0), torn = 0.0; vec3 bigAt = vec3(vBig.zw, vBigZ);
  if (uBigLoose > 0.0) surf.slope += (tri(tNoise, 1.0 / 910.0).rgb - 0.5) * uBigLoose + (tri(tNoise, 1.0 / 330.0).gbr - 0.5) * uBigLoose * 0.45;
  if (uBigTorn > 0.5) {
    float rag = bigTorn(bigAt);
    if (vBig.y < -0.5 && rag > -0.25) discard;
    if (vBig.y > 0.5 && rag < 0.25) discard;
    torn = 1.0 - smoothstep(1.0, 9.0, abs(rag)); st = max(st, 0.16 * (1.0 - smoothstep(2.0, 16.0, abs(rag))));
  }
  if (st > 0.004 || torn > 0.0) {
    int pt = int(vFlags.z + 0.5); vec3 metal = metalColour(look);
    float a = tri(tNoise, 1.0 / 19.0).g, b = tri(tNoise, 1.0 / 57.0).r, mmp = max(length(gPX), length(gPY));
    if (metallic(look)) {
      bool paint = pt == 1; float ask = paint ? 0.05 : 0.016, much = st / ask * (0.55 + 0.75 * b + 0.25 * a);
      if (paint) much /= 1.0 + much * mix(0.10, 1.30, smoothstep(0.34, 0.60, tri(tNoise, 1.0 / 210.0).r));      // it does not let go everywhere: here a whole flake, a hand further only cracks
      vec3 wob = (tri(tNoise, 1.0 / 23.0).rgb - 0.5) * 2.4; float wide = paint ? 7.0 : 4.5;
      vec2 big1 = chips((bigAt + wob) / wide), small = chips((bigAt + wob) / (wide * 0.37) + 31.0);
      float over = much - 0.62 - 0.62 * (0.7 * big1.x + 0.3 * small.x), far = clamp(mmp / wide * 1.4, 0.0, 1.0);
      over = mix(over, much - 1.0, far);
      float soft = mix(0.02, 0.35, far), bare = smoothstep(-soft, soft, over), edge = mix(clamp(1.0 - big1.y * wide / (0.35 + mmp), 0.0, 1.0), 0.0, far);
      float craze = paint ? edge * smoothstep(0.35, 0.8, much) * (1.0 - bare) : 0.0, rim = paint ? smoothstep(-0.13, -0.05, over) * (1.0 - bare) * (1.0 - far) : 0.0;
      bare = max(bare, torn * smoothstep(0.2, 0.5, torn + a * 0.5));
      surf.albedo = mix(surf.albedo, vec3(0.33, 0.335, 0.33), rim * 0.55); surf.albedo *= 1.0 - 0.75 * craze; surf.coat *= 1.0 - max(bare, max(rim, craze));
      float dull = paint ? 0.36 : 0.44;
      surf.albedo = mix(surf.albedo, metal * (0.70 + 0.2 * a), bare); surf.metal = mix(surf.metal, 1.0, bare); surf.rough = mix(surf.rough, dull + 0.16 * b, bare);
      surf.slope += (tri(tNoise, 1.0 / 9.0).rgb - 0.5) * bare * min(st * 1.6, 0.16);
      surf.aniso *= 1.0 - 0.5 * bare;
    } else { float pale = smoothstep(0.03, 0.12, st * (0.6 + 0.8 * a)); surf.albedo = mix(surf.albedo, surf.albedo * 0.6 + 0.30, pale * 0.75); surf.rough = mix(surf.rough, 0.75, pale); surf.coat *= 1.0 - pale; }
    if (torn > 0.0 && !gl_FrontFacing) { surf.albedo = metal * 0.7; surf.metal = 1.0; surf.rough = 0.45; surf.coat = 0.0; }
  }
}
`;

export function bendable(material, own, at, skin, torn, loose = { value: 0 }) {
  if (material.userData.bends) return material;
  material.userData.bends = true;
  const before = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, own, skin, { uBigAt: at, uBigTorn: torn, uBigLoose: loose });
    let v = shader.vertexShader, f = shader.fragmentShader;
    v = swap(v, '#include <common>', HEAD + '\nvarying vec4 vBig; varying float vBigZ;\n');
    v = swap(v, '#include <beginnormal_vertex>', NORMALS + '\nvec3 objectNormal = bigN;');
    v = swap(v, '#include <begin_vertex>', 'vec3 transformed = bigPlace.xyz * 0.001;');
    v = swap(v, 'vE0 = bend * aE0; vE1 = bend * aE1; vE2 = bend * aE2;', 'bend = bend * bigTurnM; vE0 = bend * aE0; vE1 = bend * aE1; vE2 = bend * aE2;');
    f = swap(f, '#include <common>', '#include <common>\n' + TEAR + '\nvarying vec4 vBig; varying float vBigZ; uniform float uBigTorn, uBigLoose;\n' + CHIPS);
    if (f.includes('surface(look, int(vFlags.z')) f = swap(f, 'surface(look, int(vFlags.z + 0.5), vFlags.y > 127.0, vTint, surf);', 'surface(look, int(vFlags.z + 0.5), vFlags.y > 127.0, vTint, surf);\n' + WORN);
    shader.vertexShader = v; shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => key.call(material) + '-bent';
  return material;
}

export function bendableDepth(skin) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skin);
    shader.vertexShader = swap(swap(shader.vertexShader, '#include <common>', HEAD), '#include <begin_vertex>', PLACE + 'vec3 transformed = bigPlace.xyz * 0.001;');
  };
  m.customProgramCacheKey = () => 'bent-depth';
  return m;
}
