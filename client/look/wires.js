// Wire. A cable is a chain of points that behaves like rope (Rope) and a tube bent along those points by the graphics card (Cable),
// so that a hundred of them can swing at once. One cable carries one to four conductors side by side.
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Matrix4, Mesh, MeshDepthMaterial, MeshPhysicalMaterial, RGBADepthPacking, SRGBColorSpace, Vector2, Vector3, Vector4 } from 'three';
import { surfaceTextures } from './textures.js';

const N = 56;                                               // points per cable: with fewer a wire cuts the corners of its route
const RINGS = [24, 48, 96, 160, 256], TAU = Math.PI * 2;

const HEAD = /* glsl */`
#define POINTS ${N}
attribute vec4 aCable;                                      // along 0..1, angle, conductor, cap
uniform vec3 uPts[POINTS];
uniform vec3 uNrm[POINTS];
uniform vec4 uSpan;                                         // drawn from, to, whole length (m), 0
uniform vec4 uShape;                                        // radius (m), conductors, layout (0 one, 1 side by side, 2 bundle), wander
uniform vec4 uEnds;                                         // gap at each end (m), bare metal at each end (m)
uniform vec2 uReach;                                        // how far from each end the conductors stay in their row (m)
uniform vec2 uFlat;                                         // squash of the section across and through
varying vec4 vRun;                                          // m along, angle, conductor, bare
void cableAt(float s, out vec3 p, out vec3 t, out vec3 n) {
  float f = clamp(s, 0.0, 1.0) * float(POINTS - 1); int i = min(int(f), POINTS - 2); float u = f - float(i);
  // a cubic B-spline: cable bends evenly and shows no corner where a point is. Beyond the ends the line runs straight on, so that it starts at its port
  vec3 b = uPts[i], c = uPts[i + 1], a = i > 0 ? uPts[i - 1] : 2.0 * b - c, d = i < POINTS - 2 ? uPts[i + 2] : 2.0 * c - b;
  float u2 = u * u, u3 = u2 * u, v = 1.0 - u;
  p = (v * v * v * a + (3.0 * u3 - 6.0 * u2 + 4.0) * b + (3.0 * u + 3.0 * u2 - 3.0 * u3 + 1.0) * c + u3 * d) / 6.0;
  t = normalize((-v * v * a + (3.0 * u2 - 4.0 * u) * b + (1.0 + 2.0 * u - 3.0 * u2) * c + u2 * d) + vec3(1e-9));
  n = mix(uNrm[i], uNrm[i + 1], u); n = normalize(n - t * dot(n, t));
}
`;
const BODY = /* glsl */`
vec3 cableP, cableT, cableN;
float cableS = mix(uSpan.x, uSpan.y, aCable.x);
cableAt(cableS, cableP, cableT, cableN);
vec3 cableB = cross(cableT, cableN);
float fromA = cableS * uSpan.z, fromB = (1.0 - cableS) * uSpan.z, wire = aCable.z, last = uShape.y - 1.0;
{
  float r = uShape.x, outA = fromA - uReach.x, outB = fromB - uReach.y, loose = smoothstep(0.006, 0.042, min(outA, outB));
  float gap = outA < outB ? mix(uEnds.x, r * 2.04, smoothstep(0.0, 0.024, outA)) : mix(uEnds.y, r * 2.04, smoothstep(0.0, 0.024, outB));
  vec2 row = vec2((wire - last * 0.5) * gap, 0.0);
  float turn = wire * 2.0944 + fromA * 22.0;
  vec2 bunch = vec2(cos(turn), sin(turn)) * r * 1.16;
  vec2 place = uShape.z > 1.5 ? mix(row, bunch, loose) : row;
  place += uShape.w * loose * r * vec2(sin(fromA * 61.0 + wire * 2.4), cos(fromA * 47.0 + wire * 4.1));
  cableP += cableN * place.x + cableB * place.y;
}
float bare = step(fromA, uEnds.z) + step(fromB, uEnds.w);
float cableR = uShape.x * aCable.w * mix(1.0, 0.66, min(bare, 1.0));
vec3 cableOut = normalize(cableN * cos(aCable.y) / uFlat.x + cableB * sin(aCable.y) / uFlat.y);
if (aCable.w < 0.5) cableOut = aCable.x < 0.5 ? -cableT : cableT;
cableP += (cableN * cos(aCable.y) * uFlat.x + cableB * sin(aCable.y) * uFlat.y) * cableR;
vRun = vec4(fromA, aCable.y, wire, bare);
`;

