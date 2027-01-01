// Motors, gearmotors and servos. Origin: middle of the body, on the shaft's axis. Output shaft towards +Y.
import {
  TINT, PHASES, spin, circle, dShape, plate, openings, spread, cylHull, boxHull,
} from '../kit.js';

const { PI } = Math;

// Three (or two) leads side by side, pointing backwards (-X).
export function leadSet(k, { from, to, y, z = 0, od, n, tints, sides = 5 }) {
  return Array.from({ length: n }, (_, i) => {
    const across = (i - (n - 1) / 2) * od * 1.25;
    const wire = k.pipe([[from, y, z + across], [to + od * 1.1, y, z + across]], od / 2, sides);
    const tip = k.pipe([[to + od * 1.1, y, z + across], [to, y, z + across]], od * 0.3, 4);
    return [{ solid: wire, tint: tints[i] }, { solid: tip, tint: TINT.solder }];
  }).flat();
}

const leadPads = (x, y, z, od, n) => Array.from({ length: n }, (_, i) => [x, y, z + (i - (n - 1) / 2) * od * 1.25]);

function output(s, front) {
  return { at: [0, front + s.out / 2, 0], d: s.shaft, length: s.out, from: front, to: front + s.out };
}

// ---- brushless outrunner: the can turns, the cross at the back is bolted down -------------------

const outrunnerShape = (s) => {
  const back = -s.l / 2;
  const front = s.l / 2;
  const cross = Math.max(1.6, s.d * 0.05);
  const flat = s.l < 0.45 * s.d;                    // pancake
  return {
    back, front, cross, flat,
    canFrom: back + cross + Math.max(1.5, s.l * 0.07),
    cap: Math.max(1.6, s.l * (flat ? 0.12 : 0.08)),
    leadY: back + cross + Math.max(s.lead * 0.62, s.l * 0.05),
    tip: -(s.d / 2 + Math.max(7, s.lead * 4)),
  };
};

export const outrunner = {
  tint: (s) => ({
    main: spin({ look: 'steel-scale', colour: s.colour ?? null }),
    cap: spin({ look: 'aluminium', colour: s.capColour ?? null }),
    base: TINT.alu, copper: TINT.copper, shaft: spin(TINT.steel),
  }),
  build(k, s, t) {
    const g = outrunnerShape(s);
    const n = 22;
    const R = s.d / 2;
    const wall = Math.max(1.2, R * 0.11);
    const can = k.prism([circle(R, n), circle(R - wall, 12)], g.canFrom, g.front - g.cap);
    // Front bell: open between the spokes, so the windings show.
    const spokes = 5;
    const bell = k.prism([circle(R, n), ...openings(spokes, R * 0.8, R * 0.36, R * 0.17, 3)], g.front - g.cap, g.front);
    const boss = k.rod(Math.max(s.shaft * 0.9, R * 0.24), g.front - g.cap / 2, g.front + Math.max(1, s.d * 0.04), { n: 9 });
    // Copper heads between the teeth, seen from both ends.
    const lobes = s.lobes ?? 9;
    const coil = Array.from({ length: lobes }, (_, i) => {
      const a = (2 * PI * i) / lobes;
      const half = PI / lobes;
      return [[-0.62, 0.78], [0, 1], [0.62, 0.78]].map(([f, r]) => [
        (R - wall * 1.7) * r * Math.cos(a + f * half), (R - wall * 1.7) * r * Math.sin(a + f * half)]);
    }).flat();
    const copper = k.prism(coil, g.canFrom + 0.3, g.front - g.cap - Math.max(0.6, s.l * 0.03));
    // Fixed base and mounting cross.
    const hub = k.rod(R * 0.5, g.back + g.cross, g.canFrom + 1, { n: 9 });
    const arm = R * 0.97;
    const half = R * 0.2;
    const star = [[arm, -half], [arm, half], [half, half], [half, arm], [-half, arm], [-half, half], [-arm, half],
      [-arm, -half], [-half, -half], [-half, -arm], [half, -arm], [half, -half]];
    const holes = spread(4, s.pcd / 2).map(([x, z]) => circle(s.thread * 0.58, 4, x, z));
    const cross = k.prism([star, ...holes], g.back, g.back + g.cross);
    const shaft = k.prism(dShape(s.shaft / 2, 12), g.back + g.cross * 0.4, g.front + s.out);
    return [
      { solid: can, tint: t.main }, { solid: [bell, boss], tint: t.cap }, { solid: copper, tint: t.copper },
      { solid: [hub, cross], tint: t.base }, { solid: shaft, tint: t.shaft },
      ...leadSet(k, { from: -R * 0.4, to: g.tip, y: g.leadY, od: s.lead, n: 3, tints: PHASES }),
    ];
  },
  ports(s) {
    const g = outrunnerShape(s);
    return { leads: { type: 'phase', pads: 3, at: [g.tip, g.leadY, 0], dir: [-1, 0, 0],
      padsAt: leadPads(g.tip, g.leadY, 0, s.lead, 3) } };
  },
  hulls: (s) => [cylHull(s.d / 2, -s.l / 2, s.l / 2), cylHull(s.shaft / 2, s.l / 2, s.l / 2 + s.out, { n: 8 })],
  box: (s) => [[outrunnerShape(s).tip, -s.l / 2, -s.d / 2], [s.d / 2, s.l / 2 + s.out, s.d / 2]],
  axis: (s) => output(s, s.l / 2),
  mount: (s) => ({ face: -s.l / 2, side: 'back', holes: 4, pcd: s.pcd, thread: `M${s.thread}` }),
};

