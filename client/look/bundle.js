// A machine is hundreds of parts, and the graphics card is asked for each of them, in the picture, in its shadow and in the floor. But most of them are
// stiff and whole most of the time. Those are drawn at one go here: their surfaces lie in one piece of memory of the card, where each of them is and what
// has happened to its skin stands in a table, and one call draws them all. It is the same shader text as for one part alone (surface.js, parts/stuff.js,
// wires.js); only where it asks for a number of the part it looks into the table. So nobody sees which way a part was drawn.
//
//   const bundle = new Bundle(renderer, { bends })     bends() → what bends the parts of this machine (Formed.slots() of client/big), or nothing
//   await bundle.fill(built)                           takes in a whole machine (look.js), a few ms at a time. What it takes is no longer drawn by itself
//   bundle.wear(built)                                 another copy of the same machine, or the first one again (they share their surfaces: pool.js)
//   bundle.look(alone)                                 before every picture, when all matrices are up to date. alone: one of each kind is drawn by itself (warm up)
//   bundle.dispose()
//
// A part that bends, tears or is cut gets a stretch of that memory for itself, where its new triangles go, and stays in. By itself is drawn what turns too fast to
// be seen, what is looked at so closely that its model has a finer level, and what finds no room. What comes off as a whole stays in: the table says where it lies.
import { BatchedMesh, DataTexture, FloatType, GLBufferAttribute, MeshDepthMaterial, MeshPhysicalMaterial, NearestFilter, RGBADepthPacking, RGBAFormat, Sphere, Vector3 } from 'three';
import { HITS, solidMaterial } from './surface.js';
import { ownMaterial } from '../parts/stuff.js';
import { bendable, bendableDepth } from '../big/metal.js';
import { Many } from './many.js';

export const PACKED = 9;                                     // the layer of what is drawn here and not by itself: no camera has it, but a ray can ask for it
export const MASK = 1 << PACKED;
const WIDE = 1024, SLICE = 8;            // texels across the table, ms of work at a time
const AT_ONCE = 150000;                                      // corners that go to the card in one picture
const breathe = () => new Promise((go) => setTimeout(go));

// ---------------------------------------------------------------------------------------------------------------
// The table: what a part's own uniforms are, as texels

const HIT = 13, WAY = HIT + HITS, PLACE = WAY + HITS;        // where in a row the hits begin, their directions, the place of a display model
const skinRow = (put, u) => {
  const f = u.uFrame.value.elements, o = u.uOrigin.value;
  put(0, f[0], f[1], f[2], o.x); put(1, f[3], f[4], f[5], o.y); put(2, f[6], f[7], f[8], o.z);
  if (u.uSeed) { const s = u.uSeed.value, d = u.uDims.value; put(3, s.x, s.y, s.z, u.uRound.value); put(4, d.x, d.y, u.uWear.value, u.uGloss.value); }
  const hits = u.uHitCount.value, worn = u.uWorn.value; put(5, u.uHot?.value ?? 0, u.uBurnt.value, hits, worn); const w = u.uDirt.value; put(6, w.x, w.y, w.z, w.w);
  if (worn > 0) for (let k = 0; k < 6; k++) { const t = u.uTile.value[k]; put(7 + k, t.x, t.y, t.z, t.w); }
  for (let k = 0; k < hits; k++) { const h = u.uHits.value[k], d = u.uHitDir.value[k]; put(HIT + k, h.x, h.y, h.z, h.w); put(WAY + k, d.x, d.y, d.z, d.w); }
  if (u.uPlace) { const m = u.uPlace.value.elements; for (let k = 0; k < 3; k++) put(PLACE + k, m[k], m[4 + k], m[8 + k], m[12 + k]); }
};
const SKIN = `vec4 bA = itemAt(0), bB = itemAt(1), bC = itemAt(2); uFrame = mat3(bA.xyz, bB.xyz, bC.xyz); uOrigin = vec3(bA.w, bB.w, bC.w);`;
const DONE = `vec4 bF = itemAt(5); uBurnt = bF.y; uHitCount = int(bF.z + 0.5); uWorn = bF.w; uDirt = itemAt(6);`;
const PLACED = `vec4 bP = itemAt(${PLACE}), bQ = itemAt(${PLACE + 1}), bR = itemAt(${PLACE + 2}); uPlace = mat4(bP.x, bQ.x, bR.x, 0.0, bP.y, bQ.y, bR.y, 0.0, bP.z, bQ.z, bR.z, 0.0, bP.w, bQ.w, bR.w, 1.0);`;
const TURN = `{ int size = textureSize(batchingTexture, 0).x, j = bItem * 4; ivec2 at = ivec2(j % size, j / size); bNormal = normalMatrix * mat3(texelFetch(batchingTexture, at, 0).xyz, texelFetch(batchingTexture, at + ivec2(1, 0), 0).xyz, texelFetch(batchingTexture, at + ivec2(2, 0), 0).xyz); }`;
const LISTS = [['uTile', 7, ''], ['uHits', HIT, ''], ['uHitDir', WAY, '']];

