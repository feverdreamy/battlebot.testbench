// FOR TRYING OUT ONLY. A small box to fight in, a lamp over each pilot, and the two jointed figures of sparring.js drawn as plain machines.
import {
  BackSide, BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, PMREMGenerator, Quaternion, RingGeometry, Scene, SphereGeometry, SpotLight, SRGBColorSpace, Vector2, Vector3,
} from 'three';
import { Shapes } from '../crew/shapes.js';
import { CAST } from '../crew/port/body.js';
import { MAN } from './sparring.js';

export const HALF = 1.6, FLOOR = 0.2, MARK = HALF + 0.76, TALL = 2.15;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const paint = (w, h, draw) => { const c = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(c.getContext('2d'), w, h); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; };

// the floor of the box: dark painted steel, a drawing in chalk, years of feet
function floorPicture(colours) {
  return paint(2048, 2048, (g, n) => {
    const r = random(7), k = n / (HALF * 2), c = n / 2;
    g.fillStyle = '#26343a'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 900; i++) { g.strokeStyle = `rgba(${r() < 0.5 ? '20,30,34' : '70,92,98'},${0.02 + r() * 0.05})`; g.lineWidth = 2 + r() * 26; const y = r() * n; g.beginPath(); g.moveTo(-10, y); g.lineTo(n + 10, y + (r() - 0.5) * 30); g.stroke(); }
    for (let i = 0; i < 260; i++) { const a = r() * 7, d = Math.sqrt(r()) * n * 0.36, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d, w = 20 + r() * 90; const f = g.createRadialGradient(x, y, 0, x, y, w); f.addColorStop(0, `rgba(150,160,158,${0.03 + r() * 0.05})`); f.addColorStop(1, 'rgba(150,160,158,0)'); g.fillStyle = f; g.fillRect(x - w, y - w, 2 * w, 2 * w); }
    g.strokeStyle = 'rgba(236,224,196,.82)'; g.lineWidth = 0.014 * k; g.beginPath(); g.arc(c, c, 0.72 * k, 0, 7); g.stroke(); g.lineWidth = 0.005 * k; g.beginPath(); g.arc(c, c, 0.68 * k, 0, 7); g.stroke();
    g.strokeRect(0.10 * k, 0.10 * k, n - 0.2 * k, n - 0.2 * k);
    colours.forEach((col, i) => { const x = c + (i ? 1 : -1) * 1.22 * k; g.strokeStyle = col; g.lineWidth = 0.022 * k; g.beginPath(); g.moveTo(x - (i ? 1 : -1) * 0.13 * k, c - 0.26 * k); g.lineTo(x + (i ? 1 : -1) * 0.10 * k, c - 0.26 * k); g.lineTo(x + (i ? 1 : -1) * 0.10 * k, c + 0.26 * k); g.lineTo(x - (i ? 1 : -1) * 0.13 * k, c + 0.26 * k); g.stroke(); });
    for (let i = 0; i < 240; i++) { g.strokeStyle = `rgba(${r() < 0.6 ? '16,20,22' : '190,196,190'},${0.05 + r() * 0.16})`; g.lineWidth = 1 + r() * 3; const x = r() * n, y = r() * n, a = r() * 7, l = 20 + r() * 160; g.beginPath(); g.arc(x, y, l, a, a + 0.2 + r() * 0.7); g.stroke(); }
  });
}
// boards of the hall
function boards() {
  return paint(1024, 1024, (g, n) => {
    const r = random(23); for (let i = 0; i < 8; i++) { const x = (i * n) / 8, l = 0.8 + r() * 0.35; g.fillStyle = `rgb(${92 * l | 0},${64 * l | 0},${44 * l | 0})`; g.fillRect(x, 0, n / 8, n); for (let j = 0; j < 90; j++) { g.strokeStyle = `rgba(${r() < 0.5 ? '40,24,14' : '140,104,72'},${r() * 0.14})`; g.lineWidth = 0.5 + r() * 2; const u = x + r() * n / 8; g.beginPath(); g.moveTo(u, 0); g.bezierCurveTo(u + (r() - 0.5) * 12, n / 3, u + (r() - 0.5) * 12, n * 0.66, u, n); g.stroke(); } g.fillStyle = 'rgba(12,7,4,.85)'; g.fillRect(x, 0, 3, n); }
  });
}

