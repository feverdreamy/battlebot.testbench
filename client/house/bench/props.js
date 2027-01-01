// What its owner has on the bench besides work: a mug and a rag.
import { Vector3 } from 'three';
import { Shapes } from '../../crew/shapes.js';
import { TOP } from './floor.js';

export function makeProps(parent, dress, colour = '#2f7d95') {                     // not the colour of a scarf: one has to see what is in the hand
  const mug = new Shapes().turned(colour, [[0, 0], [0.030, 0], [0.033, 0.003], [0.034, 0.080], [0.0328, 0.083], [0.031, 0.0815], [0.030, 0.008], [0, 0.007]], [0, 0, -0.0415])
    .tube(colour, [[0, 0.0325, 0.022], [0, 0.053, 0.017], [0, 0.056, -0.005], [0, 0.033, -0.020]], 0.0042).ring('#3a2417', [0, 0, 0.022], 0.0125, 0.0125).done('mug');
  const rag = new Shapes().block('cloth', [0, 0, 0], [0.085, 0.060, 0.006], 0.0028).block('cloth', [0.004, 0.003, 0.0055], [0.074, 0.050, 0.005], 0.0024).done('rag');
  mug.position.set(0.80, 0.20, TOP + 0.0415);
  mug.rotation.z = -1.1;
  rag.position.set(-0.40, 0.42, TOP + 0.0035);
  rag.rotation.z = 0.12;
  for (const one of [mug, rag]) parent.add(dress(one));
  return { mug, mugSize: new Vector3(0.068, 0.068, 0.083), rag, ragSize: new Vector3(0.085, 0.06, 0.012) };
}
