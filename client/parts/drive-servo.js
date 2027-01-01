// Servos: a motor, a train of gears and a board in one box, with an arm on the splined shaft. The same numbers as core/catalog/forms/motors.js.
// The arm lies towards +X at rest. Four builds, by what the entry says of itself:
//   plastic   moulded in three parts · half     an aluminium middle to carry the heat away · full     machined all over
//   heavy     a machined block with bolts, for arms as long as a hand
import { circle, clamp, hex, slot } from './kit.js';
import { hole } from './bits.js';
import { BLACK, block, BRASS, flush, fresh, GREY, head, rims, say, teeth, WHITE } from './drive-common.js';

const { PI, acos, cos, hypot, max, min, round, sin } = Math;

function sizes(s) {
  const bottom = -s.h * 0.62, x1 = s.shaftIn;
  return { x1, x0: x1 - s.l, bottom, top: bottom + s.h, w: s.w / 2, ear: s.l * 0.14, earY: bottom + s.h * 0.72, thick: max(1.5, s.h * 0.065),
    low: bottom + s.h * 0.2, high: bottom + s.h * 0.82, y0: bottom + s.h * 1.06, y1: bottom + s.h * 1.06 + max(2, s.h * 0.1) };
}
const buildOf = (s, spec) => (!s.metal ? 'plastic' : s.w > 38 ? 'heavy' : s.w > 25 || (spec.Nm ?? 0) > 3 ? 'full' : 'half');

export function servo(k, s, entry) {
  const g = sizes(s), { spec = {} } = entry, build = buildOf(s, spec), dark = s.colour ?? '#1c1d20',
    shell = build === 'plastic' || build === 'half' ? ['abs', dark] : fresh(k, ['anodised', s.colour ?? '#25272c']),
      middle = s.metal ? 'aluminium' : ['abs', s.colour ?? '#2a2b2f'];
  box(k, s, g, { shell, middle, build }); ears(k, s, g, s.metal ? middle : shell, build); tower(k, s, g, shell, build);
  label(k, s, g, entry, build);
  k.moves('spin', () => (s.metal ? clampedHorn : mouldedHorn)(k, s, g, build));
  const pads = entry.ports?.signal?.padsAt; if (pads) cable(k, s, g, pads);
}

/** The three parts of the box, one over the other, with the line between them, and what is cut into the middle one */
function box(k, s, g, { shell, middle, build }) {
  const { x0, x1, w } = g, corner = k.near ? clamp(s.w * 0.08, 0.8, 3) : 0, soft = build === 'plastic' ? 0.35 : 0.3,
    gap = clamp(s.w * 0.008, 0.08, 0.2),
    part = (a, b, stuff, bevel, inset = 0) => k.block([x0 + inset, a, -w + inset], [x1 - inset, b, w - inset], stuff,
      { axis: 'y', corner, bevel });
  part(g.bottom, g.low - gap, shell, soft); part(g.high + gap, g.top, shell, soft);
  part(g.low - gap - 0.4, g.low + gap + 0.4, ['dark', '#060607'], 0, 0.35);
  part(g.high - gap - 0.4, g.high + gap + 0.4, ['dark', '#060607'], 0, 0.35);
  if (!s.metal) part(g.low + gap, g.high - gap, middle, 0.12);
  else cooled(k, s, g, middle, build, gap, corner);
  screws(k, s, g, build);
}

