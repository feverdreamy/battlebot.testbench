// The skin of both machines remembers everything. Two pictures on the graphics card hold what has happened to every part, each part
// with a place of its own in them, laid out as six views along the axes of the part. A place is given out when the first mark
// needs it, so two hundred parts cost nothing until something hits them. The shader of every material (look/surface.js) reads them.
//
//   wear   red: how deep it has been scratched (hair in the clear coat, primer, bare metal) · green: pressed or cut in ·
//          blue: heat · alpha: raised (burrs, molten specks)
//   stain  what others left on it: paint, rubber, dye from the floor, soot. Colour with its own cover
//
//   const wear = new Wear(renderer, { quality })
//   wear.dress(built, side)                 joins the materials of a machine to its marks; again after it has been made anew
//   wear.paint(spot, kind, how)             one mark. spot: { part, p, n, way }, place, normal and direction in the part's own frame (mm)
//   wear.flush()                            once per picture   ·   wear.wipe()   as new   ·   wear.ready()   compiles
import {
  AddEquation, Color, CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector3, Vector4, WebGLRenderTarget,
} from 'three';

const BATCH = 384;                                          // marks laid down in one go
const NUMBERS = 20;                                         // per mark
const EDGE = 5;                                             // empty pixels round every view, for the smaller copies of the picture
const KINDS = { scrape: 0, gouge: 1, dent: 2, specks: 3, heat: 4, scuff: 8, cloud: 9, splash: 10 };
const AXES = [['y', 'z'], ['x', 'z'], ['x', 'y']];          // which two directions a view along x, y, z shows

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// Shelves: rows of equal height, filled from the left
class Shelves {
  constructor(size) { this.size = size; this.empty(); }
  empty() { this.rows = []; this.top = 0; }

  take(w, h) {
    const row = this.rows.find((r) => r.h >= h && r.h <= h * 1.4 + 8 && r.x + w <= this.size);
    if (row) { row.x += w; return [row.x - w, row.y]; }
    if (this.top + h > this.size || w > this.size) return null;
    this.rows.push({ y: this.top, h, x: w });
    this.top += h;
    return [0, this.top - h];
  }
}

export class Wear {
  constructor(renderer, { quality = 'high' } = {}) {
    this.renderer = renderer;
    this.size = quality === 'low' ? 2048 : 4096;
    this.fine = quality === 'low' ? 1.1 : 2.3;              // pixels per mm of a small part
    this.widest = this.size / 5;                            // no view gets more than this
    this.shelves = new Shelves(this.size);
    this.parts = new Map();
    this.layers = [new Layer(renderer, this.size, false), new Layer(renderer, this.size / 2, true)];
  }

  get texture() { return this.layers[0].target.texture; }
  get stains() { return this.layers[1].target.texture; }

  part(side, id) { return this.parts.get(`${side}:${id}`) ?? null; }

  dress(built, side) {
    for (const item of built.states) {
      const name = item.id.replace(/ \(piece \d+\)$/, ''), part = this.partOf(`${side}:${name}`, item, side);
      for (const u of [item.u, ...item.movers.map((m) => m.u)]) Object.assign(u, { tWear: { value: this.texture }, tStain: { value: this.stains }, uTile: part.tile, uWorn: part.worn, uDirt: part.dirt, uWearStep: { value: 1 / this.size } });
    }
  }

  // A part keeps its place for the whole fight, also when the machine is put together again after a jump in time
  partOf(key, item, side) {
    let part = this.parts.get(key);
    if (part) return part;
    const { frame, raw, spec } = item, m = frame.matrix.elements, lo = new Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate(), p = new Vector3();
    for (let k = 0; k < raw.v.length; k += 3) { into(p.fromArray(raw.v, k).sub(frame.origin), m); lo.min(p); hi.max(p); }
    part = { key, side, id: spec.id, spec, raw, frame, lo, hi, tile: { value: Array.from({ length: 6 }, () => new Vector4()) }, worn: { value: 0 }, dirt: { value: new Vector4(0, 0, spec.kind === 'wheel' || spec.look === 'foam' || spec.look === 'rubber' ? 1 : 0, 0) }, views: new Array(6).fill(null) };
    this.parts.set(key, part);
    return part;
  }

