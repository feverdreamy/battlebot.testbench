// An alphabet of single strokes, for everything that is bent, brushed or sewn: neon tube, brush, marker, chisel, thread, lamp
// strips.
// A letter is drawn on a field 6 high (base line 0, capitals 6) and as wide as its first number says.
// A stroke: points 'x,y'; a point with ~ in front is rounded off, so four of them make a bowl.
const RAW = {
  A: '4.4|0,0 2.2,6 4.4,0|0.8,2 3.6,2', B: '4.2|0,3.2 ~3.6,3.2 ~3.6,6 0,6 0,0 ~4.2,0 ~4.2,3.2 2.2,3.2',
    C: '4.4|4.2,4.8 ~3.8,6 ~0,6 ~0,0 ~3.8,0 4.2,1.2', D: '4.4|0,0 0,6 ~4.4,6 ~4.4,0 0,0',
  E: '3.6|3.6,6 0,6 0,0 3.6,0|0,3.1 2.9,3.1', F: '3.5|3.5,6 0,6 0,0|0,3.1 2.8,3.1',
    G: '4.6|4.2,4.8 ~3.8,6 ~0,6 ~0,0 ~4.4,0 4.4,2.8 2.6,2.8', H: '4.2|0,0 0,6|4.2,0 4.2,6|0,3.1 4.2,3.1',
  I: '0.4|0.2,0 0.2,6', J: '3|3,6 ~3,0 ~0,0 0,1.6', K: '4|0,0 0,6|3.8,6 0,2.6|1.3,3.7 4,0', L: '3.3|0,6 0,0 3.3,0',
    M: '5|0,0 0,6 2.5,2 5,6 5,0', N: '4.2|0,0 0,6 4.2,0 4.2,6',
  O: '4.8|2.4,6 ~0,6 ~0,0 ~4.8,0 ~4.8,6 2.4,6', P: '4|0,0 0,6 ~4,6 ~4,2.7 0,2.7',
    Q: '4.8|2.4,6 ~0,6 ~0,0 ~4.8,0 ~4.8,6 2.4,6|2.9,1.7 4.9,-0.4', R: '4.1|0,0 0,6 ~4,6 ~4,2.8 0,2.8|1.9,2.8 4.1,0',
  S: '3.9|3.7,5 ~3.4,6 ~0,6 ~0.1,3.4 ~3.9,3 ~4,0 ~0.3,0 0,1.1', T: '4|0,6 4,6|2,6 2,0', U: '4.2|0,6 ~0,0 ~4.2,0 4.2,6',
    V: '4.4|0,6 2.2,0 4.4,6', W: '6|0,6 1.5,0 3,4.6 4.5,0 6,6', X: '4.2|0,0 4.2,6|0,6 4.2,0', Y: '4.2|0,6 2.1,3 4.2,6|2.1,3 2.1,0',
    Z: '4|0,6 4,6 0,0 4,0',
  0: '4.4|2.2,6 ~0,6 ~0,0 ~4.4,0 ~4.4,6 2.2,6', 1: '1.7|0,4.6 1.6,6 1.6,0', 2: '4|0.1,4.6 ~0.3,6 ~4,6 ~4,3.2 0,0 4,0',
    3: '3.9|0.2,5.2 ~0.8,6 ~3.8,6 ~3.8,3.2 1.6,3.2 ~4,3.2 ~4,0 ~0.4,0 0,1', 4: '4.2|3.1,0 3.1,6 0,1.8 4.2,1.8',
  5: '3.9|3.6,6 0.4,6 0.2,3.3 ~3.9,4.2 ~4,0 ~0.4,0 0,0.9', 6: '4.1|3.5,6 ~0,4 ~0,0 ~4.1,0 ~4.1,3.6 ~0.6,3.6 0.1,1.9',
    7: '3.8|0,6 3.8,6 1.2,0', 8: '4.1|2,3.2 ~0.3,3.2 ~0.3,6 ~3.8,6 ~3.8,3.2 2,3.2 ~0,3.2 ~0,0 ~4.1,0 ~4.1,3.2 2,3.2',
    9: '4.1|0.6,0 ~4.1,2 ~4.1,6 ~0,6 ~0,2.4 ~3.5,2.4 4,4.1',
  '!': '0.6|0.3,6 0.3,2|0.3,0.3 0.3,0', '?': '3.6|0,4.8 ~0.3,6 ~3.6,6 ~3.6,3.2 1.7,3 1.7,1.8|1.7,0.3 1.7,0',
    '.': '0.6|0.3,0.3 0.3,0', ',': '0.8|0.5,0.4 0.1,-1', "'": '0.4|0.2,6 0.2,4.6', '-': '2.4|0,3 2.4,3',
    '+': '3|0,3 3,3|1.5,4.5 1.5,1.5', '/': '2.8|0,-0.4 2.8,6.4', ':': '0.6|0.3,4 0.3,3.7|0.3,0.9 0.3,0.6',
  '&': '4.6|4.5,0 1,4.4 ~0.6,6 ~3.2,6 ~3.1,3.8 ~0,3 ~0,0 ~3.6,0 4.4,2.6',
    '#': '3.8|1,0.8 1.6,5.2|2.4,0.8 3,5.2|0.2,2.2 3.6,2.2|0.4,3.8 3.8,3.8', '*': '2.6|1.3,6 1.3,3.4|0.1,5.4 2.5,4|0.1,4 2.5,5.4',
    '$': '3.9|3.7,5 ~3.4,6 ~0,6 ~0.1,3.4 ~3.9,3 ~4,0 ~0.3,0 0,1.1|1.95,6.9 1.95,-0.9',
};

