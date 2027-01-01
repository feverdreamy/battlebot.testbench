// Clutch, gears and brakes worked by hand, for a machine whose gearbox was built with auto: false. What a driver does with two
// feet and a stick, and what an agent's own program would do with set('go', …), set('go.clutch', …) and set('go.gear', …).
//
//   gears = new Gears(robot)      gears.box: null when there is nothing to do by hand
//   gears.drive(out, me, throttle, turn, t)      adds the orders for this moment to out.set and out.fire

const { abs, min, max, sign } = Math;
const clamp = (x, lo, hi) => min(hi, max(lo, x));
const SHIFT = 0.4;                 // s with the foot off and the clutch down
const ROLLS = 0.3;                 // m/s

export class Gears {
  constructor({ drives = [], items = [], links = [] }) {
    this.box = drives.find((d) => d.type === 'gearbox' && d.auto === false && d.works !== false) ?? null;
    if (!this.box) return;
    const engine = items[this.box.from], { idle = 850, curve = [[850, 84], [5600, 94]] } = engine?.spec ?? {};
    Object.assign(this, { engine: engine?.id, idle, top: max(...curve.map(([rpm]) => rpm)), gears: this.box.ratios?.length ?? 1, way: 1, shift: null });
    const wheels = this.box.both ?? [this.box.to];
    this.brakes = drives.filter((d) => d.type === 'brake' && d.works !== false && wheels.includes(d.to)).map((d) => ({ id: d.id, left: links[d.to].at[1] > 0 }));
  }

  drive(out, me, throttle, turn, t) {
    const { id } = this.box, engine = me.engines?.[this.engine];
    if (!engine) return;
    const order = (go, clutch) => Object.assign(out.set, { [id]: go, [`${id}.clutch`]: clutch });
    // One side held is how it turns, so it has to push for that as well.
    const go = abs(throttle) > 0.03 ? throttle : 0.5 * abs(turn) * this.way, way = sign(go), rolls = me.speed ?? 0;
    const against = way && rolls * way < -ROLLS;
    this.brake(out, against ? abs(go) : way ? 0 : min(0.3, abs(rolls)), turn, rolls);
    if (!engine.on) { order(0, 0); out.fire.push(this.engine); return; }
    if (this.shift) {
      if (engine.gear === this.shift.to && t > this.shift.until) this.shift = null;
      else { order(0, 0); out.set[`${id}.gear`] = this.shift.to; return; }
    }
    const to = this.gearFor(engine, way, against);
    if (to !== engine.gear) { this.shift = { to, until: t + SHIFT }; order(0, 0); return; }
    if (way) this.way = way;
    // Let in as the engine comes up, or it stalls.
    order(way && !against ? abs(go) : 0, way && !against ? clamp((engine.rpm - 1.3 * this.idle) / (1.6 * this.idle), 0, 1) : 0);
    out.set[`${id}.gear`] = to;
  }

  gearFor({ rpm, gear }, way, against) {
    if (!way || against) return gear;
    if (way < 0) return -1;
    if (gear < 1) return 1;
    if (rpm > 0.88 * this.top && gear < this.gears) return gear + 1;
    return rpm < 1.7 * this.idle && gear > 1 ? gear - 1 : gear;
  }

  // The brake on the side it turns to holds that side back; going backwards it is the other one.
  brake(out, both, turn, rolls) {
    const left = rolls < -ROLLS ? turn < 0 : turn > 0, side = abs(turn) > 0.08 ? abs(turn) : 0;
    for (const b of this.brakes) out.set[b.id] = clamp(both + (b.left === left ? side : 0), 0, 1);
  }
}
