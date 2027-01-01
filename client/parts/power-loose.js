// Loose parts with legs: capacitors, diodes, power resistors, a bare relay in a clear case.
import { circle, rect } from './kit.js';
import { screw } from './bits.js';
import { elko, figure, fresh, plate, softRect, steps } from './power-common.js';

const { cos, max, min, round, sin } = Math;
const PALE = ['ink', '#e6e4dc'], DARK = ['ink', '#17181b'];

export function leaded(k, s, entry) {
  const spec = entry.spec ?? {}, type = spec.type ?? '',
    legs = Object.entries(entry.ports).flatMap(([name, p]) => p.padsAt.map((tip, i) => ({ name, i, tip, way: p.dir[0] }))),
    r = max(0.35, s.w * 0.03);
  if (s.style === 'can') electrolytic(k, s, spec, legs, r);
  else if (s.style === 'tab') tabbed(k, s, spec, legs, r);
  else if (s.style === 'cube') relay(k, s, spec, legs, r);
  else if (type === 'capacitor') bank(k, s, spec, legs);
  else if (type === 'diode') module_(k, s, spec, legs);
  else resistor(k, s, spec, legs, r);
}
const wire = (k, x, { tip }, r, stuff = 'solder') => k.pipe([[x, tip[1], tip[2]], tip], r, stuff, { smooth: false, sides: k.fine(12, 5) });

function electrolytic(k, s, spec, legs, r) {
  const { l, h } = s, big = h > 30, uF = spec.uF ?? 0;
  elko(k, h, l + 0.4, { at: [l / 2, 0, 0], out: [-1, 0, 0], up: [0, 0, 1],
    sleeve: s.colour ?? (big ? '#17191d' : h > 15 ? '#1d2f5c' : '#25324a'), print: big ? '#d9b45a' : '#d8dade',
    mark: [`${uF} µF`, `${figure(spec.maxV)} V  105 °C`], minus: 52 });
  for (const leg of legs) {
    wire(k, l / 2 - 0.5, leg, r);
    if (big && k.near) k.on({ at: [l / 2, leg.tip[1], 0], out: [1, 0, 0] }, () => {
      k.tube(r * 2.6, r, 0, 0.8, 'aluminium', { bevel: 0.2, n: 24 });
    });
  }
}

/** Diode or transistor in a case with a cooling tab, a hole in it for a screw */
function tabbed(k, s, spec, legs, r) {
  const { l, w, h } = s, lo = -h / 2, x0 = -l * 0.1, body = 'epoxy', hole = [-l * 0.32, w * 0.18];
  k.prism([[[-l / 2, -w * 0.42, 0.4], [-l * 0.44, -w / 2, 0.4], [l * 0.42, -w / 2], [l * 0.42, w / 2], [-l * 0.44, w / 2, 0.4],
    [-l / 2, w * 0.42, 0.4]], circle(hole[1], k.fine(24, 9), hole[0], 0)], lo, lo + h * 0.29, ['zinc', '#c8cacf'],
    { axis: 'z', bevel: 0.14 });
  k.block([x0, -w / 2, lo + h * 0.2], [l / 2, w / 2, h * 0.02], [body, '#17181b'], { bevel: 0.1, corner: 0.3 });
  k.prism([[-w / 2 + 0.35, x0 + 0.35], [w / 2 - 0.35, x0 + 0.35], [w / 2 - 0.35, l / 2 - 0.35],
    [-w / 2 + 0.35, l / 2 - 0.35]].map(([a, b]) => [b, a, 0.3]), h * 0.02, h / 2, [body, '#17181b'], { axis: 'z', bevel: 0.35 });
  for (const leg of legs) {
    const wide = w * 0.12, y = leg.tip[1];
    k.block([l / 2 - 1, y - wide, -r], [l / 2 + (leg.tip[0] - l / 2) * 0.4, y + wide, r], 'solder', { bevel: 0.08 });
    k.block([l / 2, y - wide * 0.55, -r], [leg.tip[0], y + wide * 0.55, r], 'solder', { bevel: 0.1 });
  }
  k.on({ at: [(x0 + l / 2) / 2, 0, h / 2], turn: 90 }, () => {
    const ink = ['ink', '#a9aaae']; k.text(`${figure(spec.amps)} A`, ink, { y: w * 0.17, size: w * 0.17, bold: true });
    if (!k.near) return; k.text(`${figure(spec.maxV)} V`, ink, { y: -w * 0.03, size: w * 0.12 });
    k.on({ at: [0, -w * 0.25, 0] }, () => symbol(k, w * 0.2, ink));
    k.sign('dot', [body, '#17181b'], { x: w * 0.36, y: w * 0.28, size: 1.1, how: 'engraved' });
  });
}
/** The sign of a diode, a wide: from plus to minus */
function symbol(k, a, ink) {
  k.line([[-a * 1.6, 0], [a * 1.6, 0]], a * 0.12, ink, { layer: 5 });
  k.flat([[-a * 0.55, -a * 0.55], [a * 0.5, 0], [-a * 0.55, a * 0.55]], ink, { layer: 5 });
  k.line([[a * 0.5, -a * 0.6], [a * 0.5, a * 0.6]], a * 0.14, ink, { layer: 5 });
}

