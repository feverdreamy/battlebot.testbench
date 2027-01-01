// A mech on the test bench. It has no pilot: whoever built it drives it live in the box (server/duel.js), in the language of drive/words.js.
// So it is driven here in the same language, from the same seat, and told the same way what came of it. Nothing of this knows any body.
//
//   runMech     the builder's program for some seconds: in front of a post as heavy as the machine, before the things of a scene, or at somebody
//   weaponMech  each hand straight ahead into the air, and what turns or is shot by itself
//   driveMech   ahead, back, sideways and round on the spot, and what the sheet says about it
//   sparMech    a fight up to the end, both by a program
//   flipMech    whether it gets up, from each side
//
// drive/brain.js initDrive() has to have run: its programs are in WebAssembly.
import { compile } from '../core/index.js';
import { OWN, POSES, SIDES, boxOf, brokenText, last, longOf, nearestThing, readPose, readScene, refuse, spread, strip, struck, timeline, using } from './bench.js';
import { geometry, propRobot } from './index.js';
import { scaleOf } from './scale.js';
import { syntax } from './drive/brain.js';
import { HOUSE } from './drive/house.js';
import { Seat, seats } from './drive/seat.js';
import { Watch } from './drive/watch.js';
import { learnWays } from './mech/learn.js';

const { abs, cos, hypot, max, min, round, sin, PI } = Math;
const DEG = PI / 180, LEAST = 0.45;                        // m between the two at the start, at the least
const clamp = (x, lo, hi) => min(hi, max(lo, x)), wrap = (d) => ((d + 180) % 360 + 360) % 360 - 180;
const m2 = (x) => abs(x) < 0.005 ? '0.00' : x.toFixed(2), s1 = (x) => x.toFixed(1);

export const isMech = (robot) => !!robot.design?.mech;

/** Something to walk up to and to strike: a post of steel tube and sand, as heavy as the machine and about as high as its shoulders. */
function postFor(robot, high) {
  const h = max(120, 1000 * high), w = 0.42 * h, { Manifold } = geometry.wasm();
  const post = Manifold.cylinder(h, 0.15 * h, 0.15 * h, 28).add(Manifold.cylinder(0.05 * h, w / 2, w / 2, 28));
  return propRobot({ id: 'post', solid: post, material: 'steel-mild', mass: Number(robot.mass.toPrecision(2)), colour: '#c9a24a' });
}

/** The words ask for somebody. Where only a thing stands, a figure of the machine's own build is drawn over it: 'foe.chest' lies in the thing, and nothing else of the figure is there. */
function figureOn(seat, thing, name) {
  const { x, y, facing, p, ...rest } = seat.helm.sense(), at = [...thing.frame.com], turn = PI - facing * DEG, [c, s] = [cos(turn), sin(turn)];
  return {
    helm: seat.helm, whole: seat.whole, lost: new Map(), now: null, lying: false, machine: { robot: { name, mass: thing.robot.mass } },
    open() {
      const { com, vel } = thing.frame, out = {};
      for (const n in p) { const [px, py, pz] = p[n], dx = px - x, dy = py - y; out[n] = [com[0] + c * dx - s * dy, com[1] + s * dx + c * dy, pz + com[2] - at[2], ...vel]; }
      const down = thing.up() < 0.5;
      return { ...rest, p: out, x: com[0], y: com[1], facing: 180, heading: 180, down, stance: down ? 'down' : 'standing', vx: vel[0], vy: vel[1], speed: hypot(vel[0], vel[1]), spin: 0, hurt: 0, links: {} };
    },
  };
}

/** A rig with somebody at the levers. how: { other, things, places, seconds, referee, seed, watch }; f(rig, seat, watch of the fight, the thing in front) */
function driven(robot, { things = [], pose = null, ...how }, f) {
  learnWays(robot, { only: true });                      // whoever falls is told whether it was his build
  return using(robot, { brain: null, props: things, ...how }, (rig) => {
    const { bout } = rig, thing = bout.props[0];
    let pilots;
    if (how.other) pilots = seats(bout, { seed: how.seed ?? 1 });
    else {
      const seat = new Seat(bout, 0, { seed: how.seed ?? 1 }), foe = thing ?? { frame: { com: [2 * longOf(robot), 0, 0], vel: [0, 0, 0] }, up: () => 1, robot };
      seat.meet(figureOn(seat, foe, thing?.robot.name ?? 'nobody'));
      pilots = [seat, seat.foe];
    }
    const seen = new Watch(bout, pilots);
    if (pose) rig.lay(POSES[pose], how.places?.[0]?.x ?? 0);
    const step = rig.bout.onEvent;
    bout.onEvent = (e) => { step(e); seen.hear(e); };
    try { return f(rig, pilots, seen); } finally { for (const p of pilots) p.dispose?.(); }
  });
}

