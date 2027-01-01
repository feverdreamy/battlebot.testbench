// The crate somebody brings down from the store. In their hands it is a Thing like every other; on the bench it is a carrier like a tray
// (house/bench/lying.js), so the bench takes the parts out of it one by one, and it is put away when it is empty.
import { Quaternion, Vector3 } from 'three';
import { Thing } from '../crew/motion.js';
import { makeTool } from '../crew/tools.js';
import { Carrier } from '../house/bench/lying.js';
import { lyingTurn } from '../house/bench/pieces.js';

export const CRATE = { w: 0.36, d: 0.25, high: 0.125, floor: 0.0085, wall: 0.012, bar: 0.1765, grip: 0.115, thick: 0.0088 };       // as tools.js makes it, in full size
const GAP = 0.006;

export function crateThing(parent) {
  const object = makeTool('crate'), thing = new Thing(parent, 'crate', object);
  object.children[0].scale.setScalar(1);                     // the tools are small, to fit the gloves; a crate has to hold real parts
  const bar = (side) => ({ how: 'bar', at: [side * CRATE.bar, 0, CRATE.grip], rod: [0, 1, 0], thick: CRATE.thick });
  return Object.assign(thing, { hold: bar(1), second: bar(-1) });
}

export class Basket extends Carrier {
  constructor() {
    super({ kind: 'crate', w: CRATE.w + 0.02, d: CRATE.d + 0.02, high: CRATE.high, dress: () => {} });
    Object.assign(this, { x: 0, y: 0, z: 0, deep: 0, tall: 0, thing: null });
    this.holder.name = 'crate';
  }

  // An empty one is what an empty tray is to the bench: somebody puts it away when they have a moment
  get kind() { return this.slots?.size === 0 && this.where === 'bench' ? 'tray' : 'crate'; }
  set kind(_) { /* it is a crate */ }

  // The next free place in it: in rows, the long side across, and then a layer on top. What is longer than the crate looks out of it.
  // → { p, q } in the frame of the crate, whose zero is under its floor
  lay(rec) {
    const flat = lyingTurn(rec.piece.size), wide = CRATE.w - 2 * CRATE.wall, deep = CRATE.d - 2 * CRATE.wall;
    if (this.x > 0 && this.x + flat.wide > wide) { this.y += this.deep + GAP; this.x = this.deep = 0; }
    if (this.y > 0 && this.y + flat.deep > deep) { this.z += this.tall; this.x = this.y = this.deep = this.tall = 0; }
    const middle = (at, long, room) => (long > room ? 0 : at + long / 2 - room / 2);
    const p = new Vector3(middle(this.x, flat.wide, wide), -middle(this.y, flat.deep, deep), CRATE.floor + this.z + flat.high / 2);
    this.x += flat.wide + GAP; this.deep = Math.max(this.deep, flat.deep); this.tall = Math.max(this.tall, flat.high);
    this.put(rec, { ...flat, at: new Vector3(p.x, p.y, p.z - CRATE.high / 2) });
    return { p, q: flat.q };
  }

  // Off the hands and onto the bench: from now on the bench has it. The holder's zero is the middle of the crate
  settle(thing) {
    this.thing = thing;
    const { group } = thing, turned = group.quaternion.dot(new Quaternion()) ** 2 < 0.5;      // carried the other way round: so are the places in it
    this.holder.add(group);
    group.position.set(0, 0, -CRATE.high / 2);
    group.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), turned ? Math.PI : 0);
    if (turned) for (const slot of this.slots.values()) { slot.at.x *= -1; slot.at.y *= -1; slot.q = group.quaternion.clone().multiply(slot.q); }
  }
}
