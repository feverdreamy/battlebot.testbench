// What the store has, from GET /catalogue: parts in groups, more of them where the match is built in the yard, and what is for looks
// (core/fun/list.js, with a picture of each in public/page). Shapes come one by one when they are first seen
import { FAMILIES, LOOKS } from '../../../core/fun/list.js';
import { catalogue, component } from '../system/data.js';
import { kg, usd } from '../system/words.js';

export const GROUPS = [
  { id: 'motors', name: 'Motors', also: 'engine drive turn spin', kinds: { motor: 'Motors', gearmotor: 'Geared motors', servo: 'Servos' } },
  { id: 'wheels', name: 'Wheels', also: 'tyre tire roll drive', kinds: { wheel: 'Wheels', hub: 'Hubs' } },
  { id: 'batteries', name: 'Batteries', also: 'power energy cell lipo pack', kinds: { battery: 'Batteries' } },
  { id: 'controllers', name: 'Controllers and switches', also: 'esc speed radio remote power cut link electronics wire', kinds: { esc: 'Controllers', receiver: 'Receivers', switch: 'Switches', fuse: 'Fuses', bec: 'Voltage regulators', pdb: 'Terminals' } },
  { id: 'shafts', name: 'Shafts and bearings', also: 'axle rod pin turn spin', kinds: { shaft: 'Shafts', bearing: 'Bearings', collar: 'Collars and rings' } },
  { id: 'belts', name: 'Belts, gears and clutches', also: 'drive chain cog teeth transmission', kinds: { belt: 'Belts', pulley: 'Pulleys', chain: 'Chains', sprocket: 'Sprockets', gear: 'Gears', clutch: 'Clutches', brake: 'Brakes' } },
  { id: 'rams', name: 'Rams and springs', also: 'cylinder piston air pneumatic flip lift push', kinds: { ram: 'Rams', tank: 'Air bottles', regulator: 'Regulators', valve: 'Valves', spring: 'Springs' } },
  { id: 'small', name: 'Small things', also: 'bolt screw nut magnet hinge lamp handle foam', kinds: { mount: 'Brackets and mounts', light: 'Lights', extra: 'Everything else' } },
];
// what only the yard sells: the server says how its shelves are called
const KINDS = {
  engine: 'Engines', starter: 'Starters', radiator: 'Radiators', fueltank: 'Fuel tanks', exhaust: 'Exhausts', clutch: 'Clutches', brake: 'Brakes', gearbox: 'Gearboxes', halfshaft: 'Half shafts', wheelhub: 'Hubs with brakes', strut: 'Springs', track: 'Tracks', roller: 'Rollers',
  pump: 'Pumps', valvebank: 'Valve banks', oiltank: 'Oil tanks', oilmotor: 'Oil motors', boom: 'Booms', bucket: 'Buckets', fork: 'Forks', drum: 'Drums', frame: 'Frames', section: 'Tube and channel', ballast: 'Weights', panel: 'Panels',
};
const spoken = { engines: 'Engines', gears: 'From engine to ground', oil: 'Oil', steelwork: 'Arms and steelwork', bodies: 'Car bodies' };
// Clutches and brakes are sold for small machines as well: there they lie with the belts, in the yard with what stands between engine and ground
const BOTH = ['clutch', 'brake'], has = (parts, kind) => parts.some((p) => p.kind === kind), without = (kinds) => Object.fromEntries(Object.entries(kinds).filter(([k]) => !BOTH.includes(k)));
const groupsOf = (sections, parts) => [...(has(parts, 'engine') ? GROUPS.map((g) => ({ ...g, kinds: without(g.kinds) })) : GROUPS), ...sections.filter((s) => s.yard).map((s) => ({ id: s.id === 'gears' ? 'driveline' : s.id, name: spoken[s.id] ?? s.name, also: s.say, yard: true, kinds: Object.fromEntries(s.kinds.filter((k) => has(parts, k) && (has(parts, 'engine') || !BOTH.includes(k))).map((k) => [k, KINDS[k] ?? k])) }))].filter((g) => Object.keys(g.kinds).length);
export const JOBS = [{ id: 'creatures', of: 'creature', name: 'Creatures' }, { id: 'lights', of: 'light', name: 'Lights and sound' }, { id: 'paint', of: 'graphics', name: 'Paint and signs' }];
const HIDDEN = new Set(['chef-hat', 'pin-up-kettle']);                             // nothing about cooking on the page
// how many stand beside and above each other in the picture of a family
const CELLS = { strips: [4, 3], lamps: [5, 4], screens: [4, 2], eyes: [5, 3], lasers: [3, 2], noise: [4, 2], air: [3, 2], mouths: [5, 4], ears: [4, 3], wings: [4, 2], tails: [4, 3], hides: [4, 3], hats: [5, 3], cloth: [4, 3], mascots: [4, 2], lettering: [4, 3], stickers: [5, 4], patterns: [5, 3], finishes: [5, 3], weather: [3, 2], trim: [5, 3], plates: [4, 2] };

