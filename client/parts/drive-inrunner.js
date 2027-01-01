// Inrunners: a closed can that stands still, with a magnet on the shaft inside it. Car motors, and what drives the better gearboxes.
// The same numbers as core/catalog/forms/motors.js: caps of 11 % of the length at both ends, holes at 45 degrees in the front.
import { circle, clamp, mix, slot, spread } from './kit.js';

import { block, called, flush, fresh, GREY, lengthwise, onCan, outputShaft, phaseLeads, printOn, race, rims, say, sides,
  WHITE } from './drive-common.js';

const { PI, cos, max, min, round, sin } = Math;

/* The jacket: smooth with two bright rings · ribs along it with flats for the print · grooves turned round it · deep ribs in four groups */
const JACKETS = [[32, 'smooth'], [39.9, 'ribbed'], [52, 'turned'], [Infinity, 'deep']];
export const jacketOf = (d) => JACKETS.find(([most]) => d < most)[1];

export function inrunner(k, s, entry) {
  const { l, d } = s, R = d / 2, back = -l / 2, front = l / 2, cap = max(3, l * 0.11), caps = s.capColour ?? '#8d1f1b',
    { spec = {} } = entry, jacket = jacketOf(d);
  housing(k, { R, from: back + cap, to: front - cap, jacket, colour: s.colour ?? '#2f3238' });
  noseCap(k, s, { R, from: front - cap, front, caps });
  tailCap(k, { R, back, to: back + cap, caps, shaft: s.shaft / 2, big: d > 40 });
  outputShaft(k, { d: s.shaft, start: front - 1, front: front + 2, out: s.out - 2 });
  const pads = entry.ports?.leads?.padsAt; if (pads) leads(k, s, R, back + cap / 2, pads, cap);
  if (spec.sensored) sensorPort(k, R, back + cap / 2, cap);
  const kv = `${round(spec.kv ?? spec.rpmV ?? 0)} Kv`, more = `${spec.poles ?? 4} poles  ${say(spec.maxA ?? 0)} A max`,
    ink = s.colour ? WHITE : GREY, size = called(entry, s), long = l - 2 * cap;
  if (jacket === 'turned') { const big = min(R * 0.24, long * 0.075);
    for (const a of [100, 280]) printOn(k, R, 0, a,
    () => block(k, [[size, big, true], [kv, big * 0.6], [more, big * 0.34]], ink, { w: R, wrap: R })); return; }
  lengthwise(k, jacket === 'smooth' ? R : R * 0.965 + 0.02,
    { y: 0, long, size, kv, more, iron: `shaft ${say(s.shaft)} mm`, ink, angle: 90, big: min(R * 0.2, long * 0.1) });
}

/** The jacket between two caps, y from..to. Everything stays inside R; what lies deeper is at 0.92 R, as the catalogue has it */
export function housing(k, { R, from, to, jacket, colour, u = 0, v = 0 }) {
  const stuff = fresh(k, [jacket === 'smooth' ? 'anodised' : 'anodised-matt', colour]), n = sides(k, R), long = to - from, low = R * 0.92,
    flat = R * 0.965;
  k.move(u, 0, v, () => {
    if (jacket === 'smooth') {
      k.lathe([[R, from, 0], [R, to, 0]], stuff, { bevel: 0, n });
      for (const y of [from + long * 0.055, to - long * 0.055]) k.lathe([[R + 0.02, y - long * 0.012], [R + 0.02, y + long * 0.012]],
        'aluminium', { bevel: 0, crease: 5, n });
      return;
    }
    if (jacket === 'turned') {
      const zone = long * 0.3, count = k.near ? clamp(round(zone / 2.6), 3, 6) : 3, pitch = zone / count, line = [[R, from, 0]],
        fins = (start) => {
        for (let i = 0; i < count; i++) { const y = start + i * pitch;
          line.push([R, y, 0], [low, y + pitch * 0.1, 0], [low, y + pitch * 0.5, 0], [R, y + pitch * 0.6, 0]); }
      };
      fins(from + long * 0.03); fins(to - long * 0.03 - zone + pitch * 0.4); line.push([R, to, 0]);
      k.lathe(line, stuff, { bevel: 0, n });
      for (const y of [from + long * 0.05 + zone, to - long * 0.05 - zone]) k.lathe([[R + 0.02, y - 0.35], [R + 0.02, y + 0.35]], 'aluminium',
        { bevel: 0, crease: 5, n });
      return;
    }
    k.prism(ribbed(R, jacket === 'deep' ? low - R * 0.02 : low, flat, jacket, k.near), from, to, stuff,
      { bevel: k.fine(0.3, 0), corner: k.fine(0.45, 0), grain: 'along', crease: 30 });
    // the caps are as wide as the ribs
    for (const [y, way] of [[from, 1], [to, -1]]) k.on({ at: [0, y, 0], out: [0, way, 0] },
      () => k.ring(low * 0.95, R - 0.3, stuff, { layer: 0, shade0: 0.4, shade1: 0.7, n: k.fine(40, 18) }));
  });
}

