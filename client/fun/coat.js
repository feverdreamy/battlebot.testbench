// Paint jobs and wraps: a second skin over the whole of an item, with the item's own geometry. Where a hit has scraped the item or
// a saw has
// opened it, the coat is gone and what is under it shows. So a candy lid that lost a corner is bare metal there, as it should be.
//   coatOver(item, look)  → Mesh, to hang under item.node        .retake(item)  after the item got another geometry
//   COATS[use]            number of its recipe in the shader below
import { Color, DoubleSide, FrontSide, Mesh, MeshPhysicalMaterial } from 'three';
import { surfaceTextures } from '../look/textures.js';

export const COATS = {
  metallic: 1, candy: 2, pearl: 3, 'flip-flop': 4, 'big-flake': 5, matte: 6, gloss: 7, crackle: 8, 'glow-paint': 9,
  'chrome-wrap': 10, 'carbon-wrap': 11, 'wood-grain': 12, 'rust-look': 13, 'holo-wrap': 14
};
const CLEAR = { matte: 0, 'rust-look': 0, 'chrome-wrap': 0.2, 'glow-paint': 0.3, 'holo-wrap': 0.6, crackle: 0.5 };

const HEAD = /* glsl */`
uniform mat3 uFrame, normalMatrix;
uniform vec3 uOrigin;
uniform vec4 uHits[8], uHitDir[8];
uniform int uHitCount;
uniform float uBurnt, uBlur, uPart, uGlow, uDone;
uniform sampler2D uSweep, tNoise, tScratch, tSlope;
uniform vec3 uSpinAt, uSpinAxis, uSweepBox, uTwo, uThree;
varying vec3 vObj, vTn, vTp;
varying float vFresh;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 gTilt = vec3(0.0), gLight = vec3(0.0); float gRough = 0.3, gMetal = 0.0, gThin = 1.0, gCover = 1.0;
vec2 onFace() { vec3 a = abs(vTn); return a.z > a.x && a.z > a.y ? vTp.xy : a.x > a.y ? vTp.yz : vTp.xz; }
vec3 across() { return abs(vTn.z) > 0.7 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vTn, vec3(0.0, 0.0, 1.0))); }
`;
const RECIPE = /* glsl */`
{
  // gone with what was scraped, cut or torn off
  if (vFresh > 0.5) discard;
  vec4 cloud =
    texture2D(tNoise, onFace() / 47.0), close = texture2D(tNoise, onFace() / 13.0), marks = texture2D(tScratch, onFace() / 90.0);
  // it is only just being sprayed on: more and more spots of it, until they meet
  if (uDone < 1.0 && cloud.r * 0.4 + close.g * 0.1 + h1(floor(onFace() / 0.6)) * 0.5 > uDone * 0.98) discard;
  float bare = smoothstep(0.80, 0.90, marks.g + marks.b * 0.7);
  for (int k = 0; k < 8; k++) {
    if (k >= uHitCount) break;
    vec3 d = vTp - uHits[k].xyz, way = uHitDir[k].xyz;
    float run = dot(d, way), q = length(vec2(run / 2.4, length(d - way * run))) / uHits[k].w;
    if (q < 1.0)
      bare = max(bare, (1.0 - smoothstep(0.35, 1.0, q)) * smoothstep(0.36, 0.58, close.g * 0.7 + marks.r * 0.4 + 0.45 * (1.0 - q)));
  }
  if (bare > 0.5) discard;
  if (uBlur > 0.0) {
    vec3 d = vObj - uSpinAt;
    float deep = dot(d, uSpinAxis), r = length(d - uSpinAxis * deep);
    gThin = mix(
      1.0, smoothstep(0.80, 0.95, texture2D(uSweep, vec2(r * 0.985 / uSweepBox.x, (deep - uSweepBox.y) / uSweepBox.z)).g), uBlur
    );
    if (gThin < 0.02) discard;
  }
  vec2 m = onFace();
  vec3 one = diffuseColor.rgb, eye = normalize(vViewPosition), face = normalize(vNormal);
  float graze = 1.0 - saturate(dot(eye, face)), mm = max(length(dFdx(vTp)), length(dFdy(vTp)));
  #if COAT == 1 || COAT == 2 || COAT == 5
    float each = COAT == 5 ? 1.5 : 0.28, near = 1.0 - smoothstep(0.25, 0.7, mm / each);
    vec2 cell = floor(m / each);
    float a = h1(cell), b = h1(cell + 41.0);
    gTilt = (vec3(a, b, 0.5) - 0.5) * (COAT == 5 ? 0.85 : 0.4) * near * (0.4 + uPart);
    gMetal = COAT == 1 ? 0.72 : 1.0;
    gRough = COAT == 5 ? mix(0.36, 0.16, near) : mix(0.4, 0.3, near);
    one *= COAT == 2 ? mix(vec3(1.25), vec3(0.55, 0.5, 0.5), pow(graze, 1.4)) : vec3(0.85 + 0.35 * a * near);
  #elif COAT == 3
    one = mix(one, uTwo, smoothstep(0.15, 0.75, graze) * 0.8);
    gRough = 0.32;
    gMetal = 0.25;
    gTilt = (vec3(h1(floor(m / 0.3)), h1(floor(m / 0.3) + 9.0), 0.5) - 0.5) * 0.12 * (1.0 - smoothstep(0.2, 0.6, mm / 0.3));
  #elif COAT == 4
    float s = saturate(graze * 1.25);
    one = s < 0.5 ? mix(one, uTwo, smoothstep(0.08, 0.5, s)) : mix(uTwo, uThree, smoothstep(0.5, 0.95, s));
    gMetal = 0.85;
    gRough = 0.3;
  #elif COAT == 6
    gRough = 0.92; one *= 0.95 + 0.1 * cloud.r;
  #elif COAT == 7
    gRough = 0.38;
  #elif COAT == 8
    // the skin tears into islands. Two rounds of cells: large tears, small ones inside
    vec2 q = m / uPart + (cloud.rg - 0.5) * 1.6, i = floor(q), f = fract(q);
    float d1 = 9.0, d2 = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)), p = g + vec2(h1(i + g), h1(i + g + 17.0)) - f;
      float d = dot(p, p);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    float gap = sqrt(d2) - sqrt(d1), tear = 1.0 - smoothstep(0.05, 0.05 + 0.10 + mm / uPart, gap);
    one = mix(one, uTwo, tear);
    gRough = mix(0.5, 0.7, tear);
    gTilt = vec3(dFdx(gap), dFdy(gap), 0.0) * 1.5 * (1.0 - tear);
  #elif COAT == 9
    gRough = 0.6; gLight = one * uGlow;
  #elif COAT == 10
    gMetal = 1.0; gRough = 0.07; gTilt = (texture2D(tSlope, m / 60.0).xyz - 0.5) * 0.035;
  #elif COAT == 11
    vec2 q = m / 2.0, cell = floor(q), f = fract(q) - 0.5;
    float warp = mod(cell.x - cell.y, 4.0) < 2.0 ? 1.0 : 0.0, v = 1.0 - smoothstep(0.3, 0.8, mm / 1.6);
    one = mix(one * 0.8, one * (0.55 + 1.4 * warp), v);
    gMetal = 0.55;
    gRough = mix(0.45, 0.34, warp);
    gTilt = vec3(f.x * warp, f.y * (1.0 - warp), 0.0) * 0.5 * v;
  #elif COAT == 12
    float long_ = m.x, w = m.y + (
      texture2D(tNoise, vec2(long_ / 420.0, m.y / 90.0)).r - 0.5
    ) * 26.0, ring = 0.5 + 0.5 * sin(w * 1.15 + cloud.g * 3.0), pore = smoothstep(
      0.62, 0.9, texture2D(tScratch, vec2(long_ / 240.0, m.y / 9.0)).r
    );
    one = mix(one, uTwo, ring * ring * 0.55 + pore * 0.45);
    gRough = 0.42;
  #elif COAT == 13
    float eaten = smoothstep(1.0 - uPart, 1.08 - uPart * 0.72, cloud.r * 0.62 + close.g * 0.42), spot = close.r;
    // where it ends the edge is as fine as a pixel: the samples of that pixel are shared out (alphaToCoverage below)
    float eats = eaten - 0.28 - 0.25 * marks.r, fine = max(0.03, fwidth(eats));
    gCover = smoothstep(-fine, fine, eats);
    if (gCover < 0.05) discard;
    one = mix(one * 0.4, mix(one, uTwo, spot * 0.8), smoothstep(0.3, 1.0, eaten));
    gRough = 0.95;
    gTilt = (texture2D(tSlope, m / 9.0).xyz - 0.5) * 0.9;
  #elif COAT == 14
    vec2 cell = floor(m / 5.0);
    float slant = h1(cell) * 6.28, wave = dot(
      eye.xy, vec2(cos(slant), sin(slant))
    ) * 2.2 + graze * 1.8 + dot(m, vec2(0.004, 0.006));
    one = mix(one, 0.5 + 0.5 * cos(6.283 * (wave + vec3(0.0, 0.33, 0.67))), 0.62);
    gMetal = 1.0;
    gRough = 0.2;
    gTilt = vec3(cos(slant), sin(slant), 0.0) * 0.07;
  #endif
  if (uBurnt > 0.0) {
    float soot = smoothstep(1.0 - uBurnt * 1.25, 1.15 - uBurnt * 0.9, cloud.r * 0.65 + close.g * 0.35);
    one = mix(one, vec3(0.012), soot * 0.95);
    gMetal *= 1.0 - soot;
    gRough = mix(gRough, 0.92, soot);
    gLight *= 1.0 - soot;
  }
  diffuseColor.rgb = one;
}`;

