// Oil under pressure: pump, valves, hoses, rams and oil motors; and what runs out of holes, whatever it is.
//
// The oil side is solved like the electric one, with pressure for volts and flow for amperes: a node for everything that is joined
// by whole hoses, which gives a little (oil and hoses are springs), and between the nodes openings, relief valves and pistons.
// A piston or a pump is a rotor of the drivetrain. How fast it will be at the end of the step follows from the force on it
// (Drivetrain.begin says so, as it does for motors), so a held load, a closed valve and a ram that meets a wall need no special
// case and no stiff spring: the pressure comes out as what it takes.
//
// SI units inside (Pa, m3/s); bar and litres outside.

import { flowOf, follow, groupOf, linesOf } from '../core/plumbing.js';

const { abs, min, max, sign, sqrt, PI } = Math;
const BAR = 1e5;
const RHO = 870;                   // kg/m3
const HEAT = 1900;                 // J per kg and K
const VOID = -0.9 * BAR;           // below that the oil lets go: there is no pulling at it
const OIL = 1.3e9;                 // Pa, how stiff oil in steel is
const HOSE = 5.5e8;                // and in a hose, which swells
const FULL = 40;                   // C the oil has when it begins
const above = (x, other) => (x > 0 ? x : other);
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const round = (x) => (abs(x) >= 100 ? Math.round(x) : Number(x.toPrecision(2)));

/** Litres per second out of a hole of mm2 with `bar` behind it. dense: kg per litre. */
export const leak = (mm2, bar, dense = 1) => 0.62 * mm2 * 1e-6 * sqrt((2 * max(0, bar) * BAR) / (1000 * dense)) * 1000;

/** The opening of a cut hose, mm2. */
export const bore = (wire) => (PI / 4) * above(wire.bore, /water/.test(wire.awg) ? 20 : /oil/.test(wire.awg) ? 12.7 : 8) ** 2;

// ---------------------------------------------------------------------------------------------- what runs out

const FLOWS_AWAY = 0.5;            // s between two patches on the floor
const FILM = 0.0015;               // m, how deep a puddle stands

/** Every place something runs out of a machine, and what the audience is told of it. */
export class Leaks {
  constructor(power) {
    this.power = power;
    this.list = new Map();
  }

  ofHose(w, of, at, dir, ends) {
    this.list.set(`w${w.index}`, { of, wire: w.id, at: [...at], dir, link: w.wire.links?.[0] ?? 0, ends, mm2: bore(w.wire), litres: 0, on: false, since: 0 });
  }

  ofItem(item, of, { mm2, at, dir }) {
    const key = `i${item.index}${of}`;
    const old = this.list.get(key);
    this.list.set(key, { of, item: item.id, at: at ?? item.com, dir: dir ?? [0, 0, -1], link: item.link ?? 0, ends: [item.index], mm2: mm2 + (old?.mm2 ?? 0), litres: old?.litres ?? 0, on: old?.on ?? false, since: 0 });
    return key;
  }

  /** litres ran out at a leak in this step. */
  spill(key, litres) {
    const l = this.list.get(key);
    if (l && litres > 0) {
      l.litres += litres;
      l.flows = true;
    }
    return litres;
  }

  /** Tells when a leak begins and ends to run, and every half second what has landed on the floor. */
  tell(dt) {
    for (const l of this.list.values()) {
      if (!!l.flows !== l.on) {
        l.on = !!l.flows;
        this.power.emit({ e: 'spray', ...(l.wire ? { wire: l.wire } : { item: l.item }), at: l.at, dir: l.dir ?? [0, 0, -1], link: l.link, of: l.of, on: l.on });
      }
      l.flows = false;
      l.since += dt;
      if (l.since < FLOWS_AWAY || l.litres < 0.01) continue;
      l.since = 0;
      this.power.emit({ e: 'wet', at: l.at, link: l.link, l: Math.round(1000 * l.litres) / 1000, r: Math.round(1000 * sqrt(l.litres / 1000 / (PI * FILM))) / 1000, of: l.of });
      l.litres = 0;
    }
  }
}

// ---------------------------------------------------------------------------------------------- the circuit

/** Pressures of a net of nodes for one step. Node 0 is the tank and the open air: 0 bar. */
export class Circuit {
  constructor() {
    this.p = [0];
    this.C = [Infinity];             // m3 per Pa
    this.openings = [];
    this.pistons = [];
  }

  node(C, p = 0) {
    this.p.push(p);
    this.C.push(C);
    return this.p.length - 1;
  }

