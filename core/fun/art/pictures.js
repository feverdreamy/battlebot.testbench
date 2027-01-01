// Nose art and comic strips, in the way of the sign painters: a dark line round everything, flat colour, one light and one shade.
import { trimmed } from './letters.js';
import { mix } from './marks.js';
import { Pen } from './pen.js';
import { mark } from './signs.js';

const { PI, ceil, cos, floor, max, min, round, sin } = Math, TAU = 2 * PI, GLOSS = { finish: 'gloss' };
const shifted = (shape, x, y, q = 1) => shape.map((l) => l.map(([a, b]) => [a * q + x, b * q + y]));
const linesOf = (text, most) => String(text ?? '').split('|').map((t) => t.trim()).filter(Boolean).slice(0, most);

/*
 * The words of a pen for lengths in units of q mm. So a thing can be drawn in proportions and is still made of curves fine
 * enough for its real size, which a scaled frame would not do
 */
const inUnits = (p, q) => {
  const pt = ([x, y]) => [x * q, y * q], pts = (l) => l.map(pt), wide = (w) => (typeof w === 'function' ? (t) => w(t) * q : w * q);
  const u = {
    circle: (r, x = 0, y = 0) => p.circle(r * q, x * q, y * q), ellipse: (a, b, x = 0, y = 0, turn = 0) => p.ellipse(
      a * q, b * q, x * q, y * q, turn
    ),
    rect: (w, h, { x = 0, y = 0, r = 0 } = {}) => p.rect(
      w * q, h * q, { x: x * q, y: y * q, r: r * q }
    ), poly: (...l) => p.poly(...pts(l)),
    blob: (l) => p.blob(pts(l), 9), curve: (l) => p.curve(l, 12), stroke: (l, w, o) => p.stroke(pts(l), wide(w), o),
    join: (...s) => p.join(...s), cut: (...s) => p.cut(...s), both: (a, b) => p.both(a, b), grow: (a, mm) => p.grow(a, mm * q),
    shift: (s, x, y) => s.map(
      (l) => l.map(([a, b]) => [a + x * q, b + y * q])
    ), mirror: (s) => s.map((l) => l.map(([x, y]) => [-x, y]).reverse()),
    fill: (c, s, o = {}) => p.fill(
      c, s, o.fade ? { ...o, fade: pts(o.fade) } : o
    ), line: (c, l, w, o) => p.line(c, pts(l), wide(w), o),
    text: (t, o) => p.text(
      t, { ...o, size: o.size * q, x: (o.x ?? 0) * q, y: (o.y ?? 0) * q, outline: o.outline && [o.outline[0] * q, o.outline[1]] }
    ),
    within: (s, draw) => p.within(s, () => draw(u)), in: (x, y, turn, k, draw) => p.in(x * q, y * q, turn, k, () => draw(u)),
  };
  return u;
};

// ---- nose art ----------------------------------------------------------------------------------------------------

