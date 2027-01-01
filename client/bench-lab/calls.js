// A recording holds only what an agent has changed. What it called up before each change is put in between here, by hand, in the shape
// the server sends it (kerf-join: `agent` in the state message, with its last `call`, see client/house/bench.js). It is made from what
// comes next: whoever buys a motor has had the motors open, whoever makes a plate has looked at its shape before.
import { COMPONENTS } from '../../core/catalog.js';
import { outlineOf } from '../house/bench/metal.js';

const HEADINGS = ['Motors and wheels', 'Bolts and threads', 'Bearings', 'Weapons', 'Batteries', 'Armour'];
const NOTES = ['Wheels first, then the weapon', 'Check the weight again before the armour', 'Leave room for the battery', 'The leads must not touch the disc'];
const SECTIONS = { motor: 'motors', esc: 'controllers', battery: 'batteries', receiver: 'radio', wheel: 'wheels', bearing: 'shafts', magnet: 'mounts', shaft: 'shafts' };

// → [{ k: when, 0 to 1 of the pause before this change, state: what bench.agent() is told }]
export function callsBefore(list, i, random, count) {
  const { model, change } = list[i], known = new Set((list[i - 1]?.model.items ?? []).map((x) => x.id)), had = list[i - 1]?.model;
  const fresh = model.items.filter((x) => !known.has(x.id)), bought = fresh.filter((x) => !model.made?.[x.use] && COMPONENTS[x.use]);
  const made = (change.kind === 'part' ? change.ids : []).map((id) => (model.loose ?? []).find((l) => l.id === id)).filter((l) => l?.mesh);
  const calls = [];
  // looks at what is there by now, thinks, and calls up what it needs next
  if (had?.items.length) calls.push(random() < 0.5 ? { tool: 'inspect', ids: had.remarks?.[0]?.ids ?? [] } : { tool: 'measure', ids: had.items.slice(-2).map((x) => x.id) });
  if (made.length) calls.push({ tool: 'preview', part: made[0].id, outline: outlineOf(made[0].mesh), ids: [made[0].id] });
  else if (bought.length) {
    const { use } = bought[Math.floor(random() * bought.length)], { name, kind } = COMPONENTS[use];
    calls.push({ tool: 'catalogue', ids: [use], name, section: SECTIONS[kind] ?? null });
  }
  if (change.kind === 'wire') calls.push({ tool: 'manual', heading: 'Wiring' });
  if (change.kind === 'driver') calls.push({ tool: 'driver', name: 'driver', lines: change.lines ?? [] });
  if (random() < 0.35) calls.push({ tool: 'manual', heading: HEADINGS[count() % HEADINGS.length] });
  if (random() < 0.25) calls.push({ tool: 'note', text: NOTES[count() % NOTES.length] });
  if (random() < 0.35 && had?.items.length) calls.push({ tool: 'look', ids: [] });
  return calls.map((call, n) => ({ k: 0.35 + (0.55 * (n + random() * 0.6)) / calls.length, state: stateOf(call) }));
}

const PLACES = { catalogue: 'catalogue', preview: 'bench', measure: 'bench', inspect: 'bench', look: 'bench', manual: 'bench', driver: 'bench', note: 'bench' };
function stateOf(call) {
  const page = call.tool === 'catalogue' ? { section: call.section, search: null, id: call.ids[0], ids: call.ids } : null;
  return { status: 'designing', station: PLACES[call.tool], page, note: call.text ?? null, thinking: 0, call };
}
