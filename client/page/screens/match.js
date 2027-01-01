// THE NEXT MATCH. Two robots facing each other, a few sentences in which every word can be another one, and a button that says what it does.
// A robot that is ready stands there in metal, and a large one as a drawing: making its metal would stop the page for seconds. One that is still being built is a
// drawing too, with a dashed line round what is missing.
//   #/match[/<robot>]      #/match/limits: every limit there is, as a list (limits.js)
// What somebody chooses goes to the server, and what stands here is what the server says: when it says no, the old words are back.
import '../css/match.css';
import { ending } from '../system/ending.js';
import { isReady, labelOf, whyOf } from '../system/readiness.js';
import { testAct } from '../system/time.js';
import { button, dot, h, link, note, place, sentence, settle, sure, tabs, wordFor } from '../system/pieces.js';
import { classes, FOUR, fourOf, limitsNow, much, PRESETS, readField, sayField, sayLimits, sizeOf, usualFor, yard } from '../system/rules.js';
import { ago, clock, kg, usd } from '../system/words.js';
import { limits } from './limits.js';
import { cameOf, coming, dress, machineOf, stand, whole } from './pair.js';
import { ring } from './ring.js';

const LARGE = 60;                                                 // kg: from here on what a fight needs is made while the two still stand here (ring.prepare)
const YARD = 250;                                                 // kg: from here on somebody belongs in the yard, as on the server (partners.js)
const PLURAL = { ant: 'Antweights', beetle: 'Beetleweights', feather: 'Featherweights', 'feather-open': 'Featherweights', heavy: 'Heavyweights', mid: 'Light yard machines', car: 'Yard machines' };
const plural = (p) => PLURAL[p.preset] ?? `${p.name}s`;
const kinds = (place, kind = 'bot') => classes(kind).filter((p) => !place || p.arena.place === place).map((p) => [p.preset, p.preset === 'feather-open' ? 'Featherweights, any purse' : plural(p), `${much(p.mass)} kg, ${usd(p.money)}, ${much(p.arena.box)} m arena`]);
const minutes = (v) => `${much(v)} minute${v === 1 ? '' : 's'}`, whole_ = (text) => { const m = /(\d+(?:[.,]\d+)?)\s*(h|s)?/i.exec(text); return m ? Math.max(1, Math.round(parseFloat(m[1].replace(',', '.')) * (/h/i.test(m[2] ?? '') ? 60 : 1))) : null; };

// Who can fight: whoever is here with a robot, then all that are kept. What somebody is still building stands on their bench; what they have entered is kept
export function fighters(app) {
  const here = app.here().filter((a) => a.robotId || a.robot?.items > 0).map((a) => {
    const kept = app.state.robots.find((r) => r.id === a.robotId);
    return { ...(kept ?? {}), id: kept?.id ?? a.id, name: kept?.name ?? a.robot.name, mass: kept?.mass ?? a.robot.mass, price: kept?.price ?? a.robot.price, agent: a, by: a.name, entered: !!kept };
  });
  return [...here, ...app.state.robots.filter((r) => !here.some((x) => x.id === r.id)).map((r) => ({ ...r, entered: true }))];
}
export const recordOf = (r) => (r.wins || r.losses || r.draws ? `${r.wins ?? 0} won, ${r.losses ?? 0} lost${r.draws ? `, ${r.draws} drawn` : ''}` : 'has not fought yet');
export const drawingOf = (app, x) => (x.entered ? machineOf(app, x.id) : app.machine(`bench/${x.agent.id}`));

// A mech fights mechs. What somebody here has built is taken for what the match is about: nobody has to write it into a design
const mech = (x) => x.mech ?? PRESETS[x.class]?.kind === 'mech', suits = (l) => (x) => !!x.agent || (x.suits ?? mech(x) === (l.kind === 'mech'));      // suits: false from the server for one that is too heavy or comes from the other place

const belongs = (x, l) => ((x.mass ?? PRESETS[x.class]?.mass ?? 0) >= YARD) === (l.arena?.place === 'yard');

// → [one, the other, everybody who could], null where there is nobody
export function pairOf(app, r = {}) {
  const all = fighters(app).filter(suits(limitsNow())), here = all.filter((x) => x.agent), p = (app.pair ??= {}), mine = (p.mine ??= {}), has = (id) => all.some((x) => x.id === id);
  if (all.length < 2) return [all[0] ?? null, null, all];
  if (r.id && has(r.id)) { if (p.b === r.id) { p.b = p.a; mine.b = mine.a; } p.a = r.id; mine.a = true; }
  // somebody has entered what stood on the bench: the robot has an id of its own from then on
  for (const k of ['a', 'b']) if (p[k] && !has(p[k])) p[k] = all.find((x) => x.agent?.id === p[k])?.id ?? null;
  // Whoever nobody has chosen by hand is only proposed, and gives way as soon as somebody here has a machine. The page may have been open long before that
  // (or belongs elsewhere now: nobody proposes a frying pan for the yard)
  const l = limitsNow(), fit = (x) => belongs(x, l), free = (not) => all.filter((x) => x.id !== not);
  for (const [k, other] of [['a', 'b'], ['b', 'a']]) if (!mine[k] && p[k] && !here.some((x) => x.id === p[k]) && (here.some((x) => x.id !== p[other]) || (!fit(all.find((x) => x.id === p[k])) && free(p[other]).some(fit)))) p[k] = null;
  const next = (not) => { const f = free(not), at = f.filter(fit); return (f.find((x) => x.agent) ?? at.find((x) => x.house && !tooMuch(x, l).length) ?? at.find((x) => x.house) ?? at[0] ?? f.find((x) => x.house) ?? f[0]).id; };
  if (!has(p.a)) p.a = next(p.b);
  if (!has(p.b) || p.b === p.a) p.b = next(p.a);
  return [all.find((x) => x.id === p.a), all.find((x) => x.id === p.b), all];
}

