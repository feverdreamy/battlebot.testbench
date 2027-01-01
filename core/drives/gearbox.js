// Drives that can let go: a clutch between two shafts, a gearbox with its clutch and its differential, a brake.
//
//   clutch    { from: motor or link, use: the clutch, to: link or pump, ratio, start: 'open' | 'closed' }
//   gearbox   { from: engine, use: the gearbox, by: [clutch, half shaft, half shaft], to: [link, link], auto }
//   brake     { use: the brake or a hub with a disc, to: link, start: 'closed' for one that needs current to let go }
//
// Of every size: a clutch worked by a coil (catalog/clutches.js) stands still, and two shafts end in it. One worked by a foot has the
// flywheel of its engine for a flange.
//
// Called by resolveDrives in core/mechanics.js like the solvers there. What is wrong is said with what to do about it.

import { add, sub, mul, dot, len, tidy, spot, alongLine, fault, itemNamed, offAxis, motorsOf, cross } from '../mechanics.js';

const RAD = Math.PI / 180;
const OFF = 1;                    // mm two flanges may be out of line
const groupOf = (item) => item?.spec?.group ?? null;
const list = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
const angleOf = (p, q) => Math.acos(Math.min(1, Math.abs(dot(p, q)))) / RAD;

/** The part a drive names with `use`, if it is one of the right kind. */
function usedPart(b, d, drive, good, what) {
  const { use } = d.design;
  if (!use) {
    fault(b, drive, `${d.id}: say which ${what} it is with use: its id.`, { level: 'stop' });
    return null;
  }
  const item = itemNamed(b, use);
  if (!item || !good(item)) {
    fault(b, drive, `${d.id}: ${use} is ${item ? `a ${item.kind}` : 'not on this robot'}, and use has to name a ${what}.`, { level: 'stop' });
    return null;
  }
  drive.use = item.index;
  return item;
}

/** Two shafts end to end: mm they are out of line, or null when it is good. */
function inLine(b, drive, item, line, whose) {
  if (!item.line || !line) return true;
  const tilt = angleOf(item.line.dir, line.dir);
  const off = offAxis(item.line.p, line);
  if (tilt <= 1.6 && len(off) <= OFF) return true;
  fault(b, drive, tilt > 1.6
    ? `${drive.id}: ${item.id} is turned ${tidy(tilt)} degrees against ${whose}. They have to be in one line: ${whose} points along ${spot(line.dir, 2)}, ${item.id} along ${spot(item.line.dir, 2)}.`
    : `${drive.id}: ${item.id} sits ${tidy(len(off))} mm beside ${whose}. Put it at ${spot(sub(item.design.at ?? [0, 0, 0], off))}.`, { level: 'stop', rank: 31 });
  return false;
}

/** What a link hangs on, one after the other, up to the frame. */
const carriers = (b, link) => { const out = []; for (let l = link; l.index !== l.parent && l.parent >= 0; l = b.links[l.parent]) out.push(l.parent); return out; };

/**
 * Its coil and its flange stand still on what carries the shaft: never on what turns with it, where it would have nothing to push
 * against and would wind up its own lead.
 */
function standsStill(b, d, drive, item, turning) {
  const good = turning.map((l) => carriers(b, l)).reduce((p, q) => p.filter((k) => q.includes(k)));
  if (good.includes(item.link)) return true;
  const rides = turning.find((l) => l.index === item.link || carriers(b, b.links[item.link]).includes(l.index));
  const does = drive.type === 'brake' ? 'has nothing to push against' : 'would wind up its own lead';
  fault(b, drive, rides
    ? `${d.id}: ${item.id} sits on ${b.links[item.link].id} and turns with it, so it ${does}. Its flange belongs on ${b.links[good[0] ?? 0].id}, which carries ${rides.id}: only the shaft in it turns.`
    : `${d.id}: ${item.id} is bolted to ${b.links[item.link].id}, and ${turning[0].id} is carried by ${b.links[good[0] ?? 0].id}. Bolt it to that, or it ${drive.type === 'brake' ? 'has nothing to push against' : 'cannot hold both shafts in line'}.`, { level: 'stop', rank: 31 });
  return false;
}

