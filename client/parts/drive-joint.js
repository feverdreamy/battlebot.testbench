// What limbs turn with: joint drives, gears without a motor, crossed roller bearings, the servo with a flange. The same numbers as
// core/catalog/forms/joints.js and mech.js. The side that turns points to +Y.
import { circle, clamp, spread } from './kit.js';
import { hole } from './bits.js';
import { BLACK, GREY, WHITE, block, flush, fresh, say } from './drive-common.js';

const { PI, cos, max, min, sin } = Math;
const DARK = ['dark', '#08080a'], SEAL = ['rubber', '#17181a'], NYLON = ['nylon-glass', '#17181b'];

/** The flange a limb is screwed to: ground steel, a ring of threads, a register in the middle and a mark for zero */
function flange(k, { r, y, out, n, pcd, d, bore = r * 0.3 }) {
  k.moves('spin', () => {
    k.lathe([[bore, y - 1.2], [r, y - 1.2], [r, y + out, 0.5], [r * 0.52, y + out, 0.2], [r * 0.52, y + out - 0.7, 0.1], [bore, y + out - 0.7, 0.3]], 'steel-turned', { closed: true });
    k.lathe([[0, y - 1.2], [bore + 0.1, y - 1.2], [bore + 0.1, y + out - 2.2], [0, y + out - 2.2]], DARK);
    for (const [x, z] of spread(n, pcd)) hole(k, d, { at: [x, y + out, z], out: [0, 1, 0], sink: d * 0.12, stuff: 'steel' });
    if (k.near) k.on({ at: [0, y + out, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => k.line([[0, r * 0.88], [0, r * 0.98]], max(0.35, r * 0.02), BLACK, { layer: 2 }));
  });
}

/** What leads are plugged into: a housing with two power contacts and three thin ones, their ends where the catalogue has them */
function sockets(k, ports, x, deep) {
  for (const [name, w, h, pin] of [['power', 11, 7.5, 1.05], ['signal', 9, 4.4, 0.36]]) {
    const pads = ports?.[name]?.padsAt; if (!pads) continue;
    const mid = pads.reduce((s, p) => s + p[2], 0) / pads.length, y = pads[0][1];
    k.block([x + 0.2, y - h / 2, mid - w / 2], [x + deep, y + h / 2, mid + w / 2], name === 'power' ? ['nylon', '#c9a227'] : NYLON, { axis: 'x', corner: 0.8, bevel: 0.25 });
    for (const p of pads) k.on({ at: [x, p[1], p[2]], out: [-1, 0, 0], up: [0, 1, 0] }, () => {
      k.ring(0, pin * 1.9, DARK, { layer: 2 });
      k.rod(pin, -2.5, 0, 'gold');
    });
  }
}

export function jointdrive(k, s, entry) {
  const R = s.d / 2 + 0.4, y0 = -s.l / 2, y1 = s.l / 2, rf = s.flange / 2, { spec = {} } = entry, body = fresh(k, ['anodised', s.colour ?? '#2b2f36']);
  // the can: turned from bar, ribs all round it over the windings, a step to the gear in front
  const line = [[rf * 0.5, y0], [R - 3, y0, 0.6], [R - 0.2, y0 + 2.8, 0.6]], n = k.fine(5, 4), soft = k.fine(0.2, 0), a = y0 + s.l * 0.17, pitch = (s.l * 0.62) / n, deep = clamp(R * 0.05, 1.4, 3);
  for (let i = 0; i < n; i++) {
    const y = a + i * pitch;
    line.push([R - 0.2, y, soft], [R - deep, y + 0.3], [R - deep, y + pitch * 0.42], [R - 0.2, y + pitch * 0.42 + 0.3, soft]);
  }
  line.push([R - 0.2, y1 - 1.8, 0.4], [R - 1.8, y1, 0.3], [rf + 1.4, y1, 0.3], [rf + 1.4, y1 - 2.4], [rf * 0.5, y1 - 2.4]);
  k.lathe(line, body, { closed: true });
  // the bright ring that lies on what the drive is screwed to, with its eight threads, and the seal round the flange
  const thread = s.d > 95 ? 5 : 4, pr = R * 0.86;
  k.on({ at: [0, y1, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => k.ring(rf + 1.6, R * 0.955, 'aluminium', { layer: 1 }));
  for (const [x, z] of spread(8, pr, 0.2)) hole(k, thread * 0.84, { at: [x, y1 + 0.04, z], out: [0, 1, 0], sink: thread * 0.14, stuff: 'aluminium' });
  k.lathe([[rf + 0.15, y1 - 2.3], [rf + 1.4, y1 - 2.3], [rf + 1.4, y1 - 0.25, 0.2], [rf + 0.15, y1 - 0.7, 0.2]], SEAL, { closed: true });
  flange(k, { r: rf, y: y1, out: s.out, n: 6, pcd: rf * 0.72, d: thread });
  if (k.near) k.on({ at: [0, y1, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
    const r = (rf + 1.6 + pr - thread * 0.6) / 2, size = min(3.2, (pr - thread * 0.6 - rf - 1.6) * 0.5);
    if (size > 0.9) {
      k.arcText(`${say(spec.Nm)} N m`, BLACK, { r, size, angle: 90, bold: true });
      k.arcText(`${say(spec.gear, 3)}:1`, BLACK, { r, size, angle: 0 });
      k.arcText(`${spec.volts} V`, BLACK, { r, size, angle: 180 });
    }
  });
  // behind: a lid over the board, eight flush screws, what it is, and a light that says it is on
  k.lathe([[0, y0 - 0.02], [R * 0.8, y0 - 0.02], [R * 0.8, y0 + 0.6], [0, y0 + 0.6]], fresh(k, ['anodised-matt', '#17191d']));
  k.on({ at: [0, y0, 0], out: [0, -1, 0], up: [0, 0, 1] }, () => {
    k.ring(R * 0.795, R * 0.81, DARK, { layer: 2 });
    if (!k.near) return;
    block(k, [[entry.id?.startsWith('joint-') ? entry.id.toUpperCase() : `${say(spec.Nm)} N m`, R * 0.15, true], [`${say(spec.contNm)} N m ALL DAY  ${say(spec.stallA)} A`, R * 0.062], ['ENCODER BOTH SIDES OF THE GEAR', R * 0.045]], GREY, { y: R * 0.06, w: R * 1.15 });
    k.ring(0, R * 0.035, ['lit', '#ff8a3c'], { layer: 4 }); k.sign('arrow', 'ink', { x: 0, y: -R * 0.5, size: R * 0.16 });
  });
  for (let i = 0; i < 8; i++) { const t = (i + 0.5) * (PI / 4); flush(k, 2.5, { at: [cos(t) * R * 0.7, y0 - 0.02, sin(t) * R * 0.7], out: [0, -1, 0] }); }
  // the box its leads are plugged into
  const x = -R - s.d * 0.11;
  k.block([x + 3, y0 + 2, -s.d * 0.2], [-R * 0.8, y0 + s.l * 0.62, s.d * 0.2], body, { axis: 'x', corner: 2.4, bevel: 0.4 });
  k.block([x + 1.6, y0 + 3.4, -s.d * 0.18], [x + 3.2, y0 + s.l * 0.62 - 1.4, s.d * 0.18], ['rubber', '#111214'], { axis: 'x', corner: 1.8, bevel: 0.2 });
  sockets(k, entry.ports, x, 3.4);
}

export function gearhead(k, s, entry) {
  const R = s.d / 2, y0 = -s.l / 2, y1 = s.l / 2, rf = s.flange / 2, { spec = {} } = entry, bore = s.bore / 2;
  const body = fresh(k, ['anodised', s.colour ?? '#383b41']), cut = [y0 + s.l * 0.4, y0 + s.l * 0.66];
  k.lathe([[bore + 2, y0 + 1.5], [R - 0.4, y0 + 1.5], [R, y0 + s.l * 0.2, 0.4], [R, cut[0], 0.2], [R - 1.2, cut[0] + 0.2], [R - 1.2, cut[1] - 0.2], [R, cut[1], 0.2], [R, y1, 0.8], [rf + 1.4, y1, 0.3], [rf + 1.4, y1 - 2.4], [bore + 2, y1 - 2.4]], body, { closed: true });
  // the ring with the inner teeth is steel, and one sees it between the two halves
  k.tube(R + 0.3, R - 1.4, cut[0] + 0.15, cut[1] - 0.15, 'steel', { bevel: 0.3 });
  k.lathe([[bore + 0.02, y0], [R * 0.94, y0, 0.6], [R * 0.94, y0 + 1.7], [bore + 0.02, y0 + 1.7]], 'aluminium', { closed: true });
  k.lathe([[bore, y0 + 0.4], [bore + 2.2, y0 + 0.4], [bore + 2.2, y0 + s.l * 0.4], [bore, y0 + s.l * 0.4]], 'steel', { closed: true });
  for (const [x, z] of spread(4, s.d * 0.21, PI / 4)) hole(k, 3.4, { at: [x, y0, z], out: [0, -1, 0], stuff: 'aluminium' });
  for (const [x, z] of spread(8, R * 0.86)) hole(k, 3.4, { at: [x, y1, z], out: [0, 1, 0], stuff: 'aluminium' });
  for (const [x, z] of spread(8, R * 0.86, PI / 8)) flush(k, 3, { at: [x, y1, z], out: [0, 1, 0] });
  k.lathe([[rf + 0.15, y1 - 2.3], [rf + 1.4, y1 - 2.3], [rf + 1.4, y1 - 0.25, 0.2], [rf + 0.15, y1 - 0.7, 0.2]], SEAL, { closed: true });
  flange(k, { r: rf, y: y1, out: s.out, n: 8, pcd: rf * 0.74, d: clamp(rf * 0.15, 3, 6) });
  if (k.near) k.on({ at: [0, y0, 0], out: [0, -1, 0], up: [0, 0, 1] }, () => {
    k.arcText(`${say(spec.ratio, 3)}:1  ${say(spec.Nm)} N m`, BLACK, { r: R * 0.72, size: R * 0.08, angle: 90, bold: true });
    k.arcText(s.wave ? 'NO PLAY' : `${say(spec.inRpm)} RPM IN`, BLACK, { r: R * 0.72, size: R * 0.06, angle: 270 });
  });
}

export function crossroller(k, s) {
  const [R, r, h] = [s.od / 2, s.d / 2, s.w / 2], mid = (R + r) / 2, gap = max(0.25, (R - r) * 0.05), big = s.od > 100, n = big ? 12 : 8, d = max(2.4, (R - r) * 0.26);
  const face = (ro, ri, at, turn = 0) => {
    const holes = spread(n, at, turn).map(([x, z]) => circle(d / 2, k.fine(14, 6), x, z));
    k.prism([circle(ro, k.round(ro)), circle(ri, k.round(ri)), ...holes], -h, h, 'steel', { bevel: [0.35, 0.35], face: 'turned' });
  };
  face(R, mid + gap, R - (R - mid) * 0.46);
  k.moves('spin', () => face(mid - gap, r, r + (mid - r) * 0.46, PI / n));
  // sealed on both sides; the split of the outer ring shows as a line round it
  k.tube(mid + gap + 0.05, mid - gap - 0.05, -h + 0.5, h - 0.5, SEAL);
  k.lathe([[R - 0.4, -0.12], [R + 0.02, -0.12], [R + 0.02, 0.12], [R - 0.4, 0.12]], DARK, { closed: true });
  if (k.near) k.on({ at: [0, h, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
    const size = min(2.6, (R - mid) * 0.2); if (size > 0.7) k.arcText(`${s.d} x ${s.od} x ${s.w}`, { stuff: 'ink', colour: '#4a4c50' }, { r: R - size * 0.9, size, angle: 90 + 180 / n });
  });
}

export function blockservo(k, s, entry) {
  const x0 = s.shaftIn - s.l, x1 = s.shaftIn, y0 = -s.h / 2, y1 = s.h / 2, w = s.w / 2, rf = s.flange / 2, { spec = {} } = entry;
  const body = fresh(k, ['anodised', s.colour ?? '#2b2f36']), lid = y1 - s.h * 0.26, foot = y0 + s.h * 0.12;
  k.block([x0, foot + 0.15, -w], [x1, lid - 0.15, w], body, { axis: 'y', corner: 5, bevel: 0.5 });
  k.block([x0, lid + 0.1, -w], [x1, y1, w], body, { axis: 'y', corner: 5, bevel: 0.7 });
  k.block([x0, y0, -w], [x1, foot - 0.1, w], body, { axis: 'y', corner: 5, bevel: 0.7 });
  for (const y of [lid, foot]) k.block([x0 + 0.5, y - 0.3, -w + 0.5], [x1 - 0.5, y + 0.3, w - 0.5], DARK, { axis: 'y', corner: 4.6, bevel: 0 });
  for (const side of [1, -1]) for (let i = 0; i < 5; i++) {
    const [z0, z1] = side > 0 ? [w - 0.3, w + 1.6] : [-w - 1.6, -w + 0.3], y = y0 + 8 + i * 9; if (y + 4 > lid - 1) continue;
    k.block([x0 + 6, y, z0], [x0 + s.l * 0.62, y + 4, z1], body, { bevel: 0.4 });
  }
  for (const [x, z] of [x0 + 8, x1 - 6].flatMap((x) => [[x, 8 - w], [x, w - 8]])) { hole(k, 4.2, { at: [x, y1, z], out: [0, 1, 0], stuff: 'aluminium' }); flush(k, 4, { at: [x, y0, z], out: [0, -1, 0] }); }
  k.lathe([[rf + 0.15, y1 - 0.4], [rf + 2, y1 - 0.4], [rf + 2, y1 + 0.5, 0.3], [rf + 0.15, y1 + 0.2, 0.2]], SEAL, { closed: true });
  flange(k, { r: rf, y: y1, out: s.out, n: 6, pcd: rf * 0.68, d: 3.4 });
  k.block([x0 - 7.4, y0 + 8, -13], [x0 + 1, y0 + 24, 13], body, { axis: 'x', corner: 2.4, bevel: 0.4 });
  sockets(k, entry.ports, x0 - 9, 3);
  if (k.near) for (const side of [1, -1]) k.on({ at: [x0 + s.l * 0.8, y0 + s.h * 0.42, side * w], out: [0, 0, side], up: [0, 1, 0] }, () => block(k, [[`${say(spec.Nm)} N m`, 6, true], [`${spec.volts} V  ${say(spec.degPerSec)} DEG/S`, 2.4]], WHITE, { w: s.l * 0.3 }));
}
