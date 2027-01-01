// What runs out of a big machine: oil in a jet from a burst hose, steam from a holed radiator. And tyres, which stand flat on the floor because
// rubber gives: as far as the wheel says it has sunk, and right down to the rim when the air is out.
//
//   const leaks = new Leaks({ pose, formed, models }); group.add(leaks.mesh)
//   leaks.learn(events); leaks.time(t, camera); leaks.into(clouds, t)
//   soften(built, model) → list  tyres of a machine give way to the floor; follow(list) after their bearings may have moved
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { dice, turnedBy } from './bend.js';

const G = 9.81, STEPS = 64, EVERY = 1 / 90, JETS = 3;

// A jet leaves the hole as a smooth rope; after a third of a second it has necked into threads and drops of a few centimetres, which travel with the oil
function breaks(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aJet; varying vec3 vJet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvJet = aJet;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vJet; float drop1(float x) { return fract(sin(x * 127.1) * 43758.5453); } float drops(float x) { float i = floor(x), f = fract(x); return mix(drop1(i), drop1(i + 1.0), f * f * (3.0 - 2.0 * f)); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{ float old = smoothstep(0.06, 0.42, vJet.y), n = 0.62 * drops(vJet.x * 19.0) + 0.38 * drops(vJet.x * 47.0), wide = mix(1.0, clamp(3.4 * (n - 0.36), 0.0, 1.0), old), way = vJet.z + old * 0.5 * (drops(vJet.x * 9.0) - 0.5); if (abs(way) > wide) discard; }`);
  }; m.customProgramCacheKey = () => 'big-jet';
}

export class Leaks {
  constructor({ pose, formed, models }) {
    Object.assign(this, { pose, formed, models }); this.jets = []; this.steams = []; this.puffs = []; this.seen = new Set();
    const g = new BufferGeometry(), n = JETS * STEPS * 3; this.p = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage); this.n = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage);
    const index = []; for (let j = 0; j < JETS; j++) for (let k = 0; k < STEPS - 1; k++) for (let c = 0; c < 2; c++) { const a = (j * STEPS + k) * 3 + c; index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    g.setAttribute('position', this.p); g.setAttribute('normal', this.n); this.j = new BufferAttribute(new Float32Array(n * 3), 3).setUsage(DynamicDrawUsage); g.setAttribute('aJet', this.j); g.setIndex(index);
    this.mesh = new Mesh(g, new MeshStandardMaterial({ color: '#6a3c0a', roughness: 0.12, metalness: 0, envMapIntensity: 1.2 })); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.visible = false; breaks(this.mesh.material); this.mesh.name = 'big leaks';
  }

  learn(events) {
    for (const e of [...events].sort((a, b) => a.t - b.t)) {
      if (this.seen.has(e)) continue; this.seen.add(e);
      const same = (x) => x.e.side === e.side && (x.e.item ?? x.e.wire) === (e.item ?? e.wire) && x.to === Infinity;
      if (e.e === 'spray') { if (e.on === false) { const o = this.jets.find(same); if (o) o.to = e.t; } else this.jets.push({ e, from: e.t, to: Infinity }); }
      if (e.e === 'steam') { if (e.on === false) { const o = this.steams.find(same); if (o) o.to = e.t; } else this.steams.push({ e, from: e.t, to: Infinity }); }
      if (e.e === 'burst' && e.bar < 20) this.puffs.push(e);
    }
  }

  spot(e, t) {                                                // the place in the world a leak comes from at time t, and the way it points
    const P = this.pose(e.side, t); if (!P) return null; const model = this.models[e.side], i = model.items.findIndex((x) => x.id === e.item), at = e.where ?? (e.at && Math.hypot(...e.at) > 30 ? e.at : null) ?? this.middle(e.side, i);
    const now = this.formed[e.side]?.pointAt(t, i, at) ?? at, p = turnedBy(P.q, now.map((x) => x / 1000)), d = e.dir ? turnedBy(P.q, e.dir) : [0, 0, 1];
    return { p: p.map((x, k) => x + P.p[k]), d, v: P.v };
  }
  middle(side, i) { this.middles ??= new Map(); const key = side * 1000 + i; if (!this.middles.has(key)) { const s = this.formed[side]?.built.byId.get(this.models[side].items[i]?.id)?.centre; this.middles.set(key, s ? [s.x * 1000, s.y * 1000, s.z * 1000] : [0, 0, 500]); } return this.middles.get(key); }

  time(t, camera) {
    const on = this.jets.filter((j) => t > j.from && t < j.to + 1.2).slice(-JETS); this.mesh.visible = on.length > 0; if (!on.length) return;
    const p = this.p.array, n = this.n.array; p.fill(-99); const eye = camera?.position ?? _eye;
    on.forEach((j, a) => {
      const last = Math.min(t, j.to), first = Math.floor(last / EVERY) * EVERY; let was = null;
      for (let k = 0; k < STEPS; k++) {
        const born = Math.max(j.from, k ? first - (k - 1) * EVERY : last), s = t - born, o = this.spot(j.e, born); if (!o) return;
        const pulse = 0.95 + 0.05 * Math.sin(born * 23) + 0.02 * Math.sin(born * 57), power = Math.min(1, Math.max(0.12, 1 - (born - j.from) / 2.6)), v = (j.e.of === 'oil' ? 6.2 : 4) * pulse * power;
        const wob = (x) => 0.35 * Math.sin(born * (7 + 2 * x) + x) + 0.15 * Math.sin(born * (17 + 3 * x)), V = [0, 1, 2].map((c) => o.d[c] * v + o.v[c] + wob(c) * v * 0.045), at = [o.p[0] + V[0] * s, o.p[1] + V[1] * s, o.p[2] + V[2] * s - G * s * s / 2], low = at[2] < 0.004;
        if (low) at[2] = 0.004;
        const way = was ? _w.set(was[0] - at[0], was[1] - at[1], was[2] - at[2]) : _w.set(-V[0], -V[1], -V[2] + G * s), see = _s.set(eye.x - at[0], eye.y - at[1], eye.z - at[2]).normalize(), side = _x.crossVectors(see, way.normalize()).normalize(), r = low || (was?.low) ? 0 : Math.max(0.0042 * (1 + 1.5 * Math.min(1, s * 2.5)), 0.0007 * Math.hypot(eye.x - at[0], eye.y - at[1], eye.z - at[2]));
        for (let c = 0; c < 3; c++) { const q = ((a * STEPS + k) * 3 + c) * 3, u = c - 1; for (let m = 0; m < 3; m++) { p[q + m] = at[m] + side.getComponent(m) * r * u; n[q + m] = side.getComponent(m) * u * 0.9 + see.getComponent(m) * (1 - 0.7 * Math.abs(u)); } this.j.array.set([born * 6.2 + a * 40, s, u], q); }
        at.low = low; was = at;
      }
    });
    this.p.needsUpdate = this.n.needsUpdate = this.j.needsUpdate = true;
  }

  into(clouds, t) {
    for (const j of this.steams) {
      if (t < j.from) continue; const rate = 14, lasts = 2.3;
      for (let k = Math.max(0, Math.ceil((t - lasts - j.from) * rate)); ; k++) {
        const born = j.from + k / rate; if (born > Math.min(t, j.to)) break; const o = this.spot(j.e, born); if (!o) break;
        const s = t - born, r = (x) => dice(k, 91, x), weak = Math.max(0.25, Math.exp(-(born - j.from) / 7));
        clouds.puff({ x: o.p[0] + (r(1) - 0.5) * 0.34 + (r(2) - 0.5) * 0.5 * s + o.v[0] * 0.3 * s, y: o.p[1] + (r(3) - 0.5) * 0.34 + (r(4) - 0.5) * 0.5 * s + o.v[1] * 0.3 * s, z: o.p[2] + 0.1 + 1.15 * s * Math.exp(-0.18 * s), r: 0.09 + 0.34 * s ** 0.7 * (0.8 + 0.5 * r(5)), alpha: 0.26 * weak * (1 - Math.exp(-s / 0.07)) * (1 - s / lasts) ** 1.3, turn: 6.28 * r(6) + 0.6 * s, tone: 1, bright: 1.05 });
      }
    }
    for (const e of this.puffs) {
      const s = t - e.t; if (s < 0 || s > 1.8) continue; const o = this.spot(e, e.t); if (!o) continue;
      for (let k = 0; k < 9; k++) { const r = (x) => dice(k, Math.round(e.t * 100), x), a = 6.283 * r(1), go = 1 - Math.exp(-s / 0.22); clouds.puff({ x: o.p[0] + Math.cos(a) * 0.75 * go * r(2), y: o.p[1] + Math.sin(a) * 0.75 * go * r(2), z: o.p[2] + 0.2 * go + 0.8 * s * r(3), r: 0.12 + 0.42 * go, alpha: 0.3 * (1 - Math.exp(-s / 0.03)) * (1 - s / 1.8) ** 2, turn: 6.283 * r(4), tone: 1, bright: 1.05 }); }
    }
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const _eye = new Vector3(0, -10, 2), _w = new Vector3(), _s = new Vector3(), _x = new Vector3();

// ---------------------------------------------------------------------------------------------------------- tyres

const SOFT = /* glsl */`
{
  vec4 w = modelMatrix * vec4(transformed, 1.0); vec3 mid = (modelMatrix * vec4(uTyreAt, 1.0)).xyz, axle = normalize(mat3(modelMatrix) * uTyreAxis);
  float sunk = clamp(uTyreR - mid.z, 0.0, uTyreR * 0.5);
  if (sunk > 0.0005 && abs(axle.z) < 0.5 && mid.z > 0.0) {
    float across = dot(w.xyz - mid, axle), high = max(w.z, 0.0), near = exp(-high / (0.35 * uTyreR)) * (1.0 - smoothstep(0.35 * uTyreR, 0.95 * uTyreR, length((w.xyz - mid - axle * across).xy)));
    w.xyz += axle * sign(across) * sunk * 0.42 * near * smoothstep(0.0, 0.03, abs(across));
    if (w.z < 0.001) w.z = 0.001; else w.z += sunk * 0.12 * near * step(0.02, high);
    transformed = (inverse(modelMatrix) * w).xyz;
  }
}`;
export function follow(tyres) { for (const { link, own } of tyres) if (own.at !== link.at) { own.at = link.at; own.uTyreAt.value.fromArray(link.at).multiplyScalar(0.001); own.uTyreAxis.value.fromArray(link.axis).normalize(); } }
const SOFT_ON = new WeakMap();                                 // material → its tyre: a machine that was put aside for a replay comes back with it
export function soften(built, model) {
  const all = [];
  for (const s of built.states) {
    const spec = s.spec, link = model.links[spec.link]; if (!link?.wheel || spec.look !== 'rubber') continue; const worn = SOFT_ON.get(s.material); if (worn) { all.push(worn); continue; }
    const at = new Vector3().fromArray(link.at).multiplyScalar(0.001), axis = new Vector3().fromArray(link.axis).normalize(), pos = s.node.geometry.attributes.position; let R = 0; const v = new Vector3();
    for (let k = 0; k < pos.count; k += 7) { v.fromBufferAttribute(pos, k).sub(at); R = Math.max(R, v.addScaledVector(axis, -v.dot(axis)).length()); }
    const own = { uTyreAt: { value: at }, uTyreAxis: { value: axis }, uTyreR: { value: R } }, before = s.material.onBeforeCompile, key = s.material.customProgramCacheKey; s.material.userData.soft = true; const tyre = { link, own }; SOFT_ON.set(s.material, tyre); all.push(tyre);
    s.material.onBeforeCompile = (shader, r) => { before.call(s.material, shader, r); Object.assign(shader.uniforms, { uTyreAt: own.uTyreAt, uTyreAxis: own.uTyreAxis, uTyreR: own.uTyreR }); shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uTyreAt, uTyreAxis; uniform float uTyreR;').replace('#include <project_vertex>', SOFT + '\n#include <project_vertex>'); };
    s.material.customProgramCacheKey = () => key.call(s.material) + '-soft'; s.material.needsUpdate = true;
  }
  return all;
}
