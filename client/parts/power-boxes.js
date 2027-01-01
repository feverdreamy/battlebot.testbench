// What sits in a box of its own: receivers, links to pull out, switches, fuses, lights, contactors, limit switches, slip rings.
import { circle, clamp, hex, rect } from './kit.js';
import { lead, metric, screw, shrink } from './bits.js';
import { RED, WIRES, figure, fresh, gland, lightness, plate, shadeOf, softRect, steps, stud, wires } from './power-common.js';

const { PI, abs, cos, max, min, round, sin, sqrt } = Math;
const PALE = ['ink', '#e6e4dc'], DARK = ['ink', '#17181b'], GOLD = 'gold';
const clear = (colour, param) => ({ stuff: 'clear', colour, param });
const facing = (k, at, out, up, draw) => k.on({ at, out, up }, draw);

/** The cable stubs of a part that has one at each end, with a gland where they come out. surface(y): how far from the middle the box ends there */
function cables(k, entry, od, surface, { root = 1, foot = 0.8, long = od * 1.4, print = null } = {}) {
  for (const port of [entry.ports.in, entry.ports.out].filter(Boolean)) {
    const way = port.dir[0];
    for (const tip of port.padsAt) k.on({ at: [way * (surface(tip[1]) - 0.05), tip[1], tip[2]], out: port.dir },
      () => gland(k, od * foot, od / 2 + 0.1, long));
    wires(k, port, od, { from: way * (surface(port.padsAt[0][1]) - root), print });
  }
}

/** A receiver: a small case that snaps together, three rows of gold pins looking out of its end, two aerials with bare tips */
export function receiver(k, s, entry) {
  const { l, w, h, ch } = s, x = l / 2, deep = min(7, l * 0.2), pitch = (w * 0.84) / (ch + 1),
    slot = (i) => entry.ports[i === ch ? 'power' : `ch${i + 1}`].at[1], n = ch + 1,
    colour = s.colour ?? (ch <= 4 ? '#26282c' : ch <= 7 ? '#3b3e44' : '#1b1c1f'), abs_ = ['abs', colour],
    accent = ch <= 4 ? '#d8a01c' : ch <= 7 ? '#2f7fd0' : '#d8541c',
    r = min(1.6, h * 0.16), outer = softRect(w, h, r, k.fine(4, 1)), mouth = rect(w * 0.88, h * 0.76);
  k.prism(outer, -x, x - deep, abs_, { axis: 'x', bevel: [0.5, 0] });
  k.prism([outer, mouth.map((p) => [...p, 0.3])], x - deep, x, abs_, { axis: 'x', bevel: [0, 0.3] });
  k.on({ at: [x - deep, 0, 0], out: [1, 0, 0], up: [0, 0, 1] }, () => k.panel(0, 0, w * 0.88, h * 0.76, ['nylon-glass', '#121214'], { layer: 1 }));
  for (let i = 0; i < n; i++) for (const j of [-1, 0, 1]) k.move(x - deep, slot(i), j * h * 0.24,
    () => k.stamp(`rx pin ${deep}`, (own) => own.prism(rect(0.6, 0.6), -0.2, deep - 0.6, GOLD, { axis: 'x', bevel: 0.16 })));
  if (k.near) {
    // a rib between every two sockets, above and below; the notch that keeps a plug from going in the wrong way round
    for (let i = 0; i <= n; i++) for (const side of [-1, 1]) {
      const y = slot(0) + (i - 0.5) * pitch;
      k.block([x - deep, y - 0.2, side > 0 ? h * 0.3 : -h * 0.385], [x - 0.5, y + 0.2, side > 0 ? h * 0.385 : -h * 0.3], abs_,
        { bevel: 0.08 });
    }
    // the seam between the halves, and the two clips that hold them
    const z = -h * 0.14; for (const side of [-1, 1]) facing(k, [-deep * 0.1, side * (w / 2), z], [0, side, 0], [0, 0, 1], () => {
      k.panel(0, 0, l - 2, 0.16, ['dark', shadeOf(colour, 0.35)], { layer: 2 });
      for (const e of [-0.28, 0.24]) {
        k.panel(e * l, -h * 0.14, l * 0.1, h * 0.16, ['dark', shadeOf(colour, 0.45)], { layer: 2, round: 0.3 });
        k.panel(e * l, -h * 0.125, l * 0.085, h * 0.1, abs_, { layer: 3, round: 0.2 });
      }
    });
    facing(k, [-x, 0, z], [-1, 0, 0], [0, 0, 1], () => k.panel(0, 0, w - 2 * r, 0.16, ['dark', shadeOf(colour, 0.35)], { layer: 2 }));
  }
  k.on({ at: [0, 0, h / 2] }, () => {
    const lw = l * 0.52, lx = -l * 0.15, W = w * 0.72, big = min(W * 0.36, lw * 0.3);
    k.panel(lx, 0, lw, W, ['film', '#dfe0dd'], { round: 0.8, layer: 1 });
    k.panel(lx - lw / 2 + lw * 0.045, 0, lw * 0.09, W, ['film', accent], { layer: 2, round: 0.4 });
    k.text(`${ch}`, DARK, { x: lx - lw * 0.36, y: W * 0.16, size: big * 1.25, bold: true, align: 'left' });
    k.text('CHANNELS', DARK, { x: lx - lw * 0.36 + big * (ch > 9 ? 2.1 : 1.15), y: W * 0.1, size: big * 0.42, bold: true, align: 'left',
      fit: lw * 0.5 });
    k.text('2.4 GHz, two aerials', DARK, { x: lx - lw * 0.36, y: -W * 0.17, size: big * 0.36, align: 'left', fit: lw * 0.8 });
    k.text(`${figure(entry.spec.minV)} to ${figure(entry.spec.maxV)} V, no more`, DARK,
      { x: lx - lw * 0.36, y: -W * 0.36, size: big * 0.33, align: 'left', fit: lw * 0.8 });
    // which socket is which
    const size = min(1.5, pitch * 0.55);
    for (let i = 0; i < n; i++) k.text(i === ch ? 'B' : `${i + 1}`, i === ch ? ['ink', '#f0a24a'] : PALE,
      { x: x - deep * 0.5, y: slot(i), size, bold: true, turn: 90 });
    if (!k.near) return; k.line([[x - deep - 0.6, slot(0) - pitch * 0.4], [x - deep - 0.6, slot(ch) + pitch * 0.4]], 0.18, PALE, { layer: 2 });
    const bx = lx + lw / 2 + l * 0.055, gap = x - deep - 1 - (lx + lw / 2); if (gap < 2.4) return;
    k.on({ at: [bx, w * 0.24, 0] }, () => {
      k.ring(0, 0.95, ['dark', '#0c0d0e'], { layer: 1 }); k.rod(0.62, -0.2, 0.1, ['lit', '#35d86a'], { bevel: 0.1, n: 14 });
    });
    k.on({ at: [bx, -w * 0.2, 0] }, () => {
      k.ring(0, 1.25, ['dark', '#0c0d0e'], { layer: 1 });
      k.rod(0.95, -0.2, 0.12, ['nylon', '#c9c6bb'], { bevel: 0.15, n: 18 });
      k.text('BIND', PALE, { y: 2.3, size: 0.75 });
    });
  });
  facing(k, [0, 0, -h / 2], [0, 0, -1], [0, 1, 0], () => {
    if (!k.near) return;
    k.text('From the top in every socket: signal, plus, minus', PALE, { y: w * 0.12, size: min(1.3, w * 0.07), fit: l * 0.8 });
    k.text('Keep the bare ends of the aerials away from metal', PALE, { y: -w * 0.08, size: min(1.1, w * 0.06), fit: l * 0.8 });
  });
  for (const f of [-0.28, 0.28]) {
    const path = [[-x + 1, w * f, 0], [-x - 9, w * f, 0], [-x - 9 - l * 0.25, w * f * 1.7, 4]], bare = 0.4,
      tip = [0, 1, 2].map((c) => path[2][c] + (path[1][c] - path[2][c]) * bare);
    k.on({ at: [-x + 0.05, w * f, 0], out: [-1, 0, 0] }, () => gland(k, 1.25, 0.6, 2.6, { rings: 2 }));
    k.pipe([path[0], path[1], tip], 0.56, ['silicone', '#2b2c30'], { step: 1, sides: k.fine(8, 4) });
    k.pipe([tip, path[2]], 0.3, ['nylon', '#e3e1da'], { smooth: false, sides: k.fine(7, 4) });
  }
}

