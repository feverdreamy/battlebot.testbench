// What an agent is told about its mech before the fight: does it stand, does it step, how hard may it be pushed, which joint is too weak.
// Worked out from the compiled design by statics alone, without a fight and without the physics engine.

import { GRAVITY, add, sub, mul, matVec, normalize } from '../world.js';
import { Model } from './model.js';
import { anatomy, pose, place, reachFor } from './anatomy.js';
import { Ground } from './ground.js';                                                          // ground:
import { oilPace } from './oil.js';
import { moverOf } from './controls/body.js';
import { pacesOf } from './index.js';
import { sayWays } from './ways.js';

const { abs, max, min, sqrt, hypot, exp } = Math;
const r2 = (x) => Number(x.toPrecision(2));

/** The compiled robot with the face of a Machine at rest, as far as model.js looks at it. */
export function atRest(robot) {
  const flat = (m) => (Array.isArray(m[0]) ? [...m[0], ...m[1], ...m[2]] : Array.from(m)), links = robot.links.map((def) => ({ def, index: def.index, id: def.id, type: def.type, at: def.at, axis: normalize(def.axis ?? [0, 1, 0]), items: [], loose: false }));
  const busy = new Set(robot.links.map((d) => d.parent));
  for (const l of links) { l.parent = links[l.def.parent] ?? null; l.virtual = l.def.type === 'spin' && !l.def.real && !busy.has(l.index); l.joint = l.parent && !l.virtual ? {} : null; }
  const parts = new Map(links.map((l) => [l, []]));
  for (const def of robot.items) {
    const l = links[def.link] ?? links[0], own = l.virtual ? l.parent : l, item = { def, hulls: (def.hulls ?? []).map((h) => ({ points: h })), off: false };
    l.items.push(item); parts.get(own).push(def);
  }
  for (const l of links) {
    if (l.virtual) continue;
    const list = parts.get(l), m = max(1e-6, list.reduce((s, i) => s + i.mass, 0)), com = mul(list.reduce((s, i) => add(s, mul(i.com, i.mass / 1000)), [0, 0, 0]), 1 / m);
    l.body = { link: l, mass: m, com, comLocal: com, pos: [0, 0, 0], rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], vel: [0, 0, 0], ang: [0, 0, 0], inertia: list.length ? flat(list[0].inertia).map(() => 0) : new Array(9).fill(0), spins: [], toWorld: (p) => p, dirToWorld: (d) => d };
    for (const it of l.items) it.body = l.body;
  }
  for (const l of links) if (l.virtual) { l.body = l.parent.body; for (const it of l.items) it.body = l.body; l.spin = { link: l, body: l.body, at: l.at, axis: l.axis, own: 0, inertia: 0, w: 0, rate: 0, worldAxis: l.axis }; if (l.def.wheel) l.body.spins.push(l.spin); }       // ground: l.spin
  return { links, robot, build: 0, q: new Float64Array(links.length), w: new Float64Array(links.length) };
}

/** Puts the bodies where joint angles q have them, with the trunk at `lift` and turned by nothing. */
function bend(model, q) {
  pose(model, q).forEach((P, i) => { const { body } = model.links[i]; body.rot = P.R; body.pos = P.d; body.com = place(P, body.comLocal); body.toWorld = (p) => place(P, p); body.dirToWorld = (d) => matVec(P.R, d); });
  q.forEach((x, i) => { model.machine.q[model.links[i + 1].link.index] = x; });
  return model.read();
}

/** A ram or an oil motor holds what its relief valve lets it, for as long as one likes: a shut valve carries without a pump. */
function onOil(robot, link) { const m = moverOf(robot, link); return m?.by === 'oil' ? { id: m.item, Nm: m.Nm, long: m.Nm, torque: true, oil: true } : null; }

