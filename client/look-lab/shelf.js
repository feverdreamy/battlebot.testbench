// The real parts on the shelves. Every kind of part is made once, as its display model (client/parts), then drawn in one go for all
// the places it stands in. The few kinds that have none are drawn like the parts of a robot.
import { Box3, Group, InstancedMesh, Matrix4, Vector3 } from 'three';
import { COMPONENTS } from '../../core/catalog.js';
import { buildModel } from '../look.js';
import { decodeMesh } from '../look/skin.js';
import { canDress, dress, Dressed } from '../parts/index.js';
import { clearMaterial, stuffMaterial } from '../parts/stuff.js';
import { farMesh } from './far.js';

// One part of the catalogue, hung up by its middle: { holder, size } in metres. null for what is not in it
export function partOfStore(id, meshes = {}) {
  const entry = COMPONENTS[id], holder = new Group();
  holder.name = id;
  if (canDress(entry)) {
    const [lo, hi] = entry.box, one = new Dressed(entry);
    one.position.set(...lo.map((x, k) => -(x + hi[k]) / 2000));
    holder.add(one);
    return { holder, size: new Vector3(...lo.map((x, k) => (hi[k] - x) / 1000)) };
  }
  if (!meshes[id]) return null;
  const object = partObject(id, meshes[id], { quality: 'high', kind: meshes[id].kind, name: meshes[id].name }), box = new Box3().setFromObject(object);
  object.position.sub(box.getCenter(new Vector3()));
  holder.add(object);
  return { holder, size: box.getSize(new Vector3()) };
}

export function partObject(id, { look = 'aluminium', colour = null, mesh, tints = null }, { kind = 'extra', name = id, spec = null, quality = 'low' } = {}) {
  const { v } = decodeMesh(mesh), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < v.length; k++) { min[k % 3] = Math.min(min[k % 3], v[k]); max[k % 3] = Math.max(max[k % 3], v[k]); }
  const item = {
    id, name, kind, use: id, link: 0, material: null, look, colour, finish: null, mass: 0.1, sticker: false, on: null,
    plan: [], mesh, spec, tints
  };
  return buildModel({
    name: '', class: 'feather', paint: { base: '#c9ced3', accent: '#f1f0ea', trim: '#1c1c1c' }, mass: 0.1, price: 0, size: max.map((x, k) => x - min[k]), com: max.map((x, k) => (x + min[k]) / 2), min, max,
    links: [{
      id: 'frame', parent: -1, type: 'frame', at: [0, 0, 0], axis: [0, 0, 1], limits: null, wheel: false
    }], items: [item], bolts: [], wires: [], loops: [], welds: [],
  }, { quality }).group;
}

// places: [{ id, m: 16 numbers }]. The parts of one cabinet stay together: near the camera they are drawn as they are, further
// away as one coarse mesh. update(camera) decides; force(true) shows the real ones, for shadows and reflections.
// breathe: awaited now and then while it is made, so that the picture goes on
const NEAR = 3.2, WORK = 6;                                  // WORK: milliseconds between two breaths
export async function makeShelf(places, meshes, breathe = null) {
  const root = new Group(), by = Map.groupBy(places, (p) => p.id), cabinets = new Map(), parts = [];
  for (const [id, list] of by) {
    const x = list.reduce((sum, p) => sum + p.m[12], 0) / list.length, key = Math.floor(x / 0.7);
    if (!cabinets.has(key)) cabinets.set(key, []);
    cabinets.get(key).push([id, list]);
  }
  let began = performance.now();
  const rest = async () => { if (!breathe || performance.now() - began < WORK) return; await breathe(); began = performance.now(); };
  for (const kinds of cabinets.values()) {
    const near = new Group(), all = kinds.flatMap(([, list]) => list), box = new Box3();
    for (const p of all) box.expandByPoint(new Vector3(p.m[12], p.m[13], p.m[14]));
    for (const [id, list] of kinds) { near.add(...instances(id, list, meshes[id])); await rest(); }
    const far = farMesh(all, meshes);
    far.visible = false; root.add(near, far); parts.push({ near, far, box });
    await rest();
  }
  const p = new Vector3(), show = (c, real) => {
    c.near.visible = real; c.near.userData.away = !real; c.far.visible = !real;
  }, force = (real) => { for (const c of parts) show(c, real); };
  return Object.assign(root, { force, update(camera) {
    camera.getWorldPosition(p);
    for (const c of parts) { const away = c.box.distanceToPoint(p); if (away < NEAR) show(c, true); else if (away > NEAR + 0.2) show(c, false); }
  } });
}

function instances(id, list, mesh) {
  const move = new Matrix4(), entry = COMPONENTS[id], display = canDress(entry) ? dress(entry, { level: 'middle' }) : null;
  const many = (geometry, material, own, more) => {
    const one = new InstancedMesh(geometry, material, list.length);
    list.forEach((p, k) => one.setMatrixAt(k, move.fromArray(p.m).multiply(own)));
    one.userData = { part: id, own }; one.computeBoundingSphere();
    return Object.assign(one, more);
  };
  if (display) {
    display.uses++;                                          // it stays: nobody may throw it away to make room
    return display.groups.map((g) => {
      const one = many(g.geometry, g.clear ? clearMaterial() : stuffMaterial(), new Matrix4(), { renderOrder: g.clear ? 2 : 0 });
      if (g.clear) one.userData.noShadow = true;
      return one;
    });
  }
  const one = partObject(id, mesh, { quality: 'low', kind: mesh.kind, name: mesh.name }), out = [];
  one.updateMatrixWorld(true);
  one.traverse((o) => { if (o.isMesh && o.visible) out.push(many(o.geometry, o.material, o.matrixWorld.clone(), { renderOrder: o.renderOrder })); });
  return out;
}
