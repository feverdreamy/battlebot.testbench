// What the tests showed. In the column the results; between the live room and them, on the paper, the robot as it was in that test does it
// again from the film the simulation has made: how its parts turned, where it drove to, how it lay. Under it runs the curve that was measured,
// and the point on it is the moment one sees. A test without a film (after a restart of the game nobody has it any more) shows its numbers.
import '../css/tests.css';
import { Machine } from '../system/paper.js';
import { facts, h, link, note, pencil, slider } from '../system/pieces.js';
import { Replay, gist, resultOf, whys } from '../system/replay.js';
import { film } from '../system/data.js';
import { ago } from '../system/words.js';
import { numeral } from './numeral.js';
import { placeOf } from './places.js';
import { untested } from './bench.js';

const PACE = { hit: 0.4, drive: 0.6 };                             // some things are over too soon to follow; it is said beside the curve
const at_ = (t) => (t.running ? 'now' : String(t.at));

// The robot of a film. A hose or a wire that leads to something that moves is left out: how it lay in that moment is not on the film
function filmed(key, model) {
  const m = new Machine(key, model), d = m.drawing, moves = (id) => { const l = model.links[model.items.find((i) => i.id === id)?.link ?? 0]; return l && l !== model.links[0] && !l.wheel; };
  for (const w of model.wires ?? []) if (moves(w.from) || moves(w.to)) { const k = d.index.get(`wire/${w.id}`); if (k !== undefined) d.goal[k].alpha = 0; }
  d.settle();
  d.drawn = 1;
  return m;
}

