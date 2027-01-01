// How things are called and numbers written, the same everywhere. Everything about a robot is read from its model, so it works for any robot.
import { Vector3 } from 'three';
import { friendly, nameOf as spelled } from '../../look/names.js';

export const kg = (x) => (!Number.isFinite(x) ? '–' : x >= 0.9995 ? `${x < 100 ? x.toFixed(2) : Math.round(x).toLocaleString('en-US')} kg` : x < 0.00995 ? `${(x * 1000).toFixed(1)} g` : `${Math.round(x * 1000)} g`);
export const usd = (x) => (Number.isFinite(x) ? `$${Math.round(x).toLocaleString('en-US')}` : '–');
const two = (n) => String(n).padStart(2, '0');
export const clock = (s) => {
  const n = Math.max(0, Math.round(s)), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60;
  return h ? `${h}:${two(m)}:${two(n % 60)}` : `${m}:${two(n % 60)}`;
};
export const ago = (at) => {
  const m = (Date.now() - at) / 60e3;
  if (m < 1) return 'just now';
  if (m < 60) return `${Math.floor(m)} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return new Date(at).toDateString() === new Date(Date.now() - 864e5).toDateString() ? 'yesterday' : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
};
// ---- what the workshop says to a builder, for somebody who watches. The builder gets it with the ids of the parts, the places in millimetres and the
// very words to type; here the parts have the names a person would give them, and what is meant for the builder's hands is left out
const ORDERS = /^(add|give|connect|move|take|write|set|use|put|call|screw|either|or|fix|make|wire|turn|try|see|press|choose|name|leave|run|bring|tell|ask)\b/i, CODE = /[{}[\]=]|\b\w+\.\w*[a-z]\w*\b|\w+\(/;
export function plain(text, model) {
  const all = String(text ?? '').trim().split(/(?<=[.!?])\s+(?=[A-Z]|[a-z]\w* at \[)/), kept = [];
  all.forEach((s, k) => {
    const need = /^It needs (an? .+?)(?:,| along | through | wired |:|\.$)/.exec(s);
    if (need) return kept.push(`It needs ${need[1]}.`);
    if (k && (ORDERS.test(s) || CODE.test(s))) return;
    kept.push(s);
  });
  const short = kept.join(' ').replace(/\s*\((?:kind|drive type|type|use|see|for example|e\.g\.)\b[^)]*\)/g, '').replace(/,? (?:at|along|through|from|to) \[[^\]]*\]/g, '').replace(/\s*\[[^\]]*\]/g, '').replace(/ away in [xyz]\b/g, ' away').replace(/\s*\{[^}]*\}/g, '')
    .replace(/[:;,]+\s*(?=[.]|$)/g, '').replace(/^([\w -]+): (is|are|has|have|touches|touch|holds|hold) /, '$1 $2 ').replace(/\s+([.,:;])/g, '$1').replace(/[:;,]\s*$/, '.');
  return friendly(short, model).replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/([^.!?])$/, '$1.');
}

// In somebody's own sentence only what can be nothing else than the id of a part gets its name: rail_l, the left rail
export const named = (text, model) => String(text ?? '').replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g, (id) => spelled(id, model).toLowerCase());

export const Cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
const FEW = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
export const count = (n, one, many = `${one}s`) => `${FEW[n] ?? n} ${n === 1 ? one : many}`;

export const MATERIALS = {
  al7075: 'Aluminium 7075-T6', al6061: 'Aluminium 6061-T6', ar500: 'AR500 wear plate', s7: 'S7 shock steel', ti64: 'Titanium grade 5',
  pc: 'Polycarbonate', pa12: 'Nylon print', 'steel-4340': 'Steel 4340', 'steel-4130': 'Steel 4130', 'steel-mild': 'Steel',
  rubber: 'Rubber', cells: 'Lithium polymer', nylon66: 'Nylon', magnet: 'Neodymium', vinyl: 'Vinyl', abs: 'ABS', g10: 'Fibreglass',
  uhmw: 'UHMW plastic', tpu: 'Soft print', 'steel-s355': 'Structural steel S355', 'steel-dp800': 'Car body steel DP800',
};

// The name of a part as one says it: "Right weapon motor"
export const nameOf = (item) => (item ? Cap(item.label ?? item.name) : '');
export const itemOf = (model, id) => model.items.find((i) => i.id === id);
// The name of several alike: "Weapon motor"
const SIDE = /\b(front|back|rear|left|right|middle|upper|lower|lo|hi|lt|lb|rt|rb|[lr][a-d]|[a-d]|\d+(?!\s*V\b))\b\s*/gi;
// A bought thing whose label is only a scrap of its name ("half", "box") goes by its name: "Half shaft"
const kindOf = (item) => {
  const word = (item.label ?? item.name).replace(SIDE, '').trim(), own = item.kind === 'part' || item.kind === 'plate';
  if (!own && word && word.length < 6 && !/\s/.test(word) && item.name && item.name.toLowerCase().includes(word.toLowerCase())) { const whole = item.name.split(/,| of | from | with | \(/)[0].trim(); if (whole.length < 26) return Cap(whole); }
  return Cap(word || (item.label ?? item.name));
};

const POWER = new Set(['battery', 'switch', 'receiver', 'bec', 'tank', 'pdb', 'fuse', 'regulator', 'valve', 'starter']);
const ENGINE = new Set(['engine', 'clutch', 'gearbox', 'exhaust', 'radiator', 'fueltank', 'fuel']), OIL = new Set(['pump', 'valvebank', 'oiltank', 'hose', 'oil']);
const ROLLS = new Set(['wheel', 'track', 'rubbertrack', 'roller', 'halfshaft', 'wheelhub', 'strut', 'sprocket', 'tyre']), LOOKS = new Set(['light', 'sign', 'deco', 'sticker', 'figure']);
export const GROUPS = ['Weapon', 'Drive', 'Engine', 'Oil', 'Frame', 'Power', 'For looks'];
function groupOf(item, model) {
  const word = `${item.label ?? ''} ${item.name}`.toLowerCase(), link = model.links[item.link];
  if (item.looks || item.forLooks || LOOKS.has(item.kind)) return 'For looks';
  if (POWER.has(item.kind)) return 'Power';
  if (ENGINE.has(item.kind) && !(item.kind === 'clutch' && !model.items.some((i) => i.kind === 'engine'))) return 'Engine';
  if (OIL.has(item.kind)) return 'Oil';
  if (/weapon|rotor|drum/.test(word) && !link?.wheel && item.kind !== 'wheel') return 'Weapon';
  if (ROLLS.has(item.kind) || /\b(drive|wheel|axle|track)\b/.test(word) || link?.wheel || (model.drives ?? []).some((d) => d.from === item.id && model.links.find((l) => l.id === d.to)?.wheel)) return 'Drive';
  if (/weapon|rotor|disc|servo|hammer/.test(word) || (link && link.type !== 'frame') || ['motor', 'servo', 'ram', 'oilmotor'].includes(item.kind)) return 'Weapon';
  if (['gearmotor', 'esc', 'hub', 'bearing'].includes(item.kind) || /axle boss/.test(word)) return 'Drive';
  return 'Frame';
}
// [{ name: 'Weapon', mass, many, rows: [{ name, ids, mass }] }]: parts that do the same job are one line, the heaviest first
export function groupsOf(model) {
  const groups = new Map(GROUPS.map((g) => [g, new Map()]));
  for (const item of model.items) {
    if (item.sticker) continue;
    const rows = groups.get(groupOf(item, model)), key = `${kindOf(item)}|${item.kind}`;
    const row = rows.get(key) ?? { name: kindOf(item), ids: [], mass: 0 };
    row.ids.push(item.id);
    row.mass += item.mass;
    rows.set(key, row);
  }
  return [...groups].map(([name, rows]) => {
    const list = [...rows.values()].sort((a, b) => b.mass - a.mass);
    return { name, rows: list, mass: list.reduce((s, r) => s + r.mass, 0), many: list.reduce((s, r) => s + r.ids.length, 0) };
  }).filter((g) => g.rows.length);
}
export const alike = (model, id) => groupsOf(model).flatMap((g) => g.rows).find((r) => r.ids.includes(id)) ?? null;

// ---- the wires

// mm² of copper: small wires are counted in AWG, those of large machines come as '70mm2'
export const copper = (awg) => { const mm2 = /^([\d.]+)\s*mm/.exec(String(awg ?? '')); return mm2 ? Number(mm2[1]) : 0.01267 * 92 ** ((36 - (Number(awg) || 16)) / 19.5); };

const thing = (end) => String(end ?? '').split('.')[0];
export const wiresOf = (model) => (model.wires ?? []).filter((w) => w.from && w.to).map((w) => ({
  id: w.id, from: thing(w.from), to: thing(w.to), name: Cap(w.label ?? w.id), hose: w.kind === 'hose', signal: w.kind !== 'hose' && copper(w.awg ?? 20) < 0.4, path: w.path, awg: w.awg, od: w.od,
}));
// Where each thing stands in the plan of the wires, 0..1: what gives on the left, what is driven on the right, and between them, step by step,
// what the current goes through. A robot may have any number of each: { at: { id: [x, y] }, cols }
export function planOf(model) {
  const wires = wiresOf(model), ids = [...new Set(wires.flatMap((w) => [w.from, w.to]))].filter((id) => itemOf(model, id)), kind = Object.fromEntries(ids.map((id) => [id, itemOf(model, id).kind]));
  const DRIVEN = new Set(['motor', 'gearmotor', 'servo', 'ram', 'light', 'valve', 'valvebank', 'starter', 'pump']), strong = wires.filter((w) => !w.signal), near = (id, list = strong) => [...new Set(list.filter((w) => w.from === id || w.to === id).map((w) => (w.from === id ? w.to : w.from)))];
  // how many steps from a battery, over the thick wires
  const deep = {}, line = ids.filter((id) => kind[id] === 'battery');
  for (const id of line) deep[id] = 0;
  for (let k = 0; k < line.length; k++) for (const n of near(line[k])) if (deep[n] === undefined && !(DRIVEN.has(kind[line[k]]))) { deep[n] = deep[line[k]] + 1; line.push(n); }
  const col = (id) => (kind[id] === 'battery' ? 0 : DRIVEN.has(kind[id]) ? 3 : kind[id] === 'esc' ? 2 : 1), cols = [[], [], [], []];
  for (const id of ids) cols[col(id)].push(id);
  if (cols[1].length > 7 && cols[2].length < 3) { const late = cols[1].filter((id) => (deep[id] ?? 9) > 2); cols[1] = cols[1].filter((id) => !late.includes(id)); cols[2].push(...late); }
  // from the right to the left each thing goes to the height of what it feeds, then they make room for each other
  const at = {}, spread = (list, want) => { const s = [...list].sort((a, b) => (want(a) ?? 0.5) - (want(b) ?? 0.5)); s.forEach((id, k) => { at[id] = [0, s.length === 1 ? want(id) ?? 0.5 : (k + 0.5) / s.length]; }); };
  const mean = (id, list) => { const y = near(id, list).map((n) => at[n]?.[1]).filter((v) => v !== undefined); return y.length ? y.reduce((a, b) => a + b, 0) / y.length : undefined; };
  spread(cols[3], (id) => cols[2].indexOf(near(id).find((n) => cols[2].includes(n))) / Math.max(1, cols[2].length));
  for (const c of [2, 1, 0]) spread(cols[c], (id) => mean(id) ?? mean(id, wires));
  const used = cols.map((c, k) => k).filter((k) => cols[k].length);
  used.forEach((k, n) => { for (const id of cols[k]) at[id][0] = used.length > 1 ? n / (used.length - 1) : 0.5; });
  return { at, rows: Math.max(1, ...cols.map((c) => c.length)), cols: used.length };
}

export const sizeOf = (machine, ids) => machine.boxOf(ids).getSize(new Vector3()).toArray();

// Wins of the two against each other, of all fights that are remembered: { names, score }. When the same two builders have met with other machines as
// well, it is the builders who lead, and not a machine that has only just been built
export function standOf(fights, two) {
  const pair = (of, ids) => { const met = fights.filter((f) => ids.every((x) => of(f).includes(x))); return { met, score: ids.map((x) => met.filter((f) => f.winner != null && of(f)[f.winner] === x).length) }; };
  const robots = pair((f) => [f.a, f.b], two.map((x) => x.id)), who = two.map((x) => (x.house ? null : x.agent?.name ?? x.by)), makers = who.every(Boolean) && who[0] !== who[1] ? pair((f) => f.by ?? [], who) : null;
  return makers && makers.met.length > robots.met.length ? { names: who, score: makers.score } : { names: two.map((x) => x.name), score: robots.score };
}