/** A plug with a loop of wire in it. While it is in, current flows; pull it out and nothing on board has any */
export function linkplug(k, s, entry) {
  const { l, w, h, lead: od } = s, spec = entry.spec, dye = s.colour ?? '#d8a21a', body = ['nylon', dye], top = h * 0.45,
    name = /XT\d+/.exec(entry.name ?? '')?.[0] ?? `${figure(spec.amps)} A`, ink = lightness(dye) > 0.42 ? DARK : PALE,
    loopTop = h * 1.25 + od * 2.6, r = l * 0.2, z = h * 1.1,
    keyed = (a, b, c, q = 0.6) => [[-a, -b, q], [a - c, -b, q], [a, -b + c, q], [a, b - c, q], [a - c, b, q], [-a, b, q]];
  // the half that stays in the machine: a tray with a raised collar, the other half sits inside it
  k.prism(keyed(l / 2, w / 2, w * 0.16, 1.2), -h / 2, h * 0.06, body, { axis: 'z', bevel: 0.35 });
  const A = l * 0.36, B = w * 0.5 - 0.35, c = w * 0.17;
  k.prism([keyed(A, B, c, 0.8), keyed(l * 0.3 + 0.16, w * 0.44 + 0.16, w * 0.15).map(([a, b]) => [a, b, 0.4])], h * 0.06, top, body,
    { axis: 'z', bevel: [0, 0.3] });
  // the plug, ribbed where fingers hold it
  k.prism(keyed(l * 0.3, w * 0.44, w * 0.15, 0.5), h * 0.1, h * 1.1, body, { axis: 'z', bevel: [0, 0.45] });
  if (k.near) {
    k.on({ at: [0, 0, top] }, () => k.flat([keyed(l * 0.3 + 0.16, w * 0.44 + 0.16, w * 0.15).map(([a, b]) => [a, b]),
      keyed(l * 0.3, w * 0.44, w * 0.15).map(([a, b]) => [a, b])], 'dark', { layer: 1, lift: -0.3 }));
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) k.block([-l * 0.2 + i * l * 0.07, side > 0 ? w * 0.42 : -w * 0.5 + 0.05,
      h * 0.56], [-l * 0.2 + i * l * 0.07 + l * 0.032, side > 0 ? w * 0.5 - 0.05 : -w * 0.42, h * 0.98], body, { bevel: 0.2 });
  }
  facing(k, [0, -w * 0.5, -h * 0.22], [0, -1, 0], [0, 0, 1], () => {
    k.text(`${figure(spec.amps)} A`, k.near ? body : ink, { size: h * 0.3, bold: true, how: k.near ? 'raised' : 'ink', x: -l * 0.22 });
    if (k.near) k.text(name, body, { size: h * 0.24, bold: true, how: 'raised', x: l * 0.2 });
  });
  facing(k, [0, w * 0.5, -h * 0.22], [0, 1, 0], [0, 0, 1],
    () => k.near && k.text(`${figure(spec.maxV)} V at most`, body, { size: h * 0.22, how: 'raised' }));
  k.on({ at: [0, 0, z] }, () => {
    const size = min(w * 0.2, l * 0.09); k.text('PULL', ink, { y: w * 0.24, size, bold: true });
    k.text('TO STOP', ink, { y: -w * 0.24, size: size * 0.8, bold: true });
  });
  // the loop, solder and sleeves at its feet
  const peak = loopTop - od / 2,
    path = [[-r, 0, z - 1], [-r, 0, z + (peak - z) * 0.45], [-r * 0.6, 0, z + (peak - z) * 0.88], [0, 0, peak],
    [r * 0.6, 0, z + (peak - z) * 0.88], [r, 0, z + (peak - z) * 0.45], [r, 0, z - 1]];
  k.pipe(path, od / 2, ['silicone', RED], { step: k.fine(0.9, 4), sides: k.fine(16, 6) });
  for (const e of [-1, 1]) {
    k.on({ at: [e * r, 0, z] },
      () => k.lathe([[od / 2, 0], [od * 0.74, 0], [od * 0.74, h * 0.14, 0.2], [od * 0.52, h * 0.2]], body,
      { axis: 'z', n: k.fine(26, 8) }));
    if (k.near) shrink(k, [[e * r, 0, z + h * 0.1], [e * r, 0, z + (peak - z) * 0.33]], od / 2 + 0.12, '#141416', { wall: 0.25 }); }
  // cups at both ends of the lower half, each wire in a sleeve of its own colour
  for (const port of [entry.ports.in, entry.ports.out]) {
    const way = port.dir[0]; port.padsAt.forEach((tip, i) => {
      const x = way * l / 2;
      k.on({ at: [x - way * 0.1, tip[1], tip[2]], out: port.dir },
        () => k.lathe([[od * 0.5, 0], [od * 0.72, 0], [od * 0.72, od * 0.4, 0.15], [od * 0.5, od * 0.5]], body,
        { axis: 'z', n: k.fine(24, 8) }));
      if (k.near) shrink(k, [[x + way * od * 0.2, tip[1], tip[2]], [x + way * od * 1.15, tip[1], tip[2]]], od / 2 + 0.02,
        i ? '#1c1c1f' : '#a81a1e', { wall: 0.22 });
    });
    wires(k, port, od, { from: way * (l / 2 - 1) });
    if (k.near) for (const [i, tip] of port.padsAt.entries()) k.on({ at: [way * l * 0.43, tip[1], h * 0.06] },
      () => k.sign(i ? 'minus' : 'plus', body, { size: w * 0.13, how: 'raised', y: 0 }));
  }
}