export const tests = {
  open: (app, c) => (tests.list(c).length ? 0.36 : null),
  phone: (app, c) => (tests.list(c).length ? { open: 0.24, words: 0.44 } : { open: null }),
  foot: (app, c) => (tests.list(c).length ? 'full' : 'words'),
  pick: false,
  // the one that runs at this moment first, then the last one, and so on
  list: ({ more }) => [...(more.testing ? [{ ...more.testing, running: true, numbers: {}, ok: true }] : []), ...more.tests],
  chosen(c) { const list = this.list(c); if (this.of !== c.agent.id) Object.assign(this, { of: c.agent.id, at: null, t: 0, plays: false }); return list.find((t) => at_(t) === this.at) ?? list[0] ?? null; },
  key(app, c) { return this.list(c).map((t) => at_(t)).join() + (c.agent.robot?.rev ?? ''); },

  // The robot and its owner stand whole in the live part; what is tested is drawn anew on the paper
  show(app, c) { app.show(`bench/${c.seat}`, { key: c.key, owner: true, el: 19, fill: 0.86, free: 'live' }); },
  dress(app, c) {
    const t = this.chosen(c);
    app.robot(c.key, { hot: !t || t.ok ? [] : whys(t, c.model)?.flatMap((w) => w.ids) ?? placeOf(c.model, gist(t))?.ids ?? [] });
    this.stage(app, c);
  },
  // The drawing over the curve: a robot of its own, because it was another one when it was tested
  stage(app, c) {
    const t = this.chosen(c), node = app.leaf.querySelector('.film');
    this.replay = null;
    this.put = null;
    this.alone = app.detached;                                         // without the rooms there is only one sheet, and only the robot of the test stands on it
    app.aside(...(this.alone && t?.film && node ? [] : [c.key]));
    if (!t?.film || !node) return;
    const f = film(t.film), key = `film/${t.film}`, replay = (this.replay = new Replay(f, { held: t.what === 'power' }));
    const ready = () => {
      if (this.replay !== replay || !node.isConnected) return;
      if (!replay.robot) return f.ended ? this.gone?.() : setTimeout(ready, 200);
      const m = (app.machines[key] ??= filmed(key, replay.robot));
      const view = { az: 38, el: 22, flat: 0 }, fig = app.put(key, m, node, view);
      this.put = { fig, m, key };
      if (!this.plays && !replay.long) setTimeout(ready, 200);
      replay.pose(app, fig, this.t);
      this.begun?.();
      app.wake(4);
    };
    app.when(ready);
  },

  words(app, c) {
    const list = this.list(c), L = app.L, t = this.chosen(c);
    if (!t) return [note(untested(c.agent, c.more))];
    const r = resultOf(t, c.model), value = h('div', { className: 'result' });
    const other = (x) => x.robot && c.agent.robot?.name && x.robot !== c.agent.robot.name;          // a test of the robot that stood here before
    value.append(...[
      t.running ? h('p', { className: 'does-now' }, `${t.title}. ${c.agent.name} runs it at this moment.`)
        : r.big && numeral(String(r.big[0]), r.big[1], r.small || String(r.big[0]).length > 7 ? 2 : L.short || L.narrow ? 2.8 : 3.4, { fresh: !c.quiet }),
      !t.running && other(t) && note(`That was ${t.robot}, the robot before this one.`),
      !t.running && r.about && note(r.about),
      !t.running && (t.ok === false ? pencil((whys(t, c.model) ?? [{ say: gist(t) }]).slice(0, 5).map(({ say }) => ({ say }))) : !r.big && h('p', { className: 'does-now' }, gist(t))),
      r.facts?.some(Boolean) && facts(r.facts.filter(Boolean)), !t.running && this.report(t),
    ].filter(Boolean));
    const rows = h('div', { className: 'rows' }, list.map((x) => { const q = resultOf(x, c.model); return h('button', { type: 'button', className: `row ${x === t ? 'on' : ''}`, 'aria-pressed': String(x === t), onclick: () => this.take(app, c, x) },
      h('span', { className: 'what' }, x.title, h('small', {}, x.running ? 'now' : `${other(x) ? `${x.robot}, ` : ''}${ago(x.at)}`, x.ok === false && h('b', {}, ', not good'))), x === t || x.running || !q.big ? null : h('span', { className: 'much' }, `${q.big[0]} ${q.big[1]}`.trim().replace(/^[A-Z ]+$/, (w) => w.toLowerCase()))); }));
    this.curve = L.narrow && (t.film || r.own) ? h('div', { className: 'curve' }) : null;
    return L.narrow ? [value, this.curve, this.curve && this.player(app, c, t), rows] : [value, rows];
  },
  take(app, c, t) { Object.assign(this, { at: at_(t), t: 0, plays: false }); app.SCREENS.bench.open(app, c.r, c.r, true); app.redraw(60); },
  // The whole of it, as the agent got it
  report(t) {
    if (!t.text) return null;
    const node = h('div', { className: 'report' }), show = (open) => { this.full = open; node.replaceChildren(link(open ? 'Put the report away' : 'The report as the agent got it', () => show(!open)), ...(open ? [h('pre', {}, t.text)] : [])); };
    show(this.full);
    return node;
  },
  // Between the room and the words: a place for the robot, and under the curve the way to see it
  beside(app, c) {
    this.laid = app.detached;
    const { L, W } = app, t = this.chosen(c), x0 = (app.detached ? 0 : W * 0.36) + L.edge * 1.2, wide = W - L.col - L.edge * 3.4 - x0;
    if (!t) return null;
    if (L.narrow) return t.film ? h('div', { className: 'film', style: `left:${L.edge}px;top:${L.room * 0.25}px;width:${W - L.edge * 2}px;height:${L.room * 0.18}px` }) : null;
    const node = h('div', { className: 'beside' }, h('div', { className: 'film', style: `left:${x0}px;top:${L.edge * 1.6}px;width:${wide}px;height:${L.room * 0.5}px` }));
    const play = this.player(app, c, t);
    if (play) { play.style.cssText = `left:${x0}px;top:${L.room - L.edge - 2.1 * L.px}px`; node.append(play); }
    return node;
  },
  player(app, c, t) {
    if (!t.film) return null;
    const line = slider('Moment of the test', 0, (k) => { this.plays = false; this.t = k * (this.replay?.long ?? 0); show(); app.wake(); }, { step: 0.02 }), act = link('Watch the test', () => { if (this.replay && this.t >= this.replay.long - 0.05) this.t = 0; this.plays = !this.plays; show(); app.wake(); });
    const slow = h('span', { className: 'note' }), node = h('div', { className: 'play' }, act, line, slow), show = () => { act.textContent = this.plays ? 'Stop' : 'Watch the test'; line.set((this.t ?? 0) / Math.max(0.01, this.replay?.long ?? 1)); };
    node.hidden = true;
    slow.textContent = PACE[t.what] ? `${Math.round(1 / PACE[t.what] * 10) / 10} times slower` : '';
    this.begun = () => { node.hidden = false; show(); };
    this.gone = () => { node.replaceWith(note('Nobody has the film of this test any more.')); };
    this.shown = show;
    return node;
  },
  tick(app, c) {
    return (dt) => {
      if (this.laid !== app.detached) { this.laid = app.detached; app.SCREENS.bench.open(app, c.r, c.r, true); return true; }       // the rooms have come, or one has come from the plan of the wires: the sheet makes room for them
      const { replay, put } = this;
      if (!replay || !put) return false;
      const t = this.chosen(c);
      if (this.plays) {
        this.t += dt * (PACE[t.what] ?? 1);
        if (this.t >= replay.long) { this.t = replay.long; if (replay.film.ended) this.plays = false; }
        this.shown?.();
      } else if (this.t === this.was && replay.long === this.had) return false;
      this.was = this.t;
      this.had = replay.long;
      this.stood = replay.pose(app, put.fig, this.t);
      app.wake();
      return this.plays;
    };
  },
  stop(app) { this.replay = null; this.put = null; this.plays = false; app.aside(); },

  draw(app, c) {
    return (ink, k) => {
      const t = this.chosen(c);
      if (!t) return;
      const r = resultOf(t, c.model), u = ink.u, { W, L } = app, q = Math.min(1, k * 1.2), rec = this.curve?.getBoundingClientRect(), [kind, on, unit] = r.curve, replay = this.replay;
      const line = replay?.long > 0.15 ? replay.curve(kind, on) : r.own?.length > 2 ? { points: r.own, long: r.own.at(-1)[0], top: Math.max(...r.own.map((p) => p[1])) } : null;
      if (L.narrow ? !rec : app.P.left > W * 0.5) return;
      if (!line || line.top < 1e-5) return;
      const x0 = rec ? rec.left + 2 : Math.max(0, app.P.left) + L.edge * 1.2, x1 = rec ? rec.right - 2 : W - L.col - L.edge * 3.4, y1 = rec ? rec.bottom - 42 * u : L.room - 104 * u, y0 = rec ? rec.top + 26 * u : L.room * 0.7, size = L.narrow ? 13 : 16;
      if (x1 - x0 < 120 * u) return;
      const X = (s) => x0 + (s / line.long) * (x1 - x0), Y = (v) => y1 - (v / line.top) * (y1 - y0), now = replay && this.put ? this.t : null;
      const value = (s) => { const p = line.points, i = Math.max(1, p.findIndex((x) => x[0] >= s)), a = p[i - 1], b = p[i] ?? a; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (s - a[0]) / Math.max(1e-6, b[0] - a[0]))); };
      const said = (v) => `${line.top >= 100 ? Math.round(v).toLocaleString('en-US') : (Math.round(v * 10) / 10).toFixed(1)}${unit.startsWith('°') ? '' : ' '}${unit}`;
      const work = () => {
        ink.colour(0.2);
        for (let x = x0 + 5 * u; x < X(now ?? line.long) && k > 0.6; x += 7 * u) { const v = value(((x - x0) / (x1 - x0)) * line.long); if (v > line.top * 0.02) ink.line(x, y1, x, Y(v) + 3 * u, { w: 1 }); }
        ink.colour(0.6).line(x0, y1, x1, y1, { k: q });
        const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30, 60].find((s) => line.long / s <= (L.narrow ? 4 : 8)) ?? 60;
        for (let s = 0; s <= line.long + 1e-6; s += step) { ink.colour(0.6).line(X(s), y1, X(s), y1 + 6 * u); ink.colour(0.9).words(`${Math.round(s * 100) / 100}${s + step > line.long ? ' s' : ''}`, X(s), y1 + 25 * u, { size, align: s ? 0.5 : 0 }); }
        for (const s of replay?.ends ?? []) ink.colour(0.4).line(X(s), y1, X(s), y0 - 6 * u, { dash: [5, 6] });                // a new try begins
        ink.colour(1).path(line.points.map(([s, v]) => [X(s), Y(v)]), { w: 2.8, k: q });
        const top = line.points.reduce((a, p) => (p[1] > a[1] ? p : a));
        if (now === null || (!this.plays && now === 0)) { if (k > 0.9 && !(r.peak > top[1])) ink.colour(1).words(said(top[1]), Math.max(x0 + 40 * u, Math.min(x1 - 50 * u, X(top[0]))), Y(top[1]) - 12 * u, { size: L.narrow ? 15 : 19, align: 0.5 }); return; }
        if (k < 0.95) return;
        const v = value(now), x = X(now), y = Y(v);
        ink.colour(0.5).line(x, y1, x, y, { w: 1 });
        ink.colour(1).dot(x, y, 6.5);
        ink.words(said(v), x0, y0 - 16 * u, { size: L.narrow ? 17 : 28 });
      };
      if (rec) { const g = ink.g, w = app.leaf.querySelector('.words').getBoundingClientRect(); g.save(); g.beginPath(); g.rect(w.left, w.top, w.width, L.room - w.top); g.clip(); work(); g.restore(); } else ink.onPaper(app.paper.sheet, work);
      if (this.put && this.stood && !L.narrow && t.what !== 'power' && t.what !== 'weapon') this.floor(app, ink, k);
    };
  },
  // Lines on the floor go by under it: that is how one sees that it drives
  floor(app, ink, k) {
    const { fig } = this.put, see = app.paper.seer({ ...fig, pose: null }), m = fig.machine, size = m.box.getSize(m.middle.clone()), far = Math.max(size.x, size.y) * 0.7, step = far > 1500 ? 500 : far > 500 ? 250 : 100, { x, y } = this.stood, mid = m.middle;
    const words = app.leaf.querySelector('.words')?.getBoundingClientRect(), { sheet } = app.paper;                        // the floor ends before the words: no line goes through a number
    ink.onPaper({ ...sheet, right: Math.min(sheet.right, words ? words.left - 14 * ink.u : Infinity) }, () => {
      ink.colour(0.22);
      for (const [a, at] of [[0, x * 1000], [1, y * 1000]]) for (let n = Math.ceil((at - far) / step); n * step < at + far; n++) {
        const q = n * step - at, p = (v, w) => see(a ? [mid.x + w, mid.y + v, 0] : [mid.x + v, mid.y + w, 0]), side = Math.sqrt(Math.max(0, far * far - q * q));
        ink.line(...p(q, -side).slice(0, 2), ...p(q, side).slice(0, 2), { w: 1, k });          // the third is how deep it lies
      }
    });
  },
};