/** The end of a shaft of this link or motor in the bore of a clutch or brake: { from, to } along the bore, or null after saying why. */
function endIn(b, d, drive, item, who) {
  const { line } = item, half = line.length / 2, need = 0.22 * line.length;
  const name = who.kind ? who.id : `the shaft of ${who.id}`;
  const mine = who.kind ? [{ item: who, line: who.line }] : b.shafts.filter((s) => s.kind === 'shaft' && s.item.link === who.index);
  const found = mine.filter((s) => s.line && angleOf(s.line.dir, line.dir) < 1.6 && len(offAxis(s.line.p, line)) <= OFF).map((s) => {
    const ends = [s.line.from, s.line.to].map((x) => alongLine(add(s.line.p, mul(s.line.dir, x)), line)).sort((p, q) => p - q);
    return { shaft: s.item, d: s.line.d, from: ends[0], to: ends[1], in: Math.min(half, ends[1]) - Math.max(-half, ends[0]) };
  }).sort((p, q) => q.in - p.in)[0];
  const stop = (say) => { fault(b, drive, `${d.id}: ${say}`, { level: 'stop', rank: 31 }); return null; };
  if (!found) return stop(`${who.id} has no shaft in line with ${item.id}. Give it one of ${line.d} mm (kind shaft, link: '${who.id}') that ends in ${item.id}.`);
  if (found.in < need) return stop(`${name} (${found.shaft.id}) ${found.in > 0 ? `is only ${tidy(found.in)} mm in` : `ends ${tidy(-found.in)} mm in front of`} ${item.id}. It has to be ${tidy(need, 0)} mm in, on a bore ${tidy(line.length, 0)} mm long.`);
  if (Math.abs(found.d - line.d) > 0.15) return stop(`${item.id} is made for ${line.d} mm and ${found.shaft.id} has ${tidy(found.d)} mm. Take the size that fits, or another clutch or brake.`);
  b.exempt(item, found.shaft);
  return found;
}

const coiled = (item) => item.spec.watts > 0;

/** +1 when the link rolls forwards (towards +x) for a turn about its axis. */
const rolls = (link) => (Math.abs(link.axis[1]) > 0.5 ? Math.sign(link.axis[1]) : 1);

/** The clutch is bolted to the frame, but half of it turns with one shaft and half with the other: that much more has to be spun up. */
const turnsWith = (link, item, half) => { if (link.type === 'spin') link.halves = (link.halves ?? 0) + (item.spec.halves?.[half] ?? 0); };

export function solveClutch(b, d, drive, link) {
  const clutch = usedPart(b, d, drive, (i) => groupOf(i) === 'clutch', 'clutch');
  if (!clutch) return;
  const from = d.motor ? d.motor.line : { p: b.links[d.fromLink].at, dir: b.links[d.fromLink].axis };
  if (d.motor && !['motor', 'gearmotor', 'servo', 'engine', 'oilmotor'].includes(d.motor.kind)) {
    fault(b, drive, `${d.id}: a clutch lies between a motor or a turning link and what it drives, and ${d.motor.id} is a ${d.motor.kind}.`);
    return;
  }
  const ratio = Number(d.design.ratio ?? 1);
  if (!(ratio > 0)) {
    fault(b, drive, `${d.id}: ratio has to be more than 0: turns in front of the clutch for one turn behind it.`);
    return;
  }
  if (!from) {
    fault(b, drive, `${d.id}: ${d.motor.id} has no shaft for a clutch.`);
    return;
  }
  if (coiled(clutch)) {
    if (ratio !== 1) {
      fault(b, drive, `${d.id}: there are no gears in ${clutch.id}, so ratio has to be left out. Put them on one of its two shafts: a gear, belt or chain drive from: '${link.id}'.`, { level: 'stop' });
      return;
    }
    if (!standsStill(b, d, drive, clutch, [...(d.motor ? [] : [b.links[d.fromLink]]), link])) return;
    if (!inLine(b, drive, clutch, from, d.motor?.id ?? b.links[d.fromLink].id) || !inLine(b, drive, clutch, { p: link.at, dir: link.axis }, link.id)) return;
    const ends = [d.motor ?? b.links[d.fromLink], link].map((who) => endIn(b, d, drive, clutch, who));
    if (ends.includes(null)) return;
    const [p, q] = ends.sort((x, y) => x.from - y.from);
    if (q.from < p.to - 0.05) {
      fault(b, drive, `${d.id}: ${p.shaft.id} and ${q.shaft.id} run into each other in ${clutch.id} by ${tidy(p.to - q.from)} mm. Each comes in from its own side and ends short of the middle.`, { level: 'stop', rank: 31 });
      return;
    }
  }
  // With a ratio there are gears in the clutch part itself, and the two shafts need not be in one line.
  if (ratio === 1 && (!inLine(b, drive, clutch, from, d.motor?.id ?? b.links[d.fromLink].id) || !inLine(b, drive, clutch, { p: link.at, dir: link.axis }, link.id))) return;
  if (coiled(clutch)) { if (!d.motor) turnsWith(b.links[d.fromLink], clutch, 0); turnsWith(link, clutch, 1); }
  drive.ratio = ratio;
  drive.sense = Math.sign(dot(from.dir, link.axis)) || 1;
  drive.start = d.design.start === 'closed' ? 'closed' : 'open';
  drive.clutch = drive.use = clutch.index;
  drive.slipNm = clutch.spec.Nm * ratio;
  const thin = Math.min(from.d ?? Infinity, link.axle?.d ?? Infinity, clutch.line?.d ?? Infinity);
  if (Number.isFinite(thin)) drive.breakNm = (0.577 * 700 * Math.PI * thin ** 3) / 16 / 1000 * ratio;
  drive.breaksHow = 'shaft sheared';
}