  view(part, face) {
    if (part.views[face]) return part.views[face];
    const [u, v] = AXES[face >> 1], w = part.hi[u] - part.lo[u] + 1, h = part.hi[v] - part.lo[v] + 1;
    for (let s = Math.min(this.fine, this.widest / Math.max(w, h)); s > 0.2; s *= 0.62) {
      const px = Math.ceil(w * s) + EDGE * 2, py = Math.ceil(h * s) + EDGE * 2, at = this.shelves.take(px, py);
      if (!at) continue;                                    // hardly any room left: coarser
      const x = at[0] + EDGE - (part.lo[u] - 0.5) * s, y = at[1] + EDGE - (part.lo[v] - 0.5) * s;
      part.tile.value[face].set(x / this.size, y / this.size, s / this.size, s / this.size);
      part.worn.value = 1;
      return (part.views[face] = { x, y, s, box: [at[0] + 1, at[1] + 1, at[0] + px - 1, at[1] + py - 1] });
    }
    return null;
  }

  // how: { long, wide (mm), strength 0..1, seed 0..1, colour }
  paint({ part, p, n, way }, kind, { long = 20, wide = long, strength = 0.5, seed = 0, colour = null } = {}) {
    if (!part || !(strength > 0.004)) return;
    const code = KINDS[kind], layer = this.layers[code >= 8 ? 1 : 0], k = layer.target.width / this.size;
    const t = _t.copy(way).addScaledVector(n, -way.dot(n));
    if (t.lengthSq() < 1e-4) t.set(n.y, n.z, -n.x).cross(n);
    t.normalize();
    const b = _b.crossVectors(n, t), c = colour ? _colour.set(colour) : _colour.setRGB(0, 0, 0);
    for (let axis = 0; axis < 3; axis++) {
      const lean = n.getComponent(axis), [u, v] = AXES[axis];
      let face = axis * 2 + (lean < 0 ? 1 : 0), tx = t[u], ty = t[v], bx = b[u], by = b[v];
      if (Math.abs(lean) < 0.33) {                          // seen from the side: only what runs over an edge near by goes on round the corner
        const at = p.getComponent(axis), up = part.hi.getComponent(axis) - at, down = at - part.lo.getComponent(axis), near = Math.min(up, down);
        if (near > Math.max(long, wide) * 0.3 || kind === 'specks') continue;
        face = axis * 2 + (down < up ? 1 : 0);
        const flat = Math.hypot(tx, ty);
        if (flat > 0.35) { tx /= flat; ty /= flat; } else { const l = Math.hypot(n[u], n[v]) || 1; tx = n[u] / l; ty = n[v] / l; }
        bx = -ty; by = tx;
      }
      const view = this.view(part, face);
      if (!view) continue;
      const s = view.s * k, half = [long * 0.5 * s, wide * 0.5 * s];
      layer.add([
        (view.x + p[u] * view.s) * k, (view.y + p[v] * view.s) * k, code, seed * 97,
        tx * half[0], ty * half[0], bx * half[1], by * half[1],
        view.box[0] * k, view.box[1] * k, view.box[2] * k, view.box[3] * k,
        Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b), strength, long, wide, 1 / s, 0,
      ]);
    }
  }

  // The same thing again after a jump back: what has been worked out once is only laid down again
  record(work) { for (const l of this.layers) l.recording = []; work(); const kept = this.layers.map((l) => l.recording); for (const l of this.layers) l.recording = null; return kept; }
  again(kept) { kept.forEach((marks, k) => { for (const m of marks) this.layers[k].add(m); }); }

  wipe() { for (const l of this.layers) l.wipe(); }
  flush() { for (const l of this.layers) l.flush(); }
  ready() { return Promise.all(this.layers.map((l) => l.ready())); }

  dispose() { for (const l of this.layers) l.dispose(); this.parts.clear(); }
}