function surroundings(renderer) {
  const s = new Scene(), add = (size, at, colour, power, side) => { const m = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power), side: side ?? 0 })); m.position.set(...at); s.add(m); };
  add([18, 14, 7], [0, 0, 3.2], '#2c3a3a', 0.30, BackSide); add([18, 14, 0.1], [0, 0, -0.3], '#5a4030', 0.28);
  for (const y of [-1.2, 1.2]) add([3.6, 0.5, 0.05], [0, y, 4.6], '#ffe2b8', 9);
  add([0.1, 5, 1.6], [-8.6, 1, 2.6], '#ffb871', 2.4); add([0.1, 5, 1.6], [8.6, 1, 2.6], '#ffb871', 1.6); add([6, 0.1, 1.2], [0, -6.6, 3.0], '#b9d4e8', 1.3);
  const p = new PMREMGenerator(renderer), t = p.fromScene(s, 0.02, 0.1, 40, { size: 256 }); p.dispose(); return t.texture;
}

export class Ring {
  constructor(renderer, scene, colours) {
    this.scene = scene; this.group = new Group(); scene.add(this.group); this.hidden = [];
    scene.environment = surroundings(renderer); scene.environmentIntensity = 0.5; scene.background = new Color('#0b0f10');
    this.hall(); this.box(colours); this.lamps(colours);
  }

  mesh(g, m, at = [0, 0, 0], { cast = true, take = true } = {}) { const o = new Mesh(g, m); o.position.set(...at); o.castShadow = cast; o.receiveShadow = take; this.group.add(o); return o; }

  hall() {
    const wood = boards(); wood.wrapS = wood.wrapT = 1000; wood.repeat.set(7, 8.6);
    this.mesh(new PlaneGeometry(18, 24), new MeshStandardMaterial({ map: wood, color: '#8d8078', roughness: 0.82 }), [0, 0, 0], { cast: false });
    // walls: a dark green panel below, plaster above, a rail between them; far enough away to be nothing but colour
    const low = new MeshStandardMaterial({ color: '#152826', roughness: 0.9 }), high = new MeshStandardMaterial({ color: '#4a3328', roughness: 1 }), rail = new MeshStandardMaterial({ color: '#6b4a2a', roughness: 0.8 });
    for (const [x, y, turn, long] of [[0, 5.2, 0, 18], [0, -10, Math.PI, 18], [-6.6, 0, Math.PI / 2, 14], [6.6, 0, -Math.PI / 2, 14]]) {
      const g = new Group(); g.position.set(x, y, 0); g.rotation.z = turn; this.group.add(g);
      const add = (geo, m, z, d) => { const o = new Mesh(geo, m); o.position.set(0, d, z); o.receiveShadow = true; g.add(o); };
      add(new BoxGeometry(long, 0.1, 1.5), low, 0.75, 0.05); add(new BoxGeometry(long, 0.1, 4), high, 3.5, 0.06); add(new BoxGeometry(long, 0.16, 0.09), rail, 1.52, 0);
    }
    // a string of bulbs along the wall
    const r = random(5), n = 34, bulbs = new InstancedMesh(new SphereGeometry(0.035, 12, 8), new MeshBasicMaterial({ color: new Color('#ffb866').multiplyScalar(6) }), n), m = new Matrix4();
    for (let i = 0; i < n; i++) { const t = (i % 17) / 16, back = i < 17, sag = Math.sin(t * Math.PI * 4) ** 2 * 0.22; m.makeTranslation(...(back ? [-6 + t * 12, 4.95, 2.75 - sag + r() * 0.02] : [i % 2 ? 6.4 : -6.4, -5 + t * 9.4, 2.75 - sag])); bulbs.setMatrixAt(i, m); }
    this.group.add(bulbs); this.hidden.push(bulbs);
  }

