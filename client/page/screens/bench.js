// One agent at their bench. This file holds what is the same on all pages of a bench (heading, tabs, where the sheet lies, the views) and the
// page "Now". The others are in parts.js, wiring.js, tests.js, program.js and notebook.js; each of them is an object with
//
//   open           how much of the width the live room keeps, 0..1; left out: all but the column of words
//   phone          { open, words } for a phone, see app.sheet
//   show(app, c)   the camera                                     dress(app, c)   how the drawing looks
//   words(app, c)  what stands in the column                      beside(app, c)  what stands beside the column, if anything
//   key(app, c)    text: when it changes, the words are written anew, and the camera stays where it is
//   draw(app, c)   gives (ink, k) => …                             tick(app, c)   gives (dt) => busy
//   stop(app, c)   puts things back when one goes on to another page
//   views          the views that stand at the foot of the live room, with Take apart and Cut open
//   open, foot, views may also be (app, c) => value
//
// c: { r, agent, more, key, m, model, seat }: the route, the agent, benches[agent], and of what stands on its bench the name of the drawing, the
// drawing and the model (null while there is nothing), and the seat
import '../css/bench.css';
import { VIEWS } from '../system/app.js';
import { ending } from '../system/ending.js';
import { anewQuietly, button, field, h, heading, isQuiet, link, measure, note, opener, pencil, tabs, word } from '../system/pieces.js';
import { pointToDamage, repairKey, report } from '../system/repairs.js';
import { limitsNow, yard } from '../system/rules.js';
import { itemsOf, wrong } from '../system/stage.js';
import { minutesOf, takesTime } from '../system/state.js';
import { timeActs } from '../system/time.js';
import { comes, doesOf, halted, LATE as ENDS, noteOf } from '../system/strip.js';
import { ago, Cap, clock, count, kg, named, usd } from '../system/words.js';
import { isReady, labelOf, whyOf } from '../system/readiness.js';
import { callBack, quiet as gone } from './call.js';
import { notes } from './notebook.js';
import { part, parts } from './parts.js';
import { program } from './program.js';
import { tests } from './tests.js';
import { wiring } from './wiring.js';
import { handOf, written } from './writing.js';

const TABS = { now: 'Now', parts: 'Parts', wiring: 'Wiring', tests: 'Tests', program: 'Program', notes: 'Notebook' };
export const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const COMES = new Set(['arriving', 'invited']);
// In the store, and not only there some steps ago: not every step has a place of its own
const shops = (app, a) => a.station === 'catalogue' && ['catalogue', undefined].includes(app.benches[a.id]?.does?.tool);
const LATE = 20;                                     // seconds the hands may be behind before the page says so

// From where one sees the face of what turns about this axis, in the robot's own directions: 0 is its front. Not further round the bench than needed
export function turnedTo(app, { key }, axis) {
  const turn = app.turnOf(key), home = -110 - turn, at = Math.atan2(axis.y, axis.x), seen = (az) => Math.abs(Math.cos((az * Math.PI) / 180 - at));
  return { az: [0, 24, -24, 38, -38, 48, -48].map((x) => home + x).find((az) => seen(az) > 0.62) ?? home + 45 };
}
// What the server says about a problem: at which part, at which wire
export const placeIn = (p) => (p.part ? { tab: 'parts', part: p.part } : p.wire ? { tab: 'wiring', part: undefined } : null);
export const stops = (more) => more.problems.filter((p) => p.stops);
// The page only knows what it has heard: whoever opened it late is not told that nothing was tested
export const untested = (agent, more) => (more.all ? `${agent.name ?? 'They'} has not tested anything yet.` : `No test of ${agent.name ?? 'theirs'} was heard of while this page was open. The next one stands here.`);

// ---- Now: the live room has nearly everything, the sheet is only as large as what there is to say

const TIMES = { store: 'Left in the store', design: 'Time left', rebuild: 'Left to rebuild', grace: 'A little more time, to pass inspection', finish: 'Left to change the machine' };

