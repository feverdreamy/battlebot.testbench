// What an agent reads after every change: the numbers that decide whether the machine is any good, in as few
// lines as they fit in. `full` adds the long tables (every item, wire, bore and joint).

import { limitsOf } from './limits.js';
import { tidy } from './mechanics.js';
import { sayEdge, sayPoint, sayTooth, sayWhat } from './edge.js';

// ---------------------------------------------------------------- small helpers for text

const round = (x, digits = 0) => (Number.isFinite(x) ? String(tidy(x, digits)) : '-');
const grams = (kg) => (kg < 0.0995 ? `${round(kg * 1000, kg < 0.00995 ? 1 : 0)} g` : `${round(kg, 2)} kg`);
const newtons = (n) => (n >= 9950 ? `${round(n / 1000)} kN` : n >= 995 ? `${round(n / 1000, 1)} kN` : `${round(n)} N`);
const joules = (j) => (j >= 9950 ? `${round(j / 1000, 1)} kJ` : `${round(j, j < 10 ? 1 : 0)} J`);
const point = (p, digits = 0) => `[${p.map((x) => round(x, digits)).join(', ')}]`;
const list = (names, most = 6) => (names.length > most ? `${names.slice(0, most).join(', ')} and ${names.length - most} more` : names.join(', '));

// Rows of cells to lines with straight columns. Columns whose head starts with '>' are set to the right.
export function table(head, rows, indent = '  ') {
  if (!rows.length) return [];
  const right = head.map((h) => h.startsWith('>'));
  const all = [head.map((h) => h.replace(/^>/, '')), ...rows.map((r) => r.map((c) => String(c ?? '')))];
  const width = head.map((_, k) => Math.max(...all.map((r) => r[k].length)));
  return all.map((r) => (indent + r.map((c, k) => (right[k] ? c.padStart(width[k]) : c.padEnd(width[k]))).join('  ')).trimEnd());
}

// ---------------------------------------------------------------- the whole text

export function describe(robot, { full = false } = {}) {
  const parts = [
    head(robot),
    problems(robot, full),
    links(robot),
    edges(robot, full),
    driving(robot),
    electrics(robot, full),
    items(robot, full),
    joints(robot, full),
    notes(robot, full),
  ];
  return parts.filter((lines) => lines.length).map((lines) => lines.join('\n')).join('\n\n');
}

function head(robot) {
  const rules = robot.limits ?? limitsOf(robot.design);
  const { footprint: f } = robot;
  const lines = [
    `${robot.name} (${rules.name})  ${robot.ok ? (robot.problems.length ? 'may fight, with the warnings below' : 'passes inspection') : 'does not pass inspection yet'}`,
    `weight ${weightOf(robot.mass, rules.mass)}   money ${moneyOf(robot.price, rules.money)}`
      + `   size ${robot.size.map((x) => round(x)).join(' x ')}${rules.size ? ` of ${rules.size.join(' x ')}` : ''} mm`,
  ];
  if (robot.worn) lines.push(robot.worn.said);
  if (!robot.items.length) {
    lines.push('Nothing on the bench yet. Make parts with fabricate, then place them with assemble.');
    return lines;
  }
  const stands = [`centre of mass ${point(robot.com)}`, `from ${point(robot.min)} to ${point(robot.max)}`];
  if (f.wheels.length) {
    stands.push(`${round(f.clearance, 1)} mm under the belly`, f.invertible ? 'can drive upside down' : 'cannot drive upside down');
  }
  lines.push(stands.join('   '));
  const groups = weights(robot);
  lines.push(Object.entries(groups).filter(([, kg]) => kg > 0.0005).map(([name, kg]) => `${name} ${grams(kg)}`).join('   '));
  return lines;
}

// A limit that is not there is not mentioned.
function weightOf(mass, most) {
  const fine = mass < 1 ? 3 : 2;                          // two digits of an antweight are a tenth of its battery
  if (most === null) return `${round(mass, fine)} kg`;
  const spare = most - mass;
  return `${round(mass, fine)} of ${most} kg, ${spare >= 0 ? `${round(spare, fine)} to spare` : `${spare > -0.1 ? `${round(-spare * 1000, 1)} g` : round(-spare, 2)} TOO MUCH`}`;
}