  box(colours) {
    const top = new MeshPhysicalMaterial({ map: floorPicture(colours), roughness: 0.62, metalness: 0.1 });
    const o = this.mesh(new PlaneGeometry(HALF * 2, HALF * 2), top, [0, 0, FLOOR], { cast: false }); void o;
    const s = new Shapes(), out = HALF + 0.05;
    for (const k of [-1, 1]) { s.block('#2b3336', [0, k * out, FLOOR / 2 + 0.02], [HALF * 2 + 0.2, 0.1, FLOOR + 0.05], 0.012); s.block('#2b3336', [k * out, 0, FLOOR / 2 + 0.02], [0.1, HALF * 2 + 0.2, FLOOR + 0.05], 0.012); }
    for (const x of [-1, 1]) for (const y of [-1, 1]) { s.block('brushed', [x * out, y * out, FLOOR + TALL / 2], [0.055, 0.055, TALL], 0.006); s.turned('brass', [[0, 0], [0.04, 0], [0.04, 0.012], [0.02, 0.028], [0, 0.03]], [x * out, y * out, FLOOR + TALL]); }
    for (const k of [-1, 1]) { s.block('brushed', [0, k * out, FLOOR + TALL], [HALF * 2 + 0.1, 0.035, 0.035], 0.005); s.block('brushed', [k * out, 0, FLOOR + TALL], [0.035, HALF * 2 + 0.1, 0.035], 0.005); }
    this.group.add(s.done('box'));
    // clear sheets: only their shine is seen
    const clear = new MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.035, roughness: 0.04, metalness: 0, clearcoat: 1, depthWrite: false, side: DoubleSide });
    for (const [x, y, t] of [[0, out, 0], [0, -out, 0], [out, 0, Math.PI / 2], [-out, 0, Math.PI / 2]]) { const p = new Mesh(new BoxGeometry(HALF * 2, 0.006, TALL), clear); p.position.set(x, y, FLOOR + TALL / 2); p.rotation.z = t; this.group.add(p); this.hidden.push(p); }
    // where each pilot stands: a round mat in a ring of its colour
    colours.forEach((c, i) => {
      const x = i ? MARK : -MARK;
      this.mesh(new CylinderGeometry(0.44, 0.45, 0.018, 64).rotateX(Math.PI / 2), new MeshPhysicalMaterial({ color: '#2a2422', roughness: 0.85 }), [x, 0, 0.009]);
      this.mesh(new RingGeometry(0.385, 0.415, 72), new MeshStandardMaterial({ color: c, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 }), [x, 0, 0.0186], { cast: false });
    });
  }

  lamps(colours) {
    const { scene } = this, sun = this.key = new DirectionalLight('#ffe9cc', 0.9); sun.position.set(-1.6, -3.2, 5.6); sun.target.position.set(0, 0, 0.6); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 2.6, bottom: -2.6, near: 1, far: 11 }); sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.012; sun.shadow.radius = 4;
    const rim = new DirectionalLight('#9fc4ff', 0.8); rim.position.set(2.4, 5, 3.4); rim.target.position.set(0, 0, 1);
    scene.add(sun, sun.target, rim, rim.target, new HemisphereLight('#ffe6c4', '#3a2a22', 0.16));
    // the fight itself stands in a pool of light, the hall round it does not
    const over = new SpotLight('#fff1da', 150, 7, 0.50, 0.5, 2); over.position.set(-0.3, -0.7, 4.7); over.target.position.set(0, 0, 0.3); over.castShadow = true; over.shadow.mapSize.set(2048, 2048); over.shadow.bias = -0.0005; over.shadow.normalBias = 0.01; over.shadow.radius = 4; over.shadow.camera.near = 1.5; scene.add(over, over.target);
    // an enamel shade from the workshop over each of the two, and one over the box
    const shade = (c) => new MeshPhysicalMaterial({ color: c, roughness: 0.35, clearcoat: 1, side: DoubleSide });
    const bell = new LatheGeometry([[0.03, 0.17], [0.05, 0.16], [0.07, 0.11], [0.15, 0.05], [0.205, 0], [0.21, 0], [0.155, 0.056], [0.078, 0.118], [0.05, 0.172], [0.03, 0.18]].map((p) => new Vector2(...p)), 48).rotateX(Math.PI / 2);
    this.spots = colours.map((c, i) => {
      const x = (i ? 1 : -1) * (MARK + 0.10), y = -0.28, z = 2.72, lamp = this.mesh(bell, shade(c), [x, y, z], { take: false }), bulb = new Mesh(new SphereGeometry(0.05, 20, 14), new MeshBasicMaterial({ color: new Color('#ffd9a0').multiplyScalar(9) }));
      bulb.position.set(x, y, z + 0.045); this.group.add(bulb); this.hidden.push(bulb); void lamp;
      const cord = new Mesh(new CylinderGeometry(0.006, 0.006, 2, 8).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: '#1a1614' })); cord.position.set(x, y, z + 1.17); this.group.add(cord);
      const l = new SpotLight('#ffd3a0', 26, 6, 0.62, 0.7, 2); l.position.set(x, y, z + 0.02); l.target.position.set((i ? 1 : -1) * MARK, 0, 0.6); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.01; l.shadow.radius = 5; l.shadow.camera.near = 0.4;
      scene.add(l, l.target); return l;
    });
    for (const l of [sun, over, ...this.spots]) { l.shadow.camera.layers.enable(0); l.shadow.camera.layers.enable(CAST); }
    const g = new CircleGeometry(0.001, 3); g.dispose();
  }
}

