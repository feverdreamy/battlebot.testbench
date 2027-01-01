// What a body is to whoever has to drive it: worked out from the compiled design alone, for any build.
//
//   controls(robot, { gone, dead })  →  { ground, limbs, joints, motors, senses, words, cab, … }        S/r3/mechs/controls.md, part 2
//
// Nothing here is asked of a list of known shapes. A chain of driven joints that ends on the floor is a leg, any other is a hand, what several
// limbs have in common is the waist, what closes at the end of a hand is a grip. Speeds and forces come from the drives, their gears and
// the weight of the limb itself. gone: ids of links that have come off, dead: { drive id: why }. Names are given once and stay.

import { follow, linesOf } from '../../../core/plumbing.js';
import { GRAVITY, add, sub, mul, dot, cross, length, normalize, matVec } from '../../world.js';
import { Model } from '../model.js';
import { about, anatomy, pose, place } from '../anatomy.js';
import { atRest, groundOf as floorOf, mechCard } from '../card.js';
import { hull2, inside, rollersOf } from '../ground.js';
import { Mech, groupsOf, pacesOf, swiftOf } from '../index.js';
import { oilPace } from '../oil.js';
import { namesOf } from '../command/names.js';
import { Arm } from '../command/arm.js';
import { wordsFor } from './words.js';
import { cabOf } from './cab.js';

const { PI, abs, min, max, hypot, sqrt } = Math;
const DEG = 180 / PI, HIP = 0.905;                                   // m, the hips of the body the language was made for
const CLOSES = /grip|claw|jaw|finger|thumb|pinch|grab/i;
const TAKEN = new Set(['hips', 'spine', 'head', 'chest', 'joints', 'face', 'fingersL', 'fingersR', 'kneeL', 'kneeR', 'me', 'foe']);

export function controls(robot, { gone = [], dead = {} } = {}) {
  const away = new Set(gone), model = new Model(atRest(robot)).read(), pieces = model.links.map((l) => l.link.index);
  const pieceOf = new Map(pieces.map((index, i) => [index, i])), movers = model.links.map((l, i) => (i ? moverOf(robot, l.link.index) : null));
  for (const m of movers) if (m && dead[m.drive]) m.why = dead[m.drive];
  const ends = endsOf(robot, model, movers, pieceOf);
  const names = namesOf(model, ends.legs.map(asLeg), ends.hands.map(asHand));
  tidyNames(names, model, ends);
  const joints = jointsOf(names, model, movers, ends);
  const body = {
    name: robot.name, kg: robot.mass, size: robot.size?.map((x) => x / 1000) ?? [0, 0, 0],
    floor: ends.floor, waist: ends.waist.map((i) => model.links[i].link.id),
    limbs: {}, joints, parts: names.parts, motors: {}, senses: [], lacks: [], gone: [...away],
  };
  const hips = names.parts.hips.at, loads = !ends.legs.length && ends.rollers.length && !away.size ? new Map() : null;
  body.hips = ends.legs.length ? max(...ends.legs.map((l) => l.hip[2])) - ends.floor : 0;
  for (const e of [...ends.hands, ...ends.legs]) body.limbs[e.name] = limbOf(robot, model, movers, e, joints, { away, hips, loads });
  // 1 m of Testbench's body in this one: by the hips where there are legs, by the arms where there are none
  const reaches = Object.values(body.limbs).filter((l) => l.kind === 'hand').map((l) => l.reach);
  body.person = ends.legs.length ? body.hips / HIP : reaches.length ? max(...reaches) / 0.62 : max(0.05, body.size[2] / 1.7);
  if (!ends.legs.length) standUp(body, names);
  body.ground = groundOf(robot, model, movers, ends, body, away, loads);
  if (body.ground.on !== 'nothing' && !body.ground.dumb?.length && !away.size) benchOf(robot, body.ground);
  // how far it stretches forwards without its arms: `near` in walk counts from middle to middle
  const arms = new Set(ends.hands.flatMap((h) => h.chain).filter((i) => !ends.waist.includes(i)));
  const solid = model.links.flatMap((l, i) => (arms.has(i) ? [] : pointsOf(l)));
  body.front = max(0, ...solid.map((q) => q[0])) - names.parts.hips.at[0];
  // the room its lower half takes on the floor, seen from above, from its middle: where that begins no foot of anybody else can stand
  { const all = [...solid, ...model.links.flatMap((l, i) => (arms.has(i) ? [] : (l.body.spins ?? []).flatMap((s) => pointsOf(s))))], low = min(...all.map((q) => q[2])), half = 0.5 * (low + max(...all.map((q) => q[2]))); body.round = hull2(all.filter((q) => q[2] <= half + 1e-6).map((q) => [q[0] - names.parts.hips.at[0], q[1] - names.parts.hips.at[1]])); }
  body.motors = motorsOf(robot, model, joints, body, dead);
  body.senses = sensesOf(robot, model, movers, body);
  body.oil = oilOf(robot);
  body.lacks = lacksOf(robot, body, movers, model);
  body.words = wordsFor(body);
  body.cab = cabOf(robot, body);
  body.names = names;
  body.ends = { hands: ends.hands, legs: ends.legs };
  body.chains = Object.fromEntries([...ends.hands, ...ends.legs].map((e) => [e.name, e.chain.map((i) => model.links[i].link.id)]));
  return body;
}

/** From the card of the bench: what it has against walking, in its words ('' when it steps; the orders go through all the same, a card can be wrong), and the blow it bears. */
function benchOf(robot, ground) {
  const card = mechCard(robot);
  if (ground.on === 'legs') ground.not = card.steps ? '' : (card.says.find((x) => !/^Stands |^No way of getting up|for long/.test(x)) ?? 'The bench found no step it can make.').replace(/\.$/, '');
  if (card.takes.front > 0) ground.takes = { still: card.takes.withoutStep?.front ?? card.takes.front, step: card.takes.withoutStep && card.steps ? card.takes.front : 0 };
}

// ---- what turns a joint --------------------------------------------------------------------------

const TURNS = new Set(['direct', 'belt', 'chain', 'gear', 'worm', 'rack', 'winch', 'gearbox', 'clutch']);

/**
 * by: 'torque' (a joint drive: told a torque), 'angle' (a servo: told an angle), 'oil' (a ram or motor on a valve: told a speed), 'push' (a bare motor
 * behind a gear: told how hard), 'shot' (a gas ram or latch: goes when it is let go). Nm and rate (rad/s) at the link, cont: what it bears for long.
 */
