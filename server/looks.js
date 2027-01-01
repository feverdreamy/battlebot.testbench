// The aisle for dressing up, however the store calls it, and how to look at what came out of it.
const CALLED = /^(looks?|fun|dress|dressing|cosmetics?|decor|decoration|style)\b/i;

// The section with things for looks, or null when the store has none (yet)
export const looksAisle = (core) => core.SECTIONS.find((s) => s.looks || CALLED.test(s.id) || CALLED.test(s.name ?? '')) ?? null;

// Is that something for looks only?
export function forLooks(core, design, use) {
  const thing = core.COMPONENTS[use], aisle = looksAisle(core);
  if (thing) return !!thing.looks || (!!aisle && thing.section === aisle.id);
  return !!design.parts?.[use]?.looks;
}

// What somebody who has time is pointed to. dress: the store has a tool of that name for it
export function dressing(core, dress = false) {
  const aisle = looksAisle(core);
  if (dress) return 'dress {} opens the aisle of things for looks only, which have an allowance of their own';
  return aisle ? `catalogue {"section": "${aisle.id}"} has things for looks only${aisle.allowance ? ', with an allowance of their own' : ''}` : 'paint, engraving and parts of your own change how it looks';
}

// Everything about a design that isn't looks
const bones = ({ looks, paint, name, about, ...rest }) => JSON.stringify(rest);

// Did this change only touch how it looks? Then a photo says more than a drawing
export function onlyLooks(core, before, after, { kind, ids }) {
  if (kind === 'paint' || (JSON.stringify(before.looks) !== JSON.stringify(after.looks) && bones(before) === bones(after))) return true;
  const uses = ids.map((id) => (after.items.find((i) => i.id === id) ?? before.items.find((i) => i.id === id))?.use);
  return uses.length > 0 && uses.every((use) => use && forLooks(core, after, use));
}
