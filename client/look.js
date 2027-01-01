// How machines look, everywhere they are shown: on the benches, in the stockroom and in the box.
//
//   const it = buildModel(model, { quality: 'high' | 'low' })      model: SPEC.md section 7
//   scene.add(it.group)                                            metres, Z up, x forward: exactly the robot frame
//
// What comes back:
//   group                          put this wherever you like
//   links  Map(id → Object3D)      one node per link. Until somebody poses them they hang in a tree, so turning an arm takes along what sits on it
//   items  Map(id → Object3D)      the thing itself (a Mesh, or a Group for things that telescope). Hide it, move it, scale it; its bolts and labels go with it
//   wires  Map(id → { object, draw(k), cut(at), ends, path })      draw(0..1) lays the wire along its route; cut(at mm) parts it there
//   bolts  [{ item, to, size, at, dir }]                           drawn as part of their item. showBolts(itemId, bool)
//   loops  [{ object, drive }]     belts and chains
//   setPose(linkId, position, quaternion)   the place of a body in the group's frame, as a tape has it. From then on that link stands on its own
//   setLocal(linkId, position, quaternion)  the same within the link that carries it
//   setAngle(linkId, value)        hinge in degrees, slide in mm, relative to rest (for benches)
//   setSpin(linkId, angle, speed, shutter = 1/120)      rad, rad/s. Blurs by itself when it turns too far while the shutter is open
//   updateMesh(itemId, MESH)       after a cut. Fresh metal glows for a moment
//   explode(k)                     0 together … 1 pulled apart
//   update(dt, world)              call every frame if wires should swing, belts run and hot metal cool. Without it everything still stands where it belongs
//   mark(itemId, point, dir, J) · burn(itemId, 0..1) · detach(itemIds, node) · dropWire(id, at, why) · breakLoop(drive) · prepare() · dispose()
import { BackSide, BoxGeometry, BufferGeometry, Color, DirectionalLight, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PMREMGenerator, Quaternion, Scene, Sphere, SphereGeometry, Triangle, Vector3 } from 'three';
import { decodeMesh, frameOf, geometryOf, moved, skin, skinOf } from './look/skin.js';
import { bytesOf, clearMaterial, HITS, isMetal, lookIndex, PAINT, solidMaterial, stockColour } from './look/surface.js';
import { nutEnd, placing, raw, rowGap, screwHead, wireEnd, zipTie } from './look/parts.js';
import { carryTints, middleOf, pinFor, roundWire, sift, Strut, Tether, tintTable, wireOf } from './look/motion.js';
import { Cable, POINTS, resample, Rope } from './look/wires.js';
import { readDrives, turned } from './look/drives.js';
import { Solids } from './look/solids.js';
import { endOf, stubOf } from './parts/ends.js';
import { makeLoop } from './parts/moving-loops.js';
import { Haze, sweepOf } from './look/spin.js';
import { labelFor } from './look/labels.js';
import { Suit } from './parts/worn.js';
import { Fine } from './look/fine.js';
import { shapeOf } from './look/pool.js';

const TURNED = new Set(['shaft', 'pulley', 'sprocket', 'gear', 'bearing', 'collar', 'hub', 'wheel', 'motor', 'gearmotor', 'ram', 'tank']);
const BLACKENED = new Set(['motor', 'gearmotor', 'collar']);          // what is dark on these came out of a bath and not off the rolls: no scale and no rust
const FLAT_COLOUR = { 'steel-scale': '#2b2d31', 'steel-ground': '#a9aaab', 'steel-stainless': '#b0aea9', aluminium: '#d5d7d8', titanium: '#9d968c', magnesium: '#bdbdb9', brass: '#d9b35c', tungsten: '#75757a', carbon: '#1a1b1d', fibreglass: '#b8bd74', polycarbonate: '#cfe2e6', ply: '#c49a6c', copper: '#cf7f55' };

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smoothstep = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const hash = (text) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
const IDENTITY = new Matrix4();

export function flatColour(item) { return item.colour ?? FLAT_COLOUR[item.look] ?? '#8a8d92'; }

function paintMode(item) {
  if (!item.colour) return PAINT.raw;
  if (!isMetal(item.look)) return PAINT.moulded;
  return /anod/i.test(item.finish ?? '') || ['motor', 'pulley', 'hub', 'servo', 'gearmotor', 'ram', 'collar'].includes(item.kind) ? PAINT.anodised : PAINT.painted;
}

// ---------------------------------------------------------------------------------------------------------------

class Item {
  constructor(spec, owner) {
    if (BLACKENED.has(spec.kind)) { const black = (t) => (t.look === 'steel-scale' ? { ...t, look: 'black-oxide' } : t); spec = { ...black(spec), ...(spec.tints ? { tints: spec.tints.map(black) } : {}) }; }
    this.spec = spec; this.owner = owner; this.id = spec.id;
    this.raw = owner.pool && !owner.stands ? owner.pool.raw(spec) : decodeMesh(spec.mesh);
    this.frame = frameOf(this.raw, TURNED.has(spec.kind));
    this.seed = hash(owner.model.name + spec.id);
    this.clear = spec.look === 'polycarbonate';
    this.mode = paintMode(spec);
    this.tint = spec.colour && this.mode !== PAINT.raw ? bytesOf(spec.colour) : stockColour(spec.look);
    this.material = this.clear ? clearMaterial(this.frame, { seed: this.seed, tint: spec.colour }) : solidMaterial(this.frame, { seed: this.seed, quality: owner.quality, gloss: /polish/i.test(spec.finish ?? '') ? 1 : 0 });
    this.u = this.material.userData.u;
    this.tints = tintTable(spec.tints, this.raw.i.length / 3, { name: spec.look, look: lookIndex(spec.look), colour: this.tint, paint: this.mode, hex: spec.colour }, (run) => paintMode({ ...run, kind: spec.kind }));
    this.movers = []; for (const way of ['spin', 'follow']) if (this.tints?.list.some((e) => e.moves === way) && this.tints.list.some((e, k) => e.moves !== way && this.tints.of.includes(k))) this.divide(way);
    this.coil = spec.kind === 'spring' && !this.tints?.list.some((e, k) => this.tints.of.includes(k) && (e.moves || e.look !== lookIndex(spec.look))) ? wireOf(this.raw) : null;      // one wire of one material, whether that is said or not
    this.bolts = []; this.boltsShown = true;
    this.node = new Mesh(new BufferGeometry(), this.material);
    this.node.name = spec.id; this.node.userData.item = spec.id; if (spec.part) this.node.userData.plain = () => this.plain();
    this.node.castShadow = !this.clear; this.node.receiveShadow = true;
    if (this.clear) this.node.renderOrder = 3;
    this.away = new Vector3(); this.shift = new Vector3(); this.turn = new Quaternion();
    this.centre = this.frame.origin.clone().multiplyScalar(0.001);
    this.hot = 0; this.hits = 0;
    this.whole = this.raw; this.suit = Suit.of(this);     // a component's display model (client/parts); the mesh here then only shows screws and cut faces
  }

  // The piece that turns or slides by itself. A clutch has a second one, 'follow': the half that turns with what it drives
  get mover() { return this.movers[0] ?? null; }

  // Takes the triangles that move by themselves (a motor's bell and shaft, the rod of a ram) into a mesh of their own.
  divide(moves, test = (t, table) => table.list[table.of[t]].moves === moves) {
    const [, part] = sift(this.raw, this.tints, (t) => test(t, this.tints));
    if (!part.raw.i.length) return;
    const material = solidMaterial(this.frame, { seed: this.seed, quality: this.owner.quality }), node = new Mesh(new BufferGeometry(), material);
    const id = `${this.id} (${this.movers.length ? moves : 'moving'})`; node.name = id; node.castShadow = node.receiveShadow = true; this.node?.add(node);
    const main = part.table ? part.table.list[part.table.of[0]] : null;
    this.movers.push({ id, moves, test, node, raw: part.raw, table: part.table, ...middleOf(part.raw), spec: { ...this.spec, look: main?.name ?? this.spec.look, colour: main?.hex ?? this.spec.colour }, mode: main?.paint ?? this.mode, clear: false, u: material.userData.u, extra: [] });
  }

  // Every moving piece takes its triangles out of the mesh as it is now. What is left stands still
  halves() {
    let raw = this.raw, table = this.tints;
    for (const m of this.movers) { const own = table, [still, part] = sift(raw, own, (t) => m.test(t, own)); m.raw = part.raw; m.now = part.table; ({ raw, table } = still); }
    return { raw, table };
  }

  // As it was designed, with all its screws: then every copy of this machine has the same surface (look/pool.js)
  shared(make) {
    const { pool, stands } = this.owner; if (!pool || this.raw !== pool.raws.get(this.id) || !this.boltsShown || (stands && this.bolts.length !== this.screwed)) return make();
    const name = `part ${JSON.stringify([this.id, ...this.movers.map((m) => m.moves + m.extra.length)])}`; if (this.pooled !== name) pool.drop(this.pooled); this.pooled = name;       // a ram gets its rod only after it has been built once
    return pool.shape(name, make);
  }