const place = (rig) => { const { mech } = rig.bout.mechs[0] ?? {}, { com } = rig.me.frame; return { x: com[0], y: com[1], yaw: (mech?.yaw ?? rig.me.heading()) / DEG }; };
/** Between the first moment and now, as it looked then: ahead, to its left, degrees turned */
const from = (a, b) => { const [c, s] = [cos(a.yaw * DEG), sin(a.yaw * DEG)], dx = b.x - a.x, dy = b.y - a.y; return { ahead: c * dx + s * dy, left: -s * dx + c * dy, turned: wrap(b.yaw - a.yaw) }; };
const upText = (seat, rig) => (seat.lying || rig.me.up() < 0.5 ? 'on the floor' : 'upright');

/** How close each hand comes to the chest it strikes at, and on which side it passes: who lands nothing has to know by how much and which way. */
function passes(rig, seat) {
  const limbs = Object.values(rig.bout.mechs[0]?.body?.limbs ?? {}).filter((l) => l.kind === 'hand'), best = { d: Infinity };
  return {
    look() {
      const at = seat.foe?.open().p.chest, { p, facing } = seat.helm.sense(), [c, s] = [cos(facing * DEG), sin(facing * DEG)];
      for (const { name } of at ? limbs : []) {
        if (!p[name]) continue;
        const [dx, dy, dz] = [0, 1, 2].map((k) => p[name][k] - at[k]), d = hypot(dx, dy, dz);
        if (d < best.d) Object.assign(best, { d, name, ahead: c * dx + s * dy, left: -s * dx + c * dy, up: dz });
      }
    },
    say() {
      if (!(best.d < Infinity)) return [];
      const off = [[best.left, 'to its left', 'to its right'], [best.up, 'above it', 'below it'], [best.ahead, 'behind it', 'short of it']].filter(([x]) => abs(x) > 0.03).sort((a, b) => abs(b[0]) - abs(a[0])).map(([x, more, less]) => `${m2(abs(x))} m ${x > 0 ? more : less}`);
      return [`Closest to the middle of 'foe.chest' came ${best.name}: ${off.length ? off.join(', ') : 'right on it'}, seen from you.`];
    },
  };
}

// =============================================================================================

