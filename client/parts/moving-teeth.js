// Display models of what turns with metal teeth: sprockets, gears, ring gears, worms, racks. The rest of the family is in moving.js.
// The teeth have the right curves: a chain's roller fits into a sprocket, and two gears of one module roll on each other.
import { chainPitchDiameter, PITCHES } from '../../core/catalog/formulas.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { circle, spread } from './kit.js';
import { PATTERN, STUFF } from './stuff.js';
import { boss, carrier, facing, metalOf, mirrored, plainName, polar, spun, standing, toothed } from './moving-wheel.js';

const { PI, acos, atan2, ceil, cos, floor, hypot, max, min, round, sin, sqrt, tan } = Math, TAU = 2 * PI;

// How many points a tooth may have so that all of them together stay within what a wheel may cost
const share = (k, count, near, least) => (k.near ? max(count > 130 ? 2 : least, min(near, floor(380 / count))) : count > 26 ? 1 : least);
// and where there are hundreds of them their edges are not broken
const few = (k, count) => k.near && count <= 110;

// ---- sprockets --------------------------------------------------------------------------------------------------

/*
 * One tooth of a chain wheel, its middle on the x axis. The seat is an arc round the pin of the chain, and the flank is the curve on
 * which the edge of a roller leaves its seat while it swings round the next pin: an arc round that pin.
 */
export function chainTooth(chain, teeth, fine) {
  const p = PITCHES[chain], R = chainPitchDiameter(p.mm, teeth) / 2, half = PI / teeth, seat = p.roller * 0.505, tip = R + p.mm * 0.29,
    c = R * cos(half), line = [], n = fine < 2 ? 1 : max(2, round(fine * 0.45)), m = max(1, fine - n), slim = p.mm * 0.035;
  for (let i = 0; i < n; i++) {
    const a = PI - half - ((PI / 2 - half) * i) / n; line.push([c + seat * cos(a), -p.mm / 2 + seat * sin(a)]);
  }
  // from the line between the two pins outward, as far as the turned outside of the blank
  const q = p.mm - seat, flank = (a) => [c + q * cos(a), p.mm / 2 + slim - q * sin(a)]; let end = 0;
  for (let a = PI / 2; a > 0; a -= 0.004) { const [x, y] = flank(a); if (hypot(x, y) >= tip || y > -p.mm * 0.045) { end = a; break; } }
  for (let i = 0; i <= m; i++) line.push(flank(PI / 2 + ((end - PI / 2) * i) / m));
  const up = facing(line); up[0] = [...line[0], cos(PI - half) * -1, -sin(PI - half), 0];
  const last = up.at(-1), way = atan2(last[1], last[0]), top = polar(1, way * 0.86); last[4] = 0.7;
  const r = hypot(last[0], last[1]), land = [[r * top[0], r * top[1], cos(way * 0.6), sin(way * 0.6), 0.7]];
  return { tooth: [...up, ...land, ...mirrored(land), ...mirrored(up).slice(0, -1)], tip, root: R - p.roller / 2, pitch: R };
}

/*
 * Chain wheel. Small ones: turned and hardened steel with a boss. Big ones: a milled plate. s: { pitch, teeth, w, bore, boss, bossL,
 * cutouts, look }
 */
export function sprocket(k, s) {
  const p = PITCHES[s.pitch], { tooth, tip, root, pitch } = chainTooth(s.pitch, s.teeth, share(k, s.teeth, 14, k.near ? 5 : 3)),
    h = s.w / 2,
    { main, teeth } = metalOf(s, 'steel-scale'), bore = s.bore / 2, from = max((bore + root) / 2, root - max(0.6, p.mm * 0.07)),
    dark = plainName(main) === 'steel-scale' || plainName(main) === 'black-oxide';
  k.moves('spin', () => {
    // the teeth are thinned towards their tips on both sides, so that the plates of the chain find their way
    const sides = toothed(k, { tooth, count: s.teeth, phase: PI / s.teeth, lo: -h, hi: h, inner: from, stuff: teeth, face: main,
      cone: few(k, s.teeth) || s.teeth < 26 ? { from: pitch - p.roller * 0.12, to: tip, deep: min(s.w * 0.27, p.mm * 0.13),
        bend: 1.35 } : null, bevel: few(k, s.teeth) ? 0.14 : 0,
      heat: dark && s.boss ? { from: root - p.roller * 0.5, to: pitch, colour: [0.105, 0.105, 0.125] } : null });
    carrier(k, s, { from, root, sides, lo: -h, hi: h, stuff: main, flat: true, reach: s.boss ? from : root * 0.86, room: root,
      legend: [`#${s.pitch}  ${s.teeth} T`, `bore ${s.bore}`] });
  });
}

