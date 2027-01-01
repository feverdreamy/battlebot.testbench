// What stands under the name of a mech while it is driven live. FLOW. Works without a page (test/corner.mjs).
//
//   const told = new Moves(tape)
//   told.at(side, t) → { move, plan, note }
//       move   what it has just begun, by the name its pilot gave that piece of the program: 'Step aside'. It stands for STAYS s. null: nothing new, or its pilot gave no name
//              and nothing was struck. A blow without a name of its pilot's gets the one everybody has for it, from where the arm begins to move (struck())
//       plan   for three seconds after a stretch begins what its pilot is up to, in his own words; or that he was late, or has left
//       note   for three seconds that it has just lost a limb
//
// A program may call five functions in a second. A name stands there for HOLD s at least and STAYS s at most, and one that was over at once never comes at all. All of it follows from
// the tape and the second, so it is the same when somebody goes back.
import { blowOf } from '../../sim/scale.js';

const HOLD = 0.8, SURE = 0.12, STANDS = 3, STAYS = 2, SWING = 1.2;      // s. SWING: a blow is not longer on its way than that
// What a mech does with its legs or while it waits: a blow that lands then is not called by that name
export const WALKS = /^(pose|come|go|away|face|stand|wait|walk|step|back|guard|cover|circle|rest|retreat|get|rise|turn|follow|keep|watch|look|start|begin|out|in|near|close|fight|round|main)\b/i;
// Names a program has for itself and that say nothing to somebody who watches
const INNER = /^(pose|valves?|main|loop|run|do|set|send|tick|update|act|action|fight|round|program|helper|joints?|post|hold|go|move|x|f|fn)$/i;

const Cap = (s) => s.replace(/^./, (c) => c.toUpperCase());
/** 'stepAside' and 'step_aside2' → 'Step aside' */
export const spoken = (name) => Cap(String(name ?? '').replace(/^_+|[_\d]+$/g, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/_+/g, ' ').trim().toLowerCase()).slice(0, 32);

/** [{ t, name }] in order → [{ from, name }]: when which of them stands there. name null: nothing any more */
export function timeline(moves) {
  const sure = moves.filter((m, k) => !(moves[k + 1]?.t < m.t + SURE)).map((m) => ({ from: m.t + (m.name === null ? 0 : SURE), name: m.name })), out = [];
  let k = 0;
  while (k < sure.length) {
    const last = out.at(-1), free = last ? last.from + (last.name === null ? 0 : HOLD) : -Infinity;
    // of all that came while the last one had to stay, the newest
    while (k + 1 < sure.length && sure[k + 1].from <= free) k++;
    const next = sure[k++];
    if (next.name === null ? !last?.name : next.name === last?.name && next.from < last.from + STAYS) continue;
    out.push({ from: next.name === null ? next.from : Math.max(next.from, free), name: next.name });
  }
  return out;
}

// ---- a blow, as one sees it

const turned = ([a, k], [x, y, z], back) => {                  // a body's turn on the tape, or back into the body
  const s = back ? -1 : 1, i = s * a[k + 3], j = s * a[k + 4], l = s * a[k + 5], w = a[k + 6], tx = 2 * (j * z - l * y), ty = 2 * (l * x - i * z), tz = 2 * (i * y - j * x);
  return [x + w * tx + j * tz - l * ty, y + w * ty + l * tx - i * tz, z + w * tz + i * ty - j * tx];
};
const into = (f, p) => turned(f, [p[0] - f[0][f[1]], p[1] - f[0][f[1] + 1], p[2] - f[0][f[1] + 2]], true), outOf = (f, p) => { const q = turned(f, p); return [q[0] + f[0][f[1]], q[1] + f[0][f[1] + 1], q[2] + f[0][f[1] + 2]]; };
const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], long = (a) => Math.hypot(...a);

/**
 * What a hit of a mech looked like: { name, from }, from: when what struck began to move. null when the tape does not show it.
 *   Grab    something of it closes on the other one       Slam   the arm comes down        Swing  it comes round from the side
 *   Ram     the machine drives into it, the arm still     Lift   it comes up from below    Thrust it goes straight out
 */
