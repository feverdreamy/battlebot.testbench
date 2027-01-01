// The pen: lines that belong to the drawing but to no part. Measures, leaders, the red cloud round something that is wrong, wires laid out.
// Everything takes k, 0..1: how much of it has been drawn yet.
import { heavy, widthOf, write } from './letters.js';

export const LINE = { hair: 0.75, thin: 1, medium: 1.6, thick: 2.4, cut: 3.2 };
const INK = '238,243,236', RED = '255,106,72';
const part = (k, from, to) => Math.max(0, Math.min(1, (k - from) / (to - from)));

export class Ink {
  constructor(canvas) { this.canvas = canvas; this.g = canvas.getContext('2d'); }
  resize(w, h, dpr, u) {
    Object.assign(this, { w, h, dpr, u });
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }
  start() {
    const { g } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    this.colour();
  }
  colour(alpha = 1, red = 0) {
    const c = `rgba(${red ? RED : INK},${alpha})`;
    this.g.strokeStyle = this.g.fillStyle = c;
    return this;
  }
  // Only where the paper lies
  onPaper(sheet, work) {
    const { g } = this, left = Math.max(0, sheet.left), top = Math.max(0, sheet.top);
    g.save();
    g.beginPath();
    g.rect(left, top, Math.max(0, Math.min(this.w, sheet.right) - left), Math.max(0, Math.min(sheet.floor, sheet.foot) - top));
    g.clip();
    work();
    g.restore();
  }

  line(x1, y1, x2, y2, { w = LINE.thin, k = 1, dash = null } = {}) {
    if (k <= 0) return;
    const { g, u } = this;
    g.lineWidth = w * u;
    g.setLineDash(dash ? dash.map((d) => d * u) : []);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
    g.stroke();
    g.setLineDash([]);
  }

  path(points, { w = LINE.thin, k = 1, dash = null } = {}) {
    if (k <= 0 || points.length < 2) return;
    const { g, u } = this;
    const lens = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    let left = lens.reduce((a, b) => a + b, 0) * k;
    g.lineWidth = w * u;
    g.setLineDash(dash ? dash.map((d) => d * u) : []);
    g.beginPath();
    g.moveTo(...points[0]);
    for (let i = 0; i < lens.length && left > 0; i++) {
      const f = Math.min(1, left / (lens[i] || 1));
      g.lineTo(
        points[i][0] + (points[i + 1][0] - points[i][0]) * f,
        points[i][1] + (points[i + 1][1] - points[i][1]) * f
      );
      left -= lens[i];
    }
    g.stroke();
    g.setLineDash([]);
  }