// What stands in the way of a robot under these limits, and what would let it in
const tooMuch = (x, l) => [
  l.mass !== null && x.mass > l.mass + 1e-6 && { say: `${kg(x.mass - l.mass)} too heavy`, more: `Allow ${much(up(x.mass))} kg`, key: 'mass', value: up(x.mass) },
  l.money !== null && x.price > l.money && { say: `${usd(x.price - l.money)} too expensive`, more: `Allow ${usd(Math.ceil(x.price / 100) * 100)}`, key: 'money', value: Math.ceil(x.price / 100) * 100 },
  l.size && x.size && x.size.some((v, k) => v > l.size[k] + 0.5) && { say: 'too large', more: `Allow ${sizeOf(x.size.map((v, k) => Math.max(l.size[k], Math.ceil(v / 10) * 10)))}`, key: 'size', value: x.size.map((v, k) => Math.max(l.size[k], Math.ceil(v / 10) * 10)) },
].filter(Boolean);
const up = (x) => (x < 1 ? Math.ceil(x * 100) / 100 : x < 20 ? Math.ceil(x * 10) / 10 : Math.ceil(x));
const heavy = (a, b) => (a.mass > 0 && b.mass > 0 && Math.max(a.mass, b.mass) / Math.min(a.mass, b.mass) >= 2 ? ((k) => `${(a.mass > b.mass ? a : b).name} is ${k < 10 ? String(Math.round(k * 10) / 10) : Math.round(k)} times as heavy as ${(a.mass > b.mass ? b : a).name}.`)(Math.max(a.mass, b.mass) / Math.min(a.mass, b.mass)) : null);
const working = (x) => x.agent && !isReady(x.agent) && x.agent.status !== 'fighting', missing = (x) => !x.entered;

// A shortcut on other pages may start only the two builders' own entries. Check the same limits and
// respect any different pair the person has chosen. Do not change their choice by looking at it.
export function startPair(app) {
  if (app.waits || app.here().length !== 2 || !app.here().every((a) => isReady(a) && a.robotId)) return null;
  const [a, b] = pairOf({ here: app.here, state: app.state, pair: { ...app.pair, mine: { ...app.pair?.mine } } });
  return [a, b].every((x) => x?.agent && x.entered && x.suits !== false && !tooMuch(x, limitsNow()).length) ? { a: a.id, b: b.id } : null;
}
// These limits are made for robots many times as heavy as the two that stand here
const tooSmall = (two, l) => l.mass !== null && two.slice(0, 2).every((x) => x.mass) && Math.max(two[0].mass, two[1].mass) * 5 < l.mass;

// The fight that starts by itself when both are ready, wherever one is on the page meanwhile, and after it was loaded again: app.waits =
// { a, b, who: [agent | null, …] }. Asked with every change (app.js)
const WAITS = 'kerf.waits';
export const wait = (app, what) => { app.waits = what; try { if (what) sessionStorage.setItem(WAITS, JSON.stringify(what)); else sessionStorage.removeItem(WAITS); } catch { /* then as long as the page is not loaded again */ } };
export function waiting(app) {
  if (app.waits === undefined) try { app.waits = JSON.parse(sessionStorage.getItem(WAITS)); } catch { app.waits = null; }
  const w = app.waits, { match: m } = app.state;
  if (!w || !app.state.online || (m && m.phase !== 'done')) return;
  const all = fighters(app), two = ['a', 'b'].map((k, n) => all.find((x) => x.id === w[k] || (w.who[n] && x.agent?.id === w.who[n])));
  const gone = w.who.findIndex((id) => id && !app.agent(id));
  if (gone >= 0 || two.some((x, n) => !x && !w.who[n])) { wait(app, null); app.tell('One of the two has gone home, so the fight does not start by itself.', { red: true, ms: 9000 }); return; }
  if (two.some((x) => !x || missing(x) || working(x))) return;
  wait(app, null);
  app.say('fight', { a: two[0].id, b: two[1].id });
}