// ---- gears ------------------------------------------------------------------------------------------------------

/** One tooth, 20 degree involute, its middle on the x axis, as gearOutline in core/catalog/forms has it */
export function gearTooth(module, teeth, fine) {
  const r = (module * teeth) / 2, rb = r * cos((20 * PI) / 180), ra = r + module, rf = max(r - 1.25 * module, r * 0.2), half = PI / teeth,
    inv = (x) => tan(x) - x, at = (q) => (q <= rb ? 0 : inv(acos(rb / q))), wide = (q) => max(0.0015, PI / (2 * teeth) + at(r) - at(q));
  if (fine < 2) {                                            // far off, or one of hundreds: a wedge
    const line = facing([polar(rf, -half), polar(rf, -min(half * 0.9, wide(max(rb, rf)) * 1.1)), polar(ra, -wide(ra))]);
    return { tooth: [...line, ...mirrored(line).slice(0, -1)], ra, rf, r };
  }
  // the round at the foot, then the flank; below the base circle it runs straight in
  const foot = min(0.4 * module, (half - wide(rf)) * rf * 0.92), knee = wide(max(rf + foot, rb)) * 1.01, line = [polar(rf, -half)],
    n = fine;
  const a = [polar(rf, -knee - foot / rf), polar(rf, -knee), polar(rf + foot, -wide(max(rf + foot, rb)))],
    bends = n > 6 ? 4 : n > 3 ? 2 : 1;
  for (let i = 0; i <= bends; i++) {
    const t = i / bends, u = 1 - t; line.push([0, 1].map((c) => u * u * a[0][c] + 2 * u * t * a[1][c] + t * t * a[2][c]));
  }
  const break_ = min(0.07 * module, wide(ra) * ra * 0.4), start = max(rf + foot, rb), steps = max(1, n - bends);
  if (rb > rf + foot * 1.4) line.push(polar(rb, -wide(rb)));
  for (let i = 1; i <= steps; i++) {
    const q = start + ((ra - break_ - start) * i) / steps; line.push(polar(q, -wide(q)));
  }
  const up = facing(line); up[0] = [...line[0], cos(half), -sin(half), 0]; up.at(-1)[4] = 0.5;
  const tip = max(0.0005, wide(ra) - break_ / ra), land = [[...polar(ra, -tip), cos(tip), -sin(tip), 0.5]];
  return { tooth: [...up, ...land, ...mirrored(land), ...mirrored(up).slice(0, -1)], ra, rf, r };
}

const legendOf = (s) => [`M${s.module}  Z${s.teeth}`, '20°'];

/*
 * Spur gear, or a ring with its teeth inside. s: { module, teeth, w, bore, boss, bossL, cutouts, look } or { …, inside: true, od, bolts
 * }
 */
export function gear(k, s) {
  if (s.inside) { ringGear(k, s); return; }
  const m = s.module, { tooth, ra, rf } = gearTooth(m, s.teeth, share(k, s.teeth, 11, k.near ? 5 : 2)), h = s.w / 2,
    { main, teeth } = metalOf(s), bore = s.bore / 2, from = max((bore + rf) / 2, rf - max(0.5, 0.9 * m)),
      steel = STUFF[plainName(main)].metal > 0.5
      && /steel/.test(plainName(main));
  k.moves('spin', () => {
    const sides = toothed(k, { tooth, count: s.teeth, lo: -h, hi: h, inner: from, stuff: teeth, face: main,
      bevel: few(k, s.teeth) ? min(0.18, m * 0.09) : 0,
      // the blank was turned to a slope at both ends before the teeth were cut
      cone: few(k, s.teeth) || s.teeth < 18 ? { from: ra - 0.42 * m, to: ra, deep: min(0.36 * m, s.w * 0.12) } : null,
      // a pinion does the most work and is hardened: straw and blue are left on its faces
      heat: steel && s.boss && !s.colour ? { from: rf - m * 0.9, to: rf + m * 0.6, colour: [0.27, 0.24, 0.23] } : null });
    carrier(k, s, { from, root: rf, sides, lo: -h, hi: h, stuff: main, legend: legendOf(s), room: rf,
      raw: steel && !s.colour ? ['steel-scale', [0.105, 0.105, 0.115]] : null });
  });
}

