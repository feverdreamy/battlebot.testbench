// Andiron, the first small mech of the house: the two-legged robot of the store, bought whole, and what a fighter makes of it.
//
//   mechOne() → the design in robots/house/mech-one.json        node robots/make/write.mjs one
//
// What was done to it: the right arm is new from the shoulder on (stronger lift and elbow, a haft, a flanged mace of tool steel), a curved shield
// is bolted on the left forearm, the printed shells in front of what works are aluminium now, and shoulders, knees and neck have plates where
// blows land. An andiron is the iron figure that stands in front of a fire: hence the grate, the embers behind it and the brass ball on its head.
import fs from 'node:fs';
import { COMPONENTS } from '../../core/catalog.js';
import { kitDesign } from '../../core/kits.js';
import { Draft, add, matrixOf, rotOf, swing, tidy as n, trio, turned } from '../../core/kits/draft.js';

const METAL = { colour: 'trim' }, PLATE = { colour: 'base' }, IRON = { colour: '#4a4d53' }, BRASS = { colour: null };
const M3 = (to, count = 4) => ({ type: 'bolts', n: count, size: 'M3', to: [to].flat() });
const M4 = (to, count = 4) => ({ type: 'bolts', n: count, size: 'M4', grade: '12.9', to: [to].flat() });
const CAN = (use) => { const { d, l, out } = COMPONENTS[use].shape; return { r: d / 2, l, out }; };
const TRUNK = 530.43, TOP = TRUNK + 195, HEAD = TOP + 44, OUTWARDS = 14;

export function mechOne() {
  const k = new Draft();
  k.d = kitDesign('humanoid');
  Object.assign(k.d, {
    name: 'Andiron', about: 'The iron man from in front of the fireplace. A mace for a right hand, a shield on the left arm, embers behind the grate. Walks up slowly, takes the blow on the shield and gives it back.',
    paint: { base: '#b4371b', accent: '#c79a3b', trim: '#212327' },
  });
  k.channel = Math.max(...k.d.wires.map((w) => Number(/^brain\.ch(\d+)$/.exec(w.from)?.[1] ?? 0)));
  const at = (id) => { const { at: place, rot, link, mirror } = k.d.items.find((i) => i.id === id); return { place, more: { ...(rot ? { rot } : {}), link, ...(mirror ? { mirror } : {}) } }; };
  /** Something drawn in the frame of a part that is there already */
  const beside = (id, use, like, more = {}) => { const { place, more: way } = at(like); k.item(id, use, place, { ...way, ...more }); };

  // what the plates and the shield leave of the way
  k.d.links.lift_l.limits = [-6, 66];
  k.d.links.elbow_l.limits = [-44, 22];
  trunk(k);
  head(k);
  for (const s of ['l', 'r']) leg(k, beside, s);
  boots(k, beside);
  strike(k);
  fuses(k);
  tuck(k);
  guard(k, beside);
  k.d.touches = k.d.touches.filter((pair) => !pair.includes('grip_r'));
  for (const b of ['hip_r', 'spread_r', 'frame']) if (!k.d.touches.some(([x, y]) => x === 'elbow_r' && y === b)) k.d.touches.push(['elbow_r', b]);
  k.d.mech.hands.handR = { link: 'elbow_r', at: null };
  k.d.mech.hands.handR.at = k.mace;
  const used = new Set(k.d.items.map((i) => i.use));
  for (const id of Object.keys(k.d.parts)) if (!used.has(id)) delete k.d.parts[id];
  k.d.donors = { humanoid: { kept: kitDesign('humanoid').items.map((i) => i.id).filter((id) => k.d.items.some((i) => i.id === id)) } };
  k.d.driver = { words: fs.readFileSync(new URL('./words-one.js', import.meta.url), 'utf8').replace(/\r/g, '') };
  return k.d;
}

const drop = (k, ids, links = []) => {
  const gone = new Set(ids);
  k.d.items = k.d.items.filter((i) => !gone.has(i.id));
  k.d.wires = k.d.wires.filter((w) => ![w.from, w.to].some((e) => gone.has(e.split('.')[0])));
  for (const [id, d] of Object.entries(k.d.drives)) if (gone.has(d.from)) delete k.d.drives[id];
  for (const l of links) delete k.d.links[l];
};

