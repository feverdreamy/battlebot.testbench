// The bar at the foot of the window, the same on every screen. Left: the section one is in, and the way to the other three. Then who is here,
// with what they do, and the one clock for all of them. Right: the places, and once each: inviting somebody, and the settings. All of it is always there,
// also in a tall window. It changes what is there and never builds it anew, so nothing flickers.
import { icon } from './icons.js';
import { dot, enamelOf, h } from './pieces.js';
import { FOUR, fourOf, limitsNow } from './rules.js';
import { clock, named } from './words.js';
import { state } from './state.js';
import { timeButton } from './time.js';
import { nowLine } from './now.js';
import { changedWhat, isReady, labelOf } from './readiness.js';

const PLACES = [['home', 'Workshop'], ['store', 'Store'], ['robots', 'Robots'], ['match', 'Match']];
const MATCH = new Set(['match', 'fight', 'result', 'rematch']);
const nodes = new Map();
let match = null, began = null, time = null, nowLineOf = null;

export const timeOf = (app, a) => {
  if (a.status === 'invited') return 'Invited';
  if (a.status === 'arriving') return 'On the way';
  if (a.status === 'fighting') return 'In the fight';
  if (isReady(a)) return 'Ready';
  if (a.status === 'gone') return 'Gone';
  const left = app.left(a);
  return a.time?.phase === 'out' ? 'Out of time' : left === null ? 'No limit' : left > 0 ? clock(left) : 'Time is over';
};
// How somebody stands, beside their name: the time is the same for everybody and has a clock of its own in the bar
export const standing = (app, a) => labelOf(a) || timeOf(app, a);
// Whether somebody really has stopped: their program has ended. The server says in the same place that a time is over, and then they still work
export const halted = (a) => !!a.error && !['designing', 'testing', 'fighting'].includes(a.status);
// What comes after the time is over, in one sentence
export const LATE = {
  grace: 'The time is over and nothing has passed inspection yet. They have a little more.', out: 'Out of time. The match goes on without them, and they may still finish.', free: 'Out of time. The match waits for them.',
};
// What nobody would see otherwise: that they read, look for something or measure. What they say about it themselves goes before that
const LOOKS = {
  catalogue: (x) => (x ? `looks for ${x} in the store` : 'looks round the store'), manual: () => 'reads the manual', notebook: () => 'is at the notebook', look: () => 'looks it over', measure: () => 'measures',
  script: () => 'works something out', design: () => 'goes over the plan', driver: () => 'is at the program', inspect: () => 'asks whether it would pass',
};
const plain = (x) => (x && x.length < 34 && /^[\w ,.]+$/.test(x) && !/_/.test(x) && (/ /.test(x) || !/\d/.test(x)) ? x : null);          // not a number out of a list
const looking = (b) => { const d = b?.does; return d && LOOKS[d.tool] && d.at >= b.noted && Date.now() - d.at < 25e3 ? LOOKS[d.tool](plain(d.about)) : ''; };
// Their own words about what they are at. Said some minutes ago they are not about now any more, and whoever is done has nothing left to go on with
const FRESH = 4 * 60e3, DONE = 40e3;
export const noteOf = (app, a) => {
  if (!a.note) return '';
  const b = app.benches[a.id], at = b?.log.find((l) => l.note && l.text?.slice(0, 60) === a.note.slice(0, 60))?.at ?? b?.noted ?? 0;          // whoever opens the page hears an old one for the first time
  if (at < Math.max(a.sectionAt ?? 0, a.changed?.at ?? 0)) return '';
  return Date.now() - at < (['ready', 'fighting', 'resting'].includes(a.status) ? DONE : FRESH) ? named(a.note, b?.model) : '';
};
// Somebody whose program has been started, or somebody who has read an invitation
export const comes = (a) => (a.launched ? `${a.label ?? a.name} has been started and is on the way in.` : 'Your agent has read the invitation and is on the way in.');
// What somebody does, in one line: that they have stopped, or their own words
export const doesOf = (app, a) => {
  const b = app.benches[a.id];
  if (halted(a)) return 'has stopped';
  const dresses = a.status !== 'fighting' && app.room?.doing(a.id)?.dresses;
  if (dresses) return dresses;                                            // the last act of building, also when the agent itself is ready already
  if (a.status === 'arriving' || a.status === 'invited') return a.model && a.model !== (a.name ?? a.label) ? a.model : '';
  if (b?.testing) return `tests: ${b.testing.title}`;
  if (a.status === 'testing') return 'gets a test ready';
  if (changedWhat(a)) return `changed ${changedWhat(a)}`;
  return (!['ready', 'fighting'].includes(a.status) && looking(b)) || noteOf(app, a) || (a.thinking ? 'thinks' : ['ready', 'fighting'].includes(a.status) && a.robot?.name ? `with ${a.robot.name}` : a.model || '');
};