let shelves = null;
// → { place, parts: [row with kind, name, price, mass, say, spec, size, group], groups }. The same as long as the server says the same
export async function stockOf() {
  const c = await catalogue();
  if (shelves?.from === c) return shelves;
  // what is only announced is not on a shelf: the server says why in `closed`
  const parts = Object.values(c.components).filter((p) => !p.closed), groups = groupsOf(c.sections, parts), of = new Map(groups.flatMap((g) => Object.keys(g.kinds).map((k) => [k, g.id])));
  // a kind nobody has a shelf for lies with the small things: nothing is kept quiet
  for (const p of parts) if (!of.has(p.kind)) { of.set(p.kind, 'small'); const g = groups.find((x) => x.id === 'small'); g.kinds = { ...g.kinds, [p.kind]: KINDS[p.kind] ?? p.kind }; }
  return (shelves = { from: c, place: c.place, groups, parts: parts.map((p) => ({ ...p, group: of.get(p.kind) })) });
}
// What there is only in the yard, in words
export const yardHas = (parts) => { const has = (kind) => parts.some((p) => p.yard && p.kind === kind), list = [has('engine') && 'engines', has('track') && 'tracks', has('pump') && 'oil', has('section') && 'steel', 'used parts'].filter(Boolean); return `${list.slice(0, -1).join(', ')}${list.length > 1 ? ' and ' : ''}${list.at(-1)}`; };
export const groupNow = (id) => (shelves?.groups ?? GROUPS).find((g) => g.id === id) ?? null;

// What it says about a thing is meant for agents: how it is asked for ("gap: mm between lamps") is left out
const plainly = (say) => (say ?? '').split(/(?<=[.!?]) /).filter((t) => !/^[\w ]{2,24}: /.test(t)).join(' ').replace(/[.\s]+$/, '');
export const LOOK_FAMILIES = FAMILIES.map((f) => {
  const [cols, rows] = CELLS[f.family] ?? [0, 0], family = { id: f.family, name: f.name, cols, rows, job: JOBS.find((j) => j.of === f.job)?.id ?? 'paint' };
  family.looks = f.ids.map((id, n) => { const l = LOOKS[id]; return { id, n, name: l.name, mass: l.grams / 1000, price: l.dollars, watts: l.watts, size: l.size, about: plainly(l.say), family }; }).filter((l) => !HIDDEN.has(l.id));
  return family;
});

// One part with its shape, kept for as long as the page is open; at most three are asked for at the same time
const shapes = new Map(), waits = [];
let asking = 0;
const next = () => { while (asking < 3 && waits.length) { const [id, ok, no] = waits.shift(); asking++; component(id).then(ok, no).finally(() => { asking--; next(); }); } };
export const shapeOf = (id, first = false) => { if (!shapes.has(id)) { const p = new Promise((ok, no) => { waits[first ? 'unshift' : 'push']([id, ok, no]); next(); }); p.catch(() => shapes.delete(id)); shapes.set(id, p); } return shapes.get(id); };
// How large some parts of the yard are is only known once they are drawn
export const measured = (p) => !(p.yard && p.size.every((x) => x === p.size[0]));
export async function measure(p) {
  const { mesh } = await shapeOf(p.id, true), v = decoded(mesh.v), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let k = 0; k < v.length; k++) { const c = k % 3; if (v[k] < lo[c]) lo[c] = v[k]; if (v[k] > hi[c]) hi[c] = v[k]; }
  p.size = hi.map((x, c) => x - lo[c]);
}
const decoded = (t) => { const raw = atob(t), out = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k); return new Float32Array(out.buffer); };

