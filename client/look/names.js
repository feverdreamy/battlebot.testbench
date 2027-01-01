// What things are called when a person reads about them.
//
//   friendly(text, model)     a sentence of the simulator with the ids in it replaced by words: 'gm_l smokes: …' → 'Left gearmotor smokes: …'
//   nameOf(id, model)         one thing: 'wheel_lb' → 'left rear wheel'
//   tell(event, model)        a tape event in few words: { head, fact, weight, key }, or null when it is not worth telling
//
// The model (SPEC.md section 7) gives items, links, wires and drives a `label`. Where there is none, the words are made from the id.

// Endings of ids that say where a thing sits. 'b' is the back, unless there is an 'a' next to it.
const PLACES = {
  l: ['left'], r: ['right'], f: ['front'], b: ['rear'], left: ['left'], right: ['right'], front: ['front'], back: ['rear'], rear: ['rear'],
  lf: ['left', 'front'], fl: ['left', 'front'], rf: ['right', 'front'], fr: ['right', 'front'],
  lb: ['left', 'rear'], bl: ['left', 'rear'], rl: ['left', 'rear'], rb: ['right', 'rear'], br: ['right', 'rear'], rr: ['right', 'rear'], lr: ['left', 'rear'],
  lm: ['left', 'middle'], ml: ['left', 'middle'], rm: ['right', 'middle'], mr: ['right', 'middle'], mid: ['middle'],
  up: ['upper'], low: ['lower'], top: ['top'], bot: ['bottom'], bottom: ['bottom'],
};
const PAIRED = new Set(['l', 'r', 'f', 'b']);               // too short to be sure about after a word they do not belong to
// Short names builders use, and what they mean
const WORDS = {
  gm: 'gearmotor', wm: 'weapon motor', dm: 'drive motor', mot: 'motor', esc: 'speed controller', rx: 'receiver', brg: 'bearing', pul: 'pulley', spr: 'spring', bat: 'battery', batt: 'battery',
  pack: 'battery', kill: 'power link', reg: 'regulator', bec: '5 V supply', pdb: 'power board', spk: 'sprocket', spkt: 'sprocket', mag: 'magnet', sup: 'support', brkt: 'bracket',
};
const KINDS = { gearmotor: 'gearmotor', motor: 'motor', servo: 'servo', esc: 'speed controller', battery: 'battery', receiver: 'receiver', bec: '5 V supply', switch: 'power link', fuse: 'fuse', pdb: 'power board', wheel: 'wheel', ram: 'ram', tank: 'gas bottle', regulator: 'regulator', valve: 'valve', spring: 'spring', bearing: 'bearing', shaft: 'shaft', collar: 'collar', hub: 'hub', pulley: 'pulley', sprocket: 'sprocket', gear: 'gear' };
const RUNS = { power: 'power wire', phase: 'motor lead', signal: 'signal wire', hose: 'gas hose' };
const SHEETS = new Set(['floor', 'roof', 'base', 'deck', 'lid', 'belly', 'side', 'nose', 'tail', 'top', 'bottom', 'front', 'back', 'rear']);       // own parts called after where they are: 'floor' would be the floor of the box
const ROLES = { w: 'weapon', weapon: 'weapon', d: 'drive', drive: 'drive', m: 'motor' };         // 'esc_w', 'pul_m'
const HARDWARE = new Set(['esc', 'pul', 'spk', 'gear', 'sig', 'ph', 'bus', 'gm', 'm', 'mot', 'brg', 'sprocket', 'pulley', 'bec']);

const books = new WeakMap();

