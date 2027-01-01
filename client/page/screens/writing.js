// What an agent says in its own words is written by hand, and every agent has a hand of its own that stays the same for ever.
//
//   handOf(name)                               how somebody writes, made from the name: slant, width, how steady
//   written(text, { hand, wide, size, … })     a node with the text in that hand, broken into lines that fit
//
// One stroke of the pen for every letter, as in letters.js. The capitals and the figures are the ones from there; the small letters are
// here. No letter is ever quite the same twice, but the same text always looks the same, so that nothing jumps when it is drawn again.
import '../css/writing.css';
import { h, px } from '../system/pieces.js';
import { strokes } from '../system/letters.js';

// Ten units from the base line to the top, as in letters.js. The small letters stand between 4 and 10 and hang down to 13
const SMALL = {
  a: [5.0, 'M4.4 5.2C3.9 4.4 3.1 4.1 2.4 4.1C0.9 4.1 0 5.4 0 7.1C0 8.9 0.9 10 2.2 10C3.3 10 4.2 9 4.4 7.6M4.5 4.3C4.4 6 4.3 8.2 4.5 9.2C4.6 9.8 5 10 5.4 9.8'],
  b: [4.8, 'M0.1 0L0 10M0 7.2C0.3 5.2 1.4 4.1 2.6 4.1C4 4.1 4.8 5.4 4.8 7C4.8 8.8 3.9 10 2.5 10C1.2 10 0.3 9.2 0 8'],
  c: [4.3, 'M4.2 5.2C3.8 4.5 3.1 4.1 2.4 4.1C0.9 4.1 0 5.4 0 7.1C0 8.9 1 10 2.4 10C3.2 10 3.9 9.6 4.4 8.9'],
  d: [4.9, 'M4.5 5.4C4 4.5 3.2 4.1 2.4 4.1C0.9 4.1 0 5.4 0 7.1C0 8.9 0.9 10 2.2 10C3.3 10 4.2 9 4.5 7.6M4.6 0L4.5 8.6C4.5 9.6 4.8 10 5.3 9.8'],
  e: [4.6, 'M0.1 7.2L4.5 6.6C4.5 5.1 3.7 4.1 2.4 4.1C0.9 4.1 0 5.5 0 7.2C0 8.9 1 10 2.5 10C3.4 10 4.1 9.6 4.6 8.9'],
  f: [3.0, 'M3.6 0.7C2.4 -0.3 1.2 0.4 1.2 2.4L1.2 10M-0.2 4.6L3.1 4.3'],
  g: [4.7, 'M4.5 5.3C4 4.5 3.2 4.1 2.4 4.1C0.9 4.1 0 5.4 0 7C0 8.7 0.9 9.7 2.2 9.7C3.3 9.7 4.2 8.8 4.5 7.5M4.6 4.3L4.5 10.8C4.4 12.6 3.4 13.2 2.2 13.2C1.4 13.2 0.7 13 0.2 12.4'],
  h: [4.6, 'M0.1 0L0 10M0 7C0.4 5.2 1.4 4.1 2.6 4.1C3.8 4.1 4.3 5 4.3 6.3L4.4 10'],
  i: [0.2, 'M0 4.3L0 10M0 1.8L0.15 2.05'],
  j: [1.5, 'M1.4 4.3L1.4 11C1.4 12.6 0.6 13.2 -0.6 12.9M1.4 1.8L1.55 2.05'],
  k: [4.1, 'M0.1 0L0 10M3.9 4.2L0.2 7.4M1.4 6.5L4.3 10'],
  l: [1.0, 'M0.1 0L0 8.6C0 9.6 0.5 10 1.3 9.8'],
  m: [7.6, 'M0 4.3L0 10M0 6.9C0.4 5.1 1.2 4.1 2.2 4.1C3.3 4.1 3.7 5 3.7 6.3L3.7 10M3.7 6.9C4.1 5.1 4.9 4.1 5.9 4.1C7 4.1 7.4 5 7.4 6.3L7.5 10'],
  n: [4.6, 'M0 4.3L0 10M0 7C0.4 5.2 1.4 4.1 2.6 4.1C3.8 4.1 4.3 5 4.3 6.3L4.4 10'],
  o: [4.9, 'M2.7 4.15C1 4 0 5.4 0 7.1C0 8.9 1 10 2.4 10C3.9 10 4.9 8.7 4.9 7C4.9 5.3 3.9 4.1 2.4 4.1'],
  p: [4.8, 'M0 4.3L0 13.2M0 7.2C0.3 5.2 1.4 4.1 2.6 4.1C4 4.1 4.8 5.4 4.8 7C4.8 8.8 3.9 10 2.5 10C1.2 10 0.3 9.2 0 8'],
  q: [5.0, 'M4.5 5.4C4 4.5 3.2 4.1 2.4 4.1C0.9 4.1 0 5.4 0 7.1C0 8.9 0.9 10 2.2 10C3.3 10 4.2 9 4.5 7.6M4.6 4.3L4.5 13.2L5.6 12.2'],
  r: [2.9, 'M0 4.3L0 10M0 7.2C0.4 5.2 1.5 4 3 4.3'],
  s: [3.9, 'M3.8 5C3.3 4.4 2.7 4.1 2 4.1C1 4.1 0.3 4.7 0.3 5.5C0.3 7.4 3.9 6.5 3.9 8.4C3.9 9.4 3 10 1.9 10C1.1 10 0.4 9.7 0 9'],
  t: [3.1, 'M1.3 1.5L1.2 8.4C1.2 9.6 1.9 10 3.1 9.7M-0.1 4.5L3.1 4.2'],
  u: [4.6, 'M0 4.3L0 7.6C0 9.2 0.7 10 1.9 10C3.1 10 4 9 4.3 7.2M4.4 4.3L4.4 10'],
  v: [4.4, 'M0 4.3L2.2 10L4.4 4.2'], w: [6.8, 'M0 4.3L1.7 10L3.4 5L5.1 10L6.8 4.2'], x: [4.2, 'M0 4.3L4.2 10M4.2 4.2L0 10'],
  y: [4.5, 'M0 4.3L2.4 9.6M4.6 4.2L2 11.6C1.6 12.8 0.9 13.3 0 13'], z: [4.4, 'M0.2 4.3L4.2 4.3L0 10L4.4 9.8'],
  '’': [0.6, 'M0.6 0L0 2.4'], ';': [0.5, 'M0.4 5L0.5 5.2M0.4 9.5L-0.3 11.6'], '=': [4, 'M0 4.6L4 4.5M0 7.2L4 7.1'], '–': [4.4, 'M0 6.6L4.4 6.5'], '*': [3, 'M0 2L3 5M3 2L0 5'],
};
const SPACE = 3.9;

