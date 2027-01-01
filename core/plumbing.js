// What the parts of an engine, a cooling system and an oil circuit are, and what their hoses join. Used by the simulation, which
// follows the hoses that are still whole, and by the inspector, who says in plain words what is missing.
//
// A part belongs here by spec.group: engine, starter, fuel (its tank), radiator, exhaust, clutch, gearbox, halfshaft, pump, valve,
// oiltank, ram, oilmotor, accumulator, hub (with a disc brake). The names of their ports are the same everywhere:
//   engine       fuel · water_out, water_in · throttle            starter   leads (12 V)          fuel        out
//   radiator     in, out · fan (12 V)                             pump      in, out               oiltank     out, back
//   valve        P, T, A1, B1, A2, B2 … · s1, s2 … (signals)      ram       A (pushes out), B     oilmotor    A, B, drain
//   accumulator  port                                             hub       signal (its brake)
import { flowsIn } from './catalog/wiring.js';

export const GROUPS = new Set([
  'engine', 'starter', 'fuel', 'radiator', 'exhaust', 'clutch', 'brake', 'gearbox', 'halfshaft', 'hub', 'pump', 'valve', 'oiltank', 'ram', 'oilmotor', 'accumulator',
]);

/** The group of a part, or null for everything the small store sells. */
export function groupOf(item) {
  const { group, medium } = item?.spec ?? {};
  if (GROUPS.has(group)) return group;
  return medium === 'oil' && item.kind === 'ram' ? 'ram' : null;
}

/** What a port takes: 'oil', 'fuel', 'water', 'gas', or null when it is electrical. */
export function flowOf(item, port) {
  const type = item?.ports?.[port]?.type;
  return ['oil', 'fuel', 'water', 'gas'].includes(type) ? type : null;
}

/** Hoses for oil, fuel and water of a robot: [{ index, id, of, a: { item, port }, b: { item, port }, wire }]. */
export function linesOf(wires) {
  return wires.map((wire) => ({ wire, of: flowsIn(wire.awg) })).filter(({ of }) => of && of !== 'gas').map(({ wire, of }) => ({
    index: wire.index, id: wire.id, of, a: { item: wire.from.item, port: wire.from.port }, b: { item: wire.to.item, port: wire.to.port }, wire,
  }));
}

/**
 * Every port a hose from this one leads to, with the hoses on the way: [{ item, port, by: [line index] }]. Through anything that
 * is no part of a group (a T-piece, a filter), but not through a pump, a valve or a radiator.
 */
export function follow(items, lines, from, whole = () => true) {
  const found = [];
  const seen = new Set([`${from.item}.${from.port}`]);
  const queue = [{ ...from, by: [] }];
  while (queue.length) {
    const here = queue.shift();
    for (const line of lines) {
      if (!whole(line)) continue;
      const next = same(line.a, here) ? line.b : same(line.b, here) ? line.a : null;
      if (!next || seen.has(`${next.item}.${next.port}`)) continue;
      const there = { ...next, by: [...here.by, line.index] };
      seen.add(`${next.item}.${next.port}`);
      found.push(there);
      const item = items[next.item];
      if (groupOf(item)) continue;
      for (const port of Object.keys(item?.ports ?? {})) {
        if (port === next.port || flowOf(item, port) !== line.of || seen.has(`${next.item}.${port}`)) continue;
        seen.add(`${next.item}.${port}`);
        queue.push({ item: next.item, port, by: there.by });
      }
    }
  }
  return found;
}

const same = (p, q) => p.item === q.item && p.port === q.port;

// ---------------------------------------------------------------------------------------------- the inspector

const { abs, cos, hypot, min, sin } = Math;
const and = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const hose = (from, to, awg) => `{ from: '${from}', to: '${to}', awg: '${awg}' }`;
const mm = (metres) => Math.round(metres * 1000);

/**
 * What is missing or wrong with engines, cooling, fuel and oil of a compiled robot, in plain words with the wire or the part
 * that puts it right. robot → [{ level: 'stop' | 'remark', where, ids, say }]. A machine with none of that gets [].
 */
