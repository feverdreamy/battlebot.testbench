// The house of r3/rooms/LAYOUT.md: sizes, lights, and which wall is which. Metres, z up, zero = floor under the middle of the bench.
// KERF_SCENE=room bakes one room with its piece of shaft, KERF_SCENE=aisle one aisle of the store. The page draws both as often
// as there are rooms and columns.
import { Vector3 } from 'three';
import { BENCH, BOXLIGHT, GATE, PANE, W } from '../../client/house/plan.js';

export const NAME = process.env.KERF_SCENE ?? 'room', AISLE = NAME === 'aisle';
export { BENCH, BOXLIGHT, GATE, PANE, W };
export const ROOM = { x0: W.x0, x1: W.x1, y0: W.y0, y1: W.y1, eaves: W.h, ridge: W.h, ridgeX: 0, wainscot: 1.02 };
export const STORE = { x0: 0.30, x1: 3.80, back: 5.36, depth: 0.34 };
export const OWN = '#c8402b';              // whatever has this colour takes the colour of the owner of the room
export const BOUNCE_WALL = '#cfa28f';      // what the walls throw back in the bake: rooms have different walls and share one light

// no sun in the store: it stands behind the light boxes, under a closed roof
export const SUN = { d: [0.640, 0.215, -0.738], colour: [1.0, 0.80, 0.56], power: AISLE ? 0 : 10.5, size: 0.026 };
// the light boxes and the front window are warm white. The blue sky of the little workshop turned the mat and the paper cold
export const SKY = { low: [1.00, 0.86, 0.72], high: [0.90, 0.86, 0.80], power: 8 };
export const PANE_POWER = 0.30;            // the front window next to the light box: enough to fill, not enough to flatten
export const SPOT = AISLE
  ? { at: [-1.55, 0.75, 2.30], to: [0.10, 4.0, 0.85], colour: [1.0, 0.78, 0.52], power: 34, angle: 50, soft: 0.55, size: 0.05 }
  : { at: [-0.55, 1.75, 2.12], to: [0.95, 4.1, 0.95], colour: [1.0, 0.76, 0.48], power: 16, angle: 44, soft: 0.6, size: 0.05 };

const here = (v, way) => {
  const m = globalThis.STACK.at(-1), p = new Vector3(...v).applyMatrix4(m);
  return (way ? p.sub(new Vector3().applyMatrix4(m)) : p).toArray();
};
export const LAMPS = [], PORTALS = [];
// ghost: only the probes know this lamp. The walls near it are lit by the page, because it moves (the lamp on the lift)
export const lamp = (at, power, colour = [1.0, 0.66, 0.36], r = 0.03, ghost = false) => LAMPS.push({ at: here(at), power, colour, r, ghost });
export const portal = (at, u, v, n, k = 1) => PORTALS.push({ at: here(at), u: here(u, 1), v: here(v, 1), n: here(n, 1), k });

export const GRIDS = AISLE
  ? [{ name: 'aisle', lo: [-2.25, -1.1, 0], hi: [3.03, 4.2, 2.6], n: [26, 22, 13] }]
  : [{ name: 'hall', lo: [W.x0, W.y0, 0], hi: [W.x1 + 1.3, W.y1, W.h], n: [22, 24, 11] }, { name: 'bench', lo: [-1.15, -0.85, 0.60], hi: [1.15, 1.15, 1.70], n: [20, 18, 11] }];
export const roofAt = () => (AISLE ? 2.6 : W.h + 0.03);