const tubes = new Map();
function tube(rings, sides, conductors) {
  const key = `${rings}/${sides}/${conductors}`;
  if (tubes.has(key)) return tubes.get(key);
  const row = rings + 3, count = conductors * row * (sides + 1), a = new Float32Array(count * 4), index = [];
  let o = 0;
  for (let c = 0; c < conductors; c++) for (let k = 0; k < row; k++) {
    const cap = k === 0 || k === row - 1, s = Math.max(0, Math.min(rings, k - 1)) / rings;
    for (let j = 0; j <= sides; j++) {
      a.set([s, (j / sides) * TAU, c, cap ? 0 : 1], o * 4);
      if (k < row - 1 && j < sides) index.push(o, o + 1, o + sides + 1, o + 1, o + sides + 2, o + sides + 1);
      o++;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('aCable', new BufferAttribute(a, 4));
  g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(count * 3), 3));
  g.setIndex(index);
  tubes.set(key, g);
  return g;
}

const prints = new Map();
function printed(text) {                                    // the white lettering along silicone wire
  if (prints.has(text)) return prints.get(text);
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 32;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 32);
  c.fillStyle = '#fff'; c.font = '600 25px Arial'; c.textBaseline = 'middle'; c.letterSpacing = '3px'; c.fillText(text, 16, 17);
  const t = new CanvasTexture(canvas);
  t.anisotropy = 8;
  prints.set(text, t);
  return t;
}

const SLEEVES = { braid: 1, spiral: 2, silicone: 3, belt: 4, rope: 5, spring: 6 };
const PATTERN = /* glsl */`
#define USE_ANISOTROPY
varying vec4 vRun;
uniform vec3 uColours[4];
uniform vec4 uShape;
uniform sampler2D uPrint, tNoise;
uniform int uSleeve;
uniform float uCharred, uAmps, uPrinted;
`;
const PAINTED = /* glsl */`
vec3 normal = normalize(vNormal);
vec3 nonPerturbedNormal = normal;
float runMm = vRun.x * 1000.0, turnAt = vRun.y / 6.2831853, perPixel = max(length(vec2(dFdx(runMm), dFdy(runMm))), 1e-4);
int which = int(vRun.z + 0.5);
vec3 wireColour = uColours[which];
float wireMetal = 0.0, wireRough = 0.46;
vec4 dust = texture2D(tNoise, vec2(runMm / 160.0, turnAt * 0.5 + vRun.z * 0.31));
wireColour = mix(wireColour, wireColour * 0.75 + 0.035, dust.r * 0.55);
wireRough += (dust.g - 0.5) * 0.16;
vec3 alongView = normalize(cross(normal, vec3(0.3, 0.2, 0.93)));
if (uSleeve == 0 && uPrinted > 0.5) {
  float across = fract(turnAt + 0.37) * 6.2831853 * uShape.x * 1000.0 / 1.9;
  if (across < 1.0) wireColour = mix(wireColour, vec3(0.80), texture2D(uPrint, vec2(runMm / 62.0, across)).r * 0.8);
}
if (vRun.w > 0.5) {                                         // bare strands
  float strand = sin((turnAt * 9.0 + runMm * 0.16) * 6.2831853);
  wireColour = vec3(0.86, 0.42, 0.25) * (0.8 + 0.3 * strand); wireMetal = 1.0; wireRough = 0.3;
}
float girth = 6.2831853 * uShape.x * 1000.0;
if (uSleeve == 1) {                                         // braided: two sets of strands over and under, with gaps you can see through
  float k = max(6.0, floor(girth / 1.6)), a = turnAt * k + runMm / 3.6, b = turnAt * k - runMm / 3.6, keep = 1.0 - smoothstep(0.25, 0.9, perPixel / 1.4);
  vec2 f = abs(fract(vec2(a, b)) - 0.5) * 2.0;
  bool over = mod(floor(a) + floor(b), 2.0) < 1.0; float gap = min(f.x, f.y);
  if (gap > 0.80 && keep > 0.4) discard;
  float strands = sin((over ? a : b) * 6.2831853 * 3.0);
  wireColour = uColours[0] * (0.75 + 0.5 * (1.0 - (over ? f.x : f.y)) * keep + 0.12 * strands * keep); wireRough = 0.52;
} else if (uSleeve == 2) {                                  // spiral wrap: a flat strip wound round with a gap
  float w = fract(turnAt + runMm / max(8.0, girth * 0.55)); if (w > 0.86) discard;
  float lip = 1.0 - smoothstep(0.0, 0.09, min(w, 0.86 - w)); wireColour = uColours[0] * (1.0 + 0.9 * lip); wireRough = 0.34;
} else if (uSleeve == 3) { float rib = sin(runMm * 3.1 + sin(turnAt * 25.0)); wireColour = uColours[0] * (0.9 + 0.12 * rib * (1.0 - smoothstep(0.3, 1.0, perPixel))); wireRough = 0.62; }
else if (uSleeve == 4) { wireColour = uColours[0]; wireRough = 0.72; }
else if (uSleeve == 5) {                                    // laid rope or steel cable: three strands round each other
  float lay = fract(turnAt * 3.0 - runMm / (girth * 0.85)) - 0.5, keep = 1.0 - smoothstep(0.3, 1.0, perPixel / (girth * 0.3));
  wireColour = uColours[0] * mix(1.0, 1.1 - 1.7 * lay * lay * 2.0, keep); wireRough = uShape.w < 0.0 ? 0.35 : 0.75; wireMetal = uShape.w < 0.0 ? 1.0 : 0.0;
} else if (uSleeve == 6) { wireColour = uColours[0]; wireMetal = 1.0; wireRough = 0.3; }
wireColour = mix(wireColour, vec3(0.016, 0.014, 0.013) * (0.5 + dust.g), uCharred); wireRough = mix(wireRough, 0.9, uCharred);
`;