function ringGear(k, s) {
  const m = s.module, R = s.od / 2, h = s.w / 2, { main } = metalOf(s), r = (m * s.teeth) / 2;
  // the gaps have the shape of the teeth that run in them: tooth and gap change places
  const { tooth } = gearTooth(m, s.teeth, share(k, s.teeth, 7, 2)), deep = r + 1.25 * m, gap = tooth.map(([x, y]) => {
    const q = hypot(x, y), out = min(deep, r + (q - r) * (q > r ? 1.25 : 1 / 1.25)); return [(x / q) * out, (y / q) * out];
  }), outline = Array.from({ length: s.teeth }, (_, i) => {
    const c = cos((TAU * i) / s.teeth), d = sin((TAU * i) / s.teeth); return gap.map(([x, y]) => [x * c - y * d, x * d + y * c]);
  }).flat(), holes = s.bolts ? spread(6, (deep + R) / 2).map(([x, y]) => circle(s.bolts * 0.55, k.round(s.bolts * 0.55), x, y)) : [];
  k.moves('spin', () => {
    k.prism([circle(R, k.round(R)), outline, ...holes], -h, h, main,
      { bevel: few(k, s.teeth) ? min(0.3, m * 0.14) : 0, corner: 0, grain: 'along',
      crease: 40, face: 'turned' });
    const wide = R - deep, size = min(2.4, wide * 0.3), at = k.near && size > 0.6;
    if (at) for (const way of [1, -1]) k.on({ at: [0, way * h, 0], out: [0, way, 0], up: [0, 0, 1] },
      () => k.arcText(legendOf(s)[0], main, { r: (R + deep) / 2, size, how: 'engraved', bold: true, angle: 90 + (s.bolts ? 30 : 0),
        fit: s.bolts ? 44 : 120 }));
  });
}

// ---- worms ------------------------------------------------------------------------------------------------------

