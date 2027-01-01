// When what a thing turned on breaks, all of it goes: the engine then says which body is off and names no items. It is everything on that link and on
// the ones that hang on it
export function entire(e, models) {
  const [, side, link] = (e.e === 'off' && !e.items?.length && /^([01]):(.+)$/.exec(e.body ?? '')) || [], m = models[side], first = m ? (m.links ?? []).findIndex((l) => l.id === link) : -1;
  if (first < 1) return e;
  const on = new Set([first]);
  for (let n = first; n < m.links.length; n++) if (on.has(m.links[n].parent)) on.add(n);
  return { ...e, items: m.items.filter((i) => on.has(i.link)).map((i) => i.id), entire: true };
}
