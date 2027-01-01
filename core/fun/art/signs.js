// What is written and painted on plates, badges and prizes. The bodies are in client/fun/graphics/signs.js; both take the outline
// of a
// thing from frameOf(), so that print and tin end at the same place.
import { BADGES, SIGNS, TINS, frameOf, holesOf, markOf } from './marks.js';
import { Pen } from './pen.js';

const { max, min, round, PI, cos, sin } = Math, INK = '#15161c';
const linesOf = (text, most = 4) => String(text ?? '').split('|').map((t) => t.trim()).filter(Boolean).slice(0, most);
export const mark = (p, name, size, x, y, colour, more = {}) => p.fill(
  colour, markOf(name, size).flat().map((l) => l.map(([a, b]) => [a + x, b + y])), more
);

/** What it says when nobody says anything, unless a picture speaks for it */
const usual = (takes, words, own = 'none') => takes.text || (takes.mark === own ? words : '');

/** Lines of words in the middle of a field w by h, as large as goes, not larger than `most` */
export function block(p, lines, { w, h, x = 0, y = 0, most = 1e9, face, colour, gap = 1.42, ...more }) {
  const size = min(most, h / (1 + gap * (lines.length - 1)) / 1.02);
  lines.forEach((t, k) => p.text(t, { face, size, fit: w, x, y: y + ((lines.length - 1) / 2 - k) * size * gap, colour, ...more }));
  return size;
}

export const signs = {
  /** Only outlines: the brass that stands between the enamel */
  'name-badge'({ size: w, takes }) {
    const [ratio, fw, fh] = BADGES[takes.shape], h = w * ratio, p = new Pen(w, h), lines = linesOf(usual(takes, 'MK II'), 2),
      pic = takes.mark !== 'none', low = takes.shape === 'bar';
    if (pic && !low) mark(p, takes.mark, h * (lines.length ? 0.3 : 0.52), 0, lines.length ? h * 0.18 : 0, INK);
    if (pic && low) mark(p, takes.mark, h * 0.6, -w * 0.38, 0, INK);
    if (lines.length)
      block(
        p, lines,
        {
          face: takes.face, w: w * (fw - (pic && low ? 0.18 : 0)), h: h * (pic && !low ? fh * 0.62 : fh), x: pic && low ? w * 0.08
            : 0, y: pic && !low ? -h * 0.13 : takes.shape === 'shield' ? h * 0.06 : 0, most: w * 0.2, colour: INK
        }
      );
    return p.done();
  },
  medal({ size: H, takes }) {
    const p = new Pen(H * 0.46, H), d = H * 0.42, pic = takes.mark !== 'none', lines = linesOf(usual(takes, '1'), 1);
    if (pic) mark(p, takes.mark, d * (lines.length ? 0.36 : 0.52), 0, lines.length ? d * 0.1 : 0, INK);
    if (lines.length)
      p.text(lines[0], { face: 'black', size: d * (pic ? 0.15 : 0.34), fit: d * 0.52, y: pic ? -d * 0.2 : 0, colour: INK });
    return p.done();
  },
  'road-sign'({ size: w, takes, colours }) {
    const [frame, ratio] = SIGNS[takes.kind], h = w * ratio, [main, pale, ink = INK] = colours,
      p = new Pen(w * 0.62, max(h * 0.62, w * 0.3)), edge = (q) => p.grow([frameOf(frame, w, h)], -w * q),
      lines = linesOf(usual(takes, 'NO'), 3), pic = takes.mark !== 'none', k = takes.kind, dark = k === 'stop'
        || k === 'arrow', on = dark ? pale : ink, all = { finish: 'gloss' };
    p.fill(k === 'triangle' || k === 'round' ? main : k === 'diamond' ? main : pale, edge(0.006), all);
    if (dark) p.fill(main, edge(0.036), all);
    if (k === 'round' || k === 'triangle') p.fill(pale, edge(0.105), all);
    if (k === 'diamond') { p.fill(ink, edge(0.03), all); p.fill(main, edge(0.05), all); }
    const field = {
      stop: [0.8, 0.44, 0], round: [0.68, 0.4, 0], triangle: [0.42, 0.26, -0.13], arrow: [0.7, 0.4, 0], diamond: [0.6, 0.34, 0]
    }[k],
      [fw, fh, y] = field,
      x = k === 'arrow' ? -w * 0.07 : 0;
    if (pic && k === 'arrow') {
      mark(p, takes.mark, h * 0.5, -w * 0.37, 0, on, all);
      block(p, lines, { face: takes.face, w: w * 0.5, h: h * fh, x: w * 0.05, colour: on, ...all });
    }
    else {
      if (pic)
        mark(
          p, takes.mark, w * (lines.length ? 0.32 : k === 'triangle' ? 0.34 : 0.5), 0, h * (y + (lines.length ? 0.13 : 0)), on, all
        );
      if (lines.length)
        block(
          p, lines,
          {
            face: takes.face, w: w * fw, h: h * (pic ? fh * 0.5 : fh), x, y: h * (y - (pic ? 0.2 : 0)), most: w
              * 0.3, colour: on, ...all
          }
        );
    }
    if (takes.no)
      p.within(
        edge(0.02),
        () => p.in(0, 0, -45, 1, () => p.fill(main === pale ? '#c8141f' : dark ? pale : main, p.rect(w * 1.3, w * 0.085), all))
      );
    return p.done();
  },
  rosette({ size: d, takes, colours }) {
    const r = d * 0.235, p = new Pen(d * 0.9, d * 0.9), ink = colours[2] ?? colours[0], pic = takes.mark !== 'none',
      lines = linesOf(usual(takes, 'BEST|PIG'), 3);
    p.fill('#f7f3e6', p.circle(r)); p.fill(ink, p.cut(p.circle(r * 0.95), p.circle(r * 0.91)), { finish: 'metal' });
    if (pic) mark(p, takes.mark, r * (lines.length ? 0.72 : 1.15), 0, lines.length ? r * 0.38 : 0, ink);
    if (lines.length)
      block(
        p, lines, { face: takes.face, w: r * 1.5, h: r * (pic ? 0.66 : 1.05), y: pic ? -r * 0.36 : 0, most: r * 0.6, colour: ink }
      );
    return p.done();
  },
  'keep-out': (s) => tin(s),
};

