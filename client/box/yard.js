// The box in the yard, for machines of a tonne and more: concrete in slabs of 6 m, a kerb as high as a wheel, clear panes in steel posts, no roof,
// lamps on trusses that stand on masts, and round it the dark of the yard. The same face as the small box (room.js), so nobody has to ask which it is.
//
// The measures are those of the yard one walks through (client/yard/box.js), but it is made here, for the light of the fight. Machine A comes in through
// the gate, which is on its side: way(0, open) lifts it.
import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NAME } from '../../core/name.js';
import { painted, raw } from '../look/parts.js';
import { geometryOf, skinOf } from '../look/skin.js';
import { random, surfaceTextures } from '../look/textures.js';
import { RINGING } from '../fight/tremor.js';
import { crowd, dark, outside } from './hall.js';
import { WARM } from './rig.js';
import { HIDDEN, Room, WALL } from './room.js';
import { canvas, FACE } from './type.js';

const MM = 1000, KERB = 1.2, THICK = 0.55, STEP = 3, POST = 0.28, PANE = 7, LAMPS = 10.2, GATE = 6, LIFT = 3.62;
const START = 7.4, SQUARE = 5.2;                              // m: middle and side of a start square

export class Yard extends Room {
  get paving() { return CONCRETE; }
  get slabs() { return 4; }
  get kick() { return KERB; }
  drawing(pixels) { return yardPlan(this.size, this.words, pixels); }
  comesIn() { return []; }

