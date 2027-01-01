// 350 V: what an electric car motor does that a small one doesn't, and the contactors that switch it off.
//
// A traction motor (spec.group 'evmotor' with spec.kW) gives its full torque up to a corner speed and from there on its full power:
// the inverter weakens its field, so that it generates no more volts than at the corner. Torque and back voltage fall together, so
// nothing is won for free. A contactor (spec.type 'contactor') opens for good when the machine is hit so hard that a pack might be
// torn, 40 g for 5 ms at its mount, or when a wire with more than 60 V on it is cut or lies on the frame.
//
// power.js calls: new HighVolt(power) when `wanted`, take(driver) once its limits are set, duty(driver, want, dt), jolt(item, g, ms), cut(wire).

const { PI, abs, max, min } = Math;
const clamp = (x, lo, hi) => min(max(x, lo), hi);
const above = (x, usual) => (x > 0 ? x : usual);
const groupOf = (item) => item?.spec?.group;

const HIGH = 60;                  // V from where on a loose wire counts as a danger to people
const CRASH = { g: 40, ms: 5 };
const TAPER = 0.05;               // the last share of its speed over which the torque runs out
const SMOOTH = 0.02;              // s until the current follows an order: inverters are slowed down so that gears don't knock

export class HighVolt {
  static wanted(robot) {
    return robot.items.some((i) => (groupOf(i) === 'evmotor' && i.spec.kW > 0) || (i.spec?.type === 'contactor' && i.spec.maxV > HIGH));
  }

  constructor(power) {
    this.power = power;
    const { items } = power.robot;
    this.contacts = power.contacts.filter((c) => items[c.item].spec.type === 'contactor' && items[c.item].spec.maxV > HIGH);
    for (const c of this.contacts) {
      const move = c.move;
      c.move = (dt, orders, motion) => { if (!c.tripped) move?.(dt, orders, motion); };
    }
  }

  /** corner = the speed where full torque makes full power. Above it the field goes down with the speed. */
  take(driver) {
    const m = driver.motors.find((x) => groupOf(this.power.robot.items[x.item]) === 'evmotor');
    const spec = m && this.power.robot.items[m.item].spec;
    if (!(spec?.kW > 0)) return;
    driver.limit = min(m.maxA, driver.limit);
    driver.heat.C = max(driver.heat.C, 250 * above(this.power.robot.items[driver.item].mass, 5));      // a block of aluminium, not a board: J/K
    const corner = (spec.kW * 1000) / (m.kt0 * driver.limit);
    const tip = Number.isFinite(driver.top) ? driver.top / m.kt0 : Infinity;
    driver.top = Infinity;                                                 // by the volts it couldn't be held any more
    driver.high = { m, corner, fastest: min((spec.maxRpm * PI) / 30, tip), I: 0 };
    const plain = m.plain ??= m.field;
    m.field = function field(alive) {
      plain.call(this, alive);
      const share = min(1, corner / max(abs(this.node.pred), 1e-9));
      this.kt *= share;
      this.ke *= share;
    };
  }

  /**
   * The duty that gives the torque asked for. An order is a share of the top speed, as for every other motor; near the speed asked
   * for the current runs down to nothing, and beyond it the motor brakes and charges the pack.
   */
  duty(d, want, dt) {
    const { high } = d;
    const { m } = high;
    const speed = m.node.pred * m.pole * m.turn;
    const aim = clamp((want * high.fastest - speed) / (TAPER * high.fastest), -1, 1);
    // Without an order it rolls: no current. With one it may brake, but only as hard as the pack takes it.
    const amps = want === 0 ? 0 : aim * d.limit;
    high.I += (amps - high.I) * min(1, dt / SMOOTH);
    return (m.E + high.I * (m.R + m.D + m.path + d.ohm)) / max(d.volts, 1);
  }

  /** A knock at an item: the switch inside the contactor falls open when the knock is long and hard enough. */
  jolt(k, g, ms) {
    if (g < CRASH.g || ms < CRASH.ms) return;
    const { items } = this.power.robot;
    const packs = this.power.batteries.map((b) => b.item);
    for (const c of this.contacts) if (c.item === k || packs.includes(k)) this.trip(c, `${Math.round(g)} g for ${ms.toFixed(0)} ms at ${items[k].id}`);
  }

  /** A wire is open: did it carry high voltage? Asked before its ends swing free. */
  cut(w) {
    const { volts } = this.power.net;
    const pads = w.conductors.flatMap((c) => [c.a, c.b]).filter(Boolean);
    const at = pads.map((pad) => volts[pad.node]).filter(Number.isFinite);
    if (at.length < 2 || max(...at) - min(...at) < HIGH) return;
    for (const c of this.contacts) this.trip(c, `${w.id} is cut and had ${Math.round(max(...at) - min(...at))} V on it`);
  }

  trip(c, why) {
    if (c.tripped || !c.closed) return;
    c.tripped = true;
    c.closed = false;
    c.open = true;
    for (const part of c.parts) part.branch.g = OPEN;
    this.power.stale = true;
    const { id } = this.power.robot.items[c.item];
    this.power.emit({ e: 'note', item: id, index: c.item, say: `${id} opened and stays open: ${why}. Everything behind it is without current` });
  }
}

const OPEN = 1e-9;