// Every id of a machine and what to call it. Made once per model.
function book(model) {
  if (!model || typeof model !== 'object') return new Map();
  if (books.has(model)) return books.get(model);
  const names = new Map(), ids = new Set([...(model.items ?? []), ...(model.links ?? []), ...(model.wires ?? []), ...(model.drives ?? [])].map((x) => x.id));
  const put = (list, words) => { for (const x of list ?? []) if (x?.id && !names.has(x.id)) names.set(x.id, labelOf(x) ?? words(x)); };
  put(model.items, (x) => spell(x.id, { ids, kind: x.kind, use: x.use }));
  put(model.wires, (x) => wireWords(x, ids));
  put(model.links, (x) => (x.id === 'frame' ? 'frame' : spell(x.id, { ids })));
  put(model.drives, (x) => spell(x.id, { ids }));
  put((model.loops ?? []).map((l) => ({ id: l.drive, type: l.type })), (x) => (x.id === x.type ? x.id : spell(x.id, { ids })));
  put(model.pins, (x) => spell(x.id, { ids }));
  books.set(model, names);
  return names;
}

// A label can carry the id behind it to stay unique, 'knee (knee_l1)': nobody watching a fight needs that
const labelOf = (x) => { const label = typeof x.label === 'string' ? x.label.replace(/\s*\(([a-z]\w*)\)$/i, (all, id) => (id === x.id || id.includes('_') ? '' : all)).trim() : ''; return label && label !== x.id ? label : null; };

function wireWords({ id, kind }, ids) {
  const { places, stem, number } = take(id, ids), run = RUNS[kind] ?? 'wire', end = stem.at(-1), role = ROLES[end] && end !== 'm' && stem.length > 1 ? ROLES[end] : null;
  if (/^(main|supply)$/.test(stem.join('')) && kind === 'power') return 'main power wire';
  if (!role && LEADS[stem[0]] && stem.length > 1) return leadTo(run, stem, places, number);
  return [...places, role, run, number].filter(Boolean).join(' ');
}

// Ids of wires that say where they lead: 'sig_latch' → 'signal wire to the latch'
const LEADS = { sig: 'signal wire', ph: 'motor lead', bus: 'power wire' };
const leadTo = (run, stem, places, number) => `${run} to the ${order(places, stem.slice(1).map((w) => WORDS[w] ?? w).join(' '), number)}`;

// 'gm_lf' → { places: ['left', 'front'], stem: ['gm'], number: null }
function take(id, ids = new Set()) {
  const bits = String(id).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[_\s-]+/).filter(Boolean), places = [], stem = []; let number = null;
  bits.forEach((bit, k) => {
    const [, word, n] = /^([a-z]*?)(\d*)$/.exec(bit) ?? [null, bit, ''], last = k === bits.length - 1;
    if (k && PLACES[word] && (n || last || k > 0) && !(word === 'b' && hasA(id, ids))) { places.push(...PLACES[word]); if (n) number = n; return; }
    if (k && !word && n) { number = n; return; }
    if (last && n && word.length > 2) { stem.push(word); number = n; return; }
    stem.push(k && /^[a-z]$/.test(bit) && !ROLES[bit] ? bit.toUpperCase() : bit);
  });
  return { places, stem, number };
}
const hasA = (id, ids) => ids.has(String(id).replace(/b(\d*)$/i, 'a$1'));

function spell(id, { ids, kind, use } = {}) {
  let { places, stem, number } = take(id, ids), bare = null;
  if (!stem.length) stem = [String(id).replace(/_/g, ' ')];
  if (stem.length === 1 && PLACES[stem[0]] && KINDS[kind]) { places = [...PLACES[stem[0]], ...places]; bare = KINDS[kind]; }      // 'up_1', a collar: upper collar 1
  if (stem.length === 1 && SHEETS.has(stem[0]) && kind === 'part') return order(places, `${stem[0] === 'back' ? 'rear' : stem[0]} plate`, number);
  if (LEADS[stem[0]] && stem.length > 1 && !ROLES[stem.at(-1)]) return leadTo(LEADS[stem[0]], stem, places, number);
  const first = stem[0], role = stem.length > 1 && HARDWARE.has(first) && ROLES[stem.at(-1)] ? ROLES[stem.pop()] : null;
  let words = stem.map((w) => WORDS[w] ?? w);
  if (bare) words = [bare]; else if (stem.length === 1 && KINDS[kind] && (WORDS[first] || first.length < 3 || !/[aeiouy]/.test(first))) words = [WORDS[first] && WORDS[first].includes(KINDS[kind]) ? WORDS[first] : KINDS[kind]];
  if (stem.length === 1 && LEADS[first]) words = [LEADS[first]];
  if (/^(auto|hub)$/.test(kind ?? '') && stem.length > 1 && stem.at(-1) === 'hub') words = [...stem.slice(0, -1), 'hub'];
  return order(places, [role, ...words].filter(Boolean).join(' '), number);
}

