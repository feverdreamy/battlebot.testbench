// The limits of a match: weight, money, size, volts, the speed of an edge, the box. They belong to the person who watches,
// who picks a class or types any number, or none at all. No agent can change them.
//
// Nothing is imported here, so the server, the page and the workshop can all use it.
//
//   limits = {
//     preset  'feather' | … | null      the class these numbers are; null as soon as one was typed by hand
//     from    'feather'                 the class they started from
//     typed   ['mass', 'money']         what was typed by hand. Everything else follows the weight
//     name    'Featherweight' | '20 kg, $4,000'
//     mass    kg       money  $       size  [long, wide, high] mm at rest       volts  V, freshly charged
//     tip     m/s, the most an edge may move
//     gas     bar at a ram        oil  bar in the hydraulics        fuel  litres on board. 0: none of it is allowed
//     kind    'bot' | 'mech'            what fights: machines on their own, or machines with a pilot. Follows nothing else
//     walkers true                      mechs only: whoever stands on wheels or tracks stays out. Absent unless the person asks for it
//     looks   { mass, money }           what the things for looks may weigh and cost on top
//     arena   { place: 'shop' | 'yard', box, lid, quiet }     m, inside; quiet: s without a blow after which the judges decide
//   }
// null means no limit, for everything but the arena, which has to have a size.
//
// A verdict is never a property of a robot: the same machine passes today and is too heavy tomorrow. compile() gives
// robot.facts, judge() holds them against limits, and under(robot, limits) is the robot with that verdict.

const QUIET = 30;                                         // s without a blow that counts: long enough for two that have to find each other
const quietFor = (kind) => (kind === 'mech' ? 2 * QUIET : QUIET);   // mechs: two rounds, so that who has missed in the first has read why before it ends (Flow)

// Lines of the table: kg, $, mm, V, m/s, bar of gas and oil, litres, then box and lid in m.
const row = (id, name, mass, money, size, volts, tip, [gas, oil, fuel], place, box, lid, kind = 'bot') => [id, {
  preset: id, from: id, typed: [], kind, name, mass, money, size, volts, tip, gas, oil, fuel, looks: looksOf(mass, money), arena: { place, box, lid, quiet: quietFor(kind) },
}];

export const SHARE = { mass: 0.05, money: 0.1 };          // of the limits, for looks: enough for a moustache, not for ballast

const looksOf = (mass, money) => ({ mass: mass === null ? null : tidy(mass * SHARE.mass, 4), money: money === null ? null : Math.max(40, Math.round(money * SHARE.money)) });

export const PRESETS = Object.fromEntries([
  row('ant', 'Antweight', 0.454, 300, [300, 300, 200], 17, 90, [55, 210, 0], 'shop', 2.2, 1.2),
  row('beetle', 'Beetleweight', 1.36, 700, [450, 450, 350], 26, 110, [55, 210, 0], 'shop', 3, 1.5),
  row('feather', 'Featherweight', 13.6, 2500, [900, 900, 700], 52, 110, [55, 210, 0], 'shop', 7, 3),
  row('feather-open', 'Featherweight, open purse', 13.6, 100000, [900, 900, 700], 105, 110, [55, 700, 0.25], 'shop', 7, 3),
  row('heavy', 'Heavyweight', 110, 30000, [1800, 1800, 1300], 105, 110, [55, 210, 1], 'shop', 14, 6),
  row('mid', 'Light yard machine', 600, 15000, [3200, 2200, 1800], 420, 110, [55, 700, 20], 'yard', 24, 9),
  row('car', 'Yard machine', 1800, 35000, [5000, 2200, 2000], 840, 110, [55, 700, 40], 'yard', 24, 9),
  row('mech-small', 'Small mech', 25, 15000, [900, 900, 950], 52, 110, [55, 210, 0], 'shop', 7, 3, 'mech'),
  row('mech-large', 'Large mech', 2500, 35000, [3300, 2400, 3400], 52, 110, [55, 210, 20], 'yard', 24, 9, 'mech'),
]);

export const DEFAULT_PRESET = 'feather';
const KINDS = ['bot', 'mech'];

// The classes by weight, without the one that only differs in money: what has not been typed follows the weight along these.
const LADDER = ['ant', 'beetle', 'feather', 'heavy', 'mid', 'car'].map((id) => PRESETS[id]);
const VOLTS = [...new Set(LADDER.map((p) => p.volts))];

