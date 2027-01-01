// A tied bow, for ears, wigs and bears.
import { shaded, smooth, surface } from './form.js';

const { PI, abs, cos, sin } = Math;
/** A bow of ribbon, w across, in the plane of the frame */
export function bowOf(k, w, colour, { tails = true } = {}) {
  const silk = { stuff: 'silk', colour, pattern: 'twill', pitch: 0.9 };
  for (const side of [-1, 1]) {
    k.scaled(side, 1, 1, () => {
      for (const back of [0, 1]) surface(k, 10, 5, (u, v) => {
        const t = u, h = w * (0.05 + 0.2 * smooth(0, 0.7, t)), y = (v - 0.5) * 2 * h * (1 - 0.18 * t ** 4);
        return [
          w * 0.5 * t, y,
          (back ? 0.02 : 0.035) * w + (back ? 0.02 : 0.15) * w * sin(PI * t) + w * 0.016 * cos((v - 0.5) * 13) * (1 - t)
        ];
      }, silk, { thick: w * 0.012 });
      if (tails)
        surface(
          k, 8, 3,
          (u, v) => [
            w * (0.03 + 0.24 * u) + (v - 0.5) * w * 0.1,
            -w * (0.05 + 0.42 * u) + (v - 0.5) * w * 0.06 - (u > 0.98 ? abs(v - 0.5) * -w * 0.09 : 0),
            w * (0.02 + 0.03 * sin(u * 7))
          ],
          { ...silk, colour: shaded(colour, -0.1) }, { thick: w * 0.012 }
        );
    });
  }
  k.scaled(1, 1.15, 0.8, () => k.ball(w * 0.075, [0, 0, w * 0.06], silk));
}
