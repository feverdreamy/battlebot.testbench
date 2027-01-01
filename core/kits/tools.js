// Things made of a few parts, for mechs and for battle bots: a flywheel that steadies, a gripper, a sprung foot, a pack for the back, things a
// hand can hold. Each is a small design of its own (core/kits/draft.js), drawn round the place where it is screwed on or held.
import { COMPONENTS } from '../catalog.js';
import { Draft, rotOf } from './draft.js';

const METAL = { colour: 'trim' }, SHELL = { colour: 'base', infill: 100 };
const bolts = (size, n, ...to) => ({ type: 'bolts', n, size, to });
/** Where the middle of a disc of thickness t lies when it sits on the flange of a clamp hub whose middle is at `at`. */
const onFlange = (hub, at, t) => { const { w, flangeT } = COMPONENTS[hub].shape; return at - w / 2 + flangeT + t / 2; };

/**
 * A steel ring of 0.7 kg on a motor, in a cradle that a joint drive tilts about y. At 12,000 rpm it carries 1.2 N m s: tilt it with 5 rad/s and
 * it pushes the trunk with 6 N m about the third axis. Nothing about it is special: a motor, a wheel, a hinge. Origin: middle of the face it stands on.
 */
export function gyro() {
  const k = new Draft({ name: 'Gyro' }), z = 62, hubZ = z - 4.5, up = rotOf([1, 0, 0], [0, 0, 1]);
  k.part('stand', 'al6061', [
    'rect(92, 176, {r: 6}).extrude(5).move(0, 10, 0)',
    `  .add(hull(box(60, 5, 2).move(0, -75.5, 5), cyl(17, 5, {axis: 'y'}).move(0, -75.5, ${z})).sub(cyl(8, 20, {axis: 'y'}).move(0, -75.5, ${z})))`,
    `  .add(hull(box(84, 5, 2).move(0, 60.5, 5), cyl(38, 5, {axis: 'y'}).move(0, 60.5, ${z})).sub(cyl(18, 20, {axis: 'y'}).move(0, 60.5, ${z})))`,
    '  .sub(slot(54, 12).extrude(20, {centre: true}))'].join('\n'), METAL);
  k.item('stand', 'stand', [0, 0, 0]);
  k.joint({ id: 'tilt', use: 'joint-9', on: 'frame', held: 'stand', tip: [0, 57, z], out: [0, -1, 0], plugs: [0, 0, 1], axis: [0, 1, 0], limits: [-65, 65], n: 8, say: false });
  k.part('cradle', 'al7075', [
    'hull(cyl(18, 6, {axis: \'y\'}).move(0, 54, 0), box(30, 6, 6).move(0, 54, -31))',
    '  .add(hull(cyl(13, 6, {axis: \'y\'}).move(0, -62, 0), box(30, 6, 6).move(0, -62, -31)))',
    '  .add(box(30, 122, 5, {r: 2}).move(0, -4, -31.5), cyl(20, 5).move(0, 0, -31.5))'].join('\n'), METAL);
  k.item('cradle', 'cradle', [0, 0, z], { link: 'tilt' });
  k.item('pivot', 'shaft-8', [0, -68, z], { link: 'tilt', cut: 24, fix: { type: 'press', to: ['cradle'] } });
  k.item('pivotbearing', 'bearing-688', [0, -75.5, z], { fix: { type: 'press', to: ['stand'] } });
  k.item('spinner', 'motor-4006-380', [0, 0, z - 19.5], { link: 'tilt', rot: up, fix: bolts('M3', 4, 'cradle') });
  k.link('wheel', { on: 'tilt', type: 'spin', at: [0, 0, z], axis: [0, 0, 1] });
  k.item('wheelhub', 'hub-4', [0, 0, hubZ], { link: 'wheel', rot: up, fix: { type: 'clamp' } });
  k.part('flywheel', 'steel-4340', 'circle(45).extrude(24, {centre: true}).sub(cyl(33, 40).move(0, 0, 23), cyl(33, 40).move(0, 0, -23), cyl(4.6, 60))', { colour: null });
  k.item('flywheel', 'flywheel', [0, 0, onFlange('hub-4', hubZ, 6)], { link: 'wheel', fix: bolts('M2.5', 4, 'wheelhub') });
  k.item('gyroesc', 'esc-foc-50-12s', [0, -86.6, 28], { rot: [90, 0, 0], fix: { type: 'strap', to: ['stand'] } });
  k.drive('spin_up', { type: 'direct', from: 'spinner', to: 'wheel', hub: 'wheelhub' });
  k.wire('gyro_phase', 'gyroesc.motor', 'spinner.leads', 16);
  k.d.mech = { gyros: [{ tilt: 'tilt', wheel: 'wheel', throttle: 0.6 }] };          // sim/mech keeps it turning and tilts it
  return k.d;
}