/** Two bars of brass and a screw that bridges them. An Allen key turns it; nothing that shakes does */
export function screwswitch(k, s, entry) {
  const { l, w, h, lead: od } = s, spec = entry.spec, body = ['delrin', s.colour ?? '#1d1f23'], shell = plate(l, w, w * 0.12), sx = l * 0.34,
    sy = w * 0.27, floor = h * 0.1, r = w * 0.24, top = h * 0.85, m = metric(r * 1.05), big = l > 30;
  k.prism(shell, -h / 2, floor, body, { axis: 'z', bevel: [0.4, 0] });
  k.prism([shell, rect(2 * sx, 2 * sy).map((p) => [...p, 0.8])], floor, h / 2, body, { axis: 'z', bevel: [0, 0.4] });
  // the bars: the left one ends under the head, the right one carries the thread
  k.block([-sx + 0.4, -w * 0.2, floor], [-0.5, w * 0.2, h * 0.42], 'brass', { bevel: 0.25 });
  k.block([0.5, -w * 0.2, floor], [sx - 0.4, w * 0.2, h * 0.42], 'brass', { bevel: 0.25 });
  if (k.near) k.block([-0.55, -w * 0.2, floor], [0.55, w * 0.2, h * 0.24], 'dark', { bevel: 0 });
  k.lathe([[r * 0.5, h * 0.42], [r * 1.02, h * 0.42], [r * 1.02, h * 0.47, 0.1], [r * 0.5, h * 0.47]], 'brass',
    { axis: 'z', n: k.fine(32, 10), closed: true });
  const key = r * 1.02;
  k.prism([circle(r, k.fine(36, 12)), hex(key)], h * 0.62, top, 'black-oxide',
    { axis: 'z', bevel: r * 0.1, caps: [false, true], crease: 40 });
  k.lathe([[r, h * 0.47], [r, h * 0.62]], k.near ? { stuff: 'black-oxide', pattern: 'knurl', pitch: 0.55 } : 'black-oxide',
    { axis: 'z', bevel: 0, n: k.fine(36, 12) });
  k.shade(0.35, () => k.prism(hex(key * 1.02), h * 0.5, h * 0.55, 'black-oxide', { axis: 'z', bevel: 0 }));
  k.on({ at: [0, 0, h / 2] }, () => {
    const size = big ? 1.9 : 1.35, y = (w / 2 + sy) / 2;
    k.text('TIGHT = ON', PALE, { y, size, bold: true, fit: l * 0.7 });
    k.text(`${figure(spec.amps)} A`, PALE, { y: -y, size, bold: true, x: -l * 0.22 });
    k.text(`${figure(spec.maxV)} V`, PALE, { y: -y, size, x: l * 0.22 });
    for (const e of [-1, 1]) for (const q of [-1, 1]) {
      const at = [e * (l / 2 - w * 0.13), q * (w / 2 - w * 0.13), 0];
      if (k.near) screw(k, big ? 'M2.5' : 'M2', { at, head: 'flat', stuff: 'zinc' });
      else k.on({ at }, () => k.ring(0, big ? 2.4 : 1.9, 'zinc', { layer: 1, n: 8 }));
    }
  });
  k.on({ at: [0, 0, -h / 2], out: [0, 0, -1], up: [0, 1, 0] },
    () => k.near && k.text('Take the key out before it moves', PALE, { size: big ? 1.7 : 1.2, fit: l * 0.8 }));
  cables(k, entry, od, () => l / 2, { foot: 0.68, long: od * 1.1 });
}

