// Pictures that nobody sees on the screen: what an agent sees of its own work. Only its own room is drawn, with its own light, its own
// shadows and what stands on its own bench; nobody else's room, robot or shelf is ever made visible while such a picture is taken.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { Picture } from '../look-lab/picture.js';
import { tagNumber, W } from './plan.js';

const TURNS = 10;                                            // pictures laid over each other: smooth edges, no grain in the shade
const V = (p) => new Vector3(...p), { clamp } = MathUtils;
const INSIDE = 0.12;                                         // metres kept to the walls. Only through the open front one may step back

export class Booth {
  constructor(live) {
    this.live = live;
    this.camera = new PerspectiveCamera(36, 4 / 3, 0.02, 30); this.camera.up.set(0, 0, 1);
    this.picture = Object.assign(new Picture(live.renderer, live.scene, this.camera, live.light), { grain: 0, air: 0, aperture: 99, exposure: 0.63 });
  }

  take(room, { from = [-0.50, -1.20, 1.16], at = [-0.03, 0.10, 0.80], size: [w, h] = [960, 720] } = {}) {
    const { live, picture, camera } = this, { house, renderer } = live, [x, z] = room.shift;
    if (picture.size.x !== w || picture.size.y !== h) picture.resizeOwn(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const [fx, fy, fz] = from, eye = [clamp(fx, W.x0 + INSIDE, W.x1 - INSIDE), Math.min(fy, W.y1 - INSIDE), clamp(fz, INSIDE, W.h - INSIDE)];
    camera.position.copy(V(eye)).add(V([x, 0, z])); camera.lookAt(V(at).add(V([x, 0, z])));
    const main = live.picture, was = { far: house.far, redraw: house.redraw, fine: house.fine, at: house.at, fade: room.fade.slice(), lit: room.lit, here: room.here, bright: house.bright, street: house.street };
    // as if one stood in the room: every wall is there, the light is on
    Object.assign(house, { far: false, fine: room, picture, at: camera.position.clone(), bright: 1, street: 0 });
    // The front wall is out of the way as soon as one stands before it or in it: otherwise one photographs its window from outside
    room.fade.fill(1); if (fy < W.y0 + INSIDE) room.fade[tagNumber('front')] = 0;
    room.lit = room.here = 1;
    Object.assign(picture, { hidden: main.hidden, posed: () => (room.maker?.present ? room.maker.crew.posed() : []), on: V(at).add(V([x, 0, z])), frame: 0, fresh: true, last: 0 });
    picture.rooms = [{ shift: room.shift, apply: () => house.turnToRoom(room), prepare: () => house.shadowsOf(room) }];
    const photograph = () => { for (let k = 0; k < TURNS; k++) picture.render(k / 60); }, dressed = room.maker?.bench.dressed;
    if (dressed) dressed.whole(photograph); else photograph();              // with everything it wears, also what the hands have still to put on
    room.fade.set(was.fade); room.lit = was.lit; room.here = was.here;
    Object.assign(house, { far: was.far, redraw: was.redraw, fine: was.fine, at: was.at, bright: was.bright, street: was.street, picture: main });
    main.fresh = true;
    return this.develop(renderer, w, h);
  }

  // From the card into a canvas, the right way up
  develop(renderer, w, h) {
    const raw = new Uint8Array(w * h * 4), image = new ImageData(w, h);
    renderer.readRenderTargetPixels(this.picture.out, 0, 0, w, h, raw);
    for (let y = 0; y < h; y++) image.data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    for (let k = 3; k < image.data.length; k += 4) image.data[k] = 255;
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  }
}
