// The ways up of a body: learned once at the bench (practice.js) and kept with its design from then on, so that nobody looks for them in a fight.
//
//   design.mech.ways = { body, joints: [id, …], at: [[x, y, z], …], sides: { back: 'up', … }, up, of, rows: [[from, [[up, high, q, to, T, drive, on, over], …]], …] }
//     at: where its joints sit, in millimetres: by that another body knows whether it is built like this one (kin)
//     body: the body it was learned with (bodyKey). Once a limb is longer or a motor another one it is only where practice begins next time.
//     Angles in hundredths of a radian (of a millimetre for a slide), in the order of joints; from: how it lay. rows [] : practised, and no way was found
//   What the store sells whole and what belongs to the house has learned it already: robots/ways/<body>.json
import fs from 'node:fs';
import { practising } from './practice.js';
import { Judge } from './viable.js';
export { sayWays } from './ways.js';

const round = Math.round, r2 = (x) => round(x * 100) / 100;
const known = new URL('../../robots/ways/', import.meta.url);

/** All that getting up depends on: joints with place, axis, stops and drive, and where the weight is. Paint and names of parts are not in it. */
export function bodyKey(robot) {
  const heavy = robot.links.map(() => [0, 0, 0, 0]);
  for (const i of robot.items) { const h = heavy[i.link ?? 0]; if (h) { h[0] += i.mass; (i.com ?? [0, 0, 0]).forEach((x, k) => { h[k + 1] += i.mass * x; }); } }
  const say = JSON.stringify([
    robot.links.map((l, k) => [l.id, l.parent, l.type, (l.at ?? []).map(round), (l.axis ?? []).map(r2), (l.limits ?? []).map(round), round(20 * heavy[k][0]), heavy[k].slice(1).map((x) => round(x / (5 * (heavy[k][0] || 1))))]),
    robot.drives.map((d) => { const s = robot.items[d.from]?.spec ?? {}; return [d.type, d.to, s.Nm ?? 0, round(s.degPerSec ?? s.rpm ?? 0)]; }),
  ]);
  let a = 0x811c9dc5, b = 0x1234567;
  for (let i = 0; i < say.length; i++) { const c = say.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; b ^= b >>> 13; }
  return `${a.toString(36)}${(b >>> 0).toString(36)}`;
}

const places = (robot) => new Map(robot.links.map((l) => [l.id, (l.at ?? []).map((x) => round(1000 * x))]));          // mm

/** got: what practise() gives. */
export function pack(robot, got) {
  const joints = [...new Set((got.ways ?? []).flatMap((w) => w.row.flatMap((p) => Object.keys(p.q))))], all = (q) => q && joints.map((id) => (id in q ? round(100 * q[id]) : null));
  return { body: bodyKey(robot), joints, at: joints.map((id) => places(robot).get(id) ?? null), sides: got.sides, ...(got.untried?.length ? { untried: got.untried } : {}), up: got.up, of: got.of, rows: (got.ways ?? []).map((w) => [w.from, w.row.map((p) => [p.up.map((x) => round(100 * x)), round(100 * p.high), all(p.q), p.to ? all(p.to) : 0, round(100 * (p.T ?? 0)), p.drive ?? 0, ...(p.on || p.over ? [p.on ? 1 : 0] : []), ...(p.over ? [1] : [])]), ...(w.holds === undefined ? [] : [round(100 * w.holds)])]) };
}

export function unpack(kept) {
  const { joints } = kept, all = (q) => Object.fromEntries(joints.map((id, i) => [id, q[i]]).filter(([, x]) => x !== null).map(([id, x]) => [id, x / 100]));
  return kept.rows.map(([from, row, holds]) => ({ from, ...(holds === undefined ? {} : { holds: holds / 100 }), row: row.map(([up, high, q, to, T, drive, on, over]) => ({ up: up.map((x) => x / 100), high: high / 100, q: all(q), ...(to ? { to: all(to), T: T / 100, ...(drive ? { drive } : {}), ...(on ? { on: true } : {}), ...(over ? { over: true } : {}) } : {}) })) }));
}

/** A large mech that falls has lost (MECH.md): it never gets up. */
export const isLarge = (robot) => robot.class === 'mech-large' || robot.mass > LARGE;
const LARGE = 250;                                        // kg, as in core/fitted.js. By its weight: a design built in a match says 'heavy', only those of the house say 'mech-large'

/** The design as text, for whoever keeps compiled machines by it: what a body has learned does not make another machine of it. */
export const textOf = (design) => JSON.stringify(design.mech?.ways ? { ...design, mech: { ...design.mech, ways: undefined } } : design);

/** What this body has learned already, with its design or at our bench. → the packed ways, or null: it has never practised */
export function learned(robot) {
  const own = robot.design?.mech?.ways, body = bodyKey(robot);
  if (own?.body === body && Array.isArray(own.rows)) return own;
  try { return JSON.parse(fs.readFileSync(new URL(`${body}.json`, known), 'utf8')); } catch { return null; }
}