export function moverOf(robot, link) {
  const own = robot.drives.filter((d) => d.works !== false && d.toItem === undefined && (d.to === link || d.both?.includes(link)));
  const first = (f) => own.find((d) => f(d, robot.items[d.from]));
  const servo = first((d) => d.type === 'servo');
  if (servo) {
    const it = robot.items[servo.from], s = it?.spec ?? {};
    return { by: s.torque ? 'torque' : 'angle', drive: servo.id, item: it?.id, Nm: s.Nm ?? 0, cont: s.contNm ?? (s.Nm ?? 0) / 3, rate: (s.degPerSec ?? 0) / DEG, tells: true, inertia: s.torque ? s.inertia ?? 0 : 0 };
  }
  const ram = first((d) => d.type === 'ram');
  if (ram) {
    const it = robot.items[ram.from], s = it?.spec ?? {}, l = robot.links[link], base = metres(ram.base), tip = metres(ram.tip);
    const lever = (q) => leverAt(l, base, tip, q), mid = l.limits ? (l.limits[0] + l.limits[1]) / 2 : 0, r = max(0.005, abs(lever(l.limits ? min(max(0, l.limits[0]), l.limits[1]) : mid)));
    if (s.kind === 'oil' || s.medium === 'oil') {
      const bar = (s.bar ?? 200) * 1e5, front = (PI / 4) * ((s.bore ?? 50) / 1000) ** 2, back = front - (PI / 4) * ((s.rod ?? 28) / 1000) ** 2, flow = valveFor(robot, it.index);
      let pressure;
      const torqueAt = (q, way) => {
        pressure ??= oilPressure(robot, it);
        const l = lever(q), out = way * l > 0;
        return abs(l) * min(s.breakN ?? Infinity, out ? front * pressure.A : back * pressure.B);
      };
      return { by: 'oil', drive: ram.id, item: it.id, torqueAt, Nm: back * bar * r, cont: back * bar * r, rate: flow / front / r, tells: true, inertia: 0, lever, front, back, flow };
    }
    if (s.N && (s.mmPerSec || s.volts) && !s.gas) return { by: 'angle', drive: ram.id, item: it.id, torqueAt: (q) => s.N * abs(lever(q)), Nm: s.N * r, cont: s.N * r, rate: (s.mmPerSec ?? 100) / 1000 / r, tells: true, inertia: 0, lever, linear: true };
    return { by: 'shot', drive: ram.id, item: it?.id, Nm: (s.N ?? 0) * r, cont: 0, rate: 0, tells: false, inertia: 0 };
  }
  const turn = first((d) => TURNS.has(d.type));
  if (turn) {
    const list = behind(robot, link), m = list[0], s = m?.motor.spec ?? {};
    if (!m) return null;
    if (s.group === 'oilmotor') {
      const D = ((s.ccm ?? 50) * 1e-6 * (s.gear ?? 1) * m.ratio) / (2 * PI), flow = valveFor(robot, m.motor.index);
      return { by: 'oil', drive: turn.id, item: m.motor.id, Nm: D * (s.bar ?? 200) * 1e5 * 0.85, cont: D * (s.bar ?? 200) * 1e5 * 0.85, rate: min(flow / D, ((s.maxRpm ?? 1e9) * PI) / 30 / m.ratio), tells: true, inertia: 0, D, flow };
    }
    const kt = 9.549 / (s.rpmV || 1), feed = robot.circuit?.feeds?.[m.motor.index], esc = robot.items[feed?.esc]?.spec, amps = min(s.maxA ?? 50, esc ? esc.burst ?? 1.2 * (esc.amps ?? 60) : Infinity);
    const Nm = s.rpmV ? list.reduce((sum, x) => sum + max(0, amps - (s.I0 ?? 0)) * kt * (s.eff ?? 0.85) * x.ratio * x.eff, 0) : 0;
    const peak = min(Nm, turn.slipNm ?? Infinity, turn.breakNm ?? Infinity);
    return { by: 'push', drive: turn.id, item: m.motor.id, Nm: peak, cont: min(peak, Nm / 3), rate: ((robot.links[link].topRpm || 0) * PI) / 30, tells: true, inertia: (s.inertia ?? 0) * m.ratio ** 2 };
  }
  const shot = first((d) => d.type === 'latch');
  return shot ? { by: 'shot', drive: shot.id, item: robot.items[shot.from]?.id, Nm: 0, cont: 0, rate: 0, tells: false, inertia: 0 } : null;
}

const metres = (p) => (p ? (hypot(...p) > 20 ? mul(p, 0.001) : p) : [0, 0, 0]);          // rams are kept in metres; a design by hand may have mm
/** Metres a ram gets longer for one radian of its hinge at angle q. */
export function leverAt({ at, axis }, base, tip, q) {
  const r = sub(tip, at), c = Math.cos(q), s = Math.sin(q), t = add(add(mul(r, c), mul(cross(axis, r), s)), mul(axis, dot(axis, r) * (1 - c))), way = sub(add(at, t), base);
  return dot(cross(axis, t), way) / (length(way) || 1);
}
/** Static pressure in Pa at each end of a ram. Follow the same hoses as Oil.findLevers.
 * Do not count a disconnected side, or rate the ram above its own working pressure. */
function oilPressure({ items, circuit }, ram) {
  const lines = linesOf(circuit?.wires ?? []).filter((l) => l.of === 'oil');
  const at = (port) => {
    const bank = follow(items, lines, { item: ram.index, port }).find((p) => items[p.item]?.spec?.group === 'valve' && /^[AB]\d+$/.test(p.port));
    if (!bank) return 0;
    const pumps = follow(items, lines, { item: bank.item, port: 'P' }).filter((p) => p.port === 'out' && items[p.item]?.spec?.group === 'pump');
    return pumps.length ? 1e5 * min(ram.spec.bar ?? 200, items[bank.item].spec.bar ?? 200, ...pumps.map((p) => items[p.item].spec.bar ?? 210)) : 0;
  };
  return { A: at('A'), B: at('B') };
}
/** m3/s a fully open valve lets through to a ram or an oil motor: the bank its hose comes from, 60 l/min when that cannot be seen. */
function valveFor(robot, item) {
  const near = (robot.circuit?.wires ?? []).flatMap((w) => (w.from.item === item ? [w.to.item] : w.to.item === item ? [w.from.item] : [])).map((k) => robot.items[k]).find((i) => i?.spec?.group === 'valve');
  return (near?.spec.lMin ?? 60) / 6e4;
}
/** Motors behind a link, through shafts and gears, with the whole ratio. */
function behind(robot, link, seen = new Set()) {
  if (seen.has(link)) return [];
  seen.add(link);
  return robot.drives.filter((d) => d.works !== false && d.toItem === undefined && TURNS.has(d.type) && (d.to === link || d.both?.includes(link))).flatMap((d) => {
    const up = d.from !== null && d.from !== undefined ? [{ motor: robot.items[d.from], ratio: 1, eff: 1 }] : d.fromLink >= 0 ? behind(robot, d.fromLink, seen) : [];
    return up.map((m) => ({ motor: m.motor, ratio: m.ratio * d.ratio, eff: m.eff * d.eff }));
  });
}

