// What the house stands on: a large smooth floor that rises behind it into a plain wall, as in a photographer's studio. It is lit
// a little by the rooms, darkest where the house touches it.
import { DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector4 } from 'three';
import { W } from './plan.js';

export function studio({ cols, rows }) {
  const x0 = W.x0 - W.t, x1 = W.x0 + cols * W.step[0], g = new PlaneGeometry(1, 1, 96, 40), p = g.attributes.position;
  // a bowl round the house: 28 m of floor behind it and 74 m before it, where the camera is, then up in a wide bend
  for (let k = 0; k < p.count; k++) {
    const turn = (0.5 - p.getX(k)) * 2 * Math.PI, t = (p.getY(k) + 0.5) * 40, bend = Math.max(0, t - 12) / 28;
    const flat = 51 - 23 * Math.sin(turn), out = flat * Math.min(1, t / 12) + 14 * Math.sin(bend * 1.5708);
    p.setXYZ(k, (x0 + x1) / 2 + out * Math.cos(turn), out * Math.sin(turn), (1 - Math.cos(bend * 1.5708)) * 60);
  }
  g.computeVertexNormals();
  const ground = new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uHouse: { value: new Vector4(x0, x1, W.y0, W.y1) }, uHigh: { value: rows * W.step[1] + 2.9 }, uGlow: { value: 1 } },
    vertexShader: /* glsl */`varying vec3 vP;
      void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`varying vec3 vP; uniform vec4 uHouse; uniform float uHigh, uGlow;
      void main() {
        vec2 out_ = max(vec2(uHouse.x - vP.x, uHouse.z - vP.y), vec2(vP.x - uHouse.y, vP.y - uHouse.w));
        float side = max(out_.x, 0.0), deep = max(out_.y, 0.0), d = length(vec2(side, deep));
        float round_ = length(vP.xy - vec2(0.5 * (uHouse.x + uHouse.y), -3.0));
        vec3 far = mix(vec3(0.115, 0.150, 0.140), vec3(0.052, 0.072, 0.070), smoothstep(4.0, 40.0, round_));
        far = mix(far, vec3(0.078, 0.106, 0.102), smoothstep(0.0, 26.0, vP.z));
        // the open rooms throw light on the floor before them, and none to the back
        float before = smoothstep(uHouse.w, uHouse.z - 1.0, vP.y), spill = before * exp(-deep * 0.34) * exp(-side * 0.55);
        float touch = 1.0 - 0.86 * exp(-d * 5.5) - 0.12 * exp(-d * 0.9);
        gl_FragColor = vec4((far + vec3(0.26, 0.185, 0.115) * spill * uGlow) * touch, 1.0);
      }`,
  }));
  ground.position.z = -W.slab - 0.055; ground.frustumCulled = false; ground.name = 'ground'; ground.userData.noShadow = true;
  return ground;
}
