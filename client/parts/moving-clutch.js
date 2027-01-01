// Clutches and brakes with a coil, as core/catalog/forms/clutch.js has them: a flange with the coil that stands still, a cup of yellow chromate
// steel that turns over it with one shaft, and a plate on three leaf springs that turns with the other and is pulled against it.
//   brake   the same without the cup: the plate comes down on the coil itself · hold   springs push it shut, the coil opens it, and so does a lever
import { emclutch as FORM, corner, slices } from '../../core/catalog/forms/clutch.js';
import { circle, openings, rect, spread } from './kit.js';
import { lead, rivet, screw } from './bits.js';
import { sideGrub } from './drive-common.js';
import { ETCHED, fillet, onFace, sides as round, solid } from './rolling-shared.js';

const { PI, max, min } = Math;
const sides = (k, r) => min(round(k, r), k.near ? 48 : 32);                   // six rings of that many corners: more is not seen from 30 cm
const YELLOW = { stuff: 'zinc-yellow', gloss: 0.02 }, LINING = { stuff: 'phenolic', colour: '#4d3b2c', pattern: 'pores', pitch: 0.7, gloss: -0.3 },
  POTTING = { stuff: 'epoxy', colour: '#5b1712', gloss: 0.1 }, SHELL = 'black-oxide', DARK = ['dark', '#0b0b0c'];

export function emclutch(k, s, entry) {
  const y = slices(s), r = s.od / 2, bore = s.d / 2, boss = max(bore + 3.75, r * 0.36), hold = s.does === 'hold';
  const g = { y, r, bore, boss, hold, spec: entry.spec ?? {}, cast: hold ? (s.colour ? ['paint', s.colour] : 'aluminium-cast') : s.colour ? ['paint', s.colour] : SHELL };
  still(k, s, g);
  if (s.does === 'clutch') cup(k, s, g); else pad(k, s, g);
  if (hold) release(k, s, g);
  k.moves('follow', () => armature(k, s, g));
  board(k, s, g);
}

/** The flange, the shell of the coil on it and what is cast round the wire */
function still(k, s, { y, r, bore, boss, hold, cast }) {
  const at = corner(s), eyes = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => circle(s.bolt * 0.54, k.fine(14, 8), a * at, b * at));
  const inner = hold ? bore + 0.3 : boss * 0.86, R = s.does === 'clutch' ? r * 0.95 : hold ? r - 0.95 : r, n = sides(k, R);
  solid(k, [rect(s.side, s.side).map((p) => [...p, s.bolt * 1.15]), circle(inner, k.fine(28, 14)), ...eyes], y.a, y.flange, cast, { bevel: hold ? 0.5 : 0.3, face: 'milled' });
  // worn bright where the washers of its four screws will sit
  if (k.near) onFace(k, y.flange, 1, () => { for (const [a, b] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) k.move(a * at, b * at, 0, () => k.ring(s.bolt * 0.56, s.bolt * 0.98, 'steel-turned', { layer: 1 })); });
  const open = y.coil, deep = min(1.6, (open - y.flange) * 0.2), a = R * 0.9, b = max(boss * 1.12, R * 0.56);
  // two pole rings of iron with the coil cast in between them
  k.lathe([[a, y.flange - 0.1], [R, y.flange - 0.1], [R, open, min(1.4, r * 0.03)], [a, open, 0.3]], cast, { closed: true, n });
  k.lathe([[inner, y.flange - 0.1], [b, y.flange - 0.1], [b, open, 0.3], [inner, open, 0.3]], cast, { closed: true, n: sides(k, b) });
  k.shade(0.85, () => k.lathe([[b - 0.1, open - deep], [a + 0.1, open - deep]], POTTING, { bevel: 0, n }));
  if (!k.near) return;
  // the seam where the field was pressed into its flange, and the groove a lathe leaves
  k.shade(0.5, () => k.lathe([[R + 0.02, y.flange], [R - 0.35, y.flange + 0.25], [R + 0.02, y.flange + 0.5]], cast, { bevel: 0, n }));
  if (hold) for (let i = 1; i < 5; i++) { const h = y.flange + ((open - y.flange) * i) / 5; k.lathe([[R - 0.05, h - 0.7], [R + 0.95, h - 0.45, 0.2], [R + 0.95, h + 0.45, 0.2], [R - 0.05, h + 0.7]], cast, { n, bevel: 0.1 }); }
}

