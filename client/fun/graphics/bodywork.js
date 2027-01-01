// Pressed, moulded and bent things from the car trade. None of them breathes, cools or carries water.
import { blend, clamp } from '../maker.js';
import { PI, abs, cos, curve, fixing, nut, screw, seat, sign, sin, skin } from './bits.js';

const { max, min, round, hypot } = Math;
const paint = (colour) => ({ stuff: 'gloss', colour }), shut = (colour) => ({ stuff: 'plastic', colour });

// ---- air scoop ---------------------------------------------------------------------------------------------------

// An arch that is boxy (n = 5) or round (n = 2): from -w at the floor over the top to +w
const arch = (w, h, n, i, m) => {
  const a = (PI * i) / m, c = cos(a), s = max(0, sin(a));
  return [-w * sign(c) * abs(c) ** (2 / n), h * s ** (2 / n)];
};
const roofOver = (y, w, h, n) => h * max(0, 1 - min(1, abs(y / w)) ** n) ** (1 / n);

function grille(k, kind, { w, h, n, dark }, size) {
  const wire = { stuff: 'steel', colour: '#8d9095' }, step = max(2.6, size * 0.03);
  if (kind === 'bars') for (let z = step * 1.5; z < h - step; z += step * 1.7) {
    const y = w * max(0, 1 - (z / h) ** n) ** (1 / n);
    k.pipe([[-y, z, 0], [y, z, 0]], size * 0.011, 'chrome', { smooth: false, sides: 8 });
  }
  if (kind === 'wire') {
    const r = max(0.28, size * 0.0036), more = { smooth: false, sides: 5, ends: 'none' };
    for (let y = -Math.floor((w * 0.98) / step) * step; y < w * 0.98; y += step)
      k.pipe([[y, 0, 0], [y, roofOver(y, w, h, n), 0]], r, wire, more);
    for (let z = step * 0.6; z < h * 0.97; z += step) {
      const y = w * max(0, 1 - (z / h) ** n) ** (1 / n); k.pipe([[-y, z, r * 1.6], [y, z, r * 1.6]], r, wire, more);
    }
  }
  if (kind === 'holes') {
    const own = Array.from({ length: 33 }, (_, i) => arch(w, h, n, i, 32)), holes = [], d = step * 0.62, each = step * 1.7;
    if (k.near) for (let row = 0, z = each * 0.7; z < h; z += each * 0.866, row++)
      for (let y = -w + (row % 2) * each * 0.5; y < w; y += each)
        if (roofOver(abs(y) + d, w * 0.98, h * 0.98, n) > z + d)
          holes.push(Array.from({ length: 10 }, (_, i) => [y + d * cos((-PI * i) / 5), z + d * sin((-PI * i) / 5)]));
    k.prism([own, ...holes], -0.5, 0.5, shut(blend(dark, '#5a5d63', 0.35)), { bevel: 0, crease: 40 });
  }
}

