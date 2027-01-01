// The house with everybody in it, all rooms at once: who is where, what they do and how long they still have. A press on a room goes to its bench,
// a press on a free one asks somebody in. The rooms are the live ones, seen through the paper; a free room is a drawing
import '../css/home.css';
import '../css/house.css';
import { button, dot, h, link, settle, word } from '../system/pieces.js';
import { isReady, labelOf, whyOf } from '../system/readiness.js';
import { minutesOf } from '../system/state.js';
import { comes, doesOf, halted, LATE, timeOf } from '../system/strip.js';
import { rowsFor as storeys } from '../system/building.js';
import { yard } from '../system/rules.js';
import { watching } from './bench.js';
import { callBack, quiet } from './call.js';
import { House, NAMES } from './house.js';
import { pairOf } from './match.js';
import { machineOf } from './pair.js';
import { isOn, ring } from './ring.js';

const COMES = new Set(['arriving', 'invited']);
// Whoever has not come yet has a room with a stronger line; one that nobody has asked for is only a drawing
export const roomOf = (a) => (!a || a.status === 'gone' ? 'drawn' : COMES.has(a.status) ? 'lit' : 'live');
export const housed = (app, extra = {}) => {
  const list = app.here(), rows = extra.rows ?? (yard() ? 1 : storeys(list.map((a) => a.bench)));
  return { rows, rooms: Array.from({ length: rows * 2 }, (_, k) => roomOf(list.find((a) => a.bench === k))), ...extra };
};
const over = (app, a) => { const left = app.left(a); return left !== null && left <= 0 && !isReady(a) && a.status !== 'gone'; };
const share = (app, a) => (a.time?.until && !halted(a) && !isReady(a) && !['gone', 'fighting'].includes(a.status) ? Math.min(1, app.left(a) / (minutesOf(a) * 60)) : null);

// Large is only what runs, and what needs somebody: a clock, or that it stopped. All else is said quietly
const said = (app, a) => (halted(a) ? 'STOPPED' : timeOf(app, a)), loud = (app, a) => halted(a) || (share(app, a) !== null && !over(app, a));