// ------------------------------------------------------------------ trunk

function trunk(k) {
  drop(k, ['chest', 'belly']);
  const front = 50;
  // three millimetres of 7075 with a keel, so that a blow slides off to a side, and a collar in front of the neck
  k.part('cuirass', 'al7075', [
    'const body = hull(box(4, 140, 112).move(2, 0, 0), box(30, 112, 56, {r: 9}).move(17, 0, 8), box(4, 8, 46).move(42, 0, 4))',
    'const inside = hull(box(2, 134, 106).move(3.6, 0, 0), box(26, 106, 50, {r: 6}).move(16, 0, 8), box(4, 4, 38).move(38, 0, 4))',
    'const collar = arc(73, -58, 58, 4).extrude(38).move(-50, 0, 44).sub(box(60, 170, 42).move(-30, 0, 41.4))',
    'body.add(collar).sub(inside, box(12, 114, 86))'].join('\n'), PLATE);
  k.item('chest', 'cuirass', [front, 0, TRUNK + 133], { fix: M3(['flank_l', 'flank_r'], 8) });
  k.part('collarband', 'brass', 'arc(73, -58, 58, 7).extrude(3)', BRASS);
  k.item('collarband', 'collarband', [0, 0, TRUNK + 133 + 82], { fix: { type: 'glue', to: ['chest'] } });
  // the grate, and behind it three lamps
  k.part('grate', 'al7075', [
    'hull(box(4, 138, 70).move(2, 0, 0), box(18, 112, 54, {r: 7}).move(13, 0, -6))',
    '  .sub(hull(box(2, 131, 63).move(3.4, 0, 0), box(13.2, 105, 47, {r: 5}).move(12, 0, -6)), box(12, 112, 46))',
    '  .sub(slot(27, 3.2).extrude(40, {centre: true}).turn(90, 0, 90).turn(90, 0, 0).move(20, 0, 4).grid(1, 7, 1, 1, 14, 1))'].join('\n'), METAL);
  k.item('belly', 'grate', [front, 0, TRUNK + 38], { fix: M3(['flank_l', 'flank_r'], 6) });
  k.part('apron', 'al7075', [
    '// hangs from the grate in front of the leads to the hips, narrow enough for the knees to come up beside it',
    'const outer = hull(box(3, 86, 3).move(1.5, 0, 29), box(3, 80, 3).move(13, 0, 6), box(3, 6, 3).move(18, 0, 6)).add(hull(box(3, 80, 3).move(13, 0, 6), box(3, 6, 3).move(18, 0, 6), box(3, 46, 3).move(13, 0, -78), box(3, 6, 3).move(16, 0, -78), box(3, 6, 3).move(13, 0, -94)))',
    'outer.sub(outer.move(-3, 0, 0)).add(box(3, 86, 10).move(1.5, 0, 32))'].join('\n'), IRON);
  k.item('apron', 'apron', [front + 22, 0, TRUNK - 33 + 20], { fix: M3(['belly'], 4) });
  let feed = 'board.out1';
  for (const [i, y] of [36, 3, -30].entries()) {
    const id = `ember${i + 1}`;
    k.item(id, 'light-red', [front + 15.5, y, TRUNK + 30], { rot: rotOf([0, 1, 0], [0, 0, 1]), fix: { type: 'glue', to: ['belly'] } });
    k.wire(`p_${id}`, feed, `${id}.in`, 26);
    feed = `${id}.in`;
  }
}

// ------------------------------------------------------------------ head: a helm with a slit for two eyes, holes to breathe, a brass ball