/** One mouth and the hump behind it. at x = 0 its middle; the mouth looks along x */
function hump(k, { L, W, H, mesh, body, dark, boxy = 5, tail = 0.28, y = 0 }) {
  const rows = k.fine(22, 9), m = k.fine(30, 14), f = L * 0.05, base = 1.2, lip = L * 0.018,
    wide = (t) => (W / 2) * (1 - tail * t ** 1.6), tall = (t) => H * max(0, 1 - t ** 2.4) ** 0.85, form = (t) => boxy - (boxy - 2.4)
      * t;
  const at = (t) => L * (0.46 - 0.94 * t), P = Array.from({ length: rows + 1 }, (_, j) => {
    const t = (j / rows) ** 0.85, w = wide(t), h = tall(t), e = f * min(1, h / (f * 2.2)), up = [];
    for (let i = 0; i <= m; i++) { const [q, z] = arch(w, h, form(t), i, m); if (z > e * 0.7) up.push([q, z]); }
    // the floor of the arch is replaced by a round that runs out into the flange
    const foot = [[w + e, 0], [w + e * 0.42, e * 0.1], [w + e * 0.1, e * 0.4]], left = foot.map(([q, z]) => [-q, z]);
    return spreadOut([...left, ...up, ...foot.reverse()], m).map(([q, z]) => [at(t), y + q, z + base]);
  });
  skin(k, P, paint(body));
  const w = wide(0), h = tall(0), n = form(0), mouth = Array.from({ length: m + 1 }, (_, i) => arch(w, h, n, i, m));
  k.pipe([[at(0), y - w, base], ...mouth.slice(1, -1).map(([q, z]) => [at(0), y + q, base + z]), [at(0), y + w, base]], lip, paint(body),
    { smooth: false, ends: 'round', sides: k.fine(10, 6) });
  // the throat: a dark lining that ends at a blind wall
  const deep = L * 0.3, inner = Array.from({ length: 5 }, (_, j) => {
    const t = j / 4; return Array.from({ length: m + 1 }, (_, i) => {
      const [q, z] = arch(w * 0.97 * (1 - 0.1 * t), h * 0.97 * (1 - 0.22 * t), n, i, m); return [at(0) - deep * t, y + q, base + z];
    });
  });
  inner.slice(0, -1).forEach((row, j) => skin(k, [row, inner[j + 1]], { ...shut(dark), shade: 0.85 - 0.2 * j }, { flip: true }));
  k.block([at(0) - deep, y - w * 0.96, base - 0.4], [at(0) - lip, y + w * 0.96, base + 0.3], shut(dark), { bevel: 0 });
  k.on({ at: [at(0) - deep * 0.99, y, base], out: [1, 0, 0], up: [0, 0, 1] }, () => k.prism(
    [Array.from({ length: m + 1 }, (_, i) => arch(w * 0.9, h * 0.8, n, i, m))], -0.4, 0, { stuff: 'black' }, { bevel: 0 }
  ));
  k.on({ at: [at(0) - L * 0.05, y, base], out: [1, 0, 0], up: [0, 0, 1] },
    () => grille(k, mesh, { w: w * 0.965, h: h * 0.96, n, dark }, L));
  return { wide, at, f };
}
// A line cut into n even pieces
function spreadOut(line, n) {
  const at = [0];
  for (let k = 1; k < line.length; k++) at.push(at[k - 1] + hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
  const long = at.at(-1); let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = (long * i) / n; while (k < line.length - 2 && at[k + 1] < s) k++;
    const t = (s - at[k]) / (at[k + 1] - at[k] || 1); return [0, 1].map((c) => line[k][c] + (line[k + 1][c] - line[k][c]) * t);
  });
}

function flange(k, { wide, at, f }, side, colour, L, y = 0) {
  const e = f + L * 0.045, r = L * 0.05, right = Array.from({ length: 12 }, (_, i) => [at(i / 11), wide(i / 11) + e]),
    edge = [[at(0) + e * 0.55, wide(0) + e, r], ...right.slice(1), [at(1) - e * 0.4, wide(1) + e * 0.9, r]],
    outline = [
      ...edge, ...edge.map(([x, q, c]) => (c ? [x, -q, c] : [x, -q])).reverse()
    ].map(([x, q, c]) => (c ? [x, q + y, c] : [x, q + y]));
  k.prism([outline], 0, 1.3, paint(colour), { bevel: 0.35, crease: 40 });
  const s = fixing(L), inn = 1 - s * 2.1 / (wide(0) + e);
  for (const t of [0.02, 0.34, 0.66, 0.97])
    for (const q of side) k.move(at(t), y + q * (wide(t) + e) * inn, 1.3, () => screw(k, s));
}

