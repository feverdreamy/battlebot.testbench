// Six bodies more, drawn by whoever repaired the balance and before any of them had been run: what was repaired for the twenty-four has to hold for them too.
// What each was expected to do stands in test/fair/unseen.json.        node robots/bodies/make/write.mjs starfish barrow emu skater cricket sagbag
import { Body, bone, disc, hull, less, slab, union } from './kit.mjs';
import { below, deckOver, rollHip, turnHip, wall } from './limbs.mjs';

const sides = [1, -1], side = (s) => (n) => `${n}_${s > 0 ? 'l' : 'r'}`, wayY = (s) => (s > 0 ? '+y' : '-y');
const LONG = { brain: [-62, 0], board: [14, 24], reg: [14, -18], kill: [14, -44] };

/** Five legs a fifth of a turn apart: no front, no back, and an odd number to walk with. */
export function starfish() {
  const m = new Body('Starfish', 'Five legs of three quick joints, 72 degrees apart round a disc. Three stand while two walk.', { paint: 4 });
  const R = 116, zt = 306, h = 212, spots = [0, 72, 144, 216, 288].map((a, k) => [a, 'abcde'[k]]);
  m.part('seat', 'frame', 'al7075', less(disc('z', [0, 0], 162, zt, zt + 6), ...spots.map(([a]) => disc('z', [122 * Math.cos(((a + 36) * Math.PI) / 180), 122 * Math.sin(((a + 36) * Math.PI) / 180)], 20, zt - 9, zt + 20))));
  for (const [yaw, tag] of spots) {
    const a = (yaw * Math.PI) / 180;
    m.within([R * Math.cos(a), R * Math.sin(a), 0], yaw, tag, () => {
      m.joint('turn', 'frame', 'joint-25', [0, 0, zt], '-z', 50, [-40, 40], { held: 'seat', plug: '+x' });
      m.part('coxa', 'turn', 'al7075', union(slab(-24, -29, zt - 57, 40, 26, zt - 50), slab(-24, -29, h - 34, 40, -22, zt - 50)));
      m.joint('lift', 'turn', 'joint-25', [8, 0, h - 8], '+y', 28, [-60, 60], { held: 'coxa', plug: '+x' });
      m.part('thigh', 'lift', 'al7075', bone([8, h - 8], [130, 226], 34, 35, 28, 34, 1));
      m.joint('knee', 'lift', 'joint-25', [130, 0, 226], '-y', 22, [-70, 60], { held: 'thigh', plug: '+x' });
      m.part('shin', 'knee', 'al7075', union(bone([130, 226], [172, 34], 31, 14, -22, -28, 2), slab(154, -28, 18, 190, 16, 24)));
      m.part('pad', 'knee', 'rubber', disc('z', [172, -6], 21, 0, 18), { to: 'shin', size: 'M4', n: 3 });
    });
  }
  m.put('pack', 'lipo-12s-2200', [0, 0, zt - 51.7], '-z', '+x', { fix: { type: 'glue', to: ['seat'] } });
  m.guts('seat', [42, 2, zt + 6], '+z', '+x', LONG);
  spots.forEach(([, t], k) => m.feed(`board.out${k + 1}`, [`turn_${t}`, `lift_${t}`, `knee_${t}`], 14));
  return m.done({ feet: Object.fromEntries(['footL', 'footR', 'foot3', 'foot4', 'foot5'].map((n, k) => [n, `knee_${'becda'[k]}`])) });
}

