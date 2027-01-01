// A low machine on four legs with a turntable in the middle of its back, 0.34 m high. It has no front: both ends are the same, the knees
// point away from the body, where they swing free, and what is screwed on the turntable looks where it wants. Unarmed.
//
//   quadruped() → a complete design: rows of the store and pieces one could make oneself
//
// A leg is three joint drives of one size: spread (x) in the end of the body, hip (y) and knee (y). It ends in a ball of rubber.
import { COMPONENTS } from '../catalog.js';
import { Draft, add, rotOf, swing, tidy as n } from './draft.js';

const RAD = Math.PI / 180, USE = 'joint-25';
const METAL = { colour: 'trim' }, SHELL = { colour: 'base', infill: 100 };
const M3 = (to, count = 4) => ({ type: 'bolts', n: count, size: 'M3', to });
const M4 = (to, count = 4) => ({ type: 'bolts', n: count, size: 'M4', to });
const LEG = { thigh: 150, shank: 158, lean: -38, back: -44, ball: 17, apart: 44 };
const BODY = { long: 270, wide: 180, tall: 104 };

export function quadruped() {
  const k = new Draft({
    name: 'Four', about: 'A low robot on four legs, the same at both ends, with a turntable on its back. Three joints in each leg.',
    paint: { base: '#d9d5cb', accent: '#c4552b', trim: '#2a2c30' },
  });
  const z = LEG.ball + LEG.thigh * Math.cos(LEG.lean * RAD) + LEG.shank * Math.cos(LEG.back * RAD);
  body(k, z);
  for (const [tag, s, turn, feed] of [['fl', 1, 0, 'board.out1'], ['fr', -1, 0, 'board.out2'], ['hr', 1, 180, 'board.out3'], ['hl', -1, 180, 'board.out4']]) {
    const one = new Draft(); leg(one, s, tag, z, turn ? 'end_h' : 'end_f');
    if (tag !== 'fl') one.d.parts = {};
    k.include(one, { rot: [0, 0, turn] });
    k.wire(`p_spread_${tag}`, feed, `m_spread_${tag}.power`, 12);
    // Leads leave the body between the two legs, go over the hip and lie on the inner side of the thigh
    const on = (x, y, up) => (turn ? [-x, -s * y, z + up] : [x, s * y, z + up]), out = (y) => [on(74, y, 30), on(112, y, 34)], hip = (y) => [on(135, y, 36), on(160, y + 9, 56)];
    const thigh = [on(188, 62, 56), on(226, 62, 40), on(241, 62, 0), on(229, 63, -40), on(231, 64, -66), on(222, 65, -118)];
    k.wire(`p_hip_${tag}`, `m_spread_${tag}.power`, `m_hip_${tag}.power`, 14, undefined, hip(10));
    k.wire(`p_knee_${tag}`, `m_hip_${tag}.power`, `m_knee_${tag}.power`, 14, undefined, thigh.slice(1));
    k.signal(`s_spread_${tag}`, `m_spread_${tag}.signal`);
    k.signal(`s_hip_${tag}`, `m_hip_${tag}.signal`, 26, [...out(5), ...hip(5)]);
    k.signal(`s_knee_${tag}`, `m_knee_${tag}.signal`, 26, [...out(1), ...hip(2), on(164, 36, 56), ...thigh]);
  }
  k.signal('s_turntable', 'm_turntable.signal');
  k.d.mech = { feet: Object.fromEntries(['fl', 'fr', 'hl', 'hr'].map((t) => [`foot${t.toUpperCase()}`, { link: `knee_${t}` }])), rise: rise() };
  return k.d;
}

/**
 * How it gets up: poses of seconds and, for the legs on the lower side and on the upper side, spread (outwards), hip and knee in degrees.
 * Found by search in the game's own physics, robot as it is sold. From its back both hips of one side push it over onto the other side;
 * from a side the lower legs fold under the belly, the upper ones kick over them, and the lower ones push it up.
 */