  arrow(x, y, a, size = 9) {
    const { g, u } = this, s = size * u;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - Math.cos(a - 0.17) * s, y - Math.sin(a - 0.17) * s);
    g.lineTo(x - Math.cos(a + 0.17) * s, y - Math.sin(a + 0.17) * s);
    g.closePath();
    g.fill();
  }
  dot(x, y, r = 2.6) {
    const { g } = this;
    g.beginPath();
    g.arc(x, y, r * this.u, 0, 7);
    g.fill();
  }
  text(t, x, y, { size = 15, weight = heavy(size), align = 0, turn = 0 } = {}) {
    const { g, u } = this;
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    write(g, t, 0, 0, { size: size * u, weight: weight * u, align });
    g.restore();
  }

  // Names on a plan, in small letters: the typeface of the running text
  // lines: 2 breaks it in the middle where there is little room
  // over: lines behind it stop short of it, as on any drawing
  words(t, x, y, { size = 15, align = 0, bold = false, lines = 1, over = false } = {}) {
    if (lines === 2 && t.includes(' ')) {
      const cuts = [...t.matchAll(/ /g)].map((m) => m.index), at = cuts.sort((a, b) => Math.abs(a - t.length / 2) - Math.abs(b - t.length / 2))[0], step = Math.max(13.5, size * this.u) * 1.15;
      this.words(t.slice(0, at), x, y, { size, align, bold, over });
      return this.words(t.slice(at + 1), x, y + step, { size, align, bold, over });
    }
    const { g, u } = this;
    g.font = `${bold ? 500 : 400} ${Math.max(13.5, size * u)}px "National Park", sans-serif`;
    g.textAlign = ['left', 'center', 'right'][align * 2];
    if (over) {
      const tall = Math.max(13.5, size * u), w = g.measureText(t).width + tall * 0.5;
      g.save();
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = '#000';
      g.fillRect(x - w * align - tall * 0.25 * (1 - align * 2), y - tall * 0.86, w, tall * 1.16);
      g.restore();
    }
    g.fillText(t, x, y);
  }

  // A measure from a to b, moved away along `out` (a direction in pixels): two thin lines out, the line with its arrows, the number in the middle of it.
  // clear: pixels at the start of the line that lie outside of the paper, where the number must not stand
  dim(a, b, out, text, { k = 1, off = 40, size = 17, seen = null } = {}) {
    const { u } = this;
    const n = Math.hypot(...out) || 1;
    const ox = (out[0] / n) * off * u;
    const oy = (out[1] / n) * off * u;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 26 * u || k <= 0) return;
    const p = [a[0] + ox, a[1] + oy];
    const q = [b[0] + ox, b[1] + oy];
    const ex = (out[0] / n) * 7 * u;
    const ey = (out[1] / n) * 7 * u;
    const wx = (q[0] - p[0]) / len;
    const wy = (q[1] - p[1]) / len;
    const k1 = part(k, 0, 0.45);
    const k2 = part(k, 0.35, 0.85);
    const k3 = part(k, 0.75, 1);
    this.colour(0.62);
    this.line(a[0] + ex, a[1] + ey, p[0] + ex, p[1] + ey, { w: LINE.hair, k: k1 });
    this.line(b[0] + ex, b[1] + ey, q[0] + ex, q[1] + ey, { w: LINE.hair, k: k1 });
    let from = 0, to = len;
    if (seen !== null) {
      const at = (seen - p[0]) / (wx || 1e-6);
      if (Math.abs(wx) > 0.05) {
        if (wx > 0) from = Math.max(0, Math.min(len, at));
        else to = Math.max(0, Math.min(len, at));
      }
    }
    const wide = widthOf(text, size) * u + 16 * u;
    const fits = to - from > wide + 26 * u;
    const mid = (from + to) / 2;
    const half = ((fits ? wide : 0) / 2) * 1;
    this.colour(0.95);
    this.line(p[0] + wx * (mid - half), p[1] + wy * (mid - half), p[0], p[1], { k: k2 });
    this.line(p[0] + wx * (mid + half), p[1] + wy * (mid + half), q[0], q[1], { k: k2 });
    if (k2 >= 1) {
      const t = Math.atan2(wy, wx);
      this.arrow(...q, t);
      this.arrow(...p, t + Math.PI);
    }
    if (k3 > 0 && to - from > 30 * u) {
      let t = Math.atan2(wy, wx);
      if (Math.abs(t) > Math.PI / 2 + 0.02) t += Math.PI;
      this.colour(k3);
      const x = p[0] + wx * mid, y = p[1] + wy * mid, lift = fits ? size * 0.5 * u : -7 * u;
      this.text(text, x - Math.sin(t) * lift, y + Math.cos(t) * lift, { size, align: 0.5, turn: t });
    }
  }

  // The red pencil goes round something that is not right, in small arcs, as one marks a change on a print
  cloud(x, y, rx, ry, { k = 1, alpha = 1 } = {}) {
    const { g, u } = this;
    const round = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
    const n = Math.max(9, Math.round(round / (19 * u)));
    const many = Math.ceil(n * k);
    this.colour(alpha, 1);
    g.lineWidth = LINE.medium * u;
    g.beginPath();
    for (let i = 0; i < many; i++) {
      const a = -2.3 + (i / n) * Math.PI * 2;
      const b = -2.3 + ((i + 1) / n) * Math.PI * 2;
      const p = [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
      const q = [x + Math.cos(b) * rx, y + Math.sin(b) * ry];
      const r = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.56;
      const m = Math.atan2(q[1] - p[1], q[0] - p[0]);
      const cx = (p[0] + q[0]) / 2, cy = (p[1] + q[1]) / 2;
      g.moveTo(...p);
      g.arc(cx, cy, r, m + Math.PI + 0.25, m + Math.PI * 2 - 0.25);
    }
    g.stroke();
  }
}

export const along = (points, n) => {
  // the same line in n equal steps, so that one can turn into another
  const len = [0];
  for (let i = 1; i < points.length; i++) len.push(len[i - 1] + Math.hypot(
    points[i][0] - points[i - 1][0],
    points[i][1] - points[i - 1][1]
  ));
  const all = len.at(-1) || 1;
  let i = 1;
  return Array.from({ length: n }, (_, k) => {
    const at = (k / (n - 1)) * all;
    while (i < points.length - 1 && len[i] < at) i++;
    const f = (at - len[i - 1]) / (len[i] - len[i - 1] || 1);
    return [
      points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f, points[i - 1][1]
        + (points[i][1] - points[i - 1][1]) * f,
    ];
  });
};
