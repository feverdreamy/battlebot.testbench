// THE FOUR SECTIONS, and the rules of the next competition. The first page while nobody is here, and one press away from everywhere (the bar).
//   #/sections[/<section>]        <section>: bot-shop, bot-yard, mech-shop, mech-yard
// Pick one, set what it is about, then bring the agents in. Whoever is here already comes along: nobody has to be invited again.
// While nobody is here, or in the section one is in, a rule counts as soon as it is chosen. Another section than that is only looked at (app.draft)
// until the button is pressed: until then nobody at a bench hears of it.
import '../css/sections.css';
import { ending } from '../system/ending.js';
import { button, dot, h, link, mark, sentence, wordFor } from '../system/pieces.js';
import { icon } from '../system/icons.js';
import { classes, FOUR, fourOf, limitsFrom, limitsNow, much, PRESETS, readField, sayField, sizeOf, usualFor } from '../system/rules.js';
import { hear, on, state } from '../system/state.js';
import { usd } from '../system/words.js';
import { printOf } from './robots.js';

// What each is, in two short sentences, and which of the house robots stands for it
const ABOUT = {
  'bot/shop': ['Battle bots built on a bench. Their own program drives them in the fight.', 'house-tenderiser'],
  'bot/yard': ['As large as a car, with engines, oil and steel. Their own program drives them.', 'house-yard-sunday-driver'],
  'mech/shop': ['Upright fighters, as close to a person as they can get. The agent drives it live from the side of the ring.', 'house-mech-one'],
  'mech/yard': ['Tonnes of machine, standing up. The agent climbs inside and drives it live.', 'house-mech-overtime'],
};
export const sectionName = (id) => FOUR.find((f) => f[0] === id)?.[1] ?? 'Small bots';
const usual = (id) => FOUR.find((f) => f[0] === id)[2] ?? classes(id.split('/')[0]).find((p) => p.arena.place === id.split('/')[1])?.preset;
const here = () => fourOf(limitsNow()), known = (id) => ABOUT[id] && usual(id);
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const minutes = (t) => { const m = /(\d+(?:[.,]\d+)?)\s*(h)?/i.exec(t); return m ? Math.max(1, Math.round(parseFloat(m[1].replace(',', '.')) * (m[2] ? 60 : 1))) : null; };
const time = (s) => (s % 60 ? `${s} s` : `${s / 60} min`);
const BAYS = 2;