export function solveBrake(b, d, drive, link) {
  const brake = usedPart(b, d, drive, (i) => i.spec?.brakeNm > 0 || groupOf(i) === 'brake', 'brake, or a hub with a brake disc,');
  if (!brake) return;
  const line = { p: link.at, dir: link.axis };
  if (link.type !== 'slide' && brake.line && !inLine(b, drive, brake, line, link.id)) return;
  if (link.type === 'free' || link.type === 'ball') {
    fault(b, drive, `${d.id}: ${link.id} turns every way at once, a brake needs one axis.`);
    return;
  }
  if (!standsStill(b, d, drive, brake, [link])) return;
  const { shut } = brake.spec.brake ?? {};
  if (coiled(brake)) {
    if (link.type === 'slide') {
      fault(b, drive, `${d.id}: ${brake.id} holds a shaft that turns, and ${link.id} slides.`, { level: 'stop' });
      return;
    }
    if (!endIn(b, d, drive, brake, link)) return;
    if (shut !== undefined && d.design.start && (d.design.start === 'closed') !== shut) {
      b.report.warn(drive.id, `${d.id}: start: '${d.design.start}' does nothing. ${brake.use} ${shut ? 'is shut by its springs until it gets current' : 'needs current to hold. For one that holds without, take a brake-hold'}.`, { rank: 60 });
    }
  }
  if (coiled(brake)) turnsWith(link, brake, 1);
  drive.slipNm = brake.spec.brakeNm ?? brake.spec.Nm;
  drive.start = (shut ?? d.design.start === 'closed') ? 'closed' : 'open';
}

