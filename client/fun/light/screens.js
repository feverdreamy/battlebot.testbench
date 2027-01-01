// Fields of lamps and the cases they sit in. What stands on them: ../screen.js
const { max, min, round } = Math;

function matrix(k, s, { cols, rows, first, round: r = 0.8 }) {
  const w = s.size, pitch = w / (cols + 1.5), h = (rows + 1.5) * pitch, deep = max(4, min(9, h * 0.25));
  k.prism(
    [[[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]]], 0, deep, ['plastic', '#131419'],
    { bevel: 0.35 }
  );
  k.move(0, 0, deep + 0.03, () => k.screen({ w: cols * pitch, h: rows * pitch, cols, rows }, first));
  if (k.near)
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        k.on(
          { at: [x * (w / 2 - pitch * 0.4), y * (h / 2 - pitch * 0.4), deep] }, () => k.rod(min(1, pitch * 0.3), 0, 0.3, 'steel')
        );
  for (let i = 0; i < 3; i++)
    k.lamp({ at: [((i - 1) * w) / 3, 0, deep + 2], colour: s.colours[0], power: 0.32, size: h * 0.5, spread: 140 });
}

export const screens = {
  'led-matrix': (k, s) => matrix(
    k, s, { cols: min(64, max(8, round(s.takes.cols))), rows: min(16, max(7, round(s.takes.rows))), first: s.text }
  ),
  'mouth-matrix': (k, s) => matrix(k, s, { cols: 24, rows: 9, first: s.text || 'grin', round: 4 }),
  'small-tv'(k, s) {
    const w = s.size, h = w * 0.8, d = w * 0.62, [, shell] = s.colours, wood = { stuff: 'gloss', colour: shell }, set = () => {
      k.block([-w / 2, 0, -d / 2], [w / 2, h, d / 2], wood, { bevel: w * 0.05 });
      k.on({ at: [-w * 0.09, h * 0.52, d / 2], out: [0, 0, 1] }, () => {
        const sw = w * 0.62, sh = h * 0.7;
        k.prism(
          [
            [[-sw / 2, -sh / 2, sh * 0.18], [sw / 2, -sh / 2, sh * 0.18], [sw / 2, sh / 2, sh * 0.18], [-sw / 2, sh / 2, sh * 0.18]]
          ],
          0, 1.6, ['plastic', '#1a1b1f'], { bevel: 0.6 }
        );
        k.move(0, 0, 1.63, () => k.screen({ w: sw * 0.84, h: sh * 0.84, cols: 28, rows: 22 }, s.text || 'eyes'));
        k.lamp({ at: [0, 0, 5], colour: s.colours[0], power: 0.8, size: sh * 0.6, spread: 130 });
      });
      for (const [y, r] of [[0.68, 0.055], [0.46, 0.055]]) k.on({ at: [w * 0.36, h * y, d / 2], out: [0, 0, 1] }, () => {
        k.lathe([[0, 0], [w * r, 0], [w * r, 3], [w * r * 0.8, 4], [0, 4]], 'chrome');
        k.block([-0.6, 0, 4], [0.6, w * r, 4.6], 'black', { bevel: 0.1 });
      });
      for (let i = 0; i < 5; i++)
        k.on(
          { at: [w * 0.36, h * (0.14 + i * 0.045), d / 2 + 0.05], out: [0, 0, 1] },
          () => k.block([-w * 0.07, -0.5, 0], [w * 0.07, 0.5, 0.2], 'black', { bevel: 0 })
        );
      const { aerial, legs } = s.takes;
      if (legs)
        for (const x of [-1, 1])
          for (const z of [-1, 1])
            k.pipe(
              [[x * w * 0.36, 0.5, z * d * 0.32], [x * w * 0.46, -w * 0.2, z * d * 0.46]], w * 0.022, 'brass',
              { sides: 8, ends: 'round', size: (t) => 1.2 - 0.5 * t }
            );
      if (aerial === 'loop')
        k.joint('rod', {
          at: [0, h, 0], axis: [0, 1, 0], kind: 'spring', stiff: 500, damp: 3, most: 14
        }, () => k.pipe(Array.from({ length: 33 }, (_, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / 32;
        return [w * 0.2 * Math.cos(a), h + w * 0.23 + w * 0.2 * Math.sin(a), 0];
      }), 0.9, 'chrome', { sides: 7, smooth: false }));
      if (aerial === 'rabbit') for (const side of [-1, 1])
        k.joint(
          'rod', { at: [side * w * 0.05, h, 0], axis: [side * 0.6, 1, 0], kind: 'spring', stiff: 700, damp: 3, most: 14 },
          () => k.pipe([[side * w * 0.05, h, 0], [side * w * 0.42, h * 1.62, -d * 0.1]], 0.8, 'chrome', { sides: 6, ends: 'round' })
        );
      k.lathe([[0, 0], [1, 0], [1, 1], [0, 1]], 'black');
    };
    k.facing(
      Math.abs(k.way.up?.[2] ?? 0) > 0.7 ? { z: 'front', y: 'up', at: [0, 0, s.takes.legs ? w * 0.2 : 0] }
        : { z: 'off', y: 'up' }, set
    );
  },
};
