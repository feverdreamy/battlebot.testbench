// Things as they look from across the room: every corner moved to a grid of a few millimetres, and everything that belongs
// together in one mesh. A tenth of the work for the card, and from three metres away nobody can tell.
//   farMesh(places, meshes)   the parts of one cabinet
//   coarseOf(meshes)          a robot and the parts beside it, for shop/coarse.js
import { BufferAttribute, BufferGeometry, Color, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { flatColour } from '../look.js';
import { decodeMesh } from '../look/skin.js';
import { isMetal, LOOKS } from '../look/surface.js';

const SOFT = new Set(['rubber', 'foam', 'tpu']);             // tyres stay black from afar: nothing shines on them
const CREASE = Math.cos((50 * Math.PI) / 180);
let material = null;

function farMaterial() {
  if (material) return material; material = new MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aMetal; varying vec2 vMetal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetal = aMetal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMetal;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMetal.x; roughnessFactor = vMetal.y;');
  };
  material.customProgramCacheKey = () => 'far'; return material;
}

// Moves the corners of a mesh (mm) to a grid and drops the triangles that fall flat. Every group of corners keeps a real one of
// its own, so boxes stay boxes.
function coarse({ v, i }, cell) {
  const slots = new Map(), to = new Uint32Array(v.length / 3), out = [];
  for (let k = 0; k < to.length; k++) {
    const key = `${Math.round(v[k * 3] / cell)},${Math.round(v[k * 3 + 1] / cell)},${Math.round(v[k * 3 + 2] / cell)}`;
    if (!slots.has(key)) slots.set(key, k);
    to[k] = slots.get(key);
  }
  for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [to[i[k]], to[i[k + 1]], to[i[k + 2]]]; if (a !== b && b !== c && c !== a) out.push([a, b, c, k / 3]);
  }
  return out;
}

// { position (m), normal, colour, metal } of one part, three corners for every triangle
function drawing({ mesh, look, colour, tints }, cell = 3) {
  const { v, i } = decodeMesh(mesh), faces = coarse({ v, i }, cell), n = faces.length, position = new Float32Array(n * 9), normal = new Float32Array(n * 9), tint = new Float32Array(n * 9), metal = new Float32Array(n * 6), a = new Vector3(), b = new Vector3(), c = new Vector3(), around = new Map(), ways = [];
  faces.forEach((f, t) => {
    a.fromArray(v, f[0] * 3); b.fromArray(v, f[1] * 3); c.fromArray(v, f[2] * 3);
    const way = b.sub(a).cross(c.sub(a)).clone(), size = way.length() || 1;
    ways.push({ way, unit: way.clone().divideScalar(size) });
    for (let k = 0; k < 3; k++) { const list = around.get(f[k]); if (list) list.push(t); else around.set(f[k], [t]); }
  });
  const kinds = tints?.length ? tints : [{ to: Infinity, look, colour }], paint = kinds.map((t) => ({ colour: new Color(flatColour(t)).lerp(new Color('#b9c0b4'), t.look === 'polycarbonate' ? 0.75 : 0), metal: isMetal(t.look) ? [0.95, 0.38] : [0, SOFT.has(t.look) ? 1 : 0.55] }));
  const until = kinds.map((t) => t.to), kindOf = (face) => Math.max(0, until.findIndex((end) => face < end)), sum = new Vector3();
  faces.forEach((f, t) => {
    const own = paint[kindOf(f[3])];
    for (let k = 0; k < 3; k++) {
      const o = t * 3 + k;
      position.set([v[f[k] * 3] / 1000, v[f[k] * 3 + 1] / 1000, v[f[k] * 3 + 2] / 1000], o * 3);
      sum.set(0, 0, 0);
      for (const u of around.get(f[k])) if (ways[u].unit.dot(ways[t].unit) > CREASE) sum.add(ways[u].way);
      sum.normalize().toArray(normal, o * 3); own.colour.toArray(tint, o * 3); metal.set(own.metal, o * 2);
    }
  });
  return { position, normal, tint, metal, n };
}

