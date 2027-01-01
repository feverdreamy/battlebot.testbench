// Pictures. Drawn in the way of the sign painters: few colours, clear edges, one dark line where it helps.
import { runShape } from '../../cad.js';
import { trimmed } from './letters.js';
import { Pen, evenOdd, fitted, joined, strokeOf } from './pen.js';
import { outlinesOf } from './path.js';

const { PI, cos, sin, max, min, hypot } = Math;
const mirrored = (loops) => loops.map((l) => l.map(([x, y]) => [-x, y]).reverse());

/*
 * A hot rod's fire. The outline runs from the top of the nose out to the tip of the first lick, back into a round notch, out to the next tip,
 * and so on. Everything behind the nose then sways along one slow wave, which is what keeps the licks from crossing.
 */
function fire(p, { long, high, n }) {
  const reach = (k) => long * (k % 2 ? 0.62 : 1) * (1 - 0.13 * Math.abs((k / (n - 1 || 1)) * 2 - 0.9)), row = high / n,
    y = (k) => high / 2 - row * (k + 0.5), line = [];
  const out = (a, b, c, d) => {
    for (let i = 1; i <= 12; i++) {
      const t = i / 12, s = 1 - t;
      line.push([0, 1].map((j) => s * s * s * a[j] + 3 * s * s * t * b[j] + 3 * s * t * t * c[j] + t * t * t * d[j]));
    }
  };
  let at = [0, high / 2]; line.push(at);
  for (let k = 0; k < n; k++) {
    const tip = [reach(k), y(k) + row * 0.12], notch = [long * (0.2 + 0.1 * ((k * 7) % 3) / 2), y(k) - row / 2], r = row * 0.2,
      low = k === n - 1;
    out(at, [at[0] + long * 0.16, at[1] + (k ? row * 0.06 : 0)], [tip[0] - long * 0.24, y(k) + row * 0.3], tip);
    const back = low ? [0, -high / 2] : [notch[0] + r, notch[1] + r * 0.9];
    out(
      tip, [tip[0] - long * 0.26, y(k) - row * 0.24], [back[0] + long * (low ? 0.2 : 0.1), back[1] + (low ? 0 : row * 0.05)], back
    );
    if (low) break;
    for (let i = 1; i < 8; i++) {
      const a = PI / 2 + (i / 8) * PI;
      line.push([notch[0] + r + r * 1.25 * cos(a), notch[1] + r * 0.9 * sin(a)]);
    }
    at = [notch[0] + r, notch[1] - r * 0.9]; line.push(at);
  }
  const sway = ([x, v]) => {
    const t = max(0, x / long - 0.1);
    return [x - long / 2, v + high * (0.17 * sin(t * 5.4) * t ** 0.7 + 0.16 * t * t)];
  };
  return p.cut([line.map(sway).reverse()]);
}

const flames = ({ size, takes, colours }) => {
  const high = size * takes.high, p = new Pen(size * 1.04, high * 1.6), n = max(2, min(9, Math.round(takes.licks))),
    [inner, middle, outer] = colours, shape = fire(p, { long: size, high, n }), row = high / n;
  p.fill('#1b0d0a', p.grow(shape, size * 0.005), { finish: 'gloss' }); p.fill(outer, shape, { finish: 'gloss' });
  p.fill(middle, p.grow(shape, -row * 0.1), { finish: 'gloss', fade: [[-size * 0.05, 0], [size * 0.44, 0]] });
  p.fill(inner, p.grow(shape, -row * 0.17), { finish: 'gloss', fade: [[-size * 0.48, 0], [size * 0.02, 0]] });
  return { ...trimmed(p), heads: true };
};

