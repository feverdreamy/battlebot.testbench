// One hand, twenty numbers. The small gloves (drawn, or the stand-ins here) and the steel hands are bent by the same list, so whatever
// the little one does the big one can copy. The numbers and their order are those of the gloves in Siliconbox (render/ink.js):
//
//   index, middle, outer finger: [bend at the knuckle, curl along it, lean sideways, length]   thumb: [out, forward] where it starts,
//   [out, forward] where it ends, length   then: cup (outer knuckles come forward), wrist forward, wrist sideways
//
// Frame of a hand, in its own units: x towards the thumb, y along the fingers, z out of the palm. One unit is one metre in the steel hands.
import { Vector3 } from 'three';

const p = (index, middle, outer, thumb, cup = 0, wx = 0, wy = 0) => Float32Array.from(
  [...index, ...middle, ...outer, ...thumb, cup, wx, wy]
);

// a pose between two others
export const blend = (a, b, k, out = new Float32Array(20)) => {
  for (let i = 0; i < 20; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
};

export const POSES = {
  // as they come from the gloves
  open: p([.06, .22, .24, 1], [.02, .16, .0, 1], [.06, .24, -.26, 1], [.95, .30, .55, .22, 1]),
  loose: p([.32, .75, .13, 1], [.40, .85, .0, 1], [.46, .95, -.15, 1], [.85, .55, .30, .55, 1], .15),
  spread: p([-.06, .08, .46, 1], [-.08, .05, .0, 1], [-.06, .10, -.48, 1], [1.35, .12, 1.10, .0, 1]),
  point: p([.0, .06, .05, 1], [1.18, 2.2, .02, 1], [1.12, 2.2, -.04, 1], [.55, .95, -.55, .75, 1], .1),
  thumbs: p([1.10, 2.3, .03, 1], [1.12, 2.3, .0, 1], [1.12, 2.3, -.03, 1], [1.30, .10, 1.62, -.14, 1]),
  fist: p([1.10, 2.35, .04, 1], [1.12, 2.35, .0, 1], [1.12, 2.35, -.04, 1], [.60, 1.0, -.60, .72, 1], .1),
  flat: p([.02, .06, .05, 1], [.02, .05, .0, 1], [.03, .07, -.06, 1], [.42, .05, .12, .0, 1]),
  // holds that the big things need. Each closes on the size it is named after
  // (they are worked out below, by closing the hand on the thing)
};

// The point of the hand that is meant when somebody says "hold it there"
export const HOLD_AT = {
  open: [0, .2, .2], loose: [0, .3, .2], spread: [0, .2, .2], point: [.285, 1.05, 0], thumbs: [0, .2, .1], fist: [0, .3, .1],
  flat: [0, .02, .134]
};

// --- closing on a thing ----------------------------------------------------------------------------------------------
// A hold is the size of what is held. Instead of guessing angles, the hand is closed here on the cross-section of the thing, seen from the side of the
// hand (y along the fingers, z out of the palm): the bend of every finger that brings the most rubber to the surface without going into it.
export const ROOTS = [[.285, .20, 0], [0, .27, -.01], [-.285, .185, 0], [.27, -.16, .02]];
export const BONES = [[.32, .25, .27], [.35, .27, .28], [.30, .235, .255], [.24, .22, .25]];      // index, middle, outer, thumb
// from the middle of a bone to the face of its rubber
export const PAD = .098;
export const round = (y, z, r) => (a, b) => Math.hypot(a - y, b - z) - r;
export const block = (y0, y1, z0, z1, r = .03) => (a, b) => {
  const dy = Math.abs(a - (y0 + y1) / 2) - (y1 - y0) / 2 + r, dz = Math.abs(b - (z0 + z1) / 2) - (z1 - z0) / 2 + r;
  return Math.hypot(Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dy, dz), 0) - r;
};

function fit(root, bones, angles, thing) {                    // angles from +y towards +z. 0 is perfect
  let [y, z] = root, bad = 0; bones.forEach((l, k) => {
    const a = angles[k], c = Math.cos(a), s = Math.sin(a), long = k === 2 ? l - .03 : l;
    for (const q of [.2, .5, .8, 1]) {
      const Y = y + c * long * q, Z = z + s * long * q, gap = thing(Y, Z) - PAD;
      bad += gap < 0 ? 60 * gap * gap : (k === 2 ? 1.3 : .35) * Math.min(gap, .25) ** 2 * (q > .9 ? .6 : 1);
    }
    y += c * l; z += s * l;
  }); return bad;
}

