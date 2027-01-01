// A small picture of a thing for a page: its triangles as flat faces, the far ones first, each with the light that falls on it.
import { Matrix4, Vector3 } from 'three';

const MOST = 5000, VIEW = new Vector3(0.55, -0.75, 0.5).normalize(), LIGHT = new Vector3(-0.35, -0.5, 0.85).normalize();
const RIGHT = new Vector3(0, 0, 1).cross(VIEW).normalize(), UP = VIEW.clone().cross(RIGHT);
const made = new WeakMap();

// → [{ p: [[x, y] × 3], light, colour: [r, g, b] }]
export function portrait(object) {
  if (made.has(object)) return made.get(object);
  object.updateMatrixWorld(true);
  const back = new Matrix4().copy(object.matrixWorld).invert(), faces = [], m = new Matrix4(), [a, b, c, n] = [0, 1, 2, 3].map(() => new Vector3());
  object.traverse((mesh) => {
    const place = mesh.isMesh && mesh.visible && mesh.geometry?.attributes.position;
    if (!place) return;
    const index = mesh.geometry.index, colours = mesh.geometry.attributes.color, one = [].concat(mesh.material)[0]?.color, count = index ? index.count : place.count, every = Math.max(1, Math.ceil(count / 3 / MOST));
    m.multiplyMatrices(back, mesh.matrixWorld);
    for (let t = 0; t + 2 < count; t += 3 * every) {
      const [i, j, k] = [0, 1, 2].map((x) => (index ? index.getX(t + x) : t + x));
      a.fromBufferAttribute(place, i).applyMatrix4(m); b.fromBufferAttribute(place, j).applyMatrix4(m); c.fromBufferAttribute(place, k).applyMatrix4(m);
      n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
      if (n.dot(VIEW) <= 0) continue;
      const own = [1, 1, 1].map((_, x) => ((colours ? [colours.getX(i), colours.getY(i), colours.getZ(i)][x] : 1) * (one ? [one.r, one.g, one.b][x] : 1)) ** (1 / 2.2));
      faces.push({ p: [a, b, c].map((v) => [v.dot(RIGHT), v.dot(UP)]), far: a.dot(VIEW) + b.dot(VIEW) + c.dot(VIEW), light: 0.35 + 0.8 * Math.max(0, n.dot(LIGHT)), colour: own });
    }
  });
  faces.sort((p, q) => p.far - q.far);
  made.set(object, faces);
  return faces;
}