// What the simulation can carry, whatever was typed. `none` is what the empty field says; without it the number is needed.
export const FIELDS = [
  { key: 'mass', label: 'Weight', unit: 'kg', from: 0.05, to: 2500, digits: 3, none: 'any weight', say: 'The most a robot may weigh, ready to fight.' },
  { key: 'money', label: 'Money', unit: '$', from: 20, to: 10000000, digits: 0, none: 'any price', say: 'What all of its parts, metal and workshop time may cost.' },
  { key: 'size', label: 'Size', unit: 'mm', from: 60, to: [5000, 2400, 4000], digits: 0, axes: ['long', 'wide', 'high'], none: 'any size', say: 'The box it has to fit into while it stands still.' },
  { key: 'tip', label: 'Weapon speed', unit: 'm/s', from: 20, to: 150, digits: 0, none: 'any speed', say: 'The most the edge of a weapon may move. Faster ones are held at this speed.' },
  { key: 'volts', label: 'Volts', unit: 'V', from: 5, to: 1000, digits: 0, none: 'any voltage', more: true, say: 'The most its batteries may measure, freshly charged and in a row.' },
  { key: 'gas', label: 'Gas', unit: 'bar', from: 0, to: 200, digits: 0, none: 'any pressure', more: true, say: 'The most pressure gas may have at a ram. 0 is no gas at all.' },
  { key: 'oil', label: 'Oil', unit: 'bar', from: 0, to: 700, digits: 0, none: 'any pressure', more: true, say: 'The most pressure in the hydraulics. 0 is no hydraulics.' },
  { key: 'fuel', label: 'Fuel', unit: 'l', from: 0, to: 60, digits: 2, none: 'any amount', more: true, say: 'What may be on board. 0 is no engine and no burner.' },
  { key: 'looks.mass', label: 'Weight for looks', unit: 'kg', from: 0, to: 2500, digits: 3, none: 'any weight', more: true, say: 'What things that are only for looks may weigh on top.' },
  { key: 'looks.money', label: 'Money for looks', unit: '$', from: 0, to: 10000000, digits: 0, none: 'any price', more: true, say: 'What things that are only for looks may cost on top.' },
  { key: 'arena.box', label: 'Width of the box', unit: 'm', from: 1.2, to: 30, digits: 1, more: true, say: 'From wall to wall.' },
  { key: 'arena.lid', label: 'Height of the box', unit: 'm', from: 1, to: 9, digits: 1, more: true, say: 'From the floor to the roof.' },
  { key: 'arena.quiet', label: 'Longest time without a blow', unit: 's', from: 0, to: 300, digits: 0, more: true, say: 'When nothing has landed for so long, the judges decide. 0 lets every fight run to the end of its time.' },
  { key: 'arena.place', label: 'Place', choices: { shop: 'the workshop', yard: 'the yard' }, say: 'Small robots are built in the workshop, machines from a quarter of a tonne up in the yard.' },
];
/** s of a fight when nobody typed any: large mechs fight three rounds of 30 s, everything else two minutes. */
export const secondsOf = (limits) => (limits?.kind === 'mech' && limits.mass >= 100 ? 90 : 120);
const YARD_FROM = 250, SHOP_TO = 400;                     // kg. In between either will do

const FIELD = new Map(FIELDS.map((f) => [f.key, f]));

/** No rotor in the simulation bursts, and beyond this one of mild steel would. "Any speed" ends here. */
export const FASTEST = FIELD.get('tip').to;
export const tipOf = (limits) => limits?.tip ?? FASTEST;

// ---------------------------------------------------------------- small things

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
function tidy(x, digits = 2) { const k = 10 ** digits; return Math.round(x * k) / k; }
const many = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const dollars = (x) => `$${many(x)}`;
const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const kilos = (x) => (x < 0.1 ? `${tidy(x * 1000, x < 0.01 ? 1 : 0)} g` : `${tidy(x, x < 10 ? 2 : 1)} kg`);
const metres = (x) => `${tidy(x, 1)} m`;

const get = (o, key) => key.split('.').reduce((at, k) => (at === null || at === undefined ? undefined : at[k]), o);
function put(o, key, value) {
  const [first, second] = key.split('.');
  if (second) o[first] = { ...o[first], [second]: value }; else o[first] = value;
}

// 3,947 as a limit looks like a mistake: two figures, and halves in the third
const round2 = (x) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.round(x / k / 0.5) * 0.5 * k; };

// ---------------------------------------------------------------- what follows the weight

