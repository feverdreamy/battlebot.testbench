// What an agent reads before it moves its mech. After Testbench (server/manual.js), whose one body had one table of numbers: here
// the numbers come from the body that was built, and what this body has not got is not mentioned, or said to be missing.
import { POSTURES } from './motor.js';

const two = (x) => (Math.round(x * 100) / 100).toString();
const metres = (m) => `${two(m)} m`;
const KIND = { bend: 'forward', out: 'out', twist: 'twist' };

/** The body in numbers. actor: actor.js */
export function bodyText(actor) {
  const { mech, names, motor } = actor, { facts } = mech, floor = motor.floor(), hips = names.parts.hips.at;
  const place = (n) => { const p = names.parts[n]; return p ? `${n} [${two(p.at[0] - hips[0])}, ${two(p.at[1] - hips[1])}, ${two(p.at[2] - floor)}]` : null; };
  const joint = ([name, list]) => {
    const one = (j) => `${list.length > 1 ? `${KIND[j.kind]} ` : ''}${Math.round(j.lo)} to ${Math.round(j.hi)}`;
    return `${name} ${list.length > 1 ? `[${list.map(one).join(', ')}]` : one(list[0])}`;
  };
  const lines = [
    `Your body weighs ${two(facts.mass)} kg and its hips are ${metres(facts.hip)} from the floor.`,
    `Where things are while it stands as it was built, [forward, left, up] in metres: ${['head', 'chest', 'hips', ...mech.hands.map((h) => h.name), ...mech.legs.map((l) => l.name)].map(place).filter(Boolean).join(', ')}.`,
    `Hands: ${mech.hands.map((h) => { const b = motor.blow(h.name); return `${h.name} reaches ${metres(h.reach)} from its shoulder${b ? `, drawing it back to the chest takes ${two(b.draw)} s, the blow from there ${two(b.seconds)} s, at up to ${two(b.speed)} m/s` : ''}`; }).join('; ') || 'none'}. Legs: ${mech.legs.map((l) => l.name).join(', ')}.`,
    `Its joints, in degrees, 0 is a straight limb that hangs down: ${Object.entries(names.joints).map(joint).join('; ')}.`,
    `It walks at up to ${two(mech.top?.() ?? 0)} m/s.`,
  ];
  const turns = actor.machine.robot.links.filter((l) => l.type === 'spin' && l.drives?.length).map((l) => l.id);
  if (turns.length) lines.push(`What turns by itself: ${turns.join(', ')}. tool('${turns[0]}', 1) switches it on, tool('${turns[0]}', 0) off.`);
  return lines.join('\n');
}

