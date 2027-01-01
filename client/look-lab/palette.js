// The colours of the miniature. Few, and each has a job. sRGB.
export const PAINTS = {
  rose: '#cb988a',        // plaster of the walls: warm and quiet, gives every shadow a little red
  bottle: '#2a5249',      // wainscot, trusses, deep shade
  shaft: '#8fb9a6',       // the lift shafts: light, or they would be holes between the rooms
  floorA: '#728e87', floorB: '#5a7375',   // the two greys of the floor
  duck: '#79ad9d',        // machines
  tomato: '#c8402a',      // knobs, guards, what you touch
  yolk: '#e9a92c',        // letters, pegs, small accents
  petrol: '#22586b',      // backs of shelves, second accent
  linen: '#e2ddd0',       // enamel, tins
  ink: '#1a1218',         // the line of the gloves
  birch: '#dcb886', beech: '#c98e5a', cork: '#b27a48', oak: '#8a5a36',
  iron: '#3a3d42', lead: '#6f7478',
};

// What is told apart by the shader. The order is the number in the file.
export const STUFFS = [
  'paint', 'enamel', 'ply', 'wood', 'cork', 'felt', 'steel', 'iron', 'brass', 'plaster', 'canvas', 'paper', 'floor',
  'rubber', 'resin', 'glow'
];
export const stuffIndex = (name) => { const k = STUFFS.indexOf(name); if (k < 0) throw new Error(`no such stuff: ${name}`); return k; };

// How much light each kind throws back on average, next to its colour. Metals throw back less of it as a soft glow.
export const BOUNCE = { steel: 0.6, iron: 0.8, brass: 0.6 };

export const INK = [0.010, 0.006, 0.014];   // linear, as in the gloves