export function coatOver(item, look) {
  const [one, two, three] = [0, 1, 2].map((k) => new Color(look.colours[k] ?? look.colours[0] ?? '#888888')), t = surfaceTextures(),
    u = item.u, clear = CLEAR[look.use] ?? 1;
  const material = new MeshPhysicalMaterial(
    {
      color: one, side: FrontSide, clearcoat: clear, clearcoatRoughness: look.use === 'carbon-wrap' ? 0.12 : 0.035,
        // over the item, but under what is printed on it: with a larger factor the coat swallows prints that are seen at a low angle
        polygonOffset: true, polygonOffsetFactor: -0.08, polygonOffsetUnits: -8
    }
  );
  material.defines = { ...material.defines, COAT: COATS[look.use] ?? 7 };
  if (look.use === 'rust-look') material.alphaToCoverage = true;
  const own = {
    uPart: { value: Number(look.takes?.flake ?? look.takes?.each ?? look.takes?.much ?? 0.5) }, uGlow: { value: 0.35 }, uDone: { value: 1 },
    uTwo: { value: two }, uThree: { value: three }, tNoise: { value: t.noise }, tScratch: { value: t.scratch },
    tSlope: { value: t.slope }
  };
  for (
    const name of [
      'uFrame', 'uOrigin', 'uHits', 'uHitDir', 'uHitCount', 'uBurnt', 'uBlur', 'uSweep', 'uSpinAt', 'uSpinAxis', 'uSweepBox'
    ]
  )
    own[name] = u[name];
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nattribute vec4 aFlags; uniform mat3 uFrame; uniform vec3 uOrigin; varying vec3 vObj, vTn, vTp; varying float vFresh;'
    ).replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvObj = position; vTp = (position * 1000.0 - uOrigin) * uFrame; vTn = normal * uFrame; vFresh = aFlags.y > 127.0 ? 1.0 : 0.0;'
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>', '#include <common>\n' + HEAD.replace(', normalMatrix;', ';')
    ).replace('#include <color_fragment>', '#include <color_fragment>\n' + RECIPE)
      .replace(
        '#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;'
      ).replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        'normal = normalize(normal + gTilt.x * normalize(dFdx(vViewPosition)) + gTilt.y * normalize(dFdy(vViewPosition)));'
      ).replace(
        '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLight;'
      ).replace('#include <opaque_fragment>', 'diffuseColor.a = gThin * gCover;\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `kerf-coat-${look.use}`; material.name = `coat ${look.use}`;
  // paint on a clear lid makes it a solid one
  const mesh = new Mesh(item.node.geometry, material); mesh.renderOrder = 0.5; mesh.castShadow = item.clear;
  if (item.clear) material.side = DoubleSide; mesh.receiveShadow = true; mesh.userData.coat = { ...own, one }; return mesh;
}
