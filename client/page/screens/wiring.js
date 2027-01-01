// The plan of the wires and hoses. The parts that are joined by them leave the robot and go to their places; each wire leaves the way it really
// runs and settles into straight lines. A line is as thick as its copper. A number stands only where it was measured: at the battery and at the
// motors. While a test is run again, and only then, dashes run along the wires that carried current in it, as fast as there was much of it
import '../css/wiring.css';
import { Vector3 } from 'three';
import { film } from '../system/data.js';
import { h, note, pencil } from '../system/pieces.js';
import { along } from '../system/ink.js';
import { Replay } from '../system/replay.js';
import { boundsOf } from '../system/stage.js';
import { ago, copper, count, itemOf, nameOf, planOf, wiresOf } from '../system/words.js';
import { numeral } from './numeral.js';

// px of the pen at 1600 x 900 for this much copper, or this much hose
const thick = (w) => (w.hose ? 4.4 : w.signal ? 1.1 : Math.max(1.5, Math.min(8, 0.9 + 0.95 * Math.sqrt(copper(w.awg)))));
// What each wire carries: the current of the motors as it was measured, and further up its share of what came out of the battery
export function flow(wires, model, gauge) {
  const out = new Map(), motors = Object.entries(gauge.motors ?? {}).filter(([, m]) => m[0] > 0.05), sum = motors.reduce((s, [, m]) => s + m[0], 0), share = sum > 0 ? Math.min(1, gauge.amps / sum) : 0;
  const into = (id) => wires.filter((w) => !w.signal && !w.hose && (w.to === id || (w.from === id && itemOf(model, w.to)?.kind === 'esc')));
  const up = (part, a, seen) => {
    const list = into(part).filter((w) => !seen.has(w.id));
    for (const w of list) { seen.add(w.id); out.set(w.id, (out.get(w.id) ?? 0) + a / list.length); up(w.to === part ? w.from : w.to, a / list.length, seen); }
  };
  for (const [id, [a]] of motors) {
    const leads = into(id), seen = new Set(leads.map((w) => w.id)), from = new Set();
    for (const w of leads) { out.set(w.id, a); from.add(w.to === id ? w.from : w.to); }
    for (const f of from) up(f, (a * share) / from.size, seen);
  }
  return out;
}
const volts = (v) => `${v < 20 ? v.toFixed(1) : Math.round(v)} V`;                 // of 13.0 V half a volt is a lot
// What the last test of all the electrics has measured: { all: A out of the battery, wires: { id: A } }
function measured(more, model) {
  const t = more.tests.find((x) => x.what === 'power' && x.numbers?.together), all = t?.numbers.together;
  if (!all) return null;
  const wires = Object.fromEntries((all.wires ?? []).map((w) => [w.id, w.amps])), battery = wiresOf(model).filter((w) => !w.signal && !w.hose && itemOf(model, w.from)?.kind === 'battery');
  if (battery.length === 1) wires[battery[0].id] = all.peakAmps;
  return { t, all: all.peakAmps, low: all.lowVolts, volts: t.numbers.packVolts, wires };
}

