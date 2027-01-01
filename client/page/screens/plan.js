// A robot from above in one outline, so that one sees from the other end of the room what it still has. What it has lost is red.
//   const p = planOf(model, { side, w, h })   p.node: the canvas   p.set({ part: 'off' | 'hurt' })
import { h } from '../system/pieces.js';

const INK = '#eef3ec', PAPER = 'rgb(9 30 48 / 0.86)', RED = '#ff6a48';

export function planOf(model, { side = 0, w = 200, h: tall = 120, label = '' } = {}) {
  const dpr = Math.min(2, devicePixelRatio || 1), node = h('canvas', { width: Math.round(w * dpr), height: Math.round(tall * dpr), style: `width:${w}px;height:${tall}px`, role: 'img', 'aria-label': label });
  const parts = model.items.filter((i) => i.plan?.length > 2 && !i.sticker), all = parts.flatMap((i) => i.plan), g = node.getContext('2d');
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((w - 10) / (x1 - x0), (tall - 10) / (y1 - y0)), dir = side ? -1 : 1;                  // both look to the middle of the window
  const at = ([x, y]) => [side ? 5 + (x1 - x) * k : w - 5 - (x1 - x) * k, tall / 2 - (y - (y0 + y1) / 2) * k * dir];
  const shapes = parts.map((i) => { const p = new Path2D(); i.plan.forEach((q, n) => p[n ? 'lineTo' : 'moveTo'](...at(q))); p.closePath(); return { id: i.id, p, main: i.kind === 'wheel' || (model.links[i.link]?.type === 'spin' && i.mass > 0.3) }; });
  let was = null;
  const set = (lost = {}) => {
    const key = JSON.stringify(lost);
    if (key === was) return;
    was = key;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, tall);
    g.lineJoin = 'round';
    g.strokeStyle = INK;
    g.lineWidth = 4;
    for (const s of shapes) g.stroke(s.p);
    g.fillStyle = PAPER;
    g.globalCompositeOperation = 'destination-out';                  // the outline alone, and then the paper under it
    for (const s of shapes) { g.fillStyle = '#000'; g.fill(s.p); }
    g.globalCompositeOperation = 'destination-over';
    g.fillStyle = PAPER;
    for (const s of shapes) g.fill(s.p);
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 1.3;
    g.globalAlpha = 0.75;
    for (const s of shapes) if (s.main) g.stroke(s.p);
    g.globalAlpha = 1;
    g.lineWidth = 2;
    for (const s of shapes) if (lost[s.id]) { g.strokeStyle = g.fillStyle = RED; g.globalAlpha = lost[s.id] === 'off' ? 0.9 : 0.55; g.fill(s.p); g.globalAlpha = 1; g.stroke(s.p); }
  };
  set();
  return { node, set };
}
