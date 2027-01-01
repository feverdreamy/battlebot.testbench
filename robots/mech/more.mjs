// More builds to try balance on: other numbers of legs, legs on wheels, a gyro on the back, one four times heavier.
import { Maker, plain as tall } from './build.mjs';
import * as shared from '../../../r3/mechs/designs.mjs';
import { COMPONENTS } from '../../core/catalog.js';

const r1 = (x) => Math.round(x * 10) / 10;
/** Plain drawn 1.59 times as long, with the drives that belong to it: about four times the mass. */
export const big = () => tall(1.587);

/** n legs with three joints and a rubber ball each, round a flat body. wheels: a driven wheel at the end instead of the ball. */
export function crawler(n, { wheels = false, name = `Crawler ${n}` } = {}) {
  const m = new Maker(name, `${n} legs with three joints each${wheels ? ', on wheels' : ''}.`, { mass: 40, money: 100000, size: [900, 900, 900], volts: 105, arena: { place: 'shop', box: 7, lid: 3 } });
  const J = 'joint-25', D = COMPONENTS[J].shape, r = wheels ? 37.5 : 18, thigh = 150, shin = 150, zh = r + 270, t = 7, pairs = n === 3 ? null : n / 2;
  const wide = wheels ? 128 : 90, spots = n === 3 ? [[130, 0], [-100, 110], [-100, -110]] : Array.from({ length: pairs }, (_, i) => [1, -1].map((s) => [pairs === 1 ? 0 : 150 - (300 * i) / (pairs - 1), wide * s])).flat();
  m.part('deck', 'frame', 'al7075', `box(${n === 3 ? 420 : 510}, ${2 * wide + 20}, 6, {chamfer: 2}).move(${n === 3 ? 25 : 0}, 0, ${r1(zh + D.d / 2 + 3)}).sub(${spots.map(([x, y]) => (y ? `box(108, 90, 30).move(${x - 3}, ${y + Math.sign(y) * 9}, ${r1(zh + D.d / 2 + 3)})` : `box(108, 74, 30).move(${x - 3}, 0, ${r1(zh + D.d / 2 + 3)})`)).join(', ')})`);         // room for the hip drives to roll sideways
  const extra = [];
  spots.forEach(([x, y], i) => {
    const s = y < 0 ? -1 : 1, id = (w) => `${w}_${i + 1}`, out = s > 0 ? '+y' : '-y', into = s > 0 ? '-y' : '+y';
    // spread (about x): drive under the deck, flange outwards along x is short; then hip about y, knee about y
    m.joint(id('spread'), 'frame', J, [x, y, zh], '-x', -(D.d / 2 + t) + 0, [-40, 40]);
    // flange looks to -x and ends at x + (d/2 + t): the plate between is at x + d/2 .. x + d/2 + t
    m.part(id('cheek'), id('spread'), 'al7075', `box(${t}, ${D.l}, 50, {chamfer: 2}).move(${r1(x + D.d / 2 + t / 2)}, ${y}, ${zh})`);
    const f = D.l / 2 + D.out;
    m.joint(id('hip'), id('spread'), J, [x, y, zh], out, f, [-100, 100], { back: s < 0 });
    const kx = x - 65, kz = zh - Math.sqrt(thigh ** 2 - 65 ** 2), ez = kz - Math.sqrt(shin ** 2 - 65 ** 2);
    const bar = (a, b, y0, w0, w1) => `hull(cyl(${w0}, ${t}, {axis: 'y'}).move(${r1(a[0])}, ${r1(y0)}, ${r1(a[1])}), cyl(${w1}, ${t}, {axis: 'y'}).move(${r1(b[0])}, ${r1(y0)}, ${r1(b[1])}))`;
    m.part(id('thigh'), id('hip'), 'al7075', bar([x, zh], [kx, kz], y + s * (f + t / 2), 30, 34));
    m.joint(id('knee'), id('hip'), J, [kx, y, kz], into, D.l + D.out - f, [-130, 130]);
    const yi = y - s * (D.l + D.out - f + t / 2);
    if (wheels) {                                                   // a gearmotor through the shin, a hub and a wheel on it
      const M = COMPONENTS['gm-bl-36-1000'].shape, face = yi - s * (t / 2), long = (M.lg + M.lm) / 2, at = (d) => [x, r1(face + s * d), r1(ez)], rot = s > 0 ? [0, 0, 0] : [0, 0, 180];
      m.part(id('shin'), id('knee'), 'al7075', `${bar([kx, kz], [x, ez], yi, 30, 24)}.sub(cyl(12, 30, {axis: 'y'}).move(${x}, ${r1(yi)}, ${r1(ez)}))`);
      m.d.items.push({ id: id('gm'), use: 'gm-bl-36-1000', link: id('knee'), at: at(-long), rot, fix: { type: 'bolts', n: 4, size: 'M4', to: [id('shin')] } });
      m.d.items.push({ id: id('wheel'), use: 'wheel-solid-75', link: id('knee'), at: at(23), rot, drive: { type: 'direct', from: id('gm'), hub: 'hub-8' } });
      m.d.items.push({ id: id('esc'), use: 'esc-foc-50-12s', at: [x > 0 ? 95 : -95, s * 105, r1(zh + D.d / 2 + 6 + 8.6)], rot: [0, 0, s > 0 ? 90 : -90], fix: { type: 'bolts', n: 2, size: 'M3', to: ['deck'] } });
      extra.push((ch) => ({ id: id('ein'), from: 'kill.out', to: `${id('esc')}.in`, awg: 14, ends: ['solder', 'solder'], strain: true }), () => ({ id: id('eout'), from: `${id('esc')}.motor`, to: `${id('gm')}.leads`, awg: 14, ends: ['solder', 'bullet35'], strain: true }), () => ({ id: id('esay'), from: `brain.ch${20 + i}`, to: `${id('esc')}.signal`, awg: 26, ends: ['servo', 'servo'], strain: true }));
      return;
    }
    m.part(id('shin'), id('knee'), 'al7075', `${bar([kx, kz], [x, ez], yi, 30, 12)}.add(cyl(9, 30, {axis: 'y'}).move(${x}, ${r1(yi + s * 12)}, ${r1(ez)}))`);
    m.part(id('ball'), id('knee'), 'rubber', `sphere(${r}).sub(cyl(9, 60, {axis: 'y'})).move(${x}, ${r1(yi + s * 20)}, ${r1(ez)})`, { fix: { type: 'glue', to: [id('shin')] } });
  });
  const z0 = zh + D.d / 2 + 6;
  m.item('pack', 'lipo-12s-2200', [0, 0, z0 + COMPONENTS['lipo-12s-2200'].shape.h / 2 + 0.3], { fix: { type: 'strap', n: 2, to: ['deck'] } });
  m.item('brain', 'body-computer-32', [-135, 0, z0 + 7.7], { rot: [0, 0, 90], fix: { type: 'bolts', n: 4, size: 'M3', to: ['deck'] } });
  m.item('kill', 'link-xt90', [125, 35, z0 + 5.4], { fix: { type: 'bolts', n: 2, size: 'M3', to: ['deck'] } });
  m.item('reg', 'bec-5v-6a-hv', [125, -35, z0 + 6.8], { fix: { type: 'bolts', n: 2, size: 'M3', to: ['deck'] } });
  return m.wire(extra).d;
}
export const rover = () => crawler(4, { wheels: true, name: 'Rover' });
export const tri = () => crawler(3);
/** Builds that should fail, to see whether the card says so before the fight does. */
export const stilts = () => { const d = crawler(2); d.name = 'Stilts'; return d; };
export const loaded = () => {                       // the plain one with a block of steel on its back
  const d = structuredClone(shared.plain()), b = d.items.find((i) => i.id === 'backplate').at, x = b[0] - 2 - 45, z = b[2];
  d.name = 'Plain with a block of steel'; d.limits = { ...d.limits, mass: 200 };
  d.parts.block = { material: 'steel-4130', code: `return box(90, 180, 170).move(${x}, 0, ${z})` };
  d.items.push({ id: 'block', use: 'block', link: 'frame', at: [0, 0, 0], fix: { type: 'bolts', n: 6, size: 'M5', to: ['backplate'] } });
  return d;
};
export const quad = () => crawler(4);
export const hexa = () => crawler(6);