/** An aluminium middle: ribs along it, across it, or a plain block with pockets, as the makers have it */
function cooled(k, s, g, stuff, build, gap, corner) {
  const { x0, x1, w, low, high } = g, a = low + gap, b = high - gap, deep = clamp(s.w * 0.045, 0.7, 2), long = s.l, f = k.fine(0.2, 0),
    rim = clamp(s.w * 0.07, 1.2, 3.4);
  const shelf = g.earY - g.thick - clamp(s.h * 0.02, 0.4, 1);
  // solid above, where the ears are; below that the sides lie deeper between two posts
  k.block([x0, shelf, -w], [x1, b, w], stuff, { axis: 'y', corner, bevel: f });
  k.block([x0, a, -w], [x1, a + rim, w], stuff, { axis: 'y', corner, bevel: f });
  const y0 = a + rim, y1 = shelf, high_ = y1 - y0;
  k.shade(0.85, () => k.block([x0 + deep, y0 - 0.1, -w + deep], [x1 - deep, y1 + 0.1, w - deep], stuff, { axis: 'y', bevel: 0 }));
  const bar = (p, q) => k.block(p, q, stuff, { bevel: f });
  if (build === 'half') {                                     // two or three ribs right round it
    const n = 3, pitch = high_ / (n + 0.5);
    for (let i = 0; i < n; i++) { const y = y0 + pitch * (i + 0.5);
      k.block([x0, y, -w], [x1, y + pitch * 0.5, w], stuff, { axis: 'y', corner, bevel: f }); }
  } else if (build === 'full') {                              // upright ribs, closer together towards the motor; a plain field for the figures
    const n = k.near ? 7 : 4, field = long * 0.42, pitch = field / n;
    for (const side of [1, -1]) {
      const [z0, z1] = side > 0 ? [w - deep - 0.2, w] : [-w, -w + deep + 0.2];
      for (let i = 0; i < n; i++) bar([x0 + 0.6 + i * pitch, y0 - 0.1, z0], [x0 + 0.6 + (i + 0.52) * pitch, y1 + 0.1, z1]);
      bar([x0 + field + 1, y0 - 0.1, z0], [x1 - 0.3, y1 + 0.1, z1]);
    }
    for (const [p, q] of [[x0, x0 + deep + 0.2], [x1 - deep - 0.2, x1]]) for (let i = 0; i < 4; i++) { const step = (2 * w - 2) / 4,
      z = -w + 1.4 + i * step; bar([p, y0 - 0.1, z], [q, y1 + 0.1, z + step * 0.5]); }
  } else {                                                     // a frame, and long ribs in it with room for a plate
    for (const x of [x0, x1 - rim * 2.4]) k.block([x, y0 - 0.1, -w], [x + rim * 2.4, y1 + 0.1, w], stuff, { axis: 'y', corner, bevel: f });
    const n = k.near ? 5 : 3, pitch = high_ / (n + 0.4); for (const side of [1, -1]) for (let i = 0; i < n; i++) {
      const y = y0 + pitch * (i + 0.45), [z0, z1] = side > 0 ? [w - deep - 0.2, w - 0.35] : [-w + 0.35, -w + deep + 0.2];
      bar([x0 + rim * 3, y, z0], [x1 - rim * 3, y + pitch * 0.46, z1]);
    }
  }
}

/** The long screws that hold it together: their heads below, and on a machined one above as well */
function screws(k, s, g, build) {
  const d = clamp(s.w * 0.1, 1.4, 5), in_ = max(d * 1.15, s.w * 0.13), at = [];
  for (const x of [g.x0 + in_, g.x1 - in_]) for (const z of [-g.w + in_, g.w - in_]) at.push([x, z]);
  for (const [x, z] of at) flush(k, d,
    { at: [x, g.bottom, z], out: [0, -1, 0], slot: s.metal ? 'hex' : 'cross', stuff: s.metal ? 'black-oxide' : 'zinc' });
  if (build === 'plastic') return;
  const clear = s.w * 0.36 + d * 1.1, up = at.filter(([x, z]) => hypot(x, z) > clear);
  for (const [x, z] of up) { if (build === 'heavy') head(k, d * 0.8, { at: [x, g.top - 0.1, z], out: [0, 1, 0], kind: 'button' });
    else flush(k, d, { at: [x, g.top, z], out: [0, 1, 0], stuff: 'black-oxide' }); }
}

/**
 * The ears it hangs by: two holes in each, open to the end so that one can slide it in over screws that are already there. A rib below keeps
 * them from breaking off
 */
