// Works out once where every corner of a bent machine is now, on the graphics card, and keeps it in two textures. The pictures, the shadows and
// whatever else draws the machine then only look it up: a wreck that lies still costs what a whole machine costs. While metal is soft this
// runs once a picture, after a form once.
//
//   const skins = new Skins({ uBig })               the numbers of the machine (formed.js)
//   const slot = skins.slot(mesh, at)               at: { value: where the numbers of this part begin }. slot.u goes into its material
//   skins.want(slot, on)                            its numbers or its triangles have changed. on false: it is whole again
//   skins.ahead(slot, geometry)                     triangles needed soon: a few parts in each quiet picture
//   skins.run(renderer)                             before the picture
//   skins.read(renderer, slot, corner) → [x, y, z, strain]     mm, for the test
import { BufferGeometry, Camera, FloatType, GLSL3, NearestFilter, NoBlending, Points, RGBAFormat, Scene, ShaderMaterial, WebGLRenderTarget } from 'three';
import { BEND } from './bendgl.js';

export const ACROSS = 2048;

const VERTEX = /* glsl */`
in float aSide; uniform float uStart, uHigh; out vec4 vPlace, vLean;
${BEND}
void main() {
  vec3 p = position * 1000.0, u = normalize(abs(normal.z) < 0.7 ? vec3(-normal.y, normal.x, 0.0) : vec3(0.0, -normal.z, normal.y)), w = cross(normal, u);
  vec4 all[3]; for (int n = 0; n < 3; n++) all[n] = bent(p + (n == 1 ? 0.6 * u : n == 2 ? 0.6 * w : vec3(0.0)), aSide);
  vec3 a = (all[1].xyz - all[0].xyz) / 0.6, b = (all[2].xyz - all[0].xyz) / 0.6, n = cross(a, b); n = dot(n, n) > 1e-8 ? normalize(n) : normal;
  // the way that u now points, as an angle about the new normal
  a = normalize(a - n * dot(n, a) + 1e-7 * u); vec3 e = normalize(abs(n.z) < 0.7 ? vec3(-n.y, n.x, 0.0) : vec3(0.0, -n.z, n.y));
  vPlace = all[0]; vLean = vec4(n, atan(dot(a, cross(n, e)), dot(a, e)));
  int k = gl_VertexID + int(uStart); gl_PointSize = 1.0; gl_Position = vec4((float(k % ${ACROSS}) + 0.5) / ${ACROSS}.0 * 2.0 - 1.0, (float(k / ${ACROSS}) + 0.5) / uHigh * 2.0 - 1.0, 0.0, 1.0);
}`;
const FRAGMENT = 'in vec4 vPlace, vLean; layout(location = 0) out vec4 oPlace; layout(location = 1) out vec4 oLean; void main() { oPlace = vPlace; oLean = vLean; }';

/** For the materials: vec4 bigPlace (mm, strain), vec3 bigN, mat3 bigTurnM (from the whole part to the bent one). */
export const LOOKUP = /* glsl */`uniform highp sampler2D uSkinP, uSkinN; uniform float uSkinAt;`;
export const PLACE = /* glsl */`
vec4 bigPlace = vec4(position * 1000.0, 0.0); int bigK = gl_VertexID + int(uSkinAt); ivec2 bigAt = ivec2(bigK % ${ACROSS}, bigK / ${ACROSS}); if (uSkinAt >= 0.0) bigPlace = texelFetch(uSkinP, bigAt, 0);
`;
export const LEAN = /* glsl */`
vec3 bigN = normal; mat3 bigTurnM = mat3(1.0);
if (uSkinAt >= 0.0) {
  vec4 l = texelFetch(uSkinN, bigAt, 0); bigN = l.xyz;
  vec3 u = normalize(abs(normal.z) < 0.7 ? vec3(-normal.y, normal.x, 0.0) : vec3(0.0, -normal.z, normal.y)), e = normalize(abs(bigN.z) < 0.7 ? vec3(-bigN.y, bigN.x, 0.0) : vec3(0.0, -bigN.z, bigN.y)), a = cos(l.w) * e + sin(l.w) * cross(bigN, e);
  bigTurnM = mat3(a, cross(bigN, a), bigN) * transpose(mat3(u, cross(normal, u), normal));
}
`;

// Three uploads every attribute on a geometry, including the paint, edges and bevels
// that this pass never reads. A hit on a whole machine meant hundreds of extra uploads.
// Share the actual attributes with the part, and let go of the view when the part goes.
const pointViews = new WeakMap();
function pointsOf(g) {
  if (pointViews.has(g)) return pointViews.get(g);
  const view = new BufferGeometry().setIndex(g.index);
  for (const name of ['position', 'normal', 'aSide']) if (g.attributes[name]) view.setAttribute(name, g.attributes[name]);
  const gone = () => { g.removeEventListener('dispose', gone); pointViews.delete(g); view.dispose(); };
  g.addEventListener('dispose', gone); pointViews.set(g, view); return view;
}

