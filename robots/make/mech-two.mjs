// Fiddler, the second small mech of the house: a fiddler crab. No legs that carry anything: two rubber bands, a trunk that turns on a waist, one
// large arm with a claw of tool steel that opens and shuts, one small quick one with a saw.
//
//   mechTwo() → the design in robots/house/mech-two.json        node robots/make/write.mjs two
import fs from 'node:fs';
import { Body, J, disc, hull, less, rotOf, slab, union } from '../bodies/make/kit.mjs';
import { bandSide } from '../bodies/make/good.mjs';

const SHELL = '#17646d', BONE = '#efe3cb', DARK = '#22282b', CORAL = '#e2673a';
const F = 150, W = F - 120, ZC = 67, T = 126;                          // side plates, middle of the wheels, top of the deck
const WAIST = 20, FLOOR = 150, SX = 30, SZ = 230;         // the axis the trunk turns on, its underside, the shoulders
const M4 = (n, ...to) => ({ type: 'bolts', n, size: 'M4', grade: '12.9', to }), M3 = (n, ...to) => ({ type: 'bolts', n, size: 'M3', to }), GLUE = (...to) => ({ type: 'glue', to });
const rad = Math.PI / 180, r1 = (x) => Math.round(x * 10) / 10 + 0;

export function mechTwo() {
  const m = new Body('Fiddler', 'A fiddler crab: rubber tracks, a trunk that turns, one large claw of tool steel and one small hand with a saw. Stays out of reach, beckons, clubs with the claw, and cuts the leads of what it holds.');
  Object.assign(m.d, { class: 'mech-small', paint: { base: SHELL, accent: BONE, trim: DARK } });
  delete m.d.limits;
  m.d.driver = { words: fs.readFileSync(new URL('./words-two.js', import.meta.url), 'utf8').replace(/\r/g, '') };
  chassis(m);
  trunk(m);
  bigArm(m);
  smallArm(m);
  for (const p of Object.values(m.d.parts)) p.code = p.code.replace(/^return (?=const )/, '');      // more than one line: the last one is the part
  return m.done({ hands: { handL: { link: 'elbow_l' }, handR: { link: 'elbow_r', grip: 'claw_r' } } });
}

// ------------------------------------------------------------------ the lower half