/** Across the lamp in the plane of the face: at right angles to its length and to the way it shines */
const square = (a, o) => [o[1] * a[2] - o[2] * a[1], o[2] * a[0] - o[0] * a[2], o[0] * a[1] - o[1] * a[0]].map((v) => n(v));
const PLAN = [[63, 0], [45, 45], [-20, 55], [-53, 36], [-53, -36], [-20, -55], [45, -45]];
function head(k) {
  drop(k, ['skull', 'visor', 'eyes', 'camera']);
  k.part('helm', 'al7075', [
    `const plan = (f, g) => poly(${JSON.stringify(PLAN)}).scale(f).grow(-g, 'sharp').extrude(1)`,
    'const bell = (g) => hull(plan(1, g).move(0, 0, -32), plan(1.02, g).move(0, 0, 26), plan(0.86, g).move(0, 0, 55 - g / 2), plan(0.5, g).move(0, 0, 69 - g))',
    'const floor = bell(0).and(box(200, 200, 6.4).move(0, 0, 3.2))',
    'const slits = [1, -1].map((s) => box(60, 25, 6).turn(s * 11, 0, 0).move(50, s * 25, 32))',
    'const breath = [1, -1].map((s) => cyl(2.1, 40, {axis: \'x\'}).grid(1, 4, 3, 1, 8, 8).move(56, s * 24, -13))',
    'const ridge = box(150, 7, 60).move(20, 0, 56).and(bell(-3)).sub(bell(1), cyl(16.5, 40).move(0, 0, 80))',
    'const nose = cyl(12, 12, {axis: \'x\'}).move(59.5, 0, 15.2)',
    `bell(0).sub(bell(2.6)).add(floor, ridge, nose)`,
    `  .sub(cyl(46.5, 60).move(0, 0, -30), cyl(5.5, 30).move(-30, 0, 0), hull(cyl(5.4, 1, {axis: 'x'}).move(53, 0, 15.2), cyl(8.6, 1, {axis: 'x'}).move(66, 0, 15.2)))`,
    '  .sub(...slits, ...breath)'].join('\n'), PLATE);
  k.item('skull', 'helm', [0, 0, HEAD], { link: 'neck' });
  k.item('camera', 'cam-smart', [39.5, 0, HEAD + 10.7], { link: 'neck', fix: { type: 'glue', to: ['skull'] } });
  k.signal('s_camera', 'camera.signal', 26, [[-43, 11, TOP - 2], [-38, 22, TOP + 20], [-31, 3, TOP + 42], [-30, 0, TOP + 58]]);
  // the eyes lie behind the slits, each along its half of the face
  const run = Math.hypot(18, 45), up = Math.sin(11 * Math.PI / 180), across = [-18 / run * Math.sqrt(1 - up * up), 45 / run * Math.sqrt(1 - up * up), up], out = [45 / run, 18 / run, 0], deep = 2.6 + 3.05;
  const spot = (y) => [63 - (18 / 45) * y - out[0] * deep, y - out[1] * deep, HEAD + 32 + (y - 25) * up];
  for (const [side, mirror] of [['l', {}], ['r', { mirror: 'y' }]]) k.item(`eye_${side}`, 'light-red', spot(27), { link: 'neck', rot: rotOf(across, square(across, out)), ...mirror, fix: { type: 'glue', to: ['skull'] } });
  k.part('bezel', 'brass', "cyl(12, 3, {axis: 'x'}).sub(cyl(9, 5, {axis: 'x'}))", BRASS);
  k.item('bezel', 'bezel', [67, 0, HEAD + 15.2], { link: 'neck', fix: { type: 'glue', to: ['skull'] } });
  k.wire('eyes', 'm_neck.power', 'eye_r.in', 24, undefined, [[-38, -22, TOP + 24], [-31, -3, TOP + 42], [-30, -2, TOP + 60], [10, -36, TOP + 70]]);
  k.wire('eyes2', 'eye_r.in', 'eye_l.in', 24, undefined, [[12, -20, TOP + 66], [12, 20, TOP + 66]]);
  k.part('finial', 'brass', 'poly([[0, 0], [15, 0], [15, 2.5], [6, 5], [4.5, 10], [8, 12.5], [8, 14.5], [4, 16.5], [0, 16.5]]).revolve().add(sphere(11.5).move(0, 0, 26))', BRASS);
  k.item('finial', 'finial', [0, 0, HEAD + 70], { link: 'neck', fix: M3('skull', 3) });
}

