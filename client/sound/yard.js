// The yard (client/yard/README.md), heard. It says a few things in words (yard.on); everything else is read off what moves, once a picture: how fast
// the lid, the gate, the ram of the press, the steel hands and the forklift are at that moment. What stands still is silent.
//
//   const sound = new YardSound(yard);      once, after yard.ready()
//   sound.update(dt);                       every frame, after yard.update(dt)
//   sound.stop();                           when the yard is left
import { desk } from './index.js';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const UPSTAIRS = 3800;                                            // kg: the lid of the house
const KIND = {                                                    // what the change of the yard is made of, by the names of yard.marks()
  horn: { now: ['horn', { louder: -9 }], on: 'start' }, shutter: { now: ['gate', { louder: -7 }], on: 'start', lasts: true },
  roof: { now: ['hoist_lock', { mass: UPSTAIRS }], on: 'start' }, lift: { loop: ['winch', { mass: UPSTAIRS, link: 0.09, load: 0.8 }], down: ['stomp', { mass: UPSTAIRS }] },
  wall: { loop: ['winch', { mass: 900, link: 0.07, load: 0.6 }], now: ['stomp', { mass: 410, force: 0.7 }], on: 'land' }, lamps: { now: ['contactor', { size: 0.5 }], on: 'start' },
  box: { now: ['contactor', { size: 0.6 }], on: 'start' }, hands: { loop: ['hand', { mass: 900, load: 0.5 }] },
};

export class YardSound {
  constructor(yard, { to = desk() } = {}) {
    Object.assign(this, { yard, desk: to, loops: new Map(), was: new Map(), until: new Map(), u: yard.u, t: 0 });
    const hear = (what, fn) => yard.on(what, (e) => { if (this.yard.on_) fn(e); });
    hear('take', (e) => to.play('grip', { at: e.at, mass: e.kg })); hear('set', (e) => to.play('beam', { at: e.at, mass: clamp(e.kg ?? 60, 5, 2000), long: 1.2, louder: -3 }));
    hear('land', (e) => to.play(this.pressing(e) ? 'forming' : 'stomp', { at: e.at, mass: e.kg || 200 }));
    hear('step', (e) => (e.what === 'bolt' ? to.play('ratchet', { at: e.at, seconds: 0.9 }) : to.play('heave', { at: e.at, mass: e.kg })));
    // both come as single sparks: the arc and the blade go on for as long as they keep coming
    hear('weld', (e) => this.lasts('mig', 1.1, e.at)); hear('saw', (e) => this.lasts('bandsaw', 0.35, e.at));
  }

  pressing(e) { return (this.yard.bays ?? []).some((b) => b.press?.job && Math.hypot(...b.world?.([b.press.ram.position.x, b.press.ram.position.y, 0]).slice(0, 2).map((v, k) => v - (e.at?.[k] ?? 0)) ?? [9]) < 2.5); }
  lasts(name, seconds, at) { this.until.set(name, { t: this.t + seconds, at }); }

  // how fast a number changes, a second
  rate(key, now, dt) { const was = this.was.get(key); this.was.set(key, now); return was === undefined || !(dt > 0) ? 0 : (now - was) / dt; }
  keep(key, name, told) { let l = this.loops.get(key); if (!l) { if (!(told.on ?? 1)) return; this.loops.set(key, (l = this.desk.loop(name, told))); } l.set(told); }

  update(dt) {
    const { yard } = this; if (!yard.on_) { if (this.loops.size) this.stop(); this.u = yard.u; return; }
    this.t += dt; this.change(dt);
    const open = yard.box?.gateAt ?? 0, v = this.rate('gate', open, dt); if (Math.abs(v) > 0.05 && !this.gate) this.desk.play('gate', { seconds: clamp((v > 0 ? 1 - open : open) / Math.abs(v), 0.6, 4), at: yard.box?.at }); this.gate = Math.abs(v) > 0.05;
    (yard.bays ?? []).forEach((b, k) => { this.press(b, k, dt); this.truck(b, k, dt); this.hands(b, k, dt); });
    for (const [name, { t, at }] of this.until) this.keep(name, name, { at, on: this.t < t ? 1 : 0, ...(name === 'bandsaw' ? { feed: 0.8, louder: 4 } : { amps: 0.6 }) });
  }

