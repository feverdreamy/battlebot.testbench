// Eight bodies a good engineer would stand behind (the eighth, large one is not made here).
import { Body, J, bone, disc, hull, less, rod, slab, union } from './kit.mjs';
import { arm, below, fist, rollHip, wall } from './limbs.mjs';

const sides = [1, -1], side = (s) => (n) => `${n}_${s > 0 ? 'l' : 'r'}`, wayY = (s) => (s > 0 ? '+y' : '-y');

/** 1. A person's build, from scratch: hips that swing first forwards, then sideways, then turn; back to back on one keel. */
export function steward() {
  const m = new Body('Steward', 'A person\'s build, 1.05 m: twelve joints in the legs, a waist, two arms with fists. The hip drives stand back to back on one keel plate.', { paint: 0 });
  const H = 500, kz = 285, az = 80, t = 6, Y = 111;
  m.part('keel', 'frame', 'al7075', union(slab(-44, -4, H - 44, 44, 4, H + 50), slab(-46, -46, H + 50, 46, 46, H + 57)));
  for (const s of sides) {
    const id = side(s), y = (v) => s * v;
    m.joint(id('hip'), 'frame', 'joint-25', [0, 0, H], wayY(s), 54, [-110, 45], { held: 'keel', plug: '-x' });
    m.part(id('hipyoke'), id('hip'), 'al7075', union(slab(-36, y(54), H - 32, 24, y(60), H + 32), slab(-36, y(54), H - 34, -29, y(Y + 36), H + 34)));
    m.joint(id('spread'), id('hip'), 'joint-50', [0, y(Y), H], '+x', 35, s > 0 ? [-20, 45] : [-45, 20], { held: id('hipyoke'), plug: '+z' });
    m.part(id('hipdrop'), id('spread'), 'al7075', union(slab(35, y(Y - 30), H - 58, 42, y(Y + 30), H + 28), slab(-34, y(Y - 34), H - 58, 42, y(Y + 34), H - 51)));
    m.joint(id('turn'), id('spread'), 'joint-25', [0, y(Y), H], '-z', 108, [-45, 45], { held: id('hipdrop'), plug: '-x' });
    const top = H - 108;
    m.part(id('thigh'), id('turn'), 'al7075', union(slab(-27, y(Y - 27), top - 7, 27, y(Y + 35), top), less(slab(-27, y(Y + 29), kz - 30, 27, y(Y + 35), top), disc('y', [0, 0, kz + 78], 13, y(Y + 20), y(Y + 40)))));
    m.joint(id('knee'), id('turn'), 'joint-50', [0, y(Y), kz], wayY(-s), 35, [-5, 130], { held: id('thigh'), plug: '+z' });
    m.part(id('shin'), id('knee'), 'al7075', bone([0, kz], [0, az], 34, 30, y(Y - 35), y(Y - 41), 2));
    m.joint(id('ankle'), id('knee'), 'joint-25', [0, y(Y), az], wayY(s), 15, [-60, 45], { held: id('shin'), plug: '+z' });
    m.part(id('hock'), id('ankle'), 'al7075', union(slab(-24, y(Y + 15), az - 24, 51, y(Y + 21), az + 24), slab(44, y(Y - 24), az - 24, 51, y(Y + 21), az + 24)));
    m.joint(id('foot'), id('ankle'), 'joint-9', [0, y(Y), az], '+x', 95, [-25, 25], { held: id('hock'), plug: '+z' });
    m.sole(id('sole'), id('foot'), [-75, 128], [y(Y - 46), y(Y + 46)], { more: [slab(95, y(Y - 25), 10, 102, y(Y + 25), az + 20)] });
  }
  // the waist, and a spine plate that carries everything
  const W = H + 57 + 50;
  m.joint('waist', 'frame', 'joint-25', [0, 0, H + 57], '+z', 50, [-75, 75], { held: 'keel', plug: '-x' });
  const top = W + 196;
  m.part('floor', 'waist', 'al7075', slab(-60, -80, W, 45, 80, W + 7));
  m.part('spine', 'waist', 'al7075', union(less(slab(-60, -84, W + 7, -53, 84, top), slab(-70, -20, W + 60, -40, 20, W + 100)), ...sides.map((s) => slab(-60, s * 60, W + 7, -34, s * 80, W + 13))), { to: 'floor', n: 6 });
  const zs = W + 150;
  m.part('yoke', 'waist', 'al7075', union(slab(-60, -96, top, 34, 96, top + 6), ...sides.map((s) => slab(-60, s * 90, zs - 36, 34, s * 96, top + 6)), slab(-53, -92, top - 20, -47, 92, top + 3), ...sides.map((s) => slab(-53, s * 84, zs - 30, -47, s * 96, top + 3))), { to: 'spine', n: 8 });
  m.item('pack', 'lipo-12s-2200', [-35.6, 0, W + 60], { link: 'waist', rot: [0, -90, 90], fix: { type: 'strap', n: 4, to: ['spine'] } });
  m.guts('spine', [-60, 0, W + 92], '-x', '+z', { link: 'waist', brain: [0, 24], board: [-37, -53], reg: [17, -66], kill: [23, -42] });
  for (const s of sides) arm(m, s, side(s), { on: 'waist', held: 'yoke', x: 0, z: zs, y0: 96, use: { pitch: 'joint-9', roll: 'joint-9', elbow: 'joint-9' }, upper: 132, fore: 128, end: fist() });
  m.joint('neck', 'waist', 'joint-9', [0, 0, top + 6], '+z', 44, [-80, 80], { held: 'yoke', plug: '-x' });
  m.part('head', 'neck', 'pa12', hull(slab(-38, -36, top + 50, 40, 36, top + 104, 8), slab(-28, -30, top + 104, 30, 30, top + 134, 6)), { infill: 0.3, colour: 'trim' });
  m.feed('board.out2', ['waist', 'neck'], 16);
  for (const s of sides) {
    const id = side(s), k = s > 0 ? [1, 3] : [4, 6];
    m.feed(`board.out${k[0]}`, ['hip', 'spread', 'turn', 'knee', 'ankle', 'foot'].map(id), 12);
    m.feed(`board.out${k[1]}`, ['swing', 'lift', 'elbow'].map(id), 16);
  }
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

const LONG = { brain: [-62, 0], board: [14, 24], reg: [14, -18], kill: [14, -44] };      // the electronics in a row, 171 x 104 mm

/** 2. A loader on two legs: crouched, heavy, wide feet, one beam with a fork. */
export function dray() {
  const m = new Body('Dray', 'A loader on two legs, 0.7 m and some 45 kg, crouched as it stands. One beam in front lifts with 200 Nm; the pack sits behind it.', { paint: 1 });
  const H = 350, Y = 122, t = 9, D = H + 181;
  m.part('deck', 'frame', 'al7075', less(slab(-110, -174, H + 171, 92, 174, D), disc('z', [-10, 0], 26, H + 150, H + 202)));
  for (const s of sides) {
    const id = side(s), y = (v) => s * (Y + v);
    m.joint(id('turn'), 'frame', 'joint-120', [0, y(0), H], '-z', -105, [-35, 35], { held: 'deck', plug: '+x' });
    m.part(id('hipz'), id('turn'), 'al7075', union(slab(-157, y(-36), H + 96, 30, y(36), H + 105), slab(-157, y(-40), H - 40, -148, y(40), H + 105)));
    m.joint(id('spread'), id('turn'), 'joint-120', [0, y(0), H], '+x', -82, s > 0 ? [-14, 35] : [-35, 14], { held: id('hipz'), plug: s > 0 ? '+y' : '-y' });
    m.part(id('hipx'), id('spread'), 'al7075', union(slab(-82, y(-48), H - 46, -73, y(38), H + 46), slab(-82, y(-48), H - 46, 46, y(-39), H + 46)));
    m.joint(id('hip'), id('spread'), 'joint-200', [0, y(0), H], wayY(s), 45, [-75, 45], { held: id('hipx'), plug: '+z' });
    below(m, s, id, { hip: [0, H], knee: [90, 220], ankle: [0, 95], Y: s * Y, yo: 45, r0: 56, use: { knee: 'joint-200', ankle: 'joint-50', foot: 'joint-50' }, t, sole: [-135, 150, 62, 64], knees: [-55, 75], ankles: [-40, 40], rolls: [-20, 20], footOut: 'back', holes: 1, shinHoles: 1, plugs: { knee: '+x', ankle: '+x' } });
  }
  m.part('wall', 'frame', 'al6061', union(slab(-118, -90, H + 163, -110, 90, D + 134), slab(-114, -90, H + 163, -88, 90, H + 171)), { to: 'deck', n: 6 });
  m.put('pack', 'lipo-12s-5000', [-62, -10, D + 24.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['deck'] } });
  m.guts('wall', [-118, 24, D + 66], '-x', '+z', { xt: 'solder' });
  // the beam: a mast on the deck, a drive of 200 Nm, a fork that tilts
  const Z = D + 125;
  m.part('mast', 'frame', 'al7075', union(slab(-14, -49, D, 92, -39, Z + 58), slab(-14, -84, D, 92, -39, D + 9)), { to: 'deck', n: 8, size: 'M6' });
  m.joint('boom', 'frame', 'joint-200', [32, 0, Z], '+y', 45, [-75, 40], { held: 'mast', plug: '+z' });
  m.part('beam', 'boom', 'al7075', bone([32, Z], [300, Z - 74], 52, 42, 45, 55, 3));
  m.joint('fork', 'boom', 'joint-120', [300, 0, Z - 74], '-y', 21, [-70, 70], { held: 'beam', plug: '+z' });
  m.part('tines', 'fork', 'steel-4130', union(slab(272, -29, Z - 200, 332, -21, Z - 48), slab(324, -110, Z - 206, 332, 110, Z - 160), slab(328, 62, Z - 206, 520, 82, Z - 194), slab(328, -82, Z - 206, 520, -62, Z - 194)));
  for (const s of sides) m.feed(`board.out${s > 0 ? 1 : 4}`, ['turn', 'spread', 'hip', 'knee', 'ankle', 'foot'].map(side(s)), 10);
  m.feed('board.out2', ['boom', 'fork'], 10);
  return m.done({ hands: { handR: { link: 'fork' } }, feet: { footL: 'foot_l', footR: 'foot_r' } });
}

