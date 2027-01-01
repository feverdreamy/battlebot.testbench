// Everything of a bay that moves as a whole piece (the bones of the steel hands, the welding arm, burner, saw, jacks, forklift …) in one drawing. Each
// piece keeps its place in the tree and is moved there as before; here its shape becomes a part of one large skin, and the piece is its bone.
import { BufferAttribute, Matrix4, ShaderMaterial, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UNSEEN = 31, NONE = new Matrix4().makeScale(0, 0, 0), ONE = new Matrix4();       // UNSEEN: a layer that no camera looks at

class Bones extends Skeleton {
  constructor(pieces) { super(pieces, pieces.map(() => ONE)); }
  // a piece that is not to be seen is as small as nothing
  update() {
    const { bones, boneMatrices, boneTexture } = this;
    bones.forEach((b, k) => { let on = true; for (let p = b; p && on; p = p.parent) on = p.visible; (on ? b.matrixWorld : NONE).toArray(boneMatrices, k * 16); });
    if (boneTexture) boneTexture.needsUpdate = true;
  }
}

// The picture of depths of the house (look-lab/picture.js, DEPTH), for something with bones
const depth = new ShaderMaterial({
  vertexShader: `varying vec3 vN, vP;
#include <common>
#include <skinning_pars_vertex>
void main() {
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vN = transformedNormal; vP = mvPosition.xyz; }`,
  fragmentShader: 'varying vec3 vN, vP; void main() { vec3 n = normalize(vN); gl_FragColor = vec4(dot(n, vP) < 0.0 ? n : -n, -vP.z); }',
});
depth.allowOverride = false;

// A piece that is mirrored (the left hand is the right one, turned over) has its triangles the wrong way round. Three.js sees to that for one mesh;
// in a skin it cannot, and one would look into the hand from outside. So the second and third corner of each triangle change places here
function turnOver(g) {
  for (const { array, itemSize: n } of Object.values(g.attributes)) for (let i = 0; i < array.length; i += 3 * n) for (let c = 0; c < n; c++) { const a = i + n + c, b = a + n, keep = array[a]; array[a] = array[b]; array[b] = keep; }
}

// roots: where to look for pieces. material: only those that have it. about: { at, r } → the skin, to be put into the scene, or null
export function gather(roots, material, about) {
  const pieces = [];
  for (const root of roots) root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.material === material && !o.userData.changes && o.layers.mask !== 1 << UNSEEN) pieces.push(o); });
  if (pieces.length < 2) return null;
  for (const root of roots) root.updateWorldMatrix(true, true);
  const shapes = pieces.map((o, k) => {
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), n = g.attributes.position.count, bone = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { bone[i * 4] = k; weight[i * 4] = 1; }
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'surf'].includes(name)) g.deleteAttribute(name);
    g.morphAttributes = {};
    if (o.matrixWorld.determinant() < 0) turnOver(g);
    return g.setAttribute('skinIndex', new BufferAttribute(bone, 4)).setAttribute('skinWeight', new BufferAttribute(weight, 4));
  });
  const skin = new SkinnedMesh(mergeGeometries(shapes), material);
  shapes.forEach((g) => g.dispose());
  for (const o of pieces) o.layers.set(UNSEEN);
  skin.bindMode = 'detached'; skin.bind(new Bones(pieces), new Matrix4());
  skin.boundingSphere = new Sphere(new Vector3(...about.at), about.r);
  Object.assign(skin, { castShadow: true, receiveShadow: true, name: 'what moves in a bay' });
  skin.userData.depth = depth;
  return skin;
}
