// Labels, tallies and small talk: what is stuck on a crate, a lorry or a tool box.
import { SHORT } from '../../name.js';
import { mark } from './signs.js';
import { trimmed } from './letters.js';
import { Pen } from './pen.js';

const { PI, abs, cos, floor, max, min, round, sin } = Math, TAU = 2 * PI;
const linesOf = (text, most) => String(text ?? '').split('|').map((t) => t.trim()).filter(Boolean).slice(0, most);
const ring = (n, f) => Array.from({ length: n }, (_, k) => f((TAU * k) / n, k));
const shifted = (shape, x, y) => shape.map((l) => l.map(([a, b]) => [a + x, b + y]));

// ---- speech ------------------------------------------------------------------------------------------------------

// Rounder than a box, squarer than an egg
const egg = (w, h, n = 2.7) => [ring(64, (a) => {
  const [c, s] = [cos(a), sin(a)];
  return [(w / 2) * Math.sign(c) * abs(c) ** (2 / n), (h / 2) * Math.sign(s) * abs(s) ** (2 / n)];
})];
const BUBBLES = {
  say: (p, w, h) => egg(w, h),
  whisper: (p, w, h) => egg(w, h),
  think: (p, w, h) => p.join(p.ellipse(w * 0.42, h * 0.38), ...ring(11, (a, k) => p.circle(
    min(w, h) * (0.17 + 0.05 * (k % 3)), w * 0.36 * cos(a), h * 0.33 * sin(a)
  ))),
  shout: (p, w, h) => [ring(26, (a, k) => {
    const r = k % 2 ? 0.94 : 1.2 + 0.16 * sin(k * 2.7); return [(w / 2) * r * cos(a), (h / 2) * r * sin(a)];
  })],
};
function speechBubble({ size: w, takes, colours }) {
  const [paper, ink, shade = '#cfd6de'] = colours, lines = linesOf(takes.text || 'SORRY!', 5), { kind } = takes,
    way = { left: -1, right: 1, middle: 0.001 }[takes.tail], letter = w * min(0.17, 0.95 / max(...lines.map((l) => l.length), 5)),
    h = max(w * 0.34, lines.length * letter * 1.42 + w * 0.17), p = new Pen(w * 1.3, h * 2.2), t = w * 0.014;
  const foot = [way * w * 0.36, -h * 0.5 - w * 0.17], root = way * w * 0.2;
  const tail = kind === 'think' ? [] : [p.curve(
    [[root + w * 0.075, -h * 0.4], [root + w * 0.05 + way * w * 0.04, -h * 0.5 - w * 0.05], foot], 8
  ).concat(p.curve([foot, [root - w * 0.05 + way * w * 0.05, -h * 0.5 - w * 0.03], [root - w * 0.075, -h * 0.4]], 8).slice(1))];
  const body = tail.length ? p.join(BUBBLES[kind](p, w, h), tail) : BUBBLES[kind](p, w, h),
    puffs = kind === 'think' ? [[0.24, 0.07, 0.034], [0.31, 0.125, 0.022], [0.355, 0.165, 0.013]].flatMap(
      ([x, y, r]) => p.circle(w * r, way * w * x, -h * 0.5 - w * y)
    ) : [], whole = puffs.length ? p.join(body, puffs) : body;
  p.fill(ink, shifted(p.grow(whole, t), w * 0.022, -w * 0.024), { finish: 'gloss' });
  p.fill(ink, p.grow(whole, t), { finish: 'gloss' }); p.fill(paper, whole, { finish: 'gloss' });
  if (kind === 'whisper') {                                   // the line is broken: the paper shows through it
    const gaps = ring(
      34, (a) => p.poly([0, 0], [w * cos(a - 0.045), h * sin(a - 0.045)], [w * cos(a + 0.045), h * sin(a + 0.045)])
    ).flat();
    p.fill(paper, p.both(p.grow(whole, t * 1.02), gaps), { finish: 'gloss' });
  }
  // a dot screen where the shade would be, as cheap comics were printed
  if (takes.screen) p.within(p.grow(whole, -t * 1.4), () => {
    const e = w * 0.026, dots = [];
    for (let y = -h; y < h; y += e * 0.866) for (let x = -w * 0.7 + (round(y / (e * 0.866)) & 1) * e * 0.5; x < w * 0.7; x += e) {
      const deep = (x / w) * 0.8 - (y / h) * 0.8 - 0.34; if (deep > 0) dots.push(...p.circle(min(e * 0.46, e * deep * 1.5), x, y));
    }
    if (dots.length) p.fill(shade, dots, { clean: true });
  });
  lines.forEach((l, k) => p.text(l, {
    face: takes.face, size: letter * (kind === 'whisper' ? 0.78 : 1), fit: w * (kind === 'shout' ? 0.8 : 0.82),
    y: ((lines.length - 1) / 2 - k) * letter * 1.42, slant: kind === 'shout' ? 10 : 0, colour: ink
  }));
  return trimmed(p);
}