/** The usual numbers for a mech of another weight than its class: as tall as the cube root says, as dear as the square root; the rest is that of its class. */
const usualMech = (class_, mass) => {
  const k = mass / class_.mass, out = copy(class_);
  return Object.assign(out, { money: round2(class_.money * Math.sqrt(k)), size: class_.size.map((s) => 10 * Math.round((s * Math.cbrt(k)) / 10)) });
};

/** The usual numbers for a weight: those of a class at its own weight, and in between what lies between. */
export function usualFor(mass) {
  const k = clamp(LADDER.findIndex((p) => p.mass >= mass), 0, LADDER.length - 1) || (mass > LADDER[0].mass ? LADDER.length - 1 : 0);
  const hi = LADDER[k], lo = LADDER[Math.max(0, k - 1)];
  const exact = LADDER.find((p) => p.mass === mass);
  if (exact) return copy(exact);
  // lighter than the lightest: sizes shrink with the cube root, as solid things do, and prices more slowly than weight
  const small = mass < LADDER[0].mass, f = small || hi === lo ? 0 : clamp(Math.log(mass / lo.mass) / Math.log(hi.mass / lo.mass), 0, 1);
  const cube = small ? Math.cbrt(mass / LADDER[0].mass) : 1;
  const between = (a, b) => cube * a * (b / a) ** f;
  const money = Math.max(20, round2(small ? hi.money * Math.sqrt(mass / hi.mass) : between(lo.money, hi.money)));
  const volts = between(lo.volts, hi.volts), near = (v) => Math.abs(Math.log(v / volts));
  const place = mass >= YARD_FROM ? 'yard' : 'shop';
  const half = (x) => (x < 5 ? tidy(x, 1) : Math.round(2 * x) / 2);
  return {
    money, size: lo.size.map((s, i) => Math.max(60, 10 * Math.round(between(s, hi.size[i]) / 10))),
    volts: VOLTS.reduce((best, v) => (near(v) < near(best) ? v : best)), tip: lo.tip === hi.tip ? hi.tip : 5 * Math.round(between(lo.tip, hi.tip) / cube / 5),
    gas: hi.gas, oil: (f > 0.5 ? hi : lo).oil, fuel: tidy(lo.fuel + (hi.fuel - lo.fuel) * f, 1),
    arena: { place, box: Math.max(1.2, half(between(lo.arena.box, hi.arena.box))), lid: Math.max(1, half(between(lo.arena.lid, hi.arena.lid))), quiet: QUIET },
  };
}

const copy = (limits) => ({ ...limits, typed: [...(limits.typed ?? [])], size: limits.size && [...limits.size], looks: { ...limits.looks }, arena: { ...limits.arena } });

// ---------------------------------------------------------------- reading what was typed

// "", null, none, Infinity: no limit. Anything that isn't a number: undefined, and the old value stays.
function read(field, value) {
  if (value === null || value === '' || value === Infinity || value === 'none') return field.none ? null : undefined;
  if (field.choices) return Object.hasOwn(field.choices, value) ? value : undefined;
  if (field.axes) {
    const list = Array.isArray(value) ? value : [value, value, value];
    const out = field.axes.map((_, i) => Number(list[i]));
    if (out.some((x) => !Number.isFinite(x) || x <= 0)) return undefined;
    return out.map((x, i) => Math.round(clamp(x, field.from, field.to[i])));
  }
  const x = Number(value);
  if (!Number.isFinite(x) || typeof value === 'boolean') return undefined;
  return tidy(clamp(x, field.from, field.to), field.digits);
}

// { mass: 20, arena: { box: 9 } } and { 'arena.box': 9 } say the same
const asked = (given, key) => (Object.hasOwn(given, key) ? given[key] : get(given, key));

/**
 * Limits out of whatever comes in: the name of a class, some changed numbers on top of base, or limits that were saved.
 * Numbers nobody typed follow the weight; typed ones never move by themselves. 'usual' gives one back to the weight.
 */
