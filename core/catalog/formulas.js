// The physics behind the numbers in the shop and behind home-made components.
// Lengths in mm and masses in kg unless a name says otherwise.

export const DENSITY = {            // g/cm3
  steel: 7.85, copper: 8.96, magnet: 7.5, lamination: 7.65, aluminium: 2.7,
  brass: 8.5, plastic: 1.2, rubber: 1.2, titanium: 4.43, lead: 11.3,
};
const COPPER_OHM = 1.86e-8;         // ohm m, at about 45 C, which is where a working winding sits
const PI = Math.PI;

export const round = (x, digits = 3) => (x === 0 ? 0 : Number(Number(x).toPrecision(digits)));
/** N m against tilting: what a thin bearing under a flange of so many mm holds. A crossed roller bearing round it holds more. */
export const tiltOf = (flange) => round(0.07 * flange ** 2, 3);
export const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export const inch = 25.4;

// kg of a cylinder or tube of density g/cm3
export function tubeMass(outer, inner, length, density) {
  return (PI / 4) * (outer ** 2 - inner ** 2) * length * density * 1e-6;
}

// ---- wire ----------------------------------------------------------------

// Bare copper area of an AWG size, mm2.
export function awgArea(awg) {
  const d = 0.127 * 92 ** ((36 - awg) / 39);
  return (PI / 4) * d * d;
}

// ---- brushless motors ------------------------------------------------------

// Remanence of sintered neodymium grades (tesla) and the temperature they stand.
export const MAGNETS = {
  N35: { br: 1.19, max: 80 }, N38: { br: 1.24, max: 80 }, N42: { br: 1.31, max: 80 },
  N45: { br: 1.35, max: 80 }, N48: { br: 1.4, max: 80 }, N50: { br: 1.43, max: 70 },
  N52: { br: 1.46, max: 65 }, N42SH: { br: 1.31, max: 150 }, N45SH: { br: 1.35, max: 150 }, N48SH: { br: 1.39, max: 150 },
  N52SH: { br: 1.45, max: 150 }, ferrite: { br: 0.41, max: 180 },
};

// How well the winding links the magnets' field: pitch factor times distribution factor.
export function windingFactor(slots, poles) {
  if (slots % (3 * poles) === 0) {                          // enough slots to spread full-pitch coils
    const q = slots / (3 * poles);
    return q === 1 ? 0.97 : 0.5 / (q * Math.sin(PI / (6 * q)));
  }
  const pairs = poles / 2;
  const share = gcd(slots, pairs);
  if ((slots / share) % 3) return 0;                       // three equal phases are impossible
  const pitch = Math.abs(Math.sin((PI * poles) / (2 * slots)));
  const z = slots / gcd(slots, 3 * poles);
  const spread = z <= 1 ? 1 : 0.5 / (z * Math.sin(PI / (6 * z)));
  return pitch * spread;
}

/*
 * A brushless motor worked out from its dimensions.
 *   spec: { type: 'outrunner'|'inrunner', stator: {d, h, bore?}, slots, poles, turns (per tooth),
 *           strands, wire (mm), paths (parallel branches per phase), term: 'delta'|'wye', magnets,
 *           gap, magnet (thickness), shaft, metal: density of the bells and base }
 * Checked against published figures of real motors in test/catalog.mjs.
 */
