// A small photo studio for looking at parts: soft boxes in a dim room, a key light as large as a window, and pictures made of many exposures, so
// that shadows are soft and edges smooth. Only the lab uses it; the game has its own light (studioLight in look.js, and ?hall in the lab).
import { AddEquation, BackSide, BoxGeometry, Color, CustomBlending, DirectionalLight, FloatType, HalfFloatType, Mesh, MeshBasicMaterial,
  OneFactor, OrthographicCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, Vector3, WebGLRenderTarget } from 'three';

const glow = (colour, power) => new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) });

function room() {
  const scene = new Scene(), add = (w, d, h, x, y, z, material, tilt = 0) => {
    const m = new Mesh(new BoxGeometry(w, d, h), material); m.position.set(x, y, z); m.rotation.x = tilt; scene.add(m);
  };
  const walls = new Mesh(new BoxGeometry(12, 12, 8), new MeshBasicMaterial({ color: '#3b3c40', side: BackSide }));
  walls.position.z = 3;
  scene.add(walls);
  // the table goes on, with pools of light: standing walls mirror it
  add(12, 12, 0.1, 0, 0, -0.95, glow('#c9c6bf', 0.34));
  // window overhead, with a bar
  add(4.6, 2.6, 0.1, -0.6, 1.2, 5.4, glow('#fffaf2', 5.2)); add(4.4, 0.05, 0.1, -0.6, 1.2, 5.3, glow('#77706a', 1));
  // tall boxes left and right
  add(0.1, 3.2, 3.4, -5.6, -0.6, 2.2, glow('#eaf1ff', 4.2)); add(0.1, 1.1, 4.2, 5.6, 1.6, 2.0, glow('#fff1dc', 5.5));
  // dark cards, for edges
  add(3, 0.1, 1.6, 1.5, -5.7, 2.6, glow('#ffffff', 1.5));
  add(12, 0.1, 1.2, 0, 5.8, 0.0, glow('#101114', 1));
  add(0.1, 12, 1.0, 5.8, 0, -0.2, glow('#101114', 1));
  for (const [x, y, w, d, p, turn] of [[-1.5, -2.6, 0.5, 2.6, 2.4, -0.35], [0.9, -2.6, 0.9, 2.2, 1.0, 0.3], [2.4, 2.0, 0.6, 2.6, 2.2, -0.9],
    [-2.4, 0.8, 2.4, 0.9, 1.1, 0.2]]) {
      const m = new Mesh(new BoxGeometry(w, d, 0.02), glow('#fffaf4', p)); m.position.set(x, y, -0.86); m.rotation.z = turn; scene.add(m);
    }
  // strips all round: a round thing shows them as lines of light
  for (const [x, y, w, p] of [[-2.6, -5.4, 0.9, 6], [1.9, -5.6, 0.35, 5], [3.6, 4.9, 0.9, 6], [-1.4, 5.7, 0.4, 4]]) {
    const m = new Mesh(new BoxGeometry(w, 0.08, 4.4), glow('#f4f6ff', p));
    m.position.set(x, y, 2.4);
    m.lookAt(0, 0, 2.4);
    m.up.set(0, 0, 1);
    m.rotation.set(0, 0, Math.atan2(y, x) + Math.PI / 2);
    scene.add(m);
  }
  return scene;
}

export function photoLight(renderer, scene) {
  const maker = new PMREMGenerator(renderer), set = room(), environment = maker.fromScene(set, 0.02, 0.1, 40,
    { size: 512, position: new Vector3(0, 0, 0.3) });
  maker.dispose();
  scene.environment = environment.texture; scene.environmentIntensity = 0.85;
  const lamp = (colour, power, at, map) => {
    const l = new DirectionalLight(colour, power);
    l.position.fromArray(at);
    l.userData.way = new Vector3(...at).normalize();
    l.castShadow = map > 0;
    if (map) { l.shadow.mapSize.set(map, map); l.shadow.radius = 2; } scene.add(l, l.target);
    return l;
  };
  return { key: lamp('#fff2e0', 1.9, [-1.6, -1.3, 3.1], 2048), rim: lamp('#cfdcff', 0.6, [2.4, 1.9, 1.9], 1024),
    dome: lamp('#f2f4ff', 1.15, [0.3, 0.2, 3], 1024) };
}

