// The print shop's door. Everything that lies flat on a surface is drawn here, in the workshop, and goes to the page as outlines.
//   artOf(row, { size, colours, takes, field, scale, body }) → art (../flat.js), mm
//   PRINTS     id → draw(s) → art. A new print: a function in one of the files below, called like its row in ../list/graphics.js
// What a drawing gets (s): size (mm, what the row says it means), colours, takes, field ({ w, h } when it is to cover a whole
// side), scale, rnd()
import { covers } from './covers.js';
import { labels } from './labels.js';
import { letters } from './letters.js';
import { patterns } from './patterns.js';
import { pictures } from './pictures.js';
import { pressed } from './press.js';
import { signs } from './signs.js';
import { stickers } from './stickers.js';
import { wear } from './wear.js';
import { weather } from './weather.js';
import { Pen } from './pen.js';

export const PRINTS = { ...letters, ...stickers, ...patterns, ...weather, ...signs, ...labels, ...pictures, ...covers, ...wear };

/** The same accidents every time */
export function dice(seed = 1) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const kept = new Map();
export function artOf(row, order) {
  const key = JSON.stringify([row.id, order]); if (kept.has(key)) return kept.get(key);
  const draw = PRINTS[row.id], art = draw ? pressed(draw({ ...order, id: row.id, rnd: dice(order.takes.seed ?? 1) })) : notYet(row, order);
  if (!art.layers.length) throw new Error(`Nothing came out of ${row.id}: it is empty.`);
  if (kept.size > 200) kept.clear();
  kept.set(key, art); return art;
}

// A slip of paper that says what will be printed here one day
function notYet(row, { size, field }) {
  const w = field?.w ?? size, h = field?.h ?? size * 0.5, p = new Pen(w, h);
  p.fill('#d8c7a0', p.rect(w, h, { r: 3 })); p.text(row.name.toUpperCase(), { size: h * 0.16, fit: w * 0.86, colour: '#4a3a22' });
  return p.done();
}
