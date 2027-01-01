// Speed controllers. The catalogue draws them all as a block with fins; what is under that depends on size and use: a bare drone board, a small one
// under tight film, a middle one with its heat sink looking out of the film, an open board on a plate, or a case of extruded aluminium.
import { clamp, rect } from './kit.js';
import { chip, choke, header, lead, pads, screw, smd, trace, vias } from './bits.js';
import { WIRES, Room, blend, bump, company, drape, elko, figure, finned, fresh, gland, lightness, mosfet, pcb, plate, screwTerminal, shadeOf, socket,
  steps, tin, usb, wires } from './power-common.js';

const { abs, cos, max, min, PI, round } = Math;

export function shrinkesc(k, s, entry) {
  const { l, w, h } = s, spec = entry.spec ?? {}, { ports } = entry, amps = figure(spec.amps ?? 0),
    cells = +(/(\d+)S\b/.exec(entry.name ?? '')?.[1] ?? Math.floor((spec.maxV ?? 0) / 4.2)),
    ways = (s.motors ?? 1) > 1 ? `${s.motors} x ` : '', brushless = (s.phases ?? 3) === 3, zl = -h * 0.12, half = l / 2,
    boardTop = zl - 0.31 * max(s.in, s.out) - 0.12, motors = Object.entries(ports).filter(([name]) => name.startsWith('motor')).map(([, p]) => p),
    signals = Object.entries(ports).filter(([name]) => name.startsWith('signal')).map(([, p]) => p), top = s.fins ? h * 0.1 : h / 2,
    alu = s.sinkColour ? fresh(k, ['anodised', s.sinkColour]) : 'aluminium', black = fresh(k, ['anodised', '#17181b']),
      dye = s.colour ?? '#17191d', film = ['film', dye],
    pale = ['ink', lightness(dye) > 0.5 ? '#17181b' : '#e6e4dc'];
  const supply = spec.bec ? `${figure(spec.bec)} V ${figure(spec.becA)} A out` : 'no supply for a receiver', range = `${spec.minV} to ${spec.maxV} V`;

  if (/bare/i.test(entry.name ?? '')) naked();
  else if (!s.fins) slim();
  else if (l >= 90) cased();
  else if (spec.sensored || (s.motors ?? 1) > 1) open();
  else sleeved();

  // ---- the cables

  /** Cable from where it is soldered (root) to where the catalogue wants its end; strands: how much of it lies bare on its pad */
  function cable(port, od, root, bare) {
    const way = port.dir[0], colours = WIRES[port.type];
    port.padsAt.forEach((tip, i) => {
      const x = root * way; if (bare) {
        k.pipe([[x, tip[1], tip[2]], [x + way * bare, tip[1], tip[2]]], od * 0.31, { stuff: 'solder', pattern: 'strands' },
          { smooth: false, sides: k.fine(10, 5), strands: 12 });
      }
      lead(k, [[x + way * bare * 0.9, tip[1], tip[2]], tip], od, colours[i % 3], { strip: od * 1.25, smooth: false, start: 'flat' });
    });
  }
  function motorCables(root, bare = 0) { motors.forEach((p) => cable(p, s.out, root, bare)); }
  function signalCables(root) { signals.forEach((p) => wires(k, p, 1.2, { from: -root, strip: 1.6 })); }

  /** The capacitors lie across the end where the battery comes in, over its two leads */
  function bank(deep = 1) {
    const n = s.caps ?? 0; if (!n) return null;
    const d = min(h * 0.62 - s.in / 2 - 0.2, (w * 0.92) / n - 0.15), z = h / 2 - d / 2, out = min(h * 0.62, (w * 0.92) / n) * 1.1 + 0.25, high = out + deep,
      sealed = (spec.maxV ?? 0) <= 40,
      volts = [16, 25, 35, 63, 100, 125].find((v) => v >= (spec.maxV ?? 25) * 1.02) ?? 125,
        uF = sealed ? round(d * d * 0.07) * 100 : round(d * d * 0.03) * 100 || 47;
    for (let i = 0; i < n; i++) {
      const at = [-half + deep, (i - (n - 1) / 2) * (d + 0.15), z];
      if (sealed) polymer(d, high, at, [`${uF}`, `${volts}V`]);
      else elko(k, d, high, { at, out: [-1, 0, 0], up: [0, 0, 1], sleeve: spec.maxV > 60 ? '#3a2a1e' : '#1f232c',
        mark: [`${uF} µF`, `${volts} V`], minus: 90 + 140 * (i % 2),
        print: spec.maxV > 60 ? '#d9b45a' : '#d8dade' });
    }
    return { n, d, z, out };
  }
  // a polymer capacitor: bare aluminium, a black foot, half its top printed
  function polymer(d, high, at, mark) {
    const r = d / 2; k.on({ at, out: [-1, 0, 0], up: [0, 0, 1] }, () => {
      k.lathe([[0, 0], [r * 0.9, 0], [r * 0.9, high * 0.05], [r, high * 0.07], [r, high * 0.13], [r * 0.93, high * 0.17], [r * 0.93, high * 0.2],
        [r, high * 0.24], [r, high, r * 0.12], [0, high]], ['aluminium', '#c9ccd2'], { crease: 30, bevel: 0.1, n: k.fine(clamp(k.round(r),
          18, 26), 10) });
      if (!k.near) { k.on({ at: [0, 0, high] }, () => k.panel(-r * 0.45, 0, r * 0.7, r * 1.3, ['ink', '#5a2a78'], { layer: 1 })); return; }
      k.on({ at: [0, 0, high] }, () => {
        const f = r * 0.86; k.flat(steps(13, (i, t) => [f * cos(PI / 2 + t * PI), f * Math.sin(PI / 2 + t * PI)]), ['ink', '#5a2a78'], { layer: 1 });
        mark.forEach((text, i) => k.text(text, ['ink', '#3d2356'], { x: r * 0.42, y: (0.5 - i) * r * 0.5, size: r * 0.27, fit: r * 0.7 }));
      });
    });
  }

  // ---- the forms

  // Under tight film: board, a cooling plate over the transistors, a processor and a coil that press through
  function slim() {
    const low = -h / 2 + 0.35, floor = boardTop + 0.7, x0 = -half * 0.42, x1 = half * 0.5, pw = w * 0.74, od = max(s.in, s.out),
      things = [[bump((x0 + x1) / 2, 0, x1 - x0, pw, 1.5), h / 2], [bump(-half * 0.66, w * 0.22, l * 0.09, w * 0.24, 1.1), h * 0.3],
        [bump(-half * 0.7, -w * 0.26, l * 0.07, w * 0.16, 0.9), h * 0.2], [bump(half * 0.72, 0, l * 0.07, w * 0.4, 1), h * 0.24]],
      over = [[ports.in, s.in, -1], ...motors.map((p) => [p, s.out, 1]), ...signals.map((p) => [p, 1.2, -1])];
    const high = (x, y) => {
      let z = floor; for (const [f, to] of things) { const t = f(x, y); if (t > 0) z = max(z, floor + (to - floor) * t); }
      // the film dips between the wires at both ends
      for (const [port, d, way] of over) {
        const t = clamp((x * way - half * 0.74) / (half * 0.2)); if (t <= 0) continue;
        for (const p of port.padsAt) {
          const q = abs(y - p[1]) / (d / 2 + 0.75); if (q < 1) z = max(z, floor + (p[2] + d / 2 + 0.3 - floor) * t * (1 - q ** 4));
        }
      }
      return min(z, h / 2);
    };
    drape(k, { x0: -half, x1: half, y: w / 2, low: -h / 2, edge: () => floor, high, r: 1.1 }, film);
    if (k.near) pcb(k, rect(l - 1.6, w - 1.4), [], low, boardTop, '#14402b', { rings: false });
    cable(ports.in, s.in, half - 1.6, 0); motorCables(half - 1.6); signalCables(half - 1.4);
    // the plate carries the print
    k.on({ at: [(x0 + x1) / 2, 0, h / 2], out: [0, 0, 1], up: [0, 1, 0] }, () => {
      const W = pw - 0.6, L = x1 - x0 - 0.6, big = min(W * 0.4, L * 0.24); k.panel(0, 0, L, W, ['film', '#d4d6d9'], { layer: 1, round: 0.9 });
      k.panel(-L / 2 + L * 0.03, 0, L * 0.045, W, ['film', brushless ? '#a31408' : '#0e5a2a'], { layer: 2 });
      k.text(`${ways}${amps}A`, ['ink', '#15161a'], { x: -L / 2 + L * 0.11, y: W * 0.17, size: big, bold: true, align: 'left', fit: L * 0.5 });
      k.text(`${cells}S`, ['ink', '#15161a'], { x: L / 2 - L * 0.05, y: W * 0.17, size: big * 0.7, bold: true, align: 'right', fit: L * 0.22 });
      k.text(`${brushless ? 'Brushless' : 'Brushed'}  ${range}`, ['ink', '#15161a'], { x: -L / 2 + L * 0.11, y: -W * 0.2, size: max(0.62, big * 0.27),
        align: 'left', fit: L * 0.84 });
      if (spec.bec) k.text(supply, ['ink', '#15161a'],
        { x: -L / 2 + L * 0.11, y: -W * 0.38, size: max(0.55, big * 0.22), align: 'left', fit: L * 0.84 });
    });
  }

  // Film round the board, a window in it for the heat sink, a tongue of the board looking out at the battery end
  function sleeved() {
    const x0 = -l * 0.36, x1 = l * 0.4, sw = w * 0.86, floor = zl + max(s.in, s.out) / 2 + 0.6, ease = (x) => clamp((half - abs(x)) / (l * 0.09)),
      height = (x) => min(floor, top) + (top - min(floor, top)) * Math.sin(ease(x) * PI * 0.5);
    drape(k, { x0: -half, x1: half, y: w / 2, low: -h / 2, edge: height, high: height, ny: k.fine(3, 1), r: min(2.2, h * 0.14),
      xs: k.near ? [0, 0.015, 0.03, 0.045, 0.06, 0.08, 0.1, 0.4, 0.6, 0.9, 0.92, 0.94, 0.955, 0.97, 0.985, 1] : [0, 0.05, 0.1, 0.9, 0.95, 1] }, film);
    k.prism([rect(x1 - x0 + 2.4, sw + min(1.6, w * 0.1), (x0 + x1) / 2, 0).map((p) => [...p, 1.2]), rect(x1 - x0 + 0.4, sw + 0.3, (x0 + x1) / 2, 0)
      .map((p) => [...p, 0.5])], top - 0.4, top + 0.32, film, { axis: 'z', bevel: 0.28 });
    finned(k, { x0, x1, w: sw, low: top - 0.5, base: top + h * 0.11, top: h / 2, fins: s.fins, land: 0.36 }, alu);
    plateText((x0 + x1) / 2, h / 2, (x1 - x0) * 0.86, sw * 0.34);
    const tongue = min(3, s.in * 0.75);
    if (k.near) {
      k.on({ at: [0, 0, boardTop] }, () => {
        k.block([-half - tongue, -w * 0.41, -1.6], [-half + 3, w * 0.41, -0.03], 'fr4', { bevel: 0.05, corner: 0.6 });
        k.block([-half - tongue, -w * 0.41, -0.03], [-half + 3, w * 0.41, 0], ['mask', '#101a2a'], { bevel: 0, corner: 0.6 });
        ports.in.padsAt.forEach((p, i) => {
          tin(k, -half - tongue * 0.45, p[1], tongue * 0.86, s.in * 0.95, 0.31 * s.in * 1.7 + 0.12);
          k.sign(i ? 'minus' : 'plus', ['ink', '#e4e2da'],
            { x: -half - tongue * 0.5, y: p[1] + (i ? -1 : 1) * s.in * 0.78, size: min(1.8, s.in * 0.4) });
        });
      });
    }
    cable(ports.in, s.in, half - 0.4, k.near ? tongue - 0.2 : 0); motorCables(half - 2); signalCables(half - 1.6);
    bank();
    if (k.near) { side(); under(l * 0.8, w - 5); }
  }

  /** What it is, etched into the flat middle of the heat sink */
  function plateText(x, z, L, W) {
    k.on({ at: [x, 0, z], out: [0, 0, 1], up: [0, 1, 0] }, () => {
      const size = min(W * 0.62, L * 0.15), ink = ['ink', '#26282d'],
        a = k.text(`${ways}${amps} A`, ink, { x: -L / 2, size, bold: true, align: 'left', fit: L * 0.6 });
      const b = k.text(`${cells}S`, ink, { x: L / 2, size, bold: true, align: 'right', fit: L * 0.3 }), gap = L - a - b - size * 1.2;
      if (k.near && gap > size) k.panel((a - b) / 2, 0, gap, size * 0.07, ink, { layer: 2 });
    });
  }
  function side(high = top + h / 2 - 2.6, base = pale) {
    const size = min(high * 0.52, 5);
    for (const y of [-1, 1]) k.on({ at: [0, y * (w / 2), (top - h / 2) / 2], out: [0, y, 0], up: [0, 0, 1] }, () => {
      k.text(`${brushless ? (spec.sensored ? 'Field-oriented' : 'Brushless') : 'Brushed'}  ${ways}${amps} A  ${cells}S`, base,
        { x: -l * 0.42, size, align: 'left', bold: true, fit: l * 0.6 });
      k.text(range, base, { x: l * 0.42, size: size * 0.8, align: 'right', fit: l * 0.2 });
    });
  }
  function under(L, W, ink = pale) {
    const size = clamp(W * 0.055, 0.7, 2.2),
      lines = [`${brushless ? 'Brushless' : 'Brushed'} controller, ${ways}${amps} A steady, ${figure(spec.burst ?? 0)} A for seconds`,
      `${range}, ${cells} lithium cells at most`, spec.bec ? `Supplies ${supply}` : 'Give the receiver a regulator of its own',
        'Red is plus. Turned round it burns at once.'
    ];
    k.on({ at: [0, 0, -h / 2], out: [0, 0, -1], up: [0, 1, 0] }, () => {
      lines.forEach((text, i) => k.text(text, ink, { x: -L / 2, y: W * 0.24 - i * size * 2, size, align: 'left', bold: !i, fit: L }));
      k.sign('bin', ink, { x: L / 2 - size * 2, y: -W * 0.28, size: size * 3 });
      k.sign('warning', ink, { x: L / 2 - size * 5.6, y: -W * 0.28, size: size * 3 });
    });
  }

  // The big ones: an extruded case, end plates of glass-filled nylon, a finned lid held by four screws, glands for the cables
  function cased() {
    const p = 3.2, x0 = -l * 0.36, x1 = l * 0.4, Y = w / 2, low = -h / 2, r = 2.4, g = min(1.1, h * 0.03), z1 = low + (top - low) * 0.36,
      z2 = low + (top - low) * 0.66,
      groove = (z, side) => (side > 0 ? [[Y, z - g * 1.4], [Y - g, z - g * 0.6], [Y - g, z + g * 0.6], [Y, z + g * 1.4]]
        : [[-Y, z + g * 1.4], [-Y + g, z + g * 0.6],
        [-Y + g, z - g * 0.6], [-Y, z - g * 1.4]]), dyed = fresh(k, ['anodised-matt', shadeOf(dye, 1.7)]);
    k.prism([[-Y, low, r], [Y, low, r], ...(k.near ? [...groove(z1, 1), ...groove(z2, 1)] : []), [Y, top, 0.4], [-Y, top, 0.4],
      ...(k.near ? [...groove(z2, -1), ...groove(z1, -1)] : [])], -half + p, half - p, dyed, { axis: 'x', bevel: 0.2, grain: 'along', crease: 30 });
    for (const side of [-1, 1]) {
      const a = min(side * half, side * (half - p)), b = a + p;
      k.block([a, -Y, low], [b, Y, top + 0.2], ['nylon-glass', '#1a1b1e'], { axis: 'x', bevel: 0.5, corner: r + 0.2 });
      for (const y of [-1, 1]) for (const z of [low + 4, top - 3.4]) screw(k, 'M2.5',
        { at: [side * half - side * 0.35, y * (Y - 3.6), z], out: [side, 0, 0], head: k.near && l > 120 ? 'button' : 'pan',
        stuff: 'zinc' });
    }
    // the lid, a gasket under it
    if (k.near) k.block([-half + p + 0.2, -Y + 0.5, top - 0.1], [half - p - 0.2, Y - 0.5, top + 0.5], ['gasket', '#1b1c1f'], { bevel: 0.1 });
    k.block([-half + p, -Y + 0.3, top + 0.5], [half - p, Y - 0.3, top + h * 0.1], alu, { bevel: 0.45, corner: 1.4 });
    finned(k, { x0, x1, w: w * 0.9, low: top + h * 0.09, base: top + h * 0.12, top: h / 2, fins: s.fins, land: 0.24 }, alu);
    for (const x of [-half + p + 5.4, half - p - 4.6]) for (const y of [-1, 1]) screw(k, l > 120 ? 'M4' : 'M3',
      { at: [x, y * (Y - 6), top + h * 0.1], head: 'button', washer: true });
    plateText((x0 + x1) / 2, h / 2, (x1 - x0) * 0.9, w * 0.9 * 0.22);
    k.on({ at: [-half + p + 6.6, 0, top + h * 0.1], out: [0, 0, 1], up: [-1, 0, 0] }, () => {
      if (!k.near) return; k.sign('shock', ['ink', '#26282d'], { x: -w * 0.24, size: min(8, l * 0.055) });
      k.rod(1.5, -0.1, 0.35, ['nylon', '#dcefe0'], { bevel: 0.3, n: 18 }); k.text('ON', ['ink', '#26282d'], { x: w * 0.09, size: 2, bold: true });
    });
    const glands = [[ports.in, s.in], ...motors.map((m) => [m, s.out])];
    for (const [port, od] of glands) for (const tip of port.padsAt) k.on({ at: [port.dir[0] * (half - 0.1), tip[1], tip[2]], out: port.dir }, () => {
      const pitch = abs(port.padsAt[0][1] - port.padsAt[1][1]), r0 = min(od * 0.86, pitch * 0.49), long = min(od * 1.2, 7);
      gland(k, r0, od / 2 + 0.1, long);
    });
    cable(ports.in, s.in, half - 1, 0); motorCables(half - 1); signalCables(half - 0.6);
    for (const port of signals) k.block([-half - 1.2, port.at[1] - 2.7, port.at[2] - 1.5], [-half + 0.1, port.at[1] + 2.7, port.at[2] + 1.5],
      ['rubber', '#151517'], { axis: 'x', bevel: 0.4, corner: 1 });
    const b = bank(0.3);
    if (b) k.block([-half - b.out * 0.42, -(b.n * (b.d + 0.15)) / 2 - 0.8, b.z - b.d / 2 - 0.02],
      [-half + 0.2, (b.n * (b.d + 0.15)) / 2 + 0.8, b.z + b.d * 0.12], ['nylon-glass', '#1a1b1e'],
      { bevel: 0.6 });
    const inks = ['ink', lightness(dye) > 0.4 ? '#17181b' : '#d9d5c9'];
    for (const y of [-1, 1]) k.on({ at: [0, y * Y, (z1 + z2) / 2], out: [0, y, 0], up: [0, 0, 1] }, () => {
      const size = (z2 - z1) * 0.5; k.text(`${ways}${amps} A`, inks, { x: -half + p + 5, size, align: 'left', bold: true });
      k.text(`${range}   ${brushless ? 'brushless' : 'brushed'}`, inks, { x: half - p - 5, size: size * 0.62, align: 'right', fit: l * 0.5 });
    });
    if (k.near) under(l * 0.8, w - 8, inks);
  }

  // An open board standing on a plate that takes the heat away
  function open() {
    const low = -h / 2, base = 2.2, x0 = -l * 0.12, x1 = l * 0.34, sw = w * 0.8, room = new Room(l, w),
      mask = blend(dye, brushless ? '#1b3f7a' : '#1f6b3c', 0.5),
      bt = min(1.6, boardTop - low - base - 0.8), ink = ['ink', '#e8e6de'],
      up = boardTop, plug = (y) => signals.some((p) => abs(p.at[1] - y) < 7),
      // a screw that would stand under a receiver plug moves in beside it
      holes = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => {
        const y = sy * (w / 2 - 3.4); return [sx * (half - (sx < 0 && plug(y) ? 11 : 3.4)), y];
      }));
    k.block([-half, -w / 2, low], [half, w / 2, low + base], black, { bevel: 0.35, corner: 3 });
    pcb(k, plate(l - 0.6, w - 0.6, 2.8), holes.map(([x, y]) => [x, y, 3.2]), up - bt, up, mask);
    k.shade(0.55, () => k.block([x0 - 2, -sw * 0.42, low + base], [x1 + 2, sw * 0.42, up - bt], ['chip', '#1a1b1f'], { bevel: 0 }));
    for (const [x, y] of holes) {
      k.tube(2.4, 1.6, low + base, up - bt, 'brass', { axis: 'z', bevel: 0.1, u: x, v: y, n: k.fine(18, 6) });
      screw(k, 'M3', { at: [x, y, up], head: 'pan', stuff: 'zinc' }); room.take(x, y, 6.4, 6.4);
    }
    finned(k, { x0, x1, w: sw, low: up + 1.5, base: up + 1.5 + h * 0.1, top: h / 2, fins: s.fins, land: 0.3 }, black);
    room.take((x0 + x1) / 2, 0, x1 - x0, sw, 0.6);
    k.on({ at: [(x0 + x1) / 2, 0, h / 2], out: [0, 0, 1], up: [0, 1, 0] }, () => {
      const L = (x1 - x0) * 0.86, size = min(sw * 0.17, L * 0.14);
      k.text(`${ways}${amps} A`, ink, { x: -L / 2, size, bold: true, align: 'left', fit: L * 0.62 });
      k.text(`${cells}S`, ink, { x: L / 2, size, bold: true, align: 'right', fit: L * 0.34 });
    });
    // transistors under the edges of the heat sink
    if (k.near) for (let i = 0; i < 6; i++) for (const y of [-1, 1]) k.on({ at: [0, 0, up] },
      () => chip(k, x0 + ((i + 0.5) * (x1 - x0)) / 6, y * (sw / 2 - 0.4), (x1 - x0) / 6 - 1, 4.6, { t: 1.3, pins: 0, dot: false }));
    k.on({ at: [0, 0, up] }, () => {
      const inX = -half + 3.2;
      ports.in.padsAt.forEach((p, i) => {
        tin(k, inX, p[1], 5, s.in * 1.02, 0.31 * s.in * 1.8); room.take(inX, p[1], 5.6, s.in * 1.1);
        if (k.near) k.sign(i ? 'minus' : 'plus', ink, { x: inX + 4, y: p[1], size: 2 });
      });
      signals.forEach((p, i) => {
        room.take(-half + 3.4, p.at[1], 6, 4.4);
        k.block([-half + 0.8, p.at[1] - 2.2, 0], [-half + 5, p.at[1] + 2.2, 2.6], ['nylon', '#ebe7da'], { bevel: 0.2 });
        if (k.near) k.text(`S${i + 1}`, ink, { x: -half + 6.6, y: p.at[1], size: 1.2, bold: true }); });
      if (brushless) outputs(); else terminals();
      const mcu = [-l * 0.235, brushless ? -w * 0.06 : w * 0.02], q = min(7, w * 0.16);
      chip(k, mcu[0], mcu[1], q, q, { t: 1, pins: 'qfn', mark: ['MCU', '32 bit'], turn: 90 }); room.take(...mcu, q, q);
      if (brushless) {
        socket(k, -l * 0.27, -w / 2 + 3.6, 6, { turn: 180 }); room.take(-l * 0.27, -w / 2 + 3.6, 14.4, 5);
        if (k.near) k.text('HALL', ink, { x: -l * 0.27, y: -w / 2 + 7.8, size: 1.2, bold: true });
        usb(k, -l * 0.22, w / 2 - 3.6, { turn: 90, wide: 8, deep: 5.6 }); room.take(-l * 0.22, w / 2 - 3.6, 9, 6.4);
        room.take(-l * 0.27, -w / 2 + 7.2, 6, 1.6);
      } else { choke(k, -l * 0.27, w * 0.24, 6.4, 3.4, { mark: '220' }); room.take(-l * 0.27, w * 0.24, 7.4, 7); choke(k, -l * 0.27,
        -w * 0.27, 6.4, 3.4, { mark: '4R7' }); room.take(-l * 0.27, -w * 0.27, 7.4, 7); }
      if (k.near) {
        company(k, room, [...mcu, q, q], { most: 14, size: 1.2, seed: 3, mask: blend(mask, '#ffffff', 0.12) });
        company(k, room, [...mcu, q + 5, q + 5], { most: 10, size: 1.6, seed: 8 });
        for (const y of [-1, 1]) trace(k,
          [[mcu[0] + q / 2, y * 1.2 + mcu[1]], [mcu[0] + q / 2 + 2, y * 1.2 + mcu[1]], [x0 + 1, y * sw * 0.3]], 0.5,
          blend(mask, '#ffffff', 0.14));
        smd(k, -half + 9, w / 2 - 9.5, 1.6, 'led', { colour: '#39d66b' });
      }
    });
    cable(ports.in, s.in, half - 5.2, 4.4); motorCables(brushless ? half - 5.2 : half - 2.4, brushless ? 4.4 : 0); signalCables(half - 1); bank(2.4);

    function outputs() {
      motors[0].padsAt.forEach((p, i) => {
        tin(k, half - 3.2, p[1], 5, s.out * 1.02, 0.31 * s.out * 1.8);
        if (k.near) k.text('ABC'[i], ink, { x: half - 7.2, y: p[1], size: 1.8, bold: true });
      });
      room.take(half - 4, 0, 9, s.out * 4.4);
    }
    function terminals() {
      motors.forEach((m, i) => {
        const pitch = abs(m.padsAt[0][1] - m.padsAt[1][1]);
        screwTerminal(k, half - 5.2, m.at[1], 2, { pitch, deep: 8.4, high: 9, turn: 90, mouth: 1.9 });
        if (k.near) k.text(`M${i + 1}`, ink, { x: half - 5, y: m.at[1] + (i ? 1 : -1) * (pitch + 2.4), size: 1.8, bold: true });
      });
    }
  }

  // A drone board without a cover: transistors on both sides of the middle, a thin plate over them
  function naked() {
    const bt = 1.1, low = boardTop - bt, room = new Room(l, w, 0.5), mask = '#15171c', ink = ['ink', '#e8e6de'], fw = w * 0.36,
      up = boardTop, x0 = -l * 0.17, x1 = l * 0.3;
    pcb(k, plate(l, w, 1), [], low, up, mask);
    k.on({ at: [0, 0, up] }, () => {
      for (let i = 0; i < 3; i++) for (const y of [-1, 1]) mosfet(k, x0 + ((i + 0.5) * (x1 - x0)) / 3, y * w * 0.24, (x1 - x0) / 3 - 0.8, fw,
        1, { turn: 0 });
      ports.in.padsAt.forEach((p, i) => {
        tin(k, -half + 2.4, p[1], 3.9, s.in * 1.2, 0.31 * s.in * 1.8); room.take(-half + 2.4, p[1], 4.2, s.in * 1.2);
        if (k.near) k.sign(i ? 'minus' : 'plus', ink, { x: -half + 5.3, y: p[1], size: 1.4 });
      });
      motors[0].padsAt.forEach((p) => tin(k, half - 2, p[1], 3.2, s.out * 1.15, 0.31 * s.out * 1.8));
      pads(k, signals[0].padsAt.map((p) => [-half + 1.4, p[1]]), 2, 0.95, { layer: 2 });
      chip(k, half * 0.72, 0, 4, 4, { t: 0.9, pins: 'qfn', mark: 'MCU' }); room.take(half * 0.72, 0, 4, 4);
      // tall ceramic capacitors right at the battery end
      for (let i = 0; i < 4; i++) k.move(-l * 0.245, (i - 1.5) * w * 0.2, 0, () => {
        const a = w * 0.16, b = 3; k.block([-b / 2 + 0.3, -a / 2, 0.05], [b / 2 - 0.3, a / 2, 2.2], ['ceramic', '#a48458'], { bevel: 0.1 });
        for (const e of [-1, 1]) k.block([e < 0 ? -b / 2 : b / 2 - 0.6, -a / 2 - 0.02, 0],
          [e < 0 ? -b / 2 + 0.6 : b / 2, a / 2 + 0.02, 2.24], 'solder', { bevel: 0.12 });
      });
      company(k, room, [half * 0.72, 0, 4.2, 4.2], { most: 8, size: 1, seed: 5, gap: 0.5 });
      // pad of soft grey under a plate of aluminium
      const z = h / 2 - up; k.block([x0, -w * 0.43, 1], [x1, w * 0.43, 1.35], ['foam', '#7d8288'], { bevel: 0.05 });
      k.block([x0 - 0.3, -w * 0.45, 1.35], [x1 + 0.3, w * 0.45, z], black, { bevel: 0.3, corner: 1 });
      if (k.near) for (let i = 0; i < 5; i++) k.block([x0 + 1 + i * 1.5 - 0.35, -w * 0.4, z - 0.02],
        [x0 + 1 + i * 1.5 + 0.35, w * 0.4, z + 0.015], ['dark', '#070708'], { bevel: 0, corner: 0.34 });
      k.on({ at: [x1 - (x1 - x0) * 0.26, 0, z], turn: 90 }, () => {
        k.text(`${amps}A`, ink, { y: 1.6, size: min(3, w * 0.2), bold: true, fit: w * 0.8 });
        k.text(`${cells}S`, ink, { y: -2, size: min(2.2, w * 0.15), fit: w * 0.8 });
      });
    });
    // more of the same below: what fills the space to the underside
    if (low > -h / 2 + 0.2) k.on({ at: [0, 0, low], out: [0, 0, -1], up: [0, 1, 0] },
      () => k.panel(0, 0, l * 0.5, w * 0.7, ['mask', '#2a2d35'], { layer: 1, round: 0.5 }));
    cable(ports.in, s.in, half - 3.4, 3.4); motorCables(half - 3.2, 3.2);
    signals.forEach((p) => p.padsAt.forEach((tip, i) => {
      lead(k, [[-half + 0.6, tip[1], tip[2]], tip], 1.2, WIRES.signal[i], { strip: 1.6, smooth: false });
    }));
  }
}

