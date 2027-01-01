// Which part of a machine a sentence is about. Agents write "its hammer", "the battery holder", "both rotors": the first thing in the
// sentence that this machine really has is the place that is marked on the drawing. When a note says so itself (note.part), that counts.
const POWER = { battery: /battery holder|batter(?:y|ies)|packs?|cells?/, switch: /safety link|switch/, receiver: /receiver/ };
const SIDES = /^(front|back|rear|left|right|middle|upper|lower|own|with|from)$/;
const ARM = /hammers?|arms?|beams?|necks?|lifters?|flippers?|forks?|tines?/, SPIN = /rotors?|discs?|blades?|bars?|drums?|beaters?|spinners?|weapons?|teeth|tooth/, ROLL = /wheels?|tyres?/;
const plain = (w) => w.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '');

// link by link: what somebody who watches a fight would call the things that move
const moves = (model) => {
  const out = [], on = (test) => model.items.filter((i) => test(model.links[i.link], i.link)).map((i) => i.id), under = (n) => (l, k) => { for (let q = k; q > 0; q = model.links[q].parent) if (q === n) return true; return false; };
  // of an arm it is the heavy thing at its end that matters
  const end = (items) => { const top = items.reduce((a, i) => (i.mass > (a?.mass ?? 0) ? i : a), null); return top ? [top.id] : []; };
  model.links.forEach((l, k) => {
    if (l.type === 'hinge') out.push([ARM, end(model.items.filter((i) => under(k)(null, i.link))), model.items.filter((i) => under(k)(null, i.link)).reduce((s, i) => s + i.mass, 0)]);
    if (l.type === 'spin' && !l.wheel) out.push([SPIN, on((x, n) => n === k), 0]);
  });
  out.push([ROLL, model.items.filter((i) => i.kind === 'wheel').map((i) => i.id), 0]);
  return out;
};

export function placeOf(model, text, part = null) {
  if (part) { const i = model.items.find((x) => x.id === part); if (i) { const said_ = placeOf(model, text); return { word: said_?.ids.includes(part) ? said_.word : i.label ?? i.name, ids: [i.id] }; } }
  const said = text.toLowerCase(), found = [];
  const meet = (re, ids) => { const m = new RegExp(`\\b(${re.source})\\b`).exec(said); if (m && ids.length) found.push({ at: m.index, word: m[0], ids }); };
  for (const [kind, re] of Object.entries(POWER)) meet(re, model.items.filter((i) => i.kind === kind).map((i) => i.id));
  const list = moves(model);
  for (const re of new Set(list.map(([r]) => r))) {
    const same = list.filter(([r]) => r === re), heavy = Math.max(...same.map(([, , m]) => m));
    meet(re, [...new Set(same.filter(([, , m]) => m >= heavy * 0.6).flatMap(([, ids]) => ids))]);        // "its arm" is the heavy one, not the little fork
  }
  const names = new Map();
  for (const i of model.items) for (const w of (i.label ?? i.name).toLowerCase().match(/[a-z]{4,}/g) ?? []) if (!SIDES.test(w)) names.set(plain(w), [...(names.get(plain(w)) ?? []), i.id]);
  // 'it stands on its tail': a verb and no stand, unless it says whose or which
  for (const m of said.matchAll(/[a-z]{4,}/g)) { if (/^(stands?|rests?|guards|covers?|mounts|links|drives?|turns|holds)$/.test(m[0]) && !/\b(the|its|my|his|her|their|our|both|two|three|four|these|those|a|left|right|front|rear|back) $/.test(said.slice(0, m.index))) continue; const ids = names.get(plain(m[0])); if (ids && ids.length < 9) { found.push({ at: m.index, word: m[0], ids }); break; } }
  // two that begin at the same word: the one that says more of it
  return found.sort((a, b) => a.at - b.at || b.word.length - a.word.length)[0] ?? null;
}