/** Everything about moving, for this body. */
export function howToMove(actor) {
  const { mech, motor, names } = actor, hip = mech.facts.hip, hands = mech.hands.map((h) => h.name), hand = hands.includes('handR') ? 'handR' : hands[0];
  const reach = hand ? mech.hands.find((h) => h.name === hand).reach : 0.3, chest = names.parts.chest.at[2] - motor.floor(), blow = hand ? motor.blow(hand) : null, quick = blow ? Math.max(0.12, blow.seconds) : 0.14, draw = blow ? Math.max(0.3, 1.7 * blow.draw) : 0.3, side = hand && mech.hands.find((h) => h.name === hand).shoulder[1] < 0 ? -1 : 1;
  const at = (...p) => `[${p.map(two).join(', ')}]`;
  return `YOUR BODY
${bodyText(actor)}
Its motors do all the work and nothing else holds it up. The balance keeps it on its feet: it chooses the steps, puts the weight where it belongs and catches a push with a step. You say where parts should go. What is too far, too heavy or too fast for your motors does not happen, and what would throw you over is done only as far as you stay up.
Nothing moves unless you move it. Between your programs you stand still.

You move by writing JavaScript. It runs 60 times a second inside your body.

COORDINATES. Metres, seconds, degrees. Your own frame is [forward, left, up] from the floor under your hips and turns with you. Left is positive everywhere.

THE ESSENTIALS
await to(seconds, pose, ease)   move into a pose. Overlapping calls blend; later ones take over only the parts they mention.
  ease: 'smooth' (default) | 'strike' (speeds up into the target) | 'out' | 'snap' | 'spring' | 'in' | 'linear'
set(pose)                       follow a pose from this tick on, for reflexes and loops
await relax(seconds, 'handL', 'hips', ...)   give parts back (no names = everything)
await wait(seconds)   await until(() => condition, maxSeconds)   await all(p1, p2)

A POSE is any mix of these.
  hips: { forward, left, height, bend, lean, turn }   metres away from standing (height -${two(0.25 * hip)} is a squat), bend, lean and turn in degrees. Turn them into a blow.
  ${names.joints.waist ? 'spine: { bend, lean, twist }' : 'You have no waist: spine: { bend, lean, twist } turns the whole trunk on the hips'}    ${names.joints.neck ? 'head: { turn } or head: { look: place }' : 'Your head does not move by itself'}
  ${hands.join(' / ') || 'no hands'}: [forward, left, up]  or { at: place, offset: [x, y, z], frame: 'me'|'chest'|'hips'|'head'|'world' }
  joints: { ${hand ? `elbow${hand.slice(4)}: 90` : 'kneeL: 40'} }   angles of single joints, by the names above
  'auto' gives a part back.${names.parts.handL || names.parts.handR ? ' No fingers, no grip, no face.' : ''}
A PLACE is [forward, left, up] in your own frame, or a live name: 'foe.head', 'foe.chest', 'foe.${hand ?? 'hips'}', 'me.hips', a thing's name, or a function that returns a world point. Names are followed while they move.

GETTING AROUND
await walk(place, { speed, face: place or degrees, near: metres })   drive(forward, left, turnDegPerSec)   stop()   await turn(degrees)   await facing(place)
await circle('left'|'right', { distance, seconds, speed })   steps around 'foe' and keeps facing it
posture(${Object.keys(POSTURES).map((p) => `'${p}'`).join('|')}, { height, turn, bend })   how you stand. guard lifts your hands before your head
If you are knocked down your program ends, and you get up if this body can. fall() lets go of everything.

SENSES, live
me / foe: .head .chest .hips .handL .handR .elbowL .shoulderL .kneeL .footL (and R): [x, y, z] in the world, with .vel and .speed. Also .facing .health .energy .down .moving
things[]   time   left (seconds)   me.distanceTo(place)   me.angleTo(place)   me.reach(place, 'R')   toMe(p)   toWorld(p)   vec.add/sub/scale/dist/norm/mix   rand(a, b)   pick(list)   clamp   log(...) is told to you afterwards
REFLEXES: reflex((me, foe, t) => { ... }) runs every tick until .stop().   every(seconds, async () => { ... }) repeats
say('...')   one line, up to 160 letters

LIMITS: a loop that never waits is stopped, so put await wait(...) in every loop. There is no eval, no network and no timer besides these.
${hand ? `
EXAMPLES
// a straight blow: load the hips, drive, recover. Give a blow at least the time your body needs for it, named above: with less the hand is still on its way when your next order comes
await to(${two(draw)}, { hips: { turn: ${-18 * -side} }, ${hand}: ${at(0.12 * reach, side * 0.45 * reach, chest)} });
await to(${two(quick)}, { hips: { turn: ${14 * -side}, forward: 0.02 }, ${hand}: 'foe.head' }, 'strike');
await relax(0.4);

// come in, hit, step out
while (left > 1) {
  if (foe.down) { await circle('left', { distance: ${two(3 * reach)} }); continue; }
  await walk('foe', { near: ${two(1.35 * reach)}, max: 4 });
  await to(${two(quick)}, { ${hand}: 'foe.chest' }, 'strike');
  relax(0.3); await circle(pick(['left', 'right']), { distance: ${two(1.8 * reach)}, seconds: 0.8 });
}` : ''}`;
}