export function runMech(robot, { watch, against, limits, seconds, code, scene, pose, seed = 1 }, name = 'RUN') {
  const span = clamp(Number(seconds) || 8, 1, 30), side = readPose(pose), text = code ?? robot.design.driver?.words ?? HOUSE;
  if (side?.error) return refuse(side.error);
  const wrong = syntax(text);
  if (wrong) return refuse(`The program does not start: ${wrong}${/\btick\s*\(/.test(text) ? '\nIt looks like a program for a battle bot. A mech is driven in the language of the box, manual {"topic": "mech"}.' : ''}`);
  let things;
  try { things = readScene(scene); } catch (error) { return refuse(`The scene: ${error.message}`); }
  const other = against ? (against.joints ? against : compile(against, { limits })) : null, half = robot.size[0] / 2000;
  const gap = max(LEAST, 0.5 * scaleOf(robot.mass).L), alone = !other && !things.length, post = alone ? postFor(robot, max(0.12, 0.8 * robot.size[2] / 1000)) : null;
  const wide = post ? 0.21 * max(0.12, 0.8 * robot.size[2] / 1000) : 0, far = other ? half + gap + other.size[0] / 2000 : 0;
  if (post) things = [{ robot: post, x: half + gap + wide, y: 0, z: 0.0005, heading: 0 }];
  const places = other ? [{ x: -far / 2, y: 0, heading: 0 }, { x: far / 2, y: 0, heading: PI }] : [{ x: 0, y: 0, heading: 0 }];
  return driven(robot, { other, things, places, pose: side, seconds: span, seed, watch }, (rig, [seat, foe], seen) => {
    const start = place(rig), was = rig.bout.props.map((p) => [...p.frame.com]), log = [];
    let next = 0, nearest = Infinity;
    const hands = passes(rig, seat);
    seat.start(text, span);
    if (other) foe.start(other.design.driver?.words ?? HOUSE, span);
    rig.run(span, () => {
      seen.look(); hands.look();
      if (!other && seat.now) nearest = min(nearest, nearestThing(rig, seat.now.me)?.gap ?? Infinity);
      if (rig.t >= next) { rig.shoot(); next += span / 5; }
      return !!rig.bout.watch.broken;
    });
    if (!other) seen.nearest[0] = nearest;
    rig.shoot();
    if (rig.bout.watch.broken) return refuse(`The game itself broke in it after ${s1(rig.t)} s (${rig.bout.watch.broken.why}). That says nothing about your machine or your program.`);
    const went = from(start, place(rig)), lines = seen.report(0).split('\n').filter((l) => other || !/^They landed nothing/.test(l));
    for (const [k, p] of rig.bout.props.entries()) {
      const { robot: r, frame: { com } } = p, moved = hypot(com[0] - was[k][0], com[1] - was[k][1]);
      if (!things[k] || things[k].fixed) continue;
      log.push(`The ${r.name === 'post' ? 'post' : `thing ${r.name}`} ${p.up() < 0.5 ? 'lies there' : 'stands'}, ${m2(moved)} m from where it stood.`);
    }
    const numbers = { seconds: rig.t, ahead: went.ahead, left: went.left, turned: went.turned, down: seat.lying, ...seen.numbers(0) };
    return {
      ok: !seat.fell, numbers, frames: rig.frames, picture: other ? undefined : strip(rig, rig.bout.props.map((p) => p.robot)),
      text: [
        `${name}, ${s1(rig.t)} s, driven as in the box${code ? ', by your program' : robot.design.driver?.words ? ', by the program you gave it at the driver station' : ', by a simple program: up to them, and at them with each hand in turn. "code" takes one of your own'}.`,
        other ? `Against ${other.name}, ${m2(gap)} m apart at the start.` : post ? `In front of it, ${m2(gap)} m from its edge, stood a post of ${Number(robot.mass.toPrecision(2))} kg and ${m2(0.8 * robot.size[2] / 1000)} m, as heavy as itself. foe is a figure of your own build over the post: strike at 'foe.chest'.` : 'foe is a figure of your own build over the first thing of the scene.',
        ...(side ? [`It was put down on ${SIDES[side]}.`] : []), '', ...lines, ...(lines.some((l) => /^You landed nothing/.test(l)) ? hands.say() : []),
        `At the end: ${m2(abs(went.ahead))} m ${went.ahead < -0.005 ? 'behind' : 'ahead of'} where it began, ${m2(abs(went.left))} m to the ${went.left < 0 ? 'right' : 'left'}, turned by ${round(went.turned)} degrees, ${upText(seat, rig)}.`, ...log,
        ...brokenText(rig), '', 'What happened:', ...timeline(rig.events, [robot.name, other?.name ?? 'the post'], 20, scaleOf(robot.mass).J),
      ].join('\n'),
    };
  });
}

