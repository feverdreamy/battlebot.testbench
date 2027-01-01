// What a spinning thing looks like when it turns too fast to see. For every ring around the axis (radius × depth) we work out how much
// of the way round there is material: a plain hub is there all the time and stays solid, a tooth is there a tenth of the time and
// becomes a faint halo. The solid part is still the real mesh, the rest is a small volume marched through in the shader.
import { CylinderGeometry, DataTexture, FrontSide, LinearFilter, Matrix4, Mesh, MeshPhysicalMaterial, NormalBlending, Quaternion, RGBAFormat, UnsignedByteType, Vector3 } from 'three';

const R = 48, Y = 48, T = 128;

// things: [{ v, i (mm), colour: [r,g,b] linear 0..1, metal }]
export function sweepOf(things, at, axis) {
  const z = new Vector3().fromArray(axis).normalize(), x = new Vector3(Math.abs(z.x) > 0.8 ? 0 : 1, Math.abs(z.x) > 0.8 ? 1 : 0, 0), y = new Vector3();
  y.crossVectors(z, x).normalize(); x.crossVectors(y, z);
  let far = 0, low = Infinity, high = -Infinity;
  const flat = things.map(({ v }) => {
    const out = new Float32Array(v.length);
    for (let k = 0; k < v.length; k += 3) {
      const px = v[k] - at[0], py = v[k + 1] - at[1], pz = v[k + 2] - at[2];
      out[k] = px * x.x + py * x.y + pz * x.z; out[k + 1] = px * y.x + py * y.y + pz * y.z; out[k + 2] = px * z.x + py * z.y + pz * z.z;
      far = Math.max(far, Math.hypot(out[k], out[k + 1])); low = Math.min(low, out[k + 2]); high = Math.max(high, out[k + 2]);
    }
    return out;
  });
  if (!(far > 0) || !(high > low)) return null;
  far *= 1.03; const pad = (high - low) * 0.03 + 0.5; low -= pad; high += pad;
  const count = new Float32Array(R * Y), colour = new Float32Array(R * Y * 4), dy = (high - low) / Y, full = new Uint8Array(T * R);
  const slices = Array.from({ length: Y }, () => things.map(() => null));
  flat.forEach((p, n) => {
    const { i } = things[n];
    for (let t = 0; t < i.length; t += 3) {
      const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3, lo = Math.min(p[a + 2], p[b + 2], p[c + 2]), hi = Math.max(p[a + 2], p[b + 2], p[c + 2]);
      for (let j = Math.max(0, Math.ceil((lo - low) / dy - 0.5)); j < Y; j++) {
        const h = low + (j + 0.5) * dy;
        if (h >= hi) break;
        const cross = [];
        for (const [q, r] of [[a, b], [b, c], [c, a]]) {
          if (p[q + 2] <= h === p[r + 2] <= h) continue;
          const k = (h - p[q + 2]) / (p[r + 2] - p[q + 2]);
          cross.push(p[q] + (p[r] - p[q]) * k, p[q + 1] + (p[r + 1] - p[q + 1]) * k);
        }
        if (cross.length === 4) (slices[j][n] ??= []).push(cross);
      }
    }
  });
  const hits = Array.from({ length: T }, () => []);
  for (let j = 0; j < Y; j++) {
    full.fill(0);
    slices[j].forEach((segments, n) => {
      if (!segments) return;
      hits.forEach((h) => (h.length = 0));
      for (const [ax, ay, bx, by] of segments) {
        let from = (Math.atan2(ay, ax) / (2 * Math.PI)) * T, to = (Math.atan2(by, bx) / (2 * Math.PI)) * T;
        if (to - from > T / 2) to -= T; if (from - to > T / 2) from -= T;
        if (from > to) [from, to] = [to, from];
        for (let k = Math.ceil(from - 0.5); k + 0.5 < to; k++) {
          const angle = ((k + 0.5) / T) * 2 * Math.PI, cx = Math.cos(angle), cy = Math.sin(angle), ex = bx - ax, ey = by - ay, d = cx * ey - cy * ex;
          if (Math.abs(d) < 1e-9) continue;
          hits[((k % T) + T) % T].push((ax * ey - ay * ex) / d);
        }
      }
      for (let k = 0; k < T; k++) {
        const list = hits[k].sort((p, q) => p - q);
        for (let s = list.length % 2 ? -1 : 0; s < list.length - 1; s += 2) {
          const from = s < 0 ? 0 : Math.max(0, Math.round((list[s] / far) * R)), to = Math.min(R, Math.round((list[s + 1] / far) * R));
          for (let r = from; r < to; r++) if (!full[k * R + r]) {
            full[k * R + r] = 1;
            const o = j * R + r, c = things[n].colour;
            count[o]++; colour[o * 4] += c[0]; colour[o * 4 + 1] += c[1]; colour[o * 4 + 2] += c[2]; colour[o * 4 + 3] += things[n].metal;
          }
        }
      }
    });
  }
  const there = new Uint8Array(R * Y * 4), tint = new Uint8Array(R * Y * 4);
  let partly = 0, edge = 0;
  const settled = settle(count);
  for (let o = 0; o < count.length; o++) {
    const share = settled[o] / T;
    // green: how much is there. red: the same where it makes a haze, and nothing where it is solid, or filtering would put a film round every solid thing
    there[o * 4] = share < 0.9 ? Math.round(share * 255) : 0; there[o * 4 + 1] = Math.round(share * 255); there[o * 4 + 3] = 255;
    for (let c = 0; c < 4; c++) tint[o * 4 + c] = count[o] ? Math.round(Math.sqrt(colour[o * 4 + c] / count[o]) * 255) : 0;
    if (share > 0.02 && share < 0.9) { partly++; edge = Math.max(edge, (o % R) + 1); }
  }
  spread(tint, there);
  const make = (data) => { const t = new DataTexture(data, R, Y, RGBAFormat, UnsignedByteType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t; };
  return { there: make(there), tint: make(tint), far: far / 1000, low: low / 1000, deep: (high - low) / 1000, partly: partly / count.length, visible: partly > 4 };
}

// A round thing of flat faces is there only partly at its rim, one ring wide, and that is no haze: it counts as solid, or as nothing
function settle(count) {
  const solid = 0.95 * T, thin = 0.02 * T, out = count.slice();
  for (let y = 0; y < Y; y++) for (let r = 0; r < R; r++) {
    const o = y * R + r, n = count[o], a = r ? count[o - 1] : n, b = r < R - 1 ? count[o + 1] : 0;
    if (n > thin && n < solid && ((a >= solid && b <= thin) || (b >= solid && a <= thin))) out[o] = n >= T / 2 ? T : 0;
  }
  return out;
}

function spread(tint, there) {                              // empty rings borrow the colour next to them, so that filtering doesn't darken edges
  for (let pass = 0; pass < 3; pass++) {
    const from = tint.slice();
    for (let y = 0; y < Y; y++) for (let r = 0; r < R; r++) {
      const o = (y * R + r) * 4;
      if (from[o] || from[o + 1] || from[o + 2] || there[o + 1]) continue;
      for (const [dr, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const a = r + dr, b = y + dy, p = (b * R + a) * 4;
        if (a < 0 || b < 0 || a >= R || b >= Y || !(from[p] || from[p + 1] || from[p + 2])) continue;
        for (let c = 0; c < 4; c++) tint[o + c] = from[p + c];
        break;
      }
    }
  }
}

const HEAD = /* glsl */`
#define USE_ANISOTROPY
varying vec3 vLocal;
uniform sampler2D uSweep, uTint;
uniform vec3 uEye, uBox;                                   // eye in the volume's own frame (z along the axis); radius, low, depth
uniform float uStrength;
uniform mat3 normalMatrix;
vec2 bothAt(vec3 p) { return textureLod(uSweep, vec2(length(p.xy) / uBox.x, (p.z - uBox.y) / uBox.z), 0.0).rg * step(length(p.xy), uBox.x); }
float thereAt(vec3 p) { return bothAt(p).g; }
`;
const MARCH = /* glsl */`
vec3 ray = normalize(vLocal - uEye), from = vLocal;
float leave = 1e3;
{
  float a = dot(ray.xy, ray.xy), b = dot(from.xy, ray.xy), c = dot(from.xy, from.xy) - uBox.x * uBox.x * 1.01;
  if (a > 1e-6) leave = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
  float wall = ray.z > 0.0 ? uBox.y + uBox.z : uBox.y; if (abs(ray.z) > 1e-5) leave = min(leave, (wall - from.z) / ray.z);
}
float seen = 0.0, hop = max(leave, 0.0) / 30.0; vec3 lit = vec3(0.0), lean = vec3(0.0); float shiny = 0.0;
float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
for (int k = 0; k < 30; k++) {
  vec3 p = from + ray * hop * (float(k) + jitter);
  vec2 both = bothAt(p); float here = both.r;
  if (both.g > 0.86) break;                                // the solid part is drawn as itself
  float more = max(0.0, here - seen);
  if (more > 0.002) {
    vec4 c = textureLod(uTint, vec2(length(p.xy) / uBox.x, (p.z - uBox.y) / uBox.z), 0.0); c *= c;
    float e = uBox.x / 40.0; vec3 out_ = vec3(p.xy / max(length(p.xy), 1e-5), 0.0);
    float dr = thereAt(p + out_ * e) - thereAt(p - out_ * e), dz = thereAt(p + vec3(0.0, 0.0, uBox.z / 34.0)) - thereAt(p - vec3(0.0, 0.0, uBox.z / 34.0));
    lean += more * (normalize(-(out_ * dr + vec3(0.0, 0.0, dz)) + 1e-5 - ray * 0.02)); lit += more * c.rgb; shiny += more * c.a; seen += more;
  }
}
if (seen < 0.004) discard;
lit /= seen; shiny /= seen;
vec3 at = from + ray * leave * 0.5;
vec3 normal = normalize(normalMatrix * normalize(lean));
if (dot(normal, normalize(vViewPosition)) < 0.0) normal = -normal;
vec3 nonPerturbedNormal = normal;
vec3 around = normalMatrix * normalize(vec3(-vLocal.y, vLocal.x, 1e-4));
`;

// The haze around a fast spinning link. Lives in the link's parent frame at the link's axis; does not turn itself.
export class Haze {
  constructor(sweep, at, axis) {
    this.sweep = sweep;
    const own = { uSweep: { value: sweep.there }, uTint: { value: sweep.tint }, uEye: { value: new Vector3() }, uBox: { value: new Vector3(sweep.far, sweep.low, sweep.deep) }, uStrength: { value: 0 } };
    const g = new CylinderGeometry(sweep.far, sweep.far, sweep.deep, 40, 1).rotateX(Math.PI / 2).translate(0, 0, sweep.low + sweep.deep / 2);
    const m = new MeshPhysicalMaterial({ transparent: true, depthWrite: false, side: FrontSide, blending: NormalBlending });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, own);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_common_pars_fragment>', HEAD + '#include <envmap_common_pars_fragment>')
        .replace('#include <normal_fragment_begin>', MARCH).replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', LIT).replace('#include <opaque_fragment>', 'diffuseColor.a = clamp(seen * uStrength, 0.0, 1.0);\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'kerf-haze';
    this.uniforms = own;
    this.mesh = new Mesh(g, m);
    this.mesh.position.fromArray(at).multiplyScalar(0.001);
    this.mesh.quaternion.copy(frameAlong(axis));
    this.mesh.renderOrder = 4; this.mesh.visible = false; this.mesh.userData.haze = true;
    this.mesh.onBeforeRender = (renderer, scene, camera) => own.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_m.copy(this.mesh.matrixWorld).invert());
  }

  set(strength) { this.uniforms.uStrength.value = strength; this.mesh.visible = strength > 0.01; }

  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.sweep.there.dispose(); this.sweep.tint.dispose(); }
}
const _m = new Matrix4();

function frameAlong(axis) {
  const z = new Vector3().fromArray(axis).normalize(), x = new Vector3(Math.abs(z.x) > 0.8 ? 0 : 1, Math.abs(z.x) > 0.8 ? 1 : 0, 0), y = new Vector3().crossVectors(z, x).normalize();
  x.crossVectors(y, z);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

const LIT = /* glsl */`
PhysicalMaterial material;
material.diffuseColor = lit; material.metalness = shiny; material.diffuseContribution = lit * (1.0 - shiny);
material.roughness = 0.42; material.ior = 1.5; material.specularF90 = 1.0; material.specularColor = vec3(0.04); material.specularColorBlended = mix(vec3(0.04), lit, shiny);
{
  around = normalize(around - normal * dot(around, normal) + 1e-5);
  material.anisotropy = 0.8; material.alphaT = mix(pow2(material.roughness), 1.0, 0.64); material.anisotropyT = around; material.anisotropyB = cross(normal, around);
}
`;