function material(own, coat) {
  const m = new MeshPhysicalMaterial({ clearcoat: 0 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <beginnormal_vertex>', BODY + '\nvec3 objectNormal = cableOut;').replace('#include <begin_vertex>', 'vec3 transformed = cableP;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + PATTERN.replace('#define USE_ANISOTROPY\n', ''))
      .replace('#include <normal_fragment_begin>', PAINTED).replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_physical_fragment>', 'diffuseColor.rgb = wireColour; metalnessFactor = wireMetal; roughnessFactor = wireRough;\n#include <lights_physical_fragment>');
  };
  m.customProgramCacheKey = () => 'kerf-wire';
  return m;
}
function depthMaterial(own) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', BODY + '\nvec3 transformed = cableP;');
  };
  m.customProgramCacheKey = () => 'kerf-wire-depth';
  return m;
}

const colourOf = (hex) => new Color(hex);

// One tube (or a few side by side) along N points. Points are in the frame of the object's parent, in metres.
export class Cable {
  constructor({ od, conductors = 1, colours = ['#222'], gaps = [0, 0], reach = [0, 0], bare = [0, 0], length, layout, wander = 0.25, sleeve = null, flat = [1, 1], print = null, sides }) {
    this.points = Array.from({ length: N }, () => new Vector3());
    this.normals = Array.from({ length: N }, () => new Vector3(0, 0, 1));
    this.across = [null, null];                            // which way the conductors lie side by side at each end
    const lay = layout ?? (conductors === 1 ? 0 : conductors === 3 && od > 2 ? 2 : 1), list = colours.map(colourOf);
    while (list.length < 4) list.push(list[list.length - 1].clone());
    this.uniforms = {
      uPts: { value: this.points }, uNrm: { value: this.normals }, uSpan: { value: new Vector4(0, 1, length, 0) }, uShape: { value: new Vector4(od / 2000, conductors, lay, (lay === 1 && conductors === 3) || conductors === 1 ? Math.min(0, wander) : wander) },
      uEnds: { value: new Vector4(gaps[0] / 1000, gaps[1] / 1000, bare[0] / 1000, bare[1] / 1000) }, uReach: { value: new Vector2(reach[0] / 1000, reach[1] / 1000) }, uFlat: { value: new Vector2(...flat) }, uColours: { value: list }, uSleeve: { value: SLEEVES[sleeve] ?? 0 },
      uCharred: { value: 0 }, uAmps: { value: 0 }, uPrint: { value: print ? printed(print) : null }, uPrinted: { value: print ? 1 : 0 }, tNoise: { value: surfaceTextures().noise },
    };
    const rings = RINGS.find((r) => r >= length * 400) ?? RINGS.at(-1);
    this.made = { rings, sides: sides ?? (od > 6 ? 20 : od > 4 ? 16 : od > 2 ? 10 : 7), conductors };
    this.mesh = new Mesh(tube(rings, this.made.sides, conductors), material(this.uniforms));
    this.mesh.customDepthMaterial = depthMaterial(this.uniforms);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
  }