/** Two driven wheels in front, a ball under its tail, and a hammer on a mast. */
export function barrow() {
  const m = new Body('Barrow', 'A cart on two driven wheels with a steel ball under its tail, and an arm of two joints that swings a hammer from a mast.', { paint: 6 });
  const F = 122, zc = 62.5, T = 121, X = 80;
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', slab(-216, s * F, 34, 160, s * (F + 5), 115));
    m.wheel(s > 0 ? 'wheel_l' : 'wheel_r', 'wheel-solid-125', 'gm-bl-42-1100', [X, s * 149, zc], wayY(s), { held: p, plug: '+z' });
  }
  m.part('belly', 'frame', 'al6061', union(slab(-216, -F, 34, 160, F, 40), ...sides.map((s) => slab(-206, s * (F - 5), 38, 46, s * F, 54))), { to: ['side_l', 'side_r'], n: 12 });
  m.part('deck', 'frame', 'al7075', union(slab(-216, -(F + 5), 115, 160, F + 5, T), ...sides.map((s) => slab(-212, s * (F - 5), 97, 156, s * F, 117))), { to: ['side_l', 'side_r'], n: 12 });
  m.item('ball', 'caster-25', [-186, 0, 12.7], { fix: { type: 'bolts', n: 4, size: 'M3', to: ['shoe'] } });
  m.part('shoe', 'frame', 'al6061', slab(-210, -24, 26.2, -162, 24, 34), { to: 'belly', n: 4, size: 'M4' });
  m.put('pack', 'lipo-12s-5000', [-86, 0, 40 + 24.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const s of sides) m.lay(s > 0 ? 'esc_l' : 'esc_r', 'esc-foc-50-12s', [134, s * 56, 40 + 8.6], '+z', s > 0 ? '+y' : '-y', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.guts('deck', [-88, 2, T], '+z', '+x', LONG);
  const x = 70, Z = T + 190;
  m.part('mast', 'frame', 'al7075', union(slab(x - 42, -36, T, x + 42, -29, Z + 34), slab(x - 42, -74, T, x + 42, -29, T + 8), slab(x - 42, -66, T + 4, x - 35, -30, Z - 20)), { to: 'deck', n: 8 });
  m.joint('boom', 'frame', 'joint-50', [x, 0, Z], '+y', 35, [-120, 100], { held: 'mast', plug: '+z' });
  m.part('beam', 'boom', 'al7075', bone([x, Z], [x + 40, Z + 190], 38, 30, 35, 41, 2));
  m.joint('nod', 'boom', 'joint-25', [x + 40, 0, Z + 190], '-y', 15, [-140, 100], { held: 'beam', plug: '+z' });
  m.part('haft', 'nod', 'al7075', bone([x + 40, Z + 190], [x + 180, Z + 160], 28, 20, -15, -21, 1));
  m.part('head', 'nod', 's7', slab(x + 160, -15, Z + 118, x + 200, 25, Z + 190, 6), { to: 'haft', n: 4 });
  m.feed('board.out1', ['boom', 'nod'], 14).drive('esc_l', 'm_wheel_l', 'board.out2', 12).drive('esc_r', 'm_wheel_r', 'board.out5', 12);
  return m.done({ hands: { handR: { link: 'nod' } } });
}

/** A bird without wings: legs whose knees point back, and a neck with a beak. */
export function emu() {
  const m = new Body('Emu', 'Two legs with knees that point back, no arms at all, and a long neck of two joints with a beak of tool steel.', { paint: 3 });
  const use = { turn: 'joint-25', roll: 'joint-50', pitch: 'joint-50', knee: 'joint-50', ankle: 'joint-25', foot: 'joint-9' }, H = 420, Y = 84, D = deckOver(use, H, 7), T = D + 7;
  m.part('deck', 'frame', 'al7075', slab(-78, -132, D, 76, 132, T));
  for (const s of sides) {
    const id = side(s), hip = turnHip(m, s, id, { held: 'deck', hip: [0, H], Y: s * Y, use, t: 7, dir: -1, plugs: { turn: '-x', pitch: '-x' } });
    below(m, s, id, { hip: [0, H], knee: [-90, 262], ankle: [0, 84], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, sole: [-72, 128, 44, 46], knees: [-60, 60], ankles: [-50, 50], holes: 1, plugs: { knee: '-x', ankle: '+z' } });
  }
  m.part('wall', 'frame', 'al6061', union(slab(-78, -112, T, -72, 112, T + 122), slab(-74, -112, T, -46, 112, T + 6)), { to: 'deck', n: 8 });
  m.put('pack', 'lipo-12s-2200', [-72 + 17.2, 0, T + 6 + 53], '+z', '+x', { fix: { type: 'strap', n: 4, to: ['wall'] } });
  m.guts('wall', [-78, 40, T + 64], '-x', '-y', LONG);
  const x = 26, Z = T + 62, nx = x + 70, nz = Z + 176;
  m.part('mast', 'frame', 'al7075', union(slab(x - 40, -39, T, x + 40, -32, Z + 34), slab(x - 40, -74, T, x + 40, -32, T + 7)), { to: 'deck', n: 6 });
  m.joint('neck', 'frame', 'joint-50', [x, 0, Z], '+y', 32, [-70, 80], { held: 'mast', plug: '+z' });
  m.part('throat', 'neck', 'al7075', bone([x, Z], [nx, nz], 38, 30, 32, 38, 2));
  m.joint('nod', 'neck', 'joint-25', [nx, 0, nz], '-y', 18, [-100, 100], { held: 'throat', plug: '-x' });
  m.part('beak', 'nod', 's7', union(bone([nx, nz], [nx + 86, nz - 26], 26, 18, -18, -26, 0), slab(nx + 70, -26, nz - 70, nx + 94, 10, nz - 8, 5)));
  m.feed('board.out1', ['neck', 'nod'], 14);
  for (const s of sides) m.feed(`board.out${s > 0 ? 2 : 5}`, ['turn', 'spread', 'hip', 'knee', 'ankle', 'foot'].map(side(s)), 12);
  return m.done({ hands: { handR: { link: 'nod' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** Two legs that end in driven wheels: it balances on two rubber tyres, bends its knees and carries an arm. */
export function skater() {
  const m = new Body('Skater', 'Two legs of two joints with a driven wheel at the end of each. It balances on two tyres, crouches, and hits with one arm on its roof.', { paint: 2 });
  const H = 310, low = H - 48, top = H + 62, S = 118, r = 62.5;
  for (const s of sides) m.part(s > 0 ? 'side_l' : 'side_r', 'frame', 'al7075', slab(-118, s * S, low, 112, s * (S + 7), top));
  m.part('floor', 'frame', 'al6061', union(slab(-112, -S, low, 112, S, low + 6), ...sides.flatMap((s) => [[-108, -62], [62, 108]].map(([a, b]) => slab(a, s * (S - 5), low + 4, b, s * S, low + 22)))), { to: ['side_l', 'side_r'], n: 10 });
  m.part('roof', 'frame', 'al7075', union(slab(-112, -S, top - 7, 112, S, top), ...sides.map((s) => slab(-108, s * (S - 5), top - 24, 108, s * S, top - 5))), { to: ['side_l', 'side_r'], n: 10 });
  m.part('back', 'frame', 'g10', slab(-118, -S, low, -112, S, top), { fix: { type: 'bolts', n: 6, size: 'M4', to: ['floor', 'roof'] } });
  for (const s of sides) {
    const id = side(s), y = (v) => s * v, knee = [-80, 200], Y = 147;
    m.joint(id('hip'), 'frame', 'joint-25', [0, 0, H], wayY(s), 175, [-60, 45], { held: s > 0 ? 'side_l' : 'side_r', plug: '+z' });
    m.part(id('thigh'), id('hip'), 'al7075', bone([0, H], knee, 34, 35, y(175), y(181), 1));
    m.joint(id('knee'), id('hip'), 'joint-25', [knee[0], y(Y), knee[1]], wayY(-s), 22, [-60, 40], { held: id('thigh'), plug: '-x' });
    m.part(id('shin'), id('knee'), 'al7075', bone(knee, [0, r], 30, 30, y(119), y(125), 1));
    m.wheel(id('wheel'), 'wheel-solid-125', 'gm-bl-42-1100', [0, y(146), r], wayY(s), { held: id('shin'), on: id('knee'), plug: '+z' });
    m.lay(id('esc'), 'esc-foc-50-12s', [s * 86, 0, low + 6 + 8.6], '+z', '+y', { fix: { type: 'rubber', n: 4, to: ['floor'] } });
  }
  m.put('pack', 'lipo-12s-2200', [-7, 0, low + 6 + 17.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['floor'] } });
  m.guts('back', [-118, 40, H + 7], '-x', '-y', LONG);
  const Z = top + 60;
  m.part('mast', 'frame', 'al7075', union(slab(-34, -36, top, 40, -29, Z + 36), slab(-34, -66, top, 40, -29, top + 7)), { to: 'roof', n: 6 });
  m.joint('shoulder', 'frame', 'joint-50', [0, 0, Z], '+y', 35, [-150, 150], { held: 'mast', plug: '+z' });
  m.part('upper', 'shoulder', 'al7075', bone([0, Z], [-20, Z + 150], 38, 30, 35, 41, 1));
  m.joint('elbow', 'shoulder', 'joint-25', [-20, 0, Z + 150], '-y', 15, [-150, 150], { held: 'upper', plug: '+z' });
  m.part('fore', 'elbow', 'al7075', bone([-20, Z + 150], [120, Z + 160], 30, 22, -15, -21, 1));
  m.part('knob', 'elbow', 's7', slab(98, -15, Z + 134, 138, 25, Z + 186, 6), { to: 'fore', n: 4 });
  m.feed('board.out1', ['shoulder', 'elbow'], 14).feed('board.out3', ['hip_l', 'knee_l'], 14).feed('board.out4', ['hip_r', 'knee_r'], 14);
  m.drive('esc_l', 'm_wheel_l', 'board.out2', 12).drive('esc_r', 'm_wheel_r', 'board.out5', 12);
  return m.done({ hands: { handR: { link: 'elbow' } } });
}

/** What somebody builds first who has eight big servos: four legs of two joints. */
export function cricket() {
  const m = new Body('Cricket', 'Four legs of two square servos each, one to swing it and one to lift it. No knees: the foot goes round on an arc.', { paint: 0 });
  const Z = 236, h = 118, spots = [[112, 108, 45, 'fl'], [-112, 108, 135, 'rl'], [112, -108, -45, 'fr'], [-112, -108, -135, 'rr']];
  const outline = (z0, z1) => hull(...spots.map(([x, y]) => disc('z', [x, y], 42, z0, z1)));
  m.part('top', 'frame', 'al6061', less(outline(Z, Z + 5), disc('z', [0, 0], 30, Z - 5, Z + 10)));
  m.part('under', 'frame', 'al6061', less(outline(Z - 79, Z - 75), ...spots.map(([x, y]) => disc('z', [x, y], 19, Z - 90, Z - 60)), `box(120, 120, 30).move(0, 0, ${Z - 76})`));
  for (const [x, y, yaw, tag] of spots) {
    m.within([x, y, 0], yaw, tag, () => {
      m.block('turn', 'frame', [0, 0, Z], '-z', 80, [-38, 38], { held: ['top', 'under'], body: '-x' });
      m.part('coxa', 'turn', 'al7075', union(slab(-26, -43, Z - 86, 60, 32, Z - 80), slab(-46, -43, h - 28, 48, -37, Z - 80)));
      m.block('lift', 'turn', [25, 0, h], '+y', 43, [-60, 50], { held: 'coxa', body: '-x' });
      m.part('leg', 'lift', 'al7075', union(bone([25, h], [180, h + 12], 24, 22, 43, 49, 2), bone([180, h + 12], [214, 30], 22, 14, 43, 49, 1), slab(196, 14, 16, 232, 49, 22)));
      m.part('pad', 'lift', 'rubber', slab(194, 12, 0, 234, 51, 16, 5), { to: 'leg', size: 'M4', n: 3 });
    });
  }
  m.put('pack', 'lipo-12s-5000', [-92, -8, Z + 5 + 24.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['top'] } });
  m.guts('top', [52, 42, Z + 5], '+z', '+y', LONG);
  spots.forEach(([, , , tag], k) => m.feed(`board.out${k + 1}`, ['turn', 'lift'].map((n) => `${n}_${tag}`), 16));
  return m.done({ feet: { footL: 'lift_fl', footR: 'lift_fr', foot3: 'lift_rl', foot4: 'lift_rr' } });
}

/** Four long bent legs on the smallest joints there are, and a belly of solid steel. */
export function sagbag() {
  const m = new Body('Sagbag', 'Four long legs, bent far out, on the smallest joints there are, and a belly and a back of solid steel because steel is strong.', { paint: 1 });
  const use = { roll: 'joint-9', pitch: 'joint-9', knee: 'joint-9' }, H = 290, X = 240, Y = 62, w = wall(use, X);
  for (const f of sides) {
    m.part(f > 0 ? 'front' : 'rear', 'frame', 'steel-4130', less(slab(f * w, -108, H - 48, f * (w - 6), 108, H + 48), disc('x', [0, 0, H], 14, f * w + 9, f * w - 15)));
    for (const s of sides) {
      const id = (n) => `${n}_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`;
      const hip = rollHip(m, s, id, { held: f > 0 ? 'front' : 'rear', hip: [f * X, H], Y: s * Y, use, dir: f, swing: [-70, 70], spread: 35 });
      below(m, s, id, { hip: [f * X, H], knee: [f * (X + 150), 165], ankle: [f * (X + 10), 16], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, holes: 1, shinHoles: 1, knees: [-55, 55], metal: 'al7075' });
    }
  }
  m.part('belly', 'frame', 'steel-4130', union(slab(-(w - 6), -52, H - 48, w - 6, 52, H - 8)), { to: ['front', 'rear'], n: 6, size: 'M8' });
  m.part('back', 'frame', 'steel-4130', union(slab(-(w - 6), -62, H + 36, w - 6, 62, H + 48)), { to: ['front', 'rear'], n: 6, size: 'M6' });
  m.put('pack', 'lipo-12s-2200', [-8, 0, H - 8 + 17.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  m.guts('back', [42, 2, H + 48], '+z', '+x', LONG);
  ['fl', 'fr', 'rl', 'rr'].forEach((c, k) => m.feed(`board.out${[1, 4, 2, 5][k]}`, ['spread', 'hip', 'knee'].map((n) => `${n}_${c}`), 14));
  return m.done({ feet: { footL: 'knee_fl', footR: 'knee_fr', foot3: 'knee_rl', foot4: 'knee_rr' } });
}