function shipVent(k, s) {
  const L = s.size, H = L * (0.45 + s.takes.high), r = L * 0.17 * (s.takes.wide / 0.62), [body, lining] = s.colours,
    n = k.fine(40, 16),
    red = lining === '#141519' ? '#c8281e' : lining;
  const path = curve(
    [
      [-0.13, 0, 0.02], [-0.13, 0, 0.3], [-0.12, 0, 0.56], [-0.05, 0, 0.8], [0.12, 0, 0.92], [0.27, 0, 0.94]
    ].map(([x, y, z]) => [x * L, y, z * H]),
    k.fine(26, 12)
  ),
    size = curve([[1], [0.98], [0.98], [1.12], [1.5], [1.86]].map(([q]) => [q * r]), path.length - 1).map(([q]) => q);
  const wall = (less) => path.map((p, j) => {
    const a = path[max(0, j - 1)], b = path[min(path.length - 1, j + 1)], l = hypot(b[0] - a[0], b[2] - a[2]),
      t = [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
    return Array.from({ length: n }, (_, i) => {
      const w = (2 * PI * i) / n, q = size[j] - less; return [p[0] - t[1] * q * sin(w), q * cos(w), p[2] + t[0] * q * sin(w)];
    });
  });
  const shell = wall(0), last = shell.at(-1);
  skin(k, shell, paint(body), { round: true });
  skin(k, wall(1.2).slice(6), paint(red), { round: true, flip: true });
  k.pipe(last, L * 0.017, 'brass', { smooth: false, closed: true, sides: 8 });
  k.lathe(
    [[0, 0], [r * 1.55, 0], [r * 1.55, 1.6], [r * 1.12, 2.2], [r * 1.1, L * 0.05], [r, L * 0.055]], paint(body),
    { u: path[0][0], bevel: 0.4 }
  );
  k.tube(r * 1.09, r * 0.9, H * 0.2, H * 0.24, 'brass', { u: path[0][0] });
  k.move(path[0][0], 0, 1.8, () => k.around(6, () => k.move(r * 1.34, 0, 0, () => screw(k, fixing(L), 'brass', { slot: 'slot' }))));
  for (const q of [-1, 1])
    k.pipe(
      curve(
        [
          [0.1 * L, q * r * 1.36, 0.8 * H], [0.09 * L, q * r * 1.8, 0.86 * H], [0.09 * L, q * r * 1.8, 1.0 * H],
          [0.1 * L, q * r * 1.36, 1.06 * H]
        ],
        12
      ),
      L * 0.011, 'brass', { sides: 7, ends: 'round' }
    );
}

// ---- louvres -------------------------------------------------------------------------------------------------------

/** One pressed slot, W long across the car, open towards -x. gill bends it */
function louvre(k, W, p, h, body, gill = 0) {
  const m = k.fine(22, 10), rows = 7, bow = (y) => gill * (1 - (2 * y / W) ** 2);
  const P = Array.from({ length: rows }, (_, j) => {
    const t = j / (rows - 1); return Array.from({ length: m + 1 }, (_, i) => {
      const y = W * (i / m - 0.5), side = max(0, 1 - abs((2 * y) / W) ** 5) ** 0.45;
      return [p * (0.5 - t) + bow(y), y, h * side * sin(t * PI * 0.5) ** 1.3];
    });
  });
  skin(k, P, body);
  const last = P.at(-1);
  // its edge, and the dark under it
  skin(k, [last, last.map(([x, y, z]) => [x, y, max(0, z - 0.7)])], body);
  skin(k, [last.map(([x, y, z]) => [x + 0.5, y, max(0, z - 0.6)]), last.map(([x, y]) => [x + 0.5, y, 0.02])], { stuff: 'black' });
  k.flat(
    [...last.map(([x, y]) => [x + 0.5, y]), ...last.map(([x, y, z]) => [x - z * 0.7, y]).reverse()], { stuff: 'dark' },
    { lift: 0.03, layer: 0 }
  );
}

const vents = (k, s) => {
  const L = s.size, H = L * s.takes.high, n = clamp(round(s.takes.slots), 1, 24), body = paint(s.colours[0]), kind = s.takes.kind,
    r = L * 0.05,
    trim = s.colours[1] ?? '#141519', rim = L * 0.07;
  seat(k, () => {
    if (kind === 'porthole') {
      const R = min(L, H * 1.25) / 2;
      k.lathe(
        [[R * 0.7, 0], [R, 0], [R, 1.4], [R * 0.95, R * 0.12], [R * 0.86, R * 0.16], [R * 0.78, R * 0.12], [R * 0.76, 1]], 'chrome',
        { bevel: 0.3, closed: true }
      );
      k.rod(R * 0.8, 0, 0.7, 'black');
      k.around(
        n,
        () => k.move(
          R * 0.5, 0, 0,
          () => k.turned(
            'x', 38, () => k.block([-R * 0.27, -R * 0.055, R * 0.02], [R * 0.27, R * 0.055, R * 0.055], body, { bevel: 0.25 })
          )
        )
      );
      k.lathe([[0, 0], [R * 0.24, 0], [R * 0.24, R * 0.12], [R * 0.17, R * 0.2], [0, R * 0.22]], 'chrome', { crease: 40 });
      return;
    }
    k.prism([[[-L / 2, -H / 2, r], [L / 2, -H / 2, r], [L / 2, H / 2, r], [-L / 2, H / 2, r]]], 0, 1.2, body, { bevel: 0.35 });
    const room = L - rim * 2, p = room / n, W = H - rim * 1.9;
    k.move(0, 0, 1.2, () => {
      if (kind === 'slats') {
        k.prism([[[-room / 2, -W / 2, 2], [room / 2, -W / 2, 2], [room / 2, W / 2, 2], [-room / 2, W / 2, 2]],
          [
            [-room / 2 + 2, -W / 2 + 2, 1.4], [-room / 2 + 2, W / 2 - 2, 1.4], [room / 2 - 2, W / 2 - 2, 1.4],
            [room / 2 - 2, -W / 2 + 2, 1.4]
          ]], 0, L * 0.05, 'chrome', { bevel: 0.4 });
        k.flat(
          [[-room / 2 + 1, -W / 2 + 1], [room / 2 - 1, -W / 2 + 1], [room / 2 - 1, W / 2 - 1], [-room / 2 + 1, W / 2 - 1]],
          { stuff: 'black' }
        );
        const lean = (Math.asin(min(0.7, (L * 0.046) / p)) * 180) / PI;
        for (let i = 0; i < n; i++)
          k.move(((i + 0.5) / n - 0.5) * (room - 4), 0, L * 0.027, () => k.turned('y', -lean, () => k.block(
          [-p * 0.46, -W / 2 + 1.6, -0.45], [p * 0.46, W / 2 - 1.6, 0.45], shut(trim), { bevel: 0.2 })));
      } else for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0.5, long = kind === 'gills' ? W * (0.62 + 0.38 * t) : W;
        k.move(((i + 0.5) / n - 0.5) * room * (kind === 'gills' ? 0.9 : 1), 0, 0,
          () => louvre(k, long, p * 0.82, min(p * 0.42, L * 0.07), body, kind === 'gills' ? long * 0.16 : 0));
      }
      const q = fixing(L);
      for (const x of [-1, 1])
        for (const y of [-1, 1]) k.move(x * (L / 2 - rim * 0.55), y * (H / 2 - rim * 0.55), 0, () => screw(k, q));
    });
  });
};

