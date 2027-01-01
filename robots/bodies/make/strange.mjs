// Eight bodies that look odd and should work all the same.
import { COMPONENTS } from '../../../core/catalog.js';
import { Body, J, bone, disc, hull, less, rod, slab, union } from './kit.mjs';
import { arm, below, deckOver, fist, rollHip, turnHip, wall } from './limbs.mjs';
import { bandSide } from './good.mjs';

const sides = [1, -1], side = (s) => (n) => `${n}_${s > 0 ? 'l' : 'r'}`, wayY = (s) => (s > 0 ? '+y' : '-y');
const LONG = { brain: [-62, 0], board: [14, 24], reg: [14, -18], kill: [14, -44] };

/** 9. Two wheels beside each other and an arm on top: it stands only while it is awake. */
export function penny() {
  const m = new Body('Penny', 'Two large wheels side by side, everything else above the axle, and an arm of two joints that is weapon and counterweight. It balances or it lies down.', { paint: 2 });
  const F = 118, zc = 100, top = 350;
  for (const s of sides) {
    const p = s > 0 ? 'cheek_l' : 'cheek_r';
    m.part(p, 'frame', 'al7075', less(hull(disc('y', [0, 0, zc], 42, s * F, s * (F + 5)), slab(-60, s * F, top - 20, 60, s * (F + 5), top)), disc('y', [0, 0, 240], 32, s * 100, s * 140)));
    m.wheel(s > 0 ? 'wheel_l' : 'wheel_r', 'wheel-solid-200', 'gm-bl-42-1100', [0, s * 149.5, zc], wayY(s), { held: p, plug: '+z', beyond: 6.5 });
  }
  m.part('shelf', 'frame', 'al6061', union(slab(-46, -F, 168, 46, F, 174), ...sides.map((s) => slab(-46, s * (F - 5), 172, 46, s * F, 192))), { to: ['cheek_l', 'cheek_r'], n: 6 });
  m.part('lid', 'frame', 'al7075', union(slab(-60, -F, top - 7, 60, F, top), ...sides.map((s) => slab(-50, s * (F - 5), top - 25, 60, s * F, top - 5)), slab(-56, -(F - 6), top - 25, -50, F - 6, top - 5)), { to: ['cheek_l', 'cheek_r'], n: 8 });
  m.part('apron', 'frame', 'g10', slab(-60, 4 - F, 166, -56, F - 4, top - 7), { fix: { type: 'bolts', n: 6, size: 'M4', to: ['lid'] } });
  m.put('pack', 'lipo-12s-2200', [0, -8, 174 + 17.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['shelf'] } });
  for (const s of sides) m.lay(s > 0 ? 'esc_l' : 'esc_r', 'esc-foc-50-12s', [0, s * 62, 168 - 8.6], '-z', '+x', { fix: { type: 'rubber', n: 4, to: ['shelf'] } });
  m.guts('apron', [-60, 40, 254], '-x', '-y', LONG);
  const Z = top + 60;
  m.part('mast', 'frame', 'al7075', union(slab(-34, -36, top, 40, -29, Z + 36), slab(-34, -66, top, 40, -29, top + 7)), { to: 'lid', n: 6 });
  m.joint('shoulder', 'frame', 'joint-50', [0, 0, Z], '+y', 35, [-150, 150], { held: 'mast', plug: '+z' });
  m.part('upper', 'shoulder', 'al7075', bone([0, Z], [0, Z + 190], 38, 30, 35, 41, 2));
  m.joint('elbow', 'shoulder', 'joint-25', [0, 0, Z + 190], '-y', 15, [-150, 150], { held: 'upper', plug: '+z' });
  m.part('fore', 'elbow', 'al7075', bone([0, Z + 190], [150, Z + 210], 30, 22, -15, -21, 1));
  m.part('knob', 'elbow', 's7', slab(128, -15, Z + 180, 172, 25, Z + 240, 6), { to: 'fore', n: 4 });
  m.feed('board.out1', ['shoulder', 'elbow'], 14);
  m.drive('esc_l', 'm_wheel_l', 'board.out2', 12).drive('esc_r', 'm_wheel_r', 'board.out5', 12);
  return m.done({ hands: { handR: { link: 'elbow' } } });
}

