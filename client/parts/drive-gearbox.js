// Gearmotors: planetary boxes with a motor behind them, and spur boxes with the shaft beside the motor. The same numbers as
// core/catalog/forms/motors.js.
//   planetary   a turned ring with the planets in it. Small ones are pressed and pinned, larger ones held by long bolts that lie in grooves, the
//               largest have a machined nose with a seal. One out of a cordless drill (shape.look 'steel-scale') keeps what the drill left on it
//   spurbox     by size: the open brass gears of a 12 mm one, the tin drum of a robot kit, the cast housing of a wheelchair drive
import { circle, clamp, mix, slot, spread } from './kit.js';
import { hole, rivet, screw } from './bits.js';
import { BLACK, block, BRASS, flush, head, lengthwise, onCan, outputShaft, phaseLeads, printOn, race, rims, say, sides, sticker, tab, teeth,
  WHITE } from './drive-common.js';
import { bare, body } from './drive-outrunner.js';
import { housing, tailCap } from './drive-inrunner.js';
import { canMotor } from './drive-brushed.js';

const { PI, cos, max, min, round, sin, sqrt } = Math;
const stagesOf = (ratio) => (ratio < 7.5 ? 1 : ratio < 60 ? 2 : 3);

export function gearmotor(k, s, entry) {
  const g = { back: -(s.lg + s.lm) / 2, front: (s.lg + s.lm) / 2, mid: (s.lm - s.lg) / 2, R: s.d / 2, spec: entry.spec ?? {} };
  g.plate = max(2, s.lg * 0.16);
  const look = s.look === 'steel-scale' ? 'drill' : s.d < 25 ? 'pinned' : s.d < 34 ? 'black' : s.d < 40 ? 'bolted' : s.d < 60 ? 'splined' : 'heavy';
  BOXES[look](k, s, g); nose(k, s, g, look); ratioPrint(k, s, g, look);
  const pads = entry.ports?.leads?.padsAt;
  if (!s.brushless) {
    canMotor(k, { dm: s.dm, back: g.back, front: g.mid, metalEnd: s.dm > 40, shaft: max(2, s.dm * 0.11), tabs: pads,
      lines: [`${s.dm} mm`, `${say(g.spec.volts ?? 0, 3)} V`, `${say(g.spec.kv ?? 0)} rpm/V`,
      `${say(g.spec.maxA ?? 0)} A max`] });
  } else if ((g.spec.poles ?? 14) > 6) outside(k, s, g, pads); else closed(k, s, g, pads);
}

// ---------------------------------------------------------------------------------------------------------------
// Boxes. Everything between the motor (g.mid) and the plate in front (g.front - g.plate)

/** Joints between the rings of a box: dark lines right round */
const joints = (k, R, list, n, wide = 0.22) => { for (const y of list) k.lathe([[R + 0.012, y - wide / 2], [R + 0.012, y + wide / 2]],
  ['dark', '#0a0a0b'], { bevel: 0, crease: 5, n }); };

