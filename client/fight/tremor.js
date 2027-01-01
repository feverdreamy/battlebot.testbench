// What a heavy blow does to everything that is not a machine. The floor plates ring, so the lamps mirrored in them shiver; the clear
// sheets hum; and a camera that stands on that floor is shaken, a moment late and the less the further away it is.
// All of it runs on the time of the tape, so it slows down with the pictures and stands still with them.
//
//   const tremor = new Tremor(room, scale, heavy)      heavy: machines that bend (client/big). What goes into the ground moves the camera there by big/shake.js,
//                                 and a blow between them counts by its joules: a touch at walking pace has more push than the hardest blow of a small robot
//   tremor.strike(event, felt)    a blow that has just landed. felt: J from which one counts between two mechs. A fist of 8 J is the hardest thing in such a fight, and it is felt
//   tremor.time(t)                once per picture
//   tremor.shake(at, t, out)      how far a camera at `at` is turned: out.x up and down, out.y sideways (rad), out.z lifted (m)
//   tremor.clear()                after a jump in time
import { Vector4 } from 'three';

export const BLOWS = 4;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const RUNS = 60;                                            // how fast it runs through the plates (m/s)
const LASTS = 1.4;                                          // s

export class Tremor {
  constructor(room, scale = 1, heavy = false) {
    Object.assign(this, { room, scale, heavy, list: [], next: 0 });
    this.u = room.blows;
    this.clear();
  }

  // The push counts for more than the energy: a tooth that cuts hard shakes the floor less than a machine that lands on it
  strike(e, felt = 0) {
    const inFloor = e.how === 'floor' || e.how === 'wall', power = clamp((this.heavy ? 0 : (inFloor ? 1 : 0.6) * (e.Ns ?? 0) / 42) + Math.sqrt(e.J ?? 0) / 95, felt && !inFloor && e.by != null && e.J >= felt ? Math.min(1.3, 0.6 + 0.2 * Math.log2(e.J / felt)) : 0, 1.5);
    if (power < 0.10 || !e.at) return;
    const last = this.list.at(-1);
    if (last && e.t - last.t < 0.03) { last.power = Math.min(1.5, Math.hypot(last.power, power)); last.ground &&= this.heavy && inFloor; this.put(last); return; }
    const blow = { x: e.at[0], y: e.at[1], z: e.at[2], t: e.t, power, slot: this.next, seed: (e.t * 7.31) % 1, ground: this.heavy && inFloor };
    this.next = (this.next + 1) % BLOWS;
    this.list.push(blow);
    if (this.list.length > 8) this.list.shift();
    this.put(blow);
  }

  put(b) { this.u.uBlows.value[b.slot].set(b.x, b.y, b.z, b.t); this.u.uPower.value.setComponent(b.slot, b.power); }

  time(t) { this.u.uTape.value = t; }

  shake(at, t, out) {
    out.set(0, 0, 0);
    for (const b of this.list) {
      if (b.ground) continue;
      const far = Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z) / this.scale, age = t - b.t - far / RUNS;
      if (age <= 0 || age > LASTS) continue;
      const k = (b.power * 0.0105) / (1 + far * 0.5), slow = Math.exp(-age * 6.5), quick = Math.exp(-age * 15), a = b.seed * 6.28;
      out.x += k * (slow * Math.sin(age * 58) + 0.8 * quick * Math.sin(age * 139 + a));
      out.y += k * (0.55 * slow * Math.sin(age * 47 + a) + 0.5 * quick * Math.sin(age * 121));
      out.z += k * 0.5 * this.scale * slow * Math.sin(age * 71);
    }
    return out;
  }

  clear() { this.list.length = 0; for (const b of this.u.uBlows.value) b.set(0, 0, 0, -99); this.u.uPower.value.set(0, 0, 0, 0); }
}

/** The uniforms that floor and walls share. */
export const blowUniforms = () => ({ uBlows: { value: Array.from({ length: BLOWS }, () => new Vector4(0, 0, 0, -99)) }, uPower: { value: new Vector4() }, uTape: { value: 0 } });

// How the surface leans at p while it rings (world, m): rings that run out from the blow and die away
export const RINGING = /* glsl */`
uniform vec4 uBlows[${BLOWS}], uPower; uniform float uTape;
vec3 ringing(vec3 p, float size) {
  vec3 lean = vec3(0.0);
  for (int k = 0; k < ${BLOWS}; k++) {
    vec3 d = p - uBlows[k].xyz; float r = length(d) + 0.02, age = uTape - uBlows[k].w - r / ${RUNS.toFixed(1)}; if (age <= 0.0 || age > 1.2) continue;
    lean += d / r * (uPower[k] * size * exp(-age * 7.0 - r * 0.42) * (sin(r * 17.0 - age * 210.0) + 0.6 * sin(r * 6.0 - age * 96.0)));
  }
  return lean;
}
`;