  walls() {
    const { half: h, size } = this, steel = { ...painted('steel-ground', '#2a2d34'), bevel: false }, bare = { ...raw('steel-ground'), bevel: false }, bars = [], stones = [], panes = [], gate = [], glass = [];
    let turn = new Matrix4(); const bar = (list, w, d, t, x, y, z, opt = steel) => list.push(skinOf(new BoxGeometry(w * MM, d * MM, t * MM).translate(x * MM, y * MM, z * MM).applyMatrix4(turn), opt)), n = Math.round(size / STEP);
    this.frame = { posts: n, post: POST };
    // each side is made for x = +h and turned; A's side, x = -h, has the opening
    for (let k = 0; k < 4; k++) {
      const open = k === 2, here = { bars, stones: [], panes: [] }; turn = new Matrix4().makeRotationZ((k * Math.PI) / 2);
      for (let i = 0; i < n; i++) {
        const y = -h + (i + 0.5) * STEP; if (open && Math.abs(y) < GATE / 2) continue;
        here.stones.push(new BoxGeometry(THICK, STEP - 0.03, KERB).translate(h + THICK / 2, y, KERB / 2));
        here.panes.push(new PlaneGeometry(STEP - POST, PANE - KERB).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).translate(h + 0.10, y, (PANE + KERB) / 2));
        bar(here.bars, 0.08, STEP - POST, 0.10, h + 0.12, y, KERB + 0.05); bar(here.bars, 0.12, STEP - POST, 0.14, h + 0.12, y, 4.1);
      }
      for (let i = 0; i <= n; i++) { const y = -h + i * STEP; if ((open && Math.abs(y) < GATE / 2 - 0.1) || i === n) continue; bar(here.bars, POST, POST, PANE - KERB + 0.1, h + 0.24, y, (PANE + KERB) / 2); }
      bar(here.bars, 0.22, size + 0.9, 0.24, h + 0.24, 0, PANE + 0.12);
      if (open) for (const s of [-1, 1]) bar(here.bars, 0.36, 0.36, PANE + LIFT + 0.6, h + 0.28, s * (GATE / 2 + 0.05), (PANE + LIFT + 0.6) / 2);
      if (open) bar(here.bars, 0.4, GATE + 0.8, 0.4, h + 0.28, 0, PANE + LIFT + 0.8);
      stones.push(...here.stones.map((g) => g.applyMatrix4(turn))); panes.push(...here.panes.map((g) => g.applyMatrix4(turn)));
    }
    turn = new Matrix4();
    const frame = new Mesh(this.keep(geometryOf(bars)), this.steel); frame.receiveShadow = true; this.group.add(frame);
    const kerb = new Mesh(this.keep(mergeGeometries(stones)), this.stone()); kerb.receiveShadow = true; this.group.add(kerb);
    // nearly black: lamps as strong as these would light a white sheet up, however thin, and the night behind it would be grey
    const clear = this.keep(new MeshPhysicalMaterial({ color: '#0b0e12', transparent: true, opacity: 0.05, roughness: 0.08, metalness: 0, side: DoubleSide, depthWrite: false }));
    const sheets = new Mesh(this.keep(mergeGeometries(panes)), clear); sheets.renderOrder = 2; sheets.layers.set(HIDDEN); this.group.add(sheets);
    // the gate: two leaves of steel in one frame, hung between the tall posts
    const x = -h - 0.30; for (const s of [-1, 1]) { bar(gate, 0.30, GATE / 2 - 0.05, KERB, x, s * GATE / 4, KERB / 2); bar(gate, 0.02, GATE / 2 - 0.5, 0.34, x + 0.16, s * GATE / 4, 0.72, { ...painted('steel-ground', '#c79a14'), bevel: false }); }
    for (const z of [3.45, 5.2, PANE - 0.12]) bar(gate, 0.18, GATE - 0.08, 0.16, x, 0, z); for (const y of [-GATE / 2 + 0.12, 0, GATE / 2 - 0.12]) bar(gate, 0.18, 0.18, PANE - KERB, x, y, (PANE + KERB) / 2);
    for (const s of [-1, 1]) bar(gate, 0.05, 0.05, LIFT + 1.4, x, s * 1.9, PANE + (LIFT + 1.4) / 2, bare);
    glass.push(new PlaneGeometry(GATE - 0.2, PANE - KERB).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).translate(x, 0, (PANE + KERB) / 2));
    this.gate = new Group(); const leaf = new Mesh(this.keep(geometryOf(gate)), this.steel); leaf.receiveShadow = true; leaf.castShadow = true;
    this.gate.add(leaf, Object.assign(new Mesh(this.keep(mergeGeometries(glass)), clear), { renderOrder: 2 })); this.gate.children[1].layers.set(HIDDEN); this.group.add(this.gate);
  }

  // Kerbs of cast concrete with a yellow band, worn off where wheels have stood against it. They remember like the walls of the small box
  stone() {
    const t = surfaceTextures(), m = this.keep(new MeshPhysicalMaterial({ metalness: 0, roughness: 0.85 }));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tNoise: { value: t.noise }, tScratch: { value: t.scratch }, tScars: { value: this.scars.texture }, uWide: { value: this.size }, uKerb: { value: this.half }, ...this.blows });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace, vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz; vFace = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace, vFace; uniform sampler2D tNoise, tScratch; uniform float uKerb; vec2 kLean;' + WALL)
        .replace('#include <roughnessmap_fragment>', `
          bool kTop = vFace.z > 0.5; vec2 kAt = kTop ? vPlace.xy : vec2(abs(vPlace.x) > abs(vPlace.y) ? vPlace.y : vPlace.x, vPlace.z);
          vec4 kB = texture2D(tNoise, kAt * 0.21), kF = texture2D(tNoise, kAt * 1.7), kG = texture2D(tNoise, kAt * 8.0), kS = texture2D(tScratch, kAt * vec2(0.30, 0.9));
          vec3 tone = mix(vec3(0.155, 0.150, 0.142), vec3(0.255, 0.249, 0.235), kB.r * 0.6 + kF.g * 0.4) * (0.82 + 0.3 * kG.r);
          float kIn = step(max(abs(vPlace.x), abs(vPlace.y)), uKerb + 0.02), low = 1.0 - smoothstep(0.0, 0.55, vPlace.z);
          float band = smoothstep(0.80, 0.815, vPlace.z) * (1.0 - smoothstep(1.125, 1.14, vPlace.z)) * (1.0 - smoothstep(0.42, 0.66, kF.r * 0.45 + kS.g * 0.5 + kG.g * 0.22 - 0.05 + 0.25 * (1.0 - smoothstep(0.8, 0.95, vPlace.z)))) * (kTop ? 0.0 : 1.0);
          tone = mix(tone, vec3(0.52, 0.34, 0.035) * (0.75 + 0.4 * kF.g), band * 0.92);
          tone *= mix(1.0, 0.42 + 0.35 * kF.r, low * smoothstep(0.25, 0.7, kB.g + 0.25 * kS.g)); float sheen = band * 0.35;
          vec4 kNew = scarsAt(vPlace, kLean) * kIn; float kCut = smoothstep(0.10, 0.5, kNew.g * (0.6 + 0.8 * kG.g)), kOn = clamp(kNew.b * (0.4 + 0.9 * kF.r), 0.0, 0.9), kSoot = clamp(kNew.r * (0.6 + 0.7 * kF.g), 0.0, 0.92);
          tone = mix(mix(mix(tone, vec3(0.50, 0.485, 0.455), kCut), vec3(0.026), kOn), vec3(0.012), kSoot);
          diffuseColor.rgb = tone; float roughnessFactor = clamp(0.86 - 0.10 * kF.g - sheen, 0.2, 1.0);`)
        .replace('#include <normal_fragment_maps>', `vec3 kFx = normalize(dFdx(vPlace) + 1e-6); normal = normalize(normal + (viewMatrix * vec4((kF.r - 0.5) * 0.10 + (kG.r - 0.5) * 0.16, (kF.g - 0.5) * 0.10 + (kG.g - 0.5) * 0.16, (kG.b - 0.5) * 0.12, 0.0)).xyz * (1.0 - smoothstep(3.0, 16.0, length(vViewPosition))) + (viewMatrix * vec4(ringing(vPlace, 0.02), 0.0)).xyz);`);
    };
    m.customProgramCacheKey = () => 'yard-kerb';
    return m;
  }

  // Three groups of floodlights on two trusses across, and the truss stands on four masts outside
  lamps() {
    const { size } = this, high = this.high = LAMPS, cases = [], one = (w, d, t, x, y, z, turn = 0) => new BoxGeometry(w, d, t).rotateX(turn).translate(x, y, z);
    this.glows = [[-8.6, -6.4], [6.4, 8.6], [-3.0, -1.0, 1.0, 3.0]].map((xs) => {
      const glow = this.keep(new MeshBasicMaterial({ color: WARM })), faces = [];
      for (const x of xs) for (const y of [-6.5, 6.5]) for (const o of [-0.45, 0.45]) { const lean = Math.sign(y) * 0.35; faces.push(one(0.62, 0.42, 0.03, x + o * 1.6, y, high, -lean)); cases.push(skinOf(new BoxGeometry(700, 500, 200).rotateX(-lean).translate((x + o * 1.6) * MM, (y + Math.sin(lean) * 0.11) * MM, (high + 0.12) * MM), raw('steel-scale'))); }
      this.group.add(new Mesh(this.keep(mergeGeometries(faces)), glow)); return glow;
    });
    const tube = (a, b, r) => { const d = b.clone().sub(a), l = d.length(); return skinOf(new CylinderGeometry(r * MM, r * MM, l * MM, 8, 1, true).applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.normalize())).translate(((a.x + b.x) / 2) * MM, ((a.y + b.y) / 2) * MM, ((a.z + b.z) / 2) * MM), raw('aluminium')); };
    const L = size / 2 + 1.6, w = 0.32, z = high + 0.55, n = 16;
    for (const y of [-6.5, 6.5]) {
      const rails = [[-w, 0], [w, 0], [0, w * 1.7]];
      for (const [dy, dz] of rails) cases.push(tube(new Vector3(-L, y + dy, z + dz), new Vector3(L, y + dy, z + dz), 0.045));
      for (let k = 0; k < n; k++) { const x0 = -L + (k / n) * 2 * L, x1 = x0 + (2 * L) / n; for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const a = rails[k % 2 ? i : j], b = rails[k % 2 ? j : i]; cases.push(tube(new Vector3(x0, y + a[0], z + a[1]), new Vector3(x1, y + b[0], z + b[1]), 0.02)); } }
      for (const s of [-1, 1]) for (const [dx, dy] of [[-w, -w], [w, -w], [-w, w], [w, w]]) cases.push(tube(new Vector3(s * L + dx, y + dy, -0.3), new Vector3(s * L + dx, y + dy, z + 0.3), 0.06));
      for (const s of [-1, 1]) for (let k = 0; k < 14; k++) { const z0 = (k / 14) * z, z1 = ((k + 1) / 14) * z, f = k % 2 ? 1 : -1; for (const e of [-w, w]) { cases.push(tube(new Vector3(s * L - w * f, y + e, z0), new Vector3(s * L + w * f, y + e, z1), 0.03), tube(new Vector3(s * L + e, y - w * f, z0), new Vector3(s * L + e, y + w * f, z1), 0.03)); } }
    }
    this.group.add(new Mesh(this.keep(geometryOf(cases)), this.steel));
  }

  around() {
    const { size, half, group } = this, wide = half + 34; this.deck = -0.03;
    this.people = { uTime: { value: 0 }, uUp: { value: 0 }, uHalf: { value: half + THICK }, uDeck: { value: this.deck }, uLight: { value: 1 } };
    dark(this, wide, 30);
    crowd(this, { rows: 5, from: half + 3.4 });
    // containers behind the people, two and three high: what one sees of them is an edge
    const boxes = [], rand = random(5), edges = [];
    for (let side = 0; side < 4; side++) for (let k = -3; k <= 3; k++) { const a = (side * Math.PI) / 2, r = half + 14 + rand() * 5, u = k * 6.6 + rand() * 0.6, high = 1 + Math.floor(rand() * 3); if (rand() < 0.22) continue;
      for (let up = 0; up < high; up++) { const g = new BoxGeometry(2.44, 6.06, 2.55).translate(r + (rand() - 0.5) * 0.12, u + (rand() - 0.5) * 0.15, up * 2.59 + 1.27).rotateZ(a); boxes.push(g); edges.push(1); } }
    const paint = this.keep(outside(new MeshBasicMaterial({ color: '#0a0b10' }))); group.add(new Mesh(this.keep(mergeGeometries(boxes)), paint));
    // the name on a sheet of canvas along two sides
    const cloth = canvas(2048, 192), g = cloth.getContext('2d'); g.fillStyle = '#1c2168'; g.fillRect(0, 0, 2048, 192); g.fillStyle = '#e8ebee'; g.font = `800 104px ${FACE}`; g.textBaseline = 'middle'; g.fillText(NAME, 60, 100);
    const t = this.keep(new CanvasTexture(cloth)); t.anisotropy = 8; const print = this.keep(outside(new MeshBasicMaterial({ map: t, color: '#2c2c32', side: DoubleSide })));
    for (const s of [-1, 1]) { const m = new Mesh(this.keep(new PlaneGeometry(12, 1.12)), print); m.position.set(s * 2, s * (half + 2.6), 0.62); m.rotation.set(Math.PI / 2, s > 0 ? Math.PI : 0, 0, 'ZXY'); if (s > 0) m.rotation.set(Math.PI / 2, 0, Math.PI, 'ZXY'); m.visible = s > 0; group.add(m); }
  }

  way(side, k) { if (side === 0) { const x = Math.min(1, Math.max(0, k)); this.gate.position.z = LIFT * x * x * (3 - 2 * x); } }
  mark(side) { return [(side ? 1 : -1) * (this.half + THICK + 1.0), side ? 0 : -GATE / 2 - 1.4, this.deck]; }
}
const UP = new Vector3(0, 1, 0);