// ---- inrunner: finned can that stands still, tapped holes in the front --------------------------

export const inrunner = {
  tint: (s) => ({
    main: { look: 'aluminium', colour: s.colour ?? '#2b2d31' }, cap: { look: 'aluminium', colour: s.capColour ?? '#8d1f1b' },
    shaft: spin(TINT.steel), tab: TINT.brass,
  }),
  build(k, s, t) {
    const R = s.d / 2;
    const [back, front] = [-s.l / 2, s.l / 2];
    const cap = Math.max(3, s.l * 0.11);
    const fins = 10;
    const ribbed = Array.from({ length: fins }, (_, i) => {
      const a = (2 * PI * i) / fins;
      const w = PI / fins;
      return [[-0.55, 1], [0.55, 1], [0.65, 0.92], [1.35, 0.92]].map(([f, r]) =>
        [R * r * Math.cos(a + f * w), R * r * Math.sin(a + f * w)]);
    }).flat();
    const body = k.prism(ribbed, back + cap, front - cap);
    const holes = spread(s.holes ?? 4, s.pcd / 2, PI / 4).map(([x, z]) =>
      k.rod(s.thread * 0.45, front - 3, front + 1, { u: x, v: z, n: 5 }));
    const face = k.cut(k.rod(R, front - cap, front, { n: 20 }), holes);
    const rear = k.rod(R, back, back + cap, { n: 20 });
    const boss = k.rod(Math.max(s.shaft, R * 0.34), front - 1, front + 2, { n: 12 });
    const shaft = k.prism(dShape(s.shaft / 2, 12), front - 2, front + s.out);
    return [
      { solid: body, tint: t.main }, { solid: [face, rear, boss], tint: t.cap }, { solid: shaft, tint: t.shaft },
      ...leadSet(k, { from: -R * 0.7, to: this.tip(s), y: back + cap / 2, od: s.lead, n: 3, tints: PHASES }),
    ];
  },
  tip: (s) => -(s.d / 2 + Math.max(7, s.lead * 4)),
  leadY: (s) => -s.l / 2 + Math.max(3, s.l * 0.11) / 2,
  ports(s) {
    const [x, y] = [this.tip(s), this.leadY(s)];
    return { leads: { type: 'phase', pads: 3, at: [x, y, 0], dir: [-1, 0, 0], padsAt: leadPads(x, y, 0, s.lead, 3) } };
  },
  hulls: (s) => [cylHull(s.d / 2, -s.l / 2, s.l / 2), cylHull(s.shaft / 2, s.l / 2, s.l / 2 + s.out, { n: 8 })],
  box(s) { return [[this.tip(s), -s.l / 2, -s.d / 2], [s.d / 2, s.l / 2 + s.out, s.d / 2]]; },
  axis: (s) => output(s, s.l / 2),
  mount: (s) => ({ face: s.l / 2, side: 'front', holes: s.holes ?? 4, pcd: s.pcd, thread: `M${s.thread}` }),
};

