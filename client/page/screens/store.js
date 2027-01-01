// The store. First the shelves as they stand there. One walks up to one of them, and what lies on it is drawn on the paper beside it, all at one
// scale; what one takes down lies on the paper in metal.   #/store · #/store/motors[/<kind or part>] · #/store/find/<words> · #/store/looks[/<job or look>]
// What there is comes from the server (GET /catalogue) and is what the agents see today: where the match is built in the yard there is more.
import '../css/store.css';
import { NAME } from '../../../core/name.js';
import { dot, facts, h, heading, link, note, row, settle, tabs } from '../system/pieces.js';
import { seatOf } from '../system/building.js';
import { metals } from '../system/metal.js';
import { Machine } from '../system/paper.js';
import { sizes } from '../system/stage.js';
import { limitsNow } from '../system/rules.js';
import { Cap, kg, usd } from '../system/words.js';
import { shelf } from './shelf.js';
import '../css/shelf.css';
import { cost, find, groupNow, JOBS, LOOK_FAMILIES, measure, measured, nameOf, numbersOf, shapeOf, stockOf, tall, weight, wide, yardHas } from './wares.js';

export { shelfOf } from './wares.js';
const SVG = 'http://www.w3.org/2000/svg', s = (tag, more) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(more)) n.setAttribute(k, v); return n; };
const asked = { text: '', at: {}, came: null, col: null };                           // the last question, how far a shelf was scrolled, where a part was taken from, and which of the two shelves one stands at
const many = (n) => n.toLocaleString('en-US');
const looksNote = () => { const { looks, mass, money } = limitsNow(), say = [mass !== null && looks?.mass != null && `${kg(looks.mass)}`, money !== null && looks?.money != null && usd(looks.money)].filter(Boolean); return say.length ? `They have a weight and a price of their own: up to ${say.join(' and ')} on top of what a robot may have.` : 'They have a weight and a price like every other part.'; };

