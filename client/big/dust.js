// What flies off: flakes of paint from the very lines where a sheet has folded, crumbs out of a crater, and the dust that hangs over both.
// How much follows from the joules (big-physics 4.4): half a square centimetre of paint a joule, a gram of concrete dust for 40 J.
// Every bit knows from the start where and when it lands, so any moment can be drawn without the moments before it.
//
//   const dust = new Dust({ pose, formed, models });  group.add(dust.group)
//   dust.learn(events); dust.time(t); dust.into(clouds, t)
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { dice, turnedBy } from './bend.js';

const G = 9.81, FLAKES = 2400, CRUMBS = 700, WIDE = 12;      // numbers for each bit: start xyz t0 | speed xyz lands | size seed tone drag
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

const FLIGHT = /* glsl */`
#include <common>
attribute vec4 aStart, aGo, aBit; attribute vec3 aTone; uniform float uTape; varying vec3 vBit; varying float vOver;
mat3 bitTurn; 
vec3 bitAt() {
  float s = min(uTape - aStart.w, aGo.w), k = aBit.w, e = (1.0 - exp(-k * s)) / k;
  return aStart.xyz + vec3(aGo.xy * e, (aGo.z + ${G} / k) * e - ${G} * s / k);
}
void bitSpin() {
  float s = min(uTape - aStart.w, aGo.w) - aGo.w, a = s * (9.0 + 26.0 * fract(aBit.y * 7.3)), h = aBit.y * 6.2832; vec3 n = normalize(vec3(cos(h), sin(h), 0.35 * sin(5.0 * h)));
  float c = cos(a), d = sin(a), u = cos(h * 3.0), v = sin(h * 3.0);
  mat3 K = mat3(0.0, n.z, -n.y, -n.z, 0.0, n.x, n.y, -n.x, 0.0);
  bitTurn = (mat3(1.0) + d * K + (1.0 - c) * K * K) * mat3(u, v, 0.0, -v, u, 0.0, 0.0, 0.0, 1.0);
}`;

function bits(most, shape, look) {
  const g = new InstancedBufferGeometry(), rows = { aStart: new Float32Array(most * 4), aGo: new Float32Array(most * 4), aBit: new Float32Array(most * 4), aTone: new Float32Array(most * 3) }, tape = { value: 0 };
  g.setAttribute('position', shape.attributes.position); g.setAttribute('normal', shape.attributes.normal);
  for (const [n, a] of Object.entries(rows)) g.setAttribute(n, new InstancedBufferAttribute(a, n === 'aTone' ? 3 : 4));
  g.instanceCount = 0;
  const m = new MeshStandardMaterial({ side: DoubleSide, roughness: look.rough, metalness: look.metal ?? 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTape = tape;
    s.vertexShader = s.vertexShader.replace('#include <common>', FLIGHT).replace('#include <beginnormal_vertex>', 'bitSpin(); vec3 objectNormal = bitTurn * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = uTape < aStart.w ? vec3(0.0, 0.0, -9.0) : bitAt() + bitTurn * (position * aBit.x' + (look.back ? '' : ' * vec3(1.0, 0.55 + 0.45 * fract(aBit.y * 17.0), 0.35 + 0.6 * fract(aBit.y * 29.0))') + '); vBit = aTone;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBit;').replace('#include <color_fragment>', look.back ? 'diffuseColor.rgb = gl_FrontFacing ? vBit : vec3(0.20, 0.20, 0.195);' : 'diffuseColor.rgb = vBit;');
  };
  m.customProgramCacheKey = () => 'big-bits' + (look.back ? '-flake' : '');
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true;
  return { mesh, rows, tape, most };
}
function shapeOf(points, faces) {
  const p = [], g = new BufferGeometry(); for (const f of faces) for (const k of f) p.push(...points[k]); g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3)); g.computeVertexNormals(); return g;
}
const flake = () => shapeOf([[-0.62, -0.05, 0.09], [-0.16, -0.3, 0.0], [0.5, -0.34, 0.12], [0.3, 0.12, 0.02], [-0.1, 0.44, 0.1], [0, 0, 0.004]], [[5, 0, 1], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 0]]);
const crumb = () => shapeOf([[-0.42, -0.30, 0.02], [0.36, -0.44, 0.0], [0.47, 0.26, 0.03], [-0.25, 0.42, 0.0], [-0.30, -0.36, 0.41], [0.29, -0.22, 0.52], [0.21, 0.31, 0.33], [-0.36, 0.17, 0.47]], [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]]);

/** When it touches the floor: with drag k, from height z at speed v. */
function lands(z, v, k) { let a = 0, b = 6; const h = (s) => z + (v + G / k) * (1 - Math.exp(-k * s)) / k - G * s / k; if (h(b) > 0) return b; for (let n = 0; n < 26; n++) { const m = (a + b) / 2; if (h(m) > 0 || m < 1e-3) a = m; else b = m; } return b; }