// "28 mm brushless gearmotor, 19:1" is written as two lines: what it is, and which one
export const nameOf = (p) => { const [a, ...b] = p.name.split(', '); return [a, b.join(', ')]; };
export const wide = (p) => (p.size[0] + p.size[1]) * 0.72, tall = (p) => (p.size[0] + p.size[1]) * 0.33 + p.size[2] * 0.92;

const n = (x, digits = 0) => Number(x).toLocaleString('en-US', { maximumFractionDigits: digits }), volts = (s) => (s.minV ? `${n(s.minV, 1)} to ${n(s.maxV, 1)} V` : s.maxV ? `up to ${n(s.maxV)} V` : null);
const amps = (s) => (s.amps ? `${n(s.amps, 2)} A${s.burst ? `, ${n(s.burst)} A for a moment` : ''}` : null), hold = (N) => (N ? `${n(N / 9.81, N < 98 ? 1 : 0)} kg` : null), Nm = (x) => (x ? `${n(x, x < 1 ? 2 : x < 20 ? 1 : 0)} N·m` : null), mm = (x) => (x ? `${n(x, 1)} mm` : null);
const best = (c) => { const [r, t] = c.reduce((a, b) => (b[1] > a[1] ? b : a)); return `${n(t)} N·m at ${n(r)} rpm`; }, power = (c) => { const [r, t] = c.reduce((a, b) => (b[0] * b[1] > a[0] * a[1] ? b : a)), kW = (r * t * Math.PI) / 30e3; return `${n(kW)} kW (${n(kW * 1.36)} hp)`; };
const FACTS = {
  motor: (s) => [['Speed', `${n(s.kv)} rpm for each volt`], ['Fastest', s.maxRpm && `${n(s.maxRpm)} rpm`], ['Current', s.contA && `${n(s.contA)} A, ${n(s.maxA)} A for a moment`], ['Shaft', mm(s.shaft)]],
  gearmotor: (s) => [['Speed', s.volts && `${n(s.rpmV * s.volts)} rpm at ${n(s.volts)} V`], ['Turns with', Nm(s.peakNm)], ['Current', `up to ${n(s.maxA, 1)} A`], ['Shaft', mm(s.shaft)]],
  servo: (s) => [['Turns with', Nm(s.Nm)], ['Speed', `${n(s.degPerSec)}° a second`], ['Voltage', `${n(s.volts, 1)} V`], ['Shaft', mm(s.shaft)]],
  battery: (s) => [['Voltage', `${n(s.volts, 1)} V, ${s.cells === 1 ? 'one cell' : `${s.cells} cells`}`], ['Holds', `${n(s.Ah * 1000)} mAh, ${n(s.Wh)} Wh`], ['Gives up to', `${n(s.amps)} A`], ['When it is pierced', s.burns ? 'burns' : 'does not burn']],
  esc: (s) => [['Current', amps(s)], ['Voltage', volts(s)], ['Motors', s.channels > 1 ? `${s.channels} at once` : 'one'], ['Runs backwards', s.reversible ? 'yes' : 'no']],
  receiver: (s) => [['Channels', n(s.channels)], ['Voltage', volts(s)]],
  bec: (s) => [['Gives', `${n(s.out ?? s.volts, 1)} V, ${n(s.amps, 1)} A`], ['From', volts(s)]],
  switch: (s) => [['Current', amps(s)], ['Voltage', volts(s)]], pdb: (s) => [['Current', amps(s)], ['Ways out', n(s.outputs)]],
  fuse: (s) => [['Current', `${n(s.amps)} A`], ['Voltage', volts(s)]], light: (s) => [['Voltage', volts(s)], ['Uses', `${n(s.watts, 1)} W`]],
  shaft: (s) => [['Thick', mm(s.d)], ['Hollow inside', mm(s.bore)], ['Longest piece', mm(s.maxCut)], ['Bends at', Nm(s.yieldNm)]],
  bearing: (s) => [['Inside', mm(s.d)], ['Outside', mm(s.od)], ['Carries', hold(s.C0)], ['Fastest', s.maxRpm && `${n(s.maxRpm)} rpm`]],
  hub: (s) => [['For a shaft of', mm(s.d)], ['Holds', Nm(s.holdNm)], ['Slips at', Nm(s.slips)], ['Screws', s.holes && `${s.holes} × ${s.bolt}`]],
  collar: (s) => [['For a shaft of', mm(s.d)], ['Holds', hold(s.holdN)]],
  belt: (s) => [['Wide', mm(s.w)], ['Pulls', hold(s.maxN)]], chain: (s) => [['Pulls', hold(s.maxN)], ['One link', mm(s.linkMm)]],
  pulley: (s) => [['Teeth', s.slick ? null : n(s.teeth)], ['Hole', mm(s.bore)], ['Holds', Nm(s.holdNm)]], sprocket: (s) => [['Teeth', n(s.teeth)], ['Hole', mm(s.bore)], ['Holds', Nm(s.holdNm)]],
  gear: (s) => [['Teeth', n(s.teeth)], ['Module', n(s.module, 1)], ['Hole', mm(s.bore)], ['Holds', Nm(s.holdNm)]],
  wheel: (s) => [['Across', mm(s.radius * 2)], ['Wide', mm(s.width)], ['Grip', n(s.grip, 2)], ['Hole', mm(s.bore)]],
  spring: (s) => [['Pushes up to', hold(s.maxN)], ['Turns with', Nm(s.maxNm)], ['Travel', mm(s.travel)]],
  ram: (s) => [['Pushes', hold(s.N)], ['Stroke', mm(s.stroke)], ['Pressure', s.bar && `${n(s.bar)} bar`]],
  tank: (s) => [['Holds', `${n(s.litres, 2)} l`], ['Pressure', `${n(s.bar)} bar`]], regulator: (s) => [['Takes in', `${n(s.maxIn)} bar`], ['Lets out', `${n(s.out)} bar`]],
  valve: (s) => [['Opening', mm(s.orifice)], ['Opens in', s.ms && `${n(s.ms)} ms`], ['Pressure', s.maxBar && `up to ${n(s.maxBar)} bar`]],
  mount: (s) => [['Holds a pipe of', mm(s.holds)], ['Screws', s.bolt], ['Carries', hold(s.holdN)]],
  engine: (s) => [['Strongest', best(s.curve)], ['Power', power(s.curve)], ['Fastest', `${n(s.maxRpm)} rpm`], ['Burns', s.fuel], ['Size', `${n(s.litres, 1)} litres`]],
  starter: (s) => [['Voltage', `${n(s.volts)} V`], ['Current', `${n(s.amps)} A`], ['Runs for', `${n(s.seconds)} seconds at most`]], radiator: (s) => [['Takes away', `${n(s.kW)} kW of heat`], ['Its fan uses', `${n(s.watts)} W at ${n(s.volts)} V`]],
  fueltank: (s) => [['Holds', `${n(s.holds)} litres`], ['Filled with', s.litres && `${n(s.litres)} litres`]], exhaust: (s) => [['Gets as hot as', s.hotC && `${n(s.hotC)} °C`]], clutch: (s) => [['Holds', Nm(s.Nm)]],
  gearbox: (s) => [['Gears', `${s.ratios.map((x) => n(x, 2)).join(', ')}`], ['Backwards', s.reverse && n(s.reverse, 2)], ['And then', s.final && n(s.final, 2)], ['Carries', Nm(s.Nm)]],
  halfshaft: (s) => [['Carries', Nm(s.Nm)], ['Bends up to', s.angle && `${n(s.angle)}°`]], wheelhub: (s) => [['Carries', hold(s.carryN)], ['Its brake holds', Nm(s.brakeNm)], ['Wheel studs', s.studs && `${s.studs} on ${n(s.pcd)} mm`]],
  strut: (s) => [['Gives', s.rate && `${n(s.rate)} N for each mm`], ['Travel', mm(s.travel)]], track: (s) => [['Wide', mm(s.w)], ['Links', s.links && `${s.links}, ${n(s.pitch)} mm each`], ['Tears at', hold(s.breakN)]], roller: (s) => [['Carries', hold(s.carryN)], ['Across', mm(s.radius * 2)]],
  pump: (s) => [['Moves', `${n(s.ccm)} cm³ a turn`], ['Pressure', `up to ${n(s.bar)} bar`], ['Fastest', `${n(s.maxRpm)} rpm`]], valvebank: (s) => [['Ways', n(s.ways)], ['Lets through', `${n(s.lMin)} litres a minute`], ['Pressure', `up to ${n(s.bar)} bar`], ['Opens in', `${n(s.ms)} ms`]],
  oiltank: (s) => [['Holds', `${n(s.holds)} litres`], ['Filled with', s.litres && `${n(s.litres)} litres`]], oilmotor: (s) => [['Turns with', Nm(s.Nm)], ['Fastest', `${n(s.maxRpm)} rpm`], ['Pressure', `up to ${n(s.bar)} bar`]],
  boom: (s) => [['Its steel is', mm(s.plate)]], bucket: (s) => [['Its steel is', mm(s.plate)], ['Teeth', n(s.teeth)]], fork: (s) => [['Breaks at', hold(s.breakN)]], drum: (s) => [['Fastest', `${n(s.maxRpm)} rpm`], ['Shaft', mm(s.d)]],
  frame: (s) => [['Its steel is', mm(s.sheet)]], panel: (s) => [['Its steel is', mm(s.sheet)]], section: (s) => [['Its steel is', mm(s.t)], ['Bends at', Nm(s.bendNm)], ['A metre weighs', `${n(s.kgPerM, 1)} kg`]],
  extra: (s) => [['Current', amps(s)], ['Voltage', s.volts ? `${n(s.volts, 1)} V` : volts(s)], ['Longest piece', mm(s.maxCut)], ['Holds', hold(s.holdN ?? s.pullN)]],
};
export const numbersOf = (p) => { try { return [...(FACTS[p.kind]?.(p.spec) ?? []), ...(p.spec.wear ? [['Used', p.spec.wear < 0.25 ? 'a little' : p.spec.wear < 0.42 ? 'for years' : 'very worn']] : [])].filter(([, v]) => v && !/NaN|undefined|null/.test(v)); } catch { return []; } };
export const cost = (x) => (x < 10 && x % 1 ? `$${x.toFixed(2)}` : usd(x));            // a ring for 40 cents is not free
export const weight = (p) => (p.mass < 0.0001 ? 'weighs nothing' : kg(p.mass).replace('.0 g', ' g'));