function chassis(m) {
  for (const s of [1, -1]) {
    const t = s > 0 ? 'l' : 'r', p = `side_${t}`;
    m.part(p, 'frame', 'al7075', less(union(slab(-176, s * F, 30, 176, s * (F + 5), 121), ...[-50, 50, 150].map((x) => disc('y', [x, 0, ZC], 17, s * (F - 20), s * (F + 5)))),
      ...[0, 100].map((x) => disc('y', [x, 0, ZC + 4], 17, s * (F - 9), s * (F + 9)))), { colour: 'trim' });
    bandSide(m, s, { xs: [-150, -50, 50, 150], F, zc: ZC, plate: p, band: 'track-rubber-40-980', tag: t });
  }
  m.part('belly', 'frame', 'al6061', union(slab(-176, -F, 30, 176, F, 35), ...[1, -1].map((s) => slab(-122, s * (F - 5), 33, 172, s * F, 48))), { to: ['side_l', 'side_r'], n: 10, colour: 'trim' });
  m.part('deck', 'frame', 'al7075', less(union(slab(-176, -(F + 5), 121, 176, F + 5, T), ...[1, -1].map((s) => slab(-120, s * (F - 5), 103, 172, s * F, 123))),
    disc('z', [WAIST, 0], 53, 100, 140), hull(disc('z', [WAIST - 70, 24], 9, 100, 140), disc('z', [WAIST - 70, -24], 9, 100, 140))), { to: ['side_l', 'side_r'], n: 10, colour: 'trim' });
  // the drive of the waist stands on a tube, so that the trunk turns close over the deck
  const top = FLOOR - 66;
  m.part('pedestal', 'frame', 'al6061', less(union(disc('z', [WAIST, 0], 49, 35, top), disc('z', [WAIST, 0], 56, 35, 40)), disc('z', [WAIST, 0], 43, 30, top - 5), disc('z', [WAIST, 0], 20, 30, 100),
    ...[0, 60, 120].map((a) => `box(200, 30, 26).turn(0, 0, ${a}).move(${WAIST}, 0, 59)`)), { to: ['belly'], n: 6, size: 'M4', colour: 'trim' });
  m.put('pack', 'lipo-12s-5000', [-81, 0, 35 + 24.2], '+y', '+z', { fix: { type: 'strap', n: 4, to: ['belly'] } });
  for (const s of [1, -1]) m.lay(s > 0 ? 'esc_l' : 'esc_r', 'esc-foc-50-12s', [110, s * 55, 35 + 8.6], '+z', s > 0 ? '+y' : '-y', { fix: { type: 'rubber', n: 4, to: ['belly'] } });
  // everything that thinks hangs under the deck, over the pack
  m.guts('deck', [-91, 0, 121], '-z', '+y', { brain: [0, 0], board: [80, 4], reg: [-78, -28], kill: [-79, 14], xt: 'solder' });
  // its mouth, with slots for air, and a chin that takes the knocks
  m.part('mouth', 'frame', 'al7075', [
    `hull(${slab(176, -F, 30, 180, F, 126)}, ${slab(184, -84 - W, 48, 190, 84 + W, 104, 0)})`,
    `  .sub(hull(${slab(175, -F + 4, 34, 176.5, F - 4, 122, 0)}, ${slab(182, -80 - W, 52, 186, 80 + W, 100, 0)}))`,
    `  .sub(slot(44, 5).extrude(60, {centre: true}).turn(90, 0, 90).turn(${90}, 0, 0).move(186, 0, 78).grid(1, 13, 1, 1, 16, 1))`,
    `  .add(${slab(158, -96, 35, 178, 96, 39, 0)}, ${slab(158, -96, 117, 178, 96, 121, 0)})`].join('\n'), { colour: 'accent', fix: M4(8, 'belly', 'deck') });
  m.part('stern', 'frame', 'al7075', [
    `hull(${slab(-180, -F, 30, -176, F, 126)}, ${slab(-186, -96 - W, 50, -182, 96 + W, 108, 0)})`,
    `  .sub(hull(${slab(-176.5, -F + 4, 34, -175, F - 4, 122, 0)}, ${slab(-183, -92 - W, 54, -179, 92 + W, 104, 0)}))`,
    `  .sub(slot(170, 5).extrude(60, {centre: true}).turn(90, 0, 90).move(-186, 0, 80).grid(1, 1, 4, 1, 1, 11))`,
    `  .add(${slab(-178, -96, 35, -160, 96, 39, 0)}, ${slab(-178, -96, 117, -160, 96, 121, 0)})`].join('\n'), { colour: 'accent', fix: M4(8, 'belly', 'deck') });
  // fenders that are the folded legs of a crab, four on each side
  const leg = (x) => `poly([[${x}, 144], [${x + 58}, 144], [${x + 70}, 112], [${x + 40}, 56], [${x + 33}, 56], [${x + 42}, 106], [${x + 20}, 122]]).round(4)`;
  const row = [-196, -101, -6, 89].map(leg).join(', ');
  m.part('fender', 'frame', 'pacf', [
    `const legs = union(${row}, poly([[-196, 134], [150, 134], [150, 144], [-196, 144]])).extrude(3.4, {centre: true}).turn(90, 0, 0)`,
    `legs.move(0, ${172.5 + W}, 0).add(${slab(-196, 121 + W, 141, 150, 174 + W, 144.4, 0)}, ${slab(-150, 121 + W, T, 120, 124.4 + W, 144, 0)}, ${slab(-150, 100 + W, T, 120, 124 + W, T + 3.4, 0)})`,
    `  .sub(slot(30, 6).extrude(30).move(-100, ${148 + W}, 130).grid(5, 1, 1, 56, 1, 1).move(-8, 0, 0))`].join('\n'), { infill: 100, colour: 'base', fix: M4(6, 'deck') });
  const right = m.d.items.at(-1);
  right.id = 'fender_l';
  m.d.items.push({ ...right, id: 'fender_r', mirror: 'y' });
  m.feed('board.out1', ['waist'], 14);
  m.drive('esc_l', 'm_sprocket_l', 'board.out3', 12).drive('esc_r', 'm_sprocket_r', 'board.out6', 12);
}

// ------------------------------------------------------------------ the trunk under its shell

