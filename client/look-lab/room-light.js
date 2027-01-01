// The light of a room as the page needs it: sun and the lamp at the shelf with real shadows, the light map, the probes for
// everything that moves, and a picture of the room for reflections. adopt(root) makes any object part of it.
// All rooms share one set of lights; the house (house/house.js) tells them before each room is drawn whose turn it is.
import {
  BasicShadowMap, Color, CubeTexture, Data3DTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, DataTexture, DataUtils,
  DirectionalLight, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Object3D, PMREMGenerator, RGBAFormat, RGBFormat, Scene, SpotLight,
  UnsignedInt5999Type, Vector3, Vector4, Box3
} from 'three';
import { roomTexts, SHADOW } from './chunks.js';
import { ownTexts } from '../own-texts.js';

export class RoomLight {
  constructor(renderer, scene, { size, grids, groups }, set) {
    this.renderer = renderer; this.scene = scene; this.set = set; ownTexts(renderer, roomTexts());
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = BasicShadowMap;
    this.map = lightMap(size, groups.light.map);
    this.uniforms = {
      uJitter: { value: 0 }, tAO: { value: null }, uAO: { value: new Vector4(0, 1, 1, 1) },
      uCapture: { value: new Vector3(0, -0.2, 1.25) }, uRoomLo: { value: new Vector3(set.room.x0, set.room.y0, 0) },
      uRoomHi: { value: new Vector3(set.room.x1, set.room.y1, set.room.eaves) }
    };
    this.grids = gridsOf(grids, groups); this.towards = new Vector3(...set.sun.d).normalize().negate();
    this.probes = this.grids.map((grid, k) => probeGrid(grid, k)); scene.add(...this.probes);
    this.sun = this.makeSun(set.sun); this.spot = this.makeSpot(set.spot); this.power = { sun: set.sun.power };
    this.seen = new WeakSet();
  }

  // Whose turn it is: how much light is on (1, or less in an empty room), which lamp, which probes. grids: as many as at the start
  turnTo({ lit = 1, sun = true, spot = this.set.spot, grids = this.grids }) {
    this.sun.intensity = sun ? this.power.sun * lit : 0;
    this.spot.position.set(...spot.at); this.spot.target.position.set(...spot.to); this.spot.color.setRGB(...spot.colour);
    this.spot.intensity = spot.power * lit; this.spot.angle = (spot.angle * Math.PI) / 180; this.spot.penumbra = spot.soft;
    this.spot.shadow.radius = -spot.size / (2 * Math.tan(this.spot.angle));
    this.probes.forEach((probe, k) => {
      const grid = grids[k]; probe.intensity = grid ? lit : 0;
      if (!grid) return void probe.boundingBox.set(NOWHERE, NOWHERE);
      probe.texture = grid.texture; probe.resolution.set(...grid.n); probe.boundingBox.min.set(...grid.lo); probe.boundingBox.max.set(...grid.hi);
    });
    this.now = { lit, grids };
  }

