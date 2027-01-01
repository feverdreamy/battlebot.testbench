// The stores and the small things that stand about. Each is a Shape on z 0, long side along x.
import { Shape, circle, random, rect, rounded } from './kit.js';

// A twenty foot container, 6.06 × 2.44 × 2.59 m. open: its long side towards −y is up, and it is a shop inside
export function container(open) {
  const s = new Shape(), L = 6.06, B = 2.44, H = 2.59, x = L / 2, y = B / 2;
  for (const p of [-1, 1]) for (const q of [-1, 1]) {
    s.block('paint', [p * (x - .08), q * (y - .07), H / 2], [.16, .14, H - .04], { bevel: .012 });          // a little lower than the steel at its ends
    for (const z of [.06, H - .06]) s.block('mill', [p * (x - .085), q * (y - .08), z], [.18, .17, .12], { bevel: .014 });
  }
  for (const q of [-1, 1]) {
    s.block('paint', [0, q * (y - .05), .08], [L - .3, .09, .15], { bevel: .01 });
    s.block('paint', [0, q * (y - .05), H - .06], [L - .3, .08, .10], { bevel: .01 });
  }
  const fold = (from, to, n) => Array.from(
    { length: n * 4 + 1 },
    (_, k) => {
      const c = Math.floor(k / 4), part = [0, .30, .5, .80][k % 4], deep = [0, 0, 1, 1][k % 4];
      return [from + ((c + part) / n) * (to - from), deep * .036];
    }
  );
  const sheet = (points) => s.skin(
    'paint', [points.map(([a, b]) => [a, b, .15]), points.map(([a, b]) => [a, b, H - .10])],
    { closed: false, caps: false, crease: .3 }
  );
  sheet(fold(x - .16, -x + .16, 18).map(([a, d]) => [a, y - .035 - d]));
  if (!open) sheet(fold(-x + .16, x - .16, 18).map(([a, d]) => [a, -y + .035 + d]));
  sheet(fold(y - .14, -y + .14, 7).map(([a, d]) => [-x + .04 + d, a]));
  // the doors at the end: three pressed fields on each, two bars with their cams and a lever
  s.block('dark', [x - .06, 0, H / 2], [.03, 2.2, H - .26], { bevel: .004 });
  for (const q of [-1, 1]) {
    s.block('paint', [x - .045, q * .555, H / 2], [.04, 1.07, H - .32], { bevel: .012 });
    for (const z of [.52, 1.295, 2.07]) s.block('paint', [x - .02, q * .555, z], [.03, .90, .56], { bevel: .014 });
    for (const k of [.24, .86]) {
      s.rod('steel', [x + .045, q * k, .12], [x + .045, q * k, H - .12], .021, { seg: 14 });
      for (const z of [.20, .91, 1.68, H - .20]) s.block('mill', [x + .03, q * k, z], [.05, .10, .07], { bevel: .008 });
    }
    s.rod('steel', [x + .075, q * .24, 1.12], [x + .075, q * .62, 1.06], .016, { seg: 12 }); s.block('mill', [x + .04, q * .62, 1.06], [.06, .05, .09], { bevel: .008 });
  }
  s.block('paint', [0, 0, H - .03], [L - .1, B - .1, .04], { bevel: .01 });
  s.block('wood', [0, 0, .13], [L - .2, B - .2, .04], { bevel: .004 });
  if (open) shopInside(s, x, y, H);
  return s;
}

