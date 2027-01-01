// Wings and fins. A wing is drawn as somebody sees it who looks at the robot's left side: x to the back, y up, z to the outside.
import { add, blend, mix } from '../maker.js';
import { faced, shaded, surface } from './form.js';
import { curve } from './heads.js';

const { PI, abs, cos, max, min, round, sin } = Math;
const lies = (k) => abs(k.way.up?.[2] ?? 0) > 0.7;
/** x to the back, y up and a little out, z out: the same for both sides, so the twin is a mirror picture */
function wingFrame(k, draw) { const go = () => draw(k); faced(k, lies(k) ? { y: 'up', x: 'back' } : { x: 'back', y: 'up' }, go); }
const root = (k, r) => {
  k.lathe([[0, 0], [r * 1.6, 0], [r * 1.6, r * 0.35], [r * 0.9, r * 0.6], [r * 0.8, r * 1.4], [0, r * 1.4]], 'alu', { crease: 40 });
};

/** Rows of feathers on an arm. spread: 0 folded along the back, 1 wide open. Feathers of the far row are the longest */
export function feathers(k, span, colours, { spread = 0.7, layers = 3, n = 11 } = {}) {
  const [pale, dark] = colours,
    arm = curve([[0, 0, 0], [span * 0.1, span * 0.2, 0], [span * 0.3, span * 0.3, 0], [span * 0.52, span * 0.24, 0]], 24);
  const row = (count, long, wide, from, to, lift, colour, start) => { for (let i = 0; i < count; i++) {
    const t = i / (count - 1), at = arm[Math.round(mix(start, 1, t) * 24)], a = mix(from, to, t ** 0.9) * (PI / 180),
      l = long * (0.62 + 0.38 * sin(PI * (0.25 + t * 0.55)));
    k.within(
      [cos(a), sin(a), 0, -sin(a), cos(a), 0, 0, 0, 1, at[0], at[1], lift + (i % 2) * 0.5 + t * 0.6],
      () => k.turned(
        'x', -7,
        () => k.feather(
          l, wide, { stuff: 'feather', colour: blend(colour, '#ffffff', 0.12 * ((i * 7) % 3) / 2) },
          { curl: l * 0.07, bow: -l * 0.06, tip: 0.32, hollow: 0.2 }
        )
      ),
      'z'
    );
  } };
  const open = mix(-74, 4, spread);
  row(k.fine(n, 7), span * 0.62, span * 0.115, -88, open, 0, dark, 0.05);
  if (layers > 1) row(k.fine(n, 7), span * 0.4, span * 0.105, -84, open - 6, 2.2, blend(pale, dark, 0.45), 0.02);
  if (layers > 2) row(k.fine(n + 1, 7), span * 0.24, span * 0.095, -80, open - 10, 4.4, pale, 0);
  // small ones over the arm, like tiles
  for (let r = 0; r < 2; r++) for (let i = 0; i < k.fine(11, 5); i++) {
    const t = (i + r * 0.5) / 11, at = arm[Math.round(t * 23)];
    k.within(
      [
        cos(-1.1 + t * 0.7), sin(-1.1 + t * 0.7), 0, -sin(-1.1 + t * 0.7), cos(-1.1 + t * 0.7), 0, 0, 0, 1, at[0] - span * 0.01,
        at[1] + span * (0.028 - r * 0.02), 6.2 - r * 0.8
      ],
      () => k.feather(span * 0.13, span * 0.075, { stuff: 'feather', colour: pale }, { curl: 1, tip: 0.6, quill: null }), 'z'
    );
  }
  k.pipe(
    arm.map((p) => add(p, [0, span * 0.012, 3.4])), max(1.4, span * 0.022), { stuff: 'pile', colour: pale },
    { size: (t) => 1.2 - 0.7 * t, sides: 8, ends: 'round' }
  );
}

