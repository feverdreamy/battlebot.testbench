// More screens: a matrix in colours, a running line of text, digits of seven bars, and a dial with a needle.
import { blend, circle, clamp, sector } from '../maker.js';
import { FACES } from '../screen.js';
import { ahead, beam, bowl, glass, glow, heart, onLid, rounded, screw } from './bits.js';

const { PI, abs, cos, floor, max, min, round, sin } = Math;
const linear = (hex) => [1, 3, 5].map((k) => (parseInt(hex.slice(k, k + 2), 16) / 255) ** 2.2);

// ---- how text and faces are coloured, and pictures

const HUE = (t) => [0, 4, 2].map((k) => clamp(abs((((t % 1) + 1) * 6 + k) % 6 - 3) - 1) ** 2);
function painter(fill, colours, cols, rows) {
  const [a, b = a] = colours.map(linear), mixed = (t) => a.map((x, k) => x + (b[k] - x) * clamp(t));
  return {
    split: (x, y) => (y < rows / 2 ? a : b), gradient: (x) => mixed(x / (cols - 1)), rainbow: (x, y, t) => HUE((x + y) / 26 - t * 0.35),
    fire: (x, y, t) => mixed((y / rows) * 1.15 + 0.22 * sin(x * 1.3 + t * 9) * sin(x * 0.7 - t * 13) - 0.1),
  }[fill] ?? (() => a);
}
const LETTER = {
  r: '#ff2012', o: '#ff7a10', y: '#ffd21a', l: '#9be01a', g: '#19c23a', c: '#19d3e0', b: '#2458ff', v: '#8a3cff', p: '#ff5fb0',
    w: '#ffffff', s: '#8f9aa6', n: '#7a4318', f: '#f0b48a'
};
/** rows of letters, one for each lamp: r o y l g c b v p w s n f, 1 and 2 for the look's own colours, anything else is dark */
export function pictureOf(given, colours) {
  const rows = (Array.isArray(given) ? given : String(given ?? '').split(/[\s/|,]+/)).map(String).filter(Boolean).slice(0, 32);
  if (!rows.length) return null;
  const wide = max(...rows.map((r) => r.length)), rgb = { 1: colours[0], 2: colours[1] ?? colours[0], ...LETTER };
  return (cols, high) => {
    const k = max(1, floor(min(cols / wide, high / rows.length))), left = floor((cols - wide * k) / 2),
      top = floor((high - rows.length * k) / 2);
    return (x, y) => {
      const colour = rgb[rows[floor((y - top) / k)]?.[floor((x - left) / k)]?.toLowerCase()];
      return colour ? linear(colour) : 0;
    };
  };
}

// ---- cases