export function brushless(spec) {
  const m = { type: 'outrunner', paths: 1, term: 'wye', magnets: 'N45', shaft: 5, metal: 2.7, ...spec };
  const inner = m.type === 'inrunner';
  const D = m.stator.d;
  const h = m.stator.h;
  const gap = m.gap ?? 0.25 + 0.003 * D;
  const lm = m.magnet ?? (inner ? 1.2 + 0.05 * D : 1 + 0.026 * D);
  // radius at which the magnets meet the teeth
  const rotorD = inner ? (m.stator.bore ?? 0.45 * D) : D;
  const r = rotorD / 2;

  const br = (MAGNETS[m.magnets] ?? MAGNETS.N45).br * 0.95;   // warm
  // Field in the gap. 0.79 is what is left after leakage between neighbouring poles.
  const field = Math.min(1.05, (br * lm) / (lm + 1.05 * gap * 1.12) * 0.79);
  const kw = windingFactor(m.slots, m.poles);

  // Teeth, slots and yoke. Teeth just carry the flux of a pole without saturating.
  const toothPitch = (2 * PI * r) / m.slots;
  const tooth = (m.tooth ?? 0.42) * toothPitch;
  const polePitch = (2 * PI * r) / m.poles;
  const yoke = Math.max(0.6, 0.3 * polePitch * (inner ? 1.1 : 1));
  const tip = 0.4 + 0.016 * D;
  // An outrunner's slots stop well short of the shaft, and many-toothed pancakes have shallow ones.
  const root = inner ? D / 2 - yoke : r - tip - Math.min(0.54 * r - tip, 1.6 * toothPitch);
  const edge = inner ? r + gap + tip : r - tip;
  const depth = Math.abs(edge - root);
  const slotArea = (PI * Math.abs(edge ** 2 - root ** 2)) / m.slots - tooth * depth;

  const strandArea = (PI / 4) * m.wire ** 2;
  const enamelled = (PI / 4) * (m.wire * 1.08 + 0.02) ** 2;
  const fill = (2 * m.turns * m.strands * enamelled) / slotArea;

  const midR = (edge + root) / 2;
  const slotWidth = (2 * PI * midR) / m.slots - tooth;
  const spread = m.slots % (3 * m.poles) === 0;                  // coils that span a whole pole have long ends
  const meanTurn = spread
    ? 2 * h + 2.6 * ((2 * PI * midR) / m.poles) + 6
    : 2 * (h + tooth) + PI * slotWidth * 0.5;                    // mm
  const series = ((m.slots / 3) * m.turns) / m.paths;            // turns in series per phase
  const phaseOhm = (COPPER_OHM * series * meanTurn * 1e-3) / (m.paths * m.strands * strandArea * 1e-6);
  const leadOhm = 0.0008;
  const R = (m.term === 'delta' ? (2 / 3) * phaseOhm : 2 * phaseOhm) + leadOhm;

  // Back-EMF: 2 sides per turn, each cutting the field at the gap radius. Six-step drive sees 0.955 of the peak.
  const emf = 2 * series * field * (h * 1e-3) * (r * 1e-3) * kw;
  const line = 0.955 * emf * (m.term === 'delta' ? 1 : Math.sqrt(3));
  const kv = 9.549 / line;

  // ---- what it weighs
  const toothIron = m.slots * (tooth * depth + 0.75 * toothPitch * tip);
  const yokeIron = inner
    ? PI * ((D / 2) ** 2 - root ** 2)
    : PI * (root ** 2 - Math.max(root - yoke * 1.4, m.shaft / 2 + 1.5) ** 2);
  const iron = (toothIron + yokeIron) * h * 0.95 * DENSITY.lamination * 1e-6;
  const copper = m.slots * m.turns * m.strands * strandArea * meanTurn * DENSITY.copper * 1e-6;
  const ring = Math.max(0.8, 0.22 * polePitch * field);
  const rotorR = inner ? r - lm - gap : r + gap + lm;            // where magnets meet steel
  const magnetsKg = PI * Math.abs((r + (inner ? -gap : gap)) ** 2 - rotorR ** 2) * 0.86 * h * DENSITY.magnet * 1e-6;
  const ringKg = inner
    ? tubeMass(2 * rotorR, m.shaft, h, DENSITY.steel)
    : tubeMass(2 * (rotorR + ring), 2 * rotorR, h * 1.12, DENSITY.steel);
  const canD = inner ? D + 3 : 2 * (rotorR + ring);
  const ends = tubeMass(canD, 0, inner ? 0.22 * canD : 0.075 * canD, m.metal ?? 2.7);
  const base = inner ? tubeMass(canD, D, h * 1.5, m.metal ?? 2.7) : tubeMass(0.62 * canD, 0, 0.12 * canD, m.metal ?? 2.7);
  const shaftKg = tubeMass(m.shaft, 0, h * 1.6 + 0.6 * canD, DENSITY.steel);
  const leadsKg = 0.004 + copper * 0.12;
  const mass = iron + copper + magnetsKg + ringKg + ends + base + shaftKg + leadsKg;

  const inertia = inner
    ? 0.5 * (magnetsKg + ringKg) * (r * 1e-3) ** 2
    : (magnetsKg + ringKg) * ((r + lm) * 1e-3) ** 2 + 0.5 * ends * (canD / 2e3) ** 2;

  // ---- losses and heat
  const canL = m.can?.l ?? h * 1.35 + 0.22 * canD;
  const area = (PI * canD * canL + (PI / 2) * canD ** 2) * 1e-6;
  const rimSpeed = inner ? 110 : 75;                              // m/s before glued magnets let go
  const maxRpm = Math.min((rimSpeed / ((canD / 2) * 1e-3)) * 9.549, (2600 * 120) / m.poles);
  const idleRpm = 0.4 * maxRpm;                                   // data sheets measure it at a modest voltage
  const hz = (idleRpm * m.poles) / 120;
  const ironWatts = iron * (0.06 * hz + 1.7e-4 * hz * hz);
  const I0 = ironWatts / (idleRpm / kv) + 0.1;
  const heatJ = (copper * 385 + 0.5 * iron * 460) * 125;          // winding from 25 to 150 C
  const coolW = 45 * area * 100;                                  // stirred air, 100 K hotter than it
  const hotR = 1.3 * R;
  const contA = Math.sqrt(coolW / hotR);
  const maxA = Math.sqrt((coolW + heatJ / 60) / hotR);

  return {
    kv, R, I0, maxA, contA, heatJ, coolW, inertia, mass, maxRpm,
    kt: 9.549 / kv, fill, slotArea, field, windingFactor: kw,
    canD, canL, iron, copper, magnetsKg, meanTurn,
    copperMm2: m.paths * m.strands * strandArea,
  };
}