const BOXES = {
  // a steel tube with the teeth broached inside, plates pinned into both ends
  pinned(k, s, { R, mid, front, plate, spec }) {
    const n = sides(k, R), r = R * 0.985, a = mid + plate * 0.8, b = front - plate, stages = stagesOf(spec.ratio ?? 20);
    k.lathe([[R * 0.9, mid, 0], [R, mid + 0.3, 0], [R, a, 0], [r, a + 0.1, 0], [r, b, 0]], 'steel-turned', { bevel: 0, n });
    joints(k, r, Array.from({ length: stages }, (_, i) => mix(a, b, i / stages)), n);
    if (k.near) for (const y of [a - plate * 0.4, b - 0.9]) for (const t of [30, 150, 270]) onCan(k, r, y, t,
      () => k.ring(0, 0.5, 'spring-steel', { layer: 1, lean1: 0.5, shade1: 0.6, n: 12 }));
  },
  // blackened, with a wide groove between two bands of knurling to hold it by
  black(k, s, { R, mid, front, plate, spec }) {
    const n = sides(k, R), a = mid + plate * 0.8, b = front - plate, long = b - a, r = R * 0.965;
    adapter(k, s, R, mid, a, n);
    k.lathe([[R - 0.4, a, 0], [R, a + 0.4, 0], [R, a + long * 0.3, 0], [r, a + long * 0.34, 0], [r, a + long * 0.66, 0], [R, a + long * 0.7, 0],
      [R, b - 0.4, 0], [R - 0.4, b, 0]], 'black-oxide', { bevel: 0, n });
    for (const [y0, y1] of [[a + 0.7, a + long * 0.28], [a + long * 0.72, b - 0.7]]) k.lathe([[R + 0.02, y0], [R + 0.02, y1]],
      { stuff: 'black-oxide', pattern: 'knurl', pitch: 0.9 }, { bevel: 0, crease: 5, n });
    if (stagesOf(spec.ratio ?? 20) > 1) joints(k, r, [a + long * 0.5], n);
  },
  // four long bolts from the back plate to the front, lying in grooves of the ring
  bolted(k, s, { R, mid, front, plate, spec }) {
    const a = mid + plate * 0.8, b = front - plate, r = R * 0.985, w = R * 0.1, line = []; adapter(k, s, R, mid, a, sides(k, R));
    for (let i = 0; i < 4; i++) {
      const c = 45 + i * 90, half = (w * 1.12 / r) * (180 / PI), put = (q, t) => line.push([q * cos((t * PI) / 180), q * sin((t * PI) / 180)]);
      for (let j = 0; j <= k.fine(5, 2); j++) { const t = PI * (j / k.fine(5, 2)), m = [r * 1.0, 0];
        line.push(turnBy([m[0] - w * 1.15 * sin(t), -w * 1.15 * cos(t)], c)); }
      const steps = k.fine(11, 4); for (let j = 1; j < steps; j++) put(r, mix(c + half, c + 90 - half, j / steps));
    }
    const half = (a + b) / 2, cut = stagesOf(spec.ratio ?? 20) > 1 ? 0.14 : 0;      // one ring for each stage, and what one sees of the joint
    for (const [y0, y1] of [[a, half - cut], [half + cut, b]]) k.prism(line, y0, y1, 'zinc',
      { bevel: 0, crease: 30, grain: 'around', caps: [k.near, k.near] });
    if (cut) k.rod(r * 0.97, half - cut, half + cut, ['dark', '#0a0a0b'], { bevel: 0, ends: [false, false], n: k.fine(40, 16) });
    for (const [x, z] of spread(4, r - w * 0.12, PI / 4)) k.rod(w * 0.82, a, b, 'steel',
      { u: x, v: z, bevel: 0, ends: [false, false], n: k.fine(14, 6) });
  },
  // milled ribs right round a steel body
  splined(k, s, { R, mid, front, plate, spec }) {
    const a = mid + plate * 0.8, b = front - plate, long = b - a, n = sides(k, R), r = R * 0.985, low = R * 0.925, ribs = 20;
    adapter(k, s, max(R, s.dm * 0.48), mid, a, n);
    const c0 = a + long * 0.2, c1 = b - long * 0.2;
    k.lathe([[r - 0.4, a, 0], [r, a + 0.4, 0], [r, c0, 0], [low, c0 + 0.6, 0]], 'steel-turned', { bevel: 0, n });
    k.lathe([[low, c1 - 0.6, 0], [r, c1, 0], [r, b - 0.4, 0], [r - 0.4, b, 0]], 'steel-turned', { bevel: 0, n });
    k.prism(teeth(ribs, r, low, false), c0, c1, 'steel',
      { bevel: k.fine(0.5, 0), corner: k.fine(0.3, 0), grain: 'along', caps: [k.near, k.near], crease: 25 });
    joints(k, r, stagesOf(spec.ratio ?? 20) > 1 ? [a + long * 0.1, b - long * 0.1] : [a + long * 0.1], n);
  },
  /*
   * The business end of a cordless drill: a zinc casting in front, the ring gear with its lugs, a black selector ring for two speeds, and the stump
   * of the shell where somebody went round it with a hacksaw
   */
  drill(k, s, { R, mid, front, plate }) {
    const b = front - plate, long = b - mid, n = sides(k, R), y = (t) => mid + long * t, r = R * 0.97, f = k.near ? 0.3 : 0;
    k.lathe([[R - 0.3, y(0.62), 0], [R, y(0.62) + 0.4, 0], [R, b, 0]], 'aluminium-cast', { bevel: 0, n });
    k.lathe([[r, y(0.26), 0], [r, y(0.62), 0]], 'steel-scale', { bevel: 0, n });
    for (const t of [30, 90, 150, 210, 270, 330]) onCan(k, r, y(0.53), t,
      () => k.block([-R * 0.13, -long * 0.09, -1], [R * 0.13, long * 0.09, R - r - 0.05], 'steel-scale', { bevel: k.fine(0.4, 0) }));
    // the selector: a ring with a finger notch and its two numbers
    k.lathe([[r - 0.6, y(0.28), 0], [R, y(0.3), f], [R, y(0.42), f], [r - 0.6, y(0.44), 0]], ['nylon-glass', '#1a1b1d'], { bevel: 0, n });
    if (k.near) for (const a of [80, 260]) onCan(k, R, y(0.36), a,
      () => { k.text('1', WHITE, { x: -R * 0.16, size: long * 0.07, bold: true, wrap: R });
      k.text('2', WHITE, { x: R * 0.16, size: long * 0.07, bold: true, wrap: R });
      k.sign('arrow', WHITE, { size: long * 0.08, wrap: R }); });
    k.lathe([[R * 0.3, mid + 0.4], [R * 0.9, mid + 0.4], [R * 0.9, y(0.3)]], ['nylon-glass', '#1a1b1d'], { bevel: 0, n });
    // the stump of the shell. The saw came round from three sides, and the cuts never quite met
    const shell = ['abs', s.colour ?? '#56636b'], count = k.fine(48, 16);
    k.lathe([[max(R * 0.93, s.dm / 2), mid - 0.2, 0], [R, mid + 0.4, f], [R, y(0.16), 0]], shell, { bevel: 0, n: count });
    for (const [from, to, high] of [[8, 128, 0.215], [128, 262, 0.19], [262, 368, 0.232]])
      k.lathe([[R - 2.2, y(0.16)], [R, y(0.16)], [R, y(high)], [R - 2.2, y(high) + 0.2]], shell, { closed: true, from, to, n: count, bevel: 0 });
    if (k.near) for (const a of [25, 205]) onCan(k, R, y(0.08), a,
      () => head(k, 2.9, { at: [0, 0, -0.9], out: [0, 0, 1], kind: 'pan', stuff: 'zinc-yellow' }));
  },
  // a thick blackened body between two machined aluminium ends
  heavy(k, s, { R, mid, front, plate, spec }) {
    const a = mid + plate * 0.8, b = front - plate, long = b - a, n = sides(k, R), r = R * 0.965; adapter(k, s, R, mid, a, n, true);
    k.lathe([[r - 0.8, a, 0], [r, a + 0.8, 0], [r, b - 0.8, 0], [r - 0.8, b, 0]], 'black-oxide', { bevel: 0, n });
    const stages = stagesOf(spec.ratio ?? 12); joints(k, r, Array.from({ length: stages - 1 }, (_, i) => mix(a, b, (i + 1) / stages)), n, 0.4);
    for (const y of [a + long * 0.08, b - long * 0.08]) k.lathe([[r + 0.02, y - 0.4], [r + 0.02, y + 0.4]], 'steel', { bevel: 0, crease: 5, n });
    // where the grease goes in
    if (k.near) onCan(k, r, a + long * 0.27, 40, () => hole(k, 5, { grub: true, wrap: r, up: [0, 1, 0], stuff: 'steel' }));
  },
};
const turnBy = ([x, y], degrees) => { const a = (degrees * PI) / 180, c = cos(a), s = sin(a); return [x * c - y * s, x * s + y * c]; };

