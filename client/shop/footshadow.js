// The soft round shadow under somebody who is on their way, on whatever floor is below them: the light of the rooms is baked and knows
// nothing of them, and without it they float. The higher they are, the wider and fainter it is.
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { W } from '../house/plan.js';

const DARK = 0.62, OVER = 0.004;                             // metres above the floor, so that the two do not flicker
let picture = null;

function round() {
  if (picture) return picture;
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d'); canvas.width = canvas.height = 128;
  const soft = ink.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, dark] of [[0, 1], [0.35, 0.82], [0.65, 0.34], [1, 0]]) soft.addColorStop(at, `rgba(0, 0, 0, ${dark})`);
  ink.fillStyle = soft; ink.fillRect(0, 0, 128, 128);
  return (picture = new CanvasTexture(canvas));
}

export class FootShadow {
  // layer: of what has no place in the picture of depths (look-lab/picture.js)
  constructor(parent, layer) {
    this.mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: round(), color: 0x000000, transparent: true, depthWrite: false }));
    this.mesh.layers.set(layer); this.mesh.renderOrder = 1; this.mesh.name = 'shadow on the floor'; parent.add(this.mesh);
  }

  // figure: crew/figure.js. lift: height of its platform in the metres of the place they are in
  step(figure, lift) {
    const { x, y, z } = figure.pos, { shaft } = W, onLift = Math.abs(x - shaft.x) < shaft.w / 2 && Math.abs(y - shaft.y) < shaft.w / 2;
    const floor = onLift ? lift : 0, high = Math.max(0, z - floor - figure.radius), wide = figure.radius * (3.0 + high * 1.6);
    this.mesh.position.set(x, y, floor + OVER); this.mesh.scale.set(wide, wide, 1);
    this.mesh.material.opacity = DARK * Math.max(0, 1 - high / 1.3) * figure.form;
  }
}