function ears(k, s, g, stuff, build) {
  const wide = s.w * 0.95 / 2, r = s.w * 0.11, z = s.w * 0.25, soft = build === 'plastic' ? 0.25 : 0.3, n = k.fine(16, 6),
    closed = build === 'heavy';
  for (const [edge, way] of [[g.x0, -1], [g.x1, 1]]) {
    const end = edge + way * g.ear, at = edge + way * g.ear * 0.55, c = min(1.6, s.w * 0.07), slit = r * 0.62,
      line = [[edge - way, -wide], [end, -wide, k.near ? c : 0]];
    if (closed || !k.near) line.push([end, wide, k.near ? c : 0]);
    else for (const q of [-z, z]) {
      const a = Math.asin(slit / r); line.push([end, q - slit]);
      for (let i = 0; i <= n; i++) { const t = -a - ((2 * PI - 2 * a) * i) / n; line.push([at + way * r * cos(t), q + r * sin(t)]);
        } line.push([end, q + slit]);
    }
    if (!closed && k.near) line.push([end, wide, c]); line.push([edge - way, wide]);
    const holes = closed || !k.near ? [-z, z].map((q) => circle(r, n, at, q)) : [];
    k.prism([line, ...holes], g.earY - g.thick, g.earY, stuff, { bevel: soft, crease: 34 });
    const rib = g.ear * 0.62, tall = min(g.ear * 0.8, s.h * 0.12), t = clamp(s.w * 0.06, 0.8, 3);
    k.prism([[edge - way * 0.3, g.earY - g.thick + 0.1], [edge + way * rib, g.earY - g.thick + 0.1],
      [edge - way * 0.3, g.earY - g.thick - tall]], -t / 2, t / 2, stuff, { axis: 'z', bevel: k.fine(0.15, 0) });
  }
}

/** Where the shaft comes out: a round step, a bearing one can just see, and on the smallest a second round for the gear beside it */
function tower(k, s, g, shell, build) {
  const r = s.w * 0.36, up = g.top + s.h * 0.05, f = k.near ? 0.3 : 0, stuff = build === 'heavy' ? 'aluminium' : shell, hub = s.spline * 0.85;
  if (s.w < 15) k.lathe([[r * 0.55, g.top - 0.3, 0], [r * 0.55, up, f], [0, up, 0]], shell, { bevel: 0, u: -r * 1.05, n: k.fine(28, 10) });
  k.lathe([[r + 0.4, g.top - 0.05, 0], [r, g.top + 0.35, 0], [r, up, f], [hub * 1.12, up, 0], [hub * 1.12, up - s.h * 0.02, 0],
    [0, up - s.h * 0.02, 0]], stuff, { bevel: 0, n: k.fine(40, 14) });
  if (k.near) k.on({ at: [0, up, 0], out: [0, 1, 0] },
    () => k.ring(hub * 1.02, hub * 1.12, 'steel', { layer: 0, lift: -s.h * 0.02 + 0.03, n: 32 }));
  k.moves('spin', () => k.prism(teeth(k.fine(23, 8), s.spline / 2, s.spline * 0.44, false), g.top - 0.2, g.y0 + 0.3, s.metal ? 'steel' : BRASS,
    { bevel: 0, crease: 20, caps: [false, false] }));
}

/** The outline of an arm: a round of radius ri at the shaft, a smaller one of ro at its end, and the lines that touch both. It ends at x = end */
function armLine(k, ri, ro, end) {
  const far = end - ro, lean = acos(clamp((ri - ro) / far, -1, 1)), a = k.fine(20, 8), b = k.fine(12, 5), out = [];
  for (let i = 0; i <= a; i++) { const t = lean + ((2 * PI - 2 * lean) * i) / a; out.push([ri * cos(t), ri * sin(t)]); }
  for (let i = 0; i <= b; i++) { const t = -lean + (2 * lean * i) / b; out.push([far + ro * cos(t), ro * sin(t)]); }
  return out;
}
const armAt = (s) => [0.55, 0.78, 1].map((f) => [s.horn * f, 0]),
  armHoles = (k, s) => armAt(s).map(([x, z]) => circle(max(0.6, s.spline * 0.16), k.fine(16, 6), x, z));

/** The white arm out of the bag: thin, with a rim round it */
function mouldedHorn(k, s, { y0, y1 }) {
  const ri = s.spline * 0.85, ro = s.spline * 0.55, stuff = 'nylon', end = s.horn + ro * 0.8, rim = max(0.5, s.spline * 0.13),
    holes = armHoles(k, s), step = (y1 - y0) * 0.3, line = armLine(k, ri, ro, end);
  if (!k.near) { k.prism([line, ...holes], y0, y1, stuff, { bevel: 0 }); }
  else {
    k.prism([line, ...holes], y0, y1 - step, stuff, { bevel: [0.15, 0], crease: 30 });
    k.prism([line, armLine(k, ri - rim, ro - rim, end - rim)], y1 - step - 0.05, y1, stuff, { bevel: 0.12, crease: 30, caps: [false, true] });
    k.lathe([[s.spline * 0.62, y1 - step - 0.05, 0], [s.spline * 0.62, y1, 0.15], [s.spline * 0.36, y1, 0]], stuff, { bevel: 0, n: 28 });
    rims(k, armAt(s), max(0.6, s.spline * 0.16) * 2, y1 - step, stuff);
  }
  centreScrew(k, s, y1, 'cross', 'zinc');
}

