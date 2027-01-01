// What an edge does to a material, and what the material does to the edge. Sums only: no state, no shapes.
//
// EDGE = { angle (between its two faces, degrees), radius (mm, how round the very corner is), rake, relief, slant, material, how }
// Lengths mm, forces N, energies J, stresses N/mm2, angles degrees. tool, target: rows of core/catalog/materials.js.
//
//   nose wedge flank                      how blunt it is
//   pushPerMm workPerMm depthByForce depthByWork    pressed in along an edge
//   pointDepthByForce pointDepthByWork    pressed in at a point (a cone)
//   cutEnergy leastChip                   taking chips
//   edgeLife verdict blunted              what the edge itself suffers
//   soft slice wireForce wireSpeed        rubber, cloth, belts, wires
//   meets goesIn costOf                   the same for a tooth that comes in at a slant, and what a mm3 costs it
//   sayWhat sayEdge sayPoint sayTooth     all of it in a sentence, for whoever builds
//
// Sources: Hill 1950 (wedge into plastic metal), Tabor (what dents what), Chai and Lawn 2007 (flakes off an edge), Kienzle 1952
// and Altintas (chips), Atkins, Xu and Jeronimidis 2004 (slicing).

const { min, max, sqrt, cbrt, tan, cos, atan, PI } = Math;
const RAD = PI / 180;
export const PRESSURE = 9.81;      // N/mm2 per unit of Brinell hardness: that is a pressure in kgf/mm2
export const MU = 0.15;            // of the faces on fresh metal (0.1 to 0.2)
const clamp = (x, a, b) => min(b, max(a, x));

/** mm the corner is round, by how it was made. As it comes from the saw or the mill, broken by hand, unless somebody grinds it. */
export const MADE = { cut: 0.35, torch: 0.8, cast: 1.2, printed: 0.25, ground: 0.05, fine: 0.02, honed: 0.005 };
export const GRIT = { 60: MADE.ground, 220: MADE.fine };

/** Width of the blunt nose that a radius leaves between two flanks. */
export const nose = (e) => 2 * e.radius * cos((min(e.angle, 178) / 2) * RAD);
/** Share of the pressure of a flat punch that a wedge of this angle needs. Fit to Hill's slip lines, within 4%. */
export const wedge = (angle) => 0.4 + 0.6 * (min(angle, 180) / 180) ** 1.4;
/** Extra width per mm of depth, friction on the faces included. */
export const flank = (angle) => wedge(angle) * (tan((min(angle, 178) / 2) * RAD) + MU);

/** N per mm of edge that it takes to hold it this deep. */
export const pushPerMm = (e, H, x) => PRESSURE * H * (nose(e) + 2 * flank(e.angle) * x);

/** J per mm of edge that it takes to get it there. */
export const workPerMm = (e, H, x) => PRESSURE * H * (nose(e) * x + flank(e.angle) * x * x) / 1000;

/** mm deep from J on `b` mm of edge. */
export function depthByWork(e, H, J, b) {
  const w = nose(e), t = flank(e.angle);
  return (sqrt(w * w + (4 * t * J * 1000) / (b * PRESSURE * H)) - w) / (2 * t);
}

/** mm deep from a steady N on `b` mm of edge. */
export const depthByForce = (e, H, N, b) => max(0, (N / (b * PRESSURE * H) - nose(e)) / (2 * flank(e.angle)));

const cone = (e) => { const t = tan((min(e.angle, 178) / 2) * RAD); return { t, k: wedge(e.angle) * (1 + MU / t) }; };

export function pointDepthByForce(e, H, N) {
  const { t, k } = cone(e);
  return max(0, (sqrt(N / (k * PRESSURE * H * PI)) - e.radius) / t);
}

export function pointDepthByWork(e, H, J) {
  const { t, k } = cone(e);
  return (cbrt(e.radius ** 3 + (3 * t * J * 1000) / (k * PRESSURE * H * PI)) - e.radius) / t;
}

