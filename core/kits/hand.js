// A hand: a palm with a thumb, four fingers in a row on one axis, and a servo in the palm that closes them round a bar of 28 mm.
// Origin: the middle of the wrist's face. The fingers hang down (-z), the palm looks at the body (to -y for a left hand).
import { Draft, rotOf } from './draft.js';

export function hand({ side = 'l', servo = 'servo-25' } = {}) {
  const k = new Draft({ name: 'Hand' }), s = side === 'l' ? 1 : -1, id = (name) => `${name}_${side}`, mirror = s < 0 ? { mirror: 'y' } : {};
  k.part('palm', 'pacf', [
    'hull(box(48, 34, 6, {r: 2}).move(-2, 0, -3), box(56, 30, 14, {r: 6}).move(-2, 0, -24))',
    '  .add(box(44, 30, 44, {r: 5}).move(-6.5, 0, -40))',
    '  .add(hull(box(15, 10, 14, {r: 4}).move(12, -14, -14), box(13, 9, 10, {r: 4}).move(12, -38, -18)))    // the thumb',
    '  .add(hull(box(13, 9, 10, {r: 4}).move(12, -38, -18), box(12, 7, 8, {r: 3}).move(12, -46, -28)))',
    '  .sub(box(27, 21, 44).move(-10.8, 0, -42), box(18.6, 21, 60).move(10.5, 0, -43.6))            // the servo sits in it',
    '  .sub(box(20, 8, 26).move(-24, 0, -22))'].join('\n'), { infill: 100 });
  k.item(id('palm'), 'palm', [0, 0, 0], { ...mirror });
  k.item(`m_grip_${side}`, servo, [0, 0, -50], { rot: rotOf([0, 0, -1], [1, 0, 0]), fix: { type: 'bolts', n: 4, size: 'M3', to: [id('palm')] } });
  k.link(id('grip'), { on: 'frame', type: 'hinge', at: [19, 0, -50], axis: [1, 0, 0], limits: s > 0 ? [-78, 25] : [-25, 78] });
  k.part('fingers', 'pacf', [
    'const finger = (x, long) => path([[2, -21.4], [7, -34], [5, -34 - 12 * long], [-6, -38 - 18 * long], [-17, -36 - 16 * long]], {smooth: true, width: 10})',
    '  .extrude(12.4, {centre: true}).turn(90, 0, 90).move(x, 0, 0)',
    'const cheek = (x, t) => hull(cyl(8, t, {axis: \'x\'}), box(t, 14, 8).move(0, 1, -22)).move(x, 0, 0)',
    'finger(-26, 0.8).add(finger(-11.5, 1), finger(3, 1.05), finger(17.5, 0.95))',
    "  .add(box(56, 12, 9, {r: 2}).move(-4.2, 3, -25.7), cheek(23.3, 4), cheek(-30.4, 3.6))"].join('\n'), { infill: 100 });
  k.item(id('fingers'), 'fingers', [0, 0, -50], { link: id('grip'), ...mirror });
  k.drive(`d_grip_${side}`, { type: 'servo', from: `m_grip_${side}`, to: id('grip') });
  return k.d;
}

/**
 * What a hand puts on for boxing: a stirrup of steel round the closed fingers with four studs in front of them, and a padded back in colour.
 * Its feet are screwed to the end of the forearm beside the palm, so that a blow goes into the arm and not into the fingers. Origin and way round as the hand's.
 */
export function knuckles({ side = 'l', to } = {}) {
  const k = new Draft({ name: 'Knuckles' }), id = (name) => `${name}_${side}`, more = side === 'l' ? {} : { mirror: 'y' }, hold = (n, size, ...ids) => ({ fix: { type: 'bolts', n, size, grade: '12.9', to: ids } });
  k.part('knuckle', 'steel-4340', [
    'hull(box(76, 26, 10, {r: 4}).move(-3, 0, -119), box(68, 34, 8, {r: 3}).move(-3, 0, -128))',
    '  .add(...[-27, -11, 5, 21].map((x) => hull(cyl(8.4, 6).move(x, 0, -131), cyl(5.5, 9).move(x, 0, -134.5))))          // the studs',
    '  .add(...[-38.5, 32.5].map((x) => box(5, 26, 114, {r: 1.5}).move(x, 0, -60)))',
    '  .add(box(17, 32, 6).move(-32.5, 0, -3), box(13, 32, 6).move(28.5, 0, -3))                                          // the feet, beside the palm'].join('\n'), {});
  k.item(id('knuckle'), 'knuckle', [0, 0, 0], { ...more, ...(to ? hold(4, 'M4', to) : {}) });
  k.part('knucklepad', 'tpu', [
    'hull(box(74, 6, 60, {r: 2.5}).move(-3, 17, -60), box(58, 12, 84, {r: 5}).move(-3, 22, -64), box(70, 8, 20, {r: 3}).move(-3, 17, -112))',
    '  .sub(box(66, 12, 100).move(-3, 13.2, -56))',
    '  .add(...[-42.5, 36.5].map((x) => box(3, 24, 44, {r: 1}).move(x, 6, -62)), ...[-41, 35].map((x) => box(6, 5, 44, {r: 1}).move(x, 16.5, -62)))      // cheeks on the arms of the stirrup: there it is screwed on'].join('\n'), { colour: 'accent', infill: 60 });
  k.item(id('knucklepad'), 'knucklepad', [0, 0, 0], { ...more, ...hold(4, 'M3', id('knuckle')) });
  return k.d;
}