export function limitsFrom(given = null, base = PRESETS[DEFAULT_PRESET]) {
  if (typeof given === 'string') given = { preset: given, kind: PRESETS[given]?.kind };          // by its name alone: from the mechs back to the battle bots
  if (!given || typeof given !== 'object') return copy(base);
  const saved = Array.isArray(given.typed);
  let out;
  if (PRESETS[given.preset] && (saved || given.preset !== base.preset)) out = copy(PRESETS[given.preset]);
  else if (saved) out = copy(PRESETS[given.from] ?? PRESETS[DEFAULT_PRESET]);
  else out = copy(base);
  const typed = new Set(out.typed);
  for (const field of FIELDS) {
    const { key } = field, value = asked(given, key);
    if (value === undefined || (saved && !given.typed.includes(key))) continue;
    if (value === 'usual') { typed.delete(key); continue; }
    const now = read(field, value);
    if (now === undefined) continue;
    if (!saved && !typed.has(key) && same(now, get(out, key)) && !typed.has('mass')) continue;         // typed what was there already
    typed.add(key);
    put(out, key, now);
  }
  // Not a field of the table: the page offers mechs when there are any to be built. A class that is asked for by name brings
  // its own kind, except that a mech stays one when only its weight class is changed.
  const own = PRESETS[out.from].kind;
  out.kind = KINDS.includes(given.kind) ? given.kind : own === 'mech' || saved ? own : base.kind ?? own;
  if (out.kind === 'mech' && (given.walkers ?? (saved ? false : base.walkers))) out.walkers = true; else delete out.walkers;
  follow(out, typed);
  out.typed = FIELDS.map((f) => f.key).filter((key) => typed.has(key));
  out.preset = out.typed.length ? null : out.from;
  out.name = out.typed.length ? String(given.name ?? '').trim().slice(0, 40) || shortName(out) : PRESETS[out.from].name;
  return out;
}

const same = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.every((x, i) => x === b[i]) : a === b);

function follow(out, typed) {
  // as long as the weight is that of the class it started from, or there is none to follow, so is the rest
  const start = PRESETS[out.from], usual = out.mass === start.mass || out.mass === null ? start : start.kind === 'mech' ? usualMech(start, out.mass) : usualFor(out.mass);
  for (const { key } of FIELDS) if (!/^(mass|looks)/.test(key)) if (!typed.has(key)) put(out, key, structured(get(usual, key)));
  if (out.mass > SHOP_TO) out.arena.place = 'yard';                  // no bench in the workshop carries that
  const looks = looksOf(out.mass, out.money);
  for (const key of ['mass', 'money']) if (!typed.has(`looks.${key}`)) out.looks[key] = looks[key];
}

const structured = (x) => (Array.isArray(x) ? [...x] : x);

/** What a robot was built for: its own limits, or the class an old design names. */
export function limitsOf(design) {
  if (design?.limits && typeof design.limits === 'object') return limitsFrom(design.limits);
  return copy(PRESETS[design?.class] ?? PRESETS[DEFAULT_PRESET]);
}

/** The limits in saved options of a match; old ones know a class, and whether money counts. */
export function limitsOfOptions(options) {
  if (options?.limits) return limitsFrom(options.limits);
  const limits = limitsOf(options);
  return options?.budget === false ? limitsFrom({ money: null }, limits) : limits;
}

/** The key of the class whose words fit best: for old pages and tapes, which only know classes. */
export function classFor(mass) {
  const near = (id) => Math.abs(Math.log((mass ?? 110) / PRESETS[id].mass));
  return ['beetle', 'feather', 'heavy'].reduce((best, id) => (near(id) < near(best) ? id : best));
}

// ---------------------------------------------------------------- the verdict

/** Two machines start 0.31 of the box left and right of its middle, and have to have room to turn round there. */
export const roomFor = (arena) => [0.36 * arena.box * 1000, 0.6 * arena.box * 1000, 0.85 * arena.lid * 1000];

// What counts at the scales: things for looks only count for what goes over their allowance.
function counted(facts, limits, key) {
  const looks = facts.looks?.[key] ?? 0;
  const free = limits.looks?.[key] === null ? looks : Math.min(looks, limits.looks?.[key] ?? 0);
  return (key === 'money' ? facts.price : facts.mass) - free;
}

/**
 * Holds what a machine is against the limits.
 * → [{ field, level: 'stop', where, say, fix, over, rank }], sorted by the weight of the reason. Empty: it may fight.
 */