// ---- tail fins -----------------------------------------------------------------------------------------------------

const rocketLamp = (k, r, long, red) => {
  k.lathe(
    [[0, -r * 0.6], [r * 0.86, -r * 0.6], [r * 1.12, 0], [r * 1.18, r * 0.3], [r * 0.98, r * 0.42], [r * 0.98, 0]], 'chrome',
    { crease: 40, bevel: 0.2 }
  );
  k.lathe(
    [[0, r * 0.1], [r * 0.95, r * 0.1], [r * 0.93, long * 0.35], [r * 0.72, long * 0.68], [r * 0.34, long * 0.92], [0, long]],
    k.lit(red), { crease: 80 }
  );
  k.lathe([[r * 0.97, long * 0.28], [r * 0.99, long * 0.33], [r * 0.9, long * 0.37]], 'chrome', { crease: 60 });
  k.lamp({ at: [0, 0, long * 0.6], colour: red, power: 0.35, size: r * 2.4, spread: 'all' });
};

const carFins = (k, s) => {
  const L = s.size, H = L * s.takes.high, T = L * 0.075, [body, metal, red] = s.colours, kind = s.takes.lamps,
    sweep = s.takes.sweep, chrome = { stuff: 'chrome', colour: metal };
  seat(k, () => {
    const rows = k.fine(26, 12), m = k.fine(9, 5),
      top = (u) => [L * (0.47 - (0.93 + 0.22 * sweep) * u), H * (0.03 + 0.97 * u ** 1.55)],
      foot = (u) => L * (0.47 - 0.89 * u), thick = (u, v) => T * (0.35 + 0.65 * min(1, u * 3)) * (1 - v) ** 0.8 * 0.5 + L * 0.006;
    // half of a cross-section, from the foot to the ridge, then down the other side
    const at = (u, v, side) => {
      const [x1, z1] = top(u), x0 = foot(u), bow = sin(PI * v) * L * 0.05 * u;
      return [x0 + (x1 - x0) * v ** 1.2 + bow * sweep, side * thick(u, v) + z1 * v * 0.1, 1 + (z1 - 1) * v];
    };
    const P = Array.from({ length: rows + 1 }, (_, j) => {
      const u = j / rows, line = [];
      line.push([foot(u), -thick(u, 0) - L * 0.022 * min(1, u * 4), 0.4]);
      for (let i = 0; i <= m; i++) line.push(at(u, i / m, -1)); for (let i = m; i >= 0; i--) line.push(at(u, i / m, 1));
      line.push([foot(u), thick(u, 0) + L * 0.022 * min(1, u * 4), 0.4]); return line;
    });
    skin(k, P, paint(body));
    const back = P.at(-1), half = back.length / 2;                                                     // the closed back of it
    skin(
      k, [back.slice(0, half), back.slice(half).reverse()], kind === 'blade' ? 'chrome' : paint(blend(body, '#000000', 0.25)),
      { flip: true }
    );
    k.block([-L * 0.44, -T * 0.72, 0], [L * 0.47, T * 0.72, 1.4], paint(body), { bevel: 0.4, corner: T * 0.6 });
    for (const x of [-0.3, 0.05, 0.36])
      for (const y of [-1, 1]) k.move(x * L, y * T * 0.62 * (x > 0.3 ? 0.8 : 1), 1.4, () => screw(k, fixing(L) * 0.8));
    if (s.takes.chrome) {
      const ridge = Array.from({ length: 20 }, (_, i) => { const p = at(i / 19, 1, 1); return [p[0], p[1] - L * 0.006, p[2]]; });
      k.pipe(ridge, L * 0.0095, chrome, { ends: 'round', sides: k.fine(10, 6) });
      // a spear along its outside
      for (const side of [-1, 1]) k.pipe(Array.from({ length: 18 }, (_, i) => {
        const u = 0.3 + (0.7 * i) / 17;
        return at(u, 0.34 - 0.08 * i / 17, side);
      }), L * 0.0085, chrome,
        { ends: 'round', sides: 8, size: (t) => 0.25 + 0.9 * t });
    }
    const pod = (v, r, long) => {
      const p = at(1, v, 0);
      k.on({ at: [p[0] + L * 0.012, p[1], p[2]], out: [-1, 0, 0.05], up: [0, 0, 1] }, () => rocketLamp(k, r, long, red));
    };
    if (kind === 'rocket') { pod(0.4, L * 0.036, L * 0.12); pod(0.68, L * 0.032, L * 0.11); }
    if (kind === 'bullet') pod(0.36, L * 0.055, L * 0.17);
    if (kind === 'blade') {
      const line = Array.from({ length: 14 }, (_, i) => {
        const p = at(1, 0.12 + (0.8 * i) / 13, 0);
        return [p[0] - L * 0.012, p[1], p[2]];
      });
      k.sweep(
        line, [[-T * 0.3, 0], [-T * 0.24, T * 0.2], [T * 0.24, T * 0.2], [T * 0.3, 0]], k.lit(red),
        { up: [-1, 0, 0], size: (t) => 1 - 0.55 * t, crease: 40 }
      );
      k.lamp({ at: line[7], out: [-1, 0, 0], colour: red, power: 0.5, size: L * 0.08, spread: 150 });
    }
  });
};