function board(k, s, { cols, rows, first, frame, more }) {
  const w = s.size, edge = frame === 'bare' ? 0.7 : 1.1, pitch = w / (cols + edge * 2), h = (rows + edge * 2) * pitch,
    deep = clamp(h * 0.24, 4, 10), [ow, oh] = [w / 2, h / 2],
    shell = {
      black: ['abs', '#141519'], alu: ['aluminium'], gold: ['brass'], wood: [{ stuff: 'lacquer', colour: '#6b3a1c' }],
      bare: [['mask', '#0d4a2c']]
    }[frame];
  if (frame === 'black' || frame === 'bare')
    k.prism(rounded(w, h, frame === 'bare' ? 1.4 : 2), 0, deep, shell.length === 2 ? shell : shell[0], { bevel: 0.4 });
  else {
    const rim = max(2.2, pitch * 0.9);
    k.prism(rounded(w, h, 1), 0, deep - 1.6, ['abs', '#141519'], { bevel: 0.3 });
    k.prism(
      [rounded(w + rim * 2, h + rim * 2, rim), rounded(w - 0.6, h - 0.6, 0.6)], 0, deep + 1.4, shell[0],
      { bevel: rim * 0.28, crease: 30 }
    );
  }
  if (frame === 'bare' && k.near) {
    k.block([-ow + pitch, -oh - 5.5, 0], [ow - pitch, -oh, 1.6], ['mask', '#0d4a2c'], { bevel: 0.2 });
    for (let i = 0; i < 3; i++) k.move((i - 1) * w * 0.27, -oh - 2.8, 1.6, () => {
      k.block([-4, -1.6, 0], [4, 1.6, 1.3], 'chip', { bevel: 0.1 });
      for (let q = -3; q <= 3; q++)
        for (const y of [-1, 1])
          k.block([q * 1.1 - 0.2, y * 1.6 - 0.5, 0], [q * 1.1 + 0.2, y * 1.6 + 0.5, 0.35], 'solder', { bevel: 0 });
    });
  }
  let id;
  k.move(0, 0, deep + 0.03, () => { id = k.screen({ w: cols * pitch, h: rows * pitch, cols, rows, ...more }, first); });
  if (frame !== 'bare')
    k.block([-ow + 0.5, -oh + 0.5, deep + 0.7], [ow - 0.5, oh - 0.5, deep + 1.2], glass('#5a626c', 0.1), { bevel: 0 });
  if (frame === 'black')
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        k.move(x * (ow - pitch * 0.55), y * (oh - pitch * 0.55), deep + 1.1, () => screw(k, clamp(pitch * 0.42, 0.8, 1.8)));
  for (let i = 0, n = max(2, min(6, round(w / h))); i < n; i++)
    beam(
      k,
      {
        at: [((i + 0.5) / n - 0.5) * w * 0.9, 0, deep + 2], colour: s.colours[0], power: 0.3, halo: 0.02, size: h * 0.7, spread: 140
      }
    );
  return id;
}
// Text is read from in front: on a lid it stands on two legs when it is long and low, else it lies there
const propped = (k, h, w, draw) => {
  if (!onLid(k)) { draw(); return; }
  ahead(k, 'front', () => k.move(0, h / 2 + 2.4, 0, () => {
    for (const x of [-1, 1]) k.move(x * w * 0.36, 0, 0, () => {
      k.block([-3, -h / 2 - 2.4, -1.4], [3, h * 0.2, -0.1], 'aluminium', { bevel: 0.2 });
      k.block([-3, -h / 2 - 2.4, -13], [3, -h / 2 - 1, -0.1], 'aluminium', { bevel: 0.2 });
      k.on({ at: [0, -h / 2 - 1, -8], out: [0, 1, 0] }, () => screw(k, 1.8));
    });
    draw();
  }));
};

// ---- seven bars

const BARS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
  A: 'abcefg', B: 'fgedc', C: 'afed', D: 'bcdeg', E: 'afged', F: 'afge', G: 'afedc', H: 'fbgec', I: 'bc', J: 'bcde', L: 'fed',
  N: 'egc', O: 'egcd', P: 'abfge', R: 'eg', S: 'afgcd', T: 'fged', U: 'bcdef', Y: 'fgbcd', Q: 'abfgc', '-': 'g', _: 'd', '=': 'gd',
  '°': 'abfg'
};
/** Which bars of n places shine for a text. Points and colons sit behind the place before them */
function barsOf(text, n) {
  const places = [];
  for (const ch of String(text).toUpperCase()) {
    if ((ch === '.' || ch === ':') && places.length && !places.at(-1)[1]) places.at(-1)[1] = ch;
    else places.push([ch === '.' || ch === ':' ? ' ' : ch, ch === '.' || ch === ':' ? ch : '']);
  }
  while (places.length < n) places.unshift([' ', '']);
  const shown = places.slice(0, n);
  return (x, y) => Number(
    y < 7 ? !!BARS[shown[x][0]]?.includes('abcdefg'[y]) : y === 7 ? shown[x][1] === '.' : shown[x][1] === ':'
  );
}