// A letter as short lines of points. A corner stays a corner, because every line has its own ends
const NS = 'http://www.w3.org/2000/svg', known = new Map();
function letter(c) {
  if (known.has(c)) return known.get(c);
  const small = SMALL[c === "'" ? '’' : c];
  let out = null;
  if (small) {
    const path = document.createElementNS(NS, 'path'), lines = [];
    for (const one of small[1].split(/(?=M)/)) {
      path.setAttribute('d', one);
      const long = path.getTotalLength(), n = Math.max(2, Math.ceil(long / (one.includes('C') ? 0.8 : 2.4)) + 1);
      lines.push(Array.from({ length: n }, (_, k) => { const p = path.getPointAtLength((long * k) / (n - 1)); return [p.x, p.y]; }));
    }
    out = { wide: small[0], lines };
  } else {
    const { lines, width } = strokes(c);                             // a capital, a figure or a sign, in the letters of the page
    if (lines.length) out = { wide: width, lines: lines.map(([a, ...more]) => (more.length === 1 ? [a, mid(a, more[0]), more[0]] : [a, ...more])) };
  }
  known.set(c, out);
  return out;
}
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// The same number for the same words, 0..1, again and again
export function dice(seed) {
  let a = 2166136261;
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Five ways to write. Which of them somebody has, and how much of it, follows from the name
const WAYS = [
  { slant: 0.2, wide: 0.98, gap: 1.55, wobble: 0.15, tall: 1 },          // quick, leaning forward
  { slant: 0.02, wide: 1.1, gap: 1.9, wobble: 0.1, tall: 1.06 },         // round and upright
  { slant: 0.1, wide: 0.9, gap: 1.7, wobble: 0.2, tall: 0.94 },          // small and narrow
  { slant: -0.07, wide: 1.04, gap: 1.8, wobble: 0.17, tall: 1 },         // leaning back
  { slant: 0.14, wide: 1.12, gap: 1.5, wobble: 0.13, tall: 1.03 },       // wide
];
export function handOf(name) {
  const roll = dice(`${name} writes`);
  roll();
  const way = WAYS[Math.floor(roll() * WAYS.length)];
  return { ...way, name, slant: way.slant + (roll() - 0.5) * 0.05, wide: way.wide * (0.97 + roll() * 0.06), size: 1 };
}
// Whoever sits in front of the page
export const YOURS = { name: 'you', slant: 0, wide: 1, gap: 1.75, wobble: 0.05, tall: 1, size: 0.96 };

// text: with line breaks, if there are any · size: height of the capitals in rem · wide: pixels to the end of a line
// under: words that get a line under them · fresh: it is written while one looks; from: seconds until it begins
export function written(text, { hand, size = 1, wide = 400, under = null, fresh = false, from = 0.1, weight = 0.118, className = '' }) {
  const u = (px(size) * hand.size) / 10, said = text, roll = dice(hand.name + text), high = 19.2;
  const most = wide / u, lines = [];
  let line = [], x = 0, at = 0;
  const end = () => { lines.push(line); line = []; x = 0; };
  for (const [k, row] of said.split('\n').entries()) {
    if (k) { end(); at++; }
    for (const w of row.split(/(\s+)/)) {
      if (!w.trim()) { x += w ? SPACE * hand.wide : 0; at += w.length; continue; }
      const long = [...w].reduce((s, c) => s + ((letter(c)?.wide ?? 0) + hand.gap) * hand.wide, 0);
      if (x + long > most && line.length) end();
      line.push({ w, x, at, long });
      x += long;
      at += w.length;
    }
  }
  end();
  const width = Math.min(most, Math.max(...lines.map((l) => (l.length ? l.at(-1).x + l.at(-1).long : 0)))) + 4, height = lines.length * high - 2;
  const svg = document.createElementNS(NS, 'svg'), marks = [], pad = 3;
  let count = 0;
  const line_ = (d, seconds, extra = '') => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('pathLength', '1');
    if (extra) p.setAttribute('class', extra);
    p.style.setProperty('--at', `${seconds.toFixed(2)}s`);
    svg.append(p);
  };
  const total = said.length, pace = Math.min(0.022, 1.9 / Math.max(1, total));                  // a long text is not written more slowly than a short one
  const spot = under ? said.toLowerCase().indexOf(under.toLowerCase()) : -1;
  lines.forEach((words, n) => {
    const rise = (roll() - 0.5) * 0.014;                             // a line written by hand is never quite level
    for (const { w, x: x0, at: from_ } of words) {
      let q = x0;
      for (const c of w) {
        const l = letter(c);
        if (!l) { q += 2; continue; }
        const lift = (roll() - 0.5) * 0.55, turn = (roll() - 0.5) * 0.07, big = 1 + (roll() - 0.5) * 0.07, a = roll() * 6.3, b = roll() * 6.3, s = hand.wobble;
        const place = ([px_, py]) => {
          let X = px_ * hand.wide * big, Y = (py - 10) * big * (py > 3 ? hand.tall : 1);
          [X, Y] = [X - Y * turn, Y + X * turn];
          X += -Y * hand.slant + s * (Math.sin(py * 0.6 + a) + 0.5 * Math.sin(px_ * 1.1 + b));
          Y += s * Math.sin(px_ * 0.7 + b + py * 0.2);
          return [q + X, n * high + 11 + Y + lift + (q + X) * rise];
        };
        line_(l.lines.map((points) => smooth(points.map(place))).join(''), from + count++ * pace);
        q += (l.wide + hand.gap) * hand.wide;
      }
      if (spot >= 0 && from_ < spot + under.length && from_ + w.length > spot) marks.push({ n, x0: x0 - 0.6, x1: q - hand.gap * hand.wide * 0.4, y: n * high + 13.4 + x0 * rise });
    }
  });
  // one stroke under all of the words on the same line
  for (const n of new Set(marks.map((m) => m.n))) {
    const on = marks.filter((m) => m.n === n), x0 = on[0].x0, x1 = on.at(-1).x1, y = on[0].y;
    line_(`M${f(x0)} ${f(y + 0.3)}Q${f((x0 + x1) / 2)} ${f(y - 0.7)} ${f(x1)} ${f(y - 0.1)}`, from + total * pace + 0.1, 'under');
  }
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${f(width + pad * 2)} ${f(height + pad * 2)}`);
  svg.setAttribute('width', f((width + pad * 2) * u));
  svg.setAttribute('height', f((height + pad * 2) * u));
  svg.setAttribute('aria-hidden', 'true');
  svg.style.margin = `${f(-pad * u)}px`;
  svg.style.strokeWidth = f((weight * 10) / hand.size ** 0.5);
  return Object.assign(h('div', { className: `written ${fresh ? 'fresh' : ''} ${className}`.trim(), role: 'img', 'aria-label': text }, svg), { seconds: from + total * pace });
}
const f = (x) => x.toFixed(2);
// One line through all the points, round between them
export function smooth(p) {
  if (p.length < 3) return `M${p.map((q) => `${f(q[0])} ${f(q[1])}`).join('L')}`;
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let k = 1; k < p.length - 1; k++) { const m = k === p.length - 2 ? p[k + 1] : mid(p[k], p[k + 1]); d += `Q${f(p[k][0])} ${f(p[k][1])} ${f(m[0])} ${f(m[1])}`; }
  return d;
}