// ---- along a line ----------------------------------------------------------------------------------------------------

const straight = (long, step) => {
  const n = max(2, round(long / step));
  return Array.from({ length: n + 1 }, (_, i) => [(long * i) / n, 0, 0]);
};
const along = { up: [0, 0, 1] };

const piping = (k, s) => {
  const W = s.wide * clamp(s.takes.fat, 0.3, 5), L = s.long, [one, two = blend(one, '#ffffff', 0.72)] = s.colours, kind = s.takes.kind,
    vinyl = { stuff: 'rubbery', colour: one },
    line = straight(L, k.fine(6, 14)), thread = { stuff: 'silk', colour: two, pattern: 'strands' };
  const stitches = (y, z) => {
    if (!s.takes.stitched || !k.near) return;
    const n = min(150, max(3, round(L / max(3.6, W * 0.62)))), d = L / n;
    for (let i = 0; i < n; i++)
      k.move((i + 0.5) * d, y, z, () => k.stamp(`stitch ${two} ${W.toFixed(1)} ${d.toFixed(1)}`, (q) => q.pipe(
      [
        [-d * 0.36, 0, -0.5], [-d * 0.24, 0, 0.18], [d * 0.24, 0, 0.18], [d * 0.36, 0, -0.5]
      ], W * 0.05 + 0.12, thread, { sides: 5 })));
  };
  const cord = (y, r, wing) => {
    const a0 = wing > 0 ? 0.32 : PI - 0.32, arc = Array.from({ length: 13 }, (_, i) => {
      const a = wing > 0 ? a0 + ((PI * 1.42) * i) / 12 : -0.42 * PI + 0.1 + ((PI * 1.42) * i) / 12;
      return [y + r * cos(a), r * 0.96 + r * sin(a)];
    });
    return arc.map(([x, z]) => [x, max(0, z)]);
  };
  if (kind === 'rope') {
    const r = W * 0.27, pitch = max(W * 1.9, L / 46), n = round((L / pitch) * k.fine(9, 6));
    for (let q = 0; q < 3; q++) k.pipe(Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, a = (2 * PI * L * t) / pitch + (2 * PI * q) / 3;
      return [L * t, r * 0.92 * cos(a), r * 1.9 + r * 0.92 * sin(a)];
    }), r, { stuff: 'wool', colour: q ? one : two, pattern: 'strands', pitch: 0.7 }, {
      smooth: false, sides: 7, strands: 9, ends: s.closed ? 'none' : 'round', closed: false
    });
    for (const x of s.closed ? [] : [0, L])
      k.on({ at: [x, 0, r * 1.9], out: [1, 0, 0] }, () => k.tube(r * 2.15, r * 1.2, -W * 0.35, W * 0.35, 'brass'));
    return;
  }
  if (kind === 'lace') {
    const n = min(60, max(3, round(L / (W * 1.7)))), d = L / n, y = W * 0.62,
      flat = [[-W * 0.17, 0], [W * 0.17, 0], [W * 0.15, W * 0.1], [-W * 0.15, W * 0.1]];
    for (const q of [-1, 1])
      k.sweep(
        line, [[y - W * 0.42, 0], [y + W * 0.42, 0], [y + W * 0.42, 0.9], [y - W * 0.42, 0.9]].map(([a, b]) => [q * a, b]),
        { stuff: 'hide', colour: one }, { ...along, crease: 20 }
      );
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * d;
      for (const q of [-1, 1]) k.move(x, q * y, 0.9, () => {
        k.lathe(
          [[W * 0.13, 0], [W * 0.27, 0], [W * 0.23, W * 0.09], [W * 0.15, W * 0.09]], 'brass',
          { closed: true, bevel: 0.1, n: k.fine(16, 8) }
        );
        k.rod(W * 0.14, 0, 0.1, 'black', { n: 10 });
      });
      if (i + 1 < n)
        for (const q of [-1, 1])
          k.sweep(curve([[x, -q * y, 0.6], [x + d * 0.14, -q * y * 0.72, W * 0.2], [x + d * 0.5, 0, W * (q > 0 ? 0.32 : 0.2)], [x + d * 0.86, q * y * 0.72, W * 0.2], [x + d, q * y, 0.6]], k.fine(10, 6)),
        flat, { stuff: 'silk', colour: two, pattern: 'twill', pitch: 0.9 }, { ...along, crease: 30 });
    }
    return;
  }
  const r = W * (kind === 'double' ? 0.25 : 0.33), wing = 0.9;
  if (kind === 'double') {
    for (const q of [-1, 1])
      k.sweep(
        line, cord(q * W * 0.3, r, -q), { ...vinyl, colour: q > 0 ? one : s.colours[2] ?? one },
        { ...along, crease: 50, closed: false }
      );
    k.sweep(line, [[-W * 0.3, 0], [W * 0.3, 0], [W * 0.3, wing], [-W * 0.3, wing]], vinyl, { ...along, crease: 20 });
    stitches(0, wing);
    return;
  }
  k.sweep(line, cord(-W * 0.16, r, 1), vinyl, { ...along, crease: 50 });
  k.sweep(
    line, [[-W * 0.16, 0], [W * 0.5, 0], [W * 0.5, wing * 0.7], [W * 0.42, wing], [-W * 0.1, wing]], vinyl, { ...along, crease: 20 }
  );
  stitches(W * 0.33, wing);
};