  build() {
    if (this.suit) { this.dressUp(); return; }
    // On a metre-wide titanium plate the colour along a factory edge needed hundreds of thousands of
    // extra triangles. In a large fight the material can use its bevel distance directly. Cuts keep both seams.
    const rim = this.spec.look === 'titanium' && this.mode === PAINT.raw;
    const intact = this.spec.cells && this.owner.pool && this.raw === this.whole && !this.raw.fresh?.some(Boolean);
    const base = { look: lookIndex(this.spec.look), colour: this.tint, paint: this.mode, rim: rim && intact ? 'bevel' : rim };
    const body = this.halves();
    const [still, ...moving] = this.shared(() => {
      const skins = this.coil ? roundWire(this.coil, base) : [skin(body.raw, { ...base, tints: body.table })];
      if (this.boltsShown && !this.clear) for (const b of this.bolts) skins.push(...boltSkins(b));
      return [geometryOf(skins), ...this.movers.map((m) => geometryOf([skin(m.raw, { ...base, tints: m.now }), ...m.extra]))];
    });
    this.movers.forEach((m, k) => {
      m.node.geometry.dispose(); m.node.geometry = moving[k];
      if (m.node.parent !== this.node) this.node.add(m.node);
    });
    this.node.geometry.dispose();
    this.node.geometry = still;
    if (this.clear && this.bolts.length) this.boltMesh();
  }

  // Under a display model: the faces of cuts, and the screws
  dressUp() {
    const base = { look: lookIndex(this.spec.look), colour: this.tint, paint: this.mode }, seen = ({ raw, tints }) => {
      if (!raw.fresh?.some(Boolean)) return [];
      const [, cut] = sift(raw, tints, (t) => raw.fresh[t]); return [skin(cut.raw, { ...base, tints: cut.table })];
    };
    const { raw, table: tints } = this.halves();
    const [still, ...moving] = this.shared(() => [geometryOf([...seen({ raw, tints }), ...(this.boltsShown ? this.bolts.flatMap(boltSkins) : [])]), ...this.movers.map((m) => geometryOf(seen({ raw: m.raw, tints: m.now })))]);
    this.movers.forEach((m, k) => {
      m.node.geometry.dispose(); m.node.geometry = moving[k]; m.node.material.visible = m.node.geometry.attributes.position.count > 0;
      if (m.node.parent !== this.node) this.node.add(m.node);
    });
    this.node.geometry.dispose(); this.node.geometry = still;
    this.material.visible = this.node.geometry.attributes.position.count > 0;
    this.suit.wear();
  }

  // The simulation's own shape as geometry, for whoever wants its outline and not every screw of the display model
  plain() { if (this.outline?.raw !== this.raw) this.outline = { raw: this.raw, geometry: geometryOf(skin(this.raw)) }; return this.outline.geometry; }

  boltMesh() {                                              // screws in clear plastic need a solid material of their own
    this.screws?.geometry.dispose();
    if (!this.screws) { this.screws = new Mesh(new BufferGeometry(), solidMaterial(null, { seed: this.seed })); this.screws.castShadow = true; this.node.add(this.screws); }
    this.screws.geometry = geometryOf(this.boltsShown ? this.bolts.flatMap(boltSkins) : []);
    this.screws.visible = this.boltsShown;
  }

  update(mesh) {
    const old = this.raw; this.raw = decodeMesh(mesh); this.coil = null;
    if (this.tints) this.tints = (mesh.tints && tintTable(mesh.tints, this.raw.i.length / 3, this.tints.list[0], (run) => paintMode({ ...run, kind: this.spec.kind }))) || carryTints(this.tints, old, this.raw);
    if (!this.tints) this.movers = this.movers.filter((m) => m.moves === 'slide' || (m.node.removeFromParent(), false));        // the rod of a ram is known by its place, the others by their colour
    this.suit?.cut(this.whole, this.raw);
    if (this.bolts.length) { const lost = this.bolts.filter((b) => !seated(this.raw, b)); if (lost.length) this.bolts = this.bolts.filter((b) => !lost.includes(b)); }
    this.build();
    if (isMetal(this.spec.look)) this.hot = 1;
  }

  place() {
    const c = this.centre;
    this.node.quaternion.copy(this.turn);
    this.node.position.copy(c).applyQuaternion(this.turn).negate().add(c).add(this.away).add(this.shift);
  }

  mark(point, dir, J) {
    const k = this.hits++ % HITS, m = this.frame.matrix.elements, p = point.clone().multiplyScalar(1000).sub(this.frame.origin), into = (v) => new Vector3(v.x * m[0] + v.y * m[1] + v.z * m[2], v.x * m[3] + v.y * m[4] + v.z * m[5], v.x * m[6] + v.y * m[7] + v.z * m[8]);
    const at = into(p), way = into(dir).normalize();
    this.u.uHits.value[k].set(at.x, at.y, at.z, clamp(4 + Math.sqrt(Math.max(0, J)) * 0.65, 4, 30));
    this.u.uHitDir.value[k].set(way.x, way.y, way.z, clamp(J / 700, 0.15, 1));
    this.u.uHitCount.value = Math.min(HITS, this.hits);
  }

  dispose() { this.suit?.dispose(); this.outline?.geometry.dispose(); this.node.geometry.dispose(); this.material.dispose(); for (const { node } of this.movers) { node.geometry.dispose(); node.material.dispose(); } this.screws?.geometry.dispose(); this.label?.dispose(); }
}

// Is there still metal under this screw's head?
function seated({ v, i }, b) {
  const [x, y, z] = b.at, r = (Number(/[\d.]+/.exec(b.size ?? 'M5')?.[0]) || 5) * 0.95 + 1.5, near = r * r;
  for (let t = 0; t < i.length; t += 3) {
    const p = i[t] * 3, q = i[t + 1] * 3, w = i[t + 2] * 3;
    if (Math.min(v[p], v[q], v[w]) > x + r || Math.max(v[p], v[q], v[w]) < x - r || Math.min(v[p + 1], v[q + 1], v[w + 1]) > y + r || Math.max(v[p + 1], v[q + 1], v[w + 1]) < y - r || Math.min(v[p + 2], v[q + 2], v[w + 2]) > z + r || Math.max(v[p + 2], v[q + 2], v[w + 2]) < z - r) continue;
    _tri.a.set(v[p], v[p + 1], v[p + 2]); _tri.b.set(v[q], v[q + 1], v[q + 2]); _tri.c.set(v[w], v[w + 1], v[w + 2]);
    if (_tri.closestPointToPoint(_v.set(x, y, z), _a).distanceToSquared(_v) < near) return true;
  }
  return false;
}
const _tri = new Triangle();
const touches = (raw, p, near) => {                         // does the surface come this near (mm) to a point
  const { v, i } = raw;
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3; let far = false;
    for (let k = 0; k < 3 && !far; k++) { const q = p.getComponent(k); far = Math.min(v[a + k], v[b + k], v[c + k]) > q + near || Math.max(v[a + k], v[b + k], v[c + k]) < q - near; }
    if (far) continue; _tri.a.set(v[a], v[a + 1], v[a + 2]); _tri.b.set(v[b], v[b + 1], v[b + 2]); _tri.c.set(v[c], v[c + 1], v[c + 2]);
    if (_tri.closestPointToPoint(p, _a).distanceToSquared(p) < near * near) return true;
  }
  return false;
};

// `at` is the place under the head and `dir` the way the screw goes in. A nut shows on the far side.
function boltSkins(b) {
  const look = /^ti/i.test(b.grade ?? '') ? 'titanium' : /^a[24]/i.test(b.grade ?? '') ? 'steel-stainless' : 'black-oxide', turn = new Matrix4().makeRotationZ((hash(`${b.at}`) * Math.PI) / 3), out = b.dir.map((x) => -x);
  const skins = screwHead(b.size, look).map((s) => moved(s, placing(b.at, out).multiply(turn)));
  if (b.nut) { const d = Number(/[\d.]+/.exec(b.size)?.[0]) || 5, deep = b.length - d * 0.3; skins.push(...nutEnd(b.size, look).map((s) => moved(s, placing(b.at.map((x, k) => x + b.dir[k] * deep), b.dir).multiply(turn)))); }
  return skins;
}

// Screws by themselves, for a bench where they go in one after the other: { mesh, show(n) } draws the first n of the list
export function screwsOf(bolts, seed = 0) {
  const ends = [0], skins = [];
  for (const b of bolts) { const own = boltSkins(b); skins.push(...own); ends.push(ends.at(-1) + own.reduce((sum, s) => sum + s.count, 0)); }
  const mesh = new Mesh(geometryOf(skins), solidMaterial(null, { seed }));
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, show(n) { const k = Math.max(0, Math.min(bolts.length, Math.floor(n + 1e-6))); mesh.geometry.setDrawRange(0, ends[k]); mesh.visible = k > 0; } };
}

// One wire between two items that were built by themselves. owner: whatever has their models in byId (client/house/bench/pieces.js)
export function wireBetween(spec, owner) { return new Wire(spec, owner); }

// ---------------------------------------------------------------------------------------------------------------

