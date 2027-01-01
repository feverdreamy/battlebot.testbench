// The cut edges of walls, floors and roof, as one sees them from the front: the end of a sheet of plywood everywhere. They have
// their own even light, because the light map knows nothing of the street, and they hold the picture of the house together.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AISLE, W } from './plan.js';

const FRONT = W.y0 - 0.004;

// Every edge is a strip: four corners [x, z] going round from the start, the long way first
function strips(cols, rows) {
  const out = [], [SX, SZ] = W.step, left = W.x0 - W.t, right = W.x0 + cols * SX, top = rows * SZ;
  const upright = (x, z0, z1, y, t = W.t) => out.push({ y, p: [[x, z0], [x, z1], [x + t, z1], [x + t, z0]] });
  const level = (x0, x1, z, t, y) => out.push({ y, p: [[x0, z], [x1, z], [x1, z + t], [x0, z + t]] });
  for (let row = 0; row <= rows; row++) level(left, right, row * SZ - W.slab, W.slab, FRONT);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const x = col * SX, z = row * SZ;
    upright(x + W.x0 - W.t, z, z + W.h, FRONT); upright(x + W.x1, z, z + W.h, FRONT);
    if (col === cols - 1) upright(right - W.t, z, z + W.h, FRONT);
  }
  return out;
}

// The store stands back. Its roofs have a dark edge of their own
function stripsOfStore(cols, rows) {
  const SX = W.step[0], left = W.x0 - W.t, right = W.x0 + cols * SX, top = rows * W.step[1], out = [];
  const upright = (x, z0, z1, y, t = W.t) => out.push({ y, p: [[x, z0], [x, z1], [x + t, z1], [x + t, z0]] });
  const back = AISLE.front - 0.09, high = (x) => top + AISLE.low + ((AISLE.high - AISLE.low) * (x - left)) / (SX + W.t);
  upright(left, top, high(left), back); upright(right - W.t, top, high(right - (cols - 1) * SX - W.t), back);
  return out;
}

// of: the rooms, or the store, which may be moved
export function cutEdges({ cols, rows }, of = 'rooms') {
  const all = (of === 'store' ? stripsOfStore : strips)(cols, rows), place = [], along = [], index = [];
  all.forEach(({ y, p }, k) => {
    const long = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), wide = Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1]);
    for (const [x, z] of p) place.push(x, y - (p[0][0] === p[1][0] ? 0 : 0.001), z);
    along.push(0, 0, wide, long, 0, wide, long, wide, wide, 0, wide, wide);
    index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
  });
  const g = new BufferGeometry(); g.setIndex(index);
  g.setAttribute('position', new BufferAttribute(new Float32Array(place), 3));
  g.setAttribute('aAlong', new BufferAttribute(new Float32Array(along), 3));
  const mesh = new Mesh(g, new ShaderMaterial({
    side: DoubleSide, uniforms: { uLight: { value: 0.62 } },
    vertexShader: /* glsl */`attribute vec3 aAlong; varying vec3 vA; varying vec3 vP;
      void main() { vA = aAlong; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`varying vec3 vA, vP; uniform float uLight;
      float grain(vec2 p) {
        vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f);
        vec4 h = fract(sin(vec4(i.x, i.x + 1.0, i.x, i.x + 1.0) * 12.9898 + vec4(i.y, i.y, i.y + 1.0, i.y + 1.0) * 78.233) * 43758.5453);
        return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
      }
      void main() {                                           // vA: along the edge, across it, how thick it is. All in metres
        float sheet = vA.y / 0.0095, near = 1.0 - smoothstep(0.25, 0.7, fwidth(sheet)), odd = step(0.5, fract(sheet * 0.5));
        vec3 wood = mix(vec3(0.62, 0.40, 0.205), mix(vec3(0.655, 0.43, 0.225), vec3(0.54, 0.335, 0.165), odd), near);
        wood *= 0.88 + 0.24 * grain(vec2(vA.x * 5.0, vA.y * 90.0)); float rim = min(vA.y, vA.z - vA.y);
        gl_FragColor = vec4(wood * uLight * mix(0.80, 1.0, smoothstep(0.0, 0.006, rim)) * mix(0.72, 1.0, smoothstep(-0.3, 2.2, vP.z)), 1.0);
      }`,
  }));
  mesh.name = 'cut edges'; mesh.frustumCulled = false; mesh.userData.noShadow = true; mesh.raycast = () => {};
  return mesh;
}

// The floor at the bottom of every lift shaft. The rooms above have none there, so it cannot be part of the baked room
export function pits({ cols }) {
  const w = W.step[0] - (W.x1 - W.x0) - 2 * W.t, d = W.y1 - W.y0, x = W.x1 + W.t + w / 2, y = (W.y0 + W.y1) / 2;
  const all = Array.from({ length: cols }, (_, col) => new PlaneGeometry(w, d).translate(x + col * W.step[0], y, -0.02));
  const mesh = new Mesh(mergeGeometries(all), new ShaderMaterial({
    uniforms: { uSize: { value: new Vector2(w, d) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`varying vec2 vUv; uniform vec2 uSize;
      void main() {                                           // darker along the walls, lighter under the lamp at the back
        vec2 m = min(vUv, 1.0 - vUv) * uSize; float shade = (0.45 + 0.55 * smoothstep(0.0, 0.35, m.x)) * (0.5 + 0.5 * smoothstep(0.0, 0.3, m.y));
        gl_FragColor = vec4(vec3(0.115, 0.165, 0.150) * shade * mix(0.45, 1.5, smoothstep(0.1, 0.75, vUv.y)), 1.0);
      }`,
  }));
  mesh.name = 'pits'; mesh.userData.noShadow = true; mesh.raycast = () => {}; return mesh;
}
