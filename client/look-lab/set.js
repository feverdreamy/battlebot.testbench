// Makes the meshes of a baked set (a room, an aisle). The file itself is read by house/packed.js.
//   const set = makeSet(head, material(s) …)      set.show(tag => boolean)      set.move('gate', z)
// Everything is sorted by tag (house/plan.js), so that a wall that is gone costs nothing.
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, Vector4 } from 'three';
import { TAGS, W } from '../house/plan.js';
import { glowMaterial, inkMaterial, setMaterial } from './stuff.js';

function geometry(g) {
  const out = new BufferGeometry(), put = (name, data, size, normalised) => data && out.setAttribute(name, new BufferAttribute(data, size, normalised));
  put('position', g.position, 3, false); put('normal', g.normal, 4, true); put('aColour', g.colour, 4, true);
  put('aKind', g.kind, 4, true); put('aLocal', g.local, 3, false); put('aTag', g.tag, 1, false);
  put('aLocalNormal', g.localNormal, 4, true); put('uv1', g.place, 2, true);
  out.setIndex(new BufferAttribute(g.index, 1));
  return out;
}

const partOf = (whole, index) => {
  const g = new BufferGeometry();
  for (const [key, a] of Object.entries(whole.attributes)) g.setAttribute(key, a);
  g.setIndex(new BufferAttribute(index, 1));
  return g;
};

// One tag in blocks of about a metre and a half that share their points, so that only what is in view is drawn, by the camera and
// by the lamps. And once more as a whole, for when all of it is in view: set.whole(true)
function blocks(whole, material, from, count, size = 1.6) {
  const index = whole.index.array.subarray(from, from + count), at = whole.attributes.position.array, bins = new Map(), root = new Group(), all = new Box3();
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k] * 3, index[k + 1] * 3, index[k + 2] * 3];
    const cell = [0, 1, 2].map((i) => Math.floor((at[a + i] + at[b + i] + at[c + i]) / 3 / size)), key = cell.join();
    let list = bins.get(key); if (!list) bins.set(key, (list = []));
    list.push(index[k], index[k + 1], index[k + 2]);
  }
  for (const list of bins.values()) {
    const g = partOf(whole, new Uint32Array(list)), box = new Box3(), p = new Vector3();
    for (const k of list) box.expandByPoint(p.fromArray(at, k * 3));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new Sphere()); all.union(box);
    root.add(new Mesh(g, material));
  }
  const g = partOf(whole, index), one = new Mesh(g, material); g.boundingBox = all; g.boundingSphere = all.getBoundingSphere(new Sphere());
  one.visible = false; root.userData.blocks = [...root.children]; root.userData.one = one; root.add(one);
  return root;
}

// Lines and lamps: one mesh for each tag, without a shadow
function flat(whole, material, from, count) {
  const o = new Mesh(partOf(whole, whole.index.array.subarray(from, from + count)), material);
  o.userData.noShadow = true; o.raycast = () => {}; o.frustumCulled = false;
  return o;
}

// Above and before the lift shaft other rooms go on, which are not in this file: so that the sun does not shine in there, a lid is
// drawn into its shadow map, and only there (shadows.js shows everything while it does that)
function lid(material) {
  const g = new Group(), x0 = W.x1 + 0.06, x1 = W.x0 + W.step[0] + 0.3, box = (a, b) => {
    const m = new Mesh(new BoxGeometry(b[0] - a[0], b[1] - a[1], b[2] - a[2]), material);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return m;
  };
  g.add(box([x0, W.y0 - 0.3, W.h], [x1, W.y1 + 0.3, W.h + 0.05]), box([x0, W.y0 - 0.3, 0], [x1, W.y0 - 0.2, W.h]));
  g.visible = false; g.name = 'lid'; return g;
}

const NO_SHADOW = new Set(['gate', 'lift', 'plate', 'sign', 'end']);         // the sun does not reach them
export function makeSet({ groups, ranges, sun }, lightMap, camera) {
  const root = new Group(), tags = new Map(TAGS.map((tag) => [tag, new Group()])), way = new Vector3(...sun.d).normalize().negate();
  const paint = setMaterial(lightMap, way, camera), lamps = glowMaterial(), line = inkMaterial(), ink = [];
  for (const [name, make] of [
    ['solid', (whole, from, count) => blocks(whole, paint, from, count)],
    ['glow', (whole, from, count) => flat(whole, lamps, from, count)],
    ['ink', (whole, from, count) => flat(whole, line, from, count)],
  ]) {
    if (!ranges[name].length) continue;
    const whole = geometry(groups[name]);
    for (const [tag, from, count] of ranges[name]) {
      const mesh = make(whole, from, count);
      if (name === 'ink') ink.push(mesh);
      if (NO_SHADOW.has(tag)) mesh.traverse((o) => { o.userData.noShadow = true; });
      tags.get(tag).add(mesh);
    }
  }
  for (const [tag, group] of tags) { group.name = tag; root.add(group); }
  root.add(lid(paint)); const own = paint.userData.u; own.uTraffic.value = [0, 1, 2, 3].map(() => new Vector4(0, 0, 0.01, 0.01));
  return {
    root, tags, own, lamps, ink, material: paint, follow: paint.userData.follow,
    show(there) { for (const [tag, group] of tags) group.visible = there(tag); },
    whole(yes) {
      for (const group of tags.values()) for (const { userData: { one, blocks } } of group.children) if (one && one.visible !== yes) {
        one.visible = yes; for (const b of blocks) b.visible = !yes;
      }
    },
    move(tag, z) { tags.get(tag).position.z = z; tags.get(tag).updateMatrixWorld(true); },
    lit(k) { own.uLit.value = k; lamps.uniforms.uLit.value = k < 0.9 ? 0.12 + 0.6 * Math.max(0, k - 0.25) : 1; lamps.uniformsNeedUpdate = true; },
  };
}
