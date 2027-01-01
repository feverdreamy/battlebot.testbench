// The letters of the drawing: one stroke of the pen each, round at the ends, as they are made with a lettering guide.
// Ten units from the base line to the top. Names, headings and measures are written with them; running text is National Park,
// whose letters are cut with a round cutter and so have the same skeleton.
const L = {
  A: [6.4, 'M0 10L3.2 0L6.4 10M1.1 6.6L5.3 6.6'],
  B: [5.9, 'M0 4.7L3.3 4.7A2.35 2.35 0 0 0 3.3 0L0 0L0 10L3.25 10A2.65 2.65 0 0 0 3.25 4.7'],
  C: [5.9, 'M5.9 2.3A3 3 0 0 0 0 3L0 7A3 3 0 0 0 5.9 7.7'],
  D: [6.2, 'M0 0L0 10L2.7 10A3.5 3.5 0 0 0 6.2 6.5L6.2 3.5A3.5 3.5 0 0 0 2.7 0Z'],
  E: [5, 'M5 0L0 0L0 10L5 10M0 4.8L4.2 4.8'], F: [4.9, 'M4.9 0L0 0L0 10M0 4.9L4.1 4.9'],
  G: [6.1, 'M5.9 2.2A3.05 3 0 0 0 0 3L0 7A3.05 3 0 0 0 6.1 7L6.1 5.4L3.6 5.4'],
  H: [6.2, 'M0 0L0 10M6.2 0L6.2 10M0 4.8L6.2 4.8'], I: [0, 'M0 0L0 10'],
    J: [4.4, 'M4.4 0L4.4 7.7A2.25 2.3 0 0 1 0 7.9'],
  K: [5.9, 'M0 0L0 10M5.6 0L0 6.1M2 4L5.9 10'], L: [4.8, 'M0 0L0 10L4.8 10'],
    M: [7.4, 'M0 10L0 0L3.7 6.2L7.4 0L7.4 10'],
  N: [6.3, 'M0 10L0 0L6.3 10L6.3 0'],
  O: [6.3, 'M0 6.85L0 3.15A3.15 3.15 0 0 1 6.3 3.15L6.3 6.85A3.15 3.15 0 0 1 0 6.85Z'],
  P: [5.8, 'M0 10L0 0L3.1 0A2.7 2.7 0 0 1 3.1 5.4L0 5.4'],
  Q: [6.3, 'M0 6.85L0 3.15A3.15 3.15 0 0 1 6.3 3.15L6.3 6.85A3.15 3.15 0 0 1 0 6.85ZM3.9 7.4L6.8 10.6'],
  R: [5.9, 'M0 10L0 0L3.1 0A2.7 2.7 0 0 1 3.1 5.4L0 5.4M3 5.4L5.9 10'],
  S: [5.6, 'M5.4 2.3A2.65 2.35 0 0 0 0.1 2.4C0.1 4.2 1.4 4.6 2.8 4.95C4.4 5.35 5.6 5.9 5.6 7.6A2.8 2.4 0 0 1 0 7.6'],
  T: [5.8, 'M0 0L5.8 0M2.9 0L2.9 10'], U: [6.1, 'M0 0L0 6.95A3.05 3.05 0 0 0 6.1 6.95L6.1 0'],
  V: [6.3, 'M0 0L3.15 10L6.3 0'], W: [8.8, 'M0 0L2.2 10L4.4 2.2L6.6 10L8.8 0'], X: [5.9, 'M0 0L5.9 10M5.9 0L0 10'],
  Y: [6, 'M0 0L3 5L6 0M3 5L3 10'], Z: [5.6, 'M0 0L5.6 0L0 10L5.6 10'],
  0: [5.6, 'M0 7.2L0 2.8A2.8 2.8 0 0 1 5.6 2.8L5.6 7.2A2.8 2.8 0 0 1 0 7.2Z'], 1: [5.6, 'M1.2 2.1L3.6 0L3.6 10'],
  2: [5.6, 'M0.2 2.6A2.65 2.6 0 0 1 5.5 2.7C5.5 4.7 4 5.7 0 10L5.6 10'],
  3: [5.6, 'M0.4 0L5.2 0L2.5 4A3 3 0 1 1 0.1 8.6'], 4: [5.6, 'M3.3 0L0 7.1L5.6 7.1M4 4.6L4 10'],
  5: [5.6, 'M5.1 0L0.9 0L0.5 4.7A3 3.05 0 1 1 0.1 8.5'],
  6: [5.6, 'M4.3 0C1.9 1.7 0 4.3 0 7.2A2.8 2.8 0 0 0 5.6 7.2A2.8 2.8 0 0 0 0 7.2'], 7: [5.6, 'M0 0L5.6 0L2 10'],
  8: [5.6, 'M2.8 4.6A2.3 2.3 0 0 1 2.8 0A2.3 2.3 0 0 1 2.8 4.6A2.7 2.7 0 0 0 2.8 10A2.7 2.7 0 0 0 2.8 4.6'],
  9: [5.6, 'M1.3 10C3.7 8.3 5.6 5.7 5.6 2.8A2.8 2.8 0 0 0 0 2.8A2.8 2.8 0 0 0 5.6 2.8'], '.': [0, 'M-0.2 9.9L0.2 9.9'],
  ',': [0.4, 'M0.4 9.7L-0.3 11.8'], ':': [0.4, 'M0 3.2L0.4 3.2M0 9.2L0.4 9.2'], '-': [3.2, 'M0 5.4L3.2 5.4'],
  '/': [4, 'M0 11.2L4 -1.2'], '×': [3.8, 'M0 3.6L3.8 7.4M3.8 3.6L0 7.4'], '+': [4.4, 'M0 5.4L4.4 5.4M2.2 3.2L2.2 7.6'],
  $: [
    5.6,
    'M5.4 2.3A2.65 2.35 0 0 0 0.1 2.4C0.1 4.2 1.4 4.6 2.8 4.95C4.4 5.35 5.6 5.9 5.6 7.6A2.8 2.4 0 0 1 0 7.6M2.8 -1.5L2.8 11.5',
  ],
  "'": [0, 'M0 0L0 2.4'], '’': [0.9, 'M0.9 0C0.9 1.2 0.6 2 0 2.6'], '%': [7, 'M6 0L1 10M0 2A1.5 2 0 0 1 3 2A1.5 2 0 0 1 0 2M4 8A1.5 2 0 0 1 7 8A1.5 2 0 0 1 4 8'],
  '°': [2.2, 'M0 1.1A1.1 1.1 0 0 1 2.2 1.1A1.1 1.1 0 0 1 0 1.1'],
  '⌀': [5.6, 'M0.2 6A2.6 2.6 0 0 1 5.4 6A2.6 2.6 0 0 1 0.2 6M0 10L5.6 2'],
  '?': [5, 'M0 2.5A2.5 2.5 0 0 1 5 2.5C5 4.4 2.5 4.6 2.5 6.9M2.5 9.95L2.5 9.96'], '!': [0, 'M0 0L0 6.9M0 9.95L0 9.96'],
  '&': [6.4, 'M6.2 10L1.6 3.6A2 2 0 1 1 4.6 3.2C4 4.4 0 5 0 7.4A2.7 2.6 0 0 0 4.9 8.2L6.2 5.6'],
  '(': [2, 'M2 -1C0 2 0 8 2 11'], ')': [2, 'M0 -1C2 2 2 8 0 11'],
};
// The small letters of the name of the game, which is always written small. Between 3.6 and 10, as high as they are wide
const LOW = {
  a: [5.4, 'M5.4 3.6L5.4 10M5.4 6.8A2.7 3.2 0 0 0 0 6.8A2.7 3.2 0 0 0 5.4 6.8'], b: [5.4, 'M0 0L0 10M0 6.8A2.7 3.2 0 0 1 5.4 6.8A2.7 3.2 0 0 1 0 6.8'],
  c: [4.9, 'M4.9 4.7A2.7 3.2 0 0 0 0 6.8A2.7 3.2 0 0 0 4.9 8.9'], e: [5.3, 'M0 6.7L5.3 6.7A2.65 3.1 0 0 0 0 6.7A2.7 3.3 0 0 0 4.9 8.7'], h: [4.9, 'M0 0L0 10M0 6.3A2.45 2.7 0 0 1 4.9 6.3L4.9 10'],
  l: [0, 'M0 0L0 10'], n: [4.9, 'M0 3.6L0 10M0 6.3A2.45 2.7 0 0 1 4.9 6.3L4.9 10'], o: [5.4, 'M0 6.8A2.7 3.2 0 0 1 5.4 6.8A2.7 3.2 0 0 1 0 6.8'],
  s: [4.5, 'M4.2 4.9A2.05 1.6 0 0 0 0.2 5.1C0.2 6.4 1.3 6.6 2.25 6.8C3.5 7.05 4.5 7.3 4.5 8.4A2.25 1.6 0 0 1 0 8.6'], t: [3.7, 'M1.4 0.9L1.4 8.1A1.9 1.9 0 0 0 3.3 10L3.7 10M0 3.6L3.6 3.6'], '.': L['.'],
};
const GAP = 2.75, SPACE = 4.2;