/** The plate the motor is screwed to */
function adapter(k, s, R, mid, to, n, bolts = false) {
  const stuff = s.colour ? ['anodised', s.colour] : 'aluminium', rm = max(R, s.dm * 0.48);
  k.lathe([[s.dm * 0.3, mid, 0], [rm - 0.5, mid, 0], [rm, mid + 0.5, 0], [rm, to - 0.4, 0], [rm - 0.4, to, 0], [R * 0.8, to, 0]], stuff,
    { bevel: 0, n });
  if (k.near) for (const t of bolts ? [45, 135, 225, 315] : [90, 210, 330]) onCan(k, rm, (mid + to) / 2, t,
    () => { const d = min((to - mid) * 0.42, 5); if (d > 1) hole(k, d, { grub: true, wrap: rm, up: [0, 1, 0], sink: d * 0.08 }); });
}

/** The front: four tapped holes to hang it by, its own screws sunk between them, the bearing in a raised seat, the shaft */
function nose(k, s, { R, front, plate }, look) {
  const stuff = look === 'drill' ? 'aluminium-cast' : look === 'pinned' ? 'zinc' : s.colour ? ['anodised', s.colour] : 'aluminium',
    n = sides(k, R), c = min(1.4, R * 0.045), f = k.near ? 0.15 : 0, y0 = front - plate, big = look === 'heavy',
    holes = spread(4, s.pcd / 2), boss = max(s.shaft * 0.95, R * 0.42), high = max(1.2, R * 0.12), deep = max(2, s.thread);
  k.lathe([[R - 0.35, y0 - 0.1, 0], [R, y0 + 0.25, 0], [R, front - c, f], [R - c, front, 0]], stuff, { bevel: 0, n });
  joints(k, R - 0.2, [y0], n, 0.35);
  k.prism([circle(R - c, n), ...holes.map(([x, z]) => circle(s.thread * 0.47, k.fine(16, 6), x, z))], front - deep, front, stuff,
    { bevel: 0, caps: [false, true], face: look === 'drill' ? 'auto' : 'turned' });
  k.shade(0.3, () => { for (const [x, z] of holes) k.rod(s.thread * 0.5, front - deep - 0.1, front - deep, 'dark',
    { u: x, v: z, bevel: 0, n: 8 }); });
  rims(k, holes, s.thread * 0.94, front, stuff);
  const own = big ? spread(8, R * 0.9, PI / 8) : spread(4, s.pcd / 2, PI / 4), size = big ? min(R * 0.09, 3.4) : clamp(s.thread * 0.72, 1.4, 5);
  for (const [x, z] of own) flush(k, size,
    { at: [x, front, z], out: [0, 1, 0], slot: look === 'pinned' || look === 'drill' ? 'cross' : 'hex',
    stuff: look === 'drill' ? 'zinc-yellow' : 'black-oxide' });
  k.lathe([[min(boss * 1.12, s.pcd / 2 - s.thread * 0.62), front - 0.02, 0], [boss, front + high * 0.25, 0],
    [boss, front + high, k.near ? min(0.4, high * 0.25) : 0], [boss * 0.84, front + high, 0], [boss * 0.84, front + high * 0.4, 0]], stuff,
    { bevel: 0, n: k.fine(40, 14) });
  race(k, { r: s.shaft / 2, R: boss * 0.85, y: front + high * 0.7, seal: big ? '#141416' : s.d > 30 ? '#5a2a1c' : null });
  outputShaft(k, { d: s.shaft, start: front - 0.5, front: front + high, out: s.out - high });
}

