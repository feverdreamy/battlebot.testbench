// What work gives off: sparks, smoke, paint mist, filings, the arc of a torch, seams that glow and cool, cords that hang, belts that
// stretch, and the small inked marks that pop up round somebody's head. One Effects for the whole crew. Metres, Z up.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh,
  LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, Quaternion, SphereGeometry, Vector3, CatmullRomCurve3 } from 'three';
import { CARD, drawing } from './port/ink.js';
import { DRAWN } from './port/body.js';
import { COMMON, OUT } from './port/shaderwords.js';

const LOUD = new Set(['burst', 'star']);        // strokes of ink that a clean room does without: `calm` leaves them away
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rnd = (k = 1) => (Math.random() - 0.5) * 2 * k;

// ---- small things in the air

const MOST = 900;
const KINDS = {
  //        life, grows, gravity, drag, stretch, alpha, glow (0: like paper, 1: like fire), bounce
  spark: { life: 0.55, grow: -0.6, fall: 6.5, drag: 1.4, stretch: 0.03, alpha: 1, glow: 1, bounce: 0.35 },
  ember: { life: 0.9, grow: -0.7, fall: 1.6, drag: 1.2, stretch: 0.006, alpha: 1, glow: 1, bounce: 0.2 },
  smoke: { life: 1.9, grow: 3.4, fall: -0.14, drag: 1.1, stretch: 0, alpha: 0.26, glow: 0 },
  mist: { life: 0.6, grow: 3.2, fall: 0.05, drag: 3.2, stretch: 0, alpha: 0.42, glow: 0 },
  dust: { life: 0.7, grow: 0, fall: 5.5, drag: 1.2, stretch: 0, alpha: 1, glow: 0, bounce: 0.1, hard: 1 },
};

const AIR_VERTEX = `in vec4 aAt; in vec4 aLook; in vec4 aRun; out vec2 vQ; flat out vec4 vLook; flat out float vHard;
void main() {
  vec4 c = viewMatrix * vec4(aAt.xyz, 1.); vec3 w = (viewMatrix * vec4(aRun.xyz, 0.)).xyz; float l = length(w.xy), s = aAt.w;
  vec2 dir = l > 1e-5 ? w.xy / l : vec2(1., 0.), nor = vec2(-dir.y, dir.x); vQ = position.xy * 2.; vLook = aLook; vHard = aRun.w;
  c.xy += dir * position.x * (s * 2. + l) + nor * position.y * s * 2.; gl_Position = projectionMatrix * c;
}`;
const AIR_FRAGMENT = `${COMMON} in vec2 vQ; flat in vec4 vLook; flat in float vHard; out vec4 o_;
void main() {
  float r = length(vQ), a = vLook.a; if (r > 1.) discard;
  if (vHard < 0.) { float k = pow(1. - r, 1.6); o_ = vec4(vLook.rgb * k * a + vec3(1., .9, .7) * pow(k, 6.) * a, 0.); }     // fire: adds light
  else { float k = vHard > .5 ? smoothstep(1., .7, r) : (1. - r * r) * (1. - r * r), s = a * k; vec3 c = vLook.rgb * (uSunCol * .7 + irradiance(vec3(0., 0., 1.)) * .75); o_ = vec4(c, 1.); ${OUT} o_ = vec4(o_.rgb * s, s); return; }
  ${OUT} o_.a = 0.;
}`;

export class Effects {
  constructor(stage, parent, { still = parent, ownLamp = true } = {}) {
    this.stage = stage;
    this.group = new Group();
    this.group.name = 'crew effects';
    parent.add(this.group);
    this.list = [];
    this.floor = 0;                                   // sparks bounce on this height, or on the bench given with them
    this.air();
    this.arcs = [];
    // one lamp for whatever burns. It is there from the start: a lamp that appears later would make three.js rebuild every material
    this.lamp = new PointLight('#a9c8ff', 0, 0.75, 2);      // reaches the seam, the gloves and the face, not the room
    this.lamp.name = 'arc light';
    if (ownLamp) this.group.add(this.lamp);
    this.beads = new Beads(still);
    this.marks = [];
  }

