// A walker with the proportions of a person, 0.83 m tall: the ordinary one that every shop has. Unarmed, thin shells, nothing special in it.
//
//   humanoid() → a complete design: rows of the store and pieces one could make oneself
//
// A leg is six joint drives in a row: turn (z), spread (x), hip (y), knee (y), ankle (y), roll (x). The can of each is bolted to one limb, the
// next limb sits on its flange. An arm has four: swing (y), lift (x), twist (z), elbow (y). One turns the head, a servo closes each hand.
// What carries is aluminium (trim), what one sees first are printed shells 2.4 mm thick (base), and every pivot has a dot of colour (accent).
import { COMPONENTS } from '../catalog.js';
import { Draft, add, matrixOf, rotOf, swing, tidy as n, trio, turned } from './draft.js';
import { hand, knuckles } from './hand.js';

const RAD = Math.PI / 180;
const CAN = (use) => { const { d, l, out } = COMPONENTS[use].shape; return { r: d / 2, l, out }; };
const METAL = { colour: 'trim' }, SHELL = { colour: 'base', infill: 100 };
const M3 = (to, count = 4) => ({ type: 'bolts', n: count, size: 'M3', to });
const M4 = (to, count = 4) => ({ type: 'bolts', n: count, size: 'M4', to });

const SIZE = { thigh: 178, shin: 178, bend: 14, sole: 5, plate: 5, ankle: 66, apart: 62 };
const TRUNK = { deep: 100, wide: 140, tall: 190 };

export function humanoid() {
  const k = new Draft({
    name: 'Walker', about: 'A two-legged robot with the proportions of a person, 0.83 m tall. Six joints in each leg, four in each arm, two hands, a head that turns.',
    paint: { base: '#d9d5cb', accent: '#c4552b', trim: '#2a2c30' },
  });
  const hip = SIZE.ankle + (SIZE.thigh + SIZE.shin) * Math.cos(SIZE.bend * RAD);
  const floor = hip + 119;                                        // top of the pelvis plate: what the trunk stands on
  const top = trunk(k, floor);
  for (const s of [1, -1]) leg(k, s, hip, s > 0 ? 'board.out2' : 'board.out5');
  for (const s of [1, -1]) arm(k, s, [0, s * (TRUNK.wide / 2 + 1), floor + TRUNK.tall - 49], s > 0 ? 'board.out3' : 'board.out6');
  head(k, top);
  // legs may touch each other, hands may touch thighs and trunk
  k.d.touches = [['knee_l', 'knee_r'], ['knee_l', 'hip_r'], ['hip_l', 'knee_r'], ['roll_l', 'roll_r'], ...['l', 'r'].flatMap((s) => ['elbow', 'grip'].flatMap((a) => ['hip', 'spread', 'frame'].map((b) => [`${a}_${s}`, b === 'frame' ? b : `${b}_${s}`])))];
  k.d.mech = { hands: { handL: { link: 'grip_l' }, handR: { link: 'grip_r' } }, feet: { footL: { link: 'roll_l' }, footR: { link: 'roll_r' } } };
  return k.d;
}

// ------------------------------------------------------------------ the trunk