function handWheel(k, r, colour) {
  k.pipe(
    Array.from({ length: 24 }, (_, i) => [r * cos((PI * i) / 12), r * sin((PI * i) / 12), 0]), r * 0.13, paint(colour),
    { smooth: false, closed: true, sides: k.fine(9, 6) }
  );
  k.around(4, () => k.pipe([[0, 0, -r * 0.12], [r * 0.5, 0, -r * 0.06], [r, 0, 0]], r * 0.075, paint(colour), { sides: 6 }));
  k.lathe([[0, -r * 0.24], [r * 0.26, -r * 0.24], [r * 0.22, r * 0.05], [0, r * 0.08]], paint(colour));
  k.move(0, 0, r * 0.06, () => nut(k, r * 0.3, r * 0.16, 'brass'));
}
function dial(k, r) {
  k.lathe(
    [
      [0, 0], [r * 0.92, 0], [r, r * 0.1], [r, r * 0.42], [r * 0.9, r * 0.5], [r * 0.86, r * 0.44], [r * 0.86, r * 0.36],
      [0, r * 0.36]
    ],
    'brass', { bevel: 0.2, crease: 30 }
  );
  k.move(0, 0, r * 0.365, () => {
    k.ring(0, r * 0.86, { stuff: 'white', colour: '#f3efe2' });
    const ink = { stuff: 'ink', colour: '#17181c' };
    for (let i = 0; i <= 10; i++) {
      const a = ((225 - 27 * i) * PI) / 180, q = i % 5 ? 0.66 : 0.56;
      k.line(
        [[r * q * cos(a), r * q * sin(a)], [r * 0.78 * cos(a), r * 0.78 * sin(a)]], r * (i % 5 ? 0.025 : 0.05), ink, { layer: 3 }
      );
    }
    k.line(Array.from({ length: 9 }, (_, i) => {
      const a = ((36 - 81 * (i / 8)) * PI) / 180;
      return [r * 0.82 * cos(a), r * 0.82 * sin(a)];
    }), r * 0.06, { stuff: 'ink', colour: '#c8281e' }, { layer: 2 });
    k.text('TEA', ink, { size: r * 0.2, y: -r * 0.42, bold: true });
    k.turned(
      'z', 222,
      () => k.prism(
        [[[-r * 0.16, -r * 0.04], [r * 0.7, -r * 0.012], [r * 0.7, r * 0.012], [-r * 0.16, r * 0.04]]], r * 0.04, r * 0.06,
        paint('#17181c'), { bevel: 0 }
      )
    );
    k.rod(r * 0.07, 0, r * 0.08, 'brass');
  });
  k.lathe(
    [[r * 0.86, r * 0.46], [r * 0.5, r * 0.52], [0, r * 0.54]], { stuff: 'clear', colour: '#eef4f4' }, { crease: 80, bevel: 0 }
  );
}

