// Wheels, springs, gas parts, mounts and odds and ends.
import {
  TINT, spin, slide, circle, plate, openings, spread, cylHull, boxHull, arcPath,
} from '../kit.js';

const { PI, cos, sin, max, min, round, floor } = Math;
const discBox = (r, w) => [[-r, -w / 2, -r], [r, w / 2, r]];
const wheelBore = (s) => ({ at: [0, 0, 0], d: s.bore, length: s.w, from: -s.w / 2, to: s.w / 2 });

// ---- wheels -------------------------------------------------------------------------------------

// s: { r, w, bore, rim: radius of the core, blocks: tread blocks (0 = smooth crown), spokes, tyre, tyreColour, core, coreColour, groove }
export const wheel = {
  tint: (s) => ({ main: spin({ look: s.tyre ?? 'rubber', colour: s.tyreColour ?? null }),
    core: spin({ look: s.core ?? 'nylon', colour: s.coreColour ?? null }) }),
  build(k, s, t) {
    const h = s.w / 2;
    let tyre;
    if (s.blocks) {
      const depth = s.groove ?? s.r * 0.05;
      const step = (2 * PI) / s.blocks;
      const tread = Array.from({ length: s.blocks }, (_, i) => [
        [s.r, i * step - step * 0.3], [s.r, i * step + step * 0.3], [s.r - depth, i * step + step * 0.36],
        [s.r - depth, i * step + step * 0.64],
      ].map(([r, a]) => [r * cos(a), r * sin(a)])).flat();
      tyre = k.prism([tread, circle(s.rim, 24)], -h, h);
    } else {
      const c = min(s.w * 0.2, (s.r - s.rim) * 0.6);
      const profile = s.round
        ? [[s.rim, -h * 0.72], [s.rim + (s.r - s.rim) * 0.45, -h], [s.r - (s.r - s.rim) * 0.12, -h * 0.66], [s.r, 0],
          [s.r - (s.r - s.rim) * 0.12, h * 0.66], [s.rim + (s.r - s.rim) * 0.45, h], [s.rim, h * 0.72]]
        : [[s.rim, -h], [s.r - c * 0.6, -h], [s.r, -h + c], [s.r, h - c], [s.r - c * 0.6, h], [s.rim, h]];
      tyre = k.lathe(profile, s.round ? 24 : 28);
    }
    const hubR = max(s.bore * 0.95, s.rim * 0.36);
    const gaps = s.rim - hubR > 6 ? openings(s.spokes, s.rim * 0.86, hubR, max(3, s.rim * 0.2), 3) : [];
    const bolts = s.rim > 20 ? spread(4, hubR * 0.78, PI / 4).map(([x, z]) => circle(max(1, s.bore * 0.12), 5, x, z)) : [];
    const coreW = s.round ? h * 0.72 : h * 0.86;
    const core = k.prism([circle(s.rim, s.blocks || s.round ? 24 : 28), circle(s.bore / 2, 12), ...gaps, ...bolts], -coreW,
      coreW);
    return [{ solid: tyre, tint: t.main }, { solid: core, tint: t.core }];
  },
  hulls: (s) => [cylHull(s.r, -s.w / 2, s.w / 2, { n: 24 })],
  box: (s) => discBox(s.r, s.w),
  axis: wheelBore,
};

// Barrel roller lying along the direction t at the point c.
function barrel(k, at, dir, length, rMid, rEnd, sides = 7) {
  const [x, y, z] = dir;
  const half = length / 2;
  const across = Math.hypot(x, z) < 1e-6 ? [1, 0, 0] : [z / Math.hypot(x, z), 0, -x / Math.hypot(x, z)];
  const up = [y * across[2] - z * across[1], z * across[0] - x * across[2], x * across[1] - y * across[0]];
  const ring = (f, r) => Array.from({ length: sides }, (_, i) => {
    const a = (2 * PI * i) / sides;
    return [0, 1, 2].map((j) => at[j] + dir[j] * half * f + (across[j] * cos(a) + up[j] * sin(a)) * r);
  });
  const rings = [ring(-1, rEnd), ring(0, rMid), ring(1, rEnd)];
  const verts = rings.flat(2);
  const tris = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i < sides; i++) {
    const [a, b] = [r * sides + i, r * sides + ((i + 1) % sides)];
    tris.push(a, b, b + sides, a, b + sides, a + sides);
  }
  for (let i = 1; i < sides - 1; i++) tris.push(0, i + 1, i, 2 * sides, 2 * sides + i, 2 * sides + i + 1);
  return k.mesh(verts, tris);
}

// Omni (rollers across the wheel, two rows) and mecanum (rollers at 45 degrees). s: { r, w, bore, rollers, angle }
export const rollerwheel = {
  tint: (s) => ({ main: spin({ look: 'rubber', colour: s.tyreColour ?? '#2a2c30' }),
    core: spin({ look: s.core ?? 'aluminium', colour: s.coreColour ?? null }), hub: spin(TINT.alu) }),
  build(k, s, t) {
    const omni = s.angle === 90;
    const h = s.w / 2;
    const rollers = [];
    const plates = [];
    if (omni) {
      const row = s.w * 0.25;
      const rr = min(row * 0.92, s.r * 0.17);
      const mid = s.r - rr;
      const len = 2 * mid * Math.tan(PI / s.rollers) * 0.78;
      for (const side of [-1, 1]) {
        for (let i = 0; i < s.rollers; i++) {
          const a = (2 * PI * (i + (side > 0 ? 0.5 : 0))) / s.rollers;
          rollers.push(barrel(k, [mid * cos(a), side * row, mid * sin(a)], [-sin(a), 0, cos(a)], len, rr, rr * 0.62, 5));
        }
        plates.push(k.prism([circle(mid * 0.985, s.rollers * 2, 0, 0, side > 0 ? PI / s.rollers : 0), circle(s.bore / 2, 10)],
          side * row - rr * 0.3, side * row + rr * 0.3));
      }
      const hub = k.prism([circle(max(s.bore, s.r * 0.34), 12), circle(s.bore / 2, 10)], -h, h);
      return [{ solid: rollers, tint: t.main }, { solid: plates, tint: t.core }, { solid: hub, tint: t.hub }];
    }
    const rr = s.r * 0.2;
    const mid = s.r - rr;
    const c = Math.SQRT1_2;
    const sign = s.angle < 0 ? -1 : 1;
    const len = (s.w * 0.78) / c;
    // Barrel shaped, so that seen from the side the wheel is still round.
    const rEnd = max(rr * 0.35, s.r - Math.hypot(mid, (len / 2) * c));
    for (let i = 0; i < s.rollers; i++) {
      const a = (2 * PI * i) / s.rollers;
      rollers.push(barrel(k, [mid * cos(a), 0, mid * sin(a)], [-sin(a) * c * sign, c, cos(a) * c * sign], len, rr, rEnd, 6));
    }
    const lobes = openings(3, mid * 0.72, s.bore * 0.95, s.r * 0.16, 3);
    for (const side of [-1, 1]) plates.push(k.prism([circle(mid * 1.02, 18), circle(s.bore / 2, 12), ...lobes],
      side > 0 ? h - s.w * 0.07 : -h, side > 0 ? h : -h + s.w * 0.07));
    const hub = k.prism([circle(s.bore * 0.85, 14), circle(s.bore / 2, 12)], -h, h);
    return [{ solid: rollers, tint: t.main }, { solid: plates, tint: t.core }, { solid: hub, tint: t.hub }];
  },
  hulls: (s) => [cylHull(s.r, -s.w / 2, s.w / 2, { n: 24 })],
  box: (s) => discBox(s.r, s.w),
  axis: wheelBore,
};