  /** K: m3/s per sqrt(Pa). oneWay: only from a to b. most: m3/s, what a compensated valve lets through. */
  opening(a, b, K = 0, more = {}) {
    const o = { a, b, K, oneWay: false, most: Infinity, set: 0, q: 0, relief: false, ...more };
    this.openings.push(o);
    return o;
  }

  /** Opens above `set` Pa and then lets `G` m3/s through for every Pa more. */
  relief(a, b, set, G) { return this.opening(a, b, G, { relief: true, set, oneWay: true }); }

  /** ends: [[node, m2] …]: force = sum of area × pressure, speed = free + ease × force. Oil that goes in where the area is positive. */
  piston(ends) {
    const x = { ends, free: 0, ease: 0, force: 0, v: 0 };
    this.pistons.push(x);
    return x;
  }

  /** Flow through an opening at dp, and how much more per Pa. */
  through(o, dp) {
    if (o.relief) return dp > o.set ? [o.K * (dp - o.set), o.K] : [0, 1e-16];
    if (o.K <= 0 || (o.oneWay && dp <= 0)) return [0, 1e-16];
    // sqrt(dp), but straight through zero: under a fifth of a bar oil creeps
    const soft = 4e8;
    const root = sqrt(sqrt(dp * dp + soft));
    const q = (o.K * dp) / root;
    if (q > o.most) {                                                            // keeps the flow, give or take a twentieth over 100 bar
      const g = o.most * 5e-9;
      return [min(q, o.most + g * dp), g];
    }
    return [q, (o.K * (0.5 * dp * dp + soft)) / (root * (dp * dp + soft))];
  }

  solve(dt) {
    const n = this.p.length - 1;
    const old = (this.old = [...this.p]);
    const { p } = this;
    if (this.rows?.length !== n) this.rows = Array.from({ length: n }, () => new Float64Array(n + 1));        // the same paper in every step
    const A = this.rows;
    let [trust, last] = [1, Infinity];
    this.tries = 0;
    for (; this.tries < 40; this.tries++) {
      for (let i = 0; i < n; i++) {
        A[i].fill(0);
        const g = this.C[i + 1] / dt;
        A[i][i] = g + 1e-16;
        A[i][n] = g * old[i + 1];
        if (p[i + 1] < VOID) {                                                                    // it tears off, and nothing pulls any lower
          A[i][i] += 1e-8;
          A[i][n] += 1e-8 * VOID;
        }
      }
      for (const o of this.openings) {
        const dp = p[o.a] - p[o.b];
        const [q, g] = this.through(o, dp);
        const rest = q - g * dp;
        if (o.a) { A[o.a - 1][o.a - 1] += g; A[o.a - 1][n] -= rest; if (o.b) A[o.a - 1][o.b - 1] -= g; }
        if (o.b) { A[o.b - 1][o.b - 1] += g; A[o.b - 1][n] += rest; if (o.a) A[o.b - 1][o.a - 1] -= g; }
      }
      for (const x of this.pistons) {
        for (const [i, area] of x.ends) {
          if (!i) continue;
          A[i - 1][n] -= area * x.free;
          for (const [k, other] of x.ends) if (k) A[i - 1][k - 1] += area * other * x.ease;
        }
      }
      eliminate(A, n);
      let off = 0;
      for (let i = 0; i < n; i++) off = max(off, abs(A[i][n] - p[i + 1]));
      // Something that opens and shuts makes the answer jump to and fro: then go only half the way, and half of that
      trust = off > 0.6 * last ? max(0.1, 0.6 * trust) : min(1, 1.5 * trust);
      last = off;
      for (let i = 0; i < n; i++) p[i + 1] += (off < 500 ? 1 : trust) * (A[i][n] - p[i + 1]);
      if (off < 500) break;
    }
    for (const o of this.openings) [o.q] = this.through(o, p[o.a] - p[o.b]);
    for (const x of this.pistons) {
      x.force = x.ends.reduce((sum, [i, area]) => sum + area * max(p[i], VOID), 0);
      x.v = x.free + x.ease * x.force;
    }
  }
}

const filled = [];                 // the columns of a row that are not empty
/** Gauss with the largest pivot; the answer ends up in the last column. */
function eliminate(A, n) {
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let i = k + 1; i < n; i++) if (abs(A[i][k]) > abs(A[best][k])) best = i;
    if (best !== k) [A[k], A[best]] = [A[best], A[k]];
    const row = A[k];
    const pivot = row[k] || 1e-30;
    let full = 0;                                      // a node has two or three hoses: most of its row is empty
    for (let j = k; j <= n; j++) if (row[j] !== 0) filled[full++] = j;
    for (let i = k + 1; i < n; i++) {
      const other = A[i], f = other[k] / pivot;
      if (!f) continue;
      for (let m = 0; m < full; m++) { const j = filled[m]; other[j] -= f * row[j]; }
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    const row = A[k];
    let x = row[n];
    for (let j = k + 1; j < n; j++) x -= row[j] * A[j][n];
    row[n] = x / (row[k] || 1e-30);
  }
}