/** A battery isolator: a ribbed drum on two ears, copper inside, a red key that comes out only when it is off */
export function keyswitch(k, s, entry) {
  const { l, w, h, lead: od } = s, R = w / 2, spec = entry.spec, black = ['nylon-glass', '#222327'], red = ['nylon', '#c3271e'],
    face = h * 0.3, top = h * 1.25;
  k.prism([[...steps(k.fine(9, 4), (i, t) => {
    const a = -PI / 2 + t * PI; return [l / 2 - 7 + 7 * cos(a), 7 * sin(a) * 1.0];
  }), [w * 0.3, w * 0.34], [-w * 0.3, w * 0.34], ...steps(k.fine(9, 4), (i, t) => { const a = PI / 2 + t * PI;
  return [-l / 2 + 7 + 7 * cos(a), 7 * sin(a)]; }), [-w * 0.3, -w * 0.34], [w * 0.3, -w * 0.34]],
    ...[-1, 1].map((e) => circle(2.2, k.fine(20, 8), e * l * 0.42, 0))], -h / 2, -h / 2 + 4, black, { axis: 'z', bevel: [0.2, 0.7] });
  if (k.near) for (const e of [-1, 1]) k.on({ at: [e * l * 0.42, 0, -h / 2 + 4] },
    () => k.tube(3.6, 2.25, -0.5, 0.35, 'zinc', { bevel: 0.15, n: 24 }));
  // the drum, ribs all round it except where the cables go in
  k.lathe([[0, -h / 2], [R - 1.4, -h / 2], [R - 1.4, face - 4], [R, face - 4, 0.5], [R, face, 1.2], [R * 0.86, face + 0.0],
    [R * 0.84, face - 0.9], [0, face - 0.9]], black, { axis: 'z', n: k.fine(72, 22), crease: 35, bevel: 0.3 });
  if (k.near) k.on({}, () => {
    for (let i = 0; i < 44; i++) {
      const a = (i * 2 * PI) / 44, y = R * sin(a); if (abs(y) < od * 1.5) continue;
      k.on({ at: [0, 0, 0], turn: (a * 180) / PI },
        () => k.block([R - 1.6, -0.65, -h / 2 + 3.6], [R - 0.15, 0.65, face - 4.2], black, { bevel: 0.35 }));
    }
  });
  // the dial: which way is on
  k.on({ at: [0, 0, face - 0.9] }, () => {
    k.ring(R * 0.54, R * 0.82, ['film', '#1a1b1e'], { layer: 1 }); const q = R * 0.68;
    for (const e of [-1, 1]) k.on({ turn: e > 0 ? 0 : 180 }, () => {
      k.flat(ringPart(R * 0.57, R * 0.8, -20, 20), ['ink', '#c3271e'], { layer: 2 });
      k.text('ON', PALE, { x: q, size: R * 0.13, bold: true, turn: 90, layer: 6 });
    });
    k.arcText('OFF', PALE, { r: q, size: R * 0.13, bold: true, angle: 90 });
    k.on({ turn: 180 }, () => k.arcText(`${figure(spec.amps)} A  ${figure(spec.maxV)} V`, PALE, { r: q, size: R * 0.1, angle: 90 }));
  });
  k.lathe([[R * 0.34, face - 1], [R * 0.52, face - 1], [R * 0.5, h * 0.52, 0.4], [R * 0.46, h * 0.56, 0.3], [R * 0.34, h * 0.56]], black,
    { axis: 'z', n: k.fine(48, 14) });
  k.rod(R * 0.345, face - 1, h * 0.5, 'dark', { axis: 'z', bevel: 0, n: k.fine(36, 12) });
  // the key: a stem with a cross pin, a paddle with grips, an arrow
  k.rod(R * 0.31, h * 0.3, h * 0.64, red, { axis: 'z', bevel: 0.4, n: k.fine(40, 12) }); const X = R * 0.95, t = R * 0.2;
  k.prism([[-X, h * 0.66, 2], [-X * 0.3, h * 0.57, 1.5], [X * 0.3, h * 0.57, 1.5], [X, h * 0.66, 2], [X, top, 4], [-X, top, 4]], -t * 0.62,
    t * 0.62, red, { axis: 'y', bevel: 1.1 });
  for (const e of [-1, 1]) k.block([min(e * X, e * X * 0.46), -t, h * 0.7], [max(e * X, e * X * 0.46), t, top - 1.6], red,
    { axis: 'y', bevel: 1.2, corner: 3 });
  if (k.near) for (const e of [-1, 1]) for (const side of [-1, 1]) for (let i = 0; i < 4; i++) k.block([e * X * 0.72 - 6 + i * 3.4,
    side > 0 ? t - 0.4 : -t - 0.35, h * 0.78], [e * X * 0.72 - 4.4 + i * 3.4, side > 0 ? t + 0.35 : -t + 0.4, top - 4.4], red,
    { bevel: 0.35, axis: 'y' });
  for (const side of [-1, 1]) facing(k, [0, side * t * 0.62, (h * 0.6 + top) / 2 + 1], [0, side, 0], [0, 0, 1], () => {
    k.text('OFF: TURN', PALE, { y: 2.4, size: 1.7, bold: true, fit: X * 0.8 });
    k.text('AND PULL', PALE, { y: -0.8, size: 1.7, bold: true, fit: X * 0.8 });
  });
  cables(k, entry, od, (y) => sqrt((R - 1.4) ** 2 - y * y), { foot: 0.74, long: od * 0.9, root: 2 });
}
function ringPart(r0, r1, from, to) {
  const n = 10, at = (r, a) => [r * cos((a * PI) / 180), r * sin((a * PI) / 180)];
  return [...steps(n, (i, t) => at(r1, from + (to - from) * t)), ...steps(n, (i, t) => at(r0, to - (to - from) * t))];
}