function moneyOf(price, most) {
  if (most === null) return `$${round(price)}`;
  return `$${round(price)} of $${most}, ${most >= price ? `$${round(most - price)} left` : `$${round(price - most)} TOO MUCH`}`;
}

const DRIVETRAIN = new Set(['hub', 'pulley', 'sprocket', 'gear', 'belt', 'chain', 'bearing', 'shaft', 'collar', 'motor', 'gearmotor', 'servo', 'ram', 'spring', 'clutch', 'brake']);
const ELECTRIC = new Set(['esc', 'battery', 'receiver', 'bec', 'switch', 'fuse', 'pdb', 'light', 'mcu', 'sensor', 'tank', 'regulator', 'valve']);

/** Who weighs what: frame and armour, limbs of a mech, weapon, drive, electrics, wire, bolts. */
export function weights(robot) {
  const out = { 'frame and armour': 0, limbs: 0, weapon: 0, drive: 0, electrics: 0, wire: robot.masses.wires, bolts: robot.masses.fasteners };
  const forLink = new Map();
  for (const d of robot.drives) {
    for (const k of [d.from, d.driver, d.driven]) if (k !== null && k !== undefined) forLink.set(k, d.to);
    if (d.loopMass && d.loop === d.loopId) out[groupOf(robot, d.to)] += d.loopMass;
  }
  for (const item of robot.items) {
    let group = 'frame and armour';
    if (item.link > 0 && robot.links[item.link].type !== 'free') group = groupOf(robot, item.link);
    else if (forLink.has(item.index)) group = groupOf(robot, forLink.get(item.index));
    else if (ELECTRIC.has(item.kind) || (item.kind === 'extra' && Object.keys(item.ports).length)) group = 'electrics';
    else if (DRIVETRAIN.has(item.kind)) group = 'weapon';
    out[group] += item.mass;
  }
  return out;
}

// Wheels, and whatever the driver was told to walk or crawl with.
function groupOf(robot, index) {
  const link = robot.links[index];
  if (!link) return 'weapon';
  if (link.wheel) return 'drive';
  // On a mech what goes round is the weapon, and whatever bends is an arm, a leg or a neck
  if (robot.design?.mech) {
    for (let k = index; k > 0; k = robot.links[k].parent) if (robot.links[k].type === 'spin') return 'weapon';
    return 'limbs';
  }
  const walks = new Set(Object.values(robot.design.driver?.moves ?? {}).flatMap((m) => Object.keys(m ?? {})));
  if (!walks.size) return 'weapon';
  const loop = robot.mechanisms.find((m) => m.links.includes(index));
  for (let k = index; k > 0; k = robot.links[k].parent) if (walks.has(robot.links[k].id)) return 'drive';
  return loop?.links.some((k) => walks.has(robot.links[k].id)) ? 'drive' : 'weapon';
}

// ---------------------------------------------------------------- problems first

function problems(robot, full) {
  const stops = robot.problems.filter((p) => p.level === 'stop');
  const warns = robot.problems.filter((p) => p.level !== 'stop');
  const lines = [];
  const most = full ? 60 : 12;
  if (stops.length) {
    lines.push(`HAS TO BE FIXED (${stops.length})`);
    stops.slice(0, most).forEach((p) => lines.push(`  ! ${p.say}`));
    if (stops.length > most) lines.push(`  … ${stops.length - most} more. Most go away once the first ones are fixed.`);
  }
  const room = Math.max(4, most - Math.min(stops.length, most));
  if (warns.length) {
    lines.push(`${stops.length ? 'ALSO ' : ''}WORTH KNOWING (${warns.length})`);
    warns.slice(0, room).forEach((p) => lines.push(`  ${p.dead ? '*' : '-'} ${p.say}`));
    if (warns.length > room) lines.push(`  … ${warns.length - room} more: ask for the full inspection.`);
    if (warns.slice(0, room).some((p) => p.dead)) lines.push('  (* = something will not work at all)');
  }
  return lines;
}