// ---- what is a leg, a hand, a waist --------------------------------------------------------------

const asLeg = (l) => ({ ...l, chain: l.chain }), asHand = (h) => ({ ...h });

function endsOf(robot, model, movers, pieceOf) {
  const { links, paths } = model, said = robot.design?.mech ?? {}, n = links.length;
  const first = anatomy(model), known = new Map([...first.legs, ...first.hands].map((l) => [l.piece, l]));
  const kids = links.map(() => []);
  links.forEach((l, i) => { if (l.parent >= 0) kids[l.parent].push(i); });
  const chainOf = (i) => [...paths[i]].reverse(), idOf = (i) => links[i].link.id;

  // wheels and bands: who carries them?
  const rollers = robot.links.filter((l) => l.wheel || l.track), carried = new Map();
  for (const w of rollers) { let k = w.parent; while (k > 0 && !pieceOf.has(k)) k = robot.links[k].parent; const at = pieceOf.get(max(k, 0)) ?? 0; carried.set(at, [...(carried.get(at) ?? []), w]); }
  const carriers = [...carried.keys()], chassis = carriers.length === 1 ? carriers[0] : carriers.includes(0) ? 0 : null;
  const rolls = chassis !== null && rollers.length > 0;

  // closing joints: named so, said so, or several short branches at the end of one arm
  const says = new Set(Object.values(said.hands ?? {}).flatMap((h) => [].concat(h?.grip ?? [])));
  const grips = new Set();
  links.forEach((l, i) => { if (i && !kids[i].length && (says.has(idOf(i)) || CLOSES.test(`${idOf(i)} ${movers[i]?.drive ?? ''}`)) && paths[i].length > 1) grips.add(i); });
  links.forEach((l, i) => { if (i && kids[i].length > 1 && kids[i].every((k) => !kids[k].length && far(links[k]) < 0.3 * length(sub(links[k].at, links[chainOf(i)[0]].at)))) for (const k of kids[i]) grips.add(k); });

  // the ends of all chains, without what closes and without what only dangles from a rotor
  const tips = [];
  links.forEach((l, i) => {
    if (!i || grips.has(i) || kids[i].some((k) => !grips.has(k))) return;
    if (rolls && i === chassis) return;
    if (said.gyros?.some((g) => g.tilt === idOf(i))) return;                    // a flywheel in its gimbal belongs to the balance
    const chain = chainOf(i);
    if (!chain.some((k) => movers[k])) return;
    tips.push({ piece: i, chain, old: known.get(i), wheels: carried.get(i) ?? [] });
  });
  const floor = first.ground;
  // an arm that hangs down to the floor is no leg as long as the wheels hold the machine without it, unless its maker says so
  const said1 = (list) => new Set(Object.values(list ?? {}).map((h) => h?.link ?? h)), feet = said1(said.feet), arms = said1(said.hands);
  const alone = rolls && inside(hull2(rollersOf(model).flatMap((r) => r.spots0(true)).map((p) => [p[0], p[1]])), model.com) > 0.02;
  const stands = (t) => t.old && first.legs.includes(t.old) && t.chain.length > 1 && !arms.has(idOf(t.piece)) && (!alone || feet.has(idOf(t.piece)));
  // a wheel that steers on a pin, or hangs on one arm, is what the body rolls on. Taken for a hand it would be held where a hand is held, and not steer
  const under = new Set(rollersOf(model).filter((r) => r.low < floor + 0.02).map((r) => r.piece)), rolled = (t) => under.has(t.piece) && !arms.has(idOf(t.piece));
  const legs = tips.filter(stands), hands = tips.filter((t) => !stands(t) && !rolled(t) && !neckLike(t, links, tips, kids));

  // what limbs have in common is the trunk: the waist. With one arm only: a joint about the upright that carries a lot more than the arm
  const shared = (list) => (list.length < 2 ? [] : list[0].chain.filter((i) => list.every((t) => t.chain.includes(i))));
  const waist = new Set([...shared(legs), ...shared(hands), ...(rolls && chassis ? chainOf(chassis) : [])]);
  for (const h of hands.length === 1 ? hands : []) { const i = h.chain[0]; if (h.chain.length > 1 && abs(links[i].axis[2]) > 0.8 && links[i].body.mass > 0.12 * robot.mass) waist.add(i); }
  for (const t of [...legs, ...hands]) t.chain = t.chain.filter((i) => !waist.has(i));

  for (const l of legs) Object.assign(l, { ...l.old, chain: l.chain, piece: l.piece });
  for (const h of hands) {
    const last = links[h.piece], own = Object.values(said.hands ?? {}).find((x) => (x?.link ?? x) === idOf(h.piece)), closes = [...grips].filter((g) => links[g].parent === h.piece);
    const at = own?.at ? mul(own.at, 0.001) : closes.length && !own ? palm(links, closes) : tipOf(last), shoulder = links[h.chain[0]].at;
    let reach = 0;
    h.chain.forEach((i, k) => { reach += length(sub(k + 1 < h.chain.length ? links[h.chain[k + 1]].at : at, links[i].at)); });
    Object.assign(h, { at, shoulder, reach, home: at, closes });
  }
  nameThem(legs, 'foot', said.feet, idOf);
  nameThem(hands, 'hand', said.hands, idOf, true);
  legs.sort((a, b) => (abs(a.home[0] - b.home[0]) > 0.03 ? b.home[0] - a.home[0] : b.home[1] - a.home[1]));
  hands.sort((a, b) => order(a.name) - order(b.name));
  void n;
  return { legs, hands, waist: [...waist].sort((a, b) => paths[a].length - paths[b].length), grips, floor, rollers, rolls, chassis };
}