// ---- a plain machine on the joints of a Doll ---------------------------------------------------------------

const _q = new Quaternion(), _m = new Matrix4(), DOWN = V(0, 0, -1);

export class Machine {
  constructor(parent, doll, colour) {
    this.doll = doll; this.group = new Group(); this.group.name = 'mech'; parent.add(this.group); this.parts = {};
    const k = doll.k, part = (name, draw) => { const s = new Shapes(); draw(s); const g = s.done(name); g.scale.setScalar(k); g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); this.group.add(g); this.parts[name] = g; return g; };
    const can = (s, at, r, l, axis = [0, 1, 0]) => { const [x, y, z] = at, [a, b, c] = axis, h = l / 2; s.turned('black', [[0, -h], [r * 0.93, -h], [r, -h + 0.006], [r, h - 0.006], [r * 0.93, h], [0, h]], at, axis); s.turned('brass', [[0, 0], [r * 0.55, 0], [r * 0.55, 0.004], [r * 0.2, 0.006], [0, 0.006]], [x + a * h, y + b * h, z + c * h], axis); s.turned('brass', [[0, 0], [r * 0.55, 0], [r * 0.55, 0.004], [r * 0.2, 0.006], [0, 0.006]], [x - a * h, y - b * h, z - c * h], [-a, -b, -c]); };
    const cream = '#e4d6b8', M = MAN;
    part('pelvis', (s) => { s.block('brushed', [0, 0, 0.005], [0.13, 0.17, 0.10], 0.02); s.block(colour, [0.03, 0, 0.015], [0.12, 0.12, 0.085], 0.03); can(s, [0, 0.115, -0.045], 0.052, 0.05); can(s, [0, -0.115, -0.045], 0.052, 0.05); s.turned('gun', [[0, 0], [0.055, 0], [0.055, 0.05], [0, 0.05]], [0, 0, 0.045]); });
    part('trunk', (s) => {
      s.turned('gun', [[0.035, 0], [0.05, 0.01], [0.05, 0.03], [0.036, 0.045], [0.05, 0.06], [0.05, 0.08], [0.036, 0.095]], [0, 0, -0.01]);
      s.block(colour, [0.015, 0, 0.225], [0.20, 0.27, 0.23], 0.055); s.block(cream, [0.105, 0, 0.235], [0.05, 0.17, 0.12], 0.02); s.block('dark', [-0.105, 0, 0.22], [0.09, 0.19, 0.20], 0.03);
      s.turned('brass', [[0, 0], [0.024, 0], [0.024, 0.008], [0.014, 0.012], [0, 0.012]], [0.128, 0.0, 0.262], [1, 0, 0]);
      for (const y of [-0.06, 0.06]) for (const z of [0.19, 0.28]) s.ball('brass', [0.129, y, z], 0.007);
      for (const y of [-1, 1]) can(s, [0, y * 0.165, M.shoulderUp - M.waist], 0.058, 0.055);
      s.turned('gun', [[0, 0], [0.04, 0], [0.036, 0.05], [0, 0.05]], [0, 0, 0.335]);
    });
    part('head', (s) => {
      s.block(colour, [0, 0, 0.02], [0.17, 0.165, 0.17], 0.055); s.block('#15181b', [0.070, 0, 0.03], [0.05, 0.135, 0.07], 0.022); for (const y of [-0.033, 0.033]) { s.turned('brass', [[0.012, 0], [0.024, 0], [0.024, 0.012], [0.017, 0.014]], [0.092, y, 0.03], [1, 0, 0]); s.ball('amber', [0.094, y, 0.03], 0.014); }
      can(s, [0, 0, 0.0], 0.035, 0.20); s.turned('gun', [[0, -0.05], [0.035, -0.05], [0.04, 0], [0, 0]], [0, 0, -0.08]); s.rod('dark', [-0.03, 0.05, 0.09], [-0.06, 0.06, 0.19], 0.004, 0.003); s.ball('red', [-0.061, 0.0605, 0.195], 0.010);
    });
    // a limb hangs down from its joint: long is how far the next one is
    const limb = (name, long, r, cover) => part(name, (s) => {
      can(s, [0, 0, 0], r * 1.28, r * 2.1); s.rod('brushed', [0, r * 0.5, -r], [0, r * 0.5, -long + r], r * 0.30); s.rod('brushed', [0, -r * 0.5, -r], [0, -r * 0.5, -long + r], r * 0.30);
      s.turned(cover, [[r * 0.72, -long * 0.78], [r * 0.92, -long * 0.72], [r * 1.12, -long * 0.36], [r * 1.02, -long * 0.22], [r * 0.8, -long * 0.20]], [0, 0, 0], [0, 0, 1]);
    });
    for (const n of ['L', 'R']) {
      limb(`upper${n}`, M.upper, 0.040, colour); limb(`thigh${n}`, M.thigh, 0.052, colour); limb(`shin${n}`, M.shin, 0.046, cream);
      part(`fore${n}`, (s) => {
        const long = M.fore, r = 0.036; can(s, [0, 0, 0], r * 1.25, r * 2.1); s.rod('brushed', [0, 0, -r], [0, 0, -long + 0.06], r * 0.45);
        s.turned(cream, [[r * 0.7, -0.225], [r * 1.05, -0.21], [r * 1.12, -0.10], [r * 0.9, -0.06], [r * 0.7, -0.055]], [0, 0, 0], [0, 0, 1]);
        s.block('rubber', [0, 0, -long - 0.012], [0.098, 0.092, 0.095], 0.030); s.block('red', [0, 0, -long + 0.040], [0.072, 0.072, 0.018], 0.006);
      });
      part(`foot${n}`, (s) => { s.block('dark', [0.030, 0, 0.022], [0.215, 0.092, 0.030], 0.012); s.block('rubber', [0.030, 0, 0.006], [0.225, 0.098, 0.012], 0.005); s.block('brushed', [0, 0, 0.055], [0.06, 0.05, 0.05], 0.01); can(s, [0, 0, M.ankle], 0.036, 0.075); s.block(colour, [0.085, 0, 0.044], [0.10, 0.084, 0.022], 0.01); });
    }
    this.update();
  }

  // hangs from `a` towards `b`, with its joint across `side`
  hang(name, a, b, front) {
    const g = this.parts[name], z = a.clone().sub(b).normalize(), y = z.clone().cross(front).normalize(), x = y.clone().cross(z);
    g.position.copy(a); g.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, z));
  }

  update() {
    const { p, missing, pieces } = this.doll, set = (n, at, q) => { this.parts[n].position.copy(at); this.parts[n].quaternion.copy(q); };
    set('pelvis', p.pelvis, p.pelvisQ); set('trunk', p.waist, p.trunkQ); set('head', p.head, p.headQ);
    const front = V(1, 0, 0).applyQuaternion(p.trunkQ), low = V(1, 0, 0).applyQuaternion(p.pelvisQ);
    for (const n of ['L', 'R']) {
      const bent = p[`hand${n}`].clone().sub(p[`shoulder${n}`]).normalize();
      this.hang(`upper${n}`, p[`shoulder${n}`], p[`elbow${n}`], bent.lengthSq() ? bent : front);
      const lost = pieces.find((o) => o.part === `hand${n}`);
      if (!missing[`hand${n}`]) this.hang(`fore${n}`, p[`elbow${n}`], p[`hand${n}`], V(0, 0, 1).addScaledVector(front, 0.3)); else if (lost) { const g = this.parts[`fore${n}`]; g.quaternion.copy(lost.q); g.position.copy(lost.p).addScaledVector(DOWN.clone().applyQuaternion(lost.q), -MAN.fore * this.doll.k * 0.5); }
      this.hang(`thigh${n}`, p[`hip${n}`], p[`knee${n}`], low); this.hang(`shin${n}`, p[`knee${n}`], p[`ankle${n}`], low); set(`foot${n}`, p[`foot${n}`], p[`foot${n}Q`]);
    }
  }
}
void _q;