/** Six large cells in one ribbed case: 16 V and more amps than any battery */
function bank(k, s, spec, legs) {
  const { l, w, h } = s, body = ['nylon-glass', s.colour ?? '#24262b'], W = w / 2, lid = h * 0.3, cells = max(2, round(spec.maxV / 2.7)),
    rib = l / cells;
  k.block([-l / 2 + 1, -W + 1, -h / 2], [l / 2 - 1, W - 1, lid], body, { axis: 'z', bevel: 0.8, corner: 5 });
  k.block([-l / 2, -W, lid], [l / 2, W, h / 2 - 1.6], body, { axis: 'z', bevel: 1, corner: 6 });
  k.block([-l / 2, -W, -h / 2], [l / 2, W, -h / 2 + 5], body, { axis: 'z', bevel: 1, corner: 6 });
  // the round cells press through the walls
  for (let i = 0; i < cells; i++) for (const e of [-1, 1]) {
    const x = (i - (cells - 1) / 2) * rib * 0.97;
    k.prism(steps(k.fine(9, 3), (j, t) => {
      const a = -0.62 + 1.24 * t; return [x + (rib * 0.72) * sin(a), e * (W - 0.2 - rib * 0.72 * (1 - cos(a)))];
    }).concat([[x + rib * 0.36, e * (W - 6)], [x - rib * 0.36, e * (W - 6)]]), -h / 2 + 4.5, lid + 0.4, body,
      { axis: 'z', bevel: 0, caps: [false, false], crease: 30 });
  }
  k.on({ at: [0, 0, h / 2 - 1.6] }, () => {
    k.block([-l * 0.4, -W * 0.78, -0.4], [l * 0.36, W * 0.78, 1.6], body, { bevel: 0.6, corner: 2 }); k.on({ at: [-l * 0.02, 0, 1.6] }, () => {
      const L = l * 0.7, H = W * 1.36; k.panel(0, 0, L, H, ['film', '#e2e3e0'], { layer: 1, round: 1 });
      k.panel(-L * 0.41, 0, L * 0.18, H, ['film', '#d8a21a'], { layer: 2, round: 0.8 });
      k.sign('shock', DARK, { x: -L * 0.41, y: H * 0.14, size: H * 0.36 });
      if (k.near) k.text('HOLDS CHARGE', DARK, { x: -L * 0.41, y: -H * 0.3, size: H * 0.06, fit: L * 0.16, bold: true });
      const at = { x: -L * 0.28, align: 'left', fit: L * 0.74 };
      k.text(`${figure(spec.farad ?? 0)} F`, DARK, { ...at, y: H * 0.2, size: H * 0.3, bold: true });
      k.text(`${figure(spec.maxV)} V`, DARK, { ...at, x: L * 0.46, align: 'right', y: H * 0.2, size: H * 0.24, bold: true, fit: L * 0.34 });
      k.text(`${cells} double-layer cells in series, ${figure((spec.J ?? 0) / 1000)} kJ`, DARK, { ...at, y: -H * 0.14, size: H * 0.075 });
      k.text('Empty it through a resistor before you touch it', DARK, { ...at, y: -H * 0.3, size: H * 0.075 });
    });
    if (k.near) for (const [x, y] of [[-l / 2 + 6, W - 6], [l / 2 - 6, W - 6], [-l / 2 + 6, -W + 6], [l / 2 - 6, -W + 6]]) screw(k, 'M4',
      { at: [x, y, 0], head: 'button', stuff: 'zinc' });
  });
  // two bars of tinned copper come out at one end
  for (const { tip, i } of legs) {
    k.block([l / 2 - 2, tip[1] - 7.4, -7.4], [l / 2 + 2.4, tip[1] + 7.4, 7.4], ['nylon-glass', i ? '#17181b' : '#a81a1e'],
      { axis: 'x', bevel: 0.8, corner: 2.5 });
    bar(k, l / 2, tip, 9, 2.2, 5.4);
    k.on({ at: [l / 2 + 2.4, tip[1], 0], out: [1, 0, 0], up: [0, 0, 1] }, () => k.sign(i ? 'minus' : 'plus', PALE, { y: 4.6, size: 3 }));
  }
}
/** A flat bar of tinned copper to `tip`, with a hole for a screw at its end */
function bar(k, x, tip, wide, thick, d) {
  const way = Math.sign(tip[0] - x), end = tip[0], at = end - way * wide * 0.52;
  k.prism([[[x - way * 1, tip[1] - wide / 2], [end, tip[1] - wide / 2, wide * 0.3], [end, tip[1] + wide / 2, wide * 0.3],
    [x - way * 1, tip[1] + wide / 2]], circle(d / 2, k.fine(24, 8), at, tip[1])], tip[2] - thick / 2, tip[2] + thick / 2, 'solder',
    { axis: 'z', bevel: 0.25 });
}