export const boards = {
  'led-matrix-colour'(k, s) {
    const { cols, rows, fill, frame, picture } = s.takes, c = min(64, max(8, round(cols))), r = min(32, max(7, round(rows))),
      drawn = pictureOf(picture, s.colours);
    board(
      k, s,
      {
        cols: c, rows: r, frame, first: drawn ? 'picture'
          : s.text, more: { faces: { ...wide, ...(drawn ? { picture: drawn } : {}) }, paint: painter(fill, s.colours, c, r) }
      }
    );
  },

  ticker(k, s) {
    const { cols, rows, fill, frame, speed } = s.takes, c = min(128, max(24, round(cols))), r = min(16, max(7, round(rows))),
      h = ((r + 2.2) * s.size) / (c + 2.2);
    propped(k, h, s.size, () => {
      board(
        k, s,
        { cols: c, rows: r, frame, first: s.text, more: { speed: clamp(speed, 3, 90), paint: painter(fill, s.colours, c, r) } }
      );
      if (frame !== 'bare')
        for (const x of [-1, 1])
          k.on(
            { at: [(x * s.size) / 2, 0, h * 0.12], out: [x, 0, 0] },
            () => k.prism(rounded(h * 0.34, h * 1.1, 1), 0, 1.6, ['abs', '#101114'], { bevel: 0.4 })
          );
    });
  },

  // Milky bars in a black block, twelve pins behind it. It can say HELP
  digits(k, s) {
    const { slant: tipped, frame } = s.takes, text = String(s.text || '88:88'),
      n = clamp([...text].filter((c) => c !== '.' && c !== ':').length, 1, 10), W = s.size, step = (W * 0.94) / n,
      h = min(step * 1.5, W * 0.8), H = h * 1.34, w = min(step * 0.7, h * 0.58), t = h * 0.105,
      slant = Math.tan((clamp(tipped, -20, 25) * PI) / 180), deep = clamp(H * 0.34, 4, 16);
    const tilted = (line) => line.map(([x, y]) => [x + y * slant, y]), bar = (x, y, long, up) => {
      const a = long / 2 - t * 0.12, b = t / 2, p = [[-a, 0], [-a + b, -b], [a - b, -b], [a, 0], [a - b, b], [-a + b, b]];
      return tilted(p.map(([u, v]) => (up ? [x - v, y + u] : [x + u, y + v])));
    }, H2 = h / 2 - t / 2, W2 = w / 2 - t / 2;
    const seg = [
      bar(0, H2, w - t, 0), bar(W2, H2 / 2, H2, 1), bar(W2, -H2 / 2, H2, 1), bar(0, -H2, w - t, 0), bar(-W2, -H2 / 2, H2, 1),
      bar(-W2, H2 / 2, H2, 1), bar(0, 0, w - t, 0)
    ];
    const draw = () => {
      if (frame === 'bare') {
        k.prism(rounded(W + 5, H + 9, 2), 0, 1.6, ['mask', '#0d3f5a'], { bevel: 0.2 });
        for (const x of [-1, 1]) for (const y of [-1, 1]) k.move((x * W) / 2, y * (H / 2 + 2), 1.6, () => {
          k.ring(1.4, 2.4, 'solder');
          screw(k, 1.7);
        });
        for (let i = 0; i < n * 2; i++) k.move(((i + 0.5) / (n * 2) - 0.5) * W * 0.9, -H / 2 - 2, 1.6, () => {
          k.block([-1, -0.6, 0], [1, 0.6, 0.6], 'chip', { bevel: 0.08 });
        });
      } else if (frame !== 'black') {
        const metal = frame === 'brass' ? 'brass' : { stuff: 'lacquer', colour: '#5a2f18' }, rim = H * 0.13;
        k.prism(
          [rounded(W + rim * 2, H + rim * 2, rim), rounded(W - 0.6, H - 0.6, 0.6)], 0, deep + 1.4, metal,
          { bevel: rim * 0.3, crease: 30 }
        );
        for (const x of [-1, 1])
          for (const y of [-1, 1])
            k.move(x * (W + rim) * 0.5, y * (H + rim) * 0.5, deep + 1.4, () => screw(k, rim * 0.24, 'brass'));
      }
      const base = frame === 'bare' ? 1.6 : 0;
      for (let i = 0; i < n; i++)
        k.block(
          [(-n * step) / 2 + i * step + 0.12 - (i ? 0 : (W - n * step) / 2), -H / 2, base],
          [(-n * step) / 2 + (i + 1) * step - 0.12 + (i === n - 1 ? (W - n * step) / 2 : 0), H / 2, deep], ['epoxy', '#0b0c0e'],
          { bevel: 0.25 }
        );
      const id = k.screen({ w: W, h: H, cols: n, rows: 9, bare: true, bright: 0.3, cells: (word) => barsOf(word, n) }, text),
        milk = { stuff: 'nylon', colour: '#3a3a3c' };
      for (let i = 0; i < n; i++) k.move((i - (n - 1) / 2) * step - step * 0.06, 0, deep, () => {
        const lamp = (line, row) => {
          k.prism(line, -0.3, 0.06, milk, { bevel: 0 });
          k.cell(id, i, row, (pen) => k.prism(line, 0.06, 0.12, pen, { bevel: 0 }));
        };
        seg.forEach((line, q) => lamp(line, q));
        const px = w / 2 + t * 0.75;
        lamp(tilted(circle(t * 0.52, 12, px, -H2)), 7);
        if (i + 1 < n) {
          const x = w / 2 + (step - w) / 2;
          for (const y of [-0.24, 0.24]) lamp(tilted(circle(t * 0.55, 12, x, y * h)), 8);
        }
      });
      if (frame !== 'bare')
        k.block(
          [-W / 2, -H / 2, deep + 0.5], [W / 2, H / 2, deep + 0.9], glass(blend(s.colours[0], '#3a0a08', 0.4), 0.1), { bevel: 0 }
        );
      for (let i = 0; i < n; i++)
        k.lamp({ at: [(i - (n - 1) / 2) * step, 0, deep + 1], colour: s.colours[0], power: 0.1, size: h * 0.5, spread: 140 });
    };
    propped(k, H * 1.15, W, draw);
  },

  // Printed dial, a needle on a hair of steel, a domed glass in a rolled rim
  gauge(k, s) {
    const R = s.size / 2, { dial, rim } = s.takes, [paper, red] = s.colours, ink = ['ink', dark(paper) ? '#f1eee4' : '#17181b'],
      d = R * 0.34, z = d * 0.62,
      metal = rim === 'chrome' ? 'chrome' : rim === 'brass' ? 'brass' : ['gloss', '#141519'];
    const sweep = { fuel: 110, mood: 170, clock: 360 }[dial] ?? 270, from = dial === 'clock' ? 90 : 90 + sweep / 2,
      turn = (t) => from - sweep * t, spot = (t, r) => {
      const a = (turn(t) * PI) / 180;
      return [r * cos(a), r * sin(a)];
    };
    k.lathe(
      [
        [0, 0], [R * 0.93, 0], [R * 0.95, d * 0.3], [R, d * 0.55], [R, d * 0.9], [R * 0.95, d * 1.05], [R * 0.86, d * 0.98],
        [R * 0.86, z]
      ],
      metal, { bevel: R * 0.02, crease: 40 }
    );
    k.rod(R * 0.87, z - 0.6, z, ['paper', paper], { bevel: 0 });
    k.lathe(
      [[R * 0.865, z], [R * 0.865, z + d * 0.3], [R * 0.84, z + d * 0.3], [R * 0.84, z]], ['anodised-matt', '#17181b'],
      { closed: true, bevel: 0 }
    );
    k.move(0, 0, z, () => {
      const flat = { fuel: [0, 0.18], mood: [0.72, 1], clock: null }[dial] ?? [0.78, 1];
      if (flat)
        k.flat(
          [sector(R * 0.79, R * 0.7, ...[turn(flat[1]), turn(flat[0])].map((a) => (a * PI) / 180), 18)], ['ink', red], { layer: 1 }
        );
      const [big, small] = { fuel: [4, 2], mood: [4, 1], clock: [12, 5], boost: [6, 5] }[dial] ?? [8, 5], n = big * small;
      for (let i = 0; i <= n - (dial === 'clock' ? 1 : 0); i++) {
        const main = i % small === 0, t = i / n;
        k.line([spot(t, R * 0.8), spot(t, R * (main ? 0.66 : 0.73))], R * (main ? 0.03 : 0.014), ink, { layer: 2 });
        if (main && !['fuel', 'mood'].includes(dial)) {
          const [x, y] = spot(t, R * 0.53),
            says = dial === 'clock' ? String((i / small + 11) % 12 + 1) : dial === 'boost'
              ? String((i / small) * 0.5 - 1).replace('0.', '.') : String(i / small);
          k.text(says, ink, { x, y, size: R * 0.14, layer: 3 });
        }
      }
      if (dial === 'fuel') {
        k.text('E', ['ink', red], { x: spot(0, R * 0.52)[0], y: spot(0, R * 0.52)[1], size: R * 0.2, bold: true });
        k.text('F', ink, { x: spot(1, R * 0.52)[0], y: spot(1, R * 0.52)[1], size: R * 0.2, bold: true });
        k.sign('fire', ink, { x: 0, y: R * 0.32, size: R * 0.3 });
      }
      if (dial === 'mood') for (let i = 0; i < 5; i++) face(k, ...spot(i / 4, R * 0.5), R * 0.13, i / 4, ink, red);
      if (s.text)
        k.text(
          s.text.slice(0, 14), ink,
          { x: 0, y: -R * 0.27, size: R * 0.13, fit: R * (sweep > 200 ? 0.52 : 0.8), bold: true, layer: 3 }
        );
      k.text(
        'MADE TO BE TAPPED', ink,
        {
          x: 0, y: -R * (
            dial === 'clock' ? 0.27 : sweep > 200 ? 0.62 : 0.5
          ), size: R * (dial === 'clock' ? 0.038 : 0.045), fit: R * (dial === 'clock' ? 0.46 : 0.6), layer: 3
        }
      );
    });
    // lit round the rim, as in an old dashboard
    k.tube(R * 0.838, R * 0.815, z + d * 0.18, z + d * 0.24, glow('#ffcf8a', 0.32));
    k.lamp({ at: [0, 0, z + d * 0.3], colour: '#ffcf8a', power: 0.22, size: R, spread: 150 });
    k.joint('needle', {
      kind: 'needle', at: [0, 0, z], axis: [0, 0, 1], range: [0, -sweep], rest: s.takes.of ? 0 : 0.36, of: s.takes.of || null
    }, () => k.turned('z', from, () => {
      const pen = ['lacquer', dark(paper) ? '#ff5a1a' : red];
      k.prism(
        [[-R * 0.2, -R * 0.035], [R * 0.5, -R * 0.018], [R * 0.74, 0], [R * 0.5, R * 0.018], [-R * 0.2, R * 0.035]], z + d * 0.13,
        z + d * 0.17, pen, { bevel: 0.05 }
      );
      k.lathe(
        [[0, z + d * 0.02], [R * 0.05, z + d * 0.02], [R * 0.105, z + d * 0.1], [R * 0.1, z + d * 0.24], [0, z + d * 0.27]],
        'black', { crease: 40 }
      );
    }));
    k.lathe([...bowl(R * 0.87, d * 0.18, z + d * 0.34, 10)], glass('#eef4f4', 0.05), { crease: 80, bevel: 0 });
  },
};

