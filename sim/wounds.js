// What a hurt organ does to the circuit, the gas and the drives: partial failures of the electrics.
//
// power.js knows two states, whole and dead. Real parts have more: a pack that is a cell short, a controller that
// runs its motor on two of three phases, a receiver that hears half of what it is told, a motor whose bell scrapes.
// Everything here only turns the knobs power.js already has, so the current, the heat and the torque that follow are
// worked out there as for a whole part.
//
//   Wounds(power)          one per machine, made by hurt.js
//     .cellOut(k) … .leak(k)   one function per kind of harm. They return a sentence for the tape, or null when there
//                              was nothing left to break
//     .crack(k, name)      a board or joint that works until it is shaken
//     .jolt(k, g, ms)      called for every knock an item gets
//     .tick(dt)            what comes and goes by itself: signal, controllers without capacitors
//
// k is the index of an item in the robot throughout.

const { max, min, abs } = Math;
const OPEN = 1e-9;
const say2 = (x) => (abs(x) >= 100 ? String(Math.round(x)) : String(Number(x.toPrecision(2))));

/** A cracked joint opens at this share of the knock that would have broken the whole part. */
const TREMBLES = 0.1;

// The referee takes a machine without power or signal for finished after 1.5 s (LIMP in judge.js) and looks ten times a
// second. One that only blinks is not finished, so it must be back before that, and stay back long enough to be seen.
const LONGEST = 1.3;               // s without signal or current, at most
const RESTART = 0.8;               // s of it go to the receiver, which looks for its transmitter after every gap in its supply (power.js, brownOut)
const CATCHES = 0.3;               // s a crack that has fallen back into place holds, however hard it is shaken

export class Wounds {
  constructor(power) {
    this.power = power;
    this.cracked = new Map();        // item → { name, times, until }
    this.deaf = new Map();           // item of a receiver → { aerials left, next }
    this.bare = new Map();           // item of a controller without capacitors → heat of its transistors, 0…1
    this.calm = 0;                   // s on the clock until which nothing else falls silent: gaps of several cracks must not add up
    this.leaks = [];                 // { item, volume, area }, for the thrust of what blows out
  }

  id(k) { return this.power.robot.items[k].id; }

  find(list, k) { return (this.power[list] ?? []).filter((x) => x.item === k); }

  works(k) { return !this.power.dead[k] && !this.power.off[k]; }

  // -------------------------------------------------------------------------------------------- batteries

  /** A holed cell shorts inside itself. What is left of the pack goes on with one cell less. */
  cellOut(k) {
    const [b] = this.find('batteries', k);
    if (!b || b.live <= 0) return null;
    b.live = max(0, b.live - 1);
    b.sick *= 1 + 1 / b.cells;
    this.power.restCell(b);
    return b.live > 0 ? `it gives ${say2(b.rest)} V on the ${b.live} that are left` : 'it gives nothing any more';
  }

  /** A dented cell has less plate left to work with. */
  cellHurt(k) {
    const [b] = this.find('batteries', k);
    if (!b || b.live <= 0) return null;
    b.sick *= 1 + 0.8 / b.cells;
    this.power.restCell(b);
    return `it sags to ${say2(b.rest - 0.6 * (b.Ah * 40) * b.R)} V under load`;
  }

  cellsLeft(k) { return this.find('batteries', k)[0]?.live ?? 0; }

  // -------------------------------------------------------------------------------------------- controllers

  /** One phase gone: a brushless motor only twitches on two. Of a brushed bridge one half is left: it turns one way. */
  channelOut(k, channel = 0) {
    const d = this.find('drivers', k)[channel] ?? this.find('drivers', k)[0];
    if (!d || d.maimed) return null;
    d.maimed = true;
    if (d.outs.length < 3) {
      Object.assign(d, { oneWay: true, toldWay: true });
      return 'its motor turns one way only from now on';
    }
    for (const m of d.motors) m.toldLost = true;
    d.blownPhase = true;
    this.power.stale = true;
    return 'one phase is gone and its motor only twitches';
  }

  /** Without capacitors every switching edge kicks back at the transistors: they live on borrowed time. */
  capsOut(k) {
    if (this.bare.has(k) || !this.works(k) || !this.find('drivers', k).length) return null;
    this.bare.set(k, 0);
    for (const d of this.find('drivers', k)) d.limit *= 0.7;
    return 'nothing catches the voltage spikes of its transistors any more';
  }

  /** How long they last goes with the square of the current: some ten seconds at the limit, minutes at a crawl. */
  spike(dt) {
    for (const [k, heat] of this.bare) {
      if (!this.works(k)) { this.bare.delete(k); continue; }
      const hard = max(...this.find('drivers', k).map((d) => abs(d.amps ?? 0) / max(d.limit, 1)));
      const now = heat + 0.1 * dt * hard * hard * (0.5 + this.power.rng());
      this.bare.set(k, now);
      if (now < 1) continue;
      this.bare.delete(k);
      this.power.fail(k, 'voltage spikes', `${this.id(k)} blew: the spikes of its own switching killed it, its capacitors had been knocked off`);
    }
  }