const pipework = (k, s) => {
  const n = clamp(round(s.takes.pipes), 1, 6), L = s.long, W = s.wide, r = min(W / (n * 2.5), W * 0.16), lane = r * 2.55,
    z0 = r + 1.6, age = clamp(s.takes.age, 0, 1),
    crossings = s.takes.run === 'crossed' && n > 1 ? clamp(Math.floor(L / 95), 1, 6)
      : 0, old = (c) => blend(c, '#4f7f6e', age * 0.55),
    metal = (i) => (
      { stuff: age > 0.5 ? 'bronze' : 'brass', colour: old(s.colours[i % s.colours.length]) }
    ), y = (q) => (q - (n - 1) / 2) * lane;
  const spots = Array.from({ length: crossings }, (_, c) => (L * (c + 1)) / (crossings + 1)),
    laneAt = (i, c) => (((i - c) % n) + n) % n;
  for (let i = 0; i < n; i++) {
    const a = r * 2.2 + (s.closed ? 0 : i * r * 1.1), b = L - a, p = [], foot = !s.closed;
    if (foot) p.push([a, y(i), 0], [a, y(i), z0 * 0.55], [a + r * 0.55, y(i), z0 * 0.94]);
    p.push([s.closed ? 0 : a + r * 1.5, y(i), z0]);
    spots.forEach((x, c) => {
      const from = y(laneAt(i, c)), to = y(laneAt(i, c + 1)), over = laneAt(i, c + 1) > laneAt(i, c),
        half = lane * 0.9 + (over ? lane * n * 0.35 : 0), up = z0 + (over ? r * 2.3 : 0);
      p.push(
        [x - half - r, from, z0], [x - half * 0.55, from + (to - from) * 0.12, z0 + (up - z0) * 0.8], [x, (from + to) / 2, up],
        [x + half * 0.55, to - (to - from) * 0.12, z0 + (up - z0) * 0.8], [x + half + r, to, z0]
      );
    });
    const e = y(laneAt(i, crossings));
    p.push([s.closed ? L : b - r * 1.5, e, z0]);
    if (foot) p.push([b - r * 0.55, e, z0 * 0.94], [b, e, z0 * 0.55], [b, e, 0]);
    k.pipe(p, r, metal(i), { sides: k.fine(16, 8), step: k.fine(max(1.6, r * 0.7), r * 2), ends: 'none' });
    for (const [x, q] of foot ? [[a, y(i)], [b, e]] : []) k.move(x, q, 0, () => {
      k.lathe([[0, 0], [r * 1.62, 0], [r * 1.62, 1.1], [r * 1.2, 1.5], [r * 1.1, 3]], metal(i + 1), { bevel: 0.2 });
    });
    for (let q = 0, c = max(1, round(L / 130)); q < c; q++) {
      const x = L * ((q + 0.5) / c) + (i - (n - 1) / 2) * r * 2.4;
      let near = 1e9, past = 0;
      spots.forEach((v) => { near = min(near, abs(x - v)); if (v < x) past++; });
      if (near < lane * (1.4 + n * 0.35)) continue;
      k.on({ at: [x, y(laneAt(i, past)), z0], out: [1, 0, 0], up: [0, 0, 1] }, () => {
        nut(k, r * 2.7, r * 1.5, metal(i), 0);
        for (const [u, v] of [[-r * 0.8, 0], [r * 1.5, r * 2.3]]) k.rod(r * 1.22, u, v, metal(i + 1), { bevel: 0.2 });
      });
    }
  }
  const clips = max(1, round(L / 100));
  for (let c = 0; c < clips; c++) {
    const x = L * ((c + 0.5) / clips) + (clips > 1 ? 0 : L * 0.16) + r * 3 * (c % 2 ? 1 : -1);
    if (spots.some((v) => abs(v - x) < lane * (1 + n * 0.4))) continue;
    k.block([x - r * 0.75, y(0) - r * 2.3, 0], [x + r * 0.75, y(n - 1) + r * 2.3, 1.2], 'steel', { bevel: 0.25 });
    for (let i = 0; i < n; i++)
      k.on(
        { at: [x, y(i), z0], out: [1, 0, 0], up: [0, 0, 1] },
        () => k.lathe(
          [[r * 1.02, -r * 0.6], [r * 1.24, -r * 0.6], [r * 1.24, r * 0.6], [r * 1.02, r * 0.6]], 'steel',
          { closed: true, from: -12, to: 192, n: k.fine(20, 10) }
        )
      );
    for (const q of [-1, 1])
      k.move(x, q > 0 ? y(n - 1) + r * 1.75 : y(0) - r * 1.75, 1.2, () => screw(k, r * 0.42, 'brass', { slot: 'slot' }));
  }
  const free = (want) => {
    let x = L * want;
    for (let t = 0; t < 12 && spots.some((v) => abs(v - x) < lane * (1 + n * 0.35)); t++) x += r;
    return x;
  }, past = (x) => spots.filter((v) => v < x).length;
  if (s.takes.tap !== 'none') {
    const x = free(0.27), high = r * 2.6; k.move(x, y(laneAt(0, past(x)) % n), z0, () => {
      k.ball(r * 1.45, [0, 0, 0], metal(0));
      for (const q of [-1, 1]) k.on({ at: [q * r * 1.15, 0, 0], out: [q, 0, 0] }, () => nut(k, r * 2.7, r * 0.8, metal(0)));
      k.lathe([[0, r], [r * 0.85, r], [r * 0.8, r * 1.7], [r * 0.5, r * 1.9], [r * 0.32, high], [0, high]], metal(1));
      k.move(0, 0, r * 1.7, () => nut(k, r * 1.7, r * 0.5, metal(0)));
      if (s.takes.tap === 'wheel') k.move(0, 0, high + r * 0.5, () => handWheel(k, r * 1.9, '#b8241c'));
      else
        k.move(
          0, 0, high,
          () => k.turned(
            'z', 24,
            () => k.sweep(
              curve([[-r * 0.6, 0, 0], [r * 0.6, 0, 0], [r * 1.6, 0, r * 0.7], [r * 5, 0, r * 0.9]], 12),
              [[-r * 0.5, 0], [r * 0.5, 0], [r * 0.5, r * 0.22], [-r * 0.5, r * 0.22]], paint('#b8241c'),
              { up: [0, 0, 1], crease: 20, corner: 0.2 }
            )
          )
        );
    });
  }
  if (s.takes.gauge) {
    const x = free(0.7), q = y(laneAt(n - 1, past(x)));
    k.move(x, q, z0, () => {
      k.rod(r * 0.5, 0, r * 2.2, metal(0));
      k.move(0, 0, r * 1.1, () => nut(k, r * 1.5, r * 0.6, metal(1)));
      k.move(0, 0, r * 2.1, () => dial(k, max(r * 2.5, W * 0.3)));
    });
  }
};

export const bodywork = {
  'hood-scoop'(k, s) {
    const L = s.size, W = L * s.takes.wide, H = L * s.takes.high, [body, dark] = s.colours, kind = s.takes.kind,
      one = { L, H, mesh: s.takes.mesh, body, dark };
    seat(k, () => {
      if (kind === 'ship') return shipVent(k, s);
      if (kind === 'twin') {
        const both = [-1, 1].map((q) => hump(k, { ...one, W: W * 0.5, y: q * W * 0.27, boxy: 3.2, tail: 0.4 }))[0];
        return flange(k, { ...both, wide: (t) => both.wide(t) + W * 0.27 }, [-1, 1], body, L);
      }
      return k.turned(
        'z', kind === 'cowl' ? 180 : 0,
        () => flange(
          k,
          hump(
            k, { ...one, W, H: H * (kind === 'cowl' ? 0.8 : 1), boxy: kind === 'cowl' ? 7 : 5, tail: kind === 'cowl' ? 0.02 : 0.28 }
          ),
          [-1, 1], body, L
        )
      );
    });
  },
  vents, 'car-fins': carFins, piping, pipework,
};
export { dial, handWheel };