// ---- brushed can motor: folded steel can, plastic or cast end, two brass tabs -------------------

function brushedCan(k, s, back, front, t, { face = true } = {}) {
  const R = s.dm / 2;
  const end = Math.max(2, (front - back) * 0.16);
  const can = k.rod(R, back + end, front, { n: 24 });
  // Cooling slots cut into the can, showing the armature inside.
  const slots = [0, 1, 2, 3].map((i) => k.turn(
    k.block([R * 0.8, back + end * 1.8, -R * 0.24], [R * 1.1, back + end * 1.8 + (front - back) * 0.24, R * 0.24]), 0,
    45 + 90 * i, 0));
  const pieces = [
    { solid: k.cut(can, slots), tint: t.can },
    { solid: k.rod(R * 0.93, back, back + end, { n: 20 }), tint: t.end },
    { solid: k.rod(R * 0.3, back - R * 0.12, back + 1, { n: 12 }), tint: t.end },
  ];
  if (face) pieces.push({ solid: k.rod(R * 0.34, front - 1, front + R * 0.12, { n: 14 }), tint: t.can });
  return pieces;
}

// Tabs stand out of the end cap at +-z and are bent back towards -X.
const tabLayout = (s, back) => {
  const R = s.dm / 2;
  const size = Math.max(1.6, R * 0.16);
  return { size, x: -(R + Math.max(4, R * 0.35)), y: back + Math.max(1.2, R * 0.12), z: R * 0.45 };
};

function tabs(k, s, back, t) {
  const g = tabLayout(s, back);
  return [1, -1].map((side) => ({
    solid: k.block([g.x, g.y - g.size * 0.2, side * g.z - g.size / 2],
      [-s.dm * 0.25, g.y + g.size * 0.2, side * g.z + g.size / 2]),
    tint: t.tab,
  }));
}

const tabPort = (s, back) => {
  const g = tabLayout(s, back);
  return {
    leads: { type: 'phase', pads: 2, at: [g.x, g.y, 0], dir: [-1, 0, 0], padsAt: [[g.x, g.y, g.z], [g.x, g.y, -g.z]] },
  };
};

export const brushedcan = {
  tint: (s) => ({ can: { look: 'steel-ground', colour: s.colour ?? null }, end: s.metalEnd ? TINT.alu : TINT.plastic,
    tab: TINT.brass, shaft: spin(TINT.steel) }),
  view: (s) => ({ ...s, dm: s.d }),
  build(k, raw, t) {
    const s = this.view(raw);
    const [back, front] = [-s.l / 2, s.l / 2];
    const holes = spread(s.holes ?? 2, s.pcd / 2).map(([x, z]) =>
      k.rod(s.thread * 0.45, front - 2.5, front + 1, { u: x, v: z, n: 6 }));
    const pieces = brushedCan(k, s, back, front, t);
    pieces[0].solid = k.cut(pieces[0].solid, holes);
    const shaft = k.prism(dShape(s.shaft / 2, 12, 0.86), front - 2, front + s.out);
    return [...pieces, ...tabs(k, s, back, t), { solid: shaft, tint: t.shaft }];
  },
  ports(raw) { return tabPort(this.view(raw), -raw.l / 2); },
  hulls: (s) => [cylHull(s.d / 2, -s.l / 2, s.l / 2), cylHull(s.shaft / 2, s.l / 2, s.l / 2 + s.out, { n: 8 })],
  box: (s) => [[tabLayout({ dm: s.d }, 0).x, -s.l / 2 - s.d * 0.06, -s.d / 2], [s.d / 2, s.l / 2 + s.out, s.d / 2]],
  axis: (s) => output(s, s.l / 2),
  mount: (s) => ({ face: s.l / 2, side: 'front', holes: s.holes ?? 2, pcd: s.pcd, thread: `M${s.thread}` }),
};

// ---- gearmotor: planetary gearbox in front, motor behind ----------------------------------------
// s: { d, lg: gearbox, dm, lm: motor, brushless, shaft, out, pcd, thread }