const angryEye = ({ size, colours }) => {
  const [white, iris, dark] = colours, w = size, h = size * 0.62, p = new Pen(w, h);
  const outline = p.blob(
    [[-w * 0.47, -h * 0.02], [-w * 0.2, -h * 0.36], [w * 0.2, -h * 0.38], [w * 0.46, -h * 0.05], [w * 0.4, h * 0.2]]
  ),
    lid = p.poly([-w * 0.56, h * 0.16], [w * 0.52, h * 0.52], [w * 0.52, h * 0.8], [-w * 0.56, h * 0.8]);
  const eye = p.cut(outline, p.poly([-w * 0.6, h * 0.02], [w * 0.6, h * 0.34], [w * 0.6, h], [-w * 0.6, h]));
  p.fill(dark, p.grow(eye, size * 0.045)); p.fill(white, eye);
  p.within(eye, () => {
    p.fill(iris, p.circle(h * 0.31, -w * 0.05, -h * 0.02));
    p.fill(dark, p.circle(h * 0.17, -w * 0.05, -h * 0.02));
    p.fill('#ffffff', p.circle(h * 0.06, -w * 0.09, h * 0.07));
  });
  p.fill(
    dark,
    p.both(
      lid,
      p.blob(
        [
          [-w * 0.5, -h * 0.06], [-w * 0.1, h * 0.08], [w * 0.5, h * 0.28], [w * 0.5, h * 0.52], [w * 0.05, h * 0.42],
          [-w * 0.42, h * 0.16]
        ]
      )
    )
  );
  return { ...trimmed(p), heads: true };
};

const sharkMouth = ({ size, takes, colours }) => {
  const [white, red, dark] = colours, w = size, h = size * 0.4, p = new Pen(w, h), n = max(4, Math.round(takes.teeth));
  const upper = p.curve([[-w * 0.48, h * 0.04], [-w * 0.2, h * 0.3], [w * 0.14, h * 0.3], [w * 0.46, h * 0.46]], 14),
    lower = p.curve([[w * 0.46, h * 0.46], [w * 0.2, -h * 0.18], [-w * 0.16, -h * 0.42], [-w * 0.48, h * 0.04]], 14),
    mouth = [[...upper, ...lower.slice(1, -1)]].map((l) => l.reverse());
  p.fill(dark, p.grow(mouth, size * 0.016), { finish: 'gloss' }); p.fill(red, mouth, { finish: 'gloss' });
  const at = (line, t) => {
    const k = min(line.length - 2, Math.floor(t * (line.length - 1))), f = t * (line.length - 1) - k;
    return [0, 1].map((j) => line[k][j] * (1 - f) + line[k + 1][j] * f);
  };
  const jaw = (line, way) => {
    for (let k = 0; k < n; k++) {
      const a = at(line, (k + 0.02) / n), b = at(line, (k + 0.98) / n), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        big = hypot(b[0] - a[0], b[1] - a[1]) * (1.15 + 0.25 * sin((PI * k) / n)), tip = [m[0] - big * 0.12, m[1] + way * big];
      p.fill(white, [way > 0 ? [a, b, tip] : [a, tip, b]], { finish: 'gloss' });
    }
  };
  p.within(mouth, () => { jaw(upper, -1); jaw([...lower].reverse(), 1); });
  return { ...trimmed(p), heads: true };
};

function skull(p, s, colour) {
  const head = p.join(p.ellipse(s * 0.42, s * 0.37, 0, s * 0.1), p.rect(s * 0.44, s * 0.26, { y: -s * 0.24, r: s * 0.07 })),
    eyes = [-1, 1].map((k) => p.ellipse(s * 0.125, s * 0.115, k * s * 0.17, s * 0.03, k * 14));
  const nose = p.blob([[0, -s * 0.06], [s * 0.05, -s * 0.15], [0, -s * 0.125], [-s * 0.05, -s * 0.15]]),
    gaps = [-1.5, -0.5, 0.5, 1.5].map((k) => p.rect(s * 0.02, s * 0.13, { x: k * s * 0.095, y: -s * 0.33 }));
  p.fill(colour, p.cut(head, ...eyes, nose, ...gaps, p.rect(s * 0.5, s * 0.018, { y: -s * 0.27 })));
}
const skullAndBones = ({ size, colours }) => {
  const p = new Pen(size, size * 1.05), s = size;
  for (const k of [-1, 1])
    p.in(
      0, -s * 0.34, k * 32, 1,
      () => p.fill(
        colours[0],
        p.cut(
          p.join(
            p.rect(s * 0.86, s * 0.07),
            ...[-1, 1].flatMap((e) => [p.circle(s * 0.062, e * s * 0.43, s * 0.045), p.circle(s * 0.062, e * s * 0.43, -s * 0.045)])
          )
        )
      )
    );
  const q = new Pen(size, size);
  skull(q, s * 0.86, '#000');
  const head = p.grow(q.layers[0].loops.filter((l) => l.length > 40).slice(0, 1), s * 0.03);
  const bones = p.layers.map((l) => l.loops);
  p.layers = [];
  for (const b of bones) p.fill(colours[0], p.cut(b, head.map((l) => l.map(([x, y]) => [x, y + s * 0.08]))));
  p.in(0, s * 0.08, 0, 1, () => skull(p, s * 0.86, colours[0]));
  return trimmed(p);
};

