// THE PAGE. Where one is, how the sheet lies, and one picture after the other. A screen is an object with enter(app, route, was) and, if it can
// change without being built anew, change(app, route, was). In there it uses only what is listed here:
//
//   app.go({ at, id, tab, part }) · app.up()     to an address, one step out (Esc)
//   app.fill(...nodes)                           what stands on the sheet
//   app.sheet({ lie, open, foot })               how the paper lies, see below
//   app.show(place, how)                         one move of the camera. place: 'home', 'store/<column>', or 'bench/<seat>' with
//                                                how { key, ids | box, owner, az, el, fill, free }: a robot by the name of its drawing, or some of its
//                                                parts, seen from az, el (degrees, in its own directions; 0 is its front), so that it fills `free`:
//                                                'live' beside the paper, 'left' the same, and also as long as there is only paper (a program stands beside it), 'paper' on it, 'both' beside the column of words, or a rectangle
//   app.robot(key, how)                          the drawing of the robot on the bench, under the paper; how: { chosen, metal, wires, only, lost, hot }
//   app.put(name, machine, node, view)           a drawing of its own in a place of the sheet
//   app.draw = (ink, k) => …                     the pen; k 0..1: how much of it is drawn yet
//   app.tick = (dt, t) => busy                   once a picture; true as long as something moves
//   app.onPart(part, pressed) · app.onLive(hit, pressed)     what is under the pointer
//   app.turns                                    whether one may turn the camera: null not at all, or { el: [4, 60], zoom: [0.6, 3] } for the drawing
//
// The camera. While one sees the live room its camera leads and the paper follows (eye.follow). app.detached: the paper covers everything and the
// drawing has an eye of its own: until the rooms are there, for the plan of the wires, the view from below and a robot cut open.
import { Box3, Vector3 } from 'three';
import { NAME } from '../../../core/name.js';
import { roomBox, rowsFor } from './building.js';
import { Eye, cornersOf } from './eye.js';
import { Glide, out } from './glide.js';
import { Ink } from './ink.js';
import { layoutOf } from './layout.js';
import { Room } from './room.js';
import { made, metals } from './metal.js';
import { Machine, Paper } from './paper.js';
import { anewQuietly, h, isQuiet, settle } from './pieces.js';
import { hand } from './hand.js';
import { sound } from './sound.js';
import { mend } from './lost.js';
import { strip } from './strip.js';
import * as data from './data.js';
import { yard } from './rules.js';
import { askFor, benches, benchOf, hear, net, on, say, state } from './state.js';

const $ = (id) => document.getElementById(id);
const P = { left: 1e4, top: -8, right: 1e4, foot: 1e4, bendL: 0, bendT: 0, bendF: 0, scroll: 0, ink: 0, flat: 0, shut: 0 };

export const app = globalThis.page = {
  P, route: null, was: null, leaf: null, machines: {}, figs: {}, glide: new Glide(), eye: new Eye(), data, state, benches, say, net,
  view: 'round', apart: 0, cut: 0, moves: [], turnOf: null, benchOf, ready: false, detached: true, times: {},
};
const { glide, eye } = app;

// ---- who is here

app.agent = (id) => state.agents.find((a) => a.id === id) ?? null;                 // by its id
app.keyOf = (agent) => (agent ? `bench/${agent.id}` : null);                       // the name of the drawing of what is on its bench
app.agentOf = (key) => (key?.startsWith('bench/') ? app.agent(key.slice(6)) : null);
app.left = (a) => (a.time?.until ? Math.max(0, (a.time.until - Date.now()) / 1000) : null);     // seconds, or null: as long as it wants
app.here = () => state.agents.filter((a) => a.status !== 'gone');

// ---- the machines and their drawings. A drawing is built when it is first needed.
// 'bench/<agent>' what is on a bench now, 'robot/<id>' one that is kept, 'part/<id>' a component of the store

const making = new Map();
hear('fresh', () => { for (const key of making.keys()) if (key.startsWith('bench/')) making.delete(key); });
app.machine = (key) => {
  if (app.machines[key]) return Promise.resolve(app.machines[key]);
  if (making.has(key)) return making.get(key);
  const [what, id] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)];
  const get = what === 'bench' ? askFor(id) : what === 'part' ? data.component(id).then((p) => ({ name: p.name ?? id, links: [], items: [{ id, name: p.name ?? id, mesh: p.mesh, look: p.look ?? '', link: 0 }] })) : data.robot(id);
  const made = get.then((model) => (model && making.get(key) === made ? (app.machines[key] ??= new Machine(key, model)) : null))
    .finally(() => { if (making.get(key) === made) making.delete(key); });
  making.set(key, made);
  return made;
};
// Something on a bench has changed: its drawing is made anew, and looks as it did
hear('model', ({ agent, model }) => {
  const key = `bench/${agent}`, old = app.machines[key], fig = app.figs[key], mine = app.subject === key;
  if (!model) { if (mine) shutUp(key); if (old) { old.dispose(); delete app.machines[key]; delete app.figs[key]; calmly('model', () => app.changed?.(true)); } return; }
  if (!old && app.subject !== key) return;                           // nobody looks at it: it is drawn when somebody does
  const m = (app.machines[key] = new Machine(key, model));
  if (old) { m.drawing.drawn = old.drawing.drawn; glide.pass(old.drawing, m.drawing); old.dispose(); }          // also in the middle of its first lines
  if (fig) { fig.machine = m; fig.pins = null; if (fig.metal?.some((id) => !m.drawing.index.has(id))) fig.metal = null; }
  calmly('model', () => app.changed?.(true));
  if (fig && mine) { app.robot(key, app.dressed?.[key]); m.drawing.settle(); }        // only while its bench is open: it may come when the page has long gone on
  // whoever has it apart or cut open sees the new one the same way: they work on, and nobody has closed it
  if (mine && app.apart) app.spread(key, app.apart); else if (mine && app.cut) app.open(key, app.cut);
  app.wake(4);
});
// While the house does not do it (it is not there yet, or cannot be drawn), the page asks for what has changed itself
hear('bench', ({ agent }) => { if (!app.room?.ready && benches[agent]?.asked) askFor(agent).catch((e) => console.warn(e.message)); });
// Drawings nobody has looked at for a while make room for others
const tidy = () => {
  const old = Object.keys(app.machines).filter((k) => !k.startsWith('bench/') && !(app.figs[k]?.alpha > 0) && !Object.values(app.figs).some((f) => f.machine === app.machines[k]));
  for (const k of old.slice(0, Math.max(0, old.length - 24))) { app.machines[k].dispose(); delete app.machines[k]; delete app.figs[k]; }
};
app.figure = (name, machine, extra = {}) => (app.figs[name] = { machine, x: -900, y: -900, size: 300, az: 52, el: 26, flat: 0, alpha: 0, hidden: 0, pen: [1.05, 2.3], ...extra });