export const gearmotor = {
  tint: (s) => ({
    main: { look: 'steel-ground', colour: null }, face: { look: 'aluminium', colour: s.colour ?? null },
    can: s.brushless ? spin(TINT.black) : { look: 'steel-stainless', colour: null },
    end: s.brushless ? TINT.alu : TINT.plastic,
    tab: TINT.brass, shaft: spin(TINT.steel), bolt: TINT.black, copper: TINT.copper,
  }),
  span: (s) => ({ back: -(s.lg + s.lm) / 2, front: (s.lg + s.lm) / 2, mid: (s.lm - s.lg) / 2 }),
  build(k, s, t) {
    const g = this.span(s);
    const n = s.brushless ? 20 : 24;
    const R = s.d / 2;
    const rm = s.dm / 2;
    const plateT = Math.max(2, s.lg * 0.16);
    const holes = spread(4, s.pcd / 2).map(([x, z]) => k.rod(s.thread * 0.45, g.front - 3, g.front + 1,
      { u: x, v: z, n: 5 }));
    const heads = spread(4, s.pcd / 2, PI / 4).map(([x, z]) =>
      k.rod(s.thread * 0.8, g.front, g.front + s.thread * 0.35, { u: x, v: z, n: 6 }));
    const face = k.cut(k.rod(R, g.front - plateT, g.front, { n }), holes);
    const boss = k.rod(Math.max(s.shaft * 0.95, R * 0.42), g.front - 1, g.front + Math.max(1.2, R * 0.12), { n: 13 });
    const ring = k.rod(R * 0.965, g.mid + plateT * 0.8, g.front - plateT, { n });
    const adapter = k.rod(Math.max(R, rm * 0.96), g.mid, g.mid + plateT * 0.8, { n });
    const shaft = k.prism(dShape(s.shaft / 2, 12), g.front - 2, g.front + s.out);
    const motor = s.brushless ? this.bell(k, s, g, t) : [
      ...brushedCan(k, s, g.back, g.mid, t, { face: false }), ...tabs(k, s, g.back, t)];
    return [
      { solid: ring, tint: t.main }, { solid: [face, adapter, boss], tint: t.face }, { solid: heads, tint: t.bolt },
      { solid: shaft, tint: t.shaft }, ...motor,
    ];
  },
  // A small outrunner behind the gearbox, bolted to it by its base.
  bell(k, s, g, t) {
    const rm = s.dm / 2;
    const gap = Math.max(1.2, s.lm * 0.1);
    const can = k.prism([circle(rm, 16), circle(rm * 0.88, 10)], g.back + 2, g.mid - gap);
    const cap = k.prism([circle(rm, 16), ...openings(4, rm * 0.78, rm * 0.36, rm * 0.2, 3)], g.back, g.back + 2);
    const copper = k.prism(circle(rm * 0.8, 7).flatMap(([x, z], i) => {
      const [u, v] = circle(rm * 0.62, 7, 0, 0, PI / 7)[i];
      return [[x, z], [u, v]];
    }), g.back + 2.6, g.mid - gap * 0.4);
    const base = [k.rod(rm * 0.55, g.mid - gap * 1.2, g.mid + 0.5, { n: 9 }), k.rod(rm * 0.2, g.back, g.mid, { n: 8 })];
    return [
      { solid: [can, cap], tint: t.can }, { solid: copper, tint: t.copper }, { solid: base, tint: t.end },
      ...leadSet(k, { from: -rm * 0.4, to: this.tip(s), y: g.mid - gap * 0.5, od: s.lead, n: 3, tints: PHASES }),
    ];
  },
  tip: (s) => -(s.dm / 2 + Math.max(6, (s.lead ?? 1.5) * 4)),
  ports(s) {
    const g = this.span(s);
    if (!s.brushless) return tabPort(s, g.back);
    const y = g.mid - Math.max(1.2, s.lm * 0.1) * 0.5;
    const x = this.tip(s);
    return { leads: { type: 'phase', pads: 3, at: [x, y, 0], dir: [-1, 0, 0], padsAt: leadPads(x, y, 0, s.lead, 3) } };
  },
  hulls(s) {
    const g = this.span(s);
    return [cylHull(s.d / 2, g.mid, g.front), cylHull(s.dm / 2, g.back, g.mid),
      cylHull(s.shaft / 2, g.front, g.front + s.out, { n: 8 })];
  },
  box(s) {
    const g = this.span(s);
    const R = Math.max(s.d, s.dm) / 2;
    const x = s.brushless ? this.tip(s) : tabLayout(s, 0).x;
    return [[Math.min(-R, x), g.back - (s.brushless ? 0 : s.dm * 0.06), -R], [R, g.front + s.out, R]];
  },
  axis(s) { return output(s, this.span(s).front); },
  mount(s) { return { face: this.span(s).front, side: 'front', holes: 4, pcd: s.pcd, thread: `M${s.thread}` }; },
};