// ---------------------------------------------------------------------------------------------- on a machine

const MARGIN = 15 * BAR;           // what the pump gives above the load it feels
const IDLES = 5 * BAR;             // and what it turns against with every valve shut
const areaOf = (d) => (PI / 4) * (d / 1000) ** 2;

/** Pumps, valve banks, rams and oil motors of a machine with their hoses, bound to its Power. */
export class Oil {
  constructor(power, leaks) {
    const { items, circuit, drives } = power.robot;
    Object.assign(this, { power, items, leaks, drives });
    this.lines = linesOf(circuit?.wires ?? []).filter((l) => l.of === 'oil');
    this.pumps = [];
    this.banks = [];
    this.movers = [];                // rams and oil motors
    this.tanks = [];
    this.stores = [];
    this.holes = [];                 // { item, port, mm2, key }
    this.T = FULL;
    this.books = { pumps: 0, movers: 0, heat: 0, lost: 0 };
    for (const item of items) BUILD[groupOf(item)]?.(this, item);
    this.rubbed = 0;                 // W, in the pumps
    this.full = this.litres = this.tanks.reduce((sum, t) => sum + t.litres, 0);
  }

  static wanted(robot) { return robot.items.some((i) => ['pump', 'oiltank', 'valve', 'ram', 'oilmotor'].includes(groupOf(i))); }

  /** The rotor of a pump, ram or motor, for the drives that turn it or that it turns. */
  rotorOf(k) { return [...this.pumps, ...this.movers].find((x) => x.item === k)?.node; }

  /** The couplings are there: where every ram stands, and which lever moves it. */
  join() {
    const { train, robot } = this.power;
    // A gear pump is bought left- or right-handed, for the way its shaft is turned: behind a pair of gears that is the other way round
    for (const p of this.pumps) {
      const drive = this.drives.find((d) => d.toItem === p.item);
      p.way = train.couplings.find((c) => c.drive === drive?.index)?.r < 0 ? -1 : 1;
    }
    for (const m of this.movers) {
      const drive = this.drives.find((d) => d.from === m.item);
      m.drive = drive ?? null;
      m.coupling = drive ? train.couplings.find((c) => c.drive === drive.index) ?? null : null;
      m.id = drive?.id ?? robot.items[m.item].id;
      m.link = drive ? robot.links[drive.to] : null;
      if (m.coupling?.strut) m.starts = -above(drive.preset, 0);
    }
    for (const bank of this.banks) for (const s of bank.sections) s.signal = s.port ? this.power.pad(bank.item, s.port, 's') : null;
    this.plumb();
  }

  listeners() { return this.banks.flatMap((b) => b.sections).filter((s) => s.signal); }

  /** Is a lever open behind one of these pumps? */
  asked(pumps) { return this.banks.some((b) => b.pumps.some((p) => pumps.includes(p.item)) && b.sections.some((s) => abs(s.y) > 0.02)); }

  whole(line) { return this.power.wires[line.index]?.ok !== false; }

  gone(k) { return !!(this.power.off[k] || this.power.dead[k]); }

