// The big box, 24 x 24 m inside, where the large machines meet. The arena of the shop, a size larger: the same square, circle and start squares
// on its floor. From the ground up: a concrete slab in fields of 6 m, a kerb of steel blocks filled with concrete 1.2 m high, posts every 3 m,
// clear panes 36 mm thick between them up to 7 m, open above. Lamps and cameras hang on a frame at 10 m, out of reach of anything that flies.
// Its gate looks at the house; before it lies the weighbridge.
import { CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { Shape, dress, smooth } from './kit.js';
import { inHall } from './light.js';
import { BOX, FLOOR, SCALES } from './plan.js';
import { Route } from './route.js';

const { size, at, wall, gate } = BOX, H = size / 2, KERB = 1.2, THICK = 0.55, STEP = 3;
const SCALE_HIGH = 0.06, SETTLE = 1.1;                        // seconds the needle takes to stand still
const BEFORE = 2.6, FAST = 4;                                 // m: how far before the gate they wait. m/s: more would throw them out of the bends
const SQUARE = 2.6, apart = { value: 7.4 };                   // half a start square (as in client/box/yard.js), and how far its middle is from that of the box

// The drawing is paint on concrete: petrol for the squares, bone for the lines
const DRAWING = /* glsl */`
uniform float uApart;
float box_(vec2 p, vec2 h) { vec2 d = abs(p) - h; return abs(length(max(d, 0.0)) + min(max(d.x, d.y), 0.0)); }`;
const FLOOR_COLOUR = /* glsl */`
vec2 p = vOwn.xy; float px = max(length(dFdx(p)), length(dFdy(p)));
float line = min(box_(p, vec2(11.2)), min(abs(length(p) - 3.55), abs(p.y) + 9.0 * step(11.2, abs(p.x)) + 9.0 * step(abs(p.x), 3.55)));
line = min(line, min(box_(p + vec2(uApart, 0.0), vec2(${SQUARE})), box_(p - vec2(uApart, 0.0), vec2(${SQUARE}))));
vec2 cell = floor(p / 6.0), f = abs(fract(p / 6.0) - 0.5) * 6.0; float seam = 3.0 - max(f.x, f.y), own = hash31(vec3(cell, 3.0));
float soft_ = cloud(vec3(p * 0.35, 1.0)) * 0.6 + cloud(vec3(p * 1.4, 5.0)) * 0.4;
vec3 stone = vec3(0.36, 0.35, 0.32) * (0.90 + 0.12 * own) * (0.90 + 0.20 * soft_);
float square_ = step(max(abs(abs(p.x) - uApart), abs(p.y)), ${SQUARE.toFixed(1)}), line_ = 1.0 - smoothstep(0.06, 0.06 + px, line);
diffuseColor.rgb = mix(stone, vec3(0.022, 0.105, 0.150), square_ * 0.92);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.70, 0.62), line_ * 0.92);
diffuseColor.rgb *= 1.0 - 0.75 * (1.0 - smoothstep(0.009, 0.009 + px, seam)) * clamp(0.018 / px, 0.1, 1.0);`;

export class Box {
  constructor(scene) {
    const group = this.group = new Group(), s = new Shape(), glass = new Shape(), lamps = [0, 1, 2].map(() => new Shape()), gates = new Shape(), gateGlass = new Shape();
    group.position.set(...at, FLOOR); group.name = 'box'; scene.add(group);
    this.floor = new Shape().block('concrete', [0, 0, 0.01], [size, size, 0.04], { bevel: 0.001 })
      .mesh(dress(new MeshStandardMaterial({ vertexColors: true }), { head: DRAWING, uniforms: { uApart: apart }, colour: FLOOR_COLOUR, rough: 'roughnessFactor = mix(0.62, 0.40, clamp(square_ + line_, 0.0, 1.0));' }), { cast: false });
    this.walls_(s, glass); this.rig(s, lamps);
    this.gateOf(gates, gateGlass);
    const clear = inHall(new MeshStandardMaterial({ color: '#cfe0e6', transparent: true, opacity: 0.09, roughness: 0.06, depthWrite: false, side: DoubleSide }));
    this.panes = new Mesh(glass.geometry(), clear); this.panes.renderOrder = 5;
    this.lamps = lamps.map(() => new MeshBasicMaterial({ color: '#000' }));
    this.gate = new Group(); this.gate.name = 'gate'; this.gate.add(gates.mesh(), Object.assign(new Mesh(gateGlass.geometry(), clear), { renderOrder: 5 }));
    this.walls = s.mesh();
    group.add(this.floor, this.walls, this.panes, ...lamps.map((shape, k) => shape.mesh(this.lamps[k], { cast: false, receive: false })), this.gate);
    this.scales(scene);
    this.gateAt = 0; this.gateTo = 0; this.byHand = null; this.setGate(0); this.paint = [null, null];
    this.arena = {
      group, floor: this.floor, walls: this.walls, gate: this.gate, at: [at[0], at[1], FLOOR + 0.03], size,
      squares: (metres) => this.squares(metres), scribe: (canvas, side) => this.scribe(canvas, side),
    };
    this.entry = null;
  }

  // One side is made once and turned four times; the front one has the opening of the gate
  walls_(s, glass) {
    for (const turn of [0, 90, 180, 270]) s.place([0, 0, 0], [0, 0, turn], () => glass.place([0, 0, 0], [0, 0, turn], () => {
      const y = -H - THICK / 2, n = size / STEP;
      for (let k = 0; k < n; k++) {
        const x = -H + (k + 0.5) * STEP;
        if (!turn && Math.abs(x) < gate / 2) continue;
        s.block('mill', [x, y, KERB / 2], [STEP - 0.02, THICK, KERB], { bevel: 0.04 });
        s.block('yellow', [x, y + THICK / 2 + 0.006, KERB - 0.13], [STEP - 0.02, 0.012, 0.16], { bevel: 0.002 });
        glass.block('white', [x, y, (KERB + wall) / 2], [STEP - 0.22, 0.036, wall - KERB], { bevel: 0.002 });
        for (const z of [3.1, 5.05]) s.block('frame', [x, y - 0.10, z], [STEP, 0.07, 0.08], { bevel: 0.008 });
      }
      for (let k = 0; k <= n; k++) {
        const x = -H + k * STEP;
        if (!turn && Math.abs(x) < gate / 2 - 0.1) continue;
        s.block('frame', [x, y - 0.08, wall / 2 + 0.1], [0.28, 0.28, wall + 0.2], { bevel: 0.015 });
        s.block('mill', [x, y - 0.20, 0.03], [0.62, 0.62, 0.06], { bevel: 0.01 });
      }
      s.block('frame', [0, y - 0.08, wall + 0.14], [size + THICK * 2, 0.34, 0.28], { bevel: 0.02 });
    }));
    for (const p of [-1, 1]) for (const q of [-1, 1]) s.block('frame', [p * (H + THICK / 2), q * (H + THICK / 2), wall / 2], [THICK, THICK, wall], { bevel: 0.03 });
  }

  // the frame above: four trusses, 24 lamps, a camera at each corner. lamps: those over the left square, over the right one, and between them
  rig(s, lamps) {
    const z = 10.2, d = H * 0.62;
    for (const q of [-1, 1]) for (const turn of [0, 90]) s.place([0, 0, 0], [0, 0, turn], () => {
      const n = 18;
      for (const [y, u] of [[-0.3, 0], [0.3, 0], [0, 0.52]]) s.rod('frame', [-H - 1, q * d + y, z + u], [H + 1, q * d + y, z + u], 0.05, { seg: 6 });
      for (let k = 0; k < n; k++) {
        const a = -H - 1 + (k / n) * (2 * H + 2), b = a + (H + 1) / n;
        s.rod('frame', [a, q * d - 0.3, z], [b, q * d, z + 0.52], 0.024, { seg: 4, bevel: 0 });
        s.rod('frame', [b, q * d, z + 0.52], [a + (2 * H + 2) / n, q * d + 0.3, z], 0.024, { seg: 4, bevel: 0 });
      }
      for (let k = 0; k < 6; k++) {
        const x = -H + 2 + k * (2 * H - 4) / 5;
        s.block('dark', [x, q * d, z - 0.30], [1.1, 0.5, 0.34], { bevel: 0.05 });
        const over = turn ? -q * d : x, lamp = lamps[Math.abs(over) < 4 ? 2 : over < 0 ? 0 : 1];
        lamp.place([0, 0, 0], [0, 0, turn], () => lamp.block('lamp', [x, q * d, z - 0.475], [0.96, 0.38, 0.01], { bevel: 0.002 }));
      }
    });
    for (const p of [-1, 1]) for (const q of [-1, 1]) {
      s.rod('steel', [p * d, q * d, z + 0.5], [p * d, q * d, 19.4], 0.02, { seg: 5, bevel: 0 });
      s.block('duck', [p * (H - 0.6), q * (H - 0.6), 7.6], [0.34, 0.34, 0.26], { bevel: 0.05 });
      s.rod('dark', [p * (H - 0.72), q * (H - 0.72), 7.5], [p * (H - 0.95), q * (H - 0.95), 7.36], 0.09, { seg: 16 });
      s.rod('mill', [p * (H - 0.6), q * (H - 0.6), 7.7], [p * (H + 0.2), q * (H + 0.2), 7.35], 0.05, { seg: 8 });
    }
  }

  // The gate hangs above its opening and comes down between two posts
  gateOf(s, glass) {
    const y = -H - THICK / 2, n = 2, long = gate / n;
    s.block('mill', [0, y, KERB / 2], [gate - 0.04, 0.34, KERB], { bevel: 0.04 });
    s.block('yellow', [0, y - 0.18, KERB / 2], [gate - 0.5, 0.02, 0.5], { bevel: 0.004 });
    s.block('red', [0, y, 0.08], [gate - 0.02, 0.40, 0.18], { bevel: 0.02 });
    for (let k = 0; k < n; k++) glass.block('white', [(k - 0.5) * long, y, (KERB + 3.4) / 2], [long - 0.14, 0.036, 3.4 - KERB], { bevel: 0.002 });
    for (let k = 0; k <= n; k++) s.block('frame', [(k - n / 2) * (long - 0.05), y, 1.75], [0.12, 0.16, 3.4], { bevel: 0.015 });
    s.block('frame', [0, y, 3.45], [gate - 0.04, 0.2, 0.16], { bevel: 0.02 });
  }

  setGate(k) { this.gateAt = k; this.gate.position.z = 3.62 * smooth(0, 1, k); }

  // The weighbridge: a steel plate in the floor, a mast with a display
  scales(scene) {
    const s = new Shape(), [x, y] = SCALES.at, [w, d] = SCALES.size, group = new Group(); group.position.z = FLOOR; scene.add(group);
    s.block('mill', [x, y, SCALE_HIGH / 2 - 0.02], [w, d, SCALE_HIGH], { bevel: 0.012 });
    for (const q of [-1, 1]) {
      s.block('yellow', [x, y + q * (d / 2 + 0.14), 0.006], [w + 0.4, 0.14, 0.006], { bevel: 0.001 });
      s.block('steel', [x + q * 0.8, y, SCALE_HIGH - 0.018], [0.55, d - 0.3, 0.004], { bevel: 0.001 });
    }
    s.block('frame', [x + 3.0, y + 1.6, 1.35], [0.14, 0.14, 2.7], { bevel: 0.015 });
    s.block('duck', [x + 3.0, y + 1.55, 3.05], [2.3, 0.22, 0.82], { bevel: 0.05 });
    group.add(s.mesh());
    const c = document.createElement('canvas'); c.width = 768; c.height = 240;
    this.paper = c.getContext('2d'); this.map = new CanvasTexture(c); this.map.colorSpace = SRGBColorSpace;
    this.display = new Mesh(new PlaneGeometry(2.05, 0.64).rotateX(Math.PI / 2), new MeshBasicMaterial({ map: this.map }));
    this.display.position.set(x + 3.0, y + 1.43, 3.05); group.add(this.display);
    this.weigh(0);
  }

  weigh(kg) {
    const text = `${String(Math.round(kg)).replace(/\B(?=(\d{3})+$)/, ' ')} kg`, g = this.paper;
    if (text === this.said) return;
    this.said = text;
    g.fillStyle = '#10201f'; g.fillRect(0, 0, 768, 240); g.fillStyle = '#ffc56b'; g.font = '700 176px "National Park", sans-serif';
    g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(text, 728, 130);
    this.map.needsUpdate = true;
  }

  // k: how bright, 0 to 1. each: the same for the lamps over the left square, over the right one, and between them
  lit(k, each = [k, k, k]) {
    this.lamps.forEach((m, i) => m.color.set('#fdf3e2').multiplyScalar(0.02 + 26 * each[i]));
    this.display.material.color.setScalar(0.05 + 1.5 * k);
  }

  // ---- the floor. How far the middle of a start square is from the middle of the box
  squares(metres = 7.4) { apart.value = metres; this.paint.forEach((sheet, k) => sheet?.position.setX((k ? 1 : -1) * metres)); }

  // A drawing in white paint on a start square, as large as the square. canvas: what is opaque in it is painted; null: none
  scribe(canvas, side) {
    const old = this.paint[side];
    if (old) { old.removeFromParent(); old.geometry.dispose(); old.material.map.dispose(); old.material.dispose(); this.paint[side] = null; }
    if (!canvas) return;
    const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const paint = inHall(new MeshStandardMaterial({ map, transparent: true, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const sheet = this.paint[side] = new Mesh(new PlaneGeometry(2 * SQUARE, 2 * SQUARE), paint);
    sheet.position.set((side ? 1 : -1) * apart.value, 0, 0.032); sheet.rotation.z = side ? Math.PI / 2 : -Math.PI / 2; sheet.receiveShadow = true;
    this.group.add(sheet);
  }


  // ---- the way in

  get moves() { return Boolean(this.entry) || this.gateAt !== this.gateTo; }

  // machines: [{ group, mass, roll(metres) }], as bay.robot gives them. One after the other: out of the bay, along the lane, over the scales,
  // through the gate, to their square. seconds: how long all of it may take. from 'gate': they stand in the lane before it already, one behind
  // the other
  enter(machines, seconds = 34, { from = 'bay' } = {}) {
    this.entry?.done();
    const routes = machines.map((m, k) => new Route(m.k ?? k)), near = from === 'gate', gap = near ? 6 : 9;       // metres between one and the next
    const starts = routes.map((r, k) => (near ? r.upTo(at[1] - H - BEFORE - k * gap) : 0)), waits = routes.map((r, k) => (near ? 0 : k * gap));
    const way = Math.max(...routes.map((r, k) => r.long - starts[k] + waits[k])), speed = Math.min(FAST, way / Math.max(1, seconds - (near ? 1 : 3)));
    return new Promise((done) => { this.entry = { machines, routes, starts, waits, speed, t: 0, kg: 0, done: () => { this.entry = null; done(); } }; });
  }

  // open: 0 shut, 1 up, null: it opens again by itself for whatever drives up to it
  hold(open) { this.byHand = open; if (open !== null) this.gateTo = open; else if (!this.entry) this.gateTo = 0; }

  update(dt) {
    const { entry } = this;
    if (entry) this.roll(entry, dt);
    if (this.gateAt !== this.gateTo) this.setGate(Math.max(0, Math.min(1, this.gateAt + Math.sign(this.gateTo - this.gateAt) * dt / 2.6)));
    if (Math.abs(this.gateAt - this.gateTo) < 0.01) this.setGate(this.gateTo);
  }

  roll(entry, dt) {
    entry.t += dt;
    let kg = 0, over = true, near = false;
    entry.machines.forEach((m, k) => {
      const route = entry.routes[k], from = entry.starts[k], s = from + route.eased(entry.t * entry.speed - entry.waits[k], route.long - from), { x, y, turn, back } = route.at(s);
      m.group.position.set(x, y, this.heightAt(y)); m.group.rotation.z = turn;
      m.roll?.((s - (m.was ?? s)) * (back ? -1 : 1)); m.was = s;
      if (Math.abs(y - SCALES.at[1]) < SCALES.size[1] / 2 && Math.abs(x - SCALES.at[0]) < 1) kg = m.mass;
      if (y > SCALES.at[1] + 1 && y < at[1] - H + 3) near = true;
      if (s < route.long - 0.01) over = false;
    });
    entry.kg += (kg - entry.kg) * (1 - Math.exp((-dt * 4) / SETTLE)); this.weigh(Math.abs(kg - entry.kg) < 2 ? kg : entry.kg);
    this.gateTo = this.byHand ?? (near ? 1 : 0);
    if (over && !near) entry.done();
  }

  heightAt(y) { return FLOOR + (y > at[1] - H - 0.5 ? 0.03 : Math.abs(y - SCALES.at[1]) < SCALES.size[1] / 2 ? SCALE_HIGH - 0.02 : 0); }
}