/** What flies. Each about 1 wide round the middle: its edge, and what is painted on it (u: mm for 1) */
const BODIES = {
  kettle: {
    pot: (p) => p.blob(
      [
        [-0.38, -0.37], [0, -0.41], [0.38, -0.37], [0.47, -0.12], [0.33, 0.13], [0.14, 0.23], [-0.14, 0.23], [-0.33, 0.13],
        [-0.47, -0.12]
      ]
    ),
    spout: (p) => p.blob(
      [[-0.33, -0.2], [-0.5, -0.02], [-0.6, 0.16], [-0.7, 0.21], [-0.66, 0.28], [-0.53, 0.25], [-0.42, 0.13], [-0.26, 0.08]]
    ),
    grip: (p) => p.cut(
      p.stroke(p.curve([[-0.3, 0.12], [-0.34, 0.42], [-0.16, 0.6], [0.16, 0.6], [0.34, 0.42], [0.3, 0.12]]), 0.07),
      p.rect(2, 1, { y: -0.36 })
    ),
    lid: (p) => p.join(p.ellipse(0.19, 0.075, 0, 0.23), p.circle(0.05, 0, 0.335), p.rect(0.045, 0.08, { y: 0.285 })),
    edge(p) { return p.join(this.pot(p), this.spout(p), this.grip(p), this.lid(p)); },
    paint(p, [, red], ink) {
      const wood = p.stroke(p.curve([[-0.2, 0.585], [0, 0.63], [0.2, 0.585]]), 0.105);
      p.fill(ink, p.grow(wood, 0.016), GLOSS);
      p.fill(red, wood, GLOSS);
      p.fill(ink, p.grow(this.lid(p), 0.013), GLOSS);
      p.fill(red, this.lid(p), GLOSS);
      p.fill('#ffffff', p.circle(0.016, -0.017, 0.35), { ...GLOSS, alpha: 0.8 });
      p.fill(ink, p.stroke(p.curve([[-0.3, 0.06], [-0.4, -0.06], [-0.38, -0.21]]), 0.015), GLOSS);
      // it boils
      for (const [x, y, r] of [[-0.78, 0.36, 0.05], [-0.87, 0.45, 0.065], [-0.8, 0.56, 0.05]]) {
        p.fill(ink, p.circle(r + 0.014, x, y), GLOSS);
        p.fill('#ffffff', p.circle(r, x, y), GLOSS);
      }
    },
  },
  toaster: {
    edge: (p) => p.join(
      p.rect(0.94, 0.62, { y: -0.08, r: 0.15 }),
      ...[-0.17, 0.17].map((x) => p.join(p.rect(0.27, 0.36, { x, y: 0.3, r: 0.06 }), p.rect(0.32, 0.14, { x, y: 0.43, r: 0.07 }))),
      p.rect(0.12, 0.08, { x: 0.5, y: 0.02, r: 0.03 }), p.rect(0.8, 0.07, { y: -0.41, r: 0.02 })
    ),
    paint(p, [, red], ink) {
      for (const x of [-0.17, 0.17]) {
        const slice = p.join(p.rect(0.27, 0.36, { x, y: 0.3, r: 0.06 }), p.rect(0.32, 0.14, { x, y: 0.43, r: 0.07 }));
        p.within(p.rect(2, 1, { y: 0.735 }), () => {
          p.fill(ink, p.grow(slice, 0.014), GLOSS);
          p.fill('#a8632a', slice, GLOSS);
          p.fill('#e8bd78', p.grow(slice, -0.035), GLOSS);
        });
      }
      p.fill(red, p.join(p.rect(0.12, 0.08, { x: 0.5, y: 0.02, r: 0.03 }), p.rect(0.8, 0.07, { y: -0.41, r: 0.02 })), GLOSS);
      p.fill(ink, p.rect(0.018, 0.3, { x: 0.41, y: -0.06, r: 0.009 }), GLOSS);
      p.fill(ink, p.rect(0.76, 0.014, { y: 0.17 }), GLOSS);
    },
  },
  anvil: {
    edge: (p) => p.poly(
      [-0.62, 0.26], [-0.46, 0.13], [-0.27, 0.06], [-0.2, -0.04], [-0.17, -0.2], [-0.36, -0.29], [-0.36, -0.41], [0.36, -0.41],
      [0.36, -0.29], [0.19, -0.2], [0.21, -0.02], [0.34, 0.08], [0.5, 0.12], [0.5, 0.33], [-0.24, 0.33], [-0.3, 0.27]
    ),
    paint(p, [, red], ink) {
      p.fill(red, p.rect(0.7, 0.045, { x: 0.13, y: 0.305 }), GLOSS);
      p.fill(ink, p.rect(0.05, 0.05, { x: 0.4, y: 0.305 }), GLOSS);
    },
  },
  brick: {
    edge: (p) => p.poly([-0.5, -0.32], [0.38, -0.36], [0.52, -0.22], [0.52, 0.2], [-0.36, 0.26], [-0.5, 0.12]),
    paint(p, [main], ink) {
      p.fill(mix(main, '#ffffff', 0.22), p.poly([-0.5, 0.12], [0.38, 0.07], [0.52, 0.2], [-0.36, 0.26]), GLOSS);
      p.fill(mix(main, '#000000', 0.25), p.poly([0.38, -0.36], [0.52, -0.22], [0.52, 0.2], [0.38, 0.07]), GLOSS);
      p.line(ink, [[-0.5, 0.12], [0.38, 0.07], [0.52, 0.2]], 0.014, GLOSS);
      p.line(ink, [[0.38, 0.07], [0.38, -0.36]], 0.014, GLOSS);
      for (const [x, y] of [[-0.12, 0.185], [0.1, 0.173], [0.32, 0.16]]) p.fill(ink, p.ellipse(0.055, 0.017, x, y, -4), GLOSS);
    },
  },
  mug: {
    edge: (p) => p.join(
      p.poly([-0.36, 0.3], [-0.33, -0.36], [-0.27, -0.41], [0.27, -0.41], [0.33, -0.36], [0.36, 0.3]),
      p.ellipse(0.36, 0.08, 0, 0.3), p.cut(p.ellipse(0.24, 0.23, 0.36, -0.02), p.ellipse(0.145, 0.135, 0.36, -0.02))
    ),
    paint(p, [, red], ink) {
      p.fill(ink, p.ellipse(0.33, 0.062, 0, 0.3), GLOSS);
      p.fill('#6a3a1c', p.ellipse(0.3, 0.045, 0, 0.288), GLOSS);
      p.fill(red, p.poly([-0.355, 0.17], [0.355, 0.17], [0.352, 0.09], [-0.352, 0.09]), GLOSS);
      for (const x of [-0.13, 0.03, 0.18])
        p.fill(
          '#ffffff',
          p.stroke(
            p.curve([[x, 0.4], [x + 0.05, 0.5], [x - 0.03, 0.6], [x + 0.03, 0.72]]),
            (t) => 0.045 * sin(PI * min(1, t + 0.06)) + 0.006
          ),
          { ...GLOSS, alpha: 0.85 }
        );
    },
  },
  boot: {
    edge: (p) => p.blob(
      [
        [-0.12, 0.44], [0.3, 0.44], [0.31, 0.1], [0.38, -0.14], [0.4, -0.4], [0.1, -0.42], [-0.52, -0.42], [-0.6, -0.2],
        [-0.34, -0.06], [-0.17, 0.08]
      ]
    ),
    paint(p, [, red], ink) {
      p.within(this.edge(p), () => {
        p.fill(ink, p.rect(1.4, 0.1, { y: -0.41 }), GLOSS);
        p.fill(red, p.rect(0.6, 0.1, { x: 0.1, y: 0.4 }), GLOSS);
      });
      for (let k = 0; k < 4; k++) {
        const [x, y] = [-0.14 + k * 0.012 - (k > 2 ? 0.12 : 0), 0.26 - k * 0.1];
        p.line(red, [[x - 0.03, y - 0.02], [x + 0.13, y + 0.04]], 0.026, GLOSS);
      }
    },
  },
};
const FACE = {
  cross(p, ink, [white]) {
    for (const q of [-1, 1]) {
      const eye = p.cut(
        p.ellipse(0.095, 0.085, q * 0.125, -0.0), p.poly([q * 0.0, 0.035], [q * 0.3, 0.13], [q * 0.3, 0.3], [q * 0.0, 0.3])
      );
      p.fill(white, eye, GLOSS);
      p.fill(ink, p.circle(0.036, q * 0.1, -0.02), GLOSS);
      p.fill(ink, p.stroke([[q * 0.02, 0.025], [q * 0.24, 0.12]], (t) => 0.05 - 0.02 * t), GLOSS);
    }
    const mouth = p.blob([[-0.17, -0.19], [0, -0.155], [0.17, -0.19], [0.15, -0.265], [0, -0.24], [-0.15, -0.265]]);
    p.fill(ink, p.grow(mouth, 0.012), GLOSS);
    p.fill(white, mouth, GLOSS);
    p.within(mouth, () => {
      for (const x of [-0.09, 0, 0.09]) p.fill(ink, p.rect(0.011, 0.2, { x, y: -0.21 }), GLOSS);
      p.fill(ink, p.rect(0.4, 0.01, { y: -0.21 }), GLOSS);
    });
  },
  asleep(p, ink, [white]) {
    for (const q of [-1, 1]) {
      p.fill(ink, p.stroke(p.curve([[q * 0.05, 0.0], [q * 0.13, -0.05], [q * 0.21, 0.0]]), 0.022), GLOSS);
      for (const t of [0.08, 0.13, 0.18]) p.line(ink, [[q * t, -0.035], [q * (t + 0.012), -0.07]], 0.012, GLOSS);
    }
    p.fill(ink, p.circle(0.05, 0, -0.18), GLOSS);
    [[0.3, 0.42, 0.1], [0.42, 0.55, 0.13], [0.56, 0.7, 0.17]].forEach(
      ([x, y, size]) => p.text('Z', { face: 'black', size, x, y, slant: 14, colour: white, outline: [0.016, ink], finish: 'gloss' })
    );
  },
  cheeky(p, ink, [white, red]) {
    p.fill(white, p.ellipse(0.1, 0.105, -0.13, 0.01), GLOSS);
    p.fill(ink, p.circle(0.05, -0.105, 0.015), GLOSS);
    p.fill(white, p.circle(0.017, -0.12, 0.035), GLOSS);
    p.fill(ink, p.stroke(p.curve([[0.05, 0.03], [0.14, 0.0], [0.23, 0.045]]), 0.026), GLOSS);
    p.fill(ink, p.stroke(p.curve([[-0.24, 0.13], [-0.13, 0.16], [-0.05, 0.135]]), 0.022), GLOSS);
    const grin = p.blob([[-0.17, -0.11], [0, -0.16], [0.18, -0.09], [0.1, -0.24], [-0.06, -0.25]]);
    p.fill(ink, grin, GLOSS);
    p.within(grin, () => p.fill(red, p.ellipse(0.085, 0.07, 0.05, -0.26), GLOSS));
    p.fill(red, p.join(p.rect(0.1, 0.09, { x: 0.06, y: -0.25, r: 0.05 }), p.circle(0.05, 0.06, -0.285)), GLOSS);
    p.line(ink, [[0.06, -0.22], [0.062, -0.29]], 0.01, GLOSS);
  },
  calm(p, ink, [white]) {
    for (const q of [-1, 1]) {
      p.fill(white, p.ellipse(0.075, 0.09, q * 0.12, 0.01), GLOSS);
      p.fill(ink, p.ellipse(0.036, 0.05, q * 0.115, 0.0), GLOSS);
      p.fill(white, p.circle(0.014, q * 0.115 - 0.012, 0.022), GLOSS);
    }
    p.fill(ink, p.stroke(p.curve([[-0.13, -0.15], [0, -0.21], [0.13, -0.15]]), 0.024), GLOSS);
  },
};
/** One wing to the left, feather by feather: what one feather leaves of the next is painted, the rest is line */
function wing(p, t) {
  const all = [], feather = (x, y, long, a, wide) => {
    const [c, s] = [cos(a), sin(a)], at = (u, v) => [x + c * long * u - s * long * v, y + s * long * u + c * long * v];
    all.push(
      p.stroke(
        p.curve([at(0, 0), at(0.35, 0.05), at(0.75, 0.04), at(1, -0.03)]),
        (q) => wide * (0.62 + 0.62 * sin(PI * min(1, q * 0.72 + 0.12)) - 0.42 * q)
      )
    );
  };
  // long ones along its edge, then two rows of shorter ones that cover their quills
  for (let k = 0; k < 7; k++) feather(-0.16 - k * 0.05, -0.1 + k * 0.052, 0.5 + 0.052 * k, PI * (1.1 - 0.052 * k), 0.13);
  for (let k = 0; k < 6; k++) feather(-0.16 - k * 0.055, -0.04 + k * 0.055, 0.3 + 0.014 * k, PI * (1.08 - 0.056 * k), 0.12);
  for (let k = 0; k < 4; k++) feather(-0.12 - k * 0.08, 0.03 + k * 0.075, 0.17 + 0.01 * k, PI * (1.02 - 0.06 * k), 0.12);
  const seen = all.map((f, k) => p.cut(p.grow(f, -t * 0.5), ...all.slice(k + 1).map((g) => p.grow(g, t * 0.5))));
  return { whole: p.join(...all), seen: seen.flat(), first: seen.slice(0, 7).flat() };
}
/** A band along a circle, and its two folded ends */
function ribbon(p, { w, h, R, y, colour, ink, text, face, t }) {
  const arc = (x0, x1, lo, hi, n = 18) => {
    const at = (x, r) => [(R + r) * sin(x / R), y + (R + r) * cos(x / R) - R],
      line = Array.from({ length: n + 1 }, (_, k) => x0 + ((x1 - x0) * k) / n);
    return p.poly(...line.map((x) => at(x, lo)), ...line.reverse().map((x) => at(x, hi)));
  };
  for (const q of [-1, 1]) {
    const end = arc(q * w * 0.36, q * w * 0.64, -h * 0.95, h * 0.1),
      tail = p.cut(
        end,
        p.poly(
          [q * w * 0.67, y - w * 0.05 - h * 0.25], [q * w * 0.565, y - w * 0.035 - h * 0.42],
          [q * w * 0.67, y - w * 0.075 - h * 0.62]
        )
      );
    p.fill(ink, p.grow(tail, t), GLOSS);
    p.fill(mix(colour, '#000000', 0.22), tail, GLOSS);
    const fold = p.poly(
      [q * w * 0.36, y - h * 0.62 - w * 0.015], [q * w * 0.5, y - h * 0.5 - w * 0.03], [q * w * 0.5, y - h * 0.98 - w * 0.03]
    );
    p.fill(ink, p.grow(fold, t * 0.7), GLOSS);
    p.fill(mix(colour, '#000000', 0.55), fold, GLOSS);
  }
  const band = arc(-w * 0.5, w * 0.5, -h / 2, h / 2, 30);
  p.fill(ink, p.grow(band, t), GLOSS);
  p.fill(colour, band, GLOSS);
  p.fill(mix(colour, '#ffffff', 0.35), arc(-w * 0.485, w * 0.485, h * 0.3, h * 0.42, 30), GLOSS);
  p.text(
    text,
    {
      face, size: h * 0.52, fit: w * 0.9, y: y - h * 0.03, curve: R, colour: '#fffbee', outline: [
        t * 0.45, mix(colour, '#000000', 0.6)
      ], finish: 'gloss'
    }
  );
}
// Where on it the face is, and how large
const LOOKS = {
  kettle: [0, -0.06, 1.04], toaster: [0, -0.06, 1.05], anvil: [0.03, 0.17, 0.72], brick: [-0.06, -0.12, 0.92], mug: [0, -0.12, 1],
  boot: [0.09, 0.06, 0.68]
};