export function plumbed(robot) {
  const items = robot.items ?? [];
  const strong = items.filter(onHighVolts);
  if (!strong.length && !items.some(groupOf)) return [];
  const look = new Look(robot);
  for (const item of strong) switchedOff(look, item, item.id);
  for (const item of items) CHECK[groupOf(item)]?.(look, item, item.id);
  look.hoses();
  return look.found;
}

const onHighVolts = (item) => item.kind === 'esc' && item.spec?.minV >= 100;

/** Between a pack of 350 V and what it feeds there has to be a link for the hand and a contactor that opens in a crash. */
function switchedOff(k, inverter, id) {
  const ways = [];
  const walk = (item, passed) => {
    for (const port of Object.keys(item.ports ?? {})) for (const { wire, other } of k.leads(item, port)) {
      if (wire.kind !== 'power' || passed.includes(other)) continue;
      if (other.kind === 'battery') ways.push([...passed, other]);
      else if (['dc', 'battery'].includes(other.ports?.[k.portOf(wire, other)]?.type) && other.kind !== 'esc') walk(other, [...passed, other]);
    }
  };
  walk(inverter, [inverter]);
  const is = (test) => ways.length > 0 && ways.every((way) => way.some(test));
  const contactor = (i) => i.spec?.type === 'contactor';
  if (!ways.length) return;                                                // without current at all: the circuit has said so
  if (!is(contactor)) k.stop(inverter, `350 V come straight from ${ways[0].at(-1).id}. A contactor belongs between them, which opens in a crash: contactor-ev-400, its coil on 12 V.`);
  if (!is((i) => i.kind === 'switch' && !contactor(i))) k.stop(inverter, `nobody can switch the 350 V off by hand. Put a link that comes out between ${ways[0].at(-1).id} and the contactor.`);
}

class Look {
  constructor(robot) {
    this.robot = robot;
    this.items = robot.items;
    this.wires = robot.circuit?.wires ?? [];
    this.lines = linesOf(this.wires.filter((w) => w.ok !== false));
    this.found = [];
  }

  say(level, item, say, ids = []) { this.found.push({ level, where: item.id, ids: [item.id, ...ids], say: `${item.id}: ${say}` }); }
  stop(item, say, ids) { this.say('stop', item, say, ids); }
  remark(item, say, ids) { this.say('remark', item, say, ids); }

  all(group) { return this.items.filter((i) => groupOf(i) === group); }

  /** What the hose at this port leads to: [{ item, port }], the items themselves. */
  reach(item, port) {
    return item.ports?.[port] ? follow(this.items, this.lines, { item: item.index, port }).map((e) => ({ item: this.items[e.item], port: e.port })) : [];
  }

  /** Wires (not hoses) at a port, with what is at their other end. */
  leads(item, port) {
    const out = [];
    for (const wire of this.wires) {
      if (wire.ok === false) continue;
      const [a, b] = [wire.from, wire.to];
      if (a.item === item.index && a.port === port) out.push({ wire, other: this.items[b.item], port: b.port });
      if (b.item === item.index && b.port === port) out.push({ wire, other: this.items[a.item], port: a.port });
    }
    return out;
  }

  portOf(wire, item) { return (wire.from.item === item.index ? wire.from : wire.to).port; }
  drives(test) { return (this.robot.drives ?? []).filter(test); }
  usedBy(item) { return this.drives((d) => [d.from, d.use, d.box, d.clutch, d.toItem, ...(d.halves ?? [])].includes(item.index)); }

  /** Is it bolted, welded or clamped to something with this in between or nothing? */
  holds(a, b) { return (this.robot.joints ?? []).some((j) => (j.a === a.index && j.b === b.index) || (j.a === b.index && j.b === a.index)); }
  neighbours(item) { return (this.robot.joints ?? []).flatMap((j) => (j.a === item.index ? [this.items[j.b]] : j.b === item.index ? [this.items[j.a]] : [])).filter(Boolean); }