function ratioPrint(k, s, { R, mid, front, plate, spec }, look) {
  const a = mid + plate * 0.8, b = front - plate, long = b - a, ratio = `${say(spec.ratio ?? 0)}:1`, volts = `${say(spec.volts ?? 0, 3)} V`,
    rpm = `${round((spec.rpmV ?? 0) * (spec.volts ?? 0))} rpm`,
    dark = look === 'black' || look === 'heavy', ink = dark ? ['ink', '#b9bbc0'] : BLACK,
      two = (draw) => { for (const t of [90, 270]) draw(t); };
  if (look === 'drill') return;                                // the drill had its figures on the shell
  if (look === 'black') { two((t) => printOn(k, R * 0.965, a + long * 0.5, t,
    () => { const h = long * 0.1; block(k, [[ratio, h, true], [`${volts}  ${rpm}`, h * 0.66]], ink, { w: R, wrap: R * 0.965 }); })); return; }
  if (look === 'splined') {                                    // a flat label over the ribs
    two((t) => printOn(k, R * 0.985, (a + b) / 2, t,
      () => { const w = R * 1.05, h = long * 0.42; sticker(k, 0, 0, w, h, ['film', '#dedcd4'], { wrap: R * 0.985, layer: 2 });
      sticker(k, 0, h * 0.42, w, h * 0.16, ['film', '#1f4c8f'], { wrap: R * 0.985, layer: 3 });
      block(k, [[ratio, h * 0.24, true], [`${volts}  ${rpm}`, h * 0.12], [`${say(spec.peakNm ?? 0)} Nm`, h * 0.12]], BLACK,
        { y: -h * 0.1, w: w * 0.86, wrap: R * 0.985 }); }));
    return;
  }
  if (look === 'heavy') { two((t) => { const r = R * 0.965;
    lengthwise(k, r, { y: (a + b) / 2 + long * 0.03, long: long * 0.86, size: ratio, kv: rpm, more: `${volts}  ${say(spec.maxA ?? 0)} A max`,
    iron: `${say(spec.peakNm ?? 0)} Nm  shaft ${s.shaft} mm`, ink, angle: t, sides: [0], big: long * 0.13 }); }); return; }
  two((t) => printOn(k, R * 0.985, a + long * (look === 'bolted' ? 0.73 : 0.5), t,
    () => { const h = min(long * 0.17, R * 0.26);
    block(k, [[ratio, h, true], [volts, h * 0.62], ...(look === 'bolted' ? [] : [[rpm, h * 0.62]])], ink, { w: R * 0.9, wrap: R * 0.985 }); }));
}