/** Two silicon discs potted in a block on a thick copper sole */
function module_(k, s, spec, legs) {
  const { l, w, h } = s, W = w / 2, body = ['epoxy', s.colour ?? '#24262b'], hz = -h / 2 + 3;
  k.prism([plate(l, w, 2), ...[-1, 1].map((e) => circle(2.7, k.fine(24, 9), e * (l / 2 - 5.5), W - 6)),
    ...[-1, 1].map((e) => circle(2.7, k.fine(24, 9), e * (l / 2 - 5.5), -W + 6))], -h / 2, hz, ['copper', '#c9a07e'],
    { axis: 'z', bevel: 0.4 });
  k.prism(rect(l - 22, w - 2).map((p) => [...p, 2]), hz, h / 2 - 3, body, { axis: 'z', bevel: [0.1, 0.8] });
  k.block([-l / 2 + 1, -W + 11, hz], [l / 2 - 1, W - 11, 4], body, { axis: 'z', bevel: 0.7, corner: 1.5 });
  k.block([-l / 2 + 15, -W + 4, h / 2 - 4], [l / 2 - 15, W - 4, h / 2], body, { axis: 'z', bevel: 0.7, corner: 2 });
  for (const { tip } of legs) {
    bar(k, Math.sign(tip[0]) * (l / 2 - 2), tip, 10, 2, 5);
    k.on({ at: [Math.sign(tip[0]) * (l / 2 - 8), 0, 4] }, () => screw(k, 'M5', { head: 'hex', stuff: 'zinc', washer: true }));
  }
  k.on({ at: [0, 0, h / 2] }, () => {
    const L = l - 34, H = w - 12; k.panel(0, 0, L, H, ['film', '#dcddd8'], { layer: 1, round: 0.6 });
    k.text(`${figure(spec.amps)} A`, DARK, { y: H * 0.26, size: H * 0.24, bold: true, fit: L * 0.9 });
    k.text(`${figure(spec.maxV)} V`, DARK, { y: -H * 0.02, size: H * 0.15 });
    k.on({ at: [0, -H * 0.3, 0] }, () => symbol(k, H * 0.14, DARK));
  });
  for (const side of [-1, 1]) k.on({ at: [0, side * (W - 1), -2], out: [0, side, 0], up: [0, 0, 1] },
    () => k.near && k.text('Screw it down flat, with paste under it', ['ink', '#b9b8b2'], { size: 1.4, fit: l - 26 }));
}