// ---- gearbox with the shaft beside the motor (cheap spur gearmotors, wheelchair drives) ---------
// s: { d, lg, dm, lm, off: shaft above the motor's centre, ... }. Origin stays on the shaft's axis.

export const spurbox = {
  tint: gearmotor.tint,
  span: gearmotor.span,
  build(k, s, t) {
    const g = this.span(s);
    const R = s.d / 2;
    const z = -s.off;
    const holes = spread(6, s.pcd / 2).map(([x, v]) => k.rod(s.thread * 0.45, g.front - 3, g.front + 1,
      { u: x, v: v + z, n: 6 }));
    const ring = k.cut(k.rod(R, g.mid, g.front, { n: 30, v: z }), holes);
    const cover = k.rod(R * 1.0, g.front - s.lg * 0.18, g.front, { n: 30, v: z });
    const boss = k.rod(Math.max(s.shaft, R * 0.33), g.front - 1, g.front + Math.max(2, R * 0.28), { n: 16 });
    const shaft = k.prism(dShape(s.shaft / 2, 12), g.front - 2, g.front + s.out);
    const motor = [...brushedCan(k, s, g.back, g.mid, t, { face: false }), ...tabs(k, s, g.back, t)]
      .map((piece) => ({ ...piece, solid: k.move(piece.solid, 0, 0, z) }));
    return [
      { solid: ring, tint: t.main }, { solid: [k.cut(cover, holes), boss], tint: t.face }, { solid: shaft, tint: t.shaft },
      ...motor,
    ];
  },
  ports(s) {
    const port = tabPort(s, this.span(s).back).leads;
    const drop = ([x, y, z]) => [x, y, z - s.off];
    return { leads: { ...port, at: drop(port.at), padsAt: port.padsAt.map(drop) } };
  },
  hulls(s) {
    const g = this.span(s);
    return [
      cylHull(s.d / 2, g.mid, g.front, { v: -s.off }), cylHull(s.dm / 2, g.back, g.mid, { v: -s.off }),
      cylHull(s.shaft / 2, g.front, g.front + s.out, { n: 8 }),
    ];
  },
  box(s) {
    const g = this.span(s);
    const R = Math.max(s.d, s.dm) / 2;
    return [[Math.min(-R, tabLayout(s, 0).x), g.back - s.dm * 0.06, -s.off - R],
      [R, g.front + s.out, Math.max(R - s.off, s.shaft / 2)]];
  },
  axis(s) { return output(s, this.span(s).front); },
  mount(s) { return { face: this.span(s).front, side: 'front', holes: 6, pcd: s.pcd, thread: `M${s.thread}` }; },
};

// ---- servo --------------------------------------------------------------------------------------
// s: { l (x), w (z), h (y), shaftIn: distance from the near end to the shaft, spline, horn }

const servoShape = (s) => {
  const x1 = s.shaftIn;
  const bottom = -s.h * 0.62;
  const top = bottom + s.h;
  return { x0: x1 - s.l, x1, bottom, top, ear: s.l * 0.14, earY: bottom + s.h * 0.72 };
};