// ---------------------------------------------------------------------------------------------------------------
// Brushless motors behind a box

/** An outrunner, turned round and screwed to the box by its base. Nothing of its shaft comes out at the back */
function outside(k, s, g, pads) {
  const own = { d: s.dm, l: s.lm, shaft: max(2, s.dm * 0.12), out: 0, rise: 0.5, pcd: s.dm * 0.6, thread: max(2, s.dm * 0.06), lead: s.lead,
    print: false, behind: true },
    built = { poles: g.spec.poles, slots: s.dm > 70 ? 18 : 12, stator: { d: s.dm * 0.79, h: s.lm * 0.4 } }, [m, design] = bare(own, built);
  k.within([1, 0, 0, 0, -1, 0, 0, 0, -1, 0, (g.back + g.mid) / 2, 0], () => body(k, own, m, design, {}));
  const o = m.R - 0.05, high = min(o * 0.24, m.room * 0.18), y = (g.back + g.mid) / 2;
  k.moves('spin', () => { for (const a of [90, 270]) printOn(k, o, y, a, () => block(k,
    [[`${round(g.spec.kv ?? 0)} Kv`, high, true], [`${g.spec.poles ?? 14} poles  ${say(g.spec.maxA ?? 0)} A max`, high * 0.5]],
      ['ink', '#aeb0b4'], { w: o * 1.1, wrap: o })); });
  const od = s.lead, x0 = -s.dm * 0.28;
  if (pads) phaseLeads(k, pads, od, (i, [, y1, z]) => [[x0, y1, z * 0.8], [-m.R * 0.8, y1, z], [-m.R * 1.03, y1, z]], { reach: 2.9 });
}

/** A closed four-pole motor with fins. Its wires come out at the front, through a slot beside the box */
function closed(k, s, g, pads) {
  const R = s.dm / 2, cap = max(4, s.lm * 0.1), nose = max(6, s.lm * 0.17), n = sides(k, R), black = '#1f2125', stuff = ['anodised', black];
  tailCap(k, { R, back: g.back, to: g.back + cap, caps: s.colour ?? '#8f2620', shaft: max(2, s.dm * 0.07), big: true });
  housing(k, { R, from: g.back + cap, to: g.mid - nose, jacket: s.dm < 40 ? 'ribbed' : 'turned', colour: '#2f3238' });
  k.lathe([[R - 0.3, g.mid - nose, 0], [R, g.mid - nose + 0.3, 0], [R, g.mid - 0.5, 0], [R - 0.5, g.mid, 0]], stuff, { bevel: 0, n });
  k.on({ at: [0, g.mid - nose, 0], out: [0, -1, 0] }, () => k.ring(R * 0.88, R - 0.3, stuff, { layer: 0, shade0: 0.5, n: k.fine(40, 18) }));
  const kv = `${round(g.spec.kv ?? 0)} Kv`, more = `${g.spec.poles ?? 4} poles  ${say(g.spec.maxA ?? 0)} A max`,
    y = (g.back + cap + g.mid - nose) / 2, long = g.mid - nose - g.back - cap;
  if (s.dm < 40) lengthwise(k, R * 0.965 + 0.02,
    { y, long, size: kv, kv: `${say(g.spec.volts ?? 0, 3)} V`, more, iron: `${s.dm} mm`, angle: 90, big: min(R * 0.2, long * 0.1) });
  else for (const a of [100, 280]) printOn(k, R, y, a,
    () => block(k, [[kv, R * 0.2, true], [more, R * 0.09]], ['ink', '#aeb0b4'], { w: R, wrap: R }));
  if (!pads) return; const od = s.lead, y1 = pads[0][1], wide = pads.at(-1)[2] - pads[0][2] + od * 1.9, high = min(nose * 0.8, od * 1.8),
    x = sqrt(max(1, R * R - (wide / 2) ** 2)) - 0.4;
  k.on({ at: [-x, y1, 0], out: [-1, 0, 0], up: [0, 1, 0] },
    () => k.prism(slot(wide, min(high, 2 * (g.mid - y1) - 0.3), 0, 0, 0, k.fine(8, 3)), -1, R - x + od * 0.3, ['rubber', '#141416'],
    { bevel: k.fine(min(0.6, od * 0.15), 0) }));
  phaseLeads(k, pads, od, (i, tip) => [[-R * 0.7, y1, tip[2]], [-R * 1.02, y1, tip[2]]], { reach: 2.9 });
}

// ---------------------------------------------------------------------------------------------------------------
// Spur boxes: the origin is on the output shaft, the motor `off` below it

