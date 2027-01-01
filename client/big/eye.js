// Where one stands in the yard, and when the pictures run slower.
//
//   eyeAt(fighters, t, box, out) …   class Eye: a person's eyes behind a barrier, 1.6 to 2.2 m high, far away, with a long lens
//   new Pace(); pace.learn(events); pace.at(t) → 1 … 1/8       slow only while metal folds. Nothing that falls, rolls or lands is ever slowed
import { Vector3 } from 'three';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// ---------------------------------------------------------------------------------------------------------- time

export const SLOW = { most: 1 / 2, least: 1 / 8, over: 25000, apart: 20, back: 0.08 };

export class Pace {
  constructor() { this.forms = []; this.softs = []; this.hits = []; this.slow = []; }
  learn(events) {
    let news = false;
    for (const e of events) { const list = e.e === 'form' ? this.forms : e.e === 'soft' ? this.softs : e.e === 'hit' ? this.hits : null; if (list && !list.includes(e)) { list.push(e); news = true; } }
    if (news) this.choose();
  }
  choose() {
    this.slow = []; let last = -Infinity;
    for (const f of [...this.forms].sort((a, b) => a.t - b.t)) {
      if (!(f.spent > SLOW.over) || f.t - last < SLOW.apart) continue;
      const long = (f.ms ?? 50) / 1000, from = f.t - long;
      if (this.hits.some((h) => (h.on === f.side || h.by === f.side) && (h.floor || h.how === 'floor') && h.t > from - 0.12 && h.t < f.t + 0.02)) continue;       // it came down: that is never slowed
      this.slow.push({ from, to: f.t, scale: clamp(long / 0.5, SLOW.least, SLOW.most), side: f.side }); last = f.t;
    }
  }
  /** How fast the tape runs at t. From the first contact to the end of the folding, then back within 80 ms as one sees them. */
  at(t) { for (const s of this.slow) { if (t < s.from) break; if (t <= s.to) return s.scale; const back = SLOW.back * (1 + s.scale) / 2; if (t < s.to + back) return s.scale + (1 - s.scale) * ((t - s.to) / back); } return 1; }
  /** 1 while it runs slower: then nothing shakes. */
  still(t) { return clamp((1 - this.at(t)) * 4); }
  next(t) { return this.slow.find((s) => s.to > t) ?? null; }
}

// ---------------------------------------------------------------------------------------------------------- place

export const STAND = { low: 1.6, high: 2.2, near: 8, far: 15, least: 40, most: 52, late: 0.35, sharp: 60 }, STEP = 3;      // m, m, m, m, degrees across … , s

export class Eye {
  /** size: the box in metres. spots: places at the kerb where somebody would stand, the lens at the pane and in the middle between two posts (one every 3 m): so no
   *  post stands in the picture. None at the gate. Each has in view something whose size one knows. */
  constructor({ size = 24, spots = null, walls = 1.2 } = {}) {
    const h = size / 2 + 0.4, bay = (x) => (Math.round((x * size) / 2 / 3 - 0.5) + 0.5) * 3;
    this.size = size; this.walls = walls;
    this.spots = spots ?? [[h, bay(-0.4)], [bay(0.6), -h], [bay(-0.4), -h], [-h, bay(-0.35)], [-h, bay(0.4)], [bay(-0.3), h], [bay(0.4), h], [h, bay(0.35)]].map(([x, y], k) => ({ x, y, z: 1.72 + 0.09 * (k % 4) }));
    this.look = new Vector3(); this.from = new Vector3(); this.spot = null; this.known = [];
  }

  /** Where the eyes rest: between the machines, or on the one that has just been hit. `where(t)` gives [{ at: Vector3, size: m, weight }]. */
  frame(t, where) {
    const now = where(t - STAND.late), a = _a.set(0, 0, 0); let sum = 0; for (const w of now) { a.addScaledVector(w.at, w.weight); sum += w.weight; } a.divideScalar(sum || 1);
    let reach = 0; for (const w of now) reach = Math.max(reach, w.weight > 0.15 ? w.at.distanceTo(a) + w.size / 2 : 0);
    return { at: a, reach };
  }

  // Every STEP seconds of the tape it is decided anew whether to stay. Only the tape counts, not what was shown before: after a jump one stands
  // where one would have stood. `where` is asked for these moments only
  spotAt(t, where) {
    const n = Math.max(0, Math.floor(t / STEP)); for (let k = this.known.length; k <= n; k++) { const now = where(k * STEP), was = this.known[k - 1]; this.known[k] = was && this.score(was, now) > -5 ? was : this.best(now, was); }
    return this.known[n];
  }
  best(now, was = null) { let best = null, most = -Infinity; for (const s of this.spots) { const v = this.score(s, now) + (s === was ? 1.5 : 0); if (v > most) { most = v; best = s; } } return best; }
  score(s, now) {
    const { a, sum } = now.reduce((o, w) => { o.a.addScaledVector(w.at, w.weight); o.sum += w.weight; return o; }, { a: _b.set(0, 0, 0), sum: 0 }), x = a.x / (sum || 1), y = a.y / (sum || 1), d = Math.hypot(s.x - x, s.y - y), h = this.size / 2 + 0.4;
    // who looks along the wall they stand at sees posts and kerb, and what hits that wall is hidden behind it
    const ahead = Math.abs(Math.abs(s.x) - h) < 0.01 ? Math.abs(s.x - x) : Math.abs(s.y - y), along = Math.max(0, Math.acos(clamp(ahead / Math.max(d, 0.1))) - 0.7) * 14;
    // one machine in front of the other
    let hides = 0; for (let i = 0; i < now.length; i++) for (let k = i + 1; k < now.length; k++) { const p = now[i].at, q = now[k].at, turn = Math.atan2((p.x - s.x) * (q.y - s.y) - (p.y - s.y) * (q.x - s.x), (p.x - s.x) * (q.x - s.x) + (p.y - s.y) * (q.y - s.y)); hides = Math.max(hides, 5 * clamp(1 - Math.abs(turn) / 0.3)); }
    return -Math.abs(d - 10.5) - (d < STAND.near ? 6 : 0) - (d > STAND.far ? (d - STAND.far) * 2 : 0) - along - hides;
  }

  place(camera, t, where) {
    const { at, reach } = this.frame(t, where), s = this.spotAt(t, where), sway = 0.02; this.spot = s;
    this.from.set(s.x + sway * Math.sin(t * 0.7), s.y + sway * Math.sin(t * 0.53 + 1), clamp(s.z, STAND.low, STAND.high)); this.look.copy(at).setZ(Math.max(0.55, Math.min(1.5, at.z)));
    const far = this.from.distanceTo(this.look), need = (2 * Math.atan((reach * 1.12) / far) * 180) / Math.PI;     // across the picture
    const across = clamp(need, STAND.least, STAND.most), high = (2 * Math.atan(Math.tan((across * Math.PI) / 360) / camera.aspect) * 180) / Math.PI;
    camera.position.copy(this.from); camera.up.set(0, 0, 1); camera.lookAt(this.look); if (Math.abs(camera.fov - high) > 0.01) { camera.fov = high; camera.updateProjectionMatrix(); }
    return this;
  }
}
const _a = new Vector3(), _b = new Vector3();