/** A flywheel in a gimbal on the back: a steel ring on a pancake motor, tilted by a joint-9. axis: what it holds against, 'roll' or 'pitch'. */
export function withGyro(design, axis = 'roll') {
  const d = structuredClone(design), back = d.items.find((i) => i.id === 'backplate').at, x0 = back[0] - 2, z = back[2] - 30, [cx, cy] = [x0 - 74, 0], J = COMPONENTS['joint-9'].shape, M = COMPONENTS['motor-4006-380'].shape;
  d.name += `, gyro ${axis}`;
  const part = (id, link, material, code, o = {}) => { d.parts[id] = { material, code: `return ${code}` }; d.items.push({ id, use: id, link, at: [0, 0, 0], ...o }); };
  // tilt drive: beside the ring for roll (axis y), between it and the back for pitch (axis x)
  const roll = axis === 'roll', half = 66;
  d.links.gyro_tilt = { on: 'frame', type: 'hinge', at: [cx, cy, z], axis: roll ? [0, 1, 0] : [1, 0, 0], limits: [-75, 75] };
  const X = roll ? cx : cx - (J.l + J.out) + 8;                      // for pitch the ring sits further back
  if (roll) d.items.push({ id: 'm_gyro_tilt', use: 'joint-9', at: [cx, half + 6 + J.out + J.l / 2, z], rot: [0, 0, 180], fix: { type: 'bolts', n: 6, size: 'M4', to: ['gyro_arm'] } });
  else d.items.push({ id: 'm_gyro_tilt', use: 'joint-9', at: [x0 - J.l / 2, 0, z], rot: [0, 0, 90], fix: { type: 'bolts', n: 6, size: 'M4', to: ['backplate'] } });
  if (roll) part('gyro_arm', 'frame', 'al7075', `box(${r1(x0 - cx + 36)}, 6, 60, {chamfer: 2}).move(${r1((x0 + cx - 36) / 2)}, ${r1(half + 6 + J.out + J.l + 3)}, ${z}).add(box(6, 60, 60).move(${x0 - 3}, ${r1(half + 6 + J.out + J.l - 24)}, ${z}))`, { fix: { type: 'bolts', n: 4, size: 'M4', to: ['backplate'] } });
  const px = roll ? cx : x0 - J.l - J.out, zm = z - 12;
  // cradle: from the flange down and under the ring, where the motor stands
  part('cradle', 'gyro_tilt', 'al7075', roll
    ? `box(40, 6, 40).move(${cx}, ${half + 3}, ${z - 8}).add(box(34, ${half + 24}, 6).move(${cx}, ${r1((half - 24) / 2 + 3)}, ${r1(zm - M.l / 2 - 3)}))`
    : `box(6, 40, 40).move(${r1(px - 3)}, 0, ${z - 8}).add(box(${half + 24}, 34, 6).move(${r1(px - (half + 24) / 2)}, 0, ${r1(zm - M.l / 2 - 3)}))`);
  const wx = roll ? cx : px - 6 - half + 3;
  d.items.push({ id: 'gyro_motor', use: 'motor-4006-380', link: 'gyro_tilt', at: [wx, 0, zm], rot: [90, 0, 0], fix: { type: 'bolts', to: ['cradle'] } });
  const zw = zm + M.l / 2 + 4;
  d.links.gyro_wheel = { on: 'gyro_tilt', type: 'spin', at: [wx, 0, zw], axis: [0, 0, 1] };
  part('gyro_ring', 'gyro_wheel', 'steel-4130', `cyl(${half - 6}, 20).sub(cyl(${half - 19}, 30)).move(${wx}, 0, ${r1(zw + 4)}).add(cyl(${half - 14}, 4).sub(cyl(2, 10)).move(${wx}, 0, ${r1(zw)}))`);
  d.drives.gyro_tilt = { type: 'servo', from: 'm_gyro_tilt', to: 'gyro_tilt' };
  d.drives.gyro_spin = { type: 'direct', from: 'gyro_motor', to: 'gyro_wheel' };
  d.items.push({ id: 'gyro_esc', use: 'esc-foc-50-12s', at: [x0 - 8.6, -41, back[2] + 50], rot: [0, -90, 0], fix: { type: 'bolts', n: 2, size: 'M3', to: ['backplate'] } });
  const w = (id, from, to, awg, ends) => d.wires.push({ id, from, to, awg, ends, strain: true });
  w('gyro_in', 'kill.out', 'gyro_esc.in', 14, ['solder', 'solder']);
  w('gyro_out', 'gyro_esc.motor', 'gyro_motor.leads', 16, ['solder', 'bullet35']);
  w('gyro_say', 'brain.ch31', 'gyro_esc.signal', 26, ['servo', 'servo']);
  w('gyro_p', 'board.out4', 'm_gyro_tilt.power', 16, ['solder', 'solder']);
  w('gyro_s', 'brain.ch30', 'm_gyro_tilt.signal', 26, ['servo', 'servo']);
  d.mech = { ...d.mech, gyros: [{ tilt: 'gyro_tilt', wheel: 'gyro_wheel' }] };
  return d;
}
export const plainroll = () => withGyro(shared.plain(), 'roll');
export const plainpitch = () => withGyro(shared.plain(), 'pitch');
