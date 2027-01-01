// What turns with what. The model says it (model.drives and model.ropes, SPEC.md section 7): the shaft of a motor, the pinion on it, the drum of
// a winch and its rope all follow the link they move, so that the picture shows the machine working the way it really does.
import { CatmullRomCurve3, Matrix4, Mesh, Quaternion, TubeGeometry, Vector3 } from 'three';
import { coilPath } from '../../core/ropes.js';
import { Strut, Tether } from './motion.js';
import { raw } from './parts.js';
import { geometryOf, skinOf } from './skin.js';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU);

// Fills owner.motors, owner.struts, owner.tethers and owner.moved from the drives. False when the model does not have them (tapes from before)
export function readDrives(owner) {
  const { model, linkList: links } = owner; if (!Array.isArray(model.drives)) return false;
  const at = (id) => (typeof id === 'number' ? id : links.findIndex((l) => l.id === id)), v = (p) => new Vector3().fromArray(p);
  for (const d of model.drives) {
    const link = links[at(d.to)], item = owner.byId.get(d.from); if (!link) continue; const axis = v(link.axis ?? [0, 1, 0]).normalize();
    if (d.base && d.tip && item && (d.type === 'ram' || d.type === 'spring')) owner.struts.push(strutBetween(owner, item, d, at));
    else if (d.type === 'direct' || d.type === 'servo') { if (item) owner.motors.push({ item, link, axis, ratio: 1 }); }
    else if (d.type === 'gear' || d.type === 'rack') gears(owner, d, link, axis, item);
    else if (d.plate && owner.byId.has(d.plate)) halves(owner, d, link, axis, links[at(d.fromLink)] ?? link);
    if (link.type !== 'spin' && !['ram', 'spring', 'latch', 'winch'].includes(d.type) && !owner.moved.some((m) => m.link === link)) owner.moved.push({ link, node: owner.links.get(link.id), axis, angle: 0 });
  }
  for (const r of model.ropes ?? []) {
    const pin = { id: r.id, at: r.base, at2: r.tip, a: at(r.on[0]), b: at(r.on[1]), d: r.od, length: r.length }, d = model.drives.find((x) => x.id === r.id);
    owner.tethers.push(r.drum ? new Winch(owner, pin, r.drum, owner.byId.get(d?.driver ?? r.drum.item), owner.byId.get(d?.from)) : new Tether(owner, pin));
  }
  return true;
}

function strutBetween(owner, item, d, at) {                 // the body of a ram sits on one of the two links, the rod reaches for the other
  const [a, b] = d.on.map(at), mine = item.spec.link === b ? 1 : 0, ends = [d.base, d.tip].map((p) => new Vector3().fromArray(p));
  return new Strut(owner, item, null, ends, { k: 1 - mine, link: mine ? a : b });
}

// A clutch stands still, and its two halves turn each with its own shaft. A brake has only the one
function halves(owner, d, link, axis, before) {
  const item = owner.byId.get(d.plate); owner.motors.push({ item, link, axis, ratio: 1, half: 'follow' });
  if (d.type === 'clutch') owner.motors.push({ item, link: before, axis: new Vector3().fromArray(before.axis ?? [0, 1, 0]).normalize(), ratio: 1, half: 'spin' });
}

// A pinion goes the other way round than the wheel it drives, unless it runs inside it
function gears(owner, d, link, axis, motor) {
  const pinion = owner.byId.get(d.driver), wheel = owner.byId.get(d.driven), own = (pinion ?? motor)?.frame.z; if (!own) return;
  const level = Math.abs(own.dot(axis)) > 0.9, off = pinion ? pinion.frame.origin.clone().sub(new Vector3().fromArray(link.at)) : new Vector3(); off.addScaledVector(axis, -off.dot(axis));
  const inside = wheel && off.length() < wheel.frame.radius * 0.9, ratio = d.ratio * (link.type === 'slide' || !level ? d.sense ?? 1 : inside ? 1 : -1), about = level ? axis : own;
  owner.motors.push({ item: motor, pinion, link, axis: about, ratio });
}