export function spurbox(k, s, entry) {
  const g = { back: -(s.lg + s.lm) / 2, front: (s.lg + s.lm) / 2, mid: (s.lm - s.lg) / 2, R: s.d / 2, z: -s.off, spec: entry.spec ?? {},
    pads: entry.ports?.leads?.padsAt };
  if (s.d < 20) tiny(k, s, g); else if (s.d < 70) drum(k, s, g); else casting(k, s, g);
}

/** 12 mm: two brass plates on posts and every wheel to be seen between them, a flattened can behind */
function tiny(k, s, { back, front, mid, R, pads, spec }) {
  const half = R * 0.84, line = (r, h) => { const a = Math.asin(min(1, h / r)), n = k.fine(8, 3), out = [];
    for (const c of [0, PI]) for (let i = 0; i <= n; i++) { const t = c - a + (2 * a * i) / n; out.push([r * cos(t), r * sin(t)]); } return out;
  };
  const t = max(0.8, s.lg * 0.1), out_ = line(R, half), holes = spread(6, s.pcd / 2), neck = s.shaft / 2 * 1.02;
  // plates
  k.prism([out_, circle(neck, k.fine(20, 8)), ...holes.map(([x, z]) => circle(s.thread * 0.47, k.fine(14, 6), x, z))], front - t, front, BRASS,
    { bevel: k.fine(0.12, 0), crease: 30 });
  k.prism(out_, mid, mid + t, BRASS, { bevel: k.fine(0.12, 0), crease: 30 });
  k.tube(s.shaft * 0.78, neck, front - 0.05, front + 0.5, 'brass', { bevel: k.fine(0.1, 0), n: k.fine(24, 8) });
  // wheels go to and fro between two axles: the shaft's own line, and one beside it
  const lo = mid + t + 0.25, hi = front - t - 0.25, c = R * 0.53, ax = [-c * cos(0.6), c * sin(0.6)], step = (hi - lo) / 4, big = c * 0.82,
    small = c * 0.2;
  const wheel = (x, z, y, wide, r, n, stuff = 'brass') => k.move(x, 0, z,
    () => k.prism([teeth(n, r, r * 0.86, k.near && n < 14), circle(0.4, 8)], y, y + wide, stuff, { bevel: 0, crease: 20, face: 'turned' }));
  for (let i = 0; i < 4; i++) {
    const [x, z] = i % 2 ? [0, 0] : ax, y = lo + i * step; wheel(x, z, y, i === 3 ? step * 1.0 : step * 0.52, big, k.fine(26, 12));
    if (i < 3) wheel(x, z, y + step * 0.52, step * 0.98, small * 1.25, 9, 'steel');
  }
  for (const [x, z] of [ax, [0, 0]]) k.rod(0.4, mid + 0.2, front - t * 0.5, 'steel', { u: x, v: z, bevel: 0, n: 8 });
  wheel(0, 0, mid + t, step * 0.8, small * 1.25, 9, 'brass');
  // posts, riveted over
  for (const [x, z] of [[R * 0.8, half * 0.5], [R * 0.8, -half * 0.5], [-R * 0.8, -half * 0.5]]) {
    k.rod(R * 0.12, mid + t, front - t, 'nickel', { u: x, v: z, bevel: 0, n: k.fine(12, 6) });
    if (k.near) for (const [y, w] of [[front, 1], [mid, -1]]) k.on({ at: [x, y, z], out: [0, w, 0] },
      () => k.ring(0, R * 0.13, 'steel', { layer: 1, lean1: 0.7, shade1: 0.7, n: 12 }));
  }
  outputShaft(k, { d: s.shaft, start: front - t, front: front + 0.5, out: s.out - 0.5 });
  // the can, and its lid with the tabs
  const rm = s.dm / 2, flat = line(rm, rm * 0.84), end = max(1.6, s.lm * 0.16);
  k.prism(flat, back + end, mid, 'nickel', { bevel: k.fine(0.3, 0), crease: 30, grain: 'around' });
  k.prism(line(rm * 0.95, rm * 0.8), back, back + end, ['nylon', '#e6e2d6'], { bevel: k.fine(0.3, 0), crease: 30 });
  k.rod(rm * 0.34, back - rm * 0.1, back + 0.3, ['nylon', '#e6e2d6'], { bevel: k.fine(0.15, 0), n: k.fine(20, 8) });
  k.on({ at: [0, back - rm * 0.1, 0], out: [0, -1, 0] },
    () => { k.ring(0, rm * 0.13, 'steel', { layer: 1, n: 12 }); k.ring(rm * 0.13, rm * 0.2, 'bronze', { layer: 1, n: 14 }); });
  for (const tip of pads ?? []) tab(k, { from: -rm * 0.55, tip, w: max(1.6, rm * 0.16), t: 0.35 });
  const h = min(1.3, s.lm * 0.09);
  for (const w of [1, -1]) k.on({ at: [0, (back + end + mid) / 2, w * rm * 0.84], out: [0, 0, w], up: [1, 0, 0] },
    () => block(k, [[`${say(spec.volts ?? 0, 3)} V`, h, true], [`${say(spec.ratio ?? 0)}:1`, h]], BLACK, { w: s.lm * 0.6 }));
}