const order = (places, words, number) => {                  // the side first, then front or rear, as people say it
  const rank = (p) => (p === 'left' || p === 'right' ? 0 : 1);
  return [...[...new Set(places)].sort((a, b) => rank(a) - rank(b)), words, number].filter(Boolean).join(' ');
};

export function nameOf(id, model) {
  if (id == null) return '';
  return book(model).get(id) ?? spell(id);
}

const capital = (text) => text.replace(/^[a-z]/, (c) => c.toUpperCase());
const escaped = (id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const finders = new WeakMap();

// An id can be an ordinary word ("bar" the part, "25 bar" the pressure), so words after a number or an article are left alone.
export function friendly(text, model) {
  if (!text) return '';
  const names = book(model); let out = String(text);
  if (names.size) {
    let find = finders.get(names);
    if (!find) finders.set(names, (find = new RegExp(`(^|[^\\w-])(${[...names.keys()].sort((a, b) => b.length - a.length).map(escaped).join('|')})(?![\\w-])`, 'g')));
    out = out.replace(find, (all, before, id, at) => {
      if (/^[a-z]+$/i.test(id) && /(\d|\b(the|a|an|its|this|that|of|on|for|and|with|in|to))\s*$/i.test(out.slice(0, at) + before) && !/came off|stayed|off:|pulled/.test(out)) return all;
      return before + names.get(id);
    });
  }
  // the simulator says 'wire sig_latch: …', and the name says already that it is one
  out = out.replace(/\b[Ww]ire (?=(?:[a-z0-9_]+_)|(?:[\w-]+ ){0,3}?(?:wire|lead|hose)\b)/g, '');
  out = out.replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/gi, (id) => spell(id)).replace(/\bsteel-(\w+)/g, '$1 steel').replace(/\b(al|ti)(\d{4}|64)\b/g, (_, m, n) => `${n} ${m === 'al' ? 'aluminium' : 'titanium'}`);
  return capital(out);
}

// --- callouts ----------------------------------------------------------------------------------------------------------