export function layOut(text, small = false) {
  const out = [];
  let x = 0;
  for (const c of small ? String(text) : String(text).toUpperCase()) {
    if (c === ' ') { x += SPACE; continue; }
    const g = small ? LOW[c] : L[c];
    if (!g) continue;
    out.push([x, g[1]]);
    x += g[0] + GAP;
  }
  return { glyphs: out, width: Math.max(0, x - GAP) };
}

// How thick the pen is for letters of this height: an eighth of it, and never so thin that a letter falls apart
export const heavy = (size) => Math.max(1.55, size * (size < 26 ? 0.118 : 0.126));

const NS = 'http://www.w3.org/2000/svg';
// As a picture in the page: size is the height of the letters in pixels, weight the thickness of the pen in pixels
export function pen(text, { size = 32, weight = heavy(size), className = '', small = false } = {}) {
  const { glyphs, width } = layOut(text, small);
  const u = size / 10;
  const pad = weight / u / 2 + 1.6;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${width + pad * 2} ${10 + pad * 2}`);
  svg.setAttribute('width', ((width + pad * 2) * u).toFixed(1));
  svg.setAttribute('height', ((10 + pad * 2) * u).toFixed(1));
  svg.setAttribute('class', `pen ${className}`.trim());
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', text);
  svg.style.margin = `${(-pad * u).toFixed(1)}px`;
  glyphs.forEach(([x, d], k) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('transform', `translate(${x.toFixed(2)} 0)`);
    p.setAttribute('pathLength', '1');
    p.setAttribute('stroke-width', (weight / u).toFixed(3));
    p.style.setProperty('--k', k);
    svg.append(p);
  });
  return svg;
}

const paths = new Map();
// The same letters on a canvas. align: 0 left, 0.5 middle, 1 right; the text stands on y
export function write(g, text, x, y, { size = 13, weight = heavy(size), align = 0 } = {}) {
  const { glyphs, width } = layOut(text), u = size / 10;
  g.save();
  g.translate(x - width * u * align, y - size);
  g.scale(u, u);
  g.lineWidth = weight / u;
  g.lineCap = g.lineJoin = 'round';
  for (const [at, d] of glyphs) {
    let p = paths.get(d);
    if (!p) paths.set(d, (p = new Path2D(d)));
    g.translate(at, 0);
    g.stroke(p);
    g.translate(-at, 0);
  }
  g.restore();
  return width * u;
}
export const widthOf = (text, size) => (layOut(text).width * size) / 10;

// The same word as lists of points, for letters that are built and not written: { lines: [[[x, y], …]], width }
export function strokes(text) {
  const { glyphs, width } = layOut(text), lines = [], path = document.createElementNS(NS, 'path'), grown = document.createElementNS(NS, 'path');
  for (const [x, d] of glyphs) for (const one of d.split(/(?=M)/)) {
    path.setAttribute('d', one);
    const long = path.getTotalLength(), steps = one.match(/[MLACZ][^MLACZ]*/g);
    let from = 0;
    for (let k = 1; k <= steps.length; k++) {              // a corner stays a corner: every stretch of the pen is a line of its own
      grown.setAttribute('d', steps.slice(0, k).join(''));
      const to = grown.getTotalLength(), n = 'AC'.includes(steps[k - 1][0]) ? 12 : 2;
      if (to - from > 0.01) lines.push(Array.from({ length: n }, (_, i) => {
        const q = path.getPointAtLength(Math.min(long, from + ((to - from) * i) / (n - 1)));
        return [x + q.x, q.y];
      }));
      from = to;
    }
  }
  return { lines, width };
}