  /** Hoses that are too weak, or shorter than the way their ends go apart. */
  hoses() {
    const banks = this.all('valve');
    for (const line of this.lines) {
      const { wire } = line;
      const [a, b] = [line.a, line.b].map((e) => this.items[e.item]);
      const where = { id: wire.id };
      if (line.of === 'oil') {
        const sucks = [a, b].some((i) => groupOf(i) === 'oiltank');
        const bank = banks.find((k) => [a, b].includes(k)) ?? banks[0];
        const most = bank?.spec.bar ?? 0;
        if (!sucks && wire.bar > 0 && most > wire.bar) this.say('stop', where, `is good for ${wire.bar} bar, and ${bank.id} lets the pressure go only at ${most}. Take a stronger hose.`, [bank.id]);
      }
      const far = furthest(this.robot, wire);
      if (far && far.gap > wire.length + 0.005) {
        this.say('stop', where, `is ${mm(wire.length)} mm long, and its ends are ${mm(far.gap)} mm apart when ${far.link} is all the way ${far.way}. Give it ${Math.ceil(mm(far.gap - wire.length) / 50) * 50 + 50} mm of slack.`, [a.id, b.id, far.link]);
      }
    }
  }
}

const CHECK = {
  engine(k, item, id) {
    // Fuel
    const tanks = k.reach(item, 'fuel').filter((e) => groupOf(e.item) === 'fuel').map((e) => e.item);
    const spare = k.all('fuel')[0];
    if (item.ports?.fuel && !tanks.length) k.stop(item, `no fuel gets to it. Run a fuel hose from a tank: ${hose(`${spare?.id ?? '<tank>'}.out`, `${id}.fuel`, 'fuel-8')}.`);
    // A tank is filled with what its engine burns; two engines that burn different things can't share one
    for (const t of tanks) {
      const other = k.all('engine').find((e) => e !== item && e.index < item.index && e.spec.fuel !== item.spec.fuel && k.reach(e, 'fuel').some((x) => x.item === t));
      if (other) k.stop(item, `it burns ${item.spec.fuel}, and ${other.id}, which burns ${other.spec.fuel}, drinks from ${t.id} as well. Give each a tank of its own.`, [t.id, other.id]);
    }
    // Water: out of the top into a radiator, and out of the other end of that back again
    if (item.ports?.water_out) {
      const [hot, cold] = ['water_out', 'water_in'].map((p) => k.reach(item, p).filter((e) => groupOf(e.item) === 'radiator'));
      const good = hot.some((a) => cold.some((b) => a.item === b.item && a.port !== b.port));
      const r = (hot[0] ?? cold[0])?.item ?? k.all('radiator')[0];
      if (!good) {
        const say = !hot.length && !cold.length ? 'its cooling water goes nowhere, and without water it seizes in three minutes'
          : !cold.length ? 'the hot water runs out to the radiator and nothing brings it back' : !hot.length ? 'the hot water has no way out of it' : 'both water hoses end at the same end of the radiator, so the water goes round without cooling';
        k.stop(item, `${say}. It takes two hoses: ${hose(`${id}.water_out`, `${r?.id ?? '<radiator>'}.in`, 'water-20')} and ${hose(`${r?.id ?? '<radiator>'}.out`, `${id}.water_in`, 'water-20')}.`, r ? [r.id] : []);
      } else if ((r.spec.kW ?? 40) < 0.7 * (item.spec.waterKW ?? 0)) k.remark(item, `it gives ${item.spec.waterKW} kW to its water at full power, and ${r.id} takes ${r.spec.kW} kW out of it. It will boil when it has to work long.`, [r.id]);
    }
    if (!k.all('exhaust').some((x) => k.holds(x, item))) k.stop(item, 'it has no exhaust. Bolt one to its manifold (fix type bolts, to: the engine): without it everything within 150 mm chars.');
    starts(k, item, id);
    if (item.ports?.throttle && !k.leads(item, 'throttle').some((l) => l.other.ports?.[l.port]?.type === 'signal')) {
      k.stop(item, `nothing tells it how much gas to give. Run a signal lead from a channel of the receiver to ${id}.throttle.`);
    }
    // Held by something that is not its own
    const own = new Set([item.index]);
    const queue = [item];
    let held = false;
    while (queue.length && !held) {
      for (const n of k.neighbours(queue.shift())) {
        if (own.has(n.index)) continue;
        own.add(n.index);
        const group = groupOf(n);
        if (!group) { held = true; break; }
        if (group === 'gearbox' || group === 'clutch') queue.push(n);
      }
    }
    if (!held) k.stop(item, `it stands loose: ${item.mass > 50 ? `${Math.round(item.mass)} kg that turn round their own shaft at the first push of the gas` : 'it would fall out'}. Bolt its feet or its bell to the frame.`);
    if (!k.drives((d) => d.from === item.index && d.works).length && !k.drives((d) => d.from === item.index).length) k.stop(item, `it turns nothing. Add a drive with from: '${id}': a gearbox for wheels, or a pump on its shaft.`);
  },

  gearbox(k, item, id) {
    const drive = k.usedBy(item)[0];
    if (!drive) { k.stop(item, `no drive uses it. { type: 'gearbox', from: '<engine>', use: '${id}', by: ['<clutch>', '<half shaft>', '<half shaft>'], to: ['<wheel>', '<wheel>'] }.`); return; }
    if (!drive.works) return;
    const [engine, clutch] = [drive.from, drive.clutch].map((x) => k.items[x]);
    if (!k.holds(item, engine) && !(k.holds(item, clutch) && k.holds(clutch, engine))) k.stop(item, `it is not bolted to ${engine.id}, so the torque turns the gearbox and not the wheels. Its bell goes on the bell of the engine, with ${clutch.id} between them.`, [engine.id, clutch.id]);
  },

  clutch(k, item, id) {
    const drive = k.usedBy(item)[0];
    const own = `{ type: 'clutch', use: '${id}', from: '<motor or link>', to: '<link>' }`;
    if (!drive) k.stop(item, item.spec.watts ? `no drive goes through it, so it joins nothing. drives: { grab: ${own} }.` : `no drive goes through it. Name it in by: of the gearbox, or make it a drive of its own: ${own}.`);
    if (!drive || item.spec.watts) return;                                // the wires of a coil are the circuit's business
    const port = Object.keys(item.ports ?? {}).find((p) => item.ports[p].type === 'signal');
    if (port && !k.leads(item, port).length) k.stop(item, `nothing tells it when to close. Run a signal lead from the receiver to ${id}.${port}.`);
  },

  brake(k, item, id) {
    if (!k.drives((d) => d.type === 'brake' && d.use === item.index).length) k.stop(item, `no drive uses it, so it stops nothing. drives: { stop: { type: 'brake', use: '${id}', to: '<the link it stops>' } }.`);
  },

  hub(k, item, id) {
    const drive = k.drives((d) => d.type === 'brake' && d.use === item.index)[0];
    if (drive && item.ports?.signal && !k.leads(item, 'signal').length) k.stop(item, `${drive.id} brakes with it, and nothing presses its pads. Run a signal lead from the receiver to ${id}.signal.`);
  },

  halfshaft(k, item) { if (!k.usedBy(item).length) k.stop(item, 'it drives nothing. Name it in by: of a gearbox, or take it out.'); },
  exhaust(k, item) { if (!k.all('engine').some((e) => k.holds(e, item))) k.stop(item, 'it is on no engine. Bolt it to the manifold of one, or take it out.'); },
  starter(k, item) { if (!k.all('engine').some((e) => k.holds(e, item))) k.stop(item, 'its pinion reaches no engine. Bolt it to the bell of one.'); },

  fuel(k, item) { if (!k.reach(item, 'out').some((e) => groupOf(e.item) === 'engine')) k.stop(item, 'no engine drinks from it. Run a fuel hose from it to one, or take it out.'); },
  radiator(k, item, id) {
    if (!['in', 'out'].every((p) => k.reach(item, p).length)) k.stop(item, `water has to come in and go out: it needs a hose at ${id}.in and one at ${id}.out.`);
    else if (item.ports?.fan && !k.leads(item, 'fan').length) k.remark(item, `its fan has no current. Standing still it cools half as well: run two wires from 12 V to ${id}.fan.`);
  },

  pump(k, item, id) {
    const turned = k.drives((d) => d.toItem === item.index);
    if (!turned.length) k.stop(item, `nothing turns it. Its shaft goes on that of an engine or a motor: { type: 'direct', from: '<engine>', to: '${id}' }, or over a belt or gears.`);
    const tank = k.reach(item, 'in').some((e) => groupOf(e.item) === 'oiltank');
    if (!tank) k.stop(item, `it sucks air. Run an oil hose from a tank: ${hose(`${k.all('oiltank')[0]?.id ?? '<oil tank>'}.out`, `${id}.in`, 'oil-12')}.`);
    const bank = k.reach(item, 'out').find((e) => groupOf(e.item) === 'valve' && e.port === 'P');
    if (!bank) k.stop(item, `its oil goes nowhere. ${hose(`${id}.out`, `${k.all('valve')[0]?.id ?? '<valve bank>'}.P`, 'oil-12')}: the valve bank has the relief valve in it, and without that a pump breaks the first thing that stops.`);
    else if (bank.item.spec.bar > 1.1 * item.spec.bar) k.remark(item, `it is made for ${item.spec.bar} bar, and ${bank.item.id} lets go only at ${bank.item.spec.bar}.`, [bank.item.id]);
    // What all pumps of one engine ask for when something stands against its stop, said once
    const engine = k.items[turned[0]?.from], mine = groupOf(engine) === 'engine' ? k.all('pump').map((p) => [p, k.drives((d) => d.toItem === p.index && d.from === engine.index)[0]]).filter(([, d]) => d) : [];
    if (bank && mine[0]?.[0] === item) {
      const bar = Math.min(bank.item.spec.bar, item.spec.bar), asks = mine.reduce((sum, [p, d]) => sum + (p.spec.ccm * bar) / 62.8 / 0.88 / (d.ratio || 1), 0), gives = Math.max(...engine.spec.curve.map(([, Nm]) => Nm));
      if (asks > 1.1 * gives) k.remark(engine, `at ${bar} bar its pumps ask for ${Math.round(asks)} N·m and it gives ${Math.round(gives)}: a ram against its stop or a track that is held stalls it. Let the program ease off the levers as me.engines.${engine.id}.rpm falls, gear the pumps down, or leave one out.`, mine.map(([p]) => p.id));
    }
  },

  oiltank(k, item, id) {
    if (!k.reach(item, 'out').some((e) => groupOf(e.item) === 'pump')) k.stop(item, `no pump sucks from it. Run an oil hose from ${id}.out to the inlet of one.`);
    // What the rams take in when all of them go out has to be in the tank
    const takes = k.all('ram').reduce((sum, r) => sum + (Math.PI / 4) * (r.spec.rod ?? 0.55 * r.spec.bore) ** 2 * r.spec.stroke * 1e-6, 0);
    const has = k.all('oiltank').reduce((sum, t) => sum + (t.spec.filled ?? t.spec.litres), 0);
    if (takes > 0.6 * has) k.remark(item, `the rams take ${takes.toFixed(1)} l out of it when they are all out, and there are ${has} l. The pump will suck air.`);
  },

  valve(k, item, id) {
    if (!k.reach(item, 'P').some((e) => groupOf(e.item) === 'pump' && e.port === 'out')) k.stop(item, `no pump feeds it. ${hose(`${k.all('pump')[0]?.id ?? '<pump>'}.out`, `${id}.P`, 'oil-12')}.`);
    if (!k.reach(item, 'T').some((e) => groupOf(e.item) === 'oiltank')) k.stop(item, `the oil can't get back. ${hose(`${id}.T`, `${k.all('oiltank')[0]?.id ?? '<oil tank>'}.back`, 'oil-12')}.`);
    const ways = Object.keys(item.ports).filter((p) => /^A\d+$/.test(p)).map((p) => p.slice(1));
    for (const n of ways) {
      const ends = ['A', 'B'].map((x) => k.reach(item, x + n));
      const user = ends.flat()[0]?.item;
      const lead = item.ports[`s${n}`] ? k.leads(item, `s${n}`).length > 0 : true;
      if (user && !lead) k.stop(item, `nothing moves the lever of section ${n}, which feeds ${user.id}. Run a signal lead from the receiver to ${id}.s${n}.`, [user.id]);
      if (!user && item.ports[`s${n}`] && lead) k.remark(item, `section ${n} has a lead and no hoses, so it moves nothing.`);
    }
  },

  ram(k, item, id) { usesOil(k, item, id, item.ports?.B ? ['A', 'B'] : ['A'], 'ram'); },
  oilmotor(k, item, id) {
    usesOil(k, item, id, ['A', 'B'], 'oil motor');
    if (item.ports?.drain && !k.reach(item, 'drain').some((e) => groupOf(e.item) === 'oiltank' || e.port === 'T')) k.stop(item, `the oil that creeps past its gears has no way back and blows its shaft seal out. Run a hose from ${id}.drain to the tank.`);
  },
  accumulator(k, item, id) { if (!k.reach(item, 'port').some((e) => ['pump', 'valve'].includes(groupOf(e.item)))) k.stop(item, `nothing fills it. Join ${id}.port with the line from the pump to the valve.`); },
};