const order = (n) => { const k = ['handL', 'handR'].indexOf(n); return k >= 0 ? k : 10 + (Number(n.slice(-1)) || 0); };
const pointsOf = (l) => l.link.items.filter((it) => !it.off).flatMap((it) => it.hulls.flatMap((h) => { const o = []; for (let k = 0; k < h.points.length; k += 3) o.push([h.points[k], h.points[k + 1], h.points[k + 2]]); return o; }));
const far = (l) => pointsOf(l).reduce((m, p) => max(m, length(sub(p, l.at))), 0);
/** The far end of a limb: the middle of what sticks out furthest from its last joint. */
function tipOf(l) {
  const pts = pointsOf(l);
  if (!pts.length) return l.body.comLocal ?? l.at;
  const out = pts.reduce((m, p) => (length(sub(p, l.at)) > length(sub(m, l.at)) ? p : m), pts[0]), dir = normalize(sub(out, l.at)), top = max(...pts.map((p) => dot(sub(p, l.at), dir)));
  const end = pts.filter((p) => dot(sub(p, l.at), dir) > top - max(0.012, 0.04 * top));
  return mul(end.reduce(add, [0, 0, 0]), 1 / end.length);
}
const palm = (links, closes) => mul(closes.map((i) => links[i].body.comLocal ?? links[i].at).reduce(add, [0, 0, 0]), 1 / closes.length);
/** One joint alone at the top that turns something light: a head, not an arm. */
function neckLike(t, links, tips, kids) {
  if (t.chain.length > 2 || kids[t.piece].length) return false;
  const l = links[t.piece], high = max(...tips.filter((x) => x !== t && x.chain.length > 1).map((x) => links[x.chain[0]].at[2]), -1);
  return high >= 0 && l.at[2] >= high && t.chain.every((i) => links[i].at[2] >= high) && far(l) < 0.35 * max(...tips.map((x) => far(links[x.piece]) + length(sub(links[x.piece].at, links[x.chain[0]].at))));
}

/**
 * 1. what the design says, 2. Testbench's names where they fit, 3. numbers. A limb in the middle takes the right name, then the left, when nobody has them.
 * A maker's word that is none of the language ("beak") is a further word for the limb (called): the limb has the one that fits as well, or no program of the language would reach it.
 */
const USUAL = /^(hand|foot)([LR]|\d+)$/;
function nameThem(list, word, own, idOf, middle = false) {
  const taken = new Set(), give = (x, n) => { x.name = n; taken.add(n); };
  for (const [n, h] of Object.entries(own ?? {})) { const id = h?.link ?? h, hit = list.find((x) => !x.name && (idOf(x.piece) === id || x.closes?.some((g) => idOf(g) === id))); if (hit) { if (USUAL.test(n)) give(hit, n); else hit.called = n; } }
  const rest = list.filter((x) => !x.name).sort((a, b) => b.home[0] - a.home[0] || b.home[2] - a.home[2]);
  const take = (n, f) => { if (taken.has(n)) return; const hit = rest.find(f); if (hit) { give(hit, n); rest.splice(rest.indexOf(hit), 1); } };
  take(`${word}L`, (x) => x.home[1] > 0.01);
  take(`${word}R`, (x) => x.home[1] < -0.01);
  if (middle) for (const s of ['R', 'L']) take(word + s, (x) => abs(x.home[1]) <= 0.01);
  rest.forEach((x) => { let k = 3; while (taken.has(word + k)) k++; give(x, word + k); });
}

// ---- joints --------------------------------------------------------------------------------------

/**
 * Four things names.js cannot know from the axes alone. A joint about the arm itself is a twist and one across it goes outwards, however the arm was
 * drawn: judged with the limb hanging down. What rolls the sole belongs to the ankle. And an arm that is drawn lying backwards goes over the top:
 * its angles are counted so that the middle of its way is within half a turn.
 */
function tidyNames({ joints }, model, { legs, hands }) {
  const { links } = model;
  for (const limb of [...hands, ...legs]) {
    const tag = limb.name.replace(/^(hand|foot)/, ''), side = (limb.shoulder ?? limb.hip ?? limb.home)[1] < -0.01 ? -1 : 1, top = (joints[(limb.shoulder ? 'shoulder' : 'hip') + tag] ?? []);
    const swing = top.find((j) => j.kind === 'bend');
    for (const j of top) {
      if (!swing || j.kind === 'bend' || j.k < swing.k) continue;
      const a = matVec(about(swing.axis, -swing.zero), j.axis), kind = abs(a[2]) > 0.7 ? 'twist' : 'out';
      if (kind === j.kind) continue;
      Object.assign(j, { kind, way: side * (Math.sign(kind === 'out' ? a[0] : a[2]) || 1) });
      degrees(j, links);
    }
    const toes = joints[`toes${tag}`];
    if (toes?.every((j) => j.kind !== 'bend') && joints[`ankle${tag}`]) { joints[`ankle${tag}`].push(...toes); delete joints[`toes${tag}`]; }
    // hips that lie one behind the other (Steward): what lies between two bends belongs to the nearer one, however far apart the two are
    const words = limb.shoulder ? ['shoulder', 'elbow', 'wrist'] : ['hip', 'knee', 'ankle'];
    for (let n = 0; n < 2; n++) {
      const a = joints[words[n] + tag], b = joints[words[n + 1] + tag], [u, v] = [a, b].map((l) => l?.find((j) => j.kind === 'bend'));
      if (u && v) for (const j of [...b]) if (j.kind !== 'bend' && j.k < v.k && length(sub(j.at, u.at)) < length(sub(j.at, v.at))) { b.splice(b.indexOf(j), 1); a.push(j); }
    }
    for (const j of top) { const mid = (j.lo + j.hi) / 2, turns = Math.round(mid / 360); if (turns) { j.zero -= (j.way * turns * 360) / DEG; degrees(j, links); } }
  }
}
function degrees(j, links) {
  const [lo, hi] = links[j.i].link.def.limits ?? [-PI, PI], ends = [j.way * (lo + j.zero) * DEG, j.way * (hi + j.zero) * DEG];
  j.lo = min(...ends); j.hi = max(...ends);
}

/** The table of names.js with what turns each joint, the waist and the grips by their own words, and every joint by the maker's word as well. */
function jointsOf(names, model, movers, { waist, grips, hands }) {
  const { joints } = names, { links } = model, all = Object.values(joints).flat(), of = (i) => all.find((j) => j.i === i);
  const drop = (j) => { for (const [n, list] of Object.entries(joints)) { const k = list.indexOf(j); if (k >= 0) { list.splice(k, 1); if (!list.length) delete joints[n]; } } };
  for (const i of waist) { const j = of(i); if (j) { drop(j); (joints.waist ??= []).push(j); } }
  for (const i of grips) {
    const j = of(i), hand = hands.find((h) => h.closes.includes(i));
    if (!j) continue;
    drop(j);
    (joints[hand ? `grip${hand.name.replace(/^hand/, '')}` : j.id] ??= []).push(j);
  }
  if (joints.neck && names.parts.head.piece && !joints.neck.some((j) => j.i === names.parts.head.piece)) { const p = names.parts.chest; names.parts.head = { piece: 0, at: add(p.at, [0, 0, 0.1]) }; }
  for (const j of all) Object.assign(j, { by: movers[j.i]?.by ?? null, Nm: movers[j.i]?.Nm ?? 0, rate: (movers[j.i]?.rate ?? 0) * DEG, drive: movers[j.i]?.drive ?? null, why: movers[j.i]?.why ?? null, tells: movers[j.i]?.tells ?? false, mover: movers[j.i] });
  names.byId = Object.fromEntries(all.map((j) => [j.id, j]));
  void links;
  return joints;
}