const newtons = (n) => (n >= 950 ? `${n >= 9500 ? Math.round(n / 1000) : (n / 1000).toFixed(1).replace(/\.0$/, '')} kN` : `${Math.round(n / 10) * 10} N`);
const count = (n) => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ');
const numbers = (say) => ((say ?? '').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
const after = (say) => { const k = (say ?? '').indexOf(': '); return k < 0 ? '' : say.slice(k + 2); };

// What a set of parts that came off together is best called: the biggest one, hubs and screws aside.
export function chief(ids, model) {
  // the first of the heaviest; the page asks this for every link in every picture, and a large mech has hundreds of items
  const those = new Set(ids), size = new Map(); for (const i of model?.items ?? []) if (those.has(i.id) && !size.has(i.id)) size.set(i.id, (i.mass ?? 0) + (i.kind === 'wheel' ? 5 : 0) + (i.auto ? -5 : 0));
  let top, most = -Infinity; for (const id of ids) { const x = size.get(id) ?? -9; if (x > most) { most = x; top = id; } } return top;
}

function held(say) {                                        // '2 × M4 got 1.3 kN, holds 1.0 kN' → '2 × M4 gave way at 1.3 kN'
  const m = /off: (.+?) got ([\d.]+) kN, holds ([\d.]+) kN/.exec(say ?? ''); if (!m) return '';
  const [, what, got, holds] = m, slid = /^(.+? slid\b.*?), (?:it|they)$/.exec(what);
  if (slid) return `${slid[1]} at ${got} kN`;
  const those = /^(\d|the\b|its\b)/.test(what) ? what : `the ${what}`;
  return Number(holds) < 0.1 ? `${those} let go` : `${those} gave way at ${got} kN`;
}

const TELL = {
  off(e, m) {
    if (!e.items?.length) { const link = /^(.+?) is off/.exec(e.say ?? '')?.[1]; return link ? { head: `${nameOf(link, m)} off`, fact: '', weight: 420, key: link } : null; }
    const top = chief(e.items, m), more = e.items.filter((id) => id !== top && !m?.items?.find((i) => i.id === id)?.auto && !new RegExp(`^${escaped(top)}_hub`).test(id)).length;
    const mass = e.items.reduce((sum, id) => sum + (m?.items?.find((i) => i.id === id)?.mass ?? 0), 0);
    return { head: `${nameOf(top, m)} ${e.why === 'cut' && !e.body ? 'cut to pieces' : 'off'}${more ? `, ${more} more with it` : ''}`, fact: held(e.say), weight: 330 + Math.min(400, mass * 500), key: top };
  },
  split: (e, m) => ({ head: `${nameOf(e.item, m)} broke in two`, fact: '', weight: 460, key: e.item }),
  wire(e, m) {
    const name = nameOf(e.id, m), why = { cut: 'cut', pulled: 'torn out', melted: 'melted', unplugged: 'unplugged' }[e.why];
    if (e.why === 'solder cracked') return { head: `${name}: solder joint cracked`, fact: '', weight: 240, key: e.id };
    const facts = after(e.say); return { head: `${name} ${why ?? e.why}`, fact: e.why === 'pulled' || facts.length > 60 ? '' : friendly(facts, m), weight: 260, key: e.id };
  },
  drive(e, m) {
    const link = /^(\w+):/.exec(e.say ?? '')?.[1] ?? e.id, name = nameOf(link, m), n = numbers(after(e.say).replace(/^the \d+(\.\d+)? mm/, '').replace(/steel-\d+/g, ''));
    switch (e.why) {
      case 'shaft bent': { const bent = e.bent ?? n[0] ?? 0, force = /by (\d+) N/.exec(e.say ?? '')?.[1]; return { head: `${name} shaft bent`, fact: [`${bent.toFixed(bent < 1 ? 2 : 1)} mm`, force ? `${newtons(+force)} from the side` : ''].filter(Boolean).join(', '), weight: 40 + Math.min(260, bent * 220), key: link }; }
      case 'shaft sheared': { const force = /at (\d+) N/.exec(e.say ?? '')?.[1]; return { head: `${name} shaft broke`, fact: force ? `${newtons(+force)} from the side` : '', weight: 400, key: link }; }
      case 'bearing seized': { const [, got, good] = /(\d+) N from the side on a bearing good for (\d+) N/.exec(e.say ?? '') ?? []; return { head: `${name} bearing seized`, fact: got ? `${newtons(+got)}, good for ${newtons(+good)}` : '', weight: 210, key: link }; }
      default: { const loop = e.why?.replace(/^(belt|chain) /, ''), type = /^(belt|chain)/.exec(e.why ?? '')?.[1], own = nameOf(e.id, m); return { head: type ? `${own.includes(type) ? own : `${own} ${type}`} ${loop}` : `${own}: ${e.why}`, fact: friendly(brief(after(e.say)), m), weight: 380, key: e.id }; }
    }
  },
  dead(e, m) {
    const name = nameOf(e.item, m), n = numbers(e.say?.replace(e.item ?? '', ''));
    switch (e.why) {
      case 'hit': return { head: `${name} smashed`, fact: n.length > 1 ? `${count(n[0])} J, good for ${count(n[1])} J` : '', weight: 300, key: e.item };
      case 'shock': return { head: `${name} broke inside`, fact: n.length > 1 ? `a knock of ${count(n[0])} g, good for ${count(n[1])} g` : '', weight: 340, key: e.item };
      case 'gearbox stripped': return { head: `${name}: gearbox stripped`, fact: n.length > 1 ? `${n[0]} N m, good for ${n[1]} N m` : '', weight: 340, key: e.item };
      case 'burnt out': return { head: `${name} burnt out`, fact: friendly(brief(after(e.say) || (e.say ?? '').split(': ')[1] || ''), m), weight: 380, key: e.item };
      case 'flat': return { head: `${name} empty`, fact: friendly(brief(after(e.say)), m), weight: 330, key: e.item };
      default: return { head: `${name} stopped`, fact: friendly(brief(after(e.say) || e.why || ''), m), weight: 300, key: e.item };
    }
  },
  fire: (e, m) => ({ head: `${nameOf(e.item, m)} on fire`, fact: friendly(brief(after(e.say)), m), weight: 700, key: e.item }),
  smoke: (e, m) => ({ head: `${nameOf(e.item, m)} smoking`, fact: friendly(brief(after(e.say)), m), weight: 170, key: e.item }),
};
// what was hit inside something, bolts that go one by one, teeth that chip, things that cut out when they are shaken
TELL.hurt = (e, m) => ({ head: `${nameOf(e.item, m)}: ${e.part?.replace(/^its /, '') ?? ''} ${e.how}`, fact: friendly(brief((e.say ?? '').split('; ')[1]), m), weight: 290, key: e.item });
TELL.bolt = (e, m) => ({ head: `${nameOf(e.item, m)}: ${e.gone} of ${e.gone + e.left} bolts gone`, fact: '', weight: 200, key: e.item });
TELL.chip = (e, m) => ({ head: `${nameOf(e.item, m)} chipped`, fact: '', weight: 180, key: e.item });
TELL.edge = (e, m) => (e.how === 'worn' ? null : { head: `${nameOf(e.item, m)}: edge ${{ crushed: 'crushed', rolled: 'rolled over', chipped: 'chipped' }[e.how] ?? 'blunt'}`, fact: `${e.radius} mm round now`, weight: 150, key: `${e.item} edge` });
TELL.cutout = (e, m) => ({ head: `${nameOf(e.item, m)} cut out`, fact: friendly(brief(after(e.say)), m), weight: 230, key: e.item });
TELL.brownout = TELL.note = (e, m) => (e.say ? { head: friendly(brief(e.say, 70), m), fact: '', weight: 120, key: e.item ?? e.e } : null);

// up to the last natural stop that fits
function brief(text, most = 58) {
  if (!text || text.length <= most) return text ?? ''; const cut = text.slice(0, most), at = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf('. '), cut.lastIndexOf(': '));
  return at > 18 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(' ')).replace(/(?: (?:of|by|the|an?|in|on|at|and|with|to|from|its|that|which|[\d.,]+(?: [A-Za-z]{1,2})?))+$/, '');          // not in the middle of 'by the 422 J of'
}

export function tell(e, model) {
  const told = TELL[e.e]?.(e, model); if (!told) return null;
  return { ...told, head: capital(told.head), fact: told.fact };
}

// How it was decided, for under a heading that says who won: 'Flapjack wins on points, 9 to 2.' → 'On points, 9 to 2.'
export function decided(say, winner) {
  const start = `${winner} wins `;
  return winner && say?.startsWith(start) ? say.charAt(start.length).toUpperCase() + say.slice(start.length + 1) : say ?? '';
}
