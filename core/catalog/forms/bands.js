// A small rubber band with steel cords, closed, as it lies in the store: round two wheels of the same size. On a machine drives/track.js gives it
// the shape of the wheels it runs on (it has no windows and no steel cores, so it runs on wheels without teeth).
// s: { pitch, links, w, r: radius of the cords, thick, lug }. The cords run 10 mm outside the inner face.
import { boxHull, spin } from '../kit.js';

const { PI, cos, sin } = Math;
const straight = (s) => (s.pitch * s.links - 2 * PI * s.r) / 2;
const loop = (s, off, n = 28) => {
  const c = straight(s) / 2, R = s.r + off, half = (x, from) => Array.from({ length: n + 1 }, (_, i) => { const a = from + (PI * i) / n; return [x + R * cos(a), R * sin(a)]; });
  return [...half(c, -PI / 2), ...half(-c, PI / 2)];
};
export const cordband = {
  tint: () => ({ main: spin({ look: 'rubber', colour: '#26282b' }) }),
  build(k, s, t) {
    const y = s.w / 2, c = straight(s), n = Math.floor(c / (2 * s.pitch)), out = s.r + s.thick - 10;
    const bars = [-1, 1].flatMap((side) => Array.from({ length: n }, (_, i) => { const x = -c / 2 + (i + 0.5) * (c / n); return k.block([x - 0.45 * s.pitch, -0.48 * s.w, side > 0 ? out - 1 : -out - s.lug], [x + 0.45 * s.pitch, 0.48 * s.w, side > 0 ? out + s.lug : 1 - out]); }));
    return [{ solid: k.add(k.prism([loop(s, s.thick - 10), loop(s, -10)], -y, y), ...bars), tint: t.main }];
  },
  axis: () => null,
  hulls: (s) => { const c = straight(s) / 2 + s.r, o = s.r + s.thick - 10, y = s.w / 2; return [boxHull([-c, -y, -o], [c, y, -s.r + 10]), boxHull([-c, -y, s.r - 10], [c, y, o])]; },
  box: (s) => { const c = straight(s) / 2 + s.r + s.thick - 10, o = s.r + s.thick - 10 + s.lug, y = s.w / 2; return [[-c, -y, -o], [c, y, o]]; },
};