// ---- chips --------------------------------------------------------------------------------------

const H_REF = 0.4;                 // mm of chip at which `cut` in the materials is meant

/** How much more or less than `cut` a chip h mm thick costs. Thin ones cost more, a front that leans forward saves work. */
export const chipFactor = (e, h) => clamp(1 - 0.01 * (e.rake ?? 0), 0.6, 1.6) * clamp((h / H_REF) ** -0.25, 0.6, 2.5);
/** J per mm3 of the nose that is dragged through under a chip h mm thick. */
export const drag = (e, hardness, h) => (PRESSURE * hardness * nose(e)) / 1000 / max(h, 1e-3) * 0.35;
/** J per mm3 that a tooth spends at chip thickness h. */
export const cutEnergy = (e, target, h) => target.cut * chipFactor(e, h) + drag(e, target.hardness, h);
/** mm. Thinner than that no chip comes off: the nose rubs and pushes the metal aside. */
export const leastChip = (e) => 0.3 * e.radius;

// ---- does the edge live? --------------------------------------------------------------------------

/** The three ways an edge goes, each { need, have }: crushed flat, bent over, chipped. x: mm it is in. */
export function edgeLife(e, tool, H, x) {
  const half = (min(e.angle, 178) / 2) * RAD;
  return {
    crush: { need: H * 2.571, have: tool.hardness * (1 + half) },
    bend: { need: 0.225 * wedge(e.angle) * PRESSURE * H / tan(half) ** 2, have: tool.yield },
    // for a flake that starts x behind the corner; a thin wedge has less behind it
    chip: { need: pushPerMm(e, H, x), have: 1.9 * kicOf(tool) * 31.62 * sqrt(max(x, 0.02)) * min(1, e.angle / 90) },
  };
}

/** 'holds' | 'crushed' | 'chipped' | 'rolled' */
export function verdict(e, tool, H, x) {
  const l = edgeLife(e, tool, H, x);
  if (l.crush.need > l.crush.have) return 'crushed';
  if (l.chip.need > l.chip.have) return 'chipped';
  return l.bend.need > l.bend.have ? 'rolled' : 'holds';
}

/** How round the corner is after the edge has taken up so many joules itself over b mm. */
export function blunted(e, tool, J, b) {
  const half = (min(e.angle, 178) / 2) * RAD, moved = (J * 1000) / (PRESSURE * tool.hardness * b);         // mm2 of its section
  return 2 * sqrt(nose(e) ** 2 / 4 + moved * tan(half)) / (2 * cos(half));
}

/** MPa m^0.5: how well it stops a crack. What nobody has written down follows from how brittle it is. */
export const kicOf = (m) => m.kic ?? max(3, 100 * (1 - (m.brittle ?? 0.1)) ** 1.4);

// ---- soft things ----------------------------------------------------------------------------------

/** What gives way by tearing instead of flowing: rubber, foam, leather, cloth. */
export const soft = (m) => m.tear > 0;

/** N per mm of width to go through something soft. slip: how much faster the edge moves along itself than into it. */
export function slice(e, m, slip = 0) {
  const R = m.tear + m.flow * nose(e);
  return { push: R / (1 + slip * slip), drag: (R * slip) / (1 + slip * slip) };
}

const COPPER = 220;                // N/mm2 it stands
export const areaOf = (awg) => PI / 4 * (0.127 * 92 ** ((36 - awg) / 39)) ** 2;                               // mm2
/** N to shear a wire of so many mm2: a sharp edge needs half of what a blunt one does. */
export const wireForce = (e, mm2, uts = COPPER) => 0.8 * uts * mm2 * (nose(e) < 0.1 ? 0.5 : 1);
/** m/s from which an edge cuts a wire that hangs free, with nothing but its own weight to hold it. Slower, it takes the loop along. */
export function wireSpeed(e, mm2, uts = COPPER) {
  const kg = 0.0089 * mm2 + 0.0047 * mm2 ** 0.58;                                                              // a metre of it, with its jacket
  return wireForce(e, mm2, uts) / (2 * sqrt(uts * mm2 * kg));
}

