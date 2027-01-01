// The shelf: which function models which thing. One file or many for each of the three jobs; each folder has an index of its own,
// so that
// three people can fill them side by side.
//
//   draw(k, s)      k: a FunKit (maker.js). s: what is wanted:
//     size, foot: [w, h], wide, long     mm. long only for what runs along a line: draw it from x = 0 to s.long, y across, z off the surface
//     colours, takes, text               as said, or the usual ones from core/fun/list
//     way                                directions of the robot in this frame, see maker.js. twin: the second of a pair
//     flex                               for what lies along the surface: draw it flat, it is bent afterwards
//     rnd()                              the same accidents every time
import { blend } from './maker.js';
import { creature } from './creature/index.js';
import { graphics } from './graphics/index.js';
import { light } from './light/index.js';

export const SHELF = { ...light, ...creature, ...graphics };
export const isMade = (id) => id in SHELF;

export function model(k, s) { return (SHELF[s.use] ?? tag)(k, s); }

// Nobody has modelled it yet: a kraft paper tag on a stick with its name, as large as the thing will be. Honest, and it shows where
// it goes
function tag(k, s) {
  const paper = { stuff: 'card', colour: '#c9a56b' }, ink = { stuff: 'ink', colour: '#3a2a16' }, name = s.name.toUpperCase();
  if (s.lies === 'path') {
    for (let x = 0; x < s.long; x += 24)
      k.prism(
        [
          [
            [x + 1, -s.wide / 2], [Math.min(x + 22, s.long), -s.wide / 2], [Math.min(x + 22, s.long), s.wide / 2],
            [x + 1, s.wide / 2]
          ]
        ],
        0, 0.8, { ...paper, colour: blend('#c9a56b', '#8a6a3a', (x / 24) % 2) }, { bevel: 0 }
      );
    return;
  }
  const w = Math.max(18, s.foot[0]), h = Math.max(9, Math.min(s.foot[1], w * 0.6));
  if (s.lies === 'bend') {
    k.sheet([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], paper, { thick: 1 });
    return;
  }
  k.facing({ x: k.way.up && Math.abs(k.way.up[2]) > 0.7 ? '-right' : 'x', y: k.way.up && Math.abs(k.way.up[2]) > 0.7 ? 'back' : 'up' }, () => {
    k.prism([[[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]], 0, 1.2, paper, { bevel: 0.2 });
    k.move(0, 0, 1.22, () => k.text(name, ink, { size: Math.min(h * 0.3, 9), fit: w * 0.86, bold: true }));
  });
}
