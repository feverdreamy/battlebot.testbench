// Company for the drive: a bear, a dog, a gnome, a dancer, a dinosaur, a skull, a cactus. Drawn a hundred high, x to where they
// look.
import { add, blend, clamp, cross, hash, mix, sub, unit } from '../maker.js';
import { ball, brick, cut, egg, grow, gut, join, limb, mirrored, torus } from './blob.js';
import {
  curve, drawNet, fibre, glue, hundred, lerp, list, loft, mouldLine, netOf, plush, ring, screw, sculpt, shaded, smooth, standing,
  stitches, strandOf, surface, thread, tie, touch, wobble
} from './form.js';
import { blossom } from './ears.js';
import { bowOf } from './ribbon.js';

const { PI, abs, cos, exp, hypot, max, min, round, sign, sin, sqrt } = Math, TAU = 2 * PI;
const doll = (k, s, draw) => standing(k, () => hundred(k, s.size, () => draw(k)));
/** A belt round a body at some height, as tight as a cable tie is */
const girdle = (body, z, { tilt = 0, far = 70, n = 36, out = 0.4 } = {}) => ring(n, (a) => {
  const c = [0, 0, z], w = [far * cos(a), far * sin(a), z + tilt * far * cos(a)], hit = touch(body, w, c);
  return add(hit.at, hit.n, out);
});
const eyeOf = (k, kind, at, out, r) => k.on({ at, out, up: [0, 0, 1] }, () => {
  if (kind === 'cross') {
    for (const t of [45, -45])
      k.turned(
        'z', t,
        () => k.lock(
          [[-r * 1.2, 0, r * 0.1], [0, 0, r * 0.28], [r * 1.2, 0, r * 0.1]], r * 0.42, { stuff: 'wool', colour: '#1a1512' },
          { flat: 0.9 }
        )
      );
    return;
  }
  if (kind === 'buttons') {
    k.lathe(
      [[0, 0], [r * 1.12, 0], [r * 1.2, r * 0.16], [r * 1.08, r * 0.36], [r * 0.82, r * 0.24], [0, r * 0.24]],
      { stuff: 'lacquer', colour: '#20140e' }, { crease: 50 }
    );
    if (k.near)
      for (const [x, y] of [[-1, -1], [1, 1]])
        thread(
          k, [x * r * 0.32, y * r * 0.32, r * 0.24], [-x * r * 0.32, y * r * 0.32, r * 0.24], [0, 0, 1], r * 0.09,
          { stuff: 'wool', colour: '#e8dcc0' }
        );
    return;
  }
  k.lathe(
    [[r, -r * 0.4], [r, 0], [r * 0.92, r * 0.38], [r * 0.7, r * 0.7], [r * 0.38, r * 0.9], [0, r * 0.97]],
    { stuff: 'lacquer', colour: '#0e0b0a' }, { crease: 85, bevel: 0 }
  );
});