/** What the mechanics say of standing, moving and turning: robot.can = { stand, move, turn } in the words of the judge. Whoever goes down is told by that whether it was his build (why.js). */
function judged(robot) {
  if (robot.can || !robot.design?.mech) return;
  try { const judge = new Judge(robot, { effort: 1 }); robot.can = { stand: judge.stand(), move: judge.move(), turn: judge.turns() }; } catch (error) { console.error(`what it can do: ${robot.name}:`, error); }
}

/**
 * robot: compiled. Sets and gives back robot.ways, rows of moves or null. Who has never practised does it now: up to `seconds` of the processor.
 * seconds 0: only what it knows. only: what the judge says of it, and nothing else. note(line), breathe(): see practice.js
 */
export function learnWays(robot, { seconds = 60, note, only = false } = {}) {
  judged(robot);
  if (only) return robot.ways;
  if (robot.ways !== undefined) return robot.ways;
  if (!robot.design?.mech || isLarge(robot)) return (robot.ways = null);
  let kept = learned(robot);
  // A body the bench cannot read fights all the same: then it only knows what its builder gave it
  if (!kept && seconds > 0) try { kept = practiceOf(robot, { seconds, note }); } catch (error) { console.error(`getting up: ${robot.name}:`, error); }
  if (!kept && !(seconds > 0)) return null;
  robot.learned = kept;
  robot.ways = kept?.rows.length ? unpack(kept) : null;
  return robot.ways;
}

/** The same without holding the thread up: breathe() is awaited again and again. */
export async function learnCalmly(robot, { seconds = 60, breathe = () => {} } = {}) {
  if (learnWays(robot, { seconds: 0 }) || robot.ways !== undefined) return robot.ways;
  try {
    const all = practisingOf(robot, { seconds });
    for (let at = all.next(); ; at = all.next()) { if (at.done) { robot.learned = at.value; break; } await breathe(); }
  } catch (error) { console.error(`getting up: ${robot.name}:`, error); }
  return (robot.ways = robot.learned?.rows.length ? unpack(robot.learned) : null);
}

/**
 * The ways of a body at our bench that is built like this one: the same limbs, another weight, a tool in a hand or a hand less. They are no ways of this one until it has tried them, but it begins
 * with them. Only of the nearest one, and few: all that others know took the whole time once, and none of it held.
 */
export function kin(robot, most = 10) {
  const mine = places(robot); let near = null;
  for (const f of fs.readdirSync(known)) {
    const kept = f.endsWith('.json') && JSON.parse(fs.readFileSync(new URL(f, known), 'utf8'));
    if (!kept?.at || !kept.rows.length) continue;
    const both = kept.joints.flatMap((id, i) => (mine.has(id) ? [Math.hypot(...mine.get(id).map((x, a) => x - kept.at[i][a]))] : [])), off = both.reduce((a, b) => a + b, 0) / both.length + 10 * (kept.joints.length - both.length + mine.size - 1 - both.length);
    if (both.length > 3 && off < 40 && (!near || off < near.off)) near = { off, kept };
  }
  if (!near) return null;
  const more = beyond(robot, 'swing_l') - beyond(robot, 'swing_r'), hand = more > 0.5 ? 'left' : more < -0.5 ? 'right' : null, turn = ({ from }) => (!/heavy/.test(from) ? 1 : hand && from.includes(`heavy ${hand} hand`) ? 0 : 2);
  return lent(near.kept, most).sort((a, b) => turn(a) - turn(b));         // the time of the practice is short: what was found for a heavy hand on that side comes first
}
/** kg that hang at a joint */
const beyond = (robot, id) => { const on = new Set(); for (const [k, l] of robot.links.entries()) if (l.id === id || on.has(l.parent)) on.add(k); return (robot.items ?? []).reduce((a, i) => a + (on.has(i.link ?? 0) ? i.mass : 0), 0); };
const lent = (kept, most = 10) => unpack(kept).filter((w) => w.holds !== 0).slice(0, most).map(({ from, row }) => ({ from, row, kin: true }));

/** Practises, and gives what goes into the design. Goes on from what it knew of an earlier shape of this body, or from what a body like it has learned. */
export function practiceOf(robot, options = {}) { const all = practisingOf(robot, options); for (;;) { const { done, value } = all.next(); if (done) return value; } }
export function* practisingOf(robot, { seconds = 120, note, seed = 1 } = {}) {
  const own = robot.design?.mech?.ways, before = own?.rows?.some(([, , holds]) => holds >= 50) ? lent(own) : kin(robot) ?? (own?.rows?.length ? lent(own) : null);
  try { return pack(robot, yield* practising(robot, { seconds, seed, note, ways: before })); }
  catch (error) { if (!error.nothing) throw error; return pack(robot, { ways: [], sides: { front: null, back: null, left: null, right: null } }); }
}