const KINDS = {
  solid: {
    size: 32, row: skinRow, lists: LISTS, turns: true,
    vertex: ['mat3 uFrame; vec3 uOrigin, uSeed; const float uTyre = 0.0;', SKIN],
    fragment: ['mat3 uFrame; vec3 uOrigin, uSeed; vec2 uDims; float uRound, uWear, uHot, uBurnt, uGloss, uWorn; int uHitCount; vec4 uDirt; const float uBlur = 0.0;',
      `${SKIN} ${DONE} uHot = bF.x; vec4 bD = itemAt(3), bE = itemAt(4); uSeed = bD.xyz; uRound = bD.w; uDims = bE.xy; uWear = bE.z; uGloss = bE.w;`],
    fix: (v) => swap(v, 'mat3 bend = normalMatrix;', 'mat3 bend = normalMatrix * mat3(batchingMatrix);'),
  },
  own: {
    size: 32, row: skinRow, lists: LISTS, turns: true,
    vertex: ['mat4 uPlace; const float uTyre = 0.0;', PLACED],
    fragment: ['mat3 uFrame; vec3 uOrigin; float uBurnt, uWorn; int uHitCount; vec4 uDirt; mat4 uPlace; const float uBlur = 0.0, uCutOn = 0.0;', `${SKIN} ${DONE} ${PLACED}`],
    fix: (v) => swap(v, ' vTp += fract(batchingMatrix[3].xyz * 7.31) * 60.0;', ''),
  },
  // the paint job over a part (fun/coat.js): its colours are its own, the marks are those of the part
  coat: {
    size: 32, lists: LISTS,
    row: (put, u) => {
      const f = u.uFrame.value.elements, o = u.uOrigin.value, a = u.one, b = u.uTwo.value, c = u.uThree.value, hits = u.uHitCount.value;
      put(0, f[0], f[1], f[2], o.x); put(1, f[3], f[4], f[5], o.y); put(2, f[6], f[7], f[8], o.z);
      put(3, a.r, a.g, a.b, u.uPart.value); put(4, b.r, b.g, b.b, u.uGlow.value); put(5, 0, u.uBurnt.value, hits, 0); put(6, c.r, c.g, c.b, 0);
      for (let k = 0; k < hits; k++) { const h = u.uHits.value[k], d = u.uHitDir.value[k]; put(HIT + k, h.x, h.y, h.z, h.w); put(WAY + k, d.x, d.y, d.z, d.w); }
    },
    vertex: ['mat3 uFrame; vec3 uOrigin;', SKIN],
    fragment: ['mat3 uFrame; vec3 uOrigin, uTwo, uThree; float uBurnt, uPart, uGlow; int uHitCount; const float uBlur = 0.0;',
      `${SKIN} vec4 bD = itemAt(4), bF = itemAt(5); uPart = itemAt(3).w; uTwo = bD.rgb; uGlow = bD.w; uBurnt = bF.y; uHitCount = int(bF.z + 0.5); uThree = itemAt(6).rgb;`],
    last: (f) => swap(f, 'vec4( diffuse, opacity )', 'vec4( itemAt(3).rgb, opacity )'),
  },
  // wire ends and the like: nothing of their own but where they are
  plain: { size: 0, fix: (v) => swap(v, ' vTp += fract(batchingMatrix[3].xyz * 7.31) * 60.0;', '') },
  wire: {
    size: 128, lists: [['uPts', 8, '.xyz'], ['uNrm', 64, '.xyz'], ['uColours', 4, '.rgb']], loose: true,
    row: (put, u) => {
      const s = u.uSpan.value, h = u.uShape.value, e = u.uEnds.value, r = u.uReach.value, f = u.uFlat.value, more = [u.uSleeve.value, u.uCharred.value, u.uAmps.value, u.uPrinted.value];
      put(0, s.x, s.y, s.z, s.w); put(1, h.x, h.y, h.z, h.w); put(2, e.x, e.y, e.z, e.w); put(3, r.x, r.y, f.x, f.y);
      for (let k = 0; k < 4; k++) { const c = u.uColours.value[k]; put(4 + k, c.r, c.g, c.b, more[k]); }
      const p = u.uPts.value, n = u.uNrm.value; for (let k = 0; k < p.length; k++) { put(8 + k, p[k].x, p[k].y, p[k].z, 0); put(64 + k, n[k].x, n[k].y, n[k].z, 0); }
    },
    vertex: ['vec4 uSpan, uShape, uEnds; vec2 uReach, uFlat;', 'uSpan = itemAt(0); uShape = itemAt(1); uEnds = itemAt(2); vec4 bA = itemAt(3); uReach = bA.xy; uFlat = bA.zw;'],
    fragment: ['vec4 uShape; int uSleeve; float uCharred, uAmps, uPrinted;', 'uShape = itemAt(1); uSleeve = int(itemAt(4).a + 0.5); uCharred = itemAt(5).a; uAmps = itemAt(6).a; uPrinted = itemAt(7).a;'],
  },
};