// ---- arrows ------------------------------------------------------------------------------------------------------

const ARROWS = {
  lift: (p, s) => [[[-s * 0.13, -s * 0.36], [s * 0.13, -s * 0.36], [s * 0.13, s * 0.06], [s * 0.34, s * 0.06], [0, s * 0.5], [-s * 0.34, s * 0.06],
    [-s * 0.13, s * 0.06]], p.rect(s * 0.68, s * 0.1, { y: -s * 0.45 })[0]],
  plain: (p, s) => p.poly(
    [-s * 0.13, -s * 0.5], [s * 0.13, -s * 0.5], [s * 0.13, 0], [s * 0.36, 0], [0, s * 0.5], [-s * 0.36, 0], [-s * 0.13, 0]
  ),
  chevrons: (p, s) => [0.28, -0.04, -0.36].map((y) => [[-s * 0.34, s * (y - 0.14)], [0, s * (y + 0.04)], [s * 0.34, s * (y - 0.14)],
    [s * 0.34, s * (y + 0.04)], [0, s * (y + 0.22)], [-s * 0.34, s * (y + 0.04)]]),
  jack: (p, s) => p.poly([-s * 0.4, -s * 0.36], [s * 0.4, -s * 0.36], [0, s * 0.42]),
  curved: (p, s) => {
    const arc = Array.from({ length: 22 }, (_, k) => {
      const a = PI * (1.12 - 0.98 * (k / 21));
      return [s * 0.3 * cos(a) - s * 0.02, s * 0.34 * sin(a) - s * 0.06];
    });
    return p.join(
      p.stroke(arc, s * 0.15, { round: false }), p.poly([s * 0.06, -s * 0.08], [s * 0.52, -s * 0.03], [s * 0.26, -s * 0.44])
    );
  },
  // a hand that points, cuff and all
  hand: (p, s) => p.cut(p.join(
    p.rect(
      s * 0.17, s * 0.52, { x: -s * 0.09, y: s * 0.23, r: s * 0.08 }
    ), p.rect(s * 0.42, s * 0.36, { x: s * 0.03, y: -s * 0.1, r: s * 0.09 }),
    ...[0.06, 0.19].map((x) => p.rect(s * 0.14, s * 0.3, { x: s * x, y: s * 0.0, r: s * 0.06 })),
    p.stroke(
      [[-s * 0.1, -s * 0.2], [-s * 0.27, -s * 0.03], [-s * 0.29, s * 0.09]], s * 0.13
    ), p.rect(s * 0.34, s * 0.16, { x: s * 0.03, y: -s * 0.39 })
  ), p.rect(s * 0.5, s * 0.025, { x: s * 0.03, y: -s * 0.295 }), ...[0.0, 0.125].map(
    (x) => p.rect(s * 0.018, s * 0.2, { x: s * x, y: s * 0.02 })
  )),
};
function arrows({ size: w, takes, colours }) {
  const [colour, back] = colours, n = max(1, min(6, round(takes.count_of))),
    lines = linesOf(takes.text || (takes.kind === 'lift' ? 'LIFT HERE' : ''), 2), a = min(w * 0.62, (w * 0.96) / n / 0.86),
    letter = w * 0.115, high = a + (
      lines.length ? w * 0.05 + lines.length * letter * 1.4 : 0
    ), p = new Pen(w * 1.1, high * 1.15), y = high / 2 - a / 2;
  if (back) {
    const field = p.rect(w * 1.07, high + w * 0.1, { r: w * 0.04 }); p.fill(back, field);
    p.fill(colour, p.cut(p.grow(field, -w * 0.015), p.grow(field, -w * 0.028)));
  }
  for (let k = 0; k < n; k++) p.fill(colour, shifted(ARROWS[takes.kind](p, a), (k - (n - 1) / 2) * a * 0.86, y));
  lines.forEach(
    (l, k) => p.text(
      l, { face: takes.face, size: letter, fit: w * 0.96, y: y - a / 2 - w * 0.05 - letter * (0.5 + k * 1.4), colour }
    )
  );
  return trimmed(p);
}