export class Dust {
  constructor({ pose, formed, models }) {
    Object.assign(this, { pose, formed, models }); this.group = new Group(); this.group.name = 'big dust'; this.events = []; this.clouds = []; this.upto = -2;
    this.flakes = bits(FLAKES, flake(), { rough: 0.45, back: true }); this.crumbs = bits(CRUMBS, crumb(), { rough: 0.95 }); this.group.add(this.flakes.mesh, this.crumbs.mesh);
  }

  learn(events) {
    let news = false;
    for (const e of events) {
      if (this.events.some((x) => x.e === e) || !['form', 'crater', 'hit', 'crack'].includes(e.e)) continue;
      if (e.e === 'hit' && !((e.how === 'wall' || e.how === 'floor' || e.floor) && e.J > 1500)) continue;
      this.events.push({ e, t: e.t - (e.e === 'form' ? (e.ms ?? 0) / 1000 : 0), flakes: null, crumbs: null }); news = true;
    }
    if (news) { this.events.sort((a, b) => a.t - b.t); this.upto = -2; this.clouds = this.events.flatMap(({ e }) => this.cloudOf(e)); }
  }

  // Paint comes off along the seams that have turned or been pressed together in this form
  *flakesOf(e) {
    const formed = this.formed[e.side], model = this.models[e.side], k = formed.forms.findIndex((f) => f.e === e), out = []; if (k < 0) return out;
    const now = formed.state(k), before = formed.state(k - 1), lines = []; let all = 0;
    for (const { i } of e.items ?? []) {
      const p = formed.parts[i], spec = model.items[i], s = now.get(i); if (!p?.grid || !s || !(spec.finish || spec.look === 'steel-scale')) continue;
      const old = before.get(i)?.table, t = s.table;
      p.grid.seams.forEach((q) => { const [a, b] = p.grid.grid[q.i], along = p.grid.grid[q.j][0] !== a, n = along ? a * t.nb + b : a * (t.nb - 1) + b, x = (along ? t.seamA : t.seamB)[n], y = old && (along ? old.seamA : old.seamB)[n]; const much = Math.hypot(x.bentU - (y?.bentU ?? 0), x.bentV - (y?.bentV ?? 0)) + (x.high - (y?.high ?? 0)) * 0.05 + (x.torn && !y?.torn ? 0.6 : 0), long = Math.max(q.w1, q.w2); if (much > 0.05) { lines.push({ i, q, w: much * long }); all += much * long; } });
    }
    if (!all) return out;
    const many = Math.min(FLAKES / 2, Math.round((0.5 * (e.spent ?? 0)) / 9)), long = (e.ms ?? 30) / 1000, tone = new Color(), seed = Math.round(e.t * 1000);
    let have = 0, n = 0;
    for (const l of lines) {
      have += (many * l.w) / all; const spec = model.items[l.i], u = l.q.w1 >= l.q.w2 ? l.q.u : l.q.v, wide = Math.max(l.q.w1, l.q.w2); tone.set(spec.finish && spec.colour ? spec.colour : '#23262b');
      for (; n < have; n++) {
        if (n % 40 === 39) yield null; const r = (j) => dice(n, seed, j), s = (r(1) - 0.5) * wide, at = l.q.o.map((x, c) => x + u[c] * s), t = e.t - long * (1 - r(2) ** 0.7), P = this.pose(e.side, t), p = P && turnedBy(P.q, now.get(l.i).table ? this.formed[e.side].at(k, l.i, at).map((x) => x / 1000) : [0, 0, 0]); if (!P) continue;
        const a = r(3) * 6.283, fast = 0.6 + 4.6 * r(4) ** 2, v = [Math.cos(a) * fast + P.v[0] * 0.5, Math.sin(a) * fast + P.v[1] * 0.5, 0.4 + 3.2 * r(5)], z = p[2] + P.p[2], drag = 1.2 + 3.5 * r(6), size = 0.004 + 0.021 * r(7) ** 3.2;
        out.push([p[0] + P.p[0], p[1] + P.p[1], z, t, v[0], v[1], v[2], lands(z - 0.004, v[2], drag), size, r(8), 0, drag, tone.r * (0.85 + 0.25 * r(9)), tone.g * (0.85 + 0.25 * r(9)), tone.b * (0.85 + 0.25 * r(9))]);
      }
    }
    return out;
  }
  crumbsOf(e) {
    if (e.e !== 'crater') return []; const out = [], seed = Math.round(e.t * 1000), many = Math.min(CRUMBS / 3, Math.round((e.mm3 ?? 0) / 2200));
    for (let n = 0; n < many; n++) { const r = (j) => dice(n, seed, j), a = r(1) * 6.283, d = e.r * Math.sqrt(r(2)), fast = 0.7 + 4.2 * r(3) ** 2, v = 0.5 + 4.4 * r(4) ** 1.6, size = 0.004 + 0.036 * r(5) ** 3, g = 0.30 + 0.22 * r(6); out.push([e.at[0] + Math.cos(a) * d, e.at[1] + Math.sin(a) * d, 0.02, e.t, Math.cos(a) * fast, Math.sin(a) * fast, v, lands(0.02, v, 0.4), size, r(7), 0, 0.4, g, g * 0.97, g * 0.92]); }
    return out;
  }

