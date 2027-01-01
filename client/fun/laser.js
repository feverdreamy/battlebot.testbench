// Show lasers. A beam in clean air cannot be seen: only where it ends, and where there is dust or smoke. So the beam is faint,
// grainy, and gets
// stronger with `haze`; the dot at its end is what one notices.
//   new Laser(spec, node, { lights })   spec: { at, out, up, colour, kind: 'dot' | 'line' | 'cross' | 'stars' | 'ring', spread, dots, channel }, metres
//     .update({ ray, haze, time, camera })      ray(from: Vector3, way: Vector3) → distance to what it meets, m
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3
} from 'three';

const o = new Vector3(), d = new Vector3(), side = new Vector3(), end = new Vector3(), last = new Vector3(), eye = new Vector3(),
  axis = new Vector3(), up = new Vector3(), at = new Vector3(), w = new Vector3();
const { PI, cos, sin, min, max } = Math;

const FRAGMENT = /* glsl */`
varying vec3 vWhat; varying vec3 vAt; uniform vec3 uColour; uniform float uTime, uHaze;
float grain(vec3 p) { return fract(sin(dot(floor(p), vec3(12.9, 78.2, 37.7))) * 43758.5); }
void main() {
  float x = abs(vWhat.x), l;
  if (vWhat.z < 0.5) { float dust = 0.35 + 0.65 * smoothstep(0.35, 0.8, sin(dot(vAt, vec3(9.0, 7.0, 11.0)) + uTime * 1.7) * 0.25 + sin(dot(vAt, vec3(-4.0, 13.0, 5.0)) - uTime) * 0.25 + 0.5); float mote = step(0.985, grain(vAt * 160.0 + uTime * 3.0)) * 1.4; l = (exp(-x * x * 7.0) * (0.10 + uHaze * 0.8) * dust + mote * exp(-x * x * 3.0) * 0.5) * vWhat.y; }
  else { float r = length(vWhat.xy); l = exp(-r * r * 9.0) * 5.0 + exp(-r * 4.0) * 0.6 * (1.0 - r); if (r > 1.0) discard; }
  gl_FragColor = vec4((uColour + vec3(0.35) * step(3.0, l)) * l, 0.0);   // 0 as in lamp.js: the hall behind stays soft
}`;
const VERTEX =
  /* glsl */`attribute vec3 aWhat; varying vec3 vWhat, vAt; void main() { vWhat = aWhat; vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

export class Laser {
  constructor(spec, node, { lights }) {
    Object.assign(this, { spec, node, lights });
    this.ways = waysOf(spec);
    this.join = spec.kind === 'line' || spec.kind === 'cross' || spec.kind === 'ring';
    const quads = this.ways.length * 2 + 2, g = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(quads * 12), 3).setUsage(DynamicDrawUsage);
    this.what = new BufferAttribute(new Float32Array(quads * 12), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('aWhat', this.what);
    g.setIndex(Array.from({ length: quads }, (_, k) => [0, 1, 2, 0, 2, 3].map((q) => q + k * 4)).flat());
    this.mesh = new Mesh(
      g,
      new ShaderMaterial(
        {
          vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: DoubleSide,
            blending: AdditiveBlending, premultipliedAlpha: true, uniforms: {
            uColour: { value: new Color(spec.colour) }, uTime: { value: 0 }, uHaze: { value: 0 }
          }
        }
      )
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }
  quad(a, b, wide, kind, strength) {
    // a ribbon that turns its flat side to the eye
    side.subVectors(b, a).cross(w.subVectors(eye, a)).normalize().multiplyScalar(wide);
    const k = this.n++ * 4;
    if (k + 3 >= this.pos.count) return;
    [[a, 1], [b, 1], [b, -1], [a, -1]].forEach(([p, s], j) => {
      this.pos.setXYZ(k + j, p.x + side.x * s, p.y + side.y * s, p.z + side.z * s);
      this.what.setXYZ(k + j, s, strength, kind);
    });
  }
  spot(p, size) {
    w.subVectors(eye, p).normalize();
    side.set(-w.y, w.x, 0).normalize().multiplyScalar(size);
    up.crossVectors(w, side);
    const k = this.n++ * 4;
    if (k + 3 >= this.pos.count) return;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], j) => {
      this.pos.setXYZ(
        k + j, p.x + side.x * x + up.x * y + w.x * 0.004, p.y + side.y * x + up.y * y + w.y * 0.004,
        p.z + side.z * x + up.z * y + w.z * 0.004
      );
      this.what.setXYZ(k + j, x, y, 1);
    });
  }

  update({ ray, haze = 0, time = 0, camera }) {
    const on = this.lights.lamps[this.spec.channel ?? 0];
    this.mesh.visible = on.w > 0.02 && !!this.node.parent;
    if (!this.mesh.visible) return;
    const m = this.node.matrixWorld, u = this.mesh.material.uniforms;
    u.uTime.value = time;
    u.uHaze.value = haze;
    u.uColour.value.set(this.spec.colour).multiplyScalar(on.w);
    this.n = 0;
    eye.setFromMatrixPosition(camera.matrixWorld);
    o.fromArray(this.spec.at).applyMatrix4(m);
    axis.fromArray(this.spec.out).transformDirection(m);
    at.fromArray(this.spec.up).transformDirection(m);
    const across = new Vector3().crossVectors(at, axis);
    let joined = false, first = null;
    for (const [x, y, z, jump] of this.ways) {
      d.copy(axis).multiplyScalar(z).addScaledVector(across, x).addScaledVector(at, y).normalize();
      const far = min(20, ray(o, d) ?? 20);
      end.copy(o).addScaledVector(d, far - 0.002);
      if (this.spec.kind !== 'stars') this.quad(o, end, this.ways.length > 1 ? 0.0012 : 0.0016, 0, this.ways.length > 1 ? 0.35 : 1);
      else if (this.n % 5 === 0) this.quad(o, end, 0.001, 0, 0.25);
      if (this.join) {
        if (joined && !jump && last.distanceTo(end) < 0.6) this.quad(last, end, 0.0022, 1, 0);
        last.copy(end);
        joined = true;
        first ??= end.clone();
      } else if (far < 19.9) this.spot(end, this.spec.kind === 'stars' ? 0.006 : 0.012);
    }
    if (this.spec.kind === 'ring' && first && last.distanceTo(first) < 0.6) this.quad(last, first, 0.0022, 1, 0);
    this.mesh.geometry.setDrawRange(0, this.n * 6); this.pos.needsUpdate = this.what.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

function waysOf({ kind = 'dot', spread = 40, dots = 60 }) {
  const a = (spread * PI) / 360, fan = (turn, n = 24) => Array.from({ length: n }, (_, k) => {
    const t = a * (2 * (k / (n - 1)) - 1);
    return [sin(t) * cos(turn), sin(t) * sin(turn), cos(t), k === 0];
  });
  if (kind === 'line') return fan(0); if (kind === 'cross') return [...fan(0, 16), ...fan(PI / 2, 16)];
  if (kind === 'ring') return Array.from({ length: 30 }, (_, k) => {
    const t = (2 * PI * k) / 30;
    return [sin(a) * cos(t), sin(a) * sin(t), cos(a), k === 0];
  });
  if (kind === 'stars') return Array.from({ length: max(4, min(90, dots)) }, (_, k) => {
    const r = a * Math.sqrt((k + 0.5) / dots), t = k * 2.39996;
    return [sin(r) * cos(t), sin(r) * sin(t), cos(r)];
  });
  return [[0, 0, 1]];
}