/** A starter on its bell, a battery behind it, and a cable that carries 400 A. */
function starts(k, engine, id) {
  const starter = k.all('starter').find((s) => k.holds(s, engine));
  const [item, port] = starter ? [starter, 'leads'] : [engine, 'start'];
  if (!item.ports?.[port]) {
    k.stop(engine, 'nothing can start it again once it has stalled. Bolt a starter motor to its bell.');
    return;
  }
  // Every cable between the battery and the starter, through links and switches
  const seen = new Set([item.index]);
  const queue = [{ item, port }];
  const thin = [];
  let battery = null;
  while (queue.length) {
    const here = queue.shift();
    for (const l of here.port ? k.leads(here.item, here.port) : Object.keys(here.item.ports ?? {}).flatMap((p) => k.leads(here.item, p))) {
      if (l.wire.kind !== 'power' || seen.has(l.other.index)) continue;
      const type = l.other.ports?.[l.port]?.type;
      if (!['battery', 'dc'].includes(type)) continue;
      const passes = ['switch', 'link', 'fuse', 'relay', 'contactor', 'distribution', 'connector', 'splitter'].some((w) => l.other.kind.includes(w)) || l.other.kind === 'battery';
      if (!passes) continue;
      seen.add(l.other.index);
      if (!(parseFloat(l.wire.awg) >= 35 && /mm2$/.test(l.wire.awg))) thin.push(l.wire);
      if (l.other.kind === 'battery') battery = l.other;
      else queue.push({ item: l.other });
    }
  }
  const path = battery ? null : `${item.id}.${port}`;
  if (path) k.stop(engine, `its starter gets no current. Run two cables of 35 mm2 from the battery over the link to ${path}.`, [item.id]);
  else if (thin.length) k.stop(engine, `its starter draws 400 A, and ${and([...new Set(thin.map((w) => w.id))])} ${thin.length > 1 ? 'are' : 'is'} too thin for that. Use awg: '35mm2' all the way from ${battery.id} to ${item.id}.`, [item.id]);
  else {
    const need = item.spec.volts ?? 12;
    const has = battery.spec.volts ?? 12;
    if (has < 0.75 * need || has > 1.6 * need) k.stop(engine, `its starter is made for ${need} V, and ${battery.id} has ${has} V.`, [item.id, battery.id]);
  }
}