function trunk(k, z0) {
  const { deep, wide, tall } = TRUNK, half = wide / 2, front = deep / 2, back = -front, mid = z0 + tall / 2;
  k.part('pelvis', 'al7075', `hull(circle(46.5).move(0, ${SIZE.apart}), circle(46.5).move(0, ${-SIZE.apart})).sub(slot(44, 7).turn(90).move(-34, 0), slot(44, 7).turn(90).move(34, 0))`, { thickness: 6, ...METAL });
  k.item('pelvis', 'pelvis', [0, 0, z0 - 3]);
  // two pans, open to the inside: their rims take the screws of everything round them, the bore lets the flange of the shoulder out
  k.part('flank', 'al6061', [
    `rect(${deep}, ${tall}, {r: 8}).extrude(14).move(0, 0, -5)`,
    `  .sub(rect(${deep - 10}, ${tall - 10}, {r: 4}).extrude(12))`,
    `  .sub(cyl(22.5, 40).move(0, ${tall / 2 - 49}, 0))`,
    `  .sub(slot(52, 4).turn(90).extrude(40, {centre: true}).grid(4, 1, 1, 17, 1, 1).move(0, -44, 0))`].join('\n'), METAL);
  for (const s of [1, -1]) k.item(s > 0 ? 'flank_l' : 'flank_r', 'flank', [0, half - 5, mid], { rot: [90, 0, 0], ...(s < 0 ? { mirror: 'y' } : {}), fix: M4(['pelvis']) });
  k.part('deck', 'al6061', `rect(${deep}, ${wide}, {r: 8}).sub(slot(26, 6).turn(90).move(-43, 0))`, { thickness: 5, ...METAL });
  k.item('deck', 'deck', [0, 0, z0 + tall + 2.5], { fix: M4(['flank_l', 'flank_r'], 6) });
  k.part('spine', 'al6061', `rect(${wide}, ${tall + 28}, {r: 8}).sub(slot(44, 8).move(0, 70))`, { thickness: 3, ...METAL });
  k.item('spine', 'spine', [back - 1.5, 0, mid - 15], { rot: [90, 0, 90], fix: M4(['flank_l', 'flank_r'], 8) });

  // on the back, behind a cover: the pack, plug up, and the link one pulls to switch it off
  const up = rotOf([0, 0, 1], [-1, 0, 0]);
  k.item('pack', 'lipo-12s-5000', [back - 3 - 24.1, 0, z0 + 66], { rot: up, fix: { type: 'strap', to: ['spine'] } });
  k.item('kill', 'link-xt90', [back - 3 - 5.3, 0, z0 + 171], { rot: rotOf([0, -1, 0], [0, 0, 1]), fix: M3(['spine'], 2) });
  k.part('backshell', 'pa12', [
    'hull(box(4, 122, 232).move(-2, 0, 0), box(50, 104, 210, {r: 16}).move(-29, 0, -4.5))',
    '  .sub(hull(box(2, 117, 227).move(-3.4, 0, 0), box(45.2, 99.2, 205.2, {chamfer: 10}).move(-29, 0, -4.5)))',
    '  .sub(box(12, 98, 208))                        // open to the pack, with a rim for the screws',
    '  .sub(box(70, 74, 30, {r: 10}).move(-46, 0, 83))  // a hand gets to the red link'].join('\n'), SHELL);
  k.item('backshell', 'backshell', [back - 3, 0, z0 + 88], { fix: M3(['spine'], 6) });
  // inside, low down: computer on the spine, distribution and regulator on the floor
  k.item('brain', 'body-computer-32', [back + 7.8, 0, z0 + 67], { rot: rotOf([0, 0, 1], [0, 1, 0]), fix: M3(['spine']) });
  k.item('board', 'pdb-6', [-1, 0, z0 + 1.8], { fix: M3(['pelvis']) });             // between the two slots, which stay free for the leads
  k.item('reg', 'bec-5v-6a-hv', [6, -39.5, z0 + 5.5], { fix: { type: 'glue', to: ['pelvis'] } });
  k.wire('main', 'pack.out', 'kill.in', 10);
  k.wire('bus', 'kill.out', 'board.in', 10);
  k.wire('reg_in', 'board.out1', 'reg.in', 20);
  k.wire('reg_out', 'reg.out', 'brain.power', 18);

  k.part('chest', 'pa12', [
    'hull(box(4, 140, 112).move(2, 0, 0), box(30, 116, 62, {r: 12}).move(21, 0, 8))',
    '  .sub(hull(box(2, 135, 107).move(3.4, 0, 0), box(25.2, 111.2, 57.2, {r: 10}).move(21, 0, 8)))',
    '  .sub(box(12, 114, 86))'].join('\n'), SHELL);
  k.item('chest', 'chest', [front, 0, z0 + tall - 57], { fix: M3(['flank_l', 'flank_r'], 6) });
  k.part('belly', 'pacf', [
    'hull(box(4, 138, 70).move(2, 0, 0), box(18, 112, 44, {r: 8}).move(12, 0, 2))',
    '  .sub(hull(box(2, 133, 65).move(3.4, 0, 0), box(13.2, 107.2, 39.2, {r: 6}).move(12, 0, 2)))',
    '  .sub(box(12, 112, 46))',
    '  .sub(slot(78, 4).extrude(30, {centre: true}).turn(90, 0, 90).move(20, 0, 2).grid(1, 1, 3, 1, 1, 12))'].join('\n'), { infill: 100 });
  k.item('belly', 'belly', [front, 0, z0 + 38], { fix: M3(['flank_l', 'flank_r'], 4) });
  // round the two drives that turn the legs
  k.part('belt', 'pa12', [
    `hull(...[${SIZE.apart}, ${-SIZE.apart}].flatMap((y) => [cyl(46.5, 38).move(0, y, 2), cyl(44.5, 42).move(0, y, 0)]))`,
    `  .sub(hull(cyl(44.1, 42).move(0, ${SIZE.apart}, -2.4), cyl(44.1, 42).move(0, ${-SIZE.apart}, -2.4)))`,
    `  .sub(cyl(43.2, 60).move(0, ${SIZE.apart}, 0), cyl(43.2, 60).move(0, ${-SIZE.apart}, 0), box(60, 60, 60))`,
    '  .sub(slot(44, 7).turn(90).extrude(80, {centre: true}).move(-34, 0, 0), slot(44, 7).turn(90).extrude(80, {centre: true}).move(34, 0, 0))'].join('\n'), SHELL);
  k.item('belt', 'belt', [0, 0, z0 - 27], { fix: M3(['pelvis']) });
  k.part('dot', 'al6061', 'cyl(13, 3).sub(cyl(4.5, 3).move(0, 0, 2))', { colour: 'accent' });
  return z0 + tall + 5;
}