class Wire {
  constructor(spec, owner) {
    this.spec = spec; this.id = spec.id; this.owner = owner; this.object = new Group(); this.object.name = spec.id;
    const { points, length } = resample(spec.path), od = spec.od ?? 2, n = spec.conductors ?? 1, colours = spec.colours?.length ? spec.colours : ['#222222'];
    this.rest = points.map((p) => p.multiplyScalar(0.001)); this.length = length / 1000; this.ease(clamp(od * 1.8, 2.5, 13) / 1000);
    this.path = spec.path; this.ends = (spec.ends ?? []).map((end, k) => ({ ...end, at: this.besides(end, k) })); this.od = od; this.shown = 1; this.pieces = [];
    this.bundle = n === 1 ? od / 2 : n === 2 ? od * 1.03 : od > 2 ? od * 1.12 : od * 1.5;
    this.anchors = [spec.from, spec.to].map((where, k) => owner.byId.get(String(where ?? '').split('.')[0]) ?? owner.itemAt(this.ends[k]?.at ?? spec.path.at(-k)));       // the items it is joined to (or null)
    this.rows = [0, 1].map((k) => this.rowAt(k)); this.across = [0, 1].map((k) => this.rows[k]?.across ?? this.sideways(k));
    this.made = [0, 1].map((k) => {
      const facts = { type: this.ends[k]?.type ?? 'solder', strain: this.ends[k]?.strain, od, conductors: n, colours, kind: spec.kind, flat: this.padUnder(k) };
      return endOf({ ...facts, pitch: this.rows[k]?.pitch, on: this.stub(k, facts.flat && facts.type === 'solder') }) ?? wireEnd(facts);
    });
    const short = this.length * 1000 < this.made[0].reach + this.made[1].reach + 4;
    this.style = { od, conductors: n, colours, wander: spec.sleeve ? 0 : 0.25, gaps: this.made.map((e) => e.gap), reach: this.made.map((e) => Math.min(e.reach, this.length * 400)), bare: this.made.map((e) => e.bare ?? 0), print: spec.kind !== 'signal' && spec.kind !== 'hose' && od >= 3 && spec.awg ? `${spec.awg} AWG   SILICONE   200°C   600V   ` : null };
    this.short = short;
    this.straighten();
    const fixed = this.made.map((e, k) => (this.ends[k]?.dir ? Math.min((e.reach + od * 0.5) / 1000, this.length * 0.3) : 0));
    for (let pass = spec.kind === 'hose' ? 5 : 2; pass > 0; pass--) this.ease(clamp(od * 2.2, 2.5, 16) / 1000, fixed);       // a hose is stiffer than a wire
    this.terminals = [0, 1].map((k) => this.terminal(k));
    this.addPiece(0, 1, [true, true]);
    if (spec.sleeve) this.sleeve(spec.sleeve);
    this.tieAll();
  }

  // Drawn routes have corners, cable has none: every point moves to the middle of its neighbours within `soft` metres. Ends and ties stay,
  // and so do the first `fixed` metres at either end, where a sleeve or a plug keeps it straight
  ease(soft, fixed = [0, 0]) {
    const fine = resample(this.rest, 160), step = fine.length / 159, reach = Math.min(12, Math.round((soft * 2) / step)); if (reach < 1) return;
    const held = (this.spec.ties ?? []).map((t) => new Vector3().fromArray(t).multiplyScalar(0.001)), out = fine.points.map((p, k) => {
      const own = held.reduce((d, t) => Math.min(d, t.distanceTo(p)), Math.max(0, Math.min(k * step - fixed[0], (159 - k) * step - fixed[1]))), wide = Math.min(reach, Math.round(own / step)); if (wide < 1) return p.clone();
      const sum = new Vector3(); let all = 0; for (let j = -wide; j <= wide; j++) { const w = Math.exp(-2 * (j / wide) ** 2); sum.addScaledVector(fine.points[k + j], w); all += w; }
      return sum.divideScalar(all);
    });
    // a turn back on the spot only gets narrower by this: then it stays as it was
    const m = Math.max(2, Math.round((this.od ?? this.spec.od ?? 2) / 1000 / step)), sharpest = (p) => { let most = 0; for (let k = m; k < 160 - m; k++) most = Math.max(most, _v.subVectors(p[k], p[k - m]).angleTo(_w.subVectors(p[k + m], p[k]))); return most; };
    if (sharpest(out) > sharpest(fine.points) + 0.02) return;
    const { points, length } = resample(out); this.rest = points; this.length = length;
  }

  // Several wires soldered to one tab lie on top of each other there, not inside each other
  besides(end, k) {
    const port = [this.spec.from, this.spec.to][k], mates = !port || (end.type ?? 'solder') !== 'solder' ? [] : (this.owner.model.wires ?? []).filter((w) => w.id !== this.id && (w.from === port || w.to === port)); if (!mates.length || !end.dir) return end.at;
    // Hands on a bench lay a wire as it was when they began: the design may have gone on since then, and what lies here now is not the same object any more
    const rank = (id) => (this.owner.model.wires ?? []).findIndex((w) => w.id === id), own = rank(this.id), before = mates.filter((w) => own < 0 || rank(w.id) < own), sum = (list) => list.reduce((a, w) => a + (w.od ?? 2) * 1.05, 0);
    const z = new Vector3().fromArray(end.dir).normalize(), y = new Vector3().crossVectors(z, this.sideways(k, end)), wide = sum([this.spec]), low = sum(before), all = sum(mates) + wide;
    return y.multiplyScalar(low + (wide - all) / 2).add(_v.fromArray(end.at)).toArray();
  }

  straighten() {                                            // a wire leaves its plug or joint the way that points, whatever the drawn route does
    const count = this.rest.length, step = this.length / (count - 1);
    for (const k of [0, 1]) {
      const end = this.ends[k];
      if (!end?.dir) continue;
      const reach = Math.min(this.made[k].reach / 1000, this.length * 0.3), at = new Vector3().fromArray(end.at).multiplyScalar(0.001), dir = new Vector3().fromArray(end.dir).normalize();
      const tight = Math.max(...this.rest.map((p) => _v.copy(p).sub(at).dot(dir))) < reach * 1.6;      // the route turns away at once: something is in the way
      for (let n = 0; n < count; n++) {
        const d = n * step, out = reach + Math.min(this.od * 0.0008, reach * 0.3), keep = 1 - smoothstep(out + step * 0.5, out * (tight ? 1.35 : 2.1) + step * 1.5, d);
        if (keep <= 0) break;
        const p = this.rest[k ? count - 1 - n : n]; p.lerp(_v.copy(at).addScaledVector(dir, d), keep);
      }
    }
    const { points, length } = resample(this.rest);
    this.rest = points; this.length = length;
  }

  // The pads of the port this end goes to, in the robot's frame: { pads, dir, pitch, across }. Only if there is one for every conductor
  rowAt(k) {
    const item = this.anchors[k], part = item?.spec.part, port = part?.entry.ports?.[String([this.spec.from, this.spec.to][k] ?? '').split('.')[1]], n = this.spec.conductors ?? 1; if (port?.padsAt?.length !== n || n < 2) return null;
    const m = part.place, pads = port.padsAt.map(([x, y, z]) => new Vector3(m[0] * x + m[1] * y + m[2] * z + m[9], m[3] * x + m[4] * y + m[5] * z + m[10], m[6] * x + m[7] * y + m[8] * z + m[11])), across = pads.at(-1).clone().sub(pads[0]), pitch = across.length() / (n - 1);
    return pitch > 0.5 ? { port, pads, pitch: Math.round(pitch * 100) / 100, across: across.normalize() } : null;
  }

  // What the display model has there: the end of a lead, a pin, a tab. null: a pad on a board, or several wires share it
  stub(k, flat) {
    const item = this.anchors[k], display = item?.suit?.display, port = this.rows[k]?.port ?? item?.spec.part?.entry.ports?.[String([this.spec.from, this.spec.to][k] ?? '').split('.')[1]]; if (this.ends[k] && this.ends[k].at !== this.spec.ends[k].at) return 'shared'; if (flat || !display || !port) return null;
    
    const id = `${this.spec.kind} ${JSON.stringify(port.at)}`; display.stubs ??= new Map(); if (!display.stubs.has(id)) display.stubs.set(id, stubOf(display.groups.map((g) => g.geometry), 1000, port.padsAt ?? [port.at], port.dir, this.rows[k]?.pitch));
    return display.stubs.get(id);
  }

  // Is there a flat face under every joint of this end, wide enough for solder to run out on? A pin or a tab has none
  padUnder(k) {
    const end = this.ends[k], raw = this.anchors[k]?.raw, n = this.spec.conductors ?? 1; if (!end?.at || (end.type ?? 'solder') !== 'solder') return true; if (!raw) return false;
    const z = new Vector3().fromArray(end.dir ?? [0, 0, 1]).normalize(), x = this.across[k], y = new Vector3().crossVectors(z, x), gap = rowGap(this.od), r = Math.min(this.od * 0.85, gap * 0.52) * 1.2, spots = [];
    for (let c = 0; c < n; c++) for (let a = 0; a < 6; a++) spots.push(new Vector3().fromArray(end.at).addScaledVector(x, (c - (n - 1) / 2) * gap + Math.cos(a * 1.0472) * r).addScaledVector(y, Math.sin(a * 1.0472) * r));
    return spots.every((p) => touches(raw, p, 0.45));
  }

  sideways(k, end = this.ends[k]) {                                             // the row of pads lies level if it can
    const dir = new Vector3().fromArray(end?.dir ?? [0, 0, 1]).normalize(), up = new Vector3(0, 0, 1);
    return Math.abs(dir.z) > 0.85 ? new Vector3(0, 1, 0).addScaledVector(dir, -dir.y).normalize() : new Vector3().crossVectors(up, dir).normalize();
  }

  terminal(k) {
    const end = this.ends[k];
    if (!end) return null;
    const place = placing(end.at, end.dir, this.across[k].toArray()), made = this.made[k], mesh = made.object ? made.object(false, this.owner.quality === 'low' ? 'middle' : 'near') : new Mesh(shapeOf(this.owner.pool, `end ${k} of ${this.id}`, () => geometryOf(made.skins.map((s) => moved(s, place)))), this.owner.smallMaterial);
    if (made.object) place.decompose(mesh.position, mesh.quaternion, mesh.scale); else mesh.castShadow = mesh.receiveShadow = true;
    (this.anchors[k]?.node ?? this.owner.root).add(mesh);
    return mesh;
  }

