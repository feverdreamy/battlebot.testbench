// THE BOX, for the fight, the count and the result: client/arena.js under the page. The arena has no words of its own here: whatever it wants to
// say goes to the screen that is open. It is fetched when the first fight is opened. And here is the one place that knows which fights have been seen.
//
//   await ring.open(app, { id, live, at })    loads the recording and begins; at: seconds to begin with. Open already: nothing is loaded again
//   ring.hears = { present(side), number(n), go(), event(e, past), over(result), card(result), paused(on), camera(mine), busy(on), fail(why) }    see CALLS
//   ring.free = { left, top, right, bottom }    the part of the window in which the robots are kept, in pixels; null: all but its rims
//   ring.see(at) → [x, y] | null           a point in the box (m) in pixels of the window
//   ring.of(side) → { x, y, r }            where a robot stands in the window, and how large it is
//   ring.part(side, id) → [x, y]           where one of its parts is now   ring.over(side)  it lies on its back
//   ring.t · length · phase · seek(t) · pause(on) · speed · story (see blows.js) · broken · close(app, wait)
//   ring.eye(side) → node | null           the place for what a robot's own camera sees, null when it has none   ring.sees(side)  it is shown just now
//   ring.night                             the evening round this fight (client/show/night.js): how they come in, what they say, lamps, bell, the end. null: this
//                                          box has none, and the page says what they say (said.js)   ring.evenings()  a promise: does this box have evenings
//   ring.handOver() → { svg, at } | null    the drawing the evening has made over the wreck: it belongs to the result sheet now
//   ring.prepare(app, a, b)                 two machines somebody is about to let fight (their ids): they are put together on the server; for two large ones the whole box is
//                                          made beside the picture too, and open() takes it
//   ring.unprepare(wait)                   nobody wants that any more. wait: ms in which somebody may still come back to it
//   ring.seen(id)                          somebody has seen how a fight ended, or wants to know it at once: only now the server counts it
//   recording(id)                          the story of a fight without the box, once all of it is there
//   shows(app)                             a fight begins: the page goes there, or says so while somebody is busy with something else
import { remaining } from '../system/round-clock.js';
import { Vector3 } from 'three';
import { Tape } from '../../box/tape.js';
import { read } from './blows.js';
import { sound } from '../system/sound.js';
import { hear, net, on, say, state } from '../system/state.js';

const CALLS = ['bill', 'set', 'intro', 'present', 'number', 'go', 'again', 'busy', 'fail', 'event', 'over', 'replay', 'clear', 'clearNotes', 'card', 'paused', 'update', 'cut', 'camera'];
const LARGE = 60;                                                         // kg, as on the server (app.js): below that a box is there in a moment
export const shownAs = (two) => two.map((x) => ({ robot: x.name, by: x.by, colour: x.colour, look: x.agent?.look ?? null, house: x.house }));       // who fights, as the box wants to know it
const PLAYS = ['fight', 'corner', 'over', 'replay', 'end'], v = new Vector3();
const root = () => document.getElementById('arena');
let arena = null, made = null, asked = null, run = 0, story = null, told = -1, when = 0, later = 0;

// Two machines put together on the server → the first line of their fight. One pair after the other, and whoever turns over the robots gets only the last one: null for the rest
let line = Promise.resolve(), latest = null;
function standing(a, b) {
  const mine = latest = {};
  line = line.catch(() => null).then(() => (latest === mine ? net.json(`/stand/${encodeURIComponent(a)}?against=${encodeURIComponent(b)}`) : null));
  return line;
}

// The box for a fight that has not begun: { key, sign, arena, hud, ready }. key: which two under which limits. sign: who they are, as open() asks it
function undo() {
  clearTimeout(made?.later);
  made?.arena?.dispose();
  made = null;
}

function drop() {
  run++;                                                                  // whatever is still loading comes too late
  clearTimeout(later);
  later = 0;
  story = null;
  told = -1;
  root().classList.remove('on');
  if (!arena) return;
  arena.dispose();
  arena = null;
  sound.away();
}