const parsed = new Map();
/** → { w, strokes: [[[x, y, corner], …], …] } for a letter; small letters look like capitals */
export function strokesOf(ch) {
  const key = RAW[ch] ? ch : ch.toUpperCase(); if (!RAW[key]) return null;
  if (!parsed.has(key)) {
    const [w, ...rest] = RAW[key].split('|');
    parsed.set(key, { w: Number(w), strokes: rest.map(roundOff) });
  }
  return parsed.get(key);
}

// Points with ~ are the corners a curve bends round: quadratic pieces between the middles of the sides
function roundOff(text) {
  const p = text.split(' ').map((s) => {
    const soft = s[0] === '~', [x, y] = s.slice(soft ? 1 : 0).split(',').map(Number);
    return { x, y, soft };
  }), out = [[p[0].x, p[0].y]];
  for (let k = 1; k < p.length; k++) {
    const b = p[k]; if (!b.soft) { out.push([b.x, b.y]); continue; }
    const a = out.at(-1), next = p[k + 1], c = next.soft ? [(b.x + next.x) / 2, (b.y + next.y) / 2] : [next.x, next.y];
    for (let j = 1; j <= 7; j++) {
      const t = j / 7, s = 1 - t;
      out.push([s * s * a[0] + 2 * s * t * b.x + t * t * c[0], s * s * a[1] + 2 * s * t * b.y + t * t * c[1]]);
    }
    if (!next.soft) k++;
  }
  return out;
}

/** A line of text as strokes, capitals `size` high, middle at 0: { lines: [[[x, y], …], …], width } */
export function writeStrokes(text, size, { space = 1.5, align = 'centre' } = {}) {
  const k = size / 6, lines = []; let x = 0;
  for (const ch of text) {
    if (ch === ' ') { x += 2.6 + space; continue; }
    const g = strokesOf(ch);
    if (!g) continue;
    for (const s of g.strokes) lines.push(s.map(([a, b]) => [a + x, b - 3]));
    x += g.w + space;
  }
  const width = Math.max(0, x - space), from = align === 'left' ? 0 : align === 'right' ? -width : -width / 2;
  return { lines: lines.map((l) => l.map(([a, b]) => [(a + from) * k, b * k])), width: width * k };
}

// Five by seven dots, as on every small display. One number a column, the top row is the lowest bit
const DOTS =
  {
    ' ': '0 0 0', A: '126 9 9 9 126', B: '127 73 73 73 54', C: '62 65 65 65 34', D: '127 65 65 65 62', E: '127 73 73 73 65',
      F: '127 9 9 9 1', G: '62 65 73 73 58', H: '127 8 8 8 127', I: '65 127 65', J: '32 64 64 64 63', K: '127 8 20 34 65',
      L: '127 64 64 64 64', M: '127 2 12 2 127', N: '127 4 8 16 127',
  O: '62 65 65 65 62', P: '127 9 9 9 6', Q: '62 65 81 33 94', R: '127 9 25 41 70', S: '38 73 73 73 50', T: '1 1 127 1 1',
    U: '63 64 64 64 63', V: '31 32 64 32 31', W: '63 64 48 64 63', X: '99 20 8 20 99', Y: '3 4 120 4 3', Z: '97 81 73 69 67',
  0: '62 81 73 69 62', 1: '66 127 64', 2: '66 97 81 73 70', 3: '34 65 73 73 54', 4: '24 20 18 127 16', 5: '39 69 69 69 57',
    6: '60 74 73 73 48', 7: '1 113 9 5 3', 8: '54 73 73 73 54', 9: '6 73 73 41 30', '!': '95', '?': '2 1 81 9 6', '.': '64',
    ',': '128 64', "'": '3', '-': '8 8 8', '+': '8 28 8', '/': '96 24 6 1', ':': '20', '*': '20 8 62 8 20', '#': '20 62 20 62 20',
    '<': '8 20 34', '>': '34 20 8', '=': '20 20 20', '♥': '14 31 62 31 14', '%': '99 19 8 100 99', '$': '36 42 127 42 18',
    '&': '54 73 85 34 80', '(': '62 65', ')': '65 62' };
export const dotsOf = (ch) => (DOTS[ch] ?? DOTS[ch.toUpperCase?.()] ?? DOTS['?']).split(' ').map(Number);
/** Text as columns of bits, 7 high */
export const columnsOf = (text) => [...text].flatMap((ch, k) => (k ? [0, ...dotsOf(ch)] : dotsOf(ch)));
