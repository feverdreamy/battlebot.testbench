// How the machines get into the box: through a hatch in the roof beside each start square, on a steel plate that hangs on two racks.
// Everything stands at the outer side of the plate, so that nothing is between a machine and whoever looks at it from the middle.
//
//   const lift = new Lift(room, side, colour)        side 0: A, on the left. colour: whose it is, painted on the edge of the plate
//   lift.at(k, m)          hatch open 0 … 1, and the plate m above the floor. A machine on it stands PLATE higher than that
//   lift.x  lift.wide      where the middle of the plate is, and how wide it is (m)
import { BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry } from 'three';
import { geometryOf, skinOf } from '../look/skin.js';
import { raw } from '../look/parts.js';
import { surfaceTextures } from '../look/textures.js';

const MM = 1000, THICK = 0.012;
export const PLATE = 0.02;                                   // m: how high a machine stands when the plate lies on the floor

export class Lift {
  constructor(room, side, colour) {
    const s = room.size / 7, way = side ? 1 : -1, w = this.wide = 1.09 * s, d = this.deep = 1.06 * s;
    Object.assign(this, { room, side, way });
    this.x = way * (0.31 * room.size + 0.53 * s);
    this.top = room.lid + 1.3 * s;                            // higher up nobody sees it
    this.car = new Group();
    this.car.position.x = this.x;
    this.car.name = `lift ${side}`;
    const bars = [], box = (look, sx, sy, sz, x, y, z) => bars.push(skinOf(new BoxGeometry(sx * MM, sy * MM, sz * MM).translate(x * MM, y * MM, z * MM), { ...raw(look), bevel: false }));
    const post = way * (w / 2 + 0.035 * s), tall = room.lid + 1.6 * s, hang = d * 0.36;
    // angle iron round the plate, two racks, and the beam they hang on. The rack is cut into the side that looks outwards
    for (const y of [-1, 1]) box('steel-scale', w + 0.05 * s, 0.03 * s, PLATE - 0.003, 0, y * (d / 2 + 0.015 * s), PLATE / 2);
    box('steel-scale', 0.03 * s, d, PLATE - 0.003, -way * (w / 2 + 0.011 * s), 0, PLATE / 2);
    box('steel-scale', 0.05 * s, d + 0.06 * s, 0.05 * s, post, 0, 0.027 * s);
    for (const y of [-hang, hang]) {
      box('steel-ground', 0.045 * s, 0.045 * s, tall, post, y, tall / 2 + 0.004);
      const n = Math.floor(tall / (0.05 * s));
      for (let k = 0; k < n; k++) box('steel-ground', 0.014 * s, 0.045 * s, 0.022 * s, post + way * 0.029 * s, y, k * 0.05 * s);
      box('steel-scale', 0.10 * s, 0.012 * s, 0.10 * s, post, y + 0.028 * s, 0.03 * s);
    }
    box('steel-scale', 0.09 * s, hang * 2 + 0.2 * s, 0.09 * s, post, 0, tall - 0.06 * s);
    const frame = new Mesh(room.keep(geometryOf(bars)), room.steel), plate = new Mesh(room.keep(new BoxGeometry(w, d, THICK)), room.keep(tread()));
    plate.position.z = PLATE - THICK / 2;
    // the edge of the plate in the colour of whoever it belongs to
    const paint = room.keep(new MeshPhysicalMaterial({ color: new Color(colour), roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 })), edge = new Mesh(room.keep(new BoxGeometry(0.010 * s, d + 0.06 * s, PLATE + 0.001)), paint);
    edge.position.set(-way * (w / 2 + 0.031 * s), 0, PLATE / 2);
    for (const m of [frame, plate, edge]) { m.castShadow = m.receiveShadow = true; this.car.add(m); }
    this.shaft(s);
    room.group.add(this.car);
    this.at(0, 9);
  }