const bang = ({ size, takes, colours }) => {
  const [fill, edge, dark] = colours, p = new Pen(size, size * 0.72), spikes = 15,
    ring = (k) => [Array.from({ length: spikes * 2 }, (_, i) => {
    const a = (PI * i) / spikes + 0.1, r = (i % 2 ? 0.62 : 0.94 + 0.16 * sin(i * 5.1)) * k;
    return [cos(a) * r * size * 0.46, sin(a) * r * size * 0.32];
  })];
  const body = ring(1);
  p.fill(dark, body.map((l) => l.map(([x, y]) => [x + size * 0.02, y - size * 0.025])));
  p.fill(edge, body);
  p.fill(fill, ring(0.86));
  p.text(
    takes.text || 'BANG!',
    {
      face: 'black', size: size * 0.19, fit: size
        * 0.56, slant: 10, turn: 6, colour: '#ffffff', outline: [size * 0.016, dark], shadow: [
        size * 0.018, -size * 0.018, dark
      ], space: 0.03
    }
  );
  return trimmed(p);
};

// Black drawings on a yellow triangle, on a field 100 wide
const SIGNS = {
  bolt: (p) => p.poly([6, 26], [-15, -4], [-2, -4], [-8, -26], [16, 6], [3, 6]),
  blade: (p) => p.cut(p.join(p.circle(19), ...Array.from({ length: 8 }, (_, k) => {
    const a = (k * PI) / 4;
    return [
      [[19 * cos(a - 0.24), 19 * sin(a - 0.24)], [25 * cos(a + 0.2), 25 * sin(a + 0.2)], [18 * cos(a + 0.3), 18 * sin(a + 0.3)]]
    ];
  })), p.circle(5)),
  hand: (p) => p.join(
    p.stroke([[-20, -10], [2, -10]], 11), ...[-14, -5, 4].map((x, k) => p.stroke([[x - 4, -8], [x, 8 + 4 * sin(k + 1)]], 6.4)),
    p.stroke([[-16, 20], [22, 2]], 3.4)
  ),
  hot: (p) => p.join(
    p.rect(44, 5, { y: -18 }),
    ...[-13, 0, 13].map((x) => p.stroke(p.curve([[x, -10], [x + 5, -2], [x - 5, 8], [x, 18]]), (t) => 4.6 * (1 - t * 0.6)))
  ),
  eye: (p) => p.cut(p.join(p.ellipse(26, 14)), p.cut(p.ellipse(21, 9.5), p.circle(8))),
  duck: (p) => p.join(
    p.ellipse(19, 11, -3, -9), p.circle(9.5, 9, 9), p.poly([16, 12], [28, 7], [16, 4]), p.poly([-20, -8], [-28, 6], [-10, 0])
  ),
  bang: (p) => p.join(p.stroke([[0, 22], [0, -6]], (t) => 11 - t * 5), p.circle(4.4, 0, -19)),
};
const warning = ({ size, takes, colours }) => {
  const [yellow, black] = colours, p = new Pen(size * 1.1, size * 1.35), k = size / 100,
    tri = (r, round) => p.grow(p.ngon(3, r - round * 1.9), round);
  p.in(0, 0, 0, k, () => {
    p.fill(black, tri(60, 7)); p.fill(yellow, tri(52, 4.5)); p.in(0, -4, 0, 0.92, () => p.fill(black, SIGNS[takes.sign](p)));
    if (takes.text) {
      p.fill(yellow, p.rect(104, 20, { y: -46, r: 3 }));
      p.text(takes.text, { size: 11, y: -46, fit: 94, colour: black, face: 'black' });
    }
  });
  return trimmed(p);
};

