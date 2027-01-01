// Works out the light of the set on the graphics card: rays through a tree of boxes, one light map point per pixel.
// Three steps: what lamps, sun and sky do directly; what surfaces throw at each other, three times over; probes for moving things.
const TREE = 4096;

const RAYS = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tNodes, tTris, tCorner, tLight; uniform int uLamps, uPortals; uniform vec4 uLampA[72], uLampB[72], uPortal[32];
uniform vec3 uSunD, uSunC, uSpotAt, uSpotD, uSpotC, uSkyLow, uSkyHigh; uniform vec4 uSpot; uniform float uSunSize; uniform int uSalt, uRays;
const float PI = 3.14159265359;
ivec2 cell(int k) { return ivec2(k & ${TREE - 1}, k >> 12); }
struct Hit { float t; int k; float u, v; bool back; };

float enter(vec3 lo, vec3 hi, vec3 o, vec3 i, float far) {
  vec3 a = (lo - o) * i, b = (hi - o) * i, n = min(a, b), f = max(a, b);
  float x = max(max(n.x, n.y), max(n.z, 0.)), y = min(min(f.x, f.y), min(f.z, far)); return x <= y ? x : -1.;
}

void leaf(int first, int count, vec3 o, vec3 d, inout Hit h) {
  for (int k = first; k < first + count; k++) {
    vec3 p = texelFetch(tTris, cell(k * 3), 0).xyz, a = texelFetch(tTris, cell(k * 3 + 1), 0).xyz, b = texelFetch(tTris, cell(k * 3 + 2), 0).xyz, q = cross(d, b);
    float det = dot(a, q);
    if (abs(det) < 1e-14) continue;
    vec3 s = o - p; float u = dot(s, q) / det; if (u < 0. || u > 1.) continue;
    vec3 r = cross(s, a); float v = dot(d, r) / det, t = dot(b, r) / det;
    if (v < 0. || u + v > 1. || t < 1e-5 || t >= h.t) continue;
    h = Hit(t, k, u, v, det < 0.);
  }
}

bool trace(vec3 o, vec3 d, float far, bool any, out Hit h) {
  h = Hit(far, -1, 0., 0., false); d = mix(d, vec3(1e-7), lessThan(abs(d), vec3(1e-7)));
  vec3 i = 1. / d; int stack[40], top = 0, node = 0;
  for (int guard = 0; guard < 1500; guard++) {
    vec4 a = texelFetch(tNodes, cell(node * 4), 0), b = texelFetch(tNodes, cell(node * 4 + 1), 0), c = texelFetch(tNodes, cell(node * 4 + 2), 0), e = texelFetch(tNodes, cell(node * 4 + 3), 0);
    float x = enter(a.xyz, b.xyz, o, i, h.t), y = enter(c.xyz, e.xyz, o, i, h.t); int next = -1;
    if (x >= 0. && b.w > 0.) { leaf(int(a.w), int(b.w), o, d, h); x = -1.; }
    if (y >= 0. && e.w > 0.) { leaf(int(c.w), int(e.w), o, d, h); y = -1.; }
    if (any && h.k >= 0) return true;
    if (x >= 0. && y >= 0.) {
      bool near = x <= y; next = int(near ? a.w : c.w); if (top < 40) stack[top++] = int(near ? c.w : a.w);
    } else if (x >= 0.) next = int(a.w);
    else if (y >= 0.) next = int(c.w);
    if (next < 0) { if (top == 0) break; next = stack[--top]; }
    node = next;
  }
  return h.k >= 0;
}

vec3 thrown(Hit h) {                                         // what the place that was hit sends out
  vec4 a = texelFetch(tCorner, cell(h.k * 3), 0), b = texelFetch(tCorner, cell(h.k * 3 + 1), 0), c = texelFetch(tCorner, cell(h.k * 3 + 2), 0);
  return texelFetch(tLight, ivec2(a.xy * (1. - h.u - h.v) + b.xy * h.u + c.xy * h.v), 0).rgb * vec3(a.z, b.z, c.z);
}