/** 3. Four legs, knees outwards, hip drives at the ends of a short body. */
export function whippet() {
  const m = new Body('Whippet', 'Four legs with three joints each, front knees forwards and rear knees back, 0.34 m high. Nothing on it but what makes it run.', { paint: 2 });
  const use = { roll: 'joint-25', pitch: 'joint-25', knee: 'joint-25' }, H = 290, X = 240, Y = 62, w = wall(use, X);
  for (const f of sides) {
    m.part(f > 0 ? 'front' : 'rear', 'frame', 'al7075', less(slab(f * w, -108, H - 48, f * (w - 6), 108, H + 48), disc('x', [0, 0, H], 14, f * w + 9, f * w - 15)));
    for (const s of sides) {
      const id = (n) => `${n}_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`;
      const hip = rollHip(m, s, id, { held: f > 0 ? 'front' : 'rear', hip: [f * X, H], Y: s * Y, use, dir: f, swing: [-70, 70], spread: 35 });
      below(m, s, id, { hip: [f * X, H], knee: [f * (X + 85), 165], ankle: [f * (X + 15), 16], Y: s * Y, yo: hip.yo, r0: hip.r0, use, t: 6, holes: 1, shinHoles: 1, knees: [-55, 55], metal: 'al7075' });
    }
  }
  m.part('belly', 'frame', 'al6061', union(slab(-(w - 6), -52, H - 48, w - 6, 52, H - 42), ...sides.map((f) => slab(f * (w - 11), -52, H - 44, f * (w - 6), 52, H - 26))), { to: ['front', 'rear'], n: 6 });
  m.part('back', 'frame', 'al6061', union(slab(-(w - 6), -62, H + 42, w - 6, 62, H + 48), ...sides.map((f) => slab(f * (w - 11), -62, H + 26, f * (w - 6), 62, H + 44))), { to: ['front', 'rear'], n: 6 });
  m.put('pack', 'lipo-12s-2200', [-8, 0, H - 42 + 17.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  m.guts('back', [42, 2, H + 48], '+z', '+x', LONG);
  ['fl', 'fr', 'rl', 'rr'].forEach((c, k) => m.feed(`board.out${[1, 4, 2, 5][k]}`, ['spread', 'hip', 'knee'].map((n) => `${n}_${c}`), 14));
  return m.done({ feet: { footL: 'knee_fl', footR: 'knee_fr', foot3: 'knee_rl', foot4: 'knee_rr' } });
}

/** 4. Six legs round a flat body, out of square servos that hold where they are told to. */
export function harvestman() {
  const m = new Body('Harvestman', 'Six legs of three square servos each, spread wide round two carbon plates. Slow, stands on five or on three, its gears hold it up without current.', { paint: 3 });
  const Z = 249, h = 130, spots = [[185, 95, 35, 'fl'], [0, 115, 90, 'ml'], [-185, 95, 145, 'rl'], [185, -95, -35, 'fr'], [0, -115, -90, 'mr'], [-185, -95, -145, 'rr']];
  const outline = (z0, z1) => hull(...spots.map(([x, y]) => disc('z', [x, y], 40, z0, z1)));
  m.part('top', 'frame', 'cfrp', outline(Z, Z + 5));
  m.part('under', 'frame', 'cfrp', less(outline(Z - 79, Z - 74), ...spots.map(([x, y]) => disc('z', [x, y], 19, Z - 90, Z - 60)), `box(120, 90, 30).move(0, 0, ${Z - 76})`));
  for (const [x, y, yaw, tag] of spots) {
    m.within([x, y, 0], yaw, tag, () => {
      m.block('turn', 'frame', [0, 0, Z], '-z', 80, [-38, 38], { held: ['top', 'under'], body: '-x' });
      m.part('coxa', 'turn', 'al7075', union(slab(-26, -43, Z - 86, 60, 32, Z - 80), slab(-46, -43, h - 28, 48, -37, Z - 80)));
      m.block('lift', 'turn', [25, 0, h], '+y', 43, [-65, 45], { held: 'coxa', body: '-x' });
      m.part('femur', 'lift', 'al7075', bone([25, h], [165, h + 35], 24, 26, 43, 49, 2));
      m.block('knee', 'lift', [165, 0, h + 35], '-y', 37, [-60, 70], { held: 'femur', body: '-x' });
      m.part('tibia', 'knee', 'pacf', union(bone([165, h + 35], [215, 34], 24, 14, -37, -47, 2), slab(199, -47, 16, 231, -18, 24)));
      m.part('pad', 'knee', 'rubber', slab(197, -49, 0, 233, -16, 16, 5), { to: 'tibia', size: 'M4', n: 3 });
    });
  }
  m.put('pack', 'lipo-12s-5000', [-128, 0, Z + 5 + 24.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['top'] } });
  m.guts('top', [118, 2, Z + 5], '+z', '+x', LONG);
  spots.forEach(([, , , tag], k) => m.feed(`board.out${k + 1}`, ['turn', 'lift', 'knee'].map((n) => `${n}_${tag}`), 16));
  return m.done({ feet: Object.fromEntries(['footL', 'footR', 'foot3', 'foot4', 'foot5', 'foot6'].map((n, k) => [n, `knee_${['fl', 'fr', 'ml', 'mr', 'rl', 'rr'][k]}`])) });
}

/** Band, sprocket on a gearmotor, idler and two rollers on stub axles, on one side plate. Also used by the body with tracks in front. */
export function bandSide(m, s, { xs, F, zc, plate, band, motor = 'gm-bl-42-1100', wheel = 'wheel-hard-100', small = false, tag }) {
  const y = (v) => s * v, out = wayY(s), id = (n) => `${n}_${tag}`, mid = F + 27;
  m.wheel(id('sprocket'), wheel, motor, [xs[0], y(mid), zc], out, { held: plate, plug: '+z' });
  const by = xs.slice(1).map((x, k) => {
    const last = k === xs.length - 2, name = id(last ? 'idler' : `roller${k + 1}`), low = small && !last;          // small: rollers of 40 mm that only carry the lower run
    m.item(`axle_${name}`, low ? 'shaft-6-hard' : 'shaft-15-hard', [x, y(F + (low ? 8 : 12)), low ? zc - 30 : zc], { link: name, cut: low ? 56 : 62, fix: { type: 'clamp', to: [name] } });
    m.put(name, low ? 'wheel-hard-40' : wheel, [x, y(mid), low ? zc - 30 : zc], '+x', out, { spin: true });
    return name;
  });
  m.item(id('band'), band, [0, y(mid), zc], {});
  m.d.drives[id('track')] = { type: 'track', use: id('band'), to: id('sprocket'), by };
}

/** 5. Tracks, a trunk that turns, two arms: a digger's idea at the size of a dog. */
export function pillbox() {
  const m = new Body('Pillbox', 'Two rubber bands under a flat tub, a trunk that turns all the way, two arms with a hammer and a claw. It cannot fall over its own feet, it has none.', { paint: 5 });
  const F = 120, zc = 67, T = 126;
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', union(slab(-176, s * F, 30, 176, s * (F + 5), 120), ...[-50, 50, 150].map((x) => disc('y', [x, 0, zc], 17, s * (F - 20), s * (F + 5)))));
    bandSide(m, s, { xs: [-150, -50, 50, 150], F, zc, plate: p, band: 'track-rubber-40-980', tag: s > 0 ? 'l' : 'r' });
  }
  m.part('belly', 'frame', 'al6061', union(slab(-176, -F, 30, 176, F, 36), ...sides.map((s) => slab(-122, s * (F - 5), 34, 172, s * F, 49))), { to: ['side_l', 'side_r'], n: 10 });
  m.part('deck', 'frame', 'al7075', union(slab(-176, -(F + 5), 120, 120, F + 5, T), ...sides.map((s) => slab(-172, s * (F - 5), 102, 116, s * F, 122))), { to: ['side_l', 'side_r'], n: 10 });
  m.put('pack', 'lipo-12s-5000', [-34, 0, 36 + 24.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const s of sides) m.lay(s > 0 ? 'esc_l' : 'esc_r', 'esc-foc-50-12s', [126, s * 48, 36 + 8.6], '+z', '-x', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.guts('deck', [-112, 42, T], '+z', '+y', LONG);
  m.joint('waist', 'frame', 'joint-120', [20, 0, T], '+z', 66, [-170, 170], { held: 'deck', plug: '+x' });
  const B = T + 66, Zs = B + 96;
  m.part('trunk', 'waist', 'al6061', union(slab(-36, -76, B, 76, 76, B + 8), slab(-30, 68, B, 70, 76, Zs + 46), slab(-30, -76, B, 70, -68, Zs + 46), slab(-30, -76, Zs + 40, 70, 76, Zs + 46)));
  for (const s of sides) {
    const id = side(s), y = (v) => s * v;
    m.joint(id('swing'), 'waist', 'joint-50', [20, 0, Zs], wayY(s), 140, [-120, 70], { held: 'trunk', plug: '-x' });
    m.part(id('upper'), id('swing'), 'al7075', bone([20, Zs], [160, Zs - 56], 38, 40, y(140), y(147), 1));
    m.joint(id('elbow'), id('swing'), 'joint-50', [160, 0, Zs - 56], wayY(-s), -76, [-110, 60], { held: id('upper'), plug: '+z' });
    m.part(id('fore'), id('elbow'), 'al7075', union(bone([160, Zs - 56], [300, Zs - 56], 38, 30, y(69), y(76), 1), slab(322, y(69), Zs - 88, 330, y(140), Zs - 24), slab(296, y(69), Zs - 86, 330, y(76), Zs - 26)));
    m.joint(id('wrist'), id('elbow'), 'joint-25', [330, y(110), Zs - 56], '+x', 50, [-170, 170], { held: id('fore'), plug: '+z' });
    const z = Zs - 56, x = 380;
    if (s > 0) m.part('claw', id('wrist'), 'steel-4130', union(slab(x, y(84), z - 26, x + 7, y(136), z + 26), slab(x, y(84), z - 26, x + 80, y(92), z + 10), slab(x, y(128), z - 26, x + 80, y(136), z + 10)));
    else m.part('hammer', id('wrist'), 's7', union(slab(x, y(84), z - 26, x + 7, y(136), z + 26), slab(x, y(98), z - 12, x + 60, y(122), z + 12), slab(x + 50, y(92), z - 46, x + 86, y(128), z + 46, 6)));
  }
  m.feed('board.out1', ['waist'], 14);
  for (const s of sides) m.feed(`board.out${s > 0 ? 2 : 5}`, ['swing', 'elbow', 'wrist'].map(side(s)), 14);
  m.drive('esc_l', 'm_sprocket_l', 'board.out3', 12).drive('esc_r', 'm_sprocket_r', 'board.out6', 12);
  return m.done({ hands: { handL: { link: 'wrist_l' }, handR: { link: 'wrist_r' } } });
}

/** 6. Four wheels and a long arm that folds over them. */
export function quayside() {
  const m = new Body('Quayside', 'A flat cart on four driven wheels with an arm of four joints that reaches 0.75 m past its turntable. The pack is the ballast.', { paint: 4 });
  const F = 122, zc = 62.5, T = 121;
  for (const s of sides) {
    const p = s > 0 ? 'side_l' : 'side_r';
    m.part(p, 'frame', 'al7075', slab(-226, s * F, 34, 226, s * (F + 5), 115));
    for (const f of sides) m.wheel(`wheel_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`, 'wheel-solid-125', 'gm-bl-42-1100', [f * 190, s * 149, zc], wayY(s), { held: p, plug: '+z' });
  }
  m.part('belly', 'frame', 'al6061', union(slab(-226, -F, 34, 226, F, 40), ...sides.map((s) => slab(-164, s * (F - 5), 38, 164, s * F, 54))), { to: ['side_l', 'side_r'], n: 12 });
  m.part('deck', 'frame', 'al7075', union(slab(-226, -(F + 5), 115, 226, F + 5, T), ...sides.map((s) => slab(-222, s * (F - 5), 97, 222, s * F, 117))), { to: ['side_l', 'side_r'], n: 12 });
  m.put('pack', 'lipo-12s-5000', [-20, 0, 40 + 24.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const f of sides) for (const s of sides) m.lay(`esc_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`, 'esc-foc-50-12s', [f > 0 ? 124 : -130, s * 56, 40 + 8.6], '+z', s > 0 ? '+y' : '-y', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  m.guts('deck', [-88, 2, T], '+z', '+x', LONG);
  const A = [70, T + 66 + 8 + 76], B = [-110, 424], C = [205, 470];
  m.joint('slew', 'frame', 'joint-120', [70, 0, T], '+z', 66, [-170, 170], { held: 'deck', plug: '+x' });
  m.part('post', 'slew', 'al7075', union(slab(14, -84, T + 66, 126, 40, T + 74), slab(14, -49, T + 66, 126, -39, A[1] + 56), slab(14, -84, T + 66, 26, -39, T + 130)));
  m.joint('shoulder', 'slew', 'joint-200', [A[0], 0, A[1]], '+y', 45, [-20, 130], { held: 'post', plug: '+x' });
  m.part('upper', 'shoulder', 'al7075', bone(A, B, 52, 42, 45, 53, 3));
  m.joint('elbow', 'shoulder', 'joint-50', [B[0], 0, B[1]], '-y', 19, [-150, 22], { held: 'upper', plug: '-x' });
  m.part('fore', 'elbow', 'al7075', bone(B, C, 38, 30, -19, -26, 4));
  m.joint('wrist', 'elbow', 'joint-25', [C[0], 0, C[1]], '+y', 31, [-100, 100], { held: 'fore', plug: '+z' });
  m.part('pick', 'wrist', 's7', union(bone(C, [300, 452], 26, 16, 31, 38, 0), hull(slab(290, 22, 432, 318, 48, 476), slab(300, 32, 390, 308, 38, 396))));
  m.feed('board.out1', ['slew'], 14).feed('board.out4', ['shoulder', 'elbow', 'wrist'], 10);
  [['fl', 2], ['fr', 5], ['rl', 3], ['rr', 6]].forEach(([c, k]) => m.drive(`esc_${c}`, `m_wheel_${c}`, `board.out${k}`, 12));
  return m.done({ hands: { handR: { link: 'wrist' } } });
}

/** 7. Four legs with a driven wheel at the end of each: rolls where it can, steps where it must. */
export function postman() {
  const m = new Body('Postman', 'Four legs of two joints with a driven wheel at the end of each. It rolls, crouches, leans into bends and climbs a step it cannot roll over.', { paint: 6 });
  const H = 310, X = 170, Y = 119, use = { knee: 'joint-25' };
  for (const s of sides) m.part(s > 0 ? 'side_l' : 'side_r', 'frame', 'al7075', less(slab(-216, s * 90, H - 48, 216, s * 97, H + 48), ...sides.map((f) => slab(f * 28, s * 80, H - 60, f * 126, s * 106, H + 12))));
  m.part('floor', 'frame', 'al6061', union(slab(-216, -90, H - 48, 216, 90, H - 42), ...sides.flatMap((s) => [[-26, 26], [-214, -191], [191, 214]].map(([a, b]) => slab(a, s * 85, H - 44, b, s * 90, H - 26)))), { to: ['side_l', 'side_r'], n: 14 });
  m.part('roof', 'frame', 'al6061', union(slab(-216, -90, H + 42, 216, 90, H + 48), ...sides.map((s) => slab(-212, s * 85, H + 26, 212, s * 90, H + 44))), { to: ['side_l', 'side_r'], n: 10 });
  for (const f of sides) for (const s of sides) {
    const id = (n) => `${n}_${f > 0 ? 'f' : 'r'}${s > 0 ? 'l' : 'r'}`, y = (v) => s * v, hip = [f * X, H], knee = [f * 80, 200], hub = [f * 205, 50];
    m.joint(id('hip'), 'frame', 'joint-25', [hip[0], 0, H], wayY(s), 147, f > 0 ? [-60, 45] : [-45, 60], { held: s > 0 ? 'side_l' : 'side_r', plug: '+z' });
    m.part(id('thigh'), id('hip'), 'al7075', bone(hip, knee, 34, 35, y(147), y(153), 1));
    m.joint(id('knee'), id('hip'), use.knee, [knee[0], y(Y), knee[1]], wayY(-s), 22, f > 0 ? [-60, 40] : [-40, 60], { held: id('thigh'), plug: f > 0 ? '-x' : '+x' });
    m.part(id('shin'), id('knee'), 'al7075', bone(knee, hub, 30, 26, y(91), y(97), 2));
    m.wheel(id('wheel'), 'wheel-solid-100', 'gm-bl-36-1000', [hub[0], y(114.5), hub[1]], wayY(s), { held: id('shin'), on: id('knee'), hub: 'hub-8', beyond: 3.5, plug: '+z' });
    m.lay(id('esc'), 'esc-foc-50-12s', [f * 160 + s * 8, s * 42, H - 42 + 8.6], '+z', s > 0 ? '-y' : '+y', { fix: { type: 'rubber', n: 4, to: ['floor'] } });
  }
  m.put('pack', 'lipo-12s-2200', [-8, 0, H - 42 + 17.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['floor'] } });
  m.put('pack6', 'lipo-6s-2200', [-8, 0, H + 42 - 17.2], '+x', '+z', { fix: { type: 'strap', n: 4, to: ['roof'] } });              // the wheels are wound for 22 V
  m.lay('kill6', 'link-xt60', [95, 0, H - 42 + 4.4], '+z', '+y', { fix: { type: 'strap', n: 2, to: ['floor'] } });
  m.lead('main6', 'pack6.out', 'kill6.in', 12, ['xt60', 'solder']);
  m.guts('roof', [40, 2, H + 48], '+z', '+x', LONG);
  [['fl', 1], ['fr', 4], ['rl', 2], ['rr', 5]].forEach(([c, k]) => m.feed(`board.out${k}`, [`hip_${c}`, `knee_${c}`], 14));
  [['fl', 'kill6.out'], ['rl', 'esc_fl.in'], ['fr', 'kill6.out'], ['rr', 'esc_fr.in']].forEach(([c, from]) => m.drive(`esc_${c}`, `m_wheel_${c}`, from, 14));
  return m.done({});
}