// ------------------------------------------------------------------ legs: the same drawings in metal, and a cup over each knee

const THIGH = 'hull(box(56, 56, 20, {r: 9}).move(12, 1, -46), box(60, 56, 20, {r: 9}).move(4, 1, -132))';
function leg(k, beside, s) {
  if (s === 'l') {
    for (const id of ['thighshell', 'shinshell', 'toecap']) k.d.parts[id] = { ...k.d.parts[id], material: 'al7075', colour: id === 'toecap' ? 'base' : IRON.colour, infill: undefined };
    for (const id of ['thighplate', 'shinplate']) k.d.parts[id] = { ...k.d.parts[id], colour: 'base' };
    Object.assign(k.d.parts.dot, { material: 'brass', colour: null });
    k.part('kneecop', 'al7075', [
      '// a cup round the front of the knee drive. Its upper edge is cut to lie on the shell of the thigh',
      "const cup = sphere(62).sub(sphere(58.8)).trim([0, 1, 0], -30).trim([0, -1, 0], -25).trim([1, 0, 0], 20)",
      'const front = hull([0, 0, 0], [200, 0, -48], [200, 0, 190]).add(box(1, 1, 1))',
      "const wedge = poly([[0, 0], [160, -40], [160, 150], [40, 150]]).extrude(80, {centre: true}).turn(90, 0, 0)",
      'const keel = box(8, 7, 90).move(62, 0, 8).and(sphere(65)).sub(sphere(60))',
      'const tab = box(6, 36, 34).move(38.5, 0, 57)',
      `cup.add(keel).and(wedge).add(tab).move(0, 0, -178).sub(${THIGH})`].join('\n').replace(/const front.*\n/, ''), PLATE);
  }
  beside(`kneecop_${s}`, 'kneecop', `thigh_${s}`, { fix: M3(`thighshell_${s}`) });
}

/**
 * The feet of an andiron stand wide. Out to the side and behind there is nothing in the way, so that is where they grow: 81 mm out from the ankle and
 * not 44, 104 back and not 88. That is what it has to lean on when it lifts the mace and when somebody hits it. A cap with three claws over the toes.
 */
// Thin leads that cross the hip in front of it, or between the thighs, are the first thing a saw finds, and one of them cut is an ankle that hears nobody any more. Here
// they go down behind the pelvis and behind the drive of the hip, into the shell of the thigh from the back, and on behind the drive of the knee: metal before them everywhere.
function tuck(k) {
  for (const s of [1, -1]) for (const [what, o] of [['s_knee', 10], ['s_ankle', 13], ['s_roll', 16]]) {
    const w = k.d.wires.find((x) => x.id === `${what}_${s > 0 ? 'l' : 'r'}`), low = w.via.findIndex(([, , z]) => z < 310);
    w.via = [[-18, o * s, 587.43], [-32, o * s, 551.43], [-34, o * s, 527.43], [-48, o * s, 483.43], [-56, 40 * s, 425], [-44, 58 * s, 365], [-16, 60 * s, 326], ...(low < 0 ? [] : [[-14, 50 * s, 278.52], ...w.via.slice(low + 2)])];
  }
}