function search(cost, [a0, a1], [b0, b1]) {
  let best = [Infinity, 0, 0];
  for (let pass = 0, w = 1; pass < 3; pass++, w *= .14) {
    const [, a, b] = best, A = pass ? [
      a - (a1 - a0) * w / 2, a + (a1 - a0) * w / 2
    ] : [a0, a1], B = pass ? [b - (b1 - b0) * w / 2, b + (b1 - b0) * w / 2] : [b0, b1];
    for (let i = 0; i <= 26; i++) for (let j = 0; j <= 26; j++) {
      const x = A[0] + (A[1] - A[0]) * i / 26, y = B[0] + (B[1] - B[0]) * j / 26, c = cost(x, y);
      if (c < best[0]) best = [c, x, y];
    }
  } return best;
}

export function close(thing, { lean = [.04, 0, -.04], side = [.0, -.1], reach = [0, 0, 0] } = {}) {
  const pose = new Float32Array(20); for (let f = 0; f < 3; f++) {
    const [, k, c] = search(
      (k_, c_) => fit(
        ROOTS[f].slice(1), BONES[f], [k_ + .10 * c_, k_ + .62 * c_, k_ + c_], (y, z) => thing(y - reach[f], z)
      ) + 1e-4 * c_ * c_,
      [-.6, 1.5], [0, 2.9]
    );
    pose.set([k, c, lean[f], 1], f * 4);
  }
  // the thumb comes from the other side: it starts out of the palm and bends towards the fingers
  const [, from, to] = search(
    (a, d) => fit(ROOTS[3].slice(1), BONES[3], [a - .16 * d, a - .58 * d, a - d], thing) + 1e-4 * d * d, [.3, 2.5], [.05, 2.2]
  );
  pose.set([side[0], from, side[1], from - to, 1], 12);
  return pose;
}

const hold = (name, at, thing, more) => {
  POSES[name] = close(thing, more);
  HOLD_AT[name] = at;
  POSES[name + 'Open'] = blend(POSES[name], POSES.spread, .55);
  for (const k of [2, 6, 10, 12, 14]) POSES[name + 'Open'][k] = POSES[name][k];
  HOLD_AT[name + 'Open'] = at;
};


// Where the balls of a stand-in glove go: 24 on the fingers, the palm, the cuff. Follows bend() of the drawn gloves
const KNUCKLES = [
  [.262, .165, 0], [.006, .235, -.012], [-.250, .150, 0]
], LENGTH = [.71, .77, .66], WIDE = [.150, .156, .146], STEPS = 5;
export const BALLS = 24 + 8;
export function balls(pose, side, put) {
  let k = 0;
  const at = (x, y, z, r) => put(k++, x * side, y, z, r), cup = pose[17];
  for (let f = 0; f < 3; f++) {
    const [knuckle, curl, lean, long] = pose.subarray(f * 4, f * 4 + 4), step = (LENGTH[f] * long) / STEPS;
    let [x, y, z] = KNUCKLES[f];
    z += cup * Math.abs(x) * .4;
    for (let i = 0; i <= STEPS; i++) {
      at(x, y, z, WIDE[f] + .02 * (i / STEPS));
      const q = knuckle + (curl * (i + .5)) / STEPS;
      x += Math.sin(lean) * Math.cos(q) * step; y += Math.cos(lean) * Math.cos(q) * step; z += Math.sin(q) * step;
    }
  }
  const step = (.60 * pose[16]) / STEPS;
  let x = .235, y = -.175, z = .05;
  for (let i = 0; i <= STEPS; i++) {
    at(x, y, z, .150 + (.026 * i) / STEPS);
    const u = (i + .5) / STEPS, a = pose[12] + (pose[14] - pose[12]) * u, b = pose[13] + (pose[15] - pose[13]) * u;
    x += Math.sin(a) * Math.cos(b) * step; y += Math.cos(a) * Math.cos(b) * step; z += Math.sin(b) * step;
  }
  for (
    const [X, Y] of [[.17, .05], [0, .08], [-.17, .04], [.13, -.12], [-.13, -.12], [.08, -.26], [-.08, -.26], [0, -.02]]
  ) at(X, Y, 0, .2);
}

// Which way the thumb points at its root and at its end
export function thumbWays(pose) {
  const way = (a, b) => new Vector3(Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b));
  return [way(pose[12], pose[13]), way(pose[14], pose[15])];
}

// The holds the build needs, and what they are for
// axles, beams, handles: 150 mm thick
hold('bar', [0, .27, .205], round(.27, .205, .078));
// barrels, motors, gas bottles
hold('drum', [0, .30, .425], round(.30, .425, .29), { lean: [.10, 0, -.10], side: [.35, .05] });
// a wheel from above, over the tread
hold('tyre', [0, .16, .13], block(.01, .31, .13, 1.6, .05), { lean: [.16, 0, -.16], side: [.1, -.1] });
// the head of a bolt, to turn it in
hold('chuck', [.02, .60, .34], block(.50, .70, .242, .438, .02), { lean: [-.24, 0, .24], side: [-.35, -.45] });
// the rim of a door, a bonnet, a sheet
hold('edge', [.02, .50, .24], block(.50, 1.9, .18, .30, .03), { side: [-.1, -.3] });