export function mechCard(robot) {
  const says = [], machine = atRest(robot), model = new Model(machine).read(), { legs, hands, ground } = anatomy(model), n = model.n;
  const motor = model.links.slice(1).map(({ link }) => { const d = robot.drives.find((x) => x.to === link.index && x.type === 'servo'), i = d && robot.items[d.from]; return i ? { id: i.id, Nm: i.spec?.Nm ?? 0, long: i.spec?.contNm ?? (i.spec?.Nm ?? 0) / 3, torque: !!i.spec?.torque } : onOil(robot, link.index); });
  const brain = robot.items.find((i) => i.kind === 'receiver' && i.spec?.gyro), limits = model.links.slice(1).map(({ link }) => link.def.limits ?? [-1e3, 1e3]), name = (i) => model.links[i + 1].link.id;
  const card = { stands: false, steps: false, takes: { front: 0, side: 0 }, up: ['front', 'back'].filter((way) => robot.design?.mech?.rise?.[way] || robot.learned?.sides[way]), legs: legs.length, hands: hands.map((h) => h.name), says };
  // ground: what stands on anything but feet alone is judged by what ground.js finds
  const under = groundOf(robot, model, legs, hands, motor, limits);
  if (under.rules && !under.carried) return groundCard(card, under, brain, robot);
  if (!legs.length) { says.push('No leg reaches the floor: nothing to stand on.'); return card; }
  if (!brain) says.push('No body computer with a gyro (body-computer-32) in the trunk: nothing tells the joints when it tips. It will lie down at the bell.');
  const dumb = motor.map((m, i) => (!m || !m.torque ? name(i) : null)).filter((x) => x && legs.some((l) => l.chain.some((c) => name(c - 1) === x)));
  if (dumb.length) says.push(`${dumb.join(', ')}: a leg joint without a joint drive that takes a torque. A hobby servo only knows angles, and a leg on those falls over at the first push.`);

  // Weight over the soles of `on`, trunk as low as the stance needs. Returns shares of the torque each joint gives.
  const stand = (on) => {
    let q = new Float64Array(n), shift = [0, 0], miss = 0, drop = 0;
    for (const l of on) { const f = hypot(l.hip[0] - l.ankle[0], l.hip[1] - l.ankle[1]), s = l.hip[2] - l.ankle[2], most = 0.965 * l.reach; if (hypot(f, s) > most) drop = max(drop, s - sqrt(max(0.01 * most * most, most * most - f * f))); }
    for (let k = 0; k < 4; k++) {
      ({ q, miss } = reachFor(model, k ? q : new Float64Array(n), on.map((l) => ({ piece: l.piece, p: l.home, to: [l.home[0] + shift[0], l.home[1] + shift[1], ground + drop], flat: l.corners.length > 2 })), { limits }));
      bend(model, q);
      const feet = mul(on.reduce((s, l) => add(s, l.home), [0, 0, 0]), 1 / on.length);
      shift = [model.com[0] - feet[0], model.com[1] - feet[1]];
    }
    model.dynamics();
    const heavier = robot.mass / model.mass, J = new Float64Array(3 * model.nv), tau = new Float64Array(n);
    for (let i = 0; i < n; i++) tau[i] = model.h[6 + i] * heavier;
    for (const l of on) { model.point(l.piece, [model.com[0], model.com[1], ground + drop], J, 0); if (on.length > 1) model.point(l.piece, model.links[l.piece].body.toWorld(l.home), J, 0); for (let i = 0; i < n; i++) tau[i] -= (J[2 * model.nv + 6 + i] * robot.mass * GRAVITY) / on.length; }
    const share = Array.from(tau, (t, i) => (motor[i]?.Nm ? abs(t) / motor[i].Nm : abs(t) > 0.3 ? Infinity : 0)), long = Array.from(tau, (t, i) => (motor[i]?.long ? abs(t) / motor[i].long : 0));
    return { q, miss, tau, share, long, h: model.com[2] - ground - drop };
  };
  const both = stand(legs), one = legs.length === 2 ? legs.map((l) => stand([l])) : legs.length > 2 ? [stand(legs.filter((_, i) => i % 2 === 0))] : [both], m = robot.mass, w = sqrt(GRAVITY / both.h);
  const worst = (r, what) => r[what].reduce((b, x, i) => (x > r[what][b] ? i : b), 0);
  if (both.miss > 0.01) says.push(`Its soles cannot be brought flat under its weight: ${Math.round(both.miss * 1000)} mm short. The hips, knees or ankles do not turn far enough that way, or the legs have too few joints.`);
  { const i = worst(both, 'share'); if (both.share[i] > 0.9) says.push(`Too heavy for its legs: just standing asks ${r2(abs(both.tau[i]))} N m of ${name(i)}, and its drive gives ${motor[i]?.Nm ?? 0}.`); }
  { const i = worst(both, 'long'); if (both.long[i] > 1) says.push(`${name(i)} holds ${r2(abs(both.tau[i]))} N m while it only stands; its drive bears ${r2(motor[i].long)} for long. It will get hot and weak within the fight.`); }
  card.stands = both.miss < 0.01 && max(...both.share) < 0.9 && !!brain && !dumb.length;
  if (under.rules) {                                                                              // ground: legs with wheels at their ends: they hold as legs, it moves as a cart
    const holds = card.stands, i = worst(both, 'share');
    groundCard(card, under, true, robot);
    card.stands &&= holds;
    card.standing = { joint: name(i), share: r2(both.share[i]) };
    return card;
  }
  let tight = 0, joint = 0;
  for (const r of one) { const i = worst(r, 'share'); if (r.share[i] > tight) { tight = r.share[i]; joint = i; } }
  const lame = legs.length > 2 ? 'half of its legs' : 'leg', percent = tight === Infinity ? 'a drive' : `${Math.round(100 * tight)} % of what its drive gives`;
  if (tight > 1.3) says.push(`On one ${lame} ${name(joint)} needs ${percent}: it cannot lift a foot, so it cannot walk or catch itself. A stronger drive there, less weight, or a straighter leg.`);
  else if (tight > 0.75) says.push(`On one ${lame} ${name(joint)} needs ${percent}: it walks only from one step into the next, cannot stay on one foot, and has little left to catch a push with.`);
  const across = legs.map((l) => new Set(l.chain.map((i) => [0, 1, 2].reduce((b, a) => (abs(model.links[i].axis[a]) > abs(model.links[i].axis[b]) ? a : b), 0))));
  if (across.some((s) => !s.has(0)) && legs.length < 3) says.push('A leg without a joint about x (sideways): it cannot shift its weight from one foot to the other. Add one at the hip.');
  // joints that are there but jammed: what sweeps against what decides the range, not what the drawing wishes
  const range = (l, a) => l.chain.reduce((s, i) => { const L = limits[i - 1]; return abs(model.links[i].axis[a]) > 0.7 ? s + min(L[1] - L[0], 6.3) : s; }, 0) * 57.3;
  for (const [a, least, why] of [[0, 16, 'it cannot shift its weight sideways or step wide'], [2, 12, 'it turns only by shuffling, or not at all']]) {
    const tightest = legs.filter((l) => !l.wheel || a === 0).map((l) => [range(l, a), l]).sort((x, y) => x[0] - y[0])[0];
    if (tightest && across[legs.indexOf(tightest[1])].has(a) && tightest[0] < least) says.push(`${tightest[1].name}: only ${Math.round(tightest[0])} degrees of play about ${'xyz'[a]} before something touches: ${why}. Make room around that joint.`);
  }
  for (const l of legs) if (l.wheel && !across[legs.indexOf(l)].has(2)) { says.push(`Wheels that no joint can steer (no joint about z above ${l.wheel.link.id ?? 'them'}): it rolls straight on but does not turn.`); break; }
  for (const d of robot.drives) { const on = robot.items[d.from]?.link, to = robot.links[d.to]; if (d.type === 'direct' && to?.wheel && on !== undefined && to.parent !== on) says.push(`${to.id} hangs on ${robot.links[to.parent]?.id}, but the motor that drives it sits on ${robot.links[on]?.id}: give the wheel "link": "${robot.links[on]?.id}".`); }
  if (legs.length === 2 && legs.every((l) => l.corners.length < 3)) { card.stands = card.steps = false; says.push('Two feet without a sole: it stands on a line, trips about to stay up and goes down at the first push from the side. Give it soles or a third leg.'); }
  // three and more legs stand round the body and need no front: each has to lift its foot, and to set it down somewhere else with a joint that turns another way
  const lifts = (l) => l.chain.some((i) => { const a = model.links[i].axis; return hypot(a[0], a[1]) > 0.7 && l.chain.some((k) => { const b = model.links[k].axis; return abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) < 0.9; }); });
  const frees = legs.length > 2 ? legs.every(lifts) : across.every((s) => s.has(0) && s.has(1));
  if (legs.length > 2 ? !frees : across.some((s) => !s.has(1))) says.push(legs.length > 2 ? 'A leg whose joints all turn the same way, or none that lifts it: its foot cannot be set down somewhere else.' : 'A leg without joints about y: it cannot swing forwards or bend.');
  card.steps = card.stands && tight < 1.3 && legs.length > 1 && frees;

  // how far the capture point may travel to the edge of the soles, and one step further
  const xs = legs.flatMap((l) => l.corners.map((c) => c[0])), ys = legs.flatMap((l) => l.corners.map((c) => c[1])), front = (max(...xs) - min(...xs)) / 2, side = (max(...ys) - min(...ys)) / 2;
  const reach = min(...legs.map((l) => l.reach)), T = min(0.6, max(0.22, 1.55 / w)), further = card.steps && legs.length < 3 ? 0.62 * reach * exp(-w * (T - 0.06)) * 1.6 : 0;
  // measured on four builds of 18 to 67 kg: all bear 0.6 m/s from the front and 0.5 from the side; at 0.7 most fall, at 0.9 all
  card.takes = { front: r2(m * min(0.65, 0.68 * w * (front + further))), side: r2(m * min(0.55, 0.68 * w * (side + 0.4 * further))), withoutStep: { front: r2(m * min(0.55, 0.68 * w * front)), side: r2(m * min(0.5, 0.68 * w * side)) } };
  if (front < 0.12 * both.h) says.push(`Short soles for its height: ${Math.round(2000 * front)} mm long under a centre of mass at ${Math.round(1000 * both.h)}. It has to step at every nudge from the front.`);
  if (side < 0.12 * both.h) says.push(`Narrow stance: ${Math.round(2000 * side)} mm for a centre of mass at ${Math.round(1000 * both.h)}.`);
  if (card.steps && legs.length === 2) {
    const { stride } = pacesOf(model, legs), l = legs[0], a = model.links[l.chain.filter((i) => abs(model.links[i].axis[1]) > 0.7).at(-1)], [lo, hi] = a?.link.def.limits ?? [-3, 3], play = Math.round((a?.axis[1] > 0 ? -lo : hi) * 57.3);
    if (stride < 0.25 * reach) says.push(`Short steps: ${Math.round(1000 * stride)} mm, about ${r2(stride / T)} m/s. With its sole flat the shin of ${l.name} tips only ${play} degrees forwards before the ankle is at its stop, so the body cannot go on over the foot. More room there makes it walk.`);
  }
  const missing = ['front', 'back'].filter((way) => !card.up.includes(way));
  if (robot.learned) says.push(sayWays(robot.learned));
  else if (missing.length) says.push(card.up.length ? `Gets up when it lies on its ${card.up[0]}. From its ${missing[0]} it has not practised yet.` : 'It has not practised getting up yet: it does so at the bench when you submit it, or with test flip.');
  Object.assign(card, { mass: r2(m), height: r2(both.h), pace: !card.steps ? 0 : legs.every((l) => l.chain.some((c) => motor[c - 1]?.oil)) ? r2(oilPace(legs).top) : legs.length < 3 ? r2(pacesOf(model, legs).stride / T) : legs.length === 3 ? 0.15 : r2((0.75 * reach) / ((legs.length === 4 ? 4 : 2) * (T + (legs.length === 4 ? 0.2 : 0.06)))), stepTime: r2(T), oneLeg: { joint: name(joint), share: r2(min(tight, 99)) }, standing: { joint: name(worst(both, 'share')), share: r2(max(...both.share)) } });
  if (card.stands) says.unshift(`Stands ${card.steps ? `and steps, up to ${card.pace} m/s` : 'but does not step'}. Takes a push of about ${card.takes.front} N s from the front and ${card.takes.side} from the side (${r2(card.takes.front / m)} and ${r2(card.takes.side / m)} m/s for its ${card.mass} kg).`);
  return card;
}

