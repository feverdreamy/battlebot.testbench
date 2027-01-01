// What is round the box: a dark hall, with people in it. They are never figures one could look at. One hears them, and one sees that the dark
// between the posts is full: heads and shoulders as black shapes before a little haze, an edge of light on those in front, here and there the
// screen of a telephone, and lamps far up that the lens turns into soft discs. When something breaks, cameras go off.
//
//   hall(room)       puts it into room.group, and gives the room `people` { uLight: how much light is out there, uUp: how many are on their feet },
//                    `bulbs` (the flashes) and `deck`, the height of the ground outside
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Points,
  Quaternion, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NAME } from '../../core/name.js';
import { random } from '../look/textures.js';
import { HIDDEN } from './room.js';
import { canvas, FACE } from './type.js';

// Things outside the walls leave their mark in the alpha channel, and the lens (post.js) lets them go soft.
export function outside(material) {
  material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.0;'); };
  material.customProgramCacheKey = () => 'outside';
  return material;
}
const FAR = 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }';

export function hall(room) {
  const { size, half } = room, wide = half + Math.max(8, size * 1.5), deck = room.deck = -Math.max(0.55, size * 0.11), top = 4 + size / 2 + (16 + size) / 2;
  room.people = { uTime: { value: 0 }, uUp: { value: 0 }, uHalf: { value: half }, uDeck: { value: deck }, uLight: { value: 1 } };
  dark(room, wide, top);
  banners(room, wide);
  crowd(room);
}

// The air of the hall takes light where the lamps are and where the box is, and none under the roof and in the corners
export function dark(room, wide, top) {
  const { size, half, deck, group, people } = room, uniforms = { uHalf: { value: half }, uDeck: people.uDeck, uLight: people.uLight, uWide: { value: wide }, uBand: { value: size > 10 ? new Vector3(0.034, 0.020, 0.012) : new Vector3(0.010, 0.014, 0.032) } };      // round the yard it is the warm light of the stands, round the box the blue of a hall
  const air = room.keep(new ShaderMaterial({ uniforms, side: BackSide, vertexShader: FAR, fragmentShader: `varying vec3 vP; uniform float uDeck, uLight, uWide; uniform vec3 uBand;
    void main() {
      float up = (vP.z - uDeck) / 6.5, side = 1.0 - 0.75 * smoothstep(0.45, 1.0, min(abs(vP.x), abs(vP.y)) / uWide), band = exp(-pow((up - 0.42) * 2.1, 2.0));
      gl_FragColor = vec4(vec3(0.0016, 0.0019, 0.0032) + (uBand * band * side + vec3(0.012, 0.008, 0.005) * exp(-pow((up - 1.05) * 3.2, 2.0)) * side) * uLight, 0.0);
    }` }));
  const shell = new Mesh(room.keep(new BoxGeometry(wide * 2, wide * 2, 16 + size)), air);
  shell.position.z = top - (16 + size) / 2;
  group.add(shell);
  // the ground outside takes a little light from the box
  const spill = room.keep(new ShaderMaterial({ uniforms, vertexShader: FAR, fragmentShader: 'varying vec3 vP; uniform float uHalf, uLight; void main() { vec2 d = max(abs(vP.xy) - uHalf, 0.0); float r = length(d); gl_FragColor = vec4(vec3(0.034, 0.037, 0.050) * exp(-r * 1.1) * (0.25 + 0.75 * uLight) + vec3(0.0016, 0.0018, 0.0028), 0.0); }' }));
  const ground = new Mesh(room.keep(new PlaneGeometry(wide * 2, wide * 2)), spill);
  ground.position.z = deck;
  group.add(ground);
}

