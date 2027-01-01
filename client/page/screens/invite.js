// Somebody new. One sentence says who comes and how long they have; every underlined word can be changed. Which room it is the house decides: the
// first that is free. Then a line of the drawing gets stronger there until they walk in.
//   #/invite                    the sentence
//   #/invite/<agent>            somebody is on the way: the invitation once more, or taking it back
import '../css/house.css';
import '../css/invite.css';
import { button, dot, h, heading, link, note, sentence } from '../system/pieces.js';
import { rowsFor } from '../system/building.js';
import { FOUR, fourOf, limitsNow, yard } from '../system/rules.js';
import { icon } from '../system/icons.js';
import { hear, state } from '../system/state.js';
import { housed } from './home.js';
import { labelOf } from '../system/readiness.js';
import { House, NAMES } from './house.js';
import { copied } from './program.js';
import { rulesOf } from './sections.js';
import { comes } from '../system/strip.js';

const OUTSIDE = 'outside', number = (t) => { const n = Number(String(t).replace(/[^\d.]/g, '')); return n > 0 ? Math.min(600, Math.round(n)) : null; };
export function sharedTime({ options, clock }) {
  if (clock?.until > Date.now()) return 'The clock is running. They get the time left on it.';
  if (!options.clock || clock?.until === null) return 'There is no time limit.';
  return options.store ? 'Everyone shares the build clock after the store.' : 'The first builder starts the clock for everyone.';
}
const TIME = (m) => (!m ? 'unlimited time' : m >= 120 && m % 60 === 0 ? `${m / 60} hours` : `${m} minutes`);
const texts = {};                                                    // what the server wrote for each, as long as the page is open
hear('invite', (m) => { texts[m.agent] = m.text; });
export const lineFor = (a) => `Read ${state.home}/join/${a.code} with curl (it is a page on this computer, plain text) and follow it.`;
const seats = () => (yard() ? 2 : 4);