/** Ribs all round but for two flats at +-z (print) or, deep, in four groups with smooth lands between */
function ribbed(R, low, land, jacket, near) {
  const out = [], put = (r, a) => out.push([r * cos((a * PI) / 180), r * sin((a * PI) / 180)]), deep = jacket === 'deep',
    fields = deep ? [[-37, 37], [143, 217]] : [[-52, 52], [128, 232]], count = near ? (deep ? 7 : 9) : 4;
  let last = null;
  for (const [a, b] of fields) {
    if (last !== null) for (let i = 1; i < (near ? 9 : 4); i++) put(land, mix(last, a, i / (near ? 9 : 4)));
    const pitch = (b - a) / count; for (let i = 0; i < count; i++) {
      const c = a + (i + 0.5) * pitch; put(low, c - pitch * 0.5); put(low, c - pitch * 0.34); put(R, c - pitch * 0.2); put(R, c + pitch * 0.2);
      put(low, c + pitch * 0.34);
    }
    put(low, b); last = b;
  }
  for (let i = 1; i < (near ? 9 : 4); i++) put(land, mix(last, fields[0][0] + 360, i / (near ? 9 : 4)));
  return out;
}

/** The cap at the shaft's end: four tapped holes to hold it by, two screws of its own, the bearing in a low boss */
function noseCap(k, s, { R, from, front, caps }) {
  const stuff = ['anodised', caps], n = sides(k, R), c = min(1.2, (front - from) * 0.25), boss = max(s.shaft, R * 0.34), f = k.near ? 0.2 : 0,
    holes = spread(s.holes ?? 4, s.pcd / 2, PI / 4);
  k.lathe([[R - 0.35, from + 0.35, 0], [R, from + 0.7, 0], [R, front - c, f], [R - c, front, 0]], stuff, { bevel: 0, n });
  k.lathe([[R - 0.3, from], [R - 0.3, from + 0.4]], ['dark', '#0b0b0c'], { bevel: 0, n });
  k.prism([circle(R - c, n), ...holes.map(([x, z]) => circle(s.thread * 0.47, k.fine(16, 6), x, z))], front - 3, front, stuff,
    { bevel: 0, caps: [false, true], face: 'turned' });
  k.shade(0.3, () => { for (const [x, z] of holes) k.rod(s.thread * 0.5, front - 3.1, front - 3, 'dark', { u: x, v: z, bevel: 0, n: 8 }); });
  rims(k, holes, s.thread * 0.94, front, 'aluminium');
  // bright ring where the face was turned last
  k.on({ at: [0, front, 0], out: [0, 1, 0] }, () => k.ring(R - c - 0.35, R - c, 'aluminium', { layer: 1, lean0: 0.3, lean1: 0.7, n }));
  k.lathe([[boss, front - 0.2, 0], [boss, front + 2, k.near ? 0.35 : 0], [boss * 0.84, front + 2, 0], [boss * 0.84, front + 1.2, 0]], stuff,
    { bevel: 0, n: k.fine(36, 12) });
  race(k, { r: s.shaft / 2, R: boss * 0.85, y: front + 1.5 });
  const r = min(R - c - s.thread * 1.05, R * 0.84);
  if (k.near && r > s.pcd / 2) for (const [x, z] of spread(4, r)) flush(k, max(1.6, s.thread * 0.62), { at: [x, front, z], out: [0, 1, 0] });
}

