// What somebody at the bench reads, writes and draws on. Paper and screens show something real: the drawing of the very robot, the part
// that is open in the catalogue, the heading of the manual, the first lines of a program. Whoever stands in front of the bench looks at
// the back of all this, so it is made to be read from there as well: tracing paper shows its lines on both sides, the manual has its
// heading on the cover, and the slate is made of glass.
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { Shapes } from './shapes.js';

export const PAPER = { blue: '#2a3f7e', line: '#e6ecf5', cream: '#efe6d2', ink: '#33302b', red: '#b3402c', glass: '#16202a' };
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive', PLAIN = '"Segoe UI", Arial, sans-serif', CODE = 'Consolas, "Courier New", monospace';

// A canvas that can be painted again
function board(w, h) {
  if (typeof document === 'undefined') return { paint() {}, map: null };
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = canvas.getContext('2d'), map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return { map, paint(draw) { if (!draw) return; g.save(); draw(g, w, h); g.restore(); map.needsUpdate = true; } };
}

const face = ({ map }, w, h, z, back = false, extra = {}) => {
  const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ ...(map ? { map } : { color: PAPER.cream }), ...extra }));
  mesh.position.z = z;
  if (back) mesh.rotation.y = Math.PI;
  return mesh;
};

// A thing with one picture that is seen from both sides. body: what it is made of, w and h: the picture on it (m, in the size for people)
function page(body, w, h, { high = 512, front = 0.0011, back = -0.0004, own = false } = {}) {
  const wide = Math.round((high * w) / h), one = board(wide, high), other = own ? board(wide, high) : one, group = body.done('page');
  group.add(face(one, w, h, front), face(other, w, h, back, true));
  group.userData = { paint: (draw, behind = null) => { one.paint(draw); if (own) other.paint(behind ?? draw); } };
  return group;
}

const S = () => new Shapes();
export const drawing = () => page(S().block('layout', [0, 0, 0.0003], [0.3, 0.21, 0.0006], 0.0002), 0.296, 0.206, { front: 0.0009, back: -0.0002 });
export const slate = () => page(S().block('grip', [0, 0, 0.003], [0.27, 0.19, 0.006], 0.0028), 0.252, 0.172, { front: 0.0064, back: -0.0004 });
export const manual = () => page(S().block(PAPER.red, [0, 0, 0.0008], [0.23, 0.165, 0.0016], 0.0006).block('cream', [0, 0, 0.004], [0.222, 0.157, 0.005], 0.0008), 0.222, 0.157, { front: 0.0068, back: -0.0002, own: true });
export const notebook = () => page(S().block('teal', [0, 0, 0.0008], [0.15, 0.115, 0.0016], 0.0006).block('cream', [0, 0, 0.004], [0.144, 0.109, 0.005], 0.0008), 0.144, 0.109, { front: 0.0068, back: -0.0002, own: true, high: 384 });
export function pad() {
  const group = S().block('ash', [0, 0, 0.003], [0.27, 0.195, 0.006], 0.0015).block('steel', [0, 0.089, 0.0085], [0.07, 0.014, 0.005], 0.0015).done('pad'), one = board(700, 480), sheet = face(one, 0.245, 0.168, 0.0068);
  sheet.position.y = -0.006;
  group.add(sheet);
  group.userData = { paint: one.paint, w: 0.245, h: 0.168, y: -0.006, z: 0.0068 };
  return group;
}
// its tip is at zero, it points down
export const pencil = () => S().rod('black', [0, 0, 0], [0, 0, 0.004], 0.0006, 0.0014).rod('ash', [0, 0, 0.004], [0, 0, 0.017], 0.0014, 0.0042).rod('yellow', [0, 0, 0.017], [0, 0, 0.125], 0.0042).rod('steel', [0, 0, 0.125], [0, 0, 0.133], 0.0044).rod('red', [0, 0, 0.133], [0, 0, 0.143], 0.0042).done('pencil');

// ---- what is on them. g: the canvas, w and h in pixels

const text = (g, words, x, y, size, { font = PLAIN, colour = PAPER.ink, bold = false, most = Infinity } = {}) => {
  g.fillStyle = colour;
  g.font = `${bold ? '600 ' : ''}${Math.round(size)}px ${font}`;
  g.textBaseline = 'alphabetic';
  g.fillText(String(words), x, y, Number.isFinite(most) ? most : undefined);
};
const clear = (g, w, h, colour) => { g.fillStyle = colour; g.fillRect(0, 0, w, h); };
function grid(g, w, h, step, colour) {
  g.strokeStyle = colour; g.lineWidth = 1;
  g.beginPath();
  for (let x = step; x < w; x += step) { g.moveTo(x, 0); g.lineTo(x, h); }
  for (let y = step; y < h; y += step) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
}
// how something of that extent fits into a frame: point (mm) → pixels
function fit([x0, y0, x1, y1], w, h, rim, { up = 0 } = {}) {
  const k = Math.min((w - 2 * rim) / Math.max(1, x1 - x0), (h - 2 * rim - up) / Math.max(1, y1 - y0)), dx = (w - k * (x1 - x0)) / 2, dy = (h - up - k * (y1 - y0)) / 2;
  return ([x, y]) => [dx + (x - x0) * k, h - up - dy - (y - y0) * k];
}
const extent = (points) => points.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [Infinity, Infinity, -Infinity, -Infinity]);