function trunk(m) {
  m.joint('waist', 'frame', 'joint-120', [WAIST, 0, FLOOR - 66], '+z', 66, [-120, 120], { held: 'pedestal', plug: '+x' });
  const back50 = 140 - J('joint-50').reach, back25 = 140 - J('joint-25').reach, top = SZ + 46;
  m.part('trunk', 'waist', 'al7075', less(union(slab(-74, -back50, FLOOR, 76, back25, FLOOR + 6), slab(-26, -back50, FLOOR, 72, -back50 + 6, top), slab(-26, back25 - 6, FLOOR, 72, back25, top), slab(-26, -back50, top - 6, 72, back25, top)),
    disc('z', [WAIST - 66, 20], 14, 140, 170), disc('z', [WAIST - 66, -20], 14, 140, 170), slab(-10, -50, top - 20, 68, 60, top + 10)), { colour: 'trim' });
  // the shell of a crab: broad in front with a point at each corner, round behind, an edge all round and a dome over it
  m.part('carapace', 'waist', 'pa12', [
    'const back = range(33).map((k) => { const a = rad(-90 - 180 * k / 32), c = Math.cos(a), s = Math.sin(a); return [44 - 164 * Math.abs(c) ** 0.86 * (c < 0 ? 1 : -1), 135 * Math.sign(s) * Math.abs(s) ** 0.8]; }).reverse()',
    'const face = [[84, -132], [113, -139], [99, -112], [97, -84], [101, -62], [95, -52], [88, -40], [95, -28], [102, -20], [103, 0], [102, 20], [95, 28], [88, 40], [95, 52], [101, 62], [97, 84], [99, 112], [113, 139], [84, 132]]',
    'const plan = poly([...back, ...face]), at = (z, s, g) => [z, plan.move(-14, 0).scale(s).move(14 - 10 * (1 - s), 0).grow(-g)]',
    `const LAYERS = [[177, 0.88], [205, 0.965], [217, 1], [221, 1], ...range(13).map((k) => { const f = (k + 1) / 13.6; return [221 + 92 * f, (1 - f ** 2.5) ** (1 / 2.1)]; })]`,
    'const dome = (g) => loft(LAYERS.map(([z, s]) => at(z - (z > 221 ? g * ((z - 221) / 92) ** 0.6 : 0), s, g)))',
    'const outer = dome(0), inner = dome(3).add(at(178, 0.88, 3)[1].extrude(20).move(0, 0, 160))',
    `const posts = [[-16, -58], [-16, 74], [62, -58], [62, 70]].map(([x, y]) => cyl(7, 90).move(x, y, ${top} + 45))`,
    'const line = (pts) => path(pts, {smooth: true, width: 5}).extrude(400)',
    'const half = [line([[44, 24], [16, 31], [-16, 33], [-48, 45], [-82, 47]]), line([[-16, 33], [-10, 66], [-26, 100]])]',
    'const grooves = union(...half, ...half.map((l) => l.mirror(\'y\')), line([[-16, 33], [-22, 0], [-16, -33]])).and(outer).sub(dome(1.5))',
    'outer.sub(inner).add(outer.and(union(...posts)), outer.and(box(40, 40, 4).move(84, 0, 226)))',
    '  .sub(grooves)',
    `  .sub(cyl(56, 90, {axis: 'y'}).move(${SX}, -140, ${SZ}), cyl(49, 90, {axis: 'y'}).move(${SX}, 140, ${SZ - 6}))`,
    `  .sub(box(116, 60, 60).move(${SX}, -140, ${SZ - 55}), box(100, 60, 60).move(${SX}, 140, ${SZ - 55}))`,
    '  .sub(...[-3, -2, -1, 0, 1, 2, 3].map((k) => slot(26 - 3 * Math.abs(k), 5).turn(90).extrude(60, {centre: true}).turn(0, 90, 0).move(-116, 13 * k, 200)))      // air out behind',
    "  .sub(cyl(5.8, 60, {axis: 'x'}).move(110, 0, 236), cyl(4, 60).move(62, 40, 290), cyl(4, 60).move(62, -40, 290))"].join('\n'),
    { infill: 100, colour: 'base', fix: M4(4, 'trunk') });
  // the face: a camera between two eyes that stand up like clubs, each with a lamp in it
  m.part('stalk', 'waist', 'pa12', [
    "const pod = hull(sphere(12).move(0, 0, 26), sphere(14.5).move(0, 0, 50), sphere(13).move(0, 0, 76), sphere(8).move(0, 0, 88))",
    'hull(cyl(13, 26).move(0, 0, 0), cyl(8, 4).move(0, 0, 20)).add(pod)',
    `  .sub(box(20, 8.6, 69).move(19, 0, 54), cyl(3.4, 60).move(-6, 0, -8))`].join('\n'), { infill: 100 });
  m.d.items.pop();
  for (const [t, s] of [['l', 1], ['r', -1]]) {
    m.item(`stalk_${t}`, 'stalk', [68, s * 40, 291 + 10], { link: 'waist', colour: '#14181b', fix: M3(2, 'carapace') });
    m.item(`eye_${t}`, 'light-white', [68 + 9 + 3, s * 40, 301 + 58], { link: 'waist', rot: rotOf([0, 0, 1], [0, -1, 0]), fix: GLUE(`stalk_${t}`) });
  }
  m.put('camera', 'cam-smart', [82, 0, 232.3], '+x', '+y', { link: 'waist', fix: GLUE('carapace') });
  m.signal('camera');
  m.lead('p_eye_l', 'board.out4', 'eye_l.in', 24, ['solder', 'solder'], { via: [[62, 40, 260], [62, 40, 312]] });
  m.lead('p_eye_r', 'eye_l.in', 'eye_r.in', 24, ['solder', 'solder'], { via: [[62, 40, 312], [62, 40, 284], [56, 0, 284], [62, -40, 284], [62, -40, 312]] });
}