// the parts of a machine that can bend: the same, and where its corners are now (big/skins.js), where its numbers begin, its tears
KINDS.bends = {
  ...KINDS.solid, row: (put, u) => {
    skinRow(put, u); const b = u.bends, at = b ? b.u.uSkinAt.value : -1; put(PLACE, at >= 0 ? at - u.from : 0, at >= 0 ? 1 : 0, b?.p.own.value ?? 0, at >= 0 ? b.p.torn.value : 0); put(PLACE + 1, at >= 0 ? b.p.loose.value : 0, 0, 0, 0);
  },
  vertex: [`${KINDS.solid.vertex[0]} float uSkinAt, uSkinOn;`, `${SKIN} vec4 bS = itemAt(${PLACE}); uSkinAt = bS.x; uSkinOn = bS.y;`],
  fragment: [`${KINDS.solid.fragment[0]} float uBigAt, uBigTorn, uBigLoose;`, `${KINDS.solid.fragment[1]} vec4 bS = itemAt(${PLACE}); uBigAt = bS.z; uBigTorn = bS.w; uBigLoose = itemAt(${PLACE + 1}).x;`],
  fix: (v) => KINDS.solid.fix(v).replaceAll('uSkinAt >= 0.0', 'uSkinOn > 0.5'),
  shade: (v) => v.replaceAll('uSkinAt >= 0.0', 'uSkinOn > 0.5'),
};

function swap(text, a, b) { if (!text.includes(a)) { console.error('look/bundle.js: not in the shader any more:', a.slice(0, 60)); return text; } return text.replace(a, () => b); }

