// All robots there are. One stands on the paper in metal and can be turned; the list beside it says by whom each was built and how it did.
// Its fights, its program and the notebook of whoever built it are on a page of their own (robot.js).
//   #/robots/see/<robot> · #/robots/compare/<robot>[/<other>]
import '../css/robots.css';
import { button, dot, h, heading, link, place, wordFor } from '../system/pieces.js';
import { sizes } from '../system/stage.js';
import { ago, kg, usd } from '../system/words.js';
import { Vector3 } from 'three';
import { cameOf, coming, dress, machineOf, makerOf, rested, stand, whole } from './pair.js';

// Whoever has fought three times has a place in the order; the others are new and stand below them
export const fought = (b) => b.wins + b.losses + (b.draws ?? 0), isNew = (b) => !b.house && fought(b) < 3;
export const best = (list) => [...list].sort((a, b) => isNew(a) - isNew(b) || (b.elo ?? 0) - (a.elo ?? 0) || b.wins - b.losses - a.wins + a.losses);
const record = (b) => (b.wins || b.losses ? `${b.wins} won, ${b.losses} lost${b.draws ? `, ${b.draws} drawn` : ''}` : b.draws ? `${b.draws} drawn` : 'has not fought yet');
const list_ = (app) => app.state.robots;
export const VIEW = { az: 46, el: 17, flat: 0.35 }, prints = new Map();
let turned = null;

