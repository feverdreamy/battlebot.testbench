// Where things are in the hall, how long the way between them takes, and which machine makes what.
// Places are names. Whoever builds the hall says where they stand; what is here is only a sensible floor plan for one bench.

// Shelves of the store, by the kind of a component. The same rows as SECTIONS in core/catalog/shop.js (test/stage.mjs compares them).
const SECTION_OF = {
  motor: 'motors', gearmotor: 'drive', gearhead: 'drive', servo: 'drive', esc: 'controllers', battery: 'batteries',
  receiver: 'radio', bec: 'radio', switch: 'radio', fuse: 'radio', pdb: 'radio', light: 'radio',
  wire: 'wire', end: 'wire', wheel: 'wheels', shaft: 'shafts', bearing: 'shafts', hub: 'shafts', collar: 'shafts',
  pulley: 'transmission', belt: 'transmission', sprocket: 'transmission', chain: 'transmission', gear: 'transmission', clutch: 'transmission', brake: 'transmission',
  ram: 'gas', tank: 'gas', regulator: 'gas', valve: 'gas', spring: 'springs', mount: 'mounts', bolt: 'mounts', extra: 'extras', material: 'materials',
};

export const sectionOf = (kind) => SECTION_OF[kind] ?? 'extras';
export const KINDS = SECTION_OF;

// Metres on the floor, seen from the middle of the bench: x along the bench, y towards the store.
// Everything within reach of somebody at the bench is in REACH and needs no steps.
const FLOOR = {
  bench: [0, 0],
  'shelf:materials': [-3.6, 5.4], 'shelf:motors': [-2.4, 6.2], 'shelf:drive': [-1.6, 6.2], 'shelf:controllers': [-0.8, 6.2], 'shelf:batteries': [0, 6.4],
  'shelf:radio': [0.8, 6.2], 'shelf:wire': [1.5, 6.2], 'shelf:wheels': [2.4, 6.0], 'shelf:shafts': [-1.9, 4.9], 'shelf:transmission': [-1.0, 4.9],
  'shelf:gas': [1.0, 4.9], 'shelf:springs': [1.7, 4.9], 'shelf:mounts': [2.4, 4.9], 'shelf:extras': [3.0, 5.4],
  rack: [-4.4, 3.4], waterjet: [-4.6, 2.2], mill: [-4.6, 1.0], lathe: [-4.6, -0.2], saw: [-4.4, -1.3], brake: [-4.4, -2.3], drillpress: [-3.4, -2.8],
  grinder: [-2.4, -3.0], welder: [-1.2, -3.2], furnace: [0, -3.4], winder: [1.2, -3.2], printer: [2.4, -3.0], plotter: [3.2, -2.6], booth: [3.9, -1.8],
  bin: [1.6, -0.6], pen: [4.6, 1.2], box: [5.6, 3.2], door: [4.6, -4.2],
};

export const REACH = new Set(['bench', 'robot', 'tray', 'crate', 'jig', 'reels', 'bolts', 'drawing', 'laptop', 'vice']);

const STEPS = 1.5;      // metres in a second, at a walk
const START = 0.25;     // to turn round and set off

// The hall as the plan needs it. `given`: { name: [x, y] } or { name: { at: [x, y, …] } }, in metres, for whatever stands somewhere else.
export class Places {
  // catalogue: { id: { kind, name } }, what GET /catalogue has as `components`: names and shelves of what is bought
  constructor(given = {}, catalogue = {}) {
    this.at = { ...FLOOR };
    this.catalogue = catalogue;
    for (const [name, spot] of Object.entries(given)) this.at[name] = (Array.isArray(spot) ? spot : spot.at).slice(0, 2);
  }

  shelfOf(id) { return `shelf:${this.catalogue[id] ? sectionOf(this.catalogue[id].kind) : /^(al|ti|ar|steel|s7|uhmw|pc|tpu|cfrp)/.test(id) ? 'materials' : 'extras'}`; }
  nameOf(id) { return this.catalogue[id]?.name ?? id; }

  known(name) { return REACH.has(name) || !!this.at[name]; }

  spot(name) { return this.at[REACH.has(name) ? 'bench' : name] ?? this.at.bench; }

  metres(from, to) {
    const a = this.spot(from), b = this.spot(to);
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }

  // Seconds at a walk. 0 for whatever is within reach already
  walk(from, to) {
    const way = this.metres(from, to);
    return way < 0.05 ? 0 : START + way / STEPS;
  }

  // The order in which somebody would call at these places on one round from the bench: always the nearest one next
  round(names, from = 'bench') {
    const left = [...names], out = [];
    let here = from;
    while (left.length) {
      let best = 0;
      left.forEach((name, i) => { if (this.metres(here, name) < this.metres(here, left[best])) best = i; });
      here = left.splice(best, 1)[0];
      out.push(here);
    }
    return out;
  }
}

// ---- machines

// What one sees while a machine makes something, and how long that is worth looking at: seconds for the first piece and for every other one.
// A machine works by itself: whoever loaded it goes and does something else, and comes back for the pieces.
export const MACHINES = {
  waterjet: { name: 'the water jet', first: 4.5, more: 0.7, most: 9, motion: 'outline', see: 'the jet follows the outline of the piece, spray under the plate; what is cut out drops half a millimetre and lies free' },
  mill: { name: 'the mill', first: 6, more: 1.1, most: 12, motion: 'layers down', see: 'the block is taken down layer by layer from the top, chips fly off to one side, the piece appears out of the block' },
  printer: { name: 'the printer', first: 8, more: 1.2, most: 16, motion: 'layers up', see: 'the piece grows from the plate, layer by layer, the head runs to and fro over it' },
  lathe: { name: 'the lathe', first: 4, more: 0.8, most: 9, motion: 'turning', see: 'the bar turns, the tool goes along it, a long curl comes off; at the end it is parted off and drops into the hand' },
  winder: { name: 'the winding machine', first: 5, more: 1, most: 10, motion: 'coiling', see: 'wire runs off the reel and lies down turn beside turn' },
  welder: { name: 'the welding table', first: 4, more: 1, most: 9, motion: 'seam', see: 'cells or tubes in a jig, a blue-white point goes from seam to seam' },
  plotter: { name: 'the vinyl cutter', first: 2, more: 0.4, most: 4, motion: 'outline', see: 'the knife runs round the outline, the rest of the film is peeled away' },
};

const MADE_ON = {
  motor: 'winder', spring: 'winder', battery: 'welder', tank: 'welder', ram: 'lathe', shaft: 'lathe', axle: 'lathe', hub: 'lathe', collar: 'lathe', bush: 'lathe', bearing: 'lathe',
  gear: 'mill', pulley: 'mill', sprocket: 'mill',
};
// Comes off a reel: nobody mills it, whatever the code of the part says
const PLASTIC_WIRE = new Set(['tpu', 'pla', 'petg', 'abs', 'nylon', 'nylon-cf']);

// made: { process: 'cut'|'mill'|'print'|'hand'|'sticker'|'component', make, material, thickness, round, … }, see server/onbench.js.
// Without it (an older server) the material and the shape of the piece have to do.
export function machineFor(made, item = null) {
  if (made?.make) return MADE_ON[made.make] ?? 'mill';
  const material = made?.material ?? item?.material;
  if (material === 'vinyl' || made?.process === 'sticker') return 'plotter';
  if (made?.process === 'print' || (made?.process !== 'cut' && PLASTIC_WIRE.has(material))) return 'printer';
  if (made?.process === 'mill') return made.round ? 'lathe' : 'mill';
  if (made?.process === 'cut' || made?.process === 'hand') return 'waterjet';
  return item && Math.min(...item.size) > 14 ? 'mill' : 'waterjet';
}

export const runTime = (machine, pieces) => {
  const m = MACHINES[machine] ?? MACHINES.mill;
  return Math.min(m.most, m.first + m.more * (pieces - 1));
};

// Where a step of craft is done (the `do` of server/handwork.js)
const TOOL_AT = {
  saw: 'saw', drill: 'drillpress', mill: 'mill', cut: 'waterjet', turn: 'lathe', bend: 'brake', roll: 'brake', press: 'brake', grind: 'grinder', heat: 'furnace', paint: 'booth',
  file: 'vice', engrave: 'vice', join: 'welder', code: 'mill',
};
export const toolPlace = (step) => (step?.do === 'join' && step.how === 'glue' ? 'vice' : TOOL_AT[step?.do] ?? 'vice');
