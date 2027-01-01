// The welding arm. It runs on a rail along the inner side of the machine, so it reaches a seam from the front as well as from the back, and works
// out its own angles from where the tip has to be. Measured in the frame of the bay (bay.js), like everything in there.
import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import { clamp, plain, Shape } from './kit.js';

const UPPER = 1.55, FORE = 1.50, TIP = 0.36, HIGH = 1.02;     // HIGH: of the shoulder above the floor
const RAIL = { o: -2.55, y: [-2.7, 2.9] };                     // own: between the machine and the containers
const UP = new Vector3(0, 0, 1), QUICK = 1.5;                  // m/s, of the tip on its way

export class Torch {
  constructor(parent, bay) {
    Object.assign(this, { parent, bay, on: 0, seam: null, lit: 0 });
    this.x = bay.on(RAIL.o);
    const rail = new Shape();
    for (const q of [-1, 1]) rail.block('steel', [this.x + q * 0.22, (RAIL.y[0] + RAIL.y[1]) / 2, 0.07], [0.07, RAIL.y[1] - RAIL.y[0] + 0.7, 0.08], { bevel: 0.01 });
    for (let k = 0; k <= 8; k++) rail.block('frame', [this.x, RAIL.y[0] - 0.2 + (k * (RAIL.y[1] - RAIL.y[0] + 0.4)) / 8, 0.02], [0.62, 0.12, 0.04], { bevel: 0.006 });
    this.rail = rail;
    const node = (shape) => { const g = new Group(); g.add(shape.mesh()); parent.add(g); return g; };
    const foot = new Shape();
    foot.block('dark', [0, 0, 0.17], [0.60, 0.60, 0.12], { bevel: 0.02 });
    foot.turn('yellow', [[0, 0.22], [0.23, 0.22], [0.24, 0.25], [0.19, 0.62], [0.18, 0.72], [0, 0.72]], { seg: 32 });
    this.foot = node(foot);
    const turret = new Shape();
    turret.turn('dark', [[0, 0], [0.18, 0], [0.18, 0.06], [0, 0.06]], { at: [0, 0, 0.72], seg: 32 });
    turret.block('yellow', [0, 0, 0.92], [0.28, 0.32, 0.30], { bevel: 0.06 });
    turret.rod('dark', [-0.19, 0, HIGH], [0.19, 0, HIGH], 0.115, { seg: 28 });
    this.turret = node(turret);
    this.upper = node(limb(UPPER, 0.125)); this.fore = node(limb(FORE, 0.095));
    const gun = new Shape();
    gun.rod('dark', [0, 0, 0], [0, 0, TIP * 0.55], 0.042, { seg: 18 });
    gun.rod('brass', [0, 0, TIP * 0.55], [0, 0, TIP * 0.88], 0.024, { r2: 0.016, seg: 16 });
    gun.rod('steel', [0, 0, TIP * 0.88], [0, 0, TIP * 0.97], 0.004, { seg: 6 });
    this.gun = node(gun);
    bay.hoses.add({ node: this.fore, p: [0, 0.13, FORE * 0.2], d: [0, 1, 0.2] }, { node: this.gun, p: [0, 0.05, TIP * 0.15], d: [0, 1, -0.3] }, 0.018, 1.8);
    bay.hoses.add({ node: this.foot, p: [-0.2, 0.2, 0.3], d: [0, 0.5, 1] }, { node: this.fore, p: [0, 0.13, FORE * 0.16], d: [0, 0.8, -0.6] }, 0.022, 3.2);
    this.arc = new Mesh(new SphereGeometry(0.012, 10, 8), new MeshBasicMaterial({ color: '#000' }));
    parent.add(this.arc);
    this.slide = 0; this.tip = new Vector3(); this.want = new Vector3(); this.way = new Vector3(0, 0, -1); this.aim = this.way.clone();
    this.home(); this.tip.copy(this.want); this.update(0);
  }

  home() { this.on = 0; this.path = null; this.goal = RAIL.y[1]; this.want.set(this.x + this.bay.out * 0.30, RAIL.y[1] - 0.75, 1.55); this.aim.set(this.bay.out * 0.4, -0.45, -0.8).normalize(); }

