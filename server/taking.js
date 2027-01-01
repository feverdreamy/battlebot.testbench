// The tool `take`: things from the store that lie on the bench before they are on the robot. It is for whoever likes to choose
// first and build then, and for the person, who sees them being fetched. Nothing in here changes a design or costs money; only a
// donor machine in the yard does, because it is taken apart into the design (core/donors.js).
import { listed, oneLine } from './util.js';

const MOST = 99, KINDS = 60;      // of one thing, and different things on one bench

const count = (items) => (typeof items === 'string' ? count(items.split(/[\s,;]+/).filter(Boolean)) : Array.isArray(items) ? items.reduce((all, id) => ({ ...all, [id]: (all[id] ?? 0) + 1 }), {}) : { ...items });
const inWords = (crate) => listed(Object.entries(crate).map(([id, n]) => `${n} x ${id}`), 30);

export async function take(call, { change, lines }) {
  const { app, agent, args: { items, say, donor, whole } } = call;
  if (donor !== undefined || whole !== undefined) return takeApart(call, change);
  const asked = Object.entries(count(items));
  if (!asked.length) return { text: Object.keys(agent.crate).length ? `On your bench from the store: ${inWords(agent.crate)}.` : 'You have taken nothing from the store yet. take {"items": {"a component id": 2}} puts two of it on your bench.' };
  const first = !Object.keys(agent.crate).length, crate = { ...agent.crate };
  for (const [id, n] of asked) {
    checkOne(app, id, n);
    if (Number(n)) crate[id] = Number(n); else delete crate[id];
  }
  if (Object.keys(crate).length > KINDS) throw new Error(`That is more than ${KINDS} different things, and your bench is full. Put some back first: {"items": {"id": 0}}.`);
  agent.crate = crate;
  const back = asked.filter(([, n]) => !Number(n)).map(([id]) => id), taken = Object.fromEntries(asked.filter(([, n]) => Number(n)));
  const news = [Object.keys(taken).length && `takes ${inWords(taken)}`, back.length && `puts ${listed(back)} back`].filter(Boolean).join(' and ');
  app.crated(agent, oneLine(say || news, 200));
  agent.log('catalogue', news);
  return { text: lines(Object.keys(crate).length ? `On your bench from the store: ${inWords(crate)}.` : 'Everything is back in the store.', first ? 'It costs nothing until it is on the robot, with assemble. A number is how many you have in all; 0 puts it back.' : null) };
}

function checkOne({ core: { COMPONENTS, MATERIALS, nearest }, yard }, id, n) {
  if (Object.hasOwn(MATERIALS, id)) throw new Error(`${id} is a material. fabricate and craft cut what you need of it, so there is nothing to carry.`);
  const sold = (row) => yard || !row.yard, row = Object.hasOwn(COMPONENTS, id) && sold(COMPONENTS[id]) ? COMPONENTS[id] : null;
  if (row?.closed) throw new Error(`${id} is not to be had: ${row.closed}`);
  if (!row) {
    const [near] = nearest(id, Object.keys(COMPONENTS).filter((other) => sold(COMPONENTS[other]) && !COMPONENTS[other].closed));
    throw new Error(`The store has no "${id}".${near ? ` Did you mean ${near}?` : ''} catalogue lists what there is.`);
  }
  if (!Number.isInteger(Number(n)) || Number(n) < 0 || Number(n) > MOST) throw new Error(`How many of ${id}? A whole number from 0 (none) to ${MOST}.`);
}

// A whole robot, a set, a bought part that is opened, in the yard a machine from the hall: what is not kept is sold, and the receipt says so
async function takeApart(call, change) {
  const { app, agent, args: { whole, donor, keep, at, rot, on, as, to } } = call;
  const { receipt, change: part } = app.core.take(agent.design, { whole, donor, keep, at, rot, on, as, to, yard: Boolean(app.yard) });
  // Named as a whole machine, it costs what the whole machine costs, less the scrap (compile in core/robot.js)
  const answer = await change({ ...call, args: part });
  return { ...answer, text: `${receipt}\n\n${answer.text}` };
}