// ---- a bar code that can be read ---------------------------------------------------------------------------------

// Code 39: nine strokes a sign, bar and gap in turn, 1 is a wide one
const CODE =
  Object.fromEntries(('0000110100 1100100001 2001100001 3101100000 4000110001 5100110000 6001110000 7000100101 8100100100 9001100100 '
  + 'A100001001 B001001001 C101001000 D000011001 E100011000 F001011000 G000001101 H100001100 I001001100 J000011100 K100000011 L001000011 '
  + 'M101000010 N000010011 O100010010 P001010010 Q000000111 R100000110 S001000110 T000010110 U110000001 V011000001 W111000000 X010010001 '
  + 'Y110010000 Z011010000 -010000101 .110000100 _011000100 $010101000 /010100010 +010001010 %000101010 *010010100').split(' ')
  .map((s) => [s[0] === '_' ? ' ' : s[0], s.slice(1)]));
export function barsOf(text) {
  const word = `*${String(text).toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '').slice(0, 16) || SHORT.toUpperCase()}*`, bars = []; let x = 0;
  for (const c of word) {
    [...CODE[c]].forEach((b, k) => { const w = b === '1' ? 2.6 : 1; if (k % 2 === 0) bars.push([x, w]); x += w; });
    x += 1;
  }
  return { bars, long: x - 1, word: word.slice(1, -1) };
}
function barcode({ size: w, takes, colours }) {
  const [paper, ink] = colours, { bars, long, word } = barsOf(takes.text || '4004113'), h = w * takes.high, p = new Pen(w, h),
    u = (w * 0.86) / long,
    price = String(takes.price || ''), low = -h / 2 + w * 0.115, top = h / 2 - w * (price ? 0.17 : 0.05), tall = top
      - low, { kind } = takes;
  p.fill(paper, p.rect(w, h, { r: w * 0.025 }));
  const ends = {
    plain: () => [low, top],
    // roofs of a town at night, seen from a train
    skyline: (x) => {
      const t = floor((x / long) * 13), r = [0.52, 0.74, 0.6, 1, 0.68, 0.45, 0.86, 0.58, 0.78, 0.5, 0.94, 0.64, 0.42][t % 13];
      return [low, low + tall * r];
    },
    // two rows of teeth with a gap between them
    teeth: (x, k) => [low + tall * (0.12 * (k % 2) + 0.16 * (1 - sin((x / long) * PI))), top - tall * 0.12 * ((k + 1) % 2)],
    dripping: (x, k) => [low - tall * [0, 0.02, 0.05, 0, 0.09, 0.03][(k * 7) % 6], top],
    comb: (x) => [low + tall * 0.42 * abs(sin((x / long) * PI * 3.5)) ** 0.7, top],
  }[kind];
  bars.forEach(([x, b], k) => {
    const [lo, hi] = ends(x, k), at = -w * 0.43 + (x + b / 2) * u;
    p.fill(ink, p.rect(b * u, hi - lo, { x: at, y: (hi + lo) / 2 }), { clean: true });
    if (kind === 'dripping' && lo < low) p.fill(ink, p.circle(b * u * 0.62, at, lo), { clean: true });
  });
  if (kind === 'teeth') {
    const gap = p.curve(
      [[-w * 0.46, low + tall * 0.52], [-w * 0.2, low + tall * 0.4], [w * 0.2, low + tall * 0.4], [w * 0.46, low + tall * 0.52]], 6
    ),
      zig = gap.map(([x, y], k) => [x, y + (k % 2 ? 1 : -1) * tall * 0.06]);
      p.fill(paper, p.stroke(zig, tall * 0.07, { round: false }));
  }
  p.text(
    [...word].join(' '),
    { face: 'thin', size: w * 0.055, fit: w * 0.84, y: -h / 2 + w * (kind === 'dripping' ? 0.042 : 0.055), colour: ink }
  );
  if (price) p.text(price, { face: 'black', size: w * 0.1, fit: w * 0.8, y: h / 2 - w * 0.09, colour: colours[2] ?? ink });
  return p.done({ mirrors: false });
}