// `uniform T a, b[8];` without the names that come out of the table
const without = (text, names) => text.replace(/uniform\s+((?:highp|mediump|lowp)\s+)?(\w+)\s+([^;{}]+);/g, (all, fine, type, list) => {
  const left = list.split(',').map((x) => x.trim()).filter((x) => !names.has(x.replace(/\[.*$/, ''))); return left.length === list.split(',').length ? all : left.length ? `uniform ${fine ?? ''}${type} ${left.join(', ')};` : '';
});

// The text for one part becomes the text for many: what were its uniforms are read from the table when a corner or a dot begins
function rewrite(text, kind, stage, table) {
  const { size, lists = [], turns } = KINDS[kind], own = KINDS[kind][stage]; if (!size || !own) return text;
  const names = new Set([...own[0].matchAll(/\bu[A-Z]\w*/g)].map((m) => m[0]).concat(lists.map((l) => l[0]))), fragment = stage === 'fragment';
  text = without(text, names); for (const [name, at, part] of lists) text = text.replace(new RegExp(`\\b${name}\\[((?:[^\\[\\]])+)\\]`, 'g'), (all, k) => `itemAt(${at} + (${k}))${part}`);
  const head = `uniform highp sampler2D ${table}; flat varying int vItem; int bItem;\nvec4 itemAt(int k) { return texelFetch(${table}, ivec2((bItem % ${WIDE / size}) * ${size} + k, bItem / ${WIDE / size}), 0); }\n${own[0]}\n${fragment && turns ? 'uniform highp sampler2D batchingTexture; mat3 bNormal;\n' : ''}`;
  const load = `${own[1]}${fragment && turns ? ` ${TURN}` : ''}`;
  if (!fragment) return swap(swap(text, '#include <common>', `#include <common>\n${head}`), '#include <batching_vertex>', `#include <batching_vertex>\nbItem = int(getIndirectIndex(gl_DrawID)); vItem = bItem; ${load}\n`);
  text = turns ? swap(text.replace(/\bnormalMatrix\b/g, 'bNormal'), 'uniform mat3 bNormal;', 'uniform mat3 normalMatrix;') : text;
  text = swap(text, '#include <common>', `#include <common>\n${head}`);
  return swap(text, 'void main() {', `void main() {\nbItem = vItem; ${load}\n`);
}

export const SAME = ['side', 'clearcoat', 'transparent', 'blending', 'blendSrc', 'blendDst', 'blendEquation', 'blendSrcAlpha', 'blendDstAlpha', 'blendEquationAlpha', 'depthWrite', 'forceSinglePass'];
function materialFor(kind, first, table, bends) {
  const like = first.mesh.material, coat = kind === 'coat', solid = kind === 'solid' || kind === 'bends', base = solid ? solidMaterial(null, { quality: like.clearcoat > 0 ? 'high' : 'low' }) : kind === 'own' ? ownMaterial(like.userData.u) : like, m = new MeshPhysicalMaterial();
  if (coat) m.copy(like); for (const k of SAME) m[k] = like[k]; m.defines = { ...m.defines, ...base.defines };
  if (kind === 'bends') bendable(base, bends.numbers, { value: 0 }, { ...bends.u, uSkinAt: { value: 0 } }, { value: 0 });
  if (solid) { const { u } = base.userData; for (const k of ['tWear', 'tStain', 'uWearStep']) u[k] = like.userData.u[k]; }      // the pictures of the marks belong to the whole arena (fight/wear.js)
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile.call(base, shader, renderer); shader.uniforms.tItems = table; const { fix, last } = KINDS[kind];
    shader.vertexShader = rewrite(fix ? fix(shader.vertexShader) : shader.vertexShader, kind, 'vertex', 'tItems'); shader.fragmentShader = rewrite(last ? last(shader.fragmentShader) : shader.fragmentShader, kind, 'fragment', 'tItems');
  };
  m.customProgramCacheKey = () => `${solid ? `kerf-solid${kind === 'bends' ? '-bends' : ''}` : base.customProgramCacheKey()}-bundle`; m.name = `bundle: ${kind}`;
  return m;
}
function depthFor(kind, first, table, bends) {
  const m = new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), base = kind === 'wire' ? first.mesh.customDepthMaterial : kind === 'bends' ? bendableDepth({ ...bends.u, uSkinAt: { value: 0 } }) : null; if (!base) return m;
  m.onBeforeCompile = (shader, renderer) => { base.onBeforeCompile.call(base, shader, renderer); shader.uniforms.tItems = table; const { shade } = KINDS[kind]; shader.vertexShader = rewrite(shade ? shade(shader.vertexShader) : shader.vertexShader, kind, 'vertex', 'tItems'); };
  m.customProgramCacheKey = () => `${base.customProgramCacheKey()}-bundle`; return m;
}