export function solveGearbox(b, d, drive, link) {
  const box = usedPart(b, d, drive, (i) => groupOf(i) === 'gearbox', 'gearbox');
  if (!box) return;
  const stop = (say) => fault(b, drive, `${d.id}: ${say}`, { level: 'stop', rank: 30 });
  const engine = d.motor;
  if (groupOf(engine) !== 'engine') {
    stop(`${box.id} belongs behind an engine, and ${d.design.from} is ${engine ? `a ${engine.kind}` : 'a link'}. An electric motor pulls from standstill: gears, a belt or a chain are enough for it.`);
    return;
  }
  const by = list(d.design.by).map((id) => itemNamed(b, id)).filter(Boolean);
  const clutch = by.find((i) => groupOf(i) === 'clutch');
  if (!clutch) {
    stop(`there is no clutch between ${engine.id} and ${box.id}, so the engine would stall at once. Bolt one between them and name it first in by.`);
    return;
  }
  const links = drive.both ? drive.both.map((k) => b.links[k]) : [link];
  if (box.spec.diff && links.length < 2) {
    stop(`${box.id} has a differential in it: with one wheel on it the other end just spins. Give it two, to: ['${link.id}', '<the other wheel>'].`);
    return;
  }
  if (!box.spec.diff && links.length > 1) {
    stop(`${box.id} has one shaft going out and no differential, so it can't drive ${links.map((l) => l.id).join(' and ')}.`);
    return;
  }
  drive.box = box.index;                                                   // whatever else is wrong, these belong to it: nobody has to say that they drive nothing
  drive.clutch = clutch.index;
  const halves = by.filter((i) => groupOf(i) === 'halfshaft');
  drive.halves = halves.map((h) => h.index);
  if (!inLine(b, drive, clutch, engine.line, engine.id) || !inLine(b, drive, box, engine.line, engine.id)) return;
  drive.both = links.length > 1 ? drive.both : null;

  // One half shaft for each wheel, with an end on its axis and no more bent than its joints allow
  if (box.spec.diff) {
    // Both lie on one axis, so it is the wheel an end is near to that tells whose it is
    const whose = (h) => links.map((w) => ({ w, far: farFrom(h, w) })).sort((p, q) => p.far - q.far)[0].w;
    const inOrder = [];
    for (const wheel of links) {
      const free = halves.filter((h) => whose(h) === wheel).map((h) => ({ h, gap: gapTo(h, wheel) })).sort((p, q) => p.gap - q.gap)[0];
      if (!free) {
        stop(`nothing goes from ${box.id} to ${wheel.id}. It needs a half shaft there: name it in by, after ${clutch.id}.`);
        return;
      }
      const { h, gap } = free;
      const bent = h.line ? angleOf(h.line.dir, wheel.axis) : 0;
      if (gap > 45) {
        stop(`the half shaft ${h.id} ends ${tidy(gap, 0)} mm beside the axis of ${wheel.id}. One end goes into ${box.id}, the other into the hub of the wheel.`);
        return;
      }
      if (bent > (h.spec.angle ?? 40)) {
        stop(`${h.id} is bent ${tidy(bent, 0)} degrees on its way to ${wheel.id}, its joints take ${h.spec.angle ?? 40}. Put ${box.id} nearer to the height of the axle.`);
        return;
      }
      inOrder.push(h.index);
    }
    drive.halves = inOrder;                                                // the first is that of the first wheel: when it tears, that wheel is alone
  }
  const final = box.spec.final ?? 1;
  drive.ratios = box.spec.ratios.map((r) => r * final);
  drive.reverse = (box.spec.reverse ?? box.spec.ratios[0]) * final;
  drive.ratio = drive.ratios[0];
  drive.eff = box.spec.eff ?? 0.92;
  drive.auto = d.design.auto !== false;
  drive.clutchNm = clutch.spec.Nm;
  drive.slipNm = clutch.spec.Nm * drive.ratio;
  const weakest = drive.halves.length ? 2 * Math.min(...drive.halves.map((k) => b.items[k].spec.Nm)) : Infinity;
  const teeth = 5 * (box.spec.Nm ?? clutch.spec.Nm) * drive.ratio;
  drive.breakNm = Math.min(weakest, teeth);
  drive.breaksHow = weakest < teeth ? 'shaft sheared' : 'teeth stripped';
  drive.sense = rolls(links[0]);
  drive.signs = links.map((l) => rolls(l) * rolls(links[0]));
  b.exempt(clutch, box);                                                   // it turns inside the bell
}

/** mm between the axis of a wheel and the nearer end of a half shaft. */
function gapTo(half, wheel) {
  const { line } = half;
  if (!line) return 0;
  const axis = { p: wheel.at, dir: wheel.axis };
  return Math.min(...[line.from, line.to].map((s) => len(offAxis(add(line.p, mul(line.dir, s)), axis))));
}

/** What an engine drives may be a pump: something with a shaft that is no link. It looks like one to the solvers. */
export const pumpLink = (pump) => ({
  index: pump.link, id: pump.id, at: pump.line?.p ?? pump.middle, axis: pump.line?.dir ?? [0, 1, 0], items: [pump.index], drives: [], type: 'spin', wheel: false, pump,
});

/** mm between the middle of a wheel and the nearer end of a half shaft. */
const farFrom = ({ line }, wheel) => (line ? Math.min(...[line.from, line.to].map((s) => len(sub(add(line.p, mul(line.dir, s)), wheel.at)))) : 0);

