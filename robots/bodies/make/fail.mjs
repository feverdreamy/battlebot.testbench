// Eight bodies that must fail, each for one reason of its own. Everything else about them is meant to be as sound as in the others.
import { Body, J, bone, disc, hull, less, rod, slab, union } from './kit.mjs';
import { arm, below, deckOver, fist, rollHip, turnHip, wall } from './limbs.mjs';
import { bandSide } from './good.mjs';

const sides = [1, -1], side = (s) => (n) => `${n}_${s > 0 ? 'l' : 'r'}`, wayY = (s) => (s > 0 ? '+y' : '-y');
const LONG = { brain: [-62, 0], board: [14, 24], reg: [14, -18], kill: [14, -44] };

/** 17. Knees too weak. */
export function kneeler() {
  const m = new Body('Kneeler', 'A guard behind two shields, on legs that stay bent so that it can spring. Strong hips, light knees to keep the shins quick.', { paint: 6 });
  const use = { turn: 'joint-25', roll: 'joint-50', pitch: 'joint-50', knee: 'joint-9', ankle: 'joint-25', foot: 'joint-9' }, H = 400, Y = 86, D = deckOver(use, H, 7);
  m.part('deck', 'frame', 'al7075', slab(-74, -134, D, 62, 134, D + 8));
  for (const s of sides) {
    const id = side(s), hip = turnHip(m, s, id, { held: 'deck', hip: [0, H], Y: s * Y, use, t: 7 });
    below(m, s, id, { hip: [0, H], knee: [130, 274], ankle: [-10, 84], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 7, sole: [-128, 104, 46, 46], knees: [-15, 50], ankles: [-40, 40], holes: 1, footOut: 'back', plugs: { knee: '+x', ankle: '+z' } });
  }
  const B = D + 8, top = B + 170;
  m.part('box', 'frame', 'steel-s355', union(less(slab(-60, -96, B, 56, 96, top, 4), slab(-56, -92, B + 5, 52, 92, top + 20, 0)), slab(-58, -94, top - 5, -39, 94, top), slab(35, -94, top - 5, 54, 94, top)), { to: 'deck', n: 10 });
  m.part('hatch', 'frame', 'al6061', slab(-60, -96, top, 56, 96, top + 5), { fix: { type: 'bolts', n: 6, size: 'M4', to: ['box'] } });
  m.put('pack', 'lipo-12s-5000', [-2, -8, B + 5 + 24.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['box'] } });
  m.guts('box', [-60, 42, B + 100], '-x', '-y', LONG);
  const shield = (mm, link, { s, id, x, Y, z, ze, yf, t, r, y }) => {
    mm.part(id('fore'), link, 'al7075', union(bone([x, ze], [x, z], r, 0.8 * r, y(yf), y(yf + t), 1), slab(x + 20, y(Y - 30), z - 30, x + 46, y(yf + t), z - 22), slab(x, y(yf), z - 30, x + 46, y(yf + t), z + 24), slab(x + 40, y(Y - 30), z - 34, x + 46, y(yf + t), z + 44)));
    mm.part(id('shield'), link, 'uhmw', slab(x + 46, y(Y - 30), z - 160, x + 58, y(Y + 122), z + 44, 4), { to: id('fore'), n: 8 });
  };
  for (const s of sides) arm(m, s, side(s), { on: 'frame', held: 'box', x: 0, z: top - 50, y0: 96, use: { pitch: 'joint-25', roll: 'joint-9', elbow: 'joint-9' }, upper: 110, fore: 80, end: shield });
  for (const s of sides) {
    const id = side(s), k = s > 0 ? [1, 3] : [4, 6];
    m.feed(`board.out${k[0]}`, ['turn', 'spread', 'hip', 'knee', 'ankle', 'foot'].map(id), 12);
    m.feed(`board.out${k[1]}`, ['swing', 'lift', 'elbow'].map(id), 14);
  }
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** 18. Feet too small and the weight too high above them. */
export function stilts() {
  const m = new Body('Stilts', 'Long light legs for reach: its fists come down from above the other one\'s head. The battery sits high, where nobody gets at it.', { paint: 5 });
  const use = { roll: 'joint-25', pitch: 'joint-25', knee: 'joint-25', ankle: 'joint-9' }, H = 800, Y = 58, w = wall(use, 0), top = H + 330;
  m.part('back', 'frame', 'al7075', less(slab(w - 7, -100, H - 50, w, 100, top), ...[90, 190].map((z) => disc('x', [0, 0, H + z], 34, w - 20, w + 20))));
  m.part('shoulders', 'frame', 'al7075', union(slab(w, -100, top - 8, 40, 100, top), slab(w, -92, top - 28, w + 6, 92, top - 6), ...sides.map((s) => slab(w, s * 94, top - 96, 40, s * 100, top))), { to: 'back', n: 8 });
  for (const s of sides) {
    const id = side(s), hip = rollHip(m, s, id, { held: 'back', hip: [0, H], Y: s * Y, use, spread: 30, plugs: { roll: s > 0 ? '+y' : '-y', pitch: '+x' } });
    below(m, s, id, { hip: [0, H], knee: [12, 432], ankle: [0, 58], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 7, sole: [-22, 26, 16, 29], knees: [-8, 120], ankles: [-45, 45], holes: 3, shinHoles: 4, plugs: { knee: '+z', ankle: '+z' } });
  }
  m.part('rack', 'frame', 'al6061', union(slab(w, -80, top - 120, 20, 80, top - 114), slab(w, -80, top - 120, w + 6, 80, top - 90)), { to: 'back', n: 4 });
  m.put('pack', 'lipo-12s-5000', [w + 56, -8, top - 114 + 24.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['rack'] } });
  m.guts('back', [w - 7, 2, H + 236], '-x', '+z', LONG);
  for (const s of sides) arm(m, s, side(s), { on: 'frame', held: 'shoulders', x: -20, z: top - 46, y0: 100, use: { pitch: 'joint-25', roll: 'joint-9', elbow: 'joint-9' }, upper: 170, fore: 180, end: fist('steel-4130', 40, 46), holes: 2 });
  for (const s of sides) {
    const id = side(s), k = s > 0 ? [1, 3] : [4, 6];
    m.feed(`board.out${k[0]}`, ['spread', 'hip', 'knee', 'ankle'].map(id), 14);
    m.feed(`board.out${k[1]}`, ['swing', 'lift', 'elbow'].map(id), 14);
  }
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r' } }, feet: { footL: 'ankle_l', footR: 'ankle_r' } });
}

