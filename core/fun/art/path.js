// The d of an SVG path to closed outlines. In a design y runs up, in an SVG down: turned over here, so a drawing pasted from
// anywhere stands upright.
//   outlinesOf('M0 0 L10 0 …', { flip: true, step })   → [[[x, y], …], …]     open: true keeps lines open
const NEED = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

export function outlinesOf(d, { flip = true, step = 0.6 } = {}) {
  const words = String(d).match(/[a-df-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [], out = [];
  let at = 0, line = null, [x, y, sx, sy] = [0, 0, 0, 0], last = null, cmd = null;
  const put = (a, b) => { if (!line) { line = [[x, y]]; out.push(line); } line.push([a, b]); x = a; y = b; };
  const curve = (f, long) => {
    const n = Math.max(2, Math.min(40, Math.ceil(long / step / 3))), pts = [];
    for (let k = 1; k <= n; k++) pts.push(f(k / n));
    for (const p of pts) put(...p);
  };
  const cubic = (a, b, c, e, g, h) => {
    const [px, py] = [x, y];
    curve((t) => {
      const s = 1 - t;
      return [
        s * s * s * px + 3 * s * s * t * a + 3 * s * t * t * c + t * t * t * g,
        s * s * s * py + 3 * s * s * t * b + 3 * s * t * t * e + t * t * t * h
      ];
    }, Math.hypot(a - px, b - py) + Math.hypot(c - a, e - b) + Math.hypot(g - c, h - e));
  };
  while (at < words.length) {
    if (/[a-z]/i.test(words[at])) cmd = words[at++]; else if (!cmd) throw new Error('An SVG path starts with M.');
    const C = cmd.toUpperCase(), rel = cmd !== C, n = NEED[C];
    if (n === undefined) throw new Error(`"${cmd}" is no command of an SVG path. There is M L H V C S Q T A Z.`);
    if (C === 'Z') {
      [x, y] = [sx, sy];
      line = null;
      last = null;
      if (at < words.length && !/[a-z]/i.test(words[at])) at++;
      continue;
    }
    const v = words.slice(at, at + n).map(Number);
    at += n;
    if (v.length < n || v.some((q) => !Number.isFinite(q))) throw new Error(`After ${cmd} a path needs ${n} numbers.`);
    const X = (q) => (rel ? x + q : q), Y = (q) => (rel ? y + q : q);
    if (C === 'M') { [x, y] = [X(v[0]), Y(v[1])]; [sx, sy] = [x, y]; line = null; cmd = rel ? 'l' : 'L'; last = null; }
    else if (C === 'L') {
      put(X(v[0]), Y(v[1]));
      last = null;
    } else if (C === 'H') { put(X(v[0]), y); last = null; } else if (C === 'V') { put(x, Y(v[0])); last = null; }
    else if (C === 'C') { const p = [X(v[0]), Y(v[1]), X(v[2]), Y(v[3]), X(v[4]), Y(v[5])]; cubic(...p); last = ['C', p[2], p[3]]; }
    else if (C === 'S') {
      const m = last?.[0] === 'C' ? [2 * x - last[1], 2 * y - last[2]] : [x, y], p = [X(v[0]), Y(v[1]), X(v[2]), Y(v[3])];
      cubic(...m, ...p);
      last = ['C', p[0], p[1]];
    }
    else if (C === 'Q' || C === 'T') {
      const m = C === 'Q' ? [X(v[0]), Y(v[1])] : last?.[0] === 'Q' ? [2 * x - last[1], 2 * y - last[2]] : [x, y],
        e = C === 'Q' ? [X(v[2]), Y(v[3])] : [X(v[0]), Y(v[1])];
      cubic(
        x + (2 / 3) * (m[0] - x), y + (2 / 3) * (m[1] - y), e[0] + (2 / 3) * (m[0] - e[0]), e[1] + (2 / 3) * (m[1] - e[1]), ...e
      );
      last = ['Q', ...m];
    } else { const f = arc(x, y, v, X(v[5]), Y(v[6])); if (f) curve(f, f.long); else put(X(v[5]), Y(v[6])); last = null; }
  }
  return flip ? out.map((p) => p.map(([a, b]) => [a, -b]).reverse()) : out;
}

function arc(x0, y0, [rx, ry, turn, large, sweep], x1, y1) {
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry || (x0 === x1 && y0 === y1)) return null;
  const p = (turn * Math.PI) / 180, c = Math.cos(p), s = Math.sin(p), dx = (x0 - x1) / 2, dy = (y0 - y1) / 2, u = c * dx + s * dy,
    w = c * dy - s * dx, over = (u / rx) ** 2 + (w / ry) ** 2;
  if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
  const k = Math.sqrt(
    Math.max(0, ((rx * ry) ** 2 - (rx * w) ** 2 - (ry * u) ** 2) / ((rx * w) ** 2 + (ry * u) ** 2))
  ) * (!!large === !!sweep ? -1 : 1),
    cu = (k * rx * w) / ry, cw = (-k * ry * u) / rx, cx = c * cu - s * cw + (x0 + x1) / 2, cy = s * cu + c * cw + (y0 + y1) / 2;
  const from = Math.atan2((w - cw) / ry, (u - cu) / rx);
  let way = Math.atan2((-w - cw) / ry, (-u - cu) / rx) - from;
  if (sweep && way < 0) way += 2 * Math.PI;
  if (!sweep && way > 0) way -= 2 * Math.PI;
  const f = (t) => {
    const a = from + way * t, X = rx * Math.cos(a), Y = ry * Math.sin(a);
    return [c * X - s * Y + cx, s * X + c * Y + cy];
  };
  f.long = Math.abs(way) * Math.max(rx, ry);
  return f;
}