/** A fixed jaw and one on the arm of a servo: opens 60 mm, 60 N at the tip. Origin: middle of the face it is screwed on with, the jaws point to +x. */
export function gripper() {
  const k = new Draft({ name: 'Gripper' }), at = [60, 0, 10], reach = 92;
  k.part('gripbody', 'al6061', [
    'box(5, 72, 72, {r: 1}).move(2.5, 0, 4)',
    '  .add(box(166, 60, 6, {r: 1}).move(85, 0, -23))                                      // the lower jaw',
    '  .add(box(92, 5, 62, {r: 1}).move(48, 7.1, 4)).sub(box(61, 20, 31.4).move(45, 7, 10))  // a wall with a window: the servo hangs in it by its ears',
    '  .sub(cyl(8, 40).grid(3, 1, 1, 24, 1, 1).move(120, 0, -23))'].join('\n'), METAL);
  k.item('gripbody', 'gripbody', [0, 0, 0]);
  k.item('m_jaw', 'servo-60', at, { fix: bolts('M5', 4, 'gripbody') });
  k.link('jaw', { on: 'frame', type: 'hinge', at: [at[0], 22.5, at[2]], axis: [0, 1, 0], limits: [-42, 0] });
  k.part('jawplate', 'al7075', [
    `hull(cyl(15, 5, {axis: 'y'}), box(14, 5, 14).move(${reach - 4}, 0, -20)).move(0, 6.4, 0)`,
    `  .add(box(44, 56, 6, {r: 1}).move(${reach}, -18.6, -26))`].join('\n'), { colour: 'accent' });
  k.item('jawplate', 'jawplate', [at[0], 22.5, at[2]], { link: 'jaw' });
  k.drive('close', { type: 'servo', from: 'm_jaw', to: 'jaw' });
  return k.d;
}

/** A foot that gives: a sole on a plate, hung on a shaft between two twisted springs that bring it back. Origin: the axis of the ankle, 60 mm up. */
export function foot() {
  const k = new Draft({ name: 'Sprung foot' }), low = -60;
  k.part('ankle', 'al7075', [
    "hull(cyl(13, 12, {axis: 'y'}), box(36, 12, 8).move(0, 0, 30)).sub(cyl(6, 40, {axis: 'y'}), cyl(8.6, 4, {axis: 'y'}).move(0, -5.2, 0))",
    '  .add(rect(60, 72, {r: 6}).extrude(6).move(0, 0, 32))',
    '  .add(box(10, 68, 13).move(-11, 0, 26.5).sub(cyl(1.6, 40).move(-11, 12.8, 26), cyl(1.6, 40).move(-11, -29.2, 26)))      // a bar that holds one leg of each spring'].join('\n'), METAL);
  k.item('ankle', 'ankle', [0, 0, 0]);
  k.link('foot', { on: 'frame', type: 'hinge', at: [0, 0, 0], axis: [0, 1, 0], limits: [-28, 28] });
  k.item('anklebush', 'bush-8', [0, 0, 0], { fix: { type: 'press', to: ['ankle'] } });
  k.item('anklepin', 'shaft-8', [0, 0, 0], { link: 'foot', cut: 84, fix: { type: 'press', to: ['footplate'] } });
  k.part('footplate', 'al7075', [
    `rect(150, 78, {r: 22}).extrude(5).move(16, 0, ${low + 5})`,
    ...[1, -1].map((s) => `  .add(hull(cyl(11, 5, {axis: 'y'}).move(0, ${s * 38.5}, 0), box(46, 5, 4).move(0, ${s * 36.5}, ${low + 9})))`),
    "  .sub(cyl(4, 200, {axis: 'y'}))"].join('\n'), METAL);
  k.item('footplate', 'footplate', [0, 0, 0], { link: 'foot' });
  k.part('footsole', 'rubber', 'rect(150, 78, {r: 22}).sub(rect(4, 50).grid(4, 1, 34, 1))', { thickness: 5, colour: 'trim' });
  k.item('footsole', 'footsole', [16, 0, low + 2.5], { link: 'foot', fix: { type: 'glue', to: ['footplate'] } });
  for (const [side, y] of [['a', 21], ['b', -21]]) {
    k.item(`spring_${side}`, 'spring-twist-3', [0, y, 0], { rot: side === 'a' ? [0, 180, 0] : [0, 0, 180], fix: { type: 'clamp', to: ['ankle'] } });
    k.drive(`back_${side}`, { type: 'spring', from: `spring_${side}`, to: 'foot', preload: side === 'a' ? 30 : -30 });
  }
  return k.d;
}

