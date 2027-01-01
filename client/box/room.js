// The box and the hall round it: a steel floor painted with layout blue and scribed, polycarbonate walls in a steel frame, lamps, and people in the dark.
// Metres, Z up, the middle of the floor at the origin. Everything is made for a box of `size` metres with a lid at `lid`.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NoBlending, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Quaternion, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NAME } from '../../core/name.js';
import { geometryOf, skinOf } from '../look/skin.js';
import { painted, raw, screwHead } from '../look/parts.js';
import { solidMaterial } from '../look/surface.js';
import { random, surfaceTextures } from '../look/textures.js';
import { Edge } from './edge.js';
import { hall } from './hall.js';
import { Lift } from './lifts.js';
import { WARM } from './rig.js';
import { canvas, FACE } from './type.js';
import { blowUniforms, RINGING } from '../fight/tremor.js';

export const KICK = 0.3;                                    // height of the steel along the foot of the walls
export const HIDDEN = 1;                                    // layer of things that the floor does not mirror: itself, clear walls, the people. Drawn twice they cost a third of a picture, and nobody sees them in brushed steel

// ---------------------------------------------------------------------------------------------------------------
// The drawing on the floor. Red: how much dye. Green: lines scribed through it. Blue: worn away by earlier fights.

function floorPlan(size, words, pixels) {
  const c = canvas(pixels, pixels), g = c.getContext('2d', { willReadFrequently: false }), k = pixels / size, rand = random(41), X = (x) => (x + size / 2) * k, Y = (y) => (size / 2 - y) * k, h = size / 2;
  g.fillStyle = '#000'; g.fillRect(0, 0, pixels, pixels);
  g.globalCompositeOperation = 'lighter';
  // every plate was dyed by itself with a wide brush: two coats the same way, the next plate the other way. The rim stays bare
  const edge = size * 0.018, plates = 6, plate = size / plates, stroke = plate * 0.115;
  for (let px = 0; px < plates; px++) for (let py = 0; py < plates; py++) {
    const x0 = px * plate, y0 = py * plate, flip = (px * 7 + py * 3) % 2 === 1, load = 142 + rand() * 40;
    g.save(); g.beginPath(); g.rect(Math.max(edge * (0.7 + rand() * 0.5), x0) * k, Math.max(edge * (0.7 + rand() * 0.5), y0) * k, 0, 0);
    const cx0 = Math.max(edge, x0), cy0 = Math.max(edge, y0), cx1 = Math.min(size - edge, x0 + plate), cy1 = Math.min(size - edge, y0 + plate); g.beginPath(); g.rect(cx0 * k, cy0 * k, (cx1 - cx0) * k, (cy1 - cy0) * k); g.clip();
    g.fillStyle = `rgb(${Math.round(load * 0.45)},0,0)`; g.fillRect(x0 * k, y0 * k, plate * k + 1, plate * k + 1);
    for (const coat of [0.36, 0.26]) for (let at = -stroke * rand(); at < plate; at += stroke * (0.9 + rand() * 0.16)) {
      const lines = 34, wet = load * coat * (0.82 + rand() * 0.36), lean = (rand() - 0.5) * 0.03 * plate;
      for (let n = -2; n < lines; n++) {                      // the stroke itself, the ridge along each side of it, then the bristles, no two alike
        const body = n === -2, ridge = n === -1 || n === 0, across = body ? at + stroke / 2 : ridge ? at + (n + 1) * stroke : at + rand() * stroke, thin = rand() ** 2, v = Math.round(wet * (body ? 0.72 : ridge ? 0.25 : 0.05 + 0.30 * rand() * (1 - thin * 0.6))), a = rand() * plate * 0.015, w = (body ? stroke : ridge ? stroke * 0.03 : stroke * (0.012 + 0.16 * thin)) * k; g.strokeStyle = `rgb(${v},0,0)`; g.lineWidth = w; g.beginPath();
        if (flip) { g.moveTo((x0 + across) * k, (y0 + a) * k); g.lineTo((x0 + across + lean) * k, (y0 + plate) * k); } else { g.moveTo((x0 + a) * k, (y0 + across) * k); g.lineTo((x0 + plate) * k, (y0 + across + lean) * k); } g.stroke();
      }
    }
    g.restore();
  }
  // years of wheels and weapons: patches worn bright, mostly in the middle and in front of the start squares
  for (let n = 0; n < 230; n++) {
    const r = h * 0.86 * Math.sqrt(rand()), a = rand() * 7, x = X(Math.cos(a) * r), y = Y(Math.sin(a) * r), w = size * (0.015 + rand() * 0.085) * k, grad = g.createRadialGradient(0, 0, 0, 0, 0, w), v = Math.round(10 + rand() * 26);
    grad.addColorStop(0, `rgb(0,0,${v})`); grad.addColorStop(1, 'rgb(0,0,0)');
    g.save(); g.translate(x, y); g.rotate(rand() * 7); g.scale(1, 0.25 + rand() * 0.5); g.fillStyle = grad; g.fillRect(-w, -w, w * 2, w * 2); g.restore();
  }
  for (let n = 0; n < 420; n++) {                             // old gouges, arcs from spinners
    const x = X((rand() - 0.5) * size * 0.92), y = Y((rand() - 0.5) * size * 0.92), r = size * (0.02 + rand() * 0.14) * k, a = rand() * 7, sweep = 0.1 + rand() * rand() * 1.4;
    g.strokeStyle = `rgb(0,${Math.round(30 + rand() * 90)},${Math.round(40 + rand() * 120)})`; g.lineWidth = Math.max(1, (0.0008 + rand() * 0.0022) * k); g.beginPath(); g.arc(x, y, r, a, a + sweep); g.stroke();
  }
  // the scribed drawing
  const line = Math.max(1.4, 0.0032 * k), pen = (w = 1) => { g.strokeStyle = '#0f0'; g.fillStyle = '#0f0'; g.lineWidth = line * w; g.lineCap = 'butt'; g.setLineDash([]); };
  const path = (pts, close) => { g.beginPath(); pts.forEach(([x, y], n) => (n ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); if (close) g.closePath(); g.stroke(); };
  const rect = (x, y, w, d) => path([[x - w / 2, y - d / 2], [x + w / 2, y - d / 2], [x + w / 2, y + d / 2], [x - w / 2, y + d / 2]], true);
  pen(1.5); rect(0, 0, size * 0.93, size * 0.93); pen(0.8); rect(0, 0, size * 0.916, size * 0.916);
  const m = size * 0.458;
  pen(0.8); g.setLineDash([0.16 * k * size / 7, 0.025 * k * size / 7, 0.03 * k * size / 7, 0.025 * k * size / 7]); path([[-m, 0], [m, 0]]); path([[0, -m], [0, m]]);
  pen(1.2); g.beginPath(); g.arc(X(0), Y(0), size * 0.15 * k, 0, 7); g.stroke(); pen(0.8); g.beginPath(); g.arc(X(0), Y(0), size * 0.143 * k, 0, 7); g.stroke();
  for (let n = 0; n < 72; n++) { const a = (n * Math.PI) / 36, r0 = size * 0.15, r1 = size * (n % 6 ? 0.155 : 0.163); path([[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]]); }
  const text = (words, x, y, high, { turn = 0, align = 'center', weight = 600, spread = 0, most = 0 } = {}) => { g.save(); g.translate(X(x), Y(y)); g.rotate(-turn); g.font = `${weight} ${high * k}px ${FACE}`; g.textAlign = align; g.textBaseline = 'middle'; g.letterSpacing = `${spread * k}px`; g.fillStyle = '#0f0'; const over = most ? g.measureText(words).width / (most * k) : 0; if (over > 1) g.font = `${weight} ${high * k / over}px ${FACE}`; g.fillText(words, 0, 0); g.restore(); };
  const start = size * 0.31, side = size * 0.155;
  for (const s of [-1, 1]) {                                 // start squares with their corners marked twice, as on a drawing
    pen(1.5); rect(s * start, 0, side, side);
    pen(0.8); for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = s * start + (i * side) / 2, y = (j * side) / 2, l = size * 0.012, o = size * 0.006; path([[x + i * o, y], [x + i * (o + l), y]]); path([[x, y + j * o], [x, y + j * (o + l)]]); }
    text(s < 0 ? 'A' : 'B', s * start, side * 0.5 + size * 0.024, size * 0.026, { turn: 0 });
    const y = -side * 0.5 - size * 0.018; path([[s * start - side / 2, y], [s * start + side / 2, y]]); arrow(s * start - side / 2, y, -1, 0); arrow(s * start + side / 2, y, 1, 0); text(String(Math.round(side * 1000)), s * start, y - size * 0.0125, size * 0.0135);
  }
  function arrow(x, y, dx, dy) { const l = size * 0.010, w = l * 0.28; g.beginPath(); g.moveTo(X(x), Y(y)); g.lineTo(X(x - dx * l - dy * w), Y(y - dy * l + dx * w)); g.lineTo(X(x - dx * l + dy * w), Y(y - dy * l - dx * w)); g.closePath(); g.fillStyle = '#0f0'; g.fill(); }
  const low = -size * 0.425; pen(0.8);
  path([[-m, low], [-size * 0.055, low]]); path([[size * 0.055, low], [m, low]]); arrow(-m, low, -1, 0); arrow(m, low, 1, 0); text(`${Math.round(size * 1000)}`, 0, low, size * 0.02);
  // title block
  const bw = size * 0.235, bh = size * 0.075, bx = m - bw / 2, by = -m + bh / 2 + size * 0.05; rect(bx, by, bw, bh); path([[bx - bw / 2, by], [bx + bw / 2, by]]); path([[bx, by], [bx, by - bh / 2]]);
  text(NAME, bx - bw / 2 + size * 0.008, by + bh * 0.25, size * 0.0165, { align: 'left', weight: 800, most: bw * 0.58 }); text(words.name, bx + bw / 2 - size * 0.008, by + bh * 0.25, size * 0.0105, { align: 'right', most: bw * 0.32 });
  text('floor  10 mm mild steel', bx - bw / 2 + size * 0.008, by - bh * 0.25, size * 0.0095, { align: 'left', weight: 500 }); text(`${words.mass} kg and under`, bx + size * 0.008, by - bh * 0.25, size * 0.0095, { align: 'left', weight: 500 });
  const t = new CanvasTexture(c); t.anisotropy = 16; t.minFilter = LinearMipmapLinearFilter; t.flipY = true;
  return t;
}