vec3 sky(vec3 d) { return mix(uSkyLow, uSkyHigh, clamp(d.z * 1.3, 0., 1.)); }
uint mixed(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
vec2 seed(uint k) { uint a = mixed(k * 7919u + uint(uSalt) * 104729u + 1u); return vec2(float(a), float(mixed(a + 77u))) / 4294967296.; }
vec2 even(vec2 s, int k) { return fract(s + float(k) * vec2(.7548776662466927, .5698402909980532)); }
void frame(vec3 n, out vec3 x, out vec3 y) { x = normalize(cross(abs(n.z) < .9 ? vec3(0, 0, 1) : vec3(1, 0, 0), n)); y = cross(n, x); }

float seen(vec3 p, vec3 to, float size) { float l = length(to); Hit h; return trace(p, to / l, l - size, true, h) ? 0. : 1.; }
float window(vec3 p, vec3 d) {                             // how strong the light box or window is that one sees there
  for (int q = 0; q < uPortals; q++) {
    vec3 a = uPortal[q * 4].xyz, u = uPortal[q * 4 + 1].xyz, v = uPortal[q * 4 + 2].xyz, n = uPortal[q * 4 + 3].xyz;
    float down = dot(d, n); if (down >= 0.) continue;
    float t = dot(a - p, n) / down; vec3 w = p + d * t - a;
    float s = dot(w, u) / dot(u, u), r = dot(w, v) / dot(v, v);
    if (t > 0. && s > -.02 && s < 1.02 && r > -.02 && r < 1.02) return uPortal[q * 4].w;
  }
  return 0.;
}`;

const DIRECT = RAYS + /* glsl */`
uniform sampler2D tPlace, tNormal; layout(location = 0) out vec4 kept; layout(location = 1) out vec4 all;
vec3 bulb(vec3 p, vec3 n, vec3 at, float r, vec3 light, int rays, vec2 s) {
  vec3 sum = vec3(0); if (max(light.x, max(light.y, light.z)) / dot(at - p, at - p) < .003) return sum;
  for (int k = 0; k < rays; k++) {
    vec2 e = even(s, k); float z = e.x * 2. - 1., a = e.y * 2. * PI;
    vec3 to = at + vec3(cos(a) * sqrt(1. - z * z), sin(a) * sqrt(1. - z * z), z) * r - p;
    float c = dot(normalize(to), n);
    if (c > 0.) sum += light * c * seen(p, to, r * 1.2) / max(dot(to, to), .0025);
  }
  return sum / float(rays);
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); vec4 g = texelFetch(tNormal, at, 0); if (g.w < .5) discard;
  vec3 n = g.xyz, p = texelFetch(tPlace, at, 0).xyz + n * .0012, x, y; vec2 s = seed(uint(at.y * 8192 + at.x)); vec3 stay = vec3(0), key = vec3(0);
  float c = -dot(n, uSunD);
  if (c > 0.) {
    frame(-uSunD, x, y); float lit = 0.;
    for (int k = 0; k < 16; k++) {
      vec2 e = even(s, k); float r = sqrt(e.x) * uSunSize;
      lit += seen(p, (-uSunD + (x * cos(e.y * 2. * PI) + y * sin(e.y * 2. * PI)) * r) * 30., 0.);
      if (k == 3 && (lit == 0.)) break;
      if (k == 3 && lit == 4.) { lit = 16.; break; }
    } key += uSunC * c * lit / 16.;
  }
  vec3 to = uSpotAt - p; float cone = dot(-normalize(to), uSpotD);
  if (cone > uSpot.x) { float f = smoothstep(uSpot.x, uSpot.y, cone); key += f * bulb(p, n, uSpotAt, uSpot.z, uSpotC, 4, s); }
  for (int k = 0; k < uLamps; k++) if (uLampB[k].w < .5) stay += bulb(p, n, uLampA[k].xyz, uLampA[k].w, uLampB[k].xyz, uLampA[k].w > .04 ? 40 : 10, fract(s + float(k) * .37));
  for (int q = 0; q < uPortals; q++) {
    vec3 a = uPortal[q * 4].xyz, u = uPortal[q * 4 + 1].xyz, v = uPortal[q * 4 + 2].xyz, m = uPortal[q * 4 + 3].xyz;
    float size = length(u) * length(v);
    // a hand's breadth from the source a few rays differ so much from texel to texel that the wall comes out speckled
    vec3 off = p - a; off -= u * clamp(dot(off, u) / dot(u, u), 0., 1.) + v * clamp(dot(off, v) / dot(v, v), 0., 1.);
    int rays = length(off) < .9 ? 480 : 72;
    for (int k = 0; k < rays; k++) {
      vec2 e = even(fract(s + float(q) * vec2(.37, .71)), k); vec3 w = a + u * e.x + v * e.y - p;
      float d = dot(w, w); vec3 dir = w / sqrt(d); float g1 = dot(dir, n), g2 = -dot(dir, m);
      if (g1 > 0. && g2 > 0.) stay += uPortal[q * 4].w * sky(dir) * g1 * g2 * size / (d * float(rays)) * seen(p, w, .001);
    }
  }
  kept = vec4(stay, 1); all = vec4(stay + key, 1);
}`;

const GATHER = RAYS + /* glsl */`
uniform sampler2D tPlace, tNormal; layout(location = 0) out vec4 sum;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); vec4 g = texelFetch(tNormal, at, 0); if (g.w < .5) discard;
  vec3 n = g.xyz, p = texelFetch(tPlace, at, 0).xyz + n * .0012, x, y, light = vec3(0);
  vec2 s = seed(uint(at.y * 8192 + at.x)); frame(n, x, y); float inside = 0.;
  for (int k = 0; k < uRays; k++) {
    vec2 e = even(s, k); float r = sqrt(e.x), a = e.y * 2. * PI; Hit h;
    if (!trace(p, x * cos(a) * r + y * sin(a) * r + n * sqrt(1. - e.x), 30., false, h)) continue;
    if (h.back) { if (h.t < .3) inside += 1.; continue; } light += thrown(h);
  }
  sum = vec4(light * PI, inside) / float(uRays);
}`;

const PROBE = RAYS + /* glsl */`
uniform vec3 uLo, uHi, uN; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2; layout(location = 3) out vec4 o3; layout(location = 4) out vec4 o4;
layout(location = 5) out vec4 o5; layout(location = 6) out vec4 o6;
vec3 c[9];
void put(vec3 d, vec3 l) {
  c[0] += l * .282095; c[1] += l * .488603 * d.y; c[2] += l * .488603 * d.z; c[3] += l * .488603 * d.x;
  c[4] += l * 1.092548 * d.x * d.y; c[5] += l * 1.092548 * d.y * d.z;
  c[6] += l * .315392 * (3. * d.z * d.z - 1.); c[7] += l * 1.092548 * d.x * d.z;
  c[8] += l * .546274 * (d.x * d.x - d.y * d.y);
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); int nx = int(uN.x);
  vec3 cellAt = vec3(at.x % nx, at.x / nx, at.y), p = uLo + (cellAt + .5) / uN * (uHi - uLo);
  for (int k = 0; k < 9; k++) c[k] = vec3(0);
  float turn = seed(uint(at.y * 8192 + at.x)).x * 6.283, inside = 0., w = 4. * PI / float(uRays);
  for (int k = 0; k < uRays; k++) {
    float z = 1. - (2. * float(k) + 1.) / float(uRays), r = sqrt(1. - z * z), a = float(k) * 2.399963229728653 + turn;
    vec3 d = vec3(cos(a) * r, sin(a) * r, z); Hit h;
    if (trace(p, d, 30., false, h)) { if (h.back) inside += 1.; else put(d, thrown(h) * w); } else put(d, sky(d) * w * window(p, d));
  }
  for (int k = 0; k < uLamps; k++) {
    vec3 to = uLampA[k].xyz - p; float l = length(to);
    if (l > uLampA[k].w * 1.5) put(to / l, uLampB[k].xyz / max(l * l, .04) * seen(p, to, uLampA[k].w * 1.2));
  }
  for (int k = 1; k < 9; k++) c[k] *= k < 4 ? .95 : .78;     // softens the ringing of small bright lamps
  o0 = vec4(c[0], c[1].x); o1 = vec4(c[1].yz, c[2].xy); o2 = vec4(c[2].z, c[3]); o3 = vec4(c[4], c[5].x);
  o4 = vec4(c[5].yz, c[6].xy); o5 = vec4(c[6].z, c[7]); o6 = vec4(c[8], inside / float(uRays));
}`;

// Smooths noise away without crossing from one surface to the next. uMend = 1: only points that lie inside other things, or that are empty.
const SMOOTH = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
// uKeen > 0: only mixes what is about as bright, so that soft shadows stay while blotches go
uniform sampler2D tFrom, tPlace, tNormal; uniform int uMend, uStep; uniform float uKeen; out vec4 to;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), end = textureSize(tFrom, 0) - 1;
  vec4 me = texelFetch(tFrom, at, 0), g = texelFetch(tNormal, at, 0); vec3 p = texelFetch(tPlace, at, 0).xyz;
  bool empty = g.w < .5, sick = me.w > .27 && !empty;
  if (uMend == 1 && !sick && !empty) { to = me; return; } if (uMend == 0 && empty) { to = vec4(0); return; }
  vec4 sum = vec4(0); float w = 0., best = 0.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    ivec2 q = clamp(at + ivec2(i, j) * uStep, ivec2(0), end);
    vec4 l = texelFetch(tFrom, q, 0), m = texelFetch(tNormal, q, 0);
    if (uMend == 1 ? (l.w > .27 || (m.w < .5 && l.w < -.5) || (m.w < .5 && !empty)) : (m.w < .5 || l.w > .27)) continue;
    if (!empty) {
      vec3 d = texelFetch(tPlace, q, 0).xyz - p;
      if (dot(d, d) > .09 || dot(m.xyz, g.xyz) < .85 || abs(dot(d, g.xyz)) > .004 + .25 * length(d)) continue;
    } else if (m.w < .5) continue;
    float k = exp(-float(i * i + j * j) / 3.2);
    if (uKeen > 0.) {
      float a = dot(l.rgb, vec3(.3, .6, .1)), b = dot(me.rgb, vec3(.3, .6, .1)); k *= exp(-abs(a - b) / (uKeen * (b + .002)));
    } sum += vec4(l.rgb, max(l.w, 0.)) * k;
    w += k;
  }
  to = w > 0. ? vec4(sum.rgb / w, uMend == 1 ? 0. : me.w) : me;
}`;