/** The cap at the back: four screws that go through to the front, a cover over the bearing */
export function tailCap(k, { R, back, to, caps, shaft, big = false, u = 0, v = 0 }) {
  const stuff = ['anodised', caps], n = sides(k, R), high = to - back, c = min(1.8, high * 0.3), f = k.near ? 0.2 : 0, inner = R * 0.62;
  k.move(u, 0, v, () => {
    k.lathe([[inner, back + 0.5, 0], [inner, back, f], [R - c, back, f], [R, back + c, f], [R, to - 0.7, 0], [R - 0.35, to - 0.35, 0]], stuff,
      { bevel: 0, n });
    k.lathe([[R - 0.3, to - 0.4], [R - 0.3, to]], ['dark', '#0b0b0c'], { bevel: 0, n });
    k.lathe([[0, back + 0.5], [inner, back + 0.5]], big ? ['anodised', '#1c1d21'] : stuff, { bevel: 0, n: k.fine(40, 14) });
    k.lathe([[shaft * 2.5, back + 0.5, 0], [shaft * 2.5, back - 0.15, f], [shaft * 1.9, back - 0.15, 0], [shaft * 1.9, back + 0.6, 0]],
      big ? 'aluminium' : stuff, { bevel: 0, n: k.fine(28, 10) });
    race(k, { r: shaft, R: shaft * 1.92, y: back + 0.25, way: -1, seal: '#1d3a66' });
    k.moves('spin', () => k.rod(shaft * 0.99, back + 0.05, back + 2, 'steel', { bevel: 0.2, n: k.fine(18, 8) }));
    const t = clamp(R * 0.11, 2, 4), at = (inner + R - c * 0.6) / 2;
    for (const [x, z] of spread(4, at, PI / 4)) flush(k, t, { at: [x, back, z], out: [0, -1, 0] });
    if (big && k.near) for (let i = 0; i < 4; i++) k.on({ at: [0, back + 0.5, 0], out: [0, -1, 0], up: [1, 0, 0], turn: 45 + i * 90 },
      () => k.move(0, inner * 0.76, 0,
      () => k.flat(slot(inner * 0.4, inner * 0.12), ['dark', '#0b0b0d'], { layer: 2 })));
  });
}

/** Three wires side by side through one rubber lip in the side of the cap */
function leads(k, s, R, y, pads, cap) {
  const od = s.lead, wide = pads.at(-1)[2] - pads[0][2] + od * 1.9, high = min(cap * 0.86, od * 1.7),
    x = Math.sqrt(max(1, R * R - (wide / 2) ** 2)) - 0.4;
  k.on({ at: [-x, y, 0], out: [-1, 0, 0], up: [0, 1, 0] },
    () => k.prism([slot(wide, high, 0, 0, 0, k.fine(8, 3))], -1, R - x + od * 0.32, ['rubber', '#141416'], { bevel: min(0.6, od * 0.15) }));
  phaseLeads(k, pads, od, (i, tip) => [[-R * 0.7, y, tip[2]], [-R * 1.02, tip[1], tip[2]]],
    { reach: 2.9, sleeve: od > 3.5 ? ['#17181a', '#b3161b', '#d8b11f'] : '#141416',
    colours: od > 3.5 ? ['#17181a', '#17181a', '#17181a'] : undefined });
}

/** Six pins behind a dust cap, on a motor that says it has sensors */
export function sensorPort(k, R, y, cap) {
  onCan(k, R, y, 125, () => {
    k.block([-5.4, -min(2.4, cap * 0.45), -3], [5.4, min(2.4, cap * 0.45), 0.7], ['nylon', '#1c1d20'], { bevel: 0.3 });
    for (let i = 0; i < 6; i++) k.panel((i - 2.5) * 1.5, 0, 0.6, 1.4, 'gold', { layer: 2, lift: 0.72 });
  });
}
