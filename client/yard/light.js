// The light of the hall. It is a scene of its own, but it stands in the same picture as the house, so its surfaces go through the same
// changed shaders (look-lab/chunks.js) and need the numbers those ask for.
//
//   sun         comes in through strips in the roof, from behind, with real shadows
//   lamps       nine rows under the roof and what the windows give: too many and too large to be lights of the engine, so every surface
//               works out for itself what it gets of them (soft())
//   bay lamps   one over each bay, with real shadows; one over the box; one that is wherever somebody welds
//   haze        far things go towards the colour of the air
//   veil        the hall comes out of the empty studio round the house (house/ground.js) as grain: of every surface the share `veil` is left out,
//               and the picture mixes the grain of a dozen frames into one (look-lab/picture.js, steady). 1: nothing of the hall, 0: all of it
import {
  BackSide, BoxGeometry, Color, DirectionalLight, Mesh, MeshBasicMaterial, OrthographicCamera, PMREMGenerator, PointLight, Scene,
  SpotLight, Vector3, Vector4, WebGLRenderTarget,
} from 'three';

export const ROWS = 9, rowAt = (k) => -16 + k * 10;
const LAMP_HIGH = 17.4;

// shared by every surface of the hall. What stands here with null comes from the picture of the house
export const uniforms = {
  uRows: { value: new Float32Array(ROWS) }, uRowColour: { value: new Color('#ffe6c4') },
  uSky: { value: new Color('#c9dcf0') }, uGround: { value: new Color('#a8977c') }, uDay: { value: 1 },
  uHaze: { value: new Vector4(0.20, 0.215, 0.21, 0) }, uVeil: { value: 0 },
  uCapture: { value: new Vector3(2.5, 12, 2.2) }, uRoomLo: { value: new Vector3(-30, -22, -0.15) }, uRoomHi: { value: new Vector3(35, 68, 22) },
  uJitter: { value: 0 }, uGrain: { value: 0 }, tAO: { value: null }, uAO: { value: new Vector4(0, 1, 1, 1) },
};

const SOFT = /* glsl */`
uniform float uRows[${ROWS}], uDay, uVeil, uGrain; uniform vec3 uRowColour, uSky, uGround; uniform vec4 uHaze;
varying vec3 vPlace;
vec3 soft(vec3 p, vec3 n) {
  float sum = 0.0, up = max(${LAMP_HIGH.toFixed(1)} - p.z, 0.6);
  for (int k = 0; k < ${ROWS}; k++) {
    vec2 d = vec2(float(k) * 10.0 - 16.0 - p.y, up); float far = length(d); d /= far;
    sum += uRows[k] * max(0.0, (n.y * d.x + n.z * d.y) * 0.8 + 0.2) * d.y / far;
  }
  float aisle = 1.0 - 0.45 * smoothstep(17.0, 21.0, abs(p.x - 2.45));
  // the windows: from above, from the north end and from both sides
  float day = 0.55 + 0.45 * n.z + 0.25 * max(n.y, 0.0), low = 0.5 - 0.5 * n.z;
  return uRowColour * sum * aisle * 9.0 + (uSky * max(day, 0.0) * 0.62 + uGround * low * 0.34) * uDay;
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const AIR = /* glsl */`
{
  float far = length(vViewPosition), thick = 1.0 - exp(-max(far - 6.0, 0.0) * uHaze.w);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze.rgb, thick);
}
#include <fog_fragment>`;

// uGrain is uJitter under a name of its own: that one is declared with one kind of shadow only (look-lab/chunks.js), and a renderer without it
// could not compile the surface at all.
// The hall shows through the studio while the change begins: every pixel goes evenly through all its values in time. What stands in the house is SOLID
export const VEIL = `
#ifndef SOLID
  if (uVeil > 0.0 && fract(grain(gl_FragCoord.xy) + 0.61803399 * uGrain) < uVeil) discard;
#endif`;

const seen = new WeakSet();
// Any standard surface of three.js stands in the light of the hall from now on
export function inHall(material) {
  if (seen.has(material)) return material;
  seen.add(material);
  const before = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    // what somebody wears is a copy of the surface of parts (fun/material.js), and that one may have stood in the hall already
    if (shader.fragmentShader.includes('uRowColour')) return;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', `#include <project_vertex>
vec4 stands = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
stands = instanceMatrix * stands;
#endif
vPlace = (modelMatrix * stands).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${SOFT}`)
      .replace('#include <clipping_planes_fragment>', VEIL)
      .replace('#include <lights_fragment_maps>', `irradiance += soft(vPlace, inverseTransformDirection(geometryNormal, viewMatrix));
#include <lights_fragment_maps>`)
      .replace('#include <fog_fragment>', AIR);
  };
  material.customProgramCacheKey = () => `${key()}|hall`;
  material.needsUpdate = true;
  return material;
}

// What the crew asks of the light of a room (crew/stage.js, crew/finish.js)
export const roomOfHall = { install: (m) => inHall(m), seen, adopt: (o) => adopt(o) };

// Everything below root stands in the hall
export function adopt(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.userData.noShadow) o.castShadow = true;
    o.receiveShadow = true;
    for (const m of [o.material].flat()) if (m.isMeshStandardMaterial) inHall(m);
  });
  return root;
}