// ---------------------------------------------------------------------------------------------------------------
// Many surfaces in one piece of the card's memory. three.js would keep a second copy of all of them in the page to write into; here each goes to the card
// straight from where it lies. The rest (one matrix for each, leaving out what the camera does not see, near before far) is three.js' own.

const GL_TYPE = new Map([[Float32Array, 5126], [Int8Array, 5120], [Uint8Array, 5121], [Int16Array, 5122], [Uint16Array, 5123], [Uint32Array, 5125]]);

class Batch extends BatchedMesh {
  constructor(renderer, kind, entries, spare = 0, bends = null) {
    const first = entries[0], table = { value: null }, shapes = new Set(entries.map((e) => e.mesh.geometry)), { size } = KINDS[kind];
    super(entries.length, 1, 1, materialFor(kind, first, table, bends));
    Object.assign(this, { gl: renderer.getContext(), kind, loose: !!KINDS[kind].loose, bends: kind === 'bends' && !first.mesh.geometry.index, ids: new WeakMap(), count: 0, corners: spare, points: 0 });
    let indices = 0; for (const g of shapes) { this.corners += g.attributes.position.count; indices += g.index?.count ?? 0; } if (first.mesh.geometry.index) indices += spare * 6;
    const { geometry, gl } = this, buffer = (bytes, index = false) => {
      const b = gl.createBuffer(); if (index) { const was = gl.getParameter(gl.VERTEX_ARRAY_BINDING); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); gl.bindVertexArray(was); }      // the first use says what kind of memory it is
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, b); gl.bufferData(gl.COPY_WRITE_BUFFER, bytes, gl.STATIC_DRAW); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); return b;
    };
    for (const [name, a] of Object.entries(first.mesh.geometry.attributes)) { const each = a.array.BYTES_PER_ELEMENT; geometry.setAttribute(name, new GLBufferAttribute(buffer(this.corners * a.itemSize * each), GL_TYPE.get(a.array.constructor), a.itemSize, each, this.corners, a.normalized)); }
    // Which bank of a tear a corner belongs to. Keep refine.js's normalised signed
    // bytes all the way to the shader. No float conversion of every corner on a hit.
    if (kind === 'bends' && !geometry.attributes.aSide) geometry.setAttribute('aSide', new GLBufferAttribute(buffer(this.corners), gl.BYTE, 1, 1, this.corners, true));
    if (indices) { geometry.index = new GLBufferAttribute(buffer(indices * 4, true), gl.UNSIGNED_INT, 1, 4, indices); geometry.index.array = new Uint32Array(0); this.indices = indices; }
    this._geometryInitialized = true; this.upto = 0; this.indexed = 0;
    if (size) {
      const high = Math.ceil(entries.length / (WIDE / size)), t = this.table = new DataTexture(new Float32Array(WIDE * high * 4), WIDE, high, RGBAFormat, FloatType);
      t.minFilter = t.magFilter = NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; table.value = t;
    }
    this.customDepthMaterial = depthFor(kind, first, table, bends); this.wide = kind === 'bends' ? 0.7 : 0; this.castShadow = first.mesh.castShadow; this.receiveShadow = first.mesh.receiveShadow; this.layers.mask = first.mask; this.renderOrder = first.mesh.renderOrder;
    this.name = `bundle: ${kind}`; this.frustumCulled = false; this.boundingSphere = new Sphere(new Vector3(), 1e3); this.perObjectFrustumCulled = this.sortObjects = !this.loose;       // a cable is not where its tube was made
    this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false; this.raycast = () => {};
    this.where = this._matricesTexture.image.data; this.moved = this.news = false;
    this.put = (k, x, y, z, w) => { const d = this.table.image.data, i = this.row + k * 4; x = Math.fround(x); y = Math.fround(y); z = Math.fround(z); w = Math.fround(w); if (d[i] === x && d[i + 1] === y && d[i + 2] === z && d[i + 3] === w) return; d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = w; this.news = true; };
  }

  // A surface into the card's memory, from corner `at` on
  bring(g, at) {
    const { gl } = this; if (!g.boundingSphere) g.computeBoundingSphere();
    for (const [name, a] of Object.entries(this.geometry.attributes)) {
      const from = g.attributes[name], data = name === 'aSide' && !from ? new Int8Array(g.attributes.position.count) : from.array;
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, a.buffer); gl.bufferSubData(gl.COPY_WRITE_BUFFER, at * a.itemSize * a.elementSize, data);
    }
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
  }
  round(g) { const s = g.boundingSphere.clone(); s.radius += this.wide; return s; }                // what bends may reach out of the shape it had

  /** The new surface of one part, which may get others later: it goes where its last one was. Its number, or null when there is no room */
  own(seat, g) {
    if (!this.bends || g.index) return null; const n = g.attributes.position.count; if (seat.holds === g) return seat.mine;
    if (!(n <= seat.room)) {
      const room = Math.ceil(n * 1.2); if (this.upto + room > this.corners) return null;
      if (seat.mine === undefined) { seat.mine = this._geometryCount++; this._geometryInfo.push({ vertexCount: 0, reservedVertexCount: 0, indexStart: 0, indexCount: 0, reservedIndexCount: 0, boundingBox: null, active: true }); } seat.room = room; seat.at = this.upto; this.upto += room;
    }
    this.bring(g, seat.at); Object.assign(this._geometryInfo[seat.mine], { vertexStart: seat.at, start: seat.at, count: n, vertexCount: n, reservedVertexCount: n, boundingSphere: this.round(g) }); seat.holds = g; this._visibilityChanged = true; return seat.mine;
  }

  /** Brings a surface to the card; its number, or null when there is no room */
  take(g) {
    const have = this.ids.get(g); if (have !== undefined) return have; const { gl, geometry } = this, n = g.attributes.position.count, m = g.index?.count ?? 0;
    if (this.upto + n > this.corners || (this.indices && this.indexed + m > this.indices)) return null;
    this.bring(g, this.upto);
    if (m) { const own = new Uint32Array(m), { array } = g.index; for (let k = 0; k < m; k++) own[k] = array[k] + this.upto; gl.bindBuffer(gl.COPY_WRITE_BUFFER, geometry.index.buffer); gl.bufferSubData(gl.COPY_WRITE_BUFFER, this.indexed * 4, own); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); }
    const id = this._geometryCount++, start = m ? this.indexed : this.upto, count = m || n;
    this._geometryInfo.push({ vertexStart: this.upto, vertexCount: n, reservedVertexCount: n, indexStart: this.indexed, indexCount: m, reservedIndexCount: m, start, count, boundingBox: null, boundingSphere: this.round(g), active: true });
    this.upto += n; this.indexed += m; this.ids.set(g, id); return id;
  }

  show(e, on) { if (this._instanceInfo[e.id].visible !== on) { this._instanceInfo[e.id].visible = on; this._visibilityChanged = true; this.count += on ? 1 : -1; } }
  place(e, matrix) { const d = this.where, m = matrix.elements, at = e.id * 16; for (let k = 0; k < 16; k++) if (d[at + k] !== Math.fround(m[k])) { for (; k < 16; k++) d[at + k] = m[k]; this.moved = true; } }
  tell(e, u) { if (!this.table) return; const { size, row } = KINDS[this.kind]; this.row = e.id * size * 4; row(this.put, u); }
  flush() { this.visible = this.count > 0; if (this.moved) this._matricesTexture.needsUpdate = true; if (this.news) this.table.needsUpdate = true; this.moved = this.news = false; }
  dispose() { this.table?.dispose(); this.material.dispose(); this.customDepthMaterial.dispose(); this.removeFromParent(); super.dispose(); }
}