function tin({ size: w, takes, colours, rnd }) {
  const [frame, ratio] = TINS[takes.shape], h = w * ratio, [field, ink, third = '#c8141f'] = colours, p = new Pen(w, h),
    own = [frameOf(frame, w, h)], edge = (q) => p.grow(own, -w * q), all = { finish: 'gloss' },
    lines = linesOf(
      usual(takes, 'BEWARE|OF THE|ROBOT', 'robot'), 4
    ), pic = takes.mark !== 'none', tall = takes.shape === 'tall', round_ = takes.shape === 'round', face = takes.face;
  p.fill(field, edge(0.008), all); p.fill(ink, p.cut(edge(0.045), edge(0.06)), all);
  // the first word stands in a band, as on every sign that means it
  const [first = '', ...rest] = lines, band = h * (tall ? 0.15 : 0.24),
    top = h * (round_ ? 0.24 : 0.5) - (round_ ? 0 : w * 0.075) - band / 2;
  if (rest.length) {
    p.within(edge(0.075), () => p.fill(third, p.rect(w, band, { y: top }), all));
    p.text(first, { face, size: band * 0.6, fit: w * (round_ ? 0.6 : 0.8), y: top, colour: field, ...all });
  }
  const words = rest.length ? rest : lines, low = -h * (round_ ? 0.4 : 0.5) + w * 0.085,
    high = rest.length ? top - band / 2 - h * 0.03 : -low, mid = (high + low) / 2, room = high - low;
  if (!pic) block(p, words, { face, w: w * (round_ ? 0.72 : 0.84), h: room * 0.8, y: mid, colour: ink, ...all });
  else if (tall || round_) {
    mark(p, takes.mark, min(w * 0.56, room * (words.length ? 0.6 : 0.9)), 0, words.length ? mid + room * 0.18 : mid, ink, all);
    if (words.length)
      block(
        p, words, { face, w: w * (round_ ? 0.6 : 0.82), h: room * 0.28, y: low + room * (round_ ? 0.2 : 0.16), colour: ink, ...all }
      );
  } else {
    const big = min(room * 0.92, w * 0.32);
    mark(p, takes.mark, big, words.length ? -w * 0.43 + big / 2 + w * 0.015 : 0, mid, ink, all);
    if (words.length)
      block(p, words, { face, w: w * 0.8 - big, h: room * 0.74, x: big / 2 + w * 0.012, y: mid, colour: ink, ...all });
  }
  // rust begins where the tin is open: round the holes and along the edge, and runs down from there
  const much = max(0, min(1, takes.rust)); if (!much) return p.done();
  const holes = holesOf(takes.shape, w, h), spot = (x, y, r) => p.blob(Array.from({ length: 11 }, (_, i) => {
    const a = (2 * PI * i) / 11, q = r * (0.6 + 0.6 * rnd());
    return [x + q * cos(a), y + q * sin(a)];
  }));
  // all of one brown is laid on together: every coat of its own would be cut up again along the bends of the tin
  const pale = [], dark = [], runs = [];
  for (const [x, y] of holes) {
    pale.push(spot(x, y, w * (0.05 + 0.06 * much))); dark.push(spot(x, y, w * (0.028 + 0.03 * much)));
    const long = h * (0.1 + 0.35 * much * rnd());
    runs.push(p.stroke([[x, y], [x + w * 0.004, y - long]], (t) => w * 0.028 * (1 - 0.92 * t)));
  }
  for (let i = 0; i < round(4 + 15 * much); i++) {
    const a = rnd() * 2 * PI, side = (q) => max(-0.5, min(0.5, q * 0.75)),
      [x, y] = frame === 'plate' ? [side(cos(a) * 1.3) * w, side(sin(a) * 1.3) * h] : [(cos(a) * w) / 2, (sin(a) * h) / 2];
    (rnd() < 0.4 ? dark : pale).push(spot(x, y, w * (0.02 + 0.07 * much * rnd())));
  }
  p.within(edge(0.004), () => {
    p.fill('#8a4a20', p.join(...runs), { finish: 'rust', alpha: 0.6 });
    p.fill('#8a4a20', p.join(...pale), { finish: 'rust', alpha: 0.8, soft: w * 0.022 });
    p.fill('#4a2412', p.join(...dark), { finish: 'rust', alpha: 0.95, soft: w * 0.012 });
  });
  return p.done();
}