export const store = {
  title: (app, r) => groupNow(r.id)?.name ?? 'Store',
  up: (r) => {
    if (r.id === 'looks') return r.tab && !JOBS.some((j) => j.id === r.tab) ? { at: 'store', id: 'looks', tab: asked.job } : { at: 'store' };
    const g = groupNow(r.id);
    if (g && r.tab && !g.kinds[r.tab]) return asked.came ?? { at: 'store', id: r.id, tab: asked.kind };
    return r.id ? { at: 'store' } : null;
  },
  enter(app, r) {
    const deep = !!r.id, again = ['store', 'settings'].includes(app.was?.at), here = this.people(app), mine = (this.now = { missed: new Set() });
    if (!again || asked.col === null) asked.col = here[0]?.col ?? 0;
    app.sheet({ lie: 'side', open: deep ? 0.205 : null, foot: 'full', phone: { open: deep ? 0.2 : 0.4, words: r.tab && this.one(r) ? 0.5 : 0 } }, app.was ? 760 : 0);
    app.aside();
    shelf.show(app, r.id === 'find' ? null : r.id, asked.col, app.was ? 1200 : 0);
    app.changed = () => { if (this.now === mine) this.fresh?.(); };
    this.fresh = null;
    return this.load(app, r, mine);
  },
  async load(app, r, mine) {
    const slow = setTimeout(() => { if (this.now === mine) app.fill(h('div', { className: 'words side' }, heading({ title: 'The store', size: 2.5 }), note('The list of parts is on its way.'))); }, 400);
    try {
      const stock = await stockOf(), families = LOOK_FAMILIES, { parts } = stock;
      if (this.now !== mine || app.route.at !== 'store') return;
      const g = groupNow(r.id), part = g && parts.find((p) => p.id === r.tab);
      if (part) this.part(app, r, part, parts);
      else if (g) this.board(app, r, g, parts);
      else if (r.id === 'find') this.found(app, r, stock, families);
      else if (r.id === 'looks') { const look = families.flatMap((f) => f.looks).find((l) => l.id === r.tab); if (look) this.look(app, look); else this.aisle(app, r, families); }
      else this.all(app, stock, families);
    } catch (error) {
      console.error(error);
      if (this.now !== mine) return;
      mine.missed.add(() => this.load(app, r, mine));
      app.refill([], h('div', { className: 'words side' }, heading({ title: 'The store' }), h('p', { className: 'does-now' }, `The list of parts did not come. Is ${NAME} still running?`), link('Try again', () => { if (this.now === mine) this.back_(); })));
    } finally { clearTimeout(slow); }
  },
  // The server is there again: what did not come meanwhile is asked for once more
  back_() {
    const missed = this.now?.missed;
    if (!missed?.size) return;
    for (const retry of [...missed]) { missed.delete(retry); retry(); }
  },
  // who is up here, and at which of the two shelves
  people: (app) => app.here().filter((a) => a.station === 'store').map((a) => ({ a, col: seatOf(a.bench).col })),
  one: (r) => (r.id === 'looks' ? !JOBS.some((j) => j.id === r.tab) : r.id !== 'find' && !groupNow(r.id)?.kinds[r.tab]),       // is it a single thing, or a shelf
  change(app, r, was) { this.leaves(app, was); app.draw = null; this.enter(app, r, was); },
  leave(app) { this.now = null; this.leaves(app, app.was); if (!['store', 'settings'].includes(app.route.at)) asked.col = null; },
  leaves(app, was) { const n = app.leaf?.querySelector('.words'); if (n && was) asked.at[`${was.id}/${was.tab ?? ''}`] = n.scrollTop; this.seen?.disconnect(); this.seen = this.fresh = null; },
  back(app, r) { const n = app.leaf.querySelector('.words'), y = asked.at[`${r.id}/${r.tab ?? ''}`]; if (n && y) n.scrollTop = y; },

  // ---- the shelves, and beside them what they are called
  all(app, stock, families) {
    const { parts, groups: list_ } = stock, { L } = app, go = (id) => app.go({ at: 'store', id }), hold = { bays: {} }, here = h('div', { className: 'here-now' });
    const list = h('div', { className: 'rows' }), looks = families.reduce((n, f) => n + f.looks.length, 0), point = (id, on) => this.point(app, hold, id, on);
    const groups = () => {
      hold.rows = new Map(list_.map((g) => [g.id, row({ name: g.name, value: many(parts.filter((p) => p.group === g.id).length), go: () => go(g.id), point: (on) => point(g.id, on) })]));
      const yard = list_.find((g) => g.yard);
      if (yard) hold.rows.get(yard.id).classList.add('apart');
      hold.rows.set('looks', row({ name: 'For looks', more: L.short ? null : 'Hats, ears, lamps, paint and stickers', value: many(looks), go: () => go('looks'), point: (on) => point('looks', on) }));
      hold.rows.get('looks').classList.add('apart');
      for (const [id, n] of hold.rows) n.dataset.group = id;
      const kept = settle(list, h('div', {}, [...hold.rows.values()]));
      for (const [id, n] of hold.rows) if (kept.has(n)) hold.rows.set(id, kept.get(n));
    };
    const show = (text) => {
      asked.text = text;
      node.classList.toggle('asks', !!text.trim());
      if (!text.trim()) { groups(); for (const g of hold.marks.keys()) point(g, false); return; }
      for (const id of hold.marks.keys()) point(id, false);
      const f = find(text, stock, families), both = [...f.parts, ...f.looks], most = L.short || L.narrow ? 6 : 8;
      hold.rows = new Map();
      const next = h('div', {}, both.slice(0, most).map((p) => {
        const [name, more] = nameOf(p);
        const n = row({ name, more: more || null, value: weight(p), go: () => this.take(app, p, { at: 'store' }), point: (on) => point(p.group ?? 'looks', on) });
        n.dataset.item = p.id;
        return n;
      }));
      if (both.length > most) next.append(link(`Show all ${many(both.length)}`, () => app.go({ at: 'store', id: 'find', tab: asked.text.trim() })));
      if (!both.length) next.append(note(`Nothing here is called “${text.trim()}”.${f.near.length ? ' This comes nearest.' : ' Agents can also make a part themselves.'}`),
        ...f.near.map((g) => row({ name: g.name, value: many(parts.filter((p) => p.group === g.id).length), go: () => go(g.id), point: (on) => point(g.id, on) })));
      settle(list, next);
    };
    const input = h('input', { type: 'search', placeholder: `Search ${many(parts.length)} parts`, 'aria-label': 'Search the store', autocomplete: 'off', spellcheck: false, value: asked.text, oninput: () => show(input.value) });
    const ask = h('form', { className: 'field', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) app.go({ at: 'store', id: 'find', tab: input.value.trim() }); } }, input);
    const node = h('div', { className: 'words side' }, heading({ title: 'The store', size: 2.5, by: stock.place === 'yard' ? `What the yard sells is here too: ${yardHas(parts)}.` : null }), here, ask, list);
    if (L.narrow) node.style.maxHeight = `${L.room - app.rest() - 1.9 * L.px}px`;          // a height of its own: following the paper while it moves, it would call the paper back again and again
    hold.svg = s('svg', { class: 'bays over-room', width: app.W, height: L.room, 'aria-hidden': 'true' });
    hold.marks = new Map();
    app.fill(node, hold.svg);
    for (const { id } of list_) {
      const g = s('g', { class: 'bay' }), way = s('path', { class: 'way', pathLength: 1 }), end = s('circle', { r: 0.28 * L.px }), boxes = s('g', {});
      g.append(boxes, way, end);
      g.addEventListener('pointerenter', () => point(id, true));
      g.addEventListener('pointerleave', () => point(id, false));
      g.addEventListener('click', () => go(id));
      hold.svg.append(g);
      hold.marks.set(id, { g, way, end, boxes });
    }
    // The marks lie where the shelves are, also while the camera is on its way there
    let drawn = '';
    const lay = () => {
      const all = list_.map((g) => shelf.bays(app, g.id)), sign = `${app.detached}${all.flat(2).map(Math.round)}`;
      if (sign === drawn) return false;
      drawn = sign;
      hold.svg.querySelector('.frames')?.remove();
      if (app.detached) hold.svg.prepend(shelf.drawing(app));
      list_.forEach(({ id }, n) => {
        const m = hold.marks.get(id), boxes = app.detached ? shelf.bays(app, id) : all[n];
        hold.bays[id] = boxes;
        m.boxes.replaceChildren(...boxes.flatMap(([x, y, w, high]) => [s('rect', { x, y, width: w, height: high }), s('path', { d: `M${x + w} ${y + high / 2}V${y}H${x}V${y + high}H${x + w}V${y + high / 2}`, pathLength: 1 })]));
      });
      return true;
    };
    lay();
    app.tick = lay;
    // who is here: only somebody who stands at the shelf one sees. The other shelf is one press away
    this.fresh = () => {
      const all = this.people(app), sign = JSON.stringify([asked.col, all.map(({ a, col }) => [a.id, a.name, a.colour, col, a.note])]);
      if (here.dataset.sign === sign) return;
      here.dataset.sign = sign;
      settle(here, h('div', {}, all.map(({ a, col }) => (col === asked.col
        ? h('p', { className: 'here', 'data-col': col }, dot(a), h('span', {}, h('b', {}, a.name), ` is here.${a.note ? ` ${a.note.replace(/[.\s]*$/, '.')}` : ''}`))
        : h('p', { className: 'here', 'data-col': col }, dot(a), h('span', {}, h('b', {}, a.name), ' is at the other shelf. ', link('Go there', () => { asked.col = col; this.fresh(); shelf.show(app, null, col, 1100); })))))));
    };
    this.fresh();
    show(asked.text);
    this.point(app, hold, null, false);
  },
  // From the word to the place on the shelf, whichever of the two one points at
  point(app, hold, id, on) {
    const m = hold.marks?.get(id), line = hold.rows?.get(id);
    if (!m) return;
    if (on && hold.bays[id]?.length) {
      const b = [...hold.bays[id]].sort((p, q) => q[0] + q[2] - p[0] - p[2])[0], to = line?.getBoundingClientRect(), x = b[0] + b[2], y = b[1] + Math.min(b[3] / 2, 90 * app.L.u);
      if (to && !app.L.narrow) { const end = to.left - 0.7 * app.L.px, at = to.top + 1.35 * app.L.px; m.way.setAttribute('d', `M${x} ${y}L${Math.max(x + 8, (app.detached ? app.W - app.L.col - app.L.edge * 2 : app.P.left) - 1.6 * app.L.px)} ${at}H${end}`); m.end.setAttribute('cx', x); m.end.setAttribute('cy', y); m.end.style.display = ''; }
      else { m.way.setAttribute('d', ''); m.end.style.display = 'none'; }
      if (m.g.nextSibling) m.g.parentNode.append(m.g);                                // on top of the others; moving it again would tear it from under the pointer
    }
    m.g.classList.toggle('on', on);
    line?.classList.toggle('on', on);
  },
  take(app, p, came = null) { asked.came = came; app.go(p.group ? { at: 'store', id: p.group, tab: p.id } : { at: 'store', id: 'looks', tab: p.id }); },

  // ---- one shelf
  page(app, ...inside) {
    const node = h('div', { className: 'words wide on-boards' }, inside);
    if (!app.L.narrow) node.style.left = `${app.rest() + app.L.edge - 0.6 * app.L.px}px`;
    else node.style.top = `${app.rest() + app.L.edge * 0.5}px`, node.style.maxHeight = `${app.L.room - app.rest() - app.L.edge * 0.5}px`;
    return node;
  },
  room: (app) => (app.L.narrow ? app.W : app.W - app.rest()) - app.L.edge * 2,
  board(app, r, g, parts) {
    const kinds = Object.keys(g.kinds), of = (k) => parts.filter((p) => p.kind === k), now = g.kinds[r.tab] ? r.tab : kinds[0], node = h('div', { className: 'boards' });
    asked.kind = now;
    asked.came = null;
    app.fill(this.page(app, heading({ title: g.name, size: 2.1, back: ['The store', () => app.go({ at: 'store' })] }),
      kinds.length > 1 && tabs(kinds.map((k) => ({ id: k, name: g.kinds[k], n: of(k).length })), now, (k) => app.go({ at: 'store', id: g.id, tab: k }, { replace: true })), node));
    this.lines(app, node, of(now), r);
  },
  found(app, r, stock, families) {
    const f = find(r.tab ?? '', stock, families), node = h('div', { className: 'boards' }), all = f.parts.length + f.looks.length;
    asked.text = r.tab ?? '';
    app.fill(this.page(app, heading({ title: r.tab ?? '', size: 2.1, back: ['The store', () => app.go({ at: 'store' })], by: all ? `${many(all)} things in the store` : 'Nothing here is called that' }), node, f.looks.length > 0 && h('section', { className: 'family' }, h('h2', {}, 'For looks'), h('div', { className: 'things' }, f.looks.map((l) => this.thing(app, l))))));
    this.lines(app, node, f.parts, r);
  },
  // Parts stand on lines, the smallest first. Everything on neighbouring lines is drawn at one scale; where the parts become much larger a new scale begins
  async lines(app, node, list, r) {
    const rest = list.filter((p) => !measured(p)), mine = this.now;
    if (rest.length) {
      node.replaceChildren(note('These are being measured.'));
      const come = await Promise.allSettled(rest.map(measure));
      if (this.now !== mine) return;
      node.replaceChildren(...(come.some((c) => c.status === 'rejected') ? [note('Not everything here could be drawn.')] : []));
    }
    const { L } = app, room = this.room(app), px = L.px, gap = 1.6 * px, small = (L.narrow ? 8.6 : 9.6) * px, high = (L.narrow ? 0.2 : L.short ? 0.27 : 0.3) * L.room, most = Math.min(room * (L.narrow ? 0.8 : 0.34), 24 * px);
    const sorted = [...list].sort((a, b) => Math.max(...a.size) - Math.max(...b.size) || a.mass - b.mass), runs = [];
    for (const p of sorted) { const run = runs.at(-1); if (!run || Math.max(...p.size) > 5.4 * Math.max(...run[0].size)) runs.push([p]); else run.push(p); }
    if (runs.length > 1 && runs.at(-1).length < 3 && Math.max(...runs.at(-1).at(-1).size) < 9 * Math.max(...runs.at(-2)[0].size)) runs.at(-2).push(...runs.pop());
    const all = [];
    for (const run of runs) {
      const k = Math.min(...run.map((p) => Math.min(most / wide(p), high / tall(p))), 4.2 * L.u), bar = [10, 50, 100, 200].find((n) => n * k > 2.6 * px) ?? 200, rowsOf = [[]];
      let x = 0;
      for (const p of run) { const w = Math.max(small, wide(p) * k + 6); if (x + w > room - (rowsOf.length === 1 && !L.narrow ? bar * k + 1.4 * px : 0) && x) { rowsOf.push([]); x = 0; } rowsOf.at(-1).push([p, w]); x += w + gap; }
      rowsOf.forEach((line, n) => {
        const up = Math.max(...line.map(([p]) => tall(p) * k)) + 8, left = room - (n || L.narrow ? 0 : bar * k + 1.4 * px) - line.reduce((a, [, w]) => a + w + gap, -gap), full = n < rowsOf.length - 1 || left < room * 0.22, more = full ? left / Math.max(1, line.length - 1) : 0;
        const b = h('div', { className: 'board', style: `--line:${up}px` }, line.map(([p, w], q) => {
          const [name, rest] = nameOf(p), pic = h('span', { className: 'pic', style: `height:${up}px` }), one = h('button', { type: 'button', className: 'thing', style: `width:${w}px;margin-right:${q < line.length - 1 ? gap + more : 0}px`, onclick: () => this.take(app, p, r.id === 'find' ? r : null) }, pic, h('b', {}, name), rest && h('span', { className: 'which' }, together(rest)), h('span', { className: 'note' }, `${weight(p)}, ${cost(p.price)}`));
          Object.assign(pic, { p, k });
          all.push(pic);
          return one;
        }));
        const scale = !n && h('span', { className: 'scale', style: `width:${bar * k}px` }, `${bar} mm`);
        if (scale) (L.narrow ? node : b).append(scale);
        node.append(b);
      });
    }
    this.back(app, r);
    this.print(app, all);
  },
  // Only what is seen is drawn, a few in every picture, so that nothing ever waits
  print(app, all) {
    const wait = new Set(), mine = this.now, seen = (this.seen = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) wait.add(e.target); else wait.delete(e.target); next(); }, { rootMargin: '30% 0px' }));
    let runs = false;
    const next = async () => {
      if (runs) return;
      runs = true;
      while (wait.size && this.now === mine) {
        const [pic] = wait, { p, k } = pic;
        wait.delete(pic);
        seen.unobserve(pic);
        const { mesh, look } = await shapeOf(p.id).catch(() => ({}));
        if (this.now !== mine) break;
        if (!mesh) {
          pic.replaceChildren(note('no drawing'));
          mine.missed.add(() => { wait.add(pic); next(); });
          continue;
        }
        const m = new Machine('print', { items: [{ id: 'one', name: p.name, look, mesh, link: 0 }], links: [] });
        const view = { az: 52, el: 24, flat: 0.8 }, f = app.paper.fit(m, view, 1000, 1000), size = k * 1000;
        pic.replaceChildren(trimmed(app.print(m, { ...view, w: Math.max(12, Math.ceil((f.w / f.size) * size) + 8), h: Math.max(12, Math.ceil((f.h / f.size) * size) + 4), size, pen: size > 1500 * app.L.u || f.w / f.size * size > 90 * app.L.u ? [0.95, 1.9] : [0.75, 1.35] })));
        m.dispose();
        if (performance.now() % 40 > 12) await new Promise(requestAnimationFrame);
      }
      runs = false;
    };
    app.when(() => { if (this.now === mine) for (const pic of all) seen.observe(pic); });
  },

  // ---- a part that was taken down
  part(app, r, p, parts) {
    const g = groupNow(p.group), [name, rest] = nameOf(p), at = h('div', { className: 'place big' }), uses = h('div', { className: 'uses' }), { L } = app;
    const line = parts.filter((x) => x.kind === p.kind).sort((a, b) => Math.max(...a.size) - Math.max(...b.size) || a.mass - b.mass), n = line.indexOf(p), to = (x) => app.go({ at: 'store', id: x.group, tab: x.id }, { replace: true });
    const step = (x, words, next) => x && h('button', { type: 'button', className: next ? 'step next' : 'step', onclick: () => to(x) }, h('small', {}, words), h('span', {}, together(x.name)));
    const pair = h('nav', { className: 'steps', 'aria-label': 'Others like it' }, step(line[n - 1], 'The next smaller one'), step(line[n + 1], 'The next larger one', true));
    asked.kind = p.kind;
    if (!L.narrow) at.style.left = pair.style.left = `${app.rest() + L.edge}px`;
    app.fill(h('div', { className: 'words side' }, heading({ title: name, size: 1.7, by: rest || null, back: [asked.came?.id === 'find' ? asked.came.tab : asked.came ? 'The store' : g.kinds[p.kind], () => app.up()] }), h('p', { className: 'does-now' }, p.say),
      facts([['Weight', kg(p.mass)], ['Price', cost(p.price)], ...numbersOf(p)]), uses, L.narrow && pair), at, !L.narrow && pair);
    const mine = this.now, draw = async () => {
      const one = await shapeOf(p.id, true).catch(() => null);
      if (this.now !== mine || !at.isConnected) return;
      if (!one) { mine.missed.add(draw); return at.replaceChildren(note('The drawing of it did not come.')); }
      at.replaceChildren();
      const m = (app.machines[`part/${p.id}`] ??= new Machine(`part/${p.id}`, { name: p.name, links: [], items: [{ id: p.id, name: p.name, kind: p.kind, mesh: one.mesh, look: one.look, colour: one.colour ?? null, tints: one.tints, link: 0 }] })), d = m.drawing;
      d.drawn = 0;
      Object.assign(d.goal[0], { alpha: 1, fill: 0.05 });
      app.glide.to(d, { drawn: 1 }, 750, { ease: (k) => k });
      const f = app.put('part', m, at, { az: 52, el: 24, flat: 0.55 }, 0);
      f.metal = null;
      app.draw = (ink, k) => sizes(app, ink, 'part', d.box, k, { off: L.narrow ? 24 : 40 });
      app.aside('part');
      app.redraw(500);
      setTimeout(async () => { if (!await metals().catch(() => null) || this.now !== mine || app.figs.part?.machine !== m) return; f.metal = [p.id]; Object.assign(d.goal[0], { alpha: 0 }); d.restless = true; app.wake(); }, app.glide.calm ? 0 : 900);      // first it is drawn, then it lies there
    };
    app.when(draw);
    this.users(app, p, uses);
  },
  // In whose robot it is
  async users(app, p, node) {
    const list = [];
    for (const a of app.here().filter((x) => x.robot?.items > 0)) {
      const on = (app.benches[a.id]?.model ?? (await app.net.bench(a.id).catch(() => null)))?.items?.filter((i) => i.use === p.id) ?? [];
      if (on.length) list.push(row({ start: dot(a), name: a.robot.name, value: on.length === 1 ? 'one' : String(on.length), go: () => app.go({ at: 'bench', id: a.id, tab: 'parts', part: on[0].id }) }));
    }
    if (node.isConnected && list.length) node.replaceChildren(h('h2', {}, 'Built into'), h('div', { className: 'rows' }, list));
  },

  // ---- what is for looks
  thing(app, l) {
    return h('button', { type: 'button', className: 'thing look', onclick: () => this.take(app, l, app.route.id === 'find' ? app.route : null) }, picture(l, 6.6), h('b', {}, l.name), h('span', { className: 'note' }, `${weight(l)}, ${cost(l.price)}`));
  },
  aisle(app, r, families) {
    const now = JOBS.some((j) => j.id === r.tab) ? r.tab : JOBS[0].id, of = (j) => families.filter((f) => f.job === j);
    asked.job = now;
    asked.came = null;
    app.fill(this.page(app, heading({ title: 'For looks', size: 2.1, back: ['The store', () => app.go({ at: 'store' })], by: looksNote() }),
      tabs(JOBS.map((j) => ({ id: j.id, name: j.name, n: of(j.id).reduce((n, f) => n + f.looks.length, 0) })), now, (j) => app.go({ at: 'store', id: 'looks', tab: j }, { replace: true })),
      ...of(now).map((f) => h('section', { className: 'family' }, h('h2', {}, f.name), h('div', { className: 'things' }, f.looks.map((l) => this.thing(app, l)))))));
    this.back(app, r);
  },
  look(app, l) {
    const { L } = app, at = h('div', { className: 'place big look' }, picture(l, L.narrow ? 13 : 25)), list = l.family.looks, n = list.indexOf(l), to = (x) => app.go({ at: 'store', id: 'looks', tab: x.id }, { replace: true });
    const step = (x, words, next) => x && h('button', { type: 'button', className: next ? 'step next' : 'step', onclick: () => to(x) }, h('small', {}, words), h('span', {}, x.name)), pair = h('nav', { className: 'steps', 'aria-label': 'Others like it' }, step(list[n - 1], 'Before it'), step(list[n + 1], 'After it', true));
    asked.job = l.family.job;
    if (!L.narrow) at.style.left = pair.style.left = `${app.rest() + L.edge}px`;
    app.fill(h('div', { className: 'words side' }, heading({ title: l.name, size: 1.7, back: [asked.came?.id === 'find' ? asked.came.tab : asked.came ? 'The store' : 'For looks', () => app.up()] }), l.about && h('p', { className: 'does-now' }, `${Cap(l.about)}.`),
      facts([['Weight', weight(l)], ['Price', cost(l.price)], l.watts && ['Uses', `${l.watts} W`], l.size && ['Size', `from ${l.size[0]} to ${many(l.size[2])} mm`]]), note('This is one way it can look. The agent chooses size and colours.'), L.narrow && pair), at, !L.narrow && pair);
  },
};
// What is empty round a drawing is cut off, so that it begins above its name and stands on its line
function trimmed(c) {
  const { width: w, height: high } = c, a = c.getContext('2d').getImageData(0, 0, w, high).data, k = parseFloat(c.style.width) / w;
  let l = w, t = high, r = 0, b = 0;
  for (let y = 0; y < high; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] > 24) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  if (r <= l || b <= t) return c;
  const n = h('canvas', { width: r - l + 1, height: b - t + 1, className: 'print', style: `width:${(r - l + 1) * k}px;height:${(b - t + 1) * k}px` });
  n.getContext('2d').drawImage(c, -l, -t);
  return n;
}
// "24 teeth, 6 mm bore" breaks at the comma, not between a number and what it counts
const together = (t) => t.split(', ').map((x) => (x.length < 22 ? x.replaceAll(' ', '\u00a0') : x)).join(', ');
// One cell of the picture with all of its family
function picture(l, rem) {
  const f = l.family, node = h('span', { className: 'cell', role: 'img', 'aria-label': l.name, style: `width:${rem}rem;height:${rem}rem` });
  if (f.cols) Object.assign(node.style, { backgroundImage: `url(page/looks-${f.id}.webp)`, backgroundSize: `${f.cols * 100}% ${f.rows * 100}%`, backgroundPosition: `${f.cols > 1 ? ((l.n % f.cols) / (f.cols - 1)) * 100 : 0}% ${f.rows > 1 ? (Math.floor(l.n / f.cols) / (f.rows - 1)) * 100 : 0}%` });
  return node;
}
