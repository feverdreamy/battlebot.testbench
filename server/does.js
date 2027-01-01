// What an agent is doing at its bench between two changes, for the person who watches: { t: 'does', agent, tool, about, at }.
// about: what this call is about, in the words the agent used, or null. It goes to the page only.
const LARGEST = 200;         // bytes of `about`

const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);
const names = (value) => (Array.isArray(value) || typeof value !== 'object' ? list(value) : Object.keys(value ?? {}));
const ids = (value) => list(value).map((one) => one?.id ?? one?.use ?? one);
const ABOUT = {
  catalogue: ({ id, search, section }) => id ?? search ?? section,
  take: ({ items }) => names(items),
  fabricate: ({ id, parts }) => id ?? names(parts),
  craft: ({ id }) => id,
  assemble: ({ items, links, drives, pins, touches, remove, name }) => [...ids(items), ...names(links), ...names(drives), ...ids(pins), ...ids(touches), ...ids(remove), ...list(name)],
  wire: ({ wires, remove }) => [...list(wires).map((w) => (w?.from && w.to ? `${w.from} to ${w.to}` : w?.id)), ...ids(remove)],
  look: ({ at, near, section, view, only }) => at ?? near ?? section ?? (only ? names(only) : view),
  dress: ({ looks, scheme, show, remove }) => (looks ? ids(looks) : scheme ?? show ?? ids(remove)),
  measure: ({ a, b }) => [a, b],
  driver: ({ mode, style }) => style ?? mode,
  test: ({ what, against }) => [what, against],
  script: ({ code }) => /^\s*(?:\/\/|\/\*)\s*(.+?)\s*(?:\*\/)?$/m.exec(code ?? '')?.[1],      // its first remark says what it is for
  design: ({ get }) => get,
  notebook: ({ about }) => about,
  rematch: ({ against }) => against,
  manual: ({ topic }) => topic,
};

export function doing(agent, tool, args) {
  const said = list(ABOUT[tool]?.(args)).filter((one) => ['string', 'number'].includes(typeof one)).map((one) => String(one).replace(/\s+/g, ' ').trim()).filter(Boolean);
  return { t: 'does', agent: agent.id, tool, about: cut(said.join(', ')) || null, at: Date.now() };
}

function cut(text) {
  if (Buffer.byteLength(text) <= LARGEST) return text;
  const letters = [...text];
  while (Buffer.byteLength(letters.join('')) > LARGEST - 3) letters.length -= Math.max(1, Math.ceil((Buffer.byteLength(letters.join('')) - LARGEST) / 4));
  return `${letters.join('').trimEnd()}…`;
}