function noseArt({ size, takes, colours }) {
  const [metal, red, white] = colours, ink = '#17120f', text = String(takes.text || '').split('|')[0],
    what = takes.what === 'brick' && metal === '#c9ccd2' ? '#b5532e' : metal, pen = new Pen(size * 1.1, size * 1.1),
    w = size * (takes.wings ? 0.42 : 0.72), t = 0.017, p = inUnits(pen, w), own = BODIES[takes.what], edge = own.edge(p);
  if (takes.wings) {
    const { whole, seen, first } = wing(p, 0.02), shade = mix(white, '#3a4a66', 0.35);
    p.fill(ink, p.grow(p.join(whole, p.mirror(whole)), t), GLOSS); p.fill(white, [...seen, ...p.mirror(seen)], GLOSS);
    for (const side of [first, p.mirror(first)]) p.fill(shade, side, { ...GLOSS, alpha: 0.8, fade: [[0, -0.42], [0, 0.12]] });
  }
  p.fill(ink, p.grow(edge, t * 1.5), GLOSS); p.fill(what, edge, GLOSS);
  // light from the left above: a shade along the other side, a shine along this one
  const inner = p.grow(edge, -0.04);
  p.fill(mix(what, '#1a1c28', 0.5), p.cut(edge, p.shift(edge, -0.055, 0.075)), GLOSS);
  p.fill('#ffffff', p.cut(inner, p.shift(inner, 0.03, -0.042)), { ...GLOSS, alpha: 0.75 });
  own.paint(p, [what, red, white], ink);
  const [x, y, k] = LOOKS[takes.what];
  p.in(x, y, 0, k, () => FACE[takes.mood](p, ink, [white, red]));
  if (text)
    ribbon(
      pen,
      {
        w: size * (takes.wings ? 0.62 : 0.72), h: size * 0.125, R: size * 1.1, y: -w
          * 0.62, colour: red, ink, text: text.toUpperCase(), face: takes.face, t: size * 0.009
      }
    );
  return trimmed(pen);
}

