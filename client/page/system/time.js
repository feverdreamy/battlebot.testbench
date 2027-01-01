// The one clock there is for building, the same for everybody. It stands in the bar on every page as long as somebody is here and no fight is on, and
// a click on it makes it longer or shorter, takes the limit away or ends it: at any moment, also when the time is over already (overtime).
import { h, link } from './pieces.js';
import { state, takesTime } from './state.js';
import { clock } from './words.js';

// { name, text, left (seconds, or null for no end), over }, or null when there is nothing to say about time
export function timeNow(app) {
  const here = state.agents.filter(takesTime), m = state.match;
  if (!here.length || (m && ['showing', 'computing'].includes(m.phase))) return null;
  const pending = state.rematches.open.flatMap((r) => r.sides.filter((s) => !s.done).map((s) => s.agent));
  const again = here.filter((a) => m?.rebuilding?.includes(a.id) || pending.includes(a.id)), own = (list) => list.map((a) => a.time).filter((t) => t?.until > Date.now()).sort((x, y) => y.until - x.until)[0];
  const t = again.length ? own(again) : own(here.filter((a) => a.time?.phase === 'finish')) ?? (state.clock?.until > Date.now() ? state.clock : own(here)), name = again.length ? 'To repair' : { finish: 'Last minute', grace: 'Extra time', store: 'In the store' }[t?.phase] ?? 'Time to build';
  if (t) { const left = Math.max(0, (t.until - Date.now()) / 1000); return { name, text: clock(left), left, over: false }; }
  if (!again.length && state.clock?.until) return { name, text: 'Over', left: 0, over: true };
  return { name, text: 'No limit', left: null, over: false };
}

// What the person can do with it. done: called after each of them
export function timeActs(app, { done = () => {} } = {}) {
  const now = timeNow(app), act = (text, minutes, more) => link(text, () => { app.say('time', { minutes }); done(); }, more);
  if (!now) return [];
  const tests = testAct(app, done);
  if (now.left === null) return [act('Give them 20 minutes', 20), act('Give them 45 minutes', 45), act('Give them 90 minutes', 90), tests];
  return [act('5 minutes more', 5), act('15 minutes more', 15), now.left > 6 * 60 && act('5 minutes less', -5), act('No limit', null), !now.over && act('Time is over', 0, { red: true }), tests].filter(Boolean);
}
// Testing is what they get stuck in: one click ends it for everybody, and what is being tested with it. In the last five minutes it is closed by itself
export const testAct = (app, done = () => {}) => { const { open } = state.testing; return link(open ? 'Stop all testing' : 'Allow testing again', () => { app.say('testing', { open: !open }); done(); }); };

// The clock in the bar, with what one can do with it above it
export function timeButton(app) {
  const name = h('span', {}), text = h('b', {}), panel = h('div', { className: 'panel', hidden: true });
  const shut = () => { panel.hidden = true; button.setAttribute('aria-expanded', 'false'); };
  const open = () => { panel.replaceChildren(h('p', {}, state.agents.filter(takesTime).length > 1 ? 'One clock, the same for everybody.' : 'How long they have to build.'), ...timeActs(app, { done: shut })); panel.hidden = false; button.setAttribute('aria-expanded', 'true'); };
  const button = h('button', { type: 'button', 'aria-expanded': 'false', onclick: () => (panel.hidden ? open() : shut()) }, name, text), node = h('div', { className: 'clock' }, button, panel);
  addEventListener('pointerdown', (e) => { if (!panel.hidden && !node.contains(e.target)) shut(); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { shut(); e.stopPropagation(); } }, true);
  node.fresh = () => {
    const now = timeNow(app);
    if (node.hidden !== !now) { node.hidden = !now; if (!now) shut(); }
    if (!now) return;
    const says = state.testing.open ? now.name : `${now.name}, no testing`;
    if (name.textContent !== says) name.textContent = says;
    if (text.textContent !== now.text) text.textContent = now.text;
    button.setAttribute('aria-label', `${now.name}: ${now.text}. Change it`);
    node.classList.toggle('late', now.over || (now.left !== null && now.left < 120));
  };
  return node;
}