const now = {
  views: (app, c) => c.m && ['round', 'top', 'side', 'front'],
  // Its owner and the robot, whole. In the yard the bay with everything that goes on in it
  show(app, c) { app.show(`bench/${c.seat}`, { key: c.key, owner: true, el: 19, fill: 0.86, free: 'live', post: 'bay' }); },
  dress(app, c) { if (c.m) app.robot(c.key, { hot: stops(c.more).map((p) => p.part) }); },
  words(app, c) {
    const { agent: a, more, key } = c, o = limitsNow(), list = stops(more), hand = handOf(a.name ?? a.label), wide = app.L.col, size = app.L.short ? 0.92 : 1, fresh = !c.quiet;
    const mass = a.robot?.mass, money = a.robot?.price, last = more.says.find((line) => line.at >= Math.max(a.sectionAt ?? 0, a.changed?.at ?? 0)), told = h('div', { className: 'told', 'aria-live': 'polite' });
    this.toldAt = told;
    // what one has said stays there until it is answered, and then the answer stands under it
    this.told = () => {
      const t = app.benches[a.id]?.told, is = t && `${t.text}${t.answer}${t.read}`;
      const told = this.toldAt;
      if (told.key === is) return;
      told.key = is;
      told.replaceChildren(...(t ? [h('p', {}, `You: “${t.text}”`), t.answer ? written(t.answer, { hand, wide, size, fresh: !isQuiet(), from: 0.1 }) : note(t.read ? `${a.name} has read it.` : `${a.name} reads it before the next step.`)] : []));
    };
    this.told();
    const limit = (v, most, unit) => (most === null ? { k: null, of: 'no limit' } : { k: v / most, red: v > most, of: `of ${unit(most)}` });
    return [
      halted(a) && h('p', { className: 'stopped', role: 'alert' }, `${a.name ?? a.label} has stopped`, h('small', {}, a.error)),
      a.before && this.met(app, a),
      this.time(app, a, fresh),
      report(app, a),
      isReady(a) && a.robot?.items > 0 && h('div', { className: 'admire' }, button(`Look at the finished ${a.robot.name ?? 'robot'}`, () => app.admire(a.id))),
      !COMES.has(a.status) && h('div', { className: 'talk' },
        more.testing ? h('p', { className: 'does-now' }, `Tests it now: ${more.testing.title.replace(/^./, (x) => x.toLowerCase())}.`) : a.status === 'testing' ? h('p', { className: 'does-now' }, 'Gets a test ready.') : noteOf(app, a) ? h('p', { className: 'does-now' }, a.note) : a.thinking ? h('p', { className: 'does-now' }, 'Thinks.') : null,
        last && !app.benches[a.id]?.told && h('div', { className: 'says' }, written(last.text, { hand, wide, size, fresh, from: 0.35 }), h('small', {}, ago(last.at))),
        field({ label: `Tell ${a.name} something`, send: (text) => { app.say('say', { agent: a.id, text }); return null; } }), told, this.earlier(app, a, more)),
      COMES.has(a.status) && h('p', { className: 'does-now' }, a.status === 'invited' ? 'The invitation is written. They come in when they have read it.' : comes(a)),
      a.status === 'invited' && link('Show the invitation', () => app.go({ at: 'invite', id: a.id })),
      a.robot?.items ? h('div', { className: 'pair' },
        measure({ name: 'Weight', value: kg(mass), ...limit(mass, o.mass, (x) => `${x.toLocaleString('en-US')} kg`) }), measure({ name: 'Money', value: usd(money), ...limit(money, o.money, usd) }))
        : !COMES.has(a.status) && note('Nothing stands on the bench yet.'),
      a.robot?.items > 0 && (list.length ? pencil(list.map((p) => ({
        say: p.say, go: placeIn(p) && (() => app.go({ at: 'bench', id: a.id, ...placeIn(p) })), point: (on) => app.when(() => app.robot(key, { hot: on ? [p.part] : list.map((x) => x.part) })),
      })).slice(0, app.L.short ? 4 : 7), `${count(list.length, 'thing')} before it can fight`) : a.robot.problems ? note(`${count(a.robot.problems, 'thing')} before it can fight.`) : note(isReady(a) ? 'It has passed inspection.' : 'It would pass inspection as it is.')),
    ];
  },
  key: (app, { agent: a, more, m }) => [a.name, a.status, a.readiness, a.changed?.kind, a.sectionAt, repairKey(a.id), takesTime(a), app.state.options.clock, app.state.testing.open, shops(app, a), noteOf(app, a), a.error, a.thinking, a.before?.name, a.robot?.items > 0, a.robot?.mass?.toFixed(3), a.robot?.price, a.robot?.problems, more.says[0]?.at, more.testing?.title, a.time?.phase, a.time?.until, !!m, more.log[0]?.at, ...stops(more).map((p) => p.say), JSON.stringify(limitsNow())].join('|'),
  // Somebody of this name was here before. Only their owner knows whether it is the same one
  met(app, a) {
    const { name, robots = [], at } = a.before, built = robots.map((r) => r.name ?? r);
    return h('div', { className: 'met' }, h('p', {}, `A ${name} was here before${at ? `, ${ago(at)}` : ''}${built.length ? `, and built ${listed(built.slice(0, 3))}` : ''}. Is it the same one?`),
      h('p', { className: 'two' }, link('Yes, the same', () => app.say('same', { agent: a.id })), link('No, somebody new', () => app.say('same', { agent: a.id, no: true }))));
  },
  // What they did before this, the last of it first
  earlier(app, a, more) {
    const list = more.log.filter((l) => !l.say && l.text).slice(0, 40);
    if (!list.length) return null;
    const node = h('div', { className: 'earlier' }), show = (open) => {
      this.open = open ? a.id : null;
      node.replaceChildren(link(open ? 'Less' : `What ${a.name ?? 'they'} did last`, () => show(!open)), ...(open ? [h('ol', {}, list.slice(0, 14).map((l) => h('li', {}, h('span', {}, Cap(named(l.text.replace(`${a.name} `, ''), more.model))), h('small', {}, ago(l.at)))))] : []));
    };
    show(this.open === a.id);
    return node;
  },
  // For whom somebody who is ready waits. While two have a rematch between them the others have no part in it, and wait for nobody of the two
  late(app, a) {
    const open = app.state.rematches.open.map((r) => r.sides.map((s) => s.agent).filter(Boolean)), mine = open.find((r) => r.includes(a.id));
    return app.here().filter((x) => x !== a && !['ready', 'fighting'].includes(x.status) && (mine ? mine.includes(x.id) : !open.some((r) => r.includes(x.id)))).map((x) => x.name ?? x.label);
  },
  // The one large thing: how long they still have, or that they are through
  time(app, a, fresh) {
    const { L } = app, big = L.narrow ? 3.4 : L.short ? 3.2 : 4.6, left = app.left(a), may = takesTime(a);          // no button for what the server would refuse
    const said = (name, text, of, act) => h('div', { className: 'measure big open' }, h('span', { className: 'name' }, name), word(text, (L.narrow || L.short ? 3 : 4.2) * (text.length > 11 ? 0.7 : 1), { fresh }), (of || act) && h('span', { className: 'of' }, h('span', {}, of ?? ''), act && link(...act)));
    this.clock = null;
    if (COMES.has(a.status)) return word('ON THE WAY', L.narrow || L.short ? 2.2 : 2.9, { fresh });
    if (a.status === 'fighting') return said(a.robot?.name ?? a.name, 'IN THE FIGHT', null, app.state.match?.fightId ? ['Watch the fight', () => app.go({ at: 'fight', id: app.state.match.fightId })] : null);
    // the one clock runs for everybody, also for whoever has handed a machine in: they go on making it better, and what is in fights if they change nothing
    const isIn = !!a.robotId && !gone(a) && !app.state.match?.rebuilding?.includes(a.id), acts = () => h('span', { className: 'acts' }, timeActs(app));
    const inNote = () => {
      const machine = app.state.robots.find((r) => r.id === a.robotId)?.name ?? a.robot?.name ?? 'The machine';
      return h('span', { className: 'of in' }, isReady(a) ? `${machine} can fight now.` : `${whyOf(a) || 'Still working.'} The last entry stands until the next one passes.`);
    };
    if (!a.time) {
      const late = this.late(app, a), ready = isReady(a);
      const node = said(a.name ?? a.label, gone(a) ? 'AWAY' : a.status === 'resting' ? 'RESTS' : labelOf(a).toUpperCase(), ready ? (late.length ? `Waits for ${listed(late)}` : null) : isIn ? null : 'as long as they want', ready && !late.length && app.here().length > 1 ? ['To the match', () => app.go({ at: 'match' })] : null);
      if (isIn) node.append(inNote());
      if (may) node.append(acts());
      return node;
    }
    const over = left === null || left <= 0, phase = a.time.phase, of = minutesOf(a);
    const node = left === null ? said(labelOf(a), phase === 'out' ? 'OUT OF TIME' : 'NO LIMIT', ENDS[phase]?.replace('Out of time. ', '') ?? null)
      : measure({ name: [labelOf(a), TIMES[phase] ?? 'Time left'].filter(Boolean).join(' · '), value: clock(left), big, k: left / (of * 60), red: left < 120, of: over ? 'The time is over' : `of ${count(of, 'minute').toLowerCase()}${app.here().length > 1 && phase === 'design' ? ', the same for everybody' : ''}` });
    if (left !== null) { this.clock = { node, a, of }; node.dataset.says = JSON.stringify([labelOf(a), a.changed?.kind, phase, of, a.time.until, over, left < 120, isIn && a.robotId, may, app.state.testing.open, app.here().length > 1]); }
    if (phase === 'grace') node.append(h('span', { className: 'of in' }, ENDS.grace));
    if (isIn) node.append(inNote());
    if (may) node.append(acts());
    return node;
  },
  draw: (app, { key, m, more, agent }) => (ink, k) => {
    if (!m || app.apart > 0.03 || app.cut) return;
    pointToDamage(app, ink, agent, key, k);
    stops(more).slice(0, 7).forEach((p, n) => { if (p.part) wrong(app, ink, key, [p.part], n + 1, Math.max(0, Math.min(1, k * 2 - 0.5 - n * 0.3)), { missing: more.planned.includes(p.part) }); });
  },
  tick() {
    let said = '';
    return () => {
      const t = this.clock;
      if (!t) return false;
      const left = Math.max(0, (t.a.time.until - Date.now()) / 1000), text = clock(left);
      if (text !== said) { said = text; t.node.set({ value: text, k: left / (t.of * 60), red: left < 120 }); }
      return false;
    };
  },
};
// The page goes on with the pieces that stayed. Where a whole block stayed because it said the same, nobody was asked about the pieces in it: `had` are those of before
const this_ = (page, stayed, had) => {
  const now_ = (node, before) => stayed.get(node) ?? (!node?.isConnected && before?.isConnected ? before : node);
  page.toldAt = now_(page.toldAt, had.told); if (page.clock) page.clock.node = now_(page.clock.node, had.clock);
};
// Sending somebody home: a quiet word beside their name, asked twice, and the question stands under it. It stays while they go on building:
// the page is written anew with every part they fit
let asks = null;
function home(app, a, quiet) {
  if (!quiet) asks = null;
  const name = a.name ?? a.label ?? 'them', made = h('div', { className: 'home' });
  // the page is written anew piece by piece, and the words that ask may be older or newer than the button
  const at = () => (made.isConnected ? made : app.leaf.querySelector('.words .home') ?? made), shut = () => { asks = null; at().replaceChildren(); };
  const ask = (node) => { asks = a.id; node.replaceChildren(
    h('p', {}, `${name} stops, and the room is free again. ${name} comes back only with a new invitation.${a.robotId ? ` ${a.robot.name} stays among the robots.` : ''}`),
    h('p', { className: 'two' }, link(`Send ${name} home`, () => { if (app.say('dismiss', { agent: a.id })) app.go({ at: 'home' }); }, { red: true }), link(`Let ${name} stay`, shut)),
    h('p', {}, ending(app))); };
  if (asks === a.id) ask(made);
  return { node: made, act: link('Send home', () => (at().firstChild ? shut() : ask(at()))) };
}