// Red: up to 0.55 what has run into it, above that petrol paint. Green: white line paint. Blue: worn off
export function yardPlan(size, words, pixels) {
  const c = canvas(pixels, pixels), g = c.getContext('2d'), k = pixels / size, rand = random(63), X = (x) => (x + size / 2) * k, Y = (y) => (size / 2 - y) * k;
  g.fillStyle = '#000'; g.fillRect(0, 0, pixels, pixels); g.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 150; n++) {                             // oil and rubber of other evenings, most of it in the middle
    const r = size * 0.47 * Math.sqrt(rand()), a = rand() * 7, w = (0.12 + rand() * rand() * 1.5) * k, v = Math.round(12 + rand() * 40), grad = g.createRadialGradient(0, 0, 0, 0, 0, w); grad.addColorStop(0, `rgb(${v},0,${v >> 1})`); grad.addColorStop(0.7, `rgb(${v >> 1},0,${v >> 2})`); grad.addColorStop(1, 'rgb(0,0,0)');
    g.save(); g.translate(X(Math.cos(a) * r), Y(Math.sin(a) * r)); g.rotate(rand() * 7); g.scale(1, 0.4 + rand() * 0.6); g.fillStyle = grad; g.fillRect(-w, -w, w * 2, w * 2); g.restore();
  }
  for (let n = 0; n < 70; n++) {                              // tracks and tyres that turned here, in pairs
    const x = (rand() - 0.5) * size * 0.8, y = (rand() - 0.5) * size * 0.8, r = 1.5 + rand() * 7, a = rand() * 7, sweep = 0.15 + rand() * 0.9, wide = 0.16 + rand() * 0.34, v = Math.round(16 + rand() * 34); g.strokeStyle = `rgb(${v},0,${v >> 1})`; g.lineWidth = wide * k; g.lineCap = 'butt';
    for (const gap of [0, 1.5 + rand() * 0.8]) { g.beginPath(); g.arc(X(x), Y(y), (r + gap) * k, a, a + sweep); g.stroke(); }
  }
  for (let n = 0; n < 200; n++) { const x = X((rand() - 0.5) * size * 0.9), y = Y((rand() - 0.5) * size * 0.9); g.strokeStyle = `rgb(0,0,${Math.round(60 + rand() * 150)})`; g.lineWidth = (0.01 + rand() * 0.04) * k; g.beginPath(); g.arc(x, y, (0.5 + rand() * 5) * k, rand() * 7, rand() * 7); g.stroke(); }
  g.globalCompositeOperation = 'source-over';
  for (const s of [-1, 1]) { g.fillStyle = 'rgb(214,0,40)'; g.fillRect(X(s * START - SQUARE / 2), Y(SQUARE / 2), SQUARE * k, SQUARE * k); }
  g.globalCompositeOperation = 'lighter'; const pen = (w) => { g.strokeStyle = '#0f0'; g.fillStyle = '#0f0'; g.lineWidth = w * k; };
  pen(0.10); g.strokeRect(X(-size / 2 + 0.9), Y(size / 2 - 0.9), (size - 1.8) * k, (size - 1.8) * k); g.beginPath(); g.arc(X(0), Y(0), 3.55 * k, 0, 7); g.stroke();
  pen(0.06); g.beginPath(); g.moveTo(X(-0.8), Y(0)); g.lineTo(X(0.8), Y(0)); g.moveTo(X(0), Y(-0.8)); g.lineTo(X(0), Y(0.8)); g.stroke();
  for (const s of [-1, 1]) { pen(0.08); g.strokeRect(X(s * START - SQUARE / 2), Y(SQUARE / 2), SQUARE * k, SQUARE * k); g.font = `800 ${0.95 * k}px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s < 0 ? 'A' : 'B', X(s * START), Y(SQUARE / 2 + 0.75)); }
  g.font = `800 ${0.62 * k}px ${FACE}`; g.textAlign = 'left'; g.fillText(NAME, X(-size / 2 + 1.3), Y(-size / 2 + 1.65)); g.textAlign = 'right'; g.font = `600 ${0.42 * k}px ${FACE}`; g.fillText(`${words.name}  ${words.mass} kg`, X(size / 2 - 1.3), Y(-size / 2 + 1.65));
  const t = new CanvasTexture(c); t.anisotropy = 16; t.minFilter = LinearMipmapLinearFilter; t.flipY = true;
  return t;
}

// Power-floated concrete that has been out in the rain for years: slabs of 6 m that are not quite the same grey, sawn joints, hair cracks, damp where it
// lies lowest. The damp is what the lamps stand in.
const CONCRETE = /* glsl */`
varying vec3 vFloor; varying vec4 vMirror;
uniform sampler2D tPlan, tMarks, tMirror, tNoise, tScratch, tSlope;
uniform vec4 uBox, uDye;
${RINGING}vec3 fAlbedo; float fRough, fMetal, fGap, fSoot; vec2 fSlope;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 turned(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
// The marks, evened out over a pixel of their sheet: up close a line drawn across the pixels would be a string of beads. The same four looks say which way it falls
vec4 marksAt(vec2 uv, out vec2 fall) {
  float px = 0.5 / float(textureSize(tMarks, 0).x); vec4 a = texture2D(tMarks, uv + vec2(-px, -px)), b = texture2D(tMarks, uv + vec2(px, -px)), c = texture2D(tMarks, uv + vec2(-px, px)), d = texture2D(tMarks, uv + vec2(px, px));
  fall = vec2(b.g + d.g - a.g - c.g, c.g + d.g - a.g - b.g) * 0.5; return (a + b + c + d) * 0.25;
}
void floorAt(vec2 p) {
  vec2 uv = p / uBox.x + 0.5; float mm = max(length(dFdx(p)), length(dFdy(p))) * 1000.0;
  vec2 cutIn; vec4 plan = texture2D(tPlan, uv), marks = marksAt(uv, cutIn);
  vec2 q = uv * uBox.y, cell = floor(q), f = (fract(q) - 0.5) * uBox.x / uBox.y; float own = hash21(cell + 5.0), wide = uBox.x / uBox.y * 0.5;
  vec4 wideN = texture2D(tNoise, p * 0.037 + 0.3), broad = texture2D(tNoise, p * 0.13 + own), fine = texture2D(tNoise, p * 0.9), grit = texture2D(tNoise, p * 6.1), sand = texture2D(tNoise, p * 27.0), sweep = texture2D(tScratch, turned(p, 1.5708 * floor(own * 2.0) + 0.02) * vec2(0.16, 0.55));
  float close = 1.0 - smoothstep(1.0, 7.0, mm); grit = mix(vec4(0.5), grit, 1.0 - 0.9 * smoothstep(0.8, 5.0, mm));      // one tile of the grit is 16 cm: from afar it would be a grid
  vec3 stone = mix(vec3(0.135, 0.131, 0.125), vec3(0.235, 0.229, 0.217), broad.r * 0.55 + fine.g * 0.30 + 0.15 * sweep.r) * (0.84 + 0.24 * own) * (1.0 + (grit.r - 0.5) * 0.34 + (sand.g - 0.5) * 0.40 * close);
  float oil = clamp(plan.r / 0.55, 0.0, 1.0) * step(plan.r, 0.62), petrol = smoothstep(0.64, 0.74, plan.r), worn = clamp(plan.b * 1.5 * (0.4 + fine.r) + smoothstep(0.52, 0.86, fine.g * 0.5 + grit.g * 0.35 + sweep.g * 0.35), 0.0, 1.0);
  stone *= 1.0 - 0.72 * oil * (0.6 + 0.6 * fine.r);
  stone = mix(stone, vec3(0.020, 0.085, 0.105) * (0.8 + 0.5 * fine.g), petrol * (1.0 - worn * 0.85));
  float paint = smoothstep(0.30, 0.60, plan.g) * (1.0 - worn * 0.72) * (0.86 + 0.2 * grit.g); stone = mix(stone, vec3(0.62, 0.61, 0.58), paint);
  // cracks run where the slab is weakest, and never far
  float vein = abs(texture2D(tNoise, p * 0.071 + own * 3.0).g - 0.5 + (fine.r - 0.5) * 0.05), some = smoothstep(0.55, 0.75, texture2D(tNoise, p * 0.05 + own).r), crack = (1.0 - smoothstep(0.0, 0.0016 + mm * 0.00022, vein)) * some * (1.0 - smoothstep(6.0, 30.0, mm) * 0.7);
  stone *= 1.0 - crack * 0.8;
  float low = smoothstep(0.50, 0.70, wideN.r * 0.62 + broad.g * 0.30 + fine.r * 0.12), wet = low * (0.55 + 0.45 * smoothstep(0.62, 0.80, wideN.r * 0.62 + broad.g * 0.30 + fine.r * 0.12));
  fAlbedo = stone * mix(1.0, 0.44, wet); fMetal = 0.0; fRough = mix(0.86 - 0.12 * fine.g - 0.15 * paint - 0.2 * petrol, 0.17 + 0.16 * grit.r, wet);
  vec4 bend = texture2D(tSlope, p * 1.7), bend2 = texture2D(tSlope, p * 9.0);
  fSlope = ((bend.rg - 0.5) * 0.10 + (bend2.rg - 0.5) * 0.22 * close + (grit.rg - 0.5) * 0.10 * close) * mix(1.0, 0.22, wet) + (wideN.rg - 0.5) * 0.02;
  float cut = marks.g, gouge = smoothstep(0.14, 0.5, cut * (0.55 + 0.9 * grit.g)); fAlbedo = mix(fAlbedo, vec3(0.50, 0.485, 0.455) * (0.8 + 0.4 * sand.r), gouge * 0.85); fRough = mix(fRough, 0.92, gouge);
  fSlope += cutIn * -0.8 * (1.0 - smoothstep(8.0, 30.0, mm)) + ringing(vec3(p, 0.0), 0.012).xy;
  float rubber = clamp(marks.b * (0.5 + 0.8 * grit.g), 0.0, 0.9); fAlbedo = mix(fAlbedo, vec3(0.020), rubber); fRough = mix(fRough, 0.70, rubber);
  fSoot = clamp(marks.r * (0.55 + 0.9 * fine.g), 0.0, 1.0); fAlbedo = mix(fAlbedo, vec3(0.012, 0.011, 0.010), fSoot * 0.95); fRough = mix(fRough, 0.92, fSoot);
  float dust = clamp(marks.a * (0.4 + 0.8 * grit.r), 0.0, 0.8); fAlbedo = mix(fAlbedo, vec3(0.46, 0.45, 0.43), dust * 0.6); fRough = mix(fRough, 0.95, dust);
  vec2 e = wide - abs(f); float seam = min(e.x, e.y), aa = max(mm * 0.001, 0.001), joint = 1.0 - smoothstep(0.006, 0.006 + aa, seam);
  fGap = joint * mix(1.0, 0.55, smoothstep(4.0, 30.0, mm)); fAlbedo *= (1.0 - fGap * 0.9) * (1.0 - 0.18 * (1.0 - smoothstep(0.0, 0.10, seam)) * fine.r); fRough = mix(fRough, 0.9, fGap);
}
`;