// ---------------------------------------------------------------- what moves

function links(robot) {
  const moving = robot.links.filter((l) => l.index > 0);
  if (!moving.length) return [];
  const rows = moving.map((l) => [
    l.id,
    `${l.type}${l.real ? ' (body)' : ''}${l.wheel ? ' wheel' : ''}`,
    robot.links[l.parent].id,
    point(l.at.map((x) => x * 1000)),
    grams(l.mass),
    l.type === 'spin' || l.type === 'hinge' ? `${inertia(l.axisInertia + (l.hung?.inertia ?? 0))}${l.hung ? ' with what hangs on it' : ''}` : '',
    howDriven(robot, l),
    motion(l),
    l.axle ? axleText(robot, l) : '',
  ]);
  return ['LINKS', ...table(['id', 'type', 'on', 'axis through', '>mass', '>inertia', 'driven by', 'motion', 'turns on'], rows), ...mechanisms(robot)];
}

const inertia = (j) => (j >= 0.01 ? `${round(j, 4)} kg·m²` : `${round(j * 1e4, j < 1e-5 ? 3 : 1)} kg·cm²`);

function howDriven(robot, link) {
  const drives = link.drives.map((k) => robot.drives[k]);
  if (!drives.length) return 'nothing (free)';
  return drives.map((d) => {
    const from = d.from !== null ? robot.items[d.from]?.id : robot.links[d.fromLink]?.id ?? '?';
    const gear = ['belt', 'chain', 'gear', 'worm'].includes(d.type) && d.works ? ` ${round(d.ratio, 2)}:1` : '';
    const slip = d.works && Number.isFinite(d.slipNm) && ['belt', 'direct'].includes(d.type) && !link.wheel ? `, slips at ${round(d.slipNm, d.slipNm < 10 ? 1 : 0)} N·m` : '';
    return `${d.type} ${from}${gear}${d.works ? slip : ' (DEAD)'}`;
  }).join(' + ');
}

function motion(link) {
  if (link.type === 'spin') {
    if (!link.topRpm) return 'free';
    if (link.wheel) return `${round(link.topRpm)} rpm, ${round((link.topRpm / 9.549) * link.radius, 1)} m/s`;
    const time = link.spinUp !== null && Number.isFinite(link.spinUp) ? `, ${round(link.spinUp, 1)} s to get there` : ', never gets there';
    if (link.tipSpeed < 1) return `${round(link.topRpm, link.topRpm < 10 ? 1 : 0)} rpm${time}`;
    return `${round(link.topRpm)} rpm, edge ${round(link.tipSpeed)} m/s, ${joules(link.energy)}${time}`;
  }
  if (link.limits) {
    const [a, b] = link.type === 'slide' ? link.limits.map((x) => x * 1000) : link.limits.map((x) => (x * 180) / Math.PI);
    return `${round(a)} to ${round(b)} ${link.type === 'slide' ? 'mm' : 'degrees'}`;
  }
  return link.type === 'free' ? 'a separate machine' : 'no limits';
}

function axleText(robot, link) {
  const { axle } = link;
  const shaft = robot.items[axle.shaft];
  if (axle.kind === 'motor') return `${shaft?.spec?.tiltNm ? 'flange' : 'shaft'} of ${shaft?.id} (${round(axle.d, 1)} mm), bends at ${newtons(axle.bendN)}`;
  const on = [...new Set(axle.supports.map((s) => robot.items[s.item]?.id))];
  const apart = axle.span > 0.0005 ? `, ${round(axle.span * 1000)} mm apart` : '';
  const hang = axle.overhang > 0.002 ? `, hangs out ${round(axle.overhang * 1000)} mm` : apart;
  return `${shaft?.id} ${round(axle.d, 1)} mm ${axle.kind}, in ${list(on, 4)}${hang}, bends at ${newtons(axle.bendN)}`;
}