// ---- tally ---------------------------------------------------------------------------------------------------------

function killMarks({ size: w, takes, colours, rnd }) {
  const n = max(1, min(60, round(takes.wins))), lost = max(0, min(n, round(takes.lost))), bars = takes.sign === 'bars',
    per = max(1, min(20, round(takes.row))),
    [colour, second = '#c8141f'] = colours, cols = bars ? min(4, Math.ceil(n / 5)) : min(per, n), rows = bars
      ? Math.ceil(n / 5 / cols) : Math.ceil(n / cols),
    e = w / cols, h = e * (bars ? 0.82 : 1), p = new Pen(w * 1.1, rows * h * 1.1), brushed = { finish: 'brush' };
  const place = (c, r) => [(c - (cols - 1) / 2) * e, ((rows - 1) / 2 - r) * h];
  if (bars) for (let g = 0; g < Math.ceil(n / 5); g++) {
    const [x, y] = place(g % cols, floor(g / cols)), left = min(5, n - g * 5), t = e * 0.075,
      shake = () => (rnd() - 0.5) * e * 0.045;
    // four strokes of a brush and a fifth across them
    for (let k = 0; k < min(4, left); k++) {
      const at = x + (k - 1.5) * e * 0.18;
      p.fill(
        colour,
        p.stroke(
          [[at + shake(), y + h * 0.36 + shake()], [at + shake() * 0.5, y], [at + shake(), y - h * 0.36 + shake()]],
          (q) => t * (1.12 - 0.35 * q)
        ),
        brushed
      );
    }
    if (left === 5)
      p.fill(
        colour,
        p.stroke(
          [[x - e * 0.4, y - h * 0.24 + shake()], [x, y + shake() * 0.5], [x + e * 0.4, y + h * 0.26 + shake()]],
          (q) => t * (1.15 - 0.4 * q)
        ),
        brushed
      );
  }
  else for (let k = 0; k < n; k++) {
    const [x, y] = place(k % cols, floor(k / cols)), gone = k >= n - lost, soft = { finish: 'spray' };
    // sprayed through a stencil: never quite straight
    p.in(
      x + (rnd() - 0.5) * e * 0.03, y + (rnd() - 0.5) * e * 0.03, (rnd() - 0.5) * 5, 1,
      () => mark(p, takes.sign, e * 0.78, 0, 0, colour, gone ? { ...soft, alpha: 0.4 } : soft)
    );
    if (gone)
      for (const q of [-1, 1])
        p.fill(
          second, p.stroke([[x - e * 0.4, y - q * e * 0.36], [x + e * 0.4, y + q * e * 0.36]], (t) => e * 0.09 * (1.1 - 0.4 * t)),
          brushed
        );
  }
  if (bars && lost)
    p.text(`-${lost}`, { face: 'brush', size: w * 0.12, x: w * 0.42, y: -rows * h * 0.42, colour: second, finish: 'brush' });
  return trimmed(p);
}

// ---- inspected by nobody --------------------------------------------------------------------------------------------