  /** One node for everything whole hoses join. Made again when a hose goes; what stood under pressure keeps it. */
  plumb() {
    const before = this.net;
    const pressure = (key) => (before && this.nodes.has(key) ? before.p[this.nodes.get(key)] : 0);
    const net = new Circuit();
    const nodes = new Map();
    const parent = new Map();
    const root = (k) => { let r = k; while (parent.get(r) !== undefined) r = parent.get(r); return r; };
    const room = new Map();
    const ends = new Set(this.items.flatMap((item) => (groupOf(item) || this.lines.some((l) => l.a.item === item.index || l.b.item === item.index) ? Object.keys(item.ports ?? {}).filter((p) => flowOf(item, p) === 'oil').map((p) => `${item.index}.${p}`) : [])));
    const cut = [];
    for (const l of this.lines) {
      const [a, b] = [l.a, l.b].map((e) => `${e.item}.${e.port}`);
      ends.add(a).add(b);
      if (!this.whole(l)) {
        if (this.power.wires[l.index]?.was) cut.push([l, a, b]);
        continue;
      }
      if (root(a) !== root(b)) parent.set(root(a), root(b));
      room.set(root(b), (room.get(root(a)) ?? 0) + (root(a) === root(b) ? 0 : room.get(root(b)) ?? 0) + areaOf(sqrt(bore(l.wire) * 4 / PI)) * above(l.wire.length, 1));
    }
    // A T-piece, a filter: everything it is joined with is one
    for (const item of this.items) {
      const own = groupOf(item) ? [] : [...ends].filter((e) => e.startsWith(`${item.index}.`));
      for (const e of own.slice(1)) if (root(own[0]) !== root(e)) parent.set(root(e), root(own[0]));
    }
    const tank = new Set(this.tanks.filter((t) => !this.power.off[t.item]).flatMap((t) => [root(`${t.item}.out`), root(`${t.item}.back`)]));
    for (const key of ends) {
      const r = root(key);
      if (tank.has(r)) { nodes.set(key, 0); continue; }
      if (!nodes.has(r)) nodes.set(r, net.node(2e-5 / OIL + (room.get(r) ?? 0) / HOSE, pressure(key)));
      nodes.set(key, nodes.get(r));
    }
    Object.assign(this, { net, nodes });
    this.at = (k, port) => nodes.get(`${k}.${port}`);
    this.open = cut.flatMap(([l, a, b]) => [a, b].map((key) => nodes.get(key)).filter((x) => x).map((x) => ({ o: net.opening(x, 0, flowK(bore(l.wire))), key: `w${l.index}` })));
    for (const h of this.holes) {
      const x = this.at(h.item, h.port);
      if (x) this.open.push({ o: net.opening(x, 0, flowK(h.mm2)), key: h.key });
    }
    this.sucks = cut.filter(([l]) => [l.a, l.b].some((e) => this.tanks.some((t) => t.item === e.item)));
    for (const x of [...this.pumps, ...this.banks, ...this.movers, ...this.stores]) x.fit(this, net);
    this.findLevers();
  }

  /** Which section of which bank feeds which ram: along the hoses. */
  findLevers() {
    const whole = (l) => this.whole(l);
    for (const m of this.movers) m.section = null;
    for (const bank of this.banks) {
      for (const s of bank.sections) {
        const reach = (port) => follow(this.items, this.lines, { item: bank.item, port }, whole);
        s.feeds = [];
        for (const [port, way] of [[`A${s.n}`, 1], [`B${s.n}`, -1]]) {
          for (const e of reach(port)) {
            const m = this.movers.find((x) => x.item === e.item && (e.port === 'A' || e.port === 'B'));
            if (!m) continue;
            if (!s.feeds.includes(m)) s.feeds.push(m);
            m.section ??= s;
            m.way = e.port === 'A' ? way : -way;
          }
        }
      }
    }
    // One pump behind a bank: P reaches its outlet, and its inlet a tank
    for (const bank of this.banks) bank.pumps = this.pumps.filter((p) => follow(this.items, this.lines, { item: bank.item, port: 'P' }, whole).some((e) => e.item === p.item && e.port === 'out'));
    for (const p of this.pumps) p.primed = this.tanks.some((t) => this.at(p.item, 'in') === 0 && !this.power.off[t.item]);
  }

  cut(w, at, dir) {
    const line = this.lines.find((l) => l.index === w.index);
    if (!line) return false;
    w.was = true;
    this.leaks.ofHose(w, 'oil', at, dir, [line.a.item, line.b.item]);
    this.plumb();
    return true;
  }

  /** A hole in a ram, a pump, a valve or the tank. */
  holed(k, { mm2, at, dir }) {
    const item = this.items[k];
    const group = groupOf(item);
    const key = this.leaks.ofItem(item, 'oil', { mm2, at, dir });
    if (group === 'oiltank') { this.tanks.find((t) => t.item === k).hole += mm2; return true; }
    const port = { ram: 'A', oilmotor: 'A', pump: 'out', valve: 'P', accumulator: 'port' }[group];
    if (!port) return false;
    this.holes.push({ item: k, port, mm2, key });
    this.plumb();
    return true;
  }

  stopItem(k) {
    const mine = [...this.pumps, ...this.banks, ...this.movers, ...this.tanks, ...this.stores].find((x) => x.item === k);
    if (!mine) return false;
    if (!this.power.off[k] && mine.breaks) this.holed(k, { mm2: mine.breaks });
    else this.plumb();
    return true;
  }

  // ------------------------------------------------------------------------------------- one step