// How the parts of a drawing look, all in one place. chosen: ids that matter, the others step back · hot: a little heavier ·
// only: everything else is gone · lost: { id: 'off' | 'hurt' } · wires 0..1 · metal: the chosen ones as they really are
app.robot = (id, how = {}) => {
  const m = app.machines[id], { chosen = null, hot = null, only = null, lost = {}, wires = 1, metal: real = false } = how ?? {}, metal = real && !!made();
  if (!m) return;
  (app.dressed ??= {})[id] = how;
  if (real && !metal) metals().then(() => { if (app.machines[id] === m && app.dressed[id] === how) app.robot(id, how); }, () => {});          // until then the part is a drawing like the others
  const d = m.drawing, agent = app.agentOf(id), later = new Set(agent && benches[agent.id]?.planned);
  d.ids.forEach((part, k) => {
    const wire = part.startsWith('wire/'), g = d.goal[k], broken = lost[part], waits = later.has(part);
    Object.assign(g, { alpha: 1, weight: 1, fill: 0.075, red: 0, dash: 0, size: 1, away: app.apart > 0.001 ? g.away : [0, 0, 0] });
    if (wire) Object.assign(g, { alpha: app.apart > 0.02 ? 0 : 0.9 * wires, weight: 0.9 });
    if (waits) Object.assign(g, { dash: 1, alpha: wire ? 0 : 0.85, fill: 0, weight: 0.8 });
    if (chosen) Object.assign(g, chosen.includes(part) ? { alpha: metal ? 0 : 1, weight: 1.25, fill: 0.2, dash: 0 } : { alpha: wire ? 0.1 : 0.32, fill: 0, weight: 0.75 });
    if (hot?.includes(part)) Object.assign(g, { weight: 1.3, fill: 0.26 });
    if (only) Object.assign(g, only.includes(part) ? { alpha: 1, fill: 0.09 } : { alpha: 0 });
    if (broken) Object.assign(g, broken === 'off' ? { red: 1, dash: 1, alpha: 0.95, fill: 0 } : { red: 1, fill: 0.5 });
    d.items[k].glass = d.items[k].see || waits || broken === 'off';
  });
  d.restless = true;
  const f = (app.figs[id] ??= app.figure(id, m, { live: true }));
  // it ends before the column of words
  Object.assign(f, { live: true, machine: m, metal: metal && chosen ? chosen : null, veil: app.lay.lie === 'side' && !app.L.narrow ? app.W - app.L.col - app.L.edge * 1.5 : 1e5 });
  if (f.alpha < 0.05) app.reveal(id);
  glide.to(f, { alpha: 1 }, 260);
  app.wake();
};
// The lines are drawn while one looks, once
app.reveal = (id, ms = 1100) => { const d = app.machines[id].drawing; d.drawn = 0; glide.to(d, { drawn: 1 }, ms, { ease: (k) => k, wait: 80 }); };
app.aside = (...keep) => { for (const [name, f] of Object.entries(app.figs)) if (!keep.includes(name) && (f.alpha > 0 || glide.end(f, 'alpha') > 0)) glide.to(f, { alpha: 0 }, 240); };          // also one that is only just coming

// A drawing of its own that lives in a place of the sheet
app.put = (name, machine, node, { az = 52, el = 26, flat = 0, pen = [1.05, 2.3] } = {}, ms = 0) => {
  const f = (app.figs[name] ??= app.figure(name, machine)), rect = node.getBoundingClientRect();
  Object.assign(f, { machine, live: false, matrix: null, pen, node, seen: { az, el, flat } });
  const s = app.paper.fit(machine, { az, el, flat }, rect.width, rect.height);
  const goal = { x: rect.left + rect.width / 2 + s.dx, y: rect.top + rect.height / 2 + s.dy, size: s.size, az, el, flat, alpha: 1 };
  if (ms && f.alpha > 0.05) glide.to(f, goal, ms); else { Object.assign(f, goal, { alpha: f.alpha }); glide.to(f, { alpha: 1 }, 300); }
  app.wake();
  return f;
};
app.print = (machine, how) => app.paper.print(machine, how);

// ---- take apart and cut open. Two things that can be done at the same time

const awayOf = (m, k) => {
  const com = m.model.com ?? [0, 0, 40], d = m.drawing;
  return new Map(d.ids.map((id, i) => { const c = d.middles[i]; return [id, id.startsWith('wire/') ? [0, 0, 0] : [(c.x - com[0]) * 0.9 * k, (c.y - com[1]) * 1.1 * k, Math.max(0, c.z - com[2] * 0.5) * 1.6 * k]]; }));
};
app.spread = (id, k) => {
  const m = app.machines[id], d = m.drawing, moves = awayOf(m, k);
  app.apart = k;
  d.ids.forEach((part, i) => {
    d.goal[i].away = moves.get(part);
    d.now[i].away = [...moves.get(part)];
    if (part.startsWith('wire/')) d.goal[i].alpha = k > 0.02 ? 0 : 0.9;
  });
  d.restless = true;
  app.room.lift(id, k > 0.001 ? moves : null);
  if (app.cut) app.open(id, app.cut);
  app.wake();
};
// The knife comes from the side one looks from. Metal on a bench can't be cut, a drawing can: the sheet comes over all of it
app.open = (id, k) => {
  const m = app.machines[id], { min, max } = m.drawing.box, wide = max.y - min.y, away = app.apart * 1.1;
  app.cut = k;
  const back = app.paper.seer({ machine: m, live: true }).back, near = (app.side ??= back.y >= 0 ? 1 : -1);
  const at = k < 0.02 ? null : near > 0 ? max.y * (1 + away) - wide * (1 + away) * k * 0.98 : min.y * (1 + away) + wide * (1 + away) * k * 0.98;
  if (k < 0.02) app.side = null;
  m.drawing.cut(1, at, near);
  if (k > 0.02) app.detach('cut'); else app.attach('cut');
  app.wake();
};
// Each has its own way there, so that one closing does not stop the other
const going = { spread: { k: 0 }, open: { k: 0 } };
app.step = (what, id, k, ms = 0) => {
  const o = going[what];
  o.k = app[what === 'spread' ? 'apart' : 'cut'];
  glide.stop(o);
  if (what === 'spread') stepBack(id, k, ms);
  app.moves = app.moves.filter((m) => m.o !== o);
  if (!ms) { o.k = k; return app[what](id, k); }
  app.moves.push({ o, step: () => app.machines[id] && app[what](id, o.k) });
  glide.to(o, { k }, ms, { done: () => { app.moves = app.moves.filter((m) => m.o !== o); if (app.machines[id]) app[what](id, k); } });
};
// Taken apart it needs more room: the camera goes back as far as that, and home again afterwards
function stepBack(id, k, ms) {
  const p = app.placed, m = app.machines[id];
  if (!p?.how.key || !m) return;
  const moves = awayOf(m, k), d = m.drawing, box = new Box3();
  d.boxes.forEach((b, i) => { if (!b.isEmpty() && !d.ids[i].startsWith('wire/')) box.union(b.clone().translate(new Vector3(...moves.get(d.ids[i])))); });
  const { box: _, ...how } = p.base ?? p.how, turn = turnOf(id), seen = app.turned || k > 0.02 ? { az: eye.end.az - turn, el: Math.max(12, eye.end.el) } : {};
  app.show(p.name, { ...how, ...seen, ...(k < 0.02 ? {} : { box, owner: false }), ms });
  app.placed.base = k < 0.02 ? null : how;
}
// Whole at once, because it is not there any more
const shutUp = (key) => {
  if (!app.apart && !app.cut) return;
  app.moves = [];
  for (const o of Object.values(going)) { glide.stop(o); o.k = 0; }
  Object.assign(app, { apart: 0, cut: 0, side: null });
  app.room.lift(key, null);
  app.attach('cut');
  app.onView?.();
};
app.whole = (id) => { if (id && app.machines[id]) { if (app.apart) app.step('spread', id, 0, 500); if (app.cut) app.step('open', id, 0, 0); } };

