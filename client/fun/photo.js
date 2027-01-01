// A photo of one machine as the person sees it, for the agent it belongs to (server/mirror.js asks for it). It is taken with the
// page's own
// renderer between two pictures and put on a small canvas, so nothing on the screen moves.
//
//   takePhoto({ renderer, scene, camera, built, model, stand, near }) → Promise of a JPEG as base64, or null
//   near: id of a look to go close to
import { PerspectiveCamera, Vector3 } from 'three';
import { pick } from './index.js';

const WIDE = 960, TALL = 720, FOV = 28;
const SIDE = 0.62, UP = 0.34;             // rad off the front and above it: the side everybody looks best from
const UP_AXIS = new Vector3(0, 0, 1);

// Where the camera stands to see the whole of it, on the side that is turned to the room
function wholeView({ camera, model, stand }) {
  const middle = new Vector3(...[0, 1, 2].map((k) => (model.min[k] + model.max[k]) / 2000)),
    half = Math.hypot(...[0, 1, 2].map((k) => model.max[k] - model.min[k])) / 2000;
  const at = middle.applyMatrix4(stand.matrixWorld), front = new Vector3(1, 0, 0).transformDirection(stand.matrixWorld),
    room = new Vector3().subVectors(camera.position, at).setZ(0).normalize();
  const [a, b] = [SIDE, -SIDE].map((turn) => front.clone().applyAxisAngle(UP_AXIS, turn)), way = a.dot(room) > b.dot(room) ? a : b;
  way.multiplyScalar(Math.cos(UP)).setZ(Math.sin(UP));
  return { at, eye: at.clone().addScaledVector(way, (half / Math.sin((FOV * Math.PI) / 360)) * 0.72) };
}

function closeView(built, id) {
  const spot = built.worn && pick(built.worn, id);
  if (!spot) return null;
  const way = spot.out.clone().add(new Vector3(0.12, 0.08, 0.28)).normalize(), size = Math.max(25, Math.min(260, spot.size)) / 1000;
  return { at: spot.at, eye: spot.at.clone().addScaledVector(way, Math.max(0.16, size * 3.6)) };
}

export async function takePhoto({ renderer, scene, camera, built, model, stand, near }) {
  if (!built || !model?.items?.length) return null;
  stand.updateWorldMatrix(true, true);
  const view = (near && closeView(built, near)) || wholeView({ camera, model, stand }),
    eye = new PerspectiveCamera(FOV, WIDE / TALL, 0.01, 40), from = renderer.domElement;
  eye.up.copy(UP_AXIS); eye.position.copy(view.eye); eye.lookAt(view.at);
  // the page's canvas has another shape: the camera fills all of it and the middle is cut out
  const wide = from.width / from.height, crop = Math.min(from.width, (from.height * WIDE) / TALL), high = (crop * TALL) / WIDE;
  eye.aspect = wide;
  eye.fov = (2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * (from.height / high)) * 180) / Math.PI;
  eye.updateProjectionMatrix();
  const small = document.createElement('canvas'); small.width = WIDE; small.height = TALL;
  renderer.render(scene, eye);
  small.getContext('2d').drawImage(from, (from.width - crop) / 2, (from.height - high) / 2, crop, high, 0, 0, WIDE, TALL);
  renderer.render(scene, camera);
  return small.toDataURL('image/jpeg', 0.86).split(',')[1];
}
