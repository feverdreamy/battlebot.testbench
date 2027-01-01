// What stays on the concrete: craters, cracks and puddles, as the tape says. Flat pictures laid on the floor, one draw call for all of them.
//
//   const floor = new Floor(); group.add(floor.mesh)
//   floor.learn(events); floor.time(t, ring)       ring: how fast the ground moves at the puddles (mm/s): over 2 water gets rings
import { CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Vector2 } from 'three';
import { dice } from './bend.js';

const MOST = 160, OF = { crater: 0, crack: 1, oil: 2, water: 3, fuel: 4 };

const FRAG = /* glsl */`
float cell2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soft2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cell2(i), cell2(i + vec2(1.0, 0.0)), f.x), mix(cell2(i + vec2(0.0, 1.0)), cell2(i + vec2(1.0)), f.x), f.y); }
float many2(vec2 p) { return soft2(p) * 0.55 + soft2(p * 2.1 + 7.0) * 0.29 + soft2(p * 4.3 + 3.0) * 0.16; }
float rim2(vec2 p, float seed) { vec2 w = p / max(length(p), 1e-5); return 0.60 + 0.37 * (soft2(w * 1.3 + seed) + soft2(w * 3.1 - seed)) + 0.13 * (soft2(w * 9.0 + seed) - 0.5); }
`;

