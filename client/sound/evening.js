// What an evening shows without calling for a sound: read off what is there, once a picture, as watch.js does with the machines. Nobody has to
// remember a line for it, and what is not there (no pilot, no cab, a fight without an evening) costs nothing.
//
//   the hall     holds its breath when it gets dark, and is quiet while somebody speaks
//   the wreck    the chalk line that is drawn round it
//   the ring     the headset that goes down, up or off, the controllers, and what a blow on the mech does to them
//   the cab      belt and levers, and that everything is heard through steel and glass while the camera sits inside

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const DRAWS = 1.5;                                               // s, as show/finish.js draws
const IN = [0.75, 1.7];                                          // m from the seat: from here the camera is in the cab, from there outside
const REST = 0.06, ENDS = 0.96;                                  // of a lever's way

export class Evening {
  /** sound: client/sound.js */
  constructor(sound) { this.sound = sound; this.reset(); }

  reset() { this.room?.stop(); this.room = null; this.entries = [{}, {}]; this.act = null; this.drew = false; this.worn = [null, null]; this.belts = [null, null]; this.levers = [{}, {}]; this.inside = 0; this.seated = -1; this.out = new Float64Array(7); }

  get arena() { return this.sound.arena; }
  person(side) { return this.arena?.stage?.people?.[side] ?? null; }

  step(real) {
    const { arena, sound } = this, act = arena?.act; if (!arena) return;
    if (act !== this.act) { this.act = act; if (act === 'entrance' && sound.intro) sound.play('crowd_clap'); if (act === 'dark') sound.near('gasp', { seconds: 0.95 }); if (act !== 'wreck') this.drew = false; }
    if (act === 'wreck' && !this.drew && arena.night?.finish?.svg) { this.drew = true; sound.near('drawing', { seconds: DRAWS }); }
    let inside = 0;
    for (const side of [0, 1]) { const p = this.person(side), k = this.cab(side); if (p) { this.wears(side, p); this.entry(side, p); this.belt(side, p); } if (k > inside) { inside = k; this.seated = side; } }
    this.inside += (inside - this.inside) * clamp(real / 0.12); sound.desk.inside(this.inside < 0.01 ? 0 : this.inside);
    if (inside > 0.05 && !this.room) this.room = sound.desk.loop?.('cab_room');
    this.room?.set({ on: +(this.inside > 0.02 && !sound.held), louder: 20 * Math.log10(Math.max(0.01, this.inside)) });
  }

  // small mechs: whoever stands beside the box (show/pilot.js). wearing: what is on, act: on the way to it
  wears(side, p) {
    const { pilot } = p; if (!pilot?.wearing) return;
    const to = pilot.act?.to ?? pilot.wearing, was = this.worn[side]; this.worn[side] = to; if (was === null || was === to) return;
    const at = p.at?.clone?.() ?? null; if (at) at.z += 0.5;
    this.sound.near('headset', { how: to, seconds: pilot.constructor?.WEARS?.[to] ?? 0.54, at, who: `pilot ${side}` });
    if (to !== 'up') this.sound.near('controllers', { up: to === 'down', at, who: `pilot ${side}` }, to === 'down' ? 0.75 : 0.1);
  }

  // large ones: the belt of the seat (show/cab.js), 0 open … 1 closed
  entry(side, p) {
    const { way, cab, figure } = p.pilot ?? {}, last = this.entries[side];
    if (!cab) return;
    const k = cab.door?.k, shown = figure?.group?.visible !== false && p.visible !== false;
    if (shown && way?.which === 'in' && way !== last.way && way.t > 0 && (last.waiting === way || way.t < 0.3)) this.sound.near('cab_climb', { at: this.seat(side) });
    if (shown && last.k > 0.02 && k <= 0.02 && last.k < 0.85) this.sound.near('cab_hatch', { at: this.seat(side) });
    if (way?.t === 0) last.waiting = way;
    if (way?.t > 0) last.way = way;
    last.k = k;
  }

  belt(side, p) {
    const now = p.pilot?.cab?.belted, was = this.belts[side]; if (now === undefined) return; this.belts[side] = now; if (was === null) return;
    if ((was <= 0.02 && now > 0.02) || (was >= 0.98 && now < 0.98)) this.sound.near('buckle', { open: was > 0.5, at: this.seat(side) });
  }

  /** Where somebody sits in it, in the world, or null */
  seat(side) {
    const { arena, out } = this, f = arena.fighters?.[side], cab = f?.model.cab; if (!cab?.seat || !arena.tape?.pose?.(`${side}:${cab.link}`, arena.t, out)) return null;
    const [px, py, pz, x, y, z, w] = out, [a, b, c] = cab.seat.map((v) => v / 1000), [i, j, k] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
    return { x: px + a + w * i + y * k - z * j, y: py + b + w * j + z * i - x * k, z: pz + c + 0.45 + w * k + x * j - y * i };
  }

  // the levers from the tape: they are the numbers that open the valves. -> how far inside the camera is, 0..1
  cab(side) {
    const { arena, sound } = this, seat = this.seat(side); if (!seat) return 0;
    const e = arena.camera?.matrixWorld?.elements, d = e ? Math.hypot(e[12] - seat.x, e[13] - seat.y, e[14] - seat.z) : 99, inside = clamp((IN[1] - d) / (IN[1] - IN[0])), row = d < 5 ? arena.tape.helm?.(side, arena.t)?.cab : null;
    for (const hand of row ? ['l', 'r'] : []) {
      const far = Math.max(...(row[hand] ?? [0]).slice(0, 4).map(Math.abs)), l = (this.levers[side][hand] ??= { far, t: -9 }), now = sound.desk.now;
      const leaves = l.far < REST && far >= REST, home = l.far >= REST && far < REST, ends = l.far < ENDS && far >= ENDS;
      if ((leaves || home || ends) && now - l.t > 0.09) { l.t = now; sound.near('lever', { g: clamp(Math.abs(far - l.far) * 6, 0.2, 1), ends, at: seat, who: `${side}${hand}` }); }
      l.far = far;
    }
    return inside;
  }

  /** A blow of so many Ns on the machine of a side, as the one who drives it feels it. seen: the camera is with them */
  struck(side, Ns, mass) {
    const dv = Ns / Math.max(1, mass), p = this.person(side); if (!(dv > 0.25)) return;
    const seat = this.seat(side);
    if (seat && this.inside > 0.2) this.sound.near('shaken', { dv, at: seat });
    else if (p?.pilot?.wearing && p.at) { const at = p.at.clone(); at.z += 0.4; this.sound.near('jolt', { dv, at, who: `pilot ${side}` }, 0.02); }
  }

  /** dB more for what is one's own machine, heard from inside it: the engine stands behind the back */
  own(side) { return this.inside > 0.05 && this.arena.fighters?.[side]?.model.cab && this.seated === side ? 9 * this.inside : 0; }
}