// ---- in words ---------------------------------------------------------------------------------------

const mm = (x) => (x < 0.095 ? x.toFixed(2) : x < 9.95 ? x.toFixed(1) : String(Math.round(x))).replace(/\.0$/, '');
const HOW = { crushed: 'is crushed flat', chipped: 'chips', rolled: 'rolls over' };
const sharp = (e) => (e.radius <= 0.03 ? 'razor sharp' : e.radius <= 0.12 ? 'sharp' : e.radius <= 0.5 ? 'not sharpened' : 'blunt');

/** "36°, leans 12° forward, 0.05 mm round (sharp), S7 tool steel, 57 HRC" */
export const sayWhat = (e, tool) => `${e.keel ? 'edge along the arm, ' : ''}${Math.round(e.angle)}°${Math.abs(e.rake ?? 0) >= 5 ? `, leans ${Math.round(Math.abs(e.rake))}° ${e.rake > 0 ? 'forward' : 'back'}` : ''}, ${mm(e.radius)} mm round (${sharp(e)}), ${tool.name}`;

/**
 * An edge in a sentence, against what it is likely to meet: "20 J on 10 mm of it go 2.9 mm into 6061 aluminium, 0.9 mm into
 * AR500. It is crushed flat on AR500."
 *   J    what one blow brings to b mm of it
 *   on   rows of the materials, or { name, hardness }: aluminium, mild steel and wear plate when left out
 */
export function sayEdge(e, tool, { J = 20, b = 10, on = USUAL } = {}) {
  const deep = on.map((m) => ({ m, x: depthByWork(e, m.hardness, J * tool.hardness / (tool.hardness + m.hardness), b) }));
  return `${Math.round(J)} J on ${Math.round(b)} mm of it go ${deep.map(({ m, x }) => `${mm(x)} mm into ${m.name}`).join(', ')}. ${sayEnds(e, tool, deep)}`;
}

/** The same for a point: J behind the whole of it. */
export function sayPoint(e, tool, { J = 50, on = USUAL } = {}) {
  const deep = on.map((m) => ({ m, x: pointDepthByWork(e, m.hardness, 0.6 * J * tool.hardness / (tool.hardness + m.hardness)) }));
  return `${Math.round(J)} J behind it go ${deep.map(({ m, x }) => `${mm(x)} mm into ${m.name}`).join(', ')}. ${sayEnds(e, tool, deep)}`;
}

/** The same for the teeth of a rotor that graze a plate: what sinks in as deep as the bite digs in, anything else skids off. */
export function sayTooth(e, tool, { speed, kg, bite, b, on = USUAL }) {
  const way = 0.5, met = goesIn(e, way, { wide: b, deep: bite }), vn = speed * way;             // 30 degrees
  const deep = on.map((m) => ({ m, J: 0.5 * kg * vn * vn * tool.hardness / (tool.hardness + m.hardness) })).map(({ m, J }) => ({ m, J, x: depthByWork(met, m.hardness, J, met.b) }));
  const say = deep.map(({ m, x }) => `${mm(Math.min(x, bite))} mm on ${m.name}${x >= bite ? ' (digs in)' : ''}`);
  return `Grazing a plate at 30° with a bite of ${mm(bite)} mm it sinks in ${say.join(', ')}. ${sayEnds(e, tool, deep.map(({ m, x }) => ({ m, x: Math.min(x, bite) })), { J: deep.at(-1).J, b: met.b })}`;
}

