// Sizes of the house, for the page and for the bake. Metres, z up. Zero = on the floor under the middle of the bench of room 1;
// every room uses its own zero, moved by whole steps. The plan itself is r3/rooms/LAYOUT.md.
export const W = {
  x0: -2.25, x1: 1.75, y0: -1.10, y1: 4.20, h: 2.25,      // inside of a room
  t: 0.12, slab: 0.25,                                     // walls and floors
  step: [5.4, 2.5],                                        // from room to room, sideways and up
  shaft: { x: 2.45, y: 2.55, w: 1.16 },                    // the lift beside every room
};
export const GATE = { y0: 1.99, y1: 3.11, h: 1.40 };
export const BOXLIGHT = { x: -1.19, y: -0.22, w: 1.76, l: 1.66 };   // so far to the left because its light travels to the right
export const PANE = { x: -0.25, z: 1.56, w: 2.60, h: 0.95 };        // the frosted window in the front wall
export const BENCH = { top: 0.62, w: 1.94, d: 1.06, mat: [0.06, -0.05, 1.16, 0.80] };
export const AISLE = { front: 1.30, low: 2.42, high: 2.86, sign: [2.29, 1.52] };

// Pieces of the set that the page shows, moves or fades by themselves. The number in this list is the number in the file.
export const TAGS = [
  'room', 'left', 'right', 'back', 'front', 'ceiling', 'gate', 'lift', 'shaft', 'end', 'plate', 'tools', 'cartons', 'pendant',
  'aisle', 'aisle-left', 'aisle-between', 'aisle-end', 'sign',
];
export const tagNumber = (name) => { const k = TAGS.indexOf(name); if (k < 0) throw new Error(`no such piece of the set: ${name}`); return k; };