/** 10. A stool that walks: three legs a third of a turn apart, no front. */
export function milkstool() {
  const m = new Body('Milkstool', 'Three legs a third of a turn apart, quick joints, round rubber feet, no front and no back. Whenever a leg is in the air it is falling, and it has to put that leg down in time.', { paint: 5 });
  const R = 96, zt = 420, h = 326, spots = [[0, 'a'], [120, 'b'], [240, 'c']];
  m.part('seat', 'frame', 'al7075', less(disc('z', [0, 0], 142, zt, zt + 7), ...[60, 180, 300].map((a) => disc('z', [104 * Math.cos((a * Math.PI) / 180), 104 * Math.sin((a * Math.PI) / 180)], 22, zt - 9, zt + 20))));
  for (const [yaw, tag] of spots) {
    const a = (yaw * Math.PI) / 180;
    m.within([R * Math.cos(a), R * Math.sin(a), 0], yaw, tag, () => {
      m.joint('turn', 'frame', 'joint-25', [0, 0, zt], '-z', 50, [-45, 45], { held: 'seat', plug: '+x' });
      m.part('coxa', 'turn', 'al7075', union(slab(-24, -29, zt - 57, 40, 26, zt - 50), slab(-24, -29, h - 34, 40, -22, zt - 50)));
      m.joint('lift', 'turn', 'joint-25', [8, 0, h - 8], '+y', 28, [-60, 60], { held: 'coxa', plug: '+x' });
      m.part('thigh', 'lift', 'al7075', bone([8, h - 8], [118, 214], 34, 35, 28, 34, 1));
      m.joint('knee', 'lift', 'joint-25', [118, 0, 214], '-y', 22, [-70, 60], { held: 'thigh', plug: '+x' });
      m.part('shin', 'knee', 'al7075', union(bone([118, 214], [140, 34], 31, 14, -22, -28, 2), slab(122, -28, 18, 158, 16, 24)));
      m.part('pad', 'knee', 'rubber', disc('z', [140, -6], 21, 0, 18), { to: 'shin', size: 'M4', n: 3 });
    });
  }
  m.put('pack', 'lipo-12s-2200', [0, 0, zt - 51.7], '-z', '+x', { fix: { type: 'glue', to: ['seat'] } });
  m.guts('seat', [42, 2, zt + 7], '+z', '+x', LONG);
  spots.forEach(([, t], k) => m.feed(`board.out${[1, 2, 4][k]}`, [`turn_${t}`, `lift_${t}`, `knee_${t}`], 14));
  return m.done({ feet: { footL: 'knee_b', footR: 'knee_c', foot3: 'knee_a' } });
}