  // Carries a sideways direction along the curve without twisting it, then shares out what is left over so that both ends lie as asked.
  frames() {
    const p = this.points, n = this.normals, t0 = _a.subVectors(p[1], p[0]).normalize();
    const first = this.across[0] ?? _b.set(Math.abs(t0.z) > 0.8 ? 1 : 0, 0, Math.abs(t0.z) > 0.8 ? 0 : 1);
    n[0].copy(first).addScaledVector(t0, -first.dot(t0)).normalize();
    for (let k = 1; k < N; k++) {
      const t = _c.subVectors(p[Math.min(N - 1, k + 1)], p[k - 1]).normalize();
      n[k].copy(n[k - 1]).addScaledVector(t, -n[k - 1].dot(t));
      if (n[k].lengthSq() < 1e-8) n[k].copy(n[k - 1]); else n[k].normalize();
    }
    if (!this.across[1]) return;
    const t = _c.subVectors(p[N - 1], p[N - 2]).normalize(), want = _d.copy(this.across[1]).addScaledVector(t, -this.across[1].dot(t)).normalize();
    let off = Math.atan2(_e.crossVectors(n[N - 1], want).dot(t), n[N - 1].dot(want));
    if (!this.keyed) { if (off > Math.PI / 2) off -= Math.PI; if (off < -Math.PI / 2) off += Math.PI; }       // the row may lie either way round, unless one of them is plus
    // it twists where it is free, not inside a sleeve or a plug
    const { uReach, uSpan } = this.uniforms, long = uSpan.value.z || 1, from = Math.min(0.45, uReach.value.x / long), to = 1 - Math.min(0.45, uReach.value.y / long);
    for (let k = 1; k < N; k++) {
      const u = Math.min(1, Math.max(0, (k / (N - 1) - from) / (to - from)));
      _c.subVectors(p[Math.min(N - 1, k + 1)], p[k - 1]).normalize(); n[k].applyAxisAngle(_c, off * u * u * (3 - 2 * u));
    }
  }

  /** From afar: no more rings and sides than this (look/fine.js). */
  detail(rings, sides) { const { made } = this; this.mesh.geometry = tube(Math.min(made.rings, RINGS.find((r) => r >= rings) ?? made.rings), Math.min(made.sides, sides), made.conductors); }

  dispose() { this.gone = true; this.mesh.material.dispose(); this.mesh.customDepthMaterial.dispose(); }
}
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _d = new Vector3(), _e = new Vector3(), _m = new Matrix4();

export function resample(path, count = N) {                  // evenly spaced by length
  const p = path.map((q) => (q.isVector3 ? q : new Vector3().fromArray(q))), at = [0];
  for (let k = 1; k < p.length; k++) at.push(at[k - 1] + p[k].distanceTo(p[k - 1]));
  const out = [];
  for (let n = 0, k = 1; n < count; n++) {
    const want = (n / (count - 1)) * at[at.length - 1];
    while (k < p.length - 1 && at[k] < want) k++;
    out.push(new Vector3().lerpVectors(p[k - 1], p[k], at[k] > at[k - 1] ? (want - at[k - 1]) / (at[k] - at[k - 1]) : 0));
  }
  return { points: out, length: at[at.length - 1] };
}

