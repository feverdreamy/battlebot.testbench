// What the lens of the camera does: what is sharp, how far it is open, how bright the picture is. The camera itself is eye.js.
import { MathUtils, Vector3 } from 'three';

const { clamp } = MathUtils, clamp01 = (x) => clamp(x, 0, 1);
// Where the lens stands open and where it is nearly shut: [metres to what is sharp, f]
const STOPS = [[0.04, 64], [0.1, 30], [0.25, 13], [0.6, 10], [1.4, 6.5], [2.6, 11], [4.8, 20], [9, 60]];
const EXPOSURE = 0.63, GLARE = 1.7, FELT = 0.08, p = new Vector3();

export function apertureAt(d) {
  const k = STOPS.findIndex(([m]) => m >= d);
  if (k === 0) return STOPS[0][1];
  if (k < 0) return STOPS.at(-1)[1];
  const [near, f0] = STOPS[k - 1], [far, f1] = STOPS[k];
  return f0 * (f1 / f0) ** (Math.log(d / near) / Math.log(far / near));
}

export class Lens {
  constructor({ picture, eye, camera, house }) {
    Object.assign(this, { picture, eye, camera, house, at: new Vector3() });       // at: the point one looks at, in the metres of the house
  }

  // operator: whoever holds the camera in a close shot, or null
  set(operator) {
    if (this.free) return;                                   // the yard has the camera
    const { picture, eye, camera, house } = this, away = eye.away(eye.now.at), outside = clamp01(away / 7), shot = operator?.on ? operator : null;
    if (shot) this.at.copy(shot.focus);
    // A point that has left the picture, because somebody turned round or wheeled out, is not what one looks at any more. Then
    // whatever is in the middle of the picture is sharp: the card is asked how far away that is
    const known = shot || eye.flight || this.shows(this.at);
    picture.on = known ? this.at : null;
    const far = known ? this.at.distanceTo(camera.position) : picture.focus;
    picture.aperture = away > 9 ? 99 : (shot?.aperture ?? apertureAt(far)) * (1 + 40 * eye.passing);
    picture.corners = this.simple ? 0 : 0.9 * clamp01((11 - away) / 4);
    if (this.simple) picture.aperture = 99;
    // very near, bright metal fills the picture: the eye would close a little. And what stands even nearer must not be cut open
    const near = clamp01(1 - far / 0.3);
    if (Math.abs(far / (eye.near ?? 1) - 1) > 0.02) { eye.near = far; eye.dirty = true; }
    // and when much of it is white, a white board or a tray, it closes too, or the white has no surface left.
    // The light felt under the lamp alone is no reason (FELT): it is in every picture, and the picture would only become dull
    picture.metering = true;
    picture.exposure = (EXPOSURE + 0.07 * outside - 0.17 * near) / (1 + GLARE * clamp((picture.glare ?? 0) - FELT, 0, 0.16) * (1 - outside));
    picture.air = house.focus?.row >= house.rows ? 0 : 0.0024 * clamp01(1 - outside * 1.15);
    picture.airAt = house.focus?.shift ?? [0, 0];
  }

  shows(point) {
    p.copy(point).project(this.camera);
    return Math.abs(p.x) < 0.75 && Math.abs(p.y) < 0.75 && p.z < 1 && p.z > -1;
  }
}