const FLOOR_HEAD = /* glsl */`
varying vec3 vFloor; varying vec4 vMirror;
uniform sampler2D tPlan, tMarks, tMirror, tNoise, tScratch, tSlope;
uniform vec4 uBox;                                          // size, plates per side, mirror on, 0
uniform vec4 uDye;                                          // how much one sees of the brush, how thick it is, how much of it is worn off, how smooth it dries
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
  vec2 q = uv * uBox.y, cell = floor(q), f = (fract(q) - 0.5) * uBox.x / uBox.y; float own = hash21(cell + 3.0), wide = uBox.x / uBox.y * 0.5;
  vec2 lay = turned(p, own > 0.5 ? 1.5708 : 0.0) + own * 7.0;
  vec4 broad = texture2D(tNoise, p * 0.55 + own), fine = texture2D(tNoise, p * 3.7), grit = texture2D(tNoise, p * 21.0), roll = texture2D(tScratch, lay * vec2(0.9, 1.0) * 1.3);
  vec4 s1 = texture2D(tScratch, turned(p, 0.6) * 1.9), s2 = texture2D(tScratch, turned(p, 2.1) * 4.7 + 0.3);
  // steel: rolled, ground by hand, a bit stained
  vec3 steel = vec3(0.62, 0.615, 0.60) * (0.80 + 0.22 * own * broad.r + 0.22 * roll.r) * mix(1.0, 0.82, smoothstep(0.35, 0.8, broad.g));
  float rust = smoothstep(0.62, 0.9, broad.r * 0.6 + fine.g * 0.45) * (1.0 - plan.r) * 0.55;
  steel = mix(steel, vec3(0.20, 0.10, 0.055), rust);
  float scrape = smoothstep(0.35, 0.9, s1.g) * 0.55 + smoothstep(0.4, 0.95, s2.g) * 0.28 + smoothstep(0.3, 0.9, s1.b) * 0.5;
  // dye: thin where the brush ran dry, gone where it has been scraped or driven over
  float coat = smoothstep(0.02, 0.30, plan.r) * mix(0.62, plan.r, uDye.x), dye = coat * (0.86 + 0.28 * fine.r) * uDye.y;
  float rubbed = (plan.b * 2.1 * (0.35 + 1.1 * grit.g * fine.r + 0.5 * roll.r) + scrape * 0.75) * uDye.z;
  dye *= 1.0 - clamp(rubbed, 0.0, 0.94);
  float line = smoothstep(0.24, 0.55, plan.g) * (0.72 + 0.28 * fine.g), fresh = marks.g;
  float gouge = smoothstep(0.16, 0.55, fresh * (0.55 + 0.9 * grit.g + 0.5 * roll.r));
  dye *= (1.0 - line) * (1.0 - gouge);
  vec3 ink = exp(-dye * vec3(2.90, 1.78, 0.74));
  fAlbedo = mix(steel, steel * 0.3 + 0.62, max(line * 0.95, gouge * 0.85)) * ink; 
  fMetal = mix(0.86 - 0.42 * clamp(dye, 0.0, 1.0) - rust * 0.4, 0.3, line);
  fRough = uDye.w + 0.10 * fine.g + 0.06 * roll.r + 0.07 * dye - 0.05 * scrape + rust * 0.3;
  fRough = mix(fRough, 0.34, max(line, gouge) * 0.8);
  vec4 bend = texture2D(tSlope, turned(p, 0.6) * 1.9), bend2 = texture2D(tSlope, p * 5.3); float near = 1.0 - smoothstep(0.6, 5.0, mm);
  fSlope = ((bend.ba - 0.5) * 0.34 + (bend2.rg - 0.5) * 0.10 + (bend2.ba - 0.5) * 0.12) * near;
  fSlope += (texture2D(tNoise, p * 0.31).rg - 0.5) * 0.022;                                  // plates are never flat
  // what has been cut into it in this fight has two sides that catch the light, and a blow makes the plates ring
  fSlope += cutIn * -0.62 * (1.0 - smoothstep(2.0, 9.0, mm)) + ringing(vec3(p, 0.0), 0.032).xy;
  // tyre rubber, dust, scorching
  float rubber = marks.b * (0.35 + 0.8 * grit.g); fAlbedo = mix(fAlbedo, vec3(0.022), clamp(rubber, 0.0, 0.86)); fMetal *= 1.0 - clamp(rubber, 0.0, 0.9); fRough = mix(fRough, 0.72, clamp(rubber, 0.0, 1.0));
  fSoot = clamp(marks.r * (0.55 + 0.9 * fine.g), 0.0, 1.0); fAlbedo = mix(fAlbedo, vec3(0.012, 0.011, 0.010), fSoot * 0.95); fMetal *= 1.0 - fSoot; fRough = mix(fRough, 0.9, fSoot);
  float dust = marks.a * (0.4 + 0.8 * grit.r); fAlbedo = mix(fAlbedo, vec3(0.42, 0.42, 0.41), clamp(dust, 0.0, 0.7) * 0.5); fMetal *= 1.0 - clamp(dust, 0.0, 0.7); fRough = mix(fRough, 0.9, clamp(dust, 0.0, 0.8));
  // joints between the plates: a ground weld with a dark line down each side, and a countersunk screw in each corner
  vec2 e = wide - abs(f); float seam = min(e.x, e.y), along = e.x < e.y ? p.y : p.x, aa = max(mm * 0.001, 0.0006);
  float bead = 1.0 - smoothstep(0.0036, 0.0036 + aa, seam), ripple = sin(along * 1100.0 + sin(along * 90.0)) * (1.0 - smoothstep(0.5, 2.0, mm));
  fAlbedo = mix(fAlbedo, vec3(0.40, 0.385, 0.36) * (0.85 + 0.12 * ripple), bead * 0.9); fMetal = mix(fMetal, 1.0, bead); fRough = mix(fRough, 0.34, bead); 
  fSlope += (e.x < e.y ? vec2(sign(f.x), 0.0) : vec2(0.0, sign(f.y))) * bead * (seam / 0.0036 - 0.4) * -0.35;
  float under = (1.0 - smoothstep(0.0, 0.0016 + aa, abs(seam - 0.0046))) * mix(0.75, 0.30, smoothstep(1.0, 5.0, mm));
  vec2 b = abs(f) - (wide - 0.055); float r = length(b); float head = 1.0 - smoothstep(0.0115, 0.0115 + aa, r), rim = (1.0 - smoothstep(0.0, 0.0012 + aa, abs(r - 0.0122)));
  vec2 hx = abs(turned(b, own * 6.0)); float hex = 1.0 - smoothstep(0.0044, 0.0044 + aa, max(hx.x * 0.866 + hx.y * 0.5, hx.y));
  fAlbedo = mix(fAlbedo, vec3(0.30), head * 0.8); fRough = mix(fRough, 0.36, head); fSlope += head * (1.0 - hex) * b * 6.0;
  fGap = clamp(max(under, max(rim * 0.8, hex * 0.92)), 0.0, 1.0);
  fAlbedo *= 1.0 - fGap * 0.93; fRough = mix(fRough, 0.8, fGap);
}
`;

