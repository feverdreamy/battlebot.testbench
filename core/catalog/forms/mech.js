// Crossed roller bearings, gears without a motor, a servo with a flange. Origin: middle of the body, on the axis. The side that turns points to +Y.
import { TINT, circle, spread, cylHull, boxHull, spin } from '../kit.js';

export const crossroller = {
  tint: () => ({ outer: { look: 'steel-ground', colour: null }, inner: spin({ look: 'steel-ground', colour: null }), gap: { look: 'steel-scale', colour: '#1a1b1e' } }),
  build(k, s, t) {
    const [R, r, h] = [s.od / 2, s.d / 2, s.w / 2], mid = (R + r) / 2, wall = (R - r) * 0.04, hole = Math.max(1.2, (R - r) * 0.13);
    const n = s.od > 100 ? 12 : 8, holes = (at) => spread(n, at).map(([x, z]) => circle(hole, n > 8 ? 4 : 5, x, z));
    const outer = k.prism([circle(R, 28), circle(mid + wall, 24), ...holes(R - (R - mid) * 0.46)], -h, h);
    const inner = k.prism([circle(mid - wall, 24), circle(r, 24), ...holes(r + (mid - r) * 0.46)], -h, h);
    return [{ solid: outer, tint: t.outer }, { solid: inner, tint: t.inner }, { solid: k.tube(mid + wall + 0.1, mid - wall - 0.1, -h * 0.86, h * 0.86, { n: 24 }), tint: t.gap }];
  },
  ports: () => ({}),
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => [[-s.od / 2, -s.w / 2, -s.od / 2], [s.od / 2, s.w / 2, s.od / 2]],
  axis: (s) => ({ at: [0, 0, 0], d: s.d, length: s.w, from: -s.w / 2, to: s.w / 2 }),
};

// s: { d, l: the body, flange, out: how far it stands out, bore: for the motor's shaft }
export const gearhead = {
  tint: (s) => ({ main: { look: 'aluminium', colour: s.colour ?? '#383b41' }, ring: { look: 'steel-ground', colour: null }, flange: spin({ look: 'steel-ground', colour: null }), seat: TINT.alu }),
  build(k, s, t) {
    const R = s.d / 2, [y0, y1] = [-s.l / 2, s.l / 2], rf = s.flange / 2, bore = s.bore / 2 + 0.05;
    const holes = spread(8, R * 0.86).map(([x, z]) => circle(R * 0.042, 4, x, z));
    const body = k.prism([circle(R, 24), circle(rf * 0.8, 14), ...holes], y0 + s.l * 0.16, y1);
    const ring = k.tube(R + 0.4, R - 1.5, y0 + s.l * 0.4, y0 + s.l * 0.66, { n: 24 });
    const back = k.prism([circle(R * 0.94, 24), circle(bore, 12), ...spread(4, s.d * 0.21, PI4).map(([x, z]) => circle(1.7, 4, x, z))], y0, y0 + s.l * 0.2);
    const flange = k.prism([circle(rf, 24), circle(rf * 0.3, 12), ...spread(8, rf * 0.74).map(([x, z]) => circle(rf * 0.075, 4, x, z))], y0 + s.l * 0.24, y1 + s.out);
    return [{ solid: body, tint: t.main }, { solid: ring, tint: t.ring }, { solid: back, tint: t.seat }, { solid: flange, tint: t.flange }];
  },
  ports: () => ({}),
  hulls: (s) => [cylHull(s.d / 2, -s.l / 2, s.l / 2), cylHull(s.flange / 2, s.l / 2, s.l / 2 + s.out, { n: 12 })],
  box: (s) => [[-s.d / 2 - 0.4, -s.l / 2, -s.d / 2 - 0.4], [s.d / 2 + 0.4, s.l / 2 + s.out, s.d / 2 + 0.4]],
  axis: (s) => ({ at: [0, s.l / 2 + s.out / 2, 0], d: s.flange, length: s.out, from: s.l / 2, to: s.l / 2 + s.out }),
  mount: (s) => ({ face: s.l / 2, side: 'front', holes: 8, pcd: s.d * 0.86, thread: 'M4' }),
};
const PI4 = Math.PI / 4;

// s: { l (x), w (z), h (y), shaftIn: from the near end to the shaft, flange, out }
export const blockservo = {
  tint: (s) => ({ main: { look: 'aluminium', colour: s.colour ?? '#2b2f36' }, rib: { look: 'aluminium', colour: null }, flange: spin({ look: 'steel-ground', colour: null }), lead: TINT.blackwire }),
  span: (s) => ({ x0: s.shaftIn - s.l, x1: s.shaftIn, y0: -s.h / 2, y1: s.h / 2 }),
  build(k, s, t) {
    const { x0, x1, y0, y1 } = this.span(s), w = s.w / 2, rf = s.flange / 2;
    const body = k.cut(k.block([x0, y0, -w], [x1, y1, w], 4, 'y'), this.holes(s).map(([x, z]) => k.rod(2.1, y1 - 14, y1 + 1, { u: x, v: z, n: 6 })));
    const ribs = Array.from({ length: 5 }, (_, i) => k.block([x0 + 6, y0 + 8 + i * 9, -w - 1.6], [x0 + s.l * 0.62, y0 + 12 + i * 9, w + 1.6]));
    const flange = k.prism([circle(rf, 32), ...spread(6, rf * 0.68).map(([x, z]) => circle(1.6, 6, x, z))], y1 - 4, y1 + s.out);
    const gland = k.block([x0 - 9, y0 + 8, -13], [x0 + 1, y0 + 24, 13], 2, 'x');
    return [{ solid: body, tint: t.main }, { solid: ribs, tint: t.rib }, { solid: flange, tint: t.flange }, { solid: gland, tint: t.lead }];
  },
  holes(s) { const { x0, x1 } = this.span(s), w = s.w / 2; return [x0 + 8, x1 - 6].flatMap((x) => [[x, 8 - w], [x, w - 8]]); },
  ports(s) {
    const { x0, y0 } = this.span(s), at = [x0 - 9, y0 + 16];
    const pads = (n, z, gap) => Array.from({ length: n }, (_, i) => [...at, z + (i - (n - 1) / 2) * gap]);
    return { power: { type: 'dc', pads: 2, at: [...at, 7], dir: [-1, 0, 0], padsAt: pads(2, 7, 5) }, signal: { type: 'signal', pads: 3, at: [...at, -7], dir: [-1, 0, 0], padsAt: pads(3, -7, 2.54) } };
  },
  hulls(s) { const { x0, x1, y0, y1 } = this.span(s); return [boxHull([x0, y0, -s.w / 2], [x1, y1, s.w / 2]), cylHull(s.flange / 2, y1, y1 + s.out, { n: 12 })]; },
  box(s) { const { x0, x1, y0, y1 } = this.span(s); return [[x0 - 9, y0, -s.w / 2 - 1.6], [x1, y1 + s.out, s.w / 2 + 1.6]]; },
  axis(s) { const y = s.h / 2; return { at: [0, y + s.out / 2, 0], d: s.flange, length: s.out, from: y, to: y + s.out }; },
  mount(s) { return { face: s.h / 2, side: 'front', holes: 4, pcd: null, thread: 'M5' }; },
};
