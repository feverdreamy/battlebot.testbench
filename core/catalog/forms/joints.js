// Joint drives (motor, gear, encoder and controller in one flat can) and gyro stabilisers.
// Origin: middle of the body, on the axis. The flange that turns points to +Y.
import { TINT, circle, spread, cylHull, spin } from '../kit.js';

// s: { d, l: the can, flange: its diameter, out: how far it stands out, bore }
export const jointdrive = {
  tint: (s) => ({ main: { look: 'aluminium', colour: s.colour ?? '#2b2f36' }, face: { look: 'aluminium', colour: null },
    flange: spin({ look: 'steel-ground', colour: null }), bolt: TINT.bolt ?? { look: 'steel-scale', colour: null }, lead: TINT.blackwire }),
  build(k, s, t) {
    const R = s.d / 2, y0 = -s.l / 2, y1 = s.l / 2, rf = s.flange / 2;
    // the ribs over the windings are one band here; client/parts/drive-joint.js draws them
    const can = k.lathe([[0, y0], [R - 3, y0], [R + 0.6, y0 + s.l * 0.16], [R + 0.6, y0 + s.l * 0.78], [R, y0 + s.l * 0.8], [R, y1 - 2], [R - 2, y1], [0, y1]], 24);
    const ring = k.tube(R * 0.94, rf + 1, y1 - 0.8, y1, { n: 24 });   // ground flat: what is screwed on the front lies on it
    const flange = k.cut(k.rod(rf, y1, y1 + s.out, { n: 24 }), spread(6, rf * 0.72).map(([x, z]) => k.rod(s.flange * 0.05, y1 + 1, y1 + s.out + 1, { u: x, v: z, n: 6 })));
    const heads = spread(8, R * 0.86, 0.2).map(([x, z]) => k.rod(R * 0.045, y1 - 0.4, y1, { u: x, v: z, n: 4 }));                // its eight threads, seen from in front
    const box = k.block([-R - s.d * 0.11, y0 + 2, -s.d * 0.2], [-R * 0.8, y0 + s.l * 0.62, s.d * 0.2], 2, 'y');
    return [{ solid: [can, box], tint: t.main }, { solid: ring, tint: t.face }, { solid: flange, tint: t.flange }, { solid: heads, tint: t.bolt }];
  },
  ports(s) {
    const x = -s.d / 2 - s.d * 0.11, y = -s.l / 2 + 2 + s.l * 0.25;
    const pads = (n, z, gap) => Array.from({ length: n }, (_, i) => [x, y, z + (i - (n - 1) / 2) * gap]);
    return {
      power: { type: 'dc', pads: 2, at: [x, y, s.d * 0.1], dir: [-1, 0, 0], padsAt: pads(2, s.d * 0.1, 5) },
      signal: { type: 'signal', pads: 3, at: [x, y, -s.d * 0.1], dir: [-1, 0, 0], padsAt: pads(3, -s.d * 0.1, 2.54) },
    };
  },
  hulls(s) { return [cylHull(s.d / 2, -s.l / 2, s.l / 2), cylHull(s.flange / 2, s.l / 2, s.l / 2 + s.out, { n: 12 })]; },
  box(s) { const R = s.d / 2 + 0.6; return [[-s.d * 0.61, -s.l / 2, -R], [R, s.l / 2 + s.out, R]]; },
  axis(s) { const y = s.l / 2; return { at: [0, y + s.out / 2, 0], d: s.flange, length: s.out, from: y, to: y + s.out }; },
  mount(s) { return { face: s.l / 2, side: 'front', holes: 8, pcd: s.d * 0.86, thread: s.d > 95 ? 'M5' : 'M4' }; },
};