const ADD = /* glsl */`#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D tA, tB; out vec4 sum; void main() { ivec2 at = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(tA, at, 0), b = texelFetch(tB, at, 0); sum = vec4(a.rgb + b.rgb, b.w); }`;

const head = await (await fetch('/head')).json(), say = (text) => fetch('/say', { method: 'POST', body: text });
const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
const load = async (name) => new Float32Array(await (await fetch('/data/' + name)).arrayBuffer());
const { width, height } = head;

function program(source) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0, 1); }'], [gl.FRAGMENT_SHADER, source]]) {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function texture(w, h, data = null) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
  if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t;
}
const list = (data) => {
  const rows = Math.ceil(data.length / 4 / TREE), full = new Float32Array(rows * TREE * 4); full.set(data); return texture(TREE, rows, full);
};
const target = (...textures) => {
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  textures.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(textures.map((_, k) => gl.COLOR_ATTACHMENT0 + k)); return f;
};

const pause = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const pixel = new Float32Array(4);
// Draws in tiles and lets the card breathe in between: somebody may be playing on it
async function draw(p, frame, w, h, { textures = {}, set = {}, tile = 256, add = false } = {}) {
  gl.useProgram(p); let unit = 0;
  for (const [name, t] of Object.entries(textures)) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(gl.getUniformLocation(p, name), unit++);
  }
  for (const [name, [kind, ...v]] of Object.entries(set)) gl['uniform' + kind](gl.getUniformLocation(p, name), ...v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST);
  if (add) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); } else gl.disable(gl.BLEND);
  for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) {
    gl.scissor(x, y, tile, tile); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, pixel); await pause();
  }
}
const clear = (frame) => {
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
};

