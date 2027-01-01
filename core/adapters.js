/*
 * Faces and what goes between two that do not fit.
 *
 *   KEYS                         { key: { say, kind: 'flange' | 'shaft' | 'pin' | 'other', … } }: every word a `mounts[].key` may be
 *   adapter({ a, b, length, stub, material }, materials)   what `make: 'adapter'` works out: { form, mass, price, spec, mounts, … }
 *   fitsFor(what, limits?)       text for `catalogue {fits: 'eng-petrol-1200.bell'}`: what goes on directly, then what with an adapter
 *   partners(what)               the same as data: [{ id, face | port, how: 'direct' | 'adapter' | 'hose' | 'cable', with }]
 *
 * An adapter has face `a` at its -Y end and `b` at +Y. A shaft key is a sleeve that goes over a shaft; with stub: 'a', 'b' or 'ab'
 * it is a stub that goes into a bore. It is as strong as its weakest place, and says which one that is.
 */
import { COMPONENTS } from './catalog.js';

const { PI, max, min } = Math;
const clean = (x) => Math.round(x * 100) / 100 + 0;

const flange = (od, hole, n, pcd, bolt, say) => ({ kind: 'flange', od, hole, n, pcd, bolt, say });
const shaft = (d, how, say) => ({ kind: 'shaft', d, how, say });
export const KEYS = {
  'SAE-J': flange(320, 176, 6, 296, 'M10', 'bell of a car engine, 320 mm, six M10'),
  'SAE-3': flange(280, 168, 8, 256, 'M10', 'bell of a small diesel, 280 mm, eight M10'),
  'crank-6x64': flange(84, 45, 6, 64, 'M8', 'end of a car crankshaft, six M8 on 64 mm'),
  'flange-100': flange(100, 38, 4, 80, 'M10', 'cardan flange, 100 mm, four M10'), 'flange-120': flange(120, 46, 8, 101, 'M10', 'cardan flange, 120 mm, eight M10'), 'flange-140': flange(140, 52, 8, 120, 'M10', 'motor flange, 140 mm, eight M10'),
  'hub-4x100': flange(140, 57, 4, 100, 'M12', 'car wheel, four M12 on 100 mm'), 'hub-5x118': flange(160, 71, 5, 118, 'M14', 'van wheel, five M14 on 118 mm'), 'hub-6x205': flange(256, 152, 6, 205, 'M16', 'forklift wheel, six M16 on 205 mm'),
  'hub-8x203': flange(256, 152, 8, 203, 'M18', 'tractor wheel, eight M18 on 203 mm'), 'hub-10x225': flange(280, 176, 10, 225, 'M22', 'truck wheel, ten M22 on 225 mm'), 'hub-10x335': flange(400, 281, 10, 335, 'M22', 'truck wheel, ten M22 on 335 mm'),
  'pump-2x': flange(128, 36, 2, 106, 'M10', 'gear pump, two M10'), 'exhaust-45': flange(86, 41, 2, 64, 'M8', 'exhaust flange, 45 mm pipe'), 'starter-12': flange(92, 66, 2, 78, 'M10', 'starter of a car'),
  'ring-480': flange(470, 320, 18, 440, 'M12', 'slewing ring, eighteen M12'), 'track-9x200': flange(230, 176, 9, 200, 'M12', 'track motor, nine M12'), 'slew-8x210': flange(250, 150, 8, 210, 'M12', 'slewing motor, eight M12'),
  ...Object.fromEntries([17, 21, 22, 23, 24, 30, 32, 35, 52].map((n) => [`spline-${n}`, shaft({ 17: 32, 21: 21, 22: 25, 23: 30, 24: 32, 30: 45, 32: 48, 35: 50, 52: 78 }[n], 'splined', `spline with ${n} teeth`)])),
  ...Object.fromEntries([20, 25, 40, 50, 60, 100].map((d) => [`key-${d}`, shaft(d, 'keyed', `${d} mm shaft with a key`)])),
  'square-30': shaft(30, 'square', 'square shaft, 30 mm'), 'hex-57': shaft(57, 'hexagonal', 'hexagon shaft, 57 mm'), 'taper-35': shaft(35, 'tapered', 'tapered shaft, 35 mm, with a key and a nut'),
  ...Object.fromEntries([25, 30, 35, 40, 45, 50, 60, 70, 80].map((d) => [`pin-${d}`, { kind: 'pin', d, say: `pin, ${d} mm` }])),
  'pinion-m8': { kind: 'mesh', say: 'teeth of module 8' }, 'track-48': { kind: 'mesh', say: 'track with 48 mm pitch' }, jic: { kind: 'other', say: 'screwed end of an oil hose' },
  'strut-12': { kind: 'other', say: 'foot of a car strut, two M12' }, 'strut-top': { kind: 'other', say: 'top of a car strut, three M8' }, 'ball-18': { kind: 'other', say: 'ball joint of a car, 18 mm' },
  'forks-fem2': { kind: 'other', say: 'carriage for forks, class 2' }, 'mast-ram': { kind: 'other', say: 'seat of the lifting ram' }, 'door-hinge': { kind: 'other', say: 'hinge of a car door' }, 'bonnet-hinge': { kind: 'other', say: 'hinge of a lid' },
  'weight-rail': { kind: 'other', say: 'rail for tractor weights' }, 'cut-end': { kind: 'other', say: 'cut end, to be welded' }, plate: { kind: 'other', say: 'flat foot, bolted or strapped to any plate' },
};