const hazard = ({ size, takes, colours }) => {
  const high = max(6, size * takes.high), p = new Pen(size, high), step = high * 1.05,
    lean = Math.tan((takes.lean * PI) / 180) * high;
  p.fill(colours[0], p.rect(size, high));
  p.within(p.rect(size, high), () => {
    for (let x = -size / 2 - lean - step; x < size / 2 + step; x += step * 2)
      p.fill(colours[1], p.poly([x, -high / 2], [x + step, -high / 2], [x + step + lean, high / 2], [x + lean, high / 2]));
  });
  return p.done();
};

// Firms that never were. Each draws on a field 100 wide
const FIRMS = {
  oxdaughters(p) {
    p.fill('#7a1a14', p.rect(100, 40, { r: 20 }));
    p.fill('#f4e9cf', p.cut(p.rect(95, 35, { r: 17.5 }), p.rect(92, 32, { r: 16 })));
    p.text('OX & DAUGHTERS', { face: 'park', size: 9, y: 4, fit: 80, colour: '#f4e9cf' });
    p.text('FASTENERS SINCE THURSDAY', { size: 3.8, y: -7.5, fit: 70, colour: '#f4e9cf' });
  },
  halfpint(p) {
    p.fill('#0e6b7a', p.rect(100, 34, { r: 3 }));
    p.fill(
      '#ffffff', p.join(p.poly([-44, 10], [-28, 10], [-31, -11], [-41, -11]), p.cut(p.circle(6, -27, 1), p.circle(3.6, -27, 1)))
    );
    p.fill('#f2b01e', p.poly([-42.9, 2], [-29.1, 2], [-31.6, -9.5], [-40.4, -9.5]));
    p.text('HALFPINT', { face: 'racer', size: 13, x: 13, y: 3.5, fit: 66, colour: '#ffffff' });
    p.text('SMALL MOTORS, LARGE BILLS', { size: 3.4, x: 13, y: -9.5, fit: 64, colour: '#ffffff' });
  },
  tallow(p) {
    p.fill('#f2c81e', p.poly([-50, -16], [44, -16], [50, 16], [-44, 16]));
    p.fill('#15161c', p.poly([-33, 13], [-42, -1], [-36, -1], [-40, -13], [-27, 3], [-33, 3]));
    p.text('TALLOW', { face: 'black', size: 15, x: 9, y: 3, slant: 10, fit: 66, colour: '#15161c' });
    p.text('BATTERIES. MOSTLY FINE', { size: 3.8, x: 7, y: -10, fit: 62, colour: '#15161c' });
  },
  ninetoes(p) {
    p.fill('#f4f1ea', p.circle(30));
    p.fill('#c8141f', p.cut(p.circle(28), p.circle(24.5)));
    p.fill(
      '#15161c',
      p.join(p.blob([[-13, -9], [15, -9], [16, -3], [4, 1], [2, 13], [-12, 13], [-10, 2]]), p.rect(31, 3, { x: 1, y: -10.5 }))
    );
    p.text('NINE TOES', { size: 6, y: 18.5, fit: 34, colour: '#15161c' });
    p.text('SAFETY BOOTS', { size: 4.6, y: -18, fit: 32, colour: '#c8141f' });
  },
  grumm(p) {
    p.fill('#17306b', p.rect(100, 26));
    p.fill('#c9ccd2', p.poly([-50, -13], [-22, -13], [-12, 13], [-50, 13]));
    p.fill('#17306b', p.cut(p.circle(9, -34, 0), p.circle(4, -34, 0)));
    p.text('GRUMM', { face: 'black', size: 13, x: 18, y: 2.5, space: 0.12, colour: '#ffffff', fit: 56 });
    p.text('HYDRAULICS', { size: 3.6, x: 18, y: -8.6, space: 0.3, colour: '#c9ccd2' });
  },
  moth(p) {
    p.fill('#ffffff', p.rect(74, 50, { r: 5 }));
    const wing = p.blob([[2, 14], [26, 19], [29, 5], [14, -3], [22, -12], [12, -15], [2, -4]]);
    p.fill('#3a2a6b', p.join(wing, mirrored(wing), p.ellipse(3, 14, 0, 2)));
    for (const k of [-1, 1]) p.fill('#f2b01e', p.circle(3.4, k * 17, 9));
    p.text('MOTH ELECTRIC', { size: 5, y: -20, fit: 58, colour: '#3a2a6b' });
  },
};
const OTHERS = {
  slab: ['SLAB', 'BEARINGS THAT BEAR', '#3b3f46', '#f4f1ea'], pickle: ['PICKLE', 'RACING OIL', '#3f7d2a', '#f2e86a'],
  dent: ['DENT & SON', 'PANEL BEATERS', '#c8141f', '#ffffff'], wobble: ['WOBBLE', 'WHEEL BALANCING', '#f07a12', '#15161c'],
  norefund: ['NO REFUND', 'FIREWORKS', '#15161c', '#ff4d2a'], gravel: ['GRAVEL FM', 'ALL NOISE, ALL DAY', '#2a5fc0', '#ffd23f']
};
function firm(p, name) {
  if (FIRMS[name]) return FIRMS[name](p);
  const [title, line, ground, ink] = OTHERS[name];
  p.fill(ground, p.rect(100, 34, { r: 4 }));
  p.fill(ink, p.cut(p.rect(96, 30, { r: 3 }), p.rect(94.6, 28.6, { r: 2.4 })));
  p.text(title, { face: 'black', size: 14, y: 3.4, fit: 84, colour: ink });
  p.text(line, { size: 4, y: -9.4, fit: 80, colour: ink });
}
const sponsor = ({ size, takes }) => {
  const p = new Pen(size, size);
  p.in(0, 0, 0, size / 100, () => firm(p, takes.firm));
  const cut = p.layers.flatMap((l) => l.loops).filter((l) => l.length > 3);
  const own = p.layers;
  p.layers = [];
  p.fill('#ffffff', p.grow(cut, size * 0.016));
  p.layers.push(...own);
  return trimmed(p);
};
const sponsors = ({ size, takes }) => {
  const names = [...Object.keys(FIRMS), ...Object.keys(OTHERS)].slice(0, max(1, min(12, Math.round(takes.count_of)))),
    cols = names.length > 3 ? 2 : 1, w = size / cols, rows = Math.ceil(names.length / cols), p = new Pen(size, rows * w * 0.56);
  names.forEach(
    (name, k) => p.in(
      (k % cols - (cols - 1) / 2) * w, ((rows - 1) / 2 - Math.floor(k / cols)) * w * 0.56, 0,
      (w * 0.9) / 100 * (/ninetoes|moth/.test(name) ? 0.78 : 1), () => firm(p, name)
    )
  );
  return trimmed(p);
};