  // The dust itself: a few big puffs, thrown at the root of the energy and then hanging there
  cloudOf(e) {
    const E = e.e === 'crater' ? (e.mm3 ?? 0) / 33 : e.e === 'hit' && e.how === 'wall' ? e.J * 0.02 : 0, kg = E / 40000; if (kg < 0.004) return [];
    const R = clamp(1.7 * (kg / 0.4) ** 0.33, 0.25, 2.1), many = Math.round(6 + 9 * clamp(kg / 0.3)), seed = Math.round(e.t * 1000), wall = e.how === 'wall' ? e.dir : null;
    return Array.from({ length: many }, (_, n) => { const r = (j) => dice(n, seed, j), a = r(1) * 6.283, out = R * (0.25 + 0.75 * r(2)); return { t: e.t, x: e.at[0], y: e.at[1], z: Math.max(0.05, e.at[2]), vx: Math.cos(a) * out + (wall ? wall[0] * R * 0.9 : 0), vy: Math.sin(a) * out + (wall ? wall[1] * R * 0.9 : 0), up: R * (0.05 + 0.3 * r(3) ** 2), r: R * (0.26 + 0.3 * r(4)), lasts: 2.4 + 1.8 * r(5), alpha: clamp(0.1 + 0.18 * kg / 0.3, 0, 0.27), turn: r(6) * 6.283 }; });
  }
  into(clouds, t) {
    for (const c of this.clouds) { const s = t - c.t; if (s < 0 || s > c.lasts * 1.5) continue; const go = 1 - Math.exp(-s / 0.42), slow = 1 - Math.exp(-s / 2.5); clouds.puff({ x: c.x + c.vx * go, y: c.y + c.vy * go, z: c.z + c.up * go + 0.16 * slow, r: c.r * (0.22 + 0.78 * go + 0.25 * slow), alpha: c.alpha * (1 - Math.exp(-s / 0.05)) * Math.exp(-((s / c.lasts) ** 2) * 1.6) * (1 - 0.35 * go), turn: c.turn + 0.14 * s, tone: 0 }); }
  }

  // Lays the bits of the last few events into the card. The same events for the same moment, whichever way one came there
  time(t) {
    this.flakes.tape.value = this.crumbs.tape.value = t;
    let upto = -1; for (let k = 0; k < this.events.length; k++) if (this.events[k].t < t + 0.15) upto = k; if (upto === this.upto) return; this.upto = upto;
    for (const [name, b, of] of [['flakes', this.flakes, (e, x) => (e.e === 'form' ? this.finish(x) : [])], ['crumbs', this.crumbs, (e) => this.crumbsOf(e)]]) {
      let n = 0;
      for (let k = upto; k >= 0 && n < b.most; k--) {
        const x = this.events[k]; const list = (x[name] ??= of(x.e, x));
        for (const r of list) { if (n >= b.most) break; b.rows.aStart.set(r.slice(0, 4), 4 * n); b.rows.aGo.set(r.slice(4, 8), 4 * n); b.rows.aBit.set(r.slice(8, 12), 4 * n); b.rows.aTone.set(r.slice(12, 15), 3 * n); n++; }
      }
      const g = b.mesh.geometry; g.instanceCount = n; b.mesh.visible = n > 0; for (const a of Object.keys(b.rows)) g.attributes[a].needsUpdate = true;
    }
  }
  /** Gets the bits of the next second ready ahead of time. */
  work(t, until = Infinity) { for (const x of this.events) if (x.t > t && x.t < t + 4 && !x.flakes) { if (x.e.e !== 'form') { x.flakes = []; continue; } if (!this.finish(x, until)) return true; } return false; }
  finish(x, until = Infinity) { x.run ??= this.flakesOf(x.e); for (;;) { const r = x.run.next(); if (r.done) { x.run = null; return (x.flakes = r.value); } if (performance.now() > until) return null; } }
  dispose() { for (const b of [this.flakes, this.crumbs]) { b.mesh.geometry.dispose(); b.mesh.material.dispose(); } }
}