const BOLT_AREA = { M8: 36.6, M10: 58, M12: 84.3, M14: 115, M16: 157, M18: 192, M22: 303 };       // mm2 in the thread
export const shaftNm = (d, yieldMPa = 750) => (0.577 * yieldMPa * PI * d ** 3) / 16e3;

/** What a face passes on, N m, and why no more. */
function strength(key, row, stub) {
  const k = KEYS[key];
  if (k.kind === 'flange') { const nm = (k.n * 0.6 * 800 * BOLT_AREA[k.bolt] * (k.pcd / 2)) / 1000 * 0.35; return [nm, `the ${k.n} ${k.bolt} at ${key}`]; }      // held by friction and a third of their shear
  const keyed = k.how === 'keyed' || k.how === 'tapered' ? 0.62 : 0.85;
  return stub ? [shaftNm(k.d, row.yield) * keyed, `the stub at ${key}`] : [shaftNm(k.d, 750) * keyed, `the ${k.how} ${k.d} mm at ${key}`];
}

export function adapter({ a, b, length = 60, stub = '', material = 'steel-4340' }, materials) {
  for (const [side, key] of [['a', a], ['b', b]]) {
    if (!['flange', 'shaft'].includes(KEYS[key]?.kind)) throw new Error(`${side}: "${key ?? ''}" is no face an adapter can have. It takes ${Object.entries(KEYS).filter(([, k]) => ['flange', 'shaft'].includes(k.kind)).map(([id]) => id).join(', ')}.`);
  }
  const row = materials[material]; if (!row || row.family !== 'steel') throw new Error(`material: an adapter is turned from steel, not from ${row?.name ?? `"${material}"`}.`);
  const sides = [a, b].map((key, i) => ({ key, ...KEYS[key], stub: String(stub).includes('ab'[i]) }));
  // Outside radius, inside radius and thickness of each end
  const ends = sides.map((s) => (s.kind === 'flange' ? { R: s.od / 2, r: s.hole / 2, t: max(14, s.od * 0.055) }
    : s.stub ? { R: s.d / 2, r: 0, t: max(30, s.d * 1.2) } : { R: s.d * 0.82 + 6, r: s.d / 2, t: max(30, s.d * 1.2) }));
  const least = Math.ceil(ends[0].t + ends[1].t + (sides.every((s) => s.kind === 'flange') ? 24 : 4));
  if (!(length >= least && length <= 600)) throw new Error(`length: ${length} mm. Between ${a} and ${b} it takes ${least} to 600 mm.`);
  const neck = min(...ends.map((e, i) => (sides[i].kind === 'flange' ? sides[i].pcd / 2 - 22 : e.R))); const inner = min(...ends.map((e) => e.r), neck - 9);
  const [y0, y1] = [-length / 2, length / 2]; const [ta, tb] = ends.map((e) => e.t);
  const flat = sides.map((s) => (s.kind === 'flange' ? { n: s.n, pcd: s.pcd, d: Number(s.bolt.slice(1)) } : null));
  const shape = { form: 'adapter', l: length, a: { R: clean(ends[0].R), r: clean(ends[0].r), t: clean(ta), holes: flat[0] }, b: { R: clean(ends[1].R), r: clean(ends[1].r), t: clean(tb), holes: flat[1] }, neck: clean(neck), inner: clean(max(0, inner)) };
  const ringOf = (R, r, t) => PI * (R * R - r * r) * t; const volume = ringOf(ends[0].R, ends[0].r, ta) + ringOf(ends[1].R, ends[1].r, tb) + ringOf(neck, max(0, inner), length - ta - tb);
  const mass = (volume / 1e6) * row.density;
  const [nm, weak] = sides.map((s) => strength(s.key, row, s.stub)).concat([[shaftNm(2 * neck, row.yield) * (1 - (max(0, inner) / neck) ** 4), 'its neck']]).sort((p, q) => p[0] - q[0])[0];
  const price = Math.round(min(480, max(120, 90 + mass * row.price * 1.8 + max(ends[0].R, ends[1].R) * 0.75)));
  const sleeve = sides.find((s) => s.kind === 'shaft' && !s.stub); const holdNm = clean(nm);
  const spec = { a, b, holdNm, ...(sleeve ? { d: sleeve.d } : {}), od: clean(2 * max(ends[0].R, ends[1].R)), w: length, ...(sides.some((s) => s.kind === 'flange') && sleeve ? { pcd: sides.find((s) => s.kind === 'flange').pcd, holes: sides.find((s) => s.kind === 'flange').n, bolt: sides.find((s) => s.kind === 'flange').bolt } : {}) };
  const mounts = sides.map((s, i) => ({ id: 'ab'[i], type: s.kind === 'flange' ? 'flange' : s.stub ? 'shaft' : 'bore', key: s.key, at: [0, i ? y1 : y0, 0], dir: [0, i ? 1 : -1, 0] }));
  // Between a shaft and a wheel it is a hub, between two shafts a coupling: the mechanics know both.
  const kind = sleeve && spec.pcd ? 'hub' : sides.every((s) => s.kind === 'shaft') ? 'coupling' : 'adapter';
  return { kind, shape, mass, price, material, tough: 5000 + mass * 900, shock: 20000, spec: kind === 'coupling' ? { ...spec, d: sides[0].d, d2: sides[1].d, bores: sides.map((s) => s.d) } : spec, mounts, weak,
    title: `Adapter from ${KEYS[a].say} to ${KEYS[b].say}` };
}

