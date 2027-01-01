// THE REMATCH. Both go back to their rooms, with a time of their own. What becomes of a robot is decided by the agent who built it: it fights as it
// is, is changed, or something new is built. One can say what one would like; it is told to them, and they have the last word. What they have
// learned is in their notebooks, and the report of the last fight is in front of them.  #/rematch/<fight>
import '../css/rematch.css';
import { labelOf, whyOf } from '../system/readiness.js';
import { button, choice, dot, h, link, note, place, sentence, sure, wordFor } from '../system/pieces.js';
import { clock, count, standOf } from '../system/words.js';
import * as data from '../system/data.js';
import { fightOf, named, sidesOf } from './fight.js';
import { dress, machineOf, makerOf, stand } from './pair.js';
import { damage, leads, losses } from './result.js';
import { recording } from './ring.js';

const DOES = { keep: 'fights as it is', change: 'is being changed', new: 'is being built anew' };
const ASKS = {
  keep: (x, foe) => `For the rematch against ${foe.name} I would like to see ${x.name} exactly as it is. Please keep it, if you can live with that.`,
  change: (x, foe) => `For the rematch against ${foe.name} I would like you to change ${x.name}: keep what worked and repair what did not.`,
  new: (x, foe) => `For the rematch against ${foe.name} I would like you to build something new instead of ${x.name}.`,
};
const minutes = (v) => (v ? `${v} minute${v === 1 ? '' : 's'}` : 'as long as they want'), read = (text) => { const m = /(\d+(?:[.,]\d+)?)\s*(h)?/i.exec(text); return m ? Math.min(600, Math.max(1, Math.round(parseFloat(m[1].replace(',', '.')) * (m[2] ? 60 : 1)))) : null; };

// The plain facts of the last fight about one side
function factsOf(story, side) {
  if (!story?.end) return [];
  const me = story.names[side], foe = story.names[1 - side], own = losses(story, side), theirs = losses(story, 1 - side), hit = story.end.stats?.[side]?.biggest;
  return [
    own[0] && `${own[0].say}${own[0].off ? ' lost' : ','} after ${Math.max(1, Math.floor(own[0].at))} s. ${own[0].more}`,
    !own.length && `Nothing broke on ${me}.`,
    theirs[0] && damage(foe, theirs.slice(0, 1)),
    hit && `Hardest hit on ${foe}: ${Math.round(hit.J).toLocaleString('en-US')} J.`,
  ].filter(Boolean).slice(0, 2);
}

let mine = null;
export const rematch = {
  title: () => 'Rematch',
  route: named,
  up: (r) => ({ at: 'result', id: r.id }),
  enter(app, r) {
    const f = fightOf(app, r.id) ?? (app.state.match?.fightId === r.id ? app.state.match : null), here = (mine = {});
    app.show('home', { free: 'live' });
    app.sheet({ lie: 'whole' }, app.was ? 700 : 0);
    app.aside('rematch/0', 'rematch/1');
    const two = sidesOf(app, r.id), gone = two.filter((x) => !x.id || !app.state.robots.some((b) => b.id === x.id));
    if (!f || gone.length || two[0].id === two[1].id) return none(app, r, f, gone);
    page(app, r, null, here);
    recording(r.id).then((story) => { if (mine === here) page(app, r, story, here); }).catch(() => { /* only the last fights have a recording: then its facts are left out */ });
  },
  leave() { mine = null; },
};

function none(app, r, f, gone) {
  app.fill(h('div', { className: 'words few' }, h('h1', {}, wordFor('NO REMATCH', app.W * 0.6, app.L.narrow ? 2.4 : 4)),
    h('p', {}, !f ? 'There is no such fight here.' : gone.length ? `${gone.map((x) => x.name).join(' and ')} ${gone.length > 1 ? 'are' : 'is'} not on the list of robots any more.` : 'It takes two different robots.'), button('To the match', () => app.go({ at: 'match' }), { first: true })));
  app.sheet({ lie: 'top' }, app.was ? 600 : 0);
}

