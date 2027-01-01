// What the agent has written down for itself, from the server (GET /notebook/<book>): one page for each opponent and pages about its own machines
// and its trade, the one written on last first. The page is in its own hand, with the machine it is about drawn from memory, as far as that machine
// is still known. Nobody else writes in here; whoever wants to tell the agent something does it on its page "Now".
//
//   #/bench/<agent>/notes/<page>      page: the id of the opponent's robot, or the subject
//   #/robot/<robot>/notes/<page>      the same book on the page of a robot that is kept (robot.js), also when its owner has long gone
import '../css/notebook.css';
import { enamelOf, h, link, note, rows } from '../system/pieces.js';
import { ago, clock, count } from '../system/words.js';
import { notebook } from '../system/data.js';
import { placeOf } from './places.js';
import { shapeIn, sketch } from './sketch.js';
import { handOf, written } from './writing.js';

const keyOf = (p) => p.foe ?? p.about.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const nameOf = (p) => p.about.replace(/\s*\(.*\)$/, '').replace(/^./, (c) => c.toUpperCase());

// Opponents first, each with what came of the fights against it. own: the ids of the robots its owner has built
export function pagesOf(app, pages, own) {
  return pages.map((p) => {
    const mine = new Set(own), fights = p.foe ? app.state.fights.filter((f) => (mine.has(f.a) && f.b === p.foe) || (mine.has(f.b) && f.a === p.foe)) : [];
    const results = fights.map((f) => {
      const won = f.how === 'no contest' ? 'No contest' : f.winner === null || f.winner === undefined ? 'A draw' : mine.has([f.a, f.b][f.winner]) ? 'Won' : 'Lost';
      return { won, text: `${won}${f.how === 'knockout' ? ` by knockout at ${clock(f.t)}` : f.how === 'points' ? ' on points' : ''}, ${ago(f.when)}`, id: f.id };
    });
    return { p, key: keyOf(p), name: nameOf(p), foe: p.foe, results, last: Math.max(0, ...p.notes.map((n) => n.at)), notes: [...p.notes].sort((a, b) => b.at - a.at) };
  }).filter((x) => x.notes.length).sort((a, b) => !!b.foe - !!a.foe || b.last - a.last);
}
// The machine a page is about, if it is still known
const machineOf = (app, id) => (app.machines[id] ? Promise.resolve(app.machines[id]) : app.machine(id).catch(() => null));

