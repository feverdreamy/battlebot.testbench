// THE RESULT. Beside the box, in which the wreck still lies: who has won, why, in one sentence, and what broke. Then the two things one may
// want now: a rematch, or to see it again. A fight of which there is no recording has the whole sheet to itself.
import '../css/result.css';
import { button, dot, h, link, note, pencil, place, settle, wordFor } from '../system/pieces.js';
import { boundsOf, leader, mark } from '../system/stage.js';
import { Cap, clock, standOf } from '../system/words.js';
import { decided, nameOf } from '../../look/names.js';
import { fightOf, heavy, matchOf, named, sidesOf, spot } from './fight.js';
import { callOff } from './match.js';
import { dress, machineOf, stand } from './pair.js';
import { saidAfter } from './said.js';
import { isOn, recording, ring } from './ring.js';
import { replayRounds } from './pace.js';

const much = (n) => Math.round(n).toLocaleString('en-US');
// What it was about: 'Battery'
const thing = (m, name) => m.thing ?? Cap(m.head.replace(new RegExp(`^${name}(’s|:) `), ''));
// over: the match is decided, and nobody leads any more
export const leads = (names, [a, b], over = false) => (over && a !== b ? `${names[a > b ? 0 : 1]} has won the match, ${Math.max(a, b)} to ${Math.min(a, b)}` : level(names, [a, b]));
const level = (names, [a, b]) => (a === b ? (a ? `They have won ${a} each` : 'Nobody has won yet') : `${names[a > b ? 0 : 1]} leads ${Math.max(a, b)} to ${Math.min(a, b)}`);

// What a robot lost in a fight, one line for each thing, the first first
// What happened to the same thing twice, as an engine that stops again, is told once
export const losses = (story, side) => story.moments.filter((m, k, all) => m.side === side && m.broke && m.t <= story.end.t + 0.1 && all.findIndex((x) => x.side === side && x.head === m.head) === k).map((m) => ({ say: thing(m, story.names[side]), off: !!m.thing, more: m.more.replace(' Nothing on it has power now.', ''), at: m.t, items: m.items, weight: m.weight }));

// The same in a sentence. What came off is lost; what is burnt, bent or smashed is still on it
const low = (t) => t.replace(/^./, (c) => c.toLowerCase());
export function damage(name, list) {
  const off = list.filter((x) => x.off), hurt = list.filter((x) => !x.off);
  return [
    off.length && `${name} lost ${off.length > 2 ? `${off.length} parts` : off.map((x) => `its ${low(x.say)}`).join(' and ')}.`,
    hurt.length && (hurt.length > 2 ? `${hurt.length} things ${off.length ? 'more ' : ''}broke on ${name}.` : `On ${name}: ${hurt.map((x) => low(x.say)).join(', ')}.`),
  ].filter(Boolean).join(' ');
}

// How a weapon went past the other one, in the words the two builders get too
const WAY = { over: 'over', under: 'under', past: 'past' };
const missed = (story, side) => (story.end.stats?.[side]?.missed ?? []).slice(0, 1).map((m) => `${story.names[side]}’s ${nameOf(m.link, story.models[side]).toLowerCase()} ran ${Math.round(m.s)}\u00a0s without landing anything, ${m.mm ? `${m.mm}\u00a0mm` : 'by a hair'} ${WAY[m.way] ?? 'past'} the other.`)[0] ?? null;

// The engine broke: the round counts for nobody
const none = 'The game itself broke during this fight, so it counts for nobody.';

// The evening ends with a drawing over the wreck. It goes to where the drawing of the wreck stands on this sheet, and turns into that
function taken(app) {
  const hand = ring.handOver(), body = app.leaf.querySelector('.place.body'), { svg, at } = hand ?? {};
  if (!hand || !body || !(at?.w > 0) || app.glide.calm) return svg?.remove();
  const lies = new DOMMatrix(getComputedStyle(body.closest('.report')).transform).m41, b = body.getBoundingClientRect(), k = Math.min(b.width / at.w, b.height / at.h);
  const there = `translate(${b.left - lies + b.width / 2 - (at.x + at.w / 2) * k}px, ${b.top + b.height / 2 - (at.y + at.h / 2) * k}px) scale(${k})`;
  for (const [key, value] of Object.entries({ position: 'fixed', inset: '0 auto auto 0', 'transform-origin': '0 0', 'z-index': '30' })) svg.style.setProperty(key, value);
  document.body.append(svg);
  svg.animate([{ transform: 'none', opacity: 1 }, { transform: there, opacity: 1, offset: 0.7 }, { transform: there, opacity: 0 }], { duration: 1200, easing: 'cubic-bezier(0.3, 0, 0.1, 1)' }).finished.catch(() => 0).then(() => svg.remove());
}