/** The robot kit: a drum of pressed steel with a die-cast lid, the shaft in a long collar off its middle */
function drum(k, s, { back, front, mid, R, z, pads, spec }) {
  const n = sides(k, R), lid = s.lg * 0.18, y0 = front - lid, holes = spread(6, s.pcd / 2).map(([x, v]) => [x, v + z]), f = k.near ? 0.35 : 0,
    boss = max(s.shaft, R * 0.33), high = max(2, R * 0.28), r = R * 0.985;
  k.move(0, 0, z, () => {
    k.lathe([[s.dm * 0.4, mid, 0], [r - 1.4, mid, 0], [r, mid + 1.4, k.near ? 1 : 0], [r, y0, 0]], 'zinc', { bevel: 0, n });
    k.lathe([[R - 0.3, y0 - 0.1, 0], [R, y0 + 0.2, 0], [R, front - 0.8, f], [R - 0.8, front, 0]], 'aluminium-cast', { bevel: 0, n });
    joints(k, r, [y0 - 0.1], n, 0.3);
    k.prism([circle(R - 0.8, n), ...spread(6, s.pcd / 2).map(([x, v]) => circle(s.thread * 0.47, k.fine(16, 6), x, v))], front - 3, front,
      'aluminium-cast', { bevel: 0, caps: [false, true] });
    k.shade(0.3, () => { for (const [x, v] of spread(6, s.pcd / 2)) k.rod(s.thread * 0.5, front - 3.1, front - 3, 'dark',
      { u: x, v, bevel: 0, n: 8 }); });
    // dimples that keep the drum on the lid, and what is printed on it
    if (k.near) for (let i = 0; i < 6; i++) onCan(k, r, y0 - 1.8, 30 + 60 * i,
      () => k.ring(0, 0.9, 'zinc', { layer: 1, lean0: 0, lean1: -0.9, shade0: 0.8, shade1: 0.4, n: 12 }));
    const h = min(s.lg * 0.11, R * 0.17);
    for (const a of [90, 270]) printOn(k, r, (mid + y0) / 2, a,
      () => block(k, [[`${say(spec.ratio ?? 0)}:1`, h, true],
      [`${say(spec.volts ?? 0, 3)} V  ${round((spec.rpmV ?? 0) * (spec.volts ?? 0))} rpm`, h * 0.7]], BLACK, { w: R, wrap: r }));
  });
  rims(k, holes, s.thread * 0.94, front, 'aluminium');
  if (k.near) for (const [x, v] of [[R * 0.42, z - R * 0.45], [-R * 0.42, z - R * 0.45], [0, z - R * 0.12]]) flush(k, 2,
    { at: [x, front, v], out: [0, 1, 0], slot: 'cross', stuff: 'zinc' });
  k.lathe([[boss + 0.8, front - 0.05, 0], [boss, front + 0.7, 0], [boss, front + high, f], [s.shaft * 0.86, front + high, 0],
    [s.shaft * 0.86, front + high - 0.7, 0]], 'aluminium-cast', { bevel: 0, n: k.fine(36, 12) });
  k.lathe([[s.shaft * 0.87, front + high - 0.5], [s.shaft * 0.52, front + high - 0.3]], 'bronze', { bevel: 0, n: k.fine(24, 10) });
  outputShaft(k, { d: s.shaft, start: front + high - 1.5, front: front + high, out: s.out - high });
  canMotor(k, { dm: s.dm, back, front: mid, v: z, shaft: 3, tabs: pads,
    lines: [`${s.dm} mm`, `${say(spec.volts ?? 0, 3)} V`, `${say(spec.kv ?? 0)} rpm/V`, `${say(spec.maxA ?? 0)} A max`] });
}