// ---- comic strip -----------------------------------------------------------------------------------------------------

/** A small robot that stands on y = 0, s wide. what is missing: lid, eyes */
function bot(p, x, y, s, colour, { flip = 1, ink, lid = true, look = 0, mood = 'cross', disc = true } = {}) {
  const t = s * 0.022; p.in(x, y, 0, [flip, 1], () => {
    const body = p.poly([-s * 0.46, s * 0.12], [s * 0.4, s * 0.12], [s * 0.4, s * 0.42], [-s * 0.2, s * 0.42]),
      whole = p.join(
        body, ...(lid ? [p.poly([-s * 0.22, s * 0.42], [s * 0.42, s * 0.42], [s * 0.42, s * 0.475], [-s * 0.16, s * 0.475])] : [])
      );
    if (disc) {
      p.fill(ink, p.star(14, s * 0.21, s * 0.16, { x: -s * 0.5, y: s * 0.24 }));
      p.fill('#dfe3e8', p.circle(s * 0.13, -s * 0.5, s * 0.24));
      p.fill(ink, p.circle(s * 0.035, -s * 0.5, s * 0.24));
    }
    p.fill(ink, p.grow(whole, t));
    p.fill(colour, whole);
    p.fill('#000000', p.both(whole, p.rect(s * 1.2, s * 0.09, { y: s * 0.155 })), { alpha: 0.28 });
    if (!lid) {
      for (const [a, b, c] of [[-0.1, 0.62, 0.07], [0.08, 0.68, -0.05], [0.24, 0.6, 0.09]])
        p.line(ink, p.curve([[a * s, s * 0.42], [(a + c) * s, s * 0.5], [(a - c) * s, s * 0.56], [a * s, b * s]], 6), t * 1.1);
    }
    for (const q of [-0.26, 0.24]) {
      p.fill(ink, p.circle(s * 0.135, q * s, s * 0.115));
      p.fill('#8d929a', p.circle(s * 0.062, q * s, s * 0.115));
    }
    for (const q of [-0.04, 0.15]) {
      p.fill('#ffffff', p.ellipse(s * 0.072, s * 0.082, q * s, s * 0.3));
      p.fill(ink, p.circle(s * 0.032, (q + look - 0.018) * s, s * 0.295));
      if (mood === 'cross')
        p.line(
          ink, [[(q - 0.075) * s, s * (0.36 + (q > 0 ? 0.03 : -0.02))], [(q + 0.075) * s, s * (0.36 + (q > 0 ? 0.0 : 0.045))]],
          t * 1.2
        );
    }
    p.line(ink, [[s * 0.33, s * 0.47], [s * 0.38, s * 0.68]], t * 0.8); p.fill(ink, p.circle(s * 0.03, s * 0.38, s * 0.69));
  });
}
const rays = (p, n, r, x, y, colour, turn = 0, alpha = 1) => p.fill(colour, Array.from({ length: n }, (_, k) => {
  const a = turn + (TAU * k) / n, b = a + PI / n;
  return [[x, y], [x + r * cos(a), y + r * sin(a)], [x + r * cos(b), y + r * sin(b)]];
}), { alpha });
// Each draws into a panel w by h round the middle. c: { paper, ink, yellow, red, blue }
const SCENES = {
  'face-off': (p, w, h, c) => {
    p.fill(c.blue, p.rect(w, h));
    rays(p, 9, w, 0, -h * 0.3, '#ffffff', 0.1, 0.16);
    p.fill(c.yellow, p.rect(w, h * 0.3, { y: -h * 0.36 }));
    p.fill(c.ink, p.rect(w, h * 0.012, { y: -h * 0.21 }));
    bot(p, w * 0.24, -h * 0.4, w * 0.42, c.red, { ink: c.ink });
    bot(p, -w * 0.24, -h * 0.4, w * 0.42, c.yellow, { ink: c.ink, flip: -1 });
  },
  bang: (p, w, h, c) => {
    p.fill(c.red, p.rect(w, h));
    rays(p, 14, w, 0, -h * 0.05, c.yellow);
    const burst = (q) => p.star(13, w * 0.4 * q, w * 0.24 * q, { y: -h * 0.06, turn: 7 });
    p.fill(c.ink, burst(1.09));
    p.fill(c.paper, burst(1));
    p.fill(c.yellow, burst(0.68));
    p.text('KRAK', { face: 'black', size: w * 0.17, y: -h * 0.06, slant: 12, turn: 8, colour: c.red, outline: [w * 0.014, c.ink] });
  },
  lid: (p, w, h, c) => {
    p.fill(c.yellow, p.rect(w, h));
    rays(p, 12, w, 0, -h * 0.3, c.paper, 0.2, 0.55);
    p.fill(c.ink, p.rect(w, h * 0.012, { y: -h * 0.36 }));
    bot(p, w * 0.02, -h * 0.4, w * 0.56, c.blue, { ink: c.ink, lid: false, mood: 'calm', look: 0.02 });
    p.in(w * 0.2, h * 0.17, 28, 1, () => {
      const lid = p.rect(w * 0.4, w * 0.045, { r: w * 0.01 });
      p.fill(c.ink, p.grow(lid, w * 0.012));
      p.fill(c.blue, lid);
    });
    for (const [x, y] of [[0.02, 0.02], [0.13, 0.0], [0.26, 0.03]])
      p.line(c.ink, [[x * w, y * h - h * 0.05], [(x + 0.03) * w, y * h + h * 0.05]], w * 0.011);
  },
  dark: (p, w, h, c) => {
    p.fill(c.ink, p.rect(w, h));
    for (const [x, y, s] of [[-0.22, -0.02, 0.16], [0.2, -0.2, 0.1], [0.3, 0.1, 0.07]]) for (const q of [-1, 1]) {
      p.fill(s > 0.15 ? c.paper : c.yellow, p.ellipse(w * s * 0.42, w * s * 0.5, w * (x + q * s * 0.5), h * y));
      p.fill(c.ink, p.circle(w * s * 0.18, w * (x + q * s * 0.5 + s * 0.12), h * y));
    }
  },
  duck: (p, w, h, c) => {
    p.fill(c.blue, p.rect(w, h));
    rays(p, 16, w, 0, -h * 0.1, c.paper, 0.1, 0.35);
    p.fill(c.ink, p.ellipse(w * 0.32, h * 0.05, 0, -h * 0.4));
    const s = min(w * 0.66, h * 0.66);
    mark(p, 'duck', s * 1.07, 0, -h * 0.1, c.ink);
    mark(p, 'duck', s, 0, -h * 0.1, c.yellow);
    p.fill(
      c.red,
      p.poly(
        [-s * 0.49, s * 0.12 - h * 0.1], [-s * 0.31, s * 0.18 - h * 0.1], [-s * 0.32, s * 0.27 - h * 0.1],
        [-s * 0.48, s * 0.21 - h * 0.1]
      )
    );
    p.fill(c.paper, p.circle(s * 0.055, -s * 0.17, s * 0.31 - h * 0.1));
    p.fill(c.ink, p.circle(s * 0.03, -s * 0.18, s * 0.31 - h * 0.1));
  },
  saw: (p, w, h, c) => {
    p.fill(c.paper, p.rect(w, h));
    for (let k = 0; k < 13; k++)
      p.fill(
        c.ink,
        p.poly(
          [-w, h * (0.55 - k * 0.09)], [w * 0.3, h * (0.545 - k * 0.09)], [w * 0.3, h * (0.555 - k * 0.09)],
          [-w, h * (0.57 - k * 0.09)]
        ),
        { alpha: 0.35 }
      );
    const r = min(w, h) * 0.58, at = { x: w * 0.24, y: -h * 0.12 };
    p.fill(c.ink, p.star(20, r * 1.03, r * 0.87, at));
    p.fill('#c9ced6', p.circle(r * 0.86, at.x, at.y));
    p.fill('#eef1f4', p.poly([at.x, at.y], [at.x - r * 0.8, at.y + r * 0.22], [at.x - r * 0.72, at.y + r * 0.42]));
    p.fill(c.red, p.circle(r * 0.3, at.x, at.y));
    p.fill(c.ink, p.circle(r * 0.09, at.x, at.y));
  },
  win: (p, w, h, c) => {
    p.fill(c.red, p.rect(w, h));
    rays(p, 12, w, 0, 0, c.yellow, 0, 0.5);
    p.fill(c.ink, p.rect(w * 0.6, h * 0.2, { y: -h * 0.42 }));
    p.fill(c.paper, p.rect(w * 0.57, h * 0.17, { y: -h * 0.42 }));
    p.text('1', { face: 'black', size: h * 0.1, y: -h * 0.42, colour: c.ink });
    bot(p, w * 0.06, -h * 0.33, w * 0.46, c.blue, { ink: c.ink, mood: 'calm' });
    mark(p, 'cup', w * 0.23, -w * 0.02, h * 0.17, c.ink);
    mark(p, 'cup', w * 0.2, -w * 0.02, h * 0.17, c.yellow);
  },
  heap: (p, w, h, c) => {
    p.fill('#c9c2b0', p.rect(w, h));
    p.fill(c.ink, p.rect(w, h * 0.012, { y: -h * 0.3 }));
    for (const [x, y, r] of [[-0.1, 0.06, 0.09], [-0.02, 0.16, 0.12], [0.1, 0.27, 0.15]]) {
      p.fill(c.ink, p.circle(w * r, x * w, y * h));
      p.fill('#8d8779', p.circle(w * r * 0.9, x * w, y * h));
    }
    const pile = p.poly(
      [-w * 0.42, -h * 0.36], [-w * 0.3, -h * 0.16], [-w * 0.18, -h * 0.2], [-w * 0.08, h * 0.02], [w * 0.1, -h * 0.02],
      [w * 0.2, -h * 0.17], [w * 0.36, -h * 0.13], [w * 0.44, -h * 0.36]
    );
    p.fill(c.ink, p.grow(pile, w * 0.012));
    p.fill(c.blue, pile);
    p.fill(c.paper, p.circle(w * 0.06, 0, -h * 0.13));
    p.fill(c.ink, p.circle(w * 0.026, w * 0.012, -h * 0.13));
    p.fill(c.ink, p.circle(w * 0.1, w * 0.27, -h * 0.33));
    p.fill('#8d929a', p.circle(w * 0.045, w * 0.27, -h * 0.33));
  },
  crowd: (p, w, h, c) => {
    p.fill(c.yellow, p.rect(w, h));
    rays(p, 10, w, 0, h * 0.5, c.red, 0.15, 0.5);
    for (let row = 0; row < 3; row++) for (let k = -4; k <= 4; k++) {
      const x = (k + (row % 2) * 0.5) * w * 0.15, y = -h * (0.12 + row * 0.13),
        tone = [c.blue, mix(c.blue, c.ink, 0.5), c.ink][row];
      p.fill(
        tone,
        p.join(
          p.circle(w * 0.055, x, y), p.rect(w * 0.13, h * 0.3, { x, y: y - h * 0.2, r: w * 0.05 }),
          ...((k + row * 2) % 3 === 0 ? [p.stroke([[x + w * 0.05, y - h * 0.08], [x + w * 0.075, y + h * 0.13]], w * 0.032)] : [])
        )
      );
    }
  },
  tea: (p, w, h, c) => {
    p.fill(c.paper, p.rect(w, h));
    p.fill(c.red, p.rect(w, h * 0.26, { y: -h * 0.38 }));
    p.fill(c.ink, p.rect(w, h * 0.012, { y: -h * 0.25 }));
    mark(p, 'kettle', w * 0.52, -w * 0.14, -h * 0.06, c.ink);
    mark(p, 'kettle', w * 0.48, -w * 0.14, -h * 0.06, c.blue);
    const cup = p.join(
      p.poly([w * 0.16, -h * 0.08], [w * 0.19, -h * 0.28], [w * 0.33, -h * 0.28], [w * 0.36, -h * 0.08]),
      p.cut(p.circle(w * 0.06, w * 0.37, -h * 0.17), p.circle(w * 0.035, w * 0.37, -h * 0.17))
    );
    p.fill(c.ink, p.grow(cup, w * 0.011));
    p.fill(c.yellow, cup);
    for (const x of [0.21, 0.27, 0.33])
      p.line(
        c.ink, p.curve([[x * w, -h * 0.03], [(x + 0.02) * w, h * 0.02], [(x - 0.01) * w, h * 0.07], [(x + 0.01) * w, h * 0.12]], 6),
        w * 0.01
      );
  },
};
export const SCENE_NAMES = Object.keys(SCENES);
function comic({ size: w, takes, colours, rnd }) {
  const said = linesOf(takes.text || 'THE LID|WHERE?|BEHIND YOU', 8),
    asked = String(takes.scenes || '').toLowerCase().split(/[\s,|]+/).filter((s) => SCENES[s]),
    n = max(said.length, asked.length, 1), rows = max(1, min(n, round(takes.rows))), cols = ceil(n / rows),
    gap = w * 0.018, pw = (w - gap * (cols + 1)) / cols, ph = min(pw * 1.08, w * 0.62), h = rows * ph + gap
      * (rows + 1), p = new Pen(w, h), [paper, ink, yellow, red, blue] = [
      ...colours, ...['#ffffff', '#111114', '#ffd21f', '#e01b24', '#2a6cff'].slice(colours.length)
    ],
    c = takes.style === 'ink' ? { paper, ink, yellow: '#d9d9d6', red: '#8f9094', blue: '#b4b5b8' }
      : { paper, ink, yellow, red, blue }, pool = asked.length ? asked
      : [
        'lid', 'dark', 'duck', ...SCENE_NAMES.filter((s) => !['lid', 'dark', 'duck'].includes(s))
      ].map((s, k) => [takes.seed === 1 ? k : rnd(), s]).sort((a, b) => a[0] - b[0]).map(([, s]) => s);
  p.fill(paper, p.rect(w, h));
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + gap + pw / 2 + (k % cols) * (pw + gap), y = h / 2 - gap - ph / 2 - floor(k / cols) * (ph + gap),
      t = w * 0.0035;
    p.in(x, y, 0, 1, () => {
      const panel = p.rect(pw, ph);
      p.fill(ink, p.grow(panel, t));
      p.within(panel, () => SCENES[pool[k % pool.length]](p, pw, ph, c));
      if (!said[k]) return;
      const size = min(ph * 0.09, (pw * 0.82) / max(4, said[k].length) / 0.82),
        wide = min(pw * 0.94, said[k].length * size * 0.86 + size * 1.3), left = k % 2 === 0,
        box = p.rect(wide, size * 1.9, { x: (left ? -1 : 1) * (pw - wide) / 2, y: ph / 2 - size * 0.95 });
      p.fill(ink, p.both(p.grow(box, t * 1.3), panel));
      p.fill(left ? (takes.style === 'ink' ? paper : yellow) : paper, box);
      p.text(
        said[k],
        { face: takes.face, size, fit: wide * 0.9, x: (left ? -1 : 1) * (pw - wide) / 2, y: ph / 2 - size * 0.95, colour: ink }
      );
    });
  }
  return p.done({ mirrors: false });
}

export const pictures = { 'pin-up-kettle': noseArt, 'comic-panels': comic };