function head(k, z) {
  const { l, out } = CAN('joint-9');
  k.joint({ id: 'neck', use: 'joint-9', on: 'frame', held: 'deck', tip: [0, 0, z + l + out], out: [0, 0, 1], plugs: [-1, 0, 0], axis: [0, 0, 1], limits: [-75, 75], feed: 'board.out4', awg: 18, by: [[-30, -6, z - 44], [-44, -6, z - 2]], sby: [[-44, 5, z - 2]] });
  const outside = 'hull(box(118, 112, 60, {r: 24}).move(2, 0, 34), box(104, 104, 26, {r: 10}).move(0, 0, -22))';
  k.part('skull', 'pa12', [
    outside,
    '  .sub(cyl(46.5, 60).move(0, 0, -30), box(98, 98, 40, {r: 8}).move(0, 0, -24))      // turns round the neck',
    '  .sub(box(112.8, 106.8, 54.8, {r: 21}).move(2, 0, 34))',
    `  .add(box(4, 106, 42).move(50, 0, 33).and(${outside}))`,
    '  .sub(rect(97, 30, {r: 5}).extrude(30).turn(90, 0, 90).move(52, 0, 33))            // the face lies back',
    '  .sub(box(20, 31, 21.5).move(50, 0, 27), cyl(5, 30).move(-30, 0, 0))              // the camera looks out, leads come in'].join('\n'), SHELL);
  k.item('skull', 'skull', [0, 0, z + l + out], { link: 'neck' });
  k.part('visor', 'pa12', 'rect(96, 29, {r: 5}).sub(circle(5).move(0, -6))', { thickness: 2, colour: '#0c0d10', infill: 100 });
  k.item('visor', 'visor', [53, 0, z + l + out + 33], { link: 'neck', rot: [90, 0, 90], fix: { type: 'glue', to: ['skull'] } });
  k.item('camera', 'cam-smart', [37, 0, z + l + out + 22.7], { link: 'neck', fix: { type: 'glue', to: ['visor'] } });
  k.signal('s_camera', 'camera.signal', 26, [[-43, 11, z - 2], [-38, 22, z + 20], [-31, 3, z + 42], [-30, 0, z + 56]]);
  k.item('eyes', 'light-white', [57, 0, z + l + out + 41], { link: 'neck', rot: rotOf([0, 1, 0], [0, 0, 1]), fix: { type: 'glue', to: ['visor'] } });
  k.wire('eyes', 'm_neck.power', 'eyes.in', 24, undefined, [[-38, -22, z + 24], [-31, -3, z + 42], [-30, -2, z + 56], [20, -40, z + 80], [44, -44, z + 85]]);
}

// ------------------------------------------------------------------ a leg. s: 1 left, -1 right

