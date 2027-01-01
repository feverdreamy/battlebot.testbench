// Display models of what passes movement on or stores it: belts, pulleys, chains, sprockets, gears, worms, racks, springs, cords, shocks.
// See README.md for how to make one. This file has the pulleys and the lists; the rest lies beside it:
//   moving-wheel.js    what every wheel with teeth has in common        moving-teeth.js    sprockets, gears, worms, racks
//   moving-springs.js  springs, cords, shocks, gas struts               moving-bands.js    belts and chain as they come out of the bag
//   moving-clutch.js   clutches and brakes with a coil
//   moving-loops.js    belts and chains running on a robot: makeLoop, in place of the one in client/look/loops.js
import { beltPitchDiameter, PITCHES } from '../../core/catalog/formulas.js';
import { circle } from './kit.js';
import { boss, carrier, facing, metalOf, mirrored, plainName, polar, spun, toothed } from './moving-wheel.js';
import { gear, rack, sprocket, worm } from './moving-teeth.js';
import { cord, spring, strut } from './moving-springs.js';
import { beltloop, chainpiece } from './moving-bands.js';
import { emclutch } from './moving-clutch.js';

const { PI, cos, floor, max, min, sin } = Math;

/** One groove of a toothed pulley, its middle on the x axis: an arc that the tooth of the belt fits, straight sides, a round lip */
export function beltGroove(pitch, teeth, fine) {
  const p = PITCHES[pitch], ro = beltPitchDiameter(p.mm, teeth) / 2 - p.pld, half = PI / teeth, R = p.tooth * 1.03,
    foot = ro - p.depth + R,
    lip = min(p.mm * 0.085, (half * ro - R) * 0.7), n = max(2, floor(fine / 2)), m = fine > 6 ? 3 : fine > 3 ? 2 : 1;
  if (fine < 2) {                                            // far off, or one of hundreds
    const line = facing([polar(ro, -half), polar(ro, -(R * 1.1) / ro), [ro - p.depth * 0.8, -R * 0.62]]);
    return { tooth: [...line, [ro - p.depth, 0, 1, 0, 0], ...mirrored(line).slice(0, -1)], ro, root: ro - p.depth };
  }
  const line = [polar(ro, -half)], edge = (R + lip) / ro;
  if (edge < half * 0.96) line.push(polar(ro, -edge));
  for (let i = 1; i <= m; i++) {
    const a = ((PI / 2) * i) / m; line.push([max(foot + 0.02, ro * cos(edge) - lip * (1 - cos(a))), -R - lip + lip * sin(a)]);
  }
  for (let i = 0; i < n; i++) { const a = ((PI / 2) * i) / n; line.push([foot - R * sin(a), -R * cos(a)]); }
  const down = facing(line), root = ro - p.depth; down[0] = [...line[0], cos(half), -sin(half), 0];
  return { tooth: [...down, [root, 0, 1, 0, 0], ...mirrored(down).slice(0, -1)], ro, root };
}

/** Timing pulley. s: { pitch, teeth, w, bore, flange, boss, bossL, cutouts, look, colour }. As core/catalog/forms/drivetrain.js has it */
export function pulley(k, s) {
  const p = PITCHES[s.pitch], fine = k.near ? max(2, min(12, floor(430 / s.teeth))) : s.teeth > 40 ? 1 : 2,
    few = k.near && s.teeth <= 110,
    { tooth, ro, root } = beltGroove(s.pitch, s.teeth, fine), h = s.w / 2, f = s.flange ? 0.045 * s.w + 0.5 : 0,
    flangeR = s.flange ? ro + p.depth * 0.75 : ro, { main, teeth } = metalOf(s, 'aluminium'), body = turned(main), bore = s.bore / 2,
    face = h - f * 0.35, legend = [`${s.pitch.toUpperCase().replace(/HTD(\d+)/, 'HTD $1M')}  ${s.teeth} T`, `bore ${s.bore}`];
  k.moves('spin', () => {
    const inner = max((bore + root) / 2, root * 0.93), ring = { tooth, count: s.teeth, inner, stuff: turned(teeth), face: body };
    if (s.flange) {
      const sides = toothed(k, { ...ring, lo: -h + f * 0.8, hi: h - f * 0.8 });
      carrier(k, s, { from: inner, root, sides, lo: -face, hi: face, stuff: body, skirt: f * 1.4, reach: root * 0.83, legend,
        room: inner });
      for (const way of [1, -1]) flange(way);
    } else {
      const c = min(0.3, p.depth * 0.13, s.w * 0.04), sides = toothed(k, { ...ring, lo: -h, hi: h, bevel: few ? 0.12 : 0, cone: few
        ? { from: ro - c, to: ro, deep: c } : null });
      carrier(k, s, { from: inner, root, sides, lo: -h, hi: h, stuff: body, legend, room: root });
    }
  });

  // Pressed sheet, its rim bent outward so that the belt finds its way in
  function flange(way) {
    const t = f * 0.62, out = way * h, in_ = way * (h - f), a = root * 0.925, b = ro + 0.1, soft = k.fine(0.4, 0);
    k.lathe([[a, out - way * t * 1.1], [a, out], [b, out, soft], [flangeR, out, 0.2], [flangeR, out - way * t * 0.55, 0.12],
      [b, in_ + way * (f - t) * 0.4, soft], [a, in_ + way * (f - t) * 0.4]], 'zinc', { closed: true, bevel: 0.12 });
    // where the punch pressed it on
    if (k.near) k.on({ at: [0, out, 0], out: [0, way, 0] },
      () => k.around(3, () => k.move(0, (a + ro) / 2, 0.01,
      () => k.sign('dot', ['zinc', '#8d9196'], { size: min(1, ro * 0.05), how: 'engraved' })), { from: 20 }));
  }
}
// Steel pulleys are turned from the bar and show it
const turned = (stuff) => (stuff === 'steel' ? 'steel-turned' : stuff);

/** Pulley for ribbed belt: grooves turned round it. s: { d, ribs, w, bore, boss, bossL, cutouts, look, colour } */
export function ribpulley(k, s) {
  const { depth, rib } = PITCHES.pj, R = s.d / 2, h = s.w / 2, root = R - depth, { main } = metalOf(s, 'aluminium'), bore = s.bore / 2,
    inner = max((bore + root) / 2, root - 1.2), from = (-s.ribs * rib) / 2, sides = min(k.round(R), k.fine(72, 28)),
      line = [[inner, -h], [R, -h, 0.3]], soft = k.near && s.ribs <= 10;
  k.moves('spin', () => {
    // 40 degrees, round at the bottom, a little flat on top, where the belt never touches
    const top = rib * 0.5 - (depth * 0.364 + 0.16);
    for (let i = 0; i < s.ribs; i++) {
      const at = from + i * rib;
      line.push([R, at + top, soft ? 0.18 : 0]);
      if (soft) line.push([root, at + rib * 0.5 - 0.16, 0.14], [root, at + rib * 0.5 + 0.16, 0.14]);
      else line.push([root, at + rib * 0.5]);
      line.push([R, at + rib - top, soft ? 0.18 : 0]);
    }
    line.push([R, h, 0.3], [inner, h]);
    spun(k, line, turned(main), { bevel: 0.15, n: sides });
    carrier(k, s, { from: inner, root, sides, lo: -h, hi: h, stuff: turned(main), legend: [`PJ  ${s.ribs} ribs`, `${s.d} mm`],
      room: root });
  });
}

export const ids = {};
export const forms = { pulley, ribpulley, sprocket, gear, worm, rack, spring, cord, strut, beltloop, chainpiece, emclutch };
export const kinds = {};