const PAGES = { now, parts, wiring, tests, program, notes };
const pageOf = (r) => (r.part && (r.tab === 'parts' || r.tab === 'wiring') ? part : PAGES[r.tab]);
const value = (x, app, c) => (typeof x === 'function' ? x(app, c) : x);
const about = (app, r, quiet) => {
  const agent = app.agent(r.id), key = app.keyOf(agent), m = app.machines[key] ?? null;
  return { r, agent, more: app.benchOf(agent.id), key, m, model: m?.model ?? null, seat: agent.bench, quiet };
};

export const bench = {
  route(r, app) { return app.agent(r.id) ? { ...r, tab: TABS[r.tab] ? r.tab : 'now' } : { instead: { at: 'home' } }; },
  title: (app, r) => app.agent(r.id)?.robot?.name ?? app.agent(r.id)?.name ?? 'A bench',
  up: (r) => (r.part && r.tab !== 'notes' ? { at: 'bench', id: r.id, tab: r.tab } : r.tab !== 'now' ? { at: 'bench', id: r.id } : null),

  enter(app, r) { app.view = 'round'; this.open(app, r, null, app.was === r); },
  change(app, r, was) {
    if (r.tab !== was.tab || r.part !== was.part) app.whole(app.subject);
    Object.assign(app, { view: 'round', turned: false });
    this.open(app, r, was);
    app.redraw();
  },

  // quiet: something about it has changed while one looks. The words are written anew, and nothing moves
  open(app, r, was = null, quiet = false) { return quiet ? anewQuietly(() => this.lay_(app, r, was, true)) : this.lay_(app, r, was, false); },
  lay_(app, r, was, quiet) {
    this.stop?.();
    const agent = app.agent(r.id), c = about(app, r, quiet), page = pageOf(r), { more } = c, robot = agent.robot?.items ? agent.robot : null;
    app.subject = c.key;
    // its drawing is on the way: everything else is there already
    if (robot && !c.m && !this.waits) {
      this.waits = true;
      app.when(() => app.machine(c.key).catch((e) => console.warn(e.message)).finally(() => { this.waits = false; if (app.route === r && app.machines[c.key]) { this.open(app, r, r, true); if (!app.turned && !app.staying) app.reshow(0); app.redraw(100); } }));
    }
    if (r.part && page === part && (c.m ? !itemsOf(app, c.key, r.part).length : !robot)) return app.go({ at: 'bench', id: r.id, tab: r.tab }, { replace: true });      // it has no such part (any more)
    const bad = { wiring: more.problems.filter((p) => p.stops && p.wire && !p.part).length, tests: more.tests.filter((t) => t.ok === false).length };
    const leave = page === now ? home(app, agent, quiet) : null, name = agent.name ?? agent.label ?? 'Somebody';
    const title = [
      page === part && c.m ? page.heading(app, c) : heading({
        title: r.tab === 'notes' ? `${name}’s notebook` : robot?.name ?? name, agent, act: leave?.act, size: r.tab === 'notes' ? 1.7 : 2, fresh: !was && !quiet,
        by: [r.tab === 'notes' ? robot && `builds ${robot.name}` : robot && name, agent.model, agent.vision === false && 'cannot see pictures'].filter(Boolean).join(', '),
      }),
      leave?.node, page === now && gone(agent) && callBack(app, [agent]), page !== part && tabs(Object.entries(TABS).map(([id, text]) => ({ id, name: text, n: bad[id] ?? 0, red: true })), r.tab, (tab) => app.go({ at: 'bench', id: r.id, tab })),
    ];
    const old = quiet && app.leaf.querySelector('.words'), kept = old && { top: old.scrollTop, focus: old.contains(document.activeElement) && document.activeElement.textContent, writes: !!document.activeElement?.closest?.('.field') };
    const had = { told: now.toldAt, clock: now.clock?.node };
    const body = (c.m || page.bare ? page.words(app, c) : this.nothing(app, c, robot)).filter(Boolean);
    if (was && !quiet) for (const n of body) n.classList.add('fresh-words');
    const which = c.m && value(page.views, app, c);
    const all = [h('div', { className: `words side ${page === part ? 'part' : r.tab}` }, title, ...body), (which || (page === now && yard())) && views(app, c, which || []), (c.m || page.bare) && page.beside?.(app, c)];
    if (quiet && page === now) {                            // what it says still, stays: a button is not taken away under the finger, and nothing flickers
      const stayed = app.refill(['.talk', '.pair'], ...all);
      this_(now, stayed, had);
      now.told?.();
    } else app.fill(...all);
    app.leaf.className = `leaf bench ${app.was && !was && !quiet ? 'comes' : ''}`;
    if (kept) { const n = app.leaf.querySelector('.words'); n.scrollTop = kept.top; if (kept.writes) n.querySelector('.field input')?.focus({ preventScroll: true }); else if (kept.focus) [...n.querySelectorAll('button')].find((b) => b.textContent === kept.focus)?.focus(); }
    const show = c.m || page.bare ? page : now, lay = { lie: 'side', open: value(show.open, app, c) ?? null, foot: value(show.foot, app, c) ?? 'words', phone: value(show.phone, app, c) };
    if (!quiet) {
      app.sheet(lay, app.was ? 760 : 0);
      this.gap = app.room.ready && !app.room.built(agent.bench);
      if (page.detach && c.m) app.detach('plan'); else app.attach('plan');
      app.glide.to(app.P, { flat: c.m ? page.flat ?? 0 : 0 }, app.was ? 700 : 0);
      app.turns = page.turns === undefined ? { el: [4, 84], zoom: [0.6, 4] } : page.turns;
      if (this.gap) app.show('home', { free: 'live' }); else show.show(app, c);         // their room is only just being built: until it stands one sees the house, and then one flies in
    } else if (JSON.stringify([lay.open, lay.foot]) !== this.lay) { const at = app.pulled; app.sheet(lay, 500); app.pulled = at; }
    this.lay = JSON.stringify([lay.open, lay.foot]);
    app.when(() => { if (c.m && (page !== notes || !notes.has(c))) { app.aside(c.key); page.dress?.(app, c); } else app.aside(); });
    const pen = c.m || page.bare ? page.draw?.(app, c) : null, run = c.m || page.bare || page === now ? page.tick?.(app, c) : null, seen = page.key?.(app, c), first = [c.m, robot?.name, name, agent.robot?.items > 0, agent.hears].map(String).join();
    this.stop = () => { page.stop?.(app, c); this.stop = null; };
    app.changed = () => {
      const a = app.agent(r.id);
      if (!a) return app.go({ at: 'home' }, { replace: true });
      now.told?.();
      const next = about(app, r, true), typing = app.leaf.querySelector('.field input');
      if (typing?.value || app.leaf.querySelector('.slot .list')) return;               // whoever writes is not interrupted
      if (next.m !== c.m || page.key?.(app, next) !== seen || [next.m, a.robot?.items ? a.robot.name : undefined, a.name ?? a.label ?? 'Somebody', a.robot?.items > 0, a.hears].map(String).join() !== first) this.open(app, r, r, true);
    };
    app.draw = (ink, k) => { if (app.ready && !app.staying) pen?.(ink, k); };
    app.tick = (dt, t) => { this.caption?.(); return app.ready ? run?.(dt, t) ?? false : false; };
    app.label = c.model && ((id) => { const i = c.model.items.find((x) => x.id === id); return i ? [i.label ? i.label.replace(/^./, (x) => x.toUpperCase()) : i.name, kg(i.mass)] : null; });
    app.onPart = page.pick === false || !c.m ? null : (id, pressed) => {
      if (id?.startsWith('wire/')) return;
      if (pressed) return app.go({ at: 'bench', id: r.id, tab: r.tab === 'wiring' ? 'wiring' : 'parts', part: id });
      page.over?.(app, c, id);
    };
    app.onLive = (hit, pressed) => {
      if (hit?.kind === 'person' && hit.agent) { if (pressed) { if (hit.agent === r.id) app.stay(r.id); else app.go({ at: 'bench', id: hit.agent }); } return true; }
      return false;
    };
    this.stays(app, r);
  },
  // There is nothing on the bench, or its drawing is on the way
  nothing(app, { r, agent }, robot) {
    if (r.tab === 'now') return now.words(app, about(app, r));
    return [note(robot ? 'The drawing is on its way.' : { parts: 'There is no robot on this bench yet, so there are no parts.', wiring: 'There is no robot on this bench yet, so nothing is wired.', tests: untested(agent, app.benchOf(agent.id)), program: 'There is no robot on this bench yet.' }[r.tab])];
  },
  // Over the room, at its upper left: going along with them
  stays(app, r) {
    const node = h('div', { className: 'stay over-room' }), a = app.agent(r.id), name = a.name ?? a.label;
    const show = () => {
      const on = app.staying === r.id, there = app.room.ready && !['arriving', 'invited'].includes(app.agent(r.id)?.status);
      node.hidden = !there || (!on && r.tab !== 'now');
      node.classList.toggle('on', on);
      if (this.gap) return node.replaceChildren(h('p', {}, 'The room is being built.'));
      node.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => app.stay(r.id) }, on ? 'Back to the bench' : `Stay with ${name}`), ...(on ? [h('p', {}, h('b', {}, name), h('span', { className: 'does' }))] : []));
    };
    let is = '';
    const late = h('p', { className: 'late', hidden: true }), many = h('span', {});
    late.append(many, h('button', { type: 'button', onclick: () => { app.room.catchUp(r.id)?.now(); late.hidden = true; } }, 'Show it finished'));
    this.caption = () => {
      if (this.gap && app.room.built(app.agent(r.id)?.bench)) { this.gap = false; if (app.route === r && !app.staying) { const c = about(app, r); (c.m || pageOf(r).bare ? pageOf(r) : now).show(app, c); } }
      const x_ = app.room.ready ? app.room.catchUp(r.id) : null, n = x_ && x_.behind > LATE ? app.room.missing(r.id).length : 0;
      if (late.hidden !== !n) late.hidden = !n;
      if (n) { const text = `${n} ${n === 1 ? 'part' : 'parts'} still to be put on, ${Math.round(x_.behind / 5) * 5} s behind.`; if (many.textContent !== text) many.textContent = text; }
      const now_ = `${this.gap}${app.staying}${app.room.ready}${app.agent(r.id)?.status}`, does = node.querySelector('.does'), x = app.agent(r.id);
      if (now_ !== is) { is = now_; show(); }
      if (does && x) { const text = doesOf(app, x); if (does.textContent !== text) does.textContent = text; }
    };
    show();
    app.leaf.append(node, late);
  },
  leave() { this.stop?.(); this.caption = null; this.waits = false; },
};