/** ground: the same finder as in the fight, on the design alone. */
export function groundOf(robot, model, legs, hands, motor, limits) {
  const mech = {
    model, legs, hands, limits, gyros: [], power: { still: robot }, throttles: new Map(), feet: new Map(legs.map((l) => [l.name, {}])), motors: motor.map((m) => (m ? { kt: m.Nm, maxA: 1, node: { phi: 0 } } : null)),
    h0: max(0.03, model.com[2] - min(...legs.map((l) => l.home[2]), 0)), say() {}, beat() { return min(0.6, max(0.22, 1.55 / sqrt(GRAVITY / this.h0))); },
  };
  mech.reach = min(...legs.map((l) => l.reach));
  for (const l of legs) { l.ids = l.chain.map((i) => model.links[i].link.id); l.spot = [l.home[0] - model.com[0], l.home[1] - model.com[1]]; }
  for (const h of hands) { h.ids = h.chain.map((i) => model.links[i].link.id); h.handId = h.ids.at(-1); }
  const under = new Ground(mech);
  under.look(true);
  under.mech = mech;
  return under;
}

/** ground: a body that stands on wheels, tracks, its belly or a mixture. */
function groundCard(card, under, brain, robot) {
  const { facts, room, mech, com0 } = under, { says } = card, m = mech.model.mass, W = m * GRAVITY, w = sqrt(GRAVITY / mech.h0), words = { wheels: 'wheels', tracks: 'tracks', feet: 'feet', belly: 'its belly', hands: 'hands', casters: 'casters' };
  if (!brain) says.push('No body computer with a gyro (body-computer-32) in it: nobody tells wheels and joints what to do.');
  const blow = (side) => r2(0.8 * m * w * max(0, side));
  card.takes = facts.balance === 'rolls under itself' ? { front: r2(0.25 * m * w * mech.h0 * min(1, facts.push / W)), side: blow(min(room.left, room.right)) } : { front: blow(min(room.front, room.back)), side: blow(min(room.left, room.right)) };
  card.stands = !!brain && (facts.stands || facts.balance === 'rolls under itself');
  const on = facts.on.filter((x) => x !== 'hands' || !under.crawls).map((x) => words[x]).join(' and '), moves = facts.top > 0;
  says.push(...facts.says);
  // what an arm may carry stretched out before the body goes over
  const loads = under.stands ? mech.hands.map((h) => { const out = h.shoulder[0] - com0[0] + 0.95 * h.reach - room.front; return out > 0.02 ? { name: h.name, kg: (m * room.front) / out } : null; }).filter(Boolean) : [];
  const weak = loads.sort((a, b) => a.kg - b.kg)[0];
  if (weak) { card.carries = { hand: weak.name, kg: r2(weak.kg) }; if (weak.kg < 0.15 * m) says.push(`Stretched out forwards ${weak.name} may press or lift ${r2(weak.kg * GRAVITY)} N before the body goes over its nose.`); }
  if (under.stands && min(room.left, room.right) < 0.35 * mech.h0) says.push(`Narrow: ${Math.round(1000 * (room.left + room.right))} mm wide where it stands, its weight at ${Math.round(1000 * mech.h0)}. A hard bend or a blow from the side turns it over.`);
  const can = under.pushers().length || under.balances, lifts = { front: can ? under.lift('front').share : 0, back: can ? under.lift('back').share : 0 }, sides = Object.keys(lifts).filter((x) => lifts[x] < 1), swings = Object.keys(lifts).filter((x) => can && lifts[x] >= 1 && under.lift(x).pace > 0.6);
  if (robot.learned) says.push(sayWays(robot.learned));
  else if (!under.pushers().length && !under.balances) says.push('Nothing on it can push it up again when it lies on its back.');
  else if (sides.length) says.push(`Once it lies on its ${sides.join(' or its ')} it stays there: arms and legs give ${sides.map((x) => Math.round(100 * lifts[x])).join(' and ')} % of what turning it up takes.`);
  for (const x of robot.learned ? [] : swings) says.push(`From its ${x} it comes up only with a swing: over the last bit no hand reaches the floor any more. Count on it staying down there.`);
  if (!sides.length && !robot.learned) for (const x of Object.keys(lifts)) if (lifts[x] < 1.25 && !swings.includes(x)) { says.push(`Lying on its ${x} its arms, legs and wheels just about turn it up (${Math.round(100 * lifts[x])} % of what it takes): count on it staying down now and then.`); break; }
  card.up = Object.keys(lifts).filter((x) => (robot.learned ? robot.learned.sides[x] : lifts[x] >= 1 && !swings.includes(x))); card.lifts = { front: r2(min(99, lifts.front)), back: r2(min(99, lifts.back)) };
  Object.assign(card, { mass: r2(m), height: r2(mech.h0), pace: facts.top, stepTime: 0, ground: { ...facts, says: undefined } });
  says.unshift(facts.balance === 'none' ? `Stands on ${on} and falls over by itself.` : `${facts.balance ? 'Keeps itself up' : 'Stands by itself'} on ${on}${moves ? `, up to ${facts.top} m/s` : ' and does not move from its place'}${facts.onTheSpot ? `, turns on the spot with ${facts.spin} rad/s` : ''}${facts.push ? `, pushes ${facts.push} N` : ''}. Takes a blow of about ${card.takes.front} N s from the front and ${card.takes.side} from the side.`);
  void robot;
  return card;
}
export { sub };
