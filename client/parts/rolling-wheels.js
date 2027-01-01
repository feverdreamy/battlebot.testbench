// Wheels: foam, solid rubber, printed, turned from nylon, air tyres on pressed rims, omni and mecanum wheels. Home-made wheels come through here
// too, with any tyre on any core.
//   s: { r, w, bore, rim: radius of the core, blocks: tread blocks (0: none), spokes, tyre, tyreColour, core, coreColour }
import { circle, hex, mix, openings, spread } from './kit.js';
import { hole, metric, nut, screw } from './bits.js';
import { ETCHED, fillet, machined, onFace, ringPrint, sides, solid } from './rolling-shared.js';
import { stuffForLook } from './stuff.js';

const { PI, asin, atan2, ceil, cos, hypot, max, min, round, sin, sqrt, tan } = Math;
const TAU = 2 * PI;
const polar = (r, a) => [r * cos(a), r * sin(a)];
const PRINTED = /^(tpu|pla|abs)$/, METAL = /aluminium|steel|titanium|magnesium|brass|bronze|copper|tungsten|iron/;

/** What every wheel is measured by: h half its width, deep half the width of the core, hubR what is round the bore */
const measures = (s) => ({ h: s.w / 2, bore: s.bore / 2, rim: s.rim, thick: s.r - s.rim, deep: (s.w / 2) * (s.round ? 0.72 : 0.86),
  hubR: max(s.bore * 0.95, s.rim * 0.36) });