/** Each hand by itself, straight ahead at the height of its shoulder as far as it goes, and home again. Then what turns or is shot. */
export function weaponMech(robot, { watch }) {
  const rows = [], numbers = {}, frames = [];
  let hands = null;
  const one = (name) => driven(robot, { places: [{ x: 0, y: 0, heading: 0 }], seconds: 4, watch }, (rig, [seat], seen) => {
    const { body } = rig.bout.mechs[0], limb = body.limbs[name];
    hands ??= Object.values(body.limbs).filter((l) => l.kind === 'hand' && !l.lost).map((l) => l.name);
    if (!limb) return;
    const where = () => { const { x, y, facing, p } = seat.helm.sense(), [c, s] = [cos(facing * DEG), sin(facing * DEG)], [px, py, pz, vx = 0, vy = 0, vz = 0] = p[name]; return { out: c * (px - x) + s * (py - y), up: pz, v: hypot(vx, vy, vz) }; };
    rig.run(0.6, () => { seen.look(); }); rig.shoot();
    const at = [0.92 * limb.reach + limb.root[0], limb.root[1], limb.root[2]], put = (place, seconds, how = '') => `await to(${seconds}, { ${name}: { at: [${place.map((x) => x.toFixed(3))}] } }${how})`;
    // One that already stands with its arm stretched out has nowhere left to go: it is drawn back first
    const drawn = where().out > 0.8 * at[0];
    if (drawn) { seat.start(`${put([0.45 * limb.reach + limb.root[0], at[1], at[2]], 0.5)};`, 1.3); rig.run(0.7, () => { seen.look(); }); }
    const t0 = rig.t, home = where();
    let far = 0, took = 0, fast = 0, amps = 0;
    seat.start(`${put(at, 0.35, ", 'strike'")}; await relax(0.4);`, t0 + 2.4);
    rig.run(1.6, () => {
      seen.look();
      const is = where(), out = is.out - home.out;
      if (out > far + 0.003) { far = out; took = rig.t - t0; }
      if (out > 0.5 * far) fast = max(fast, is.v);
      amps = max(amps, rig.power.gauges().amps);
      if (rig.frames.length < 2 && rig.t - t0 > 0.3) rig.shoot();
    });
    const end = limb.end?.what, dead = far < 0.05 * limb.reach;
    numbers[name] = { ahead: Number(far.toFixed(2)), seconds: Number(took.toFixed(2)), speed: Number(fast.toFixed(1)), amps: round(amps), fell: seat.lying };
    rows.push(`${name}${end ? ` (${end})` : ''}: ${dead ? 'it does not get ahead. Test power says which joint does not move.' : `${m2(far)} m further ahead in ${took.toFixed(2)} s, up to ${s1(fast)} m/s, ${round(amps)} A at the most${drawn ? ', drawn back first' : ''}.`} ${seat.lying ? 'It falls over it.' : 'It stays upright.'}`);
    frames.push(...rig.frames);
  });
  one(null);
  for (const name of hands ?? []) if (!watch.cut) one(name);
  const others = watch.cut ? [] : struck(robot, watch);
  for (const { id, numbers: n } of others) numbers[id] = n;
  if (!rows.length && !others.length) return { ok: false, text: 'Nothing here strikes: no driven limb apart from what stands on the floor, nothing that turns, nothing that is shot. It can still push and ram, see test "hit".', numbers, frames };
  return {
    ok: Object.entries(numbers).every(([, n]) => !n.fell) && others.every((o) => o.ok), numbers, frames: frames.length ? spread(frames, 6) : others[0].frames,
    text: [...(rows.length ? ['WEAPON, each hand straight ahead at the height of its shoulder, into the air:', ...rows, 'What a blow does when it lands is test "hit".'] : []), ...others.map((o) => `\n${o.text}`)].join('\n'),
  };
}

/** What it does at its strike: the same thing without a word about it. */
export const hitMech = (robot, options) => runMech(robot, { ...options, seconds: options.seconds ?? 10 }, 'HIT');

// ---------------------------------------------------------------------------------------------