/** Worm: a screw with the flanks of a rack, right-handed. s: { module, starts, d: pitch diameter, w: length, bore, boss, bossL } */
export function worm(k, s) {
  const { main, teeth } = metalOf(s), m = s.module, tip = s.d / 2 + m, foot = s.d / 2 - 1.2 * m, h = s.w / 2, bore = s.bore / 2,
    pitch = PI * m,
    lead = pitch * s.starts, per = k.fine(max(26, min(56, k.round(tip))), 14), slope = 0.36397, wide = [pitch / 4 - m * slope,
      pitch / 4 + 1.2 * m * slope], soft = m * 0.12;
  // across one thread, from the middle of one gap to the middle of the next: [along, radius, nr, na]. The ends of the flanks are rounded
  const n = cos(0.349), a = sin(0.349), half = k.near ? [[-pitch / 2, foot, 1, 0], [-wide[1] - soft, foot, 1, 0], [-wide[1] + soft * 0.4,
    foot + soft * 1.1, a, -n], [-wide[0] - soft * 0.4, tip - soft * 1.1, a, -n], [-wide[0] + soft, tip, 1, 0]]
    : [[-pitch / 2, foot, 1, 0], [-wide[1], foot, 0.7, -0.7], [-wide[0], tip, 0.7, -0.7]],
    line = [...half, ...half.map(([y, r, nr, na]) => [-y, r, nr, -na]).reverse()];
  // where the thread stands on the x axis, as the simulation has it
  const cham = min(m * 0.9, s.w * 0.1), base = (-h - lead / 2) % pitch;
  k.moves('spin', () => {
    for (let j = 0; j < s.starts; j++) thread(j);
    for (const way of [1, -1]) endFace(way);
    if (s.boss) boss(k, s, { hi: h, floor: h, from: foot, mid: 0, stuff: main });
    const inner = k.fine(0.35, 0);
    spun(k, [[bore, s.boss ? h : h - inner, 0], [bore, -h + inner, 0]], main, { bevel: 0 });
  });

  // highest a thread stands at a distance from the end: the blank was turned to a cone there
  function roof(y) { return tip - max(0, cham - (h - Math.abs(y))) * 0.75; }

  function thread(j) {
    const at = base + pitch * j, from = (-h - at - pitch / 2) / lead - 0.01, to = (h - at + pitch / 2) / lead + 0.01,
      steps = ceil((to - from) * per), rows = line.length, pen = k.pen(teeth);
    standing(k, () => {
      k.start(pen, (steps + 1) * rows * 2, steps * rows * 4);
      const grid = [], place = (i, q) => (grid[i * rows + q] ??= stand(i, q)), stand = (i, q) => {
        const t = from + ((to - from) * i) / steps, w = -t * TAU, y = t * lead + at + line[q][0];
        return { y, w, r: line[q][1], nr: line[q][2], na: line[q][3], u: t * TAU * tip, id: -1 };
      };
      const over = (p) => p.r - max(foot, roof(p.y));
      // what stands above the cone at the ends is laid down on it
      const put = (list, down) => {
        if (list.length < 3) return; k.pile.need(list.length, list.length);
        const ids = list.map((p) => {
          if (!down && p.id >= 0) return p.id;               // neighbours share their corners
          const r = down ? max(foot, roof(p.y)) : p.r, c = cos(p.w), d = sin(p.w),
            [nr, na] = down ? [0.8, 0.6 * Math.sign(p.y)] : [p.nr, p.na];
          const id = k.corner(r * c, r * d, p.y, nr * c, nr * d, na, p.u, p.y, d, -c, 0,
            Math.abs(over(p)) < 1e-6 && roof(p.y) < tip ? 0.5 : 0);
          if (!down) p.id = id; return id;
        });
        for (let c = 1; c + 1 < ids.length; c++) k.tri(ids[0], ids[c], ids[c + 1]);
      };
      for (let i = 0; i < steps; i++) for (let q = 0; q + 1 < rows; q++) {
        const corners = [place(i, q), place(i, q + 1), place(i + 1, q + 1), place(i + 1, q)];
        // what stands out beyond the ends is sawn off exactly
        const kept = corners.every((p) => Math.abs(p.y) <= h) ? corners : clip(clip(corners, (p) => p.y - h), (p) => -h - p.y);
        if (kept.every((p) => over(p) < 1e-6)) put(kept); else { put(clip(kept, over)); put(clip(kept, (p) => -over(p)), true); }
      }
    });
  }

  // the part of a polygon where out() is not above zero
  function clip(list, out_) {
    const out = [];
    list.forEach((p, i) => {
      const q = list[(i + 1) % list.length], a = out_(p), b = out_(q); if (a <= 0) out.push(p);
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
        const t = a / (a - b), o = { id: -1 }; for (const c of ['y', 'w', 'r', 'nr', 'na', 'u']) o[c] = p[c] + (q[c] - p[c]) * t;
        out.push(o);
      }
    });
    return out;
  }

  // the saw went through thread and gap alike: a shape like a snail
  function endFace(way) {
    const y = way * h, count = per * 2, outline = Array.from({ length: count }, (_, i) => {
      const w = (TAU * i) / count, along = y - base + (w / TAU) * lead;
      return polar(min(roof(y), radiusAt(((((along + pitch / 2) % pitch) + pitch) % pitch) - pitch / 2)), w);
    });
    const inner = bore + k.fine(0.35, 0), hub = max(inner + 0.4, min(foot - 0.3, bore * 1.35 + 0.8)), sides = k.round(hub);
    standing(k, () => {
      const pen = { ...k.pen(main), pattern: PATTERN.turned }, flat = [...outline, ...circle(hub, sides)].flat(),
        t = Earcut.triangulate(flat, [count]);
      k.start(pen, flat.length, t.length / 3); const at = k.pile.n;
      for (let q = 0; q < flat.length; q += 2) k.corner(flat[q], flat[q + 1], y, 0, 0, way, flat[q], flat[q + 1], 1, 0, 0);
      for (let q = 0; q < t.length; q += 3) if (way > 0) k.tri(at + t[q], at + t[q + 1], at + t[q + 2]);
      else k.tri(at + t[q], at + t[q + 2], at + t[q + 1]);
    });
    if (way > 0 && s.boss) return;
    const ring = [[hub, y], [inner, y, 0], [bore, y - way * (inner - bore), 0]];
    spun(k, way > 0 ? ring : ring.reverse(), main, { bevel: 0, crease: 20, n: sides });
    const size = min(1.5, (foot - bore) * 0.42);
    if (size > 0.55) k.on({ at: [0, y, 0], out: [0, way, 0], up: [0, 0, 1] }, () => k.arcText(way > 0 ? `M${s.module}  ${s.starts}-start`
      : `bore ${s.bore}`, main, { r: (foot + bore) / 2, size, how: 'engraved', bold: true, space: size * 0.1 }));
  }
  function radiusAt(along) {
    for (let i = 0; i + 1 < line.length; i++) {
      const p = line[i], q = line[i + 1];
      if (along >= p[0] - 1e-9 && along <= q[0] + 1e-9) return p[1] + ((q[1] - p[1]) * (along - p[0])) / (q[0] - p[0] || 1);
    }
    return foot;
  }
}

