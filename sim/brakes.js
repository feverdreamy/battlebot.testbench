// Brakes: how hard a disc holds, how long the oil takes to press, and what heat does to it.
//
//   discNm({ mu, bar, pot, pots, r })   N m: pot mm across, `pots` on one side, r mm from the axle to the middle of the pads
//   new Brake({ nm, lag, kg, shut })    lag s until nine tenths of the pressure are there, kg of its disc, shut: a spring holds it
//                                       and the order opens it. The last three come from the row: spec.brake = { lag, kg, shut }
//     .step(order 0..1, dt, J)          → N m it can hold now, for either way round. J: heat that went into it in the last step
//   new Brakes(bout, takes)             all brakes of a fight; takes(spin): that wheel stands on a soft tyre (tread.js)
//     .step(dt)                         before the drive is solved: sets power.brakes[k].share and .held
//     .nm(side, link)                   N m on the wheel of that link now
//     .paid(side, link, J)              what tread.js braked away there
//
// A brake only says how much it can hold. Who makes a push of it is whoever solves the thing it holds: tread.js for a wheel on a
// soft tyre, together with the ground under it (`held`), drivetrain.js for everything else. Two of them would each take back half
// of what the other did, and a machine on a slope would creep.

const { PI, max, min, exp } = Math;
const STEEL = 480;                       // J/kg K
const FADES = 350, GONE = 750;           // K over the air: from where the lining lets go, and where next to nothing is left
const COOLS = 90;                        // s
const CHARRED = 4;                       // s near the upper end turn its resin to coal, and that much never comes back

export const discNm = ({ mu = 0.38, bar, pot, pots = 2, r }) => 2 * mu * bar * 1e5 * PI / 4 * (pot / 1000) ** 2 * pots * r / 1000;

const one = (x) => min(1, max(0, x));

export class Brake {
  constructor({ nm = 0, lag = 0.06, kg = null, shut = false } = {}) {
    this.most = nm;
    this.lag = lag;                      // 0.06 for oil, 0.3 for air, 0.02 for a coil
    this.kg = kg ?? max(0.05, nm / 160);
    this.shut = shut;
    this.line = shut ? 1 : 0;            // share of the pressure that has arrived
    this.hot = 0;                        // K over the air
    this.char = 0;
    this.now = shut ? nm : 0;
  }

  get fade() { return (1 - 0.7 * this.char) * (this.hot < FADES ? 1 : max(0.1, 1 - 0.9 * (this.hot - FADES) / (GONE - FADES))); }

  step(order, dt, J = 0) {
    const want = one(order);
    this.line += (want - this.line) * (this.lag > 0 ? 1 - exp(-2.3 * dt / this.lag) : 1);
    if (!want && this.line < 1e-3) this.line = 0;
    this.hot += J / (this.kg * STEEL) - this.hot * dt / COOLS;
    if (this.hot > FADES) this.char = min(1, this.char + ((this.hot - FADES) / (GONE - FADES)) ** 2 * dt / CHARRED);
    return (this.now = this.most * this.line * this.fade);
  }
}

export class Brakes {
  constructor(bout, takes = () => false) {
    this.bout = bout;
    this.takes = takes;
    this.all = [];
    bout.machines.forEach((machine, side) => {
      const given = bout.power?.[side]?.brakes;
      if (given) for (const ref of given) this.add(machine, side, { ref, item: machine.byIndex.get(ref.item), link: ref.link, id: ref.id, nm: ref.whole, shut: !!ref.closed });
      else {
        for (const d of machine.robot.drives ?? []) {
          if (d.type !== 'brake' || !(d.to >= 0)) continue;
          const item = machine.byIndex.get(d.use);
          this.add(machine, side, { item, link: d.to, id: d.id, nm: d.Nm ?? item?.def.spec.Nm ?? item?.def.spec.brakeNm, shut: d.start === 'closed' });
        }
      }
    });
  }

  add(machine, side, { ref = null, item, link, id, nm, shut }) {
    const more = typeof item?.def.spec.brake === 'object' ? item.def.spec.brake : {};
    this.all.push({ ref, machine, side, item, link, id, J: 0, brake: new Brake({ nm, shut, ...more }) });
  }

  // What Power says of an order goes: it knows whether there is current, and a brake that a spring holds comes as 1.
  orderOf({ ref, side, id, brake }) {
    if (ref) return ref.order;
    const said = this.bout.orders?.[side]?.set?.[id];
    return Number.isFinite(said) ? (brake.shut ? 1 - one(said) : said) : brake.shut ? 1 : 0;
  }

  step(dt) {
    for (const b of this.all) {
      const { ref, machine, link, brake } = b, spin = machine.links[link]?.spin, order = this.orderOf(b);
      b.held = !!spin && this.takes(spin);
      const nm = brake.step(order, dt, b.held ? b.J : ref?.J ?? 0);
      b.J = 0;
      b.nm = ref?.gone || (b.item?.off && !spin) ? 0 : nm;
      if (!ref) continue;
      ref.held = b.held;
      ref.share = one(brake.line / max(order, 1e-3)) * brake.fade;
      ref.C = 20 + brake.hot;
      this.tell(b);
    }
  }

  /** Once when it begins to give way, once when nothing is left of it. */
  tell({ ref, id, side, brake }) {
    const why = brake.hot > GONE || brake.char > 0.9 ? 'burnt' : brake.hot > FADES ? 'slips' : null;
    if (!why) { if (brake.hot < 0.6 * FADES && ref.told !== 'burnt') ref.told = null; return; }
    if (ref.told === why || ref.told === 'burnt') return;
    ref.told = why;
    const C = Math.round(20 + brake.hot);
    this.bout.power[side].emit({ e: 'clutch', id, why, say: why === 'burnt' ? `${id}: the brake burnt out, ${C} C, and hardly holds any more` : `${id}: the brake smokes, ${C} C, and holds less` });
  }

  nm(side, link) { return this.all.reduce((sum, b) => (b.side === side && b.link === link && b.nm ? sum + b.nm : sum), 0); }

  paid(side, link, J) { for (const b of this.all) if (b.side === side && b.link === link) b.J += J; }
}