async function main() {
  for (const e of ['EXT_color_buffer_float', 'EXT_float_blend']) if (!gl.getExtension(e)) throw new Error('missing ' + e);
  const [nodes, tris, corners, place, normal] = await Promise.all(['nodes', 'tris', 'corners', 'place', 'normal'].map(load));
  const scene = {
    tNodes: list(nodes), tTris: list(tris), tCorner: list(corners)
  }, tPlace = texture(width, height, place), tNormal = texture(width, height, normal), set = lights();
  const maps = Object.fromEntries(['kept', 'first', 'light', 'bounce', 'spare', 'sum'].map((k) => {
    const t = texture(width, height); return [k, { t, f: target(t) }];
  }));
  const direct = program(DIRECT), gather = program(GATHER), smooth = program(SMOOTH), plus = program(ADD), both = target(maps.kept.t, maps.first.t);
  clear(both);
  say('programs ready');
  await draw(direct, both, width, height, { textures: { ...scene, tPlace, tNormal }, set, tile: 256 });
  const soften = async (map, step = 1, mend = 0, keen = 0) => {
    await draw(
      smooth, maps.spare.f, width, height,
      { textures: { tFrom: map.t, tPlace, tNormal }, set: { uMend: ['1i', mend], uStep: ['1i', step], uKeen: ['1f', keen] }, tile: 1024 }
    );
    [map.t, maps.spare.t] = [maps.spare.t, map.t]; [map.f, maps.spare.f] = [maps.spare.f, map.f];
  };
  const sum = async (to, a, b) => draw(plus, to.f, width, height, { textures: { tA: a.t, tB: b.t }, tile: 2048 });
  clear(maps.bounce.f); await sum(maps.light, maps.first, maps.bounce); say('straight light');
  for (let b = 0; b < head.bounces.length; b++) {
    clear(maps.bounce.f); const turns = Math.ceil(head.bounces[b] / 32);
    for (let k = 0; k < turns; k++) await draw(
      gather, maps.bounce.f, width, height,
      { textures: { ...scene, tPlace, tNormal, tLight: maps.light.t }, set: { ...set, uSalt: ['1i', b * 100 + k + 1], uRays: ['1i', 32] }, add: true }
    );
    await scaleDown(maps, turns); await soften(maps.bounce, 1, 1); await soften(maps.bounce, 1, 1);
    await soften(maps.bounce); if (b < head.bounces.length - 1) await soften(maps.bounce, 2);
    await sum(maps.light, maps.first, maps.bounce); say(`bounce ${b + 1}`);
  }
  for (const [step, keen] of [[2, .16], [4, .13], [8, .10], [3, .10]]) await soften(maps.bounce, step, 0, keen);
  await soften(maps.kept); for (const [step, keen] of [[2, .09], [4, .07]]) await soften(maps.kept, step, 0, keen);
  await sum(maps.sum, maps.kept, maps.bounce); for (let k = 0; k < 3; k++) await soften(maps.sum, 1, 1);
  await send('map', maps.sum.f, width, height);
  for (const g of head.grids) {
    const w = g.n[0] * g.n[1], h = g.n[2], seven = Array.from({ length: 7 }, () => texture(w, h));
    await draw(
      probes ??= program(PROBE), target(...seven), w, h,
      {
        textures: { ...scene, tLight: maps.light.t },
        set: { ...set, uRays: ['1i', head.probeRays], uLo: ['3fv', g.lo], uHi: ['3fv', g.hi], uN: ['3fv', g.n] }, tile: 64
      }
    );
    for (let k = 0; k < 7; k++) await send(`${g.name}${k}`, target(seven[k]), w, h);
  }
  say('probes');
}
let probes;