const around = (p, text, R, { size, low = false, ...more }) => p.text(
  text, { size, y: low ? -R : R, curve: low ? -R : R, fit: R * 2.3, ...more }
);
const SEALS = {
  seal(p, w, { text, year, small, main, pale }) {
    const r = w / 2;
    p.fill(main, [ring(72, (a, k) => [(r * (k % 2 ? 0.94 : 1)) * cos(a), (r * (k % 2 ? 0.94 : 1)) * sin(a)])], { finish: 'metal' });
    p.fill(pale, p.cut(p.circle(r * 0.88), p.circle(r * 0.855)));
    p.fill(pale, p.circle(r * 0.56));
    around(p, small, r * 0.71, { face: 'park', size: r * 0.15, colour: pale });
    around(p, `NO ${year}`, r * 0.71, { face: 'park', size: r * 0.15, colour: pale, low: true });
    for (const q of [-1, 1]) p.fill(pale, p.star(5, r * 0.09, r * 0.04, { x: q * r * 0.71 }));
    p.text(text, { face: 'black', size: r * 0.3, fit: r * 1.0, y: r * 0.06, colour: main });
    p.fill(main, p.stroke([[-r * 0.2, -r * 0.27], [-r * 0.07, -r * 0.4], [r * 0.2, -r * 0.16]], r * 0.07, { round: false }));
  },
  stamp(p, w, { text, year, small, main }) {
    // a rubber stamp, pressed unevenly and with too little ink
    const h = w * 0.52, own = { finish: 'chalk', alpha: 0.92 }; p.in(0, 0, 0, 1, () => {
      const box = p.rect(w, h, { r: w * 0.035 });
      p.fill(main, p.cut(box, p.grow(box, -w * 0.022)), own);
      p.fill(main, p.cut(p.grow(box, -w * 0.036), p.grow(box, -w * 0.045)), own);
      p.text(text, { face: 'stencil', size: w * 0.17, fit: w * 0.84, y: w * 0.035, colour: main, finish: 'chalk' });
      p.text(small, { face: 'thin', size: w * 0.045, fit: w * 0.84, y: w * 0.185, colour: main, finish: 'chalk' });
      p.text(`${year}-13-32`, { face: 'thin', size: w * 0.07, fit: w * 0.7, y: -w * 0.15, colour: main, finish: 'chalk' });
    });
  },
  dial(p, w, { text, year, small, main, pale }) {
    // the months round the edge, one of them punched out
    const r = w / 2, hole = (k) => { const a = PI / 2 - (TAU * k) / 12; return [r * 0.845 * cos(a), r * 0.845 * sin(a)]; };
    p.fill(pale, p.cut(p.circle(r), p.circle(r * 0.045, ...hole(5).map((v, i) => v * 0.86 + (i ? r * 0.06 : 0)))));
    p.fill(main, p.cut(p.circle(r * 0.97), p.circle(r * 0.72)));
    for (let k = 0; k < 12; k++) {
      const [x, y] = hole(k);
      p.text(String(k || 12), { face: 'black', size: r * 0.14, x, y, colour: pale });
      const a = PI / 2 - (TAU * (k + 0.5)) / 12;
      p.line(pale, [[r * 0.74 * cos(a), r * 0.74 * sin(a)], [r * 0.95 * cos(a), r * 0.95 * sin(a)]], r * 0.012);
    }
    p.text(String(year), { face: 'black', size: r * 0.42, y: -r * 0.2, colour: main });
    p.text(text, { face: 'black', size: r * 0.2, fit: r * 1.05, y: r * 0.24, colour: main });
    p.text(small, { face: 'park', size: r * 0.07, fit: r * 1.1, y: r * 0.44, colour: main });
  },
  tag(p, w, { text, year, small, main, pale }) {
    const h = w * 0.62;
    p.fill(pale, p.rect(w, h, { r: w * 0.03 }));
    p.fill(main, p.rect(w * 0.95, h * 0.3, { y: h * 0.31, r: w * 0.015 }));
    p.text(text, { face: 'black', size: h * 0.17, fit: w * 0.86, y: h * 0.31, colour: pale });
    ['BY', 'WHEN', 'WHY'].forEach((q, k) => {
      const y = h * (0.05 - k * 0.19);
      p.text(q, { face: 'park', size: h * 0.075, x: -w * 0.44, y, align: 'left', colour: main });
      p.line(main, [[-w * 0.26, y - h * 0.055], [w * 0.44, y - h * 0.055]], h * 0.008);
    });
    const pen = { face: 'marker', colour: '#1c3f9a', align: 'left', x: -w * 0.24 };
    p.text(small.replace(/^.*BY /, ''), { ...pen, size: h * 0.1, fit: w * 0.66, y: h * 0.06 });
    p.text(`TUESDAY ${year}`, { ...pen, size: h * 0.1, fit: w * 0.66, y: -h * 0.13 });
    p.text('ASKED NICELY', { ...pen, size: h * 0.1, fit: w * 0.66, y: -h * 0.32 });
  },
};
function inspection({ size: w, takes, colours }) {
  const p = new Pen(w * 1.05, w * 1.05), [main, pale = '#ffffff'] = colours;
  SEALS[takes.kind](
    p, w,
    { text: String(takes.text || 'PASSED'), year: takes.year, small: String(takes.small || 'INSPECTED BY NOBODY'), main, pale }
  );
  return trimmed(p, 0.4);
}

export const labels = { 'speech-bubble': speechBubble, arrows, barcode, 'kill-marks': killMarks, inspection };