/** A strip that melts, bolted between two studs under a clear cover, in the plus line; beside it the bar that carries minus through */
export function stripfuse(k, s, entry) {
  const { l, w, h, lead: od } = s, spec = entry.spec, tint = s.colour ?? '#d8842a', black = ['nylon-glass', '#232428'],
    y = Math.sign(entry.ports.in.padsAt[0][1]) * w * 0.22, deck = h * 0.02, m = metric(w * 0.12 * 2 * 0.62), X = l * 0.33,
    zl = entry.ports.in.at[2], flats = m.hex[0], nutHigh = min(m.nut, h * 0.2);
  // the tray: feet, a floor, a wall between the poles, ends with a notch for every cable
  k.block([-l / 2, -w / 2, -h / 2], [l / 2, w / 2, -h * 0.16], black, { axis: 'z', bevel: 0.6, corner: 2.4 });
  k.block([-l / 2 + 1.2, -w / 2 + 1, -h * 0.2], [l / 2 - 1.2, w / 2 - 1, deck], black, { axis: 'z', bevel: 0.4, corner: 2 });
  k.block([-l * 0.44, -w * 0.03, deck - 0.2], [l * 0.44, w * 0.03, h * 0.3], black, { bevel: 0.35 });
  if (k.near) for (const e of [-1, 1]) k.on({ at: [e * l * 0.44, 0, deck] }, () => {
    k.tube(w * 0.08, w * 0.045, -0.2, 0.5, black, { bevel: 0.15, n: 20 }); k.ring(0, w * 0.045, 'dark', { layer: 1 });
  });
  // the strip: wide at its ends, narrow in the middle where it goes first
  const a = l * 0.44, b = w * 0.13, neck = b * (0.32 + 0.2 * min(1, spec.amps / 300)),
    holes = [-1, 1].map((e) => circle(m.d * 0.55, k.fine(20, 8), e * X, y));
  k.prism([[[-a, y - b, 0.8], [-l * 0.13, y - b, 1], [-l * 0.07, y - neck, 1], [l * 0.07, y - neck, 1], [l * 0.13, y - b, 1],
    [a, y - b, 0.8], [a, y + b, 0.8], [l * 0.13, y + b, 1], [l * 0.07, y + neck, 1], [-l * 0.07, y + neck, 1], [-l * 0.13, y + b, 1],
    [-a, y + b, 0.8]], ...holes], deck, h * 0.1, ['zinc', '#c9ccd0'], { axis: 'z', bevel: 0.12 });
  k.block([-a, -y - w * 0.09, deck], [a, -y + w * 0.09, h * 0.12], ['copper', null], { bevel: 0.25, corner: 0.8, axis: 'z' });
  for (const e of [-1, 1]) for (const [q, metal] of [[y, 'zinc'], [-y, 'brass']]) k.on({ at: [e * X, q, h * (q === y ? 0.1 : 0.12)] }, () => {
    k.lathe([[m.d * 0.5, m.d * 0.16], [m.d * 1.02, m.d * 0.16, 0.12], [m.d * 1.02, 0]], 'zinc',
      { axis: 'z', bevel: 0.1, n: k.fine(24, 8) });
    k.on({ turn: 17 + e * 9 + q },
      () => k.prism([hex(flats * 0.94), circle(m.d * 0.5, k.fine(16, 6))], m.d * 0.16, m.d * 0.16 + nutHigh, metal,
      { axis: 'z', bevel: flats * 0.05 }));
    stud(k, m.d, m.pitch, 0, h * 0.3, metal);
  });
  // lugs on the cables, pressed on, under a sleeve
  for (const port of [entry.ports.in, entry.ports.out]) {
    const way = port.dir[0]; port.padsAt.forEach((tip, i) => {
      const x = way * l * 0.42, end = way * (l / 2 + od * 0.55);
      k.block([min(way * X, x), tip[1] - w * 0.085, h * 0.1], [max(way * X, x), tip[1] + w * 0.085, h * 0.1 + 0.55], 'solder',
        { bevel: 0.12 });
      k.on({ at: [x - way * 0.6, tip[1], zl], out: port.dir },
        () => k.lathe([[0, 0], [od * 0.46, 0, 0.3], [od * 0.56, od * 0.3], [od * 0.56, od * 1.1]], 'solder',
        { axis: 'z', n: k.fine(20, 7) }));
      shrink(k, [[x + way * od * 0.5, tip[1], zl], [end + way * od * 0.5, tip[1], zl]], od / 2 + 0.06, i ? '#1c1c1f' : '#a81a1e',
        { wall: 0.3 });
    });
    wires(k, port, od, { from: way * l * 0.44, print: null });
  }
  // the window
  const cx = l * 0.17, cy = w * 0.2, glass = clear(tint, 0.42), t = 0.9;
  k.block([-cx, y - cy, h * 0.12], [cx, y + cy, h / 2], glass, { bevel: 0.6, corner: 1.2, axis: 'z' });
  if (k.near) {
    k.block([-cx + 0.9, y - cy + 0.9, h * 0.1], [cx - 0.9, y + cy - 0.9, h / 2 - 1], clear(tint, 0.16), { bevel: 0.4, axis: 'z' });
    for (const e of [-1, 1]) k.block([e * cx - (e < 0 ? 1.4 : 0), y - cy * 0.5, h * 0.1],
      [e * cx + (e > 0 ? 1.4 : 0), y + cy * 0.5, h * 0.24], glass, { bevel: 0.2 });
  }
  k.on({ at: [0, y, h / 2] }, () => {
    k.text(`${figure(spec.amps)} A`, PALE, { size: min(cy * 0.62, cx * 0.5), bold: true, y: cy * 0.18 });
    if (k.near) k.text(`slow, ${figure(spec.maxV)} V`, PALE, { size: cy * 0.24, y: -cy * 0.56, fit: cx * 1.7 });
  });
  facing(k, [0, -w / 2, -h * 0.33], [0, -1, 0], [0, 0, 1], () => {
    k.text(`Fuse ${figure(spec.amps)} A   ${figure(spec.maxV)} V   ${figure(spec.seconds)} s at twice that`, PALE,
      { size: min(2, h * 0.15), fit: l * 0.85 });
  });
}