// ---- the sheet
//
//   lie   'side'   beside the live room; its edge can be pulled. open: how much of the window the room keeps, 0..1; left out: all but the column of words
//         'top'    hangs from the top over the whole width and ends where its words end
//         'foot'   rises from the strip, as high as its words are
//         'whole'  everything but the strip
//         'none'   only the room and the strip
//   foot  'words' (it ends where they end) or 'full'. Pulled over a drawing the sheet is always full
//   phone { open, words }: a sheet with a drawing on a narrow window. The drawing stands above, the words begin at `words`, 0..1 of the height

app.lay = { lie: 'none' };
app.sheet = (lay, ms = 760) => { if (app.aside_ && app.aside_.at === app.route?.at) { app.aside_.lay = lay; lay = ASIDE; } app.lay = { open: null, foot: 'words', ...lay, ...(app.L.narrow ? lay.phone : null) }; app.pulled = null; place(ms); fitted(); };
// Large machines have been chosen on a sheet that covers everything: it goes out of the way while the walls sink and the hall opens (hall.js), and
// comes back by itself, or at once when it is asked for. with: what is written on it goes along with it
const ASIDE = { lie: 'none', with: true };
app.standAside = () => {
  if (app.aside_ || glide.calm || app.route?.at !== 'match' || app.lay.lie !== 'whole' || performance.now() - touched < 1500 || document.querySelector('.leaf [aria-expanded=true]')) return;
  app.aside_ = { at: app.route.at, lay: app.lay };
  app.sheet(app.lay, 1000);
  app.tell('The walls go down: large machines are built in the hall behind them.', { go: [app.route.at === 'match' ? 'Back to the match' : 'Back', app.comeBack], ms: 14000 });
};
app.comeBack = () => { const was = app.aside_; if (!was) return; app.aside_ = null; app.tell(null); if (was.at === app.route?.at) app.sheet(was.lay, 900); };
let touched = -1e4;
for (const kind of ['pointerdown', 'keydown', 'wheel']) addEventListener(kind, () => { touched = performance.now(); }, { capture: true, passive: true });
const wordsEnd = () => { const n = app.leaf?.querySelector('.words'); return n ? n.offsetTop + n.offsetHeight + app.L.edge * 0.9 : app.L.room; };
// The free area follows from the sheet: whichever of the two a screen asked for first, the camera ends in the right place
const fitted = () => { const p = app.placed; if (p?.route === app.route && typeof p.how.free === 'string') app.reshow(performance.now() - p.since < 250 ? p.ms : app.was ? 300 : 0); };
// Where the edge lies when nobody has pulled it
app.rest = () => {
  const { W, L } = app, { lie, open } = app.lay;
  if (L.narrow) return open === null ? L.room * 0.46 : L.room * Math.min(0.62, open);
  return lie !== 'side' ? W : open === null ? W - L.col - L.edge * 2 : Math.min(W * open, W - L.col - L.edge * 2);
};
app.bounds = () => {
  const { W, L } = app, { lie, foot } = app.lay, low = (app.away && lie === 'whole' ? app.H : L.room) + 24, end = wordsEnd(), words = L.room - end < 5.5 * L.px ? low : end;     // a last narrow stripe of the room would only look like a mistake
  if (lie === 'none') return L.narrow ? { left: -8, right: W + 8, top: L.room + 40, foot: L.room + 60 } : P.foot < L.room - 4 && P.left < 0 ? { left: -8, right: W + 8, top: -60, foot: -40 } : { left: W + 60, right: W + 120, top: -8, foot: P.foot };
  if (lie === 'whole' || (app.detached && !app.away && lie === 'side')) return { left: -8, right: W + 8, top: -8, foot: low };          // away: what lies beside it is the box of the fight, and that is there
  if (lie === 'top') return { left: -8, right: W + 8, top: -8, foot: words };
  if (lie === 'foot') { const n = app.leaf?.querySelector('.words'); return { left: -8, right: W + 8, top: L.room - (n?.offsetHeight ?? 0) - L.edge * 1.7, foot: low }; }
  const at = app.pulled ?? app.rest();
  if (L.narrow) return { left: -8, right: W + 8, top: at, foot: low };
  const over = at < W - L.col - L.edge * 2 - 30;
  return { left: at, right: W + 8, top: -8, foot: foot === 'full' || over ? low : words };
};
function place(ms) {
  const goal = app.bounds(), far = Math.max(Math.abs(P.left - goal.left) / app.W, Math.abs(P.foot - goal.foot) / app.H);
  glide.to(P, goal, ms);
  if (far > 0.1 && ms && !glide.calm) {                              // paper gives a little while it is moved
    const b = Math.min(1, far * 2) * 44 * app.L.u;
    const bend = (key, amount) => { glide.to(P, { [key]: amount }, ms * 0.45, { ease: out, done: () => glide.to(P, { [key]: 0 }, ms * 0.75, { ease: out }) }); };
    if (Math.abs(P.left - goal.left) > 60) bend('bendL', goal.left < P.left ? b : -b);
    if (Math.abs(P.foot - goal.foot) > 60) bend('bendF', goal.foot > P.foot ? b * 0.7 : -b * 0.7);
    if (app.L.narrow && Math.abs(P.top - goal.top) > 60) bend('bendT', goal.top < P.top ? b * 0.7 : -b * 0.7);
  }
  $('edge').hidden = app.lay.lie !== 'side' || (!app.away && (app.detached || !app.room.ready));
  app.wake();
}
app.relay = (ms = 260) => place(ms);
// The edge is pulled: to a place, or all the way out so that only the strip is left
app.pull = (at, ms = 0) => {
  const { L, W } = app, all = L.narrow ? L.room : W;
  app.pulled = Math.max(-8, Math.min(all + 12, at));
  const goal = app.bounds();
  if (ms) return place(ms);
  glide.stop(P, 'left', 'top');
  P[L.narrow ? 'top' : 'left'] = app.pulled;
  if (Math.abs(glide.end(P, 'foot') - goal.foot) > 2) glide.to(P, { foot: goal.foot }, 320);
  app.onPull?.();
  app.wake();
};