// Every word of a question has to begin a word in its kind, its name, its group or the first sentence about it: kind before name before group before the rest.
// "strong motor", "cheap wheel": the first word says in which order. When nothing fits: the group that comes nearest
const ORDER = { strong: (p, s) => -(s.peakNm ?? s.Nm ?? (s.kv ? (9.55 * s.maxA) / s.kv : s.amps ?? s.holdN ?? s.maxN ?? s.N ?? 0)), fast: (p, s) => -(s.maxRpm ?? s.degPerSec ?? 0), cheap: (p) => p.price, light: (p) => p.mass, heavy: (p) => -p.mass };
const stem = (w) => (w.length > 3 ? w.replace(/(ies|es|y|s)$/, '') : w), kindOf = (groups) => Object.fromEntries(groups.flatMap((g) => Object.entries(g.kinds).map(([k, label]) => [k, { label, group: g.name, also: g.also }])));
export function find(text, { parts, groups }, families) {
  const KIND = kindOf(groups);
  let words = text.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const how = words.length > 1 ? ORDER[words[0]] : null;
  words = words.slice(how ? 1 : 0).map(stem);
  if (!words.length) return { parts: [], looks: [], near: [] };
  const has = (...t) => { const s = ' ' + t.join(' ').toLowerCase().replace(/[^a-z0-9.]+/g, ' '); return words.every((w) => s.includes(' ' + w)); };
  const rank = (p) => { const k = KIND[p.kind]; return stem(k.label.toLowerCase()) === words.join(' ') ? 0 : has(k.label, p.name) ? 1 : has(k.group, k.label, p.name) ? 2 : has(k.group, k.label, k.also, p.name, (p.say ?? '').split('.')[0]) ? 3 : 9; };
  const met = parts.map((p) => [rank(p), how?.(p, p.spec) ?? 0, p]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1] - b[1]), sure = met.filter(([r]) => r < 3);
  const near = groups.filter((g) => { const t = `${g.name} ${g.also} ${Object.values(g.kinds).join(' ')}`.toLowerCase().split(/\W+/); return words.some((w) => t.some((x) => x.length > 2 && (x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4))))); });
  return { near, parts: (sure.length ? sure : met).map(([, , p]) => p), looks: families.flatMap((f) => f.looks.filter((l) => has(l.name, f.name, 'for looks'))) };
}
// Which shelf a part comes from, for whoever wants to lead there: app.go({ at: 'store', id: shelfOf(part), tab: part.id })
export const shelfOf = (p) => (shelves?.groups ?? GROUPS).find((g) => g.kinds[p.kind])?.id ?? 'small';