export const match = {
  title: (app, r) => (r.id === 'limits' ? 'The limits' : 'The next match'),
  up: (r) => (r.id === 'limits' ? { at: 'match' } : null),
  enter(app, r) {
    if (r.id === 'limits') return limits.enter(app, r);
    const go = h('div', { className: 'go' }), says = h('div', { className: 'says' }), corners = [h('header', { className: 'corner a' }), h('header', { className: 'corner b' })];
    const places = [place('robot a'), place('robot b')], mine = (this.now = {});
    let two = pairOf(app, r), floor = null, waits = [], sign = '', drawn = '', there = false;
    const stood = [null, null];                                       // whose picture stands in the two corners
    app.sheet({ lie: 'whole' }, app.was ? 700 : 0);
    const hallSoon = () => app.room?.soon(() => app.route?.at === 'match');
    setTimeout(() => { if (this.now === mine) hallSoon(); }, 900);         // the first pictures of this page belong to this page
    const o = () => app.state.options, set = (more) => app.say('options', { options: more });

    // A pair appearing or going away changes the drawing, never the rules or their open menus.
    const page = h('div', { className: 'words wide' }, corners[0], says, go);
    app.fill(page);
    mine.close = () => { size.disconnect(); for (const n of page.querySelectorAll('.sentence')) n.shut(); };

    // ---- the two names, each in its outer corner. A name is a word that can be another one
    const corner = (k) => {
      const x = two[k], all = two[2], wrong = tooMuch(x, limitsNow()), a = x.agent, here = all.filter((y) => y.agent), kept = all.filter((y) => !y.agent && !y.house), house = all.filter((y) => y.house);
      const option = (y) => [y.id, y.name, `${y.mass === null ? 'not weighed yet' : kg(y.mass)}, ${y.house ? recordOf(y) : `by ${y.by}`}`], l = limitsNow();
      // first who can fight here, then the others: nobody looks for a car below eight frying pans
      const fits = (y) => belongs(y, l) && !tooMuch(y, l).length, groups = [['Here now', here], ['Built before', kept.filter(fits)], ['House robots', house.filter(fits)], [kept.length + house.length && 'Not for these limits', [...kept, ...house].filter((y) => !fits(y))]];
      const render = (w, name) => {
        const text = name.toUpperCase();
        if (w.firstChild?.getAttribute('aria-label') !== text) w.replaceChildren(wordFor(text,
          app.L.narrow ? app.W * 0.44 - app.L.edge : app.W * 0.36, app.L.narrow ? 1.5 : 3.1, { fresh: false }));
      };
      const choices = [{ key: 'ab'[k], value: x.id, render, options: groups.flatMap(([name, list]) => (list.length ? [name, ...list.map(option)] : [])) }];
      const choose = (key, id) => {
        const other = key === 'a' ? 'b' : 'a';
        if (app.pair[other] === id) { app.pair[other] = app.pair[key]; app.pair.mine[other] = true; }         // the two change places
        app.pair[key] = id;
        app.pair.mine[key] = true;
        wait(app, null);
        app.redraw(0);
        show(700);
      };
      const old = corners[k].querySelector('.sentence');
      old?.set(choices, choose);
      const pick = old ? h('p') : sentence(choices, choose);
      pick.dataset.says = 'picker';   // the picker is updated above, including choices with the same name
      const left = a && app.left(a);
      const details = h('header', {}, pick,
        h('p', { className: 'by' }, a && dot(a), x.house ? 'House robot' : a ? a.name : `by ${x.by}, who is not here`),
        h('p', { className: 'what' }, x.mass === null ? `Not weighed yet, ${recordOf(x)}` : `${kg(x.mass)}, ${usd(x.price)}, ${recordOf(x)}`),
        wrong.length ? h('p', { className: 'wrong' }, wrong.map((w) => h('span', {}, `${w.say}. `, link(w.more, () => set({ limits: { [w.key]: w.value } })))))
          : missing(x) ? h('p', { className: 'state' }, `${labelOf(a) || 'Building'}, `, h('b', { className: 'left' }, left === null ? 'without a time limit' : `${clock(left)} left`))
            : h('p', { className: 'state' }, !a ? 'Ready' : a.status === 'fighting' ? 'In the fight' : labelOf(a), working(x) && ` · ${whyOf(a) || 'This machine can still change.'} `, working(x) && testAct(app)));
      settle(corners[k], details);
    };

    // ---- the rules in short sentences
    let regulations = '';
    const rules = () => {
      const key = JSON.stringify([o(), app.state.mechs]);
      if (regulations === key) return;
      regulations = key;
      const l = limitsNow(), { bestOf, seconds, clock: build, between, rebuild, late, words = 0 } = o(), large = yard(l);
      const limit = (key, options, more = {}) => ({ key, value: key === 'size' ? String(l.size) : l[key], options, say: () => sayField(key, l[key]), own: { label: { mass: 'Any weight, like 20 kg', money: 'Any sum, like 4,000', size: 'Any size in mm, like 900 × 900 × 700', tip: 'Any speed in m/s' }[key], read: (t) => readField(key, t), not: 'Type a number, or: no limit' }, ...more });
      const change = (key, v) => {
        if (key === 'kind') return set({ limits: v === null ? { ...l } : v });
        if (['mass', 'money', 'size', 'tip'].includes(key)) return set({ limits: { [key]: key === 'size' && typeof v === 'string' ? v.split(',').map(Number) : v } });
        if (key === 'walkers') return set({ limits: { walkers: v } });
        if (key === 'place') return set({ limits: { 'arena.place': v } });
        if (key === 'box') return set({ limits: { 'arena.box': v } });
        if (key === 'between') return set(v === 'none' ? { rebuild: false } : { rebuild: true, between: v });
        return set({ [key]: v });
      };
      const steps = (key) => { const seen = new Map(classes(l.kind ?? 'bot').filter((p) => p.arena.place === l.arena.place).map((p) => [String(p[key]), p[key]])); const usual = l.mass !== null && !PRESETS[l.preset] && usualFor(l.mass)[key]; if (usual) seen.set(String(usual), usual); const much_ = (v) => (Array.isArray(v) ? v.reduce((a, b) => a * b) : v); return [...seen.values()].sort((a, b) => much_(a) - much_(b)).map((v) => [key === 'size' ? String(v) : v, sayField(key, v), usual && String(v) === String(usual) ? `usual for ${much(l.mass)} kg` : null]); };
      // which of the four kinds. Each remembers its limits and the two that were chosen for it while the page is open
      const four = FOUR.filter(([id]) => classes(id.split('/')[0]).some((p) => p.arena.place === id.split('/')[1])).map(([id, name]) => ({ id, name }));
      const turnTo = (id) => {
        const l = limitsNow();
        if (id === fourOf(l)) return;
        if (app.here().length) return app.go({ at: 'sections', id: id.replace('/', '-') });          // they come along, with an empty bench: that is asked there
        (app.kindWas ??= {})[fourOf(l)] = { limits: l.preset ?? { ...l }, pair: app.pair };
        const [kind, where] = id.split('/'), was = app.kindWas[id];
        app.pair = was?.pair ?? {};
        wait(app, null);
        set({ limits: was?.limits ?? FOUR.find((f) => f[0] === id)[2] ?? classes(kind).find((p) => p.arena.place === where).preset });
      };
      const current = says.querySelector('.tabs');
      if (current?.childElementCount === four.length) {
        four.forEach(({ id }, k) => current.children[k].setAttribute('aria-selected', String(fourOf(l) === id)));
      } else {
        const kindsOf = tabs(four, fourOf(l), turnTo);
        four.forEach(({ id }, k) => { if (id.endsWith('/yard')) for (const near of ['pointerenter', 'focus']) kindsOf.children[k].addEventListener(near, hallSoon); });
        if (current) current.replaceWith(kindsOf); else says.prepend(kindsOf);
      }
      let index = 1;
      const revise = (parts) => {
        const old = says.children[index++];
        if (old) old.set(parts, change);
        else says.append(sentence(parts, change));
      };
      revise([
          { key: 'kind', value: l.preset, options: [...kinds(l.arena.place, l.kind ?? 'bot'), 'Your own', [() => app.go({ at: 'match', id: 'limits' }), 'Every limit there is', 'volts, gas, oil, fuel, the arena and more']], say: (v) => (PRESETS[v] ? plural(PRESETS[v]) : null) ?? (l.mass === null ? 'Robots of any weight' : `Robots up to ${much(l.mass)} kg`) },
          ` in ${large ? 'the yard' : 'the workshop'}, in a `, { key: 'box', value: l.arena.box, options: [3, 7, 14, 24].map((v) => [v, `${v} m arena`]), say: (v) => `${much(v)} m arena`, own: { label: 'Any width, 1.2 to 30 m', read: (t) => readField('arena.box', t) } }, ', ',
          { key: 'bestOf', value: bestOf, options: [[1, 'one fight'], [3, 'best of 3'], [5, 'best of 5']] }, ', at most ',
          { key: 'seconds', value: seconds, options: [[60, '1 minute'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes', 'the longest there is']], say: (v) => (v % 60 ? `${v} seconds` : minutes(v / 60)), own: { label: 'Any time in seconds, 20 to 300', read: (t) => { const m = /(\d+(?:[.,]\d+)?)\s*(m)?/i.exec(t); return m ? Math.round(parseFloat(m[1].replace(',', '.')) * (m[2] ? 60 : 1)) : null; } } }, bestOf > 1 ? ' each.' : '.']);
      revise([`${large ? 'Two work areas share a crane. The store stocks larger parts. ' : ''}Each may weigh `,
          limit('mass', [...steps('mass'), [null, 'any weight']]), ', cost ', limit('money', [...steps('money'), [null, 'any amount']]), ' and measure ', limit('size', [...steps('size'), [null, 'any size']], { say: () => sizeOf(l.size) }),
          '. Weapons may reach ', limit('tip', [[60, '60 m/s', '216 km/h'], [90, '90 m/s', '324 km/h'], [110, '110 m/s', '396 km/h'], [null, 'any speed', 'the simulation ends at 150 m/s']]), '. ',
          ...(l.kind === 'mech' && large ? ['They may stand on ', { key: 'walkers', value: !!l.walkers, options: [[false, 'legs, wheels or tracks'], [true, 'legs only']] }, '. '] : [])]);
      revise(['They have ',
          { key: 'clock', value: build, options: [[20, '20 minutes'], [45, '45 minutes'], [90, '90 minutes'], [0, 'as long as they want', 'no limit']], say: (v) => (v ? minutes(v) : 'as long as they want'), own: { label: 'Any number of minutes', read: whole_ } }, ' to build',
          ...(build ? [' (whoever has nothing by then ', { key: 'late', value: late, options: [['skip', 'does not fight'], ['wait', 'is waited for']] }, ')'] : []), build ? '. It is one clock for everybody, and you can change it while they build.' : '.',
          ' Before the first fight ', { key: 'words', value: words, options: [[20, 'each has 20 seconds'], [40, 'each has 40 seconds'], [90, 'each has 90 seconds'], [0, 'nobody says anything', 'the fight starts straight away']], say: (v) => (v ? `each has ${v} seconds` : 'nobody says anything'), own: { label: 'Any number of seconds, up to 120', read: (t) => { const m = /\d+/.exec(t); return m ? Math.min(120, Number(m[0])) : null; } } }, words ? ' for a few words to the other.' : '.',
          ...(bestOf > 1 ? [' Between two fights they may repair ', { key: 'between', value: rebuild ? between : 'none', options: [[5, 'for 5 minutes'], [15, 'for 15 minutes'], [30, 'for 30 minutes'], [0, 'as long as they want', 'no limit'], ['none', 'nothing', 'the same two machines go on after a short break']], say: (v) => (v === 'none' ? 'nothing' : v ? `for ${minutes(v)}` : 'as long as they want'), own: { label: 'Any number of minutes', read: whole_ } }, '.'] : [])]);
    };

    // ---- the button says what will happen
    const start = () => { wait(app, null); app.say('fight', { a: two[0].id, b: two[1].id }); };
    const foot = () => {
      const l = limitsNow(), pair = two.slice(0, 2), wrong = pair.find((x) => tooMuch(x, l).length), late = pair.filter(missing), work = pair.filter((x) => !missing(x) && working(x)), names = [...late, ...work].map((x) => x.agent.name).join(' and '), m = app.state.match, list = [];
      if (m && m.phase !== 'done') list.push(...this.on(app, m));
      else if (wrong) list.push(button('Start the fight', null, { off: `${wrong.name} is not allowed under these limits.` }));
      else if (!late.length && !work.length) list.push(button('Start the fight', start, { first: true }), h('p', {}, tooSmall(two, l) ? `Both are far below ${much(l.mass)} kg. Whoever is here knows the new limits and can build a new one.` : heavy(...pair) ? `Both are ready. ${heavy(...pair)}` : 'Both are ready.'));
      else if (app.waits) list.push(h('p', { className: 'waiting' }, `The fight starts by itself when ${names} ${late.length + work.length > 1 ? 'are' : 'is'} ready, as long as this page is open.`), h('div', { className: 'buttons' }, !late.length && button('Start it now', start), link('Call it off', () => { wait(app, null); foot(); })));
      else list.push(h('div', { className: 'buttons' }, button('Start when both are ready', () => { app.pair.mine = { a: true, b: true }; wait(app, { a: two[0].id, b: two[1].id, who: two.slice(0, 2).map((x) => x.agent?.id ?? null) }); foot(); }, { first: true }), !late.length && link('Start it now', start)),
        h('p', {}, late.length ? `${late.map((x) => x.agent.name).join(' and ')} ${late.length > 1 ? 'have' : 'has'} not finished a robot yet.` : `${names} would fight with what is entered now.`));
      // everybody against everybody, and the last fights
      const ready = app.here().filter((a) => a.robotId), queue = app.state.queue.filter((q) => !q.now), last = app.state.fights.slice(0, app.L.short ? 2 : 3), name = (id) => app.state.robots.find((x) => x.id === id)?.name ?? '?';
      if (ready.length > 2 && (!m || m.phase === 'done')) list.push(link(`Let all ${ready.length} fight each other`, () => app.say('league', { ids: app.here().filter((a) => a.robotId).map((a) => a.id) })));
      if (queue.length) list.push(h('p', {}, `Then: ${queue.slice(0, 3).map((q) => `${name(q.a)} against ${name(q.b)}`).join(', ')}${queue.length > 3 ? ` and ${queue.length - 3} more` : ''}. `, (!m || m.phase === 'done') && link('Not any more', () => app.say('stop'))));          // while a match is on, this wish would call that off as well: then it is asked there
      if (last.length) list.push(h('div', { className: 'last' }, h('h2', {}, last.length > 1 ? 'The last fights' : 'The last fight'), last.map((f) => { const won = f.winner === null || f.winner === undefined ? null : f.winner, c = cameOf(f, won === null ? f.a : [f.a, f.b][won]); const past = link(won === null ? `${f.names[0]} and ${f.names[1]}: ${f.how === 'no contest' ? 'no contest' : 'a draw'}, ${ago(f.when)}` : `${f.names[won]} beat ${c.foe}, ${ago(f.when)}`, () => app.go({ at: 'fight', id: f.id })); past.dataset.fight = f.id; return past; })));
      if (app.here().length) list.push(h('p', { className: 'end' }, ending(app)));
      settle(go, h('div', {}, list), ['.buttons', '.last']);
    };

    const write = () => {
      page.classList.toggle('large', yard());
      rules();
      corner(0); corner(1);
      foot();
      return ground();
    };
    // The sentences are as long as they are: the floor lies above them, or at two thirds of the page. true when it has moved
    const ground = () => {
      const words = app.leaf.querySelector('.words'), at = words && !app.L.narrow ? Math.round(Math.min(words.offsetHeight * 0.66, says.offsetTop - app.L.rem(0.9))) : 0, was = words?.style.getPropertyValue('--floor');
      if (!at) return false;
      words.style.setProperty('--floor', `${at}px`);
      return was !== `${at}px`;
    };
    // When a new clause wraps, or a font finishes loading, move the machines once more. No new
    // request to the server, and no new controls. A menu can still be open over the floor.
    const syncFloor = () => {
      if (this.now !== mine || !two[1] || app.L.narrow) return;
      ground();
      mine.arrange?.();
    };
    const size = new ResizeObserver(syncFloor);
    size.observe(says);
    size.observe(places[0]);
    for (const c of corners) size.observe(c);
    const sign_ = () => JSON.stringify([app.state.options, app.state.testing.open, app.state.match?.phase, app.state.match?.id, app.state.match?.rebuilding, app.state.queue, app.state.fights[0]?.id, app.waits, ...two.slice(0, 2).map((x) => [x.id, x.name, x.mass, x.price, x.rev, x.agent?.status, x.agent?.readiness, x.agent?.changed?.kind]), two[2].length]);
    // Different fights and different machines can have identical names. Refresh every choice, not only the selected two.
    const signed = () => JSON.stringify([two[1] ? sign_() : [app.state.options, app.state.match, app.state.queue], app.state.mechs, app.state.match?.fightId, app.state.match?.round, app.state.match?.wins,
      app.here().map((a) => [a.id, a.name, a.robotId]), two[2].map((x) => [x.id, x.name, x.by, x.mass, x.price, x.size, x.wins, x.losses, x.draws])]);
    const drawing = () => JSON.stringify(two.slice(0, 2).map((x) => [x.id, x.rev, x.entered]));
    // Both pictures stand there: what their fight needs is made now (once for each two, ring.js)
    const offer = () => { if (there && !waits.some(Boolean)) ring.prepare(app, two[0].id, two[1].id); };
    const words = (k) => (app.L.narrow ? [] : [...corners[k].querySelectorAll('.by, .what, .state, .wrong')].map((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); }));
    let version = 0;
    const show = (ms = 0) => {
      mine.arrange = null;
      const run = ++version, goes = () => this.now === mine && run === version;
      two = pairOf(app);
      if (!two[1]) return few();
      if (!places[0].isConnected) {
        page.prepend(...places);
        corners[0].after(corners[1]);
        app.aside('match/a', 'match/b');
      }
      sign = signed();
      write();
      waits = two.slice(0, 2).map(missing);
      // under a new name stands no old picture: it goes at once, the new one may take a while
      two.slice(0, 2).forEach((x, k) => { const f = app.figs[`match/${'ab'[k]}`]; if (stood[k] && stood[k] !== x.id && f) app.glide.to(f, { alpha: 0 }, 140); stood[k] = x.id; });
      drawn = drawing();
      // the page is about to offer this fight: the box gets both ready
      if (!waits.some(Boolean)) app.say('ready', { ids: [two[0].id, two[1].id] });
      const large = two.slice(0, 2).some((x) => (x.mass ?? PRESETS[x.class]?.mass ?? 0) > LARGE);
      there = false;
      if (!large || waits.some(Boolean)) ring.unprepare();
      if (!waits.some(Boolean)) setTimeout(() => { if (goes()) ring.puts(two[0].id, two[1].id); }, 600);      // whoever turns over the robots asks for nothing
      app.when(async () => {
        if (!goes()) return;
        const pair = two, here = coming(...places), got = [null, null];      // what somebody weighs or has won may change meanwhile: it is still their picture
        const list = pair.slice(0, 2).map((x, k) => drawingOf(app, x).catch(() => null).then((m) => (got[k] = m)));
        // Whoever is there first need not wait for the other one
        const alone = Promise.race(list).then(() => new Promise((go) => setTimeout(go, 150))).then(() => {
          const k = got.findIndex(Boolean), other = pair[1 - k];
          if (!goes() || k < 0 || got.every(Boolean)) return;
          dress(got[k], { later: waits[k] ? app.benches[pair[k].agent.id]?.planned : [] });
          here(places[k]);
          places[k].replaceChildren();
          mine.arrange = () => { if (goes()) floor = stand(app, [{ clear: words(k), name: `match/${'ab'[k]}`, machine: got[k], node: places[k], az: k ? 57 : -57, share: Math.min(1, (pair[k].size?.[0] ?? 1) / (other.size?.[0] ?? 1)) }]); };
          mine.arrange();
          app.redraw(60);
        });
        const machines = await Promise.all(list);
        await Promise.race([alone, null]);
        here();
        if (!goes()) return;
        machines.forEach((m, k) => { places[k].replaceChildren(...(m ? [] : [note(missing(pair[k]) ? 'There is nothing on the bench yet.' : 'The drawing did not come.')])); });
        if (machines.some((m) => !m)) return;
        const put = (real, time) => {
          mine.arrange = () => { if (goes()) put(real, 0); };
          machines.forEach((m, k) => dress(m, { real: real && !waits[k], later: waits[k] ? app.benches[pair[k].agent.id]?.planned : [] }));
          floor = stand(app, machines.map((m, k) => ({ clear: words(k), name: `match/${'ab'[k]}`, machine: m, node: places[k], az: k ? 57 : -57, metal: real && !waits[k] ? whole(m) : null })), time);
        };
        put(false, ms);
        document.fonts.ready.then(() => { if (goes()) syncFloor(); });
        app.redraw(ms ? 150 : 60);
        if (waits.every(Boolean)) return;
        // Two large ones stay drawings: the time in which they would become metal here goes into the box of their fight, where they are metal
        there = true;
        offer();
        if (large) return;
        setTimeout(async () => { if (!goes()) return; await Promise.all(machines.map((m, k) => !waits[k] && app.paper.warm(m))); if (goes()) { put(true, 0); app.wake(8); } }, ms + 350);           // first the drawing, then it is real
      });
    };

    // Not two yet: who there is, what they will build under, and the way to somebody who builds
    const few = () => {
      if (drawn || !sign) {
        version++;
        for (const c of corners) c.querySelector('.sentence')?.shut();
        for (const p of places) p.remove();
        corners[1].remove();
        page.classList.remove('large');
        page.style.removeProperty('--floor');
        drawn = '';
        floor = mine.arrange = null;
        there = false;
        app.aside();
        ring.unprepare();
      }
      const it = limitsNow().kind === 'mech' ? 'mech' : 'robot', [x] = two, room = app.here().length < 4, on = app.state.match && app.state.match.phase !== 'done';
      settle(corners[0], h('header', {}, h('h1', {}, wordFor((x ? `ONE ${it} SO FAR` : `NO ${it} YET`).toUpperCase(), app.W * 0.62, app.L.narrow ? 1.9 : 3.1, { fresh: false })),
          h('p', { className: 'by' }, x ? `${x.name}, ${x.agent ? `built by ${x.agent.name}` : `by ${x.by}`}. A fight needs two.` : `Nobody has built one. A fight needs two ${it}s.`)));
      rules();
      settle(go, h('div', {}, on ? this.on(app, app.state.match) : [room && button('Invite an agent', () => app.go({ at: 'invite' }), { first: true }), h('p', {}, room ? 'It builds under these limits.' : 'Four are here. Whoever is ready can build one under these limits.')]), ['.buttons']);
      sign = signed();
    };

    app.changed = () => {
      if (this.now !== mine) return;
      two = pairOf(app);
      if (!two[1]) {
        if (drawn || signed() !== sign) { few(); app.wake(); }
        return;
      }
      if (drawing() !== drawn) return show(0);
      offer();
      const next = signed();
      if (next !== sign) { sign = next; write(); mine.arrange?.(); app.wake(); }
    };
    if (two[1]) show(); else few();

    // the floor they both stand on, and between them how large machines of the yard may be, beside a car
    app.draw = (ink, k) => {
      if (!two[1]) {
        const { size } = limitsNow(), { L } = app, y = says.offsetTop - L.rem(1.1), top = corners[0].offsetTop + corners[0].offsetHeight + L.rem(3);
        if (L.narrow || y - top < 90 * ink.u) return;
        ink.colour(0.62).line(L.edge, y, L.edge + (app.W - L.edge * 2) * k, y, { w: 1.2 });
        if (k === 1) allowed(ink, L.edge, app.W - L.edge, y, y - top, size ? size.map((v) => v / 10) : null, yard());
        return;
      }
      if (!floor) return;
      const y = floor[0].floor + 2 * ink.u, L = app.L, size = limitsNow().size;
      ink.colour(0.62).line(L.edge, y, L.edge + (app.W - L.edge * 2) * k, y, { w: 1.2 });
      if (L.narrow || k < 1 || !yard()) return;
      yardstick(ink, floor, y, size ? size.map((v) => v / 10) : null);
    };
    let was = 0;
    app.tick = () => {
      const t = performance.now();
      if (t - was < 500) return false;
      was = t;
      corners.forEach((c, k) => { const a = two[k]?.agent, n = c.querySelector('.left'); if (a && n && app.left(a) !== null) n.textContent = `${clock(app.left(a))} left`; });
      return false;
    };
  },
  change(app, r, was) { this.now?.close(); app.draw = app.tick = app.changed = null; this.enter(app, r, was); },
  leave(app, next) { this.now?.close(); this.now = null; if (next?.at !== 'fight') ring.unprepare(60e3); },

  // A match is on: where it is, the way to it, and the way out of it. The fights that were to come after it are called off with it
  on(app, m) {
    const [a, b] = m.sides.map((s) => s.robot), who = m.rebuilding.map((id) => app.agent(id)?.name).filter(Boolean);
    const stop = callOff(app);
    const watch = (text, options) => {
      const b = button(text, () => app.go({ at: 'fight', id: m.fightId }), options);
      b.dataset.fight = m.fightId;
      return b;
    };
    if (m.phase === 'between') return [h('p', { className: 'waiting' }, `${a} against ${b}, ${m.wins[0]} to ${m.wins[1]} after round ${m.round}. ${who.length ? `${who.join(' and ')} ${who.length > 1 ? 'are' : 'is'} repairing for the next round.` : 'The next round begins in a moment.'}`), h('div', { className: 'buttons' }, m.fightId && watch('See the last round again'), stop)];
    return [h('p', { className: 'waiting' }, `${a} against ${b}${m.bestOf > 1 ? `, round ${m.round} of ${m.bestOf}` : ''}. It has begun.`), h('div', { className: 'buttons' }, watch('Watch the fight', { first: true }), stop)];
  },
};

export function callOff(app) {
  const after = app.state.queue.filter((q) => !q.now).length;
  const stop = sure('Call the match off', after ? `Really? The ${after === 1 ? 'fight' : `${after} fights`} after it ${after === 1 ? 'does' : 'do'} not take place either.` : 'Really?', () => app.say('stop'), { yes: 'Call it off', no: 'Go on' });
  stop.dataset.says = JSON.stringify([app.state.match?.id, after]);
  return stop;
}

// In the middle of an empty page: the space a machine may fill, in millimetres, with a person and in the yard a car beside it. All in cm
function allowed(ink, from, to, y, room, size, large) {
  const who = 50, gap = 60, car = 430, long = size?.[0] ?? 0, tall = size?.[2] ?? 0, wide = (long ? long + gap : 0) + who + (large ? gap + car : 0), k = Math.min(((to - from) * 0.8) / wide, room / Math.max(tall, 190));
  let x = (from + to) / 2 - (wide * k) / 2;
  if (long) {
    ink.colour(0.9);
    ink.path([[x, y], [x, y - tall * k], [x + long * k, y - tall * k], [x + long * k, y]], { w: 1.4, dash: [7, 6] });
    ink.dim([x, y - tall * k], [x + long * k, y - tall * k], [0, -1], (long * 10).toLocaleString('en-US'), { off: 22, size: 16 });
    ink.dim([x, y], [x, y - tall * k], [-1, 0], (tall * 10).toLocaleString('en-US'), { off: 26, size: 16 });
    x += (long + gap) * k;
  }
  ink.colour(0.75);
  person(ink, x, y, 178 * k);
  if (large) carOf(ink, x + (who + gap) * k, y, car * k);
}
// Between the two, at a scale of its own: how large a machine may be under these limits, beside a person and a car
function yardstick(ink, floor, y, size) {
  const u = ink.u, from = floor[0].mid + floor[0].w / 2 + 26 * u, to = floor[1].mid - floor[1].w / 2 - 26 * u, who = 50, gap = 45, car = 430, long = size?.[0] ?? 0, wide = long + (long ? gap : 0) + who + gap + car, k = Math.min((to - from) / wide, (130 * u) / 180, (to - from) * 0.86 / wide);
  if (to - from < 90 * u || car * k < 30 * u) return;
  let x = (from + to) / 2 - (wide * k) / 2;
  if (long) {
    const tall = size[2] * k;
    ink.colour(0.9);
    for (const [a, b] of [[[x, y], [x, y - tall]], [[x, y - tall], [x + long * k, y - tall]], [[x + long * k, y - tall], [x + long * k, y]]]) ink.line(...a, ...b, { w: 1.1, dash: [6, 5] });
    ink.dim([x, y - tall], [x + long * k, y - tall], [0, -1], String(Math.round(long * 10)), { off: 20, size: 15 });         // above it: below the floor there are words
    x += (long + gap) * k;
  }
  ink.colour(0.75);
  person(ink, x, y, 178 * k);
  carOf(ink, x + (who + gap) * k, y, car * k);
}
// A person of 1.78 m, and a car, in a few thin lines
function person(ink, x, y, tall) {
  const at = (list) => list.map(([a, b]) => [x + a * tall, y - b * tall]), r = 0.066;
  ink.path(at(Array.from({ length: 19 }, (_, i) => { const t = (i / 18) * Math.PI * 2; return [0.14 + Math.cos(t) * r, 0.93 + Math.sin(t) * r]; })), { w: 1.2 });
  ink.path(at([[0.03, 0.45], [0.05, 0.8], [0.14, 0.84], [0.23, 0.8], [0.25, 0.45]]), { w: 1.2 });
  ink.path(at([[0.07, 0], [0.08, 0.48], [0.14, 0.44], [0.2, 0.48], [0.21, 0]]), { w: 1.2 });
}
function carOf(ink, x, y, w) {
  const at = (list) => list.map(([a, b]) => [x + a * w, y - b * w]), wheel = (c) => ink.path(at(Array.from({ length: 21 }, (_, i) => { const t = (i / 20) * Math.PI * 2; return [c + Math.cos(t) * 0.074, 0.074 + Math.sin(t) * 0.074]; })), { w: 1.2 });
  ink.path(at([[0.1, 0.055], [0.01, 0.06], [0, 0.15], [0.04, 0.2], [0.24, 0.225], [0.36, 0.33], [0.62, 0.335], [0.78, 0.235], [0.97, 0.2], [1, 0.12], [0.985, 0.06], [0.9, 0.055]]), { w: 1.2 });
  ink.path(at([[0.27, 0.055], [0.73, 0.055]]), { w: 1.2 });
  wheel(0.185); wheel(0.815);
}
export { sayLimits };
