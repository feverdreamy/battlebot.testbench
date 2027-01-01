// What a job is called: for captions, for the text film and for whoever reads the log. Plain words, no ids where there are names.

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function listed(list, most = 3) {
  const some = [...new Set(list)];
  if (some.length > most + 1) return `${some.slice(0, most).join(', ')} and ${some.length - most} more`;
  return some.length < 2 ? some[0] ?? '' : `${some.slice(0, -1).join(', ')} and ${some.at(-1)}`;
}

export const the = (label) => (/^(the|a|an|its) /.test(label) ? label : `the ${label}`);

const MATERIALS = [
  [/^al7075/, '7075 aluminium'], [/^al/, 'aluminium'], [/^ti/, 'titanium'], [/^ar500/, 'AR500'], [/^s7/, 'S7 tool steel'], [/^maraging/, 'maraging steel'], [/^steel|^spring-steel/, 'steel'], [/^mg/, 'magnesium'],
  [/^cfrp|carbon/, 'carbon fibre'], [/^g10/, 'glass fibre'], [/^uhmw/, 'UHMW'], [/^pc$/, 'polycarbonate'], [/^tpu/, 'TPU'], [/^pla/, 'PLA'], [/^petg/, 'PETG'], [/^nylon/, 'nylon'], [/^delrin/, 'Delrin'], [/^foam/, 'foam'],
  [/^ply/, 'plywood'], [/^oak/, 'oak'], [/^vinyl/, 'vinyl'], [/^rubber/, 'rubber'], [/^brass/, 'brass'], [/^tungsten/, 'tungsten'],
];
const material = (id) => (id ? MATERIALS.find(([re]) => re.test(id))?.[1] ?? id.replaceAll('_', ' ') : 'stock');

// "the left wheel, the right wheel and 6 more"
const things = (load) => (load.length > 4 ? `${count(load.length, 'thing')}: ${listed(load.map((w) => w.name.replace(/^the /, '')), 5)}` : listed(load.map((w) => the(w.name)), 4));

const FIX = {
  bolts: (list) => { const n = list.reduce((s, f) => s + f.n, 0), size = new Set(list.map((f) => f.size)); return `${n > 1 ? `${n} × ` : 'one '}${size.size === 1 && list[0].size ? list[0].size : count(n, 'bolt').replace(/^\d+ /, '')}`; },
  weld: () => 'a weld', glue: () => 'epoxy', press: () => 'a press fit', clamp: () => 'a set screw', strap: () => 'straps', rubber: () => 'rubber mounts', pins: () => 'pins at both ends',
};
const VERB = { bolts: 'bolts', weld: 'welds', glue: 'glues', press: 'presses', clamp: 'clamps', strap: 'straps', rubber: 'sets', pins: 'hangs' };

function grouped(fixes) {
  const out = new Map();
  for (const f of fixes) out.set(f.type, [...(out.get(f.type) ?? []), f]);
  return [...out];
}

const fix = (fixes) => listed(grouped(fixes).map(([type, list]) => FIX[type](list)), 4);

// "bolts the left wall to the deck (6 × M4)"
function fit(view, item, fixes, where, { cover = false, rides = null, alone = false } = {}) {
  const name = the(item.label), onto = (list) => listed([...new Set(list.map((f) => (f.a === item.id ? f.b : f.a)).filter(Boolean))].map((id) => the(view.items.get(id).label)), 2);
  if (item.sticker) return `sticks ${name} on and rubs it down`;
  const jig = where === 'robot' ? '' : ', on the jig';
  if (rides) return `slides ${name} onto ${rides.kind === 'shaft' ? '' : 'the shaft of '}${the(rides.label)}${jig}`;
  if (alone) return `holds ${name} up with a stand: there is nothing to fix it to yet`;
  if (!fixes.length) return `${cover ? 'closes it: lays' : where === 'robot' ? 'sets' : 'lays'} ${name} ${where === 'robot' ? 'in its place' : 'on the jig'}`;
  const [[type, list], ...more] = grouped(fixes).sort((a, b) => b[1].length - a[1].length);
  const how = type === 'bolts' || more.length ? ` (${fix(fixes)})` : '';
  const verb = cover ? `closes it: ${VERB[type]}` : VERB[type], to = type === 'pins' ? 'on its pins' : type === 'press' ? `into ${onto(list)}` : type === 'rubber' ? `on rubber on ${onto(list)}` : `to ${onto(list)}`;
  return `${verb} ${name} ${to}${more.length && more.some(([, l]) => onto(l) !== onto(list)) ? ` and to ${onto(more.flatMap(([, l]) => l))}` : ''}${how}${jig}`;
}

const DOES = { bolts: (n) => `puts ${n} between`, weld: () => 'welds the seam between', glue: () => 'glues the joint between', press: () => 'presses together', clamp: () => 'tightens the set screw between', strap: () => 'straps together', rubber: () => 'puts rubber mounts between', pins: () => 'puts the pins back into' };
// Both halves are there and only what holds them is new
const joint = (f, a, b) => `${DOES[f.type](fix([f]))} ${the(a.label)}${b ? ` and ${the(b.label)}` : ''}`;

// The rest of the bolts of something large
function more(view, item, list) {
  const others = listed([...new Set(list.map((f) => (f.a === item.id ? f.b : f.a)).filter(Boolean))].map((id) => the(view.items.get(id).label)), 3);
  return `goes on with ${the(item.label)}: ${fix(list)} for ${others}`;
}

function wire(w, open, laid) {
  const ends = open.map((i) => w.of.ends[i].type), solder = ends.filter((e) => e === 'solder').length, plugs = ends.length - solder;
  const how = [solder && `solders ${solder > 1 ? 'both ends' : 'one end'}`, plugs && `plugs ${plugs > 1 ? 'both ends' : 'one end'} in`].filter(Boolean).join(', ');
  return `${laid ? `runs ${the(w.label)}, ${Math.round(w.long / 10)} cm` : `sees to ${the(w.label)}`}${how ? `, ${how}` : ''}`;
}

const TOOL_VERBS = {
  saw: 'saws', drill: 'drills', mill: 'mills', cut: 'cuts', turn: 'turns', bend: 'bends', roll: 'rolls', press: 'presses', grind: 'grinds', heat: 'hardens', paint: 'paints', file: 'files', engrave: 'engraves', join: 'welds pieces onto', stock: 'saws stock for', code: 'works on',
};
const steps = (visits) => (visits.length ? listed(visits.map((v) => TOOL_VERBS[v.steps[0].do] ?? 'works on'), 3) : 'finishes');

// " (steps 8 to 12 of 23)"
function stepsOf(steps) {
  const from = steps[0]?.step.n, to = steps.at(-1)?.step.n, of = steps.at(-1)?.step.of;
  if (!of || of < 2) return '';
  return from === to ? ` (step ${to} of ${of})` : ` (steps ${from} to ${to} of ${of})`;
}

export const words = { material, things, fit, joint, more, fix, wire, steps, stepsOf };