/** A light: a row of diodes on white board in an aluminium channel, coloured cover over them, black ends */
export function lightbar(k, s, entry) {
  const { l, w, h } = s, tint = s.colour ?? '#ff3b2a', cap = min(1.8, l * 0.07), x = l / 2 - cap, W = w / 2, floor = -h * 0.12,
    n = max(1, round((2 * x) / 7)), white = lightness(tint) > 0.85, t = 0.8;
  const alu = fresh(k, ['anodised', '#8f949c']);
  k.prism([[-W, -h / 2, 0.4], [-W * 0.3, -h / 2], [-W * 0.3, -h / 2 + 0.5], [W * 0.3, -h / 2 + 0.5], [W * 0.3, -h / 2], [W, -h / 2, 0.4],
    [W, 0, 0.3], [W - t, 0, 0.2], [W - t, floor], [-W + t, floor], [-W + t, 0, 0.2], [-W, 0, 0.3]], -x, x, alu,
    { axis: 'x', bevel: 0.1, grain: 'along', crease: 30 });
  k.on({ at: [0, 0, floor] }, () => {
    k.block([-x + 0.2, -W + t + 0.2, 0], [x - 0.2, W - t - 0.2, 0.4], ['mask', '#eceae2'], { bevel: 0.05 });
    for (let i = 0; i < n; i++) k.move((i - (n - 1) / 2) * ((2 * x) / n), 0, 0.4, () => {
      k.block([-1.5, -1.3, 0], [1.5, 1.3, 0.7], ['nylon', '#f3efe0'], { bevel: 0.12 });
      k.on({ at: [0, 0, 0.7] }, () => k.panel(0, 0, 2.3, 2, ['lit', white ? '#fff2d6' : tint], { round: 0.7, layer: 1 }));
    });
  });
  k.prism([[-W + 0.15, 0], [W - 0.15, 0], [W * 0.9, h * 0.22, 0.6], [W * 0.5, h * 0.44, 1.2], [W * 0.18, h / 2, 1], [-W * 0.18, h / 2, 1],
    [-W * 0.5, h * 0.44, 1.2], [-W * 0.9, h * 0.22, 0.6]], -x, x, clear(tint, white ? 0.3 : 0.42),
    { axis: 'x', bevel: 0.05, crease: 50, grain: 'along' });
  const end = [[-W, -h / 2, 0.8], [W, -h / 2, 0.8], [W, 0.2, 0.5], [W * 0.9, h * 0.25, 0.6], [W * 0.5, h * 0.46, 1], [W * 0.18, h / 2, 1],
    [-W * 0.18, h / 2, 1], [-W * 0.5, h * 0.46, 1], [-W * 0.9, h * 0.25, 0.6], [-W, 0.2, 0.5]];
  for (const e of [-1, 1]) {
    k.prism(end, min(e * x, e * l / 2), max(e * x, e * l / 2), ['nylon-glass', '#1c1d20'], { axis: 'x', bevel: 0.3 });
    if (k.near) screw(k, 'M1.6', { at: [e * (l / 2 - 0.1), 0, h * 0.16], out: [e, 0, 0], head: 'pan', stuff: 'zinc' });
  }
  const od = min(1.4, h * 0.4);
  k.on({ at: [-l / 2 + 0.05, 0, entry.ports.in.at[2]], out: [-1, 0, 0], up: [0, 0, 1] },
    () => k.prism(softRect(od * 2.7, od * 1.6, od * 0.7, 3), 0, 1.6, ['rubber', '#151517'], { bevel: 0.3 }));
  wires(k, entry.ports.in, od, { from: -l / 2 + 1, strip: 1.8 });
  for (const side of [-1, 1]) facing(k, [0, side * W, -h * 0.25], [0, side, 0], [0, 0, 1],
    () => k.near && k.text(`${figure(entry.spec.minV)} to ${figure(entry.spec.maxV)} V   ${figure(entry.spec.watts)} W`, DARK,
    { size: h * 0.18, fit: l * 0.8 }));
}

/** A relay for a whole machine: a coil in a steel can, a black cap with a wall between its poles, four studs */
export function contactor(k, s, entry) {
  const { l, w, h, stud: bolt } = s, R = w / 2, spec = entry.spec, foot = -h / 2, b = h / 2 - bolt * 1.6, seam = b - h * 0.2,
    black = ['nylon-glass', '#232428'], m = metric(bolt), steel = ['zinc', '#c3c6cb'], big = spec.amps >= 200, r = R * 0.96,
    coil = entry.ports.coil;
  // a stamped foot with slots, a drawn can with a rolled edge
  k.prism([plate(l, w * 0.35, 4), ...[-1, 1].map((e) => softRect(l * 0.07, w * 0.08, w * 0.04, 4, e * l * 0.42, 0))], foot, foot + 2.5,
    steel, { axis: 'z', bevel: 0.3 });
  k.lathe([[0, foot + 0.3], [r - 2, foot + 0.3], [r, foot + 2.6, 1.6], [r, seam - 3], [r, seam - 1]], steel,
    { axis: 'z', n: k.fine(72, 20), crease: 40, bevel: 0.2 });
  k.lathe([[r - 1, seam - 2.6], [R - 0.1, seam - 2.2, 0.6], [R - 0.1, seam + 0.4, 0.6], [r - 1, seam + 0.6]], steel,
    { axis: 'z', n: k.fine(72, 20), crease: 60 });
  // the cap
  k.lathe([[R * 0.95, seam + 0.2], [R * 0.955, b - 2], [R * 0.92, b, 1.2], [0, b]], black, { axis: 'z', n: k.fine(72, 20), crease: 40, bevel: 0.6 });
  if (k.near) for (let i = 0; i < (big ? 30 : 24); i++) k.on({ turn: (i * 360) / (big ? 30 : 24) + 6 },
    () => k.block([R * 0.945, -0.9, seam + 1.2], [R * 0.985, 0.9, b - 3], black, { bevel: 0.4 }));
  k.prism([[-R * 0.93, b - 1], [R * 0.93, b - 1], [R * 0.88, h / 2 - 1.4, 2.5], [-R * 0.88, h / 2 - 1.4, 2.5]], -R * 0.055, R * 0.055, black,
    { axis: 'x', bevel: 0.6 });
  for (const e of [-1, 1]) k.block([min(e * R * 0.05, e * R * 0.84), -R * 0.05, b - 1],
    [max(e * R * 0.05, e * R * 0.84), R * 0.05, b + bolt * 0.62], black, { bevel: 0.5 });
  [entry.ports.in, entry.ports.out].forEach((port) => port.padsAt.forEach(([x, y], i) => k.on({ at: [x, y, b] }, () => {
    const base = bolt * 0.95;
    k.tube(min(base + bolt * 0.4, R * 0.3), bolt * 0.5, -0.4, bolt * 0.18, black, { bevel: 0.3, n: k.fine(32, 10) });
    k.rod(base, 0, bolt * 0.3, 'copper', { bevel: 0.25, n: k.fine(32, 10) }); const z = bolt * 0.3;
    if (k.near) k.tube(bolt * 0.86, bolt * 0.52, z, z + bolt * 0.14, 'spring-steel', { bevel: 0.1, n: 26 });
    k.on({ turn: 11 + x * 3 + y * 5 },
      () => k.prism([hex(m.hex[0]), circle(bolt * 0.5, k.fine(18, 6))], z + bolt * 0.14, z + bolt * 0.14 + bolt * 0.62, 'brass',
      { bevel: m.hex[0] * 0.05 }));
    stud(k, bolt, m.pitch, 0, h / 2 - b, 'copper');
    k.on({ at: [0, (i ? -1 : 1) * bolt * 1.72, 0] }, () => abs(y) + bolt * 2.2 < R * 0.9 && k.sign(i ? 'minus' : 'plus', PALE, { size: bolt * 0.6 }));
  })));
  // a label round the can
  const hi = seam - 3 - (foot + 3); k.on({ at: [0, -r, foot + 3 + hi / 2], out: [0, -1, 0], up: [0, 0, 1] }, () => {
    const W = r * 1.5, H = hi * 0.72, lift = k.near ? 0.015 : r * 0.03, o = { wrap: r, lift };
    k.panel(0, 0, W, H, ['film', big ? '#1f3f7c' : '#e4e2da'], { ...o, layer: 1 });
    const ink = big ? PALE : DARK, t = o; k.panel(0, H * 0.44, W, H * 0.12, ['film', '#d8a21a'], { ...o, layer: 2 });
    k.text(`${figure(spec.amps)} A`, ink, { ...t, y: H * 0.17, size: min(H * 0.26, W * 0.17), bold: true, fit: W * 0.9 });
    k.text(`${figure(spec.maxV)} V at most`, ink, { ...t, y: -H * 0.12, size: min(H * 0.11, W * 0.07), fit: W * 0.9 });
    k.text(`Coil ${figure(spec.coilV)} V  ${figure(spec.coilOhm)} ohm`, ink, { ...t, y: -H * 0.32, size: min(H * 0.11, W * 0.07), fit: W * 0.9 });
  });
  k.on({ at: [-r + 0.6, 0, coil.at[2]], out: [-1, 0, 0], up: [0, 0, 1] },
    () => k.prism(softRect(6, 4, 1.8, 3), 0, 2.6, ['rubber', '#151517'], { bevel: 0.4 }));
  wires(k, coil, 1.4, { from: -r + 1, colours: ['#2457b4', '#2457b4'], strip: 2 });
}

