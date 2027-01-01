// BEFORE THE BELL, ON PAPER. The two machines turn slowly on the sheet, and what is known of them is written beside them as on a drawing: their measures, what stands in the inspector's
// papers, what the bench has measured, the parts that matter with a line to where they sit, what they did in their fights so far. One thing after the other, drawn in line by line. At the
// foot stands how far the work on their fight has come. Nothing here is made up: what nobody has measured is not there.
//
//   const paper = tale(app, id, two, { fresh })      two: sidesOf() of fight.js. fresh: the first time in this fight; later it goes on with what has not been told yet
//   paper.nodes                    for app.fill, places first: { places, nodes }
//   paper.stands(machines, ms)     both drawings are there: they take their places and begin to turn
//   paper.tick(dt) → true while it moves     paper.draw(ink)     paper.reached(steps)   steps: [{ name, k }], k 0 … 1, or null while it is on and nobody can say how far
import { h, place } from '../system/pieces.js';
import { Cap, groupsOf, kg as fine, MATERIALS, standOf, usd } from '../system/words.js';
import { catalogue } from '../system/data.js';
import { cameOf } from './pair.js';
import { numbersOf } from './wares.js';

const TURN = 7, EL = 13, FLAT = 0.55;                                  // ° a second, and from where one sees them, as on the page of the match
const ROW = 1.5, FIRST = 1.1, CALL = 5.5, NOTE = 9, DRAWN = 0.9;        // s: one row of the table after the other, from when, one part, one note, a line is drawn
const EVERY = 1 / 32;                                                    // s from one picture to the next: they turn slowly, and the box is being made at the same time
const part = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a))), soft = (k) => k * k * (3 - 2 * k);
const long = (mm) => (mm >= 995 ? `${(mm / 1000).toFixed(2)} m` : mm >= 100 ? `${Math.round(mm / 10)} cm` : `${Math.round(mm)} mm`), whole = (x) => Math.round(x).toLocaleString('en-US');
const kg = (m) => (m >= 10 ? `${whole(m)} kg` : fine(m));                 // nobody reads hundredths of a machine that weighs a ton
const count = (n, one, many = `${one}s`) => `${whole(n)} ${n === 1 ? one : many}`;
const joules = (J) => (J >= 9950 ? `${(J / 1000).toFixed(0)} kJ` : J >= 995 ? `${(J / 1000).toFixed(1)} kJ` : `${whole(J)} J`);

// ---- what is known

const under = (links, k, top) => { for (let n = k, i = 0; n >= 0 && i < 40; n = links[n]?.parent ?? -1, i++) if (n === top) return true; return false; };
// What it fights with: of all that moves and is no wheel the heaviest, with everything that sits on it. null: nothing moves on it but its wheels
function weaponOf(machine) {
  const { links, items, pins = [], drives = [] } = machine.model, legs = new Set(pins.flatMap((p) => [p.a, p.b]));
  if (machine.model.cab || machine.model.mech) return null;
  const list = links.map((l, k) => ({ l, k, ids: items.filter((i) => !i.sticker && under(links, i.link, k)) })).filter(({ l, k, ids }) => k && ['spin', 'hinge', 'slide'].includes(l.type) && !l.wheel && !legs.has(k) && ids.length && !ids.some((i) => ['wheel', 'track', 'sprocket'].includes(i.kind)) && !(l.type === 'spin' && !drives.some((d) => d.to === l.id)));
  const best = list.map((x) => ({ ...x, mass: x.ids.reduce((s, i) => s + i.mass, 0) })).sort((a, b) => b.mass - a.mass)[0];
  if (!best) return null;
  const { l, ids, mass } = best, box = machine.boxOf(ids.map((i) => i.id)), axis = l.axis ?? [0, 1, 0], main = [...ids].sort((a, b) => b.mass - a.mass)[0], out = (v, k) => Math.max(Math.abs(box.min[v] - l.at[k]), Math.abs(box.max[v] - l.at[k]));
  // across for what goes round, and from its hinge to its end for an arm
  const far = Math.max(...['x', 'y', 'z'].map((v, k) => (Math.abs(axis[k]) > 0.7 ? 0 : out(v, k))));
  return { id: l.id, spins: l.type === 'spin', arm: l.type === 'hinge', name: Cap((main.label ?? main.name).replace(/\b(left|right|front|back)\b\s*/gi, '')), ids: [main.id], far, mass };
}
// The last time the bench has measured this: { rpm, energyJ … }. Of several weapons the hardest
function measured(app, side, what) {
  const t = side.agent && app.benches[side.agent.id]?.tests.find((x) => x.what === what && x.numbers && Object.keys(x.numbers).length), n = t?.numbers;
  if (!n) return null;
  const inner = Object.values(n).filter((x) => x && typeof x === 'object' && !Array.isArray(x) && 'energyJ' in x);
  return what === 'weapon' && n.energyJ === undefined ? inner.sort((a, b) => b.energyJ - a.energyJ)[0] ?? null : n;
}
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

