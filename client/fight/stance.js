// Weight on its wheels. The tape knows the body and the wheels as hard things; a tyre is not. It gives a little under what rests on it,
// a lot when a machine lands, and lets the body dip when it brakes and lean when it is pushed. All of it follows from how the tape
// says the body moved during the last quarter of a second, so it is the same in slow motion and after a jump.
//
//   const stance = new Stance(fighter)
//   stance.settle(tape, t, p, q)      changes the place of the main body by a few millimetres and a degree at most
//   dressTyres(built, stance)         soft tyres go flat where the floor is
import { Quaternion, Vector3 } from 'three';

const G = 9.81, STEPS = 15, H = 1 / 60;
const GIVES = { foam: 0.030, rubber: 0.022, tpu: 0.012, nylon: 0.004 };      // how far a tyre gives under the machine at rest, as a share of its radius
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export class Stance {
  constructor(f) {
    this.f = f; this.out = new Float64Array(7);
    this.wheels = f.spins.filter((s) => s.wheel && s.radius > 0.012 && s.link.parent === 0).map((s) => ({ at: new Vector3().fromArray(s.link.at).multiplyScalar(0.001), radius: s.radius, gives: this.givesOf(s.link) }));
    const soft = this.wheels.filter((w) => w.gives);
    this.on = soft.length > 1;
    if (!this.on) return;
    this.radius = soft.reduce((a, w) => a + w.radius, 0) / soft.length;
    this.rest = this.radius * soft.reduce((a, w) => a + w.gives, 0) / soft.length;
    this.beat = Math.sqrt(G / this.rest);                   // rad/s of the machine on its tyres
    this.reach = Math.max(0.04, ...soft.map((w) => Math.hypot(w.at.x - f.com.x, w.at.y - f.com.y)));
  }

  givesOf(link) { return Math.max(0, ...this.f.built.states.filter((s) => this.f.links[s.spec.link] === link).map((s) => GIVES[s.spec.look] ?? 0)); }

  settle(tape, t, p, q) {
    if (!this.on) return;
    const ground = this.ground(p, q); if (!ground) return;
    const { beat } = this, damped = beat * 0.96, push = _push.set(0, 0, 0);
    let a = this.place(tape, t + H, _a), b = this.place(tape, t, _b); if (!a || !b) return;
    for (let k = 0; k < STEPS; k++) {                       // what each push of the last moments still does now
      const c = this.place(tape, t - (k + 1) * H, _c); if (!c) break;
      const s = (k + 0.5) * H, w = Math.exp(-0.28 * beat * s) * Math.sin(damped * s) / damped * H;
      push.x += ((a.x - 2 * b.x + c.x) / (H * H)) * w; push.y += ((a.y - 2 * b.y + c.y) / (H * H)) * w; push.z += clamp((a.z - 2 * b.z + c.z) / (H * H) + G, 0, 400) * w;
      _a.copy(_b); _b.copy(_c);
    }
    const sink = clamp(push.z, 0, this.radius * 0.13) * ground, tip = _tip.set(-push.y, push.x, 0).multiplyScalar(-(this.f.com.z + this.radius * 0.5) / this.reach ** 2), much = Math.min(tip.length(), 0.030) * ground;
    if (much > 1e-5) {                                      // about the middle of the machine, at the height of the floor
      _turn.setFromAxisAngle(tip.normalize(), much); _d.copy(this.f.com).applyQuaternion(q).add(p); _d.z = 0;
      p.sub(_d).applyQuaternion(_turn).add(_d); q.premultiply(_turn);
    }
    p.z -= sink;
  }

  place(tape, t, v) { const o = this.out; return tape.pose(this.f.first, t, o) ? v.set(o[0], o[1], o[2]) : null; }

  ground(p, q) {                                            // how many of its wheels are on the floor, 0..1
    let n = 0; for (const w of this.wheels) { const z = _d.copy(w.at).applyQuaternion(q).add(p).z; n += clamp((w.radius * 1.16 - z) / (w.radius * 0.1)); }
    return n < 1.5 ? 0 : n / this.wheels.length;
  }
}

export function dressTyres(built, stance) { for (const s of built.states) if (stance.on && GIVES[s.spec.look] && stance.f.links[s.spec.link]?.wheel) s.u.uTyre.value = 1; }

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _d = new Vector3(), _push = new Vector3(), _tip = new Vector3(), _turn = new Quaternion();
