// Circuit boards: regulators, power boards, relay and transistor switches, sensors, a microcontroller, and two that the catalogue draws as a
// board although they are not: bus bars and a lever terminal. Whatever comes without a form of its own still gets a proper board (plain).
import { circle, clamp, hex, rect } from './kit.js';
import { chip, choke, header, joint, metric, smd, trace, vias } from './bits.js';
import { fourInOne } from './power-esc.js';
import { RED, Room, blend, company, elko, figure, finned, fresh, mosfet, pcb, plate, shadeOf, skin, softRect, steps, stud, tin,
  toroid } from './power-common.js';

const { PI, abs, cos, max, min, round, sin } = Math;
const SILK = ['ink', '#e8e6de'];

const padSize = (p) => p.size ?? min(5, p.pitch * 0.62);
/** The same height as in core/catalog/forms/electrics.js: the board and whatever stands highest on it, around z = 0 */
function levels(s) {
  const high = s.t + max(0.4, ...(s.chips ?? []).map((c) => c[4]), ...(s.caps ?? []).map((c) => c[3] + 0.2),
    ...Object.values(s.pads ?? {}).map((p) => padSize(p) * 0.3 - 0.1), ...Object.values(s.pins ?? {}).map((p) => p.tall ?? 7),
    ...Object.values(s.posts ?? {}).map((p) => p.tall ?? p.d * 1.7));
  return { low: -high / 2, top: -high / 2 + s.t, high };
}

export function board(k, s, entry) {
  const type = entry.spec?.type ?? '', at = levels(s), draw = entry.kind === 'esc' ? fourInOne : entry.kind === 'bec' ? regulator : s.posts ? busbars
    : entry.kind === 'pdb' ? (s.t > 4 ? terminal : distribution) : type === 'relay' ? relayBoard : type === 'mosfet' ? switchBoard
      : type.startsWith('sensor') ? sensor : type === 'microcontroller' ? brain : plain;
  draw(k, s, entry, at);
}

// ---------------------------------------------------------------------------------------------------------------
// What every board has