// ---------------------------------------------------------------------------------------------------------------

export function kindOf(mesh) {
  const { material: m, geometry: g } = mesh; if (!m?.isMeshPhysicalMaterial || mesh.isInstancedMesh || m.userData.soft || m.userData.band || !g.attributes.position?.count || mesh.matrixWorld.determinant() <= 0) return null;
  const key = m.customProgramCacheKey(), u = m.userData.u; if (u?.uTyre?.value > 0) return null;
  return key.startsWith('kerf-solid') ? 'solid' : key === 'kerf-parts-own' ? 'own' : key === 'kerf-parts-plain' ? 'plain' : key === 'kerf-wire' ? 'wire' : key.startsWith('kerf-coat') ? 'coat' : null;
}
// A display model gets other meshes when the camera comes near. Can this one be drawn where the one before it was?
const alike = (mesh, batch) => kindOf(mesh) === batch.kind && mesh.material.side === batch.material.side && mesh.castShadow === batch.castShadow && mesh.receiveShadow === batch.receiveShadow && !!mesh.geometry.index === !!batch.indices && Object.keys(batch.geometry.attributes).every((name) => mesh.geometry.attributes[name]);
const uniformsOf = (e) => (e.cable ? e.cable.uniforms : e.mesh.userData.coat ?? e.mesh.material.userData.u);

