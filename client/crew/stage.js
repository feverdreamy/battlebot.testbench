// What light the crew stands in. Their shaders are their own (soft stuff, fur, glaze, drawn faces), so everything they need
// to know about the hall is collected here once and shared by all of them: the key lamp with its shadow map, what the hall looks
// like in something shiny, the way up, who is looking.
import {
  BackSide, BoxGeometry, Color, CubeCamera, GLSL3, HalfFloatType, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshBasicMaterial, NoToneMapping, Scene, ShaderMaterial, Vector3, WebGLCubeRenderTarget,
} from 'three';
import { finishFor } from './finish.js';
import { CAST } from './port/body.js';

const SIZE = 128;
const skies = new WeakMap();                       // renderer → the bright studio, one for all crews
const v = new Vector3(), w = new Vector3();

// A bright shop in reflections: soft boxes overhead, a window, warm wood below. Only ever seen in glaze, chrome and eyes
function studio() {
  const room = new Scene();
  const add = (size, at, colour, power = 1, side) => {
    const mesh = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power), ...(side ? { side } : {}) }));
    mesh.position.set(...at);
    room.add(mesh);
  };
  add([24, 24, 11], [0, 0, 4.4], '#6d7480', 0.62, BackSide);
  add([24, 24, 0.1], [0, 0, 9.7], '#dfe6f2', 0.75);
  add([24, 24, 0.1], [0, 0, -1], '#a98d6c', 0.42);
  for (const x of [-5.4, 0, 5.4]) add([1.1, 13, 0.1], [x, 0, 8.4], '#fff6ea', 5.2);
  add([0.1, 9, 4.2], [-11.6, 2, 4.4], '#d6e6ff', 3.4);
  add([7, 0.1, 2.4], [-3, -11.6, 4.4], '#ffe2bd', 1.7);
  add([24, 0.2, 1], [0, 11.6, 1.4], '#2c3388', 0.8);
  return room;
}

export class Stage {
  // room: the light of the workshop (look-lab/room-light.js). With it everybody is lit by three.js like the bench they stand at
  constructor(renderer, { up = [0, 0, 1], power = 1, room = null } = {}) {
    Object.assign(this, { renderer, power, room, key: null, plain: false, made: [] });
    const value = (x) => ({ value: x });
    this.u = {
      uTime: value(0), uEye: value(new Vector3()), uUp: value(new Vector3(...up)), uSunDir: value(new Vector3(-0.4, -0.5, 0.76).normalize()),
      uSunCol: value(new Vector3(0.9, 0.87, 0.82)), uSky: value(null), uSkyLod: value(Math.log2(SIZE)), uShadowMap: value(null),
      uShadowMat: value(new Matrix4()), uShadowOn: value(0), uSoft: value(1.3), uShade: value(1), uNight: value(0), uGround_: value(new Vector3(0.30, 0.25, 0.2)),
    };
    this.lamp = new Vector3(0.62, 0.6, 0.57);          // the soft light that always comes with whoever is looking
    if (!renderer) return;
    if (skies.has(renderer)) this.u.uSky.value = skies.get(renderer).texture;
    else { this.reflect(); skies.set(renderer, this.sky); this.sky = null; }
  }

  // Takes the picture of the hall that is mirrored in them: of `scene` from the point `at`, or of a bright studio
  reflect(scene = null, at = [0, 0, 1]) {
    const target = new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    const camera = new CubeCamera(0.05, 60, target), room = scene ?? studio(), { toneMapping, shadowMap } = this.renderer, auto = shadowMap.autoUpdate;
    camera.position.set(...at);
    this.renderer.toneMapping = NoToneMapping;
    shadowMap.autoUpdate = false;
    camera.update(this.renderer, room);
    this.renderer.toneMapping = toneMapping;
    shadowMap.autoUpdate = auto;
    if (!scene) room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.sky?.dispose();
    this.sky = target;
    this.u.uSky.value = target.texture;
  }

  // The lamp whose light and shadow the crew takes part in: a DirectionalLight or SpotLight of the scene
  follow(key) { this.key = key; }

  // A lamp only draws a shadow of the crew if its shadow camera sees the layer their shadows are on
  castFrom(scene) {
    scene.traverse((light) => {
      if (!light.isLight || !light.castShadow || !light.shadow || light.isPointLight) return;
      light.shadow.camera.layers.enable(0);
      light.shadow.camera.layers.enable(CAST);
    });
  }

  // How tall something `size` metres high at `at` is on the screen, in pixels: bodies choose their detail by it
  pixels(at, size) {
    const { camera, renderer } = this;
    if (!renderer || !camera?.isPerspectiveCamera) return 900;
    return size * camera.projectionMatrix.elements[5] * 0.5 * renderer.domElement.height / Math.max(0.05, this.u.uEye.value.distanceTo(at));
  }
  step(time, camera) {
    const { u, key } = this;
    if (camera) this.camera = camera;
    u.uTime.value = time;
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    if (!key) return;
    key.getWorldPosition(v);
    key.target.getWorldPosition(w);
    u.uSunDir.value.copy(v).sub(w).normalize();
    // three.js divides by pi when light leaves a matt surface; a spot lamp also fades with the distance
    const reach = key.isSpotLight ? 1 / Math.max(0.2, v.distanceTo(w)) ** key.decay : 1, bright = Math.min(2.2, key.intensity * reach) * this.power / Math.PI * 1.5;
    u.uSunCol.value.set(key.color.r, key.color.g, key.color.b).multiplyScalar(bright);
    const map = key.castShadow && key.shadow.map?.depthTexture;
    u.uShadowOn.value = map ? 1 : 0;
    u.uShadowMap.value = map || null;
    if (map) u.uShadowMat.value.copy(key.shadow.matrix);
  }

  // How port/body.js and the gloves ask for a material: GLSL 3, with everything above in it
  mat(vertexShader, fragmentShader, { uniforms = {}, ...rest } = {}) {
    const material = new ShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, ...rest });
    material.uniforms = { ...this.u, ...uniforms };
    return material;
  }

  // what bodies are made of in the light of a room
  finish(uniforms, words, look) { return finishFor(this, uniforms, words, look); }

  // Everything ordinary below `group` stands in the light of the room too. Called for every picture: what is known costs nothing
  settle(group) {
    const { room } = this;
    if (!room) return;
    group.traverse((o) => {
      const m = o.material;
      if (m?.isMeshStandardMaterial && !room.seen.has(m)) { room.seen.add(m); room.install(m); }
    });
  }

  ask(group) { this.made.push(group); }

  // everything that was asked for is compiled beside the picture instead of in the middle of it
  async linked(patience = 8000) {
    const groups = this.made.splice(0), { camera, scene, renderer } = this;
    if (!renderer || !camera || !scene) return;
    const before = renderer.getRenderTarget();
    if (this.into) renderer.setRenderTarget(this.into());
    const all = groups.map((g) => renderer.compileAsync(g, camera, scene));
    renderer.setRenderTarget(before);
    await Promise.race([Promise.allSettled(all), new Promise((done) => setTimeout(done, patience))]);
  }

  dispose() { this.sky?.dispose(); }
}