  air() {
    const g = new InstancedBufferGeometry(), q = new PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    for (const name of ['aAt', 'aLook', 'aRun']) g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage));
    g.instanceCount = 0;
    const material = this.stage.mat(AIR_VERTEX, AIR_FRAGMENT, { transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    this.quads = new Mesh(g, material);
    this.quads.frustumCulled = false;
    this.quads.renderOrder = 5;
    if (this.stage.room) this.quads.layers.set(DRAWN);
    this.group.add(this.quads);
  }

  // one thing in the air. at and vel are Vector3s and are copied
  puff(kind, at, vel, { size = 0.004, colour = '#ffffff', life = 1, floor = this.floor, alpha = 1 } = {}) {
    if (this.list.length >= MOST) this.list.shift();
    const k = KINDS[kind];
    this.list.push({ k, p: at.clone(), v: vel.clone(), size, c: new Color(colour), age: 0, life: k.life * life * (0.7 + Math.random() * 0.6), floor, alpha });
  }

  sparks(at, dir, n = 6, { speed = 2.4, wide = 0.35, colour = '#ff9a3a', floor, size = 0.0016 } = {}) {
    for (let i = 0; i < n; i++) this.puff('spark', at, V(dir.x + rnd(wide), dir.y + rnd(wide), dir.z + rnd(wide)).normalize().multiplyScalar(speed * (0.4 + Math.random())), { size: size * (0.6 + Math.random() * 0.8), colour, floor });
  }
  smoke(at, { size = 0.007, colour = '#c9ccd2', up = 0.12, life = 1, alpha = 1 } = {}) { this.puff('smoke', at, V(rnd(0.02), rnd(0.02), up * (0.7 + Math.random() * 0.6)), { size, colour, life, alpha }); }
  mist(at, dir, colour) { this.puff('mist', at, V(dir.x + rnd(0.18), dir.y + rnd(0.18), dir.z + rnd(0.18)).multiplyScalar(0.6 + Math.random() * 0.5), { size: 0.007, colour }); }
  dust(at, dir, colour = '#aeb2b8', n = 2, floor) { for (let i = 0; i < n; i++) this.puff('dust', at, V(dir.x + rnd(0.5), dir.y + rnd(0.5), dir.z + 0.3 + rnd(0.3)).multiplyScalar(0.3 + Math.random() * 0.4), { size: 0.0009 + Math.random() * 0.0008, colour, floor }); }

  // An arc burns at `at` for as long as this is called every frame. power 0..1
  arc(at, power = 1, colour = '#a9c8ff') { this.arcs.push({ at: at.clone(), power, colour }); }

  // an inked mark: burst, star, note, z, bang, ask, sweat. follow() may give the place it stays with
  mark(name, at, { size = 0.05, tint = '#ff7a59', life = 0.7, rise = 0.05, follow = null, turn = rnd(0.3) } = {}) {
    if (this.calm && LOUD.has(name)) return;
    if (typeof document === 'undefined') return;
    const mark = this.spare?.pop() ?? this.card();
    mark.group.visible = true;
    Object.assign(mark, { name, at: at.clone(), size, life, rise, follow, turn, age: 0 });
    mark.u.uTint.value.set(tint);
    this.marks.push(mark);
  }

  card() {
    const u = { uP: { value: V() }, uS: { value: 1 }, uTurn: { value: 0 }, tG: { value: null }, uTint: { value: new Color() }, uFade: { value: 1 } };
    const material = this.stage.mat(
      'uniform vec3 uP; uniform float uS, uTurn; out vec2 vT; void main() { vec4 c = viewMatrix * vec4(uP, 1.); float a = cos(uTurn), b = sin(uTurn); gl_Position = projectionMatrix * vec4(c.xy + mat2(a, b, -b, a) * position.xy * uS, c.z, 1.); vT = uv; }',
      `${COMMON} in vec2 vT; uniform sampler2D tG; uniform vec3 uTint; uniform float uFade; out vec4 o_; void main() { vec4 t = texture(tG, vT); float a = clamp((t.a - .5) / max(fwidth(t.a), 1e-3) + .5, 0., 1.) * uFade; if (a < .03) discard;
        vec3 paper = mix(vec3(1., .965, .875), uTint, t.g / max(t.r, .02) * step(.02, t.r)); paper *= 1. - .42 * clamp(t.b, 0., 1.) * (1. - t.g); o_ = vec4(mix(vec3(.010, .006, .014), paper, t.r) * .95, a); ${OUT} }`,
      { uniforms: u, alphaToCoverage: true });
    const group = new Mesh(new PlaneGeometry(1, 1), material);
    group.frustumCulled = false;
    group.renderOrder = 4;
    if (this.stage.room) group.layers.set(DRAWN);
    this.group.add(group);
    return { group, u };
  }

  step(dt, time) {
    if (dt > 0) this.fly(dt);
    this.burn(time);
    this.beads.step(dt);
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i], u = m.age / m.life;
      m.age += dt;
      if (u >= 1) { m.group.visible = false; (this.spare ??= []).push(m); this.marks.splice(i, 1); continue; }
      const pop = u < 0.18 ? 1.18 * Math.sin((u / 0.18) * 1.9) : 1.12 - 0.12 * Math.min(1, (u - 0.18) / 0.15), from = m.follow ? m.follow() : m.at;
      m.u.uP.value.copy(from); m.u.uP.value.z += m.rise * u;
      m.u.uS.value = m.size * CARD * Math.max(0.01, pop) * (u > 0.82 ? 1 - ((u - 0.82) / 0.18) ** 2 : 1);
      m.u.uTurn.value = m.turn + 0.08 * Math.sin(time * 7 + i);
      m.u.tG.value = ink(m.name, Math.floor(time * 8 + i) % 3);
    }
  }

  fly(dt) {
    const { list } = this, g = this.quads.geometry, at = g.attributes.aAt.array, look = g.attributes.aLook.array, run = g.attributes.aRun.array;
    let n = 0;
    for (let i = 0; i < list.length; i++) {
      const q = list[i], { k } = q;
      q.age += dt;
      const u = q.age / q.life;
      if (u >= 1) continue;
      q.v.multiplyScalar(Math.max(0, 1 - k.drag * dt));
      q.v.z -= k.fall * dt;
      q.p.addScaledVector(q.v, dt);
      if (k.bounce && q.p.z < q.floor + 0.001 && q.v.z < 0) { q.p.z = q.floor + 0.001; q.v.z *= -k.bounce; q.v.x *= 0.6; q.v.y *= 0.6; }
      if (k === KINDS.smoke) { q.v.x += rnd(0.5) * dt; q.v.y += rnd(0.5) * dt; }
      const o = n * 4, size = q.size * Math.max(0.05, 1 + k.grow * u), a = k.alpha * q.alpha * (k.glow ? (1 - u) ** 0.6 * 3 : k.hard ? 1 : Math.min(1, u * 6) * (1 - u) ** 1.4);
      at[o] = q.p.x; at[o + 1] = q.p.y; at[o + 2] = q.p.z; at[o + 3] = size;
      look[o] = q.c.r; look[o + 1] = q.c.g * (k.glow ? 1 - u * 0.6 : 1); look[o + 2] = q.c.b * (k.glow ? 1 - u * 0.8 : 1); look[o + 3] = a;
      run[o] = q.v.x * k.stretch; run[o + 1] = q.v.y * k.stretch; run[o + 2] = q.v.z * k.stretch; run[o + 3] = k.glow ? -1 : k.hard ? 1 : 0;
      list[n++] = q;
    }
    list.length = n;
    this.quads.visible = n > 0;
    g.instanceCount = n;
    for (const name of ['aAt', 'aLook', 'aRun']) { const a = g.attributes[name]; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }

  // the lamp goes to the brightest arc; each one has a white-hot heart
  burn(time) {
    const { arcs, lamp } = this;
    let best = null;
    for (const arc of arcs) {
      const k = arc.power * (0.72 + 0.28 * Math.sin(time * 61 + 3 * Math.sin(time * 97)) + rnd(0.12));
      this.glow(arc.at, 0.055 * k, arc.colour, k);
      if (!best || arc.power > best.power) best = { ...arc, k };
    }
    if (best) { lamp.position.copy(best.at); lamp.position.z += 0.02; lamp.color.set(best.colour); lamp.intensity = 0.26 * best.k; } else lamp.intensity *= 0.6;
    if (lamp.intensity < 0.001) lamp.intensity = 0;
    arcs.length = 0;
  }

  glow(at, size, colour, k) {
    this.list.push({ k: { ...KINDS.spark, fall: 0, drag: 0, stretch: 0, bounce: 0, grow: 0 }, p: at.clone(), v: V(), size, c: new Color(colour), age: 0, life: 0.034, floor: -9, alpha: 0.9 * k }, { k: { ...KINDS.spark, fall: 0, drag: 0, stretch: 0, bounce: 0, grow: 0 }, p: at.clone(), v: V(), size: size * 0.22, c: new Color('#ffffff'), age: 0, life: 0.034, floor: -9, alpha: 2.4 * k });
  }

  dispose() { this.group.removeFromParent(); this.quads.geometry.dispose(); this.quads.material.dispose(); this.beads.dispose(); }
}