// Everything on a machine that could be drawn with others, in an order that is the same for every copy of it: { name, mesh, find }
export function* piecesOf(built) {
  for (const item of built.states) {
    if (item.id !== item.spec.id) continue;
    yield { name: `part ${item.id}`, mesh: item.node };
    let coats = 0; for (const mesh of item.node.children) if (mesh.userData.coat) yield { name: `coat ${coats++} ${item.id}`, mesh, over: `part ${item.id}` };
    for (const [k, m] of item.movers.entries()) yield { name: `moves ${k} ${item.id}`, mesh: m.node };
    if (item.suit) for (const [key, h] of item.suit.holders) for (let n = 0; n < h.group.children.length; n++) yield { name: `model ${key} ${n} ${item.id}`, mesh: h.group.children[n], find: () => item.suit?.holders.get(key)?.group.children[n] };       // it gets new ones when the camera comes near
  }
  for (const w of built.wires.values()) {
    for (const [k, cable] of [w.pieces[0]?.cable, w.cover?.cable].entries()) if (cable) yield { name: `wire ${k} ${w.id}`, mesh: cable.mesh, cable };
    for (const [k, end] of w.terminals.entries()) {
      if (end?.isLOD) for (let n = 0; n < (end.shown?.children.length ?? 0); n++) yield { name: `end ${k} ${n} ${w.id}`, mesh: end.shown.children[n], find: () => end.shown?.children[n] };
      else if (end) yield { name: `end ${k} ${w.id}`, mesh: end };
    }
    if (w.ties) yield { name: `ties ${w.id}`, mesh: w.ties };
  }
  for (const [k, mesh] of built.beads.entries()) yield { name: `weld ${k}`, mesh };
}

export class Bundle {
  constructor(renderer, { bends = () => null } = {}) { Object.assign(this, { renderer, bends, batches: [], seats: new Map(), copies: new WeakMap(), many: new Map(), entries: [], built: null }); }

  async fill(built) {
    this.quality = built.quality; built.group.updateMatrixWorld(true); const classes = new Map(), all = [], bends = this.bends();
    for (const p of piecesOf(built)) {
      let kind = p.mesh.isMesh ? kindOf(p.mesh) : null; if (!kind) continue; if (kind === 'solid' && bends?.meshes.has(p.mesh)) kind = 'bends'; const { mesh } = p, m = mesh.material; p.mask = mesh.layers.mask;
      const key = [kind, m.clearcoat > 0, m.side, mesh.castShadow, mesh.receiveShadow, p.mask, !!mesh.geometry.index, kind === 'wire' ? p.cable.uniforms.uPrint.value?.id ?? 0 : '', kind === 'coat' ? m.name : '', !!p.find].join(); if (!classes.has(key)) classes.set(key, []); classes.get(key).push(p); all.push(p); p.kind = kind;
    }
    let since = performance.now(); const rest = async () => { if (performance.now() - since < SLICE) return true; await breathe(); since = performance.now(); return !this.gone; };
    for (const list of classes.values()) {
      // room for what comes later: hoses with more rings, triangles along new creases, display models from near
      const { kind, find } = list[0], corners = list.reduce((n, p) => n + p.mesh.geometry.attributes.position.count, 0), spare = kind === 'wire' ? 60000 : kind === 'bends' ? 20000 + corners : find ? 40000 + 2 * corners : 0;
      const batch = new Batch(this.renderer, kind, list, spare, bends); this.batches.push(batch); batch.levels = !!find; if (!await rest()) return;
      for (const p of list) {
        const { mesh } = p, { geometry } = mesh, shape = batch.take(geometry), id = batch.addInstance(shape); batch._instanceInfo[id].visible = false;
        this.seats.set(p.name, { batch, id, geometry, shape }); if (!await rest()) return;
      }
    }
    this.wear(built);
  }