export const robots = {
  title: (app, r) => (r.id === 'compare' ? 'Compare' : app.state.robots.find((b) => b.id === r.tab)?.name),
  up: (r) => (r.id === 'compare' ? { at: 'robots', id: 'see', tab: r.tab } : null),
  route(r, app) {
    const has = (id) => app.state.robots.some((b) => b.id === id), first = best(app.state.robots.filter((b) => !b.house))[0] ?? app.state.robots[0];
    if (r.id === 'compare' && has(r.tab)) return { ...r, part: has(r.part) && r.part !== r.tab ? r.part : undefined };
    return { at: 'robots', id: 'see', tab: has(r.tab) ? r.tab : first?.id };
  },
  enter(app, r) {
    this.now = {};
    const list = app.state.robots, a = list.find((b) => b.id === r.tab), two = r.id === 'compare', b = two && list.find((x) => x.id === r.part);
    app.sheet({ lie: 'whole' }, app.was ? 760 : 0);
    if (!a) return app.fill(h('div', { className: 'words wide' }, heading({ title: 'Robots', size: 2.1 }), h('p', { className: 'does-now' }, 'There is no robot yet. An agent has to build the first one.'), app.here().length < 4 && h('p', { className: 'first-one' }, button('Invite an agent', () => app.go({ at: 'invite' })))));
    app.fill(...(b ? this.both(app, a, b) : this.one(app, a, two)), this.list(app, r, a, b, two));
    const last = app.leaf.querySelector('.latest');
    if (last && last.scrollWidth > last.clientWidth + 1) last.remove();              // no room for whole lines between the numbers and the buttons: they are one click away
    this.draw(app, a, b);
    // one more robot, or a fight has been fought: the list is written anew
    const mine = this.now, sign = () => list_(app).map((x) => `${x.id}${x.rev}${x.wins}${x.losses}${x.draws}${x.mass}`).join() + app.state.fights[0]?.id, seen = sign();
    app.changed = () => { if (this.now === mine && sign() !== seen) this.change(app, app.route, app.route); };
  },
  change(app, r, was) {
    const n = app.leaf.querySelector('.words'), y = n?.scrollTop ?? 0;
    app.draw = null;
    this.enter(app, r, was);
    const now = app.leaf.querySelector('.words');
    if (now) now.scrollTop = y;
  },
  leave() { this.now = null; this.seen?.disconnect(); },

  // ---- the list: who built it, and how it did. The robots of the house are for practice, and stand apart
  list(app, r, a, b, two) {
    const own = best(app.state.robots.filter((x) => !x.house)), house = best(app.state.robots.filter((x) => x.house)), pick = two && !b, { L } = app;
    const each = L.narrow ? 4 : Math.max(3.5, Math.min(4.1, (L.room / L.px - (two ? 14.6 : 12.8)) / app.state.robots.length));                 // a few fit under one another, many are scrolled
    const seen = (this.seen = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) { seen.unobserve(e.target); this.small(app, e.target.bot, e.target); } }, { rootMargin: '20% 0px' }));
    const line = (x) => {
      const agent = makerOf(app, x.id), pic = h('span', { className: 'pic' }), at = x === a ? 'on' : x === b ? 'on' : '';
      const go = two ? () => x !== a && app.go({ at: 'robots', id: 'compare', tab: a.id, part: x.id }, { replace: !!b }) : () => app.go({ at: 'robots', id: 'see', tab: x.id }, { replace: true });
      pic.bot = x;
      app.when(() => seen.observe(pic));
      return h('button', { type: 'button', className: `bot ${at}`, 'aria-current': x === a || x === b ? 'true' : null, disabled: two && x === a, onclick: go }, pic, h('span', { className: 'whose' }, h('b', {}, x.name), h('span', { className: 'by' }, agent && dot(agent), x.house ? 'House robot' : `by ${x.by}`)), h('span', { className: 'did' }, record(x)));
    };
    return h('div', { className: 'words side', style: `--each:${each}rem` }, two
      ? heading({ title: pick ? 'With which?' : 'Compare', size: 1.9, back: [a.name, () => app.go({ at: 'robots', id: 'see', tab: a.id })] })
      : heading({ title: 'Robots', size: 1.9 }),
    h('section', {}, h('h2', {}, 'Built by agents, the best first'), own.length ? own.map(line) : h('p', { className: 'note none' }, 'None is finished yet.')), house.length > 0 && h('section', {}, h('h2', {}, 'House robots, to practise against'), house.map(line)));
  },
  // Small drawings, all at one scale, made once
  async small(app, x, pic) {
    const { px } = app.L, w = 7.4 * px, high = 3.75 * px, key = `${x.id}/${x.rev}/${x.made}/${Math.round(px * 10)}`, mine = this.now;
    if (!prints.has(key)) prints.set(key, (async () => { await new Promise((go) => app.when(go)); const m = await machineOf(app, x.id); await new Promise(requestAnimationFrame); return m ? rested(m, () => app.print(m, { w, h: high, az: 46, el: 17, flat: 0.5, ...small(app, m, w, high), pen: [0.3, 0.8] })) : null; })());
    const print = await prints.get(key).catch(() => null);
    if (print && this.now === mine) pic.replaceChildren(copy(print));
  },

  // ---- one of them
  one(app, a, two) {
    const agent = makerOf(app, a.id), rank = best(app.state.robots.filter((x) => !x.house)).indexOf(a), { L } = app, room = L.narrow ? app.W - L.edge * 2 : app.W - L.col - L.edge * 4.5, all = app.state.fights.filter((f) => f.a === a.id || f.b === a.id).sort((x, y) => y.when - x.when);
    const more = (tab) => app.go({ at: 'robot', id: a.id, tab });
    const wide = (app.W - L.col - L.edge * 4) / L.px > (agent ? 72 : 63);          // rem: only then there is room for the last fights between the numbers and the buttons. They are one click away in any case
    return [h('header', { className: 'names' }, wordFor(a.name.toUpperCase(), room, L.narrow ? 2.4 : 4.6), h('p', { className: 'by' }, agent && dot(agent), a.house ? 'House robot, to practise against' : `Built by ${a.by}${a.model ? `, ${a.model}` : ''}.${rank === 0 && !isNew(a) ? ' The best so far.' : ''}`), !L.narrow && a.about && h('p', { className: 'about' }, a.about)),
      this.turns(app, place('robot', a.name), 'one'),
      h('div', { className: 'foot' }, h('dl', { className: 'four' }, [['Weight', kg(a.mass)], ['Price', usd(a.price)], ['Won', String(a.wins)], ['Lost', String(a.losses)]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
        wide && !L.narrow && h('div', { className: 'latest' }, h('h2', {}, all.length ? 'Its last fights' : 'It has not fought yet'), all.slice(0, L.short ? 2 : 3).map((f) => { const c = cameOf(f, a.id); return link(`${c.text}, ${c.how}, ${ago(f.when)}`, () => app.go({ at: 'fight', id: f.id })); })),
        h('div', { className: 'acts' }, button('Put it in a match', () => app.go({ at: 'match', id: a.id }), { first: true }), link(all.length ? 'Fights, program, notebook' : 'Program, notebook', () => more(all.length ? 'fights' : 'program')), !two && link(L.narrow ? 'Compare' : 'Compare it', () => app.go({ at: 'robots', id: 'compare', tab: a.id })), agent && link(`To ${agent.name}’s bench`, () => app.go({ at: 'bench', id: agent.id })))),
    ];
  },
  // ---- two of them, at one scale, and what counts in the box beside each other. What was never measured is left out
  both(app, a, b) {
    const met = app.state.fights.filter((f) => [f.a, f.b].includes(a.id) && [f.a, f.b].includes(b.id)), won = met.filter((f) => [f.a, f.b][f.winner] === a.id).length, half = app.L.narrow ? (app.W - app.L.edge * 3) / 2 : (app.W - app.L.col - app.L.edge * 6) / 2;
    const name = (x, side) => h('header', { className: `corner ${side}` }, wordFor(x.name.toUpperCase(), half, app.L.narrow ? 1.5 : 2.8), h('p', { className: 'by' }, makerOf(app, x.id) && dot(makerOf(app, x.id)), x.house ? 'House robot' : `by ${x.by}`));
    const line = (what, p, q, say) => (p === null || p === undefined) && (q === null || q === undefined) ? null : h('div', { className: 'pair' }, h('b', {}, p === null || p === undefined ? 'not measured' : say(p)), h('span', {}, what), h('b', {}, q === null || q === undefined ? 'not measured' : say(q)));
    const pairs = h('div', { className: 'pairs' }), size = (x) => (x.size ? x.size.map((v) => Math.round(v)).join(' × ') : null);
    const write = (p = {}, q = {}) => pairs.replaceChildren(...[line('Weight', a.mass, b.mass, kg), line('Price', a.price, b.price, usd), line('Size in mm', size(a), size(b), String), line('Parts', p.parts, q.parts, String), line('Steel in it', p.steel, q.steel, (v) => (v ? kg(v) : 'none')), line('Won', a.wins, b.wins, String), line('Lost', a.losses, b.losses, String)].filter(Boolean));
    write();
    const mine = this.now, of = (m) => ({ parts: m.model.items.filter((i) => !i.sticker).length, steel: steelOf(m.model) });
    app.when(async () => { const [m, o] = await Promise.all([a, b].map((x) => machineOf(app, x.id).catch(() => null))); if (this.now === mine && m && o) write(of(m), of(o)); });
    const between = !met.length ? 'They have not fought each other yet.' : met.length === 1 ? `They fought once. ${met[0].winner === null || met[0].winner === undefined ? 'Nobody' : won ? a.name : b.name} won.` : `They fought ${met.length} times. ${a.name} won ${won} of them.`;
    return [name(a, 'a'), name(b, 'b'), this.turns(app, place('robot a', a.name), 'one'), this.turns(app, place('robot b', b.name), 'two'),
      h('div', { className: 'foot' }, pairs,
        h('div', { className: 'acts' }, button('Let them fight', () => { app.pair = { a: a.id, b: b.id, mine: { a: true, b: true } }; app.go({ at: 'match', id: a.id }); }, { first: true }), h('p', { className: 'told' }, between)))];
  },
  // Pull it round with the pointer
  turns(app, node, name) {
    let from = null;
    node.addEventListener('pointerdown', (e) => { const f = app.figs[name]; if (!f) return; from = { x: e.clientX, y: e.clientY, az: f.az, el: f.el }; node.setPointerCapture(e.pointerId); app.glide.stop(f, 'az', 'el'); });
    node.addEventListener('pointermove', (e) => { const f = app.figs[name]; if (!from || !f) return; f.az = from.az - (e.clientX - from.x) * 0.35; f.el = Math.max(-20, Math.min(85, from.el + (e.clientY - from.y) * 0.3)); app.wake(); });
    for (const t of ['pointerup', 'pointercancel']) node.addEventListener(t, () => { from = null; });
    return node;
  },
  // A round robot is smaller than the box round it: the measures need room as well
  room(app, f, { min, max }) {
    const { L } = app, left = L.edge * (L.narrow ? 1 : 1.6), right = L.narrow ? app.W - left : app.W - L.col - L.edge * 4.4, off = (L.narrow ? 30 : 58) * L.u;
    const span = () => { const see = app.paper.seer(f), x = [min.x, max.x].flatMap((i) => [min.y, max.y].map((j) => see([i, j, min.z])[0])); return [Math.min(...x) - off * 0.5, Math.max(...x) + off]; };
    let [p, q] = span();
    if (q - p > right - left) { f.size *= (right - left) / (q - p); [p, q] = span(); }
    f.x += Math.max(0, left - p) - Math.max(0, q - right);
    // and none of them reaches down to what is written at the foot
    const foot = app.leaf.querySelector('.foot')?.getBoundingClientRect().top, names = app.leaf.querySelector('.names')?.getBoundingClientRect().bottom;
    if (!foot || !names || L.narrow) return;
    const high = () => { const see = app.paper.seer(f), y = [min.z, max.z].map((z) => [min.x, max.x].flatMap((i) => [min.y, max.y].map((j) => see([i, j, z])[1]))); return [Math.min(...y[1]), Math.max(...y[0]) + off * 1.1]; }, up = names + 10 * L.u, down = foot - 6 * L.u;
    let [t, u] = high();
    if (u - t > down - up) { f.size *= (down - up) / (u - t); [t, u] = high(); }
    f.y += Math.max(0, up - t) - Math.max(0, u - down);
  },
  async draw(app, a, b) {
    const mine = this.now, nodes = [...app.leaf.querySelectorAll('.place.robot')], key = b ? `${a.id}+${b.id}` : a.id, again = turned === key;
    turned = key;
    app.aside(...(b ? ['one', 'two'] : ['one']));
    app.when(async () => {
      const here = coming(...nodes), [m, o] = await Promise.all([a, b].map((x) => x && machineOf(app, x.id).catch(() => null)));
      here();
      if (this.now !== mine || !nodes[0]?.isConnected) return;
      if (!m || (b && !o)) return nodes[m ? 1 : 0].replaceChildren(h('p', { className: 'note' }, 'The drawing of this robot did not come.'));
      const list = b ? [{ name: 'one', machine: m, node: nodes[0], az: 38, el: 12 }, { name: 'two', machine: o, node: nodes[1], az: 142, el: 12 }] : [{ name: 'one', machine: m, node: nodes[0], ...VIEW }];
      for (const s of list) { dress(s.machine, {}); s.machine.drawing.drawn = again ? 1 : 0; if (!again) app.glide.to(s.machine.drawing, { drawn: 1 }, 1000, { ease: (k) => k }); }
      const figs = b ? stand(app, list, 0) : [app.put('one', m, nodes[0], { ...VIEW, pen: [1.1, 2.5].map((w) => w * Math.max(1, app.L.u)) }, 0)];
      for (const f of figs ?? []) f.metal = null;
      if (!b) this.room(app, figs[0], m.drawing.box);
      app.draw = (ink, k) => { if (!b) sizes(app, ink, 'one', m.drawing.box, k, { off: app.L.narrow ? 22 : 46 }); };
      app.redraw(700);
      setTimeout(async () => {
        await Promise.all(list.map((s) => app.paper.warm(s.machine)));              // the lines stay until the metal can be drawn
        if (this.now !== mine) return;
        list.forEach((s) => { const f = app.figs[s.name]; if (f?.machine !== s.machine) return; f.metal = whole(s.machine); dress(s.machine, { real: true }); });
        app.wake();
      }, again || app.glide.calm ? 30 : 1150);
    });
  },
};
// How much of it is steel. Nothing where nobody says what the parts are made of
const steelOf = (model) => (model.items.some((i) => i.material) ? model.items.filter((i) => /steel|ar500|hardox|^s7|iron/.test(i.material ?? '')).reduce((n, i) => n + i.mass, 0) : null);
// Small drawings at one scale, as long as they are of one size; a yard machine beside a small one is only as large as its place
const small = (app, m, w, high) => { const f = app.paper.fit(m, { az: 46, el: 17, flat: 0.5 }, w, high), s = m.box.getSize(new Vector3()); return { size: f.size * Math.min(1, 0.55 + 0.45 * Math.min(1, Math.max(s.x, s.y) / 620)) }; };
const copy = (c) => { const n = document.createElement('canvas'); n.width = c.width; n.height = c.height; n.style.cssText = c.style.cssText; n.getContext('2d').drawImage(c, 0, 0); return n; };
// One of them as a small drawing of its own, w x h pixels, for a page that shows what kinds of machine there are
export async function printOf(app, x, w, high) {
  const key = `${x.id}/${x.rev}/${x.made}/${w}x${high}`;
  if (!prints.has(key)) prints.set(key, (async () => { const m = await machineOf(app, x.id); await new Promise(requestAnimationFrame); return m ? rested(m, () => app.print(m, { w, h: high, az: 46, el: 17 })) : null; })().catch((e) => { prints.delete(key); throw e; }));
  const print = await prints.get(key);
  return print && copy(print);
}