// Skin between fingers, with a scalloped edge that hangs a little
function batWing(k, S, colours, { fingers = 4, spread = 0.8 }) {
  const [skin, bone] = colours, wrist = [S * 0.2, S * 0.34, S * 0.04], tips = Array.from({ length: fingers }, (_, i) => {
    const t = i / (fingers - 1), a = (mix(38, 38 - 128 * spread, t) * PI) / 180, l = S * mix(0.72, 0.42, t ** 1.3);
    return [wrist[0] + l * cos(a), wrist[1] + l * sin(a), wrist[2] + S * 0.05 * sin(PI * t)];
  });
  const finger = (tip, i) => {
    const away = add(tip, wrist, -1), mid = add(add(wrist, away, 0.5), [away[1] * 0.1, -away[0] * -0.09, S * 0.055]);
    return curve([wrist, mid, tip], 16);
  }, lines = [...tips.map(finger), curve([wrist, [S * 0.08, S * 0.12, S * 0.015], [S * 0.02, 0, 0]], 16)];
  for (let i = 0; i + 1 < lines.length; i++) {
    const [a, b] = [lines[i], lines[i + 1]], n = k.fine(12, 6), m = k.fine(8, 4), P = [];
    for (let r = 0; r <= n; r++) for (let c = 0; c <= m; c++) {
      const u = c / m, sag = sin(PI * u), pull = 1 - 0.3 * sag * (r / n) ** 2, t = (r / n) * pull * 16, j = min(15, Math.floor(t)),
        f = t - j, on = (l) => add(l[j].map((x) => x * (1 - f)), l[j + 1], f), p = add(on(a).map((x) => x * (1 - u)), on(b), u);
      P.push(add(p, [0, 0, -S * 0.045 * sag * (r / n)]));
      }
    const at = (r, c) => P[max(0, min(n, r)) * (m + 1) + max(0, min(m, c))];
    for (const side of [1, -1]) {
      k.start(k.pen({ stuff: 'hide', colour: skin, pattern: 'veins', pitch: S * 0.1 }), P.length, n * m * 2);
      const first = k.pile.n;
      for (let r = 0; r <= n; r++) for (let c = 0; c <= m; c++) {
        const e = add(at(r, c + 1), at(r, c - 1), -1), g = add(at(r + 1, c), at(r - 1, c), -1),
          q = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...q) * side || 1,
          p = at(r, c);
        k.corner(p[0], p[1], p[2], q[0] / l, q[1] / l, q[2] / l, p[0], p[1], ...e, 0);
      }
      for (let r = 0; r < n; r++) for (let c = 0; c < m; c++) {
        const w = first + r * (m + 1) + c;
        if (side > 0) {
          k.tri(w, w + 1, w + m + 1);
          k.tri(w + 1, w + m + 2, w + m + 1);
        } else { k.tri(w, w + m + 1, w + 1); k.tri(w + 1, w + m + 1, w + m + 2); }
      }
      }
  }
  const hard = { stuff: 'horn', colour: bone };
  k.pipe(
    curve([[0, 0, 0], [S * 0.03, S * 0.16, S * 0.01], wrist], 14), S * 0.021, hard,
    { size: (t) => 1.25 - 0.35 * t, ends: 'round', sides: 9 }
  );
  lines.slice(0, -1).forEach((l) => k.pipe(l, S * 0.0125, hard, { size: (t) => 1.15 - 0.85 * t, ends: 'round', sides: 7 }));
  k.ball(S * 0.026, wrist, hard);
  // the claw on its thumb
  k.pipe(
    curve([wrist, add(wrist, [-S * 0.035, S * 0.04, S * 0.02]), add(wrist, [-S * 0.02, S * 0.09, S * 0.03])], 8), S * 0.013,
    { stuff: 'horn', colour: '#e8dcc0' }, { size: (t) => max(0.05, 1 - t), ends: 'round', sides: 7 }
  );
}