// ---- the evening. Who they are, as the server says it; what is said to it while it is on. It draws all of that itself, over the box
const EVENING = ['load', 'entrance', 'faceoff', 'dark', 'lamps'], box = () => import('../../arena.js'), pilots = () => import('../../show/pilot.js').catch(() => null);        // only a mech has somebody in it
const matchOf = (id) => (state.match?.fightId === id ? state.match : null), recordOf = (id) => state.fights.find((f) => f.id === id) ?? null;
// m: a match that has not begun yet
function eveningOf(id, sides, m = matchOf(id)) {
  const f = recordOf(id), l = m ? m.options?.limits ?? state.options.limits : f?.limits, place = l?.arena?.place ?? l?.place, all = m?.sides ?? sides ?? [];
  if (all.length !== 2) return null;
  return {
    kind: l?.kind ?? 'bot', size: place === 'yard' ? 'large' : 'small', bestOf: (m ?? f)?.bestOf ?? 1, wins: m?.wins ?? [0, 0],
    sides: all.map((x, k) => ({ name: x.robot, by: x.house ? null : x.by, colour: sides?.[k]?.colour ?? x.colour, kg: x.kg, record: x.record, house: !!x.house, avatar: sides?.[k]?.look ?? null })),
  };
}
function toldNight() {
  const night = arena?.night, m = matchOf(ring.fight), f = recordOf(ring.fight);
  if (!night) return;
  night.duel(state.duel?.fightId === ring.fight ? state.duel : null);
  if (m) { night.faceoff(m.faceoff ?? null); night.last(m.last ?? null); } else if (f?.words) { night.faceoff({ lines: f.words.before ?? [], waiting: null, until: null, first: 0 }); night.last(f.words.after ?? null); }
}

// What the arena takes for its heads-up display
function words() {
  const said = Object.fromEntries(CALLS.map((name) => [name, (...all) => ring.hears[name]?.(...all)]));
  return {
    ...said, opening: true, root: document.createElement('div'), dispose() {},
    eyes: [0, 1].map(() => document.createElement('div')),                // where what a robot's camera sees is shown (client/box/eye.js); the screen puts them in
    billRead: () => { toldNight(); return ring.hears.billRead?.() ?? Promise.resolve(); },
    room() {
      const f = ring.free, W = innerWidth, H = innerHeight;
      return f ? { x0: (f.left / W) * 2 - 1, x1: (f.right / W) * 2 - 1, y0: 1 - (f.bottom / H) * 2, y1: 1 - (f.top / H) * 2 } : { x0: -0.86, x1: 0.86, y0: -0.62, y1: 0.62 };
    },
  };
}
const storyOf = (tape) => read({ head: tape.head, events: tape.events, result: tape.result, bell: tape.bell, length: tape.length, rounds: tape.rounds });

// ---- recordings. A fight that is being worked out is read while it grows

const kept = new Map();
const whole = (tape) => new Promise((ok, no) => {
  const look = () => { if (tape.failed) no(tape.failed); else if (tape.ended && tape.result) ok((tape.story ??= storyOf(tape))); else if (tape.ended && tape.length && !tape.result) no(new Error('The recording has no end.')); };
  look();
  tape.listeners.push(look);
});
export const recording = (id) => {
  if (arena && ring.fight === id && arena.tape && !arena.tape.failed) return whole(arena.tape);
  if (!kept.has(id)) {
    const tape = new Tape(), done = whole(tape);
    kept.set(id, done);
    done.catch(() => kept.delete(id));
    tape.read(`/tape/${encodeURIComponent(id)}`);
    if (kept.size > 3) kept.delete(kept.keys().next().value);
  }
  return kept.get(id);
};

// ---- the box

