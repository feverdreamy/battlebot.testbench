// The tools of one worker: a tote on the bench with everything standing in it, a small power supply where the cords come from, a tin of screws,
// and for whatever is too big for the tote (or when several pairs of hands want the same tool) the oldest trick there is: from behind the back.
import { Group, Matrix4, Quaternion } from 'three';
import { Strand } from './fx.js';
import { Thing, V, vec } from './motion.js';
import { Rack } from './rack.js';
import { Shapes } from './shapes.js';
import { TOOLFIT } from './sizes.js';
import { KIT, makeTool, multimeterSpot, slot, tin, TOOLS, tote } from './tools.js';

const UP = V(0, 0, 1), PAST = V(), X = V(), Y = V(), Z = V(), m = new Matrix4();
const SUPPLY = [0.275, 0.02, 0], TIN = [0.262, -0.13, 0];      // beside the tote: what the cords come from, and the screws
const CORDS = { rubber: '#1d1e22', black: '#24262b', orange: '#e8661a', red: '#c92f28' };

function supply() {
  const p = new Shapes();
  p.block('teal', [0, 0, 0.034], [0.085, 0.12, 0.062], 0.008).block('grip', [0, 0, 0.004], [0.089, 0.124, 0.008], 0.003).block('glass', [0, -0.0605, 0.046], [0.054, 0.002, 0.021], 0.0006).block('lit', [0, -0.0617, 0.046], [0.045, 0.0008, 0.013], 0.0002);
  p.rod('dark', [0, -0.06, 0.018], [0, -0.071, 0.018], 0.0095, 0.0085).rod('brass', [-0.028, -0.06, 0.016], [-0.028, -0.068, 0.016], 0.0042).rod('red', [0.028, -0.06, 0.016], [0.028, -0.068, 0.016], 0.0042);
  return p.done('supply');
}

export class ToolBox {
  // at: where it stands (Vector3 on the bench top), turn: which way round (radians), side: is there a tote at all
  constructor(worker, { at = null, turn = 0, colour = 'red' } = {}) {
    Object.assign(this, { worker, things: [], spares: 0 });
    this.group = new Group();
    this.group.name = 'tool box';
    worker.crew.still.add(this.group);
    this.q = new Quaternion().setFromAxisAngle(V(0, 0, 1), turn);
    this.at = at ? vec(at) : null;
    if (!this.at) return;
    this.group.position.copy(this.at); this.group.quaternion.copy(this.q); this.group.scale.setScalar(TOOLFIT);
    const box = tote(colour), unit = supply(), screws = this.tin = tin();
    unit.position.set(...SUPPLY); screws.position.set(...TIN);
    const meter = makeTool('multimeter');
    meter.children[0].scale.setScalar(1);                       // the group it hangs in is scaled as a whole
    meter.position.set(...multimeterSpot.at); meter.rotation.set(...multimeterSpot.turn);
    this.group.add(box, unit, screws, meter);
    this.rack = new Rack(this.group);
    for (const still of [box, unit, screws, meter]) { this.rack.add('box', still); still.removeFromParent(); }
    for (const name of KIT) this.own(name);
  }

  own(name) {
    const place = slot(name), thing = this.make(name, this.worker.crew.still);
    m.makeBasis(X.crossVectors(vec(place.y, Y), vec(place.z, Z)).normalize(), Y, Z);
    const turn = new Quaternion().setFromRotationMatrix(m), at = vec(place.at).multiplyScalar(TOOLFIT);
    thing.home = (p, q) => { p.copy(at).applyQuaternion(this.q).add(this.at); q.copy(this.q).multiply(turn); };
    thing.stands = true;
    thing.home(thing.p, thing.q);
    thing.put(thing.p, thing.q);
    this.rack.add(thing.name, thing.group);
    return thing;
  }

  make(name, parent = this.worker.crew.group) {
    const thing = new Thing(parent, name, makeTool(name));
    Object.assign(thing, { hold: TOOLS[name].hold, second: TOOLS[name].second, tool: thing.object.userData });
    this.things.push(thing);
    return thing;
  }