// How far a link has turned (rad) or slid (m) from where it was built
export function turned(owner, { link, node, axis, angle }) {
  if (owner.free.has(link.id) && link.parent >= 0) {        // it stands on its own: compare it with what carries it
    const up = owner.linkNodes[link.parent]; if (link.type === 'slide') return _p.copy(node.position).sub(up.position).applyQuaternion(_q.copy(up.quaternion).invert()).dot(axis);
    _q.copy(up.quaternion).invert().multiply(node.quaternion);
  } else { if (link.type === 'slide') return node.position.dot(axis); _q.copy(node.quaternion); }
  return angle + wrap(2 * Math.atan2(_q.x * axis.x + _q.y * axis.y + _q.z * axis.z, _q.w) - angle);
}
const _q = new Quaternion(), _p = new Vector3(), _w = new Vector3(), _u = new Vector3(), _s = new Vector3(), _inverse = new Matrix4();

// A rope that comes off a drum. While it holds, it is taut from the drum to the other end, and the drum turns as it comes and goes.
class Winch extends Tether {
  constructor(owner, pin, drum, item, motor) {
    super(owner, pin, { steel: true }); this.drum = item; this.motor = motor; this.r = (drum.r + pin.d / 2) / 1000; this.axis = new Vector3().fromArray(drum.axis).normalize(); this.at = new Vector3().fromArray(drum.at).multiplyScalar(0.001);
    this.over = 1; this.over = Math.sign(this.leave(this.b, _u).sub(this.at).dot(_w.copy(this.a).sub(this.at))) || 1;            // over the top or underneath, as it was built
    this.way = Math.sign(_s.crossVectors(this.axis, _w.copy(this.a).sub(this.at)).dot(_p.copy(this.b).sub(this.a))) || 1; this.first = this.a.distanceTo(this.b); this.angle = 0;
    const path = coilPath(drum, pin.d).map((p) => new Vector3().fromArray(p)), coil = new Mesh(geometryOf([skinOf(new TubeGeometry(new CatmullRomCurve3(path), path.length * 2, pin.d / 2, 7), { ...raw('steel-stainless'), bevel: false })]), owner.smallMaterial);
    coil.castShadow = coil.receiveShadow = true; (item?.node ?? owner.linkNodes[pin.a] ?? owner.root).add(coil); this.coil = coil;
  }

  // where a straight rope to p (m, in the frame of the link the drum is on) leaves the drum
  leave(p, out) {
    const way = _p.copy(p).sub(this.at); way.addScaledVector(this.axis, -way.dot(this.axis)); const d = way.length(); if (d <= this.r) return out.copy(this.at);
    way.divideScalar(d); out.crossVectors(this.axis, way).multiplyScalar(this.over * this.r * Math.sqrt(1 - (this.r / d) ** 2)); return out.addScaledVector(way, (this.r * this.r) / d).add(this.at);
  }

  ends() {
    const { owner, pin } = this, up = owner.linkMatrix(pin.a, 0), b = this.to.copy(this.b).applyMatrix4(owner.linkMatrix(pin.b, 1)), a = this.leave(_w.copy(b).applyMatrix4(_inverse.copy(up).invert()), this.from); a.applyMatrix4(up); return [a, b];
  }

  step(dt, gravity, floor) {
    super.step(dt, gravity, floor); if (this.parted) return;
    const angle = (this.way * (this.from.distanceTo(this.to) - this.first)) / this.r, speed = dt > 0 ? (angle - this.angle) / dt : 0; this.angle = angle;
    if (this.drum) this.owner.turnItem(this.drum, this.axis, angle, speed, 1 / 120); if (this.motor) this.owner.turnShaft(this.motor, this.axis, angle, speed, 1 / 120);
  }
}