let soon = 0, from = 'yard';                                          // from: which place in the yard one has chosen
export const home = {
  route: (r, app) => (app.here().length ? { at: 'home' } : { instead: { at: 'first' } }),
  title: () => 'Home',
  up: () => null,
  leave(app, next) {
    document.body.classList.remove('at-home');
    clearTimeout(soon);
    if (!['match', 'fight', 'home'].includes(next?.at)) ring.unprepare(60e3);
  },
  enter(app) {
    const { L } = app, hall = !!app.room.out;
    app.sheet({ lie: hall ? 'foot' : 'whole' }, app.was ? 700 : 0);
    app.aside();
    document.body.classList.add('at-home');
    const seat = (k) => app.here().find((a) => a.bench === k), tells = new Map();
    const go = (key) => { const a = seat(key); app.go(key === 'store' ? { at: 'store' } : !a ? { at: 'invite' } : a.status === 'invited' ? { at: 'invite', id: a.id } : { at: 'bench', id: a.id }); };
    const point = (key) => { for (const [k, n] of tells) n.classList.toggle('on', k === key); };
    const house = hall ? null : new House(app, { ...housed(app), press: go, over: point });
    // ---- what is said about each room
    const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
    const tell = (a) => {
      const time = word(loud(app, a) ? said(app, a) : '', L.narrow ? 1.5 : 2.1, { fresh: !app.was }), quiet = h('b', { className: 'quiet' }), of = h('small', {}), does = h('span', { className: 'does' }), line = h('i', { className: 'time' });
      const n = h('button', { type: 'button', className: 'tell', onclick: () => go(a.bench), onpointerenter: () => house?.point(a.bench, point), onpointerleave: () => house?.point(null, point), onfocus: () => house?.point(a.bench, point), onblur: () => house?.point(null, point) },
        h('span', { className: 'line' }, line), h('span', { className: 'who-is' }, dot(a), h('b', {}, a.name ?? a.label), h('span', { className: 'standing' })), does, h('span', { className: 'left' }, time, quiet, of));
      const label = n.querySelector('.who-is b'), standing = n.querySelector('.standing');
      n.agent = a.id;
      n.fresh = () => {
        const x = app.agent(a.id) ?? a, k = share(app, x), late = over(app, x), ends = LATE[x.time?.phase], bad = late || halted(x) || x.time?.phase === 'out', near = k !== null && app.left(x) < 120, big = loud(app, x);
        text(label, x.name ?? x.label ?? '');
        if (big) time.set(said(app, x));
        if (time.hidden === big) time.hidden = !big;
        text(quiet, big ? '' : said(app, x));
        text(standing, [big || !isReady(x) ? labelOf(x) : '', x.robot?.items > 0 ? x.robot.name : ''].filter(Boolean).join(' · '));
        if (standing.hidden === !!standing.textContent) standing.hidden = !standing.textContent;
        text(of, halted(x) ? '' : k !== null && !late ? `left of ${minutesOf(x)} min` : '');
        text(does, (halted(x) ? x.error : ends) || whyOf(x) || (x.status === 'invited' ? 'The invitation is written. They have not come yet.' : x.status === 'arriving' ? comes(x) : doesOf(app, x)));
        n.classList.toggle('red', !!bad || near);
        n.classList.toggle('free', k === null);
        line.style.transform = `scaleX(${k ?? 0})`;
      };
      n.fresh();
      return n;
    };
    const news = h('div', { className: 'news', hidden: true });
    const free = (k) => h('button', {
      type: 'button', className: 'tell free nobody', onclick: () => go(k),
      onpointerenter: () => house?.point(k, point), onpointerleave: () => house?.point(null, point),
    }, h('span', { className: 'line' }), h('span', { className: 'who-is' }, yard() ? 'This space is free' : 'This room is free'), h('span', { className: 'does' }, 'Invite an agent'));
    let last = '';
    const fresh = () => {
      const list = app.here(), { rows, rooms } = housed(app);
      const resized = house && house.rows !== rows;
      if (resized) house.storeys(rows, rooms);
      const seats = house ? rows * 2 : 2;
      for (const [k, n] of tells) if (k >= seats) { n.remove(); tells.delete(k); }
      for (let k = 0; k < seats; k++) {
        const a = seat(k), old = tells.get(k);
        if (house) {
          if (house.rooms[k] !== rooms[k]) house.set(k, rooms[k]);
          const door = house.node.querySelector(`[data-key="${k}"]`);
          const name = a ? `To ${a.name ?? a.label}` : `The room ${NAMES[k]} is free. Invite an agent`;
          if (door.getAttribute('aria-label') !== name) door.setAttribute('aria-label', name);
        }
        if (old && old.agent === a?.id) { old.fresh?.(); continue; }
        const n = a ? tell(a) : free(k);
        tells.set(k, n);
        if (old) {
          n.style.cssText = old.style.cssText;
          for (const which of ['under', 'column', 'beside', 'right', 'to-left', 'on']) if (old.classList.contains(which)) n.classList.add(which);
          old.replaceWith(n);
        } else if (news.isConnected) news.parentNode.append(n);
      }
      if (resized) {
        for (const n of tells.values()) n.classList.remove('under', 'column', 'beside', 'right', 'to-left');
        this.lay(app, house, tells, news);
        house.settle();
      }

      // ---- and when nobody has anything left to do, what comes next
      const ready = list.filter(isReady), all = ready.length > 1 && ready.length === list.length, on = isOn(app.state.match?.fightId), deaf = on ? [] : list.filter((a) => quiet(a) && !isReady(a));
      const sign = JSON.stringify([all, on, ready.map((a) => [a.id, a.robotId]), deaf.map((a) => [a.id, a.name, a.label, a.starts])]);
      if (last === sign) return;
      last = sign;
      const next = h('div', {});
      if (deaf.length) {
        const recall = callBack(app, deaf, { first: true });
        recall.dataset.agents = JSON.stringify(deaf.map((a) => a.id));
        next.append(recall);
      } else if (on || all) {
        next.append(h('p', {}, on ? 'A fight is on.' : ready.length === 2 ? 'Both are ready.' : 'They are all ready.'),
          on ? button('Watch it', () => app.go({ at: 'fight', id: app.state.match.fightId }), { first: true }) : button('To the match', () => app.go({ at: 'match' }), { first: true }));
        if (!on) next.append(link('Another section', () => app.go({ at: 'sections' })));
      }
      settle(news, next);
      news.hidden = !news.childElementCount;
      clearTimeout(soon);
      if (news.hidden) return;
      soon = setTimeout(() => { const [a, b] = pairOf(app); if (a?.entered && b?.entered && a.agent && b.agent) ring.prepare(app, a.id, b.id); }, 3000);
      app.when(() => { for (const a of ready.slice(0, 2)) if (a.robotId) machineOf(app, a.robotId).catch(() => null); });
    };
    fresh();

    if (house) {
      app.fill(h('h1', { className: 'unseen' }, 'Home'), ...tells.values(), house.node, news);
      this.lay(app, house, tells, news);
      house.settle();
    } else {                                                          // the yard is open: the hall itself, and a line about each bay under it
      const stays = app.was?.at === 'home' && app.placed?.name === 'home' && app.room.out && (app.view === 'free' || app.held);          // the page is written anew, and whoever watches from somewhere stays there
      const go = (id) => { from = id; app.view = 'round'; app.held = id !== 'yard'; app.room.out?.look(id, { ms: 1300 }); app.onView(); app.wake(); };
      const places = h('div', { className: 'views at-top over-room' }, watching(app, [['yard', 'Both work areas'], ['high', 'From above'], ['bay0', 'Left side'], ['bay1', 'Right side'], ['store', 'The store']], { is: (id) => app.view === 'round' && id === from, go }));
      app.fill(h('div', { className: 'words bays-now' }, h('h1', { className: 'unseen' }, 'Home'), ...[0, 1].map((k) => tells.get(k)), news), places);
      app.relay(0);
      if (!stays) { app.view = 'round'; from = 'yard'; }
      app.turns = {};
      app.onView = () => { places.hidden = !app.room.out; places.firstChild.show(); };
      app.onLive = (hit, pressed) => { if (hit?.kind !== 'person' || !hit.agent) return false; if (pressed) app.go({ at: 'bench', id: hit.agent }); return true; };
      if (stays) { app.placed.route = app.route; app.reshow(0); } else app.show('home', { rows: 1 });
      app.onView();
    }
    app.changed = () => {
      if (app.route?.at !== 'home') return;
      if (!app.here().length) return app.go({ at: 'first' }, { replace: true });
      if (hall !== !!app.room.out) {
        // A different building needs a different layout. Only this transition changes the camera controls.
        app.draw = app.onView = app.onLive = app.turns = app.house = null;
        this.enter(app);
        app.windows = app.house;
        return;
      }
      fresh();
    };
    // on the way back out of a room the house is not where its notes stand yet: they come when it is
    let was = 0, flies = !!house && !!app.was && app.was.at !== 'home' && !app.detached && app.room.ready, left = 1.3;
    app.leaf.classList.toggle('flies-home', flies);
    if (flies) { const { leaf } = app; setTimeout(() => leaf.classList.remove('flies-home'), 1500); }          // also when nothing moves at all: a tab behind others, a computer with too much to do
    app.tick = (dt, t) => {
      if (flies && (left -= dt) < 0.9 && (left < 0 || !app.room.moving)) { flies = false; app.leaf.classList.remove('flies-home'); }
      if (t - was > 0.5) { was = t; for (const n of tells.values()) n.fresh?.(); }
      return false;
    };
  },

  lay(app, house, tells, news) {
    const { L, W } = app, { edge, px } = L, put = (n, o) => { n.style.cssText = Object.entries(o).map(([k, v]) => `${k}:${v}px`).join(';'); };
    if (L.narrow) {                                                   // a phone: the house above, a line for each below
      const width = Math.min(W - edge * 1.2, (L.room * 0.5) / house.ratio);
      house.lay({ left: (W - width) / 2, top: edge * 1.6, width });
      const list = house.node.parentNode.querySelector('.below') ?? h('div', { className: 'below' }, news, ...tells.values());
      if (!list.isConnected) house.node.after(list);
      put(list, { top: house.top + house.height + edge * 1.1, left: edge, right: edge });
      return;
    }
    if (house.rows === 1) {                                           // one storey: what is said stands under each room
      const under = 6.9 * px, top = edge * 0.8, width = Math.min(W - edge * 3, (L.room - top - under) / house.ratio);
      house.lay({ left: (W - width) / 2, top: Math.max(top, (L.room - under - width * house.ratio) / 2), width });
      const ground = house.top + house.height;
      for (const [k, n] of tells) { const b = house.box(k); n.classList.add('under'); put(n, { left: b.left, top: ground + 0.9 * px, width: this.right(house, k) - b.left }); }
      if (news) put(news, { left: this.right(house, 1) + 1.6 * px, top: ground + 0.9 * px });
      return;
    }
    const side = 15 * px, top = edge * 0.8, width = Math.min(W - (side + edge * 1.4) * 2, (L.room - top * 2) / house.ratio);
    house.lay({ left: (W - width) / 2, top: Math.max(top, (L.room - width * house.ratio) / 2), width });
    if (house.floor(0).top - house.floor(1).top < 10.8 * px) {        // no room for that beside it: all four in a row under it, the upper two first
      const under = 7 * px, high = L.room - top - under, w = Math.min(W - edge * 2, high / house.ratio), gap = 1.8 * px, each = (W - edge * 2 - gap * 3) / 4;
      house.lay({ left: (W - w) / 2, top: Math.max(top, (L.room - under - w * house.ratio) / 2), width: w });
      [2, 3, 0, 1].forEach((k, n) => { const t = tells.get(k); if (t) { t.classList.add('column'); put(t, { left: edge + n * (each + gap), width: each, top: house.top + house.height + 0.9 * px }); } });
      if (news) put(news, { left: edge, top: house.top + 1.4 * px, width: house.left - edge * 1.5 });
      return;
    }
    const wall = house.floor(0).right - 2;
    for (const [k, n] of tells) {                                     // two storeys: beside it, on a line at the height of its floor, as on a section through a house
      const f = house.floor(k >> 1), right = k % 2, y = f.top + (f.bottom - f.top) / 2, high = y - house.box(k).top;
      n.classList.add('beside', right ? 'right' : 'to-left');
      put(n, right ? { left: wall, width: W - edge - wall, top: y - high, height: high } : { left: edge, width: f.left - edge + 4, top: y - high, height: high });
    }
    if (news) put(news, { left: edge, top: house.top + 1.4 * px, width: house.left - edge * 2 });
  },
  right(house, k) { return house.at(1.75 + (k % 2) * 5.4, -1.104, 0)[0]; },
};
