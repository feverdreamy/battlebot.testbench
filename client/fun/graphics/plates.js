// Plates, badges, prizes: a body with print on it. s.print() puts the drawing that the workshop made for it on the plane one is in.
import { blend } from '../maker.js';

const { PI, abs, cos, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/** Upright on a wall, however it is turned. On a lid it lies as it was put: words are read from in front of the robot (dress.js) */
const level = (k, draw) => (lies(k) ? draw(k) : k.facing({ z: 'off', y: 'up' }, draw));
const box = (w, h, r) => [[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]];

export const plates = {
  'number-plate'(k, s) {
    const w = s.size, h = w * 0.27, [pale, ink] = s.colours;
    level(k, () => {
      k.prism([box(w, h, h * 0.16)], 0, 1.2, { stuff: 'alu' }, { bevel: 0.3 });
      k.move(0, 0, 1.2, () => {
        k.prism([box(w * 0.97, h * 0.92, h * 0.13)], 0, 0.25, { stuff: 'gloss', colour: pale }, { bevel: 0.1 });
        k.move(0, 0, 0.25, () => {
          k.prism(
            [box(w * 0.945, h * 0.82, h * 0.1), box(w * 0.925, h * 0.75, h * 0.08).reverse()], 0, 0.3,
            { stuff: 'gloss', colour: ink }, { bevel: 0.1 }
          );
          if (s.art) s.print({ lift: 0.3 });
          else k.text(s.text, { stuff: 'ink', colour: ink }, { size: h * 0.5, fit: w * 0.82, bold: true });
        });
        for (const x of [-1, 1])
          k.on({ at: [x * w * 0.44, 0, 0.3] }, () => k.lathe([[0, 0], [h * 0.055, 0], [h * 0.05, 0.7], [0, 0.9]], 'steel'));
      });
    });
  },
  'raised-letters'(k, s) {
    if (!s.art) return;
    level(k, () => {
      for (const layer of s.art.outlines)
        for (const island of layer)
          k.prism(island, 0, s.size * 0.14, { stuff: 'chrome', colour: s.colours[0] }, { bevel: s.size * 0.03 });
    });
  },
  trophy(k, s) {
    const H = s.size, r = H * 0.26, [gold, wood] = s.colours, metal = { stuff: 'gilt', colour: gold };
    // its little plate looks where the feet of letters would point
    k.facing(lies(k) ? { z: 'up', y: 'x' } : { z: 'up', x: 'off' }, () => {
      k.lathe(
        [[0, 0], [r * 0.9, 0], [r * 0.9, H * 0.05], [r * 0.78, H * 0.07], [r * 0.74, H * 0.19], [0, H * 0.19]],
        { stuff: 'gloss', colour: wood }, { bevel: 0.6 }
      );
      k.lathe(
        [
          [0, H * 0.19], [r * 0.58, H * 0.19], [r * 0.5, H * 0.23], [r * 0.16, H * 0.29], [r * 0.12, H * 0.34], [r * 0.2, H * 0.37],
          [r * 0.12, H * 0.4], [r * 0.2, H * 0.45], [r * 0.72, H * 0.56], [r * 0.96, H * 0.74], [r * 1.02, H * 0.97], [r * 1.08, H],
          [r * 0.98, H], [r * 0.86, H * 0.76], [0, H * 0.56]
        ],
        metal, { crease: 50, bevel: 0.3 }
      );
      for (const y of [-1, 1]) k.pipe(Array.from({ length: 16 }, (_, i) => {
        const a = -PI * 0.42 + (PI * 1.02 * i) / 15;
        return [0, y * (r * 0.86 + r * 0.62 * cos(a)), H * (0.76 + 0.17 * sin(a))];
      }), H * 0.018, metal, { ends: 'round' });
      k.on({ at: [r * 0.77, 0, H * 0.125], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        k.prism([box(r * 0.8, H * 0.075, 1)], 0, 0.8, metal, { bevel: 0.2 });
        k.move(
          0, 0, 0.8,
          () => k.text(s.text, { stuff: 'ink', colour: blend(wood, '#000000', 0.4) }, { size: H * 0.04, fit: r * 0.7, bold: true })
        );
      });
    });
  },
};
