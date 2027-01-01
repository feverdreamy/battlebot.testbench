// What came off: small light things that fly, bounce twice and lie there. They touch nothing but the floor and the walls, and
// nobody's
// robot is slowed down by a paper hat. Larger or heavier things are the simulation's business (sim/fun.js says which).
//   new Loose(scene)     .throw(node, { at, velocity, turn, radius, kg, light })     .update(dt, { floor, wind })     .clear()
import { Quaternion, Vector3 } from 'three';

const { hypot, max, min } = Math, v = new Vector3(), q = new Quaternion(), any = (a) => (Math.random() - 0.5) * 2 * a;

export class Loose {
  constructor(scene, { most = 60 } = {}) { this.scene = scene; this.most = most; this.list = []; }

  /** node: stands with its middle at 0. light: 0 falls like a stone, 1 like a feather */
  throw(node, { velocity = new Vector3(0, 0, 1), radius = 0.02, low = radius, light = 0.2, dispose = null } = {}) {
    this.scene.add(node);
    const one = {
      node, v: velocity.clone().add(v.set(any(0.7), any(0.7), 0.6 + Math.random())), w: new Vector3(any(14), any(14), any(14)),
      radius, low: max(0.002, low), light, still: 0, dispose
    };
    this.list.push(one); if (this.list.length > this.most) this.remove(this.list[0]); return one;
  }
  remove(one) { this.list = this.list.filter((x) => x !== one); one.node.removeFromParent(); one.dispose?.(); }

  update(dt, { floor = 0 } = {}) {
    const steps = max(1, min(4, Math.ceil(dt / 0.008))), h = dt / steps;
    for (const one of this.list) {
      if (one.still > 0.5) continue; const { node, v: speed, w } = one, p = node.position, drag = 0.15 + one.light * 3.2;
      for (let k = 0; k < steps; k++) {
        const s = speed.length();
        speed.multiplyScalar(1 / (1 + drag * h * (0.4 + s * 0.3)));
        speed.z -= 9.81 * h;
        if (one.light > 0.5) {
          speed.x += Math.sin(p.z * 21 + one.radius * 900) * one.light * 7 * h;
          speed.y += Math.cos(p.z * 17) * one.light * 7 * h;
        }
        p.addScaledVector(speed, h);
        const a = w.length() * h;
        if (a > 1e-5) node.quaternion.premultiply(q.setFromAxisAngle(v.copy(w).normalize(), a));
        w.multiplyScalar(1 - one.light * h * 2);
        // it comes to rest on its flat side: the nearer it is to lying, the lower it may sink
        const reach = one.low + (one.radius - one.low) * min(1, hypot(w.x, w.y) * 0.12);
        if (p.z < floor + reach) {
          p.z = floor + reach;
          if (speed.z < 0) speed.z *= -0.32 * (1 - one.light);
          speed.x *= 0.86;
          speed.y *= 0.86;
          w.multiplyScalar(0.8);
          w.x += -speed.y * 2 * h;
          w.y += speed.x * 2 * h;
        }
      }
      one.still = speed.length() < 0.05 && p.z < floor + one.radius * 1.1 ? one.still + dt : 0;
    }
  }
  clear() { for (const one of [...this.list]) this.remove(one); }
}