/*
 * A brushed permanent-magnet motor from its dimensions.
 *   spec: { armature: {d, h}, slots, poles, turns, wire, strands, magnets, can: {d, l}, shaft }
 */
export function brushed(spec) {
  const m = { poles: 2, slots: 3, strands: 1, magnets: 'ferrite', shaft: 3, ...spec };
  const D = m.armature.d;
  const h = m.armature.h;
  const strong = m.magnets !== 'ferrite';
  const br = (MAGNETS[m.magnets] ?? MAGNETS.ferrite).br;
  const lm = m.magnet ?? (strong ? 0.07 * D : 0.17 * D);
  const gap = 0.4 + 0.004 * D;
  const field = (br * lm) / (lm + 1.05 * gap * 1.15) * 0.9;
  const poleArea = ((PI * D * h) / m.poles) * 0.7 * 1e-6;         // m2, magnets cover 70% of the way round
  const flux = field * poleArea;
  const conductors = 2 * m.slots * m.turns;
  const ke = (conductors * flux) / (2 * PI);                       // lap winding: as many paths as poles
  const kv = 9.549 / ke;
  const strandArea = m.strands * (PI / 4) * m.wire ** 2;
  const span = (PI * D * 0.8) / Math.max(m.poles, m.slots);
  const meanTurn = 2 * h + 2.4 * span + 4;
  const wireOhm = (COPPER_OHM * m.slots * m.turns * meanTurn * 1e-3) / (strandArea * 1e-6);
  const R = wireOhm / m.poles ** 2 + (m.brushOhm ?? 0.02 * (12 / D) ** 1.2 + 0.004);
  const tooth = 0.42 * ((PI * D) / m.slots);
  const slotArea = (PI / 4) * (D ** 2 * 0.86 - (0.45 * D) ** 2) / m.slots - tooth * 0.24 * D;
  const enamelled = m.strands * (PI / 4) * (m.wire * 1.08 + 0.02) ** 2;
  const fill = (2 * m.turns * enamelled) / slotArea;
  const canD = m.can?.d ?? D + 2 * (lm + gap) + 0.08 * D + 1;
  const canL = m.can?.l ?? h * 1.45 + 0.35 * canD;
  const copper = m.slots * m.turns * strandArea * meanTurn * DENSITY.copper * 1e-6;
  const iron = tubeMass(D, m.shaft, h, DENSITY.lamination) - (m.slots * slotArea * h * DENSITY.lamination * 1e-6);
  const magnetsKg = tubeMass(D + 2 * (gap + lm), D + 2 * gap, h * 1.1, strong ? DENSITY.magnet : 4.9) * 0.7;
  const wall = Math.max(0.8, 0.035 * canD);
  const canKg = tubeMass(canD, canD - 2 * wall, canL, DENSITY.steel) + tubeMass(canD, 0, 0.08 * canD, 5);
  const mass = iron + copper + magnetsKg + canKg + tubeMass(m.shaft, 0, canL * 1.35, DENSITY.steel);
  const area = (PI * canD * canL + (PI / 2) * canD ** 2) * 1e-6;
  const maxRpm = (70 / ((D / 2) * 1e-3)) * 9.549 * 0.6;
  const heatJ = (copper * 385 + 0.6 * iron * 460) * 110;
  const coolW = 16 * area * 90;                                    // the hot part is inside: it cools badly
  const hotR = 1.3 * R;
  const watts = 0.03 * canKg * 1000 * 0.4 + mass * 18;             // brush drag, bearings, iron at a fair speed
  const I0 = watts / ((0.6 * maxRpm) / kv) + 0.08;
  return {
    kv, R, I0, heatJ, coolW, mass, maxRpm, fill, slotArea, field, kt: 9.549 / kv,
    maxA: Math.sqrt((coolW + heatJ / 45) / hotR), contA: Math.sqrt(coolW / hotR),
    inertia: 0.5 * (iron + copper) * (D / 2e3) ** 2, canD, canL, iron, copper,
  };
}