// ---- the camera

app.free = (kind = 'live') => {
  const { W, L } = app, m = L.edge, words = W - L.col - L.edge * 2;
  if (app.lay.lie === 'side' && app.detached && !L.narrow) return { left: m * 1.6, top: m * 1.8, right: kind === 'left' && app.lay.open ? W * app.lay.open : words - m * 1.6, bottom: L.room - m * 2.6 };
  const goal = app.lay.lie === 'none' ? { left: W, top: L.room } : app.bounds();
  if (app.lay.lie === 'foot') return { left: m, top: m, right: W - m, bottom: goal.top - m };
  if (app.lay.lie === 'top') return { left: m, top: Math.min(goal.foot + m, L.room * 0.6), right: W - m, bottom: L.room - m };
  if (L.narrow) return { left: m * 1.5, top: (kind === 'paper' ? Math.max(0, goal.top) + m * 1.4 : m * 0.8), right: W - m * 1.5, bottom: Math.max(m * 4, Math.min(kind === 'live' && !app.detached ? goal.top : wordsAt(app.rest()), L.room) - m * 1.3) };
  if (kind === 'paper') return { left: goal.left + m * 2.2, top: m * 3, right: words - m * 2.4, bottom: L.room - m * 3 };
  return { left: m * 1.4, top: m * 1.5, right: (kind === 'both' ? words : Math.min(W, goal.left)) - m * 1.2, bottom: L.room - m };
};
const wordsAt = (top) => Math.max(top, app.lay.words ? app.L.room * app.lay.words : 0);         // on a phone

const DEG = Math.PI / 180;
export const turnOf = (key) => { const e = app.matrixOf(key).elements; return Math.atan2(e[1], e[0]) / DEG; };
app.turnOf = turnOf;
// The robot, or some of its parts, in the metres of the house, and its owner if they are to be seen too
const wanted = (how, seat) => {
  const m = app.machines[how.key], matrix = app.matrixOf(how.key, seat);
  if (how.owner && !how.box && !m && app.room.ready && !app.detached && !app.room.out && !app.room.head(app.agentOf(how.key)?.id)) { how.headed?.(false); return roomBox(seat); }          // nobody sits there yet and nothing stands there: the whole room
  const box = how.box?.clone() ?? (m && (how.ids ? m.boxOf(how.ids) : m.box.clone()));
  const all = box && !box.isEmpty() ? box.applyMatrix4(matrix) : (app.room.out ? new Box3(new Vector3(-1500, -750, 0), new Vector3(1500, 750, 1100)) : new Box3(new Vector3(-250, -170, 0), new Vector3(250, 170, 160))).applyMatrix4(matrix);
  // hardly any smaller than a hand, or one would stand with the nose on a screw
  const mid = all.getCenter(new Vector3()), least = how.least ?? 0.06;
  all.union(new Box3().setFromCenterAndSize(mid, new Vector3(least, least, least)));
  const head = how.owner && !app.detached && app.room.head(app.agentOf(how.key)?.id);
  if (head) all.union(head);
  how.headed?.(!!head);
  return all;
};
app.matrixOf = (key, seat = app.agentOf(key)?.bench ?? 0) => app.room.matrix(key) ?? Room.guess(seat);
app.show = (name, how = {}) => {
  // whoever has the whole house behind their sheet does not count its floors: a fight, its result
  if (name === 'home') how = { ...how, rows: how.rows ?? (yard() ? 1 : rowsFor(app.here().map((a) => a.bench))) };
  const { ms = app.was ? 1150 : 0, headed: _, ...rest } = how, calm = glide.calm ? 0 : ms, [what, n] = name.split('/'), free = typeof (rest.free ?? 'live') === 'string' ? app.free(rest.free ?? 'live') : rest.free;
  const placed = (app.placed = { name, how: { free: 'live', ...rest }, ms, route: app.route, since: performance.now(), headed: true });
  if (rest.owner) rest.headed = (on) => { placed.headed = on; };
  app.base = null;
  app.held = false;
  if (['home', 'store'].includes(what) && /^post|^free/.test(app.view)) { app.view = 'round'; app.onView?.(); }
  if (app.detached && what === 'home') eye.to(app.room.homeShot(rest.rows, free), calm, { step: 0 });
  else if (what === 'home') app.room.home(rest.rows, { free, ms: calm });
  else if (what === 'store') { if (!app.detached) app.room.store(Number(n), { free, ms: calm, box: rest.box }); } else {
    const seat = Number(n);
    // out in the yard one stands somewhere in the bay, and not before the machine: there is more to see than that (app.stand)
    const posted = rest.post && !rest.box && app.room.out && !app.detached, view = posted ? `post ${rest.post}` : /^post|^free/.test(app.view) ? 'round' : app.view;
    if (app.view !== view) { app.view = view; app.onView?.(); }
    if (posted) { app.room.post(seat, rest.post, { free, ms: calm }); return app.wake(); }
    const box = wanted(rest, seat), az = rest.az == null ? -110 : rest.az + turnOf(rest.key), el = rest.el ?? 20;     // left out: from the street, a little from the left
    if (app.detached) {
      const points = cornersOf(box), mid = box.getCenter(new Vector3()), dist = Math.max(1.1, box.getSize(new Vector3()).length() * 2.2), flat = rest.flat ?? P.flat;
      eye.to(eye.fit(points, shrink(free, rest.fill ?? 0.9), { x: mid.x, y: mid.y, z: mid.z, az, el, dist }, { flat }), calm, { step: 0 });
    } else app.room.go(box, { az, el, fill: rest.fill ?? 0.9, free, ms: calm, seat });
  }
  app.wake();
};
const shrink = (r, k) => { const w = ((r.right - r.left) * (1 - k)) / 2, q = ((r.bottom - r.top) * (1 - k)) / 2; return { left: r.left + w, right: r.right - w, top: r.top + q, bottom: r.bottom - q }; };
// The picture was set up before the owner sat there: once they do, and nobody has turned it since, it makes room for their head
let looked = 0, seat_ = null;
const makeRoom = (now) => {
  const p = app.placed;
  if (now - looked < 450) return;
  looked = now;
  if (!p?.how.owner || p.headed || app.turned || app.staying || app.detached || app.away || p.route !== app.route) { seat_ = null; return; }
  const c = app.room.head(app.agentOf(p.how.key)?.id)?.getCenter(new Vector3()), sits = c && seat_?.distanceTo(c) < 0.03;
  seat_ = c ?? null;
  if (sits) app.reshow(1100);
};
// Whoever has flown somewhere in the yard, or has chosen another place in it (app.held), stays there: nothing that happens takes the camera from them
app.reshow = (ms = 0) => {
  const p = app.placed;
  if (p && app.room.out && !app.detached && (app.view === 'free' || app.held)) { app.room.slipTo(typeof p.how.free === 'string' ? app.free(p.how.free) : p.how.free, glide.calm ? 0 : ms); return app.wake(); }
  if (p) { app.show(p.name, { ...p.how, ms }); app.placed.base = p.base; }
};