export const dolls = {
  // Sewn from two sheets of plush, stuffed with whatever was over. Held by a cable tie, which he does not mind
  teddy(k, s) {
    const { pose, eyes, tie: neck } = s.takes, [fur, pale, silk = '#c8141f'] = s.colours;
    doll(k, s, () => {
      const wave = pose === 'wave', flop = pose === 'flop', hx = flop ? 9 : 3, hz = flop ? 60 : 66,
        up = (y) => (
          wave && y > 0 ? [[4, 17, 45], [6, 34, 62], [8, 41, 78]] : flop ? [[4, 18, 42], [15, 25, 24], [27, 27, 9]]
            : [[4, 18, 44], [15, 25, 34], [23, 19, 27]]
        ),
        head = join(
          5, egg([hx, 0, hz], [19, 21, 18.5]), egg([hx + 15, 0, hz - 6], [10, 11, 8.5]),
          ...[-1, 1].map((y) => egg([hx - 2, y * 17, hz + 15], [4.6, 8.6, 8.6]))
        ),
        limbs = (x, y, z) => {
          const side = y < 0 ? -1 : 1, q = up(side);
          return min(
            limb([q[0][0], side * q[0][1], q[0][2]], [q[1][0], side * q[1][1], q[1][2]], 7.6, 7.4)(x, y, z),
            limb([q[1][0], side * q[1][1], q[1][2]], [q[2][0], side * q[2][1], q[2][2]], 7.4, 7.9)(x, y, z)
          );
        },
        legs = mirrored(
          join(4, limb([8, 13, 12], [33, 19, 9.6], 10.5, 9), egg([37, 19.5, 13], [6.6, 9.6, 12]))
        ), torso =
          egg([0, 0, 27], [18, 20, 26]), body = join(3.5, torso, head, limbs, legs), solid = (x, y, z) => max(body(x, y, z), -z),
        tint = ([x, y, z]) => {
          const muzzle = hypot(x - hx - 19, y * 0.85, (z - hz + 6) * 1.1) < 12,
            ear = x > hx + 0.4 && hypot(abs(y) - 17, z - hz - 15) < 5.8, sole = x > 40.5,
            belly = x > 8 && hypot(y, (z - 26) * 0.75) < 12;
          return muzzle || ear || sole ? pale : belly ? blend(fur, pale, 0.35) : fur;
        };
      plush(
        k, solid,
        {
          colour: tint, deep: 2.7, hair: 0.85, layers: k.fine(4, 2), box: [[-26, -52, -1], [52, 52, 96]], cell: 4.2, name: `teddy|${pose}`
        }
      );
      const face = (y, z) => touch(body, [70, y, hz + z], [hx, y * 0.5, hz + z * 0.6]);
      for (const y of [-1, 1]) { const f = face(y * 8, 4.4); eyeOf(k, eyes, add(f.at, f.n, 1.8), f.n, 2.5); }
      const nose = face(0, -2.2);
      k.on({ at: add(nose.at, nose.n, 1.7), out: [1, 0, 0.35], up: [0, 0, 1] }, () => {
        k.prism(
          [[[-3.6, 1.9, 1.2], [3.6, 1.9, 1.2], [0.6, -2.4, 0.6], [-0.6, -2.4, 0.6]]], -1, 1.1, { stuff: 'felt', colour: '#2a1a14' },
          { bevel: 0.7 }
        );
        if (k.near)
          for (let i = -3; i <= 3; i++)
            thread(k, [i * 0.95, 1.7, 1.1], [i * 0.42, -2.0, 1.1], [0, 0, 1], 0.42, { stuff: 'wool', colour: '#1f130f' });
      });
      const mouth = list(9, (i, t) => { const y = (t - 0.5) * 9, f = face(y, -8.6 + 0.13 * y * y); return add(f.at, f.n, 2.1); });
      k.lock(mouth, 1.1, { stuff: 'wool', colour: '#1f130f' }, { flat: 0.8 });
      {
        const a = face(0, -5.2), b = face(0, -8.4);
        k.lock([add(a.at, a.n, 2), add(b.at, b.n, 2)], 1.1, { stuff: 'wool', colour: '#1f130f' }, { flat: 0.8 });
      }
      // the seam down his front, closed by hand and in a hurry
      const front = list(12, (i, t) => {
        const f = touch(body, [60, 1.2 * sin(i * 2), mix(12, 44, t)], [0, 0, mix(14, 40, t)]);
        return add(f.at, f.n, 2.2);
      });
      stitches(
        k, front, { stuff: 'wool', colour: shaded(fur, -0.5) }, { long: 2.2, gap: 1.5, r: 0.34, normal: [1, 0, 0.1], slant: 0.35 }
      );
      if (neck)
        k.on(
          { at: add(touch(body, [60, 0, hz - 19], [0, 0, hz - 19]).at, [2.4, 0, 0]), out: [1, 0, 0.15], up: [0, 0, 1] },
          () => bowOf(k, 26, silk)
        );
      tie(
        k,
        girdle(torso, flop ? 17 : 15, { tilt: 0.12, out: 2.4 }).slice(18).concat(
          girdle(torso, flop ? 17 : 15, { tilt: 0.12, out: 2.4 }).slice(0, 19)
        ),
        3, { long: 9 }
      );
    });
  },

  // Flocked papier mâché, the head on a hook and a counterweight. It has been saying yes since the car was new
  'nodding-dog'(k, s) {
    const { breed } = s.takes, { spots } = s.takes, [coat, pale, collar = '#c8141f'] = s.colours,
      B = {
        beagle: { snout: 17, wide: 9, ear: 'hang', leg: 1 }, dachshund: { snout: 25, wide: 7, ear: 'hang', leg: 0.55 },
        bulldog: { snout: 10, wide: 14, ear: 'fold', leg: 0.8 }, shepherd: { snout: 21, wide: 8, ear: 'up', leg: 1 }
      }[breed];
    doll(k, s, () => {
      const L = breed === 'dachshund' ? 1.35 : 1, chest = [14 * L, 0, 32 * (0.6 + 0.4 * B.leg)],
        neck = [16 * L, 0, 52 * (0.72 + 0.28 * B.leg)],
        body = join(
          6, egg([-12 * L, 0, 19], [19 * L, 16, 18]), egg(chest, [15, breed === 'bulldog' ? 19 : 14, 19]),
          limb([8, 0, 26], [neck[0], 0, neck[2]], 14, 10.5),
          ...[-1, 1].flatMap(
            (y) => [
              limb([18 * L, y * 9.5, 28], [20 * L, y * 10.5, 5], 6.4, 5), egg([24 * L, y * 10.5, 4], [8, 5.4, 4.6]),
              egg([-14 * L, y * 13, 13], [15, 7.5, 12.5]), egg([1, y * 15, 4], [11, 5, 4.4])
            ]
          )
        ),
        solid = cut(
          2, (x, y, z) => max(body(x, y, z), -z), limb([neck[0], 0, neck[2] + 1], [neck[0], 0, neck[2] + 20], 7.6, 7.6)
        ), blot = (p, n) => smooth(
          0.62 - spots * 0.75, 0.7 - spots * 0.75, 0.5 + 0.5 * wobble(p[0] * 0.075 + n, p[2] * 0.09 + p[1] * 0.05)
        ) * (spots > 0 ? 1 : 0),
        flock = (p, white) => (
          {
            stuff: 'pile', colour: white ? pale : blend(
              coat, breed === 'shepherd' ? '#1d1713' : pale,
              breed === 'shepherd' ? smooth(16, 34, p[2]) * smooth(12, -4, p[0]) : blot(p, 1)
            )
          }
        );
      sculpt(
        k, solid, (p, n) => flock(p, p[0] > 18 * L && p[2] < 34 && n[0] > 0.2 || p[2] < 6.5),
        { box: [[-52 * L, -26, 0], [36 * L, 28, 74]], cell: 3.1, name: `dog|${breed}` }
      );
      k.pipe(
        curve([[-24 * L, 0, 11], [-35 * L, 3, 6], [-44 * L, 12, 6], [-46 * L, 22, 11]], k.fine(14, 7)), 4.4, flock([-30, 0, 9]),
        { sides: k.fine(12, 7), size: (t) => 1 - 0.62 * t, ends: 'round' }
      );
      k.lathe(
        [[7.6, neck[2] - 6], [7.4, neck[2] - 12], [0, neck[2] - 12]].map(([r, z]) => [r, z]), { stuff: 'card', colour: '#3a332a' },
        { u: neck[0], inside: true }
      );
      const collarR = min(
        15, max(...girdle(body, neck[2] - 7, { far: 40, out: 0.6 }).map((p) => hypot(p[0] - neck[0] + 1.5, p[1])))
      );
      k.on({ at: [neck[0] - 1.5, 0, neck[2] - 7], out: [0.28, 0, 1] }, () => {
        k.lathe(
          [[10, -2.3], [collarR, -2.3], [collarR, 2.3], [10, 2.3]], { stuff: 'hide', colour: collar, gloss: 0.5 },
          { closed: true, bevel: 0.5 }
        );
        k.on({ at: [collarR + 0.6, 0, -4.6], out: [1, 0, -0.1] }, () => {
          k.rod(3.3, 0, 0.8, { stuff: 'gilt' });
          k.tube(1.3, 0.8, -0.4, 0.2, 'steel', { v: 3.6 });
          if (k.near) k.text('YES', 'dark', { size: 1.7, lift: 0.85 });
        });
      });
      // the head
      const h = [neck[0] + 3, 0, neck[2] + 13], S = B.snout, W = B.wide;
      k.joint('head', { kind: 'spring', at: [neck[0], 0, neck[2] + 5], axis: [0, 0, 1], stiff: 46, damp: 0.75, gain: 1.25, most: 15 }, () => {
        const head = join(
          5, egg(h, [15, 14, 13.5]), limb(add(h, [8, 0, -3]), add(h, [S, 0, -5.5]), W, W * 0.8),
          limb([neck[0], 0, neck[2] + 1], h, 6.4, 8),
          ...(
            breed === 'bulldog' ? [mirrored(egg(add(h, [S - 1, 8.5, -9.5]), [8, 6, 8.5])), egg(add(h, [S + 1, 0, -13]), [7, 9, 4])]
              : [egg(add(h, [S - 5, 0, -10.5]), [9, W * 0.7, 3.6])]
          ),
          mirrored(egg(add(h, [9, 6, 5]), [4, 4.4, 3]))
        );
        sculpt(k, head, (p) => {
          const q = sub(p, h), blaze = abs(q[1]) < 3.2 + max(0, q[0] - 6) * 0.5 && q[0] > 3 || q[0] > S - 3.5;
          return flock(add(p, [30, 9, 0]), blaze && breed !== 'dachshund');
        }, { box: [add(h, [-18, -19, -26]), add(h, [40, 19, 19])], cell: 2.7, name: `doghead|${breed}` });
        const front = (y, z) => touch(head, add(h, [60, y, z]), add(h, [0, y * 0.4, z * 0.8]));
        for (const y of [-1, 1]) {
          const f = touch(head, add(h, [40, y * 20, 9]), add(h, [4, y * 5.4, 2]));
          eyeOf(k, 'beads', f.at, f.n, 2.3);
          k.on({ at: f.at, out: f.n }, () => k.ball(0.55, [0.7, 0.9, 2.1], 'white', { n: 6 }));
        }
        const n = front(0, -2.6);
        k.on(
          { at: n.at, out: [1, 0, 0.3], up: [0, 0, 1] },
          () => k.scaled(1.25, 0.9, 0.8, () => k.ball(3.1, [0, 0, 0], { stuff: 'lacquer', colour: '#141011' }))
        );
        const lip = list(13, (i, t) => {
          const y = (t - 0.5) * W * 1.7,
            f = touch(head, add(h, [S + 24, y * 1.5, -8.6 - 1.6 * cos((t - 0.5) * 9)]), add(h, [S - 9, y * 0.4, -8.6]));
          return add(f.at, f.n, 0.12);
        });
        k.pipe(lip, 0.42, { stuff: 'ink', colour: '#241814' }, { sides: 5 });
        for (const y of [-1, 1]) {
          const root = add(h, [B.ear === 'up' ? -3 : 0, y * 10.5, B.ear === 'up' ? 8 : 8.5]),
            ear = B.ear === 'up' ? [[0, 0, 0], [0, y * 2.5, 9], [1.5, y * 4, 19]] : B.ear === 'fold'
              ? [[0, 0, 0], [1, y * 5, 3], [6, y * 7.5, -2]] : [[0, 0, 0], [0, y * 5.5, -2], [2.5, y * 7, -12], [4, y * 6, -21]],
            path = curve(ear.map((p) => add(root, p)), 12);
          loft(k, path, (a, t) => {
            const w = (B.ear === 'up' ? 6.4 * (1 - t) ** 0.7 + 0.3 : 6.2 * sin(PI * min(1, 0.2 + t * 0.72)) ** 0.8),
              th = 1.5 * (1 - 0.4 * t);
            return [th * cos(a), w * sin(a)];
          }, {
            stuff: 'pile', colour: shaded(breed === 'shepherd' ? coat : blend(coat, '#1a100a', 0.25), 0)
          }, { n: k.fine(16, 9), up: [1, 0, 0] });
        }
      });
    });
  },

  // Cast plaster, dipped in white, painted by somebody who did two hundred that day
  'garden-gnome'(k, s) {
    const { holds, mood, chips, beard } = s.takes, [red, blue, skin, wool = '#efeae0'] = s.colours, plaster = '#ded8ca';
    const worn = (colour, seed) => (p) => {
      const e = wobble(p[0] * 0.13 + seed * 1.7, p[2] * 0.12 + p[1] * 0.15) + 0.12 * wobble(p[1] * 0.5, p[2] * 0.5 + seed),
        bare = chips > 0 ? smooth(0.86 - chips * 0.62, 0.92 - chips * 0.62, e) : 0;
      return {
        stuff: 'resin', colour: blend(shaded(colour, 0.07 * wobble(p[2] * 0.12, p[1] * 0.2 + seed) - 0.05), plaster, bare),
        gloss: 0.25
      };
    };
    doll(k, s, () => {
      const part = (name, body, colour, box, cell = 2.7) => {
        sculpt(k, body, worn(colour, name.length), { box, cell, name: `gnome|${name}` });
        return body;
      };
      const coat = part(
        'coat',
        join(
          3, (x, y, z) => max(egg([0, 0, 27], [16.5, 18.5, 23])(x, y, z), 12 - z), torus([0, 0, 13.5], [0, 0, 1], 15.4, 2.4),
          ...[-1, 1].flatMap(
            (y) => [limb([1, y * 15, 41], [4, y * 22, 29], 6.2, 6.4), limb([4, y * 22, 29], [17, y * 14.5, 27.5], 6.4, 5.2)]
          )
        ),
        blue, [[-24, -34, 9], [27, 34, 54]]
      );
      part(
        'legs', mirrored(limb([1, 7.6, 14], [2, 8, 5], 7.2, 6.4)), shaded(blend(blue, '#5a4632', 0.75), -0.1),
        [[-10, -18, -1], [14, 18, 24]]
      );
      part(
        'boots',
        mirrored(
          (x, y, z) => max(join(3, limb([2, 8.4, 7.5], [2, 8.4, 4], 6.6, 6.8), egg([9, 9, 4], [10.5, 6.6, 5.6]))(x, y, z), -z)
        ),
        '#3a2a20', [[-8, -19, -1], [23, 19, 15]]
      );
      k.sweep(
        girdle(egg([0, 0, 27], [16.5, 18.5, 23]), 24, { out: 0.2 }), [[-2.2, -0.6], [2.2, -0.6], [2.2, 1.1], [-2.2, 1.1]],
        { stuff: 'resin', colour: '#2c2019', gloss: 0.4 }, { closed: true, up: [0, 0, 1], corner: 0.4 }
      );
      if (holds !== 'mug')
        k.on(
          { at: [16.6, 0, 24], out: [1, 0, 0], up: [0, 0, 1] },
          () => k.prism(
            [[[-3.6, -3], [3.6, -3], [3.6, 3], [-3.6, 3]], [[-2, -1.6], [2, -1.6], [2, 1.6], [-2, 1.6]]], 0.6, 2.4,
            { stuff: 'gilt' }, { bevel: 0.4, corner: 0.6 }
          )
        );
      const face = part(
        'face',
        join(
          2.6, egg([2, 0, 56], [12.6, 13, 12]), mirrored(egg([10, 6.6, 53.5], [4.6, 4.6, 3.8])),
          mirrored(egg([1, 13.2, 56], [2.6, 3.2, 4.4]))
        ),
        skin, [[-13, -19, 42], [18, 19, 70]], 2.3
      );
      k.ball(4.3, [16.4, 0, 54.6], { stuff: 'resin', colour: blend(skin, '#e0503a', 0.42), gloss: 0.4 });
      // the hat, straight out of its mould except for the tip
      const cone = curve([[1, 0, 62], [0, 0, 76], [-3, 0, 89], [-8, 1, 99]], k.fine(18, 9)), tall = (a, t) => {
        const w = 15.4 * (1 - t) ** 0.86 + 1.1;
        return [w * cos(a), w * sin(a) * 0.98];
      };
      loft(
        k, cone, tall,
        (u, t) => worn(red, 9)([cone[round(t * (cone.length - 1))][0] + 16 * cos(TAU * u), 16 * sin(TAU * u), 60 + 40 * t]),
        { n: k.fine(30, 14), up: [1, 0, 0] }
      );
      k.lathe(
        [[13.4, 59.5], [16.4, 60], [17.2, 62], [16.4, 64], [14, 64.5]], { stuff: 'resin', colour: shaded(red, -0.08), gloss: 0.3 },
        { crease: 70, u: 1 }
      );
      // beard and brows: grooves drawn into the wet plaster with a comb
      const long = 14 + 26 * beard,
        chin = join(
          4, egg([11.5, 0, 50 - long * 0.42], [7.4, 11.6 - 1.4 * beard, long * 0.56]),
          mirrored(egg([7.6, 10, 51], [5.2, 4.2, 8.6])), mirrored(egg([15.4, 4.6, 50.4], [3.6, 6, 2.6]))
        ),
        hairy = grow(chin, (x, y, z) => 0.62 * abs(sin(y * 1.05 + 1.6 * sin(z * 0.16) + x * 0.2)));
      sculpt(
        k, hairy, worn(wool, 4), { box: [[-1, -18, 48 - long], [25, 18, 63]], cell: 1.9, name: `gnome|beard|${round(beard * 20)}` }
      );
      for (const y of [-1, 1]) {
        const f = touch(face, [40, y * 5.2, 58.6], [4, y * 4, 58]), tired = mood === 'asleep', grim = mood === 'grim';
        k.on({ at: f.at, out: f.n, up: [0, 0, 1] }, () => {
          if (tired)
            k.pipe(
              list(6, (i, t) => [(t - 0.5) * 4.4, -0.9 * sin(PI * t), 0.25]), 0.38, { stuff: 'ink', colour: '#2a1c16' },
              { sides: 5 }
            );
          else {
            k.scaled(1, 1.2, 0.4, () => k.ball(2.15, [0, 0, 0], { stuff: 'resin', colour: '#f4f0e6', gloss: 0.7 }));
            k.scaled(1, 1.1, 0.4, () => k.ball(1.25, [-y * 0.35, -0.1, 1.5], { stuff: 'lacquer', colour: '#1c2a44' }));
            k.ball(0.35, [0.45, 0.6, 1.25], 'white', { n: 6 });
          }
        });
        const b = f.at;
        k.lock(
          [add(b, [0.9, -y * 3.2, grim ? 1.3 : 3.4]), add(b, [2, 0, grim ? 3 : 4.6]), add(b, [0.2, y * 3.8, grim ? 4.6 : 3])], 3,
          { stuff: 'resin', colour: wool }, { flat: 0.8 }
        );
      }
      for (const y of [-1, 1]) {
        k.ball(5, [20, y * 12.6, 27.6], { stuff: 'resin', colour: skin, gloss: 0.3 });
        k.lathe(
          [[4.8, 0], [6.6, 0.3], [6.6, 2.4], [4.8, 2.6]], { stuff: 'resin', colour: wool },
          { axis: 'x', u: y * 13.6, v: 27.6, bevel: 0.6 }
        );
      }
      const grip = [21, 0, 27.6];
      if (holds === 'lantern') k.move(21, -13, 22, () => {
        k.pipe(list(9, (i, t) => [0, 4.6 * cos(PI * t), 4.6 * sin(PI * t)]), 0.5, 'black-oxide');
        k.move(0, 0, -13, () => {
          k.lathe([[0, 0], [5.4, 0], [5.4, 1.4], [4.4, 2], [0, 2]], 'black-oxide', { crease: 40 });
          k.rod(3.7, 2, 10, { stuff: 'horn', colour: '#ffd470', gloss: 0.8 }, { bevel: 0 });
          for (let i = 0; i < 4; i++) k.turned('z', i * 90 + 45, () => k.rod(0.45, 2, 10, 'black-oxide', { u: 4.4 }));
          k.lathe([[0, 14], [1.6, 13.6], [5.6, 10.4], [5.2, 9.8], [0, 9.8]], 'black-oxide', { crease: 40 });
        });
      });
      if (holds === 'spade') {
        k.pipe([[21.5, 13, 1.5], [21.5, 13, 50]], 1.25, { stuff: 'wood', colour: '#9a6b3c' });
        k.pipe([[21.5, 9.6, 50], [21.5, 16.4, 50]], 1.5, { stuff: 'wood', colour: '#9a6b3c' }, { ends: 'round' });
        k.on(
          { at: [21.5, 13, 6], out: [1, 0, 0], up: [0, 0, 1] },
          () => k.sheet(
            [[-5.4, 6], [5.4, 6], [5.2, -3], [0, -6.6], [-5.2, -3]], 'steel', { thick: 0.8, bend: (x) => x * x * 0.05, fine: 2.5 }
          )
        );
      }
      if (holds === 'fish') k.on({ at: grip, out: [0, 1, 0], up: [0, 0, 1] }, () => {
        const f = curve([[0, 0, -21], [1, 1, -6], [1, 1.4, 8], [0, 0, 20]], 16);
        loft(k, f, (a, t) => {
          const w = 5.2 * sin(PI * (0.06 + 0.86 * t)) ** 0.75;
          return [w * 0.62 * cos(a), w * sin(a)];
        }, (u, t) => (
          {
            stuff: 'resin', colour: blend(
              '#7f9cae', '#d8dcd8', smooth(0.1, -0.7, sin(TAU * u))
            ), gloss: 0.8, pattern: 'scales', pitch: 1.7
          }
        ), { n: k.fine(18, 10), up: [0, 1, 0] });
        k.on(
          { at: [0, 0, 19], out: [1, 0, 0], up: [0, 1, 0] },
          () => k.prism(
            [[[0, 1], [-7.4, 6], [-5.2, 0], [-7.4, -6], [0, -1]]], -0.7, 0.7, { stuff: 'resin', colour: '#6d8798' }, { bevel: 0.4 }
          )
        );
        for (const x of [-1, 1]) k.ball(0.95, [x * 2.3 + 0.4, 1.8, -16.5], 'lacquer');
      });
      if (holds === 'mug') k.move(22, 0, 22, () => {
        k.lathe(
          [[0, 0], [5, 0], [5.3, 1], [5.3, 10.6], [4.5, 10.6], [4.5, 9.4], [0, 9.4]],
          { stuff: 'resin', colour: '#d9d4c6', gloss: 0.8 }
        );
        for (let i = 0; i < 9; i++)
          k.ball(
            1.5 + hash(i), [3.6 * cos(i * 2.4) * hash(i * 3 + 1), 3.6 * sin(i * 2.4) * hash(i * 3 + 1), 10.6],
            { stuff: 'resin', colour: '#f6f2e6' }, { n: 9 }
          );
      });
      if (holds === 'sign') {
        k.pipe([[22, 0, 1], [22, 0, 44]], 1.3, { stuff: 'wood', colour: '#8a6238' });
        k.on({ at: [23.4, 0, 40], out: [1, 0, 0], up: [0, 0.05, 1] }, () => {
          k.block([-15, -6.4, 0], [15, 6.4, 1.8], { stuff: 'wood', colour: '#c49a62' }, { bevel: 0.4 });
          const ink = { stuff: 'ink', colour: '#2a1c12' };
          k.move(0, 0, 1.82, () => {
            k.text('KEEP OFF', ink, { y: 2.2, size: 3.3, bold: true });
            k.text('MY LAWN', ink, { y: -2.6, size: 3.3, bold: true });
          });
          for (const x of [-1, 1]) k.move(x * 13, 0, 1.8, () => screw(k, 0.8));
        });
      }
      glue(k, ring(24, (a) => [5 + 14 * cos(a), 16 * sin(a), 0.4]), 1);
    });
  },

  // On a spring on a rubber foot, as sold at petrol stations. Everything it wears is stapled on
  'dashboard-dancer'(k, s) {
    const { who, skirt, shades, plays } = s.takes, [main, straw, bloom = '#ff4f8b'] = s.colours;
    doll(k, s, () => {
      k.lathe(
        [[0, 0], [23, 0], [24, 1.4], [22.6, 4.4], [18, 6.2], [0, 6.6]], { stuff: 'rubber', colour: '#1b1c20' }, { crease: 40 }
      );
      if (k.near) k.arcText?.('WIGGLE WITH CARE', { stuff: 'ink', colour: '#d9d4c6' }, { r: 20.4, size: 2 });
      k.helix(6.6, 0.75, 6, 21, 4.4, 'chrome', { axis: 'z', closedEnds: 0.6 });
      k.joint('hips', { kind: 'spring', at: [0, 0, 7], axis: [0, 0, 1], stiff: 88, damp: 1.05, gain: 1.6, most: 22 }, () => {
        const skins_ = {
          pineapple: () => {
            const n = k.fine(80, 30), m = k.fine(46, 18), f = (u, v) => {
              const a = TAU * u, z = 24 + 46 * v, r = 16.8 * sin(PI * (0.11 + 0.8 * v)) ** 0.6, p = v * 7.2, q = u * 13,
                e = max(abs(((q + p) % 1 + 1) % 1 - 0.5), abs(((q - p) % 1 + 1) % 1 - 0.5)) * 2, bump = 1 - e ** 3;
              return [(r + 1.7 * bump) * cos(a), (r + 1.7 * bump) * sin(a), z, bump];
            };
            surface(
              k, n, m, (u, v) => f(u, v).slice(0, 3),
              (u, v) => ({ stuff: 'rubbery', colour: blend(shaded(main, -0.42), main, smooth(0.05, 0.75, f(u, v)[3])), gloss: 0.3 }),
              { closed: true }
            );
            k.lathe([[0, 23.2], [8, 23.4], [6.4, 25]], { stuff: 'rubbery', colour: shaded(main, -0.3) });
            k.lathe([[0, 71.5], [8.6, 70.6]], { stuff: 'rubbery', colour: '#4d7a34' });
            for (let i = 0; i < k.fine(30, 14); i++) {
              const a = i * 2.39996, t = (i + 0.5) / 30, d = [cos(a), sin(a), 0], o = 8.4 * (1 - t);
              k.lock(
                [
                  add([0, 0, 69.5], d, o), add([0, 0, 76 + 7 * t], d, o + 6 * (1 - 0.6 * t)),
                  add([0, 0, 79 + 17 * t], d, o + 10.5 * (1 - 0.75 * t))
                ],
                (q) => 6.2 * (1 - 0.35 * t) * (1 - q ** 1.5 * 0.97), { stuff: 'rubbery', colour: i % 2 ? '#4f8a3c' : '#6fa64a' },
                { flat: 0.22, up: d.map((x) => -x).with(2, 1) }
              );
            }
            return { eye: [15.4, 56], mouth: [16.6, 47], arm: 50, hip: 34, r: 17.6 };
          },
          frog: () => {
            const body = join(
              5, egg([0, 0, 36], [12.5, 14.5, 17]), egg([2.5, 0, 63], [15, 18.5, 11.5]), mirrored(ball([5.5, 10, 73.5], 6.8)),
              egg([0, 0, 22], [10, 11, 7])
            );
            sculpt(
              k, body,
              (p, n) => (
                {
                  stuff: 'rubbery', colour: p[0] > 2 && p[2] < 57 && abs(p[1]) < 10.5 ? blend(main, '#efe9b0', 0.75)
                    : blend(main, shaded(main, -0.4), smooth(0.45, 0.6, wobble(p[0] * 0.3 + 2, p[1] * 0.28 + p[2] * 0.12)) * (n[2] > -0.2 ? 1 : 0)),
                  gloss: 0.6
                }
              ),
              { box: [[-18, -24, 13], [24, 24, 84]], cell: 2.7, name: 'dancer|frog' }
            );
            for (const y of [-1, 1]) k.on({ at: [10.4, y * 11, 74.6], out: [0.92, y * 0.38, 0.12], up: [0, 0, 1] }, () => {
              k.scaled(1, 1, 0.45, () => k.ball(4.7, [0, 0, 0], { stuff: 'eyeball', colour: '#f3e9a8' }));
              k.scaled(1.7, 0.75, 0.3, () => k.ball(1.9, [0, 0, 6.6], { stuff: 'lacquer', colour: '#0e0c0a' }));
            });
            return { eye: [16.6, 66.5], mouth: [17.4, 60.5], arm: 46, hip: 30, r: 13.8, wide: 12 };
          },
          banana: () => {
            const path = curve(
              [[-6, 0, 21], [1, 0, 36], [3, 0, 54], [1, 0, 72], [-5, 0, 88], [-11, 0, 99], [-13, 0, 107]], k.fine(40, 18)
            ),
              bag = (a, t) => {
                const w = 14 * (t < 0.12 ? sqrt(t / 0.12) * 0.9 + 0.1 : 1 - 0.8 * smooth(0.52, 0.9, t)),
                  five = 0.4 + 0.52 / cos(((a + TAU) % (TAU / 5)) - PI / 5);
                return [w * five * cos(a), w * five * sin(a)];
              };
            loft(
              k, path, bag,
              (u, t) => (
                {
                  stuff: 'rubbery', colour: blend(
                    main, '#4a3216',
                    max(smooth(0.94, 0.97, t), 1 - smooth(0.0, 0.05, t), 0.8 * smooth(0.66, 0.78, wobble(u * 23, t * 31)))
                  ), gloss: 0.3
                }
              ),
              { n: k.fine(40, 20), up: [1, 0, 0] }
            );
            return { eye: [16.2, 62], mouth: [17, 53], arm: 50, hip: 34, r: 15.2 };
          },
        }, at = skins_[who]();
        const w = at.wide ?? 7;
        k.pipe(list(12, (i, t) => {
          const y = (t - 0.5) * 2 * w;
          return [at.mouth[0] - y * y * 0.028 + 0.5, y, at.mouth[1] + 0.055 * y * y * (7 / w)];
        }), 0.62, { stuff: 'ink', colour: '#2a1512' }, { sides: 6, ends: 'round' });
        if (who !== 'frog' && !shades)
          for (const y of [-1, 1]) k.on({ at: [at.eye[0], y * 5.4, at.eye[1]], out: [1, y * 0.3, 0], up: [0, 0, 1] }, () => {
            k.scaled(1, 1.2, 0.5, () => k.ball(3.4, [0, 0, 1], { stuff: 'eyeball' }));
            k.scaled(1, 1.15, 0.5, () => k.ball(1.7, [0, 0, 4.6], { stuff: 'lacquer', colour: '#0e0c0a' }));
          });
        if (shades) k.move(at.eye[0] + (who === 'frog' ? 1.2 : 1.6), 0, at.eye[1] + (who === 'frog' ? 7.6 : 0), () => {
          for (const y of [-1, 1])
            k.on(
              { at: [-abs(y) * 0.9, y * 6.4, 0], out: [1, y * 0.24, 0], up: [0, 0, 1] },
              () => k.prism(
                [[[-5, 2.6, 0.6], [5, 2.6, 0.6], [4.4, -2.2, 2.4], [0.4, -3.4, 2.4], [-4.4, -2.2, 2.4]]], 0, 1.2,
                { stuff: 'lacquer', colour: '#101014' }, { bevel: 0.4 }
              )
            );
          k.block([-0.6, -2, 1], [0.6, 2, 2.2], { stuff: 'lacquer', colour: '#101014' }, { bevel: 0.3 });
          for (const y of [-1, 1])
            k.pipe(
              [[-1.6, y * 11.2, 1.8], [-8, y * (at.r + 0.4), 1.6], [-14, y * (at.r - 1), 1.4]], 0.7,
              { stuff: 'lacquer', colour: '#101014' }, { sides: 6 }
            );
        });
        // arms and what they do
        const limb_ = who === 'banana' ? '#3a2a18' : who === 'frog' ? main : '#5a3a1c',
          hands = plays === 'ukulele' ? [[17.5, -6, at.hip + 9], [19, 13.5, at.hip + 14]] : plays === 'maracas'
            ? [[13, -23, at.arm + 12], [16, 22, at.arm - 2]] : [[8, -26, at.arm + 10], [10, 25, at.arm - 7]];
        hands.forEach((h, i) => {
          const y = i ? 1 : -1, root = [1, y * (at.r - 1.5), at.arm];
          k.pipe(
            curve([root, add(lerp(root, h, 0.5), [0, y * 5, plays === 'none' ? 2 : -5]), h], 14), 1.75,
            { stuff: 'rubbery', colour: limb_ }, { sides: 8 }
          );
          k.ball(2.9, h, { stuff: 'rubbery', colour: who === 'frog' ? main : '#f3efe6' });
          for (const f of [-1, 0, 1])
            k.pipe(
              [h, add(h, [2 + (plays === 'none' ? 0 : 1), y * (2.2 + f), 2.4 * f + 1.6])], 1.05,
              { stuff: 'rubbery', colour: who === 'frog' ? main : '#f3efe6' }, { sides: 7, ends: 'round' }
            );
        });
        if (plays === 'maracas') for (const h of hands) {
          const o = unit([0.2, sign(h[1]) * 0.35, 1]);
          k.pipe([h, add(h, o, 8)], 0.9, { stuff: 'wood' });
          k.on(
            { at: add(h, o, 11.6), out: o },
            () => k.lathe(
              [[0, -4.8], [2.6, -4.2], [4.5, -1], [4.4, 1.8], [2.6, 4.4], [0, 5]], { stuff: 'lacquer', colour: bloom },
              { crease: 85, bevel: 0 }
            )
          );
        }
        if (plays === 'ukulele') k.on({ at: [19.4, 1, at.hip + 11], out: [1, 0, 0.1], up: [0, -0.28, 1] }, () => {
          const wood = { stuff: 'wood', colour: '#b06f34', gloss: 0.8 };
          k.prism([ring(30, (a) => {
            const q = 7.4 * (1 - 0.24 * exp(-(((abs(a - PI) - PI / 2) / 0.34) ** 2)) - 0.1 * cos(a));
            return [-7.4 + q * 1.25 * -cos(a), q * 0.92 * sin(a)];
          })], -1.6, 2.4, wood, { bevel: 0.5 });
          k.rod(2.3, 2.38, 2.5, 'black', { u: -5.4 });
          k.block([1, -1.1, 1], [21, 1.1, 2.8], { stuff: 'wood', colour: '#6d4524' }, { bevel: 0.3 });
          k.block([20.6, -2, 0.8], [27, 2, 2.4], wood, { bevel: 0.4 });
          k.block([-12.4, -2.4, 2.3], [-11.2, 2.4, 3.2], { stuff: 'wood', colour: '#4a2f18' });
          if (k.near) for (let i = 0; i < 4; i++) {
            k.pipe([[-11.8, -1.05 + i * 0.7, 3.25], [22, -0.75 + i * 0.5, 3]], 0.12, 'nylon', { sides: 4 });
            k.ball(0.55, [22 + (i >> 1) * 2.6, (i % 2 ? 1 : -1) * 2.5, 1.7], 'nylon', { n: 7 });
          }
        });
        if (skirt) {
          k.limp(() => {
            for (let i = 0; i < k.fine(76, 34); i++) {
              const a = i * 2.39996, v = hash(i), q = at.r * 0.97, l = 15 + 4 * v;
              k.lock(
                [
                  [q * cos(a), q * sin(a), at.hip + 1], [(q + 3.4 + 2 * v) * cos(a), (q + 3.4 + 2 * v) * sin(a), at.hip - l * 0.5],
                  [(q + 4.5 + 5 * v) * cos(a + 0.05), (q + 4.5 + 5 * v) * sin(a + 0.05), at.hip - l]
                ],
                (t) => 3.2 * (1 - 0.72 * t), fibre(strandOf(straw, i, 0.2), 0.5, 'silk'),
                { flat: 0.18, up: [cos(a), sin(a), 0.2], step: 5 }
              );
            }
          }, { from: [0, 0, at.hip], long: 24, most: 9 });
          for (let i = 0; i < k.fine(15, 9); i++) {
            const a = TAU * i / k.fine(15, 9);
            k.on(
              { at: [(at.r + 1) * cos(a), (at.r + 1) * sin(a), at.hip + 1], out: [cos(a), sin(a), 0.25] },
              () => blossom(k, 3.9, [bloom, '#fff4d8', '#ffc52e'][i % 3], i, 5)
            );
          }
        }
      });
    });
  },

  // Hollow polyethylene from a bag of twelve. Airbrushed once from above
  'plastic-dinosaur'(k, s) {
    const { kind, stripes, roar } = s.takes, [green, pale, dark = shaded(green, -0.55)] = s.colours;
    const D = {
      rex: () => (
        {
          body: [
            egg([-4, 0, 46], [24, 13.5, 15], [-18]), limb([10, 0, 52], [22, 0, 70], 11, 8), egg([-2, 0, 40], [15, 13, 13]),
            gut(curve([[-18, 0, 41], [-38, 3, 33], [-56, 9, 27], [-72, 8, 29]], 8).map((p, i) => [...p, 10.5 - 1.22 * i])),
            ...both2(
              (y) => [
                egg([-4, y * 11, 32], [11, 6.4, 13]), limb([-4, y * 12, 23], [-9, y * 12.5, 9], 5.4, 3.9),
                limb([-9, y * 12.5, 9], [2, y * 13, 3.6], 3.9, 3.4), limb([19, y * 10.6, 50], [27, y * 12, 44], 2.6, 2.1),
                limb([27, y * 12, 44], [31, y * 10, 47.5], 2, 1.5)
              ]
            )
          ], head: [
            egg([26, 0, 76], [10.5, 8, 8.4]), brick([39, 0, 77.6], [11, 5.4, 4.6], 3.6)
          ], jaw: [
            limb([24, 0, 70.5], [45, 0, 70.5 - 9 * roar], 5, 3.4)
          ], eye: [31, 6.6, 81.4], mouth: [[33, 0, 74.4], [49, 0, 74]], toes: [[5, 12.6, 2.4], [5, 16.4, 2.4], [5, 9, 2.4]], hump: 1
        }
      ),
      longneck: () => (
        {
          body: [
            egg([-6, 0, 36], [27, 16, 16.5]),
            gut(curve([[14, 0, 41], [28, 0, 55], [35, 0, 73], [39, 0, 88]], 9).map((p, i) => [...p, 9.6 - 0.62 * i])),
            gut(curve([[-28, 0, 36], [-46, 4, 25], [-62, 12, 15], [-74, 23, 9]], 8).map((p, i) => [...p, 10 - 1.12 * i])),
            ...both2(
              (y) => [limb([9, y * 10.5, 27], [10, y * 11.5, 5], 6.8, 5.4), limb([-18, y * 10.5, 26], [-19, y * 11.5, 5], 7.6, 5.8)]
            )
          ], head: [egg([45, 0, 91], [9, 5, 5])], jaw: [
            limb([43, 0, 88], [52, 0, 87 - 4 * roar], 3.2, 2.4)
          ], eye: [45.6, 4.4, 93.4], mouth: [[47, 0, 89.4], [53.5, 0, 89]], toes: [[15, 11.5, 2], [-13.5, 11.5, 2]], hump: 0
        }
      ),
      horned: () => (
        {
          body: [
            egg([-9, 0, 37], [27, 17.5, 18]), limb([10, 0, 40], [22, 0, 44], 14, 12.5),
            gut(curve([[-30, 0, 33], [-46, 3, 23], [-60, 8, 15]], 7).map((p, i) => [...p, 9.6 - 1.2 * i])),
            ...both2((y) => [limb([9, y * 12, 27], [12, y * 13, 5], 7, 5.6), limb([-21, y * 11, 27], [-22, y * 12, 5], 8, 6)])
          ],
          // the head, and its frill: a leaning disc with a scalloped edge
          head: [
            egg([33, 0, 43], [15.5, 9.4, 10], [14]),
            (x, y, z) => {
              const q = x - 21 + 0.9 * (z - 50), r = hypot(y, (z - 56) * 0.9);
              return max(abs(q * 0.74) - 2.1, r - 22.5 - 1.3 * cos(Math.atan2(y, z - 56) * 13));
            }
          ],
          jaw: [limb([32, 0, 35], [44, 0, 33 - 3 * roar], 6, 3)], eye: [35.6, 8.6, 47.6], mouth: [[39, 0, 36.6], [47.4, 0, 35.8]],
          horns: [[[37, 6.4, 51], [44, 8.6, 59], [55, 9.6, 64.5], 2.9], [[45.6, 0, 47], [49, 0, 51], [51, 0, 56], 2.6]],
          toes: [[17.5, 13, 2], [-16.4, 12, 2]], hump: 0
        }
      ),
      plated: () => (
        {
          body: [
            egg([-6, 0, 40], [27, 14.5, 18]), limb([12, 0, 34], [33, 0, 23], 11, 6),
            gut(curve([[-28, 0, 37], [-46, 3, 29], [-66, 8, 27]], 7).map((p, i) => [...p, 9.4 - 1.12 * i])),
            ...both2((y) => [limb([13, y * 10.5, 24], [15, y * 11.5, 5], 6, 5), limb([-16, y * 11, 30], [-16, y * 12, 5], 8, 5.8)])
          ], head: [egg([41, 0, 21], [10, 5.4, 5.4])], jaw: [
            limb([40, 0, 18], [49, 0, 17 - 3 * roar], 3, 2.2)
          ], eye: [42.4, 4.8, 23.4], mouth: [[44, 0, 19.4], [50.4, 0, 19]], plates: true, toes: [[20, 11.5, 2], [-10.6, 12, 2]], hump: 1
        }
      ),
    }[kind]();
    doll(k, s, () => {
      const body = join(4.4, ...D.body, ...D.head), whole = join(2.2, body, ...D.jaw), solid = (x, y, z) => max(whole(x, y, z), -z),
        box = [[-80, -30, -1], [58, 34, 100]], cell = 2.9, name = `dino|${kind}|${round(roar * 10)}`,
        net = netOf(solid, { box, cell: k.near ? cell : cell * 1.9, name: `${name}|${k.level}` });
      drawNet(k, net, (p, n) => {
        const back = smooth(-0.1, 0.75, n[2] + 0.25 * wobble(p[0] * 0.13, p[1] * 0.2)),
          band = stripes
            ? smooth(
              0.1, 0.5, sin(p[0] * 0.42 + p[2] * 0.12 + 0.8 * wobble(p[2] * 0.2, 3))
            ) * smooth(-0.35, 0.3, n[2] + 0.15) * smooth(12, 26, p[2])
            : 0,
          gum = D.mouth && roar > 0.15 && hypot(p[1] * 0.4, (p[2] - D.mouth[0][2] + 1.6) * 1.1) < 2.4 && p[0] > D.mouth[0][0] - 2
            && abs(n[2]) > 0.35;
        return {
          stuff: 'rubbery',
          colour: gum ? '#b8413c' : blend(blend(pale, green, smooth(-0.75, 0.05, n[2])), dark, max(0.5 * back, 0.9 * band)),
          gloss: -0.25
        };
      });
      mouldLine(k, net, 0.34, { stuff: 'rubbery', colour: shaded(green, 0.1) });
      for (const y of [-1, 1]) {
        const e = D.eye, f = touch(body, [e[0] + 2, y * 30, e[2] + 1], [e[0], 0, e[2]]);
        k.on({ at: f.at, out: f.n, up: [0, 0, 1] }, () => {
          k.scaled(1, 1, 0.5, () => k.ball(1.75, [0, 0, 0.3], { stuff: 'eyeball', colour: '#ffcf3a' }));
          k.scaled(0.5, 1.1, 0.4, () => k.ball(1.2, [0, 0, 2.6], 'lacquer'));
        });
        for (const [x, t, z] of D.toes)
          for (const d of kind === 'rex' ? [0] : [-3, 0, 3])
            k.pipe(
              [[x, y * (t + d), z + 1], [x + 3.4, y * (t + d * 1.15), z + 0.6], [x + 6, y * (t + d * 1.2), 0.5]], 1.6,
              { stuff: 'horn', colour: '#e8e0c8' }, { size: (q) => 1 - 0.85 * q, sides: 7, ends: 'round' }
            );
        if (kind === 'rex' && k.near) for (const jaw of [1, -1]) for (let i = 0; i < 7; i++) {
          const x = 34 + i * 2.25;
          k.on(
            {
              at: [
                x + (jaw < 0 ? -1.6 : 0), y * (4.6 - 0.1 * i), jaw > 0 ? 74.4 : 73.2 - roar * (1.6 + 0.62 * i)
              ], out: [0, 0, -jaw]
            },
            () => k.cone(0.85, 0.08, -0.4, 2.7 - 0.12 * i, { stuff: 'tooth' }, { n: 6 })
          );
        }
      }
      for (const [a, b, c, r] of D.horns ?? [])
        for (const y of a[1] ? [-1, 1] : [1])
          k.pipe(
            curve([a, b, c].map(([p, q, z]) => [p, q * y, z]), 10), r, { stuff: 'horn', colour: '#ece2c8', gloss: 0.3 },
            { size: (t) => 1.05 - 0.96 * t, ends: 'round' }
          );
      if (D.plates) for (let i = 0; i < 11; i++) {
        const x = 20 - i * 6.6, big = 13.5 * sin(PI * (0.1 + 0.82 * i / 10)) ** 0.8 + 2.5, f = touch(body, [x, 0, 110], [x, 0, 10]),
          y = (i % 2 ? 1 : -1) * 2.6;
        k.on(
          { at: add(f.at, [0, y, -1.4]), out: [0, 1, 0], up: [0.12, y * 0.05, 1] },
          () => k.prism(
            [
              [
                [-big * 0.32, 0], [-big * 0.56, big * 0.46, 1], [-big * 0.12, big * 1.05, 0.6], [big * 0.42, big * 0.55, 1],
                [big * 0.32, 0]
              ].map(([p, q, r]) => (r ? [-p, q, r] : [-p, q]))
            ],
            -0.95, 0.95, { stuff: 'rubbery', colour: blend(pale, dark, 0.35), gloss: -0.1 }, { bevel: 0.75 }
          )
        );
      }
      if (D.plates)
        for (const [x, y] of [[-60, 1], [-60, -1], [-66, 1], [-66, -1]])
          k.pipe(
            [[x, 7 + y * 2, 28], [x - 5, 7 + y * 12, 33]], 1.4, { stuff: 'horn', colour: '#ece2c8' },
            { size: (t) => 1 - 0.85 * t, ends: 'round' }
          );
      if (k.near)
        k.on(
          { at: [kind === 'rex' ? -4 : -6, 0.2, kind === 'rex' ? 27.4 : 20.4], out: [0, 0, -1] },
          () => k.text('NON TOXIC', { stuff: 'rubbery', colour: shaded(green, 0.2) }, { size: 2, how: 'raised' })
        );
    });
  },

  // Resin with a wash of brown rubbed into every hole
  skull(k, s) {
    const { kind, jaw, eyes, age } = s.takes, bone = s.colours[0], glow = s.colours[1] ?? '#c8281e',
      stain = (p, n, deep = 0) => (
        {
          stuff: 'tooth', colour: blend(
            blend(
              bone, '#6e4a24',
              age * clamp(
                0.12 + 0.55 * smooth(0.25, 0.9, wobble(p[0] * 0.13 + 1, p[2] * 0.12 + p[1] * 0.09)) + 0.5 * smooth(20, -4, p[2])
              )
            ),
            '#1d120a', deep
          ), gloss: -0.45
        }
      );
    const S = {
      human: { box: [[-46, -36, 12], [48, 36, 97]], hinge: [-3, 0, 32], socket: [25, 12.4, 47.5], r: 9.4,
        head: () => cut(
          3.2,
          join(
            7, egg([-7, 0, 63], [35, 28.5, 30]), egg([13, 0, 45], [19, 20, 20]), egg([20, 0, 30], [15, 13, 11]),
            mirrored(limb([24, 15, 38.5], [0, 26, 41], 4.2, 2.9)), mirrored(limb([30, 4, 56], [21, 21, 55], 4.3, 3.4)),
            limb([30, 0, 53], [35.5, 0, 44], 4, 2.6)
          ),
          mirrored(
            egg([33, 12.6, 47.5], [17, 9.6, 8.8], [0, 16])
          ), mirrored(
            egg([37, 2.6, 35.5], [11, 3, 6], [0, -8])
          ), mirrored(egg([8, 32, 49], [14, 8.6, 11])), egg([-4, 0, 22], [24, 12, 14])),
        lower: () => join(
          3, mirrored(gut([[-3, 22, 33, 4], [-4, 21.4, 16, 5], [12, 16, 8.4, 4.8], [28, 6.5, 6.6, 5.2], [31, 0, 7, 5.6]])),
          egg([31, 0, 4.6], [5, 6.6, 4])
        ), jawBox: [[-14, -30, -1], [40, 30, 42]], arc: (t) => [
          32.5 - 21 * (2 * t - 1) ** 2, 13.4 * (2 * t - 1) * 1.02
        ], teeth: [22.4, 12.6], n: 14, fang: 1 },
      cat: { box: [[-44, -36, 10], [54, 36, 88]], hinge: [-4, 0, 27], socket: [21, 15.6, 47], r: 11.6,
        head: () => cut(
          3,
          join(
            7, egg([-12, 0, 54], [30, 22.5, 24]), egg([20, 0, 38], [21, 15, 13], [12]),
            mirrored(limb([30, 14, 32], [4, 30.5, 37], 4.6, 3)), mirrored(limb([26, 7, 56], [10, 21, 55.5], 3.4, 2.6))
          ),
          mirrored(egg([25, 17, 46.5], [15, 11.5, 11.6], [0, 30])), mirrored(egg([42, 2.8, 39], [8, 2.9, 3.8])),
          egg([-4, 0, 18], [26, 10, 11])
        ),
        lower: () => join(
          3, mirrored(gut([[-4, 24, 30, 3.4], [-4, 23, 17, 4.4], [14, 15.6, 12, 4.2], [35, 5.6, 12.4, 4], [38, 0, 12.4, 4]]))
        ), jawBox: [[-13, -31, 3], [46, 31, 38]], arc: (t) => [
          39 - 22 * (2 * t - 1) ** 2, 11.5 * (2 * t - 1)
        ], teeth: [26.4, 17], n: 10, fang: 3.4 },
      crow: { box: [[-46, -26, 14], [82, 26, 78]], hinge: [2, 0, 30], socket: [2, 15, 47], r: 9.8,
        head: () => cut(
          2.6,
          join(
            6, egg([-17, 0, 52], [25, 21, 21]), gut([[4, 0, 48, 12], [30, 0, 43, 8.4], [58, 0, 37, 4.8], [74, 0, 31, 1.6]]),
            mirrored(limb([20, 10, 34], [-8, 17, 34], 2.4, 2))
          ),
          mirrored(egg([3, 17, 46.5], [12, 9.6, 11])), mirrored(egg([36, 7.4, 43], [9, 3.4, 3])), egg([6, 0, 27], [20, 8, 8])
        ),
        lower: () => mirrored(
          gut([[2, 14, 30, 2.6], [22, 9, 25, 3], [50, 2, 26, 2.8], [66, 0, 26, 1.6]])
        ), jawBox: [[-4, -20, 18], [72, 20, 38]], arc: null, teeth: [0, 0], n: 0 },
    }[kind];
    doll(k, s, () => {
      const head = S.head(), hollow = (p) => {
        const [x, y, z] = S.socket, d = hypot((p[0] - x) * 0.55, abs(p[1]) - y, p[2] - z);
        return smooth(S.r * 0.95, S.r * 0.55, d) * 0.9;
      };
      sculpt(
        k, head,
        (p, n) => stain(
          p, n, max(hollow(p), kind === 'human' && p[0] < 33 && abs(p[1]) < 5 && abs(p[2] - 35.5) < 5.4 && p[0] > 20 ? 0.75 : 0)
        ),
        { box: S.box, cell: 2.8, name: `skull|${kind}` }
      );
      const tooth = (at, way, big, out) => k.on(
        { at, out: [0, 0, way], up: out },
        () => k.scaled(
          big > 1.5 ? 1 : 1.05, 0.8, 1,
          () => k.lathe(
            big > 1.5 ? [[1.9, 0], [1.7, 3 * big * 0.55], [0.9, 3 * big * 0.9], [0, 3 * big]]
              : [[1.55, -1], [1.95, 1.4], [1.85, 3.6], [1.1, 4.5], [0, 4.6]],
            { stuff: 'tooth', colour: blend(bone, '#fffbe8', 0.4), gloss: 0.4 }, { n: 8, crease: 60, bevel: 0 }
          )
        )
      );
      const row = (z, way, shift) => {
        for (let i = 0; S.arc && i < S.n; i++) {
          const t = (i + 0.5) / S.n, [x, y] = S.arc(t), corner_ = abs(abs(2 * t - 1) - 0.36) < 0.09;
          tooth([x + shift, y, z], way, corner_ && S.fang > 1 ? S.fang : 1, unit([1, y * 0.06, 0]));
        }
      };
      row(S.teeth[0], -1, 0);
      if (jaw)
        k.joint('jaw', {
          kind: 'spring', at: S.hinge, axis: [0, 0, -1], stiff: 150, damp: 2.4, gain: 1.1, most: 13
        }, () => k.move(0, 0, S.arc ? -1.5 : 0, () => {
          sculpt(k, S.lower(), stain, { box: S.jawBox, cell: 2.6, name: `skulljaw|${kind}` });
          row(S.teeth[1], 1, -1.2);
        }));
      if (jaw)
        for (const y of [-1, 1])
          k.on({ at: [S.hinge[0], y * (kind === 'crow' ? 16 : 25.4), S.hinge[2]], out: [0, y, 0] }, () => screw(k, 1.7, 'brass'));
      for (const y of [-1, 1])
        if (eyes !== 'hollow')
          k.on({
            at: add([S.socket[0], y * S.socket[1], S.socket[2]], [-1, 0, 0]), out: kind === 'crow' ? [0.2, y, 0] : [1, y * 0.25, 0],
            up: [0, 0, 1]
          }, () => {
            if (eyes === 'marbles') {
              k.ball(S.r * 0.72, [0, 0, 0], { stuff: 'lacquer', colour: glow });
              k.scaled(1, 1, 0.3, () => k.ball(S.r * 0.3, [0, 0, S.r * 2.1], 'lacquer'));
            }
            else if (eyes === 'bolts') {
              k.prism([ring(6, (a) => [S.r * 0.62 * cos(a), S.r * 0.62 * sin(a)])], 0, S.r * 0.45, 'steel', { bevel: 0.6 });
              k.lathe([[S.r * 0.3, S.r * 0.44], [S.r * 0.3, S.r * 0.8], [0, S.r * 0.86]], 'steel');
            }
            else
              for (const [q, c, z] of [[0.8, '#f2efe4', 0], [0.3, '#101010', 0.9]])
                k.lathe(
                  [[0, z], [S.r * q, z], [S.r * q, z + 0.9], [0, z + 1]], { stuff: 'plastic', colour: c, gloss: 0.6 },
                  z ? { u: S.r * 0.22 * y, v: -S.r * 0.3 } : {}
                );
          });
      k.lathe(
        [[0, 0], [15, 0], [14.4, 2], [8, 3.4], [6, 9], [5, kind === 'human' ? 26 : 24], [0, 30]], 'black-oxide',
        { u: -8, crease: 40 }
      );
    });
  },

  // Felt, stuffed hard, every rib sewn. The pot is real, so is the gravel
  cactus(k, s) {
    const { kind, flower, face } = s.takes, arms = clamp(round(s.takes.arms), 0, 4), [green, clay, bloom = '#ff5fa2'] = s.colours,
      dark = shaded(green, -0.38);
    doll(k, s, () => {
      k.lathe(
        [[0, 0], [15.4, 0], [20.4, 19, 0.8], [22.6, 19.4, 0.8], [23.2, 26, 1], [20.6, 26, 0.8], [19.6, 21], [0, 21]],
        { stuff: 'ceramic', colour: clay }, { crease: 30, bevel: 0.6 }
      );
      k.lathe([[0, 0], [19, 0], [22, 3.4], [21, 3.6], [18, 1.6], [0, 1.6]], { stuff: 'ceramic', colour: shaded(clay, -0.08) });
      for (let i = 0; i < k.fine(60, 18); i++) {
        const a = i * 2.39996, r = 19.4 * sqrt((i + 0.5) / 60), q = 1.2 + 1.5 * hash(i);
        k.move(
          r * cos(a), r * sin(a), 21.4,
          () => k.scaled(
            1, 0.8, 0.7,
            () => k.ball(q, [0, 0, 0], { stuff: 'ceramic', colour: ['#9a8c78', '#6e6458', '#c2b49c'][i % 3] }, { n: 6 })
          )
        );
      }
      const felt = (u, ribs, t = 0) => ({ stuff: 'felt', colour: blend(dark, green, abs(cos((TAU * u * ribs) / 2)) ** 0.7) }),
        needles = (at, out, up, r) => {
          if (k.near) for (const t of [20, 80, 140]) {
            const a = t * PI / 180, z = unit(out), x = unit(cross(up, z)), y = cross(z, x),
              d = add(x.map((v) => v * cos(a)), y, sin(a));
            thread(k, add(at, d, -r), add(at, d, r), z, 0.3, { stuff: 'wool', colour: '#f7f2e2' });
          }
        };
      const column = (path, r, ribs, cap = 0.2) => {
        const f = loft(k, path, (a, t) => {
          const top = t > 1 - cap ? sqrt(max(0.0004, 1 - ((t - 1 + cap) / cap) ** 2)) : 1,
            w = r(t) * top * (0.84 + 0.18 * abs(cos((a * ribs) / 2)) ** 0.6);
          return [w * cos(a), w * sin(a)];
        }, (u, t) => felt(u, ribs, t), { n: k.fine(ribs * 5, ribs * 2), up: [1, 0, 0], caps: [false, true] });
        for (let i = 0; i < ribs; i++) for (let j = 1; j < 6; j++) {
          const t = (j - 0.4 * (i % 2)) / 6 * (1 - cap * 0.5), q = f[round(t * (f.length - 1))], a = TAU * i / ribs,
            w = r(t) * 1.03, d = add(q.x.map((v) => v * cos(a)), q.y, sin(a));
          needles(add(q.p, d, w * (t > 1 - cap ? 0.92 : 1)), d, q.t, 2.1);
        }
        return f;
      };
      let front = 13.4, eyes = 62, tip = [0, 0, 97];
      if (kind === 'saguaro') {
        column(list(k.fine(26, 12), (i, t) => [1.5 * sin(t * 3), 0, 18 + 80 * t]), (t) => 12.6 + 1.6 * sin(PI * t), 9, 0.17);
        for (let i = 0; i < arms; i++) {
          const a = [1.35, -1.7, 2.6, -0.6][i] , z = [46, 38, 62, 66][i], d = [cos(a), sin(a), 0], up = [24, 32, 18, 15][i],
            rr = [6.6, 7, 5.6, 5.2][i],
            line = curve(
              [add([0, 0, z], d, 9), add([0, 0, z + 1], d, 19), add([0, 0, z + 7], d, 24.6), add([0, 0, z + up], d, 25.4)],
              k.fine(22, 11)
            );
          column(line, () => rr, 7, 0.24);
          if (flower && i % 2 === 0)
            k.on({ at: add(line.at(-1), [0, 0, 0.4]), out: [d[0] * 0.25, d[1] * 0.25, 1] }, () => blossom(k, 5.6, bloom, i));
        }
      } else if (kind === 'barrel') {
        const path = list(k.fine(24, 12), (i, t) => [0, 0, 17 + 52 * t]);
        column(path, (t) => 27 * sin(PI * (0.2 + 0.6 * t)) ** 0.7, 14, 0.34);
        front = 27;
        eyes = 46;
        tip = [0, 0, 68.6];
        for (let i = 0; i < arms; i++) {
          const a = 1.9 + i * 1.5, c = [23 * cos(a), 23 * sin(a), 27 + 4 * i];
          column(
            list(12, (j, t) => add(c, [2 * t * cos(a), 2 * t * sin(a), 17 * t])), (t) => 8 * sin(PI * (0.2 + 0.6 * t)) ** 0.7, 8,
            0.34
          );
        }
      } else {
        // pads: two flat ovals sewn together round the edge, one growing out of the other
        const pad = (at, up, w, h, look) => k.on({ at, out: look, up }, () => {
          const e = (g, q) => [w * q * cos(g), h * (0.96 + q * sin(g)) * 1];
          for (const side of [1, -1]) surface(k, k.fine(30, 16), 6, (u, v) => {
            const g = TAU * u, q = 1 - v, p = e(g, q);
            return [p[0], p[1], side * 4.6 * sqrt(max(0, 1 - q ** 2.6))];
          }, (u, v) => (
            { stuff: 'felt', colour: shaded(green, -0.2 * (1 - v) ** 4 + 0.05 * wobble(u * 9, v * 4)) }
          ), { closed: true, flip: side < 0 });
          stitches(
            k, ring(41, (g) => [...e(g, 0.95), 2.4]), { stuff: 'wool', colour: shaded(green, 0.45) },
            { long: 2.4, gap: 1.8, r: 0.34 }
          );
          for (let i = 0; i < 16; i++) {
            const g = i * 2.39996, q = 0.86 * sqrt((i + 0.5) / 16), p = e(g, q);
            needles([...p, 4.6 * sqrt(1 - q ** 2.6) + 0.2], [0, 0, 1], [0, 1, 0], 1.8);
          }
        });
        pad([0, 0, 19], [0, 0, 1], 19, 24, [1, 0, 0]); front = 4.8; eyes = 46; tip = [0, 0, 64];
        const more = [
          [[0, 12, 57], [0, 0.55, 1], 12, 15], [[0, -14, 52], [0, -0.8, 1], 10.5, 13], [[0, 2, 63], [0, -0.12, 1], 9.5, 12.5],
          [[0, 27, 74], [0, 0.9, 0.7], 7.5, 9]
        ].slice(0, arms);
        more.forEach(([p, u, w, h], i) => {
          pad(add(p, [i % 2 ? 2 : -1.5, 0, 0]), u, w, h, [1, i % 2 ? 0.25 : -0.2, 0]);
          const v = unit(u);
          if (flower && i < 3) k.on({ at: add(p, v, h * 1.94), out: add(v, [0.35, 0, 0]) }, () => blossom(k, 5, bloom, i));
        });
      }
      if (flower) k.on({ at: tip, out: [0.18, 0.05, 1] }, () => { if (kind !== 'paddle' || !arms) blossom(k, 8.4, bloom, 3, 7); });
      if (face !== 'none') {
        const wide = kind === 'barrel' ? 7.4 : 4.6,
          x = (y) => sqrt(max(0, front * front - y * y * (kind === 'paddle' ? 0 : 1))) + 0.7;
        for (const y of [-1, 1]) {
          eyeOf(k, 'beads', [x(wide) - 0.4, y * wide, eyes], [1, y * wide / front * (kind === 'paddle' ? 0 : 1), 0], 1.7);
          k.on(
            {
              at: [x(wide * 1.5) - 0.2, y * wide * 1.6, eyes - 4.4], out: [
                1, y * wide * 1.5 / front * (kind === 'paddle' ? 0 : 1), 0
              ]
            },
            () => k.scaled(1.3, 1, 0.3, () => k.ball(1.7, [0, 0, 0], { stuff: 'felt', colour: bloom }))
          );
        }
        const bend = face === 'smile' ? 1 : -1;
        k.lock(list(9, (i, t) => {
          const y = (t - 0.5) * wide * 1.2;
          return [x(y), y, eyes - 4.4 - bend * 1.7 * cos((t - 0.5) * PI) + (bend < 0 ? -1.6 : 0)];
        }), 0.95, { stuff: 'wool', colour: '#1a1512' }, { flat: 0.9 });
        if (face === 'grumpy')
          for (const y of [-1, 1])
            k.lock(
              [[x(wide), y * (wide - 2.2), eyes + 2.2], [x(wide), y * (wide + 2.4), eyes + 4.4]], 1.2,
              { stuff: 'wool', colour: '#1a1512' }, { flat: 0.9 }
            );
      }
    });
  },
};
const both2 = (draw) => [-1, 1].flatMap(draw);