export class Floor {
  /** sun: how far the strongest lamp throws a shadow for each metre of height, x and y. */
  constructor({ sun = [-0.43, 0.64] } = {}) {
    const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(2, 2); g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('normal', plane.attributes.normal);
    this.a = new Float32Array(MOST * 4); this.b = new Float32Array(MOST * 4); this.c = new Float32Array(MOST * 4);
    for (const [n, x] of [['aAt', this.a], ['aHow', this.b], ['aOf', this.c]]) g.setAttribute(n, new InstancedBufferAttribute(x, 4)); g.instanceCount = 0;
    this.u = { uTape: { value: 0 }, uRing: { value: 0 }, uSun: { value: new Vector2(...sun) } }; this.events = []; this.shown = -1;
    const m = this.material = new MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aAt, aHow, aOf; uniform float uTape; varying vec2 vAt; varying vec4 vHow, vOf;`)
        // aAt: middle x y, half length, half width. aHow: turn, seed, depth (m), radius of the thing in the quad. aOf: kind, from, grows in, how much of it was there before
        .replace('#include <begin_vertex>', `float c = cos(aHow.x), d = sin(aHow.x); vAt = position.xy * aAt.zw; vHow = aHow; vOf = aOf; vec3 transformed = uTape < aOf.y ? vec3(0.0, 0.0, -9.0) : vec3(aAt.xy + mat2(c, d, -d, c) * vAt, 0.0015 + 0.0004 * aOf.x);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTape, uRing; uniform vec2 uSun; varying vec2 vAt; varying vec4 vHow, vOf; vec3 markLean; float markCover, markRough, markKeep;\n' + FRAG)
        .replace('#include <color_fragment>', /* glsl */`
{
  int kind = int(vOf.x + 0.5); float px = max(length(dFdx(vAt)), length(dFdy(vAt))), seed = vHow.y * 91.0; markLean = vec3(0.0); markCover = 0.0; markRough = 0.95; markKeep = 0.0; vec3 tone = vec3(0.2);
  if (kind == 0) {                                          // a bowl with stones in it, lighter than the trodden face, dust round about
    float R = vHow.w, a = atan(vAt.y, vAt.x), r = length(vAt), ragged = R * rim2(vAt, seed), in01 = r / ragged; float lc = cos(vHow.x), ls = sin(vHow.x); vec2 up2 = vAt - mat2(lc, -ls, ls, lc) * uSun * vHow.z * 1.6; float shade2 = smoothstep(0.97, 1.03, length(up2) / (R * rim2(up2, seed)));
    float e = 0.004 + px * 0.5, h0 = many2(vAt * 34.0 + seed), hx = many2((vAt + vec2(e, 0.0)) * 34.0 + seed), hy = many2((vAt + vec2(0.0, e)) * 34.0 + seed);
    float bowl = 1.0 - smoothstep(0.55, 1.0, in01); vec2 out2 = vAt / max(r, 1e-4);
    markLean.xy = -out2 * smoothstep(0.35, 0.95, in01) * step(in01, 1.0) * clamp(vHow.z / R * 8.0, 0.25, 1.9) + vec2(h0 - hx, h0 - hy) / e * 0.022 * step(in01, 1.0);
    float body = 1.0 - smoothstep(1.0 - px / ragged * 2.0, 1.0 + px / ragged, in01), stone = smoothstep(0.52, 0.60, many2(vAt * 62.0 + seed));
    tone = mix(vec3(0.40, 0.385, 0.36), mix(vec3(0.23, 0.22, 0.21), vec3(0.46, 0.44, 0.41), cell2(floor(vAt * 62.0))), stone) * (0.62 + 0.6 * h0) * mix(1.0, 0.62, clamp(vHow.z / 0.03, 0.0, 1.0) * 0.75 * bowl) * mix(1.0, 0.36, shade2 * step(in01, 1.0));
    float halo = (1.0 - smoothstep(1.0, 2.7, in01 + 0.6 * h0)) * 0.16 * (1.0 - body); tone = mix(vec3(0.44, 0.425, 0.40), tone, body); markCover = max(body, halo); markKeep = markCover;
  } else if (kind == 1) {                                    // a crack: it wanders, narrows and stops
    float L = vHow.w, x = (vAt.x + L) / (2.0 * L), way = (soft2(vec2(vAt.x * 7.0 + seed, seed)) - 0.5) * 0.10 + (soft2(vec2(vAt.x * 31.0, seed)) - 0.5) * 0.026; way *= smoothstep(0.0, 0.12, x);
    float grown = mix(vOf.w, 1.0, clamp((uTape - vOf.y) / 0.03, 0.0, 1.0)), wide = (0.0032 * (1.0 - x) + 0.0007) * step(x, grown), d = abs(vAt.y - way), line = clamp((wide + px * 0.5 - d) / px, 0.0, 1.0) * clamp(2.0 * wide / px, 0.0, 1.0);
    float chip = smoothstep(0.62, 0.72, soft2(vec2(vAt.x * 46.0, vAt.y * 46.0 + seed))) * (1.0 - smoothstep(wide, wide + 0.012, d)) * step(x, 0.8);
    tone = mix(vec3(0.34, 0.33, 0.305), vec3(0.012), line); markCover = max(line, chip * 0.32 * clamp(0.004 / px, 0.0, 1.0)) * smoothstep(1.0, 0.94, x); markKeep = markCover;
  } else {                                                   // a puddle: nothing of its own but what it mirrors, and it darkens the stone
    float R = vHow.w * mix(vOf.w, 1.0, 1.0 - exp(-max(uTape - vOf.y, 0.0) / vOf.z)), a = atan(vAt.y, vAt.x), r = length(vAt), edge = R * (0.68 + 0.46 * many2(vec2(vAt / vHow.w * 1.7 + seed)) + 0.10 * soft2(vec2(vAt / vHow.w * 7.0 - seed)));
    float in01 = (edge - r) / 0.022, film = clamp(in01, 0.0, 1.0), damp = kind == 3 ? smoothstep(-2.6, 0.0, in01) * 0.4 : 0.0;
    markLean.xy = vAt / max(r, 1e-4) * (1.0 - smoothstep(0.0, 1.4, in01)) * film * 0.30;
    float wave = uRing > 2.0 ? min((uRing - 2.0) / 40.0, 0.25) * (kind == 2 ? 0.008 : 0.026) * clamp(0.005 / px, 0.0, 1.0) : 0.0;
    for (int k = 0; k < 3; k++) { vec2 from = R * 0.9 * vec2(cos(seed + 2.1 * float(k)), sin(seed * 1.7 + 2.1 * float(k))), way = vAt - from; float far = max(length(way), 1e-3); markLean.xy += way / far * wave / float(1 + 2 * k) * sin(far * (118.0 + 21.0 * float(k)) - uTape * 75.0 + float(k)) * film; }
    tone = kind == 2 ? vec3(0.010, 0.007, 0.004) : vec3(0.004); markCover = film; markRough = kind == 2 ? 0.055 : 0.03; markKeep = max(film * (kind == 2 ? 0.90 : kind == 3 ? 0.46 : 0.40), damp * (1.0 - film));
    if (kind == 4) tone += film * 0.022 * smoothstep(0.35, 0.7, soft2(vAt * 3.1 - seed)) * (0.5 + 0.5 * cos(vec3(0.0, 2.1, 4.2) + 11.0 * many2(vAt * 1.4 + seed) + 0.12 * in01));
  }
  if (markCover + markKeep < 0.004) discard;
  diffuseColor.rgb = tone;
}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = markRough;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal - (viewMatrix * vec4(markLean.x * cos(vHow.x) - markLean.y * sin(vHow.x), markLean.x * sin(vHow.x) + markLean.y * cos(vHow.x), 0.0, 0.0)).xyz);')
        .replace('#include <opaque_fragment>', 'outgoingLight /= 1.0 + 0.45 * max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); gl_FragColor = vec4(outgoingLight * markCover, markKeep);').replace('#include <premultiplied_alpha_fragment>', '');
    };
    m.customProgramCacheKey = () => 'big-floor';
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1; this.mesh.name = 'big floor marks';
  }

  learn(events) {
    let news = false; for (const e of events) if (['crater', 'crack', 'wet'].includes(e.e) && !this.events.includes(e)) { this.events.push(e); news = true; }
    if (!news) return; this.events.sort((a, b) => a.t - b.t); this.shown = -1;
  }

  time(t, ring = 0) {
    this.u.uTape.value = t; this.u.uRing.value = ring; let upto = 0; for (const e of this.events) if (e.t <= t) upto++; else break;
    if (upto === this.shown) return; this.shown = upto; const { a, b, c } = this; let n = 0;
    const put = (x, y, l, w, turn, seed, deep, r, kind, from, grows, was = 0) => { if (n >= MOST) return; a.set([x, y, l, w], 4 * n); b.set([turn, seed, deep, r], 4 * n); c.set([kind, from, grows, was], 4 * n); n++; };
    // the same number again: that puddle or crack has grown. Only the last of them is drawn, from where it was before
    const last = new Map(); for (const e of this.events.slice(0, upto)) { const key = e.id == null ? e : `${e.e} ${e.id}`; last.set(key, { e, was: last.get(key)?.e }); } const before = new Map([...last.values()].map((x) => [x.e, x.was]));
    const seen = [...before.keys()], order = { wet: 0, crack: 1, crater: 2 };
    for (const e of seen.sort((p, q) => order[p.e] - order[q.e] || p.t - q.t)) {
      const s = dice(Math.round(e.at[0] * 100), Math.round(e.at[1] * 100), Math.round((e.id == null ? e.r : 0) * 100)), was = before.get(e);
      if (e.e === 'crater') put(e.at[0], e.at[1], e.r * 3, e.r * 3, s * 6.283, s, (e.deep ?? 10) / 1000, e.r, OF.crater, e.t, 1);
      else if (e.e === 'wet') put(e.at[0], e.at[1], e.r * 1.35, e.r * 1.35, 0, dice(3, Math.round(e.at[0] * 2), Math.round(e.at[1] * 2)), 0, e.r, OF[e.of] ?? OF.water, e.t, 0.8, was ? was.r / e.r : 0.25);
      else for (const [k, [turn, long]] of (e.rays ?? []).entries()) { const from = e.r * 0.55, half = (long - from) / 2; if (half > 0.01) put(e.at[0] + Math.cos(turn) * (from + half), e.at[1] + Math.sin(turn) * (from + half), half, 0.09, turn, dice(k, Math.round((e.id == null ? e.t : e.id) * 100), 5), 0, half, OF.crack, e.t, 1, was?.rays?.[k] ? Math.max(0, was.rays[k][1] - from) / (2 * half) : 0); }
    }
    const g = this.mesh.geometry; g.instanceCount = n; this.mesh.visible = n > 0; for (const k of ['aAt', 'aHow', 'aOf']) g.attributes[k].needsUpdate = true;
  }
  /** Where the puddles are, to know how much the ground shakes there. */
  water(t) { const w = this.events.filter((e) => e.e === 'wet' && e.t <= t); return w.length ? w.at(-1).at : null; }
  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}