// ---- the paper over everything, and away again. why: several reasons can hold it there at once

const reasons = new Set(['room']);                                   // 'room': the live rooms are not there yet
app.detach = (why, ms = 620) => {
  if (reasons.has(why)) return;
  reasons.add(why);
  if (app.detached) return;
  if (app.room.ready) { eye.follow(app.room.now, null); app.room.letGo(); }
  eye.let();
  app.detached = true;
  if (app.route && app.lay.lie === 'side') place(app.was ? ms : 0);
};
app.attach = (why, ms = 700) => {
  if (!reasons.delete(why) || reasons.size) return;
  app.detached = false;
  const p = app.placed;
  glide.to(P, { flat: 0 }, ms * 0.6);
  if (!app.room.ready) { app.detached = true; reasons.add('room'); return; }
  if (app.away || !p || p.route !== app.route) { eye.follow(app.room.now, app.room.end); if (app.route) place(ms); return; }
  // first the drawing goes to where the room will be seen from, then the sheet is pulled away and the metal lies under its lines
  app.show(p.name, { ...p.how, ms: 0 });
  const end = app.room.end, calm = glide.calm || !app.was && why === 'room' && !app.alive;
  app.detached = true;
  eye.to(end, calm ? 0 : ms, { step: 0 });
  setTimeout(() => { if (reasons.size) return; app.detached = false; eye.follow(app.room.now, app.room.end); if (app.placed?.route === app.route) app.reshow(0); place(calm ? 0 : 900); }, calm ? 0 : ms);
};

// The common views. In the robot's own directions: 0 is its front
export const VIEWS = { round: ['Around', null], top: ['Top', { az: -90, el: 86 }], side: ['Side', { az: -90, el: 3 }], front: ['Front', { az: 0, el: 9 }], below: ['Below', { az: -90, el: -88 }] };
app.look = (name) => {
  const p = app.placed;
  if (!p?.how.key) return;
  app.view = name;
  // Nobody can stand under a bench: for the view from below the paper covers everything
  if (name === 'below') app.detach('below'); else app.attach('below');
  glide.to(P, { flat: name === 'below' ? 1 : 0 }, 700);
  const from = p.from ?? p.how, view = VIEWS[name][1];
  app.show(p.name, { ...from, ...view, post: null, ...(view ? { owner: false } : null), flat: name === 'below' ? 1 : 0, ms: 900 });
  app.placed.from = from;
  app.turned = false;
  app.onView?.();
  app.wake();
};
// In the yard: from where one watches the bay (hall.js, post)
app.stand = (name) => {
  const p = app.placed;
  if (!p || !app.room.out) return;
  for (const why of ['below', 'cut', 'plan', 'part']) app.attach(why, 0);
  const from = p.from ?? p.how;
  app.show(p.name, { ...from, post: name, ms: 1300 });
  app.placed.from = from;
  app.turned = name !== 'bay';                                         // whoever has chosen where to stand is not led away
  app.wake();
};
// From here on nobody but the hand moves it
app.fly = () => {
  const eye = app.room.out?.yard.eye;
  if (!eye) return;
  eye.hold(); eye.follow(null); eye.taken = true;
  app.turned = true;
  app.view = 'free';
  app.onView?.();
};
// The close shot of somebody's hands. It goes along with them, also to the store, until a hand takes the camera
app.stay = (id = app.route?.at === 'bench' ? app.route.id : app.here()[0]?.id) => {
  const a = app.agent(id);
  if (!a || !app.room.ready) return;
  if (app.staying === id) return app.unstay();
  if (app.route.at !== 'bench' || app.route.id !== id || app.route.tab !== 'now') { app.go({ at: 'bench', id }); }
  // cut open or seen from below there is only paper: the room has to be there first, or one would look at an empty sheet
  app.whole(app.subject);
  for (const why of ['below', 'cut', 'plan', 'part']) app.attach(why, 0);
  app.staying = id;
  document.body.classList.add('staying');
  app.pull((app.L.narrow ? app.L.room : app.W) + 12, 620);
  app.room.watch(id, { cut: glide.calm });
  app.onView?.();
};
app.unstay = (back = true) => {
  if (!app.staying) return;
  app.staying = null;
  document.body.classList.remove('staying');
  app.room.letGo();
  if (back) { app.pulled = null; place(620); app.reshow(1100); }
  app.onView?.();
};
app.taken = () => { if (app.staying) app.unstay(false); };

// ---- going somewhere

let SCREENS = {};
// The bench of the first who is at work; the whole house when everybody has finished; and when nobody is here, how they come in
const opening = () => { const here = app.here(), busy = here.find((a) => ['designing', 'testing'].includes(a.status)) ?? here.find((a) => a.status !== 'invited'); return state.match && app.fightOn?.(state.match.fightId) ? { at: 'fight', id: state.match.fightId } : busy ? { at: 'bench', id: busy.id } : { at: here.length ? 'home' : state.match && state.match.phase !== 'done' ? 'match' : 'first' }; };          // a match waits for its builders after the game was closed: they come back by themselves
const words = () => { try { return decodeURIComponent(location.hash.slice(2)); } catch { return ''; } };           // what somebody typed there may be anything
const parse = () => { const [at, id, tab, part] = words().split('/'); return SCREENS[at] ? { at, id: id || undefined, tab, part } : opening(); };
const address = ({ at, id, tab, part }) => '#/' + [at, id, tab, part].filter((x) => x !== undefined && x !== null && x !== '').map(encodeURIComponent).join('/');
app.unoffer = () => { const was = app.offers; app.offers = null; if (was && app.told_ === was.text) app.tell(null); };
app.go = (next, { replace = false, fromHash = false } = {}) => {
  const was = app.route, full = SCREENS[next.at].route?.(next, app) ?? { ...next };
  if (full.instead) return app.go(full.instead, { replace: true });
  if (app.aside_ && app.aside_.at !== full.at) { app.aside_ = null; app.tell(null); }
  if (app.offers && ['fight', 'count', 'result'].includes(full.at) && full.id === app.offers.id) app.unoffer();
  if (!fromHash) history[replace || !was ? 'replaceState' : 'pushState'](null, '', address(full));
  app.unstay(false);
  Object.assign(app, { route: full, was });
  app.hint(null);
  const screen = SCREENS[full.at];
  if (was && was.at === full.at && was.id === full.id && screen.change) screen.change(app, full, was);
  else enter(screen, full, was);
  strip(app);
  document.title = [NAME, screen.title?.(app, full)].filter(Boolean).reverse().join(' · ');
  tidy();
  app.gone?.();
  app.wake();
};
// One step out: what is open first, then the screen
app.up = () => {
  if (app.staying) return app.unstay();
  const r = app.route, out_ = SCREENS[r.at].up?.(r, app);
  if (out_) return app.go(out_);
  if (r.at !== 'home' && r.at !== 'first') app.go({ at: 'home' });
};
addEventListener('popstate', () => { if (state.known) app.go(parse(), { fromHash: true }); });