// ---- springs ------------------------------------------------------------------------------------

// s: { type: 'compression'|'extension'|'torsion', wire, coil, turns, length, legs }
const point = (R, a, y) => [R * cos(a), y, R * sin(a)];

function springPath(s) {
  const R = s.coil / 2;
  const shown = min(s.turns, s.type === 'compression' ? 10 : 12);     // long springs are drawn with fewer coils
  const per = shown > 9 ? 7 : shown > 6 ? 8 : 10;
  if (s.type === 'compression') {
    // One closed turn at each end, open coils between.
    const h = s.length / 2 - s.wire / 2;
    const all = shown + 2;
    const n = round(all * per);
    const shut = s.wire * 1.02;
    const rise = (turn) => {
      if (turn < 1) return -h + turn * shut;
      if (turn > all - 1) return h - (all - turn) * shut;
      return -h + shut + ((turn - 1) / (all - 2)) * (2 * h - 2 * shut);
    };
    return Array.from({ length: n + 1 }, (_, i) => point(R, (i / per) * 2 * PI, rise((i / n) * all)));
  }
  const n = round(shown * per);
  if (s.type === 'extension') {
    const h = s.length / 2;
    const body = max(s.wire * 3, min(s.length - 2.2 * s.coil, (s.turns + 1) * s.wire * 1.04));
    const low = arcPath([0, -h + R + s.wire / 2, 0], R, PI * 0.9, PI * 2, 6, [1, 0, 0], [0, 1, 0]);
    const high = arcPath([0, h - R - s.wire / 2, 0], R, 0, PI * 1.1, 6, [1, 0, 0], [0, 1, 0]);
    const whole = round(shown) * per;
    return [...low, ...Array.from({ length: whole + 1 }, (_, i) =>
      point(R, (i / per) * 2 * PI, -body / 2 + (body * i) / whole)), ...high];
  }
  // Torsion: close coils with two straight legs.
  const body = (shown + 0.2) * s.wire * 1.05;
  const leg = s.legs ?? s.coil * 1.2;
  const coil = Array.from({ length: n + 1 }, (_, i) => point(R, (i / per) * 2 * PI, -body / 2 + (body * i) / n));
  const a = (n / per) * 2 * PI;
  return [[R, -body / 2, -leg], ...coil, [R * cos(a) - leg * sin(a), body / 2, R * sin(a) + leg * cos(a)]];
}

// Box round a wire along these points. It is cut off square at its two ends.
const grown = (points, r) => {
  const n = points.length;
  const wide = points.map((q, i) => {
    if (i > 0 && i < n - 1) return [r, r, r];
    const other = points[i ? n - 2 : 1];
    const len = Math.hypot(...q.map((v, a) => v - other[a]));
    return q.map((v, a) => r * Math.sqrt(max(0, 1 - ((v - other[a]) / len) ** 2)));
  });
  return [min, max].map((pick, side) => [0, 1, 2].map((a) =>
    pick(...points.map((q, i) => q[a] + (side ? wide[i][a] : -wide[i][a])))));
};

export const spring = {
  tint: (s) => ({ main: { look: s.look ?? 'steel-ground', colour: s.colour ?? null } }),
  build(k, s, t) {
    const path = springPath(s);
    const sides = path.length > 70 ? 4 : 5;
    return [{ solid: k.pipe(path, s.wire * (sides === 4 ? 0.6 : 0.55), sides, { phase: sides === 4 ? PI / 4 : 0 }),
      tint: t.main }];
  },
  hulls(s) {
    const [lo, hi] = grown(springPath(s), s.wire / 2);
    return [cylHull(s.coil / 2 + s.wire / 2, lo[1], hi[1], { n: 12 })];
  },
  box: (s) => grown(springPath(s), s.wire / 2),
  rough: true,
  axis: () => null,
  pins: (s) => (s.type === 'torsion' ? null : {
    base: [0, -s.length / 2 + (s.type === 'extension' ? s.wire + 1 : 0), 0],
    tip: [0, s.length / 2 - (s.type === 'extension' ? s.wire + 1 : 0), 0] }),
};

// Rubber cord with a hook at each end, along Y. s: { d, length }
export const cord = {
  tint: (s) => ({ main: { look: 'rubber', colour: s.colour ?? '#a02d22' }, hook: TINT.steel }),
  build(k, s, t) {
    const h = s.length / 2;
    const r = s.d * 0.7;
    const wire = max(1, s.d * 0.16);
    const body = k.pipe([[0, -h + 4 * r, 0], [0, h - 4 * r, 0]], s.d / 2, 10);
    const bands = [-1, 1].map((side) => k.rod(s.d * 0.62, side * (h - 4.6 * r) - r * 0.7, side * (h - 4.6 * r) + r * 0.7,
      { n: 10 }));
    const hooks = [-1, 1].map((side) => k.pipe([[0, side * (h - 4.4 * r), 0],
      ...arcPath([0, side * (h - r - wire), 0], r, side > 0 ? -PI / 2 : PI / 2, side > 0 ? PI * 1.05 : -PI * 1.05, 7,
      [1, 0, 0], [0, 1, 0])], wire, 5));
    return [{ solid: body, tint: t.main }, { solid: [...bands, ...hooks], tint: t.hook }];
  },
  hulls: (s) => [cylHull(s.d / 2, -s.length / 2, s.length / 2, { n: 8 })],
  box: (s) => { const x = s.d * 0.7 + max(1, s.d * 0.16); return [[-x, -s.length / 2, -s.d * 0.62],
    [x, s.length / 2, s.d * 0.62]]; },
  rough: true,
  axis: () => null,
  pins: (s) => ({ base: [0, -s.length / 2 + s.d * 0.7, 0], tip: [0, s.length / 2 - s.d * 0.7, 0] }),
};

// ---- rams ---------------------------------------------------------------------------------------
/*
 * Along Y: rear pin at -closed/2, front pin at +closed/2 with the rod in.
 * s: { bore, stroke, rod, wall, closed, pin, electric, motor: {d, l}, look }.  extend = mm the rod is out
 */
