// What is still to be done at a bench: compares what is shown with the machine as the agent has it now.
// Always against what is shown, never against the change before: so nothing can get lost between two changes, a part that was
// added and taken off again while the hands were busy is never seen at all, and the bench always ends up at the agent's machine.
import { changed, dot, far, sameFix, sameEnds, sub } from './read.js';

const PLACED = new Set(['robot', 'jig']);
export const placed = (thing) => !!thing && PLACED.has(thing.at);
const SLACK = 3;             // mm a hole may be elsewhere in a new compile without anybody drilling again

// Marks things that have to go (`old`), brings back those that may stay after all, and takes over whatever makes no difference to the eye.
// Alters `shown`, and doing it twice changes nothing more. again: ids of parts that were made anew. crafts: parts that are being worked on by hand.
export function settleNames(shown, view, { again = new Set(), crafts = new Map() } = {}) {
  if (!shown.clearing) comeBack(shown, view);
  const shifted = itemsNow(shown, view, again, crafts);
  const goingItem = (id) => !shown.item(id);
  for (const t of shown.kind('fix')) if (!t.old) fixNow(shown, view, t, shifted, goingItem);
  for (const kind of ['loop', 'rope', 'pin']) {
    for (const t of shown.kind(kind)) {
      if (t.old) continue;
      const now = view[`${kind}s`].get(t.id);
      if (!now || (kind === 'loop' && now.use !== t.of.use)) shown.retire(t.key);
      else if (view.same(kind, t.of, now.of)) t.of = now.of;
    }
  }
  for (const t of shown.kind('wire')) {
    if (t.old) continue;
    const now = view.wires.get(t.id);
    if (!now || !sameEnds(t.of, now.of)) shown.retire(t.key);
    else if (view.same('wire', t.of, now.of)) t.of = now.of;
  }
  for (const t of shown.kind('loose')) looseNow(shown, view, t, again, crafts);
  return shifted;
}

// Something that was on its way out is wanted again, just as it is
function comeBack(shown, view) {
  const items = (t) => (t.kind === 'item' ? 0 : 1), there = (id) => !id || placed(shown.item(id));
  for (const t of [...shown.things.values()].sort((a, b) => items(a) - items(b))) {
    if (t.kind === 'fix' && !(there(t.of.a) && there(t.of.b))) continue;                        // no bolts without what they hold
    if (!t.old) continue;
    const key = `${t.kind}:${t.id}`, now = wantedNow(view, t.kind, t.id);
    if (!now || shown.has(key) || !view.same(t.kind, t.of, now)) continue;
    shown.restore(t.key, key);
    if (t.kind === 'wire') t.ends = t.ends.map((on, i) => on && placed(shown.item(portOf(i ? t.of.to : t.of.from))));
  }
}

const portOf = (port) => String(port ?? '').split('.')[0];

// The entry of the model for a thing of this kind and name, or null
export const wantedNow = (view, kind, id) => (kind === 'fix' ? view.fixings.get(id) : { item: view.items, loose: view.loose, loop: view.loops, rope: view.ropes, pin: view.pins, wire: view.wires }[kind].get(id)?.of) ?? null;

// → Map: id → how far it moved, for those that did
function itemsNow(shown, view, again, crafts) {
  const shifted = new Map();
  for (const t of shown.kind('item')) {
    if (t.old) continue;
    if (t.at === 'jig' && !onItsJig(view, t)) Object.assign(t, { at: 'tray', place: null });      // it belongs to something else now
    const now = view.items.get(t.id), what = now && changed(t.of, now.of);
    if (!now) shown.retire(t.key);
    else if (!what) t.of = now.of;
    else if (crafts.has(now.use) && placed(t) && what !== 'moved') continue;                    // it is being worked on where it is
    else if (what === 'other' || (what !== 'painted' && again.has(now.use))) shown.retire(t.key);
    else if (!placed(t)) t.of = now.of;                                                         // it is not in its place yet, so nobody has seen the difference
    else if (what === 'moved') shifted.set(t.id, sub(now.mid, middleOf(t.of, view)));
  }
  return shifted;
}

function onItsJig(view, t) {
  for (let link = view.links[view.items.get(t.id)?.link]; link; link = view.links[link.parent]) if (t.place === `jig:${link.id}`) return true;
  return false;
}

const middleOf = (of, view) => view.middle(of.mesh);

function fixNow(shown, view, t, shifted, goingItem) {
  const now = view.fixings.get(t.id);
  if (!now || goingItem(t.of.a) || (t.of.b && goingItem(t.of.b))) { shown.retire(t.key); return; }
  if (t.at === 'jig' && shown.item(now.a)?.at === 'tray') { shown.retire(t.key); return; }
  if (sameFix(t.of, now, SLACK)) { t.of = now; return; }
  const a = shifted.get(t.of.a), b = t.of.b ? shifted.get(t.of.b) : a;
  const along = a && b && far(a, b) < 0.6 && sameFix(movedBy(t.of, a), now, SLACK);             // it goes along with both things it holds together
  if (!along) shown.retire(t.key);
}

const movedBy = (f, d) => ({ ...f, at: f.at.map((v, i) => v + d[i]), bolts: f.bolts.map((b) => ({ ...b, at: b.at.map((v, i) => v + d[i]) })) });