// ---- how far, how fast, how strong ---------------------------------------------------------------

function limbOf(robot, model, movers, e, joints, { away, hips, loads }) {
  const { links } = model, ids = e.chain.map((i) => links[i].link.id), hand = !!e.shoulder, last = links[e.piece], lost = ids.find((id) => away.has(id));
  const tip = hand ? e.at : e.home, root = hand ? e.shoulder : links[e.chain[0]].at;
  const words = [...new Set(e.chain.map((i) => Object.keys(joints).find((n) => joints[n].some((j) => j.i === i))).filter(Boolean))];
  const items = [e.piece, ...(e.closes ?? [])].flatMap((i) => robot.links[links[i].link.index].items.map((k) => robot.items[k])).filter((it) => it && !it.sticker);
  const spins = robot.links.filter((l) => l.type === 'spin' && l.parent === last.link.index && !l.wheel && !l.track), moved = e.chain.filter((i) => movers[i] && !movers[i].why);
  const end = endOf(robot, last, items, spins, tip, e.reach);
  const called = Object.entries(robot.design?.mech?.feet ?? {}).find(([, h]) => hand && (h?.link ?? h) === ids.at(-1))?.[0];      // called a foot, but it lies on its belly and pulls with it
  const also = [e.called, called, ids.at(-1), ...spins.map((s) => s.id), end.id].filter((x, k, all) => x && /^[A-Za-z_$][\w$]*$/.test(x) && !TAKEN.has(x) && all.indexOf(x) === k);
  const out = {
    name: e.name, kind: hand ? 'hand' : 'foot', also, links: ids, joints: words, at: tip, from: sub(tip, hips), root, reach: e.reach, end,
    drives: e.chain.map((i) => movers[i]?.drive ?? null), closes: (e.closes ?? []).map((i) => ({ id: links[i].link.id, ...pick(movers[i]), sign: closing(model, i, e, (e.closes ?? []).filter((k) => k !== i)) })), kg: beyond(model, e.chain[0]).reduce((s, i) => s + links[i].body.mass, 0),
  };
  if (!hand) { const x = e.corners.map((c) => c[0]), y = e.corners.map((c) => c[1]); out.sole = [max(...x) - min(...x), max(...y) - min(...y)]; out.wheel = e.wheels?.length ? e.wheels.map((w) => w.id) : null; }
  if (lost) { out.lost = Object.keys(joints).find((n) => joints[n].some((j) => j.id === lost)) ?? lost; out.speed = out.push = out.lift = 0; return out; }
  if (!moved.length || moved.every((i) => movers[i].by === 'shot')) { out.speed = out.push = out.lift = 0; if (moved.length) out.shot = movers[moved[0]].drive; return out; }
  // Rate the pose the pilot can actually get to. A hand beside the shoulder
  // may never reach the centre line, even when asked for it.
  const arm = armOf(model, e, movers), q = new Float64Array(model.n);
  if (hand) {
    const held = arm.reachFor(add(root, [0.72 * e.reach, 0, 0]));
    arm.joints.forEach((j, i) => { q[j.i - 1] = held[i]; });
  }
  const P = pose(model, q), t = place(P[e.piece], tip), cols = e.chain.map((i) => { const up = P[links[i].parent], a = matVec(up.R, links[i].axis), p = place(up, links[i].at); return { i, col: cross(a, sub(t, p)), hold: -beyond(model, i).reduce((s, k) => s + dot(a, cross(sub(place(P[k], links[k].body.comLocal), p), [0, 0, -links[k].body.mass * GRAVITY])), 0)}; });
  const most = (d, share = 'Nm') => {
    let F = Infinity;
    for (const c of cols) {
      const m = movers[c.i], J = dot(c.col, d), g = c.hold;
      if (abs(J) < 0.02 * e.reach) continue;
      // A ram's moment arm varies with pose, and its rod changes the area on retraction.
      const Nm = !m || m.why ? 0 : m.torqueAt ? m.torqueAt(q[c.i - 1], J) : min(m.Nm, m[share]);
      F = min(F, max(0, J > 0 ? Nm - g : Nm + g) / abs(J));
    }
    return Number.isFinite(F) ? F : 0;
  };
  out.push = most([1, 0, 0]);
  out.lift = most([0, 0, 1]) / GRAVITY;
  out.hold = most([0, 0, 1], 'cont') / GRAVITY;
  if (loads && hand && out.lift > 0) {
    const moment = links.reduce((s, l, k) => add(s, mul(place(P[k], l.body.comLocal), l.body.mass)), [0, 0, 0]);
    loads.set(out, { tip: t, centre: mul(moment, 1 / model.mass) });
  }
  out.heavy = cols.map((c) => ({ id: links[c.i].link.id, Nm: abs(c.hold) }));
  // the pace its end has after a swing of one radian from rest: no joint faster than its drive runs, and no more energy in the limb than the drives
  // put in on the way. What the limb weighs at its end is counted from its pieces and the rotors behind the gears
  const live = cols.filter((c) => movers[c.i] && !movers[c.i].why && movers[c.i].by !== 'shot'), work = live.reduce((s, c) => s + max(0, movers[c.i].Nm), 0);
  const heavy = beyond(model, e.chain[0]).reduce((s, k) => s + links[k].body.mass * min(1, length(sub(place(P[k], links[k].body.comLocal), root)) / e.reach) ** 2, 0) + live.reduce((s, c) => s + movers[c.i].inertia, 0) / e.reach ** 2;
  const pace = (d) => min(live.reduce((s, c) => s + abs(dot(c.col, d)) * movers[c.i].rate, 0), live.some((c) => movers[c.i].by !== 'oil') ? sqrt((2 * work) / max(1e-6, heavy)) : Infinity);
  let speed = 0;
  for (let k = 0; k < 24; k++) for (let h = -2; h <= 2; h++) { const a = (k * PI) / 12, b = (h * PI) / 5; speed = max(speed, pace([Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)])); }
  out.swing = speed;
  // what counts in a fight: a straight blow out of the guard, by the same reckoning that moves the arm there (command/arm.js), stops, torque and weight in it
  out.blow = blowOf(model, e, arm);
  out.speed = out.blow ? out.blow.speed : speed;
  if (moved.length < e.chain.length) out.limp = e.chain.filter((i) => !moved.includes(i)).map((i) => links[i].link.id);
  return out;
}