const dark = (hex) => linear(hex).reduce((a, b) => a + b, 0) < 0.7;
// From content to furious, for a dial that shows a mood
function face(k, x, y, r, t, ink, red) {
  k.move(x, y, 0, () => {
    k.ring(r * 0.86, r, t > 0.7 ? ['ink', red] : ink, { layer: 3 });
    for (const q of [-1, 1]) {
      k.ring(0, r * 0.13, ink, { layer: 3 });
      k.move(q * r * 0.35, r * 0.2, 0, () => k.ring(0, r * 0.12, ink, { layer: 4 }));
      if (t > 0.4) k.line([[q * r * 0.6, r * (0.5 + 0.1 * t)], [q * r * 0.12, r * (0.55 - 0.22 * t)]], r * 0.12, ink, { layer: 4 });
    }
    const bend = 0.34 - 0.7 * t;
    k.line(Array.from({ length: 9 }, (_, i) => {
      const u = i / 4 - 1;
      return [u * r * 0.45, -r * 0.32 - bend * r * (1 - u * u)];
    }), r * 0.12, ink, { layer: 4 });
  });
}

// Pictures for a matrix of colours, drawn for whatever field there is
const wide = {
  heart: (c, r) => {
    const line = heart(r * 0.46, 40);
    return (x, y) => (inside(line, x - c / 2, r / 2 - y - r * 0.02) ? [1, 0.02, 0.05] : 0);
  },
  fire: (c, r, t) => (x, y) => {
    const h = r * (0.55 + 0.3 * sin(x * 0.9 + t * 7) * sin(x * 0.37 - t * 5) + 0.12 * sin(x * 2.1 + t * 17)), q = (r - y) / h;
    return q > 1 ? 0 : [1, 0.75 * (1 - q) ** 1.2, 0.12 * (1 - q) ** 4];
  },
  stars: (c, r, t) => (x, y) => {
    const n = floor(x) * 7.13 + floor(y) * 91.7, h = abs(sin(n) * 43758.5) % 1;
    return h > 0.93 ? [1, 1, 1].map((q) => q * (0.5 + 0.5 * sin(t * 3 + n)) ** 2) : 0;
  },
  eyes: (c, r, t) => { const base = FACES.eyes(c, r, t); return base; },
};
function inside(line, x, y) {
  let inn = false;
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    if (p[1] > y !== q[1] > y && x < p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1])) inn = !inn;
  });
  return inn;
}