const inked = new Map();
function ink(name, frame) {
  const key = name + frame;
  if (!inked.has(key)) {
    const map = new CanvasTexture(drawing(name, frame));
    Object.assign(map, { colorSpace: NoColorSpace, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, anisotropy: 4 });
    inked.set(key, map);
  }
  return inked.get(key);
}

// ---- drops of metal, solder, glue and paint that stay where they were put. They come out hot and cool down

const DROPS = 1400, m4 = new Matrix4(), q4 = new Quaternion(), one = V(), UP = V(0, 0, 1);
const HEAT = [new Color('#5a1206'), new Color('#ff5a14'), new Color('#ffd9a0')];

class Beads {
  constructor(parent) {
    const material = new MeshStandardMaterial({ metalness: 1, roughness: 0.32 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 heat; varying vec4 vHeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = heat;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vHeat;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vHeat.w;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vHeat.rgb;');
    };
    this.mesh = new InstancedMesh(new SphereGeometry(1, 10, 7), material, DROPS);
    this.mesh.setColorAt(0, new Color('#ffffff'));
    this.heat = new InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(DynamicDrawUsage);
    this.mesh.geometry.setAttribute('heat', this.heat);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this.list = [];
  }

  // stays: seconds until it shrinks away (the real seam or joint has long been drawn by then)
  add(at, r, { normal = UP, flat = 0.55, colour = '#b9bcc2', heat = 1, metal = 1, stays = 14, wide = 1 } = {}) {
    if (this.list.length >= DROPS) this.list.shift();
    const drop = { p: at.clone(), r, n: normal.clone(), flat, wide, c: new Color(colour), heat, metal, stays, age: 0 };
    this.list.push(drop);
    return drop;
  }

  step(dt) {
    const { mesh, list, heat } = this;
    if (!list.length) { mesh.count = 0; return; }
    let n = 0;
    for (const d of list) {
      d.age += dt;
      if (d.age > d.stays) continue;
      d.heat = Math.max(0, d.heat - dt * (d.heat > 0.6 ? 0.55 : 0.22));
      const grow = Math.min(1, d.age / 0.12) * clamp((d.stays - d.age) / 0.6, 0.02, 1), r = d.r * grow, h = d.heat;
      m4.compose(d.p, q4.setFromUnitVectors(UP, d.n), one.set(r * d.wide, r * d.wide, r * d.flat));
      mesh.setMatrixAt(n, m4);
      mesh.setColorAt(n, d.c);
      const a = h > 0.5 ? HEAT[1] : HEAT[0], b = h > 0.5 ? HEAT[2] : HEAT[1], k = (h % 0.5) * 2, p = h <= 0 ? 0 : 2.6 * h * h + 0.25 * h;
      heat.array.set([(a.r + (b.r - a.r) * k) * p, (a.g + (b.g - a.g) * k) * p, (a.b + (b.b - a.b) * k) * p, d.metal], n * 4);
      list[n++] = d;
    }
    list.length = n;
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = heat.needsUpdate = true;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
}

// ---- a cord, a belt, a wire: a tube along points that change every frame

const T = V(), N = V(), B = V(), last = V();
export class Strand {
  constructor(parent, { most = 40, sides = 8, colour = '#1d1e22', roughness = 0.6, metalness = 0, closed = false } = {}) {
    Object.assign(this, { most, sides, closed });
    const g = new BufferGeometry(), index = [];
    g.setAttribute('position', new BufferAttribute(new Float32Array(most * sides * 3), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(most * sides * 3), 3).setUsage(DynamicDrawUsage));
    for (let i = 0; i < most - 1; i++) for (let j = 0; j < sides; j++) { const a = i * sides + j, b = i * sides + ((j + 1) % sides); index.push(a, a + sides, b, b, a + sides, b + sides); }
    g.setIndex(index);
    this.mesh = new Mesh(g, new MeshStandardMaterial({ color: colour, roughness, metalness, side: DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    parent.add(this.mesh);
  }

  // points: Vector3s. r: radius. axis with wide: a flat belt whose width runs along axis
  set(points, r, { axis = null, wide = 0 } = {}) {
    const { sides, most, closed } = this, n = Math.min(points.length, most), pos = this.mesh.geometry.attributes.position, nor = this.mesh.geometry.attributes.normal;
    last.set(0.31, 0.2, 0.93);
    for (let i = 0; i < n; i++) {
      const p = points[i], a = points[i ? i - 1 : closed ? n - 2 : 0], b = points[i < n - 1 ? i + 1 : closed ? 1 : n - 1];
      T.copy(b).sub(a).normalize();
      N.copy(axis ?? last).addScaledVector(T, -(axis ?? last).dot(T));
      if (N.lengthSq() < 1e-6) N.set(T.z, T.x, T.y).addScaledVector(T, -N.dot(T));
      N.normalize(); last.copy(N);
      B.crossVectors(T, N);
      for (let j = 0; j < sides; j++) {
        const w = (j / sides) * Math.PI * 2, k = (i * sides + j) * 3;
        let c = Math.cos(w), s = Math.sin(w), x = c * r, y = s * r;
        if (wide) { x = clamp(c * 1.6, -1, 1) * wide / 2; y = clamp(s * 1.6, -1, 1) * r; }
        for (let e = 0; e < 3; e++) { pos.array[k + e] = p.getComponent(e) + N.getComponent(e) * x + B.getComponent(e) * y; nor.array[k + e] = N.getComponent(e) * c + B.getComponent(e) * s; }
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, n - 1) * sides * 6);
  }

  // From a to b by way of `past` (where an arm would be), leaving a in the direction `out` in a soft bow
  trail(a, b, r, { out, past, floor = -9, n = 26 }) {
    const curve = (this.curve ??= new CatmullRomCurve3([V(), V(), V(), V(), V()])), [p0, p1, p2, p3, p4] = curve.points, list = (this.points ??= Array.from({ length: n }, () => V()));
    p0.copy(a);
    p1.copy(a).addScaledVector(out, 0.045);
    p2.copy(p1).lerp(past, 0.4); p2.z = Math.max(p2.z, p1.z - 0.035);
    p3.copy(past);
    p4.copy(b);
    list.forEach((p, i) => { curve.getPoint(i / (n - 1), p); p.z = Math.max(p.z, floor + r); });
    this.set(list, r);
  }

  // hangs from a to b with this much slack, leaving a in the direction `out`. floor: it does not hang lower than that
  hang(a, b, r, { slack = 0.12, out = null, floor = -9, n = 22 } = {}) {
    const list = (this.points ??= Array.from({ length: n }, () => V())), d = a.distanceTo(b);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), p = list[i].lerpVectors(a, b, u);
      p.z -= 4 * u * (1 - u) * slack * (0.4 + d);
      if (out) p.addScaledVector(out, 4 * u * (1 - u) ** 3 * Math.min(0.14, 0.05 + d * 0.2));
      const low = p.z - floor - r;                     // it comes to lie on the bench in a soft bend
      if (low < 0.02) p.z = floor + r + (low < -0.02 ? 0 : (low + 0.02) ** 2 / 0.08);
    }
    this.set(list, r);
  }

  set visible(on) { this.mesh.visible = on; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