/** The machined arm: slit at the back and pulled tight on the splines by a screw across it, tapped holes along it */
function clampedHorn(k, s, { y0, y1 }, build) {
  const ri = s.spline * 0.85, ro = s.spline * 0.55, stuff = fresh(k, ['anodised', s.capColour ?? '#a6262a']), end = s.horn + ro * 0.8,
    holes = armHoles(k, s), soft = k.fine(min(0.4, s.spline * 0.05), 0), high = y1 - y0;
  if (build === 'heavy' && k.near) holes.push(slot(s.horn * 0.2, s.spline * 0.3, s.horn * 0.31, 0, 0, 7));
  k.prism([armLine(k, ri, ro, end), ...holes], y0, y1, stuff, { bevel: [soft * 0.6, soft], crease: 30, face: 'milled' });
  if (k.near) {
    const cut = max(0.35, s.spline * 0.07);
    k.block([-ri - 0.03, y0 - 0.02, -cut / 2], [-s.spline * 0.42, y1 + 0.02, cut / 2], ['dark', '#070708'], { bevel: 0 });
    hole(k, min(high * 0.62, s.spline * 0.42),
      { at: [-ri * 0.68, (y0 + y1) / 2, Math.sqrt(ri * ri - (ri * 0.68) ** 2)], out: [-0.68, 0, 0.73], up: [0, 1, 0], wrap: ri, grub: true,
      stuff });
    rims(k, armAt(s), max(0.6, s.spline * 0.16) * 2, y1, 'aluminium');
  }
  centreScrew(k, s, y1, 'hex', 'black-oxide');
}

function centreScrew(k, s, y, key, stuff) {
  const r = s.spline * 0.36, high = s.spline * 0.18;
  k.lathe([[r, y - 0.05, 0], [r, y + high * 0.45, 0], [r * 0.8, y + high * 0.85, 0], [r * 0.55, y + high, 0], [0, y + high, 0]], stuff,
    { bevel: 0, crease: 55, n: k.fine(22, 8) });
  if (k.near) k.on({ at: [0, y + high, 0], out: [0, 1, 0], turn: 25 }, () => {
    if (key === 'hex') { k.flat(hex(r * 0.86), ['dark', '#3a3b3f'], { layer: 1 }); k.flat(hex(r * 0.76), ['dark', '#070708'], { layer: 2 }); }
    else for (const t of [0, 90]) k.panel(0, 0, t ? r * 0.26 : r * 1.05, t ? r * 1.05 : r * 0.26, ['dark', '#0b0b0c'], { layer: 2 });
  });
}

/** Three wires side by side in a grommet, and the small plug they end in */
function cable(k, s, g, pads) {
  const [x, y] = pads[1], od = s.lead * 0.96, room = g.x0 - x, plug = min(room * 0.55, max(3, s.lead * 3.4)), half = s.lead * 1.62,
    wall = s.lead * 0.72;
  k.block([g.x0 - room * 0.16, y - od * 0.95, -half], [g.x0 + 0.5, y + od * 0.95, half], ['rubber', '#141416'], { bevel: k.fine(0.3, 0) });
  pads.forEach(([, , z], i) => k.pipe([[g.x0 - room * 0.1, y, z], [x + plug * 0.8, y, z]], od / 2,
    ['silicone', ['#17181a', '#b3161b', '#e6e2d6'][i]], { sides: k.fine(10, 5), ends: ['none', 'none'] }));
  k.block([x, y - wall, -half], [x + plug, y + wall, half], ['nylon-glass', '#1a1b1d'], { bevel: k.fine(0.15, 0) });
  if (k.near) k.on({ at: [x, y, 0], out: [-1, 0, 0], up: [0, 1, 0] },
    () => { for (const [, , z] of pads) { k.panel(z, 0, s.lead * 0.62, s.lead * 0.62, ['dark', '#050506'], { layer: 1 });
    k.panel(z, 0, s.lead * 0.3, s.lead * 0.3, 'gold', { layer: 2 }); } });
}

