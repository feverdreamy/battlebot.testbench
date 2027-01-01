// Cloth, thread and sticking plaster: sewn or stuck on, and bent round whatever they are on. All of it is drawn flat.
import { frameOf, markOf } from '../../../core/fun/art/marks.js';
import { writeStrokes } from '../../../core/fun/art/strokes.js';
import { blend, clamp, hash } from '../maker.js';
import { PI, cos, evenly, limb, ribbon, sin } from './bits.js';

const { abs, max, min, round, sqrt } = Math, TAU = 2 * PI;
const scaled = (line, q) => line.map(([x, y]) => [x * q, y * q]),
  moved = (loops, dx, dy) => loops.map((l) => l.map(([x, y]) => [x + dx, y + dy]));
const linesOf = (text, most) => String(text ?? '').split('|').map((t) => t.trim()).filter(Boolean).slice(0, most);

// ---- embroidery --------------------------------------------------------------------------------------------------------

const PATCH = { round: 1, shield: 1, bar: 0.4, diamond: 1, pennant: 0.6, octagon: 1, arrow: 0.46 };

/** Words in satin stitch. R: written on an arc of this radius, positive over the middle, negative under it */
function sewn(k, text, { size, fit, x = 0, y = 0, R = 0, colour, on }) {
  let { lines, width } = writeStrokes(text, size, { space: 1.7 });
  const q = min(1, fit / max(1, width)), wide = size * q ** 0.7 * 0.17;
  lines = lines.map((l) => l.map(([a, b]) => {
    const u = a * (R ? 1 : q), v = b * (q > 0.75 ? 1 : (q + 0.25)); if (!R) return [u + x, v + y];
    const r = R > 0 ? R + v : -R - v, w = (a * q) / abs(R);
    return R > 0 ? [r * sin(w) + x, r * cos(w) + y] : [r * sin(w) + x, -r * cos(w) + y];
  }));
  for (const l of lines) ribbon(k, evenly(l, max(0.6, size * k.fine(0.09, 0.2))), wide, colour, { high: wide * 0.34, on });
}

