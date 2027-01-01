// Wear that somebody paints on. Thin coats over one another, never a hard edge.
import { Pen, joined, strokeOf } from './pen.js';

const { PI, cos, max, round, sin } = Math;

export const weather = {
  'rust-streaks'({ size, takes, colours, rnd }) {
    const h = size * 1.15, p = new Pen(size, h), n = max(1, round(takes.count_of));
    for (let k = 0; k < n; k++) {
      const x = ((k + 0.5 + (rnd() - 0.5) * 0.7) / n - 0.5) * size, long = h * (0.35 + 0.6 * rnd()),
        t = size * (0.018 + 0.03 * rnd()), top = h / 2,
        line = p.curve(
          [[x, top], [x + size * 0.008 * (rnd() - 0.5), top - long * 0.5], [x + size * 0.02 * (rnd() - 0.5), top - long]]
        );
      p.fill(
        colours[0], strokeOf(line, (q) => t * 2.4 * (1 - q * 0.75)),
        { finish: 'rust', alpha: 0.4, soft: t, fade: [[x, top], [x, top - long]] }
      );
      p.fill(
        colours[0], strokeOf(line, (q) => t * (1 - q * 0.6)),
        { finish: 'rust', alpha: 0.95, fade: [[x, top], [x, top - long * 0.9]] }
      );
    }
    return p.done();
  },

  scorch({ size, colours, rnd }) {
    const p = new Pen(size, size), ring = (r, wild) => p.blob(Array.from({ length: 16 }, (_, k) => {
      const a = (2 * PI * k) / 16, q = r * (1 - wild / 2 + wild * rnd());
      return [q * cos(a), q * sin(a)];
    }));
    for (const [r, alpha, c] of [[0.42, 0.2, 1], [0.36, 0.3, 1], [0.29, 0.5, 0], [0.2, 0.75, 0], [0.12, 0.9, 0]])
      p.fill(colours[c], ring(size * r, 0.35), { finish: 'matte', alpha, soft: size * 0.07 });
    const rays = Array.from({ length: 11 }, () => {
      const a = rnd() * 2 * PI, l = size * (0.3 + 0.17 * rnd());
      return strokeOf([[0, 0], [l * cos(a), l * sin(a)]], (t) => size * 0.05 * (1 - t) + 0.2);
    });
    p.fill(colours[0], joined(...rays), { finish: 'matte', alpha: 0.35, soft: size * 0.015 });
    return p.done();
  },
};