/** A ram or an oil motor: moves something, and both its hoses go to the same section of a valve bank. */
function usesOil(k, item, id, ports, what) {
  if (!k.drives((d) => d.from === item.index).length) k.stop(item, `it moves nothing. Add a drive with from: '${id}'.`);
  const at = ports.map((p) => k.reach(item, p).find((e) => groupOf(e.item) === 'valve' && /^[AB]\d*$/.test(e.port)));
  const bank = k.all('valve')[0]?.id ?? '<valve bank>';
  const missing = ports.filter((_, i) => !at[i]);
  if (missing.length === ports.length) k.stop(item, `no oil gets to it. ${ports.length > 1 ? `Both hoses go to one section: ${hose(`${bank}.A1`, `${id}.A`, 'oil-12')} and ${hose(`${bank}.B1`, `${id}.B`, 'oil-12')}` : hose(`${bank}.A1`, `${id}.A`, 'oil-12')}.`);
  else if (missing.length) {
    const has = at.find(Boolean);
    const other = `${has.port[0] === 'A' ? 'B' : 'A'}${has.port.slice(1)}`;
    k.stop(item, `one of its two hoses is missing. With one end shut a ${what} can't move: ${hose(`${has.item.id}.${other}`, `${id}.${missing[0]}`, 'oil-12')}.`, [has.item.id]);
  } else if (at.length > 1 && (at[0].item !== at[1].item || at[0].port.slice(1) !== at[1].port.slice(1) || at[0].port === at[1].port)) {
    k.stop(item, `its two hoses go to ${at[0].item.id}.${at[0].port} and ${at[1].item.id}.${at[1].port}. A ${what} hangs on the A and the B of the same section.`, [at[0].item.id]);
  }
}

