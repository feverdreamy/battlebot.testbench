// Home-made materials: plates glued up from layers, and steel hardened or softened in the oven.
import { tempered } from '../craft.js';
import { round } from './formulas.js';

const { abs, max, min } = Math;
const sum = (list, of) => list.reduce((total, x) => total + of(x), 0);

// ---- heat treatment -----------------------------------------------------------------------------

export function heatTreated(spec, materials) {
  const row = materials[spec.from ?? spec.material];
  if (!row) throw new Error(`say what it is made from: from: 's7', or layers: [{material, t}, …].${spec.from ? ` There is no "${spec.from}".` : ''}`);
  if (spec.heat === undefined) return { ...row, name: `${row.name}, own` };
  const asked = typeof spec.heat === 'object' ? spec.heat.hrc : spec.heat;
  if (!row.heat) {
    const steels = Object.values(materials).filter((m) => m.heat && m.stock).map((m) => m.id);
    throw new Error(`${row.name} does not harden${row.family === 'steel' ? ': there is not enough carbon in it' : ''}. These do: ${steels.join(', ')}.`);
  }
  const [least, most] = row.heat;
  const hrc = asked === 'soft' ? least : Number(asked);
  if (!Number.isFinite(hrc)) throw new Error(`heat: {hrc: a number}, ${least} to ${most} for ${row.name}.`);
  if (hrc < least || hrc > most) throw new Error(`${row.name} can be brought to ${least} to ${most} HRC, not ${hrc}.`);
  return { ...tempered(row, hrc), price: round(row.price + 2.5, 3),
    say: `${row.name.replace(/, \d+ HRC$/, '')} brought to ${hrc} HRC. ${hrc > row.hrc ? 'Bites better, chips sooner.' : 'Bends further before it cracks, bites less.'}` };
}

// ---- laminates ----------------------------------------------------------------------------------

// Strain at which a layer lets go. Toughness is the area under its stress-strain curve, so a tough layer goes further.
const breaksAt = (m) => max(m.uts / m.modulus, m.tough / m.uts);

/** Highest mean stress a stack carries when all its layers stretch together, some of them breaking on the way. */
function together(layers, T, limit) {
  const strains = layers.map(({ m }) => limit(m));
  return max(...strains.map((e) => sum(layers.filter(({ m }) => breaksAt(m) >= e * 0.999),
    ({ m, t }) => t * min(m.modulus * e, m.uts)) / T));
}

/** Stiffness and strength of the stack when it is bent: layers far from the middle count most. */
function bending(layers, T) {
  const mean = sum(layers, ({ m, t }) => m.modulus * t) / T;
  let z = 0;
  const placed = layers.map(({ m, t }) => { const at = z; z += t; return { m, from: at, to: z }; });
  const middle = sum(placed, ({ m, from, to }) => (m.modulus * (to ** 2 - from ** 2)) / 2) / (mean * T);
  const EI = sum(placed, ({ m, from, to }) => (m.modulus * ((to - middle) ** 3 - (from - middle) ** 3)) / 3);
  const modulus = (12 * EI) / T ** 3;
  const strength = (key) => min(...placed.map(({ m, from, to }) =>
    (m[key] * EI * 6) / (m.modulus * max(abs(from - middle), abs(to - middle)) * T * T)));
  return { modulus, uts: strength('uts'), yield: strength('yield') };
}

// The outer two millimetres on both sides are what a tooth or the floor meets.
function skin(layers) {
  const out = [];
  for (const list of [layers, [...layers].reverse()]) {
    let deep = 0;
    for (const { m, t } of list) {
      const share = min(t, 2 - deep);
      if (share <= 0) break;
      out.push({ m, t: share });
      deep += share;
    }
  }
  return out;
}

const meanOf = (layers, key) => sum(layers, ({ m, t }) => m[key] * t) / sum(layers, ({ t }) => t);

export function laminate(spec, materials) {
  const list = spec.layers;
  if (!Array.isArray(list) || !list.length) throw new Error('layers: a list from one side to the other, [{material: \'cfrp\', t: 1}, {material: \'foam-pvc\', t: 6}, …].');
  const layers = list.map((layer, i) => {
    const m = materials[layer?.material];
    const t = Number(layer?.t ?? layer?.thickness);
    if (!m) throw new Error(`layer ${i + 1}: there is no material "${layer?.material}".`);
    if (!(t > 0)) throw new Error(`layer ${i + 1} (${m.name}): say how thick it is, t in mm.`);
    if (['cells', 'magnet'].includes(m.id)) throw new Error(`layer ${i + 1}: ${m.name} cannot be glued into a plate.`);
    if (m.minWall && t < m.minWall * 0.24) throw new Error(`layer ${i + 1}: ${m.name} of ${t} mm falls apart in your hands. ${round(m.minWall * 0.25, 2)} mm is the least inside a stack.`);
    return { m, t };
  });
  const T = sum(layers, ({ t }) => t);
  const joints = layers.length - 1;
  const outer = skin(layers);
  const flat = { uts: together(layers, T, breaksAt), yield: together(layers, T, (m) => m.yield / m.modulus) };
  const bent = bending(layers, T);
  // A plate in a fight is both pulled and bent, so its strength is the middle between the two. A glue line shears at about 25 MPa,
  // which matters for thin stiff skins on nothing much.
  const strong = (key) => (flat[key] + min(bent[key], 1.6 * max(...layers.map(({ m }) => m[key])))) / 2;
  const uts = strong('uts');
  const face = layers[0].m;
  const carries = (m, t) => (m.uts * t) / sum(layers, (l) => l.m.uts * l.t);
  return {
    ...face,
    family: layers.every(({ m }) => m.family === face.family) ? face.family : 'composite',
    name: `Laminate ${layers.map(({ m, t }) => `${round(t, 2)} ${m.id}`).join(' / ')}`,
    density: round(sum(layers, ({ m, t }) => m.density * t) / T), modulus: round(bent.modulus), uts: round(uts),
    yield: round(min(uts * 0.96, strong('yield'))),
    hardness: round(meanOf(outer, 'hardness')), cut: round(meanOf(layers, 'cut')),
    // Peeling a square millimetre of glue takes about a thousandth of a joule.
    tough: round(meanOf(layers, 'tough') + joints / T),
    brittle: round(sum(layers, ({ m, t }) => m.brittle * carries(m, t)), 2), bounce: round(meanOf(outer, 'bounce'), 2),
    // Soft layers stretch a blow out, wherever they are.
    contact: round(Math.sqrt(sum(layers, ({ m, t }) => m.contact ** 2 * t) / T), 2), grip: round(meanOf(outer, 'grip'), 2),
    price: round(sum(layers, ({ m, t }) => m.price * m.density * t) / sum(layers, ({ m, t }) => m.density * t)
      + (joints * 9) / sum(layers, ({ m, t }) => m.density * t)),
    process: ['cut'], minWall: round(T * 0.5), sparks: outer.some(({ m }) => m.sparks), look: face.look,
    colourable: face.colourable,
    bend: layers.every(({ m }) => Number.isFinite(m.bend)) ? max(...layers.map(({ m }) => m.bend)) * 1.5 : null, heat: null,
    hrc: null,
    thickness: round(T), layup: layers.map(({ m, t }) => ({ material: m.id, t, look: m.look })),
    say: `${layers.length} layers, ${round(T)} mm together. Cut it at that thickness: thinner or thicker plate means thinner or thicker layers. Bolts want a metal insert or a wide washer.`,
  };
}
