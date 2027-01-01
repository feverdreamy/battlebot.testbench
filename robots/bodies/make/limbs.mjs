// Ways to build a leg or an arm out of joint drives and plates. Each is a different construction; a body says where its joints are and what sits in them.
// s: +1 left, -1 right. All in the frame of the robot at rest.
import { J, bone, disc, hull, slab, union } from './kit.mjs';

const wayY = (s) => (s > 0 ? '+y' : '-y');

/**
 * What hangs below a hip that turns about y: thigh plate outside, knee drive behind it, shin plate inside, ankle drive on that, then the foot.
 * hip, knee, ankle: [x, z]; Y: the middle of the pitch drive; yo: how far out of Y the flange of the hip is.
 * use: { knee, ankle, foot }: without ankle the shin ends in a pad, without foot the sole does not tilt sideways.
 */
export function below(m, s, id, { hip, knee, ankle, Y, yo, r0, use, t = 6, sole, knees = [-5, 135], ankles = [-55, 55], metal = 'al7075', lift = 10, footOut = 'front', holes = 2, shinHoles = holes, pad = [36, 30], plugs = {}, rolls = [-28, 28], outer = 0 }) {
  const K = J(use.knee), y = (v) => Y + s * v;
  m.part(id('thigh'), id('hip'), metal, bone(hip, knee, r0, 0.42 * K.d, y(yo), y(yo + t), holes));
  m.joint(id('knee'), id('hip'), use.knee, [knee[0], Y, knee[1]], wayY(-s), K.reach - yo, knees, { held: id('thigh'), plug: plugs.knee ?? '+z' });
  const yi = yo - K.reach;                                                                                  // inner face of the knee's flange
  if (!use.ankle) {
    const [fx, fz] = ankle;
    m.part(id('shin'), id('knee'), metal, union(bone(knee, [fx, fz + 14], 0.36 * K.d, 13, y(yi), y(yi - t), shinHoles), slab(fx - pad[0] / 2 + 2, y(yi), fz, fx + pad[0] / 2 - 2, y(yi + pad[1] - t), fz + t)));
    m.part(id('pad'), id('knee'), 'rubber', slab(fx - pad[0] / 2, y(yi - t), fz - 16, fx + pad[0] / 2, y(yi + pad[1] - t), fz, 5), { to: id('shin'), size: 'M4', n: 3 });
    return { yi };
  }
  const A = J(use.ankle);
  m.part(id('shin'), id('knee'), metal, bone(knee, ankle, 0.36 * K.d, 0.36 * A.d, y(yi), y(yi - t), shinHoles));
  m.joint(id('ankle'), id('knee'), use.ankle, [ankle[0], Y, ankle[1]], wayY(s), yi + A.reach, ankles, { held: id('shin'), plug: plugs.ankle ?? '+z' });
  const ya = yi + A.reach, [b, f, inn, out] = sole, [ax, az] = ankle;
  if (!use.foot) {                                                                                          // one plate down from the flange, and the sole screwed under it
    m.sole(id('foot'), id('ankle'), [ax + b, ax + f], [y(outer - inn), y(outer + out)], { lift, t, material: metal, more: [slab(ax - 24, y(ya), lift, ax + 24, y(ya + t), az + 0.4 * A.flange + 4)] });
    return { yi, ya };
  }
  const F = J(use.foot), dir = footOut === 'front' ? 1 : -1, near = ax + dir * (A.r + 1), bw = 0.4 * F.d;
  m.part(id('hock'), id('ankle'), metal, union(slab(ax - dir * 0.28 * A.d, y(ya), az - 0.28 * A.d, near + dir * t, y(ya + t), az + 0.28 * A.d), slab(near, y(-bw), az - bw, near + dir * t, y(ya + t), az + bw)));
  m.joint(id('foot'), id('ankle'), use.foot, [ax, Y, az], dir > 0 ? '+x' : '-x', A.r + 1 + t + F.reach, rolls, { held: id('hock'), plug: plugs.foot ?? '+z' });
  const toe = near + dir * (t + F.reach);
  m.sole(id('sole'), id('foot'), [ax + b, ax + f], [y(outer - inn), y(outer + out)], { lift, t, material: metal, more: [slab(toe, Y - 0.32 * F.d, lift, toe + dir * t, Y + 0.32 * F.d, az + 0.3 * F.d)] });
  return { yi, ya, toe };
}

/** Hip whose first joint swings the leg sideways: its drive lies along x on a bulkhead of the body. dir +1: bulkhead behind the leg. Returns where that has to stand. */
export function rollHip(m, s, id, { on = 'frame', held, hip, Y, use, t = 7, metal = 'al7075', spread = 40, swing = [-110, 50], dir = 1, inside = true, plugs = {} }) {
  const R = J(use.roll), P = J(use.pitch), [x, z] = hip, near = x - dir * (P.r + 1), face = near - dir * t, side = inside ? -1 : 1, y = (v) => Y + s * v, q = 0.36 * P.d;
  const lim = s > 0 ? [-18, spread] : [-spread, 18];
  m.joint(id('spread'), on, use.roll, [x, Y, z], dir > 0 ? '+x' : '-x', -(P.r + 1 + t), lim, { held, plug: plugs.roll ?? '+z' });
  const h = P.l / 2;
  m.part(id('hipbox'), id('spread'), metal, union(slab(face, y(side * (h + t)), z - q, near, y(-side * Math.max(0.3 * R.d, 20)), z + q), slab(face, y(side * h), z - q, x + 0.3 * P.d, y(side * (h + t)), z + q)));
  m.joint(id('hip'), id('spread'), use.pitch, [x, Y, z], wayY(-side * s), h + P.out, swing, { held: id('hipbox'), plug: plugs.pitch ?? '+z' });
  return { yo: h + P.out, bulkhead: face - dir * R.reach, r0: 0.4 * P.d };
}
export const wall = (use, hipX, t = 7, dir = 1, pitch = use.pitch) => hipX - dir * (J(pitch).r + 1 + t + J(use.roll).reach);