/** The rotor of a clutch: a cup over the coil. Its face is cut through in two rows, so that the field has to go round through the plate */
function cup(k, s, { y, r, bore, boss }) {
  const n = sides(k, r), lip = y.coil - s.w * 0.16, face = y.face - 0.7, inner = bore + 0.1;
  const slots = (outer, in_, count) => openings(count, outer, in_, r * 0.1, k.fine(5, 3), count === 6 ? 0.2 : 0);
  k.moves('spin', () => {
    k.lathe([[r * 0.955, lip], [r, lip, 0.35], [r, y.rotor + 0.1], [r * 0.955, y.rotor + 0.1]], YELLOW, { closed: true, n });
    k.prism([circle(r, n), circle(inner, k.fine(24, 12)), ...slots(r * 0.85, r * 0.79, 6), ...slots(r * 0.6, r * 0.54, 4)], y.rotor, face, YELLOW, { bevel: 0.3, face: 'turned' });
    k.lathe([[inner, y.a + 0.6], [boss * 0.8, y.a + 0.6, 0.4], [boss * 0.8, y.rotor + 0.1], [inner, y.rotor + 0.1]], YELLOW, { closed: true, n: sides(k, boss) });
    k.lathe([[r * 0.62, face - 0.1], [r * 0.78, face - 0.1], [r * 0.78, y.face, 0.15], [r * 0.62, y.face, 0.15]], LINING, { closed: true, n });
    keyway(k, s, inner, y.a + 0.6, face);
  });
}

/** What the plate of a brake comes down on: a ring of lining let into the poles */
function pad(k, s, { y, r }) {
  k.lathe([[r * 0.58, y.coil - 0.8], [r * 0.8, y.coil - 0.8], [r * 0.8, y.face, 0.2], [r * 0.58, y.face, 0.2]], LINING, { closed: true, n: sides(k, r) });
}

function keyway(k, s, inner, a, b) {
  if (!k.near) return;
  const w = min(s.d * 0.3, 14), deep = w * 0.42;
  k.shade(0.55, () => k.block([-w / 2, a + 0.1, inner - 0.2], [w / 2, b - 0.1, inner + deep], DARK, { axis: 'y', bevel: 0 }));
}

/** The half that follows: a plate, three leaf springs, a hub with two set screws */
function armature(k, s, { y, r, bore, boss, hold, spec }) {
  const R = hold ? r * 0.82 : r * 0.955, n = sides(k, R), inner = bore + 0.1, t = s.w * 0.022, reach = r * 0.6;
  const holes = hold ? [] : spread(3, r * 0.7, PI / 3).map(([u, v]) => circle(r * 0.085, k.fine(14, 8), u, v));
  k.prism([circle(R, n), circle(boss * 1.12, k.fine(28, 14)), ...holes], y.armature, y.back, hold ? 'steel-turned' : YELLOW, { bevel: 0.3, face: 'turned' });
  if (!hold) {
    const wide = r * 0.19, head = min(r * 0.075, (y.b - y.springs) * 0.55), line = [[-r * 0.29, reach - wide / 2], [r * 0.55, reach - wide / 2], [r * 0.55, reach + wide / 2], [-r * 0.29, reach + wide / 2]].map((p) => [...p, wide * 0.42]);
    k.around(3, () => {
      k.prism([line], y.back + 0.02, y.back + t, 'spring-steel', { bevel: 0.05, grain: 'along' });
      if (k.near) k.prism([line], y.back + t + 0.1, y.back + 2 * t + 0.1, 'spring-steel', { bevel: 0.05, grain: 'along' });
      const top = y.back + (k.near ? 2 * t + 0.1 : t);
      rivet(k, head, { at: [r * 0.44, top, reach], out: [0, 1, 0], stuff: 'steel' });
      rivet(k, head, { at: [-r * 0.18, max(top, y.springs), reach], out: [0, 1, 0], stuff: 'steel' });
    }, { axis: 'y' });
  }
  // The hub: a star that the springs are riveted to, and a neck with the set screws
  const star = hold ? [circle(boss * 1.15, k.fine(6, 6))] : [circle(r * 0.66, k.fine(42, 22)), ...spread(3, r * 0.5, 0).map(([u, v]) => circle(r * 0.1, k.fine(14, 8), u, v))];
  k.prism([star[0], circle(inner, k.fine(24, 12)), ...star.slice(1)], y.back + s.w * 0.05, y.springs, 'steel-turned', { bevel: 0.35, face: 'turned' });
  k.lathe([[inner, y.armature - 0.4], [boss, y.armature - 0.4, 0.2], [boss, y.b, 0.5], [inner, y.b, 0.35]], 'steel-turned', { closed: true, n: sides(k, boss) });
  fillet(k, boss, y.springs, min(0.8, s.w * 0.02), 'steel-turned');
  keyway(k, s, inner, y.armature, y.b);
  if (!k.near) return;
  for (const turn of [0, 90]) sideGrub(k, min(max(2.5, s.d * 0.26), (y.b - y.springs) * 0.8), boss, (y.springs + y.b) / 2, turn, 'steel-turned');
  if (!hold && r > 24) onFace(k, y.springs, 1, () => k.arcText(`${spec.Nm} N·m`, ETCHED, { r: r * 0.5, size: min(3.2, r * 0.055), angle: 30 }));
}

