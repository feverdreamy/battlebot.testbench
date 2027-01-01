// THE PAPER. A sheet lies over the live room, and whatever lies under it is seen as a drawing.
//
// The machine on the bench is in the room (room.js). Here the same shapes are drawn as lines, with the same camera, only where the sheet is.
// So nothing has to be kept in step: turning the camera turns both, and pulling the edge of the sheet moves the border between the two.
//
//   const paper = new Paper(canvas, eye, app)
//   paper.sheet                     { left, top, right, foot, floor, bend: [left, top, foot], scroll }: pixels; floor is where the strip begins
//   paper.holes                     [[[x, y] × 4, going round], …]: windows cut into the sheet, in pixels, through which one sees the live house
//   paper.figures                   what is drawn, see figure(); live: true means "the one on the bench, through the common camera"
//   paper.pick(figure, x, y)        id of the part under a pixel
//   paper.print(machine, {...})     a small drawing as a canvas, for lists
//   paper.fit(machine, view, w, h)  the size at which a machine fills a place
import * as THREE from 'three';
import { made, metals, suits } from './metal.js';
import { Drawing, SHEET } from './drawing.js';
import { Eye, cornersOf } from './eye.js';
import { copper } from './words.js';

export const INK = '#eef3ec', RED = '#ff6a48';
const V = THREE.Vector3, MM = new THREE.Matrix4().makeScale(0.001, 0.001, 0.001);

const MOST = 10;
const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const over = {
  depthTest: false, depthWrite: false, toneMapped: false, transparent: true, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};

// The drawing of a robot or of a single part, and, when one of its parts is picked, that part in metal
// How long it is across, in metres
const longOf = (m) => (m.long ??= m.box.min.distanceTo(m.box.max) / 1000);

export class Machine {
  constructor(id, model) {
    this.id = id;
    this.model = model;
    const items = model.items.filter((i) => i.mesh).map((i) => ({ id: i.id, ...shapeOf(i.mesh), item: i, glass: i.look === 'polycarbonate' }));
    for (const w of model.wires ?? []) items.push({ id: 'wire/' + w.id, lines: w.path, thick: copper(w.awg ?? 20) > 2 ? 1 : 0, wire: w });
    const d = this.drawing = new Drawing(items);
    for (const it of d.items) it.see = it.glass;
    this.box = d.box;
    this.middle = d.box.getCenter(new V());
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    d.object.scale.setScalar(1);
    d.object.traverse((o) => o.layers.set(1));
    this.group.add(d.object);
    this.metals = new Map();
  }

  boxOf(ids) { return ids.reduce((b, id) => { const k = this.drawing.index.get(id); return k === undefined ? b : b.union(this.drawing.boxes[k]); }, new THREE.Box3()); }
  weigh(ids) { return ids.reduce((s, id) => s + (this.model.items.find((i) => i.id === id)?.mass ?? 0), 0); }

  // Some of its parts as they really are, made when they are first asked for
  metal(ids) {
    const key = ids.join('+');
    if (!this.metals.has(key)) {
      const m = this.model, on = new Set(ids);
      const built = made().buildModel({
        ...m, items: m.items.filter((i) => on.has(i.id)), bolts: (m.bolts ?? []).filter((b) => on.has(b.item)), wires: [], loops: [],
        welds: [], pins: [], drives: [],
      }, { quality: 'high' });
      built.settle();
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      built.group.scale.setScalar(1000);                             // it is built in metres, and everything here is in millimetres
      built.group.traverse((o) => { o.castShadow = o.receiveShadow = false; });
      g.add(built.group);
      g.userData.built = built;                                      // what it holds on the card is given back with it
      this.metals.set(key, g);
    }
    return this.metals.get(key);
  }

  dispose() {
    this.drawing.dispose();
    this.group.removeFromParent();
    for (const g of [...this.metals.values(), this.spare]) { g?.userData.built?.dispose(); g?.removeFromParent(); }
    this.metals.clear();
    this.spare = null;
  }
}

