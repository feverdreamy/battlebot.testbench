// What people wear in a workshop, cut to fit whatever body is underneath. port/body.js calls these like its own hats and
// scarves: p measures the body and takes the pieces, h is the top of the head { p, r, n, x, z }, c the colour, f the finish.
// Units are those of a body (about 14 tall), y up, z where it looks.
const INK = '#24222b', STEEL = '#c3c8d0', BRASS = '#d9a441';
const lighter = (hex, k) => '#' + [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k).toString(16).padStart(2, '0'); }).join('');
const darker = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');

// the outline of the body at another height than the neck
function ringAt(p, y, gap) {
  const was = p.neckY;
  p.neckY = y;
  const ring = p.neckRing(gap);
  p.neckY = was;
  return ring;
}
const frontAt = (p, x, y) => p.hit([x, y, 30], [0, 0, -1]);
const eyeLine = (p) => (p.eyesAt.length ? p.eyesAt.reduce((s, e) => s + e.p[1], 0) / p.eyesAt.length : p.face.e[1]);

export const WORKWEAR = {
  hardhat(p, h, c, f) {
    const r = h.r * 1.02, finish = f || 'glazed', pale = lighter(c, 0.25);
    const rib = (x) => ({ form: 'tube', path: Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - 0.5) * 2.5; return [x * r, Math.cos(a) * r * 0.86 - r * 0.24, Math.sin(a) * r * 0.98]; }), r: r * 0.075, color: pale, finish });
    p.on(h, [
      { form: 'lathe', profile: [[0, -r * 0.4], [r * 1.24, -r * 0.42], [r * 1.27, -r * 0.33], [r * 1.05, -r * 0.24], [r * 1.0, r * 0.08], [r * 0.8, r * 0.42], [r * 0.44, r * 0.62], [0, r * 0.68]], color: c, finish },
      { form: 'loft', at: [0, -r * 0.36, 0], from: [0, 0, r * 0.9], to: [0, -0.2, r * 1.62], sections: [{ y: 0, w: r * 1.6, d: 0.34 }, { y: r * 0.4, w: r * 1.36, d: 0.3 }, { y: r * 0.72, w: r * 0.7, d: 0.24 }], round: 0.12, color: c, finish },
      rib(0), rib(0.42), rib(-0.42),
    ]);
  },

  weldmask(p, h, c, f) {
    const y = eyeLine(p), deep = frontAt(p, 0, y)?.p[2] ?? 5, big = Math.max(...p.eyesAt.map((e) => e.s), 1), finish = f || 'glazed';
    const wide = Math.max(...p.eyesAt.map((e) => Math.abs(e.p[0]) + e.s), 2.4) + 1.3, low = Math.min(...[(p.face.m?.[1] ?? 1.6) * 0.5 + 1.5].map((v) => (p.face.m?.[0] ?? y - 3) - v)), high = y + big + 1.5;
    const side = Math.max(p.wide(y, h.p[2]), wide - 0.3), middle = (high + low) / 2, tall = high - low, front = deep + big * 0.9 + 1.4, back = deep - 2.6;
    // the band stays on the head, the shield turns on its two knobs
    p.on(h, [{ form: 'ring', at: [0, -h.r * 0.42, 0], r: h.r * 0.99, thick: 0.3, color: INK }]);
    const turn = p.joint([0, y + 0.7, h.p[2]], [0, y + 0.7, front], 'visor', { rigid: 1 });
    const shell = (grow, z0, z1, extra) => ({ form: 'box', at: [0, middle, (z0 + z1) / 2], size: [(wide + grow) * 2, tall + grow * 2, z1 - z0], round: 1.5, ...extra });
    p.add([
      { form: 'group', forms: [shell(0.42, back, front, { color: c, finish }), shell(0, back - 2, front - 0.45, { op: 'carve', color: INK })] },
      { form: 'box', at: [0, y + 0.1, front - 0.05], size: [wide * 1.42, 2.5, 0.5], round: 0.28, color: darker(c, 0.45), finish },
      { form: 'box', at: [0, y + 0.1, front + 0.16], size: [wide * 1.2, 1.7, 0.3], round: 0.12, color: '#0f4a35', finish: 'glazed' },
      { form: 'extrude', points: [[-0.5, 0], [0.12, 1.3], [0.1, 0.3], [0.6, 0.3], [-0.1, -1.2], [0, -0.1], [-0.5, 0]], depth: 0.16, at: [wide * 0.52, middle - tall * 0.27, front - 0.02], color: 'C' },
    ], 'wear', turn);
    for (const s of [-1, 1]) {
      p.add([{ form: 'box', at: [s * (side + 0.12), y + 0.7, (h.p[2] + back) / 2 + 0.4], size: [0.36, 1.5, Math.max(1.2, back - h.p[2] + 2.2)], round: 0.16, color: c, finish }], 'wear', turn);
      p.add([{ form: 'cylinder', at: [s * (side + 0.42), y + 0.7, h.p[2]], turn: [0, 0, -s * 90], r: 0.78, h: 0.6, round: 0.2, color: INK }], 'wear');
    }
  },

  headlamp(p, h, c) {
    const R = h.r * 0.99, y = h.p[1] - h.r * 0.46, k = frontAt(p, 0, y) ?? { p: [0, y, h.p[2] + R], n: [0, 0.3, 1] };
    p.on(h, [{ form: 'ring', at: [0, -h.r * 0.46, 0], r: R, thick: 0.44, color: c }]);
    p.at2(k.p, k.n, [
      { form: 'box', at: [0, 0, 0.45], size: [2.5, 1.7, 1], round: 0.4, color: INK },
      { form: 'cylinder', at: [0, 0, 1.15], turn: [90, 0, 0], r: 0.86, r2: 1, h: 0.7, round: 0.14, color: STEEL, finish: 'silver' },
      { form: 'ball', at: [0, 0, 1.55], size: [1.5, 1.5, 0.55], color: '#fff4cf', finish: 'glow' },
    ]);
  },

  eardefenders(p, h, c, f) {
    const y = p.face.e[1] - 0.1, z = h.p[2], x = p.wide(y, z), top = h.p[1], finish = f || 'glazed';
    const band = (out, r, color) => ({ form: 'tube', path: Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI; return [Math.cos(a) * (x + 0.8), y + 0.6 + Math.sin(a) * (top - y + 0.2 + out), z]; }), r, color });
    p.add([band(0.25, 0.34, STEEL), { ...band(0.42, 0.52, INK), path: band(0.42, 0.52, INK).path.slice(4, 11) }], 'wear');
    for (const s of [-1, 1]) {
      p.add([
        { form: 'cylinder', at: [s * (x - 0.05), y, z], turn: [0, 0, -s * 90], r: 2.05, h: 0.9, round: 0.42, color: INK, stretch: [1, 1, 1] },
        { form: 'ball', at: [s * (x + 0.85), y, z], size: [2.3, 4.3, 3.5], color: c, finish },
        { form: 'cylinder', at: [s * (x + 1.9), y, z], turn: [0, 0, -s * 90], r: 0.7, h: 0.3, round: 0.1, color: INK },
      ], 'wear');
    }
  },

  pencil(p, h, c) {
    const y = p.face.e[1] + 1.35, z = h.p[2] + 0.4, x = p.wide(y, z) + 0.12, lean = 0.34;
    const along = (t) => [x + 0.1 * (t > 0 ? 1 : 0.4) , y + 0.3 + t * lean * 0.55, z + t];
    p.add([
      { form: 'tube', path: [along(-2.1), along(1.9)], r: 0.3, color: c },
      { form: 'tube', path: [along(-2.45), along(-2.1)], r: 0.31, color: STEEL, finish: 'silver' },
      { form: 'tube', path: [along(-2.9), along(-2.5)], r: 0.29, color: '#f08ea0' },
      { form: 'cone', from: along(1.9), to: along(2.75), r: 0.3, r2: 0.1, color: '#ecc896' },
      { form: 'ball', at: along(2.78), size: [0.2, 0.2, 0.34], color: INK },
    ], 'wear');
  },

  // a shell a little proud of the front half of the body, with the corners of the bib cut away
  apron(p, h, c) {
    const top = p.neckY - 0.5, low = Math.max(-5.5, top - 9.2),       // the hem stays over the legs, or they come through it
       waist = top - (top - low) * 0.42, n = 7;
    const rows = Array.from({ length: n }, (_, i) => low + ((top - low) * i) / (n - 1)).map((y) => {
      return { y, w: p.wide(y, 0) * 2 + 0.9, d: (frontAt(p, 0, y)?.p[2] ?? 4) * 2 + 0.9 };      // only the front counts: the back is cut off, tail and all
    });
    const bib = Math.min(3.1, rows.at(-1).w * 0.34), widest = Math.max(...rows.map((r) => r.w));
    const cut = (x, y, z, w, t, d) => ({ form: 'box', op: 'carve', at: [x, y, z], size: [w, t, d], round: 0.25 });
    p.add([{ form: 'group', forms: [
      { form: 'loft', at: [0, 0, 0], sections: rows, round: 0.1, color: c },
      cut(0, (top + low) / 2, -10 + 0.3, 40, 40, 20),
      ...[-1, 1].map((s) => cut(s * (bib + 10), waist + 10.1, 0, 20, 20, 40)),
    ] }], 'cloth');
    // pocket with a rule in it, stitches, the strap round the neck and the string round the back
    const y = low + (top - low) * 0.38, k = frontAt(p, 0, y), s = Math.min(1, (top - low) / 5);          // a small apron has a small pocket
    if (k) p.at2(k.p, k.n, [
      { form: 'box', at: [0, 0, 0.4], size: [Math.min(4.6, widest * 0.42), 2.3 * s, 0.5], round: 0.2 * s, color: darker(c, 0.16) },
      { form: 'box', at: [0, 1.12 * s, 0.44], size: [Math.min(4.7, widest * 0.43), 0.3 * s, 0.62], round: 0.1 * s, color: lighter(c, 0.3) },
      { form: 'box', at: [-0.9 * s, 1.6 * s, 0.46], size: [0.62 * s, 1.9 * s, 0.18], round: 0.06, color: '#e8c33a' },
      { form: 'box', at: [0.7 * s, 1.4 * s, 0.46], size: [0.4 * s, 1.6 * s, 0.3], round: 0.12 * s, color: '#c23b34' },
    ], 'cloth');
    p.add({ form: 'tube', path: ringAt(p, top + 0.1, 0.3).path(30, 0.16), r: 0.28, closed: true, color: lighter(c, 0.3) }, 'cloth');
    const tie = ringAt(p, waist, 0.12);
    p.add({ form: 'tube', path: tie.path(26, 0.14).filter((q) => q[2] < tie.z + 1.5), r: 0.24, color: lighter(c, 0.3) }, 'cloth');
  },

  toolbelt(p, h, c) {
    const y = Math.max(-4.6, p.neckY - 5.4), ring = ringAt(p, y, 0.2);
    p.add({ form: 'tube', path: ring.path(28, 0.16), r: 0.5, closed: true, color: c }, 'cloth');
    const buckle = frontAt(p, 0, y);
    if (buckle) p.at2(buckle.p, buckle.n, [{ form: 'box', at: [0, 0, 0.62], size: [1.7, 1.35, 0.3], round: 0.2, color: BRASS, finish: 'gold' }, { form: 'box', at: [0, 0, 0.74], size: [0.9, 0.62, 0.3], round: 0.1, color: darker(c, 0.3) }], 'wear');
    const handles = [['#d8352c', '#f1b51c'], ['#2f7fd0', '#e9e4d8']];
    [-1, 1].forEach((s, i) => {
      const a = s * 0.98, q = p.hit([Math.sin(a) * 30, y - 0.5, ring.z + Math.cos(a) * 30], [-Math.sin(a), 0, -Math.cos(a)]);
      if (!q) return;
      p.at2(q.p, [Math.sin(a), 0, Math.cos(a)], [
        { form: 'box', at: [0, -0.7, 0.75], size: [2.7, 2.7, 1.5], round: 0.45, color: darker(c, 0.12) },
        { form: 'box', at: [0, 0.35, 1.42], size: [2.8, 1.1, 0.34], round: 0.16, color: c },
        { form: 'ball', at: [0, 0, 1.62], r: 0.2, color: BRASS, finish: 'gold' },
        { form: 'cylinder', at: [-0.65, 1.5, 0.75], turn: [0, 0, 8], r: 0.42, r2: 0.34, h: 1.9, round: 0.2, color: handles[i][0], finish: 'glazed' },
        { form: 'cylinder', at: [0.6, 1.3, 0.75], turn: [0, 0, -10], r: 0.36, r2: 0.3, h: 1.6, round: 0.2, color: handles[i][1], finish: 'glazed' },
      ], 'cloth');
    });
  },
};
export const WORK = Object.keys(WORKWEAR);