  // path: points of the seam (Vector3, in the bay). It goes to its first one and waits there
  start(path) {
    this.path = path; this.long = path.slice(1).map((p, k) => p.distanceTo(path[k])); this.whole = this.long.reduce((a, b) => a + b, 0) || 1;
    this.follow(0); this.on = 0;
  }
  get there() { return this.tip.distanceTo(this.want) < 0.015; }

  // k 0 … 1: how much of the seam is done
  follow(k) {
    let s = clamp(k) * this.whole, i = 0;
    while (i < this.long.length - 1 && s > this.long[i]) s -= this.long[i++];
    const p = this.path[i].clone().lerp(this.path[i + 1] ?? this.path[i], clamp(s / (this.long[i] || 1)));
    this.goal = clamp(p.y, ...RAIL.y);
    this.want.copy(p); this.want.z += 0.012;
    this.aim.set(p.x - this.x, (p.y - this.goal) * 0.6, 0).normalize().multiplyScalar(0.72).setZ(-0.70).normalize();
  }

  update(dt) {
    this.slide += clamp(this.goal - this.slide, -0.9 * dt, 0.9 * dt);
    const d = this.want.clone().sub(this.tip), far = d.length(), step = this.on ? far : Math.min(far, QUICK * dt, far * dt * 6 + 0.002);
    if (far > 1e-6) this.tip.addScaledVector(d, step / far);
    this.way.lerp(this.aim, 1 - Math.exp(-dt * 4)).normalize();
    this.foot.position.set(this.x, this.slide, 0); this.turret.position.copy(this.foot.position);
    this.bend();
    const flick = this.on ? 0.7 + Math.random() * 0.5 : 0;
    this.arc.position.copy(this.tip); this.arc.visible = this.on > 0; this.arc.material.color.set('#cfe0ff').multiplyScalar(260 * flick);
    if (this.on) this.burn(dt, flick);
  }

  bend() {
    const wrist = this.tip.clone().addScaledVector(this.way, -TIP), top = new Vector3(this.x, this.slide, HIGH), d = wrist.clone().sub(top), l = clamp(d.length(), 0.3, UPPER + FORE - 0.01), yaw = Math.atan2(-d.x, d.y);
    d.normalize();
    const c = clamp((UPPER * UPPER + l * l - FORE * FORE) / (2 * UPPER * l), -1, 1), side = new Vector3().crossVectors(UP, d).normalize(), up = new Vector3().crossVectors(d, side), a = Math.acos(c);
    const elbow = top.clone().addScaledVector(d, UPPER * Math.cos(a)).addScaledVector(up, UPPER * Math.sin(a));
    this.turret.rotation.z = yaw;
    aim(this.upper, top, elbow, side); aim(this.fore, elbow, wrist, side);
    this.gun.position.copy(wrist); this.gun.quaternion.setFromUnitVectors(UP, this.way);
  }

  burn(dt, flick) {
    const p = this.bay.world(this.tip), { sparks, dust } = this.bay.yard;
    this.bay.yard.glow(p, 26 * flick);
    if (Math.random() < dt * 80) sparks.fly(p, [this.bay.out * 0.5, -0.5, 0.35], 2, 2.4, 0.7);
    if (Math.random() < dt * 8) dust.puff(p, { v: [0, 0, 0.5], spread: 0.08, size: 0.13, life: 2.6, a: 0.12, colour: '#a9b3c4' });
  }
}

function limb(l, w) {
  const s = new Shape();
  s.slab('yellow', [
    [-w, 0], [-w * 0.8, -w * 0.7], [0, -w], [w * 0.8, -w * 0.7], [w, 0], [w * 0.66, l * 0.5], [w * 0.7, l], [w * 0.4, l + w * 0.6],
    [0, l + w * 0.7], [-w * 0.4, l + w * 0.6], [-w * 0.7, l], [-w * 0.66, l * 0.5],
  ], 0.13, { at: [-0.065, 0, 0], rot: [90, 0, 90], bevel: 0.03 });
  s.rod('dark', [-0.11, 0, l], [0.11, 0, l], w * 0.62, { seg: 24 });
  return s;
}

function aim(node, a, b, side) {
  const z = b.clone().sub(a).normalize(), x = side.clone().negate(), y = new Vector3().crossVectors(z, x);
  node.position.copy(a); node.matrix.makeBasis(x, y, z); node.quaternion.setFromRotationMatrix(node.matrix);
}
export { plain };