const bytes = (b64) => {
  const raw = atob(b64), out = new Uint8Array(raw.length);
  for (let k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k);
  return out.buffer;
};
export function shapeOf(mesh) {
  const v = bytes(mesh.v), i = bytes(mesh.i);
  if (mesh.small) {
    const w = new Int16Array(v), f = new Float32Array(w.length);
    for (let k = 0; k < w.length; k++) f[k] = w[k] / 50;
    return { v: f, i: f.length / 3 < 65536 ? new Uint16Array(i) : new Uint32Array(i) };
  }
  return { v: new Float32Array(v), i: new Uint32Array(i) };
}

export class Paper {
  constructor(canvas, eye, app) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    r.autoClear = false;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.setClearColor(0, 0);
    Object.assign(this, { eye, app, own: new Eye(), figures: [], holes: [], dirty: true });
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera();
    this.camera.updateProjectionMatrix = () => {};
    this.sheet = { left: 1e5, top: 0, right: 1e5, foot: 1e5, floor: 1e5, bend: [0, 0, 0], scroll: 0 };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: FLAT, ...over, fragmentShader: PAPER,
      uniforms: {
        uFibre: { value: fibres() }, uSize: { value: new THREE.Vector2() }, uSheet: { value: new THREE.Vector4() },
        uBend: { value: new V() }, uFloor: { value: 0 }, uScroll: { value: 0 }, uScale: { value: 1 },
        uHole: { value: Array.from({ length: MOST * 4 }, () => new V()) }, uHoles: { value: 0 }, uShut: { value: 0 },
      },
    }));
    m.frustumCulled = false;
    this.flat = Object.assign(new THREE.Scene(), { u: m.material.uniforms }).add(m);
  }

  resize(w, h, dpr) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    Object.assign(this, { w, h, dpr, dirty: true });
    this.own.resize(w, h);
  }

  // ---- cameras

  // A figure of its own stands at x, y; a metre of it is `size` pixels long; az and el say from where it is seen, flat how far away one stands
  cameraOf(fig) {
    if (fig.live) return { eye: this.eye, matrix: fig.matrix ?? this.app.matrixOf(fig.machine.id), flat: fig.flat ?? 0 };
    const m = fig.machine.middle;
    const dist = Math.max(1.25, longOf(fig.machine) * 2);              // m; nearer than that one would stand in the middle of a digger
    this.own.now = { x: m.x / 1000, y: m.y / 1000, z: m.z / 1000, az: fig.az, el: fig.el, dist, f: fig.size * dist, sx: fig.x, sy: fig.y };
    return { eye: this.own, matrix: fig.pose ? fig.pose.clone().multiply(MM) : MM, flat: fig.flat ?? 0 };
  }
  // From millimetres on the machine to pixels, as this figure is seen now. out.back: the direction it is seen from, in the machine's own frame
  seer(fig) {
    const { eye, matrix, flat } = this.cameraOf(fig), see = eye.seer(eye.now, flat), p = new V();
    const back = eye.solve().back.transformDirection(matrix.clone().invert());
    return Object.assign((q) => see(p.fromArray(q).applyMatrix4(matrix)), { back });
  }
  boundsOf(fig, ids = null, moved = true) {
    const d = fig.machine.drawing, see = this.seer(fig), b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (const id of ids ?? d.ids) {
      const k = d.index.get(id);
      if (k === undefined || (!ids && id.startsWith('wire/'))) continue;
      const away = moved ? d.now[k].away : [0, 0, 0];
      for (const c of cornersOf(d.boxes[k])) {
        const [x, y] = see([c.x + away[0], c.y + away[1], c.z + away[2]]);
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      }
    }
    return b;
  }

  fit(machine, { az = 52, el = 26, flat = 0 }, w, h) {
    const b = this.boundsOf({ machine, x: 0, y: 0, size: 1000, az, el, flat }, null, false), k = Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0));
    return { size: k * 1000, dx: (-(b.x0 + b.x1) / 2) * k, dy: (-(b.y0 + b.y1) / 2) * k, w: (b.x1 - b.x0) * k, h: (b.y1 - b.y0) * k };
  }

  // ---- the picture

  get covers() { const s = this.sheet; return s.left <= 0 && s.top <= 0 && s.right >= this.w && s.foot >= s.floor; }

  render() {
    if (!this.dirty) return false;
    this.dirty = false;
    const { renderer: r, sheet: s, dpr } = this, u = this.flat.u;
    r.setRenderTarget(null);
    r.clear();
    u.uSize.value.set(this.w * dpr, this.h * dpr);
    u.uSheet.value.set(s.left, s.top, s.right, s.foot).multiplyScalar(dpr);
    u.uBend.value.set(...s.bend).multiplyScalar(dpr);
    u.uFloor.value = s.floor * dpr;
    u.uScroll.value = s.scroll * dpr;
    u.uScale.value = dpr;
    u.uHoles.value = this.cutHoles(u.uHole.value, dpr);
    u.uShut.value = (this.shut ?? 0) * dpr;
    this.camera.layers.set(0);
    r.render(this.flat, this.camera);
    for (const fig of this.figures) if (fig.machine && fig.alpha > 0.004) this.draw(fig);
    return true;
  }

  // Every side of a window as a line: how far a pixel is on the inner side of it
  cutHoles(out, dpr) {
    let n = 0;
    for (const hole of this.holes.slice(0, MOST)) {
      const c = [0, 1].map((k) => hole.reduce((s, p) => s + p[k], 0) / 4);
      hole.forEach((p, k) => {
        const q = hole[(k + 1) % 4], long = Math.max(1e-3, Math.hypot(q[0] - p[0], q[1] - p[1])), a = (q[1] - p[1]) / long, b = -(q[0] - p[0]) / long, side = a * (c[0] - p[0]) + b * (c[1] - p[1]) >= 0 ? 1 : -1;
        out[n * 4 + k].set(a * side, b * side, -(a * p[0] + b * p[1]) * side * dpr);
      });
      n++;
    }
    return n;
  }

  // Only this machine, only its lines
  alone(object, work) {
    this.scene.add(object);
    this.camera.layers.set(1);
    work();
    this.camera.layers.set(0);
    this.scene.remove(object);
  }

  inks(d, fig, near, W, H, scale, sheet) {
    const s = d.shared, [thin, thick] = fig.pen ?? [1.05, 2.3];
    s.uSize.value.set(W * scale, H * scale);
    s.uFree.value = sheet ? 0 : 1;
    if (sheet) {
      s.uSheet.value.set(sheet.left, sheet.top, sheet.right, sheet.foot).multiplyScalar(scale);
      s.uBend.value.set(...sheet.bend).multiplyScalar(scale);
    }
    s.uScale.value = scale;
    s.uNear.value = near;
    s.uAlpha.value = fig.alpha ?? 1;
    s.uVeil.value = (fig.veil ?? 1e5) * scale;
    s.uFoot.value = (fig.foot ?? 1e5) * scale;
    s.uCalm.value.set(...(fig.calm ?? [-2e5, -2e5, -1e5, -1e5])).multiplyScalar(scale);
    s.uInk.value.set(INK).convertLinearToSRGB();
    s.uRed.value.set(RED).convertLinearToSRGB();
    s.uWidth.value.set(thin * scale, thick * scale);
    d.cutLines.material.uniforms.uWidth.value.set(thick * 1.35 * scale, thick * 1.35 * scale);
    d.behind.visible = (fig.hidden ?? 0) > 0.01;
    d.hidden.value = (fig.hidden ?? 0) * (fig.alpha ?? 1);
  }

  draw(fig) {
    const { renderer: r, camera, scene, sheet: s, h, w } = this, { eye, matrix, flat } = this.cameraOf(fig), m = fig.machine;
    const c = eye.aim(camera, { flat, reach: longOf(m) });
    m.group.matrix.copy(matrix);
    m.group.matrixWorldNeedsUpdate = true;
    this.inks(m.drawing, fig, c.near, w, h, this.dpr, fig.free ? null : s);
    // the strip stays free, and metal has to be cut off where the sheet ends
    const x0 = fig.free ? 0 : Math.max(0, s.left), y1 = fig.free ? s.floor : Math.min(s.floor, s.foot), x1 = fig.free ? w : Math.min(w, s.right), y0 = fig.free ? 0 : Math.max(0, s.top);
    if (x1 <= x0 || y1 <= y0) return;
    r.setScissor(0, h - s.floor, w, s.floor);
    r.setScissorTest(true);
    this.alone(m.group, () => { r.clearDepth(); r.render(scene, camera); });
    if (fig.metal?.length && fig.alpha > 0.5 && made()) {
      this.studio(c);
      r.setScissor(x0, h - y1, x1 - x0, y1 - y0);
      const g = m.metal(fig.metal), k = m.drawing.index.get(fig.metal[0]), away = m.drawing.now[k]?.away ?? [0, 0, 0];
      g.matrix.copy(matrix).multiply(new THREE.Matrix4().makeTranslation(...away));
      g.matrixWorldNeedsUpdate = true;
      g.traverse((o) => { o.layers.set(0); });
      scene.add(g);
      r.clearDepth();
      const was = r.toneMappingExposure;
      r.toneMappingExposure = 1.7;                                     // on dark paper steel has to be lighter than in a bright room
      r.render(scene, camera);
      r.toneMappingExposure = was;
      scene.remove(g);
    }
    r.setScissorTest(false);
  }

  // The light on a picked part: from above on the left of whoever looks, as on a drawing
  studio(c) {
    this.light ??= made().studioLight(this.renderer, this.scene, { span: 0.5, shadow: 256 });
    const { key, rim } = this.light;
    key.castShadow = false;
    for (const [l, a, b, d] of [[key, -0.8, 1.1, 0.7], [rim, 1.2, 0.3, -0.5]]) {
      l.position.copy(c.at).addScaledVector(c.right, a * 2).addScaledVector(c.up, b * 2).addScaledVector(c.back, d * 2);
      l.target.position.copy(c.at);
      l.updateMatrixWorld();
      l.target.updateMatrixWorld();
    }
    this.scene.environmentRotation.set(0, 0, Math.atan2(c.back.y, c.back.x) + 2.2);
  }

  // Metal is made ready before anybody picks a part: its light, and one part of every kind
  // Once for each robot, and whoever comes later waits for the same
  warm(machine) { return (machine.warm ??= this.warm_(machine)); }
  async warm_(machine) {
    await Promise.all([metals(), suits(machine.model).catch((e) => console.warn(`What ${machine.id} wears did not come: ${e.message}`))]);
    const kinds = new Map(machine.model.items.filter((i) => i.mesh).map((i) => [`${i.look ?? ''}/${i.material ?? ''}`, i.id]));
    this.studio(this.eye.solve());
    await new Promise((go) => setTimeout(go, 30));
    const g = machine.metal([...kinds.values()]);
    g.traverse((o) => { o.layers.set(0); });
    await this.renderer.compileAsync(g, this.camera, this.scene);
    machine.metals.clear();
    machine.spare = g;                                                // as long as it is kept the card keeps the shaders
  }

  // Which part is under a pixel of a figure
  pick(fig, x, y) {
    const { renderer: r, scene, camera } = this, d = fig.machine.drawing, s = d.shared, px = new Uint8Array(4);
    const t = (this.picks ??= new THREE.WebGLRenderTarget(1, 1)), { eye, matrix, flat } = this.cameraOf(fig), c = eye.solve();
    c.cx -= x - 0.5;
    c.cy -= y - 0.5;
    eye.aim(camera, { flat, W: 1, H: 1, c, reach: longOf(fig.machine) });
    fig.machine.group.matrix.copy(matrix);
    fig.machine.group.matrixWorldNeedsUpdate = true;
    const others = [d.wash, d.behind, d.lines, d.cutLines].map((m) => [m, m.visible]);
    for (const [m] of others) m.visible = false;
    s.uPick.value = 1;
    d.solid.material.colorWrite = true;
    this.alone(fig.machine.group, () => {
      r.setRenderTarget(t);
      r.clear();
      r.render(scene, camera);
      r.readRenderTargetPixels(t, 0, 0, 1, 1, px);
      r.setRenderTarget(null);
    });
    s.uPick.value = 0;
    d.solid.material.colorWrite = false;
    for (const [m, v] of others) m.visible = v;
    this.dirty = true;
    const n = px[0] + px[1] * 256;
    return n ? d.ids[n - 1] : null;
  }

  // A small drawing as a picture of its own, for lists: drawn once, then it costs nothing. It fills w x h unless a size is given
  print(machine, { w, h, az = 52, el = 24, size = null, flat = 0.8, pen = [0.95, 1.9], metal = null } = {}) {
    const { renderer: r, scene, camera } = this, dpr = Math.min(2, this.dpr * 1.25), W = Math.round(w * dpr), H = Math.round(h * dpr);
    const f = this.fit(machine, { az, el, flat }, w - 6, h - 6), k = size ? size / f.size : 1;
    const fig = { machine, x: w / 2 + f.dx * k, y: h / 2 + f.dy * k, size: size ?? f.size, az, el, flat, pen };
    const t = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), d = machine.drawing, drawn = d.drawn, px = new Uint8Array(W * H * 4);
    const { eye, matrix } = this.cameraOf(fig), c = eye.aim(camera, { flat, W: w, H: h, reach: longOf(machine) });
    machine.group.matrix.copy(matrix);
    machine.group.matrixWorldNeedsUpdate = true;
    this.inks(d, fig, c.near, w, h, dpr, null);
    d.drawn = 1;
    this.alone(machine.group, () => {
      r.setRenderTarget(t);
      r.clear();
      r.render(scene, camera);
      r.readRenderTargetPixels(t, 0, 0, W, H, px);
      r.setRenderTarget(null);
    });
    t.dispose();
    d.drawn = drawn;
    this.dirty = true;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.className = 'print';
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const image = new ImageData(W, H), o = image.data;              // the graphics card counts from below and with the colours already dimmed
    for (let q = 0; q < H; q++) for (let p = 0; p < W; p++) {
      const a = ((H - 1 - q) * W + p) * 4, b = (q * W + p) * 4, alpha = px[a + 3];
      if (!alpha) continue;
      for (let e = 0; e < 3; e++) o[b + e] = Math.min(255, (px[a + e] * 255) / alpha);
      o[b + 3] = alpha;
    }
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  }
}