/** 19. A battery that cannot give the current. */
export function parched() {
  const m = new Body('Parched', 'An ox on four strong legs, eight drives of 200 Nm, plates on its flanks and an anvil for a head. To save weight for them the battery is one row of small cells.', { paint: 0 });
  const use = { roll: 'joint-120', pitch: 'joint-200', knee: 'joint-200' }, H = 400, X = 330, Y = 104, t = 9, w = wall(use, X, t);
  m.d.parts.cells = { make: 'battery', cell: 'cell-lipo-450', s: 12, p: 1 };
  for (const f of sides) {
    m.part(f > 0 ? 'front' : 'rear', 'frame', 'al7075', less(slab(f * w, -160, H - 56, f * (w - 9), 160, H + 60), disc('x', [0, 0, H], 24, f * w + 9, f * w - 18)));
    for (const s of sides) {
      const id = (n) => `${n}_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`, hip = rollHip(m, s, id, { held: f > 0 ? 'front' : 'rear', hip: [f * X, H], Y: s * Y, use, t, dir: f, swing: [-60, 60], spread: 35, plugs: { roll: s > 0 ? '+y' : '-y' } });
      below(m, s, id, { hip: [f * X, H], knee: [f * (X + 122), 262], ankle: [f * (X + 20), 16], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t, knees: [-45, 50], holes: 1, shinHoles: 1, pad: [50, 44], plugs: { knee: '-x' } });
    }
  }
  m.part('belly', 'frame', 'ar500', union(slab(-(w - 9), -100, H - 56, w - 9, 100, H - 48), ...sides.map((f) => slab(f * (w - 17), -100, H - 50, f * (w - 9), 100, H - 28))), { to: ['front', 'rear'], n: 8, size: 'M6' });
  m.part('back', 'frame', 'ar500', union(slab(-(w - 9), -100, H + 52, w - 9, 100, H + 60), ...sides.map((f) => slab(f * (w - 17), -100, H + 32, f * (w - 9), 100, H + 54))), { to: ['front', 'rear'], n: 8, size: 'M6' });
  for (const s of sides) m.part(s > 0 ? 'flank_l' : 'flank_r', 'frame', 'ar500', union(slab(-(w - 9), s * 152, H - 50, w - 9, s * 160, H + 54), ...sides.map((f) => slab(f * (w - 17), s * 126, H - 50, f * (w - 9), s * 154, H + 54))), { to: ['front', 'rear'], n: 6, size: 'M8' });
  m.part('anvil', 'frame', 's7', union(slab(w, -50, H + 8, w + 14, 50, H + 60), slab(w, -34, H + 60, w + 170, 34, H + 104, 8), slab(w - 40, -34, H + 60, w + 20, 34, H + 74)), { fix: { type: 'bolts', n: 8, size: 'M8', to: ['front', 'back'] } });
  m.lay('pack', 'cells', [-60, 0, H - 48 + 27.3], '+z', '+x', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  m.guts('back', [0, 2, H + 60], '+z', '+x', LONG);
  ['fl', 'fr', 'rl', 'rr'].forEach((c, k) => m.feed(`board.out${[1, 4, 2, 5][k]}`, ['spread', 'hip', 'knee'].map((n) => `${n}_${c}`), 10));
  return m.done({ feet: { footL: 'knee_fl', footR: 'knee_fr', foot3: 'knee_rl', foot4: 'knee_rr' } });
}

/** 20. No joint that moves anything sideways. */
export function tinsoldier() {
  const m = new Body('Tin Soldier', 'Fewer joints, fewer things to break: hips, knees and ankles that swing forwards and back, and two arms that do the same.', { paint: 0 });
  const H = 450, Y = 62, use = { knee: 'joint-25', ankle: 'joint-25' }, top = H + 262;
  for (const s of sides) m.part(s > 0 ? 'wall_l' : 'wall_r', 'frame', 'al7075', less(slab(-46, s * 34, H - 46, 46, s * 40, top), disc('y', [0, 0, H + 86], 26, s * 20, s * 60)));
  m.part('sole_plate', 'frame', 'al6061', union(slab(-46, -34, H - 46, 46, 34, H - 38), ...sides.map((s) => slab(-46, s * 28, H - 40, 46, s * 34, H - 20))), { to: ['wall_l', 'wall_r'], n: 6 });
  m.part('crown', 'frame', 'al6061', union(slab(-46, -34, top - 8, 46, 34, top), ...sides.map((s) => slab(-46, s * 28, top - 26, 46, s * 34, top - 6))), { to: ['wall_l', 'wall_r'], n: 6 });
  m.part('chine', 'frame', 'al6061', union(slab(-52, -70, H + 60, -46, 70, top), ...sides.map((s) => slab(-48, s * 28, H + 60, -28, s * 34, top - 28))), { to: ['wall_l', 'wall_r'], n: 8 });
  for (const s of sides) {
    const id = side(s), y = (v) => s * v;
    m.joint(id('hip'), 'frame', 'joint-25', [0, 0, H], wayY(s), 90, [-100, 45], { held: s > 0 ? 'wall_l' : 'wall_r', plug: '+z' });
    below(m, s, id, { hip: [0, H], knee: [14, 262], ankle: [0, 78], Y: s * Y, yo: 28, r0: 34, use, t: 6, sole: [-76, 128, 38, 40], knees: [-8, 120], ankles: [-50, 45], holes: 2, plugs: { knee: '+z', ankle: '+z' } });
    const Zs = top - 46;
    m.joint(id('swing'), 'frame', 'joint-9', [0, 0, Zs], wayY(s), 84, [-170, 60], { held: s > 0 ? 'wall_l' : 'wall_r', plug: '+z' });
    m.part(id('upper'), id('swing'), 'al7075', bone([0, Zs], [0, Zs - 120], 28, 28, y(84), y(89), 1));
    m.joint(id('elbow'), id('swing'), 'joint-9', [0, 0, Zs - 120], wayY(s), 133, [-135, 5], { held: id('upper'), plug: '-x' });
    m.part(id('fore'), id('elbow'), 'al7075', bone([0, Zs - 120], [0, Zs - 240], 26, 20, y(133), y(138), 1));
    m.part(id('fist'), id('elbow'), 'al7075', slab(-22, y(96), Zs - 272, 22, y(133), Zs - 226, 6), { to: id('fore'), n: 4 });
  }
  m.put('pack', 'lipo-12s-2200', [0, 0, H - 38 + 51.7], '+z', '+y', { fix: { type: 'strap', n: 4, to: ['sole_plate'] } });
  m.guts('chine', [-52, 2, H + 166], '-x', '+z', LONG);
  for (const s of sides) m.feed(`board.out${s > 0 ? 1 : 4}`, ['hip', 'knee', 'ankle'].map(side(s)), 14).feed(`board.out${s > 0 ? 3 : 6}`, ['swing', 'elbow'].map(side(s)), 16);
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r' } }, feet: { footL: 'ankle_l', footR: 'ankle_r' } });
}

/** 21. One leg runs into the other. */
export function pigeon() {
  const m = new Body('Pigeon', 'A wrestler on two legs with a steel shield on each shin, as wide as both legs together, so that nobody gets a blade or a leg between its own.', { paint: 7 });
  const use = { roll: 'joint-50', pitch: 'joint-25', knee: 'joint-50', ankle: 'joint-25', foot: 'joint-9' }, H = 430, Y = 84, w = wall(use, 0), top = H + 230;
  m.part('back', 'frame', 'al7075', slab(w - 7, -138, H - 52, w, 138, H + 53));
  m.part('saddle', 'frame', 'al7075', union(slab(w - 7, -100, H + 53, 62, 100, H + 60), slab(w - 7, -100, H + 53, w, 100, top), slab(w, -30, H - 44, w + 7, 30, H + 60)), { to: 'back', n: 8 });
  m.part('barrel', 'frame', 'petg', less(hull(slab(w, -76, H + 60, 62, 76, H + 120, 10), slab(w, -60, H + 120, 46, 60, top, 10)), slab(w + 16, -44, H + 50, 40, 44, H + 200)), { infill: 0.2, fix: { type: 'bolts', n: 8, size: 'M5', to: ['saddle'] } });
  for (const s of sides) {
    const id = side(s), hip = rollHip(m, s, id, { held: 'back', hip: [0, H], Y: s * Y, use, spread: 40, plugs: { roll: s > 0 ? '+y' : '-y', pitch: '+x' } });
    below(m, s, id, { hip: [0, H], knee: [40, 266], ankle: [0, 84], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, sole: [-72, 124, 44, 46], knees: [-25, 100], ankles: [-50, 45], holes: 1, plugs: { knee: '+x', ankle: '+z' } });
  }
  // A steel shield across both shins on each leg, the left one above, the right one below it: each reaches in front of the other leg
  m.part('shield_l', 'knee_l', 'steel-4130', union(slab(26, 48, 180, 78, 54, 210), slab(72, -118, 176, 78, 118, 214, 1)), { to: 'shin_l', n: 4 });
  m.part('shield_r', 'knee_r', 'steel-4130', union(slab(18, -54, 134, 70, -48, 164), slab(64, -118, 130, 70, 118, 168, 1)), { to: 'shin_r', n: 4 });
  m.put('pack', 'lipo-12s-2200', [w + 38, 0, H + 60 + 51.7], '+z', '+x', { fix: { type: 'strap', n: 4, to: ['saddle'] } });
  m.guts('saddle', [w - 7, 2, H + 178], '-x', '+z', { ...LONG, brain: [-52, 0], board: [22, 24], reg: [22, -18], kill: [22, -44] });
  const Zs = top - 52;
  m.part('boss', 'frame', 'al7075', union(slab(w - 14, -106, Zs - 40, 30, -100, top + 7), slab(w - 14, -106, Zs - 40, w - 7, -60, top + 7), slab(w - 14, -106, top, 30, 40, top + 7)), { fix: { type: 'bolts', n: 6, size: 'M5', to: ['barrel', 'saddle'] } });
  m.joint('swing', 'frame', 'joint-25', [-6, 0, Zs], '-y', 156, [-150, 60], { held: 'boss', plug: '+z' });
  m.part('upper', 'swing', 'al7075', bone([-6, Zs], [30, Zs - 130], 34, 30, -156, -162, 1));
  m.joint('elbow', 'swing', 'joint-9', [30, 0, Zs - 130], '-y', 206, [-110, 40], { held: 'upper', plug: '-x' });
  m.part('club', 'elbow', 's7', union(bone([30, Zs - 130], [150, Zs - 170], 24, 12, -206, -212, 0), slab(136, -212, Zs - 194, 176, -176, Zs - 150, 6)));
  for (const s of sides) m.feed(`board.out${s > 0 ? 1 : 4}`, ['spread', 'hip', 'knee', 'ankle', 'foot'].map(side(s)), 12);
  m.feed('board.out6', ['swing', 'elbow'], 16);
  return m.done({ hands: { handR: { link: 'elbow' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** 22. Leads too short for the swing. */
export function scorpion() {
  const m = new Body('Scorpion', 'Four wheels and a tail of three joints curled over its back. The leads in the tail were cut to length as it lay there, tight and tidy.', { paint: 1 });
  const F = 118, zc = 50, low = 21, T = 104;
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', slab(-200, s * F, low, 200, s * (F + 5), T - 6));
    for (const f of sides) m.wheel(`wheel_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`, 'wheel-solid-100', 'gm-bl-42-1100', [f * 150, s * 145, zc], wayY(s), { held: p, plug: '+z' });
  }
  m.part('belly', 'frame', 'al6061', union(slab(-200, -F, low, 200, F, low + 6), ...sides.map((s) => slab(-124, s * (F - 5), low + 4, 124, s * F, low + 21))), { to: ['side_l', 'side_r'], n: 12 });
  m.part('deck', 'frame', 'al7075', union(slab(-200, -(F + 5), T - 6, 200, F + 5, T), ...sides.map((s) => slab(-196, s * (F - 5), T - 24, 196, s * F, T - 4))), { to: ['side_l', 'side_r'], n: 12 });
  m.put('pack', 'lipo-12s-2200', [0, -8, low + 6 + 17.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const f of sides) for (const s of sides) m.lay(`esc_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`, 'esc-foc-50-12s', [f * 86, s * 56, low + 6 + 8.6], '+z', s > 0 ? '+y' : '-y', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.guts('deck', [122, 2, T], '+z', '+x', LONG);
  const A = [-130, T + 60], B = [-180, 372], C = [-40, 500], tight = { slack: 0 };
  m.part('mast', 'frame', 'al7075', union(slab(A[0] - 40, -36, T, A[0] + 40, -29, A[1] + 34), slab(A[0] - 40, -70, T, A[0] + 40, -29, T + 7)), { to: 'deck', n: 6 });
  m.joint('tail', 'frame', 'joint-50', [A[0], 0, A[1]], '+y', 35, [-15, 115], { held: 'mast', plug: '-x' });
  m.part('lower', 'tail', 'al7075', bone(A, B, 38, 32, 35, 42, 2));
  m.joint('bend', 'tail', 'joint-25', [B[0], 0, B[1]], '-y', 15, [-60, 100], { held: 'lower', plug: '-x' });
  m.part('middle', 'bend', 'al7075', bone(B, C, 30, 26, -15, -21, 2));
  m.joint('sting', 'bend', 'joint-9', [C[0], 0, C[1]], '+y', 29, [-60, 100], { held: 'middle', plug: '+z' });
  m.part('spike', 'sting', 's7', union(bone(C, [116, 470], 22, 12, 29, 36, 0), hull(slab(102, 22, 456, 130, 43, 484), slab(112, 30, 410, 118, 35, 416))));
  m.feed('board.out1', ['tail', 'bend', 'sting'], 12, { tail: tight, bend: { ...tight, via: [[-206, 7, 268]] }, sting: tight });
  [['fl', 2], ['fr', 5], ['rl', 3], ['rr', 6]].forEach(([c, k]) => m.drive(`esc_${c}`, `m_wheel_${c}`, `board.out${k}`, 12));
  return m.done({ hands: { handR: { link: 'sting' } } });
}

/** 23. Tipped over by its own hammer. */
export function gavel() {
  const m = new Body('Gavel', 'Short bands, so that it turns on the spot in no time, and one long hammer of 200 Nm that comes down from a metre up.', { paint: 4 });
  const F = 120, zc = 67, xs = [-85.5, 0, 85.5], T = 126;
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', union(slab(-112, s * F, 30, 112, s * (F + 5), 120), disc('y', [xs[1], 0, zc - 30], 12, s * (F - 20), s * (F + 5)), disc('y', [xs[2], 0, zc], 17, s * (F - 20), s * (F + 5))));
    bandSide(m, s, { xs, F, zc, plate: p, band: 'track-rubber-40-720', small: true, tag: s > 0 ? 'l' : 'r' });
  }
  m.part('belly', 'frame', 'al6061', union(less(slab(-112, -F, 30, 112, F, 36), ...sides.map((s) => disc('y', [xs[1], 0, zc - 30], 13, s * (F - 21), s * (F + 1)))), ...sides.flatMap((s) => [slab(16, s * (F - 5), 34, 108, s * F, 49), slab(-60, s * (F - 5), 34, -16, s * F, 49)])), { to: ['side_l', 'side_r'], n: 8 });
  m.part('deck', 'frame', 'al7075', union(slab(-112, -(F + 5), 120, 112, F + 5, T), ...sides.map((s) => slab(-108, s * (F - 5), 102, 108, s * F, 122))), { to: ['side_l', 'side_r'], n: 10 });
  m.put('pack', 'lipo-12s-2200', [14, -8, 36 + 17.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const s of sides) m.lay(s > 0 ? 'esc_l' : 'esc_r', 'esc-foc-50-12s', [82, s * 49, 36 + 8.6], '+z', s > 0 ? '-y' : '+y', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.guts('deck', [-58, 42, T], '+z', '+y', LONG);
  const Z = T + 82, x = 38;
  m.part('mast', 'frame', 'al7075', union(slab(x - 32, -49, T, x + 60, -39, Z + 58), slab(x - 32, -90, T, x + 60, -39, T + 9)), { to: 'deck', n: 8, size: 'M6' });
  m.joint('hammer', 'frame', 'joint-200', [x, 0, Z], '+y', 45, [-10, 125], { held: 'mast', plug: '+x' });
  const tip = [-58, Z + 740];
  m.part('shaft', 'hammer', 'al7075', union(disc('y', [x, 0, Z], 46, 45, 55), rod([x, 62, Z], [tip[0], 62, tip[1]], 16), slab(x - 20, 45, Z - 10, x + 14, 78, Z + 60)));
  m.part('head', 'hammer', 's7', less(slab(tip[0] - 48, 30, tip[1] - 40, tip[0] + 48, 94, tip[1] + 32, 8), rod([x, 62, Z], [tip[0], 62, tip[1]], 16.1)), { fix: { type: 'bolts', n: 2, size: 'M8', grade: '12.9', to: ['shaft'] } });
  m.feed('board.out1', ['hammer'], 10).drive('esc_l', 'm_sprocket_l', 'board.out3', 12).drive('esc_r', 'm_sprocket_r', 'board.out6', 12);
  return m.done({ hands: { handR: { link: 'hammer' } } });
}

/** 24. A gear so slow that it has fallen before the leg gets there. */
export function patience() {
  const m = new Body('Patience', 'Three legs a third of a turn apart, like a stool. Its joints are brushed gearmotors through strain wave gears of 100 to 1: enormous strength, no play, and they hold without current.', { paint: 3 });
  const R = 100, h = 330, zt = 390, K = [92, 208], hole = 35.5;
  m.part('seat', 'frame', 'al7075', less(disc('z', [0, 0], 158, zt, zt + 7), ...[60, 180, 300].map((a) => disc('z', [112 * Math.cos((a * Math.PI) / 180), 112 * Math.sin((a * Math.PI) / 180)], 24, zt - 9, zt + 20))));
  // Motor behind, wave gear before it, both on one axis: the face of the gear is screwed to `held`, its flange passes through a hole in that
  const stack = (id, on, p, out, front, held, limits) => {
    const o = out === '+y' ? 1 : -1, c = p[1] + o * (front - 20);
    m.link(id, on, p, 'y', limits);
    m.put(`g_${id}`, 'gearhead-wave-100', [p[0], c, p[2]], '+z', out, { link: on, fix: { type: 'bolts', n: 8, size: 'M4', grade: '12.9', to: [held] } });
    m.put(`m_${id}`, 'gm-42-620', [p[0], c - o * (20 + 55.6), p[2]], '-z', out, { link: on, fix: { type: 'bolts', n: 4, size: 'M5', grade: '12.9', to: [`g_${id}`] } });
    m.d.drives[`d_${m.name(id)}`] = { type: 'direct', from: m.name(`m_${id}`), use: m.name(`g_${id}`), to: m.name(id) };
  };
  [[0, 'a'], [120, 'b'], [240, 'c']].forEach(([yaw, tag], k) => {
    const a = (yaw * Math.PI) / 180;
    m.within([R * Math.cos(a), R * Math.sin(a), 0], yaw, tag, () => {
      m.part('cheek', 'frame', 'al7075', less(union(slab(-48, 20, h - 48, 48, 24, zt), slab(-48, -12, zt - 6, 48, 24, zt), slab(-48, 0, h + 52, -44, 24, zt), slab(44, 0, h + 52, 48, 24, zt)), disc('y', [0, 0, h], hole, 10, 30)), { to: 'seat', n: 6 });
      stack('lift', 'frame', [0, 0, h], '+y', 20, 'cheek', [-60, 60]);
      m.part('thigh', 'lift', 'al7075', less(bone([0, h], K, 40, 50, 25, 29.4, 0), disc('y', [K[0], 0, K[1]], hole, 20, 40)));
      stack('knee', 'lift', [K[0], 0, K[1]], '-y', -29.4, 'thigh', [-60, 60]);
      m.part('shin', 'knee', 'al7075', union(bone(K, [122, 34], 40, 14, 24.4, 17, 2), slab(104, 17, 18, 140, 24.4, 40), slab(104, -14, 18, 140, 24.4, 24)));
      m.part('pad', 'knee', 'rubber', disc('z', [122, 4], 19, 0, 18), { to: 'shin', size: 'M4', n: 3 });
    });
    m.lay(`esc_${tag}`, 'escb-2x25', [[116, 0], [0, 82], [0, -83]][k].concat(zt + 7 + 8.2), '+z', k ? '+x' : '+y', { fix: { type: 'rubber', n: 4, to: ['seat'] } });
  });
  m.put('pack', 'lipo-6s-3300', [0, 0, zt - 66.2], '-z', '+x', { fix: { type: 'glue', to: ['seat'] } });
  m.guts('seat', [42, 2, zt + 7], '+z', '+x', LONG);
  ['a', 'b', 'c'].forEach((t, k) => {
    m.lead(`p_esc_${t}`, `board.out${[1, 2, 4][k]}`, `esc_${t}.in`, 12).lead(`ph_lift_${t}`, `esc_${t}.motor`, `m_lift_${t}.leads`, 16).lead(`ph_knee_${t}`, `esc_${t}.motor2`, `m_knee_${t}.leads`, 16);
    m.signal(`esc_${t}.signal`).signal(`esc_${t}.signal2`);
  });
  return m.done({ feet: { footL: 'knee_b', footR: 'knee_c', foot3: 'knee_a' } });
}