  /** From now on it is this copy that is drawn */
  wear(built) {
    if (this.gone || !this.seats.size || this.built === built) return; this.built = built;
    let entries = this.copies.get(built);
    if (!entries) {
      entries = []; for (const p of piecesOf(built)) { const seat = this.seats.get(p.name); if (seat) entries.push({ ...p, ...seat, seat, mask: seat.batch.layers.mask, packed: false, fit: !p.find || alike(p.mesh, seat.batch), over: p.over && entries.find((e) => e.name === p.over) }); }
      this.copies.set(built, entries);
    }
    for (const e of entries) { e.geometry = e.seat.geometry; e.batch._instanceInfo[e.id].geometryIndex = e.shape; }                    // the copy before this one may have had others
    if (!this.many.has(built)) this.many.set(built, new Many(built));
    this.entries = entries; for (const b of this.batches) { built.group.add(b); b.matrixWorld.identity(); for (const i of b._instanceInfo) i.visible = false; b.count = 0; }
  }

  look(alone = false) {
    const { built } = this; if (!built) return; const bent = this.bends()?.meshes, { group } = built, met = alone ? new Set() : null; let single = 0, brought = 0;
    for (const e of this.entries) {
      const { batch } = e;
      if (e.find) { const mesh = e.find(); if (mesh !== e.mesh) { if (!mesh) { e.batch.show(e, false); continue; } e.mesh = mesh; e.packed = false; e.fit = alike(mesh, batch); mesh.layers.mask = e.mask; } }
      const { mesh } = e, { material: m } = mesh, u = uniformsOf(e);
      let fits = e.fit && !m.transparent && m.visible && !(u?.uBlur?.value > 0) && !(u?.uTyre?.value > 0) && !(u?.uCutOn?.value > 0) && (batch.kind === 'bends' || !(bent?.get(mesh)?.u.uSkinAt.value >= 0)) && m.clearcoat > 0 === batch.material.clearcoat > 0 && (!e.over || e.over.packed);        // a coat goes the way of what it lies on: the two have the same depths
      if (fits && mesh.geometry !== e.geometry) { const other = batch.loose ? batch.take(mesh.geometry) : brought > AT_ONCE ? null : batch.levels ? batch.take(mesh.geometry) : batch.own(e.seat, mesh.geometry); brought += batch.loose || other === null ? 0 : mesh.geometry.attributes.position.count; if (other === null) fits = false; else { e.geometry = mesh.geometry; batch._instanceInfo[e.id].geometryIndex = other; } }
      if (fits && met) { const key = `${batch.id} ${!!mesh.customDepthMaterial}`; if (!met.has(key)) { met.add(key); fits = false; } }
      if (fits !== e.packed) { mesh.layers.mask = fits ? MASK : e.mask; e.packed = fits; }
      if (!fits) single++;
      let on = fits; for (let o = mesh; on && o !== group; o = o?.parent) if (!o?.visible) on = false;
      batch.show(e, on); if (!on) continue; batch.place(e, mesh.matrixWorld); if (batch.kind === 'bends') { u.bends = bent?.get(mesh); u.from = batch._geometryInfo[batch._instanceInfo[e.id].geometryIndex].vertexStart; } batch.tell(e, u);
    }
    for (const b of this.batches) b.flush(); this.single = single; this.many.get(built)?.look(alone);
  }

  /** This copy is not needed any more */
  forget(built) { this.many.get(built)?.dispose(); this.many.delete(built); if (this.built === built) this.built = null; }
  dispose() { this.gone = true; for (const m of this.many.values()) m.dispose(); this.many.clear(); for (const b of this.batches) b.dispose(); this.batches = []; this.entries = []; this.seats.clear(); this.built = null; }
}