// The robot from above, as on a real drawing. lines: [[x1, y1, x2, y2, strong]] in mm
export const plan = ({ lines, title = '', wide = null }) => (g, w, h) => {
  clear(g, w, h, PAPER.blue);
  grid(g, w, h, w / 24, 'rgba(230,236,245,.13)');
  if (!lines.length) return;
  const box = extent(lines.flatMap(([a, b, c, d]) => [[a, b], [c, d]])), at = fit(box, w, h, h * 0.09, { up: h * 0.10 });
  for (const strong of [false, true]) {
    g.strokeStyle = strong ? PAPER.line : 'rgba(230,236,245,.55)';
    g.lineWidth = strong ? h / 150 : h / 300;
    g.beginPath();
    for (const [a, b, c, d, s] of lines) if (Boolean(s) === strong) { g.moveTo(...at([a, b])); g.lineTo(...at([c, d])); }
    g.stroke();
  }
  const [l, y0] = at([box[0], box[1]]), [r] = at([box[2], box[1]]), y = Math.min(h * 0.955, y0 + h * 0.05);
  g.strokeStyle = PAPER.line; g.lineWidth = h / 260;
  g.beginPath(); g.moveTo(l, y); g.lineTo(r, y); g.moveTo(l, y - 7); g.lineTo(l, y + 7); g.moveTo(r, y - 7); g.lineTo(r, y + 7); g.stroke();
  const mm = `${Math.round(wide ?? box[2] - box[0])} mm`;
  g.font = `${Math.round(h / 17)}px ${PLAIN}`;
  const long = g.measureText?.(mm)?.width ?? 90;
  clearBox(g, (l + r) / 2 - long / 2 - 8, y - h / 28, long + 16, h / 14, PAPER.blue);
  text(g, mm, (l + r) / 2 - long / 2, y + h / 52, h / 17, { colour: PAPER.line });
  if (title) text(g, title, w * 0.03, h * 0.075, h / 16, { colour: PAPER.line, bold: true, most: w * 0.5 });
};
const clearBox = (g, x, y, w, h, colour) => { g.fillStyle = colour; g.fillRect(x, y, w, h); };

// A part of the catalogue: its picture and what the card says. faces: [{ p: [[x, y] …], light }] far ones first, or null
export const card = ({ name = '', facts = [], faces = null, section = '' }) => (g, w, h) => {
  clear(g, w, h, PAPER.glass);
  text(g, section, w * 0.05, h * 0.12, h / 15, { colour: '#8fa9b8', most: w * 0.5 });
  text(g, name, w * 0.05, h * 0.235, h / 11, { colour: '#f1f4f6', bold: true, most: w * 0.9 });
  facts.slice(0, 4).forEach((one, i) => text(g, one, w * 0.05, h * (0.40 + i * 0.125), h / 14, { colour: '#c4d2da', most: w * 0.36 }));
  if (!faces?.length) return;
  const at = fit(extent(faces.flatMap((f) => f.p)), w * 0.55, h * 0.68, h * 0.05);
  for (const { p, light, colour } of faces) {
    const [r, gr, b] = colour ?? [0.72, 0.75, 0.78];
    g.fillStyle = g.strokeStyle = `rgb(${[r, gr, b].map((x) => Math.round(Math.min(1, x * light) * 255)).join()})`;
    g.lineWidth = 1;
    g.beginPath();
    p.forEach((q, i) => { const [x, y] = at(q); g[i ? 'lineTo' : 'moveTo'](x + w * 0.42, y + h * 0.28); });
    g.closePath(); g.fill(); g.stroke();
  }
};

