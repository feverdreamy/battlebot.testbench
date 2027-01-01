// Two parts that touch again and again within a moment are one long scrape: the tape has it as a row of small blows, on the screen it
// is a stream of sparks that wanders with the place where they touch, a restless light, and the howl that goes with it.
//
//   const grinder = new Grinder(arena)
//   grinder.strike(event, facts)      every blow with sparks. facts: { way, axis, tip }, as for Effects.hit
//   grinder.step(dt) · grinder.clear()
import { Vector3 } from 'three';

const GAP = 0.27;                                           // s: longer apart than this and they are two blows
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export class Grinder {
  constructor(arena) { this.arena = arena; this.list = []; this.level = 0; this.at = new Vector3(); }

  strike(e, { way, axis, tip = 0 }) {
    if (!(e.J > 1.5) || !(e.sparks || e.how === 'skid')) return;
    const next = this.after(e); if (!next) return;
    const gap = Math.max(0.02, next.t - e.t), watts = clamp(((e.J + next.J) / 2) / gap, 0, 9000);
    this.list = this.list.filter((s) => s.key !== keyOf(e));
    this.list.push({ key: keyOf(e), t0: e.t, t1: next.t, from: new Vector3().fromArray(e.at), to: new Vector3().fromArray(next.at), way: way.clone(), onward: new Vector3().fromArray(next.dir ?? e.dir ?? [0, 0, 1]), axis: axis?.clone() ?? null, tip, watts, sparks: !!e.sparks });
  }

  after(e) {                                                // the next blow of the same two, if it comes soon
    const { events } = this.arena.tape, key = keyOf(e);
    for (let k = this.arena.done + 1; k < events.length && events[k].t < e.t + GAP; k++) { const n = events[k]; if (n.e === 'hit' && n.t > e.t && n.J > 1 && keyOf(n) === key) return n; }
    return null;
  }

  step(dt) {
    const { t, effects: fx } = this.arena; let loud = 0;
    if (dt > 0) {
      this.list = this.list.filter((s) => t < s.t1 + 0.03);
      for (const s of this.list) {
        const u = clamp((t - s.t0) / (s.t1 - s.t0)), power = Math.sqrt(s.watts / 3000) * (0.7 + 0.5 * Math.random()), n = clamp(s.watts * 0.75, 90, 3600) * dt * (0.5 + Math.random()); _at.lerpVectors(s.from, s.to, u);
        if (power > loud) { loud = power; this.at.copy(_at); }
        if (!s.sparks) continue;
        _way.lerpVectors(s.way, s.onward, u).normalize(); const speed = clamp(Math.max(7 + 6 * power, s.tip * 0.36), 6, 26);
        fx.fan(_at, _way, s.axis, Math.floor(n) + (Math.random() < n % 1 ? 1 : 0), { speed, heat: 2.2, drops: 0.03, wide: 0.75, late: dt });
        fx.glare(_at, 0.045 + 0.05 * power, 0.7 + 0.8 * power, '#ffc27a', 0.03);
        if (Math.random() < dt * 34) fx.flash(_at, '#ffbe78', 0.8 + 2.6 * power, 0.07, true);
      }
    }
    this.level = loud;
    this.arena.sound.grind?.(loud, this.at);
  }

  clear() { this.list.length = 0; this.level = 0; this.arena.sound.grind?.(0, this.at); }
}

const keyOf = (e) => `${e.by ?? '-'}:${e.with ?? e.how}:${e.on}:${e.item}`;
const _at = new Vector3(), _way = new Vector3();