const patch = (k, s) => {
  const w = s.size, ratio = PATCH[s.takes.shape] * clamp(s.takes.high, 0.3, 1.6), h = w * ratio,
    [cloth, thread, edge = blend(cloth, '#000000', 0.45)] = s.colours, line = frameOf(s.takes.shape, w * 0.97, h * 0.97),
    small = min(w, h), T = max(0.9, small * 0.014),
    pic = s.takes.mark !== 'none', lines = linesOf(
      s.takes.text || (pic ? '' : 'CREW'), 2
    ), low = ratio < 0.7, worn = clamp(s.takes.worn, 0, 1);
  // twill, a little puckered where the thread pulls it together
  const puff = (x, y) => T * 0.5 + small * 0.006 * (hash(round(x / small * 9) + round(y / small * 9) * 17) - 0.5),
    on = (x, y) => T + 0.02 * x * y * 0;
  k.sheet(
    line, { stuff: 'cloth', colour: blend(cloth, '#9a958a', worn * 0.45), pattern: 'twill', pitch: 0.9 },
    { thick: T, fine: w / k.fine(18, 8), bend: puff }
  );
  ribbon(
    k, evenly([...line], small * k.fine(0.018, 0.05), true), small * 0.062, edge, { closed: true, high: T * 1.25, thread: 0.55 }
  );
  const ring = (q, wide, colour) => ribbon(
    k, evenly(scaled(line, q), small * k.fine(0.025, 0.06), true), wide, colour, { closed: true, high: wide * 0.3, on }
  );
  if (!low) ring(s.takes.shape === 'round' ? 0.86 : 0.85, small * 0.022, thread);
  const word = { colour: thread, on };
  const flat = (name, size, x, y) => {
    // filled in rows of thread, with a cord round it
    for (const island of markOf(name, size)) {
      const placed = moved(island, x, y);
      k.move(
        0, 0, T,
        () => k.sheet(
          placed, { stuff: 'silk', colour: thread, pattern: 'strands', pitch: 0.5 },
          { thick: 0.5, bend: () => size * 0.012, fine: size / k.fine(8, 3) }
        )
      );
      for (const l of placed)
        ribbon(
          k, evenly(l, size * k.fine(0.03, 0.08), true), size * 0.05, blend(thread, edge, 0.35),
          { closed: true, high: size * 0.022, on: () => T + size * 0.008 }
        );
    }
  };
  if (low) {
    const x = s.takes.shape === 'pennant' ? -w * 0.1 : s.takes.shape === 'arrow' ? -w * 0.06 : 0,
      room = w * (s.takes.shape === 'bar' ? 0.8 : 0.56), pw = pic ? h * 0.56 : 0;
    if (pic) flat(s.takes.mark, h * (s.takes.shape === 'pennant' ? 0.42 : 0.54), lines.length ? x - room / 2 + pw * 0.4 : x, 0);
    lines.forEach(
      (t, i) => sewn(
        k, t,
        {
          ...word, size: h * (lines.length > 1 ? 0.21 : 0.34), fit: room - pw * 1.1, x: x + pw * 0.62, y: lines.length > 1
            ? h * (i ? -0.17 : 0.17) : 0
        }
      )
    );
  } else if (s.takes.shape === 'round' && pic) {
    flat(s.takes.mark, small * (lines.length ? 0.4 : 0.56), 0, 0);
    if (lines[0]) sewn(k, lines[0], { ...word, size: small * 0.115, fit: small * 0.92, R: small * 0.315 });
    if (lines[1]) sewn(k, lines[1], { ...word, size: small * 0.1, fit: small * 0.8, R: -small * 0.32 });
  } else {
    if (pic) flat(s.takes.mark, small * (lines.length ? 0.42 : 0.56), 0, lines.length ? -small * 0.09 : 0);
    const room = small * (s.takes.shape === 'diamond' ? 0.52 : 0.7), top = pic ? small * 0.27 : lines.length > 1 ? small * 0.12 : 0;
    lines.forEach(
      (t, i) => sewn(
        k, t,
        {
          ...word, size: small * (pic ? 0.13 : 0.2), fit: room * (pic && s.takes.shape === 'diamond' ? 0.5 : 1), y: pic
            ? (i ? -small * 0.36 : top) : top - i * small * 0.27
        }
      )
    );
  }
  // ends that have come out of the edge
  if (k.near) for (let i = 0; i < round(worn * 16); i++) {
    const [x, y] = line[Math.floor(hash(i * 5.3) * line.length)], a = Math.atan2(y, x) + (hash(i * 3.1) - 0.5) * 2,
      l = small * (0.05 + 0.13 * hash(i * 7.7)), c = (hash(i * 9.1) - 0.5) * l;
    k.pipe(
      [
        [x, y, T], [x + cos(a) * l * 0.5 - sin(a) * c, y + sin(a) * l * 0.5 + cos(a) * c, T * 1.8],
        [x + cos(a) * l, y + sin(a) * l, T * 0.6]
      ],
      0.16, { stuff: 'silk', colour: hash(i) > 0.5 ? edge : thread }, { sides: 4, step: l / 6 }
    );
  }
};

// ---- sticking plaster ----------------------------------------------------------------------------------------------------

const strip = (l, w, n = 12) => [[l / 2 - w / 2, -PI / 2], [-l / 2 + w / 2, PI / 2]].flatMap(
  ([x, from]) => Array.from(
    { length: n + 1 }, (_, i) => [x + (w / 2) * cos(from + (PI * i) / n), (w / 2) * sin(from + (PI * i) / n)]
  )
);
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };

/** One plaster: long l, wide w, its pad p by q in the middle. up: what it lies over */
function plasterOf(k, s, line, { l, w, p, q, up = () => 0 }) {
  const [skin, second = blend(skin, '#7a3a20', 0.55)] = s.colours, used = clamp(s.takes.used, 0, 1), T = 0.55,
    fine = l / k.fine(26, 11), pad = l * 0.017, cloth = s.takes.print === 'cloth';
  const bend = (x, y) => {
    const over = smooth((p / 2 + pad * 2 - abs(x)) / (pad * 3)) * smooth((q / 2 + pad * 2 - abs(y)) / (pad * 3)),
      corner = max(0, (x / l) * 0.9 + (y / w) * 0.35 - 0.47);
    return T / 2 + pad * over + up(x, y) + used * l * 1.5 * corner ** 1.4 + used * 0.25 * sin(x * 1.1 + y * 2.3) * (1 - over);
  };
  k.sheet(
    line,
    {
      stuff: 'rubbery', colour: blend(skin, '#8a7458', used * 0.3), gloss: cloth ? -0.6
        : -0.15, ...(cloth ? { pattern: 'twill', pitch: 0.9 } : {})
    },
    { thick: T, bend, fine }
  );
  const on = (x, y) => bend(x, y) + T / 2, dark = { stuff: 'ink', colour: blend(skin, '#5a3018', 0.6) };
  const inside = (x, y, r) => abs(x) + r < p / 2 || line.reduce((c, a, i) => {
    const b = line[(i + 1) % line.length];
    return (a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !c : c;
  }, false);
  // holes to breathe through: over the pad and in rows towards both ends
  const d = max(0.9, w * 0.028), each = w * 0.135;
  if (s.takes.print === 'plain' && k.near)
    for (let x = -Math.floor((l * 0.44) / each) * each; x <= l * 0.44; x += each)
      for (let y = -each * 2; y <= each * 2.01; y += each) {
    if (!inside(x * 1.06, y * 1.2, d)) continue;
    k.move(
      x, y, on(x, y),
      () => k.stamp(
        `pore ${dark.colour} ${d.toFixed(2)}`,
        (t) => t.flat(
          Array.from({ length: 7 }, (_, i) => [d * 0.5 * cos((TAU * i) / 7), d * 0.5 * sin((TAU * i) / 7)]), dark, { lift: 0.05 }
        )
      )
    );
  }
  if (!['plain', 'cloth'].includes(s.takes.print)) {
    const size = min(w * 0.5, p * 0.42), n = max(1, round((l * 0.84) / (size * 1.45))), own = { stuff: 'ink', colour: second };
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * size * 1.45, y = n > 1 ? (i % 2 ? 1 : -1) * w * 0.06 : 0;
      if (!inside(x + size * 0.5, y, 0) || !inside(x - size * 0.5, y, 0)) continue;
      for (const island of markOf(s.takes.print, size))
        k.sheet(moved(island, x, y), own, { thick: 0.04, bend: (a, b) => on(a, b) + 0.12, fine: min(fine * 0.6, size / 4) });
      }
  }
  // the dirt that collects along its edge
  if (used > 0.05)
    k.pipe(
      evenly(line, fine, true).map(([x, y]) => [x, y, bend(x, y) - T * 0.3]), 0.12 + used * 0.3,
      { stuff: 'ink', colour: '#4a4038' }, { closed: true, smooth: false, sides: 4 }
    );
}
const plaster = (k, s) => {
  const L = s.size, W = L * clamp(s.takes.wide, 0.12, 0.8), kind = s.takes.kind;
  if (kind === 'square') {
    const h = min(L, W * 2.6), line = frameOf('bar', L, h);
    return plasterOf(k, s, line, { l: L, w: h, p: L * 0.56, q: h * 0.56 });
  }
  if (kind === 'butterfly') {
    // two broad ends and a narrow waist that holds a cut together
    const half = (x) => (W / 2) * (0.34 + 0.66 * smooth((abs(x) - L * 0.09) / (L * 0.1))),
      end = strip(L, W).filter(([x]) => abs(x) > L * 0.24), right = end.filter(([x]) => x > 0), left = end.filter(([x]) => x < 0),
      mid = Array.from({ length: 13 }, (_, i) => (i / 12 - 0.5) * L * 0.44),
      line = [...mid.map((x) => [x, -half(x)]), ...right, ...mid.slice().reverse().map((x) => [x, half(x)]), ...left];
      return plasterOf(k, s, line, { l: L, w: W, p: 0, q: 0 });
  }
  const one = { l: L, w: W, p: L * 0.34, q: W * 0.78 };
  if (kind !== 'crossed') return plasterOf(k, s, strip(L, W), one);
  // the second lies over the first, and shows it
  const a = 0.72, pad = L * 0.017 + 0.6, over = (x, y) => {
    const u = abs(x * sin(2 * a) + y * cos(2 * a) * 1);
    return pad * smooth((W / 2 + pad * 2.4 - u) / (pad * 2.6));
  };
  k.turned('z', (-a * 180) / PI, () => plasterOf(k, s, strip(L, W), one));
  return k.turned('z', (a * 180) / PI, () => plasterOf(k, s, strip(L, W), { ...one, up: over }));
};