// ------------------------------------------------------------------ the large arm

function bigArm(m) {
  const E = [SX + 128, SZ + 70], a = 16, P = [E[0] + 150 * Math.cos(a * rad), E[1] - 150 * Math.sin(a * rad)], y0 = -100;
  m.joint('swing_r', 'waist', 'joint-50', [SX, 0, SZ], '-y', 140, [-100, 36], { held: 'trunk', plug: '-x' });
  m.part('upper_r', 'swing_r', 'al7075', union(less(hull(disc('y', [SX, 0, SZ], 40, -152, -140), disc('y', [E[0], 0, E[1]], 44, -152, -140)),
    `${hull(disc('y', [SX, 0, SZ], 32, -156, -145), disc('y', [E[0], 0, E[1]], 36, -156, -145))}`)), { colour: 'accent' });
  m.part('knob_big', 'swing_r', 'al6061', "cyl(17, 4, {axis: 'y'}).add(cyl(12, 6, {axis: 'y'}).move(0, -3, 0))", { colour: CORAL });
  m.d.items.pop();
  m.item('knob_shoulder', 'knob_big', [SX, -147, SZ], { link: 'swing_r', colour: CORAL, fix: GLUE('upper_r') });
  m.item('knob_elbow', 'knob_big', [E[0], -147, E[1]], { link: 'swing_r', colour: CORAL, fix: GLUE('upper_r') });
  m.joint('elbow_r', 'swing_r', 'joint-50', [E[0], 0, E[1]], '+y', -76, [-60, 44], { held: 'upper_r', plug: '-x' });
  // the hand, drawn along its own x with the pivot of the finger at the origin
  const own = (code) => `(${code}).turn(0, ${a}, 0).move(${r1(P[0])}, ${y0}, ${r1(P[1])})`;
  m.part('palm', 'elbow_r', 'al7075', own([
    "hull(cyl(53, 50, {axis: 'y'}).move(0, 6, 0), cyl(42, 44, {axis: 'y'}).move(-46, 8, 4), cyl(30, 40, {axis: 'y'}).move(56, 10, -34)).round(5)",
    ".add(hull(cyl(40, 7, {axis: 'y'}).move(-150, 27.5, 0), cyl(48, 7, {axis: 'y'}).move(-20, 27.5, 0)))",
    ".sub(cyl(45.5, 60, {axis: 'y'}).move(0, -6, 0), box(40, 60, 34).move(-55, -6, 0))",
    ".sub(hull(cyl(60, 80, {axis: 'y'}).move(0, -30, 0), [160, -70, 40], [160, 10, 40], [20, -70, 170], [20, 10, 170]).and(box(300, 60, 300).move(150, -24, 160)))",
    ".sub(box(80, 20.6, 20).move(80, 8.5, -34), box(60, 90, 90).move(110, 0, -34).sub(box(200, 7, 200).move(110, 27.5, -34)))"].join('\n')), { colour: 'accent' });
  // the finger that does not move: tool steel with teeth, its root between the cheeks of the hand
  m.part('jaw', 'elbow_r', 's7', own([
    'sweep(ellipse(15, 12), [[80.5, 0, -37], [104, 0, -44], [140, 0, -34], [170, 0, -12], [184, 0, 12]], {smooth: true, scale: 0.28})',
    '.add(box(52, 20, 19.4).move(66, 8.5, -34))',
    ".add(poly([[82, -40], [82, -26], [86, -30], [94, -22], [106, -30], [114, -22], [126, -27], [133, -18], [146, -22], [150, -34], [110, -44]]).extrude(7, {centre: true}).turn(90, 0, 0))"].join('\n')), { fix: { type: 'bolts', n: 4, size: 'M5', grade: '12.9', to: ['palm'] } });
  // the one that does, on a drive of its own
  m.joint('claw_r', 'elbow_r', 'joint-25', [P[0], y0 + 24, P[1]], '-y', 50, [-34, 0], { held: 'palm', plug: [-Math.cos(a * rad), 0, Math.sin(a * rad)] });
  m.part('finger', 'claw_r', 's7', own([
    "cyl(27, 6, {axis: 'y'}).move(0, -29, 0).add(hull(cyl(24, 6, {axis: 'y'}).move(0, -29, 0), box(16, 6, 16).move(52, -29, 34)))",
    '.add(hull(box(16, 6, 16).move(52, -29, 34), sphere(12).move(66, -10, 42)))',
    '.add(sweep(ellipse(15, 13), [[58, -8, 40], [90, 0, 56], [130, 0, 54], [166, 0, 36], [188, 0, 14]], {smooth: true, scale: 0.28}))',
    '.add(poly([[80, 50], [84, 34], [94, 42], [104, 32], [114, 42], [126, 32], [134, 41], [148, 32], [152, 46], [110, 60]]).extrude(7, {centre: true}).turn(90, 0, 0))'].join('\n')));
  m.part('knuckle', 'claw_r', 'al7075', own("cyl(24, 3, {axis: 'y'}).move(0, -33.5, 0).add(sphere(24).scale([1, 0.42, 1]).move(0, -35, 0).trim([0, -1, 0], 34))"), { colour: CORAL, fix: M3(3, 'finger') });
  m.feed('board.out2', ['swing_r', 'elbow_r', 'claw_r'], 14);
}