/** Wire wound on a rod, cast into a case of gold aluminium that has to be screwed to something cold */
function resistor(k, s, spec, legs, r) {
  const { l, w, h } = s, gold = fresh(k, ['anodised', s.colour ?? '#c08a24']), W = w / 2, lo = -h / 2, bw = w * 0.31, foot = h * 0.16,
    holes = [[-l * 0.36, W * 0.8], [l * 0.36, W * 0.8], [-l * 0.36, -W * 0.8], [l * 0.36, -W * 0.8]], x = l / 2 - 1.2;
  k.prism([plate(l * 0.94, w, 1), ...holes.map(([a, b]) => circle(1.7, k.fine(18, 7), a, b))], lo, lo + foot, gold, { axis: 'z', bevel: 0.25 });
  // round body with fins along it, a flat for the lettering
  const rows = [], n = 5; rows.push([bw, lo + foot - 0.2]);
  for (let i = 0; i < n; i++) {
    const z = lo + foot + 0.9 + (i * (h - foot - 3.6)) / n, t = (h - foot - 3.6) / n;
    rows.push([bw * 0.88, z, 0.2], [bw + 0.0, z + t * 0.3, 0.2], [bw + 0.0, z + t * 0.72, 0.2], [bw * 0.88, z + t, 0.2]);
  } rows.push([bw * 0.86, h / 2 - 1.6, 0.4], [bw * 0.68, h / 2, 0.6]);
  k.prism([...rows, ...[...rows].reverse().map(([a, b, c]) => [-a, b, c ?? 0])], -x, x, gold, { axis: 'x', bevel: 0.3, grain: 'along', crease: 30 });
  for (const leg of legs) {
    k.on({ at: [leg.way * x, 0, 0], out: [leg.way, 0, 0], up: [0, 0, 1] }, () => {
      k.rod(h * 0.29, -0.4, 1.2, ['ceramic', '#8d8a82'], { bevel: 0.2, n: k.fine(32, 10) });
      k.rod(r * 1.9, 0, 2.4, 'solder', { bevel: 0.3, n: k.fine(20, 7) });
    });
    const a = leg.way * (l / 2 + 0.8), tip = leg.tip[0], wide = 2.2, q = tip - leg.way * 2.7;
    k.prism([[[a, -1], [a + leg.way * 2, -wide, 1], [tip, -wide, 1.5], [tip, wide, 1.5], [a + leg.way * 2, wide, 1], [a, 1]],
      ...(k.near ? [softRect(2.6, 1.9, 0.9, 4, q, 0)] : [])], -0.45, 0.45, 'solder', { axis: 'z', bevel: 0.12 });
  }
  k.on({ at: [0, 0, h / 2] }, () => {
    const ohm = `${figure(spec.ohm)} Ω`; k.text(ohm, DARK, { x: -l * 0.2, size: bw * 0.62, bold: true, fit: l * 0.4 });
    k.text(`${figure(spec.watts)} W`, DARK, { x: l * 0.22, size: bw * 0.5, fit: l * 0.3 });
  });
}