  // the change between shop and yard, forwards and back
  change(dt) {
    const was = this.u, u = this.yard.u, v = dt > 0 ? (u - was) / dt : 0; this.u = u; this.marks ??= this.yard.marks?.() ?? [];
    this.marks.forEach((m, k) => {
      const kind = KIND[m.what]; if (!kind) return; const at = m.at;
      if (kind.now && u > was && was <= m[kind.on] && u > m[kind.on]) this.desk.play(kind.now[0], { at, ...kind.now[1], ...(kind.lasts ? { seconds: m.land - m.start } : {}), who: `yard ${k}` });
      if (kind.down && u < was && was > m.start && u <= m.start) this.desk.play(kind.down[0], { at, ...kind.down[1] });       // the lid comes home
      if (kind.loop) { const on = Math.abs(v) > 0.05 && u > m.start && u < m.land, move = clamp((u - m.start) * 2) * clamp((m.land - u) * 2); this.keep(`mark ${k}`, kind.loop[0], { at, ...kind.loop[1], on: on ? 1 : 0, v: on ? 0.5 * move : 0, move: on ? move : 0 }); }
    });
  }

  press({ press }, k, dt) {
    const z = press?.ram?.position.z; if (z === undefined) return; const v = this.rate(`press ${k}`, z, dt), low = press.job && z < 1 ? 1 : 0;
    this.keep(`press ${k}`, 'hydraulics', { on: press.job ? 1 : 0, size: 3, flow: clamp(Math.abs(v) / 0.5), push: low && Math.abs(v) < 0.06 ? 0.95 : 0.3, at: this.at(this.yard.bays[k], press.ram.position) });
  }

  truck({ truck }, k, dt) {
    if (!truck) return; const v = Math.hypot(this.rate(`x ${k}`, truck.x, dt), this.rate(`y ${k}`, truck.y, dt)), lift = Math.abs(this.rate(`lift ${k}`, truck.lift, dt)), at = [truck.x, truck.y, 0.6];
    if (v > 25) return;                                          // it was put somewhere else
    // an electric one: a motor that whines with its speed, rubber on a slab, and a small pump for the forks
    this.keep(`truck ${k}`, 'hand', { at, on: v > 0.04 ? 1 : 0, move: clamp(v / 3), mass: 240, load: truck.load ? 0.7 : 0.35, louder: -5 });
    this.keep(`rolls ${k}`, 'roll', { at, on: v > 0.04 ? 1 : 0, v, kind: 'rubber', load: 2600, wheel: 0.5, seam: 5, louder: 3 });
    this.keep(`forks ${k}`, 'pump', { at, on: lift > 0.02 ? 1 : 0, flow: clamp(lift / 0.5), push: truck.load ? 0.7 : 0.3, louder: -2 });
  }

  // the steel hands and the gantry they hang from
  hands(b, k, dt) {
    if (!b.gloves) return; let most = 0, along = 0;
    for (const [s, g] of Object.entries(b.gloves)) { const d = g.at.map((x, i) => this.rate(`${k} ${s} ${i}`, x, dt)); most = Math.max(most, Math.hypot(...d)); along = Math.max(along, Math.abs(d[0])); }
    const still = this.marks?.some((m) => m.what === 'hands' && this.yard.u < m.land); if (most > 25 || still) return;       // while the yard opens change() lets them down
    const at = b.place ? [...b.place.machine.slice(0, 2), 3] : null;
    this.keep(`hands ${k}`, 'hand', { at, on: most > 0.05 ? 1 : 0, move: clamp(most / 2.5), mass: 900, load: 0.6 }); this.keep(`gantry ${k}`, 'gantry', { at, on: along > 0.15 ? 1 : 0, v: clamp(along, 0, 2), louder: -3 });
  }

  at(bay, p) { return bay.world?.([p.x, p.y, 1]) ?? null; }

  stop() { for (const l of this.loops.values()) l.stop(); this.loops.clear(); this.was.clear(); this.until.clear(); this.gate = false; }
}