const ramShape = (s) => {
  const od = s.bore + 2 * s.wall;
  const eye = s.pin * 1.1;
  const back = -s.closed / 2;
  const front = s.closed / 2;
  const cap = max(8, od * 0.28);
  const capR = od / 2 + (s.round ? 0 : max(2, od * 0.07));
  return { od, eye, back, front, cap, capR, rear: back + eye * 1.7, nose: front - eye * 2.6 - 3 };
};

export const ram = {
  tint: (s) => ({
    main: { look: s.look ?? 'aluminium', colour: s.colour ?? null }, cap: { look: 'aluminium', colour: '#3a3d43' },
    rod: slide(TINT.bright), clevis: slide(TINT.steel), tie: TINT.steel, fitting: TINT.brass, motor: TINT.steel,
    box: { look: 'abs', colour: '#24262b' },
  }),
  build(k, s, t, { extend = 0 } = {}) {
    const g = ramShape(s);
    const barrel = k.rod(g.od / 2, g.rear + g.cap * 0.8, g.nose - g.cap * 0.8, { n: 26 });
    const capShape = s.round ? circle(g.capR, 26) : plate(2 * g.capR, 2 * g.capR, g.capR * 0.3);
    const caps = [k.prism(capShape, g.rear, g.rear + g.cap), k.prism(capShape, g.nose - g.cap, g.nose)];
    // Rear eye.
    const tangW = max(5, s.pin * 1.2);
    const eyeAt = (y, x) => circle(x, 14).map(([a, b]) => [y + a, b]);
    const eyeHole = eyeAt(g.back, s.pin / 2);
    const tang = k.prism([[...halfRound(g.back, g.eye, -1), [g.rear + 1, g.eye], [g.rear + 1, -g.eye]], eyeHole], -tangW / 2,
      tangW / 2, { axis: 'x' });
    // Rod with a fork on its end.
    const tip = g.front + extend;
    const rod = k.rod(s.rod / 2, g.nose - g.cap * 0.5, tip - g.eye * 1.6, { n: 16 });
    const forkW = tangW * 1.9;
    const profile = [[...halfRound(tip, g.eye, 1), [tip - g.eye * 2.6, g.eye], [tip - g.eye * 2.6, -g.eye]],
      eyeAt(tip, s.pin / 2)];
    const fork = k.cut(k.prism(profile, -forkW / 2, forkW / 2, { axis: 'x' }),
      k.block([-tangW * 0.52, tip - g.eye * 1.5, -g.eye - 1], [tangW * 0.52, tip + g.eye + 1, g.eye + 1]));
    const pieces = [
      { solid: barrel, tint: t.main }, { solid: [...caps, tang], tint: t.cap }, { solid: rod, tint: t.rod },
      { solid: fork, tint: t.clevis },
    ];
    if (s.electric) return [...pieces, ...this.gearhead(k, s, g, t)];
    if (!s.round) {
      const off = g.capR * 0.8;
      const ties = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) =>
        k.rod(max(1, g.od * 0.045), g.rear + 1, g.nose - 1, { n: 6, u: a * off, v: b * off }));
      pieces.push({ solid: ties, tint: t.tie });
    }
    const f = this.fitting(s);
    pieces.push({ solid: [k.rod(4.5, g.capR * 0.7, f.at[2] - 8, { axis: 'z', n: 6, u: 0, v: f.at[1] }),
      k.rod(3.4, g.capR, f.at[2], { axis: 'z', n: 10, u: 0, v: f.at[1] })], tint: t.fitting });
    return pieces;
  },
  fitting(s) {
    const g = ramShape(s);
    return { at: [0, g.rear + g.cap / 2, g.capR + 16] };
  },
  // Motor beside the screw on an electric ram.
  gearhead(k, s, g, t) {
    const { d, l } = s.motor;
    const z = -(g.capR + d / 2 + 1);
    const y0 = g.rear;
    const box = k.block([-max(g.capR, d / 2) * 0.96, y0, z - d * 0.48], [max(g.capR, d / 2) * 0.96, y0 + g.cap * 1.1, g.capR],
      3, 'y');
    const can = k.rod(d / 2, y0 + g.cap, y0 + g.cap + l, { n: 24, v: z });
    const lead = this.leadPads(s);
    const wires = lead.map(([x, y, w], i) => k.pipe([[x, y0 + g.cap + l - 2, w], [x, y, w]], 1.3, 6)).map((solid, i) =>
      ({ solid, tint: [TINT.red, TINT.blackwire][i] }));
    return [{ solid: box, tint: t.box }, { solid: can, tint: t.motor }, ...wires];
  },
  leadPads(s) {
    const g = ramShape(s);
    const z = -(g.capR + s.motor.d / 2 + 1);
    const y = g.rear + g.cap + s.motor.l + 10;
    return [[-3, y, z], [3, y, z]];
  },
  ports(s) {
    if (s.electric) {
      const pads = this.leadPads(s);
      return { leads: { type: 'phase', pads: 2, at: [0, pads[0][1], pads[0][2]], dir: [0, 1, 0], padsAt: pads } };
    }
    return { gas: { type: 'gas', pads: 1, at: this.fitting(s).at, dir: [0, 0, 1] } };
  },
  hulls(s) {
    const g = ramShape(s);
    const out = [cylHull(g.capR, g.back - g.eye, g.nose, { n: 10 }), cylHull(g.eye, g.nose, g.front + g.eye, { n: 8 })];
    if (s.electric) out.push(cylHull(s.motor.d / 2, g.rear, g.rear + g.cap + s.motor.l,
      { n: 12, v: -(g.capR + s.motor.d / 2 + 1) }));
    return out;
  },
  box(s) {
    const g = ramShape(s);
    const fork = max(5, s.pin * 1.2) * 0.95;
    const x = max(g.capR, fork, s.electric ? s.motor.d / 2 : 0);
    const low = s.electric ? -(g.capR + s.motor.d + 1) : -max(g.capR, g.eye);
    return [[-x, g.back - g.eye, low], [x, g.front + g.eye, s.electric ? max(g.capR, g.eye) : g.capR + 16]];
  },
  axis: () => null,
  pins: (s) => ({ base: [0, -s.closed / 2, 0], tip: [0, s.closed / 2, 0], along: [1, 0, 0], d: s.pin }),
};

const halfRound = (y, r, side) => Array.from({ length: 7 }, (_, i) => {
  const a = -PI / 2 + (PI * i) / 6;
  return side > 0 ? [y + r * cos(a), r * sin(a)] : [y - r * cos(a), -r * sin(a)];
}).sort((a, b) => (side > 0 ? a[1] - b[1] : a[1] - b[1]));