  addPiece(from, to, pinned, points = null, bare = this.style.bare) {
    const count = POINTS, rest = Array.from({ length: count }, (_, k) => sampleLine(this.rest, from + ((to - from) * k) / (count - 1)));
    const length = this.length * (to - from), cable = new Cable({ ...this.style, length, gaps: [from === 0 ? this.style.gaps[0] : this.od * 1.05, to === 1 ? this.style.gaps[1] : this.od * 1.05], reach: [from === 0 ? this.style.reach[0] : 0, to === 1 ? this.style.reach[1] : 0], bare });
    if (from === 0) cable.across[0] = this.across[0]; if (to === 1) cable.across[1] = this.across[1]; const starts = this.made.map((e) => (e.start ?? 0) / 1000 / length); if (from === 0) cable.uniforms.uSpan.value.x = starts[0]; if (to === 1) cable.uniforms.uSpan.value.y = cable.till = 1 - starts[1];
    cable.keyed = this.spec.kind !== 'phase' && !!this.rows[0] && !!this.rows[1];
    const slack = 1 + clamp((this.spec.slack ?? 0) / 1000 / Math.max(this.length, 0.02), 0, 0.12), whole = pinned[0] && pinned[1];
    const rope = new Rope(rest, length * slack, { stiff: whole ? clamp(0.10 + this.od * 0.025 + (this.length < 0.1 ? 0.25 : 0), 0, 0.5) : 0, sag: whole ? 0.6 : 1 });
    if (points) { rope.p.forEach((q, k) => q.copy(points[k])); rope.last.forEach((q, k) => q.copy(points[k])); }
    const piece = { from, to, rest, cable, rope, pinned, loose: !whole, live: false, extras: [] };
    for (const [end, at] of [[0, 0], [1, count - 1]]) if (pinned[end]) {
      const stiff = clamp(Math.ceil((this.style.reach[end] / 1000 / length) * (count - 1)), 1, 7); for (let k = 0; k <= stiff; k++) rope.hold[at + (end ? -k : k)] = 1;       // it does not bend inside its sleeve
      if (!whole) rope.hold[at + (end ? -stiff - 1 : stiff + 1)] = 0.35;
    }
    if (whole) for (const tie of this.spec.ties ?? []) { const p = new Vector3().fromArray(tie).multiplyScalar(0.001); let best = 0; rest.forEach((q, k) => { if (q.distanceTo(p) < rest[best].distanceTo(p)) best = k; }); rope.hold[best] = 1; }
    this.pieces.push(piece);
    this.object.add(cable.mesh); if (this.spec.kind === 'hose') this.owner.fine?.tube(cable, this.od / 1000, length);
    return piece;
  }

  sleeve(kind) {
    const colour = { braid: '#1a1a1d', spiral: '#26272b', silicone: '#8a3013' }[kind] ?? '#1a1a1d', piece = this.pieces[0];
    const s = new Cable({ od: this.bundle * 2 + 1.2, conductors: 1, colours: [colour], length: this.length, sleeve: kind, wander: 0, sides: 16 });
    const from = clamp((this.made[0].reach + 4) / 1000 / this.length, 0.04, 0.45), to = 1 - clamp((this.made[1].reach + 4) / 1000 / this.length, 0.04, 0.45);
    s.uniforms.uSpan.value.set(from, to, this.length, 0);
    s.uniforms.uPts.value = piece.cable.points; s.uniforms.uNrm.value = piece.cable.normals;
    if (kind === 'braid') s.mesh.material.side = 2;
    this.cover = { cable: s, from, to };
    this.object.add(s.mesh); if (this.spec.kind === 'hose') this.owner.fine?.tube(s, this.bundle / 500, this.length);
  }

  tieAll() {
    const skins = [], places = [], at = [], r = this.bundle + (this.cover ? 0.7 : 0), many = this.spec.kind === 'hose';      // a large machine has thousands of them round its hoses
    const moves = this.anchors[0] && this.anchors[1] && this.owner.linkOf(this.anchors[0]) !== this.owner.linkOf(this.anchors[1]);
    if (!this.spec.ties?.length) return;
    // A cable has one rest frame and one tie shape however many times that tie goes round it.
    const cable = this.pieces[0].cable, n = this.spec.conductors ?? 1, flat = !this.cover && n > 1 && !(n === 3 && this.od > 2);
    this.rest.forEach((q, i) => cable.points[i].copy(q)); cable.frames();
    const one = many ? null : flat ? zipTie(this.od / 2, '#17171a', (this.od * 1.04 * n) / 2) : zipTie(r);
    for (const tie of this.spec.ties) {
      const p = new Vector3().fromArray(tie).multiplyScalar(0.001); let k = 1;
      this.rest.forEach((q, n) => { if (n && n < this.rest.length - 1 && q.distanceTo(p) < this.rest[k].distanceTo(p)) k = n; });
      if (moves) { at.push(k); continue; }
      const dir = new Vector3().subVectors(this.rest[k + 1], this.rest[k - 1]).normalize();
      const place = placing(this.rest[k].clone().multiplyScalar(1000).toArray(), dir.toArray(), cable.normals[k].toArray());
      if (many) places.push(place); else skins.push(...one.map((s) => moved(s, place)));
    }
    const { pool } = this.owner, one1 = (n) => shapeOf(pool, `tie ${r.toFixed(3)} ${n ?? ''}`, () => geometryOf(zipTie(r, undefined, undefined, n))), finely = () => this.owner.fine?.add(this.ties, 0.004, [16, 8].map(one1));      // what is seen of one is its head, which sticks out that far
    if (moves) {                                                                                     // from one link to another the ties go with the hose: left on the first link they hang in the air beside it
      const ties = this.ties = new InstancedMesh(many ? one1() : shapeOf(pool, `ties of ${this.id}`, () => geometryOf(one)), this.owner.smallMaterial, at.length), piece = this.pieces[0], { points, normals } = piece.cable, m = new Matrix4();
      const ball = ties.boundingSphere = new Sphere(new Vector3(), points.reduce((l, q, k) => l + (k ? q.distanceTo(points[k - 1]) : 0), 0) / 2), middle = points[points.length >> 1];
      const follow = () => { at.forEach((k, n) => {
        const z = _a.subVectors(points[k + 1], points[k - 1]).normalize(), x = _b.copy(normals[k]).addScaledVector(z, -normals[k].dot(z)).normalize();
        ties.setMatrixAt(n, m.makeBasis(x, _c.crossVectors(z, x), z).setPosition(points[k]));
      }); ties.instanceMatrix.needsUpdate = true; ball.center.copy(middle); };
      ties.castShadow = true; ties.frustumCulled = false; this.object.add(ties); follow(); piece.extras.push({ follow });
      if (many) finely();
      return;
    }
    this.ties = many ? manyOf(one1(), places, this.owner.smallMaterial) : new Mesh(shapeOf(pool, `ties of ${this.id}`, () => geometryOf(skins)), this.owner.smallMaterial);
    if (many) finely();
    this.ties.castShadow = true;
    (this.owner.linkOf(this.anchors[0]) ?? this.owner.root).add(this.ties);
  }

  // Where every point ought to be: carried along by whatever each end is fixed to.
  aim() {
    const a = this.owner.inRoot(this.anchors[0]?.node ?? null), b = this.owner.inRoot(this.anchors[1]?.node ?? null, 1), same = this.anchors[0]?.node.parent === this.anchors[1]?.node.parent && !this.owner.apart;
    for (const piece of this.pieces) if (piece.loose) piece.rest.forEach((p, k) => piece.rope.goal[k].copy(p).applyMatrix4(piece.pinned[0] ? a : b));       // torn: it goes with the end it still has
    else piece.rest.forEach((p, k) => {
      const s = piece.from + ((piece.to - piece.from) * k) / (POINTS - 1), goal = piece.rope.goal[k];
      if (same) { goal.copy(p).applyMatrix4(a); return; }
      _v.copy(p).applyMatrix4(b); goal.copy(p).applyMatrix4(a).lerp(_v, smoothstep(0.08, 0.92, s));
    });
  }

  step(dt, gravity, floor, push) {
    this.aim();
    for (const piece of this.pieces) {
      if (dt > 0) piece.rope.step(dt, gravity, floor == null ? null : floor + this.od / 2000, piece.loose ? push?.(piece.rope) : null); else if (!piece.loose) piece.rope.reset();
      piece.cable.points.forEach((p, k) => p.copy(piece.rope.p[k]));
      piece.cable.frames();
      for (const extra of piece.extras) extra.follow();
    }
  }

  draw(k) {
    this.shown = k;
    for (const { cable, from, to } of this.pieces) { const end = clamp((k - from) / (to - from)); cable.uniforms.uSpan.value.y = Math.min(end, cable.till ?? 1); cable.mesh.visible = end > 0.002; }
    if (this.cover) { const { cable, from, to } = this.cover; cable.uniforms.uSpan.value.y = clamp(k, from, to); cable.mesh.visible = k > from + 0.01; }
    if (this.terminals[0]) this.terminals[0].visible = k > 0;
    if (this.terminals[1]) this.terminals[1].visible = k >= 1;
    if (this.ties) this.ties.visible = k >= 0.5;
  }

  uncover() { if (!this.cover) return; this.object.remove(this.cover.cable.mesh); this.cover.cable.dispose(); this.cover = null; }