/** What it says of itself: a sticker on plastic, engraved or printed on metal */
function label(k, s, g, { name = '', spec = {} }, build) {
  // the catalogue sells it as '25 kg servo': then that is what stands on it
  const force = (spec.Nm ?? 0) * 10.2, kg = `${/^(\d+) kg/.exec(name)?.[1] ?? (force < 10 ? say(force) : round(force))} kg cm`,
    volts = `${say(spec.volts ?? 0)} V`, speed = `${say(60 / (spec.degPerSec || 60))} s / 60°`,
    side = (at, draw) => { for (const way of [1, -1]) k.on({ at: [at(way), 0, way * g.w], out: [0, 0, way], up: [0, 1, 0] }, () => draw(way)); },
      mid = (g.x0 + g.x1) / 2;
  if (s.w < 15) {                                              // the small ones wear a band of film round the whole middle
    const h = (g.earY - g.thick - g.low) * 0.74, y = g.low + h * 0.62, wide = s.l - 2.4; side(() => mid, () => k.on({ at: [0, y, 0] }, () => {
      k.panel(0, 0, wide, h, ['film', '#23418c'], { layer: 1 }); k.panel(0, -h * 0.4, wide, h * 0.05, ['film', '#d9d6cb'], { layer: 2 });
      block(k, [[kg, h * 0.27, true], [`${volts}   ${speed}`, h * 0.15]], WHITE, { y: h * 0.06, w: wide * 0.84 });
    }));
    return;
  }
  if (build === 'plastic') {
    const h = (g.earY - g.thick - g.low) * 0.8, w = s.l * 0.76, y = (g.low + g.earY - g.thick) / 2;
    side(() => mid, () => k.on({ at: [0, y, 0] }, () => {
      k.panel(0, 0, w, h, ['film', '#d9d6cb'], { layer: 1, round: min(1, h * 0.06) });
      k.panel(0, h * 0.4, w, h * 0.2, ['film', '#b5391f'], { layer: 2 });
      block(k, [[kg, h * 0.25, true], [`${volts}   ${speed}`, h * 0.14]], BLACK, { y: -h * 0.1, w: w * 0.86 });
    }));
    return;
  }
  if (build === 'half') {                                      // on the lid, over the ribs
    const h = (g.high - g.earY) * 1.0, y = (g.high + g.earY) / 2;
    side(() => mid, () => { k.text(kg, BLACK, { x: -s.l * 0.42, y, size: h * 0.5, bold: true, align: 'left', fit: s.l * 0.4 });
      k.text(`${volts}  ${speed}`, BLACK, { x: s.l * 0.42, y, size: h * 0.34, align: 'right', fit: s.l * 0.42 }); });
    return;
  }
  if (build === 'full') {
    const a = g.x0 + s.l * 0.42 + 1, x = (a + g.x1 - 0.3) / 2, w = g.x1 - a, y = (g.low + g.earY - g.thick) / 2, h = g.earY - g.thick - g.low;
    side(() => x, () => k.on({ at: [0, y + h * 0.02, 0] },
      () => block(k, [[kg, h * 0.2, true], [volts, h * 0.13], [speed, h * 0.13]], BLACK, { w: w * 0.84 })));
    return;
  }
  const w = s.l * 0.42, h = (g.earY - g.low) * 0.5, y = (g.low + g.earY - g.thick) / 2 + 0.6;
  side(() => mid, () => k.on({ at: [0, y, 0] }, () => {
    k.block([-w / 2, -h / 2, -0.35], [w / 2, h / 2, 0.15], ['anodised', '#1e2024'], { bevel: k.fine(0.3, 0), corner: k.fine(1.2, 0) });
    k.on({ at: [0, 0, 0.15] }, () => { block(k, [[kg, h * 0.26, true], [`${volts}   ${speed}`, h * 0.14]], GREY, { w: w * 0.8 });
      if (k.near) for (const x of [-1, 1]) flush(k, 1.6, { at: [x * w * 0.44, 0, 0], out: [0, 0, 1] }); });
  }));
}