  // -------------------------------------------------------------------------------------------- receivers

  aerialOff(k) {
    const [rx] = this.find('receivers', k);
    if (!rx) return null;
    const state = this.deaf.get(k) ?? { left: 2, next: this.power.t + 1 };
    if (state.left <= 0) return null;
    state.left--;
    this.deaf.set(k, state);
    return state.left ? 'it hears with the other one and loses the signal now and then' : 'it hardly hears its transmitter any more';
  }

  /** With one aerial of two there are angles at which it hears nothing; with none only what is close gets through. */
  fade() {
    const { power } = this;
    for (const [k, state] of this.deaf) {
      if (!this.works(k) || power.t < state.next || power.t < this.calm) continue;
      const [rx] = this.find('receivers', k);
      const long = state.left ? 0.1 + 0.25 * power.rng() : 0.3 + 0.9 * power.rng();
      state.next = power.t + long + (state.left ? 3 + 6 * power.rng() : 0.4 + 1.6 * power.rng());
      if (!rx.alive) continue;
      this.calm = power.t + long + CATCHES;
      rx.alive = false;
      rx.booting = long;
      this.tellCut(k, `${this.id(k)} lost its transmitter for ${say2(long)} s: ${state.left ? 'one of its aerials is' : 'both its aerials are'} gone`);
    }
  }

  // -------------------------------------------------------------------------------------------- cracked boards and joints

  /** It still makes contact, until something shakes it. */
  crack(k, name) {
    if (this.cracked.has(k) || !this.works(k)) return null;
    this.cracked.set(k, { name, times: 0, until: 0 });
    return 'it cuts out whenever it is shaken';
  }

  jolt(k, g, ms) {
    const crack = this.cracked.get(k);
    const { power } = this;
    if (!crack || !this.works(k) || power.t < crack.until || power.t < this.calm || this.find('receivers', k).some((rx) => !rx.alive)) return;
    const felt = g * min(1.4, ms ** (ms < 1 ? 1 : 0.25));
    const holds = TREMBLES * (power.robot.items[k].shock ?? 1500);
    if (felt < holds) return;
    const restart = this.find('contacts', k).length || this.find('supplies', k).length ? RESTART : 0;
    const long = min(LONGEST - restart, 0.12 + 0.5 * power.rng() * min(3, felt / holds) + 0.05 * crack.times);
    crack.times++;
    crack.until = power.t + long + restart + CATCHES;
    const deaf = this.deaf.get(k);
    if (deaf) deaf.next = max(deaf.next, crack.until);
    if (!this.cutOut(k, long)) return;
    this.calm = crack.until;
    this.tellCut(k, `${this.id(k)} cut out for ${say2(long)} s: ${crack.name} is cracked and it was shaken with ${say2(felt)} g`);
  }

  /** Off for a moment, by the means each part has for that already. */
  cutOut(k, long) {
    let any = false;
    for (const d of this.find('drivers', k)) { d.resting = max(d.resting, long); any = true; }
    for (const rx of this.find('receivers', k)) { Object.assign(rx, { alive: false, booting: max(rx.booting, long) }); any = true; }
    for (const s of this.find('supplies', k)) { s.resting = max(s.resting ?? 0, long); any = true; }
    for (const m of this.find('motors', k)) any = this.gap(m, long) || any;
    for (const c of this.find('contacts', k)) any = this.bounce(c, long) || any;
    return any;
  }

  /** Brushes off the copper, a switch off its contact: the circuit is open until it falls back. */
  gap(m, long) {
    if (!m.ok) return false;
    m.apart = max(m.apart ?? 0, this.power.t + long);
    return true;
  }

  bounce(c, long) {
    if (c.open || c.coil) return false;
    c.open = true;
    for (const part of c.parts) if (!part.straight) { part.kept ??= part.branch.g; part.branch.g = OPEN; }
    this.bounced ??= [];
    this.bounced.push({ c, until: this.power.t + long });
    this.power.stale = true;
    return true;
  }

  closeAgain() {
    this.bounced = this.bounced?.filter(({ c, until }) => {
      if (this.power.t < until) return true;
      if (!this.works(c.item)) return false;
      c.open = false;
      for (const part of c.parts) if (part.kept) { part.branch.g = part.kept; delete part.kept; }
      this.power.stale = true;
      return false;
    });
  }

  /** Not more often than every two seconds: a drum shakes a hundred times a second. */
  tellCut(k, say) {
    this.told ??= new Map();
    if (this.power.t - (this.told.get(k) ?? -9) < 2) return;
    this.told.set(k, this.power.t);
    this.power.emit({ e: 'cutout', item: this.id(k), index: k, say });
  }

  // -------------------------------------------------------------------------------------------- motors