function boots(k, beside) {
  const outline = 'hull(circle(26).move(-78, -4), circle(36).move(-68, 36), rect(60, 118, {r: 24}).move(104, 22))', D = -56;
  k.d.parts.foot = { material: 'al7075', colour: 'trim', code: `${outline}.extrude(5).move(0, 0, -61)\n  .add(hull(cyl(23, 6, {axis: 'x'}).move(98, 0, -18), box(6, 50, 4).move(98, 0, ${D})))` };
  k.d.parts.sole = { material: 'rubber', colour: 'trim', thickness: 5, code: `${outline}.sub(rect(4, 70).move(-20, 14), rect(4, 76).move(20, 16), rect(4, 82).move(60, 18), rect(4, 86).move(100, 22))` };
  k.d.parts.toecap = { material: 'al7075', colour: 'base', code: [
    `const cap = (g) => hull(cyl(42.5 - g, 10, {axis: 'x'}).move(84, 0, -18), box(56 - g, 112 - 2 * g, 10, {r: 4}).move(103, 22, ${D + 5} - g), box(12, 92 - 2 * g, 20, {r: 5}).move(124 - g, 22, ${D + 10} - g))`,
    `const claw = (y) => hull(sphere(10).move(118, y, ${D + 14}), sphere(8.5).move(130, y, ${D + 8}), sphere(3).move(141, y, ${D + 4}))`,
    'const roll = cyl(39.8, 70, {axis: \'x\'}).move(67, 0, -18).add(box(60, 58, 40).move(72, 0, -46))',
    `cap(0).add(claw(-12), claw(22), claw(56)).trim([0, 0, 1], ${D}).sub(roll, cap(3).trim([0, 0, 1], ${D + 4}))`].join('\n') };
  k.part('heel', 'al7075', [`const plan = ${outline}`, `plan.extrude(17).sub(plan.grow(-3).extrude(20).move(0, 0, 3)).and(box(50, 220, 60).move(-91, 20, 0)).trim([-0.272, 0, -0.962], 14.1).move(0, 0, ${D})`].join('\n'), PLATE);
  for (const s of ['l', 'r']) beside(`heel_${s}`, 'heel', `foot_${s}`, { fix: M3(`foot_${s}`) });
}

/** A strip fuse in the lead to each leg and each arm, on the walls of the trunk: a lead that is sawn through costs the limb and not the machine */
function fuses(k) {
  for (const [s, way] of [['l', 1], ['r', -1]]) for (const [limb, out, x] of [['turn', way > 0 ? 'out2' : 'out5', 17], ['swing', way > 0 ? 'out3' : 'out6', -17]]) {
    const id = `fuse_${limb}_${s}`, lead = k.d.wires.find((w) => w.id === `p_${limb}_${s}`);
    k.item(id, 'fuse-60', [x, way * (65 - 6), TRUNK + 60], { rot: rotOf([0, 0, 1], [-way, 0, 0]), fix: { type: 'strap', to: [`flank_${s}`] } });
    k.wire(`p_${id}`, `board.${out}`, `${id}.in`, lead.awg);
    lead.from = `${id}.out`;
  }
}

// ------------------------------------------------------------------ shoulders

/** A dome on the bracket behind the shoulder: over the drive that lifts the arm and over its plugs. In the frame of that bracket */
const dome = (R, back) => [
  `const cap = (r) => sphere(r).scale([1, 1, 1])`,
  `const cut = (it, low) => it.trim([0, ${n(-Math.sin(0.44))}, ${n(Math.cos(0.44))}], low).trim([0, 1, 0], -41)`,
  `cut(cap(${R}).sub(cap(${R - 2.8})), 0).add(cut(cap(${R + 2.2}).sub(cap(${R - 2.8})), 0).sub(cut(cap(${R + 4}), 7)))`,
  `  .add(box(6, 26, 26).move(${back - 3}, 8, 12).add(box(${n(R - 6 + back)}, 6, 18).move(${n((back - 6 - R + 8) / 2)}, 14, 14).and(cap(${R - 1}))))`].join('\n');

// ------------------------------------------------------------------ the right arm: swing as it was, everything after it stronger, a mace at its end