// The rules that have to be right before anybody builds, each with its name over it. set({ limits } or { clock, bestOf, seconds })
export function rulesOf({ limits: l, options: o, at, set, clock = true }) {
  const rule = (name, part, change) => h('div', { className: `rule${part.key === 'size' ? ' broad' : ''}` }, h('span', { className: 'called' }, name), sentence([part], change));
  const [kind, where] = at.split('/'), of = classes(kind).filter((p) => p.arena.place === where), change = (key, v) => set({ limits: { [key]: key === 'size' && typeof v === 'string' ? v.split(',').map(Number) : v } });
  // the usual steps along the classes of this section, and what goes with the weight there is now
  const steps = (key) => {
    const seen = new Map(of.map((p) => [String(p[key]), p[key]])), own = l.mass !== null && !PRESETS[l.preset] ? usualFor(l.mass)?.[key] : null, big = (v) => (Array.isArray(v) ? v.reduce((a, b) => a * b) : v);
    if (own) seen.set(String(own), own);
    if (l[key] !== null) seen.set(String(l[key]), l[key]);
    if (key === 'money') for (const k of [1, 2, 4]) { const v = (PRESETS[l.preset] ?? of[0]).money * k; seen.set(String(v), v); }
    return [...seen.values()].sort((a, b) => big(a) - big(b)).map((v) => [key === 'size' ? String(v) : v, sayField(key, v)]);
  };
  const typed = { mass: 'Any weight, like 20 kg', money: 'Any sum, like 4,000', size: 'Any size in mm, like 900 × 900 × 700' };
  const limit = (key, none) => ({ key, value: key === 'size' ? String(l.size) : l[key], options: [...steps(key), [null, none]], say: () => (key === 'size' ? sizeOf(l.size) : sayField(key, l[key])).replace(/^any/, 'Any'), own: { label: typed[key], read: (t) => readField(key, t), not: 'Type a number, like in the example' } });
  return [
    of.length > 1 && rule('Weight class', { key: 'preset', value: l.preset, options: of.map((p) => [p.preset, p.name, `${much(p.mass)} kg, ${usd(p.money)}`]), say: (v) => PRESETS[v]?.name ?? 'Your own' }, (_, v) => set({ limits: v })),
    rule('Weight, at most', limit('mass', 'any weight'), change),
    rule('Money to spend', limit('money', 'any amount'), change),
    rule('Size, at most', limit('size', 'any size'), change),
    clock && rule('Time to build', { key: 'clock', value: o.clock, options: [[20, '20 minutes'], [45, '45 minutes'], [90, '90 minutes'], [0, 'No limit', 'as long as they want']], say: (v) => { const t = fourOf(l) === fourOf(limitsNow()) && state.clock; if (t && (t.until === null || t.until > Date.now())) v = t.until === null ? 0 : Math.round((t.until - t.from) / 60e3); return v ? `${v} min` : 'No limit'; }, own: { label: 'Any number of minutes', read: minutes } }, (_, v) => set({ clock: v })),
    rule('Fights', { key: 'bestOf', value: o.bestOf, options: [[1, 'One fight'], [3, 'Best of 3'], [5, 'Best of 5']] }, (_, v) => set({ bestOf: v })),
    rule('One fight lasts', { key: 'seconds', value: o.seconds, options: [[60, '1 minute'], [90, '90 seconds'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes', 'the longest there is']], say: time, own: { label: 'Any time in seconds, 20 to 300', read: (t) => { const m = /(\d+)/.exec(t); return m ? Math.max(20, Math.min(300, Number(m[1]))) : null; } } }, (_, v) => set({ seconds: v })),
  ].filter(Boolean);
}

export const sections = {
  title: () => 'Sections',
  route: (r, app) => { const id = r.id?.replace('-', '/'); return { at: 'sections', id: id && known(id) && id !== here() && app.here().length ? id.replace('/', '-') : undefined }; },
  up: (r, app) => ({ at: app.here().length ? 'home' : 'first' }),
  enter(app, r) {
    const { L } = app, first = r.at === 'first', mine = (this.now = {}), old = app.state.fights[0];
    app.sheet({ lie: 'whole' }, app.was ? 700 : 0);
    app.aside();
    const people = () => app.here(), alone = () => !people().length;
    // what one looks at: the section one is in, or another one with rules that count from the button on
    let at = r.id?.replace('-', '/') ?? here();
    const drafts = (app.drafts ??= {}), draft = () => (at === here() ? null : (drafts[at] ??= { limits: limitsFrom(usual(at)), options: {} }));
    const limits = () => draft()?.limits ?? limitsNow(), options = () => ({ ...app.state.options, ...draft()?.options });
    const set = (more) => {
      const d = draft();
      if (!d) return app.say('options', { options: more });
      const { limits: l, ...rest } = more;
      if (l !== undefined) d.limits = limitsFrom(l, d.limits);
      Object.assign(d.options, rest);
      write();
    };
    const pick = (id) => {
      if (id === at) return;
      at = id;
      if (alone()) app.say('options', { options: { limits: drafts[id]?.limits ?? usual(id) } });
      else history.replaceState(null, '', id === here() ? '#/sections' : `#/sections/${id.replace('/', '-')}`);
      write();
    };

    // ---- the four, each with a machine of its kind
    const cards = h('div', { className: 'cards', role: 'radiogroup', 'aria-label': 'Sections' }), all = new Map(), draws = [];
    for (const [id, name] of FOUR) {
      if (!known(id)) continue;
      const picture = h('span', { className: 'picture' }), state = h('span', { className: 'state' }), what = PRESETS[usual(id)];
      const card = h('button', { type: 'button', role: 'radio', className: 'card', onclick: () => pick(id) }, state, picture, h('b', {}, icon(id), name), h('span', { className: 'about' }, ABOUT[id][0]),
        h('span', { className: 'usual' }, `Usually up to ${much(what.mass)} kg and ${usd(what.money)}`));
      card.tell = () => {
        const on = id === at, is = id === here() && !alone();
        card.setAttribute('aria-checked', String(on));
        state.replaceChildren(...(on ? [icon('tick')] : []), ...(is ? ['You are here'] : on ? ['Chosen'] : []));
      };
      cards.append(card);
      all.set(id, card);
      draws.push(async () => {                                            // once the card is on the page: before that it has no size
        const box = picture.getBoundingClientRect(), bot = app.state.robots.find((b) => b.id === ABOUT[id][1]) ?? app.state.robots.find((b) => b.house && PRESETS[b.class]?.kind === what.kind && PRESETS[b.class]?.arena.place === what.arena.place);
        const print = bot && box.width > 40 && box.height > 30 && await printOf(app, bot, Math.floor(box.width), Math.floor(box.height)).catch((e) => { console.warn(`No drawing of ${bot.name}: ${e.stack ?? e}`); return null; });
        if (print && this.now === mine) picture.replaceChildren(print);
      });
    }

    // ---- the rules: what has to be right before anybody builds, each with its name over it
    const rules = h('div', { className: 'rules' });
    const list = () => rulesOf({ limits: limits(), options: options(), at, set });

    // ---- what happens next
    const act = h('div', { className: 'act' });
    const stays = (app.comesAlong ??= new Set());
    let calls = null;                                                     // the section for which a fight would be called off: asked once more
    const acts = () => (alone() ? acts_() : [acts_(), h('p', { className: 'end' }, ending(app))]);
    const acts_ = () => {
      const crew = people(), names = crew.map((a) => a.name ?? a.label), name = sectionName(at), busy = ['computing', 'showing'].includes(app.state.match?.phase);
      const own = !first && link('Every rule there is', () => app.go({ at: 'match', id: 'limits' }));
      if (alone()) return [button('Invite an agent', () => app.go({ at: 'invite' }), { first: true }), h('p', {}, `They come in one after the other and build for ${name.toLowerCase()} under these rules.`), h('span', { className: 'more' }, old && link('See the last fight', () => app.go({ at: 'fight', id: old.id })), link('The robots', () => app.go({ at: 'robots' })))];
      const go = (fresh) => () => {
        const d = draft(), stay = crew.length > max ? crew.filter((a) => stays.has(a.id)).map((a) => a.id) : undefined;
        const sign = () => fourOf(limitsNow()) + app.here().map((a) => `${a.id}${a.status}${a.robotId}${a.robot?.items}${a.time?.until}`).join(), was = sign();
        // nobody is said to have moved before they have: the server may say no, and then says why
        const offs = [on(() => {
          if (sign() === was) return;
          end();
          delete drafts[at];
          if (this.now === mine) app.go({ at: 'home' });
          app.tell(fresh ? `${listed(names)} start${names.length > 1 ? '' : 's'} again with an empty bench.` : `${listed(stay ? crew.filter((a) => stay.includes(a.id)).map((a) => a.name) : names)} move${(stay ?? names).length > 1 ? '' : 's'} to ${name.toLowerCase()}.`, { ms: 7000 });
        }), hear('oops', () => { end(); write(); })], end = () => { clearTimeout(late); for (const off of offs) off(); }, late = setTimeout(() => { end(); write(); }, 10e3);
        if (!app.say('section', { limits: d?.limits ?? limitsNow(), options: d?.options ?? {}, stay })) return end();
        act.replaceChildren(button(fresh ? 'One moment' : 'They are moving', null, { first: true, busy: true }));
      };
      const max = at.endsWith('/yard') ? BAYS : 4, over = at !== here() && crew.length > max;
      // a fight is on: nobody has to wait for its end, and nobody loses one by a slip of the hand
      const fights = busy && `${app.state.match.sides.map((s) => s.robot).join(' against ')} is still on.`, watch = busy && link('Watch the fight', () => app.go({ at: 'fight', id: app.state.match.fightId }));
      if (busy && at !== here() && calls !== at && !over) return [button(`Move to ${name.toLowerCase()}`, () => { calls = at; write(); }, { first: true }), h('p', {}, `${fights} It would be called off.`), h('span', { className: 'more' }, watch)];
      const call = (then) => (busy ? () => { app.say('stop'); then(); } : then);
      if (at === here()) {
        const again = h('span', { className: 'sure' }), ask = () => again.replaceChildren(link('Start over with new machines', () => again.replaceChildren(h('span', {}, 'Everybody gets an empty bench. What they have entered stays among the robots. '), link('Start over', go(true)), ' ', link('No', ask))));
        ask();
        return [button('Back to the workshop', () => app.go({ at: 'home' }), { first: true }), h('p', {}, `${listed(names)} ${names.length > 1 ? 'are' : 'is'} here. What you change here counts at once, and they are told.`), h('span', { className: 'more' }, crew.length < max && link('Invite another agent', () => app.go({ at: 'invite' })), busy ? watch : again, own)];
      }
      if (over) {
        for (const id of stays) if (!crew.some((a) => a.id === id)) stays.delete(id);
        const n = stays.size;
        return [h('div', { className: 'who-comes' }, h('p', {}, `There is room for two in the yard. Who comes along?`), h('div', { className: 'them' }, crew.map((a) => h('button', { type: 'button', role: 'checkbox', 'aria-checked': String(stays.has(a.id)), onclick: () => { if (stays.has(a.id)) stays.delete(a.id); else if (n < max) stays.add(a.id); write(); } }, dot(a), a.name ?? a.label)))),
          button(`Move to ${name.toLowerCase()}`, n ? call(go(false)) : null, { first: true, off: n ? null : 'Choose one or two of them.' }), h('p', {}, `The others go home. Their robots stay.${busy ? ` ${fights} It is called off then.` : ''}`)];
      }
      const kept = crew.filter((a) => a.robotId).map((a) => a.robot?.name).filter(Boolean);
      if (busy) return [button('Call the fight off and move', call(go(false)), { first: true, red: true }), link('No, let them fight', () => { calls = null; write(); }), h('p', {}, fights)];
      return [button(`Move ${names.length > 2 ? 'everybody' : listed(names)} to ${name.toLowerCase()}`, go(false), { first: true }),
        h('p', {}, `The same agents, a new machine each, under these rules.${app.state.match?.phase === 'between' ? ' The match that is on ends with it.' : ''}${kept.length ? ` ${listed(kept)} stay${kept.length > 1 ? '' : 's'} among the robots.` : ''}`)];
    };

    const write = () => {
      if (this.now !== mine) return;
      for (const c of all.values()) c.tell();
      if (!rules.querySelector('[aria-expanded=true]')) rules.replaceChildren(...list());
      act.replaceChildren(...acts().flat().filter(Boolean));
    };
    const head = h('header', {}, first && h('p', { className: 'name' }, mark(L.narrow ? 1 : 1.15)), h('h1', {}, wordFor(first ? 'CHOOSE A SECTION' : 'SECTIONS', app.W - L.edge * 2, L.narrow ? 1.7 : 2.3, { fresh: !app.was || app.was.at !== app.route.at })), h('p', { className: 'say' }, first ? 'AI agents design a fighting machine here and build it part by part. You watch, and then they fight. What should they build?' : 'What should they build? Pick one, then set the rules.'));
    app.fill(h('div', { className: 'words wide four' }, head, cards, h('section', { className: 'set' }, h('h2', {}, 'The rules'), rules), act));
    write();
    app.when(() => { for (const d of draws) d(); });
    let was = here();
    app.changed = () => {
      if (this.now !== mine) return;
      if (first && !alone()) return app.go({ at: 'home' }, { replace: true });
      if (was !== here()) { if (at === was || alone()) at = here(); was = here(); }         // somebody else has chosen, or the server has taken what was chosen here
      write();
    };
  },
  change(app, r, was) { this.enter(app, r, was); },
  leave() { this.now = null; },
};