/** A pack for the back: 12s 5 Ah under a cover with the red link in reach. Origin: middle of the face it is screwed on with, it stands out to -x. */
export function pack() {
  const k = new Draft({ name: 'Pack for the back' });
  k.part('backplate', 'al6061', 'rect(122, 226, {r: 8}).sub(slot(60, 12).grid(1, 3, 1, 44).move(0, -20))', { thickness: 3, ...METAL });
  k.item('backplate', 'backplate', [-1.5, 0, 0], { rot: [90, 0, 90] });
  k.item('backpack', 'lipo-12s-5000', [-27.2, 0, -18], { rot: rotOf([0, 0, 1], [-1, 0, 0]), fix: { type: 'strap', to: ['backplate'] } });
  k.item('backlink', 'link-xt90', [-8.3, 0, 88], { rot: rotOf([0, -1, 0], [0, 0, 1]), fix: bolts('M3', 2, 'backplate') });
  k.part('backcover', 'pa12', [
    'hull(box(4, 122, 226).move(-2, 0, 0), box(50, 104, 204, {r: 16}).move(-29, 0, -3))',
    '  .sub(hull(box(2, 117, 221).move(-3.4, 0, 0), box(45.2, 99.2, 199.2, {chamfer: 10}).move(-29, 0, -3)))',
    '  .sub(box(12, 98, 202))                        // open to the pack, with a rim for the screws',
    '  .sub(box(80, 74, 26, {r: 10}).move(-52, 0, 82))'].join('\n'), SHELL);
  k.item('backcover', 'backcover', [-3, 0, 0], { fix: bolts('M3', 6, 'backplate') });
  k.wire('back_main', 'backpack.out', 'backlink.in', 10);
  return k.d;
}

// ---- things to hold. Origin: middle of the grip, which is a rod of 28 mm along x; what hits is at +x --------------------------

/** A rod of 28 mm, hollow behind the hand. slot: how deep a tang goes into its front end. */
const grip = (k, long, { from = -55, slot = 0 } = {}) => {
  const to = from + long, end = to - Math.max(30, slot + 14);
  k.part('grip', 'al7075', [
    `cyl(14, ${long}, {axis: 'x'}).move(${from + long / 2}, 0, 0).sub(cyl(9, ${end - from + 10}, {axis: 'x'}).move(${(end + from - 10) / 2}, 0, 0))`,
    ...(slot ? [`  .sub(box(${2 * slot}, 5.1, 40).move(${to}, 0, 0))`] : [])].join('\n'), METAL);
  k.item('grip', 'grip', [0, 0, 0]);
};

export function hammer() {
  const k = new Draft({ name: 'Hammer' });
  grip(k, 240);
  // A flat face for what is brittle or turns (+z), a beak for what is skin (-z), a point for a thrust. The flat face alone did nothing to the shell of a mech at the speed of a hand
  k.part('hammerhead', 's7', [
    "cyl(21, 86).add(cyl(17, 50).move(0, 0, 25), box(44, 34, 34, {r: 4}), hull(cyl(17, 1).move(0, 0, -42), box(10, 5, 1).move(-3, 0, -72), box(1.4, 1.4, 1).move(-9, 0, -98)))",
    "  .add(cone(10, 34).turn(0, 90, 0).move(35, 0, 0)).sub(cyl(14, 80, {axis: 'x'}).move(-30, 0, 0))"].join('\n'), { colour: null });
  k.item('hammerhead', 'hammerhead', [175, 0, 0], { fix: { type: 'press', to: ['grip'] } });
  return k.d;
}