const splat = ({ size, colours, rnd }) => {
  const p = new Pen(size, size), arms = 9, parts = [p.blob(Array.from({ length: 14 }, (_, k) => {
    const a = (2 * PI * k) / 14, r = size * (0.17 + 0.05 * rnd());
    return [r * cos(a), r * sin(a)];
  }))];
  for (let k = 0; k < arms; k++) {
    const a = (2 * PI * (k + rnd() * 0.7)) / arms, far = size * (0.24 + 0.2 * rnd()), t = size * (0.02 + 0.03 * rnd());
    parts.push(
      strokeOf(
        [[0, 0], [far * 0.6 * cos(a), far * 0.6 * sin(a)], [far * cos(a), far * sin(a)]],
        (q) => size * 0.16 * (1 - q) ** 2 + t * 0.8
      ),
      p.circle(t, far * cos(a), far * sin(a))
    );
    if (rnd() > 0.4) parts.push(p.circle(t * 0.5, far * 1.16 * cos(a), far * 1.16 * sin(a)));
  }
  p.fill(colours[0], p.join(...parts), { finish: 'wet' }); return trimmed(p);
};

/** paths: [['#colour', 'M…'], …] all on one field, or code that draws one flat shape, or [['#colour', 'code'], …] */
const own = ({ size, takes, colours }) => {
  const list = typeof takes.paths === 'string' ? [[colours[0], takes.paths]] : takes.paths ?? [],
    codes = Array.isArray(takes.code) ? takes.code : takes.code ? [[colours[0], takes.code]] : [], drawn = [];
  if (list.length > 60) throw new Error(`A drawing takes at most 60 paths. There are ${list.length}.`);
  for (const one of list) {
    const [colour, d] = Array.isArray(one) ? one : [colours[0], one];
    const { d: path = d, width } = typeof d === 'object' && d ? d : {};
    const loops = outlinesOf(String(path));
    if (width) drawn.push({ colour, loops: joined(...loops.map((l) => strokeOf(l, Number(width)))) });
    else if (loops.length) drawn.push({ colour, loops: evenOdd(loops) });
  }
  for (const [colour, code] of codes) {
    const made = runShape(String(code));
    if (!made.ok) throw new Error(`Your drawing: ${made.error}`);
    if (!made.flat) throw new Error('Your drawing is a solid. Leave it flat: rect, circle, poly, text, and no push.');
    try {
      drawn.push({ colour, loops: made.flat.toPolygons().map((l) => l.map(([x, y]) => [x, y])) });
    } finally { made.flat.delete(); }
  }
  const all = drawn.flatMap((d) => d.loops);
  if (!all.length) throw new Error('own-drawing is empty. Give paths: [["#c8141f", "M0 0 L20 0 L10 18 Z"]] or code: "circle(20)".');
  const box = takes.view ? [[takes.view[0], -takes.view[1]], [takes.view[0] + takes.view[2], -takes.view[1] - takes.view[3]]]
    : [
      [min(...all.flat().map((q) => q[0])), min(...all.flat().map((q) => q[1]))],
      [max(...all.flat().map((q) => q[0])), max(...all.flat().map((q) => q[1]))]
    ];
  const frame = [[box[0], [box[1][0], box[0][1]], box[1], [box[0][0], box[1][1]]]], scale = fitted([...frame, ...all], size, 1e6),
    p = new Pen(size, size);
  let at = 1;
  for (const { colour, loops } of drawn) {
    p.fill(colours[Number(colour)] ?? colour, scale.slice(at, at + loops.length));
    at += loops.length;
  }
  return trimmed(p, 0.5);
};