// ---- what fits what ------------------------------------------------------------------------------------------------------------

const HOSE = { oil: 'oil-12', fuel: 'fuel-8', water: 'water-20' };
// Where a pipe goes on to: from the group and port one asks for to the groups and ports that it wants
const NEXT = [
  ['pump.out', 'valve.P'], ['pump.in', 'oiltank.out'], ['valve.T', 'oiltank.back'], ['valve.A1', 'ram.A'], ['valve.B1', 'ram.B'], ['valve.A1', 'oilmotor.A'], ['valve.B1', 'oilmotor.B'], ['oilmotor.drain', 'oiltank.back'],
  ['engine.fuel', 'fuel.out'], ['engine.water_out', 'radiator.in'], ['engine.water_in', 'radiator.out'],
];
const plain = (word) => word.replace(/\d+$/, '');
const groupOf = (row) => row.spec?.group ?? row.kind;
// What turns and what is turned: an adapter between two of the same makes no sense
const TURNS = new Set(['engine', 'clutch', 'motor', 'gearmotor', 'evmotor', 'oilmotor', 'gearbox', 'shaft']);
const TURNED = new Set(['clutch', 'gearbox', 'pump', 'hub', 'wheel', 'drum', 'shaft', 'halfshaft']);
const opposite = { shaft: 'bore', bore: 'shaft' };

function read(what) {
  const text = String(what ?? ''); const at = text.lastIndexOf('.'); const id = at < 0 ? text : text.slice(0, at); const face = at < 0 ? null : text.slice(at + 1);
  const row = COMPONENTS[id];
  if (!row) throw new Error(`The store has no "${id}". Ask like {fits: 'eng-petrol-1200.bell'}.`);
  const faces = (row.mounts ?? []).map((m) => m.id); const ports = Object.keys(row.ports ?? {});
  if (!face || ![...faces, ...ports].includes(face)) throw new Error(`${id} has ${faces.length ? `the faces ${faces.join(', ')}` : 'no faces'}${ports.length ? ` and the ports ${ports.join(', ')}` : ''}. Ask like {fits: '${id}.${faces[0] ?? ports[0]}'}.`);
  return { row, face: row.mounts?.find((m) => m.id === face) ?? null, port: row.ports?.[face] ?? null, name: face };
}