// ---- racks ------------------------------------------------------------------------------------------------------

/** Toothed bar along X, teeth to +Z, pitch line at z = 0. s: { module, length, w, h } */
export function rack(k, s, entry) {
  const m = s.module, p = PI * m, n = floor(s.length / p), tip = m, foot = -1.25 * m, slope = tan((20 * PI) / 180),
    { main, teeth } = metalOf(s),
    each = k.near && n < 260, r0 = each ? m * 0.3 : 0, r1 = each ? m * 0.1 : 0, L = s.length / 2, line = [];
  if (n > 420) { fine(); return; }
  for (let i = n - 1; i >= 0; i--) {
    const x = -((n - 1) * p) / 2 + i * p, a = p / 4 - foot * slope, b = p / 4 - tip * slope;
    line.push([x + a, foot, r0], [x + b, tip, r1], [x - b, tip, r1], [x - a, foot, r0]);
  }
  // the bar below the teeth is drawn stock; the teeth were hobbed across it
  const seam = foot - max(0.4, 0.5 * m), low = -s.h;
  if (seam > low + 0.5) {
    k.prism([[L, seam], [L, foot], ...line, [-L, foot], [-L, seam]], -s.w / 2, s.w / 2, teeth,
      { bevel: k.fine(min(0.2, m * 0.1), 0), corner: 0,
      grain: 'along', crease: 24, face: 'milled' });
    k.block([-L, -s.w / 2, low], [L, s.w / 2, seam], main, { axis: 'x', bevel: k.fine(0.3, 0), corner: k.fine(0.35, 0), grain: 'along' });
  } else k.prism([[-L, low], [L, low], [L, foot], ...line, [-L, foot]], -s.w / 2, s.w / 2, teeth, { bevel: k.fine(0.15, 0), corner: 0,
    grain: 'along', crease: 24, face: 'milled' });
  marks();

  function fine() {                                          // so many teeth that nobody could count them
    k.block([-L, -s.w / 2, -s.h], [L, s.w / 2, foot], main, { axis: 'x', bevel: 0.2, grain: 'along' });
    k.block([-L, -s.w / 2, foot], [L, s.w / 2, tip], { stuff: plainName(teeth), pattern: 'thread', pitch: p }, { axis: 'y', bevel: 0 });
  }
  function marks() {
    const high = s.h + foot, size = min(3.2, high * 0.34); if (size < 0.6) return;
    const z = (seam > low + 0.5 ? seam + low : foot + low) / 2, spec = entry?.spec ?? {};
    k.on({ at: [-L + max(6, s.h * 0.6), -s.w / 2, z], out: [0, -1, 0], up: [0, 0, 1] },
      () => k.text(`M${m}   20°   ${spec.teeth ?? n} T   ${round(s.length)} mm`,
      main, { size, align: 'left', how: 'engraved', bold: true, fit: s.length * 0.8, space: size * 0.06 }));
  }
}