function page(app, r, story, here) {
  const { L, state } = app, two = sidesOf(app, r.id), names = two.map((x) => x.name), led = standOf(state.fights, two);
  const plan = (app.rematching ??= {})[r.id] ??= { minutes: state.options.clock, back: 'yes', wish: ['agent', 'agent'] };
  const open = () => state.rematches.open.find((x) => two.every((y) => x.sides.some((s) => s.robot === y.id))) ?? here.one ?? null;
  const places = two.map((x) => place('body', `${x.name}${story ? ' after the fight' : ''}`)), running = state.rematches.open.find((x) => x.id === open()?.id) ?? null;
  const asked = state.rematches.asked.find((x) => two.some((y) => y.id === x.robot) && two.some((y) => y.id === x.against)), m = state.match, busy = m && m.phase !== 'done' && two.some((x) => [m.a, m.b].includes(x.id));
  if (running) here.one = running;                                       // a robot that comes back under a new name has another id: it is still this rematch
  const books = here.books ?? [], bookOf = (x) => books.find((b) => b.robots.some((q) => q.id === x.id)) ?? null, away = two.filter((x) => !x.agent && !x.house && bookOf(x));

  // ---- what becomes of the robot
  const will = (k) => {
    const x = two[k], facts = factsOf(story, k), told = facts.length > 0 && h('ul', { className: 'facts-of' }, facts.map((t) => h('li', {}, t)));
    if (!x.agent) {
      const book = bookOf(x);
      return h('div', { className: 'away-note' }, h('p', {}, x.house ? `${x.name} is a house robot. It is repaired and fights as it is.` : !book ? `${x.by ?? 'Whoever built it'} is not here and has left no notebook, so ${x.name} fights as it is.` : plan.back === 'yes' ? `${book.name} is not here. ${book.starts ? 'It is started again on this computer.' : 'An invitation is written for it, which you give to it yourself.'}` : `${book.name} is not here, so ${x.name} fights as it is.`), told);
    }
    const list = choice([['agent', `Let ${x.agent.name} decide`], ['keep', 'Rather as it is'], ['change', 'Rather changed'], ['new', 'Rather something new']], plan.wish[k], (v) => { plan.wish[k] = v; }, { name: `What you would like ${x.agent.name} to do` });
    list.classList.add('down');
    const n = x.agent.book?.notes ?? 0;
    return h('div', {}, list, told, h('p', { className: 'small' }, n ? link(`${count(n, 'note')} in the notebook`, () => app.go({ at: 'bench', id: x.agent.id, tab: 'notes' })) : `${x.agent.name} has not written anything down yet.`));
  };
  // While they are at it: how far each of them is
  const doing = (k) => {
    const s = running.sides[running.sides.findIndex((y) => y.robot === two[k].id)] ?? running.sides[k], a = s.agent && app.agent(s.agent), left = a && app.left(a), name = s.name ?? two[k].name;
    if (s.done) return h('div', { className: 'doing' }, h('p', { className: 'now' }, a && labelOf(a) || 'Ready'), h('p', {}, (a && whyOf(a)) || (s.choice && s.choice !== 'keep' ? `${name} is finished.` : `${name} fights as it is.`)));
    if (!a) return h('div', { className: 'doing' }, h('p', { className: 'now' }, 'On the way'), h('p', {}, `${two[k].by ?? 'Its builder'} has not come back yet.`));
    if (['invited', 'arriving'].includes(a.status)) return h('div', { className: 'doing' }, h('p', { className: 'now' }, 'On the way'), h('p', {}, `${a.before?.name ?? a.name} is being waited for. `, link('Its invitation', () => app.go({ at: 'invite', id: a.id }))));
    return h('div', { className: 'doing' }, h('p', { className: 'now left', 'data-agent': a.id }, left === null ? 'No time limit' : `${clock(left)} left`), h('p', {}, `${labelOf(a)} · ${name} ${DOES[s.choice] ?? 'is on the bench again'}.${a.note ? ` ${a.note.replace(/^./, (c) => c.toUpperCase()).replace(/\.?$/, '.')}` : ''}`), link(`See ${a.name} at work`, () => app.go({ at: 'bench', id: a.id })));
  };
  const side = (k) => h('section', { className: `half ${'ab'[k]}` },
    h('div', { className: 'left' }, h('h2', {}, wordFor(names[k].toUpperCase(), L.narrow ? app.W - L.edge * 2 : app.W * 0.25, L.narrow ? 1.5 : 2.1, { fresh: false })), h('p', { className: 'by' }, two[k].agent && dot(two[k].agent), two[k].agent?.name ?? (two[k].house ? 'House robot' : `by ${two[k].by}`)),
      running ? doing(k) : will(k)),
    h('div', { className: 'right' }, places[k]));

  // The wish goes to an agent as soon as the server has opened the rematch, and only then
  const send = () => {
    here.wishes = two.map((x, k) => x.agent && plan.wish[k] !== 'agent' && { agent: x.agent.id, text: ASKS[plan.wish[k]](x, two[1 - k]) }).filter(Boolean);
    app.say('rematch', { a: two[0].id, b: two[1].id, minutes: plan.minutes ?? 0, back: away.length > 0 && plan.back === 'yes' });
  };
  const foot = () => {
    if (running) return h('div', { className: 'foot' }, h('p', { className: 'sentence' }, 'The fight starts by itself when both are ready.'), h('div', { className: 'buttons' }, button('Home', () => app.go({ at: 'home' }), { first: true }), sure('Don’t wait any longer', 'Whoever is not ready fights with what was entered last.', () => app.say('rematchNow', { id: running.id })), sure('Call it off', 'They keep what they have.', () => app.say('rematchOff', { id: running.id }))));
    const anybody = two.some((x) => x.agent) || (away.length && plan.back === 'yes');
    if (busy) return h('div', { className: 'foot' }, note('One of the two is still in a match. A rematch can begin when that is over.'), h('div', { className: 'buttons' }, button('To the match', () => app.go({ at: 'match' }), { first: true })));
    return h('div', { className: 'foot' }, anybody ? sentence(['They get ', { key: 'minutes', value: plan.minutes ?? 0, options: [[10, '10 minutes'], [20, '20 minutes'], [45, '45 minutes'], [90, '90 minutes'], [0, 'as long as they want', 'no limit']], say: minutes, own: { label: 'Any number of minutes', read } },
      ...(away.length ? ['. ', { key: 'back', value: plan.back, options: [['yes', `${away.map((x) => bookOf(x).name).join(' and ')} ${away.length > 1 ? 'are' : 'is'} asked back`], ['no', `${away.map((x) => bookOf(x).name).join(' and ')} ${away.length > 1 ? 'stay' : 'stays'} away`, 'the robot fights as it is']] }] : []), '. The store is open to both.'], (key, v) => { plan[key] = v; page(app, r, story, here); })
      : h('p', { className: 'sentence' }, 'Neither of the two who built them is here, so both fight as they are.'),
    h('div', { className: 'buttons' }, anybody ? button('Start the rematch', send, { first: true }) : button('Start the fight', () => app.say('fight', { a: two[0].id, b: two[1].id }), { first: true }), link('Not now', () => app.go({ at: 'result', id: r.id }))));
  };

  app.fill(h('div', { className: 'words report' },
    h('header', { className: 'top' }, h('h1', {}, wordFor('REMATCH', app.W * 0.5, L.narrow ? 2 : 3.6)),
      h('div', {}, h('p', { className: 'score' }, `${leads(led.names, led.score)}.`), h('p', {}, asked && app.agent(asked.agent) ? [dot(app.agent(asked.agent), 'small'), ` ${app.agent(asked.agent).name} asks for it.`] : story ? story.end.say : ''))),
    h('div', { className: `halves${running || two.every((x) => !x.agent) ? ' roomy' : ''}` }, side(0), side(1)), foot()));

  // Whoever is not here may have left a notebook: then they can be asked back
  if (!here.books && two.some((x) => !x.agent && !x.house)) { here.books = []; data.notebooks().then((list) => { if (mine !== here) return; here.books = list; page(app, r, story, here); }).catch(() => { /* then nobody can be asked back */ }); }

  app.when(async () => {
    const machines = await Promise.all(two.map((x) => machineOf(app, x.id))).catch(() => null);
    if (!machines || app.route !== r || !places[0].isConnected) return;
    machines.forEach((n, k) => dress(n, { lost: running || !story ? {} : story.lost(k, story.end.t) }));
    stand(app, machines.map((n, k) => ({ name: `rematch/${k}`, machine: n, node: places[k], az: k ? 57 : -57, el: 20 })));
    app.aside('rematch/0', 'rematch/1');
    app.redraw(app.was ? 250 : 60);
  });
  // the robots stand on the line their names stand on
  app.draw = (ink, k) => places.forEach((p, n) => {
    if (!app.figs[`rematch/${n}`] || L.narrow) return;
    const b = p.getBoundingClientRect();
    ink.colour(0.62).line(b.left, b.bottom + 2 * ink.u, b.left + b.width * k, b.bottom + 2 * ink.u, { w: 1.2 });
  });
  const sign = () => JSON.stringify([state.rematches, state.match?.phase, two.map((x) => makerOf(app, x.id)?.id), state.agents.map((a) => [a.id, a.status, a.note, a.robotId])]), seen = sign();
  app.changed = () => {
    const now = state.rematches.open.find((x) => two.every((y) => x.sides.some((s) => s.robot === y.id)));
    if (now && here.wishes?.length) { for (const w of here.wishes) app.say('say', w); here.wishes = null; }
    if (sign() !== seen && !app.leaf.querySelector('[aria-expanded=true]')) page(app, r, story, here);
  };
  let was = 0;
  app.tick = () => {
    const t = performance.now();
    if (t - was < 500) return false;
    was = t;
    for (const n of app.leaf.querySelectorAll('.now.left')) { const a = app.agent(n.dataset.agent), left = a && app.left(a); if (a && left !== null) n.textContent = `${clock(left)} left`; }
    return false;
  };
}
