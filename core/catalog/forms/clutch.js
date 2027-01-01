// Clutch and brake with a coil. Axis on local Y. The flange at -Y is bolted to the frame and the coil on it stands still; one shaft
// comes in from there and carries the rotor, the other comes in from +Y and carries the armature that the coil pulls against it.
//   s: { d: bore, od, w, side: square of the flange, bolt, does: 'clutch' | 'brake' | 'hold' }
import { TINT, spin, circle, plate, spread, cylHull, boxHull } from '../kit.js';

const { PI, min, max } = Math;
const YELLOW = { look: 'steel-stainless', colour: '#c9a545' };                  // zinc with yellow chromate on it
const COIL = { look: 'steel-scale', colour: '#1b1d20' };
const turnsWithArmature = (tint) => ({ ...tint, moves: 'follow' });

/** Heights of its slices along the axis, in mm: flange, coil, rotor, gap, armature, springs, hub. */
export function slices({ w, does }) {
  const a = -w / 2;
  const share = does === 'clutch' ? [0.11, 0.47, 0.5, 0.69, 0.705, 0.82, 0.88] : does === 'brake' ? [0.14, 0.62, 0.62, 0.62, 0.64, 0.82, 0.88] : [0.1, 0.56, 0.58, 0.66, 0.675, 0.86, 0.9];
  const [flange, coil, rotor, face, armature, back, springs] = share.map((x) => a + x * w);
  return { a, flange, coil, rotor, face, armature, back, springs, b: w / 2 };
}

export const corner = (s) => s.side / 2 - s.bolt * 1.15;

export const emclutch = {
  tint: (s) => ({
    main: COIL, plate: s.does === 'hold' ? TINT.alu : COIL, rotor: spin(YELLOW), armature: turnsWithArmature(YELLOW),
    spring: turnsWithArmature(TINT.bright), hub: turnsWithArmature(TINT.steel), box: TINT.plastic,
  }),
  /** One piece, with few triangles: what is seen from close by is client/parts/moving-clutch.js. */
  build(k, s, t) {
    const y = slices(s), r = s.od / 2, hole = s.d / 2 + 0.25, boss = max(hole + 3.5, r * 0.36), hold = s.does === 'hold', n = hold ? 16 : 20;
    const at = corner(s), eyes = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([u, v]) => circle(s.bolt * 0.54, 6, u * at, v * at));
    const shaft = (a, b, out) => k.tube(out, hole, a, b, { n });
    const clutch = s.does === 'clutch', R = clutch ? r * 0.95 : r;
    const pieces = [
      { solid: k.prism([plate(s.side, s.side, s.bolt * 1.2), circle(hole, n), ...eyes], y.a, y.flange), tint: t.plate },
      { solid: shaft(y.flange - 0.02, y.coil, R), tint: hold ? t.plate : t.main },
    ];
    if (clutch) pieces.push({ solid: shaft(y.coil - 0.02, y.face, r), tint: t.rotor });
    // The armature hangs on its hub, and the hub runs on into what lies before it: a gap there would make two pieces of one thing
    pieces.push({ solid: shaft(y.armature, y.back, hold ? r * 0.82 : r * 0.955), tint: t.armature }, { solid: shaft((clutch ? y.face : y.coil) - 0.3, y.b, boss), tint: t.hub });
    if (hold) pieces.push(...this.release(k, s, y, r));
    else pieces.push({ solid: [0, 1, 2].map((i) => k.turn(k.block([-r * 0.3, y.back - 0.02, r * 0.5], [r * 0.56, y.back + s.w * 0.03, r * 0.7]), 0, i * 120, 0)), tint: t.spring });
    return [...pieces, ...this.board(k, s, t)];
  },
  /** Springs hold it shut: three bolts that carry them, a ring around the plate, and a lever to open it by hand. */
  release(k, s, y, r) {
    const bolts = spread(3, r * 0.9, PI / 6).map(([u, v]) => k.rod(s.bolt * 0.62, y.coil - 0.02, y.back + s.w * 0.05, { n: 6, u, v }));
    const end = k.tube(r * 0.97, r * 0.84, y.face - s.w * 0.02, y.armature + s.w * 0.1, { n: 14 });
    const lever = k.pipe([[0, y.armature, r * 0.9], [0, y.back + s.w * 0.02, r * 1.02], [0, y.a + s.w * 0.72, r * 1.2]], max(1.3, r * 0.045), 5);
    return [{ solid: bolts, tint: TINT.steel }, { solid: end, tint: TINT.alu }, { solid: lever, tint: TINT.red }];
  },
  /** The board that keeps the current of the coil even, at +X of the shell, with its leads. */
  span(s) {
    const y = slices(s), r = s.od / 2, x = r * 0.9, long = max(11, s.od * 0.15);
    return { x0: x, x1: x + long, y0: y.flange, y1: y.flange + max(9, (y.coil - y.flange) * 0.8), z: min(13, r * 0.34), od: min(5, 1.6 + s.od / 75) };
  },
  leads(s) {
    const b = this.span(s), y = (b.y0 + b.y1) / 2, x = b.x1 + 9;
    return { power: [[x, y, b.z * 0.72], [x, y, b.z * 0.72 - b.od * 1.35]], signal: [0, 1, 2].map((i) => [x, y, -b.z * 0.38 - i * 2]) };
  },
  board(k, s, t) {
    const b = this.span(s), pads = this.leads(s), box = k.block([b.x0, b.y0 - 0.02, -b.z], [b.x1, b.y1, b.z]);
    const wire = (p, od, tint, n) => [{ solid: k.pipe([[b.x1 - 0.5, p[1], p[2]], [p[0] - 2, p[1], p[2]]], od / 2, n), tint }, { solid: k.pipe([[p[0] - 2.5, p[1], p[2]], p], od * 0.3, 3), tint: TINT.solder }];
    return [{ solid: box, tint: t.box }, ...pads.power.flatMap((p, i) => wire(p, b.od, [TINT.red, TINT.blackwire][i], 5)),
      ...pads.signal.flatMap((p, i) => wire(p, 1.5, [TINT.blackwire, TINT.red, TINT.white][i], 3))];
  },
  ports(s) {
    const pads = this.leads(s), port = (type, at) => ({ type, pads: at.length, at: at[0].map((_, i) => at.reduce((sum, p) => sum + p[i], 0) / at.length), dir: [1, 0, 0], padsAt: at });
    return { power: port('dc', pads.power), signal: port('signal', pads.signal) };
  },
  hulls(s) {
    const b = this.span(s), y = slices(s), h = s.side / 2;
    return [boxHull([-h, y.a, -h], [h, y.flange, h]), cylHull(s.od / 2, y.flange, y.springs, { n: 16 }), boxHull([b.x0, b.y0, -b.z], [b.x1, b.y1, b.z])];
  },
  box(s) {
    const h = max(s.side, s.od) / 2, up = s.does === 'hold' ? (s.od / 2) * 1.2 + 1.4 * max(1.3, s.od * 0.0225) : 0;
    return [[-h, -s.w / 2, -h], [this.leads(s).power[0][0], s.w / 2, max(h, up)]];
  },
  axis: (s) => ({ at: [0, 0, 0], d: s.d, length: s.w, from: -s.w / 2, to: s.w / 2 }),
  mount: (s) => ({ face: -s.w / 2, side: 'back', holes: 4, pcd: Math.round(corner(s) * Math.SQRT2 * 20) / 10, thread: `M${s.bolt}` }),
};