function enter(screen, next, was) {
  const old = app.leaf;
  if (old && isQuiet()) old.remove(); else if (old) { old.classList.add('goes'); setTimeout(() => old.remove(), 220); }
  if (was) SCREENS[was.at].leave?.(app, next);
  if (was) app.whole(app.subject);
  const had = app.house;
  Object.assign(app, { house: null, subject: null, view: 'round', draw: null, tick: null, changed: null, onPart: null, onLive: null, onView: null, onPull: null, onKey: null, label: null, turns: null, over: null, turned: false });
  for (const why of ['below', 'cut', 'plan', 'part', 'gap']) app.attach(why, 0);
  glide.to(P, { flat: 0 }, 500);
  app.leaf = h('div', { className: `leaf ${next.at} ${was ? 'comes' : ''}` });
  $('sheet').append(app.leaf);
  watch.disconnect();
  try { screen.enter(app, next, was); } catch (e) {                  // never an empty sheet: say so, and how to go on
    console.error(e.stack ?? e);
    app.sheet({ lie: 'whole' }, 0);
    app.fill(h('div', { className: 'words few' }, h('h1', {}, 'This page did not open'), h('p', {}, 'Something in it went wrong. The workshop goes on.'), h('div', { className: 'buttons' }, h('button', { type: 'button', className: 'button first', onclick: () => location.reload() }, 'Open it again'), h('button', { type: 'button', className: 'button', onclick: () => { location.hash = '#/home'; location.reload(); } }, 'To the workshop'))));
  }
  windows(had);
  app.redraw(was ? 300 : 60);
}
// Built again in its place, because what it is about has changed. Nothing moves
app.again = () => { const r = app.route, calm = glide.calm, typing = document.activeElement?.matches?.('input, textarea') && document.activeElement.value; if (typing) return; Object.assign(app, { was: r }); glide.calm = true; anewQuietly(() => enter(SCREENS[r.at], r, r)); app.leaf.classList.remove('comes'); app.P.ink = 1; glide.stop(P, 'ink'); glide.calm = calm; app.wake(4); };
// The windows in the paper through which one sees the live house (screens/house.js). They open when a screen has the house on its sheet and
// close when the next one has not; when one flies into a room the paper goes aside and takes them with it
let flown = 0;
function windows(had) {
  const { house } = app, whole = ['whole', 'foot', 'top'].includes(app.lay.lie) || app.detached;
  for (const n of [app.leaf, $('edge')]) n.classList.toggle('flies', !!had && !house && !whole && !!app.alive);     // into a room: the words wait until the paper is there
  const kept = [app.leaf, $('edge')];
  clearTimeout(flown);
  flown = setTimeout(() => { for (const n of kept) n.classList.remove('flies'); }, 1800);                  // the words come in any case, however slow the picture is
  if (house) { if (had) P.shut = Math.min(P.shut, 600); else P.shut = app.was ? 420 * app.L.u : 0; app.windows = house; glide.to(P, { shut: 0 }, 520); }
  else if (had) glide.to(P, { shut: whole ? 420 * app.L.u : 0 }, whole ? 360 : 900, { done: () => { if (!app.house) { app.windows = null; app.wake(); } } });
}
app.redraw = (wait = 220) => { P.ink = 0; glide.to(P, { ink: 1 }, 1000, { ease: (k) => k, wait }); };
app.fill = (...children) => {
  const list = children.flat().filter(Boolean);
  list.forEach((c, n) => c.style.setProperty('--n', n));
  const over = list.filter((c) => c.classList.contains('over-room'));
  app.leaf.replaceChildren(h('div', { className: 'on-sheet' }, list.filter((c) => !over.includes(c))), ...over);
  watch.disconnect();
  const n = app.leaf.querySelector('.words');
  if (n) { watch.observe(n); n.addEventListener('scroll', () => app.wake()); }
};
// The same page once more: only what says something else now is put in the place of what stood there. → Map(new node → the old one that stayed)
app.refill = (deep, ...children) => {
  const list = children.flat().filter(Boolean), next = list.find((c) => c.classList.contains('words')), is = app.leaf.querySelector('.on-sheet > .words');
  if (!next || !is || is.className !== next.className) { app.fill(...children); return new Map(); }
  list.forEach((c, n) => c.style.setProperty('--n', n));
  const stayed = settle(is, next, deep), sheet = is.parentNode, over = list.filter((c) => c.classList.contains('over-room'));
  for (const c of [...sheet.children]) if (c !== is) c.remove();
  sheet.append(...list.filter((c) => c !== next && !over.includes(c)));
  for (const c of [...app.leaf.children]) if (c !== sheet) c.remove();
  app.leaf.append(...over);
  return stayed;
};
// Only when the sheet really has to end elsewhere: on a phone the height of the words follows the sheet, and asking again in every picture
// would start its way from the beginning again and again
const watch = new ResizeObserver(() => {
  if (app.lay.lie === 'none' || app.pulled !== null || app.holding) return;
  const goal = app.bounds();
  if (['left', 'top', 'right', 'foot'].every((k) => Math.abs(glide.end(P, k) - goal[k]) < 1.5)) return;
  place(app.was ? 240 : 0);
  if (app.lay.lie !== 'side') fitted();
});

// ---- the hint at the pointer, and what the server had to say

app.hint = (text, x, y) => {
  const n = $('hint');
  n.hidden = !text;
  if (!text) return;
  n.replaceChildren(...[text].flat().filter(Boolean).map((t, k) => h(k ? 'span' : 'b', {}, t)));
  n.style.left = `${Math.min(app.W - n.offsetWidth - 12, x + 16)}px`;
  n.style.top = `${Math.max(8, y - n.offsetHeight - 10)}px`;
};
// One sentence over the strip, for as long as it takes to read it. go: [words, act]
let quiet = 0;
app.tell = (text, { red = false, go = null, ms = 0 } = {}) => {
  const n = $('said');
  clearTimeout(quiet);
  app.told_ = text;
  if (!text) { n.hidden = true; return; }
  n.className = red ? 'red' : '';
  n.replaceChildren(h('p', {}, text), ...(go ? [h('button', { type: 'button', className: 'link', onclick: () => { n.hidden = true; go[1](); } }, go[0])] : []), h('button', { type: 'button', className: 'shut', 'aria-label': 'Put this away', onclick: () => { n.hidden = true; } }, '×'));
  n.hidden = false;
  quiet = setTimeout(() => { n.hidden = true; }, ms || Math.max(4500, text.length * 85));
};
hear('does', (m) => app.room?.does(m));
hear('oops', ({ say: text }) => app.tell(text, { red: true }));
hear('online', (online) => { $('lost').hidden = online; if (online) { app.tell(null); if (app.route) SCREENS[app.route.at]?.back_?.(app); } app.wake(); });

// ---- one picture after the other