export function judge(facts, limits) {
  const out = [];
  const stop = (field, where, over, say, fix, rank) => out.push({ field, level: 'stop', where, say, fix, over, rank });
  const mass = counted(facts, limits, 'mass'), most = limits.mass ?? FIELD.get('mass').to;
  if (mass > most) {
    const over = mass - most;
    const exact = over < 0.1 ? 4 : 2;                     // "13.6 kg, 0 kg over 13.6 kg" helps nobody
    const heavy = facts.heaviest?.length ? ` The heaviest things: ${facts.heaviest.map(([id, kg]) => `${id} ${kilos(kg)}`).join(', ')}.` : '';
    const by = over < 0.1 ? kilos(Math.max(over, 0.0001)) : `${tidy(over, 2)} kg`;
    stop('mass', 'weight', over, `Overweight: ${tidy(mass, exact)} kg, ${by} over the ${tidy(most, 3)} kg limit.${heavy}`, `lose ${by}`, 36);
  }
  const price = counted(facts, limits, 'money');
  if (limits.money !== null && price > limits.money) {
    const over = price - limits.money;
    const dear = facts.dearest?.length ? ` The dearest things: ${facts.dearest.map(([id, usd]) => `${id} ${dollars(usd)}`).join(', ')}.${facts.waste ?? ''}` : '';
    stop('money', 'money', over, `Over budget: ${dollars(price)}, ${dollars(over)} more than the ${dollars(limits.money)} allowed.${dear}`, `save ${dollars(over)}`, 37);
  }
  tooBig(facts, limits, stop);
  if (limits.walkers && facts.rolls) stop('walkers', 'ground', 1, `This match is for machines that walk. Yours stands on ${facts.rolls}.`, 'legs under it', 38);
  for (const pack of facts.packs ?? []) {
    if (limits.volts === null || pack.volts <= limits.volts + 0.05) continue;
    const v = tidy(pack.volts, 1);
    stop('volts', pack.ids[0], pack.volts - limits.volts, pack.ids.length > 1
      ? `${and(pack.ids)}: in a row they give ${v} V when full, and ${limits.volts} V is the limit. Wire them side by side, or take packs with fewer cells.`
      : `${pack.ids[0]}: ${v} V when full, and ${limits.volts} V is the limit. Take a pack with fewer cells in series.`, `take fewer cells: ${v} V`, 38);
  }
  for (const [field, what, unit, fix] of [['gas', 'gas', 'bar', 'a regulator with less behind it'], ['oil', 'oil', 'bar', 'a relief valve that opens sooner'], ['fuel', 'fuel', 'l', 'a smaller tank']]) {
    const has = facts[field];
    if (!(has?.value > (limits[field] ?? Infinity) + 1e-6)) continue;
    const most = limits[field], much = `${tidy(has.value, 2)} ${unit}`;
    stop(field, has.id, has.value - most, most === 0 ? `${has.id}: ${much} of ${what}, and no ${what} is allowed today.`
      : `${has.id}: ${much} of ${what}, and ${tidy(most, 2)} ${unit} is the limit. It needs ${fix}.`, `${tidy(has.value - most, 2)} ${unit} less ${what}`, 38);
  }
  return out;
}

function tooBig(facts, limits, stop) {
  if (!facts.size) return;
  const room = limits.arena ? roomFor(limits.arena) : null;
  const own = limits.size ?? FIELD.get('size').to;
  const most = own.map((x, i) => (room ? Math.min(x, room[i]) : x));
  const over = facts.size.map((s, i) => (s > most[i] ? i : -1)).filter((i) => i >= 0);
  if (!over.length) return;
  const list = over.map((i) => `${'xyz'[i]} is ${tidy(facts.size[i], 0)} mm of ${tidy(most[i], 0)}`);
  const why = over.some((i) => most[i] < own[i]) ? `It has to have room in a box ${metres(limits.arena.box)} wide and ${metres(limits.arena.lid)} high.`
    : `It has to fit in ${own.join(' × ')} mm.`;
  const worst = over.reduce((a, i) => Math.max(a, facts.size[i] - most[i]), 0);
  stop('size', 'size', worst, `Too big at rest: ${and(list)}. ${why}`, `${Math.ceil(worst)} mm less`, 38);
}

const SHORT = {
  mass: (o) => `${o < 0.1 ? kilos(Math.max(o, 0.0001)) : `${tidy(o, o < 10 ? 2 : 1)} kg`} over`, money: (o) => `${dollars(o)} over`,
  size: (o) => `${many(Math.ceil(o))} mm too big`, volts: (o) => `${tidy(o, 1)} V too many`,
  gas: (o) => `${tidy(o, 1)} bar of gas too much`, oil: (o) => `${tidy(o, 1)} bar of oil too much`, fuel: (o) => `${tidy(o, 2)} l of fuel too much`, walkers: () => 'has wheels or tracks',
};

/** For lists of robots: may it fight today, is it far too light for these limits, and why not, in two or three words each. */
export function fits(facts, limits) {
  const over = judge(facts, limits);
  return { ok: !over.length, light: limits.mass !== null && facts.mass < 0.6 * limits.mass, reasons: over.map((p) => SHORT[p.field](p.over)) };
}