function armOf(model, e, movers) {
  if (!model.reckoned) { model.dynamics(); model.reckoned = true; }
  const arm = new Arm({ model, q0: new Float64Array(model.n), facts: { joints: {} } }, { chain: e.chain, at: e.at ?? e.home, reach: e.reach });
  for (const j of arm.joints) {
    const m = movers[j.i], ok = m && !m.why && m.by !== 'shot';
    [j.lo, j.hi] = model.links[j.i].link.def.limits ?? [-PI, PI]; j.rate = ok ? 0.8 * m.rate : 0; j.Nm = ok ? m.Nm : 0;
    if (!ok) j.lo = j.hi = 0;
    j.home = min(max(0, j.lo), j.hi);
  }
  arm.oil = arm.joints.some((j) => movers[j.i]?.by === 'oil');
  arm.reset();
  return arm;
}

/**
 * { seconds, speed (m/s at most), way (m) } of a blow straight ahead from a quarter of the reach, or as near as the arm folds, to nine tenths, or of a kick. A limb that can't do that
 * (a hammer on one joint, a lid) swings the joint that moves its end furthest from one stop to the other: { …, swing: degrees }.
 */
function blowOf(model, e, arm) {
  const hip = model.links[e.chain[0]].at;
  // a foot kicks: from where it stands to in front of it, a little under the hip
  let [p0, p1] = e.shoulder ? [0.25, 0.9].map((far) => add(e.shoulder, [far * e.reach, 0, 0])) : [e.home, add(hip, [0.7 * e.reach, 0, -0.45 * e.reach])];
  // some arms sit well beside their first joint and never come before it: theirs goes ahead from where the hand hangs
  const beside = e.shoulder ? (e.at ?? e.home)[1] - e.shoulder[1] : 0, ends = (p) => length(sub(arm.pose(arm.reachFor(p, arm.reachFor(p0, arm.joints.map((j) => j.home)))).at, p));
  if (abs(beside) > 0.05 * e.reach && abs(beside) < 0.8 * e.reach && ends(p1) > 0.2 * e.reach) [p0, p1] = [0.25, 0.9].map((far) => add(e.shoulder, [sqrt(max(0, (far * e.reach) ** 2 - beside ** 2)), beside, 0]));
  const a = arm.reachFor(p0, arm.joints.map((j) => j.home)), b = arm.reachFor(p1, a), from = arm.pose(a).at, to = arm.pose(b).at, way = length(sub(to, from)), dt = 1 / 240, still = arm.q.map(() => 0);
  // An elbow that does not fold holds the fist further out: then the blow is the shorter way from there. What counts is that it ends straight ahead
  if (arm.joints.filter((j) => j.rate).length > 1 && way > (e.shoulder ? 0.2 : 0.45) * e.reach && length(sub(to, p1)) < 0.2 * e.reach) {
    if (e.shoulder) {
      // As the helm asks for it (controls/motor.js needs): the hand goes to where the blow begins the way it always goes there, not into the nearest fold of the arm.
      // Drawn back, and in the guard (command/motor.js guardOf); the longer time of the two is enough from both
      const side = e.shoulder[1] < 0 ? -1 : 1, reckon = (p) => { arm.reset(); const o = arm.at; for (let k = 1; k <= 220; k++) arm.toward(add(o, mul(sub(p, o), min(1, k / 190))), dt); return arm.takes(p1); };
      const [r, g] = [p0, add(e.shoulder, [0.45 * e.reach, -side * 0.12 * e.reach, 0.1 * e.reach])].map(reckon);
      if (r.speed > 0 && r.seconds < 2) return { seconds: g.seconds < 2 ? max(r.seconds, g.seconds) : r.seconds, speed: max(r.speed, g.speed, arm.blow(p0, p1).speed), way };
    }
    // a leg, or an arm that does not get along the straight line: all joints together from the one to the other, through the end of it
    arm.q = [...a]; arm.w = [...still];
    let t = 0, top = 0, last = from;
    for (; t < 2; t += dt) { arm.go(b, still, 0.7, dt, 0.35); const at = arm.pose(arm.q).at; top = max(top, length(sub(at, last)) / dt); last = at; if (length(sub(at, to)) < 0.05 * e.reach) return { seconds: t + 0.05, speed: top, way }; }
  }
  const { moves } = arm.pose(arm.q), far = (n) => (n < 0 ? 0 : min(arm.joints[n].hi - arm.joints[n].lo, PI) * length(moves[n])), k = arm.joints.reduce((best, j, n) => (j.rate && far(n) > far(best) ? n : best), -1);
  if (k < 0) return null;
  const j = arm.joints[k], span = min(j.hi - j.lo, PI), end = j.lo + span;
  arm.q[k] = j.lo; arm.w.fill(0);
  const aim = arm.q.map((q, n) => (n === k ? end : q));
  let t = 0, top = 0;
  for (; t < 5 && end - arm.q[k] > 0.05 * span; t += dt) { arm.go(aim, still, 0.7, dt, 0.35); top = max(top, abs(arm.w[k]) * length(moves[k])); }
  return { seconds: t, speed: top, way: 0.95 * span * length(moves[k]), swing: span * DEG };
}

/** Which way a finger turns to close: nearer to the other finger, or alone to the end of the limb it sits on. */
function closing(model, i, e, others) {
  const { links } = model, l = links[i], tip = tipOf(l), to = others.length ? tipOf(links[others[0]]) : tipOf(links[e.piece]), at = (q) => length(sub(add(l.at, matVec(about(l.axis, q), sub(tip, l.at))), to));
  return at(0.05) < at(-0.05) ? 1 : -1;
}
const pick = (m) => (m ? { drive: m.drive, by: m.by, Nm: m.Nm } : { drive: null, by: null, Nm: 0 });
const beyond = (model, i) => (model.under ??= new Map()).get(i) ?? (() => { const list = model.links.flatMap((_, k) => (model.paths[k].includes(i) ? [k] : [])); model.under.set(i, list); return list; })();