function shopInside(s, x, y, H) {
  const rnd = random(21);
  s.block('white', [0, y - .12, H / 2], [2 * x - .3, .02, H - .4], { bevel: .002 });
  s.block('lamp', [0, -.2, H - .10], [4.6, .10, .05], { bevel: .01 });
  for (const z of [.75, 1.35, 1.95]) s.block('mill', [0, y - .55, z], [2 * x - .5, .80, .04], { bevel: .006 });
  for (let k = 0; k <= 4; k++) for (const d of [.18, .92]) s.block(
    'frame', [-2.7 + k * 1.35, y - d, 1.1], [.05, .05, 1.9], { bevel: .005 }
  );
  for (const z of [.17, .77, 1.37, 1.97]) for (let k = 0; k < 13; k++) {
    const a = -2.62 + k * .43 + rnd() * .06, kind = rnd(), h = .16 + rnd() * .30;
    if (kind < .35) s.block(
      ['orange', 'dark', 'yellow', 'mill', 'blue'][Math.floor(rnd() * 5)], [a, y - .55, z + h / 2], [.30, .5, h], { bevel: .02 }
    );
    else if (kind < .7) s.rod(
      ['steel', 'mill', 'rust', 'brass'][Math.floor(rnd() * 4)], [a, y - .8, z + .12], [a, y - .25, z + .12], .09 + rnd() * .07,
      { seg: 14 }
    );
    else s.turn(
      ['dark', 'steel', 'red'][Math.floor(rnd() * 3)],
      [[0, 0], [.13, 0], [.14, .02], [.14, h], [.06, h + .02], [.05, h + .08], [0, h + .08]], { at: [a, y - .55, z], seg: 16 }
    );
  }
  s.skin(
    'paint',
    [
      [[x - .1, -y, H - .02], [-x + .1, -y, H - .02]], [[x - .1, -y - 1.5, H + .32], [-x + .1, -y - 1.5, H + .32]]
    ].map((r) => [...r].reverse()),
    { closed: false, caps: false }
  );
  s.skin(
    'paint', [[[x - .1, -y, H - .05], [-x + .1, -y, H - .05]], [[x - .1, -y - 1.5, H + .29], [-x + .1, -y - 1.5, H + .29]]],
    { closed: false, caps: false }
  );
}

export function barRack() {
  const s = new Shape(), rnd = random(8);
  for (let k = 0; k < 5; k++) {
    const x = -3.6 + k * 1.8;
    s.block('orange', [x, 0, 2.2], [.20, .24, 4.4], { bevel: .015 });
    s.block('orange', [x, 0, .10], [.20, 2.3, .20], { bevel: .02 });
    for (let z = 0; z < 5; z++) for (const q of [-1, 1]) s.block(
      'orange', [x, q * .62, .55 + z * .82], [.11, 1.05, .12], { bevel: .015 }
    );
  }
  for (let z = 0; z < 6; z++) for (const q of [-1, 1]) {
    const kind = Math.floor(rnd() * 4), top = z ? .61 + (z - 1) * .82 : .20;
    for (let k = 0; k < 7; k++) {
      const y = q * (.22 + k * .135), long = 6.4 + rnd() * 2.2, x = (rnd() - .5) * .5, m = [
        'mill', 'steel', 'rust', 'mill'
      ][kind], r = .045;
      if (kind === 0) s.block(m, [x, y, top + .05], [long, .10, .10], { bevel: .008 });
      else if (kind === 1) s.rod(m, [x - long / 2, y, top + r], [x + long / 2, y, top + r], r, { seg: 10 });
      else if (kind === 2) {
        s.block(m, [x, y, top + .01], [long, .11, .018], { bevel: .003 });
        s.block(m, [x, y - .048, top + .055], [long, .015, .11], { bevel: .003 });
      } else s.rod(m, [x - long / 2, y, top + .06], [x + long / 2, y, top + .06], .062, { seg: 12 });
    }
  }
  return s;
}

export function cone() {
  const s = new Shape();
  s.slab('dark', rounded(rect(.40, .40), .05), .04, { bevel: .01 });
  s.turn('orange', [[.145, .04], [.098, .30]], { seg: 20 });
  s.turn('white', [[.098, .30], [.068, .47]], { seg: 20 });
  s.turn('orange', [[.068, .47], [.026, .72], [.0, .73]], { seg: 20 });
  return s;
}

export function ladder(high = 12.4) {
  const s = new Shape();
  for (const x of [-.22, .22]) s.rod('yellow', [x, 0, 0], [x, 0, high], .022, { seg: 6, bevel: 0 });
  for (let z = .3; z < high; z += .30) s.rod('yellow', [-.22, 0, z], [.22, 0, z], .014, { seg: 5, bevel: 0 });
  for (let z = 2.6; z < high; z += .9) s.pipe(
    'yellow', circle(.36, 10, [0, 0], -.2, Math.PI + .2).map(([x, y]) => [x, y * 1.7, z]), .012, { seg: 5, ends: false }
  );
  return s;
}