  // Parts the wire at a place (mm, robot frame at rest) or in the middle.
  cut(at = null, charred = false) {
    const piece = this.pieces.find((p) => !p.loose);
    if (!piece) return;
    let s = 0.5;
    if (at) { const p = _v.fromArray(at).multiplyScalar(0.001); let best = Infinity; piece.rest.forEach((q, k) => { const d = q.distanceTo(p); if (d < best) { best = d; s = k / (POINTS - 1); } }); }
    s = clamp(s, 0.12, 0.88);
    const now = piece.rope.p.map((p) => p.clone());
    this.drop(piece); this.uncover();
    const pick = (from, to) => Array.from({ length: POINTS }, (_, k) => sampleLine(now, from + ((to - from) * k) / (POINTS - 1)));
    const a = this.addPiece(0, s, [true, false], pick(0, s), [this.style.bare[0], 5]), b = this.addPiece(s, 1, [false, true], pick(s, 1), [5, this.style.bare[1]]);
    if (charred) for (const p of [a, b]) p.cable.uniforms.uCharred.value = 0.85;
    this.kick([a, b]);
    this.owner.dirty = true;
  }

  // Pulls one end off: the end nearest to `at`. A plug comes away with the wire, a cracked solder joint leaves its solder behind.
  unplug(at = null, end = null) {
    const piece = this.pieces.find((p) => !p.loose);
    if (!piece) return;
    const p = at ? new Vector3().fromArray(at).multiplyScalar(0.001) : null, k = end ?? (p && p.distanceTo(this.rest[0]) < p.distanceTo(this.rest.at(-1)) ? 0 : 1), now = piece.rope.p.map((q) => q.clone());
    this.drop(piece); this.uncover();
    const solid = this.made[k].solid, next = this.addPiece(0, 1, [k !== 0, k !== 1], now, solid ? this.style.bare : k === 0 ? [4, this.style.bare[1]] : [this.style.bare[0], 4]);
    if (solid && this.terminals[k]) {
      const made = this.made[k]; let mesh = this.terminals[k]; mesh.removeFromParent();
      if (made.object) mesh = this.terminals[k] = made.object(true, this.owner.quality === 'low' ? 'middle' : 'near'); else { mesh.geometry.dispose(); mesh.geometry = geometryOf(made.skins); }
      this.object.add(mesh);
      const cable = next.cable, m = new Matrix4(), tip = k === 0 ? 0 : POINTS - 1, inward = k === 0 ? 1 : -1;
      next.extras.push({ follow: () => {
        const z = _a.subVectors(cable.points[tip + inward], cable.points[tip]).normalize(), x = _b.copy(cable.normals[tip]).addScaledVector(z, -cable.normals[tip].dot(z)).normalize(), y = _c.crossVectors(z, x);
        m.makeBasis(x, y, z).setPosition(cable.points[tip]); m.decompose(mesh.position, mesh.quaternion, mesh.scale);
      } });
    }
    this.kick([next]);
    this.owner.dirty = true;
  }

  kick(pieces) { for (const p of pieces) p.rope.last.forEach((q, k) => { if (p.rope.hold[k] === 0) q.add(_v.set(hash(this.id + k) - 0.5, hash(k + this.id) - 0.5, -hash(this.id)).multiplyScalar(0.006)); }); }

  // the free ends, for sparks
  tips() { return this.pieces.flatMap((p) => [p.pinned[0] ? null : p.rope.p[0], p.pinned[1] ? null : p.rope.p[POINTS - 1]]).filter(Boolean); }

  drop(piece) { if (this.ties?.parent === this.object) this.ties.count = 0; this.pieces.splice(this.pieces.indexOf(piece), 1); this.object.remove(piece.cable.mesh); piece.cable.dispose(); }

  dispose() { this.pieces.forEach((p) => p.cable.dispose()); this.cover?.cable.dispose(); for (const m of [...this.terminals, this.ties]) { m?.geometry?.dispose(); m?.removeFromParent(); } }
}
const _v = new Vector3(), _w = new Vector3(), _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _q = new Quaternion();

// Many times the same small thing, beads of a weld or ties round a hose: one shape, and where each of them is
function manyOf(geometry, places, material) {
  const mesh = new InstancedMesh(geometry, material, places.length);
  places.forEach((m, k) => mesh.setMatrixAt(k, m)); mesh.computeBoundingSphere();
  return mesh;
}

function sampleLine(points, s) {
  const f = clamp(s) * (points.length - 1), k = Math.min(points.length - 2, Math.floor(f));
  return new Vector3().lerpVectors(points[k], points[k + 1], f - k);
}

// ---------------------------------------------------------------------------------------------------------------

class Built {
  constructor(model, { quality = 'high', pool = null, slowly = false } = {}) {
    this.model = model; this.quality = quality; this.pool = pool;       // pool: for a machine that is made more than once (look/pool.js)
    this.group = this.root = new Group(); this.group.name = model.name ?? 'robot';
    this.smallMaterial = solidMaterial(null, { quality: 'low' });
    this.links = new Map(); this.items = new Map(); this.wires = new Map(); this.loops = [];
    this.spins = new Map(); this.states = []; this.byId = new Map(); this.free = new Set();
    this.dirty = true; this.apart = 0; this.time = 0;
    this.fine = new Fine(this.root);
    this.motors = []; this.struts = []; this.tethers = []; this.moved = []; this.beads = []; this.solids = new Solids(this);
    if (!slowly) for (const step of this.steps()) void step;
  }

  // Everything it consists of, one after the other. Whoever does not want to wait for all of it goes from one to the next (buildSlowly)
  *steps() {
    const { model, pool } = this;
    this.addLinks(); yield; yield* this.addItems(); this.addMotion(); yield; yield* this.addWires(); this.addLoops(); yield; yield* this.addWelds();
    this.bolts = model.bolts ?? []; for (const item of this.states) item.screwed = item.bolts.length; this.stands = true; if (pool) pool.open = false;
    const plain = this.group.updateMatrixWorld;
    this.group.updateMatrixWorld = (force) => { if (this.dirty) this.settle(); plain.call(this.group, force); };
  }