/** 11. A bird with one long arm: knees that point back, the right arm twice as long as the left, the pack hung out to the left against it. */
export function longarm() {
  const m = new Body('Longarm', 'Legs like a bird\'s, the right arm twice as long as the left one, and the battery hung out on the left to pay for it.', { paint: 4 });
  const use = { turn: 'joint-25', roll: 'joint-50', pitch: 'joint-50', knee: 'joint-50', ankle: 'joint-25', foot: 'joint-9' }, H = 410, Y = 84, D = deckOver(use, H, 7);
  m.part('deck', 'frame', 'al7075', slab(-70, -132, D, 60, 132, D + 7));
  for (const s of sides) {
    const id = side(s), hip = turnHip(m, s, id, { held: 'deck', hip: [0, H], Y: s * Y, use, t: 7, dir: -1, plugs: { turn: '-x', pitch: '-x' } });
    below(m, s, id, { hip: [0, H], knee: [-95, 256], ankle: [0, 84], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, sole: [-70, 125, 44, 46], knees: [-60, 60], ankles: [-50, 50], holes: 1, plugs: { knee: '-x', ankle: '+z' } });
  }
  // a printed block for a body: the arms are screwed to its sides, the battery sits in a pocket on the left
  const B = D + 7, Zs = B + 122;
  m.part('trunk', 'frame', 'pa12', slab(-52, -80, B, 46, 80, B + 172, 6), { infill: 0.25, fix: { type: 'bolts', n: 8, size: 'M5', to: ['deck'] } });
  m.part('ribs', 'frame', 'al7075', union(slab(-40, 80, B + 78, 46, 85, B + 184), slab(-40, 80, B, -20, 128, B + 5), slab(-40, 80, B, 46, 85, B + 90)), { to: 'trunk', n: 6 });
  m.part('ribs_r', 'frame', 'al7075', slab(-40, -85, B + 60, 46, -80, B + 168), { to: 'trunk', n: 6 });
  m.put('pack', 'lipo-12s-2200', [26, 85 + 17.2, B + 52], '+z', '+y', { fix: { type: 'strap', n: 4, to: ['ribs'] } });
  m.guts('trunk', [-52, 2, B + 128], '-x', '+z', { ...LONG, brain: [-62, 0] });
  arm(m, 1, side(1), { on: 'frame', held: 'ribs', x: 4, z: Zs + 22, y0: 85, use: { pitch: 'joint-9', roll: 'joint-9', elbow: 'joint-9' }, upper: 92, fore: 92, end: fist('al7075', 40, 40) });
  arm(m, -1, side(-1), { on: 'frame', held: 'ribs_r', x: 4, z: Zs, y0: 85, use: { pitch: 'joint-25', roll: 'joint-25', elbow: 'joint-9' }, upper: 190, fore: 186, t: 6, end: fist('s7', 38, 44), holes: 3 });
  for (const s of sides) {
    const id = side(s), k = s > 0 ? [1, 3] : [4, 6];
    m.feed(`board.out${k[0]}`, ['turn', 'spread', 'hip', 'knee', 'ankle', 'foot'].map(id), 12);
    m.feed(`board.out${k[1]}`, ['swing', 'lift', 'elbow'].map(id), 16);
  }
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** 12. Tracks in front, two legs behind. */
export function halftrack() {
  const m = new Body('Halftrack', 'Two short bands pull in front, two legs with three joints push and steer behind, and a ram of an arm over the bands.', { paint: 3 });
  const F = 120, zc = 67, xs = [20, 105.5, 191], T = 126, use = { roll: 'joint-25', pitch: 'joint-50', knee: 'joint-50' }, X = -262, H = 226, Y = 76, w = wall(use, X, 7, -1);
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', union(slab(-150, s * F, 60, 216, s * (F + 5), 120), slab(-8, s * F, 30, 216, s * (F + 5), 62), disc('y', [xs[1], 0, zc - 30], 12, s * (F - 20), s * (F + 5)), disc('y', [xs[2], 0, zc], 17, s * (F - 20), s * (F + 5))));
    bandSide(m, s, { xs, F, zc, plate: p, band: 'track-rubber-40-720', small: true, tag: s > 0 ? 'l' : 'r' });
  }
  m.part('belly', 'frame', 'al6061', union(less(slab(-8, -F, 30, 216, F, 36), ...sides.map((s) => disc('y', [xs[1], 0, zc - 30], 13, s * (F - 21), s * (F + 1)))), ...sides.flatMap((s) => [slab(46, s * (F - 5), 34, 90, s * F, 49), slab(121, s * (F - 5), 34, 212, s * F, 49)])), { to: ['side_l', 'side_r'], n: 8 });
  m.part('deck', 'frame', 'al7075', union(slab(-150, -(F + 5), 120, 216, F + 5, T), ...sides.map((s) => slab(-146, s * (F - 5), 102, 212, s * F, 122))), { to: ['side_l', 'side_r'], n: 12 });
  m.part('stern', 'frame', 'al7075', union(slab(w, -122, T, w + 7, 122, H + 48), slab(w, -122, T, w + 50, -115, H + 20), slab(w, 115, T, w + 50, 122, H + 20), slab(w, -122, T, w + 50, 122, T + 6)), { to: 'deck', n: 10 });
  for (const s of sides) {
    const id = side(s), hip = rollHip(m, s, id, { held: 'stern', hip: [X, H], Y: s * Y, use, dir: -1, swing: [-60, 60], spread: 35, plugs: { pitch: '-x' } });
    below(m, s, id, { hip: [X, H], knee: [X - 88, 138], ankle: [X - 12, 16], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, knees: [-45, 45], holes: 0, shinHoles: 0, plugs: { knee: '-x' } });
  }
  m.put('pack', 'lipo-12s-2200', [106, 0, 36 + 17.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const s of sides) m.lay(s > 0 ? 'esc_l' : 'esc_r', 'esc-foc-50-12s', [-80, s * 60, T - 6 - 8.6], '-z', '+x', { fix: { type: 'rubber', n: 4, to: ['deck'] } });
  m.guts('deck', [-46, 40, T], '+z', '+y', LONG);
  const Z = T + 58, x = 80;
  m.part('mast', 'frame', 'al7075', union(slab(x - 40, -39, T, x + 40, -32, Z + 34), slab(x - 40, -70, T, x + 40, -32, T + 7)), { to: 'deck', n: 6 });
  m.joint('boom', 'frame', 'joint-50', [x, 0, Z], '+y', 32, [-150, 20], { held: 'mast', plug: '+z' });
  m.part('beam', 'boom', 'al7075', bone([x, Z], [x + 170, Z + 20], 38, 30, 32, 38, 2));
  m.joint('nod', 'boom', 'joint-25', [x + 170, 0, Z + 20], '-y', 18, [-90, 90], { held: 'beam', plug: '+z' });
  m.part('beak', 'nod', 's7', union(bone([x + 170, Z + 20], [x + 250, Z - 10], 26, 18, -18, -26, 0), slab(x + 236, -26, Z - 60, x + 262, 14, Z + 6, 5)));
  for (const s of sides) m.feed(`board.out${s > 0 ? 1 : 4}`, ['spread', 'hip', 'knee'].map(side(s)), 14);
  m.feed('board.out2', ['boom', 'nod'], 14).drive('esc_l', 'm_sprocket_l', 'board.out3', 12).drive('esc_r', 'm_sprocket_r', 'board.out6', 12);
  return m.done({ hands: { handR: { link: 'nod' } }, feet: { footL: 'knee_l', footR: 'knee_r' } });
}

/** 13. One leg a quarter longer than the other: the long one stays bent. Its trunk is a wooden box. */
export function limpet() {
  const m = new Body('Limpet', 'The left leg is a quarter longer than the right one and stays bent for it. The trunk is a box of birch ply with a fist on each side.', { paint: 1 });
  const base = { turn: 'joint-9', roll: 'joint-25', pitch: 'joint-25', ankle: 'joint-25', foot: 'joint-9' }, H = 410, Y = 80, D = deckOver({ ...base }, H, 6);
  m.part('deck', 'frame', 'al7075', slab(-62, -124, D, 56, 124, D + 6));
  for (const s of sides) {
    const id = side(s), long = s > 0, use = { ...base, knee: long ? 'joint-50' : 'joint-25' }, hip = turnHip(m, s, id, { held: 'deck', hip: [0, H], Y: s * Y, use, t: 6 });
    below(m, s, id, { hip: [0, H], knee: long ? [128, 268] : [22, 250], ankle: long ? [-18, 84] : [0, 84], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, sole: [-72, 122, 42, 46], knees: long ? [-85, 45] : [-15, 110], ankles: [-50, 50], holes: long ? 2 : 1, plugs: { knee: '+x', ankle: '+z' } });
  }
  const B = D + 6, zt = B + 176;
  const wood = (id, code, to) => m.part(id, 'frame', 'ply', code, { fix: { type: 'glue', to } });
  m.part('foot_board', 'frame', 'ply', slab(-62, -92, B, 56, 92, B + 12), { fix: { type: 'bolts', n: 8, size: 'M6', to: ['deck'] } });
  for (const s of sides) wood(s > 0 ? 'cheek_l' : 'cheek_r', slab(-62, s * 80, B + 12, 56, s * 92, zt), ['foot_board']);
  wood('back_board', slab(-62, -80, B + 12, -50, 80, zt), ['foot_board', 'cheek_l', 'cheek_r']);
  wood('lid', slab(-62, -92, zt, 56, 92, zt + 12), ['cheek_l', 'cheek_r', 'back_board']);
  m.put('pack', 'lipo-12s-2200', [-6, -8, B + 12 + 17.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['foot_board'] } });
  m.guts('back_board', [-62, 42, B + 122], '-x', '-y', LONG);
  for (const s of sides) arm(m, s, side(s), { on: 'frame', held: s > 0 ? 'cheek_l' : 'cheek_r', x: 6, z: B + 130, y0: 92, use: { pitch: 'joint-9', roll: 'joint-9', elbow: 'joint-9' }, upper: 110, fore: 110, end: fist('steel-4130', 34, 40) });
  for (const s of sides) {
    const id = side(s), k = s > 0 ? [1, 3] : [4, 6];
    m.feed(`board.out${k[0]}`, ['turn', 'spread', 'hip', 'knee', 'ankle', 'foot'].map(id), 14);
    m.feed(`board.out${k[1]}`, ['swing', 'lift', 'elbow'].map(id), 16);
  }
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** 14. No legs: a sledge that is pulled along by two strong arms on rubber knuckles. */
export function knuckles() {
  const m = new Body('Knuckles', 'A sledge with two strong arms and no legs. It plants both fists, lifts its nose and drags itself on, and it hits with whichever fist is free.', { paint: 7 });
  const y0 = 92, Z = 232;
  m.part('runner', 'frame', 'uhmw', hull(slab(-250, -88, 0, 40, 88, 4), slab(-270, -92, 14, 62, 92, 18)));
  m.part('floor', 'frame', 'al6061', slab(-240, -88, 18, 60, 88, 24), { to: 'runner', n: 8 });
  m.part('horseshoe', 'frame', 'al7075', union(slab(-52, 84, 24, 56, y0, Z + 54), slab(-52, -84, 24, 56, -y0, Z + 54), slab(-52, -y0, Z + 46, 56, y0, Z + 54), slab(-52, -y0, 24, 56, y0, 32)), { to: 'floor', n: 10, size: 'M6' });
  for (const s of sides) m.part(s > 0 ? 'brace_l' : 'brace_r', 'frame', 'al7075', union(rod([-228, s * 72, 40], [-44, s * 74, Z + 34], 9), slab(-240, s * 58, 24, -212, s * 86, 46), slab(-52, s * 64, Z + 24, -16, s * 84, Z + 46)), { fix: { type: 'bolts', n: 6, size: 'M5', to: ['floor', 'horseshoe'] } });
  const use = { pitch: 'joint-50', roll: 'joint-50', elbow: 'joint-50' };
  for (const s of sides) {
    const id = side(s);
    arm(m, s, id, { on: 'frame', held: 'horseshoe', x: 0, z: Z, y0, use, t: 7, upper: 114, fore: 90, swing: [-110, 60], bends: [-110, 45], out: 80, end: (mm, link, { x, Y, z, ze, yf, t, r, y }) => {
      mm.part(id('fore'), link, 'al7075', union(bone([x, ze], [x, z + 20], r, 24, y(yf), y(yf + t), 0), slab(x - 24, y(Y - 24), 22, x + 24, y(yf + t), 30)));
      mm.part(id('knuckle'), link, 'rubber', slab(x - 26, y(Y - 26), 0, x + 26, y(yf + t), 22, 6), { to: id('fore'), n: 4, size: 'M5' });
    } });
  }
  m.put('pack', 'lipo-12s-5000', [-138, 0, 24 + 24.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['floor'] } });
  m.guts('horseshoe', [0, 42, Z + 54], '+z', '+y', LONG);
  for (const s of sides) m.feed(`board.out${s > 0 ? 1 : 4}`, ['swing', 'lift', 'elbow'].map(side(s)), 12);
  return m.done({ feet: { footL: 'elbow_l', footR: 'elbow_r' } });
}