export const servo = {
  tint: (s) => ({
    main: { look: 'abs', colour: s.colour ?? '#1c1d20' }, metal: s.metal ? { look: 'aluminium', colour: null }
      : { look: 'abs', colour: '#2a2b2f' },
    horn: spin({ look: s.metal ? 'aluminium' : 'nylon', colour: s.metal ? '#a6262a' : null }), gear: spin(TINT.brass),
  }),
  build(k, s, t) {
    const g = servoShape(s);
    const c = Math.min(2, s.w * 0.08);
    const w = s.w / 2;
    const cut1 = g.bottom + s.h * 0.2;
    const cut2 = g.bottom + s.h * 0.82;
    const lower = k.block([g.x0, g.bottom, -w], [g.x1, cut1, w], c, 'y');
    const middle = k.block([g.x0, cut1, -w], [g.x1, cut2, w], c, 'y');
    const upper = k.block([g.x0, cut2, -w], [g.x1, g.top, w], c, 'y');
    const earT = Math.max(1.5, s.h * 0.065);
    const holes = [g.x0 - g.ear * 0.55, g.x1 + g.ear * 0.55].flatMap((x) =>
      [-1, 1].map((side) => circle(s.w * 0.11, 6, x, side * s.w * 0.25)));
    const ears = k.prism([plate(s.l + 2 * g.ear, s.w * 0.95, c, (g.x0 + g.x1) / 2, 0), ...holes], g.earY - earT, g.earY);
    const tower = k.rod(s.w * 0.36, g.top - 0.5, g.top + s.h * 0.05, { n: 16 });
    const spline = k.rod(s.spline / 2, g.top, g.top + s.h * 0.16, { n: 12 });
    // Horn: a tapered arm with threaded holes, lying forwards (+X) at 0 degrees.
    const y0 = g.top + s.h * 0.06;
    const y1 = y0 + Math.max(2, s.h * 0.1);
    const [ri, ro] = [s.spline * 0.85, s.spline * 0.55];
    const armHoles = [0.55, 0.78, 1].map((f) => circle(Math.max(0.6, s.spline * 0.16), 6, s.horn * f, 0));
    const arm = [...circle(ri, 14).filter(([x]) => x <= ri * 0.3), [s.horn, -ro], [s.horn + ro * 0.8, -ro * 0.5],
      [s.horn + ro * 0.8, ro * 0.5], [s.horn, ro]]
      .sort((a, b) => Math.atan2(a[1], a[0] - ri * 0.4) - Math.atan2(b[1], b[0] - ri * 0.4));
    const horn = k.prism([arm, ...armHoles], y0, y1);
    const screw = k.rod(s.spline * 0.36, y1 - 0.5, y1 + s.spline * 0.18, { n: 6 });
    const wires = [TINT.blackwire, TINT.red, TINT.white].map((tint, i) => ({
      solid: k.pipe([[g.x0 + 1, g.bottom + s.h * 0.1, (i - 1) * s.lead],
        [this.tip(s), g.bottom + s.h * 0.1, (i - 1) * s.lead]], s.lead / 2, 5), tint,
    }));
    return [
      { solid: [lower, upper, ears, tower], tint: t.main }, { solid: middle, tint: t.metal },
      { solid: [horn, screw], tint: t.horn },
      { solid: spline, tint: t.gear }, ...wires,
    ];
  },
  tip: (s) => servoShape(s).x0 - Math.max(6, s.l * 0.16),
  ports(s) {
    const g = servoShape(s);
    const y = g.bottom + s.h * 0.1;
    const x = this.tip(s);
    return { signal: { type: 'signal', pads: 3, at: [x, y, 0], dir: [-1, 0, 0],
      padsAt: [-1, 0, 1].map((i) => [x, y, i * s.lead]) } };
  },
  hornSpan(s) {
    const top = servoShape(s).top;
    const y0 = top + s.h * 0.06;
    return [y0, y0 + Math.max(2, s.h * 0.1)];
  },
  hulls(s) {
    const g = servoShape(s);
    const [y0, y1] = this.hornSpan(s);
    const r = s.spline * 0.85;
    return [boxHull([g.x0, g.bottom, -s.w / 2], [g.x1, g.top, s.w / 2]),
      boxHull([-r, y0, -r], [s.horn + s.spline * 0.44, y1, r])];
  },
  box(s) {
    const g = servoShape(s);
    const right = Math.max(g.x1 + g.ear, s.horn + s.spline * 0.44);
    return [[Math.min(this.tip(s), g.x0 - g.ear), g.bottom, -s.w / 2],
      [right, this.hornSpan(s)[1] + s.spline * 0.18, s.w / 2]];
  },
  axis(s) {
    const [y0, y1] = this.hornSpan(s);
    return { at: [0, (y0 + y1) / 2, 0], d: s.spline, length: y1 - y0, from: y0, to: y1 };
  },
  mount(s) { return { face: servoShape(s).earY, side: 'front', holes: 4, pcd: null, thread: s.w > 25 ? 'M5' : 'M3' }; },
};