export function partners(what, { suits } = {}) {
  const { row, face, port, name } = read(what);
  const sold = Object.values(COMPONENTS).filter((r) => r.id !== row.id && !r.scrap && (!suits || !r.suits || (r.suits[0] <= suits && suits <= r.suits[1])));
  const out = [];
  if (face) {
    for (const other of sold) for (const m of other.mounts ?? []) {
      if (m.key !== face.key || m.key === 'plate' || groupOf(other) === groupOf(row) || (opposite[face.type] && m.type !== opposite[face.type])) continue;
      out.push({ id: other.id, face: m.id, how: 'direct', with: face.key });
    }
    const turns = ['shaft', 'bore'].includes(face.type) || ['bell', 'crank', 'wheel', 'hub'].includes(face.id);
    if (['flange', 'shaft'].includes(KEYS[face.key]?.kind) && turns) for (const other of sold) for (const m of other.mounts ?? []) {
      if (m.key === face.key || !['flange', 'shaft'].includes(KEYS[m.key]?.kind) || out.some((o) => o.id === other.id) || groupOf(other) === groupOf(row) || !((TURNS.has(groupOf(row)) && TURNED.has(groupOf(other))) || (TURNED.has(groupOf(row)) && TURNS.has(groupOf(other)))) || !['shaft', 'bore'].includes(m.type) && !['bell', 'hub', 'wheel'].includes(m.id)) continue;
      out.push({ id: other.id, face: m.id, how: 'adapter', with: { make: 'adapter', a: face.key, b: m.key } });
    }
  }
  if (port && HOSE[port.type]) {
    const mine = `${groupOf(row)}.${plain(name)}`;
    const goals = NEXT.flatMap(([a, b]) => [[a, b], [b, a]]).filter(([a]) => a.split('.')[0] === groupOf(row) && plain(a.split('.')[1]) === plain(name)).map(([, b]) => b.split('.'));
    for (const other of sold) for (const [group, p] of goals) if (groupOf(other) === group && other.ports?.[p] && !out.some((o) => o.id === other.id && o.port === p)) out.push({ id: other.id, port: p, how: 'hose', with: HOSE[port.type], mine });
  }
  if (port && ['battery', 'phase', 'dc'].includes(port.type)) {
    const goal = port.type === 'phase' ? (row.kind === 'esc' ? ['leads'] : ['motor']) : row.kind === 'battery' ? ['in'] : row.kind === 'starter' ? ['out'] : ['out', 'in'].filter((p) => p !== name);
    for (const other of sold.filter((r) => r.yard === row.yard)) for (const p of goal) {
      const q = other.ports?.[p]; if (!q || other.kind === row.kind || (port.type === 'phase') !== (q.type === 'phase') || (q.pads !== port.pads)) continue;
      if (row.kind === 'battery' && other.kind !== 'switch') continue;
      out.push({ id: other.id, port: p, how: 'cable', with: (port.max ?? 0) > 300 ? '70mm2' : (port.max ?? 0) > 120 ? '35mm2' : null });
    }
  }
  return out;
}

export function fitsFor(what, limits) {
  const { face, port, name, row } = read(what); const all = partners(what, limits); const say = (o) => { const r = COMPONENTS[o.id]; return `  ${o.id}.${o.face ?? o.port}: ${r.name}, ${r.mass} kg, $${r.price}${r.closed ? `. Not for sale: ${r.closed}` : ''}`; };
  const group = (how) => all.filter((o) => o.how === how); const lines = [`${what}: ${face ? KEYS[face.key]?.say ?? face.key : `${port.type}, ${port.pads} pole${port.pads > 1 ? 's' : ''}`}`];
  if (group('direct').length) lines.push(face.key.startsWith('pin') ? 'Goes on with a pin of that size:' : 'Goes on as it is:', ...group('direct').map(say));
  for (const awg of new Set(group('hose').map((o) => o.with))) lines.push(`With a hose, wire {from: '…${name}', to: …, awg: '${awg}'}:`, ...group('hose').filter((o) => o.with === awg).map(say));
  if (group('cable').length) lines.push(`With a cable${group('cable')[0].with ? `, awg: '${group('cable')[0].with}'` : ''}:`, ...group('cable').map(say));
  if (group('adapter').length) lines.push('With an adapter between, made in the workshop ($120 to $480):', ...group('adapter').slice(0, 14).map((o) => `${say(o)}   {make: 'adapter', a: '${o.with.a}', b: '${o.with.b}', length: …}`));
  if (face?.key === 'plate') lines.push('Bolts or straps to any plate, tube or section you make.');
  if (lines.length === 1) lines.push(`Nothing in the store goes there. ${face && ['flange', 'shaft'].includes(KEYS[face.key]?.kind) ? `Make a part with ${KEYS[face.key].say}, or {make: 'adapter', a: '${face.key}', b: …}.` : `${row.id} has other faces and ports: ${[...(row.mounts ?? []).map((m) => m.id), ...Object.keys(row.ports ?? {})].filter((x) => x !== name).join(', ')}.`}`);
  return lines.join('\n');
}