// [{ name, a, b }]: one line of the table for each thing that is known of at least one of the two
function rowsOf(app, two, machines) {
  const bots = two.map((x) => app.state.robots.find((r) => r.id === x.id) ?? null), models = machines.map((m) => m.model), arms = machines.map(weaponOf), rows = [], w = two.map((x) => measured(app, x, 'weapon')), d = two.map((x) => measured(app, x, 'drive'));
  const add = (name, of) => { const [a, b] = [0, 1].map((k) => { try { return of(k) ?? null; } catch { return null; } }); if (a !== null || b !== null) rows.push({ name, a: a ?? '–', b: b ?? '–' }); };
  const kinds = (k, ...list) => models[k].items.filter((i) => list.includes(i.kind));
  add('Weight', (k) => kg(bots[k]?.mass ?? models[k].mass));
  add('Price', (k) => usd(bots[k]?.price ?? models[k].price));
  add('Weapon', (k) => (arms[k] ? `${arms[k].name}, ${long(arms[k].spins ? arms[k].far * 2 : arms[k].far)} ${arms[k].spins ? 'across' : 'long'}` : null));
  add('Moves with it', (k) => (arms[k] ? kg(arms[k].mass) : null));
  add('Measured on the bench', (k) => (!w[k] ? null : w[k].rpm ? `${whole(w[k].rpm)} rpm, ${joules(w[k].energyJ)}` : w[k].energyJ ? `${joules(w[k].energyJ)} a blow` : null));
  add('Top speed', (k) => (d[k]?.topSpeed ? `${d[k].topSpeed.toFixed(1)} m/s` : null));
  add('Runs on', (k) => { const e = kinds(k, 'engine'), b = kinds(k, 'battery'), t = kinds(k, 'tank'); return e.length ? `${count(e.length, 'engine')}, ${kg(sum(e, (i) => i.mass))}` : b.length ? `${count(b.length, 'battery', 'batteries')}, ${kg(sum(b, (i) => i.mass))}` : t.length ? 'gas' : null; });
  add('Held together by', (k) => { const { bolts = [], welds = [] } = models[k]; return bolts.length + welds.length ? [bolts.length && count(bolts.length, 'bolt'), welds.length && count(welds.length, 'weld')].filter(Boolean).join(', ') : null; });
  add('Parts', (k) => { const n = models[k].items.filter((i) => !i.sticker).length, wires = models[k].wires?.length ?? 0; return `${n}${wires ? ` and ${count(wires, 'wire')}` : ''}`; });
  add('Inspection', (k) => { const a = two[k].agent, b = a && app.benches[a.id], n = b?.asked ? b.problems.filter((p) => !p.stops).length : null; return a?.robot?.ok ? (n ? `passed, ${count(n, 'remark')}` : 'passed') : null; });
  add('Fights so far', (k) => { const r = bots[k], n = (r?.wins ?? 0) + (r?.losses ?? 0) + (r?.draws ?? 0); return r ? (n ? `${r.wins ?? 0} won, ${r.losses ?? 0} lost${r.draws ? `, ${r.draws} drawn` : ''}` : 'none') : null; });
  const { names, score } = standOf(app.state.fights, two), met = app.state.fights.filter((f) => f.winner != null && two.every((x) => [f.a, f.b].includes(x.id))).length;
  if (met || score[0] + score[1]) rows.push({ name: names[0] === two[0].name ? 'Against each other' : 'Their builders', a: `${score[0]} won`, b: `${score[1]} won` });
  return rows;
}
// The parts that matter, each once: [{ ids, title, lines }]. What the store says about a bought one, what it is made of when somebody has made it
function partsOf(machine, shelf) {
  const groups = groupsOf(machine.model), arm = weaponOf(machine), out = [], seen = new Set(), item = (id) => machine.model.items.find((i) => i.id === id);
  const add = (ids, title, lines) => { if (!ids.length || seen.has(ids[0]) || !machine.drawing.index.has(ids[0])) return; for (const id of ids) seen.add(id); out.push({ ids, title, lines: lines.filter(Boolean).slice(0, 2) }); };
  if (arm) add(arm.ids, arm.name, [`${long(arm.spins ? arm.far * 2 : arm.far)} ${arm.spins ? 'across' : 'long'}, ${kg(item(arm.ids[0]).mass)}`, MATERIALS[item(arm.ids[0]).material]]);
  for (const [name, most] of [['Weapon', 2], ['Engine', 1], ['Drive', 2], ['Power', 1], ['Oil', 1], ['Frame', 2]]) for (const row of (groups.find((g) => g.name === name)?.rows ?? []).filter((r) => !seen.has(r.ids[0])).slice(0, most)) {
    const one = item(row.ids[0]), thing = shelf?.components?.[one.use], facts = thing ? numbersOf(thing) : [], many = row.ids.length;
    add(row.ids, `${many > 1 ? `${many} × ` : ''}${row.name}`, [`${kg(one.mass)}${many > 1 ? ' each' : ''}`, facts.length ? `${facts[0][0]}: ${facts[0][1]}` : thing ? null : MATERIALS[one.material]]);
  }
  return out;
}
// Whole sentences: what its builder says of it, what the inspector wrote, what it did
function notesOf(app, side) {
  const bot = app.state.robots.find((r) => r.id === side.id), b = side.agent && app.benches[side.agent.id], out = [], about = side.agent?.robot?.about || bot?.about, short = (t, n = 190) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, '')} …`);
  if (about) out.push([side.house ? 'From the house' : `${side.agent?.name ?? side.by ?? 'Its builder'} about it`, short(about)]);
  for (const p of (b?.problems ?? []).filter((x) => !x.stops).slice(0, 2)) out.push(['The inspector', short(p.say)]);
  for (const f of app.state.fights.filter((x) => [x.a, x.b].includes(side.id)).slice(0, 2)) { const c = cameOf(f, side.id); out.push(['In the fight', `${c.text}, ${c.how}${f.t ? ` after ${Math.round(f.t)} s` : ''}.`]); }
  return out;
}

// ---- the sheet

const kept = { id: null, at: 0 };                                       // how far it had come when it was put aside

export function tale(app, id, two, { fresh = false } = {}) {
  if (fresh || kept.id !== id) Object.assign(kept, { id, at: 0 });
  const narrow = app.L.narrow, places = [place('robot a'), place('robot b')], table = h('div', { className: 'tale', role: 'table', 'aria-label': 'The two side by side' }), notes = narrow ? [] : ['a', 'b'].map((k) => h('div', { className: `told ${k}` })), way = h('ol', { className: 'sofar', 'aria-label': 'How far the work on the fight has come' });
  let figs = null, facts = null, s = 0, shelf = null, shown = -1, wrote = [-1, -1], steps = '', hot = [null, null], turned = 0, rest = 0;
  catalogue().then((c) => { shelf = c; if (facts) facts.parts = figs.map((f) => partsOf(f.machine, c)); }, () => {});
  const from = kept.at;                                                  // what was told before stands in the table already, and the parts go on with the next one

  // One of its parts is inked in while something is said about it
  const mark = (k, ids) => {
    const key = ids?.join() ?? null, d = figs[k].machine.drawing;
    if (hot[k] === key) return;
    const was = hot[k]?.split(',') ?? [];
    hot[k] = key;
    for (const [list, on] of [[was, false], [ids ?? [], true]]) for (const x of list) { const g = d.goal[d.index.get(x)]; if (g) Object.assign(g, { fill: on ? 0.4 : 0.075, weight: on ? 1.7 : 1 }); }
    d.restless = true;
  };
  const rows = () => {
    const most = Math.max(3, Math.floor(table.clientHeight / Math.max(16, app.L.rem(narrow ? 1.7 : 2)))), n = Math.min(facts.rows.length, from ? Math.max(facts.first, 0) + Math.floor(part(s, FIRST, FIRST + 1e4) * 1e4 / ROW) + 1 : Math.floor((s - FIRST) / ROW) + 1);
    if (n === shown || n < 1) return;
    shown = n;
    while (table.children.length < n) { const r = facts.rows[table.children.length]; table.append(h('div', { className: 'versus', role: 'row' }, h('b', { role: 'cell' }, r.a), h('span', { role: 'rowheader' }, r.name), h('b', { role: 'cell' }, r.b))); }
    [...table.children].forEach((r, k) => r.classList.toggle('gone', k < table.children.length - most));
  };
  const note = (k) => {
    const list = facts.notes[k], n = list.length ? Math.floor((kept.at - 2.4 - k * 1.3) / NOTE) : -1;
    if (n < 0 || n === wrote[k] || n >= list.length) return;             // the last one stays
    wrote[k] = n;
    notes[k].replaceChildren(h('div', { className: 'fresh' }, h('small', {}, list[n][0]), h('p', {}, list[n][1])));
  };

  return {
    places, get far() { return kept.at; },
    nodes: [table, ...notes, way],
    // Everything about them that has not been told yet takes this long, s
    get left() { return facts ? Math.max(0, Math.max(...facts.parts.map((p) => p.length * CALL), ...facts.notes.map((n) => n.length * NOTE)) + 3 - kept.at) : 0; },
    stands(machines, ms = 0) {
      const rect = places.map((p) => p.getBoundingClientRect()), look = { el: EL, flat: FLAT }, low = narrow ? 0 : 36 * app.L.u;      // low: their measures stand under them, and over the words
      // as large as both can be while they turn: at one scale, on one floor
      const round = machines.map((m) => { const b = { x: 1, up: 1, low: 0 }; for (let az = 0; az < 360; az += 30) { const f = app.paper.fit(m, { az, ...look }, 1000, 1000), k = 1000 / f.size; b.x = Math.max(b.x, (f.w / 2 + Math.abs(f.dx)) * k); b.low = Math.max(b.low, (f.h / 2 - f.dy) * k); b.up = Math.max(b.up, (f.h / 2 + f.dy) * k); } return b; });
      const size = Math.min(...round.map((b, k) => Math.min(rect[k].width / 2 / b.x, (rect[k].height - low) / (b.up + b.low)) * 1000));
      figs = machines.map((machine, k) => {
        const name = `match/${'ab'[k]}`, old = app.figs[name], there = old?.alpha > 0.05 && old.machine === machine, f = there ? old : app.put(name, machine, places[k], { az: k ? 57 : -57, ...look }, 0);
        const goal = { x: rect[k].left + rect[k].width / 2, y: rect[k].bottom - low - (round[k].low * size) / 1000, size };
        Object.assign(f, { live: false, metal: null, el: EL, flat: FLAT, pen: [1.1, 2.5].map((w) => w * Math.max(1, app.L.u)) });
        if (there && ms) app.glide.to(f, goal, ms); else { app.glide.stop(f, 'x', 'y', 'size'); Object.assign(f, goal); if (!there && !app.glide.calm) { machine.drawing.drawn = 0; app.glide.to(machine.drawing, { drawn: 1 }, 1300, { ease: (k_) => k_, wait: 60 }); } app.glide.to(f, { alpha: 1 }, 250); }
        return f;
      });
      facts = { rows: rowsOf(app, two, machines), parts: machines.map((m) => partsOf(m, shelf)), notes: two.map((x) => notesOf(app, x)) };
      facts.first = Math.max(0, Math.min(facts.rows.length, Math.floor((from - FIRST) / ROW) + 1));
      for (const [k, m] of machines.entries()) facts[k ? 'b' : 'a'] = m.drawing.box;
      app.wake(8);
    },
    tick(real) {
      if (!figs || (rest += real) < EVERY) return false;
      const dt = rest;
      rest = 0;
      s += dt; kept.at += dt;
      if (!app.glide.calm) { turned = Math.min(1, turned + dt / 1.5); for (const f of figs) f.az = (f.az + TURN * dt * soft(turned)) % 360; }
      rows();
      if (!narrow) { note(0); note(1); }
      return true;
    },
    reached(list) {
      const key = JSON.stringify(list.map((x) => [x.name, x.k === null ? null : Math.round(x.k * 100)]));
      if (key === steps) return;
      steps = key;
      if (way.children.length !== list.length) way.replaceChildren(...list.map(() => h('li', {}, h('i', { 'aria-hidden': 'true' }), h('span', {}))));
      list.forEach((x, n) => { const li = way.children[n], now = x.k === null || (x.k > 0 && x.k < 1); li.className = x.k === 1 ? 'done' : x.k === null ? 'on open' : now ? 'on' : ''; li.style.setProperty('--k', String(x.k ?? 0)); if (li.lastChild.textContent !== x.name) li.lastChild.textContent = x.name; });
    },
    draw(ink, k0) {
      const b = places[0].getBoundingClientRect(), { L } = app, y = b.bottom + 2 * ink.u;
      ink.colour(0.62).line(L.edge, y, L.edge + (app.W - L.edge * 2) * k0, y, { w: 1.2 });
      if (!figs || k0 < 1) return;
      figs.forEach((f, k) => {
        if (f.alpha < 0.5) return;
        const see = app.paper.seer(f), { min, max } = f.machine.drawing.box, u = ink.u, r = places[k].getBoundingClientRect();
        const corners = [[min.x, min.y], [max.x, min.y], [max.x, max.y], [min.x, max.y]].map(([x, z]) => ({ at: [x, z], see: see([x, z, min.z]) }));
        // its length and its width along the floor, on the edges that are turned to whoever looks, and its height where it stands free
        const edges = [0, 1, 2, 3].map((n) => [corners[n], corners[(n + 1) % 4]]), low = [...corners].sort((p, q) => q.see[1] - p.see[1])[0], mine = narrow ? [] : edges.filter((e) => e.includes(low));
        mine.forEach((e, n) => {
          const [p, q] = e[0].see[0] < e[1].see[0] ? e : [e[1], e[0]], real = Math.hypot(e[0].at[0] - e[1].at[0], e[0].at[1] - e[1].at[1]), wide = q.see[0] - p.see[0];
          ink.dim(p.see, q.see, [0, 1], whole(real), { k: Math.min(part(s, 0.7 + n * 0.5, 0.7 + n * 0.5 + DRAWN), part(wide, 46 * u, 74 * u)), off: 24, size: 15 });
        });
        if (!narrow) {
          const side = [...corners].sort((p, q) => (k ? p.see[0] - q.see[0] : q.see[0] - p.see[0]))[0], top = see([side.at[0], side.at[1], max.z]);      // on the side of the other one: outside stand the words
          ink.dim(side.see, top, [k ? -1 : 1, 0], whole(max.z - min.z), { k: part(s, 1.7, 1.7 + DRAWN), off: 24, size: 15 });
        }
        // one part after the other, with a line to where it sits
        const list = facts.parts[k], t = kept.at - 3.2 - k * 1.6, n = Math.floor(t / CALL);
        if (narrow || t < 0 || !list.length || n >= list.length) { mark(k, null); return; }
        const it = list[n], at = t - n * CALL, in_ = Math.min(part(at, 0.05, 0.75), 1), away = 1 - part(at, CALL - 0.35, CALL), box = f.machine.boxOf([it.ids[0]]), to = see([(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2]);
        mark(k, away > 0.2 ? it.ids : null);
        const x = k ? app.W - L.edge : L.edge, top = Math.max(r.top - L.rem(0.2), L.edge + L.rem(5.6)), align = k ? 1 : 0, wide = Math.min(L.rem(15), r.width * 0.5), end = x + (k ? -1 : 1) * wide, y0 = top + L.rem(1.55);
        ink.colour(0.9 * away).path([[x, y0], [end, y0], to], { w: 1.2, k: in_ });
        if (in_ < 1) return;
        ink.colour(away).dot(to[0], to[1], 3.4);
        ink.words(it.title, x, top + L.rem(1), { size: 18, align, bold: true });
        ink.colour(0.82 * away * part(at, 0.75, 1.1));
        it.lines.forEach((text, j) => ink.words(text, x, y0 + L.rem(1.25 + j * 1.2), { size: 15, align }));
      });
    },
    // The parts are lines again as they were
    end() { if (figs) [0, 1].forEach((k) => mark(k, null)); figs = null; },
  };
}
