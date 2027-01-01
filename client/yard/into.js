// The hall in the picture of the house. Both are drawn into the same buffer with the same depths and then go through the same film, so
// that they are one place. The house draws its rooms one after the other (look-lab/picture.js, each); the hall is one more, with a scene
// of its own: another number of lamps in the scene of the house would have every one of its shaders made again.
import { plain } from './kit.js';

export class Pass {
  constructor(live, yard) {
    Object.assign(this, { live, yard, shift: [0, 0], scene: yard.scene });
    // the light in the air: the sun of the hall instead of that of the room
    const { picture } = live, run = picture.run.bind(picture);
    picture.run = (name, target, values) => run(name, target, name === 'air' && yard.seen ? { ...values, ...yard.air() } : values);
  }

  // Called before every drawing. The picture of depths is drawn first, with one material for everything: what is hidden from it has no body
  apply() {
    const { scene, yard, live } = this, only = live.picture.scene.overrideMaterial;
    if (only === scene.overrideMaterial) return;
    scene.overrideMaterial = only; scene.environment = only ? null : yard.light.sky;
    for (const { skin } of yard.bays) skin.material = only ? skin.userData.depth : plain;
    for (const o of yard.hidden) o.visible = !only && o.userData.gone !== true;
  }

  prepare() { this.yard.shadows(); }
}