/**
 * Hip of three joints under a deck: turn, sideways, forwards, all three axes through one point. The deck is screwed on the back of the turning drive:
 * its underside belongs at `deck` (returned). dir +1: the drive for sideways lies behind the hip, -1: before it (for knees that point back).
 */
const overhead = (use) => { const R = J(use.roll), P = J(use.pitch); return Math.max(R.r, Math.hypot(P.r, P.l / 2 + P.out)) + 3; };        // the pitch drive swings sideways under there, corners and all
export const deckOver = (use, z, t) => z + overhead(use) + t + J(use.turn).reach;
export function turnHip(m, s, id, { on = 'frame', held, hip, Y, use, t = 7, metal = 'al7075', spread = 40, yaw = 40, swing = [-100, 50], plugs = {}, dir = 1 }) {
  const R = J(use.roll), P = J(use.pitch), [x, z] = hip, y = (v) => Y + s * v, low = z + overhead(use), top = low + t, face = x - dir * (P.r + 1 + t), back = face - dir * R.reach, h = P.l / 2, q = 0.34 * P.d, w = 0.36 * R.d;
  m.joint(id('turn'), on, use.turn, [x, Y, z], '-z', z - top, [-yaw, yaw], { held, plug: plugs.turn ?? '+x' });
  m.part(id('hipz'), id('turn'), metal, union(slab(back - dir * t, y(-w), low, x + dir * 0.42 * J(use.turn).d, y(w), top), slab(back - dir * t, y(-w), z - w, back, y(w), top)));
  m.joint(id('spread'), id('turn'), use.roll, [x, Y, z], dir > 0 ? '+x' : '-x', -(P.r + 1 + t), s > 0 ? [-16, spread] : [-spread, 16], { held: id('hipz'), plug: plugs.roll ?? wayY(s) });
  m.part(id('hipx'), id('spread'), metal, union(slab(face, y(-h - t), z - q, face + dir * t, y(Math.max(0.36 * R.d, 0.5 * h)), z + q), slab(face, y(-h - t), z - q, x + dir * 0.32 * P.d, y(-h), z + q)));
  m.joint(id('hip'), id('spread'), use.pitch, [x, Y, z], wayY(s), h + P.out, swing, { held: id('hipx'), plug: plugs.pitch ?? '+x' });
  return { yo: h + P.out, r0: 0.4 * P.d };
}

/** An arm of three joints: forwards, out, elbow. x, z: shoulder, y0: the face it is screwed to. end(m, link, [x, y, z], s, id): what it ends in */
export function arm(m, s, id, { on, held, x, z, y0, use, t = 5, upper, fore, metal = 'al7075', end, swing = [-170, 60], bends = [-135, 5], out = 100, holes = 1 }) {
  const P = J(use.pitch), R = J(use.roll), E = J(use.elbow), y1 = y0 + P.reach, Y = y1 + t + R.r + 1, y = (v) => s * v, ze = z - upper, hr = R.l / 2, he = E.l / 2;
  m.joint(id('swing'), on, use.pitch, [x, 0, z], wayY(s), y1, swing, { held, plug: '+z' });
  m.part(id('shoulder'), id('swing'), metal, union(slab(x - hr - t, y(y1), z - 0.32 * R.d, x + hr, y(y1 + t), z + 0.32 * R.d), slab(x - hr - t, y(y1), z - 0.32 * R.d, x - hr, y(Y + 0.3 * R.d), z + 0.32 * R.d)));
  m.joint(id('lift'), id('swing'), use.roll, [x, y(Y), z], '+x', hr + R.out, s > 0 ? [-12, out] : [-out, 12], { held: id('shoulder'), plug: '+z' });
  const xf = x + hr + R.out, top = ze + E.r + 2;
  m.part(id('upper'), id('lift'), metal, union(slab(xf, y(Y - 0.27 * R.d), top, xf + t, y(Y + 0.27 * R.d), z + 0.3 * R.flange + 6), slab(x - 0.25 * E.d, y(Y - he - t), top, xf + t, y(Y + 0.27 * R.d), top + t), slab(x - 0.3 * E.d, y(Y - he - t), ze - 0.3 * E.d, x + 0.3 * E.d, y(Y - he), top + t)));
  m.joint(id('elbow'), id('lift'), use.elbow, [x, y(Y), ze], wayY(s), he + E.out, bends, { held: id('upper'), plug: '-x' });
  end(m, id('elbow'), { s, id, x, Y, z: ze - fore, ze, yf: Y + he + E.out, t, r: 0.36 * E.d, y, metal, holes });
  return { Y, ze };
}

/** Fist: the plate of the forearm with a block at its end */
export const fist = (material = 'al7075', a = 44, h = 46, inn = 20) => (m, link, { id, x, Y, z, ze, yf, t, r, y, metal, holes }) => {
  m.part(id('fore'), link, metal, bone([x, ze], [x, z], r, 0.7 * r, y(yf), y(yf + t), holes));
  m.part(id('fist'), link, material, slab(x - a / 2, y(Y - inn), z - h * 0.7, x + a / 2, y(yf), z + h * 0.3, 6), { to: id('fore'), n: 4 });
};
export { J, bone, disc, hull, slab, union };