function sayEnds(e, tool, deep, blow = null) {
  const names = { holds: [], crushed: [], chipped: [], rolled: [] };
  for (const { m, x } of deep) names[verdict(e, tool, m.hardness, x)].push(m);
  const worst = ['crushed', 'chipped', 'rolled'].find((k) => names[k].length), n = worst && blow ? blowsLeft(e, tool, names[worst].at(-1).hardness, blow.J, blow.b) : 0;
  if (!worst) return 'It holds on all of them.';
  const soon = n > 0 && n < 100 ? ` (blunt after ${n} such ${n === 1 ? 'hit' : 'hits'})` : '';
  const ends = Object.entries(HOW).filter(([k]) => names[k].length).map(([k, say]) => `${say} on ${names[k].map((m) => m.name).join(' and ')}${k === worst ? soon : ''}`);
  return `It ${ends.join(', ')}.`;
}

const USUAL = [{ name: '6061 aluminium', hardness: 95 }, { name: 'mild steel', hardness: 125 }, { name: 'AR500', hardness: 500 }];

/** After how many blows of J on b mm an edge is as blunt as one nobody sharpened. share: of the work that the edge itself takes. */
export function blowsLeft(e, tool, H, J, b) {
  if (e.radius >= MADE.cut) return 0;
  let r = e.radius, n = 0;
  const share = 1 - tool.hardness / (tool.hardness + H);
  while (r < MADE.cut && n < 200) { r = blunted({ ...e, radius: r }, tool, J * share, b); n++; }
  return n;
}


/**
 * What of an edge meets a face that it runs into at so flat an angle (sinA of the way in: 1 is square on). A wedge whose
 * front leans by its rake and whose back clears the work by its relief: the wider it opens towards the face, the less deep it goes.
 */
export function meets(e, sinA) {
  const way = Math.asin(clamp(sinA, 0.02, 1)) / RAD, side = (a) => tan(clamp(a, -60, 85) * RAD);
  const rake = e.rake ?? 0, relief = e.relief ?? 90 - e.angle - rake;
  const open = max(side(way - rake) + side(90 - relief - way), 2 * tan(e.angle / 2 * RAD) * 0.5);
  return { ...e, angle: 2 * atan(open / 2) / RAD };
}

/**
 * The same, and on how many mm of edge: → { angle, radius, …, b }. wide: mm of the tooth that lie in the work, along the axle.
 * deep: mm it reaches into it. A tooth across the path goes in over all of its width. The keel of a blade that spins flat
 * (core/edges.js) goes in over as much of its length as lies in the work, and what is behind its tip, the end of the blade, is as
 * wide there as its two faces have let it get. Run square into a wall it is an axe; the flatter it comes, the more it is that end.
 */
export function goesIn(e, sinA, { wide, deep }) {
  if (!e.keel) return { ...meets(e, sinA), b: wide };
  const way = Math.asin(clamp(sinA, 0.02, 1)), rake = clamp(e.rake ?? 0, -60, 60) * RAD, half = tan(min(e.angle, 178) / 2 * RAD);
  const front = deep * Math.abs(Math.sin(way + rake)) / cos(rake), back = 1 / tan(way), end = min(wide, deep * back * half);
  const b = max(front + end, 0.05);
  return { ...e, angle: 2 * atan((front * 2 * half + end * back) / b / 2) / RAD, b };
}

/** How much of its `cut` a soft thing costs an edge like this: a thin sharp wedge has little to push aside, a square corner tears it out. */
export const softShare = (e, m) => clamp((m.tear + m.flow * nose(e)) / (m.tear + m.flow * nose(SQUARE))
  * (Math.sin(min(e.angle, 170) / 2 * RAD) / Math.sin(PI / 4)) ** 2 * cos(min(e.slant ?? 0, 80) * RAD) ** 2, 0.02, 2);
const SQUARE = { angle: 90, radius: MADE.cut };

/** J per mm3 for a tooth in whatever this is. cut: of the material, unless the tooth is so soft that it goes first. */
export const costOf = (e, m, h, cut = m.cut) => (soft(m) ? m.cut * softShare(e, m) : cut * chipFactor(e, h) + drag(e, m.hardness, h));
