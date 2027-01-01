// Where things lie in a bay until they are needed: on the rollers in front of burner and saw, on the timbers behind them where the forklift sets
// down what comes from the store, and, when there is no more room, on the floor beside. In the frame of the bay (bay.js).
import { Group, Quaternion, Vector3 } from 'three';
import { boxIn, lieDown } from './grip.js';
import { LINES } from './plan.js';
import { bent } from './press.js';

const { burner: B, saw: S, racks: R } = LINES, GAP = 0.10, STEP = 0.10;
// [from, to] outwards, [from, to] back, how high it is there
const PLACES = {
  burner: { o: [B.rollers[0] + 0.05, B.rollers[1]], y: [B.y - B.wide / 2, B.y + B.wide / 2], z: B.high },
  saw: { o: [S.rollers[0] + 0.05, S.rollers[1]], y: [S.y - S.wide / 2, S.y + S.wide / 2], z: S.high },
  racks: { o: R.x, y: [R.y - R.deep / 2, R.y + R.deep / 2], z: R.high },
  floor: { o: [2.6, 8.2], y: [4.9, 6.6], z: 0 },
  // what comes out of the press: on the end of the timbers that is next to it
  out: { o: R.x, y: [R.y - R.deep / 2, R.y + R.deep / 2], z: R.high, far: true },
};

// One thing that lies somewhere. The names are those of the trays on a bench (house/bench/lying.js), for which Seen was made
class Spot {
  constructor(parent, rec, { x, y, z, w, d, h, q }) {
    Object.assign(this, { kind: 'tray', where: 'bench', rec, x, y, w, d, slots: new Map() });
    this.holder = new Group(); this.holder.position.set(x, y, z); parent.add(this.holder);
    this.slot = { at: new Vector3(0, 0, h / 2), q, wide: w, deep: d, high: h }; this.slots.set(rec, this.slot);
    this.spot = { x, y };
  }
  slotOf() { return this.slot; }
}

export class Lying {
  constructor(bay, parent) { Object.assign(this, { bay, parent, spots: new Map(), carriers: [] }); }

  // ---- what Seen asks (house/bench/seen.js)
  holding(rec) { return this.spots.get(rec) ?? null; }
  leave(rec) { const s = this.spots.get(rec); if (s) { this.spots.delete(rec); this.waiting = s; if (!s.holder.children.length) s.holder.removeFromParent(); else this.old = [...(this.old ?? []), s]; } }
  drop(jig) { this.carriers = this.carriers.filter((c) => c !== jig); jig.holder?.removeFromParent(); }
  place() {}
  stands() {}

  // How it lies: what is made here on its flat side, what comes from the store as it will stand in the machine
  turnOf(rec) { return rec.of?.kind === 'part' || rec.kind === 'loose' ? lieDown(rec.piece.size, this.bay.stands.turn) : this.bay.stands.turn.clone(); }

  room(rec) {
    const q = this.turnOf(rec), size = boxIn(rec.piece.size, q), own = rec.of?.kind === 'part' || rec.kind === 'loose', plate = Math.min(size.x, size.y) > 0.24 && size.z < 0.06;
    if (rec.of?.damage) {
      // A clear strip of floor beside the jacks, ahead of the rollers and the saw.
      const beside = { o: [1.65, 5.9], y: [-4.65, -3.25], z: 0 };
      return this.lay(rec, q, size, [beside, PLACES.floor, PLACES.racks]);
    }
    const order = own && bent(rec) ? ['out', 'floor', 'burner'] : !own ? ['racks', 'floor', 'burner'] : plate ? ['burner', 'floor', 'racks'] : ['saw', 'burner', 'racks', 'floor'];
    return this.lay(rec, q, size, order.map((name) => PLACES[name]));
  }

  // The free place nearest to the machine
  lay(rec, q, size, places) {
    for (const place of places) {
      const at = this.freeIn(place, size.x, size.y);
      if (at) return this.put(rec, q, size, at, place.z);
    }
    const last = places.at(-1), k = this.spots.size;                     // no room anywhere: on top of what lies there. A match never has that many parts
    return this.put(rec, q, size, [this.bay.on(last.o[0] + 0.6 + (k % 5)), last.y[0] + 0.5], last.z + 0.4);
  }
  put(rec, q, size, [x, y], z) { const spot = new Spot(this.parent, rec, { x, y, z, w: size.x, d: size.y, h: size.z, q }); this.spots.set(rec, spot); return spot; }

  freeIn({ o, y: [y0, y1], far }, w, d) {
    const taken = [...this.spots.values(), ...(this.kept ?? [])], fits = (x, y) => taken.every((t) => Math.abs(t.x - x) > (t.w + w) / 2 + GAP || Math.abs(t.y - y) > (t.d + d) / 2 + GAP);
    if (d > y1 - y0 + 0.4) return null;
    for (let n = 0; n <= (o[1] - o[0] - w) / STEP + 1e-6; n++) {
      const a = far ? o[1] - w / 2 - n * STEP : o[0] + w / 2 + n * STEP;
      for (let b = Math.min((y0 + y1) / 2, y0 + d / 2); b <= Math.max((y0 + y1) / 2, y1 - d / 2) + 1e-6; b += STEP) if (fits(this.bay.on(a), b)) return [this.bay.on(a), b];
    }
    return null;
  }

  // Room for everything the forklift brings, side by side as it stands on the forks. → the middle, or null
  forLoad(w, d) {
    const [y] = [(PLACES.racks.y[0] + PLACES.racks.y[1]) / 2];
    return this.freeIn({ o: PLACES.racks.o, y: [y - d / 2 - 0.01, y + d / 2 + 0.01] }, w, d) ?? null;
  }

  tidy() { this.old = (this.old ?? []).filter((s) => { if (s.holder.children.length) return true; s.holder.removeFromParent(); return false; }); }
}
export { PLACES, Quaternion };