// The manual: on the cover the heading somebody has looked up
export const cover = ({ heading = 'Manual' }) => (g, w, h) => {
  clear(g, w, h, PAPER.red);
  g.strokeStyle = 'rgba(255,240,215,.75)'; g.lineWidth = h / 110; g.strokeRect(w * 0.045, h * 0.065, w * 0.91, h * 0.87);
  text(g, 'manual', w * 0.10, h * 0.25, h / 11, { colour: 'rgba(255,240,215,.8)' });
  const words = heading.length > 13 ? split(heading, 13) : [heading], size = Math.min(h / 4.2, (w * 0.8) / (Math.max(...words.map((x) => x.length)) * 0.56));
  words.slice(0, 2).forEach((one, i) => text(g, one, w * 0.10, h * 0.54 + i * size * 1.1, size, { colour: '#fff2dc', bold: true, most: w * 0.8 }));
};
export const inside = () => (g, w, h) => {
  clear(g, w, h, PAPER.cream);
  for (let i = 0; i < 13; i++) clearBox(g, w * 0.08, h * (0.10 + i * 0.062), w * (0.5 + 0.34 * ((i * 7) % 5) / 5), h * 0.018, 'rgba(60,52,44,.55)');
};

// A program as it grows. k: how much of it is there already
const INKS = [[/^\s*\/\/.*/, '#7f97a5'], [/\b(const|let|if|else|return|for|function|await)\b/, '#e79c5c']];
export const program = ({ lines = [], name = 'driver' }, k = 1) => (g, w, h) => {
  clear(g, w, h, PAPER.glass);
  text(g, name, w * 0.05, h * 0.10, h / 17, { colour: '#8fa9b8' });
  let left = Math.round(lines.join('\n').length * k);
  lines.slice(0, 8).forEach((line, i) => {
    const there = line.slice(0, Math.max(0, left)), y = h * (0.215 + i * 0.098);
    left -= line.length + 1;
    if (!there) return;
    const [, ink] = INKS.find(([rule]) => rule.test(line)) ?? [null, '#dbe6ec'];
    text(g, there, w * 0.05, y, h / 14.5, { font: CODE, colour: ink, most: w * 0.9 });
    if (left < 0) clearBox(g, w * 0.055 + (g.measureText?.(there)?.width ?? 0), y - h / 17, w * 0.012, h / 14, '#f0b35a');
  });
};

// A note in somebody's hand. k: as far as it is written
export const note = ({ words = '' }, k = 1) => (g, w, h) => {
  clear(g, w, h, PAPER.cream);
  grid(g, w * 4, h, h / 8, 'rgba(70,90,140,.16)');
  split(words.slice(0, Math.round(words.length * k)), 24).slice(0, 6).forEach((line, i) => text(g, line, w * 0.07, h * (0.20 + i * 0.145), h / 9, { font: HAND, colour: '#2c3f78', most: w * 0.88 }));
};
export const noteCover = () => (g, w, h) => {
  clear(g, w, h, '#2f7a74');
  clearBox(g, w * 0.86, 0, w * 0.035, h, '#1f5651');
  clearBox(g, w * 0.16, h * 0.28, w * 0.52, h * 0.34, PAPER.cream);
  text(g, 'notes', w * 0.27, h * 0.51, h / 6, { font: HAND });
};

// An outline (mm) that is being drawn with a pencil. k: so much of it is there. → the place of the pencil goes with it, see follow()
export const outline = ({ points, say = '' }, k = 1) => (g, w, h) => {
  clear(g, w, h, '#f4eee0');
  grid(g, w, h, h / 14, 'rgba(70,90,140,.13)');
  if (points.length < 2) return;
  const row = follow(points, k), at = fit(extent(points), w, h, h * 0.12);
  g.strokeStyle = '#3a3936'; g.lineWidth = h / 95; g.lineJoin = 'round';
  g.beginPath();
  row.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p)));
  g.stroke();
  if (say && k > 0.98) text(g, say, w * 0.05, h * 0.95, h / 15, { font: HAND, colour: '#3a3936', most: w * 0.9 });
};
// the first part of a closed line
function follow(points, k) {
  const all = [...points, points[0]], long = all.slice(1).map((p, i) => Math.hypot(p[0] - all[i][0], p[1] - all[i][1])), out = [all[0]];
  let left = long.reduce((s, x) => s + x, 0) * Math.max(0, Math.min(1, k));
  for (let i = 0; i < long.length && left > 0; i++) {
    const u = Math.min(1, left / Math.max(1e-9, long[i]));
    out.push([all[i][0] + (all[i + 1][0] - all[i][0]) * u, all[i][1] + (all[i + 1][1] - all[i][1]) * u]);
    left -= long[i];
  }
  return out;
}
// where the pencil is then, on a sheet of w by h (m), zero in its middle
export function pencilAt({ points }, k, w, h) {
  const [x, y] = fit(extent(points), w, h, h * 0.12)(follow(points, k).at(-1));
  return [x - w / 2, h / 2 - y];
}

function split(words, most) {
  const out = [];
  for (const word of String(words).split(/\s+/)) {
    if (out.length && `${out.at(-1)} ${word}`.length <= most) out[out.length - 1] += ` ${word}`; else out.push(word);
  }
  return out;
}