// ---- a scar that was sewn up ---------------------------------------------------------------------------------------------

const stitches = (k, s) => {
  const L = s.size, n = clamp(round(s.takes.count_of), 2, 40), [thread, flesh] = s.colours, kind = s.takes.kind,
    crooked = clamp(s.takes.crooked, 0, 2), seed = s.takes.seed, wide = L * 0.13 * clamp(s.takes.wide, 0.3, 2.5),
    r = max(0.3, min(wide * 0.075, (L / n) * 0.16));
  const y = (x) => crooked * L * (0.045 * sin((x / L) * 5.3 + seed) + 0.018 * sin((x / L) * 13 + seed * 2.1)),
    slope = (x) => (y(x + 0.5) - y(x - 0.5)), m = k.fine(44, 16);
  const lip = wide * 0.13;
  // two lips pressed together, thicker between the stitches
  if (kind !== 'laces') for (const side of [-1, 1]) limb(k, Array.from({ length: 23 }, (_, i) => {
    const t = i / 22, x = (t - 0.5) * L, fat = max(0.06, sin(t * PI) ** 0.35) * (0.86 + 0.22 * cos(t * n * TAU));
    return { at: [x, y(x) + side * lip * 0.72 * fat, lip * 0.12], r: [lip * fat, lip * 0.62 * fat] };
  }), { stuff: 'rubbery', colour: flesh }, { n: k.fine(12, 6), each: k.fine(4, 2) });
  k.flat(
    ribbonLine(y, L * 0.985, kind === 'laces' ? wide * 0.12 : lip * 0.5, m),
    { stuff: 'ink', colour: blend(flesh, '#000000', kind === 'laces' ? 0.8 : 0.72) }, { lift: kind === 'laces' ? 0.06 : lip * 0.34 }
  );
  const cord = { stuff: 'silk', colour: thread, pattern: 'strands', pitch: 0.4 },
    soft = { sides: k.fine(7, 4), step: wide / k.fine(9, 4), ends: 'round' };
  const each = (draw) => {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * L * 0.94, a = Math.atan(slope(x)) + (hash(i * 3.7 + seed) - 0.5) * 0.22 * crooked;
      k.on(
        { at: [x, y(x), 0], out: [0, 0, 1], turn: (a * 180) / PI },
        () => draw(i, wide * (0.5 + 0.09 * (hash(i * 5.1 + seed) - 0.5) * crooked))
      );
    }
  };
  const hole = (u, v, q = r * 1.9) => k.flat(
    Array.from({ length: 9 }, (_, i) => [u + q * cos((TAU * i) / 9), v + q * sin((TAU * i) / 9)]),
    { stuff: 'ink', colour: blend(flesh, '#000000', 0.6) }, { lift: 0.05 }
  ),
    top = lip * 0.8 + r;
  if (kind === 'thread') each((i, h) => {
    hole(0, h);
    hole(0, -h);
    k.pipe(
      [[0, -h, -r * 0.4], [0, -h * 0.82, r], [0, -h * 0.3, top], [0, h * 0.3, top], [0, h * 0.82, r], [0, h, -r * 0.4]], r, cord,
      soft
    );
    // tied off beside the seam, with two cut ends
    if (k.near) {
      const q = i % 2 ? 1 : -1;
      k.ball(r * 1.75, [0, q * h * 0.72, r * 1.7], cord);
      for (const e of [-1, 1])
        k.pipe(
          [
            [0, q * h * 0.72, r * 2], [e * h * 0.16, q * h * 0.86, r * 3.2],
            [e * h * (0.3 + 0.12 * hash(i + e)), q * h * (0.98 + 0.1 * hash(i * 2 + e)), r * 2.2]
          ],
          r * 0.8, cord, soft
        );
    }
  });
  if (kind === 'baseball') each((i, h) => {
    for (const q of [-1, 1]) {
      hole(-h * 0.35, q * h);
      k.pipe(
        [[-h * 0.35, q * h, -r * 0.4], [-h * 0.25, q * h * 0.8, r * 1.2], [h * 0.12, q * h * 0.25, top], [h * 0.3, 0, lip * 0.45]],
        r * 1.15, cord, soft
      );
    }
  });
  if (kind === 'staples') each((i, h) => {
    for (const q of [-1, 1]) hole(0, q * h);
    k.pipe(
      [[0, -h, -0.4], [0, -h, top + r * 0.4], [0, h, top + r * 0.4], [0, h, -0.4]], r * 1.05, 'stainless',
      { smooth: false, corner: r * 2, sides: k.fine(8, 5) }
    );
  });
  if (kind === 'wire') each((i, h) => {
    k.pipe([[0, -h, -0.4], [0, -h * 0.9, r * 1.4], [0, 0, top], [0, h * 0.75, r * 2.4]], r, 'steel', soft);
    // both ends twisted together and bent over
    for (const o of [0, PI]) k.pipe(Array.from({ length: k.fine(18, 8) }, (_, j, all = k.fine(18, 8)) => {
      const t = j / (all - 1), a = o + t * 9;
      return [r * 0.8 * cos(a) + t * h * 0.35, h * (0.62 + 0.36 * t), r * 2.6 + r * 0.8 * sin(a) + h * 0.16 * sin(t * 2.4)];
    }), r * 0.8, 'steel', { ...soft, sides: 5 });
    hole(0, -h);
  });
  if (kind === 'laces') {
    const h = wide * 0.5, d = (L * 0.94) / n, x = (i) => ((i + 0.5) / n - 0.5) * L * 0.94,
      lace = { stuff: 'silk', colour: thread, pattern: 'twill', pitch: 0.8 },
      flatly = (path, q = 1) => k.sweep(
        path, [[-r * 2.2 * q, 0], [r * 2.2 * q, 0], [r * 1.9 * q, r * 1.1], [-r * 1.9 * q, r * 1.1]], lace,
        { up: [0, 0, 1], crease: 30 }
      );
    for (let i = 0; i < n; i++) for (const q of [-1, 1]) k.move(x(i), y(x(i)) + q * h, 0, () => {
      k.lathe([[r * 2, 0], [r * 3.6, 0], [r * 3.2, r], [r * 2.2, r]], 'brass', { closed: true, n: k.fine(16, 8), bevel: 0.1 });
      k.rod(r * 2, 0, 0.12, 'black', { n: 10 });
    });
    for (let i = 0; i + 1 < n; i++) for (const q of [-1, 1]) {
      const a = [x(i), y(x(i)) - q * h], b = [x(i + 1), y(x(i + 1)) + q * h], z = r * (q > 0 ? 3.4 : 2.2);
      flatly(Array.from({ length: 9 }, (_, j) => {
        const t = j / 8;
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r * 0.6 + z * sin(t * PI) ** 0.6];
      }));
    }
    // the bow at its end
    const [u, v] = [x(n - 1), y(x(n - 1))];
    k.move(u, v, r * 2.4, () => {
      for (const q of [-1, 1]) {
        flatly(Array.from({ length: 21 }, (_, j) => {
          const t = (j / 20) * TAU;
          return [
            d * 0.5 * sin(t) * 0.9 + d * 0.15 * (1 - cos(t)), q * h * 1.15 * (1 - cos(t)) * 0.62, r * 1.2 + r * 2.4 * sin(t / 2)
          ];
        }), 1.1);
        flatly([[0, 0, r], [d * 0.6, q * h * 0.5, r * 1.4], [d * 1.05, q * h * 0.75, 0.2], [d * 1.35, q * h * 1.25, 0.1]]);
      }
      k.ball(r * 3, [0, 0, r * 1.2], lace);
    });
  }
};
const ribbonLine = (y, long, wide, n) => {
  const x = Array.from({ length: n + 1 }, (_, i) => (i / n - 0.5) * long),
    w = (q) => wide * 0.5 * sqrt(max(0, 1 - (2 * q / long) ** 4));
  return [...x.map((q) => [q, y(q) - w(q)]), ...x.reverse().map((q) => [q, y(q) + w(q)])];
};

export const soft = { 'embroidered-patch': patch, plaster, stitches };