function mechanisms(robot) {
  return robot.mechanisms.map((m) => {
    const runs = Object.entries(m.travel).map(([id, t]) => {
      const others = Object.entries(t.others).filter(([, r]) => r[1] - r[0] > 0.2).map(([k, r]) => `${k} ${round(r[0])} to ${round(r[1])}`);
      return `${id} ${t.full ? 'goes all the way round' : `runs ${round(t.from)} to ${round(t.to)} ${t.unit}`}${others.length ? `, moving ${list(others, 4)}` : ''}`;
    });
    return `  linkage ${list(m.pins, 4)}: ${m.dof} way${m.dof === 1 ? '' : 's'} to move. ${runs.join('; ')}`;
  });
}

function driving(robot) {
  const d = robot.driving;
  if (!d) return [];
  const slip = d.gripLimited ? 'as much as the tyres hold' : 'as much as the motors give';
  return [`DRIVE  ${round(d.speed, 1)} m/s flat out (${round(d.speed * 2.237)} mph), 2 m from standing in ${d.twoMetres ? `${round(d.twoMetres, 1)} s` : 'over 10 s'}, pushes ${newtons(d.push)} (${slip})`];
}

// ---------------------------------------------------------------- what is sharp

const COMES = 2;                         // m/s at which the other one usually comes closer

/** What its teeth, blades and points do to a plate, at the speed they really have, and what becomes of them. */
function edges(robot, full) {
  const rows = [], stuff = (id) => robot.materials[id], done = new Set();
  for (const link of robot.links) {
    if (link.wheel || !(link.tipSpeed > 3)) continue;
    const slabs = (link.sweep?.slabs ?? []).filter((s) => s.teeth > 0 && s.edge && s.r > 0.7 * link.radius);
    const s = slabs.reduce((p, q) => (!p || q.r > p.r + 1e-4 || (q.r > p.r - 1e-4 && q.to - q.from > p.to - p.from) ? q : p), null);
    if (!s) continue;
    const said = robot.design?.driver?.reverse, turns = said === true ? -1 : said === false ? 1 : link.way || 1, e = s.edge[turns], tool = stuff(e.material);
    if (!tool) continue;
    for (const q of slabs) done.add(q.item);
    const kg = link.axisInertia / s.r ** 2, foe = robot.mass, bite = Math.min(1000 * s.toothH, 1000 * COMES * 60 / (link.topRpm * s.teeth));
    rows.push(`  ${link.id}: ${robot.items[s.item]?.id}, ${s.teeth} ${s.teeth === 1 ? 'tooth' : 'teeth'}, ${sayWhat(e, tool)}. ${sayTooth(e, tool, { speed: link.tipSpeed, kg: kg * foe / (kg + foe), bite, b: 1000 * (s.to - s.from) })}`
      + `${link.way && turns !== link.way ? ' Its teeth lean the other way: it cuts better without that reverse in its driver.' : ''}`);
  }
  // Everything else that is sharp: what it does when the whole machine drives it in, or by hand when it doesn't drive.
  const v = Math.min(robot.driving?.speed ?? 0, 6), J = v > 0.5 ? 0.5 * robot.mass * v * v / 2 : 20;
  for (const item of robot.items) {
    if (done.has(item.index)) continue;
    const e = item.edges?.[0], p = item.points?.[0], by = v > 0.5 ? `At ${round(v, 1)} m/s ` : '';
    if (p && stuff(p.material)) rows.push(`  ${item.id}: point, ${sayWhat(p, stuff(p.material))}. ${by}${sayPoint(p, stuff(p.material), { J })}`);
    else if (e && stuff(e.material)) rows.push(`  ${item.id}: edge ${round(e.length)} mm long, ${sayWhat(e, stuff(e.material))}. ${by}${sayEdge(e, stuff(e.material), { J, b: Math.min(e.length, 40) })}`);
  }
  if (!rows.length) return [];
  const most = full ? 40 : 6;
  return ['EDGES', ...rows.slice(0, most), ...(rows.length > most ? [`  … ${rows.length - most} more in the full inspection`] : [])];
}