export const ring = {
  hears: {}, free: null, fight: null, live: false,
  get on() { return !!arena; },
  get ready() { return !!arena && arena.phase !== 'load'; },
  get arena() { return arena; },
  get night() { return arena?.night ?? null; },
  evenings: () => box().then(({ Arena }) => 'film' in Arena.prototype, () => false),
  get head() { return arena?.tape?.head ?? null; },
  get broken() { return arena?.tape?.failed ?? null; },
  // As much of the story as has been worked out. It grows, so it is read again now and then
  get story() {
    const tape = arena?.tape;
    if (!tape?.head) return story;
    const n = tape.events.length * 2 + (tape.result ? 1 : 0) + 1e7 * tape.forgot;
    if (story && (n === told || (!tape.ended && performance.now() - when < 450))) return story;
    [story, told, when] = [storyOf(tape), n, performance.now()];
    return story;
  },
  get phase() { return arena?.phase ?? null; },
  // How far down the page writes over the picture: the number of the count hangs below that (show/words.js)
  covers(top) { if (arena && arena.free?.top !== top) arena.free = { left: 0, top, right: 0, bottom: 0 }; },
  // Of a fight nobody has seen yet the ruler does not give away how long it lasts
  get length() { const t = arena?.tape; return !t ? 1 : this.live && this.t < (t.bell ?? 1e9) ? Math.max(t.head?.seconds || 60, t.until) : t.length || t.until || 1; },
  // While a blow is shown once more because the tape has run dry, it stays where the fight stopped. A tape that is still growing has no length yet: after the bell it is as long as what is there
  get t() { return arena && PLAYS.includes(arena.phase) ? arena.reached : 0; },
  get paused() { return !!arena?.paused; },
  get speed() { return arena?.speed ?? 1; },
  set speed(x) { if (arena) arena.speed = x; },
  pause(on = !arena?.paused) { arena?.pause(on); },
  seek(t) { if (this.ready) arena.seek(Math.max(0, Math.min((arena.tape.ended ? arena.tape.length : arena.tape.open) - 0.4, t))); },
  spin(side, t = this.t) {
    const m = arena?.head?.robots[side], weapons = (m?.links ?? []).filter((l) => l.type === 'spin' && !l.wheel);
    return weapons.map((l) => ({ id: l.id, rpm: Math.abs(arena.tape.turn(`${side}:${l.id}`, t)?.[1] ?? 0) * 9.5493 }));
  },
  see(at) {
    if (!this.ready || !at) return null;
    v.fromArray(at).project(arena.camera);
    return v.z > 1 ? null : [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  },
  of(side) {
    const f = arena?.fighters?.[side];
    if (!f) return null;
    const p = this.see(f.at.toArray());
    if (!p) return null;
    const far = arena.camera.position.distanceTo(f.at), size = (Math.max(0.2, f.size * 0.9) / far / Math.tan((arena.camera.fov * Math.PI) / 360)) * (innerHeight / 2) * arena.camera.zoom;
    return { x: p[0], y: p[1], r: size };
  },
  // Where a part is now, also when it flies through the box on its own
  part(side, id) { const f = arena?.fighters?.[side]; return f && id ? this.see(f.itemAt(id, new Vector3()).toArray()) : null; },
  eye(side) { return arena?.head?.robots?.[side].eyes?.length ? arena.hud.eyes?.[side] ?? null : null; },
  sees(side) { return !!arena?.eyes?.shown(side); },
  over(side) { const f = arena?.fighters?.[side]; return !!f && new Vector3(0, 0, 1).applyQuaternion(f.quat).z < -0.3; },
  handOver() {
    const hand = this.night?.sheet?.(true) ?? null;                        // the blue under it goes: result.css
    return hand?.svg ? hand : null;
  },
  // Only put together on the server, nothing on the page: from the moment the two are chosen. → what they are, or null when there is nothing to be done now
  puts(a, b) {
    const { limits, bestOf, seconds } = state.options, two = [a, b].map((id) => state.robots.find((r) => r.id === id));
    if (arena || state.match && state.match.phase !== 'done' || two.some((r) => !r) || a === b || document.hidden) return null;
    const key = JSON.stringify([two.map((r) => [r.id, r.rev, r.made]), limits, bestOf, seconds]);
    if (asked !== key) { asked = key; standing(a, b).catch((e) => { if (asked === key) asked = null; console.warn(`The two were not put together before the fight: ${e.message}`); }); }
    return key;
  },
  // One box at a time: while a fight stands there nothing is made. The box of small ones is made in a moment when it is wanted
  async prepare(app, a, b) {
    const { limits, bestOf } = state.options, two = [a, b].map((id) => state.robots.find((r) => r.id === id)), key = this.puts(a, b);
    if (!key) return;
    if (made?.key === key) return clearTimeout(made.later);
    undo();
    if (!two.every((r) => r.mass > LARGE)) return;
    const mine = made = { key, sign: null, arena: null, hud: null, later: 0 };
    try {
      const [head, { Arena }, crew, show] = await Promise.all([standing(a, b), box(), import('../../crew/index.js').catch(() => null), limits?.kind === 'mech' ? pilots() : null]);
      if (made !== mine || arena || !head) return;
      const { sidesOf } = await import('./fight.js'), sides = shownAs(sidesOf(app, null, { a, b, sides: head.sides })), who = eveningOf(null, sides, { sides: head.sides, options: { limits }, bestOf });
      const hud = words();
      Object.assign(mine, { hud, sign: JSON.stringify([who, sides]), arena: new Arena(root(), { quality: app.L.narrow || app.settings.picture === 'low' ? 'low' : 'auto', hud, match: who, round: 1, evening: { Crew: crew?.Crew ?? null, Pilot: show?.Pilot ?? null, resume: null, void: null } }) });
      await mine.arena.prepare(head, sides);
    } catch (error) {
      console.warn(`The box could not be made ready before the fight: ${error.message}`);
      if (made === mine) undo();
    }
  },
  get lit() { return (arena ?? made?.arena)?.lit ?? 0; },                      // 0 … 1: how far the box for the next fight is
  unprepare(wait = 0) { if (!made) return; clearTimeout(made.later); if (wait) made.later = setTimeout(undo, wait); else undo(); },
  // evening: an old fight from the moment they come in, not from the bell
  async open(app, { id, live = false, at = 0, sides = null, evening = null }) {
    if (arena && !later && this.fight === id && !this.broken) return;
    const again = matchOf(id)?.void && arena?.night && EVENING.includes(arena.night.phase) ? arena.night.memory() : null;       // nobody has seen anything yet: it goes on where it was
    drop();
    const mine = run;
    Object.assign(this, { fight: id, live });
    app.ring = this;                                                      // for whoever looks at the page from outside: the tests
    root().classList.add('on');
    const [{ Arena }, crew] = await Promise.all([box(), import('../../crew/index.js').catch(() => null)]), who = eveningOf(id, sides), show = who?.kind === 'mech' ? await pilots() : null;
    if (run !== mine) return;
    const m = matchOf(id), fits = made?.arena && live && !at && m?.round === 1 && !m.void && !again && made.sign === JSON.stringify([who, sides]), there = fits ? made : null, hud = there?.hud ?? words();
    if (there) { clearTimeout(there.later); made = null; } else undo();
    arena = there?.arena ?? new Arena(root(), { quality: app.L.narrow || app.settings.picture === 'low' ? 'low' : 'auto', hud, match: who, round: (m ?? recordOf(id))?.round ?? 1, evening: { Crew: crew?.Crew ?? null, Pilot: show?.Pilot ?? null, resume: again, void: again ? null : m?.void?.why ?? null } });
    // the last bell of a live fight, as it is seen: the two are asked for their last words while the blow is shown once more. `shown` comes with the sheet
    if (live) for (const name of ['bell', 'end']) arena.on(name, () => { if (run === mine && isOn(id) && !rung.has(id)) { rung.add(id); say('ended', { fightId: id }); } });
    if (arena.hud !== hud) { arena.hud.dispose(); arena.hud = hud; }      // a box from before the evenings brings words of its own; the page has others
    await arena.play(`/tape/${encodeURIComponent(id)}`, { live, sides, from: at, ...(evening === null ? null : { evening }) });
  },
  // Nothing more comes, and nothing is shown once more: the picture stays as it is
  halt() { if (arena) arena.run = {}; },
  // wait: how long it still stands there, until a sheet has covered it
  close(app, wait = 0) {
    leaves(app);
    Object.assign(this, { hears: {}, free: null, fight: null, live: false });
    app.away = false;
    document.body.classList.remove('away');
    if (!wait || !this.ready || app.glide.calm) return drop();
    arena.pause(true);
    clearTimeout(later);
    later = setTimeout(drop, wait);
  },
  seen(id) {
    if (this.offers === id) this.offers = null;
    aside(false);
    if (this.fight === id) this.live = false;
    if (watched.has(id) || !isOn(id)) return;
    watched.add(id);
    forget();
    say('shown', { fightId: id });
  },
};

// ---- who has seen what. How far a fight has been watched is kept on this computer: the page may be closed, and goes on there

const watched = new Set(), rung = new Set(), KEEP = 'kerf fight';
export const isOn = (id) => { const m = state.match; return !!m && m.fightId === id && ['showing', 'computing'].includes(m.phase) && !watched.has(id); };
const forget = () => { try { localStorage.removeItem(KEEP); } catch { /* nothing was kept */ } };
const keep = (fightId, t, left = false) => { try { localStorage.setItem(KEEP, JSON.stringify({ fightId, t, left })); } catch { /* a private window keeps nothing */ } };
export const keptOf = (id) => { try { const k = JSON.parse(localStorage.getItem(KEEP) ?? 'null'); return k?.fightId === id ? k : null; } catch { return null; } };
const fightKnown = (id) => state.fights.some((f) => f.id === id);
const save = () => { if (ring.live && isOn(ring.fight) && ring.ready && (arena.dry || ['fight', 'corner'].includes(arena.phase))) keep(ring.fight, ring.t); };
// The server holds the end of a fight back for as long as somebody watches it
function aside(on) { if (net.left === on) return; net.left = on; net.away(); }
// On leaving before the end, remember our place. After the bell it has been seen.
function leaves(app) {
  if (!ring.live || !isOn(ring.fight)) return;
  const { id, t } = { id: ring.fight, t: ring.t };
  if (arena?.ended || t > (arena?.tape?.bell ?? 1e9)) return ring.seen(id);
  keep(id, t, true);
  aside(true);
  void app;
}

export function shows(app) {
  let touched = -1e9;
  // Include loading time. An open workshop, another recording and a hidden tab are all different from watching.
  net.picture = () => {
    const r = app.route;
    if (!['fight', 'count'].includes(r?.at) || !isOn(r.id)) return null;
    if (ring.fight === r.id && ring.broken) return null;
    return { fightId: r.id, at: ring.fight === r.id ? ring.t : 0 };
  };
  setInterval(() => { if (!document.hidden && !net.left && net.picture()) net.away(); }, 500);
  for (const kind of ['pointerdown', 'keydown', 'wheel']) addEventListener(kind, () => { touched = performance.now(); }, { capture: true, passive: true });
  addEventListener('pagehide', save);
  on(toldNight);
  net.on('duel', (m) => { state.duel = m.duel; toldNight(); });                  // a mech fight: who of the two is thinking, and since when
  document.addEventListener('visibilitychange', () => { save(); net.away(); });
  setInterval(save, 1000);
  app.fightOn = (id) => isOn(id) && !keptOf(id)?.left;                              // the page opens there
  // While it is on, the strip has its clock: what is left of it, as over the box
  app.fightTime = (id) => { if (ring.fight !== id || !ring.ready) return null; const s = ring.head?.seconds, round = arena.tape.round(ring.t); return round ? remaining(ring.head, round, ring.t) : s ? Math.max(0, s - Math.min(ring.t, arena.tape.bell ?? 1e9)) : ring.t; };
  const offer = (id) => {
    const m = state.match;
    const text = `${m ? `${m.sides[0].robot} against ${m.sides[1].robot}` : 'The next fight'}${m?.bestOf > 1 ? `, round ${m.round}` : ''}: it has begun.`;
    app.offers = { id, text };
    app.tell(text, { go: ['Watch it', () => app.go({ at: 'fight', id })], ms: 90e3 });
  };
  // Taken back as soon as it is watched (app.go) or over: it must not lie across the outcome
  on(() => { if (app.offers && !isOn(app.offers.id)) app.unoffer(); });
  hear('show', ({ fightId: id, live }) => {
    if (!live) return;
    if (watched.has(id)) return say('shown', { fightId: id });                    // the server has not heard of it: it was away in that moment
    const r = app.route;
    if (!r) return;                                                               // the page opens there by itself
    if (r.at === 'fight' && r.id === id) { if (ring.broken) app.go({ at: 'fight', id, tab: Math.floor(keptOf(id)?.t ?? 0) || undefined }, { replace: true, afresh: true }); return; }
    // The engine broke in the middle of the round somebody watches: it does not count and is worked out again, as another fight
    if (state.match?.void && r.at === 'fight' && r.id === ring.fight && !fightKnown(r.id)) { app.tell('The game itself broke in this round. It does not count and begins again.', { ms: 9000 }); return app.go({ at: 'fight', id }, { replace: true }); }
    if (keptOf(id)?.left) { aside(true); return offer(id); }
    // A slow or paused viewer can still finish this recording after the one-minute limit.
    if (r.at === 'fight' || r.at === 'count') return offer(id);
    // Somebody who has just done something is not carried away. On the page of the match that is what they have asked for
    if (!['match', 'rematch'].includes(r.at) && performance.now() - touched < 10e3) return offer(id);
    app.go({ at: 'fight', id });
  });
}
