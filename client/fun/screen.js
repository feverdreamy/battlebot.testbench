// What stands on the little screens: text that runs, faces, eyes, pictures. A screen is a field of lamps in the robot's one picture
// (material.js).
//   new Screen(spec, room, lights)     spec: { cols, rows, first } from maker.js, room: [x, y] of its corner in the picture
//     .word('KERF' | 'smile' | 'off' | number)    .update(t)    .colour(hex)
//   spec may also have  faces: own faces beside FACES · speed: lamps a second for text that runs · bright: 0..1, less keeps more colour
//                       cells: (text) → (x, y) → 0..1, for screens whose lamps are bars or bent wires (maker.js: cell)
//                       paint: (x, y, t, level) → [r, g, b] linear, for text and faces of more than one colour. A face may return such a colour itself
//   FACES[name]                        rows of dots, or a function (cols, rows, t) → (x, y) → 0..1
import { Color } from 'three';
import { SCREEN } from './material.js';
import { columnsOf } from '../../core/fun/art/strokes.js';

const { abs, floor, hypot, max, min, round, sin } = Math;
const HEART = ['.##..##.', '########', '########', '########', '.######.', '..####..', '...##...'],
  SKULL = ['.######.', '########', '#..##..#', '#..##..#', '###..###', '.######.', '.#.##.#.'];
const ellipse = (x, y, cx, cy, rx, ry) => hypot((x - cx) / rx, (y - cy) / ry);

// Moods are drawn for whatever field there is. x, y in lamps from the top left
export const FACES = {
  heart: HEART, skull: SKULL,
  eyes: (c, r, t) => {
    const open = (t % 3.7) < 0.14 ? 0.1 : 1, look = round(sin(t * 0.9) * c * 0.05);
    return (x, y) => [0.25, 0.75].some(
      (k) => ellipse(x, y, c * k, r / 2, c * 0.13, r * 0.45 * open) < 1
        && !(open > 0.5 && ellipse(x, y, c * k + look, r / 2, c * 0.045, r * 0.2) < 1)
    );
  },
  angry: (c, r) => (x, y) => [[0.25, 1], [0.75, -1]].some(
    ([k, s]) => ellipse(x, y, c * k, r * 0.55, c * 0.14, r * 0.45) < 1 && y > r * 0.36 + (x - c * k) * s * 0.32
  ),
  sleepy: (c, r) => (x, y) => [0.25, 0.75].some((k) => abs(x - c * k) < c * 0.13 && abs(y - r * 0.62) < 0.8),
  x: (c, r) => (x, y) => [0.25, 0.75].some((k) => {
    const u = abs(x - c * k), w = abs(y - r / 2);
    return abs(u - w) < 0.8 && u < r * 0.42;
  }),
  smile: (c, r) => (x, y) => {
    const u = (x - c / 2) / (c * 0.45);
    return abs(u) < 1 && abs(y - (r * 0.12 + r * 0.68 * (1 - u * u))) < 0.9;
  },
  grin: (c, r) => (x, y) => {
    const u = (x - c / 2) / (c * 0.46), low = r * 0.12 + r * 0.8 * (1 - u * u);
    return abs(u) < 1 && y > r * 0.1 && y < low && !(x % 4 === 0) && abs(y - r * 0.42) > 0.55;
  },
  flat: (c, r) => (x, y) => abs(x - c / 2) < c * 0.4 && abs(y - r / 2) < 0.8,
  o: (c, r) => (x, y) => abs(ellipse(x, y, c / 2, r / 2, r * 0.5, r * 0.46) - 0.8) < 0.24,
  talk: (c, r, t) => {
    const open = r * (0.12 + 0.34 * abs(sin(t * 9) * sin(t * 5.3 + 1)));
    return (x, y) => abs(ellipse(x, y, c / 2, r / 2, c * 0.36, open) - 0.9) < 0.22;
  },
  noise: (c, r, t) => (x, y) => abs(sin((x * 12.9 + y * 78.2 + floor(t * 24) * 3.7) * 43.7)) * 0.9,
  bars: (c) => (x) => (floor((x / c) * 7) % 2 ? 0.9 : 0.35),
};
FACES.dizzy = FACES.x; FACES.closed = FACES.sleepy; FACES.open = FACES.eyes; FACES.on = FACES.eyes;

export class Screen {
  constructor({ cols, rows, first, colour = '#ff3b1f', faces = {}, cells = null, paint = null, speed = 22, bright = 0.5 }, [x, y], lights) {
    Object.assign(this, { cols, rows, x, y, lights, first, faces, cells, paint, speed, bright: Math.sqrt(bright) });
    this.hue(colour);
    this.word(first ?? '');
  }
  hue(hex) { const c = new Color(hex); this.rgb = [c.r, c.g, c.b].map((k) => Math.sqrt(k) * 255); this.done = null; }
  word(value) {
    const text = typeof value === 'number' ? String(value) : String(value ?? '');
    if (text === this.said) return;
    this.said = text;
    this.done = null;
    this.since = null;
    this.lit = this.cells && text !== 'off' ? this.cells(text) : null;
    this.face = this.cells ? null : this.faces[text] ?? FACES[text] ?? null;
    this.strip = this.cells || this.face || text === 'off' ? null : columnsOf(text);
  }
  update(t) {
    this.since ??= t; const { cols, rows, strip } = this; let frame, lamp;
    if (this.lit) { frame = 'cells'; lamp = this.lit; }
    else if (this.face) {
      const drawn = typeof this.face === 'function' ? this.face(cols, rows, t) : picture(this.face, cols, rows);
      frame = typeof this.face === 'function' && this.face.length > 2 ? floor(t * 24) : 'face';
      lamp = (x, y) => { const one = drawn(x + 0.5, y + 0.5); return one?.length ? one : Number(one); };
    }
    else if (!strip) { frame = 'off'; lamp = () => 0; }
    else {
      // what does not fit runs through from right to left
      const big = floor(rows / 8) || 1, wide = strip.length * big, fits = wide <= cols,
        from = fits ? -floor((cols - wide) / 2) : floor((t - this.since) * this.speed) % (wide + cols) - cols,
        top = floor((rows - 7 * big) / 2);
      frame = from;
      lamp = (x, y) => {
        const c = strip[floor((x + from) / big)], bit = floor((y - top) / big);
        return x + from >= 0 && c && bit >= 0 && bit < 8 && c & (1 << bit) ? 1 : 0;
      };
    }
    if (this.paint?.length > 2) frame = `${frame} ${floor(t * 20)}`;
    if (frame === this.done) return; this.done = frame;
    const { pixels, picture: texture } = this.lights;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const what = lamp(x, y), l = what?.length ? 1 : max(0, min(1, what)), k = ((this.y + y) * SCREEN[0] + this.x + x) * 4,
        rgb = what?.length ? what : l > 0 && this.paint ? this.paint(x, y, t, l) : null;
      for (let j = 0; j < 3; j++) pixels[k + j] = (rgb ? Math.sqrt(max(0, min(1, rgb[j]))) * 255 : this.rgb[j]) * l * this.bright;
    }
    texture.needsUpdate = true;
  }
}
const picture = (rows, c, r) => {
  const k = max(1, floor(r / rows.length)), left = floor((c - rows[0].length * k) / 2), top = floor((r - rows.length * k) / 2);
  return (x, y) => rows[floor((y - top) / k)]?.[floor((x - left) / k)] === '#';
};