/** Shaft in shaft, with a coupling between them. */
export function solvePump(b, d, drive, link) {
  const { pump } = link;
  const { line, id } = d.motor ?? {};
  if (!line) {
    fault(b, drive, `${d.id}: ${d.design.from} has no shaft to turn ${pump.id} with.`, { level: 'stop' });
    return;
  }
  if (!pump.line || !inLine(b, drive, pump, line, id)) return;
  // The shaft of an engine points out of it and the one of a pump out of the pump: they look at each other
  const from = [pump.line.from, pump.line.to].map((s) => alongLine(add(pump.line.p, mul(pump.line.dir, s)), line));
  const gap = Math.max(Math.min(...from) - line.to, line.from - Math.max(...from));
  if (gap > 40) {
    fault(b, drive, `${d.id}: the shafts of ${id} and ${pump.id} are ${tidy(gap, 0)} mm apart. Move ${pump.id} up to it, a coupling bridges 40 mm.`, { level: 'stop', rank: 31 });
    return;
  }
  b.exempt(d.motor, pump);
  drive.sense = 1;
  drive.breakNm = (0.577 * 700 * Math.PI * Math.min(line.d, pump.line.d) ** 3) / 16 / 1000;
  drive.breaksHow = 'shaft sheared';
}

/**
 * Two ways from one shaft to the same other one: with a fixed gear in both nothing can turn, and a clutch in one of them would grind
 * itself to dust. Drives of an engine and its pumps make a tree.
 */
export function noRings(b) {
  const up = new Map();
  const root = (k) => { let r = k; while (up.has(r)) r = up.get(r); return r; };
  const turn = new Set(['direct', 'belt', 'chain', 'gear', 'worm', 'clutch', 'gearbox']);
  for (const drive of b.drives) {
    if (!drive.works || !turn.has(drive.type)) continue;
    const from = root(drive.from !== null ? `i${drive.from}` : `l${drive.fromLink}`);
    const to = root(drive.both ? `d${drive.index}` : drive.toItem !== undefined ? `i${drive.toItem}` : `l${drive.to}`);
    if (from !== to) { up.set(from, to); continue; }
    if (!['clutch', 'gearbox'].includes(drive.type) && !b.drives.some((x) => ['clutch', 'gearbox'].includes(x.type))) continue;     // the small ones: as before
    fault(b, drive, `${drive.id}: there is another way from one end of it to the other already. Two gears between the same two shafts hold each other fast. Take one out.`, { level: 'stop', rank: 32 });
  }
}

// ---------------------------------------------------------------------------------------------- what they will do, on paper

const G = 9.81, RPM = 9.549, IRON = 460, ROOM = 25;
export const [CHARS, BURNS] = [320, 450];                                               // C of the face: from where a lining loses grip for good, and where it is gone

/**
 * What a lining does with heat: a thin skin that gets hot at once, on a plate that takes it up slowly. By how heat goes into cast
 * iron: 50 kW on the 400 cm2 of a car's clutch make 290 C of its face in 5 s, 450 C in 12. kg: the iron it rubs on. J/K and W/K.
 */
export function lining(kg) {
  const Cp = Math.max(0.7 * kg * IRON, 10);
  return { Cs: Math.max(0.1 * kg * IRON, 2), Cp, passes: 0.046 * Cp, cools: 0.005 * Cp };
}

/** C of its face after J went into it during so many seconds, most of them at the start, as when a turning thing is caught. */
export function faceAfter(kg, J, seconds) {
  const { Cs, Cp, passes } = lining(kg), n = 40, dt = Math.max(seconds, 1e-3) / n;
  let [skin, plate, most] = [ROOM, ROOM, ROOM];
  for (let k = 0; k < n; k++) {
    const over = (skin - plate) * Math.min(passes * dt, 0.5 * Cs);
    skin += (J * (2 * (n - k) - 1) / n ** 2 - over) / Cs;
    plate += over / Cp;
    most = Math.max(most, skin);
  }
  return most;
}

const PASSES = new Set(['direct', 'belt', 'chain', 'gear', 'worm']);
const onward = (b, link) => b.drives.filter((d) => d.works && d.fromLink === link.index && PASSES.has(d.type) && d.to >= 0 && ['spin', 'hinge'].includes(b.links[d.to].type));

/** kg m2 of a link and of all that is geared to it, as its own shaft feels it. */
const swings = (b, link) => (link.axisInertia ?? 0) + onward(b, link).reduce((sum, d) => sum + swings(b, b.links[d.to]) / d.ratio ** 2, 0);

/** N m that the weight of an arm asks for at this shaft, as it was built. */
function weighs(b, link) {
  const own = link.type === 'hinge' && link.comMm ? Math.abs(dot(cross(sub(link.comMm, link.at), [0, 0, -1]), link.axis)) / 1000 * link.mass * G : 0;
  return own + onward(b, link).reduce((sum, d) => sum + weighs(b, b.links[d.to]) / d.ratio, 0);
}

