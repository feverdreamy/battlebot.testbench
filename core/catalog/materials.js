// Stock an agent can cut, mill and print, with handbook numbers.
//
// density g/cm3 · yield, uts, modulus MPa · hardness on one Brinell-like scale · cut J/mm3 removed by an impact ·
// tough J/cm3 absorbed before the part gives up (roughly the area under the stress-strain curve) · contact ms ·
// price $/kg as stock · bend: tightest inside radius for a cold bend, in thicknesses (null = it cracks) ·
// kic MPa m^0.5: how well a hard edge of it stops a crack · tear kJ/m2, flow N/mm2: what gives way by tearing (core/edge.js) ·
// hrc: as sold, and the range heat treatment can reach · stock: false = only found inside components

const metal = ['cut', 'mill'];

const rows = {
  // ---- steels ------------------------------------------------------------------
  ar500: {
    name: 'AR500 wear plate', family: 'steel', density: 7.85, yield: 1250, uts: 1600, modulus: 206000,
    hardness: 500, kic: 90, cut: 3.6, tough: 130, brittle: 0.12, bounce: 0.35, contact: 0.8, grip: 0.42, price: 7,
    process: metal, minWall: 2, sparks: true, look: 'steel-scale', bend: 4, hrc: 50, heat: [20, 51],
    say: 'The hard plate most armour and bar weapons are cut from: teeth skid off it and it is cheap, but 3 mm of it already weighs 2.4 g per square cm.',
  },
  s7: {
    name: 'S7 shock steel, 54 HRC', family: 'steel', density: 7.83, yield: 1550, uts: 1950, modulus: 207000,
    hardness: 545, kic: 60, cut: 4.6, tough: 150, brittle: 0.15, bounce: 0.35, contact: 0.8, grip: 0.4, price: 28,
    process: metal, minWall: 2, sparks: true, look: 'steel-ground', bend: null, hrc: 54, heat: [40, 58],
    say: 'Made for chisels and hammers. The best tooth and tool material for hard hits: it stays sharp and bends a little before it chips.',
  },
  d2: {
    name: 'D2 tool steel, 60 HRC', family: 'steel', density: 7.7, yield: 1900, uts: 2150, modulus: 210000,
    hardness: 654, kic: 22, cut: 5, tough: 28, brittle: 0.7, bounce: 0.35, contact: 0.7, grip: 0.4, price: 20,
    process: metal, minWall: 2, sparks: true, look: 'steel-ground', bend: null, hrc: 60, heat: [50, 62],
    say: 'Harder than any armour, so it bites everything, but a corner chips off on a bad hit. Keep it short, thick and backed up.',
  },
  maraging: {
    name: 'Maraging C300', family: 'steel', density: 8.0, yield: 1950, uts: 2030, modulus: 190000,
    hardness: 530, kic: 90, cut: 4.6, tough: 135, brittle: 0.08, bounce: 0.36, contact: 0.8, grip: 0.4, price: 85,
    process: metal, minWall: 1, sparks: true, look: 'steel-ground', bend: 3, hrc: 53, heat: [30, 54],
    say: 'Twice the strength of ordinary alloy steel without the brittleness. For thin shafts and thin discs, if you can pay for it.',
  },
  'steel-4130': {
    name: '4130 chrome-moly', family: 'steel', density: 7.85, yield: 460, uts: 670, modulus: 205000,
    hardness: 197, kic: 100, cut: 2.6, tough: 135, brittle: 0.02, bounce: 0.3, contact: 0.9, grip: 0.42, price: 8,
    process: metal, minWall: 0.8, sparks: true, look: 'steel-ground', bend: 2, hrc: 13, heat: [13, 50],
    say: 'Tube and plate for welded frames. Folds instead of cracking; hardens to 45 HRC if you ask for it.',
  },
  'steel-4340': {
    name: '4340 tempered, 40 HRC', family: 'steel', density: 7.85, yield: 1120, uts: 1250, modulus: 205000,
    hardness: 371, kic: 80, cut: 3.2, tough: 140, brittle: 0.06, bounce: 0.33, contact: 0.85, grip: 0.42, price: 13,
    process: metal, minWall: 1.5, sparks: true, look: 'steel-ground', bend: null, hrc: 40, heat: [25, 54],
    say: 'Axle and shaft steel: strong all the way through and hard to snap, too soft to be a tooth against AR500.',
  },
  'spring-steel': {
    name: 'Spring steel, 45 HRC', family: 'steel', density: 7.85, yield: 1350, uts: 1550, modulus: 206000, shear: 79000,
    hardness: 421, kic: 50, cut: 3.4, tough: 95, brittle: 0.15, bounce: 0.5, contact: 1, grip: 0.42, price: 10,
    process: metal, minWall: 0.5, sparks: true, look: 'steel-ground', bend: null, hrc: 45, heat: [38, 60],
    say: 'Bends far and comes back. Wedges and forks of it scrape along the floor and survive; also coil and leaf springs.',
  },
  'steel-mild': {
    name: 'Mild steel S235', family: 'steel', density: 7.85, yield: 250, uts: 420, modulus: 206000,
    hardness: 125, kic: 100, cut: 2.1, tough: 105, brittle: 0, bounce: 0.25, contact: 1, grip: 0.42, price: 2.5,
    process: metal, minWall: 0.8, sparks: true, look: 'steel-scale', bend: 0.5, hrc: 0, heat: null,
    say: 'Dirt cheap, welds to anything steel and dents instead of breaking. Heavy for what it stops.',
  },
  'steel-s355': {
    name: 'Structural steel S355', family: 'steel', density: 7.85, yield: 355, uts: 510, modulus: 210000,
    hardness: 155, kic: 100, cut: 2.4, tough: 120, brittle: 0, bounce: 0.25, contact: 1, grip: 0.42, price: 2.9,
    process: metal, minWall: 1.5, sparks: true, look: 'steel-scale', bend: 0.7, hrc: 0, heat: null,
    say: 'What cranes and trailers are welded from: half as strong again as mild steel for a few cents more. Tube and plate for a big frame.',
  },
  stainless: {
    name: '304 stainless', family: 'steel', density: 8.0, yield: 240, uts: 600, modulus: 193000,
    hardness: 170, kic: 100, cut: 2.9, tough: 220, brittle: 0, bounce: 0.28, contact: 1, grip: 0.38, price: 9,
    process: metal, minWall: 0.5, sparks: true, look: 'steel-stainless', bend: 0.5, hrc: 0, heat: null,
    say: 'Soft but it stretches enormously and hardens as it is worked, so it swallows energy. Good thin skins, poor edges.',
  },

  // ---- light metals ---------------------------------------------------------------
  al6061: {
    name: 'Aluminium 6061-T6', family: 'aluminium', density: 2.7, yield: 276, uts: 310, modulus: 69000,
    hardness: 95, cut: 0.55, tough: 36, brittle: 0.08, bounce: 0.3, contact: 1, grip: 0.38, price: 9,
    process: metal, minWall: 1, sparks: false, look: 'aluminium', bend: 3, colourable: true,
    say: 'Easy to machine, weld and tap, and a third of the weight of steel. Teeth gouge it, but it bends before it breaks.',
  },
  al7075: {
    name: 'Aluminium 7075-T6', family: 'aluminium', density: 2.81, yield: 503, uts: 572, modulus: 71700,
    hardness: 150, cut: 0.75, tough: 48, brittle: 0.25, bounce: 0.35, contact: 0.95, grip: 0.38, price: 18,
    process: metal, minWall: 1, sparks: false, look: 'aluminium', bend: 7, colourable: true,
    say: 'As strong as mild steel at a third of the weight: the frame rail material. Cannot be welded and cracks when bent.',
  },
  al5052: {
    name: 'Aluminium 5052-H32 sheet', family: 'aluminium', density: 2.68, yield: 193, uts: 228, modulus: 70300,
    hardness: 60, cut: 0.45, tough: 32, brittle: 0, bounce: 0.25, contact: 1.1, grip: 0.38, price: 8,
    process: metal, minWall: 0.5, sparks: false, look: 'aluminium', bend: 1, colourable: true,
    say: 'The sheet that folds. Trays, brackets and covers; too soft to be armour.',
  },
  ti64: {
    name: 'Titanium grade 5 (6Al-4V)', family: 'titanium', density: 4.43, yield: 880, uts: 950, modulus: 114000,
    hardness: 334, kic: 75, cut: 2, tough: 105, brittle: 0.12, bounce: 0.45, contact: 0.95, grip: 0.36, price: 62,
    process: metal, minWall: 0.8, sparks: true, look: 'titanium', bend: 5,
    say: 'More strength per gram than any plate here, and it springs back. Costly, wears against steel floors, sparks white.',
  },
  'ti-gr2': {
    name: 'Titanium grade 2', family: 'titanium', density: 4.51, yield: 300, uts: 430, modulus: 103000,
    hardness: 170, cut: 1.5, tough: 95, brittle: 0, bounce: 0.35, contact: 1, grip: 0.36, price: 42,
    process: metal, minWall: 0.5, sparks: true, look: 'titanium', bend: 2,
    say: 'Pure titanium: half as strong as grade 5 but it folds and welds easily. Top covers and formed skins.',
  },
  az31: {
    name: 'Magnesium AZ31B', family: 'magnesium', density: 1.77, yield: 200, uts: 260, modulus: 45000,
    hardness: 62, cut: 0.36, tough: 25, brittle: 0.3, bounce: 0.3, contact: 1.1, grip: 0.36, price: 38,
    process: metal, minWall: 1, sparks: false, look: 'magnesium', bend: 6, colourable: true, burns: true,
    say: 'The lightest metal: a thick stiff plate for the weight of a thin aluminium one. Chips easily and its dust burns.',
  },

  // ---- plastics -------------------------------------------------------------------------
  uhmw: {
    name: 'UHMW polyethylene', family: 'plastic', density: 0.935, yield: 21, uts: 40, modulus: 800,
    hardness: 5, cut: 1.3, tough: 125, brittle: 0, bounce: 0.45, contact: 4, grip: 0.16, price: 11,
    process: metal, minWall: 2, sparks: false, look: 'uhmw', bend: null, colourable: true,
    say: 'Slippery, floats, and gives way slowly so bolts and electronics feel a third of the shock. Flexes: it needs thickness to be a frame.',
  },
  hdpe: {
    name: 'HDPE', family: 'plastic', density: 0.955, yield: 26, uts: 31, modulus: 1100,
    hardness: 6, cut: 0.6, tough: 62, brittle: 0, bounce: 0.4, contact: 3.5, grip: 0.2, price: 5,
    process: metal, minWall: 2, sparks: false, look: 'uhmw', bend: null, colourable: true,
    say: 'Chopping-board plastic: half the toughness of UHMW for half the price.',
  },
  pc: {
    name: 'Polycarbonate', family: 'plastic', density: 1.2, yield: 62, uts: 68, modulus: 2350,
    hardness: 13, cut: 0.55, tough: 72, brittle: 0.12, bounce: 0.4, contact: 2.8, grip: 0.3, price: 16,
    process: metal, minWall: 1, sparks: false, look: 'polycarbonate', bend: 2,
    say: 'Clear lids that dent instead of shattering and let everyone see the insides. Cracks from sharp inside corners.',
  },
  delrin: {
    name: 'Delrin (acetal)', family: 'plastic', density: 1.41, yield: 68, uts: 72, modulus: 3100,
    hardness: 16, cut: 0.42, tough: 22, brittle: 0.45, bounce: 0.4, contact: 2.2, grip: 0.2, price: 15,
    process: metal, minWall: 1, sparks: false, look: 'delrin', bend: null, colourable: true,
    say: 'Machines like butter and slides well. Hubs, spacers and gears; it snaps when hit hard.',
  },
  nylon66: {
    name: 'Nylon 6/6', family: 'plastic', density: 1.14, yield: 70, uts: 82, modulus: 2700,
    hardness: 14, cut: 0.55, tough: 46, brittle: 0.12, bounce: 0.4, contact: 2.6, grip: 0.28, price: 13,
    process: metal, minWall: 1.2, sparks: false, look: 'nylon', bend: null, colourable: true,
    say: 'Tougher than Delrin and stronger than UHMW. A decent light frame for small robots.',
  },
  acrylic: {
    name: 'Acrylic', family: 'plastic', density: 1.19, yield: 68, uts: 72, modulus: 3200,
    hardness: 20, cut: 0.12, tough: 1.6, brittle: 0.95, bounce: 0.4, contact: 1.8, grip: 0.3, price: 8,
    process: metal, minWall: 1.5, sparks: false, look: 'polycarbonate', bend: null, colourable: true,
    say: 'Looks like polycarbonate and shatters like glass. Signs and display models.',
  },

  // ---- composites --------------------------------------------------------------------------
  cfrp: {
    name: 'Carbon fibre plate', family: 'composite', density: 1.55, yield: 560, uts: 600, modulus: 55000,
    hardness: 35, cut: 0.32, tough: 8, brittle: 0.85, bounce: 0.45, contact: 0.9, grip: 0.3, price: 110,
    process: ['cut'], minWall: 0.8, sparks: false, look: 'carbon', bend: null,
    say: 'The stiffest plate for its weight. Perfect for a base plate that is never hit, and it conducts, so keep solder joints off it.',
  },
  g10: {
    name: 'G10 / FR4 fibreglass', family: 'composite', density: 1.85, yield: 280, uts: 310, modulus: 24000,
    hardness: 30, cut: 0.38, tough: 15, brittle: 0.65, bounce: 0.4, contact: 1.2, grip: 0.3, price: 24,
    process: ['cut'], minWall: 0.8, sparks: false, look: 'fibreglass', bend: null,
    say: 'Half the price in stiffness of carbon and it insulates. Good base plates and electronics decks.',
  },
  aramid: {
    name: 'Aramid laminate', family: 'composite', density: 1.38, yield: 380, uts: 410, modulus: 30000,
    hardness: 22, tear: 120, flow: 60, cut: 0.7, tough: 34, brittle: 0.25, bounce: 0.35, contact: 1.8, grip: 0.3, price: 95,
    process: ['cut'], minWall: 0.8, sparks: false, look: 'fibreglass', bend: null,
    say: 'Fibres that fray instead of snapping, so a cut stops growing. Tougher and less stiff than carbon.',
  },

  // ---- printed --------------------------------------------------------------------------------
  pla: {
    name: 'PLA print', family: 'print', density: 1.24, yield: 50, uts: 55, modulus: 3400,
    hardness: 18, cut: 0.16, tough: 1.9, brittle: 0.9, bounce: 0.35, contact: 1.8, grip: 0.3, price: 20,
    process: ['print'], minWall: 0.8, sparks: false, look: 'pla', bend: null, colourable: true,
    say: 'Prints beautifully, breaks at the first real hit. Decoration and test pieces.',
  },
  petg: {
    name: 'PETG print', family: 'print', density: 1.27, yield: 46, uts: 50, modulus: 2100,
    hardness: 13, cut: 0.26, tough: 8, brittle: 0.4, bounce: 0.35, contact: 2.2, grip: 0.3, price: 22,
    process: ['print'], minWall: 0.8, sparks: false, look: 'pla', bend: null, colourable: true,
    say: 'Tougher than PLA for the same money. Brackets, ducts and battery trays.',
  },
  abs: {
    name: 'ABS print', family: 'print', density: 1.05, yield: 40, uts: 43, modulus: 2200,
    hardness: 11, cut: 0.26, tough: 10, brittle: 0.32, bounce: 0.38, contact: 2.4, grip: 0.32, price: 23,
    process: ['print'], minWall: 0.8, sparks: false, look: 'abs', bend: null, colourable: true,
    say: 'Light, dents a little before it cracks. Housings and covers.',
  },
  pa12: {
    name: 'Nylon print (PA12)', family: 'print', density: 1.02, yield: 44, uts: 48, modulus: 1600,
    hardness: 9, cut: 0.6, tough: 38, brittle: 0.06, bounce: 0.42, contact: 3, grip: 0.28, price: 65,
    process: ['print'], minWall: 0.8, sparks: false, look: 'nylon', bend: null, colourable: true,
    say: 'The printed plastic that takes hits: tears slowly and hardly ever cracks. Bends where carbon-filled nylon would hold.',
  },
  pacf: {
    name: 'Carbon-filled nylon print', family: 'print', density: 1.18, yield: 98, uts: 108, modulus: 7500,
    hardness: 20, cut: 0.34, tough: 9, brittle: 0.55, bounce: 0.38, contact: 1.8, grip: 0.3, price: 80,
    process: ['print'], minWall: 0.8, sparks: false, look: 'carbon', bend: null,
    say: 'Twice as strong and four times as stiff as plain nylon, and gives up suddenly. Motor mounts and gear housings.',
  },
  tpu: {
    name: 'TPU print, 95A', family: 'print', density: 1.21, yield: 14, uts: 45, modulus: 60,
    hardness: 4, tear: 25, flow: 25, cut: 1.15, tough: 115, brittle: 0, bounce: 0.5, contact: 10, grip: 0.7, price: 32,
    process: ['print'], minWall: 0.8, sparks: false, look: 'tpu', bend: 0, colourable: true,
    say: 'Hard rubber from a printer. Bumpers, wheels and wire guards that soak up blows; far too soft to carry a load by itself.',
  },

  // ---- soft things ------------------------------------------------------------------------------
  rubber: {
    name: 'Rubber sheet, 60A', family: 'rubber', density: 1.15, yield: 3, uts: 18, modulus: 5,
    hardness: 1.5, tear: 8, flow: 10, cut: 0.5, tough: 45, brittle: 0, bounce: 0.55, contact: 12, grip: 0.95, price: 8,
    process: ['cut'], minWall: 1, sparks: false, look: 'rubber', bend: 0,
    say: 'Tread, bump stops and shock mounts. The most grip there is on the arena floor.',
  },
  silicone: {
    name: 'Silicone, 30A', family: 'rubber', density: 1.12, yield: 1.5, uts: 8, modulus: 1.5,
    hardness: 0.8, tear: 3, flow: 5, cut: 0.2, tough: 16, brittle: 0, bounce: 0.45, contact: 15, grip: 1.1, price: 24,
    process: ['cut'], minWall: 1, sparks: false, look: 'rubber', bend: 0, colourable: true,
    say: 'Grips even better than rubber while it is clean, tears easily, stands heat.',
  },
  'foam-eva': {
    name: 'EVA foam', family: 'foam', density: 0.12, yield: 0.5, uts: 2.2, modulus: 3,
    hardness: 0.3, tear: 1, flow: 1, cut: 0.15, tough: 1.2, brittle: 0, bounce: 0.3, contact: 15, grip: 0.85, price: 26,
    process: ['cut', 'mill'], minWall: 3, sparks: false, look: 'foam', bend: 0, colourable: true,
    say: 'Padding round a battery or a receiver. Weighs nothing and stops nothing.',
  },
  'foam-pvc': {
    name: 'PVC core foam', family: 'foam', density: 0.08, yield: 1.4, uts: 2.4, modulus: 90,
    hardness: 0.5, tear: 1, flow: 1.5, cut: 0.12, tough: 0.5, brittle: 0.4, bounce: 0.2, contact: 6, grip: 0.4, price: 55,
    process: ['cut', 'mill'], minWall: 3, sparks: false, look: 'foam', bend: null, colourable: true,
    say: 'Stiff core for sandwich panels. Glue thin carbon or aluminium on both faces.',
  },
  ply: {
    name: 'Birch plywood', family: 'wood', density: 0.68, yield: 45, uts: 62, modulus: 10000,
    hardness: 3.5, cut: 0.13, tough: 2.8, brittle: 0.4, bounce: 0.3, contact: 2, grip: 0.45, price: 5,
    process: metal, minWall: 1.5, sparks: false, look: 'ply', bend: null, colourable: true,
    say: 'Surprisingly stiff for its weight and almost free. Splinters on contact with anything serious.',
  },
  oak: {
    name: 'Oak', family: 'wood', density: 0.72, yield: 55, uts: 95, modulus: 12000,
    hardness: 5, cut: 0.17, tough: 4.5, brittle: 0.35, bounce: 0.35, contact: 2, grip: 0.45, price: 7,
    process: metal, minWall: 3, sparks: false, look: 'ply', bend: null, colourable: true,
    say: 'A heavy wooden beam takes a blow along the grain well and splits across it.',
  },

  // ---- heavy and other --------------------------------------------------------------------------
  tungsten: {
    name: 'Tungsten heavy alloy', family: 'tungsten', density: 17.6, yield: 620, uts: 880, modulus: 360000,
    hardness: 290, kic: 40, cut: 2.6, tough: 75, brittle: 0.3, bounce: 0.3, contact: 0.8, grip: 0.4, price: 150,
    process: metal, minWall: 1, sparks: true, look: 'tungsten', bend: null,
    say: 'Twice as dense as steel. Weight in a small place: weapon rims and balance slugs.',
  },
  lead: {
    name: 'Lead', family: 'lead', density: 11.34, yield: 12, uts: 17, modulus: 16000,
    hardness: 5, cut: 0.16, tough: 6, brittle: 0, bounce: 0.05, contact: 3, grip: 0.4, price: 4,
    process: metal, minWall: 1, sparks: false, look: 'tungsten', bend: 0,
    say: 'Cheap ballast. Soft as butter, so bolt it somewhere that is never hit.',
  },
  brass: {
    name: 'Brass', family: 'copper', density: 8.5, yield: 310, uts: 420, modulus: 100000,
    hardness: 120, cut: 1.2, tough: 65, brittle: 0.05, bounce: 0.3, contact: 1, grip: 0.35, price: 13,
    process: metal, minWall: 0.8, sparks: false, look: 'brass', bend: 1,
    say: 'Bushings, balance weights and terminals. Conducts and never sparks.',
  },
  copper: {
    name: 'Copper bar', family: 'copper', density: 8.96, yield: 220, uts: 260, modulus: 117000,
    hardness: 80, cut: 1.3, tough: 60, brittle: 0, bounce: 0.2, contact: 1.2, grip: 0.35, price: 15,
    process: metal, minWall: 0.5, sparks: false, look: 'brass', bend: 0.5,
    say: 'Busbars and heat sinks. Heavy, soft, and carries current better than anything else here.',
  },
  vinyl: {
    name: 'Vinyl sticker', family: 'vinyl', density: 1.35, yield: 15, uts: 25, modulus: 1500,
    hardness: 3, tear: 5, flow: 15, cut: 0.1, tough: 10, brittle: 0, bounce: 0.2, contact: 3, grip: 0.4, price: 30,
    process: ['cut'], minWall: 0.1, sparks: false, look: 'vinyl', bend: 0, colourable: true,
    say: 'Stickers, 0.2 mm. No effect on anything but looks.',
  },

  // ---- only inside components -------------------------------------------------------------------
  cells: {
    name: 'Battery cells', family: 'composite', density: 2.2, yield: 3, uts: 6, modulus: 500,
    hardness: 6, cut: 0.22, tough: 4, brittle: 0.05, bounce: 0.15, contact: 3, grip: 0.4, price: 0,
    process: [], minWall: 1, sparks: false, look: 'vinyl', bend: null, stock: false,
    say: 'Foil and electrolyte in a soft bag. Anything sharp goes straight in.',
  },
  magnet: {
    name: 'Neodymium magnet', family: 'magnet', density: 7.5, yield: 75, uts: 80, modulus: 160000,
    hardness: 570, cut: 0.6, tough: 0.3, brittle: 1, bounce: 0.3, contact: 0.7, grip: 0.3, price: 0,
    process: [], minWall: 1, sparks: true, look: 'steel-stainless', bend: null, stock: false,
    say: 'Hard and glassy: strong pull, shatters when struck.',
  },
};

export const MATERIALS = Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, {
  id, colourable: false, stock: true, heat: null, hrc: null, ...row,
}]));

export const FAMILIES = {
  steel: 'Steel', aluminium: 'Aluminium', titanium: 'Titanium', magnesium: 'Magnesium', plastic: 'Plastic',
  composite: 'Composite', print: 'Printed', rubber: 'Rubber', foam: 'Foam', wood: 'Wood', tungsten: 'Heavy metal',
  lead: 'Heavy metal', copper: 'Copper alloys', magnet: 'Magnet', vinyl: 'Vinyl',
};