// ---- batteries ---------------------------------------------------------------

// Chemistry: volts per cell empty, nominal and full, and how it behaves when hurt.
export const CHEMISTRY = {
  lipo: { empty: 3.2, volts: 3.7, full: 4.2, burns: true },
  lihv: { empty: 3.2, volts: 3.8, full: 4.35, burns: true },
  liion: { empty: 2.8, volts: 3.6, full: 4.2, burns: true },
  life: { empty: 2.5, volts: 3.2, full: 3.6, burns: false },
  nimh: { empty: 1.0, volts: 1.2, full: 1.45, burns: false },
  lead: { empty: 1.75, volts: 2.05, full: 2.3, burns: false },
};

// Resistance of one LiPo cell, ohm. An honest C rating is the current at which a cell sags about 0.37 V.
export const lipoCellOhm = (Ah, C) => 0.37 / (Ah * C);

// ---- springs -------------------------------------------------------------------

export function coilSpring({ type = 'compression', wire, coil, turns, length, material }) {
  const G = material.shear ?? 79000;                 // MPa
  const E = material.modulus ?? 206000;
  const C = coil / wire;                             // spring index
  const uts = material.uts * Math.min(1.25, (2 / wire) ** 0.09);    // thin wire is drawn harder
  const total = type === 'compression' ? turns + 2 : turns;
  const wireLength = PI * Math.hypot(coil * total, 0) + (type === 'torsion' ? 2 * coil : 0);
  const mass = tubeMass(wire, 0, wireLength, material.density);
  if (type === 'torsion') {
    const rate = (E * wire ** 4) / (64 * coil * turns) / 1000;       // N m per rad
    const Ki = (4 * C * C - C - 1) / (4 * C * (C - 1));
    const maxNm = (0.7 * uts * PI * wire ** 3) / (32 * Ki) / 1000;
    const travel = maxNm / rate;                                      // rad
    return { rate, maxNm, travel, J: 0.5 * rate * travel ** 2, mass, C, wireLength };
  }
  const Kw = (4 * C - 1) / (4 * C - 4) + 0.615 / C;
  const rate = (G * wire ** 4) / (8 * coil ** 3 * turns);            // N per mm
  const strong = ((type === 'extension' ? 0.4 : 0.5) * uts * PI * wire ** 3) / (8 * coil * Kw);
  const solid = total * wire;
  const free = length ?? (type === 'compression' ? solid + (strong / rate) * 1.1 : solid + 2 * coil);
  const room = type === 'compression' ? Math.max(0, free - solid * 1.05) : Infinity;
  const travel = Math.min(room, strong / rate);                      // mm
  const maxN = travel * rate;
  return { rate, maxN, travel, free, solid, J: (0.5 * maxN * travel) / 1000, mass, C, wireLength,
    limit: room < strong / rate ? 'coils close up' : 'wire yields' };
}