// Gas strut or shock absorber: tube, rod, two eyes. s: { d, rod, closed (free length), pin, coil: { wire, d, turns } }
export const strut = {
  tint: () => ({ main: TINT.black, rod: slide(TINT.bright), eye: TINT.steel, far: slide(TINT.steel),
    coil: { look: 'steel-ground', colour: '#c33b22' } }),
  build(k, s, t) {
    const h = s.closed / 2;
    const e = s.pin * 1.1;
    const mid = h * 0.1;
    const tube = k.rod(s.d / 2, -h + e * 1.4, mid, { n: 18 });
    const rod = k.rod(s.rod / 2, mid - 2, h - e * 0.8, { n: 12 });
    const eye = (y) => k.cut(k.rod(e, -s.pin * 0.7, s.pin * 0.7, { axis: 'x', n: 12, u: y }),
      k.rod(s.pin / 2, -s.pin, s.pin, { axis: 'x', n: 10, u: y }));
    const neck = k.rod(s.d * 0.3, -h + e * 0.8, -h + e * 1.6, { n: 10 });
    const pieces = [{ solid: tube, tint: t.main }, { solid: rod, tint: t.rod },
      { solid: [eye(-h), neck], tint: t.eye }, { solid: eye(h), tint: t.far }];
    if (s.coil) {
      const n = s.coil.turns * 8;
      const [a, b] = [-h + e * 2.2, h - e * 2.2];
      const path = Array.from({ length: n + 1 }, (_, i) => [s.coil.d / 2 * cos((2 * PI * i) / 8), a + ((b - a) * i) / n,
        s.coil.d / 2 * sin((2 * PI * i) / 8)]);
      const seat = (from, to) => k.rod(s.coil.d * 0.6, from, to, { n: 14 });
      pieces.push({ solid: k.pipe(path, s.coil.wire * 0.6, 4, { phase: PI / 4 }), tint: t.coil },
        { solid: seat(a - s.coil.wire, a - s.coil.wire * 0.2), tint: t.eye }, { solid: seat(b + s.coil.wire * 0.65, b + s.coil.wire * 1.4), tint: t.far });
    }
    return pieces;
  },
  hulls: (s) => [cylHull((s.coil ? s.coil.d * 0.6 : s.d / 2), -s.closed / 2, s.closed / 2, { n: 10 })],
  box: (s) => { const x = max(s.d / 2, s.pin * 1.1, s.coil ? s.coil.d * 0.6 : 0);
    return [[-x, -s.closed / 2 - s.pin * 1.1, -x], [x, s.closed / 2 + s.pin * 1.1, x]]; },
  rough: true,
  axis: () => null,
  pins: (s) => ({ base: [0, -s.closed / 2, 0], tip: [0, s.closed / 2, 0], along: [1, 0, 0], d: s.pin }),
};

// ---- tanks, regulators, valves ------------------------------------------------------------------

const brassFitting = (k, axis, from, to, u, v, r = 3.4) => {
  const [a, b] = from < to ? [from, to] : [to, from];
  const nutA = from < to ? from : to + (b - a) * 0.45;
  return [k.rod(r, a, b, { axis, n: 10, u, v }), k.rod(r * 1.45, nutA, nutA + (b - a) * 0.55, { axis, n: 6, u, v })];
};

// Bottle along Y with its neck at +Y. s: { d, length (body), neck, valve: bool, look, colour, bands }
export const tank = {
  tint: (s) => ({ main: { look: s.look ?? 'aluminium', colour: s.colour ?? null }, neck: TINT.brass,
    valve: { look: 'aluminium', colour: '#2c2f35' }, gauge: TINT.white, band: { look: 'vinyl', colour: '#d9a51e' } }),
  build(k, s, t) {
    const R = s.d / 2;
    const h = s.length / 2;
    const dome = min(R * 0.75, s.length * 0.24);
    const profile = [[0, -h], [R * 0.5, -h], [R * 0.86, -h + dome * 0.34], [R, -h + dome], [R, h - dome],
      [R * 0.86, h - dome * 0.4], [R * 0.55, h - dome * 0.08], [s.neck, h], [s.neck, h + s.neck * 0.9],
      [0, h + s.neck * 0.9]];
    const pieces = [{ solid: k.lathe(profile, 28), tint: t.main }];
    const g = this.head(s);
    const block = k.block([-s.neck * 1.25, g.y0, -s.neck * 1.25], [s.neck * 1.25, g.y1, s.neck * 1.25], s.neck * 0.3, 'y');
    const dial = k.rod(s.neck * 0.95, -s.neck * 1.7, -s.neck * 1.1, { axis: 'x', n: 14, u: (g.y0 + g.y1) / 2, v: 0 });
    pieces.push({ solid: block, tint: t.valve }, { solid: dial, tint: t.gauge });
    pieces.push({ solid: brassFitting(k, 'x', s.neck, s.neck * 1.25 + 12, (g.y0 + g.y1) / 2, 0), tint: t.neck });
    if (s.length > 1.6 * s.d) pieces.push({ solid: k.tube(R + 0.25, R - 0.6, -h * 0.2, -h * 0.2 + s.length * 0.1, { n: 28 }),
      tint: t.band });
    return pieces;
  },
  head: (s) => ({ y0: s.length / 2 + s.neck * 0.8, y1: s.length / 2 + s.neck * 0.8 + s.neck * 2.4 }),
  ports(s) { const g = this.head(s); return { out: { type: 'gas', pads: 1, at: [s.neck * 1.25 + 12, (g.y0 + g.y1) / 2, 0],
    dir: [1, 0, 0] } }; },
  hulls(s) { return [cylHull(s.d / 2, -s.length / 2, s.length / 2),
    cylHull(s.neck * 1.4, s.length / 2, this.head(s).y1, { n: 8 })]; },
  box(s) {
    const R = s.d / 2 + (s.length > 1.6 * s.d ? 0.25 : 0);
    return [[-max(R, s.neck * 1.7), -s.length / 2, -max(R, s.neck * 1.25)],
      [max(R, s.neck * 1.25 + 12), this.head(s).y1, max(R, s.neck * 1.25)]];
  },
  axis: () => null,
};