// Between the press and the release of a button nothing is written anew: the button one lets go of has to be the one that was pressed
let pressed = false;
const waits = new Map(), calmly = (what, work) => { if (pressed) waits.set(what, work); else work(); };
const letGo = () => setTimeout(() => { pressed = false; const all = [...waits.values()]; waits.clear(); for (const work of all) work(); });
document.addEventListener('pointerdown', (e) => { pressed = !!e.target.closest?.('button, a, [role=slider]'); }, true);
for (const kind of ['pointerup', 'pointercancel']) document.addEventListener(kind, letGo, true);
addEventListener('blur', letGo);

let last = performance.now(), awake = 6, seconds = 0;
app.wake = (n = 3) => { awake = Math.max(awake, n); };
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), dt = Math.min(0.06, (now - last) / 1000), long = (now - last) / 1000;
  last = now;
  seconds += dt;
  let busy = glide.tick(now);
  for (const m of app.moves) m.step();
  const { room, paper, ink, L } = app;
  if (app.hand.coast(dt)) busy = true;
  if (app.detached && eye.tick(now)) busy = true;
  if (app.tick?.(dt, seconds)) busy = true;
  for (const m of Object.values(app.machines)) if (m.drawing.restless && m.drawing.tick(dt, glide.calm)) busy = true;
  if (busy) awake = Math.max(awake, 2);
  if (room.ready && !app.away) {
    const covered = app.detached ? P.left <= 0 && P.top <= 0 && P.foot >= L.room : !app.windows && P.left <= 0 && P.top <= 0 && P.foot >= L.room;
    room.asleep = !!paper && covered;
    if (long > 1) for (const r of room.live.residents) r.bench.step(Math.min(60, long) - 0.1, { seen: false });
    for (let left = Math.min(0.4, long), n = 0; left > 1e-3 && n < 4; left -= 0.1, n++) room.step(Math.min(0.1, left));          // on a slow computer the work on the bench still takes as long as it takes
    room.slips(long, app.H - Math.max(0, P.top));
    if (!room.asleep) { room.draw(); sound.listen(room.camera, room.inStore ? 'store' : state.options.limits?.arena?.place === 'yard' ? 'yard' : 'hall'); }
    makeRoom(now);
    if (!app.detached && !room.asleep) {
      const was = eye.now;
      eye.follow(room.now, room.end);
      if (Object.keys(was).some((k) => Math.abs(was[k] - eye.now[k]) > 1e-6)) awake = Math.max(awake, 2);
    }
    for (const f of Object.values(app.figs)) if (f.live && f.alpha > 0 && !app.detached) { const e = room.matrix(f.machine.id)?.elements; if (e && (!f.stood || e.some((x, k) => Math.abs(x - f.stood[k]) > 1e-6))) { f.stood = [...e]; awake = Math.max(awake, 2); } }
    if (!app.alive) { app.alive = true; mark('the room is live'); setTimeout(() => { $('live').classList.add('on'); }, 60); }
  } else if (room.ready) room.asleep = true;
  const holes = app.windows && paper && room.ready && !app.detached ? app.windows.holes() : [];
  if (holes.length && app.windows !== app.house) awake = Math.max(awake, 2);
  if (holes.length !== app.open_) { app.open_ = holes.length; awake = Math.max(awake, 4); }       // another room is there: its window is cut at once
  if (awake > 0) {
    awake--;
    if (paper) {
      Object.assign(paper.sheet, { left: P.left, top: P.top, right: P.right, foot: P.foot, floor: app.away ? app.H + 40 : L.room, bend: [P.bendL, P.bendT, P.bendF], scroll: P.scroll });
      Object.assign(paper, { holes, shut: P.shut });
      paper.figures = Object.values(app.figs).filter((f) => !f.hushed);              // hushed: the camera is so near that its lines would run through the words (finished.js)
      for (const f of paper.figures) if (f.live) f.flat = P.flat;
      paper.dirty = true;
      paper.render();
    }
    drape();
    ink.start();
    if (P.ink > 0 && !app.lay.with) app.draw?.(ink, P.ink);                      // nor does a line stay behind when the sheet stands aside
  }
}
// What is written on the sheet goes where the sheet goes: nothing of it hangs in the air over the room
function drape() {
  const { L, W } = app, side = app.lay.lie === 'side', leaf = app.leaf, edge = $('edge');
  if (leaf) {
    const rest = Math.max(app.rest(), L.narrow ? 0 : W - L.col - L.edge * 2), slide = side ? Math.max(0, (L.narrow ? P.top : P.left) - rest) : 0;
    leaf.style.setProperty('--slide', `${slide}px`);
    leaf.style.setProperty('--top', `${wordsAt(side && app.detached && L.narrow ? app.rest() : P.top)}px`);
    leaf.style.setProperty('--left', `${Math.max(0, P.left)}px`);
    const c = [Math.max(0, P.top), Math.max(0, W - P.right), Math.max(0, app.H - Math.min(L.room, P.foot)), Math.max(0, P.left)];
    if (leaf.firstChild) leaf.firstChild.style.clipPath = app.lay.lie === 'none' && !app.lay.with ? '' : `inset(${c.map((x) => `${x}px`).join(' ')})`;
  }
  if (!edge.hidden) edge.style.transform = L.narrow ? `translate(${W / 2}px, ${Math.max(1.6 * L.px, Math.min(L.room - 1.6 * L.px, P.top))}px)` : `translate(${Math.max(1.6 * L.px, Math.min(W - 1.6 * L.px, P.left))}px, ${Math.min(L.room * 0.5, P.foot - 4 * L.px)}px)`;
  if (!edge.hidden) { edge.style.setProperty('--tall', `${Math.min(L.room, P.foot)}px`); edge.style.setProperty('--up', `${-Math.min(L.room * 0.5, P.foot - 4 * L.px)}px`); }
}

function resize() {
  const W = (app.W = innerWidth), H = (app.H = innerHeight), L = (app.L = layoutOf(W, H, Math.min(devicePixelRatio || 1, 2)));
  const root = document.documentElement;
  root.style.fontSize = `${L.px}px`;
  for (const [k, v] of [['--edge', L.edge], ['--strip', L.strip], ['--status', L.status], ['--col', L.col], ['--room', L.room]]) root.style.setProperty(k, `${v}px`);
  root.classList.toggle('narrow', L.narrow);
  root.classList.toggle('short', L.short);
  eye.resize(W, H);
  app.room.resize(W, H);
  app.paper?.resize(W, H, L.dpr);
  app.ink.resize(W, H, L.dpr, L.u);
  if (app.route) {                                                    // built again for this shape, without any movement
    const r = app.route, calm = glide.calm;
    app.leaf?.remove();
    SCREENS[r.at].leave?.(app, r);
    Object.assign(app, { route: null, was: null, leaf: null });
    glide.calm = true;
    app.go(r, { fromHash: true });
    glide.tick(performance.now() + 10);
    glide.calm = calm;
  }
  app.wake(8);
}