let left = null;
function stop(here) {
  clearInterval(here?.watch);
  clearInterval(here?.every);
  here?.fits?.disconnect();
  clearInterval(here?.tells);
}
export const result = {
  title: () => 'The result',
  route: named,
  up: () => ({ at: 'home' }),
  enter(app, r) {
    const { L } = app, f = fightOf(app, r.id), here = {}, id = r.id;
    left = here;
    ring.seen(id);                                                       // whoever comes here wants to know it: from now on it counts
    const open = L.narrow ? 0.44 : 0.42, rest = L.narrow ? 0 : Math.min(app.W * open, app.W - L.col - L.edge * 2);
    app.leaf.style.setProperty('--rest', `${rest}px`);
    app.show('home', { free: 'live' });
    app.aside();

    const shift = () => (L.narrow || app.leaf.classList.contains('alone') || app.leaf.classList.contains('waits') ? 0 : Math.max(0, app.P.left - rest));                    // the same as in result.css
    const lay = (alone) => {
      app.leaf.classList.toggle('alone', alone);
      app.leaf.style.setProperty('--rest', `${alone ? 0 : rest}px`);
      if (alone) app.sheet({ lie: 'whole' }, 0); else app.sheet({ lie: 'side', open, foot: 'full', phone: { open, words: open } }, app.was || here.late ? 760 : 0);
    };
    const free = () => {
      const m = L.edge, x = L.narrow ? app.W : Math.max(app.P.left, 0);
      ring.free = L.narrow ? { left: m, right: app.W - m, top: m, bottom: Math.max(app.P.top, 120) - m } : { left: m * 1.2, right: Math.max(m * 4, Math.min(app.W, x) - m), top: m * 1.4, bottom: L.room - m * 2 };
    };

    const page = (story) => {
      const f = fightOf(app, id);   // the server may have finished since this page opened
      const two = sidesOf(app, id), names = story?.names ?? two.map((x) => x.name), won = f?.winner ?? null, e = story?.end ?? { winner: won, loser: won === null ? null : 1 - won, how: f.how, t: f.t };
      const loser = (story ? e.loser : e.winner) ?? 0, model = story?.models[loser], lost = story && e.winner !== null ? losses(story, e.loser) : [];
      const wide = L.narrow ? app.W - L.edge * 2 : app.W - (story ? rest : 0) - L.edge * 2.4, title = e.how === 'no contest' ? 'NO CONTEST' : e.winner === null ? 'NOBODY WINS' : `${names[e.winner]} WINS`.toUpperCase();
      const body = place('body', story ? `${names[loser]} after the fight` : names[loser]), worst = lost.slice().sort((a, b) => b.weight - a.weight); let list = [];
      const other = story && e.winner !== null ? losses(story, e.winner) : [];
      const reason = story ? `${e.how === 'knockout' && e.why !== 'gave up' ? `Knockout after ${Math.floor(e.t)}\u00a0s. ` : ''}${e.say}` : e.how === 'no contest' ? none : f.say ? decided(f.say, names[won]) : e.how === 'knockout' ? `A knockout after ${clock(e.t)}.` : `On points, after ${clock(e.t)}.`;
      let spoken = h('div', { className: 'spoken', 'data-says': 'spoken' }), then = h('div', { className: 'then', 'data-says': 'actions' });
      const write = () => {
        if (left !== here) return;
        const m = app.state.match, lines = (m?.fightId === id && m.last) || fightOf(app, id)?.words?.after || [];
        const said = JSON.stringify(lines);
        if (said !== spoken.said) {
          spoken.said = said;
          settle(spoken, h('div', {}, saidAfter(lines, two)), ['.last-words']);
        }
        const now = nextOf(app, id, two, names, story), key = JSON.stringify([!!story, now.key, m?.id, m?.round, app.state.queue.length]);
        if (key === then.key) return;
        then.key = key;
        const next = h('div', {}, now.nodes());
        // “Watch them repair” can look identical while its destination changes to the other bench.
        next.querySelector('.buttons button').dataset.target = now.target;
        settle(then, next, ['.buttons']);
        app.wake();
      };
      // The list has the room that the drawing has, and never lies over the numbers under it: the small print goes first, then the word about the other one, then the least of what broke
      const broke = h('div', { className: 'broke' }), wreck = h('div', { className: 'wreck' }, body, broke), tell = (many, less) => { list = worst.slice(0, many).sort((a, b) => a.at - b.at); settle(broke, h('div', {}, [
        list.length ? pencil(list.map((x) => ({ say: `${x.say}, after ${Math.max(1, Math.floor(x.at))} s`, more: less ? null : x.more, point: (on) => { here.point = on ? x : null; app.wake(); } })), `What broke on ${names[loser]}`) : story ? note(`Nothing broke on ${names[loser]}.`) : note('Only the last fights are kept as recordings. Of this one there is the result.'),
        less < 2 && story && e.winner !== null && h('p', { className: 'other' }, other.length ? damage(names[e.winner], other) : `Nothing broke on ${names[e.winner]}.`), less < 2 && story && [0, 1].map((k) => missed(story, k)).filter(Boolean).slice(0, 1).map((t) => h('p', { className: 'other' }, t))
      ])); };
      const fit = () => { const room = L.narrow ? Infinity : wreck.clientHeight; for (const [many, less] of [[4, 0], [4, 1], [4, 2], [3, 2], [2, 2], [1, 2]]) { tell(many, less); if (!room || broke.offsetHeight <= room) break; } app.wake(); };
      fit(); here.fits = new ResizeObserver(fit); here.fits.observe(wreck);
      const kept = app.refill([], h('div', { className: 'words report' },
        h('h1', {}, wordFor(title, wide, L.narrow ? 2.6 : story ? 5.6 : 6.4, { fresh: !!app.was || !!here.late })),
        h('p', { className: 'reason' }, reason), spoken,
        wreck,
        story && h('div', { className: 'beside' }, h('span', {}), two.map((x) => h('span', { className: 'whose' }, spot(x, 'small'), x.name)),
          [['Hardest hit', (s) => (s.biggest ? `${much(s.biggest.J)} J` : 'none')], ['Hits', (s) => (!s.hits && s.biggest ? 'none that counted' : String(s.hits))], !['knockout', 'no contest'].includes(e.how) && e.score && ['Points', (s, k) => String(e.score[k].total)]].filter(Boolean).map(([what, of]) => [h('span', { className: 'what' }, what), e.stats.map((s, k) => h('b', {}, of(s, k)))])),
        then,
      ), story && h('p', { className: 'caption over-room', hidden: true }));
      spoken = kept.get(spoken) ?? spoken;
      then = kept.get(then) ?? then;
      write();
      app.changed = write;
      here.every = setInterval(write, 1000);
      app.when(async () => {
        const drawn = await (model ? wreckOf(app, id, loser, model) : machineOf(app, two[loser].id)).catch(() => null);
        if (!drawn || left !== here || !body.isConnected) return;
        const all = story?.lost(loser, e.t) ?? {};
        dress(drawn, { lost: all });
        const [home] = stand(app, [{ name: 'result', machine: drawn, node: body, az: loser ? 52 : -52, el: 24 }]);
        here.home = home.x - new DOMMatrix(getComputedStyle(body.closest('.report')).transform).m41;          // as if the sheet lay still
        app.tick = () => { const f = app.figs.result, x = here.home + shift(); if (Math.abs(f.x - x) < 0.5) return false; f.x = x; return true; };        // it goes where its sheet goes
        app.aside('result');
        app.redraw(app.was || here.late ? 350 : 60);
      });
      // each number stands at the part it is about
      app.draw = (ink, k) => {
        if (!app.figs.result || app.figs.result.alpha < 0.5) return;
        const box = boundsOf(app, 'result'), rows = [];
        list.forEach((x, n) => {
          const b = boundsOf(app, 'result', x.items);
          if (b.x1 < b.x0) return;
          const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, full = (row, at) => rows.some((o) => o.row === row && Math.abs(o.at - at) < 32 * ink.u), [row, at] = [0, 1].flatMap((r) => [0, 34, -34, 68, -68].map((dx) => [r, cx + dx * ink.u])).find(([r, x_]) => !full(r, x_)) ?? [0, cx], y = box.y0 - (18 + row * 30) * ink.u, on = here.point === x;
          rows.push({ row, at });                                         // no number on top of another, and beside it rather than above: over the drawing stand their last words
          ink.onPaper(app.P.right ? { left: app.P.left, top: app.P.top, right: app.P.right, foot: app.P.foot, floor: L.room } : {}, () => { leader(ink, [[at, y + 13 * ink.u], [cx, cy]], Math.max(0, k * 2 - 1), { w: on ? 2.6 : 1.4 }); mark(ink, at, y, n + 1, Math.max(0, k * 2 - 1)); });
        });
      };
      return two;
    };

    // A tape can fail before the result reaches the page. Wait for that state on this very sheet.
    // Both a failed open and the ring's failure callback can arrive for the same tape.
    const alone = () => {
      if (left !== here || here.alone) return;
      if (!fightOf(app, id) && matchOf(app, id)) { app.changed = alone; return; }
      here.alone = true;
      stop(here);
      app.tick = app.onPull = app.draw = app.changed = null;
      app.leaf.classList.remove('waits');
      if (ring.fight === id) ring.close(app);
      if (!fightOf(app, id)) return nameless();
      lay(true);
      page(null);
    };
    const nameless = () => {                                                // the sheet ends where its few words end, and the workshop can be seen under it
      app.leaf.classList.add('alone');
      app.fill(h('div', { className: 'words few' }, h('h1', {}, wordFor('NO SUCH FIGHT', app.W * 0.6, L.narrow ? 2.4 : 4)), h('p', { className: 'reason' }, 'It was called off, or it is so long ago that nothing of it was kept.'), button('To the match', () => app.go({ at: 'match' }), { first: true })));
      app.sheet({ lie: 'top' }, app.was ? 600 : 0);
    };
    // Skipped to the end while it is still being worked out: what is known already stands there, and nothing is claimed
    if (!f && !matchOf(app, id)) return nameless();
    if (!f) {
      app.fill(h('div', { className: 'words few' }, h('h1', {}, wordFor('NOT DECIDED YET', app.W * 0.6, L.narrow ? 2.4 : 4)), h('p', { className: 'reason' }, `The rest of the fight is still being worked out. The result comes by itself${heavy(app, id) ? '; large machines take longer' : ''}.`), h('div', { className: 'buttons' }, button('Watch it meanwhile', () => app.go({ at: 'fight', id })))));
      app.sheet({ lie: 'top' }, app.was ? 600 : 0);
    }

    recording(id).then(async (story) => {
      if (left !== here) return;
      if (!ring.ready) { here.late = !!app.was; page(story); app.sheet({ lie: 'whole' }, 0); app.leaf.classList.add('waits'); }
      else page(story);
      const captions = () => {
        const line = app.leaf.querySelector('.caption');
        if (!line) return;
        const p = ring.phase, name = story.names[story.end.loser ?? 0];
        line.hidden = !ring.ready || L.narrow || app.P.left < L.rem(17) || (ring.night && p !== 'replay' && !(story.end.winner === null ? ring.night.phase === 'done' : ['rise', 'wreck'].includes(ring.arena.director?.view?.name)));          // no room for words beside the sheet
        const stands = story.mech && story.end.how === 'judges';
        line.textContent = p === 'replay' ? 'The hardest hit, once more' : story.end.winner === null ? `As they ${stands ? 'stand' : 'lie'} now` : `${name}, as it ${stands ? 'stands' : 'lies'} now`;                 // a mech that lost on points is on its feet
      };
      ring.hears = { replay: captions, card: captions, over: captions, fail: () => { if (left === here) alone(); } };
      app.onPull = () => { free(); captions(); };
      here.tells = setInterval(captions, 500);                             // the evening goes on beside the sheet: first the winner, then the one that lies there
      const opened = () => {
        if (left !== here) return;
        app.away = true;                                                   // the workshop stays asleep; the strip is shown all the same, see result.css
        document.body.classList.add('away');
        app.leaf.classList.remove('waits');
        lay(false);
        app.figs.result && app.redraw(0);
        captions();
        taken(app);
        here.watch = setInterval(() => { free(); if (!app.glide.on.length) clearInterval(here.watch); }, 60);
        free();
      };
      if (ring.ready) { opened(); if (['fight', 'intro'].includes(ring.phase)) { ring.arena.sound.hold(true); ring.seek(1e6); } return; }
      await ring.open(app, { id, at: Math.max(0.1, (story.tape.length ?? story.end.t) - 0.5) });
      if (left !== here || here.alone) return;
      if (!ring.ready) return alone();
      opened();
      ring.arena.sound.hold(true);
    }).catch((e) => { console.warn(e.message ?? e); alone(); });
  },
  leave(app) {
    stop(left);
    left = null;
    ring.hears = {};
    if (!['fight', 'count', 'result'].includes(app.route.at) || app.route.id !== ring.fight) ring.close(app, ['rematch', 'match'].includes(app.route.at) ? 850 : 0);
  },
};