// Body with a turned bonnet, in at -X, out at +X. s: { l, w, h, bonnet, knob, gauge, leads }
export const gasblock = {
  tint: (s) => ({ main: { look: 'aluminium', colour: s.colour ?? '#30343b' },
    bonnet: { look: s.coil ? 'abs' : 'aluminium', colour: s.coil ? '#17181b' : null }, fitting: TINT.brass,
    dial: TINT.white }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2, s.w / 2, s.h / 2];
    const body = k.block([-x, -y, -z], [x, y, z], min(2, s.w * 0.1), 'x');
    const pieces = [{ solid: body, tint: t.main }];
    if (s.coil) {
      const w = y * 0.96;
      pieces.push({ solid: k.block([-x * 0.5, -w, z - 0.5], [x * 0.5, w, z + s.bonnet], 1.5, 'z'), tint: t.bonnet });
      pieces.push({ solid: k.rod(w * 0.42, z + s.bonnet - 1, z + s.bonnet + 3, { axis: 'z', n: 6 }), tint: TINT.steel });
      for (const [i, p] of this.leadPads(s).entries()) {
        pieces.push({ solid: k.pipe([[p[0] + 12, p[1], p[2]], p], 0.7, 5),
          tint: [TINT.blackwire, TINT.red, TINT.white][i] });
      }
    } else {
      const ribs = 12;
      const knob = Array.from({ length: ribs }, (_, i) => [0,
        1].map((j) => { const a = (2 * PI * (i + j * 0.5)) / ribs; const r = y * (j ? 0.84 : 0.95);
        return [r * cos(a), r * sin(a)]; })).flat();
      pieces.push({ solid: k.rod(y * 0.8, z - 0.5, z + s.bonnet * 0.55, { axis: 'z', n: 18 }), tint: t.bonnet });
      pieces.push({ solid: k.prism(knob, z + s.bonnet * 0.5, z + s.bonnet, { axis: 'z' }), tint: TINT.black });
      pieces.push({ solid: k.rod(z * 0.8, -y - 7, -y + 0.5, { n: 16, u: 0, v: 0 }), tint: t.dial });
    }
    pieces.push({ solid: [...brassFitting(k, 'x', -x + 1, -x - 12, 0, 0), ...brassFitting(k, 'x', x - 1, x + 12, 0, 0)],
      tint: t.fitting });
    return pieces;
  },
  leadPads: (s) => [-1, 0, 1].map((i) => [-s.l * 0.25 - 10, i * 1.8, s.h / 2 + s.bonnet * 0.5]),
  ports(s) {
    const x = s.l / 2 + 12;
    const out = { in: { type: 'gas', pads: 1, at: [-x, 0, 0], dir: [-1, 0, 0] },
      out: { type: 'gas', pads: 1, at: [x, 0, 0], dir: [1, 0, 0] } };
    if (s.coil) {
      const pads = this.leadPads(s);
      out.signal = { type: 'signal', pads: 3, at: pads[1], dir: [-1, 0, 0], padsAt: pads };
    }
    return out;
  },
  hulls: (s) => [boxHull([-s.l / 2, -s.w / 2, -s.h / 2], [s.l / 2, s.w / 2, s.h / 2]),
    boxHull([-s.l / 4, -s.w / 2, s.h / 2], [s.l / 4, s.w / 2, s.h / 2 + s.bonnet])],
  box: (s) => [[-s.l / 2 - 12, s.coil ? -s.w / 2 : -s.w / 2 - 7, -Math.max(s.h / 2, 4.93)],
    [s.l / 2 + 12, s.w / 2, s.h / 2 + s.bonnet + (s.coil ? 3 : 0)]],
  axis: () => null,
};

// ---- mounts -------------------------------------------------------------------------------------

// Clamp round a motor or gearbox, foot at -Z. s: { d: what it holds, w, foot: height of the axis above the foot, wall, bolt }
export const clampmount = {
  tint: (s) => ({ main: { look: s.look ?? 'aluminium', colour: s.colour ?? null }, screw: TINT.black }),
  wide: (s) => s.d + 2 * s.wall + 6 * s.bolt,
  build(k, s, t) {
    const R = s.d / 2 + s.wall;
    const z = -s.foot;
    const wide = this.wide(s);
    const foot = max(4, s.wall * 1.1);
    const outline = [[-wide / 2, z], [wide / 2, z], [wide / 2, z + foot], [R, z + foot]];
    const top = Array.from({ length: 13 }, (_, i) => { const a = (PI * i) / 12; return [R * cos(a), R * sin(a)]; });
    const shape = [...outline, ...top, [-R, z + foot], [-wide / 2, z + foot]];
    const slit = k.block([-1, -s.w, R - s.wall - 1], [1, s.w, R + 1]);
    const lug = k.block([-s.bolt * 1.9, -s.w / 2, R - 1.5], [s.bolt * 1.9, s.w / 2, R + s.bolt * 2]);
    const holes = [-1, 1].map((side) => k.rod(s.bolt * 0.55, z - 1, z + foot + 1,
      { axis: 'z', n: 10, u: side * (wide / 2 - s.bolt * 1.5), v: 0 }));
    const ring = k.prism([shape, circle(s.d / 2, 28)], -s.w / 2, s.w / 2);
    const body = k.cut(k.add(ring, k.cut(lug, k.rod(s.d / 2, -s.w, s.w, { n: 28 }))), slit,
      k.block([-1, -s.w, R], [1, s.w, R + s.bolt * 3]), ...holes);
    const bolt = k.rod(s.bolt / 2, -s.bolt * 1.9 - 1, s.bolt * 1.9 + 1, { axis: 'x', n: 8, u: 0, v: R + s.bolt });
    const head = k.rod(s.bolt * 0.85, s.bolt * 1.9, s.bolt * 2.8, { axis: 'x', n: 10, u: 0, v: R + s.bolt });
    return [{ solid: body, tint: t.main }, { solid: [bolt, head], tint: t.screw }];
  },
  hulls(s) { const R = s.d / 2 + s.wall; const W = this.wide(s) / 2;
    return [boxHull([-W, -s.w / 2, -s.foot], [W, s.w / 2, -s.foot + max(4, s.wall * 1.1)])]; },
  box(s) { const R = s.d / 2 + s.wall; const W = this.wide(s) / 2;
    return [[-W, -s.w / 2, -s.foot], [W, s.w / 2, R + s.bolt * 2]]; },
  rough: true,
  axis: (s) => ({ at: [0, 0, 0], d: s.d, length: s.w, from: -s.w / 2, to: s.w / 2 }),
};

// Block with a bearing or bush seat. s: { d: seat, w, foot, wide, h (above axis), bolt }
export const pillow = {
  tint: (s) => ({ main: { look: s.look ?? 'aluminium', colour: s.colour ?? null } }),
  build(k, s, t) {
    const z = -s.foot;
    const c = s.wide * 0.16;
    const shape = [[-s.wide / 2, z], [s.wide / 2, z], [s.wide / 2, z + s.foot * 0.4], [s.wide * 0.36, s.h * 0.5],
      [s.wide * 0.36 - c, s.h], [-s.wide * 0.36 + c, s.h], [-s.wide * 0.36, s.h * 0.5], [-s.wide / 2, z + s.foot * 0.4]];
    const holes = [-1, 1].map((side) => k.rod(s.bolt * 0.55, z - 1, s.h,
      { axis: 'z', n: 10, u: side * (s.wide * 0.43), v: 0 }));
    const lip = s.lip ? [k.tube(s.d / 2, s.d / 2 - 1.2, -s.w / 2, -s.w / 2 + 1, { n: 28 })] : [];
    return [{ solid: [k.cut(k.prism([shape, circle(s.d / 2, 28)], -s.w / 2, s.w / 2), ...holes), ...lip], tint: t.main }];
  },
  hulls: (s) => [boxHull([-s.wide / 2, -s.w / 2, -s.foot], [s.wide / 2, s.w / 2, -s.foot * 0.6])],
  box: (s) => [[-s.wide / 2, -s.w / 2, -s.foot], [s.wide / 2, s.w / 2, s.h]],
  axis: (s) => ({ at: [0, 0, 0], d: s.d, length: s.w, from: -s.w / 2, to: s.w / 2 }),
};