  /** Levers: from the program, through the lead of each section, and as fast as a spool moves. */
  listen(dt, orders) {
    const set = orders?.set ?? {};
    for (const bank of this.banks) {
      for (const s of bank.sections) {
        const hears = !this.gone(bank.item) && (s.signal ? s.radio?.alive : false);
        let want = 0;
        if (hears) {
          for (const m of s.feeds) {
            const told = set[m.id] ?? (m.link ? set[m.link.id] : undefined) ?? set[this.items[m.item].id];
            if (typeof told === 'number' && Number.isFinite(told)) want = clamp(told, -1, 1);
            else if (orders?.fire?.has(m.id) || orders?.fire?.has(m.link?.id)) want = s.held = 1;
            else if (orders?.retract?.has(m.id) || orders?.retract?.has(m.link?.id)) want = s.held = -1;
            else want ||= s.held ?? (m.link && orders?.wheels ? clamp(orders.wheels[m.link.index] || 0, -1, 1) * (m.drive?.sense ?? 1) : 0);
          }
        }
        s.y += clamp(want - s.y, -dt / 0.06, dt / 0.06);
      }
    }
  }

  before(dt, motion) {
    const hot = this.T > 90 ? 2 : 1;
    const thin = hot * (1 + max(0, this.T - 40) / 120);
    this.dry = this.litres < 0.04 * this.full || !this.full;
    for (const p of this.pumps) p.before(this, dt, thin);
    for (const m of this.movers) m.before(this, dt, thin, motion);
    for (const b of this.banks) b.before(this);
    for (const s of this.stores) s.before(this);
    this.net.solve(dt);
    for (const p of this.pumps) p.after(this, dt);
    for (const m of this.movers) m.after(this, dt);
    for (const { o, key } of this.open) this.lose(key, max(0, o.q) * 1000 * dt);
    this.run(dt);
  }

  lose(key, litres) {
    const out = min(this.litres, litres);
    if (out <= 0) return;
    this.litres -= out;
    this.books.lost += out;
    this.leaks.spill(key, out);
  }

  /** What runs out of the tank by its own weight, and how warm the oil gets: all that the pump gave and no ram took. */
  run(dt) {
    for (const t of this.tanks) if (t.hole > 0) this.lose(`i${t.item}oil`, leak(t.hole, 0.02 * (0.1 + this.litres / this.full), 0.87) * dt);
    for (const [l] of this.sucks) this.lose(`w${l.index}`, leak(bore(l.wire), 0.02, 0.87) * dt);
    // Every opening the oil is pressed through warms it, and so do the gears of the pumps
    let J = this.rubbed * dt;
    this.rubbed = 0;
    const { p } = this.net;
    for (const o of this.net.openings) J += o.q * (max(p[o.a], VOID) - max(p[o.b], VOID)) * dt;
    this.books.heat += J;
    this.T += (J - (this.cools ?? 12) * (this.T - 25) * dt) / (max(this.litres, 1) * (RHO / 1000) * HEAT);
  }

  /** Every now and then: does anything stand under more than it was made for? */
  check() {
    for (const l of this.lines) {
      const w = this.power.wires[l.index];
      if (!w.ok) continue;
      const bar = above(l.wire.bar, 275);
      const now = this.net.p[this.nodes.get(`${l.a.item}.${l.a.port}`)] / BAR;
      if (now > above(l.wire.bursts, 4 * bar)) this.power.openWire(w, 'cut', this.power.middleOf(w), `${w.id} burst: ${round(now)} bar in a hose good for ${round(bar)}`);
    }
  }

  // ------------------------------------------------------------------------------------- what others ask

  /** Can this ram or motor still be moved: pump, tank, valve, its lead and both hoses. */
  lives(m) { return !m.coupling?.gone && this.whyNot(m) === null; }

  /** Why this ram or motor can't be moved, in words, or null. */
  whyNot(m) {
    const name = (k) => this.power.robot.items[k].id;
    const runsOut = (item, port) => { const x = this.at(item, port); return x === undefined || this.open.some(({ o }) => o.a === x); };
    const s = m.section;
    if (this.gone(m.item)) return `${name(m.item)} is gone`;
    if (!s) return `no whole hose leads from a valve to ${name(m.item)}`;
    if (this.gone(s.bank.item)) return `${name(s.bank.item)} is gone`;
    if (!s.radio?.alive) return `section ${s.n} of ${name(s.bank.item)} gets no signal from a receiver`;
    if (this.litres < 0.04 * this.full) return 'there is no oil left';
    if (m.ports.some((port) => runsOut(m.item, port))) return `a hose of ${name(m.item)} is open`;
    const { pumps } = s.bank;
    if (pumps.some((p) => p.primed && !this.gone(p.item) && !runsOut(p.item, 'out') && this.power.turns(p))) return null;
    const p = pumps[0];
    if (!p) return `no whole hose leads from a pump to ${name(s.bank.item)}`;
    return this.gone(p.item) ? `${name(p.item)} is gone` : !p.primed ? `${name(p.item)} sucks air` : runsOut(p.item, 'out') ? `the line of ${name(p.item)} is open` : `nothing turns ${name(p.item)}`;
  }