export function driveMech(robot, { watch }) {
  const rows = [], numbers = {}, frames = [], load = { amps: 0, volts: Infinity, temp: 0, id: '' };
  let whole = null;
  // Each way has the whole box: it starts at one wall and has arrived before it runs into the other.
  const room = max(0.4, boxOf(robot) / 2 - longOf(robot)), far = { ahead: [-room, 0], back: [room, 0], left: [0, -room] };
  const leg = (key, say, order, seconds, asked, got) => {
    if (watch.cut) return;
    const [x, y] = far[key] ?? [0, 0];
    driven(robot, { places: [{ x, y, heading: 0 }], seconds: seconds + 2, watch }, (rig, [seat], seen) => {
      whole ??= seat.whole;
      const v = order(seat.whole.ground);
      if (!v) return;
      rig.run(0.6, () => { seen.look(); });
      rig.shoot();
      const start = place(rig), t0 = rig.t;
      let turned = 0, was = start.yaw, fell = null;
      seat.start(`drive(${v.map((x) => Number(x.toFixed(3))).join(', ')}); await wait(${seconds}); stop(); await wait(1);`, t0 + seconds + 1);
      rig.run(seconds, () => {
        const g = rig.power.gauges();
        load.amps = max(load.amps, g.amps); load.volts = min(load.volts, g.volts);
        seen.look(); const { yaw } = place(rig); turned += wrap(yaw - was); was = yaw; if (seat.lying) fell ??= rig.t - t0;
        const now = place(rig); return !!far[key] && max(abs(now.x), abs(now.y)) > room + 0.02 && hypot(now.x - start.x, now.y - start.y) > room;
      });
      for (const m of rig.power.probe().motors) if (m.temp > load.temp) Object.assign(load, { temp: m.temp, id: m.id });
      rig.shoot();
      const went = { ...from(start, place(rig)), turned }, took = max(rig.t - t0, 0.1), want = asked(v, took), is = got(went);
      const side = abs(key === 'left' || key === 'right' ? went.ahead : went.left);
      numbers[key] = { asked: want, got: is, seconds: took, fell, ...(key === 'turn' ? {} : { speed: is / took }) };
      rows.push(`${say.padEnd(16)} ${key === 'turn' ? `${round(is)} of ${round(want)} degrees in ${s1(took)} s, ${round(is / took)} a second` : `${m2(is)} of ${m2(want)} m in ${s1(took)} s, ${m2(is / took)} m/s${side > 0.15 ? `, and ${m2(side)} m off its line` : ''}`}${fell === null ? '' : `. IT FELL after ${s1(fell)} s: ${rig.bout.mechs[0].why?.text ?? 'nobody knows why'}`}${seat.refused.length ? `. Its body answered: ${seat.refused[0]}` : ''}`);
      frames.push(...rig.frames.slice(key === 'ahead' ? 0 : -1));
    });
  };
  const top = (g) => g.steady ?? g.top ?? 0;                    // as fast as it goes without a fall, says its sheet
  leg('ahead', 'ahead', (g) => top(g) > 0 && [top(g), 0, 0], 4, ([v], s) => v * s, (w) => w.ahead);
  leg('back', 'back', (g) => top(g) > 0 && [-top(g) / 2, 0, 0], 3, ([v], s) => -v * s, (w) => -w.ahead);
  leg('left', 'to the left', (g) => top(g) > 0 && g.carried && [0, top(g) / 2, 0], 3, ([, v], s) => v * s, (w) => w.left);
  leg('turn', 'on the spot', (g) => g.spin > 0 && [0, 0, g.spin], 4, ([, , w], s) => w * s, (w) => w.turned);
  if (!rows.length) return { ok: false, text: `Nothing on this machine carries it from one place to another: ${whole?.words.walk?.not ?? 'no foot, wheel or track is driven'}. inspect says at the end what its body can do.`, numbers, frames };
  const worst = Object.entries(numbers).filter(([, n]) => n.fell !== null), current = load.amps > 0 && load.volts < Infinity ? [`At most ${round(load.amps)} A, and ${s1(load.volts)} V left then.${load.id ? ` Warmest motor: ${load.id}, ${round(25 + 130 * load.temp)} °C (it burns at 155).` : ''}`] : [], slow = numbers.ahead && numbers.ahead.got < 0.5 * numbers.ahead.asked;
  return {
    ok: !worst.length && !!numbers.ahead && !slow, numbers, frames,
    text: [`DRIVE, on the floor of the box, driven as in the box: drive(forward, left, turn) at the most its sheet names. It stands on ${whole.ground.on}.`, ...rows, ...current, ...(whole.ground.spin > 0 ? [] : ['It cannot turn on the spot: see its words at the end of inspect.']),
      ...(slow && !worst.length ? ['It gets less than half as far as its sheet says: something slips, drags or is too weak. look at the film, and at the amps in test power.'] : [])].join('\n'),
  };
}

// ---------------------------------------------------------------------------------------------

