// Dresses machines wherever they stand: in the box, on a bench, on the test floor. One Dressing for a scene.
//
//   const dressing = new Dressing(scene, { real: 3, round: 1, half, lid })      real, round: how many lamps may truly light their
//                                                                               surroundings (lamp.js). 0 on a bench, where a new light
//                                                                               would make the graphics card work out every surface again
//   dressing.wear(built, model, { onSound })      after buildModel(). Sets built.worn, which look.js takes along when items change
//   dressing.update(dt, camera, { machines: [{ built, power, speeds }], haze, wind })
//   dressing.event(built, e, quiet)               events of the tape: look, show, hit, flip
//   dressing.dispose()
import { Matrix4, Ray, Box3, Vector3 } from 'three';
import { Sound } from '../sound.js';
import { Loose } from './fly.js';
import { dress } from './index.js';
import { Light } from './lamp.js';
import { speak } from './voices.js';

Sound.speak = speak;                  // horns and bells: the sound of a fight leaves it to whoever brings them how they are worked out

const r = new Ray(), v = new Vector3(), hit = new Vector3();

export class Dressing {
  constructor(scene, { real = 3, round = 1, half = 2, lid = 1.6 } = {}) {
    Object.assign(this, { scene, half, lid, lamps: { real, round } });
    this.loose = new Loose(scene);
    this.light = null;
    this.all = new Set();
  }

  /** Is there anything for it to do? For whoever wants to know before the scene is compiled */
  static needed(models) { return models.some((model) => model?.looks?.length); }

  wear(built, model, options) { for (const step of this.steps(built, model, options)) void step; return built.worn ?? null; }

  /** The same a little at a time, for a copy that waits out of sight: hidden until somebody says worn.hide(false) */
  *steps(built, model, { quality = 'high', onSound = null, hidden = false, first = 0 } = {}) {
    if (!model.looks?.length) return;
    this.light ??= new Light(this.scene, this.lamps);
    const worn = dress(built, model.looks, { scene: this.scene, light: this.light, loose: this.loose, quality, onSound, first, slowly: true });
    built.worn = worn; this.all.add(worn); worn.gone = () => this.all.delete(worn);
    for (const step of worn.steps()) { void step; if (hidden) worn.hide(); yield; }
    if (hidden) worn.hide();
    if (worn.say.length) console.warn(`Looks that could not be made: ${worn.say.join(' | ')}`);
  }

  update(dt, camera, { machines = [], haze = 0.25, floor = 0, wind = null } = {}) {
    let solid = null;                                       // only when there is a laser, and then once for all of its rays
    const ray = (from, way) => this.reach(from, way, solid ??= this.solids(machines.map((x) => x.built)));
    for (const { built, power = 1, speeds = {} } of machines)
      if (built.worn && !built.worn.hidden) built.worn.update(dt, { camera, ray, haze, floor, wind, power, speeds });
    this.light?.update(camera);
    this.loose.update(dt, { floor });
  }

  // The boxes round everything a beam can meet, as they stand in this frame. A show laser asks for 60 rays
  solids(list) {
    const out = [];
    for (const built of list) for (const item of built.states) {
      if (!item.node.visible || item.spec.sticker) continue;
      const world = item.node.matrixWorld, box = new Box3(item.frame.min.clone().multiplyScalar(0.001), item.frame.max.clone().multiplyScalar(0.001));
      out.push({ world, back: new Matrix4().copy(world).invert(), box });
    }
    return out;
  }

  // How far a laser goes: to a wall of the box, or to the box round the first item in its way. Nobody sees that it stops 5 mm early
  reach(from, way, solid) {
    let far = way.z < 0 ? -from.z / way.z : way.z > 0 ? (this.lid - from.z) / way.z : 99;
    for (const k of ['x', 'y']) if (way[k]) far = Math.min(far, ((way[k] > 0 ? this.half : -this.half) - from[k]) / way[k]);
    for (const { world, back, box } of solid) {
      r.origin.copy(from); r.direction.copy(way); r.applyMatrix4(back);
      if (box.containsPoint(r.origin) || !r.intersectBox(box, hit)) continue;
      const d = v.copy(hit).applyMatrix4(world).distanceTo(from); if (d > 0.03) far = Math.min(far, d);
    }
    return Math.max(0.02, far);
  }

  event(built, e, quiet = false) {
    const worn = built?.worn; if (!worn) return;
    if (e.e === 'show') worn.show(e.id, e.value);
    else if (e.e === 'hit' && !quiet) worn.knock(Math.min(1.4, 0.2 + Math.sqrt(e.J ?? 0) / 14));
    else if (e.e === 'look') {
      if (e.why === 'loose') worn.hang(e.id); else worn.fall(e.id, { velocity: new Vector3().fromArray(e.v ?? [0, 0, 1]), quiet });
    }
  }

  clear() { this.loose.clear(); }
  dispose() { this.clear(); for (const worn of [...this.all]) worn.dispose(); this.light?.dispose(); this.light = null; }
}