// Paper: clouds of the dye at three sizes in red, the fibres of the sheet in green, its grain in blue. Fits together at its edges
function fibres() {
  const n = 1024;
  const g = Object.assign(document.createElement('canvas'), { width: n, height: n }).getContext(
    '2d',
    { willReadFrequently: true }
  );
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  for (let k = 0; k < 5200; k++) {
    const x = rnd() * n;
    const y = rnd() * n;
    const a = rnd() * 6.283;
    const len = 14 + rnd() * 60;
    const bend = (rnd() - 0.5) * 26;
    const up = rnd() > 0.45;
    g.strokeStyle = up ? `rgba(255,255,255,${0.03 + rnd() * 0.12})` : `rgba(0,0,0,${0.03 + rnd() * 0.1})`;
    g.lineWidth = 0.5 + rnd() * 1.1;
    for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
      if (x + dx < -90 || x + dx > n + 90 || y + dy < -90 || y + dy > n + 90) continue;
      g.beginPath();
      g.moveTo(x + dx, y + dy);
      g.quadraticCurveTo(
        x + dx + Math.cos(a) * len * 0.5 - Math.sin(a) * bend,
        y + dy + Math.sin(a) * len * 0.5 + Math.cos(a) * bend,
        x + dx + Math.cos(a) * len,
        y + dy + Math.sin(a) * len
      );
      g.stroke();
    }
  }
  const hair = g.getImageData(0, 0, n, n).data, out = new Uint8Array(n * n * 4);
  const layer = (cells) => {
    const t = Float32Array.from({ length: cells * cells }, rnd), s = (x) => x * x * (3 - 2 * x);
    return (x, y) => {
      const u = (x / n) * cells;
      const v = (y / n) * cells;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const a = s(u - i);
      const b = s(v - j);
      const q = (p, r) => t[((r % cells) * cells) + (p % cells)];
      return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
    };
  };
  const [l1, l2, l3, l4] = [layer(3), layer(8), layer(23), layer(71)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4;
    out[k] = 255 * (l1(x, y) * 0.42 + l2(x, y) * 0.3 + l3(x, y) * 0.17 + l4(x, y) * 0.11);
    out[k + 1] = hair[k];
    out[k + 2] = 255 * rnd();
    out[k + 3] = 255;
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const PAPER = /* glsl */`
  uniform sampler2D uFibre; uniform float uScale, uFloor, uScroll; varying vec2 vUv; uniform vec3 uHole[${MOST * 4}]; uniform int uHoles; uniform float uShut;
  // how far inside a window: windows that touch are one, so a little is added on all sides
  float window(vec2 p) {
    float most = -1e5;
    for (int k = 0; k < uHoles; k++) {
      float in_ = 1e5; for (int e = 0; e < 4; e++) { vec3 l = uHole[k * 4 + e]; in_ = min(in_, dot(l.xy, p) + l.z); }
      most = max(most, in_);
    }
    return most + 1.2 * uScale - uShut;
  }
  ${SHEET}
  void main() {
    vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), at = (px + vec2(uScroll, 0.0)) / uScale;
    float strip = uFloor - px.y, open = uHoles > 0 ? window(px) : -1e5, lies = off(px), d = min(max(lies, open), strip) / uScale;
    if (d > 0.0 && open > lies) {                                          // a window: its cut edge throws a thin shadow on what stands behind it
      float a = max(0.34 * exp(-d / 3.5), 1.0 - smoothstep(0.0, 1.1, d)); gl_FragColor = vec4(vec3(0.028, 0.10, 0.165) * a, a); return;
    }
    if (d > 0.0) {                                                         // it lies on top and throws a shadow on what is under it
      float a = 0.42 * exp(-d / 5.0) + 0.30 * exp(-d / 26.0) + 0.10 * exp(-d / 90.0);
      gl_FragColor = vec4(vec3(0.020, 0.018, 0.022) * a, a); return;
    }
    vec4 cloud = texture2D(uFibre, at / 3900.0 + 0.13), paper = texture2D(uFibre, at / 690.0), fine = texture2D(uFibre, at.yx / 290.0 + 0.37);
    float dye = cloud.r * 0.8 + texture2D(uFibre, at.yx / 1500.0 + 0.2).r * 0.2;
    vec3 c = mix(vec3(0.026, 0.128, 0.216), vec3(0.046, 0.188, 0.302), smoothstep(0.2, 0.8, dye));
    c *= 1.0 + (paper.g - 0.5) * 0.55 + (fine.g - 0.5) * 0.30 + (fine.b - 0.5) * 0.075;
    // The dye runs together where the sheet ends, and the cut edge itself has caught the light
    float in_ = (strip > 0.0 ? -lies : -strip) / uScale; c *= mix(1.0, 0.80, exp(-in_ / 34.0));
    c = mix(c, vec3(0.70, 0.80, 0.82), 0.72 * (1.0 - smoothstep(0.55, 1.6, in_)));
    // The strip is a sheet of its own, on top of the others
    if (strip > 0.0) c *= 1.0 - 0.38 * exp(-strip / uScale / 12.0); else c *= 0.86;
    gl_FragColor = vec4(c, 1.0);
  }`;