const n0 = (x) => Math.round(x).toLocaleString('en-US');
const inTime = (s) => (s < 0.1 ? `${Math.max(1, Math.round(s * 1000))} ms` : `${tidy(s, s < 1 ? 2 : 1)} s`);

/** Clutches and brakes against what pulls at them: called by the inspector, once speeds and weights are known. */
export function gripMargins(b) {
  for (const drive of b.drives) {
    if (!drive.works || !['clutch', 'brake'].includes(drive.type) || drive.toItem !== undefined) continue;
    const item = b.items[drive.use], to = b.links[drive.to], holds = drive.slipNm / drive.ratio;
    const kg = item.spec.kg ?? item.spec.brake?.kg ?? item.mass;
    const weight = weighs(b, to);
    if (drive.type === 'brake') {
      const w = (to.topRpm ?? 0) / RPM, I = swings(b, to), left = drive.slipNm - weight;
      if (weight > 0.95 * drive.slipNm) b.report.warn(drive.id, `${drive.id}: ${item.id} holds ${tidy(drive.slipNm)} N·m and the weight behind it asks for ${tidy(weight)}: it slides. Brake a faster shaft of the same train, or take a stronger one.`, { rank: 58 });
      else if (w > 20 && I > 0) {
        const s = I * w / left, J = 0.5 * I * w * w, C = 20 + J / (kg * 480);                      // the whole disc warms, as in sim/brakes.js
        const say = `${drive.id}: ${item.id} (${tidy(drive.slipNm)} N·m) stops ${to.id} from ${n0(to.topRpm)} rpm in ${inTime(s)}, ${n0(J)} J of heat, which makes it ${n0(C)} C hot.`;
        if (C > 370) b.report.warn(drive.id, `${say} From 370 C on its lining lets go, so the wheel runs on. More iron in the brake, or less speed.`, { rank: 58 });
        else b.report.note(drive.id, say);
      }
      continue;
    }
    const front = drive.from !== null ? null : b.links[drive.fromLink];
    const pull = front ? front.stallNm ?? 0 : (to.stallNm ?? 0) / Math.max(drive.ratio, 1e-6);
    const w = front ? (front.topRpm ?? 0) / RPM : (to.topRpm ?? 0) * drive.ratio / RPM;
    if (weight / drive.ratio > 0.95 * holds) {
      b.report.warn(drive.id, `${drive.id}: ${item.id} holds ${tidy(holds)} N·m and the weight behind it asks for ${tidy(weight / drive.ratio)}, so it slips and lifts nothing. Gears between ${to.id} and what it lifts make that less: at 4:1 a quarter of it.`, { rank: 57, dead: true });
      continue;
    }
    if (pull > 1.05 * holds) b.report.warn(drive.id, `${drive.id}: ${tidy(pull)} N·m arrive at ${item.id} when the motor pulls as hard as it can, and it holds ${tidy(holds)}. It slips then, and a clutch that goes on slipping burns. Put it on a faster shaft, where the same power is less torque, or take a stronger one.`, { rank: 66 });
    if (!front || w < 20) continue;
    // Shut on something that stands still: both end up at one speed, and what is missing then is heat
    const rotors = motorsOf(b, front.index).reduce((sum, m) => sum + (m.motor.spec.inertia ?? 0) * m.ratio ** 2, 0);
    const [I1, I2] = [swings(b, front) + rotors, swings(b, to) / drive.ratio ** 2];
    const J = 0.5 * I1 * I2 / (I1 + I2) * w * w, s = I1 * I2 / (I1 + I2) * w / Math.max(holds - weight / drive.ratio, 0.05 * holds), C = faceAfter(kg, J, s);
    const say = `${drive.id}: ${item.id} passes on up to ${tidy(holds)} N·m. Shut while ${front.id} turns at ${n0(front.topRpm)} rpm (${n0(0.5 * I1 * w * w)} J in it) and ${to.id} stands, both are at ${n0(front.topRpm * I1 / (I1 + I2))} rpm after ${inTime(s)}, and ${n0(J)} J are heat: ${n0(C)} C on its lining.`;
    if (C > BURNS) b.report.warn(drive.id, `${say} It burns out the first time. Close it at a lower speed, put less weight behind it, or take one with more iron.`, { rank: 58 });
    else b.report.note(drive.id, `${say} What ${to.id} pushes against comes on top.`);
  }
}