export function strip(app) {
  const root = document.getElementById('strip'), r = app.route;
  if (!r) return;
  if (!root.firstChild) build(app, root);
  const crew = root.querySelector('.crew');
  for (const [id, n] of nodes) if (!state.agents.some((a) => a.id === id)) { n.remove(); nodes.delete(id); }
  for (const a of [...state.agents].sort((x, y) => x.bench - y.bench)) {
    let n = nodes.get(a.id);
    if (!n) {
      const time = h('b', {}), does = h('span', { className: 'does' }), name = h('span', {});
      n = h('button', { type: 'button', className: 'who', onclick: () => app.go({ at: 'bench', id: a.id }) }, dot(a), h('span', { className: 'name' }, h('kbd', {}, String(a.bench + 1)), name), time, does);
      nodes.set(a.id, Object.assign(n, { time, does, name_: name }));
      crew.append(n);
    }
    const t = standing(app, a), left = app.left(a), text = doesOf(app, a), name = a.name ?? a.label ?? 'Somebody';          // whoever stands at the door has not said a name yet
    if (n.name_.textContent !== name) n.name_.textContent = name;
    if (n.time.textContent !== t) n.time.textContent = t;
    if (n.does.textContent !== text) n.does.textContent = text;
    // the colour is said with the name, after the node was made, and may be said anew: every dot of theirs, wherever it stands
    if (n.enamel !== (n.enamel = enamelOf(a))) for (const d of document.querySelectorAll(`.dot[data-of="${a.id}"]`)) d.style.setProperty('--enamel', n.enamel);
    n.classList.toggle('ready', isReady(a));
    n.classList.toggle('late', halted(a) || a.time?.phase === 'out' || (left !== null && left < 120 && !isReady(a)));
    n.setAttribute('aria-label', [name, t, text].filter(Boolean).join(', '));
    current(n, r.id === a.id && r.at === 'bench');
  }
  for (const b of root.querySelectorAll('[data-at]')) current(b, b.dataset.at === r.at || (b.dataset.at === 'match' && MATCH.has(r.at)) || (b.dataset.at === 'robots' && r.at === 'robot') || (b.dataset.at === 'sections' && r.at === 'first'));
  const four = fourOf(limitsNow()), now = root.querySelector('.section');
  if (now.dataset.now !== four) { now.dataset.now = four; now.querySelector('b').textContent = FOUR.find((f) => f[0] === four)?.[1] ?? 'Small bots'; now.querySelector('.icon').replaceWith(icon(four)); }
  time.fresh();
  nowLineOf();
  // a fight that is on stands where the match stands, with its time
  const m = state.match, live = m && ['showing', 'computing'].includes(m.phase);
  if (began?.id !== m?.fightId || (live && m.phase !== began?.phase)) began = live ? { id: m.fightId, phase: m.phase } : null;
  const t = live && app.fightTime?.(m.fightId), text = !m ? 'Match' : live ? `Fight${m.bestOf > 1 ? ` ${m.round}` : ''}${t != null ? `, ${clock(t)}` : ''}` : m.phase === 'between' ? 'Between fights' : 'Match';
  if (match.textContent !== text) match.textContent = text;
  match.classList.toggle('on', !!live);
  root.querySelector('.ask').hidden = state.agents.filter((a) => a.status !== 'gone').length >= 4;
  root.classList.toggle('many', state.agents.length > 2);
  root.style.setProperty('--many', state.agents.length);
  document.body.classList.toggle('away', !!app.away);
}
const current = (n, on) => { if (on) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); };

function build(app, root) {
  const go = (at) => () => { const m = state.match; app.go(at === 'match' && m && ['showing', 'computing'].includes(m.phase) ? { at: 'fight', id: m.fightId } : { at }); };
  const item = ([at, name], className = '') => h('button', { type: 'button', className, 'data-at': at, onclick: go(at) }, icon(at), at === 'home' ? h('kbd', {}, '0') : at === 'store' ? h('kbd', {}, '9') : null, h('span', {}, name));
  const section = h('button', { type: 'button', className: 'section', 'data-at': 'sections', 'aria-label': 'The section you are in. Choose another one', onclick: go('sections') }, icon('bot/shop'), h('span', {}, 'Section'), h('b', {}), icon('open', 'opens'));
  root.append(
    section, h('div', { className: 'crew', role: 'group', 'aria-label': 'Who is here' }), time = timeButton(app),
    h('div', { className: 'places', role: 'group', 'aria-label': 'Places' }, PLACES.map((p) => item(p)), h('span', { className: 'gap' }),
      item(['invite', 'Invite'], 'ask'), item(['settings', 'Settings'], 'set')),
  );
  match = root.querySelector('[data-at=match] span');
  nowLineOf = nowLine(app, root);
  setInterval(() => { time.fresh(); nowLineOf(); }, 250);
}
