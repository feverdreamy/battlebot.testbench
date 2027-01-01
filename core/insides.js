/*
 * What is in a bought part, and opening it.
 *
 *   insidesOf(id)                          → { id, pieces: [{ word, name, use | spec, n, mass, price }], rest, why, sheet }
 *   openThing(design, { thing, keep, at }) → { change, receipt, bill }       thing: a row, or the id of an item in the design
 *
 * A bought thing opens as far as a person with tools gets without breaking it: a drive into motor, gear and board, a pack into its cells, a set
 * of rows into its rows. What stays whole is what is only whole while nobody opens it, and then `why` says so. The pieces weigh what the whole
 * weighed. In a design each is a part with {make: …, of: <the row>}, so it can be changed like everything that is made in the workshop.
 */
import { COMPONENTS } from './catalog.js';
import { scrapOf } from './donors.js';
import { design as made } from './make.js';

const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const kilos = (kg) => (kg < 1 ? `${Number((kg * 1000).toPrecision(3))} g` : `${kg.toFixed(2)} kg`);
const near = (x, digits = 5) => Number(x.toFixed(digits));

// Why something stays closed: what it is only while nobody opens it.
const CLOSED = {
  bearing: 'Two hard rings with balls or rollers pressed in between: pulled apart, the balls fall out and the rings have dents.',
  esc: 'One board with its chips soldered on, in shrink tube. Taken off the board they are dead.', receiver: 'One board with its chips soldered on.',
  bec: 'One board with its chips soldered on.', pdb: 'A copper sheet between two of glass fibre. Cut it with a saw if you want less of it.',
  light: 'Diodes under poured resin.', wheel: 'Its tread is moulded or glued on the core and comes off only in shreds. Turn it thinner, drill it, bolt through it.',
  tank: 'One wound or drawn bottle, and it is under pressure. There is nothing in it but gas.', regulator: 'A spring, a pin and a seal, set at the maker\'s: opened, it lets the pressure of the bottle through.',
  valve: 'A coil on a needle that is ground into its seat. Opened, it leaks.', belt: 'Cords in rubber, one piece.', switch: 'Contacts moulded into nylon.', fuse: 'A strip of metal that melts once.',
};
const OTHER = {
  cell: 'A cell is foil, paste and solvent. Opened, it burns.', solid: 'It is one piece. Drill it, cut it, grind it, weld on it: steps on a part, or a cut in the item.',
  servo: 'A small motor, five gears as wide as a match and a board, in one box that is screwed through all of them. Apart they fit nothing else. Change what sits on its shaft, or take a joint drive: that one opens.',
  oilram: 'Rod, piston and seal are ground for each other. Opened, it leaks. Make one of your own: {make: \'ram\'}.', screwram: 'Screw and nut are ground together and the balls between them fall out.',
};

const piece = (word, name, spec, n = 1) => ({ word, name, spec, n });

/** The pieces of a row, or { why }. Masses add up to that of the row: what no piece has is `rest`, which goes to the scales. */
function recipe(row) {
  const of = row.id;
  if (row.kind === 'servo' && row.spec.torque) {
    return [piece('motor', 'flat brushless motor', { make: 'motor', of }), piece('gear', `gear ${row.spec.gear}:1 with the bearing of the flange`, { make: 'gearhead', of }), piece('board', 'controller with encoder', { make: 'controller', of })];
  }
  if (row.kind === 'gearmotor') return [piece('motor', 'motor', { make: 'motor', of }), piece('gear', `gear ${row.spec.ratio}:1`, { make: 'gearhead', of })];
  if (row.kind === 'battery' && !row.spec.bare && row.shape.form === 'softpack') return [piece('cell', 'cell', { make: 'cell', of }, row.spec.cells * row.spec.parallel)];
  return null;
}

export function insidesOf(id) {
  const row = COMPONENTS[id];
  if (!row) throw new Error(`There is no bought part "${id}". catalogue {"whole": "all"} lists whole robots and sets, catalogue {"search": "${id}"} looks through the store.`);
  const pieces = (row.closed ? [] : recipe(row) ?? []).map((p) => { const { component } = made({ ...p.spec, id: p.word, name: p.name }); return { ...p, mass: component.mass, price: component.price, component }; });
  if (!pieces.length) {
    const why = row.closed ?? (row.spec?.bare ? OTHER.cell : row.kind === 'servo' ? OTHER.servo : row.kind === 'ram' ? (row.spec.kind === 'electric' ? OTHER.screwram : OTHER.oilram)
      : row.kind === 'motor' ? `Rotor and stator come apart by hand, and alone neither turns. Its winding is yours to change: make a motor from its figures${row.spec.built ? `, {make: 'motor', type: '${row.spec.type}', ${Object.entries(row.spec.built).filter(([k]) => ['stator', 'slots', 'poles', 'turns', 'strands', 'wire', 'magnets', 'shaft'].includes(k)).map(([k, v]) => `${k}: ${JSON.stringify(v).replace(/"/g, '\'')}`).join(', ')}}` : ''}.`
        : CLOSED[row.kind] ?? OTHER.solid);
    return { id, pieces: [], rest: 0, why, sheet: `${id}, ${row.name}: stays in one piece. ${why}` };
  }
  const rest = near(row.mass - pieces.reduce((s, p) => s + p.n * p.mass, 0));
  const lines = pieces.map((p) => `  ${p.word}${p.n > 1 ? `, ${p.n} of them` : ''}: ${p.name}, ${kilos(p.mass)}, $${p.price}`);
  return { id, pieces, rest, why: null, sheet: [`${id}, ${row.name}, ${kilos(row.mass)}, $${row.price}. Opened it is`, ...lines, `  and ${kilos(rest)} of ${row.kind === 'battery' ? 'wrap, tape and leads' : 'housing and screws'}, which go to the scales.`,
    `take {whole: '${id}', keep: [${pieces.map((p) => `'${p.word}'`).join(', ')}]} opens a new one, take {whole: <id of the item>} the one that is in your design.`].join('\n') };
}

