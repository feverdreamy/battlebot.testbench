// A machine as somebody draws it from memory: only what one sees from outside, the lines not quite straight, and a ring round the
// places that matter with the word for them beside it.  sketch(app, machine, { w, h, az, el, marks: [{ word, ids }], hand, seed }) -> node
import { h } from '../system/pieces.js';
import { rested } from './pair.js';
import { dice, smooth, written } from './writing.js';

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, props, ...inside) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); n.append(...inside); return n; };

// Moves everything a few pixels to and fro, as a hand does. Twice, a little differently: the second line of the pen
const shaky = (id, seed, far, wide) => node('filter', { id, x: '-4%', y: '-4%', width: '108%', height: '108%' },
  node('feTurbulence', { type: 'fractalNoise', baseFrequency: wide, numOctaves: 2, seed, result: 'n' }), node('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale: far, xChannelSelector: 'R', yChannelSelector: 'G' }));

// How high the drawing of this machine is when it fills the width, with the room for its words
const LOOK = { az: 40, el: 17, flat: 0.25 }, roomOf = (marks) => (marks.length ? 84 : 24);
export const shapeIn = (app, machine, w, marks) => rested(machine, () => app.paper.fit(machine, LOOK, w - 24 * app.L.u, 1e4).h) + roomOf(marks) * app.L.u;

export const sketch = (app, machine, how) => rested(machine, () => sketched(app, machine, how));
function sketched(app, machine, { w, h: high, marks = [], hand, seed = 1 }) {
  const u = app.L.u, box = LOOK, W = w, H = high, f = app.paper.fit(machine, box, W - 24 * u, H - roomOf(marks) * u), fig = { machine, x: W / 2 + f.dx, y: H / 2 + f.dy, size: f.size, ...box };
  const print = (thin, thick) => { const c = app.print(machine, { w: W, h: H, ...box, size: f.size, pen: [thin * u, thick * u] }); return c; };
  const one = print(0.95, 2.2), two = print(0.35, 1.5), key = `shaky-${machine.id}`.replace(/\W/g, '-');
  one.style.filter = `url(#${key}-1)`;
  two.style.filter = `url(#${key}-2)`;
  const lines = node('svg', { class: 'marks', viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' }, node('defs', {}, shaky(`${key}-1`, seed, 7 * u, 0.013), shaky(`${key}-2`, seed + 40, 13 * u, 0.011)));
  const out = h('div', { className: 'sketch', style: `width:${W}px;height:${H}px`, role: 'img', 'aria-label': `${machine.model.name}, drawn from memory` }, one, two);
  out.append(lines);
  const roll = dice(seed + machine.id), all = app.paper.boundsOf(fig, null, false), taken = [];
  let order = 0;
  const draw = (points, late = 0) => { const l = node('path', { d: smooth(points), pathLength: 1 }); l.style.setProperty('--n', order + late); lines.append(l); };
  for (const m of marks) {
    // what lies apart gets a ring of its own: two wheels are two rings
    const rings = [];
    for (const id of m.ids) {
      const b = app.paper.boundsOf(fig, [id], false), near = rings.find((q) => b.x0 < q.x1 - (q.x1 - q.x0) * 0.4 && b.x1 > q.x0 + (q.x1 - q.x0) * 0.4 && b.y0 < q.y1 && b.y1 > q.y0);
      if (near) Object.assign(near, { x0: Math.min(near.x0, b.x0), y0: Math.min(near.y0, b.y0), x1: Math.max(near.x1, b.x1), y1: Math.max(near.y1, b.y1) }); else rings.push(b);
    }
    // the ones in front, not more than two
    const ring = rings.sort((a, b) => b.y1 - a.y1).slice(0, 2).map((b) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, rx: Math.max(18 * u, (b.x1 - b.x0) / 2 + 5 * u), ry: Math.max(18 * u, (b.y1 - b.y0) / 2 + 5 * u) }));
    for (const q of ring) { const a = roll() * 6; draw(Array.from({ length: 44 }, (_, k) => { const t = -0.9 + (k / 43) * (Math.PI * 2 + 0.5), r = 0.965 + 0.05 * (k / 43) + 0.022 * Math.sin(t * 2 + a); return [q.x + Math.cos(t) * q.rx * r, q.y + Math.sin(t) * q.ry * r]; })); order += 0.5; }
    // the word stands over the machine or under it, where nothing is drawn, with a line down to the ring
    const word = written(m.word, { hand, size: 1.05, wide: 999, fresh: true, from: 1 + order * 0.45 }), wide = parseFloat(word.firstChild.getAttribute('width')), q = ring[0], over = q.y < (all.y0 + all.y1) / 2 + 12 * u || all.y1 + 30 * u > H;
    const y = over ? Math.max(12 * u, all.y0 - 16 * u) : Math.min(H - 10 * u, all.y1 + 22 * u), side = q.x + q.rx + wide * 0.6 < W ? 1 : -1;
    let x = Math.max(4 * u, Math.min(W - wide - 4 * u, q.x + side * q.rx * 0.55 + (side < 0 ? -wide : 0)));
    for (const t of taken) if (t.y === y && x < t.x1 + 16 * u && x + wide > t.x0 - 16 * u) x = t.x1 + 20 * u + wide < W ? t.x1 + 20 * u : t.x0 - 20 * u - wide;
    taken.push({ y, x0: x, x1: x + wide });
    const down = over ? 1 : -1, foot = [Math.max(x + 6 * u, Math.min(x + wide - 6 * u, q.x)), y + down * 14 * u], dx = foot[0] - q.x, dy = foot[1] - q.y, k = 1 / Math.hypot(dx / q.rx, dy / q.ry), to = [q.x + dx * k, q.y + dy * k];
    if (Math.abs(dy) > q.ry) draw([foot, [(foot[0] + to[0]) / 2 + 4 * u, (foot[1] + to[1]) / 2], to]);
    order += 0.6;
    word.style.left = `${x}px`;
    word.style.top = `${y - 12 * u}px`;
    out.append(word);
  }
  return out;
}