export function blade() {
  const k = new Draft({ name: 'Blade' }), tang = 40;
  grip(k, 140, { slot: tang });
  k.part('guard', 'al7075', "hull(cyl(20, 8, {axis: 'x'}), box(8, 20, 96, {r: 3})).sub(cyl(14, 20, {axis: 'x'}))", { colour: 'accent' });
  k.item('guard', 'guard', [38, 0, 0], { fix: { type: 'press', to: ['grip'] } });
  k.part('bladesteel', 's7', `poly([[${-tang}, -11], [2, -11], [12, -20], [292, -20], [352, 20], [12, 20], [2, 11], [${-tang}, 11]])`, { thickness: 5, colour: null });
  k.item('bladesteel', 'bladesteel', [85, 0, 0], { rot: [90, 0, 0], fix: bolts('M5', 2, 'grip') });
  return k.d;
}

export function shield() {
  const k = new Draft({ name: 'Shield' });
  grip(k, 130, { from: -65 });
  k.part('shieldplate', 'uhmw', 'rect(300, 380, {r: 60}).extrude(14)', { colour: 'base' });
  k.item('shieldplate', 'shieldplate', [0, 76, 0], { rot: [-90, 0, 0], fix: bolts('M5', 4, 'arm_f', 'arm_b') });          // 76: forearm and elbow fit behind it
  k.part('shieldarm', 'al6061', "box(10, 76, 32, {r: 1}).move(0, 38, 0).add(cyl(20, 10, {axis: 'x'}), box(36, 6, 60, {r: 1}).move(0, 73, 0)).sub(cyl(14, 30, {axis: 'x'}))", METAL);
  for (const [side, x] of [['f', 58], ['b', -58]]) k.item(`arm_${side}`, 'shieldarm', [x, 0, 0], { fix: [{ type: 'press', to: ['grip'] }, bolts('M5', 4, 'shieldplate')] });
  return k.d;
}

export function saw() {
  // the plate sits beside the grip, so that the disc runs close to it: a motor that stands 12 cells is 58 mm long
  const k = new Draft({ name: 'Saw' }), x = 152, y = 2, hubY = y + 40.5;
  grip(k, 150);
  k.part('sawhead', 'al7075', [
    "box(112, 6, 56, {r: 1}).move(140, -30, 0).add(box(26, 51, 40, {r: 4}).move(88, -7.5, 0))",
    `  .sub(cyl(14, 40, {axis: 'x'}).move(75, 0, 0), cyl(7, 30, {axis: 'y'}).move(${x}, -30, 0))`].join('\n'), METAL);
  k.item('sawhead', 'sawhead', [0, 0, 0], { fix: { type: 'press', to: ['grip'] } });
  k.item('sawmotor', 'motor-5055-400', [x, y, 0], { fix: bolts('M4', 4, 'sawhead') });
  k.link('sawblade', { on: 'frame', type: 'spin', at: [x, hubY, 0], axis: [0, 1, 0] });
  k.item('sawhub', 'hub-8', [x, hubY, 0], { link: 'sawblade', fix: { type: 'clamp' } });
  k.part('sawsteel', 's7', 'star(24, 59, 53).sub(circle(7))', { thickness: 3, colour: null });
  k.item('sawsteel', 'sawsteel', [x, onFlange('hub-8', hubY, 3), 0], { link: 'sawblade', rot: [90, 0, 0], fix: bolts('M4', 6, 'sawhub') });
  k.item('sawesc', 'esc-foc-50-12s', [x + 1, -41.6, 0], { rot: [90, 0, 0], fix: { type: 'strap', to: ['sawhead'] } });
  k.drive('cut', { type: 'direct', from: 'sawmotor', to: 'sawblade', hub: 'sawhub' });
  k.wire('saw_phase', 'sawesc.motor', 'sawmotor.leads', 16);
  return k.d;
}