// In the yard, from where one watches (system/hall.js, post). No name: that of who builds there
const POSTS = [['bay', 'Whole work area'], ['person'], ['hands', 'The hands'], ['back', 'From behind'], ['above', 'From above']];
// One line of places to stand, and whether one is flying about on one's own. How that is done stands beside it, or nobody would know
export function watching(app, places, { is, go }) {
  const free = h('button', { type: 'button', onclick: () => app.fly() }, 'Free camera'), node = h('div', { className: 'watch' }, h('span', { className: 'of' }, 'Watch'),
    ...places.map(([id, text]) => h('button', { type: 'button', 'data-post': id, onclick: () => go(id) }, text)), free, h('span', { className: 'how' }, 'Drag to turn, right button to slide, wheel to go nearer, W A S D and Q E to fly'));
  node.show = () => { node.hidden = !app.room.out; free.setAttribute('aria-pressed', String(app.view === 'free')); for (const b of node.querySelectorAll('[data-post]')) b.setAttribute('aria-pressed', String(is(b.dataset.post))); };
  return node;
}

// Over the live room: from where one looks, and the two ways to open the robot
export function views(app, { key, agent }, which) {
  const node = h('div', { className: 'views at-foot over-room' }), out = yard() ? watching(app, POSTS.map(([id, text]) => [id, text ?? agent.name ?? 'The builder']), { is: (id) => app.view === `post ${id}`, go: app.stand }) : null;
  const show = () => { for (const b of node.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === app.view)); node.hidden = !!app.staying; out?.show(); for (const o of node.querySelectorAll('.opener')) o.show(); };
  for (const [name, [text]] of Object.entries(VIEWS)) if (which === true || which.includes(name)) node.append(h('button', { type: 'button', 'data-view': name, onclick: () => app.when(() => app.look(name)) }, text));
  node.prepend(h('i', { className: 'shade' }));
  if (out) { node.classList.add('two'); if (which.length) node.prepend(h('span', { className: 'of' }, 'Machine')); node.prepend(out); }
  if (which === true || which.length) node.append(h('span', { className: 'gap' }),
    opener('Take apart', () => app.apart, (k, ms) => app.when(() => app.step('spread', key, k, ms)), 0.6),
    opener('Cut open', () => app.cut, (k, ms) => app.when(() => app.step('open', key, k, ms)), 0.5));
  app.onView = show;
  show();
  return node;
}
