// Show lasers: a brass tube in a clamp that can be set to any angle. The beam: ../laser.js
const { max, min } = Math;

function module(k, s, shape, more = {}) {
  const long = s.size, r = long * 0.17, [colour] = s.colours, down = max(-60, min(60, Number(s.takes.aim) || 0)),
    aimed = Math.abs(k.way.up?.[2] ?? 0) > 0.7;
  k.lathe([[0, 0], [r * 1.5, 0], [r * 1.5, 1.4], [0, 1.4]], ['anodised', '#1c1d22']);
  const body = () => {
    k.lathe(
      [
        [0, -long * 0.42], [r * 0.9, -long * 0.42], [r, -long * 0.36], [r, long * 0.3], [r * 1.12, long * 0.32],
        [r * 1.12, long * 0.5], [r * 0.5, long * 0.5], [r * 0.4, long * 0.45], [0, long * 0.45]
      ],
      'brass'
    );
    k.rod(r * 0.42, long * 0.452, long * 0.47, k.lit(colour));
    for (let i = 0; i < 6; i++) k.tube(r * 1.03, r * 0.98, long * (0.0 + i * 0.035), long * (0.017 + i * 0.035), 'black');
    k.lamp({ at: [0, 0, long * 0.52], colour, power: 0.14, size: r * 1.2, spread: 60 });
    k.laser({ shape, colour, ...more }, { at: [0, 0, long * 0.5], out: [0, 0, 1], up: [0, 1, 0] });
  };
  if (aimed) {
    k.block([-r * 0.35, -r * 0.8, 1.4], [r * 0.35, r * 0.8, r * 1.5], ['anodised', '#1c1d22']);
    k.facing({ z: 'front', y: 'up', at: [0, 0, r * 2.1] }, () => k.turned('x', down, body));
  } else k.facing({ z: 'off', y: 'up', at: [0, 0, long * 0.42] }, () => k.turned('x', down, body));
}
export const lasers = {
  'laser-dot': (k, s) => module(k, s, 'dot'), 'laser-line': (k, s) => module(
    k, s, 'line', { spread: s.takes.spread ?? 60 }
  ), 'laser-cross': (k, s) => module(
    k, s, 'cross', { spread: s.takes.spread ?? 30 }
  ),
  'laser-ring': (k, s) => module(k, s, 'ring', { spread: s.takes.spread ?? 40 }), 'laser-stars': (k, s) => module(
    k, s, 'stars', { spread: max(10, s.takes.spread), dots: s.takes.dots }
  ),
};