/** What the name of a picture says: 'pic-800x600-3f9a2c1d5e6f7a8b' is 800 wide and 600 high. The rest is a mark of its bytes (server/decals.js) */
const NAMED = /^pic-(\d{1,5})x(\d{1,5})-[0-9a-f]{16}$/;
const picture = ({ size, takes }) => {
  const [, w, h] = NAMED.exec(takes.picture) ?? [];
  if (!(w > 0 && h > 0)) throw new Error(takes.picture ? 'own-picture goes by the id of a picture that has been brought: "pic-…". dress {"looks": [{"use": "own-picture", "picture": "https://… or the path of a file", …}]} brings it, puts it on and tells you its id.' : 'own-picture needs a picture: "picture": an https address, the full path of a file on this computer, or the id of one you have brought before.');
  // round: the largest disc out of the middle. Only the workshop knows what is on it, so here it is one white sheet of the right size
  const round = takes.cut === 'round', k = size / (round ? min(w, h) : max(w, h)), p = round ? new Pen(size, size) : new Pen(w * k, h * k);
  p.fill('#f3f1ea', round ? p.circle(size / 2) : p.rect(p.w, p.h, { r: takes.cut === 'rounded' ? 0.09 * min(p.w, p.h) : 0 }));
  return { ...p.done(), mirrors: false, picture: { id: takes.picture, w: w * k, h: h * k } };
};

export const stickers = {
  flames, 'eyes-angry': angryEye, 'shark-teeth-sticker': sharkMouth, 'skull-sticker': skullAndBones, 'cartoon-bang': bang, warning,
    'hazard-stripe': hazard, sponsor, 'sponsor-patch': sponsors, splat, 'own-drawing': own, 'own-picture': picture,
};