function leg(k, s, zh, feed) {
  const { thigh, shin, bend, apart } = SIZE, side = s > 0 ? 'l' : 'r', id = (name) => `${name}_${side}`, mirror = s < 0 ? { mirror: 'y' } : {};
  const [h, a, r, c] = ['joint-50', 'joint-25', 'joint-9', 'joint-25'].map(CAN);
  const at = [0, s * apart, zh], first = s > 0;
  // y counted from the middle of the leg outwards: the flange of the hip ends at `outer`, that of the knee at `inner`
  const outer = h.l / 2, inner = -(h.l / 2 + h.out), back = -(h.r + 11), up = 12, over = up + c.r + 9;
  const put = (name, link, origin, deg = 0, more = {}) => k.item(id(name), name, [origin[0], Math.abs(origin[1]), origin[2]], { link, ...(deg ? { rot: [0, n(deg), 0] } : {}), ...mirror, ...more });
  const draw = (...a) => { if (first) k.part(...a); };

  // Where the leads run: through the slot in the pelvis, in front of the hip, inside the shell of the thigh, behind the knee, inside the shin
  const inThigh = (x, y, z) => add(at, swing([x, s * y, z], -bend)), knee = add(at, swing([0, 0, -thigh], -bend)), inShin = (x, y, z) => add(knee, swing([x, s * y, z], bend));
  const slotted = (x) => [[14, s * x, zh + 186], [34, s * x, zh + 152], [34, s * x, zh + 116]], toHip = [[36, s * 12, zh + 68], [50, s * 28, zh + 32]], front = [[60, s * 78, zh + 8], inThigh(40, 6, -56), inThigh(12, 0, -84)];
  const pastKnee = [inThigh(-4, -12, 66 - thigh), inThigh(-36, -12, 50 - thigh), inThigh(-62, -10, 4 - thigh), inShin(-36, -8, -48), inShin(-24, -8, -66), inShin(-21, -8, -92), inShin(-14, -8, 68 - shin)];
  // turn: hangs under the pelvis, its leads towards the middle
  let power = k.joint({ id: id('turn'), use: 'joint-25', on: 'frame', held: 'pelvis', tip: add(at, [0, 0, over]), out: [0, 0, -1], plugs: [0, -s, 0], axis: [0, 0, 1], limits: s > 0 ? [-32, 25] : [-25, 32], feed, awg: 10,
    by: [[-14, s * 33, zh + 134], [-35, s * 17, zh + 117], [-26, s * 10, zh + 100]], sby: [[-18, s * 4, zh + 176], [-31, s * 4, zh + 140], [-34, s * 4, zh + 116]] });
  const main = power;
  const wall = back - c.out - c.l;
  draw('yoke', 'al7075', [
    `hull(cyl(27, 6).move(0, 0, ${n(over - 3)}), box(6, 54, 6).move(${n(wall - 3)}, 0, ${n(over - 3)}))`,
    `  .add(hull(box(6, 54, 6).move(${n(wall - 3)}, 0, ${n(over - 3)}), cyl(30, 6, {axis: 'x'}).move(${n(wall - 3)}, 0, ${up})))`,
    `  .add(hull(box(44, 5, 3).move(${n(wall + 20)}, 0, ${n(over + 1)}), box(4, 5, 3).move(${n(wall - 3)}, 0, ${n(over + 1)})))`].join('\n'), METAL);
  put('yoke', id('turn'), at);
  // spread: behind the hip, along x
  power = k.joint({ id: id('spread'), use: 'joint-25', on: id('turn'), held: id('yoke'), tip: add(at, [back, 0, up]), out: [1, 0, 0], plugs: [0, 0, -1], axis: [1, 0, 0], limits: s > 0 ? [-6, 38] : [-38, 6], feed: main, awg: 12,
    by: [[-40, s * 14, zh + 72], [-84, s * 14, zh - 18]], sby: [[-18, s * 8, zh + 176], [-32, s * 8, zh + 140], [-34, s * 8, zh + 116], [-46, s * 10, zh + 72], [-96, s * 14, zh - 18]] });
  const in0 = outer - h.out - h.l;
  draw('hanger', 'al7075', [
    `hull(cyl(27, 6, {axis: 'x'}).move(${n(back + 3)}, 0, ${up}), box(6, 6, 58).move(${n(back + 3)}, ${n(in0 - 3)}, 2))`,
    `  .add(hull(box(6, 6, 58).move(${n(back + 3)}, ${n(in0 - 3)}, 2), cyl(33, 6, {axis: 'y'}).move(0, ${n(in0 - 3)}, 0)))`].join('\n'), METAL);
  put('hanger', id('spread'), at);
  // hip
  power = k.joint({ id: id('hip'), use: 'joint-50', on: id('spread'), held: id('hanger'), tip: add(at, [0, s * outer, 0]), out: [0, s, 0], plugs: [1, 0, 0], axis: [0, 1, 0], limits: [-100, 30], feed: main, awg: 12, by: toHip, sby: [...slotted(10), ...toHip] });
  const limb = (r0, r1, long, y, way) => {                        // a plate with a rim round its edge, open to `way`
    const shape = (g, t, at_) => `hull(cyl(${n(r0 - g)}, ${t}, {axis: 'y'}), cyl(${n(r1 - g)}, ${t}, {axis: 'y'}).move(0, 0, ${-long})).move(0, ${n(at_)}, 0)`;
    return `${shape(0, 12, y + way * 6)}\n  .sub(${shape(5, 20, y + way * 14)})`;
  };
  draw('thigh', 'al7075', limb(35, 41, thigh, outer, 1), METAL);
  put('thigh', id('hip'), at, -bend);
  const inlay = (r0, r1, long, y, way) => `hull(cyl(${r0}, 4.4, {axis: 'y'}), cyl(${n(r0 - 1.8)}, 8, {axis: 'y'}), cyl(${r1}, 4.4, {axis: 'y'}).move(0, 0, ${-long}), cyl(${n(r1 - 1.8)}, 8, {axis: 'y'}).move(0, 0, ${-long}))\n  .move(0, ${n(y + way * 8)}, 0)`;
  draw('thighplate', 'pa12', `${inlay(29.4, 35.4, thigh, outer, 1)}\n  .sub(cyl(13.3, 20, {axis: 'y'}).move(0, ${n(outer + 19)}, 0), cyl(13.3, 20, {axis: 'y'}).move(0, ${n(outer + 19)}, ${-thigh}))`, { ...SHELL, infill: 25 });
  put('thighplate', id('hip'), at, -bend, { fix: M3([id('thigh')]) });
  k.item(id('dot_hip'), 'dot', [0, apart + outer + 10.5, zh], { link: id('hip'), rot: [-90, 0, 0], ...mirror, fix: { type: 'glue', to: [id('thighplate')] } });
  const below = swing([0, 0, -thigh], -bend);
  k.item(id('dot_knee'), 'dot', [below[0], apart + outer + 10.5, zh + below[2]], { link: id('hip'), rot: [-90, 0, 0], ...mirror, fix: { type: 'glue', to: [id('thighplate')] } });
  draw('thighshell', 'pa12', [
    `hull(box(56, 56, 20, {r: 9}).move(12, ${n(outer - 28)}, -46), box(60, 56, 20, {r: 9}).move(4, ${n(outer - 28)}, ${n(-thigh + 46)}))`,
    `  .sub(hull(box(51.2, 51.2, 40, {r: 7}).move(12, ${n(outer - 28)}, -46), box(55.2, 51.2, 40, {r: 7}).move(4, ${n(outer - 28)}, ${n(-thigh + 46)})))`,
    "  .sub(cyl(64.5, 90, {axis: 'y'}))", `  .sub(cyl(59, 90, {axis: 'y'}).move(-6, 0, ${-thigh}), box(44, 8, 34).move(0, ${n(outer)}, ${n(52 - thigh)}))     // the plug of the knee drive`,
    `  .sub(box(26, 26, 36, {r: 6}).move(-28, ${n(outer - 39)}, ${n(46 - thigh)}))                                       // leads go out to the shin`].join('\n'), SHELL);
  put('thighshell', id('hip'), at, -bend, { fix: M3([id('thigh')]) });
  // knee
  power = k.joint({ id: id('knee'), use: 'joint-50', on: id('hip'), held: id('thigh'), tip: add(knee, [0, s * inner, 0]), out: [0, -s, 0], plugs: swing([0, 0, 1], -bend), axis: [0, 1, 0], limits: [-2 * bend + 2, 100], feed: power, awg: 12, by: front, sby: [...slotted(14), ...toHip, ...front] });
  draw('shin', 'al7075', limb(35, 34, shin, inner, -1), METAL);
  put('shin', id('knee'), knee, bend);
  draw('shinplate', 'pa12', inlay(29.4, 28.4, shin, inner, -1), { ...SHELL, infill: 25 });
  put('shinplate', id('knee'), knee, bend, { fix: M3([id('shin')]) });
  draw('shinshell', 'pa12', [
    `hull(box(62, 60, 20, {r: 10}).move(4, ${n(inner + 30)}, -52), box(50, 60, 20, {r: 10}).move(3, ${n(inner + 30)}, ${n(-shin + 40)}))`,
    `  .sub(hull(box(57.2, 55.2, 40, {r: 8}).move(4, ${n(inner + 30)}, -52), box(45.2, 55.2, 40, {r: 8}).move(3, ${n(inner + 30)}, ${n(-shin + 40)})))`,
    "  .sub(cyl(52.5, 90, {axis: 'y'}))", `  .sub(cyl(45.5, 90, {axis: 'y'}).move(0, 0, ${-shin}), box(40, 8, 34).move(0, ${n(inner)}, ${n(46 - shin)}))        // the plug of the ankle drive`,
    `  .sub(box(26, 26, 170, {r: 6}).move(-29, ${n(inner + 27)}, -96))                                                   // a channel for the leads`,
    `  .sub(box(80, 90, 80).turn(0, 45, 0).move(53, ${n(inner + 30)}, ${n(37 - shin)}))                               // the instep comes up in front`].join('\n'), SHELL);
  put('shinshell', id('knee'), knee, bend, { fix: M3([id('shin')]) });
  // ankle
  const ankle = add(knee, swing([0, 0, -shin], bend)), ay = inner + a.l + a.out;
  const low = SIZE.sole + SIZE.plate + r.r + 2 - ankle[2], wallA = a.r + 3;       // z of the roll axis from the ankle, x of the wall its drive hangs on
  power = k.joint({ id: id('ankle'), use: 'joint-25', on: id('knee'), held: id('shin'), tip: add(ankle, [0, s * ay, 0]), out: [0, s, 0], plugs: swing([0, 0, 1], bend), axis: [0, 1, 0], limits: [-32, 38], feed: power, by: pastKnee, sby: [...slotted(18), ...toHip, ...front, ...pastKnee] });
  draw('cross', 'al7075', [
    `hull(cyl(25, 6, {axis: 'y'}).move(0, ${n(ay + 3)}, 0), box(6, 6, 48).move(${n(wallA + 3)}, ${n(ay + 3)}, ${n(low + 2)}))`,
    `  .add(hull(box(6, 6, 48).move(${n(wallA + 3)}, ${n(ay + 3)}, ${n(low + 2)}), cyl(31, 6, {axis: 'x'}).move(${n(wallA + 3)}, 0, ${n(low)})))`].join('\n'), METAL);
  put('cross', id('ankle'), ankle);
  // roll: in the instep
  const toe = wallA + 6 + r.l + r.out, ground = -ankle[2], deck = ground + SIZE.sole;
  k.joint({ id: id('roll'), use: 'joint-9', on: id('ankle'), held: id('cross'), tip: add(ankle, [toe, 0, low]), out: [1, 0, 0], plugs: [0, 0, 1], axis: [1, 0, 0], limits: [-20, 20], feed: power, awg: 16,
    by: [inShin(6, -2, 74 - shin), inShin(20, 0, 66 - shin)], sby: [...slotted(20), ...toHip, ...front, ...pastKnee, inShin(8, 2, 74 - shin), inShin(20, 4, 66 - shin)] });
  const outline = 'hull(circle(30).move(-58, 0), rect(60, 88, {r: 24}).move(94, 0))';
  draw('foot', 'al7075', [
    `${outline}.extrude(${SIZE.plate}).move(0, 0, ${n(deck)})`,
    `  .add(hull(cyl(23, 6, {axis: 'x'}).move(${n(toe + 3)}, 0, ${n(low)}), box(6, 50, 4).move(${n(toe + 3)}, 0, ${n(deck + SIZE.plate)})))`].join('\n'), METAL);
  put('foot', id('roll'), ankle);
  draw('sole', 'rubber', `${outline}.sub(rect(4, 44).move(-10, 0), rect(4, 50).move(30, 0), rect(4, 56).move(70, 0))`, { thickness: SIZE.sole, colour: 'trim' });
  k.item(id('sole'), 'sole', [ankle[0], apart, SIZE.sole / 2], { link: id('roll'), ...mirror, fix: { type: 'glue', to: [id('foot')] } });
  draw('toecap', 'pa12', [
    `hull(cyl(42.5, 10, {axis: 'x'}).move(${n(wallA + 39)}, 0, ${n(low)}), box(56, 82, 10, {r: 4}).move(94, 0, ${n(deck + SIZE.plate + 5)}), box(12, 64, 18, {r: 5}).move(116, 0, ${n(deck + SIZE.plate + 9)}))`,
    `  .trim([0, 0, 1], ${n(deck + SIZE.plate)})`,
    `  .sub(cyl(39.8, 70, {axis: 'x'}).move(${n(toe + 7 - 35)}, 0, ${n(low)}), box(60, 58, 40).move(${n(toe + 7 - 30)}, 0, ${n(deck + SIZE.plate + 10)}))`].join('\n'), { ...SHELL, infill: 40 });
  put('toecap', id('roll'), ankle, 0, { fix: M3([id('foot')]) });
}