/** Four controllers on one bare board for a drone: transistors along two sides, motors at the corners, plugs in the middle */
export function fourInOne(k, s, entry, { low, top }) {
  const { l, w } = s, spec = entry.spec, ink = ['ink', '#e8e6de'], mask = s.colour ?? '#16181c', { ports } = entry, room = new Room(l, w, 0.4);
  // corners cut back, as such boards have them, and rubber in the holes
  const c = 2.6, X = l / 2, Y = w / 2;
  pcb(k, [[-X + c, -Y, 1], [X - c, -Y, 1], [X, -Y + c, 1], [X, Y - c, 1], [X - c, Y, 1], [-X + c, Y, 1], [-X, Y - c, 1], [-X, -Y + c, 1]],
    s.holes.map(([x, y, d]) => [x, y, d + 1.3]), low, top, mask);
  if (k.near) for (const [x, y, d] of s.holes) k.on({ at: [x, y, (low + top) / 2] },
    () => k.lathe([[d / 2 + 0.1, -1.5], [d / 2 + 1.1, -1.5, 0.3], [d / 2 + 1.1, -0.95], [d / 2 + 0.6, -0.9],
    [d / 2 + 0.6, 0.9], [d / 2 + 1.1, 0.95], [d / 2 + 1.1, 1.5, 0.3], [d / 2 + 0.1, 1.5]], ['silicone', '#c02a20'], { closed: true, n: 22 }));
  else for (const [x, y, d] of s.holes) k.on({ at: [x, y, top] }, () => k.ring(d / 2, d / 2 + 1.1, ['silicone', '#c02a20'], { layer: 2, n: 10 }));
  k.on({ at: [0, 0, top] }, () => {
    for (const [name, port] of Object.entries(ports)) for (const p of port.padsAt) {
      if (name.startsWith('motor')) { tin(k, p[0], p[1], 3.1, 2.9, p[2] - top + 0.05); room.take(p[0], p[1], 3.5, 3.4); }
      if (name === 'in') { tin(k, p[0] + 0.5, p[1], 3.8, 4, p[2] - top + 0.05); room.take(p[0] + 0.5, p[1], 4.4, 4.6); }
      if (name.startsWith('signal')) room.take(p[0], p[1], 2.6, 2.6, 0.1);
    }
    const [big] = s.chips.slice(-1), fets = s.chips.slice(0, -1);
    fets.forEach(([x, y, a, b, t]) => { mosfet(k, x, y, a, b, t, { mark: k.near ? 'N-FET' : null }); room.take(x, y, a + 0.4, b + 0.8); });
    // a second row on the long sides, so that every motor has its six
    for (const sx of [-1, 1]) for (const y of [16, -16]) if (room.free(sx * 5.2, y, 4.6, 3.4)) {
      mosfet(k, sx * 5.2, y, 4.4, 3.2, 1.1); room.take(sx * 5.2, y, 4.6, 3.6);
    }
    chip(k, big[0], big[1], big[2], big[3], { t: big[4], pins: 'qfn', mark: ['4 x MCU', '32 bit'] }); room.take(big[0], big[1], big[2], big[3]);
    Object.entries(ports).filter(([n]) => n.startsWith('signal')).forEach(([, port], i) => {
      const p = port.padsAt[1]; k.on({ at: [p[0], p[1], 0], turn: 90 }, () => header(k, 0, 0, 3, { pin: 0.6, high: p[2] - top, base: 1.9 }));
      if (k.near) k.text(`${i + 1}`, ink, { x: p[0], y: p[1] - 4.7, size: 1.1, bold: true });
    });
    if (!k.near) return;
    company(k, room, [big[0], big[1], big[2], big[3]], { most: 12, size: 1, seed: 4, gap: 0.5, mask: '#30343d' });
    for (const [i, [x, y, a, b]] of fets.entries()) company(k, room, [x, y, a, b], { most: 4, size: 1, seed: 11 + i, gap: 0.5 });
    k.sign('plus', ink, { x: -X + 5.4, y: 4.4, size: 1.6 }); k.sign('minus', ink, { x: -X + 5.4, y: -4.4, size: 1.6 });
    ['4 x', `${figure(spec.amps)} A`].forEach((line, i) => k.text(line, ink, { y: Y - 2.6 - i * 2.4, size: 1.6, bold: true, fit: 5.4 }));
    k.text(`${/(\d+)S\b/.exec(entry.name)?.[1]}S`, ink, { x: 0, y: -Y + 3, size: 1.9, bold: true });
  });
  if (k.near) k.on({ at: [0, 0, low], out: [0, 0, -1], up: [0, 1, 0] }, () => {
    k.text(`${figure(spec.amps)} A each, ${spec.minV} to ${spec.maxV} V`, ink, { y: -2, size: 1.4, fit: l * 0.7 });
    k.text('Four brushless controllers', ink, { y: 2, size: 1.8, bold: true, fit: l * 0.7 });
    vias(k, steps(24, (i) => [((i % 8) - 3.5) * 3.4, i < 8 ? 9 : i < 16 ? -9 : 7]), 0.6, '#2c3038');
  });
}