  addLinks() {
    const list = this.model.links?.length ? this.model.links : [{ id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0] }];
    const nodes = list.map((l) => { const node = new Group(); node.name = l.id; node.userData.link = l; this.links.set(l.id, node); return node; });
    this.linkNodes = nodes; this.linkList = list;
    list.forEach((l, k) => (nodes[l.parent] && l.parent !== k ? nodes[l.parent] : this.root).add(nodes[k]));
  }

  *addItems() {
    for (const spec of this.model.items ?? []) {
      if (!spec.mesh) continue;
      const item = new Item(spec, this);
      this.states.push(item); this.byId.set(spec.id, item); this.items.set(spec.id, item.node);
      (this.linkNodes[spec.link] ?? this.root).add(item.node); yield;
    }
    for (const b of this.model.bolts ?? []) this.byId.get(b.item)?.bolts.push(b);
    for (const item of this.states) { item.build(); item.label = item.suit ? null : labelFor(item); if (item.label) item.node.add(item.label.mesh); yield; }
  }

  // Shafts, pinions, rams, springs and ropes follow the links they move, as the model says. Tapes from before it said so: a motor whose
  // shaft stands on the axis of a spinning link turns with it, a ram reaches for the nearest other link.
  addMotion() {
    const told = readDrives(this), p = new Vector3();
    if (!told) for (const item of this.states) {
      if (item.mover?.moves === 'spin' && this.linkList[item.spec.link]?.type !== 'spin') {
        for (const link of this.linkList) {
          if (link.type !== 'spin') continue;
          const axis = new Vector3().fromArray(link.axis ?? [0, 1, 0]).normalize(); p.copy(item.mover.middle).sub(_c.fromArray(link.at)); const along = p.dot(axis);
          if (p.addScaledVector(axis, -along).length() < 2.5 && Math.abs(along) < 260) { this.motors.push({ item, link, axis, ratio: 1 }); break; }
        }
      }
      const strut = Strut.of(this, item); if (strut) this.struts.push(strut);
    }
    for (const pin of this.model.pins ?? []) { if (!pin.at) continue; if (pin.type !== 'rope') { if (pin.type !== 'slide') pinFor(this, pin); } else if (!told || !this.model.ropes) this.tethers.push(new Tether(this, pin)); }
  }

  linkMatrix(k, slot = 0) { return this.inRoot(this.linkNodes[k] ?? null, slot); }

  *addWires() {
    for (const spec of this.model.wires ?? []) {
      if (!(spec.path?.length > 1)) continue;
      const wire = new Wire(spec, this);
      this.wires.set(spec.id, wire); this.root.add(wire.object); yield;
    }
  }

  addLoops() {
    for (const loop of this.model.loops ?? []) {
      if (!(loop.path?.length > 2)) continue;
      const driver = this.byId.get(loop.driver), driven = this.byId.get(loop.driven), made = makeLoop(loop, [loop.use, loop.loop, driver?.spec.use, driven?.spec.use, driver?.id], [driver?.spec.part, driven?.spec.part]);
      const link = this.linkList[driven?.spec.link ?? -1], parent = this.linkNodes[link?.parent] ?? this.linkNodes[0] ?? this.root;
      const axis = new Vector3().fromArray(link?.axis ?? [0, 1, 0]).normalize(), entry = { made, object: made.object, drive: loop.drive, spec: loop, driver, driven, link, axis, radius: 0, small: 0, sign: 1, broken: false };
      if (link) Object.assign(entry, reach(loop.path, link.at, axis));
      if (driver) {
        entry.small = reach(loop.path, driver.frame.origin.toArray(), axis).radius;       // the motor that turns it stands on the same line
        const c = driver.frame.origin, from = this.model.drives?.find((d) => d.id === loop.drive)?.from; entry.motor = this.byId.get(from) ?? this.states.find((i) => i.mover?.moves === 'spin' && i !== driver && (_a.copy(i.mover.middle).sub(c), _a.addScaledVector(axis, -_a.dot(axis)).length() < 2.5 && i.mover.middle.distanceTo(c) < 220)) ?? null;
      }
      if (made.radii) Object.assign(entry, made.radii);     // so that the wheels turn exactly as far as the belt runs, tooth in groove
      parent.add(made.object);
      this.loops.push(entry);
    }
  }

  *addWelds() {
    for (const [nth, weld] of (this.model.welds ?? []).entries()) {
      yield; if (!(weld.path?.length > 1)) continue;
      if (weld.run) { this.stitches(weld); continue; }
      const mesh = new Mesh(shapeOf(this.pool, `weld ${nth}`, () => this.seam(weld)), this.smallMaterial); mesh.receiveShadow = true; mesh.userData.weld = weld;
      (this.items.get(weld.item) ?? this.root).add(mesh); this.beads.push(mesh);
    }
  }

  seam(weld) {
    const { points, length } = resample(weld.path, 160), step = 1.5, n = Math.max(2, Math.min(150, Math.floor(length / step))), skins = [], bead = skinOf(new SphereGeometry(2.3, 8, 5).scale(1, 1, 0.45), raw('steel-stainless'));
    for (let k = 0; k <= n; k++) { const p = sampleLine(points, k / n), q = sampleLine(points, Math.min(1, k / n + 0.02)), d = q.sub(p).lengthSq() > 0 ? q.normalize().toArray() : [1, 0, 0]; skins.push(moved(bead, placing(p.toArray(), [d[0], d[1], d[2] + 0.35]))); }
    return geometryOf(skins);
  }

  // A heavy machine: as much bead as was paid for (`run`, mm), in runs of about 45 mm along the seam, and painted over like the plate it is on
  stitches(weld) {
    const { points, length } = resample(weld.path, 160), run = Math.min(weld.run, length), whole = run > 0.9 * length, item = this.byId.get(weld.item), r = Math.min(5, Math.max(2.3, 0.7 * (weld.throat ?? 3)));
    const many = whole ? 1 : Math.max(2, Math.round(run / 45)), each = whole ? length : run / many, beads = Math.max(2, Math.min(Math.ceil(150 / many), Math.round(each / (0.75 * r)))), places = [];
    const [bead, ...plainer] = shapeOf(this.pool, `bead ${r} ${item ? `${lookIndex(item.spec.look)} ${item.tint} ${item.mode}` : ''}`, () => [[8, 5], [6, 3], [4, 2]].map(([a, b]) => geometryOf(skinOf(new SphereGeometry(r, a, b).scale(1, 1, 0.5), item ? { look: lookIndex(item.spec.look), colour: item.tint, paint: item.mode, bevel: false } : raw('steel-stainless')))));
    for (let m = 0; m < many; m++) for (let k = 0; k <= beads; k++) {
      const s = ((m + 0.5) * length) / many + (k / beads - 0.5) * each, p = sampleLine(points, s / length), q = sampleLine(points, Math.min(1, s / length + 0.02)), d = q.sub(p).lengthSq() > 0 ? q.normalize().toArray() : [1, 0, 0];
      places.push(placing(p.toArray(), [d[0], d[1], d[2] + 0.35]));
    }
    const mesh = manyOf(bead, places, this.smallMaterial); mesh.receiveShadow = true; mesh.userData.weld = weld;
    this.fine.add(mesh, 0.002 * r, plainer);
    (this.items.get(weld.item) ?? this.root).add(mesh);
  }

  itemAt(p) {                                               // the smallest thing whose box this point (mm) is in or next to
    let best = null, size = Infinity;
    for (const grow of [2, 12]) {
      for (const item of this.states) {
        const { min, max } = item.frame;
        if (p[0] < min.x - grow || p[0] > max.x + grow || p[1] < min.y - grow || p[1] > max.y + grow || p[2] < min.z - grow || p[2] > max.z + grow) continue;
        const v = (max.x - min.x + 4) * (max.y - min.y + 4) * (max.z - min.z + 4) * (item.spec.kind === 'part' ? 5 : 1);
        if (v < size) { size = v; best = item; }
      }
      if (best) return best;
    }
    return null;
  }

  linkOf(item) { return item ? this.linkNodes[item.spec.link] ?? null : null; }

  inRoot(node, slot = 0) {                                  // matrix that takes the robot frame at rest to where this thing is now, in the group's frame
    const out = _place[slot].identity();
    for (let n = node ?? this.linkNodes[0]; n && n !== this.root; n = n.parent) { n.updateMatrix(); out.premultiply(n.matrix); }
    return out;
  }

  // --- moving -------------------------------------------------------------------------------------------------

  setPose(id, position, quaternion) {
    const node = this.links.get(id);
    if (!node) return;
    if (!this.free.has(id)) { this.free.add(id); this.root.add(node); }
    if (Array.isArray(position)) { node.position.fromArray(position); node.quaternion.fromArray(quaternion); } else { node.position.copy(position); node.quaternion.copy(quaternion); }
    this.dirty = true;
  }

  // The same for something that stays on its joint: its place within the link that carries it, as the tape has it at rest = none
  setLocal(id, position, quaternion) {
    const node = this.links.get(id); if (!node) return;
    node.position.copy(position); node.quaternion.copy(quaternion); this.dirty = true;
  }

  setAngle(id, value) {
    const node = this.links.get(id), link = node?.userData.link;
    if (!link) return;
    const axis = _a.fromArray(link.axis ?? [0, 1, 0]).normalize();
    if (link.type === 'slide') node.position.copy(axis).multiplyScalar(value / 1000); else this.rotate(node, link, axis, (value * Math.PI) / 180);
    this.dirty = true;
  }

  rotate(node, link, axis, angle) {
    const at = _b.fromArray(link.at ?? [0, 0, 0]).multiplyScalar(0.001);
    node.quaternion.setFromAxisAngle(axis, angle);
    node.position.copy(at).applyQuaternion(node.quaternion).negate().add(at);
  }

  setSpin(id, angle, speed = 0, shutter = 1 / 120) {
    const node = this.links.get(id), link = node?.userData.link;
    if (!link) return;
    this.rotate(node, link, _a.fromArray(link.axis ?? [0, 1, 0]).normalize(), angle);
    const turned = Math.abs(speed) * shutter, axis = link.axis ?? [0, 1, 0];
    this.smear(id, node, link.at, axis, () => this.states.filter((i) => i.node.parent === node), turned);
    if (this.ridersOf(id).length) this.smear('with ' + id, node, link.at, axis, () => this.riding(id), turned);
    this.run(link, angle, speed, shutter); this.dirty = true;
  }

  // What hangs on a spinning link by a hinge or a slide goes round with it: the beaters on a rotor's arms. They blur with it, in a haze of their own,
  // because they do not keep still in it. A leg on a crank (a pin holds it) goes round without turning and is left alone, and so is what has a spin of its own.
  ridersOf(id) {
    let list = (this.riders ??= new Map()).get(id); if (list) return list;
    const { linkList: links } = this, me = links.findIndex((l) => l.id === id), pinned = new Set((this.model.pins ?? []).filter((p) => p.type !== 'rope').flatMap((p) => [p.a, p.b]));
    const carrier = (k) => { for (let far = 0; k > 0 && k !== me && far < links.length && ['hinge', 'slide'].includes(links[k].type) && !pinned.has(k); far++) k = links[k].parent; return k; };
    list = links.filter((l, k) => k !== me && carrier(k) === me);
    this.riders.set(id, list); return list;
  }

  // … as far as it is still on it
  riding(id) { const me = this.links.get(id), nodes = new Set(this.ridersOf(id).map((l) => this.links.get(l.id)).filter((n) => this.placeIn(n, me))); return this.states.filter((i) => nodes.has(i.node.parent)); }

  // Matrix that takes something from a node to one that carries it, or null when it does not
  placeIn(node, carrier) {
    const out = new Matrix4(); for (let n = node; n !== carrier; n = n.parent) { if (!n || n === this.root) return null; n.updateMatrix(); out.premultiply(n.matrix); } return out;
  }

  // Everything between the motor and a link that has turned by `angle`: belts, pulleys, pinions, shafts
  run(link, angle, speed, shutter) {
    for (const loop of this.loops) {
      if (loop.broken || loop.link !== link) continue;
      const shift = angle * loop.radius * loop.sign;
      loop.made.run(shift, speed * loop.radius, shutter);
      const fast = [(shift * loop.sign) / (loop.small || 0.01), (speed * loop.radius) / (loop.small || 0.01)];
      if (loop.driver) this.turnItem(loop.driver, loop.axis, ...fast, shutter);
      if (loop.motor) this.turnShaft(loop.motor, loop.axis, ...fast, shutter);
    }
    for (const m of this.motors) if (m.link === link) { if (m.pinion) this.turnItem(m.pinion, m.axis, angle * m.ratio, speed * m.ratio, shutter); if (m.item) this.turnShaft(m.item, m.axis, angle * m.ratio, speed * m.ratio, shutter, m.half); }
  }

  // Arms on hinges and things that slide have no angle of their own on the tape: it is read off the way they stand
  swing(dt) {
    for (const m of this.moved) { const was = m.angle, now = turned(this, m); if (Math.abs(now - was) < 1e-6 && !m.speed) continue; m.angle = now; m.speed = dt > 0 ? (now - was) / dt : 0; this.run(m.link, now, m.speed, 1 / 120); }
  }

  turnItem(item, axis, angle, speed, shutter) {             // a pulley on a motor's shaft: turns round its own middle
    if (item.spec.on == null && this.linkList[item.spec.link]?.type === 'spin') return;
    item.turn.setFromAxisAngle(axis, angle % (Math.PI * 2)); item.place();
    this.smear('on ' + item.id, item.node.parent, item.frame.origin.toArray(), axis.toArray(), () => [item], Math.abs(speed) * shutter);
  }

  turnShaft(item, axis, angle, speed, shutter, half) {      // the bell and shaft of a motor, inside a body that stands still. half: which piece of a clutch
    const m = half ? item.movers.find((x) => x.moves === half) : item.mover; if (!m || item.gone) return;
    m.node.quaternion.setFromAxisAngle(axis, angle % (Math.PI * 2)); _b.copy(m.middle).multiplyScalar(0.001); m.node.position.copy(_b).applyQuaternion(m.node.quaternion).negate().add(_b);
    this.smear('on ' + m.id, item.node, m.middle.toArray(), axis.toArray(), () => [m], Math.abs(speed) * shutter);
  }

  smear(key, node, at, axis, things, turned) {
    let spin = this.spins.get(key);
    const strength = smoothstep(0.30, 1.5, turned);
    if (!spin) this.spins.set(key, (spin = { key, node, at, axis, things, stale: true, haze: null, strength: 0, rides: key.startsWith('with '), age: 0 }));
    if (strength === 0 && spin.strength === 0) return;
    if (strength > 0 && spin.rides && !spin.stale && ++spin.age > 12 && this.hasSwung(spin)) spin.stale = true;
    if (strength > 0 && spin.stale) this.sweep(spin);
    spin.strength = strength;
    spin.haze?.set(strength);
    for (const item of spin.on ?? []) if (!item.clear) { item.u.uBlur.value = strength; item.node.material.transparent = strength > 0; item.node.renderOrder = strength > 0 ? 1 : 0; const m = this.along(item); if (m) m.u.uBlur.value = strength; item.suit?.fade(strength); this.seams(item, spin, strength); }       // over what stands still
  }

  // A weld is a mesh of its own on its item. One that runs round the axle looks the same at any speed; any other goes round with the rest and is not seen
  seams(item, spin, strength) {
    for (const mesh of this.beads) {
      if (mesh.userData.weld.item !== item.id) continue;
      mesh.geometry.boundingSphere ?? mesh.geometry.computeBoundingSphere(); _a.copy(mesh.geometry.boundingSphere.center).applyMatrix4(mesh.matrix).applyMatrix4(item.node.matrix).multiplyScalar(1000).sub(_b.fromArray(spin.at)); _b.fromArray(spin.axis).normalize();
      mesh.visible = strength < 0.5 || _a.addScaledVector(_b, -_a.dot(_b)).length() < 3;
    }
  }

  // Beaters lag behind while the rotor speeds up and are thrown back by a blow: the ring they fill is another one then
  hasSwung(spin) { for (const [node, was] of spin.stood) { const now = this.placeIn(node, spin.node); if (!now) return true; _q.setFromRotationMatrix(now); if (Math.abs(_q.dot(was)) < 0.9976) return true; } return false; }        // 8 degrees

  sweep(spin) {
    spin.stale = false; spin.age = 0;
    const list = spin.things(), stands = new Map();           // where the links stand that ride on it: node → matrix (m)
    if (spin.rides) for (const i of list) if (!stands.has(i.node.parent)) stands.set(i.node.parent, this.placeIn(i.node.parent, spin.node));
    spin.stood = new Map([...stands].map(([node, m]) => [node, new Quaternion().setFromRotationMatrix(m)]));
    for (const item of spin.on ?? []) if (!list.includes(item)) { item.u.uBlur.value = 0; item.node.material.transparent = false; item.node.renderOrder = 0; if (item.mover) item.mover.u.uBlur.value = 0; item.suit?.fade(0); this.seams(item, spin, 0); }        // it is not on it any more
    spin.haze?.mesh.removeFromParent(); spin.haze?.dispose(); spin.haze = null; spin.on = [];
    if (!list.length) return;
    const sweep = sweepOf(list.map((i) => { const c = new Color(flatColour(i.spec)), m = stands.get(i.node.parent); return { v: m ? placed(i.raw.v, m) : i.raw.v, i: i.raw.i, colour: [c.r, c.g, c.b], metal: isMetal(i.spec.look) && i.mode !== PAINT.painted ? 1 : 0 }; }), spin.at, spin.axis);
    if (!sweep) return;
    if (sweep.visible) {
      spin.haze = new Haze(sweep, spin.at, spin.axis);
      (spin.key.startsWith('on ') ? spin.node : spin.node.parent ?? this.root).add(spin.haze.mesh); spin.haze.mesh.layers.set(0);
    }
    spin.on = list;
    for (const item of list) for (const own of [item, this.along(item)]) {
      if (!own) continue; const { u } = own, back = stands.get(item.node.parent)?.clone().invert();       // the axis as this item sees it
      u.uSweep.value = sweep.there; u.uSpinAt.value.fromArray(spin.at).multiplyScalar(0.001); u.uSpinAxis.value.fromArray(spin.axis).normalize();
      if (back) { u.uSpinAt.value.applyMatrix4(back); u.uSpinAxis.value.transformDirection(back); }
      u.uSweepBox.value.set(sweep.far, sweep.low, sweep.deep);
    }
  }

  // The piece of an item that could move by itself, when it does not: the whole pulley turns, and the piece that is marked as turning with it
  along(item) { const m = item.mover; return m && !this.spins.has('on ' + m.id) ? m : null; }

  prepare() {                                               // work out everything that would otherwise cost a moment during the show
    this.linkList.forEach((l, k) => { if (l.type === 'spin') { const node = this.linkNodes[k]; this.setSpin(l.id, 0, 400); this.setSpin(l.id, 0, 0); node.updateMatrix(); } });
    return this;
  }

  explode(k) {
    this.apart = k;
    const mid = new Vector3().fromArray(this.model.com ?? [0, 0, 40]).multiplyScalar(0.001);
    for (const item of this.states) item.away.copy(item.centre).sub(mid).multiply(_v.set(0.9, 1.1, 1.6)).multiplyScalar(k), item.place();
    this.dirty = true;
  }

  // --- time ---------------------------------------------------------------------------------------------------

  settle() {
    this.dirty = false; this.swing(0);
    for (const s of this.struts) s.settle();
    for (const wire of this.wires.values()) wire.step(0);
    for (const t of this.tethers) t.step(0);
  }

  // gravity in the group's own frame. floor: height of the floor there, or null
  // others: more machines whose parts loose wires must not go through (their groups stand in the same frame as this one)
  update(dt, { gravity = _down, floor = null, others = [] } = {}) {
    this.time += dt; this.dirty = false; this.solids.fresh();
    const solids = [this.solids, ...others.map((o) => o.solids)], push = (rope) => Solids.around(rope, solids), slow = Math.min(dt, 0.05); this.swing(dt);
    if (this.unsettled) { this.unsettled = false; for (const wire of this.wires.values()) { wire.aim(); for (const p of wire.pieces) if (p.loose) for (let k = 0; k < 45; k++) p.rope.step(1 / 60, gravity, floor, push(p.rope)); } }
    for (const s of this.struts) s.settle();
    for (const t of this.tethers) t.step(slow, gravity, floor);
    for (const wire of this.wires.values()) wire.step(slow, gravity, floor, push);
    for (const item of this.states) if (item.hot > 0) { item.hot = Math.max(0, item.hot - dt * 1.1); item.u.uHot.value = item.hot; }
  }

  // After a jump in time: everything is laid where it belongs, and at the next picture torn wires get the time to fall
  calm() { this.worn?.calm(); for (const t of this.tethers) t.step(0); for (const wire of this.wires.values()) { wire.aim(); for (const p of wire.pieces) p.rope.reset(); } this.unsettled = true; }

  // --- damage ------------------------------------------------------------------------------------------------

  // `worn` is what it is dressed in (client/fun/box.js): it goes along with whatever happens to the item it sits on
  updateMesh(id, mesh) {
    const item = this.byId.get(id);
    if (!item) return;
    item.update(mesh);
    for (const spin of this.spins.values()) if (spin.on?.includes(item)) spin.stale = true;
    for (const lost of this.worn?.follow(id) ?? []) this.worn.fall(lost, { velocity: new Vector3(0, 0, 1.2) });
  }

  showBolts(id, on) { const item = this.byId.get(id); if (item && item.boltsShown !== on) { item.boltsShown = on; item.build(); } }

  mark(id, point, dir, J) { this.byId.get(id)?.mark(point, dir, J); }

  burn(id, k) { const item = this.byId.get(id); if (item) item.u.uBurnt.value = k; }

  // An item comes in two: `mesh` goes with `node`, `left` is what stays.
  split(id, mesh, node, left, cold = false) {
    const item = this.byId.get(id);
    if (!item || !mesh) return null;
    const piece = new Item({ ...item.spec, id: `${id} (piece ${this.states.length})`, mesh, kind: item.spec.kind }, this);
    piece.seed = item.seed; piece.frame = item.frame; piece.u.uFrame.value.copy(item.u.uFrame.value); piece.u.uOrigin.value.copy(item.u.uOrigin.value); piece.u.uSeed.value.copy(item.u.uSeed.value); piece.u.uDims.value.copy(item.u.uDims.value); piece.u.uRound.value = item.u.uRound.value;
    piece.bolts = item.bolts.filter((b) => seated(piece.raw, b)); piece.gone = true; piece.whole = item.whole; piece.suit?.cut(piece.whole, piece.raw);
    piece.build(); node.add(piece.node); this.states.push(piece); this.byId.set(piece.id, piece);
    if (left) this.updateMesh(id, left);
    if (cold) item.hot = item.u.uHot.value = 0; else if (isMetal(item.spec.look)) piece.hot = 1;
    return piece;
  }

  // `carried`: numbers of links that go as a whole (a rotor still turning in its bearings)
  detach(ids, node, carried = new Set()) {                  // their screws are gone: returns where the heads were (mm, robot frame) so that they can fly
    const lost = [];
    for (const item of this.states) {
      const goes = ids.includes(item.id), stay = item.bolts.filter((b) => ids.includes(b.item) === ids.includes(b.to));
      if (stay.length !== item.bolts.length) { lost.push(...item.bolts.filter((b) => !stay.includes(b))); item.bolts = stay; if (item.boltsShown) item.build(); }
      if (goes) { if (node && !carried.has(item.spec.link)) { node.add(item.node); item.u.uBlur.value = 0; for (const m of item.movers) m.u.uBlur.value = 0; } item.gone = true; }
    }
    for (const spin of this.spins.values()) if (spin.on?.some((i) => ids.includes(i.id) && !carried.has(i.spec.link))) { spin.stale = true; for (const i of spin.on) { i.u.uBlur.value = 0; if (i.mover) i.mover.u.uBlur.value = 0; } }
    for (const loop of this.loops) if (!loop.broken && [loop.driver, loop.driven].some((i) => i && ids.includes(i.id))) this.breakLoop(loop.drive);
    this.solids.forget(); this.dirty = true;
    return lost;
  }

  breakLoop(drive) {
    const loop = this.loops.find((l) => l.drive === drive && !l.broken);
    if (!loop) return null;
    loop.broken = true; loop.object.removeFromParent();
    return loop;
  }

  breakRope(id) { const rope = this.tethers.find((t) => t.pin.id === id && !t.parted); rope?.part(); return rope ?? null; }

  dropWire(id, at, why) {
    const wire = this.wires.get(id);
    if (!wire) return null;
    if (why === 'cut' || why === 'melted') wire.cut(at, why === 'melted'); else wire.unplug(at);
    return wire;
  }

  dispose() {
    this.worn?.dispose(); for (const i of this.states) i.dispose(); for (const w of this.wires.values()) w.dispose(); for (const l of this.loops) l.made.dispose(); for (const t of this.tethers) t.dispose(); for (const s of this.spins.values()) s.haze?.dispose(); for (const b of this.beads) b.geometry.dispose();
    this.fine.dispose(); this.smallMaterial.dispose(); this.group.removeFromParent();
  }
}
const _place = [new Matrix4(), new Matrix4()], _down = new Vector3(0, 0, -9.81);