// What can be done now, which changes while one reads: the match goes on, the builders repair, the next round has begun, somebody asks for more
function nextOf(app, id, two, names, story) {
  const { state } = app, m = state.match, mine = m && [m.a, m.b].every((x) => two.some((y) => y.id === x)) ? m : null, need = mine && Math.ceil(mine.bestOf / 2);
  const later = m && m.fightId !== id && isOn(m.fightId), goesOn = mine && mine.bestOf > 1 && mine.phase !== 'done' && Math.max(...mine.wins) < need && !later, unsaid = matchOf(app, id)?.phase === 'showing' && !fightOf(app, id);
  const both = two.every((x) => x.id && state.robots.some((r) => r.id === x.id)) && two[0].id !== two[1].id, open = both && state.rematches.open.some((o) => o.sides.every((s) => two.some((x) => x.id === s.robot)));
  const asks = state.rematches.asked.find((x) => two.some((y) => y.id === x.robot) && two.some((y) => y.id === x.against)), who = goesOn ? mine.rebuilding.map((a) => app.agent(a)).filter(Boolean) : [], led = standOf(state.fights, two);
  const benches = state.agents.filter((a) => a.damage?.fightId === id && a.status !== 'gone');
  const times = who.map((a) => { const left_ = app.left(a); return left_ === null ? '' : clock(left_); });
  const target = later ? m.fightId : goesOn && who.length === 1 ? who[0].id : id;
  return { target, key: [later, goesOn, unsaid, both, open, benches.map((a) => [a.id, a.name]), asks?.agent, who.map((a) => a.id), times, led, mine?.wins, mine?.phase, m?.fightId], nodes: () => [
    asks && app.agent(asks.agent) && !open && h('p', {}, dot(app.agent(asks.agent), 'small'), ` ${app.agent(asks.agent).name} asks for a rematch.`),
    goesOn && !unsaid && h('p', {}, who.length ? `${who.map((a) => a.name).join(' and ')} ${who.length > 1 ? 'have' : 'has'} the report and ${who.length > 1 ? 'are' : 'is'} repairing${times.some(Boolean) ? `, ${times.filter(Boolean).join(' and ')} left` : ''}. Round ${mine.round + 1} of ${mine.bestOf} begins when both are ready.` : `Round ${mine.round + 1} of ${mine.bestOf} begins in a moment.`),
    later && h('p', {}, `${m.sides[0].robot} against ${m.sides[1].robot}${m.bestOf > 1 ? `, round ${m.round} of ${m.bestOf}` : ''}: it has begun.`),
    h('div', { className: 'buttons' },
      later ? button('Watch it', () => app.go({ at: 'fight', id: m.fightId }), { first: true }) : goesOn ? button(who.length ? 'Watch them repair' : 'Home', () => app.go(who.length === 1 ? { at: 'bench', id: who[0].id } : { at: 'home' }), { first: true }) : both ? button(open ? 'To the rematch' : 'Rematch', () => app.go({ at: 'rematch', id }), { first: true }) : button('To the match', () => app.go({ at: 'match' }), { first: true }),
      !later && !(goesOn && who.length === 1) && benches.map((a) => h('button', { type: 'button', className: 'link', 'data-agent': a.id, onclick: () => app.go({ at: 'bench', id: a.id }) }, `At ${a.name}’s bench`)),
      story && button('See it again', () => app.go({ at: 'fight', id, tab: 0 })),
      story && replayRounds(app, id, story.tape.rounds),
      goesOn && callOff(app),
      !goesOn && !later && link('Another section', () => app.go({ at: app.here().length ? 'sections' : 'first' })),
      h('span', { className: 'stands' }, `${mine && mine.bestOf > 1 ? leads(names, mine.wins, mine.phase === 'done') : leads(led.names, led.score)}.`)),
  ].filter(Boolean) };
}

// The robot as it went into this fight, which is not always the one on the bench now
async function wreckOf(app, fight, side, model) {
  const id = `fought/${fight}/${side}`;
  if (!app.machines[id]) {
    const { Machine } = await import('../system/paper.js');
    app.machines[id] = new Machine(id, { ...model, items: model.items.filter((i) => i.mesh) });
  }
  return app.machines[id];
}
