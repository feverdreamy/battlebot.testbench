// Chrome and hot-rod parts. None of it does anything, all of it is light.
import { blend } from '../maker.js';
import { curve } from '../creature/heads.js';

const { PI, abs, cos, max, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/** On a lid: x runs that way over it, z up. k.facing({ z, x }) lets go of x when it lies across the frame, so it is said in full here */
const along = (k, way, draw) => {
  const [x, y] = k.way[way], l = Math.hypot(x, y) || 1;
  return k.within([x / l, y / l, 0, -y / l, x / l, 0, 0, 0, 1, 0, 0, 0], draw, 'z');
};

export const trim = {
  'chrome-strip'(k, s) {
    const h = s.wide / 2,
      line = Array.from(
        { length: max(2, Math.round(s.long / 8)) }, (_, i, n = max(2, Math.round(s.long / 8))) => [(s.long * i) / (n - 1), 0, 0]
      );
    k.sweep(
      line,
      [
        [h, 0], [h * 0.94, h * 0.34], [h * 0.5, h * 0.52], [h * 0.34, h * 0.86], [-h * 0.34, h * 0.86], [-h * 0.5, h * 0.52],
        [-h * 0.94, h * 0.34], [-h, 0]
      ],
      { stuff: 'chrome', colour: s.colours[0] }, { up: [0, 0, 1], crease: 24, closed: s.closed }
    );
  },
  exhausts(k, s) {
    const L = s.size, [metal, blue] = s.colours, n = s.takes.pipes, kind = s.takes.kind, r = L * 0.05,
      chrome = { stuff: 'chrome', colour: metal };
    const seated = (draw) => (lies(k) ? along(k, 'back', draw) : k.facing({ x: 'back', z: 'off' }, draw));
    seated(() => { for (let i = 0; i < n; i++) {
      const y = (i - (n - 1) / 2) * r * 2.5, up = kind === 'stack' || kind === 'organ',
        tall = L * (kind === 'organ' ? 1 - 0.16 * i : 1),
        path = up
          ? curve([[0, y, 0], [0, y, L * 0.16], [L * 0.05, y, tall * 0.55], [L * 0.16, y, tall * 0.92], [L * 0.24, y, tall]], 24)
          : curve(
            [
              [-L * 0.36 + i * r * 1.2, y, 0], [-L * 0.32 + i * r * 1.2, y, r * 1.9], [-L * 0.12, y, r * 2.5],
              [L * 0.3, y, r * 2.4], [L * 0.52, y, r * 2.9]
            ],
            24
          );
      k.pipe(path.slice(0, 7), r * 1.0, { stuff: 'tin', colour: blend(metal, blue, 0.55) });
      k.pipe(path.slice(6), r, chrome, { size: (t) => 1 + 0.18 * t });
      const end = path.at(-1), a = path.at(-3), out = end.map((x, j) => x - a[j]);
      k.on({ at: end, out }, () => {
        k.tube(r * 1.32, r * 1.04, -r * 0.5, r * 0.12, chrome);
        k.rod(r * 1.05, -r * 0.4, -r * 0.3, 'black');
      });
      k.on({ at: path[0], out: [0, 0, 1] }, () => {
        k.lathe([[0, 0], [r * 1.7, 0], [r * 1.7, r * 0.28], [r * 1.05, r * 0.4]], 'steel');
        k.around(3, () => k.rod(r * 0.2, 0, r * 0.5, 'zinc'));
      });
    } });
  },
  spoiler(k, s) {
    const W = s.size, H = W * s.takes.high, C = W * 0.2, [body, dark] = s.colours,
      wing = (c, t) => Array.from({ length: 30 }, (_, i) => {
      const a = (2 * PI * i) / 30, x = 0.5 + 0.5 * cos(a),
        y = 0.5 * t * sin(a) * (0.4 + 0.6 * Math.sqrt(x * (2 - x))) - t * 0.6 * sin(PI * x);
      return [(x - 0.5) * c, y * c];
    });
    const seated = (draw) => (lies(k) ? along(k, 'front', draw) : k.facing({ z: 'up', x: '-off' }, draw));
    seated(() => {
      k.move(0, 0, H, () => k.on({ out: [0, 1, 0], up: [0, 0, 1] }, () => {
        k.turned('z', 9, () => k.prism([wing(C, 0.16)], -W / 2, W / 2, { stuff: 'gloss', colour: body }, { bevel: 0.6 }));
        k.move(
          C * 0.42, C * 0.28, 0,
          () => k.turned(
            'z', 24, () => k.prism([wing(C * 0.42, 0.14)], -W * 0.49, W * 0.49, { stuff: 'gloss', colour: dark }, { bevel: 0.4 })
          )
        );
      }));
      for (const y of [-1, 1]) {
        k.on({ at: [0, y * (W / 2 + 1), H], out: [0, y, 0], up: [0, 0, 1] }, () => {
          const e = [[-C * 0.62, -C * 0.4], [C * 0.62, -C * 0.4], [C * 0.62, C * 0.2], [C * 0.3, C * 0.46], [-C * 0.62, C * 0.52]];
          k.prism([e], -1, 1.4, { stuff: 'gloss', colour: dark }, { bevel: 0.6 });
        });
        k.on({ at: [0, y * W * 0.3, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
          k.prism(
            [
              [[-C * 0.3, 0], [C * 0.34, 0], [C * 0.12, H * 0.97], [-C * 0.2, H * 0.97]],
              [[-C * 0.1, H * 0.2], [C * 0.12, H * 0.2], [C * 0.03, H * 0.72], [-C * 0.06, H * 0.72]].reverse()
            ],
            -1.5, 1.5, 'alu', { bevel: 0.4 }
          );
          k.block([-C * 0.42, 0, -W * 0.03], [C * 0.42, 2, W * 0.03], 'alu', { bevel: 0.3 });
        });
      }
    });
  },
};
