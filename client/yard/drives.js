// A finished machine on its own wheels: it comes off the jacks and rolls out of the bay (box.js, enter). What turns is what the design lets turn:
// every link that carries a wheel goes round its own axle, as fast as the ground goes by under it.
import { Group, Quaternion, Vector3 } from 'three';
import { FLOOR } from './plan.js';

const M = 0.001;

export class Drives {
  constructor(bay) {
    const { stands, stage, yard, place } = bay, group = this.group = new Group();
    Object.assign(this, { bay, k: bay.k, mass: Math.round(stage.view.model.mass ?? [...stage.view.items.values()].reduce((s, i) => s + (i.mass ?? 0), 0)), gone: 0 });
    group.position.set(...place.machine, FLOOR); group.rotation.z = -Math.PI / 2; yard.scene.add(group);
    group.attach(stands.root);
    this.wheels = (stands.model?.links ?? []).filter((l) => l.wheel).map((l) => {
      const at = new Vector3(...l.at).multiplyScalar(M), axis = new Vector3(...l.axis).normalize();
      if (axis.y < 0) axis.negate();                          // so that forwards is the same for all of them
      return { node: stands.linkNode(l.id), at, axis, r: Math.max(0.03, at.z - stands.low) };
    });
  }

  // on by so many metres; backwards when it is less than nothing
  roll(metres) {
    this.gone += metres;
    for (const { node, at, axis, r } of this.wheels) {
      node.quaternion.copy(new Quaternion().setFromAxisAngle(axis, this.gone / r));
      node.position.copy(at).sub(at.clone().applyQuaternion(node.quaternion));
    }
  }

  // back into the bay, onto the jacks
  back() {
    this.gone = 0; this.roll(0);
    const { stands, group } = this.bay;
    group.add(stands.root); stands.root.position.set(0, stands.mid, stands.high - stands.low); stands.root.quaternion.copy(stands.turn);
    this.group.removeFromParent();
  }
}