  faults() {
    return this.movers.filter((m) => m.link).map((m) => ({ m, why: this.whyNot(m) })).filter(({ why }) => why)
      .map(({ m, why }) => ({ link: m.link.id, item: this.power.robot.items[m.item].id, say: `${m.link.id}: ${why}` }));
  }

  get bar() { return max(0, ...this.pumps.map((p) => (this.at(p.item, 'out') ? this.net.p[this.at(p.item, 'out')] : 0))) / BAR; }

  senses() { return { bar: Math.round(this.bar), l: Math.round(10 * this.litres) / 10, C: Math.round(this.T) }; }
}

/** m3/s per sqrt(Pa) of an opening of mm2. */
const flowK = (mm2) => 0.62 * mm2 * 1e-6 * sqrt(2 / RHO);

/** Speed a rotor will have at the end of the step without this force, and what a newton of it adds. */
function ahead(x, node) {
  const { g, s } = node;
  x.free = s * (g.free + g.gain * (g.pull - s * node.em));
  x.ease = s * s * g.gain;
}

/** What a ram or a motor drove has torn off. Its rotor still turns as the tear left it, and nothing the oil does would slow it any more: it must not pump. */
const torn = (oil, m) => oil.power.off[m.item] || !m.coupling || m.coupling.gone;

/**
 * The ends of a cylinder stop its piston within a few millimetres: a stiff spring with a damper, worked into how fast the piston
 * will be. Gives back the force of the end for the speed that comes out, or null in between.
 */
function endStop(x, stroke, piston, dt) {
  const over = x > stroke ? x - stroke : min(x, 0);
  if (!over || !piston.ease) return null;
  const M = dt / piston.ease;
  const [k, c] = [M * 150 * 150, 1.4 * M * 150];
  const stiff = 1 + piston.ease * (k * dt + c);
  piston.free = (piston.free - piston.ease * k * over) / stiff;
  piston.ease /= stiff;
  return (v) => { const F = -(k * (over + v * dt) + c * v); return over > 0 ? min(0, F) : max(0, F); };
}