export class HallLight {
  // room: light of the house (look-lab/room-light.js), whose picture this is drawn into
  constructor(renderer, scene, room) {
    Object.assign(this, { renderer, scene });
    Object.assign(uniforms, { uJitter: room.uniforms.uJitter, uGrain: room.uniforms.uJitter, tAO: room.uniforms.tAO, uAO: room.uniforms.uAO });
    this.small = new WebGLRenderTarget(4, 4);
    this.nowhere = new OrthographicCamera(-0.001, 0.001, 0.001, -0.001, 0, 0.001); this.nowhere.position.set(0, 0, -500);
    this.sun = this.makeSun();
    this.bays = [[-4.8, 11.6], [9.7, 11.6]].map(([x, y]) => this.makeLamp([x, y - 4.2, 10.6], [x, y + 0.6, 0.6], { angle: 0.86, colour: '#ffe9cc' }));
    this.homes = this.bays.map((lamp) => ({ at: lamp.position.clone(), to: lamp.target.position.clone(), angle: lamp.angle }));
    this.box = this.makeLamp([3.4, 44, 16], [3.4, 44, 0], { angle: 1.0, colour: '#f3f1ea', size: 1024 });
    this.arc = new PointLight('#a9c8ff', 0, 14, 1.7); scene.add(this.arc);
    scene.environment = this.sky = this.surroundings();
    scene.background = null;
    this.stale = true;
  }

  makeSun() {
    const sun = new DirectionalLight('#ffdcae', 0), half = [46, 50], far = 150;
    sun.position.set(26, 72, 68); sun.target.position.set(2, 22, 0); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -half[0], right: half[0], top: half[1], bottom: -half[1], near: 1, far });
    sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    sun.shadow.radius = ((far - 1) * 0.0095) / (2 * half[0]);  // the sun is half a degree wide
    sun.shadow.autoUpdate = false;
    this.scene.add(sun, sun.target);
    return sun;
  }

  // The lamps of the house's shaders are 0.35 to 6.5 m from what they light (chunks.js, SHADOW). Ours hang higher, so their edge is given
  // as a width in the map, as for the sun
  makeLamp(at, to, { angle, colour, size = 2048 }) {
    const lamp = new SpotLight(new Color(colour), 0, 0, angle, 0.65, 1.6);
    lamp.position.set(...at); lamp.target.position.set(...to); lamp.castShadow = true;
    lamp.shadow.mapSize.set(size, size); Object.assign(lamp.shadow.camera, { near: 3, far: 24 });
    lamp.shadow.bias = -0.0008; lamp.shadow.normalBias = 0.012; lamp.shadow.radius = 0.16;
    lamp.shadow.autoUpdate = false;
    this.scene.add(lamp, lamp.target);
    return lamp;
  }

  // For a fight the two lamps of the bays hang over the start squares of the box: nobody builds then, and no material has to be made anew
  overBox(yes) {
    this.bays.forEach((lamp, k) => {
      const home = this.homes[k], x = 3.4 + (k ? 1 : -1) * 6.4;
      if (yes) { lamp.position.set(x, 40.5, 13.2); lamp.target.position.set(x, 44, 0); lamp.angle = 0.52; }
      else { lamp.position.copy(home.at); lamp.target.position.copy(home.to); lamp.angle = home.angle; }
    });
  }

  // What shiny things mirror: windows, rows of lamps and the warm floor, simplified
  surroundings() {
    const s = new Scene(), put = (size, at, colour, power, side) => {
      const m = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power), ...(side && { side }) }));
      m.position.set(...at); s.add(m);
    };
    put([62, 90, 23], [0, 11, 9], '#8d8a7c', 0.42, BackSide);
    put([62, 90, 0.1], [0, 11, -2.3], '#7b8a80', 0.40);
    put([62, 90, 0.1], [0, 11, 20], '#46544f', 0.30);
    for (const x of [-22, -11, 0, 11, 22]) put([8, 0.1, 13], [x, 55.5, 9], '#e6f0ff', 5.5);
    for (const x of [-30, 30]) put([0.1, 86, 3.6], [x, 11, 13], '#e6f0ff', 3.0);
    for (let k = 0; k < 5; k++) put([26, 2.4, 0.1], [0, 4 + k * 10, 19.6], '#fff3de', 6);
    for (let k = 0; k < 9; k++) for (const x of [-14, -5, 5, 14]) put([0.9, 0.9, 0.1], [x, -28 + k * 10, 15], '#ffe9c8', 22);
    put([14, 0.1, 5], [0, -15, 1], '#2a5249', 0.4);
    const maker = new PMREMGenerator(this.renderer), map = maker.fromScene(s, 0.02, 0.1, 120, { size: 256 }).texture;
    maker.dispose();
    s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    return map;
  }

  // Draws the shadows of these lights. To be called before the picture of the hall is begun, never during it (picture.js, each)
  shadows(lights) {
    const { renderer, scene } = this, from = renderer.getRenderTarget(), { autoUpdate } = renderer.shadowMap;
    for (const light of lights) light.shadow.needsUpdate = true;
    renderer.shadowMap.autoUpdate = true; renderer.setRenderTarget(this.small);
    renderer.render(scene, this.nowhere);
    renderer.shadowMap.autoUpdate = autoUpdate; renderer.setRenderTarget(from);
  }

  // Every map has to be there once, or the first picture has no shadows at all. The first time all shapes go to the card with it: one lamp after the other
  async everything(breathe) { for (const light of [...this.bays, this.box, this.sun]) { this.shadows([light]); await breathe(); } }
}