async function scaleDown(maps, turns) {                      // the sum of several turns becomes their mean
  const p = scaleDown.p ??= program('#version 300 es\nprecision highp float; precision highp sampler2D; uniform sampler2D tFrom; uniform float uK; out vec4 o; void main() { o = texelFetch(tFrom, ivec2(gl_FragCoord.xy), 0) * uK; }');
  await draw(p, maps.spare.f, width, height, { textures: { tFrom: maps.bounce.t }, set: { uK: ['1f', 1 / turns] }, tile: 2048 });
  [maps.bounce, maps.spare] = [maps.spare, maps.bounce];
}

async function send(name, frame, w, h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame); const rows = 512;
  const all = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y += rows) { const n = Math.min(rows, h - y); gl.readPixels(0, y, w, n, gl.RGBA, gl.FLOAT, all, y * w * 4); }
  await fetch('/result/' + name, { method: 'POST', body: all });
}

function lights() {
  const { sun, sky, spot, lamps, portals } = head, unit = (v) => {
    const l = Math.hypot(...v); return v.map((x) => x / l);
  }, times = (v, k) => v.map((x) => x * k), wide = (deg) => Math.cos((deg * Math.PI) / 180);
  return {
    uLamps: ['1i', lamps.length], uLampA: ['4fv', lamps.flatMap((l) => [...l.at, l.r])], uLampB: ['4fv', lamps.flatMap((l) => [...times(l.colour, l.power), l.ghost ? 1 : 0])],
    uPortals: ['1i', portals.length], uPortal: ['4fv', portals.flatMap((p) => [...p.at, p.k, ...p.u, 0, ...p.v, 0, ...p.n, 0])],
    uSunD: ['3fv', unit(sun.d)], uSunC: ['3fv', times(sun.colour, sun.power)], uSunSize: ['1f', sun.size], uSkyLow: ['3fv', times(sky.low, sky.power)], uSkyHigh: ['3fv', times(sky.high, sky.power)],
    uSpotAt: ['3fv', spot.at], uSpotD: ['3fv', unit(spot.to.map((x, k) => x - spot.at[k]))], uSpotC: ['3fv', times(spot.colour, spot.power)], uSpot: ['4fv', [
      wide(spot.angle), wide(spot.angle * (1 - spot.soft)), spot.size, 0
    ]],
  };
}

main().then(() => fetch('/done', { method: 'POST' }), (e) => fetch('/fail', { method: 'POST', body: String(e.stack ?? e) }));