/** What sits at the end of a limb, by the maker's own word, and whether it turns, closes or cuts. */
function endOf(robot, last, items, spins, tip, reach) {
  const tool = spins.find((s) => s.drives?.length) ?? null;
  const main = items.filter((i) => !['motor', 'servo', 'bolt'].includes(i.kind)).map((x, _, all) => [x, 0.5 * (x.mass / max(...all.map((y) => y.mass), 1e-6)) - max(0, length(sub(mul(x.com, 0.001), tip))) / reach]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  if (tool) { const own = robot.items.filter((i) => tool.items?.includes(i.index)).sort((a, b) => b.mass - a.mass)[0]; return { id: own?.id ?? tool.id, what: tool.id, kind: 'tool', material: own?.material ?? null, kg: items.reduce((s, i) => s + i.mass, 0), turns: tool.id }; }
  return { id: main?.id ?? null, what: main ? (main.part || !main.kind || main.use === main.id ? main.id : main.name ?? main.id) : 'its bare end', kind: main?.kind ?? null, material: main?.material ?? null, kg: items.reduce((s, i) => s + i.mass, 0), turns: null };
}

/** A body without legs: its hips stand over the middle of what it rolls on, its chest is where the arms are. */
function standUp(body, names) {
  const hands = Object.values(body.limbs).filter((l) => l.kind === 'hand'), high = hands.length ? hands.reduce((s, h) => s + h.root[2], 0) / hands.length : body.floor + 0.6 * body.size[2];
  const x = hands.length ? hands.reduce((s, h) => s + h.root[0], 0) / hands.length : 0;
  names.parts.hips = { piece: 0, at: [0, 0, body.floor + 0.35 * (high - body.floor)] };
  names.parts.chest = { piece: 0, at: [x, 0, high] };
  if (!names.joints.neck) names.parts.head = { piece: 0, at: [x, 0, body.floor + body.size[2]] };
}

// ---- what it stands and moves on -----------------------------------------------------------------

/** Wheels, bands, belly and half legs are judged by the finder the fight itself uses (../ground.js), so that sheet and fight say the same. */
function groundOf(robot, model, movers, ends, body, away, loads) {
  const { machine } = model, there = ends.rollers.filter((w) => !away.has(w.id)), left = (list) => list.filter((l) => !body.limbs[l.name].lost).map((l) => ({ ...l })), legs = left(ends.legs), hands = left(ends.hands);
  for (const w of ends.rollers) if (away.has(w.id)) machine.links[w.index].loose = true;
  const motors = movers.slice(1).map((m) => (m && !m.why ? { Nm: m.Nm } : null)), limits = model.links.slice(1).map(({ link }) => link.def.limits ?? [-PI, PI]), under = floorOf(robot, model, legs, hands, motors, limits), f = under.facts;
  // For a rigid base the load can tip the whole machine before any motor gives.
  // Compare moments about each support edge in the same pose used for the arm.
  // Walking and balancing bodies can change support, so no fixed edge applies.
  if (loads && under.stands) for (const [arm, { tip, centre }] of loads) {
    const hull = under.base0;
    let limit = Infinity;
    for (let k = 0; k < hull.length; k++) {
      const a = hull[k], b = hull[(k + 1) % hull.length];
      const side = (p) => (b[0] - a[0]) * (p[1] - under.com0[1] - a[1]) - (b[1] - a[1]) * (p[0] - under.com0[0] - a[0]);
      if (side(tip) < 0) limit = min(limit, model.mass * max(0, side(centre)) / -side(tip));
    }
    if (limit < arm.lift) arm.tipsAt = limit;
  }
  const wheeled = legs.filter((l) => l.wheels?.some((w) => !away.has(w.id)) || l.wheels?.length), base = { n: there.length, legs: legs.length, ids: there.map((w) => w.id), driven: 0, top: 0, spin: 0, side: 0, carried: legs.length > 0 && !ends.rolls, says: f?.says ?? [] };
  if (f && there.length) {
    const kind = there.some((w) => w.track) ? 'tracks' : 'wheels', on = !legs.length ? kind : wheeled.length === legs.length ? 'feet on wheels' : `${kind} and legs`;
    const driven = f.what.filter((x) => x.drive && x.kind !== 'foot').length, [r0] = under.rolls, oneRing = under.rolls.length > 1 && r0.steer !== null && under.rolls.every((r) => r.steer === r0.steer);      // one slewing ring under the trunk steers nothing
    // on oil the sticks open valves: how fast the floor goes by with one fully open, and how far each driven rim goes in a turn, forwards
    const rims = under.rolls.filter((r) => r.motor).map((r) => ({ index: robot.links.find((l) => l.id === r.link)?.index, r: r.r * (r.way0[0] < 0 ? -1 : 1) })).filter((r) => r.index !== undefined).map((r) => ({ ...r, m: moverOf(robot, r.index) })), oil = rims.filter((r) => r.m?.D), full = oil.length ? oil.reduce((q, r) => q + (r.m.flow / r.m.D) * abs(r.r), 0) / oil.length : 0;
    return { ...base, rims: rims.map(({ index, r }) => ({ index, r })), full, on, driven, top: driven || legs.length ? f.top : 0, spin: f.onTheSpot ? f.spin * DEG : 0, side: oneRing ? 0 : f.side, push: f.push };
  }
  if (legs.length) {
    // The balance itself says how fast it steps (Mech: top, beat, cycle), asked here with nothing but the design
    const reach = min(...legs.map((l) => l.reach)), h = max(0.03, model.com[2] - ends.floor), groups = groupsOf(legs), dumb = [...new Set(legs.flatMap((l) => l.chain).filter((i) => movers[i] && !['torque', 'oil'].includes(movers[i].by) && !(movers[i].by === 'angle' && !movers[i].linear)))].map((i) => model.links[i].link.id), able = groups.length > 1 && !dumb.length;
    const thin = able && groups.some((g) => { const hull = hull2(legs.filter((l) => !g.includes(l)).flatMap((l) => l.corners.map((c) => [c[0], c[1]]))); return hull.length < 3 || inside(hull, [0, 1].map((a) => hull.reduce((q, p) => q + p[a] / hull.length, 0))) < 0.03 * reach; });
    const steps = Object.assign(Object.create(Mech.prototype), { model, legs: legs.map((l) => ({ ...l, wheel: l.wheel ?? null })), groups, reach, thin, w0: sqrt(GRAVITY / h), h0: h, crawls: legs.length >= 4 && !thin, swift: swiftOf(model, legs, (i) => movers[i]?.rate ?? 0, reach), paces: legs.length === 2 ? pacesOf(model, legs) : undefined }), beat = steps.beat(), top = able ? steps.top() : 0;
    // legs on oil step by another balance, which is far slower (OilMech), and it says so itself
    if (able && legs.every((l) => l.chain.some((i) => movers[i]?.by === 'oil'))) {
      const { top, ask, stride, beat, turns } = oilPace(legs, model.links);
      return { ...base, on: 'legs', n: legs.length, driven: legs.length, ids: legs.map((l) => l.name), top, steady: top, ask, spin: turns ? (0.22 / beat) * DEG : 0, side: top / 1.6, step: stride, beat, dumb };
    }
    const spin = !able ? 0 : (steps.crawls || steps.stool ? min(1.6, 0.6 / steps.cycle()) : 1.6) * DEG;
    // Eleven bodies on two legs, told a part of their top for 5 s: all that walk at all keep 0.7 of it up, at 0.8 two of ten turn aside and fall, at 1 four (S/r3/mechs/controls.md, part 8)
    return { ...base, on: 'legs', n: legs.length, driven: legs.length, ids: legs.map((l) => l.name), top, steady: steps.crawls || steps.stool ? top : 0.7 * top, spin, side: able ? steps.aside() : 0, step: steps.paces?.stride ?? 0.62 * reach, beat, dumb };
  }
  const moves = robot.design?.driver?.moves;
  if (moves && Object.keys(moves.forward ?? {}).length) return { ...base, on: 'its own gait', n: 0, driven: 1, ids: Object.keys(moves.forward), side: Object.keys(moves.side ?? {}).length ? 0.01 : 0, says: [] };
  if (f?.top > 0 && under.pullers.length) return { ...base, on: 'its arms', n: under.pullers.length, driven: under.pullers.length, ids: [], top: f.top, spin: f.spin * DEG };
  return { ...base, on: 'nothing', n: 0, ids: [] };
}

// ---- motors, senses, what is missing -------------------------------------------------------------

/** Everything that can be told by itself, by the maker's word. */
function motorsOf(robot, model, joints, body, dead) {
  const out = {}, put = (id, m) => { if (id && !out[id]) out[id] = { id, ...m }; }, js = Object.values(joints).flat();
  for (const link of robot.links) {
    if (!link.index || link.type !== 'spin' || link.wheel || link.track) continue;
    const m = moverOf(robot, link.index);
    if (!m) continue;
    const limb = Object.values(body.limbs).find((l) => l.links.at(-1) === robot.links[link.parent]?.id);
    put(link.id, { does: 'turns', drive: m.drive, rpm: link.topRpm || (m.rate * 30) / PI, edge: link.tipSpeed || 0, J: link.energy || 0, on: limb?.name ?? null, why: dead[m.drive] ?? null });
  }
  for (const d of robot.drives) if (d.works !== false && (d.type === 'latch' || (d.type === 'ram' && moverOf(robot, d.to)?.by === 'shot'))) put(d.id, { does: d.type === 'latch' ? 'lets go' : 'shoots', drive: d.id, link: robot.links[d.to]?.id, N: robot.items[d.from]?.spec?.N ?? null, why: dead[d.id] ?? null });
  for (const it of robot.items) if (it.kind === 'engine') put(it.id, { does: 'engine', drive: it.id, rpm: it.spec.maxRpm ?? it.spec.curve?.at(-1)?.[0] ?? 0, kW: it.spec.curve ? max(...it.spec.curve.map(([n, Nm]) => (n * Nm) / 9549)) : 0 });
  for (const j of js) if (j.drive && !['shot'].includes(j.by)) put(j.drive, { does: 'joint', joint: j.id, by: j.by, Nm: j.Nm, link: j.id, why: j.why });
  return out;
}

function sensesOf(robot, model, movers, body) {
  const out = [], all = Object.values(body.joints).flat(), tell = all.filter((j) => j.tells && !j.why), of = (f) => robot.items.filter(f);
  if (tell.length) out.push({ what: 'joints', n: tell.length, of: all.length, by: 'the drives of the joints' });
  const load = all.filter((j) => ['torque', 'oil'].includes(j.by));
  if (load.length) out.push({ what: 'load', n: load.length, by: load.some((j) => j.by === 'oil') ? 'oil pressure' : 'motor current' });
  const legs = Object.values(body.limbs).filter((l) => l.kind === 'foot');
  if (legs.length && legs.every((l) => l.joints.length)) out.push({ what: 'soles', n: legs.length, by: 'the load of the leg joints' });
  const gyro = of((i) => i.spec?.gyro || /gyro/.test(String(i.spec?.type ?? '')))[0];
  if (gyro) out.push({ what: 'lean', by: gyro.id });
  if (tell.length) out.push({ what: 'heat', n: tell.length, by: 'the drives' });
  if (of((i) => i.spec?.group === 'valve').length) out.push({ what: 'bar', by: 'the valve banks' });
  for (const i of of((x) => /^sensor/.test(String(x.spec?.type ?? '')) && !/gyro/.test(x.spec.type))) out.push({ what: String(i.spec.type).replace(/^sensor /, ''), id: i.id, by: i.id });
  return out;
}

function oilOf(robot) {
  const pumps = robot.items.filter((i) => i.spec?.group === 'pump' && i.kind !== 'oilmotor'), banks = robot.items.filter((i) => i.spec?.group === 'valve');
  if (!banks.length) return null;
  return { pumps: pumps.length, flow: pumps.reduce((s, p) => s + ((p.spec.ccm ?? 16) * min(p.spec.maxRpm ?? 3000, 3000)) / 1e3 * 0.95, 0), bar: min(...banks.map((b) => b.spec.bar ?? 200)), valves: banks.reduce((s, b) => s + (b.spec.ways ?? 1), 0) };
}

function lacksOf(robot, body, movers, model) {
  const out = [], all = Object.values(body.joints).flat();
  for (const j of all) if (j.by && !['shot'].includes(j.by)) { const item = robot.items.find((i) => i.id === j.mover.item), feed = robot.circuit?.feeds?.[item?.index]; if (feed && feed.ok === false) out.push(`${j.id}: ${item.id} is not wired to the end (${feed.missing ?? 'circuit open'}), it will not move.`); }
  for (const d of robot.drives) if (d.works === false && d.toItem === undefined && robot.links[d.to]) out.push(`${d.id} does not reach ${robot.links[d.to].id}, so ${robot.links[d.to].id} is not driven.`);
  const short = new Set(robot.drives.filter((d) => d.works === false && robot.links[d.to]).map((d) => robot.links[d.to].id)), loose = all.filter((j) => !j.by && !j.why && !short.has(j.id)).map((j) => j.id);
  if (loose.length) out.push(`Nothing turns ${loose.join(', ')}: ${loose.length > 1 ? 'they swing' : 'it swings'} freely or on a spring, no order reaches ${loose.length > 1 ? 'them' : 'it'}.`);
  for (const l of Object.values(body.limbs)) if (l.kind === 'hand' && !l.lost && l.reach && l.push === 0 && l.drives.some(Boolean) && !l.drives.every((d, k) => body.names === undefined && !d) && l.lift === 0) { const j = l.heavy?.reduce((a, b) => (b.Nm > a.Nm ? b : a)); if (j) out.push(`${l.name} cannot hold itself out: that takes ${j.Nm.toPrecision(2)} N m at ${j.id}.`); }
  void movers; void model;
  return [...out, ...body.ground.says];
}