export function struck(tape, e) {
  const robot = tape.head?.robots?.[e.by], item = robot?.items?.find((i) => i.id === e.with), link = robot?.links?.[item?.link], fps = tape.fps ?? 60;
  if (!link || !e.at || !tape.frame) return null;
  const own = `${e.by}:${link.id}`, base = `${e.by}:${robot.links[0].id}`, last = Math.floor(e.t * fps - 0.5), at = (name, k) => { const f = tape.frame('pose', name, k); return f && [f[0], f[1]]; };
  const now = at(own, last), stem = at(base, last); if (!now || !stem) return null;
  const tip = into(now, e.at), fixed = [0, 0, into(stem, e.at)[2]], way = [];            // fixed: the middle of the machine at that height. Whoever turns on the spot swings what sticks out of him
  for (let k = last; k > last - SWING * fps && k > 0 && !tape.jumps?.(own, k); k--) {
    const a = at(own, k), b = at(own, k - 1), c = at(base, k), d = at(base, k - 1); if (!a || !b || !c || !d) break;
    const whole = less(outOf(a, tip), outOf(b, tip)), body = less(outOf(c, fixed), outOf(d, fixed)); way.push({ k, whole, body, arm: less(whole, body) });
  }
  if (way.length < 6) return null;
  const sum = (key, n) => way.slice(0, n).reduce((s, w) => [s[0] + w[key][0], s[1] + w[key][1], s[2] + w[key][2]], [0, 0, 0]), n = Math.round(0.25 * fps), arm = sum('arm', n), body = sum('body', n);
  const ram = long(body) > 1.5 * long(arm), key = ram ? 'body' : 'arm', top = Math.max(...way.slice(0, n).map((w) => long(w[key])));
  let from = 0, still = 0; for (const [i, w] of way.entries()) { if (long(w[key]) > 0.25 * top) { from = i; still = 0; } else if (++still > 6) break; }      // back to where it stood still
  const begins = way[from].k / fps;
  if (e.how === 'crush' && /grip|claw|jaw|grab|thumb|pincer|tong/i.test(`${item.kind} ${item.id} ${item.label ?? ''} ${link.id} ${link.label ?? ''}`)) return { name: 'Grab', from: begins };
  if (ram) return { name: 'Ram', from: begins };
  const c = at(base, last), out = less(e.at, [c[0][c[1]], c[0][c[1] + 1], c[0][c[1] + 2]]), flat = Math.hypot(out[0], out[1]) || 1, ahead = (arm[0] * out[0] + arm[1] * out[1]) / flat, side = Math.abs(arm[0] * out[1] - arm[1] * out[0]) / flat, up = arm[2];
  return { name: -up >= Math.max(side, ahead) ? 'Slam' : up >= Math.max(side, ahead) ? 'Lift' : side >= ahead ? 'Swing' : 'Thrust', from: begins };
}

/** Everything a mech does that has a name: what its pilot calls it, and the blows he has no name for. [{ t, name }] in order; name null: let go of */
export function named(tape, side, events = tape.events) {
  const own = events.filter((e) => (e.e === 'move' && e.side === side && !INNER.test(spoken(e.name))) || e.e === 'rest').map((e) => ({ t: e.t, name: e.e === 'rest' ? null : spoken(e.name) || null }));
  const least = tape.head?.robots?.length ? blowOf(Math.min(...tape.head.robots.slice(0, 2).map((r) => r.mass || 13.6))) : Infinity, blows = [];
  for (const e of events) {
    if (e.e !== 'hit' || e.by !== side || e.by === e.on || !(e.J >= least * (e.how === 'crush' ? 0.1 : 1))) continue;
    if (own.some((m) => m.name && m.t <= e.t + 0.03 && e.t - m.t < STAYS + 1 && !WALKS.test(m.name))) continue;                       // he has a name for it
    const seen = blows.at(-1) && e.t - blows.at(-1).hit < 0.5 ? null : struck(tape, e); if (seen) blows.push({ t: Math.max(seen.from, (blows.at(-1)?.hit ?? -1) + 0.02), name: seen.name, hit: e.t, blow: true });
  }
  return [...own, ...blows].sort((a, b) => a.t - b.t);
}

const late = (e, who, robot) => (e.gone ? `${who} has left. ${robot} drives on by its last program` : e.again ? `${who} was late. The last program runs once more` : `${who} was late. ${robot} stands`);

export class Moves {
  constructor(tape) { Object.assign(this, { tape, read: -1, lines: [[], []], plans: [], limbs: [] }); }

  look() {
    const { events, forgot = 0 } = this.tape, key = events.length + 1e7 * forgot;
    if (key === this.read) return;
    this.read = key;
    // at a bell both let go. What was said to a program that is over is not what the machine does any more
    this.lines = [0, 1].map((side) => timeline(named(this.tape, side)));
    this.plans = events.filter((e) => e.e === 'plan' || e.e === 'late');
    this.limbs = events.filter((e) => e.e === 'limb');
  }

  at(side, t) {
    this.look();
    const { sides = [] } = this.tape.head ?? {}, robot = sides[side]?.robot ?? 'It', who = sides[side]?.by || robot, now = (list) => list.findLast((e) => e.side === side && e.t <= t + 1e-6 && t < e.t + STANDS);
    const plan = now(this.plans), limb = now(this.limbs);
    return {
      move: this.lines[side].findLast((m) => m.from <= t + 1e-6 && t < m.from + STAYS)?.name ?? null,
      plan: !plan ? null : plan.e === 'plan' ? plan.text : late(plan, who, robot),
      note: limb ? `${Cap(limb.name)} lost` : null,
    };
  }
}
