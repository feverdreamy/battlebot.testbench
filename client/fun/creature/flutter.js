// Wings and tails of thin cloth on wire: a butterfly's, a fish's.
import { add, blend, clamp, hash, mix, unit } from '../maker.js';
import { curve, faced, lerp, lies, list, ring, screw, shaded, smooth, surface, wobble } from './form.js';

const { PI, abs, cos, hypot, max, min, round, sin } = Math, TAU = 2 * PI;
const wingFrame = (k, draw) => faced(k, lies(k) ? { y: 'up', x: 'back' } : { x: 'back', y: 'up' }, draw);
const foot = (k, r) => {
  k.lathe([[0, 0], [r * 1.9, 0], [r * 1.9, r * 0.35], [r, r * 0.6], [r * 0.85, r * 1.5], [0, r * 1.5]], 'alu', { crease: 40 });
  if (k.near) for (const a of [30, 150, 270]) k.turned('z', a, () => k.move(r * 1.45, 0, r * 0.35, () => screw(k, r * 0.2)));
};
const inside = (p, [x, y]) => {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  return hit;
};
/** An outline drawn inwards by d on all sides, points that ran out of it left away */
function shrunk(p, d) {
  const n = p.length, area = p.reduce((s, a, i) => {
    const b = p[(i + 1) % n];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0), way = area > 0 ? 1 : -1, out = [];
  p.forEach((q, i) => {
    const a = p[(i + n - 1) % n], b = p[(i + 1) % n], t = unit([b[0] - a[0], b[1] - a[1], 0]),
      m = [q[0] - t[1] * d * way, q[1] + t[0] * d * way];
    if (inside(p, m) && p.every((r, j) => abs(j - i) < 3 || abs(j - i) > n - 3 || hypot(r[0] - m[0], r[1] - m[1]) > d * 0.93))
      out.push(m);
  });
  return out;
}

// Four kinds, each as two outlines (0..1 of the span, x along the arm) and what is printed on them
const KINDS = {
  monarch: {
    fore: [[0, 0], [0.12, 0.2], [0.45, 0.46], [0.8, 0.62], [0.97, 0.58], [0.93, 0.36], [0.72, 0.14], [0.4, 0.01], [0.12, -0.03]],
    hind: [[0.02, 0], [0.3, 0.02], [0.56, -0.02], [0.68, -0.18], [0.62, -0.38], [0.4, -0.52], [0.2, -0.44], [0.06, -0.2]],
    border: 0.055, eyes: 0
  },
  peacock: {
    fore: [[0, 0], [0.1, 0.22], [0.4, 0.48], [0.76, 0.56], [0.92, 0.44], [0.8, 0.3], [0.84, 0.14], [0.6, 0.02], [0.12, -0.03]],
    hind: [
      [0.02, 0], [0.34, 0.03], [0.64, -0.02], [0.78, -0.16], [0.68, -0.3], [0.7, -0.46], [0.44, -0.5], [0.2, -0.38], [0.05, -0.18]
    ],
    border: 0.035, eyes: 1
  },
  swallowtail: {
    fore: [[0, 0], [0.12, 0.24], [0.46, 0.5], [0.84, 0.66], [0.96, 0.54], [0.82, 0.28], [0.56, 0.08], [0.12, -0.03]],
    hind: [
      [0.02, 0], [0.32, 0.02], [0.54, -0.08], [0.6, -0.3], [0.52, -0.5], [0.62, -0.84], [0.52, -0.9], [0.4, -0.58], [0.2, -0.42],
      [0.05, -0.18]
    ],
    border: 0.045, eyes: 0.4
  },
  moth: {
    fore: [[0, 0], [0.16, 0.2], [0.5, 0.36], [0.86, 0.42], [1, 0.32], [0.82, 0.1], [0.5, -0.04], [0.14, -0.06]],
    hind: [[0.02, -0.02], [0.3, -0.02], [0.58, -0.1], [0.62, -0.28], [0.44, -0.44], [0.2, -0.4], [0.05, -0.2]], border: 0.03,
    eyes: 0.8
  },
};

export const flutter = {
  // Printed on both sides of a stiffened silk, ironed over a frame of wire: the veins are the wire
  'butterfly-wing'(k, s) {
    const S = s.size, { kind, open } = s.takes, veins = clamp(round(s.takes.veins), 2, 9),
      [main, dark, pale, spot = '#4a78c8'] = s.colours, K = KINDS[kind], frayed = kind === 'moth';
    // on a lid it is held up, as they do when they sit; beside a robot it is spread to the back
    wingFrame(k, () => k.turned('z', lies(k) ? 56 : 0, () => {
      foot(k, S * 0.022);
      const leaf =
        (points, root, z, name, tilt) => k.joint(name, {
          kind: 'spring', at: [0, 0, z], axis: unit([1, name === 'fore' ? 0.55 : -0.5, 0]), stiff: 210, damp: 2.4, gain: 1.4, most: 24
        }, () => k.turned('x', tilt, () => {
          const edge = curve([...points, points[0]].map(([x, y]) => [x * S, y * S, 0]), k.fine(76, 30)).slice(0, -1).map(
            ([x, y], i) => [x + S * 0.006 * (frayed ? sin(i * 2.6) : wobble(i * 0.9, 1)), y + S * 0.006 * (frayed ? cos(i * 2.3) : 0)]
          ),
            bow = (x, y) => z + S * 0.05 * sin(PI * min(1, hypot(x, y) / S)) + S * 0.012 * sin(Math.atan2(y, x) * 9)
              * min(1, hypot(x, y) / S * 2), fine = k.fine(S * 0.045, S * 0.12), silk = (colour) => (
                { stuff: 'silk', colour, pattern: 'twill', pitch: 0.7 }
              );
          k.sheet(edge, silk(dark), { thick: 0.5, bend: bow, fine });
          // veins fan out from the root to the edge; between two of them lies one printed field
          const far = edge.map(
            (p, i) => ({ i, a: Math.atan2(p[1] - root[1] * S, p[0] - root[0] * S), d: hypot(...p) })
          ).filter((q) => q.d > S * 0.3),
            from = far[0].i, to = far.at(-1).i,
            ends = list(veins + 1, (i, t) => round(mix(from, to, t)));
          const field = (poly, colour, lift) => {
            if (poly.length > 4)
              for (const side of [1, -1])
                k.sheet(poly, silk(colour), { thick: 0, bend: (x, y) => bow(x, y) + side * (0.34 + lift), fine: fine * 1.2 });
          };
          const cell = root.map((x) => x * S), c0 = cell;
          for (let v = 0; v < veins; v++) {
            const a = edge[ends[v]], b = edge[ends[v + 1]], rim = edge.slice(ends[v], ends[v + 1] + 1),
              poly = shrunk(
                [
                  c0, ...list(4, (i, t) => lerp(c0, a, 0.2 + t * 0.7)), ...rim.slice(0),
                  ...list(4, (i, t) => lerp(b, c0, 0.1 + t * 0.7))
                ],
                S * 0.012
              ),
              trimmed = poly.map((p) => {
                const q = [p[0] - c0[0], p[1] - c0[1]], l = hypot(...q);
                return l < 1 ? p : [c0[0] + q[0] * (1 - K.border / max(0.3, l / S)), c0[1] + q[1] * (1 - K.border / max(0.3, l / S))];
              });
            field(trimmed, blend(main, v % 2 ? pale : dark, 0.1 * hash(v + z)), 0);
            const mid = lerp(a, b, 0.5), dir = unit([mid[0] - c0[0], mid[1] - c0[1], 0]),
              long = hypot(mid[0] - c0[0], mid[1] - c0[1]);
            // a glow of the pale colour towards the root, and dots in the dark hem
            if (kind !== 'monarch')
              field(
                shrunk(trimmed, S * 0.022).map((p) => lerp(p, add([...c0, 0], dir, long * 0.62).slice(0, 2), 0.42)),
                blend(main, pale, 0.55), 0.12
              );
            if (k.near)
              for (const [t, r] of kind === 'monarch' ? [[0.965, 0.0095], [0.915, 0.007]] : [[0.955, 0.011]])
                for (const u of [0.3, 0.7]) {
                  const q = lerp(a, b, u), e = add([...c0, 0], [q[0] - c0[0], q[1] - c0[1], 0], t);
                  field(ring(9, (g) => [e[0] + S * r * cos(g), e[1] + S * r * sin(g)]), pale, 0.1);
                }
          }
          if (K.eyes) {
            const at = far[round(far.length * (name === 'fore' ? 0.42 : 0.5))].i,
              p = lerp(c0, edge[at], name === 'fore' ? 0.7 : 0.66), R = S * 0.085 * K.eyes * (name === 'fore' ? 1 : 0.9);
            [[1, dark], [0.86, pale], [0.64, spot], [0.34, dark], [0.14, '#ffffff']].forEach(
              ([q, c], i) => field(
                ring(22, (g) => [p[0] + R * q * cos(g) + (i === 4 ? -R * 0.14 : 0), p[1] + R * q * sin(g) + (i === 4 ? R * 0.14 : 0)]),
                c, 0.2 + i * 0.09
              )
            );
          }
          for (const side of [1, -1]) for (let v = 0; v <= veins; v++) {
            const b = edge[ends[v]];
            k.pipe(list(7, (i, t) => {
              const p = lerp(c0, b, t * 0.99), w = S * 0.012 * sin(PI * t) * (v % 2 ? 1 : -1);
              return [p[0] + w, p[1] - w * 0.5, bow(p[0], p[1]) + side * 0.4];
            }), S * 0.0042, { stuff: 'enamel', colour: dark }, { sides: 5, size: (t) => 1.3 - 0.8 * t });
          }
          k.pipe(
            [...edge, edge[0]].map(([x, y]) => [x, y, bow(x, y)]), S * 0.0045, { stuff: 'enamel', colour: dark },
            { sides: 5, step: S * 0.03 }
          );
        }));
      leaf(K.hind, [0.03, -0.02], S * 0.022, 'hind', -6 - 34 * (1 - open));
      leaf(K.fore, [0.02, 0.01], S * 0.034, 'fore', -2 - 40 * (1 - open));
      k.pipe(
        [[-S * 0.01, -S * 0.05, S * 0.03], [0, 0, S * 0.04], [S * 0.01, S * 0.05, S * 0.035]], S * 0.017,
        { stuff: 'pile', colour: dark }, { ends: 'round', size: (t) => 0.7 + 0.5 * sin(PI * t) }
      );
    }));
  },

  // Rays of nylon with a glazed skin between, split at the end like the real thing
  'fish-tail'(k, s) {
    const H = s.size, { kind, fork } = s.takes, rays = clamp(round(s.takes.rays), 5, 40),
      [root, tip, dark = shaded(root, -0.55)] = s.colours, veil = kind === 'veil',
      L = H * ({ goldfish: 0.95, tuna: 0.62, veil: 1.35, koi: 0.8 }[kind]);
    // on a lid the fish has dived in: only the tail is left to be seen
    faced(k, lies(k) ? { x: 'up', y: 'back' } : { x: 'off', y: 'up' }, () => {
      const spread = { goldfish: 62, tuna: 58, veil: 50, koi: 48 }[kind] * PI / 180, reach = (u) => {
        const a = abs(2 * u - 1);
        return L * (
          kind === 'tuna' ? 0.42 + 0.75 * a ** 2.2 : (1 - 0.42 * fork) + 0.42 * fork * a ** 1.5 + (veil ? 0.12 * sin(u * 17) : 0)
        ) * (1 - (kind === 'koi' ? 0.12 : 0.05) * a ** 6);
      },
        n = k.fine(rays * 3, rays), m = k.fine(22, 8), sway = (u, v) => H * (
          0.1 * sin(PI * v * 1.1) + (veil ? 0.13 : 0.05) * sin(u * 11 + v * 4.6) * v ** 1.5
        ),
        point = (u, v) => {
          const a = (1 - 2 * u) * spread * (0.55 + 0.45 * v ** 0.7), l = reach(u) * v;
          return [
            H * 0.1 + l * cos(a * (veil ? 0.9 : 1)), H * 0.075 * (1 - 2 * u) * (1 - v) + l * sin(a) - (veil ? L * 0.12 * v * v : 0),
            sway(u, v)
          ];
        };
      k.joint('tail', { kind: 'spring', at: [H * 0.05, 0, 0], axis: [1, 0, 0], stiff: 95, damp: 1.9, gain: 1.6, most: 32 }, () => {
        k.limp(() => {
          surface(k, n, m, (u, v) => {
            const p = point(u, v), t = u * rays, split = v > 0.8 ? 0.35 * (v - 0.8) * L * abs(sin(PI * t)) ** 0.5 : 0,
              ridge = H * 0.004 * cos(TAU * t);
            return [p[0] - split, p[1], p[2] + ridge];
          },
            (u, v) => (
              {
                stuff: 'silk', colour: blend(
                  blend(root, tip, smooth(0.1, 0.95, v + 0.08 * wobble(u * 16, 3))), dark,
                  0.75 * smooth(0.55, 0.9, wobble(u * 9 + 2, v * 5 + 1) * 0.5 + 0.5) * (kind === 'koi' ? 1 : 0.12)
                )
              }
            ), { thick: 0.5 });
        }, { from: [H * 0.1, 0, 0], long: L, most: H * 0.2 });
        for (let i = 0; i <= rays; i++) {
          const u = clamp((i + 0.0) / rays, 0.004, 0.996);
          k.pipe(
            Array.from({ length: m }, (_, j) => add(point(u, j / m), [0, 0, H * 0.0055])), H * 0.0066,
            { stuff: 'resin', colour: blend(root, tip, 0.45) }, { sides: 5, size: (t) => 1.25 - 0.6 * t }
          );
        }
        // the root: scales on a stump of foam
        k.on({ at: [0, 0, 0], out: [1, 0, 0], up: [0, 1, 0] }, () => k.scaled(0.5, 1, 1, () => {
          k.lathe(
            [[H * 0.12, 0], [H * 0.125, H * 0.03], [H * 0.1, H * 0.12], [H * 0.07, H * 0.2], [0, H * 0.22]],
            { stuff: 'candy', colour: root, pattern: 'scales', pitch: H * 0.035 }, { crease: 80 }
          );
        }));
      });
      k.on(
        { out: [1, 0, 0] },
        () => k.lathe(
          [[0, 0], [H * 0.12, 0], [H * 0.11, H * 0.02], [H * 0.06, H * 0.03], [0, H * 0.03]], { stuff: 'rubbery', colour: dark },
          { crease: 50 }
        )
      );
    });
  },
};