// Rubber cylinder with a threaded stud at each end, along Z. s: { d, h, bolt, stud }
export const standoff = {
  tint: (s) => ({ main: { look: s.solid ? 'aluminium' : 'rubber', colour: s.colour ?? null }, stud: TINT.bright }),
  build(k, s, t) {
    const z = s.h / 2;
    const waist = s.solid ? s.d / 2 : s.d * 0.42;
    const body = s.solid ? k.rod(s.d / 2, -z, z, { axis: 'z', n: 6 })
      : k.lathe([[0, -z], [s.d / 2, -z], [waist, -z * 0.35], [waist, z * 0.35], [s.d / 2, z], [0, z]], 20, 'z');
    const studs = [k.rod(s.bolt / 2, -z - s.stud, -z + 1, { axis: 'z', n: 8 }),
      k.rod(s.bolt / 2, z - 1, z + s.stud, { axis: 'z', n: 8 })];
    return [{ solid: body, tint: t.main }, { solid: studs, tint: t.stud }];
  },
  hulls: (s) => [cylHull(s.d / 2, -s.h / 2, s.h / 2, { axis: 'z', n: 10 })],
  box: (s) => [[-s.d / 2, -s.d / 2 * (s.solid ? 0.866 : 1), -s.h / 2 - s.stud],
    [s.d / 2, s.d / 2 * (s.solid ? 0.866 : 1), s.h / 2 + s.stud]],
  axis: () => null,
};

// Angle bracket: one leg flat on XY, one standing at x = 0. s: { a, b, w, t, bolt, n }
export const bracket = {
  tint: (s) => ({ main: { look: s.look ?? 'aluminium', colour: null } }),
  build(k, s, t) {
    const L = k.prism([[0, 0], [s.a, 0], [s.a, s.t], [s.t * 1.6, s.t], [s.t, s.t * 1.6], [s.t, s.b], [0, s.b]], -s.w / 2,
      s.w / 2);
    const ys = Array.from({ length: s.n }, (_, i) => (i - (s.n - 1) / 2) * (s.w / s.n));
    const holes = ys.flatMap((y) => [k.rod(s.bolt * 0.55, -1, s.t + 1, { axis: 'z', n: 10, u: (s.a + s.t) / 2, v: y }),
      k.rod(s.bolt * 0.55, -1, s.t + 1, { axis: 'x', n: 10, u: y, v: (s.b + s.t) / 2 })]);
    return [{ solid: k.cut(L, ...holes), tint: t.main }];
  },
  hulls: (s) => [boxHull([0, -s.w / 2, 0], [s.a, s.w / 2, s.t]), boxHull([0, -s.w / 2, 0], [s.t, s.w / 2, s.b])],
  box: (s) => [[0, -s.w / 2, 0], [s.a, s.w / 2, s.b]],
  axis: () => null,
};

// Ball joint on a threaded shank, along Y; eye at the origin, bore along X. s: { d: bore, od, w, shank, length }
export const rodend = {
  tint: () => ({ main: TINT.steel, ball: TINT.bright }),
  build(k, s, t) {
    const ring = k.cut(k.rod(s.od / 2, -s.w * 0.36, s.w * 0.36, { axis: 'x', n: 22 }),
      k.rod(s.d * 0.95, -s.w, s.w, { axis: 'x', n: 18 }));
    const ball = k.cut(k.both(k.ball(s.d * 1.02, [0, 0, 0], 16),
      k.block([-s.w / 2, -s.d * 2, -s.d * 2], [s.w / 2, s.d * 2, s.d * 2])),
      k.rod(s.d / 2, -s.w, s.w, { axis: 'x', n: 14 }));
    const neck = k.rod(min(s.shank * 0.8, s.w * 0.5), -s.od * 0.85, -s.od * 0.42, { n: 6 });
    const n = 6;
    const [a, b] = [-s.length, -s.od * 0.8];
    const thread = [[0, a]];
    for (let i = 0; i < n; i++) thread.push([s.shank * 0.42, a + ((b - a) * i) / n],
      [s.shank / 2, a + ((b - a) * (i + 0.5)) / n]);
    thread.push([s.shank * 0.42, b], [0, b]);
    return [{ solid: [ring, neck, k.lathe(thread, 10)], tint: t.main }, { solid: ball, tint: t.ball }];
  },
  hulls: (s) => [cylHull(s.od / 2, -s.w / 2, s.w / 2, { axis: 'x' }), cylHull(s.shank / 2, -s.length, 0, { n: 8 })],
  box: (s) => [[-s.w / 2, -s.length, -s.od / 2], [s.w / 2, s.od / 2, s.od / 2]],
  axis: () => null,
};

// Butt hinge lying in XY, knuckle along Y at the origin. s: { l (along Y), wing, t, pin, n }
export const hinge = {
  tint: () => ({ main: TINT.bright, other: TINT.steel, pin: TINT.steel }),
  build(k, s, t) {
    const r = s.pin / 2 + s.t;
    const knuckles = 5;
    const step = s.l / knuckles;
    const half = (side) => {
      const wing = k.prism([plate(s.wing, s.l, 1.5, side * (r * 0.4 + s.wing / 2), 0),
        ...[-1, 1].map((f) => circle(s.pin * 0.6 + 1, 8, side * (s.wing * 0.62 + r), f * s.l * 0.3))], -s.t / 2, s.t / 2,
        { axis: 'z' });
      const gaps = [];
      const rolls = [];
      for (let i = 0; i < knuckles; i++) {
        const [a, b] = [-s.l / 2 + i * step, -s.l / 2 + (i + 1) * step];
        if ((i % 2 === 0) === (side > 0)) rolls.push(k.rod(r, a + 0.15, b - 0.15, { n: 12 }));
        else gaps.push(k.block([-r - 0.2, a - 0.1, -r], [r + 0.2, b + 0.1, r]));
      }
      return k.add(k.cut(wing, ...gaps), ...rolls);
    };
    const pin = k.rod(s.pin / 2, -s.l / 2 - 1, s.l / 2 + 1, { n: 8 });
    return [{ solid: half(1), tint: t.main }, { solid: half(-1), tint: t.other }, { solid: pin, tint: t.pin }];
  },
  hulls: (s) => [boxHull([-s.wing - s.pin, -s.l / 2, -s.t / 2], [s.wing + s.pin, s.l / 2, s.t / 2])],
  box: (s) => { const r = s.pin / 2 + s.t; const x = r * 0.4 + s.wing;
    return [[-x, -s.l / 2 - 1, -r], [x, s.l / 2 + 1, r]]; },
  axis: (s) => ({ at: [0, 0, 0], d: s.pin, length: s.l, from: -s.l / 2, to: s.l / 2 }),
};