function placed(v, m) {                                     // points (mm) somewhere else, m in metres
  const out = new Float32Array(v.length), e = m.elements;
  for (let k = 0; k < v.length; k += 3) for (let c = 0; c < 3; c++) out[k + c] = e[c] * v[k] + e[4 + c] * v[k + 1] + e[8 + c] * v[k + 2] + e[12 + c] * 1000;
  return out;
}

function reach(path, at, axis) {                            // radius (m) at which a loop runs round an axis, and which way it goes there
  let radius = Infinity, sign = 1;
  for (let k = 0; k < path.length; k++) {
    const d = new Vector3().fromArray(path[k]).sub(_c.fromArray(at)); d.addScaledVector(axis, -d.dot(axis));
    const r = d.length();
    if (r >= radius) continue;
    radius = r;
    const way = new Vector3().fromArray(path[(k + 1) % path.length]).sub(_c.fromArray(path[k]));
    sign = Math.sign(new Vector3().crossVectors(axis, d).dot(way)) || 1;
  }
  return { radius: radius / 1000, sign };
}

export function buildModel(model, options) { return new Built(model, options); }
// The same, a few milliseconds at a time, so that the picture goes on meanwhile. on(): false: nobody wants it any more → null
/** The same as a generator, for whoever says himself how much of it goes into a picture. It yields the machine as far as it is, and returns it */
export function* buildSteps(model, options) { const built = new Built(model, { ...options, slowly: true }); yield built; for (const step of built.steps()) { void step; yield built; } return built; }

