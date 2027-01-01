// Patterns that cover a field. s.field is there when they are to cover the whole side of something: then they are as large as that
// side.
import { Pen, joined, strokeOf } from './pen.js';

const { PI, ceil, cos, max, min, round, sin, sqrt } = Math;
// On the flank of a car 18 mm would be four thousand scales, and cutting those into triangles never ended: what repeats grows with the sheet
const spread = (p, each, most) => max(each, sqrt((p.w * p.h) / most));
const sheet = ({ size, field, takes }, high = 0.6) => new Pen(field?.w ?? size, field?.h ?? size * (takes.high ?? high));
const blobAt = (p, x, y, r, rnd, n = 9, wild = 0.5, long = 1, turn = 0) => p.blob(Array.from({ length: n }, (_, k) => {
  const a = (2 * PI * k) / n, q = r * (1 - wild / 2 + wild * rnd()), u = q * cos(a) * long, v = q * sin(a);
  return [x + u * cos(turn) - v * sin(turn), y + u * sin(turn) + v * cos(turn)];
}));
const all = (p) => p.rect(p.w, p.h);

export const patterns = {
  stripes(s) {
    const { takes, colours } = s, n = max(1, round(takes.count_of)), step = takes.wide + takes.apart,
      p = s.field ? sheet(s) : new Pen(s.size, n * step);
    for (let k = 0; k < n; k++)
      p.fill(colours[k] ?? colours[0], p.rect(p.w, takes.wide, { y: (k - (n - 1) / 2) * step }), { finish: 'gloss' });
    return { ...p.done(), heads: true };
  },

  checkers(s) {
    const p = sheet(s, 0.4), e = spread(p, s.takes.each, s.scale > 2 ? 400 : 1600), nx = ceil(p.w / e / 2), ny = ceil(p.h / e / 2), dark = [];
    p.fill(s.colours[1], all(p));
    for (let y = -ny; y < ny; y++)
      for (let x = -nx; x < nx; x++)
        if ((x + y) & 1) dark.push(...p.rect(e * 1.0004, e * 1.0004, { x: (x + 0.5) * e, y: (y + 0.5) * e }));
    p.within(all(p), () => p.fill(s.colours[0], dark)); return p.done();
  },

  camouflage(s) {
    const { takes, colours, rnd } = s, p = sheet(s), e = takes.each; p.fill(colours[0], all(p), { finish: 'matte' });
    if (takes.kind === 'dazzle') return dazzle(s, p);
    p.within(all(p), () => colours.slice(1).forEach((colour, c) => {
      const patches = [], count = ceil((p.w * p.h) / (e * e * (2.2 + c * 0.9)));
      for (let k = 0; k < count; k++) {
        const x = (rnd() - 0.5) * p.w * 1.1, y = (rnd() - 0.5) * p.h * 1.1, r = e * (0.34 + 0.4 * rnd()) * (c === 2 ? 0.55 : 1),
          turn = takes.kind === 'desert' ? rnd() * 0.3 : rnd() * PI;
        if (takes.kind === 'pixels') {
          const q = e / 5;
          for (let j = 0; j < 9; j++)
            patches.push(
              ...p.rect(
                q * (1 + round(rnd() * 2)), q * (1 + round(rnd())),
                { x: round(x / q + (rnd() - 0.5) * 5) * q, y: round(y / q + (rnd() - 0.5) * 4) * q }
              )
            );
        } else patches.push(...blobAt(p, x, y, r, rnd, 9, 0.75, takes.kind === 'desert' ? 2.2 : 1.7, turn));
      }
      p.fill(colour, patches, { finish: 'matte' });
    }));
    return p.done();
  },

  pinstripes({ size, takes, colours }) {
    // one half pulled by hand, the other its mirror. A lining brush is thinnest where it sets down and lifts off
    const p = new Pen(size, size * 0.6), k = size / 100, t = 0.95, pull = (points) => {
      const half = strokeOf(p.curve(points, 14), (q) => t * (0.35 + 0.65 * sin(PI * min(1, max(0, q))) ** 0.5));
      return joined(half, half.map((l) => l.map(([x, y]) => [-x, y]).reverse()));
    };
    p.in(0, 0, 0, k, () => {
      const lines = [
        [[0, 27], [6, 14], [1.2, 2], [9, -8], [1, -26]], [[1, 20], [16, 16], [30, 3], [47, 5], [38, 11], [31, 4]],
        [[1.5, -2], [14, -11], [30, -7], [47, 5]], [[2, 9], [12, 7], [18, -1], [11, -5], [7, 1], [12, 3]],
        [[1, -16], [10, -20], [21, -15], [15, -9], [10, -13]]
      ].slice(0, 2 + round(takes.swirls));
      p.fill(colours[0], joined(...lines.map(pull)), { finish: 'gloss' });
      if (colours[1]) p.fill(colours[1], pull([[0, 31], [3, 24], [0, 20]]), { finish: 'gloss' });
      for (const y of [-29, 30.5]) p.fill(colours[0], p.circle(0.9, 0, y), { finish: 'gloss' });
    });
    return p.done();
  },

  tiger(s) {
    const { takes, colours, rnd } = s, p = sheet(s), n = round(takes.count_of), out = [];
    for (let k = 0; k < n; k++) for (const side of [-1, 1]) {
      const x = ((k + 0.5 + (side > 0 ? 0.4 : 0) + (rnd() - 0.5) * 0.4) / n - 0.5) * p.w, deep = p.h * (0.42 + 0.26 * rnd()),
        sway = (p.w / n) * (rnd() - 0.4) * 0.8, thick = (p.w / n) * (0.34 + 0.2 * rnd());
      out.push(
        strokeOf(
          p.curve(
            [
              [x, side * p.h * 0.54], [x + sway, side * (p.h * 0.5 - deep * 0.4)],
              [x + sway * 0.4, side * (p.h * 0.5 - deep * 0.75)], [x + sway * 1.3, side * (p.h * 0.5 - deep)]
            ],
            8
          ),
          (t) => thick * (1 - t) ** 0.8 * (1 + 0.25 * sin(t * 9)) + 0.2
        )
      );
    }
    p.within(all(p), () => p.fill(colours[0], joined(...out))); return p.done();
  },

  dots(s) {
    const p = sheet(s), { each, apart } = s.takes, out = [], h = apart * 0.866, ny = ceil(p.h / h / 2),
      nx = ceil(p.w / apart / 2) + 1;
    for (let y = -ny; y <= ny; y++)
      for (let x = -nx; x <= nx; x++) out.push(...p.circle(each / 2, (x + (y & 1 ? 0.5 : 0)) * apart, y * h));
    p.within(all(p), () => p.fill(s.colours[0], out));
    return p.done();
  },

  'scale-pattern'(s) {
    const { takes, colours } = s, p = sheet(s), e = spread(p, takes.each, s.scale > 2 ? 230 : 700), h = e * 0.62, ny = ceil(p.h / h / 2) + 1,
      nx = ceil(p.w / e / 2) + 1, field = all(p);
    const one = (k) => p.blob(
      [
        [-e * 0.5 * k, e * 0.42], [-e * 0.5 * k, 0], [-e * 0.26 * k, -e * 0.36 * k], [0, -e * 0.54 * k],
        [e * 0.26 * k, -e * 0.36 * k], [e * 0.5 * k, 0], [e * 0.5 * k, e * 0.42]
      ],
      4
    );
    // of each scale only what the one above it leaves to be seen: a bright rim and a soft shine under it
    const above = [-0.5, 0.5].map((x) => one(1).map((l) => l.map(([a, b]) => [a + x * e, b + h]))),
      rim = p.cut(p.cut(one(1.0), one(0.84)), ...above),
      shine = p.cut(p.cut(one(0.78), one(0.78).map((l) => l.map(([a, b]) => [a + e * 0.05, b + e * 0.12]))), ...above);
    const everywhere = (shape) => {
      const out = [];
      for (let y = -ny; y <= ny; y++)
        for (let x = -nx; x <= nx; x++)
          out.push(...shape.map((l) => l.map(([a, b]) => [a + (x + (y & 1 ? 0.5 : 0)) * e, b + y * h])));
      return out;
    };
    p.fill(colours[1], field, { finish: 'gloss' });
    p.within(field, () => {
      p.fill(colours[0], everywhere(shine), { finish: 'metal', alpha: 0.4, clean: true });
      p.fill(colours[0], everywhere(rim), { finish: 'metal', clean: true });
    });
    return p.done();
  },

  fade(s) {
    const p = sheet(s);
    p.fill(s.colours[0], all(p), { finish: 'spray', fade: [[0, -p.h * 0.5], [0, p.h * 0.42]] });
    return p.done();
  },
};

function dazzle({ takes, colours, rnd }, p) {
  p.within(all(p), () => {
    let k = 0;
    for (let x = -p.w / 2; x < p.w / 2; x += takes.each * 1.8) {
      const lean = (rnd() - 0.5) * 2.4, wide = takes.each * 1.8,
        band = p.poly([x, -p.h], [x + wide, -p.h], [x + wide + lean * 20, p.h], [x + lean * 20, p.h]);
      p.within(band, () => {
        for (let y = -p.h; y < p.h; y += takes.each * 0.5)
          p.fill(
            colours[1 + (k % 2)],
            p.poly(
              [x - 60, y + lean * 40], [x + wide + 60, y - lean * 40], [x + wide + 60, y - lean * 40 + takes.each * 0.25],
              [x - 60, y + lean * 40 + takes.each * 0.25]
            )
          );
      });
      k++;
    }
  });
  return p.done();
}