/** Problems in the order in which they should be read. */
export function ranked(problems) {
  const weight = (p) => (p.level === 'stop' ? 0 : 1000) + p.rank;
  return problems.map((p, k) => ({ p, k })).sort((a, b) => weight(a.p) - weight(b.p) || a.k - b.k)
    .map(({ p: { level, where, say, dead } }) => (dead ? { level, where, say, dead } : { level, where, say }));
}

/**
 * The robot with the verdict of these limits. Cheap, and made anew each time: a compiled robot that is kept for later
 * knows what is wrong with its build (robot.faults), never whether it is allowed.
 */
export function under(robot, limits = null) {
  const rules = limits ?? limitsOf(robot.design);
  const problems = ranked([...(robot.faults ?? []), ...judge(robot.facts ?? robot, rules)]);
  return { ...robot, limits: rules, problems, ok: !problems.some((p) => p.level === 'stop') };
}

// ---------------------------------------------------------------- in words

const shortName = (l) => [l.mass === null ? 'Any weight' : `${tidy(l.mass, 3)} kg`, l.money === null ? 'any price' : dollars(l.money)].join(', ');

/** 'line': "13.6 kg, $2,500, 900 x 900 x 700 mm". 'full': what an agent is told before it starts. A limit that isn't there is not mentioned in numbers. */
export function sayLimits(limits, how = 'line') {
  const l = limits, none = (key) => FIELD.get(key).none;
  const mass = l.mass === null ? none('mass') : `${tidy(l.mass, 3)} kg`, money = l.money === null ? none('money') : dollars(l.money);
  const room = roomFor(l.arena).map((x, i) => Math.min(x, (l.size ?? FIELD.get('size').to)[i]));       // a small box is a limit too
  const size = l.size === null ? none('size') : `${room.map((x) => tidy(x, 0)).join(' x ')} mm`;
  if (how === 'line') return `${mass}, ${money}, ${size}`;
  const free = [l.mass === null && 'weight', l.money === null && 'money', l.size === null && 'size', l.volts === null && 'volts'].filter(Boolean);
  const said = [
    l.mass !== null && `${mass}.`, l.money !== null && `${money} for everything on it.`, l.size !== null && `${size} at rest.`,
    l.volts !== null && `${l.volts} V with full batteries.`,
    free.length && `No limit on ${and(free)}.${l.mass === null ? ` The floor carries ${many(FIELD.get('mass').to)} kg.` : ''}${l.size === null ? ` It has to have room in the box: ${room.map((x) => tidy(x, 0)).join(' x ')} mm.` : ''}`,
    l.tip !== null ? `No edge over ${l.tip} m/s: faster ones are held there.` : `No limit on the speed of an edge up to ${FASTEST} m/s, and more than that no rotor here does.`,
    l.walkers && 'Only machines that walk: nothing of yours may stand on wheels or tracks.',
    pressures(l), `The box is ${metres(l.arena.box)} wide and ${metres(l.arena.lid)} high.`,
    allowanceLine(l),
  ].filter(Boolean).join(' ');
  return [`LIMITS TODAY, set by the person who watches. ${said}`, purse(l)].filter(Boolean).join('\n');
}

function pressures({ gas, oil, fuel, arena }) {
  const said = [gas === null ? '' : gas ? `Gas up to ${gas} bar at a ram` : 'No gas', oil === null || (arena.place === 'shop' && oil === PRESETS.feather.oil) ? '' : oil ? `oil up to ${oil} bar` : 'no hydraulics',
    fuel === null ? '' : fuel ? `at most ${fuel} l of fuel` : 'no fuel'].filter(Boolean).join(', ');
  return said && `${said.charAt(0).toUpperCase()}${said.slice(1)}.`;
}

const allowanceLine = ({ looks }) => {
  const own = [looks.mass !== null && kilos(looks.mass), looks.money !== null && dollars(looks.money)].filter(Boolean);
  return own.length ? `Things that are only for looks have their own ${and(own)} on top.` : '';
};

// Whether weight or money runs out first is the first thing a builder has to know.
function purse({ mass, money, arena }) {
  if (mass === null) return '';
  if (money === null || money / mass > (arena.place === 'yard' ? 30 : 1500)) return 'Weight runs out before money does here: spend it on better metal, finer making and lighter parts.';
  if (arena.place === 'shop' && money / mass < 60) return 'Little money for this weight: plate, tube and welding, and mill as little as you can.';
  return '';
}
