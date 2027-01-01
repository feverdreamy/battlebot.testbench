// Hashing and noise alone, for shaders that have everything else from somewhere (finish.js)
export const WORDS = /* glsl */`
float sat(float x) { return clamp(x, 0., 1.); }
vec3 sat3(vec3 x) { return clamp(x, 0., 1.); }
uvec3 pcg(uvec3 v) {
  v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
vec3 h3(ivec3 p) { return vec3(pcg(uvec3(p + ivec3(32768)))) * (1. / 4294967295.); }
vec3 h32(vec2 p, int s) { return h3(ivec3(ivec2(floor(p)), s)); }
float h1(vec2 p) { return h32(p, 7).x; }
float vn(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
}
`;

// The words every crew shader shares: hashing, noise, what the hall looks like in a reflection, and whether the key lamp
// reaches a point. Everything is in the frame of the scene: metres, Z up (uUp says which way that is).
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp samplerCube; precision highp sampler2DShadow;
#define PI 3.14159265
uniform float uTime, uSkyLod;
uniform vec3 uEye, uUp;
uniform vec3 uSunDir, uSunCol;           // the key lamp: the way to it, and how bright it is
uniform samplerCube uSky;                // the hall as it is seen in something shiny

${WORDS}vec3 spectrum(float t) { return .5 + .5 * cos(6.28318 * (t + vec3(0., .33, .67))); }
vec3 skyAt(vec3 d, float lod) { return textureLod(uSky, d, lod).rgb; }
vec3 irradiance(vec3 n) { return textureLod(uSky, n, uSkyLod - 1.6).rgb * .55 + textureLod(uSky, n, uSkyLod - .4).rgb * .45; }
`;

// How much of the key lamp gets to P. Its shadow map is the one three.js keeps for that lamp (PCFShadowMap: compared in hardware).
export const SHADOW = /* glsl */`
uniform sampler2DShadow uShadowMap;
uniform mat4 uShadowMat;
uniform float uShadowOn, uShade, uNight, uSoft;
uniform vec3 uGround_;
float shadowAt(vec3 P) {
  if (uShadowOn < .5) return 1.;
  vec4 q = uShadowMat * vec4(P, 1.); vec3 u = q.xyz / q.w;
  if (q.w <= 0. || u.x < .002 || u.y < .002 || u.x > .998 || u.y > .998 || u.z > 1.) return 1.;
  float s = 0., a = h1(gl_FragCoord.xy) * 6.283; vec2 tx = uSoft / vec2(textureSize(uShadowMap, 0));
  for (int i = 0; i < 6; i++) { float r = sqrt((float(i) + .5) / 6.) * 2.2, t = a + float(i) * 2.399; s += texture(uShadowMap, vec3(u.xy + vec2(cos(t), sin(t)) * r * tx, u.z - .0006)); }
  return s / 6.;
}
`;

// The last lines of every fragment shader: the same tone mapping and colour space as everything else in the picture
export const OUT = /* glsl */`
#define gl_FragColor o_
#include <tonemapping_fragment>
#include <colorspace_fragment>
#undef gl_FragColor
`;