// ---- gas ---------------------------------------------------------------------------

export const pistonN = (bore, bar) => (PI / 4) * bore ** 2 * bar * 0.1;
// Thin wall: hoop stress = pressure x radius / wall. Returns bar.
export const burstBar = (outer, wall, strength) => (2 * strength * wall / (outer - 2 * wall)) * 10;
// Joules a tank gives up when its gas pushes at a regulated pressure.
export const gasJ = (litres, bar) => litres * bar * 100;
// Force that buckles a pinned rod, N.
export const buckleN = (d, length, E = 206000) => (PI ** 2 * E * (PI / 64) * d ** 4) / length ** 2;

// ---- wheels with teeth ---------------------------------------------------------------

// pitch in mm; pld = how far the belt's cord runs outside the pulley's rim; depth of the groove
export const PITCHES = {
  htd3: { name: 'HTD 3M', mm: 3, kind: 'belt', pld: 0.381, depth: 1.22, tooth: 0.87, thick: 2.4 },
  htd5: { name: 'HTD 5M', mm: 5, kind: 'belt', pld: 0.572, depth: 2.08, tooth: 1.5, thick: 3.8 },
  htd8: { name: 'HTD 8M', mm: 8, kind: 'belt', pld: 0.686, depth: 3.4, tooth: 2.55, thick: 6 },
  // Ribbed belt has no teeth. Its "tooth" is a nominal pi mm, so teeth = pitch diameter in mm and ratios still come out right.
  pj: { name: 'poly-V PJ', mm: PI, kind: 'belt', slick: true, pld: 0, depth: 1.8, thick: 3.6, rib: 2.34 },
  25: { name: '#25', mm: 6.35, kind: 'chain', roller: 3.3, inner: 3.18, plate: 0.76, height: 6 },
  219: { name: '#219', mm: 7.774, kind: 'chain', roller: 4.59, inner: 5, plate: 1.05, height: 7.6 },
  35: { name: '#35', mm: 9.525, kind: 'chain', roller: 5.08, inner: 4.78, plate: 1.27, height: 9 },
  40: { name: '#40', mm: 12.7, kind: 'chain', roller: 7.92, inner: 7.95, plate: 1.52, height: 12 },
};

export const beltPitchDiameter = (pitchMm, teeth) => (pitchMm * teeth) / PI;
export const chainPitchDiameter = (pitchMm, teeth) => pitchMm / Math.sin(PI / teeth);

// Lewis form factor of a 20 degree full-depth tooth.
export const lewis = (teeth) => Math.max(0.1, 0.484 - 2.87 / teeth);
// Torque (N m) at which a gear tooth breaks at the root when struck.
export function toothBreakNm({ module, teeth, w, strength }) {
  const force = strength * w * module * lewis(teeth);
  return (force * module * teeth) / 2000;
}

// ---- shafts --------------------------------------------------------------------------

// Torque that yields a solid shaft, N m.
export const shaftYieldNm = (d, yieldMpa) => (0.577 * yieldMpa * PI * d ** 3) / 16 / 1000;
