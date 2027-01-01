// How hands put on what the robot wears (dressed.js), at a bench and in a bay of the yard, as acts of the crew: what comes out of a can is
// sprayed, foil and stickers are smoothed down, everything else is pressed on in its place.
//   const { wear, smooth } = wearing(dressed, { from, top })
// from: (what is put on) → where it comes from, as more words for the act and what happens then     top: how high the robot is at this point
import { Vector3 } from 'three';
import { colourOf, WRAPS } from './dressed.js';

export function wearing(dressed, { from, top = (p) => p.z }) {
  let shaken = null;

  // Paint out of a can, over all the parts it is meant for. What is there of it grows while they are at it
  function painting(group) {
    const box = dressed.around(group.looks.flatMap((l) => l.items ?? []));
    if (box.isEmpty()) { dressed.put(group.looks); return null; }
    const size = box.getSize(new Vector3()), at = box.getCenter(new Vector3()).setZ(box.max.z), [w, h] = [Math.min(0.3, size.x * 0.8), Math.min(0.24, Math.max(0.06, size.y * 0.8))], progress = ({ k }) => dressed.dry(k);
    dressed.begins(group, { at, out: new Vector3(0, -0.3, 1).normalize(), size: size.toArray(), all: true });
    dressed.paints(group);
    if (WRAPS.has(group.looks[0].use)) return [{ act: 'smoothOver', at, wide: Math.min(0.14, w / 2), seconds: 1.5, sound: 'rub' }, null, { progress }];
    // several colours in a row: the can is shaken the first time only
    const shake = shaken !== dressed.looks;
    shaken = dressed.looks;
    return [{ act: 'paint', at, out: new Vector3(0, 0.35, 1).normalize(), size: [w, h], colour: colourOf(group.looks[0]), away: 0.13, seconds: 1.5, shake }, null, { progress, painted: () => dressed.dry(1) }];
  }

  return {
    wear({ group }) {
      if (group.sort === 'finish') return painting(group);
      const one = dressed.alone(group), done = () => dressed.put(group.looks);
      if (!one) { done(); return null; }
      dressed.begins(group, one);
      // what sits under the robot is pushed in from the side of its owner: there is a table below it
      const dir = one.out.z < -0.3 ? new Vector3(0, -1, -0.15).normalize() : one.out.clone().negate(), [where, then = {}] = from(one);
      return [{ act: 'place', item: 'look', object: one.object, fromTurn: one.turn, at: one.at, turn: one.turn, dir, size: one.size, leave: false, sound: group.sort === 'print' ? 'rub' : 'tap', ...where }, null, { ...then, placed: done }];
    },
    // A sticker is smoothed down: flat hands on a lid, a push against a side
    smooth() {
      const { showing } = dressed;
      if (!showing) return null;
      const { at, out, size } = showing, wide = Math.min(0.06, Math.max(0.02, Math.max(...size) / 3));
      if (out.z > 0.6) return [{ act: 'smoothOver', at: at.clone().setZ(top(at)), wide, seconds: 0.6, sound: 'rub' }];
      return out.y > -0.5 && out.z > -0.3 ? [{ act: 'press', at, dir: out.clone().negate(), wide: Math.min(0.045, wide), seconds: 0.5, sound: 'rub' }] : null;
    },
  };
}