// ---------------------------------------------------------------- current

export function electrics(robot, full) {
  const c = robot.circuit;
  if (!c.wires.length && !c.volts) return [];
  const lines = [];
  if (c.volts) {
    const sag = Math.max(0, c.volts - (c.sagV ?? 0));
    lines.push(`ELECTRICS  ${round(c.volts, 1)} V, ${round(c.Ah, 1)} Ah (${round(c.Wh)} Wh), gives ${round(c.maxA)} A. Everything at once asks for ${round(c.expectedA)} A and sags it to ${round(sag, 1)} V.`);
  } else lines.push('ELECTRICS  no battery');
  const rows = Object.entries(c.feeds).map(([key, f]) => {
    const item = robot.items[Number(key)];
    if (!item) return null;
    const by = f.esc !== null && f.esc !== undefined ? robot.items[f.esc].id : f.direct ? robot.items[f.relay]?.id ?? 'battery, no controller' : f.valve ? robot.items[f.valve]?.id : '';
    return [
      item.id, by || '-', f.channel ?? '-', f.ok ? 'complete' : MISSING[f.missing] ?? f.missing ?? '-',
      f.amps ? `${round(f.amps)} A` : '', f.volts !== undefined ? `${round(f.volts, 1)} V` : '', f.ohm ? `${round(f.ohm * 1000, 1)} mΩ` : '',
      f.reversed ? 'reversed' : '',
    ];
  }).filter(Boolean);
  lines.push(...table(['item', 'fed by', 'channel', 'circuit', '>at most', '>volts then', '>path', ''], rows));
  const w = c.weakest;
  if (w) lines.push(`  runs hottest: ${w.say}, ${round(w.amps)} A where ${round(w.limit)} A is the most for seconds (${round(w.share * 100)}%)`);
  if (full) lines.push(...wireTable(robot));
  else if (c.wires.length) lines.push(`  ${c.wires.length} wire${c.wires.length === 1 ? '' : 's'}, ${round(c.wires.reduce((s, x) => s + x.length, 0), 1)} m, ${grams(robot.masses.wires)}`);
  return lines;
}

const MISSING = {
  signal: 'NO SIGNAL', power: 'NO POWER', return: 'ONE POLE ONLY', reversed: 'POLES CROSSED', controller: 'NOT CONNECTED', phase: 'PHASE MISSING',
  supply: 'NO 5 V', tank: 'NO GAS', valve: 'NO VALVE', 'valve-signal': 'VALVE GETS NO SIGNAL',
};

function wireTable(robot) {
  const name = (end) => `${robot.items[end.item]?.id}.${end.port}${end.pad === null ? '' : `.${end.pad + 1}`}`;
  const rows = robot.circuit.wires.map((w) => [
    w.id, name(w.from), name(w.to), w.kind === 'hose' ? (w.awg === 'hose' ? 'hose' : `${w.awg} hose`) : `${w.awg} ${Number(w.awg) ? 'AWG ' : ''}x${w.conductors}`, `${round(w.length * 1000)} mm`, `${round(w.ohm * 1000, 1)} mΩ`,
    w.expected ? `${round(w.expected)} of ${w.burst} A` : '', w.ends.map((e) => e.type).join(' / '), grams(w.mass),
    [w.strain && 'strain relief', w.tied && 'tied', w.sleeve, w.swap && 'swapped'].filter(Boolean).join(', '),
  ]);
  return ['  wires', ...table(['id', 'from', 'to', 'size', '>length', '>resistance', '>load', 'ends', '>mass', ''], rows, '    ')];
}

// ---------------------------------------------------------------- items

function items(robot, full) {
  if (!robot.items.length) return [];
  const rows = [];
  const most = full ? 700 : 45;
  for (const item of robot.items.slice(0, most)) {
    const box = [0, 1, 2].map((k) => `${round(item.min[k])}..${round(item.max[k])}`);
    rows.push([
      item.id, item.use === item.id ? '' : item.use, robot.links[item.link]?.id, ...box, grams(item.mass), `$${round(item.price)}`, held(robot, item),
    ]);
  }
  const lines = [`ITEMS (${robot.items.length})  boxes in the robot frame at rest, mm`, ...table(['id', 'use', 'link', 'x', 'y', 'z', '>mass', '>price', 'held by'], rows)];
  if (robot.items.length > most) lines.push(`  … and ${robot.items.length - most} more`);
  return lines;
}