// ---- odds and ends ------------------------------------------------------------------------------

// Cup magnet, face down (-Z). s: { d, h, hole }
export const cupmagnet = {
  tint: () => ({ main: TINT.bright, core: { look: 'steel-stainless', colour: '#9aa3ac' } }),
  build(k, s, t) {
    const z = s.h / 2;
    const cup = k.lathe([[s.hole / 2, z], [s.d / 2 - 1, z], [s.d / 2, z - 1], [s.d / 2, -z], [s.d * 0.42, -z],
      [s.d * 0.42, z * 0.2], [s.hole / 2, z * 0.2]], 26, 'z');
    const core = k.prism([circle(s.d * 0.38, 22), circle(s.hole / 2, 26)], -z, z * 0.3, { axis: 'z' });
    return [{ solid: cup, tint: t.main }, { solid: core, tint: t.core }];
  },
  hulls: (s) => [cylHull(s.d / 2, -s.h / 2, s.h / 2, { axis: 'z' })],
  box: (s) => [[-s.d / 2, -s.d / 2, -s.h / 2], [s.d / 2, s.d / 2, s.h / 2]],
  axis: () => null,
};

// Turned lump with a bolt hole, along Y. s: { d, h, hole, look, cone }
export const slug = {
  tint: (s) => ({ main: { look: s.look ?? 'tungsten', colour: s.colour ?? null } }),
  build(k, s, t) {
    const [r, h] = [s.d / 2, s.h / 2];
    const b = s.hole / 2;
    const c = min(1, r * 0.12);
    const profile = s.cone ? [[0, -h], [r, -h], [r, -h + s.h * 0.25], [r * 0.08, h], [0, h]]
      : [[b, -h], [r - c, -h], [r, -h + c], [r, h - c], [r - c, h], [b, h]];
    return [{ solid: k.lathe(profile, 26), tint: t.main }];
  },
  hulls: (s) => [s.cone ? [...circle(s.d / 2, 14).flatMap(([x, z]) => [[x, -s.h / 2, z], [x, -s.h / 4, z]]), [0, s.h / 2, 0]]
    : cylHull(s.d / 2, -s.h / 2, s.h / 2)],
  box: (s) => discBox(s.d / 2, s.h),
  axis: (s) => (s.cone ? null : { at: [0, 0, 0], d: s.hole, length: s.h, from: -s.h / 2, to: s.h / 2 }),
};

// Two eyes that look where they like, facing +X. s: { d }
export const googly = {
  tint: () => ({ main: { look: 'polycarbonate', colour: '#ffffff' }, pupil: { look: 'abs', colour: '#0c0c0d' } }),
  build(k, s, t) {
    const r = s.d / 2;
    const eyes = [-1, 1].map((side) => k.rod(r, -r * 0.3, r * 0.25, { axis: 'x', n: 24, u: side * r * 1.02, v: 0 }));
    const pupils = [[-1, -0.3, -0.34], [1, 0.18, -0.4]].map(([side, a, b]) =>
      k.rod(r * 0.52, 0, r * 0.38, { axis: 'x', n: 16, u: side * r * 1.02 + a * r, v: b * r }));
    const plate_ = k.block([-r * 0.34, -r * 1.2, -r * 0.4], [-r * 0.2, r * 1.2, r * 0.4]);
    return [{ solid: [...eyes, plate_], tint: t.main }, { solid: pupils, tint: t.pupil }];
  },
  hulls: (s) => [boxHull([-s.d * 0.17, -s.d * 1.01, -s.d / 2], [s.d * 0.19, s.d * 1.01, s.d / 2])],
  box: (s) => [[-s.d * 0.17, -s.d * 1.01, -s.d / 2], [s.d * 0.19, s.d * 1.01, s.d / 2]],
  axis: () => null,
};

// Pennant on a springy pole, standing on Z. s: { h, w }
export const flag = {
  tint: (s) => ({ main: { look: 'vinyl', colour: s.colour ?? '#e0482e' }, pole: { look: 'carbon', colour: null } }),
  build(k, s, t) {
    const pole = k.rod(1.5, 0, s.h, { axis: 'z', n: 8 });
    const foot = k.rod(6, 0, 4, { axis: 'z', n: 14 });
    const wave = (x) => sin((x / s.w) * PI * 1.7) * s.w * 0.06;
    const steps = [0, 0.25, 0.5, 0.75, 1];
    const strip = steps.map((f) => { const x = -f * s.w; const half = (s.h * 0.17) * (1 - f * 0.94);
      return { x, y: wave(x), half }; });
    const cloth = strip.slice(1).map((b, i) => {
      const a = strip[i];
      const z = s.h * 0.8;
      const pts = [];
      for (const p of [a, b]) for (const side of [-0.4, 0.4]) pts.push([p.x, p.y + side, z - p.half],
        [p.x, p.y + side, z + p.half]);
      return k.keep(k.M.hull(pts));
    });
    return [{ solid: cloth, tint: t.main }, { solid: [pole, foot], tint: t.pole }];
  },
  hulls: (s) => [cylHull(2, 0, s.h, { axis: 'z', n: 6 })],
  box: (s) => [[-s.w, -6, 0], [6, 6, s.h]],
  rough: true,
  axis: () => null,
};

// A length of welded chain along Y, links turned a quarter each time. s: { wire, inner (length inside), wide, links }
export const linkchain = {
  tint: (s) => ({ main: { look: 'steel-ground', colour: s.colour ?? null } }),
  build(k, s, t) {
    const r = s.wide / 2;
    const flat = s.inner / 2 - r + s.wire * 0.2;
    // Neighbours touch: each link sinks a hair into the next so the whole chain is one solid.
    const step = s.inner * 0.995;
    const links = Array.from({ length: s.links }, (_, i) => {
      const y = (i - (s.links - 1) / 2) * step;
      const turned = i % 2;
      const side = (a) => (turned ? [0, 0, a] : [a, 0, 0]);
      const arc = (cy, from) => Array.from({ length: 5 }, (_, j) => { const a = from + (PI * j) / 4;
        const [p, , q] = side(r * cos(a)); return [p, y + cy + r * sin(a), q]; });
      return k.pipe([...arc(flat, 0), ...arc(-flat, PI)], s.wire * 0.58, 4, { closed: true, phase: PI / 4 });
    });
    return [{ solid: links, tint: t.main }];
  },
  half: (s) => ((s.links - 1) * s.inner * 0.995) / 2 + s.inner / 2 + s.wire * 0.7,
  hulls(s) { return [cylHull(s.wide / 2 + s.wire / 2, -this.half(s), this.half(s), { n: 8 })]; },
  box(s) { const x = s.wide / 2 + s.wire / 2; return [[-x, -this.half(s), -x], [x, this.half(s), x]]; },
  rough: true,
  axis: () => null,
};