export const wings = {
  'feather-wing': (k, s) => wingFrame(k, () => {
    root(k, s.size * 0.02);
    feathers(k, s.size, s.colours, { spread: s.takes.spread, layers: s.takes.layers });
  }),
  'flapping-wing'(k, s) {
    // a 9 g servo on the plate, the wing on its horn
    const S = s.size, e = S * 0.05; wingFrame(k, () => {
      k.block([-e * 1.1, -e, 0], [e * 1.1, e, e * 1.5], ['plastic', '#1d2b6b'], { bevel: 0.4 });
      k.block([-e * 1.6, -e * 0.9, e * 0.7], [e * 1.6, e * 0.9, e * 0.95], ['plastic', '#1d2b6b'], { bevel: 0.2 });
      k.rod(e * 0.34, e * 1.5, e * 1.9, 'white');
      k.joint(
        'flap',
        {
          kind: 'flap', at: [0, 0, e * 1.8], axis: [1, 0, 0], range: [-6, 58], rest: 0.2, rate: 3.6, startle: 1.1, long: 1.6, words: {
            flap: 'once', spread: 0, fold: 1, still: false, on: true, off: false
          }
        },
        () => k.move(0, 0, e * 2, () => feathers(k, S, s.colours, { spread: s.takes.spread, layers: s.takes.layers, n: 9 }))
      );
    });
  },
  'bat-wing': (k, s) => wingFrame(k, () => { root(k, s.size * 0.022); batWing(k, s.size, s.colours, s.takes); }),
  'dragonfly-wing': (k, s) => wingFrame(k, () => {
    const S = s.size, { wide: broad, pairs, veins } = s.takes, film = { stuff: 'clear', colour: s.colours[0], param: 0.24 },
      vein = { stuff: 'resin', colour: s.colours[1] };
    [
      [24, 1, 0.21 * broad], [-8, 0.86, 0.27 * broad], [-38, 0.66, 0.3 * broad]
    ].slice(0, max(1, min(3, pairs))).forEach(([deg, long, wide], n) => k.joint(`wing${n}`, {
      kind: 'spring', at: [0, 0, 1], axis: [cos(deg / 57.3), sin(deg / 57.3), 0], stiff: 900, damp: 4, most: 16
    }, () => k.turned('z', deg, () => {
      const L = S * long * 0.96, w = L * wide, edge = Array.from({ length: 36 }, (_, i) => {
        const t = i / 35, a = PI * 2 * t;
        return [L * (0.5 - 0.5 * cos(a)), (w / 2) * sin(a) * (0.55 + 0.45 * sin((PI * (0.5 - 0.5 * cos(a))) ** 0.9)) + w * 0.2];
      });
      k.move(0, 0, 2 + n * 2, () => {
        k.sheet(edge, film, { thick: 0.25, bend: (x) => S * 0.03 * sin((PI * x) / L), fine: 10 });
        const up = (x, y) => [x, y, S * 0.03 * sin((PI * x) / L) + 0.3];
        k.pipe([...edge, edge[0]].map((p) => up(...p)), S * 0.004, vein, { sides: 5 });
        k.pipe(
          [0, 0.2, 0.4, 0.6, 0.8, 0.98].map((t) => up(L * t, w * (0.36 - 0.1 * t))), S * 0.006, vein,
          { sides: 5, size: (t) => 1 - 0.6 * t }
        );
        for (let i = 1; i < (k.near ? min(40, veins) : 7); i++) {
          const t = i / (k.near ? min(40, veins) : 7), rim = (x, way) => {
            let y = 0, best = 1e9;
            for (const [a, b] of edge) if ((b - w * 0.2) * way >= 0 && abs(a - x) < best) { best = abs(a - x); y = b; }
            return y;
          },
            x0 = L * t, x1 = L * min(0.985, t + 0.03), h = rim(x0, 1), l = rim(x1, -1);
          k.pipe([up(x0, h), up((x0 + x1) / 2 + w * 0.05 * sin(PI * t), (h + l) / 2), up(x1, l)], S * 0.0022, vein, { sides: 4 });
        }
        k.move(
          L * 0.86, w * 0.42, S * 0.012,
          () => k.sheet(
            [[-L * 0.04, -w * 0.05], [L * 0.03, -w * 0.05], [L * 0.04, w * 0.03], [-L * 0.03, w * 0.05]], vein, { thick: 0.5 }
          )
        );
      });
    })));
  }),
  // Cut from stiff foam with a hot wire, painted, and rubbed down by whatever it has met since
  'fin-back'(k, s) {
    const h = s.size, w = h * 0.95, { lean, bites, stripes } = s.takes, [skin, pale = '#e8ecef'] = s.colours,
      x = (y) => h * y * (0.62 * lean - 0.31) - 0.0;
    faced(k, { y: 'up', x: 'back' }, () => {
      const line = curve(
        [[-0.5, 0, 0], [-0.3, 0.4, 0], [0.06, 0.82, 0], [0.32, 1, 0], [0.4, 0.92, 0], [0.27, 0.52, 0], [0.3, 0.2, 0], [0.46, 0, 0]],
        46
      )
        .map(([a, b], i) => {
          let cut = 0;
          for (let j = 0; j < bites; j++) cut = max(cut, h * 0.075 * max(0, 1 - ((i - 31 - j * 4) / 1.7) ** 2));
          return [a * w + x(b) - cut, b * h];
        });
      const n = k.fine(20, 9), rows = line.length - 1, half = rows >> 1, thick = (t) => h * 0.055 * (1 - 0.72 * t);
      // front edge round, back edge sharp: the outline is drawn as pairs of points at the same height
      const at = (u, v) => {
        const a = line[min(half - 2, round(v * (half - 2)))], b = line[max(half, rows - round(v * (half - 2)))], q = 2 * PI * u,
          c = 0.5 - 0.5 * cos(q), p = [a[0] + (b[0] - a[0]) * c, a[1] + (b[1] - a[1]) * c];
        return [p[0], p[1], thick(p[1] / h) * Math.sign(sin(q)) * abs(sin(q)) ** 0.8 * (1 - 0.55 * c)];
      };
      surface(k, n * 2, half - 2, at, (u, v) => {
        const p = at(u, v), dark = stripes > 0 && sin((p[0] * 0.55 + p[1]) / h * stripes * 5.2) > 0.25;
        return {
          stuff: 'rubbery', colour: dark ? shaded(skin, -0.45) : blend(skin, pale, 0.55 * max(0, 0.32 - p[1] / h)), gloss: -0.4
        };
      }, { closed: true });
      k.prism(
        [
          [
            [-w * 0.5, -h * 0.07, 3], [w * 0.47, -h * 0.05, 3], [w * 0.47, h * 0.05, 3], [-w * 0.5, h * 0.07, 3]
          ].map(([a, b, r]) => [a, b, r])
        ],
        0, h * 0.03, { stuff: 'rubbery', colour: shaded(skin, -0.3) }, { axis: 'y', bevel: h * 0.01 }
      );
    });
  },
  'spine-fins'(k, s) {
    const n = max(1, min(60, round(s.takes.plates))), L = s.long, { lean } = s.takes, [gold, red] = s.colours;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, h = s.takes.high * s.scale * (0.42 + 0.58 * sin(PI * t) ** 0.8), w = (L / n) * 1.32, x = L * t;
      k.move(x, 0, 0, () => k.on({ at: [0, 0, 0], out: [0, 1, 0], up: [0, 0, 1] }, () => {
        const dir = k.wayBack ?? 1, tip = w * 0.68 * lean * dir,
          plate = (g) => [
            [-w * 0.5 * g, 0], [-w * 0.36 * g + tip * 0.2, h * 0.5 * g], [tip, h * g], [w * 0.3 * g + tip * 0.35, h * 0.46 * g],
            [w * 0.5 * g, 0]
          ];
        k.prism([plate(1)], -1.5, 1.5, { stuff: 'resin', colour: red }, { bevel: 0.8 });
        for (const z of [1.5, -1.5]) k.move(0, 0, z, () => k.on({ out: [0, 0, Math.sign(z)], up: [0, 1, 0] }, () => {
          const flip = z < 0 ? -1 : 1;
          k.prism([plate(0.74).map(([a, b]) => [a * flip, b])], -0.2, 1.0, { stuff: 'gilt', colour: gold }, { bevel: 0.6 });
          for (const u of [-0.16, 0, 0.16])
            k.pipe(
              [[u * w * flip, 1, 1.1], [(u * 0.5 * w + tip * 0.55) * flip, h * 0.56, 1.1]], 0.5, { stuff: 'resin', colour: red },
              { sides: 5, ends: 'round' }
            );
        }));
      })); k.block([x - w * 0.42, -3.4, 0], [x + w * 0.42, 3.4, 1.6], { stuff: 'gilt', colour: gold }, { bevel: 0.6 });
    }
  },
};