/** Solder on every pad, pins in every plug, their names beside them, and the room they take */
function connections(k, s, entry, { low, top }, room, { ink = SILK, wide = 1.15, deep = 1.5, base = ['nylon-glass', '#141416'], names = true } = {}) {
  for (const [name, p] of Object.entries(s.pads ?? {})) {
    const port = entry.ports[name], size = padSize(p), out = p.dir ?? [1, 0, 0], sideways = abs(out[0]) > 0.5,
      [w, h] = sideways ? [size * deep, size * wide] : [size * wide, size * deep];
    port.padsAt.forEach(([x, y, z], i) => {
      const inX = x - out[0] * size * 0.05, inY = y - out[1] * size * 0.05; tin(k, inX, inY, w, h, z - top + 0.05); room.take(inX, inY, w, h);
      if (!k.near || !names || p.type !== 'dc' || port.padsAt.length !== 2) return;
      const d = max(1, size * 0.42), off = (sideways ? w : h) / 2 + d * 0.75, sx = x - out[0] * off, sy = y - out[1] * off;
      if (room.free(sx, sy, d * 0.8, d * 0.8)) { k.sign(i ? 'minus' : 'plus', ink, { x: sx, y: sy, size: d }); room.take(sx, sy, d, d); }
    });
  }
  for (const [name, p] of Object.entries(s.pins ?? {})) {
    const lying = p.along === 'x', [w, h] = lying ? [p.n * p.pitch, p.pitch] : [p.pitch, p.n * p.pitch]; room.take(p.at[0], p.at[1], w, h);
    // counted from the end the catalogue counts from: minus, plus, signal
    k.on({ at: [p.at[0], p.at[1], 0], turn: lying ? 0 : 90 },
      () => header(k, 0, 0, p.n, { pitch: p.pitch, high: p.tall ?? 7, base: p.pitch * 0.95, stuff: base }));
    if (k.near) k.on({ at: [0, 0, low - top], out: [0, 0, -1], up: [0, 1, 0] }, () => {
      for (const q of entry.ports[name].padsAt) joint(k, 0.75, { at: [-q[0], q[1], 0], high: 0.55 });
    });
    if (!k.near || !names || p.n !== 3) continue;
    entry.ports[name].padsAt.forEach((q, i) => {
      for (const side of [1, -1]) {
        const [x, y] = lying ? [q[0], q[1] + side * p.pitch * 0.92] : [q[0] + side * p.pitch * 0.92, q[1]]; if (!room.free(x, y, 1, 1)) continue;
        if (i === 2) k.text('S', ink, { x, y, size: 1.05, bold: true });
        else k.sign(i ? 'plus' : 'minus', ink, { x, y, size: 1.2 }); room.take(x, y, 1, 1); break;
      }
    });
  }
}
/** Print where there is room for it: the first of these places [x, y, align] that is free */
function write(k, room, text, size, places, { ink = SILK, bold = false, turn = 0, fit = 0 } = {}) {
  if (!k.near && size < 1.6) return false; const w = min(fit || Infinity, text.length * size * 0.78), h = size * 1.25;
  for (const [x, y] of places) {
    if (!room.free(x, y, turn ? h : w, turn ? w : h)) continue;
    k.text(text, ink, { x, y, size, bold, turn, fit: w }); room.take(x, y, turn ? h : w, turn ? w : h); return true;
  }
  return false;
}
const onTop = (k, top, draw) => k.on({ at: [0, 0, top], out: [0, 0, 1], up: [0, 1, 0] }, draw);
const below = (k, low, draw) => k.on({ at: [0, 0, low], out: [0, 0, -1], up: [0, 1, 0] }, draw);
/** A band of copper left bare and run over with solder, for amps the copper alone would not carry */
function river(k, room, points, width, high = 0.5) {
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]], long = Math.hypot(b[0] - a[0], b[1] - a[1]) + width * 0.9;
    k.on({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0], turn: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / PI }, () => {
      const n = k.fine(3, 1), rings = [[1, 0], [0.86, 0.6], [0.5, 0.95], [0.12, 1]].filter((_, j) => k.near || j % 3 === 0 || j === 1);
      skin(k, rings.map(([f, z]) => softRect(long - width * (1 - f), width * f, width * f * 0.48, n).map(([x, y]) => [x, y, z * high])),
        'solder', { caps: [false, true], grain: 'around' });
    });
    const horizontal = abs(b[0] - a[0]) > abs(b[1] - a[1]);
    room?.take((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, horizontal ? long : width, horizontal ? width : long, 0.4);
  }
}
/** A small transistor or sensor with three legs, standing, its flat face to -y */
function standingThree(k, x, y, { high = 5, tall = 6.8, turn = 0, mark = '' } = {}) {
  k.on({ at: [x, y, 0], turn }, () => {
    const r = 2.3, flat = steps(k.fine(17, 7), (i, t) => { const a = -0.92 + t * (PI + 1.84); return [r * cos(a), r * sin(a)]; });
    k.prism(flat, tall - high, tall, ['epoxy', '#141518'], { axis: 'z', bevel: 0.15, crease: 40 });
    for (const i of [-1, 0, 1]) k.block([i * 1.27 - 0.22, -0.55, 0], [i * 1.27 + 0.22, -0.15, tall - high + 0.1], 'solder', { bevel: 0.05 });
    if (k.near && mark) k.on({ at: [0, -r * 0.795, tall - high * 0.5], out: [0, -1, 0], up: [0, 0, 1] },
      () => k.text(mark, ['ink', '#9b9ca0'], { size: 0.9, fit: 3.2 }));
  });
}
/** A blue trimming potentiometer with a brass screw on top */
function trimmer(k, x, y, w = 6.6, high = 5) {
  k.move(x, y, 0, () => {
    k.block([-w / 2, -w / 2, 0.3], [w / 2, w / 2, high], ['nylon', '#2360b8'], { bevel: 0.25 }); if (!k.near) return;
    k.on({ at: [w * 0.12, w * 0.1, high] }, () => {
      k.ring(0, w * 0.27, ['dark', '#10224a'], { layer: 1 }); k.rod(w * 0.22, -0.3, 0.12, 'brass', { bevel: 0.12, n: 22 });
      k.on({ at: [0, 0, 0.12], turn: 34 }, () => k.panel(0, 0, w * 0.42, w * 0.07, ['dark', '#2a200c'], { layer: 1 })); });
  });
}
/** A chip with legs on all four sides */
function quad(k, x, y, w, n, { t = 1.2, mark = null } = {}) {
  k.move(x, y, 0, () => {
    const pitch = (w - 1.2) / (n - 1), leg = pitch * 0.22;
    if (k.near) for (let q = 0; q < 4; q++) k.on({ turn: q * 90 }, () => {
      for (let i = 0; i < n; i++) {
        const a = (i - (n - 1) / 2) * pitch; k.block([a - leg, w / 2 - 0.1, 0], [a + leg, w / 2 + 0.95, 0.16], 'solder', { bevel: 0 });
        k.block([a - leg, w / 2 - 0.1, 0.1], [a + leg, w / 2 + 0.3, t * 0.5], 'solder', { bevel: 0 }); }
    });
    k.block([-w / 2, -w / 2, 0.1], [w / 2, w / 2, t], 'chip', { bevel: 0.14 }); if (!k.near) return;
    k.on({ at: [0, 0, t] }, () => { k.sign('dot', ['ink', '#26272a'], { x: -w * 0.36, y: w * 0.36, size: 0.8, how: 'engraved' });
      [mark].flat().forEach((line, i, a) => k.text(line, ['ink', '#9a9b9f'],
        { y: ((a.length - 1) / 2 - i) * w * 0.2, size: min(1.2, w * 0.13), fit: w * 0.8 }));
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------

/** Anything on a board that has no builder of its own: what the catalogue lists, as real parts */
function plain(k, s, entry, at) {
  const { l, w } = s, room = new Room(l, w), mask = s.colour ?? '#173f2c';
  pcb(k, plate(l, w, min(1.5, w * 0.08)), s.holes ?? [], at.low, at.top, mask);
  for (const [x, y, d] of s.holes ?? []) room.take(x, y, d * 2, d * 2);
  onTop(k, at.top, () => {
    connections(k, s, entry, at, room);
    for (const [x, y, d, h] of s.caps ?? []) { elko(k, d, h + 0.2, { at: [x, y, 0] }); room.take(x, y, d, d); }
    (s.chips ?? []).forEach(([x, y, a, b, h, tint], i) => {
      if (tint) k.block([x - a / 2, y - b / 2, 0], [x + a / 2, y + b / 2, h], tint, { bevel: 0.3 });
      else if (h > max(3, a * 0.45)) k.block([x - a / 2, y - b / 2, 0], [x + a / 2, y + b / 2, h], ['abs', '#1a1b1e'], { bevel: 0.35 });
      else if (a === b) chip(k, x, y, a, b, { t: h, pins: 'qfn' }); else chip(k, x, y, a, b, { t: h, pins: max(3, round(a / 1.27)) });
      room.take(x, y, a, b); if (i < 3) company(k, room, [x, y, a, b], { most: 8, size: 1.2, seed: i + 2, mask: blend(mask, '#ffffff', 0.12) });
    });
    write(k, room, entry.name ?? '', min(1.4, w * 0.08), [[0, -w / 2 + 1.6], [0, w / 2 - 1.6], [0, 0]], { fit: l * 0.6 });
  });
}

/** Switching regulators. The larger they are, the more of it is iron, copper and aluminium: moulded coil, wound ring, ring with a cooled transistor */
function regulator(k, s, entry, at) {
  const { l, w } = s, spec = entry.spec, room = new Room(l, w), mask = s.colour, [coil] = s.chips, [cx, cy, d, high] = s.caps[0],
    size = w < 20 ? 0 : w < 30 ? 1 : w < 40 ? 2 : 3,
    volts = `${figure(spec.volts)} V`,
    holes = size > 0 ? [[-l / 2 + 2.6, w / 2 - 2.6], [l / 2 - 2.6, w / 2 - 2.6], [-l / 2 + 2.6, -w / 2 + 2.6],
      [l / 2 - 2.6, -w / 2 + 2.6]].map(([x, y]) => [x, y, size > 2 ? 3.2 : 2.2]) : [];
  pcb(k, plate(l, w, size ? 2 : 1), holes, at.low, at.top, mask); for (const [x, y, q] of holes) room.take(x, y, q * 1.7, q * 1.7);
  onTop(k, at.top, () => {
    connections(k, s, entry, at, room, { wide: 1.2 });
    elko(k, d, high + 0.2, { at: [cx, cy, 0], sleeve: '#1d2a55', mark: size ? ['470 µF', `${spec.volts > 8 ? 25 : 10} V`] : [],
      minus: 200 });
    room.take(cx, cy, d, d);
    const [x, y, c, , ch] = coil;
    if (size === 0) choke(k, x, y, c * 1.06, ch, { mark: '4R7' });
    else if (size === 2) flatCoil(x, y, c, ch);
    else toroid(k, x, y, min(c * 1.28, w * 0.6), ch, { turns: size > 2 ? 17 : 15, core: '#c5a92f', wire: size > 2 ? 1.5 : 0.95 });
    room.take(x, y, c * 1.2, c * 1.2);
    [no0, hv, servo, big][size]();
    const [ix, iy, ic] = s.chips[1];
    if (room.free(ix, iy, ic + 1, ic + 1.6)) {
      chip(k, ix, iy, ic, ic, { t: 1.2, pins: 3, pitch: 1.1, mark: size ? 'PWM' : null }); room.take(ix, iy, ic + 0.4, ic + 2);
    }
    if (k.near) company(k, room, [ix, iy, ic + 1, ic + 2.2],
      { most: size ? 9 : 6, size: size ? 1.6 : 1, seed: 3 + size, gap: 0.6, mask: blend(mask, '#ffffff', 0.12) });
    const t = clamp(w * 0.055, 0.95, 2);
    write(k, room, `OUT ${volts}`, t * 1.1, [[l * 0.27, -w * 0.4], [l * 0.3, w * 0.4], [l * 0.12, -w * 0.4], [l * 0.05, w * 0.42]], { bold: true });
    write(k, room, `IN ${spec.minV} to ${spec.maxV} V`, t, [[-l * 0.24, -w * 0.41], [-l * 0.2, w * 0.41], [-l * 0.1, -w * 0.42]], { bold: true });
    write(k, room, `${figure(spec.amps)} A`, t * 1.3, [[l * 0.12, -w * 0.4], [l * 0.05, w * 0.4], [l * 0.2, w * 0.4], [l * 0.3, 0]], { bold: true });
    if (k.near && size) smd(k, ...firstFree(room, [[l * 0.36, w * 0.36], [l * 0.3, w * 0.3], [l * 0.24, 0]], 2.4), 1.8, 'led', { colour: '#38d26a' });
  });
  if (k.near) below(k, at.low, () => {
    k.text(`Regulator ${volts} ${figure(spec.amps)} A`, SILK, { y: w * 0.12, size: clamp(w * 0.07, 0.9, 2.4), bold: true, fit: l * 0.7 });
    k.text(`${spec.minV} to ${spec.maxV} V in`, SILK, { y: -w * 0.08, size: clamp(w * 0.055, 0.8, 1.9), fit: l * 0.6 }); });

  function no0() { smd(k, l * 0.13, w * 0.12, 0.01, 'capacitor'); }
  function hv() {                                            // a transistor for 100 V, a fat diode, an input capacitor lying down
    mosfet(k, l * 0.12, -w * 0.27, 8.4, 9, 3, { tab: true, mark: ['N-FET', '100 V'], turn: 90 }); room.take(l * 0.12, -w * 0.27, 9.6, 8.8);
    diode(l * 0.02, w * 0.36, 5.4, 3.4);
  }
  function servo() {
    const x0 = l * 0.02, x1 = l * 0.32, y0 = -w * 0.44, y1 = -w * 0.02, z = min(s.h * 0.6, 9);
    k.block([x0 + 0.4, y0 + 1, 0], [x1 - 0.4, y1 - 1, 1.4], 'chip', { bevel: 0.1 });
    k.move((x0 + x1) / 2, (y0 + y1) / 2, 0,
      () => finned(k, { x0: (x0 - x1) / 2, x1: (x1 - x0) / 2, w: y1 - y0, low: 1.4, base: 3, top: z, fins: 7 },
      fresh(k, ['anodised', '#17181b'])));
    room.take((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, 0.6); diode(l * 0.33, w * 0.16, 5.4, 3.4);
    for (const q of [0, 1]) {
      const px = -l * 0.33 + q * 6.6, py = -w * 0.34;
      if (room.free(px, py, 5.4, 5.4)) { elko(k, 5, 7.4, { at: [px, py, 0], sleeve: '#1a1b20', minus: 40 }); room.take(px, py, 5.4, 5.4); }
    }
  }
  function big() {
    // two transistors screwed to a cooler that stands along one edge, two capacitors at the way in
    const y1 = -w / 2 + 1.2, y2 = y1 + 7, x0 = 0, x1 = l * 0.36, z = min(16, s.h - 4);
    const n = 9, out = [[y2, 0], [y2, z, 0.3]];
    for (let i = n; i > 0; i--) {
      const a = (z * i) / n;
      out.push([y1, a - 0.2, 0.2], [y1, a - z / n * 0.45, 0.2], [y2 - 1.8, a - z / n * 0.45, 0.2], [y2 - 1.8, a - z / n, 0.2]);
    }
    k.prism(out.slice(0, -1).concat([[y2 - 1.8, 0]]), x0, x1, fresh(k, ['anodised', '#1a1b1f']),
      { axis: 'x', bevel: 0.25, grain: 'along', crease: 30 });
    for (const f of [0.27, 0.73]) {
      const px = x0 + (x1 - x0) * f; k.block([px - 5, y2 + 0.05, 1.4], [px + 5, y2 + 1.3, z - 0.6], ['solder', '#c6c7cb'], { bevel: 0.1 });
      k.block([px - 5.05, y2 + 0.6, 1.3], [px + 5.05, y2 + 4.4, 10.4], 'chip', { bevel: 0.35 });
      if (k.near) {
        k.on({ at: [px, y2 + 4.4, 6], out: [0, 1, 0], up: [0, 0, 1] }, () => {
          k.text('N-FET', ['ink', '#96979b'], { y: 1.2, size: 1.3 }); k.text('150 V', ['ink', '#96979b'], { y: -1.2, size: 1.1 });
        });
        k.on({ at: [px, y2 + 1.3, 12.8], out: [0, 1, 0], up: [0, 0, 1] }, () => {
          k.rod(2.1, 0, 1.6, 'zinc', { bevel: 0.4, n: 20 });
          k.on({ at: [0, 0, 1.6], turn: 30 }, () => {
            for (const t of [0, 90]) k.on({ turn: t }, () => k.panel(0, 0, 2.2, 0.5, 'dark', { layer: 1 }));
          });
        });
        for (const i of [-1, 0, 1]) k.block([px + i * 2.54 - 0.4, y2 + 2, 0], [px + i * 2.54 + 0.4, y2 + 2.5, 1.6], 'solder', { bevel: 0.08 }); }
    }
    room.take((x0 + x1) / 2, (y1 + y2 + 5) / 2, x1 - x0, y2 - y1 + 5, 0.5);
    for (const py of [-w * 0.33, w * 0.33]) {
      elko(k, 10, 14, { at: [-l * 0.41 + 6, py, 0], sleeve: '#2c2018', mark: ['100 µF', '160 V'], print: '#d9b45a',
        minus: py > 0 ? 180 : 0 });
      room.take(-l * 0.41 + 6, py, 10.4, 10.4);
    }
    diode(l * 0.2, w * 0.38, 7, 5.4);
    if (room.free(l * 0.3, w * 0.22, 8.4, 8.4)) {
      elko(k, 8, 12, { at: [l * 0.3, w * 0.22, 0], sleeve: '#1d2a55', mark: ['470 µF', '25 V'], minus: 90 });
      room.take(l * 0.3, w * 0.22, 8.4, 8.4);
    }
  }
  function diode(x, y, a, b) {
    if (!room.free(x, y, a + 1, b)) return;
    k.block([x - a / 2 - 0.9, y - b * 0.3, 0], [x + a / 2 + 0.9, y + b * 0.3, 0.35], 'solder', { bevel: 0.08 });
    k.block([x - a / 2, y - b / 2, 0.15], [x + a / 2, y + b / 2, 2.2], 'chip', { bevel: 0.25 });
    if (k.near) k.on({ at: [x, y, 2.2] }, () => {
      k.panel(-a * 0.32, 0, a * 0.12, b * 0.94, ['ink', '#b9bac0'], { layer: 1 });
      k.text('SCHOTTKY', ['ink', '#8e8f92'], { x: a * 0.1, size: 0.75, fit: a * 0.6 });
    });
    room.take(x, y, a + 2, b);
  }
  // copper bar wound on edge between two halves of ferrite
  function flatCoil(x, y, c, h) {
    k.move(x, y, 0, () => {
      const q = c * 0.54, grey = ['ceramic', '#46474b'];
      for (const [a, b] of [[0.3, h * 0.24], [h * 0.76, h]]) k.block([-q, -q, a], [q, q, b], grey, { bevel: 0.3, corner: 1.2 });
      for (const e of [-1, 1]) k.block([min(e * q, e * q * 0.72), -q, h * 0.2], [max(e * q, e * q * 0.72), q, h * 0.8], grey, { bevel: 0.2 });
      k.rod(q * 0.4, h * 0.2, h * 0.8, grey, { axis: 'z' }); const turns = 5, pitch = (h * 0.5) / turns;
      for (let i = 0; i < turns; i++) k.tube(q * 0.7, q * 0.42, h * 0.25 + i * pitch + 0.06, h * 0.25 + (i + 0.82) * pitch,
        ['copper', '#c06a36'], { axis: 'z', bevel: 0.12, n: k.fine(36, 12) });
      for (const e of [-1, 1]) k.block([e * q * 0.3 - 1.3, -q - 1.4, 0], [e * q * 0.3 + 1.3, -q * 0.5, 0.9], 'solder', { bevel: 0.15 });
      k.on({ at: [0, 0, h] }, () => {
        k.text('6R8', ['ink', '#c9cacd'], { y: q * 0.24, size: q * 0.36, bold: true });
        k.text(`${round(spec.amps * 1.5)} A`, ['ink', '#c9cacd'], { y: -q * 0.36, size: q * 0.26 });
      });
    });
  }
}
const firstFree = (room, places, size) => places.find(([x, y]) => room.free(x, y, size, size)) ?? places[0];

/** Heavy copper and nothing else: two planes, bare rivers of solder from the way in to every way out */
function distribution(k, s, entry, at) {
  const { l, w } = s, room = new Room(l, w, 0.4), mask = s.colour ?? '#1a1c20', spec = entry.spec,
    outs = Object.entries(s.pads).filter(([n]) => n !== 'in'), feed = s.pads.in, big = l > 40,
    yOf = (i) => entry.ports.in.padsAt[i][1], x1 = l / 2 - (big ? 4.4 : 2.6), x0 = feed.at[0], wide = padSize(feed) * 0.72,
    copper = shadeOf(mask, 1.55);
  pcb(k, plate(l, w, big ? 3 : 2), s.holes, at.low, at.top, mask);
  for (const [x, y, d] of s.holes) room.take(x, y, d * 1.6, d * 1.6);
  onTop(k, at.top, () => {
    // the planes under the mask show as a slightly lighter field, a gap between them, their corners cut off round the holes
    const [hx, hy, hd] = s.holes[0], X = l / 2 - 1.2, Y = w / 2 - 1.2, c = X - abs(hx) + Y - abs(hy) + hd * 1.7;
    for (const sy of [-1, 1]) {
      k.flat([[-X, sy * 0.3], [X, sy * 0.3], [X, sy * (Y - c)], [X - c, sy * Y], [c - X, sy * Y], [-X, sy * (Y - c)]], ['mask', copper], { layer: 0.4 });
    }
    connections(k, s, entry, at, room, { wide: 1.15, deep: 1.55 });
    for (const i of [0, 1]) river(k, room, [[x0 + padSize(feed) * 0.5, yOf(i)], [x1, yOf(i)]], wide, 0.62);
    // from the two rivers to every pad: a branch, or a row of plated holes where it goes underneath
    for (const [name, p] of outs) entry.ports[name].padsAt.forEach(([x, y], i) => {
      const from = yOf(i), size = padSize(p), sy = Math.sign(y), y0 = y - sy * size * 0.9, crosses = Math.sign(from) !== sy;
      if (!crosses) river(k, null, [[x, y0], [x, from]], size * 0.62, 0.42);
      else if (k.near) {
        const near = yOf(1 - i); for (const q of [0, 1, 2]) dimple(x, near + sy * (wide * 0.95 + q * 1.25 + 0.35));
        river(k, null, [[x, y0], [x, near + sy * (wide * 0.95 + 3.4)]], size * 0.62, 0.42);
      }
      room.take(x, (y + from) / 2, size, abs(y - from));
    });
    outs.forEach(([, p], i) => {
      const sy = Math.sign(p.at[1]), dx = p.pitch * 1.18;
      k.text(`${i + 1}`, SILK, { x: p.at[0] - dx - (big ? 1.5 : 0), y: p.at[1] - sy * 0.6, size: big ? 2 : 1.25, bold: true });
      if (big && k.near) k.line([[p.at[0] - dx, p.at[1] + sy * 2.1], [p.at[0] - dx, p.at[1] - sy * 3.1], [p.at[0] + dx, p.at[1] - sy * 3.1],
        [p.at[0] + dx, p.at[1] + sy * 2.1]], 0.18, SILK, { layer: 3 });
    });
    k.text(`${figure(spec.amps)} A`, SILK, { x: x1 - (big ? 6 : 3), y: 0, size: (yOf(1) - yOf(0) - wide) * 0.42, bold: true, layer: 6 });
    if (k.near) {
      k.text(`${figure(spec.maxV)} V at most`, SILK, { x: x0 + (big ? 14 : 8), y: 0, size: big ? 1.4 : 0.8, align: 'left', layer: 6 });
      smd(k, x0 + (big ? 9 : 5.4), 0, big ? 1.6 : 1, 'led', { colour: '#ff4a2e' });
      smd(k, x0 + (big ? 12 : 7), 0, big ? 1.6 : 1, 'resistor', { mark: big ? '472' : null });
    }
    function dimple(x, y) {
      k.sign('dot', ['solder', null], { x, y, size: 1.1, layer: 3 }); k.sign('dot', ['dark', '#0a0a0b'], { x, y, size: 0.55, layer: 4 });
    }
  });
  if (k.near) below(k, at.low, () => {
    for (const i of [0, 1]) river(k, null, [[-l * 0.36, yOf(i)], [l * 0.36, yOf(i)]], wide, 0.42);
    k.text(`${spec.outputs} ways out, ${figure(spec.amps)} A altogether`, SILK, { y: w * 0.3, size: big ? 1.9 : 1.1, bold: true, fit: l * 0.6 });
  });
}

/** Two copper bars on a moulded block, studs with nuts and washers */
function busbars(k, s, entry, { low, top }) {
  const { l, w } = s, spec = entry.spec, red = ['phenolic', s.colour], names = Object.keys(s.posts),
    rows = [0, 1].map((i) => entry.ports.in.padsAt[i][1]), high = s.chips[0][4],
    wide = s.chips[0][3], c = 3, from = max(-l / 2 + 1.2, s.chips[0][0] - s.chips[0][2] / 2), to = l / 2 - 1;
  const holes = s.holes.map(([x, y, d]) => circle(d / 2 + 0.9, k.fine(24, 8), x, y)), step = 5;
  k.prism([plate(l, w, c), ...holes], low, low + step, red, { axis: 'z', bevel: [0.3, 0.6] });
  for (const y of rows) k.block([-l / 2 + 1, y - wide / 2 - 2.4, low + step - 0.2], [l / 2 - 0.4, y + wide / 2 + 2.4, top], red,
    { bevel: 0.8, corner: 2 });
  // the wall between them, so that a dropped spanner lies on one bar only
  k.block([-l / 2 + 9, -1.6, low + step - 0.2], [l / 2 - 9, 1.6, top + high + 3.5], red, { bevel: 0.6 });
  if (k.near) for (let i = -4; i <= 4; i++) k.block([i * 14 - 1.1, -5.4, low + step - 0.1],
    [i * 14 + 1.1, 5.4, top - 2.4], red, { bevel: 0.4 });
  if (k.near) for (const [x, y] of s.holes) k.on({ at: [x, y, low + step] }, () => { k.tube(4.6, 2.4, 0, 1, 'zinc', { bevel: 0.2 }); });
  rows.forEach((y, i) => {
    k.block([from, y - wide / 2, top], [to, y + wide / 2, top + high], ['copper', null], { bevel: 0.35, corner: 1, axis: 'z' });
    const side = i ? 1 : -1; k.on({ at: [0, y + side * (wide / 2 + 2.4), (low + step + top) / 2], out: [0, side, 0], up: [0, 0, 1] }, () => {
      k.text(i ? 'MINUS' : 'PLUS', SILK, { size: 3.2, bold: true, x: -l * 0.36 });
      k.text(`${figure(spec.amps)} A   ${figure(spec.maxV)} V at most`, SILK, { size: 2.4, x: l * 0.26 });
      k.panel(-l * 0.02, 0, l * 0.24, 0.35, SILK, { layer: 1 });
    });
  });
  onTop(k, top + high + 3.5, () => k.near && k.text(`${figure(spec.amps)} A`, ['ink', '#e9dccb'], { size: 2.1, bold: true, fit: 20, y: 0 }));
  names.forEach((name) => entry.ports[name].padsAt.forEach(([x, y, z], i) => k.on({ at: [x, y, top + high] }, () => {
    const p = s.posts[name], m = metric(p.d), free = z - top - high, washer = p.d * 0.16, nutHigh = min(m.nut * 0.8, free - washer - p.d * 0.5);
    const wr = p.d * (p.d > 7 ? 1.02 : 0.9);
    k.lathe([[p.d * 0.5, washer], [wr, washer, 0.15], [wr, 0]], 'zinc', { axis: 'z', bevel: 0.15, n: k.fine(26, 8) });
    if (k.near) k.tube(p.d * 0.82, p.d * 0.5, washer, washer + p.d * 0.16, 'spring-steel', { axis: 'z', bevel: 0, n: 20 });
    k.on({ turn: (x * 7 + i * 23) % 60 },
      () => k.prism([hex(m.hex[0]), circle(p.d * 0.5, k.fine(18, 6))], washer + p.d * 0.16, washer + p.d * 0.16 + nutHigh, 'zinc',
      { axis: 'z', bevel: m.hex[0] * 0.045 }));
    stud(k, p.d, m.pitch, washer + p.d * 0.1, free);
    if (name === 'in' && k.near) k.ring(p.d * 1.04, p.d * 1.2, ['ink', i ? '#17181a' : RED], { layer: 1 });
  })));
}

/** A clamp for thin wires: clear body, orange levers, a tinned bar inside that joins them all */
function terminal(k, s, entry, { low, top }) {
  const { l, w } = s, orange = ['nylon', s.colour ?? '#c77a24'], port = (n) => entry.ports[n].padsAt[0], hump = l / 2 - 5.2, H = -low,
    floor = H - 0.95, clear = { stuff: 'clear', colour: '#e8e2d6', param: 0.3 },
    rest = Object.keys(s.pads).filter((n) => n !== 'in').map(port),
    slots = [...rest.map((p) => [1, p[1]]), [1, rest[0][1] - (rest[1]?.[1] - rest[0][1] || 4)], [-1, 0]], half = 1.85;
  // body: a tray, a hump over the springs, walls between the ways
  k.prism([[-l / 2, low, 0.8], [l / 2, low, 0.8], [l / 2, floor - 1.6, 0.6], [hump, floor - 1.2, 0.4], [hump * 0.86, H - 1.1, 0.8],
    [-hump * 0.86, H - 1.1, 0.8], [-hump, floor - 1.2, 0.4],
    [-l / 2, floor - 1.6, 0.6]], -w / 2, w / 2, ['abs', '#d9d2c2'], { axis: 'y', bevel: 0.4, crease: 30 });
  const walls = new Set(slots.filter(([e]) => e > 0).flatMap(([, y]) => [y - 2, y + 2]));
  for (const y of walls) if (abs(y) < w / 2 - 0.3) wall(1, y); for (const y of [-2.2, 2.2]) wall(-1, y);
  for (const e of [-1, 1]) for (const y of [-w / 2 + 0.55, w / 2 - 0.55]) wall(e, y, 1.1);
  function wall(e, y, t = 0.5) {
    const a = e * (hump * 0.8), b = e * (l / 2 - 0.25);
    k.block([min(a, b), y - t / 2, floor - 2], [max(a, b), y + t / 2, H - 0.75], ['abs', '#d9d2c2'],
      { axis: 'y', bevel: 0.12, corner: 0.8 });
  }
  for (const [e, y] of slots) {
    // the tongue the wire is pressed on, and the lever that does it
    k.block([min(e * (hump - 1), e * (l / 2 - 0.5)), y - half * 0.62, floor - 0.2],
      [max(e * (hump - 1), e * (l / 2 - 0.5)), y + half * 0.62, floor + 0.02], ['solder', '#c9cbd0'], { bevel: 0.08 });
    k.on({ at: [e * hump * 0.72, y, H - 1.1], out: [0, 0, 1], up: [e, 0, 0] }, () => {
      k.prism([[-half * 0.8, -3.9, 0.7], [half * 0.8, -3.9, 0.7], [half * 0.8, 2, 0.6], [-half * 0.8, 2, 0.6]], 0, 1.05, orange,
        { axis: 'z', bevel: 0.25 });
      k.on({ at: [0, 1.4, 0.5], out: [1, 0, 0], up: [0, 1, 0] },
        () => k.rod(0.55, -half * 0.8, half * 0.8, orange, { bevel: 0.1, n: k.fine(14, 6) }));
      if (k.near) for (const q of [-3.3, -2.7, -2.1]) k.panel(0, q, half * 1.1, 0.22, ['nylon', shadeOf(orange[1], 0.62)], { layer: 1, lift: 1.07 });
    });
  }
  // one way in: the rest of that side is closed. Through a slot in the middle one sees the bar that joins them all
  for (const y of [-1, 1]) k.block([-l / 2 + 0.4, min(y * 2.45, y * (w / 2 - 0.2)), floor - 2],
    [-hump * 0.8, max(y * 2.45, y * (w / 2 - 0.2)), H - 1.1], ['abs', '#d9d2c2'], { bevel: 0.5, corner: 0.8 });
  k.on({ at: [0, 0, H - 1.1] }, () => {
    k.panel(0, 0, 1.5, w * 0.82, ['dark', '#2b2a28'], { layer: 1, round: 0.7 });
    k.panel(0, 0, 0.8, w * 0.78, ['solder', '#c9cbd0'], { layer: 2, round: 0.3 });
  });
  k.on({ at: [0, -w / 2, -0.6], out: [0, -1, 0], up: [0, 0, 1] },
    () => k.near && k.text(`${figure(entry.spec.amps)} A  ${figure(entry.spec.maxV)} V`, ['abs', '#d9d2c2'],
    { size: 1.5, bold: true, how: 'raised' }));
}

/** A relay in its blue box, what drives it, and heavy tracks to the ways in and out */
function relayBoard(k, s, entry, at) {
  const { l, w } = s, room = new Room(l, w), spec = entry.spec, mask = s.colour, [x, y, a, b, h] = s.chips[0];
  pcb(k, plate(l, w, 1.6), [], at.low, at.top, mask);
  onTop(k, at.top, () => {
    connections(k, s, entry, at, room, { wide: 1.12 });
    const [out, inn] = [entry.ports.out.padsAt, entry.ports.in.padsAt];
    for (const p of out) river(k, null, [[p[0] - 1.6, p[1]], [x + a / 2 - 1, p[1]]], 2.6, 0.45);
    for (const p of inn) river(k, null, [[p[0] + 1.6, p[1]], [x - a / 2 + 1, p[1]]], 2.4, 0.45);
    room.take((x - a / 2 - 19) / 2, 6, 14, 10); const blue = ['abs', '#1c5fb0'];
    k.block([x - a / 2, y - b / 2, 0], [x + a / 2, y + b / 2, h], blue, { bevel: 0.45, corner: 0.6 }); room.take(x, y, a, b);
    if (k.near) k.block([x - a / 2 - 0.06, y - b / 2 - 0.06, 0], [x + a / 2 + 0.06, y + b / 2 + 0.06, 1.7], ['epoxy', '#15161a'], { bevel: 0.15 });
    k.on({ at: [x, y, h] }, () => {
      const ink = ['ink', '#e9eef4']; k.text(`${figure(spec.amps)} A`, ink, { y: 4.2, size: 3, bold: true });
      k.text(`${figure(spec.maxV)} V at most`, ink, { y: 0.7, size: 1.35 });
      k.text(`coil ${figure(spec.coilV)} V  ${figure(spec.coilOhm)} ohm`, ink, { y: -1.7, size: 1.35 });
      if (k.near) contacts(k, 0, -5, 0.8, ink); });
    if (!k.near) return;
    const f = -l / 2 + 12.4; chip(k, f, -7.4, 4.4, 3.4, { t: 1.6, pins: 2, pitch: 2.2 }); room.take(f, -7.4, 4.6, 6);
    smd(k, f + 0.2, -2.6, 2.4, 'diode'); room.take(f, -2.6, 3, 1.6);
    company(k, room, [f, -7.4, 4.6, 5.6], { most: 6, size: 1.6, seed: 4 });
    smd(k, l / 2 - 3.2, w / 2 - 2.6, 2, 'led', { colour: '#ff4a2e' });
    k.text('ON', SILK, { x: l / 2 - 6.6, y: w / 2 - 2.6, size: 1.2, bold: true });
    k.text('LOAD', SILK, { x: l / 2 - 5, y: -w / 2 + 2.2, size: 1.5, bold: true });
    k.text('SUPPLY', SILK, { x: -l / 2 + 6, y: w / 2 - 1.5, size: 1.2, bold: true });
  });
  if (k.near) below(k, at.low, () => {
    for (const q of [-1, 1]) river(k, null, [[-x - a * 0.3, q * 4.4], [-l * 0.42, q * 3.5]], 3, 0.4);
    k.text(entry.name.split(',')[0], SILK, { x: l * 0.18, y: w * 0.38, size: 1.6, bold: true, fit: l * 0.5 });
    for (const [px, py] of [[0, 0], [6, 5], [6, -5], [-6, 5], [-6, -5]]) joint(k, 1.1, { at: [-x + px, py, 0], high: 0.7 });
  });
}
/** The sign of a contact that a coil closes */
function contacts(k, x, y, f, ink) {
  k.move(x, y, 0, () => {
    const o = { layer: 5 }; k.line([[-7 * f, 0], [-2.2 * f, 0], [1.8 * f, 1.9 * f]], 0.22, ink, o);
    k.line([[2.2 * f, 0], [7 * f, 0]], 0.22, ink, o);
    k.line([[-1.5 * f, -2.6 * f], [1.5 * f, -2.6 * f], [1.5 * f, -1.3 * f], [-1.5 * f, -1.3 * f]], 0.2, ink, { closed: true, ...o });
    k.line([[-7 * f, -1.95 * f], [-1.5 * f, -1.95 * f]], 0.2, ink, o); k.line([[1.5 * f, -1.95 * f], [7 * f, -1.95 * f]], 0.2, ink, o); });
}

/** A transistor switch: one row of them, or two with their cooling tabs in solder */
function switchBoard(k, s, entry, at) {
  const { l, w } = s, room = new Room(l, w), spec = entry.spec, mask = s.colour, big = s.chips.length > 3;
  pcb(k, plate(l, w, 1.5), [], at.low, at.top, mask);
  onTop(k, at.top, () => {
    connections(k, s, entry, at, room, { wide: big ? 1.3 : 1.05, deep: 1.5 });
    const xs = s.chips.map((c) => c[0]), first = min(...xs), last = max(...xs), [inn, out] = [entry.ports.in.padsAt, entry.ports.out.padsAt];
    s.chips.forEach(([x, y, a, b, h]) => {
      if (big) mosfet(k, x, y, a, b * 1.06, h, { tab: true, turn: x === first ? 90 : -90, mark: ['N-FET', `${figure(spec.maxV)} V`] });
      else mosfet(k, x, y, a, b * 0.86, h, { mark: ['N-FET', `${figure(spec.maxV)} V`], turn: 90 });
      room.take(x, y, a, b);
    });
    for (const p of inn) river(k, room, [[p[0] + 2.4, p[1]], [big ? -19.5 : first - 6.6, p[1]]], big ? 3.6 : 1.6, 0.5);
    for (const p of out) river(k, room, [[p[0] - 2.4, p[1]], [last + (big ? 5.6 : 4), p[1]]], big ? 3.6 : 1.8, 0.5);
    for (const [x, y, d, h] of s.caps) {
      elko(k, d, h + 0.2, { at: [x, y, 0], sleeve: '#1f232c', mark: ['470 µF', '63 V'], minus: 210 }); room.take(x, y, d, d);
    }
    const gx = big ? -7.4 : -4.6, gy = big ? -5.5 : 1.6;
    chip(k, gx, gy, big ? 5 : 4, big ? 4 : 3, { t: 1.5, pins: 4, mark: 'GATE' }); room.take(gx, gy, 5.2, big ? 6.4 : 5);
    if (k.near) {
      company(k, room, [gx, gy, 5, big ? 6 : 5], { most: 9, size: big ? 1.6 : 1.1, seed: 6, gap: 0.6, mask: blend(mask, '#ffffff', 0.12) });
      for (const q of [-1, 0, 1]) if (big) trace(k, [[gx + 2.6, gy + q], [gx + 5, gy + q], [first - 5, q * 9]], 0.5,
        blend(mask, '#ffffff', 0.12));
    }
    write(k, room, 'LOAD', big ? 1.7 : 1.05, [[l * 0.42, 0], [l * 0.4, w * 0.42], [l * 0.36, -w * 0.42]], { bold: true });
    write(k, room, 'SUPPLY', big ? 1.5 : 1, [[-l * 0.38, w * 0.42], [-l * 0.36, 0], [-l * 0.1, w * 0.42], [-l * 0.2, -w * 0.43]],
      { bold: true });
    write(k, room, `${figure(spec.amps)} A`, big ? 2.4 : 1.5,
      [[-l * 0.02, w * 0.4], [-l * 0.03, w * 0.36], [-l * 0.05, -w * 0.4], [-l * 0.2, 0]], { bold: true });
    if (k.near) {
      const p = firstFree(room, [[l * 0.44, w * 0.4], [l * 0.4, -w * 0.4], [-l * 0.44, -w * 0.4]], 2);
      smd(k, ...p, 1.6, 'led', { colour: '#38d26a' });
    }
  });
  if (k.near) below(k, at.low, () => {
    k.flat(rect(l * 0.62, w * 0.72, -l * 0.08, 0), ['solder', '#b9bcc2'], { layer: 1, corner: 1 });
    vias(k, steps(28, (i) => [-l * 0.08 + ((i % 7) - 3) * l * 0.08, (Math.floor(i / 7) - 1.5) * w * 0.16]), 0.9, '#8d9096');
    k.text(entry.name.split(',')[0], SILK, { y: w * 0.43, size: big ? 1.7 : 1, bold: true, fit: l * 0.6 });
  });
}

/** Sensors: the same little board, and on it whatever does the feeling */
function sensor(k, s, entry, at) {
  const { l, w } = s, room = new Room(l, w), mask = s.colour, reads = (entry.spec.type ?? '').replace('sensor ', ''),
    ring = reads === 'current', rx = 3.6, ro = 6.4, ri = 3.7, clearTop = at.high - s.t;
  pcb(k, plate(l, w, 1.4), [...s.holes.map(([x, y, d]) => [x, y, d + 0.9]), ...(ring ? [[rx, 0, ri * 2]] : [])], at.low, at.top, mask,
    { rings: !ring });
  for (const [x, y, d] of s.holes) room.take(x, y, d + 1.8, d + 1.8);
  const head = s.pins.signal.at[0]; room.take(head + 2.6, 0, 1.4, 8);
  onTop(k, at.top, () => {
    connections(k, s, entry, at, room); const more = blend(mask, '#ffffff', 0.14);
    ({ gyro, distance, hall, temperature, current })[reads]?.();
    if (k.near && !ring) {
      const c = [-3.4, -3.6];
      if (room.free(c[0], c[1], 3.4, 3.2)) {
        chip(k, c[0], c[1], 2.9, 1.7, { t: 1, pins: 3, pitch: 0.95 }); room.take(c[0], c[1], 3.2, 3);
      } company(k, room, [c[0], c[1], 3.2, 3], { most: 5, size: 1.1, seed: 5, gap: 0.5, mask: more });
    }
    if (k.near) for (const i of [-1, 0, 1]) trace(k, [[head + 1.3, i * 2.54], [head + 3.6, i * 2.54], [head + 5, i * 1.5]], 0.4, more);
    const name = { gyro: 'GYRO', distance: 'LASER 2 m', hall: 'HALL', temperature: 'TEMP', current: '200 A' }[reads] ?? reads.toUpperCase();
    write(k, room, name, 1.25, [[-4.2, 6.6], [-4.2, -6.7], [3.4, -6.6], [3.4, 6.6], [2, 6.8]], { bold: true });

    function gyro() {
      const [x, y] = s.chips[0]; chip(k, x, y, 5, 5, { t: s.chips[0][4], pins: 'qfn', mark: ['IMU', '6 axes'] });
      room.take(x, y, 5.2, 5.2); company(k, room, [x, y, 5, 5], { most: 9, size: 1.1, seed: 2, gap: 0.6, mask: more });
      if (!k.near) return;
      const o = [9.4, -1.6], line = (a, b) => k.line([a, b], 0.2, SILK, { layer: 3 }); line(o, [o[0] + 2, o[1]]);
      line(o, [o[0], o[1] + 2.4]); k.sign('ring', SILK, { x: o[0], y: o[1], size: 1 });
      k.text('X', SILK, { x: 11.1, y: -2.6, size: 0.8 }); k.text('Y', SILK, { x: 8.5, y: 0.6, size: 0.8 });
      k.text('Z', SILK, { x: 8.4, y: -2.4, size: 0.8 }); room.take(9.8, -0.8, 4, 4.6);
    }
    function distance() {                                    // it looks out along +y
      const x = 3.6, y = 4.2, a = 9.4, b = 5.4, h = min(5.4, clearTop);
      k.block([x - a / 2, y - b / 2, 0], [x + a / 2, y + b / 2 + 0.6, h], ['nylon-glass', '#141518'], { bevel: 0.35 });
      room.take(x, y, a, b + 2);
      k.on({ at: [x, y + b / 2 + 0.6, h / 2], out: [0, 1, 0], up: [0, 0, 1] }, () => [[-2.3, 1.75], [2.4, 1.35]].forEach(([px, r], i) => {
        k.tube(r + 0.45, r, -0.1, 0.4, ['nylon-glass', '#1f2024'], { bevel: 0.12, n: k.fine(26, 10) });
        k.ring(0, r, ['dark', i ? '#2a0d10' : '#0a0b12'], { layer: 1 });
        k.lathe([[r * 0.98, 0], [r * 0.8, 0.22], [r * 0.4, 0.36], [0, 0.4]],
          i ? { stuff: 'clear', colour: '#ff9a8a', param: 0.35 } : { stuff: 'clear', colour: '#b9a8ff', param: 0.35 },
          { axis: 'z', crease: 80, bevel: 0, n: k.fine(22, 8) });
      }));
      k.on({ at: [x, y, h] }, () => {
        k.sign('warning', ['ink', '#f0c419'], { x: -2.8, y: 0.2, size: 2.4 });
        if (k.near) k.text('LASER', ['ink', '#c9cace'], { x: 1.2, y: 0.5, size: 1.1, fit: 4.4 });
      });
      chip(k, x, -3.6, 4, 3, { t: 1.3, pins: 4, pitch: 0.8 }); room.take(x, -3.6, 4.4, 5);
      company(k, room, [x, -3.6, 4, 4.6], { most: 6, size: 1.1, seed: 7, gap: 0.5 });
    }
    function hall() {
      standingThree(k, 9.2, 0, { tall: min(7, clearTop - 0.05), high: 4, turn: 90, mark: 'HALL' });
      room.take(9.2, 0, 3.6, 5.4); trimmer(k, 2.8, 3.2, 6.2, 4.6); room.take(2.8, 3.2, 6.4, 6.4);
      chip(k, 2.6, -4, 4.8, 3.4, { t: 1.4, pins: 4, pitch: 1.2 }); room.take(2.6, -4, 5, 6);
      if (k.near) { smd(k, -4, 6.4, 1.6, 'led', { colour: '#ff4a2e' }); room.take(-4, 6.4, 2, 1.2); }
    }
    function temperature() {                                 // a glass bead on two bent wires, over the edge that touches the motor
      const z = 2.6;
      if (k.near) for (const i of [-1, 1]) k.pipe([[4, i * 1.27, 0], [4, i * 1.27, 1.6], [5.2, i * 1.2, z], [8.6, i * 0.5, z]], 0.24,
        'solder', { sides: 7, step: 0.7 });
      k.on({ at: [9.4, 0, z], out: [1, 0, 0] },
        () => k.lathe([[0.2, -1.6], [0.9, -1.1], [1.25, 0], [0.95, 1.1], [0, 1.55]], ['polyurethane', '#1d1510'],
        { axis: 'z', crease: 80, bevel: 0, n: k.fine(20, 8) }));
      room.take(7.4, 0, 8, 3.6);
      const tall = clearTop - 0.05; elko(k, 5, tall, { at: [-0.4, 3.6, 0], sleeve: '#1d2a55', minus: 30 });
      room.take(-0.4, 3.6, 5.4, 5.4); chip(k, 1.4, -4.4, 4.4, 3, { t: 1.3, pins: 4, pitch: 1.05 });
      room.take(1.4, -4.4, 4.8, 5);
      if (k.near) k.flat([circle(2.6, 26, 9.4, 0), circle(2.3, 26, 9.4, 0)], SILK, { layer: 2 });
    }
    function current() {                                     // the cable goes through the ring and through the board
      const h = min(clearTop, 7);
      k.lathe([[ri, -s.t - 0.0], [ri + 0.0, h, 0.6], [ro, h, 0.8], [ro, 0.05]], ['nylon-glass', '#1a1b1f'],
        { axis: 'z', bevel: 0.3, u: rx, n: k.fine(48, 14) });
      k.lathe([[ri, h * 0.96], [ri, -s.t]], ['nylon-glass', '#1a1b1f'], { axis: 'z', u: rx, inside: true, bevel: 0, n: k.fine(40, 12) });
      k.on({ at: [rx, 0, h] }, () => {
        k.arcText(`${/\d+ A/.exec(entry.name)?.[0] ?? 'AMPS'}`, ['ink', '#e8e6de'],
          { r: (ri + ro) / 2, size: 1.35, bold: true, space: 0.1 });
        if (k.near) k.on({ turn: -90 }, () => k.sign('arrow', ['ink', '#e8e6de'], { x: 0, y: (ri + ro) / 2, size: 1.8 }));
      });
      room.take(rx, 0, ro * 2, ro * 2); if (!k.near) return;
      k.block([-4.9, -2, 0], [-2.7, 2, 1.2], 'chip', { bevel: 0.1 }); room.take(-3.8, 0, 2.4, 4.2);
      for (const [x, y, t] of [[-4, 4.4, 90], [-5.8, 4.4, 90], [-4, -4.4, 90], [-5.8, -4.4, 90]]) {
        smd(k, x, y, 1.6, t && x < -5 ? 'resistor' : 'capacitor', { turn: 90 }); room.take(x, y, 1, 1.8);
      }
    }
  });
  if (k.near) below(k, at.low,
    () => k.text(entry.name, SILK, { x: ring ? 7 : 0, y: ring ? 6.4 : -3, size: 1.2, bold: true, fit: ring ? 8 : l * 0.8 }));
}

/** A microcontroller board: a processor, a socket for programming it, six plugs like those of a receiver */
function brain(k, s, entry, at) {
  const { l, w } = s, room = new Room(l, w, 0.5), mask = s.colour, [a, b, c] = s.chips, more = blend(mask, '#ffffff', 0.13);
  pcb(k, plate(l, w, 1.6), [], at.low, at.top, mask);
  onTop(k, at.top, () => {
    connections(k, s, entry, at, room, { names: false, base: ['nylon-glass', '#141416'] });
    for (const [name, p] of Object.entries(s.pins)) {
      const n = name === 'power' ? '5V' : name.replace('ch', ''); const y = p.at[1] + (p.at[1] < 0 ? 2.6 : -2.6);
      if (k.near && room.free(p.at[0], y, 1.6, 1.5)) {
        k.text(n, SILK, { x: p.at[0], y, size: 1.3, bold: true }); room.take(p.at[0], y, 1.6, 1.5);
      }
    }
    const x = a[0] - 1; quad(k, x, 0, 6.6, 8, { t: a[4], mark: ['MCU', '32 bit'] }); room.take(x, 0, 8.6, 8.6);
    k.on({ at: [l / 2 - 3.1, 0, 0] }, () => usbSocket()); room.take(l / 2 - 3.2, 0, 7.4, 9.4);
    k.block([c[0] - 1.6, -1.25, 0.05], [c[0] + 1.6, 1.25, 0.95], 'stainless', { bevel: 0.15, corner: 0.3 });
    room.take(c[0], 0, 3.4, 2.7); if (!k.near) return;
    k.on({ at: [c[0], 0, 0.95] }, () => k.text('16.0', ['ink', '#4d5056'], { size: 0.8 }));
    // the button that starts it again
    const bx = -l / 2 + 2.6, by = 3;
    k.block([bx - 1.6, by - 1.5, 0], [bx + 1.6, by + 1.5, 1.3], 'stainless', { bevel: 0.15 });
    k.rod(0.85, 1.2, 1.9, ['nylon', '#e8e4d8'], { axis: 'z', u: bx, v: by, bevel: 0.15, n: 18 });
    room.take(bx, by, 3.6, 3.4); k.text('RST', SILK, { x: bx + 0.2, y: 5.6, size: 0.8 });
    company(k, room, [x, 0, 8.4, 8.4], { most: 12, size: 1, seed: 9, gap: 0.35, mask: more });
    for (const [i, col] of ['#38d26a', '#ffb020'].entries()) { smd(k, 9, 2.6 - i * 5.2, 1.2, 'led', { colour: col, turn: 90 }); }
    for (const e of [-1, 1]) for (let i = 0; i < 5; i++) trace(k,
      [[x - 2.4 + i * 1.2, e * 4.3], [x - 2.4 + i * 1.2, e * 4.9], [-6.6 + i * 4, e * 6]], 0.28, more);
  });
  if (k.near) below(k, at.low, () => {
    k.text('6 channels, 5 V', SILK, { y: 1.4, size: 1.5, bold: true });
    k.text('plus in the middle, signal beside it', SILK, { y: -1.4, size: 0.9 });
  });
  function usbSocket() {
    const shell = softRect(8.9, 3.2, 1.5, k.fine(5, 2), 0, 1.65), inside = softRect(8.2, 2.5, 1.15, k.fine(5, 2), 0, 1.65);
    k.prism([shell, inside], -3.6, 3.6, 'stainless', { axis: 'x', bevel: 0.08, crease: 50 });
    k.prism([inside], -3.4, k.near ? -1.6 : 3.2, 'dark', { axis: 'x', bevel: 0, crease: 50 }); if (!k.near) return;
    k.block([-2, -3.1, 1.3], [2.9, 3.1, 2], ['nylon-glass', '#1a1b1e'], { bevel: 0.1 });
    for (const e of [-1, 1]) for (const px of [-2.2, 1.4]) k.block([px - 0.6, e * 4.45 - 0.2, 0], [px + 0.6, e * 4.45 + 0.45, 0.8], 'solder',
      { bevel: 0.15 });
  }
}