const OVER = [[0.45, [0, 20, 0], [0, -146, 50]], [0.15, [0, 20, 0], [40, -146, -20]], [0.4, [48, 20, 0], [48, -146, -40]]];
const UP = [[0.32, [-11, -146, 50], [15, -146, 49]], [0.21, [2, -142, 35], [34, 38, -32]], [0.23, [0, -146, 54], [48, 31, -32]], [0.34, [12, -66, 60], [31, -9, -2]], [0.48, [6, 11, -5], [-9, 12, 6]]];
function rise() {
  const outwards = { fl: 1, hr: 1, fr: -1, hl: -1 }, pose = (side, [spread, hip, knee]) => ['f', 'h'].map((e) => e + side).flatMap((t) => [[`spread_${t}`, outwards[t] * spread], [`hip_${t}`, hip], [`knee_${t}`, knee]]);
  const lyingOn = (low, keys) => keys.map(([s, under, over]) => [s, Object.fromEntries([...pose(low, under), ...pose(low === 'l' ? 'r' : 'l', over)].map(([l, d]) => [l, Number((d * RAD).toFixed(3))]))]);
  return { back: lyingOn('r', [...OVER, ...UP]), front: lyingOn('r', [...OVER, ...UP]), right: lyingOn('r', UP), left: lyingOn('l', UP) };
}

function body(k, z) {
  const { long, wide, tall } = BODY, low = z - tall / 2, top = z + tall / 2, end = long / 2;
  k.part('floorplate', 'al6061', `rect(${long}, ${wide}, {r: 14}).sub(slot(60, 12).turn(90).move(-96, 0), slot(60, 12).turn(90).move(96, 0))`, { thickness: 4, ...METAL });
  k.item('floorplate', 'floorplate', [0, 0, low - 2], { fix: M4(['end_f', 'end_h'], 4) });
  // the ends: pans open to the inside. The flanges of the spread drives come out through the bores
  k.part('endplate', 'al6061', [
    `rect(${wide}, ${tall}, {r: 8}).extrude(14)`, `  .sub(rect(${wide - 7}, ${tall - 8}, {r: 4}).extrude(12).move(0, 0, 5))`,
    `  .sub(cyl(22.5, 40).move(${LEG.apart}, 0, 0), cyl(22.5, 40).move(${-LEG.apart}, 0, 0))`].join('\n'), METAL);
  for (const [id, s] of [['end_f', 1], ['end_h', -1]]) {
    k.item(id, 'endplate', [s * end, 0, z], { rot: rotOf([0, -s, 0], [0, 0, 1]), fix: M4(['floorplate'], 4) });
  }
  k.part('sideplate', 'al6061', `rect(${long}, ${tall}, {r: 8})`, { thickness: 3, ...METAL });
  for (const s of [1, -1]) k.item(s > 0 ? 'side_l' : 'side_r', 'sideplate', [0, wide / 2 + 1.5, z], { rot: [90, 0, 0], ...(s < 0 ? { mirror: 'y' } : {}), fix: M4(['end_f', 'end_h'], 6) });
  k.part('sideshell', 'pa12', [
    `box(${long - 24}, ${tall - 10}, 3).move(0, 0, 1.5).add(hull(box(${long - 46}, ${tall - 32}, 3).move(0, 0, 1.5), box(${long - 82}, ${tall - 60}, 16, {r: 7}).move(0, 0, 8)))   // a flat edge for the screws`,
    `  .sub(hull(box(${long - 51}, ${tall - 37}, 1).move(0, 0, 0.4), box(${long - 87}, ${tall - 65}, 11.2, {r: 5}).move(0, 0, 8)))`,
    `  .sub(box(${long - 60}, ${tall - 46}, 10))`].join('\n'), SHELL);
  for (const s of [1, -1]) k.item(s > 0 ? 'cover_l' : 'cover_r', 'sideshell', [0, wide / 2 + 3, z], { rot: [-90, 0, 0], ...(s < 0 ? { mirror: 'y' } : {}), fix: M3([s > 0 ? 'side_l' : 'side_r'], 4) });
  k.part('backdeck', 'al6061', `rect(${long}, ${wide}, {r: 14}).sub(circle(22.5))`, { thickness: 5, ...METAL });
  k.item('backdeck', 'backdeck', [0, 0, top + 2.5], { fix: M4(['end_f', 'end_h'], 8) });

  // low in the middle: the pack; on the left wall the computer, on the right one what hands out the current
  k.item('pack', 'lipo-12s-5000', [-9.6, 0, low + 24.1], { rot: [90, 0, 0], fix: { type: 'strap', to: ['floorplate'] } });
  k.item('brain', 'body-computer-32', [14, wide / 2 - 7.8, z], { rot: rotOf([-1, 0, 0], [0, 0, 1]), fix: M3(['side_l']) });
  k.item('board', 'pdb-6', [-22, -(wide / 2 - 1.9), z + 14], { rot: rotOf([1, 0, 0], [0, 0, 1]), fix: M3(['side_r']) });
  k.item('reg', 'bec-5v-6a-hv', [38, -(wide / 2 - 5.6), z + 14], { rot: [-90, 0, 0], fix: { type: 'glue', to: ['side_r'] } });
  k.item('kill', 'link-xt90', [-104, 0, top + 10.4], { rot: [0, 0, 90], fix: M3(['backdeck'], 2) });
  k.wire('main', 'pack.out', 'kill.in', 10, undefined, [[-68, -48, top - 9], [-72, -48, top + 11]]);
  k.wire('bus', 'kill.out', 'board.in', 10, undefined, [[-72, 48, top + 11], [-68, 48, top - 9]]);
  k.wire('reg_in', 'board.out5', 'reg.in', 20);
  k.wire('reg_out', 'reg.out', 'brain.power', 18);

  // the turntable: a drive under the deck, a plate with threads for whatever comes on it, and a low cap with a light
  k.joint({ id: 'turntable', use: USE, on: 'frame', held: 'backdeck', tip: [0, 0, top + 6], out: [0, 0, 1], plugs: [1, 0, 0], axis: [0, 0, 1], limits: [-170, 170], feed: 'board.out6', n: 8, say: false });
  k.part('tableplate', 'al7075', 'circle(64).sub(circle(2.6).ring(12, 55)).sub(circle(7).ring(6, 38))', { thickness: 6, ...METAL });
  k.item('tableplate', 'tableplate', [0, 0, top + 9], { link: 'turntable' });
  k.part('cap', 'pa12', [
    'hull(cyl(48, 3).move(0, 0, 1.5), cyl(43, 20).move(0, 0, 13), cyl(39, 26).move(0, 0, 13))', '  .sub(cyl(38, 21.4).move(0, 0, 10.7), hull(cyl(45.4, 1).move(0, 0, 0.5), cyl(40.4, 18).move(0, 0, 11)))',
    '  .add(cyl(47, 2.4).move(0, 0, 1.2).sub(cyl(30, 9)))',
    '  .sub(box(30, 66, 11, {r: 3}).move(46, 0, 15))'].join('\n'), SHELL);
  k.item('cap', 'cap', [0, 0, top + 12], { link: 'turntable', fix: M3(['tableplate'], 4) });
  k.item('eye', 'light-white', [35, 0, top + 27], { link: 'turntable', rot: rotOf([0, 1, 0], [0, 0, 1]), fix: { type: 'glue', to: ['cap'] } });
  k.wire('eye', 'm_turntable.power', 'eye.in', 24, undefined, [[37, -42, top - 6], [36, -43, top + 14]]);
}