/** One sees what it does: a coil pulls a flap, the flap pushes a spring with a silver contact against the other */
function relay(k, s, spec, legs, r) {
  const { l, w, h } = s, base = -h / 2 + 4.2, x = l / 2, y = w / 2, black = ['nylon-glass', '#1f2024'], steel = 'zinc', cy = 0,
    cz = -h * 0.12, cr = h * 0.225, c0 = -l * 0.34, c1 = l * 0.12;
  k.block([-x, -y, -h / 2], [x, y, base], black, { axis: 'z', bevel: 0.4, corner: 1.2 });
  // the coil lies along x between two cheeks; steel round it
  for (const e of [c0, c1]) k.block([e - 0.5, -cr - 1.6, cz - cr - 1], [e + 0.5, cr + 1.6, cz + cr + 1], ['nylon', '#e6e2d4'],
    { bevel: 0.2 });
  k.rod(cr, c0, c1, k.near ? { stuff: 'enamel', colour: '#b4531c', pattern: 'wound', pitch: 0.28 } : ['enamel', '#b4531c'],
    { axis: 'x', u: cy, v: cz, bevel: 0.1, n: k.fine(40, 12) });
  if (k.near) k.tube(cr + 0.12, cr - 0.3, (c0 + c1) / 2 - 2.6, (c0 + c1) / 2 + 2.6, ['tape', '#d9b53a'],
    { axis: 'x', u: cy, v: cz, bevel: 0, n: 40 });
  k.block([c0 - 2, -y * 0.42, base], [c0 - 0.6, y * 0.42, cz + cr + 3], steel, { bevel: 0.2 });
  k.block([c0 - 2, -y * 0.42, cz + cr + 1.7], [c1 + 0.6, y * 0.42, cz + cr + 3], steel, { bevel: 0.2 });
  k.on({ at: [c1 + 1.2, 0, cz + cr + 1.7], out: [Math.sin(0.12), 0, -Math.cos(0.12)], up: [0, 1, 0] },
    () => k.block([-y * 0.4, -0.6, 0], [y * 0.4, 0.6, 2 * cr + 3], steel, { bevel: 0.2 }));
  // the spring and its contacts
  const sx = l * 0.3;
  for (const e of [-1, 1]) {
    k.block([sx - 0.2, e * w * 0.24 - 1.9, base], [sx + 0.15, e * w * 0.24 + 1.9, h * 0.22], ['copper', '#c98a5a'], { bevel: 0.06 });
    k.block([sx + 2.6, e * w * 0.24 - 2.2, base], [sx + 3.3, e * w * 0.24 + 2.2, h * 0.24], ['brass', null], { bevel: 0.1 });
    k.rod(1.5, sx + 0.1, sx + 1.05, 'solder', { axis: 'x', u: e * w * 0.24, v: h * 0.12, bevel: 0.3, n: k.fine(22, 8) });
    k.rod(1.6, sx + 1.7, sx + 2.7, 'solder', { axis: 'x', u: e * w * 0.24, v: h * 0.12, bevel: 0.3, n: k.fine(22, 8) });
  }
  k.block([c1 + 2, -w * 0.3, h * 0.02], [sx - 0.1, w * 0.3, h * 0.07], ['nylon', '#e6e2d4'], { bevel: 0.15 });
  k.block([-x + 0.35, -y + 0.35, base - 0.2], [x - 0.35, y - 0.35, h / 2], { stuff: 'clear', colour: '#b9cde0', param: 0.2 },
    { axis: 'z', bevel: 0.7, corner: 1.6 });
  k.on({ at: [0, 0, h / 2] }, () => {
    const L = l * 0.7, H = w * 0.36, Y = -w * 0.24; k.panel(0, Y, L, H, ['paper', '#eceae2'], { layer: 1, round: 0.4 });
    k.text(`${figure(spec.amps)} A  ${figure(spec.maxV)} V`, DARK, { y: Y + H * 0.2, size: H * 0.26, bold: true, fit: L * 0.9 });
    k.text(`coil ${figure(spec.coilV)} V, ${figure(spec.coilOhm)} ohm`, DARK, { y: Y - H * 0.22, size: H * 0.18, fit: L * 0.9 });
  });
  for (const leg of legs) {
    const { tip, way, name } = leg, thin = name === 'coil', q = thin ? 0.42 : 2;
    k.block([min(way * (x - 1), tip[0]), tip[1] - q, -0.4], [max(way * (x - 1), tip[0]), tip[1] + q, 0.4],
      thin ? 'solder' : ['brass', '#d9c07a'], { bevel: 0.1, corner: thin ? 0.2 : 0.7 });
    k.block([min(way * (x + 0.05), way * (x + 1.1)), tip[1] - q - 0.5, -h / 2 + 0.6],
      [max(way * (x + 0.05), way * (x + 1.1)), tip[1] + q + 0.5, 0.9], black, { bevel: 0.2 });
    if (!thin && k.near) k.on({ at: [tip[0] - way * 2.2, tip[1], 0.4] }, () => k.ring(0, 0.8, 'dark', { layer: 1 }));
  }
}