function held(robot, item) {
  if (item.sticker) return 'sticks on';
  const mine = item.joints.map((k) => robot.joints[k]);
  if (!mine.length) {
    const { axle, items: together } = robot.links[item.link];
    if (item.on !== null && item.on !== undefined) return `shaft of ${robot.items[item.on]?.id}`;
    if (together.filter((k) => !robot.items[k]?.sticker).length > 1) return 'NOTHING';
    return axle && robot.items[axle.shaft] ? `turns on ${robot.items[axle.shaft].id}` : '';
  }
  // What this item is fixed with, and to what. Where others are fixed to it, their own rows say so.
  const own = mine.filter((j) => j.a === item.index);
  if (!own.length && mine.length > 2) return `carries ${list([...new Set(mine.map((j) => robot.items[j.a].id))], 5)}`;
  const show = own.length ? own : mine;
  const groups = new Map();
  for (const j of show) {
    const what = j.type === 'bolts' ? j.size : j.type;
    const g = groups.get(what) ?? { n: 0, to: [], shear: 0, tensile: 0, seat: false };
    g.n += j.type === 'bolts' ? j.n : 1;
    g.to.push(robot.items[j.a === item.index ? j.b : j.a].id);
    g.shear += j.shearN;
    g.tensile += j.tensileN;
    g.seat ||= j.seat !== undefined;
    groups.set(what, g);
  }
  return [...groups].map(([what, g]) => `${/^M\d/.test(what) ? `${g.n}x${what}` : what} to ${list([...new Set(g.to)], 3)} (${weakSide(g)})`).join('; ');
}

// What it holds in the direction in which it holds least
function weakSide({ shear, tensile, seat }) {
  if (shear <= tensile) return `${newtons(shear)} sideways`;
  return `${newtons(tensile)} ${seat ? 'along the shaft' : 'pulled off'}`;
}

// ---------------------------------------------------------------- joints: what each holds and what gives first

function joints(robot, full) {
  const real = robot.joints.filter((j) => j.type !== 'press' || full);
  if (!real.length) return [];
  const sorted = [...real].sort((p, q) => Math.min(p.shearN, p.tensileN) - Math.min(q.shearN, q.tensileN));
  // Heavy things on weak joints are what falls off first.
  const risk = (j) => Math.min(carried(robot, j, 'a'), carried(robot, j, 'b')) / Math.max(1, Math.min(j.shearN, j.tensileN));
  const shown = full ? sorted : [...real].sort((p, q) => risk(q) - risk(p)).slice(0, 5);
  const rows = shown.map((j) => [
    `${robot.items[j.a].id} - ${robot.items[j.b].id}`, j.type === 'bolts' ? `${j.n}x${j.size} ${j.grade}` : j.type,
    newtons(j.shearN), newtons(j.tensileN), j.weakest,
  ]);
  return [full ? `JOINTS (${real.length})` : `JOINTS that carry the most for what they are (${real.length} in all)`, ...table(['between', 'by', '>sideways', '>pulled', 'gives first'], rows)];
}

function carried(robot, joint, side) {
  const item = robot.items[joint[side]];
  const share = item.joints.reduce((s, k) => s + robot.joints[k].shearN, 0) || 1;
  return (item.mass * joint.shearN) / share;
}

function notes(robot, full) {
  const lines = [];
  if (robot.bores.length) {
    const seen = robot.bores.map((x) => `${x.part} for ${x.for} (${round(x.d, 1)} mm ${x.fit})`);
    lines.push(`Bored for you: ${list(seen, full ? 200 : 6)}.`);
  }
  for (const n of robot.notes.slice(0, full ? 100 : 5)) lines.push(n.say);
  return lines;
}
