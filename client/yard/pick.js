// What is under a point of the picture while one is in the yard: { point, thing } in metres of the hall, or null where there is nothing.
//
//   pick(yard, x, y, size)                 for a press or the wheel: whatever is nearest there. It looks at every shape, which takes some milliseconds
//   whoIs(yard, x, y, size)                for a pointer that only goes by: is it somebody of the crew? → { point, thing: { kind: 'person', seat } }
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { FLOOR } from './plan.js';

const ray = new Raycaster(), HEAD = 0.42, FAR = 90, floor = new Plane(new Vector3(0, 0, 1), -FLOOR);

const aim = (yard, x, y, { width, height }) => { ray.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), yard.live.camera); ray.near = 0; ray.far = FAR; };

function people(yard) {
  let best = null;
  yard.bays.forEach((bay, seat) => {
    const figure = bay.stand_?.worker?.figure;
    if (!figure?.group.visible) return;
    const to = figure.pos.clone().sub(ray.ray.origin), far = to.dot(ray.ray.direction);
    if (far <= 0 || (best && best.far < far) || to.addScaledVector(ray.ray.direction, -far).length() > HEAD) return;
    best = { far, point: figure.pos.clone(), thing: { kind: 'person', seat } };
  });
  return best;
}

export function whoIs(yard, x, y, size) {
  aim(yard, x, y, size);
  const who = people(yard), at = new Vector3();
  if (!who || yard.eye.solids.some((box) => ray.ray.intersectBox(box, at) && at.distanceTo(ray.ray.origin) < who.far - 0.6)) return null;
  return who;
}

export function pick(yard, x, y, size) {
  aim(yard, x, y, size);
  const from = ray.ray.origin, hits = [];
  let best = people(yard);
  const take = (far, point) => { if (!best || far < best.far) { best = { far, point: point.clone(), thing: null }; ray.far = far; } };
  if (best) ray.far = best.far;
  // what is drawn, and the pieces of the steel hands, which are drawn all in one (merge.js) but lie where they are
  const over = (o, whole) => {
    if (!o.visible) return;
    if (o.isMesh && (whole || o.layers.mask & 1) && o.name !== 'what moves in a bay' && [o.material].flat().every((m) => !m.transparent || m.depthWrite)) {
      hits.length = 0; o.raycast(ray, hits);
      for (const h of hits) take(h.distance, h.point);
    }
    for (const c of o.children) over(c, whole);
  };
  over(yard.scene, false);
  for (const bay of yard.bays) for (const hand of Object.values(bay.hands)) over(hand.root, true);
  const at = new Vector3();
  for (const box of yard.eye.rooms()) if (!box.containsPoint(from) && ray.ray.intersectBox(box, at)) take(at.distanceTo(from), at);
  if (ray.ray.intersectPlane(floor, at) && at.distanceTo(from) < FAR) take(at.distanceTo(from), at);
  return best;
}