/** The wheelchair drive: a cast housing with ribs and a bolted flange, a painted motor behind it. Heavy, and it looks it */
function casting(k, s, { back, front, mid, R, z, pads, spec }) {
  const n = sides(k, R), cast = 'aluminium-cast', split = front - s.lg * 0.34, low = R * 0.925, f = k.near ? 1 : 0,
    boss = max(s.shaft, R * 0.33), high = max(2, R * 0.28), edge = clamp(s.pcd / 2 + s.thread * 0.55 + 0.5, low - 4, low - 1);
  k.move(0, 0, z, () => {
    k.lathe([[s.dm * 0.44, mid, 0], [low - 5, mid, 0], [low - 1.5, mid + 5, k.near ? 4 : 0], [low, split - 6, 0]], cast, { bevel: 0, n });
    // the flange where the two halves meet, and the bolts through its ears
    k.lathe([[low - 0.5, split - 6.5, 0], [R - 0.6, split - 6, f], [R, split - 0.3, 0]], cast, { bevel: 0, n });
    joints(k, R - 0.1, [split], n, 0.5);
    k.lathe([[R, split + 0.3, 0], [R, split + 5, f], [low + 0.6, split + 6, f * 0.7],
      [low, front - (low - edge), k.near ? (low - edge) * 0.7 : 0], [edge, front, 0]], cast, { bevel: 0, n });
    k.prism([circle(edge, n), ...spread(6, s.pcd / 2).map(([x, v]) => circle(s.thread * 0.47, k.fine(18, 6), x, v))], front - 9, front, cast,
      { bevel: 0, caps: [false, true] });
    k.shade(0.3, () => { for (const [x, v] of spread(6, s.pcd / 2)) k.rod(s.thread * 0.5, front - 9.1, front - 9, 'dark',
      { u: x, v, bevel: 0, n: 8 }); });
    for (let i = 0; i < 8; i++) {
      const a = 22.5 + i * 45, c = (a * PI) / 180;
      onCan(k, low, (mid + 4 + split - 6) / 2, a,
        () => k.block([-1.6, -(split - 12 - mid) / 2, -2], [1.6, (split - 10 - mid) / 2, R - low - 1], cast, { bevel: k.fine(0.7, 0) }));
      if (i % 2) k.on({ at: [(R - 4.5) * cos(c - 0.39), split - 6.2, (R - 4.5) * sin(c - 0.39)], out: [0, -1, 0] },
        () => screw(k, 'M4', { head: k.near ? 'hex' : 'cap', stuff: 'zinc' }));
    }
    // cast letters, and the plate somebody riveted on
    const w = R * 0.86, h = (split - mid) * 0.5, y = (mid + split - 4) / 2; for (const a of [90, 270]) onCan(k, low, y, a, () => {
      k.block([-w / 2, -h / 2, -2.5], [w / 2, h / 2, R - low + 0.2], cast, { bevel: k.fine(0.8, 0), corner: 3 });
      k.on({ at: [0, 0, R - low + 0.2] }, () => {
        k.panel(0, 0, w * 0.9, h * 0.84, ['ink', '#22242a'], { layer: 1 }); k.panel(0, 0, w * 0.88, h * 0.8, 'aluminium', { layer: 2 });
        block(k, [[`${say(spec.volts ?? 0, 3)} V DC`, h * 0.2, true],
          [`${say(spec.ratio ?? 0)}:1  ${round((spec.rpmV ?? 0) * (spec.volts ?? 0))} rpm`, h * 0.12],
          [`${say(spec.maxA ?? 0)} A max`, h * 0.12]], ['ink', '#1a1c21'], { w: w * 0.7 });
        if (k.near) for (const x of [-1, 1]) rivet(k, 1.6, { at: [x * w * 0.41, 0, 0] });
      });
    });
  });
  rims(k, spread(6, s.pcd / 2).map(([x, v]) => [x, v + z]), s.thread * 0.94, front, 'aluminium');
  k.lathe([[boss + 3, front - 0.1, 0], [boss, front + 3, k.near ? 2 : 0], [boss, front + high, f], [boss * 0.82, front + high, 0],
    [boss * 0.82, front + high - 1.6, 0]], cast, { bevel: 0, n: k.fine(44, 14) });
  race(k, { r: s.shaft / 2, R: boss * 0.83, y: front + high - 0.8, seal: '#1b1a19' });
  outputShaft(k, { d: s.shaft, start: front + high - 3, front: front + high, out: s.out - high });
  canMotor(k, { dm: s.dm, back, front: mid, v: z, shaft: 12, finish: 'black', tabs: pads,
    lines: [`${s.dm} mm`, `${say(spec.volts ?? 0, 3)} V`, `${say(spec.kv ?? 0)} rpm/V`, `${say(spec.maxA ?? 0)} A max`] });
}