/** One leg at the front end. s: 1 left, -1 right. Drawn in the frame of the robot; for the other end it is turned half round. */
function leg(k, s, tag, z, end) {
  const { d, l, out } = COMPONENTS[USE].shape, r = d / 2, id = (name) => `${name}_${tag}`, mirror = s < 0 ? { mirror: 'y' } : {};
  const { thigh, shank, lean, back, ball, apart } = LEG, face = BODY.long / 2 + out - 5, hipX = face + 6 + 3 + r;
  const put = (name, link, origin, deg = 0, more = {}) => k.item(id(name), name, [origin[0], Math.abs(origin[1]), origin[2]], { link, ...(deg ? { rot: [0, n(deg), 0] } : {}), ...mirror, ...more });
  k.joint({ id: id('spread'), use: USE, on: 'frame', held: end, tip: [face, s * apart, z], out: [1, 0, 0], plugs: [0, -s * 0.766, s * 0.643], axis: [1, 0, 0], limits: s > 0 ? [-13, 50] : [-50, 13], n: 8, say: false });
  // y counted from the axis of `spread`: the hip can is held from the inside, its flange looks out
  const y0 = -16, y1 = y0 + l + out;
  k.part('hipbracket', 'al7075', [
    `hull(cyl(27, 6, {axis: 'x'}).move(${n(face + 3)}, 0, 0), box(6, 6, 56).move(${n(face + 3)}, ${y0 - 3}, 0))`,
    `  .add(hull(box(6, 6, 56).move(${n(face + 3)}, ${y0 - 3}, 0), cyl(32, 6, {axis: 'y'}).move(${n(hipX)}, ${y0 - 3}, 0)))`].join('\n'), METAL);
  put('hipbracket', id('spread'), [0, apart, z]);
  const hip = [hipX, s * apart, z];
  k.joint({ id: id('hip'), use: USE, on: id('spread'), held: id('hipbracket'), tip: add(hip, [0, s * y1, 0]), out: [0, s, 0], plugs: [0, 0, 1], axis: [0, 1, 0], limits: [-150, 58], say: false });
  // a plate with a rim round its edge, a white inlay in it
  const shape = (g, t, y, r0, r1, long) => `hull(cyl(${r0 - g}, ${t}, {axis: 'y'}), cyl(${r1 - g}, ${t}, {axis: 'y'}).move(0, 0, ${-long})).move(0, ${n(y)}, 0)`;
  k.part('thigh', 'al7075', `${shape(0, 12, y1 + 6, 31, 36, thigh)}\n  .sub(${shape(5, 20, y1 + 14, 31, 36, thigh)})`, METAL);
  put('thigh', id('hip'), hip, lean);
  k.part('inlay', 'pa12', `hull(cyl(25.4, 4.4, {axis: 'y'}), cyl(23.6, 8, {axis: 'y'}), cyl(30.4, 4.4, {axis: 'y'}).move(0, 0, ${-thigh}), cyl(28.6, 8, {axis: 'y'}).move(0, 0, ${-thigh})).move(0, ${n(y1 + 8)}, 0)\n  .sub(cyl(13.3, 20, {axis: 'y'}).move(0, ${n(y1 + 19)}, 0))`, { ...SHELL, infill: 25 });
  put('inlay', id('hip'), hip, lean, { fix: M3([id('thigh')]) });
  k.part('dot', 'al6061', 'cyl(13, 3).sub(cyl(4.5, 3).move(0, 0, 2))', { colour: 'accent' });
  k.item(id('dot'), 'dot', [hipX, apart + y1 + 10.5, z], { link: id('hip'), rot: [-90, 0, 0], ...mirror, fix: { type: 'glue', to: [id('inlay')] } });
  const knee = add(hip, swing([0, 0, -thigh], lean)), inner = y1 - l - out;
  k.joint({ id: id('knee'), use: USE, on: id('hip'), held: id('thigh'), tip: add(knee, [0, s * inner, 0]), out: [0, -s, 0], plugs: swing([-1, 0, 0], lean), axis: [0, 1, 0], limits: [-58, 62], say: false });
  // the shank: a blade that runs to the middle of the leg, a white guard in front of it, a ball of rubber at its end
  k.part('shank', 'al7075', [
    `hull(cyl(29, 6, {axis: 'y'}), box(30, 6, 10).move(0, 0, -58)).move(0, ${n(inner - 3)}, 0)`,
    `  .add(hull(box(30, 6, 10).move(0, ${n(inner - 3)}, -58), box(24, 16, 10, {r: 3}).move(0, 0, -86)))`,
    `  .add(hull(box(24, 16, 10, {r: 3}).move(0, 0, -86), cyl(8, 1).move(0, 0, ${-shank + 21.5})), cyl(8, 24).move(0, 0, ${-shank + 10}))`].join('\n'), METAL);
  put('shank', id('knee'), knee, -back);
  k.part('shankguard', 'pa12', [
    `hull(box(34, 26, 8, {r: 4}).move(3, 0, -74), box(26, 23, 8, {r: 4}).move(2, 0, ${-shank + 30}))`,
    `  .sub(hull(box(24.6, 16.6, 10, {r: 3}).move(0, 0, -84), cyl(8.3, 28).move(0, 0, ${-shank + 10})), hull(box(30.4, 7, 10).move(0, ${n(inner - 3)}, -58), box(24.6, 16.6, 10).move(0, 0, -86)))`,
    '  .trim([1, 0, 0], -7)'].join('\n'), SHELL);
  put('shankguard', id('knee'), knee, -back, { fix: { type: 'glue', to: [id('shank')] } });
  k.part('ball', 'rubber', `sphere(${ball}).sub(cyl(8, 40).move(0, 0, ${-2 + 20}))`, { colour: 'trim' });
  put('ball', id('knee'), add(knee, swing([0, 0, -shank], -back)), -back, { fix: { type: 'glue', to: [id('shank')] } });
}