function looseNow(shown, view, t, again, crafts) {
  if (t.old) return;
  const now = view.loose.get(t.id);
  if (!now) {
    // it is about to be fitted, or it has been thrown away
    const wanted = [...view.items.values()].some((i) => i.use === t.id && !shown.item(i.id));
    if (!wanted || again.has(t.id)) shown.retire(t.key);
  } else if (view.same('loose', t.of, now.of)) t.of = now.of;
  else if (!crafts.has(t.id) || again.has(t.id)) shown.retire(t.key);
}

// The list, after settleNames()
export function compare(shown, view, options = {}) {
  const shifted = settleNames(shown, view, options), { crafts = new Map(), crate = null } = options;
  const things = [...shown.things.values()], absent = (id) => !placed(shown.item(id));        // not there, or about to be another one
  const out = {
    old: things.filter((t) => t.old),
    fresh: [...view.items.values()].filter((i) => !placed(shown.item(i.id))),
    moved: [...shifted].map(([id, by]) => ({ item: view.items.get(id), by })),
    drilled: [], painted: [], worked: [],
    fixes: [...view.fixings.values()].filter((f) => (shown.get(`fix:${f.id}`)?.n ?? 0) < f.n),
    loops: [...view.loops.values()].filter((l) => shown.get(`loop:${l.id}`)?.at !== 'robot' || absent(l.of.driver) || absent(l.of.driven)),
    ropes: [...view.ropes.values()].filter((r) => shown.get(`rope:${r.id}`)?.at !== 'robot'),
    pins: [...view.pins.values()].filter((p) => !shown.has(`pin:${p.id}`)),
    wires: [...view.wires.values()].filter((w) => { const t = shown.get(`wire:${w.id}`); return !t || t.laid < 1 || !t.ends[0] || !t.ends[1] || absent(w.from) || absent(w.to); }),
    loose: [...view.loose.values()].filter((l) => !shown.has(`loose:${l.id}`)),
    lying: [...view.loose.values()].filter((l) => shown.has(`loose:${l.id}`) && shown.get(`loose:${l.id}`).at !== 'tray'),
    onJig: things.filter((t) => t.kind === 'item' && !t.old && t.at === 'jig').map((t) => view.items.get(t.id)),      // to be mounted
    crafted: [], dress: [], crate: [], power: shown.power !== view.power,
  };
  for (const item of view.items.values()) {
    const t = shown.item(item.id);
    if (!placed(t) || t.of === item.of || shifted.has(item.id)) continue;
    const what = changed(t.of, item.of);
    if (what === 'painted') out.painted.push(item);
    else if (crafts.has(item.use)) out.worked.push(item);
    else if (what === 'drilled') out.drilled.push(item);
  }
  for (const kind of ['loop', 'rope', 'pin', 'wire']) {
    for (const x of view[`${kind}s`].values()) {
      const t = shown.get(`${kind}:${x.id}`);
      if (t && t.at === 'robot' && !view.same(kind, t.of, x.of)) out.dress.push({ key: t.key, of: x.of, kind, x });
    }
  }
  for (const l of view.loose.values()) { const t = shown.get(`loose:${l.id}`); if (t && !view.same('loose', t.of, l.of)) out.crafted.push(l); }
  if (crate) out.crate = crateWork(shown, view, crate, out.fresh);
  out.count = ['old', 'fresh', 'moved', 'drilled', 'painted', 'worked', 'fixes', 'loops', 'ropes', 'pins', 'wires', 'loose', 'lying', 'onJig', 'crafted', 'dress', 'crate'].reduce((n, key) => n + out[key].length, 0) + (out.power ? 1 : 0);
  return out;
}

// crate: everything the agent has taken from the store so far, by id. What is on the robot has left it.
export function crateNow(view, crate) {
  const left = new Map(crate);
  const use = (id) => { if (left.has(id)) left.set(id, left.get(id) - 1); };
  for (const item of view.items.values()) if (!item.auto) use(item.use);
  for (const l of view.loops.values()) use(l.use);
  for (const [id, n] of left) if (n <= 0) left.delete(id);
  return left;
}

function crateWork(shown, view, crate, fresh) {
  const wanted = crateNow(view, crate), will = new Map(shown.crate);
  for (const item of fresh) if (!shown.item(item.id) && will.get(item.use) > 0) will.set(item.use, will.get(item.use) - 1);
  for (const l of view.loops.values()) if (!shown.has(`loop:${l.id}`) && will.get(l.use) > 0) will.set(l.use, will.get(l.use) - 1);
  return [...new Set([...wanted.keys(), ...will.keys()])].map((id) => ({ id, by: (wanted.get(id) ?? 0) - (will.get(id) ?? 0) })).filter((x) => x.by);
}

// Another machine altogether: nearly nothing of what stands there stays, so it is lifted off in one piece
export function replaced(shown, list) {
  const here = shown.kind('item').filter(placed);
  const going = here.filter((t) => t.old).length;
  return here.length >= 8 && going > 0.7 * here.length;
}

// Moves that belong together: everything that went the same way
export function shifts(list) {
  const groups = new Map();
  for (const { item, by } of list) {
    const key = by.map((v) => Math.round(v * 2) / 2).join();
    if (!groups.has(key)) groups.set(key, { by, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

export const parallel = (a, b) => Math.abs(dot(a, b)) > 0.98;
