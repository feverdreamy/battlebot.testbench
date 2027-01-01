// One of every surface that can be on a machine. The programs for them are made with those of the hall (yard.js), beside the picture: the first part that
// came into a bay stopped the page for seconds, as the card had to be asked for them in the middle of a drawing. They stay for as long as the yard does.
import { BoxGeometry, InstancedMesh, Matrix4, Mesh } from 'three';
import { geometryOf, skinOf } from '../look/skin.js';
import { clearMaterial, lookIndex, solidMaterial } from '../look/surface.js';
import { Cable } from '../look/wires.js';
import { forWarmUp } from '../parts/worn.js';

export function oneOfEach() {
  const group = forWarmUp(), shape = geometryOf(skinOf(new BoxGeometry(4, 4, 4), { look: lookIndex('steel-stainless'), colour: [255, 255, 255], paint: 0 }));
  for (const make of [() => solidMaterial(null), () => solidMaterial(null, { quality: 'low' }), () => clearMaterial(null)]) {
    const many = new InstancedMesh(shape, make(), 1); many.setMatrixAt(0, new Matrix4());
    group.add(new Mesh(shape, make()), many);
  }
  group.add(new Cable({ od: 8, length: 1 }).mesh); group.name = 'one of each';
  return group;
}