export function sparMech(robot, { watch, against, limits, seconds, code, seed = 1, repeat = 1 }) {
  if (!against) return refuse('Sparring needs a partner: against.');
  const other = against.joints ? against : compile(against, { limits }), span = clamp(Number(seconds) || 30, 5, 60), text = code ?? robot.design.driver?.words ?? HOUSE, wrong = syntax(text);
  if (wrong) return refuse(`The program does not start: ${wrong}`);
  return driven(robot, { other, places: OWN, seconds: span, referee: true, seed: Number(seed) || 1, watch }, (rig, pilots, seen) => {
    const { bout } = rig;
    let next = 0;
    pilots[0].start(text, span);
    pilots[1].start(other.design.driver?.words ?? HOUSE, span);
    rig.run(span, () => { seen.look(); if (rig.t >= next) { rig.shoot(); next += span / 5; } return bout.judge.over || !!bout.watch.broken; });
    rig.shoot();
    if (bout.watch.broken) return refuse(`The game itself broke in it after ${s1(rig.t)} s (${bout.watch.broken.why}). That says nothing about your machine or your program.`);
    const verdict = bout.judge.result();
    return {
      text: [
        `SPAR against ${other.name}, up to ${round(span)} s, both driven by a program${code ? ': yours is the one you sent' : robot.design.driver?.words ? ': yours is the one you gave it at the driver station' : ', a simple one: up to them, and at them with each hand in turn. "code" takes one of your own'}. ${verdict.say}`,
        '', verdict.report[0], '', 'As you are told it in the box:', seen.report(0), '', 'How it went:', ...timeline(rig.events, [robot.name, other.name], 26, scaleOf(min(robot.mass, other.mass)).J),
        ...(Number(repeat) > 1 ? ['', 'One fight at a time for a mech: "repeat" was left out. Another seed is another fight.'] : []),
      ].join('\n'),
      numbers: { won: verdict.winner === 0, winner: verdict.winner, how: verdict.how, seconds: verdict.t, score: verdict.score, hits: verdict.stats.map((s) => s.hits), dealtJ: verdict.stats.map((s) => s.dealtJ) },
      frames: spread(rig.frames, 6), picture: strip(rig, []), report: verdict.report[0].split('\n'),
    };
  });
}

// ---------------------------------------------------------------------------------------------

const LIES = { back: 'back', left: 'left', right: 'right', nose: 'front' };

export function flipMech(robot, { watch, seconds }) {
  const span = clamp(Number(seconds) || 10, 3, 20), rows = [], numbers = {}, frames = [];
  learnWays(robot);                                      // in the box it knows the ways up that its mechanics have, so it does here
  for (const [side, word] of Object.entries(LIES)) {
    if (watch.cut) break;
    driven(robot, { pose: side, places: [{ x: 0, y: 0, heading: 0 }], seconds: span, watch }, (rig, [seat], seen) => {
      seat.start(null, 0);
      let since = null, moved = 0;                         // what lies there and does not stir for 3 s will not either
      rig.run(0.3); rig.shoot();
      rig.run(span, () => { seen.look(); since = !seat.lying && rig.me.up() > 0.8 ? since ?? rig.t : null; if (rig.speed() > 0.02 || rig.bout.mechs[0].mech?.mode === 'rise') moved = rig.t; return since !== null ? rig.t - since > 1 : rig.t - moved > 3; });
      rig.shoot();
      numbers[word] = since === null ? null : Number(since.toFixed(1));
      rows.push(`On ${SIDES[side]}: ${since === null ? `it lies there after ${s1(rig.t)} s: ${rig.bout.mechs[0].why?.stays ?? (rise[word] ? 'neither its poses for that side nor what it has learned get it up' : 'we found no way for it from there')}.` : `up again after ${s1(since)} s.`}`);
      if (side === 'back') frames.push(...rig.frames);
      else frames.push(last(rig.frames));
    });
  }
  const up = Object.values(numbers).filter((x) => x !== null).length;
  return {
    ok: up > 0, numbers, frames,
    text: ['FLIP: put down four ways, nobody drives, its own balance is at work.', ...rows, up === rows.length ? 'However it lands, it gets up.' : 'A mech that lies there is counted out, ten numbers. It learns to get up by practising at the bench; where we found no way there may still be one: your own poses go into its field mech, manual {"topic": "whole"}, GETTING UP. What helps most is a hand or a foot that reaches the floor beside the body, or a low weight.'].join('\n'),
  };
}