// places: [{ id, m }] of one cabinet, meshes: parts.json
export function farMesh(places, meshes) {
  const made = new Map(), of = (id) => made.get(id) ?? made.set(id, drawing(meshes[id])).get(id), total = places.reduce((s, p) => s + of(p.id).n, 0), position = new Float32Array(total * 9), normal = new Int8Array(total * 12), tint = new Uint8Array(total * 12), metal = new Uint8Array(total * 6), move = new Matrix4(), p = new Vector3();
  let at = 0;
  for (const place of places) {
    const one = of(place.id); move.fromArray(place.m);
    for (let k = 0; k < one.n * 3; k++) {
      p.fromArray(one.position, k * 3).applyMatrix4(move).toArray(position, (at + k) * 3);
      p.fromArray(one.normal, k * 3).transformDirection(move);
      for (let c = 0; c < 3; c++) {
        normal[(at + k) * 4 + c] = Math.round(p.getComponent(c) * 127); tint[(at + k) * 4 + c] = Math.round(one.tint[k * 3 + c] * 255);
      } metal[(at + k) * 2] = one.metal[k * 2] * 255;
      metal[(at + k) * 2 + 1] = one.metal[k * 2 + 1] * 255;
    }
    at += one.n * 3;
  }
  return made3d(position, normal, tint, metal);
}

function made3d(position, normal, tint, metal) {
  const g = new BufferGeometry();
  for (const [name, data, size] of [
    ['position', position, 3], ['normal', normal, 4], ['color', tint, 4], ['aMetal', metal, 2]
  ]) g.setAttribute(name, new BufferAttribute(data, size, name !== 'position'));
  // whoever points at it means the real parts behind it
  g.computeBoundingSphere(); const mesh = new Mesh(g, farMaterial()); mesh.raycast = () => {}; return mesh;
}

// Reads the finished meshes of a robot (see skin.js for what their corners carry) and makes one coarse mesh of them all
const BARE = LOOKS.map((look) => new Color(flatColour({ look })).toArray().map((x) => Math.round(x * 255))), METAL = LOOKS.map((look) => (isMetal(look) ? 1 : 0));
// meshes: [{ mesh, matrix }] → { mesh, ends }; ends[k]: where the corners of the k-th mesh stop. shop/coarse.js shows them one by one
export function coarseOf(meshes, cell = 0.0026) {
  const out = { position: [], normal: [], tint: [], metal: [] }, turn = new Matrix3(), snap = new Map(), ends = [];
  const p = [new Vector3(), new Vector3(), new Vector3()], n = new Vector3();
  const place = (v) => {
    const key = ((Math.round(v.x / cell) + 1024) * 2048 + Math.round(v.y / cell) + 1024) * 2048 + Math.round(v.z / cell) + 1024;
    let to = snap.get(key); if (!to) snap.set(key, (to = [v.x, v.y, v.z])); return to;
  };
  for (const { mesh, matrix } of meshes) {
    const { position, normal, aTint, aFlags } = mesh.geometry.attributes;
    turn.getNormalMatrix(matrix); snap.clear();
    for (let k = 0; k < position.count; k += 3) {
      const [a, b, c] = p.map((v, i) => place(v.fromBufferAttribute(position, k + i).applyMatrix4(matrix)));
      if (a === b || b === c || c === a) continue;
      for (let i = 0; i < 3; i++) {
        const at = k + i, look = aFlags.array[at * 4], painted = aFlags.array[at * 4 + 2], metal = METAL[look] && painted !== 1;
        out.position.push(...[a, b, c][i]); n.fromBufferAttribute(normal, at).applyMatrix3(turn).normalize();
        out.normal.push(n.x * 127, n.y * 127, n.z * 127, 0);
        const own = aTint.array, bare = METAL[look] && !painted;
        out.tint.push(...(bare ? BARE[look] : [0, 1, 2].map((i) => (own[at * 4 + i] / 255) ** 2 * 255)), 255);
        out.metal.push(metal ? 242 : 0, metal ? 97 : SOFT.has(LOOKS[look]) ? 255 : 140);
      }
    }
    ends.push(out.position.length / 3);
  }
  const mesh = made3d(new Float32Array(out.position), new Int8Array(out.normal), new Uint8Array(out.tint), new Uint8Array(out.metal));
  return { mesh, ends };
}