export function wheel(k, s, entry) {
  const m = measures(s), tyre = s.tyre ?? 'rubber', core = s.core ?? 'nylon';
  k.moves('spin', () => {
    if (s.round) { airTyre(k, s, m, entry); pressedRim(k, s, m); return; }
    if (PRINTED.test(tyre)) printedTyre(k, s, m);
    else if (tyre === 'foam') foamTyre(k, s, m);
    else if (/rubber|silicone|polyurethane/.test(tyre)) (s.blocks ? foamTyre : rubberTyre)(k, s, m, entry);
    else hardTyre(k, s, m, tyre);
    if (PRINTED.test(core)) printedCore(k, s, m, core);
    else if (METAL.test(core)) machinedCore(k, s, m, entry, core);
    else if (core === 'nylon' && /rubber|silicone|polyurethane/.test(tyre)) mouldedCore(k, s, m, entry);
    else turnedCore(k, s, m, core, entry);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Tyres

/** An outline with `blocks` treads: tops on the circle r, grooves `depth` deep. top: share of the pitch that stands. round: of the corners */
function treads(k, { blocks, r, depth, top = 0.62, foot = 0.72, round: soft = min(1.1, depth * 0.5) }) {
  const step = TAU / blocks, n = max(1, min(k.fine(4, 1), ceil(k.fine((step * r) / 4, 1)))), out = [];
  for (let i = 0; i < blocks; i++) {
    const a = i * step;
    for (let j = 0; j <= n; j++) out.push([...polar(r, a + step * (top / 2) * (-1 + (2 * j) / n)), ...(j % n ? [] : [soft])]);
    for (const f of [foot / 2, 1 - foot / 2]) out.push([...polar(r - depth, a + step * f), soft]);
  }
  return out;
}

/** Blocks of foam (or of soft rubber) glued round the core */
function foamTyre(k, s, { h, rim, deep }) {
  const { r } = s, depth = s.groove ?? r * 0.05, foam = (s.tyre ?? 'rubber') === 'foam', soft = min(2.4, s.w * 0.12, depth * 0.42),
    stuff = foam ? { stuff: 'foam', colour: s.tyreColour, pattern: 'pores', pitch: 0.55 } : [stuffForLook(s.tyre ?? 'rubber'), s.tyreColour];
  const outline = s.blocks ? treads(k, { blocks: s.blocks, r, depth }) : circle(r, sides(k, r));
  solid(k, [outline, circle(rim + 0.05, sides(k, rim))], -h, h, stuff, { bevel: soft, crease: 40 });
  // glue that came out where the foam meets the edge of the core
  if (k.near && deep < h - 0.8) for (const y of [-1, 1]) {
    const line = [[rim - 0.8, y * (deep + 0.02)], [rim - 0.3, y * (deep + 0.22)], [rim + 0.02, y * (deep + 0.75)]];
    k.lathe(y > 0 ? line.reverse() : line, ['epoxy', '#6d5a33'], { bevel: 0, crease: 80, n: 40 });
  }
}

/** Rubber moulded round the core in one shot: a seam where the mould closed, letters on its sides, and grooves that suit its size */
function rubberTyre(k, s, m, entry) {
  const { r } = s, { h, rim, thick } = m, c = min(s.w * 0.2, thick * 0.6), stuff = ['rubber', s.tyreColour], n = sides(k, r),
    lip = min(1, thick * 0.08),
    big = r >= 80 && thick > 12 && s.w > 30, depth = big ? min(5, thick * 0.16) : min(1.6, thick * 0.16), crown = big ? r - depth : r;
  const side = (y) => { const line = [[rim, y * (h - lip * 1.6)], [rim + lip, y * (h - lip * 0.4)], [rim + thick * 0.16, y * h, 0],
    [rim + thick * 0.19, y * (h - 0.35), 0],
    [rim + thick * 0.23, y * (h - 0.35), 0], [rim + thick * 0.26, y * h, 0], [crown, y * h, c]]; return y > 0 ? line.reverse() : line; };
  k.lathe([...side(-1), ...(big ? [] : ribs()), ...side(1)], stuff, { closed: true, n, bevel: 0.15, crease: 30 });
  if (big) chevrons(k, { r, depth, half: h - c * 0.75, count: min(30, round((TAU * r) / 27)), stuff });
  const wide = thick * 0.74 - c * 0.5, size = min(5.5, wide * 0.52);
  if (size > 0.9 && k.near) for (const way of [1, -1]) onFace(k, way * h, way, () => {
    const at = { r: r - c * 0.7 - wide / 2, size, how: 'raised', space: size * 0.16, bold: true };
    k.arcText(`${entry.size[0]} x ${s.w}`, stuff, { ...at }); k.arcText('SOLID RUBBER', stuff, { ...at, angle: -90, inside: true, fit: 140 });
  });

  function ribs() {                                          // fine grooves round the tread, and the seam in the middle
    const count = 2 * min(4, max(1, round((s.w - 2 * c) / 14))), step = (s.w - 2 * c) / count, out = [], g = depth * 0.8;
    for (let i = 0; i < count; i++) {
      const y = -h + c + step * (i + 0.5);
      if (!k.near) { out.push([r, y - g * 0.6, 0], [r - depth, y, 0], [r, y + g * 0.6, 0]); continue; }
      out.push([r, y - g * 0.75, 0.25], [r - depth, y - g * 0.35, 0], [r - depth, y + g * 0.35, 0], [r, y + g * 0.75, 0.25]);
      if (i === count / 2 - 1) out.push([r, -0.35], [r + 0.16, 0], [r, 0.35]);
    }
    return out;
  }
}

/** Two rows of lugs that meet in a V, as on a cart that has to pull */
function chevrons(k, { r, depth, half, count, stuff, gap = depth * 0.35, lean = 0.62, top = 0.56 }) {
  const outline = treads(k, { blocks: count, r, depth, top, foot: top + 0.1, round: 0 }), turn = (360 / count) * lean,
    hollow = circle(r - depth - 3.5, 24);
  for (const way of [-1, 1]) {
    const draw = () => solid(k, [outline, hollow], way > 0 ? gap : -half, way > 0 ? half : -gap, stuff,
      { bevel: k.near ? 0.5 : 0, twist: way > 0 ? turn : -turn, steps: k.fine(3, 1), crease: 40 });
    // the lower half starts where the upper one does: turned back by its own twist
    if (way > 0) draw(); else k.turned('y', -turn, draw);
  }
}

/** Printed soft plastic: tread in a V, the layers of the print all round */
const printed = (colour, near) => (near ? { stuff: 'abs', colour, pattern: 'layers', pitch: 0.28 } : ['abs', colour]);
function printedTyre(k, s, { h, rim }) {
  const { r } = s, stuff = printed(s.tyreColour, k.near), hole_ = circle(rim - 0.02, sides(k, rim));
  if (!s.blocks) { solid(k, [circle(r, sides(k, r)), hole_], -h, h, stuff, { bevel: min(1.2, h * 0.2), crease: 40 }); return; }
  const depth = s.groove ?? r * 0.05, outline = treads(k, { blocks: s.blocks, r, depth, round: k.near ? 0.35 : 0 }), turn = (360 / s.blocks) * 0.5,
    bevel = min(0.5, depth * 0.6);
  for (const way of [-1, 1]) {
    const draw = () => solid(k, [outline, hole_], way > 0 ? 0 : -h, way > 0 ? h : 0, stuff,
      { bevel: way > 0 ? [0, bevel] : [bevel, 0], twist: way > 0 ? turn : -turn, steps: k.fine(4, 1), crease: 40, caps: [way < 0, way > 0] });
    if (way > 0) draw(); else k.turned('y', -turn, draw);
  }
}

/** Turned from solid: nylon, delrin, metal. A flat tread with round shoulders and the fine lines of the tool */
function hardTyre(k, s, { h, rim, thick }, tyre) {
  const { r } = s, c = min(s.w * 0.2, thick * 0.6), stuff = turnedStuff(tyre, s.tyreColour), g = min(0.8, thick * 0.12);
  k.lathe([[rim - 0.02, -h + 0.4, 0], [rim + 0.4, -h, 0], [r, -h, c],
    ...(k.near && s.w > 12 ? [[r, -g, 0.1], [r - g, -g * 0.3, 0.1], [r - g, g * 0.3, 0.1], [r, g, 0.1]] : []),
    [r, h, c], [rim + 0.4, h, 0], [rim - 0.02, h - 0.4, 0]], stuff, { closed: true, n: sides(k, r), crease: 30 });
}
const turnedStuff = (look, colour) => (look === 'nylon' ? { stuff: 'uhmw', colour: colour ?? '#e2ded2', gloss: 0.15 } : machined(look, colour));

/*
 * An air tyre: a carcass that bulges between the beads, letters on its sides, and tread. Narrow ones run on ribs with cuts in the shoulders,
 * wide ones on blocks
 */
function airTyre(k, s, m, entry) {
  const { r } = s, { h, rim, thick } = m, stuff = ['rubber', s.tyreColour], wide = h / thick > 0.6, depth = min(6, thick * (wide ? 0.09 : 0.07)),
    R = r - depth,
    // how far out the carcass is at y, across the tread: a flat arc
    crown = (y) => R - thick * 0.105 * (y / (h * 0.66)) ** 2, n = sides(k, r), edge = h * 0.68;
  const side = [[rim, 0.72], [rim + thick * 0.03, 0.8], [rim + thick * 0.07, 0.83], [rim + thick * 0.09, 0.81], [rim + thick * 0.2, 0.925],
    [rim + thick * 0.32, 0.985], [rim + thick * 0.45, 1], [rim + thick * 0.6, 0.975], [rim + thick * 0.72, 0.9], [rim + thick * 0.79, 0.8]]
    .filter((_, i) => k.near || [0, 4, 6, 8, 9].includes(i)).map(([q, f]) => [q, f * h]);
  const lines = k.fine(9, 5), across = wide ? Array.from({ length: lines },
    (_, i) => { const y = edge * (-1 + (2 * i) / (lines - 1)); return [crown(y), y]; }) : ribbed();
  k.lathe([...side.map(([q, y]) => [q, -y]), ...across, ...[...side].reverse()], stuff, { closed: true, bevel: 0, crease: 38, n });
  if (wide) blocks(); else shoulders();
  const size = min(9, thick * 0.12), at = rim + thick * 0.46;
  if (k.near || size > 3) for (const way of [1, -1]) onFace(k, way * h * 0.985, way, () => {
    const how = { r: at, size, how: 'raised', bold: true, space: size * 0.18 };
    k.arcText(`${2 * r} x ${s.w}`, stuff, how); if (entry.spec?.bar) k.arcText(`MAX ${entry.spec.bar} BAR`, stuff,
      { ...how, size: size * 0.8, angle: -90, inside: true });
  });

  function ribbed() {                                        // three deep grooves round the tread
    const g = depth * 0.42, out = [];
    for (const f of [-1, -0.46, 0, 0.46, 1]) {
      const y = f * edge;
      if (f === -1 || f === 1) out.push([crown(y) + depth, y]);
      else if (!k.near) out.push([crown(y) + depth, y - g * 1.4, 0], [crown(y), y, 0], [crown(y) + depth, y + g * 1.4, 0]);
      else out.push([crown(y - g) + depth, y - g * 1.5, 0.3], [crown(y) + depth * 0.1, y - g * 0.7, 0], [crown(y) + depth * 0.1, y + g * 0.7, 0],
        [crown(y + g) + depth, y + g * 1.5, 0.3]);
    }
    return out;
  }

  // a block that stands on the carcass at the angle a and the place y across, leaning with the crown
  function stand(a, y, draw) {
    const lean = (thick * 0.21 * y) / (h * 0.66) ** 2, q = crown(y), out = [cos(a), lean, sin(a)];
    k.on({ at: [q * cos(a), y, q * sin(a)], out, up: [0, 1, 0] }, draw);
  }

  function shoulders() {
    const count = 2 * round((TAU * r) / max(20, r * 0.25)), long = h * 0.3, y = edge * 0.98, w = ((TAU * r) / count) * 0.56;
    if (k.near) for (let i = 0; i < count; i++) for (const way of [1, -1]) stand((TAU * (i + (way > 0 ? 0.5 : 0))) / count, way * y,
      () => k.stamp(`shoulder ${long} ${w} ${depth} ${s.tyreColour}`,
        (own) => solid(own, [[-w / 2, -long / 2], [w / 2, -long / 2], [w * 0.36, long / 2], [-w * 0.36, long / 2]],
        -3, depth * 0.8, stuff, { axis: 'z', bevel: [0, 0.5], caps: [false, true] })));
  }

  function blocks() {
    const rows = max(3, round((2 * edge) / 22)), count = round((TAU * r) / max(24, r * 0.24)), pitch = (TAU * r) / count,
      high = (2 * edge * 1.06) / rows, w = pitch * 0.66, b = high * 0.72, key = `block ${w} ${b} ${depth} ${s.tyreColour}`,
      draw = (own) => own.block([-w / 2, -b / 2, -1.5], [w / 2, b / 2, depth], { stuff: 'rubber', colour: s.tyreColour, edge: 0 },
        { bevel: own.near ? 0.5 : 0, corner: 0.5, caps: [false, true] });
    for (let row = 0; row < rows; row++) for (let i = 0; i < count; i++) {
      const y = (row - (rows - 1) / 2) * high, a = (TAU * (i + (row % 2) / 2)) / count;
      stand(a, y, () => k.stamp(key, draw));
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Cores

const boreHole = (k, bore) => circle(bore, sides(k, bore));

/** Turned from bar, the windows milled out. A set screw in the boss and four holes to bolt it to a hub */
function machinedCore(k, s, { h, bore, rim, deep, hubR }, entry, look) {
  const stuff = machined(look, s.coreColour), open = rim - hubR > 6, spoke = max(3, rim * 0.2), n = sides(k, rim),
    dark = !!s.coreColour || /scale/.test(look),
    holes = open ? openings(s.spokes, rim * 0.84, hubR * 1.04, spoke, k.fine(8, 3)) : [], web = deep * (open ? 0.42 : 0.7), wall = hubR - bore;
  solid(k, [circle(rim, n), boreHole(k, bore), ...holes], -web, web, stuff, { bevel: 0.5, corner: min(2, rim * 0.09) });
  for (const y of [-1, 1]) {
    const at = (a, b) => (y > 0 ? [a, b] : [-b, -a]), [p, q] = at(web - 0.2, deep);
    k.tube(rim, rim * 0.875, p, q, stuff, { bevel: 0.45, n });
    k.tube(hubR * 0.98, bore, p, q, stuff, { bevel: min(0.5, wall * 0.2) });
    if (open) fillet(k, hubR * 0.98, y * web, min(0.8, rim * 0.02), stuff, y);
  }
  if (!k.near) return;
  const grub = max(2, min(s.bore * 0.6, (deep - web) * 0.7));
  if (deep - web > 2.4) hole(k, grub, { at: [0, (deep + web) / 2, hubR * 0.98], out: [0, 0, 1], up: [0, 1, 0], wrap: hubR * 0.98, stuff, grub: true,
    sink: 0.2 });
  if (rim > 20 && wall > 4) for (const [x, z] of spread(4, (hubR + bore) / 2, PI / 4)) screw(k, max(2.5, s.bore * 0.2),
    { at: [x, deep, z], out: [0, 1, 0], head: 'button' });
  for (const y of [-1, 1]) ringPrint(k, y * deep, y, rim * 0.9375, rim * 0.125, `${entry.size[0]} x ${s.w} mm`, `bore ${s.bore} mm`,
    { most: 1.8, stuff: dark ? ['ink', '#a9acb2'] : ETCHED });
}

/** Moulded glass nylon, as on trolleys: a thin web with ribs on both sides, a steel sleeve in the middle, holes for bolts */
function mouldedCore(k, s, { h, bore, rim, deep, hubR }, entry) {
  const stuff = { stuff: 'nylon-glass', colour: s.coreColour ?? '#a9adb3' }, t = max(1.4, rim * 0.065), open = rim - hubR > 6,
    spoke = max(3, rim * 0.2),
    n = sides(k, rim), web = open ? max(1, deep * 0.13) : deep * 0.8, sleeve = bore + min(1.6, (hubR - bore) * 0.25), eye = max(1, s.bore * 0.12),
      lip = min(0.5, (hubR - sleeve) * 0.12),
    bolts = rim > 20 && hubR - sleeve > 2 * (eye + lip) + 1;
  const windows = open ? openings(s.spokes, rim - t * 1.9, hubR * 1.12, spoke, k.fine(6, 3)) : [];
  solid(k, [circle(rim - 0.05, k.fine(40, 20)), circle(hubR * 0.8, 20), ...windows], -web, web, stuff,
    { bevel: 0.3, corner: min(2.4, rim * 0.06), crease: 40 });
  // the rim leans a little, or it would not come out of the mould
  k.lathe([[rim, -deep], [rim, deep], [rim - t, deep], [rim - t * 1.35, web, 0], [rim - t * 1.35, -web, 0], [rim - t, -deep]],
    { ...stuff, edge: 0 }, { closed: true, bevel: 0.3, crease: 25, n });
  const pcd = (hubR + sleeve) / 2, eyes = bolts ? spread(4, pcd, PI / 4).map(([x, z]) => circle(eye, k.fine(16, 6), x, z)) : [];
  solid(k, [circle(hubR, sides(k, hubR)), circle(sleeve - 0.05, sides(k, bore)), ...eyes], -deep, deep, stuff, { bevel: lip, crease: 40 });
  k.tube(sleeve, bore, -deep - 0.25, deep + 0.25, 'zinc', { bevel: min(0.3, (sleeve - bore) * 0.3) });
  if (open) k.around(s.spokes, () => {
    const from = sqrt(hubR * hubR - (spoke * 0.19) ** 2) - 0.05, to = rim - t * 0.9, half = spoke * 0.19, high = deep * 0.8;
    // each spoke carries a rib on both sides that runs out towards the rim
    solid(k, [[from, -high], [to, -high * 0.72], [to, high * 0.72], [from, high]], -half, half, stuff,
      { axis: 'z', bevel: k.near ? 0.35 : 0, corner: 0.2 });
  });
  if (!k.near) return;
  const size = min(2.2, (hubR - sleeve) * 0.26);
  if (size > 0.7) for (const y of [-1, 1]) onFace(k, y * deep, y, () => {
    const at = { r: pcd, size, how: 'raised' }; k.arcText('PA66', stuff, at); k.arcText(`Ø${s.bore}`, stuff, { ...at, angle: -90, inside: true });
  });
  // where the pins pushed it out of the mould
  for (const [x, z] of spread(s.spokes, rim - t * 0.5, PI / s.spokes)) if (t > 2.2) k.on({ at: [x, deep, z], out: [0, 1, 0] },
    () => k.ring(t * 0.2, t * 0.26, stuff, { shade0: 0.55, shade1: 0.7 }));
}

/** Printed in one piece with its tyre: spokes that lean, so that a hit bends them, and brass inserts melted in for the bolts of a hub */
function printedCore(k, s, { bore, rim, deep, hubR }, look) {
  const stuff = look === 'tpu' ? printed(s.coreColour, k.near) : { ...printed(s.coreColour ?? '#d9d6cc', k.near),
    stuff: stuffForLook(look) === 'nylon' ? 'nylon' : 'abs' },
    open = rim - hubR > 5, width = max(2.4, rim * 0.13), out = rim * 0.9, windows = open ? swirls(k, s.spokes, out, hubR * 1.05, width) : [],
    insert = max(1.6, s.bore * 0.17), held = hubR - bore > insert * 2 + 1.6, places = held ? spread(4, (hubR + bore) / 2, PI / 4) : [];
  solid(k, [circle(rim, sides(k, rim)), boreHole(k, bore), ...windows, ...places.map(([x, z]) => circle(insert, k.fine(18, 6), x, z))], -deep, deep,
    stuff,
    { bevel: 0.4, crease: 40 });
  if (k.near) for (const [x, z] of places) {
    const m = metric(insert * 1.25);
    k.on({ at: [x, 0, z], out: [0, 1, 0] }, () => {
      k.tube(insert + 0.02, insert * 0.62, deep - insert * 2, deep - 0.12, 'brass', { bevel: 0.15, n: 18 });
      k.shade(0.5, () => k.lathe([[insert * 0.61, deep - insert * 2], [insert * 0.61, deep - 0.4]],
        { stuff: 'brass', pattern: 'thread', pitch: m.pitch }, { inside: true, bevel: 0, n: 12 }));
      k.rod(insert * 0.98, -deep + 0.4, -deep + 0.5, ['dark', '#1a1b1e'], { n: 12, bevel: 0 });
    });
  }
}

/** Windows between spokes that lean and bend, `turn` of a pitch from hub to rim */
function swirls(k, count, ro, ri, width, turn = min(0.62, count * 0.125)) {
  const step = TAU / count, n = k.fine(6, 3), m = max(k.fine(6, 2), ceil(k.fine(30, 14) / count));
  return Array.from({ length: count }, (_, i) => {
    const mid = (f) => step * (i + 0.5) + step * turn * f * f, half = (r) => step / 2 - asin(min(0.95, width / 2 / r)), out = [], at = (f, way) => {
      const r = mix(ri, ro, f); return polar(r, mid(f) + way * max(0.02, half(r)));
    };
    for (let j = 0; j <= m; j++) out.push(polar(ro, mid(1) + half(ro) * (-1 + (2 * j) / m)));
    for (let j = n - 1; j > 0; j--) out.push(at(j / n, 1));
    for (let j = m; j >= 0; j--) out.push(polar(ri, mid(0) + half(ri) * (-1 + (2 * j) / m)));
    for (let j = 1; j < n; j++) out.push(at(j / n, -1));
    const c = min(3, ro * 0.07); for (const q of [0, m, m + n, m + n + m]) out[q][2] = q === m + n || q === m + n + m ? c * 0.6 : c;
    return out;
  });
}

/** The middle of a wheel that was turned from solid: a dish on both sides, drilled out, and a sleeve with a set screw */
function turnedCore(k, s, { bore, rim, deep, hubR }, look, entry) {
  const stuff = turnedStuff(look, s.coreColour), open = rim - hubR > 6, web = open ? deep * 0.45 : deep, n = sides(k, rim),
    sleeve = bore + min(1.8, (hubR - bore) * 0.3),
    room = rim * 0.9 - hubR * 1.05, eye = min(room * 0.36, ((hubR + room / 2) * PI) / max(3, s.spokes) * 0.62),
    eyes = open ? spread(max(3, s.spokes), hubR * 1.05 + room / 2, PI / 2).map(([x, z]) => circle(eye, k.fine(28, 10), x, z)) : [];
  solid(k, [circle(rim, n), circle(sleeve - 0.05, sides(k, bore)), ...eyes], -web, web, stuff, { bevel: open ? 0.5 : 0.3, crease: 40 });
  if (open) for (const y of [-1, 1]) {
    const [p, q] = y > 0 ? [web - 0.1, deep] : [-deep, -web + 0.1];
    k.tube(rim, rim * 0.9, p, q, stuff, { bevel: 0.4, n: k.fine(56, 20) });
    k.tube(hubR, sleeve - 0.05, p, q, stuff, { bevel: 0.45, n: k.fine(40, 16) });
    fillet(k, hubR, y * web, min(1.4, room * 0.12), stuff, y);
  }
  k.tube(sleeve, bore, -deep - 0.2, deep + 0.2, METAL.test(look) ? 'bronze' : { stuff: 'steel', gloss: 0.1 }, { bevel: 0.3 });
  if (!k.near) return;
  if (open) hole(k, max(2, min(s.bore * 0.45, (deep - web) * 0.6)),
    { at: [0, (deep + web) / 2, hubR], out: [0, 0, 1], up: [0, 1, 0], wrap: hubR, stuff, grub: true, sink: 0.3 });
  const size = min(2, rim * 0.05); if (size > 0.8) for (const y of [-1, 1]) onFace(k, y * deep, y,
    () => k.arcText(`${entry.size[0]} x ${s.w}   Ø${s.bore}`, { stuff: 'ink', colour: '#75726a' }, { r: rim * 0.95, size }));
}

/** Two dishes of pressed steel, bolted back to back, with a tube welded through them, and the valve */
function pressedRim(k, s, { bore, rim, thick, deep, hubR }) {
  const steel = { stuff: 'powder', colour: s.coreColour ?? '#25272b' }, t = max(1.6, rim * 0.035), n = sides(k, rim), dish = rim * 0.86,
    tubeR = min(hubR * 0.95, bore + max(2.5, bore * 0.32)),
    count = max(3, s.spokes), ro = dish * 0.9, ri = max(hubR * 1.35, dish * 0.5), windows = openings(count, ro, ri, dish * 0.2, k.fine(6, 3)),
      ring = (ri + tubeR) / 2 + 1;
  for (const y of [-1, 1]) {
    // flange behind the bead, the well the tyre was pulled over, the turn into the disc
    const lip = rim + thick * 0.045, line = [[lip, deep * 1.02], [lip + 0.6, deep * 1.02 + t * 0.7], [lip - t * 0.8, deep * 1.02 + t * 0.9],
      [rim - t * 1.6, deep * 0.98], [dish + t * 0.2, deep * 0.62],
      [dish - t, deep * 0.24], [dish - t * 2.4, t, 0], [dish - t * 2.4, 0, 0], [rim * 0.98, 0, 0],
        [rim * 0.98, deep * 0.9, 0]].map(([a, b, c]) => [a, y * b, ...(c === undefined ? [] : [c])]);
    k.lathe(line, steel, { closed: true, n: k.fine(60, 24), bevel: min(0.5, t * 0.3), crease: 38 });
    const [a, b] = y > 0 ? [0.03, t] : [-t, -0.03];
    solid(k, [circle(dish - t * 1.2, k.fine(40, 20)), circle(tubeR - 0.2, k.fine(20, 10)), ...windows], a, b, steel,
      { bevel: y > 0 ? [0, 0.5] : [0.5, 0], corner: 3, crease: 40, caps: [y < 0, y > 0] });
    // the bead of the weld round the tube
    if (k.near) k.lathe([[tubeR, y * (t + 2.4)], [tubeR + 1.6, y * (t + 1.3)], [tubeR + 2.6, y * (t - 0.1)]],
      { stuff: 'steel-scale', colour: '#3a3c42', gloss: 0.1 }, { crease: 80, n: 40 });
  }
  // painted outside, reamed bright inside
  k.lathe([[bore, -deep, 0], [tubeR, -deep, 0.6], [tubeR, deep, 0.6], [bore, deep, 0]], steel, { n: k.fine(40, 16) });
  k.shade(0.8, () => k.lathe([[bore, deep], [bore, -deep]], 'steel', { inside: true, bevel: 0, n: k.fine(40, 16) }));
  const m = rim > 60 ? 6 : 5;
  for (const [x, z] of spread(count, max(ring, ri * 0.86), 0)) {
    screw(k, m, { at: [x, t, z], out: [0, 1, 0], head: 'hex', stuff: 'zinc' }); nut(k, m, { at: [x, -t, z], out: [0, -1, 0] });
  }
  valve();

  function valve() {                                         // through the well, leaning out so that a pump gets at it
    const a = PI / count, q = dish - t * 0.6, long = min(16, deep * 0.62), lean = [-cos(a) * 0.75, 0.66, -sin(a) * 0.75];
    k.on({ at: [q * cos(a), deep * 0.24, q * sin(a)], out: lean }, () => {
      k.lathe([[4.2, -1.5], [4.2, 0.6, 0.6], [2.8, 2, 0.8], [2.6, long * 0.5], [2.3, long * 0.52]], ['rubber', '#141415'],
        { bevel: 0.3, n: k.fine(18, 8) });
      k.rod(2.1, long * 0.4, long * 0.66, 'brass', { bevel: 0.2, n: k.fine(16, 6) });
      k.lathe([[2.75, long * 0.62], [2.75, long * 0.95], [2.1, long]],
        { stuff: 'abs', colour: '#101113', pattern: k.near ? 'knurl' : 'none', pitch: 0.8 }, { bevel: 0.3, n: k.fine(18, 8) });
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Wheels with rollers

/*
 * One roller along z round the middle of the frame: rubber with grooves, moulded on a nylon core, on a steel pin that sticks out at both ends.
 * at(f): its radius at f = -1..1 of its length
 */
function roller(k, { long, at, colour, pin, out, grooves = 3, sided = 12 }) {
  const key = `roller ${long} ${at(0)} ${at(1)} ${colour} ${pin} ${out} ${sided}`;
  k.stamp(key, (own) => {
    const half = long / 2, n = own.fine(sided, 7), line = [[at(-1), -half, min(0.5, at(1) * 0.15)]], g = min(0.7, at(0) * 0.07);
    if (own.near) for (let i = 0; i < grooves; i++) {
      const f = (2 * (i + 0.5)) / grooves - 1; line.push([at(f), f * half - g, 0], [at(f) - g * 1.2, f * half, 0], [at(f), f * half + g, 0]);
      if (i + 1 < grooves) line.push([at(f + 1 / grooves), (f + 1 / grooves) * half]);
    } else line.push([at(0), 0]);
    line.push([at(1), half, min(0.5, at(1) * 0.15)]);
    own.lathe([[at(1) * 0.55, -half, 0], ...line, [at(1) * 0.55, half, 0]], ['rubber', colour], { axis: 'z', crease: 24, n });
    for (const way of own.near ? [-1, 1] : []) own.lathe(way > 0 ? [[at(1) * 0.56, half - 0.6, 0], [at(1) * 0.56, half - 0.1, 0], [0, half - 0.1]]
      : [[0, -half + 0.1], [at(1) * 0.56, -half + 0.1, 0], [at(1) * 0.56, -half + 0.6, 0]], ['nylon', '#c9c6bc'], { axis: 'z', n: 14 });
    for (const way of own.near ? [-1, 1] : []) own.rod(pin, way > 0 ? half - 0.1 : -half - out, way > 0 ? half + out : -half + 0.1,
      { stuff: 'steel', gloss: 0.2 }, { axis: 'z', bevel: 0, n: 10, ends: [false, false] });
  });
}

/** Omni: rollers across the wheel in two rows, one behind the gaps of the other. Mecanum: rollers at 45 degrees between two plates */
export function rollerwheel(k, s, entry) {
  k.moves('spin', () => (s.angle === 90 ? omni : mecanum)(k, s, entry));
}

const TREAD = '#2a2c30';

function omni(k, s, entry) {
  const h = s.w / 2, row = s.w * 0.25, rr = min(row * 0.92, s.r * 0.17), mid = s.r - rr, count = s.rollers, half = mid * tan(PI / count) * 0.74,
    end = rr * 0.62, stuff = machined(s.core, s.coreColour),
    t = min(rr * 0.86, row * 0.8), hubR = max(s.bore, s.r * 0.34), rf = s.r - rr * 0.42, clear = half + max(0.3, s.r * 0.006),
      pin = max(0.8, rr * 0.2), m = metric(max(1.6, s.r * 0.055));
  // seen from the side a wheel of barrels is round
  const round_ = (f) => max(end, s.r - hypot(mid, f * half));
  for (const way of [-1, 1]) {
    const phase = way > 0 ? PI / count : 0, y = way * row;
    solid(k, [spider(phase), circle(hubR * 0.7, 24), ...openings(max(4, count / 2), mid - rr * 1.75, hubR * 1.18, s.r * 0.13, k.fine(6, 3), phase)],
      y - t / 2, y + t / 2, stuff,
      { bevel: min(0.5, t * 0.1), crease: 30, corner: 0 });
    for (let i = 0; i < count; i++) {
      const a = phase + (TAU * i) / count, b = a + PI / count;
      k.on({ at: [mid * cos(a), y, mid * sin(a)], out: [-sin(a), 0, cos(a)] },
        () => roller(k, { long: 2 * half, at: round_, colour: s.tyreColour ?? TREAD, pin, out: 0.8, grooves: s.r < 40 ? 2 : 3 }));
      // a screw in every fork keeps the pins in
      if (k.near) k.on({ at: [(mid - rr * 0.1) * cos(b), y + (way * t) / 2, (mid - rr * 0.1) * sin(b)], out: [0, way, 0], turn: i * 37 },
        () => k.stamp(`fork ${m.d}`, forkScrew));
    }
  }
  k.tube(hubR, s.bore / 2, -h, h, stuff, { bevel: 0.5, n: k.fine(56, 20) });
  for (const way of [-1, 1]) {
    fillet(k, hubR, way * (row + t / 2), min(1.2, (h - row - t / 2) * 0.3), stuff, way);
    const wide = hubR - s.bore / 2; if (wide > 4) for (const [x, z] of spread(4, s.bore / 2 + wide / 2, PI / 4)) screw(k,
      max(2, min(6, wide * 0.32)), { at: [x, way * h - way * 0.05, z], out: [0, way, 0], head: 'flat' });
    ringPrint(k, way * h, way, s.bore / 2 + wide / 2, wide * 0.6, `${entry.size[0]}`, `Ø${s.bore}`, { most: 2.4 });
  }
  const gap = h - row - t / 2; if (k.near && gap > 2.6) hole(k, min(gap * 0.6, s.bore * 0.4),
    { at: [0, h - gap / 2, hubR], out: [0, 0, 1], up: [0, 1, 0], wrap: hubR, stuff, grub: true });

  function forkScrew(own) {
    const q = m.d * 0.72; own.rod(q, 0, q * 0.5, 'black-oxide', { bevel: 0.15, n: 10, ends: [false, true] });
    own.on({ at: [0, 0, q * 0.5] }, () => own.flat(hex(q * 0.95), ['dark', '#0a0a0b'], { layer: 1 }));
  }

  // a disc with a pocket for every roller; what is left between two pockets is the fork that holds their pins
  function spider(phase) {
    const out = [], low = mid - end - rr * 0.12;
    for (let i = 0; i < count; i++) {
      const a = phase + (TAU * i) / count, p = (along, q, c) => [q * cos(a) - along * sin(a), q * sin(a) + along * cos(a),
        ...(c === undefined ? [] : [c])], top = sqrt(max(0, rf * rf - clear * clear));
      out.push(p(-clear, top, 0.5), p(-clear, low, 0.6), p(-clear * 0.45, mid - rr * 1.1), p(clear * 0.45, mid - rr * 1.1), p(clear, low, 0.6),
        p(clear, top, 0.5));
      if (k.near) out.push(polar(rf, a + PI / count));
    }
    return out;
  }
}

function mecanum(k, s, entry) {
  const h = s.w / 2, rr = s.r * 0.2, mid = s.r - rr, c = Math.SQRT1_2, way = s.angle < 0 ? -1 : 1, count = s.rollers, half = (s.w * 0.335) / c,
    stuff = machined(s.core, s.coreColour), t = max(1.6, s.w * 0.055),
    eye = rr * 0.4, pinEnd = h / c - eye, off = (h - t / 2), ear = atan2(off, mid), reach = hypot(mid, off), pin = rr * 0.2;
  const round_ = (f) => max(rr * 0.35, s.r - hypot(mid, f * half * c));
  for (let i = 0; i < count; i++) {
    const a = (TAU * i) / count, dir = [-sin(a) * c * way, c, cos(a) * c * way];
    k.on({ at: [mid * cos(a), 0, mid * sin(a)], out: dir }, () => {
      roller(k, { long: 2 * half, at: round_, colour: s.tyreColour ?? TREAD, pin, out: 0.5, grooves: s.r < 40 ? 3 : 4, sided: s.r < 40 ? 16 : 18 });
      for (const y of [-1, 1]) boss(y);
    });
  }
  const hubR = max(s.bore * 0.85, s.bore / 2 + 2.5), inner = hubR * 1.45, tie = max(2, s.r * 0.05), at = min(mid * 0.62, inner + tie * 1.6),
    low = mid + rr * 0.05, windows = low * 0.93 - at - tie * 1.6 > 4;
  for (const y of [-1, 1]) {
    const [a, b] = y > 0 ? [h - t, h] : [-h, -h + t];
    solid(k, [plate(y), circle(s.bore / 2, sides(k, s.bore / 2)),
      ...(windows ? openings(count / 2, low * 0.88, at + tie * 1.5, s.r * 0.13, k.fine(6, 3), PI / count) : [])], a, b, stuff,
      { bevel: 0.4, crease: 40, corner: 1.6 });
    for (const [x, z] of spread(count / 2, at, 0)) screw(k, tie, { at: [x, y * (h - 0.02), z], out: [0, y, 0], head: 'flat' });
    ringPrint(k, y * h, y, (s.bore / 2 + at - tie * 0.95) / 2, at - tie * 0.95 - s.bore / 2, `${entry.size[0]} ${way > 0 ? 'A' : 'B'}`, null,
      { most: 3 });
  }
  k.tube(hubR, s.bore / 2, -h + t - 0.1, h - t + 0.1, stuff, { bevel: 0, n: sides(k, hubR) });
  for (const [x, z] of spread(count / 2, at, 0)) k.move(x, 0, z,
    () => k.rod(tie * 0.95, -h + t, h - t, stuff, { bevel: 0, n: k.fine(20, 6), ends: [false, false] }));
  if (k.near) hole(k, min(hubR * 0.6, 6), { at: [0, 0, hubR], out: [0, 0, 1], up: [0, 1, 0], wrap: hubR, stuff, grub: true });

  // the ends of a roller sit in eyes that lean as it does, cast on the plate
  function boss(y) {
    const from = half + 0.45; if (pinEnd - from < 0.4) return;
    const [a, b] = y > 0 ? [from, pinEnd] : [-pinEnd, -from];
    const wide = eye * 1.12, c = min(0.4, eye * 0.12);
    k.lathe(y > 0 ? [[pin, a, 0], [wide, a, c], [eye, b, c], [0, b]] : [[0, a], [eye, a, c], [wide, b, c], [pin, b, 0]], stuff,
      { axis: 'z', n: k.fine(18, 7) });
    // the end of the pin, riveted over
    if (k.near) k.rod(pin * 1.02, y > 0 ? b : a - 0.3, y > 0 ? b + 0.3 : a, { stuff: 'steel', gloss: 0.2 },
      { axis: 'z', bevel: 0.12, n: 12, ends: [y < 0, y > 0] });
  }

  function plate(y) {                                        // a scalloped disc: one lobe for each eye
    const n = k.fine(12, 4), out = [], top = min(s.r * 0.975, reach + eye * 1.05), phase = ear * way * y;
    for (let i = 0; i < count * n; i++) { const a = (TAU * i) / (count * n), f = 0.5 + 0.5 * cos(count * a);
      out.push(polar(mix(low, top, 1 - (1 - f) ** 1.7), a + phase)); }
    return out;
  }
}

