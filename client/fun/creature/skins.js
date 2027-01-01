// Shells, paws, claws, tentacles, bones and what grows on a robot that has stood in a wood.
import { add, blend, clamp, hash, mix, unit } from '../maker.js';
import { egg, gut, join } from './blob.js';
import {
  curve, faced, facing, hundred, lerp, lies, list, loft, plush, ring, screw, sculpt, shaded, smooth, standing, stitches, surface,
  wayIn, wobble
} from './form.js';
import { blossom } from './ears.js';

const { PI, abs, atan2, cos, floor, hypot, max, min, pow, round, sin, sqrt } = Math, TAU = 2 * PI;
/** On a lid it lies with x to the front, on a wall with x hanging down. z off the surface */
const lying = (k, draw) => faced(k, lies(k) ? { z: 'up', x: 'front' } : { z: 'off', x: 'down' }, draw);

// The plates of a turtle in a circle of radius 1, y along its back: five down the middle, four to each side, and the rim
const ROWS = [-0.79, -0.5, -0.16, 0.2, 0.53, 0.79], MID = ROWS.slice(1).map((y, i) => (y + ROWS[i]) / 2);
function scutes() {
  const out = [], on = (a, r = 0.835) => [r * cos(a), r * sin(a)], angle = ([x, y]) => atan2(y, x);
  MID.forEach(
    (m, i) => out.push(
      { what: 'back', p: [[-0.19, ROWS[i]], [0.19, ROWS[i]], [0.3, m], [0.19, ROWS[i + 1]], [-0.19, ROWS[i + 1]], [-0.3, m]] }
    )
  );
  const cuts = [angle([0.19, ROWS[0]]), -0.66, 0.02, 0.68, angle([0.19, ROWS[5]])];
  for (const side of [1, -1]) for (let c = 0; c < 4; c++) {
    const p = [
      ...(c === 0 ? [[0.19, ROWS[0]]] : []), [0.3, MID[c]], [0.19, ROWS[c + 1]], [0.3, MID[c + 1]],
      ...(c === 3 ? [[0.19, ROWS[5]]] : []), ...list(7, (i, t) => on(mix(cuts[c + 1], cuts[c], t)))
    ];
    out.push({ what: 'side', p: side > 0 ? [...p].reverse() : p.map(([x, y]) => [-x, y]) });
  }
  for (let i = 0; i < 24; i++) {
    const a = (TAU * (i + 0.5)) / 24, b = a + TAU / 24;
    out.push({ what: 'rim', p: [on(a, 0.85), on(a, 1), on((a + b) / 2, 1.02), on(b, 1), on(b, 0.85)] });
  }
  return out;
}

