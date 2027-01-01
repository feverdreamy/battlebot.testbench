// A camera with its own small computer: a circuit board that lies flat, on its +X edge a housing with the lens in front.
// s: as for a board, and head: { x (its back), l, w, h }, lens: { d, out (mm it stands out of the housing) }
import { TINT, boxHull } from '../kit.js';
import { board } from './electrics.js';

const boxOf = (s) => {
  const [lo, hi] = board.box(s), { low } = board.zs(s), { x, l, w, h } = s.head;
  return { board: [lo, hi], head: [[x, -w / 2, low], [x + l, w / 2, low + s.t + h]] };
};

/** Middle of the glass, mm in the part's own frame. It looks along +X. */
export function lensOf(s) {
  const [lo, hi] = boxOf(s).head;
  return [hi[0] + s.lens.out, 0, (lo[2] + hi[2]) / 2 + s.t / 2];
}

export const camera = {
  tint: (s) => ({ ...board.tint(s), glass: { look: 'polycarbonate', colour: '#16222e' }, ring: TINT.black }),
  build(k, s, t) {
    const [lo, hi] = boxOf(s).head, [x, y, z] = lensOf(s), { d, out } = s.lens;
    return [
      ...board.build(k, s, t),
      { solid: k.block([lo[0], lo[1], lo[2] + s.t - 0.1], hi, 1.2, 'x'), tint: t.shell },
      { solid: k.tube(d / 2, d * 0.36, hi[0] - 0.5, x, { axis: 'x', u: y, v: z, n: 20 }), tint: t.ring },
      { solid: k.rod(d * 0.37, hi[0] - 0.5, hi[0] + out * 0.55, { axis: 'x', u: y, v: z, n: 16 }), tint: t.glass },
    ];
  },
  ports: (s) => board.ports(s),
  hulls(s) {
    const { board: flat, head } = boxOf(s), [x, , z] = lensOf(s), r = s.lens.d / 2;
    return [boxHull(...flat), boxHull(...head), boxHull([head[1][0], -r, z - r], [x, r, z + r])];
  },
  box(s) {
    const { board: [lo, hi], head: [a, b] } = boxOf(s), [x] = lensOf(s);
    return [lo.map((v, i) => Math.min(v, a[i])), [Math.max(hi[0], x), Math.max(hi[1], b[1]), Math.max(hi[2], b[2])]];
  },
};