  // The tool of that name that nobody is using. If there is none it comes from behind the back, or from the places that whoever knows
  // the bench has named: hidden { R, L }, for the right hand and for the left one and all extra hands
  get(name, spare = false) {
    let thing = this.things.find((t) => t.name === name && !t.user && !(t.hung && !t.handy && spare));
    if (!thing) {
      thing = this.make(name);
      const { hidden } = this, turn = () => this.worker.figure.yaw - Math.PI / 2;
      thing.home = (p, q) => {
        q.setFromAxisAngle(UP, turn());
        if (hidden) { p.copy(hidden[spare || thing.side === 'L' ? 'L' : 'R']); return; }
        const f = this.worker.figure, r = f.radius;
        p.copy(f.pos).addScaledVector(f.right, (thing.side === 'L' ? -0.95 : 0.95) * r).addScaledVector(f.forward, -0.75 * r).addScaledVector(f.up, -0.3 * r);
      };
      thing.group.visible = false;
      thing.home(thing.p, thing.q);
      thing.put(thing.p, thing.q);
    }
    return thing;
  }

  // where the cord of a tool is plugged in
  socket(name, out) {
    const f = this.worker.figure;
    if (!this.at) return out.copy(f.pos).addScaledVector(f.forward, -0.6 * f.radius).setZ(f.pos.z - 1.2 * f.radius);
    if (name.startsWith('probe')) return this.of(out.set(...multimeterSpot.at).add(V(name === 'probered' ? 0.018 : -0.018, -0.045, 0.03)));
    return this.of(out.set(SUPPLY[0] + (name === 'iron' ? 0 : name === 'torch' ? 0.028 : -0.028), SUPPLY[1] - 0.075, 0.018));
  }

  // the place a screw is taken from
  screws(out) {
    const f = this.worker.figure;
    if (!this.at) return out.copy(f.pos).addScaledVector(f.right, -0.75 * f.radius).addScaledVector(f.up, -0.75 * f.radius).addScaledVector(f.forward, 0.7 * f.radius);
    return this.of(out.set(TIN[0], TIN[1], 0.02));
  }

  // a place in the box (its own metres) -> in the hall
  of(p) { return p.multiplyScalar(TOOLFIT).applyQuaternion(this.q).add(this.at); }

  step(dt) {
    for (const thing of this.things) {
      if (!thing.user && !thing.homed && !thing.hung) this.sendHome(thing);
      if (thing.group.visible || thing.user) thing.step(dt);
      if (thing.user) thing.homed = false;
      if (thing.tool?.spin && thing.turning) thing.tool.spin.rotation[thing.tool.axis ?? 'z'] += thing.turning * dt;
      if (thing.stands) this.rest(thing);
      this.cord(thing);
    }
    this.rack?.step();
  }

  // a tool that stands in its place is drawn with the others
  rest(thing) {
    const still = !thing.user && thing.there && thing.p.distanceToSquared(this.spot(thing)) < 1e-6;
    if (still === thing.still) return;
    thing.still = still; thing.object.visible = !still;
    this.rack.show(thing.name, still);
  }

  // nobody has it any more, but it is not in its place (whoever had it was interrupted)
  sendHome(thing) {
    thing.homed = true; thing.turning = 0;
    if (thing.p.distanceTo(thing.stands ? this.spot(thing) : thing.p) > 0.004) thing.to(thing.home, { time: 0.4 });
    if (!thing.stands) thing.group.visible = false;
  }
  spot(thing) { thing.home(X, thing.gq); return X; }

  cord(thing) {
    const { cord, corded } = TOOLS[thing.name];
    if (!cord || this.cordless?.has(thing.name)) return;
    const on = thing.group.visible && (thing.user || thing.stands);
    if (thing.cord) thing.cord.visible = on;
    if (!on || (thing.cord && !thing.user && thing.laid)) return;            // a cord that lies still is not drawn anew
    thing.cord ??= new Strand(this.worker.crew.still, { colour: CORDS[corded], most: 26, sides: 7 });
    thing.point(cord, X);
    thing.way(TOOLS[thing.name].hold.way ?? [0, 1, 0], Y);
    const thick = thing.name === 'torch' ? 0.0055 : thing.name === 'grinder' ? 0.004 : 0.0025, floor = this.at ? this.at.z : -9, f = this.worker.figure;
    // in use it goes past the side of whoever holds it, so it never lies across the robot
    if (thing.user && this.at) thing.cord.trail(X, this.socket(thing.name, Z), thick, { out: Y, floor, past: PAST.copy(f.pos).addScaledVector(f.right, (thing.side === 'L' ? -1.12 : 1.12) * f.radius).addScaledVector(f.forward, 0.35 * f.radius).addScaledVector(f.up, -0.5 * f.radius) });
    else thing.cord.hang(X, this.socket(thing.name, Z), thick, { slack: thing.user ? 0.34 : 0.2, out: Y, floor });
    thing.laid = !thing.user && thing.there;
  }

  dispose() { this.rack?.dispose(); for (const t of this.things) { t.remove(); t.cord?.dispose(); } this.group.removeFromParent(); }
}