const screen = new PlaneGeometry(2, 2), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
const pass = (fragment, uniforms, more = {}) => new Mesh(screen,
  new ShaderMaterial({ uniforms, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D uFrom; uniform float uPart; void main() { ${fragment} }`, ...more }));

/** Takes one picture out of `count` exposures; between them the lamps move over their own size (one of them over the whole sky) and the camera by parts of a pixel */
export class Exposure {
  constructor(renderer) {
    this.renderer = renderer;
    this.add = pass('gl_FragColor = texture2D(uFrom, vUv) * uPart;', { uFrom: { value: null }, uPart: { value: 1 } },
      { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, toneMapped: false });
    this.show = pass('gl_FragColor = vec4(texture2D(uFrom, vUv).rgb, 1.0); #include <tonemapping_fragment>\n #include <colorspace_fragment>'.replace('#include <tone', '\n#include <tone'), { uFrom: { value: null }, uPart: { value: 1 } });
    this.adding = new Scene(); this.adding.add(this.add); this.showing = new Scene(); this.showing.add(this.show);
  }

  take(scene, camera, light, [x, y, w, h], { count = 24, soft = 0.16 } = {}) {
    const { renderer } = this, ratio = renderer.getPixelRatio(), W = Math.round(w * ratio), H = Math.round(h * ratio),
      one = new WebGLRenderTarget(W, H, { type: HalfFloatType }), sum = new WebGLRenderTarget(W, H, { type: FloatType, depthBuffer: false }),
      auto = renderer.autoClear, test = renderer.getScissorTest(), far = [light.key, light.rim, light.dome].map((l) => l.position.length()),
      side = new Vector3(), up = new Vector3();
    renderer.setScissorTest(false);
    renderer.autoClear = true;
    renderer.setRenderTarget(sum);
    const colour = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.setClearColor(colour, alpha);
    for (let k = 0; k < count; k++) {
      const a = k * 2.399963, r = Math.sqrt((k + 0.5) / count);
      [light.key, light.rim, light.dome].forEach((l, n) => {
        const way = l.userData.way ?? (l.userData.way = l.position.clone().normalize());
        side.set(0, 0, 1).cross(way).normalize();
        up.copy(way).cross(side);
        const wide = [soft, soft * 1.6, 3.2][n];
        l.position.copy(way).addScaledVector(side, Math.cos(a) * r * wide).addScaledVector(up,
          Math.sin(a) * r * wide).normalize().multiplyScalar(far[n]);
        l.updateMatrixWorld();
      });
      camera.setViewOffset(W, H, ((k * 0.7548777) % 1) - 0.5, ((k * 0.5698403) % 1) - 0.5, W, H);
      renderer.setRenderTarget(one);
      renderer.render(scene, camera);
      this.add.material.uniforms.uFrom.value = one.texture;
      this.add.material.uniforms.uPart.value = 1 / count;
      renderer.autoClear = false;
      renderer.setRenderTarget(sum);
      renderer.render(this.adding, flat);
      renderer.autoClear = true;
    }
    camera.clearViewOffset();
    renderer.setRenderTarget(null);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.setScissorTest(true);
    this.show.material.uniforms.uFrom.value = sum.texture;
    renderer.autoClear = false;
    renderer.render(this.showing, flat);
    renderer.autoClear = auto;
    renderer.setScissorTest(test);
    one.dispose();
    sum.dispose();
    [light.key, light.rim, light.dome].forEach((l, n) => l.position.copy(l.userData.way).multiplyScalar(far[n]));
  }
}
