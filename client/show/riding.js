// When the picture rides along in the cab of a large mech, and from where. CAB.
//
//   const riding = new Riding(track, fighters)              fighters[k].cab: client/show/cab.js, or none: then nobody rides in that one
//   riding.at(t)            → { side, view: 'over' | 'dash', t0, t1 } or null: the tripods of show/shots.js have the picture
//   riding.look(ride, out)  → { from, to, up, fov, focus }          two cameras bolted to the cab: behind the pilot's shoulder, and on the pillar of the windscreen, looking back at it
//
// Two machines of two tonnes need half a minute to come together, and that is when one wants to sit in one: the levers go, and the other one grows in the glass. And
// right after a hard blow one wants to know how whoever sits in there takes it. The blow itself is never seen from in here: from outside it is larger.
// Everything follows from the tape, some seconds ahead, so that the same fight is always shown alike.
import { Quaternion, Vector3 } from 'three';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), _q = new Quaternion(), V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), _a = V(), _b = V();
export const LONG = { over: 3.4, dash: 2.6 }, REST = 7;      // s of a ride, and from one to the next: it stays something special
const FIRST = 3.5, AHEAD = 1.2;                              // s after the bell; s of calm that have to follow a ride

export class Riding {
  constructor(track, fighters) { Object.assign(this, { track, fighters, rides: [], tried: 0, last: -9, turn: 0 }); this.any = fighters.some((f) => f.cab); }

  // The tape is gone through once, in steps of a fifth of a second, as far as everything is known that could disturb a ride
  plan(t) {
    const { track, fighters } = this; track.read(); const end = track.known - AHEAD - LONG.over;
    for (; this.tried < end && this.tried < t + 12; this.tried += 0.2) {
      const now = this.tried; if (now < FIRST || now < this.last + REST) continue;
      const hit = track.blows.findLast?.((b) => b.t < now - 0.5 && b.t > now - 0.75 && b.on != null && fighters[b.on]?.cab && b.J >= track.solid);
      if (hit && this.calm(now, LONG.dash)) { this.take(hit.on, 'dash', now); continue; }
      // on their way to each other, and nobody touches anybody: the one that walks
      if (track.gap(now) > 0.7 && this.calm(now, LONG.over)) { const side = this.walks(now); if (side >= 0) this.take(side, 'over', now); }
    }
  }

  calm(t, long) { const { track } = this; for (let k = track.from(t); k < track.blows.length && track.blows[k].t < t + long + AHEAD; k++) if (track.blows[k].J >= track.solid * 0.6) return false; return !track.count(t) && !track.falls.some((f) => f.t0 < t + long + AHEAD && f.t1 > t); }
  // whoever goes; when both do, the one that was not seen last. It has to stand on its feet, or the picture lies on its side
  walks(t) {
    const go = [0, 1].map((k) => (this.fighters[k]?.cab && this.track.machines[k] && this.track.stands(k, t) ? Math.hypot(...this.track.speed(k, t + 0.5).slice(0, 2)) + Math.hypot(...this.track.speed(k, t + 2).slice(0, 2)) : 0)), best = Math.max(...go);
    if (best < 0.06) return -1; return go[this.turn] > best * 0.35 ? this.turn : 1 - this.turn;
  }
  // nobody rides in a cab out of which the seat has been torn
  take(side, view, t) {
    if (this.fighters[side].cab.off?.(this.track, side, t + LONG[view] + AHEAD)) return;
    this.rides.push({ side, view, t0: t, t1: t + LONG[view] }); this.last = t + LONG[view]; this.turn = 1 - side;
  }

  at(t) {
    if (!this.any) return null; this.plan(t);
    for (let k = this.rides.length - 1; k >= 0; k--) { const r = this.rides[k]; if (r.t0 <= t) return t < r.t1 ? r : null; } return null;
  }

  look({ side, view }, out = {}) {
    const { cab } = this.fighters[side], { from, to, fov } = cab.lens(view, _a, _b); cab.group.getWorldQuaternion(_q);
    out.from = from.toArray(); out.to = to.toArray(); out.up = V(0, 0, 1).applyQuaternion(_q).toArray(); out.fov = fov; out.focus = view === 'dash' ? clamp(from.distanceTo(to), 0.4, 1.2) : 3.5; return out;
  }
}