  /**
   * A dented can or bell rubs. share: of its stall torque that the rubbing eats. The motor has to make that torque too,
   * so it draws more and gets hotter without another word from here.
   */
  scrape(k, share) {
    const list = [...this.find('motors', k), ...this.find('servos', k)].filter((m) => m.ok);
    if (!list.length) return null;
    for (const m of list) {
      const most = (m.kt0 ?? m.kt) * m.maxA;
      m.rubs = min(0.9, (m.rubs ?? 0) + share);
      m.node.coul = m.node.baseCoul + m.rubs * most;
    }
    const [m] = list;
    return m.rubs > 0.6 ? 'it is all but jammed' : `it scrapes and draws ${say2(m.rubs * m.maxA)} A more`;
  }

  /** Magnets knocked off leave less field: less torque per ampere, more speed per volt, and it was made for neither. */
  magnetsOff(k, share) {
    const [m] = this.find('motors', k);
    if (!m?.ok) return null;
    const left = max(0.25, 1 - share);
    m.kt0 *= left;
    m.kt = m.ke = m.kt * left;
    m.magnets = (m.magnets ?? 1) * left;
    return `${Math.round(100 * (1 - m.magnets))}% of its pull is gone with the magnets`;
  }

  jam(k, how) {
    for (const m of [...this.find('motors', k), ...this.find('servos', k)]) m.node.coul = m.node.baseCoul + 3 * (m.kt0 ?? m.kt) * m.maxA;
    return this.power.fail(k, 'jammed', `${this.id(k)} jammed: ${how}`);
  }

  /** Teeth cracked at the root: from now on every hard load opens them further (drivetrain.js). */
  gearsHurt(k, share) {
    const list = [...this.find('motors', k), ...this.find('servos', k)].filter((m) => m.ok && m.node.strong < Infinity);
    if (!list.length) return this.scrape(k, 0.15 * share);
    for (const m of list) m.node.cracked = min(0.95, (m.node.cracked ?? 0) + 0.6 * share);
    this.scrape(k, 0.1 * share);
    return 'its teeth are cracked, the next hard push may strip them';
  }

  /** One lead of a motor, or one wire of a plug, comes off. */
  leadOff(k, port, pad) {
    const { power } = this;
    for (const w of power.wires) {
      if (!w.ok) continue;
      const end = [w.wire.from, w.wire.to].findIndex((e) => e.item === k && e.port === port);
      if (end < 0) continue;
      if (w.hose || w.conductors.length < 3 || w.conductors.some((c) => !c.phase)) return { wire: w.index };
      const c = w.conductors[pad % w.conductors.length];
      if (c.open) return null;
      c.open = true;
      if (c.part) c.part.branch.g = OPEN;
      power.stale = true;
      return { phase: c, id: w.id };
    }
    return null;
  }

  // -------------------------------------------------------------------------------------------- gas

  /** A hole of `mm2`. The bottle empties through it, and what blows out pushes. */
  leak(k, mm2, at, dir) {
    const { gas } = this.power;
    if (!gas) return null;
    const tank = this.power.tanks.find((t) => t.item === k);
    const ram = gas.rams.find((r) => r.item === k);
    const volume = tank?.volume ?? ram?.push ?? this.power.guarded.find((g) => g.item === k)?.volume;
    if (!volume || !(volume.bar > 0.2) || this.power.off[k]) return null;
    const known = this.leaks.find((l) => l.item === k);
    const more = Math.min(mm2, 120) * 1e-6;
    if (known) { known.area += more; known.opening.area = (known.opening.area ?? 0) + more; }
    else this.leaks.push({ item: k, volume, area: more, at, dir, opening: gas.opening(volume, null, more) });
    const flow = more * volume.bar * 1e5;
    return `it leaks, ${say2(volume.bar)} bar through ${say2(mm2)} mm2 pushes with ${say2(1.25 * flow)} N`;
  }

  /** N and where from, for the body that is pushed along (hurt.js). */
  jets() {
    const { power } = this;
    this.leaks = this.leaks.filter((l) => l.volume.bar > 0.3 && !power.off[l.item]);
    return this.leaks.map((l) => ({ item: l.item, at: l.at, dir: l.dir, N: 1.25 * l.area * l.volume.bar * 1e5 }));
  }

  /** A bent rod or a dented barrel drags on the piston, all the way to standing still. */
  drag(k, share) {
    const ram = this.power.gas?.rams.find((r) => r.item === k && !r.burst);
    if (!ram) return this.scrape(k, share);
    const push = ram.area * 6e5;
    ram.friction += share * push;
    ram.rubs = min(1, (ram.rubs ?? 0) + share);
    return ram.rubs > 0.8 ? 'it is stuck' : `it lost ${Math.round(100 * ram.rubs)}% of its push to friction`;
  }

  // -------------------------------------------------------------------------------------------- time

  tick(dt) {
    this.spike(dt);
    this.fade();
    this.closeAgain();
  }
}
