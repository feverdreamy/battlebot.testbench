// Smoke, bubbles, sparks and paper that come out of a look. One draw call a robot. All of it is thin and gone in seconds.
//   new Puffs()      .add(spec, node, lights)   spec: { what: 'smoke' | 'bubbles' | 'sparks' | 'confetti', at, out, colour, rate, speed, size, life, channel, every }
//   .fire(spec, n)   all at once                .update(dt, { camera, wind, floor })
import {
  BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, CustomBlending,
  OneFactor, OneMinusSrcAlphaFactor, Vector3
} from 'three';

const MOST = 220, WHAT = { smoke: 0, bubbles: 1, sparks: 2, confetti: 3 }, v = new Vector3(), n = new Vector3(), c = new Color();
const { max, min } = Math, any = (a = 1) => (Math.random() - 0.5) * 2 * a;

const VERTEX = /* glsl */`
attribute vec4 aAt, aLook; attribute vec3 aHue, aWay; varying vec2 vC; varying vec4 vLook; varying vec3 vHue;
void main() {
  vec4 at = viewMatrix * vec4(aAt.xyz, 1.0);
  float a = aLook.y * 6.283;
  vC = position.xy;
  vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
  if (aLook.x > 2.5) q.y *= abs(cos(aLook.y * 21.0)) * 0.9 + 0.1;
  if (aLook.x > 1.5 && aLook.x < 2.5) {
    vec2 way = (viewMatrix * vec4(aWay, 0.0)).xyz.xy;
    float quick = length(way), r = max(aAt.w, -at.z * 0.0011);
    way = quick > 0.001 ? way / quick : vec2(0.0, 1.0);
    at.xy += way * position.y * (r + quick * 0.011) + vec2(way.y, -way.x) * position.x * r;
  } else at.xy += q * aAt.w;
  vLook = aLook;
  vHue = aHue;
  gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = /* glsl */`