// A rope in world space. pin(k, vector) holds a point; goals pull the rest softly back to where the wire was laid.
export class Rope {
  constructor(points, length, { stiff = 0.25, sag = 1 } = {}) {
    this.p = points.map((q) => q.clone()); this.last = points.map((q) => q.clone());
    this.goal = points.map((q) => q.clone()); this.goalLast = points.map((q) => q.clone());
    this.hold = new Float32Array(points.length).fill(stiff);              // 1 = fixed, 0 = free
    this.fresh = true;                                                     // it does not know yet where its goals are in the room
    this.piece = length / (points.length - 1); this.sag = sag; this.rest = false; this.bend = 0.18;
    this.passes = stiff > 0 ? 4 : 8;                                       // nothing but its own length holds a loose one together
  }

  reset() { this.sides = null; this.p.forEach((q, k) => { q.copy(this.goal[k]); this.last[k].copy(q); this.goalLast[k].copy(q); }); }

  // goals must be up to date. gravity in m/s², floor = height of the floor (z) or null, push(point, k) lets the caller keep it out of solid things
  step(dt, gravity, floor, push) {
    if (!(dt > 0)) return;
    if (this.fresh) { this.fresh = false; this.goal.forEach((q, k) => this.goalLast[k].copy(q)); }       // or a wire that has just been cut would be dragged over from where the robot was built
    const steps = Math.max(1, Math.min(6, Math.ceil(dt / 0.009))), h = dt / steps, n = this.p.length;
    for (let s = 1; s <= steps; s++) {
      for (let k = 0; k < n; k++) {
        const hold = this.hold[k], goal = _a.lerpVectors(this.goalLast[k], this.goal[k], s / steps), q = this.p[k];
        if (hold >= 1) { this.last[k].copy(q); q.copy(goal); continue; }
        _b.subVectors(q, this.last[k]).multiplyScalar(Math.min(1.5, h / (this.h || h)));      // steps are not all equally long: slow motion must not make a wire faster
        const carry = _c.subVectors(this.goal[k], this.goalLast[k]).divideScalar(steps), grip = hold > 0 ? 0.10 : 0.012;
        this.last[k].copy(q);
        _b.lerp(carry, grip);
        q.add(_b).addScaledVector(gravity, h * h * this.sag);
        if (hold > 0) q.addScaledVector(_c.subVectors(goal, q), 1 - Math.pow(1 - hold, h * 120));
      }
      for (let pass = 0; pass < this.passes; pass++) {
        for (let k = 1; k < n; k++) {
          const a = this.p[k - 1], b = this.p[k], d = _c.subVectors(b, a), l = d.length() || 1e-9, wa = this.hold[k - 1] >= 1 ? 0 : 1, wb = this.hold[k] >= 1 ? 0 : 1;
          if (wa + wb === 0) continue;
          if (l < this.piece && this.hold[k] > 0) continue;               // slack may bunch up while it is held in place
          d.multiplyScalar((l - this.piece) / l / (wa + wb));
          a.addScaledVector(d, wa); b.addScaledVector(d, -wb);
        }
        for (let k = 2; k < n; k++) {                                     // silicone wire resists sharp bends
          const a = this.p[k - 2], b = this.p[k], d = _c.subVectors(b, a), l = d.length() || 1e-9, least = this.piece * 1.86;
          if (l >= least) continue;
          d.multiplyScalar(((l - least) / l) * this.bend);
          if (this.hold[k - 2] < 1) a.addScaledVector(d, 1); if (this.hold[k] < 1) b.addScaledVector(d, -1);
        }
      }
      for (let k = 0; k < n; k++) {
        if (this.hold[k] >= 1) continue;
        const q = this.p[k];
        push?.(q, k);
        if (floor != null && q.z < floor) { q.z = floor; this.last[k].x += (q.x - this.last[k].x) * 0.35; this.last[k].y += (q.y - this.last[k].y) * 0.35; }
      }
      this.h = h;
    }
    for (let k = 0; k < n; k++) this.goalLast[k].copy(this.goal[k]);
  }
}
export { N as POINTS };