  // The sun only comes in through the roof windows, so its shadow map only has to cover the beams below them
  makeSun({ d, colour, power, size }) {
    const sun = new DirectionalLight(new Color(...colour), power), way = new Vector3(...d).normalize(), at = new Vector3(-0.2, 1.2, 0.9), far = 9, back = 5.0, half = [3.3, 3.3];
    sun.position.copy(at).addScaledVector(way, -back); sun.target.position.copy(at); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -half[0], right: half[0], top: half[1], bottom: -half[1], near: 0.1, far });
    sun.shadow.mapSize.set(4096, 4096);
    sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.0035; sun.shadow.radius = ((far - 0.1) * size * 0.9) / (2 * half[0]);
    this.scene.add(sun, sun.target); return sun;
  }

  makeSpot({ at, to, colour, power, angle, soft, size }) {
    const spot = new SpotLight(new Color(...colour), power, 0, (angle * Math.PI) / 180, soft, 2);
    spot.position.set(...at); spot.target.position.set(...to); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.camera.near = SHADOW.spotNear; spot.shadow.camera.far = SHADOW.spotFar; spot.shadow.bias = -0.0006; spot.shadow.normalBias = 0.004;
    spot.shadow.radius = -size / (2 * Math.tan(spot.angle)); this.scene.add(spot, spot.target);
    return spot;
  }

  // The soft light around a point, the same from all sides: for things that are drawn and not lit
  at(p, out = new Vector3()) {
    const { grids, lit } = this.now ?? { grids: this.grids, lit: 1 }, g = [...grids].reverse().find(({ lo, hi }) => [p.x, p.y, p.z].every((x, c) => x >= lo[c] && x <= hi[c])) ?? grids[0], w = [p.x, p.y, p.z].map((x, c) => Math.max(0, Math.min(g.n[c] - 1.001, ((x - g.lo[c]) / (g.hi[c] - g.lo[c])) * g.n[c] - 0.5))), i = w.map(Math.floor), sum = [0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const o = [k & 1, (k >> 1) & 1, k >> 2], f = o.reduce((a, b, c) => a * (b ? w[c] - i[c] : 1 - w[c] + i[c]), 1), at = (((i[2] + o[2] + 1) * g.n[1] + i[1] + o[1]) * g.n[0] + i[0] + o[0]) * 4;
      for (let c = 0; c < 3; c++) sum[c] += f * DataUtils.fromHalfFloat(g.data[at + c]);
    }
    return out.set(...sum).multiplyScalar(0.886227 * lit);
  }

  // Everything below root stands in the light of the room from now on
  adopt(root, { cast = true, receive = true } = {}) {
    root.traverse((o) => {
      if (!o.isMesh) return; if (cast && !o.userData.noShadow) o.castShadow = true; o.receiveShadow = receive;
      for (const m of [o.material].flat()) if (!this.seen.has(m)) { this.seen.add(m); this.install(m); }
    });
    return root;
  }

  install(material) {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => { before?.call(material, shader, renderer); Object.assign(shader.uniforms, this.uniforms); };
    material.customProgramCacheKey = () => key() + '|room'; material.needsUpdate = true;
  }

  // Has the shaders of everything that is visible made side by side, before it is drawn
  async ready(camera) { this.dark(); await this.renderer.compileAsync(this.scene, camera); }
  // something black for a start: with it, every shader is only made once
  dark() {
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment ??= pmrem.fromScene(new Scene(), 0, 0.1, 1, { size: 256 }).texture;
    pmrem.dispose();
  }

  // The picture for reflections, made beforehand by tools/set/shine.js: a cube, its smaller steps already softened for rougher and
  // rougher surfaces, the way PMREMGenerator of three.js leaves them
  mirror({ size, levels, groups }) {
    const { map } = groups.shine, steps = []; let at = 0;
    for (let l = 0; l <= levels; l++) {                      // one step more than is ever used: three.js counts the first one apart
      const w = size >> l, n = w * w, faces = Array.from({ length: 6 }, () => {
        const face = new DataTexture(l < levels ? map.subarray(at, at + n) : new Uint32Array(n), w, w, RGBFormat, UnsignedInt5999Type); at += n; return face;
      });
      steps.push({ image: faces });
    }
    const cube = new CubeTexture(steps[0].image); cube.mipmaps = steps.slice(1); cube.format = RGBFormat; cube.type = UnsignedInt5999Type;
    Object.assign(cube, { generateMipmaps: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, isPMREMTexture: true, needsUpdate: true });
    this.scene.environment = cube;
  }

  // Takes a picture of the room from the bench. hidden: things that should not be in it, they move
  capture(hidden = [], size = 256) {
    const was = hidden.map((o) => o.visible), pmrem = new PMREMGenerator(this.renderer), old = this.environment;
    hidden.forEach((o) => { o.visible = false; });
    this.uniforms.uAO.value.x = 0; this.dark();
    const cards = photographersCards(this.uniforms.uCapture.value); this.scene.add(cards);
    this.environment = pmrem.fromScene(this.scene, 0, 0.05, 40, { size, position: this.uniforms.uCapture.value });
    this.scene.environment = this.environment.texture; cards.removeFromParent();
    hidden.forEach((o, k) => { o.visible = was[k]; }); old?.dispose(); pmrem.dispose(); return this.environment;
  }
}

// What a photographer puts around a shiny thing: long bright strips above and dark cards at the sides. Only the reflections see
// them. Without them polished metal mirrors the same warm wall from all sides and looks like plastic.
function photographersCards(centre) {
  const all = new Group(), card = (turn, up, w, h, colour, power, far = 0.9) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(...colour).multiplyScalar(power), side: DoubleSide })), a = (turn * Math.PI) / 180, e = (up * Math.PI) / 180;
    m.up.set(0, 0, 1);
    m.position.set(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)).multiplyScalar(far).add(centre);
    m.lookAt(centre); all.add(m);
  };
  card(-115, 48, 1.3, 0.13, [1.0, 0.95, 0.88], 9); card(65, 58, 1.2, 0.10, [0.78, 0.90, 1.0], 6);        // strips
  card(80, 46, 1.5, 0.42, [1.0, 0.94, 0.86], 1.9);         // a wide soft one, or dark steel would be black
  // dark cards
  for (const turn of [-60, -165, 20]) card(turn, 20, 0.55, 0.30, [0.030, 0.026, 0.030], 1); card(-90, -14, 1.7, 0.16, [0.05, 0.04, 0.04], 1);
  return all;
}

export function lightMap([w, h], data) {
  const t = new DataTexture(data, w, h, RGBFormat, UnsignedInt5999Type);
  t.minFilter = t.magFilter = LinearFilter; t.generateMipmaps = false; t.channel = 1; t.needsUpdate = true;
  return t;
}

// The probes of a file as textures
export const gridsOf = (grids, groups) => grids.map((g) => {
  const data = groups[g.name].data, texture = new Data3DTexture(data, g.n[0], g.n[1], 7 * (g.n[2] + 2)); texture.format = RGBAFormat;
  texture.type = HalfFloatType; texture.minFilter = texture.magFilter = LinearFilter; texture.needsUpdate = true;
  return { ...g, data, texture };
});
const NOWHERE = new Vector3(0, 0, -99);

// The same thing LightProbeGrid of three.js is to the renderer, with light worked out beforehand
function probeGrid({ lo, hi, n, texture }, priority) {
  return Object.assign(new Object3D(), {
    isLight: true, isLightProbeGrid: true, texture, resolution: new Vector3(...n),
    boundingBox: new Box3(new Vector3(...lo), new Vector3(...hi)), priority, intensity: 1
  });
}