function banners(room) {
  const { size, half, deck, group } = room, cloth = canvas(2048, 256), g = cloth.getContext('2d'), rand = random(9);
  g.fillStyle = '#23297a'; g.fillRect(0, 0, 2048, 256);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${rand() < 0.5 ? '10,12,60' : '80,90,190'},${rand() * 0.10})`; g.fillRect(0, rand() * 256, 2048, 1 + rand() * 5); }
  g.strokeStyle = '#e8ebee'; g.lineWidth = 3; g.strokeRect(16, 16, 2016, 224); g.fillStyle = '#e8ebee'; g.font = `800 112px ${FACE}`; g.textBaseline = 'middle'; g.fillText(NAME, 70, 132);
  g.lineWidth = 2; g.beginPath(); g.moveTo(1200, 128); g.lineTo(1960, 128); g.stroke();
  for (let k = 0; k <= 38; k++) { const x = 1200 + k * 20; g.beginPath(); g.moveTo(x, 128); g.lineTo(x, 128 - (k % 10 ? (k % 5 ? 12 : 20) : 34)); g.stroke(); }
  const t = room.keep(new CanvasTexture(cloth));
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const print = room.keep(outside(new MeshBasicMaterial({ map: t, color: new Color(0.13, 0.13, 0.15), side: DoubleSide }))), s = Math.sqrt(size / 7);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, m = new Mesh(room.keep(new PlaneGeometry(5.6 * s, 0.7 * s)), print), r = half + Math.max(5.6, size * 0.82);
    m.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(_a.set(Math.sin(a), -Math.cos(a), 0), _b.set(0, 0, 1), _c.set(-Math.cos(a), -Math.sin(a), 0)));
    m.position.set(Math.cos(a) * r, Math.sin(a) * r, deck + 5.3 + size * 0.1);
    group.add(m);
  }
  // stage lamps far up: they are what goes soft and round in the background
  const spots = [], cans = room.keep(outside(new MeshBasicMaterial({ color: '#ffffff' })));
  for (let side = 0; side < 4; side++) for (let k = 0; k < 9; k++) {
    if (rand() < 0.3) continue;
    const a = (side * Math.PI) / 2, u = (k / 8 - 0.5) * (half + 5) * 1.9, r = half + 6.6 + size * 0.25;
    spots.push([Math.cos(a) * r - Math.sin(a) * u, Math.sin(a) * r + Math.cos(a) * u, deck + 6.2 + size * 0.10 + (k % 2) * 0.14, rand()]);
  }
  const discs = new InstancedMesh(room.keep(new SphereGeometry(0.07, 10, 8)), cans, spots.length);
  spots.forEach(([x, y, z, r], k) => { discs.setMatrixAt(k, new Matrix4().makeTranslation(x, y, z)); discs.setColorAt(k, new Color(r < 0.72 ? '#ffcf95' : '#9db4ff').multiplyScalar(2.5 + r * 7)); });
  room.keep(discs);
  discs.layers.set(HIDDEN);                                    // in the floor they would only be smudges
  group.add(discs);
}

export function crowd(room, { rows: most = 8, from: first = null } = {}) {
  const { half, size, deck, group, people } = room, rand = random(77), rows = room.quality === 'low' ? Math.min(most, 5) : most, list = [], from = first ?? half + Math.max(1.55, size * 0.22);
  for (let row = 0; row < rows; row++) for (let side = 0; side < 4; side++) {
    const r = from + row * 0.80, long = r * 2 - 0.9, n = Math.floor(long / (0.60 + rand() * 0.03));
    for (let k = 0; k < n; k++) {
      if (rand() < 0.13) continue;
      const u = ((k + 0.5 + (row % 2) * 0.5) / n - 0.5) * long + (rand() - 0.5) * 0.18, a = (side * Math.PI) / 2;
      list.push({ x: Math.cos(a) * r - Math.sin(a) * u, y: Math.sin(a) * r + Math.cos(a) * u, z: deck + row * 0.36 - 0.05, turn: a + Math.PI + (rand() - 0.5) * 0.6, tall: 0.86 + rand() * 0.24, broad: 0.92 + rand() * 0.24 });
    }
  }
  // beside the box nobody stands in the first two rows behind the corners: from there a lens looks over the shoulder of whoever drives (show/close.js, pilot)
  if (first === null) for (let k = list.length - 1; k >= 0; k--) if (Math.abs(list[k].x) > from - 0.1 && Math.abs(list[k].x) < from + 1.2 && Math.abs(list[k].y + 1.3) < 1.6) list.splice(k, 1);
  // a coat, shoulders, a head: nothing a black shape does not need. The arms are only there when they go up
  const pieces = [], up = (g) => g.rotateX(Math.PI / 2), part = (g, limb) => { const n = g.attributes.position.count, a = new Float32Array(n); a.fill(limb); g.setAttribute('aLimb', new BufferAttribute(a, 1)); g.deleteAttribute('uv'); pieces.push(g); };
  part(up(new CylinderGeometry(0.150, 0.165, 1.30, 12, 1)).scale(0.78, 1.2, 1).translate(0, 0, 0.66), 0);
  part(new SphereGeometry(0.215, 14, 8, 0, 7, 0, 1.7).rotateX(Math.PI / 2).scale(0.60, 1.04, 0.56).translate(0, 0, 1.34), 0);
  part(up(new CylinderGeometry(0.060, 0.088, 0.17, 8)).translate(0.005, 0, 1.50), 2);
  part(new SphereGeometry(0.112, 14, 10).scale(1.02, 0.86, 1.13).translate(0.012, 0, 1.675), 2);
  for (const s of [-1, 1]) part(up(new CylinderGeometry(0.034, 0.052, 0.62, 7)).translate(0, s * 0.225, 1.06), s);
  const g = room.keep(mergeGeometries(pieces)), n = list.length, more = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) more.set([rand(), rand() < 0.25 ? 1 : rand()], k * 2);
  g.setAttribute('aMore', new InstancedBufferAttribute(more, 2));
  const m = room.keep(new ShaderMaterial({ uniforms: people, vertexShader: `
    attribute float aLimb; attribute vec2 aMore; uniform float uTime, uUp, uHalf; varying vec3 vN, vV; varying float vFar, vTone, vHead; varying vec4 vOwn;
    void main() {
      vHead = step(1.5, aLimb); vOwn = vec4(position - vec3(0.012, 0.0, 1.675), aMore.x); vec3 p = position, n = normal; float mood = aMore.x * 6.28, keen = aMore.y, lift = clamp(uUp * 1.5 - (1.0 - keen) * 0.9, 0.0, 1.0), sway = sin(uTime * (0.5 + aMore.x) + mood) * 0.02;
      if (abs(aLimb) > 0.5 && aLimb < 1.5) { float a = lift * (2.5 + 0.35 * sin(uTime * 9.0 + mood)), c = cos(a), s = sin(a); vec3 q = p - vec3(0.0, aLimb * 0.21, 1.36); q *= smoothstep(0.0, 0.25, lift); p = vec3(q.x * c - q.z * s, q.y + aLimb * lift * 0.08, q.x * s + q.z * c) + vec3(0.0, aLimb * 0.21, 1.36); n = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c); }
      p.z += lift * abs(sin(uTime * (5.5 + aMore.x) + mood)) * 0.09; p.x += sway * p.z; p.y += sway * 0.7 * p.z;
      vec4 w = instanceMatrix * vec4(p, 1.0), v = viewMatrix * w; vN = mat3(viewMatrix) * normalize(mat3(instanceMatrix) * n); vV = -v.xyz; vFar = length(max(abs(w.xy) - uHalf, 0.0)); vTone = 0.5 + 0.5 * fract(aMore.x * 7.31);
      gl_Position = projectionMatrix * v;
    }`, fragmentShader: `varying vec3 vN, vV; varying float vFar, vTone, vHead; varying vec4 vOwn; uniform float uLight;
    void main() {
      vec3 n = normalize(vN), v = normalize(vV); float up = (vec4(n, 0.0) * viewMatrix).z, edge = pow(1.0 - abs(dot(n, v)), 2.5) * smoothstep(-0.1, 0.8, up);
      // the box lights the faces of the first rows a little; lamps behind them draw the edge
      // everybody has hair, or a cap, or neither, another skin and another shirt: a row of the same heads would be a row of pins
      float a = fract(vOwn.w * 13.7), b = fract(vOwn.w * 41.3), c = fract(vOwn.w * 97.9), line = vOwn.z + (vOwn.x < 0.0 ? 0.55 : -0.42) * abs(vOwn.x) * (b < 0.35 ? 2.2 : 1.0) + 0.10 * abs(vOwn.y) * (c - 0.3), hair = vHead * smoothstep(0.0, 0.022, line - mix(-0.012, 0.055, a)) * step(0.08, c);
      vec3 skin = mix(vec3(0.026, 0.016, 0.012), vec3(0.078, 0.057, 0.046), smoothstep(0.1, 0.8, b)) * (1.0 - 0.45 * smoothstep(0.03, 0.0, abs(vOwn.z - 0.012)) - 0.25 * smoothstep(-0.05, -0.11, vOwn.z)), shirt = mix(vec3(0.013, 0.015, 0.022), a < 0.12 ? vec3(0.040, 0.012, 0.011) : a < 0.26 ? vec3(0.036, 0.037, 0.040) : a < 0.38 ? vec3(0.010, 0.024, 0.036) : vec3(0.014, 0.014, 0.018), 0.8);
      vec3 lit = mix(shirt * (0.5 + 0.5 * vTone), mix(skin, vec3(0.010, 0.008, 0.007) * (0.5 + 2.0 * c), hair), vHead) * exp(-vFar * 0.55) * (0.35 + 0.65 * max(0.0, dot(n, v)))
        + mix(vec3(0.050, 0.044, 0.040), vec3(0.085, 0.074, 0.066), vHead) * edge * (0.35 + 0.65 * vTone) * exp(-vFar * 0.10);
      gl_FragColor = vec4(lit * uLight + vec3(0.0009, 0.001, 0.0015), 0.0);
    }` }));
  const mesh = new InstancedMesh(g, m, n), q = new Quaternion(), z = new Vector3(0, 0, 1);
  list.forEach((p, k) => mesh.setMatrixAt(k, new Matrix4().compose(_a.set(p.x, p.y, p.z), q.setFromAxisAngle(z, p.turn), _b.set(p.broad, p.broad, p.tall))));
  mesh.frustumCulled = false;
  room.keep(mesh);
  mesh.layers.set(HIDDEN);
  group.add(mesh);
  lights(room, list, rand);
}

// Telephones that film it, held still, and the cameras that go off when something breaks
function lights(room, list, rand) {
  const n = list.length, spots = 170, screens = 26, at = new Float32Array(spots * 3), seed = new Float32Array(spots), kind = new Float32Array(spots);
  for (let k = 0; k < spots; k++) { const p = list[Math.floor(rand() * n)], still = k < screens ? 1 : 0; at.set([p.x, p.y, p.z + (still ? 1.42 : 1.62) * p.tall], k * 3); seed[k] = rand(); kind[k] = still; }
  const g = room.keep(new BufferGeometry());
  g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('aSeed', new BufferAttribute(seed, 1)); g.setAttribute('aStill', new BufferAttribute(kind, 1));
  room.bulbs = { uTime: { value: 0 }, uUp: room.people.uUp, uPixels: { value: 1000 }, uLight: room.people.uLight };
  const m = room.keep(new ShaderMaterial({ uniforms: room.bulbs, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float aSeed, aStill; uniform float uTime, uUp, uPixels, uLight; varying float vOn;
      void main() {
        float beat = floor(uTime * 7.0 + aSeed * 40.0), flash = step(1.0 - uUp * 0.10, fract(sin(beat * 12.9898 + aSeed * 78.233) * 43758.5453)) * exp(-fract(uTime * 7.0 + aSeed * 40.0) * 3.0);
        vOn = aStill > 0.5 ? 0.014 * step(0.35, fract(aSeed * 17.0 + floor(uTime * 0.07 + aSeed * 9.0) * 0.37)) * (0.6 + 0.4 * uLight) : flash;
        vec4 v = viewMatrix * vec4(position + vec3(0.0, 0.0, aStill * 0.02 * sin(uTime * 0.6 + aSeed * 30.0)), 1.0); gl_Position = projectionMatrix * v; gl_PointSize = vOn > 0.01 ? uPixels * (aStill > 0.5 ? 0.22 : 0.16) / -v.z : 0.0;
      }`,
    fragmentShader: 'varying float vOn; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * vOn * 9.0 * pow(max(0.0, 1.0 - r), 3.0), 0.0); }' })), points = new Points(g, m);
  points.frustumCulled = false;
  points.layers.set(HIDDEN);
  room.group.add(points);
}
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3();