/** A snap switch: two halves of a case, a red plunger, a lever of spring steel, three tabs */
export function microswitch(k, s, entry) {
  const { l, w, h } = s, spec = entry.spec, dye = s.colour ?? '#1b1c1f', body = ['phenolic', dye], W = w / 2, lo = -h / 2, hi = h * 0.3,
    holes = [-1, 1].map((e) => circle(h * 0.11, k.fine(22, 8), e * l * 0.24, -h * 0.3)), print = lightness(dye) > 0.4 ? DARK : PALE,
    out = (q) => [[-l / 2 + q, lo + q, 0.8], [l / 2 - q, lo + q, 0.8], [l / 2 - q, hi - q, 0.8], [-l / 2 + q, hi - q, 0.8]];
  // seen from -y: two halves, the seam between them a little deeper
  k.prism([out(0), ...holes], -W, -0.12, body, { axis: 'y', bevel: [0.35, 0.12] });
  k.prism([out(0), ...holes], 0.12, W, body, { axis: 'y', bevel: [0.12, 0.35] });
  if (k.near) k.prism([out(0.25), ...holes], -0.2, 0.2, 'dark', { axis: 'y', bevel: 0, caps: [false, false] });
  else k.prism([out(0.1), ...holes], -0.2, 0.2, body, { axis: 'y', bevel: 0, caps: [false, false] });
  k.block([-l * 0.2 - 1.1, -1.1, hi - 0.4], [-l * 0.2 + 1.1, 1.1, h * 0.385], ['nylon', spec.normally === 'open' ? '#e8e4d8' : '#c0281f'],
    { bevel: 0.3 });
  // the lever hangs in two ears at one end, over the plunger, and turns up at its tip
  const p = [[-l * 0.44, h * 0.3], [-l * 0.42, h * 0.355], [-l * 0.36, h * 0.385], [l * 0.47, h * 0.47], [l * 0.56, h * 0.455],
    [l * 0.62, h * 0.492]], t = 0.32;
  k.prism([...p.map(([x, z]) => [x, z]), ...[...p].reverse().map(([x, z]) => [x - 0.04, z - t])], -W * 0.62, W * 0.62, 'stainless',
    { axis: 'y', bevel: 0.06, crease: 25 });
  if (k.near) for (const e of [-1, 1]) k.block([-l * 0.46, e * W * 0.74 - 0.3, h * 0.24], [-l * 0.36, e * W * 0.74 + 0.3, h * 0.375], body,
    { axis: 'y', bevel: 0.12, corner: 0.6 });
  k.rod(0.4, -W * 0.9, W * 0.9, 'stainless', { axis: 'y', u: -l * 0.41, v: h * 0.33, bevel: 0.1, n: k.fine(12, 5) });
  for (const x of [-0.36, 0, 0.36]) k.prism([rect(l * 0.13, h * 0.42, x * l, -h * 0.64).map((q) => [...q, 0.35]),
    ...(k.near ? [softRect(l * 0.05, h * 0.12, l * 0.022, 3, x * l, -h * 0.73)] : [])], -0.25, 0.25, ['brass', '#d9c07a'],
    { axis: 'y', bevel: 0.07 });
  for (const side of [-1, 1]) facing(k, [0, side * W, -h * 0.04], [0, side, 0], [0, 0, 1], () => {
    k.text(`${figure(spec.amps)} A  ${figure(spec.maxV)} V`, print, { y: h * 0.16, size: h * 0.125, bold: true, fit: l * 0.85 });
    if (!k.near) return;
    k.text(spec.normally === 'open' ? 'closes when pressed' : 'opens when pressed', print, { y: h * 0.02, size: h * 0.075, fit: l * 0.9 });
    for (const [x, name] of [[-0.4, 'COM'], [0, ''], [0.4, spec.normally === 'open' ? 'NO' : 'NC']]) k.text(name, print,
      { x: side < 0 ? x * l : -x * l, y: -h * 0.4, size: h * 0.07 });
  });
}

