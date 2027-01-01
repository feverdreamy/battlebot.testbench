// Bearings, shafts, hubs, belts, chains and gears. Axis on local Y, origin in the middle.
import {
  TINT, spin, circle, openings, spread, cylHull, boxHull,
} from '../kit.js';
import { PITCHES, beltPitchDiameter, chainPitchDiameter } from '../formulas.js';

const { PI, cos, sin, sqrt, atan2, min, max, round, floor } = Math;
const bore = (d, length) => ({ at: [0, 0, 0], d, length, from: -length / 2, to: length / 2 });
const discBox = (r, w) => [[-r, -w / 2, -r], [r, w / 2, r]];
const polar = (r, a) => [r * cos(a), r * sin(a)];

// ---- bearings -----------------------------------------------------------------------------------

// s: { d, od, w, flange: od of the flange or 0, seal: colour }
export const ballbearing = {
  tint: (s) => ({ main: TINT.bright, ball: { look: 'steel-stainless', colour: '#f4f6f8' },
    shield: { look: 'rubber', colour: s.seal ?? '#22252b' }, cage: TINT.brass }),
  build(k, s, t) {
    const [ri, ro] = [s.d / 2, s.od / 2];
    const n = s.od < 14 ? 14 : s.flange ? 16 : s.od < 30 ? 17 : 18;
    const gap = ro - ri;
    const h = s.w / 2;
    // The rings overlap the shield by a hair, which is what holds the drawing together.
    const [i1, o0] = [ri + gap * 0.28, ro - gap * 0.25];
    const mid = (i1 + o0) / 2;
    const ballR = min((o0 - i1) * 0.47, s.w * 0.4);
    const count = max(6, min(8, floor((PI * mid) / (ballR * 1.1))));
    const ring = (a, b) => k.tube(a, b, -h, h, { n });
    const outer = s.flange
      ? k.lathe([[o0, -h], [s.flange / 2, -h], [s.flange / 2, -h + max(0.8, s.w * 0.16)], [ro, -h + max(0.8, s.w * 0.16)],
        [ro, h], [o0, h]], n)
      : ring(ro, o0);
    // Sealed behind; open in front, so the balls show in their brass cage.
    const plateAt = -s.w * 0.04;
    const cage = k.tube(o0, i1, plateAt - s.w * 0.08, plateAt, { n });
    const shield = k.tube(o0, i1, -h * 0.8, plateAt - s.w * 0.08, { n });
    const balls = spread(count, mid, 0.2).map(([x, z]) => k.both(k.ball(ballR, [x, s.w * 0.02, z], 8),
      k.block([-ro, plateAt - s.w * 0.02, -ro], [ro, h, ro])));
    return [{ solid: [outer, ring(i1, ri)], tint: t.main }, { solid: balls, tint: t.ball }, { solid: shield, tint: t.shield },
      { solid: cage, tint: t.cage }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => discBox(max(s.od, s.flange ?? 0) / 2, s.w),
  axis: (s) => bore(s.d, s.w),
};

export const needlebearing = {
  tint: () => ({ main: TINT.steel, roller: TINT.bright }),
  build(k, s, t) {
    const [ri, ro] = [s.d / 2, s.od / 2];
    const wall = (ro - ri) * 0.42;
    const count = max(10, min(18, round((PI * ri) / ((ro - ri) * 0.42))));
    const h = s.w / 2;
    // Needles stand proud of the ring that carries them, all the way through.
    const bumps = Array.from({ length: count }, (_, i) => {
      const [a, half] = [(2 * PI * i) / count, PI / count];
      const deep = ri + (ro - wall - ri) * 0.7;
      return [polar(ri / cos(half * 0.35), a - half * 0.35), polar(ri / cos(half * 0.35), a + half * 0.35),
        polar(deep, a + half * 0.62), polar(deep, a + half * 1.38)];
    }).flat();
    const shell = k.tube(ro, ro - wall, -h, h, { n: 24 });
    const rollers = k.prism([circle(ro - wall, 24), bumps], -h + 0.6, h - 0.6);
    return [{ solid: shell, tint: t.main }, { solid: rollers, tint: t.roller }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => discBox(s.od / 2, s.w),
  axis: (s) => bore(s.d, s.w),
};

// Plain bush, with or without a flange.
export const bush = {
  tint: (s) => ({ main: s.bronze ? { look: 'brass', colour: '#a8772f' } : { look: 'delrin', colour: '#4c5a49' } }),
  build(k, s, t) {
    const [ri, ro, h] = [s.d / 2, s.od / 2, s.w / 2];
    const f = (s.flange ?? s.od) / 2;
    const c = min(0.6, (ro - ri) * 0.4);
    const lip = s.flange ? max(1, (ro - ri) * 0.9) : 0;
    const profile = [[ri, -h + c], [ri + c, -h], ...(s.flange ? [[f, -h], [f, -h + lip], [ro, -h + lip]]
      : [[ro - c, -h], [ro, -h + c]]), [ro, h - c], [ro - c, h], [ri + c, h], [ri, h - c]];
    return [{ solid: k.lathe(profile, 28), tint: t.main }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => discBox(max(s.od, s.flange ?? 0) / 2, s.w),
  axis: (s) => bore(s.d, s.w),
};

// ---- shafts -------------------------------------------------------------------------------------

// s: { d, length, kind: 'round'|'thread'|'hex'|'tube', bore, look }
export const shaft = {
  tint: (s) => ({ main: { look: s.look ?? 'steel-ground', colour: s.colour ?? null } }),
  build(k, s, t) {
    const [r, h] = [s.d / 2, s.length / 2];
    if (s.kind === 'hex') return [{ solid: k.prism(circle(r / cos(PI / 6), 6), -h, h), tint: t.main }];
    if (s.kind === 'tube') return [{ solid: k.tube(r, s.bore / 2, -h, h, { n: 32 }), tint: t.main }];
    if (s.kind === 'thread') {
      // Rings stand for the thread. Long rods get a coarser one so the mesh stays small.
      const turns = min(26, floor(s.length / (s.pitch ?? s.d * 0.16)));
      const step = s.length / turns;
      const edge = Array.from({ length: turns }, (_, i) => [[r * 0.84, -h + i * step], [r, -h + (i + 0.5) * step]]).flat();
      return [{ solid: k.lathe([[0, -h], ...edge, [r * 0.84, h], [0, h]], 8), tint: t.main }];
    }
    const c = min(0.8, r * 0.18);
    return [{ solid: k.lathe([[0, -h], [r - c, -h], [r, -h + c], [r, h - c], [r - c, h], [0, h]], 24), tint: t.main }];
  },
  hulls: (s) => [cylHull(s.d / 2, -s.length / 2, s.length / 2, { n: 12 })],
  box: (s) => {
    const r = s.kind === 'hex' ? s.d / 2 / cos(PI / 6) : s.d / 2;
    return [[-r, -s.length / 2, s.kind === 'hex' ? -s.d / 2 : -r], [r, s.length / 2, s.kind === 'hex' ? s.d / 2 : r]];
  },
  axis: (s) => bore(s.d, s.length),
};

// Split clamp collar, or a plain ring with set screws. s: { d, od, w, split }
export const collar = {
  tint: (s) => ({ main: { look: s.look ?? 'steel-scale', colour: null }, screw: TINT.steel }),
  build(k, s, t) {
    const [ri, ro, h] = [s.d / 2, s.od / 2, s.w / 2];
    const c = min(0.8, (ro - ri) * 0.2);
    let ring = k.lathe([[ri, -h], [ro - c, -h], [ro, -h + c], [ro, h - c], [ro - c, h], [ri, h]], 26);
    const sr = min(s.w * 0.26, (ro - ri) * 0.36);
    const mid = (ri + ro) / 2;
    if (s.split) {
      ring = k.cut(ring, k.block([-s.w * 0.07, -h - 1, 0], [s.w * 0.07, h + 1, ro + 1]));
      const head = k.cut(k.rod(sr, s.w * 0.25, ro * 0.92, { axis: 'x', n: 10, u: 0, v: mid }),
        k.rod(sr * 0.5, ro * 0.6, ro + 1, { axis: 'x', n: 6, u: 0, v: mid }));
      const shank = k.rod(sr * 0.6, -ro * 0.5, s.w * 0.3, { axis: 'x', n: 6, u: 0, v: mid });
      return [{ solid: ring, tint: t.main }, { solid: [head, shank], tint: t.screw }];
    }
    const screws = [0, 90].map((a) => k.turn(k.cut(k.rod(sr, ri * 0.98, ro + 0.3, { axis: 'z', n: 8 }),
      k.rod(sr * 0.5, ro - sr, ro + 1, { axis: 'z', n: 6 })), 0, a, 0));
    return [{ solid: ring, tint: t.main }, { solid: screws, tint: t.screw }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => (s.split ? discBox(s.od / 2, s.w) : [[-s.od / 2, -s.w / 2, -s.od / 2],
    [s.od / 2 + 0.3, s.w / 2, s.od / 2 + 0.3]]),
  axis: (s) => bore(s.d, s.w),
};

// Circlip: an open ring that snaps into a groove in the shaft, with two ears for the pliers. s: { d, od, w, ear }
export const circlip = {
  tint: () => ({ main: TINT.black }),
  build(k, s, t) {
    const [ri, ro, h] = [s.d / 2, s.od / 2, s.w / 2];
    const gap = ri * 0.5;
    const wide = max(1.1, s.ear * 0.42);
    const ring = k.cut(k.tube(ro, ri, -h, h, { n: 32 }), k.block([-gap / 2, -h - 1, 0], [gap / 2, h + 1, ro + 1]));
    const ears = [-1, 1].map((side) => {
      const x = side * (gap / 2 + wide);
      const from = sqrt(max(0, ri * ri - x * x)) + 0.1;
      const ear = k.block([x - wide, -h, from], [x + wide, h, ri + s.ear], wide * 0.4, 'y');
      return k.cut(ear, k.rod(wide * 0.42, -h - 1, h + 1, { n: 8, u: x, v: ri + s.ear - wide * 1.05 }));
    });
    return [{ solid: [ring, ...ears], tint: t.main }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => [[-s.od / 2, -s.w / 2, -s.od / 2], [s.od / 2, s.w / 2, s.d / 2 + s.ear]],
  axis: (s) => bore(s.d, s.w),
};

// Clamp coupling: a slit sleeve over the ends of two shafts, with two screws for each. s: { d, d2, od, w }, d on the -Y side
export const coupling = {
  tint: (s) => ({ main: { look: s.look ?? 'steel-ground', colour: null }, screw: TINT.black }),
  build(k, s, t) {
    const [ro, h] = [s.od / 2, s.w / 2];
    const c = min(1, ro * 0.08);
    const body = k.lathe([[s.d / 2, -h], [ro - c, -h], [ro, -h + c], [ro, h - c], [ro - c, h], [s.d2 / 2, h], [s.d2 / 2, 0], [s.d / 2, 0]], 24);
    const slit = k.block([-ro * 0.05, -h - 1, 0], [ro * 0.05, h + 1, ro + 1]);
    const across = k.block([-ro - 1, -s.w * 0.02, -ro * 0.35], [ro + 1, s.w * 0.02, ro + 1]);       // each half clamps by itself
    const sr = min(s.w * 0.07, ro * 0.17);
    const spots = [-0.37, -0.15, 0.15, 0.37].map((f) => f * s.w);
    const mid = ro * 0.76;
    const seats = spots.map((y) => k.rod(sr * 1.7, ro * 0.32, ro + 1, { axis: 'x', n: 8, u: y, v: mid }));
    const heads = spots.map((y) => k.cut(k.rod(sr * 1.6, ro * 0.3, ro * 0.62, { axis: 'x', n: 8, u: y, v: mid }),
      k.rod(sr * 0.8, ro * 0.5, ro, { axis: 'x', n: 6, u: y, v: mid })));
    const shanks = spots.map((y) => k.rod(sr, -ro * 0.3, ro * 0.32, { axis: 'x', n: 6, u: y, v: mid }));
    return [{ solid: k.cut(body, slit, across, ...seats), tint: t.main }, { solid: [...heads, ...shanks], tint: t.screw }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => discBox(s.od / 2, s.w),
  axis: (s) => bore(s.d, s.w),
};

// Flanged hub: disc with a bolt circle at -Y, boss towards +Y. s: { d, od, w, flangeT, boss, pcd, holes, bolt, key, slips }
// slips: a clutch. The flange turns on a friction ring, which a disc spring and a nut on the boss press against it.
export const hub = {
  tint: (s) => ({ main: { look: s.look ?? 'aluminium', colour: s.colour ?? null }, screw: TINT.black, ring: TINT.copper, nut: TINT.steel }),
  build(k, s, t) {
    const h = s.w / 2;
    const at = -h + s.flangeT;
    const clutch = s.slips ? hubClutch(k, s, t, at) : [];
    const round_ = circle(s.d / 2, 16);
    // A keyed bore has a slot cut in its top.
    const kw = s.d * 0.14;
    const hole = s.key ? [...round_.filter(([, z]) => z < s.d * 0.4), [kw, s.d * 0.46], [kw, s.d * 0.62], [-kw, s.d * 0.62],
      [-kw, s.d * 0.46]].sort((a, b) => atan2(a[1], a[0]) - atan2(b[1], b[0])) : round_;
    const bolts = spread(s.holes, s.pcd / 2, PI / s.holes).map(([x, z]) => circle(s.bolt * 0.54, 8, x, z));
    const flange = k.prism([circle(s.od / 2, 28), hole, ...bolts], -h, at);
    let barrel = k.prism([circle(s.boss / 2, 22), hole], at - 0.2, h);
    const sr = max(0.8, s.bolt * 0.45);
    const y = at + (h - at) * (s.slips ? 0.8 : 0.5);              // clear of the nut
    const seats = [0, 90].map((a) => k.turn(k.rod(sr, s.d / 2 - 0.2, s.boss, { axis: 'z', n: 8, v: y }), 0, a, 0));
    barrel = k.cut(barrel, seats);
    const grubs = [0, 90].map((a) => k.turn(k.rod(sr * 1.02, s.d * 0.42, s.boss / 2 - sr * 0.5, { axis: 'z', n: 8, v: y }), 0,
      a, 0));
    return [{ solid: [flange, barrel], tint: t.main }, { solid: grubs, tint: t.screw }, ...clutch];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, -s.w / 2 + s.flangeT),
    cylHull(s.boss / 2, -s.w / 2 + s.flangeT, s.w / 2, { n: 12 })],
  box: (s) => discBox(s.od / 2, s.w),
  axis: (s) => bore(s.d, s.w),
};

function hubClutch(k, s, t, at) {
  const thick = max(0.8, (s.w - s.flangeT) * 0.12);
  const [inner, r] = [s.boss * 0.45, min(s.boss / 2 + 3, (s.pcd - s.bolt) / 2 - 0.6)];
  const spring = k.lathe([[inner, at + 1.6 * thick], [r, at + 0.9 * thick], [r, at + 1.7 * thick], [inner, at + 2.4 * thick]], 14);
  const nut = k.cut(k.prism([circle(r - 0.4, 6), circle(inner, 10)], at + 2.3 * thick, at + 4.4 * thick),
    [0, 60].map((a) => k.turn(k.block([-0.09 * r, at + 3.4 * thick, -2 * r], [0.09 * r, at + 5 * thick, 2 * r]), 0, a, 0)));
  return [{ solid: k.tube(r, inner, at, at + thick, { n: 14 }), tint: t.ring }, { solid: [spring, nut], tint: t.nut }];
}

// ---- things with teeth --------------------------------------------------------------------------

// Rim of a toothed belt pulley: round grooves at the real pitch, cut into a cylinder just inside the pitch line.
export function pulleyOutline(pitch, teeth, fine = null) {
  const p = PITCHES[pitch];
  const pd = beltPitchDiameter(p.mm, teeth);
  const ro = pd / 2 - p.pld;
  const steps = fine ?? (teeth <= 16 ? 5 : teeth <= 28 ? 4 : teeth <= 40 ? 3 : 2);
  const half = p.tooth * 0.98;
  const points = [];
  for (let i = 0; i < teeth; i++) {
    const mid = (2 * PI * i) / teeth;
    const lip = half / ro;
    points.push(polar(ro, mid - lip * 1.12));
    // The groove is an arc of the belt tooth's radius with straight flanks.
    for (let j = 1; j < steps; j++) {
      const f = -1 + (2 * j) / steps;
      const deep = p.depth * (steps <= 3 ? 1 : 0.42 + 0.58 * sqrt(max(0, 1 - f * f * 0.95)));
      points.push(polar(ro - deep, mid + lip * f * (steps <= 3 ? 1.6 : 0.96)));
    }
    points.push(polar(ro, mid + lip * 1.12));
  }
  return { points, pd, ro };
}

// Roller chain sprocket: seats for the rollers, pointed teeth between them.
export function sprocketOutline(chain, teeth) {
  const p = PITCHES[chain];
  const pd = chainPitchDiameter(p.mm, teeth);
  const rr = p.roller * 0.505;
  const tip = pd / 2 + p.mm * 0.29;
  const seat = teeth <= 16 ? 4 : 2;
  const points = [];
  for (let i = 0; i < teeth; i++) {
    const a = (2 * PI * i) / teeth;
    const next = PI / teeth;
    for (let j = 0; j <= seat; j++) {
      const f = -1 + (2 * j) / seat;
      const g = f * 1.05;
      points.push(polar(pd / 2 - rr * cos(g), a + (rr * sin(g)) / (pd / 2)));
    }
    const land = teeth <= 28 ? 0.13 : 0;
    points.push(polar(tip, a + next * (1 - land)));
    if (land) points.push(polar(tip, a + next * (1 + land)));
  }
  return { points, pd, ro: tip };
}

// Involute gear, 20 degree pressure angle, standard proportions.
// inside: the outline to cut out of a ring gear. A gap between two of its teeth has the shape of an outward tooth.
export function gearOutline(module, teeth, fine = null, inside = false) {
  const r = (module * teeth) / 2;
  const rb = r * cos((20 * PI) / 180);
  const ra = r + module * (inside ? 1.25 : 1);
  const rf = max(r - module * (inside ? 1 : 1.25), r * 0.2);
  const inv = (x) => Math.tan(x) - x;
  const at = (radius) => (radius <= rb ? 0 : inv(Math.acos(rb / radius)));
  const halfTooth = (radius) => PI / (2 * teeth) + at(r) - at(radius);
  const steps = fine ?? (teeth <= 14 ? 3 : teeth <= 20 ? 2 : 1);
  const flank = [];
  const start = max(rf, rb * 0.999);
  if (rf < start * 0.985 && steps > 1) flank.push([rf, halfTooth(start) * 1.05]);
  for (let i = 0; i <= steps; i++) {
    const radius = steps === 1 && i === 0 ? rf : start + ((ra - start) * i) / steps;
    flank.push([radius, steps === 1 && i === 0 ? min(PI / teeth * 0.9, halfTooth(start) * 1.15)
      : max(0.002, halfTooth(radius))]);
  }
  const points = [];
  const lean = !fine && teeth > 48;            // many small teeth: one point in the valley instead of two
  for (let i = 0; i < teeth; i++) {
    const a = (2 * PI * i) / teeth;
    if (lean) {
      const tip = max(0.004, halfTooth(ra));
      points.push(polar(rf, a - PI / teeth), polar(ra, a - tip), polar(ra, a + tip));
      continue;
    }
    for (const [radius, half] of flank) points.push(polar(radius, a - half));
    for (const [radius, half] of [...flank].reverse()) points.push(polar(radius, a + half));
  }
  return { points, pd: 2 * r, ro: ra, root: rf };
}

// What holds the rim to the bore: a thinner web with holes for big wheels, solid for small ones, and a boss.
function web(k, s, rootR) {
  const w = s.w;
  const holes = s.cutouts && rootR - s.bore / 2 > 8 ? s.cutouts : 0;
  const rim = rootR * 0.86;
  const inner = max(s.boss ? (s.boss / 2) * 1.05 : 0, s.bore / 2 + 4);
  if (!holes || rim - inner < 5) return [];
  return openings(holes, rim, inner, max(3, rootR * 0.16), s.teeth > 45 || s.ribs > 5 ? 2 : 3).map((o) => k.prism(o, -w, w));
}

const bossPieces = (k, s, tint) => {
  if (!s.boss) return [];
  const from = s.w / 2;
  const to = s.w / 2 + s.bossL;
  const tube = k.tube(s.boss / 2, s.bore / 2, from, to, { n: 16 });
  // One set screw, sunk a little into its hole.
  const sr = min(s.boss * 0.16, max(1.1, s.bossL * 0.26));
  const y = s.w / 2 + s.bossL / 2;
  const seat = k.rod(sr, (s.boss + s.bore) / 4, s.boss, { axis: 'z', n: 8, v: y });
  const key = k.rod(sr * 0.5, (s.boss + s.bore) / 4 - 0.5, (s.boss + s.bore) / 4 + 0.4, { axis: 'z', n: 6, v: y });
  return [{ solid: k.cut(tube, seat), tint }, { solid: key, tint: TINT.black }];
};

const wheelHulls = (r, s) => {
  const out = [cylHull(r, -s.w / 2, s.w / 2)];
  if (s.boss) out.push(cylHull(s.boss / 2, s.w / 2, s.w / 2 + s.bossL, { n: 12 }));
  return out;
};
const wheelBox = (r, s) => [[-r, -s.w / 2, -r], [r, s.w / 2 + (s.boss ? s.bossL : 0), r]];
const wheelAxis = (s) => {
  const to = s.w / 2 + (s.boss ? s.bossL : 0);
  return { at: [0, (to - s.w / 2) / 2, 0], d: s.bore, length: to + s.w / 2, from: -s.w / 2, to };
};

// s: { pitch, teeth, w: belt width it takes + 2, bore, flange: bool, boss, bossL, cutouts, look }
export const pulley = {
  tint: (s) => ({ main: spin({ look: s.look ?? 'aluminium', colour: s.colour ?? null }),
    flange: spin({ look: 'steel-stainless', colour: null }) }),
  outer: (s) => beltPitchDiameter(PITCHES[s.pitch].mm, s.teeth) / 2 - PITCHES[s.pitch].pld,
  flangeR(s) { return s.flange ? this.outer(s) + PITCHES[s.pitch].depth * 0.75 : this.outer(s); },
  build(k, s, t) {
    const { points, ro } = pulleyOutline(s.pitch, s.teeth);
    const root = ro - PITCHES[s.pitch].depth;
    const f = s.flange ? 0.045 * s.w + 0.5 : 0;
    const wheel = k.cut(k.prism([points, circle(s.bore / 2, 16)], -s.w / 2 + f, s.w / 2 - f), web(k, s, root));
    const pieces = [{ solid: wheel, tint: t.main }];
    if (s.flange) {
      const ring = (a, b) => k.tube(this.flangeR(s), s.bore / 2, a, b, { n: 16 });
      pieces.push({ solid: [ring(-s.w / 2, -s.w / 2 + f), ring(s.w / 2 - f, s.w / 2)], tint: t.flange });
    }
    return [...pieces, ...bossPieces(k, s, t.main)];
  },
  hulls(s) { return wheelHulls(this.flangeR(s), s); },
  box(s) { return wheelBox(this.flangeR(s), s); },
  axis: wheelAxis,
};

// Ribbed (poly-V) pulley. s: { d, ribs, w, bore, boss, bossL, cutouts }
export const ribpulley = {
  tint: pulley.tint,
  build(k, s, t) {
    const { depth, rib } = PITCHES.pj;
    const R = s.d / 2;
    const h = s.w / 2;
    const n = s.ribs > 5 ? 16 : 24;
    const profile = [[s.bore / 2, -h], [R, -h]];
    const from = (-s.ribs * rib) / 2;
    for (let i = 0; i < s.ribs; i++) profile.push([R, from + i * rib + rib * 0.18], [R - depth, from + (i + 0.5) * rib]);
    profile.push([R, h], [s.bore / 2, h]);
    const wheel = k.cut(k.lathe(profile, n), web(k, s, R - depth));
    return [{ solid: wheel, tint: t.main }, ...bossPieces(k, s, t.main)];
  },
  hulls: (s) => wheelHulls(s.d / 2, s),
  box: (s) => wheelBox(s.d / 2, s),
  axis: wheelAxis,
};

export const sprocket = {
  tint: (s) => ({ main: spin({ look: s.look ?? 'steel-ground', colour: null }) }),
  outer: (s) => sprocketOutline(s.pitch, s.teeth).ro,
  build(k, s, t) {
    const { points, pd } = sprocketOutline(s.pitch, s.teeth);
    const root = pd / 2 - PITCHES[s.pitch].roller / 2;
    const wheel = k.cut(k.prism([points, circle(s.bore / 2, 16)], -s.w / 2, s.w / 2), web(k, s, root));
    return [{ solid: wheel, tint: t.main }, ...bossPieces(k, s, t.main)];
  },
  hulls(s) { return wheelHulls(this.outer(s), s); },
  box(s) { return wheelBox(this.outer(s), s); },
  axis: wheelAxis,
};

// s: { module, teeth, w, bore, boss, bossL, cutouts, look }, or { module, teeth, w, inside: true, od, bolts } for a ring gear
export const gear = {
  tint: (s) => ({ main: spin({ look: s.look ?? 'steel-ground', colour: s.colour ?? null }) }),
  outer: (s) => (s.inside ? s.od / 2 : gearOutline(s.module, s.teeth, 1).ro),
  build(k, s, t) {
    if (s.inside) {
      const gap = gearOutline(s.module, s.teeth, null, true);
      const holes = s.bolts ? spread(6, (gap.ro + s.od / 2) / 2).map(([x, z]) => circle(s.bolts * 0.55, 8, x, z)) : [];
      return [{ solid: k.prism([circle(s.od / 2, 36), gap.points, ...holes], -s.w / 2, s.w / 2), tint: t.main }];
    }
    const { points, root } = gearOutline(s.module, s.teeth);
    const wheel = k.cut(k.prism([points, circle(s.bore / 2, 16)], -s.w / 2, s.w / 2), web(k, s, root));
    return [{ solid: wheel, tint: t.main }, ...bossPieces(k, s, t.main)];
  },
  hulls(s) { return wheelHulls(this.outer(s), s); },
  box(s) { return wheelBox(this.outer(s), s); },
  axis: wheelAxis,
};

// Straight toothed bar along X, teeth up. Pitch line at z = 0. s: { module, length, w, h }
export const rack = {
  tint: (s) => ({ main: { look: s.look ?? 'steel-ground', colour: null } }),
  build(k, s, t) {
    const p = PI * s.module;
    const n = floor(s.length / p);
    const [tip, foot] = [s.module, -1.25 * s.module];
    const slope = Math.tan((20 * PI) / 180);
    const line = [[-s.length / 2, -s.h]];
    const teeth = [];
    for (let i = 0; i < n; i++) {
      const x = -((n - 1) * p) / 2 + i * p;
      teeth.push([x - p / 4 - foot * -slope, foot], [x - p / 4 + tip * slope, tip], [x + p / 4 - tip * slope, tip],
        [x + p / 4 + foot * -slope, foot]);
    }
    const outline = [...line, [s.length / 2, -s.h], [s.length / 2, foot], ...teeth.reverse(), [-s.length / 2, foot]];
    return [{ solid: k.prism(outline, -s.w / 2, s.w / 2), tint: t.main }];
  },
  hulls: (s) => [boxHull([-s.length / 2, -s.w / 2, -s.h], [s.length / 2, s.w / 2, s.module])],
  box: (s) => [[-s.length / 2, -s.w / 2, -s.h], [s.length / 2, s.w / 2, s.module]],
};

// Worm: a screw thread that drives a gear. s: { module, starts, d: pitch diameter, w: length, bore, boss, bossL }
export const worm = {
  tint: (s) => ({ main: spin({ look: s.look ?? 'steel-ground', colour: null }) }),
  perTurn: (s) => max(8, min(12, Math.floor(62 / (s.w / (PI * s.module) + s.starts)))),
  // One thread: its trapezoid carried round the axis in steps, right-handed, a little longer than the worm.
  thread(k, s, start) {
    const pitch = PI * s.module;
    const lead = pitch * s.starts;
    const perTurn = this.perTurn(s);
    // The foot lies just under the flats of the core, which has its corners at the same angles.
    const [foot, tip] = [(s.d / 2 - 1.2 * s.module) * 0.985, s.d / 2 + s.module];
    const profile = [[foot, -0.4], [tip, -0.13], [tip, 0.13], [foot, 0.4]];
    const count = Math.ceil((s.w / lead + 1) * perTurn) + 1;
    const [verts, tris] = [[], []];
    for (let i = 0; i < count; i++) {
      const angle = (-2 * PI * i) / perTurn;
      const y = -s.w / 2 - lead / 2 + pitch * start + (lead * i) / perTurn;
      for (const [r, off] of profile) verts.push(r * cos(angle), y + off * pitch, r * sin(angle));
    }
    for (let i = 0; i + 1 < count; i++) {
      for (let j = 0; j < 4; j++) {
        const [p, q] = [i * 4 + j, i * 4 + ((j + 1) % 4)];
        tris.push(p, q + 4, q, p, p + 4, q + 4);
      }
    }
    const last = (count - 1) * 4;
    tris.push(0, 1, 2, 0, 2, 3, last, last + 2, last + 1, last, last + 3, last + 2);
    return k.mesh(verts, tris);
  },
  build(k, s, t) {
    const core = k.rod(s.d / 2 - 1.2 * s.module, -s.w / 2, s.w / 2, { n: this.perTurn(s) });
    const reach = s.d;
    const threads = Array.from({ length: s.starts }, (_, j) => this.thread(k, s, j));
    const trimmed = k.both(k.add(...threads), k.block([-reach, -s.w / 2, -reach], [reach, s.w / 2, reach]));
    const pieces = [{ solid: k.cut(k.add(core, trimmed), k.rod(s.bore / 2, -s.w, s.w, { n: 16 })), tint: t.main }];
    return [...pieces, ...bossPieces(k, s, t.main)];
  },
  outer: (s) => s.d / 2 + s.module,
  hulls(s) { return wheelHulls(this.outer(s), s); },
  box(s) { return wheelBox(this.outer(s), s); },
  axis: wheelAxis,
};

// ---- belts and chains as they come out of the bag -----------------------------------------------

// A short loop of the belt pulled round two pegs. s: { pitch, w, span }
export const beltloop = {
  tint: () => ({ main: TINT.rubber, back: { look: 'rubber', colour: '#2d3036' } }),
  size(s) { const p = PITCHES[s.pitch]; return { r: p.mm * 3.2, thick: p.thick - p.depth * 0.9,
    deep: p.slick ? 0 : p.depth * 0.9 }; },
  loop(s, r, step) {
    const half = s.span / 2;
    const path = [];
    const total = 4 * half + 2 * PI * r;
    const n = max(16, round(total / step));
    for (let i = 0; i < n; i++) {
      let d = (i * total) / n;
      if (d < 2 * half) { path.push([-half + d, r, 0, 1]); continue; }
      d -= 2 * half;
      if (d < PI * r) { path.push([half + r * sin(d / r), r * cos(d / r), sin(d / r), cos(d / r)]); continue; }
      d -= PI * r;
      if (d < 2 * half) { path.push([half - d, -r, 0, -1]); continue; }
      d -= 2 * half;
      path.push([-half - r * sin(d / r), -r * cos(d / r), -sin(d / r), -cos(d / r)]);
    }
    return path;
  },
  build(k, s, t) {
    const p = PITCHES[s.pitch];
    const g = this.size(s);
    const outer = this.loop(s, g.r + g.thick, p.mm * 1.6).map(([x, z]) => [x, z]);
    const inner = p.slick
      ? this.loop(s, g.r, 5).map(([x, z]) => [x, z])
      : this.loop(s, g.r, p.mm / 2).flatMap(([x, z, nx, nz], i) =>
        (i % 2 ? [[x - nx * g.deep, z - nz * g.deep]] : [[x, z]]));
    return [{ solid: k.prism([outer, inner], -s.w / 2, s.w / 2), tint: t.main }];
  },
  hulls(s) { const g = this.size(s); const [x, z] = [s.span / 2 + g.r + g.thick, g.r + g.thick];
    return [boxHull([-x, -s.w / 2, -z], [x, s.w / 2, z])]; },
  box(s) { return [[-this.reach(s)[0], -s.w / 2, -this.reach(s)[1]], [this.reach(s)[0], s.w / 2, this.reach(s)[1]]]; },
  reach(s) { const g = this.size(s); return [s.span / 2 + g.r + g.thick, g.r + g.thick]; },
};

// Five links of roller chain in a row along X. s: { pitch, links }
export const chainpiece = {
  tint: () => ({ main: TINT.steel, inner: TINT.black, roller: TINT.bright }),
  width: (s) => { const p = PITCHES[s.pitch]; return p.inner + 3.92 * p.plate + p.roller * 0.5; },
  build(k, s, t) {
    const p = PITCHES[s.pitch];
    const n = s.links;
    const x = (i) => (i - n / 2) * p.mm;
    const link = (i, y0, y1) => {
      const r = p.height / 2;
      const side = (cx, from) => [0, 1, 2, 3].map((j) => { const a = from + (PI * j) / 3;
        return [cx + r * cos(a), r * sin(a)]; });
      return k.prism([...side(x(i + 1), -PI / 2), ...side(x(i), PI / 2)], y0, y1);
    };
    const [inner, outer, rollers] = [[], [], []];
    const a = p.inner / 2;
    for (let i = 0; i < n; i++) {
      // Inner and outer plates share a hair of their thickness, so that the piece of chain is one solid.
      const y = i % 2 ? a + p.plate * 0.96 : a;
      for (const side of [1, -1]) (i % 2 ? outer : inner).push(side > 0 ? link(i, y, y + p.plate)
        : link(i, -y - p.plate, -y));
    }
    for (let i = 0; i <= n; i++) {
      rollers.push(k.rod(p.roller / 2, -a - p.plate * 0.3, a + p.plate * 0.3, { n: 7, u: x(i) }));
      const outside = (i < n && i % 2) || (i > 0 && (i - 1) % 2);      // is there an outer plate at this pin?
      const reach = a + p.plate * (outside ? 1.96 : 1);
      rollers.push(k.rod(p.roller * 0.3, reach, reach + p.roller * 0.25, { n: 5, u: x(i) }),
        k.rod(p.roller * 0.3, -reach - p.roller * 0.25, -reach, { n: 5, u: x(i) }));
    }
    return [{ solid: outer, tint: t.main }, { solid: inner, tint: t.inner }, { solid: rollers, tint: t.roller }];
  },
  hulls(s) { return [boxHull(...this.box(s))]; },
  box(s) {
    const p = PITCHES[s.pitch];
    const x = (s.links / 2) * p.mm + p.height * 0.433;
    return [[-x, -this.width(s) / 2 + 0.0, -p.height / 2], [x, this.width(s) / 2, p.height / 2]];
  },
};

// ---- slip ring: fixed half at -Y, turning half at +Y --------------------------------------------
// s: { d, l, bore, ways: [{ name, type, n, od }] }
export const slipring = {
  tint: () => ({ main: { look: 'abs', colour: '#22252a' }, flange: TINT.alu, rotor: spin(TINT.alu), ring: TINT.brass }),
  build(k, s, t) {
    const R = s.d / 2;
    const h = s.l / 2;
    const n = 20;
    const holes = spread(3, R * 1.22).map(([x, z]) => k.rod(1.6, -h * 0.15 - 1, -h * 0.15 + 4, { n: 6, u: x, v: z }));
    const turned = (ro, from, to) => k.tube(ro, s.bore / 2, from, to, { n });
    const flange = k.cut(k.tube(R * 1.4, R, -h * 0.15, -h * 0.15 + 2.5, { n }), ...holes);
    const pieces = [
      { solid: turned(R, -h, h * 0.55), tint: t.main }, { solid: flange, tint: t.flange },
      { solid: turned(R * 0.82, h * 0.55, h * 0.68), tint: t.ring }, { solid: turned(R * 0.7, h * 0.68, h), tint: t.rotor },
    ];
    for (const lead of this.leads(s)) {
      lead.pads.forEach((p, i) => {
        const start = [-(s.bore / 2 + (s.d / 2 - s.bore / 2) * 0.25), lead.y, p[2]];
        const tint = [TINT.red, TINT.blackwire, TINT.yellow, TINT.blue][i % 4];
        pieces.push({ solid: k.pipe([start, [p[0] + 1.5, lead.y, p[2]]], lead.od / 2, 5),
          tint: lead.turns ? spin(tint) : tint });
        pieces.push({ solid: k.pipe([[p[0] + 1.5, lead.y, p[2]], p], lead.od * 0.3, 4), tint: TINT.solder });
      });
    }
    return pieces;
  },
  leads(s) {
    const R = s.d / 2;
    const out = [];
    s.ways.forEach((way, j) => {
      for (const turns of [false, true]) {
        const r = turns ? R * 0.7 : R;
        const y = turns ? s.l * 0.42 : -s.l * 0.36;
        const z0 = (j - (s.ways.length - 1) / 2) * way.n * way.od * 1.12;
        out.push({
          turns, y, od: way.od, name: `${turns ? 'out' : 'in'}${s.ways.length > 1 ? j + 1 : ''}`, type: way.type,
          pads: Array.from({ length: way.n }, (_, i) => [-(r + 9), y, z0 + (i - (way.n - 1) / 2) * way.od * 1.06]),
        });
      }
    });
    return out;
  },
  ports(s) {
    return Object.fromEntries(this.leads(s).map((l) => {
      const mid = l.pads.reduce((a, p) => a + p[2] / l.pads.length, 0);
      return [l.name, { type: l.type, pads: l.pads.length, at: [l.pads[0][0], l.y, mid], dir: [-1, 0, 0], padsAt: l.pads,
        turns: l.turns }];
    }));
  },
  hulls: (s) => [cylHull(s.d / 2, -s.l / 2, s.l / 2)],
  box: (s) => [[-max(s.d / 2 + 9, s.d * 0.7), -s.l / 2, -s.d * 0.7], [s.d * 0.7, s.l / 2, s.d * 0.7]],
  axis: (s) => bore(s.bore, s.l),
};

// ---- winch drum ---------------------------------------------------------------------------------
// s: { d: drum, od: flanges, w, bore, rope }
export const drum = {
  tint: () => ({ main: spin(TINT.alu), rope: spin({ look: 'nylon', colour: '#d7d2c4' }) }),
  build(k, s, t) {
    const h = s.w / 2;
    const f = max(1.5, s.w * 0.07);
    const holes = s.od > s.d * 1.5 ? openings(4, s.od * 0.42, s.d / 2 + s.rope + 2, 5, 3) : [];
    const side = (a, b) => k.prism([circle(s.od / 2, 24), circle(s.bore / 2, 12), ...holes], a, b);
    // Rope laid side by side on the core.
    const turns = min(7, floor((s.w - 2 * f) / s.rope));
    const step = (s.w - 2 * f) / turns;
    const lay = [[s.bore / 2, -h + f]];
    for (let i = 0; i < turns; i++) lay.push([s.d / 2, -h + f + i * step],
      [s.d / 2 + s.rope * 0.9, -h + f + (i + 0.5) * step]);
    lay.push([s.d / 2, h - f], [s.bore / 2, h - f]);
    return [{ solid: [side(-h, -h + f), side(h - f, h)], tint: t.main }, { solid: k.lathe(lay, 12), tint: t.rope }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2)],
  box: (s) => discBox(s.od / 2, s.w),
  axis: (s) => bore(s.bore, s.w),
};