export class Room {
  constructor(renderer, { size = 7, lid = 3, name = 'Featherweight', mass = 13.6, quality = 'high' } = {}) {
    Object.assign(this, { renderer, size, lid, half: size / 2, quality });
    this.group = new Group(); this.time = 0; this.clock = { value: 0 }; this.shine = { value: [new Color(0, 0, 0), new Color(0, 0, 0)] }; this.lifts = []; this.edge = null; this.excited = 0; this.trash = [];
    this.words = { name, mass };
    this.steel = this.keep(solidMaterial(null, { quality: 'low' })); this.blows = blowUniforms();
    this.scars = this.keep(new Marks(renderer, size, quality === 'low' ? 1024 : 4096, 0.5));       // what the walls remember: four strips, one above the other (onWall)
    this.floor(); this.walls(); this.lamps(); this.around();
  }

  // What the box in the yard has instead (yard.js)
  get paving() { return FLOOR_HEAD; }
  get slabs() { return 6; }
  get kick() { return KICK; }
  drawing(pixels) { return floorPlan(this.size, this.words, pixels); }
  around() { hall(this); }
  comesIn(colours) { return colours.map((c, side) => new Lift(this, side, c)); }

  // What belongs to these two: how each comes in, and the line of light in their colours
  colours(list) { this.lifts = this.comesIn(list); this.edge = new Edge(this, [list[0], list[1] ?? '#e8ebee']); this.shine.value = this.edge.shine; }

