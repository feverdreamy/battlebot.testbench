// The impact driver for hands of this size: a pistol grip with its battery below, a motor, a short nose, a socket. Its frame: the middle of the
// grip at 0, the nose along +x, `high` above it. It has a stand of its own (works.js, tools) and is always put back there.
import { Group, Quaternion, Vector3 } from 'three';
import { Shape } from './kit.js';
import { SPOTS } from './plan.js';

export class Gun {
  constructor(parent, bay) {
    this.reach = 1.02; this.high = 0.40; this.node = new Group(); this.nose = new Group(); parent.add(this.node);
    const s = new Shape(), n = new Shape(), H = this.high, side = { rot: [0, 90, 0] };
    s.rod('pad', [0, 0, -0.30], [0, 0, 0.24], 0.074, { seg: 24 });
    s.block('dark', [0.01, 0, -0.37], [0.34, 0.20, 0.15], { bevel: 0.03 });
    s.block('linen', [0.01, 0.101, -0.37], [0.22, 0.006, 0.07], { bevel: 0.002 });
    s.block('dark', [0.115, 0, 0.13], [0.04, 0.05, 0.14], { bevel: 0.015 });
    s.turn('red', [[0, -0.34], [0.10, -0.34], [0.145, -0.31], [0.15, 0.10], [0.13, 0.14], [0.13, 0.24], [0.10, 0.30], [0, 0.30]], { at: [0, 0, H], ...side, seg: 40 });
    s.turn('dark', [[0.151, -0.27], [0.158, -0.265], [0.158, -0.20], [0.151, -0.195]], { at: [0, 0, H], ...side, seg: 40 });
    s.turn('steel', [[0, 0.30], [0.088, 0.30], [0.088, 0.35], [0.070, 0.38], [0.070, 0.74], [0, 0.74]], { at: [0, 0, H], ...side, seg: 32 });
    n.turn('steel', [[0, 0.74], [0.052, 0.74], [0.052, 0.80], [0.085, 0.83], [0.088, 0.84], [0.088, 1.015], [0.080, 1.02], [0.058, 1.02], [0.056, 0.96], [0, 0.96]], { at: [0, 0, H], ...side, seg: 32 });
    n.block('yellow', [0.92, 0.087, H], [0.06, 0.006, 0.03], { bevel: 0.001 });
    this.node.add(s.mesh(), this.nose); this.nose.add(n.mesh());
    const q = bay.out;
    this.rest = { at: new Vector3(bay.on(SPOTS.gun[0]) - q * 0.12, SPOTS.gun[1], 1.42 - H), dir: new Vector3(q, 0, 0) };
    this.home(); this.angle = 0;
  }
  home() { this.node.position.copy(this.rest.at); this.node.quaternion.copy(q0).setFromUnitVectors(X, this.rest.dir); if (this.rest.dir.x < 0) this.node.quaternion.setFromAxisAngle(Z, Math.PI); }
  // it turns while it drives
  turn(dt, on) { this.speed = (this.speed ?? 0) + ((on ? 22 : 0) - (this.speed ?? 0)) * (1 - Math.exp(-dt * 10)); this.angle += this.speed * dt; this.nose.position.set(0, 0, 0); this.nose.rotation.x = this.angle; const { high } = this; this.nose.position.set(0, Math.sin(this.angle) * high, high - Math.cos(this.angle) * high); }
}
const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), q0 = new Quaternion();
