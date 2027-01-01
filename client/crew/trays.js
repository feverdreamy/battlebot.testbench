// The trays that parts lie in: an enamelled rim and a floor of pale felt, the same for every size.
//   group.add(tray({ w, d }))      its middle at the origin, standing on z = 0. Sizes: layout.js
import { Path, Shape } from 'three';
import { TRAY } from './layout.js';
import { Shapes } from './shapes.js';

function rounded(shape, w, d, r) {
  const x = w / 2, y = d / 2;
  shape.moveTo(-x + r, -y); shape.lineTo(x - r, -y); shape.absarc(x - r, -y + r, r, -Math.PI / 2, 0);
  shape.lineTo(x, y - r); shape.absarc(x - r, y - r, r, 0, Math.PI / 2);
  shape.lineTo(-x + r, y); shape.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  shape.lineTo(-x, -y + r); shape.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return shape;
}

// A block of wood with a slot, for a disc that is put together standing on its edge. w: along the disc, d: across
export const cradle = ({ w, d, high = 0.026 }) => new Shapes().plate('ash', rounded(new Shape(), w, d, 0.006), high - 0.002, [0, 0, 0.001], null, 0.001).done('cradle');

export function tray({ w, d }, { rim = 'blue', floor = 'cream' } = {}) {
  const { rim: thick, high } = TRAY, soft = 0.0012, wall = rounded(new Shape(), w - 2 * soft, d - 2 * soft, 0.014);
  const inside = [w - 2 * thick, d - 2 * thick];
  wall.holes.push(rounded(new Path(), inside[0] + 2 * soft, inside[1] + 2 * soft, 0.008));
  return new Shapes()
    .plate(rim, wall, high - 2 * soft, [0, 0, soft], null, soft)
    .plate(floor, rounded(new Shape(), ...inside, 0.008), TRAY.floor - 0.001, [0, 0, 0.0005])
    .done('tray');
}