const mark = (what) => { app.times[what] ??= Math.round(performance.now()); };
const rest = () => new Promise((go) => requestAnimationFrame(() => setTimeout(go, 0)));
app.start = async (screens) => {
  SCREENS = screens;
  app.SCREENS = screens;
  app.settle();
  for (const id of ['live', 'paper']) mend($(id));
  app.room = new Room($('live'));
  app.ink = new Ink($('ink'));
  app.hand = hand(app, $('ink'), $('edge'));
  net.connect();
  // First the strip and the words. That is the first picture, and it needs to know who is here
  const known = new Promise((ok) => { if (state.known) ok(); else { const off = on(() => { if (state.known) { off(); ok(); } }); } });
  await Promise.all([known, Promise.race([document.fonts.load('400 16px "National Park"').catch(() => 0), new Promise((ok) => setTimeout(ok, 250))])]);
  mark('the server has answered');
  resize();
  addEventListener('resize', resize);
  app.go(parse(), { fromHash: true, replace: true });
  requestAnimationFrame(frame);
  document.body.classList.add('there');
  mark('first picture');
  const inYard = () => state.options.limits?.arena?.place === 'yard';
  if (!new URLSearchParams(location.search).has('noroom')) awaited(inYard);
  await rest();
  app.paper = new Paper($('paper'), eye, app);                        // then the paper and the drawing that is asked for
  app.paper.resize(app.W, app.H, app.L.dpr);
  mark('paper');
  app.ready = true;
  document.body.classList.add('paper');
  app.hello?.();
  app.wake(8);
  sound.load();
  setInterval(() => { calmly('strip', () => strip(app)); for (const a of state.agents) planned(a.id); }, 1000);
  on(() => app.waiting?.());
  on(() => calmly('state', () => { strip(app); if (app.agentOf(app.subject) === null && app.route?.at === 'bench') app.go({ at: 'home' }, { replace: true }); else app.changed?.(); app.wake(); }));
  await rest();
  // the house itself, once there is somebody whose room there is to see. Without anybody it comes too, but nobody waits for it
  app.room.on('arrived', () => calmly('arrived', () => app.changed?.()));
  if (new URLSearchParams(location.search).has('noroom')) return;
  // Large machines: the house opens and one stands in the yard (hall.js). Then the camera goes to where it belongs there, and back again later.
  // While nobody is here nobody builds out there either, and the house stays as it is. But whoever chooses large machines on the page of the match
  // sees it open there and then, and until they are back on the first page, where the workshop is drawn, it is open
  const outside = inYard, large = () => outside() && (app.here().length > 0 || chosen);
  let chosen = false, before = outside();
  const chooses = () => { const now = outside(), at = app.route?.at; if (now && !before && at === 'match') chosen = true; if (!now || at === 'first') chosen = false; before = now; };
  app.room.large = large();
  const MAKING = 'The yard is being made ready.';
  app.room.changed = (what) => {
    if (what === 'making') return app.route?.at === 'first' || !app.alive ? null : app.tell(MAKING, { ms: 60e3 });       // before the first picture awaited() says it
    if (what === 'waits') return app.standAside();                       // the note stays until the walls move, and says so when the sheet goes aside
    if (app.told_ === MAKING) app.tell(null);
    if (what === 'open') setTimeout(app.comeBack, 1200);
    if (what !== 'opens' && app.placed?.route === app.route && !app.detached) app.reshow(1400); calmly('room', () => app.changed?.(what !== 'opens')); app.wake(8);
  };
  app.room.failed = () => app.tell('The yard can’t be drawn on this computer. Everything else works.', { red: true, ms: 9000 });
  const opens = () => { chooses(); if (app.room.large !== large()) { if (!large() && app.told_ === MAKING) app.tell(null); app.room.yard(large()); } };
  on(opens); app.gone = opens;
  await app.room.load(net, { simple: app.settings.picture === 'low' }).catch((e) => { console.error(e.stack ?? e); app.tell('The rooms can’t be drawn on this computer. Everything else works.', { red: true, ms: 9000 }); });
  if (!app.room.ready) return void (app.roomless = true);
  mark('the rooms are there');
  app.hand.join();
  app.attach('room');
};
// Until the first picture of the rooms a page that looks into them has only paper there: then it says so
function awaited(outside) {
  const LONG = 40, STEP = 0.2, words = h('p', {}), node = h('div', { id: 'opens', role: 'status', hidden: true }, words, h('i', {}));
  document.body.append(node);
  const look = () => {
    if (app.alive || app.roomless) { clearInterval(again); node.remove(); return; }
    const { L, W } = app, side = app.lay.lie === 'side';
    node.hidden = !side && app.route?.at !== 'home';
    node.style.left = `${L.narrow || !side ? W / 2 : (W - L.col) / 2}px`;
    if (!document.hidden) seen += STEP;                                    // a page behind others draws nothing, and that is no fault
    if (seen < LONG) words.textContent = outside() ? 'The yard is opening' : 'The workshop is opening';
    else if (!node.late) { node.late = true; words.textContent = 'The rooms take longer than usual. '; words.append(h('button', { type: 'button', className: 'link', onclick: () => location.reload() }, 'Open the page again')); }
  };
  let seen = 0;
  const again = setInterval(look, STEP * 1000);
  look();
}
// What is designed but not on the bench yet: hands need a while
const planned = (id) => {
  const b = benches[id], now = app.room.ready && b?.model ? app.room.missing(id) : [];
  if (!b || now.join() === b.planned.join()) return;
  b.planned = now;
  const key = `bench/${id}`;
  if (app.subject === key && app.figs[key]?.alpha > 0) app.robot(key, app.dressed?.[key]);
  app.changed?.();
};
// Everything a screen wants to do with a drawing waits for the paper: app.when(() => …)
app.when = (work) => { if (app.ready) work(); else { const before = app.hello, r = app.route; app.hello = () => { before?.(); if (app.route === r || !r) work(); }; } };

// ---- what was chosen in Settings, kept on this computer

app.settings = { sound: 'on', volume: 0.7, picture: 'auto', motion: 'auto' };
try { Object.assign(app.settings, JSON.parse(localStorage.getItem('kerf.settings') ?? '{}')); } catch { /* a private window keeps nothing */ }
app.keep = (more = {}) => { Object.assign(app.settings, more); try { localStorage.setItem('kerf.settings', JSON.stringify(app.settings)); } catch { /* then it lasts as long as the page */ } app.settle(); app.onSettings?.(); };
app.mute = () => { app.keep({ sound: app.settings.sound === 'off' ? 'on' : 'off' }); app.tell(app.settings.sound === 'off' ? 'Sound off' : 'Sound on', { ms: 1200 }); };
app.settle = () => {
  const { motion, picture, sound: on_, volume } = app.settings;
  sound.settle({ sound: on_, volume });
  glide.calm = motion === 'less' || (motion === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.documentElement.classList.toggle('calm', glide.calm);
  if (app.room && app.room.plain !== (picture === 'low')) app.room.simple = picture === 'low';
};