  // The opening in the roof: a frame of angle iron, two flaps that swing up, and the light of the loft above it
  shaft(s) {
    const { room, x, way } = this, w = this.wide + 0.14 * s, d = this.deep + 0.16 * s, z = room.lid, bars = [], steel = { ...raw('steel-scale'), bevel: false },
      bar = (sx, sy, sz, px, py, pz) => bars.push(skinOf(new BoxGeometry(sx * MM, sy * MM, sz * MM).translate(px * MM, py * MM, pz * MM), steel));
    for (const y of [-1, 1]) bar(w + 0.05 * s, 0.045 * s, 0.05 * s, x, y * d / 2, z + 0.02);
    for (const k of [-1, 1]) bar(0.045 * s, d, 0.05 * s, x + k * w / 2, 0, z + 0.02);
    room.group.add(new Mesh(room.keep(geometryOf(bars)), room.steel));
    this.flaps = [-1, 1].map((y) => {
      const g = new Group(), leaf = [skinOf(new BoxGeometry(w * MM, (d / 2 - 0.02 * s) * MM, 4).translate(0, (-y * d * MM) / 4, 0), { ...raw('steel-ground'), bevel: false }), skinOf(new CylinderGeometry(9 * s, 9 * s, w * MM, 10).rotateZ(Math.PI / 2), steel)];
      for (const k of [-0.3, 0.3]) leaf.push(skinOf(new BoxGeometry(30 * s, (d / 2 - 0.08 * s) * MM, 24 * s).translate(k * w * MM, (-y * d * MM) / 4, 14 * s), steel));
      const m = new Mesh(room.keep(geometryOf(leaf)), room.steel);
      g.add(m);
      g.position.set(x, (y * d) / 2, z + 0.045);
      room.group.add(g);
      return g;
    });
    // what shines through it when it is open
    this.loft = new MeshBasicMaterial({ color: '#000000' });
    const light = new Mesh(room.keep(new PlaneGeometry(w * 0.9, d * 0.9)), room.keep(this.loft));
    light.rotation.x = Math.PI;
    light.position.set(x + way * 0.05, 0, z + 1.5 * s);
    room.group.add(light);
    this.lamp = light;
  }

  at(k, m) {
    const { car, room } = this;
    this.open = k;
    this.high = m;
    car.position.z = m;
    car.visible = m < this.top && (k > 0 || m < room.lid - 0.05);
    this.flaps.forEach((f, n) => { f.rotation.x = (n ? -1 : 1) * -1.92 * k * k * (3 - 2 * k); });
    this.loft.color.set('#dfe6ff').multiplyScalar(1.5 * k);
    this.lamp.visible = k > 0.001;
  }

  dispose() { this.car.removeFromParent(); }
}

// Tread plate: bare steel with raised lentils, crossed in pairs, worn bright on top and dark between
function tread() {
  const m = new MeshPhysicalMaterial({ color: '#8d9095', metalness: 1, roughness: 0.42 }), t = surfaceTextures();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tNoise: { value: t.noise }, tScratch: { value: t.scratch } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vOwn; uniform sampler2D tNoise, tScratch; vec3 tLean;
        float lentil(vec2 p, out vec2 g) { vec2 q = abs(p) / vec2(0.0125, 0.0036); float r = dot(q, q); g = r < 1.0 ? 2.0 * p / vec2(0.0125, 0.0036) : vec2(0.0); return 1.0 - smoothstep(0.55, 1.0, r); }`)
      .replace('#include <roughnessmap_fragment>', `
        vec2 p = vOwn.xy, cell = floor(p / 0.03); float odd = mod(cell.x + cell.y, 2.0), a = odd > 0.5 ? 0.7854 : -0.7854, c = cos(a), s = sin(a); vec2 q = (fract(p / 0.03) - 0.5) * 0.03, lean;
        float up = lentil(vec2(c * q.x + s * q.y, c * q.y - s * q.x), lean); lean = vec2(c * lean.x - s * lean.y, s * lean.x + c * lean.y); float mm = max(length(dFdx(p)), length(dFdy(p))) * 1000.0, fine = 1.0 - smoothstep(2.0, 7.0, mm);
        vec4 n = texture2D(tNoise, p * 1.7), w = texture2D(tScratch, p * 1.1); float worn = smoothstep(0.25, 0.8, n.r * 0.6 + w.g * 0.6);
        up = mix(0.32, up, fine); tLean = vec3(lean * up * fine * 0.16, 0.0);
        diffuseColor.rgb *= mix(0.42 + 0.22 * n.g, 0.95 + 0.15 * worn, up); float roughnessFactor = mix(0.58, 0.30, up * (0.5 + 0.5 * worn));`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(tLean, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'tread';
  return m;
}