/** 15. No trunk at all: two legs, and one joint between them. */
export function wishbone() {
  const m = new Body('Wishbone', 'Two legs and nothing else: battery behind one hip, computer behind the other, and a single joint between them that turns the one against the other.', { paint: 0 });
  const use = { roll: 'joint-25', pitch: 'joint-25', knee: 'joint-25', ankle: 'joint-25', foot: 'joint-9' }, H = 380, Y = 72, t = 6, w = wall(use, 0, t), xa = w + 62, T = H + 54;
  // left half is the frame, right half hangs on the joint in the middle
  m.part('half_l', 'frame', 'al7075', union(slab(w - 6, 6, H - 56, w, Y + 46, T + 6), slab(w - 6, 6, T, xa + 34, Y + 46, T + 6), slab(w + 12, -36, T, xa + 34, 10, T + 6)));
  m.joint('middle', 'frame', 'joint-25', [xa, 0, T], '+z', 56, [-32, 32], { held: 'half_l', plug: '+x' });
  m.part('half_r', 'middle', 'al7075', union(slab(w - 6, -(Y + 46), H - 56, w, -6, T + 62), slab(w - 6, -(Y + 46), T + 56, xa + 34, -6, T + 62), slab(w + 12, -10, T + 56, xa + 34, 34, T + 62)));
  for (const s of sides) {
    const id = side(s), on = s > 0 ? 'frame' : 'middle', hip = rollHip(m, s, id, { on, held: s > 0 ? 'half_l' : 'half_r', hip: [0, H], Y: s * Y, use, t, plugs: { roll: s > 0 ? '+y' : '-y', pitch: '+x' } });
    below(m, s, id, { hip: [0, H], knee: [34, 232], ankle: [0, 84], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t, sole: [-72, 122, 42, 46], knees: [-25, 105], ankles: [-50, 45], holes: 1, shinHoles: 1, plugs: { knee: '+x', ankle: '+z' } });
  }
  m.put('pack', 'lipo-12s-1300', [w - 6 - 17.8, Y - 8, H + 10], '+z', '+x', { fix: { type: 'strap', n: 4, to: ['half_l'] } });
  m.guts('half_r', [w - 6, -(Y - 10), H + 52], '-x', '+z', { link: 'middle', ...LONG, brain: [-52, 0], board: [24, 23], reg: [24, -17], kill: [30, -42] });
  m.feed('board.out1', ['middle'], 14).feed('board.out2', ['spread', 'hip', 'knee', 'ankle', 'foot'].map(side(1)), 14).feed('board.out5', ['spread', 'hip', 'knee', 'ankle', 'foot'].map(side(-1)), 14);
  return m.done({ feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** 16. As flat as a doormat: six small wheels and one arm that lies on its back until it lifts. */
export function doormat() {
  const m = new Body('Doormat', 'Nine centimetres high on six driven wheels. A screw ram in its middle lifts one long arm that otherwise lies flat on it.', { paint: 6 });
  const F = 126, zc = 37.5, low = 13, T = 62;
  const xs = [176, 0, -176], tag = ['f', 'm', 'r'];
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', slab(-226, s * F, low, 226, s * (F + 5), T));
    xs.forEach((x, k) => m.wheel(`wheel_${tag[k]}${s > 0 ? 'l' : 'r'}`, 'wheel-solid-75', 'gm-36-850', [x, s * 147, zc], wayY(s), { held: p, hub: 'hub-8', plug: '+z', beyond: 1 }));
  }
  m.part('belly', 'frame', 'al7075', union(slab(-226, -F, low, 226, F, low + 4), ...sides.flatMap((s) => [[22, 154], [-154, -22]].map(([a, b]) => slab(a, s * (F - 5), low + 2, b, s * F, low + 19)))), { to: ['side_l', 'side_r'], n: 14 });
  // two lids with a gap between them: the ram has to lie on top, because its motor always hangs down from it
  for (const s of sides) m.part(s > 0 ? 'lid_l' : 'lid_r', 'frame', 'al6061', union(slab(-226, s * 31, T, s > 0 ? -22 : 154, s * (F + 5), T + 4), slab(-154, s * (F - 5), T - 16, -22, s * F, T + 2)), { to: s > 0 ? 'side_l' : 'side_r', n: 6 });
  // the arm turns on a shaft in two ears; the ram pulls the lever that stands up from it backwards
  const hx = 136, hz = 28, bx = -150, tx = 136, rz = 70;
  for (const s of sides) {
    const e = s > 0 ? '_l' : '_r';
    m.part(`ear${e}`, 'frame', 'al7075', union(slab(hx - 16, s * 30, low + 4, hx + 16, s * 40, hz + 14), slab(hx - 26, s * 30, low + 4, hx + 18, s * 56, low + 12)), { to: 'belly', n: 5 });
    m.part(`post${e}`, 'frame', 'al7075', union(slab(bx - 12, s * 21, low + 4, bx + 13, s * 30, rz + 12), slab(bx - 12, s * 21, low + 4, bx + 13, s * 50, low + 12)), { to: 'belly', n: 3 });
  }
  m.item('hinge', 'shaft-12-hard', [hx, 0, hz], { cut: 84, fix: { type: 'clamp', to: ['ear_l', 'ear_r'] } });
  m.item('base_pin', 'shaft-8-hard', [bx, 0, rz], { cut: 60, fix: { type: 'clamp', to: ['post_l', 'post_r'] } });
  m.link('arm', 'frame', [hx, 0, hz], 'y', [-78, 1]);
  const y0 = 21, y1 = 28;
  m.part('tongue', 'arm', 'al7075', union(...sides.map((s) => hull(disc('y', [hx, 0, hz], 11, s * y0, s * y1), disc('y', [tx, 0, rz], 9, s * y0, s * y1))), ...sides.map((s) => slab(hx, s * y0, hz - 9, 330, s * y1, hz + 9)), slab(222, -y1, hz - 9, 234, y1, hz + 9), slab(318, -92, hz - 20, 330, 92, hz + 9)));
  m.item('tip_pin', 'shaft-8-hard', [tx, 0, rz], { link: 'arm', cut: 58, fix: { type: 'clamp', to: ['tongue'] } });
  m.put('ram', 'ram-el-100', [(bx + tx) / 2, 0, rz], '+z', '+x', {});
  m.d.drives.lift = { type: 'ram', from: 'ram', to: 'arm', base: [bx, 0, rz], tip: [tx, 0, rz] };
  m.lay('pack', 'lipo-6s-2200', [84, -82, low + 4 + 17], '+y', '-x', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  m.lay('esc', 'escb-2x60', [-88, 80, low + 4 + 13], '+z', '-x', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.lay('esc_ram', 'escb-30', [-88, -70, low + 4 + 6.6], '+z', '+x', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.guts('lid_l', [-124, 78, T + 4], '+z', '+x', { ...LONG, brain: [-56, 0], board: [18, 24], reg: [18, -17], kill: [60, -20], xt: 'xt60' });
  m.lead('p_esc', 'board.out1', 'esc.in', 10).lead('p_esc_ram', 'board.out4', 'esc_ram.in', 14).lead('ph_ram', 'esc_ram.motor', 'ram.leads', 16);
  for (const t of tag) m.lead(`ph_${t}l`, 'esc.motor', `m_wheel_${t}l.leads`, 14).lead(`ph_${t}r`, 'esc.motor2', `m_wheel_${t}r.leads`, 14);
  m.signal('esc.signal').signal('esc.signal2').signal('esc_ram.signal');
  return m.done({ hands: { handR: { link: 'arm' } } });
}