  keep(x) { this.trash.push(x); return x; }

  floor() {
    const { size } = this, t = surfaceTextures(), low = this.quality === 'low';
    this.plan = this.keep(this.drawing(low ? 2048 : 4096));
    this.marks = new Marks(this.renderer, size, low ? 1024 : 4096); this.keep(this.marks);
    this.mirror = this.keep(new WebGLRenderTarget(16, 16, { type: HalfFloatType, format: RGBAFormat, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }));
    const u = this.floorUniforms = { tPlan: { value: this.plan }, tMarks: { value: this.marks.texture }, tMirror: { value: this.mirror.texture }, uMirror: { value: new Matrix4() }, tNoise: { value: t.noise }, tScratch: { value: t.scratch }, tSlope: { value: t.slope }, uBox: { value: new Vector4(size, this.slabs, low ? 0 : 1, 0) }, uDye: { value: new Vector4(0.14, 2.55, 0.50, 0.19) }, ...this.blows };
    const m = this.keep(new MeshPhysicalMaterial({ color: '#ffffff' }));
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFloor; varying vec4 vMirror; uniform mat4 uMirror;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.0)).xyz; vMirror = uMirror * vec4(vFloor, 1.0);');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + this.paving)
        .replace('#include <normal_fragment_begin>', 'floorAt(vFloor.xy);\nvec3 normal = normalize((viewMatrix * vec4(-fSlope, 1.0, 0.0)).xyz); vec3 nonPerturbedNormal = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);')
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <lights_physical_fragment>', 'diffuseColor.rgb = fAlbedo; metalnessFactor = fMetal; roughnessFactor = fRough;\n#include <lights_physical_fragment>')
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          if (uBox.z > 0.5) {
            vec2 at = vMirror.xy / vMirror.w; vec3 sum = vec3(0.0); float level = clamp(fRough * 7.0 - 0.4, 0.0, 5.0), turn = hash21(gl_FragCoord.xy) * 6.2832, reach = 0.0016 * exp2(level * 0.75);
            vec2 bent = at + (viewMatrix * vec4(fSlope, 0.0, 0.0)).xy * vec2(0.10, 0.22);
            for (int k = 0; k < 6; k++) { float a = turn + float(k) * 2.39996, r = sqrt((float(k) + 0.5) / 6.0) * reach; sum += min(textureLod(tMirror, bent + vec2(cos(a), sin(a) * 2.6) * r, level).rgb, vec3(14.0)); }
            radiance = mix(radiance * 0.35, sum / 6.0, 0.9);
          }
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            float fShade = receiveShadow ? getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
            radiance *= mix(0.45, 1.0, fShade); irradiance *= mix(0.62, 1.0, fShade);
          #endif`)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular /= 1.0 + reflectedLight.directSpecular / 1.1;      // a lamp mirrored in it is bright, never a hole in the picture');
    };
    const mesh = this.ground = new Mesh(new PlaneGeometry(size + 0.02, size + 0.02), m); mesh.receiveShadow = true; mesh.layers.set(HIDDEN); this.keep(mesh.geometry);
    this.group.add(mesh);
    this.eye = new PerspectiveCamera();
  }

  // The world seen from under the floor, for its reflections.
  reflect(scene, camera, w, h) {
    if (this.quality === 'low') return;
    const k = 0.42, W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    if (this.mirror.width !== W || this.mirror.height !== H) this.mirror.setSize(W, H);
    const eye = this.eye; camera.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    // a mirrored world with an unmirrored camera would turn every triangle inside out, so the camera is turned over instead and the picture flipped back in the lookup
    const p = _a.setFromMatrixPosition(camera.matrixWorld), z = _b.setFromMatrixColumn(camera.matrixWorld, 2), y = _c.setFromMatrixColumn(camera.matrixWorld, 1);
    eye.position.set(p.x, p.y, -p.z); eye.up.set(y.x, y.y, -y.z);
    eye.lookAt(p.x - z.x, p.y - z.y, -p.z + z.z);
    eye.near = camera.near; eye.far = camera.far; eye.updateMatrixWorld(); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
    this.floorUniforms.uMirror.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    // clip away what is below the floor by leaning the near plane onto it
    const plane = _p.set(0, 0, 1, 0.002).applyMatrix4(_m.copy(eye.matrixWorld).transpose()), pm = eye.projectionMatrix, e = pm.elements;
    _q.set((Math.sign(plane.x) + e[8]) / e[0], (Math.sign(plane.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    plane.multiplyScalar(2 / plane.dot(_q)); e[2] = plane.x; e[6] = plane.y; e[10] = plane.z + 1; e[14] = plane.w;
    eye.projectionMatrixInverse.copy(pm).invert(); eye.layers.set(0);
    const { renderer } = this, shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.mirror); renderer.clear(); renderer.render(scene, eye);
    renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = shadows;
  }

  // --- walls ---------------------------------------------------------------------------------------------------

  walls() {
    const { half: h, lid, size } = this, bars = [], mm = 1000, posts = size > 10 ? 6 : size > 5 ? 4 : 3, post = Math.max(0.045, size * 0.0085), steel = { ...painted('steel-ground', '#23262e'), bevel: false }, dark = { ...raw('steel-ground'), bevel: false };
    const bar = (w, d, t, x, y, z, opt = steel) => bars.push(skinOf(new BoxGeometry(w * mm, d * mm, t * mm).translate(x * mm, y * mm, z * mm), opt));
    const out = h + post / 2 + 0.012; this.frame = { posts, post };      // the frame stands outside the sheets
    for (const s of [-1, 1]) {
      for (let k = 0; k <= posts; k++) { const at = -h + (k / posts) * size; bar(post, post, lid + 0.5, at, s * out, lid / 2 - 0.2); if (k > 0 && k < posts) bar(post, post, lid + 0.5, s * out, at, lid / 2 - 0.2); }
      bar(size + post * 3, post, post, 0, s * out, lid + post / 2); bar(post, size + post * 3, post, s * out, 0, lid + post / 2);
      bar(size, 0.03, 0.03, 0, s * (h + 0.016), KICK + 0.012, dark); bar(0.03, size, 0.03, s * (h + 0.016), 0, KICK + 0.012, dark);
    }
    for (let k = 1; k < posts; k++) bar(post * 0.8, size, post, -h + (k / posts) * size, 0, lid + post / 2);       // the roof is held by beams one way only
    const frame = new Mesh(this.keep(geometryOf(bars)), this.steel); frame.receiveShadow = true; this.group.add(frame);
    // the kick plates: 6 mm steel that has been hit, scraped and driven into for years
    const t0 = surfaceTextures(), plate = this.keep(new MeshPhysicalMaterial({ metalness: 1, roughness: 0.4 }));
    plate.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tNoise: { value: t0.noise }, tScratch: { value: t0.scratch }, tSlope: { value: t0.slope }, uJoint: { value: size / Math.max(2, Math.round(size / 1.75)) }, tScars: { value: this.scars.texture }, uWide: { value: size }, uShine: this.shine, ...this.blows });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vK; varying vec3 vAlong, vPlace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz; vK = vec2(position.x, position.y); vAlong = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vK; varying vec3 vAlong, vPlace; uniform sampler2D tNoise, tScratch, tSlope; uniform float uJoint; uniform vec3 uShine[2]; vec4 kSlope, kSlope2; float kDent; vec2 kLean;' + WALL)
        .replace('#include <roughnessmap_fragment>', `
          vec4 kB = texture2D(tNoise, vK * vec2(0.42, 0.9) + 0.2), kF = texture2D(tNoise, vK * 4.1), kS = texture2D(tScratch, vK * vec2(0.75, 2.2)), kS2 = texture2D(tScratch, vK.yx * vec2(3.0, 2.3) + 0.4); kSlope = texture2D(tSlope, vK * vec2(0.75, 2.2)); kSlope2 = texture2D(tSlope, vK * 0.9);
          float kBand = exp(-pow((vK.y + 0.075) * 13.0, 2.0)), kRub = smoothstep(0.42, 0.85, kS.g) * 0.8 + smoothstep(0.4, 0.8, kS.b) + smoothstep(0.5, 0.95, kS2.g) * 0.5, kBare = clamp(kRub * (0.10 + 0.95 * kBand) + smoothstep(0.66, 0.86, kB.r * 0.55 + kF.g * 0.45) * kBand * 0.75 + smoothstep(0.137, 0.146, vK.y + (kF.r - 0.5) * 0.006), 0.0, 1.0);
          float kScale = 1.0 - kBare, kRust = smoothstep(0.62, 0.85, kB.g * 0.6 + kF.r * 0.45) * 0.35 * kBare, kTyre = smoothstep(0.55, 0.85, texture2D(tNoise, vK * vec2(1.3, 0.25)).g) * (1.0 - smoothstep(-0.15, 0.0, vK.y)) * 0.5;
          diffuseColor.rgb = mix(mix(mix(vec3(0.56, 0.555, 0.545) * (0.8 + 0.25 * kS.r), vec3(0.016, 0.018, 0.026) * (0.8 + 0.4 * kB.g), kScale), vec3(0.20, 0.10, 0.055), kRust), vec3(0.02), kTyre);
          float kEdge = min(abs(fract(vK.x / uJoint + 0.5) - 0.5) * uJoint, 0.15 - abs(vK.y)), kLine = 1.0 - smoothstep(0.0012, 0.0035, kEdge); diffuseColor.rgb *= 1.0 - kLine * 0.9;
          float roughnessFactor = clamp(mix(0.27 + kF.g * 0.12, 0.36 + 0.12 * kB.g, kScale) + kRust * 0.3 + kTyre * 0.3, 0.1, 1.0); kDent = kRub;
          // what this fight has done to it: ground bright, rubbed black, scorched
          vec4 kNew = scarsAt(vPlace, kLean); float kCut = smoothstep(0.10, 0.55, kNew.g * (0.6 + 0.8 * kF.g)), kOn = clamp(kNew.b * (0.4 + 0.9 * kF.r), 0.0, 0.9), kSoot = clamp(kNew.r * (0.6 + 0.7 * kF.g), 0.0, 0.92);
          diffuseColor.rgb = mix(mix(mix(diffuseColor.rgb, vec3(0.74, 0.735, 0.72), kCut), vec3(0.024), kOn), vec3(0.012), kSoot); roughnessFactor = mix(mix(roughnessFactor, 0.24, kCut), 0.75, max(kOn, kSoot)); kScale *= 1.0 - kCut; float kDull = max(kOn, kSoot);`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += mix(uShine[0], uShine[1], step(0.0, vPlace.x)) * (0.05 + 0.5 * diffuseColor.rgb) * 0.55 * exp((vK.y - 0.15) * 14.0);      // the line of light over them')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(1.0 - kScale - (kRust + kTyre) * (1.0 - kCut) - kDull, 0.0, 1.0);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + vAlong * ((kSlope.b - 0.5) * 0.30 + (kSlope2.r - 0.5) * 0.10) + cross(normal, vAlong) * ((kSlope.a - 0.5) * 0.30 + (kSlope2.g - 0.5) * 0.10) + vAlong * kLean.x + cross(normal, vAlong) * kLean.y + (viewMatrix * vec4(ringing(vPlace, 0.05), 0.0)).xyz);');
    };
    plate.customProgramCacheKey = () => 'kick'; const strip = this.keep(new PlaneGeometry(size, KICK));
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2, m = new Mesh(strip, plate); m.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(_a.set(Math.sin(a), -Math.cos(a), 0), _b.set(0, 0, 1), _c.set(-Math.cos(a), -Math.sin(a), 0))); m.position.set(Math.cos(a) * h, Math.sin(a) * h, KICK / 2); m.receiveShadow = true; this.group.add(m); }
    // screws along the kick plates
    const heads = this.keep(geometryOf(screwHead('M10'))), spots = [], n = Math.round(size / 0.4);
    for (let k = 0; k < n; k++) for (const z of [0.045, KICK - 0.045]) { const at = -h + ((k + 0.5) / n) * size; spots.push([at, h, z, 0, -1], [at, -h, z, 0, 1], [h, at, z, -1, 0], [-h, at, z, 1, 0]); }
    const screws = new InstancedMesh(heads, this.steel, spots.length), q = new Quaternion(), up = new Vector3(0, 0, 1);
    spots.forEach(([x, y, z, dx, dy], k) => screws.setMatrixAt(k, new Matrix4().compose(new Vector3(x, y, z), q.setFromUnitVectors(up, _a.set(dx, dy, 0)), _b.set(1, 1, 1))));
    screws.frustumCulled = false; this.group.add(screws); this.keep(screws);
    // the clear sheets, one mesh per side so that they sort behind each other
    const t = surfaceTextures(), sheet = this.sheet = this.keep(new MeshPhysicalMaterial({ transparent: true, depthWrite: false, side: DoubleSide, color: '#ffffff', roughness: 0.08 }));
    sheet.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tNoise: { value: t.noise }, tScratch: { value: t.scratch }, uSheet: { value: size / posts }, tScars: { value: this.scars.texture }, uWide: { value: size }, ...this.blows });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSheet; varying vec3 vPlace; attribute vec2 aSheet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSheet = aSheet; vPlace = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vSheet; varying vec3 vPlace; uniform sampler2D tNoise, tScratch; uniform float uSheet; float seen, rough; vec3 onSheet; vec2 sLean; ${WALL}`)
        .replace('#include <roughnessmap_fragment>', `
          vec4 marks = texture2D(tScratch, vSheet * vec2(0.55, 0.8)), smear = texture2D(tNoise, vSheet * 0.21 + 0.4), film = texture2D(tNoise, vSheet * 1.3);
          float low = 1.0 - smoothstep(0.0, 1.5, vSheet.y), scuff = smoothstep(0.35, 0.95, marks.g) * (0.25 + low) + smoothstep(0.35, 0.8, marks.b) * low, grime = smoothstep(0.45, 0.95, smear.r * 0.7 + film.g * 0.4) * 0.5 + low * 0.25 * film.r;
          float joint = abs(fract(vSheet.x / uSheet + 0.5) - 0.5) * uSheet; float edge = 1.0 - smoothstep(0.002, 0.006, joint);
          float facing = abs(dot(normalize(vNormal), normalize(vViewPosition))); float rim = pow(1.0 - facing, 5.0);
          seen = clamp(0.020 + 0.62 * rim + 0.10 * scuff + 0.030 * grime + 0.30 * edge, 0.0, 0.92); float roughnessFactor = mix(0.05, 0.4, clamp(scuff * 0.7 + grime * 0.3, 0.0, 1.0));
          // clear plastic goes white where something has scraped it, and keeps the rubber and the soot
          vec4 sNew = scarsAt(vPlace, sLean); float sCut = smoothstep(0.06, 0.6, sNew.g * (0.55 + 0.8 * film.g)), sOn = clamp((sNew.b + sNew.r) * (0.35 + 0.9 * film.r), 0.0, 0.85), sNear = smoothstep(0.25, 1.1, length(vViewPosition));
          seen = clamp(seen * mix(0.35, 1.0, sNear) + (0.62 * sCut + 0.75 * sOn) * sNear, 0.0, 0.95); roughnessFactor = mix(roughnessFactor, 0.55, max(sCut, sOn)); onSheet = mix(vec3(0.86, 0.95, 1.0) * (1.0 + sCut * 1.6), vec3(0.05), sOn);`)
        .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(ringing(vPlace, 0.10), 0.0)).xyz);')
        .replace('#include <opaque_fragment>', 'diffuseColor.a = seen; outgoingLight = totalSpecular * (0.55 / max(seen, 0.25)) + totalDiffuse * 0.35 * onSheet;\n#include <opaque_fragment>');
    };
    const side = (x, y, turn) => {
      const g = new PlaneGeometry(size, lid - KICK), uv = g.attributes.uv, a = new Float32Array(uv.count * 2);
      for (let k = 0; k < uv.count; k++) { a[k * 2] = uv.getX(k) * size; a[k * 2 + 1] = uv.getY(k) * (lid - KICK); }
      g.setAttribute('aSheet', new BufferAttribute(a, 2)); this.keep(g);
      const m = new Mesh(g, sheet); m.rotation.set(Math.PI / 2, turn, 0, 'YXZ'); m.position.set(x, y, KICK + (lid - KICK) / 2);
      m.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(_a.set(-Math.sin(turn), Math.cos(turn), 0), _b.set(0, 0, 1), _c.set(Math.cos(turn), Math.sin(turn), 0)));
      m.renderOrder = 2; m.layers.set(HIDDEN); this.group.add(m); return m;
    };
    this.sheets = [side(h, 0, Math.PI), side(-h, 0, 0), side(0, h, -Math.PI / 2), side(0, -h, Math.PI / 2)];
    // roof sheet: only its reflections matter
    const g = new PlaneGeometry(size, size), a = new Float32Array(8); for (let k = 0; k < 4; k++) { a[k * 2] = g.attributes.uv.getX(k) * size; a[k * 2 + 1] = 3 + g.attributes.uv.getY(k) * size; }
    g.setAttribute('aSheet', new BufferAttribute(a, 2)); this.keep(g);
    const roof = new Mesh(g, sheet); roof.rotation.x = Math.PI; roof.position.z = lid; roof.renderOrder = 2; roof.layers.set(HIDDEN); this.group.add(roof);
  }

  // --- lamps over the box ----------------------------------------------------------------------------------------

  // Three groups, one after the other they are the countdown: over A, over B, and the two rows between them
  lamps() {
    const { size, lid } = this, high = lid + Math.max(0.9, size * 0.17), s = size / 7, cases = [], mm = 1000;
    this.glows = [[-2.55], [2.55], [-0.85, 0.85]].map((rows) => {
      const glow = this.keep(new MeshBasicMaterial({ color: WARM })), cloth = [];
      for (const x of rows) for (const y of [-2.1, 0, 2.1]) {
        cloth.push(new BoxGeometry(1.02 * s, 0.36 * s, 0.02).translate(x * s, y * s, high)); cases.push(skinOf(new BoxGeometry(1.1 * s * mm, 0.44 * s * mm, 0.12 * mm).translate(x * s * mm, y * s * mm, (high + 0.075) * mm), raw('steel-scale')));
      }
      this.group.add(new Mesh(this.keep(mergeGeometries(cloth)), glow)); return glow;
    });
    // two lengths of truss carry them
    const tube = (a, b, r) => { const d = _b.subVectors(b, a), l = d.length(), g = new CylinderGeometry(r * mm, r * mm, l * mm, 8, 1, true); g.applyQuaternion(new Quaternion().setFromUnitVectors(_c.set(0, 1, 0), d.normalize())); return g.translate(((a.x + b.x) / 2) * mm, ((a.y + b.y) / 2) * mm, ((a.z + b.z) / 2) * mm); };
    for (const y of [-2.1, 0, 2.1]) {
      const L = size * 0.92, w = 0.15 * Math.sqrt(s), z = high + 0.32 * Math.sqrt(s), n = Math.round(L / (w * 2.1)), rails = [[-w, 0], [w, 0], [0, w * 1.7]], skins = [];
      for (const [dy, dz] of rails) skins.push(tube(new Vector3(-L, y * s + dy, z + dz), new Vector3(L, y * s + dy, z + dz), 0.024));
      for (let k = 0; k < n * 2; k++) { const x0 = -L + (k / n) * L, x1 = x0 + L / n, f = k % 2; const pair = [[0, 1], [1, 2], [2, 0]]; for (const [i, j] of pair) { const a = rails[f ? i : j], b = rails[f ? j : i]; skins.push(tube(new Vector3(x0, y * s + a[0], z + a[1]), new Vector3(x1, y * s + b[0], z + b[1]), 0.011)); } }
      cases.push(...skins.map((g) => skinOf(g, raw('aluminium'))));
    }
    const rig = new Mesh(this.keep(geometryOf(cases)), this.steel); this.group.add(rig); this.high = high;
  }

  // Where a place near a wall lies on the picture of what the walls remember. null further in or higher up
  onWall({ x, y, z }) {
    const k = Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : y > 0 ? 1 : 3, across = Math.sin((k * Math.PI) / 2), over = -Math.cos((k * Math.PI) / 2);
    if (this.half - Math.max(Math.abs(x), Math.abs(y)) > 0.3 || z > this.size * 0.122) return null;
    return { x: x * across + y * over, y: this.size * (k * 0.125 - 0.25) + Math.max(0.004, z), along: (way) => [way.x * across + way.y * over, way.z] };
  }

  // Draws into the drawing on the floor, before the first picture or in the middle of the show. Then only the piece that has changed goes to the
  // graphics card: all of it are 64 MB, and that is a picture that comes late
  scribe(draw, box = null) {
    const { plan, half, size, renderer } = this, c = plan.image, g = c.getContext('2d'), k = c.width / size;
    g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = g.fillStyle = '#0f0'; g.lineCap = g.lineJoin = 'round';
    draw(g, (x) => (x + half) * k, (y) => (half - y) * k, k); g.restore();
    if (!this.shown || !box) { plan.needsUpdate = true; return; }
    const px = (v) => Math.max(0, Math.min(c.width, v)), x0 = px(Math.floor((box.x0 + half) * k)), x1 = px(Math.ceil((box.x1 + half) * k)), y0 = px(Math.floor((half - box.y1) * k)), y1 = px(Math.ceil((half - box.y0) * k)); if (x1 <= x0 || y1 <= y0) return;
    const piece = canvas(x1 - x0, y1 - y0); piece.getContext('2d').drawImage(c, x0, y0, piece.width, piece.height, 0, 0, piece.width, piece.height);
    const t = new CanvasTexture(piece); renderer.copyTextureToTexture(t, plan, null, _at.set(x0, c.height - y1)); t.dispose();
  }

  // hatch and lift of one side. k: open 0 … 1, m: the plate over the floor
  way(side, k, m) { this.lifts[side]?.at(k, m); }
  // where somebody stands who belongs to that side: beside the box, on the ground of the hall
  mark(side) { return [(side ? 1 : -1) * (this.half + 0.62), 0, this.deck]; }

  cheer(k) { this.excited = Math.min(1, Math.max(this.excited, k)); }

  update(dt, pixels, tape = dt) {
    this.time += dt; this.clock.value = this.time; this.excited = Math.max(0, this.excited - dt * 0.3);
    this.people.uTime.value = this.bulbs.uTime.value = this.time; this.people.uUp.value += (this.excited - this.people.uUp.value) * Math.min(1, dt * 5); this.bulbs.uPixels.value = pixels; this.edge?.step(dt, tape);
    this.marks.flush();
  }

  dispose() { this.group.removeFromParent(); for (const t of this.trash) t.dispose?.(); }
}
const _at = new Vector2(), _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _p = new Vector4(), _q = new Vector4(), _m = new Matrix4();

// ---------------------------------------------------------------------------------------------------------------
// What the fight leaves on the floor, painted into one texture. Red soot, green bright steel, blue rubber, alpha dust.

const KINDS = { soot: 0, scratch: 1, rubber: 2, dust: 3, gouge: 4, drag: 5 };       // drag: a piece of a longer line, laid end to end
export class Marks {
  // tall: height of the picture as a share of its width
  constructor(renderer, size, pixels, tall = 1) {
    this.renderer = renderer; this.size = size; this.max = 256; this.list = []; this.wiped = true;
    this.target = new WebGLRenderTarget(pixels, pixels * tall, { type: UnsignedByteType, format: RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8 });
    this.texture = this.target.texture;
    const g = this.geometry = new PlaneGeometry(1, 1); this.place = new InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.how = new InstancedBufferAttribute(new Float32Array(this.max * 4), 4);
    g.setAttribute('aPlace', this.place); g.setAttribute('aHow', this.how);
    this.material = new ShaderMaterial({ transparent: true, blending: AdditiveBlending, depthTest: false, depthWrite: false, premultipliedAlpha: true,
      uniforms: { uTexel: { value: size / pixels } },
      vertexShader: 'uniform float uTexel; attribute vec4 aPlace, aHow; varying vec2 vP; varying vec4 vHow; void main() { vP = position.xy * 2.0; vHow = aHow; float c = cos(aPlace.z), s = sin(aPlace.z), wide = max(aHow.x, uTexel * 2.2); vHow.z *= mix(1.0, aHow.x / wide, 0.45); vec2 q = position.xy * vec2(aPlace.w, wide); gl_Position = projectionMatrix * vec4(aPlace.xy + vec2(q.x * c - q.y * s, q.x * s + q.y * c), -0.5, 1.0); }',
      fragmentShader: `varying vec2 vP; varying vec4 vHow; float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { int kind = int(vHow.y + 0.5); float r = length(vP), a = atan(vP.y, vP.x), k = 0.0, seed = vHow.w * 91.0;
          if (kind == 0 || kind == 3) { float ray = 0.55 + 0.45 * n(vec2(a * 3.0 + seed, seed)) * (0.7 + 0.6 * n(vec2(a * 9.0, r * 2.0 + seed))); k = 1.0 - smoothstep(0.12, ray, r); k *= 0.6 + 0.5 * n(vP * 7.0 + seed); }
          else if (kind == 4) { float u = vP.x * 0.5 + 0.5, w = 0.62 * smoothstep(0.0, 0.18, u) * (1.0 - 0.7 * smoothstep(0.35, 1.0, u)), y = abs(vP.y + (n(vec2(u * 6.0 + seed, 2.0)) - 0.5) * 0.3) / max(w, 0.03); k = 1.5 * (1.0 - smoothstep(0.55, 1.1, y)) * (0.8 + 0.4 * n(vec2(u * 30.0, seed))); }
          else if (kind == 1) { float body = 1.0 - smoothstep(0.35, 1.0, abs(vP.y)); k = body * smoothstep(1.0, 0.55, abs(vP.x)) * (0.5 + 0.7 * n(vec2(vP.x * 3.0 + seed, vP.y * 5.0 + seed))); }
          else if (kind == 5) { k = (1.0 - smoothstep(0.2, 1.0, abs(vP.y))) * step(abs(vP.x), 0.995) * (0.55 + 0.45 * n(vec2(gl_FragCoord.xy * 0.035 + seed))); }
          else { k = (1.0 - smoothstep(0.6, 1.0, abs(vP.y))) * (1.0 - smoothstep(0.75, 1.0, abs(vP.x))) * (0.45 + 0.6 * n(vec2(vP.x * 2.0 + seed, vP.y * 6.0 + seed))); }
          k *= vHow.z; gl_FragColor = kind == 0 ? vec4(k, 0, 0, 0) : kind == 1 || kind == 4 || kind == 5 ? vec4(0, k, 0, 0) : kind == 2 ? vec4(0, 0, k, 0) : vec4(0, 0, 0, k); }` });
    this.material.blending = 5; this.material.blendSrc = this.material.blendDst = 201; this.material.blendSrcAlpha = this.material.blendDstAlpha = 201; // everything adds, alpha too
    this.mesh = new InstancedMesh(g, this.material, this.max); for (let k = 0; k < this.max; k++) this.mesh.setMatrixAt(k, new Matrix4()); this.mesh.frustumCulled = false;
    this.camera = new OrthographicCamera(-size / 2, size / 2, (size * tall) / 2, (-size * tall) / 2, 0, 1); this.scene = new Scene(); this.scene.add(this.mesh);
  }

  // x, y in metres, angle, length and width in metres, strength 0..1
  add(kind, x, y, { angle = 0, length = 0.1, width = length, strength = 0.5, seed = Math.random() } = {}) { this.list.push([x, y, angle, length, width, KINDS[kind], strength, seed]); }
  wipe() { this.list.length = 0; this.wiped = true; }
  ready() { const { renderer } = this; renderer.setRenderTarget(this.target); const done = renderer.compileAsync(this.scene, this.camera); renderer.setRenderTarget(null); return done; }

  flush() {
    if (!this.list.length && !this.wiped) return;
    const { renderer } = this, was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(this.target);
    if (this.wiped) { renderer.getClearColor(_colour); const a = renderer.getClearAlpha(); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setClearColor(_colour, a); this.wiped = false; }
    while (this.list.length) {
      const batch = this.list.splice(0, this.max);
      batch.forEach(([x, y, angle, length, width, kind, strength, seed], k) => { this.place.setXYZW(k, x, y, angle, length); this.how.setXYZW(k, width, kind, strength, seed); });
      this.place.needsUpdate = this.how.needsUpdate = true; this.mesh.count = batch.length; renderer.render(this.scene, this.camera);
    }
    renderer.setRenderTarget(was); renderer.autoClear = auto;
  }

  dispose() { this.target.dispose(); this.geometry.dispose(); this.material.dispose(); this.mesh.dispose(); }
}
const _colour = new Color();

// The same place in the shaders of the walls, and how far the scratches there lean
export const WALL = /* glsl */`
uniform sampler2D tScars; uniform float uWide;
${RINGING}
vec4 scarsAt(vec3 w, out vec2 lean) {
  float k = abs(w.x) > abs(w.y) ? (w.x > 0.0 ? 0.0 : 2.0) : (w.y > 0.0 ? 1.0 : 3.0), u = k < 0.5 ? -w.y : (k < 1.5 ? w.x : (k < 2.5 ? w.y : -w.x)), v = w.z / (uWide * 0.125); vec2 px = 1.0 / vec2(textureSize(tScars, 0));
  vec2 at = vec2(u / uWide + 0.5, (k + min(v, 1.0)) * 0.25); vec4 c = texture2D(tScars, at); lean = (vec2(texture2D(tScars, at + vec2(px.x, 0.0)).g, texture2D(tScars, at + vec2(0.0, px.y)).g) - c.g) * -0.5; float on = 1.0 - smoothstep(0.94, 0.99, v); lean *= on; return c * on;
}
`;