export async function buildSlowly(model, options, { slice = 10, on = () => true } = {}) {
  const built = new Built(model, { ...options, slowly: true }); let from = performance.now();
  for (const step of built.steps()) { void step; if (performance.now() - from > slice) { await new Promise((go) => setTimeout(go)); if (!on()) { built.dispose(); return null; } from = performance.now(); } }
  return built;
}

// ---------------------------------------------------------------------------------------------------------------
// Light

const glow = (colour, power) => new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) });

// A bright workshop seen in reflections: long soft boxes overhead, a window, dark gaps between them. Bare metal looks like metal because of what it mirrors.
function studioRoom(mood) {
  const room = new Scene(), add = (w, d, h, x, y, z, material) => { const m = new Mesh(new BoxGeometry(w, d, h), material); m.position.set(x, y, z); room.add(m); return m; };
  const box = mood === 'box', wall = new Mesh(new BoxGeometry(24, 24, 11), new MeshBasicMaterial({ color: box ? '#0c0d12' : '#2c2f36', side: BackSide }));
  wall.position.z = 4.4; room.add(wall);
  add(24, 24, 0.1, 0, 0, -1, glow(box ? '#5a5d64' : '#8a8883', box ? 0.8 : 1.15));
  if (box) {
    for (const x of [-4.2, -1.4, 1.4, 4.2]) for (const y of [-3.4, 0, 3.4]) add(1.5, 0.55, 0.1, x, y, 7.4, glow('#fff6e8', 15));
    for (const [x, y] of [[-10, 0], [10, 0], [0, -10], [0, 10]]) add(x ? 0.1 : 15, x ? 15 : 0.1, 0.5, x, y, 5.2, glow('#93a8ff', 0.9));
    for (const [x, y] of [[-10.5, -9], [10.5, 9], [-10.5, 9], [10.5, -9]]) add(0.8, 0.8, 1.6, x, y, 6.2, glow('#dfe6ff', 9));
    add(22, 0.1, 1.7, 0, 11, 1.4, glow('#1d2030', 0.8)); add(22, 0.1, 1.7, 0, -11, 1.4, glow('#1d2030', 0.8));
  } else {
    for (const x of [-5.4, 0, 5.4]) add(0.7, 13, 0.1, x, 0, 8.4, glow('#fffaf2', 10));
    add(0.1, 8, 3.6, 11.6, 2, 4.4, glow('#cfe0ff', 3.6)); add(6, 0.1, 2.0, -4, -11.6, 4.6, glow('#ffe9cc', 1.8));
    add(24, 0.2, 0.5, 0, 11.5, 3, glow('#23297a', 0.8)); add(0.2, 24, 1.2, -11.6, 0, 1.0, glow('#17181c', 1));
  }
  return room;
}

const PLACES = { bench: { key: [2.6, -2.2, 4.6], span: 1.6, power: 2.4, sky: 0.85 }, box: { key: [1.6, -2.4, 7.5], span: 5.4, power: 4.2, sky: 1.15 } };

// Sets the environment every metal needs and one key light with a shadow. Options: mood 'bench' | 'box', up 'z' | 'y', target, span (m of shadow).
export function studioLight(renderer, scene, { mood = 'bench', up = 'z', span, target = [0, 0, 0], shadow = 2048 } = {}) {
  const place = PLACES[mood] ?? PLACES.bench, pmrem = new PMREMGenerator(renderer), room = studioRoom(mood);
  const environment = pmrem.fromScene(room, 0.012, 0.1, 60, { size: 512, position: new Vector3(0, 0, 0.6) });
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  pmrem.dispose();
  scene.environment = environment.texture; scene.environmentIntensity = place.sky;
  if (up === 'y') scene.environmentRotation?.set(-Math.PI / 2, 0, 0);
  const key = new DirectionalLight('#fff3e2', place.power), rim = new DirectionalLight('#b9c8ff', place.power * 0.32), wide = span ?? place.span, set = (light, [x, y, z]) => (up === 'y' ? light.position.set(x, z, -y) : light.position.set(x, y, z)).add(_v.fromArray(target));
  set(key, place.key); set(rim, [-place.key[0] * 1.4, -place.key[1] * 1.3, place.key[2] * 0.55]);
  key.target.position.fromArray(target); rim.target.position.fromArray(target);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide, near: 0.2, far: place.key[2] * 2.6 });
  key.shadow.mapSize.set(shadow, shadow); key.shadow.bias = -0.00012; key.shadow.normalBias = wide / shadow * 1.6; key.shadow.radius = 2.4;
  scene.add(key, key.target, rim, rim.target);
  return { key, rim, environment, dispose() { environment.dispose(); key.shadow.dispose?.(); for (const o of [key, key.target, rim, rim.target]) o.removeFromParent(); scene.environment = null; } };
}