export const notes = {
  bare: true,                                                       // there is a notebook also while nothing stands on the bench
  pick: false,
  turns: null,
  books: {},
  open: (app, c) => (notes.has(c) ? 0.3 : null),
  foot: (app, c) => (notes.has(c) ? 'full' : 'words'),
  phone: { open: null },
  has(c) { return this.books[c.agent.book?.id]?.pages.length > 0; },
  key(app, { agent }) { return `${agent.book?.id}|${agent.book?.notes}|${this.books[agent.book?.id]?.stamp ?? 0}`; },
  // Nothing noted yet: what they are building stands there, as on the other pages
  dress(app, c) { app.robot(c.key); },
  // Who writes here: their face, close
  show(app, c) {
    const head = !app.detached && app.room.head(c.agent.id);
    if (!head || app.L.narrow) return app.show(`bench/${c.seat}`, { key: c.key, owner: true, el: 19, fill: 0.86, free: this.has(c) ? 'live' : 'both' });
    const box = head.clone(), size = box.getSize(box.min.clone());
    box.expandByVector(size.set(0.02, 0.02, 0.06));
    box.min.z -= 0.16;
    app.room.go(box, { az: -96, el: 9, fill: 0.8, free: app.free('live'), ms: app.was ? 1100 : 0, seat: c.seat });
    app.placed = { name: `bench/${c.seat}`, how: { key: c.key, owner: true, el: 12, fill: 0.86, free: 'live' }, ms: 0, route: app.route, since: performance.now() };
  },
  // Read again whenever somebody has written something
  fetch(app, c) {
    const { book } = c.agent, had = this.books[book?.id];
    if (!book?.id || (had && had.notes === book.notes)) return;
    const now = (this.books[book.id] = { ...(had ?? { pages: [], robots: [] }), notes: book.notes, asked: true });
    notebook(book.id).then((b) => { this.books[book.id] = { notes: book.notes, pages: b.pages ?? [], robots: b.robots ?? [], stamp: Date.now() }; }, (e) => { this.books[book.id] = { ...now, failed: e.message, stamp: Date.now() }; }).then(() => { if (c.again) return c.again(); if (app.route?.tab === 'notes' && app.route.id === c.agent.id) { app.SCREENS.bench.open(app, app.route, app.route, !had || app.pulled === null ? false : true); app.redraw(60); } });
  },
  words(app, c) {
    const { agent, r } = c, name = agent.name ?? 'They';
    this.fetch(app, c);
    const book = this.books[agent.book?.id];
    if (!agent.book?.id) return [note(`${name} has no notebook yet.`)];
    if (!book?.stamp) return [note('The notebook is on its way.')];
    if (book.failed) return [note(`The notebook could not be read: ${book.failed}`), link('Try again', () => { delete this.books[agent.book.id]; if (c.again) return c.again(); app.SCREENS.bench.open(app, app.route, app.route, true); })];
    const own = [...new Set([agent.robotId, ...book.robots.map((x) => x.id ?? x)].filter(Boolean))], pages = (this.pages = pagesOf(app, book.pages, own));
    this.on = pages.find((p) => p.key === r.part) ?? pages[0];
    if (!pages.length) return [h('p', {}, `${name} has not written anything down yet.`), note('What they learn from a test or a fight goes in here, and they read it again before they build the next robot.')];
    this.list = this.listed(app, c);
    return app.L.narrow ? [this.list, this.page(app, c)] : [this.list, note(`${count(pages.reduce((s, p) => s + p.notes.length, 0), 'note')}. ${name} keeps them for the next robot, and the next match.`)];
  },
  listed(app, { r }) {
    return this.pages.length > 1 && rows(this.pages.map((p) => ({
      name: p.name, more: `${count(p.notes.length, 'note')}, ${ago(p.last)}`, value: p.results[0]?.won.toLowerCase() ?? '', on: p === this.on, go: () => app.go({ at: r.at, id: r.id, tab: 'notes', part: p.key }, { replace: r.part !== undefined }),
    })));
  },
  beside(app, c) { return this.has(c) && this.on && !app.L.narrow ? this.page(app, c) : null; },

  page(app, c) {
    const { agent } = c, { L, W } = app, on = this.on, hand = handOf(agent.name ?? agent.label), pen = `color-mix(in oklab, ${enamelOf(agent)} 74%, white)`, about = on.foe ? `robot/${on.foe}` : c.m ? c.key : null;
    const x0 = L.narrow ? 0 : c.x0 ?? W * 0.3 + L.edge * 2, wide = L.narrow ? L.col : W - x0 - L.col - L.edge * 3.4, most = Math.min(wide, L.rem(40));
    const node = h('section', { className: 'page', style: `--pen:${pen};${L.narrow ? '' : `left:${x0}px;width:${wide}px`}`, 'aria-label': `What ${agent.name} wrote about ${on.name}` });
    const picture = h('div', { className: 'picture', style: `height:${Math.round(L.narrow ? wide * 0.7 : L.room * 0.4)}px` }), list = h('div', { className: 'written-notes' });
    const title = written(on.name, { hand, size: L.narrow || L.short ? 1.6 : 2, wide, under: on.name, fresh: !c.quiet, from: 0.05, weight: 0.105, className: 'title' });
    node.append(title, on.results.length ? h('p', { className: 'results' }, on.results.slice(0, 2).map((x) => h('span', {}, x.text))) : '', picture, list);
    const put = (model) => {
      let from = title.seconds + 0.25;
      const places = [];
      list.replaceChildren(...on.notes.map((n) => {
        const place = model && places.length < 3 ? placeOf(model, n.text, n.part) : null;
        const marked = place && !places.some((q) => q.word === place.word);
        if (marked) places.push(place);
        const text = written(n.text, { hand, size: L.narrow ? 1 : 1.18, wide: most, under: marked ? place.word : null, fresh: !c.quiet, from });
        from = Math.min(4, from + 0.5);
        return h('div', { className: 'one' }, text, h('p', { className: 'when' }, ago(n.at)));
      }));
      return places;
    };
    put(app.machines[about]?.model);
    app.when(async () => {
      const m = about && await machineOf(app, about);
      if (!node.isConnected || this.on !== on) return;
      if (!m) return picture.remove();                               // nobody knows any more what it looked like
      const marks = put(m.model), free = L.room - L.edge * 2 - (list.offsetHeight + list.offsetTop - picture.offsetTop - picture.offsetHeight) - picture.offsetTop - L.rem(1.5);
      const high = Math.min(shapeIn(app, m, wide, marks), L.narrow ? wide * 0.8 : Math.max(L.room * 0.32, Math.min(L.room * 0.6, free)));      // as large as the notes leave room for
      picture.style.height = `${Math.round(high)}px`;
      picture.replaceChildren(sketch(app, m, { w: Math.floor(wide), h: Math.floor(high), marks, hand, seed: on.name.length }));
    });
    this.node = node;
    return node;
  },

};
