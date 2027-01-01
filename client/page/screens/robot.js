// One robot that is kept: every fight it has fought, the program that drives it, and what whoever built it has written down.
//   #/robot/<robot>[/fights | /program | /notes[/<page>]]
// What can be done with it stands under the list: bring its builder back, or take it off the list for good.
import '../css/robots.css';
import '../css/program.css';
import { dot, h, heading, link, note, place, tabs } from '../system/pieces.js';
import { notebooks } from '../system/data.js';
import { sizes } from '../system/stage.js';
import { ago, clock } from '../system/words.js';
import { notes } from './notebook.js';
import { cameOf, coming, dress, machineOf, makerOf, whole } from './pair.js';
import { about, codeOf, copied } from './program.js';
import { robots, VIEW } from './robots.js';

const TABS = [{ id: 'fights', name: 'Fights' }, { id: 'program', name: 'Program' }, { id: 'notes', name: 'Notebook' }];

export const robot = {
  title: (app, r) => app.state.robots.find((b) => b.id === r.id)?.name ?? 'Robots',
  route: (r, app) => (app.state.robots.some((b) => b.id === r.id) ? { ...r, tab: TABS.some((t) => t.id === r.tab) ? r.tab : 'fights' } : { instead: { at: 'robots' } }),
  up: (r) => ({ at: 'robots', id: 'see', tab: r.id }),
  enter(app, r) {
    const mine = (this.now = {}), bot = app.state.robots.find((b) => b.id === r.id), { L } = app, same = app.was?.at === 'robots' && app.was.tab === r.id;
    app.sheet({ lie: 'whole' }, app.was ? 760 : 0);
    app.draw = null;
    const maker = makerOf(app, bot.id), node = h('div', { className: 'words side' });
    const head = heading({ title: bot.name, size: 1.9, back: ['Robots', () => app.up()] }), by = h('p', { className: 'by' }, maker && dot(maker), bot.house ? 'House robot' : `Built by ${bot.by}, ${ago(bot.made)}`);
    const bar = tabs(TABS.map((t) => ({ id: t.id, name: t.name })), r.tab, (tab) => app.go({ at: 'robot', id: r.id, tab }, { replace: true }));
    app.fill(node);
    const show = (inside, beside = null) => {
      if (this.now !== mine) return;
      node.replaceChildren(head, by, bar, ...inside.filter(Boolean), ...(L.narrow && beside ? [beside] : []));
      if (!L.narrow && beside) {                                      // where the robot stood stands its program now, or its notebook
        app.leaf.querySelector('.place.robot')?.remove();
        app.draw = null;
        app.leaf.firstChild.append(beside);
      } else if (!L.narrow || (r.tab === 'fights' && app.state.fights.filter((f) => f.a === bot.id || f.b === bot.id).length < 3)) this.stand(app, bot, same || app.was?.at === 'robot');
      if (beside || !app.leaf.querySelector('.place.robot')) app.aside();
    };
    this[r.tab](app, r, bot, show);
    const sign = () => `${app.state.fights[0]?.id}${bot.rev}${makerOf(app, bot.id)?.status}${app.agent(maker?.id)?.book?.notes}`, seen = sign();
    app.changed = () => {
      if (this.now !== mine) return;
      if (!app.state.robots.some((b) => b.id === r.id)) return app.go({ at: 'robots' }, { replace: true });
      if (sign() !== seen) this.change(app, app.route, app.route);
    };
  },
  change(app, r, was) { for (const n of app.leaf.firstChild?.querySelectorAll('.page, .sheet-of-code, .place.robot') ?? []) n.remove(); this.enter(app, r, was); },
  leave() { this.now = null; },

  // The robot itself, large, where it stood on the page before
  stand(app, bot, still) {
    const at = robots.turns(app, place('robot', bot.name), 'one'), mine = this.now;
    app.leaf.firstChild.prepend(at);
    app.when(async () => {
      const here = coming(at), m = await machineOf(app, bot.id).catch(() => null);
      here();
      if (this.now !== mine || !at.isConnected) return;
      if (!m) return at.replaceChildren(note('The drawing of this robot did not come.'));
      app.aside('one');
      dress(m, { real: still });
      m.drawing.drawn = 1;
      const old = still && app.figs.one, from = old && { x: old.x, y: old.y, size: old.size }, f = app.put('one', m, at, { ...VIEW, pen: [1.1, 2.5].map((w) => w * Math.max(1, app.L.u)) });
      robots.room(app, f, m.drawing.box);
      if (from) { const to = { x: f.x, y: f.y, size: f.size }; Object.assign(f, from); app.glide.to(f, to, 300); }          // from where it stood to where it has room for its measures
      app.draw = (ink, k) => sizes(app, ink, 'one', m.drawing.box, k, { off: 46 });
      app.redraw(200);
      await app.paper.warm(m);
      if (this.now !== mine || f.machine !== m) return;
      f.metal = whole(m);
      dress(m, { real: true });
      app.wake();
    });
  },

  fights(app, r, bot, show) {
    const all = app.state.fights.filter((f) => f.a === bot.id || f.b === bot.id).sort((x, y) => y.when - x.when), many = app.state.fights.length;
    const list = h('div', { className: 'rows fights' }, all.map((f) => {
      const c = cameOf(f, bot.id);
      return h('button', { type: 'button', className: 'row', onclick: () => app.go({ at: 'fight', id: f.id }) }, h('span', { className: 'what' }, c.text, h('small', {}, `${c.how}${f.how === 'knockout' ? ` at ${clock(f.t)}` : ''}${f.bestOf > 1 ? `, round ${f.round}` : ''}, ${ago(f.when)}`)), h('span', { className: 'much' }, 'See it again'));
    }));
    const drew = bot.draws ? `, ${bot.draws} drawn` : '';
    show([all.length ? h('p', { className: 'does-now' }, `${bot.wins} won, ${bot.losses} lost${drew}.`) : h('p', { className: 'does-now' }, 'It has not fought yet.'), list,
      all.length < bot.wins + bot.losses + (bot.draws ?? 0) && many >= 100 && note('Only the last hundred fights of everybody are kept to be seen again.'), this.acts(app, bot)]);
  },

  async program(app, r, bot, show) {
    show([note('The program is on its way.')]);
    const m = await machineOf(app, bot.id).catch(() => null), code = m?.model.program;
    if (!m) return show([note('The program did not come.'), link('Try again', () => this.change(app, r, r))]);
    if (code === undefined) return show([note('The server does not say how this robot is programmed.')]);          // a server from before the page
    show([...about(code, m.model), code && link('Copy the program', async (e) => { const b = e.currentTarget; b.textContent = await copied(code) ? 'Copied' : 'The browser does not allow it. Mark the text and copy it.'; })],
      code ? (app.L.narrow ? codeOf(code) : h('div', { className: 'sheet-of-code', style: `left:${app.L.edge}px;width:${app.W - app.L.col - app.L.edge * 5}px` }, codeOf(code))) : null);
  },

  // The book of whoever built it, also long after they have gone
  async notes(app, r, bot, show) {
    if (bot.house) return show([h('p', {}, 'Nobody has a notebook about a house robot. It belongs to the workshop.')]);
    if (!this.books || this.books.stamp !== app.state.fights[0]?.id) show([note('The notebook is on its way.')]);
    const list = await notebooks().catch(() => null), maker = makerOf(app, bot.id);
    if (!list) return show([note('The notebook did not come.'), link('Try again', () => this.change(app, r, r))]);
    this.books = { stamp: app.state.fights[0]?.id };
    const book = list.find((b) => b.id === maker?.book?.id) ?? list.find((b) => (b.robots ?? []).some((x) => (x.id ?? x) === bot.id));
    if (!book) return show([h('p', {}, `${bot.by} has not kept a notebook.`)]);
    const c = { r, agent: { ...(maker ?? { bench: 0, colour: bot.colour }), id: maker?.id ?? bot.id, name: book.name ?? bot.by, book: { id: book.id, notes: book.notes }, robotId: bot.id }, m: null, key: `robot/${bot.id}`, quiet: false, x0: app.L.edge * 1.6 };
    const write = () => show([...notes.words(app, c)].filter(Boolean), notes.beside(app, c));
    c.again = write;
    write();
  },

  // Bring its builder back, or take it off the list: what cannot be undone asks once more
  acts(app, bot) {
    if (bot.house) return null;
    const maker = makerOf(app, bot.id), node = h('div', { className: 'do-with' });
    const usual = () => node.replaceChildren(...[
      link('Put it in a match', () => app.go({ at: 'match', id: bot.id })),
      !maker && link(`Bring ${bot.by} back to build on`, () => { if (app.say('fetch', { robot: bot.id })) app.tell(`${bot.by} is being called.`); }),
      link('Take it off the list', () => { node.replaceChildren(h('p', {}, `${bot.name} goes for good. Its fights can still be seen.`), h('div', { className: 'two' }, link('Take it off', () => { app.say('scrap', { robot: bot.id }); usual(); }, { red: true }), link('Keep it', usual))); node.querySelector('button').focus(); }),
    ].filter(Boolean));
    usual();
    return node;
  },
};
