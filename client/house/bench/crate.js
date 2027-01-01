// What the agent has taken from the store and not built in yet. It lies on trays like everything else, as the parts of the shelf
// (`stock(id)` makes one); when one of them is picked up to be fitted, it is that piece of the robot from then on.
import { Vector3 } from 'three';

export class Crate {
  constructor({ shown, seen, lying, stock }) { Object.assign(this, { shown, seen, lying, stock, have: [], given: [], version: -1 }); }

  body(id) {
    const made = this.stock(id);
    return made && { kind: 'stock', id, node: made.holder, piece: { holder: made.holder, size: made.size, mid: new Vector3() }, still: true };
  }

  // A tray with things of the store on it stands on the bench now
  landed(carrier) { for (const rec of carrier.slots.keys()) if (rec.kind === 'stock' && !this.have.includes(rec)) this.have.push(rec); }

  // One of them becomes a piece of the robot. e: the effect that says so
  give(e) {
    const rec = this.have.find((r) => r.id === e.crate);
    if (!rec) return null;
    this.have.splice(this.have.indexOf(rec), 1);
    this.given.push({ key: e.key, id: rec.id });
    this.seen.expect(e.key, this.seen.recast(rec, e.of, e.kind));
    return rec;
  }

  // Nobody has seen how it got here, or that it was put back: then it is simply there, or gone
  sync() {
    const { shown } = this;
    if (shown.version === this.version) return;
    this.version = shown.version;
    this.given = this.given.filter((g) => !shown.has(g.key));
    const ids = new Set([...shown.crate.keys(), ...this.have.map((r) => r.id)]);
    for (const id of ids) {
      const waiting = this.given.filter((g) => g.id === id).length, mine = this.have.filter((r) => r.id === id);
      for (let n = mine.length + waiting; n < (shown.crate.get(id) ?? 0); n++) this.add(id);
      for (let n = mine.length + waiting; n > (shown.crate.get(id) ?? 0) && mine.length; n--) this.remove(mine.pop());
    }
  }

  add(id) {
    const rec = this.body(id);
    if (!rec) return;
    this.have.push(rec);
    const carrier = this.lying.room(rec, [0, 0, 1]), slot = carrier.slotOf(rec);
    carrier.holder.add(rec.node);
    rec.node.position.copy(slot.at);
    rec.node.quaternion.copy(slot.q);
  }

  remove(rec) { this.lying.leave(rec); rec.node.removeFromParent(); this.have.splice(this.have.indexOf(rec), 1); }
}