export class Skins {
  constructor(numbers) { this.numbers = numbers; this.u = { uSkinP: { value: null }, uSkinN: { value: null } }; this.slots = new Set(); this.asked = new Set(); this.later = []; this.used = 0; this.high = 0; this.scene = new Scene(); this.scene.matrixWorldAutoUpdate = false; this.camera = new Camera(); this.told = { corners: 0, times: 0 }; }

  // The live machine and replay alternate. Its original material still
  // reads the same uniform on return. Reuse the outgoing slot's room too.
  bindings = new WeakMap();
  slot(mesh, at, previous) {
    const material = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { ...this.numbers, uBigAt: at, uStart: { value: 0 }, uHigh: this.uHigh ??= { value: 1 } } });
    const dots = new Points(mesh.geometry, material); dots.frustumCulled = false; dots.matrixAutoUpdate = false; dots.visible = false; this.scene.add(dots);
    const u = this.bindings.get(mesh) ?? { ...this.u, uSkinAt: { value: -1 } };
    this.bindings.set(mesh, u);
    const slot = { mesh, dots, start: previous?.start ?? 0, room: previous?.room ?? 0, on: false, u }; this.slots.add(slot); return slot;
  }
  ahead(slot, geometry) { this.later.push([slot, geometry]); }
  gone(geometry) { this.later = this.later.filter((x) => x[1] !== geometry); }
  drop(slot) { this.slots.delete(slot); this.asked.delete(slot); this.later = this.later.filter((x) => x[0] !== slot); slot.dots.removeFromParent(); slot.dots.material.dispose(); slot.u.uSkinAt.value = -1; }
  want(slot, on = true) { slot.on = on; if (on) this.asked.add(slot); else { this.asked.delete(slot); slot.u.uSkinAt.value = -1; } }

  // Each part keeps its stretch of the textures. When there is no room left all of them are laid out again
  make_room() {
    for (const s of this.asked) { const n = s.mesh.geometry.attributes.position.count; if (n > s.room) { s.room = Math.ceil(n * 1.1); s.start = this.used; this.used += s.room; } }
    if (this.target && this.used <= this.high * ACROSS) return;
    this.used = 0; for (const s of this.slots) if (s.room || this.asked.has(s)) { s.room = Math.ceil(s.mesh.geometry.attributes.position.count * 1.1); s.start = this.used; this.used += s.room; if (s.on) this.asked.add(s); }
    this.high = Math.min(4096, Math.max(16, Math.ceil((this.used * 1.25) / ACROSS))); this.target?.dispose();
    this.target = new WebGLRenderTarget(ACROSS, this.high, { count: 2, type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, generateMipmaps: false });
    [this.u.uSkinP.value, this.u.uSkinN.value] = this.target.textures; this.uHigh.value = this.high;
  }

  run(renderer) {
    if (!renderer || (!this.asked.size && !this.later.length)) return false; let corners = 0; const early = [];
    if (this.asked.size) this.make_room();
    else {
      // A single blow can change 180 parts. One upload per picture doesn't get them
      // there in time at 20 fps. Draw just three points each, outside the texture.
      let left = 48000;
      while (this.later.length && early.length < 8 && left > 0) {
        const [s, g] = this.later[0];
        if (s.dots.visible) break;
        this.later.shift(); if (pointViews.has(g)) continue;
        early.push(s); left -= g.attributes.position.count;
        s.dots.geometry = pointsOf(g); s.dots.geometry.setDrawRange(0, 3); s.dots.visible = true; s.dots.material.uniforms.uStart.value = 1e8;
      }
      if (!early.length) return false;
      this.target ?? this.make_room();
    }
    for (const s of this.asked) { s.dots.geometry = pointsOf(s.mesh.geometry); s.dots.visible = true; s.dots.material.uniforms.uStart.value = s.start; s.u.uSkinAt.value = s.on ? s.start : -1; corners += s.mesh.geometry.attributes.position.count; }
    const was = renderer.getRenderTarget(), clear = renderer.autoClear, tone = renderer.shadowMap.autoUpdate; renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target); renderer.render(this.scene, this.camera); renderer.setRenderTarget(was); renderer.autoClear = clear; renderer.shadowMap.autoUpdate = tone;
    for (const s of this.asked) s.dots.visible = false;
    for (const s of early) { s.dots.visible = false; s.dots.geometry.setDrawRange(0, Infinity); s.dots.geometry = s.mesh.geometry; }
    this.asked.clear(); this.told.corners = corners; this.told.times++; return true;
  }

  read(renderer, slot, corner) { const k = slot.start + corner, out = new Float32Array(4); renderer.readRenderTargetPixels(this.target, k % ACROSS, Math.floor(k / ACROSS), 1, 1, out, undefined, 0); return out; }
  dispose() { for (const s of [...this.slots]) this.drop(s); this.target?.dispose(); }
}
