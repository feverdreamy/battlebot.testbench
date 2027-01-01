// The hall: 67 x 92 m, 22 m to the roof, the little workshop's big brother: the same bottle green, warm plaster and grey floor.
// A nave between two rows of columns, an aisle on each side. The house stands in the front of it. Behind it the two bays, then the way to the
// big box. In the left aisle the store of the yard, in the right one the donors.
// What never moves is put together into as few meshes as there are kinds of surface.
import { CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { NAME } from '../../core/name.js';
import * as donors from './donors.js';
import { Shape, dress, many, painted } from './kit.js';
import { inHall, ROWS, rowAt } from './light.js';
import * as tools from './machines.js';
import { BAYS, BETWEEN, BOX, COLUMNS, DONORS, FLOOR, HALL, LANE, LID, roofAt, STORE } from './plan.js';

const { mid, west, east, south, north, top, nave, beam } = HALL, MID = (south + north) / 2, LONG = north - south, WIDE = east - west;
const CONTAINERS = ['#22586b', '#c8402a', '#2a5249', '#e2ddd0', '#dd9a26', '#79ad9d'];
// what is left of the paint of old vehicles
export const FADED = ['#8fb0a4', '#d8cbb0', '#7a9bb0', '#b5563f', '#d9b25a', '#a9b7a0', '#c98d72', '#6d8f92'];

export class Hall {
  constructor(parent) {
    this.group = new Group(); this.group.name = 'hall'; this.group.position.z = FLOOR; parent.add(this.group);
    this.still = new Shape();                                 // everything that never moves and has no surface of its own
    this.floor(); this.frame(); this.skin(); this.lamps(); this.lines(); this.store(); this.donors(); this.small(); this.signs();
    this.add(this.still.mesh());
    this.crane = new Crane(this.group);
    this.group.traverse((o) => { if (o.isMesh) { o.updateMatrix(); if (!this.crane.has(o)) o.matrixAutoUpdate = false; } });
  }

  add(...things) { this.group.add(...things); return things[0]; }

  // --- the building ------------------------------------------------------------------------------------------------

  // Ground concrete in fields of six metres, two greys as in the rooms, smooth enough to mirror the windows a little
  floor() {
    const m = dress(new MeshStandardMaterial({ vertexColors: true }), {
      head: 'float grain2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      colour: /* glsl */`
vec2 at = vPlace.xy + vec2(3.55, 0.5), field = floor(at / 6.0), f = fract(at / 6.0) * 6.0;
float px = max(length(dFdx(at)), length(dFdy(at))), own = grain2(field), odd = mod(field.x + field.y, 2.0);
float soft_ = cloud(vec3(at * 0.21, 1.0)) * 0.6 + cloud(vec3(at * 0.8, 4.0)) * 0.4, edge = min(min(f.x, 6.0 - f.x), min(f.y, 6.0 - f.y));
float joint = (1.0 - smoothstep(0.009, 0.009 + px * 1.5, edge)) * clamp(0.018 / px, 0.10, 1.0);
diffuseColor.rgb = mix(vec3(0.200, 0.262, 0.238), vec3(0.158, 0.205, 0.198), odd * 0.75) * (0.93 + 0.10 * own) * (0.88 + 0.22 * soft_);
diffuseColor.rgb *= 1.0 - joint * 0.7;`,
      rough: 'roughnessFactor = clamp(0.40 + 0.22 * soft_ + joint * 0.4, 0.2, 1.0);',
    });
    const s = new Shape(); s.block('concrete', [mid, MID, -0.1], [WIDE, LONG, 0.2], { bevel: 0.001 });
    this.add(s.mesh(m, { cast: false }));
  }

  frame() {
    const column = new Shape(), side = new Shape();
    const build = (s, high, w) => {                            // two legs with lacing between them, a foot, a head
      for (const q of [-1, 1]) {
        s.block('frame', [q * w / 2, 0, high / 2], [0.10, 0.42, high], { bevel: 0.01 });
        s.block('frame', [q * (w / 2 - 0.12), 0, high / 2], [0.20, 0.03, high], { bevel: 0.004 });
      }
      const n = Math.round(high / 1.1);
      for (let k = 0; k < n; k++) for (const y of [-0.17, 0.17]) {
        const q = k % 2 ? 1 : -1;
        s.rod('frame', [-q * w / 2, y, (k / n) * high], [q * w / 2, y, ((k + 1) / n) * high], 0.030, { seg: 5, bevel: 0 });
      }
      s.block('concrete', [0, 0, 0.30], [w + 0.9, 1.3, 0.60], { bevel: 0.05 });
      s.block('mill', [0, 0, 0.63], [w + 0.5, 0.8, 0.05], { bevel: 0.008 });
      s.block('yellow', [0, 0, 1.30], [w + 0.14, 0.46, 0.9], { bevel: 0.01 });
    };
    build(column, beam - 0.9, 0.9);
    column.block('frame', [0, 0, beam - 0.8], [1.5, 0.6, 0.30], { bevel: 0.02 });
    column.block('frame', [0, 0, (beam + top) / 2 - 0.6], [0.46, 0.42, top - beam], { bevel: 0.02 });
    build(side, top - 3.6, 0.6);
    this.add(
      many(column, COLUMNS.flatMap((y) => [-1, 1].map((q) => ({ at: [mid + q * nave, y, 0] })))),
      many(side, COLUMNS.flatMap((y) => [west + 0.5, east - 0.5].map((x) => ({ at: [x, y, 0] })))),
    );
    // crane rails on their girders
    const rail = new Shape();
    for (const [z, w, h] of [[-0.45, 0.10, 0.90], [-0.02, 0.50, 0.06], [-0.90, 0.42, 0.06]]) rail.block('frame', [0, 0, z], [w, LONG, h], { bevel: 0.01 });
    rail.block('steel', [0, 0, 0.06], [0.09, LONG, 0.12], { bevel: 0.01 });
    for (const q of [-1, 1]) this.still.place([mid + q * nave, MID, beam], null, (s) => s.add(rail));
    // roof trusses
    const truss = new Shape(), half = WIDE / 2, lean = (x) => top - 0.5 - Math.abs(x) * 0.035, low = (x) => top - 3.0 - Math.abs(x) * 0.004, n = 22;
    for (const q of [-1, 1]) {
      truss.rod('frame', [0, 0, lean(0)], [q * half, 0, lean(half)], 0.15, { seg: 6 });
      truss.rod('frame', [0, 0, low(0)], [q * half, 0, low(half)], 0.13, { seg: 6 });
    }
    for (let k = 0; k < n; k++) {
      const step = WIDE / n, a = -half + k * step, b = a + step / 2, c = a + step;
      truss.rod('frame', [a, 0, low(a)], [b, 0, lean(b)], 0.065, { seg: 5, bevel: 0 });
      truss.rod('frame', [b, 0, lean(b)], [c, 0, low(c)], 0.065, { seg: 5, bevel: 0 });
    }
    this.add(many(truss, COLUMNS.map((y) => ({ at: [mid, y, 0] }))));
  }

  // Roof, walls and glass. The openings in the roof let the sun in, in strips: that is what puts light and dark on the floor
  skin() {
    const lights = [16, 26, 36, 46, 56], half = 1.5, wide = 13, s = new Shape(), glass = new Shape();
    const roof = (a, b, x0 = west, x1 = east) => s.block('roof', [(x0 + x1) / 2, (a + b) / 2, top + 0.10], [x1 - x0, b - a, 0.20], { bevel: 0.001 });
    let from = south;
    for (const y of lights) {
      roof(from, y - half); roof(y - half, y + half, west, mid - wide); roof(y - half, y + half, mid + wide, east);
      from = y + half;
      for (let x = -wide; x <= wide; x += 2.6) this.still.block('frame', [mid + x, y, top], [0.10, 3, 0.26], { bevel: 0.01 });
      glass.block('white', [mid, y, top + 0.5], [2 * wide, 3, 0.02], { bevel: 0.001 });
    }
    roof(from, north);
    // warm plaster above, bottle green boards below with a rail between: the wall of the rooms, seven times as large
    const high = 3.0, wall = (at, size) => s.block('wall', at, size, { bevel: 0.001 }), boards = (at, size, along_) => {
      s.block('frame', [at[0], at[1], high / 2], [size[0], size[1], high], { bevel: 0.01 });
      s.block('maple', [at[0], at[1], high + 0.07], [size[0] + (along_ ? 0 : 0.12), size[1] + (along_ ? 0.12 : 0), 0.14], { bevel: 0.02 });
    };
    for (const x of [west - 0.1, east + 0.1]) {
      const q = Math.sign(x), z0 = 14.2, z1 = 18.0;
      boards([x, MID], [0.30, LONG], false);
      wall([x, MID, (high + z0) / 2], [0.2, LONG, z0 - high]); wall([x, MID, (z1 + top) / 2], [0.2, LONG, top - z1]);
      glass.block('white', [x + q * 0.3, MID, (z0 + z1) / 2], [0.02, LONG, z1 - z0], { bevel: 0.001 });
      for (let k = 0; k <= LONG / 2; k++) this.still.block('frame', [x, south + k * 2, (z0 + z1) / 2], [0.14, k % 5 ? 0.08 : 0.24, z1 - z0], { bevel: 0.01 });
      for (const z of [z0, (z0 + z1) / 2, z1]) this.still.block('frame', [x, MID, z], [0.24, LONG, 0.12], { bevel: 0.01 });
    }
    this.end(wall, boards, glass);
    this.add(s.mesh());
    this.sky = new MeshBasicMaterial({ color: '#000' });
    this.add(glass.mesh(this.sky, { cast: false, receive: false }));
  }

  // the far end: five tall windows. Behind the one who looks there is no wall: the camera may stand further back than the hall is long
  end(wall, boards, glass) {
    const y = north + 0.1, z0 = 4.4, z1 = 18, f = this.still; let x = west;
    boards([mid, y], [WIDE, 0.30], true);
    for (const c of [-24, -12, 0, 12, 24].map((q) => mid + q)) {
      wall([(x + c - 4) / 2, y, (3 + top) / 2], [c - 4 - x, 0.2, top - 3]); x = c + 4;
      wall([c, y, (3 + z0) / 2], [8, 0.2, z0 - 3]); wall([c, y, (z1 + top) / 2], [8, 0.2, top - z1]);
      for (const z of [z0 - 0.1, z1 + 0.1]) f.block('frame', [c, y - 0.12, z], [8.4, 0.3, 0.2]);
      for (let k = 0; k <= 6; k++) f.block('frame', [c - 4 + k * 1.333, y, (z0 + z1) / 2], [k % 6 ? 0.08 : 0.2, 0.18, z1 - z0], { bevel: 0.01 });
      for (let k = 1; k < 9; k++) f.block('frame', [c, y, z0 + k * 1.511], [8, 0.16, 0.08], { bevel: 0.01 });
      glass.block('white', [c, y + 0.5, (z0 + z1) / 2], [8.4, 0.02, z1 - z0], { bevel: 0.001 });
    }
    wall([(x + east) / 2, y, (3 + top) / 2], [east - x, 0.2, top - 3]);
  }

  lamps() {
    const s = new Shape(), glow = new Shape(), xs = [-26, -14, -8.4, -2.8, 2.8, 8.4, 14, 26].map((x) => mid + x), places = [];
    s.turn('frame', [[0, 0.55], [0.10, 0.55], [0.14, 0.30], [0.34, 0.06], [0.36, 0], [0.33, 0], [0.30, 0.05]], { seg: 18 });
    s.rod('dark', [0, 0, 0.5], [0, 0, 1.7], 0.012, { seg: 4, bevel: 0 });
    glow.turn('lamp', [[0, 0.02], [0.30, 0.02], [0.30, 0.04], [0, 0.04]], { seg: 18 });
    for (let k = 0; k < ROWS; k++) for (const x of xs) places.push({ at: [x, rowAt(k), 17.3], paint: '#000000' });
    this.add(many(s, places, { cast: false, receive: false }));
    this.bulbs = this.add(many(glow, places, { material: new BulbMaterial(), cast: false, receive: false }));
    this.perRow = xs.length;
  }

  // how bright each row of lamps is, and the windows
  light(rows, day) {
    const { paint } = this.bulbs.geometry.attributes, warm = [1, 0.88, 0.68];
    for (let k = 0; k < paint.count; k++) for (let c = 0; c < 3; c++) paint.array[k * 3 + c] = warm[c] * (rows[Math.floor(k / this.perRow)] * 22 + 0.01);
    paint.needsUpdate = true;
    this.sky.color.set('#e6eef8').multiplyScalar(4.2 * day);
  }

  // --- what is in it ------------------------------------------------------------------------------------------------

  // Painted on the floor: the edge of each bay, the lane, the way to the box
  lines() {
    const s = this.still, y0 = 0.004, strip = (x, y, w, d, c = 'white') => s.block(c, [x, y, y0], [w, d, 0.004], { bevel: 0.001 });
    for (const { x: [a, b], y: [c, d] } of BAYS) {
      for (const y of [c - 0.35, d + 0.35]) strip((a + b) / 2, y, b - a, 0.10, 'yellow');
      for (const x of [a - 0.12, b + 0.12]) strip(x, (c + d) / 2, 0.10, d - c + 0.8, 'yellow');
    }
    for (const y of [LANE - 1.5, LANE + 1.5]) strip(mid, y, 2 * nave - 1.4, 0.08);
    for (const q of [-1, 1]) strip(BOX.at[0] + q * 2.3, (LANE + 1.5 + BOX.at[1] - 12) / 2, 0.08, BOX.at[1] - 12 - LANE - 2.2);
  }

  // The store: open containers side by side with a shop in each, a second row on top. Between the bays a wall of them
  store() {
    const box = tools.container(false), open = tools.container(true), closed = [], opened = [];
    STORE.y.forEach((y, k) => {
      opened.push({ at: [STORE.x, y, 0], rot: [0, 0, 90], paint: CONTAINERS[k % 6] });
      closed.push({ at: [STORE.x, y, 2.6], rot: [0, 0, 90], paint: CONTAINERS[(k + 3) % 6] });
    });
    STORE.right.y.forEach((y, k) => {
      opened.push({ at: [STORE.right.x, y, 0], rot: [0, 0, -90], paint: CONTAINERS[(k + 1) % 6] });
      closed.push({ at: [STORE.right.x, y, 2.6], rot: [0, 0, -90], paint: CONTAINERS[(k + 4) % 6] });
    });
    for (const y of BETWEEN.y) for (let k = 0; k < BETWEEN.high; k++) closed.push({ at: [BETWEEN.x, y, k * 2.6], rot: [0, 0, y > 10 ? 90 : -90], paint: k ? '#8fb7a2' : '#22586b' });
    this.add(many(box, closed), many(open, opened), many(tools.barRack(), [-15, -4.5].map((y) => ({ at: [STORE.x, y, 0], rot: [0, 0, 90] }))));
  }

  // Donors: old machines, one beside the other, washed, waiting to be taken apart. How many stand there is how many can be had
  donors() {
    const row = ['car', 'tractor', 'van', 'car', 'open', 'tractor'].slice(0, DONORS.count), places = {};
    row.forEach((kind, k) => (places[kind] ??= []).push({ at: [DONORS.x, DONORS.y0 + k * DONORS.step, 0], rot: [0, 0, DONORS.turn], paint: FADED[(k * 3) % FADED.length] }));
    const make = { car: donors.car(), open: donors.car({ bonnet: false }), van: donors.van(), tractor: donors.tractor() };
    for (const [kind, list] of Object.entries(places)) this.add(many(make[kind], list));
    const digger = this.add(donors.excavator().mesh(painted('#dd9a26'))); digger.position.set(18.2, 27.4, 0); digger.rotation.z = 2.75;
  }

  // Things everybody knows the size of
  small() {
    const cones = [[-4.9, 23.4], [11.7, 23.4], [0.9, 30.6], [5.9, 30.6]];
    this.add(many(tools.cone(), cones.map(([x, y]) => ({ at: [x, y, 0] }))));
    this.add(many(tools.ladder(), COLUMNS.filter((_, k) => k % 3 === 1).flatMap((y) => [{ at: [mid + nave + 0.6, y, 0.6], rot: [0, 0, 90] }]), { cast: false }));
    const door = new Shape();
    door.block('maple', [0, 0, 1.08], [1.16, 0.12, 2.20], { bevel: 0.01 });
    door.block('red', [0, -0.05, 1.04], [0.94, 0.06, 2.05], { bevel: 0.01 });
    door.block('steel', [0.34, -0.10, 1.02], [0.12, 0.04, 0.03], { bevel: 0.008 });
    for (const x of [mid - 18, mid + 18]) this.still.place([x, north - 0.14, 0], null, (s) => s.add(door));
  }

  // The few words of the hall. Drawn once into one picture
  signs() {
    const c = document.createElement('canvas'), W = c.width = 2048, H = c.height = 1024, g = c.getContext('2d'), out = new Shape(), uvs = [];
    let row = 0, col = 0; g.textBaseline = 'middle'; g.textAlign = 'center';
    const word = (text, colour, wide = 512) => {
      if (col + wide > W) { col = 0; row += 1; }
      const x = col, y = row * 128; col += wide;
      g.fillStyle = colour; g.font = '800 104px "National Park", sans-serif'; g.fillText(text, x + wide / 2, y + 68, wide - 16);
      return [x / W, 1 - (y + 128) / H, wide / W, 128 / H];
    };
    const put = ([u, v, w, h], at, [wide, high], turn) => out.place(at, turn, (s) => {
      s.raw('white', [-wide / 2, 0, -high / 2, wide / 2, 0, -high / 2, wide / 2, 0, high / 2, -wide / 2, 0, high / 2], [0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0], [0, 1, 2, 0, 2, 3]);
      uvs.push(u, v, u + w, v, u + w, v + h, u, v + h);
    });
    ['WHEELS', 'ENGINES', 'HYDRAULICS', 'AXLES', 'STEEL'].forEach((text, k) => put(word(text, '#f4ecdc'), [STORE.x + 1.265, STORE.y[k], 3.9], [3.9, 0.98], [0, 0, 90]));
    ['STEEL', 'ENGINES', 'WHEELS'].forEach((text, k) => put(word(text, '#f4ecdc'), [STORE.right.x - 1.265, STORE.right.y[k], 3.9], [3.9, 0.98], [0, 0, -90]));
    COLUMNS.forEach((y, k) => {
      const uv = word(String(k + 1), '#1f2b2a', 128);
      for (const q of [-1, 1]) put(uv, [mid + q * nave, y - 0.24, 1.32], [0.72, 0.72], null);
    });
    // the name of the game, small, on the kerb of the box beside its gate
    put(word(NAME, '#f4ecdc', 1024), [BOX.at[0] - BOX.size / 4 - BOX.gate / 4, BOX.at[1] - BOX.size / 2 - 0.566, 0.60], [4.4, 0.55], null);
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const geometry = out.geometry(); geometry.setAttribute('uv', new PlaneGeometry(1, 1).attributes.uv.clone());
    geometry.setAttribute('uv', Object.assign(geometry.attributes.uv, { array: new Float32Array(uvs), count: uvs.length / 2 }));
    const words = new Mesh(geometry, inHall(new MeshStandardMaterial({ map, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
    words.receiveShadow = true;
    this.words = this.add(words);
  }
}

// Glowing glass whose brightness is the paint of each lamp
class BulbMaterial extends MeshBasicMaterial {
  constructor() {
    super({ color: '#ffffff' });
    this.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 paint; varying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = paint;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow;').replace('#include <color_fragment>', 'diffuseColor.rgb = vGlow;');
    };
  }
}

// A bridge over the whole nave. It has one great moment: it lifts the store off the house
export class Crane {
  constructor(parent) {
    const s = new Shape(), wide = nave * 2, group = this.bridge = new Group(); parent.add(group);
    for (const q of [-1, 1]) {
      s.block('yellow', [0, q * 1.1, 0.55], [wide - 0.6, 0.55, 1.35], { bevel: 0.04 });
      s.block('steel', [0, q * 1.1, 1.26], [wide - 1, 0.08, 0.06], { bevel: 0.01 });
      s.block('yellow', [q * nave, 0, 0.42], [0.6, 4.4, 0.55], { bevel: 0.05 });
      for (const y of [-1.8, 1.8]) s.rod('steel', [q * nave - 0.12, y, 0.35], [q * nave + 0.12, y, 0.35], 0.30, { seg: 20 });
    }
    const trolley = new Shape(), ropes = new Shape();
    trolley.block('red', [0, 0, 1.60], [2.6, 2.7, 0.50], { bevel: 0.05 });
    trolley.rod('dark', [-0.9, 0, 2.05], [0.9, 0, 2.05], 0.38, { seg: 22 });
    trolley.block('dark', [1.0, 0.8, 2.05], [0.8, 0.6, 0.6], { bevel: 0.06 });
    for (const x of [-0.5, 0.5]) for (const y of [-0.24, 0.24]) ropes.rod('dark', [x, y, -1], [x, y, 0], 0.018, { seg: 5, bevel: 0 });
    this.trolley = new Group(); this.hook = new Group(); this.ropes = ropes.mesh(); this.ropes.position.z = 1.4;
    this.hook.add(this.beam().mesh()); this.trolley.add(trolley.mesh(), this.ropes); group.add(s.mesh(), this.trolley, this.hook);
    group.position.set(mid, LID.middle[1], beam);
    this.meshes = new Set(); group.traverse((o) => this.meshes.add(o));
    this.set(0, 0);
  }

  // The beam that spreads the pull over both roofs. Its zero is the middle of the lid, in the metres of the house. Eight rods go down to
  // plates that are bolted through the roof
  beam() {
    const s = new Shape(), xs = [-1.3, 1.9, 4.1, 7.3], high = roofAt(xs[3]) + 1.15, [x0] = LID.middle;
    s.block('yellow', [0, 0, high], [9.6, 0.30, 0.42], { bevel: 0.03 });
    s.block('yellow', [0, 0, high + 0.42], [1.5, 0.5, 0.5], { bevel: 0.06 });
    s.rod('steel', [0, -0.4, high + 0.6], [0, 0.4, high + 0.6], 0.14, { seg: 16 });
    for (const x of xs) {
      s.block('yellow', [x - x0, 0, high - 0.05], [0.24, 4.2, 0.30], { bevel: 0.03 });
      for (const y of [-1.0, 1.95]) {
        const z = roofAt(x);
        s.rod('steel', [x - x0, y, high - 0.2], [x - x0, y, z + 0.05], 0.022, { seg: 6, bevel: 0 });
        s.block('dark', [x - x0, y, z + 0.04], [0.36, 0.36, 0.08], { bevel: 0.02 });
      }
    }
    this.top = high + 0.7;
    return s;
  }

  has(o) { return this.meshes.has(o); }

  // side, up: how far the lid has come. lead: how far the trolley is ahead of it; a load on ropes always comes a little later
  set(side, up, lead = 0) {
    const x = LID.middle[0] - mid + side, top = this.top + up - beam - FLOOR, far = 1.4 - top;
    this.hook.position.set(x, 0, up - beam - FLOOR);
    this.trolley.position.x = x + lead;
    this.ropes.scale.z = Math.hypot(far, lead); this.ropes.rotation.y = Math.atan2(lead, far);
  }
}