/** Of a brake that holds by its springs: the ring with the springs in it, on three screws, and the lever that lets go by hand */
function release(k, s, { y, r, cast }) {
  const n = sides(k, r), a = y.face - s.w * 0.02, b = y.armature + s.w * 0.1, top = y.back + s.w * 0.05;
  k.lathe([[r * 0.84, a], [r * 0.97, a, 0.4], [r * 0.97, b, 0.4], [r * 0.84, b]], cast, { closed: true, n });
  for (const [u, v] of spread(3, r * 0.9, PI / 6)) {
    k.rod(s.bolt * 0.42, y.flange, top - 0.1, 'zinc', { u, v, n: k.fine(16, 8) });
    screw(k, `M${s.bolt}`, { at: [u, top, v], out: [0, 1, 0], head: 'hex', stuff: 'zinc' });
  }
  const wire = max(1.3, r * 0.045), path = [[0, y.back, r * 0.88], [0, y.back + s.w * 0.02, r * 1.02], [0, y.a + s.w * 0.72, r * 1.2]];
  k.pipe(path, wire, ['powder', '#b3201a']);
  k.ball(wire * 1.4, path.at(-1), ['rubber', '#b3201a']);
}

/** The little box beside the coil that keeps its current even, its label, and the two leads */
function board(k, s, { spec }) {
  const b = FORM.span(s), pads = FORM.leads(s), stuff = ['nylon-glass', '#1b1c1f'];
  k.block([b.x0, b.y0 + 0.05, -b.z], [b.x1, b.y1, b.z], stuff, { axis: 'y', corner: k.near ? 1.6 : 0, bevel: 0.4 });
  const long = b.z * 2 - 3, wide = b.x1 - b.x0 - 4;
  k.on({ at: [(b.x0 + b.x1) / 2 + 0.6, b.y1, 0], out: [0, 1, 0], up: [1, 0, 0] }, () => {
    k.panel(0, 0, long, wide, ['film', '#e6e4dc'], { layer: 1, round: 0.6 });
    if (!k.near) return;
    const size = min(1.5, wide * 0.15), ink = ['ink', '#16171b'], hold = s.does !== 'clutch';
    k.text(`${hold ? 'BRAKE' : 'CLUTCH'}  ${spec.Nm} N·m`, ink, { size, y: wide * 0.22, fit: long * 0.92, bold: true });
    k.text(`${spec.minV}–${spec.maxV} V  ${spec.watts} W`, ink, { size: size * 0.8, y: -wide * 0.04, fit: long * 0.92 });
    k.text(s.does === 'hold' ? 'without current: shut' : 'without current: open', ink, { size: size * 0.66, y: -wide * 0.27, fit: long * 0.92 });
  });
  const from = (p) => [[b.x1 - 1.5, p[1], p[2]], [(b.x1 + p[0]) / 2, p[1], p[2]], p];
  pads.power.forEach((p, i) => lead(k, from(p), b.od, i ? '#17181a' : '#b3161b', { strip: 2.6 }));
  pads.signal.forEach((p, i) => lead(k, from(p), 1.5, ['#17181a', '#b3161b', '#e8e6df'][i], { strip: 2 }));
}