const ARM = { upper: 150, bend: 24, head: 250 };         // the haft is long enough to come down on somebody who is half as high
function strike(k) {
  const old = ['bracket', 'm_lift', 'upper', 'pad', 'dot_shoulder', 'm_twist', 'humerus', 'm_elbow', 'forearm', 'elbowpad', 'dot_elbow', 'gauntlet', 'palm', 'm_grip', 'fingers', 'knuckle', 'knucklepad'].map((i) => `${i}_r`);
  drop(k, old, ['lift_r', 'twist_r', 'elbow_r', 'grip_r']);
  const s = -1, at = [0, -71, TRUNK + 141], j = CAN('joint-25'), t = CAN('joint-9'), id = (name) => `${name}_r`, { upper, bend, head: far } = ARM;
  const middle = 6 + 3 + j.r, wall = -j.l / 2 - 3, face = wall + j.l + j.out, axis = add(at, [0, s * middle, 0]);
  const main = k, put = (to, name, link, origin, deg = 0, more = {}) => to.item(id(name), name, [origin[0], Math.abs(origin[1]), origin[2]], { link, ...(deg ? { rot: [0, n(deg), 0] } : {}), mirror: 'y', ...more });
  const out1 = [-25.5, s * 64, at[2] - 78];
  k.part('bracket2', 'al7075', [
    `hull(cyl(25, 6, {axis: 'y'}), box(6, 6, 56).move(${n(wall - 3)}, 0, 0)).move(0, ${n(3 - middle)}, 0)`,
    `  .add(box(6, ${n(middle + 24)}, 56, {r: 2}).move(${n(wall - 3)}, ${n((24 - middle) / 2)}, 0))`].join('\n'), METAL);
  k.item(id('bracket'), 'bracket2', [axis[0], -axis[1], axis[2]], { link: id('swing'), mirror: 'y' });
  let power = k.joint({ id: id('lift'), use: 'joint-25', on: id('swing'), held: id('bracket'), tip: add(axis, [face, 0, 0]), out: [1, 0, 0], plugs: [0, 0, 1], axis: [1, 0, 0], limits: [-70, 6], feed: 'm_swing_r.power', awg: 16,
    by: [out1, [-50, s * 92, at[2] - 24], [-50, s * 110, at[2] + 26]], sby: [out1, [-50, s * 98, at[2] - 24], [-50, s * 116, at[2] + 26]] });
  k = new Draft(); k.channel = main.channel;
  const top = -(j.r + 9), pt = (name, code, more) => k.part(name, 'al7075', code, more);
  pt('upper2', [
    `hull(cyl(26, 6, {axis: 'x'}).move(${n(face + 3)}, 0, 0), box(6, 56, 6).move(${n(face + 3)}, 0, ${n(top + 3)}))`,
    `  .add(hull(box(6, 56, 6).move(${n(face + 3)}, 0, ${n(top + 3)}), cyl(30, 6).move(0, 0, ${n(top + 3)})))`].join('\n'), METAL);
  put(k, 'upper2', id('lift'), axis);
  k.part('pad2', 'al7075', "hull(cyl(30, 4, {axis: 'x'}).move(2, 0, 0), cyl(27, 8, {axis: 'x'}).move(4, 0, 0)).sub(cyl(13.3, 6, {axis: 'x'}).move(8, 0, 0))", PLATE);
  put(k, 'pad2', id('lift'), add(axis, [face + 6, 0, 0]), 0, { fix: M3(id('upper2')) });
  k.item('dot_shoulder_r', 'dot', [axis[0] + face + 6 + 6.5, Math.abs(axis[1]), axis[2]], { link: id('lift'), rot: [0, 90, 0], mirror: 'y', fix: { type: 'glue', to: [id('pad2')] } });
  const flange = top - t.l - t.out;
  power = k.joint({ id: id('twist'), use: 'joint-9', on: id('lift'), held: id('upper2'), tip: add(axis, [0, 0, flange]), out: [0, 0, -1], plugs: [-1, 0, 0], axis: [0, 0, 1], limits: [-56, 90], feed: power, awg: 16 });
  pt('humerus2', [
    `hull(cyl(26, 6).move(0, 0, ${n(flange - 3)}), box(50, 6, 6).move(0, ${n(-j.l / 2 - 3)}, ${n(flange - 3)}))`,
    `  .add(hull(box(50, 6, 6).move(0, ${n(-j.l / 2 - 3)}, ${n(flange - 3)}), cyl(33, 6, {axis: 'y'}).move(0, ${n(-j.l / 2 - 3)}, ${-upper})))`].join('\n'), METAL);
  put(k, 'humerus2', id('twist'), axis);
  const elbow = add(axis, [0, 0, -upper]), out = j.l / 2 + j.out;
  k.joint({ id: id('elbow'), use: 'joint-25', on: id('twist'), held: id('humerus2'), tip: add(elbow, [0, s * out, 0]), out: [0, s, 0], plugs: [-1, 0, 0], axis: [0, 1, 0], limits: [-(114 - bend), bend - 2], feed: power, awg: 16 });
  // the forearm: a cheek on the flange of the elbow, a shelf, a socket for the haft
  pt('socket', [
    `hull(cyl(29, 7, {axis: 'y'}).move(0, ${out + 3.5}, 0), box(38, 7, 10).move(0, ${out + 3.5}, -67))`,
    `  .add(hull(box(38, 7, 10).move(0, ${out + 3.5}, -67), box(38, 30, 10).move(0, 0, -67)), cyl(18.5, 38).move(0, 0, -82))`,
    '  .sub(cyl(11, 90).move(0, 0, -100))'].join('\n'), METAL);
  put(k, 'socket', id('elbow'), elbow, -bend);
  // put in from above: its flange lies on the shelf, the bore of the socket holds it straight
  k.part('haft', 'steel-4340', `cyl(11, ${far - 57 + 34}).sub(cyl(7, 200)).add(cyl(11, 14).move(0, 0, ${-(far - 57 + 34) / 2 + 7}), box(36, 30, 5, {chamfer: 1}).move(0, 0, ${(far - 57 + 34) / 2 - 2.5}))`, { colour: null });
  const along = (d) => add(elbow, swing([0, 0, -d], -bend));
  put(k, 'haft', id('elbow'), along((57 + far + 34) / 2), -bend, { fix: M4(id('socket')) });
  k.part('mace', 's7', [
    '// seven flanges on a sleeve, each drawn out to a point: whichever way it lands, a point comes first, and a point goes through a shell where an edge only slams it',
    'const flange = poly([[12, -36], [24, -34], [33, -16], [52, -2], [34, 14], [27, 34], [12, 38]]).extrude(8.6, {centre: true}).turn(90, 0, 0)',
    'cyl(16, 80).add(flange.ring(7, {axis: \'z\'})).add(cone(16, 26).turn(180, 0, 0).move(0, 0, -53)).sub(cyl(11, 80).move(0, 0, 6))'].join('\n'), { colour: null });
  put(k, 'mace', id('elbow'), along(far), -bend, { fix: [{ type: 'press', to: [id('haft')] }, { type: 'weld', length: 60, to: [id('haft')] }] });
  k.part('cuff', 'al7075', [
    `const cone1 = (g) => hull(rect(66, ${n(out + 46)}, {r: 12}).grow(-g).extrude(4).move(0, ${n((out - 20) / 2)}, -52 + g), rect(46, ${n(out + 40)}, {r: 12}).grow(-g).extrude(4).move(0, ${n((out - 20) / 2)}, -108 - g))`,
    `cone1(0).sub(cone1(2.6)).sub(cyl(48, 200, {axis: 'y'})).add(box(34, 8, 16).move(0, ${n(out + 11)}, -64).and(cone1(0)))`].join('\n'), PLATE);
  put(k, 'cuff', id('elbow'), elbow, -bend, { fix: M3(id('socket'), 3) });
  k.part('elbowpad2', 'al7075', "hull(cyl(27, 3, {axis: 'y'}).move(0, 1.5, 0), cyl(23, 7, {axis: 'y'}).move(0, 3.5, 0)).sub(cyl(13.3, 6, {axis: 'y'}).move(0, 7, 0))", PLATE);
  put(k, 'elbowpad2', id('elbow'), add(elbow, [0, s * (out + 7), 0]), 0, { fix: M3(id('socket')) });
  k.item('dot_elbow_r', 'dot', [elbow[0], Math.abs(elbow[1]) + out + 7 + 5.6, elbow[2]], { link: id('elbow'), rot: [-90, 0, 0], mirror: 'y', fix: { type: 'glue', to: [id('elbowpad2')] } });
  // the dome over the shoulder turns with the bracket and not with what hangs on `lift`
  const turn = [s * OUTWARDS, 0, 0], held = axis.map((v, i) => v - turned(matrixOf(turn), axis)[i]), hung = (x, y, z) => add(axis, turned(matrixOf(turn), [x, s * y, z]));
  main.include(k, { at: held, rot: turn });
  main.channel = k.channel;
  main.mace = trio(add(axis, turned(matrixOf(turn), add([0, 0, -upper], swing([0, 0, -far], -bend)))));
  main.part('pauldron2', 'al7075', dome(80, wall - 6), PLATE);
  main.item('pauldron_r', 'pauldron2', [axis[0], -axis[1], axis[2]], { link: id('swing'), mirror: 'y', fix: M3(id('bracket'), 3) });
  const by = (wire, ...via) => { main.d.wires.find((w) => w.id === id(wire)).via = via.map(trio); };
  by('p_twist', [-50, s * 110, at[2] + 26], hung(-50, -2, -38)); by('s_twist', out1, hung(-52, -12, -62));
  by('p_elbow', hung(-58, 2, -106)); by('s_elbow', out1, hung(-56, -14, -76), hung(-57, -8, -120));
}

