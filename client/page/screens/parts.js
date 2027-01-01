// The parts of a robot, and one part taken in the hand
import '../css/parts.css';
import { Vector3 } from 'three';
import { facts, groups, h, heading, link, note, pencil } from '../system/pieces.js';
import { kgOf, limitsNow } from '../system/rules.js';
import { boundsOf, idsOf, itemsOf, kindOf, sizes } from '../system/stage.js';
import { Cap, count, MATERIALS, groupsOf, kg, nameOf, sizeOf, usd } from '../system/words.js';
import { turnedTo } from './bench.js';
import { numeral } from './numeral.js';
import { numbersOf, stockOf } from './wares.js';

const madeOf = (material) => (material && material !== 'cells' ? ` from ${(MATERIALS[material] ?? material).replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}` : '');
const ownWork = (item) => item.kind === 'part' || item.kind === 'plate' || /^own /i.test(item.name ?? '');
// What the knife has left of a box
function left(app, box) {
  if (app.cut < 0.02) return box;
  const b = box.clone(), wide = (box.max.y - box.min.y) * app.cut * 0.98;
  if (app.side > 0) b.max.y -= wide; else b.min.y += wide;
  return b;
}

// The metal and the drawing meet in the middle of the robot
export const parts = {
  open: 0.38,
  phone: { open: 0.24, words: 0.5 },
  views: ['round', 'top', 'side', 'front', 'below'],
  show(app, c) {
    const { W, L } = app, area = { left: L.edge * 1.2, right: W - L.col - L.edge * 2 - 96 * L.u, top: L.edge * 1.3, bottom: L.room - 116 * L.u };      // with room for the measures
    app.show(`bench/${c.seat}`, { key: c.key, free: L.narrow ? 'both' : area, el: 27, fill: 0.92 });
  },
  dress(app, c) { app.robot(c.key, {}); },
  key: (app, { agent: a, more }) => `${a.robot?.rev}|${a.robot?.mass}|${more.planned.join()}|${JSON.stringify(limitsNow())}`,
  // First what it weighs altogether, on a line that is divided the way the parts are; then the parts
  words(app, { r, key: id, model, more, agent, quiet }) {
    const later = new Set(more.planned), list = groupsOf(model), L = app.L, { mass: limit } = limitsNow(), mass = agent.robot?.mass ?? model.mass, sum = list.reduce((s, g) => s + g.mass, 0), whole = Math.max(limit || 0, mass, sum);
    const idsIn = (name) => list.find((g) => g.name === name)?.rows.flatMap((x) => x.ids) ?? null;
    const split = h('div', { className: 'split', 'aria-hidden': 'true' }, list.map((g) => h('i', { style: `width:${((g.mass / whole) * 100).toFixed(2)}%`, title: g.name, 'data-name': g.name })));
    const lit = (name) => { for (const i of split.children) i.classList.toggle('on', i.dataset.name === name); };
    const over = (ids, name) => (on) => { lit(on ? name : app.group); app.when(() => app.robot(id, { hot: on ? ids : idsIn(app.group) })); };
    const [value, unit] = kg(mass).split(' '), over_ = limit !== null && mass > limit, most = kgOf(limitsNow());
    const node = groups(list.map((g) => ({
      name: g.name, n: g.many, value: kg(g.mass), open: app.group === g.name,
      rows: g.rows.map((x) => {
        const waits = x.ids.every((i) => later.has(i));
        return { name: x.name, n: x.ids.length, value: waits ? 'not on yet' : kg(x.mass), later: waits, point: over(x.ids, g.name), go: () => app.go({ at: 'bench', id: r.id, tab: 'parts', part: x.ids.join('+') }) };
      }),
    })), { opened: (name) => { app.group = name; lit(name); app.when(() => app.robot(id, { hot: idsIn(name) })); } });
    [...node.querySelectorAll('.head')].forEach((b, n) => { const g = list[n], show = over(idsIn(g.name), g.name); b.addEventListener('pointerenter', () => show(true)); b.addEventListener('pointerleave', () => show(false)); });
    lit(app.group);
    return [
      h('div', { className: `whole-weight${over_ ? ' red' : ''}` }, numeral(value, unit, L.short || L.narrow ? 2.8 : 3.6, { fresh: !quiet }), split,
        h('p', { className: 'note' }, limit === null ? 'There is no limit.' : over_ ? `${kg(mass - limit)} over the limit of ${most}` : `of ${most}, ${kg(limit - mass)} to spare`)),
      node,
    ];
  },
  over: (app, { key: id }, part) => app.robot(id, { hot: part ? [part] : null }),
  draw: (app, { key: id, m }) => (ink, k) => ink.onPaper(app.paper.sheet, () => { if (app.apart < 0.03) sizes(app, ink, id, left(app, m.drawing.box), k); }),
};