const _t = new Vector3(), _b = new Vector3(), _colour = new Color();
/** From the robot's axes to the part's own (the rows of `m` are the columns of the frame). */
export function into(v, m) { return v.set(v.x * m[0] + v.y * m[1] + v.z * m[2], v.x * m[3] + v.y * m[4] + v.z * m[5], v.x * m[6] + v.y * m[7] + v.z * m[8]); }

// ---------------------------------------------------------------------------------------------------------------

// One picture that marks are laid on
class Layer {
  constructor(renderer, size, covers) {
    this.renderer = renderer;
    this.list = [];
    this.recording = null;
    this.wiped = true;
    this.target = new WebGLRenderTarget(size, size, { type: UnsignedByteType, format: RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4 });
    const quad = new PlaneGeometry(2, 2), g = this.geometry = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    this.data = Array.from({ length: NUMBERS / 4 }, (_, k) => { const a = new InstancedBufferAttribute(new Float32Array(BATCH * 4), 4); g.setAttribute(`m${k}`, a); return a; });
    const blend = covers ? { blendDst: OneMinusSrcAlphaFactor, blendDstAlpha: OneMinusSrcAlphaFactor } : { blendDst: OneFactor, blendDstAlpha: OneFactor };
    this.material = new ShaderMaterial({                    // both sides: on three of the six views a mark lies the other way round
      side: DoubleSide, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendSrcAlpha: OneFactor, ...blend,
      vertexShader: PLACE, fragmentShader: NOISE + (covers ? COVER : CUT),
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.camera = new OrthographicCamera(0, size, size, 0, 0, 1);
    this.scene = new Scene();
    this.scene.add(this.mesh);
  }

  add(numbers) { this.list.push(numbers); this.recording?.push(numbers); }
  wipe() { this.list.length = 0; this.wiped = true; }

  ready() {
    const { renderer } = this;
    renderer.setRenderTarget(this.target);
    const done = renderer.compileAsync(this.scene, this.camera);
    renderer.setRenderTarget(null);
    return done;
  }

  flush() {
    if (!this.list.length && !this.wiped) return;
    const { renderer, target } = this, was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    if (this.wiped) {
      renderer.getClearColor(_colour);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.setClearColor(_colour, alpha);
      this.wiped = false;
    }
    do {                                                    // the small copies are worked out once, after the last batch
      const batch = this.list.splice(0, BATCH);
      batch.forEach((m, k) => this.data.forEach((a, n) => a.setXYZW(k, m[n * 4], m[n * 4 + 1], m[n * 4 + 2], m[n * 4 + 3])));
      for (const a of this.data) a.needsUpdate = true;
      this.geometry.instanceCount = batch.length;
      target.texture.generateMipmaps = !this.list.length;
      renderer.render(this.scene, this.camera);
    } while (this.list.length);
    target.texture.generateMipmaps = true;
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }

  dispose() { this.target.dispose(); this.geometry.dispose(); this.material.dispose(); }
}

const PLACE = /* glsl */`
attribute vec4 m0, m1, m2, m3, m4;
varying vec2 vP; flat varying vec4 vBox, vColour, vSize; flat varying vec2 vKind;
void main() {
  vP = position.xy; vBox = m2; vColour = m3; vSize = m4; vKind = m0.zw;
  // a mark thinner than a pixel is drawn a pixel wide and fainter
  vec2 along = m1.xy, across = m1.zw; float a = length(along), b = length(across);
  float thin = min(1.0, b / 1.6) * min(1.0, a / 1.6); along *= max(1.0, 1.6 / max(a, 1e-3)); across *= max(1.0, 1.6 / max(b, 1e-3)); vColour.a *= mix(1.0, thin, 0.6);
  gl_Position = projectionMatrix * vec4(m0.xy + along * position.x + across * position.y, -0.5, 1.0);
}`;

const NOISE = /* glsl */`
varying vec2 vP; flat varying vec4 vBox, vColour, vSize; flat varying vec2 vKind;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// Fine lines side by side, each with its own start, end and depth, as grit and burrs draw them. p in mm, spacing in mm
float lines(vec2 p, float spacing, float seed) {
  float bend = (noise(vec2(p.x * 0.05 + seed, seed)) - 0.5) * spacing * 1.6, row = (p.y + bend) / spacing, cell = floor(row), f = abs(fract(row) - 0.5) * 2.0, sum = 0.0;
  float own = hash(vec2(cell, seed)), from = -1.05 + 1.2 * hash(vec2(cell + 7.0, seed)), to = from + 0.35 + 1.6 * hash(vec2(cell + 13.0, seed));
  float u = p.x / (vSize.x * 0.5), keep = smoothstep(from, from + 0.10, u) * (1.0 - smoothstep(to - 0.45, to, u));
  float wide = 0.35 + 0.6 * own; sum = (1.0 - smoothstep(wide * 0.55, wide, f)) * keep * (0.2 + 0.8 * own * own);
  return sum * (0.75 + 0.45 * noise(vec2(p.x * 1.3 + seed, cell)));
}
`;

const CUT = /* glsl */`
void main() {
  if (gl_FragCoord.x < vBox.x || gl_FragCoord.y < vBox.y || gl_FragCoord.x > vBox.z || gl_FragCoord.y > vBox.w) discard;
  int kind = int(vKind.x + 0.5); float seed = vKind.y, r = length(vP), power = vColour.a, px = vSize.z; vec2 mm = vP * vSize.xy * 0.5; vec4 c = vec4(0.0);
  if (kind == 0) {                                           // a bundle of scratches
    float body = (1.0 - smoothstep(0.55, 1.0, abs(vP.y) + 0.25 * noise(vec2(vP.x * 2.0 + seed, seed)))) * (1.0 - smoothstep(0.8, 1.0, abs(vP.x)));
    float fine = lines(mm, max(0.55, px * 1.3), seed), broad = lines(mm, max(1.9, px * 2.0), seed + 31.0);
    float rub = 0.16 * smoothstep(0.35, 0.75, noise(vec2(mm.x * 0.10 + seed, mm.y * 1.1)));
    float k = (fine * 0.75 + broad * 0.9 + rub) * body * power; c = vec4(k, broad * body * power * 0.16, 0.0, 0.0);
  } else if (kind == 1) {                                    // a groove: deep where the tooth went in, a burr pushed up along its sides and at its end
    float u = vP.x * 0.5 + 0.5, w = (0.34 + 0.12 * (noise(vec2(u * 9.0, seed)) - 0.5)) * smoothstep(0.0, 0.22, u) * (1.0 - 0.72 * smoothstep(0.45, 1.0, u)), y = abs(vP.y + (noise(vec2(u * 5.0 + seed, 3.0)) - 0.5) * 0.08) / max(w, 0.02);
    float in_ = 1.0 - smoothstep(0.75, 1.08, y), floor_ = in_ * (1.0 - 0.35 * y * y), burr = smoothstep(0.85, 1.05, y) * (1.0 - smoothstep(1.15, 1.75, y)) * (0.35 + 0.9 * noise(vec2(u * 22.0 + seed, 1.0)));
    burr += smoothstep(0.86, 0.94, u) * (1.0 - smoothstep(0.95, 1.0, u)) * (1.0 - smoothstep(0.1, 0.34, abs(vP.y)));
    float flaked = (1.0 - smoothstep(1.0, 2.6, y + 1.5 * noise(mm * 0.42 + seed))) * step(w * 0.5, 0.5);
    float comb = 0.85 + 0.25 * sin(mm.y * 7.0 + noise(vec2(u * 6.0, seed)) * 3.0);
    c = vec4(max(in_ * comb, flaked * 0.62) * power * 1.25, floor_ * power, 0.0, burr * power * 0.8) * (1.0 - smoothstep(0.95, 1.0, abs(vP.x)));
  } else if (kind == 2) {                                    // pressed in: a soft hollow, paint cracked off in flakes round it
    float h = max(0.0, 1.0 - r * r); h *= h; float a = atan(vP.y, vP.x), rag = noise(vec2(a * 2.6 + seed, seed)) * 0.5 + noise(mm * 0.55 + seed) * 0.6;
    float flake = 1.0 - smoothstep(0.02, 0.14, r - 0.55 * rag + (0.42 - 0.40 * power)), crack = smoothstep(0.90, 0.985, 1.0 - abs(noise(vec2(a * 4.0 + seed, r * 1.2)) - 0.5) * 2.0) * (1.0 - smoothstep(0.35, 0.95, r)) * step(0.3, r);
    c = vec4((flake * 0.75 + crack * 0.35) * smoothstep(0.1, 0.5, power), h * power * 0.8, 0.0, 0.0);
  } else if (kind == 3) {                                    // molten specks that stuck where they landed, more of them near the cut
    vec2 cell = floor(mm / 2.6 + seed), f = fract(mm / 2.6 + seed) - 0.5; float own = hash(cell + seed), size = mix(0.07, 0.30, own * own); vec2 off = (vec2(hash(cell + 5.0), hash(cell + 9.0)) - 0.5) * (1.0 - 2.0 * size);
    float dense = (1.0 - smoothstep(0.15, 1.0, r)) * (0.75 + 0.5 * vP.x), on = step(1.0 - dense * power * 0.62, hash(cell + 17.0)), d = length(f - off) * 2.6; float dot_ = (1.0 - smoothstep(size * 1.6 * 0.6, size * 1.6 + px * 0.7, d)) * on;
    c = vec4(dot_ * 0.75, 0.0, (1.0 - smoothstep(0.0, size * 3.4 + px, d)) * on * 0.28, dot_ * 0.7);
  } else if (kind == 4) { float h = 1.0 - smoothstep(0.0, 1.0, r + (noise(mm * 0.12 + seed) - 0.5) * 0.5); c = vec4(0.0, 0.0, h * power, 0.0); }
  gl_FragColor = c;
}`;

const COVER = /* glsl */`
void main() {
  if (gl_FragCoord.x < vBox.x || gl_FragCoord.y < vBox.y || gl_FragCoord.x > vBox.z || gl_FragCoord.y > vBox.w) discard;
  int kind = int(vKind.x + 0.5); float seed = vKind.y, r = length(vP), k = 0.0, px = vSize.z; vec2 mm = vP * vSize.xy * 0.5;
  if (kind == 8) {                                           // rubbed on: streaks along the way it went, thickest where it began
    float body = (1.0 - smoothstep(0.5, 1.0, abs(vP.y) + 0.3 * noise(vec2(vP.x * 2.5 + seed, seed)))) * smoothstep(-1.0, -0.85, vP.x) * (1.0 - smoothstep(-0.2, 1.0, vP.x));
    k = body * (0.35 * smoothstep(0.25, 0.7, noise(vec2(mm.x * 0.12 + seed, mm.y * 0.9))) + 0.8 * lines(mm, max(0.9, px * 1.5), seed) + 0.45 * lines(mm, max(2.8, px * 2.0), seed + 11.0));
  } else if (kind == 9) k = (1.0 - smoothstep(0.1, 1.0, r + (noise(mm * 0.07 + seed) - 0.5) * 0.7)) * (0.45 + 0.75 * noise(mm * 0.22 + seed));
  else {                                                     // drops thrown along +x, long where they are fast
    vec2 s = vec2(9.0, 4.0), cell = floor(mm / s + seed), f = (fract(mm / s + seed) - 0.5) * s; float own = hash(cell + 3.0), size = 0.4 + 1.6 * own * own;
    k = step(1.0 - 0.6 * (1.0 - r), hash(cell + 21.0)) * (1.0 - smoothstep(size * 0.8, size + px * 0.6, length(f * vec2(0.45, 1.0)))) + (1.0 - smoothstep(0.1, 0.35, r + 0.3 * noise(mm * 0.3)));
  }
  k = clamp(k * vColour.a, 0.0, 0.96); gl_FragColor = vec4(vColour.rgb * k, k);
}`;