varying vec2 vC; varying vec4 vLook; varying vec3 vHue;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float d = length(vC), a = vLook.z;
  if (vLook.x < 0.5) {
    if (d > 1.0) discard;
    float cloud = soft(vC * 1.7 + vLook.w * 40.0) * 0.6 + soft(vC * 4.1 + vLook.w * 17.0) * 0.4;
    a *= smoothstep(1.0, 0.1, d + (0.5 - cloud) * 0.9) * 0.34;
    gl_FragColor = vec4(vHue * (0.55 + 0.35 * vC.y + 0.25 * cloud) * a, a);
  }
  else if (vLook.x < 1.5) {
    if (d > 1.0) discard;
    a *= smoothstep(1.0, 0.96, d);
    float rim = pow(d, 7.0);
    vec3 oil = 0.5 + 0.5 * cos(6.28 * (vec3(0.0, 0.33, 0.67) + d * 1.6 + vC.y * 0.5 + vLook.w));
    oil = mix(vec3(dot(oil, vec3(0.33))), oil, 0.42) * 0.6;
    float shine = exp(
      -dot(vC - vec2(-0.35, 0.42), vC - vec2(-0.35, 0.42)) * 170.0
    ) + 0.4 * exp(-dot(vC - vec2(0.38, -0.4), vC - vec2(0.38, -0.4)) * 260.0);
    gl_FragColor = vec4((oil * rim * 0.9 + shine * 1.6 + 0.02) * a, rim * 0.25 * a);
  }
  else if (vLook.x < 2.5) { if (d > 1.0) discard; gl_FragColor = vec4(vHue * exp(-d * d * 5.0) * 7.0 * a, 0.0); }
  else { gl_FragColor = vec4(vHue * (0.5 + 0.5 * abs(sin(vLook.y * 21.0))) * a, a); }
}`;

export class Puffs {
  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, size] of [['aAt', 4], ['aLook', 4], ['aHue', 3], ['aWay', 3]])
      g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(MOST * size), size).setUsage(DynamicDrawUsage));
    this.mesh = new Mesh(
      g,
      new ShaderMaterial(
        {
          vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: CustomBlending,
            blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor
        }
      )
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    g.instanceCount = 0;
    this.sources = []; this.live = []; this.time = 0;
  }
  add(spec, node, lights) { const s = { spec, node, lights, due: 0, was: null }; this.sources.push(s); return s; }
  drop(source) { this.sources = this.sources.filter((s) => s !== source); }
  // back: how far back on the way since the last picture (m, a Vector3), thick: how dense it is
  // first: a shot comes only once, so it takes the place of the oldest that is in the air
  born({ spec, node }, back = null, thick = 1, first = false) {
    if (this.live.length >= MOST) { if (!first) return; this.live.shift(); }
    const m = node.matrixWorld, kind = WHAT[spec.what], speed = spec.speed ?? 0.4,
      wild = kind === 2 ? 0.16 : kind === 3 ? 0.35 : 0.14;
    v.fromArray(spec.at).applyMatrix4(m);
    if (back) v.add(back);
    n.fromArray(spec.out).transformDirection(m);
    const colour = Array.isArray(spec.colour) ? spec.colour[Math.floor(Math.random() * spec.colour.length)] : spec.colour;
    c.set(colour ?? '#d9dde2');
    this.live.push(
      {
        kind, x: v.x, y: v.y, z: v.z, vx: n.x * speed + any(speed * wild), vy: n.y * speed + any(speed * wild), vz: n.z * speed
          + any(speed * wild), r: (spec.size ?? 14) / 1000
          * (0.6 + 0.7 * Math.random()), turn: Math.random(), seed: Math.random(), age: 0, life: (spec.life ?? 2.2)
          * (0.7 + 0.6 * Math.random()), hue: [c.r, c.g, c.b], thick
      }
    );
  }
  // Smoke behind something quick is a streak and no row of balls: it is laid along the way, thinner the longer the way was
  trail(s) {
    const here = new Vector3().fromArray(s.spec.at).applyMatrix4(s.node.matrixWorld),
      way = s.was ? s.was.clone().sub(here) : new Vector3(),
      far = way.length(), step = ((s.spec.size ?? 14) / 1000) * 1.6, along = far > 0.5 ? 0 : min(8, (s.left ?? 0) + far / step);
    if (along >= 1 || s.due >= 1) {
      const count = max(Math.floor(along), Math.floor(s.due)), thick = min(1, 0.4 + 0.6 * (s.due / count));
      for (let k = 0; k < count; k++) this.born(s, way.clone().multiplyScalar((k + Math.random()) / count), thick);
      s.due %= 1;
      s.left = 0;
    } else s.left = along;
    s.was = here;
  }
  fire(source, count = 40) { for (let k = 0; k < count; k++) this.born(source, null, 1, true); }

  update(dt, { floor = 0, wind = null } = {}) {
    this.time += dt;
    for (const s of this.sources) {
      const on = s.spec.channel === undefined ? 1 : s.lights.lamps[s.spec.channel].w, { every = 0, rate = 12 } = s.spec,
        going = !every || this.time % every < min(0.5, every * 0.3);
      if (!s.node.parent || on < 0.05 || !going || !rate) { s.was = null; continue; }
      s.due += dt * rate * on;
      if (s.spec.what === 'smoke') this.trail(s);
      else while (s.due > 1) { s.due--; this.born(s); }
    }
    const { aAt, aLook, aHue, aWay } = this.mesh.geometry.attributes, keep = []; let k = 0;
    for (const q of this.live) {
      q.age += dt;
      if (q.age > q.life) continue;
      keep.push(q);
      const t = q.age / q.life, drag = Math.exp(-dt * [1.7, 1.1, 0.5, 2.6][q.kind]);
      q.vx *= drag;
      q.vy *= drag;
      q.vz = q.vz * drag + dt * [0.16, 0.05, -7, -2.4][q.kind];
      if (wind) { q.vx += wind.x * dt; q.vy += wind.y * dt; }
      if (q.kind === 1) { q.vx += any(0.4) * dt; q.vy += any(0.4) * dt; }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      if (q.z < floor + 0.002) {
        if (q.kind === 1) { keep.pop(); continue; }
        q.z = floor + 0.002;
        q.vz *= -0.3;
        q.vx *= 0.8;
        q.vy *= 0.8;
        if (q.kind === 3) q.life = max(q.life, q.age + dt * 4);
      }
      q.turn += dt * [0.03, 0.02, 0, 1.4][q.kind] * (q.kind === 3 && q.z < floor + 0.004 ? 0 : 1);
      const size = q.r * [1 + 4.5 * t, min(1, t * 8), 0.35 * (1 - t), 0.5][q.kind],
        thin = [min(1, t * 10) * (1 - t) ** 1.4 * q.thick, t > 0.97 ? 0 : 1, 1 - t, t > 0.9 ? (1 - t) * 10 : 1][q.kind];
      aAt.setXYZW(k, q.x, q.y, q.z, size); aLook.setXYZW(k, q.kind, q.turn, thin, q.seed); aHue.setXYZ(k, ...q.hue); aWay.setXYZ(k, q.vx, q.vy, q.vz); k++;
    }
    this.live = keep;
    this.mesh.geometry.instanceCount = k;
    this.mesh.visible = k > 0;
    if (k) for (const a of [aAt, aLook, aHue, aWay]) a.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