/** Current across a shaft that turns: copper rings in a cage, brushes on them, half the cables stand still and half go round */
export function slipring(k, s, entry) {
  const { d, l, bore } = s, R = d / 2, h = l / 2, ri = bore / 2, black = ['nylon-glass', '#22252a'], alu = 'aluminium',
    ways = s.ways.flatMap((way) => Array.from({ length: way.n }, () => way)), n = ways.length, core = R * 0.74,
    body = k.fine(clamp(k.round(R), 32, 80), 20), fy = -h * 0.15,
    top = h * 0.55, y0 = fy + 2.5 + (top - fy) * 0.08, y1 = top - R * 0.16, posts = 4, line = k.near ? 'copper' : 'copper';
  // what stands still: a closed drum below, a cage with windows, a ring that holds it together at the top
  k.lathe([[ri + 0.25, -h], [R - 0.4, -h, 0.5], [R, -h + 0.6], [R, fy], [R, y0], [core + 0.3, y0], [core + 0.3, y0 - 1.4],
    [ri + 0.25, y0 - 1.4]], black, { axis: 'y', closed: true, n: body, bevel: 0.35, crease: 35 });
  k.tube(R, core + 0.35, y1, top, black, { axis: 'y', bevel: 0.35, n: body });
  k.prism([circle(R * 1.4, k.fine(60, 20)), circle(R - 0.05, body),
    ...steps(3, (i) => circle(1.6, k.fine(16, 6), R * 1.22 * cos((i * 2 * PI) / 3), R * 1.22 * sin((i * 2 * PI) / 3)))], fy, fy + 2.5, alu,
    { axis: 'y', bevel: 0.3, face: 'turned' });
  for (let i = 0; i < posts; i++) k.on({ out: [0, 1, 0], up: [0, 0, 1], turn: (i * 360) / posts + 45 },
    () => k.prism(ringPart(core + 0.45, R, -(i % 2 ? 11 : 17), i % 2 ? 11 : 17), y0 - 0.2, y1 + 0.2, black, { bevel: 0.1 }));
  // brushes: two fine springs of gold wire on every ring, coming out of two of the posts
  const pitch = (y1 - y0) / n;
  if (k.near) for (let i = 0; i < n; i++) for (const e of [-1, 1]) for (const q of [-0.16, 0.16]) k.pipe(steps(7, (j, t) => {
    const a = ((e < 0 ? 45 : 225) - 15 - t * 46) * (PI / 180), r = core + (R - core) * (0.55 - 0.52 * t);
    return [r * cos(a), y0 + (i + 0.5 + q) * pitch, r * sin(a)];
  }), max(0.13, pitch * 0.035), 'gold', { sides: 6, step: 1.2 });
  // what turns: the rings and what keeps them apart, the sleeve on the shaft, a collar with its set screws
  k.moves('spin', () => {
    for (let i = 0; i < n; i++) {
      const a = y0 + (i + 0.2) * pitch, b = y0 + (i + 0.8) * pitch;
      k.lathe([[core * 0.8, a], [core, a, 0.1], [core, b, 0.1], [core * 0.8, b]], line, { axis: 'y', n: body, bevel: 0.12 });
    }
    k.lathe([[core * 0.93, y0 - 1], [core * 0.93, y1 + 1]], ['nylon', '#cfc8b4'], { axis: 'y', n: body, bevel: 0 }); const c = R * 0.7, y2 = h * 0.68;
    k.lathe([[ri, y1], [R * 0.82, y1], [R * 0.82, y2, 0.3], [c, y2], [c, h, 0.4], [ri, h, 0.2]], alu,
      { axis: 'y', closed: true, n: body, bevel: 0.3, crease: 35 });
    k.lathe([[ri, h], [ri, -h]], alu, { axis: 'y', inside: true, n: k.fine(40, 14), bevel: 0 });
    k.lathe([[ri, -h - 0.0], [ri + 0.25, -h]], alu, { axis: 'y', n: k.fine(40, 14), bevel: 0 });
    const g = metric(clamp(d * 0.09, 2, 5)), gy = (y2 + h) / 2;
    if (k.near) for (const a of [35, 145]) k.on({ at: [c * cos((a * PI) / 180), gy, c * sin((a * PI) / 180)],
      out: [cos((a * PI) / 180), 0, sin((a * PI) / 180)], up: [0, 1, 0] }, () => { const r = min(g.d / 2, (h - y2) * 0.36);
      k.ring(0, r, 'dark', { wrap: c, layer: 1 });
      k.ring(r * 0.55, r * 0.9, 'black-oxide', { wrap: c, layer: 2, lean1: 0.6 }); });
    cable(true);
  });
  cable(false);
  function cable(turns) {
    for (const [name, port] of Object.entries(entry.ports)) if (!!port.turns === turns) {
      const od = s.ways[s.ways.length > 1 ? Number(/\d+$/.exec(name)?.[0] ?? 1) - 1 : 0].od, r = turns ? R * 0.7 : R,
        colours = port.type === 'signal' ? ['#17181a', RED, '#dcd9cf'] : WIRES[port.type] ?? WIRES.dc, zs = port.padsAt.map((p) => p[2]),
        wide = max(...zs) - min(...zs) + od, mid = (max(...zs) + min(...zs)) / 2, deep = sqrt(max(0.1, r * r - (wide / 2) ** 2));
      k.on({ at: [-deep + 0.4, port.at[1], mid], out: [-1, 0, 0], up: [0, 1, 0] }, () => {
        const high = min(od * 1.45, turns ? (h * 0.32) : od * 1.45);
        k.prism(softRect(wide + od * 0.5, high, high * 0.45, 4), -1, r - deep + od * 0.3, ['rubber', '#141416'], { bevel: 0.25 });
      });
      port.padsAt.forEach((tip, i) => lead(k, [[-(ri + (R - ri) * 0.4), tip[1], tip[2]], tip], od, colours[i % colours.length],
        { strip: min(3, od * 1.2), smooth: false }));
    }
  }
  // what it carries, on the drum
  k.on({ at: [0, (-h + fy) / 2, R], out: [0, 0, 1], up: [0, 1, 0] }, () => {
    const H = fy + h, size = min(H * 0.3, R * 0.3);
    k.text(`${n} x ${figure(entry.spec.amps)} A`, PALE, { size, bold: true, roll: 0, wrap: R, y: H * 0.14 });
    k.text(`${figure(entry.spec.maxRpm)} rpm`, PALE, { size: size * 0.66, wrap: R, y: -H * 0.2 });
  });
}