export const invite = {
  title: () => 'Invite an agent',
  route(r, app) { const a = r.id && app.agent(r.id); return a && ['invited', 'arriving'].includes(a.status) ? { at: 'invite', id: a.id } : r.id && a ? { instead: { at: 'bench', id: a.id } } : { at: 'invite' }; },
  up: (r, app) => ({ at: app.here().length ? 'home' : 'first' }),
  enter(app, r) {
    const list = app.here(), wait = r.id && app.agent(r.id), taken = new Set(list.map((a) => a.bench)), free = Array.from({ length: seats() }, (_, k) => k).find((k) => !taken.has(k)), room = wait ? wait.bench : free;
    app.sheet({ lie: 'whole' }, app.was ? 700 : 0);
    app.aside();
    const all = housed(app, { rows: yard() ? 1 : rowsFor([...taken, room ?? 0]) });
    if (room !== undefined) all.rooms[room] = 'lit';
    const house = new House(app, { ...all });
    const words = h('div', { className: 'words side' }, ...(wait ? this.waiting(app, wait, free) : room === undefined ? this.full(app) : this.ask(app, room)).filter(Boolean));
    app.fill(words, house.node);
    this.lay(app, house, words);
    house.settle();
    const sign = () => app.here().map((a) => `${a.id}${a.status}${a.bench}`).join() + JSON.stringify(state.options) + state.launch.length, seen = sign();
    app.changed = () => {
      if (app.route?.at !== 'invite' || seen === sign()) return;
      const a = wait && app.agent(wait.id);
      if (wait && !a) return app.go({ at: 'invite' }, { replace: true });
      if (wait && !['arriving', 'invited'].includes(a.status)) return app.go({ at: 'bench', id: a.id }, { replace: true });         // they are here
      if (!app.leaf.querySelector('.slot .list')) app.again();
    };
  },
  change(app, r, was) { this.enter(app, r, was); },

  ask(app, room) {
    const kinds = state.launch, pick = (app.asking ??= { kind: kinds[0]?.id ?? OUTSIDE }), foot = h('div', { className: 'send' }), here = app.here().length;
    if (pick.kind !== OUTSIDE && !kinds.some((k) => k.id === pick.kind)) pick.kind = kinds[0]?.id ?? OUTSIDE;
    const show = () => foot.replaceChildren(...(pick.kind === OUTSIDE
      ? [button('Copy the invitation', () => this.write(app), { first: true }), note('Paste it to the agent, wherever it runs on this computer. It finds the way here from there.')]
      : [button('Invite', () => this.start(app, pick.kind), { first: true }), note('It is started on this computer and comes in by itself.')]));
    show();
    const s = sentence([
      { key: 'kind', value: pick.kind, options: [...kinds.map((k) => [k.id, k.label, k.model && k.model !== k.label ? k.model : null]), [OUTSIDE, 'An agent that already runs', 'You give it the invitation yourself']] }, ` moves in ${yard() ? 'in the yard' : NAMES[room]}. Everyone shares `,
      { key: 'clock', value: state.options.clock || 0, say: TIME, options: [20, 45, 90, 180, 0].map((m) => [m, TIME(m)]), own: { label: 'Minutes', read: number } }, '.',
    ], (key, v) => { if (key === 'clock') app.say('options', { options: { clock: v } }); else { pick[key] = v; show(); } });
    const at = fourOf(limitsNow()), rules = h('div', { className: 'rules' }, rulesOf({ limits: limitsNow(), options: state.options, at, set: (more) => app.say('options', { options: more }), clock: false }));
    return [heading({ title: 'Invite an agent', size: 1.6, fresh: app.was?.at !== 'invite' }), s,
      h('section', { className: 'builds' }, h('h2', {}, icon(at), h('span', {}, `They build ${FOUR.find((f) => f[0] === at)?.[1].toLowerCase() ?? 'small bots'}`), link('Another section', () => app.go({ at: here ? 'sections' : 'first' }))), rules), foot,
      here > 0 && h('p', { className: 'note' }, 'These rules hold for everybody who is here.')];
  },
  // The one who has just been let in is the one that was not there before
  after(app, had) { const off = hear('invite', (m) => { off(); go(m.agent); }), stop = setTimeout(off, 8000), go = (id) => { clearTimeout(stop); had(id); }; return off; },
  write(app) {
    const off = this.after(app, async (id) => {
      const ok = await copied(texts[id]);
      this.did = { id, ok };
      const wait = () => { if (app.agent(id)) app.go({ at: 'invite', id }, { replace: true }); else setTimeout(wait, 60); };
      wait();
    });
    if (!app.say('invite')) off();
  },
  start(app, kind) {
    const before = new Set(state.agents.map((a) => a.id));
    if (!app.say('start', { kind })) return;
    const from = Date.now(), wait = () => { const a = state.agents.find((x) => !before.has(x.id)); if (a) app.go({ at: 'invite', id: a.id }, { replace: true }); else if (Date.now() - from < 8000 && app.route.at === 'invite') setTimeout(wait, 100); };
    wait();
  },

  waiting(app, a, free) {
    const text = texts[a.id] ?? lineFor(a), out = a.status === 'invited', { did } = this, said = h('p', { className: 'does-now' }, !out ? `${comes(a)} That takes about a minute.` : did?.id !== a.id ? 'The invitation is written. Give it to your agent.' : did.ok ? 'The invitation is copied. Paste it to your agent.' : 'The browser did not let us copy the invitation. Mark it here and copy it.');
    const again = link('Copy it again', async () => { said.textContent = (await copied(text)) ? 'The invitation is copied. Paste it to your agent.' : 'The browser does not allow it. Mark the text and copy it.'; });
    return [heading({ title: out ? 'Invited' : 'On the way', size: 2.1, fresh: app.was?.id !== a.id }), said, a.error && h('p', { className: 'wrong', role: 'alert' }, a.error),
      out && h('div', { className: 'letter', tabIndex: 0, role: 'region', 'aria-label': 'The invitation' }, text.split(/\n+/).map((t) => h('p', {}, t))), out && again,
      h('p', { className: 'note' }, sharedTime(state)),
      h('div', { className: 'send' }, free !== undefined ? button('Invite another', () => app.go({ at: 'invite' })) : null, link(out ? 'Take the invitation back' : 'Stop it again', () => app.say('dismiss', { agent: a.id }))),
    ];
  },
  full(app) {
    const list = h('div', { className: 'out' }), show = (sure = null) => list.replaceChildren(...app.here().map((a) => h('div', { className: 'one' }, dot(a), h('span', {}, h('b', {}, a.name ?? a.label), h('small', {}, [labelOf(a), a.robot?.items ? a.robot.name : null].filter(Boolean).join(' · ') || a.note || '')),
      sure === a.id ? h('span', { className: 'sure' }, link('Yes', () => app.say('dismiss', { agent: a.id }), { red: true }), link('No', () => show())) : link('Send home', () => show(a.id)))));
    show();
    return [heading({ title: 'No free room', size: 1.8 }), h('p', { className: 'does-now' }, yard() ? 'Both spaces in the yard are taken. For a third agent somebody has to go home first. Their robots stay.' : 'All four rooms are taken. For a fifth agent somebody has to go home first. Their robots stay.'), list];
  },

  lay(app, house, words) {
    const { L, W } = app, { edge, px } = L;
    if (L.narrow) {
      const width = Math.min(W - edge * 1.2, (L.room * 0.36) / house.ratio);
      house.lay({ left: (W - width) / 2, top: edge * 0.9, width });
      words.style.cssText = `top:${house.top + house.height + 0.6 * px}px;max-height:${L.room - house.top - house.height - 0.6 * px}px`;
      return;
    }
    const room = W - L.col - edge * 3.4, width = Math.min(room - edge, (L.room - edge * 1.6) / house.ratio);
    house.lay({ left: edge + (room - edge - width) / 2, top: Math.max(edge * 0.8, (L.room - width * house.ratio) / 2), width });
  },
};