export const skins = {
  // Vacuum-formed over a plaster turtle, the plates laid on one by one and rubbed with shoe polish
  shell(k, s) {
    const L = s.size, W = L * 0.8, H = L * s.takes.high, { pattern, spikes } = s.takes, [green, ochre] = s.colours,
      dark = shaded(green, -0.62), a = W / 2 * 0.98, b = L / 2 * 0.98;
    faced(k, lies(k) ? { z: 'up', y: 'front' } : { z: 'off', y: 'up' }, () => {
      const dome = (x, y) => H * (0.06 + 0.94 * pow(max(0, 1 - min(1, hypot(x, y)) ** 2.5), 0.62)) * (1 - 0.1 * y),
        at = (x, y) => [x * a, y * b, dome(x, y)];
      surface(k, k.fine(44, 20), k.fine(10, 5), (u, v) => {
        const g = TAU * u, r = 1 - v;
        const p = at(r * cos(g), r * sin(g));
        return [p[0], p[1], p[2] * 0.96 - 0.2];
      }, { stuff: 'horn', colour: dark }, { closed: true });
      k.sweep(
        ring(49, (g) => [a * 1.015 * cos(g), b * 1.015 * sin(g), H * 0.035]),
        [[-L * 0.016, -H * 0.04], [L * 0.024, -H * 0.04], [L * 0.02, H * 0.015], [L * 0.004, H * 0.04], [-L * 0.016, H * 0.02]],
        { stuff: 'horn', colour: shaded(green, -0.4) }, { closed: true, up: [0, 0, 1], crease: 40, step: L * 0.05 }
      );
      const steps = pattern === 'plain' ? 0 : k.fine(4, 2);
      scutes().forEach(({ what, p }, n) => {
        const c = p.reduce((q, r) => [q[0] + r[0] / p.length, q[1] + r[1] / p.length], [0, 0]),
          out = what === 'side' ? [c[0] * 0.94, c[1]] : c, m = what === 'rim' ? 1 : k.fine(4, 2),
          line = p.flatMap((q, i) => list(m, (j) => {
            const r = p[(i + 1) % p.length], t = j / m;
            return [q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t];
          })),
          big = what === 'rim' ? 0.4 : 1, rows = what === 'rim' ? 3
            : 3 + steps * 2, tall = L * 0.012 * big + (what === 'rim' ? 0 : spikes * L * 0.13 * (what === 'back' ? 1 : 0.8)), shift = 0.965;
        const stages = what === 'rim' ? [[1, -0.3], [0.94, 0.35], [0, 0.6]] : [
          [1, -0.35], [0.97, 0.12],
          ...list(
            steps * 2, (i, t) => [0.93 - 0.66 * ((floor(i / 2) + (i % 2)) / steps), 0.2 + 0.7 * ((floor((i + 1) / 2)) / steps)]
          ),
          [0.2, 0.98], [0, 1]
        ];
        surface(k, line.length, stages.length - 1, (u, v) => {
          const i = round(u * line.length) % line.length, [f, z] = stages[round(v * (stages.length - 1))],
            q = [out[0] + (line[i][0] - out[0]) * f * shift, out[1] + (line[i][1] - out[1]) * f * shift], r = at(...q),
            lift = z < 0 ? z * L * 0.01 : tall * (spikes && what !== 'rim' ? z * (0.12 + 0.88 * (1 - f) ** 1.7) : z);
          const g = [q[0] * H / a * 1.6, q[1] * H / b * 1.6, 1], w = unit(g);
          return [r[0] + w[0] * lift, r[1] + w[1] * lift, r[2] + w[2] * lift];
        }, (u, v) => {
          const f = stages[round(v * (stages.length - 1))][0],
            ray = pattern === 'star' && abs(((u * line.length * 0.55 + n * 0.3) % 1) - 0.5) < 0.2,
            warm = pattern === 'rings' ? smooth(0.95, 0.15, f) * (round(v * (stages.length - 1)) % 2 ? 1 : 0.72)
              : pattern === 'star' ? (ray || f < 0.25 ? 0.95 : 0.06) : 0.1;
          return { stuff: 'horn', colour: blend(shaded(green, -0.14 * hash(n * 3)), ochre, clamp(warm)), gloss: 0.5 };
        }, { closed: true });
      });
      if (k.near)
        for (const g of [0.6, 2.54, 3.74, 5.68])
          k.move(a * 1.03 * cos(g), b * 1.03 * sin(g), H * 0.05, () => screw(k, L * 0.009, 'brass'));
    });
  },

  // Cast in dark resin, pushed into a pad with a drop of glue each
  claws(k, s) {
    const W = s.size, { kind, long } = s.takes, toes = clamp(round(s.takes.toes), 1, 6), [horny, skin = '#8a6a48'] = s.colours,
      soft = kind === 'bear' || kind === 'cat',
      fan = { bird: 74, bear: 34, sloth: 14, cat: 44 }[kind], reach = {
        bird: 0.46, bear: 0.2, sloth: 0.26, cat: 0.2
      }[kind], thick = {
        bird: 0.075, bear: 0.12, sloth: 0.12, cat: 0.12
      }[kind], claw = { bird: 0.34, bear: 0.4, sloth: 0.8, cat: 0.3 }[kind] * long;
    lying(k, () => hundred(k, W, () => k.move(-22, 0, 0, () => {
      const ray = list(toes, (i, t) => ((t - 0.5) * fan * PI) / 180 * (toes > 1 ? 1 : 0)), tip = (g) => {
        const y0 = toes > 1 ? sin(g) / sin((fan * PI) / 360) * 26 * (soft || kind === 'sloth' ? 1 : 0.25) : 0;
        return [
          [8, y0 * 0.6, 12], [22 + reach * 45 * cos(g), y0 + reach * 62 * sin(g), 19],
          [24 + reach * 100 * cos(g), y0 + reach * 100 * sin(g), 9 + thick * 30]
        ];
      },
        r = thick * 100, body = join(6, egg([0, 0, 9], [26, soft || kind === 'sloth' ? 34 : 19, 15]), ...ray.map((g) => {
          const p = tip(g);
          return gut(curve(p, 6).map((q, i) => [...q, r * (kind === 'bird' ? 0.92 + 0.13 * cos(i * 2) : 0.95 + 0.12 * sin(i))]));
        }), ...(kind === 'bird' ? [gut([[-4, 0, 12, 7], [-28, 0, 15, 6.4], [-44, 0, 7, 5.4]])] : [])),
        flat = (x, y, z) => max(body(x, y, z), 0.5 - z), box = [[-54, -58, -2], [88, 58, 36]];
      if (soft)
        plush(
          k, flat,
          {
            colour: skin, deep: 3, hair: 0.8, layers: k.fine(5, 2), box, cell: 4.4, name: `claw|${kind}|${toes}`, lay: [0.5, 0, -0.1]
          }
        );
      else
        sculpt(
          k, flat,
          (p) => (
            {
              stuff: 'hide', colour: blend(skin, shaded(skin, 0.3), smooth(4, 26, p[2]) * 0.5), ...(
                kind === 'bird' ? { pattern: 'scales', pitch: 4.6 } : {}
              )
            }
          ),
          { box, cell: 3.8, name: `claw|${kind}|${toes}` }
        );
      for (const [i, g] of [...ray, ...(kind === 'bird' ? [PI] : [])].entries()) {
        const back = i === toes && kind === 'bird', p = back ? [-44, 0, 7] : tip(g)[2], d = back ? [-1, 0, 0] : [cos(g), sin(g), 0],
          l = claw * 100 * (back ? 0.75 : 1), q = r * (kind === 'bird' ? 0.8 : 0.62);
        const path = curve(
          [
            add(p, d, -r * 0.4), add(add(p, d, l * 0.36), [0, 0, l * 0.2]), add(add(p, d, l * 0.74), [0, 0, l * 0.12]),
            add(add(p, d, l * 0.95), [0, 0, -min(p[2] - 1, l * 0.32)])
          ],
          k.fine(18, 8)
        );
        loft(k, path, (a, t) => {
          const w = q * (1 - t) ** 0.62 * (1 + 0.04 * sin(t * 60));
          return [w * cos(a) * 0.72, w * (sin(a) < 0 ? 0.72 : 1.12) * sin(a)];
        }, (u, t) => (
          { stuff: 'horn', colour: blend(shaded(horny, 0.24), horny, smooth(0, 0.45, t)), gloss: 0.6 }
        ), { n: k.fine(14, 8), up: [0, 0, 1], caps: [false, true] });
        k.on(
          { at: add(p, d, r * 0.35), out: add(d, [0, 0, 0.28]) },
          () => k.scaled(
            1, 1.15, 1,
            () => k.lathe(
              [[q * 0.8, 0], [q * 1.02, q * 0.05], [q * 0.98, q * 0.3], [q * 0.74, q * 0.38]],
              { stuff: soft ? 'pile' : 'hide', colour: shaded(skin, -0.3) }, { crease: 80 }
            )
          )
        );
      }
    })));
  },

  // Sewn plush, stuffed, the pads of felt with a run of stitches round each
  paw(k, s) {
    const W = s.size, { kind, claws } = s.takes, toes = clamp(round(s.takes.toes), 2, 6), [fur, pad, nail = '#ece4d2'] = s.colours;
    facing(k, () => hundred(k, W, () => {
      const form = {
        cat: { palm: [27, 23], toe: 11.5, r: 33, fan: 116 }, bear: { palm: [33, 25], toe: 10, r: 36, fan: 104 },
        rabbit: { palm: [22, 30], toe: 9.5, r: 33, fan: 80 }
      }[kind],
        tips = list(toes, (i, t) => {
          const a = PI / 2 + ((0.5 - t) * form.fan * PI) / 180;
          return [form.r * cos(a) * 1.05, form.r * sin(a) * 0.98 - 1, form.toe * (1 + 0.1 * sin(PI * t))];
        }),
        body = join(
          7, egg([0, -9, 10], [form.palm[0] + 9, form.palm[1] + 8, 15]), egg([0, -24, 9], [form.palm[0] + 2, 17, 13]),
          ...tips.map(([x, y, r]) => egg([x, y, 11], [r + 2.6, r + 5.5, 13]))
        ), flat = (x, y, z) => max(body(x, y, z), 0.4 - z);
      plush(
        k, flat,
        {
          colour: (p) => shaded(
            fur, -0.12 * smooth(12, 2, p[2])
          ), deep: 3.4, hair: 0.8, box: [[-54, -48, -1], [54, 54, 28]], cell: 4.2, name: `paw|${kind}|${toes}`, lay: [0, -0.5, 0]
        }
      );
      const cushion = (x, y, a, b, top, bean) => {
        const n = k.fine(26, 14), form2 = (g, r) => {
          const q = bean ? 1 - 0.17 * max(0, sin(g)) ** 6 + 0.12 * max(0, -sin(g)) * abs(cos(g)) * 2 : 1;
          return [x + a * r * cos(g) * q, y + b * r * sin(g) * q];
        };
        surface(k, n, 6, (u, v) => {
          const g = TAU * u, t = 1 - v, p = form2(g, t);
          return [...p, top + 5.2 * sqrt(max(0, 1 - t * t)) - 1.4];
        }, (u, v) => ({ stuff: 'felt', colour: shaded(pad, -0.16 * (1 - v) ** 3) }), { closed: true });
        stitches(
          k, ring(n + 1, (g) => [...form2(g * (n + 1) / n * 1, 0.965), top + 0.6]), { stuff: 'wool', colour: shaded(pad, 0.42) },
          { long: 2.6, gap: 1.9, r: 0.42 }
        );
      };
      cushion(0, -11, form.palm[0] * 0.8, form.palm[1] * 0.7, 23.4, true);
      tips.forEach(([x, y, r], i) => {
        cushion(x, y - 1, r * 0.72, r * 0.86, 22.4, false);
        if (claws > 0.02) {
          const d = unit([x, y + 12, 0]), p = add([x, y, 10], d, r + 5), l = 26 * claws;
          k.pipe(
            curve([add(p, d, -5), add(add(p, d, l * 0.55), [0, 0, 5 * claws]), add(add(p, d, l), [0, 0, 1])], 10), r * 0.32,
            { stuff: 'horn', colour: nail, gloss: 0.5 }, { size: (t) => (1 - t) ** 0.6 + 0.03, ends: 'round' }
          );
        }
      });
      // the care label, sewn into the side seam
      if (k.near) k.on({ at: [-form.palm[0] - 6, -20, 7], out: [-0.35, 0, 1], up: [0.2, 1, 0] }, () => {
        k.sheet(
          [[-12, -4], [2, -4], [2, 4], [-12, 4]], { stuff: 'silk', colour: '#f2f0ea' }, { thick: 0.3, bend: (x) => 0.012 * x * x }
        );
        k.move(-5, 0, 0.55, () => {
          k.text('100% FLUFF', { stuff: 'ink', colour: '#33343a' }, { y: 1.3, size: 1.6 });
          k.text('do not iron', { stuff: 'ink', colour: '#33343a' }, { y: -1.4, size: 1.3 });
        });
      });
    }));
  },

  // Silicone poured into a printed mould, a spring inside. The suckers really stick, for about a second
  tentacle(k, s) {
    const L = s.size, { curl, kind } = s.takes, suckers = clamp(round(s.takes.suckers), 0, 60), [c, pale] = s.colours,
      r0 = L * 0.085 * (kind === 'squid' ? 0.8 : 1), n = k.fine(64, 24);
    // it curls towards who looks at it, or the suckers would be on the far side
    standing(k, () => k.turned('z', 180, () => {
      const path = [], ds = (L * 1.12) / n; let x = 0, z = 0;
      for (let i = 0; i <= n; i++) {
        const t = i / n, a = PI / 2 + 0.75 * sin(t * 2.6) * min(1, abs(curl)) * -0.6 + curl * TAU * 1.08 * t ** 2.7;
        path.push([x, L * 0.05 * sin(t * 5) * (1 - t), z]);
        x += ds * cos(a);
        z += ds * sin(a);
      }
      const thick = (t) => {
        const club = kind === 'squid' ? 0.75 * Math.exp(-(((t - 0.86) / 0.1) ** 2)) : 0;
        return r0 * (0.05 + 0.95 * (1 - t) ** 0.85 + club * 0.55) * (1 + 0.55 * Math.exp(-t * 15)) * (1 + 0.012 * sin(t * 190));
      };
      k.joint('arm', { kind: 'spring', axis: [0, 0, 1], stiff: 120, damp: 2.4, gain: 0.9, most: 20 }, () => k.limp(() => {
        const f = loft(k, path, (a, t) => {
          const q = thick(t), under = cos(a - PI);
          return [q * cos(a) * (under > 0 ? 0.86 : 1), q * sin(a) * 1.04];
        }, (u, t) => {
          const inside = smooth(0.35, 0.9, cos(TAU * u - PI)),
            spot = smooth(0.35, 0.75, wobble(u * 13 + t * 31, t * 47 + u * 9)) * (1 - inside);
          return { stuff: 'jelly', colour: blend(blend(c, pale, inside * 0.9), shaded(c, -0.45), spot * 0.6) };
        }, { n: k.fine(22, 11), up: [0, 1, 0], caps: [false, true] });
        for (let i = 0; i < suckers; i++) {
          const t = kind === 'squid' ? (
            i < suckers * 0.35 ? 0.05 + 0.65 * (i / (suckers * 0.35)) : 0.74 + 0.23 * ((i - suckers * 0.35) / (suckers * 0.65))
          ) : 0.05 + 0.9 * (i / suckers) ** 0.86,
            q = f[min(n, round(t * n))], r = thick(t), w = r * (kind === 'squid' ? 0.34 : 0.42), side = i % 2 ? 1 : -1,
            way = unit(add(q.x.map((v) => -v * 0.86), q.y, side * 0.42));
          k.on(
            { at: add(q.p, way, r * 0.86), out: way, up: q.t },
            () => k.lathe(
              k.near ? [
                [0, w * 0.1], [w * 0.42, w * 0.14], [w * 0.62, w * 0.5], [w * 0.86, w * 0.62], [w, w * 0.42], [w * 0.8, w * 0.1],
                [w * 0.62, 0]
              ] : [[0, w * 0.2], [w * 0.7, w * 0.5], [w, w * 0.3], [w * 0.7, 0]],
              { stuff: 'jelly', colour: shaded(pale, 0.12) }, { n: k.fine(12, 7), crease: 70, bevel: 0 }
            )
          );
        }
      }, { from: [0, 0, 0], long: L, most: L * 0.2 }));
      k.lathe(
        [[0, 0], [r0 * 2.1, 0], [r0 * 2.05, r0 * 0.12], [r0 * 1.7, r0 * 0.3], [r0 * 1.3, r0 * 0.42], [0, r0 * 0.5]],
        { stuff: 'rubbery', colour: shaded(c, -0.25) }, { crease: 60 }
      );
      if (k.near)
        for (const a of [40, 130, 220, 310]) k.turned('z', a, () => k.move(r0 * 1.86, 0, r0 * 0.16, () => screw(k, r0 * 0.15)));
    }));
  },

  // Resin bones on a rubber strip. x runs along the line, the ribs reach across it
  'bone-ribs'(k, s) {
    const n = clamp(round(s.takes.count_of), 2, 40), { kind, reach, worn } = s.takes, gap = s.long / n, half = (s.wide / 2) * reach,
      c = s.colours[0], way = k.wayBack ?? 1,
      bone = (i, more = 0) => (
        { stuff: 'tooth', colour: blend(shaded(c, more), '#6b4a26', 0.3 * worn * hash(i * 3 + 1)), gloss: -0.4 }
      );
    k.prism(
      [[[0, -s.wide * 0.05], [s.long, -s.wide * 0.05], [s.long, s.wide * 0.05], [0, s.wide * 0.05]]], 0, 1.2, ['rubber', '#1a1a1c'],
      { bevel: 0.3 }
    );
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, big = kind === 'fish' ? 1 - 0.62 * t : 0.72 + 0.34 * sin(PI * (0.14 + 0.72 * t)),
        v = min(gap * 0.46, s.wide * 0.17) * (0.7 + 0.3 * big), x = (i + 0.5) * gap;
      k.move(x, 0, 1.2, () => {
        // a vertebra: a waisted drum with a fin and two wings
        k.on(
          { at: [0, 0, v * 0.78], out: [1, 0, 0], up: [0, 0, 1] },
          () => k.lathe(
            [
              [0, -gap * 0.42], [v * 0.72, -gap * 0.42], [v * 0.82, -gap * 0.34], [v * 0.52, -gap * 0.06], [v * 0.55, gap * 0.1],
              [v * 0.82, gap * 0.34], [v * 0.72, gap * 0.42], [0, gap * 0.42]
            ],
            bone(i), { crease: 70, bevel: 0 }
          )
        );
        k.pipe(
          curve([[0, 0, v * 1.1], [-way * -v * 0.3, 0, v * 1.9], [way * v * 0.95, 0, v * (2.5 + (kind === 'dragon' ? 1.3 : 0))]], 7),
          v * 0.32, bone(i, 0.05), { size: (q) => 1.1 - 0.7 * q, ends: 'round', sides: 8 }
        );
        if (kind === 'spine') {
          for (const y of [-1, 1])
            k.pipe(
              curve([[0, y * v * 0.5, v], [way * v * 0.2, y * v * 1.5, v * 1.15], [way * v * 0.5, y * v * 2.1, v * 0.7]], 6),
              v * 0.26, bone(i), { size: (q) => 1.1 - 0.35 * q, ends: 'round', sides: 7 }
            );
          return;
        }
        const h = half * big;
        for (const y of [-1, 1]) {
          const broken = worn > 0 && hash(i * 11 + y) < worn * 0.32 ? 0.55 : 1,
            rib = kind === 'fish' ? [[0, y * v * 0.3, v], [way * h * 0.22, y * h * 0.5, v * 1.15], [way * h * 0.6, y * h, v * 0.6]]
              : [
                [0, y * v * 0.4, v * 1.1], [way * gap * 0.12, y * h * 0.36, v * (1.7 + (kind === 'dragon' ? 0.9 : 0.3))],
                [way * gap * 0.3, y * h * 0.8, v * 1.45], [way * gap * 0.62, y * h, v * 0.35]
              ],
            path = curve(rib, k.fine(18, 8)), used = path.slice(0, max(4, round(path.length * broken))),
            w = kind === 'fish' ? v * 0.16 : v * 0.34;
          loft(k, used, (a, q) => {
            const d = w * (1.15 - 0.5 * q + (broken < 1 && q > 0.93 ? -0.2 : 0)) * (1 + 0.25 * Math.exp(-q * 14));
            return [d * (kind === 'fish' ? 1 : 1.25) * cos(a), d * 0.72 * sin(a)];
          }, bone(i * 2 + y, 0.03), { n: k.fine(9, 6), up: [0, 0, 1] });
        }
      });
    }
  },

  // Dried moss, wire ferns and mushrooms of clay, pressed into a bed of glue
  moss(k, s) {
    const [w, h] = s.foot, { kind, wild } = s.takes, [deep, light, cap = '#c8402a'] = s.colours, u0 = min(w, h) / 100,
      q = max(0.6, u0);
    const bump = (x, y) => {
      let z = 0;
      for (let i = 0; i < 9; i++) {
        const a = (hash(i * 3 + 1) - 0.5) * 0.78 * w, b = (hash(i * 5 + 2) - 0.5) * 0.78 * h,
          r = min(w, h) * (0.15 + 0.13 * hash(i * 7));
        z = max(z, r * 0.62 * sqrt(max(0, 1 - ((x - a) ** 2 + (y - b) ** 2) / (r * r))));
      }
      return z;
    },
      edge = (a) => 0.86 + 0.1 * sin(a * 3 + 1) + 0.07 * sin(a * 7), up2 = wayIn(k, 'up'), hang = lies(k) ? [0, 0, 0]
        : up2.map((x) => -x);
    k.pelt((u, v) => {
      const a = TAU * u, r = (1 - v) ** 0.62 * edge(a), x = (w / 2) * r * cos(a), y = (h / 2) * r * sin(a),
        z = bump(x, y) * smooth(1, 0.72, r) , e = 1.2;
      return {
        p: [x, y, z + 0.4],
        n: unit(
          [
            -(bump(x + e, y) - bump(x - e, y)) / (2 * e) * 0.8 + (r > 0.8 ? x / w : 0),
            -(bump(x, y + e) - bump(x, y - e)) / (2 * e) * 0.8 + (r > 0.8 ? y / h : 0), 1
          ]
        )
      };
    }, {
      deep: 4.2 * q, colour: shaded(deep, -0.42), tip: light, hair: 1.0 * q ** 0.5, layers: k.fine(8, 4),
      grid: [k.fine(38, 20), k.fine(13, 7)], size: [w * 2.4, h * 0.62]
    });
    const spot = (i, r = 0.7) => {
      const a = i * 2.39996 + 1, d = sqrt((i % 11 + 0.5) / 11) * r, x = (w / 2) * d * cos(a), y = (h / 2) * d * sin(a);
      return [x, y, bump(x, y) * smooth(1, 0.72, d) + 1];
    };
    // the small star-shaped shoots that stand out of it
    if (k.near) for (let i = 0; i < 46; i++) {
      const p = [(hash(i * 3) - 0.5) * w * 0.74, (hash(i * 7) - 0.5) * h * 0.74, 0];
      p[2] = bump(p[0], p[1]) + 2 * q;
      const l = q * (5 + 5 * hash(i)), d = [hash(i) - 0.5, hash(i * 2) - 0.5, 1.3];
      k.lock(
        [p, add(p, d, l * 0.5), add(p, add(d, hang, 0.25), l * 0.85)], q * 1.5,
        { stuff: 'felt', colour: blend(deep, light, 0.5 + 0.5 * hash(i * 9)) }, { flat: 0.4, step: 6 }
      );
    }
    const frond = (p, dir, l, i) => {
      const stem = curve(
        [
          p, add(add(p, dir, l * 0.45), [0, 0, l * 0.42]), add(add(p, dir, l * 0.95), [0, 0, l * 0.24 - (lies(k) ? 0 : 0)]),
          add(add(p, dir, l * 1.12), [0, 0, l * 0.04])
        ],
        16
      ),
        side = unit([-dir[1], dir[0], 0]), green = blend(deep, light, 0.35 + 0.4 * hash(i));
      k.pipe(stem, q * 0.7, { stuff: 'resin', colour: shaded(green, -0.35) }, { sides: 5, size: (t) => 1.2 - t });
      for (let j = 2; j < 16; j++) for (const y of [-1, 1]) {
        const a = stem[j], t = j / 16, len = l * 0.33 * sin(PI * (0.12 + 0.86 * t)) ** 0.8 * (1 - 0.35 * t),
          way = unit(add(side.map((x) => x * y), dir, 0.45));
        surface(
          k, 4, 2,
          (u, v) => add(
            add(add(a, way, len * u), dir, (v - 0.5) * l * 0.085 * sin(PI * (0.12 + 0.86 * u)) ** 0.6),
            [0, 0, -len * 0.22 * u * u + (abs(v - 0.5) * 0.02) * l]
          ),
          { stuff: 'silk', colour: shaded(green, 0.14 * (hash(i + j) - 0.3)) }, { flip: y < 0 }
        );
      }
    };
    const count = max(0, round(wild * 6));
    if (kind === 'fern' || kind === 'forest') for (let i = 0; i < count + 2; i++) {
      const p = spot(i * 3 + 1, 0.4), a = i * 2.4 + 0.6, d = unit([cos(a), sin(a), 0]);
      frond(p, unit(add(d, hang, 0.5)), min(w, h) * (0.32 + 0.16 * hash(i)), i);
    }
    if (kind === 'mushrooms' || kind === 'forest') for (let i = 0; i < count + 1; i++) {
      const p = spot(i * 2 + 3, 0.62), r = min(w, h) * (0.055 + 0.06 * hash(i * 13)), l = r * (1.5 + hash(i)),
        lean = [(hash(i * 5) - 0.5) * 0.5, (hash(i * 6) - 0.5) * 0.5, 1];
      k.on({ at: add(p, [0, 0, -2]), out: add(lean, up2, lies(k) ? 0 : 0.8) }, () => {
        k.lathe(
          [[0, 0], [r * 0.36, 0], [r * 0.27, l * 0.4], [r * 0.22, l], [0, l]], { stuff: 'resin', colour: '#efe6d0' }, { crease: 80 }
        );
        k.lathe(
          [[r * 0.22, l * 0.8], [r * 0.5, l * 0.72], [r * 0.46, l * 0.8]], { stuff: 'card', colour: '#e8dcc0' }, { crease: 80 }
        );
        k.lathe(
          [
            [r * 0.2, l * 0.98], [r * 0.9, l * 0.9], [r, l * 0.94], [r * 0.98, l * 1.02], [r * 0.7, l + r * 0.52],
            [r * 0.3, l + r * 0.74], [0, l + r * 0.78]
          ],
          { stuff: 'lacquer', colour: shaded(cap, 0.14 * hash(i) - 0.07) }, { crease: 60, bevel: 0 }
        );
        for (let j = 0; j < k.fine(9, 4); j++) {
          const a = j * 2.4, t = 0.24 + 0.62 * hash(j + i), y = l + r * 0.78 * (1 - t ** 2.2);
          k.on(
            { at: [r * t * cos(a), r * t * sin(a), y - 0.02 * r], out: [t * cos(a) * 1.1, t * sin(a) * 1.1, 1] },
            () => k.scaled(1, 1, 0.45, () => k.ball(r * (0.05 + 0.06 * hash(j * 3)), [0, 0, 0], { stuff: 'white' }, { n: 7 }))
          );
        }
      });
    }
    if (kind === 'meadow') for (let i = 0; i < count * 2 + 3; i++) {
      const p = spot(i * 2 + 1, 0.76),
        top = add(p, [(hash(i) - 0.5) * 8 * q, (hash(i * 2) - 0.5) * 8 * q, q * (9 + 8 * hash(i * 3))]);
      k.pipe([p, lerp(p, top, 0.5), top], q * 0.45, { stuff: 'resin', colour: deep }, { sides: 5 });
      k.on(
        { at: top, out: [hash(i) - 0.5, hash(i * 2) - 0.5, 1] },
        () => blossom(k, min(w, h) * (0.055 + 0.03 * hash(i * 4)), [cap, '#f6f2e6', '#f0b8cc', '#8fb4e8'][i % 4], i)
      );
    }
  },
};