// Spring-loaded catch. The hook closes on a pin at the origin, coming from +X. s: { l, w, h, pin }
export const latch = {
  tint: () => ({ main: { look: 'steel-ground', colour: null }, hook: { look: 'steel-scale', colour: '#5a3a22' },
    coil: { look: 'abs', colour: '#17181b' }, pin: TINT.bright }),
  build(k, s, t) {
    const r = s.pin / 2;
    const [x1, z0] = [r * 1.4, -s.h * 0.45];
    const side = (y) => {
      const outline = [[-s.l, z0], [x1 + r * 1.6, z0], [x1 + r * 1.6, r * 1.1], [r * 1.0, r * 1.1], [-r * 1.15, r * 1.1],
        [-r * 1.15, -r * 1.15], [-r * 1.4, -r * 1.15], [-r * 1.4, s.h * 0.4], [-s.l, s.h * 0.4]];
      return k.cut(k.prism(outline, y, y + s.w * 0.16), k.block([-r * 1.15, -s.w, -r * 1.02], [x1 + r * 3, s.w, r * 3]));
    };
    const plates = [side(-s.w / 2), side(s.w * 0.34)];
    const floor = k.block([-s.l, -s.w / 2, z0], [x1, s.w / 2, z0 + s.h * 0.1]);
    const pivot = [-s.l * 0.36, r * 1.6];
    const claw = [[pivot[0] - r, pivot[1] - r * 1.2], [pivot[0] - r, pivot[1] + r], [0, r * 2.6], [r * 2.1, r * 1.7],
      [r * 2.2, -r * 0.6], [r * 1.25, -r * 0.6], [r * 1.05, r * 0.5], [0, r * 1.05], [-r * 1.05, r * 0.4],
      [-r * 1.8, r * 0.2]];
    const hook = k.prism(claw, -s.w * 0.24, s.w * 0.24);
    const axle = k.rod(r * 0.6, -s.w * 0.56, s.w * 0.56, { n: 10, u: pivot[0], v: pivot[1] - r * 0.4 });
    const coil = k.block([-s.l + 1, -s.w * 0.32, z0 + s.h * 0.08], [-s.l * 0.52, s.w * 0.32, s.h * 0.34], 1.5, 'x');
    const plunger = k.rod(r * 0.35, -s.l * 0.54, pivot[0] + r * 0.2, { axis: 'x', n: 8, u: 0, v: s.h * 0.02 });
    const wires = this.leadPads(s).map((p, i) => ({ solid: k.pipe([[-s.l + 3, p[1], p[2]], p], 0.75, 5),
      tint: [TINT.blackwire, TINT.red, TINT.white][i] }));
    return [{ solid: [...plates, floor], tint: t.main }, { solid: [hook], tint: t.hook }, { solid: coil, tint: t.coil },
      { solid: [axle, plunger], tint: t.pin }, ...wires];
  },
  leadPads: (s) => [-1, 0, 1].map((i) => [-s.l - 7, i * 2, -s.h * 0.1]),
  ports(s) { const pads = this.leadPads(s); return { signal: { type: 'signal', pads: 3, at: pads[1], dir: [-1, 0, 0],
    padsAt: pads } }; },
  hulls: (s) => [boxHull([-s.l, -s.w / 2, -s.h * 0.45], [-s.pin * 0.6, s.w / 2, s.h * 0.4])],
  box: (s) => [[-s.l - 7, -s.w * 0.56, -s.h * 0.45], [s.pin * 1.5, s.w * 0.56, max(s.h * 0.4, s.pin * 1.3)]],
  rough: true,
  axis: () => null,
};

// Sphere on a swivel plate: ball caster, ball towards -Z. s: { d, plate }
export const caster = {
  tint: () => ({ main: TINT.steel, ball: TINT.bright }),
  build(k, s, t) {
    const r = s.d / 2;
    const top = k.prism([plate(s.plate, s.plate, 2), ...[[1, 1], [1, -1], [-1, 1],
      [-1, -1]].map(([a, b]) => circle(1.6, 6, a * s.plate * 0.37, b * s.plate * 0.37))], r * 0.9, r * 0.9 + 2,
      { axis: 'z' });
    const cup = k.lathe([[0, -r * 0.35], [r * 1.18, -r * 0.35], [r * 1.18, r * 0.95], [0, r * 0.95]], 22, 'z');
    return [{ solid: [top, cup], tint: t.main }, { solid: k.ball(r, [0, 0, 0], 20), tint: t.ball }];
  },
  hulls: (s) => [cylHull(s.d * 0.6, -s.d * 0.3, s.d * 0.45, { axis: 'z' }),
    boxHull([-s.plate / 2, -s.plate / 2, s.d * 0.45], [s.plate / 2, s.plate / 2, s.d * 0.45 + 2])],
  box: (s) => [[-s.plate / 2, -s.plate / 2, -s.d / 2], [s.plate / 2, s.plate / 2, s.d * 0.45 + 2]],
  axis: () => null,
};

// Moulded tray with straps, open at the top. s: { l, w, h (inside), t }
export const tray = {
  tint: () => ({ main: { look: 'tpu', colour: '#3a4048' }, strap: { look: 'nylon', colour: '#c2461f' } }),
  build(k, s, t) {
    const [x, y, z] = [s.l / 2 + s.t, s.w / 2 + s.t, s.h / 2];
    const shell = k.cut(k.block([-x, -y, -z - s.t], [x, y, z * 0.2], 3, 'z'),
      k.block([-s.l / 2, -s.w / 2, -z], [s.l / 2, s.w / 2, z + 5]));
    const straps = [-0.28, 0.28].map((f) => k.cut(k.block([s.l * f - 8, -y - 1.2, -z - s.t - 1.2],
      [s.l * f + 8, y + 1.2, z + 1.2]), k.block([s.l * f - 9, -y + 0.05, -z - s.t + 0.05], [s.l * f + 9, y - 0.05, z])));
    return [{ solid: shell, tint: t.main }, { solid: straps, tint: t.strap }];
  },
  hulls: (s) => [boxHull([-s.l / 2 - s.t, -s.w / 2 - s.t, -s.h / 2 - s.t], [s.l / 2 + s.t, s.w / 2 + s.t, -s.h / 2])],
  box: (s) => [[-s.l / 2 - s.t, -s.w / 2 - s.t - 1.2, -s.h / 2 - s.t - 1.2],
    [s.l / 2 + s.t, s.w / 2 + s.t + 1.2, s.h / 2 + 1.2]],
  axis: () => null,
};