export const wiring = {
  open: (app, c) => (c.model?.wires?.length ? 0 : null),
  phone: { open: 0, words: 0.62 },
  foot: 'full',
  pick: false,
  flat: 1,
  turns: {},
  detach: true,
  key: (app, { more, agent }) => `${agent.robot?.rev}|${more.problems.filter((p) => p.wire).map((p) => p.say).join()}|${more.tests.map((t) => t.at).join()}`,
  // the free part of the sheet, beside the words
  room(app) {
    const { W, L } = app, u = L.u;
    return L.narrow ? { x0: 46 * u, x1: W - 104 * u, y0: 46 * u, y1: L.room * 0.55 } : { x0: L.edge + (L.short ? 78 : 112) * u, x1: W - L.col - L.edge * 2 - 222 * u, y0: L.edge + 52 * u, y1: L.room - L.edge - 40 * u };
  },
  show(app, c) {
    const { x0, x1, y0, y1 } = this.room(app), k = app.L.narrow ? 0.2 : 0.16;
    app.show(`bench/${c.seat}`, { key: c.key, free: { left: x0 + (x1 - x0) * k, right: x1 - (x1 - x0) * k, top: y0 + (y1 - y0) * k, bottom: y1 - (y1 - y0) * k }, el: 32, flat: 1 });
  },
  dress(app, c) { app.robot(c.key); this.scatter(app, c); },
  // Each part is moved on the plane of the sheet, so that it is seen at its place in the plan. Small ones are drawn a little larger than
  // they are beside the battery, or one could not tell what they are
  scatter(app, { key, m, model }) {
    const plan = (this.plan = planOf(model)), d = m.drawing, r = this.room(app), n = app.eye.end, see = app.eye.seer(n, 1), s = app.eye.solve(n), M = app.matrixOf(key);
    const back = M.clone().invert(), p = new Vector3(), step = s.dist / s.f * 1000, u = app.L.u, narrow = app.L.narrow;
    const right = s.right.clone().transformDirection(back), up = s.up.clone().transformDirection(back);
    const most = Math.min(narrow ? 40 * u : 92 * u, ((r.y1 - r.y0) / plan.rows) * 0.62), wide = Math.min((narrow ? 56 : 132) * u, ((r.x1 - r.x0) / Math.max(1, plan.cols - 1)) * 0.42);
    d.ids.forEach((part, k) => {
      const g = d.goal[k], at = plan.at[part];
      if (!at) return Object.assign(g, { alpha: 0, away: [0, 0, 0] });
      const box = d.boxes[k], c8 = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => see(p.set(q & 1 ? box.max.x : box.min.x, q & 2 ? box.max.y : box.min.y, q & 4 ? box.max.z : box.min.z).applyMatrix4(M)));
      const w = Math.max(...c8.map((q) => q[0])) - Math.min(...c8.map((q) => q[0])), high = Math.max(...c8.map((q) => q[1])) - Math.min(...c8.map((q) => q[1]));
      const size = Math.min(most / high, wide / w, Math.max(1, ((narrow ? 24 : 62) * u) / Math.max(w, high)));
      const q = see(p.copy(d.middles[k]).applyMatrix4(M)), dx = r.x0 + at[0] * (r.x1 - r.x0) - q[0], dy = r.y0 + at[1] * (r.y1 - r.y0) - q[1];
      Object.assign(g, { alpha: 1, fill: 0.1, dash: 0, size, away: right.clone().multiplyScalar(dx * step).addScaledVector(up, -dy * step).toArray() });
    });
    d.restless = true;
    app.wake();
  },
  // Where a part is seen now, with the size it is drawn in
  seen(app, id, m, part) {
    const b = boundsOf(app, id, [part]), s = m.drawing.now[m.drawing.index.get(part)]?.size ?? 1, x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, w = ((b.x1 - b.x0) / 2) * s, high = ((b.y1 - b.y0) / 2) * s;
    return { x0: x - w, x1: x + w, y0: y - high, y1: y + high, x, y };
  },


  words(app, c) {
    const { model, more, agent } = c, bad = more.problems.filter((p) => p.wire), L = app.L, list = wiresOf(model), hoses = list.filter((w) => w.hose).length, wires = list.length - hoses, from = measured(more, model);
    if (!c.quiet) Object.assign(this, { run: null, hot: null });
    if (!list.length) return [note(`${agent.name} has not wired anything yet.`)];
    const rem = L.short || L.narrow ? 2.8 : 3.4, runs = more.tests.filter((t) => t.film && ['power', 'weapon', 'drive', 'hit', 'spar'].includes(t.what)).slice(0, 5), big = from || runs.length ? numeral(String(from?.all ?? 0), 'A', rem, { fresh: !c.quiet && !!from }) : null, under = h('p', { className: 'note' }), rows = h('div', { className: 'rows' });
    this.say = () => {
      const r = this.run;
      if (big) { big.hidden = !r && !from; big.set(String(Math.round(r ? r.now : from?.all ?? 0))); }
      under.textContent = r ? 'out of the battery at this moment' : from ? `out of the battery with everything at full power${Number.isFinite(from.low) ? `, and its ${volts(from.volts)} go down to ${volts(from.low)}` : ''}` : `Nobody has run everything at full power at once yet. The test of all the electrics does that.${runs.length ? ' What flowed in the other tests can be seen here.' : ''}`;
      for (const b of rows.children) { const on = r?.t === b.test; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.lastChild.textContent = on ? 'stop' : 'run it'; }
    };
    // the tests that are on film can be run again here: that is when the current moves
    rows.append(...runs.map((t) => Object.assign(h('button', { type: 'button', className: 'row', onclick: () => {
      this.run = this.run?.t === t ? null : { t, replay: new Replay(film(t.film)), at: 0, now: 0, far: 0, flow: new Map() };
      this.say();
      app.wake();
    } }, h('span', { className: 'what' }, t.title, h('small', {}, ago(t.at))), h('span', { className: 'much' })), { test: t })));
    this.say();
    return [
      h('div', { className: 'load' }, big, under), h('p', {}, `${count(wires, 'wire')}${hoses ? ` and ${count(hoses, 'hose').toLowerCase()}` : ''}. The thicker a line, the more copper is in it.`),
      bad.length > 0 && pencil(bad.map((p) => ({ say: p.say, point: (on) => { this.hot = on ? p.wire : null; app.wake(); } })), null),
      runs.length > 0 && h('div', { className: 'again' }, h('h2', {}, 'Watch the current in a test'), rows),
    ];
  },
  tick(app, c) {
    const list = wiresOf(c.model);
    return (dt) => {
      const r = this.run;
      if (!r) return false;
      if (r.replay.film.failed || (r.replay.film.ended && r.at >= r.replay.long)) { this.run = null; this.say(); app.wake(); if (r.replay.film.failed) app.tell('Nobody has the film of this test any more.', { red: true }); return false; }
      if (r.replay.long <= r.at) return true;                        // it is still coming
      r.at += dt;
      r.far += dt;
      const g = r.replay.gauge(r.at);
      if (g) { r.flow = flow(list, c.model, g); r.motors = g.motors ?? {}; if (Math.abs(g.amps - r.now) > 0.4) { r.now = g.amps; this.say(); } }
      return true;
    };
  },
  stop() { this.run = null; this.hot = null; },

  draw: (app, { key, m, model, more }) => (ink, k) => {
    const plan = wiring.plan;
    if (!plan || !app.figs[key]) return;
    const u = ink.u, area = wiring.room(app), f = app.figs[key], see = app.paper.seer(f), t = Math.min(1, k * 1.15), e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2, run = wiring.run, narrow = app.L.narrow, dense = plan.rows > 8;
    const late = new Set(more.planned), half = {}, list = wiresOf(model), size = narrow ? 13 : dense ? 14 : 16, from = measured(more, model)?.wires ?? {};
    for (const part of Object.keys(plan.at)) half[part] = wiring.seen(app, key, m, part);
    // the lanes: what leaves the same side of the same thing lies beside each other, in the order of where it goes
    const sides = new Map(), side = (id, right) => { const n = `${id}${right ? '>' : '<'}`; if (!sides.has(n)) sides.set(n, []); return sides.get(n); }, ends = [];
    for (const w of list) {
      const A = half[w.from], B = half[w.to];
      if (!A || !B) continue;
      const xa = plan.at[w.from][0], xb = plan.at[w.to][0], turned = xa > xb, [a, b] = turned ? [w.to, w.from] : [w.from, w.to], same = Math.abs(xa - xb) < 0.01, one = { w, a, b, same };
      side(a, true).push(one);
      side(b, same).push(one);
      ends.push(one);
    }
    for (const [n, all] of sides) { const id = n.slice(0, -1); all.sort((p, q) => half[p.a === id ? p.b : p.a].y - half[q.a === id ? q.b : q.a].y); }
    const lane = (id, right, one) => { const all = side(id, right), b = half[id]; return b.y + (all.indexOf(one) - (all.length - 1) / 2) * Math.min(9 * u, (Math.max(b.y1 - b.y0, 22 * u) * 0.9) / all.length); };
    // In the last column the names stand beside the things; when things of that column are joined to each other, under them, and the lines beside both
    const last = Math.max(...Object.values(plan.at).map((p) => p[0])), under = ends.some((x) => x.same && plan.at[x.a][0] === last), long = (id) => nameOf(itemOf(model, id)).length * size * 0.27 * u, beside = (id) => (under && plan.at[id][0] === last ? half[id].x + long(id) + 6 * u : 0);
    // What lies on the sheet already: the things and their names. A line that has a choice goes round them
    const things = Object.entries(plan.at).map(([id, [x, y]]) => { const mx = area.x0 + x * (area.x1 - area.x0), my = area.y0 + y * (area.y1 - area.y0), l = x === last && !under ? 0 : long(id); return [[mx - 34 * u, mx + 34 * u, my - 26 * u, my + 26 * u, id], [mx - l, mx + l, my + 26 * u, my + 50 * u, id]]; }).flat();
    const hits = (xa, ya, xm, yb, xb, a, b) => things.reduce((n, [x0, x1, y0, y1, id]) => n + (id === a || id === b ? 0 : (ya > y0 && ya < y1 && xa < x1 && xm > x0) + (yb > y0 && yb < y1 && xm < x1 && xb > x0) + (xm > x0 && xm < x1 && Math.min(ya, yb) < y1 && Math.max(ya, yb) > y0)), 0);
    const bend = (xa, ya, yb, xb, k0, a, b) => {
      let best = null;
      for (const k1 of [k0, k0 - 0.09, k0 + 0.09, k0 - 0.18, k0 + 0.18, k0 + 0.3, k0 - 0.3, k0 + 0.45, k0 - 0.45, 0.93 - k0 * 0.1]) { if (k1 < 0.05 || k1 > 0.95) continue; const xm = xa + (xb - xa) * k1, n = hits(xa, ya, xm, yb, xb, a, b); if (!best || n < best.n) best = { n, xm }; if (!n) break; }
      return best.xm;
    };
    const texts = [];
    ink.onPaper(app.paper.sheet, () => {
      ends.forEach((one, n) => {
        const { w, a, b, same } = one, A = half[a], B = half[b], gone = late.has('wire/' + w.id), hot = wiring.hot === w.id, xa = A.x1 + 11 * u, xb = same ? B.x1 + 11 * u : B.x0 - 11 * u, ya = lane(a, true, one), yb = lane(b, same, one);
        const free = same ? 0 : xb - xa, k_ = side(a, true).indexOf(one), all = side(a, true).length, xm = same ? Math.max(xa, xb, beside(a), beside(b)) + (14 + (n % 5) * 7) * u : bend(xa, ya, yb, xb, 0.22 + 0.5 * ((k_ + 0.5) / all), a, b);
        const goal = along(Math.abs(ya - yb) < 3 * u && !same ? [[xa, yb], [xb, yb]] : [[xa, ya], [xm, ya], [xm, yb], [xb, yb]], 48), path = w.from === a ? w.path : [...w.path].reverse(), real = along(path.map((q) => see(q)), 48);
        const amps = run?.flow.get(w.id) ?? 0, carries = !gone && amps > 0.2, line = goal.map((g, i) => [real[i][0] + (g[0] - real[i][0]) * e, real[i][1] + (g[1] - real[i][1]) * e]), wide = (gone ? 2 : thick(w)) * (narrow ? 0.62 : 1);
        ink.colour(hot ? 1 : run ? 0.32 : w.signal ? 0.45 : w.hose ? 0.6 : 0.92, gone || hot ? 1 : 0);
        ink.path(line, { w: hot ? wide + 1.6 : wide, dash: gone ? [8, 7] : null });
        if (carries) {                                                  // the current itself, from where it comes
          ink.colour(1);
          ink.g.lineDashOffset = (w.from === a ? -1 : 1) * run.far * (40 + 1.1 * Math.min(200, amps)) * u;
          ink.path(line, { w: Math.max(1.9, wide * 0.8), dash: [7, 9] });
          ink.g.lineDashOffset = 0;
        }
        if (e < 0.98) return;
        ink.colour(gone ? 1 : 0.92, gone ? 1 : 0);
        ink.dot(...goal[0], Math.max(2.6, wide * 0.7));
        ink.dot(...goal.at(-1), Math.max(2.6, wide * 0.7));
        // numbers only where something was measured: at the motors, at the battery and on the wires the test names
        const motor = run && (run.motors?.[w.to] ?? run.motors?.[w.from]), source = run && itemOf(model, w.from)?.kind === 'battery' && side(w.from, true).length === 1, value = run ? (motor ? motor[0] : source ? run.now : null) : from[w.id] ?? null;
        if ((gone || value !== null) && !(narrow && !gone) && free > 90 * u) texts.push([gone ? 'missing' : `${Math.round(value)} A`, (xm + xb) / 2, yb - wide * 0.5 * u - 7 * u, gone]);
      });
      for (const [text, x, y, red] of texts) ink.colour(red || !run || text !== '0 A' ? 1 : 0.4, red ? 1 : 0).words(text, x, y, { size, align: 0.5 });
      ink.colour(k);
      for (const [part, b] of Object.entries(half)) {
        const text = nameOf(itemOf(model, part)), at = plan.at[part][0];
        if (at === last && plan.cols > 1 && !under) ink.words(text, b.x1 + 14 * u, b.y + 5 * u, { size, lines: narrow ? 2 : 1, over: true });
        else if (!narrow || at === 0 || at === last) ink.words(text, b.x, b.y1 + (dense ? 15 : 21) * u, { size: dense ? 13 : size, align: 0.5, lines: 1, over: true });
      }
    });
  },
};