// ------------------------------------------------------------------ an arm. at: the middle of the face of the shoulder's flange
// What hangs on `lift` is drawn hanging straight down and then turned outwards, so that the elbows clear the hips.
const OUTWARDS = 14;

function arm(k, s, at, feed) {
  const side = s > 0 ? 'l' : 'r', id = (name) => `${name}_${side}`, mirror = s < 0 ? { mirror: 'y' } : {}, first = s > 0;
  const j = CAN('joint-9'), bend = 24, reach = { upper: 134, fore: 117 };
  const middle = 6 + 3 + j.r, wall = -j.l / 2 - 3, face = wall + j.l + j.out;    // y of the arm from the flange, x of the wall that holds `lift`, x of its flange
  const axis = add(at, [0, s * middle, 0]);                                       // the middle of the shoulder: every piece of the arm is drawn from here
  const put = (name, link, origin, deg = 0, more = {}) => k.item(id(name), name, [origin[0], Math.abs(origin[1]), origin[2]], { link, ...(deg ? { rot: [0, n(deg), 0] } : {}), ...mirror, ...more });
  const draw = (...a) => { if (first) k.part(...a); };

  const out1 = [-25.5, s * 64, at[2] - 78];      // leads leave the trunk through a slot in its side and stay behind the arm
  let power = k.joint({ id: id('swing'), use: 'joint-25', on: 'frame', held: `flank_${side}`, tip: at, out: [0, s, 0], plugs: [0, 0, -1], axis: [0, 1, 0], limits: [-190, 50], feed, awg: 14, n: 8 });
  draw('bracket', 'al7075', [
    `hull(cyl(25, 6, {axis: 'y'}), box(6, 6, 50).move(${n(wall - 3)}, 0, 0)).move(0, ${n(3 - middle)}, 0)`,
    `  .add(box(6, ${n(middle + 20)}, 50, {r: 2}).move(${n(wall - 3)}, ${n((20 - middle) / 2)}, 0))`].join('\n'), METAL);
  put('bracket', id('swing'), axis);
  power = k.joint({ id: id('lift'), use: 'joint-9', on: id('swing'), held: id('bracket'), tip: add(axis, [face, 0, 0]), out: [1, 0, 0], plugs: [0, 0, 1], axis: [1, 0, 0], limits: s > 0 ? [-6, 86] : [-86, 6], feed: power, awg: 16,
    by: [out1, [-46, s * 90, at[2] - 24], [-46, s * 106, at[2] + 24]], sby: [out1, [-46, s * 96, at[2] - 24], [-46, s * 112, at[2] + 24]] });
  const body = k;
  k = new Draft();
  k.channel = body.channel;
  const top = -(j.r + 9);                                         // z of the face that holds `twist`
  draw('upper', 'al7075', [
    `hull(cyl(24, 6, {axis: 'x'}).move(${n(face + 3)}, 0, 0), box(6, 52, 6).move(${n(face + 3)}, 0, ${n(top + 3)}))`,
    `  .add(hull(box(6, 52, 6).move(${n(face + 3)}, 0, ${n(top + 3)}), cyl(28, 6).move(0, 0, ${n(top + 3)})))`].join('\n'), METAL);
  put('upper', id('lift'), axis);
  // a round cover on every pivot, with a dot in the middle, as at the hip
  draw('pad', 'pa12', "hull(cyl(30, 4, {axis: 'x'}).move(2, 0, 0), cyl(27, 9, {axis: 'x'}).move(4.5, 0, 0)).sub(cyl(13.3, 6, {axis: 'x'}).move(9, 0, 0))", { ...SHELL, infill: 30 });
  put('pad', id('lift'), add(axis, [face + 6, 0, 0]), 0, { fix: M3([id('upper')]) });
  k.item(id('dot_shoulder'), 'dot', [axis[0] + face + 6 + 7.5, Math.abs(axis[1]), axis[2]], { link: id('lift'), rot: [0, 90, 0], ...mirror, fix: { type: 'glue', to: [id('pad')] } });
  const flange = top - j.l - j.out;
  power = k.joint({ id: id('twist'), use: 'joint-9', on: id('lift'), held: id('upper'), tip: add(axis, [0, 0, flange]), out: [0, 0, -1], plugs: [-1, 0, 0], axis: [0, 0, 1], limits: s > 0 ? [-90, 60] : [-60, 90], feed: power, awg: 16 });
  const { upper, fore } = reach;
  draw('humerus', 'al7075', [
    `hull(cyl(24, 6).move(0, 0, ${n(flange - 3)}), box(46, 6, 6).move(0, ${n(-j.l / 2 - 3)}, ${n(flange - 3)}))`,
    `  .add(hull(box(46, 6, 6).move(0, ${n(-j.l / 2 - 3)}, ${n(flange - 3)}), cyl(29, 6, {axis: 'y'}).move(0, ${n(-j.l / 2 - 3)}, ${-upper})))`].join('\n'), METAL);
  put('humerus', id('twist'), axis);
  const elbow = add(axis, [0, 0, -upper]), out = j.l / 2 + j.out;
  k.joint({ id: id('elbow'), use: 'joint-9', on: id('twist'), held: id('humerus'), tip: add(elbow, [0, s * out, 0]), out: [0, s, 0], plugs: [-1, 0, 0], axis: [0, 1, 0], limits: [-(112 - bend), bend - 2], feed: power, awg: 16 });
  draw('forearm', 'al7075', [
    `hull(cyl(25, 6, {axis: 'y'}).move(0, ${n(out + 3)}, 0), box(60, 6, 10).move(-3, ${n(out + 3)}, ${n(5 - fore)}))`,
    `  .add(box(76, ${n(out + 6 + 18)}, 6).move(-3, ${n((out + 6 - 18) / 2)}, ${n(3 - fore)}))      // a foot wide enough for the knuckles beside the palm`].join('\n'), METAL);
  put('forearm', id('elbow'), elbow, -bend);
  draw('gauntlet', 'pa12', [
    `hull(rect(58, ${n(out + 18)}, {r: 9}).extrude(12).move(0, ${n((out - 18) / 2)}, -55), rect(42, ${n(out + 16)}, {r: 5}).extrude(10).move(0, ${n((out - 16) / 2)}, ${n(7 - fore)}))`,
    `  .sub(hull(rect(53.2, ${n(out + 13.2)}, {r: 7}).extrude(16).move(0, ${n((out - 18) / 2)}, -55), rect(37.2, ${n(out + 11.2)}, {r: 4}).extrude(14).move(0, ${n((out - 16) / 2)}, ${n(3 - fore)})))`].join('\n'), SHELL);
  draw('elbowpad', 'pa12', "hull(cyl(24, 3, {axis: 'y'}).move(0, 1.5, 0), cyl(21, 7, {axis: 'y'}).move(0, 3.5, 0)).sub(cyl(13.3, 6, {axis: 'y'}).move(0, 7, 0))", { ...SHELL, infill: 30 });
  put('elbowpad', id('elbow'), add(elbow, [0, s * (out + 6), 0]), 0, { fix: M3([id('forearm')]) });
  k.item(id('dot_elbow'), 'dot', [elbow[0], Math.abs(elbow[1]) + out + 6 + 5.6, elbow[2]], { link: id('elbow'), rot: [-90, 0, 0], ...mirror, fix: { type: 'glue', to: [id('elbowpad')] } });
  put('gauntlet', id('elbow'), elbow, -bend, { fix: M3([id('forearm')]) });
  const wrist = add(elbow, swing([0, 0, -fore], -bend));
  const made = hand({ side });
  if (!first) for (const p of Object.keys(made.parts)) delete made.parts[p];
  k.include(made, { at: wrist, rot: [0, -bend, 0], on: id('elbow') });
  const worn = knuckles({ side, to: id('forearm') });
  if (!first) for (const p of Object.keys(worn.parts)) delete worn.parts[p];
  k.include(worn, { at: wrist, rot: [0, -bend, 0], on: id('elbow') });
  k.d.links[id('grip')].limits = first ? [-78, 9] : [-9, 78];          // the pad on the back of the hand ends where the fingers would open any further
  k.d.items.find((i) => i.id === id('palm')).fix = M4([id('forearm')]);
  const turn = [s * OUTWARDS, 0, 0], held = axis.map((v, i) => v - turned(matrixOf(turn), axis)[i]);
  body.include(k, { at: held, rot: turn });
  body.channel = k.channel;
  const hung = (x, y, z) => add(axis, turned(matrixOf(turn), [x, s * y, z])), by = (wire, ...via) => { body.d.wires.find((w) => w.id === id(wire)).via = via.map(trio); };
  by('p_twist', [-46, s * 106, at[2] + 24], hung(-46, -2, -32)); by('s_twist', out1, hung(-48, -12, -56));
  by('p_elbow', hung(-55, 2, -96)); by('s_elbow', out1, hung(-52, -14, -70), hung(-53, -8, -108));
  // to the hand: past the inner side of the elbow, close to its axis, and down inside the gauntlet
  body.signal(id('s_grip'), `${id('m_grip')}.signal`, 22, [out1, hung(-12, -32, -100), hung(4, -31, -134), hung(16, -23, -172), hung(25, -8, -190), hung(37, -4, -214)]);
}