/** The furthest the two ends of a hose get apart when what is between them moves: { gap (m), link, way } or null. */
function furthest(robot, wire) {
  if (!wire.path?.length || !(wire.length > 0)) return null;
  const { links } = robot;
  const [a, b] = [wire.from, wire.to].map((e) => robot.items[e.item]?.link ?? 0);
  if (a === b) return null;
  const chain = (l) => { const out = []; for (let k = l; k > 0; k = links[k].parent) out.push(k); return out; };
  const [up, down] = [chain(a), chain(b)];
  const between = [...up.filter((k) => !down.includes(k)), ...down.filter((k) => !up.includes(k))].filter((k) => ['hinge', 'slide'].includes(links[k].type) && links[k].limits);
  const ends = [wire.path[0], wire.path.at(-1)].map((p) => p.map((x) => x / 1000));
  let worst = null;
  for (let mask = 0; mask < 1 << min(between.length, 5); mask++) {
    const q = new Map(between.map((k, i) => [k, links[k].limits[(mask >> i) & 1]]));
    const [p, r] = [[ends[0], up], [ends[1], down]].map(([point, list]) => list.reduce((x, k) => (q.has(k) ? moved(links[k], x, q.get(k)) : x), point));
    const gap = hypot(...p.map((x, i) => x - r[i]));
    if (worst && gap <= worst.gap) continue;
    const last = between.find((k) => abs(q.get(k)) > 0) ?? between[0];
    worst = { gap, link: links[last]?.id, way: (q.get(last) ?? 0) === links[last]?.limits[1] ? 'out' : 'back' };
  }
  return between.length ? worst : null;
}

function moved({ type, at, axis }, p, q) {
  if (type === 'slide') return p.map((x, i) => x + axis[i] * q);
  const r = p.map((x, i) => x - at[i]);
  const along = axis[0] * r[0] + axis[1] * r[1] + axis[2] * r[2];
  const side = [axis[1] * r[2] - axis[2] * r[1], axis[2] * r[0] - axis[0] * r[2], axis[0] * r[1] - axis[1] * r[0]];
  return r.map((x, i) => at[i] + x * cos(q) + side[i] * sin(q) + axis[i] * along * (1 - cos(q)));
}
