// THE FIGHT. The box takes the whole window. At its upper corners who is who and how each one stands, in the middle the time, and at the foot
// one sentence for a hit that matters, over a ruler on which every hit so far has the colour of the one who made it.
import { remaining } from '../system/round-clock.js';
import '../css/fight.css';
import { button, enamelOf, h, HEX, link, place, SEATS, word, wordFor } from '../system/pieces.js';
import { pen } from '../system/letters.js';
import { ago, Cap, clock, kg } from '../system/words.js';
import { fighters } from './match.js';
import { lay, lies } from './blows.js';
import { dress, machineOf, makerOf } from './pair.js';
import { Moves } from '../../show/moves.js';
import { planOf } from './plan.js';
import { passage } from './pace.js';
import { isOn, keptOf, ring, shownAs } from './ring.js';
import { faceOff, saidBefore } from './said.js';
import { tale } from './tale.js';
import { recentRecovery } from '../system/recovery.js';

const fault = (app, id) => isOn(id) ? recentRecovery(
  app.state.duel?.fightId === id ? app.state.duel : null,
  ring.fight === id ? ring.arena?.tape : null,
) : '';

const SPEEDS = [[0.25, '¼', 'A quarter as fast'], [0.5, '½', 'Half as fast'], [1, '1', 'As fast as it was'], [2, '2', 'Twice as fast']];
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); return n; };

export const fightOf = (app, id) => app.state.fights.find((f) => f.id === id) ?? null;
export const matchOf = (app, id) => (app.state.match?.fightId === id ? app.state.match : null);
// Who fights: [{ id, name, by, house, agent, colour }]. The colour is what their hits are drawn in: that of the one who built it and is here, else the
// one that was kept with the fight, and for house robots the one of the four that is furthest from the other. No two look the same
const apart = (a, b) => Math.hypot(...[1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16) - parseInt(b.slice(k, k + 2), 16)));
const DARK = 170;                                                       // red, green and blue together: less than that is not to be seen on the blue
// m: a match that has not begun yet, { a, b, sides }
export function sidesOf(app, id, m = matchOf(app, id)) {
  const f = fightOf(app, id), all = fighters(app), used = new Set();
  const list = f || m ? [0, 1].map((k) => { const of = [(f ?? m).a, (f ?? m).b][k], x = all.find((y) => y.id === of); return { id: of ?? null, name: f?.names?.[k] ?? m?.sides[k]?.robot ?? x?.name ?? 'A robot', by: f?.by?.[k] ?? m?.sides[k]?.by ?? null, house: !!x?.house, agent: makerOf(app, of) }; }) : [0, 1].map((k) => ({ id: null, name: ring.fight === id && ring.story?.names[k] || 'A robot', by: null, house: false, agent: null }));
  for (const x of list) if (x.agent && !used.has(enamelOf(x.agent))) { x.colour = enamelOf(x.agent); used.add(x.colour); }
  list.forEach((x, k) => {
    const had = f?.colours?.[k] ?? m?.sides[k]?.colour ?? '';
    if (!x.colour && !x.house && HEX.test(had) && apart(had, '#000000') > DARK / 2 && [...used].every((c) => apart(c, had) > 60)) { x.colour = had; used.add(had); }
  });
  for (const x of list) if (!x.colour) { const far = (c) => Math.min(999, ...[...used].map((o) => apart(o, c))); x.colour = [...SEATS].sort((a, b) => far(b) - far(a))[0]; used.add(x.colour); }
  return list;
}
// Large machines have many more parts that can break: working out their fight takes long
export const heavy = (app, id) => (matchOf(app, id)?.sides ?? []).some((x) => x.kg > 60);
export const spot = (x, more = '') => h('i', { className: `dot ${more}`.trim(), style: `--enamel: ${x.colour}`, 'aria-hidden': 'true' });
let told = null, stop = null, next = 0, late = 0;                                              // what has to end when one leaves
const whose = (x) => (x.house ? 'House robot' : x.agent ? x.agent.name : x.by ? `by ${x.by}` : '');
// What an address means that names no fight: the one that is on, or the last one there was
export const named = (r, app) => { const m = app.state.match, id = r.id ?? (m && isOn(m.fightId) ? m.fightId : app.state.fights[0]?.id); return id ? { ...r, id } : { instead: { at: 'match' } }; };