// ------------------------------------------------------------------ the small one

function smallArm(m) {
  const z = SZ - 6, E = [SX + 146, z + 44], a = 8, L = 168, S = [E[0] + L * Math.cos(a * rad), E[1] - L * Math.sin(a * rad)], y0 = 90;         // L: elbow to saw. It has to reach a shin over its own bands
  m.joint('swing_l', 'waist', 'joint-25', [SX, 0, z], '+y', 140, [-50, 34], { held: 'trunk', plug: '-x' });                 // higher than 50 degrees the saw would run into its own eye
  m.part('upper_l', 'swing_l', 'al7075', less(hull(disc('y', [SX, 0, z], 33, 140, 150), disc('y', [E[0], 0, E[1]], 33, 140, 150)), hull(disc('y', [SX, 0, z], 26, 144.5, 160), disc('y', [E[0], 0, E[1]], 26, 144.5, 160))), { colour: 'accent' });
  m.item('knob_shoulder_l', 'knob_big', [SX, 146.5, z], { link: 'swing_l', colour: CORAL, rot: [180, 0, 0], fix: GLUE('upper_l') });
  m.item('knob_elbow_l', 'knob_big', [E[0], 146.5, E[1]], { link: 'swing_l', colour: CORAL, rot: [180, 0, 0], fix: GLUE('upper_l') });
  m.joint('elbow_l', 'swing_l', 'joint-25', [E[0], 0, E[1]], '-y', -y0, [-80, 46], { held: 'upper_l', plug: '-x' });
  const own = (code) => { const lines = code.split('\n'), first = lines.filter((l) => l.startsWith('const ')), rest = lines.slice(first.length); return [...first.map((l) => `${l};`), `(${rest.join('\n')}).turn(0, ${a}, 0).move(${r1(S[0])}, ${y0}, ${r1(S[1])})`].join('\n'); };
  const at = ([x, y, h]) => [S[0] + x * Math.cos(a * rad) + h * Math.sin(a * rad), y0 + y, S[1] - x * Math.sin(a * rad) + h * Math.cos(a * rad)];
  m.part('fore_l', 'elbow_l', 'al7075', own(`hull(cyl(31, 6, {axis: 'y'}).move(${-L}, -3, 0), cyl(31, 6, {axis: 'y'}).move(0, -3, 0)).sub(cyl(9, 30, {axis: 'y'}))`), { colour: 'accent' });
  m.item('sawmotor', 'motor-5055-400', at([0, -35, 0]), { link: 'elbow_l', rot: [0, a + 180, 0], fix: M4(4, 'fore_l') });
  m.d.links.saw = { on: 'elbow_l', type: 'spin', at: at([0, 8, 0]).map(r1), axis: [0, 1, 0] };
  m.item('sawhub', 'hub-8', at([0, 10.2, 0]), { link: 'saw', rot: [0, a, 0], fix: { type: 'clamp' } });
  m.part('sawsteel', 'saw', 's7', 'star(24, 59, 52).sub(circle(9.2), circle(8).ring(6, 36))', { thickness: 2 });
  Object.assign(m.d.items.at(-1), { at: at([0, 10.2 - 10 + 4.5 + 1, 0]).map(r1), rot: [90, a, 0], fix: M4(6, 'sawhub') });
  m.d.drives.d_saw = { type: 'direct', from: 'sawmotor', to: 'saw', hub: 'sawhub' };
  m.item('sawesc', 'esc-foc-50-12s', at([r1(-79 - (L - 134) / 2), -14.7, 0]), { link: 'elbow_l', rot: [90, a, 0], fix: { type: 'strap', to: ['fore_l'] } });
  // a guard over the back of the blade: the upper finger of the small hand
  m.part('guard', 'elbow_l', 'al7075', own([
    "cyl(68, 16, {axis: 'y'}).sub(cyl(62.5, 30, {axis: 'y'})).move(0, 8, 0).and(hull([0, 0, -8], [-120, 0, -30], [-120, 0, 160], [60, 0, 160], [0, 60, -8], [-120, 60, -30], [-120, 60, 160], [60, 60, 160]))",
    ".add(box(24, 6, 34).move(-74, 3, 4))"].join('\n')), { colour: 'base', fix: M4(3, 'fore_l') });
  m.part('sleeve', 'elbow_l', 'pa12', own([
    "const body = (g) => hull(cyl(33 - g, 52, {axis: 'y'}).move(0, -32, 0), cyl(31 - g, 28, {axis: 'y'}).move(" + (6 - L) + ", -20, 0))",
    "body(0).sub(body(2.4).move(0, 2.6, 0), body(2.4).move(0, 1.4, 0))",
    ".add(...[[" + (1 - L) + ", 22], [" + (1 - L) + ", -22], [-30, 28], [-30, -28]].map(([x, z]) => cyl(4.4, 14, {axis: 'y'}).move(x, -13, z).add(box(7, 14, 9).move(x, -13, z + Math.sign(z) * 4))).map((c) => c.and(body(0))))",
    ".sub(cyl(21, 30, {axis: 'y'}).move(0, -58, 0), slot(40, 4).extrude(80, {centre: true}).turn(90, 0, 0).move(-72, -30, 0).grid(1, 1, 3, 1, 1, 9))",
    ".sub(box(40, 40, 24).move(" + (-6 - L) + ", -26, 0))"].join('\n')), { infill: 100, colour: 'base', fix: M3(4, 'fore_l') });
  m.feed('board.out5', ['swing_l', 'elbow_l'], 14);
  m.lead('p_sawesc', 'board.out4', 'sawesc.in', 14);
  m.lead('ph_saw', 'sawesc.motor', 'sawmotor.leads', 16);
  m.signal('sawesc.signal');
}