// Something flat that stands on its edge is looked at from its face
function faceOf(app, c, box) {
  const s = box.getSize(new Vector3()), thin = s.x < s.y ? 0 : 1, [a, b] = [s.getComponent(thin), Math.max(s.getComponent(1 - thin), s.z)];
  return a < b * 0.45 && a < s.z * 0.8 ? turnedTo(app, c, new Vector3().setComponent(thin, 1)) : null;
}

// One part, or two of a kind: as it really is, in the middle of the drawing, with its measures round it
export const part = {
  open: 0.3,
  phone: { open: 0, words: 0.46 },
  turns: { el: [4, 84], zoom: [0.5, 5] },
  heading(app, { r, model, key: id }) {
    const [one, ...others] = itemsOf(app, id, r.part), kind = kindOf(app, id, r.part);
    const from = { now: model.name, parts: 'All parts', wiring: 'Wiring', tests: 'Tests', notes: 'Notebook' }[r.tab];
    const own = one.name && one.label && !one.label.toLowerCase().includes(one.name.toLowerCase()) && !one.name.toLowerCase().includes(one.label.toLowerCase());
    return heading({ title: others.length ? `${others.length + 1} ${kind.name}s` : nameOf(one), size: app.L.narrow ? 1.4 : 1.7, back: [from, () => app.up()], by: ownWork(one) ? `Made by ${app.agent(r.id).name ?? 'them'}${madeOf(one.material)}` : own ? Cap(one.name) : null });
  },
  show(app, c) {
    const { r, m, seat } = c, ids = idsOf(r.part), room = app.free('paper');
    app.show(`bench/${seat}`, { key: c.key, ids, el: 24, ...faceOf(app, c, m.boxOf([ids[0]])), fill: 0.86, free: app.L.narrow ? { ...room, right: room.right - 46 * app.L.u } : 'paper' });
  },
  // what is round it only says where it sits, and nothing of it runs through the words
  dress(app, c) {
    const ids = idsOf(c.r.part), { drawing } = c.m;
    app.robot(c.key, { chosen: ids, metal: true, wires: 0.5 });
    drawing.ids.forEach((x, k) => { if (!ids.includes(x)) Object.assign(drawing.goal[k], { alpha: 0.31, weight: 0.6 }); });
    if (!app.L.narrow) app.figs[c.key].calm = [app.W - app.L.col - app.L.edge * 1.6, -400, app.W + 400, app.H + 400];
  },
  key: (app, { agent: a, more, r }) => `${a.robot?.rev}|${more.problems.filter((p) => idsOf(r.part).includes(p.part)).map((p) => p.say).join()}`,
  stop(app, c) { if (app.figs[c.key]) app.figs[c.key].calm = undefined; },
  words(app, { r, key: id, m, model, more }) {
    const items = itemsOf(app, id, r.part), it = items[0], ids = idsOf(r.part), kind = kindOf(app, id, r.part), each = items.length > 1;
    const bad = more.problems.filter((p) => ids.includes(p.part)), bolts = (model.bolts ?? []).filter((b) => ids.includes(b.item) || ids.includes(b.to)).length;
    const held = (model.welds ?? []).some((w) => ids.includes(w.item)) ? 'welded' : (model.pins ?? []).some((w) => ids.includes(w.a) || ids.includes(w.b)) ? 'a pin' : null, own = ownWork(it);
    const size = sizeOf(m, [ids[0]]).map((x) => (x < 20 ? Math.round(x * 10) / 10 : Math.round(x)));
    // what the store says about it: read from there, so that it is the same number everywhere. The links stand under it, so they come when it is known
    // how long that is: nothing moves away under the mouse
    const known = h('div', { className: 'known' }), about = h('p', { className: 'does-now' });
    const ways = h('div', { className: 'ways', hidden: !own && !!it.use }), shop = h('span', {});
    if (!own && it.use) Promise.all([app.data.component(it.use).then((p) => {
      if (p.about && !/^same as/i.test(p.about)) about.textContent = p.about;
      known.replaceChildren(facts([Number.isFinite(p.price) && [each ? `Price of all ${items.length}` : 'Price', p.price === 0 ? 'nothing' : usd(p.price * items.length)], ...numbersOf(p)]));
    }).catch(() => 0),
    // the way to its shelf, if it is sold where the match is built now
    stockOf().then(({ parts }) => parts.find((x) => x.id === it.use)).catch(() => null)]).then(([, p]) => { if (p) shop.replaceWith(link('See it in the store', () => app.go({ at: 'store', id: p.group, tab: p.id }))); else shop.remove(); ways.hidden = false; });
    ways.append(...[kind && kind.ids.length > ids.length && link(kind.ids.length === 2 ? 'Both of them' : `All ${kind.ids.length} of them`, () => app.go({ at: 'bench', id: r.id, tab: r.tab, part: kind.ids.join('+') })),
        each && link('Only one of them', () => app.go({ at: 'bench', id: r.id, tab: r.tab, part: ids[0] })), !own && it.use && shop].filter(Boolean));
    return [
      bad.length > 0 && pencil(bad.map((p) => ({ say: p.say }))), !own && about,
      facts([
        [each ? (items.length === 2 ? 'Weight of both' : `Weight of all ${items.length}`) : 'Weight', kg(each ? m.weigh(ids) : it.mass)], ['Size', `${size.map((x) => x.toLocaleString('en-US')).join(' x ')} mm`],
        !own && it.material && it.material !== 'cells' && ['Made of', MATERIALS[it.material] ?? Cap(it.material)],
        bolts > 0 ? ['Held by', `${bolts} ${bolts === 1 ? 'bolt' : 'bolts'}`] : held && ['Held by', held],
      ]), known, this.wired(app, r, model, ids),
      ways,
    ];
  },
  // The wires that end at it, and what stands at their other end
  wired(app, r, model, ids) {
    const list = (model.wires ?? []).map((w) => [String(w.from).split('.')[0], String(w.to).split('.')[0]]).filter(([a, b]) => ids.includes(a) !== ids.includes(b)).map(([a, b]) => (ids.includes(a) ? b : a)), to = [...new Set(list)].map((x) => model.items.find((i) => i.id === x)).filter(Boolean);
    return to.length > 0 && h('div', { className: 'ends' }, note(`${count(list.length, 'wire')} to`), h('p', {}, to.slice(0, 8).flatMap((i, k) => [k ? ', ' : '', link(nameOf(i), () => app.go({ at: 'bench', id: r.id, tab: r.tab, part: i.id }))])));
  },
  draw: (app, { r, key: id, m }) => (ink, k) => { const low = (x) => boundsOf(app, id, [x]).y1, one = idsOf(r.part).reduce((a, x) => (low(x) > low(a) ? x : a)); ink.onPaper(app.paper.sheet, () => sizes(app, ink, id, m.boxOf([one]), k, { off: 46, size: 20 })); },         // of several the one in front is measured
};
