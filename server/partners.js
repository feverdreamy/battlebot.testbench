// Who an agent can test against: the house robots, its own entered machine, robots of another day whose builders are not here,
// and the opponents it has already met, as they were in that fight. What somebody has entered today stays their secret until the
// two have met in the box, also when they have gone home already.
import { createHash } from 'node:crypto';

const ANOTHER_DAY = 12 * 3600e3;      // ms since a robot was last entered

const LIGHT = 0.2, YARD = 250;        // of the weight limit, and kg: a partner is not a toy next to you, and not from the other place

const ITSELF = /^(itself|self|me|mirror|copy)$/i;

// → [{ id, name, say, design, sparOnly }]. Without an agent, for the brief: what anybody finds here
export function partners(app, agent = null) {
  const suits = suited(app), met = [...agent?.met.values() ?? []];
  const others = app.agents.filter((a) => a !== agent), taken = new Set(others.flatMap((a) => [a.entry?.robotId, ...a.book?.robots.map((r) => r.id) ?? []]));   // also what they built before
  const own = agent?.entry?.robotId;
  const old = (r) => r.house || r.id === own || met.some((m) => m.id === r.id) || Date.now() - r.made > ANOTHER_DAY;
  const open = [...app.store.robots.values()].filter((r) => !taken.has(r.id) && suits(r) && old(r));
  return [
    ...open.filter((r) => r.house).map((r) => entry(r, about(r))),
    ...met.filter((r) => taken.has(r.id) && suits(app.store.robot(r.id) ?? r)).map((r) => ({ ...entry(r, `${r.name} by ${r.by}, as it was when you last fought it`), sparOnly: true })),
    ...open.filter((r) => !r.house).sort((a, b) => b.made - a.made).map((r) => entry(r, r.id === own ? `${r.name}, your own machine as you entered it` : `${r.name}, built by ${r.by} on another day`)),
  ];
}

// Is that somebody to spar with, or for the person to choose, under the limits of today? A robot nobody has weighed yet goes by
// its class. A mech fights mechs
export function suited(app) {
  const { mass, arena, kind = 'bot' } = app.options.limits;
  return (robot) => {
    const own = app.core.limitsOf(robot.design), kg = robot.mass ?? own.mass;
    if ((!!robot.design.mech || own.kind === 'mech') !== (kind === 'mech')) return false;
    return (kg >= YARD) === (arena.place === 'yard') && (mass === null || (kg <= mass * 1.001 && kg >= mass * LIGHT));
  };
}

const entry = ({ id, name, design }, say) => ({ id, name, say, design });
// 'A frying pan with three hundred kilos of push under it. Drive in, …': the first sentence or two of what it says about itself
const about = ({ design }) => /^.{60,170}?[.!?](?= |$)|^.{0,170}/.exec(design.about ?? '')[0];

const LISTED = 24;
export const partnerList = (list) => [
  '   itself: a copy of the machine on your bench', ...list.slice(0, LISTED).map((p) => `   ${p.id}: ${p.say}`), ...(list.length > LISTED ? [`   and ${list.length - LISTED} older ones, by name`] : []),
].join('\n');

// The one that is meant. wanted: an id, a name, or a piece of either; nothing means a house robot, by chance.
// what: the test it is for. self: the design on the bench
export function choose(list, wanted, what, self) {
  const itself = { name: 'a copy of itself', design: self };
  const word = String(wanted ?? '').toLowerCase().trim();
  if (!word) {
    if (what !== 'spar') return null;
    const house = list.filter((p) => p.id.startsWith('house-'));
    return house[Math.floor(Math.random() * house.length)] ?? itself;
  }
  if (ITSELF.test(word)) return itself;
  if (word === 'house') return choose(list, '', 'spar', self);
  const found = list.find((p) => p.id === word) ?? list.find((p) => p.name.toLowerCase() === word) ?? list.find((p) => p.id.includes(word) || p.name.toLowerCase().includes(word));
  if (!found) throw new Error(`There is no partner "${wanted}" for you. A robot another agent has in here becomes one once you have fought it. There are:\n${partnerList(list)}`);
  if (found.sparOnly && what !== 'spar') throw new Error(`You can spar against ${found.name}, and nothing else: it is still somebody's machine.`);
  return found;
}

// Which throw of the dice a spar gets. The same machine against the same partner gets another one every time, or testing twice
// would only show the same fight twice. A changed machine starts at 1 again, so that two versions can be compared throw by throw.
export const inARow = (repeat) => Math.max(1, Math.min(5, Math.round(Number(repeat)) || 1));        // as sim/bench.js counts them

export class Dice {
  thrown = new Map();

  // times: how many fights in a row it is for; they take the numbers after it as well
  next(design, partner, times = 1) {
    const key = createHash('sha1').update(JSON.stringify([design.items, design.parts, design.links, design.drives, design.wires, design.driver, partner])).digest('base64');
    const n = (this.thrown.get(key) ?? 0) + 1;
    this.thrown.set(key, n + times - 1);
    return n;
  }
}