/**
 * Opens a bought part. In a design its pieces lie where it sat, in one line along its shaft, on the same link, and it is gone with its leads and its
 * drive: what it moved needs another. keep: words of the pieces ('motor'); without it all of them.
 */
export function openThing(design, { thing, keep, at } = {}) {
  const item = design?.items?.find((i) => i.id === thing), use = item?.use ?? thing;
  if (!COMPONENTS[use]) {
    const part = design?.parts?.[use];
    throw new Error(part?.make ? `${thing} is a ${part.make} of your own: change what it is made of, parts {${use}: {…}}.` : `${thing} is a part with a drawing of its own, in one piece. Change its code, or cut and drill it with steps.`);
  }
  const row = COMPONENTS[use], inside = insidesOf(use);
  if (inside.why) throw new Error(`${use} stays in one piece. ${inside.why}`);
  const words = keep === undefined || keep === 'all' ? inside.pieces.map((p) => p.word) : [keep].flat().map(String);
  const unknown = words.filter((w) => !inside.pieces.some((p) => p.word === w));
  if (unknown.length) throw new Error(`In a ${use} there is no ${list(unknown)}. There are ${list(inside.pieces.map((p) => p.word))}.`);
  const parts = {}, items = [], taken = new Set([...(design?.items ?? []).map((i) => i.id), ...Object.keys(design?.parts ?? {})]);
  const name = (wish) => { let out = wish; for (let n = 2; taken.has(out); n++) out = `${wish}_${n}`; taken.add(out); return out; };
  const along = turnY(item?.rot ?? [0, 0, 0]), across = turnZ(item?.rot ?? [0, 0, 0]), origin = item?.at ?? at ?? [0, 0, 60];
  let reach = -(row.size?.[1] ?? 40) / 2;
  for (const p of inside.pieces) {
    if (!words.includes(p.word)) continue;
    const part = name(`${use}-${p.word}`.replace(/[^\w-]/g, '')), size = p.component.size;
    parts[part] = { ...p.spec };
    const stack = p.n > 1;
    for (let i = 0; i < p.n; i++) {
      const y = stack ? 0 : reach + size[1] / 2, z = stack ? (i - (p.n - 1) / 2) * (size[2] + 0.2) : 0;
      items.push({ id: name(`${item?.id ?? use}_${p.word}${stack ? i + 1 : ''}`.replace(/[^\w-]/g, '_')), use: part, at: origin.map((c, k) => near(c + along[k] * y + across[k] * z, 2)), ...(item?.rot ? { rot: item.rot } : {}), ...(item?.link ? { link: item.link } : {}), note: `out of a ${use}` });
    }
    if (!stack) reach += size[1] + 4;
  }
  const sold = inside.pieces.filter((p) => !words.includes(p.word)), kg = near(inside.rest + sold.reduce((s, p) => s + p.n * p.mass, 0));
  const back = Math.round(sold.reduce((s, p) => s + p.n * scrapOf(p.component), 0) + inside.rest * 0.25), single = Math.round(inside.pieces.filter((p) => words.includes(p.word)).reduce((s, p) => s + p.n * p.price, 0));
  const bill = { donor: use, whole: row.price, back, net: row.price - back, single, pay: Math.min(single, row.price - back), minutes: row.kind === 'battery' ? 20 : 12, kept: words, sold: sold.map((p) => p.word) };
  const lost = item ? [...(design.drives ? Object.entries(design.drives).filter(([, d]) => d.from === thing).map(([id, d]) => `drive ${id}, so nothing moves ${d.to}`) : []), ...(design.wires ?? []).filter((w) => [w.from, w.to].some((e) => e.split('.')[0] === thing)).map((w) => `lead ${w.id}`)] : [];
  const receipt = [`${use} opened: ${list(inside.pieces.filter((p) => words.includes(p.word)).map((p) => `${p.n > 1 ? `${p.n} ` : ''}${p.name} (${kilos(p.mass)}${p.n > 1 ? ' each' : ''})`))}. $${bill.pay}${sold.length ? `, ${list(sold.map((p) => p.word))} sold` : ''}. ${kilos(kg)} to the scales.`,
    lost.length && `Gone with it: ${list(lost)}.`, 'The pieces lie one behind the other where it was. They are parts of yours now: move them, change what they are made of, build them in.'].filter(Boolean).join('\n');
  return { change: { ...(item ? { remove: [thing] } : {}), parts, items }, receipt, bill };
}

const RAD = Math.PI / 180;
/** Where local y and z of something turned by rot point: first about x, then y, then z. */
function turned([x, y, z], v) {
  const spin = ([a, b], deg) => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [a * c - b * s, a * s + b * c]; };
  let [p, q, r] = v;
  [q, r] = spin([q, r], x); [r, p] = spin([r, p], y); [p, q] = spin([p, q], z);
  return [p, q, r];
}
const turnY = (rot) => turned(rot, [0, 1, 0]), turnZ = (rot) => turned(rot, [0, 0, 1]);