const BUILD = {
  oiltank(oil, item) {
    const holds = above(item.spec.litres, 20);
    oil.tanks.push({ item: item.index, litres: min(holds, above(item.spec.filled, holds)), hole: 0, breaks: 500 });
  },

  pump(oil, item) {
    const { spec, index } = item;
    const D = (above(spec.ccm, 16) * 1e-6) / (2 * PI);                         // m3 per rad
    const wear = clamp(spec.wear ?? 0, 0, 1);
    const bar = above(spec.bar, 210);
    const node = oil.power.train.addRotor(index, { inertia: 2e-5 * above(spec.ccm, 16), dry: 0.02 * D * bar * BAR, strong: 4 * D * bar * BAR, rated: D * bar * BAR });
    oil.pumps.push({
      item: index, node, D, bar, breaks: 60, prime: 1, way: 1,
      // Oil that slips back past the gears: 2% of 1500 rpm at full pressure when new, a quarter when worn out
      slips: ((0.02 + 0.25 * wear * wear) * D * 157) / (bar * BAR),
      fit(o, net) {
        const [a, b] = [o.at(index, 'in') ?? 0, o.at(index, 'out')];
        this.out = b;
        this.piston = b === undefined ? null : net.piston([[a, D], [b, -D]]);
        this.gap = b === undefined ? null : net.opening(b, a, 0, { relief: true, set: 0, K: this.slips });
      },
      before(o, dt, thin) {
        if (!this.piston) return;
        const fed = this.primed && !o.dry && !o.gone(index);
        this.prime = clamp(this.prime + (fed ? dt / 0.3 : -dt / 0.15), 0, 1);      // air gets into it, and out again
        ahead(this.piston, node);
        this.piston.free = max(0, this.way * this.piston.free);
        this.piston.ends.forEach((end, k) => { end[1] = (k ? -D : D) * this.prime; });
        this.gap.K = this.slips * thin;
      },
      after(o, dt) {
        if (!this.piston) { node.em = 0; return; }
        // 8% of its work goes into its own gears
        const load = min(0, this.piston.force);
        const em = load / 0.92;
        node.em = node.urge = this.way * em;
        o.books.pumps -= em * max(0, this.piston.v) * dt;
        o.rubbed -= (em - load) * max(0, this.piston.v);
        this.lMin = -this.piston.ends[1][1] * this.piston.v * 6e4;
      },
    });
  },

  valve(oil, item) {
    const { spec, index } = item;
    const ports = Object.keys(item.ports ?? {});
    const ways = above(spec.ways, ports.filter((p) => /^A\d*$/.test(p)).length || 1);
    const rated = above(spec.lMin, 60) / 6e4;
    const K = rated / sqrt(7 * BAR);
    const bar = above(spec.bar, 200) * BAR;
    const bank = { item: index, bar, pumps: [], sections: [], breaks: 60, feels: 0 };
    for (let n = 1; n <= ways; n++) {
      const port = [`s${n}`, ways === 1 ? 'signal' : ''].find((p) => ports.includes(p)) ?? null;
      bank.sections.push({ n, bank, port, y: 0, feeds: [], radio: null, signal: null, items: [index] });
    }
    bank.fit = (o, net) => {
      const P = o.at(index, 'P');
      const T = o.at(index, 'T') ?? 0;
      bank.P = P;
      bank.T = T;
      bank.main = P === undefined ? null : net.relief(P, T, bar, rated / (6 * BAR));
      bank.idle = P === undefined ? null : net.relief(P, T, IDLES, rated / (3 * BAR));
      for (const s of bank.sections) {
        const [a, b] = ['A', 'B'].map((x) => o.at(index, `${x}${ways === 1 && ports.includes(x) ? '' : s.n}`));
        const line = (p, q) => (p === undefined || q === undefined ? null : net.opening(p, q, 0, { oneWay: true }));
        s.lines = { pa: line(P, a), pb: line(P, b), at: line(a, T), bt: line(b, T) };
        s.a = a;
        s.b = b;
        // Every port has its own relief, a fifth above the pump's, and draws oil from the tank before it draws air
        for (const x of [a, b]) {
          if (!x) continue;
          net.relief(x, T, 1.2 * bar, rated / (6 * BAR));
          net.relief(T, x, 0.2 * BAR, rated / (1 * BAR));
        }
      }
    };
    bank.before = (o) => {
      let most = 0;
      let busy = false;
      const dead = o.gone(index);
      for (const s of bank.sections) {
        const y = dead ? 0 : s.y;
        const { pa, pb, at, bt } = s.lines;
        const set = (line, share) => { if (line) { line.K = K * share; line.most = rated * share; } };
        set(pa, max(0, y));
        set(pb, max(0, -y));
        set(bt, max(0, y));
        set(at, max(0, -y));
        if (abs(y) < 0.02) continue;
        busy = true;
        const x = y > 0 ? s.a : s.b;
        if (x) most = max(most, o.net.p[x]);
      }
      // The pump gives as much as the hardest load asks for and a little more; with every lever at rest it turns easily
      // It takes a moment to feel that, and so a load that bounces on the oil comes to rest
      bank.feels += (most - bank.feels) * 0.13;
      // Banks that hang on one line tell the pump together: a bank at rest beside a busy one may not let its oil go home
      bank.asks = busy ? min(bank.feels + MARGIN, bar) : IDLES;
      if (bank.idle) bank.idle.set = max(...o.banks.filter((b) => b.P === bank.P).map((b) => b.asks ?? IDLES));
    };
    oil.banks.push(bank);
  },

  ram(oil, item) {
    const { spec, index } = item;
    const front = areaOf(above(spec.bore, 50));
    const back = front - areaOf(above(spec.rod, 0.55 * above(spec.bore, 50)));
    const stroke = above(spec.stroke, 300) / 1000;
    const oneWay = !item.ports?.B;
    const wear = clamp(spec.wear ?? 0, 0, 1);
    const bar = above(spec.bar, 200);
    const rod = above(spec.rod, 0.55 * above(spec.bore, 50));
    const node = oil.power.train.addRotor(index, { inertia: 1 + (rod * rod * stroke * 1000 * 6.2e-6 * 1.6), dry: 0.012 * front * bar * BAR, ratio: 1000 });
    node.phi = 0;
    oil.movers.push({
      item: index, node, front, back, stroke, ports: oneWay ? ['A'] : ['A', 'B'], x: 0, breaks: 40, starts: 0,
      // Past the seals: a new ram creeps a twentieth of a millimetre a second under full pressure (decided 25 Dec 05:40: a machine whose seals are
      // whole does not sink half a metre in a quarter of an hour), a worn one five centimetres
      slips: (((0.05 + 55 * wear * wear) / 1000) * front) / (bar * BAR),
      fit(o, net) {
        const [a, b] = [o.at(index, 'A') ?? 0, oneWay ? 0 : o.at(index, 'B') ?? 0];
        Object.assign(this, { a, b });
        this.piston = net.piston([[a, front], [b, -back]]);
        this.gap = a !== b ? [net.opening(a, b, 0, { relief: true, set: 0, K: this.slips }), net.opening(b, a, 0, { relief: true, set: 0, K: this.slips })] : [];
        this.base = [net.C[a], net.C[b]];
      },
      before(o, dt, thin) {
        const { net } = o;
        const c = this.coupling;
        // Torn off, or what it moved is gone: the rod stays where it is. A bucket that tumbles away had pumped 20 litres overboard in half a second and heated the rest to 790 degrees
        const loose = torn(o, this);
        const now = c?.strut && !loose ? c.strut.length - c.strut.rest - this.starts : this.x;
        // What it really moved by, against what the oil was worked out for
        const off = this.fresh ? now - this.x - this.gone : 0;
        this.x = now;
        this.fresh = true;
        const room = clamp(now, 0, stroke);
        if (this.a) {
          net.C[this.a] = this.base[0] + (front * (room + 0.02)) / OIL;
          net.p[this.a] = max(VOID, net.p[this.a] - (front * off) / net.C[this.a]);
        }
        if (this.b) {
          net.C[this.b] = this.base[1] + (back * (stroke - room + 0.02)) / OIL;
          net.p[this.b] = max(VOID, net.p[this.b] + (back * off) / net.C[this.b]);
        }
        ahead(this.piston, node);
        if (loose) this.piston.free = 0;
        this.stop = loose ? null : endStop(now, stroke, this.piston, dt);        // its place stands still from now on: an end of the cylinder would push for ever
        for (const gap of this.gap) gap.K = this.slips * thin;
      },
      after(o, dt) {
        const loose = torn(o, this);
        node.em = node.urge = loose ? 0 : this.piston.force + (this.stop?.(this.piston.v) ?? 0);
        this.gone = loose ? 0 : this.piston.v * dt;
        o.books.movers += this.piston.force * this.piston.v * dt;
      },
    });
  },

  oilmotor(oil, item) {
    const { spec, index } = item;
    const gear = above(spec.gear, 1);
    const D = (above(spec.ccm, 80) * 1e-6) / (2 * PI) * gear;                    // m3 per rad of what it turns
    const bar = above(spec.bar, 200);
    const wear = clamp(spec.wear ?? 0, 0, 1);
    const node = oil.power.train.addRotor(index, { inertia: 2e-5 * above(spec.ccm, 80) * gear * gear, eff: 0.9 - 0.1 * wear, dry: 0.03 * D * bar * BAR, strong: 3 * D * bar * BAR, rated: D * bar * BAR, ratio: gear });
    oil.movers.push({
      item: index, node, D, ports: ['A', 'B'], breaks: 40, x: 0, motor: true,
      slips: ((0.03 + 0.25 * wear * wear) * D * ((above(spec.maxRpm, 1500 / gear) * PI) / 30)) / (bar * BAR),
      fit(o, net) {
        const [a, b] = [o.at(index, 'A') ?? 0, o.at(index, 'B') ?? 0];
        this.piston = net.piston([[a, D], [b, -D]]);
        this.gap = a !== b ? [net.opening(a, b, 0, { relief: true, set: 0, K: this.slips }), net.opening(b, a, 0, { relief: true, set: 0, K: this.slips })] : [];
      },
      before(o, dt, thin) {
        ahead(this.piston, node);
        if (torn(o, this)) this.piston.free = 0;
        for (const gap of this.gap) gap.K = this.slips * thin;
      },
      after(o, dt) {
        node.em = node.urge = torn(o, this) ? 0 : this.piston.force;
        o.books.movers += node.em * this.piston.v * dt;
      },
    });
  },

  /** Nitrogen behind a rubber bladder: takes nothing below its own pressure. */
  accumulator(oil, item) {
    const { spec, index } = item;
    const V0 = above(spec.litres, 4) / 1000;
    const p0 = above(spec.bar, 90) * BAR;
    oil.stores.push({
      item: index, breaks: 30,
      fit(o, net) { this.at = o.at(index, 'port'); this.base = this.at ? net.C[this.at] : 0; },
      before(o) {
        if (!this.at) return;
        const p = o.net.p[this.at];
        o.net.C[this.at] = this.base + (p > p0 ? (V0 * ((p0 + 1e5) / (p + 1e5)) ** (1 / 1.4)) / (1.4 * (p + 1e5)) : 1e-13);
      },
    });
  },
};