export const fight = {
  title: () => 'The fight',
  route: named,
  up: () => ({ at: 'home' }),
  enter(app, r) {
    app.leaf.classList.add('fight');                                        // the count uses the same page
    const live = isOn(r.id), coming = r.tab === 'in' && !live, kept = keptOf(r.id), at = r.tab === 'count' ? 'count' : Math.max(0, +(r.tab ?? (live ? kept?.t : 0) ?? 0) || 0);
    let gone = false;
    stop = () => { gone = true; removeEventListener('keydown', keys, true); clearTimeout(next); clearInterval(late); };
    const keys = (e) => {
      if (!ring.ready || e.target.closest?.('input, select')) return;
      const step = { ArrowLeft: -3, ArrowRight: 3 }[e.key];
      if (step) ring.seek(ring.t + step); else if (e.key === ' ' && !e.target.closest?.('button')) ring.pause(); else return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener('keydown', keys, true);
    app.net.left = false;
    app.net.away();                                                        // somebody watches it
    if (coming) ring.close(app);                                            // from the moment they come in: the box begins anew
    if (ring.ready && ring.fight === r.id && !ring.broken) {
      if (at || Number(r.tab) === 0 || !['fight', 'intro', 'corner'].includes(ring.phase)) {
        ring.seek(at === 'count' ? ring.story.bell - 2.6 : at);
        if (!live && app.was?.at === 'result') ring.pause(false);
      }
      return rims(app, r);
    }

    const { says, spoken } = waiting(app, r.id, live && !at);
    // On a full computer this takes minutes: say what is being done, and since when
    const opened = performance.now(), tells = () => { const s = Math.floor((performance.now() - opened) / 1000); if (!gone && (live ? s > 1 : s > 8)) says(live ? `${atWork(app, r.id)}${s > 8 ? `, ${s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`} so far` : ''}` : 'The recording is large, one moment'); };
    late = setInterval(tells, 1000);
    ring.hears = {
      // long enough to see who fights, and what they have to say to each other
      billRead: () => Promise.all([ring.night ? null : spoken, new Promise((go) => setTimeout(go, Math.max(0, 1500 - (performance.now() - opened))))]),
      intro: () => { clearInterval(late); if (!gone) (ring.night && (live || coming) && !at ? dark : rims)(app, r); },
      go: () => { clearInterval(late); if (!gone) rims(app, r); },
      fail: (why) => { clearInterval(late); if (!gone) broken(app, r, why); },
    };
    const begin = async () => {
      let from = at;
      if (at === 'count') { const { recording } = await import('./ring.js'); from = Math.max(0.1, ((await recording(r.id)).bell ?? 3) - 2.6); }
      if (!gone) await ring.open(app, { id: r.id, live, at: from, evening: coming || null, sides: shownAs(sidesOf(app, r.id)) });
    };
    begin().catch((e) => { console.error(e.stack ?? e); clearInterval(late); if (!gone) broken(app, r); });
  },
  leave(app) {
    stop?.();
    told?.end();
    told = stop = null;
    ring.hears = {};
    if (!['fight', 'count', 'result'].includes(app.route.at) || app.route.id !== ring.fight) ring.close(app, ['rematch', 'match'].includes(app.route.at) ? 850 : 0);
  },
};

// ---- before the box is there: the two of them on the sheet, as on the page before

// What a fight that has just begun is waiting for (server/ring.js: stands)
export function atWork(app, id) {
  const m = matchOf(app, id), name = sidesOf(app, id)[m?.stands]?.name;
  return m?.stands == null || (m.stands === 2 && app.state.duel?.fightId === id) ? 'The arena is being made ready' : name ? `${name} is being put together` : 'The first seconds of the fight are being worked out';
}

const cornersOf = (app, id, two) => two.map((x, k) => h('header', { className: `corner ${'ab'[k]}` }, wordFor(x.name.toUpperCase(), app.L.narrow ? app.W * 0.44 - app.L.edge : app.W * 0.36, app.L.narrow ? 1.5 : 3.1, { fresh: false }), h('p', { className: 'by' }, spot(x), whose(x), thinks(app, id, k))));
const roundOf = (m) => (m ? (m.bestOf > 1 ? `Round ${m.round} of ${m.bestOf}, ${m.wins.join(' to ')}` : 'One fight') : 'Once more');
// How far the work is, each step as long as somebody really is at it: both machines put together (server/ring.js: stands), the box (client/arena.js: lit), the seconds of the
// fight that have to be there before the bell. null: it is on, and nobody can say how far
function steps(app, id, two) {
  const m = matchOf(app, id), stands = m ? m.stands ?? 2 : 2, lit = ring.lit, far = ring.arena?.tape ? ring.arena.ahead() : null, have = !far || far.need <= 0 ? (far?.ready ? 1 : 0) : Math.min(1, Math.max(0, far.have ?? 0) / far.need);
  return [...(m ? two.map((x, k) => ({ name: `${x.name} is put together`, k: stands > k ? 1 : stands === k ? null : 0 })) : []), { name: 'The arena is made ready', k: lit }, { name: m?.options?.limits?.kind === 'mech' ? 'The first round' : 'The first seconds of the fight', k: far?.ready ? 1 : stands < 2 ? 0 : have || null }];
}

function waiting(app, id, first) {
  const two = sidesOf(app, id), m = matchOf(app, id), says = h('span', {}, 'The arena is being made ready'), paper = tale(app, id, two, { fresh: true }), { places } = paper;
  const words = first ? faceOff(app, () => matchOf(app, id), two) : null, before = words ? null : saidBefore(fightOf(app, id)?.words?.before, two);
  app.fill(h('div', { className: 'words wide' }, places, cornersOf(app, id, two), h('p', { className: 'opens' }, h('b', {}, roundOf(m)), says), paper.nodes, words?.node ?? before));
  // Where the box has evenings they say it there, eye to eye; the paper only stands here until it opens
  const aloud = words?.node ?? before, { leaf } = app;
  if (aloud) { aloud.hidden = true; ring.evenings().then((has) => { if (has || !aloud.isConnected) return; aloud.hidden = false; leaf.classList.add('speaks'); }); }
  // In a match of mechs both write down what their machines will do before a round is fought: that is what one waits for then
  let line = says.textContent;
  const plans = () => {
    const { duel } = app.state, thinking = duel?.fightId === id && duel.sides.some((x) => x.thinking);
    const now = fault(app, id) || (thinking ? `They are planning ${duel.round ? 'the next round' : 'the first round'}.` : line);
    if (says.textContent !== now) says.textContent = now;
  };
  told = paper;
  const update = () => { if (first) words?.update(); plans(); paper.reached(steps(app, id, two)); }, each = everySecond(update, 4);
  app.changed = update;
  app.tick = (dt, t) => { each(dt, t); return paper.tick(dt); };
  update();
  app.show('home', { free: 'live' });
  app.sheet({ lie: 'whole' }, app.was && app.was.at !== 'match' ? 600 : 0);
  app.aside('match/a', 'match/b');
  app.when(async () => {
    const machines = await Promise.all(two.map((x) => machineOf(app, x.id))).catch(() => null);
    if (!machines || !places[0].isConnected) return;
    for (const k of machines) dress(k);
    paper.stands(machines, 700);
    app.redraw(60);
  });
  app.draw = paper.draw;
  return { says: (text) => { line = text; plans(); }, spoken: words?.over ?? null };
}
const PICTURES = 17, SHEET = 15;                                           // s of pictures from the box before the sheet comes back, and how long it lies there
// The evening: the box is dark, they come in, they say what they have to say, the lamps go on. The page stays out of the way until the bell, but for
// one word
function dark(app, r) {
  told?.end();
  app.changed = app.tick = null;
  app.away = true;
  document.body.classList.add('away');
  app.sheet({ lie: 'none' }, app.was || performance.now() > 3000 ? 700 : 0);
  if (app.L.narrow) app.glide.to(app.P, { top: app.H + 60, foot: app.H + 80 }, 700);
  app.aside();
  app.draw = null;
  app.leaf.classList.remove('speaks');
  app.leaf.classList.add('evening');
  app.leaf.dataset.phase = 'intro';
  // The bell can only go when enough of the fight has been worked out: until then the word says so
  const skip = link('Skip', () => { if (matchOf(app, r.id)?.faceoff?.waiting != null) app.say('bell'); if (ring.night?.ready === false) skip.textContent = 'Starts in a moment'; ring.arena.go(); });
  // They have said what they had to say, and the box stays dark: after a while it is said what one waits for
  const waits = h('span', { hidden: true, role: 'status' }), bare = () => app.fill(h('div', { className: 'pass over-room' }, waits, skip)), two = sidesOf(app, r.id);
  let since = null, paper = null, laid = 0;
  // The sheet with the two of them once more, over the box: what has not been told yet. It goes as soon as the bell can
  const lay = async () => {
    const machines = two.map((x) => app.machines[`robot/${x.id}`]), { talk } = ring.night;
    if (machines.some((m) => !m)) return;
    laid = performance.now();
    told = paper = tale(app, r.id, two);
    talk.covered = true;
    app.leaf.classList.remove('evening');
    app.sheet({ lie: 'whole' }, 700);
    app.fill(h('div', { className: 'words wide' }, paper.places, cornersOf(app, r.id, two), h('p', { className: 'opens' }, h('b', {}, roundOf(matchOf(app, r.id)))), paper.nodes), h('div', { className: 'pass over-room' }, waits, skip));
    app.draw = paper.draw;
    paper.reached(steps(app, r.id, two));
    paper.stands(machines);
  };
  const lift = () => {
    paper.end();
    paper = told = null;
    laid = performance.now();
    if (ring.night) ring.night.talk.covered = false;
    app.draw = null;
    app.aside();
    app.sheet({ lie: 'none' }, 600);
    app.leaf.classList.add('evening');
    bare();
  };
  const each = everySecond(() => {
    // Whoever drives live is asked for by name and has a clock: nothing is being worked out while one of them is thinking or climbs in
    const duel = app.state.duel?.fightId === r.id ? app.state.duel : null, thinks = duel && (!duel.round || duel.sides.some((x) => x.thinking));
    since = ring.night?.phase === 'faceoff' && ring.night.ready === false && !thinks && (matchOf(app, r.id)?.faceoff?.waiting ?? null) === null ? since ?? performance.now() : null;
    const far = since === null ? null : ring.arena.ahead(), s = (performance.now() - laid) / 1000;
    const notice = fault(app, r.id);
    waits.hidden = !notice && (paper || since === null || performance.now() - since < 5500);
    const text = notice || (far?.need > 0 ? `The fight is still being worked out: ${Math.floor(far.have)} of ${Math.ceil(far.need)} seconds.` : 'The fight is still being worked out.');
    if (!waits.hidden && waits.textContent !== text) waits.textContent = text;
    if (paper) { if (since === null || s > SHEET) lift(); else paper.reached(steps(app, r.id, two)); }
    else if (far && !app.L.narrow && performance.now() - since > PICTURES * 1000 && s > PICTURES && far.late > 6) lay();
  }, 4);
  app.tick = (dt, t) => { each(dt, t); return paper?.tick(dt) ?? false; };
  bare();
}
// In a match of mechs: a clock beside whoever is thinking, with the time they have left. That is all the page says about it, never who has answered what
function thinks(app, id, k) {
  const left = h('span', {}), face = svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }), node = h('span', { className: 'thinks', hidden: true, role: 'timer', 'aria-label': 'Thinking, time left' }, face, left);
  face.append(svg('circle', { cx: 10, cy: 10, r: 8 }), svg('path', { d: 'M10 5.4V10l3.2 2' }));
  const set = () => {
    const { duel } = app.state, now = duel?.fightId === id ? duel.sides[k]?.thinking : null;
    node.hidden = !now;
    if (now) left.textContent = clock(Math.max(0, (now.until - Date.now()) / 1000));
  };
  let there = false;
  const every = setInterval(() => { if (node.isConnected) { there = true; set(); } else if (there) clearInterval(every); }, 250);
  set();
  return node;
}
const everySecond = (fn, often = 1) => { let was = 0; return (dt, t) => { if (Math.floor(t * often) !== was) { was = Math.floor(t * often); fn(); } return false; }; };
// It does not open, or it has broken off: why, and what is left to do
function broken(app, r, why = '', t = 0) {
  const f = fightOf(app, r.id), live = isOn(r.id), away = !app.state.online;
  ring.close(app);
  app.fill(h('div', { className: `words few${away ? ' unheard' : ''}` }, wordFor(t ? 'THE FIGHT HAS BROKEN OFF' : 'THE FIGHT DOES NOT OPEN', app.W * 0.8, app.L.narrow ? 2 : 4),
    h('p', {}, away ? `The game stopped answering${t ? ` after ${clock(t)} of the fight` : ''}. As soon as it is there again the fight goes on from here, or is held again.` : live ? `${why || 'Its recording did not come.'} It goes on as soon as you try again.` : f ? 'Its recording is not here any more, only the last fights are kept whole. The result is safe.' : 'There is no such fight here.'),
    h('div', { className: 'buttons' }, f && button('To the result', () => app.go({ at: 'result', id: r.id }), { first: true }), (live || away) && button('Try again', () => app.go({ at: 'fight', id: r.id }, { replace: true }), { first: true }), link('Home', () => app.go({ at: 'home' })))));
  app.sheet({ lie: 'top' }, 600);
  app.aside();
  app.draw = null;
}

// ---- in the box

function rims(app, r) {
  const { story: first } = ring, two = sidesOf(app, r.id), L = app.L, limit = ring.head?.seconds ?? null, S = () => ring.story ?? first;
  const { names, models } = first, m = matchOf(app, r.id), f = fightOf(app, r.id), live = ring.live;
  app.changed = app.tick = null;
  app.leaf.classList.remove('speaks', 'evening');
  app.away = true;
  document.body.classList.add('away');
  app.sheet({ lie: 'none' }, app.was || performance.now() > 3000 ? 700 : 0);
  if (L.narrow) app.glide.to(app.P, { top: app.H + 60, foot: app.H + 80 }, 700);            // on a phone the sheet would stop above the lower rim of the window
  app.aside();
  app.draw = null;

  // A mech that is driven live: what it is doing, by the name its pilot gave it, and what its pilot is up to
  const tape = ring.arena.tape, moves = tape.head?.rounds ? new Moves(tape) : null, put = (n, text) => { if (text && n.textContent !== text) n.textContent = text; n.classList.toggle('on', !!text); };

  // The corners: who it is, and how it stands
  const sides = two.map((x, k) => {
    const plan = planOf(models[k], { side: k, w: L.rem(L.narrow ? 5.5 : 12.5), h: L.rem(L.narrow ? 3.6 : 7.8), label: `${x.name} from above` });
    const how = h('ul', { className: 'how' }), turns = h('p', { className: 'turns' }), mind = h('p', { className: 'mind', hidden: true }), does = h('p', { className: 'does' }), plan_ = h('p', { className: 'plan' });
    const node = h('div', { className: `side ${'ab'[k]} over-room` }, h('div', { className: 'called' }, spot(x), wordFor(x.name.toUpperCase(), L.narrow ? app.W * 0.4 - 26 : app.W * 0.3, L.narrow ? 1.15 : 2.15, { fresh: false })),
      h('p', { className: 'by' }, whose(x)), moves && does, moves && plan_, plan.node, how, mind, turns, ring.eye(k));
    return { node, plan, how, turns, mind, does, tries: plan_, said: null, over: null, shown: 0 };
  });
  const time = h('div', { className: 'time over-room' }), left = word('', L.narrow ? 1.15 : 2.9, { fresh: false });
  const which = h('p', {}, m && live ? (m.bestOf > 1 ? `Round ${m.round} of ${m.bestOf}, ${m.wins.join(' to ')}` : 'One fight') : f ? (f.bestOf > 1 ? `Round ${f.round} of ${f.bestOf}, ${ago(f.when)}` : ago(f.when).replace(/^./, (c) => c.toUpperCase())) : 'Once more');
  time.append(left, which);

  // A robot is introduced. Beside the name of whoever is thinking stands a clock
  if (live) sides.forEach((s, k) => s.node.querySelector('.called').append(thinks(app, r.id, k)));
  const card = h('div', { className: 'card over-room', hidden: true }), three = h('div', { className: 'three over-room', hidden: true });
  const tellBox = h('div', { className: 'tell over-room', 'aria-live': 'polite' }), line = svg('svg', { class: 'lead' }), way = svg('polyline', {}), end = svg('circle', { r: 5 });
  line.append(way, end);
  const lead = h('div', { className: 'leads over-room' }, line);
  const count = h('div', { className: 'count over-room', hidden: true }), strike = h('div', { className: 'strike over-room', hidden: true });

  // The ruler: the fight from left to right, hits of the left one upwards, of the right one downwards
  const canvas = h('canvas', {}), ruler = h('div', { className: 'ruler', tabIndex: 0, role: 'slider', 'aria-label': 'Time in the fight', 'aria-valuemin': 0, 'aria-valuemax': Math.round(ring.length) }, canvas);
  const hold = h('button', { type: 'button', className: 'link', onclick: () => ring.pause() }, 'Pause');
  const speeds = h('div', { className: 'speeds', role: 'radiogroup', 'aria-label': 'Speed' }, h('span', {}, 'Speed'), SPEEDS.map(([v, t, long]) => h('button', { type: 'button', role: 'radio', title: long, 'aria-label': long, 'aria-checked': String(v === ring.speed), onclick: (e) => { ring.speed = v; for (const b of speeds.querySelectorAll('button')) b.setAttribute('aria-checked', String(b === e.currentTarget)); } }, t)));
  const quiet = h('button', { type: 'button', className: 'link', onclick: () => app.mute() });
  const hush = () => { quiet.textContent = app.settings.sound === 'off' ? 'Sound on' : 'Sound off'; };
  hush();
  app.onSettings = hush;
  const mine = h('button', { type: 'button', className: 'link', hidden: true, onclick: () => ring.arena.director.give() }, 'Give the camera back');
  let wants = 0;                                                         // pressed before there is enough of the fight to begin with
  const skip = h('button', { type: 'button', className: 'link skip', onclick: () => { clearInterval(wants); if (ring.phase !== 'intro') return; if (ring.arena.enough()) return ring.arena.go(); skip.textContent = 'Starts in a moment'; wants = setInterval(() => { if (!skip.isConnected || ring.phase !== 'intro') clearInterval(wants); else if (ring.arena.enough()) { clearInterval(wants); ring.arena.go(); } }, 200); } }, 'Start now');
  const waits = h('p', { className: 'waits over-room', hidden: true, role: 'status' });
  let busy = false;
  const waitingNow = () => {
    const notice = fault(app, r.id);
    const text = notice || 'The next seconds are being worked out.';
    const hidden = !notice && !busy && !ring.arena?.dry && !(ring.phase === 'corner' && !ring.night?.corner?.ready);
    if (waits.hidden !== hidden) waits.hidden = hidden;
    if (!waits.hidden && waits.textContent !== text) waits.textContent = text;
  };
  const toEnd = link('To the result', () => app.go({ at: 'result', id: r.id })), coming = (ring.night || ring.arena?.opening) && !live ? link('How they came in', () => app.go({ at: 'fight', id: r.id, tab: 'in' })) : null;
  const next_ = h('button', { type: 'button', className: 'link', hidden: true, onclick: () => ring.arena.go() }, 'To the next round');
  const keys = h('div', { className: 'keys-row' }, hold, speeds, quiet, mine, h('span', { className: 'gap' }), skip, next_, coming, toEnd);
  const timeline = passage(app, ring, ruler);
  const foot = h('div', { className: 'foot over-room' }, timeline.row, keys);
  app.fill(...sides.map((s) => s.node), time, card, three, lead, tellBox, waits, count, strike, foot);
  const leaf = app.leaf;
  leaf.dataset.phase = ring.phase;

  const present = (k) => {
    card.hidden = k === null;
    leaf.classList.toggle('presents', k !== null);
    if (k === null) return;
    const x = two[k];
    card.className = `card over-room ${'ab'[k]}`;
    card.replaceChildren(wordFor(x.name.toUpperCase(), app.W * (L.narrow ? 0.86 : 0.55), L.narrow ? 2.6 : 5.2), h('p', { className: 'by' }, spot(x), [whose(x), kg(models[k].mass)].filter(Boolean).join(', ')), x.agent?.robot?.about || x.about ? h('p', { className: 'about' }, x.agent?.robot?.about ?? x.about) : '');
  };
  const number = (n) => { three.hidden = false; three.replaceChildren(pen(String(n), { size: L.rem(L.narrow ? 6 : 9), weight: L.rem(L.narrow ? 0.95 : 1.4) })); three.firstChild.classList.add('thump'); };
  const began = () => { present(null); three.hidden = true; skip.hidden = true; leaf.dataset.phase = 'fight'; };
  if (ring.phase !== 'intro') began();

  // It is over: one hard stroke, together with the bell
  let struck = false;
  const knock = () => {
    const story = S();
    // the bell rings before the server has sent the result: the evening needs none, and without one it is tried again with the next picture
    if (struck || !(story.end || ring.night)) return;
    struck = true;
    // the evening has its own end: the last blow once more, the last words, the drawing over the wreck. The page only offers the way out
    if (ring.night) { leaf.classList.add('struck', 'ends'); return; }
    const e = story.end, big = e.how === 'knockout' ? 'KNOCKOUT' : /double/.test(e.how) ? 'BOTH OUT' : 'TIME', wide = Math.min(app.W * 0.86, L.rem(62)), size = Math.min(L.rem(9), wide / (big.length * 0.78));
    const stroke = pen(big, { size, weight: size * 0.21 });
    stroke.classList.add('hard');
    strike.replaceChildren(stroke, h('p', {}, e.winner === null ? h('span', {}, h('b', {}, 'Nobody wins. '), e.say) : h('span', {}, spot(two[e.winner]), h('b', {}, `${names[e.winner]} wins. `), e.how === 'knockout' ? `${names[e.loser]} ${lay(e.why)}.` : e.say)));
    strike.hidden = false;
    leaf.classList.add('struck');
    ring.free = { left: app.W * 0.12, right: app.W * 0.88, top: app.H * 0.08, bottom: app.H * 0.6 };
  };
  const unknock = () => { if (!struck) return; struck = false; strike.hidden = true; leaf.classList.remove('struck', 'ends'); ring.free = null; };

  ring.hears = {
    present, number, go: began, again: began,
    paused: (on) => { hold.textContent = on ? 'Go on' : 'Pause'; leaf.classList.toggle('held', on); },
    camera: (on) => { mine.hidden = !on; },
    event: (e, past) => { if (e.e === 'bell' && !past) knock(); },
    busy: (on) => { busy = on; waitingNow(); },
    // the line to the server has broken in the middle: there is no result, and nothing is claimed
    over: (result) => { if (!result) { const t = ring.t, why = ring.broken?.message; ring.halt(); return broken(app, r, why, t); } knock(); next = setTimeout(() => app.go({ at: 'result', id: r.id }), ring.night ? 0 : ring.arena.tape.bell != null ? 900 : 2300); return undefined; },
  };

  // ---- every picture
  if (ring.paused) ring.hears.paused(true);                             // the page is drawn anew and the fight stands still
  let told = null, past = null, stood = 0, tick = 0, counts = 0, was = -1, seen = 0, counted = 0, still = 0, far = -1;
  const rest = () => { still = performance.now(); leaf.classList.remove('rests'); };
  leaf.onpointermove = leaf.onfocusin = rest;
  addEventListener('pointermove', rest, { passive: true });
  const before = stop;
  stop = () => { before?.(); removeEventListener('pointermove', rest); };
  rest();

  const drawRuler = marks(canvas, two.map((x) => x.colour), S);
  ruler.onkeydown = (e) => {
    if (!['Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    ring.seek(e.key === 'Home' ? 0 : tape.open);
  };
  const inRuler = (e) => { const b = ruler.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * ring.length; };
  const near = (t) => S().moments.filter((m) => m.t <= seen && Math.abs(m.t - t) < ring.length * 0.014).sort((a, b) => b.weight - a.weight)[0];
  ruler.onpointerdown = (e) => { ruler.setPointerCapture(e.pointerId); const t = inRuler(e), m = near(t); ring.seek(m ? m.t - 0.7 : t); };
  ruler.onpointermove = (e) => {
    const t = inRuler(e), m = near(t), b = ruler.getBoundingClientRect();
    if (ruler.hasPointerCapture(e.pointerId) && Math.abs(e.movementX) > 0) ring.seek(t);
    app.hint([clock(t), m?.head].filter(Boolean), e.clientX, b.top);
  };
  ruler.onpointerleave = () => app.hint(null);

  app.tick = () => {
    if (!ring.ready) return false;
    waitingNow();
    const t = ring.t, now = performance.now(), playing = ring.phase === 'fight', story = S(), bell = story.bell;
    seen = Math.max(seen, t);
    leaf.classList.toggle('rests', now - still > 2600 && !ring.paused);
    if (t < bell - 0.1) unknock(); else if (!struck && playing && t > bell) knock();
    const corner = ring.phase === 'corner';
    timeline.update(t);
    // The slow-motion sheet has its own ruler for the impact. Keep the fight's controls clear of it.
    const repeating = !!(ring.night?.corner?.playing || ring.arena.dry?.playing);
    leaf.classList.toggle('between', corner || repeating);
    leaf.classList.toggle('repeating', repeating);
    if (moves) next_.hidden = !corner || !ring.night?.corner?.ready;
    // their pictures show the move first and the words under it. Never what somebody has just read between the rounds
    if (moves) sides.forEach((s, k) => { const { move, plan, told: from, note } = moves.at(k, t); put(s.does, playing ? move : null); put(s.tries, !playing ? null : note ?? (ring.night?.corner?.told.has(from) ? null : plan)); s.tries.classList.toggle('bad', !!note); });
    if (Math.abs(t - was) > 0.04 || !playing || far !== tape.until) {
      was = t;
      far = tape.until;
      const round = moves && tape.round(t + 0.2);                                                 // the next one already in the last moment before its bell, where the corner hands over
      // A round that ends early ends early on this clock too: counting down to a knockout would tell everybody when it comes
      left.set(clock(round ? remaining(tape.head, round, Math.min(t, bell)) : limit ? Math.max(0, limit - Math.min(t, bell)) : Math.min(t, bell)));
      if (round && round.n !== counts) { counts = round.n; which.textContent = `Round ${round.n} of ${tape.head.rounds.n}${m?.bestOf > 1 ? `, fight ${m.round} of ${m.bestOf}, ${m.wins.join(' to ')}` : ''}`; }
      drawRuler(t, seen);
      ruler.setAttribute('aria-valuenow', Math.round(t));
      sides.forEach((s, k) => {
        s.plan.set(story.lost(k, t));
        s.over = ring.over(k) ? Math.min(s.over ?? t, t) : null;                                 // in the air it turns over and over: that does not count
        const list = story.stands(k, t, s.over !== null && t - s.over > 0.7), fine = story.whole(k, t) ? 'Nothing broken' : story.share(k, t) > 0.15 ? 'Heavy damage' : 'Small damage', key = list.join() || fine;
        if (key !== s.said) { s.said = key; s.how.replaceChildren(...(list.length ? list.map((x) => h('li', { className: 'bad' }, x)) : [h('li', {}, fine)])); }
        // What its program is doing, in the words the program has for it. Where the robot has a camera this stands under the picture of that (client/box/eye.js)
        const at = ring.sees(k) ? null : ring.arena.tape.minds?.[k], row = at?.length ? at.findLast((x) => x[0] <= t * 60) : null, does = row?.[1] ? Cap(row[1]) : '';
        if (does !== s.mind.textContent) { s.mind.textContent = does; s.mind.hidden = !does; }
        // How fast its weapon turns is only worth a line while that changes
        const spin = ring.spin(k, t).sort((a, b) => b.rpm - a.rpm)[0], then = playing ? ring.spin(k, Math.max(0, t - 0.5)).find((x) => x.id === spin?.id) : null;
        if (spin && then && Math.abs(spin.rpm - then.rpm) > 260) s.shown = now;
        s.turns.classList.toggle('on', now - s.shown < 900 && !!spin);
        if (spin) s.turns.textContent = `Weapon ${(Math.round(spin.rpm / 100) * 100).toLocaleString('en-US')} rpm`;
      });
    }

    // One sentence at a time. A worse thing may take the place of a smaller one, not the other way round
    const c = playing ? story.count(t) : null;
    // three seconds, by the clock on the wall as well: in slow motion and on a slow computer a second of the fight is longer than one
    if (!ring.paused) stood += Math.min(500, now - tick); tick = now;
    if (told && (t < told.t - 0.05 || t > told.t + (told.weight > 500 ? 2.8 : 2.0) || stood > (told.weight > 500 ? 3000 : 2300) || c)) { past = told; told = null; } if (past && t < past.t - 0.05) past = null;
    const worst = playing && !c && !struck ? story.moments.filter((x) => x.t <= t && t - x.t < 0.6 && x.weight > 105 && !x.again && x !== past).sort((a, b) => b.weight - a.weight)[0] : null;
    if (worst && worst !== told && (!told || worst.weight >= told.weight * 0.9 || (t > told.t + 0.9 && worst.weight >= 400))) {
      told = worst; stood = 0;
      // a call stands on the side of whoever it is about, under that name: the middle belongs to the machines
      tellBox.classList.toggle('left', (told.by ?? told.side) === 0); tellBox.classList.toggle('right', (told.by ?? told.side) === 1);
      tellBox.replaceChildren(h('div', { className: 'fresh' }, h('b', {}, told.by !== null ? spot(two[told.by]) : null, told.head), told.more ? h('p', {}, told.more) : null));
    }
    tellBox.classList.toggle('on', !!told);
    // the line from the words to the part, for as long as the robot is still about there
    const aim = told ? (told.broke && ring.part(told.side, told.items[0])) || ring.see(told.at) : null, on = aim && t - told.t < 1.2 && aim[0] > 0 && aim[0] < app.W && aim[1] > 0 && aim[1] < app.H * 0.78;
    lead.classList.toggle('on', !!on);
    if (on) {
      const b = tellBox.getBoundingClientRect(), x = Math.max(b.left + 30, Math.min(b.right - 30, aim[0]));
      way.setAttribute('points', `${x},${b.top - 8} ${x},${Math.max(aim[1], b.top - 60 * L.u)} ${aim[0]},${aim[1]}`);
      end.setAttribute('cx', aim[0]);
      end.setAttribute('cy', aim[1]);
    }

    // The count stands beside the robot it is about
    count.hidden = !c || struck || !!ring.night;                          // in an evening the number stands in the light round the box
    if (c?.n !== counted) ring.covers(c ? Math.max(0, sides[1].node.getBoundingClientRect().bottom - app.H * 0.02) : 0);
    if (c && !struck) {
      if (c.n !== counted || !count.firstChild) { counted = c.n; count.replaceChildren(tens(c.n, L), h('p', {}, h('b', {}, `${story.names[c.side]} `), lies(c.why))); }
      const p = ring.of(c.side), foe = ring.of(1 - c.side), R = L.rem(L.narrow ? 4.4 : 7);
      if (p) {
        // clear of both robots: beside it on either side or above it, wherever there is the most room round the number and its words
        const top = R + app.H * (L.narrow ? 0.28 : 0.2), low = app.H - R - L.rem(11), away = p.r * 1.35 + R * 1.2, side = L.narrow ? R + 14 : app.W * 0.25, hold = ([x, y]) => [Math.max(side, Math.min(app.W - side, x)), Math.max(top, Math.min(low, y))];
        const free = ([x, y]) => Math.min(...[p, foe].filter(Boolean).map((q) => Math.hypot(x - q.x, y + R * 0.3 - q.y) - q.r * 1.25 - R * 1.25));
        const [x, y] = [[p.x + away, p.y - R * 0.4], [p.x - away, p.y - R * 0.4], [p.x, p.y - away], [p.x + away, p.y - away * 0.8], [p.x - away, p.y - away * 0.8]].map(hold).map((at) => ({ at, room: Math.min(free(at), R * 0.4) - Math.hypot(at[0] - (count.at?.[0] ?? app.W / 2), at[1] - (count.at?.[1] ?? app.H / 2)) * 0.12 })).sort((a, b) => b.room - a.room)[0].at;
        count.at = count.at && !count.wasHidden ? [count.at[0] + (x - count.at[0]) * 0.08, count.at[1] + (y - count.at[1]) * 0.08] : [x, y];
        count.style.transform = `translate(${count.at[0]}px, ${count.at[1]}px)`;
      }
    } else counted = 0;
    count.wasHidden = count.hidden;
    return false;
  };
}
// Ten marks round a number, as many of them full as have been counted
function tens(n, L) {
  const R = L.rem(L.narrow ? 4.2 : 6.6), s = svg('svg', { class: 'tens', width: R * 2, height: R * 2, viewBox: '-100 -100 200 200', 'aria-hidden': 'true' });
  s.append(svg('circle', { r: 84, class: 'under' }));
  for (let k = 0; k < 10; k++) {
    const a = ((k + 0.09) / 10) * Math.PI * 2 - Math.PI / 2, b = ((k + 0.91) / 10) * Math.PI * 2 - Math.PI / 2, p = (x) => `${(Math.cos(x) * 90).toFixed(2)} ${(Math.sin(x) * 90).toFixed(2)}`;
    s.append(svg('path', { d: `M${p(a)}A90 90 0 0 1 ${p(b)}`, class: k < n ? 'full' : '' }));
  }
  const number = pen(String(n), { size: R * 0.86, weight: R * 0.17, className: 'thump' });
  return h('div', { className: 'dial', role: 'img', 'aria-label': `${n} of 10` }, s, number);
}

// What has happened so far, drawn on the ruler. What nobody has seen yet is not given away
function marks(canvas, paint, story_) {
  const g = canvas.getContext('2d'), css = getComputedStyle(document.documentElement), ink = css.getPropertyValue('--ink');
  return (t, seen) => {
    const story = story_(), most = Math.max(story.mech ? story.least * 6 : 600, ...story.blows.filter((b) => b.t <= seen).map((b) => b.J));
    const dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, tall = canvas.clientHeight, y = tall / 2, u = tall / 60, all = ring.length, x = (s) => 2 + (s / all) * (w - 4);
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(tall * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, tall);
    g.lineCap = 'round';
    const line = (a, b, c, d, colour, wide, alpha = 1) => { g.globalAlpha = alpha; g.strokeStyle = colour; g.lineWidth = wide; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); };
    line(x(0), y, x(all), y, ink, 1.4 * u, 0.42);
    const fought = ring.arena.tape.until;
    line(x(0), y, x(fought), y, ink, 4 * u, 0.52);
    line(x(fought), y - 7 * u, x(fought), y + 7 * u, ink, 2 * u);
    line(x(0), y, x(t), y, ink, 3.2 * u);
    for (const b of story.blows) {
      if (b.t > seen || b.J < story.least) continue;
      const up = b.by ? 1 : -1, long = (4 + 22 * Math.sqrt(b.J / most)) * u, now = b.t <= t ? 1 : 0.5;
      line(x(b.t), y + up * 4 * u, x(b.t), y + up * (4 * u + long), ink, 7.4 * u, now * 0.9);
      line(x(b.t), y + up * 4 * u, x(b.t), y + up * (4 * u + long), paint[b.by], 5 * u, now);
      if (b.broke) { g.globalAlpha = now; g.fillStyle = ink; g.beginPath(); g.arc(x(b.t), y + up * (4 * u + long), 5.4 * u, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
    g.fillStyle = ink;
    g.beginPath();
    g.arc(x(t), y, 7 * u, 0, 7);
    g.fill();
  };
}