// ------------------------------------------------------------------ the left arm: a shield on the forearm, a dome over the shoulder

function guard(k, beside) {
  drop(k, ['knuckle_l', 'knucklepad_l'], []); k.d.links.grip_l.limits = [-78, 25];          // this hand is behind a shield and does not box
  k.d.parts.gauntlet = { ...k.d.parts.gauntlet, material: 'al7075', colour: 'base', infill: undefined };
  k.part('pauldron', 'al7075', dome(75, -28), PLATE);
  beside('pauldron_l', 'pauldron', 'bracket_l', { fix: M3('bracket_l', 3) });
  const y = 47, R = 260, OUTLINE = '[[-88, 58], [-60, 66], [0, 70], [60, 66], [88, 58], [86, -40], [62, -112], [0, -176], [-62, -112], [-86, -40]]';
  const curve = (off, t) => `arc(${n(R + off + t / 2)}, 60, 120, ${t}).extrude(300).move(0, ${y - R}, -200)`;
  k.part('shieldmount', 'al6061', 'box(32, 40, 58).move(0, 51, -76).sub(box(20, 100, 46).move(0, 51, -76)).add(box(32, 4, 58).move(0, 33, -76), box(32, 8, 58).move(0, 43, -76))'
    + `.sub(${`cyl(${R}, 300).move(0, ${y - R}, 0)`}.turn(0, 0, 0).sub(cyl(${R}, 300).move(0, ${y - R}, 0)))`, METAL);
  k.d.parts.shieldmount.code = `box(32, ${y - 31}, 58).move(0, ${(y + 31) / 2}, -76).and(cyl(${R}, 400).move(0, ${y - R}, 0)).sub(box(18, 100, 34).move(0, 40, -76))`;
  beside('shieldmount', 'shieldmount', 'forearm_l', { fix: M4('forearm_l') });
  k.part('shield', 'al7075', `${curve(0, 4)}.and(poly(${OUTLINE}).round(6).extrude(200, {centre: true}).turn(90, 0, 0).move(0, 40, -10))`, PLATE);
  beside('shield', 'shield', 'forearm_l', { fix: M4('shieldmount') });
  k.part('flame', 'brass', [
    'const f = path([[0, -46], [-26, -34], [-34, -8], [-22, 14], [-14, 2], [-6, 24], [-2, 52], [18, 22], [32, -6], [26, -34]], {smooth: true, closed: true})',
    'const core = path([[0, -36], [-14, -26], [-12, -10], [0, 14], [13, -10], [14, -26]], {smooth: true, closed: true})',
    `${curve(4, 2)}.and(f.sub(core).extrude(200, {centre: true}).turn(90, 0, 0).move(0, 40, 4))`].join('\n'), BRASS);
  beside('flame', 'flame', 'forearm_l', { fix: { type: 'glue', to: ['shield'] } });
}
